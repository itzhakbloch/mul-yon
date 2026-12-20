// Declarative exploration missions, sonar fog-of-war cartography, and a
// field-journal discovery catalog. Pure and platform-neutral: no DOM,
// WebGL, storage, network, wall clock, or global RNG.

export const DISCOVERY_MISSIONS_VERSION = 1;
export const MISSION_KINDS = Object.freeze(["scan", "photograph", "reach", "dock", "map", "catalog"]);
export const MISSION_STATUSES = Object.freeze(["available", "active", "completed"]);

export const MISSION_CATALOG = Object.freeze([
  Object.freeze({
    id: "scan-harbor-tugboat",
    worldId: "harbor-reef-dive",
    realm: "real-world",
    kind: "scan",
    targetId: "harbor-tugboat",
    requiredEvidence: 1,
    badgeId: "harbor-surveyor",
    cardId: "card-harbor-tug",
    title: "Scan the harbor tugboat",
    description: "Run a hull scan on the wooden tugboat resting on the reef shelf."
  }),
  Object.freeze({
    id: "photograph-reef-school",
    worldId: "harbor-reef-dive",
    realm: "real-world",
    kind: "photograph",
    targetId: "harbor-sardine-school",
    requiredEvidence: 1,
    badgeId: "reef-photographer",
    cardId: "card-reef-schooling",
    title: "Photograph the reef school",
    description: "Frame and photograph the silver sardine school without scattering it."
  }),
  Object.freeze({
    id: "reach-lunar-beacon",
    worldId: "lunar-base",
    realm: "real-world",
    kind: "reach",
    targetId: "lunar-beacon-1",
    requiredEvidence: 1,
    badgeId: "lunar-navigator",
    cardId: "card-lunar-beacon",
    title: "Reach the lunar beacon",
    description: "Cross the cratered plain and reach the lunar navigation beacon."
  }),
  Object.freeze({
    id: "dock-orbital-station",
    worldId: "solar-orbit",
    realm: "real-world",
    kind: "dock",
    targetId: "orbital-station-alpha",
    requiredEvidence: 1,
    badgeId: "orbital-docker",
    cardId: "card-orbital-station",
    title: "Dock at the orbital station",
    description: "Match the station's velocity and latch onto the orbital docking ring."
  }),
  Object.freeze({
    id: "map-trench-ridge",
    worldId: "abyssal-trench",
    realm: "fiction",
    kind: "map",
    targetId: "trench-vent-alpha",
    requiredEvidence: 3,
    badgeId: "trench-cartographer",
    cardId: "card-trench-vents",
    title: "Map the hydrothermal ridge",
    description: "Sonar-map three cells along the trench vent ridge."
  }),
  Object.freeze({
    id: "catalog-kepler-crystals",
    worldId: "kepler-outpost",
    realm: "fiction",
    kind: "catalog",
    targetId: "crystal-flora-0",
    requiredEvidence: 1,
    badgeId: "xenobotanist",
    cardId: "card-kepler-crystals",
    title: "Catalog the Kepler crystals",
    description: "Catalog a bioluminescent crystal cluster at the alien outpost."
  })
]);

