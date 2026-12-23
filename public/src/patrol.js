const DEFAULT_SIDEWALK_MARGIN = 0.24;
const DEFAULT_PATROL_RADIUS = 0.2;
const DEFAULT_DOORWAY_CLEARANCE = 0.42;
const DEFAULT_LOOKAHEAD = 0.72;
const DEFAULT_PLAYER_YIELD_DISTANCE = 1.15;

/**
 * Minimum center-to-center distance between two cast members. Walkers treat
 * each other as blockers at this spacing, so nobody fuses with, stops on, or
 * shoves through another actor (or the bench reader's seat).
 */
export const PATROL_MIN_SEPARATION = 0.68;

/**
 * Ambient sidewalk behavior. Every patrol person is either the single pacer
 * (short back-and-forth spot by a stoop) or a horizon walker (one direction
 * forever, fading out at the street boundary and recycling at the far end).
 */
export const HORIZON_WALKER = Object.freeze({
  fadeMeters: 3.5,
  pacerHalfSpan: 1.4
});

function getHorizonBounds(worldData) {
  const street = worldData?.street || {};
  const bounds = worldData?.movementBounds || {};
  const centerZ = Number.isFinite(street.centerZ) ? street.centerZ : 0;
  const halfLength = (Number.isFinite(street.length) ? street.length : 80) / 2;
  const minZ = Number.isFinite(bounds.minZ) ? bounds.minZ : centerZ - halfLength;
  const maxZ = Number.isFinite(bounds.maxZ) ? bounds.maxZ : centerZ + halfLength;
  return { minZ, maxZ };
}

function horizonFade(person) {
  const travel = person.direction >= 0
    ? { toEnd: person.horizonMaxZ - person.currentZ, fromStart: person.currentZ - person.horizonMinZ }
    : { toEnd: person.currentZ - person.horizonMinZ, fromStart: person.horizonMaxZ - person.currentZ };
  const shortest = Math.min(travel.toEnd, travel.fromStart);
  return clamp(shortest / HORIZON_WALKER.fadeMeters, 0, 1);
}

const PROP_FOOTPRINTS = {
  newsstand: [0.6, 0.6],
  mailbox: [0.32, 0.32],
  trash: [0.36, 0.36],
  hydrant: [0.24, 0.24],
  tree: [0.24, 0.24],
  lamp: [0.1, 0.1],
  bench: [0.34, 0.92]
};

const NO_PATROLS = Object.freeze([]);

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function deterministicPhase(x, z) {
  return Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % (Math.PI * 2);
}

function normalizeWindowHour(hour) {
  return ((hour % 24) + 24) % 24;
}

export function clockHourFromPhase(phase) {
  const normalized = ((phase % 1) + 1) % 1;
  return (normalized * 24 + 12) % 24;
}

export function isHourInWindow(hour, window) {
  if (!Array.isArray(window) || window.length < 2) return false;
  const start = normalizeWindowHour(window[0]);
  const end = normalizeWindowHour(window[1]);
  if (start === end) return true;
  if (start < end) return hour >= start && hour < end;
  return hour >= start || hour < end;
}

function collectBenches(worldData) {
  const benches = [];
  for (const item of worldData.streetFurniture || []) {
    if (item.type !== "bench") continue;
    const [x, , z] = item.position;
    const facing = item.facing || (x < 0 ? 1 : -1);
    const id = item.id || `bench-${Math.round(x * 10)}-${Math.round(z * 10)}`;
    const slotCount = Math.max(1, Math.min(3, item.slots || 2));
    const spacing = item.slotSpacing ?? 0.42;
    const slots = [];
    for (let index = 0; index < slotCount; index++) {
      const offset = slotCount === 1 ? 0 : (index - (slotCount - 1) / 2) * spacing;
      slots.push({
        id: `${id}:${index}`,
        benchId: id,
        x: x + facing * 0.18,
        z: z + offset,
        yaw: facing >= 0 ? -Math.PI / 2 : Math.PI / 2,
        exitX: x + facing * 0.56
      });
    }
    benches.push({ id, x, z, facing, slots });
  }
  return benches;
}

function chooseRestSlot(person, laneX, benches, usedSlots) {
  const schedule = person.patrol.schedule;
  if (!schedule) return null;
  let bench = null;
  if (schedule.benchId) {
    bench = benches.find(candidate => candidate.id === schedule.benchId) || null;
  }
  if (!bench) {
    const minRouteZ = Math.min(person.patrol.startZ, person.patrol.endZ) - 2;
    const maxRouteZ = Math.max(person.patrol.startZ, person.patrol.endZ) + 2;
    bench = benches.find(candidate =>
      (candidate.x < 0) === (laneX < 0) &&
      candidate.z >= minRouteZ &&
      candidate.z <= maxRouteZ
    ) || null;
  }
  if (!bench) return null;
  const slot = bench.slots.find(candidate => !usedSlots.has(candidate.id));
  if (!slot) return null;
  usedSlots.add(slot.id);
  return slot;
}

