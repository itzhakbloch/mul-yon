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
| `public/src/iris-verifier.js` | Pure Logic | Mock one-human-one-account IrisHash verifier: derived 64-hex hash normalization, raw-biometric rejection, bounded/versioned duplicate-guard registry, active/suspended/closed verification states, safe parse/serialize recovery. |
| `public/src/avatar-builder.js` | Pure Logic | Unrestricted expressive avatar schema: realistic presets, declarative trait (horns/tail/fangs/etc.) and accessory catalogs, bounded body/face/palette validation, strict unknown-field rejection, detached parse/serialize. |
| `public/src/storefront.js` | Pure Logic | Phygital storefront catalog (merchant, product, stock, weight, delivery class) and physical-delivery order bridge that creates inert `purchase` proposals via `companion-proposals.js`, with address validation and preview support. |
| `public/src/map-provider.js` | Pure Logic | Pluggable real-world map-provider contract: descriptor/capability validation, subpath-safe tile URL rules, offline procedural fallback, geo-anchor tangent-plane meters, and XYZ slippy tile math. No network or rendering. |
| `public/src/spatial-descriptions.js` | Pure Logic | Bilingual (English/Hebrew) LTR/RTL spatial screen-reader text for storefronts and avatars, with bidi isolation, Hebrew trait/accessory labels, direction metadata, and bounded validation. |
| `public/src/account-store.js` | Pure Logic | User profile and session store linking `iris-verifier.js` and `avatar-builder.js`: bounded profiles, validated avatars/locales, expiring sessions, strict validation, forgiving parse recovery, immutable transitions. |
| `public/worlds/registry.json` | World Data | Sharded root index (`version: 1`) of realm manifests plus backward-compatible aliases (`mulyon`, `greenpoint-1984`). |
| `public/worlds/era/1980s/manifest.json` | World Data | Era realm manifest (`era:1980s`) registering Brooklyn world ids, relative paths, `realmType`, `parentId`, venue slots, and venue/entity bundles. |
| `public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json` | World Data | Fictional Brooklyn / Atlantic Avenue (Oct 1984): 8 buildings, 8 walk-in interiors, 4 patrolling NPCs, 2 benches, dog Benny, newspaper, portal to Greenpoint. |
| `public/worlds/era/1980s/nyc/brooklyn/greenpoint.json` | World Data | Secondary Greenpoint (Oct 1984) neighborhood: 8 buildings, 1 brownstone interior, 1 patrolling NPC, bench, return portal to Atlantic Avenue. |
| `public/worlds/{real-world,fiction}/`, `.../brooklyn/{venues,entities}/` | World Data | Scaffolded fractal realms and neighborhood sub-bundles (`.gitkeep`): real geography, imagined worlds, standalone venues, and local NPC/entity rosters. |
| `public/companions/personas.json` | Companion Data | Schema v1 starter catalog with 3 original personas (`miri`, `toby`, `odette`), orientation templates, and `timeSmallTalk`. |
| `public/media/rights/brooklyn-corner-rights.json` | Media Data | Approved creator-opt-in demo rights manifest (`en-US`, `he-IL`, `es-MX`; `subtitle`, `dubbing`, `cultural-reference`). |
| `public/media/rights/theater-corner-rights.json` | Media Data | Approved creator-opt-in original-in-world theater clip rights manifest (`en-US`, `he-IL`; `subtitle`, `dubbing`, `cultural-reference`). |
| `public/media/tracks/*.json` | Media Data | Synchronized demo tracks: 3-cue original (`en-US`) with regional (`he-IL` Christmas→Hanukkah, `es-MX` Posadas/fonda/fútbol), plus the 2-cue original-in-world theater clip (`en-US`) with regional (`he-IL`). |
| `tests/companion.test.mjs` | Tests | Node tests for `companion.js`, `companion-context.js`, `companion-accessibility.js`, and `companion-proposals.js`. |
| `tests/media-localization.test.mjs` | Tests | Node tests for `media-rights.js`, `media-tracks.js`, `media-adaptation-policy.js`, `media-captions.js`, `media-speech.js`, `media-session.js`, and `public/media/` demo fixtures. |
| `tests/iris-verifier.test.mjs` | Tests | Node tests for `iris-verifier.js`: IrisHash format, duplicate guard, raw-biometric rejection, capacity bounds, account states, and registry parse/serialize recovery. |
| `tests/avatar-builder.test.mjs` | Tests | Node tests for `avatar-builder.js`: preset validity, unrestricted build × trait × accessory composition, strict schema/bounds rejection, immutability, and parse/serialize detachment. |
| `tests/storefront.test.mjs` | Tests | Node tests for `storefront.js`: catalog schema/lookup/serialization, delivery-address validation, stock limits, order-proposal creation, and canonical ledger confirmation. |
| `tests/map-provider.test.mjs` | Tests | Node tests for `map-provider.js`: geo anchors, local meter conversion, XYZ tile math, provider validation, offline fallback, and detached adapters. |
| `tests/spatial-descriptions.test.mjs` | Tests | Node tests for `spatial-descriptions.js`: bilingual storefront/avatar text, RTL/LTR metadata, bidi isolation, Hebrew trait/accessory labels, and input validation. |
| `tests/account-store.test.mjs` | Tests | Node tests for `account-store.js`: Iris-linked profiles, avatar/locale validation, profile limits, session expiry, store recovery, and immutability. |
| `public/src/core/`, `public/src/pillars/` | Architecture | Scaffolded shared-primitive core and self-contained pillar roots; each pillar owns `pillar.json`, isolated state, unit tests, and an `init`/`update`/`dispose` lifecycle adapter. |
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
- **Iris identity mock (`public/src/iris-verifier.js`):**
  - Registry shape: `{ version: 1, nextAccountNumber, accounts: [{ accountId, irisHash, displayName, status, createdAtMs }] }`. Only derived 64-hex IrisHashes are stored; raw biometric fields are rejected.
  - `registerIrisIdentity` enforces one hash per account (duplicate guard) and bounded capacity; `verifyIrisIdentity` reports active, suspended, or closed states. The real zero-knowledge proof adapter remains future work.
