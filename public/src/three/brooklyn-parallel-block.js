// Parallel Brooklyn neighborhood block connected directly by a walkable, warmly
// lit mid-block alleyway (zero street-to-street teleport portal!).
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { mergeStaticGeometries, rgbToHex } from "./brooklyn-common.js";
import { tagBrooklynLocalPbrMaterial } from "./brooklyn-local-pbr.js";

export const PARALLEL_STREET_OFFSET_X = 26;
export const PARALLEL_ALLEY = Object.freeze({
  minX: 6.2,
  maxX: 19.8,
  minZ: -1.92,
  maxZ: -0.08,
  midX: 13.0,
  wallZNorth: -2.0,
  wallZSouth: 0.0
});

// The flanking building side walls sit exactly on the corridor bounds
// (z = -2 and z = 0). The decorative alley brick walls are pulled this far into
// the corridor so their inner faces never share a plane with the building mass
// (a zero-gap overlap that Z-fights badly at grazing angles).
export const ALLEY_WALL_CLEARANCE = 0.05;
export const ALLEY_WALL_DEPTH = 0.24;
// Pull alley wall and coping end caps inside the building facade planes (x=6.50
// and x=offsetX-6.50) and past their plinth/belt projections (+/-0.03m) so end
// caps never share a coplanar seam with marina-diner, needle-groove, or sibling walls.
export const ALLEY_WALL_END_INSET = 0.05;

/** World X span for the alley brick walls and coping, clear of both facade planes. */
export function resolveAlleyWallSpanX(offsetX = PARALLEL_STREET_OFFSET_X, endInset = ALLEY_WALL_END_INSET) {
  const inset = Math.max(0, Number.isFinite(endInset) ? endInset : ALLEY_WALL_END_INSET);
  const minX = 6.5 + inset;
  const maxX = Math.max(minX, offsetX - 6.5 - inset);
  return { minX, maxX, width: maxX - minX, centerX: offsetX * 0.5 };
}

/** World z centers for the two alley brick walls, clear of the building faces. */
export function resolveAlleyWallCenters({ clearance = ALLEY_WALL_CLEARANCE } = {}) {
  const half = ALLEY_WALL_DEPTH * 0.5;
  const pad = Math.max(0, Number.isFinite(clearance) ? clearance : ALLEY_WALL_CLEARANCE);
  return [
    PARALLEL_ALLEY.wallZNorth + pad - half,
    PARALLEL_ALLEY.wallZSouth - pad + half
  ];
}

/**
 * Scale a BoxGeometry's UVs so every face uses the same real-world texture
 * density as the front/back (width x height) faces. BoxGeometry face order is
 * +X,-X,+Y,-Y,+Z,-Z with dimensions (d,h),(d,h),(w,d),(w,d),(w,h),(w,h).
 * This prevents narrow end caps from looking stretched/dark versus long faces.
 */
