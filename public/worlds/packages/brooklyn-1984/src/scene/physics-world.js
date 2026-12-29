// Thin cannon-es physics adapter for Brooklyn (atlantic-ave & greenpoint).
// Pure Node-runnable: zero DOM, zero Three.js, zero vendor imports (CANNON injected).
// Reuses car-controller, prop-inspector, inspect-rotation, alley-dressing,
// door-transitions, and vehicle-contract directly.

import { createCarState, stepCarState } from "../../../../../src/car-controller.js";
import { resolvePropInspection, validatePropDocument } from "../../../../../src/prop-inspector.js";
import { stepInspectRotation } from "../../../../../src/inspect-rotation.js";
import { ALLEY_MOUTH_X, getAlleyDressingElements } from "../data/alley-dressing.js";
import { normalizeControlInput } from "../../../../../src/vehicles/vehicle-contract.js";
import { AVENUE_DRIVE_HALF, AVENUE_WALK_HALF, createAvenuePathSpec, evaluateAvenuePath } from "./brooklyn-avenue-bend.js";
import {
  PARALLEL_ALLEY,
  PARALLEL_STREET_OFFSET_X,
  REAR_CONNECTOR,
  isInParallelAlley,
  isInRearConnector,
  isStreetToStreetBrooklynPortal
} from "./brooklyn-parallel-block.js";
import { getBrooklynPropColliders } from "./brooklyn-props-glb.js";
import {
  DEFAULT_PORTAL_LATCH_CLEARANCE,
  armTransitionGuard,
  createTransitionGuardState,
  getHomeExteriorExitPose,
  getHomeInteriorSpawnPose,
  isTransitionAllowed,
  stepTransitionGuard
} from "../../../../../src/core/worlds/door-transitions.js";

export const BROOKLYN_PHYSICS_VERSION = 1;
export const PLAYER_RADIUS = 0.34;
export const PLAYER_EYE_HEIGHT = 1.65;

const FURNITURE_FOOTPRINTS = Object.freeze({
  newsstand: [0.72, 0.72],
  mailbox: [0.42, 0.42],
  trash: [0.48, 0.48],
  hydrant: [0.42, 0.42],
  tree: [0.36, 0.36],
  bench: [0.34, 0.92]
});

const CAR_HALF_WIDTH = 1.0;
const CAR_HALF_HEIGHT = 0.65;
const CAR_HALF_LENGTH = 2.05;
const CAR_PARK_HALF_X = 1.15;
const CAR_PARK_HALF_Z = 2.2;

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function isFiniteNumber(v) {
  return typeof v === "number" && Number.isFinite(v);
}

function createStaticBoxBody(CANNON, material, { minX, maxX, minZ, maxZ, minY = 0, maxY = 4 }) {
  const halfX = Math.max(0.05, (maxX - minX) * 0.5);
  const halfY = Math.max(0.05, (maxY - minY) * 0.5);
  const halfZ = Math.max(0.05, (maxZ - minZ) * 0.5);
  const body = new CANNON.Body({
    mass: 0,
    type: CANNON.Body.STATIC,
    material
  });
  body.addShape(new CANNON.Box(new CANNON.Vec3(halfX, halfY, halfZ)));
  body.position.set(
    (minX + maxX) * 0.5,
    (minY + maxY) * 0.5,
    (minZ + maxZ) * 0.5
  );
  return body;
}

function collectExteriorColliders(worldData, { offsetX = 0, openAlleySide = "right", includeHeroCar = true, seamlessWalkInSet = null } = {}) {
  const colliders = [];
  const homes = Array.isArray(worldData?.homes) ? worldData.homes : [];
  const buildings = Array.isArray(worldData?.buildings) ? worldData.buildings : [];

  for (const building of buildings) {
    const [centerX, centerZ] = building.position;
    const [width, height, depth] = building.size;
    const minX = centerX + offsetX - width * 0.5;
    const maxX = centerX + offsetX + width * 0.5;
    const minZ = centerZ - depth * 0.5;
    const maxZ = centerZ + depth * 0.5;
    const home = homes.find(candidate => candidate.buildingId === building.id);
    if (!home) {
      colliders.push({ minX, maxX, minZ, maxZ, height, kind: "building", id: building.id });
    } else if (offsetX === 0 && seamlessWalkInSet && seamlessWalkInSet.has(building.id)) {
      const wallT = 0.25;
      const gapStart = home.doorCenterZ - home.doorwayWidth * 0.5;
      const gapEnd = home.doorCenterZ + home.doorwayWidth * 0.5;
      const isLeft = building.side === "left";
      const fx0 = isLeft ? maxX - wallT : minX;
      const fx1 = isLeft ? maxX : minX + wallT;
      const bx0 = isLeft ? minX : maxX - wallT;
      const bx1 = isLeft ? minX + wallT : maxX;
      if (minZ < gapStart) colliders.push({ minX: fx0, maxX: fx1, minZ, maxZ: gapStart, height, kind: "wall", id: building.id, smartPlaceholder: building.id });
      if (gapEnd < maxZ) colliders.push({ minX: fx0, maxX: fx1, minZ: gapEnd, maxZ, height, kind: "wall", id: building.id, smartPlaceholder: building.id });
      colliders.push({ minX: bx0, maxX: bx1, minZ, maxZ, height, kind: "wall", id: building.id, smartPlaceholder: building.id });
      colliders.push({ minX, maxX, minZ, maxZ: minZ + wallT, height, kind: "wall", id: building.id, smartPlaceholder: building.id });
      colliders.push({ minX, maxX, minZ: maxZ - wallT, maxZ, height, kind: "wall", id: building.id, smartPlaceholder: building.id });
    } else {
      const gapStart = home.doorCenterZ - home.doorwayWidth * 0.5;
      const gapEnd = home.doorCenterZ + home.doorwayWidth * 0.5;
      if (minZ < gapStart) colliders.push({ minX, maxX, minZ, maxZ: gapStart, height, kind: "building", id: building.id });
      if (gapEnd < maxZ) colliders.push({ minX, maxX, minZ: gapEnd, maxZ, height, kind: "building", id: building.id });
    }
  }

  const alley = getAlleyDressingElements(buildings, { homes });
  if (alley.ok) {
    for (const gap of alley.gaps) {
      const isOpenEast = openAlleySide === "right" && gap.xSign > 0 && gap.zMin <= 0.1 && gap.zMax >= -2.1;
      const isOpenWest = openAlleySide === "left" && gap.xSign < 0 && gap.zMin <= 0.1 && gap.zMax >= -2.1;
      if (isOpenEast || isOpenWest) continue;
      colliders.push({
        minX: offsetX + gap.xSign * ALLEY_MOUTH_X - 0.06,
        maxX: offsetX + gap.xSign * ALLEY_MOUTH_X + 0.06,
        minZ: gap.zMin + 0.1,
        maxZ: gap.zMax - 0.1,
        height: 2.4,
        kind: "alley-fence"
      });
    }
  }

  for (const animal of worldData?.animals || []) {
    if (animal.type !== "dog") continue;
    const [x, , z] = animal.position;
    colliders.push({ minX: offsetX + x - 0.42, maxX: offsetX + x + 0.42, minZ: z - 0.78, maxZ: z + 0.78, height: 0.7, kind: "animal" });
  }

  for (const item of worldData?.streetFurniture || []) {
    const fp = FURNITURE_FOOTPRINTS[item.type];
    if (!fp) continue;
    const [x, , z] = item.position;
    // Keep the open mid-block parallel alley mouths unobstructed (e.g. Greenpoint's
    // tree at [-5.9, -0.5] sits right in front of the alley exit).
    const blocksOpenEast = openAlleySide === "right" && x > 4.8 && z >= -2.2 && z <= 0.3;
    const blocksOpenWest = openAlleySide === "left" && x < -4.8 && z >= -2.2 && z <= 0.3;
    if (blocksOpenEast || blocksOpenWest) continue;
    colliders.push({
      minX: offsetX + x - fp[0],
      maxX: offsetX + x + fp[0],
      minZ: z - fp[1],
      maxZ: z + fp[1],
      height: item.type === "tree" ? 4 : item.type === "newsstand" ? 2.4 : 1.2,
      kind: item.type
    });
  }

  const cars = Array.isArray(worldData?.cars) ? worldData.cars : [];
  const heroCarData = includeHeroCar ? (cars.find(car => car.drivable === true) || null) : null;
  for (const car of cars) {
    if (heroCarData && car === heroCarData) continue;
    if (!includeHeroCar && car.drivable === true) continue;
    const [x, , z] = car.position;
    colliders.push({
      minX: offsetX + x - CAR_PARK_HALF_X,
      maxX: offsetX + x + CAR_PARK_HALF_X,
      minZ: z - CAR_PARK_HALF_Z,
      maxZ: z + CAR_PARK_HALF_Z,
      height: 1.5,
      kind: "parked-car"
    });
  }

  return { colliders, heroCarData };
}

