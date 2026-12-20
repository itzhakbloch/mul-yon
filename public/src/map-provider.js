// Pluggable real-world 3D map-provider adapter contract.
// Pure and platform-neutral: no DOM, WebGL, network requests, storage, or API keys.
// Network I/O and rendering belong to the browser shell; this module only
// validates provider descriptors, resolves the offline default, and performs
// deterministic geo-anchor and slippy-tile coordinate math.
// It also bridges tangent-plane east/north meters to Mul-Yon world XZ, where
// north is -Z.

export const MAP_PROVIDER_VERSION = 1;
export const MAP_PROVIDER_KINDS = Object.freeze([
  "offline-procedural",
  "google-photorealistic-3d-tiles",
  "openstreetmap",
  "overture",
  "local-tile-cache"
]);
export const MAP_GEOMETRY_FORMATS = Object.freeze(["procedural", "b3dm", "pnts", "i3dm", "cmpt", "glb", "geojson"]);
export const MAP_TEXTURE_FORMATS = Object.freeze(["none", "jpeg", "png", "webp", "ktx2"]);
export const MAP_MIN_ZOOM = 0;
export const MAP_MAX_ZOOM = 22;
export const MAX_LATITUDE = 85.05112878;
export const EARTH_RADIUS_METERS = 6378137;
export const DEFAULT_GEO_ANCHOR = Object.freeze({
  latitude: 40.6782,
  longitude: -73.9442,
  altitudeMeters: 0,
  headingDegrees: 0
});

const PROVIDER_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TILE_KEY_PATTERN = /^(\d{1,2})\/(\d{1,9})\/(\d{1,9})$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const SECRET_QUERY_KEY = /(^|[-_])(key|token|secret|auth|signature|credential)([-_]|$)/i;

