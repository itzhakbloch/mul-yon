// Platform-neutral world context adapter for companion awareness.
// Accepts plain world snapshots (no DOM, storage, or network) and returns
// normalized nearby-place, landmark, and shared-clock context for adapters.
import { clockHourFromPhase } from "../worlds/packages/brooklyn-1984/src/data/patrol.js";

export const COMPANION_CONTEXT_VERSION = 1;
export const NEARBY_DOOR_RADIUS = 5;
export const NEARBY_GATEWAY_RADIUS = 5;
export const NEARBY_BUILDING_RADIUS = 8;
export const COMPANION_DAY_PERIODS = Object.freeze(["morning", "afternoon", "evening", "night"]);

const MAX_TEXT = 120;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function cleanText(value, max = MAX_TEXT) {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\s+/g, " ").slice(0, max);
}

function cleanId(value) {
  return typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ? value : "";
}

function finiteOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function round(value, digits = 1) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function cleanPoint(point) {
  if (Array.isArray(point) && point.length >= 2) {
    const x = finiteOrNull(point[0]);
    const z = finiteOrNull(point[1]);
    return x === null || z === null ? null : { x, z };
  }
  if (isPlainObject(point)) {
    const x = finiteOrNull(point.x);
    const z = finiteOrNull(point.z);
    return x === null || z === null ? null : { x, z };
  }
  return null;
}

function cleanBuilding(raw) {
  if (!isPlainObject(raw)) return null;
  const name = cleanText(raw.name, 80);
  if (!name) return null;
  const point = cleanPoint(raw.position);
  return {
    id: cleanId(raw.id),
    name,
    type: cleanText(raw.type, 32) || "building",
    side: raw.side === "left" || raw.side === "right" ? raw.side : null,
    x: point ? point.x : null,
    z: point ? point.z : null
  };
}

function cleanHome(raw) {
  if (!isPlainObject(raw)) return null;
  const name = cleanText(raw.name, 80);
  const x = finiteOrNull(raw.entryPlaneX);
  const z = finiteOrNull(raw.doorCenterZ);
  if (!name || x === null || z === null) return null;
  return { id: cleanId(raw.id), name, buildingId: cleanId(raw.buildingId), x, z };
}

function cleanPortal(raw) {
  if (!isPlainObject(raw)) return null;
  const label = cleanText(raw.label, 80);
  if (!label) return null;
  const point = cleanPoint(raw.position);
  return {
    id: cleanId(raw.id),
    label,
    x: point ? point.x : null,
    z: point ? point.z : null,
    targetWorld: cleanText(raw.targetWorld, 120)
  };
}

function pointDistance(position, x, z) {
  if (!position || x === null || z === null) return null;
  return Math.hypot(position.x - x, position.z - z);
}

function nearest(items, position) {
  let best = null;
  for (const item of items) {
    const distance = pointDistance(position, item.x, item.z);
    if (distance === null) continue;
    if (!best || distance < best.distance) best = { item, distance };
  }
  return best;
}

export function normalizeClockHour(hour) {
  const value = finiteOrNull(hour);
  if (value === null) return null;
  return ((value % 24) + 24) % 24;
}

export function getClockPeriod(hour) {
  const normalized = normalizeClockHour(hour);
  const value = normalized === null ? 12 : normalized;
  if (value >= 5 && value < 12) return "morning";
  if (value >= 12 && value < 17) return "afternoon";
  if (value >= 17 && value < 21) return "evening";
  return "night";
}

export function getLightPhase(daylight) {
  const value = finiteOrNull(daylight);
  if (value === null || value > 0.62) return "day";
  if (value < 0.23) return "night";
  return "dusk";
}

