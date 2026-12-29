// Pure GLB cast specifications, bench seating math, unnamed procedural NPC
// suppression helpers, and old_man_walker crosswalk state machine.
// Zero DOM/WebGL imports; Node-runnable. Zero external URLs, zero Hebrew.

// modular_street_seating.glb raw POSITION metrics (verified from GLB accessors):
// metal frame y = 0..0.8669146, timber slats top surface y = 0.450.
export const BENCH_MODEL_RAW_HEIGHT = 0.8669146;
export const BENCH_MODEL_TARGET_HEIGHT = 0.86;
export const BENCH_MODEL_RAW_SEAT_TOP_Y = 0.45;
export const BENCH_MODEL_SCALE = BENCH_MODEL_TARGET_HEIGHT / BENCH_MODEL_RAW_HEIGHT;

export function computeBenchSeatSurfaceY(sidewalkY = 0.18) {
  const base = Number.isFinite(sidewalkY) ? sidewalkY : 0.18;
  return base + BENCH_MODEL_RAW_SEAT_TOP_Y * BENCH_MODEL_SCALE;
}

export function computeSeatedBenchPlacement(
  bench,
  { sidewalkY = 0.18, lateralOffsetZ = 0, forwardOffset = 0.06 } = {}
) {
  const pos = Array.isArray(bench?.position) ? bench.position : [0, 0, 0];
  const facing = bench?.facing === -1 ? -1 : 1;
  const seatSurfaceY = computeBenchSeatSurfaceY(sidewalkY);
  return {
    x: (Number.isFinite(pos[0]) ? pos[0] : 0) + facing * forwardOffset,
    y: Number.isFinite(sidewalkY) ? sidewalkY : 0.18,
    z: (Number.isFinite(pos[2]) ? pos[2] : 0) + lateralOffsetZ,
    // GLB characters face local +Z: +PI/2 faces +X (east), -PI/2 faces -X (west).
    yaw: facing > 0 ? Math.PI / 2 : -Math.PI / 2,
    seatSurfaceY,
    facing
  };
}

export const BROOKLYN_GLB_SKIP_PROCEDURAL_IDS = Object.freeze([
  "patrol-walker-1",
  "patrol-walker-2",
  "patrol-walker-3",
  "smoker",
  "seated-reader",
  "crossing-elder",
  "pharmacy-window-browser"
]);

export const BROOKLYN_FAMILY_TRIO_OBSTACLE = Object.freeze({
  kind: "family-trio",
  id: "family-trio",
  x: 5.82,
  z: 9.75,
  halfX: 0.45,
  halfZ: 1.35,
  radius: 0.6
});

export const BROOKLYN_VINYL_CRATE_OBSTACLE = Object.freeze({
  kind: "vinyl-crate",
  id: "vinyl-crate",
  x: 6.2,
  z: -2.5,
  halfX: 0.31,
  halfZ: 0.25,
  radius: 0.31
});

export const CAST_STREAM_LOAD_RADIUS_M = 34;
export const CAST_STREAM_UNLOAD_RADIUS_M = 50;
export const CAST_INDOOR_LOAD_RADIUS_M = 5.5;
export const CAST_INDOOR_UNLOAD_RADIUS_M = 8.5;

export function getBrooklynCastSpecAnchor(spec) {
  if (!spec || typeof spec !== "object") return null;
  const x = Number(spec.worldX);
  const z = Number(spec.worldZ);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  return { x, z };
}

export function shouldWantBrooklynCastSpec(spec, observerX, observerZ, wasWanted = false) {
  const anchor = getBrooklynCastSpecAnchor(spec);
  if (!anchor) return false;
  const ox = Number(observerX);
  const oz = Number(observerZ);
  if (!Number.isFinite(ox) || !Number.isFinite(oz)) return false;
  const dx = ox - anchor.x;
  const dz = oz - anchor.z;
  const distSq = dx * dx + dz * dz;
  const indoor = Boolean(spec.indoor);
  const loadR = indoor ? CAST_INDOOR_LOAD_RADIUS_M : CAST_STREAM_LOAD_RADIUS_M;
  const unloadR = indoor ? CAST_INDOOR_UNLOAD_RADIUS_M : CAST_STREAM_UNLOAD_RADIUS_M;
  const radius = wasWanted ? unloadR : loadR;
  return distSq <= radius * radius;
}

