# NET Architecture (Foundation)

Status: draft foundation on `feat/net-foundation` / Phase 2 sync layer on `feat/net-sync-layer` (2026-12-22). Local, generic networking/proximity-interest base only. **Not** wired into `app.js`, `server.js`, UI, or any 3D scene.

## 1. Public vs. private boundary

**Public repo (`mul-yon`):** generic browser WS adapter (`ws-client.js`), versioned wire validation/encoding (`protocol.js`), pure AOI/spatial-interest math (`spatial-aoi.js`), snapshot interpolation buffer (`snapshot-buffer.js`), transport-agnostic room/relay core (`room-core.js`), client sync orchestrator (`world-sync.js`), disabled-by-default config (`net-config.js`, `enabled: false`), local dev relay (`tools/net-dev/relay-server.mjs`), smoke/load harness (`tools/net-dev/smoke-load.mjs`), deterministic tests.

**Private only (`secrets`/backend):** auth/identity/tokens/keys, ownership/inventory/ledger authority, purchases, anti-cheat/moderation enforcement, authoritative game/economy rules, matchmaking/abuse/ranking secrets, production persistence/admin/observability, real deployment endpoints/credentials. Never trust client-declared ownership, inventory, currency, admin flags, or authoritative position.

> **Direction note:** Single clients are never trusted. Future quorum-verified micro-compute and low-power server backup over deterministic steps are documented in `docs/PLATFORM_DIRECTION.md` ?3 (design guardrail only, not built yet).

## 2. Library decision matrix (standard choices)

| Option | Role | Recommendation |
| --- | --- | --- |
| Native browser `WebSocket` + Node `ws` | Client transport + lean local relay | **Current choice.** Standard, small, testable. |
| `Colyseus` | Room/state-sync framework | Consider later if boilerplate outweighs cost. |
| `WebRTC` | P2P state/voice | Future option, not authority path. |
| `node:sqlite` / SQLite (private backend) | Authoritative persistence | Good private MVP default. |
| Document DB (private backend) | Flexible docs | Use only for truly document-shaped data. |

No heavy runtime framework installed. `ws@8.18.0` is a devDependency only (local relay/tests; not browser-bundled); see `THIRD_PARTY_LICENSES.md`.

## 3. Wire envelope & security invariants

Envelope (JSON): `{ v, type, seq, ts, room, payload }`.
- `v=1`; `type` allowlisted (`hello,welcome,join,leave,state,snapshot,ping,pong,error`).
- `seq` non-negative safe integer monotonic per sender; `ts` finite epoch ms.
- `room` optional bounded id (`[A-Za-z0-9:_-]`, max 48). `payload` plain object only; unknown top-level fields rejected.

Invariants: reject malformed JSON, oversized payloads (UTF-8 byte cap, measured via `Buffer.byteLength`/`TextEncoder`), non-plain objects where object expected, prototype-pollution keys (`__proto__`, `constructor`, `prototype`) at every level, `NaN`/`Infinity`/`-0`, overlong strings, deep nesting, unknown type/version. Relay enforces origin allowlist (URL-normalized scheme/host), per-client token-bucket rate limit, room caps, idle/stale cleanup, max payload, and outbound `bufferedAmount` backpressure guard. Coordinates/state are untrusted fan-out inputs only.

## 4. AOI / spatial interest (`spatial-aoi.js`)

Pure 2D/XZ grid + hysteresis + priority tiers (`near/mid/far/unload`). Separate enter/exit radii prevent boundary flapping. `queryRadius` reuses caller-provided out arrays; observer updates reuse internal scratch (not re-entrant). Entity removal clears cell membership and observer-known state. Used for relay fan-out now; same deltas can drive future proximity LOD/asset streaming.

Room relay AOI exit: when a positioned update leaves another client's AOI radius, `room-core` sends a symmetric `leave` notification (`payload.reason: "aoi"`, `payload.id`) to both sides so clients remove ghosts immediately instead of waiting for `entityStaleMs`. Actual room leave/disconnect also emits a `leave` notification (`reason: "leave"`) to remaining members.

## 5. Snapshot interpolation (`snapshot-buffer.js`)

Fixed-capacity per-entity buffer. `sample(id, renderTs, out)` mutates caller-provided `out` (zero per-frame allocations). Rejects stale/out-of-order/`-0` seq/ts. Handles teleport snap, bounded extrapolation, and shortest-angle yaw lerp across PI boundary.

## 6. World sync (`world-sync.js`)

`createWorldSync(options)` composes config + protocol + snapshot buffer (and can wrap/inject a ws-client transport). Disabled by default (`enabled:false`) and no-ops safely.

- **Clock offset / RTT:** ingests `pong` (`tClientSent`, server `ts`, `tClientRecv`), computes midpoint offset `(tServer - (tClientSent + rtt/2))`, rejects negative/huge RTT outliers, keeps bounded sample window (median), and slews offset by `maxClockSlewMs` per accepted sample to avoid jumps.
- **Outbound throttling:** `setLocalState()` + `tick(nowMs)` enforces `sendHz` cap, pos/yaw deadband (`posEpsilon`, `yawEpsilon`, shortest-angle wrap) to suppress idle flooding, and forces periodic keyframes (`keyframeMs`) for catch-up.
- **Remote lifecycle:** per-entity snapshot ingest fires `onEntityEnter`; `onEntityExit` on explicit leave, stale silence (`entityStaleMs`), reset/dispose/room switch. Buffers/maps cleaned on exit.
- **Sampling:** `sampleRemoteEntities(nowMs, visitFn, out)` reuses a preallocated/caller `out` object; zero per-frame allocations.
- **Reconnect/room-switch safety:** epoch/reset clears stale remotes, resets deadband/keyframe state so first post-reset local state transmits immediately.
- **Stats:** `getStats()` exposes `enabled,state,rttMs,clockOffsetMs,remoteCount,sentStates,skippedIdleStates,keyframesSent,receivedSnapshots,evictedStale,resets,epoch,room`.

## 7. Local dev relay (`tools/net-dev/relay-server.mjs`)

Local contract-test relay only (`127.0.0.1`, ephemeral port supported). Uses `ws` devDependency. Validates envelopes, rate-limits, AOI-filters fan-out, normalizes/checks Origin allowlist, enforces max payload, guards slow consumers via `bufferedAmount`, and closes cleanly/idempotently with active clients.

## 8. Smoke/load harness (`tools/net-dev/smoke-load.mjs`)

CLI/helper: `node tools/net-dev/smoke-load.mjs --clients 8 --duration-ms 1000`. Spawns local ws clients on loopback relay, measures sent vs delivered vs naive `N*(N-1)` fan-out (AOI reduction %), latency p50/p95, errors/rate-limits, RSS delta, and clean shutdown (no lingering sockets).

## 9. Phase 1 fixes (this pass)

- `ws-client.js`: clear pending reconnect timer in `openSocket()` to prevent manual-connect/reconnect-timer double-socket race.
- `snapshot-buffer.js`: reject `-0` for `ts`/`seq`.
- `spatial-aoi.js`: remove no-op `updated` delta when `maxNear` demotes a promoted mid/far entity.
- `relay-server.mjs`: add `bufferedAmount` backpressure guard and idempotent close.

## 10. Safe future integration

Keep `NET_CONFIG.enabled === false` / `url === ""` by default. Add opt-in app adapter outside render loops; no auto-connect on import. Feed validated snapshots into `createWorldSync`/`SnapshotBuffer`; sample with reusable out objects. Keep auth/ownership/ledger/authority on private backend. No secrets/PII in repo.