function getSidewalkLaneBounds(x, street) {
  const roadHalf = (street?.width ?? 11) / 2;
  const sidewalkWidth = street?.sidewalkWidth ?? 1;
  const innerEdge = roadHalf + 0.04;
  const outerEdge = roadHalf + sidewalkWidth - DEFAULT_SIDEWALK_MARGIN;
  const curbEdge = roadHalf - 0.04;
  if (x < 0) {
    return { side: -1, minX: -outerEdge, maxX: -innerEdge, curbX: -curbEdge };
  }
  return { side: 1, minX: innerEdge, maxX: outerEdge, curbX: curbEdge };
}

function expandBox(box, padX, padZ = padX) {
  return {
    minX: box.minX - padX,
    maxX: box.maxX + padX,
    minZ: box.minZ - padZ,
    maxZ: box.maxZ + padZ
  };
}

function boxesOverlapZ(box, zMin, zMax) {
  return box.maxZ >= zMin && box.minZ <= zMax;
}

export function buildPatrolObstacles(worldData) {
  const doorways = [];
  const props = [];
  const buildingsById = new Map((worldData.buildings || []).map(b => [b.id, b]));

  for (const home of worldData.homes || []) {
    const doorX = home.entryPlaneX;
    const doorZ = home.doorCenterZ;
    const doorwayWidth = home.doorwayWidth || 1.45;
    const outsideDir = -(home.entryDirection || (doorX < 0 ? -1 : 1));
    const building = buildingsById.get(home.buildingId);
    const isBrownstone = building?.type === "brownstone";
    const depth = isBrownstone ? 1.05 : DEFAULT_DOORWAY_CLEARANCE;
    const xA = doorX;
    const xB = doorX + outsideDir * depth;
    doorways.push({
      id: home.id,
      minX: Math.min(xA, xB),
      maxX: Math.max(xA, xB),
      minZ: doorZ - doorwayWidth / 2 - 0.04,
      maxZ: doorZ + doorwayWidth / 2 + 0.04
    });
  }

  for (const item of worldData.streetFurniture || []) {
    const footprint = PROP_FOOTPRINTS[item.type];
    if (!footprint) continue;
    const [x, , z] = item.position;
    props.push({
      kind: item.type,
      minX: x - footprint[0],
      maxX: x + footprint[0],
      minZ: z - footprint[1],
      maxZ: z + footprint[1]
    });
  }

  for (const animal of worldData.animals || []) {
    if (animal.type !== "dog") continue;
    const [x, , z] = animal.position;
    props.push({
      kind: "dog",
      minX: x - 0.35,
      maxX: x + 0.35,
      minZ: z - 0.72,
      maxZ: z + 0.72
    });
  }

  for (const person of worldData.people || []) {
    if (person.patrol) continue;
    const [x, , z] = person.position;
    props.push({
      kind: "citizen",
      minX: x - 0.2,
      maxX: x + 0.2,
      minZ: z - 0.2,
      maxZ: z + 0.2
    });
  }

  for (const prop of worldData.inspectableProps?.props || []) {
    const home = prop?.home?.position;
    const bounds = prop?.inspect?.bounds;
    if (!home || !bounds) continue;
    props.push({
      kind: "inspectable",
      minX: home.x - bounds.width / 2,
      maxX: home.x + bounds.width / 2,
      minZ: home.z - bounds.depth / 2,
      maxZ: home.z + bounds.depth / 2
    });
  }

  for (const car of worldData.cars || []) {
    const [x, , z] = car.position;
    props.push({
      kind: "car",
      minX: x - 1.05,
      maxX: x + 1.05,
      minZ: z - 2.1,
      maxZ: z + 2.1
    });
  }

  return { doorways, props, street: worldData.street };
}