// Single source of truth for all installed Brooklyn GLB cast characters (Blender 5.3 + MPFB 2.0.18).
export const BROOKLYN_GLB_CAST_SPECS = Object.freeze([
  Object.freeze({
    label: "man_smoker",
    assetId: "brooklyn-man-smoker",
    role: "smoker",
    targetHeight: 1.80,
    estimatedBytes: 2184664,
    defaultClip: "smoking_loop",
    static: true,
    worldX: 6.16,
    worldZ: 0.65,
    yaw: -Math.PI / 2,
    replacesProceduralId: "smoker",
    blinkSeed: 1
  }),
  Object.freeze({
    label: "woman_casual",
    assetId: "brooklyn-woman-casual",
    role: "window-watcher",
    targetHeight: 1.67,
    estimatedBytes: 1166420,
    defaultClip: "drinking",
    hasHandCoffeeCup: true,
    static: true,
    worldX: 6.18,
    worldZ: 5.75,
    yaw: Math.PI / 2,
    pointOfInterest: "marina-diner-window",
    blinkSeed: 2
  }),
  Object.freeze({
    label: "clerk_pharmacy",
    assetId: "brooklyn-clerk-pharmacy",
    role: "pharmacy-clerk",
    targetHeight: 1.69,
    estimatedBytes: 1181492,
    defaultClip: "standing_idle",
    secondaryClip: "bored",
    static: true,
    indoor: true,
    worldX: 11.62,
    worldY: 0.19,
    worldZ: -19.0,
    yaw: -Math.PI / 2,
    blinkSeed: 3
  }),
  Object.freeze({
    label: "elder_guard",
    assetId: "brooklyn-elder-guard",
    role: "seated-reader",
    targetHeight: 1.68,
    estimatedBytes: 1243196,
    defaultClip: "sitting",
    static: true,
    seated: true,
    benchId: "bench-west-north",
    worldX: -6.08,
    worldZ: 8.62,
    yaw: Math.PI / 2,
    lateralOffsetZ: -0.18,
    hasNewspaper: true,
    replacesProceduralId: "seated-reader",
    blinkSeed: 4
  }),
  Object.freeze({
    label: "man_suit",
    assetId: "brooklyn-man-suit",
    role: "seated-commuter",
    targetHeight: 1.81,
    estimatedBytes: 1140164,
    defaultClip: "sitting",
    static: true,
    seated: true,
    benchId: "bench-east-south",
    worldX: 6.08,
    worldZ: -22.2,
    yaw: -Math.PI / 2,
    headTurn: true,
    blinkSeed: 5
  }),
  Object.freeze({
    label: "man_worker",
    assetId: "brooklyn-man-worker",
    role: "walker",
    targetHeight: 1.78,
    estimatedBytes: 1351616,
    defaultClip: "walk_neutral",
    static: false,
    patrolId: "patrol-walker-1",
    side: -1,
    worldX: -5.95,
    worldZ: -3.0,
    corridorMinZ: -9.1,
    corridorMaxZ: -1.4,
    initialDirection: -1,
    speed: 0.78,
    yawOffset: Math.PI,
    blinkSeed: 6
  }),
  Object.freeze({
    label: "girl_kid",
    assetId: "brooklyn-girl-kid",
    role: "walker",
    targetHeight: 1.28,
    estimatedBytes: 1230532,
    defaultClip: "walk_neutral",
    static: false,
    patrolId: "patrol-walker-2",
    side: 1,
    worldX: 5.95,
    worldZ: -18.0,
    corridorMinZ: -20.8,
    corridorMaxZ: -14.7,
    initialDirection: 1,
    speed: 0.72,
    yawOffset: Math.PI,
    blinkSeed: 7
  }),
  Object.freeze({
    label: "baby_stroller",
    assetId: "brooklyn-baby-stroller",
    role: "walker-toddler",
    targetHeight: 0.72,
    estimatedBytes: 1109844,
    defaultClip: "walk_neutral",
    static: false,
    side: 1,
    worldX: 5.95,
    worldZ: 19.5,
    corridorMinZ: 17.5,
    corridorMaxZ: 22.6,
    initialDirection: 1,
    speed: 0.44,
    pedRadius: 0.14,
    strideCadenceScale: 0.72,
    yawOffset: Math.PI,
    blinkSeed: 8
  }),
  Object.freeze({
    label: "old_man_walker",
    assetId: "brooklyn-old-man-walker",
    role: "crossing-elder",
    targetHeight: 1.68,
    estimatedBytes: 1331720,
    defaultClip: "walk_old_man",
    static: false,
    worldX: -5.95,
    worldZ: 13.15,
    yaw: Math.PI / 2,
    yawOffset: 0,
    replacesProceduralId: "crossing-elder",
    crossingRoute: Object.freeze({
      crosswalkZ: 13.15,
      nearX: -5.95,
      farX: 5.95,
      speed: 0.56,
      waitSeconds: 2.2,
      maxYawRate: 1.4,
      trafficWindowZ: 18
    }),
    blinkSeed: 9
  })
]);

