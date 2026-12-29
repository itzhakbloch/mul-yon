import { resolveWorldRegistry, validateWorldPortals } from "../worlds/world-registry.js";
import { validateWorldDocument } from "../worlds/world-validator.js";
import { fetchWithTimeout } from "../fetch-with-timeout.js";
import { createSparringRingState } from "../../sparring-ring.js";
import {
  DEFAULT_PORTAL_LATCH_CLEARANCE,
  armTransitionGuard,
  getHomeExteriorExitPose,
  getHomeInteriorSpawnPose
} from "../worlds/door-transitions.js";
import {
  UNSUPPORTED_WORLD_TOAST,
  formatRealmGateNotice,
  isExpansionWorld,
  isRenderableExpansionWorld,
  normalizePortalEntry,
  normalizePortalList,
  registerRenderableWorldPackages,
  resolveTravelTarget
} from "../engine/portal-normalizer.js";
import { registerKnownWorldIds } from "../../hub/hub-router.js";
import { BROOKLYN_WEBGL1_PORTAL_ID } from "../../../worlds/packages/space-orbit/src/space-portals.js";

import {
  isBrooklynStreetData,
  resolveInitialBrooklynEnginePreference
} from "../worlds/renderer-preference.js";

export { resolveInitialBrooklynEnginePreference };

const WORLD_ROOT = "worlds/";
const WORLD_CONTAINMENT_ERROR = "World references must stay inside the worlds directory.";
const ENCODED_TRAVERSAL_RE = /%(?:2e|2f|5c|00)/i;
const RAW_TRAVERSAL_CHARS_RE = /[\\\0?#]/;
const URL_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

function assertSafeWorldSegment(segment) {
  if (!segment || segment === "." || segment === ".." || ENCODED_TRAVERSAL_RE.test(segment)) {
    throw new Error(WORLD_CONTAINMENT_ERROR);
  }
  let decoded;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    throw new Error(WORLD_CONTAINMENT_ERROR);
  }
  if (
    !decoded ||
    decoded === "." ||
    decoded === ".." ||
    decoded.includes("/") ||
    decoded.includes("\\") ||
    decoded.includes("\0") ||
    ENCODED_TRAVERSAL_RE.test(decoded)
  ) {
    throw new Error(WORLD_CONTAINMENT_ERROR);
  }
}

