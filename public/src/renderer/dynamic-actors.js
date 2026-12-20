import { resolveStorefrontAvailability } from "../storefront-hours.js";
import {
  buildEntityBuffer,
  buildEntityVertices,
  composeModelMatrix,
  createMeshBuilder,
  normalizeVector,
  packGeometry
} from "./gl-utils.js";
import {
  ASPHALT_TOP,
  SIDEWALK_TOP,
  addCar,
  addCylinder,
  addPart,
  addSphere,
  addSteeringWheel,
  addTriangle
} from "./geometry-builders.js";

function entityPosition(position) {
  if (!Array.isArray(position) || position.length < 3) return [0, 0, 0];
  return [Number(position[0]) || 0, Number(position[1]) || 0, Number(position[2]) || 0];
}

// Static street entities are authored at y=0, which means the sidewalk
// surface rather than the world origin, so their mesh base is lifted.
export function getStaticGroundY(position) {
  const y = entityPosition(position)[1];
  return y === 0 ? SIDEWALK_TOP : y;
}

// Ground height for walking NPCs crossing between the asphalt gutter and the
// raised curb/sidewalk. The short blend keeps feet on both surfaces.
export function getStreetSurfaceHeight(x, street) {
  const roadHalf = (Number(street?.width) || 11) / 2;
  const distance = Math.abs(Number(x) || 0);
  const gutterEdge = roadHalf - 0.34;
  const curbEdge = roadHalf - 0.16;
  if (distance <= gutterEdge) return ASPHALT_TOP;
  if (distance >= curbEdge) return SIDEWALK_TOP;
  const t = (distance - gutterEdge) / (curbEdge - gutterEdge);
  const eased = t * t * (3 - 2 * t);
  return ASPHALT_TOP + (SIDEWALK_TOP - ASPHALT_TOP) * eased;
}

function getPersonOrigin(person, isPatrol) {
  if (isPatrol) return [0, 0, 0];
  const [x, y, z] = entityPosition(person?.position);
  return [x, getStaticGroundY([x, y, z]), z];
}

// Shared person proportions so mesh building and tests cannot drift apart.
export function getPersonAnatomy(person, options = {}) {
  const isPatrol = options.patrol ?? Boolean(person?.patrol);
  const height = Number(person?.height) || 1.72;
  const legHeight = height * 0.43;
  const baseY = isPatrol ? 0 : getPersonOrigin(person, false)[1];
  return {
    baseY,
    legHeight,
    legStart: 0.08,
    legTop: legHeight + 0.08,
    shoeCenterY: 0.055,
    shoeHalfHeight: 0.055,
    shoeBottom: baseY,
    shoeTop: baseY + 0.11,
    pelvisCenterY: legHeight + 0.04,
    pelvisHalfHeight: 0.135,
    pelvisBottom: legHeight + 0.04 - 0.135,
    pelvisTop: legHeight + 0.04 + 0.135,
    torsoCenterY: legHeight + 0.34,
    torsoHalfHeight: 0.36,
    torsoBottom: legHeight + 0.34 - 0.36,
    torsoTop: legHeight + 0.34 + 0.36,
    headY: height - 0.22
  };
}

const CIGARETTE_LENGTH = 0.075;
const CIGARETTE_RISE = 0.03;
const CIGARETTE_FORWARD = Math.sqrt(CIGARETTE_LENGTH ** 2 - CIGARETTE_RISE ** 2);

