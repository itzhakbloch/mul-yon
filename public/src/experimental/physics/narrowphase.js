/**
 * Deterministic 3D narrowphase contact generation.
 * Pure, zero-dependency, no DOM.
 *
 * Contact manifold: { bodyA, bodyB, normal, points:[{position, penetration, featureId}], touching }
 * Normal points from A to B.
 */

import { EPSILON, assertFinite } from './math.js';
import {
  vec3, vec3Add, vec3Sub, vec3Scale, vec3Dot, vec3Cross, vec3Len, vec3LenSq,
  vec3Normalize, vec3ApproxEqual, cloneVec3,
  quatRotateVec3, mat3FromQuat, mat3Transpose, mat3MultiplyVec3,
} from './math3d.js';

function contact(bodyA, bodyB, normal, points) {
  // Ensure normal is A->B and unit-ish; points have position/penetration/featureId
  const n = vec3Normalize(normal, { x: 0, y: 1, z: 0 });
  const pts = (points || []).filter((p) => p && Number.isFinite(p.penetration) && p.penetration >= -EPSILON);
  return { bodyA, bodyB, normal: n, points: pts, touching: pts.length > 0 };
}

function noContact(bodyA, bodyB) {
  return { bodyA, bodyB, normal: { x: 0, y: 1, z: 0 }, points: [], touching: false };
}

function dot(a, b) { return vec3Dot(a, b); }
function sub(a, b) { return vec3Sub(a, b); }
function add(a, b) { return vec3Add(a, b); }
function scale(v, s) { return vec3Scale(v, s); }

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

export function collideSphereSphere(a, b) {
  // a,b: {id, center:{x,y,z}, radius}
  const d = sub(b.center, a.center);
  const distSq = vec3LenSq(d);
  const r = a.radius + b.radius;
  if (distSq > r * r) return noContact(a.id, b.id);
  let n, dist;
  if (distSq <= EPSILON * EPSILON) {
    // Coincident centers: pick deterministic normal
    n = { x: 0, y: 1, z: 0 };
    dist = 0;
  } else {
    dist = Math.sqrt(distSq);
    n = scale(d, 1 / dist);
  }
  const penetration = r - dist;
  const position = add(a.center, scale(n, a.radius - penetration * 0.5));
  return contact(a.id, b.id, n, [{ position, penetration, featureId: 'ss' }]);
}

export function collideSpherePlane(sphere, plane) {
  // plane: {id, normal, distance} where dot(n, p) = distance, normal points outward of solid plane.
  // Sphere is bodyA, plane is bodyB. Normal A->B should push sphere out of plane along plane.normal.
  const n = vec3Normalize(plane.normal, { x: 0, y: 1, z: 0 });
  const dist = dot(n, sphere.center) - plane.distance;
  const penetration = sphere.radius - dist;
  if (penetration < -EPSILON) return noContact(sphere.id, plane.id);
  const position = sub(sphere.center, scale(n, sphere.radius - penetration * 0.5));
  // normal from A(sphere) to B(plane) is -n? Wait: want to push sphere away from plane => push sphere in +n direction.
  // Convention: normal points from A to B. So applying +normal*impulse to B and -normal*impulse to A.
  // We want A (sphere) to move by +n. That means -normal = +n => normal = -n.
  return contact(sphere.id, plane.id, scale(n, -1), [{ position, penetration: Math.max(0, penetration), featureId: 'sp' }]);
}

