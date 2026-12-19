// Pure zone and portal boundary visuals for Mul-Yon.
//
// Derives painted curb/ground lines, boundary signposts (Safe Promenade vs
// Sparring Ring), and portal threshold chevron pads from world zone/portal
// data. Paint quads are lifted above every existing floor overlay (road,
// lane, crosswalk, sidewalk) so nothing z-fights.
// No DOM, WebGL, storage, or network access.

import { validateZoneDocument } from "./zone-rules.js";

// Paint quads carry their own surface height: 0.05 clears the 0.02 asphalt,
// the 0.03 lane band, and the 0.04 crosswalk band, and 0.198 sits 10mm above
// the 0.188 sidewalk overlay, so nothing z-fights.
export const ZONE_VISUALS_VERSION = 1;
export const ZONE_PAINT_ROAD_Y = 0.05;
export const ZONE_PAINT_SIDEWALK_Y = 0.198;
export const MAX_ZONE_SIGNS = 8;
export const MAX_PORTAL_PADS = 16;

const ID_PATTERN = /^[a-z0-9]+(?:[-:.][a-z0-9]+)*$/;
const SIGN_LABEL_MAX = 40;

const COLORS = Object.freeze({
  safeStripe: [148, 196, 132],
  ringStripe: [226, 148, 74],
  arenaLine: [206, 176, 104],
  portalPad: [218, 196, 144],
  portalChevron: [96, 102, 96],
  safeBoard: [74, 118, 82],
  ringBoard: [162, 82, 52],
  post: [54, 50, 45],
  boardFace: [232, 224, 196]
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function round(value, digits = 4) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function normalizeStreet(street) {
  if (street === undefined) return { ok: true, errors: [], roadHalf: 5.5, sidewalkOuter: 6.5 };
  if (!isPlainObject(street)) return { ok: false, errors: ["options.street: expected a plain object"], roadHalf: 0, sidewalkOuter: 0 };
  const width = street.width ?? 11;
  const sidewalkWidth = street.sidewalkWidth ?? 1;
  if (!isFiniteNumber(width) || width < 3 || width > 40) {
    return { ok: false, errors: ["options.street.width: expected a number from 3 to 40"], roadHalf: 0, sidewalkOuter: 0 };
  }
  if (!isFiniteNumber(sidewalkWidth) || sidewalkWidth < 0.5 || sidewalkWidth > 6) {
    return { ok: false, errors: ["options.street.sidewalkWidth: expected a number from 0.5 to 6"], roadHalf: 0, sidewalkOuter: 0 };
  }
  return { ok: true, errors: [], roadHalf: width / 2, sidewalkOuter: width / 2 + sidewalkWidth };
}

function rectQuads(x0, x1, z0, z1, roadHalf, sidewalkOuter) {
  const quads = [];
  const push = (minX, maxX, y) => {
    if (maxX - minX <= 1e-6) return;
    quads.push([
      [round(minX), y, round(z0)],
      [round(minX), y, round(z1)],
      [round(maxX), y, round(z1)],
      [round(maxX), y, round(z0)]
    ]);
  };
  push(Math.max(x0, -roadHalf), Math.min(x1, roadHalf), ZONE_PAINT_ROAD_Y);
  for (const side of [-1, 1]) {
    const minX = side < 0 ? Math.max(x0, -sidewalkOuter) : Math.max(x0, roadHalf);
    const maxX = side < 0 ? Math.min(x1, -roadHalf) : Math.min(x1, sidewalkOuter);
    push(minX, maxX, ZONE_PAINT_SIDEWALK_Y);
  }
  return quads;
}

// Keeps every flat quad wound counter-clockwise from above so the shader's
// face normal points up (+Y) and the paint catches daylight correctly.
function orientUp(quad) {
  const [a, b, c] = quad;
  // +Y component of cross(b - a, c - a) for points on the XZ plane.
  const crossY = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
  return crossY >= 0 ? quad : [...quad].reverse();
}

function flatQuad(quad2d, y) {
  return orientUp(quad2d).map(([x, z]) => [round(x), y, round(z)]);
}

function chevronQuads(centerX, centerZ, halfWidth, depth, thickness, direction, y) {
  const backZ = centerZ - direction * depth;
  const quads = [];
  for (const side of [-1, 1]) {
    const tip = [centerX, centerZ];
    const end = [centerX + side * halfWidth, backZ];
    const dx = end[0] - tip[0];
    const dz = end[1] - tip[1];
    const length = Math.hypot(dx, dz) || 1;
    const offsetX = (-dz / length) * thickness / 2;
    const offsetZ = (dx / length) * thickness / 2;
    quads.push(flatQuad([
      [tip[0] + offsetX, tip[1] + offsetZ],
      [end[0] + offsetX, end[1] + offsetZ],
      [end[0] - offsetX, end[1] - offsetZ],
      [tip[0] - offsetX, tip[1] - offsetZ]
    ], y));
  }
  return quads;
}

function buildStripeQuads(x0, x1, z0, z1, roadHalf, sidewalkOuter) {
  return rectQuads(x0, x1, z0, z1, roadHalf, sidewalkOuter);
}

function stripedRow(xStart, xEnd, z0, z1, roadHalf, sidewalkOuter) {
  const quads = [];
  const segment = 0.62;
  const gap = 0.34;
  for (let x = xStart; x < xEnd - 1e-6; x += segment + gap) {
    quads.push(...buildStripeQuads(x, Math.min(x + segment, xEnd), z0, z1, roadHalf, sidewalkOuter));
  }
  return quads;
}

function createSign(id, label, x, z, boardColor) {
  const postPosition = [round(x), 0, round(z)];
  // The board hangs inward over the sidewalk while the post stays outside the
  // patrol lane and inside the sidewalk's outer edge.
  const boardPosition = [round(x - Math.sign(x) * 0.72), 1.92, round(z)];
  return {
    kind: "sign",
    id,
    label,
    labelHeight: 0.62,
    post: { position: postPosition, size: [0.1, 1.92, 0.1], color: [...COLORS.post] },
    board: { position: boardPosition, size: [1.3, 0.5, 0.08], color: [...boardColor] },
    face: { position: [boardPosition[0], boardPosition[1] + 0.15, round(z + 0.052)], size: [1.04, 0.16, 0.012], color: [...COLORS.boardFace] }
  };
}

/**
 * Painted boundary markings and signposts derived from a validated zone
 * document. Returns `{ ok, errors, elements }`.
 */
export function getZoneBoundaryElements(zoneDocument, options = {}) {
  const errors = validateZoneDocument(zoneDocument);
  const street = normalizeStreet(options.street);
  errors.push(...street.errors);
  if (errors.length) return { ok: false, errors, elements: [] };

  const elements = [];
  const combatZones = zoneDocument.zones.filter(zone => zone.type === "combat");
  for (const zone of combatZones) {
    const safeNeighbor = zoneDocument.zones
      .filter(other => other.type === "safe")
      .find(other =>
        Math.abs(other.bounds.maxZ - zone.bounds.minZ) < 1e-6 ||
        Math.abs(other.bounds.minZ - zone.bounds.maxZ) < 1e-6 ||
        Math.abs(other.bounds.maxX - zone.bounds.minX) < 1e-6 ||
        Math.abs(other.bounds.minX - zone.bounds.maxX) < 1e-6
      );
    const boundaryZ = safeNeighbor
      ? (Math.abs(safeNeighbor.bounds.maxZ - zone.bounds.minZ) < 1e-6 ? zone.bounds.minZ : zone.bounds.maxZ)
      : zone.bounds.maxZ;
    const xMin = Math.max(zone.bounds.minX, -street.sidewalkOuter);
    const xMax = Math.min(zone.bounds.maxX, street.sidewalkOuter);

    elements.push({
      kind: "paint",
      id: `${zone.zoneId}-threshold-safe`,
      color: [...COLORS.safeStripe],
      quads: stripedRow(xMin, xMax, boundaryZ + 0.16, boundaryZ + 0.5, street.roadHalf, street.sidewalkOuter)
    });
    elements.push({
      kind: "paint",
      id: `${zone.zoneId}-threshold-ring`,
      color: [...COLORS.ringStripe],
      quads: stripedRow(xMin, xMax, boundaryZ - 0.5, boundaryZ - 0.16, street.roadHalf, street.sidewalkOuter)
    });

    const outline = [
      [zone.bounds.minX, zone.bounds.minZ, zone.bounds.maxX, zone.bounds.minZ + 0.12],
      [zone.bounds.minX, zone.bounds.maxZ - 0.12, zone.bounds.maxX, zone.bounds.maxZ],
      [zone.bounds.minX, zone.bounds.minZ, zone.bounds.minX + 0.12, zone.bounds.maxZ],
      [zone.bounds.maxX - 0.12, zone.bounds.minZ, zone.bounds.maxX, zone.bounds.maxZ]
    ];
    for (const [index, [x0, z0, x1, z1]] of outline.entries()) {
      elements.push({
        kind: "paint",
        id: `${zone.zoneId}-outline-${index}`,
        color: [...COLORS.arenaLine],
        quads: buildStripeQuads(x0, x1, z0, z1, street.roadHalf, street.sidewalkOuter)
      });
    }

    if (zoneDocument.zones.length <= MAX_ZONE_SIGNS) {
      elements.push(createSign(`${zone.zoneId}-sign-safe`, "SAFE PROMENADE", -6.44, boundaryZ + 0.55, COLORS.safeBoard));
      elements.push(createSign(`${zone.zoneId}-sign-ring`, "SPARRING RING · OPT IN", 6.44, boundaryZ + 0.55, COLORS.ringBoard));
    }
  }
  return { ok: true, errors: [], elements };
}

/**
 * Painted threshold pad and chevrons on the approach side of every portal.
 * Returns `{ ok, errors, elements }`.
 */
export function getPortalThresholdElements(portals, options = {}) {
  const errors = [];
  const street = normalizeStreet(options.street);
  errors.push(...street.errors);
  if (!Array.isArray(portals)) {
    errors.push("portals: expected an array");
  } else if (portals.length > MAX_PORTAL_PADS) {
    errors.push(`portals: at most ${MAX_PORTAL_PADS} are allowed`);
  } else {
    portals.forEach((portal, index) => {
      if (!isPlainObject(portal)) {
        errors.push(`portals[${index}]: expected a plain object`);
        return;
      }
      if (!Array.isArray(portal.position) || portal.position.length < 2 || !portal.position.every(isFiniteNumber)) {
        errors.push(`portals[${index}].position: expected [x, z] numbers`);
      }
      if (!isFiniteNumber(portal.width) || portal.width < 0.5 || portal.width > 8) {
        errors.push(`portals[${index}].width: expected a number from 0.5 to 8`);
      }
      if (portal.direction !== -1 && portal.direction !== 1) {
        errors.push(`portals[${index}].direction: expected -1 or 1`);
      }
      if (typeof portal.id !== "string" || !ID_PATTERN.test(portal.id)) {
        errors.push(`portals[${index}].id: expected a kebab-case identifier`);
      }
    });
  }
  if (errors.length) return { ok: false, errors, elements: [] };

  const elements = [];
  for (const portal of portals) {
    const [x, z] = portal.position;
    const direction = portal.direction;
    const halfWidth = Math.min(portal.width / 2, street.roadHalf - 0.2);
    const padNear = z + direction * -0.6;
    const padFar = z + direction * -2.2;
    const z0 = Math.min(padNear, padFar);
    const z1 = Math.max(padNear, padFar);
    elements.push({
      kind: "paint",
      id: `${portal.id}-threshold-pad`,
      color: [...COLORS.portalPad],
      quads: buildStripeQuads(x - halfWidth, x + halfWidth, z0, z1, street.roadHalf, street.sidewalkOuter)
    });
    for (let index = 0; index < 3; index += 1) {
      const chevronZ = z + direction * -(0.95 + index * 0.42);
      elements.push({
        kind: "paint",
        id: `${portal.id}-chevron-${index}`,
        color: [...COLORS.portalChevron],
        quads: chevronQuads(x, chevronZ, halfWidth * 0.72, 0.3, 0.12, direction, ZONE_PAINT_ROAD_Y)
      });
    }
  }
  return { ok: true, elements, errors: [] };
}

/** Sign labels for the DOM world-label layer: `[{ text, position }]`. */
export function getZoneSignLabels(zoneElements) {
  if (!Array.isArray(zoneElements)) return [];
  return zoneElements
    .filter(element => element.kind === "sign" && typeof element.label === "string" && element.label.length <= SIGN_LABEL_MAX)
    .map(element => ({
      text: element.label,
      position: [element.board.position[0], element.board.position[1] + element.labelHeight, element.board.position[2]]
    }));
}