// Raised cigarette hand pose shared by addPersonMesh and smoke emitters.
export function getPersonCigarettePose(person) {
  const isPatrol = Boolean(person?.patrol);
  const [ox, oy, oz] = getPersonOrigin(person, isPatrol);
  const forward = isPatrol ? [0, 1] : [ox < 0 ? 1 : -1, 0];
  const right = isPatrol ? [1, 0] : [0, 1];
  const headY = (Number(person?.height) || 1.72) - 0.22;
  const pt = (rx, yOffset, fz) => [
    ox + right[0] * rx + forward[0] * fz,
    oy + yOffset,
    oz + right[1] * rx + forward[1] * fz
  ];
  const handY = headY - 0.14;
  const hand = pt(0.24, handY, 0.23);
  // The cigarette leaves the top of the fist so the hand sphere does not
  // swallow the whole stick.
  const grip = pt(0.24, handY + 0.05, 0.23);
  const tip = pt(0.24, handY + 0.05 + CIGARETTE_RISE, 0.23 + CIGARETTE_FORWARD);
  return { hand, grip, tip };
}

export function getPersonCigaretteTip(person) {
  return getPersonCigarettePose(person).tip;
}

// Keep a projected world label fully inside the viewport on narrow screens.
export function clampLabelScreenX(screenX, labelWidth, viewportWidth, margin = 4) {
  const half = labelWidth / 2;
  const maximum = Math.max(half + margin, viewportWidth - half - margin);
  return Math.min(maximum, Math.max(half + margin, screenX));
}