export function scaleBoxGeometryUvToWorld(geometry, width, height, depth) {
  const uv = geometry?.getAttribute?.("uv");
  if (!uv || !Number.isFinite(width) || !Number.isFinite(height) || !Number.isFinite(depth)) return geometry;
  if (!(width > 0) || !(height > 0) || !(depth > 0)) return geometry;
  // Per-face (uScale, vScale) relative to the front face (width x height).
  const faceScales = [
    depth / width, 1,           // +X: depth x height
    depth / width, 1,           // -X: depth x height
    1, depth / height,          // +Y: width x depth
    1, depth / height,          // -Y: width x depth
    1, 1,                       // +Z: width x height (reference)
    1, 1                        // -Z: width x height (reference)
  ];
  for (let face = 0; face < 6; face += 1) {
    const uScale = faceScales[face * 2];
    const vScale = faceScales[face * 2 + 1];
    const vertStart = face * 4;
    for (let v = 0; v < 4; v += 1) {
      const vi = vertStart + v;
      uv.setX(vi, uv.getX(vi) * uScale);
      uv.setY(vi, uv.getY(vi) * vScale);
    }
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * X span for the walkable alley floor. It abuts the outer edges of both avenue
 * sidewalks (x = 6.85 on Atlantic Ave, offsetX - 6.85 on Greenpoint Ave) so the
 * floor top never overlaps a sidewalk top at the shared y = 0.18 plane.
 */
export function resolveAlleyFloorSpanX(offsetX = PARALLEL_STREET_OFFSET_X, sidewalkInnerEdge = 6.85) {
  const edge = Math.max(0, Number.isFinite(sidewalkInnerEdge) ? sidewalkInnerEdge : 6.85);
  const maxX = Math.max(edge, offsetX - edge);
  return { minX: edge, maxX, width: maxX - edge, centerX: offsetX * 0.5 };
}

/**
 * Canonical alley AC unit mounts. Each mount targets the decorative alley brick
 * inner face (outer brick surface facing the alley), never the building mass
 * plane. Positions stay on solid building-backed wall spans and clear of
 * sconces at x = 8.6, 13.0, 17.4 on the north wall.
 */
export function resolveAlleyAirconMounts({
  clearance = ALLEY_WALL_CLEARANCE,
  mountClearance = 0.008
} = {}) {
  const northFaceZ = PARALLEL_ALLEY.wallZNorth + clearance;
  const southFaceZ = PARALLEL_ALLEY.wallZSouth - clearance;
  return [
    { id: "alley-ac-north-west", x: 11.2, y: 2.15, wallZ: northFaceZ, facing: 1, clearance: mountClearance },
    { id: "alley-ac-north-east", x: 15.0, y: 2.15, wallZ: northFaceZ, facing: 1, clearance: mountClearance },
    { id: "alley-ac-south-mid", x: 10.2, y: 2.25, wallZ: southFaceZ, facing: -1, clearance: mountClearance }
  ];
}

// Wide rear cross street behind the end buildings. Together with the mid-block
// alley it turns the two avenues into a real navigable neighborhood loop.
export const REAR_CONNECTOR = Object.freeze({
  // Fits the 6m strip between the movement bound (-44) and the last building
  // wall (-38): roadway plus a sidewalk apron on each side, zero facade clip.
  centerZ: -41.05,
  halfWidthZ: 2.15,
  sidewalkDepth: 0.8,
  roadMinX: 5.5,
  roadMaxX: PARALLEL_STREET_OFFSET_X - 5.5,
  surfaceY: 0.02,
  sidewalkY: 0.18
});

/** True when (x, z) lies on the rear connector roadway. */
export function isInRearConnector(x, z, radius = 0) {
  const pad = Math.max(0, Number.isFinite(radius) ? radius : 0);
  const span = REAR_CONNECTOR;
  const inset = Math.min(pad, 0.3);
  return (
    x >= span.roadMinX - pad &&
    x <= span.roadMaxX + pad &&
    z >= span.centerZ - span.halfWidthZ + inset &&
    z <= span.centerZ + span.halfWidthZ - inset
  );
}

/** Curb-cut descriptor for one avenue's inner sidewalk. */
export function rearConnectorCut(side) {
  return { side, centerZ: REAR_CONNECTOR.centerZ, halfWidth: REAR_CONNECTOR.halfWidthZ };
}

const STREET_TO_STREET_RE = /(?:atlantic-ave|greenpoint)\.json$/i;
const STREET_TO_STREET_IDS = new Set(["atlantic-to-greenpoint", "greenpoint-to-atlantic"]);

/**
 * True when a portal links Atlantic Ave <-> Greenpoint Ave (now replaced by a
 * real walkable parallel street + alleyway in Three.js Brooklyn mode).
 */
export function isStreetToStreetBrooklynPortal(portal) {
  if (!portal || typeof portal !== "object") return false;
  if (typeof portal.id === "string" && STREET_TO_STREET_IDS.has(portal.id)) return true;
  const target = String(portal.targetWorld || portal.targetRef || "");
  return STREET_TO_STREET_RE.test(target);
}

/**
 * True when (x, z) lies inside the walkable mid-block alleyway corridor
 * connecting Atlantic Ave (x = 6.5) to Greenpoint Ave (x = 19.5).
 */
export function isInParallelAlley(x, z, radius = 0) {
  const pad = Math.max(0, Number.isFinite(radius) ? radius : 0);
  return (
    x >= PARALLEL_ALLEY.minX - pad &&
    x <= PARALLEL_ALLEY.maxX + pad &&
    z >= PARALLEL_ALLEY.minZ + Math.min(pad, 0.25) &&
    z <= PARALLEL_ALLEY.maxZ - Math.min(pad, 0.25)
  );
}

export function resolveParallelStreetLabel(x, primaryName, siblingName, offsetX = PARALLEL_STREET_OFFSET_X) {
  const mid = offsetX * 0.5;
  return x >= mid ? (siblingName || primaryName) : primaryName;
}

/**
 * Build the walkable paved brick alleyway connecting the primary east sidewalk
 * (x = 6.5) straight through to the sibling west sidewalk (x = 19.5) along
 * z in [-2, 0]. Warm wall-mounted sconces illuminate the corridor.
 */
export function buildParallelAlleyway({
  THREE,
  parent,
  disposables,
  brickTex,
  sidewalkTex,
  stoneTex = sidewalkTex,
  offsetX = PARALLEL_STREET_OFFSET_X
}) {
  const group = new THREE.Group();
  group.name = "parallel-walkable-alley";

  const wallSpan = resolveAlleyWallSpanX(offsetX);
  const spanX = wallSpan.width; // inset clear of x=6.5 and x=offsetX-6.5 facades/plinths
  const centerX = wallSpan.centerX;
  const centerZ = -1.0;
  const alleyWidth = 2.0;
  const floorY = 0.18;

  const floorMat = tagBrooklynLocalPbrMaterial(new THREE.MeshStandardMaterial({
    color: 0x9e9588,
    map: stoneTex?.map || null,
    bumpMap: stoneTex?.bumpMap || null,
    bumpScale: stoneTex?.bumpMap ? 0.012 : 0,
    roughnessMap: stoneTex?.roughnessMap || null,
    roughness: 1.0,
    metalness: 0
  }), "stone");
  const wallMat = tagBrooklynLocalPbrMaterial(new THREE.MeshStandardMaterial({
    color: 0x7e4d3f,
    map: brickTex?.map || null,
    bumpMap: brickTex?.bumpMap || null,
    bumpScale: brickTex?.bumpMap ? 0.012 : 0,
    roughnessMap: brickTex?.roughnessMap || null,
    roughness: 1.0,
    metalness: 0.02,
    envMapIntensity: 0.28
  }), "brick");
  const copingMat = tagBrooklynLocalPbrMaterial(new THREE.MeshStandardMaterial({
    color: 0xb5a489,
    map: stoneTex?.map || null,
    bumpMap: stoneTex?.bumpMap || null,
    bumpScale: 0.012,
    roughnessMap: stoneTex?.roughnessMap || null,
    roughness: 1.0
  }), "stone");
  const sconceMetalMat = new THREE.MeshStandardMaterial({ color: 0x242628, metalness: 0.65, roughness: 0.45 });
  const sconceGlowMat = new THREE.MeshStandardMaterial({
    color: 0xd9b37a,
    emissive: 0xe89b42,
    emissiveIntensity: 0.32,
    roughness: 0.62,
    envMapIntensity: 0.18
  });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x6f4f36, roughness: 0.88 });
  disposables.push(floorMat, wallMat, copingMat, sconceMetalMat, sconceGlowMat, crateMat);

  // Paved floor connecting both sidewalks seamlessly at y = 0.18m. Its X
  // footprint stops at the sidewalk edges so the two top faces never overlap.
  const floorSpan = resolveAlleyFloorSpanX(offsetX);
  const floorGeo = scaleBoxGeometryUvToWorld(new THREE.BoxGeometry(floorSpan.width, 0.2, alleyWidth + 0.16), floorSpan.width, 0.2, alleyWidth + 0.16);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.set(floorSpan.centerX, floorY - 0.1, centerZ);
  floor.receiveShadow = true;
  floor.name = "parallel-alley-floor";
  group.add(floor);

  // Brick side walls flanking the corridor with stone coping caps. Their inner
  // faces sit ALLEY_WALL_CLEARANCE inside the corridor so they render in front
  // of the flanking building side walls instead of sharing their planes.
  const wallZList = resolveAlleyWallCenters();
  const wallGeo = mergeStaticGeometries(THREE, wallZList.map(wallZ => ({
    geometry: scaleBoxGeometryUvToWorld(new THREE.BoxGeometry(spanX, 11.2, ALLEY_WALL_DEPTH), spanX, 11.2, ALLEY_WALL_DEPTH),
    position: [centerX, 5.6, wallZ]
  })), { includeUv: true, disposeSources: true });
  const walls = new THREE.Mesh(wallGeo, wallMat);
  walls.receiveShadow = true;
  walls.castShadow = true;
  const copingGeo = mergeStaticGeometries(THREE, wallZList.map(wallZ => ({
    geometry: scaleBoxGeometryUvToWorld(new THREE.BoxGeometry(spanX, 0.22, 0.36), spanX, 0.22, 0.36),
    position: [centerX, 11.28, wallZ]
  })), { includeUv: true, disposeSources: true });
  group.add(walls, new THREE.Mesh(copingGeo, copingMat));

  // Warm wall-mounted sconce lanterns along the north brick wall + pooled fixtures.
  const sconceXs = [8.6, 13.0, 17.4];
  const lightFixtures = sconceXs.map(sx => ({
    x: sx,
    y: 2.52,
    z: PARALLEL_ALLEY.wallZNorth + 0.42,
    color: 0xffb968,
    distance: 9,
    decay: 1.8,
    dayEnabled: true,
    baseIntensity: 4.5,
    nightIntensity: 9,
    fadeStartSq: 18 * 18,
    fadeEndSq: 32 * 32
  }));
  const sconceMetalGeo = mergeStaticGeometries(THREE, [
    ...sconceXs.map(sx => ({
      geometry: new THREE.BoxGeometry(0.14, 0.26, 0.12),
      position: [sx, 2.55, PARALLEL_ALLEY.wallZNorth + 0.08]
    })),
    { geometry: new THREE.CylinderGeometry(0.045, 0.045, 9.0, 8), position: [11.4, 4.68, PARALLEL_ALLEY.wallZSouth - 0.06] }
  ], { includeUv: false, disposeSources: true });
  const sconceGlowGeo = mergeStaticGeometries(THREE, sconceXs.map(sx => ({
    geometry: new THREE.SphereGeometry(0.11, 10, 8),
    position: [sx, 2.52, PARALLEL_ALLEY.wallZNorth + 0.18]
  })), { includeUv: false, disposeSources: true });
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.34), crateMat);
  crate.position.set(15.2, floorY + 0.21, PARALLEL_ALLEY.wallZSouth - 0.19);
  group.add(new THREE.Mesh(sconceMetalGeo, sconceMetalMat), new THREE.Mesh(sconceGlowGeo, sconceGlowMat), crate);
  disposables.push(wallGeo, copingGeo, sconceMetalGeo, sconceGlowGeo);

  parent.add(group);
  return {
    group,
    sconceLights: [],
    lightFixtures,
    setAtmosphere(atmo) {
      sconceGlowMat.emissiveIntensity = 0.32 + (atmo?.nightAmount || 0) * 0.72;
    }
  };
}