- **Expressive avatar schema (`public/src/avatar-builder.js`):**
  - Schema shape: `{ version: 1, avatarId, displayName, body: { heightMeters, build, skinTone, eyeColor, hair }, face: { faceShape, eyeShape, browShape, noseShape, mouthShape }, traits: [{ traitId, variantId, color, scale }], accessories: [{ accessoryId, slot, color }] }`.
  - Traits and accessories come from fixed declarative catalogs (horns, tail, fangs, ears, wings, claws, scales, antlers, fins, whiskers; glasses, earrings, necklace, beanie, scarf, bag). Validation enforces structure, ranges, and uniqueness but never restricts identity combinations. Presets remain plain data; no executable content is loaded.
- **Spatial descriptions (`public/src/spatial-descriptions.js`):**
  - Builds bounded English/Hebrew text for storefronts and avatars and returns `{ ok, kind, language, direction, text, errors }`, with `direction` explicitly `ltr` or `rtl`.
  - Embedded display names are wrapped in Unicode bidi isolates. Avatar descriptions reuse the validated avatar schema and render every trait/accessory with a slot phrase ("horns on the head", "קרניים על הראש"). DOM live-region wiring stays in the browser shell.
- **Account profile & session store (`public/src/account-store.js`):**
  - Store shape: `{ version: 1, nextSessionNumber, profiles: [{ accountId, displayName, avatar, locale, createdAtMs, updatedAtMs }], activeSession: null | { sessionId, accountId, startedAtMs, expiresAtMs } }`.
  - Identity is resolved through `verifyIrisIdentity` (never raw biometrics), and every profile avatar passes `validateAvatar`. Sessions are bounded (1 minute to 24 hours), expire deterministically, and are replaced only through pure state transitions. Browser persistence stays outside this module.
- **Pillar plugin contract (`public/src/pillars/<domain>/`):**
  - Every new functional pillar or product vision (arcade, education, multiplayer, home editor, spatial audio, and future domains) is a self-contained plugin folder with a declarative `pillar.json` manifest, isolated state, unit tests, and a uniform lifecycle adapter exporting `init`, `update`, and `dispose`.
  - `app.js` only mounts, updates, and disposes pillars through that lifecycle contract. A pillar never imports a sibling pillar; shared engine primitives live in `public/src/core/`. Existing top-level modules (`patrol.js`, `companion*.js`, `media-*.js`, `iris-verifier.js`, `avatar-builder.js`, `world-renderer.js`, `app.js`) stay in place while the pillar tree grows.