export function addPersonMesh(mesh, person, options = {}) {
  const isPatrol = Boolean(options.patrol);
  const origin = getPersonOrigin(person, isPatrol);
  const [ox, oy, oz] = origin;
  const phase = person.phase ?? Math.abs(Math.sin(person.position[0] * 12.9898 + person.position[2] * 78.233) * 43758.5453) % (Math.PI * 2);
  const anatomy = getPersonAnatomy(person, { patrol: isPatrol });
  const legHeight = anatomy.legHeight;
  const forward = isPatrol ? [0, 1] : [ox < 0 ? 1 : -1, 0];
  const right = isPatrol ? [1, 0] : [0, 1];
  const pt = (rx, yOffset, fz) => [
    ox + right[0] * rx + forward[0] * fz,
    oy + yOffset,
    oz + right[1] * rx + forward[1] * fz
  ];
  const orientSize = (rx, ry, fz) => (Math.abs(forward[0]) > .5 ? [fz, ry, rx] : [rx, ry, fz]);
  const headY = anatomy.headY;
  const eyeY = headY + .015;
  const eyeWhite = [232, 224, 207];
  const iris = person.iris || [72, 76, 67];
  const cigarette = person.smoker ? getPersonCigarettePose(person) : null;

  for (const side of [-1, 1]) {
    mesh.motion = [isPatrol ? (side < 0 ? 5 : 6) : 1, phase];
    addCylinder(mesh, pt(side * .14, anatomy.legStart, 0), pt(side * .14, anatomy.legTop, 0), .105, person.pants, 10);
    addSphere(mesh, pt(side * .14, anatomy.shoeCenterY, .065), orientSize(.11, anatomy.shoeHalfHeight, .165), [46, 42, 39], 5, 8);

    if (isPatrol) mesh.motion = [side < 0 ? 8 : 9, phase];
    const raised = Boolean(cigarette) && side === 1;
    const shoulder = pt(side * .2, legHeight + .49, 0);
    const elbow = raised ? pt(side * .36, legHeight + .44, .1) : pt(side * .39, legHeight + .25, .025);
    const hand = raised ? cigarette.hand : pt(side * .42, legHeight + .06, .07);
    addSphere(mesh, shoulder, [.095, .095, .095], person.shirt, 6, 9);
    addCylinder(mesh, shoulder, elbow, .085, person.shirt, 10);
    addSphere(mesh, elbow, [.075, .075, .075], person.shirt, 6, 9);
    // Stop the sleeve short of the hand and keep it narrower than the hand
    // sphere so shirt and skin never z-fight at the wrist.
    const forearm = normalizeVector([hand[0] - elbow[0], hand[1] - elbow[1], hand[2] - elbow[2]]);
    const sleeveEnd = [
      hand[0] - forearm[0] * .045,
      hand[1] - forearm[1] * .045,
      hand[2] - forearm[2] * .045
    ];
    addCylinder(mesh, elbow, sleeveEnd, .062, person.shirt, 10);
    addSphere(mesh, hand, [.068, .072, .068], person.skin, 6, 8);
  }

  mesh.motion = [isPatrol ? 7 : 1, phase];
  addSphere(mesh, pt(0, anatomy.pelvisCenterY, 0), orientSize(.245, anatomy.pelvisHalfHeight, .165), person.pants, 8, 12);
  addSphere(mesh, pt(0, anatomy.torsoCenterY, 0), orientSize(.29, anatomy.torsoHalfHeight, .22), person.shirt, 9, 12);
  addCylinder(mesh, pt(0, legHeight + .61, 0), pt(0, headY - .15, 0), .075, person.skin, 10);
  addSphere(mesh, pt(0, headY, 0), [.18, .22, .18], person.skin, 12, 16);

  for (const side of [-1, 1]) {
    addSphere(mesh, pt(side * .065, eyeY, .15), orientSize(.035, .047, .043), eyeWhite, 7, 10);
    addSphere(mesh, pt(side * .065, eyeY, .183), orientSize(.021, .029, .023), iris, 6, 8);
    addSphere(mesh, pt(side * .065, eyeY, .199), orientSize(.011, .016, .011), [32, 33, 31], 5, 7);
    addSphere(mesh, pt(side * .065, eyeY + .067, .145), orientSize(.049, .019, .03), person.hair, 5, 8);
    addSphere(mesh, pt(side * .17, headY, .025), [.04, .068, .04], person.skin, 7, 9);
  }
  addSphere(mesh, pt(0, headY - .015, .2), orientSize(.055, .073, .061), person.skin, 8, 10);
  addSphere(mesh, pt(0, headY - .1, .183), orientSize(.05, .022, .024), [113, 63, 56], 6, 9);

  if (person.hat) {
    addCylinder(mesh, pt(0, headY + .15, 0), pt(0, headY + .25, 0), .17, person.hair, 10);
    addCylinder(mesh, pt(0, headY + .16, 0), pt(0, headY + .18, 0), .22, person.hair, 12);
  } else {
    addSphere(mesh, pt(0, headY + .115, 0), orientSize(.18, .115, .185), person.hair, 9, 14);
    addSphere(mesh, pt(-.145, headY + .04, .02), orientSize(.035, .1, .07), person.hair, 6, 8);
    addSphere(mesh, pt(.145, headY + .04, .02), orientSize(.035, .1, .07), person.hair, 6, 8);
  }

  if (person.bag) {
    const bagPos = pt(.25, .53, -.25);
    addSphere(mesh, bagPos, orientSize(.14, .23, .17), [109, 84, 58], 8, 11);
    addCylinder(mesh, pt(.18, legHeight + .67, 0), pt(.25, .73, -.25), .025, [73, 58, 43], 6);
  }
  if (cigarette) {
    addCylinder(mesh, cigarette.grip, cigarette.tip, .0055, [233, 226, 207], 6);
    addSphere(mesh, cigarette.tip, [.0065, .0065, .0065], [218, 96, 48], 5, 7);
  }
  if (person.apron) {
    addPart(mesh, pt(0, legHeight + .24, .19), orientSize(.32, .43, .05), [196, 184, 155]);
  }
  mesh.motion = [0, 0];
}

