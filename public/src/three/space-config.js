// Pure layout, palette anchors, and allocation-free visual pose math for the
// solar-orbit space scene. Zero THREE, DOM, or storage dependencies so every
// formula stays Node-testable and deterministic.

export const SPACE_CAMERA_MODES = Object.freeze(["third-person", "first-person", "overhead"]);
export const SPACE_STAR_EXTRA_COUNT = 1400;
export const SPACE_ASTEROID_COUNT = 180;

export const SPACE_LAYOUT = Object.freeze({
  earthWorldAnchor: Object.freeze({ x: -640, y: -980, z: -2450 }),
  earthRadius: 1120,
  stationVisualOffset: Object.freeze({ x: 18, y: 10, z: -68 }),
  moonVisualOffset: Object.freeze({ x: 760, y: 420, z: -2400 }),
  gasGiant: Object.freeze({
    worldAnchor: Object.freeze({ x: -1700, y: 520, z: -3100 }),
    radius: 118,
    axialTilt: 0.36,
    tiltX: 0.44,
    tiltZ: 0.26,
    ringBands: Object.freeze([
      Object.freeze({ inner: 152, outer: 206, seed: 5101, palette: "ice", tint: 0xd6e8ff, opacity: 0.78 }),
      Object.freeze({ inner: 214, outer: 312, seed: 5202, palette: "amber", tint: 0xf3ddb0, opacity: 0.86 }),
      Object.freeze({ inner: 326, outer: 384, seed: 5303, palette: "dust", tint: 0xb7a590, opacity: 0.55 })
    ])
  }),
  asteroidBelt: Object.freeze({
    center: Object.freeze({ x: 310, y: 128, z: -540 }),
    innerRadius: 210,
    outerRadius: 350,
    heightSpread: 34,
    flatten: 0.78,
    seed: 4073
  }),
  nebulaSprites: Object.freeze([
    Object.freeze({ position: Object.freeze([-1450, 380, -2500]), scale: Object.freeze([1250, 820]), color: 0x5f4bd8, opacity: 0.22 }),
    Object.freeze({ position: Object.freeze([1450, 120, -2700]), scale: Object.freeze([1500, 760]), color: 0x2fa8c8, opacity: 0.17 }),
    Object.freeze({ position: Object.freeze([220, 820, -2900]), scale: Object.freeze([1100, 620]), color: 0xd85a9a, opacity: 0.13 }),
    Object.freeze({ position: Object.freeze([-300, -640, -2750]), scale: Object.freeze([1320, 700]), color: 0x3f7ad6, opacity: 0.14 })
  ]),
  comet: Object.freeze({
    startX: -460,
    driftX: 640,
    driftZ: 260,
    baseY: 290,
    baseZ: -1250,
    frequency: 0.05
  })
});

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function writeLocalOffset(out, world, origin) {
  out.x = world.x - origin.x;
  out.y = world.y - origin.y;
  out.z = world.z - origin.z;
  return out;
}

/** Allocation-free quaternion rotation matching `quatRotate` in spaceship-controller.js. */
function writeQuatRotate(out, q, vx, vy, vz) {
  const raw = Math.hypot(q.x, q.y, q.z, q.w);
  const inv = raw > 1e-9 ? 1 / raw : 0;
  const ux = raw > 1e-9 ? q.x * inv : 0;
  const uy = raw > 1e-9 ? q.y * inv : 0;
  const uz = raw > 1e-9 ? q.z * inv : 0;
  const uw = raw > 1e-9 ? q.w * inv : 1;
  const tx = 2 * (uy * vz - uz * vy);
  const ty = 2 * (uz * vx - ux * vz);
  const tz = 2 * (ux * vy - uy * vx);
  out.x = vx + uw * tx + (uy * tz - uz * ty);
  out.y = vy + uw * ty + (uz * tx - ux * tz);
  out.z = vz + uw * tz + (ux * ty - uy * tx);
  return out;
}