export function collideBoxPlane(box, plane) {
  // box: {id, center, half:{x,y,z}, rotation:quat}
  // plane: {id, normal, distance}
  const n = vec3Normalize(plane.normal, { x: 0, y: 1, z: 0 });
  // Box axes in world
  const R = mat3FromQuat(box.rotation ?? { x: 0, y: 0, z: 0, w: 1 });
  const axes = [
    { x: R.m00, y: R.m10, z: R.m20 },
    { x: R.m01, y: R.m11, z: R.m21 },
    { x: R.m02, y: R.m12, z: R.m22 },
  ];
  const half = [box.half.x, box.half.y, box.half.z];
  // Find the 4 vertices on the face most anti-aligned with plane normal (deepest into plane).
  // For each axis, pick sign so that axis*sign points opposite to plane normal contribution.
  const signs = [0, 0, 0];
  for (let i = 0; i < 3; i++) signs[i] = dot(axes[i], n) > 0 ? -1 : 1;
  // Build 4 vertices of that face (the two axes most perpendicular form the face; but simpler: include all 8 and keep those below plane)
  const pts = [];
  let fid = 0;
  for (let sx of [-1, 1]) {
    for (let sy of [-1, 1]) {
      for (let sz of [-1, 1]) {
        const local = [sx, sy, sz];
        const p = add(add(add(box.center, scale(axes[0], half[0] * local[0])), scale(axes[1], half[1] * local[1])), scale(axes[2], half[2] * local[2]));
        const dist = dot(n, p) - plane.distance;
        if (dist <= EPSILON) {
          pts.push({ position: p, penetration: -dist, featureId: `bp:${sx},${sy},${sz}` });
        }
        fid++;
      }
    }
  }
  if (pts.length === 0) return noContact(box.id, plane.id);
  // Keep deepest 4 for stability (deterministic sort by penetration desc then featureId)
  pts.sort((a, b) => (b.penetration - a.penetration) || (a.featureId < b.featureId ? -1 : a.featureId > b.featureId ? 1 : 0));
  const kept = pts.slice(0, 4);
  return contact(box.id, plane.id, scale(n, -1), kept);
}

export function collideSphereBox(sphere, box) {
  // box: {id, center, half:{x,y,z}, rotation}
  const R = mat3FromQuat(box.rotation ?? { x: 0, y: 0, z: 0, w: 1 });
  // world to local: local = R^T * (p - center)
  const rel = sub(sphere.center, box.center);
  const local = { x: dot(rel, { x: R.m00, y: R.m10, z: R.m20 }), y: dot(rel, { x: R.m01, y: R.m11, z: R.m21 }), z: dot(rel, { x: R.m02, y: R.m12, z: R.m22 }) };
  const qx = clamp(local.x, -box.half.x, box.half.x);
  const qy = clamp(local.y, -box.half.y, box.half.y);
  const qz = clamp(local.z, -box.half.z, box.half.z);
  const inside = local.x === qx && local.y === qy && local.z === qz;
  let nLocal, dist;
  if (inside) {
    // pick nearest face
    const dx = box.half.x - Math.abs(local.x);
    const dy = box.half.y - Math.abs(local.y);
    const dz = box.half.z - Math.abs(local.z);
    if (dx <= dy && dx <= dz) { nLocal = { x: local.x >= 0 ? 1 : -1, y: 0, z: 0 }; dist = -dx; }
    else if (dy <= dz) { nLocal = { x: 0, y: local.y >= 0 ? 1 : -1, z: 0 }; dist = -dy; }
    else { nLocal = { x: 0, y: 0, z: local.z >= 0 ? 1 : -1 }; dist = -dz; }
  } else {
    const diff = { x: local.x - qx, y: local.y - qy, z: local.z - qz };
    const d2 = vec3LenSq(diff);
    if (d2 > sphere.radius * sphere.radius) return noContact(sphere.id, box.id);
    dist = Math.sqrt(d2);
    nLocal = dist <= EPSILON ? { x: 0, y: 1, z: 0 } : scale(diff, 1 / dist);
  }
  // normal A(sphere) -> B(box) points toward box, i.e. -nLocal in world?
  // We want to push sphere out of box: sphere moves along nLocal (away from box center).
  // normal A->B means -normal applied to A pushes A away from B, so normal should be -nLocalWorld.
  const nWorld = { x: R.m00 * nLocal.x + R.m01 * nLocal.y + R.m02 * nLocal.z,
                   y: R.m10 * nLocal.x + R.m11 * nLocal.y + R.m12 * nLocal.z,
                   z: R.m20 * nLocal.x + R.m21 * nLocal.y + R.m22 * nLocal.z };
  const closestWorld = add(box.center, { x: R.m00 * qx + R.m01 * qy + R.m02 * qz, y: R.m10 * qx + R.m11 * qy + R.m12 * qz, z: R.m20 * qx + R.m21 * qy + R.m22 * qz });
  const penetration = sphere.radius - dist;
  if (penetration < -EPSILON) return noContact(sphere.id, box.id);
  const position = closestWorld;
  return contact(sphere.id, box.id, scale(nWorld, -1), [{ position, penetration: Math.max(0, penetration), featureId: 'sb' }]);
}