export function addDog(mesh, dog) {
  const [x, , z] = dog.position;
  const y = getStaticGroundY(dog.position);
  const phase = Math.abs(Math.sin(x * 19.19 + z * 7.73) * 24634.6345) % (Math.PI * 2);
  const coat = dog.coat || [133, 91, 61];
  const muzzle = dog.muzzle || [190, 157, 121];
  const paws = dog.paws || [83, 62, 48];

  mesh.motion = [3, phase];
  addSphere(mesh, [x, y + .48, z], [.27, .27, .46], coat, 10, 14);
  addSphere(mesh, [x, y + .72, z + .37], [.22, .22, .23], coat, 10, 14);
  addSphere(mesh, [x, y + .63, z + .55], [.14, .11, .16], muzzle, 8, 11);
  addSphere(mesh, [x, y + .65, z + .69], [.055, .045, .045], [38, 35, 32], 6, 8);
  for (const side of [-1, 1]) {
    addSphere(mesh, [x + side * .15, y + .87, z + .35], [.075, .14, .07], coat, 7, 9);
    addSphere(mesh, [x + side * .15, y + .75, z + .55], [.025, .03, .025], [36, 34, 31], 6, 8);
  }
  mesh.motion = [0, 0];

  for (const side of [-1, 1]) {
    for (const fore of [-1, 1]) {
      const legZ = z + (fore > 0 ? .27 : -.28);
      const legX = x + side * .17;
      addCylinder(mesh, [legX, y + .08, legZ], [legX, y + .39, legZ], .075, coat, 8);
      addSphere(mesh, [legX, y + .065, legZ + fore * .025], [.09, .065, .12], paws, 7, 9);
    }
  }
  addCylinder(mesh, [x, y + .59, z + .18], [x, y + .62, z + .3], .19, dog.collar || [157, 52, 43], 10);
  mesh.motion = [4, phase];
  addCylinder(mesh, [x, y + .58, z - .36], [x, y + .79, z - .72], .065, coat, 8);
  mesh.motion = [0, 0];
}

export function createHeroCar(gl, heroData) {
  const mesh = buildEntityBuffer(gl, target =>
    addCar(target, { ...heroData, position: [0, 0, 0] }));
  return {
    id: heroData.id || "hero-car",
    buffer: mesh.buffer,
    vertexCount: mesh.vertexCount,
    position: [...heroData.position],
    yaw: Number.isFinite(heroData.yaw) ? heroData.yaw : 0,
    color: [...heroData.color]
  };
}

export function buildPatrolBuffer(gl, patrolPeople) {
  const mesh = createMeshBuilder();
  for (const person of patrolPeople) {
    const startVertex = mesh.vertices.length / 3;
    addPersonMesh(mesh, person, { patrol: true });
    person.vertexOffset = startVertex;
    person.vertexCount = mesh.vertices.length / 3 - startVertex;
  }
  mesh.motion = [0, 0];
  const vertexCount = mesh.vertices.length / 3;
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, packGeometry(mesh.vertices, mesh.colors, mesh.normals, mesh.animationData), gl.STATIC_DRAW);
  return { buffer, vertexCount };
}

export function addSmokeSphere(mesh, center, radius, color, alpha) {
  const latitudeSteps = 5, longitudeSteps = 7;
  const point = (latitude, longitude) => [
    center[0] + radius * Math.sin(latitude) * Math.cos(longitude),
    center[1] + radius * Math.cos(latitude),
    center[2] + radius * Math.sin(latitude) * Math.sin(longitude)
  ];
  for (let row = 0; row < latitudeSteps; row++) {
    const top = Math.PI * row / latitudeSteps;
    const bottom = Math.PI * (row + 1) / latitudeSteps;
    for (let column = 0; column < longitudeSteps; column++) {
      const left = Math.PI * 2 * column / longitudeSteps;
      const right = Math.PI * 2 * (column + 1) / longitudeSteps;
      const shade = .74 + .26 * Math.cos((top + bottom) / 2);
      const tint = [color[0] * shade / 255, color[1] * shade / 255, color[2] * shade / 255, alpha];
      const p1 = point(top, left), p2 = point(bottom, left);
      const p3 = point(bottom, right), p4 = point(top, right);
      const normal = p => normalizeVector([p[0] - center[0], p[1] - center[1], p[2] - center[2]]);
      addTriangle(mesh, [p1, p2, p3], tint, [normal(p1), normal(p2), normal(p3)]);
      addTriangle(mesh, [p1, p3, p4], tint, [normal(p1), normal(p3), normal(p4)]);
    }
  }
}

