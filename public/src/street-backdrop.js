// Pure, deterministic street-end backdrop layout for Mul-Yon.
//
// Distant Brooklyn silhouettes are authored as plain data (brick blocks,
// cornices, rooftop water towers, an elevated-rail truss, or a waterfront pier)
// and placed strictly outside the walkable movement bounds so they can never
// collide with the player. The renderer only translates these elements into
// static WebGL geometry; no DOM, WebGL, storage, or network access lives here.

export const BACKDROP_VERSION = 1;
export const BACKDROP_KINDS = Object.freeze(["bridge-el", "waterfront-pier"]);
export const BACKDROP_ELEMENT_TYPES = Object.freeze([
  "block",
  "roof",
  "water-tower",
  "truss-beam",
  "truss-post",
  "pier-deck",
  "pier-post",
  "railing",
  "water",
  "barge",
  // Night-pass only: rendered as cool light discs/specks by world-renderer.js.
  "marker-lamp",
  "window-speck",
  "horizon-glow",
  "water-sheen"
]);
// The main fragment shader fades geometry between these two distances, so
// backdrop silhouettes must stay closer than the fade-out to remain visible.
export const FOG_FADE_START = 42;
export const FOG_FADE_END = 105;
export const MAX_BACKDROP_ELEMENTS = 320;