- **Phygital storefront catalog (`public/src/storefront.js`):**
  - Catalog shape: `{ version: 1, storefronts: [{ storefrontId, merchantId, name, description, worldRef, products: [{ productId, name, description, tokenPrice, currency: "tokens", physical: { weightGrams, deliveryClass, inStock, shipsFrom } }] }] }` with globally unique product ids.
  - `createStorefrontOrderProposal` validates stock, quantity, token total, and a delivery address, then creates an inert `purchase` proposal through `createCompanionProposalForPersona`. Nothing is charged or shipped until the player explicitly confirms through `confirmCompanionProposal` with the canonical ledger validator.

## 3. Recent Completed Milestones
- **Phases 1–6 (World & Patrols):** WebGL 1 Brooklyn 1984 & Greenpoint neighborhoods, walk-in brownstones/storefronts, day/night cycle, procedural brick facades, GPU-uniform multi-sidewalk patrol NPCs, data-driven street benches, and schedule-based midday bench rest stops.
- **Phases 7–12 (Companions & Proposals):** `companion.js` persona catalog & offline adapter, memory CRUD + versioned export/import + transcript windowing, `companion-context.js` live world/clock awareness, `companion-accessibility.js` focus/live-region/caption controls, and `companion-proposals.js` permissioned proposals + `canonicalLedger` validation + practice ledger audit trail (`b5b9bc1`).
- **Phases 13–15 (Media Localization Foundations):** `media-rights.js`, `media-tracks.js`, `media-adaptation-policy.js`, `media-locale.js` (rights-gated locale resolution + `"Not adapted for your region"` fallback), `media-timeline.js` (deterministic cue-timeline player + cue-boundary track switching), original creator-opt-in `public/media/` fixtures (`en-US`, `he-IL` Hanukkah, `es-MX`), and `tests/media-localization.test.mjs` (`1b89902`).
- **Modular Browser Refactor:** Split `public/src/app.js` into `public/src/world-renderer.js`, `public/src/companion-ui.js`, and a lean `public/src/app.js` orchestrator with zero circular dependencies and preserved DOM IDs/ARIA behavior.
- **Media Localization Phase 627 (Captions):** pure `public/src/media-captions.js` RTL/BiDi-safe subtitle/caption rendering adapter (RTL locale/script detection, reading-speed limits, speaker labels, transcript export, and original-text fallback when a regional cue or font is unavailable) with focused Node tests in `tests/media-localization.test.mjs`.
- **Media Localization Phase 628 (Speech preview):** pure `public/src/media-speech.js` opt-in local speech preview for dubbing cues (explicit consent only, per-cue known voice metadata via an allowlist with no voice cloning, and graceful subtitle fallback) with focused Node tests in `tests/media-localization.test.mjs`.
- **Media Localization Phase 629 (Theater):** original in-world theater screen fixture with one short rights-cleared clip (2 cues, 6 seconds) as `public/media/rights/theater-corner-rights.json` plus `public/media/tracks/theater-original-en-us.json` and `theater-regional-he-il.json`, preserving cue ids/timings with Hebrew adaptation text, with focused Node tests in `tests/media-localization.test.mjs`.
- **Rolling Backlog Phase 630 (Media session):** pure `public/src/media-session.js` orchestrates locale resolution, cue-timeline playback, RTL/BiDi captions, and opt-in speech preview into one deterministic session state, with pure controls for play/pause/seek/advance/rate/consent, cue-boundary variant switching, position-preserving locale switching, and per-cue presentation snapshots, tested against the Phase 629 theater fixture in `tests/media-localization.test.mjs`.

- **Rolling Backlog Phase 631 (Iris verifier mock):** pure `public/src/iris-verifier.js` validates derived 64-hex IrisHashes, rejects raw biometric input, and keeps a bounded versioned one-human-one-account registry with duplicate guards, active/suspended/closed states, and safe parse/serialize recovery, tested in `tests/iris-verifier.test.mjs`.
- **Rolling Backlog Phase 632 (Expressive avatars):** pure `public/src/avatar-builder.js` defines the unrestricted avatar schema with four declarative presets, trait/accessory catalogs (including horns, tail, and fangs), bounded body/face/palette validation, strict unknown-field rejection, and detached parse/serialize, tested in `tests/avatar-builder.test.mjs`.
- **Rolling Backlog Phase 633 (Phygital storefront bridge):** pure `public/src/storefront.js` validates merchant storefronts, products, stock, physical delivery metadata, and delivery addresses, then creates inert purchase proposals through `companion-proposals.js`; `tests/storefront.test.mjs` covers catalog bounds, lookup, parse/serialize, stock limits, explicit confirmation, and canonical ledger application.
- **Rolling Backlog Phase 634 (Map provider contract):** pure `public/src/map-provider.js` validates pluggable map-provider descriptors and capabilities, enforces subpath-safe tile URLs without secrets, resolves an always-available offline procedural default, converts geo anchors to local tangent-plane meters and back, and maps latitude/longitude to bounded XYZ slippy tiles, tested in `tests/map-provider.test.mjs`.
- **Rolling Backlog Phase 635 (Spatial descriptions):** pure `public/src/spatial-descriptions.js` builds bilingual English/Hebrew LTR/RTL screen-reader text for storefronts and validated avatars, isolates embedded names for bidi safety, and maps every avatar trait/accessory to a Hebrew label and slot phrase, tested in `tests/spatial-descriptions.test.mjs`.
- **Rolling Backlog Phase 636 (Account store):** pure `public/src/account-store.js` links the IrisHash registry and avatar schema into bounded local profiles and expiring sessions, with strict validation, forgiving parse recovery, and immutable transitions, tested in `tests/account-store.test.mjs`.