function closestPointOnSegment(p, a, b) {
  const ab = sub(b, a);
  const t = clamp(vec3LenSq(ab) <= EPSILON * EPSILON ? 0 : dot(sub(p, a), ab) / vec3LenSq(ab), 0, 1);
  return { point: add(a, scale(ab, t)), t };
}

function capsuleSegment(cap) {
  // capsule: {center, radius, halfHeight, rotation} axis along local Y
  const R = mat3FromQuat(cap.rotation ?? { x: 0, y: 0, z: 0, w: 1 });
  const axis = { x: R.m01, y: R.m11, z: R.m21 }; // local Y column
  const a = sub(cap.center, scale(axis, cap.halfHeight));
  const b = add(cap.center, scale(axis, cap.halfHeight));
  return { a, b, axis };
}

export function collideCapsuleSphere(cap, sphere) {
  const seg = capsuleSegment(cap);
  const cp = closestPointOnSegment(sphere.center, seg.a, seg.b);
  // treat as sphere-sphere between cp.point (radius cap.radius) and sphere
  return collideSphereSphere({ id: cap.id, center: cp.point, radius: cap.radius }, sphere);
}

export function collideCapsulePlane(cap, plane) {
  const n = vec3Normalize(plane.normal, { x: 0, y: 1, z: 0 });
  const seg = capsuleSegment(cap);
  // Two end-sphere candidates; also include any point below plane (endpoints suffice for convex capsule).
  const pts = [];
  for (const [p, tag] of [[seg.a, 'a'], [seg.b, 'b']]) {
    const dist = dot(n, p) - plane.distance;
    const penetration = cap.radius - dist;
    if (penetration >= -EPSILON) {
      const position = sub(p, scale(n, cap.radius - penetration * 0.5));
      pts.push({ position, penetration: Math.max(0, penetration), featureId: `cp:${tag}` });
    }
  }
  if (pts.length === 0) return noContact(cap.id, plane.id);
  return contact(cap.id, plane.id, scale(n, -1), pts);
}

function clampToBoxLocal(p, half) {
  return { x: clamp(p.x, -half.x, half.x), y: clamp(p.y, -half.y, half.y), z: clamp(p.z, -half.z, half.z) };
}

function closestPtSegmentAabbLocal(a, b, half) {
  // Analytic-ish: evaluate squared distance for candidate t values (endpoints, slab crossings,
  // and 1D minima against each axis slab). Deterministic and covers edge/face/inside cases.
  const d = sub(b, a);
  const candidates = [0, 1];
  // Slab crossings for expanded box (point-vs-expanded-AABB is equivalent to segment-vs-AABB centerline)
  for (const axis of ['x', 'y', 'z']) {
    const da = d[axis];
    if (Math.abs(da) > EPSILON) {
      candidates.push(clamp((-half[axis] - a[axis]) / da, 0, 1));
      candidates.push(clamp((half[axis] - a[axis]) / da, 0, 1));
    }
  }
  // Unconstrained minima per axis (minimize (a_i + t*d_i)^2 -> t = -a_i/d_i) useful when closest is on a face.
  for (const axis of ['x', 'y', 'z']) {
    const da = d[axis];
    if (Math.abs(da) > EPSILON) candidates.push(clamp(-a[axis] / da, 0, 1));
  }
  // Also consider minimizing distance to box centerline in 3D then clamp.
  const dd = vec3LenSq(d);
  if (dd > EPSILON) candidates.push(clamp(-dot(a, d) / dd, 0, 1));

  let best = null;
  const evalT = (t) => {
    const tt = clamp(t, 0, 1);
    const p = add(a, scale(d, tt));
    const q = clampToBoxLocal(p, half);
    const diff = sub(p, q);
    const d2 = vec3LenSq(diff);
    if (!best || d2 < best.d2 - 1e-12 || (Math.abs(d2 - best.d2) <= 1e-12 && tt < best.t)) {
      best = { t: tt, p, q, d2 };
    }
  };
  for (const t of candidates) evalT(t);
  // Small deterministic refinement around best (guards numeric edge cases).
  if (best && dd > EPSILON) {
    for (let step = 0.25; step > 1e-4; step *= 0.5) {
      evalT(best.t - step);
      evalT(best.t + step);
    }
  }
  // Inside case: if segment intersects box, best.d2 will be 0 for some t (captured by slab crossings).
  return best;
}