function collectInteriorColliders(home) {
  const size = home?.interior?.size || [8, 3.2, 11];
  const [w, h, d] = size;
  const halfW = w * 0.5;
  const halfD = d * 0.5;
  const movementBounds = {
    minX: -halfW + 0.55,
    maxX: halfW - 0.55,
    minZ: -halfD + 0.55,
    maxZ: halfD - 0.1
  };
  const colliders = [];

  if (isFiniteNumber(home?.interior?.partitionZ)) {
    const pz = home.interior.partitionZ;
    const opening = isFiniteNumber(home.interior.partitionOpeningWidth) ? home.interior.partitionOpeningWidth : 1.9;
    const halfOpen = opening * 0.5;
    colliders.push({ minX: -halfW, maxX: -halfOpen, minZ: pz - 0.14, maxZ: pz + 0.14, height: h, kind: "wall" });
    colliders.push({ minX: halfOpen, maxX: halfW, minZ: pz - 0.14, maxZ: pz + 0.14, height: h, kind: "wall" });
  }

  for (const item of home?.interior?.furnishings || []) {
    const [fx, , fz] = item.position || [0, 0, 0];
    let hw = 0.65;
    let hd = 0.55;
    if (item.type === "sofa" || item.type === "booth" || item.type === "counter" || item.type === "kitchen") {
      hw = 1.05; hd = 0.52;
    } else if (item.type === "dining-set" || item.type === "folding-table") {
      hw = 0.8; hd = 0.65;
    } else if (item.type === "record-bin" || item.type === "pharmacy-shelf" || item.type === "grocery-shelf") {
      hw = 0.72; hd = 0.45;
    } else if (item.type === "theater-seat") {
      hw = 0.55; hd = 0.45;
    } else if (item.type === "theater-screen") {
      hw = 2.6; hd = 0.35;
    }
    colliders.push({ minX: fx - hw, maxX: fx + hw, minZ: fz - hd, maxZ: fz + hd, height: 1.2, kind: item.type });
  }

  return { movementBounds, colliders, roomHeight: h };
}

function getStreetSurfaceY(worldData, x, z) {
  const street = worldData?.street;
  if (!street) return 0;
  const roadHalf = (street.width ?? 11) * 0.5;
  const startZ = (street.centerZ ?? 0) - (street.length ?? 80) * 0.5;
  const endZ = (street.centerZ ?? 0) + (street.length ?? 80) * 0.5;
  if (z >= startZ && z <= endZ && Math.abs(x) >= roadHalf) {
    return 0.18;
  }
  return 0.02;
}

/**
 * Create a cannon-es-backed Brooklyn physics world.
 */