// --- Unnamed procedural NPC suppression near static GLB cast slots ---
// atlantic-ave.json carries many people entries without an `id`; skipProceduralIds
// only matches named ids, so those bald low-poly rigs used to spawn on top of the
// GLB cast (e.g. [6.15,0,7.6] behind woman_casual, [5.45,0,1] near Frank).
// In Three.js/GLB mode the scene adapter filters unnamed static people within
// this radius of any static slot. Procedural mode never calls this filter.
export const UNNAMED_PROCEDURAL_SUPPRESSION_RADIUS_M = 2.6;

export function isUnnamedStaticPerson(person) {
  return Boolean(person && !person.id && !person.patrol && !person.smoker);
}

export function shouldSuppressUnnamedProceduralNearGlbSlot(person, specs = BROOKLYN_GLB_CAST_SPECS, radiusM = UNNAMED_PROCEDURAL_SUPPRESSION_RADIUS_M) {
  if (!isUnnamedStaticPerson(person)) return false;
  const pos = Array.isArray(person.position) ? person.position : null;
  if (!pos || !Number.isFinite(pos[0]) || !Number.isFinite(pos[2])) return false;
  const radius = Number.isFinite(radiusM) && radiusM > 0 ? radiusM : UNNAMED_PROCEDURAL_SUPPRESSION_RADIUS_M;
  const list = Array.isArray(specs) ? specs : [];
  for (let i = 0; i < list.length; i += 1) {
    const spec = list[i];
    if (!spec?.static || !Number.isFinite(spec.worldX) || !Number.isFinite(spec.worldZ)) continue;
    const dx = pos[0] - spec.worldX;
    const dz = pos[2] - spec.worldZ;
    if (dx * dx + dz * dz <= radius * radius) return true;
  }
  return false;
}

export function filterUnnamedProceduralPeopleNearGlbSlots(people, specs = BROOKLYN_GLB_CAST_SPECS, radiusM = UNNAMED_PROCEDURAL_SUPPRESSION_RADIUS_M) {
  if (!Array.isArray(people)) return people;
  return people.filter(person => !shouldSuppressUnnamedProceduralNearGlbSlot(person, specs, radiusM));
}

