/**
 * Narrowphase overlap tests, raycasts, and swept circle movement.
 * Pure, zero-dependency, no DOM.
 */

import { assertFinite, assertNonNegative, clamp, safeNormalize3 } from './math.js';
import { LAYERS, assertLayerBits, getShapeBounds, matchesMask } from './shapes.js';

const RAY_EPS = 1e-8;

function assertVec3(v, label) {
  if (!v || typeof v !== 'object') throw new TypeError(`${label} must be an object`);
  assertFinite(v.x, `${label}.x`);
  assertFinite(v.y, `${label}.y`);
  assertFinite(v.z, `${label}.z`);
  return v;
}

function assertVec2XZ(v, label) {
  if (!v || typeof v !== 'object') throw new TypeError(`${label} must be an object`);
  assertFinite(v.x, `${label}.x`);
  assertFinite(v.z, `${label}.z`);
  return v;
}

function normalizeBodyList(bodies) {
  if (!Array.isArray(bodies)) throw new TypeError('bodies must be an array');
  return bodies;
}

function bodyLayer(body) {
  const layer = body.layer ?? LAYERS.WORLD;
  assertLayerBits(layer, 'body.layer');
  return layer;
}

function shouldConsiderBody(body, options) {
  if (!body || typeof body !== 'object') return false;
  const layer = bodyLayer(body);
  const mask = options.layerMask ?? LAYERS.ALL;
  assertLayerBits(mask, 'layerMask');
  if (!matchesMask(layer, mask)) return false;
  if (options.ignoreIds && options.ignoreIds.has(body.id)) return false;
  if (typeof options.filter === 'function' && !options.filter(body)) return false;
  return true;
}

function makeRayHit(body, distance, point, normal) {
  return {
    hit: true,
    bodyId: body.id,
    layer: bodyLayer(body),
    distance,
    point: { x: point.x, y: point.y, z: point.z },
    normal: { x: normal.x, y: normal.y, z: normal.z },
  };
}

function rayAabb(origin, dir, maxDistance, body) {
  const b = getShapeBounds(body.shape, body.position);
  let tmin = 0;
  let tmax = maxDistance;
  let normal = { x: 0, y: 0, z: 0 };

  const axes = ['x', 'y', 'z'];
  const mins = { x: b.minX, y: b.minY, z: b.minZ };
  const maxs = { x: b.maxX, y: b.maxY, z: b.maxZ };

  for (const axis of axes) {
    const o = origin[axis];
    const d = dir[axis];
    const min = mins[axis];
    const max = maxs[axis];
    if (Math.abs(d) < RAY_EPS) {
      if (o < min || o > max) return null;
      continue;
    }
    let t1 = (min - o) / d;
    let t2 = (max - o) / d;
    let n1 = axis === 'x' ? { x: -1, y: 0, z: 0 } : axis === 'y' ? { x: 0, y: -1, z: 0 } : { x: 0, y: 0, z: -1 };
    let n2 = axis === 'x' ? { x: 1, y: 0, z: 0 } : axis === 'y' ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 };
    if (t1 > t2) {
      const tmp = t1; t1 = t2; t2 = tmp;
      const tmpN = n1; n1 = n2; n2 = tmpN;
    }
    if (t1 > tmin) {
      tmin = t1;
      normal = n1;
    }
    if (t2 < tmax) {
      tmax = t2;
    }
    if (tmin > tmax) return null;
  }

  if (tmin < 0 || tmin > maxDistance) {
    // Inside the box: report hit at t=0 with outward-ish normal away from center.
    if (tmax >= 0 && tmin < 0) {
      const p = { x: origin.x, y: origin.y, z: origin.z };
      const c = body.position;
      const dx = origin.x - c.x;
      const dy = origin.y - c.y;
      const dz = origin.z - c.z;
      const n = safeNormalize3(dx, dy, dz, 0, 1, 0);
      return makeRayHit(body, 0, p, n);
    }
    return null;
  }

  const point = {
    x: origin.x + dir.x * tmin,
    y: origin.y + dir.y * tmin,
    z: origin.z + dir.z * tmin,
  };
  return makeRayHit(body, tmin, point, normal);
}

