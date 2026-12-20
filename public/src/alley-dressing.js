// Pure, deterministic alley dressing for Mul-Yon's 2m building gaps.
//
// Between two adjacent buildings on the same side of the street there is a 2m
// alley corridor behind the sidewalk. This module describes low fences/gates at
// the sidewalk edge, brick side returns, simple fire-escape landings, and
// crates/dumpsters tucked deep inside the alley. Elements are plain layout data
// (position is the base center, y is the bottom) and never reach the sidewalk,
// home doorways, or patrol lines. No DOM, WebGL, storage, or network access.

export const ALLEY_SIDEWALK_EDGE = 6.5;
export const ALLEY_MOUTH_X = 6.65;
export const ALLEY_PROP_X = 7.1;
export const MIN_ALLEY_GAP = 0.5;
export const MAX_ALLEY_GAP = 3.5;
export const ALLEY_GAP_WIDTH = 2;

const SIDES = Object.freeze(["left", "right"]);
const INTERIOR_TYPES = new Set(["crate", "crate-lid", "dumpster", "dumpster-lid", "trash-can"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function round(value, digits = 3) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

// Deterministic 32-bit PRNG so every device paints the same alleys.
function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function validateBuilding(building, index, errors) {
  const label = `buildings[${index}]`;
  if (!isPlainObject(building)) {
    errors.push(`${label}: expected a plain object`);
    return false;
  }
  let ok = true;
  if (!SIDES.includes(building.side)) {
    errors.push(`${label}.side: expected left or right`);
    ok = false;
  }
  if (!Array.isArray(building.position) || building.position.length < 2 || !building.position.every(isFiniteNumber)) {
    errors.push(`${label}.position: expected [x, z] numbers`);
    ok = false;
  }
  if (!Array.isArray(building.size) || building.size.length < 3 || !building.size.every(isFiniteNumber) ||
    building.size[2] <= 0) {
    errors.push(`${label}.size: expected [width, height, depth] numbers`);
    ok = false;
  }
  return ok;
}

/**
 * Find the 2m alleys between consecutive buildings on each side.
 * Returns `{ ok, errors, gaps }` with deterministic gap ids.
 */
export function getAlleyGaps(buildings) {
  if (!Array.isArray(buildings)) {
    return { ok: false, errors: ["buildings: expected an array"], gaps: [] };
  }
  const errors = [];
  const valid = [];
  buildings.forEach((building, index) => {
    if (validateBuilding(building, index, errors)) valid.push(building);
  });
  if (errors.length) return { ok: false, errors, gaps: [] };

  const gaps = [];
  for (const side of SIDES) {
    const sideBuildings = valid
      .filter(building => building.side === side)
      .slice()
      .sort((first, second) => first.position[1] - second.position[1]);
    for (let index = 1; index < sideBuildings.length; index += 1) {
      const before = sideBuildings[index - 1];
      const after = sideBuildings[index];
      const zMin = round(before.position[1] + before.size[2] / 2);
      const zMax = round(after.position[1] - after.size[2] / 2);
      const width = round(zMax - zMin);
      if (width < MIN_ALLEY_GAP || width > MAX_ALLEY_GAP) continue;
      const centerZ = round((zMin + zMax) / 2);
      gaps.push({
        id: `alley-${side}-${String(Math.round(centerZ * 100)).replace("-", "m")}`,
        side,
        xSign: side === "left" ? -1 : 1,
        zMin,
        zMax,
        centerZ,
        width,
        beforeId: typeof before.id === "string" ? before.id : "",
        afterId: typeof after.id === "string" ? after.id : ""
      });
    }
  }
  return { ok: true, errors: [], gaps };
}

function doorwayBoxes(homes, errors) {
  const boxes = [];
  if (homes === undefined) return boxes;
  if (!Array.isArray(homes)) {
    errors.push("homes: expected an array");
    return boxes;
  }
  for (const [index, home] of homes.entries()) {
    if (!isPlainObject(home) ||
      !isFiniteNumber(home.entryPlaneX) ||
      !isFiniteNumber(home.doorCenterZ) ||
      !isFiniteNumber(home.doorwayWidth)) {
      errors.push(`homes[${index}]: expected entryPlaneX, doorCenterZ, and doorwayWidth numbers`);
      continue;
    }
    boxes.push({
      minX: home.entryPlaneX - 1,
      maxX: home.entryPlaneX + 1,
      minZ: home.doorCenterZ - home.doorwayWidth / 2 - 0.34,
      maxZ: home.doorCenterZ + home.doorwayWidth / 2 + 0.34
    });
  }
  return boxes;
}

function elementBox(element) {
  const [x, y, z] = element.position;
  const [width, height, depth] = element.size;
  return { minX: x - width / 2, maxX: x + width / 2, minY: y, maxY: y + height, minZ: z - depth / 2, maxZ: z + depth / 2 };
}

function boxesIntersect(first, second) {
  return first.maxX > second.minX && first.minX < second.maxX &&
    first.maxZ > second.minZ && first.minZ < second.maxZ;
}

function buildAlleyGap(gap, elements) {
  const random = createRandom(hashSeed(gap.id));
  const x = gap.xSign;
  const zMin = gap.zMin;
  const zMax = gap.zMax;
  const centerZ = gap.centerZ;
  const push = (type, position, size, color) => {
    elements.push({
      gapId: gap.id,
      type,
      position: [round(position[0]), round(position[1]), round(position[2])],
      size: [round(size[0]), round(size[1]), round(size[2])],
      color: [...color]
    });
  };

  const iron = [46, 50, 48];
  const gateGreen = [56, 66, 58];
  const brick = [96, 62, 50];
  const brickDark = [78, 52, 44];
  const steel = [52, 55, 54];
  const rail = [40, 43, 42];

  // Brick side returns along both building walls.
  push("brick-return", [x * 6.95, 0, zMin + 0.06], [0.55, 2.6, 0.1], brick);
  push("brick-return", [x * 6.95, 0, zMax - 0.06], [0.55, 2.6, 0.1], brickDark);

  // Low fence with posts, two rails, and a centered gate panel.
  for (const zSide of [-1, 1]) {
    push("fence-post", [x * ALLEY_MOUTH_X, 0, centerZ + zSide * (gap.width / 2 - 0.1)], [0.08, 1.2, 0.08], iron);
  }
  push("fence-rail", [x * ALLEY_MOUTH_X, 0.32, centerZ], [0.06, 0.07, gap.width - 0.2], iron);
  push("fence-rail", [x * ALLEY_MOUTH_X, 0.86, centerZ], [0.06, 0.07, gap.width - 0.2], iron);
  push("gate", [x * ALLEY_MOUTH_X, 0.1, centerZ], [0.05, 0.82, gap.width * 0.56], gateGreen);
  push("gate", [x * ALLEY_MOUTH_X, 0.92, centerZ], [0.05, 0.05, gap.width * 0.56], gateGreen);

  // Simple fire-escape landing plus railing bars and a drop ladder.
  const landingY = 3.1;
  const landingDepth = Math.min(1.4, gap.width - 0.4);
  push("landing", [x * 7.75, landingY, centerZ], [1.1, 0.07, landingDepth], steel);
  push("landing-rail", [x * 7.24, landingY + 0.07, centerZ], [0.05, 0.62, landingDepth], rail);
  for (const zSide of [-1, 1]) {
    push("landing-rail", [x * 7.75, landingY + 0.07, centerZ + zSide * (landingDepth / 2 - 0.03)], [1.1, 0.62, 0.05], rail);
  }
  push("ladder", [x * 8.24, 1.2, centerZ], [0.06, landingY - 1.2, 0.32], rail);
  if (random() < 0.5) {
    push("landing", [x * 7.75, landingY + 2.4, centerZ], [1.0, 0.06, landingDepth * 0.8], steel);
    push("landing-rail", [x * 7.29, landingY + 2.46, centerZ], [0.05, 0.56, landingDepth * 0.8], rail);
  }

  // Crates, a dumpster, and a trash can tucked behind the fence.
  const dumpsterZ = centerZ - 0.28;
  push("dumpster", [x * 8.4, 0, dumpsterZ], [1.0, 0.92, 1.2], [56, 76, 66]);
  push("dumpster-lid", [x * 8.4, 0.92, dumpsterZ], [1.04, 0.08, 1.24], [44, 60, 52]);
  const crateX = x * (ALLEY_PROP_X + 0.3);
  push("crate", [crateX, 0, centerZ + 0.42], [0.56, 0.5, 0.56], [110, 82, 54]);
  push("crate-lid", [crateX, 0.5, centerZ + 0.42], [0.58, 0.04, 0.58], [92, 68, 46]);
  if (random() < 0.7) {
    push("crate", [crateX + 0.02, 0.54, centerZ + 0.42], [0.48, 0.42, 0.48], [98, 72, 48]);
  }
  push("trash-can", [x * (ALLEY_PROP_X + 0.2), 0, centerZ + 0.8], [0.34, 0.62, 0.34], [70, 74, 70]);
}

/**
 * Build the deterministic alley dressing for a building list.
 *
 * `context.homes` (optional) supplies doorway clearances; dressing that would
 * enter a doorway box is dropped. Every element carries its `gapId` so tests
 * and the renderer can keep it inside its alley.
 */
export function getAlleyDressingElements(buildings, context = {}) {
  const gapsResult = getAlleyGaps(buildings);
  const errors = [...gapsResult.errors];
  if (!isPlainObject(context)) errors.push("context: expected a plain object");
  const doorways = isPlainObject(context) ? doorwayBoxes(context.homes, errors) : [];
  if (errors.length) return { ok: false, errors, elements: [], gaps: [] };

  const elements = [];
  for (const gap of gapsResult.gaps) buildAlleyGap(gap, elements);
  const filtered = elements.filter(element =>
    !doorways.some(doorway => boxesIntersect(elementBox(element), doorway))
  );
  return { ok: true, errors: [], elements: filtered, gaps: gapsResult.gaps };
}