export function buildStorefrontSignGeometry(gl, world) {
  const mesh = createMeshBuilder();
  for (const sign of world.storefrontSigns) {
    const state = world.storefrontStates[sign.storefrontId]?.state ?? "closed";
    const color = state === "open" ? [92, 222, 150] : state === "closing-soon" ? [240, 188, 88] : [214, 92, 82];
    addPart(mesh, sign.position, [.1, .18, 1.0], color);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, world.storefrontSignBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, packGeometry(mesh.vertices, mesh.colors, mesh.normals), gl.DYNAMIC_DRAW);
  world.storefrontSignVertexCount = mesh.vertices.length / 3;
}

export function updateStorefrontSigns(gl, world, time) {
  if (!world.storefrontSigns?.length) return;
  if (time - world.lastStorefrontUpdate < 2000) return;
  world.lastStorefrontUpdate = time;
  const now = Date.now();
  let changed = false;
  for (const sign of world.storefrontSigns) {
    const result = resolveStorefrontAvailability(sign.schedule, now);
    const state = result.ok ? result.state : "closed";
    if (world.storefrontStates[sign.storefrontId]?.state !== state) changed = true;
    world.storefrontStates[sign.storefrontId] = {
      state,
      reason: result.ok ? result.reason : result.error,
      nextChange: result.ok ? result.nextChange : null
    };
  }
  if (changed) buildStorefrontSignGeometry(gl, world);
}

export function renderInspectProps(gl, world) {
  if (!world.inspectProps?.length) return;
  gl.useProgram(world.program);
  const heldPropId = world.inspect?.active ? world.inspect.propId : null;
  for (const entry of world.inspectProps) {
    // While a crate is held for inspection it is drawn by renderInspectView;
    // skip its home copy so it does not duplicate on the sidewalk.
    if (heldPropId && entry.prop.propId === heldPropId) continue;
    gl.bindBuffer(gl.ARRAY_BUFFER, entry.buffer);
    gl.enableVertexAttribArray(world.position);
    gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, 48, 0);
    gl.enableVertexAttribArray(world.normal);
    gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, 48, 12);
    gl.enableVertexAttribArray(world.color);
    gl.vertexAttribPointer(world.color, 4, gl.FLOAT, false, 48, 24);
    gl.enableVertexAttribArray(world.animation);
    gl.vertexAttribPointer(world.animation, 2, gl.FLOAT, false, 48, 40);
    const home = entry.prop.home;
    gl.uniform3f(world.entityOffset, home.position.x, home.position.y, home.position.z);
    gl.uniform1f(world.entityYaw, (home.rotationY * Math.PI) / 180);
    gl.uniform1f(world.walkAmount, 0);
    gl.drawArrays(gl.TRIANGLES, 0, entry.vertexCount);
  }
  gl.uniform3f(world.entityOffset, 0, 0, 0);
  gl.uniform1f(world.entityYaw, 0);
}

