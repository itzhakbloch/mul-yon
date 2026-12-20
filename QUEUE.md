# Mul-Yon Code 1 Queue (`660`–`669`)

Active sequential 10-phase Rolling Backlog for **Code 1** (`SubQ Savant 1.4 Free` / Main Lane), **now merged into `master`** (including `660–669` and visual polish `7c8d0a9`). **Phase 670 is NOT started.**

> **Scope & Queue Separation:**
> - **Root `QUEUE.md` (this file + `README.md` § `Immediate next task` + `STATUS.json`):** Tracks **main-app sequential phases only** (`660–669` merged to `master`; next `670–679` pending replenishment).
> - **`public/src/pillars/QUEUE.md` (isolated pillars):** Tracks standalone `pillar/*` modules (`moderation`, `education`, `home-editor`, and `spatial-audio` all merged on `master`; `events` removed/excluded per owner directive) separately from this file. Do NOT mix main-app phases and pillar milestones in the same queue.
> - **Global invariants:** Static GitHub Pages relative paths only; PolyForm Noncommercial 1.0.0 compliant; zero third-party licensed dependencies or attribution additions; no raw PII/biometrics; no crypto/land speculation; preserve `real-world` / `era` / `fiction` realm separation; preserve Safe Zone vs Combat/PvP consent boundaries; keep `prop-inspector.js`'s pure `clampInspectRotation` contract untouched; defer major car cockpit / steering-wheel rework; keep `tests/world-placement.test.mjs` and all `tests/*.test.mjs` passing.

---

## Execution Order (Interleaved Visual & Logical)

| Phase | Track | Title | Primary Target Files | Depends On |
| --- | --- | --- | --- | --- |
| **660** | Visual | Street-End Skyline & Horizon Backdrop | `public/src/street-backdrop.js`, `public/src/world-renderer.js`, `public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json`, `public/worlds/era/1980s/nyc/brooklyn/greenpoint.json`, `tests/street-backdrop.test.mjs` | `2349bd7` |
| **661** | Logical | Local-Only Field Journal & Visited Landmarks Ledger | `public/src/field-journal.js`, `public/src/app.js`, `tests/field-journal.test.mjs` | `2349bd7` |
| **662** | Visual | Building-Gap Alley Dressing | `public/src/alley-dressing.js`, `public/src/world-renderer.js`, `tests/alley-dressing.test.mjs`, `tests/world-placement.test.mjs` | `660` (renderer hygiene) |
| **663** | Logical | Consent-Based Friendly Sparring Ring State Machine | `public/src/sparring-ring.js`, `public/src/app.js`, `tests/sparring-ring.test.mjs` | `zone-rules.js` |
| **664** | Visual | Dusk & Night Lighting Pass | `public/src/night-lighting.js`, `public/src/world-renderer.js`, `tests/night-lighting.test.mjs` | `662` (renderer hygiene) |
| **665** | Logical | Interactive Storefront Catalog & Menu Browser | `public/src/storefront-catalog.js`, `public/src/app.js`, `public/index.html`, `public/styles.css`, `tests/storefront-catalog.test.mjs` | `storefront-hours.js` |
| **666** | Visual | In-World Zone & Portal Boundary Visuals | `public/src/zone-visuals.js`, `public/src/world-renderer.js`, `tests/zone-visuals.test.mjs`, `tests/world-placement.test.mjs` | `663`, `zone-rules.js` |
| **667** | Logical | Ambient NPC Schedule & Period Greeting Module | `public/src/npc-greetings.js`, `public/src/app.js`, `tests/npc-greetings.test.mjs` | `patrol.js`, `storefront-hours.js` |
| **668** | Visual | Street Micro-Life & World Personality | `public/src/world-renderer.js`, `public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json`, `public/worlds/era/1980s/nyc/brooklyn/greenpoint.json`, `tests/world-placement.test.mjs` | `666` (renderer hygiene) |
| **669** | Logical | Playable Arcade Cabinet Loop (`arcade-snake.js` + `arcade-cabinets.js`) | `public/src/arcade-session.js`, `public/src/world-renderer.js`, `public/src/app.js`, `public/index.html`, `public/styles.css`, `public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json`, `tests/arcade-session.test.mjs` | `arcade-cabinets.js`, `arcade-snake.js` |

---

## Detailed Phase Specs