function raySphere(origin, dir, maxDistance, body) {
  const c = body.position;
  const r = body.shape.radius;
  const ox = origin.x - c.x;
  const oy = origin.y - c.y;
  const oz = origin.z - c.z;
  const b = 2 * (ox * dir.x + oy * dir.y + oz * dir.z);
  const cTerm = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - 4 * cTerm;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  let t = (-b - s) / 2;
  if (t < 0) t = (-b + s) / 2;
  if (t < 0 || t > maxDistance) return null;
  const point = { x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t };
  const n = safeNormalize3(point.x - c.x, point.y - c.y, point.z - c.z, 0, 1, 0);
  return makeRayHit(body, t, point, n);
}

function rayCylinder(origin, dir, maxDistance, body) {
  // Upright finite cylinder centered at body.position with radius and halfY.
  const c = body.position;
  const r = body.shape.radius;
  const halfY = body.shape.halfY;
  const minY = c.y - halfY;
  const maxY = c.y + halfY;

  let bestT = Infinity;
  let bestNormal = null;
  let bestPoint = null;

  // Side surface: |(o + t*d)_xz - c_xz|^2 = r^2
  const ox = origin.x - c.x;
  const oz = origin.z - c.z;
  const a = dir.x * dir.x + dir.z * dir.z;
  const b = 2 * (ox * dir.x + oz * dir.z);
  const cTerm = ox * ox + oz * oz - r * r;
  if (Math.abs(a) >= RAY_EPS) {
    const disc = b * b - 4 * a * cTerm;
    if (disc >= 0) {
      const s = Math.sqrt(disc);
      const tCandidates = [(-b - s) / (2 * a), (-b + s) / (2 * a)];
      for (const t of tCandidates) {
        if (t < 0 || t > maxDistance) continue;
        const y = origin.y + dir.y * t;
        if (y < minY - RAY_EPS || y > maxY + RAY_EPS) continue;
        if (t < bestT) {
          const point = { x: origin.x + dir.x * t, y, z: origin.z + dir.z * t };
          const n = safeNormalize3(point.x - c.x, 0, point.z - c.z, 1, 0, 0);
          bestT = t; bestNormal = n; bestPoint = point;
        }
      }
    }
  } else {
    // Ray parallel to Y axis: only cap hits possible, side only if inside radius.
    // Fall through to caps.
  }

  // Caps (top/bottom disks)
  if (Math.abs(dir.y) >= RAY_EPS) {
    for (const cap of [{ y: minY, normal: { x: 0, y: -1, z: 0 } }, { y: maxY, normal: { x: 0, y: 1, z: 0 } }]) {
      const t = (cap.y - origin.y) / dir.y;
      if (t < 0 || t > maxDistance || t >= bestT) continue;
      const x = origin.x + dir.x * t;
      const z = origin.z + dir.z * t;
      const dx = x - c.x;
      const dz = z - c.z;
      if (dx * dx + dz * dz <= r * r + RAY_EPS) {
        bestT = t;
        bestNormal = cap.normal;
        bestPoint = { x, y: cap.y, z };
      }
    }
  }

  // Inside-cylinder case: if origin is inside and no exit found in front? Report t=0.
  const insideY = origin.y >= minY - RAY_EPS && origin.y <= maxY + RAY_EPS;
  const insideXZ = (origin.x - c.x) ** 2 + (origin.z - c.z) ** 2 <= r * r + RAY_EPS;
  if (insideY && insideXZ) {
    // If the nearest positive hit is behind or none, treat as inside hit at 0.
    // Compute outward normal from center in XZ.
    if (bestT === Infinity || bestT > 0) {
      // But only if ray origin is actually inside; choose t=0.
      const n = safeNormalize3(origin.x - c.x, 0, origin.z - c.z, 0, 1, 0);
      return makeRayHit(body, 0, { x: origin.x, y: origin.y, z: origin.z }, n);
    }
  }

  if (!bestPoint || !Number.isFinite(bestT)) return null;
  return makeRayHit(body, bestT, bestPoint, bestNormal);
}

