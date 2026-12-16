# ARCHITECTURE.md — Mul-Yon Repository Map & Current State

## 1. Repository File Map

| Path | Layer | Role |
| --- | --- | --- |
| `server.js` | Server | Node.js built-in HTTP static server (`public/`), `/health`, and MCP `streamable_http` endpoint (`PORT` env or `3456`). |
| `public/index.html` | UI Shell | Semantic HTML shell, HUD (`topbar`, `bottombar`), newspaper dialog, companion panel, proposal form/preview, `#companion-announcer`. |
| `public/styles.css` | UI Styles | Responsive layout, HUD, companion panel, text-size scaling (`--companion-text-scale`), and `[data-reduced-motion]` rules. |
| `public/src/app.js` | Orchestrator | Lean browser orchestrator: state initialization, world/companion data loading, `requestAnimationFrame` loop, input/movement/collisions, portals/interiors, newspaper modal, and wiring between `world-renderer.js`, `patrol.js`, and `companion-ui.js`. |
| `public/src/world-renderer.js` | WebGL Renderer | WebGL 1 shaders, procedural brick texture, 3D mesh builders, buffers, camera/view matrices, day/night sky & lighting, stars/smoke/patrol/facade rendering, label projection, and resource disposal (`createWorldRenderer`). |
| `public/src/companion-ui.js` | Companion UI | Companion panel DOM rendering, roving roster, chat transcript windowing, progressive caption reveal, memory edit/delete/export/import modal, accessibility controls, proposal preview/confirm/cancel/audit, `localStorage` & `StorageEvent` sync (`createCompanionUI`). |
| `public/src/patrol.js` | Pure Logic | Sidewalk patrol state machine, 2D doorway/prop/citizen/car/player avoidance, bench resting slots, `clockHourFromPhase`, `isHourInWindow`. |
| `public/src/companion.js` | Pure Logic | Persona schema validation, offline scripted adapter, `mulyon.companion.store.v1` store, memory edit/delete/export/import, transcript windowing. |
| `public/src/companion-context.js` | Pure Logic | Plain world/interior/portal/clock snapshot → normalized `place`, `interior`, `nearby`, `landmarks`, `gateway`, `time` context. |
| `public/src/companion-accessibility.js` | Pure Logic | Versioned accessibility prefs (`reducedMotion`, `textSize`, `captionSpeed`), storage parsing, progressive caption-reveal timing. |
| `public/src/companion-proposals.js` | Pure Logic | Permissioned `inventory`/`purchase`/`schedule` proposals, preview builder, `canonicalLedger` verification, `mulyon.companion.ledger.v1` ledger, audit notes. |
| `public/src/media-rights.js` | Pure Logic | Version 1 media rights manifest validation and default-deny `evaluateMediaRights` (consent, opt-in, locale/kind scope, revocation). |
| `public/src/media-tracks.js` | Pure Logic | Version 1 cue-point track validation (ordered non-overlapping cues, 500 cues / 512 KB / 6h bounds, cultural tags, `original`/`regional` rules). |
| `public/src/media-adaptation-policy.js` | Pure Logic | Per-cue `adaptationPolicy` separating `adaptableReferences` (with required 8–240 char rationale) from `protectedStoryFacts` and `protectedNames`. |
| `public/src/media-locale.js` | Pure Logic | Rights-gated locale/region track resolution (`resolveMediaTrack`, `validateRegionalTrackAdaptation`) with `"Not adapted for your region"` original fallback. |
| `public/src/media-timeline.js` | Pure Logic | Deterministic cue-timeline player state (`createMediaTimeline`, play/pause/seek/rate, boundary-safe `switchMediaTimelineTrack`). |
| `public/src/media-captions.js` | Pure Logic | RTL/BiDi-safe subtitle/caption rendering adapter: RTL locale/script detection, reading-speed limits, speaker labels, transcript export, and original-text fallback when a regional cue or font is unavailable. |
| `public/src/media-speech.js` | Pure Logic | Opt-in local speech preview for dubbing cues: explicit consent only (default deny), per-cue voice metadata restricted to a known-voice allowlist (no voice cloning), and graceful subtitle fallback when consent or voice is unavailable. |
| `public/src/media-session.js` | Pure Logic | Playback/caption/speech session orchestrator: locale resolution, cue timeline, RTL caption plan, opt-in speech preview, pure play/pause/seek/advance/rate/consent/variant/locale controls, and per-cue presentation snapshots. |
| `public/worlds/mulyon.json` | World Data | Fictional Brooklyn / Atlantic Avenue (Oct 1984): 8 buildings, 8 walk-in interiors, 4 patrolling NPCs, 2 benches, dog Benny, newspaper, portal to Greenpoint. |
| `public/worlds/greenpoint-1984.json` | World Data | Secondary Greenpoint (Oct 1984) neighborhood: 8 buildings, 1 brownstone interior, 1 patrolling NPC, bench, return portal to Atlantic Avenue. |
| `public/companions/personas.json` | Companion Data | Schema v1 starter catalog with 3 original personas (`miri`, `toby`, `odette`), orientation templates, and `timeSmallTalk`. |
| `public/media/rights/brooklyn-corner-rights.json` | Media Data | Approved creator-opt-in demo rights manifest (`en-US`, `he-IL`, `es-MX`; `subtitle`, `dubbing`, `cultural-reference`). |
| `public/media/rights/theater-corner-rights.json` | Media Data | Approved creator-opt-in original-in-world theater clip rights manifest (`en-US`, `he-IL`; `subtitle`, `dubbing`, `cultural-reference`). |
| `public/media/tracks/*.json` | Media Data | Synchronized demo tracks: 3-cue original (`en-US`) with regional (`he-IL` Christmas→Hanukkah, `es-MX` Posadas/fonda/fútbol), plus the 2-cue original-in-world theater clip (`en-US`) with regional (`he-IL`). |
| `tests/companion.test.mjs` | Tests | Node tests for `companion.js`, `companion-context.js`, `companion-accessibility.js`, and `companion-proposals.js`. |
| `tests/media-localization.test.mjs` | Tests | Node tests for `media-rights.js`, `media-tracks.js`, `media-adaptation-policy.js`, `media-captions.js`, `media-speech.js`, `media-session.js`, and `public/media/` demo fixtures. |
| `AGENTS.md` / `ARCHITECTURE.md` / `.agent/rules/project-rules.md` | Docs / Rules | Persistent agent architecture rules, repo map, and session continuity instructions. |
| `README.md` / `STATUS.json` | Docs / State | Vision, onboarding, living roadmap (phases 1–660), and authoritative JSON status/history. |