export function collideCapsuleBox(cap, box) {
  // Transform capsule segment into box local space.
  const R = mat3FromQuat(box.rotation ?? { x: 0, y: 0, z: 0, w: 1 });
  const seg = capsuleSegment(cap);
  const toLocal = (p) => {
    const rel = sub(p, box.center);
    return { x: dot(rel, { x: R.m00, y: R.m10, z: R.m20 }), y: dot(rel, { x: R.m01, y: R.m11, z: R.m21 }), z: dot(rel, { x: R.m02, y: R.m12, z: R.m22 }) };
  };
  const a = toLocal(seg.a);
  const b = toLocal(seg.b);
  // Degenerate segment => sphere-box.
  const segLenSq = vec3LenSq(sub(b, a));
  if (segLenSq <= EPSILON * EPSILON) {
    return collideSphereBox({ id: cap.id, center: seg.a, radius: cap.radius }, box);
  }
  const best = closestPtSegmentAabbLocal(a, b, box.half);
  if (!best) return noContact(cap.id, box.id);
  let nLocal;
  const dist = Math.sqrt(best.d2);
  const inside = best.d2 <= EPSILON * EPSILON;
  if (inside) {
    // pick nearest face from the segment point (inside box)
    const dx = box.half.x - Math.abs(best.p.x);
    const dy = box.half.y - Math.abs(best.p.y);
    const dz = box.half.z - Math.abs(best.p.z);
    if (dx <= dy && dx <= dz) nLocal = { x: best.p.x >= 0 ? 1 : -1, y: 0, z: 0 };
    else if (dy <= dz) nLocal = { x: 0, y: best.p.y >= 0 ? 1 : -1, z: 0 };
    else nLocal = { x: 0, y: 0, z: best.p.z >= 0 ? 1 : -1 };
  } else {
    nLocal = scale(sub(best.p, best.q), 1 / dist);
  }
  const penetration = cap.radius - (inside ? -Math.min(box.half.x - Math.abs(best.p.x), box.half.y - Math.abs(best.p.y), box.half.z - Math.abs(best.p.z)) : dist);
  if (penetration < -EPSILON) return noContact(cap.id, box.id);
  // normal A(cap) -> B(box) is -nLocal in world
  const nWorld = { x: R.m00 * nLocal.x + R.m01 * nLocal.y + R.m02 * nLocal.z,
                   y: R.m10 * nLocal.x + R.m11 * nLocal.y + R.m12 * nLocal.z,
                   z: R.m20 * nLocal.x + R.m21 * nLocal.y + R.m22 * nLocal.z };
  const posWorld = add(box.center, { x: R.m00 * best.q.x + R.m01 * best.q.y + R.m02 * best.q.z, y: R.m10 * best.q.x + R.m11 * best.q.y + R.m12 * best.q.z, z: R.m20 * best.q.x + R.m21 * best.q.y + R.m22 * best.q.z });
  return contact(cap.id, box.id, scale(nWorld, -1), [{ position: posWorld, penetration: Math.max(0, penetration), featureId: 'cb' }]);
}

export function collideCapsuleCapsule(a, b) {
  const sa = capsuleSegment(a);
  const sb = capsuleSegment(b);
  // Closest points between segments.
  const d1 = sub(sa.b, sa.a);
  const d2 = sub(sb.b, sb.a);
  const r = sub(sa.a, sb.a);
  const a1 = vec3LenSq(d1);
  const e = vec3LenSq(d2);
  const f = dot(d2, r);
  let sN, tN;
  const EPS = 1e-8;
  if (a1 <= EPS && e <= EPS) { sN = 0; tN = 0; }
  else if (a1 <= EPS) { sN = 0; tN = clamp(f / e, 0, 1); }
  else {
    const c = dot(d1, r);
    if (e <= EPS) { tN = 0; sN = clamp(-c / a1, 0, 1); }
    else {
      const bden = dot(d1, d2);
      const denom = a1 * e - bden * bden;
      sN = denom !== 0 ? clamp((bden * f - c * e) / denom, 0, 1) : 0;
      tN = (bden * sN + f) / e;
      if (tN < 0) { tN = 0; sN = clamp(-c / a1, 0, 1); }
      else if (tN > 1) { tN = 1; sN = clamp((bden - c) / a1, 0, 1); }
    }
  }
  const pA = add(sa.a, scale(d1, sN));
  const pB = add(sb.a, scale(d2, tN));
  return collideSphereSphere({ id: a.id, center: pA, radius: a.radius }, { id: b.id, center: pB, radius: b.radius });
}