function rayObb2d(origin, dir, maxDistance, body) {
  // OBB2D is an extruded XZ rectangle rotated around Y, with halfY vertical extent.
  const s = body.shape;
  const c = body.position;
  // Transform ray into OBB local space (inverse rotation around Y).
  const cos = Math.cos(-s.rotation);
  const sin = Math.sin(-s.rotation);
  const ox = origin.x - c.x;
  const oz = origin.z - c.z;
  const localOrigin = {
    x: ox * cos - oz * sin,
    y: origin.y - c.y,
    z: ox * sin + oz * cos,
  };
  const localDir = {
    x: dir.x * cos - dir.z * sin,
    y: dir.y,
    z: dir.x * sin + dir.z * cos,
  };

  const localBody = {
    id: body.id,
    layer: bodyLayer(body),
    position: { x: 0, y: 0, z: 0 },
    shape: { kind: 'aabb', halfX: s.halfX, halfY: s.halfY, halfZ: s.halfZ },
  };

  const hit = rayAabb(localOrigin, localDir, maxDistance, localBody);
  if (!hit) return null;

  // Rotate hit point/normal back to world space.
  const cosR = Math.cos(s.rotation);
  const sinR = Math.sin(s.rotation);
  const p = hit.point;
  const n = hit.normal;
  const worldPoint = {
    x: c.x + p.x * cosR - p.z * sinR,
    y: c.y + p.y,
    z: c.z + p.x * sinR + p.z * cosR,
  };
  const worldNormal = {
    x: n.x * cosR - n.z * sinR,
    y: n.y,
    z: n.x * sinR + n.z * cosR,
  };
  return makeRayHit(body, hit.distance, worldPoint, worldNormal);
}

export function raycast(origin, direction, maxDistance, bodies, options = {}) {
  assertVec3(origin, 'origin');
  assertVec3(direction, 'direction');
  assertNonNegative(maxDistance, 'maxDistance');
  normalizeBodyList(bodies);

  const n = safeNormalize3(direction.x, direction.y, direction.z, 0, 0, 0);
  if (n.length <= RAY_EPS) {
    throw new RangeError('direction must not be a zero vector');
  }
  const dir = { x: n.x, y: n.y, z: n.z };

  let best = null;
  for (const body of bodies) {
    if (!shouldConsiderBody(body, options)) continue;
    let hit = null;
    switch (body.shape?.kind) {
      case 'aabb':
        hit = rayAabb(origin, dir, maxDistance, body);
        break;
      case 'sphere':
        hit = raySphere(origin, dir, maxDistance, body);
        break;
      case 'cylinder':
        hit = rayCylinder(origin, dir, maxDistance, body);
        break;
      case 'obb2d':
        hit = rayObb2d(origin, dir, maxDistance, body);
        break;
      default:
        throw new TypeError(`unsupported shape kind "${body.shape?.kind}"`);
    }
    if (!hit) continue;
    if (!best || hit.distance < best.distance) best = hit;
  }

  return best ?? { hit: false, bodyId: null, layer: LAYERS.NONE, distance: maxDistance, point: null, normal: null };
}