## 2. Core Runtime State & Subsystems

- **Core philosophy:** Presence over gaming and phygital over pure virtual — not a game, no pay-to-win, no speculative virtual land, no manipulative ad loops; a persistent, living place blending realistic everyday life with virtual freedom. Identity is one real human = one account via a staged, privacy-preserving iris verification path (IrisHash / zero-knowledge proof, no raw biometric storage; local dev/mock verifier adapter first, pluggable to real iris hardware/SDKs later). Avatars are unrestricted once identity is verified (realistic likeness, curated defaults, or fantastical/stylized features). Real-world storefronts and delivery reuse the Companion Proposals & Canonical Ledger safety rules: every real-world order needs explicit user confirmation, transparent pricing, and an immutable audit entry.
- **World & Camera (`public/src/app.js` + `public/src/world-renderer.js`):**
  - `camera`: `{ position: [x, y, z], yaw, pitch, velocity: [vx, vy, vz] }`.
  - `world`: holds compiled WebGL programs (`program`, `facadeProgram`, `starProgram`), uniform/attrib locations, `data`, `exterior` scene, `homes` (each with compiled `scene`), `portals`, `activeScene`, `activeHome`, `mode` (`"exterior"` | `"interior"`), `patrolObstacles`, `patrolPeople`, `patrolBuffer`, `clockPhase`, `currentDaylight`, `nightAmount`, `transitioning`.
- **Portals & Walk-In Interiors:**
  - Crossing `home.entryPlaneX` within `home.doorwayWidth` triggers `enterHome(home)`, swapping `world.activeScene` to `home.scene` (`mode = "interior"`), saving exterior return coordinates, and hiding exterior storefront labels and newspaper prompts. Walking back across `interior.exitPlaneZ` restores the exterior street.
  - Crossing `portal.position[1]` triggers `transitionThroughPortal(portal)` (same-origin fetch only, `world.transitioning` re-entry guard), builds the destination world, allocates a fresh `patrolBuffer`, disables vertex attribs, deletes all previous WebGL buffers/facade texture, and resets `camera`.
- **Day/Night Cycle & Patrol Simulation:**
  - `updateLighting(time)` computes `phase = (time / 1000 / durationSeconds + startPhase) % 1` and `daylight`, updating sun direction, fog, sky gradient, warm night emissive windows/lamps, and night-only star rendering.
  - `clockHourFromPhase(phase)` maps `phase` (`0` = 12:00 noon) to a 24h clock shared by `patrol.js` and `companion-context.js`.
  - `patrol.js` builds each patrolling NPC's local mesh once into a static `patrolBuffer` and drives per-NPC world offset, yaw, and alternating-limb walk intensity via shader uniforms (`u_entityOffset`, `u_entityYaw`, `u_walkAmount`). `stepPatrolStates` handles `schedule.active`/`schedule.rest` windows, bench rest slot approach/seating, 2D doorway/prop/citizen/car avoidance, and player yielding.
- **Companion State (`public/src/companion-ui.js` + pure modules):**
  - `companionStore` (`mulyon.companion.store.v1`): selected persona + per-persona memory array (capped at 40 entries, cross-tab `StorageEvent` sync, in-memory fallback on quota/storage errors).
  - `companionAccessibility` (`mulyon.companion.accessibility.v1`): `{ version: 1, reducedMotion, textSize, captionSpeed }`.
  - `companionLedger` (`mulyon.companion.ledger.v1`): `{ version: 1, tokens, inventory, schedule }` local practice ledger mutated exclusively via `confirmCompanionProposal` + `canonicalLedger` check, with `role: "note"` audit logs appended to `companionStore`.

