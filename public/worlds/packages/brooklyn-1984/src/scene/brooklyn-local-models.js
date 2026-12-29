// Local, provenance-registered Brooklyn street-prop and vehicle glTF models.
// Each model loads asynchronously through asset-loader.js and replaces its
// matching procedural prop only after every model for that prop type loaded
// successfully. Under ?renderer=procedural, in Node (no GLTFLoader), or on any
// load failure the procedural props stay untouched and nothing throws.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { detectDeviceTier, estimateObjectVramBytes } from "../../../../../src/core/engine/asset-budget.js";
import { createAssetStreamScheduler, RESIDENCY_POLICIES, STREAM_STAGES } from "../../../../../src/core/engine/asset-stream-scheduler.js";

export const GLB_MAGIC = 0x46546c67;
export const GLB_JSON_CHUNK = 0x4e4f534a;
export const BROOKLYN_RENAULT5_ID = "brooklyn-renault-5";
export const BROOKLYN_RENAULT5_TARGET_LENGTH = 3.55;
// Scaled footprint matching renault-5.glb normalized to target length 3.55m.
export const BROOKLYN_RENAULT5_DIMENSIONS = Object.freeze({
  width: 1.644,
  height: 1.307,
  length: BROOKLYN_RENAULT5_TARGET_LENGTH,
  halfWidth: 0.822,
  halfHeight: 0.654,
  halfLength: 1.775,
  parkHalfX: 0.92,
  parkHalfZ: 1.88
});

// Provenance ids double as the runtime asset-loader keys. Heights are the
// real-world metres each model is normalized to; source bounds are measured
// with THREE.Box3 at load time.
export const BROOKLYN_LOCAL_MODELS = Object.freeze([
  Object.freeze({ id: "brooklyn-street-lamp-01", propType: "lamp", targetHeight: 4.5 }),
  Object.freeze({ id: "brooklyn-street-lamp-02", propType: "lamp", targetHeight: 1.1, mount: "wall", wallMountY: 2.65 }),
  Object.freeze({ id: "brooklyn-metal-trash-can", propType: "trash", targetHeight: 0.88 }),
  Object.freeze({ id: "brooklyn-modular-street-seating", propType: "bench", targetHeight: 0.86 }),
  Object.freeze({ id: "brooklyn-exterior-aircon-unit", propType: "aircon", targetHeight: 0.58 }),
  Object.freeze({ id: BROOKLYN_RENAULT5_ID, propType: "car", targetLength: BROOKLYN_RENAULT5_TARGET_LENGTH })
]);

const MODEL_PRIORITY = Object.freeze({
  car: 1.6,
  lamp: 1.25,
  bench: 1.1,
  trash: 1.0,
  aircon: 0.85
});

const MODEL_ESTIMATED_BYTES = Object.freeze({
  "brooklyn-street-lamp-01": 1450478,
  "brooklyn-street-lamp-02": 1456882,
  "brooklyn-metal-trash-can": 1093004,
  "brooklyn-modular-street-seating": 2215656,
  "brooklyn-exterior-aircon-unit": 583494,
  "brooklyn-renault-5": 390770
});

const GLOW_MATERIAL_RE = /glass|bulb/i;
const RENAULT5_DETAIL_RE = /badge|logo|plate|lettering/i;
const DEFAULT_STREET_ROAD_HALF = 5.5;
const DEFAULT_STREET_SIDEWALK_WIDTH = 1.0;
const DEFAULT_OBSERVER = Object.freeze({ x: 0, z: 0 });

/**
 * Derive curb (`roadHalf`), sidewalk width, and building facade offset
 * (`facadeX`) from street metadata or explicit bounds. Defaults to 11m road
 * and 1m sidewalk (`5.5` / `6.5`) when metadata is omitted.
 */