export function createBrooklynPhysicsWorld({
  CANNON,
  worldData,
  initialPose = null,
  avenuePathSpec = undefined,
  siblingData = null,
  parallelOffsetX = PARALLEL_STREET_OFFSET_X,
  parallelEnabled = true,
  seamlessWalkInIds = null,
  extraDrivableCars = null
} = {}) {
  if (!CANNON || typeof CANNON.World !== "function") {
    throw new Error("createBrooklynPhysicsWorld requires a valid cannon-es module instance.");
  }
  if (!worldData || typeof worldData !== "object") {
    throw new Error("createBrooklynPhysicsWorld requires worldData.");
  }

  const world = new CANNON.World();
  world.gravity.set(0, -9.82, 0);
  world.allowSleep = false;

  const defaultMat = new CANNON.Material("mulyon-default");
  const slipMat = new CANNON.Material("mulyon-slip");
  world.addContactMaterial(new CANNON.ContactMaterial(defaultMat, slipMat, {
    friction: 0,
    restitution: 0
  }));
  world.addContactMaterial(new CANNON.ContactMaterial(defaultMat, defaultMat, {
    friction: 0.25,
    restitution: 0
  }));

  const groundBody = new CANNON.Body({
    mass: 0,
    type: CANNON.Body.STATIC,
    material: defaultMat
  });
  groundBody.addShape(new CANNON.Plane());
  groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(groundBody);

  const exteriorBounds = worldData.movementBounds || { minX: -12.8, maxX: 12.8, minZ: -44, maxZ: 26 };
  const resolvedPathSpec = avenuePathSpec === undefined
    ? createAvenuePathSpec(worldData.street)
    : avenuePathSpec;
  const hasSibling = Boolean(parallelEnabled && siblingData && siblingData.street && Array.isArray(siblingData.buildings));
  const siblingBaseBounds = hasSibling
    ? (siblingData.movementBounds || { minX: -12.8, maxX: 12.8, minZ: -44, maxZ: 26 })
    : null;
  const siblingBounds = siblingBaseBounds
    ? {
        minX: parallelOffsetX + siblingBaseBounds.minX,
        maxX: parallelOffsetX + siblingBaseBounds.maxX,
        minZ: siblingBaseBounds.minZ,
        maxZ: siblingBaseBounds.maxZ
      }
    : null;
  const homes = Array.isArray(worldData.homes) ? worldData.homes : [];
  const portals = Array.isArray(worldData.portals) ? worldData.portals : [];
  const seamlessWalkInSet = new Set(
    seamlessWalkInIds instanceof Set
      ? seamlessWalkInIds
      : (Array.isArray(seamlessWalkInIds) ? seamlessWalkInIds : [])
  );
  const seamlessRooms = new Map();
  const walkableSurfaces = [];
  const dynamicColliders = new Map();
  let currentFeetY = 0;
  for (const bld of worldData?.buildings || []) {
    if (!seamlessWalkInSet.has(bld.id)) continue;
    const [bx, bz] = bld.position;
    const [bw, , bd] = bld.size;
    seamlessRooms.set(bld.id, {
      buildingId: bld.id,
      minX: bx - bw * 0.5,
      maxX: bx + bw * 0.5,
      minZ: bz - bd * 0.5,
      maxZ: bz + bd * 0.5,
      floorY: 0.19
    });
  }
  const primaryCol = collectExteriorColliders(worldData, {
    offsetX: 0,
    openAlleySide: parallelEnabled ? "right" : "",
    includeHeroCar: true,
    seamlessWalkInSet
  });
  const siblingCol = hasSibling
    ? collectExteriorColliders(siblingData, {
        offsetX: parallelOffsetX,
        openAlleySide: "left",
        includeHeroCar: false
      })
    : { colliders: [], heroCarData: null };
  const isGreenpointPrimary = String(worldData?.id || "").includes("greenpoint");
  const propGlbColliders = getBrooklynPropColliders({
    parallelOffsetX,
    isGreenpointPrimary,
    includeAlley: hasSibling
  }).map(p => ({
    minX: p.x - p.halfX,
    maxX: p.x + p.halfX,
    minZ: p.z - p.halfZ,
    maxZ: p.z + p.halfZ,
    height: p.height,
    kind: p.kind
  }));
  const exteriorColliders = [...primaryCol.colliders, ...siblingCol.colliders, ...propGlbColliders];
  const heroCarData = primaryCol.heroCarData;
  const pathEvalScratch = {};

  // Build validated inspectable props
  const inspectableProps = [];
  const inspectErrors = worldData.inspectableProps ? validatePropDocument(worldData.inspectableProps) : [];
  if (worldData.inspectableProps && inspectErrors.length === 0) {
    for (const prop of worldData.inspectableProps.props || []) {
      inspectableProps.push(structuredClone(prop));
    }
  }

  const spawnPos = Array.isArray(initialPose?.position)
    ? [...initialPose.position]
    : (Array.isArray(worldData.spawn?.position) ? [...worldData.spawn.position] : [0, PLAYER_EYE_HEIGHT, 18]);
  let playerYaw = isFiniteNumber(initialPose?.yaw)
    ? initialPose.yaw
    : (isFiniteNumber(worldData.spawn?.yaw) ? worldData.spawn.yaw : 0);

  // Player dual-sphere capsule approximation (radius 0.34m)
  const playerBody = new CANNON.Body({
    mass: 75,
    material: slipMat,
    fixedRotation: true,
    linearDamping: 0
  });
  playerBody.addShape(new CANNON.Sphere(PLAYER_RADIUS), new CANNON.Vec3(0, 0.34, 0));
  playerBody.addShape(new CANNON.Sphere(PLAYER_RADIUS), new CANNON.Vec3(0, 1.32, 0));
  playerBody.position.set(spawnPos[0], 0, spawnPos[2]);
  world.addBody(playerBody);

  // Hero drivable sedan rigid body plus optional extra drivable vehicles (e.g. Renault 5 GLBs).
  const drivableCars = [];
  let heroCarBody = null;
  let heroCar = null;
  let heroCarCollider = null;
  let activeCar = null;

  function registerDrivableCar(spec, isHeroSedan = false) {
    if (!spec || !Array.isArray(spec.position)) return null;
    const [cx, , cz] = spec.position;
    const halfWidth = isFiniteNumber(spec.halfWidth) ? spec.halfWidth : CAR_HALF_WIDTH;
    const halfHeight = isFiniteNumber(spec.halfHeight) ? spec.halfHeight : CAR_HALF_HEIGHT;
    const halfLength = isFiniteNumber(spec.halfLength) ? spec.halfLength : CAR_HALF_LENGTH;
    const parkHalfX = isFiniteNumber(spec.parkHalfX) ? spec.parkHalfX : CAR_PARK_HALF_X;
    const parkHalfZ = isFiniteNumber(spec.parkHalfZ) ? spec.parkHalfZ : CAR_PARK_HALF_Z;
    const yaw = isFiniteNumber(spec.yaw) ? spec.yaw : 0;

    if (!isHeroSedan) {
      // Remove the matching static parked-car collider so the drivable body owns this slot.
      for (let i = exteriorColliders.length - 1; i >= 0; i -= 1) {
        const c = exteriorColliders[i];
        if (c.kind !== "parked-car") continue;
        const midX = (c.minX + c.maxX) * 0.5;
        const midZ = (c.minZ + c.maxZ) * 0.5;
        if (Math.hypot(midX - cx, midZ - cz) < 0.5) {
          exteriorColliders.splice(i, 1);
        }
      }
    }

    const carEntry = {
      id: spec.id || (isHeroSedan ? "hero-sedan" : `car-${drivableCars.length}`),
      label: spec.label || (isHeroSedan ? "Sedan" : "Car"),
      position: [cx, 0, cz],
      yaw,
      halfWidth,
      halfHeight,
      halfLength,
      parkHalfX,
      parkHalfZ,
      seatLateral: spec.seatLateral,
      seatHeight: spec.seatHeight,
      seatBack: spec.seatBack,
      isHeroSedan
    };
    const collider = {
      minX: cx - parkHalfX,
      maxX: cx + parkHalfX,
      minZ: cz - parkHalfZ,
      maxZ: cz + parkHalfZ,
      height: halfHeight * 2.2,
      kind: isHeroSedan ? "hero-car" : "drivable-car",
      id: carEntry.id
    };
    const body = new CANNON.Body({
      mass: 0,
      type: CANNON.Body.STATIC,
      material: defaultMat
    });
    body.addShape(new CANNON.Box(new CANNON.Vec3(halfWidth, halfHeight, halfLength)));
    body.position.set(cx, halfHeight, cz);
    body.quaternion.setFromEuler(0, -yaw, 0);
    world.addBody(body);

    const record = { ...carEntry, collider, body };
    drivableCars.push(record);
    return record;
  }

  if (heroCarData) {
    const heroRecord = registerDrivableCar(heroCarData, true);
    heroCar = heroRecord;
    heroCarCollider = heroRecord.collider;
    heroCarBody = heroRecord.body;
  }
  if (Array.isArray(extraDrivableCars)) {
    for (const extra of extraDrivableCars) {
      registerDrivableCar(extra, false);
    }
  }

  // Inspectable prop static bodies (home anchor)
  const propBodies = new Map();
  const propColliders = new Map();
  for (const prop of inspectableProps) {
    const home = prop.home.position;
    const bounds = prop.inspect.bounds;
    const body = new CANNON.Body({
      mass: 0,
      type: CANNON.Body.STATIC,
      material: defaultMat
    });
    body.addShape(new CANNON.Box(new CANNON.Vec3(bounds.width * 0.5, bounds.height * 0.5, bounds.depth * 0.5)));
    body.position.set(home.x, home.y + bounds.height * 0.5, home.z);
    if (isFiniteNumber(prop.home.rotationY)) {
      body.quaternion.setFromEuler(0, (prop.home.rotationY * Math.PI) / 180, 0);
    }
    world.addBody(body);
    propBodies.set(prop.propId, body);
    propColliders.set(prop.propId, {
      minX: home.x - bounds.width * 0.5,
      maxX: home.x + bounds.width * 0.5,
      minZ: home.z - bounds.depth * 0.5,
      maxZ: home.z + bounds.depth * 0.5,
      height: bounds.height,
      kind: "inspect-prop",
      id: prop.propId
    });
  }

  let mode = "exterior";
  let activeHome = null;
  let exteriorSavedPose = null;
  let activeStaticBodies = [];
  let activeColliders = [];
  let activeBounds = exteriorBounds;
  let transitionGuard = createTransitionGuardState();
  let lastReleaseEvent = null;
  let disposed = false;

  let driving = {
    active: false,
    carState: heroCar ? createCarState({ x: heroCar.position[0], z: heroCar.position[2], yaw: heroCar.yaw }) : null,
    speed: 0,
    steerAngle: 0,
    blocked: false
  };

  let inspect = {
    active: false,
    propId: null,
    pitch: 0,
    yaw: 0,
    rawPitch: 0,
    rawYaw: 0,
    limits: null
  };

  function clearActiveStaticBodies() {
    for (const body of activeStaticBodies) {
      world.removeBody(body);
    }
    activeStaticBodies = [];
  }

  function addPerimeterWalls(bounds, height = 5, { openPlusZ = false, openEastAlley = false } = {}) {
    const t = 1;
    const walls = [
      { minX: bounds.minX - t, maxX: bounds.minX, minZ: bounds.minZ - t, maxZ: bounds.maxZ + t },
      { minX: bounds.minX - t, maxX: bounds.maxX + t, minZ: bounds.minZ - t, maxZ: bounds.minZ }
    ];
    if (openEastAlley) {
      // Two real openings on the east wall: the mid-block alley and the wide
      // rear connector street behind the end buildings.
      const gaps = [
        [PARALLEL_ALLEY.minZ, PARALLEL_ALLEY.maxZ],
        [REAR_CONNECTOR.centerZ - REAR_CONNECTOR.halfWidthZ, REAR_CONNECTOR.centerZ + REAR_CONNECTOR.halfWidthZ]
      ].sort((a, b) => a[0] - b[0]);
      let cursor = bounds.minZ - t;
      for (const [gapMin, gapMax] of gaps) {
        if (gapMin > cursor) {
          walls.push({ minX: bounds.maxX, maxX: bounds.maxX + t, minZ: cursor, maxZ: gapMin });
        }
        cursor = Math.max(cursor, gapMax);
      }
      if (cursor < bounds.maxZ + t) {
        walls.push({ minX: bounds.maxX, maxX: bounds.maxX + t, minZ: cursor, maxZ: bounds.maxZ + t });
      }
    } else {
      walls.push({ minX: bounds.maxX, maxX: bounds.maxX + t, minZ: bounds.minZ - t, maxZ: bounds.maxZ + t });
    }
    if (openPlusZ) {
      walls.push({ minX: bounds.minX - t, maxX: -6.2, minZ: bounds.maxZ, maxZ: bounds.maxZ + t });
      walls.push({ minX: 6.2, maxX: bounds.maxX + t, minZ: bounds.maxZ, maxZ: bounds.maxZ + t });
    } else {
      walls.push({ minX: bounds.minX - t, maxX: bounds.maxX + t, minZ: bounds.maxZ, maxZ: bounds.maxZ + t });
    }
    for (const w of walls) {
      const b = createStaticBoxBody(CANNON, defaultMat, { ...w, maxY: height });
      world.addBody(b);
      activeStaticBodies.push(b);
    }
  }

  function rebuildActiveStaticBodies() {
    clearActiveStaticBodies();
    if (mode === "exterior") {
      activeBounds = exteriorBounds;
      activeColliders = [
        ...exteriorColliders,
        ...drivableCars
          .filter(car => !(driving.active && activeCar === car))
          .map(car => car.collider),
        ...propColliders.values(),
        ...dynamicColliders.values()
      ];
      addPerimeterWalls(activeBounds, 8, {
        openPlusZ: Boolean(resolvedPathSpec),
        openEastAlley: hasSibling
      });
      for (const c of exteriorColliders) {
        const b = createStaticBoxBody(CANNON, defaultMat, {
          minX: c.minX,
          maxX: c.maxX,
          minZ: c.minZ,
          maxZ: c.maxZ,
          minY: Number.isFinite(c.minY) ? c.minY : 0,
          maxY: Number.isFinite(c.maxY) ? c.maxY : (c.height || 4)
        });
        world.addBody(b);
        activeStaticBodies.push(b);
      }
      for (const car of drivableCars) {
        if (car.body && !world.bodies.includes(car.body)) world.addBody(car.body);
      }
      for (const pb of propBodies.values()) {
        if (!world.bodies.includes(pb)) world.addBody(pb);
      }
    } else {
      const interior = collectInteriorColliders(activeHome);
      activeBounds = interior.movementBounds;
      activeColliders = interior.colliders;
      addPerimeterWalls(activeBounds, interior.roomHeight + 1);
      for (const c of interior.colliders) {
        const b = createStaticBoxBody(CANNON, defaultMat, {
          minX: c.minX,
          maxX: c.maxX,
          minZ: c.minZ,
          maxZ: c.maxZ,
          maxY: c.height || interior.roomHeight
        });
        world.addBody(b);
        activeStaticBodies.push(b);
      }
      for (const car of drivableCars) {
        if (car.body && world.bodies.includes(car.body)) world.removeBody(car.body);
      }
      for (const pb of propBodies.values()) {
        if (world.bodies.includes(pb)) world.removeBody(pb);
      }
    }
  }

  rebuildActiveStaticBodies();

  function isInWalkableExteriorEnvelope(x, z, radius = PLAYER_RADIUS, isCar = false) {
    const inPrimary = x >= activeBounds.minX && x <= activeBounds.maxX && z >= activeBounds.minZ && z <= activeBounds.maxZ;
    if (inPrimary) return true;
    if (hasSibling && siblingBounds) {
      if (x >= siblingBounds.minX && x <= siblingBounds.maxX && z >= siblingBounds.minZ && z <= siblingBounds.maxZ) {
        return true;
      }
      if (!isCar && isInParallelAlley(x, z, radius)) {
        return true;
      }
    }
    // Rear cross street bridges the gap between both parallel avenues.
    if (hasSibling && isInRearConnector(x, z, radius)) {
      return true;
    }
    if (resolvedPathSpec && z > activeBounds.maxZ - 0.5) {
      // Short straight apron connecting maxZ (e.g. 26) to the curve startZ (27.5).
      const halfW = isCar ? (resolvedPathSpec.driveHalfWidth || AVENUE_DRIVE_HALF) : (resolvedPathSpec.walkHalfWidth || AVENUE_WALK_HALF);
      if (z <= resolvedPathSpec.startZ + 0.5 && Math.abs(x) <= halfW) return true;
      const ev = evaluateAvenuePath(x, z, resolvedPathSpec, { halfWidth: halfW, out: pathEvalScratch });
      if (ev.inside) return true;
    }
    return false;
  }

  function resolveWalkableSurfaceY(x, z, refFeetY = currentFeetY) {
    let bestY = null;
    let bestDiff = Infinity;
    for (let i = 0; i < walkableSurfaces.length; i += 1) {
      const s = walkableSurfaces[i];
      if (!s) continue;
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      let sy = s.y;
      if (s.kind === "ramp") {
        const coord = s.axis === "z" ? z : x;
        const span = s.endCoord - s.startCoord;
        const t = Math.abs(span) > 1e-6 ? clamp((coord - s.startCoord) / span, 0, 1) : 0;
        sy = s.startY + (s.endY - s.startY) * t;
      }
      if (!Number.isFinite(sy)) continue;
      const minAllow = Number.isFinite(s.entryMinY) ? s.entryMinY : sy - 0.85;
      const maxAllow = Number.isFinite(s.entryMaxY) ? s.entryMaxY : sy + 0.85;
      if (refFeetY < minAllow || refFeetY > maxAllow) continue;
      const diff = Math.abs(sy - refFeetY);
      if (diff <= 0.95 && diff < bestDiff) {
        bestDiff = diff;
        bestY = sy;
      }
    }
    return bestY;
  }

  function resolveSurfaceY(x, z, refFeetY = currentFeetY) {
    if (mode !== "exterior") return 0;
    const elevated = resolveWalkableSurfaceY(x, z, refFeetY);
    if (elevated !== null) return elevated;
    for (const room of seamlessRooms.values()) {
      if (x > room.minX && x < room.maxX && z > room.minZ && z < room.maxZ) {
        if (room.floorY > 0.5 && Math.abs(refFeetY - room.floorY) > 1.2) continue;
        return room.floorY;
      }
    }
    if (hasSibling && isInRearConnector(x, z, 0)) return REAR_CONNECTOR.surfaceY;
    if (hasSibling) {
      if (isInParallelAlley(x, z, 0)) return 0.18;
      if (x >= parallelOffsetX * 0.5 && siblingData?.street) {
        return getStreetSurfaceY(siblingData, x - parallelOffsetX, z);
      }
    }
    if (resolvedPathSpec && z > activeBounds.maxZ + 0.1) {
      const ev = evaluateAvenuePath(x, z, resolvedPathSpec, { halfWidth: resolvedPathSpec.walkHalfWidth, out: pathEvalScratch });
      if (ev.inside) return ev.surfaceY;
    }
    return getStreetSurfaceY(worldData, x, z);
  }

  function playerEyeYForSurface(surfaceY) {
    return surfaceY > 0.35 ? surfaceY + PLAYER_EYE_HEIGHT : PLAYER_EYE_HEIGHT;
  }

  let frameSolidPeople = null;
  function isBlocked(x, z, radius = PLAYER_RADIUS, patrolPeople = null, solidPeople = null, refFeetY = currentFeetY) {
    if (mode === "exterior") {
      if (!isInWalkableExteriorEnvelope(x, z, radius, false)) return true;
    } else if (x < activeBounds.minX || x > activeBounds.maxX || z < activeBounds.minZ || z > activeBounds.maxZ) {
      return true;
    }
    const bodyMinY = refFeetY + 0.22;
    const bodyMaxY = refFeetY + 1.72;
    for (const c of activeColliders) {
      const cMinY = Number.isFinite(c.minY) ? c.minY : 0;
      const cMaxY = Number.isFinite(c.maxY) ? c.maxY : (Number.isFinite(c.height) ? c.height : 4);
      if (cMaxY <= bodyMinY || cMinY >= bodyMaxY) continue;
      if (x > c.minX - radius && x < c.maxX + radius && z > c.minZ - radius && z < c.maxZ + radius) {
        return true;
      }
    }
    if (mode === "exterior" && refFeetY < 1.2 && Array.isArray(patrolPeople)) {
      for (const p of patrolPeople) {
        const nextDist = Math.hypot(x - p.currentX, z - p.currentZ);
        const currDist = Math.hypot(playerBody.position.x - p.currentX, playerBody.position.z - p.currentZ);
        if (nextDist < 0.46 && nextDist < currDist) return true;
      }
    }
    const solids = solidPeople || frameSolidPeople;
    if (mode === "exterior" && refFeetY < 1.2 && Array.isArray(solids)) {
      for (const s of solids) {
        if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.z)) continue;
        const minDist = Number.isFinite(s.radius) ? s.radius : 0.5;
        const nextDist = Math.hypot(x - s.x, z - s.z);
        const currDist = Math.hypot(playerBody.position.x - s.x, playerBody.position.z - s.z);
        if (nextDist < minDist && nextDist < currDist) return true;
      }
    }
    return false;
  }

  function isCarBlocked(x, z, yaw, carOverride = null) {
    const car = carOverride || activeCar || heroCar;
    const hw = car?.halfWidth ?? CAR_HALF_WIDTH;
    const hl = car?.halfLength ?? CAR_HALF_LENGTH;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const checkList = [
      ...exteriorColliders,
      ...drivableCars.filter(c => c !== car).map(c => c.collider),
      ...propColliders.values()
    ];
    const corners = [
      [-hw, -hl],
      [hw, -hl],
      [-hw, hl],
      [hw, hl],
      [0, 0]
    ];
    for (const [lx, lz] of corners) {
      const wx = x + lx * cos - lz * sin;
      const wz = z + lx * sin + lz * cos;
      if (!isInWalkableExteriorEnvelope(wx, wz, 0.1, true)) {
        return true;
      }
      for (const c of checkList) {
        if (wx > c.minX - 0.1 && wx < c.maxX + 0.1 && wz > c.minZ - 0.1 && wz < c.maxZ + 0.1) {
          return true;
        }
      }
    }
    return false;
  }

  function getDriverSeat(carOverride = null) {
    const car = carOverride || activeCar || heroCar;
    if (!car) return [playerBody.position.x, 1.22, playerBody.position.z];
    const yaw = car.yaw;
    const rightX = Math.cos(yaw);
    const rightZ = Math.sin(yaw);
    const forwardX = Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    const seatLateral = car.isHeroSedan === false ? (car.seatLateral ?? 0.31) : 0.35;
    const seatHeight = Number.isFinite(car.seatHeight) ? car.seatHeight : 1.22;
    const seatBack = Number.isFinite(car.seatBack) ? car.seatBack : 0.12;
    return [
      car.position[0] - rightX * seatLateral - forwardX * seatBack,
      seatHeight,
      car.position[2] - rightZ * seatLateral - forwardZ * seatBack
    ];
  }

  function crossedHomeDoor(fromX, fromZ, toX, toZ) {
    if (currentFeetY > 1.2) return null;
    const dx = toX - fromX;
    if (!dx) return null;
    for (const home of homes) {
      if (seamlessWalkInSet.has(home.buildingId)) continue;
      const movingInside = home.entryDirection < 0 ? dx < 0 : dx > 0;
      if (!movingInside) continue;
      const progress = (home.entryPlaneX - fromX) / dx;
      if (progress < 0 || progress > 1) continue;
      const zAtDoor = fromZ + (toZ - fromZ) * progress;
      if (Math.abs(zAtDoor - home.doorCenterZ) <= home.doorwayWidth * 0.5 - PLAYER_RADIUS) {
        return home;
      }
    }
    return null;
  }

  function crossedHomeExit(fromX, fromZ, toX, toZ) {
    if (!activeHome || toZ <= fromZ) return false;
    const plane = activeHome.interior.exitPlaneZ;
    if (fromZ >= plane || toZ < plane) return false;
    const progress = (plane - fromZ) / (toZ - fromZ);
    const xAtDoor = fromX + (toX - fromX) * progress;
    return Math.abs(xAtDoor) <= activeHome.doorwayWidth * 0.5 - PLAYER_RADIUS;
  }

  function crossedWorldPortal(fromX, fromZ, toX, toZ) {
    const dz = toZ - fromZ;
    if (!dz) return null;
    for (const portal of portals) {
      if (parallelEnabled && isStreetToStreetBrooklynPortal(portal)) continue;
      const pos2 = Array.isArray(portal.position) ? portal.position : [0, 0];
      const pz = pos2.length === 3 ? pos2[2] : pos2[1];
      const px = pos2[0];
      const dir = portal.direction === -1 || portal.direction === 1 ? portal.direction : 1;
      const movingThrough = dir < 0 ? dz < 0 : dz > 0;
      if (!movingThrough) continue;
      const progress = (pz - fromZ) / dz;
      if (progress < 0 || progress > 1) continue;
      const xAtPortal = fromX + (toX - fromX) * progress;
      if (Math.abs(xAtPortal - px) <= (portal.width ?? 2.8) * 0.5 - PLAYER_RADIUS) {
        return portal;
      }
    }
    return null;
  }

  function enterHome(home, nowMs = 0) {
    if (disposed || !home || driving.active) return null;
    const eyeY = PLAYER_EYE_HEIGHT;
    exteriorSavedPose = getHomeExteriorExitPose(home, {
      height: eyeY,
      isBlocked: (x, z) => isBlocked(x, z)
    });
    mode = "interior";
    activeHome = home;
    rebuildActiveStaticBodies();
    const interiorPose = getHomeInteriorSpawnPose(home);
    playerBody.position.set(interiorPose.position[0], 0, interiorPose.position[2]);
    playerBody.velocity.set(0, 0, 0);
    playerYaw = interiorPose.yaw;
    transitionGuard = armTransitionGuard(
      transitionGuard,
      {
        mode: "interior",
        triggerKind: "home-exit",
        triggerId: home.id,
        planeAxis: "z",
        planeCoord: home.interior.exitPlaneZ,
        crossCoord: 0,
        crossHalfWidth: (home.doorwayWidth || 1.45) * 0.5
      },
      nowMs
    );
    return {
      home,
      position: [...interiorPose.position],
      yaw: interiorPose.yaw,
      pitch: interiorPose.pitch ?? 0
    };
  }

  function exitHome(nowMs = 0) {
    if (disposed || mode !== "interior") return null;
    const exited = activeHome;
    // Interior yaw 0 faces into the room (-Z); yaw near PI faces the exit door (+Z).
    // Backing out means the player is facing into the room as they cross the exit.
    const facing = Math.cos(playerYaw) > 0 ? "inward" : "outward";
    mode = "exterior";
    activeHome = null;
    rebuildActiveStaticBodies();
    const exitPose = exited
      ? getHomeExteriorExitPose(exited, {
        height: PLAYER_EYE_HEIGHT,
        isBlocked: (x, z) => isBlocked(x, z),
        facing
      })
      : (exteriorSavedPose || { position: [...spawnPos], yaw: playerYaw, pitch: 0 });
    exteriorSavedPose = null;
    playerBody.position.set(exitPose.position[0], 0, exitPose.position[2]);
    playerBody.velocity.set(0, 0, 0);
    playerYaw = exitPose.yaw;
    if (exited) {
      transitionGuard = armTransitionGuard(
        transitionGuard,
        {
          mode: "exterior",
          triggerKind: "home-enter",
          triggerId: exited.id,
          planeAxis: "x",
          planeCoord: exited.entryPlaneX,
          crossCoord: exited.doorCenterZ,
          crossHalfWidth: (exited.doorwayWidth || 1.45) * 0.5
        },
        nowMs
      );
    }
    return {
      exitedHome: exited,
      position: [...exitPose.position],
      yaw: exitPose.yaw,
      pitch: exitPose.pitch ?? 0
    };
  }

  function enterCar(carId = null) {
    if (disposed || mode !== "exterior" || driving.active || inspect.active) return null;
    const target = carId
      ? drivableCars.find(c => c.id === carId) || null
      : (heroCar || drivableCars[0] || null);
    if (!target) return null;
    activeCar = target;
    driving = {
      active: true,
      carState: createCarState({ x: target.position[0], z: target.position[2], yaw: target.yaw }),
      speed: 0,
      steerAngle: 0,
      blocked: false
    };
    if (target.body) {
      target.body.type = CANNON.Body.KINEMATIC;
      target.body.collisionResponse = false;
      target.body.velocity.set(0, 0, 0);
      target.body.angularVelocity.set(0, 0, 0);
    }
    activeColliders = activeColliders.filter(c => c !== target.collider);
    playerBody.velocity.set(0, 0, 0);
    const seat = getDriverSeat(target);
    return {
      active: true,
      vehicleId: target.id,
      position: seat,
      yaw: target.yaw,
      pitch: 0
    };
  }

  function exitCar() {
    const car = activeCar || heroCar;
    if (disposed || !car || !driving.active) return null;
    const cos = Math.cos(car.yaw);
    const sin = Math.sin(car.yaw);
    const sideExit = car.halfWidth + 0.6;
    const endExit = car.halfLength + 0.6;
    const candidates = [
      [sideExit, 0],
      [-sideExit, 0],
      [0, endExit],
      [0, -endExit]
    ].map(([lx, lz]) => [
      car.position[0] + lx * cos - lz * sin,
      car.position[2] + lx * sin + lz * cos
    ]);
    const clear = candidates.find(([x, z]) => !isBlocked(x, z));
    if (!clear) return { ok: false, reason: "No clear space to step out of the car." };

    if (car.collider) {
      car.collider.minX = car.position[0] - car.parkHalfX;
      car.collider.maxX = car.position[0] + car.parkHalfX;
      car.collider.minZ = car.position[2] - car.parkHalfZ;
      car.collider.maxZ = car.position[2] + car.parkHalfZ;
    }
    if (car.body) {
      car.body.type = CANNON.Body.STATIC;
      car.body.collisionResponse = true;
      car.body.velocity.set(0, 0, 0);
      car.body.position.set(car.position[0], car.halfHeight, car.position[2]);
      car.body.quaternion.setFromEuler(0, -car.yaw, 0);
    }
    activeCar = null;
    driving = {
      active: false,
      carState: createCarState({ x: car.position[0], z: car.position[2], yaw: car.yaw }),
      speed: 0,
      steerAngle: 0,
      blocked: false
    };
    rebuildActiveStaticBodies();
    const surfaceY = getStreetSurfaceY(worldData, clear[0], clear[1]);
    playerBody.position.set(clear[0], 0, clear[1]);
    playerBody.velocity.set(0, 0, 0);
    return {
      ok: true,
      vehicleId: car.id,
      position: [clear[0], PLAYER_EYE_HEIGHT + surfaceY * 0.25, clear[1]],
      yaw: playerYaw
    };
  }

  function stepDriving(delta, rawInput = {}) {
    const car = activeCar || heroCar;
    if (disposed || !car || !driving.active) return null;
    const dt = clamp(isFiniteNumber(delta) ? delta : 0, 0, 0.05);
    const ctrl = normalizeControlInput(rawInput, { event: rawInput?.event });
    if (rawInput?.event === "blur" || rawInput?.event === "pointercancel" || rawInput?.event === "visibilitychange") {
      releaseControls(rawInput.event);
      return {
        vehicleId: car.id,
        x: car.position[0],
        y: car.position[1],
        z: car.position[2],
        yaw: car.yaw,
        speed: 0,
        steer: 0,
        steerAngle: 0,
        driverSeat: getDriverSeat(car),
        blocked: driving.blocked
      };
    }

    const previousYaw = driving.carState.yaw;
    const stepped = stepCarState(
      driving.carState,
      { throttle: ctrl.throttle, steer: ctrl.steer },
      dt
    );
    if (stepped.speed !== 0 && isCarBlocked(stepped.x, stepped.z, stepped.yaw, car)) {
      driving.carState = { ...driving.carState, speed: 0 };
      driving.blocked = true;
    } else {
      driving.carState = stepped;
      driving.blocked = false;
    }
    car.position = [driving.carState.x, 0, driving.carState.z];
    car.yaw = driving.carState.yaw;
    driving.speed = driving.carState.speed;
    driving.steerAngle = driving.carState.steer * 1.1;

    if (car.body) {
      car.body.position.set(car.position[0], car.halfHeight, car.position[2]);
      car.body.quaternion.setFromEuler(0, -car.yaw, 0);
      car.body.velocity.set(
        Math.sin(car.yaw) * driving.speed,
        0,
        -Math.cos(car.yaw) * driving.speed
      );
    }
    const driverSeat = getDriverSeat(car);
    playerBody.position.set(driverSeat[0], 0, driverSeat[2]);
    playerBody.velocity.set(0, 0, 0);
    if (dt > 0) world.step(1 / 60, dt, 4);

    return {
      vehicleId: car.id,
      x: car.position[0],
      y: car.position[1],
      z: car.position[2],
      yaw: car.yaw,
      yawDelta: car.yaw - previousYaw,
      speed: driving.speed,
      steer: driving.carState.steer,
      steerAngle: driving.steerAngle,
      driverSeat,
      blocked: driving.blocked
    };
  }

  function beginInspectProp(propId, playerPosition = null) {
    if (disposed || mode !== "exterior" || driving.active) return { ok: false, reason: "Cannot inspect now." };
    const prop = inspectableProps.find(candidate => candidate.propId === propId);
    if (!prop) return { ok: false, reason: "Unknown prop." };
    const pos = playerPosition || { x: playerBody.position.x, y: PLAYER_EYE_HEIGHT, z: playerBody.position.z };
    const inspection = resolvePropInspection(prop, pos);
    if (!inspection.ok || !inspection.inRange) {
      return { ok: false, reason: "Out of range.", inspection };
    }
    const body = propBodies.get(propId);
    if (body) body.collisionResponse = false;
    inspect = {
      active: true,
      propId: inspection.propId,
      pitch: 0,
      yaw: 0,
      rawPitch: 0,
      rawYaw: 0,
      limits: inspection.rotationLimits
    };
    playerBody.velocity.set(0, 0, 0);
    return { ok: true, prop, inspection, inspect: { ...inspect } };
  }

  function rotateInspectProp(pitchDeltaDegrees, yawDeltaDegrees) {
    if (!inspect.active || !inspect.limits) return null;
    const next = stepInspectRotation(
      { pitch: inspect.rawPitch, yaw: inspect.rawYaw },
      inspect.limits,
      pitchDeltaDegrees,
      yawDeltaDegrees
    );
    inspect.rawPitch = next.rawPitch;
    inspect.rawYaw = next.rawYaw;
    inspect.pitch = (next.pitch * Math.PI) / 180;
    inspect.yaw = (next.yaw * Math.PI) / 180;
    return { ...inspect, snappedPitchDeg: next.pitch, snappedYawDeg: next.yaw };
  }

  function endInspectProp() {
    if (!inspect.active) return null;
    const prop = inspectableProps.find(candidate => candidate.propId === inspect.propId) || null;
    const body = propBodies.get(inspect.propId);
    if (body && prop) {
      const home = prop.home.position;
      const bounds = prop.inspect.bounds;
      body.collisionResponse = true;
      body.position.set(home.x, home.y + bounds.height * 0.5, home.z);
      body.quaternion.setFromEuler(0, ((prop.home.rotationY || 0) * Math.PI) / 180, 0);
    }
    inspect = { active: false, propId: null, pitch: 0, yaw: 0, rawPitch: 0, rawYaw: 0, limits: null };
    return prop;
  }

  function stepPlayer(delta, options = {}) {
    const prevSolids = frameSolidPeople;
    frameSolidPeople = options && Array.isArray(options.solidPeople) ? options.solidPeople : null;
    try {
      return stepPlayerInner(delta, options);
    } finally {
      frameSolidPeople = prevSolids;
    }
  }

  function stepPlayerInner(delta, { forward = 0, strafe = 0, sprint = false, yaw = playerYaw, patrolPeople = null, nowMs = 0, event = null } = {}) {
    if (disposed) return null;
    if (event === "blur" || event === "pointercancel" || event === "visibilitychange") {
      releaseControls(event);
    }
    playerYaw = isFiniteNumber(yaw) ? yaw : playerYaw;
    const dt = clamp(isFiniteNumber(delta) ? delta : 0, 0, 0.05);
    if (inspect.active) {
      const surfaceY = mode === "exterior" ? getStreetSurfaceY(worldData, playerBody.position.x, playerBody.position.z) : 0;
      return {
        position: [playerBody.position.x, PLAYER_EYE_HEIGHT, playerBody.position.z],
        velocity: [0, 0, 0],
        surfaceY,
        transition: null
      };
    }

    const fromX = playerBody.position.x;
    const fromZ = playerBody.position.z;
    transitionGuard = stepTransitionGuard(transitionGuard, {
      mode,
      position: [fromX, PLAYER_EYE_HEIGHT, fromZ]
    });

    const speed = sprint ? 8 : 4;
    const clampedForward = clamp(isFiniteNumber(forward) ? forward : 0, -1, 1);
    const clampedStrafe = clamp(isFiniteNumber(strafe) ? strafe : 0, -1, 1);
    const mag = Math.hypot(clampedForward, clampedStrafe);
    const nf = mag > 1 ? clampedForward / mag : clampedForward;
    const ns = mag > 1 ? clampedStrafe / mag : clampedStrafe;

    const targetVx = (Math.sin(playerYaw) * nf + Math.cos(playerYaw) * ns) * speed;
    const targetVz = (-Math.cos(playerYaw) * nf + Math.sin(playerYaw) * ns) * speed;
    const smoothing = 1 - Math.exp(-12 * dt);

    const nextVx = playerBody.velocity.x + (targetVx - playerBody.velocity.x) * smoothing;
    const nextVz = playerBody.velocity.z + (targetVz - playerBody.velocity.z) * smoothing;
    const predX = fromX + nextVx * dt;
    const predZ = fromZ + nextVz * dt;

    // Check doorway/portal transitions before clamping against wall planes
    if (mode === "exterior") {
      const home = crossedHomeDoor(fromX, fromZ, predX, predZ);
      if (home && isTransitionAllowed(transitionGuard, { mode: "exterior", triggerKind: "home-enter", triggerId: home.id, position: [fromX, PLAYER_EYE_HEIGHT, fromZ] }, nowMs)) {
        const entered = enterHome(home, nowMs);
        return {
          position: entered.position,
          velocity: [0, 0, 0],
          surfaceY: 0,
          transition: { kind: "home-enter", target: home, pose: entered }
        };
      }
      const portal = crossedWorldPortal(fromX, fromZ, predX, predZ);
      if (portal && isTransitionAllowed(transitionGuard, { mode: "exterior", triggerKind: "portal", triggerId: portal.id, position: [fromX, PLAYER_EYE_HEIGHT, fromZ] }, nowMs)) {
        playerBody.velocity.set(0, 0, 0);
        return {
          position: [fromX, PLAYER_EYE_HEIGHT, fromZ],
          velocity: [0, 0, 0],
          surfaceY: getStreetSurfaceY(worldData, fromX, fromZ),
          transition: { kind: "portal", target: portal }
        };
      }
    } else if (crossedHomeExit(fromX, fromZ, predX, predZ)) {
      if (isTransitionAllowed(transitionGuard, { mode: "interior", triggerKind: "home-exit", triggerId: activeHome.id, position: [fromX, PLAYER_EYE_HEIGHT, fromZ] }, nowMs)) {
        const exited = exitHome(nowMs);
        return {
          position: exited.position,
          velocity: [0, 0, 0],
          surfaceY: getStreetSurfaceY(worldData, exited.position[0], exited.position[2]),
          transition: { kind: "home-exit", target: exited.exitedHome, pose: exited }
        };
      }
    }

    // Apply axis-separated wall safety + cannon-es solver step
    let applyVx = nextVx;
    let applyVz = nextVz;
    if (isBlocked(predX, fromZ, PLAYER_RADIUS, patrolPeople)) applyVx = 0;
    if (isBlocked(fromX, predZ, PLAYER_RADIUS, patrolPeople)) applyVz = 0;
    if (applyVx !== 0 && applyVz !== 0 && isBlocked(predX, predZ, PLAYER_RADIUS, patrolPeople)) {
      if (Math.abs(applyVx) >= Math.abs(applyVz)) applyVz = 0;
      else applyVx = 0;
    }

    // Keep cannon-es capsule vertically aligned with the active floor/stair
    // surface so ground-floor partitions (e.g. col_stair_partition maxY=3.42)
    // never block the player on the 2nd-floor landing or apartment doorway.
    playerBody.position.y = currentFeetY;
    playerBody.velocity.y = 0;
    playerBody.velocity.x = applyVx;
    playerBody.velocity.z = applyVz;
    if (dt > 0) world.step(1 / 60, dt, 4);

    // Keep player grounded and inside active bounds (including curve & parallel alley).
    let finalX = playerBody.position.x;
    let finalZ = playerBody.position.z;
    if (mode !== "exterior") {
      finalX = clamp(finalX, activeBounds.minX, activeBounds.maxX);
      finalZ = clamp(finalZ, activeBounds.minZ, activeBounds.maxZ);
    } else if (!isInWalkableExteriorEnvelope(finalX, finalZ, PLAYER_RADIUS, false)) {
      if (resolvedPathSpec && finalZ > activeBounds.maxZ - 0.5) {
        const ev = evaluateAvenuePath(finalX, finalZ, resolvedPathSpec, { halfWidth: resolvedPathSpec.walkHalfWidth, out: pathEvalScratch });
        finalX = ev.clampedX;
        finalZ = ev.clampedZ;
      } else {
        finalX = clamp(finalX, activeBounds.minX, hasSibling && siblingBounds ? siblingBounds.maxX : activeBounds.maxX);
        finalZ = clamp(finalZ, activeBounds.minZ, activeBounds.maxZ);
      }
    }
    if (finalX !== playerBody.position.x) {
      playerBody.position.x = finalX;
      playerBody.velocity.x = 0;
    }
    if (finalZ !== playerBody.position.z) {
      playerBody.position.z = finalZ;
      playerBody.velocity.z = 0;
    }

    const surfaceY = resolveSurfaceY(finalX, finalZ, currentFeetY);
    currentFeetY = surfaceY > 0.35 ? surfaceY : 0;
    playerBody.position.y = currentFeetY;
    playerBody.velocity.y = 0;
    const eyeY = playerEyeYForSurface(surfaceY);
    return {
      position: [finalX, eyeY, finalZ],
      velocity: [playerBody.velocity.x, 0, playerBody.velocity.z],
      surfaceY,
      transition: null
    };
  }

  function releaseControls(eventName = "blur") {
    normalizeControlInput({}, { event: eventName });
    lastReleaseEvent = eventName;
    playerBody.velocity.set(0, 0, 0);
    if (driving.carState) {
      driving.carState = { ...driving.carState, speed: 0, steer: 0 };
    }
    driving.speed = 0;
    driving.steerAngle = 0;
    for (const car of drivableCars) {
      if (car.body) {
        car.body.velocity.set(0, 0, 0);
        car.body.angularVelocity.set(0, 0, 0);
      }
    }
  }

  function setPlayerPose(position, yaw = playerYaw) {
    if (!Array.isArray(position)) return;
    const reqY = Number.isFinite(position[1]) ? position[1] : PLAYER_EYE_HEIGHT;
    currentFeetY = reqY > PLAYER_EYE_HEIGHT + 0.35 ? Math.max(0, reqY - PLAYER_EYE_HEIGHT) : 0;
    playerBody.position.set(position[0] ?? 0, currentFeetY, position[2] ?? 0);
    playerBody.velocity.set(0, 0, 0);
    playerYaw = isFiniteNumber(yaw) ? yaw : playerYaw;
    const nearbyReturnPortal = portals.find(candidate => {
      const pos2 = Array.isArray(candidate.position) ? candidate.position : [0, 0];
      const pz = pos2.length === 3 ? pos2[2] : pos2[1];
      return Math.abs(pz - playerBody.position.z) < 6 && Math.abs(pos2[0] - playerBody.position.x) <= (candidate.width ?? 2.8);
    });
    if (nearbyReturnPortal) {
      const pos2 = Array.isArray(nearbyReturnPortal.position) ? nearbyReturnPortal.position : [0, 0];
      const pz = pos2.length === 3 ? pos2[2] : pos2[1];
      transitionGuard = armTransitionGuard(transitionGuard, {
        mode: "exterior",
        triggerKind: "portal",
        triggerId: nearbyReturnPortal.id,
        planeAxis: "z",
        planeCoord: pz,
        crossCoord: pos2[0],
        crossHalfWidth: (nearbyReturnPortal.width ?? 2.8) * 0.5,
        clearance: DEFAULT_PORTAL_LATCH_CLEARANCE
      }, 0);
    }
  }

  function getStats() {
    return {
      version: BROOKLYN_PHYSICS_VERSION,
      bodyCount: world.bodies.length,
      mode,
      activeHomeId: activeHome?.id ?? null,
      driving: Boolean(driving.active),
      carSpeed: driving.speed,
      inspecting: Boolean(inspect.active),
      inspectPropId: inspect.propId,
      lastReleaseEvent,
      playerPosition: [playerBody.position.x, playerEyeYForSurface(currentFeetY), playerBody.position.z],
      playerVelocity: [playerBody.velocity.x, playerBody.velocity.y, playerBody.velocity.z],
      carPosition: activeCar ? [...activeCar.position] : (heroCar ? [...heroCar.position] : null),
      activeVehicleId: activeCar?.id ?? null
    };
  }

  function dispose() {
    if (disposed) return 0;
    disposed = true;
    const removed = world.bodies.length;
    while (world.bodies.length > 0) {
      world.removeBody(world.bodies[0]);
    }
    activeStaticBodies = [];
    activeColliders = [];
    propBodies.clear();
    propColliders.clear();
    walkableSurfaces.length = 0;
    dynamicColliders.clear();
    currentFeetY = 0;
    return removed;
  }

  function setBuildingSmartColliders(buildingId, colliderSpecs, roomMeta = null) {
    if (disposed || typeof buildingId !== "string" || !buildingId) return false;
    seamlessWalkInSet.add(buildingId);
    for (let i = exteriorColliders.length - 1; i >= 0; i -= 1) {
      const entry = exteriorColliders[i];
      if (entry.smartPlaceholder === buildingId || entry.smartSource === buildingId) {
        exteriorColliders.splice(i, 1);
      }
    }
    if (Array.isArray(colliderSpecs)) {
      for (const spec of colliderSpecs) {
        if (!spec || spec.blocksPlayer === false || !spec.aabb) continue;
        // needle-groove.glb places col_rack_side_b inside the 2nd-floor bedroom stairwell (X=7.5..10.9, Z=-11.69..-11.30)
        if (buildingId === "needle-groove" && spec.id === "col_rack_side_b") continue;
        exteriorColliders.push({
          minX: spec.aabb.minX,
          maxX: spec.aabb.maxX,
          minZ: spec.aabb.minZ,
          maxZ: spec.aabb.maxZ,
          minY: Number.isFinite(spec.aabb.minY) ? spec.aabb.minY : 0,
          maxY: Number.isFinite(spec.aabb.maxY) ? spec.aabb.maxY : 4,
          height: spec.aabb.maxY,
          kind: spec.tag || "wall",
          id: spec.id || buildingId,
          smartSource: buildingId
        });
      }
    }
    if (roomMeta && typeof roomMeta === "object") {
      seamlessRooms.set(buildingId, { ...roomMeta, buildingId });
    }
    if (mode === "exterior") rebuildActiveStaticBodies();
    return true;
  }

  function addWalkableSurface(spec) {
    if (!spec || typeof spec !== "object") return false;
    const idx = spec.id ? walkableSurfaces.findIndex(s => s.id === spec.id) : -1;
    if (idx >= 0) walkableSurfaces[idx] = { ...spec };
    else walkableSurfaces.push({ ...spec });
    return true;
  }

  function clearWalkableSurfaces() {
    walkableSurfaces.length = 0;
  }

  function setDynamicCollider(id, aabbOrNull) {
    if (typeof id !== "string" || !id) return false;
    if (!aabbOrNull) {
      if (!dynamicColliders.has(id)) return false;
      dynamicColliders.delete(id);
    } else {
      dynamicColliders.set(id, { ...aabbOrNull, id });
    }
    if (mode === "exterior") {
      activeColliders = [
        ...exteriorColliders,
        ...drivableCars
          .filter(car => !(driving.active && activeCar === car))
          .map(car => car.collider),
        ...propColliders.values(),
        ...dynamicColliders.values()
      ];
    }
    return true;
  }

  function registerGlbCollisionBoxes(ownerId, boxes) {
    if (disposed || typeof ownerId !== "string" || !ownerId || !Array.isArray(boxes)) return false;
    const specs = [];
    for (let i = 0; i < boxes.length; i += 1) {
      const b = boxes[i];
      if (!b || b.blocksPlayer === false || !b.aabb) continue;
      specs.push({
        id: typeof b.id === "string" && b.id ? b.id : `${ownerId}-box-${i}`,
        tag: typeof b.tag === "string" && b.tag ? b.tag : "solid",
        blocksPlayer: true,
        blocksCamera: Boolean(b.blocksCamera),
        aabb: b.aabb
      });
    }
    return setBuildingSmartColliders(ownerId, specs, null);
  }

  return {
    world,
    setBuildingSmartColliders,
    registerGlbCollisionBoxes,
    addWalkableSurface,
    clearWalkableSurfaces,
    setDynamicCollider,
    getCurrentFeetY: () => currentFeetY,
    getMode: () => mode,
    getActiveHome: () => activeHome,
    getActiveBounds: () => activeBounds,
    getActiveColliders: () => activeColliders,
    getHeroCar: () => (heroCar ? { ...heroCar, position: [...heroCar.position] } : null),
    getActiveCar: () => (activeCar ? { ...activeCar, position: [...activeCar.position] } : null),
    getDrivableCars: () => drivableCars.map(c => ({
      id: c.id,
      label: c.label,
      position: [...c.position],
      yaw: c.yaw,
      isHeroSedan: c.isHeroSedan,
      halfWidth: c.halfWidth,
      halfHeight: c.halfHeight,
      halfLength: c.halfLength
    })),
    getDrivingState: () => ({
      ...driving,
      vehicleId: activeCar?.id ?? null,
      carState: driving.carState ? { ...driving.carState } : null
    }),
    getInspectState: () => ({ ...inspect }),
    getInspectableProps: () => inspectableProps,
    getPlayerPosition: () => [playerBody.position.x, playerEyeYForSurface(currentFeetY), playerBody.position.z],
    copyPlayerPosition: out => {
      if (!out || out.length < 3) return false;
      out[0] = playerBody.position.x;
      out[1] = playerEyeYForSurface(currentFeetY);
      out[2] = playerBody.position.z;
      return true;
    },
    getPlayerVelocity: () => [playerBody.velocity.x, playerBody.velocity.y, playerBody.velocity.z],
    isBlocked,
    isCarBlocked,
    setPlayerPose,
    enterHome,
    exitHome,
    enterCar,
    exitCar,
    stepDriving,
    beginInspectProp,
    rotateInspectProp,
    endInspectProp,
    stepPlayer,
    releaseControls,
    getStats,
    dispose
  };
}