export function createPatrolStates(patrolPeople, worldData) {
  const benches = collectBenches(worldData);
  const usedSlots = new Set();
  const horizon = getHorizonBounds(worldData);
  // Exactly one pacer: the first scheduled non-loop patrol, else the first non-loop person.
  let pacerIndex = -1;
  for (let i = 0; i < patrolPeople.length; i += 1) {
    if (patrolPeople[i]?.patrol?.loop) continue;
    if (patrolPeople[i]?.patrol?.schedule?.benchId) {
      pacerIndex = i;
      break;
    }
  }
  if (pacerIndex < 0) {
    for (let i = 0; i < patrolPeople.length; i += 1) {
      if (!patrolPeople[i]?.patrol?.loop) { pacerIndex = i; break; }
    }
  }
  return patrolPeople.map((person, index) => {
    const bounds = getSidewalkLaneBounds(person.position[0], worldData.street);
    const laneX = clamp(person.position[0], bounds.minX, bounds.maxX);
    const loop = person.patrol?.loop || null;
    const isLoop = Boolean(loop);
    const isPacer = !isLoop && index === pacerIndex;
    const routeStartZ = person.patrol.startZ;
    const routeEndZ = person.patrol.endZ;
    const rawZ = clamp(person.position[2], Math.min(routeStartZ, routeEndZ), Math.max(routeStartZ, routeEndZ));
    const initialZ = isPacer ? rawZ : clamp(rawZ, horizon.minZ, horizon.maxZ);
    // The pacer owns a short waiting spot; everybody else walks the horizon.
    const startZ = isPacer ? initialZ - HORIZON_WALKER.pacerHalfSpan : routeStartZ;
    const endZ = isPacer ? initialZ + HORIZON_WALKER.pacerHalfSpan : routeEndZ;
    const goingToEnd = Math.abs(initialZ - endZ) > 0.05;
    const loopDirection = loop?.direction === -1 ? -1 : 1;
    const direction = isLoop
      ? ((endZ - startZ) >= 0 ? loopDirection : -loopDirection)
      : isPacer
        ? ((goingToEnd ? endZ : startZ) >= initialZ ? 1 : -1)
        : (index % 2 === 0 ? 1 : -1);
    const targetZ = isLoop
      ? (direction >= 0 ? Math.max(startZ, endZ) : Math.min(startZ, endZ))
      : isPacer
        ? (direction >= 0 ? endZ : startZ)
        : (direction >= 0 ? horizon.maxZ : horizon.minZ);
    const restSlot = isPacer ? chooseRestSlot(person, laneX, benches, usedSlots) : null;
    const loopSpawnZ = isLoop
      ? (direction >= 0 ? Math.min(startZ, endZ) : Math.max(startZ, endZ))
      : initialZ;

    return {
      ...person,
      id: person.id || `patrol-${index + 1}`,
      mode: isLoop ? "loop" : isPacer ? "pacer" : "horizon",
      pacer: isPacer,
      fade: 1,
      hidden: false,
      horizonMinZ: horizon.minZ,
      horizonMaxZ: horizon.maxZ,
      laneX,
      laneBounds: bounds,
      currentX: laneX,
      currentZ: isLoop ? loopSpawnZ : initialZ,
      startZ,
      endZ,
      targetZ,
      direction,
      pauseTimer: 0,
      yaw: patrolYawForMovement(0, direction),
      walkIntensity: 1,
      radius: DEFAULT_PATROL_RADIUS,
      phase: deterministicPhase(laneX, initialZ),
      schedule: person.patrol.schedule || null,
      restSlot,
      resting: false,
      restingApproach: false,
      restingExit: false,
      stuckTimer: 0,
      offDuty: false,
      loopCooldownRemaining: 0,
      loopCooldownSeconds: Math.max(0, loop?.cooldownSeconds ?? 60),
      loopSpawnZ
    };
  });
}

function isLaneClearAtX(candidateX, zMin, zMax, radius, obstacles, otherPatrols, selfId) {
  for (const doorway of obstacles.doorways) {
    const box = expandBox(doorway, radius, 0.04);
    if (boxesOverlapZ(box, zMin, zMax) && candidateX > box.minX && candidateX < box.maxX) {
      return false;
    }
  }
  for (const prop of obstacles.props) {
    const box = expandBox(prop, radius, 0.06);
    if (boxesOverlapZ(box, zMin, zMax) && candidateX > box.minX && candidateX < box.maxX) {
      return false;
    }
  }
  for (const other of otherPatrols) {
    if (other.id === selfId) continue;
    const gap = Math.max(0.12, PATROL_MIN_SEPARATION - radius - other.radius);
    const minZ = other.currentZ - (radius + other.radius + gap);
    const maxZ = other.currentZ + (radius + other.radius + gap);
    if (zMax >= minZ && zMin <= maxZ && Math.abs(candidateX - other.currentX) < PATROL_MIN_SEPARATION) {
      return false;
    }
  }
  return true;
}