export function resolveStreetSidewalkBounds(streetOrBounds = null) {
  const src = streetOrBounds && typeof streetOrBounds === "object" ? streetOrBounds : {};
  const roadHalf = Number.isFinite(src.roadHalf) && src.roadHalf > 0
    ? src.roadHalf
    : (Number.isFinite(src.width) && src.width > 0 ? src.width * 0.5 : DEFAULT_STREET_ROAD_HALF);
  const sidewalkWidth = Number.isFinite(src.sidewalkWidth) && src.sidewalkWidth > 0
    ? src.sidewalkWidth
    : DEFAULT_STREET_SIDEWALK_WIDTH;
  const facadeX = Number.isFinite(src.facadeX) && src.facadeX > roadHalf
    ? src.facadeX
    : roadHalf + sidewalkWidth;
  return { roadHalf, sidewalkWidth, facadeX };
}

/**
 * Resolve the world-space transform for a wall-mounted AC unit. The model is
 * centered on X/Z and seated on its base at Y. `wallZ` is the exterior wall
 * face the back/bracket must rest against (facing +1 = into +Z alley, -1 = -Z).
 * Returns center position plus back/front face Z for collision/flush tests.
 */
export function resolveAirconMountTransform(mount = {}, modelDepth = 0, clearance = 0.008) {
  const facing = mount?.facing === -1 ? -1 : 1;
  const wallZ = Number.isFinite(mount?.wallZ) ? mount.wallZ : 0;
  const depth = Number.isFinite(modelDepth) && modelDepth > 0 ? modelDepth : 0;
  const halfDepth = depth * 0.5;
  const safeClearance = Number.isFinite(clearance) ? Math.max(0.005, clearance) : 0.008;
  const centerZ = wallZ + facing * (halfDepth + safeClearance);
  return {
    x: Number.isFinite(mount?.x) ? mount.x : 0,
    y: Number.isFinite(mount?.y) ? mount.y : 2.1,
    z: centerZ,
    facing,
    wallZ,
    halfDepth,
    depth,
    clearance: safeClearance,
    backFaceZ: wallZ + facing * safeClearance,
    frontFaceZ: wallZ + facing * (depth + safeClearance)
  };
}

export const BROOKLYN_INTERIOR_AC_GRILLE_ID = "brooklyn-interior-ac-grille";

/**
 * Paired indoor window-AC front grille transform matching an exterior AC mount.
 * Places the compact beige grille flush on the opposite (interior) face of the
 * wall so windows holding an exterior AC unit display a clean indoor front box.
 */
export function resolveInteriorAirconGrilleTransform(
  mount = {},
  { wallThickness = 0.28, grilleDepth = 0.08, clearance = 0.008 } = {}
) {
  const extFacing = mount?.facing === -1 ? -1 : 1;
  const intFacing = -extFacing;
  const extWallZ = Number.isFinite(mount?.wallZ) ? mount.wallZ : 0;
  const thickness = Number.isFinite(wallThickness) && wallThickness > 0 ? wallThickness : 0.28;
  const depth = Number.isFinite(grilleDepth) && grilleDepth > 0 ? grilleDepth : 0.08;
  const safeClearance = Number.isFinite(clearance) ? Math.max(0.005, clearance) : 0.008;
  const intWallZ = extWallZ - extFacing * thickness;
  const halfDepth = depth * 0.5;
  return {
    x: Number.isFinite(mount?.x) ? mount.x : 0,
    y: Number.isFinite(mount?.y) ? mount.y : 2.1,
    z: intWallZ + intFacing * (halfDepth + safeClearance),
    facing: intFacing,
    yawOffset: intFacing > 0 ? Math.PI : 0,
    wallZ: intWallZ,
    depth,
    halfDepth,
    clearance: safeClearance,
    backFaceZ: intWallZ + intFacing * safeClearance,
    frontFaceZ: intWallZ + intFacing * (depth + safeClearance)
  };
}

/** Pair exterior AC mounts with optional interior grille descriptors. */
export function resolvePairedAirconMounts(mounts = [], options = {}) {
  if (!Array.isArray(mounts)) return [];
  return mounts.map(mount => ({
    mount,
    exterior: resolveAirconMountTransform(mount, options.modelDepth ?? 0, mount?.clearance ?? options.clearance ?? 0.008),
    interior: mount?.interiorGrille === true
      ? resolveInteriorAirconGrilleTransform(mount, options)
      : null
  }));
}

