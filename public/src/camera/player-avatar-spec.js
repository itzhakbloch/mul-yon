// Declarative articulated player-avatar descriptor.
// Pure and platform-neutral: no DOM, WebGL, storage, or network access.
// Joints are expressed relative to the player root with +Y up; feet rest
// exactly on y = 0 so the browser shell can place the root on the floor.

export const AVATAR_SPEC_VERSION = 1;
export const AVATAR_MOTION_STATES = Object.freeze(["idle", "walk", "swim", "pilot"]);

export const DEFAULT_AVATAR_SPEC = Object.freeze({
  version: AVATAR_SPEC_VERSION,
  id: "mulyon-humanoid",
  height: 1.78,
  eyeHeight: 1.64,
  joints: Object.freeze([
    { id: "root", parent: null, offset: [0, 0, 0], kind: "root" },
    { id: "hips", parent: "root", offset: [0, 0.94, 0], kind: "torso" },
    { id: "torso", parent: "hips", offset: [0, 0.24, 0], kind: "torso" },
    { id: "head", parent: "torso", offset: [0, 0.32, 0], kind: "head" },
    { id: "shoulder-left", parent: "torso", offset: [-0.21, 0.24, 0], kind: "limb" },
    { id: "elbow-left", parent: "shoulder-left", offset: [0, -0.3, 0], kind: "limb" },
    { id: "hand-left", parent: "elbow-left", offset: [0, -0.3, 0], kind: "limb" },
    { id: "shoulder-right", parent: "torso", offset: [0.21, 0.24, 0], kind: "limb" },
    { id: "elbow-right", parent: "shoulder-right", offset: [0, -0.3, 0], kind: "limb" },
    { id: "hand-right", parent: "elbow-right", offset: [0, -0.3, 0], kind: "limb" },
    { id: "leg-left", parent: "hips", offset: [-0.11, -0.06, 0], kind: "limb" },
    { id: "knee-left", parent: "leg-left", offset: [0, -0.44, 0], kind: "limb" },
    { id: "foot-left", parent: "knee-left", offset: [0, -0.44, 0], kind: "foot" },
    { id: "leg-right", parent: "hips", offset: [0.11, -0.06, 0], kind: "limb" },
    { id: "knee-right", parent: "leg-right", offset: [0, -0.44, 0], kind: "limb" },
    { id: "foot-right", parent: "knee-right", offset: [0, -0.44, 0], kind: "foot" }
  ])
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function numberOr(value, fallback) {
  return isFiniteNumber(value) ? value : fallback;
}

function isFiniteTriple(value) {
  return Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber);
}

/** Rotation matrix for an XYZ Euler triple (X applied first, then Y, then Z). */
function eulerMatrix(rotation) {
  const { x = 0, y = 0, z = 0 } = rotation ?? {};
  const cx = Math.cos(x);
  const sx = Math.sin(x);
  const cy = Math.cos(y);
  const sy = Math.sin(y);
  const cz = Math.cos(z);
  const sz = Math.sin(z);
  // R = Rz * Ry * Rx
  return [
    [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
    [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
    [-sy, cy * sx, cy * cx]
  ];
}

function multiplyMatrix(a, b) {
  const out = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      out[row][col] = a[row][0] * b[0][col] + a[row][1] * b[1][col] + a[row][2] * b[2][col];
    }
  }
  return out;
}

function rotateVector(matrix, vector) {
  return [
    matrix[0][0] * vector[0] + matrix[0][1] * vector[1] + matrix[0][2] * vector[2],
    matrix[1][0] * vector[0] + matrix[1][1] * vector[1] + matrix[1][2] * vector[2],
    matrix[2][0] * vector[0] + matrix[2][1] * vector[1] + matrix[2][2] * vector[2]
  ];
}

function normalizeRotation(value) {
  if (!isPlainObject(value)) return { x: 0, y: 0, z: 0 };
  return {
    x: numberOr(value.x, 0),
    y: numberOr(value.y, 0),
    z: numberOr(value.z, 0)
  };
}

/**
 * Forward-kinematics pass over a joint list with per-joint local rotations.
 * Returns map id -> { position: [x,y,z], rotation: [x,y,z] }.
 */
export function computeAvatarJointTransforms(joints, rotations = {}, rootOffset = [0, 0, 0]) {
  const list = Array.isArray(joints) ? joints : DEFAULT_AVATAR_SPEC.joints;
  const offset = isFiniteTriple(rootOffset) ? rootOffset : [0, 0, 0];
  const transforms = {};
  for (const joint of list) {
    if (!isPlainObject(joint) || typeof joint.id !== "string") continue;
    const localRotation = normalizeRotation(rotations[joint.id]);
    const localMatrix = eulerMatrix(localRotation);
    const localOffset = isFiniteTriple(joint.offset) ? joint.offset : [0, 0, 0];
    const parent = joint.parent ? transforms[joint.parent] : null;
    if (joint.parent && !parent) continue; // out-of-order or unknown parent
    const rotatedOffset = parent ? rotateVector(parent.matrix, localOffset) : localOffset;
    const position = parent
      ? [
          parent.position[0] + rotatedOffset[0],
          parent.position[1] + rotatedOffset[1],
          parent.position[2] + rotatedOffset[2]
        ]
      : [offset[0] + localOffset[0], offset[1] + localOffset[1], offset[2] + localOffset[2]];
    const matrix = parent ? multiplyMatrix(parent.matrix, localMatrix) : localMatrix;
    transforms[joint.id] = {
      position,
      rotation: [localRotation.x, localRotation.y, localRotation.z],
      matrix
    };
  }
  return transforms;
}

function publicTransforms(transforms) {
  const out = {};
  for (const [id, transform] of Object.entries(transforms)) {
    out[id] = {
      position: [transform.position[0], transform.position[1], transform.position[2]],
      rotation: [transform.rotation[0], transform.rotation[1], transform.rotation[2]]
    };
  }
  return out;
}

/** Advance a motion phase from speed; deterministic, no wall clock. */
export function stepAvatarMotion(motion, intent = {}, dt = 0) {
  const current = isPlainObject(motion) ? motion : {};
  const state = AVATAR_MOTION_STATES.includes(intent.state)
    ? intent.state
    : AVATAR_MOTION_STATES.includes(current.state)
      ? current.state
      : "idle";
  const speed = clamp(numberOr(intent.speed, current.speed ?? 0), 0, 20);
  const delta = clamp(numberOr(dt, 0), 0, 0.1);
  const stride = state === "walk" ? 6.2 : state === "swim" ? 3.4 : 1.2;
  const phase = ((numberOr(current.phase, 0) + speed * stride * delta) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  return { state, speed, phase };
}

/**
 * Evaluate a full-body pose for a motion snapshot. Idle/walk/pilot poses keep
 * the lowest foot exactly on y = 0; swim poses never dip below the root.
 */
export function evaluateAvatarPose(spec = DEFAULT_AVATAR_SPEC, motion = {}) {
  const avatar = isPlainObject(spec) ? spec : DEFAULT_AVATAR_SPEC;
  const joints = Array.isArray(avatar.joints) ? avatar.joints : DEFAULT_AVATAR_SPEC.joints;
  const state = AVATAR_MOTION_STATES.includes(motion.state) ? motion.state : "idle";
  const speed = clamp(numberOr(motion.speed, 0), 0, 20);
  const effort = clamp(speed / 6, 0, 1);
  const phase = numberOr(motion.phase, 0);
  const swing = Math.sin(phase);
  const bounce = Math.sin(phase * 2);
  const rotations = {};
  for (const joint of joints) rotations[joint.id] = { x: 0, y: 0, z: 0 };

  if (state === "walk") {
    rotations["leg-left"] = { x: swing * 0.55 * effort, y: 0, z: 0 };
    rotations["leg-right"] = { x: -swing * 0.55 * effort, y: 0, z: 0 };
    rotations["knee-left"] = { x: Math.max(0, -swing) * 0.7 * effort, y: 0, z: 0 };
    rotations["knee-right"] = { x: Math.max(0, swing) * 0.7 * effort, y: 0, z: 0 };
    rotations["shoulder-left"] = { x: -swing * 0.45 * effort, y: 0, z: 0 };
    rotations["shoulder-right"] = { x: swing * 0.45 * effort, y: 0, z: 0 };
    rotations["elbow-left"] = { x: -Math.max(0, swing) * 0.35 * effort, y: 0, z: 0 };
    rotations["elbow-right"] = { x: -Math.max(0, -swing) * 0.35 * effort, y: 0, z: 0 };
    rotations.torso = { x: 0.04 * effort, y: 0, z: 0 };
    rotations.hips = { x: 0, y: swing * 0.08 * effort, z: 0 };
    rotations.head = { x: -0.02 * effort, y: -swing * 0.05 * effort, z: 0 };
  } else if (state === "swim") {
    rotations["leg-left"] = { x: swing * 0.35, y: 0, z: 0.08 };
    rotations["leg-right"] = { x: -swing * 0.35, y: 0, z: -0.08 };
    rotations["knee-left"] = { x: Math.max(0, -swing) * 0.4, y: 0, z: 0 };
    rotations["knee-right"] = { x: Math.max(0, swing) * 0.4, y: 0, z: 0 };
    rotations["shoulder-left"] = { x: swing * 0.9, y: 0, z: -0.35 };
    rotations["shoulder-right"] = { x: -swing * 0.9, y: 0, z: 0.35 };
    rotations["elbow-left"] = { x: -0.5, y: 0, z: 0 };
    rotations["elbow-right"] = { x: -0.5, y: 0, z: 0 };
    rotations.torso = { x: 0.28, y: 0, z: 0 };
    rotations.head = { x: -0.24, y: 0, z: 0 };
    rotations.hips = { x: 0.12, y: 0, z: 0 };
  } else if (state === "pilot") {
    rotations.hips = { x: 0, y: 0, z: 0 };
    rotations["leg-left"] = { x: -1.15, y: 0, z: 0.08 };
    rotations["leg-right"] = { x: -1.15, y: 0, z: -0.08 };
    rotations["knee-left"] = { x: 1.05, y: 0, z: 0 };
    rotations["knee-right"] = { x: 1.05, y: 0, z: 0 };
    rotations["shoulder-left"] = { x: -0.85, y: 0, z: -0.1 };
    rotations["shoulder-right"] = { x: -0.85, y: 0, z: 0.1 };
    rotations["elbow-left"] = { x: 0.55, y: 0, z: 0 };
    rotations["elbow-right"] = { x: 0.55, y: 0, z: 0 };
    rotations.torso = { x: 0.12, y: 0, z: 0 };
    rotations.head = { x: -0.08, y: 0, z: 0 };
  } else {
    rotations.torso = { x: Math.sin(phase) * 0.012, y: 0, z: 0 };
    rotations["shoulder-left"] = { x: 0.04 + bounce * 0.02, y: 0, z: -0.03 };
    rotations["shoulder-right"] = { x: 0.04 - bounce * 0.02, y: 0, z: 0.03 };
    rotations["leg-left"] = { x: 0.02, y: 0, z: 0.02 };
    rotations["leg-right"] = { x: 0.02, y: 0, z: -0.02 };
    rotations.head = { x: Math.sin(phase * 0.5) * 0.02, y: 0, z: 0 };
  }

  let transforms = computeAvatarJointTransforms(joints, rotations);
  const feet = joints.filter(joint => joint.kind === "foot").map(joint => joint.id);
  const lowestFoot = feet.reduce(
    (lowest, id) => Math.min(lowest, transforms[id]?.position[1] ?? Infinity),
    Infinity
  );
  const grounded = state !== "swim";
  let shift = 0;
  if (Number.isFinite(lowestFoot)) {
    if (grounded) shift = -lowestFoot;
    else if (lowestFoot < 0) shift = -lowestFoot;
  }
  if (shift !== 0) {
    // Translate the body below the root pivot so the root itself stays at
    // y = 0 while the lowest foot lands exactly on the player's floor.
    const shifted = {};
    for (const [id, transform] of Object.entries(transforms)) {
      shifted[id] = id === "root"
        ? transform
        : {
            ...transform,
            position: [transform.position[0], transform.position[1] + shift, transform.position[2]]
          };
    }
    transforms = shifted;
  }

  return {
    version: AVATAR_SPEC_VERSION,
    state,
    speed,
    phase,
    rootOffset: [0, 0, 0],
    bodyOffsetY: shift,
    feetGrounded: grounded,
    joints: publicTransforms(transforms)
  };
}

/** First-person hides the body; third-person and overhead render it. */
export function getAvatarVisibility(cameraMode) {
  const visible = cameraMode !== "first-person";
  return {
    visible,
    castShadow: visible,
    reason: visible ? "external camera" : "first-person camera"
  };
}

export function validateAvatarSpec(spec) {
  const errors = [];
  if (!isPlainObject(spec)) return { ok: false, errors: ["spec: not an object"] };
  if (spec.version !== AVATAR_SPEC_VERSION) errors.push("spec.version: unsupported");
  if (typeof spec.id !== "string" || spec.id.length === 0) errors.push("spec.id: required");
  if (!isFiniteNumber(spec.height) || spec.height <= 0) errors.push("spec.height: must be positive");
  if (!Array.isArray(spec.joints) || spec.joints.length === 0) {
    return { ok: false, errors: [...errors, "spec.joints: required"] };
  }
  const seen = new Set();
  for (const [index, joint] of spec.joints.entries()) {
    const label = `spec.joints[${index}]`;
    if (!isPlainObject(joint)) {
      errors.push(`${label}: not an object`);
      continue;
    }
    if (typeof joint.id !== "string" || joint.id.length === 0) errors.push(`${label}.id: required`);
    else if (seen.has(joint.id)) errors.push(`${label}.id: duplicate "${joint.id}"`);
    if (joint.parent !== null && !seen.has(joint.parent)) {
      errors.push(`${label}.parent: must reference an earlier joint`);
    }
    if (!isFiniteTriple(joint.offset)) errors.push(`${label}.offset: must be a finite triple`);
    seen.add(joint.id);
  }
  const transforms = computeAvatarJointTransforms(spec.joints, {});
  const feet = spec.joints.filter(joint => joint?.kind === "foot");
  if (feet.length === 0) errors.push("spec.joints: at least one foot is required");
  for (const foot of feet) {
    const y = transforms[foot.id]?.position[1];
    if (!isFiniteNumber(y) || Math.abs(y) > 1e-9) {
      errors.push(`spec.joints.${foot.id}: rest pose must sit on y=0 (got ${y})`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function describeAvatarPose(pose) {
  const state = pose?.state ?? "idle";
  const speed = numberOr(pose?.speed, 0);
  return `${state} avatar pose at ${speed.toFixed(2)} m/s (phase ${numberOr(pose?.phase, 0).toFixed(2)}).`;
}