## 4. Immediate Next Tasks
1. **Rolling Backlog Phase 637 (`README.md`):** Add the pure storefront merchant inventory and shipping-quote calculator (`public/src/storefront-shipping.js`) with pure validation and delivery windows, plus unit tests.

## 5. Real-World Geography & Pluggable Map Providers (Future Boundary)

This section records the architectural boundary. The pure adapter contract and coordinate math now live in `public/src/map-provider.js`; network streaming, credentials, and 3D rendering are not implemented yet.

- **Zero-dependency default:** The self-contained procedural WebGL neighborhoods (`public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json`, `public/worlds/era/1980s/nyc/brooklyn/greenpoint.json`) remain the default and must keep working with no network service, API key, or external tile provider.
- **Provider-neutral adapter contract:** A future map-provider adapter resolves a world's real-world anchor (latitude, longitude, altitude, heading), streams optional geographic tile geometry/textures, and reports capabilities (tile formats, attribution, rate limits, availability). Providers are pluggable and optional: Google Maps Photorealistic 3D Tiles (subject to API licensing, terms, and permissions), OpenStreetMap-derived data, Overture Maps, or a local/offline tile cache.
- **Layer separation:** Pure coordinate/projection math and world-to-geo anchoring belong in DOM-free modules (like `patrol.js` and the media modules); network I/O, credentials, and rendering belong in the browser shell (`app.js`), renderer (`world-renderer.js`), or server. Provider API keys are never committed to client code.
- **World data:** World JSON may gain an optional `geo` block (anchor, projection, provider hints, attribution) with safe defaults so existing worlds remain valid. Portals may later carry real-world destination anchors alongside their in-world planes.
- **Consent & privacy:** Anchoring a storefront, street, or gathering space to a real location requires explicit owner consent, transparent coordinates, and the same confirmation/audit rules as other real-world actions in the Companion Proposals & Canonical Ledger pipeline.
- **Rendering fallback:** Geographic tiles feed the existing mesh/buffer pipeline where practical, or a sibling renderer path, while the procedural neighborhood renderer stays available as a fallback for unsupported devices, offline play, and fictional/period worlds.

## 6. Realm Typing, Governance & Infrastructure Boundaries

These are architectural contracts for future data and services. None of the moderation, combat-zone, or distributed-compute services exist yet.