export const DISCOVERY_CARDS = Object.freeze([
  Object.freeze({
    id: "card-harbor-tug",
    realm: "real-world",
    category: "marine-engineering",
    title: "Harbor tugboats",
    fact: "Tugboats trade speed for thrust: oversized propellers and low gearing let them push or pull much larger vessels in tight harbors.",
    missionId: "scan-harbor-tugboat"
  }),
  Object.freeze({
    id: "card-reef-schooling",
    realm: "real-world",
    category: "marine-biology",
    title: "Why reef fish school",
    fact: "Schooling dilutes predator risk and improves hydrodynamics: fish align with neighbors, keep spacing, and turn together as a group.",
    missionId: "photograph-reef-school"
  }),
  Object.freeze({
    id: "card-lunar-beacon",
    realm: "real-world",
    category: "astronomy",
    title: "Lunar navigation beacons",
    fact: "The Moon has no atmosphere to bend radio signals, so surface beacons give crisp line-of-sight references for landing and rover navigation.",
    missionId: "reach-lunar-beacon"
  }),
  Object.freeze({
    id: "card-orbital-station",
    realm: "real-world",
    category: "space-engineering",
    title: "Docking in orbit",
    fact: "Orbital docking is a velocity problem first: matching the station's vector matters more than closing the visual distance.",
    missionId: "dock-orbital-station"
  }),
  Object.freeze({
    id: "card-trench-vents",
    realm: "fiction",
    category: "expedition-lore",
    title: "The glowing ridge",
    fact: "Expedition lore: the trench vents pulse in slow amber waves, and the survey dome logs each plume as a living landmark.",
    missionId: "map-trench-ridge"
  }),
  Object.freeze({
    id: "card-kepler-crystals",
    realm: "fiction",
    category: "xenobiology",
    title: "Kepler crystal flora",
    fact: "Frontier notes: Kepler crystals store light between storms and release it as a soft teal glow, which the survey array uses as a natural beacon.",
    missionId: "catalog-kepler-crystals"
  })
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function numberOr(value, fallback) {
  return isFiniteNumber(value) ? value : fallback;
}

export function getMissionById(id) {
  return MISSION_CATALOG.find(mission => mission.id === id) ?? null;
}

export function getDiscoveryCard(id) {
  return DISCOVERY_CARDS.find(card => card.id === id) ?? null;
}

export function listDiscoveryCards(filter = {}) {
  return DISCOVERY_CARDS.filter(card =>
    (filter.realm === undefined || card.realm === filter.realm) &&
    (filter.category === undefined || card.category === filter.category)
  );
}

export function createDiscoveryState() {
  return {
    version: DISCOVERY_MISSIONS_VERSION,
    step: 0,
    activeMissionId: null,
    missions: Object.fromEntries(MISSION_CATALOG.map(mission => [mission.id, {
      id: mission.id,
      status: "available",
      progress: 0,
      evidence: [],
      completedAtStep: null
    }])),
    badges: [],
    catalog: []
  };
}

export function normalizeDiscoveryState(state) {
  if (!isPlainObject(state) || state.version !== DISCOVERY_MISSIONS_VERSION) return createDiscoveryState();
  const base = createDiscoveryState();
  const missions = {};
  for (const mission of MISSION_CATALOG) {
    const entry = isPlainObject(state.missions?.[mission.id]) ? state.missions[mission.id] : {};
    const status = entry.status === "completed" ? "completed" : entry.status === "active" ? "active" : "available";
    const evidence = Array.isArray(entry.evidence)
      ? [...new Set(entry.evidence.filter(item => typeof item === "string"))]
      : [];
    missions[mission.id] = {
      id: mission.id,
      status,
      progress: status === "completed" ? 1 : status === "active" ? clamp(numberOr(entry.progress, 0), 0, 1) : 0,
      evidence,
      completedAtStep: status === "completed" ? Math.max(0, Math.floor(numberOr(entry.completedAtStep, 0))) : null
    };
  }
  const activeMissionId = typeof state.activeMissionId === "string" && missions[state.activeMissionId] && missions[state.activeMissionId].status === "active"
    ? state.activeMissionId
    : null;
  const badges = [];
  const badgeIds = new Set();
  for (const badge of Array.isArray(state.badges) ? state.badges : []) {
    if (!isPlainObject(badge) || typeof badge.id !== "string" || badgeIds.has(badge.id)) continue;
    const mission = MISSION_CATALOG.find(entry => entry.badgeId === badge.id);
    if (!mission) continue;
    badgeIds.add(badge.id);
    badges.push({ id: badge.id, missionId: mission.id, label: typeof badge.label === "string" ? badge.label : mission.title, kind: "exploration", monetary: false });
  }
  const catalog = [];
  for (const cardId of Array.isArray(state.catalog) ? state.catalog : []) {
    if (typeof cardId === "string" && getDiscoveryCard(cardId) && !catalog.includes(cardId)) catalog.push(cardId);
  }
  return {
    ...base,
    step: Math.max(0, Math.floor(numberOr(state.step, 0))),
    activeMissionId,
    missions,
    badges,
    catalog
  };
}

/** Accept one mission; the previous active mission returns to available. */
export function acceptMission(state, missionId) {
  const current = normalizeDiscoveryState(state);
  const mission = getMissionById(missionId);
  if (!mission) return current;
  if (current.missions[missionId].status === "completed") return current;
  const missions = { ...current.missions };
  if (current.activeMissionId && current.activeMissionId !== missionId) {
    missions[current.activeMissionId] = { ...missions[current.activeMissionId], status: "available" };
  }
  missions[missionId] = { ...missions[missionId], status: "active" };
  return { ...current, activeMissionId: missionId, missions };
}

export function abandonMission(state) {
  const current = normalizeDiscoveryState(state);
  if (!current.activeMissionId) return current;
  return {
    ...current,
    activeMissionId: null,
    missions: {
      ...current.missions,
      [current.activeMissionId]: { ...current.missions[current.activeMissionId], status: "available" }
    }
  };
}

/**
 * Record a world event ({ kind, targetId, worldId? }). Only the active mission
 * progresses; duplicate evidence is idempotent and every event advances step.
 */
export function recordMissionEvent(state, event = {}) {
  const current = normalizeDiscoveryState(state);
  const step = current.step + 1;
  const source = isPlainObject(event) ? event : {};
  const active = current.activeMissionId ? getMissionById(current.activeMissionId) : null;
  if (!active) return { ...current, step };
  if (source.kind !== active.kind || source.targetId !== active.targetId) return { ...current, step };
  if (source.worldId !== undefined && source.worldId !== active.worldId) return { ...current, step };
  const entry = current.missions[active.id];
  if (entry.status === "completed") return { ...current, step };
  const evidenceId = typeof source.evidenceId === "string" && source.evidenceId.length > 0 && source.evidenceId.length <= 64
    ? source.evidenceId
    : "primary";
  const key = `${active.kind}:${active.targetId}:${evidenceId}`;
  const evidence = entry.evidence.includes(key) ? entry.evidence : [...entry.evidence, key];
  const progress = clamp(evidence.length / active.requiredEvidence, 0, 1);
  const completed = progress >= 1;
  const missions = {
    ...current.missions,
    [active.id]: {
      ...entry,
      status: completed ? "completed" : "active",
      progress,
      evidence,
      completedAtStep: completed ? step : null
    }
  };
  const badges = completed && !current.badges.some(badge => badge.id === active.badgeId)
    ? [...current.badges, { id: active.badgeId, missionId: active.id, label: active.title, kind: "exploration", monetary: false }]
    : current.badges;
  const catalog = completed && !current.catalog.includes(active.cardId)
    ? [...current.catalog, active.cardId]
    : current.catalog;
  return {
    ...current,
    step,
    activeMissionId: completed ? null : current.activeMissionId,
    missions,
    badges,
    catalog
  };
}

export function getMissionProgress(state) {
  const current = normalizeDiscoveryState(state);
  const completed = Object.values(current.missions).filter(mission => mission.status === "completed").length;
  return {
    completed,
    total: MISSION_CATALOG.length,
    percent: completed / MISSION_CATALOG.length,
    activeMissionId: current.activeMissionId,
    badgeCount: current.badges.length,
    catalogCount: current.catalog.length
  };
}

export function getCatalogEntries(state) {
  const current = normalizeDiscoveryState(state);
  return current.catalog.map(cardId => getDiscoveryCard(cardId)).filter(Boolean);
}

// ---------------------------------------------------------------------------
// Sonar / radar fog-of-war cartography
// ---------------------------------------------------------------------------

const DEFAULT_CARTOGRAPHY = Object.freeze({ width: 64, height: 64, cellSize: 4 });

export function createCartographyMap(options = {}) {
  const width = clamp(Math.floor(numberOr(options.width, DEFAULT_CARTOGRAPHY.width)), 8, 256);
  const height = clamp(Math.floor(numberOr(options.height, DEFAULT_CARTOGRAPHY.height)), 8, 256);
  const cellSize = clamp(numberOr(options.cellSize, DEFAULT_CARTOGRAPHY.cellSize), 0.5, 100);
  const origin = Array.isArray(options.origin) ? [numberOr(options.origin[0], 0), numberOr(options.origin[1], 0)] : [0, 0];
  const visited = new Array(width * height).fill(0);
  const landmarks = (Array.isArray(options.landmarks) ? options.landmarks : [])
    .filter(landmark => isPlainObject(landmark) && typeof landmark.id === "string" && Array.isArray(landmark.position))
    .slice(0, 64)
    .map(landmark => {
      const cell = worldToCartographyCell({ width, height, cellSize, origin }, landmark.position);
      return {
        id: landmark.id,
        kind: typeof landmark.kind === "string" ? landmark.kind : "landmark",
        cell: [cell.cx, cell.cz],
        position: [numberOr(landmark.position[0], 0), numberOr(landmark.position[1], 0)],
        discovered: false
      };
    });
  return { version: DISCOVERY_MISSIONS_VERSION, width, height, cellSize, origin, visited, landmarks };
}

function normalizeCartography(map) {
  if (!isPlainObject(map) || map.version !== DISCOVERY_MISSIONS_VERSION) return createCartographyMap();
  const width = clamp(Math.floor(numberOr(map.width, 64)), 8, 256);
  const height = clamp(Math.floor(numberOr(map.height, 64)), 8, 256);
  const visited = new Array(width * height).fill(0);
  if (Array.isArray(map.visited)) {
    for (let index = 0; index < Math.min(map.visited.length, visited.length); index += 1) visited[index] = map.visited[index] ? 1 : 0;
  }
  const origin = Array.isArray(map.origin) ? [numberOr(map.origin[0], 0), numberOr(map.origin[1], 0)] : [0, 0];
  const cellSize = clamp(numberOr(map.cellSize, 4), 0.5, 100);
  const landmarks = (Array.isArray(map.landmarks) ? map.landmarks : [])
    .filter(landmark => isPlainObject(landmark) && typeof landmark.id === "string")
    .map(landmark => ({
      id: landmark.id,
      kind: typeof landmark.kind === "string" ? landmark.kind : "landmark",
      cell: Array.isArray(landmark.cell) ? [Math.floor(numberOr(landmark.cell[0], 0)), Math.floor(numberOr(landmark.cell[1], 0))] : [0, 0],
      position: Array.isArray(landmark.position) ? [numberOr(landmark.position[0], 0), numberOr(landmark.position[1], 0)] : [0, 0],
      discovered: landmark.discovered === true
    }));
  return { version: DISCOVERY_MISSIONS_VERSION, width, height, cellSize, origin, visited, landmarks };
}

export function worldToCartographyCell(map, position) {
  const width = clamp(Math.floor(numberOr(map?.width, DEFAULT_CARTOGRAPHY.width)), 8, 256);
  const height = clamp(Math.floor(numberOr(map?.height, DEFAULT_CARTOGRAPHY.height)), 8, 256);
  const cellSize = clamp(numberOr(map?.cellSize, DEFAULT_CARTOGRAPHY.cellSize), 0.5, 100);
  const origin = Array.isArray(map?.origin) ? [numberOr(map.origin[0], 0), numberOr(map.origin[1], 0)] : [0, 0];
  const x = numberOr(position?.[0], origin[0]);
  const z = numberOr(position?.[1], origin[1]);
  const cx = clamp(Math.floor((x - origin[0]) / cellSize), 0, width - 1);
  const cz = clamp(Math.floor((z - origin[1]) / cellSize), 0, height - 1);
  return { cx, cz, index: cz * width + cx };
}

export function getVisitedGrid(map) {
  return Uint8Array.from(normalizeCartography(map).visited);
}

/** Mark a disc of cells visited and discover any landmark inside it. */
export function markCartographyVisited(map, position, radiusCells = 1) {
  const current = normalizeCartography(map);
  const { cx, cz } = worldToCartographyCell(current, position);
  const radius = clamp(Math.floor(numberOr(radiusCells, 1)), 0, 16);
  const visited = [...current.visited];
  for (let dz = -radius; dz <= radius; dz += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (dx * dx + dz * dz > radius * radius + radius) continue;
      const x = cx + dx;
      const z = cz + dz;
      if (x < 0 || x >= current.width || z < 0 || z >= current.height) continue;
      visited[z * current.width + x] = 1;
    }
  }
  const landmarks = current.landmarks.map(landmark => {
    if (landmark.discovered) return landmark;
    const distance = Math.hypot(landmark.cell[0] - cx, landmark.cell[1] - cz);
    return distance <= radius ? { ...landmark, discovered: true } : landmark;
  });
  return { ...current, visited, landmarks };
}

export function getCartographyCoverage(map) {
  const current = normalizeCartography(map);
  const seen = current.visited.reduce((sum, value) => sum + value, 0);
  return seen / current.visited.length;
}

export function getDiscoveredLandmarks(map) {
  return normalizeCartography(map).landmarks.filter(landmark => landmark.discovered);
}

/** Compact run-length encoding of the visited bit grid. */
export function encodeCartographyRle(map) {
  const current = normalizeCartography(map);
  const grid = current.visited;
  const runs = [];
  let value = grid[0];
  let count = 1;
  for (let index = 1; index < grid.length; index += 1) {
    if (grid[index] === value) {
      count += 1;
    } else {
      runs.push(`${count}:${value}`);
      value = grid[index];
      count = 1;
    }
  }
  runs.push(`${count}:${value}`);
  return runs.join(",");
}

export function decodeCartographyRle(rle, width, height) {
  const w = clamp(Math.floor(numberOr(width, 0)), 8, 256);
  const h = clamp(Math.floor(numberOr(height, 0)), 8, 256);
  if (typeof rle !== "string" || rle.length === 0) return null;
  const grid = new Array(w * h).fill(0);
  let cursor = 0;
  for (const run of rle.split(",")) {
    const match = /^(\d+):([01])$/.exec(run);
    if (!match) return null;
    const count = Number.parseInt(match[1], 10);
    const value = Number.parseInt(match[2], 10);
    if (!(count > 0) || cursor + count > grid.length) return null;
    for (let index = 0; index < count; index += 1) grid[cursor + index] = value;
    cursor += count;
  }
  return cursor === grid.length ? grid : null;
}

/** JSON string with the visited grid RLE-compressed. */
export function serializeCartography(map) {
  const current = normalizeCartography(map);
  return JSON.stringify({
    version: DISCOVERY_MISSIONS_VERSION,
    width: current.width,
    height: current.height,
    cellSize: current.cellSize,
    origin: current.origin,
    visitedRle: encodeCartographyRle(current),
    landmarks: current.landmarks.map(landmark => ({ ...landmark, cell: [...landmark.cell], position: [...landmark.position] }))
  });
}

export function deserializeCartography(json) {
  if (typeof json !== "string" || json.length === 0) return null;
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed) || parsed.version !== DISCOVERY_MISSIONS_VERSION) return null;
  const grid = decodeCartographyRle(parsed.visitedRle, parsed.width, parsed.height);
  if (!grid) return null;
  return normalizeCartography({ ...parsed, visited: grid });
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

export function snapshotDiscoveryState(state) {
  return JSON.parse(JSON.stringify(normalizeDiscoveryState(state)));
}

export function restoreDiscoveryState(snapshot) {
  return normalizeDiscoveryState(snapshot);
}

export function describeDiscoveryState(state) {
  const progress = getMissionProgress(state);
  return `Discovery · ${progress.completed}/${progress.total} missions · ${progress.badgeCount} badges · ${progress.catalogCount} catalog cards.`;
}