### Phase 660 — Visual: Street-End Skyline & Horizon Backdrop
- **Status:** `DONE` (on `overnight/652-659`) — pure `public/src/street-backdrop.js` validates two frozen presets (`bridge-el`, `waterfront-pier`) and deterministically lays out 106/108 silhouettes (blocks, cornices, water towers, elevated-rail truss, harbor pier/water/railing) strictly outside `movementBounds`, inside the floor quad, within the fog fade-out, grounded at `y = 0`, and with zero colliders. `atlantic-ave.json` declares `"backdrop": "bridge-el"`, `greenpoint.json` declares `"backdrop": "waterfront-pier"`, `world-renderer.js` merges the elements into the static world buffer with cool slate colors, and `tests/street-backdrop.test.mjs` covers determinism, placement, grounding, night-glow safety, and rejection paths.
- **Target Files:** `public/src/street-backdrop.js` (new pure module), `public/src/world-renderer.js`, `public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json`, `public/worlds/era/1980s/nyc/brooklyn/greenpoint.json`, `tests/street-backdrop.test.mjs`
- **Scope & Hygiene:** Keep layout/silhouette generation in pure `public/src/street-backdrop.js` (zero DOM/WebGL). Emit non-colliding distant Brooklyn silhouettes (brick blocks, rooftop water towers, elevated-rail/bridge truss for Atlantic Ave; waterfront pier/edge & water towers for Greenpoint) outside `movementBounds` (`|Z| > 48` or `|X| > 24`) so the open street dead-ends behind cars and portals close cleanly into the horizon fog.
- **Acceptance Criteria:**
  1. Both `atlantic-ave.json` and `greenpoint.json` declare distinct `backdrop` presets rendered from `street-backdrop.js`.
  2. All backdrop geometry lies strictly outside `movementBounds` and adds zero colliders.
  3. Distant silhouettes blend smoothly into `fogColor` / `skyHorizonColor` without z-fighting or clipped floating bases.
- **Verification:** `node --check public/src/street-backdrop.js public/src/world-renderer.js; node --test tests/street-backdrop.test.mjs tests/world-placement.test.mjs tests/*.test.mjs; git diff --check`

### Phase 661 — Logical: Local-Only Field Journal & Visited Landmarks Ledger
- **Status:** `DONE` (on `overnight/652-659`) — pure `public/src/field-journal.js` defines the versioned `mulyon.field-journal.v1` document (worlds, homes, newspapers, props), strict validation, forgiving parse recovery for malformed/partial/future data, idempotent per-world+target recording with monotonic encounter counts, summary/description helpers, deterministic export JSON, reset, and a never-throwing Storage adapter. `app.js` records discoveries on world load/travel, home entry, newspaper reading, and prop inspection, and registers Field Journal view/export/reset entries in `#menu-panel` (with a live count label) without touching the HUD layout. Covered by `tests/field-journal.test.mjs`.
- **Target Files:** `public/src/field-journal.js` (new pure module), `public/src/app.js`, `tests/field-journal.test.mjs`
- **Scope & Hygiene:** Pure versioned JSON schema (`mulyon.field-journal.v1`) with forgiving parse/recovery, idempotent recording of visited worlds, walked-in homes/interiors, read newspapers, and inspected props, plus summary counts and JSON export/reset helpers. Zero backend, zero raw PII/biometrics. Wire `localStorage` persistence and a `"Field Journal"` entry in `ui-menu.js` (`#menu-panel`) inside `app.js`.
- **Acceptance Criteria:**
  1. Pure module validates/recovers malformed JSON and preserves immutability.
  2. Entering a world, walking into an interior, opening a newspaper, or inspecting a prop records once idempotently.
  3. Menu item displays journal counts and supports local reset/export without breaking desktop or mobile HUD.
- **Verification:** `node --check public/src/field-journal.js public/src/app.js; node --test tests/field-journal.test.mjs tests/*.test.mjs; git diff --check`