- **Strict realm typing:** World definitions carry an explicit `realmType` (`real-world`, `era`, `fiction`). Only `real-world` worlds may reference live geographic anchors, real addresses, merchant locations, and physical delivery. `era`/`fiction` worlds reject real-world tile providers and real merchant anchors, and the UI labels every realm. Portals are explicit, typed transitions, never implicit blends of reality and imagination.
- **Zone rules:** World JSON may declare `zones` with `type: "combat" | "safe"`, bounds, and consent text. Safe zones (public squares, homes, storefronts, schools, theaters, transit stops, companion spaces) forbid player-vs-player combat and hostile-NPC targeting. Combat zones require opt-in, show clear signage, and define elimination plus respawn outside the zone. Client presentation may predict, but shared combat outcomes and zone enforcement are server-authoritative.
- **Identity & moderation:** `public/src/iris-verifier.js` currently provides the pure mock one-human-one-account verifier and duplicate-guard registry; a zero-knowledge proof adapter is future work. It proves uniqueness without exposing biometrics. Enforcement records are append-only audit entries (reason, evidence summary, duration, expiry, appeal) supporting proportional timed suspensions measured in days, weeks, or months, never opaque shadowbans. No raw biometric images, secrets, or personal data enter world state.
- **Distributed compute & energy:** Local devices own rendering and nearby simulation; community nodes may host regional simulation, media caches, and coordination; a compact hub validates identity uniqueness, rights/authorization, and shared economy state. No design may require hyperscale central rendering. Contributions are consent-based, bounded, measurable, and revocable.
- **Per-viewer cultural media:** Rights manifests and cue-point tracks resolve per viewer locale and adaptation approval. Regional variants preserve protected facts and names and never replace the original silently; the player can inspect changed references, rationale, and attribution.
- **Education & living campuses (future):** Walkable schools, universities, laboratories, libraries, maker workshops, and study halls serve learners of all ages with open, non-commercial access. Learning is experiential and realm-aware: era field trips are labeled reconstructions, real-world museum excursions happen only inside `real-world` realms, and reality and fiction are never blurred. Companion tutors are Socratic and age-appropriate, never do homework, and never read private student records without explicit consent. Curricula reuse the rights-first caption/media localization layer for language and culture while preserving scientific accuracy. Every campus, classroom, and library is a Non-Combat Safe Zone with captions, screen-reader access, educator attribution, and privacy-preserving progress. The system will be built as an isolated `public/src/pillars/education/` pillar with `pillar.json`, isolated state, unit tests, and `init`/`update`/`dispose`.

## 7. Heavy / Architect Special Tasks

Reserved for Heavy/Architect-tier sessions; Fast/Free tiers must not start them. They supplement the Rolling 10-Phase Backlog in `README.md` and run one at a time.

### Wave 1 (Active Top 7)

| # | Task | Primary layers / files | Depends on |
| --- | --- | --- | --- |
| 1 | Playable 1980s Arcade Room (Snake + original rights-cleared Maze-Chase) | Arcade data in `public/worlds/**/*.json`, cabinets/screens in `public/src/world-renderer.js`, input handoff in `public/src/app.js`, crowd avoidance in `public/src/patrol.js` | Arcade roadmap phases 100–149 |
| 2 | Continuous town squares & curved streets | Geometry/labels in `public/src/world-renderer.js`, collision in `public/src/app.js`, routing in `public/src/patrol.js` | Portal/world registry phases 21–50 |
| 3 | Physical object interaction | Prop metadata in world JSON, picking/highlight in `public/src/world-renderer.js`, input/collision in `public/src/app.js` | Interior and furniture data |
| 4 | 3D facial mesh & expressive avatars | Planned `public/src/avatar-builder.js` (Phase 632), face/trait geometry in `public/src/world-renderer.js`, planned `public/src/spatial-descriptions.js` (Phase 635) | Phases 632 and 635 — avatar schema and bilingual spatial text logic ready; 3D rendering remains |
| 5 | Live synchronized theater screen | `public/src/media-session.js`, screening-room world data, venue wiring in `public/src/app.js`, later server playback sync | Phases 629–630 and 660 |
| 6 | Phygital storefront checkout bridge | Planned `public/src/storefront.js` (633) and `public/src/storefront-shipping.js` (637), `public/src/companion-proposals.js`, review UI in `public/src/companion-ui.js` | Phases 633, 637, and the proposals pipeline — catalog/proposal logic ready `[Logic ready — 3D/shell wiring remaining (Phase 633)]` |
| 7 | WebXR ready shell | Session entry in `public/src/app.js`, stereo camera/rendering in `public/src/world-renderer.js`, semantic input adapter | Renderer and input phases 5–13 |

### Wave 2 (Queued Next)

- **Visual Merchant Storefront Editor** — Visual shelf, lighting, signage, and product-placement authoring with preview-before-publish.
- **Real-Time Store Opening Hours** — Live schedules, staffing, and lighting driven by time zone and storefront availability.
- **Zero-Knowledge Browser Iris Pipeline** — Browser-side privacy-preserving uniqueness proof replacing the mock verifier, with no raw biometric storage.
- **Real-Time Multiplayer Presence** — Interest-managed nearby-player synchronization with bounded update rates and reconciliation.
- **Proximity Voice & Text Chat** — Opt-in spatial voice/text with captions, moderation, and privacy boundaries.
- **Private Home Access Control** — Owner permissions, guest lists, and revocable access for player homes.
- **Encrypted Local-First Vault** — Player-owned encrypted storage with export, recovery, and no plaintext secrets on servers.