export function renderInspectView(gl, world, viewProjection, camera) {
  if (!world.inspect?.active) return;
  const entry = world.inspectProps?.find(prop => prop.prop.propId === world.inspect.propId);
  if (!entry) return;
  const direction = [
    Math.sin(camera.yaw) * Math.cos(camera.pitch),
    Math.sin(camera.pitch),
    -Math.cos(camera.yaw) * Math.cos(camera.pitch)
  ];
  const position = [
    camera.position[0] + direction[0] * 1.1,
    camera.position[1] + direction[1] * 1.1 - .12,
    camera.position[2] + direction[2] * 1.1
  ];
  gl.useProgram(world.inspectProgram);
  gl.uniformMatrix4fv(world.inspectViewProjection, false, viewProjection);
  // Pivot around the crate's vertical midpoint so pitching rotates it in
  // place instead of swinging it from its bottom edge.
  gl.uniformMatrix4fv(world.inspectModel, false, composeModelMatrix(position, world.inspect.yaw, world.inspect.pitch, -.24));
  gl.uniform3fv(world.inspectLightDirection, world.currentLightDirection);
  gl.uniform1f(world.inspectDaylight, world.currentDaylight);
  gl.bindBuffer(gl.ARRAY_BUFFER, entry.buffer);
  gl.enableVertexAttribArray(world.inspectPosition);
  gl.vertexAttribPointer(world.inspectPosition, 3, gl.FLOAT, false, 48, 0);
  gl.enableVertexAttribArray(world.inspectNormal);
  gl.vertexAttribPointer(world.inspectNormal, 3, gl.FLOAT, false, 48, 12);
  gl.enableVertexAttribArray(world.inspectColor);
  gl.vertexAttribPointer(world.inspectColor, 4, gl.FLOAT, false, 48, 24);
  // Clear only depth (depth test stays enabled) so the held crate
  // self-occludes cleanly without clipping into nearby walls or sidewalk.
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLES, 0, entry.vertexCount);
  gl.disableVertexAttribArray(world.inspectPosition);
  gl.disableVertexAttribArray(world.inspectNormal);
  gl.disableVertexAttribArray(world.inspectColor);
}

export function renderStorefrontSigns(gl, world) {
  if (!world.storefrontSignVertexCount) return;
  gl.useProgram(world.program);
  gl.bindBuffer(gl.ARRAY_BUFFER, world.storefrontSignBuffer);
  gl.enableVertexAttribArray(world.position);
  gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, 48, 0);
  gl.enableVertexAttribArray(world.normal);
  gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, 48, 12);
  gl.enableVertexAttribArray(world.color);
  gl.vertexAttribPointer(world.color, 4, gl.FLOAT, false, 48, 24);
  gl.enableVertexAttribArray(world.animation);
  gl.vertexAttribPointer(world.animation, 2, gl.FLOAT, false, 48, 40);
  gl.uniform3f(world.entityOffset, 0, 0, 0);
  gl.uniform1f(world.entityYaw, 0);
  gl.uniform1f(world.walkAmount, 0);
  gl.drawArrays(gl.TRIANGLES, 0, world.storefrontSignVertexCount);
}

export function renderHeroCar(gl, world) {
  const hero = world.heroCar;
  if (!hero || world.driving?.active) return;
  gl.useProgram(world.program);
  gl.bindBuffer(gl.ARRAY_BUFFER, hero.buffer);
  gl.enableVertexAttribArray(world.position);
  gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, 48, 0);
  gl.enableVertexAttribArray(world.normal);
  gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, 48, 12);
  gl.enableVertexAttribArray(world.color);
  gl.vertexAttribPointer(world.color, 4, gl.FLOAT, false, 48, 24);
  gl.enableVertexAttribArray(world.animation);
  gl.vertexAttribPointer(world.animation, 2, gl.FLOAT, false, 48, 40);
  gl.uniform3f(world.entityOffset, hero.position[0], hero.position[1], hero.position[2]);
  gl.uniform1f(world.entityYaw, -hero.yaw);
  gl.uniform1f(world.walkAmount, 0);
  gl.drawArrays(gl.TRIANGLES, 0, hero.vertexCount);
  gl.uniform3f(world.entityOffset, 0, 0, 0);
  gl.uniform1f(world.entityYaw, 0);
}

