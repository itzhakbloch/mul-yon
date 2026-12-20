import assert from "node:assert/strict";
import {
  DEFAULT_GEO_ANCHOR,
  EARTH_RADIUS_METERS,
  MAP_GEOMETRY_FORMATS,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
  MAP_PROVIDER_KINDS,
  MAP_PROVIDER_VERSION,
  MAP_TEXTURE_FORMATS,
  MAX_LATITUDE,
  createMapProviderAdapter,
  createOfflineMapProvider,
  describeMapProvider,
  geoPointFromLocalMeters,
  localMetersFromAnchor,
  localMetersToWorldXZ,
  lonLatToTile,
  normalizeGeoAnchor,
  parseTileKey,
  resolveMapProvider,
  tileKey,
  tileToBounds,
  validateGeoAnchor,
  validateMapProvider,
  worldXZToLocalMeters
} from "../public/src/map-provider.js";

const clone = value => structuredClone(value);

assert.equal(MAP_PROVIDER_VERSION, 1);
assert.equal(MAP_MIN_ZOOM, 0);
assert.equal(MAP_MAX_ZOOM, 22);
assert.ok(MAP_PROVIDER_KINDS.includes("offline-procedural"));
assert.ok(MAP_PROVIDER_KINDS.includes("local-tile-cache"));
assert.ok(MAP_GEOMETRY_FORMATS.includes("procedural"));
assert.ok(MAP_TEXTURE_FORMATS.includes("none"));

// ---- Geo anchors ----
assert.deepEqual(validateGeoAnchor(DEFAULT_GEO_ANCHOR), []);
assert.deepEqual(normalizeGeoAnchor({ latitude: 40, longitude: -73 }), {
  latitude: 40,
  longitude: -73,
  altitudeMeters: 0,
  headingDegrees: 0
});
assert.equal(normalizeGeoAnchor({ latitude: 40, longitude: -73, headingDegrees: 360 }).headingDegrees, 0);
assert.equal(normalizeGeoAnchor({ latitude: 90, longitude: 0 }), null);
assert.ok(validateGeoAnchor({ latitude: 0, longitude: 181 }).some(error => /longitude/.test(error)));
assert.ok(validateGeoAnchor({ latitude: 0, longitude: 0, altitudeMeters: 20000 }).some(error => /altitude/.test(error)));
assert.ok(validateGeoAnchor({ latitude: 0, longitude: 0, headingDegrees: -1 }).some(error => /heading/.test(error)));
assert.ok(validateGeoAnchor({ latitude: 0, longitude: 0, extra: true }).some(error => /unknown field/.test(error)));

// ---- Local tangent-plane meters ----
const origin = localMetersFromAnchor(DEFAULT_GEO_ANCHOR, {
  latitude: DEFAULT_GEO_ANCHOR.latitude,
  longitude: DEFAULT_GEO_ANCHOR.longitude
});
assert.equal(origin.x, 0);
assert.equal(origin.y, 0);
assert.equal(origin.z, 0);

const north = localMetersFromAnchor(DEFAULT_GEO_ANCHOR, {
  latitude: DEFAULT_GEO_ANCHOR.latitude + 0.001,
  longitude: DEFAULT_GEO_ANCHOR.longitude
});
assert.ok(north.z > 111 && north.z < 112);
assert.equal(north.x, 0);

const east = localMetersFromAnchor(DEFAULT_GEO_ANCHOR, {
  latitude: DEFAULT_GEO_ANCHOR.latitude,
  longitude: DEFAULT_GEO_ANCHOR.longitude + 0.001
});
assert.ok(east.x > 80 && east.x < 90);
assert.equal(east.z, 0);

const raised = localMetersFromAnchor(DEFAULT_GEO_ANCHOR, {
  latitude: DEFAULT_GEO_ANCHOR.latitude,
  longitude: DEFAULT_GEO_ANCHOR.longitude,
  altitudeMeters: 12
});
assert.equal(raised.y, 12);

