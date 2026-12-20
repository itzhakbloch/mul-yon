# Mul-Yon — Multi-Universe

Mul-Yon (מול-יון, “Multi-Universe”) is an open, modular, browser-based and progressively installable 3D virtual multiverse. The project is intended to grow incrementally into a persistent-feeling collection of navigable places, connected across neighborhoods, eras, and user-created worlds. Desktop browsers are the first target, with an architectural path to WebXR/VR headsets, Android, and Apple iOS. Installation and those platform targets are roadmap goals, not features currently claimed as complete.

The project is deliberately built in small, working increments. Its long-term vision spans hundreds of phases: realistic streets and interiors, distinct historical eras, lively citizens and animals, interactive arcades, customizable players and homes, a balanced virtual economy, isolated user-created worlds, and a cost-efficient distributed architecture that uses client devices for local rendering and simulation.

## Current status

- The client uses vanilla ES modules, HTML, CSS, and a custom WebGL 1 renderer.
- The local Node.js server serves the browser client, JSON world definitions, and an MCP-compatible HTTP endpoint.
- The first playable place is a fictional Brooklyn neighborhood in October 1984, with a day/night cycle, procedural brick facades, street furniture, vehicles, people with subtle idle breathing/head motion, wind-swayed tree crowns, a neighborhood dog with a gently wagging tail, and multiple patrolling sidewalk residents along both the west and east sidewalks who walk with alternating limb animation, turn cleanly, pause at endpoints, yield to the player, and steer around doorways and street obstacles. Data-driven street benches provide resting slots, and patrolling residents follow day/night schedule windows with a midday rest period at an assigned bench. Contextual storefront labels are distance-limited and deconflicted on screen. Walk-through destinations include brownstone interiors, a Marina Diner, Empire Barber Shop, record store, laundromat, Corner Pharmacy, and Rosa's Family Grocer.
- World configuration is data-driven JSON. A second Greenpoint neighborhood (with two scheduled patrolling sidewalk residents, a neighborhood dog, and a built-out north block of storefronts) is connected to Atlantic Avenue by walk-through portals in both directions; both transitions have been exercised in the browser.
- Rendering, movement, NPC idle motion, patrolling NPC simulation, and nearby world presentation run locally in the browser. Shared multiplayer, distributed peer synchronization, native installation, and server-authoritative economy services are not implemented yet.
- The companion pillar now includes platform-neutral modules (`public/src/companion.js`, `public/src/companion-context.js`, `public/src/companion-accessibility.js`, and `public/src/companion-proposals.js`), a validated original starter catalog (`public/companions/personas.json`), and focused Node tests. Players can open an accessible companion panel with `C` or the `COMPANION` button, choose among original personas with previews, chat through the deterministic offline scripted adapter, pick suggested prompts, inspect saved exchanges with a latest-window transcript and "Show earlier" pages, edit or delete individual memory entries with confirmation, reset memory per companion, and export or import companion memory as validated versioned JSON with a merge-or-replace preview before applying changes. A plain-snapshot context adapter gives replies the current storefront, interior, landmark, gateway, side of the street, and shared world clock phase, so personas answer time-of-day and location questions with persona-specific small talk and walk-in, interior, and return-exit orientation hints. The panel also returns focus to its opener on close, announces open/close, persona, setting, and cross-tab changes through a persistent live region, supports arrow/Home/End roster navigation, and offers local reduced-motion, text-size, and reply-caption-speed controls. Selection, memory, and accessibility preferences persist locally in versioned browser storage; companion state synchronizes across open tabs through storage events, and quota or unavailable-storage failures surface a persistent panel alert while changes continue in memory and save on recovery. The panel also includes a permissioned companion proposal flow for inventory, purchase, and schedule actions against a clearly labeled local practice ledger (`mulyon.companion.ledger.v1`, separate from world progress): proposals are inert until the player reviews a preview with exact consequences and explicitly confirms, a validator recomputes and checks the expected ledger change, and confirmations, cancellations, rejections, and expirations append audit notes to companion memory. Local-model and remote LLM providers, pinned memory notes, in-world companion avatars, and shared-world companion permissions are not implemented yet.
- The identity foundation now includes a pure mock IrisHash verifier and one-human-one-account duplicate-guard registry (`public/src/iris-verifier.js`): 64-hex derived-hash validation, explicit raw-biometric rejection, a bounded and versioned local registry with safe parse/serialize recovery, and verification states for active, suspended, and closed accounts. Real iris matching and zero-knowledge proofs are not implemented yet.
- The expressive-avatar foundation now includes a pure schema and validator (`public/src/avatar-builder.js`): realistic presets plus declarative custom traits (horns, tail, fangs, ears, wings, claws, scales, antlers, fins, whiskers), accessories, bounded height/scale/palette fields, strict unknown-field rejection, and detached parse/serialize. 3D facial rendering is not implemented yet.
- The phygital storefront foundation now includes a pure catalog and physical-delivery order bridge (`public/src/storefront.js`): validated merchant storefronts and products with stock/weight/delivery metadata, delivery-address validation, and inert purchase proposals created through `companion-proposals.js` for explicit player confirmation. Real payments are not implemented yet.
- The shipping foundation now includes a pure merchant shipping policy and quote calculator (`public/src/storefront-shipping.js`): destination zones, per-service delivery classes, weight-step pricing, transit-day ranges, basket inventory aggregation with stock and weight limits, free-shipping thresholds, and deterministic UTC business-day delivery windows. Carrier integrations and live rates are not implemented yet.
- The real-world map foundation now includes a pure pluggable provider contract (`public/src/map-provider.js`): validated provider descriptors with capability/attribution metadata, an always-available offline procedural default, subpath-safe tile URL rules, geo-anchor tangent-plane meters, and slippy XYZ tile mapping. Network tile streaming and 3D rendering are not implemented yet.
- Spatial accessibility now includes a pure bilingual description builder (`public/src/spatial-descriptions.js`): English/Hebrew storefront and avatar descriptions with explicit LTR/RTL direction, bidi isolation for embedded names, Hebrew labels for every avatar trait and accessory, and bounded input validation. Live screen-reader wiring is not implemented yet.
- The account foundation now includes a pure profile and session store (`public/src/account-store.js`): IrisHash-verified profiles, validated expressive avatars, bounded local profile capacity, expiring sessions, safe parse/serialize recovery, and immutable state transitions with zero DOM or network access. Browser persistence and UI are not implemented yet.
- The arcade foundation now includes a pure cabinet registry and local high-score/token store (`public/src/arcade-cabinets.js`) plus a deterministic seeded Snake state machine (`public/src/arcade-snake.js`) with collision, scoring, pause/exit, and full-board win handling. Playable cabinets, rendering, and input handoff are not implemented yet.
- The world-zone foundation now includes a pure safe/combat boundary evaluator (`public/src/zone-rules.js`): versioned zone documents with bounded rectangular bounds and unique ids, safety-first overlap resolution, combat arenas with consent text and respawn points outside their bounds, and combat permission that requires both participants in the same arena and explicitly opted in. Server-authoritative combat and in-world zone rendering are not implemented yet.
- The semantic-input foundation now includes a pure action mapper (`public/src/semantic-input.js`): versioned keyboard/touch/gamepad/XR binding maps with conflict-free validation, radial deadzone clamping for analog axes and sticks, and deterministic snapshot resolution into semantic action values plus a normalized movement vector. Browser device wiring is not implemented yet.
- The storefront-hours foundation now includes a pure opening-hours and time-zone evaluator (`public/src/storefront-hours.js`): validated weekly schedules with per-day windows, date exceptions, IANA time zones, and deterministic open/closing-soon/closed states with the next wall-clock transition. Live storefront lighting, staffing, and UI are not implemented yet.
- The prop-inspection foundation now includes a pure inspectable prop and shelf metadata validator (`public/src/prop-inspector.js`): versioned prop/shelf documents with cross-referenced shelf slots, inspect distance and object bounds, pitch/yaw rotation limits with snapping, a safe home return anchor, and accessibility labels. In-world pickup and rotation rendering are not implemented yet.
- The media-preferences foundation now includes a pure viewer preference and disclosure module (`public/src/media-preferences.js`): versioned/resettable locale, caption, dubbing, speech-synthesis consent, and disclosure-level preferences, plus a bounded adaptation disclosure formatter that reports attribution, adapted references with rationales, and preserved protected facts/names under rights gating. Theater UI wiring is not implemented yet.
- The world-registry foundation now includes a pure registry and portal validator (`public/src/world-registry.js`): root registry and realm-manifest schema checks, explicit `real-world`/`era`/`fiction` realm typing, world id/path/alias resolution, and typed portal target validation without network access. Live world streaming and portal transitions remain in the browser shell.
- Mobile touch controls now ship in the browser shell: `public/src/mobile-controls.js` tracks one movement-joystick pointer and one look-drag pointer with the shared `semantic-input.js` deadzone math, and `public/src/app.js` shows a left joystick (drag-to-edge sprint) and right look pad only on coarse-pointer/touch devices, using `touch-action: none`, `100dvh`, and safe-area insets while leaving desktop pointer-lock, menu, and contextual-prompt flows unchanged.
- Cultural and humor-adaptive media localization is a core roadmap pillar (phases 621–650): cue-point JSON adaptation tracks, regional cultural variant tracks, creator/studio opt-in rights and micro-licensing hooks, and an in-theater/screen variant switcher. The first pure layers are implemented: `public/src/media-rights.js` (versioned rights manifests with creator/studio consent, approved locales/adaptation kinds, revocation state, and default-deny evaluation), `public/src/media-tracks.js` (versioned cue-point tracks with timing/order/tag/size validation, optional per-cue adaptation policies, and safe parsing/serialization), `public/src/media-adaptation-policy.js` (adaptable cultural references with required rationales separated from protected story facts and names), `public/src/media-locale.js` (rights-first locale/region resolution with `"Not adapted for your region"` original fallback and manifest/media-id verification), `public/src/media-timeline.js` (deterministic cue-timeline player state with play/pause/seek, playback rate, and cue-boundary track switching), and original creator-opt-in demo fixtures under `public/media/` (manifest plus original en-US, Hebrew/Israel Hanukkah-adapted he-IL, and Mexican Spanish es-MX tracks, plus the original-in-world theater clip (`en-US`) with regional (`he-IL`), plus `public/src/media-captions.js` (pure RTL/BiDi-safe subtitle/caption rendering with reading-speed limits, speaker labels, transcript export, and original-text fallback when a regional cue or font is unavailable), and `public/src/media-speech.js` (opt-in local speech preview for dubbing cues: explicit consent only, per-cue known voice metadata via an allowlist with no voice cloning, and graceful subtitle fallback), and `public/src/media-session.js` (pure playback/caption/speech session orchestrator that wires the theater fixture into one deterministic state). Subtitle/caption rendering UI, theater screen integration, and server-side licensing services are not implemented yet.
- **Entry points:**
  - `public/launcher.html` — English-only 3D floating-slab Launcher Hub (`lang="en"`, `dir="ltr"`, `translate="no"`, zero language toggle) with 6 modules: **Multiverse 3D** (`./index.html`), **Shops** (empty state with merchant onboarding placeholder), **Games** (lists 5 standalone games: `Grid Viper`, `Neon Alley`, `Court Rally`, `Signal Bastion`, and `Harbor Tiles`), **Maps** (present-day real-world empty state), **Learning Zone** (empty state), and **Media** (empty state).
  - `public/games/grid-viper.html` — standalone direct-play 2D `Grid Viper` (zero WebGL, wraps `public/src/arcade-session.js` / `public/src/arcade-cabinets.js`).
  - `public/games/neon-alley.html` — standalone direct-play 2D `Neon Alley` (zero WebGL, wraps `public/src/arcade-maze.js` / `public/src/arcade-maze-session.js`).
  - `public/games/court-rally.html` — standalone direct-play 2D `Court Rally` (zero WebGL, muted by default, wraps `public/src/arcade-rally.js` / `public/src/arcade-rally-session.js`).
  - `public/games/signal-bastion.html` — standalone direct-play 2D `Signal Bastion` (zero WebGL, muted by default, wraps `public/src/arcade-bastion.js` / `public/src/arcade-bastion-session.js`).
  - `public/games/harbor-tiles.html` — standalone direct-play 2D `Harbor Tiles` (zero WebGL, muted by default, wraps `public/src/arcade-blocks.js` / `public/src/arcade-blocks-session.js`).
  - `public/games/play.html` — sandboxed drop-in game loader host (`<iframe sandbox="allow-scripts">`, no `allow-same-origin`, normalizes catalog targets to `./<name>.html`).
  - `tools/validate-game.mjs` — zero-dependency CLI validator for standalone drop-in games (see [`docs/STANDALONE_GAMES_GUIDE.md`](./docs/STANDALONE_GAMES_GUIDE.md)).
  - `public/index.html` — 3D Multiverse shell (vanilla ES modules, HTML, CSS, custom WebGL 1 renderer).
- **Split renderer & app orchestration:** `public/src/world-renderer.js` delegates across 7 modules under `public/src/renderer/`; `public/src/app.js` delegates across controllers under `public/src/app/` (`arcade-panel.js`, `audio-bridge.js`, `avatar-panel.js`, `education-panel.js`, `home-editor-panel.js`, `input-controller.js`, `interaction-anchors.js`, `interaction-controller.js`, `moderation-panel.js`, `theater-panel.js`, `ui-panels.js`, `world-travel.js`).
- **Opt-in physics adapter & spatial-audio pillar:** `public/src/core/physics-adapter.js` wraps the frozen zero-dependency kernel in `public/src/experimental/physics/`. The `spatial-audio` pillar lives under `public/src/pillars/spatial-audio/` (`init`/`update`/`dispose`, merged from `feat/hub-and-pillars`). The `events` pillar was removed/excluded per owner directive; `education`, `moderation`, and `home-editor` pillars remain intact.
- **Ocean/space expansion atlas (11 worlds):** `public/worlds/real-world/manifest.json` (6 worlds) and `public/worlds/fiction/manifest.json` (5 worlds) register alongside the 2 Brooklyn `era` worlds (13 total), paired with `public/src/expansion-registry.js` and the pure modules under `public/src/{camera,vehicles,biomes,expansion-meshes,expansion-systems}/`. WebGL rendering for ocean/space worlds is pending; `#menu-panel` and `public/src/app/world-travel.js` gate ocean/deep-sea/space entries until those rendering passes land.
- **Verified tests:** 97 test files, 652/652 tests passing (`node --test tests/*.test.mjs`).
- Desktop browser play is the only implemented target. Installable/PWA delivery, WebXR/VR, Android, iOS, multiplayer, user accounts, and production-grade photorealistic assets are roadmap goals, not existing capabilities.
- Read [`STATUS.json`](./STATUS.json) for the authoritative state, completed work, design decisions, resolved issues, and immediate next task.

## Core Philosophy

**Presence over gaming, phygital over pure virtual.** Mul-Yon is not a game and is not built for direct profit extraction: no pay-to-win mechanics, no speculative virtual land, and no manipulative ad loops. It is a persistent, living place simply to be — a platform that blends realistic everyday life with virtual freedom.

**One-Human-One-Account identity (Iris Biometric Roadmap).** Account creation is designed around privacy-preserving iris scan verification (IrisHash / zero-knowledge proof of unique personhood, compatible with open-source iris recognition pipelines), so that one real human equals one account. This eliminates bots and multi-account abuse without storing raw biometric images. The implementation path is staged: a local dev/mock verifier adapter first, pluggable into real iris-verification hardware and SDKs later.

**Unrestricted expressive avatars.** Once identity is verified, every user has complete freedom to craft their avatar however they choose: a realistic likeness of themselves, curated default models, or fantastical/stylized features (horns, tails, fangs, custom accessories) with zero judgment.

**Real-world storefronts and delivery.** Merchants and creators can open walkable 3D storefronts that look and feel like stepping into a real physical shop, where users browse spatial shelves and purchase real physical goods delivered to their door. This real-world purchasing flow is explicitly linked to the Companion Proposals & Canonical Ledger safety architecture: every real-world order requires explicit user confirmation, transparent pricing, and an immutable audit entry.

### Strict separation of realms: real world vs. imagined and era worlds

Mul-Yon never mixes contemporary (2000 and later) real-world geography with fantasy or historical settings inside one realm. Every world is modular and strictly typed by a `realmType`:

- **`real-world`** realms are contemporary, geography-anchored exploration spaces tied to real coordinates, addresses, and merchant locations. Real-world map tiles, satellite context, and physical delivery belong only here.
- **`era`** realms recreate a specific period (for example 1980s Brooklyn) with period architecture, technology, language, and rules. They are clearly labeled as imagined recreations, not current geography.
- **`fiction`** realms are openly fantastical places with their own physics, cultures, and visual language.

Travel between realms is always explicit and labeled. No real-world geometry, address, or merchant anchor may leak into an era/fiction world, and no historical or fictional geometry may be presented as the current real world. This keeps reality and imagination distinct while still letting someone explore the real world from home.

### Decentralized power and compute ideal

The long-term infrastructure vision is distributed compute and energy across community nodes, supported by only a compact central coordination hub, rather than massive centralized hyperscale data centers. Players' devices render and simulate what they see; community-operated nodes absorb regional simulation, media caching, and ambient world work; the hub coordinates identity uniqueness, rights authorization, and shared-state validation. Contributions stay consent-based, measurable, resource-bounded, and safe to decline. Central services must never become the rendering or simulation bottleneck.

### Cultural preservation and anti-monoculture media

In-world virtual media, including short-form video feeds, theater tracks, captions, and dubbing, adapts dynamically to each viewer's specific cultural context and diversity. The goal is to preserve local languages, humor, holidays, idioms, and traditions instead of flattening everyone into one global monoculture. Adaptation remains rights-first and creator-opt-in: protected story facts and names are preserved, every changed reference carries a rationale, and viewers can see what was adapted and why. There is no single global default; regional variants coexist and stay attributable.

### Combat zones vs. protected non-combat safe zones

The world follows an explicit spatial ruleset. Designated **combat districts** permit player-vs-player combat and elimination from that zone, while public squares, homes, storefronts, schools, theaters, transit stops, companion spaces, and other civil locations are enforced as strict **Non-Combat Safe Zones**. Zone type is declarative world data, never a client toggle. Entering a combat zone shows clear signage and requires opt-in; elimination removes the player from the zone and respawns them outside it. Hostile NPC encounters stay bounded to their own challenge spaces and may not target players inside safe zones. Once shared multiplayer exists, zone enforcement and combat outcomes are server-authoritative.

### Proportional timed moderation

Community enforcement works together with one-human-one-account identity. Moderation uses transparent, proportional **timed suspensions** (for example one week or one month) with a stated reason, an evidence summary, an appeal path, and automatic expiry, rather than arbitrary opaque shadowbans. Urgent temporary holds for imminent harm are short, reviewed, and clearly disclosed. Every action is auditable without exposing private account or biometric data, and the identity layer proves uniqueness without publishing who a person is.

## Vision and core pillars

### A living multiverse across eras

Create linked streets, neighborhoods, buildings, museums, schools, restaurants, shops, vehicles, people, and animals such as dogs. Worlds will span the 1970s, 1980s, 1990s, 2000s, and later eras, with distinct architecture, sound, lighting, local stories, and daily rhythms. Cross-era travel should feel like visiting places in one coherent multiverse rather than loading unrelated demos.

### Real-world geography and virtual presence

Beyond fully procedural neighborhoods, Mul-Yon is designed to bridge real-world geography with virtual presence. Users and local merchants should be able to anchor storefronts, streets, and gathering spaces to real-world locations, so that a shop, venue, or meeting place exists both somewhere on Earth and somewhere in the multiverse. This is a long-term direction, not a current capability.

The world layer is intended to stay provider-neutral: it can consume real-world 3D map tile standards such as Google Maps Photorealistic 3D Tiles (subject to API licensing, terms, and permissions) as well as open geographic datasets like OpenStreetMap and Overture Maps. Procedural 1980s-style neighborhoods remain the self-contained default that works with no external service; real-world tiles are an optional geographic backdrop, and anchoring a place to a real location always requires explicit owner consent, transparent coordinates, and the same confirmation and audit rules as other real-world actions.

### Playable arcades

Build 1980s-style arcades in which players can approach and directly control cabinets and consoles. A reusable arcade subsystem will support screen rendering, input handoff, several original mini-games, local high scores, tokens, and redeemable prizes. Games and cabinets should be defined as modular data rather than embedded in the world renderer.

### Live music, concerts, and cinema premieres

Create venues, stages, and theaters where players can attend historically themed performances and screenings with spatial audio, stage lighting, crowds, and a shared sense of occasion. A licensed Elvis concert or a premiere screening of *Fiddler on the Roof* are aspirational examples only: use those works, recordings, performances, names, and likenesses only after the required rights are documented. Begin with public-domain or otherwise rights-cleared material and original productions. Design explicit attribution, creator and rights-holder participation, licensing review, and auditable revenue/token-sharing or payment pathways before commercial media is offered.

### Cultural and humor-adaptive media localization

When players watch videos, cinema screenings, or live performances inside Mul-Yon—such as an American film or show—the media layer should adapt more than language, subtitles, or dubbing. It should localize cultural references, holidays, and humor to the viewer's locale and culture while preserving the creator's story and intent. For example, a Christmas joke or reference in the original track can dynamically adapt to Hanukkah in a Hebrew/Israel variant, or to another culturally relevant local reference elsewhere. Every adaptation must be explicit, reviewable, and attributable rather than an invisible rewrite.

Localization must be built with strict respect for copyright and creator consent:

- **Rights-first defaults:** start with public-domain, original, or creator-opted-in media. Each media manifest records rights-holder identity, license or consent status, approved locales and adaptation kinds, attribution text, and revocation state. Default deny applies when rights or adaptation approval is missing.
- **Creator/studio approval flags:** cultural adaptation is opt-in per media item and per regional variant. Creators and studios can approve, reject, or revoke a variant, and players can see which references were changed and why.
- **Micro-payment and licensing hooks:** regional variants can be funded by creators/studios or earn revenue through per-adaptation micro-payments, token sharing, or licensing fees. All money/token movements are previewed with explicit confirmation and validated server-side with idempotent, auditable ledger entries; browser code never mints value or holds secrets.
- **Decoupled cue-point tracks:** adaptation data lives in versioned JSON tracks separate from media assets and the player client. Tracks pair the original timeline with regional cultural variants, subtitle/dub cue text, timing, rights metadata, and creator approval flags so lightweight client devices can switch playback variants and render captions locally without heavy central server rendering.
- **Respectful adaptation:** protected story facts, names, and attribution stay intact unless the creator explicitly allows a change. Adapted humor and holiday references carry a short rationale and pass safety checks against stereotypes, unapproved brand insertions, and erasure of meaningful context.

### Player identity, ownership, and economy

In line with the core philosophy above: identity follows the One-Human-One-Account model, avatars are unrestricted once identity is verified, and the real-world storefront flow reuses the Companion Proposals & Canonical Ledger confirmation rules.

Allow players to customize their avatar, appearance, home, and inventory. A transparent in-world currency and token system can support functional high-value items such as specialized vehicles and aircraft. Purchases, rewards, and progression must be server-authoritative before multiplayer or shared economies are introduced. Combat items, if added, will be fictional game mechanics with clear balancing and safety boundaries, not real-world weapon simulations.

### Education & Living Campuses

Mul-Yon is also a place to learn: a living campus layer where schools, universities, libraries, laboratories, workshops, and study halls are walkable places rather than menus. Educational access is open and non-commercial by default.

- **Lifelong, multi-disciplinary learning:** walkable schools, universities, science laboratories, libraries, vocational and maker workshops, and quiet study halls serve learners of all ages across arts, sciences, trades, languages, and civic life.
- **Experiential and realm-aware learning:** interactive 3D simulations, hands-on science and engineering experiments, language-immersion neighborhoods, historical field trips inside `era` realms (strictly labeled as reconstructions), and real-world museum or cultural excursions inside `real-world` realms. Reality and fiction are never blurred; each lesson states which realm it is in.
- **Socratic AI companion tutoring:** personal companions act as patient, age-appropriate study guides: explaining concepts, running interactive drills, asking guiding questions, and adapting to the learner's pace. They do not do homework for the learner, and they never access private student records without explicit consent.
- **Culturally and linguistically localized curricula:** lessons, lectures, captions, and interactive materials adapt to each learner's language and cultural context through Mul-Yon's rights-first media and caption localization layer, while preserving factual and scientific accuracy. Protected facts and names stay intact.
- **Safe, private, accessible campuses:** every campus, classroom, library, and study hall is a protected Non-Combat Safe Zone with full screen-reader and caption accessibility, visible educator attribution, and privacy-preserving progress tracking. The system is planned as an isolated pillar under `public/src/pillars/education/` with its own manifest, isolated state, tests, and lifecycle adapter.

### Private player-created spaces

Provide modular tools for players to assemble rooms and worlds from safe, validated definitions. Private creations must be isolated from shared worlds, permissions must be explicit, and loading or editing a user space must not mutate global world state or destabilize another player's experience.

### Dynamic characters and animals

Populate streets with citizens who walk, work, rest, converse, and follow believable schedules. Add animals such as dogs with natural movement and non-disruptive interactions. Add patrolling sidewalk residents who walk back and forth along defined routes with leg-cycle animation, pause at endpoints, and avoid blocking building entrances. Later, optional hostile NPCs can create game challenges using readable, bounded threat and aggro behavior; the shared world must remain safe and predictable for players who do not opt into combat.

### Personal AI agents and selectable Mul-Yon-style companions

Every player will eventually have a personal AI assistant and companion that travels with them across worlds. Players should be able to choose from a roster of original companion personas inspired by the Mul-Yon-style companion concept: distinct characters with their own personality, voice, dialogue style, memories, roles, and visual presence. Companions can help navigate worlds, explain landmarks and quests, manage inventory and daily schedules, give hints in arcades, and keep the player company across universes.

Companion behavior must remain modular and privacy-conscious:

- **Data-driven personas:** persona cards live in versioned JSON with stable IDs, appearance references, personality traits, speech style, voice settings, greeting/quest/arcade vocabulary, permission defaults, and content-safety boundaries. Persona definitions contain declarative data, never executable scripts.
- **Pluggable AI adapters:** a narrow, platform-neutral adapter interface defines chat, memory, and tool/permission requests. Local on-device models and remote providers such as Gemini or other LLM backends can be added behind it without changing world, NPC, or UI code. Providers are optional, user-selectable, and degrade gracefully to scripted offline responses when unavailable.
- **Local-first companion state:** the companion's presentation, animation, nearby hints, and draft conversation state run on the player's device. Shared or valuable effects—purchases, inventory mutations, quest rewards, token transfers—must be proposed through explicit permissioned tools and validated by the authoritative service before commit.
- **Memory and consent:** memories are stored in explicit, inspectable, per-companion records with retention controls and clear user reset/export options. Companions never receive secrets or credentials, and remote providers only receive the minimum context the player consents to share.
- **In-world presence:** companions have a visible avatar, follow or lead behavior, spatial voice/caption presentation, non-blocking pathing, and accessible text alternatives so they do not impede movement or exclude players without audio.
- **Safety and provenance:** all companion names, personas, voices, and likenesses must be original or properly licensed. Companion advice is clearly fictional guidance, content is age-appropriate by default, and moderation, reporting, and abuse limits apply before shared or public interactions.

## Cross-platform architecture without premature packaging

Plan for desktop, 3D headsets, Android, and Apple iOS from the start, but do not add native wrappers or platform packaging until a tested capability requires them. Keep these shared systems independent of platform-specific screens and native APIs:

- **World definitions and simulation:** stable JSON schemas, world state, movement, collision, NPC behavior, portals, and world transitions.
- **Companion personas and AI adapters:** JSON persona definitions, versioned adapter contracts for local/pluggable LLM backends, memory records, and permission/tool interfaces independent of DOM, platform, or provider.
- **Media localization tracks:** versioned cue-point JSON adaptation tracks and media rights manifests independent of the WebGL renderer, platform player, and payment provider, so clients can select regional variants, render subtitles/dubbing cues, and display attribution locally while rights and licensing stay server-validated.
- **Player and economy state:** identity, inventory, currency, ownership, and persistence interfaces.
- **Input:** semantic actions such as `moveForward`, `interact`, and `turn`; translate keyboard, mouse, touch, gamepad, and XR controllers through platform adapters.
- **Presentation:** desktop HUD, mobile touch UI, and headset spatial UI are adapters over shared state, not places to duplicate game rules.
- **Capabilities:** detect rendering, storage, audio, input, and XR support at runtime and provide safe fallbacks.

The current implementation is a browser-only prototype. Keep future platform-specific modules behind narrow interfaces so native packaging can be evaluated later without coupling world JSON or NPC logic to a particular operating system.

## Distributed client compute and trust boundaries

The long-term cost model is client-first: each player's device should render its view, simulate nearby ambient NPCs and objects, handle the local inventory view, run personal rooms, and process local presentation. Central services should coordinate only the shared data that requires coordination, rather than rendering scenes or continuously simulating every player's surroundings.

Distributing work across clients must not turn a player's device into a trusted authority. Treat local results as provisional when they affect other players or valuable state:

- Keep movement, animation, distant ambience, personal-room previews, and other low-risk presentation work local.
- Keep personal inventory presentation and private-room editing responsive on-device; validate ownership and any shared save on the appropriate service.
- Use interest management, bounded update rates, and level-of-detail simulation so each client processes only the nearby world at the fidelity its device can sustain.
- Keep account identity, ownership, currency, token payouts, purchases, and contested shared outcomes behind server validation. Clients may predict presentation but cannot mint value or unilaterally commit shared state.
- Version simulation inputs and world data; define reconciliation, conflict handling, and safe fallbacks before introducing peer-to-peer or edge synchronization.
- Validate all client and peer messages as untrusted input. Apply rate limits, payload limits, replay protection, and privacy-conscious retention at synchronization boundaries.
- Prefer declarative JSON content over executable user-world code. Any future optional compute-sharing must be consent-based, resource-bounded, isolated, auditable, and safe to decline.

This is an architectural direction, not a claim that the prototype currently shares compute or synchronizes clients. Measure server bandwidth, device load, battery, thermal behavior, and fairness before choosing a distributed protocol.

## Architecture

### Runtime flow

1. `server.js` serves `public/launcher.html` (English-only 3D Launcher Hub), `public/games/{grid-viper,neon-alley,court-rally,signal-bastion,harbor-tiles,play}.html`, `public/index.html`, styles, client modules, and JSON world files; it also exposes `/health` and the local MCP endpoint. Static MIME mapping lives in `server-content-types.js`.
2. `public/src/app.js` orchestrates startup, movement, collisions, portals/interiors, and the animation loop via `public/src/app/{arcade-panel,input-controller,interaction-controller,ui-panels,world-travel}.js`, wiring `public/src/world-renderer.js` (facade over `public/src/renderer/*.js`), `public/src/patrol.js` (pure patrol/bench/schedule simulation), and `public/src/companion-ui.js` (companion panel DOM, storage sync, accessibility, and proposals UI). `public/src/app/ui-panels.js` and `public/src/app/world-travel.js` gate unrendered `ocean`/`deep-sea`/`space` worlds until WebGL rendering passes are wired.
3. World definitions describe the spawn, movement bounds, street, buildings, walk-in interiors, people, vehicles, furniture, lighting cycle, and portals. Interior definitions can customize doorway width, floor pattern, partitions, wall art, and furnishings.
4. The client owns movement, collision checks, scene transitions, labels, and rendering. Per-vertex animation metadata and a time uniform drive subtle NPC, foliage, and dog motion in the world shader without rebuilding static meshes. Storefront labels are filtered by distance and view, then prioritized by proximity to avoid screen overlap. Future clients should own local presentation and nearby simulation; central services must validate shared economy and ownership changes. Exterior labels and unrelated interaction hints are hidden while inside. World content belongs in data wherever practical; reusable rendering and interaction behavior belongs in JavaScript modules.
5. The companion panel loads the validated persona catalog and uses the deterministic offline adapter in `public/src/companion.js`. `public/src/companion-context.js` converts a plain snapshot of the active world, player position, active interior, and shared clock phase/daylight into normalized place, nearby, landmark, gateway, and time context; it has no DOM or storage dependencies, and the panel never reads world UI. Personas may declare optional orientation templates (`{name}`, `{side}`, `{world}`, `{label}` only) and per-period time small talk, with safe fallbacks when older persona definitions omit them. Persona selection and per-companion exchanges are stored under the versioned `mulyon.companion.store.v1` local-storage key, with inspect, edit, single-entry delete, reset, export, and import controls. Imports accept only the versioned `mulyon.companion-memory` JSON format for the currently selected companion, show a merge-or-replace preview with counts, and leave memory untouched until confirmed. Long conversations show the latest 10 entries by default with a "Show earlier" page control, and storage events synchronize selection and memory across open tabs. If local storage cannot be read or written (including quota exhaustion), the panel shows a persistent alert, reports that changes are kept for this tab only, and commits the in-memory state on the next successful save. The panel is available from the welcome screen and during play; opening it while playing releases pointer lock without dropping the player back to the welcome screen. Accessibility preferences live under `mulyon.companion.accessibility.v1` and are normalized by the pure `public/src/companion-accessibility.js` module: reduced motion disables panel/shell transitions and reply reveal, text size scales companion text across compact/standard/large, and caption speed reveals companion replies progressively at instant/fast/normal/slow rates while keeping the full reply immediately available to screen readers. The panel returns focus to its opener on close, uses a persistent polite live region for open/close, persona, setting, and cross-tab announcements, supports arrow/Home/End focus movement with roving tabindex in the roster, moves focus to the import confirm control when a preview opens, and resets malformed or future preference versions to safe defaults. `public/src/companion-proposals.js` defines declarative inventory, purchase, and schedule proposals (`proposal:inventory`, `proposal:purchase`, and `proposal:schedule` are confirmation-required tools and cannot be default tools), a versioned local practice ledger with safe default fallbacks, preview summaries and consequences, confirmation/cancellation/expiry states, and a `confirmCompanionProposal` step that requires an explicit `{ confirmed: true, proposalId, kind }` confirmation plus a validator returning an approved independent ledger copy that must match recomputed invariants before anything changes. Preview cards show pending status, exact token/inventory/schedule consequences, and block confirmation when validation rejects (for example insufficient tokens or schedule conflicts); replaying a resolved proposal is rejected, source ledger/proposal objects remain unmodified on success and failure, and audit text is appended to companion memory as a "Note" entry. The practice ledger persists under `mulyon.companion.ledger.v1`, synchronizes across tabs, resets on storage clear, and never represents shared-world economy state.
6. Browser controls use WASD or arrow keys to move, Shift to move faster, and mouse look under pointer lock (or click-drag look when pointer lock is unavailable). `E` triggers the contextual interaction prompt, `C` toggles the companion panel, `M` toggles the menu drawer, `H` hides or shows the top and bottom HUD, and `Escape` closes the active panel or leaves the world. On touch/coarse-pointer devices only, the shell adds a left movement joystick (push to the edge to sprint), a right look joystick, the tappable `#interaction-prompt`, and the compact `#menu-button`; desktop keeps the pointer-lock/`#resume-look-button` flow and shows no touch HUD. Future platform adapters will map desktop, touch, gamepad, and XR inputs to the same semantic actions.

### Project layout

```text
.
├── .gitignore
├── AGENTS.md                     # Persistent agent/contributor rules
├── ARCHITECTURE.md               # Repo map, subsystem contracts, milestones, next tasks
├── CLA.md                        # Contributor license agreement (draft template)
├── CONTRIBUTING.md               # Contribution workflow and legal notes
├── LICENSE                       # PolyForm Noncommercial 1.0.0
├── PROMPTS.md                    # Session/prompt notes
├── README.md                     # Vision, architecture, onboarding, living roadmap
├── STATUS.json                   # Machine-readable project state and next task
├── THIRD_PARTY_LICENSES.md        # Third-party license register
├── server.js                     # Node.js static HTTP and MCP-compatible server
├── server-content-types.js       # Static MIME type map helper
├── tools/
│   └── validate-game.mjs         # Zero-dependency CLI validator for standalone drop-in games
├── .github/
│   ├── PULL_REQUEST_TEMPLATE.md
│   └── workflows/
│       └── main.yml
├── docs/
│   ├── EXPANSIONS_DESIGN.md      # Ocean/space expansion design and integration status
│   ├── HUB_AND_PILLARS_DESIGN.md # English-only Launcher Hub, 5 standalone games, and pillars
│   ├── STANDALONE_GAMES_GUIDE.md # Authoring guide for drop-in standalone games
│   ├── WORLD_AUTHORING.md        # Declarative world authoring guide
│   └── physics-lab/              # Frozen physics kernel notes and verification logs
├── tests/                        # 97 Node test files (652 passing tests)
│   ├── account-store.test.mjs
│   ├── alley-dressing.test.mjs
│   ├── app-*.test.mjs            # 8 browser-panel, audio-bridge, menu link & hygiene tests
│   ├── arcade-*.test.mjs         # 12 arcade engines, sessions, cabinets, maze & hygiene tests
│   ├── avatar-builder.test.mjs
│   ├── car-controller.test.mjs
│   ├── companion.test.mjs
│   ├── door-transitions.test.mjs
│   ├── expansions-*.test.mjs     # 18 expansion simulation, mesh, world & integration tests
│   ├── field-journal.test.mjs
│   ├── hub-*.test.mjs            # 6 Hub registry, router, English-only & static tests
│   ├── iris-verifier.test.mjs
│   ├── map-provider.test.mjs
│   ├── media-localization.test.mjs
│   ├── media-preferences.test.mjs
│   ├── mobile-controls.test.mjs
│   ├── module-registry.test.mjs
│   ├── night-lighting.test.mjs
│   ├── npc-greetings.test.mjs
│   ├── physics-*.test.mjs        # 12 physics lab and opt-in bridge adapter tests
│   ├── pillar-education.test.mjs
│   ├── pillar-home-editor.test.mjs
│   ├── pillar-moderation.test.mjs
│   ├── pillar-spatial-audio.test.mjs
│   ├── procedural-textures.test.mjs
│   ├── prop-inspector.test.mjs
│   ├── sample-fixtures.test.mjs
│   ├── semantic-input.test.mjs
│   ├── sparring-ring.test.mjs
│   ├── spatial-descriptions.test.mjs
│   ├── split-app.test.mjs
│   ├── split-renderer.test.mjs
│   ├── storefront-catalog.test.mjs
│   ├── storefront-hours.test.mjs
│   ├── storefront-shipping.test.mjs
│   ├── storefront.test.mjs
│   ├── street-backdrop.test.mjs
│   ├── ui-menu.test.mjs
│   ├── validate-game.test.mjs
│   ├── server-content-types.test.mjs
│   ├── world-interactions.test.mjs
│   ├── world-placement.test.mjs
│   ├── world-registry.test.mjs
│   ├── world-validator.test.mjs
│   ├── zone-rules.test.mjs
│   └── zone-visuals.test.mjs
└── public/
    ├── launcher.html             # English-only 3D floating-slab Launcher Hub (6 modules)
    ├── launcher.css              # Extruded 3D slab styles and starfield layout
    ├── index.html                # 3D Multiverse shell, HUD, controls, dialogs
    ├── styles.css                # Interface and overlays
    ├── texture-preview.html      # Standalone procedural-texture preview page
    ├── games/
    │   ├── grid-viper.html       # Standalone direct-play 2D Grid Viper (zero WebGL)
    │   ├── neon-alley.html       # Standalone direct-play 2D Neon Alley (zero WebGL)
    │   ├── neon-alley.css        # Standalone Neon Alley styles
    │   ├── neon-alley-main.js    # Standalone Neon Alley 2D canvas loop and input
    │   ├── court-rally.html      # Standalone direct-play 2D Court Rally (zero WebGL, muted default)
    │   ├── court-rally.css       # Standalone Court Rally styles
    │   ├── court-rally-main.js   # Standalone Court Rally 2D canvas loop and input
    │   ├── signal-bastion.html   # Standalone direct-play 2D Signal Bastion (zero WebGL, muted default)
    │   ├── signal-bastion.css    # Standalone Signal Bastion styles
    │   ├── signal-bastion-main.js # Standalone Signal Bastion 2D canvas loop and input
    │   ├── harbor-tiles.html     # Standalone direct-play 2D Harbor Tiles (zero WebGL, muted default)
    │   ├── harbor-tiles.css      # Standalone Harbor Tiles styles
    │   ├── harbor-tiles-main.js  # Standalone Harbor Tiles 2D canvas loop and input
    │   ├── play.html             # Sandboxed drop-in game loader (allow-scripts only)
    │   ├── play.css              # Sandboxed loader styles
    │   └── play-host.js          # Sandboxed loader allowlist, normalization & message validation
    ├── companions/
    │   └── personas.json         # Versioned original companion persona catalog
    ├── media/
    │   ├── rights/
    │   │   ├── brooklyn-corner-rights.json # Original demo rights manifest (creator opt-in)
    │   │   └── theater-corner-rights.json # Original-in-world theater clip rights manifest (creator opt-in)
    │   └── tracks/
    │       ├── corner-lights-original-en-us.json    # Original en-US cue-point track
    │       ├── corner-lights-regional-he-il.json    # Hebrew/Israel regional adaptation track
    │       ├── corner-lights-regional-es-mx.json    # Mexican Spanish regional adaptation track
    │       ├── theater-original-en-us.json    # Original en-US theater clip track
    │       └── theater-regional-he-il.json    # Hebrew/Israel regional adaptation track for the theater clip
    ├── src/
    │   ├── app.js                # Lean orchestrator delegating to public/src/app/*
    │   ├── app/                  # Browser controllers, pillar panel adapters & interaction-anchors.js
    │   ├── world-renderer.js     # WebGL 1 facade delegating to public/src/renderer/*
    │   ├── renderer/             # 7 WebGL shader, geometry, interior, actor, lighting & scene modules
    │   ├── hub/                  # 8 pure Hub modules (registry, router, English-only i18n, games/shops/maps/media, commerce)
    │   ├── hub-ui/               # 5 Hub UI modules (main, grid-viper-host, starfield-3d, tilt-3d, storage-safe)
    │   ├── procedural-textures.js # DOM-free procedural Canvas texture recipes and cache registry
    │   ├── companion-ui.js       # Companion panel DOM, chat/memory/import-export, a11y, proposals UI
    │   ├── companion.js          # Platform-neutral persona validation, adapter, memory, hints
    │   ├── companion-context.js  # DOM-free world snapshot to nearby/landmark/clock context
    │   ├── companion-accessibility.js # DOM-free accessibility prefs and caption reveal helpers
    │   ├── companion-proposals.js # DOM-free permissioned proposals and local practice ledger
    │   ├── media-rights.js       # DOM-free media rights manifests and default-deny checks
    │   ├── media-tracks.js       # DOM-free cue-point media track schema and validation
    │   ├── media-adaptation-policy.js # DOM-free per-cue adaptable vs protected policy metadata
    │   ├── media-locale.js       # DOM-free rights-gated locale resolution and fallback disclosures
    │   ├── media-timeline.js     # DOM-free deterministic cue-timeline player and boundary switching
    │   ├── media-captions.js     # DOM-free RTL/BiDi-safe caption rendering adapter
    │   ├── media-speech.js       # Opt-in local speech preview for dubbing cues
    │   ├── media-session.js      # DOM-free playback/caption/speech session orchestrator
    │   ├── media-preferences.js  # Viewer preferences and bounded adaptation-disclosure formatting
    │   ├── iris-verifier.js      # DOM-free mock IrisHash verifier and duplicate-guard registry
    │   ├── avatar-builder.js     # DOM-free expressive avatar schema and validator
    │   ├── account-store.js      # DOM-free profile/session store linked to IrisHash and avatars
    │   ├── storefront.js         # DOM-free phygital storefront catalog and order-proposal bridge
    │   ├── storefront-shipping.js # DOM-free shipping policy and delivery-window quotes
    │   ├── storefront-hours.js   # DOM-free opening-hours and time-zone availability evaluator
    │   ├── storefront-catalog.js # Read-only 1984 storefront window cards
    │   ├── sample-fixtures.js    # Detached sample storefront and avatar fixtures
    │   ├── map-provider.js       # DOM-free pluggable map-provider contract and tile math
    │   ├── spatial-descriptions.js # Bilingual LTR/RTL screen-reader spatial descriptions
    │   ├── world-interactions.js # World-to-storefront/theater proximity router
    │   ├── world-registry.js     # DOM-free registry, manifest, and portal validation
    │   ├── world-validator.js    # Street, ocean, and space world document validator
    │   ├── module-registry.js    # Lifecycle and extension-point registry
    │   ├── expansion-registry.js # Feature-flagged descriptors for the 12 expansion modules
    │   ├── zone-rules.js         # Safe/combat zone evaluator and arena consent rules
    │   ├── zone-visuals.js       # Painted zone/portal boundary geometry helper
    │   ├── sparring-ring.js      # Consent-first friendly sparring ring state machine
    │   ├── street-backdrop.js    # Deterministic street-end skyline layout
    │   ├── alley-dressing.js     # Deterministic 2m building-gap alley dressing
    │   ├── night-lighting.js     # Dusk/night lighting curve and lamp/car quad layout
    │   ├── npc-greetings.js      # Deterministic zero-PII ambient NPC greetings
    │   ├── field-journal.js      # Local-only discovered landmarks journal
    │   ├── arcade-cabinets.js    # Arcade cabinet registry and local high-score/token store
    │   ├── arcade-snake.js       # Deterministic Snake mini-game state machine
    │   ├── arcade-session.js     # Grid Viper cabinet session loop
    │   ├── arcade-maze.js        # Deterministic Neon Alley maze-chase state machine
    │   ├── arcade-maze-session.js # Fixed-timestep Neon Alley session and leaderboard
    │   ├── arcade-rally.js       # Deterministic Court Rally paddle-and-prism arena engine
    │   ├── arcade-rally-session.js # Fixed-timestep Court Rally session and leaderboard
    │   ├── arcade-bastion.js     # Deterministic Signal Bastion defense engine
    │   ├── arcade-bastion-session.js # Fixed-timestep Signal Bastion session and leaderboard
    │   ├── arcade-blocks.js      # Deterministic Harbor Tiles signal-route puzzle engine
    │   ├── arcade-blocks-session.js # Fixed-timestep Harbor Tiles session and leaderboard
    │   ├── prop-inspector.js     # Inspectable prop/shelf metadata and rotation limits
    │   ├── inspect-rotation.js   # Continuous un-snapped pitch/yaw accumulator
    │   ├── semantic-input.js     # Keyboard/touch/gamepad/XR bindings and deadzone resolution
    │   ├── mobile-controls.js    # Multi-touch joystick/look pointer state
    │   ├── car-controller.js     # Minimalist arcade car physics
    │   ├── ui-menu.js            # Modular menu registry and drawer rendering contract
    │   ├── door-transitions.js   # Door/portal pose and transition guards
    │   ├── patrol.js             # Platform-agnostic patrol NPC simulation and obstacle steering
    │   ├── camera/               # Expansion camera rig, extra modes, and avatar spec (3 modules)
    │   ├── vehicles/             # Expansion vehicle contract, submarine, and spaceship (3 modules)
    │   ├── biomes/               # Expansion RNG, ocean/space scenes, orbits & transit graph (8 modules)
    │   ├── expansion-meshes/     # CPU-side ocean/space/vehicle meshes & shaders (6 modules)
    │   ├── expansion-systems/    # Expansion vehicle systems, discovery & audio cues (3 modules)
    │   ├── experimental/physics/ # Frozen zero-dependency 2D/3D physics kernel lab
    │   ├── core/
    │   │   └── physics-adapter.js # Opt-in rigid-body/collider/raycast adapter over physics lab
    │   └── pillars/
    │       ├── QUEUE.md
    │       ├── education/        # Living campuses & Socratic tutoring pillar (merged)
    │       ├── home-editor/      # Personal spaces & undo/redo pillar (merged)
    │       ├── moderation/       # Proportional timed moderation pillar (merged)
    │       └── spatial-audio/    # Spatial soundscapes & attenuation pillar (merged)
    └── worlds/
        ├── registry.json         # Sharded root index + backward-compatible aliases
        ├── real-world/
        │   ├── manifest.json     # Real-world manifest (6 ocean/space worlds; WebGL gated)
        │   ├── ocean/            # harbor-reef-dive.json, coral-atoll-lagoon.json
        │   └── space/            # solar-orbit, lunar-base, mars-jezero-outpost, saturn-ring-station
        ├── fiction/
        │   ├── manifest.json     # Fiction manifest (5 deep-sea/space worlds; WebGL gated)
        │   ├── deep-sea/         # abyssal-trench.json, sunken-arch-sanctuary.json
        │   └── space/            # kepler-outpost, europa-ice-citadel, amber-nebula-relay
        └── era/
            └── 1980s/
                ├── manifest.json
                └── nyc/
                    └── brooklyn/
                        ├── atlantic-ave.json   # Brooklyn / Atlantic Avenue, 1984
                        ├── greenpoint.json     # Greenpoint destination world
                        ├── venues/             # Standalone playable buildings/halls (scaffold)
                        └── entities/           # Local NPC rosters/schedules (scaffold)
```

World definitions are sharded by realm so concurrent contributors rarely touch the same file: `public/worlds/registry.json` indexes realm manifests such as `public/worlds/era/1980s/manifest.json`, and each manifest registers world ids like `era:1980s:nyc:brooklyn:atlantic-ave`. Backward-compatible aliases (`mulyon`, `greenpoint-1984`) keep older links working. Real-world geography belongs only under `real-world/<country>/<city>/<district>/<street>.json`; imagined places live under `fiction/<universe>/<region>/<zone>/<area>.json` or a typed `era` realm.

### Formats and conventions

- **Worlds, entities, arcades, and other content definitions:** UTF-8 JSON with stable IDs, explicit units, and validated references.
- **Client:** small, modular ES6 JavaScript files, semantic HTML, and CSS. Avoid adding a framework or build chain unless a focused need justifies it.
- **Rendering:** current custom WebGL 1 pipeline; preserve browser mode while progressively separating renderer capabilities and platform input for WebXR and mobile targets.
- **Server:** `server.js` uses Node.js built-ins. It serves static files from `public/`, so new world JSON files belong in the sharded tree under `public/worlds/` (registered through a realm manifest, never dumped at the root).
- **Assets:** prefer original procedural assets or files with documented licenses. Do not copy the supplied reference image into the scene as a flat background; preserve a navigable 3D viewpoint.
- **Companion state:** public companion persona cards live in `public/companions/`; per-player selection and memory are local, versioned, inspectable, and resettable. Never store credentials or provider secrets in companion state or client code.
- **Fiction:** period newspapers, names, and neighborhood events are invented and should remain clearly identified as such.
- **Media rights:** use original or rights-cleared performances and films first. Keep provenance, permitted use, territory, and time limits with every media asset. Do not copy or stream copyrighted recordings, film footage, scripts, music, or likenesses without authorization. Declarative media rights manifests use `version: 1` with creator/rights-holder attribution, license, consent status, approved locales/adaptation kinds, opt-in approval metadata, revocation state, and attribution text; missing, malformed, pending, denied, revoked, or out-of-scope permissions are denied by default.
- **Cue-point media tracks:** declarative `version: 1` JSON tracks reference a rights manifest and media id, declare original or regional kind (regional tracks name their source track), and contain ordered non-overlapping timed cues with speaker, subtitle, dubbing text, and namespaced cultural-reference tags. Tracks are bounded (500 cues, 512 KB serialized, six-hour timeline, two-minute cues) and contain no scripts or embedded media files.
- **Adaptation policies:** each cue may carry an optional `adaptationPolicy` object with exact keys `adaptableReferences`, `protectedStoryFacts`, and `protectedNames`. Every adaptable reference names a `referenceId` that must appear in that cue's `culturalReferenceTags`, a supported kind (`holiday`, `food`, `sports`, `local-institution`, `slang`, or `humor`), and a required 8-240 character `rationale`; protected story facts and names are recorded separately and cannot overlap adaptable references. Cues without a policy remain valid, and any cultural reference not explicitly listed as adaptable is protected by default. The original `public/media/` fixtures use only invented dialogue and settings; the en-US track is the source, while the he-IL track adapts the Christmas reference to Hanukkah and the es-MX track adapts it to Las Posadas plus localizes the diner/sport references to a fonda and fútbol while keeping cue timing and protected facts/names identical.
- **Compatibility:** keep existing worlds and interactions working when adding schema fields; provide sensible, explicit defaults for optional data.
- **External portals:** load only same-origin world definitions unless a future, reviewed trust model explicitly allows otherwise.

## Developer and AI-agent onboarding

### Start locally

Prerequisite: a current Node.js runtime. There is no package installation step or build system at present.

```powershell
node server.js
```

The server listens on `http://127.0.0.1:3456` by default. If that port is occupied, set a port in the same PowerShell session before starting it:

```powershell
$env:PORT = 3457
node server.js
```

Open the printed local URL in a browser:
- Launcher Hub (English-only): `http://127.0.0.1:3456/launcher.html`
- 3D Multiverse: `http://127.0.0.1:3456/index.html`
- Standalone Grid Viper: `http://127.0.0.1:3456/games/grid-viper.html`
- Standalone Neon Alley: `http://127.0.0.1:3456/games/neon-alley.html`

Check server readiness at `/health`. To stop the server, use `Ctrl+C` in the terminal running it.

### Validate changes

```powershell
Get-ChildItem public\src -Recurse -Filter *.js | ForEach-Object {
  node --check $_.FullName
  if ($LASTEXITCODE -ne 0) { throw "Syntax error: $($_.FullName)" }
}
node --check server.js
node --test tests/*.test.mjs
Get-ChildItem -Recurse -Filter *.json | Where-Object { $_.FullName -notmatch '\\node_modules\\' } | ForEach-Object {
  node -e "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))" $_.FullName
  if ($LASTEXITCODE -ne 0) { throw "Invalid JSON: $($_.FullName)" }
}
git diff --check
curl.exe -fsS http://127.0.0.1:3456/health
```

The recursive `node --check` and JSON commands cover every committed JS module and JSON data file, so no per-file list needs updating when files are added or removed. Focused Node tests cover the companion modules (`tests/companion.test.mjs`), including persona validation, optional orientation/time vocabulary and template-token rejection, deterministic offline replies, versioned memory parsing/capping/reset, entry edit/delete validation, export/import validation, preview, merge/replace, deduplication, and isolation, future-version and partial-corruption recovery, transcript windowing, shared-clock/period helpers, context adaptation for real world JSON snapshots, orientation hints for all six Mulyon storefronts and all three brownstone interiors, walk-in/exit coverage, legacy-context compatibility, accessibility preference defaults/version resets/serialization/updates, caption-reveal timing helpers, proposal permission checks and request/ledger/proposal validation, preview consequences, confirmation mismatch/missing-validator/expired/replay rejection, validator error and invariant-violation treatment (including attempts to mint tokens, mutate inputs, or return invalid ledgers), inventory stack limits, purchase token spending, schedule conflicts and slot updates, cancellation audit text, and practice-ledger summary formatting. Focused Node tests for the media-localization schemas (`tests/media-localization.test.mjs`) cover rights-manifest validation and default-deny evaluation (missing/invalid manifests, pending/denied/revoked consent, locale and adaptation-kind scoping, opt-in/revocation consistency, case-insensitive duplicate locales), detached parsing, serialization rejection, and cue-point track validation (timing, ordering, overlaps, duration/cue/tag/size bounds, unknown fields, cultural-reference tags, subtitle/dubbing text rules, original/regional source rules, and immutability), per-cue adaptation policy validation (adaptable reference kinds/ids/rationales, cue-tag cross-checks, protected fact/name separation, defaults, bounds, default-deny adaptation evaluation, backward compatibility when policy is absent), and the original `public/media/` fixtures (manifest approval, locale/adaptation scoping, original/regional linking, identical cue ids/timings/subtitles/dubbing synchronization, preserved protected facts/names, and policy-allowed tag changes including the en-US Christmas → he-IL Hanukkah and es-MX Las Posadas adaptations, plus the original-in-world theater clip (`en-US`) with a `he-IL` regional adaptation. These pure-module checks do not replace browser checks when UI or playback is added. Also open the world in a browser and test the behavior itself: start the experience, open the companion panel with `C` and the `COMPANION` button, select each persona, send typed and suggested messages, ask "What time is it?" twice to confirm the clock advances, ask "Where is the diner?" and other landmark names to confirm nearby/landmark facts, walk into a storefront and ask "Where am I?" and "How do I leave?" to confirm interior and return-exit hints, walk back out to confirm exterior context returns, edit and cancel-edit a memory entry, reject an empty edit, delete one entry with confirmation and cancel, export memory to a downloaded JSON file, import invalid, wrong-persona, and valid exports to see rejected and merge/replace previews without premature mutation, reload to confirm the selected persona and memory restore, reset one persona's memory without affecting another, verify long transcripts show the latest 10 entries and "Show earlier" reveals prior pages with counts, confirm storage events update the panel from another tab's saved state (including clear), simulate quota/unavailable saves and verify the persistent alert plus recovery on the next save, reload with storage reads blocked to confirm the panel alert and unaffected world boot, verify `Escape` closes the panel and returns focus to its opener, confirm the screen-reader live region announces open/close/persona/setting/cross-tab updates, navigate the roster with arrow/Home/End and select with Enter, change text size and confirm computed text scale plus mobile fit with large text, toggle reduced motion and confirm transitions stop, choose slow/fast caption speed and confirm replies reveal progressively while keeping full text available to assistive tech, reload to confirm accessibility preferences and selection restore, create inventory/purchase/schedule proposals and verify previews and focus handoff, confirm that previews and invalid requests leave the practice ledger unchanged, confirm a purchase and verify token/inventory changes plus the Note audit entry, check that unaffordable or conflicting proposals cannot be confirmed and cancellation leaves the ledger unchanged, reload to confirm ledger and audit notes persist, switch personas to confirm pending previews clear, sync the ledger from another tab and reset with storage clear, verify typed input does not trigger shortcuts or movement, and check the panel, proposal form/preview, import preview, and transcript controls at narrow widths. In the world, observe NPC idle motion, tree sway, and the dog's tail, confirm nearby storefront labels appear without overlap while distant signs stay hidden, confirm street benches render with solid colliders and patrolling residents approach their assigned bench slot during the midday rest window, rest facing the street, then resume their route, enter a brownstone, Marina Diner, Empire Barber Shop, Needle & Groove Records, Bright Day Laundromat, Corner Pharmacy, and Rosa's Family Grocer by walking, move around their interiors, walk back out, and cross both directions through every portal. Confirm the animal collision boundary, interior/exterior labels and hints, day/night, stars, collisions, and WebGL errors after transitions. Do not report a browser behavior as verified from syntax checks alone.

### Mandatory endless contribution loop

Every contributor, including autonomous agents, follows this loop:

1. Read `AGENTS.md` (including Section 5: Model-Tier Task Routing & Token-Efficiency Protocol), `ARCHITECTURE.md`, `README.md` (`## Current status` and `## Immediate next task`), and `STATUS.json` before changing anything.
2. Select one focused increment from `nextTask` or an explicitly requested task.
3. Inspect the existing implementation and reuse its patterns. Keep the change backward-compatible and leave the project runnable.
4. Add or update focused validation for the behavior. Run the smallest relevant checks and manually exercise browser behavior when applicable.
5. Refine the change for edge cases, clear errors, accessibility, and performance without expanding unrelated scope.
6. Update `STATUS.json` and `README.md`: record only verified completions, decisions, resolved issues, and the next actionable task. Add newly conceived roadmap sub-phases so the plan continues to evolve.
7. Commit each working milestone to local Git. Initialize Git and add a suitable `.gitignore` only when needed. Never commit credentials or generated secrets.
8. Leave a concise handoff describing what changed, what was tested, the commit, and what remains.

The roadmap below is intentionally long-range and living. A numbered phase is a small, independently verifiable increment—not a promise that the feature already exists or should be delivered in one large change. Reorder, split, or add sub-phases as discovery and testing require.

## Living roadmap: phases 1–560+

### Phases 1–20 — Core 3D engine, physics, and world foundation

1. Establish repository conventions, baseline status tracking, and a clean local run.
2. Define stable world IDs, names, spawn positions, and schema versioning.
3. Document coordinate axes, units, camera height, and world bounds; classify state as local, shared, or server-authoritative.
4. Separate the browser shell from world rendering and simulation code; define platform-neutral state and semantic input boundaries.
5. Add explicit WebGL capability checks and actionable startup errors.
6. Centralize shader compilation, linking, and diagnostic reporting.
7. Define reusable static vertex-buffer and draw-call helpers.
8. Add indexed or batched geometry where profiling shows a benefit.
9. Standardize normals, winding, color spaces, and material inputs.
10. Add camera resize handling and bounded device-pixel-ratio scaling.
11. Implement smooth first-person movement with acceleration and braking.
12. Add consistent mouse, pointer-lock, drag-look, and keyboard fallbacks.
13. Define player collision radius and axis-separated collision resolution.
14. Add configurable collision layers for world, props, and characters.
15. Support slopes, curbs, stairs, and gradual terrain elevation.
16. Add reusable portals between compact test scenes.
17. Implement a sky dome or equivalent gradient and time-of-day lighting.
18. Add clouds, rain, wind, and weather transitions as optional world data.
19. Add spatial ambience, footsteps, and distance-aware sound attenuation.
20. Profile frame time, draw calls, memory, local CPU budgets, and movement edge cases across device tiers.

### Phases 21–50 — Multi-era worlds and portals

21. Formalize JSON schemas for world metadata and references.
22. Validate required world fields and report the exact invalid path.
23. Add a world registry mapping stable IDs to same-origin JSON files.
24. Define portal planes, apertures, directions, and destination spawn data.
25. Load a destination world without blocking the render loop.
26. Preserve camera intent and provide a safe arrival position.
27. Add loading, failure, retry, and return feedback for portal travel.
28. Release old world buffers, textures, and labels after a successful swap.
29. Prevent duplicate portal activation while a transition is pending.
30. Test doorway, portal, and collision boundaries at low frame rates.
31. Expand the Atlantic Avenue block with more storefront variety.
32. Add stoops, cornices, fire escapes, awnings, and period street details.
33. Add sidewalk wear, road patches, markings, and curb-height variation.
34. Add licensed or original facade textures with consistent UV scale.
35. Add a second walkable block with a distinct street identity.
36. Build a 1970s district with era-appropriate architecture and signage.
37. Add a 1970s transit stop and connect it through a navigable portal.
38. Build a 1990s urban hub with distinct materials and ambient audio.
39. Add era-specific vehicles, storefronts, and local fictional publications.
40. Build a 2000s zone with a different density and street layout.
41. Add a world map that shows visited places and reachable portals.
42. Allow portal destinations to use named spawn points.
43. Add consistent time-of-day and weather configuration per world.
44. Add museum building primitives and a reusable exhibit definition.
45. Make museum exhibits inspectable through physical proximity.
46. Add a school campus with classrooms and a navigable interior.
47. Add a restaurant interior, seating, counters, and service interactions.
48. Add neighborhood sound beds that transition across portal boundaries.
49. Validate all portal targets and detect missing or cyclic bad references.
50. Run a world-to-world compatibility and memory-release regression pass.

### Phases 51–90 — Living NPCs, animals, and AI behaviors

51. Define NPC identity, appearance, schedule, and behavior as data.
52. Separate NPC simulation state from static render geometry.
53. Add an update budget so distant NPCs tick less frequently.
54. Create sidewalk navigation nodes and crosswalk connection points.
55. Add pathfinding around buildings, vehicles, and other people.
56. Make NPCs face their travel direction and smoothly turn.
57. Add idle, walk, sit, work, and conversation animation states.
58. Add pedestrian collision avoidance without jitter or oscillation.
59. Add randomized but deterministic crowd placement per world seed.
60. Build daily schedules with home, work, shops, and rest destinations.
61. Add time-window rules for opening hours and nighttime routines.
62. Create worker roles for shops, diners, transit, and public spaces.
63. Add simple interactions that do not stop navigation or animation.
64. Create dialogue data with short, contextual, fictional lines.
65. Add conversation prompts that work with keyboard and future controllers.
66. Add NPC memory for a small number of local interactions.
67. Add accessibility options for captions and dialogue speed.
68. Define animal appearance, size, movement, and interaction data.
69. Add dog walk cycles, turns, pauses, and sniffing behavior.
70. Add leash-follow behavior for an optional companion dog.
71. Add dog-to-NPC and dog-to-prop interactions with safe distance checks.
72. Add other neighborhood animals through the same reusable system.
73. Add ambient crowd density controls for performance and comfort.
74. Add deterministic schedule tests across day/night boundaries.
75. Add navigation debug overlays for routes and blocked nodes.
76. Add NPC despawn and respawn rules at world boundaries.
77. Prevent crowd spawns inside buildings, roads, or collision geometry.
78. Add low-detail NPC rendering at longer distances.
79. Add inclusive appearance presets and mix-and-match clothing.
80. Add facial animation cues for speech and attention.
81. Add optional challenge NPC definitions isolated from everyday citizens.
82. Define readable threat, alert, and disengagement states.
83. Add opt-in hostile NPC encounters in designated challenge spaces.
84. Keep hostile behavior bounded to its configured encounter area.
85. Add non-graphic hit, evade, and retreat responses as fictional gameplay.
86. Add aggro, cooldown, and safe-zone rules with explicit defaults.
87. Prevent hostile NPCs from targeting players in protected public spaces.
88. Add difficulty controls and accessibility bypasses for encounters.
89. Test schedule, pathfinding, crowd load, and encounter state transitions.
90. Profile NPC simulation and cap CPU/GPU work on modest devices.
91. Add patrolling sidewalk NPCs with configurable routes, speeds, and pause durations at endpoints (DONE).
92. Implement walking leg-cycle and alternating limb animation in the vertex shader via per-NPC uniforms without per-frame buffer rebuilds (DONE).
93. Add accurate 2D doorway, prop, dog, citizen, and player-yielding avoidance for sidewalk patrol NPCs (DONE).
94. Add multiple patrol NPCs with varied routes on both sides of the street and in Greenpoint (DONE).
95. Implement schedule-driven patrol routes (e.g., morning commute, evening stroll, nighttime quiet hours) (DONE: day/night active windows and midday bench rest windows).
96. Add street benches as data-driven furniture with sitting/resting slots for patrol NPCs and citizens (DONE: bench furniture, colliders, exclusive rest slots, and approach/rest/resume behavior).
97. Add patrol NPC reactions to player proximity (subtle head glance, brief greeting caption, step-aside).
98. Add responsive HUD top-bar clamping/ellipsis so long world titles never overlap the day/night indicator (DONE: `.world-label` max-width and single-line ellipsis, including narrow viewports).
99. Profile patrol NPC simulation cost and add distance-based simulation throttling for large crowds.

### Phases 100–149 — Playable 1980s arcades and mini-game engine

100. Define arcade cabinet, screen surface, controls, and game ID data.
101. Add a reusable arcade room shell with authentic proportions.
102. Create original, licensed-safe cabinet art and fictional marquees.
103. Render a cabinet screen to a texture using an isolated render target.
104. Add keyboard input handoff while a player uses a cabinet.
105. Add a clear exit path back to normal world controls.
106. Prevent world movement keys from leaking into an active mini-game.
107. Add controller-ready input actions independent of physical key names.
108. Implement a minimal original paddle-and-ball mini-game.
109. Add arcade pause, resume, quit, and restart states.
110. Add cabinet-specific control instructions and accessibility hints.
111. Add a local high-score model keyed by game and cabinet.
112. Persist local scores with versioned browser storage.
113. Add safe parsing and recovery for malformed local score data.
114. Implement an original maze-chase mini-game with distinct assets.
115. Implement an original fixed-screen space game with abstract visuals.
116. Implement an original puzzle game suitable for short sessions.
117. Add game difficulty settings without unfair score inflation.
118. Add audio toggles and reduced-flash options for arcade screens.
119. Add pixel-art filtering controls and crisp display scaling.
120. Add cabinet wear, screen glow, and room lighting that remain performant.
121. Place cabinets in a new 1980s arcade hall world.
122. Add door, foyer, and interior navigation for the arcade building.
123. Add token pickup items defined as world entities.
124. Add a token balance with clear earning and spending history.
125. Pay tokens only after verified game completion and score validation.
126. Set per-game reward caps and prevent repeated reward exploits.
127. Add a prize counter with a small initial set of fictional rewards.
128. Add redeemable prizes with inventory capacity checks.
129. Add an arcade leaderboard view with local and future shared modes.
130. Add a cabinet queue or reservation signal for multiplayer readiness.
131. Add spectator mode that does not take control from the player.
132. Add automatic screen cleanup when leaving a cabinet interaction.
133. Test all input transitions, pause states, and browser focus changes.
134. Add tests for score limits, token grants, and duplicate submissions.
135. Document how to contribute an original mini-game module.
136. Add a small game interface contract and reusable lifecycle hooks.
137. Add deterministic game seeds for reproducible scoring tests.
138. Add cabinet placement validation and safe interaction radii.
139. Add a world editor preview for cabinet placement.
140. Add arcade ambience with per-cabinet sound attenuation.
141. Add subtitles and separate master/music/effects volume controls.
142. Measure render-target cost across integrated graphics devices.
143. Add a fallback cabinet screen for unsupported render-target paths.
144. Add save migration for high scores and token balances.
145. Add anti-cheat checks before any future networked rewards.
146. Add prize inventory UI that works at desktop and headset scale.
147. Test arcade operation in a world with NPC crowd activity.
148. Add a compact accessibility and comfort review for each mini-game.
149. Ship the arcade as an optional, self-contained world module.

### Phases 141–200 — Player identity, economy, vehicles, and game items

141. Define a versioned player profile without requiring an account initially.
142. Separate player identity from per-world appearance and state.
143. Add avatar body proportions and a compact preset system.
144. Add modular hair, skin, clothing, and accessory choices.
145. Add a preview stage with orbit, lighting, and reset controls.
146. Add saved avatar profiles with safe local migration.
147. Add expressive idle, walk, and interaction animation sets.
148. Add camera framing options for different avatar heights.
149. Add inventory item IDs, stack rules, and capacity definitions.
150. Add an inventory panel and clear item acquisition feedback.
151. Define currency and token balances as separate, auditable values.
152. Add transaction records for earnings, spending, and refunds.
153. Add a fictional local shop with data-driven product listings.
154. Add price validation and insufficient-funds feedback.
155. Add purchasable clothing and cosmetic avatar items.
156. Add a small set of useful, non-combat exploration items.
157. Add item ownership checks before equipping or using an item.
158. Add item persistence tests and corruption recovery.
159. Define vehicle metadata, seats, movement limits, and ownership rules.
160. Add a parked-car interaction with visible entry and exit points.
161. Implement low-speed drivable cars in a designated driving area.
162. Add steering, braking, reverse, and camera follow behavior.
163. Add vehicle collision response and pedestrian safety boundaries.
164. Add a driving tutorial and clear controls in the HUD.
165. Add vehicle damage as cosmetic-only state in the first iteration.
166. Add vehicle parking zones and safe exit positioning.
167. Add traffic rules and non-player vehicle path constraints.
168. Add a transit or taxi ride as a lower-risk alternative to driving.
169. Define aircraft as a late-stage, restricted world item.
170. Build a closed flight-test area before allowing aircraft elsewhere.
171. Implement simplified arcade-style aircraft controls and safe landing.
172. Add altitude, boundary, and no-fly zone constraints.
173. Add accessible flight controls and motion-comfort settings.
174. Add vehicle ownership, purchase, and storage flows.
175. Add balance and progression tests for prices and rewards.
176. Add item preview cards with function, cost, and restrictions.
177. Add an optional player marketplace only after server authority exists.
178. Define fictional game-only combat item categories and safeguards.
179. Add harmless training targets in a private challenge arena.
180. Add abstract, non-realistic action feedback for challenge items.
181. Add cooldown, range, and encounter-area balancing rules.
182. Keep combat items disabled in homes, schools, and public safe zones.
183. Add clear opt-in signals before entering any combat challenge.
184. Add a non-combat route through every required shared-world objective.
185. Add player block, mute, and report controls before public interactions.
186. Add moderation and abuse-response requirements before open economies.
187. Add server-authoritative profile and transaction service design.
188. Add authentication only with a documented privacy and recovery model.
189. Add inventory and balance APIs with strict input validation.
190. Add transaction idempotency and replay protection.
191. Add purchase confirmation and refund support.
192. Add parental and age-appropriate experience settings.
193. Add privacy controls for profile, presence, and public inventory.
194. Add multiplayer-safe avatar animation state replication design.
195. Add vehicle replication tests under latency and packet loss.
196. Add economy dashboards and anomaly detection for operators.
197. Add balance simulations before introducing new reward sources.
198. Add save export and account deletion requirements.
199. Audit security, accessibility, and economy abuse cases.
200. Release identity and economy features only after recovery tests pass.

### Phases 201–260 — Player-owned homes and sandboxed user worlds

201. Define private-room IDs and per-owner permissions.
202. Add a personal home template separate from shared-world JSON.
203. Add safe home entry, exit, and return-spawn handling.
204. Add room dimensions and validated placement bounds.
205. Define furniture as reusable, data-driven placeable items.
206. Add a placement preview with rotation and collision feedback.
207. Add snap-to-grid and free-placement accessibility modes.
208. Add undo and redo for room layout changes.
209. Add a small set of original furniture and decorative assets.
210. Add owned-item checks before placing furniture.
211. Add furniture removal, storage, and replacement rules.
212. Persist room definitions with schema versions.
213. Add safe backup and restore for player-owned room data.
214. Create a JSON schema for player-authored worlds.
215. Validate IDs, references, ranges, and entity counts on import.
216. Set resource limits for geometry, textures, entities, and scripts.
217. Reject executable code in world data and uploaded definitions.
218. Load user worlds in isolated scene state and resource scopes.
219. Prove editing one private world cannot mutate another world.
220. Add a preview mode before publishing or sharing a creation.
221. Add owner, invite-only, and public sharing levels.
222. Add explicit visitor permissions for movement and object use.
223. Add safe return routes when a private world is unavailable.
224. Add version history for room and world edits.
225. Add collaborative editing conflict rules before multiplayer editing.
226. Add content reporting and moderation tools for shared creations.
227. Add locally stored drafts that remain private by default.
228. Add an asset catalog with license and provenance metadata.
229. Add world templates for streets, museums, schools, and arcades.
230. Add a no-code world layout tool for modular environment pieces.
231. Add undoable portal placement and destination selection.
232. Add validation that portal loops cannot trap visitors.
233. Add safe publishing with review, rollback, and takedown support.
234. Add per-world performance budgets and estimated device cost.
235. Add object count and texture memory visualization in the editor.
236. Add accessible editing controls for keyboard and controllers.
237. Add autosave with explicit recovery after a browser crash.
238. Add conflict-safe migrations for old world schemas.
239. Add import/export with clear warnings and size limits.
240. Add anti-malware scanning requirements before accepting user assets.
241. Keep remote media disabled unless it passes origin and license review.
242. Add moderation-safe defaults for names, signs, and user text.
243. Add private-world visitor logs with privacy-conscious retention.
244. Add access revocation and immediate kick controls for owners.
245. Add rate limits for saves, imports, and portal creation.
246. Add sandbox boundary and resource exhaustion tests.
247. Add recovery tests for corrupted or partially uploaded worlds.
248. Add save migrations across at least two schema versions.
249. Add a private-world discovery page that respects sharing settings.
250. Add optional world snapshots that can be reverted atomically.
251. Add reliable disposal of buffers, textures, and audio per world.
252. Add memory and performance tests for repeated world switching.
253. Add player-home templates for different historical eras.
254. Add visitor-friendly instructions and comfort options per world.
255. Add accessibility audits for every editor interaction.
256. Add content provenance to shared community creations.
257. Add a moderation and appeal workflow before open discovery.
258. Test that private content is absent from public listings.
259. Run a threat model for untrusted world definitions and assets.
260. Release user-created worlds only after isolation and rollback pass.

### Phases 261–320 — Live music, cinema premieres, and rights/licensing

261. Define a versioned venue and scheduled-event JSON schema.
262. Add event records for concerts, screenings, and original performances.
263. Add reusable venue, stage, audience, and theater layouts.
264. Define media-asset provenance and rights-holder metadata.
265. Record permitted uses, territories, attribution, and expiration dates.
266. Add explicit approval states before media can be scheduled.
267. Build a public-domain and rights-cleared starter catalog.
268. Verify asset provenance before importing audio or video.
269. Keep unapproved recordings and films out of public worlds.
270. Add an auditable event calendar with local-time display.
271. Build an intimate concert hall with safe exits and accessible seating.
272. Add stage geometry, curtains, rigging, and lighting points.
273. Add audience zones and non-blocking crowd navigation.
274. Add spatial audio zones for stage, room, and lobby.
275. Add original instrumental ambience and licensed audio adapters.
276. Add stage-light cues driven by versioned event data.
277. Add accessible captions and visual cues for audio events.
278. Add quiet areas and reduced-flash audience settings.
279. Add event capacity and crowd-density performance limits.
280. Test venue entry, seating, stage sightlines, and exit flows.
281. Build an original short performance using project-owned content.
282. Add event start, pause, resume, and end lifecycle states.
283. Synchronize light and sound cues against a shared event clock.
284. Add audience applause and ambient reactions without copying recordings.
285. Add performer attribution and clear affiliation disclaimers.
286. Add an event preview showing duration, content rating, and accessibility.
287. Add optional tickets using existing token and economy interfaces.
288. Keep event attendance possible without purchasing optional items.
289. Add event cancellation, refund, and rescheduling flows.
290. Test events with low-end graphics settings and reduced audio volume.
291. Build a small neighborhood cinema with lobby and screening room.
292. Add a screen material and isolated media playback surface.
293. Add subtitle, caption, and audio-description tracks.
294. Add audience seating, aisle widths, and clear exit routes.
295. Screen only public-domain, creator-owned, or properly licensed works.
296. Add playback controls that respect the event's authorized time window.
297. Add a screening listing with source, rights, and attribution details.
298. Add synchronized playback state for a hosted screening.
299. Add a legal and rights review gate before paid screenings.
300. Test playback denial when rights metadata is missing or expired.
301. Add a rights-holder and creator profile with verified contact details.
302. Record license scope, term, territory, and permitted platforms.
303. Add configurable revenue or token-sharing terms per event.
304. Create an auditable ledger for ticket income and creator shares.
305. Add payout, refund, and reconciliation reports for operators.
306. Document platform fees and creator compensation before purchase.
307. Add consent-based creator attribution and promotion settings.
308. Require human review for commercial media and identity/likeness rights.
309. Add dispute, takedown, and license-revocation workflows.
310. Stop future playback immediately when an authorization is withdrawn.
311. Treat an Elvis concert experience as a licensed-content aspiration, not an assumed right.
312. Treat a *Fiddler on the Roof* premiere as a licensed screening aspiration, not public-domain content.
313. Start release testing with original or verified public-domain programs.
314. Prevent unauthorized user uploads from becoming public event media.
315. Keep source files private and use approved streaming/transcoding paths.
316. Add access controls for event operators and media reviewers.
317. Add privacy and data-retention rules for event attendance and purchases.
318. Test expiry, territory, attribution, and revocation enforcement.
319. Review creator incentives, token sharing, and payments with qualified counsel.
320. Release paid or licensed media only after rights, payment, and playback audits pass.

### Phases 321–380 — Desktop, WebXR/VR, Android, and Apple iOS

321. Extract semantic player actions from browser-specific keyboard events.
322. Define a platform-neutral input-action map and lifecycle.
323. Separate shared world simulation state from HUD and DOM state.
324. Define renderer, storage, audio, and input capability interfaces.
325. Add capability reporting without changing current desktop behavior.
326. Test identical movement and interaction rules across input adapters.
327. Define touch targets, safe areas, and mobile viewport behavior.
328. Add responsive HUD layouts for narrow screens and orientation changes.
329. Add touch joystick and look controls behind an input adapter.
330. Add touch alternatives for every keyboard-only interaction.
331. Measure CPU, GPU, memory, and startup budgets on mid-range phones.
332. Add adaptive quality levels for resolution, shadows, and draw distance.
333. Add level-of-detail selection for buildings, people, and street props.
334. Add mobile-friendly texture sizes and memory-aware cache disposal.
335. Test pointer, keyboard, touch, and gamepad input parity.
336. Define platform-independent save and migration interfaces.
337. Keep world, NPC, and inventory schemas independent of native wrappers.
338. Add automated browser-device viewport and touch regression checks.
339. Document supported desktop browser capabilities and graceful fallbacks.
340. Establish a cross-platform architecture review before adding packaging.
341. Detect WebXR support without affecting desktop startup.
342. Add immersive-VR permission, entry, and exit flows.
343. Build an XR-compatible render loop using headset frame timing.
344. Add per-eye view and projection handling.
345. Discover WebXR controllers and map their actions to semantic input.
346. Add teleport locomotion with configurable, validated destinations.
347. Add smooth locomotion, snap turn, and comfort settings.
348. Add seated and standing calibration.
349. Scale HUD, prompts, and labels for headset readability.
350. Add controller-based home, portal, arcade, and interaction actions.
351. Add spatial audio attenuation and headset-specific audio controls.
352. Add reduced-motion, reduced-flash, and comfort presets for XR.
353. Test headset frame stability, thermal load, and motion comfort.
354. Add graceful fallback when XR is unavailable or permission is denied.
355. Define Android browser support and capability-based UI behavior.
356. Test Android touch input, browser lifecycle, and orientation changes.
357. Add Android-specific performance tiers using measured device budgets.
358. Test Android audio focus and suspend/resume behavior.
359. Design an Android packaging proof only after web limitations are measured.
360. Compare PWA and native-wrapper requirements before selecting either path.
361. Define Apple iOS browser support and capability-based UI behavior.
362. Test iOS touch gestures, safe areas, and orientation changes.
363. Measure iOS memory, GPU, and thermal limits on representative devices.
364. Test iOS audio activation and app background/foreground transitions.
365. Verify storage persistence and recovery behavior on iOS browsers.
366. Document iOS WebXR availability and fallback behavior by browser/device.
367. Design an iOS packaging proof only after web limitations are measured.
368. Compare PWA and native-wrapper requirements before selecting either path.
369. Reuse shared account, inventory, and world-state APIs across mobile targets.
370. Keep platform-specific UI state out of world and NPC definitions.
371. Add cross-device save migration and conflict tests.
372. Add controller, touch, keyboard, and mouse accessibility mappings.
373. Test font scale, contrast, and interaction reach across form factors.
374. Add network interruption and offline-read behavior where feasible.
375. Add platform-specific telemetry only with privacy-conscious consent.
376. Create a compatibility matrix for desktop, XR, Android, and iOS.
377. Add performance smoke tests to supported-device release checks.
378. Document build, signing, privacy, and store-review requirements before packaging.
379. Prototype native packaging only when a validated feature requires native APIs.
380. Release each platform independently after parity, safety, and recovery tests pass.

### Phases 381–440 — Distributed client compute, P2P/edge sync, and server cost optimization

381. Measure current browser CPU, GPU, memory, network, and server costs as a baseline.
382. Classify state as presentation-only, locally simulated, synchronized, or server-authoritative.
383. Define a fixed-step simulation contract with bounded catch-up after slow frames.
384. Separate rendering cadence from simulation cadence.
385. Define worker interfaces for expensive local tasks such as pathfinding and world preparation.
386. Keep worker messages versioned, size-limited, and serializable.
387. Add cancellation and cleanup for work that becomes irrelevant after leaving a region.
388. Assign local ownership only to the client simulation of its own view and nearby ambience.
389. Keep personal room editing and previews isolated in local state until explicitly saved or shared.
390. Profile the cost of each local simulation subsystem independently.
391. Simulate nearby ambient NPC routines on the client at a bounded update rate.
392. Reduce distant NPCs to lightweight schedule or visibility updates.
393. Add deterministic seeds for repeatable low-risk ambient behavior.
394. Keep local NPC animation and idle behavior independent of network connectivity.
395. Add proximity-based detail tiers for NPCs and street objects.
396. Pause or reduce work for off-screen, occluded, or inactive regions.
397. Cap local AI steps, active agents, and queued tasks per frame.
398. Prioritize player movement, collision, and interaction over decorative simulation.
399. Adapt local workload to measured frame time and device capability.
400. Preserve a safe low-detail mode when workers or advanced browser APIs are unavailable.
401. Define versioned local cache entries for world data and derived assets.
402. Cache public world definitions with explicit revision and expiry metadata.
403. Use bounded storage quotas and predictable eviction for device caches.
404. Allow previously visited public areas to open in a clearly marked offline mode.
405. Keep offline changes provisional until a compatible synchronization service accepts them.
406. Track dirty local state without sending full world snapshots on every change.
407. Define conflict rules for personal edits, shared edits, and stale world revisions.
408. Migrate local saves through explicit schema versions.
409. Recover from corrupt or partially written local records without overwriting valid saves.
410. Provide a clear user action to clear cached world and account data.
411. Define minimal presence messages for players who choose to join shared sessions.
412. Use spatial interest regions so clients receive only relevant nearby shared updates.
413. Publish compact event deltas instead of repeatedly transmitting unchanged state.
414. Add periodic checkpoints to recover from missed or reordered deltas.
415. Interpolate remote presentation without granting clients authority over remote state.
416. Reconcile locally predicted movement against validated shared state.
417. Bound extrapolation and smoothly recover when a remote update is late.
418. Keep private room content out of public synchronization by default.
419. Apply server-side message rate and payload limits at every sync boundary.
420. Collect opt-in, privacy-minimized performance metrics before changing network cadence.
421. Mark balances, purchases, ownership, rewards, and scarce assets as server-authoritative.
422. Require validated server receipts before displaying a committed economy transaction.
423. Reject client claims that create currency, tokens, inventory, or ownership.
424. Add replay protection and idempotency keys to future transaction APIs.
425. Keep local previews separate from committed shared inventory.
426. Treat peer-to-peer messages and client simulation reports as untrusted input.
427. Detect impossible state transitions with server-side validation and bounded anomaly review.
428. Keep declarative world data isolated from executable code and privileged APIs.
429. Validate content size, entity counts, asset dimensions, and processing budgets before loading.
430. Document privacy, consent, abuse reporting, and retention for every shared-data path.
431. Compare bandwidth and CPU use for full snapshots, deltas, and region-based updates.
432. Compress public world assets using formats supported by target browsers.
433. Deduplicate shared static assets while preserving license and provenance metadata.
434. Prototype peer-to-peer transport only for low-risk state with a clear fallback.
435. Require explicit consent before a device participates in any optional compute-sharing task.
436. Isolate optional tasks, enforce time and memory limits, and allow immediate cancellation.
437. Never execute arbitrary peer-supplied code or trust remote client results for valuable state.
438. Measure battery, temperature, data usage, and accessibility impact on mobile devices.
439. Load-test costs across low-, mid-, and high-capability devices and network conditions.
440. Adopt distributed compute or edge services only when measured cost, fairness, and safety improve.

### Phases 441–480 — Multiplayer sync, modding, and infinite expansion

441. Define multiplayer sessions, rooms, and world authority boundaries.
442. Synchronize player presence only after explicit session participation.
443. Synchronize player movement with bounded interpolation and recovery.
444. Keep shared NPC and object state under a clearly documented authority model.
445. Add late-join snapshots and deterministic recovery for missed updates.
446. Add reconnect and temporary network-loss handling without duplicating transactions.
447. Test shared-state behavior under latency, packet loss, and reordered messages.
448. Add session visibility, invitations, and privacy-preserving presence controls.
449. Add block, mute, report, and leave-session controls before public voice or text.
450. Add voice chat only with consent, mute, and moderation controls.
451. Define retention and abuse-response rules for shared sessions.
452. Add economy and ownership integrity checks under concurrent actions.
453. Add cross-platform multiplayer compatibility and input parity checks.
454. Build operator tools for performance, moderation, and world health.
455. Define mod and plugin hooks with explicit permissions and resource limits.
456. Version extension APIs and prevent extensions from bypassing world validation.
457. Sandbox extensions and test their CPU, memory, storage, and network limits.
458. Add compatibility checks and safe disable/rollback for broken extensions.
459. Review community worlds and assets for safety, rights, and provenance.
460. Add takedown, appeal, and rollback workflows for shared community content.
461. Expand synchronization through measured interest and proximity regions.
462. Test high populations, slow networks, server failover, and partial service outages.
463. Keep public-world discovery separate from private player-owned spaces.
464. Add scheduled events with server-validated start and end state.
465. Add multiplayer arcade scores and rewards only after anti-cheat validation.
466. Add shared vehicle and interaction rules with clear ownership and collision behavior.
467. Add presence and social features with privacy controls and opt-out defaults.
468. Add an auditable contribution process for original and licensed assets.
469. Revisit protocol and hosting choices only when production measurements justify change.
470. Publish supported scale and reliability limits instead of implying unlimited capacity.
471. Add cross-region and cross-era travel while preserving session and permission boundaries.
472. Add world version negotiation and controlled migrations for shared sessions.
473. Test recovery from incompatible client, world, and extension versions.
474. Provide moderation, incident review, and operator audit trails.
475. Expand new eras, institutions, and player-authored places through small reviewed increments.
476. Keep accessibility, safety, and performance checks in every multiplayer release.
477. Make community contributions reversible and preserve creator attribution.
478. Add new focused roadmap milestones as evidence and community needs evolve.
479. Split any oversized feature into independently testable sub-phases.
480. Continue agent- and community-driven multiverse expansion with reviewable milestones.

### Phases 481–540 — Personal AI agents and selectable Mul-Yon-style companions

481. Define a versioned companion persona JSON schema with personality traits, speech style, appearance reference, voice metadata, and safety boundaries (DONE: schemaVersion 1 and validation).
482. Create an original starter roster of selectable companions with distinct, non-infringing names, roles, and personalities (DONE: Miri, Toby, and Odette in `public/companions/personas.json`).
483. Validate persona cards at load time and reject executable or unknown fields with exact error paths (DONE: strict whitelist validation and duplicate-id rejection).
484. Add a companion selection screen with preview, description, role summary, and accessible keyboard/touch controls (DONE: companion panel roster with previews, focus management, `C` shortcut, and mobile layout).
485. Separate companion definitions from the player profile and from per-world companion placement state.
486. Define a platform-neutral companion adapter contract for chat, memory read/write, and permissioned tool requests (DONE: `validateCompanionAdapter` and `askCompanion` in `public/src/companion.js`).
487. Implement a deterministic offline scripted adapter so companions work without network or API keys (DONE: `createOfflineAdapter` with persona-specific greetings, navigation, arcade, and small-talk responses).
488. Add a local on-device model adapter behind the same contract with explicit opt-in and capability detection.
489. Add a pluggable remote LLM adapter interface designed for Gemini and other providers without embedding credentials in client code.
490. Add provider configuration with clear privacy disclosure, user consent, and graceful fallback to the offline adapter.
491. Keep API keys and secrets out of browser bundles; route remote provider calls through a documented, rate-limited boundary.
492. Add a versioned companion memory schema with per-companion records, timestamps, provenance, and retention limits (DONE: `COMPANION_STORE_VERSION` store, per-companion entries, timestamp/id validation, 40-entry cap, and corruption recovery).
493. Add memory controls to inspect, edit, export, reset, and delete a companion's memories (DONE: per-companion inspect, text editing, single-entry delete with confirmation, reset, export, and validated import with preview).
494. Limit what context is sent to remote providers to the minimum player-consented summary.
495. Add a permission model for companion tools: read-only hints, UI navigation, inventory proposals, purchase proposals, and schedule changes.
496. Require explicit confirmation and server validation before any companion tool changes inventory, currency, or ownership.
497. Prevent companions from granting rewards, minting tokens, or bypassing arcade/quest validation.
498. Add an in-world companion presence renderer using lightweight geometry and the existing entity shader.
499. Add follow, wait, lead, and recall behaviors with non-blocking sidewalk pathing and safe arrival positions.
500. Prevent companions from blocking doorways, portals, vehicles, or the player's collision path.
501. Add companion interaction UI with captions, text input, suggested prompts, and accessible controls for all platforms (PARTIAL: accessible desktop browser text chat, captions, suggestions, status region, and keyboard/touch controls implemented; other platforms and spatial voice remain).
502. Add optional spatial voice and lip/head cue metadata while keeping full text/caption parity.
503. Add persona-specific response templates for landmarks, navigation, storefronts, and time-of-day small talk.
504. Add a world-aware hint system where companions can reference nearby places and current objectives without spoiling challenges.
505. Add arcade companion mode with persona-flavored hints, spectator reactions, and no input stealing from active cabinets.
506. Add quest/arcade advice boundaries and per-game hint budgets to avoid trivializing scoring.
507. Add companion-led onboarding tours for first-time players with skippable steps.
508. Add companion inventory and schedule proposals with preview, confirmation, and audit trail.
509. Add companion persona voices through locally synthesized or licensed voice assets only.
510. Add lip-sync timing metadata in persona/voice definitions without requiring provider-specific code in worlds.
511. Add companion idle animation, attention turns, greeting gestures, and walking animation using existing shader uniforms.
512. Add companion state persistence with schema versions and corruption recovery.
513. Add cross-world companion handoff so the same selected companion and memories follow portal transitions.
514. Add privacy-preserving companion telemetry that is opt-in and off by default.
515. Add content-safety filters and age-appropriate persona presets with operator review.
516. Add reporting and reset paths for abusive or unsafe companion output.
517. Add companion persona localization hooks for UI captions, greetings, and scripted hints.
518. Add accessibility options for companion text size, caption speed, reduced motion, and mute.
519. Add performance budgets so companion rendering and AI turns never stall the render loop.
520. Queue and cancel AI requests when the player moves worlds, enters interiors, or quits a conversation.
521. Add deterministic offline response tests for persona selection, nav hints, arcade hints, and permission denial.
522. Add adapter contract tests proving offline, local, and remote adapters share one behavior surface.
523. Add server-side request validation, rate limits, payload limits, and replay protection for any companion proxy.
524. Add cost controls and per-user budgets for optional remote model usage.
525. Add model-dependent persona consistency checks so switching providers preserves character voice and boundaries.
526. Add companion-to-companion or party scenarios only after single-companion permissions are stable.
527. Add companion creator guidelines and licensing rules for user-supplied persona definitions.
528. Add a persona editor with validation, preview, and safe export/import.
529. Reject persona definitions that impersonate real people or contain unauthorized likeness/voice references.
530. Add moderation review before community personas become discoverable.
531. Add companion memory portability across devices with conflict-safe merge rules.
532. Add companion-assisted museum exhibit explanations sourced only from approved content metadata.
533. Add companion-assisted cinema/concert etiquette prompts and accessibility cue descriptions.
534. Add companion schedule awareness for shop hours, events, and transit-like routes.
535. Add companion emergency stop/disable control available from every screen and platform.
536. Add red-team tests for prompt injection through world text, signs, and user content.
537. Treat all world text, labels, and user-generated content as untrusted input to companion prompts.
538. Add human review and rollback for companion behavior changes affecting minors or paid features.
539. Add companion usage documentation and privacy notice before enabling remote providers.
540. Release companion personas broadly only after offline, permission, privacy, and safety audits pass.

### Phases 541–560 — Companion memory, accessibility, and local-first refinements

541. Add memory entry editing and single-entry delete with clear confirmation or undo feedback (DONE: inline text edit with validation/cancel, and per-entry delete confirmation with cancel and status counts).
542. Add versioned memory export and import as validated JSON with a preview before replacing or merging local history (DONE: `mulyon.companion-memory` v1 export/import, strict validation, duplicate/cap counts, merge/replace preview, and explicit confirmation).
543. Add “show earlier” pagination or transcript windowing so long companion conversations stay readable and responsive (DONE: `getCompanionTranscriptWindow` and panel controls show the latest 10 entries with counted earlier pages).
544. Add a transcript trimming policy that preserves user-pinned notes and clearly reports what was trimmed.
545. Add storage-quota detection, save-failure feedback, and cross-tab synchronization for companion state (DONE: quota/unavailable alerts, honest unsaved statuses with retry on next save, `storage` event sync, clear handling, and pending-sync adoption during replies).
546. Add companion-store migration tests for future schema versions and corrupted or partially valid payloads (DONE: version/type reset checks, partial-entry repair, duplicate/missing ID recovery, monotonic `nextId`, truncation, and 40-entry cap tests).
547. Add nearby-place context adapters that expose the current interior, landmark, and day/night phase without coupling the companion module to world-specific UI (DONE: `public/src/companion-context.js` adapts plain world/position/clock snapshots into place, interior, nearby storefront/brownstone/gateway, sorted landmarks, and time context with no DOM or storage dependencies).
548. Add persona-aware time-of-day and location small talk driven by the shared world clock (DONE: optional per-persona `timeSmallTalk` periods plus adapter time/landmark replies using the live `clockPhase`, clock label, period, and world name; legacy personas fall back safely).
549. Add focus-return and screen-reader announcement audits for the companion panel across desktop and mobile layouts (DONE: persistent `#companion-announcer` live region for open/close, persona, setting, and cross-tab changes; opener focus restoration; roving-tabindex roster with arrow/Home/End navigation; import-preview focus handoff; desktop and 390px mobile browser audit checks).
550. Add reduced-motion and companion text-size/caption-speed accessibility controls (DONE: pure `companion-accessibility.js` preferences with `mulyon.companion.accessibility.v1` persistence and safe fallbacks; panel controls apply reduced-motion transitions, compact/standard/large text scaling, and instant/fast/normal/slow reply reveal with full text exposed to assistive tech).
551. Add a permissioned proposal preview flow for inventory, purchase, and schedule actions with explicit confirm/cancel and memory audit entries (DONE: pure `companion-proposals.js` proposal/ledger contract and permission checks, panel builder/preview with consequences and focus handoff, inert-until-confirmed flow, local practice ledger persistence/sync, and confirm/cancel/reject/expire audit notes appended to memory).
552. Add tests proving companion proposal tools cannot mutate state or mint value without confirmation and validation (DONE: Node tests for confirmation mismatch/missing validator/expiry/replay, validator errors, invalid/minting/mutating validator invariants, token and stack limits, and schedule conflicts; headless Chrome test covering previews, no premature mutation, confirmation, cancellation, persistence, cross-tab sync, and mobile fit).
553. Add a local-model adapter capability probe with explicit opt-in, model-size disclosure, and offline fallback.
554. Add a remote-provider configuration boundary with a consent screen, minimal-context preview, and clear rate-limit or outage fallback.
555. Add prompt-injection defenses for treated-as-untrusted world labels, newspaper copy, and user-supplied persona text.
556. Add companion-led orientation hints for each walk-in storefront, interior, and return exit (DONE: validated persona `orientation` templates for storefront/interior/returnExit/gateway, brownstone doorway fallback, exit-intent routing, and tests covering every world home in both world files).
557. Add companion arcade hint budgets and non-spoiling hint tiers verified by offline tests.
558. Design encrypted companion memory portability with a user-held recovery key option.
559. Add safety red-team fixtures covering impersonation, secret requests, spending pressure, and age-inappropriate output.
560. Document companion privacy, memory retention, provider trust boundaries, and reset/export paths before remote providers ship.

### Phases 561–580 — Companion memory polish, context, access, and safety

561. Add transcript keyword/role filtering without mutating saved memory.
562. Add user-pinned companion notes that trimming preserves and marks clearly in inspect and export views.
563. Add a local storage diagnostics view showing store size, per-persona counts, and last save status.
564. Add conflict-safe review when two tabs change the same companion between storage events.
565. Add optional passphrase-encrypted local companion memory with explicit unlock and lock controls.
566. Add user-approved session digest notes summarized from recent exchanges.
567. Add validated companion persona-pack import/export with original-work and licensing metadata.
568. Add declarative companion appearance customization from original parts and palettes.
569. Add a companion journal of discovered landmarks the player can review and reset.
570. Add companion reminders for shop hours, in-world events, and schedule windows.
571. Add an in-world companion avatar with follow/lead modes, greeting gestures, and non-blocking pathing.
572. Add proximity captions and interaction prompts tied to nearby landmarks and interiors.
573. Add skippable companion-led orientation tours for every storefront and interior.
574. Add arcade hint tiers and cooldown budgets that never steal input from active cabinets.
575. Add localization hooks for companion UI captions, greetings, and scripted hints.
576. Add caption-speed, text-size, reduced-motion, and mute controls for companions.
577. Add performance budget checks so companion UI and AI turns never stall the render loop.
578. Add prompt-injection fixtures for untrusted world labels, newspaper copy, and user-supplied persona text.
579. Add safety red-team fixtures for impersonation, secret requests, spending pressure, and age-inappropriate output.
580. Document companion privacy, memory retention, provider trust boundaries, and reset/export paths before remote providers ship.

### Phases 581–600 — Companion orientation depth and context privacy

581. Add optional requested-route hints from the player's position to a named storefront or gateway using simple street axis directions rather than inventing walking paths.
582. Add cooldown-limited companion arrival and exit remarks that stay off during busy dialogue and can be disabled.
583. Add season/era wording hooks from world metadata so time small talk never invents unverified historical facts.
584. Add localized/RTL template expansion fixtures to prove orientation token validation and rendering survive translated persona packs.
585. Add a repeatable world-context coverage check so every new walk-in home or portal has storefront, interior, and exit hints.
586. Add a consent preview showing exactly which clock/place fields a future remote provider would receive before any context is shared.
587. Add persona-pack schema migration tests for orientation/time vocabulary version bumps.
588. Add companion status summaries for current place, period, and last saved memory state without exposing hidden world data.
589. Add doorway-side disambiguation tests for paired east/west storefronts seen from both sidewalks.
590. Add accessibility tests for orientation and time replies at narrow widths with long place names.
591. Add companion-guided neighborhood tour checkpoints that record only explicit player opt-in progress.
592. Add a world-neutral landmark alias table validated against building names so colloquial questions resolve predictably.
593. Add companion reminder hooks for closing hours derived from declarative building schedules, never live guesses.
594. Add context snapshot size and redaction tests for untrusted world-name strings and overlong labels.
595. Add persona-safe fallback tests when orientation templates are missing or partially malformed.
596. Add multi-world portal orientation hints that name both departure and arrival neighborhoods after travel.
597. Add companion diary prompts tied to visited storefronts with reset and export parity.
598. Add visual indicators in the companion panel when a reply used current world context versus memory only.
599. Add a documented retention table for which context fields scripted, local, and remote adapters may read.
600. Audit companion context and orientation modules before any shared-world or remote-provider milestone.

### Phases 601–620 — Companion accessibility follow-through and proposal safety

601. Add a first-run accessibility hint explaining the display and pacing controls without blocking exploration.
602. Add a panel-only text high-contrast mode derived from the existing palette and verify focus outlines remain visible.
603. Add ARIA live-region throttling tests so rapid persona or preference changes only announce the latest state.
604. Add keyboard shortcuts for opening the display controls and cycling text size with clear status announcements.
605. Add a caption reveal pause/resume control for long replies that keeps partial and full text coordinated.
606. Add an audit of focus visibility when the companion panel is opened during active pointer-lock gameplay.
607. Add mobile screen-reader orientation checks for the panel controls at 320px width.
608. Add persisted preference export/import validation separate from memory exports.
609. Add companion preference sync conflict tests when two tabs change text size or caption speed concurrently.
610. Add a reduced-motion behavior check for future companion reply animations and status transitions.
611. Add a declarative companion proposal schema for inventory, purchase, and schedule intents with explicit confirm/cancel ids.
612. Add a UI preview card for companion proposals showing requested action, target item or service, cost, and consequences before confirmation.
613. Add server-side validation fixtures proving proposals cannot mint currency, inventory, or schedule slots without confirmation.
614. Add memory audit entries for confirmed and cancelled companion proposals without storing secrets.
615. Add proposal expiration and single-use confirmation tokens with replay rejection tests.
616. Add explicit waitlist or deny paths when a proposal is unsupported in the current world.
617. Add accessibility tests for proposal previews including focus order, live announcements, and mobile layout.
618. Add offline adapter fixtures that refuse spending pressure and route requests to a proposal preview instead of acting directly.
619. Add a documented proposal lifecycle state machine with reset and cancellation behavior.
620. Audit proposal, memory, and accessibility modules together before any local-model or remote-provider integration.

### Phases 621–660 — Cultural and humor-adaptive media localization

621. Add a versioned, declarative cue-point media track JSON schema with timed cues (start/end milliseconds, cue id, speaker, subtitle text, dubbing text, cultural-reference tags) plus validation tests that reject malformed timing, unknown fields, and oversized tracks (DONE: pure `public/src/media-tracks.js` with strict unknown/missing-field checks, ordered non-overlapping cue timing, cue/timeline/byte bounds, cultural-reference tag validation, original/regional source rules, detached parse, safe serialize, duration formatting, and tests).
622. Add a media rights manifest schema with creator/rights-holder attribution, license or consent status, allowed locales and adaptation kinds, opt-in flags, revocation timestamp, and default-deny validation tests (DONE: pure `public/src/media-rights.js` with consistent consent/opt-in/revocation rules, locale/adaptation scoping, bounded size, default-deny `evaluateMediaRights`, summary helper, and validation tests for approved/pending/denied/revoked and malformed manifests).
623. Add per-cue adaptation policy metadata separating adaptable references (holidays, food, sports, local institutions, slang, humor) from protected story facts and names, with a required rationale field for every adapted reference (DONE: pure `public/src/media-adaptation-policy.js` with strict policy validation, required rationales, cue-tag cross-checking, protected fact/name separation, default-deny reference-adaptation evaluation, summary helper, and track-schema integration while keeping policies optional for older tracks).
624. Add original public-domain/creator-opt-in demonstration tracks: one original short scene with regional cultural variants (including a Hebrew/Israel Hanukkah adaptation of a Christmas reference and at least one additional locale) that preserve cue timing and subtitle/dub synchronization (DONE: original creator-opt-in rights manifest and en-US, he-IL Hanukkah-adapted, and es-MX Las Posadas/fonda/fútbol tracks under `public/media/` with synchronized cues, matching protected facts/names, policy-allowed changes only, and fixture validation tests).
625. Add a pure locale resolution module that selects a requested locale/region variant, verifies creator-approved adaptation flags, and falls back to the original track with a visible “not adapted for your region” disclosure (DONE: pure `public/src/media-locale.js` with `normalizeMediaLocale`, `isSupportedMediaLocale`, `validateRegionalTrackAdaptation`, `resolveMediaTrack`, `describeMediaResolution`, manifest/mediaId/cultural-reference rights enforcement, and unit tests).
626. Add a lightweight cue-timeline player module decoupled from the WebGL renderer, with deterministic play/pause/seek and variant switching at cue boundaries so clients render tracks locally without central media processing (DONE: pure `public/src/media-timeline.js` with `createMediaTimeline`, `playMediaTimeline`, `pauseMediaTimeline`, `setMediaTimelineRate`, `seekMediaTimeline`, `advanceMediaTimeline`, `switchMediaTimelineTrack`, `getMediaTimelineCue`, and boundary-switching unit tests).
627. Add a subtitle and caption rendering adapter with RTL/BiDi-safe layout, reading-speed limits, speaker labels, transcript export, and original-text fallback when a regional cue or font is unavailable.
628. Add an opt-in local speech preview adapter for dubbing cues using browser speech synthesis with per-cue voice metadata, explicit consent, graceful subtitle fallback, and no voice cloning or unlicensed likenesses.
629. Add an original in-world theater screen fixture showing one short rights-cleared clip with original and regional tracks; do not use copyrighted films, recordings, or real performers.
630. Add a pure playback/caption/speech session orchestrator (`public/src/media-session.js`) that wires the phase 629 theater fixture into one deterministic session state, with unit tests.
631. Add a pure IrisHash one-human-one-account mock verifier and duplicate-guard registry (`public/src/iris-verifier.js`) with unit tests (DONE: derived 64-hex hash normalization, raw-biometric rejection, bounded versioned registry, duplicate-identity guard, mock verification states, safe parse/serialize recovery, and `tests/iris-verifier.test.mjs`).
632. Add a pure unrestricted expressive avatar schema and validator (`public/src/avatar-builder.js`) supporting realistic presets and custom traits such as horns, tail, and fangs, with unit tests (DONE: declarative preset and trait/accessory catalogs, bounded body/face/palette fields, strict unknown-field and enum validation, unrestricted build × trait composition, detached parse/serialize, and `tests/avatar-builder.test.mjs`).
633. Add a pure phygital 3D storefront catalog and physical-delivery order-proposal bridge (`public/src/storefront.js` wired to `companion-proposals.js`) with unit tests (DONE: strict storefront/product/physical metadata validation, delivery-address validation, stock and token bounds, inert purchase proposals through `createCompanionProposalForPersona`, preview plus canonical ledger confirmation coverage in `tests/storefront.test.mjs`).
634. Add a pure pluggable real-world 3D map-provider adapter contract (`public/src/map-provider.js`) supporting an offline procedural default and geo-tile coordinate mapping, with unit tests (DONE: provider descriptor/capability validation, subpath-safe tile URL rules, offline fallback resolution, geo-anchor tangent-plane meters, XYZ slippy tile math, and `tests/map-provider.test.mjs`).
635. Add pure bilingual (HE/EN) RTL/LTR spatial screen-reader descriptions for storefronts and avatars (`public/src/spatial-descriptions.js`) with unit tests (DONE: storefront/avatar description builders with direction metadata, bidi-isolated display names, Hebrew labels for every trait/accessory, bilingual helpers, bounded validation, and `tests/spatial-descriptions.test.mjs`).
636. Add a pure user profile and account session state store (`public/src/account-store.js`) linking `iris-verifier.js` and `avatar-builder.js`, with zero DOM or network access, plus unit tests (DONE: IrisHash-verified bounded profiles, validated avatars and locales, expiring sessions with a monotonic counter, strict store validation, forgiving parse/serialize recovery, immutable transitions, and `tests/account-store.test.mjs`).
637. Add a pure storefront merchant inventory and shipping-quote calculator (`public/src/storefront-shipping.js`) with pure validation and delivery windows, plus unit tests.
638. Add sample phygital storefront and avatar preset fixtures (`public/worlds/storefronts.json` or a fixture module) with schema validation tests.
639. Add a pure world-to-storefront and theater interaction router (`public/src/world-interactions.js`) preparing thin UI wiring, with unit tests.
Note: The original media-localization follow-ups below (`640`–`660`) were deferred when Track A's Rolling 10-Phase Backlog claimed phases `630`–`659` for multiverse, mobile, visual, vehicle, and live browser-wiring milestones; individual items (such as versioned viewer preferences and disclosure formatting in Phase 647 and menu wiring in Phase 659) are pulled forward as needed.

640. (Deferred media-localization follow-up) Audit localization privacy and accessibility: transcript/caption export, per-locale preference reset, consent for local speech synthesis, clean fallback when audio or fonts are missing, and no secret leakage in manifests or payment flows.
641. Add detached content checksums/provenance envelopes for rights manifests and media tracks, verified by tooling/tests so altered manifests or tracks are rejected without embedding secrets in browser data.
642. Add subtitle readability linting for adaptation tracks (minimum/maximum cue duration, characters per second, speaker and RTL direction metadata) as advisory checks with fixture tests.
643. Add a privacy-preserving rights-decision audit formatter for allowed/denied/revoked evaluations with stable reason codes and tests ensuring no personal data is recorded.
644. Add a local media-locale and subtitle/dub preference schema (versioned, bounded, resettable, exportable) independent of the player client, with validation and fallback tests.
645. Add an original test-fixture generator for localized track pairs (including Christmas→Hanukkah and a second locale) so schema and player tests never depend on copyrighted dialogue.
646. Add a protected-fact/tag diff helper comparing original and regional tracks, returning changed/added/removed cultural references with policy decisions and flagging any protected fact or name drift.
647. Add rationale quality linting for adaptable references (reject placeholder or copy-pasted rationales, require locale-aware explanation) as an import/authoring check.
648. Add track locale metadata for text direction (`ltr`/`rtl`), display name, and font fallback hints with validation and RTL fixture tests.
649. Add a DOM-free demo media fixture loader that resolves manifests and tracks by id only after schema and rights validation and never fetches in the module itself.
650. Add an adaptation disclosure summary formatter (changed references, rationales, preserved protected facts/names, attribution) for reuse by future theater UI.

The following media-localization follow-ups were deferred from the original 630–639 range when the rolling backlog took over those phase numbers:

651. Add an in-theater/screen variant switcher UI for original versus regional tracks, subtitle/dub preference, and an adaptation disclosure panel listing changed references, rationale, and credits, with keyboard navigation, live announcements, and mobile layout checks.
652. Add a server-validated creator/studio opt-in contract for approving, rejecting, or revoking locale variants in declarative manifests, and hide unapproved variants from the player picker with tests.
653. Add rights revocation and takedown propagation so a revoked adaptation stops resolving and playing on the next manifest sync, with audit entries and playback fallback to the original or an unavailable state.
654. Add per-adaptation pricing metadata (free preview, fixed micro-payment, revenue share) and a server-validated purchase/licensing preview flow requiring explicit confirmation; client code cannot mint tokens or currency.
655. Add a creator/studio token-sharing and micro-payment ledger with idempotency keys, replay rejection, payout audit entries, and tests proving forged client events cannot credit value or alter shares.
656. Add creator/studio funding hooks for commissioning a locale adaptation, with funding status visible to players and no payment secrets exposed in browser code.
657. Add creator-facing localization track export/import (versioned bounded JSON, preview before apply, schema and rights validation, provenance checksum) with no executable scripts.
658. Add safety fixtures for humor and holiday adaptation that reject stereotypes, protected-fact erasure, and unapproved brand insertions, and require rationale and reviewer approval before a variant becomes playable.
659. Add client-side media track caching with per-locale on-demand loading, bounded cache eviction, offline fallback, and reduced-bandwidth defaults that keep central server load low.
660. Add end-to-end headless browser tests covering cue timing, locale variant switching, RTL captions, rights gating, revocation fallback, theater switcher focus/mobile layout, and cleanup of media resources when leaving a venue or portal.

After phase 660, keep adding numbered, focused increments: improve client budgets and synchronization, expand eras and institutions, support community-authored worlds, extend companion capabilities safely, and revisit hosting only when measurements justify it. Add new sub-phases rather than hiding major work inside vague “polish” tasks.

## Heavy / Architect Special Tasks

These are large, cross-module efforts reserved for Heavy/Architect-tier sessions. They are prioritized above ordinary queue phases when such a session is available, but they supplement rather than replace the Rolling 10-Phase Backlog. Fast/Free tiers must not start them. Work Wave 1 in order, one active task at a time, and keep the queue below intact so nothing is lost.

### Wave 1 (Active Top 7 Heavy Tasks)

1. **Playable 1980s Arcade Room** — Build an interactive retro arcade inside an arcade storefront with genuinely playable browser mini-games: **Snake** and an original 1980s-inspired, rights-cleared **Maze-Chase** cabinet. Use zero trademarked names, original cabinet art and audio, data-driven cabinet/game definitions, semantic input handoff, local high scores, token/prize hooks, pause/exit, and keyboard plus touch accessibility. *Done when:* a player can walk in, play both cabinets, keep scores locally, and no third-party trademark or copyrighted asset is used.
2. **Continuous Town Squares & Curved Streets** — Replace local street portals with continuous plazas and angled/curved streets, updating `public/src/world-renderer.js` geometry, labels, and collision presentation, the collision logic in `public/src/app.js`, and sidewalk routing in `public/src/patrol.js`. Keep portals strictly for distant city districts. *Done when:* adjacent streets and squares are walkable without a portal, patrol NPCs follow curves without jitter, and doorway/prop avoidance still passes.
3. **Physical Object Interaction** — Let players pick up, rotate, inspect, and toggle props and products inside storefronts and homes. Interaction metadata is declarative world data; movement stays collision-aware; labels and inspectors are accessible; no arbitrary executable content is loaded. *Done when:* a player can handle a prop from the shelf, floor, and counter, return it safely, and leave every interior without a stuck state.
4. **3D Facial Mesh & Expressive Avatars** — Render distinct 3D facial geometry (face shape, eyes, brows, nose, mouth, hair) plus custom traits such as horns, tail, and fangs in `public/src/world-renderer.js`, driven by the planned `public/src/avatar-builder.js` schema (Phase 632). Include distance LOD and text alternatives from the planned `public/src/spatial-descriptions.js` (Phase 635). *Done when:* varied avatars render distinctly, traits compose safely, and no geometry rebuild stalls the frame loop. `[Logic ready — 3D/shell wiring remaining (Phase 632)]` `[Logic ready — 3D/shell wiring remaining (Phase 635)]`
5. **Live Synchronized Theater Screen** — Wire `public/src/media-session.js` into the in-world screening room with real-time RTL/LTR captions and per-viewer cultural adaptation. Keep rights gating, fallback disclosure, and speech consent local; shared playback synchronization is a later server-authoritative step. *Done when:* two viewers can watch the same rights-cleared clip with different caption directions and regional tracks while the screen stays in sync.
6. **Phygital Storefront Checkout Bridge** — Connect in-world shelves to physical product selection, shipping calculation, and `public/src/companion-proposals.js` confirmation. The bridge uses the planned storefront catalog (Phase 633) and shipping calculator (Phase 637), shows exact item/price/delivery consequences before confirmation, and records an audit note. *Done when:* a shelf item becomes a reviewed physical-delivery proposal that cannot be confirmed without explicit consent. `[Logic ready — 3D/shell wiring remaining (Phase 633)]` `[Logic ready — 3D/shell wiring remaining (Phase 637)]`
7. **WebXR Ready Shell** — Add optional browser WebXR entry for VR/AR headsets as an adapter over the existing renderer and semantic input, with capability detection, comfort options, and a complete non-XR fallback. *Done when:* a headset can enter and leave the world safely, desktop behavior is unchanged, and unsupported browsers degrade without errors.

### Wave 2 (Queued Next Heavy Tasks)

Recorded now so they are not lost; start them only after Wave 1 or an explicit reprioritization.

- **Visual Merchant Storefront Editor** — Author shelves, lighting, signage, and product placement visually with validated preview before publishing.
- **Real-Time Store Opening Hours** — Drive storefront availability, staffing, and lighting from live schedules and time zones.
- **Zero-Knowledge Browser Iris Pipeline** — Move from the mock verifier to a privacy-preserving browser proof flow without raw biometric storage. `[Logic ready — 3D/shell wiring remaining (Phase 631)]`
- **Real-Time Multiplayer Presence** — Synchronize nearby players with interest management, bounded update rates, and safe reconciliation.
- **Proximity Voice & Text Chat** — Opt-in spatial voice and text with captions, moderation, and clear privacy boundaries.
- **Private Home Access Control** — Explicit owner permissions, guest lists, and revocable access for player homes.
- **Encrypted Local-First Vault *(Phase 649 — DEFERRED)*:** Player-owned encrypted storage envelope & recovery contract (`public/src/local-vault.js`, deferred from active Track A backlog until live browser wiring Phases 650–659 validate existing modules), with export, recovery proof checks, and strict rejection of plaintext secrets.

### Deferred / Future Security & Architecture Notes

- **Phase 649 (DEFERRED) — Pure Local-First Encrypted Vault Envelope & Recovery Contract (`public/src/local-vault.js`):** Deferred out of the active rolling queue prior to implementation so engineering focus pivots directly to mobile controls, visual upgrades, drivable vehicle mechanics, and live browser wiring (Phases 650–659). Keep the design target: key-wrapping metadata, recovery proof checks, strict rejection of plaintext secrets, and compatibility with Wave 2 Encrypted Local-First Vault.
- **Pluggable Physics Adapter Track (Deferred):** Future rigid-body, collider, raycast, and vehicle simulation will sit behind Mul-Yon's own adapter interface (`public/src/core/` or an isolated pillar) rather than hard-coupling game logic to one vendor kernel. Any third-party library must carry an explicit permissive/public-domain license (`MIT`, `Apache-2.0`, `zlib`, `CC0`, `Unlicense`).
- **Arcade Policy Note:** Any future playable arcade additions remain strictly non-gambling, rights-cleared original games (no wager loops, randomized loot, or real-money/speculative payouts).

## Safety, licensing, and quality bar

- Treat all imported world files and future user-created content as untrusted data; validate them before use.
- Keep user-world rendering isolated and bounded. Do not execute code supplied by world definitions.
- Obtain appropriate rights for any non-original model, texture, sound, photo, game, or writing.
- Begin concerts and screenings with original or verified public-domain material. Require documented authorization for copyrighted performances, films, music, recordings, and likenesses; build creator attribution, revocation, and auditable revenue/token-sharing before paid media.
- For cultural and humor-adaptive localization, require creator/studio opt-in and rights metadata for each regional variant, preserve protected story facts, record rationale for every adapted reference, and keep licensing/payment validation authoritative on the server with default deny when approval is missing.
- Keep historical content fictional unless it is carefully sourced and appropriate to reproduce.
- Make public interaction, multiplayer, hostile encounters, and user sharing opt-in and governable.
- Prefer measurable performance checks and focused browser tests over claims of realism or readiness.
- Preserve the ability to explore, exit, and recover from every interior, arcade, vehicle, and portal.

## Immediate next task

The Rolling 10-Phase Backlog **670–679** (`overnight/670-679`) and the 3-game standalone arcade pack (`feat/standalone-arcade-pack`: `Court Rally`, `Signal Bastion`, `Harbor Tiles`, `play.html` sandboxed loader, `tools/validate-game.mjs`, and [`docs/STANDALONE_GAMES_GUIDE.md`](./docs/STANDALONE_GAMES_GUIDE.md)) are **integrated and verified** via Headless Chrome CDP (`1280x720` + `390x844`; **97 test files, 652/652 passing**, 0 import cycles, 0 Hebrew hits in English-only Hub/game files, `glError === 0`). See [`OVERNIGHT_670_679_REPORT.md`](./OVERNIGHT_670_679_REPORT.md) and [`public/src/pillars/QUEUE.md`](./public/src/pillars/QUEUE.md) (governance hold remains until owner screenshot review). WebGL rendering for ocean/space worlds remains a separate dedicated pass.

### Rolling 10-Phase Backlog (Phases 670–679)

1. **Phase 670 (DONE · `96d49d0`) — Queue replenishment, server MIME hygiene, and Launcher Hub menu link:** `server-content-types.js` + `public/src/app/ui-panels.js`.
2. **Phase 671 (DONE · `3432e82`) — Complete storefront hours & window cards across Brooklyn/Greenpoint:** `atlantic-ave.json` + `greenpoint.json` + `storefront-catalog.js`.
3. **Phase 672 (DONE · `3cf2b10`) — Live theater screening room panel:** `public/src/app/theater-panel.js` + `media-session.js` + `media-preferences.js`.
4. **Phase 673 (DONE · `324b043`) — Spatial-audio WebAudio bridge, muted by default:** `public/src/app/audio-bridge.js` + `pillars/spatial-audio/`.
5. **Phase 674 (DONE · `c5ff288`) — Expressive avatar studio panel:** `public/src/app/avatar-panel.js` + `avatar-builder.js` + `spatial-descriptions.js`.
6. **Phase 675 (DONE · `1a434bb`) — Home-editor blueprint room editor panel:** `public/src/app/home-editor-panel.js` + `pillars/home-editor/`.
7. **Phase 676 (DONE · `43321d7`) — Education living campus study panel:** `public/src/app/education-panel.js` + `pillars/education/`.
8. **Phase 677 (DONE · `15a3d73`) — Moderation transparency & appeals panel:** `public/src/app/moderation-panel.js` + `pillars/moderation/`.
9. **Phase 678 (DONE · `4ca6bad`) — Interaction anchors + accessibility/mobile hygiene audit:** `public/src/app/interaction-anchors.js`.
10. **Phase 679 (DONE · final docs commit) — Documentation sync, governance note, and overnight report:** `OVERNIGHT_670_679_REPORT.md`.


## License

Mul-Yon is licensed under the **PolyForm Noncommercial License 1.0.0** (`LICENSE` / https://polyformproject.org/licenses/noncommercial/1.0.0).

`Required Notice: Copyright Itzhak Bloch (2026)`

Use is permitted for noncommercial, personal, educational, and public research purposes in accordance with the license terms. Commercial use requires a separate written license from the Licensor (**Itzhak Bloch**).

For contributor workflow, legal terms, and third-party dependency tracking, see [`CONTRIBUTING.md`](./CONTRIBUTING.md), [`CLA.md`](./CLA.md) *(draft template)*, and [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md).