export function renderCockpit(gl, world) {
  if (!world.driving?.active || !world.cockpit || !world.heroCar) return;
  gl.useProgram(world.program);
  gl.bindBuffer(gl.ARRAY_BUFFER, world.cockpit.buffer);
  gl.enableVertexAttribArray(world.position);
  gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, 48, 0);
  gl.enableVertexAttribArray(world.normal);
  gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, 48, 12);
  gl.enableVertexAttribArray(world.color);
  gl.vertexAttribPointer(world.color, 4, gl.FLOAT, false, 48, 24);
  gl.enableVertexAttribArray(world.animation);
  gl.vertexAttribPointer(world.animation, 2, gl.FLOAT, false, 48, 40);
  gl.uniform3f(world.entityOffset, world.heroCar.position[0], world.heroCar.position[1], world.heroCar.position[2]);
  gl.uniform1f(world.entityYaw, -world.heroCar.yaw);
  gl.uniform1f(world.walkAmount, 0);
  gl.drawArrays(gl.TRIANGLES, 0, world.cockpit.vertexCount);
  const wheelAngle = world.driving?.steerAngle ?? 0;
  if (world.steeringWheel && Math.abs(wheelAngle - world.steeringWheelAngle) > .002) {
    const { vertices, colors, normals } = buildEntityVertices(mesh => addSteeringWheel(mesh, wheelAngle));
    gl.bindBuffer(gl.ARRAY_BUFFER, world.steeringWheel.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, packGeometry(vertices, colors, normals), gl.DYNAMIC_DRAW);
    world.steeringWheelAngle = wheelAngle;
  }
  if (world.steeringWheel) {
    gl.bindBuffer(gl.ARRAY_BUFFER, world.steeringWheel.buffer);
    gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, 48, 0);
    gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, 48, 12);
    gl.vertexAttribPointer(world.color, 4, gl.FLOAT, false, 48, 24);
    gl.vertexAttribPointer(world.animation, 2, gl.FLOAT, false, 48, 40);
    gl.drawArrays(gl.TRIANGLES, 0, world.steeringWheel.vertexCount);
  }
  gl.uniform3f(world.entityOffset, 0, 0, 0);
  gl.uniform1f(world.entityYaw, 0);
}

export function renderSmoke(ctx, world, timeSeconds) {
  const { gl } = ctx;
  const mesh = createMeshBuilder();
  for (const emitter of world.smokeEmitters) {
    for (let index = 0; index < emitter.count; index++) {
      const phase = (timeSeconds * emitter.speed + index / emitter.count) % 1;
      const angle = timeSeconds * .65 + index * 2.4;
      const radius = emitter.radius * (.2 + phase);
      const center = [
        emitter.origin[0] + Math.sin(angle) * radius,
        emitter.origin[1] + phase * emitter.height,
        emitter.origin[2] + Math.cos(angle * .8) * radius * .55
      ];
      const puffRadius = .045 + phase * emitter.radius * .72;
      const alpha = .28 * (1 - phase);
      addSmokeSphere(mesh, center, puffRadius, emitter.color, alpha);
    }
  }
  const smokeVertexCount = mesh.vertices.length / 3;
  if (!smokeVertexCount) return;
  gl.useProgram(world.program);
  gl.uniform3f(world.entityOffset, 0, 0, 0);
  gl.uniform1f(world.entityYaw, 0);
  gl.uniform1f(world.walkAmount, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, ctx.smokeBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, packGeometry(mesh.vertices, mesh.colors, mesh.normals), gl.DYNAMIC_DRAW);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, 48, 0);
  gl.enableVertexAttribArray(world.position);
  gl.enableVertexAttribArray(world.normal);
  gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, 48, 12);
  gl.enableVertexAttribArray(world.color);
  gl.vertexAttribPointer(world.color, 4, gl.FLOAT, false, 48, 24);
  gl.enableVertexAttribArray(world.animation);
  gl.vertexAttribPointer(world.animation, 2, gl.FLOAT, false, 48, 40);
  gl.drawArrays(gl.TRIANGLES, 0, smokeVertexCount);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
}