### Phase 662 — Visual: Building-Gap Alley Dressing
- **Status:** `DONE` (on `overnight/652-659`) — pure `public/src/alley-dressing.js` detects every 2m building gap per side (`getAlleyGaps`) and deterministically dresses it with brick side returns, a low fence/gate at `|X| = 6.65`, fire-escape landings with railing and a drop ladder, plus crates, a dumpster, and a trash can tucked behind `|X| >= 7.1`; dressing that would enter a doorway is dropped. `world-renderer.js` merges the elements into the static world buffer and adds thin fence colliders that seal each alley mouth (outside the sidewalk). `tests/alley-dressing.test.mjs` covers gap detection, determinism, in-gap containment, sidewalk/prop clearance, doorway drops, and rejection paths; `tests/world-placement.test.mjs` gains an explicit alley clearance assertion against doorways, citizens, furniture, cars, and inspectables.
- **Target Files:** `public/src/alley-dressing.js` (new pure module), `public/src/world-renderer.js`, `tests/alley-dressing.test.mjs`, `tests/world-placement.test.mjs`
- **Scope & Hygiene:** Pure helper computes deterministic 2m building-gap alley props between adjacent buildings (`Z` gaps `[10,12]`, `[-2,0]`, `[-14,-12]`, `[-26,-24]`): low fence/gate at `|X| = 6.65`, brick side-return/fire-escape landings, and crates/dumpsters tucked behind `|X| >= 7.1`. Never intrudes onto sidewalks (`|X| <= 6.5`), doorways, or patrol paths.
- **Acceptance Criteria:**
  1. Every 2m gap between consecutive buildings in both worlds receives clean alley depth dressing.
  2. Zero overlap with sidewalks (`|X| <= 6.5`), home doorways, static NPCs, or patrol obstacle boxes.
  3. `tests/world-placement.test.mjs` passes with an explicit alley clearance assertion.
- **Verification:** `node --check public/src/alley-dressing.js public/src/world-renderer.js; node --test tests/alley-dressing.test.mjs tests/world-placement.test.mjs tests/*.test.mjs; git diff --check`

### Phase 663 — Logical: Consent-Based Friendly Sparring Ring State Machine
- **Status:** `DONE` (on `overnight/652-659`) — pure `public/src/sparring-ring.js` is a consent-first state machine integrated with `zone-rules.js`: entering `back-lot-arena` / `riverfront-ring` only opens a prompt, explicit opt-in passes `evaluateCombatPermission` before round 1 starts, a capped frame delta drives the round timer, leaving into the Safe Promenade immediately cancels, decline holds until the player leaves, and forfeit/expiry hand back the zone respawn point through `consumeSparringRespawn`. `app.js` wires it into `#interaction-prompt` (E consent/forfeit, Escape decline/forfeit) with a collision-safe respawn; `tests/sparring-ring.test.mjs` covers every transition in both Brooklyn worlds. Verified live in headless Chrome: walk in → `SPAR AT BACK LOT ARENA` → E → `SPARRING 1/3 · 0:45 · FORFEIT` → Escape → respawn at `Z -35.0` with zero console errors.
- **Target Files:** `public/src/sparring-ring.js` (new pure module), `public/src/app.js`, `tests/sparring-ring.test.mjs`
- **Scope & Hygiene:** Pure state machine integrated with `zone-rules.js` (`resolveWorldZone`, `evaluateCombatPermission`) for `back-lot-arena` and `riverfront-ring`: enter opt-in consent prompt (`#interaction-prompt`), active friendly bout timer/round state, Safe Zone exit auto-cancellation, explicit forfeit, and clean respawn to `zone.respawn`. Preserves Safe Zone vs Combat consent boundaries strictly; zero raw PII.
- **Acceptance Criteria:**
  1. Entering a combat ring never starts combat automatically; explicit opt-in is required.
  2. Stepping out into a Safe Zone immediately cancels the active bout cleanly.
  3. Forfeit or bout expiry moves/respawns the player safely to `zone.respawn` without getting stuck.
- **Verification:** `node --check public/src/sparring-ring.js public/src/app.js; node --test tests/sparring-ring.test.mjs tests/zone-rules.test.mjs tests/*.test.mjs; git diff --check`

