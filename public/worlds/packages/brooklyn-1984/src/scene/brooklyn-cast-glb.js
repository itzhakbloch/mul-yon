// Single source of truth for the 8 Blender 5.3 + MPFB 2.0.18 Brooklyn GLB
// characters, their sidewalk/interior/bench anchors, deterministic facial life
// (staggered blinking, smoker inhale/exhale expressions, clerk boredom cycle),
// cigarette + ember prop attachment, and seated newspaper/coffee-cup props.
// Pure helpers remain Node-runnable with zero DOM/WebGL access.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { SMOKER_CYCLE_SECONDS, getSmokerPose } from "./brooklyn-actors.js";
import { hash01 } from "./brooklyn-common.js";
import {
  createFacialRigState,
  createFacialRigOutput,
  stepFacialRig,
  applyMorphWeights,
  createAdditiveBoneState,
  applyGuardedAdditiveQuat,
  clearGuardedAdditiveQuat,
  computeLocalEyeAxesFromHeadToEye,
  FACIAL_LOD_SKIP
} from "./brooklyn-facial-rig.js";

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

// Single source of truth for all 8 installed v11 characters (Blender 5.3 + MPFB 2.0.18).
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

// --- woman_casual warm skin tint ---
// Vertex-weighted sampling of the embedded skin_d textures (Node probe):
// woman_casual mean RGB (197,152,120) luma ~162 vs man_smoker (171,101,73)
// luma ~119. Her atlas is clearly over-bright/less saturated, so multiply her
// (shared) skin material by a subtle warm tint. Applied once per material.
export const WOMAN_CASUAL_SKIN_TINT = Object.freeze([0.84, 0.70, 0.58]);

export function applyWomanCasualSkinTint(root, tint = WOMAN_CASUAL_SKIN_TINT) {
  if (!root || typeof root.traverse !== "function") return 0;
  let applied = 0;
  const seen = new Set();
  root.traverse(node => {
    if (!node?.isMesh || !node.material) return;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (const mat of mats) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);
      const name = String(mat.name || "").toLowerCase();
      if (!name.includes("skin")) continue;
      if (mat.userData && mat.userData.__mulyonWarmSkinTint) continue;
      if (typeof mat.color?.setRGB !== "function") continue;
      mat.color.setRGB(tint[0], tint[1], tint[2]);
      if (mat.userData && typeof mat.userData === "object") mat.userData.__mulyonWarmSkinTint = true;
      applied += 1;
    }
  });
  return applied;
}