/**
 * Wide, warmly lit rear cross street joining the far ends of Atlantic Ave and
 * Greenpoint Ave behind the end buildings. The two avenue sidewalks are
 * curb-cut by buildStreet(), so players and cars roll straight through.
 */
export function buildRearConnector({
  THREE,
  parent,
  disposables,
  street = {},
  offsetX = PARALLEL_STREET_OFFSET_X
}) {
  const group = new THREE.Group();
  group.name = "rear-connector-street";
  const { centerZ, halfWidthZ, sidewalkDepth, roadMinX, roadMaxX } = REAR_CONNECTOR;
  const width = roadMaxX - roadMinX;
  const centerX = (roadMinX + roadMaxX) * 0.5;
  const innerWidth = width - 2.7; // between the two curb-cut sidewalks

  const asphaltMat = new THREE.MeshStandardMaterial({
    color: rgbToHex(street.asphalt, 0x25282a),
    roughness: 0.96,
    metalness: 0.02
  });
  const curbHex = rgbToHex(street.curb, 0xad9e8f);
  const sidewalkHex = rgbToHex(street.sidewalk, 0x8f887c);
  const dashHex = rgbToHex(street.laneMarking, 0xc9b06a);
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.86 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.5, metalness: 0.6 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xffe6b0, emissive: 0xffcf80, emissiveIntensity: 0.8, roughness: 0.3 });
  disposables.push(asphaltMat, trimMat, lampMat, glowMat);

  // Connector roadway (its top plane matches the avenue asphalt at y = 0.02).
  const road = new THREE.Mesh(new THREE.BoxGeometry(width, 0.04, halfWidthZ * 2), asphaltMat);
  road.name = "rear-connector-road";
  road.position.set(centerX, 0, centerZ);
  road.receiveShadow = true;
  group.add(road);

  const trimParts = [];
  for (const side of [-1, 1]) {
    trimParts.push(
      { geometry: new THREE.BoxGeometry(innerWidth, 0.18, sidewalkDepth), position: [centerX, 0.09, centerZ + side * (halfWidthZ + sidewalkDepth * 0.5)], color: sidewalkHex },
      { geometry: new THREE.BoxGeometry(innerWidth, 0.18, 0.18), position: [centerX, 0.09, centerZ + side * (halfWidthZ + 0.09)], color: curbHex }
    );
  }
  for (let dx = 8.2; dx <= 18.2; dx += 2.5) {
    trimParts.push({ geometry: new THREE.BoxGeometry(1.15, 0.012, 0.08), position: [dx, 0.045, centerZ], color: dashHex });
  }
  const trimGeo = mergeStaticGeometries(THREE, trimParts, { bakeColor: true, includeUv: false, disposeSources: true });
  const trimMesh = new THREE.Mesh(trimGeo, trimMat);
  trimMesh.receiveShadow = true;
  group.add(trimMesh);

  // Warm streetlamps on both edges with pooled light fixture descriptors.
  const lampPositions = [[8.4, -1], [11.6, 1], [14.4, -1], [17.6, 1]];
  const polesGeo = mergeStaticGeometries(THREE, lampPositions.map(([lx, side]) => ({
    geometry: new THREE.CylinderGeometry(0.06, 0.08, 4.2, 8),
    position: [lx, 2.1, centerZ + side * (halfWidthZ + 0.7)]
  })), { includeUv: false, disposeSources: true });
  const globesGeo = mergeStaticGeometries(THREE, lampPositions.map(([lx, side]) => ({
    geometry: new THREE.SphereGeometry(0.16, 10, 8),
    position: [lx, 4.25, centerZ + side * (halfWidthZ + 0.7)]
  })), { includeUv: false, disposeSources: true });
  group.add(new THREE.Mesh(polesGeo, lampMat), new THREE.Mesh(globesGeo, glowMat));
  disposables.push(trimGeo, polesGeo, globesGeo);

  const lightFixtures = [10.2, 15.8].map(lx => ({
    x: lx,
    y: 4.1,
    z: centerZ,
    color: 0xffb968,
    distance: 15,
    decay: 1.7,
    dayEnabled: true,
    baseIntensity: 1.2,
    nightIntensity: 7,
    fadeStartSq: 22 * 22,
    fadeEndSq: 38 * 38
  }));

  parent.add(group);
  return {
    group,
    centerX,
    lampCount: lampPositions.length,
    lightFixtures,
    setAtmosphere(atmo) {
      glowMat.emissiveIntensity = 0.45 + (atmo?.nightAmount || 0) * 1.2;
    }
  };
}

