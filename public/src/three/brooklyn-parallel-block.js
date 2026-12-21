// Parallel Brooklyn neighborhood block connected directly by a walkable, warmly
// lit mid-block alleyway (zero street-to-street teleport portal!).
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { rgbToHex } from "./brooklyn-common.js";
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

  const spanX = offsetX - 13.0; // 13m corridor from x=6.5 to x=19.5
  const centerX = offsetX * 0.5;
  const centerZ = -1.0;
  const alleyWidth = 2.0;
  const floorY = 0.18;

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x6f685f,
    roughness: 0.94,
    metalness: 0
  });
  const wallMat = tagBrooklynLocalPbrMaterial(new THREE.MeshStandardMaterial({
    color: 0x7e4d3f,
    map: brickTex?.map || null,
    roughness: 0.94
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
    color: 0xffe4b2,
    emissive: 0xffb35a,
    emissiveIntensity: 1.4,
    roughness: 0.3
  });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x6f4f36, roughness: 0.88 });
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x3b4042, metalness: 0.55, roughness: 0.5 });
  disposables.push(floorMat, wallMat, copingMat, sconceMetalMat, sconceGlowMat, crateMat, pipeMat);

  // Paved floor connecting both sidewalks seamlessly at y = 0.18m.
  const floor = new THREE.Mesh(new THREE.BoxGeometry(spanX + 0.6, 0.2, alleyWidth + 0.16), floorMat);
  floor.position.set(centerX, floorY - 0.1, centerZ);
  floor.receiveShadow = true;
  floor.name = "parallel-alley-floor";
  group.add(floor);

  // Brick side walls flanking the corridor with stone coping caps.
  for (const wallZ of [PARALLEL_ALLEY.wallZNorth - 0.12, PARALLEL_ALLEY.wallZSouth + 0.12]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(spanX, 11.2, 0.24), wallMat);
    wall.position.set(centerX, 5.6, wallZ);
    wall.receiveShadow = true;
    wall.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(spanX + 0.12, 0.22, 0.36), copingMat);
    cap.position.set(centerX, 11.28, wallZ);
    group.add(wall, cap);
  }

  // Warm wall-mounted sconce lanterns along the north brick wall + subtle fill light.
  const sconceLights = [];
  for (const sx of [8.6, 13.0, 17.4]) {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 0.12), sconceMetalMat);
    bracket.position.set(sx, 2.55, PARALLEL_ALLEY.wallZNorth + 0.08);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), sconceGlowMat);
    lantern.position.set(sx, 2.52, PARALLEL_ALLEY.wallZNorth + 0.18);
    const light = new THREE.PointLight(0xffb968, 7.5, 9, 1.8);
    light.position.set(sx, 2.52, PARALLEL_ALLEY.wallZNorth + 0.42);
    group.add(bracket, lantern, light);
    sconceLights.push(light);
  }

  // Slim tucked drainpipe & low crate flush against the south wall (>1.55m clear walkway!).
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 9.0, 8), pipeMat);
  pipe.position.set(11.4, 4.68, PARALLEL_ALLEY.wallZSouth - 0.06);
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.34), crateMat);
  crate.position.set(15.2, floorY + 0.21, PARALLEL_ALLEY.wallZSouth - 0.19);
  group.add(pipe, crate);

  parent.add(group);
  return {
    group,
    sconceLights,
    setAtmosphere(atmo) {
      const intensity = 0.8 + (atmo?.nightAmount || 0) * 1.1;
      sconceGlowMat.emissiveIntensity = intensity;
      for (const light of sconceLights) light.intensity = 4.5 + (atmo?.nightAmount || 0) * 9;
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
  const curbMat = new THREE.MeshStandardMaterial({ color: rgbToHex(street.curb, 0xad9e8f), roughness: 0.86 });
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: rgbToHex(street.sidewalk, 0x8f887c), roughness: 0.92 });
  const dashMat = new THREE.MeshStandardMaterial({ color: rgbToHex(street.laneMarking, 0xc9b06a), roughness: 0.7 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.5, metalness: 0.6 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xffe6b0, emissive: 0xffcf80, emissiveIntensity: 0.8, roughness: 0.3 });
  disposables.push(asphaltMat, curbMat, sidewalkMat, dashMat, lampMat, glowMat);

  // Connector roadway (its top plane matches the avenue asphalt at y = 0.02).
  const road = new THREE.Mesh(new THREE.BoxGeometry(width, 0.04, halfWidthZ * 2), asphaltMat);
  road.name = "rear-connector-road";
  road.position.set(centerX, 0, centerZ);
  road.receiveShadow = true;
  group.add(road);

  for (const side of [-1, 1]) {
    const apron = new THREE.Mesh(new THREE.BoxGeometry(innerWidth, 0.18, sidewalkDepth), sidewalkMat);
    apron.position.set(centerX, 0.09, centerZ + side * (halfWidthZ + sidewalkDepth * 0.5));
    apron.receiveShadow = true;
    const curb = new THREE.Mesh(new THREE.BoxGeometry(innerWidth, 0.18, 0.18), curbMat);
    curb.position.set(centerX, 0.09, centerZ + side * (halfWidthZ + 0.09));
    curb.receiveShadow = true;
    group.add(apron, curb);
  }

  // Broken center line between the two avenue intersections.
  for (let dx = 8.2; dx <= 18.2; dx += 2.5) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.012, 0.08), dashMat);
    dash.position.set(dx, 0.045, centerZ);
    group.add(dash);
  }

  // Warm streetlamps on both edges with two pooled point lights.
  const lampPositions = [
    [8.4, -1], [11.6, 1], [14.4, -1], [17.6, 1]
  ];
  const lights = [];
  for (const [lx, side] of lampPositions) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.2, 8), lampMat);
    pole.position.set(lx, 2.1, centerZ + side * (halfWidthZ + 0.7));
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), glowMat);
    globe.position.set(lx, 4.25, centerZ + side * (halfWidthZ + 0.7));
    group.add(pole, globe);
  }
  for (const lx of [10.2, 15.8]) {
    const light = new THREE.PointLight(0xffb968, 6, 15, 1.7);
    light.position.set(lx, 4.1, centerZ);
    group.add(light);
    lights.push(light);
  }

  parent.add(group);
  return {
    group,
    centerX,
    lampCount: lampPositions.length,
    setAtmosphere(atmo) {
      const night = atmo?.nightAmount || 0;
      glowMat.emissiveIntensity = 0.45 + night * 1.2;
      for (const light of lights) light.intensity = 1.2 + night * 7;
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
    materialCache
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
    unitPlaneGeo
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

  return {
    siblingGroup,
    alley,
    rearConnector,
    streetProps: props,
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
