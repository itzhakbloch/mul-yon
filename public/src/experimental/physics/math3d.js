/**
 * Deterministic 3D math primitives for the physics kernel.
 * Pure, zero-dependency, no DOM. No Math.random() / Date.now().
 */

import { assertFinite, assertNonNegative, assertPositive, clamp, EPSILON } from './math.js';

export const VEC3_ZERO = Object.freeze({ x: 0, y: 0, z: 0 });
export const VEC3_UP = Object.freeze({ x: 0, y: 1, z: 0 });

export function isFiniteVec3(v) {
  return !!v && typeof v === 'object' && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

export function assertVec3(v, label = 'vec3') {
  if (!isFiniteVec3(v)) throw new TypeError(`${label} must be an object with finite x,y,z`);
  return v;
}

export function vec3(x = 0, y = 0, z = 0) {
  return { x: assertFinite(x, 'x'), y: assertFinite(y, 'y'), z: assertFinite(z, 'z') };
}

export function cloneVec3(v) { assertVec3(v, 'v'); return { x: v.x, y: v.y, z: v.z }; }
export function vec3Add(a, b) { return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }; }
export function vec3Sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
export function vec3Scale(v, s) { assertFinite(s, 's'); return { x: v.x * s, y: v.y * s, z: v.z * s }; }
export function vec3Neg(v) { return { x: -v.x, y: -v.y, z: -v.z }; }
export function vec3Dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
export function vec3Cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}
export function vec3LenSq(v) { return v.x * v.x + v.y * v.y + v.z * v.z; }
export function vec3Len(v) { return Math.sqrt(vec3LenSq(v)); }
export function vec3DistSq(a, b) { const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z; return dx * dx + dy * dy + dz * dz; }

export function vec3Normalize(v, fallback = VEC3_ZERO) {
  assertVec3(v, 'v');
  const lenSq = vec3LenSq(v);
  if (lenSq <= EPSILON * EPSILON) return { x: fallback.x, y: fallback.y, z: fallback.z };
  const inv = 1 / Math.sqrt(lenSq);
  return { x: v.x * inv, y: v.y * inv, z: v.z * inv };
}

