// Brooklyn road surface: asphalt, worn markings, gutter AO, sidewalks, curbs,
// manholes, and drain grates. Also owns the sidewalk-aware ground height.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { addInstancedMesh, rgbToHex, setTextureRepeat } from "./brooklyn-common.js";
import { tagBrooklynLocalPbrMaterial } from "./brooklyn-local-pbr.js";

export const SIDEWALK_Y = 0.18;
export const ROAD_Y = 0.02;

export function buildStreet({
  THREE,
  parent,
  data,
  asphaltTex,
  sidewalkTex,
  laneTex,
  crosswalkTex,
  edgeShadowTex,
  manholeTex,
  grateTex,
  crossStreetCut = null
}) {
  // Ground base
  const floorSize = (data.floor?.size ?? 80) * 2.4;
  const baseGround = new THREE.Mesh(
    new THREE.PlaneGeometry(floorSize, floorSize),
    new THREE.MeshStandardMaterial({ color: 0x26282a, roughness: 0.96, metalness: 0.0 })
  );
  baseGround.rotation.x = -Math.PI / 2;
  baseGround.position.y = -0.02;
  baseGround.receiveShadow = true;
  parent.add(baseGround);

  // Asphalt street, weathered paint, sidewalks, curbs, and gutter AO
  const street = data.street || { width: 11, length: 96, centerZ: -18, sidewalkWidth: 1, crosswalkAt: 13 };
  const roadHalf = street.width * 0.5;
  const swOuter = Math.max(street.sidewalkWidth || 1, 1.35);

  // World-space texel aspect: one asphalt tile per ~5.5m in both axes and one
  // sidewalk tile per ~2.4m, so glancing views never smear longitudinally.
  setTextureRepeat(asphaltTex, Math.max(1, street.width / 5.5), Math.max(1, street.length / 5.5));
  setTextureRepeat(sidewalkTex, Math.max(0.4, swOuter / 2.4), Math.max(1, street.length / 2.4));

  const roadMat = tagBrooklynLocalPbrMaterial(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: asphaltTex.map,
    bumpMap: asphaltTex.bumpMap,
    bumpScale: 0.045,
    roughnessMap: asphaltTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.08
  }), "asphalt");
  const road = new THREE.Mesh(new THREE.PlaneGeometry(street.width, street.length), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.02, street.centerZ);
  road.receiveShadow = true;
  parent.add(road);

  // Worn double-yellow center line (matte, polygon-offset, no z-fighting).
  const laneMat = new THREE.MeshStandardMaterial({
    map: laneTex,
    transparent: true,
    roughness: 0.85,
    metalness: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(0.65, street.length), laneMat);
  lane.rotation.x = -Math.PI / 2;
  lane.position.set(0, 0.032, street.centerZ);
  lane.receiveShadow = true;
  parent.add(lane);

  const crosswalkMat = new THREE.MeshStandardMaterial({
    map: crosswalkTex,
    transparent: true,
    roughness: 0.86,
    metalness: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  const crosswalk = new THREE.Mesh(new THREE.PlaneGeometry(street.width, 2.4), crosswalkMat);
  crosswalk.rotation.x = -Math.PI / 2;
  crosswalk.position.set(0, 0.035, street.crosswalkAt ?? 13);
  parent.add(crosswalk);

  // Gutter grime strips each side of the road (fake AO under the curb line).
  const gutterMat = new THREE.MeshBasicMaterial({
    map: edgeShadowTex,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  for (const side of [-1, 1]) {
    const gutter = new THREE.Mesh(new THREE.PlaneGeometry(0.75, street.length), gutterMat);
    gutter.rotation.x = -Math.PI / 2;
    gutter.position.set(side * (roadHalf - 0.375), 0.028, street.centerZ);
    gutter.scale.x = -side;
    parent.add(gutter);
  }

  const sidewalkMat = tagBrooklynLocalPbrMaterial(new THREE.MeshStandardMaterial({
    color: 0xb8b2a6,
    map: sidewalkTex.map,
    bumpMap: sidewalkTex.bumpMap,
    bumpScale: 0.03,
    roughnessMap: sidewalkTex.roughnessMap,
    roughness: 1.0,
    metalness: 0,
    envMapIntensity: 0.3
  }), "concrete");
  const curbMat = new THREE.MeshStandardMaterial({ color: rgbToHex(street.curb, 0xad9e8f), roughness: 0.86, envMapIntensity: 0.25 });
  const curbFaceMat = new THREE.MeshStandardMaterial({ color: 0x6f665c, roughness: 0.94 });
  const curbSeamMat = new THREE.MeshStandardMaterial({ color: 0x3a3630, roughness: 0.96 });

  // A cross street cuts one sidewalk/curb run into two segments so a real
  // driveway can pass through it (the avenue keeps its continuous asphalt).
  function addSideStrip({ width, height, material, x, y, side, castShadow = false }) {
    const spanStart = street.centerZ - street.length * 0.5;
    const spanEnd = street.centerZ + street.length * 0.5;
    const pieces = [];
    if (crossStreetCut && crossStreetCut.side === side && Number.isFinite(crossStreetCut.centerZ)) {
      const half = Math.max(0.2, crossStreetCut.halfWidth ?? 2.6);
      pieces.push([spanStart, crossStreetCut.centerZ - half]);
      pieces.push([crossStreetCut.centerZ + half, spanEnd]);
    } else {
      pieces.push([spanStart, spanEnd]);
    }
    for (const [from, to] of pieces) {
      const length = to - from;
      if (length <= 0.05) continue;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), material);
      mesh.position.set(x, y, from + length * 0.5);
      mesh.receiveShadow = true;
      mesh.castShadow = castShadow;
      parent.add(mesh);
    }
  }

  for (const side of [-1, 1]) {
    addSideStrip({
      width: swOuter,
      height: 0.18,
      material: sidewalkMat,
      x: side * (roadHalf + swOuter * 0.5),
      y: 0.09,
      side
    });
    addSideStrip({
      width: 0.18,
      height: 0.2,
      material: curbMat,
      x: side * (roadHalf - 0.08),
      y: 0.1,
      side,
      castShadow: true
    });
    addSideStrip({
      width: 0.02,
      height: 0.16,
      material: curbFaceMat,
      x: side * (roadHalf - 0.175),
      y: 0.1,
      side
    });
    addSideStrip({
      width: 0.2,
      height: 0.012,
      material: curbSeamMat,
      x: side * (roadHalf - 0.08),
      y: 0.196,
      side
    });
  }

  const streetSurfaceY = x => {
    const dist = Math.abs(x);
    const gutterEdge = roadHalf - 0.34;
    const curbEdge = roadHalf - 0.16;
    if (dist <= gutterEdge) return ROAD_Y;
    if (dist >= curbEdge) return SIDEWALK_Y;
    const t = (dist - gutterEdge) / (curbEdge - gutterEdge);
    const eased = t * t * (3 - 2 * t);
    return ROAD_Y + (SIDEWALK_Y - ROAD_Y) * eased;
  };

  const manholes = Array.isArray(data.streetDetails?.manholes) ? data.streetDetails.manholes : [];
  if (manholes.length > 0) {
    const manholeMat = new THREE.MeshStandardMaterial({
      map: manholeTex.map,
      bumpMap: manholeTex.bumpMap,
      bumpScale: 0.02,
      roughnessMap: manholeTex.roughnessMap,
      metalness: 0.55,
      roughness: 0.68,
      envMapIntensity: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3
    });
    const collarMat = new THREE.MeshStandardMaterial({ color: 0x1c1e20, metalness: 0.5, roughness: 0.8 });
    const covers = [], collars = [];
    for (const m of manholes) {
      covers.push({ p: [m.position[0], ROAD_Y + 0.008, m.position[1]] });
      collars.push({ p: [m.position[0], ROAD_Y + 0.01, m.position[1]], r: [Math.PI / 2, 0, 0] });
    }
    addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.4, 0.4, 0.012, 24), manholeMat, covers);
    addInstancedMesh(THREE, parent, new THREE.TorusGeometry(0.42, 0.035, 6, 24), collarMat, collars);
  }

  const drains = Array.isArray(data.streetDetails?.drainGrates) ? data.streetDetails.drainGrates : [];
  if (drains.length > 0) {
    const grateMat = new THREE.MeshStandardMaterial({
      map: grateTex.map,
      bumpMap: grateTex.bumpMap,
      bumpScale: 0.02,
      metalness: 0.5,
      roughness: 0.7,
      envMapIntensity: 0.4,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3
    });
    const grates = drains.map(d => ({ p: [d.position[0], ROAD_Y + 0.012, d.position[1]], r: [-Math.PI / 2, 0, 0] }));
    addInstancedMesh(THREE, parent, new THREE.PlaneGeometry(0.56, 0.92), grateMat, grates);
  }

  return {
    street,
    streetSurfaceY,
    instancedPropCount: manholes.length + drains.length
  };
}