/**
 * Tint glass/bulb materials on a lamp prototype without mutating shared
 * materials from the asset loader cache. Returns the number of cloned materials.
 */
export function tintLampGlow(root, ownedMaterials = null) {
  const clonedBySource = new Map();
  let clonedCount = 0;

  function resolveTinted(material) {
    if (!material || typeof material.name !== "string" || !GLOW_MATERIAL_RE.test(material.name)) {
      return material;
    }
    if (!material.emissive?.setHex) return material;
    if (clonedBySource.has(material)) return clonedBySource.get(material);

    const target = typeof material.clone === "function" ? material.clone() : material;
    target.emissive.setHex(0xffc27a);
    target.emissiveIntensity = 0.65;
    target.needsUpdate = true;
    clonedBySource.set(material, target);
    if (target !== material) {
      clonedCount += 1;
      ownedMaterials?.add?.(target);
    }
    return target;
  }

  root?.traverse?.(node => {
    if (!node.material) return;
    if (Array.isArray(node.material)) {
      let replaced = false;
      const nextMaterials = node.material.map(material => {
        const next = resolveTinted(material);
        if (next !== material) replaced = true;
        return next;
      });
      if (replaced) node.material = nextMaterials;
    } else {
      const next = resolveTinted(node.material);
      if (next !== node.material) node.material = next;
    }
  });
  return clonedCount;
}

export function isRenault5BadgeOrPlate(name) {
  return typeof name === "string" && RENAULT5_DETAIL_RE.test(name);
}

/**
 * Validate a GLB v2 header in a platform-neutral way. Returns
 * `{ ok, version, length, jsonLength }` or `{ ok: false, reason }`.
 */
export function parseGlbHeader(bytes) {
  if (!bytes || typeof bytes.length !== "number" || bytes.length < 20) {
    return { ok: false, reason: "too-short" };
  }
  const view = bytes instanceof DataView
    ? bytes
    : new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== GLB_MAGIC) return { ok: false, reason: "magic" };
  const version = view.getUint32(4, true);
  if (version !== 2) return { ok: false, reason: "version" };
  const length = view.getUint32(8, true);
  if (length !== bytes.length) return { ok: false, reason: "length" };
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(16, true) !== GLB_JSON_CHUNK) return { ok: false, reason: "json-chunk" };
  if (20 + jsonLength > bytes.length) return { ok: false, reason: "json-bounds" };
  return { ok: true, version, length, jsonLength };
}

/**
 * Clamp a ground-mounted sidewalk prop's center X so its footprint stays
 * strictly between the curb edge (`roadHalf`) and the building facade
 * (`facadeX`). Coordinates inside the roadway are returned unchanged.
 */
export function clampSidewalkPropX(
  x,
  halfWidth = 0,
  { roadHalf = DEFAULT_STREET_ROAD_HALF, facadeX = DEFAULT_STREET_ROAD_HALF + DEFAULT_STREET_SIDEWALK_WIDTH, curbMargin = 0.06, wallMargin = 0.02 } = {}
) {
  if (!Number.isFinite(x)) return 0;
  const absX = Math.abs(x);
  if (absX < roadHalf - 0.5) return x;
  const sign = x < 0 ? -1 : 1;
  const hw = Math.max(0, Number.isFinite(halfWidth) ? halfWidth : 0);
  const minAbs = roadHalf + curbMargin + hw;
  const maxAbs = facadeX - wallMargin - hw;
  if (minAbs > maxAbs) {
    return sign * (roadHalf + (facadeX - roadHalf) * 0.5);
  }
  return sign * Math.max(minAbs, Math.min(maxAbs, absX));
}

/** All manifest entries for one procedural prop type. */
export function getLocalModelsForType(propType) {
  return BROOKLYN_LOCAL_MODELS.filter(model => model.propType === propType);
}

function isProceduralMeshList(value) {
  return Array.isArray(value) && value.length > 0;
}

function measureBox(THREE, object3d) {
  const box = new THREE.Box3().setFromObject(object3d);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  return { box, size, center };
}

