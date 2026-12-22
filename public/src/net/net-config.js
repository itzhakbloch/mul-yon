// public/src/net/net-config.js
// Disabled-by-default networking configuration. No external URLs, no secrets.

/** @typedef {object} NetConfig
 * @property {boolean} enabled Feature flag; false means no auto-connect and no network side effects.
 * @property {string} url WebSocket URL (empty by default). Set only by explicit opt-in wiring.
 * @property {number} protocolVersion Wire protocol version.
 * @property {number} maxPayloadBytes Max inbound/outbound JSON payload bytes.
 * @property {number} maxDepth Max object nesting depth for payload validation.
 * @property {number} maxStringLength Max string length for validated fields.
 * @property {number} maxRoomIdLength Max room id length.
 * @property {number} heartbeatMs Ping interval while connected.
 * @property {number} staleMs Stale connection timeout after missing pong/traffic.
 * @property {number} reconnectBaseMs Initial reconnect delay.
 * @property {number} reconnectMaxMs Max reconnect delay.
 * @property {number} reconnectJitter Fractional jitter [0..1] applied to reconnect delay.
 * @property {number} maxQueueSize Max queued outbound envelopes while offline/connecting.
 * @property {"drop-oldest"|"reject"} queueOverflow Queue overflow policy.
 * @property {number} aoiCellSize Spatial hash cell size (world units, XZ).
 * @property {number} aoiRadius Default AOI enter radius.
 * @property {number} aoiHysteresis Extra exit distance beyond radius to prevent flapping.
 * @property {number} maxEntitiesPerTick Max near-tier entities returned per observer update.
 * @property {number} snapshotCapacity Max snapshots stored per entity.
 * @property {number} interpolationDelayMs Render delay for interpolation.
 * @property {number} maxExtrapolationMs Max extrapolation when future sample is missing.
 * @property {number} teleportDistance Snap distance threshold.
 * @property {number} roomMaxClients Default max clients per room.
 * @property {number} rateLimitCapacity Token-bucket capacity per client.
 * @property {number} rateLimitRefillPerSec Token-bucket refill rate per second.
 * @property {number} sendHz Max outbound local-state send rate (Hz).
 * @property {number} keyframeMs Forced keyframe interval for outbound state (ms).
 * @property {number} posEpsilon Position deadband (world units) to suppress idle sends.
 * @property {number} yawEpsilon Yaw deadband (radians) to suppress idle sends.
 * @property {number} renderDelayMs Remote interpolation render delay (ms).
 * @property {number} entityStaleMs Silence timeout before evicting a remote ghost (ms).
 * @property {number} maxClockSamples Max RTT/offset samples retained for clock smoothing.
 * @property {number} maxClockSlewMs Max clock-offset correction per accepted sample (ms).
 */

/** @type {Readonly<NetConfig>} */
export const NET_CONFIG = Object.freeze({
  enabled: false,
  url: "",
  protocolVersion: 1,
  maxPayloadBytes: 16 * 1024,
  maxDepth: 8,
  maxStringLength: 256,
  maxRoomIdLength: 48,
  heartbeatMs: 5000,
  staleMs: 15000,
  reconnectBaseMs: 500,
  reconnectMaxMs: 10000,
  reconnectJitter: 0.2,
  maxQueueSize: 64,
  queueOverflow: "drop-oldest",
  aoiCellSize: 16,
  aoiRadius: 64,
  aoiHysteresis: 8,
  maxEntitiesPerTick: 64,
  snapshotCapacity: 32,
  interpolationDelayMs: 100,
  maxExtrapolationMs: 250,
  teleportDistance: 12,
  roomMaxClients: 32,
  rateLimitCapacity: 30,
  rateLimitRefillPerSec: 15,
  sendHz: 15,
  keyframeMs: 1000,
  posEpsilon: 0.02,
  yawEpsilon: 0.01,
  renderDelayMs: 100,
  entityStaleMs: 4000,
  maxClockSamples: 9,
  maxClockSlewMs: 50,
});

export const NET_LIMITS = Object.freeze({
  maxPayloadBytes: NET_CONFIG.maxPayloadBytes,
  maxDepth: NET_CONFIG.maxDepth,
  maxStringLength: NET_CONFIG.maxStringLength,
  maxRoomIdLength: NET_CONFIG.maxRoomIdLength,
});