### Phase 664 — Visual: Dusk & Night Lighting Pass
- **Status:** `DONE` (on `overnight/652-659`) — pure `public/src/night-lighting.js` defines the clamped `nightAmount` curve (lamp pool/halo, headlight, taillight, road-glow, and window-warmth intensities), the shared lamp-head position used by both the lamp mesh and its light pool, and a car-local → world transform that mirrors `renderHeroCar`'s `-hero.yaw`. `world-renderer.js` renders soft lamp ground pools, crossed lamp halos, hero headlight/taillight/forward road glow in a lightweight additive pass over a dynamic buffer (disposed in `disposeWorldResources`), and warms storefront window glow at night via `u_windowWarmth`; the cockpit/steering wheel are untouched. `tests/night-lighting.test.mjs` covers the curve, sidewalk/asphalt clearances, rotation math, determinism, and rejection paths.
- **Target Files:** `public/src/night-lighting.js` (new pure module), `public/src/world-renderer.js`, `tests/night-lighting.test.mjs`
- **Scope & Hygiene:** Pure lighting curve helper (`nightAmount` → lamp halo/pool intensity, headlight/taillight glow, warm storefront dusk glow) wired into `world-renderer.js` without modifying car cockpit or steering wheel: soft ground light pools under streetlamps, subtle lamp halos, vehicle headlights/taillights + gentle forward road glow at night, and warmer dusk/night storefront window glow. Dispose any new buffer cleanly in `disposeWorldResources`.
- **Acceptance Criteria:**
  1. Daytime appearance remains crisp and clean (`nightAmount ≈ 0`).
  2. Dusk/night (`nightAmount > 0.3`) smoothly brings up lamp ground pools, halos, car head/taillights, and warm storefront windows.
  3. Portal transitions dispose all WebGL buffers cleanly with zero leaks.
- **Verification:** `node --check public/src/night-lighting.js public/src/world-renderer.js; node --test tests/night-lighting.test.mjs tests/world-placement.test.mjs tests/*.test.mjs; git diff --check`

### Phase 665 — Logical: Interactive Storefront Catalog & Menu Browser
- **Status:** `DONE` (on `overnight/652-659`) — pure `public/src/storefront-catalog.js` validates read-only 1984 window-card catalogs for the seven scheduled Brooklyn shops (items are printed price strings only: zero commerce, crypto, payments, or PII) and builds a card from `storefront-hours.js` availability: open/closing-soon shops get their menu board, closed shops show the closed state plus the formatted `nextChange`, and shops without a posted schedule get an explicit "hours not posted" card. `index.html`/`styles.css` add an accessible `#storefront-panel` (dialog with close focus, Escape and focus return) and `app.js` opens it from the existing storefront `E` prompt while suppressing movement/touch/pointer interactions underneath. `tests/storefront-catalog.test.mjs` covers catalogs, open/closing/closed/unposted states, fallbacks, and rejection paths; verified live in headless Chrome (Marina Diner card, Escape close, zero console errors).
- **Target Files:** `public/src/storefront-catalog.js` (new pure module), `public/src/app.js`, `public/index.html`, `public/styles.css`, `tests/storefront-catalog.test.mjs`
- **Scope & Hygiene:** Pure declarative period-appropriate read-only shop menus & window cards for Atlantic Ave & Greenpoint shops wired to `storefront-hours.js` (`resolveStorefrontAvailability`): pressing `E` at an open/closing-soon shop opens a clean read-only window menu card; closed shops show closed state + next opening time (`nextChange`). Strictly read-only (`era:1980s` realm), zero commerce/crypto/payments, zero `storefront.js` duplication.
- **Acceptance Criteria:**
  1. Open/closing-soon storefronts show period menu/catalog cards with `Escape`/close accessibility and focus return.
  2. Closed storefronts clearly display closed status and next opening time from `storefront-hours.js`.
  3. Zero payment/crypto flows and zero mobile horizontal overflow.
- **Verification:** `node --check public/src/storefront-catalog.js public/src/app.js; node --test tests/storefront-catalog.test.mjs tests/storefront-hours.test.mjs tests/*.test.mjs; git diff --check`

