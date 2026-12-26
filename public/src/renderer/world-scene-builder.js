import { buildPatrolObstacles, clockHourFromPhase, createPatrolStates } from "../../worlds/packages/brooklyn-1984/src/data/patrol.js";
import { validatePropDocument } from "../prop-inspector.js";
import { getStreetBackdropElements } from "../../worlds/packages/brooklyn-1984/src/data/street-backdrop.js";
import { ALLEY_MOUTH_X, getAlleyDressingElements } from "../../worlds/packages/brooklyn-1984/src/data/alley-dressing.js";
import {
  getPortalThresholdElements,
  getZoneBoundaryElements,
  getZoneSignLabels
} from "../core/worlds/zone-visuals.js";
import {
  buildEntityBuffer,
  createBrickTexture,
  createMaterialLayers,
  createMeshBuilder,
  packGeometry
} from "./gl-utils.js";
import {
  addBackdropElement,
  addBuilding,
  addCar,
  addCloud,
  addCockpit,
  addDrainGrate,
  addDriftingLeaves,
  addInspectProp,
  addManhole,
  addPart,
  addPortalFrame,
  addQuad,
  addSteeringWheel,
  addStreetBlades,
  addStreetFurniture,
  addTexturedQuad,
  addZoneVisualElement,
  getAwningTint,
  getStorefrontDoorZ,
  getStreetBladeLabels
} from "./geometry-builders.js";
import { buildInteriorGeometry } from "./interior-builder.js";
import {
  addDog,
  addPersonMesh,
  buildPatrolBuffer,
  createHeroCar,
  getPersonCigaretteTip
} from "./dynamic-actors.js";

function addBuildingLabel(building, homes) {
  const direction = building.side === "left" ? 1 : -1;
  const facadeX = building.position[0] + direction * building.size[0] / 2;
  const home = homes.find(candidate => candidate.buildingId === building.id);
  if (home) {
    const text = building.type === "brownstone" ? "BROWNSTONE\nWALK IN" : `${building.name}\nWALK IN`;
    return { text, position: [facadeX + direction * .8, 2.9, home.doorCenterZ] };
  }
  if (building.type === "brownstone") return null;
  return { text: building.name, position: [facadeX + direction * .64, 3.48, building.position[1]] };
}

function collectZoneVisualElements(data) {
  const elements = [];
  const errors = [];
  if (data.zones) {
    const zoneVisuals = getZoneBoundaryElements(data.zones, { street: data.street });
    if (zoneVisuals.ok) elements.push(...zoneVisuals.elements);
    else errors.push(...zoneVisuals.errors);
  }
  if (data.portals?.length) {
    const portalVisuals = getPortalThresholdElements(data.portals, { street: data.street });
    if (portalVisuals.ok) elements.push(...portalVisuals.elements);
    else errors.push(...portalVisuals.errors);
  }
  return { ok: errors.length === 0, errors, elements };
}

function createFacadeGeometry(gl, buildings) {
  const vertices = [];
  const pushFace = (corners, normal, tint) => {
    for (const index of [0, 1, 2, 0, 2, 3]) {
      const corner = corners[index];
      vertices.push(...corner.slice(0, 3), ...normal, ...corner.slice(3), ...tint);
    }
  };
  const eps = .028;
  for (const building of buildings) {
    const [centerX, centerZ] = building.position;
    const [width, height, depth] = building.size;
    const direction = building.side === "left" ? 1 : -1;
    const facadeX = centerX + direction * (width / 2 + eps);
    const backX = centerX - direction * (width / 2 + eps);
    const startZ = centerZ - depth / 2;
    const minZ = startZ - eps;
    const maxZ = centerZ + depth / 2 + eps;
    const uMin = (minZ - startZ) / 2;
    const uMax = (maxZ - startZ) / 2;
    const sideSpan = (width + eps * 2) / 2;
    const vTop = height / 2;
    const tint = building.brick.map(channel => channel / 255);
    pushFace([
      [facadeX, 0, minZ, uMin, 0],
      [facadeX, 0, maxZ, uMax, 0],
      [facadeX, height, maxZ, uMax, vTop],
      [facadeX, height, minZ, uMin, vTop]
    ], [direction, 0, 0], tint);
    pushFace([
      [backX, 0, minZ, uMin - sideSpan, 0],
      [facadeX, 0, minZ, uMin, 0],
      [facadeX, height, minZ, uMin, vTop],
      [backX, height, minZ, uMin - sideSpan, vTop]
    ], [0, 0, -1], tint);
    pushFace([
      [facadeX, 0, maxZ, uMax, 0],
      [backX, 0, maxZ, uMax + sideSpan, 0],
      [backX, height, maxZ, uMax + sideSpan, vTop],
      [facadeX, height, maxZ, uMax, vTop]
    ], [0, 0, 1], tint);
  }
  const buffer = gl.createBuffer();
  if (!buffer) throw new Error("Unable to allocate the building facade buffer.");
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
  return { buffer, vertexCount: vertices.length / 11, texture: createBrickTexture(gl) };
}

