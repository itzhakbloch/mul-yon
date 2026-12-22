# NET Architecture (Foundation)

Status: draft foundation on `feat/net-foundation` (2026-12-22). This is a local, generic networking/proximity-interest base only. It is **not** wired into `app.js`, `server.js`, the UI, or any 3D scene.

## 1. Public vs. private boundary

**Belongs in this public repo (`mul-yon`):**
- Generic transport adapter around standard browser `WebSocket` (`public/src/net/ws-client.js`).
- Versioned wire-envelope validation/encoding with size/rate/type guards (`public/src/net/protocol.js`).
- Pure AOI/spatial-interest math usable for multiplayer filtering and future proximity LOD streaming (`public/src/net/spatial-aoi.js`).
- Snapshot interpolation buffer for remote entity smoothing (`public/src/net/snapshot-buffer.js`).
- Transport-agnostic room/relay core (membership caps, validation, AOI fan-out callbacks) (`public/src/net/room-core.js`).
- Disabled-by-default config (`public/src/net/net-config.js`, `enabled: false`, no hardcoded external URL).
- Local dev/test relay bound to `127.0.0.1` only (`tools/net-dev/relay-server.mjs`).
- Deterministic Node tests using injectable clocks/transports.

**Stays strictly outside this repo (private `secrets` / backend):**
- Real authentication, identity, session tokens, signing keys, OAuth/JWT secrets.
- Ownership, inventory/ledger authority, purchases, anti-cheat decisions, moderation enforcement.
- Authoritative game rules that affect economy/progression/combat outcomes.
- Priority/ranking algorithms, matchmaking secrets, abuse scoring, production rate-limit policy.
- Production persistence, backups, migrations, admin tooling, observability secrets.
- Any deployment config containing real endpoints/credentials.

## 2. Library decision matrix (standard choices)

| Option | Role | Trade-offs | Recommendation |
| --- | --- | --- | --- |
| Native browser `WebSocket` + Node `ws` | Client transport + lean authoritative relay/server | Standard, tiny, low latency, easy to test; you own room/state protocol. No built-in rooms/reconnect/state sync. | **Recommended starting point.** Use now for foundation and local contract tests. |
| `Colyseus` | Structured room/state-sync framework | Adds rooms, schema sync, reconnection patterns; heavier dependency and opinionated model. | Consider later only if room/state-sync boilerplate outweighs framework cost. |
| `WebRTC` (data channels / media) | P2P state/voice or low-latency channels | NAT traversal needs STUN/TURN; TURN adds ops/cost; harder authoritative model. | Future option for voice/P2P experiments, not the authority path. |
| `node:sqlite` / SQLite (private backend) | Authoritative persistence | Simple, local, transactional, good for early server state/audits. Single-writer limits. | Good private-backend default for MVP authoritative state. |
| Document DB (MongoDB etc., private backend) | Flexible document persistence | Easy schema evolution; weaker transactional discipline unless designed carefully. | Use only for data that is truly document-shaped; keep ledger/ownership transactional. |

No heavy framework is installed by this foundation. `ws` is used only as a devDependency for local relay/testing when available.

## 3. Wire envelope & security invariants

Envelope (JSON): `{ v, type, seq, ts, room, payload }`.
- `v`: integer protocol version (`1`).
- `type`: allowlisted (`hello`, `welcome`, `join`, `leave`, `state`, `snapshot`, `ping`, `pong`, `error`).
- `seq`: non-negative safe integer, monotonic per sender where applicable.
- `ts`: finite epoch ms.
- `room`: optional bounded room id (`[A-Za-z0-9:_-]`, max 48).
- `payload`: plain object only; unknown top-level fields rejected.

Security invariants:
- Reject malformed JSON, oversized payloads (byte cap), non-plain objects/arrays where object expected.
- Prototype-pollution guard: reject `__proto__`, `constructor`, `prototype` keys at every object level.
- Reject `NaN`/`Infinity`/non-finite numbers, overlong strings, deep nesting, unknown type/version.
- Server/relay enforces origin allowlist option, per-client token-bucket rate limit, room caps, and idle/stale cleanup.
- Never trust client-declared ownership, inventory, currency, admin flags, or authoritative position.
- Coordinates/state accepted by relay are treated as untrusted input and only faned out after validation/AOI filtering; authoritative simulation belongs in private backend.
- No secrets/tokens/credentials are stored in this repo.

## 4. Shared proximity / streaming roadmap

`spatial-aoi.js` is a pure spatial-interest tracker (2D/XZ grid + hysteresis + priority tiers):
- `near`: full-rate multiplayer replication / high-detail actors.
- `mid`: reduced-rate updates / medium LOD.
- `far`: low-rate presence or billboard/impostor only.
- `unload`: outside interest set; candidate for eviction.

Hysteresis uses separate enter/exit radii so entities do not flap at boundaries. The same enter/exit deltas can drive:
1. Multiplayer entity interest filtering (server/relay fan-out).
2. Future proximity model/LOD loading & eviction (client-side asset streaming), without network coupling.

## 5. Safe future integration guide (disabled by default)

1. Keep `NET_CONFIG.enabled === false` and `url === ""` by default.
2. Add a small app-side adapter (new file) that reads config and passes browser `WebSocket` into `createWsClient`; do not import net code from render loops directly.
3. Wire only opt-in UI/debug toggles (feature flag / query param) after human review; no auto-connect on import.
4. Use `room-core`/protocol on a private authoritative server; keep auth/ownership/ledger there.
5. Feed validated remote snapshots into `SnapshotBuffer` and sample with a caller-provided out object inside the render/update loop (zero per-frame allocations).
6. Use `SpatialAoi` observer updates to subscribe/unsubscribe remote entities and later to load/evict local models by tier.
7. Never couple `public/src/net/*` to DOM/WebGL/storage; keep it pure/adapter-only.

## Local relay

`tools/net-dev/relay-server.mjs` is a **local development/contract-test relay only**. It binds `127.0.0.1`, uses `ws` when installed, validates protocol envelopes, rate-limits clients, and AOI-filters fan-out. It is not production infrastructure.