### Phase 666 — Visual: In-World Zone & Portal Boundary Visuals
- **Status:** `DONE` (on `overnight/652-659`) — pure `public/src/zone-visuals.js` validates zone/portal data and derives painted threshold stripes (safe green / ring amber) at the shared `Z = -36` boundary, a full arena outline, two period signposts (`SAFE PROMENADE` / `SPARRING RING · OPT IN`) whose posts stay outside the patrol lane with boards above head height, and portal threshold pads with three chevrons on each approach side. Paint is lifted to `y = 0.05` above the asphalt/lane/crosswalk bands and `y = 0.198` above the sidewalk overlay, with every quad wound upward. `world-renderer.js` merges the elements into the static world buffer and the DOM label layer (including label rebuilds). `tests/zone-visuals.test.mjs` covers surface heights, boundary stripes, sign clearance, portal approach sides, determinism, and rejection paths; `tests/world-placement.test.mjs` adds doorway/furniture/people clearance and crosswalk-band assertions.
- **Target Files:** `public/src/zone-visuals.js` (new pure module), `public/src/world-renderer.js`, `tests/zone-visuals.test.mjs`, `tests/world-placement.test.mjs`
- **Scope & Hygiene:** Pure helper derives painted curb/ground line segments, boundary signposts (`SAFE ZONE` vs `SPARRING RING`), and portal threshold chevron/pad geometry from `data.zones` and `data.portals`, avoiding doorways and patrol routes. Wire cleanly into `world-renderer.js` (`y = ASPHALT_TOP + 0.008` / `SIDEWALK_TOP + 0.006` to prevent z-fighting).
- **Acceptance Criteria:**
  1. Safe Promenade vs `back-lot-arena` / `riverfront-ring` (`Z = -36`) shows unmistakable painted threshold markings and period signage.
  2. Portals display clear threshold floor cues in addition to their arch frames.
  3. Zero z-fighting and `tests/world-placement.test.mjs` passes.
- **Verification:** `node --check public/src/zone-visuals.js public/src/world-renderer.js; node --test tests/zone-visuals.test.mjs tests/world-placement.test.mjs tests/*.test.mjs; git diff --check`

### Phase 667 — Logical: Ambient NPC Schedule & Period Greeting Module
- **Status:** `DONE` (on `overnight/652-659`) — pure `public/src/npc-greetings.js` reuses `clockHourFromPhase` (patrol.js) and `getClockPeriod` (companion-context.js) to pick deterministic 1984 Brooklyn lines per day period, NPC state (walking / bench-resting / static resident), and nearest storefront status (open / closing-soon / closed), with zero PII and a 180-character bound. It also exports a pure `findNearbyTalkTarget` for the `2.4m` radius. `app.js` maps patrol states and residents into candidates and offers the lowest-priority `TALK TO A NEIGHBOR` `E` prompt, so cars, doors, inspectables, the newsstand, storefronts, and the sparring ring always win. `tests/npc-greetings.test.mjs` covers periods, determinism, state/storefront variation, proximity boundaries, and rejection paths; verified live in headless Chrome (prompt + greeting, zero console errors).
- **Target Files:** `public/src/npc-greetings.js` (new pure module), `public/src/app.js`, `tests/npc-greetings.test.mjs`
- **Scope & Hygiene:** Pure deterministic, local, zero-PII greeting/bark generator extending `patrol.js` + `clockHourFromPhase` + `storefront-hours.js`: contextual 1984 Brooklyn lines based on time period (`morning` / `afternoon` / `evening` / `night`), NPC state (`walking` vs `resting` on bench vs static resident), and nearest storefront status. Wire lightweight `E` (`TALK`) prompt in `app.js` when facing a nearby resident within 2.4m.
- **Acceptance Criteria:**
  1. Same NPC + clock period + state produces deterministic, period-appropriate greetings with zero PII.
  2. Resting patrol NPCs mention taking a bench break; walking NPCs reflect the street/time.
  3. `TALK` prompt never overrides higher-priority car/door/inspect prompts awkwardly and clears cleanly on walk-away.
- **Verification:** `node --check public/src/npc-greetings.js public/src/app.js; node --test tests/npc-greetings.test.mjs tests/*.test.mjs; git diff --check`