/**
 * Scale a loaded glTF root to a real-world height, rotate it, and record the
 * offsets that seat it on the ground (min Y) centered on its X/Z footprint.
 * The root itself stays at the origin so every clone shares the same numbers.
 */
export function prepareLocalModelPrototype(THREE, root, { targetHeight = 1, yaw = 0 } = {}) {
  if (!THREE || !root) return null;
  const normalized = typeof root.clone === "function" ? root.clone(true) : root;
  normalized.position.set(0, 0, 0);
  normalized.scale.setScalar(1);
  normalized.rotation.y = yaw;
  normalized.updateMatrixWorld(true);

  const initial = measureBox(THREE, normalized);
  const scale = initial.size.y > 1e-6 ? targetHeight / initial.size.y : 1;
  normalized.scale.setScalar(scale);
  normalized.updateMatrixWorld(true);

  const fitted = measureBox(THREE, normalized);
  // Instances re-apply `scale` and `yaw` to a clone of this normalized root.
  normalized.position.set(0, 0, 0);
  normalized.scale.setScalar(1);
  normalized.rotation.y = 0;
  normalized.updateMatrixWorld(true);

  return {
    root: normalized,
    scale,
    yaw,
    size: [fitted.size.x, fitted.size.y, fitted.size.z],
    offset: [-fitted.center.x, -fitted.box.min.y, -fitted.center.z]
  };
}

function hideRenault5Details(root) {
  const hiddenNames = new Set();
  root.traverse?.(node => {
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    const excluded = isRenault5BadgeOrPlate(node.name)
      || isRenault5BadgeOrPlate(node.geometry?.name)
      || materials.some(material => {
        if (isRenault5BadgeOrPlate(material?.name)) return true;
        return material && Object.values(material).some(value =>
          value?.isTexture && isRenault5BadgeOrPlate(value.name)
        );
      });
    if (!excluded) return;
    node.visible = false;
    hiddenNames.add(node.name || node.geometry?.name || materials.find(material =>
      isRenault5BadgeOrPlate(material?.name)
    )?.name || "unnamed-renault5-detail");
  });
  return [...hiddenNames];
}

function tuneRenault5Materials(root) {
  const adjustedMaterials = new Set();
  root.traverse?.(node => {
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (!material || adjustedMaterials.has(material)) continue;
      adjustedMaterials.add(material);
      if (material.name === "Chrome") {
        material.metalness = 0.72;
        material.roughness = 0.24;
        material.needsUpdate = true;
      } else if (material.name === "Paint_Yellow") {
        material.roughness = 0.28;
        material.needsUpdate = true;
      }
    }
  });
}

function prepareRenault5Prototype(THREE, root) {
  if (!THREE || !root) return null;
  const normalized = typeof root.clone === "function" ? root.clone(true) : root;
  const hiddenNames = hideRenault5Details(normalized);
  tuneRenault5Materials(normalized);
  const yaw = -Math.PI / 2;
  normalized.position.set(0, 0, 0);
  normalized.scale.setScalar(1);
  normalized.rotation.y = yaw;
  normalized.updateMatrixWorld(true);

  const initial = measureBox(THREE, normalized);
  const scale = initial.size.z > 1e-6 ? BROOKLYN_RENAULT5_TARGET_LENGTH / initial.size.z : 1;
  normalized.scale.setScalar(scale);
  normalized.updateMatrixWorld(true);

  const fitted = measureBox(THREE, normalized);
  normalized.position.set(0, 0, 0);
  normalized.scale.setScalar(1);
  normalized.rotation.y = 0;
  normalized.updateMatrixWorld(true);

  return {
    prototype: {
      root: normalized,
      scale,
      yaw,
      size: [fitted.size.x, fitted.size.y, fitted.size.z],
      offset: [-fitted.center.x, -fitted.box.min.y, -fitted.center.z]
    },
    hiddenNames
  };
}

/**
 * Clone one normalized prototype into a fresh wrapper so placements share the
 * prototype's GPU geometries, materials, and textures.
 */
