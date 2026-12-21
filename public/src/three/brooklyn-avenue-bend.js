// Sweeping curved avenue bend at the far street end. Purely visual: it extends
// the road beyond the playable block's doorway zone with curved asphalt, double
// yellow markings, curbs, sidewalks, streetlamps, and framing low-rise blocks,
// so the avenue visibly curves away around the corner instead of ending at a
// flat wall. No colliders and no changes to the straight block's coordinates.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { addInstancedMesh, hash01, mutedRgb } from "./brooklyn-common.js";

const ROAD_HALF = 4.4;
const BEND_RADIUS = 22;
const BEND_ANGLE = (75 * Math.PI) / 180;
const BEND_SEGMENTS = 30;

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
  const streetEndZ = street.centerZ + street.length * 0.5;
  const startZ = streetEndZ - 1.5;
  const arcCenterX = -BEND_RADIUS;

  // Sample a true circular sweep, then feed it through CatmullRomCurve3.
  const controlPoints = [];
  for (let i = 0; i <= 8; i += 1) {
    const angle = (i / 8) * BEND_ANGLE;
    controlPoints.push(new THREE.Vector3(
      arcCenterX + Math.cos(angle) * BEND_RADIUS,
      0,
      startZ + Math.sin(angle) * BEND_RADIUS
    ));
  }
  const curve = new THREE.CatmullRomCurve3(controlPoints, false, "catmullrom", 0.4);
  const length = curve.getLength();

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
    { offset: 0, halfWidth: ROAD_HALF, y: 0.035, material: asphaltMat },
    { offset: ROAD_HALF + 0.1, halfWidth: 0.16, y: 0.15, material: curbMat },
    { offset: -(ROAD_HALF + 0.1), halfWidth: 0.16, y: 0.15, material: curbMat },
    { offset: ROAD_HALF + 0.9, halfWidth: 0.66, y: 0.175, material: sidewalkMat },
    { offset: -(ROAD_HALF + 0.9), halfWidth: 0.66, y: 0.175, material: sidewalkMat },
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
  for (const t of [0.18, 0.42, 0.66, 0.9]) {
    curve.getPointAt(t, point);
    curve.getTangentAt(t, tangent);
    const len = Math.hypot(tangent.x, tangent.z) || 1;
    const nx = -tangent.z / len;
    const nz = tangent.x / len;
    const side = 1;
    const lx = point.x + nx * (ROAD_HALF + 0.9) * side;
    const lz = point.z + nz * (ROAD_HALF + 0.9) * side;
    poles.push({ p: [lx, 2.42, lz] });
    arms.push({ p: [lx - nx * 0.55, 4.72, lz - nz * 0.55] });
    globes.push({ p: [lx - nx * 0.95, 4.6, lz - nz * 0.95] });
  }
  addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.07, 0.09, 4.8, 8), lampMat, poles, { castShadow: true });
  addInstancedMesh(THREE, parent, unitBoxGeo, lampMat, arms);
  addInstancedMesh(THREE, parent, new THREE.SphereGeometry(0.18, 10, 8), lampGlowMat, globes);

  // Low-rise blocks framing the bend on both sides of the curve.
  const frameBodies = [];
  const frameWindows = [];
  let buildingCount = 0;
  for (const t of [0.22, 0.46, 0.7, 0.92]) {
    curve.getPointAt(t, point);
    curve.getTangentAt(t, tangent);
    const len = Math.hypot(tangent.x, tangent.z) || 1;
    const nx = -tangent.z / len;
    const nz = tangent.x / len;
    for (const side of [-1, 1]) {
      const width = 7 + hash01(1301, buildingCount, side) * 5;
      const height = 8 + hash01(1307, buildingCount, side) * 8;
      const depth = 6 + hash01(1311, buildingCount, side) * 4;
      const dist = ROAD_HALF + 4.6 + depth * 0.5;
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

  return { curve, length, buildingCount, lampCount: poles.length };
}