export function worldUrl(relativePath, baseURI = typeof document !== "undefined" ? document.baseURI : "") {
  const raw = String(relativePath ?? "").trim();
  if (
    !raw ||
    RAW_TRAVERSAL_CHARS_RE.test(raw) ||
    ENCODED_TRAVERSAL_RE.test(raw) ||
    URL_SCHEME_RE.test(raw) ||
    raw.startsWith("//")
  ) {
    throw new Error(WORLD_CONTAINMENT_ERROR);
  }
  const normalized = raw.replace(/^\/+/, "").replace(/^worlds\//, "");
  if (!normalized) {
    throw new Error(WORLD_CONTAINMENT_ERROR);
  }
  for (const segment of normalized.split("/")) {
    assertSafeWorldSegment(segment);
  }
  const root = new URL(WORLD_ROOT, baseURI);
  const target = new URL(normalized, root);
  if (target.origin !== root.origin || target.search || target.hash) {
    throw new Error(WORLD_CONTAINMENT_ERROR);
  }
  const rootSegments = root.pathname.split("/").filter(Boolean);
  const targetSegments = target.pathname.split("/").filter(Boolean);
  const hasWorldsPrefix =
    rootSegments.length > 0 &&
    rootSegments[rootSegments.length - 1] === "worlds" &&
    targetSegments.length > rootSegments.length &&
    rootSegments.every((segment, index) => targetSegments[index] === segment);
  if (!hasWorldsPrefix) {
    throw new Error(WORLD_CONTAINMENT_ERROR);
  }
  for (const segment of targetSegments.slice(rootSegments.length)) {
    assertSafeWorldSegment(segment);
  }
  return target;
}

export function createWorldTravelController({
  dom,
  state,
  renderer,
  moduleRegistry,
  getModuleContext,
  actions
}) {
  const { canvas, shell, welcomeCard, connectionLabel, worldName, arcadePanel, storefrontPanel } = dom;
  let worldRegistry = null;
  let worldRegistryIndex = null;
  let worldPackageManifests = [];
  if (!Number.isInteger(state.travelGeneration)) state.travelGeneration = 0;

  function isRendererDisposed() {
    return Boolean(renderer?.isDisposed?.());
  }

  function beginTravelGeneration() {
    const next = (Number.isInteger(state.travelGeneration) ? state.travelGeneration : 0) + 1;
    state.travelGeneration = next;
    return next;
  }

  function isTravelCurrent(token) {
    return !isRendererDisposed() && state.travelGeneration === token;
  }

  function resolveRelativeWorldUrl(relativePath) {
    // Relative to the document so GitHub Pages subpath deployments keep working.
    return worldUrl(relativePath, document.baseURI);
  }

  async function loadWorldRegistry() {
    if (worldRegistry && worldRegistryIndex) return worldRegistry;
    const response = await fetchWithTimeout(resolveRelativeWorldUrl("registry.json"));
    if (!response.ok) throw new Error(`Could not load world registry (${response.status}).`);
    const data = await response.json();
    if (!data || data.version !== 1 || typeof data.aliases !== "object" || data.aliases === null) {
      throw new Error("World registry is invalid.");
    }
    worldRegistry = data;
    try {
      const manifests = [];
      for (const reference of data.manifests ?? []) {
        const manifestResponse = await fetchWithTimeout(resolveRelativeWorldUrl(reference.path));
        if (!manifestResponse.ok) {
          throw new Error(`Could not load realm manifest ${reference.path} (${manifestResponse.status}).`);
        }
        manifests.push({ path: reference.path, manifest: await manifestResponse.json() });
      }
      worldPackageManifests = [];
      for (const pkgRef of data.packages ?? []) {
        try {
          const pkgRes = await fetchWithTimeout(resolveRelativeWorldUrl(pkgRef.path));
          if (pkgRes.ok) {
            const pkgManifest = await pkgRes.json();
            worldPackageManifests.push({ ...pkgManifest, packagePath: pkgRef.path });
          }
        } catch {
          // Optional package manifest fetch failure should not block core startup.
        }
      }
      registerRenderableWorldPackages(worldPackageManifests);
      registerKnownWorldIds(worldPackageManifests.flatMap(p => [p.id, ...(Array.isArray(p.legacyWorldIds) ? p.legacyWorldIds : [])]));
      worldRegistryIndex = resolveWorldRegistry({ registry: data, manifests });
      if (worldRegistryIndex?.ok) {
        worldRegistryIndex.packages = worldPackageManifests;
      }
      if (!worldRegistryIndex.ok) console.warn("World registry index:", worldRegistryIndex.errors[0]);
      state.threeEngine?.registerWorldPackages?.(worldPackageManifests);
      actions.registerTravelMenu(worldRegistryIndex);
    } catch (error) {
      console.warn("World registry index unavailable.", error);
    }
    return data;
  }

  function validateLoadedPortals(data) {
    if (!worldRegistryIndex?.ok) return;
    const targetRealmTypes = {};
    for (const entry of worldRegistryIndex.worlds) targetRealmTypes[entry.path] = entry.realmType;
    const current = worldRegistryIndex.worlds.find(entry => entry.path === state.currentWorldPath);
    const errors = validateWorldPortals(data.portals ?? [], {
      realmType: current?.realmType ?? "",
      targetRealmTypes
    });
    if (errors.length) {
      console.warn("Portal validation:", errors);
      actions.showInteractionMessage(`Portal warning: ${errors[0]}`);
    }
  }

  function resolveWorldReference(reference) {
    if (!worldRegistry) throw new Error("World registry is not loaded.");
    if (typeof reference !== "string" || reference.trim() === "") throw new Error("World reference is missing.");
    const ref = reference.trim();
    const alias = Object.prototype.hasOwnProperty.call(worldRegistry.aliases, ref) ? worldRegistry.aliases[ref] : null;
    const relativePath = typeof alias === "string" ? alias : ref;
    if (
      RAW_TRAVERSAL_CHARS_RE.test(relativePath) ||
      ENCODED_TRAVERSAL_RE.test(relativePath) ||
      URL_SCHEME_RE.test(relativePath) ||
      relativePath.startsWith("//")
    ) {
      throw new Error(WORLD_CONTAINMENT_ERROR);
    }
    const normalized = relativePath.replace(/^\/+/, "").replace(/^worlds\//, "");
    if (!normalized.endsWith(".json")) {
      throw new Error(`World reference "${ref}" must resolve to a JSON world file.`);
    }
    return normalized;
  }

  function resolveWorldUrl(reference) {
    return resolveRelativeWorldUrl(resolveWorldReference(reference));
  }

  function setActiveScene(scene, mode) {
    if (mode === "interior" && state.world.exterior) {
      for (const label of state.world.exterior.labels) label.element.hidden = true;
    }
    state.world.activeScene = scene;
    state.world.mode = mode;
    state.world.colliders = scene.colliders;
    state.world.labels = scene.labels;
    state.world.movementBounds = scene.movementBounds;
  }

  function isBlocked(x, z) {
    const bounds = state.world.activeScene.movementBounds;
    if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) return true;
    const radius = .34;
    if (state.world.activeScene.colliders.some(collider =>
      x > collider.minX - radius && x < collider.maxX + radius &&
      z > collider.minZ - radius && z < collider.maxZ + radius
    )) {
      return true;
    }
    if (state.world.mode === "exterior" && state.world.patrolPeople) {
      for (const person of state.world.patrolPeople) {
        const nextDist = Math.hypot(x - person.currentX, z - person.currentZ);
        const currDist = Math.hypot(state.camera.position[0] - person.currentX, state.camera.position[2] - person.currentZ);
        if (nextDist < 0.46 && nextDist < currDist) return true;
      }
    }
    return false;
  }

  function crossedHomeDoor(fromX, fromZ, toX, toZ) {
    const deltaX = toX - fromX;
    if (!deltaX) return null;
    for (const home of state.world.homes) {
      const movingInside = home.entryDirection < 0 ? deltaX < 0 : deltaX > 0;
      if (!movingInside) continue;
      const progress = (home.entryPlaneX - fromX) / deltaX;
      if (progress < 0 || progress > 1) continue;
      const zAtDoor = fromZ + (toZ - fromZ) * progress;
      if (Math.abs(zAtDoor - home.doorCenterZ) <= home.doorwayWidth / 2 - .34) return home;
    }
    return null;
  }

  function crossedHomeExit(fromX, fromZ, toX, toZ) {
    const home = state.world.activeHome;
    if (!home || toZ <= fromZ) return false;
    const plane = home.interior.exitPlaneZ;
    if (fromZ >= plane || toZ < plane) return false;
    const progress = (plane - fromZ) / (toZ - fromZ);
    const xAtDoor = fromX + (toX - fromX) * progress;
    return Math.abs(xAtDoor) <= home.doorwayWidth / 2 - .34;
  }

  function crossedWorldPortal(fromX, fromZ, toX, toZ) {
    const deltaZ = toZ - fromZ;
    if (!deltaZ) return null;
    for (const portal of state.world.portals) {
      const movingThrough = portal.direction < 0 ? deltaZ < 0 : deltaZ > 0;
      if (!movingThrough) continue;
      const progress = (portal.position[1] - fromZ) / deltaZ;
      if (progress < 0 || progress > 1) continue;
      const xAtPortal = fromX + (toX - fromX) * progress;
      if (Math.abs(xAtPortal - portal.position[0]) <= portal.width / 2 - .34) return portal;
    }
    return null;
  }

  function enterHome(home) {
    const exitPose = getHomeExteriorExitPose(home, { height: state.camera.position[1], isBlocked });
    state.world.exteriorPosition = exitPose;
    state.keys.clear();
    state.world.activeHome = home;
    setActiveScene(home.scene, "interior");
    const interiorPose = getHomeInteriorSpawnPose(home);
    state.camera.position = [...interiorPose.position];
    state.camera.yaw = interiorPose.yaw;
    state.camera.pitch = interiorPose.pitch;
    state.camera.velocity = [0, 0, 0];
    state.transitionGuard = armTransitionGuard(
      state.transitionGuard,
      {
        mode: "interior",
        triggerKind: "home-exit",
        triggerId: home.id,
        planeAxis: "z",
        planeCoord: home.interior.exitPlaneZ,
        crossCoord: 0,
        crossHalfWidth: (home.doorwayWidth || 1.45) / 2
      },
      performance.now()
    );
    worldName.textContent = home.name;
    actions.recordJournalEntry("home", home.id, home.name);
    actions.showInteractionMessage(`Welcome inside ${home.name}. Walk back through the front door to return to the street.`);
  }

  function exitHome(showMessage = true) {
    const exitedHome = state.world.activeHome;
    const savedPosition = state.world.exteriorPosition;
    if (!savedPosition) return;
    // Interior yaw 0 faces into the room; backing out means facing away from the exit door.
    const facing = Math.cos(state.camera.yaw) > 0 ? "inward" : "outward";
    state.keys.clear();
    state.world.activeHome = null;
    state.world.exteriorPosition = null;
    setActiveScene(state.world.exterior, "exterior");
    const exitPose = exitedHome
      ? getHomeExteriorExitPose(exitedHome, { height: savedPosition.position[1], isBlocked, facing })
      : savedPosition;
    state.camera.position = [...exitPose.position];
    state.camera.yaw = exitPose.yaw;
    state.camera.pitch = exitPose.pitch ?? 0;
    state.camera.velocity = [0, 0, 0];
    if (exitedHome) {
      state.transitionGuard = armTransitionGuard(
        state.transitionGuard,
        {
          mode: "exterior",
          triggerKind: "home-enter",
          triggerId: exitedHome.id,
          planeAxis: "x",
          planeCoord: exitedHome.entryPlaneX,
          crossCoord: exitedHome.doorCenterZ,
          crossHalfWidth: (exitedHome.doorwayWidth || 1.45) / 2
        },
        performance.now()
      );
    }
    worldName.textContent = state.world.name;
    if (showMessage) actions.showInteractionMessage("You are back on the street.");
  }

  async function ensureThreeEngine() {
    if (isRendererDisposed()) return null;
    if (typeof renderer?.ensureThreeEngine === "function") {
      return renderer.ensureThreeEngine();
    }
    if (state.threeEngine) return state.threeEngine;
    const mod = await import("../engine/three-engine.js");
    if (isRendererDisposed()) return null;
    const engine = mod.createThreeEngine({ shell, actions });
    if (isRendererDisposed()) {
      engine?.dispose?.();
      return null;
    }
    state.threeEngine = engine;
    state.threeCanvas = engine.getCanvas();
    return engine;
  }

  async function ensureLegacyRenderer() {
    if (isRendererDisposed()) return null;
    if (typeof renderer?.ensureLegacyRenderer === "function") {
      return renderer.ensureLegacyRenderer();
    }
    return renderer;
  }

  function isLegacySupported() {
    if (typeof renderer?.ensureLegacyRenderer === "function" && typeof renderer?.isSupported === "function") {
      return Boolean(renderer.isSupported("webgl1"));
    }
    return typeof renderer?.isSupported === "function" ? Boolean(renderer.isSupported()) : true;
  }

  function showCanvasForEngine(engine) {
    if (typeof renderer?.setCanvasVisibility === "function") {
      renderer.setCanvasVisibility(engine);
      return;
    }
    if (engine === "three") {
      if (document.pointerLockElement === canvas) document.exitPointerLock?.();
      if (dom.worldLabels) dom.worldLabels.hidden = true;
      canvas.hidden = true;
      canvas.style.display = "none";
      return;
    }
    canvas.hidden = false;
    canvas.style.display = "block";
    if (dom.worldLabels) dom.worldLabels.hidden = false;
  }

  function activateEngine(engine, meta = {}) {
    if (typeof renderer?.activateEngine === "function") {
      return renderer.activateEngine(engine, meta);
    }
    showCanvasForEngine(engine);
    state.activeEngine = engine;
    return engine;
  }

  function unloadThree() {
    if (typeof renderer?.unloadThreeScene === "function") {
      renderer.unloadThreeScene();
      return;
    }
    state.threeEngine?.unloadScene?.();
  }

  function notifyWorldLoaded(world, data) {
    renderer?.notifyWorldLoad?.(world, data);
  }

  function announceRealmGate(text) {
    actions.showInteractionMessage(text);
    if (dom.realmGateNotice) {
      dom.realmGateNotice.textContent = text;
    }
  }

  function getCurrentRealmType() {
    if (state.world?.data?.realm) return state.world.data.realm;
    const current = worldRegistryIndex?.worlds?.find(entry => entry.path === state.currentWorldPath);
    return current?.realmType ?? "era";
  }

  function readInitialBrooklynEnginePreference() {
    if (typeof renderer?.resolvePreferredEngine === "function") {
      return renderer.resolvePreferredEngine();
    }
    return resolveInitialBrooklynEnginePreference(
      window.location?.search || "",
      state.preferredBrooklynEngine
    );
  }

  async function fetchSiblingBrooklynData(data) {
    if (!isBrooklynStreetData(data) || typeof fetch !== "function") return null;
    const siblingRef = data.id === "atlantic-1984" || data.id === "brooklyn-1984"
      ? "era/1980s/nyc/brooklyn/greenpoint.json"
      : data.id === "greenpoint-1984"
        ? "era/1980s/nyc/brooklyn/atlantic-ave.json"
        : null;
    if (!siblingRef) return null;
    try {
      const response = await fetchWithTimeout(resolveRelativeWorldUrl(siblingRef));
      if (!response.ok) return null;
      return await response.json();
    } catch {
      return null;
    }
  }

  async function switchBrooklynEngine(targetEngine, { announce = true } = {}) {
    if (isRendererDisposed()) return { ok: false, aborted: true, reason: "disposed" };
    const desired = targetEngine === "three" ? "three" : "webgl1";
    const data = state.world?.data;
    if (!isBrooklynStreetData(data)) {
      return { ok: false, reason: "Engine switch applies only to Brooklyn street worlds." };
    }
    const token = beginTravelGeneration();
    const previousWorld = state.world;
    const previousWorldPath = state.currentWorldPath;
    const previousEngine = state.activeEngine;
    state.preferredBrooklynEngine = desired;
    const pose = {
      position: Array.isArray(state.camera?.position) ? [...state.camera.position] : [...(data.spawn?.position || [0, 1.65, 19])],
      yaw: typeof state.camera?.yaw === "number" ? state.camera.yaw : (data.spawn?.yaw ?? 0),
      pitch: typeof state.camera?.pitch === "number" ? state.camera.pitch : 0
    };
    state.keys?.clear?.();
    actions.releaseVehicleControls?.("blur");

    if (desired === "three") {
      try {
        const threeEngine = await ensureThreeEngine();
        if (!threeEngine || !isTravelCurrent(token)) {
          return { ok: false, aborted: true, reason: isRendererDisposed() ? "disposed" : "superseded" };
        }
        if (!threeEngine.isSupported()) {
          state.preferredBrooklynEngine = "webgl1";
          const msg = `Three.js unavailable (${threeEngine.getInitError() || "WebGL2 unsupported"}). Staying on WebGL 1.`;
          if (announce) actions.showInteractionMessage?.(msg);
          return { ok: false, reason: msg };
        }
        const siblingData = await fetchSiblingBrooklynData(data);
        if (!isTravelCurrent(token)) {
          return { ok: false, aborted: true, reason: isRendererDisposed() ? "disposed" : "superseded" };
        }
        actions.resetTouchState?.();
        showCanvasForEngine("three");
        const baseWorld = state.webgl1World || state.world;
        state.world = {
          ...baseWorld,
          engine: "three",
          environment: "street",
          data,
          name: data.name,
          mode: "exterior",
          activeHome: null,
          transitioning: false
        };
        threeEngine.registerWorldPackages?.(worldPackageManifests);
        const loadResult = await threeEngine.loadWorld(data, { initialPose: pose, stateRef: state, domRefs: dom, siblingData });
        if (loadResult?.aborted || !isTravelCurrent(token)) {
          if (isTravelCurrent(token)) {
            state.world = previousWorld;
            state.currentWorldPath = previousWorldPath;
            activateEngine(previousEngine, { reason: "load-aborted" });
          }
          return { ok: false, aborted: true, reason: isRendererDisposed() ? "disposed" : "superseded" };
        }
        activateEngine("three", { reason: "switch" });
        notifyWorldLoaded(state.world, data);
        state.camera.position = [...pose.position];
        state.camera.yaw = pose.yaw;
        state.camera.pitch = pose.pitch;
        state.camera.velocity = [0, 0, 0];
        if (announce) actions.showInteractionMessage?.("Switched Brooklyn to Three.js PBR + cannon-es.");
        return { ok: true, engine: "three" };
      } catch (error) {
        if (!isTravelCurrent(token)) {
          return { ok: false, aborted: true, reason: isRendererDisposed() ? "disposed" : "superseded" };
        }
        state.preferredBrooklynEngine = "webgl1";
        state.world = previousWorld;
        state.currentWorldPath = previousWorldPath;
        unloadThree();
        activateEngine("webgl1", { reason: "fallback" });
        const msg = `Three.js Brooklyn failed (${error.message}). Reverted to WebGL 1.`;
        if (announce) actions.showInteractionMessage?.(msg);
        return { ok: false, reason: msg };
      }
    }

    // Switching back to WebGL 1 fallback
    const legacy = await ensureLegacyRenderer();
    if (!legacy || !isTravelCurrent(token)) {
      return { ok: false, aborted: true, reason: isRendererDisposed() ? "disposed" : "superseded" };
    }
    if (!isLegacySupported()) {
      const msg = "WebGL 1 fallback renderer is unavailable in this browser.";
      if (announce) actions.showInteractionMessage?.(msg);
      return { ok: false, reason: msg };
    }
    let nextWorld = null;
    try {
      // Build legacy programs/geometry into a separate wrapper first; Three.js
      // stays intact until WebGL 1 geometry is built and activated cleanly.
      const baseWorld = state.webgl1World || renderer.createWorldPrograms(data.name);
      nextWorld = { ...baseWorld, engine: "webgl1", transitioning: false };
      if (baseWorld.data !== data || !baseWorld.exterior) {
        renderer.buildWorldGeometry(nextWorld, data);
      } else {
        notifyWorldLoaded(nextWorld, data);
      }
      if (!isTravelCurrent(token)) {
        return { ok: false, aborted: true, reason: isRendererDisposed() ? "disposed" : "superseded" };
      }
      activateEngine("webgl1", { reason: "switch" });
      renderer.resizeCanvas?.();
    } catch (error) {
      state.world = previousWorld;
      if (previousEngine) activateEngine(previousEngine, { reason: "webgl1-failure" });
      const msg = `WebGL 1 fallback failed (${error?.message || String(error)}). Keeping previous renderer.`;
      console.error("WebGL 1 fallback failed:", error);
      if (announce) actions.showInteractionMessage?.(msg);
      return { ok: false, reason: msg };
    }
    unloadThree();
    state.world = nextWorld;
    setActiveScene(state.world.exterior, "exterior");
    renderer.rebuildLabels?.(state.world);
    state.webgl1World = state.world;
    state.camera.position = [...pose.position];
    state.camera.yaw = pose.yaw;
    state.camera.pitch = pose.pitch;
    state.camera.velocity = [0, 0, 0];
    state.world.lastSkyUpdate = -Infinity;
    if (announce) actions.showInteractionMessage?.("Switched Brooklyn to WebGL 1 renderer.");
    return { ok: true, engine: "webgl1" };
  }

  function getBrooklynEngineMenuState() {
    const isThree = state.activeEngine === "three" && isBrooklynStreetData(state.world?.data);
    return {
      isThree,
      label: isThree ? "Brooklyn 3D · Three.js (Default)" : "Brooklyn 3D · WebGL 1 (Fallback)",
      description: isThree
        ? "Switch to the classic WebGL 1 fallback renderer."
        : "Switch back to the default Three.js PBR renderer."
    };
  }

  async function toggleBrooklynEngine() {
    const next = state.activeEngine === "three" ? "webgl1" : "three";
    const result = await switchBrooklynEngine(next);
    return result;
  }

  async function transitionThroughPortal(portal) {
    if (isRendererDisposed()) return;
    if (state.world?.transitioning) return;
    const sourceRealmType = getCurrentRealmType();
    const targetRealmTypes = {};
    if (worldRegistryIndex?.ok) {
      for (const entry of worldRegistryIndex.worlds) targetRealmTypes[entry.path] = entry.realmType;
    }
    const normalizedResult = normalizePortalEntry(portal, { sourceRealmType, targetRealmTypes });
    if (!normalizedResult.ok) {
      actions.showInteractionMessage(UNSUPPORTED_WORLD_TOAST);
      return;
    }
    const normalized = normalizedResult.portal;
    const token = beginTravelGeneration();

    state.world.transitioning = true;
    state.keys.clear();
    state.camera.velocity = [0, 0, 0];
    actions.releaseVehicleControls?.("blur");
    actions.showInteractionMessage(`Traveling to ${normalized.label}...`);
    const previousWorld = state.world;
    const previousWorldPath = state.currentWorldPath;
    const previousEngine = state.activeEngine || "webgl1";
    try {
      await loadWorldRegistry();
      if (!isTravelCurrent(token)) return;
      const resolved = resolveTravelTarget(normalized.targetRef, {
        registry: worldRegistry,
        registryIndex: worldRegistryIndex
      });
      if (resolved.status !== "ok" || !resolved.path) {
        actions.showInteractionMessage(resolved.reason || UNSUPPORTED_WORLD_TOAST);
        return;
      }

      const target = resolveWorldUrl(resolved.path);
      if (target.origin !== window.location.origin) throw new Error("World portals must load from this server.");
      const response = await fetchWithTimeout(target.href);
      if (!isTravelCurrent(token)) return;
      if (!response.ok) throw new Error(`Could not load ${normalized.label} (${response.status}).`);
      const data = await response.json();
      if (!isTravelCurrent(token)) return;

      const matchedPkgManifest = worldPackageManifests.find(p =>
        p.id === resolved.packageId || p.id === resolved.worldId || p.packagePath === resolved.path
      ) ?? null;

      if (data?.environment === "ocean" || data?.environment === "space" || matchedPkgManifest?.proceduralOnly || data?.entry) {
        if (!matchedPkgManifest && !isRenderableExpansionWorld(data, { packages: worldPackageManifests })) {
          actions.showInteractionMessage(UNSUPPORTED_WORLD_TOAST);
          return;
        }
        const threeEngine = await ensureThreeEngine();
        if (!threeEngine || !isTravelCurrent(token)) return;
        if (!threeEngine.isSupported()) {
          const fallback = `3D renderer unavailable (${threeEngine.getInitError() || "WebGL unsupported"}). Staying in ${previousWorld.name}.`;
          actions.showInteractionMessage(fallback);
          return;
        }
        actions.resetTouchState?.();
        showCanvasForEngine("three");

        threeEngine.registerWorldPackages?.(worldPackageManifests);
        const loadResult = await threeEngine.loadWorld(data, { packageId: matchedPkgManifest?.id || resolved.packageId || undefined });
        if (loadResult?.aborted || !isTravelCurrent(token)) {
          if (isTravelCurrent(token)) {
            state.world = previousWorld;
            state.currentWorldPath = previousWorldPath;
            activateEngine(previousEngine, { reason: "load-aborted" });
          }
          return;
        }
        activateEngine("three", { reason: "portal" });
        state.currentWorldPath = resolved.path;
        const envLabel = data.environment || matchedPkgManifest?.environment || "fantasy-sanctuary";
        const displayName = data.name || data.title || matchedPkgManifest?.title || normalized.label;
        state.world = {
          engine: "three",
          environment: envLabel,
          data,
          name: displayName,
          mode: "exterior",
          transitioning: false,
          portals: normalizePortalList(data.portals ?? [], {
            sourceRealmType: data.realm ?? resolved.realmType ?? "real-world",
            targetRealmTypes
          }).portals
        };
        notifyWorldLoaded(state.world, data);
        if (Array.isArray(data.spawn?.position)) {
          state.camera.position = [...data.spawn.position];
        }
        state.camera.velocity = [0, 0, 0];
        worldName.textContent = displayName;
        if (dom.timeOfDayLabel) {
          dom.timeOfDayLabel.textContent = envLabel === "space" ? "ORBIT" : envLabel === "ocean" ? "REEF" : "SANCTUARY";
        }
        connectionLabel.textContent = "WORLD ONLINE";
        actions.recordJournalEntry("world", data.id, displayName);
        announceRealmGate(formatRealmGateNotice({
          fromRealm: sourceRealmType,
          toRealm: data.realm ?? resolved.realmType ?? "real-world",
          targetName: displayName,
          portalLabel: normalized.label,
          realmGate: normalized.realmGate
        }));
        if (envLabel === "ocean" || envLabel === "space") {
          actions.showBoardingCue?.(envLabel === "ocean" ? "submarine" : "spaceship");
        }
        moduleRegistry.notifyWorldLoad(getModuleContext());
        return;
      }

      // Avoid blocking non-world packages (worldTravel checks world.json packages too).
      if (data?.environment !== "ocean" && data?.environment !== "space" && !data?.street && !matchedPkgManifest) {
        actions.showInteractionMessage(UNSUPPORTED_WORLD_TOAST);
        return;
      }
      const comingFromThree = previousEngine === "three" || previousWorld?.engine === "three";
      const spawn = normalized.targetSpawn || data.spawn.position;
      const targetYaw = normalized.targetYaw === undefined ? data.spawn.yaw : normalized.targetYaw;
      if (normalized.id === BROOKLYN_WEBGL1_PORTAL_ID) {
        state.preferredBrooklynEngine = "webgl1";
      } else {
        // Normal portal travel must not inherit a sticky WebGL1 fallback from a
        // prior failure/toggle; explicit fallback is opt-in (WebGL1 portal or URL).
        state.preferredBrooklynEngine = null;
      }
      const useThreeForBrooklyn = readInitialBrooklynEnginePreference() === "three" && isBrooklynStreetData(data);

      if (useThreeForBrooklyn) {
        try {
          const threeEngine = await ensureThreeEngine();
          if (!threeEngine || !isTravelCurrent(token)) return;
          if (threeEngine.isSupported()) {
            const siblingData = await fetchSiblingBrooklynData(data);
            if (!isTravelCurrent(token)) return;
            actions.resetTouchState?.();
            showCanvasForEngine("three");
            state.currentWorldPath = resolved.path;
            const baseWorld = state.webgl1World || previousWorld;
            state.world = {
              ...baseWorld,
              engine: "three",
              environment: "street",
              data,
              name: data.name,
              mode: "exterior",
              activeHome: null,
              transitioning: false,
              portals: data.portals || []
            };
            threeEngine.registerWorldPackages?.(worldPackageManifests);
            const loadResult = await threeEngine.loadWorld(data, {
              initialPose: { position: [...spawn], yaw: targetYaw, pitch: 0 },
              stateRef: state,
              domRefs: dom,
              siblingData
            });
            if (loadResult?.aborted || !isTravelCurrent(token)) {
              if (isTravelCurrent(token)) {
                state.world = previousWorld;
                state.currentWorldPath = previousWorldPath;
                activateEngine(previousEngine, { reason: "load-aborted" });
              }
              return;
            }
            activateEngine("three", { reason: "portal" });
            notifyWorldLoaded(state.world, data);
            state.camera.position = [...spawn];
            state.camera.yaw = targetYaw;
            state.camera.pitch = 0;
            state.camera.velocity = [0, 0, 0];
            worldName.textContent = data.name;
            connectionLabel.textContent = "WORLD ONLINE";
            state.sparringRing = createSparringRingState();
            actions.recordJournalEntry("world", data.id, data.name);
            announceRealmGate(formatRealmGateNotice({
              fromRealm: sourceRealmType,
              toRealm: data.realmType ?? resolved.realmType ?? "era",
              targetName: data.name,
              portalLabel: normalized.label,
              realmGate: normalized.realmGate || previousWorld?.environment === "ocean" || previousWorld?.environment === "space"
            }));
            validateLoadedPortals(data);
            const validation = validateWorldDocument(data);
            if (!validation.ok) console.warn("World validation:", validation.errors[0]);
            moduleRegistry.notifyWorldLoad(getModuleContext());
            return;
          }
        } catch (threeErr) {
          if (!isTravelCurrent(token)) return;
          console.warn("Three.js Brooklyn unavailable, falling back to WebGL 1:", threeErr);
          // Do not persist a sticky fallback here; normal travel should retry Three.js.
        }
      }

      const legacy = await ensureLegacyRenderer();
      if (!legacy || !isTravelCurrent(token)) return;
      if (!isLegacySupported()) {
        throw new Error("WebGL 1 fallback renderer is unavailable in this browser.");
      }
      const baseWorld = comingFromThree
        ? (state.webgl1World || renderer.createWorldPrograms(data.name))
        : previousWorld;
      const nextWorld = { ...baseWorld, engine: "webgl1", transitioning: true };
      // Build WebGL 1 geometry before unloading Three.js so a failed fallback
      // build leaves the active Three.js scene intact for the catch handler.
      renderer.buildWorldGeometry(nextWorld, data);
      if (!isTravelCurrent(token)) return;
      if (comingFromThree) {
        activateEngine("webgl1", { reason: "portal" });
        renderer.resizeCanvas?.();
      }
      state.currentWorldPath = resolved.path;
      state.world = nextWorld;
      setActiveScene(state.world.exterior, "exterior");
      state.webgl1World = state.world;
      if (comingFromThree) {
        unloadThree();
      } else {
        renderer.disposeWorldResources(previousWorld, state.world);
      }
      state.camera.position = [...spawn];
      state.camera.yaw = targetYaw;
      state.camera.pitch = 0;
      state.camera.velocity = [0, 0, 0];
      const nearbyReturnPortal = (state.world.portals || []).find(candidate =>
        Math.abs(candidate.position[1] - state.camera.position[2]) < 6 &&
        Math.abs(candidate.position[0] - state.camera.position[0]) <= candidate.width
      );
      state.transitionGuard = armTransitionGuard(
        state.transitionGuard,
        nearbyReturnPortal
          ? {
              mode: "exterior",
              triggerKind: "portal",
              triggerId: nearbyReturnPortal.id,
              planeAxis: "z",
              planeCoord: nearbyReturnPortal.position[1],
              crossCoord: nearbyReturnPortal.position[0],
              crossHalfWidth: nearbyReturnPortal.width / 2,
              clearance: DEFAULT_PORTAL_LATCH_CLEARANCE
            }
          : {
              mode: "exterior",
              triggerKind: "portal",
              triggerId: normalized.id,
              planeAxis: "z",
              planeCoord: state.camera.position[2],
              crossCoord: state.camera.position[0],
              crossHalfWidth: 1,
              clearance: DEFAULT_PORTAL_LATCH_CLEARANCE
            },
        performance.now()
      );
      state.world.name = data.name;
      state.world.lastSkyUpdate = -Infinity;
      worldName.textContent = data.name;
      connectionLabel.textContent = "WORLD ONLINE";
      state.sparringRing = createSparringRingState();
      actions.recordJournalEntry("world", data.id, data.name);
      announceRealmGate(formatRealmGateNotice({
        fromRealm: sourceRealmType,
        toRealm: data.realmType ?? resolved.realmType ?? "era",
        targetName: data.name,
        portalLabel: normalized.label,
        realmGate: normalized.realmGate || comingFromThree
      }));
      validateLoadedPortals(data);
      const validation = validateWorldDocument(data);
      if (!validation.ok) console.warn("World validation:", validation.errors[0]);
      moduleRegistry.notifyWorldLoad(getModuleContext());
    } catch (error) {
      if (!isTravelCurrent(token)) return;
      state.world = previousWorld;
      state.currentWorldPath = previousWorldPath;
      state.activeEngine = previousEngine;
      if (previousEngine === "three") {
        showCanvasForEngine("three");
      } else {
        showCanvasForEngine("webgl1");
        if (state.world?.activeScene) setActiveScene(state.world.activeScene, state.world.mode);
        renderer.rebuildLabels?.(state.world);
      }
      state.camera.velocity = [0, 0, 0];
      if (state.world) state.world.lastSkyUpdate = -Infinity;
      console.error("World portal transition failed.", error);
      actions.showInteractionMessage(`Could not enter ${normalized.label}: ${error.message}`);
    } finally {
      if (isTravelCurrent(token) && state.world) state.world.transitioning = false;
    }
  }

  function travelThroughMenu(path) {
    if (isExpansionWorld(path) && !isRenderableExpansionWorld(path)) {
      actions.showInteractionMessage(UNSUPPORTED_WORLD_TOAST);
      return;
    }
    if (state.world?.driving?.active) {
      actions.showInteractionMessage("Step out of the car before traveling.");
      return;
    }
    if (state.world?.inspect?.active) actions.endPropInspect();
    actions.closeMenu({ restoreFocus: false, relock: false });
    transitionThroughPortal({ id: "menu-travel", label: "your destination", targetWorld: path });
  }

  function leaveWorld() {
    if (actions.isMenuOpen()) actions.closeMenu({ restoreFocus: false, relock: false });
    if (actions.isCompanionOpen()) actions.closeCompanion(false);
    if (!storefrontPanel.hidden) actions.closeStorefrontCard(false);
    if (!arcadePanel.hidden) actions.closeArcadePanel();
    state.sparringRing = createSparringRingState();
    if (state.world?.driving?.active) {
      if (state.world.driving.savedColliders) state.world.activeScene.colliders = state.world.driving.savedColliders;
      state.world.driving = { active: false };
      state.world.walkingPose = null;
    }
    if (state.world?.inspect?.active) {
      state.world.inspect = { active: false, propId: null, pitch: 0, yaw: 0, rawPitch: 0, rawYaw: 0, limits: null };
    }
    if (state.world && state.world.activeHome) exitHome(false);
    state.keys.clear();
    state.dragging = false;
    actions.releaseVehicleControls?.("blur");
    shell.classList.remove("is-playing");
    welcomeCard.classList.remove("is-hidden");
    const locked = document.pointerLockElement;
    if (locked === canvas || (state.threeCanvas && locked === state.threeCanvas)) {
      document.exitPointerLock();
    }
    actions.resetTouchState();
    actions.syncTouchControls();
    actions.updateResumeLook();
  }

  async function loadInitialWorld(onReady) {
    if (isRendererDisposed()) return;
    let token = beginTravelGeneration();
    try {
      await loadWorldRegistry();
      if (!isTravelCurrent(token)) return;
      actions.reportSplashStage?.("world");
      state.currentWorldPath = resolveWorldReference("mulyon");
      const response = await fetchWithTimeout(resolveWorldUrl("mulyon"));
      if (!isTravelCurrent(token)) return;
      if (!response.ok) throw new Error(`Could not load world configuration (${response.status}).`);
      const data = await response.json();
      if (!isTravelCurrent(token)) return;

      let initialMetadataRecorded = false;
      function recordInitialWorldMetadata() {
        if (initialMetadataRecorded) return;
        initialMetadataRecorded = true;
        state.camera.position = [...data.spawn.position];
        state.camera.yaw = data.spawn.yaw;
        worldName.textContent = data.name;
        connectionLabel.textContent = "WORLD ONLINE";
        actions.recordJournalEntry("world", data.id, data.name);
        validateLoadedPortals(data);
        const validation = validateWorldDocument(data);
        if (!validation.ok) console.warn("World validation:", validation.errors[0]);
      }

      if (readInitialBrooklynEnginePreference() === "three" && isBrooklynStreetData(data)) {
        state.world = {
          engine: "three",
          environment: "street",
          data,
          name: data.name,
          mode: "exterior",
          activeHome: null,
          transitioning: false,
          portals: data.portals || []
        };
        actions.reportSplashStage?.("street");
        recordInitialWorldMetadata();
        actions.reportSplashStage?.("dusk");
        const switched = await switchBrooklynEngine("three", { announce: false });
        if (switched.aborted || isRendererDisposed()) return;
        if (switched.ok) {
          actions.reportSplashStage?.("details");
          moduleRegistry.notifyWorldLoad(getModuleContext());
          onReady();
          return;
        }
        token = beginTravelGeneration();
      }

      const legacy = await ensureLegacyRenderer();
      if (!legacy || !isTravelCurrent(token)) return;
      if (!isLegacySupported()) {
        actions.dismissSplash?.("error");
        actions.showError("This browser does not support WebGL. Try a current version of Chrome, Edge, or Firefox.");
        return;
      }
      state.world = renderer.createWorldPrograms(data.name);
      state.webgl1World = state.world;
      activateEngine("webgl1", { reason: "initial" });
      renderer.buildWorldGeometry(state.world, data);
      if (!initialMetadataRecorded) actions.reportSplashStage?.("street");
      setActiveScene(state.world.exterior, "exterior");
      recordInitialWorldMetadata();
      actions.reportSplashStage?.("details");
      moduleRegistry.notifyWorldLoad(getModuleContext());
      onReady();
    } catch (error) {
      if (isRendererDisposed()) return;
      actions.dismissSplash?.("error");
      actions.showError(`Unable to start the world: ${error.message}`);
    }
  }

  return {
    worldUrl: resolveRelativeWorldUrl,
    resolveWorldUrl,
    isBlocked,
    crossedHomeDoor,
    crossedHomeExit,
    crossedWorldPortal,
    enterHome,
    exitHome,
    transitionThroughPortal,
    travelThroughMenu,
    switchBrooklynEngine,
    toggleBrooklynEngine,
    getBrooklynEngineMenuState,
    leaveWorld,
    loadInitialWorld
  };
}