function isLateralPathClear(fromX, toX, currentZ, radius, obstacles, otherPatrols, selfId) {
  const minSampleX = Math.min(fromX, toX);
  const maxSampleX = Math.max(fromX, toX);
  const zMin = currentZ - radius * 0.5;
  const zMax = currentZ + radius * 0.5;
  for (const prop of obstacles.props) {
    const box = expandBox(prop, radius, 0.04);
    if (boxesOverlapZ(box, zMin, zMax) && maxSampleX > box.minX && minSampleX < box.maxX) {
      return false;
    }
  }
  for (const doorway of obstacles.doorways) {
    const box = expandBox(doorway, radius, 0.04);
    if (boxesOverlapZ(box, zMin, zMax) && maxSampleX > box.minX && minSampleX < box.maxX) {
      return false;
    }
  }
  for (const other of otherPatrols) {
    if (other.id === selfId) continue;
    const gap = Math.max(0.12, PATROL_MIN_SEPARATION - radius - other.radius);
    const minZ = other.currentZ - (radius + other.radius + gap);
    const maxZ = other.currentZ + (radius + other.radius + gap);
    const oxMin = other.currentX - PATROL_MIN_SEPARATION;
    const oxMax = other.currentX + PATROL_MIN_SEPARATION;
    if (zMax >= minZ && zMin <= maxZ && maxSampleX > oxMin && minSampleX < oxMax) {
      return false;
    }
  }
  return true;
}

/** Smallest center-to-center distance among current patrol positions. */
export function measureMinPatrolSpacing(states) {
  let min = Infinity;
  for (let i = 0; i < (states?.length || 0); i += 1) {
    for (let j = i + 1; j < states.length; j += 1) {
      const dx = states[j].currentX - states[i].currentX;
      const dz = states[j].currentZ - states[i].currentZ;
      const dist = Math.hypot(dx, dz);
      if (dist < min) min = dist;
    }
  }
  return min;
}

function chooseTargetLaneX(person, obstacles, otherPatrols) {
  const lookAheadZ = person.currentZ + person.direction * DEFAULT_LOOKAHEAD;
  // Match the forward-motion clearance radius so a blocker at the walker's edge
  // always triggers a sidestep instead of a silent wedge.
  const zMin = Math.min(person.currentZ - person.radius, lookAheadZ);
  const zMax = Math.max(person.currentZ + person.radius, lookAheadZ);
  const { minX, maxX, curbX } = person.laneBounds;

  if (
    isLaneClearAtX(person.laneX, zMin, zMax, person.radius, obstacles, otherPatrols, person.id) &&
    isLateralPathClear(person.currentX, person.laneX, person.currentZ, person.radius, obstacles, otherPatrols, person.id)
  ) {
    return { x: person.laneX, clear: true };
  }
  if (isLaneClearAtX(person.currentX, zMin, zMax, person.radius, obstacles, otherPatrols, person.id)) {
    return { x: person.currentX, clear: true };
  }

  const candidates = [];
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    candidates.push(minX + ((maxX - minX) * i) / steps);
  }
  candidates.push(curbX);
  // Shallow gutter detour: when a lamp/bench/citizen blocks the whole
  // sidewalk, step just off the curb instead of walking through it.
  for (let offset = .28; offset <= 1.12; offset += .28) {
    candidates.push(curbX - person.laneBounds.side * offset);
  }
  candidates.sort((a, b) => Math.abs(a - person.currentX) - Math.abs(b - person.currentX));

  for (const candidate of candidates) {
    if (
      isLaneClearAtX(candidate, zMin, zMax, person.radius, obstacles, otherPatrols, person.id) &&
      isLateralPathClear(person.currentX, candidate, person.currentZ, person.radius, obstacles, otherPatrols, person.id)
    ) {
      return { x: candidate, clear: true };
    }
  }
  for (const candidate of candidates) {
    if (isLaneClearAtX(candidate, zMin, zMax, person.radius, obstacles, otherPatrols, person.id)) {
      return { x: candidate, clear: true };
    }
  }
  return { x: curbX, clear: false };
}

function isPlayerBlockingAhead(person, playerPos) {
  if (!playerPos) return false;
  const dz = playerPos[2] - person.currentZ;
  const dx = Math.abs(playerPos[0] - person.currentX);
  const aheadDist = dz * person.direction;
  return aheadDist > -0.25 && aheadDist < DEFAULT_PLAYER_YIELD_DISTANCE && dx < 0.72;
}

function normalizeAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

