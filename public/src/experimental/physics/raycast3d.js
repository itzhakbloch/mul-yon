/**
 * Deterministic 3D raycast against physics bodies (planes, spheres, boxes/OBB, capsules).
 * Pure, zero-dependency, no DOM.
 */
import { assertFinite, EPSILON } from './math.js';
import { LAYERS, assertLayerBits, matchesMask } from './shapes.js';
import { vec3Add, vec3Scale, vec3Dot, vec3Sub, vec3Normalize, mat3FromQuat } from './math3d.js';

function toBodyList(worldOrList) {
  if (Array.isArray(worldOrList)) return worldOrList;
  if (worldOrList && worldOrList.bodies instanceof Map) return Array.from(worldOrList.bodies.values());
  if (worldOrList && Array.isArray(worldOrList.bodies)) return worldOrList.bodies;
  throw new TypeError('worldOrBroadphase must be a world3d or body array');
}

function shouldTest(body, filter) {
  if (!body || !body.shape) return false;
  if (filter && typeof filter === 'object') {
    if (filter.layerMask !== undefined) {
      const mask = filter.layerMask;
      assertLayerBits(mask, 'filter.layerMask');
      const layer = body.layer ?? LAYERS.WORLD;
      if (!matchesMask(layer, mask)) return false;
    }
    if (filter.ignoreIds && filter.ignoreIds.has(body.id)) return false;
    if (typeof filter.predicate === 'function' && !filter.predicate(body)) return false;
  } else if (typeof filter === 'function') {
    if (!filter(body)) return false;
  }
  return true;
}

function makeHit(body, distance, point, normal) {
  return { hit: true, bodyId: body.id, point, normal, distance, fraction: null };
}

function raySphere(origin, dir, maxDist, body) {
  const c = body.position; const r = body.shape.radius;
  const oc = vec3Sub(origin, c);
  const b = 2 * vec3Dot(oc, dir);
  const cterm = vec3Dot(oc, oc) - r * r;
  const disc = b * b - 4 * cterm;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  let t = (-b - s) / 2;
  if (t < 0) t = (-b + s) / 2;
  if (t < 0 || t > maxDist) return null;
  const point = vec3Add(origin, vec3Scale(dir, t));
  const normal = vec3Normalize(vec3Sub(point, c), { x: 0, y: 1, z: 0 });
  return makeHit(body, t, point, normal);
}

function rayPlane(origin, dir, maxDist, body) {
  const n = vec3Normalize(body.shape.normal, { x: 0, y: 1, z: 0 });
  const denom = vec3Dot(n, dir);
  if (Math.abs(denom) <= EPSILON) return null;
  const t = (body.shape.distance - vec3Dot(n, origin)) / denom;
  if (t < 0 || t > maxDist) return null;
  const point = vec3Add(origin, vec3Scale(dir, t));
  // normal should oppose ray direction for a useful surface hit
  const hitNormal = denom < 0 ? n : { x: -n.x, y: -n.y, z: -n.z };
  return makeHit(body, t, point, hitNormal);
}

