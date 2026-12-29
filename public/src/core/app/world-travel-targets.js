import { resolveWorldRegistry, validateWorldPortals } from "../worlds/world-registry.js";
import { fetchWithTimeout } from "../fetch-with-timeout.js";
import { registerRenderableWorldPackages } from "../engine/portal-normalizer.js";
import { registerKnownWorldIds } from "../../hub/hub-router.js";
import { isBrooklynStreetData } from "../worlds/renderer-preference.js";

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

export function createWorldTravelTargets({ state, actions }) {
  let worldRegistry = null;
  let worldRegistryIndex = null;
  let worldPackageManifests = [];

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

  function getTargetRealmTypes() {
    const targetRealmTypes = {};
    if (worldRegistryIndex?.ok) {
      for (const entry of worldRegistryIndex.worlds) targetRealmTypes[entry.path] = entry.realmType;
    }
    return targetRealmTypes;
  }

  function validateLoadedPortals(data) {
    if (!worldRegistryIndex?.ok) return;
    const targetRealmTypes = getTargetRealmTypes();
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

  function getCurrentRealmType() {
    if (state.world?.data?.realm) return state.world.data.realm;
    const current = worldRegistryIndex?.worlds?.find(entry => entry.path === state.currentWorldPath);
    return current?.realmType ?? "era";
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

  return {
    resolveRelativeWorldUrl,
    loadWorldRegistry,
    validateLoadedPortals,
    resolveWorldReference,
    resolveWorldUrl,
    getCurrentRealmType,
    getTargetRealmTypes,
    getWorldRegistry: () => worldRegistry,
    getWorldRegistryIndex: () => worldRegistryIndex,
    getWorldPackageManifests: () => worldPackageManifests,
    fetchSiblingBrooklynData,
    isBlocked,
    crossedHomeDoor,
    crossedHomeExit,
    crossedWorldPortal
  };
}