export function renderPatrol(gl, world, viewProjection, camera, timeSeconds) {
  if (!world.patrolBuffer || !world.patrolVertexCount || !world.patrolPeople?.length) return;
  gl.useProgram(world.program);
  gl.uniformMatrix4fv(world.viewProjection, false, viewProjection);
  gl.uniform3fv(world.cameraPosition, camera.position);
  gl.uniform3fv(world.lightDirection, world.currentLightDirection);
  gl.uniform3fv(world.fogColor, world.currentFogColor);
  gl.uniform1f(world.daylight, world.currentDaylight);
  gl.uniform1f(world.night, world.nightAmount);
  gl.uniform1f(world.time, timeSeconds);
  gl.bindBuffer(gl.ARRAY_BUFFER, world.patrolBuffer);
  gl.enableVertexAttribArray(world.position);
  gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, 48, 0);
  gl.enableVertexAttribArray(world.normal);
  gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, 48, 12);
  gl.enableVertexAttribArray(world.color);
  gl.vertexAttribPointer(world.color, 4, gl.FLOAT, false, 48, 24);
  gl.enableVertexAttribArray(world.animation);
  gl.vertexAttribPointer(world.animation, 2, gl.FLOAT, false, 48, 40);
  for (const person of world.patrolPeople) {
    // Skip drawing when the NPC is too close to the camera to avoid near-plane clipping/slicing.
    const dx = person.currentX - camera.position[0];
    const dz = person.currentZ - camera.position[2];
    if ((dx * dx + dz * dz) < 0.64) continue; // < 0.8m from camera center
    gl.uniform3f(world.entityOffset, person.currentX, getStreetSurfaceHeight(person.currentX, world.data?.street), person.currentZ);
    gl.uniform1f(world.entityYaw, person.yaw);
    gl.uniform1f(world.walkAmount, person.walkIntensity);
    gl.drawArrays(gl.TRIANGLES, person.vertexOffset, person.vertexCount);
  }
  gl.uniform3f(world.entityOffset, 0, 0, 0);
  gl.uniform1f(world.entityYaw, 0);
  gl.uniform1f(world.walkAmount, 0);
}

export function updateWorldLabels(canvas, world, camera, matrix) {
  const candidates = [];
  for (const label of world.labels) {
    const [x, y, z] = label.position;
    const clipX = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
    const clipY = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
    const clipZ = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
    const clipW = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
    const distance = Math.hypot(camera.position[0] - x, camera.position[2] - z);
    label.element.hidden = true;
    if (clipW <= 0 || distance > 30 ||
      Math.abs(clipX / clipW) >= 1 || Math.abs(clipY / clipW) >= 1 || Math.abs(clipZ / clipW) >= 1) continue;

    const screenX = (clipX / clipW * .5 + .5) * canvas.clientWidth;
    const screenY = (1 - (clipY / clipW * .5 + .5)) * canvas.clientHeight;
    const fontSize = Math.max(8, Math.min(13, 135 / clipW));
    const width = Math.max(80, Math.min(145, label.element.textContent.length * fontSize * .58 + 14));
    const charsPerLine = Math.max(1, (width - 14) / (fontSize * .58));
    const height = Math.max(24, Math.ceil(label.element.textContent.length / charsPerLine) * fontSize * 1.25 + 8);
    candidates.push({
      label,
      distance,
      screenX,
      screenY,
      fontSize,
      width,
      height,
      bounds: { left: screenX - width / 2, right: screenX + width / 2, top: screenY - height / 2, bottom: screenY + height / 2 }
    });
  }

  candidates.sort((a, b) => a.distance - b.distance);
  const visible = [];
  for (const candidate of candidates) {
    if (visible.length >= 7) break;
    const overlaps = visible.some(other =>
      candidate.bounds.left < other.bounds.right + 8 &&
      candidate.bounds.right + 8 > other.bounds.left &&
      candidate.bounds.top < other.bounds.bottom + 8 &&
      candidate.bounds.bottom + 8 > other.bounds.top
    );
    if (overlaps) continue;
    const { label, screenY, fontSize, width } = candidate;
    // Keep the label fully on screen on narrow viewports.
    const screenX = clampLabelScreenX(candidate.screenX, width, canvas.clientWidth);
    label.element.hidden = false;
    label.element.style.left = `${screenX}px`;
    label.element.style.top = `${screenY}px`;
    label.element.style.fontSize = `${fontSize}px`;
    visible.push(candidate);
  }
}