const PROVIDER_KEYS = new Set([
  "version",
  "providerId",
  "kind",
  "label",
  "requiresNetwork",
  "enabled",
  "attribution",
  "tileUrlTemplate",
  "capabilities"
]);
const CAPABILITY_KEYS = new Set([
  "geometryFormats",
  "textureFormats",
  "supportsPhotorealistic",
  "supportsTerrain",
  "minZoom",
  "maxZoom"
]);
const ANCHOR_KEYS = new Set(["latitude", "longitude", "altitudeMeters", "headingDegrees"]);
const OPTIONAL_ANCHOR_KEYS = new Set(["altitudeMeters", "headingDegrees"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isBoundedText(value, minLength, maxLength) {
  if (typeof value !== "string" || CONTROL_CHARS.test(value)) return false;
  const trimmed = value.trim();
  return trimmed.length >= minLength && value.length <= maxLength;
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

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

function toDegrees(radians) {
  return (radians * 180) / Math.PI;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// Keep serialized coordinates free of -0 so round-trips stay byte-stable.
function normalizeSignedZero(value) {
  return value === 0 ? 0 : value;
}

function isTileCoordinate(value, zoom) {
  const limit = 2 ** zoom;
  return Number.isInteger(value) && value >= 0 && value < limit;
}

export function validateGeoAnchor(anchor) {
  const errors = [];
  if (!isPlainObject(anchor)) return ["anchor: expected a plain object"];
  checkKeys(anchor, ANCHOR_KEYS, "anchor", errors, OPTIONAL_ANCHOR_KEYS);
  if (!isFiniteNumber(anchor.latitude) || anchor.latitude < -MAX_LATITUDE || anchor.latitude > MAX_LATITUDE) {
    errors.push(`anchor.latitude: expected a number from -${MAX_LATITUDE} to ${MAX_LATITUDE}`);
  }
  if (!isFiniteNumber(anchor.longitude) || anchor.longitude < -180 || anchor.longitude > 180) {
    errors.push("anchor.longitude: expected a number from -180 to 180");
  }
  if ("altitudeMeters" in anchor && (!isFiniteNumber(anchor.altitudeMeters) || anchor.altitudeMeters < -500 || anchor.altitudeMeters > 10000)) {
    errors.push("anchor.altitudeMeters: expected a number from -500 to 10000");
  }
  if ("headingDegrees" in anchor && (!isFiniteNumber(anchor.headingDegrees) || anchor.headingDegrees < 0 || anchor.headingDegrees > 360)) {
    errors.push("anchor.headingDegrees: expected a number from 0 to 360");
  }
  return errors;
}

export function normalizeGeoAnchor(anchor) {
  if (validateGeoAnchor(anchor).length) return null;
  const heading = anchor.headingDegrees === undefined ? 0 : anchor.headingDegrees % 360;
  return {
    latitude: anchor.latitude,
    longitude: anchor.longitude,
    altitudeMeters: anchor.altitudeMeters === undefined ? 0 : anchor.altitudeMeters,
    headingDegrees: heading
  };
}

function requireAnchor(anchor) {
  const normalized = normalizeGeoAnchor(anchor);
  if (!normalized) throw new Error("Invalid geo anchor.");
  return normalized;
}

// Local tangent-plane offset from a geographic anchor. x is east, z is north,
// and y is up, matching a Y-up right-handed world.
export function localMetersFromAnchor(anchor, point) {
  const normalized = requireAnchor(anchor);
  if (!isPlainObject(point)) throw new Error("Invalid geo point.");
  const latitude = point.latitude;
  const longitude = point.longitude;
  if (!isFiniteNumber(latitude) || latitude < -MAX_LATITUDE || latitude > MAX_LATITUDE) throw new Error("Invalid geo point latitude.");
  if (!isFiniteNumber(longitude) || longitude < -180 || longitude > 180) throw new Error("Invalid geo point longitude.");
  const altitudeMeters = isFiniteNumber(point.altitudeMeters) ? point.altitudeMeters : normalized.altitudeMeters;
  const anchorLatRad = toRadians(normalized.latitude);
  return {
    x: toRadians(longitude - normalized.longitude) * EARTH_RADIUS_METERS * Math.cos(anchorLatRad),
    y: altitudeMeters - normalized.altitudeMeters,
    z: toRadians(latitude - normalized.latitude) * EARTH_RADIUS_METERS
  };
}

export function geoPointFromLocalMeters(anchor, offset) {
  const normalized = requireAnchor(anchor);
  if (!isPlainObject(offset)) throw new Error("Invalid local offset.");
  const x = isFiniteNumber(offset.x) ? offset.x : 0;
  const y = isFiniteNumber(offset.y) ? offset.y : 0;
  const z = isFiniteNumber(offset.z) ? offset.z : 0;
  const anchorLatRad = toRadians(normalized.latitude);
  const latitude = normalized.latitude + toDegrees(z / EARTH_RADIUS_METERS);
  const longitude = normalized.longitude + toDegrees(x / (EARTH_RADIUS_METERS * Math.cos(anchorLatRad)));
  if (latitude < -MAX_LATITUDE || latitude > MAX_LATITUDE || longitude < -180 || longitude > 180) {
    throw new Error("Local offset falls outside the supported geo range.");
  }
  return { latitude, longitude, altitudeMeters: normalized.altitudeMeters + y };
}

// Mul-Yon world space is Y-up and north runs along -Z. `localMetersFromAnchor`
// reports tangent-plane offsets with x = east and z = north, so crossing into
// world space keeps east on +X and flips north onto -Z.
export function localMetersToWorldXZ(localMeters) {
  if (!isPlainObject(localMeters)) throw new Error("Invalid local meters.");
  const eastMeters = localMeters.eastMeters;
  const northMeters = localMeters.northMeters;
  if (!isFiniteNumber(eastMeters)) throw new Error("Invalid eastMeters.");
  if (!isFiniteNumber(northMeters)) throw new Error("Invalid northMeters.");
  return {
    x: normalizeSignedZero(eastMeters),
    z: normalizeSignedZero(-northMeters)
  };
}

// Inverse of localMetersToWorldXZ: world XZ back to east/north meters.
export function worldXZToLocalMeters(pos) {
  if (!isPlainObject(pos)) throw new Error("Invalid world position.");
  const x = pos.x;
  const z = pos.z;
  if (!isFiniteNumber(x)) throw new Error("Invalid world x.");
  if (!isFiniteNumber(z)) throw new Error("Invalid world z.");
  return {
    eastMeters: normalizeSignedZero(x),
    northMeters: normalizeSignedZero(-z)
  };
}

export function lonLatToTile(latitude, longitude, zoom) {
  if (!isFiniteNumber(latitude) || latitude < -MAX_LATITUDE || latitude > MAX_LATITUDE) {
    throw new Error("Invalid tile latitude.");
  }
  if (!isFiniteNumber(longitude) || longitude < -180 || longitude > 180) {
    throw new Error("Invalid tile longitude.");
  }
  if (!Number.isInteger(zoom) || zoom < MAP_MIN_ZOOM || zoom > MAP_MAX_ZOOM) {
    throw new Error(`Invalid tile zoom: expected ${MAP_MIN_ZOOM}-${MAP_MAX_ZOOM}.`);
  }
  const count = 2 ** zoom;
  const x = Math.floor(((longitude + 180) / 360) * count);
  const latRad = toRadians(latitude);
  const y = Math.floor((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * count);
  return { x: clamp(x, 0, count - 1), y: clamp(y, 0, count - 1), z: zoom };
}

export function tileToBounds(tile) {
  if (!isPlainObject(tile)) throw new Error("Invalid tile.");
  const zoom = tile.z;
  if (!Number.isInteger(zoom) || zoom < MAP_MIN_ZOOM || zoom > MAP_MAX_ZOOM) throw new Error("Invalid tile zoom.");
  if (!isTileCoordinate(tile.x, zoom) || !isTileCoordinate(tile.y, zoom)) throw new Error("Invalid tile coordinates.");
  const count = 2 ** zoom;
  const west = (tile.x / count) * 360 - 180;
  const east = ((tile.x + 1) / count) * 360 - 180;
  const north = toDegrees(Math.atan(Math.sinh(Math.PI * (1 - (2 * tile.y) / count))));
  const south = toDegrees(Math.atan(Math.sinh(Math.PI * (1 - (2 * (tile.y + 1)) / count))));
  return { west, south, east, north };
}

export function tileKey(tile) {
  tileToBounds(tile);
  return `${tile.z}/${tile.x}/${tile.y}`;
}

export function parseTileKey(key) {
  if (typeof key !== "string") return null;
  const match = TILE_KEY_PATTERN.exec(key.trim());
  if (!match) return null;
  const tile = { z: Number(match[1]), x: Number(match[2]), y: Number(match[3]) };
  if (tile.z < MAP_MIN_ZOOM || tile.z > MAP_MAX_ZOOM) return null;
  if (!isTileCoordinate(tile.x, tile.z) || !isTileCoordinate(tile.y, tile.z)) return null;
  return tile;
}

export function createOfflineMapProvider() {
  return {
    version: MAP_PROVIDER_VERSION,
    providerId: "offline-procedural",
    kind: "offline-procedural",
    label: "Offline procedural",
    requiresNetwork: false,
    enabled: true,
    attribution: "Mul-Yon procedural world renderer",
    tileUrlTemplate: null,
    capabilities: {
      geometryFormats: ["procedural"],
      textureFormats: ["none"],
      supportsPhotorealistic: false,
      supportsTerrain: false,
      minZoom: 0,
      maxZoom: 0
    }
  };
}

function validateTileUrl(template, kind, errors) {
  if (kind === "offline-procedural") {
    if (template !== null) errors.push("provider.tileUrlTemplate: offline procedural providers must not define a tile URL");
    return;
  }
  if (typeof template !== "string" || template.length < 3 || template.length > 300 || CONTROL_CHARS.test(template) || /\s/.test(template)) {
    errors.push("provider.tileUrlTemplate: expected a 3-300 character URL template without whitespace");
    return;
  }
  if (!template.includes("{z}") || !template.includes("{x}") || !template.includes("{y}")) {
    errors.push("provider.tileUrlTemplate: expected {z}, {x}, and {y} placeholders");
  }
  if (template.startsWith("/")) {
    errors.push("provider.tileUrlTemplate: local paths must be relative for subpath hosting");
    return;
  }
  if (template.split("/").includes("..")) {
    errors.push("provider.tileUrlTemplate: must not traverse outside its directory");
    return;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(template)) {
    let url;
    try {
      url = new URL(template.replace("{z}", "0").replace("{x}", "0").replace("{y}", "0"));
    } catch {
      errors.push("provider.tileUrlTemplate: expected a valid URL template");
      return;
    }
    if (url.protocol !== "https:") errors.push("provider.tileUrlTemplate: network tile URLs must use https");
    if (url.username || url.password) errors.push("provider.tileUrlTemplate: must not embed credentials");
    for (const key of url.searchParams.keys()) {
      if (SECRET_QUERY_KEY.test(key)) errors.push("provider.tileUrlTemplate: must not embed API keys or secrets");
    }
  } else if (kind !== "local-tile-cache") {
    errors.push("provider.tileUrlTemplate: network providers require an absolute https URL");
  }
}

function validateCapabilities(capabilities, errors) {
  if (!isPlainObject(capabilities)) {
    errors.push("provider.capabilities: expected a plain object");
    return;
  }
  checkKeys(capabilities, CAPABILITY_KEYS, "provider.capabilities", errors);
  for (const [field, allowed] of [["geometryFormats", MAP_GEOMETRY_FORMATS], ["textureFormats", MAP_TEXTURE_FORMATS]]) {
    const values = capabilities[field];
    if (!Array.isArray(values) || values.length === 0 || values.length > 8) {
      errors.push(`provider.capabilities.${field}: expected 1-8 entries`);
      continue;
    }
    const seen = new Set();
    for (const value of values) {
      if (!allowed.includes(value)) errors.push(`provider.capabilities.${field}: unsupported value "${String(value)}"`);
      if (seen.has(value)) errors.push(`provider.capabilities.${field}: duplicate value "${String(value)}"`);
      seen.add(value);
    }
  }
  if (typeof capabilities.supportsPhotorealistic !== "boolean") errors.push("provider.capabilities.supportsPhotorealistic: expected a boolean");
  if (typeof capabilities.supportsTerrain !== "boolean") errors.push("provider.capabilities.supportsTerrain: expected a boolean");
  if (!Number.isInteger(capabilities.minZoom) || capabilities.minZoom < MAP_MIN_ZOOM || capabilities.minZoom > MAP_MAX_ZOOM) {
    errors.push(`provider.capabilities.minZoom: expected an integer from ${MAP_MIN_ZOOM} to ${MAP_MAX_ZOOM}`);
  }
  if (!Number.isInteger(capabilities.maxZoom) || capabilities.maxZoom < MAP_MIN_ZOOM || capabilities.maxZoom > MAP_MAX_ZOOM) {
    errors.push(`provider.capabilities.maxZoom: expected an integer from ${MAP_MIN_ZOOM} to ${MAP_MAX_ZOOM}`);
  } else if (Number.isInteger(capabilities.minZoom) && capabilities.maxZoom < capabilities.minZoom) {
    errors.push("provider.capabilities.maxZoom: must be at least minZoom");
  }
}

export function validateMapProvider(provider) {
  const errors = [];
  if (!isPlainObject(provider)) return ["provider: expected a plain object"];
  checkKeys(provider, PROVIDER_KEYS, "provider", errors);
  if (provider.version !== MAP_PROVIDER_VERSION) errors.push(`provider.version: expected ${MAP_PROVIDER_VERSION}`);
  if (typeof provider.providerId !== "string" || provider.providerId.length > 48 || !PROVIDER_ID_PATTERN.test(provider.providerId)) {
    errors.push("provider.providerId: expected a kebab-case identifier");
  }
  if (!MAP_PROVIDER_KINDS.includes(provider.kind)) {
    errors.push(`provider.kind: expected one of ${MAP_PROVIDER_KINDS.join(", ")}`);
  }
  if (!isBoundedText(provider.label, 2, 80)) errors.push("provider.label: expected 2-80 printable characters");
  if (typeof provider.requiresNetwork !== "boolean") errors.push("provider.requiresNetwork: expected a boolean");
  if (typeof provider.enabled !== "boolean") errors.push("provider.enabled: expected a boolean");
  if (!isBoundedText(provider.attribution, 2, 200)) errors.push("provider.attribution: expected 2-200 printable characters");
  validateCapabilities(provider.capabilities, errors);
  if (MAP_PROVIDER_KINDS.includes(provider.kind)) {
    if (provider.kind === "offline-procedural" && provider.requiresNetwork !== false) {
      errors.push("provider.requiresNetwork: offline procedural providers must be false");
    }
    if (provider.kind === "local-tile-cache" && provider.requiresNetwork !== false) {
      errors.push("provider.requiresNetwork: local tile caches must be false");
    }
    if (!["offline-procedural", "local-tile-cache"].includes(provider.kind) && provider.requiresNetwork !== true) {
      errors.push("provider.requiresNetwork: network providers must be true");
    }
  }
  validateTileUrl(provider.tileUrlTemplate, provider.kind, errors);
  return errors;
}

export function resolveMapProvider(providers = [], requestedProviderId = null) {
  const list = Array.isArray(providers) ? providers : [];
  const offlineEntry = list.find(provider => (
    isPlainObject(provider) &&
    provider.kind === "offline-procedural" &&
    validateMapProvider(provider).length === 0
  ));
  const offline = offlineEntry ? structuredClone(offlineEntry) : createOfflineMapProvider();
  if (typeof requestedProviderId !== "string") return offline;
  const requested = list.find(provider => isPlainObject(provider) && provider.providerId === requestedProviderId);
  if (!requested || !requested.enabled || validateMapProvider(requested).length) return offline;
  return structuredClone(requested);
}

export function createMapProviderAdapter(provider, { anchor = DEFAULT_GEO_ANCHOR } = {}) {
  const providerErrors = validateMapProvider(provider);
  if (providerErrors.length) throw new Error(`Invalid map provider: ${providerErrors.join("; ")}`);
  const normalizedAnchor = normalizeGeoAnchor(anchor);
  if (!normalizedAnchor) throw new Error("Invalid map provider anchor.");
  return {
    version: MAP_PROVIDER_VERSION,
    provider: structuredClone(provider),
    providerId: provider.providerId,
    kind: provider.kind,
    offline: provider.kind === "offline-procedural",
    requiresNetwork: provider.requiresNetwork,
    available: provider.enabled,
    attribution: provider.attribution,
    tileUrlTemplate: provider.tileUrlTemplate,
    capabilities: structuredClone(provider.capabilities),
    anchor: normalizedAnchor,
    tileScheme: provider.kind === "offline-procedural" ? "procedural" : "xyz-slippy"
  };
}

export function describeMapProvider(provider) {
  const errors = validateMapProvider(provider);
  if (errors.length) return `Map provider unavailable: ${errors[0]}`;
  const network = provider.requiresNetwork ? "network" : "offline";
  return `Map provider ${provider.providerId} (${provider.kind}, ${network}): geometry ${provider.capabilities.geometryFormats.join("/")}, textures ${provider.capabilities.textureFormats.join("/")}, zoom ${provider.capabilities.minZoom}-${provider.capabilities.maxZoom}.`;
}