function rayBox(origin, dir, maxDist, body) {
  const R = mat3FromQuat(body.rotation ?? { x: 0, y: 0, z: 0, w: 1 });
  // world to local
  const rel = vec3Sub(origin, body.position);
  const o = { x: rel.x * R.m00 + rel.y * R.m10 + rel.z * R.m20, y: rel.x * R.m01 + rel.y * R.m11 + rel.z * R.m21, z: rel.x * R.m02 + rel.y * R.m12 + rel.z * R.m22 };
  const d = { x: dir.x * R.m00 + dir.y * R.m10 + dir.z * R.m20, y: dir.x * R.m01 + dir.y * R.m11 + dir.z * R.m21, z: dir.x * R.m02 + dir.y * R.m12 + dir.z * R.m22 };
  const half = [body.shape.halfX, body.shape.halfY, body.shape.halfZ];
  const axes = ['x', 'y', 'z'];
  let tmin = 0, tmax = maxDist;
  let nLocal = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 3; i++) {
    const ax = axes[i];
    const oA = o[ax], dA = d[ax], h = half[i];
    if (Math.abs(dA) < EPSILON) {
      if (oA < -h || oA > h) return null;
      continue;
    }
    let t1 = (-h - oA) / dA;
    let t2 = (h - oA) / dA;
    let n1 = { x: 0, y: 0, z: 0 }; n1[ax] = -1;
    let n2 = { x: 0, y: 0, z: 0 }; n2[ax] = 1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; const tn = n1; n1 = n2; n2 = tn; }
    if (t1 > tmin) { tmin = t1; nLocal = n1; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  let tHit = tmin;
  let inside = false;
  if (tmin < 0) { // origin inside
    inside = true; tHit = 0;
    // normal points outward from center
    const ax = Math.abs(o.x / half[0]); const ay = Math.abs(o.y / half[1]); const az = Math.abs(o.z / half[2]);
    if (ax >= ay && ax >= az) nLocal = { x: o.x >= 0 ? 1 : -1, y: 0, z: 0 };
    else if (ay >= az) nLocal = { x: 0, y: o.y >= 0 ? 1 : -1, z: 0 };
    else nLocal = { x: 0, y: 0, z: o.z >= 0 ? 1 : -1 };
  }
  if (tHit > maxDist) return null;
  const pLocal = vec3Add(o, vec3Scale(d, tHit));
  const point = { x: body.position.x + R.m00 * pLocal.x + R.m01 * pLocal.y + R.m02 * pLocal.z,
                  y: body.position.y + R.m10 * pLocal.x + R.m11 * pLocal.y + R.m12 * pLocal.z,
                  z: body.position.z + R.m20 * pLocal.x + R.m21 * pLocal.y + R.m22 * pLocal.z };
  const normal = { x: R.m00 * nLocal.x + R.m01 * nLocal.y + R.m02 * nLocal.z,
                   y: R.m10 * nLocal.x + R.m11 * nLocal.y + R.m12 * nLocal.z,
                   z: R.m20 * nLocal.x + R.m21 * nLocal.y + R.m22 * nLocal.z };
  return makeHit(body, tHit, point, normal);
}