/**
 * Mount the sibling parallel Brooklyn street alongside the primary avenue at
 * x = +PARALLEL_STREET_OFFSET_X, linked through the walkable alley corridor.
 */
export function buildParallelBlock({
  THREE,
  parent,
  disposables,
  siblingData,
  buildArchitecture,
  buildStreet,
  buildStreetProps,
  buildActors,
  buildVehicles,
  textures,
  windowMaterials,
  contactShadowMaterial,
  contactShadowGeometry,
  unitBoxGeo,
  unitPlaneGeo,
  buildPierAndSubmarine = null,
  materialCache = null,
  qualityProfile = null,
  assetLoader = null,
  buildingGlbOverrides = null,
  skipProceduralMailboxes = false,
  offsetX = PARALLEL_STREET_OFFSET_X
}) {
  if (!siblingData || !siblingData.street || !Array.isArray(siblingData.buildings)) {
    return null;
  }

  const alley = buildParallelAlleyway({
    THREE,
    parent,
    disposables,
    brickTex: textures.brickTex,
    sidewalkTex: textures.sidewalkTex,
    stoneTex: textures.stoneTex,
    offsetX
  });
  const rearConnector = buildRearConnector({
    THREE,
    parent,
    disposables,
    street: siblingData.street,
    offsetX
  });

  const siblingGroup = new THREE.Group();
  siblingGroup.name = `parallel-street-${siblingData.id || "sibling"}`;
  siblingGroup.position.set(offsetX, 0, 0);
  parent.add(siblingGroup);

  const homes = Array.isArray(siblingData.homes) ? siblingData.homes : [];
  const siblingIdentity = { ...(siblingData.streetIdentity || {}), openAlleySide: "left" };

  const arch = buildArchitecture({
    THREE,
    parent: siblingGroup,
    disposables,
    data: siblingData,
    homes,
    streetIdentity: siblingIdentity,
    brickTex: textures.brickTex,
    sidewalkTex: textures.sidewalkTex,
    stoneTex: textures.stoneTex,
    edgeShadowTex: textures.edgeShadowTex,
    windowMaterials,
    unitBoxGeo,
    unitPlaneGeo,
    materialCache,
    qualityProfile,
    assetLoader,
    buildingGlbOverrides
  });
  const streetScene = buildStreet({
    THREE,
    parent: siblingGroup,
    data: siblingData,
    asphaltTex: textures.asphaltTex,
    sidewalkTex: textures.sidewalkTex,
    laneTex: textures.laneTex,
    crosswalkTex: textures.crosswalkTex,
    edgeShadowTex: textures.edgeShadowTex,
    manholeTex: textures.manholeTex,
    grateTex: textures.grateTex,
    crossStreetCut: rearConnectorCut(-1)
  });
  const props = buildStreetProps({
    THREE,
    parent: siblingGroup,
    data: siblingData,
    disposables,
    homes,
    streetIdentity: siblingIdentity,
    street: streetScene.street,
    streetSurfaceY: streetScene.streetSurfaceY,
    asphaltTex: textures.asphaltTex,
    barkTex: textures.barkTex,
    foliageTex: textures.foliageTex,
    woodTex: textures.woodTex,
    windowMaterials,
    contactShadowMaterial,
    contactShadowGeometry,
    unitBoxGeo,
    unitPlaneGeo,
    qualityProfile,
    skipProceduralMailboxes
  });
  const parkedVehicles = buildVehicles({
    THREE,
    parent: siblingGroup,
    data: { ...siblingData, cars: (siblingData.cars || []).filter(c => !c.drivable) },
    contactShadowMaterial,
    contactShadowGeometry,
    includeAmbient: false,
    disposables
  });
  const actors = buildActors({
    THREE,
    parent: siblingGroup,
    scene: siblingGroup,
    data: siblingData,
    streetSurfaceY: streetScene.streetSurfaceY,
    contactShadowMaterial,
    contactShadowGeometry,
    faceTex: textures.faceTex,
    faceTextures: textures.faceTextures,
    softParticleTex: textures.softParticleTex,
    disposables,
    includeHeroVignettes: false
  });

  // Hide the sibling's duplicate playerAvatar slot cleanly.
  if (actors?.playerAvatar?.group) actors.playerAvatar.group.visible = false;

  const extraBoardings = [];
  let siblingPier = null;
  if (typeof buildPierAndSubmarine === "function" && siblingData.id === "greenpoint-1984") {
    siblingPier = buildPierAndSubmarine({
      THREE,
      parent: siblingGroup,
      disposables,
      street: streetScene.street,
      unitBoxGeo
    });
    if (siblingPier?.boarding) {
      extraBoardings.push({
        ...siblingPier.boarding,
        position: [siblingPier.boarding.position[0] + offsetX, siblingPier.boarding.position[1]]
      });
    }
  }

  const siblingLampFixtures = (props.lamps || []).map(lamp => ({
    ...lamp,
    position: [lamp.position[0] + offsetX, lamp.position[1], lamp.position[2]]
  }));

  return {
    siblingGroup,
    alley,
    rearConnector,
    streetProps: props,
    lightFixtures: [
      ...(alley.lightFixtures || []),
      ...(rearConnector.lightFixtures || []),
      ...siblingLampFixtures
    ],
    streetSurfaceY: streetScene.streetSurfaceY,
    boardings: extraBoardings,
    submarine: siblingPier?.submarine || null,
    bauhausBuildingId: arch.bauhausBuildingId,
    buildingMasses: arch.buildingMasses,
    offsetX,
    step({ eyePos, dt, clockHour, simTime, reducedMotion, mode }) {
      if (mode !== "exterior") return;
      actors?.step?.({
        eyePos: eyePos ? [eyePos[0] - offsetX, eyePos[1], eyePos[2]] : null,
        dt,
        clockHour,
        simTime,
        reducedMotion,
        mode
      });
      actors?.updateSmoke?.(simTime, reducedMotion, mode);
      siblingPier?.submarine?.update?.(dt, simTime, reducedMotion);
    },
    setAtmosphere(atmo) {
      arch.setAtmosphere(atmo);
      props.setAtmosphere(atmo);
      parkedVehicles.setAtmosphere(atmo);
      actors.setAtmosphere(atmo);
      alley.setAtmosphere(atmo);
      rearConnector.setAtmosphere(atmo);
    }
  };
}