function createStarField(gl, config) {
  let seed = config.seed >>> 0;
  const random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const data = new Float32Array(config.count * 8);
  for (let index = 0; index < config.count; index++) {
    const azimuth = random() * Math.PI * 2;
    const elevation = config.minElevation + random() * (config.maxElevation - config.minElevation);
    const radius = config.radius + random() * 12;
    const horizontal = Math.cos(elevation) * radius;
    const brightness = .72 + random() * .28;
    const size = config.minSize + random() * (config.maxSize - config.minSize);
    const phase = random() * Math.PI * 2;
    data.set([
      Math.sin(azimuth) * horizontal,
      Math.sin(elevation) * radius + config.baseHeight,
      -Math.cos(azimuth) * horizontal,
      config.color[0] / 255 * brightness,
      config.color[1] / 255 * brightness,
      config.color[2] / 255 * brightness,
      size,
      phase
    ], index * 8);
  }
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return { buffer, count: config.count };
}

function createWorldLabels(worldLabels, buildings, homes = [], portals = [], extraLabels = []) {
  worldLabels.replaceChildren();
  const labelData = [
    ...buildings.map(building => addBuildingLabel(building, homes)),
    ...portals.map(portal => ({
      text: `${portal.label} · WALK THROUGH`,
      position: [portal.position[0], portal.height - .25, portal.position[1]]
    })),
    ...extraLabels
  ].filter(Boolean);
  return labelData.map(data => {
    const label = document.createElement("span");
    label.className = "street-sign";
    label.textContent = data.text;
    worldLabels.append(label);
    return { element: label, position: data.position };
  });
}

