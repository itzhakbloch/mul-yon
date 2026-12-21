// Sweeping curved avenue bend + straight continuation segment at the far +Z
// street end. Both visual geometry AND pure walkable/drivable path helpers live
// here so players and cars sweep seamlessly around the corner and continue past it.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { addInstancedMesh, hash01, mutedRgb } from "./brooklyn-common.js";

export const AVENUE_ROAD_HALF = 4.4;
export const AVENUE_WALK_HALF = 5.95;
export const AVENUE_DRIVE_HALF = 3.9;
const BEND_RADIUS = 22;
const BEND_ANGLE = (75 * Math.PI) / 180;
const CONTINUATION_LENGTH = 36;
const BEND_SEGMENTS = 44;

function sampleAvenuePoints(street) {
  const streetEndZ = street.centerZ + street.length * 0.5;
  const startZ = streetEndZ - 1.5;
  const arcCenterX = -BEND_RADIUS;
  const pts = [];
  for (let i = 0; i <= 10; i += 1) {
    const angle = (i / 10) * BEND_ANGLE;
    pts.push([
      arcCenterX + Math.cos(angle) * BEND_RADIUS,
      startZ + Math.sin(angle) * BEND_RADIUS
    ]);
  }
  // Straight continuation past the bend along the exit tangent.
  const endX = arcCenterX + Math.cos(BEND_ANGLE) * BEND_RADIUS;
  const endZ = startZ + Math.sin(BEND_ANGLE) * BEND_RADIUS;
  const dirX = -Math.sin(BEND_ANGLE);
  const dirZ = Math.cos(BEND_ANGLE);
  for (let i = 1; i <= 6; i += 1) {
    const d = (i / 6) * CONTINUATION_LENGTH;
    pts.push([endX + dirX * d, endZ + dirZ * d]);
  }
  return { startZ, points: pts };
}

/**
 * Pure Node-runnable polyline descriptor along the curved bend + continuation.
 */
export function createAvenuePathSpec(street) {
  if (!street || typeof street.centerZ !== "number" || typeof street.length !== "number") return null;
  const { startZ, points } = sampleAvenuePoints(street);
  const segments = [];
  let totalLength = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz || 1;
    const len = Math.sqrt(lenSq);
    segments.push({ ax, az, bx, bz, dx, dz, lenSq, len, tx: dx / len, tz: dz / len, s0: totalLength });
    totalLength += len;
  }
  return {
    startZ,
    segments,
    totalLength,
    roadHalfWidth: AVENUE_ROAD_HALF,
    walkHalfWidth: AVENUE_WALK_HALF,
    driveHalfWidth: AVENUE_DRIVE_HALF
  };
}

/**
 * Project (x, z) onto the curved avenue + continuation path. Writes into `out`
 * when provided (zero per-frame allocation).
 */