function boxAxes(box) {
  const R = mat3FromQuat(box.rotation ?? { x: 0, y: 0, z: 0, w: 1 });
  return [
    { x: R.m00, y: R.m10, z: R.m20 },
    { x: R.m01, y: R.m11, z: R.m21 },
    { x: R.m02, y: R.m12, z: R.m22 },
  ];
}

function boxSupport(box, axes, dir) {
  // Support point in direction dir
  return add(box.center, add(add(
    scale(axes[0], dot(axes[0], dir) >= 0 ? box.half.x : -box.half.x),
    scale(axes[1], dot(axes[1], dir) >= 0 ? box.half.y : -box.half.y)),
    scale(axes[2], dot(axes[2], dir) >= 0 ? box.half.z : -box.half.z)));
}

function projectBox(box, axes, axis) {
  const c = dot(box.center, axis);
  const r = Math.abs(dot(axes[0], axis)) * box.half.x + Math.abs(dot(axes[1], axis)) * box.half.y + Math.abs(dot(axes[2], axis)) * box.half.z;
  return { min: c - r, max: c + r };
}

function overlapIntervals(a, b) { return Math.min(a.max, b.max) - Math.max(a.min, b.min); }

function clipPolygonAgainstPlane(points, planeNormal, planeD, featurePrefix) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const cur = points[i];
    const prev = points[(i + points.length - 1) % points.length];
    const dPrev = dot(planeNormal, prev.position) - planeD;
    const dCur = dot(planeNormal, cur.position) - planeD;
    const inPrev = dPrev <= EPSILON;
    const inCur = dCur <= EPSILON;
    if (inPrev && inCur) {
      out.push(cur);
    } else if (inPrev && !inCur) {
      const t = dPrev / (dPrev - dCur + 1e-30);
      out.push({ position: add(prev.position, scale(sub(cur.position, prev.position), clamp(t, 0, 1))), featureId: `${prev.featureId}|${cur.featureId}` });
    } else if (!inPrev && inCur) {
      const t = dPrev / (dPrev - dCur + 1e-30);
      out.push({ position: add(prev.position, scale(sub(cur.position, prev.position), clamp(t, 0, 1))), featureId: `${prev.featureId}|${cur.featureId}` });
      out.push(cur);
    }
  }
  return out;
}