export function buildWorldScene(ctx, world, data) {
  const { gl, textureRegistry, worldLabels } = ctx;
  world.data = data;
  const mesh = createMeshBuilder();
  const textured = new Map();
  const floor = data.floor.size;
  addQuad(
    mesh,
    [-floor, data.floor.height, -floor],
    [-floor, data.floor.height, floor],
    [floor, data.floor.height, floor],
    [floor, data.floor.height, -floor],
    data.floor.color.map(channel => channel / 255)
  );

  const street = data.street;
  const streetStart = street.centerZ - street.length / 2;
  const streetEnd = street.centerZ + street.length / 2;
  const roadHalf = street.width / 2;
  const asphaltTile = 6;
  addTexturedQuad(textured, "asphalt|plain", [
    [-roadHalf, .02, streetStart, 0, 0],
    [-roadHalf, .02, streetEnd, 0, street.length / asphaltTile],
    [roadHalf, .02, streetEnd, street.width / asphaltTile, street.length / asphaltTile],
    [roadHalf, .02, streetStart, street.width / asphaltTile, 0]
  ]);
  for (const side of [-1, 1]) {
    const sidewalkX = side * (roadHalf + street.sidewalkWidth / 2);
    addPart(mesh, [sidewalkX, 0, street.centerZ], [street.sidewalkWidth, .18, street.length], street.sidewalk);
    addPart(mesh, [side * (roadHalf - .08), .08, street.centerZ], [.16, .2, street.length], street.curb);
    addTexturedQuad(textured, "sidewalk|default", [
      [sidewalkX - street.sidewalkWidth / 2, .188, streetStart, 0, 0],
      [sidewalkX - street.sidewalkWidth / 2, .188, streetEnd, 0, street.length / 2.5],
      [sidewalkX + street.sidewalkWidth / 2, .188, streetEnd, street.sidewalkWidth / 2.5, street.length / 2.5],
      [sidewalkX + street.sidewalkWidth / 2, .188, streetStart, street.sidewalkWidth / 2.5, 0]
    ]);
  }
  // Center lane band uses the lane variant; the crosswalk band stays centered on street.crosswalkAt.
  addTexturedQuad(textured, "asphalt|lane", [
    [-.4, .03, streetStart, 0, 0],
    [-.4, .03, streetEnd, 0, street.length / 8],
    [.4, .03, streetEnd, 1, street.length / 8],
    [.4, .03, streetStart, 1, 0]
  ]);
  const crosswalkDepth = 2.4;
  const crosswalkStart = street.crosswalkAt - crosswalkDepth / 2;
  addTexturedQuad(textured, "asphalt|crosswalk", [
    [-roadHalf, .04, crosswalkStart, 0, 0],
    [-roadHalf, .04, crosswalkStart + crosswalkDepth, 0, crosswalkDepth / 8],
    [roadHalf, .04, crosswalkStart + crosswalkDepth, street.width / 8, crosswalkDepth / 8],
    [roadHalf, .04, crosswalkStart, street.width / 8, 0]
  ]);
  for (const [x, y, z, scale, phase] of [
    [-24, 30, street.centerZ - 18, 3.4, .4],
    [18, 33, street.centerZ + 12, 4.1, 1.7],
    [-8, 36, street.centerZ + 34, 2.9, 3.1],
    [30, 28, street.centerZ - 40, 3.2, 4.6]
  ]) {
    addCloud(mesh, [x, y, z], scale, phase);
  }

  const colliders = [];
  const streetIdentity = data.streetIdentity ?? null;
  const awningTint = getAwningTint(streetIdentity);
  for (const building of data.buildings) {
    addBuilding(mesh, textured, building, data.homes || [], {
      awningTint,
      trimAccent: streetIdentity?.trimAccent
    });
    const [centerX, centerZ] = building.position;
    const [width, , depth] = building.size;
    const minX = centerX - width / 2, maxX = centerX + width / 2;
    const minZ = centerZ - depth / 2, maxZ = centerZ + depth / 2;
    const home = (data.homes || []).find(candidate => candidate.buildingId === building.id);
    if (!home) {
      colliders.push({ minX, maxX, minZ, maxZ });
    } else {
      const gapStart = home.doorCenterZ - home.doorwayWidth / 2;
      const gapEnd = home.doorCenterZ + home.doorwayWidth / 2;
      if (minZ < gapStart) colliders.push({ minX, maxX, minZ, maxZ: gapStart });
      if (gapEnd < maxZ) colliders.push({ minX, maxX, minZ: gapEnd, maxZ });
    }
  }
  const portals = data.portals || [];
  for (const portal of portals) addPortalFrame(mesh, portal);

  const alley = getAlleyDressingElements(data.buildings, { homes: data.homes || [] });
  if (!alley.ok) {
    console.warn("Alley dressing skipped:", alley.errors[0]);
  } else {
    mesh.motion = [0, 0];
    for (const element of alley.elements) {
      addPart(mesh, element.position, element.size, element.color);
    }
    // The fence closes each alley mouth so the dressing stays decorative
    // and the player cannot walk through it into the building gap.
    for (const gap of alley.gaps) {
      colliders.push({
        minX: gap.xSign * ALLEY_MOUTH_X - .06,
        maxX: gap.xSign * ALLEY_MOUTH_X + .06,
        minZ: gap.zMin + .1,
        maxZ: gap.zMax - .1
      });
    }
  }

  const backdrop = data.backdrop
    ? getStreetBackdropElements(data.backdrop, {
        movementBounds: data.movementBounds,
        floorSize: floor,
        street,
        spawn: data.spawn?.position
      })
    : null;
  if (backdrop && !backdrop.ok) {
    console.warn("Street backdrop skipped:", backdrop.errors[0]);
  } else if (backdrop) {
    mesh.motion = [0, 0];
    for (const element of backdrop.elements) addBackdropElement(mesh, element);
  }

  const zoneVisuals = collectZoneVisualElements(data);
  if (!zoneVisuals.ok) console.warn("Zone/portal visuals skipped:", zoneVisuals.errors[0]);
  mesh.motion = [0, 0];
  for (const element of zoneVisuals.elements) addZoneVisualElement(mesh, element);

  const staticPeople = (data.people || []).filter(p => !p.patrol);
  const patrolPeople = (data.people || []).filter(p => p.patrol);
  for (const person of staticPeople) addPersonMesh(mesh, person, { patrol: false });

  for (const animal of data.animals || []) {
    if (animal.type !== "dog") continue;
    addDog(mesh, animal);
    const [x, , z] = animal.position;
    colliders.push({ minX: x - .42, maxX: x + .42, minZ: z - .78, maxZ: z + .78 });
  }
  const furnitureFootprints = {
    newsstand: [.72, .72],
    mailbox: [.42, .42],
    trash: [.48, .48],
    hydrant: [.42, .42],
    tree: [.36, .36],
    bench: [.3, .74]
  };
  for (const item of data.streetFurniture) {
    addStreetFurniture(mesh, textured, item);
    const footprint = furnitureFootprints[item.type];
    if (footprint) {
      const [x, , z] = item.position;
      colliders.push({ minX: x - footprint[0], maxX: x + footprint[0], minZ: z - footprint[1], maxZ: z + footprint[1] });
    }
  }
  for (const manhole of data.streetDetails?.manholes ?? []) addManhole(mesh, manhole);
  for (const grate of data.streetDetails?.drainGrates ?? []) addDrainGrate(mesh, grate);
  addStreetBlades(mesh, streetIdentity);
  addDriftingLeaves(mesh, data.streetFurniture);
  const heroCarData = (data.cars || []).find(car => car.drivable === true) || null;
  let heroCollider = null;
  for (const car of data.cars) {
    if (heroCarData && car === heroCarData) continue;
    addCar(mesh, car);
    const [x, , z] = car.position;
    colliders.push({ minX: x - 1.15, maxX: x + 1.15, minZ: z - 2.2, maxZ: z + 2.2 });
  }
  if (heroCarData) {
    const [x, , z] = heroCarData.position;
    heroCollider = { minX: x - 1.15, maxX: x + 1.15, minZ: z - 2.2, maxZ: z + 2.2 };
    colliders.push(heroCollider);
  }

  world.materials = createMaterialLayers(gl, textureRegistry, textured);
  const worldVertexCount = mesh.vertices.length / 3;
  world.colliders = colliders;
  world.movementBounds = data.movementBounds;
  world.newspaper = data.newspaper;
  world.dayNight = data.dayNight;
  world.clockPhase = ((data.dayNight?.startPhase ?? 0) % 1 + 1) % 1;
  world.clockHour = clockHourFromPhase(world.clockPhase);
  // Smoke emitters follow the actual cigarette tip; JSON entries keep the
  // puff tuning (count/radius/height/speed/color) synchronized with it.
  const smokerPeople = staticPeople.filter(person => person.smoker);
  const emitterTemplates = Array.isArray(data.smokeEmitters) ? data.smokeEmitters : [];
  world.smokeEmitters = smokerPeople.map((person, index) => ({
    ...(emitterTemplates[index] || {
      count: 7,
      radius: .24,
      height: 1.7,
      speed: .3,
      color: [177, 174, 164]
    }),
    origin: getPersonCigaretteTip(person)
  }));
  for (let index = smokerPeople.length; index < emitterTemplates.length; index++) {
    world.smokeEmitters.push({ ...emitterTemplates[index], origin: [...emitterTemplates[index].origin] });
  }
  world.stars = createStarField(gl, data.starField);
  world.facades = createFacadeGeometry(gl, data.buildings);
  const packed = packGeometry(mesh.vertices, mesh.colors, mesh.normals, mesh.animationData);
  const worldBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, worldBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STATIC_DRAW);
  if (!ctx.smokeBuffer) ctx.smokeBuffer = gl.createBuffer();

  world.patrolObstacles = buildPatrolObstacles(data);
  world.patrolPeople = createPatrolStates(patrolPeople, data);
  const patrol = buildPatrolBuffer(gl, world.patrolPeople);
  world.patrolBuffer = patrol.buffer;
  world.patrolVertexCount = patrol.vertexCount;

  world.labels = createWorldLabels(worldLabels, data.buildings, data.homes || [], portals, [
    ...getZoneSignLabels(zoneVisuals.elements),
    ...getStreetBladeLabels(data)
  ]);
  world.exterior = {
    buffer: worldBuffer,
    vertexCount: worldVertexCount,
    colliders,
    labels: world.labels,
    movementBounds: world.movementBounds
  };
  world.portals = portals;
  world.transitioning = false;
  world.heroCar = heroCarData ? createHeroCar(gl, heroCarData) : null;
  if (world.heroCar) world.heroCar.collider = heroCollider;
  world.cockpit = buildEntityBuffer(gl, addCockpit);
  world.steeringWheel = buildEntityBuffer(gl, target => addSteeringWheel(target, 0));
  world.steeringWheelAngle = 0;
  world.driving = { active: false };
  world.storefrontHours = Array.isArray(data.storefrontHours?.storefronts) ? data.storefrontHours.storefronts : [];
  world.storefrontStates = {};
  world.storefrontSigns = [];
  world.lastStorefrontUpdate = -Infinity;
  for (const building of data.buildings) {
    const schedule = world.storefrontHours.find(entry => entry.storefrontId === building.id);
    if (!schedule) continue;
    const direction = building.side === "left" ? 1 : -1;
    const [centerX] = building.position;
    world.storefrontSigns.push({
      storefrontId: building.id,
      name: building.name,
      schedule,
      position: [centerX + direction * (building.size[0] / 2 + .35), 2.45, getStorefrontDoorZ(building, data.homes || [])]
    });
  }
  world.storefrontSignBuffer = gl.createBuffer();
  world.storefrontSignVertexCount = 0;
  world.streetLamps = (data.streetFurniture || [])
    .filter(item => item.type === "lamp")
    .map(item => ({ position: [...item.position] }));
  world.nightBuffer = gl.createBuffer();
  world.nightScratch = new Float32Array(6144);
  world.nightVertexCount = 0;
  world.backdropNight = (backdrop?.elements ?? [])
    .filter(element => ["marker-lamp", "window-speck", "horizon-glow", "water-sheen"].includes(element.type));
  world.inspectProps = [];
  const inspectDocument = data.inspectableProps;
  if (inspectDocument) {
    const inspectErrors = validatePropDocument(inspectDocument);
    if (inspectErrors.length) {
      console.warn("Inspectable props skipped:", inspectErrors[0]);
    } else {
      for (const propData of inspectDocument.props) {
        const inspectMesh = buildEntityBuffer(gl, addInspectProp);
        world.inspectProps.push({ prop: structuredClone(propData), buffer: inspectMesh.buffer, vertexCount: inspectMesh.vertexCount });
        const home = propData.home.position;
        const bounds = propData.inspect.bounds;
        colliders.push({
          minX: home.x - bounds.width / 2,
          maxX: home.x + bounds.width / 2,
          minZ: home.z - bounds.depth / 2,
          maxZ: home.z + bounds.depth / 2
        });
      }
    }
  }
  world.inspect = { active: false, propId: null, pitch: 0, yaw: 0, rawPitch: 0, rawYaw: 0, limits: null };
  world.homes = (data.homes || []).map(home => ({
    ...home,
    scene: buildInteriorGeometry(gl, home.interior, home.doorwayWidth)
  }));
}