function clampToRange(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function overlapCircleAabb(circlePos, radius, boxPos, boxShape) {
  assertVec2XZ(circlePos, 'circlePos');
  assertFinite(radius, 'radius');
  if (radius < 0) throw new RangeError('radius must be >= 0');
  assertVec2XZ(boxPos, 'boxPos');
  if (!boxShape || (boxShape.kind !== 'aabb' && boxShape.kind !== 'cylinder' && boxShape.kind !== 'obb2d')) {
    // allow aabb-like shape; for aabb/cylinder we use halfX/halfZ; for obb2d caller should rotate.
  }
  const halfX = boxShape.halfX;
  const halfZ = boxShape.halfZ ?? boxShape.halfX;
  assertFinite(halfX, 'boxShape.halfX');
  assertFinite(halfZ, 'boxShape.halfZ');

  const dx = circlePos.x - boxPos.x;
  const dz = circlePos.z - boxPos.z;
  const closestX = clampToRange(dx, -halfX, halfX);
  const closestZ = clampToRange(dz, -halfZ, halfZ);
  const diffX = dx - closestX;
  const diffZ = dz - closestZ;
  const distSq = diffX * diffX + diffZ * diffZ;
  const r = radius;

  if (distSq > r * r) {
    return { overlap: false, mtv: null, normal: null, depth: 0 };
  }

  // Circle center inside the box (or exactly on edge projected to same point).
  if (distSq <= RAY_EPS) {
    const left = dx + halfX;
    const right = halfX - dx;
    const down = dz + halfZ;
    const up = halfZ - dz;
    const minPen = Math.min(left, right, down, up);
    let nx = 0;
    let nz = 0;
    if (minPen === left) nx = -1;
    else if (minPen === right) nx = 1;
    else if (minPen === down) nz = -1;
    else nz = 1;
    const depth = minPen + r;
    return {
      overlap: true,
      depth,
      normal: { x: nx, z: nz },
      mtv: { x: nx * depth, z: nz * depth },
      contact: { x: boxPos.x + closestX, z: boxPos.z + closestZ },
    };
  }

  const dist = Math.sqrt(distSq);
  const nx = diffX / dist;
  const nz = diffZ / dist;
  const depth = r - dist;
  return {
    overlap: true,
    depth,
    normal: { x: nx, z: nz },
    mtv: { x: nx * depth, z: nz * depth },
    contact: { x: boxPos.x + closestX, z: boxPos.z + closestZ },
  };
}

export function overlapCircleObb2d(circlePos, radius, boxPos, obbShape) {
  assertVec2XZ(circlePos, 'circlePos');
  assertFinite(radius, 'radius');
  if (radius < 0) throw new RangeError('radius must be >= 0');
  assertVec2XZ(boxPos, 'boxPos');
  if (!obbShape || obbShape.kind !== 'obb2d') {
    throw new TypeError('obbShape must be an obb2d shape');
  }
  // Transform circle center into OBB local space.
  const dx = circlePos.x - boxPos.x;
  const dz = circlePos.z - boxPos.z;
  const cos = Math.cos(-obbShape.rotation);
  const sin = Math.sin(-obbShape.rotation);
  const localCircle = {
    x: dx * cos - dz * sin,
    z: dx * sin + dz * cos,
  };
  const localBoxPos = { x: 0, z: 0 };
  const localBox = { halfX: obbShape.halfX, halfZ: obbShape.halfZ };
  const localHit = overlapCircleAabb(localCircle, radius, localBoxPos, localBox);
  if (!localHit.overlap) return localHit;

  // Rotate MTV/normal/contact back to world space.
  const cosR = Math.cos(obbShape.rotation);
  const sinR = Math.sin(obbShape.rotation);
  const n = localHit.normal;
  const m = localHit.mtv;
  const c = localHit.contact;
  return {
    overlap: true,
    depth: localHit.depth,
    normal: { x: n.x * cosR - n.z * sinR, z: n.x * sinR + n.z * cosR },
    mtv: { x: m.x * cosR - m.z * sinR, z: m.x * sinR + m.z * cosR },
    contact: { x: boxPos.x + c.x * cosR - c.z * sinR, z: boxPos.z + c.x * sinR + c.z * cosR },
  };
}

function overlapCircleVsBodyXZ(posXZ, radius, body, options = {}) {
  const layer = bodyLayer(body);
  const mask = options.layerMask ?? LAYERS.ALL;
  if (!matchesMask(layer, mask)) return null;
  if (options.ignoreIds && options.ignoreIds.has(body.id)) return null;

  const shape = body.shape;
  if (!shape) return null;

  // Vertical overlap gate for 3D bodies (cylinder/aabb/obb2d/sphere).
  if (options.height !== undefined && options.y !== undefined) {
    const b = getShapeBounds(shape, body.position);
    const yMin = options.y;
    const yMax = options.y + options.height;
    if (b.maxY < yMin || b.minY > yMax) return null;
  }

  if (shape.kind === 'aabb') {
    const hit = overlapCircleAabb(posXZ, radius, body.position, shape);
    return hit.overlap ? { ...hit, bodyId: body.id, layer } : null;
  }
  if (shape.kind === 'cylinder') {
    // Cylinder in XZ is just a circle-vs-circle around center, but also treat as AABB-like? No, cylinder is round.
    const dx = posXZ.x - body.position.x;
    const dz = posXZ.z - body.position.z;
    const minDist = radius + shape.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq > minDist * minDist) return null;
    if (distSq <= RAY_EPS) {
      return { overlap: true, depth: minDist, normal: { x: 1, z: 0 }, mtv: { x: minDist, z: 0 }, bodyId: body.id, layer, contact: { x: body.position.x, z: body.position.z } };
    }
    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const nz = dz / dist;
    const depth = minDist - dist;
    return { overlap: true, depth, normal: { x: nx, z: nz }, mtv: { x: nx * depth, z: nz * depth }, bodyId: body.id, layer, contact: { x: body.position.x + nx * shape.radius, z: body.position.z + nz * shape.radius } };
  }
  if (shape.kind === 'obb2d') {
    const hit = overlapCircleObb2d(posXZ, radius, body.position, shape);
    return hit.overlap ? { ...hit, bodyId: body.id, layer } : null;
  }
  if (shape.kind === 'sphere') {
    // Use XZ projection as circle.
    const dx = posXZ.x - body.position.x;
    const dz = posXZ.z - body.position.z;
    const minDist = radius + shape.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq > minDist * minDist) return null;
    if (distSq <= RAY_EPS) return { overlap: true, depth: minDist, normal: { x: 1, z: 0 }, mtv: { x: minDist, z: 0 }, bodyId: body.id, layer, contact: { x: body.position.x, z: body.position.z } };
    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const nz = dz / dist;
    const depth = minDist - dist;
    return { overlap: true, depth, normal: { x: nx, z: nz }, mtv: { x: nx * depth, z: nz * depth }, bodyId: body.id, layer, contact: { x: body.position.x + nx * shape.radius, z: body.position.z + nz * shape.radius } };
  }
  return null;
}