export function patrolYawForMovement(dx, dz) {
  if (Math.abs(dx) + Math.abs(dz) <= 1e-9) return 0;
  return normalizeAngle(Math.atan2(dx, dz) + Math.PI);
}

function facePatrolMovement(person, startX, startZ) {
  const dx = person.currentX - startX;
  const dz = person.currentZ - startZ;
  if (Math.hypot(dx, dz) > 1e-6) person.yaw = patrolYawForMovement(dx, dz);
}

function updateYawToward(person, targetYaw, delta, rate = 6) {
  const diff = normalizeAngle(targetYaw - person.yaw);
  person.yaw += diff * Math.min(1, delta * rate);
}

function targetZForDirection(person, direction) {
  return direction >= 0
    ? Math.max(person.startZ, person.endZ)
    : Math.min(person.startZ, person.endZ);
}

/**
 * One-way loop walker: walks continuously in one direction, hides at the far
 * end, waits for a cooldown, then reappears at the spawn point facing the same
 * direction. No turn-around, no bench rest.
 */
function stepLoopWalker(person, obstacles, _playerPos, delta, patrolStates) {
  person.offDuty = false;
  person.resting = false;
  person.restingApproach = false;
  person.restingExit = false;
  person.pauseTimer = 0;

  if (person.hidden) {
    person.loopCooldownRemaining = Math.max(0, (person.loopCooldownRemaining || 0) - delta);
    person.fade = 0;
    person.walkIntensity = 0;
    if (person.loopCooldownRemaining > 0) return;
    // Respawn at start facing the same direction (fade stays 0 this frame so
    // the position jump is invisible; next frame resumes normal walking).
    person.hidden = false;
    person.currentX = person.laneX;
    person.currentZ = person.loopSpawnZ;
    person.stuckTimer = 0;
    person.fade = 0;
    person.walkIntensity = 0;
    person.yaw = patrolYawForMovement(0, person.direction);
    return;
  }

  const startX = person.currentX;
  const startZ = person.currentZ;
  const speed = person.patrol.speed || 0.8;
  updateYawToward(person, patrolYawForMovement(0, person.direction), delta, 9);

  const { x: desiredX } = chooseTargetLaneX(person, obstacles, patrolStates);
  const dx = desiredX - person.currentX;
  const maxLateralStep = speed * 2.2 * delta;
  const nextX = Math.abs(dx) <= maxLateralStep
    ? desiredX
    : person.currentX + Math.sign(dx) * maxLateralStep;
  if (isLaneClearAtX(
    nextX,
    person.currentZ - person.radius * 0.7,
    person.currentZ + person.radius * 0.7,
    person.radius,
    obstacles,
    patrolStates,
    person.id
  )) {
    person.currentX = nextX;
  }

  const step = speed * delta * person.direction;
  const nextZ = person.currentZ + step;
  const others = person.stuckTimer > 2.5 ? NO_PATROLS : patrolStates;
  const immediateClear = isLaneClearAtX(
    person.currentX,
    nextZ - person.radius,
    nextZ + person.radius,
    person.radius,
    obstacles,
    others,
    person.id
  );
  if (immediateClear) {
    person.currentZ = nextZ;
    person.walkIntensity += (1 - person.walkIntensity) * Math.min(1, delta * 10);
    person.stuckTimer = 0;
  } else {
    person.walkIntensity += (0 - person.walkIntensity) * Math.min(1, delta * 10);
    person.stuckTimer += delta;
  }

  // Last-resort: if blocked too long, skip to end and hide (keeps one-way contract).
  if (person.stuckTimer > 6) {
    person.currentZ = person.targetZ;
    person.stuckTimer = 0;
  }

  const reachedEnd = person.direction >= 0
    ? person.currentZ >= person.targetZ
    : person.currentZ <= person.targetZ;
  if (reachedEnd) {
    person.currentZ = person.targetZ;
    person.hidden = true;
    person.fade = 0;
    person.walkIntensity = 0;
    person.loopCooldownRemaining = person.loopCooldownSeconds;
    person.yaw = patrolYawForMovement(0, person.direction);
    return;
  }

  facePatrolMovement(person, startX, startZ);
  person.fade = 1;
}

/**
 * One horizon walker step: keep the same heading forever, sidestep props, fade
 * out at the boundary, and recycle invisibly at the opposite end. Never turns
 * around in front of the player and never allocates.
 */