export function collideBoxBox(a, b) {
  const axesA = boxAxes(a);
  const axesB = boxAxes(b);
  const d = sub(b.center, a.center);
  let minPen = Infinity;
  let bestAxis = null;
  let bestIsA = true;

  const testAxis = (axis, ownerIsA, isEdge = false) => {
    const lenSq = vec3LenSq(axis);
    if (lenSq <= 1e-8) return true; // parallel/degenerate, skip
    const ax = scale(axis, 1 / Math.sqrt(lenSq));
    const pa = projectBox(a, axesA, ax);
    const pb = projectBox(b, axesB, ax);
    const o = overlapIntervals(pa, pb);
    if (o < -EPSILON) return false;
    // orient axis from A to B
    let n = ax;
    if (dot(n, d) < 0) n = scale(n, -1);
    const edgeBias = isEdge ? 1e-4 : 0;
    if (o + edgeBias < minPen) { minPen = o; bestAxis = n; bestIsA = ownerIsA; }
    return true;
  };

  for (let i = 0; i < 3; i++) if (!testAxis(axesA[i], true, false)) return noContact(a.id, b.id);
  for (let i = 0; i < 3; i++) if (!testAxis(axesB[i], false, false)) return noContact(a.id, b.id);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      if (!testAxis(vec3Cross(axesA[i], axesB[j]), true, true)) return noContact(a.id, b.id);
    }
  }

  if (!bestAxis || !Number.isFinite(minPen)) return noContact(a.id, b.id);

  // Build reference/incident face contacts (face-face case preferred). For edge-edge, emit single point.
  // Determine which box owns the reference face.
  const n = bestAxis; // A -> B
  // Find reference face on A (most aligned with n) and incident on B (most anti-aligned with n)
  const findFace = (axes, half, dir) => {
    let best = -Infinity, idx = 0, sign = 1;
    for (let i = 0; i < 3; i++) {
      const v = dot(axes[i], dir);
      if (v > best) { best = v; idx = i; sign = 1; }
      if (-v > best) { best = -v; idx = i; sign = -1; }
    }
    return { idx, sign, axis: scale(axes[idx], sign), half: [half.x, half.y, half.z][idx] };
  };

  const refIsA = dot(n, d) >= 0 ? true : true; // n already points A->B
  // Choose reference as box A face most in direction n, incident as box B face most in direction -n
  const ref = findFace(axesA, a.half, n);
  const inc = findFace(axesB, b.half, scale(n, -1));

  // Incident face vertices (4)
  const incCenter = add(b.center, scale(inc.axis, inc.half));
  const incIdx1 = (inc.idx + 1) % 3;
  const incIdx2 = (inc.idx + 2) % 3;
  const incH1 = [b.half.x, b.half.y, b.half.z][incIdx1];
  const incH2 = [b.half.x, b.half.y, b.half.z][incIdx2];
  const incA1 = axesB[incIdx1];
  const incA2 = axesB[incIdx2];
  let poly = [
    { position: add(add(incCenter, scale(incA1, incH1)), scale(incA2, incH2)), featureId: 'i++' },
    { position: add(sub(incCenter, scale(incA1, incH1)), scale(incA2, incH2)), featureId: 'i-+' },
    { position: sub(sub(incCenter, scale(incA1, incH1)), scale(incA2, incH2)), featureId: 'i--' },
    { position: sub(add(incCenter, scale(incA1, incH1)), scale(incA2, incH2)), featureId: 'i+-' },
  ];

  // Reference face side planes
  const refCenterPlane = dot(add(a.center, scale(ref.axis, ref.half)), ref.axis);
  const refIdx1 = (ref.idx + 1) % 3;
  const refIdx2 = (ref.idx + 2) % 3;
  const refH1 = [a.half.x, a.half.y, a.half.z][refIdx1];
  const refH2 = [a.half.x, a.half.y, a.half.z][refIdx2];
  const refA1 = axesA[refIdx1];
  const refA2 = axesA[refIdx2];
  const refC = add(a.center, scale(ref.axis, ref.half));
  poly = clipPolygonAgainstPlane(poly, refA1, dot(refC, refA1) + refH1, 'c1+');
  poly = clipPolygonAgainstPlane(poly, scale(refA1, -1), -(dot(refC, refA1) - refH1), 'c1-');
  poly = clipPolygonAgainstPlane(poly, refA2, dot(refC, refA2) + refH2, 'c2+');
  poly = clipPolygonAgainstPlane(poly, scale(refA2, -1), -(dot(refC, refA2) - refH2), 'c2-');

  const points = [];
  for (const p of poly) {
    const sep = dot(ref.axis, p.position) - refCenterPlane;
    if (sep <= EPSILON) {
      points.push({ position: p.position, penetration: -sep, featureId: `bb:${ref.idx}${ref.sign > 0 ? '+' : '-'}:${p.featureId}` });
    }
  }
  if (points.length === 0) {
    // Fallback: use support points (edge-edge or degenerate face clip)
    const pa = boxSupport(a, axesA, n);
    const pb = boxSupport(b, axesB, scale(n, -1));
    const pos = scale(add(pa, pb), 0.5);
    return contact(a.id, b.id, n, [{ position: pos, penetration: Math.max(0, minPen), featureId: 'bb:fallback' }]);
  }
  points.sort((p, q) => (q.penetration - p.penetration) || (p.featureId < q.featureId ? -1 : p.featureId > q.featureId ? 1 : 0));
  return contact(a.id, b.id, n, points.slice(0, 4));
}