export function rebuildWorldLabels(worldLabels, world) {
  const zoneVisuals = collectZoneVisualElements(world.data);
  world.labels = createWorldLabels(worldLabels, world.data.buildings, world.data.homes || [], world.data.portals || [], [
    ...getZoneSignLabels(zoneVisuals.elements),
    ...getStreetBladeLabels(world.data)
  ]);
  world.exterior.labels = world.labels;
}

export function disposeWorldResources(ctx, previousWorld, currentWorld) {
  const { gl } = ctx;
  const oldBuffers = [
    previousWorld.exterior.buffer,
    previousWorld.facades.buffer,
    previousWorld.stars.buffer,
    ...previousWorld.homes.map(home => home.scene.buffer)
  ];
  if (previousWorld.patrolBuffer) oldBuffers.push(previousWorld.patrolBuffer);
  if (previousWorld.materials) {
    for (const entry of previousWorld.materials.entries) oldBuffers.push(entry.buffer);
  }
  if (previousWorld.heroCar) oldBuffers.push(previousWorld.heroCar.buffer);
  if (previousWorld.cockpit) oldBuffers.push(previousWorld.cockpit.buffer);
  if (previousWorld.steeringWheel) oldBuffers.push(previousWorld.steeringWheel.buffer);
  if (previousWorld.storefrontSignBuffer) oldBuffers.push(previousWorld.storefrontSignBuffer);
  if (previousWorld.nightBuffer) oldBuffers.push(previousWorld.nightBuffer);
  if (previousWorld.inspectProps) {
    for (const entry of previousWorld.inspectProps) oldBuffers.push(entry.buffer);
  }
  const oldAttributes = new Set([
    currentWorld.position, currentWorld.normal, currentWorld.color, currentWorld.animation,
    currentWorld.facadePosition, currentWorld.facadeNormal, currentWorld.facadeUv, currentWorld.facadeTint,
    currentWorld.materialPosition, currentWorld.materialUv, currentWorld.materialTint, currentWorld.materialGlow,
    currentWorld.starPosition, currentWorld.starColor, currentWorld.starSize, currentWorld.starPhase
  ]);
  for (const attribute of oldAttributes) gl.disableVertexAttribArray(attribute);
  for (const buffer of oldBuffers) gl.deleteBuffer(buffer);
  gl.deleteTexture(previousWorld.facades.texture);
  if (previousWorld.materials) {
    for (const texture of previousWorld.materials.textures) gl.deleteTexture(texture);
  }
  if (ctx.skyBuffer) {
    gl.deleteBuffer(ctx.skyBuffer);
    ctx.skyBuffer = null;
  }
}