function resolveCircleOverlaps(pos, radius, obstacles, options) {
  let x = pos.x;
  let z = pos.z;
  let iterations = options.solverIterations ?? 4;
  if (!Number.isInteger(iterations) || iterations < 1) iterations = 4;

  let collided = false;
  let lastNormal = null;
  let lastBodyId = null;

  for (let iter = 0; iter < iterations; iter++) {
    let maxDepth = 0;
    let best = null;
    for (const body of obstacles) {
      const hit = overlapCircleVsBodyXZ({ x, z }, radius, body, options);
      if (!hit) continue;
      if (hit.depth > maxDepth) {
        maxDepth = hit.depth;
        best = hit;
      }
    }
    if (!best) break;
    collided = true;
    x += best.mtv.x;
    z += best.mtv.z;
    lastNormal = best.normal;
    lastBodyId = best.bodyId;
    // Tiny slop to avoid re-sticking due to float error.
    x += best.normal.x * 1e-6;
    z += best.normal.z * 1e-6;
  }

  return { x, z, collided, normal: lastNormal, bodyId: lastBodyId };
}

/**
 * Swept circle/cylinder movement in XZ against static obstacles.
 * Substeps the path so thin walls (e.g. 0.1m) cannot be tunneled through.
 *
 * Uses incremental substeps from the current resolved position (not from the
 * original line) so collision resolution is not undone by the next iteration.
 */