### Phase 668 — Visual: Street Micro-Life & World Personality
- **Status:** `DONE` (on `overnight/652-659`) — both Brooklyn worlds gain a `streetIdentity` (avenue/cross-street blade names plus per-neighborhood awning and trim accents) and `streetDetails` (four asphalt manholes and two curb drain grates). `world-renderer.js` draws corner street-name blades at the crosswalk (poles outside the patrol lane), manhole discs and slatted drain grates lifted just above `ASPHALT_TOP` (`MANHOLE_TOP` 0.038 / `DRAIN_GRATE_TOP` 0.044), tints each world's awnings and adds a storefront trim band from the identity data, and scatters static-buffer drifting autumn leaves animated by shader `activeMotion` type `11` (zero per-frame buffer rebuilds). `tests/world-placement.test.mjs` asserts the details stay on the asphalt clear of cars, the crosswalk band, and doorways, that blade poles clear doorways and the patrol lane, and that the two neighborhoods read differently. Headless Chrome smoke passed for both worlds.
- **Target Files:** `public/src/world-renderer.js`, `public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json`, `public/worlds/era/1980s/nyc/brooklyn/greenpoint.json`, `tests/world-placement.test.mjs`
- **Scope & Hygiene:** Differentiate Atlantic Ave vs Greenpoint visually: corner street-name blade signs (`Atlantic Ave` vs `Greenpoint Ave`), asphalt manhole covers & curb storm-drain grates, distinct storefront awning/trim details, and a lightweight static-buffer shader-animated drifting autumn leaves / paper scraps layer (`activeMotion` type `11`, zero per-frame allocations).
- **Acceptance Criteria:**
  1. Atlantic Ave and Greenpoint feel visually distinct at a glance via corner street blades, drain grates/manholes, and awning accents.
  2. Subtle drifting autumn leaves animate in the vertex shader without per-frame JS buffer rebuilds.
  3. All new poles/fixtures pass `tests/world-placement.test.mjs` with zero doorway/patrol/NPC clipping.
- **Verification:** `node --check public/src/world-renderer.js; node --test tests/world-placement.test.mjs tests/*.test.mjs; git diff --check`

### Phase 669 — Logical: Playable Arcade Cabinet Loop (`arcade-snake.js` + `arcade-cabinets.js`)
- **Status:** `DONE` (on `overnight/652-659`) — pure `public/src/arcade-session.js` composes the existing `arcade-cabinets.js` registry/score store with the `arcade-snake.js` state machine: token spend on start, fixed 180ms tick stepping with a per-call cap, direction queueing, pause/resume, paid restart, clean exit, high-score recording with a bounded local reward loop, and leaderboard access. An `arcade-cabinet` furnishing (Grid Viper, opposite the jukebox) was added to `marina-diner-interior` and `buildInteriorGeometry` with a collider clear of the doorway; `app.js` now resolves interior cabinet interaction and drives an accessible `#arcade-panel` canvas overlay (keyboard + touch D-pad, pause/restart, Escape exit) that routes input away from walking/look and persists the store under `mulyon.arcade.store.v1`. `tests/arcade-session.test.mjs` covers registry, token spend/refusal, ticking/caps, direction rules, pause, score/reward/leaderboard, restart/exit, rejection paths, and diner cabinet placement; verified live in headless Chrome (diner entry → `PLAY GRID VIPER` → painted canvas → pause → Escape, zero console errors).
- **Target Files:** `public/src/arcade-session.js` (new pure module), `public/src/world-renderer.js`, `public/src/app.js`, `public/index.html`, `public/styles.css`, `public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json`, `tests/arcade-session.test.mjs`
- **Scope & Hygiene:** Confirmed `arcade-cabinets.js` (641) and `arcade-snake.js` (642) exist as pure modules without live browser/cabinet wiring. Build pure `public/src/arcade-session.js` bridging cabinet token-cost/leaderboard recording (`arcade-cabinets.js`) with the deterministic Snake state machine (`arcade-snake.js`), add an `"arcade-cabinet"` furnishing mesh inside `marina-diner-interior` (opposite the jukebox, clear of walk paths), and wire a lightweight `#arcade-panel` overlay in `index.html`/`styles.css`/`app.js` with keyboard + touch D-pad controls, pause/restart, and `Escape` exit. Original trademark-free `"Grid Viper"` only; non-gambling local tokens.
- **Acceptance Criteria:**
  1. Player can walk into Marina Diner, approach the arcade cabinet, press `E` to launch `#arcade-panel`, play Snake with keyboard or touch controls, pause/restart, and record local high scores.
  2. Exiting (`Escape`/button) cleanly restores interior movement and focus without pointer-lock or mobile HUD bugs.
  3. Pure `arcade-session.js` passes deterministic tests alongside existing `arcade-cabinets.test.mjs` and `arcade-snake.test.mjs`.
- **Verification:** `node --check public/src/arcade-session.js public/src/world-renderer.js public/src/app.js; node --test tests/arcade-session.test.mjs tests/arcade-cabinets.test.mjs tests/arcade-snake.test.mjs tests/world-placement.test.mjs tests/*.test.mjs; git diff --check`
