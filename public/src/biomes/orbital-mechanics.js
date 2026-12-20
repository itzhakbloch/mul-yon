// Scaled orbital mechanics, floating-origin rebasing, and gravity wells.
// Pure and platform-neutral: no DOM, WebGL, storage, network, or wall clock.
// Positions are analytic functions of simulation time, so there is no
// numerical drift across long sessions.

export const ORBITAL_MECHANICS_VERSION = 1;
const TWO_PI = Math.PI * 2;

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

function vec(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

function sanitizeVec3(value, fallback = vec()) {
  if (Array.isArray(value) && value.length === 3) {
    return vec(numberOr(value[0], fallback.x), numberOr(value[1], fallback.y), numberOr(value[2], fallback.z));
  }
  if (isPlainObject(value)) {
    return vec(numberOr(value.x, fallback.x), numberOr(value.y, fallback.y), numberOr(value.z, fallback.z));
  }
  return { ...fallback };
}

function wrapAngle(angle) {
  const wrapped = numberOr(angle, 0) % TWO_PI;
  return wrapped < 0 ? wrapped + TWO_PI : wrapped;
}

function smoothstep(t) {
  const clamped = clamp(t, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}

export function createOrbit(spec = {}) {
  const input = isPlainObject(spec) ? spec : {};
  return {
    version: ORBITAL_MECHANICS_VERSION,
    id: typeof input.id === "string" && input.id.length > 0 ? input.id : "orbit",
    parentId: typeof input.parentId === "string" ? input.parentId : null,
    semiMajorAxis: Math.max(0, numberOr(input.semiMajorAxis, 100)),
    eccentricity: clamp(numberOr(input.eccentricity, 0), 0, 0.9),
    periodSeconds: Math.max(1, numberOr(input.periodSeconds, 3600)),
    phaseAtEpoch: wrapAngle(numberOr(input.phaseAtEpoch, 0)),
    inclination: clamp(numberOr(input.inclination, 0), -Math.PI / 2, Math.PI / 2),
    ascendingNode: numberOr(input.ascendingNode, 0)
  };
}

/** Newton solve of Kepler's equation E - e·sin(E) = M. */
export function solveKepler(meanAnomaly, eccentricity, iterations = 8) {
  const e = clamp(numberOr(eccentricity, 0), 0, 0.9);
  const M = wrapAngle(meanAnomaly);
  let E = e < 0.8 ? M : Math.PI;
  const count = Math.max(1, Math.min(24, Math.floor(numberOr(iterations, 8))));
  for (let i = 0; i < count; i += 1) {
    const f = E - e * Math.sin(E) - M;
    const df = 1 - e * Math.cos(E);
    E -= f / df;
  }
  return E;
}

export function getOrbitalPhase(orbit, t) {
  const o = createOrbit(orbit);
  return wrapAngle(o.phaseAtEpoch + (TWO_PI * numberOr(t, 0)) / o.periodSeconds);
}

/** Analytic position on the orbit at time t (meters, +Y up). */
export function getOrbitalPosition(orbit, t) {
  const o = createOrbit(orbit);
  const meanAnomaly = getOrbitalPhase(o, t);
  const eccentricAnomaly = solveKepler(meanAnomaly, o.eccentricity);
  const radius = o.semiMajorAxis * (1 - o.eccentricity * Math.cos(eccentricAnomaly));
  const trueAnomaly = 2 * Math.atan2(
    Math.sqrt(1 + o.eccentricity) * Math.sin(eccentricAnomaly / 2),
    Math.sqrt(1 - o.eccentricity) * Math.cos(eccentricAnomaly / 2)
  );
  const planeX = radius * Math.cos(trueAnomaly);
  const planeZ = -radius * Math.sin(trueAnomaly);
  const inclinedY = planeZ * Math.sin(o.inclination);
  const inclinedZ = planeZ * Math.cos(o.inclination);
  return {
    x: planeX * Math.cos(o.ascendingNode) + inclinedZ * Math.sin(o.ascendingNode),
    y: inclinedY,
    z: -planeX * Math.sin(o.ascendingNode) + inclinedZ * Math.cos(o.ascendingNode)
  };
}

/**
 * Re-express world points relative to an observer origin. Keeps local WebGL
 * coordinates small (float32-safe) no matter how far the world has drifted.
 */
export function rebaseToOrigin(origin, points = []) {
  const base = sanitizeVec3(origin);
  const list = Array.isArray(points) ? points : [];
  const rebased = list
    .filter(point => isPlainObject(point) || Array.isArray(point))
    .map((point, index) => {
      const source = isPlainObject(point) ? point.position ?? point : point;
      const world = sanitizeVec3(source);
      const local = vec(world.x - base.x, world.y - base.y, world.z - base.z);
      return {
        id: isPlainObject(point) && typeof point.id === "string" ? point.id : `point-${index}`,
        world,
        local,
        distance: Math.hypot(local.x, local.y, local.z)
      };
    });
  return { origin: base, points: rebased };
}

/** True when a coordinate is small enough for stable float32 rendering. */
export function isFloat32Safe(value, limit = 4096) {
  return isFiniteNumber(value) && Math.abs(value) <= limit;
}

/** Max round-trip error a float32 buffer would introduce for this coordinate. */
export function float32Error(value) {
  if (!isFiniteNumber(value)) return Infinity;
  return Math.abs(Math.fround(value) - value);
}

/**
 * Smooth sphere-of-influence weight: 1 well inside the SOI, 0 well outside,
 * with a smoothstep band so gravity never pops between space and planet.
 */
export function getGravityInfluence(distance, soiRadius, transition = 0.1) {
  const d = Math.max(0, numberOr(distance, 0));
  const radius = Math.max(1e-6, numberOr(soiRadius, 1));
  const band = clamp(numberOr(transition, 0.1), 0, 0.9);
  const inner = radius * (1 - band);
  const outer = radius * (1 + band);
  if (d <= inner) return 1;
  if (d >= outer) return 0;
  return 1 - smoothstep((d - inner) / Math.max(1e-9, outer - inner));
}

/**
 * Summed inverse-square gravity with softening and SOI weighting.
 * Bodies: { id, position, mu, radius, soiRadius?, softening?, transition? }.
 */
export function getGravityAcceleration(position, bodies = []) {
  const point = sanitizeVec3(position);
  const influences = [];
  const acceleration = vec();
  for (const body of Array.isArray(bodies) ? bodies : []) {
    if (!isPlainObject(body)) continue;
    const center = sanitizeVec3(body.position);
    const id = typeof body.id === "string" ? body.id : "body";
    const mu = Math.max(0, numberOr(body.mu, 0));
    const radius = Math.max(0.001, numberOr(body.radius, 1));
    const soiRadius = Math.max(radius, numberOr(body.soiRadius, radius * 100));
    const softening = Math.max(0, numberOr(body.softening, radius * 0.25));
    const delta = vec(center.x - point.x, center.y - point.y, center.z - point.z);
    const distance = Math.hypot(delta.x, delta.y, delta.z);
    const weight = getGravityInfluence(distance, soiRadius, body.transition);
    if (distance < 1e-9 || mu === 0 || weight === 0) {
      influences.push({ id, distance, weight, magnitude: 0 });
      continue;
    }
    const magnitude = (mu / (distance * distance + softening * softening)) * weight;
    acceleration.x += (delta.x / distance) * magnitude;
    acceleration.y += (delta.y / distance) * magnitude;
    acceleration.z += (delta.z / distance) * magnitude;
    influences.push({ id, distance, weight, magnitude });
  }
  const dominant = influences.reduce(
    (best, entry) => (entry.magnitude > (best?.magnitude ?? -1) ? entry : best),
    null
  );
  return { acceleration, influences, dominant: dominant?.id ?? null };
}

export function describeOrbit(orbit) {
  const o = createOrbit(orbit);
  return `Orbit ${o.id} · a ${o.semiMajorAxis.toFixed(0)} m · e ${o.eccentricity.toFixed(3)} · period ${(o.periodSeconds / 60).toFixed(1)} min.`;
}