const PRESET_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ELEMENT_TYPE_SET = new Set(BACKDROP_ELEMENT_TYPES);
const KIND_SET = new Set(BACKDROP_KINDS);
const PRESET_KEYS = new Set([
  "version", "id", "kind", "label", "seed", "clearance", "floorMargin", "maxFogDistance",
  "minBlockHeight", "maxBlockHeight", "spacing", "palette", "roofColor", "towerColor", "capColor",
  "trussColor", "accentColor", "waterColor", "pierColor", "railingColor", "warehouseColor"
]);
const OPTIONAL_PRESET_KEYS = new Set([
  "trussColor", "accentColor", "waterColor", "pierColor", "railingColor", "warehouseColor"
]);
const REQUIRED_COLOR_ROLES = ["roofColor", "towerColor", "capColor"];
const LAYOUT_KEYS = new Set(["movementBounds", "floorSize", "spawn", "street"]);
const BOUNDS_KEYS = new Set(["minX", "maxX", "minZ", "maxZ"]);
const ELEMENT_KEYS = new Set(["type", "position", "size", "color", "capColor"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isBoundedNumber(value, min, max) {
  return isFiniteNumber(value) && value >= min && value <= max;
}

function isColor(value) {
  return Array.isArray(value) && value.length === 3 &&
    value.every(channel => Number.isInteger(channel) && channel >= 0 && channel <= 255);
}

function isVector3(value) {
  return Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber);
}

function isBoundedText(value, minLength, maxLength) {
  if (typeof value !== "string") return false;
  if (/[\u0000-\u001f\u007f]/.test(value)) return false;
  return value.trim().length >= minLength && value.length <= maxLength;
}

function isId(value) {
  return typeof value === "string" && value.length <= 48 && PRESET_ID_PATTERN.test(value);
}

function checkKeys(value, allowed, label, errors, optional = null) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}.${key}: unknown field`);
  }
  for (const key of allowed) {
    if (optional?.has(key)) continue;
    if (!(key in value)) errors.push(`${label}.${key}: missing field`);
  }
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

// Deterministic 32-bit PRNG (mulberry32) so the same preset always paints the
// same skyline on every device and in tests.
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

function freezePreset(preset) {
  const frozen = { ...preset, palette: preset.palette.map(color => [...color]) };
  for (const role of Object.keys(preset)) {
    if (role.endsWith("Color") && role !== "palette") frozen[role] = [...preset[role]];
  }
  return Object.freeze(frozen);
}

// Cool, desaturated slate palettes: red stays far below the main fragment
// shader's warmSurface threshold, so night glow never lights a whole silhouette.
export const BACKDROP_PRESETS = Object.freeze({
  "bridge-el": freezePreset({
    version: 1,
    id: "bridge-el",
    kind: "bridge-el",
    label: "Elevated rail and bridge truss skyline",
    seed: 1984,
    clearance: 4,
    floorMargin: 1,
    maxFogDistance: 104,
    minBlockHeight: 9,
    maxBlockHeight: 23,
    spacing: 9.5,
    palette: [
      [44, 50, 58],
      [38, 45, 53],
      [52, 57, 64],
      [34, 41, 49],
      [58, 62, 68]
    ],
    roofColor: [60, 66, 72],
    towerColor: [62, 66, 62],
    capColor: [48, 52, 50],
    trussColor: [50, 56, 60],
    accentColor: [64, 68, 70]
  }),
  "waterfront-pier": freezePreset({
    version: 1,
    id: "waterfront-pier",
    kind: "waterfront-pier",
    label: "Waterfront pier edge and harbor blocks",
    seed: 198410,
    clearance: 4,
    floorMargin: 0.5,
    maxFogDistance: 103,
    minBlockHeight: 7,
    maxBlockHeight: 17,
    spacing: 10.5,
    palette: [
      [42, 50, 56],
      [36, 44, 52],
      [50, 56, 62],
      [40, 47, 54],
      [46, 53, 58]
    ],
    roofColor: [64, 72, 78],
    towerColor: [60, 64, 60],
    capColor: [46, 50, 48],
    trussColor: [48, 54, 58],
    accentColor: [62, 66, 68],
    waterColor: [36, 48, 60],
    pierColor: [98, 106, 112],
    railingColor: [112, 124, 130],
    warehouseColor: [74, 84, 94]
  })
});

/**
 * Validate a backdrop preset descriptor.
 * Returns `{ ok, errors, preset }` where `preset` is a detached frozen copy.
 */
export function validateBackdropPreset(preset) {
  const errors = [];
  if (!isPlainObject(preset)) {
    return { ok: false, errors: ["preset: expected a plain object"], preset: null };
  }
  checkKeys(preset, PRESET_KEYS, "preset", errors, OPTIONAL_PRESET_KEYS);
  if (preset.version !== BACKDROP_VERSION) {
    errors.push(`preset.version: expected ${BACKDROP_VERSION}`);
  }
  if (!isId(preset.id)) {
    errors.push("preset.id: expected a kebab-case identifier");
  }
  if (!KIND_SET.has(preset.kind)) {
    errors.push(`preset.kind: expected one of ${BACKDROP_KINDS.join(", ")}`);
  }
  if (!isBoundedText(preset.label, 1, 80)) {
    errors.push("preset.label: expected 1-80 printable characters");
  }
  if (!Number.isInteger(preset.seed) || preset.seed < 0 || preset.seed > 0xffffffff) {
    errors.push("preset.seed: expected a 32-bit unsigned integer");
  }
  if (!isBoundedNumber(preset.clearance, 1, 12)) {
    errors.push("preset.clearance: expected a number from 1 to 12");
  }
  if (!isBoundedNumber(preset.floorMargin, 0, 12)) {
    errors.push("preset.floorMargin: expected a number from 0 to 12");
  }
  if (!isBoundedNumber(preset.maxFogDistance, FOG_FADE_START + 10, FOG_FADE_END)) {
    errors.push(`preset.maxFogDistance: expected a number from ${FOG_FADE_START + 10} to ${FOG_FADE_END}`);
  }
  if (!isBoundedNumber(preset.minBlockHeight, 3, 40)) {
    errors.push("preset.minBlockHeight: expected a number from 3 to 40");
  }
  if (!isBoundedNumber(preset.maxBlockHeight, 3, 40)) {
    errors.push("preset.maxBlockHeight: expected a number from 3 to 40");
  }
  if (isFiniteNumber(preset.minBlockHeight) && isFiniteNumber(preset.maxBlockHeight) &&
    preset.minBlockHeight >= preset.maxBlockHeight) {
    errors.push("preset.maxBlockHeight: expected to be greater than minBlockHeight");
  }
  if (!isBoundedNumber(preset.spacing, 5, 20)) {
    errors.push("preset.spacing: expected a number from 5 to 20");
  }
  if (!Array.isArray(preset.palette) || preset.palette.length < 1 || preset.palette.length > 8) {
    errors.push("preset.palette: expected an array of 1-8 colors");
  } else {
    preset.palette.forEach((color, index) => {
      if (!isColor(color)) errors.push(`preset.palette[${index}]: expected an [r, g, b] integer color`);
    });
  }
  for (const role of REQUIRED_COLOR_ROLES) {
    if (!isColor(preset[role])) errors.push(`preset.${role}: expected an [r, g, b] integer color`);
  }
  for (const role of OPTIONAL_PRESET_KEYS) {
    if (role in preset && !isColor(preset[role])) {
      errors.push(`preset.${role}: expected an [r, g, b] integer color`);
    }
  }
  if (errors.length) return { ok: false, errors, preset: null };
  return { ok: true, errors: [], preset: freezePreset(preset) };
}

function validateLayout(layout) {
  const errors = [];
  if (!isPlainObject(layout)) return ["layout: expected a plain object"];
  checkKeys(layout, LAYOUT_KEYS, "layout", errors, new Set(["spawn", "street"]));
  const bounds = layout.movementBounds;
  if (!isPlainObject(bounds)) {
    errors.push("layout.movementBounds: expected a plain object");
  } else {
    checkKeys(bounds, BOUNDS_KEYS, "layout.movementBounds", errors);
    for (const key of BOUNDS_KEYS) {
      if (!isBoundedNumber(bounds[key], -500, 500)) {
        errors.push(`layout.movementBounds.${key}: expected a number from -500 to 500`);
      }
    }
    if (isFiniteNumber(bounds.minX) && isFiniteNumber(bounds.maxX) && bounds.minX >= bounds.maxX) {
      errors.push("layout.movementBounds.maxX: expected to be greater than minX");
    }
    if (isFiniteNumber(bounds.minZ) && isFiniteNumber(bounds.maxZ) && bounds.minZ >= bounds.maxZ) {
      errors.push("layout.movementBounds.maxZ: expected to be greater than minZ");
    }
  }
  if (!isBoundedNumber(layout.floorSize, 20, 500)) {
    errors.push("layout.floorSize: expected a number from 20 to 500");
  } else if (isPlainObject(bounds)) {
    for (const key of BOUNDS_KEYS) {
      if (isFiniteNumber(bounds[key]) && Math.abs(bounds[key]) > layout.floorSize) {
        errors.push(`layout.movementBounds.${key}: falls outside the floor quad`);
      }
    }
  }
  if ("spawn" in layout && !isVector3(layout.spawn)) {
    errors.push("layout.spawn: expected a [x, y, z] numeric vector");
  }
  if ("street" in layout) {
    if (!isPlainObject(layout.street)) {
      errors.push("layout.street: expected a plain object");
    } else {
      // World street blocks carry renderer-only fields (width, colors); only
      // the center/length span matters for backdrop placement.
      if (!isFiniteNumber(layout.street.centerZ)) errors.push("layout.street.centerZ: expected a number");
      if (!isBoundedNumber(layout.street.length, 0, 1000)) errors.push("layout.street.length: expected a number from 0 to 1000");
    }
  }
  return errors;
}

function elementBox(element) {
  const [x, , z] = element.position;
  const [width, , depth] = element.size;
  return { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 };
}

function isOutsideBounds(box, bounds, clearance) {
  return box.maxX <= bounds.minX - clearance ||
    box.minX >= bounds.maxX + clearance ||
    box.maxZ <= bounds.minZ - clearance ||
    box.minZ >= bounds.maxZ + clearance;
}

function isInsideFloor(box, floorSize, margin) {
  const limit = floorSize - margin;
  return box.minX >= -limit && box.maxX <= limit && box.minZ >= -limit && box.maxZ <= limit;
}

function distanceToBox(x, z, box) {
  const dx = Math.max(box.minX - x, 0, x - box.maxX);
  const dz = Math.max(box.minZ - z, 0, z - box.maxZ);
  return Math.hypot(dx, dz);
}

function isValidElement(element) {
  if (!isPlainObject(element)) return false;
  if (!ELEMENT_TYPE_SET.has(element.type)) return false;
  if (!isVector3(element.position) || !isVector3(element.size)) return false;
  if (element.size.some(value => value <= 0)) return false;
  if (!isColor(element.color)) return false;
  if ("capColor" in element && !isColor(element.capColor)) return false;
  return Object.keys(element).every(key => ELEMENT_KEYS.has(key));
}

function buildSideRows(preset, layout, random, elements) {
  const bounds = layout.movementBounds;
  const floorLimit = layout.floorSize - preset.floorMargin;
  const innerX = Math.abs(bounds.minX) + preset.clearance + 6;
  const outerX = Math.min(innerX + 14, floorLimit - 10);
  const zSouth = -floorLimit + 14;
  const streetMax = isPlainObject(layout.street)
    ? layout.street.centerZ + layout.street.length / 2
    : bounds.maxZ;
  const zNorth = Math.min(floorLimit - 14, Math.max(bounds.maxZ, streetMax) + 10);

  for (const side of [-1, 1]) {
    let z = zSouth;
    let index = 0;
    while (z <= zNorth) {
      const width = 3.6 + random() * 3.6;
      const depth = 4.5 + random() * 4;
      const height = preset.minBlockHeight + random() * (preset.maxBlockHeight - preset.minBlockHeight);
      const x = side * (innerX + random() * (outerX - innerX));
      const color = preset.palette[index % preset.palette.length];
      elements.push({
        type: "block",
        position: [round(x), 0, round(z)],
        size: [round(width), round(height), round(depth)],
        color: [...color]
      });
      elements.push({
        type: "roof",
        position: [round(x), round(height - 0.25), round(z)],
        size: [round(width + 0.6), 0.4, round(depth + 0.6)],
        color: [...preset.roofColor]
      });
      let topY = round(height + 0.15);
      if (random() < 0.55) {
        const upperHeight = 2 + random() * 4.5;
        elements.push({
          type: "block",
          position: [round(x), round(height), round(z)],
          size: [round(width * 0.62), round(upperHeight), round(depth * 0.64)],
          color: [...preset.palette[(index + 2) % preset.palette.length]]
        });
        elements.push({
          type: "roof",
          position: [round(x), round(height + upperHeight - 0.2), round(z)],
          size: [round(width * 0.62 + 0.45), 0.32, round(depth * 0.64 + 0.45)],
          color: [...preset.roofColor]
        });
        topY = round(height + upperHeight + 0.12);
      }
      if (random() < 0.4) {
        const radius = 0.9 + random() * 0.5;
        elements.push({
          type: "water-tower",
          position: [
            round(x + (random() - 0.5) * width * 0.4),
            topY,
            round(z + (random() - 0.5) * depth * 0.3)
          ],
          size: [round(radius * 2), round(3.2 + random() * 1.4), round(radius * 2)],
          color: [...preset.towerColor],
          capColor: [...preset.capColor]
        });
      }
      z += preset.spacing + random() * 3;
      index += 1;
    }
  }
}

function buildBridgeElEnd(preset, layout, random, elements) {
  const floorLimit = layout.floorSize - preset.floorMargin;
  const bounds = layout.movementBounds;
  const streetMin = isPlainObject(layout.street)
    ? layout.street.centerZ - layout.street.length / 2
    : bounds.minZ;
  const streetMax = isPlainObject(layout.street)
    ? layout.street.centerZ + layout.street.length / 2
    : bounds.maxZ;
  const rowHalfDepth = 1.4;
  const southZ = Math.max(-floorLimit + rowHalfDepth, Math.min(streetMin - 1 - rowHalfDepth, bounds.minZ - preset.clearance - rowHalfDepth));
  for (let x = -21; x <= 21; x += 7) {
    const height = 8 + random() * 5;
    elements.push({
      type: "block",
      position: [x, 0, round(southZ)],
      size: [6.2, round(height), round(rowHalfDepth * 2)],
      color: [...preset.palette[(x + 21) % preset.palette.length]]
    });
    elements.push({
      type: "roof",
      position: [x, round(height - 0.2), round(southZ)],
      size: [6.7, 0.3, round(rowHalfDepth * 2 + 0.5)],
      color: [...preset.roofColor]
    });
    if (random() < 0.5) {
      elements.push({
        type: "water-tower",
        position: [round(x + 1.2), round(height + 0.1), round(southZ)],
        size: [2.2, 3.4, 2.2],
        color: [...preset.towerColor],
        capColor: [...preset.capColor]
      });
    }
  }

  // Elevated rail line crossing the avenue end: posts, stringers, and braces.
  const trussZ = round(Math.min(southZ + 2.2, streetMin - 0.8));
  const trussHalfWidth = 26;
  elements.push({
    type: "truss-beam",
    position: [0, 6, trussZ],
    size: [trussHalfWidth * 2, 0.5, 0.7],
    color: [...preset.trussColor]
  });
  elements.push({
    type: "truss-beam",
    position: [0, 3.1, trussZ],
    size: [trussHalfWidth * 2, 0.3, 0.5],
    color: [...preset.trussColor]
  });
  for (let x = -24; x <= 24; x += 6) {
    elements.push({
      type: "truss-post",
      position: [x, 0, trussZ],
      size: [0.42, 6, 0.42],
      color: [...preset.trussColor]
    });
    if (x < 24) {
      elements.push({
        type: "truss-beam",
        position: [x + 3, 4.55, trussZ],
        size: [6, 0.18, 0.3],
        color: [...preset.accentColor]
      });
    }
  }

  const northZ = round(Math.min(floorLimit - 4, Math.max(streetMax, bounds.maxZ) + 24));
  for (let x = -22; x <= 22; x += 8) {
    const height = 7 + random() * 6;
    elements.push({
      type: "block",
      position: [x, 0, northZ],
      size: [6.6, round(height), 4],
      color: [...preset.palette[(x + 24) % preset.palette.length]]
    });
    elements.push({
      type: "roof",
      position: [x, round(height - 0.2), northZ],
      size: [7.1, 0.3, 4.5],
      color: [...preset.roofColor]
    });
  }
}

function buildWaterfrontEnd(preset, layout, random, elements) {
  const floorLimit = layout.floorSize - preset.floorMargin;
  const bounds = layout.movementBounds;
  const streetMin = isPlainObject(layout.street)
    ? layout.street.centerZ - layout.street.length / 2
    : bounds.minZ;
  const streetMax = isPlainObject(layout.street)
    ? layout.street.centerZ + layout.street.length / 2
    : bounds.maxZ;

  // The avenue dead-ends at a railed pier edge, then open water, then the far
  // bank. Anchoring the pier just past the street end keeps the waterfront
  // readable from the block instead of collapsing into a distant dark band.
  const pierZ = round(streetMin - 2.2);
  const farBankZ = round(-(floorLimit - 2.5));
  const waterHalfWidth = 16;
  elements.push({
    type: "water",
    position: [0, 0.002, round(pierZ - 12.2)],
    size: [waterHalfWidth * 2, 0.006, 24.4],
    color: [...preset.waterColor]
  });
  elements.push({
    type: "pier-deck",
    position: [0, 0, pierZ],
    size: [36, 0.55, 1.8],
    color: [...preset.pierColor]
  });
  elements.push({
    type: "railing",
    position: [0, 0.55, round(pierZ + 0.8)],
    size: [36, 0.1, 0.12],
    color: [...preset.railingColor]
  });
  for (let x = -16; x <= 16; x += 4) {
    elements.push({
      type: "railing",
      position: [x, 0.55, round(pierZ + 0.8)],
      size: [0.12, 0.95, 0.12],
      color: [...preset.railingColor]
    });
    if (x % 8 === 0) {
      elements.push({
        type: "pier-post",
        position: [x, 0, round(pierZ - 0.7)],
        size: [0.4, 1.0, 0.4],
        color: [...preset.pierColor]
      });
    }
  }
  elements.push({
    type: "barge",
    position: [-9, 0.04, round(pierZ - 8)],
    size: [9, 1.1, 2.6],
    color: [40, 44, 46]
  });
  elements.push({
    type: "barge",
    position: [10, 0.04, round(pierZ - 15)],
    size: [7, 0.8, 2.2],
    color: [38, 42, 44]
  });

  // Dim pier marker lamps, far-bank window specks, and a horizon lift. They are
  // collected into the additive night pass, so the daytime waterfront is clean.
  for (const x of [-12, -4, 4, 12]) {
    elements.push({
      type: "marker-lamp",
      position: [x, 1.25, round(pierZ + 0.7)],
      size: [0.3, 0.3, 0.3],
      color: [140, 176, 198]
    });
  }
  elements.push({
    type: "horizon-glow",
    position: [0, 0, round(farBankZ + 2.15)],
    size: [52, 3.2, 0.01],
    color: [64, 84, 104]
  });
  elements.push({
    type: "water-sheen",
    position: [0, 0.01, round(pierZ - 12)],
    size: [30, 20, 0.01],
    color: [66, 92, 118]
  });
  for (let index = 0; index < 10; index += 1) {
    const x = -16 + (index % 5) * 8 + (index >= 5 ? 3 : 0);
    const y = 1.1 + (index % 3) * 1.15;
    elements.push({
      type: "window-speck",
      position: [x, y, round(farBankZ + 2.1)],
      size: [0.7, 0.5, 0.01],
      color: [128, 158, 176]
    });
  }

  // Far bank warehouses across the water.
  for (let x = -18; x <= 18; x += 9) {
    const height = 5 + random() * 3;
    elements.push({
      type: "block",
      position: [x, 0, farBankZ],
      size: [8.6, round(height), 4],
      color: [...preset.warehouseColor]
    });
    elements.push({
      type: "roof",
      position: [x, round(height - 0.2), farBankZ],
      size: [9.1, 0.28, 4.5],
      color: [...preset.roofColor]
    });
    if (random() < 0.45) {
      elements.push({
        type: "water-tower",
        position: [x + 1.4, round(height), farBankZ + 1.5],
        size: [2.4, 3.6, 2.4],
        color: [...preset.towerColor],
        capColor: [...preset.capColor]
      });
    }
  }

  const northZ = round(Math.min(floorLimit - 4, Math.max(streetMax, bounds.maxZ) + 24));
  for (let x = -22; x <= 22; x += 8) {
    const height = 6 + random() * 5;
    elements.push({
      type: "block",
      position: [x, 0, northZ],
      size: [6.6, round(height), 4],
      color: [...preset.palette[(x + 24) % preset.palette.length]]
    });
    elements.push({
      type: "roof",
      position: [x, round(height - 0.2), northZ],
      size: [7.1, 0.3, 4.5],
      color: [...preset.roofColor]
    });
  }
}

/**
 * Build the deterministic backdrop element list for one world layout.
 *
 * `preset` may be a preset id or a preset descriptor. `layout` is
 * `{ movementBounds, floorSize, spawn?, street? }`. Every returned element is
 * strictly outside the movement bounds (plus the preset clearance), inside the
 * floor quad, grounded at or above y = 0, and within the fog fade-out distance
 * of the spawn point. Elements are pure layout data and never colliders.
 */
export function getStreetBackdropElements(preset, layout) {
  const resolved = typeof preset === "string" ? BACKDROP_PRESETS[preset] : preset;
  if (!resolved) {
    return { ok: false, errors: [`preset: unknown backdrop preset "${String(preset)}"`], elements: [] };
  }
  const validation = validateBackdropPreset(resolved);
  const errors = [...validation.errors, ...validateLayout(layout)];
  if (errors.length) return { ok: false, errors, elements: [] };

  const normalized = validation.preset;
  const random = createRandom(normalized.seed);
  const elements = [];
  const spawn = layout.spawn ?? [0, 1.65, 0];
  buildSideRows(normalized, layout, random, elements);
  if (normalized.kind === "bridge-el") buildBridgeElEnd(normalized, layout, random, elements);
  else buildWaterfrontEnd(normalized, layout, random, elements);

  const filtered = elements.filter(element =>
    isValidElement(element) &&
    isOutsideBounds(elementBox(element), layout.movementBounds, normalized.clearance) &&
    isInsideFloor(elementBox(element), layout.floorSize, normalized.floorMargin) &&
    distanceToBox(spawn[0], spawn[2], elementBox(element)) <= normalized.maxFogDistance
  );
  return { ok: true, errors: [], elements: filtered.slice(0, MAX_BACKDROP_ELEMENTS) };
}