const point = { latitude: 40.679, longitude: -73.943, altitudeMeters: 4 };
const offset = localMetersFromAnchor(DEFAULT_GEO_ANCHOR, point);
const roundTrip = geoPointFromLocalMeters(DEFAULT_GEO_ANCHOR, offset);
assert.ok(Math.abs(roundTrip.latitude - point.latitude) < 1e-9);
assert.ok(Math.abs(roundTrip.longitude - point.longitude) < 1e-9);
assert.equal(roundTrip.altitudeMeters, 4);
assert.throws(() => localMetersFromAnchor(null, point), /Invalid geo anchor/);
assert.throws(() => localMetersFromAnchor(DEFAULT_GEO_ANCHOR, { latitude: 100, longitude: 0 }), /latitude/);
assert.throws(() => geoPointFromLocalMeters(DEFAULT_GEO_ANCHOR, { x: 0, y: 0, z: 10_000_000 }), /outside/);
assert.ok(EARTH_RADIUS_METERS > 6_000_000);

// ---- Tangent-plane meters to Mul-Yon world XZ (north is -Z) ----
assert.deepEqual(localMetersToWorldXZ({ eastMeters: 25, northMeters: 40 }), { x: 25, z: -40 });
assert.deepEqual(localMetersToWorldXZ({ eastMeters: -12.5, northMeters: -8 }), { x: -12.5, z: 8 });
assert.deepEqual(worldXZToLocalMeters({ x: 25, z: -40 }), { eastMeters: 25, northMeters: 40 });
assert.deepEqual(worldXZToLocalMeters({ x: -12.5, z: 8 }), { eastMeters: -12.5, northMeters: -8 });

const originXZ = localMetersToWorldXZ({ eastMeters: 0, northMeters: 0 });
assert.equal(Object.is(originXZ.x, 0), true, "east zero must not serialize as -0");
assert.equal(Object.is(originXZ.z, 0), true, "north zero must not serialize as -0");
const originMeters = worldXZToLocalMeters({ x: 0, z: 0 });
assert.equal(Object.is(originMeters.eastMeters, 0), true);
assert.equal(Object.is(originMeters.northMeters, 0), true);

for (const [eastMeters, northMeters] of [[0, 1], [1, 0], [-3.25, 7.5], [1200, -950], [-0.5, -0.5]]) {
  const world = localMetersToWorldXZ({ eastMeters, northMeters });
  assert.deepEqual(worldXZToLocalMeters(world), { eastMeters, northMeters });
}

// The seam: the anchor math reports +z as north, while world space puts north on -Z.
assert.ok(north.z > 0, "anchor math must report north as positive z");
assert.ok(localMetersToWorldXZ({ eastMeters: north.x, northMeters: north.z }).z < 0, "north of the anchor must be negative Z");
assert.ok(localMetersToWorldXZ({ eastMeters: east.x, northMeters: east.z }).x > 0, "east of the anchor must be positive X");
assert.equal(localMetersToWorldXZ({ eastMeters: east.x, northMeters: east.z }).z, 0);

assert.throws(() => localMetersToWorldXZ(null), /Invalid local meters/);
assert.throws(() => localMetersToWorldXZ({}), /eastMeters/);
assert.throws(() => localMetersToWorldXZ({ eastMeters: Number.NaN, northMeters: 0 }), /eastMeters/);
assert.throws(() => localMetersToWorldXZ({ eastMeters: "1", northMeters: 0 }), /eastMeters/);
assert.throws(() => localMetersToWorldXZ({ eastMeters: 0, northMeters: Number.POSITIVE_INFINITY }), /northMeters/);
assert.throws(() => worldXZToLocalMeters(null), /Invalid world position/);
assert.throws(() => worldXZToLocalMeters({ x: 0 }), /world z/);
assert.throws(() => worldXZToLocalMeters({ x: Number.NEGATIVE_INFINITY, z: 0 }), /world x/);
assert.throws(() => worldXZToLocalMeters({ x: 0, z: "0" }), /world z/);