## 3. Recent Completed Milestones
- **Phases 1–6 (World & Patrols):** WebGL 1 Brooklyn 1984 & Greenpoint neighborhoods, walk-in brownstones/storefronts, day/night cycle, procedural brick facades, GPU-uniform multi-sidewalk patrol NPCs, data-driven street benches, and schedule-based midday bench rest stops.
- **Phases 7–12 (Companions & Proposals):** `companion.js` persona catalog & offline adapter, memory CRUD + versioned export/import + transcript windowing, `companion-context.js` live world/clock awareness, `companion-accessibility.js` focus/live-region/caption controls, and `companion-proposals.js` permissioned proposals + `canonicalLedger` validation + practice ledger audit trail (`b5b9bc1`).
- **Phases 13–15 (Media Localization Foundations):** `media-rights.js`, `media-tracks.js`, `media-adaptation-policy.js`, `media-locale.js` (rights-gated locale resolution + `"Not adapted for your region"` fallback), `media-timeline.js` (deterministic cue-timeline player + cue-boundary track switching), original creator-opt-in `public/media/` fixtures (`en-US`, `he-IL` Hanukkah, `es-MX`), and `tests/media-localization.test.mjs` (`1b89902`).
- **Modular Browser Refactor:** Split `public/src/app.js` into `public/src/world-renderer.js`, `public/src/companion-ui.js`, and a lean `public/src/app.js` orchestrator with zero circular dependencies and preserved DOM IDs/ARIA behavior.
- **Media Localization Phase 627 (Captions):** pure `public/src/media-captions.js` RTL/BiDi-safe subtitle/caption rendering adapter (RTL locale/script detection, reading-speed limits, speaker labels, transcript export, and original-text fallback when a regional cue or font is unavailable) with focused Node tests in `tests/media-localization.test.mjs`.
- **Media Localization Phase 628 (Speech preview):** pure `public/src/media-speech.js` opt-in local speech preview for dubbing cues (explicit consent only, per-cue known voice metadata via an allowlist with no voice cloning, and graceful subtitle fallback) with focused Node tests in `tests/media-localization.test.mjs`.
- **Media Localization Phase 629 (Theater):** original in-world theater screen fixture with one short rights-cleared clip (2 cues, 6 seconds) as `public/media/rights/theater-corner-rights.json` plus `public/media/tracks/theater-original-en-us.json` and `theater-regional-he-il.json`, preserving cue ids/timings with Hebrew adaptation text, with focused Node tests in `tests/media-localization.test.mjs`.
- **Rolling Backlog Phase 630 (Media session):** pure `public/src/media-session.js` orchestrates locale resolution, cue-timeline playback, RTL/BiDi captions, and opt-in speech preview into one deterministic session state, with pure controls for play/pause/seek/advance/rate/consent, cue-boundary variant switching, position-preserving locale switching, and per-cue presentation snapshots, tested against the Phase 629 theater fixture in `tests/media-localization.test.mjs`.

## 4. Immediate Next Tasks
1. **Rolling Backlog Phase 631 (`README.md`):** Add the pure IrisHash one-human-one-account mock verifier and duplicate-guard registry (`public/src/iris-verifier.js`) with unit tests.

## 5. Real-World Geography & Pluggable Map Providers (Future Boundary)

This section records a future architectural boundary only. Nothing here is implemented yet.

- **Zero-dependency default:** The self-contained procedural WebGL neighborhoods (`public/worlds/mulyon.json`, `public/worlds/greenpoint-1984.json`) remain the default and must keep working with no network service, API key, or external tile provider.
- **Provider-neutral adapter contract:** A future map-provider adapter resolves a world's real-world anchor (latitude, longitude, altitude, heading), streams optional geographic tile geometry/textures, and reports capabilities (tile formats, attribution, rate limits, availability). Providers are pluggable and optional: Google Maps Photorealistic 3D Tiles (subject to API licensing, terms, and permissions), OpenStreetMap-derived data, Overture Maps, or a local/offline tile cache.
- **Layer separation:** Pure coordinate/projection math and world-to-geo anchoring belong in DOM-free modules (like `patrol.js` and the media modules); network I/O, credentials, and rendering belong in the browser shell (`app.js`), renderer (`world-renderer.js`), or server. Provider API keys are never committed to client code.
- **World data:** World JSON may gain an optional `geo` block (anchor, projection, provider hints, attribution) with safe defaults so existing worlds remain valid. Portals may later carry real-world destination anchors alongside their in-world planes.
- **Consent & privacy:** Anchoring a storefront, street, or gathering space to a real location requires explicit owner consent, transparent coordinates, and the same confirmation/audit rules as other real-world actions in the Companion Proposals & Canonical Ledger pipeline.
- **Rendering fallback:** Geographic tiles feed the existing mesh/buffer pipeline where practical, or a sibling renderer path, while the procedural neighborhood renderer stays available as a fallback for unsupported devices, offline play, and fictional/period worlds.
