// Pure neutral street-geometry, grounding, anatomy, and label helpers shared
// by world rendering, simulation checks, and tests. Zero DOM, WebGL, or engine deps.

// Supporting surfaces shared by street geometry, entity grounding, and tests.
// The textured sidewalk overlay is drawn at y=0.188; the asphalt sits at 0.02.
export const SIDEWALK_TOP = 0.188;
export const ASPHALT_TOP = 0.02;
// Street micro-details sit just above the asphalt but below the 0.05 zone paint.
export const MANHOLE_TOP = ASPHALT_TOP + 0.018;
export const DRAIN_GRATE_TOP = ASPHALT_TOP + 0.024;

// Decorative storefront doors and hours signs must sit on the real doorway
// when a walk-in home exists, otherwise on the building center.
export function getStorefrontDoorZ(building, homes = []) {
  const home = Array.isArray(homes) ? homes.find(candidate => candidate.buildingId === building?.id) : null;
  return home ? home.doorCenterZ : (building?.position?.[1] ?? 0);
}

// Display panels hug the doorway symmetrically, stay inside the building
// footprint, and are skipped when a shifted walk-in door leaves no room.
export function getStorefrontDisplayPanels(building, homes = []) {
  const [, centerZ] = building.position;
  const depth = building.size[2];
  const doorZ = getStorefrontDoorZ(building, homes);
  const doorWidth = building.type === "brownstone" ? 1.45 : 1.05;
  const home = (homes || []).find(candidate => candidate.buildingId === building.id);
  const doorwayWidth = Math.max(doorWidth, home?.doorwayWidth ?? 0);
  const doorClearMin = doorZ - doorwayWidth / 2 - .15;
  const doorClearMax = doorZ + doorwayWidth / 2 + .15;
  const span = Math.max(.6, Math.min(2.2, depth - 2.4));
  const minCenter = centerZ - depth / 2 + .1 + span / 2;
  const maxCenter = centerZ + depth / 2 - .1 - span / 2;
  const panels = [];
  for (const side of [-1, 1]) {
    const edge = side > 0 ? doorClearMax + .15 : doorClearMin - .15;
    let panelZ = side > 0 ? edge + span / 2 : edge - span / 2;
    panelZ = Math.max(minCenter, Math.min(maxCenter, panelZ));
    if (panelZ + span / 2 > doorClearMin && panelZ - span / 2 < doorClearMax) continue;
    panels.push({ centerZ: panelZ, span, warm: side > 0 });
  }
  return panels;
}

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

export function getPersonOrigin(person, isPatrol) {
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