function normalizeAngleRad(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Pure deterministic crosswalk state for old_man_walker (NO cane).
 * GLB characters face local +Z: yaw = +PI/2 walks east (+X), -PI/2 west (-X).
 */
export function createOldManCrossingState({
  crosswalkZ = 13.15,
  nearX = -5.95,
  farX = 5.95,
  speed = 0.56,
  waitSeconds = 2.2,
  maxYawRate = 1.4,
  trafficWindowZ = 18
} = {}) {
  const dir = nearX <= farX ? 1 : -1;
  const startYaw = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  return {
    crosswalkZ,
    nearX,
    farX,
    speed,
    waitSeconds,
    maxYawRate,
    trafficWindowZ,
    x: nearX,
    z: crosswalkZ,
    yaw: startYaw,
    targetYaw: startYaw,
    direction: dir,
    targetX: dir > 0 ? farX : nearX,
    phase: "wait",
    timer: 0,
    moved: 0,
    groundSpeed: 0,
    walking: false
  };
}

/**
 * Step the crosswalk state machine in place (zero per-frame allocations).
 * Yields on curbs when traffic approaches and turns smoothly on the far curb.
 */
export function stepOldManCrossingState(state, dt, { traffic = null, signalState = null, reducedMotion = false } = {}) {
  if (!state) return state;
  const delta = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;
  if (reducedMotion) {
    state.x = state.nearX;
    state.z = state.crosswalkZ;
    state.direction = state.nearX <= state.farX ? 1 : -1;
    state.targetX = state.direction > 0 ? state.farX : state.nearX;
    state.yaw = state.direction > 0 ? Math.PI / 2 : -Math.PI / 2;
    state.targetYaw = state.yaw;
    state.phase = "wait";
    state.timer = 0;
    state.moved = 0;
    state.groundSpeed = 0;
    state.walking = false;
    return state;
  }

  const trafficActive = Boolean(traffic && traffic.active);
  const trafficDistZ = trafficActive ? Math.abs((traffic.z ?? 0) - state.crosswalkZ) : Infinity;
  const trafficBlocksCurb = trafficActive && trafficDistZ < state.trafficWindowZ;
  const trafficEmergencyClose = trafficActive && trafficDistZ < 4.5 && Math.abs(state.x) < 4.5;

  state.moved = 0;
  state.groundSpeed = 0;
  state.walking = false;

  if (state.phase === "wait") {
    state.timer += delta;
    const signalWalk = signalState ? signalState.phase === "red" : false;
    const canStart = signalWalk ? !trafficEmergencyClose : !trafficBlocksCurb;
    if (state.timer >= state.waitSeconds && canStart) {
      state.phase = "cross";
      state.timer = 0;
    }
    return state;
  }

  if (state.phase === "cross") {
    const onCurbMargin = Math.abs(state.x) > 5.0;
    if ((onCurbMargin && trafficBlocksCurb) || trafficEmergencyClose) {
      return state;
    }
    const prevX = state.x;
    state.x += state.direction * state.speed * delta;
    const reached = state.direction > 0 ? state.x >= state.targetX : state.x <= state.targetX;
    if (reached) {
      state.x = state.targetX;
      state.direction = -state.direction;
      state.targetX = state.direction > 0 ? state.farX : state.nearX;
      state.targetYaw = state.direction > 0 ? Math.PI / 2 : -Math.PI / 2;
      state.phase = "turn";
      state.timer = 0;
    }
    state.moved = Math.abs(state.x - prevX);
    state.groundSpeed = delta > 1e-6 ? state.moved / delta : 0;
    state.walking = state.moved > 1e-5;
    return state;
  }

  if (state.phase === "turn") {
    const diff = normalizeAngleRad(state.targetYaw - state.yaw);
    const maxStep = state.maxYawRate * delta;
    if (Math.abs(diff) <= maxStep + 1e-4) {
      state.yaw = state.targetYaw;
      state.phase = "wait";
      state.timer = 0;
    } else {
      state.yaw = normalizeAngleRad(state.yaw + Math.sign(diff) * maxStep);
    }
    return state;
  }

  return state;
}