export function instantiateLocalModel(THREE, prototype, { x = 0, y = 0, z = 0, yawOffset = 0 } = {}) {
  if (!THREE || !prototype?.root) return null;
  const wrapper = new THREE.Group();
  if (typeof prototype.modelId === "string" && prototype.modelId) {
    wrapper.name = prototype.modelId;
  }
  wrapper.position.set(x, y, z);
  const instance = prototype.root.clone(true);
  instance.scale.multiplyScalar(prototype.scale);
  instance.rotation.y = prototype.yaw + yawOffset;
  // The centering offset was measured before yawOffset, so rotate it with the
  // instance to keep the footprint centered on the placement point.
  const cos = Math.cos(yawOffset);
  const sin = Math.sin(yawOffset);
  instance.position.set(
    prototype.offset[0] * cos + prototype.offset[2] * sin,
    prototype.offset[1],
    -prototype.offset[0] * sin + prototype.offset[2] * cos
  );
  wrapper.add(instance);
  return wrapper;
}

/**
 * Create the async placer. Prototype geometry/textures stay owned by the asset
 * loader cache; any cloned per-prototype lamp-glow materials are tracked in
 * `ownedMaterials` and disposed on `dispose()`. All load queueing, concurrency
 * caps, and stats flow through `asset-stream-scheduler.js`.
 */