// --- Distinct outfit tint for cloned GLB characters (pharmacy browser) ---
// Clones only the matched top/pants materials and registers each clone in
// `owned` so disposal can free them. Never mutates shared prototype materials.
export function applyDistinctOutfitTint(root, { top = null, pants = null, hair = null } = {}, owned = null) {
  if (!root || typeof root.traverse !== "function") return 0;
  let clonedCount = 0;
  const matches = (name, keys) => keys.some(k => name.includes(k));
  root.traverse(node => {
    if (!node?.isMesh || !node.material) return;
    const isArray = Array.isArray(node.material);
    const mats = isArray ? node.material : [node.material];
    let changed = false;
    const next = mats.map(mat => {
      if (!mat || typeof mat.clone !== "function" || typeof mat.color?.setRGB !== "function") return mat;
      const name = String(mat.name || "").toLowerCase();
      let tint = null;
      if (top && matches(name, ["sweater", "pullover", "knit", "top", "shirt", "coat", "jacket", "dress"])) tint = top;
      else if (pants && matches(name, ["pant", "trouser", "jean", "skirt", "bottom"])) tint = pants;
      else if (hair && name.includes("hair")) tint = hair;
      if (!tint) return mat;
      const copy = mat.clone();
      copy.color.setRGB(tint[0], tint[1], tint[2]);
      if (Array.isArray(owned)) owned.push(copy);
      changed = true;
      clonedCount += 1;
      return copy;
    });
    if (changed) node.material = isArray ? next : next[0];
  });
  return clonedCount;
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

const CLERK_CYCLE_SECONDS = 24.0;
const BLINK_PULSE_SECONDS = 0.24;
const WOMAN_CYCLE_SECONDS = 22.0;
export const NPC_REACTION_COOLDOWN_SECONDS = 12.0;
export const NPC_REACTION_RADIUS = 2.6;
export const NPC_REACTION_CLIPS = Object.freeze(["head_nod_yes", "acknowledging", "happy_hand_gesture"]);

function normalizeKey(name) {
  return String(name || "").replace(/[^a-z0-9]/gi, "").toLowerCase();
}

/**
 * Deterministic staggered natural blink envelope [0..1].
 * Period varies smoothly per character seed (3.2-5.8s). Always 0 under reducedMotion.
 */
export function computeBlinkAmount(simTime, seed = 0, reducedMotion = false) {
  if (reducedMotion) return 0;
  const raw = Number.isFinite(simTime) ? simTime : 0;
  const s = Math.abs(Math.floor(seed)) || 0;
  const period = 3.2 + hash01(1409, s, 1) * 2.6;
  const phaseOffset = hash01(1423, s, 3) * period;
  const t = (((raw + phaseOffset) % period) + period) % period;
  if (t > BLINK_PULSE_SECONDS) return 0;
  const u = t / BLINK_PULSE_SECONDS;
  // Asymmetric close (fast) / open (slightly gentler) curve.
  return u < 0.42
    ? Math.sin((u / 0.42) * Math.PI * 0.5)
    : Math.cos(((u - 0.42) / 0.58) * Math.PI * 0.5);
}

/**
 * Rest-pose-relative facial and arm offsets for man_smoker over the 6.4s smoking cycle.
 * Returns zeroed values when reducedMotion is enabled. Allocation-free when `out` is passed.
 */
export function computeSmokerFacialOffsets(simTime, seed = 1, reducedMotion = false, out = null) {
  const target = out || {
    blink: 0,
    squint: 0,
    jawRelax: 0,
    cheekRelax: 0,
    shoulder: 0,
    elbow: 0,
    armLift: 0,
    puff: 0
  };
  if (reducedMotion) {
    target.blink = 0;
    target.squint = 0;
    target.jawRelax = 0;
    target.cheekRelax = 0;
    target.shoulder = 0;
    target.elbow = 0;
    target.armLift = 0;
    target.puff = 0;
    return target;
  }
  const pose = getSmokerPose(simTime, target);
  const armLift = Math.max(0, Math.min(1, pose.shoulder / 0.9));
  const t = (((Number.isFinite(simTime) ? simTime : 0) % SMOKER_CYCLE_SECONDS) + SMOKER_CYCLE_SECONDS) % SMOKER_CYCLE_SECONDS / SMOKER_CYCLE_SECONDS;
  const inhale = armLift > 0.35 ? (armLift - 0.35) / 0.65 : 0;
  let exhale = 0;
  if (t > 0.58 && t < 0.84) {
    exhale = Math.sin(((t - 0.58) / 0.26) * Math.PI);
  }
  target.blink = computeBlinkAmount(simTime, seed, false);
  target.squint = inhale * 0.26;
  target.jawRelax = exhale * 0.08;
  target.cheekRelax = exhale * 0.10;
  target.armLift = armLift;
  return target;
}

// Action-scoped timeScales played by applyLife. updateIdle must preserve these
// (via idleTimeScale) instead of clobbering back to 1 every frame.
export const SMOKER_LOOP_TIME_SCALE = 0.52;
export const SMOKER_INTRO_TIME_SCALE = 0.85;

/**
 * Real-clip smoker schedule: loops `smoking_loop` normally and triggers the
 * one-shot `smoking_intro` (pull out + light) once every `cycleSeconds` (60s).
 * Keeps ember suppressed until `ignitionSeconds` (~6.30s) inside `smoking_intro`.
 *
 * The intro window lasts `introDuration / introTimeScale` wall-clock seconds so
 * the clip is never cut mid-gesture: at 0.85x a 9.37s clip needs ~11.0s.
 *
 * `smoking_loop` (measured wrist-to-mouth over the clip) holds the arm calmly
 * down for u<0.65, performs ONE raise to the lips peaking near u≈0.76, then
 * lowers. Derived state mirrors exactly that single cycle: calm rest, one
 * unhurried inhale sine, one exhale sine, rest. No second bob is synthesized.
 */
export function computeSmokerClipState(simTime, {
  reducedMotion = false,
  introDuration = 9.37,
  loopDuration = 4.43,
  cycleSeconds = 60,
  ignitionSeconds = 6.3,
  introTimeScale = SMOKER_INTRO_TIME_SCALE,
  clipTime = null
} = {}) {
  if (reducedMotion) {
    return {
      clip: "smoking_loop",
      isIntro: false,
      introTime: 0,
      emberLit: true,
      emberIntensity: 1.8,
      inhale: 0,
      loopPhase: 0,
      puff: 0
    };
  }
  const t = Number.isFinite(simTime) ? Math.max(0, simTime) : 0;
  const cycle = Math.max(1, Number.isFinite(cycleSeconds) ? cycleSeconds : 60);
  const introDur = Math.max(0.5, Number.isFinite(introDuration) ? introDuration : 9.37);
  const loopDur = Math.max(0.5, Number.isFinite(loopDuration) ? loopDuration : 4.43);
  const introScale = Math.max(0.1, Math.min(2, Number.isFinite(introTimeScale) && introTimeScale > 0 ? introTimeScale : SMOKER_INTRO_TIME_SCALE));
  const introWallDur = introDur / introScale;
  const igniteAt = Math.max(0, Math.min(introDur, Number.isFinite(ignitionSeconds) ? ignitionSeconds : 6.3));
  const phaseInCycle = t % cycle;
  const isIntro = t >= cycle && phaseInCycle < introWallDur;

  if (isIntro) {
    const introTime = phaseInCycle * introScale;
    const emberLit = introTime >= igniteAt;
    const emberIntensity = emberLit ? 1.8 : 0;
    const puff = emberLit
      ? Math.sin(Math.min(1, (introTime - igniteAt) / 1.5) * Math.PI) * 0.35
      : 0;
    return {
      clip: "smoking_intro",
      isIntro: true,
      introTime,
      emberLit,
      emberIntensity,
      inhale: 0,
      loopPhase: 0,
      puff
    };
  }

  const refTime = Number.isFinite(clipTime) && clipTime >= 0 ? clipTime : t;
  const u = ((refTime % loopDur) + loopDur) % loopDur / loopDur;
  // One relaxed cycle aligned to the measured clip raise (0.65..0.86, peak 0.76):
  // raise -> inhale -> lower -> exhale, calm standing everywhere else.
  const inhale = (u >= 0.66 && u <= 0.86) ? Math.sin(((u - 0.66) / 0.20) * Math.PI) : 0;
  const puff = (u >= 0.86 && u <= 0.99) ? Math.sin(((u - 0.86) / 0.13) * Math.PI) * 0.85 : 0;
  return {
    clip: "smoking_loop",
    isIntro: false,
    introTime: 0,
    emberLit: true,
    emberIntensity: 1.8 + inhale * 0.7,
    inhale,
    loopPhase: u,
    puff
  };
}

/**
 * Pharmacy clerk ambient clip schedule: cycles standing_idle, bored, weight_shift,
 * and relieved_sigh naturally while keeping standing_idle under reducedMotion.
 */
export function computeClerkClipPhase(simTime, reducedMotion = false) {
  if (reducedMotion) return "standing_idle";
  const raw = Number.isFinite(simTime) ? simTime : 0;
  const t = ((raw % CLERK_CYCLE_SECONDS) + CLERK_CYCLE_SECONDS) % CLERK_CYCLE_SECONDS;
  if (t >= 7.0 && t < 10.5) return "weight_shift";
  if (t >= 13.5 && t < 17.0) return "bored";
  if (t >= 19.5 && t < 22.5) return "relieved_sigh";
  return "standing_idle";
}

/**
 * Window-watcher (woman_casual) idle clip rotation weaving weight_shift and
 * look_away_gesture smoothly between drinking cycles.
 */
export function computeWomanCasualClipPhase(simTime, reducedMotion = false) {
  if (reducedMotion) return "drinking";
  const raw = Number.isFinite(simTime) ? simTime : 0;
  const t = ((raw % WOMAN_CYCLE_SECONDS) + WOMAN_CYCLE_SECONDS) % WOMAN_CYCLE_SECONDS;
  if (t >= 12.5 && t < 16.0) return "weight_shift";
  if (t >= 17.5 && t < 20.5) return "look_away_gesture";
  return "drinking";
}

/** Deterministic one-shot reaction picker respecting cooldown and reducedMotion. */
export function shouldTriggerNpcReaction({
  distance = Infinity,
  lastReactionTime = -Infinity,
  simTime = 0,
  reducedMotion = false,
  radius = NPC_REACTION_RADIUS,
  cooldown = NPC_REACTION_COOLDOWN_SECONDS
} = {}) {
  if (reducedMotion) return false;
  if (!Number.isFinite(distance) || distance > radius) return false;
  const t = Number.isFinite(simTime) ? simTime : 0;
  return (t - (Number.isFinite(lastReactionTime) ? lastReactionTime : -Infinity)) >= cooldown;
}

function captureBone(boneMap, key) {
  const bone = boneMap.get(key);
  if (!bone || !bone.quaternion) return null;
  return { bone, rest: bone.quaternion.clone(), additive: createAdditiveBoneState() };
}

function trackLocal(localList, sharedDisposables, resource) {
  if (!resource) return resource;
  localList.push(resource);
  if (Array.isArray(sharedDisposables)) sharedDisposables.push(resource);
  return resource;
}

/**
 * Pure grounding solver for old_man_walker's 1984 brushed-aluminum walker.
 * Tracks wrist midpoint horizontally in wrapper space (glTF +Z forward) while
 * locking rubber feet strictly to ground y = 0.0 across the whole stride cycle.
 * Zero allocations when `out` is supplied.
 */
export function computeWalkerGroundTransform({
  leftWristX = -0.22,
  leftWristY = 0.88,
  leftWristZ = 0.24,
  rightWristX = 0.22,
  rightWristY = 0.88,
  rightWristZ = 0.24,
  minForwardZ = 0.26,
  maxForwardZ = 0.48,
  minGripY = 0.80,
  maxGripY = 0.96,
  out = null
} = {}) {
  const target = out || { x: 0, y: 0, z: 0.34, gripY: 0.88, width: 0.46 };
  const lwX = Number.isFinite(leftWristX) ? leftWristX : -0.22;
  const rwX = Number.isFinite(rightWristX) ? rightWristX : 0.22;
  const lwY = Number.isFinite(leftWristY) ? leftWristY : 0.88;
  const rwY = Number.isFinite(rightWristY) ? rightWristY : 0.88;
  const lwZ = Number.isFinite(leftWristZ) ? leftWristZ : 0.24;
  const rwZ = Number.isFinite(rightWristZ) ? rightWristZ : 0.24;

  const midX = (lwX + rwX) * 0.5;
  const midZ = (lwZ + rwZ) * 0.5 + 0.01;
  const clampedZ = Math.max(minForwardZ, Math.min(maxForwardZ, midZ));
  const clampedX = Math.max(-0.08, Math.min(0.08, midX));
  const rawGripY = (lwY + rwY) * 0.5;
  const gripY = Math.max(minGripY, Math.min(maxGripY, rawGripY));
  const spanX = Math.abs(lwX - rwX);
  const width = Math.max(0.42, Math.min(0.56, spanX > 0.1 ? spanX : 0.44));

  target.x = clampedX;
  target.y = 0.0; // Rubber tips strictly grounded on asphalt/sidewalk y = 0.000.
  target.z = clampedZ;
  target.gripY = gripY;
  target.width = width;
  return target;
}

function buildMedicalWalkerProp(THREE, localOwned, sharedDisposables) {
  const group = new THREE.Group();
  group.name = "old-man-medical-walker";

  const alumMat = trackLocal(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({
    color: 0x9aa2a8,
    metalness: 0.78,
    roughness: 0.42,
    envMapIntensity: 0.65
  }));
  const gripMat = trackLocal(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({
    color: 0x1e1f22,
    metalness: 0.02,
    roughness: 0.92
  }));
  const tipMat = trackLocal(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({
    color: 0x18191b,
    metalness: 0.01,
    roughness: 0.95
  }));

  const tubeR = 0.0125;
  const halfW = 0.22;
  const frontZ = 0.14;
  const rearZ = -0.14;
  const gripY = 0.85;
  const tipH = 0.036;
  const legH = gripY - tipH;

  const legGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(tubeR, tubeR, legH, 8));
  const tipGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(tubeR * 1.38, tubeR * 1.52, tipH, 8));
  const wheelGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.036, 0.036, 0.022, 10));
  wheelGeo.rotateZ(Math.PI * 0.5);
  const railGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(tubeR, tubeR, frontZ - rearZ, 8));
  railGeo.rotateX(Math.PI * 0.5);
  const gripGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(tubeR * 1.52, tubeR * 1.52, 0.135, 8));
  gripGeo.rotateX(Math.PI * 0.5);
  const crossGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(tubeR * 0.95, tubeR * 0.95, halfW * 2, 8));
  crossGeo.rotateZ(Math.PI * 0.5);
  const braceGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(tubeR * 0.78, tubeR * 0.78, frontZ - rearZ, 6));
  braceGeo.rotateX(Math.PI * 0.5);

  for (const sx of [-halfW, halfW]) {
    // Front legs with small 1984 rubber-tired front casters (grounded at y = 0.000).
    const fLeg = new THREE.Mesh(legGeo, alumMat);
    fLeg.position.set(sx, tipH + legH * 0.5, frontZ);
    fLeg.castShadow = true;
    const fWheel = new THREE.Mesh(wheelGeo, tipMat);
    fWheel.position.set(sx, 0.036, frontZ);
    fWheel.castShadow = true;

    // Rear legs with thick rubber anti-slip tips (grounded at y = 0.000).
    const rLeg = new THREE.Mesh(legGeo, alumMat);
    rLeg.position.set(sx, tipH + legH * 0.5, rearZ);
    rLeg.castShadow = true;
    const rTip = new THREE.Mesh(tipGeo, tipMat);
    rTip.position.set(sx, tipH * 0.5, rearZ);

    // Top side handle rail + dark foam handgrip.
    const rail = new THREE.Mesh(railGeo, alumMat);
    rail.position.set(sx, gripY, 0);
    const grip = new THREE.Mesh(gripGeo, gripMat);
    grip.position.set(sx, gripY + 0.002, -0.02);

    // Mid-height side stabilizer brace.
    const brace = new THREE.Mesh(braceGeo, alumMat);
    brace.position.set(sx, 0.44, 0);

    group.add(fLeg, fWheel, rLeg, rTip, rail, grip, brace);
  }

  // Dual front horizontal crossbars (upper & lower).
  const crossTop = new THREE.Mesh(crossGeo, alumMat);
  crossTop.position.set(0, 0.74, frontZ);
  crossTop.castShadow = true;
  const crossMid = new THREE.Mesh(crossGeo, alumMat);
  crossMid.position.set(0, 0.40, frontZ);

  group.add(crossTop, crossMid);
  group.position.set(0, 0, 0.34);
  return group;
}

function buildCigaretteProp(THREE, wristWorldScale, localOwned, sharedDisposables) {
  const invScale = wristWorldScale > 1e-4 ? 1 / wristWorldScale : 1;
  const group = new THREE.Group();
  group.name = "glb-smoker-cigarette";
  group.scale.setScalar(invScale);
  // Filter seated snugly between curled index/middle base knuckles of wrist.R, lit tip outward.
  // Nudged slightly along -dirToEmber so the filter mouth-end lands at the lips during inhale peak.
  const dirToEmber = new THREE.Vector3(0.72, -0.32, 0.62).normalize();
  const mouthNudge = 0.018;
  group.position.set(
    (-0.010 - dirToEmber.x * mouthNudge) * invScale,
    (0.112 - dirToEmber.y * mouthNudge) * invScale,
    (0.008 - dirToEmber.z * mouthNudge) * invScale
  );
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirToEmber);

  const paperGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.0052, 0.0052, 0.082, 8));
  const paperMat = trackLocal(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0xf2eee5, roughness: 0.84, metalness: 0 }));
  const paper = new THREE.Mesh(paperGeo, paperMat);
  paper.name = "glb-smoker-paper";

  const filterGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.0055, 0.0055, 0.022, 8));
  const filterMat = trackLocal(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0xc9965c, roughness: 0.86, metalness: 0 }));
  const filter = new THREE.Mesh(filterGeo, filterMat);
  filter.name = "glb-smoker-filter";
  filter.position.y = -0.0305;

  const emberGeo = trackLocal(localOwned, sharedDisposables, new THREE.SphereGeometry(0.0072, 6, 5));
  const emberMat = trackLocal(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({
    color: 0xff9254,
    emissive: 0xff5a1f,
    emissiveIntensity: 1.8,
    roughness: 0.45,
    metalness: 0
  }));
  const ember = new THREE.Mesh(emberGeo, emberMat);
  ember.name = "glb-smoker-ember";
  ember.position.y = 0.044;

  group.add(paper, filter, ember);
  return { group, ember };
}