export function evaluateAvenuePath(x, z, pathSpec, { halfWidth = AVENUE_WALK_HALF, out = null } = {}) {
  const result = out || {};
  if (!pathSpec || !pathSpec.segments.length) {
    result.inside = false;
    result.lateralDist = Infinity;
    result.alongDist = 0;
    result.surfaceY = 0.02;
    result.clampedX = x;
    result.clampedZ = z;
    return result;
  }
  const segs = pathSpec.segments;
  let bestDistSq = Infinity;
  let bestSeg = segs[0];
  let bestT = 0;
  let bestCx = segs[0].ax;
  let bestCz = segs[0].az;

  for (let i = 0; i < segs.length; i += 1) {
    const s = segs[i];
    let t = ((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const cx = s.ax + s.dx * t;
    const cz = s.az + s.dz * t;
    const dSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestSeg = s;
      bestT = t;
      bestCx = cx;
      bestCz = cz;
    }
  }

  const lateralDist = Math.sqrt(bestDistSq);
  const alongDist = bestSeg.s0 + bestSeg.len * bestT;
  const inside = lateralDist <= halfWidth && alongDist <= pathSpec.totalLength;
  const safeFactor = lateralDist > halfWidth && lateralDist > 1e-6 ? halfWidth / lateralDist : 1;
  result.inside = inside;
  result.lateralDist = lateralDist;
  result.alongDist = alongDist;
  result.surfaceY = lateralDist > pathSpec.roadHalfWidth ? 0.18 : 0.035;
  result.clampedX = bestCx + (x - bestCx) * safeFactor;
  result.clampedZ = bestCz + (z - bestCz) * safeFactor;
  return result;
}

function createRibbonGeometry(THREE, curve, { segments = BEND_SEGMENTS, offset = 0, halfWidth = 1, y = 0.03 } = {}) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const point = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    curve.getPointAt(t, point);
    curve.getTangentAt(t, tangent);
    const len = Math.hypot(tangent.x, tangent.z) || 1;
    const nx = -tangent.z / len;
    const nz = tangent.x / len;
    const cx = point.x + nx * offset;
    const cz = point.z + nz * offset;
    positions.push(cx + nx * halfWidth, y, cz + nz * halfWidth);
    positions.push(cx - nx * halfWidth, y, cz - nz * halfWidth);
    uvs.push(0, t * 8, 1, t * 8);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Build the curved avenue extension off the +Z street end.
 * Returns { curve, length, buildingCount, lampCount } for diagnostics.
 */
export function buildAvenueBend({ THREE, parent, street, unitBoxGeo, disposables }) {
  const { points } = sampleAvenuePoints(street);
  const controlPoints = points.map(([px, pz]) => new THREE.Vector3(px, 0, pz));
  const curve = new THREE.CatmullRomCurve3(controlPoints, false, "catmullrom", 0.4);
  const length = curve.getLength();
  const pathSpec = createAvenuePathSpec(street);

  const asphaltMat = new THREE.MeshStandardMaterial({
    color: mutedRgb(street.asphalt, 0x25282a, { saturation: 0.5, value: 1 }),
    roughness: 0.96,
    metalness: 0.02
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: mutedRgb(street.curb, 0xb0a68f, { saturation: 0.4, value: 0.95 }),
    roughness: 0.85,
    metalness: 0.02
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: mutedRgb(street.sidewalk, 0x8a8378, { saturation: 0.42, value: 0.94 }),
    roughness: 0.92,
    metalness: 0.01
  });
  const laneMat = new THREE.MeshStandardMaterial({
    color: mutedRgb(street.laneMarking, 0xc9b06a, { saturation: 0.55, value: 0.96 }),
    roughness: 0.7,
    emissive: 0x1a1608,
    emissiveIntensity: 0.2
  });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.5, metalness: 0.6 });
  const lampGlowMat = new THREE.MeshStandardMaterial({ color: 0xffe6b0, emissive: 0xffcf80, emissiveIntensity: 0.65, roughness: 0.3 });
  const facadePalette = [0x8a5c48, 0x7a6a56, 0x6c5a50, 0x8a7258];
  const facadeMats = facadePalette.map(color => new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0.02 }));
  const facadeWindowMat = new THREE.MeshStandardMaterial({ color: 0x1b242c, roughness: 0.25, metalness: 0.35, envMapIntensity: 0.7 });
  disposables.push(asphaltMat, curbMat, sidewalkMat, laneMat, lampMat, lampGlowMat, facadeWindowMat, ...facadeMats);

  const layers = [
    { offset: 0, halfWidth: AVENUE_ROAD_HALF, y: 0.035, material: asphaltMat },
    { offset: AVENUE_ROAD_HALF + 0.1, halfWidth: 0.16, y: 0.15, material: curbMat },
    { offset: -(AVENUE_ROAD_HALF + 0.1), halfWidth: 0.16, y: 0.15, material: curbMat },
    { offset: AVENUE_ROAD_HALF + 0.9, halfWidth: 0.66, y: 0.175, material: sidewalkMat },
    { offset: -(AVENUE_ROAD_HALF + 0.9), halfWidth: 0.66, y: 0.175, material: sidewalkMat },
    { offset: 0.18, halfWidth: 0.05, y: 0.05, material: laneMat },
    { offset: -0.18, halfWidth: 0.05, y: 0.05, material: laneMat }
  ];
  for (const layer of layers) {
    const geometry = createRibbonGeometry(THREE, curve, {
      offset: layer.offset,
      halfWidth: layer.halfWidth,
      y: layer.y
    });
    disposables.push(geometry);
    const mesh = new THREE.Mesh(geometry, layer.material);
    mesh.name = "avenue-bend-ribbon";
    mesh.receiveShadow = true;
    parent.add(mesh);
  }

  // Streetlamps follow the outer curb of the bend.
  const poles = [];
  const arms = [];
  const globes = [];
  const point = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  for (const t of [0.12, 0.28, 0.44, 0.62, 0.8, 0.95]) {
    curve.getPointAt(t, point);
    curve.getTangentAt(t, tangent);
    const len = Math.hypot(tangent.x, tangent.z) || 1;
    const nx = -tangent.z / len;
    const nz = tangent.x / len;
    const side = 1;
    const lx = point.x + nx * (AVENUE_ROAD_HALF + 0.9) * side;
    const lz = point.z + nz * (AVENUE_ROAD_HALF + 0.9) * side;
    poles.push({ p: [lx, 2.42, lz] });
    arms.push({ p: [lx - nx * 0.55, 4.72, lz - nz * 0.55] });
    globes.push({ p: [lx - nx * 0.95, 4.6, lz - nz * 0.95] });
  }
  addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.07, 0.09, 4.8, 8), lampMat, poles, { castShadow: true });
  addInstancedMesh(THREE, parent, unitBoxGeo, lampMat, arms);
  addInstancedMesh(THREE, parent, new THREE.SphereGeometry(0.18, 10, 8), lampGlowMat, globes);

  // Low-rise blocks framing the bend and continuation on both sides.
  const frameBodies = [];
  const frameWindows = [];
  let buildingCount = 0;
  for (const t of [0.16, 0.34, 0.52, 0.72, 0.92]) {
    curve.getPointAt(t, point);
    curve.getTangentAt(t, tangent);
    const len = Math.hypot(tangent.x, tangent.z) || 1;
    const nx = -tangent.z / len;
    const nz = tangent.x / len;
    for (const side of [-1, 1]) {
      const width = 7 + hash01(1301, buildingCount, side) * 5;
      const height = 8 + hash01(1307, buildingCount, side) * 8;
      const depth = 6 + hash01(1311, buildingCount, side) * 4;
      const dist = AVENUE_ROAD_HALF + 4.6 + depth * 0.5;
      const bx = point.x + nx * dist * side;
      const bz = point.z + nz * dist * side;
      const yaw = Math.atan2(tangent.x, tangent.z);
      const matIndex = buildingCount % facadeMats.length;
      frameBodies.push({
        p: [bx, height * 0.5 - 0.3, bz],
        r: [0, yaw, 0],
        s: [width, height, depth],
        color: new THREE.Color(facadePalette[matIndex])
      });
      const rows = Math.max(2, Math.floor(height / 3.2));
      for (let row = 1; row < rows; row += 1) {
        for (let col = -1; col <= 1; col += 1) {
          const wx = bx - Math.sin(yaw) * col * width * 0.28 - Math.cos(yaw) * (depth * 0.5 + 0.03) * side;
          const wz = bz - Math.cos(yaw) * col * width * 0.28 + Math.sin(yaw) * (depth * 0.5 + 0.03) * side;
          frameWindows.push({ p: [wx, row * 3.0, wz], r: [0, yaw, 0], s: [0.9, 1.25, 0.06] });
        }
      }
      buildingCount += 1;
    }
  }
  const frameBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.02 });
  addInstancedMesh(THREE, parent, unitBoxGeo, frameBodyMat, frameBodies, { castShadow: true, receiveShadow: true });
  addInstancedMesh(THREE, parent, unitBoxGeo, facadeWindowMat, frameWindows);
  disposables.push(frameBodyMat);

  return { curve, pathSpec, length, buildingCount, lampCount: poles.length };
}