export function createBrooklynLocalModelPlacer({
  THREE = null,
  assetLoader = null,
  enabled = true,
  onPlaced = null,
  deviceTier = undefined,
  maxConcurrentLoads = undefined,
  scheduler = null,
  street = null,
  streetBounds = null
} = {}) {
  let disposed = false;
  let placedCount = 0;
  const prototypePromises = new Map();
  const pendingTasks = new Map();
  const ownedMaterials = new Set();
  const modelById = new Map(BROOKLYN_LOCAL_MODELS.map(model => [model.id, model]));
  const defaultStreetBounds = streetBounds || street || null;

  const resolvedTier = deviceTier === "mobile" || deviceTier === "desktop"
    ? deviceTier
    : detectDeviceTier();
  const ownsScheduler = !scheduler;

  function resolveWaiters(id, value) {
    const task = pendingTasks.get(id);
    if (!task) return;
    pendingTasks.delete(id);
    for (const resolve of task.waiters) resolve(value);
  }

  function drainAfterLoad(key) {
    if (disposed) return;
    activeScheduler.update(DEFAULT_OBSERVER);
    const task = pendingTasks.get(key);
    if (!task) return;
    const state = activeScheduler.getAssetState(key);
    if (!state || (state.loadingKey === null && state.committedStage === STREAM_STAGES.PROXY)) {
      resolveWaiters(key, null);
    }
  }

  function localLoadResource(_url, { key, signal }) {
    const task = pendingTasks.get(key);
    if (disposed || signal?.aborted || !task) {
      if (!disposed) queueMicrotask(() => drainAfterLoad(key));
      return null;
    }
    const rawPromise = Promise.resolve()
      .then(() => (disposed || signal?.aborted ? null : task.run()))
      .catch(() => null);
    rawPromise.then(
      () => queueMicrotask(() => drainAfterLoad(key)),
      () => queueMicrotask(() => drainAfterLoad(key))
    );
    return rawPromise;
  }

  function localOnCommitStage({ id, stage, resource }) {
    if (stage === STREAM_STAGES.LOD0 && resource !== null) {
      resolveWaiters(id, disposed ? null : resource);
    }
  }

  const activeScheduler = scheduler || createAssetStreamScheduler({
    tier: resolvedTier,
    maxConcurrentLoads,
    maxActivationsPerStep: BROOKLYN_LOCAL_MODELS.length,
    frameCommitBudgetMs: Infinity,
    maxRetries: 1
  });

  // Register every model up front without lod0 so stats reflect all 6 models
  // at proxy stage without triggering unsolicited loads before place() runs.
  for (const model of BROOKLYN_LOCAL_MODELS) {
    activeScheduler.registerAsset({
      id: model.id,
      assetClass: model.propType === "car" ? "vehicle" : "prop",
      residency: RESIDENCY_POLICIES.SHARED_PERSISTENT,
      priorityWeight: MODEL_PRIORITY[model.propType] || 1.0,
      loadResource: localLoadResource,
      onCommitStage: localOnCommitStage
    });
  }

  function scheduleLoad(id, propType, run) {
    if (disposed) return Promise.resolve(null);
    const existing = pendingTasks.get(id);
    if (existing) {
      return new Promise(resolve => {
        existing.waiters.push(resolve);
      });
    }
    const model = modelById.get(id);
    return new Promise(resolve => {
      pendingTasks.set(id, { run, waiters: [resolve] });
      activeScheduler.registerAsset({
        id,
        assetClass: propType === "car" ? "vehicle" : "prop",
        residency: RESIDENCY_POLICIES.SHARED_PERSISTENT,
        priorityWeight: MODEL_PRIORITY[propType] || 1.0,
        loadResource: localLoadResource,
        onCommitStage: localOnCommitStage,
        lod0: {
          key: id,
          url: id,
          estimatedBytes: MODEL_ESTIMATED_BYTES[id] || 0,
          enterRadius: Infinity,
          exitRadius: Infinity
        }
      });
      activeScheduler.update(DEFAULT_OBSERVER);
      const state = activeScheduler.getAssetState(id);
      if (state && state.committedStage === STREAM_STAGES.LOD0 && pendingTasks.has(id)) {
        resolveWaiters(id, null);
      } else if (!model && pendingTasks.has(id)) {
        resolveWaiters(id, null);
      }
    });
  }

  function isEnabled() {
    return Boolean(enabled) && !disposed && Boolean(assetLoader);
  }

  function getPropPrototype(model, { isLamp = false } = {}) {
    if (prototypePromises.has(model.id)) return prototypePromises.get(model.id);
    const promise = scheduleLoad(model.id, model.propType, async () => {
      try {
        const root = await assetLoader.loadOptionalGltf(model.id);
        if (disposed || !root) return null;
        const prototype = prepareLocalModelPrototype(THREE, root, {
          targetHeight: model.targetHeight,
          yaw: model.yaw || 0
        });
        if (!prototype) return null;
        prototype.modelId = model.id;
        if (isLamp) tintLampGlow(prototype.root, ownedMaterials);
        const measuredBytes = estimateObjectVramBytes(prototype.root);
        return {
          resource: prototype,
          bytes: measuredBytes > 0 ? measuredBytes : (MODEL_ESTIMATED_BYTES[model.id] || 0)
        };
      } catch {
        return null;
      }
    }).then(result => {
      if ((disposed || !result) && prototypePromises.get(model.id) === promise) {
        prototypePromises.delete(model.id);
      }
      return result;
    });
    prototypePromises.set(model.id, promise);
    return promise;
  }

  function getRenault5Prototype() {
    if (prototypePromises.has(BROOKLYN_RENAULT5_ID)) return prototypePromises.get(BROOKLYN_RENAULT5_ID);
    const promise = scheduleLoad(BROOKLYN_RENAULT5_ID, "car", async () => {
      try {
        const root = await assetLoader.loadOptionalGltf(BROOKLYN_RENAULT5_ID);
        if (disposed || !root) return null;
        const prepared = prepareRenault5Prototype(THREE, root);
        if (!prepared?.prototype) return null;
        prepared.prototype.modelId = BROOKLYN_RENAULT5_ID;
        const measuredBytes = estimateObjectVramBytes(prepared.prototype.root);
        return {
          resource: prepared,
          bytes: measuredBytes > 0 ? measuredBytes : (MODEL_ESTIMATED_BYTES[BROOKLYN_RENAULT5_ID] || 0)
        };
      } catch {
        return null;
      }
    }).then(result => {
      if ((disposed || !result) && prototypePromises.get(BROOKLYN_RENAULT5_ID) === promise) {
        prototypePromises.delete(BROOKLYN_RENAULT5_ID);
      }
      return result;
    });
    prototypePromises.set(BROOKLYN_RENAULT5_ID, promise);
    return promise;
  }

  async function placePropType({
    parent,
    type,
    items,
    proceduralMeshes,
    streetSurfaceY = null,
    sidewalkBounds = null
  }) {
    const models = getLocalModelsForType(type);
    if (!items.length || !models.length) return 0;
    const prototypes = [];
    for (const model of models) {
      const prototype = await getPropPrototype(model, { isLamp: type === "lamp" });
      if (disposed) return 0;
      // Any failed model keeps the whole procedural set untouched.
      if (!prototype) return 0;
      prototypes.push(prototype);
    }
    if (!prototypes.length) return 0;

    const bounds = resolveStreetSidewalkBounds(sidewalkBounds);
    const resolveSurfaceY = typeof streetSurfaceY === "function" ? streetSurfaceY : null;
    for (const mesh of proceduralMeshes) mesh.visible = false;
    let placed = 0;
    items.forEach((item, index) => {
      const position = Array.isArray(item?.position) ? item.position : [0, 0, 0];
      const rawX = Number.isFinite(position[0]) ? position[0] : 0;
      const y = resolveSurfaceY ? resolveSurfaceY(rawX) : 0.18;
      const z = Number.isFinite(position[2]) ? position[2] : 0;
      const model = models[index % models.length];
      const prototype = prototypes[index % prototypes.length];
      const facing = typeof item?.facing === "number" ? item.facing : 1;
      const isWallMount = model.mount === "wall" && Math.abs(rawX) >= bounds.roadHalf - 0.5;

      let x = rawX;
      let yawOffset = 0;
      if (isWallMount) {
        const inward = rawX < 0 ? 1 : -1;
        const faceX = rawX < 0 ? -bounds.facadeX : bounds.facadeX;
        // street_lamp_02 backplate sits at local -Z and projects toward +Z.
        yawOffset = inward > 0 ? Math.PI / 2 : -Math.PI / 2;
        x = faceX + inward * ((prototype.size?.[2] ?? 0.5) * 0.5);
      } else {
        // The modular seating runs along its local X; the procedural bench
        // runs along Z, so turn it a quarter turn (and flip it when facing -1).
        yawOffset = type === "bench" ? Math.PI / 2 + (facing < 0 ? Math.PI : 0) : 0;
        const halfX = type === "bench"
          ? (prototype.size?.[2] ?? 0.67) * 0.5
          : (prototype.size?.[0] ?? 0.5) * 0.5;
        x = clampSidewalkPropX(rawX, halfX, { roadHalf: bounds.roadHalf, facadeX: bounds.facadeX });
      }

      const wrapper = instantiateLocalModel(THREE, prototype, { x, y, z, yawOffset });
      if (wrapper) {
        if (isWallMount && Number.isFinite(model.wallMountY) && wrapper.children?.[0]) {
          wrapper.children[0].position.y += model.wallMountY - y;
        }
        parent.add(wrapper);
        placed += 1;
      }
    });
    return placed;
  }

  async function placeAircons({ parent, mounts }) {
    const models = getLocalModelsForType("aircon");
    if (!mounts.length || !models.length) return 0;
    const prototype = await getPropPrototype(models[0]);
    if (disposed || !prototype) return 0;
    const depth = prototype.size[2];
    let placed = 0;
    for (const mount of mounts) {
      const t = resolveAirconMountTransform(mount, depth, mount.clearance);
      // wallZ is the exterior wall face the back/bracket should sit against.
      // Center is halfDepth + clearance away so the back face rests flush with a
      // tiny anti-Z-fighting gap and never penetrates behind the wall.
      const wrapper = instantiateLocalModel(THREE, prototype, {
        x: t.x,
        y: t.y,
        z: t.z,
        yawOffset: t.facing > 0 ? 0 : Math.PI
      });
      if (!wrapper) continue;
      parent.add(wrapper);
      placed += 1;
    }
    return placed;
  }

  async function placeRenault5({ parent, slots = [], roadSurfaceY = null, hideProceduralSlot = null, onPlacedInstance = null } = {}) {
    if (!isEnabled() || !THREE || !parent || !slots.length) return { placed: 0, hiddenNames: [] };
    const prepared = await getRenault5Prototype();
    if (disposed || !prepared?.prototype) return { placed: 0, hiddenNames: [] };
    const { prototype, hiddenNames } = prepared;

    let placed = 0;
    for (const slot of slots) {
      const position = Array.isArray(slot?.position) ? slot.position : [0, 0, 0];
      const x = Number.isFinite(position[0]) ? position[0] : 0;
      const y = typeof roadSurfaceY === "function" ? roadSurfaceY(x) : 0.02;
      const z = Number.isFinite(position[2]) ? position[2] : 0;
      const yaw = Number.isFinite(slot?.yaw) ? slot.yaw : 0;
      // Rotate the wrapper itself so runtime driving updates rotation.y cleanly
      // while the normalized GLB nose stays oriented along local -Z.
      const wrapper = instantiateLocalModel(THREE, prototype, {
        x,
        y,
        z,
        yawOffset: 0
      });
      if (!wrapper) continue;
      wrapper.rotation.y = yaw;
      parent.add(wrapper);
      if (Number.isInteger(slot.slotIndex) && typeof hideProceduralSlot === "function") {
        hideProceduralSlot(slot.slotIndex);
      }
      if (typeof onPlacedInstance === "function") {
        onPlacedInstance({
          slotIndex: slot.slotIndex,
          carId: slot.carId || `renault-5-slot-${slot.slotIndex}`,
          wrapper,
          position: [x, y, z],
          yaw
        });
      }
      placed += 1;
    }
    placedCount += placed;
    if (placed > 0 && typeof onPlaced === "function") onPlaced(placed);
    return { placed, hiddenNames };
  }

  /**
   * Place every local model for a built street-prop set. Resolves with the
   * number of instances added; never rejects on a missing loader or asset.
   */
  async function place({
    parent = null,
    airconParent = null,
    streetProps = null,
    streetSurfaceY = null,
    airconMounts = [],
    street: placeStreet = null,
    streetBounds: placeStreetBounds = null
  } = {}) {
    if (!isEnabled() || !parent || !streetProps) return { placed: 0 };
    const resolveSurfaceY = typeof streetSurfaceY === "function"
      ? streetSurfaceY
      : (typeof streetProps?.streetSurfaceY === "function" ? streetProps.streetSurfaceY : null);
    const sidewalkBounds = resolveStreetSidewalkBounds(
      placeStreetBounds || placeStreet || streetProps?.street || defaultStreetBounds
    );
    let placed = 0;
    const furniture = streetProps.furniture || {};
    const procedural = streetProps.proceduralMeshes || {};
    for (const type of ["lamp", "bench", "trash"]) {
      const items = Array.isArray(furniture[type]) ? furniture[type] : [];
      const meshes = isProceduralMeshList(procedural[type]) ? procedural[type] : [];
      placed += await placePropType({
        parent,
        type,
        items,
        proceduralMeshes: meshes,
        streetSurfaceY: resolveSurfaceY,
        sidewalkBounds
      });
      if (disposed) return { placed };
    }
    placed += await placeAircons({
      parent: airconParent || parent,
      mounts: Array.isArray(airconMounts) ? airconMounts : []
    });
    placedCount += placed;
    if (placed > 0 && typeof onPlaced === "function") onPlaced(placed);
    return { placed };
  }

  function getStreamStats() {
    const stats = activeScheduler.getStats();
    const tierCfg = activeScheduler.getTierConfig();
    return {
      ...stats,
      loaded: stats.committedByStage.lod0,
      tier: tierCfg.tier,
      maxConcurrentLoads: tierCfg.maxConcurrentLoads
    };
  }

  function dispose() {
    disposed = true;
    for (const id of [...pendingTasks.keys()]) {
      resolveWaiters(id, null);
    }
    pendingTasks.clear();
    prototypePromises.clear();
    if (ownsScheduler) {
      activeScheduler.disposeAll();
    } else {
      for (const model of BROOKLYN_LOCAL_MODELS) {
        activeScheduler.unregisterAsset(model.id);
      }
    }
    for (const material of ownedMaterials) {
      material?.dispose?.();
    }
    ownedMaterials.clear();
  }

  return {
    place,
    placeRenault5,
    dispose,
    isEnabled,
    getStreamStats,
    getPlacedCount: () => placedCount
  };
}