function buildNewspaperProp(THREE, localOwned, sharedDisposables) {
  const group = new THREE.Group();
  group.name = "elder-guard-newspaper";
  // Held slightly tilted in front of seated chest/lap (GLB faces +Z).
  group.position.set(0, 0.82, 0.34);
  group.rotation.set(-0.42, 0, 0);

  const paperMat = trackLocal(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({
    color: 0xeee6d3,
    roughness: 0.94,
    metalness: 0,
    side: THREE.DoubleSide
  }));
  const headlineMat = trackLocal(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({
    color: 0x3b352d,
    roughness: 0.9,
    metalness: 0
  }));
  const spineMat = trackLocal(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({
    color: 0xc8bfa9,
    roughness: 0.95,
    metalness: 0
  }));

  const pageGeo = trackLocal(localOwned, sharedDisposables, new THREE.PlaneGeometry(0.21, 0.28));
  const leftPage = new THREE.Mesh(pageGeo, paperMat);
  leftPage.position.set(-0.10, 0, 0.015);
  leftPage.rotation.y = -0.22;

  const rightPage = new THREE.Mesh(pageGeo, paperMat);
  rightPage.position.set(0.10, 0, 0.015);
  rightPage.rotation.y = 0.22;

  const spineGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.006, 0.006, 0.28, 6));
  const spine = new THREE.Mesh(spineGeo, spineMat);
  spine.position.set(0, 0, 0.038);

  const bandGeo = trackLocal(localOwned, sharedDisposables, new THREE.BoxGeometry(0.15, 0.028, 0.004));
  const mast = new THREE.Mesh(bandGeo, headlineMat);
  mast.position.set(-0.10, 0.095, 0.012);
  mast.rotation.y = -0.22;

  group.add(leftPage, rightPage, spine, mast);
  return group;
}

function buildCoffeeCupProp(THREE, offset, localOwned, sharedDisposables) {
  const group = new THREE.Group();
  group.name = "elder-guard-coffee-cup";
  group.position.set(offset[0], offset[1], offset[2]);

  const cupGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.036, 0.028, 0.094, 12));
  const cupMat = trackLocal(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.78, metalness: 0 }));
  const cup = new THREE.Mesh(cupGeo, cupMat);
  cup.position.y = 0.047;

  const sleeveGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.0345, 0.0315, 0.042, 12));
  const sleeveMat = trackLocal(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0x8f5d3a, roughness: 0.9, metalness: 0 }));
  const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
  sleeve.position.y = 0.046;

  const lidGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.039, 0.037, 0.014, 12));
  const lidMat = trackLocal(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.68, metalness: 0 }));
  const lid = new THREE.Mesh(lidGeo, lidMat);
  lid.position.y = 0.098;

  group.add(cup, sleeve, lid);
  return group;
}

function buildHandCoffeeCupProp(THREE, localOwned, sharedDisposables) {
  const group = new THREE.Group();
  group.name = "woman-casual-coffee-cup";
  // Real-world ~9.6cm tall paper coffee cup, origin centered vertically at sleeve grip center
  // so the cup sits upright firmly inside the curled left palm in every clip.
  const cupGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.035, 0.027, 0.092, 14));
  const cupMat = trackLocal(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.78, metalness: 0 }));
  const cup = new THREE.Mesh(cupGeo, cupMat);
  cup.position.y = 0.0;

  const sleeveGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.0342, 0.031, 0.042, 14));
  const sleeveMat = trackLocal(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0x8f5d3a, roughness: 0.9, metalness: 0 }));
  const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
  sleeve.position.y = -0.002;

  const lidGeo = trackLocal(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.0378, 0.0365, 0.011, 14));
  const lidMat = trackLocal(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.68, metalness: 0 }));
  const lid = new THREE.Mesh(lidGeo, lidMat);
  lid.position.y = 0.048;

  group.add(cup, sleeve, lid);
  return group;
}

/**
 * Attach facial blinking, role-specific expressions/clips, seated bench grounding
 * and props (cigarette + ember, newspaper + coffee cup) to an instantiated GLB
 * character wrapper. Zero per-frame allocations inside applyLife().
 */