export function vec3Lerp(a, b, t) {
  assertFinite(t, 't');
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

export function vec3ApproxEqual(a, b, epsilon = EPSILON) {
  return Math.abs(a.x - b.x) <= epsilon && Math.abs(a.y - b.y) <= epsilon && Math.abs(a.z - b.z) <= epsilon;
}

export function vec3Hadamard(a, b) { return { x: a.x * b.x, y: a.y * b.y, z: a.z * b.z }; }

export function vec3ClampMagnitude(v, maxLen) {
  assertVec3(v, 'v');
  assertNonNegative(maxLen, 'maxLen');
  const lenSq = vec3LenSq(v);
  if (lenSq <= maxLen * maxLen) return { x: v.x, y: v.y, z: v.z };
  if (lenSq <= EPSILON * EPSILON) return { x: 0, y: 0, z: 0 };
  const s = maxLen / Math.sqrt(lenSq);
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

// Quaternion: {x,y,z,w} (Hamilton, scalar last)
export const QUAT_IDENTITY = Object.freeze({ x: 0, y: 0, z: 0, w: 1 });

export function isFiniteQuat(q) {
  return !!q && typeof q === 'object' && Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.z) && Number.isFinite(q.w);
}
export function assertQuat(q, label = 'quat') {
  if (!isFiniteQuat(q)) throw new TypeError(`${label} must be an object with finite x,y,z,w`);
  return q;
}

export function quatNormalize(q, fallback = QUAT_IDENTITY) {
  assertQuat(q, 'q');
  const lenSq = q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w;
  if (lenSq <= EPSILON * EPSILON) return { x: fallback.x, y: fallback.y, z: fallback.z, w: fallback.w };
  const inv = 1 / Math.sqrt(lenSq);
  // Keep canonical sign (w >= 0) for stable comparisons.
  const sign = (q.w < 0) ? -1 : 1;
  return { x: q.x * inv * sign, y: q.y * inv * sign, z: q.z * inv * sign, w: q.w * inv * sign };
}

export function quatFromAxisAngle(axis, angle) {
  assertVec3(axis, 'axis');
  assertFinite(angle, 'angle');
  const lenSq = vec3LenSq(axis);
  if (lenSq <= EPSILON * EPSILON || Math.abs(angle) <= EPSILON) {
    return { x: 0, y: 0, z: 0, w: 1 };
  }
  const inv = 1 / Math.sqrt(lenSq);
  const half = angle * 0.5;
  const s = Math.sin(half) * inv;
  return quatNormalize({ x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(half) });
}

export function quatToAxisAngle(q) {
  const qn = quatNormalize(q);
  const w = clamp(qn.w, -1, 1, 'q.w');
  const angle = 2 * Math.acos(w);
  const s = Math.sqrt(Math.max(0, 1 - w * w));
  if (s <= EPSILON) {
    return { axis: { x: 0, y: 1, z: 0 }, angle: 0 };
  }
  return { axis: { x: qn.x / s, y: qn.y / s, z: qn.z / s }, angle };
}

export function quatMultiply(a, b) {
  assertQuat(a, 'a'); assertQuat(b, 'b');
  return quatNormalize({
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  });
}

export function quatConjugate(q) { assertQuat(q, 'q'); return { x: -q.x, y: -q.y, z: -q.z, w: q.w }; }

export function quatRotateVec3(q, v) {
  const qn = quatNormalize(q);
  assertVec3(v, 'v');
  const qv = { x: qn.x, y: qn.y, z: qn.z };
  const t = vec3Scale(vec3Cross(qv, v), 2);
  return vec3Add(vec3Add(v, vec3Scale(t, qn.w)), vec3Cross(qv, t));
}

// 3x3 matrix, row-major.
export function mat3Identity() { return { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0, m20: 0, m21: 0, m22: 1 }; }

export function mat3FromQuat(q) {
  const n = quatNormalize(q);
  const x = n.x, y = n.y, z = n.z, w = n.w;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return {
    m00: 1 - (yy + zz), m01: xy - wz,       m02: xz + wy,
    m10: xy + wz,       m11: 1 - (xx + zz), m12: yz - wx,
    m20: xz - wy,       m21: yz + wx,       m22: 1 - (xx + yy),
  };
}

export function mat3Transpose(m) {
  return { m00: m.m00, m01: m.m10, m02: m.m20, m10: m.m01, m11: m.m11, m12: m.m21, m20: m.m02, m21: m.m12, m22: m.m22 };
}

export function mat3MultiplyVec3(m, v) {
  return {
    x: m.m00 * v.x + m.m01 * v.y + m.m02 * v.z,
    y: m.m10 * v.x + m.m11 * v.y + m.m12 * v.z,
    z: m.m20 * v.x + m.m21 * v.y + m.m22 * v.z,
  };
}

export function mat3Multiply(a, b) {
  return {
    m00: a.m00 * b.m00 + a.m01 * b.m10 + a.m02 * b.m20,
    m01: a.m00 * b.m01 + a.m01 * b.m11 + a.m02 * b.m21,
    m02: a.m00 * b.m02 + a.m01 * b.m12 + a.m02 * b.m22,
    m10: a.m10 * b.m00 + a.m11 * b.m10 + a.m12 * b.m20,
    m11: a.m10 * b.m01 + a.m11 * b.m11 + a.m12 * b.m21,
    m12: a.m10 * b.m02 + a.m11 * b.m12 + a.m12 * b.m22,
    m20: a.m20 * b.m00 + a.m21 * b.m10 + a.m22 * b.m20,
    m21: a.m20 * b.m01 + a.m21 * b.m11 + a.m22 * b.m21,
    m22: a.m20 * b.m02 + a.m21 * b.m12 + a.m22 * b.m22,
  };
}

export function mat3Scale(m, s) {
  return { m00: m.m00 * s, m01: m.m01 * s, m02: m.m02 * s, m10: m.m10 * s, m11: m.m11 * s, m12: m.m12 * s, m20: m.m20 * s, m21: m.m21 * s, m22: m.m22 * s };
}

export function mat3FromDiagonal(x, y, z) {
  return { m00: x, m01: 0, m02: 0, m10: 0, m11: y, m12: 0, m20: 0, m21: 0, m22: z };
}

export function mat3IsFinite(m) {
  return !!m && [m.m00, m.m01, m.m02, m.m10, m.m11, m.m12, m.m20, m.m21, m.m22].every(Number.isFinite);
}

// Inertia tensor builders (solid bodies). Return diagonal local-space inertia.
export function inertiaBox(mass, hx, hy, hz) {
  assertPositive(mass, 'mass'); assertPositive(hx, 'hx'); assertPositive(hy, 'hy'); assertPositive(hz, 'hz');
  const w2 = (2 * hx) * (2 * hx), h2 = (2 * hy) * (2 * hy), d2 = (2 * hz) * (2 * hz);
  const k = mass / 12;
  return mat3FromDiagonal(k * (h2 + d2), k * (w2 + d2), k * (w2 + h2));
}

export function inertiaSphere(mass, radius) {
  assertPositive(mass, 'mass'); assertPositive(radius, 'radius');
  const i = (2 / 5) * mass * radius * radius;
  return mat3FromDiagonal(i, i, i);
}

export function inertiaCylinderY(mass, radius, halfHeight) {
  assertPositive(mass, 'mass'); assertPositive(radius, 'radius'); assertPositive(halfHeight, 'halfHeight');
  const h = 2 * halfHeight;
  const iyy = 0.5 * mass * radius * radius;
  const ixx = (1 / 12) * mass * (3 * radius * radius + h * h);
  return mat3FromDiagonal(ixx, iyy, ixx);
}

export function inertiaCapsuleY(mass, radius, halfHeightCylinder) {
  // Approx capsule as cylinder + sphere mass split by volume (stable gameplay approximation).
  assertPositive(mass, 'mass'); assertPositive(radius, 'radius'); assertNonNegative(halfHeightCylinder, 'halfHeightCylinder');
  const cylH = 2 * halfHeightCylinder;
  const volCyl = Math.PI * radius * radius * cylH;
  const volSphere = (4 / 3) * Math.PI * radius * radius * radius;
  const totalVol = volCyl + volSphere;
  if (totalVol <= EPSILON) return inertiaSphere(mass, radius);
  const mCyl = mass * (volCyl / totalVol);
  const mSph = mass * (volSphere / totalVol);
  const Ic = mCyl > EPSILON ? inertiaCylinderY(mCyl, radius, halfHeightCylinder) : mat3FromDiagonal(0, 0, 0);
  const Is = mSph > EPSILON ? inertiaSphere(mSph, radius) : mat3FromDiagonal(0, 0, 0);
  const offset = halfHeightCylinder + (3 * radius / 8);
  const extra = mSph * offset * offset;
  return mat3FromDiagonal(Ic.m00 + Is.m00 + extra, Ic.m11 + Is.m11, Ic.m22 + Is.m22 + extra);
}

export function invertInertiaMat3(m) {
  if (!mat3IsFinite(m)) throw new TypeError('inertia matrix must be finite');
  const off = Math.abs(m.m01) + Math.abs(m.m02) + Math.abs(m.m10) + Math.abs(m.m12) + Math.abs(m.m20) + Math.abs(m.m21);
  if (off <= 1e-9) {
    return mat3FromDiagonal(
      Math.abs(m.m00) <= EPSILON ? 0 : 1 / m.m00,
      Math.abs(m.m11) <= EPSILON ? 0 : 1 / m.m11,
      Math.abs(m.m22) <= EPSILON ? 0 : 1 / m.m22,
    );
  }
  const a = m.m00, b = m.m01, c = m.m02, d = m.m10, e = m.m11, f = m.m12, g = m.m20, h = m.m21, i = m.m22;
  const A = (e * i - f * h), B = -(d * i - f * g), C = (d * h - e * g);
  const D = -(b * i - c * h), E = (a * i - c * g), F_ = -(a * h - b * g);
  const G = (b * f - c * e), H = -(a * f - c * d), I = (a * e - b * d);
  const det = a * A + b * B + c * C;
  if (Math.abs(det) <= EPSILON) return mat3FromDiagonal(0, 0, 0);
  const invDet = 1 / det;
  return { m00: A * invDet, m01: D * invDet, m02: G * invDet, m10: B * invDet, m11: E * invDet, m12: H * invDet, m20: C * invDet, m21: F_ * invDet, m22: I * invDet };
}

export function worldInverseInertia(rotationMat3, invInertiaLocal) {
  // I_world_inv = R * I_local_inv * R^T
  const r = rotationMat3;
  const rt = mat3Transpose(r);
  return mat3Multiply(mat3Multiply(r, invInertiaLocal), rt);
}

// AABB3
export function aabb3(minX, minY, minZ, maxX, maxY, maxZ) {
  for (const [n, v] of [['minX', minX], ['minY', minY], ['minZ', minZ], ['maxX', maxX], ['maxY', maxY], ['maxZ', maxZ]]) assertFinite(v, n);
  if (minX > maxX || minY > maxY || minZ > maxZ) throw new RangeError('aabb min must be <= max');
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

export function aabb3Overlaps(a, b) {
  return !(a.maxX < b.minX || a.minX > b.maxX || a.maxY < b.minY || a.minY > b.maxY || a.maxZ < b.minZ || a.minZ > b.maxZ);
}

export function aabb3ContainsPoint(a, p) {
  return p.x >= a.minX && p.x <= a.maxX && p.y >= a.minY && p.y <= a.maxY && p.z >= a.minZ && p.z <= a.maxZ;
}

export function aabb3ExpandByRadius(a, r) {
  assertNonNegative(r, 'r');
  return { minX: a.minX - r, minY: a.minY - r, minZ: a.minZ - r, maxX: a.maxX + r, maxY: a.maxY + r, maxZ: a.maxZ + r };
}

// Deterministic seeded PRNG (mulberry32). Returns function producing [0,1).
export function createRng(seed = 1) {
  let t = (Number(seed) >>> 0);
  if (t === 0) t = 1;
  return function next() {
    t += 0x6D2B79F5;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function rngRange(rng, min, max) {
  assertFinite(min, 'min'); assertFinite(max, 'max');
  if (min > max) throw new RangeError('min must be <= max');
  return min + (max - min) * rng();
}

export function rngInt(rng, min, max) {
  const lo = Math.floor(min); const hi = Math.floor(max);
  if (lo > hi) throw new RangeError('min must be <= max');
  return Math.floor(rngRange(rng, lo, hi + 1));
}

export function rngPick(rng, arr) {
  if (!Array.isArray(arr) || arr.length === 0) throw new TypeError('arr must be a non-empty array');
  return arr[rngInt(rng, 0, arr.length - 1)];
}