function stepHorizonWalker(person, obstacles, playerPos, delta, patrolStates) {
  person.offDuty = false;
  person.resting = false;
  person.pauseTimer = 0;
  const startX = person.currentX;
  const startZ = person.currentZ;
  const speed = person.patrol.speed || 0.8;
  updateYawToward(person, patrolYawForMovement(0, person.direction), delta, 9);

  const { x: desiredX } = chooseTargetLaneX(person, obstacles, patrolStates);
  const dx = desiredX - person.currentX;
  const maxLateralStep = speed * 2.2 * delta;
  const nextX = Math.abs(dx) <= maxLateralStep
    ? desiredX
    : person.currentX + Math.sign(dx) * maxLateralStep;
  if (isLaneClearAtX(
    nextX,
    person.currentZ - person.radius * 0.7,
    person.currentZ + person.radius * 0.7,
    person.radius,
    obstacles,
    patrolStates,
    person.id
  )) {
    person.currentX = nextX;
  }

  const step = speed * delta * person.direction;
  const nextZ = person.currentZ + step;
  // After a long head-on standoff, let walkers slip past each other instead of
  // freezing on camera forever (props and doorways still block them).
  const others = person.stuckTimer > 2.5 ? NO_PATROLS : patrolStates;
  // Clearance is tested at the *next* position only: a swept range would count
  // an obstacle already passed behind the walker as forever blocking ahead.
  const immediateClear = isLaneClearAtX(
    person.currentX,
    nextZ - person.radius,
    nextZ + person.radius,
    person.radius,
    obstacles,
    others,
    person.id
  );
  if (immediateClear) {
    person.currentZ = nextZ;
    person.walkIntensity += (1 - person.walkIntensity) * Math.min(1, delta * 10);
  } else {
    // Never U-turn and never back up: hold position while the lateral logic
    // steps around the blocker, then continue in the same direction.
    person.walkIntensity += (0 - person.walkIntensity) * Math.min(1, delta * 10);
  }
  person.stuckTimer = immediateClear ? 0 : person.stuckTimer + delta;

  // Last-resort rescue: if a prop cluster seals the lane for several seconds,
  // recycle invisibly at the far horizon instead of freezing forever.
  if (person.stuckTimer > 6) {
    person.currentZ = person.direction >= 0 ? person.horizonMinZ : person.horizonMaxZ;
    person.stuckTimer = 0;
    person.fade = 0;
    person.yaw = patrolYawForMovement(0, person.direction);
    return;
  }

  // Recycle only after crossing the far boundary in the travel direction
  // (always fully faded out by then).
  let recycled = false;
  if (person.direction >= 0 && person.currentZ >= person.horizonMaxZ) {
    person.currentZ = person.horizonMinZ;
    recycled = true;
  } else if (person.direction < 0 && person.currentZ <= person.horizonMinZ) {
    person.currentZ = person.horizonMaxZ;
    recycled = true;
  }
  if (recycled) person.yaw = patrolYawForMovement(0, person.direction);
  else facePatrolMovement(person, startX, startZ);
  person.fade = horizonFade(person);
}