export function attachGlbCharacterLife(THREE, wrapper, spec = {}, { disposables = null } = {}) {
  if (!THREE || !wrapper?.userData?.instance) return null;
  const ud = wrapper.userData;
  const instance = ud.instance;
  const localOwned = Array.isArray(ud.ownedDisposables) ? ud.ownedDisposables : (ud.ownedDisposables = []);

  const boneMap = new Map();
  instance.traverse(node => {
    if (!node?.isBone) return;
    const key = normalizeKey(node.name);
    if (key && !boneMap.has(key)) boneMap.set(key, node);
  });

  const lidUpper = [captureBone(boneMap, "oculi01l"), captureBone(boneMap, "oculi01r")].filter(Boolean);
  const lidLower = [captureBone(boneMap, "oculi02l"), captureBone(boneMap, "oculi02r")].filter(Boolean);
  const orbUpper = [captureBone(boneMap, "orbicularis03l"), captureBone(boneMap, "orbicularis03r")].filter(Boolean);
  const orbLower = [captureBone(boneMap, "orbicularis04l"), captureBone(boneMap, "orbicularis04r")].filter(Boolean);
  const jawEntry = captureBone(boneMap, "jaw");
  const lipLowerEntry = captureBone(boneMap, "oris02");
  const lipUpperEntry = captureBone(boneMap, "oris06");
  const cheekEntries = [
    captureBone(boneMap, "risorius02l"),
    captureBone(boneMap, "risorius03l"),
    captureBone(boneMap, "risorius02r"),
    captureBone(boneMap, "risorius03r")
  ].filter(Boolean);
  const headEntry = captureBone(boneMap, "head");
  const neckEntry = captureBone(boneMap, "neck02");
  const eyeLEntry = captureBone(boneMap, "eyel");
  const eyeREntry = captureBone(boneMap, "eyer");
  const upperArmL = captureBone(boneMap, "upperarm01l");
  const lowerArmL = captureBone(boneMap, "lowerarm01l");
  const upperArmR = captureBone(boneMap, "upperarm01r");
  const lowerArmR = captureBone(boneMap, "lowerarm01r");
  const wristREntry = captureBone(boneMap, "wristr");
  const wristLEntry = captureBone(boneMap, "wristl");
  const wristR = wristREntry?.bone || null;
  const wristL = wristLEntry?.bone || null;
  const midKnuckleL = boneMap.get("finger31l") || null;
  const indexKnuckleL = boneMap.get("finger21l") || null;
  const pinkyKnuckleL = boneMap.get("finger51l") || null;
  const cupGripFingersL = [
    "finger21l", "finger22l", "finger31l", "finger32l",
    "finger41l", "finger42l", "finger51l", "finger52l"
  ].map(k => captureBone(boneMap, k)).filter(Boolean);
  const smokerRelaxFingersL = [
    "finger21l", "finger22l", "finger31l", "finger32l",
    "finger41l", "finger42l", "finger51l", "finger52l"
  ].map(k => captureBone(boneMap, k)).filter(Boolean);
  const smokerIdx1 = captureBone(boneMap, "finger21r");
  const smokerIdx2 = captureBone(boneMap, "finger22r");
  const smokerIdx3 = captureBone(boneMap, "finger23r");
  const smokerMid1 = captureBone(boneMap, "finger31r");
  const smokerMid2 = captureBone(boneMap, "finger32r");
  const smokerMid3 = captureBone(boneMap, "finger33r");
  // Zero-allocation scratch math for dynamic finger-anchored smoker cigarette grip
  const _cigP21 = new THREE.Vector3();
  const _cigP22 = new THREE.Vector3();
  const _cigP31 = new THREE.Vector3();
  const _cigP32 = new THREE.Vector3();
  const _cigG2 = new THREE.Vector3();
  const _cigG3 = new THREE.Vector3();
  const _cigGrip = new THREE.Vector3();
  const _cigF2Dir = new THREE.Vector3();
  const _cigF3Dir = new THREE.Vector3();
  const _cigAvgDir = new THREE.Vector3();
  const _cigMidMinusIdx = new THREE.Vector3();
  const _cigPalmN = new THREE.Vector3();
  const _cigOutDir = new THREE.Vector3();
  const _cigOrigin = new THREE.Vector3();
  const _cigWristScale = new THREE.Vector3(1, 1, 1);
  const _cigUp = new THREE.Vector3(0, 1, 0);
  const _cigWristQ = new THREE.Quaternion();
  const _cigWorldQ = new THREE.Quaternion();
  const _cigQ1 = new THREE.Quaternion();
  const _cigQ2 = new THREE.Quaternion();
  const _cigTargetQ = new THREE.Quaternion();
  const walkerGripFingersL = [
    "finger21l", "finger22l", "finger31l", "finger32l",
    "finger41l", "finger42l", "finger51l", "finger52l"
  ].map(k => captureBone(boneMap, k)).filter(Boolean);
  const walkerGripFingersR = [
    "finger21r", "finger22r", "finger31r", "finger32r",
    "finger41r", "finger42r", "finger51r", "finger52r"
  ].map(k => captureBone(boneMap, k)).filter(Boolean);
  const cupWristScratch = new THREE.Vector3();
  const cupKnuckleScratch = new THREE.Vector3();
  const cupIndexScratch = new THREE.Vector3();
  const cupPinkyScratch = new THREE.Vector3();
  const cupPalmFwd = new THREE.Vector3();
  const cupPalmAcross = new THREE.Vector3();
  const cupPalmNormal = new THREE.Vector3();
  const cupHeadScratch = new THREE.Vector3();
  const cupWristQScratch = new THREE.Quaternion();
  const cupWrapQScratch = new THREE.Quaternion();
  let wristScaleLInv = 1;
  // Zero-allocation scratch vectors/quats for old_man_walker 2-bone arm IK onto black grips
  const _wSh = new THREE.Vector3();
  const _wEl = new THREE.Vector3();
  const _wWr = new THREE.Vector3();
  const _wTgt = new THREE.Vector3();
  const _wToT = new THREE.Vector3();
  const _wDir = new THREE.Vector3();
  const _wPole = new THREE.Vector3();
  const _wNewEl = new THREE.Vector3();
  const _wCurD = new THREE.Vector3();
  const _wDstD = new THREE.Vector3();
  const _wDeltaQ = new THREE.Quaternion();
  const _wCurQ = new THREE.Quaternion();
  const _wParQ = new THREE.Quaternion();
  const _wDesQ = new THREE.Quaternion();
  const _wWrapQ = new THREE.Quaternion();
  // Zero-allocation scratch for the smoker mouth-anchored IK pull.
  const _ikMouth = new THREE.Vector3();
  const _ikLipTmp = new THREE.Vector3();
  const _ikFilter = new THREE.Vector3();
  const _ikWrist = new THREE.Vector3();
  const _ikDelta = new THREE.Vector3();
  const _ikPole = new THREE.Vector3();
  const _ikHeadQ = new THREE.Quaternion();
  function solveWalkerArmIk(upperEntry, lowerEntry, wrBone, targetWorld, sideSign, poleWorld = null) {
    if (!upperEntry?.bone || !lowerEntry?.bone || !wrBone || !upperEntry.bone.parent || !lowerEntry.bone.parent) return;
    if (typeof upperEntry.bone.getWorldPosition !== "function" || typeof _wDeltaQ.setFromUnitVectors !== "function") return;
    const uBone = upperEntry.bone;
    const lBone = lowerEntry.bone;
    wrapper.updateMatrixWorld?.(true);
    uBone.getWorldPosition(_wSh);
    lBone.getWorldPosition(_wEl);
    wrBone.getWorldPosition(_wWr);
    const l1 = Math.max(0.05, _wEl.distanceTo(_wSh));
    const l2 = Math.max(0.05, _wWr.distanceTo(_wEl));
    _wToT.subVectors(targetWorld, _wSh);
    const rawD = _wToT.length();
    const d = Math.max(0.08, Math.min(l1 + l2 - 0.01, rawD));
    _wDir.copy(_wToT).multiplyScalar(1 / Math.max(1e-4, rawD));
    const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    if (poleWorld) {
      _wPole.copy(poleWorld);
    } else {
      // Elbow pole points slightly outward & back, in WRAPPER-LOCAL space
      // (character faces local +Z; right side is local -X).
      _wPole.set(sideSign * 0.6, -0.35, -0.65);
      if (typeof wrapper.getWorldQuaternion === "function") {
        wrapper.getWorldQuaternion(_wWrapQ);
        _wPole.applyQuaternion(_wWrapQ);
      }
    }
    const dot = _wPole.dot(_wDir);
    _wPole.addScaledVector(_wDir, -dot);
    if (_wPole.lengthSq() < 1e-5) _wPole.set(0, -1, 0);
    _wPole.normalize();
    _wNewEl.copy(_wSh).addScaledVector(_wDir, cosA * l1).addScaledVector(_wPole, sinA * l1);
    _wCurD.subVectors(_wEl, _wSh).normalize();
    _wDstD.subVectors(_wNewEl, _wSh).normalize();
    _wDeltaQ.setFromUnitVectors(_wCurD, _wDstD);
    uBone.getWorldQuaternion(_wCurQ);
    uBone.parent.getWorldQuaternion(_wParQ);
    _wDesQ.multiplyQuaternions(_wDeltaQ, _wCurQ);
    uBone.quaternion.copy(_wParQ.invert().multiply(_wDesQ));

    wrapper.updateMatrixWorld?.(true);
    lBone.getWorldPosition(_wEl);
    wrBone.getWorldPosition(_wWr);
    _wCurD.subVectors(_wWr, _wEl).normalize();
    _wDstD.subVectors(targetWorld, _wEl).normalize();
    _wDeltaQ.setFromUnitVectors(_wCurD, _wDstD);
    lBone.getWorldQuaternion(_wCurQ);
    lBone.parent.getWorldQuaternion(_wParQ);
    _wDesQ.multiplyQuaternions(_wDeltaQ, _wCurQ);
    lBone.quaternion.copy(_wParQ.invert().multiply(_wDesQ));
  }

  const axisX = new THREE.Vector3(1, 0, 0);
  const axisY = new THREE.Vector3(0, 1, 0);
  const axisZ = new THREE.Vector3(0, 0, 1);
  const qScratch = new THREE.Quaternion();
  const qScratch2 = new THREE.Quaternion();
  const smokerScratch = {
    blink: 0,
    squint: 0,
    jawRelax: 0,
    cheekRelax: 0,
    shoulder: 0,
    elbow: 0,
    armLift: 0,
    puff: 0
  };
  let smokePuffAmount = 0;

  // Seated bench vertical alignment so hips/thighs sit cleanly on bench slats.
  if (spec.seated) {
    const targetSeatAboveSidewalk = BENCH_MODEL_RAW_SEAT_TOP_Y * BENCH_MODEL_SCALE;
    const rawSeatContactY = Number.isFinite(ud.seatContactY) ? ud.seatContactY : null;
    if (rawSeatContactY !== null) {
      const seatShift = targetSeatAboveSidewalk - rawSeatContactY;
      const seatedBaseY = Math.max(-0.6, Math.min(0.6, (ud.baseInstanceY || 0) + seatShift));
      ud.baseInstanceY = seatedBaseY;
      ud.seatAlignedY = seatedBaseY;
      instance.position.y = seatedBaseY;
    } else {
      ud.seatAlignedY = ud.baseInstanceY || 0;
    }
    if (ud.contactShadow) {
      ud.contactShadow.scale.set(0.68, 0.48, 1);
    }
  }

  // Compute true wrist world scale so mounted props render in exact real-world meters.
  wrapper.updateMatrixWorld?.(true);
  const scaleScratch = new THREE.Vector3(1, 1, 1);

  // Warm-tint woman_casual's over-bright skin atlas once (shared material, guarded).
  if (spec.label === "woman_casual") applyWomanCasualSkinTint(instance);

  // Smoker cigarette + glowing ember mounted to right wrist bone and anchored dynamically to index/middle cleft.
  let cigarette = null;
  let emberMesh = null;
  let cigFilterMesh = null;
  function applyFingerPose(entry, rx, rz, weight) {
    if (!entry?.bone?.quaternion || !entry.rest) return;
    _cigQ1.setFromAxisAngle(axisX, rx);
    _cigQ2.setFromAxisAngle(axisZ, rz);
    _cigTargetQ.copy(entry.rest).multiply(_cigQ1).multiply(_cigQ2);
    if (weight >= 0.999 || typeof entry.bone.quaternion.slerp !== "function") {
      entry.bone.quaternion.copy(_cigTargetQ);
    } else {
      entry.bone.quaternion.slerp(_cigTargetQ, weight);
    }
  }
  function applySmokerPinchAndCigarette(pinchWeight = 1.0) {
    if (!cigarette || !wristR) return;
    if (!smokerIdx1?.bone || !smokerIdx2?.bone || !smokerMid1?.bone || !smokerMid2?.bone) return;
    if (typeof smokerIdx1.bone.getWorldPosition !== "function" || typeof wristR.worldToLocal !== "function") return;
    const w = Number.isFinite(pinchWeight) ? Math.max(0, Math.min(1, pinchWeight)) : 1.0;
    if (w > 0.001) {
      // Verified MPFB right-hand axes: +X curls inward toward palm, +Z swings index toward middle (-Z vice versa).
      // Relaxed pinch (slightly reduced from the earlier claw): index/middle wrap
      // the filter naturally alongside smoking_loop's curled ring/pinky.
      // Optional ?tune=smoker multipliers scale each finger group (null = 1).
      const tune = ud.smokerTune;
      const idxMul = tune && Number.isFinite(tune.indexCurl) ? Math.max(0, Math.min(1.6, tune.indexCurl)) : 1;
      const midMul = tune && Number.isFinite(tune.middleCurl) ? Math.max(0, Math.min(1.6, tune.middleCurl)) : 1;
      applyFingerPose(smokerIdx1, 0.26 * idxMul, 0.12, w);
      applyFingerPose(smokerIdx2, 0.30 * idxMul, 0.03, w);
      applyFingerPose(smokerIdx3, 0.18 * idxMul, 0.0, w);
      applyFingerPose(smokerMid1, 0.30 * midMul, -0.12, w);
      applyFingerPose(smokerMid2, 0.33 * midMul, -0.03, w);
      applyFingerPose(smokerMid3, 0.19 * midMul, 0.0, w);
    }
    wrapper.updateMatrixWorld?.(true);
    smokerIdx1.bone.getWorldPosition(_cigP21);
    smokerIdx2.bone.getWorldPosition(_cigP22);
    smokerMid1.bone.getWorldPosition(_cigP31);
    smokerMid2.bone.getWorldPosition(_cigP32);
    // Anchor snugly inside proximal phalanx cleft (0.60 from MCP toward PIP).
    _cigG2.copy(_cigP21).lerp(_cigP22, 0.60);
    _cigG3.copy(_cigP31).lerp(_cigP32, 0.60);
    _cigGrip.addVectors(_cigG2, _cigG3).multiplyScalar(0.5);
    _cigF2Dir.subVectors(_cigP22, _cigP21);
    if (_cigF2Dir.lengthSq() > 1e-8) _cigF2Dir.normalize();
    _cigF3Dir.subVectors(_cigP32, _cigP31);
    if (_cigF3Dir.lengthSq() > 1e-8) _cigF3Dir.normalize();
    _cigAvgDir.addVectors(_cigF2Dir, _cigF3Dir);
    if (_cigAvgDir.lengthSq() > 1e-8) _cigAvgDir.normalize();
    _cigMidMinusIdx.subVectors(_cigP31, _cigP21);
    _cigPalmN.crossVectors(_cigAvgDir, _cigMidMinusIdx);
    if (_cigPalmN.lengthSq() > 1e-8) {
      _cigPalmN.normalize();
      // +crossN faces palm/mouth side; negate so cigarette +Y (paper + ember) protrudes outward.
      _cigOutDir.copy(_cigPalmN).negate().addScaledVector(_cigAvgDir, -0.22);
      if (_cigOutDir.lengthSq() > 1e-8) {
        _cigOutDir.normalize();
        // Shift origin outward by 1.7cm so the pinch cleft holds near the filter/paper boundary
        // (strictly < 0.020m from cleft while keeping the tan filter visible on the lip/palm side).
        // ?tune=smoker may override the cleft shift (meters along the outward axis).
        const tunePinch = ud.smokerTune;
        const cleftShift = tunePinch && Number.isFinite(tunePinch.cleftShift)
          ? Math.max(0, Math.min(0.05, tunePinch.cleftShift))
          : 0.017;
        _cigOrigin.copy(_cigGrip).addScaledVector(_cigOutDir, cleftShift);
        wristR.worldToLocal(_cigOrigin);
        cigarette.position.copy(_cigOrigin);
        if (typeof wristR.getWorldQuaternion === "function" && typeof _cigWorldQ.setFromUnitVectors === "function") {
          _cigWorldQ.setFromUnitVectors(_cigUp, _cigOutDir);
          wristR.getWorldQuaternion(_cigWristQ);
          cigarette.quaternion.copy(_cigWristQ).invert().multiply(_cigWorldQ);
          if (tunePinch) {
            const tunePitch = Number.isFinite(tunePinch.cigPitch) ? tunePinch.cigPitch : 0;
            const tuneYaw = Number.isFinite(tunePinch.cigYaw) ? tunePinch.cigYaw : 0;
            if (tunePitch !== 0 || tuneYaw !== 0) {
              _cigQ1.setFromAxisAngle(axisX, tunePitch);
              _cigQ2.setFromAxisAngle(axisY, tuneYaw);
              cigarette.quaternion.multiply(_cigQ1).multiply(_cigQ2);
            }
          }
        }
      }
    }
    const ws = typeof wristR.getWorldScale === "function"
      ? (wristR.getWorldScale(_cigWristScale).y || instance.scale?.y || 1)
      : (instance.scale?.y || 1);
    const invS = ws > 1e-4 ? 1 / ws : 1;
    const tuneOff = ud.smokerTune;
    if (tuneOff) {
      if (Number.isFinite(tuneOff.cigOffsetX)) cigarette.position.x += tuneOff.cigOffsetX * invS;
      if (Number.isFinite(tuneOff.cigOffsetY)) cigarette.position.y += tuneOff.cigOffsetY * invS;
      if (Number.isFinite(tuneOff.cigOffsetZ)) cigarette.position.z += tuneOff.cigOffsetZ * invS;
    }
    cigarette.scale.setScalar(invS);
    cigarette.updateMatrixWorld?.(true);
    emberMesh?.updateWorldMatrix?.(true, false);
  }
  if (spec.role === "smoker" && wristR) {
    const wristScaleR = typeof wristR.getWorldScale === "function"
      ? (wristR.getWorldScale(scaleScratch).y || instance.scale?.y || 1)
      : (instance.scale?.y || 1);
    const built = buildCigaretteProp(THREE, wristScaleR, localOwned, disposables);
    wristR.add(built.group);
    cigarette = built.group;
    emberMesh = built.ember;
    cigFilterMesh = cigarette.getObjectByName?.("glb-smoker-filter") || null;
    ud.cigaretteMesh = cigarette;
    ud.emberMesh = emberMesh;
    applySmokerPinchAndCigarette(1.0);
  }

  // 1984 folding brushed-aluminum medical walker for old_man_walker (NO cane).
  let walkerMesh = null;
  const walkerWorldL = new THREE.Vector3();
  const walkerWorldR = new THREE.Vector3();
  const walkerScratch = { x: 0, y: 0, z: 0.34, gripY: 0.86, width: 0.48 };
  if (spec.role === "crossing-elder") {
    walkerMesh = buildMedicalWalkerProp(THREE, localOwned, disposables);
    wrapper.add(walkerMesh);
    ud.walkerMesh = walkerMesh;
  }

  // Seated reader props: newspaper in hands/lap + coffee cup grounded on bench slat.
  let newspaperMesh = null;
  let coffeeCupMesh = null;
  if (spec.hasNewspaper) {
    newspaperMesh = buildNewspaperProp(THREE, localOwned, disposables);
    wrapper.add(newspaperMesh);
    ud.newspaperMesh = newspaperMesh;
  }
  // Handheld coffee cup mounted directly to wrist.L (world scale ~1.0, stabilized upright in applyLife).
  if (spec.hasHandCoffeeCup && wristL) {
    const wristScaleL = typeof wristL.getWorldScale === "function"
      ? (wristL.getWorldScale(scaleScratch).y || instance.scale?.y || 1)
      : (instance.scale?.y || 1);
    wristScaleLInv = wristScaleL > 1e-4 ? 1 / wristScaleL : 1;
    coffeeCupMesh = buildHandCoffeeCupProp(THREE, localOwned, disposables);
    coffeeCupMesh.scale.setScalar(wristScaleLInv);
    coffeeCupMesh.position.set(0.0, 0.085 * wristScaleLInv, 0.02 * wristScaleLInv);
    wristL.add(coffeeCupMesh);
    ud.coffeeCupMesh = coffeeCupMesh;
  } else if (spec.hasCoffeeCup) {
    const offset = Array.isArray(spec.coffeeCupOffset)
      ? spec.coffeeCupOffset
      : [-0.42, BENCH_MODEL_RAW_SEAT_TOP_Y * BENCH_MODEL_SCALE, -0.02];
    coffeeCupMesh = buildCoffeeCupProp(THREE, offset, localOwned, disposables);
    wrapper.add(coffeeCupMesh);
    ud.coffeeCupMesh = coffeeCupMesh;
  }

  const blinkSeed = Number.isFinite(spec.blinkSeed) ? spec.blinkSeed : 0;

  // Morph targets (ARKit-style) per mesh. Never assume identical indices across meshes.
  const morphMeshes = [];
  instance.traverse(node => {
    if (!node?.isMesh || !node.morphTargetDictionary || !node.morphTargetInfluences) return;
    morphMeshes.push({ dict: node.morphTargetDictionary, infl: node.morphTargetInfluences, name: node.name || "" });
  });
  let hasMorphBlink = false;
  let hasMorphSmileLR = false;
  let hasMorphFrownLR = false;
  let hasMorphJawOpen = false;
  for (let i = 0; i < morphMeshes.length; i += 1) {
    const d = morphMeshes[i].dict;
    if (d.eyeBlinkLeft !== undefined && d.eyeBlinkRight !== undefined) hasMorphBlink = true;
    if (d.mouthSmileLeft !== undefined || d.mouthSmileRight !== undefined) hasMorphSmileLR = true;
    if (d.mouthFrownLeft !== undefined || d.mouthFrownRight !== undefined) hasMorphFrownLR = true;
    if (d.jawOpen !== undefined) hasMorphJawOpen = true;
  }
  const facialRigState = createFacialRigState({
    seed: blinkSeed,
    hasMorphBlink,
    hasMorphSmileLR,
    hasMorphFrownLR,
    role: spec.role || null
  });
  const facialRigOut = createFacialRigOutput();
  facialRigOut.useMorphBlink = hasMorphBlink;
  const facialCtx = {
    t: 0, dt: 0.016, reducedMotion: false, distance: 0, isVisible: true,
    observerX: 0, observerY: 1.6, observerZ: 0,
    charX: 0, charZ: 0, charYaw: 0,
    role: spec.role || null,
    smokingPhase: 0, puffAmount: 0, inhaleAmount: 0, isSmokingClipActive: false
  };
  const eyeGazeQ = new THREE.Quaternion();
  const eyeGazeQ2 = new THREE.Quaternion();
  const headAddQ = new THREE.Quaternion();
  const headAddQ2 = new THREE.Quaternion();

  // Precompute roll-invariant local eye yaw/pitch axes from rest world quaternions once.
  function initEyeAxes(entry, fallbackYaw, fallbackPitch) {
    if (!entry) return;
    entry.yawAxis = new THREE.Vector3(fallbackYaw[0], fallbackYaw[1], fallbackYaw[2]);
    entry.pitchAxis = new THREE.Vector3(fallbackPitch[0], fallbackPitch[1], fallbackPitch[2]);
    if (headEntry?.bone?.getWorldQuaternion && entry.bone?.getWorldQuaternion) {
      headEntry.bone.getWorldQuaternion(headAddQ);
      entry.bone.getWorldQuaternion(headAddQ2);
      computeLocalEyeAxesFromHeadToEye(headAddQ, headAddQ2, entry.yawAxis, entry.pitchAxis);
    }
  }
  initEyeAxes(eyeLEntry, [0.4994, -0.1386, 0.8552], [-0.8600, 0.0405, 0.5087]);
  initEyeAxes(eyeREntry, [-0.4994, -0.1386, 0.8552], [-0.8600, -0.0405, -0.5087]);

  function clearGazeAndHeadAdditive() {
    if (eyeLEntry?.bone?.quaternion) clearGuardedAdditiveQuat(eyeLEntry.bone.quaternion, eyeLEntry.additive);
    if (eyeREntry?.bone?.quaternion) clearGuardedAdditiveQuat(eyeREntry.bone.quaternion, eyeREntry.additive);
    if (headEntry?.bone?.quaternion) clearGuardedAdditiveQuat(headEntry.bone.quaternion, headEntry.additive);
    if (neckEntry?.bone?.quaternion) clearGuardedAdditiveQuat(neckEntry.bone.quaternion, neckEntry.additive);
  }

  function applyEyelidClosure(closure) {
    // When ARKit blink morphs exist (man_smoker.glb), blinking is driven via
    // morph targets to avoid double-closing (morph + orbicularis bone).
    if (hasMorphBlink) return;
    if (closure <= 0 && lidUpper.length === 0 && orbUpper.length === 0) return;
    // Verified from MPFB 137-bone rest axes: orbicularis03/04 sit at the eyeball
    // center with local +X horizontal [-1,0,0] and +Y forward; negative X closes
    // the upper lid downward, positive X raises the lower lid upward.
    // oculi01 local +X is nearly vertical and would twist eyelids sideways.
    if (orbUpper.length > 0) {
      qScratch.setFromAxisAngle(axisX, -closure * 0.52);
      for (let i = 0; i < orbUpper.length; i += 1) {
        orbUpper[i].bone.quaternion.copy(orbUpper[i].rest).multiply(qScratch);
      }
    } else if (lidUpper.length > 0) {
      qScratch.setFromAxisAngle(axisX, closure * 0.42);
      for (let i = 0; i < lidUpper.length; i += 1) {
        lidUpper[i].bone.quaternion.copy(lidUpper[i].rest).multiply(qScratch);
      }
    }
    if (orbLower.length > 0) {
      qScratch.setFromAxisAngle(axisX, closure * 0.2);
      for (let i = 0; i < orbLower.length; i += 1) {
        orbLower[i].bone.quaternion.copy(orbLower[i].rest).multiply(qScratch);
      }
    }
  }

  function applyEyeGaze(entry, yaw, pitch) {
    if (!entry?.bone?.quaternion || !entry.yawAxis || !entry.pitchAxis) return;
    // Roll-invariant local eye axes derived from head->eye rest transform:
    // both eyes rotate parallel in the same world direction (no mirror cross-eye/vertical flip).
    const y = Math.max(-0.32, Math.min(0.32, yaw || 0));   // ~18deg
    const p = Math.max(-0.22, Math.min(0.22, pitch || 0)); // ~12deg
    eyeGazeQ.setFromAxisAngle(entry.yawAxis, y);
    eyeGazeQ2.setFromAxisAngle(entry.pitchAxis, p);
    eyeGazeQ.multiply(eyeGazeQ2);
    applyGuardedAdditiveQuat(entry.bone.quaternion, eyeGazeQ, entry.additive);
  }

  function applyAdditiveHeadNeck(out) {
    // Guarded additive post-pass over AnimationMixer output (prevents drift if mixer pauses/skips track).
    if (headEntry?.bone?.quaternion) {
      const hy = Math.max(-0.35, Math.min(0.35, out.headYaw || 0));
      const hp = Math.max(-0.22, Math.min(0.22, out.headPitch || 0));
      headAddQ.setFromAxisAngle(axisY, hy);
      headAddQ2.setFromAxisAngle(axisX, hp);
      headAddQ.multiply(headAddQ2);
      applyGuardedAdditiveQuat(headEntry.bone.quaternion, headAddQ, headEntry.additive);
    }
    if (neckEntry?.bone?.quaternion) {
      const ny = Math.max(-0.2, Math.min(0.2, out.neckYaw || 0));
      const np = Math.max(-0.14, Math.min(0.14, out.neckPitch || 0));
      headAddQ.setFromAxisAngle(axisY, ny);
      headAddQ2.setFromAxisAngle(axisX, np);
      headAddQ.multiply(headAddQ2);
      applyGuardedAdditiveQuat(neckEntry.bone.quaternion, headAddQ, neckEntry.additive);
    }
  }

  function applyMorphRig(out) {
    for (let i = 0; i < morphMeshes.length; i += 1) {
      const m = morphMeshes[i];
      applyMorphWeights(m.dict, m.infl, out, { symmetricSmile: true, symmetricFrown: true });
    }
  }

  const hasSmokingClips = Boolean(ud.clipsByName?.has("smoking_loop"));
  if (spec.role === "smoker" && hasSmokingClips) ud.idleTimeScale = SMOKER_LOOP_TIME_SCALE;
  const smokingIntroDuration = ud.clipsByName?.get("smoking_intro")?.duration || 9.37;
  const smokingLoopDuration = ud.clipsByName?.get("smoking_loop")?.duration || 4.43;
  let lastSmokerClip = hasSmokingClips ? (ud.getActiveClipName?.() || spec.defaultClip || "smoking_loop") : null;
  let lastClerkClip = spec.defaultClip || "standing_idle";
  let lastWomanClip = spec.defaultClip || "drinking";
  let reactionUntil = -Infinity;
  let lastReactionTime = -Infinity;
  let reactionClip = null;
  let reactionCount = 0;
  let lastBlink = 0;

  function triggerReaction(clipName = null, simTime = 0, { force = false, reducedMotion = false } = {}) {
    if (reducedMotion || spec.role === "smoker" || spec.seated) return false;
    const t = Number.isFinite(simTime) ? simTime : 0;
    if (!force && (t - lastReactionTime) < NPC_REACTION_COOLDOWN_SECONDS) return false;
    const chosen = (typeof clipName === "string" && ud.clipsByName?.has?.(clipName))
      ? clipName
      : NPC_REACTION_CLIPS.find(name => ud.clipsByName?.has?.(name)) || null;
    if (!chosen || typeof ud.playClip !== "function") return false;
    const dur = Math.min(3.0, Math.max(1.2, ud.clipsByName?.get?.(chosen)?.duration || 2.0));
    if (ud.playClip(chosen, { loop: false, fadeSeconds: 0.35, timeScale: 1 })) {
      reactionClip = chosen;
      reactionUntil = t + dur;
      lastReactionTime = t;
      reactionCount += 1;
      return true;
    }
    return false;
  }

  function applyLife(simTime, _delta = 0.016, opts = {}) {
    const t = Number.isFinite(simTime) ? simTime : 0;
    const isReduced = Boolean(opts?.reducedMotion);
    const dt = Number.isFinite(_delta) ? _delta : 0.016;

    // Optional observer/LOD context (pooled scalars, backward-compatible).
    facialCtx.t = t;
    facialCtx.dt = dt;
    facialCtx.reducedMotion = isReduced;
    facialCtx.role = spec.role || null;
    facialCtx.isSmokingClipActive = false;
    facialCtx.puffAmount = 0;
    facialCtx.inhaleAmount = 0;
    facialCtx.smokingPhase = 0;
    const obsX = Number.isFinite(opts?.observerX) ? opts.observerX : NaN;
    const obsZ = Number.isFinite(opts?.observerZ) ? opts.observerZ : NaN;
    const obsY = Number.isFinite(opts?.observerY) ? opts.observerY : 1.6;
    const charX = wrapper?.position?.x ?? 0;
    const charZ = wrapper?.position?.z ?? 0;
    const charYaw = wrapper?.rotation?.y ?? 0;
    facialCtx.charX = charX;
    facialCtx.charZ = charZ;
    facialCtx.charYaw = charYaw;
    if (Number.isFinite(obsX) && Number.isFinite(obsZ)) {
      facialCtx.observerX = obsX;
      facialCtx.observerZ = obsZ;
      facialCtx.observerY = obsY;
      const dx = obsX - charX;
      const dz = obsZ - charZ;
      facialCtx.distance = Math.hypot(dx, dz);
    } else {
      facialCtx.observerX = charX;
      facialCtx.observerZ = charZ;
      facialCtx.observerY = obsY;
      facialCtx.distance = 0; // unknown observer => keep full fidelity (safe default)
    }
    facialCtx.isVisible = opts?.isVisible !== false;

    // One-shot social gesture reaction in progress (blends back once complete).
    if (reactionClip && !isReduced && t < reactionUntil) {
      const blink = computeBlinkAmount(t, blinkSeed, false);
      lastBlink = blink;
      applyEyelidClosure(blink);
      return;
    }
    if (reactionClip && (isReduced || t >= reactionUntil)) {
      reactionClip = null;
      const base = spec.defaultClip || "standing_idle";
      if (typeof ud.playClip === "function") {
        ud.playClip(base, { loop: true, fadeSeconds: 0.4, timeScale: 1 });
        if (spec.role === "pharmacy-clerk") lastClerkClip = base;
        if (spec.role === "window-watcher") lastWomanClip = base;
      }
    }

    if (spec.role === "smoker") {
      if (hasSmokingClips) {
        const tune = ud.smokerTune || null;
        const activeAction = ud.actionsByName?.get?.("smoking_loop") || null;
        let clipTime = (lastSmokerClip === "smoking_loop" && activeAction && Number.isFinite(activeAction.time))
          ? activeAction.time
          : null;
        if (tune && Number.isFinite(tune.loopPhase)) {
          clipTime = Math.max(0, Math.min(1, tune.loopPhase)) * smokingLoopDuration;
        }
        const state = computeSmokerClipState(t, {
          reducedMotion: isReduced,
          introDuration: smokingIntroDuration,
          loopDuration: smokingLoopDuration,
          introTimeScale: SMOKER_INTRO_TIME_SCALE,
          clipTime
        });
        if (state.clip !== lastSmokerClip && typeof ud.playClip === "function") {
          if (ud.playClip(state.clip, { loop: !state.isIntro, fadeSeconds: 0.75, timeScale: state.isIntro ? SMOKER_INTRO_TIME_SCALE : SMOKER_LOOP_TIME_SCALE })) {
            lastSmokerClip = state.clip;
            ud.idleTimeScale = state.isIntro ? SMOKER_INTRO_TIME_SCALE : SMOKER_LOOP_TIME_SCALE;
          }
        }
        // ?tune=smoker phase scrub: pin the loop action at the requested phase
        // and re-sample once (zero-alloc; mixer already updated this frame).
        if (tune && Number.isFinite(tune.loopPhase) && !state.isIntro && ud.actionsByName?.get?.("smoking_loop")) {
          const scrubAction = ud.actionsByName.get("smoking_loop");
          scrubAction.time = Math.max(0, Math.min(1, tune.loopPhase)) * smokingLoopDuration;
          ud.mixer?.update(0);
        }
        if (emberMesh) {
          emberMesh.visible = state.emberLit;
          if (emberMesh.material && "emissiveIntensity" in emberMesh.material) {
            emberMesh.material.emissiveIntensity = state.emberIntensity;
          }
        }
        if (cigarette) {
          const held = !state.isIntro || state.introTime >= 1.4;
          cigarette.visible = held;
          if (held) {
            const pinchWeight = (!state.isIntro || isReduced)
              ? 1.0
              : Math.min(1, Math.max(0, (state.introTime - 1.4) / 0.8));
            applySmokerPinchAndCigarette(pinchWeight);
          }
        }
        smokePuffAmount = state.puff;
        const fCalm = computeSmokerFacialOffsets(t, blinkSeed, isReduced, smokerScratch);
        facialCtx.isSmokingClipActive = true;
        facialCtx.puffAmount = state.puff;
        facialCtx.inhaleAmount = state.inhale || 0;
        facialCtx.smokingPhase = state.isIntro ? (state.introTime / Math.max(0.001, smokingIntroDuration)) : (state.loopPhase || 0);
        stepFacialRig(facialRigState, facialCtx, facialRigOut);
        if (tune) {
          if (Number.isFinite(tune.mouthPucker)) facialRigOut.mouthPucker = Math.max(0, Math.min(1, tune.mouthPucker));
          if (Number.isFinite(tune.mouthFunnel)) facialRigOut.mouthFunnel = Math.max(0, Math.min(1, tune.mouthFunnel));
          if (Number.isFinite(tune.mouthClose)) facialRigOut.mouthClose = Math.max(0, Math.min(1, tune.mouthClose));
          if (Number.isFinite(tune.jawOpen)) facialRigOut.jawOpen = Math.max(0, Math.min(1, tune.jawOpen));
          if (Number.isFinite(tune.browDown)) {
            facialRigOut.browDownL = Math.max(0, Math.min(1, tune.browDown));
            facialRigOut.browDownR = facialRigOut.browDownL;
          }
          if (Number.isFinite(tune.eyeSquint)) {
            facialRigOut.eyeSquintL = Math.max(0, Math.min(1, tune.eyeSquint));
            facialRigOut.eyeSquintR = facialRigOut.eyeSquintL;
          }
        }

        // Morph-driven facial acting (ARKit) when available.
        applyMorphRig(facialRigOut);

        // Blink: morph blink is handled by applyMorphRig; orbicularis fallback only when no morph blink.
        if (hasMorphBlink) {
          lastBlink = facialRigOut.blinkL;
        } else {
          lastBlink = fCalm.blink;
          applyEyelidClosure(Math.min(1, Math.max(isReduced ? 0 : 0.06, fCalm.blink + fCalm.squint * 0.35)));
        }

        // Eye gaze (guarded additive, roll-invariant parallel axes).
        if (!isReduced && facialRigOut.lod !== FACIAL_LOD_SKIP) {
          applyEyeGaze(eyeLEntry, facialRigOut.gazeYaw, facialRigOut.gazePitch);
          applyEyeGaze(eyeREntry, facialRigOut.gazeYaw, facialRigOut.gazePitch);
        } else {
          clearGazeAndHeadAdditive();
        }

        // Jaw/cheek acting moved into live smoking loop, synced to puff/phase.
        // Prefer jawOpen morph when present; otherwise use subtle bone jaw.
        if (!isReduced) {
          if (!hasMorphJawOpen && jawEntry) {
            qScratch.setFromAxisAngle(axisX, fCalm.jawRelax * 0.22);
            jawEntry.bone.quaternion.copy(jawEntry.rest).multiply(qScratch);
          }
          if (cheekEntries.length > 0) {
            qScratch.setFromAxisAngle(axisZ, fCalm.cheekRelax * 0.14);
            for (let i = 0; i < cheekEntries.length; i += 1) {
              cheekEntries[i].bone.quaternion.copy(cheekEntries[i].rest).multiply(qScratch);
            }
          }
        }

        // Additive head/neck over AnimationMixer output (preserves clip coupling).
        // Rig output only: no extra sinusoidal head sway on top (that caused the
        // triple/double head motion against the clip + rig springs).
        if (!isReduced) {
          applyAdditiveHeadNeck(facialRigOut);
        }

        if (smokerRelaxFingersL.length > 0 && !isReduced) {
          // Gentle relaxed inward curl: +X curls toward the palm on MPFB hands
          // (same verified axis as the walker grip, both sides). The old -0.34
          // bent the left fingers backward.
          qScratch.setFromAxisAngle(axisX, 0.18);
          for (let i = 0; i < smokerRelaxFingersL.length; i += 1) {
            smokerRelaxFingersL[i].bone.quaternion.copy(smokerRelaxFingersL[i].rest).multiply(qScratch);
          }
        }

        // Mouth-anchored right-arm IK pull, blended by inhale: move the wrist
        // target so the tan FILTER mouth-end (not the wrist or filter center)
        // kisses the lips at peak. Anchor directly to the actual lip bones
        // (oris02/oris06 midpoint) so fingers never jam into the nose/cheek,
        // and use a downward pole derived from the animated elbow so it never
        // flips above the shoulder into a chicken-wing pose.
        const inhaleAmt = state.inhale || 0;
        if (!isReduced && inhaleAmt > 0.01 && !state.isIntro && upperArmR && lowerArmR && wristR && cigFilterMesh
          && headEntry?.bone
          && typeof cigFilterMesh.getWorldPosition === "function"
          && typeof wristR.getWorldPosition === "function") {
          const hasLipBones = Boolean(lipLowerEntry?.bone?.getWorldPosition && lipUpperEntry?.bone?.getWorldPosition);
          if (hasLipBones) {
            lipLowerEntry.bone.getWorldPosition(_ikMouth);
            lipUpperEntry.bone.getWorldPosition(_ikLipTmp);
            _ikMouth.add(_ikLipTmp).multiplyScalar(0.5);
          } else if (jawEntry?.bone?.getWorldPosition) {
            jawEntry.bone.getWorldPosition(_ikMouth);
          } else {
            headEntry.bone.getWorldPosition(_ikMouth);
          }
          if (typeof headEntry.bone.getWorldQuaternion === "function") {
            headEntry.bone.getWorldQuaternion(_ikHeadQ);
            _ikDelta.set(
              tune && Number.isFinite(tune.ikMouthOffsetX) ? tune.ikMouthOffsetX : 0,
              tune && Number.isFinite(tune.ikMouthOffsetY) ? tune.ikMouthOffsetY : (hasLipBones ? 0 : -0.045),
              tune && Number.isFinite(tune.ikMouthOffsetZ) ? tune.ikMouthOffsetZ : (hasLipBones ? 0.004 : 0.095)
            );
            _ikDelta.applyQuaternion(_ikHeadQ);
            _ikMouth.add(_ikDelta);
          }
          // Capture a natural downward elbow pole from the raw animated arm
          // BEFORE iterating IK (prevents yaw-relative flip above the shoulder).
          upperArmR.bone.getWorldPosition(_wSh);
          lowerArmR.bone.getWorldPosition(_wEl);
          _ikPole.subVectors(_wEl, _wSh);
          if (_ikPole.lengthSq() > 1e-6) _ikPole.normalize();
          else _ikPole.set(0, -1, 0);
          _ikPole.y = Math.min(_ikPole.y - 0.65, -0.75);
          _ikPole.normalize();
          // Iterate IK -> pinch re-anchor a few times: moving the wrist rotates
          // the forearm/hand, which swings the filter tip around the wrist.
          // Target the tan filter mouth-end (local y = -0.011 on the 22mm filter).
          const ikWeight = Math.min(1, inhaleAmt);
          for (let ikIter = 0; ikIter < 3; ikIter += 1) {
            applySmokerPinchAndCigarette(1.0);
            if (cigFilterMesh.matrixWorld) {
              _ikFilter.set(0, -0.011, 0).applyMatrix4(cigFilterMesh.matrixWorld);
            } else {
              cigFilterMesh.getWorldPosition(_ikFilter);
            }
            wristR.getWorldPosition(_ikWrist);
            _ikDelta.subVectors(_ikMouth, _ikFilter);
            if (_ikDelta.lengthSq() < 0.000016) break;
            _wTgt.copy(_ikWrist).addScaledVector(_ikDelta, ikWeight);
            solveWalkerArmIk(upperArmR, lowerArmR, wristR, _wTgt, -1, _ikPole);
            wrapper.updateMatrixWorld?.(true);
          }
          applySmokerPinchAndCigarette(1.0);
        }
        return;
      }

      const f = computeSmokerFacialOffsets(t, blinkSeed, isReduced, smokerScratch);
      smokePuffAmount = f.puff;
      facialCtx.isSmokingClipActive = false;
      facialCtx.puffAmount = f.puff;
      facialCtx.smokingPhase = (t % SMOKER_CYCLE_SECONDS) / SMOKER_CYCLE_SECONDS;
      stepFacialRig(facialRigState, facialCtx, facialRigOut);
      // Blend fallback puff into morph weights when no clip drives the arm.
      facialRigOut.mouthPucker = Math.max(facialRigOut.mouthPucker, Math.min(0.55, f.puff * 0.55));
      facialRigOut.mouthFunnel = Math.max(facialRigOut.mouthFunnel, Math.min(0.4, f.puff * 0.28));
      facialRigOut.jawOpen = Math.max(facialRigOut.jawOpen, Math.min(0.25, f.jawRelax * 0.45));
      applyMorphRig(facialRigOut);
      if (hasMorphBlink) {
        lastBlink = facialRigOut.blinkL;
      } else {
        lastBlink = f.blink;
        applyEyelidClosure(Math.min(1, f.blink + f.squint));
      }
      if (!isReduced && facialRigOut.lod !== FACIAL_LOD_SKIP) {
        applyEyeGaze(eyeLEntry, facialRigOut.gazeYaw, facialRigOut.gazePitch);
        applyEyeGaze(eyeREntry, facialRigOut.gazeYaw, facialRigOut.gazePitch);
      } else {
        clearGazeAndHeadAdditive();
      }

      if (!hasMorphJawOpen && jawEntry) {
        qScratch.setFromAxisAngle(axisX, f.jawRelax * 0.22);
        jawEntry.bone.quaternion.copy(jawEntry.rest).multiply(qScratch);
      }
      if (cheekEntries.length > 0) {
        qScratch.setFromAxisAngle(axisZ, f.cheekRelax * 0.14);
        for (let i = 0; i < cheekEntries.length; i += 1) {
          cheekEntries[i].bone.quaternion.copy(cheekEntries[i].rest).multiply(qScratch);
        }
      }
      // Verified from MPFB right-arm rest axes: +X lifts forward/up toward the
      // face on both upperarm01.R and lowerarm01.R, and +Z brings the arm inward.
      if (upperArmR && !isReduced && f.armLift > 0.001) {
        qScratch.setFromAxisAngle(axisX, f.armLift * 0.96);
        qScratch2.setFromAxisAngle(axisZ, f.armLift * 0.28);
        upperArmR.bone.quaternion.copy(upperArmR.rest).multiply(qScratch).multiply(qScratch2);
      }
      if (lowerArmR && !isReduced && f.armLift > 0.001) {
        qScratch.setFromAxisAngle(axisX, f.armLift * 1.05);
        lowerArmR.bone.quaternion.copy(lowerArmR.rest).multiply(qScratch);
      }
      if (!isReduced && facialRigOut.lod !== FACIAL_LOD_SKIP) {
        facialRigOut.headYaw = Math.max(-0.35, Math.min(0.35, facialRigOut.headYaw + Math.sin(t * 0.42) * 0.05));
        facialRigOut.headPitch = Math.max(-0.22, Math.min(0.22, facialRigOut.headPitch - f.jawRelax * 0.08));
        applyAdditiveHeadNeck(facialRigOut);
      }
      return;
    }

    if (spec.role === "pharmacy-clerk") {
      const desired = computeClerkClipPhase(t, isReduced);
      const fallback = (desired !== "standing_idle" && !ud.clipsByName?.has?.(desired)) ? "bored" : desired;
      if (fallback !== lastClerkClip && typeof ud.playClip === "function") {
        if (ud.playClip(fallback, { loop: true, fadeSeconds: 0.45, timeScale: 1 })) {
          lastClerkClip = fallback;
        }
      }
    } else if (spec.role === "window-watcher" && !isReduced) {
      const desired = computeWomanCasualClipPhase(t, isReduced);
      const fallback = (desired !== "drinking" && !ud.clipsByName?.has?.(desired)) ? "drinking" : desired;
      if (fallback !== lastWomanClip && typeof ud.playClip === "function") {
        if (ud.playClip(fallback, { loop: true, fadeSeconds: 0.45, timeScale: 1 })) {
          lastWomanClip = fallback;
        }
      }
    }

    stepFacialRig(facialRigState, facialCtx, facialRigOut);
    applyMorphRig(facialRigOut);

    if (hasMorphBlink) {
      lastBlink = facialRigOut.blinkL;
    } else {
      const blink = computeBlinkAmount(t, blinkSeed, isReduced);
      lastBlink = blink;
      // Use the rig's blink envelope when available (more natural timing) for non-morph chars too.
      const blinkAmount = (facialRigOut.lod === FACIAL_LOD_SKIP || isReduced) ? blink : Math.max(blink, facialRigOut.blinkL);
      lastBlink = blinkAmount;
      applyEyelidClosure(blinkAmount);
    }

    if (facialRigOut.lod !== FACIAL_LOD_SKIP && !isReduced) {
      applyEyeGaze(eyeLEntry, facialRigOut.gazeYaw, facialRigOut.gazePitch);
      applyEyeGaze(eyeREntry, facialRigOut.gazeYaw, facialRigOut.gazePitch);
    } else {
      clearGazeAndHeadAdditive();
    }

    if (isReduced) return;

    if (walkerMesh && wristL && wristR && typeof wrapper.worldToLocal === "function") {
      // Zero per-frame allocations: anchor walker comfortably in front of old_man_walker
      // and drive 2-bone arm IK + palm-down wrist orientation + curled fingers ON the black foam grips!
      wrapper.updateMatrixWorld?.(true);
      walkerMesh.position.set(0.0, 0.0, 0.33);
      const gripTopY = 0.85 + 0.012;
      const gripZ = -0.02;
      _wTgt.set(0.22, gripTopY, gripZ);
      walkerMesh.localToWorld?.(_wTgt);
      solveWalkerArmIk(upperArmL, lowerArmL, wristL, _wTgt, 1);
      _wTgt.set(-0.22, gripTopY, gripZ);
      walkerMesh.localToWorld?.(_wTgt);
      solveWalkerArmIk(upperArmR, lowerArmR, wristR, _wTgt, -1);
      // Roll wrists palm-down onto the top of the black foam handle bars
      if (wristLEntry) {
        qScratch.setFromAxisAngle(axisY, -1.25);
        qScratch2.setFromAxisAngle(axisX, -0.35);
        wristLEntry.bone.quaternion.copy(wristLEntry.rest).multiply(qScratch).multiply(qScratch2);
      }
      if (wristREntry) {
        qScratch.setFromAxisAngle(axisY, 1.25);
        qScratch2.setFromAxisAngle(axisX, -0.35);
        wristREntry.bone.quaternion.copy(wristREntry.rest).multiply(qScratch).multiply(qScratch2);
      }
      if (walkerGripFingersL.length > 0) {
        qScratch.setFromAxisAngle(axisX, 0.68);
        for (let i = 0; i < walkerGripFingersL.length; i += 1) {
          walkerGripFingersL[i].bone.quaternion.copy(walkerGripFingersL[i].rest).multiply(qScratch);
        }
      }
      if (walkerGripFingersR.length > 0) {
        qScratch.setFromAxisAngle(axisX, 0.68);
        for (let i = 0; i < walkerGripFingersR.length; i += 1) {
          walkerGripFingersR[i].bone.quaternion.copy(walkerGripFingersR[i].rest).multiply(qScratch);
        }
      }
    }

    if (spec.hasHandCoffeeCup && coffeeCupMesh && wristL && typeof wristL.getWorldQuaternion === "function") {
      // Seat coffee cup cleanly inside the INNER PALM POCKET (offset outward along palm normal
      // by cup radius so it NEVER pierces the wrist or palm), upright in idle/walk and gently
      // tilted toward the mouth during drinking. Non-cumulative finger curl from rest pose!
      wrapper.updateMatrixWorld?.(true);
      if (midKnuckleL) {
        midKnuckleL.getWorldPosition(cupKnuckleScratch);
        wristL.getWorldPosition(cupWristScratch);
        cupWristScratch.lerp(cupKnuckleScratch, 0.84);
        if (indexKnuckleL && pinkyKnuckleL) {
          indexKnuckleL.getWorldPosition(cupIndexScratch);
          pinkyKnuckleL.getWorldPosition(cupPinkyScratch);
          cupPalmFwd.subVectors(cupKnuckleScratch, cupWristScratch);
          cupPalmAcross.subVectors(cupPinkyScratch, cupIndexScratch);
          cupPalmNormal.crossVectors(cupPalmAcross, cupPalmFwd);
          if (cupPalmNormal.lengthSq() > 1e-6) {
            cupPalmNormal.normalize();
            cupWristScratch.addScaledVector(cupPalmNormal, 0.028);
          }
        }
        wristL.worldToLocal(cupWristScratch);
        coffeeCupMesh.position.copy(cupWristScratch);
      }
      wristL.getWorldQuaternion(cupWristQScratch);
      if (typeof wrapper.getWorldQuaternion === "function") {
        wrapper.getWorldQuaternion(cupWrapQScratch);
      } else {
        cupWrapQScratch.identity();
      }
      let sipTilt = 0;
      if (lastWomanClip === "drinking" && headEntry?.bone) {
        headEntry.bone.getWorldPosition(cupHeadScratch);
        wristL.getWorldPosition(cupWristScratch);
        const nearMouth = Math.max(0, Math.min(1, (cupWristScratch.y - (cupHeadScratch.y - 0.18)) / 0.18));
        sipTilt = -nearMouth * 0.28;
      }
      qScratch.setFromAxisAngle(axisX, sipTilt);
      cupWrapQScratch.multiply(qScratch);
      coffeeCupMesh.quaternion.copy(cupWristQScratch).invert().multiply(cupWrapQScratch);
      if (cupGripFingersL.length > 0) {
        // +X curls inward toward the palm on MPFB hands (verified L1048 axis doc
        // and both-side walker grip at +0.68). The old negative angles bent her
        // left fingers backward around the cup.
        qScratch.setFromAxisAngle(axisX, lastWomanClip === "drinking" ? 0.44 : 0.52);
        for (let i = 0; i < cupGripFingersL.length; i += 1) {
          cupGripFingersL[i].bone.quaternion.copy(cupGripFingersL[i].rest).multiply(qScratch);
        }
      }
    }

    // Additive head/neck offsets (preserve AnimationMixer clip coupling).
    if (facialRigOut.lod !== FACIAL_LOD_SKIP) {
      if (spec.role === "window-watcher") {
        facialRigOut.headYaw += Math.sin(t * 0.55) * 0.08;
        facialRigOut.headPitch += Math.sin(t * 0.35 + 1.1) * 0.03;
      } else if (spec.role === "seated-reader") {
        facialRigOut.headPitch += 0.12;
        facialRigOut.headYaw += Math.sin(t * 0.48) * 0.06;
      } else if (spec.headTurn) {
        facialRigOut.headYaw += Math.sin(t * 0.38 + blinkSeed) * 0.10;
        facialRigOut.neckYaw += Math.sin(t * 0.38 + blinkSeed) * 0.04;
      }
      // Clamp after role biases.
      facialRigOut.headYaw = Math.max(-0.35, Math.min(0.35, facialRigOut.headYaw));
      facialRigOut.headPitch = Math.max(-0.22, Math.min(0.22, facialRigOut.headPitch));
      facialRigOut.neckYaw = Math.max(-0.2, Math.min(0.2, facialRigOut.neckYaw));
      facialRigOut.neckPitch = Math.max(-0.14, Math.min(0.14, facialRigOut.neckPitch));
      applyAdditiveHeadNeck(facialRigOut);
    }
  }

  ud.applyLife = applyLife;
  ud.triggerReaction = triggerReaction;
  ud.getLastReactionTime = () => lastReactionTime;
  ud.getReactionCount = () => reactionCount;
  ud.getSmokePuffAmount = () => smokePuffAmount;
  ud.getBlinkAmount = () => lastBlink;
  ud.hasFacialBlink = lidUpper.length > 0 || orbUpper.length > 0;
  ud.role = spec.role || null;
  ud.benchId = spec.benchId || null;

  return {
    emberMesh,
    cigarette,
    walkerMesh,
    newspaperMesh,
    coffeeCupMesh,
    applyLife,
    triggerReaction
  };
}