// ---- Slippy XYZ tiles ----
assert.deepEqual(lonLatToTile(0, 0, 0), { x: 0, y: 0, z: 0 });
const rootBounds = tileToBounds({ x: 0, y: 0, z: 0 });
assert.equal(rootBounds.west, -180);
assert.equal(rootBounds.east, 180);
assert.ok(Math.abs(rootBounds.north - MAX_LATITUDE) < 1e-6);
assert.ok(Math.abs(rootBounds.south + MAX_LATITUDE) < 1e-6);

assert.deepEqual(lonLatToTile(0, 0, 1), { x: 1, y: 1, z: 1 });
assert.deepEqual(lonLatToTile(0, -180, 1), { x: 0, y: 1, z: 1 });
for (const [latitude, longitude, zoom] of [[40.6782, -73.9442, 10], [-33.86, 151.2, 14], [0, 0, 5]]) {
  const tile = lonLatToTile(latitude, longitude, zoom);
  const bounds = tileToBounds(tile);
  assert.ok(latitude >= bounds.south && latitude <= bounds.north);
  assert.ok(longitude >= bounds.west && longitude <= bounds.east);
}
assert.throws(() => lonLatToTile(90, 0, 1), /latitude/);
assert.throws(() => lonLatToTile(0, 181, 1), /longitude/);
assert.throws(() => lonLatToTile(0, 0, 23), /zoom/);
assert.throws(() => tileToBounds({ x: 2, y: 0, z: 1 }), /coordinates/);

const key = tileKey({ x: 301, y: 385, z: 10 });
assert.equal(key, "10/301/385");
assert.deepEqual(parseTileKey(key), { x: 301, y: 385, z: 10 });
assert.equal(parseTileKey("23/0/0"), null);
assert.equal(parseTileKey("1/2/0"), null);
assert.equal(parseTileKey("not-a-tile"), null);
assert.equal(parseTileKey(null), null);

// ---- Provider contract ----
const offline = createOfflineMapProvider();
assert.deepEqual(validateMapProvider(offline), []);
assert.equal(offline.requiresNetwork, false);
assert.equal(offline.tileUrlTemplate, null);

const osm = {
  version: 1,
  providerId: "openstreetmap",
  kind: "openstreetmap",
  label: "OpenStreetMap",
  requiresNetwork: true,
  enabled: true,
  attribution: "© OpenStreetMap contributors",
  tileUrlTemplate: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  capabilities: {
    geometryFormats: ["geojson"],
    textureFormats: ["png"],
    supportsPhotorealistic: false,
    supportsTerrain: false,
    minZoom: 0,
    maxZoom: 19
  }
};
assert.deepEqual(validateMapProvider(osm), []);

const localCache = {
  ...clone(osm),
  providerId: "local-cache",
  kind: "local-tile-cache",
  label: "Local tile cache",
  requiresNetwork: false,
  attribution: "Local cached tiles",
  tileUrlTemplate: "tiles/{z}/{x}/{y}.glb",
  capabilities: {
    geometryFormats: ["glb"],
    textureFormats: ["ktx2"],
    supportsPhotorealistic: true,
    supportsTerrain: true,
    minZoom: 0,
    maxZoom: 18
  }
};
assert.deepEqual(validateMapProvider(localCache), []);

const unknownProviderField = clone(osm);
unknownProviderField.extra = true;
assert.ok(validateMapProvider(unknownProviderField).some(error => /unknown field/.test(error)));

const badVersion = clone(osm);
badVersion.version = 2;
assert.ok(validateMapProvider(badVersion).some(error => /version/.test(error)));

const badId = clone(osm);
badId.providerId = "Bad Provider";
assert.ok(validateMapProvider(badId).some(error => /providerId/.test(error)));

const badKind = clone(osm);
badKind.kind = "teleport";
assert.ok(validateMapProvider(badKind).some(error => /kind/.test(error)));

const badNetworkFlag = clone(osm);
badNetworkFlag.requiresNetwork = false;
assert.ok(validateMapProvider(badNetworkFlag).some(error => /requiresNetwork/.test(error)));

const badCapabilities = clone(osm);
badCapabilities.capabilities.geometryFormats = [];
assert.ok(validateMapProvider(badCapabilities).some(error => /geometryFormats/.test(error)));