function rayCapsule(origin, dir, maxDist, body) {
  // Ray vs finite capsule (Y axis in local space). Test against cylinder side + two end-cap spheres.
  const R = mat3FromQuat(body.rotation ?? { x: 0, y: 0, z: 0, w: 1 });
  const rel = vec3Sub(origin, body.position);
  const o = { x: rel.x * R.m00 + rel.y * R.m10 + rel.z * R.m20, y: rel.x * R.m01 + rel.y * R.m11 + rel.z * R.m21, z: rel.x * R.m02 + rel.y * R.m12 + rel.z * R.m22 };
  const d = { x: dir.x * R.m00 + dir.y * R.m10 + dir.z * R.m20, y: dir.x * R.m01 + dir.y * R.m11 + dir.z * R.m21, z: dir.x * R.m02 + dir.y * R.m12 + dir.z * R.m22 };
  const r = body.shape.radius; const hh = body.shape.halfHeight;
  let bestT = Infinity; let bestN = null; let bestP = null;

  // Cylinder side: (ox+t*dx)^2 + (oz+t*dz)^2 = r^2, |y|<=hh
  const a = d.x * d.x + d.z * d.z;
  const bq = 2 * (o.x * d.x + o.z * d.z);
  const c = o.x * o.x + o.z * o.z - r * r;
  if (Math.abs(a) >= EPSILON) {
    const disc = bq * bq - 4 * a * c;
    if (disc >= 0) {
      const s = Math.sqrt(disc);
      for (const t of [(-bq - s) / (2 * a), (-bq + s) / (2 * a)]) {
        if (t < 0 || t > maxDist) continue;
        const y = o.y + d.y * t;
        if (y < -hh - EPSILON || y > hh + EPSILON) continue;
        if (t < bestT) {
          bestT = t;
          const p = { x: o.x + d.x * t, y, z: o.z + d.z * t };
          bestP = p;
          bestN = vec3Normalize({ x: p.x, y: 0, z: p.z }, { x: 1, y: 0, z: 0 });
        }
      }
    }
  }
  // Caps (spheres at y=+hh and y=-hh)
  for (const cy of [hh, -hh]) {
    const oc = { x: o.x, y: o.y - cy, z: o.z };
    const bb = 2 * vec3Dot(oc, d);
    const cc = vec3Dot(oc, oc) - r * r;
    const disc = bb * bb - 4 * cc;
    if (disc < 0) continue;
    const s = Math.sqrt(disc);
    for (const t of [(-bb - s) / 2, (-bb + s) / 2]) {
      if (t < 0 || t > maxDist || t >= bestT) continue;
      const p = { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t };
      // only accept cap hit if on the spherical dome (outside cylinder band)
      if ((cy > 0 && p.y < hh - EPSILON) || (cy < 0 && p.y > -hh + EPSILON)) continue;
      bestT = t; bestP = p; bestN = vec3Normalize({ x: p.x, y: p.y - cy, z: p.z }, { x: 0, y: cy > 0 ? 1 : -1, z: 0 });
    }
  }
  if (!bestP || !Number.isFinite(bestT)) {
    // inside capsule check
    const py = Math.max(-hh, Math.min(hh, o.y));
    const dxz = Math.sqrt(o.x * o.x + (o.y - py) * (o.y - py) + o.z * o.z);
    if (dxz <= r + EPSILON) {
      const n = vec3Normalize({ x: o.x, y: o.y - py, z: o.z }, { x: 0, y: 1, z: 0 });
      const pointW = origin;
      const normalW = { x: R.m00 * n.x + R.m01 * n.y + R.m02 * n.z, y: R.m10 * n.x + R.m11 * n.y + R.m12 * n.z, z: R.m20 * n.x + R.m21 * n.y + R.m22 * n.z };
      return makeHit(body, 0, pointW, normalW);
    }
    return null;
  }
  const point = { x: body.position.x + R.m00 * bestP.x + R.m01 * bestP.y + R.m02 * bestP.z,
                  y: body.position.y + R.m10 * bestP.x + R.m11 * bestP.y + R.m12 * bestP.z,
                  z: body.position.z + R.m20 * bestP.x + R.m21 * bestP.y + R.m22 * bestP.z };
  const normal = { x: R.m00 * bestN.x + R.m01 * bestN.y + R.m02 * bestN.z,
                   y: R.m10 * bestN.x + R.m11 * bestN.y + R.m12 * bestN.z,
                   z: R.m20 * bestN.x + R.m21 * bestN.y + R.m22 * bestN.z };
  return makeHit(body, bestT, point, normal);
}

export function raycast3D(worldOrList, origin, dir, maxDist, filter = undefined) {
  if (!origin || !dir) throw new TypeError('origin and dir are required');
  const o = { x: assertFinite(origin.x, 'origin.x'), y: assertFinite(origin.y, 'origin.y'), z: assertFinite(origin.z, 'origin.z') };
  const d = vec3Normalize({ x: assertFinite(dir.x, 'dir.x'), y: assertFinite(dir.y, 'dir.y'), z: assertFinite(dir.z, 'dir.z') }, { x: 0, y: 0, z: 0 });
  const maxD = assertFinite(maxDist ?? Infinity, 'maxDist');
  if (maxD < 0) throw new RangeError('maxDist must be >= 0');
  if (Math.abs(d.x) + Math.abs(d.y) + Math.abs(d.z) <= EPSILON) throw new RangeError('dir must not be zero');

  const bodies = toBodyList(worldOrList);
  let best = null;
  for (const body of bodies) {
    if (!shouldTest(body, filter)) continue;
    let hit = null;
    switch (body.shape?.kind) {
      case 'sphere': hit = raySphere(o, d, maxD, body); break;
      case 'plane': hit = rayPlane(o, d, maxD, body); break;
      case 'box': hit = rayBox(o, d, maxD, body); break;
      case 'capsule': hit = rayCapsule(o, d, maxD, body); break;
      default: break; // unsupported shapes ignored deterministically
    }
    if (!hit) continue;
    if (!best || hit.distance < best.distance) best = hit;
  }
  if (!best) return { hit: false, bodyId: null, point: null, normal: null, distance: maxD, fraction: maxD === Infinity ? null : 1 };
  best.fraction = maxD > 0 && Number.isFinite(maxD) ? best.distance / maxD : 0;
  return best;
}