export function stepPatrolStates(patrolStates, obstacles, playerPos, delta, clockHour = 12) {
  if (!patrolStates || patrolStates.length === 0) return;

  for (const person of patrolStates) {
    const frameStartX = person.currentX;
    const frameStartZ = person.currentZ;
    if (person.mode === "loop") {
      stepLoopWalker(person, obstacles, playerPos, delta, patrolStates);
      continue;
    }
    if (person.mode === "horizon") {
      stepHorizonWalker(person, obstacles, playerPos, delta, patrolStates);
      continue;
    }
    const schedule = person.schedule;
    const active = !schedule || !Array.isArray(schedule.active) || isHourInWindow(clockHour, schedule.active);
    const restDue = Boolean(schedule && Array.isArray(schedule.rest) && person.restSlot && isHourInWindow(clockHour, schedule.rest));

    if (!active) {
      person.offDuty = true;
      person.resting = false;
      person.restingApproach = false;
      person.walkIntensity += (0 - person.walkIntensity) * Math.min(1, delta * 10);
      continue;
    }
    person.offDuty = false;

    if (person.resting) {
      const slot = person.restSlot;
      if (restDue && slot) {
        const settle = Math.min(1, delta * 10);
        person.currentX += (slot.x - person.currentX) * settle;
        person.currentZ += (slot.z - person.currentZ) * settle;
        person.walkIntensity += (0 - person.walkIntensity) * Math.min(1, delta * 10);
        if (Math.hypot(person.currentX - frameStartX, person.currentZ - frameStartZ) > 1e-6) {
          facePatrolMovement(person, frameStartX, frameStartZ);
        } else {
          updateYawToward(person, slot.yaw, delta, 5);
        }
        continue;
      }
      // Rest window ended: step out smoothly (no teleport snap) toward the bench exit.
      person.resting = false;
      person.restingExit = Boolean(slot);
      person.pauseTimer = 0;
      person.walkIntensity = 0;
      person.stuckTimer = 0;
      if (!slot) {
        // No slot metadata; resume route from current position.
        const { startZ, endZ } = person;
        if (Math.abs(person.currentZ - startZ) <= Math.abs(person.currentZ - endZ)) {
          person.direction = endZ >= startZ ? 1 : -1;
          person.targetZ = endZ;
        } else {
          person.direction = startZ >= endZ ? 1 : -1;
          person.targetZ = startZ;
        }
      }
    }

    if (person.restingExit) {
      const slot = person.restSlot;
      if (!slot || restDue) {
        // Rest started again or slot missing: cancel exit.
        person.restingExit = false;
      } else {
        const dx = slot.exitX - person.currentX;
        const maxStep = 0.75 * delta;
        if (Math.abs(dx) <= Math.max(0.02, maxStep)) {
          person.currentX = slot.exitX;
          person.currentZ = slot.z;
          person.restingExit = false;
          person.walkIntensity = 0;
          person.stuckTimer = 0;
          const { startZ, endZ } = person;
          if (Math.abs(person.currentZ - startZ) <= Math.abs(person.currentZ - endZ)) {
            person.direction = endZ >= startZ ? 1 : -1;
            person.targetZ = endZ;
          } else {
            person.direction = startZ >= endZ ? 1 : -1;
            person.targetZ = startZ;
          }
          person.pauseTimer = 0.1;
          person.yaw = patrolYawForMovement(0, person.direction);
        } else {
          const nextX = person.currentX + Math.sign(dx) * maxStep;
          const lateralClear = isLateralPathClear(
            person.currentX, nextX, person.currentZ, person.radius, obstacles, patrolStates, person.id
          );
          if (lateralClear) {
            person.currentX = nextX;
            person.stuckTimer = 0;
          } else {
            person.stuckTimer += delta;
            // If blocked too long, give up the smooth exit and resume from current position.
            if (person.stuckTimer > 1.2) {
              person.restingExit = false;
              person.stuckTimer = 0;
              const { startZ, endZ } = person;
              if (Math.abs(person.currentZ - startZ) <= Math.abs(person.currentZ - endZ)) {
                person.direction = endZ >= startZ ? 1 : -1;
                person.targetZ = endZ;
              } else {
                person.direction = startZ >= endZ ? 1 : -1;
                person.targetZ = startZ;
              }
            }
          }
          person.walkIntensity += ((lateralClear ? 0.45 : 0) - person.walkIntensity) * Math.min(1, delta * 10);
          // Face the exit direction while stepping out.
          const exitYaw = patrolYawForMovement(Math.sign(dx), 0);
          if (lateralClear) facePatrolMovement(person, frameStartX, frameStartZ);
          else updateYawToward(person, exitYaw, delta, 6);
        }
        continue;
      }
    }

    if (person.restingApproach && !restDue) {
      person.restingApproach = false;
      person.stuckTimer = 0;
      person.targetZ = targetZForDirection(person, person.direction);
    }

    if (restDue && !person.restingApproach && !person.restingExit && person.restSlot) {
      const slot = person.restSlot;
      const sameSide = (slot.x < 0) === (person.currentX < 0);
      const nearSlot = sameSide &&
        Math.abs(person.currentZ - slot.z) <= 2.4 &&
        Math.abs(person.currentX - slot.x) <= 2.2;
      if (nearSlot) {
        person.restingApproach = true;
        person.stuckTimer = 0;
        const dz = slot.z - person.currentZ;
        if (Math.abs(dz) > 0.04) person.direction = dz >= 0 ? 1 : -1;
        person.targetZ = slot.z;
        person.pauseTimer = 0;
      }
    }

    if (person.restingApproach) {
      const slot = person.restSlot;
      if (!slot) {
        person.restingApproach = false;
      } else {
        const dz = slot.z - person.currentZ;
        if (Math.abs(dz) <= 0.07) {
          person.currentZ = slot.z;
          const dx = slot.x - person.currentX;
          const maxStep = 0.75 * delta;
          let lateralMoved = false;
          if (Math.abs(dx) <= Math.max(0.02, maxStep)) {
            person.currentX = slot.x;
            person.resting = true;
            person.restingApproach = false;
            person.walkIntensity = 0;
            person.stuckTimer = 0;
          } else {
            const nextX = person.currentX + Math.sign(dx) * maxStep;
            const lateralClear = isLateralPathClear(
              person.currentX, nextX, person.currentZ, person.radius, obstacles, patrolStates, person.id
            );
            if (lateralClear) {
              person.currentX = nextX;
              person.stuckTimer = 0;
              lateralMoved = true;
            } else {
              person.stuckTimer += delta;
              if (person.stuckTimer > 1.2) {
                // Give up approaching this bench; resume normal route.
                person.restingApproach = false;
                person.stuckTimer = 0;
                person.targetZ = targetZForDirection(person, person.direction);
              }
            }
            person.walkIntensity += ((lateralClear ? 0.45 : 0) - person.walkIntensity) * Math.min(1, delta * 10);
          }
          if (person.resting) updateYawToward(person, slot.yaw, delta, 6);
          else if (lateralMoved) facePatrolMovement(person, frameStartX, frameStartZ);
          else updateYawToward(person, slot.yaw, delta, 6);
          continue;
        }
      }
    }

    const targetYaw = patrolYawForMovement(0, person.direction);
    updateYawToward(person, targetYaw, delta, 9);

    if (person.pauseTimer > 0) {
      person.pauseTimer = Math.max(0, person.pauseTimer - delta);
      person.walkIntensity += (0 - person.walkIntensity) * Math.min(1, delta * 10);
      continue;
    }

    if (isPlayerBlockingAhead(person, playerPos)) {
      person.walkIntensity += (0 - person.walkIntensity) * Math.min(1, delta * 12);
      continue;
    }

    const { x: desiredX } = chooseTargetLaneX(person, obstacles, patrolStates);
    const dx = desiredX - person.currentX;
    const maxLateralStep = (person.patrol.speed || 0.8) * 2.2 * delta;
    const nextX = Math.abs(dx) <= maxLateralStep
      ? desiredX
      : person.currentX + Math.sign(dx) * maxLateralStep;
    // Keep full circular clearance in Z (expandBox adds 0.06m, so 0.7 * radius
    // + 0.06m = exact radius clearance around props when sliding laterally).
    if (isLaneClearAtX(
      nextX,
      person.currentZ - person.radius * 0.7,
      person.currentZ + person.radius * 0.7,
      person.radius,
      obstacles,
      patrolStates,
      person.id
    )) {
      person.currentX = nextX;
    }

    // Never step forward in Z into an obstacle; sidestep first until the immediate lane is clear
    const step = (person.patrol.speed || 0.8) * delta * person.direction;
    const nextZ = person.currentZ + step;
    const immediateClear = isLaneClearAtX(
      person.currentX,
      Math.min(person.currentZ, nextZ) - person.radius,
      Math.max(person.currentZ, nextZ) + person.radius,
      person.radius,
      obstacles,
      patrolStates,
      person.id
    );
    if (!immediateClear && !person.restingApproach) {
      person.walkIntensity += (0.4 - person.walkIntensity) * Math.min(1, delta * 10);
      person.stuckTimer += delta;
      // Never walk through a blocker: give the detour a moment, then turn back.
      if (person.stuckTimer > 1.5) {
        person.direction *= -1;
        person.targetZ = targetZForDirection(person, person.direction);
        person.stuckTimer = 0;
        person.pauseTimer = .4;
      }
      facePatrolMovement(person, frameStartX, frameStartZ);
      continue;
    }
    person.stuckTimer = 0;

    if (person.restingApproach) {
      const reachedRestZ = person.direction > 0 ? nextZ >= person.targetZ : nextZ <= person.targetZ;
      person.currentZ = reachedRestZ ? person.targetZ : nextZ;
      person.walkIntensity += (0.75 - person.walkIntensity) * Math.min(1, delta * 10);
      facePatrolMovement(person, frameStartX, frameStartZ);
      continue;
    }

    const reachedEnd = person.direction > 0 ? nextZ >= person.targetZ : nextZ <= person.targetZ;

    if (reachedEnd) {
      if (Math.abs(person.currentZ - person.targetZ) <= Math.abs(step) + 0.05) {
        person.currentZ = person.targetZ;
      }
      person.direction *= -1;
      person.targetZ = targetZForDirection(person, person.direction);
      person.pauseTimer = person.patrol.pauseAtEnds ?? 1.5;
      person.walkIntensity += (0 - person.walkIntensity) * Math.min(1, delta * 10);
      facePatrolMovement(person, frameStartX, frameStartZ);
    } else {
      person.currentZ = nextZ;
      person.walkIntensity += (1 - person.walkIntensity) * Math.min(1, delta * 10);
      facePatrolMovement(person, frameStartX, frameStartZ);
    }
  }
}