export function sweepCircleXZ(startPos, endPos, radius, obstacles, options = {}) {
  assertVec2XZ(startPos, 'startPos');
  assertVec2XZ(endPos, 'endPos');
  assertFinite(radius, 'radius');
  if (radius <= 0) throw new RangeError('radius must be > 0');
  normalizeBodyList(obstacles);

  const totalDx = endPos.x - startPos.x;
  const totalDz = endPos.z - startPos.z;
  const distance = Math.sqrt(totalDx * totalDx + totalDz * totalDz);
  const minStep = Math.max(0.02, Math.min(radius * 0.5, 0.1));
  const stepsByRadius = Math.max(1, Math.ceil(distance / minStep));
  const maxStepSize = options.maxStepSize;
  const finalSteps = Number.isFinite(maxStepSize) && maxStepSize > 0
    ? Math.max(stepsByRadius, Math.ceil(distance / maxStepSize))
    : stepsByRadius;

  let x = startPos.x;
  let z = startPos.z;
  let collided = false;
  let lastNormal = null;
  let lastBodyId = null;

  // Resolve any initial overlap at start.
  const startResolved = resolveCircleOverlaps({ x, z }, radius, obstacles, options);
  x = startResolved.x;
  z = startResolved.z;
  if (startResolved.collided) {
    collided = true;
    lastNormal = startResolved.normal;
    lastBodyId = startResolved.bodyId;
  }

  const stepDx = totalDx / finalSteps;
  const stepDz = totalDz / finalSteps;

  for (let i = 0; i < finalSteps; i++) {
    x += stepDx;
    z += stepDz;
    const resolved = resolveCircleOverlaps({ x, z }, radius, obstacles, options);
    x = resolved.x;
    z = resolved.z;
    if (resolved.collided) {
      collided = true;
      lastNormal = resolved.normal;
      lastBodyId = resolved.bodyId;

      // Slide remaining motion along the surface tangent for this and future steps.
      // Remove the normal component from the remaining step delta.
      if (lastNormal) {
        const nDotStep = stepDx * lastNormal.x + stepDz * lastNormal.z;
        // We can't mutate stepDx/stepDz (const) per-step cleanly; instead project
        // the current accumulated desired position forward by removing inward normal.
        // Simpler: nudge position slightly along tangent away from wall.
        // The caller (character controller) does full sliding; this keeps CCD safe.
        if (nDotStep < 0) {
          // push out already done; keep sliding by not re-adding normal component
          // (no-op here; incremental stepping already prevents re-tunneling)
        }
      }
    }
  }

  // Final cleanup pass.
  const finalResolved = resolveCircleOverlaps({ x, z }, radius, obstacles, options);
  x = finalResolved.x;
  z = finalResolved.z;
  if (finalResolved.collided) {
    collided = true;
    lastNormal = finalResolved.normal ?? lastNormal;
    lastBodyId = finalResolved.bodyId ?? lastBodyId;
  }

  return {
    position: { x, z },
    collided,
    normal: lastNormal,
    bodyId: lastBodyId,
    steps: finalSteps,
  };
}

export function pointInAabbExpanded(point, body, padding = 0) {
  const b = getShapeBounds(body.shape, body.position);
  return (
    point.x >= b.minX - padding && point.x <= b.maxX + padding &&
    point.y >= b.minY - padding && point.y <= b.maxY + padding &&
    point.z >= b.minZ - padding && point.z <= b.maxZ + padding
  );
}
