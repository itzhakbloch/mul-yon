// public/src/net/index.js
// Public entry point for the generic net foundation (no side effects).

export { NET_CONFIG, NET_LIMITS } from "./net-config.js";
export {
  PROTOCOL_VERSION,
  MSG,
  ERR,
  isPlainObject,
  validateEnvelope,
  encodeEnvelope,
  decodeEnvelope,
  createTokenBucket,
  makeErrorPayload,
} from "./protocol.js";
export { WS_STATE, createWsClient } from "./ws-client.js";
export { createSpatialAoi } from "./spatial-aoi.js";
export { createSnapshotBuffer } from "./snapshot-buffer.js";
export { createRoomCore } from "./room-core.js";
export { createWorldSync } from "./world-sync.js";