const badTexture = clone(osm);
badTexture.capabilities.textureFormats = ["bmp"];
assert.ok(validateMapProvider(badTexture).some(error => /unsupported value/.test(error)));

const badZoom = clone(osm);
badZoom.capabilities.minZoom = 10;
badZoom.capabilities.maxZoom = 5;
assert.ok(validateMapProvider(badZoom).some(error => /maxZoom/.test(error)));

for (const [template, expected] of [
  ["https://tiles.example.com/{x}/{y}.png", /placeholders/],
  ["/tiles/{z}/{x}/{y}.png", /relative/],
  ["tiles/../{z}/{x}/{y}.png", /traverse/],
  ["http://tiles.example.com/{z}/{x}/{y}.png", /https/],
  ["https://user:pass@tiles.example.com/{z}/{x}/{y}.png", /credentials/],
  ["https://tiles.example.com/{z}/{x}/{y}.png?api_key=secret", /secrets/]
]) {
  const badUrl = clone(osm);
  badUrl.tileUrlTemplate = template;
  assert.ok(validateMapProvider(badUrl).some(error => expected.test(error)), `template ${template} must fail`);
}

const offlineWithUrl = clone(offline);
offlineWithUrl.tileUrlTemplate = "tiles/{z}/{x}/{y}.png";
assert.ok(validateMapProvider(offlineWithUrl).some(error => /offline/.test(error)));

// ---- Resolution always keeps the offline default available ----
assert.equal(resolveMapProvider([], null).providerId, "offline-procedural");
assert.equal(resolveMapProvider([osm], "openstreetmap").providerId, "openstreetmap");
assert.equal(resolveMapProvider([{ ...clone(osm), enabled: false }], "openstreetmap").providerId, "offline-procedural");
assert.equal(resolveMapProvider([osm], "missing").providerId, "offline-procedural");
assert.equal(resolveMapProvider([{ ...clone(osm), version: 9 }], "openstreetmap").providerId, "offline-procedural");
const customOffline = { ...clone(offline), providerId: "offline-custom", label: "Custom offline" };
assert.equal(resolveMapProvider([customOffline], "openstreetmap").providerId, "offline-custom");

// ---- Adapter descriptor ----
const anchor = { latitude: 40.6782, longitude: -73.9442 };
const adapter = createMapProviderAdapter(osm, { anchor });
assert.equal(adapter.providerId, "openstreetmap");
assert.equal(adapter.kind, "openstreetmap");
assert.equal(adapter.offline, false);
assert.equal(adapter.requiresNetwork, true);
assert.equal(adapter.available, true);
assert.equal(adapter.tileScheme, "xyz-slippy");
assert.deepEqual(adapter.anchor, { latitude: 40.6782, longitude: -73.9442, altitudeMeters: 0, headingDegrees: 0 });
assert.equal(adapter.capabilities.maxZoom, 19);
const offlineAdapter = createMapProviderAdapter(offline);
assert.equal(offlineAdapter.offline, true);
assert.equal(offlineAdapter.tileScheme, "procedural");
assert.throws(() => createMapProviderAdapter({}), /Invalid map provider/);
assert.throws(() => createMapProviderAdapter(osm, { anchor: { latitude: 90, longitude: 0 } }), /Invalid map provider anchor/);

// Adapter construction is detached from its inputs.
const osmSnapshot = clone(osm);
const adapterAgain = createMapProviderAdapter(osm, { anchor });
adapterAgain.provider.capabilities.maxZoom = 1;
adapterAgain.anchor.latitude = 0;
assert.deepEqual(osm, osmSnapshot);

// ---- Descriptions ----
assert.ok(describeMapProvider(osm).includes("openstreetmap"));
assert.ok(describeMapProvider(osm).includes("zoom 0-19"));
assert.ok(describeMapProvider({}).includes("unavailable"));

console.log("Map provider tests OK: anchors, local meters, world XZ (-Z north), XYZ tiles, provider validation, offline fallback, and detached adapters.");