export function writeQuatForward(out, q) {
  return writeQuatRotate(out, q, 0, 0, -1);
}

export function writeQuatUp(out, q) {
  return writeQuatRotate(out, q, 0, 1, 0);
}

/**
 * Fills `out` with a deterministic asteroid orbit/tumble pose. Reuses `out` so
 * the belt updater allocates nothing per animation frame.
 */
export function writeAsteroidPose(out, descriptor, simTime, reducedMotion) {
  const motion = reducedMotion ? 0 : 1;
  const angle = descriptor.angle + simTime * descriptor.angularSpeed * motion;
  const wobble = Math.sin(simTime * 0.12 * motion + descriptor.phase) * descriptor.radialWobble;
  const radius = descriptor.radius + wobble;
  const belt = SPACE_LAYOUT.asteroidBelt;
  out.x = belt.center.x + Math.cos(angle) * radius;
  out.y = belt.center.y + descriptor.height
    + Math.sin(angle * 2.1 + descriptor.phase) * descriptor.verticalWobble;
  out.z = belt.center.z + Math.sin(angle) * radius * belt.flatten;
  out.rx = descriptor.tiltX + simTime * descriptor.spinX * motion;
  out.ry = descriptor.tiltY + simTime * descriptor.spinY * motion;
  out.rz = descriptor.tiltZ + simTime * descriptor.spinZ * motion;
  return out;
}

/**
 * Main-engine plume visual derived from the same throttle/boost formula as
 * `getThrusterPlumes` in spaceship-controller.js, written into a reusable record.
 */
export function writeThrusterStateVisual(out, shipState, simTime, reducedMotion) {
  const throttle = Number.isFinite(shipState?.throttle) ? shipState.throttle : 0;
  const boosting = Boolean(shipState?.boosting);
  const main = clamp(Math.abs(throttle) + (boosting ? 0.6 : 0), 0, 1.5);
  const baseLength = 1.5 + main * 3;
  const flicker = reducedMotion ? 0 : Math.sin(simTime * 37.0) * 0.035 + Math.sin(simTime * 19.3) * 0.02;
  const normalized = clamp(main / 1.5, 0, 1);
  const r = boosting ? 180 / 255 : 1;
  const g = boosting ? 236 / 255 : 186 / 255;
  const b = boosting ? 1 : 112 / 255;
  out.intensity = main;
  out.normalized = normalized;
  out.scale = Math.max(0.18, baseLength * 0.38) * (1 + flicker);
  out.coreScale = out.scale * (0.52 + normalized * 0.34);
  out.glowScale = 1.9 + normalized * 3.8 + (reducedMotion ? 0 : Math.sin(simTime * 29) * 0.16);
  out.opacity = clamp(0.25 + main * 0.55, 0.22, 0.9);
  out.coreOpacity = clamp(0.34 + normalized * 0.5, 0.3, 0.92);
  out.r = r;
  out.g = g;
  out.b = b;
  out.coreR = r + (1 - r) * 0.62;
  out.coreG = g + (1 - g) * 0.62;
  out.coreB = b + (1 - b) * 0.62;
  return out;
}

/** Deterministic drifting probe/comet position and streak pose. */
export function writeCometPose(out, simTime, reducedMotion) {
  const motion = reducedMotion ? 0.18 : 1;
  const comet = SPACE_LAYOUT.comet;
  const t = simTime * motion;
  const angle = t * comet.frequency;
  out.x = comet.startX + Math.cos(angle) * comet.driftX;
  out.y = comet.baseY + Math.sin(t * 0.11) * 48;
  out.z = comet.baseZ + Math.sin(angle) * comet.driftZ;
  out.rotationY = angle * 0.5;
  out.tailAngle = -0.42 + Math.sin(t * 0.13) * 0.12;
  out.glowOpacity = reducedMotion ? 0.66 : 0.72 + Math.sin(t * 0.9) * 0.12;
  out.headScale = 1 + (reducedMotion ? 0 : Math.sin(t * 2.2) * 0.08);
  return out;
}