export function formatClockLabel(hour) {
  const normalized = normalizeClockHour(hour);
  const safe = normalized === null ? 12 : normalized;
  const totalMinutes = Math.round(safe * 60) % 1440;
  const hours24 = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const suffix = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

export function adaptCompanionContext(snapshot = {}) {
  const data = isPlainObject(snapshot) ? snapshot : {};
  const world = isPlainObject(data.world) ? data.world : {};
  const worldId = cleanId(world.id) || cleanId(data.worldId);
  const worldName = cleanText(world.name, 80) || cleanText(data.worldName, 80) || "the neighborhood";
  const buildings = (Array.isArray(data.buildings) ? data.buildings : []).map(cleanBuilding).filter(Boolean);
  const homes = (Array.isArray(data.homes) ? data.homes : []).map(cleanHome).filter(Boolean);
  const portals = (Array.isArray(data.portals) ? data.portals : []).map(cleanPortal).filter(Boolean);
  const position = cleanPoint(data.position);
  const buildingById = new Map(buildings.filter(building => building.id).map(building => [building.id, building]));

  const activeHomeRaw = isPlainObject(data.activeHome) ? data.activeHome : null;
  const activeHome = activeHomeRaw ? {
    id: cleanId(activeHomeRaw.id),
    name: cleanText(activeHomeRaw.name, 80),
    buildingId: cleanId(activeHomeRaw.buildingId)
  } : null;
  const mode = data.mode === "interior" && activeHome && activeHome.name ? "interior" : "exterior";

  const rawPhase = finiteOrNull(data.phase);
  let hour = normalizeClockHour(data.clockHour);
  let phase;
  if (rawPhase !== null) {
    phase = ((rawPhase % 1) + 1) % 1;
    if (hour === null) hour = clockHourFromPhase(phase);
  } else if (hour !== null) {
    phase = (((hour - 12) / 24) % 1 + 1) % 1;
  } else {
    phase = 0;
    hour = clockHourFromPhase(phase);
  }
  const rawDaylight = finiteOrNull(data.daylight);
  const daylight = rawDaylight === null
    ? 0.5 + 0.5 * Math.cos(phase * Math.PI * 2)
    : Math.max(0, Math.min(1, rawDaylight));
  const period = getClockPeriod(hour);
  const time = {
    phase: round(phase, 4),
    hour: round(hour, 2),
    daylight: round(daylight, 2),
    light: getLightPhase(daylight),
    period,
    periodLabel: period[0].toUpperCase() + period.slice(1),
    label: formatClockLabel(hour)
  };

  const landmarks = buildings
    .map(building => {
      const distance = pointDistance(position, building.x, building.z);
      if (distance === null) return null;
      return {
        name: building.name,
        type: building.type,
        side: building.side,
        distance: round(distance, 1)
      };
    })
    .filter(Boolean)
    .sort((first, second) => first.distance - second.distance);

  let place;
  let nearby = null;
  let interior = null;
  let landmark = null;
  let gateway = null;

  if (mode === "interior") {
    const building = buildingById.get(activeHome.buildingId) || null;
    const buildingType = building ? building.type : null;
    const side = building ? building.side : null;
    place = { kind: "interior", name: activeHome.name, buildingType, side };
    interior = {
      id: activeHome.id || null,
      name: activeHome.name,
      buildingId: activeHome.buildingId || null,
      buildingType,
      side
    };
    nearby = { kind: "interior", name: activeHome.name, side, buildingType, distance: 0 };
    landmark = { name: activeHome.name, type: buildingType || "interior", side, distance: 0 };
  } else {
    place = { kind: "street", name: worldName, buildingType: null, side: null };
    const door = nearest(homes, position);
    const gatewayNear = nearest(portals, position);
    const buildingNear = nearest(buildings, position);
    if (door && door.distance <= NEARBY_DOOR_RADIUS) {
      const building = buildingById.get(door.item.buildingId) || null;
      const buildingType = building ? building.type : null;
      nearby = {
        kind: buildingType === "brownstone" ? "brownstone" : "storefront",
        name: door.item.name,
        side: building ? building.side : null,
        buildingType,
        distance: round(door.distance, 1)
      };
    } else if (gatewayNear && gatewayNear.distance <= NEARBY_GATEWAY_RADIUS) {
      nearby = {
        kind: "gateway",
        name: gatewayNear.item.label,
        side: null,
        buildingType: null,
        distance: round(gatewayNear.distance, 1)
      };
    } else if (buildingNear && buildingNear.distance <= NEARBY_BUILDING_RADIUS) {
      const building = buildingNear.item;
      nearby = {
        kind: building.type === "brownstone" ? "brownstone" : "storefront",
        name: building.name,
        side: building.side,
        buildingType: building.type,
        distance: round(buildingNear.distance, 1)
      };
    }
    const publicLandmark = landmarks.find(item => item.type !== "brownstone") || landmarks[0] || null;
    landmark = publicLandmark ? { ...publicLandmark } : null;
    if (gatewayNear) {
      gateway = {
        label: gatewayNear.item.label,
        targetWorld: gatewayNear.item.targetWorld || null,
        distance: round(gatewayNear.distance, 1)
      };
    }
  }

  return {
    version: COMPANION_CONTEXT_VERSION,
    worldId,
    worldName,
    mode,
    place,
    interior,
    nearby,
    nearbyPlace: nearby ? nearby.name : "",
    landmark,
    landmarks,
    gateway,
    time,
    clockHour: time.hour,
    timePeriod: time.period,
    lightPhase: time.light
  };
}
