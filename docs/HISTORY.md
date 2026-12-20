# Mul-Yon Project History Archive

> **Archive only — AI agents should NOT read this file at session start unless investigating past history.**
> For live code layout, use [`docs/REPO_MAP.md`](./REPO_MAP.md).
> For active goals and next tasks, use [`STATUS.json`](../STATUS.json), [`QUEUE.md`](../QUEUE.md), and [`README.md`](../README.md).

---

## 1. Archived `README.md` Detailed Status Snapshot (Through Phase 679)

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

---

## 2. Archived `README.md` Living Roadmap & Superseded Backlogs (Phases 1–679)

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

### Superseded `Immediate next task` Log (Phases 670–679)

## Immediate next task`), and `STATUS.json` before changing anything.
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

---

## 3. Archived `ARCHITECTURE.md` Completed Milestones (§3)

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
- **Rolling Backlog Phase 637 (Shipping quotes):** pure `public/src/storefront-shipping.js` validates merchant shipping policies (destination zones, per-service delivery classes, weight steps, transit days), aggregates a storefront basket against catalog stock, enforces weight and token bounds, applies free-shipping thresholds, chooses the cheapest eligible service with a deterministic tie-break, and computes UTC business-day delivery windows, tested in `tests/storefront-shipping.test.mjs`.
- **Rolling Backlog Phase 638 (Sample fixtures):** pure `public/src/sample-fixtures.js` provides a detached-copy sample phygital catalog (3 merchants, 7 products across letter/parcel/freight) and 3 avatar fixtures (2 realistic, 1 expressive with horns, tail, fangs, and wings), all validated by `storefront.js` and `avatar-builder.js` in `tests/sample-fixtures.test.mjs`.
- **Rolling Backlog Phase 639 (World interactions):** pure `public/src/world-interactions.js` validates storefront/theater proximity anchors, normalizes a plain world/mode/position snapshot, resolves in-range interactions deterministically by distance then anchor id, exposes semantic actions (`browse-storefront`, `watch-theater`), and bounds result counts, tested in `tests/world-interactions.test.mjs`. This completes the Rolling 10-Phase Backlog (phases 630–639).
- **Rolling Backlog Phase 640 (Greenpoint north block):** `public/worlds/era/1980s/nyc/brooklyn/greenpoint.json` gains two 1984 storefront/diner buildings (`Mason's Five & Dime`, `Starline Lunch Counter`) at `X = ±9.5, Z = 17` whose awnings and signage render from the existing building model, plus two lamps, two trees, a bench, a hydrant, a neighborhood dog (`Pepper`), three varied pedestrians (hat/bag/smoker with a matching smoke emitter), and a second scheduled patrol NPC. The brownstone `homes` count stays 1, so companion context assertions remain valid.
- **Rolling Backlog Phase 641 (Arcade cabinets):** pure `public/src/arcade-cabinets.js` validates an original trademark-free cabinet registry (game ids, control ids, token cost, reward caps, score limits, leaderboard sizes) and a local high-score/token store with deterministic per-cabinet ranking, tie-breaks, bounded token events, and forgiving parse recovery, tested in `tests/arcade-cabinets.test.mjs`.
- **Rolling Backlog Phase 642 (Snake state machine):** pure `public/src/arcade-snake.js` runs a deterministic seeded Snake game (PRNG state stored in the game state) with strict grid/snake invariants, a reversal-guarded direction queue, wall and self collision, tail-safe movement, growth and score consistency, pause/exit/restart, and full-board win detection, tested in `tests/arcade-snake.test.mjs`.
- **Rolling Backlog Phase 643 (Zone rules):** pure `public/src/zone-rules.js` validates versioned world zone documents (bounded rectangular bounds, unique kebab-case ids, combat consent text and respawn points outside the arena, participant caps), resolves a position with safe zones outranking combat zones and the smallest area winning within a type, and evaluates combat permission so both participants must share the same arena and opt in explicitly; safe zones always deny, and outside-all-zones denials name the exact participant(s) outside. Tested in `tests/zone-rules.test.mjs`.
- **Rolling Backlog Phase 644 (Semantic input):** pure `public/src/semantic-input.js` validates versioned keyboard/touch/gamepad/XR binding maps with per-source conflict detection, required-action coverage, radial deadzone clamping for analog axes and 2D sticks, strict snapshot normalization, and deterministic resolution of semantic action values plus a normalized movement vector. Tested in `tests/semantic-input.test.mjs`.
- **Rolling Backlog Phase 645 (Storefront hours):** pure `public/src/storefront-hours.js` validates versioned storefront schedules (seven-day weekly windows, date exceptions with closed/alternate windows and reasons, IANA time zones, closing-soon threshold), resolves an epoch instant to local wall-clock time, reports open/closing-soon/closed on half-open windows, and searches up to a year for the next opening while honoring exceptions. Tested in `tests/storefront-hours.test.mjs`.
- **Rolling Backlog Phase 646 (Prop inspector):** pure `public/src/prop-inspector.js` validates versioned prop and shelf documents (unique ids, safe world ids, placement types, home anchors, inspect bounds/distance, pitch/yaw limits with snap, accessibility labels) including shelf-slot cross-references and one-slot-per-shelf-prop rules; it also clamps/snaps inspect rotation and resolves player-position inspection with distance, return anchor, and accessibility output. Tested in `tests/prop-inspector.test.mjs`.
- **Rolling Backlog Phase 647 (Media preferences):** pure `public/src/media-preferences.js` defines versioned/resettable viewer preferences (locale, captions, dubbing, speech-synthesis consent, disclosure level) with forgiving normalization and strict validation, and a rights-gated adaptation disclosure formatter that reuses the media validators to summarize attribution, adapted references with rationales, and preserved protected facts/names with bounded output. Tested in `tests/media-preferences.test.mjs`.
- **Rolling Backlog Phase 648 (World registry):** pure `public/src/world-registry.js` validates `public/worlds/registry.json`, realm manifests, and world portal references: explicit `real-world`/`era`/`fiction` realm typing, manifest-relative world path resolution, unique world ids/paths, aliases, and cross-realm portals that must declare their target realm type. Tested in `tests/world-registry.test.mjs`.
- **Browser Pivot Phase 650 (Mobile touch controls):** pure `public/src/mobile-controls.js` tracks one movement joystick pointer and one look-drag pointer with shared `semantic-input.js` deadzone math, and `public/src/app.js` shows a left joystick (drag-to-edge sprint) plus right look pad only on coarse-pointer/touch devices, using `touch-action: none`, `100dvh`, and safe-area insets while preserving desktop pointer-lock, `#resume-look-button`, `#interaction-prompt`, and `#menu-button` flows. Tested in `tests/mobile-controls.test.mjs`.
- **Expansions integration (11-world ocean/space atlas):** `feat/expansions-cam-sub-space` merged into `master`; `public/src/world-validator.js` branches `environment: "ocean" | "space"` to the expansion scene validators (shared `{ ok, errors, warnings, summary }` contract) while street/interior worlds keep their exact existing behavior; `public/worlds/{real-world,fiction}/manifest.json` register all 11 worlds with zero realm leakage; `public/src/expansion-registry.js` mounts the 12 pure expansion descriptors behind the `expansions` flag from `public/src/app.js`. Tested in `tests/expansions-master-integration.test.mjs`. WebGL mesh/shader wiring in `world-renderer.js` remains for a separate visual pass.
- **Overnight integration Phases 670–679 + Standalone Arcade Pack (`feat/integrate-overnight-20261220`):** merged `overnight/670-679` (`f73c80a`) and `feat/standalone-arcade-pack` (`6f43ce3`) with zero conflicts, zero WebGL/renderer/physics changes, and **97 test files / 652 passing tests**. Adds live accessible browser-shell adapters (`theater-panel.js`, `audio-bridge.js`, `avatar-panel.js`, `home-editor-panel.js`, `education-panel.js`, `moderation-panel.js`, `interaction-anchors.js`), complete Brooklyn storefront hours, `server-content-types.js`, the `#menu-panel` Launcher Hub link, 3 new standalone games (`Court Rally`, `Signal Bastion`, `Harbor Tiles`), sandboxed `play.html` loader, `tools/validate-game.mjs`, and `docs/STANDALONE_GAMES_GUIDE.md`. Headless Chrome CDP QA verified desktop `1280x720` + mobile `390x844` across all surfaces (`glError === 0`, 0 page errors) and fixed `play-host.js` target normalization, muted-by-default sound on the 3 new games, `audio-bridge.js` closed-context promise rejections, and live menu-label refresh on spatial-audio toggle.

---

## 4. Archived `ARCHITECTURE.md` Manual File Map (§1, Replaced by `docs/REPO_MAP.md`)

## 1. Repository File Map

| Path | Layer | Role |
| --- | --- | --- |
| `server.js` | Server | Node.js built-in HTTP static server (`public/`), `/health`, and MCP `streamable_http` endpoint (`PORT` env or `3456`). |
| `server-content-types.js` | Server | Frozen static MIME map (`.css`, `.html`, `.js`, `.json`, `.svg`, `.ico`, `.png`, `.webp`, `.woff2`, `.wasm`) plus a case-insensitive `getContentType(path)` with an `application/octet-stream` fallback. No dependency, no network. |
| `public/launcher.html` | Hub Shell | English-only 3D floating-slab Launcher Hub (155 lines; `lang="en"`, `dir="ltr"`, `translate="no"`, no language toggle): 6 modules (`multiverse`, `shops`, `games`, `maps`, `learning-zone`, `media`), dual starfield canvases, and empty/standalone subviews. |
| `public/launcher.css` | Hub Styles | CSS perspective 3D extruded slab geometry, starfield positioning, subview panels, `prefers-reduced-motion`, and mobile layout (1067 lines; dead `.lang-toggle` and `[dir="rtl"]` rules removed). |
| `public/games/grid-viper.html` | Game Host | Standalone English-only 2D host for `Grid Viper` (92 lines; zero WebGL, no language toggle, links back to `../launcher.html#games`). |
| `public/games/neon-alley.html` | Game Host | Standalone English-only 2D host for `Neon Alley` (116 lines; zero WebGL, no language toggle, links back to `../launcher.html#games`). |
| `public/games/neon-alley.css` | Game Styles | Stylesheet for standalone `Neon Alley` (397 lines). |
| `public/games/neon-alley-main.js` | Game Client | Browser 2D canvas loop, keyboard/touch input, WebAudio cues, and local non-PII score UI for `Neon Alley` (833 lines; imports `../src/arcade-maze-session.js`). |
| `public/games/court-rally.{html,css}` / `court-rally-main.js` | Game Host | Standalone English-only 2D `Court Rally` paddle-and-prism arena (zero WebGL, muted by default, local non-PII scores; imports `../src/arcade-rally-session.js`). |
| `public/games/signal-bastion.{html,css}` / `signal-bastion-main.js` | Game Host | Standalone English-only 2D `Signal Bastion` abstract space defense (zero WebGL, muted by default, local non-PII scores; imports `../src/arcade-bastion-session.js`). |
| `public/games/harbor-tiles.{html,css}` / `harbor-tiles-main.js` | Game Host | Standalone English-only 2D `Harbor Tiles` signal-route tile puzzle (zero WebGL, muted by default, local non-PII scores; imports `../src/arcade-blocks-session.js`). |
| `public/games/play.{html,css}` / `play-host.js` | Game Host | Sandboxed drop-in game loader (`<iframe sandbox="allow-scripts">`, no `allow-same-origin`, normalizes `./games/<name>.html` catalog targets to `./<name>.html`, blocks recursive `play.html` and traversal, validates bounded `mul-yon:score` messages). |
| `tools/validate-game.mjs` | CLI Tool | Zero-dependency standalone game validator enforcing relative subpath-safe references, zero external URLs/`data:`/`innerHTML`/network APIs, `lang` attribute, and trademark hygiene. |
| `docs/STANDALONE_GAMES_GUIDE.md` | Docs | Authoring and validation guide for standalone drop-in games. |
| `public/src/hub/hub-registry.js` | Pure Logic | Exact 6-module Launcher Hub registry and validator (187 lines; `events` and `education` removed). |
| `public/src/hub/hub-router.js` | Pure Logic | Safe relative hash router, allowlist, world deep-link builder, and history stack (243 lines). |
| `public/src/hub/hub-i18n.js` | Pure Logic | Strict English-only LTR string table (`HUB_I18N_VERSION = 3`, 91 lines; zero Hebrew, no `he` table, no language toggle keys). |
| `public/src/hub/games-index.js` | Pure Logic | Standalone Games index registering all 5 games (`grid-viper`, `neon-alley`, `court-rally`, `signal-bastion`, `harbor-tiles`) plus non-PII local high-score board (English-only fields). |
| `public/src/hub/shops-catalog.js` | Pure Logic | Empty-by-default shops catalog schema, integer minor-unit cart, wishlist, and PII/payment rejection (225 lines; English-only). |
| `public/src/hub/commerce-adapter.js` | Pure Logic | Provider-agnostic commerce lifecycle contract (191 lines; unconfigured empty default). |
| `public/src/hub/maps-index.js` | Pure Logic | Empty-by-default present-day `real-world` maps atlas rejecting `era`/`fiction`/historical years (178 lines). |
| `public/src/hub/media-index.js` | Pure Logic | Empty-by-default media index validating safe relative paths and rejecting external URLs/PII (87 lines). |
| `public/src/hub-ui/main.js` | Hub UI | Launcher Hub DOM renderer for 6 3D slabs, dual starfield, tilt parallax, empty subviews, and standalone Games cards (413 lines; English-only, no language toggle). |
| `public/src/hub-ui/grid-viper-host.js` | Game Host JS | Standalone 2D `<canvas>` host wrapping `arcade-session.js` / `arcade-cabinets.js` (457 lines; English-only, zero WebGL, no language toggle). |
| `public/src/hub-ui/starfield-3d.js` | Hub UI | Dual-layer crisp pinpoint 2D `<canvas>` starfield with parallax offsets (197 lines). |
| `public/src/hub-ui/tilt-3d.js` | Hub UI | Damped pointer-driven 3D camera parallax controller (131 lines). |
| `public/src/hub-ui/storage-safe.js` | Hub UI | Safe `localStorage` JSON load/save wrapper (60 lines). |
| `public/src/arcade-maze.js` | Pure Logic | Original deterministic `Neon Alley` maze-chase state machine (1154 lines; zero DOM/WebGL). |
| `public/src/arcade-maze-session.js` | Pure Logic | Fixed-timestep `Neon Alley` session loop and non-PII leaderboard helpers (378 lines; zero DOM/WebGL). |
| `public/src/arcade-rally.js` / `arcade-rally-session.js` | Pure Logic | Deterministic `Court Rally` engine (630 lines) and fixed-timestep session/leaderboard bridge (404 lines; zero DOM/WebGL). |
| `public/src/arcade-bastion.js` / `arcade-bastion-session.js` | Pure Logic | Deterministic `Signal Bastion` engine (457 lines) and fixed-timestep session/leaderboard bridge (191 lines; zero DOM/WebGL). |
| `public/src/arcade-blocks.js` / `arcade-blocks-session.js` | Pure Logic | Deterministic `Harbor Tiles` engine (509 lines) and fixed-timestep session/leaderboard bridge (184 lines; zero DOM/WebGL). |
| `public/src/core/physics-adapter.js` | Pure Core | Opt-in rigid-body/collider/raycast adapter wrapping the frozen `public/src/experimental/physics/` kernel (766 lines). |
| `public/src/pillars/spatial-audio/` | Pillar | Self-contained spatial audio pillar (`pillar.json` 27 lines, `schema.js` 103, `attenuation.js` 144, `soundscape-mixer.js` 127, `index.js` 186, `PROGRESS.md` 15; merged via `feat/hub-and-pillars` `be2ceb5`). |
| `public/src/camera/`, `public/src/vehicles/`, `public/src/biomes/`, `public/src/expansion-meshes/`, `public/src/expansion-systems/` | Expansions | Pure simulation, geometry-buffer, shader-source, and system modules for the 11-world ocean/space expansion atlas (3/3/8/6/3 JS files; zero DOM/WebGL). |
| `public/index.html` | UI Shell | Semantic HTML shell, HUD (`topbar`, `bottombar`), newspaper dialog, companion panel, proposal form/preview, `#companion-announcer`. |
| `public/styles.css` | UI Styles | Responsive layout, HUD, companion panel, text-size scaling (`--companion-text-scale`), and `[data-reduced-motion]` rules. |
| `public/src/app.js` | Orchestrator | Thin browser entry point (228 lines): DOM map, shared mutable `state`, `moduleRegistry` pass-through wiring, `actions` bridge, `companionUI`, `updatePatrol`, `requestAnimationFrame` loop, and bootstrap (`worldTravel.loadInitialWorld`). |
| `public/src/app/arcade-panel.js` | App Controller | `#arcade-panel` session & 2D canvas renderer (276 lines): token/leaderboard store, nearby cabinet lookup, keyboard/touch direction queuing, fixed-tick stepping, pause/restart/exit. |
| `public/src/app/input-controller.js` | App Controller | Input & movement controller (387 lines): keyboard/WASD/arrows, pointer lock & `#resume-look-button`, mouse drag look, coarse-pointer twin-stick touch controls, `pointercancel`/`blur`/`visibilitychange` clearing, movement/doorway/portal stepping. |
| `public/src/app/interaction-controller.js` | App Controller | Interaction arbiter (452 lines): `E` primary action priority, `Escape` close hierarchy, prop inspect (`prop-inspector.js` & `inspect-rotation.js`), car enter/drive/exit, sparring ring, zone feedback, and NPC `TALK` greetings. |
| `public/src/app/ui-panels.js` | App Controller | UI panel & overlay controller (650 lines): error/toast/prompt, `#menu-panel` & travel menu registration (gates unrendered `ocean`/`deep-sea`/`space` worlds), Field Journal CRUD/export/reset, media preferences, `#storefront-panel`, `#newspaper-panel`, HUD/crosshair gating, focus restoration. |
| `public/src/app/world-travel.js` | App Controller | World registry & transition controller (391 lines): registry/manifest loading, portal validation, scene switching, collision/door/portal crossing checks, interior enter/exit, portal & menu travel (refuses unrendered `ocean`/`space` worlds before building geometry), and `leaveWorld()` cleanup. |
| `public/src/app/theater-panel.js` | App Controller | `#theater-panel` screening room over `media-session.js` + `media-preferences.js`: document-relative media paths, play/pause/seek, live RTL/LTR captions, `en-US`/`he-IL` variant switching, opt-in speech preview, and adaptation disclosure. |
| `public/src/app/audio-bridge.js` | App Controller | Guarded WebAudio bridge over the `spatial-audio` pillar: deterministic mixer snapshot adapter (quiet-zone dip, interior muffling) plus a procedural oscillator bed, opt-in menu toggle (`Off`/`Active`/`Unavailable`), and idempotent disposal. Silent until an explicit click. |
| `public/src/app/avatar-panel.js` | App Controller | `#avatar-panel` expressive avatar studio: real `avatar-builder.js` presets/validation, deterministic layered 2D SVG descriptors, live `spatial-descriptions.js` text, and isolated `mulyon.avatar.v1` storage. |
| `public/src/app/home-editor-panel.js` | App Controller | `#home-editor-panel` blueprint room editor over the `home-editor` pillar: top-down SVG plan, collision-aware placement/move/rotate/remove, undo/redo, JSON export, and isolated `mulyon.home-editor.draft.v1` drafts. |
| `public/src/app/education-panel.js` | App Controller | `#education-panel` Socratic study desk over the `education` pillar: seeded local demo campus/course, realm-labeled lessons, ask/hint/advance session flow, and privacy-preserving `mulyon.education.progress.v1` progress. |
| `public/src/app/moderation-panel.js` | App Controller | `#moderation-panel` local transparency preview over the `moderation` pillar: sample enforcement with expiry/evidence, appeal filing and decisions; no server, account data, or PII. |
| `public/src/app/interaction-anchors.js` | Pure Logic | Street/interior interaction anchor builder and resolver over `world-interactions.js`: canonical `worldId` identity, mode-separated coordinate spaces (exterior storefronts vs interior theater), and validated anchor documents. No DOM or storage. |
| `public/src/world-renderer.js` | WebGL Facade | Thin renderer facade (191 lines): re-exports the 12 pure surface/anatomy/label-clamp contracts and returns `createWorldRenderer` (`isSupported`, `resizeCanvas`, `createWorldPrograms`, `buildWorldGeometry`, `rebuildLabels`, `disposeWorldResources`, `renderFrame`). |
| `public/src/renderer/shaders.js` | WebGL Renderer | All 7 GLSL shader pairs (295 lines): lit world, brick facade, textured material, sky gradient, inspect view, additive radial-falloff night pass, and twinkling star field. |
| `public/src/renderer/gl-utils.js` | WebGL Renderer | WebGL & math helpers (309 lines): vector/matrix math, `createMeshBuilder`, `packGeometry`, entity buffer upload, shader/program compilation, `createWorldPrograms`, brick/material texture upload. |
| `public/src/renderer/geometry-builders.js` | WebGL Renderer | Primitive & world prop mesh builders (582 lines): surface constants, storefront helpers, boxes/spheres/cylinders/clouds, buildings/windows, street furniture & micro-life, cars/cockpit/steering/inspect props, portals, backdrop, and zone visuals. |
| `public/src/renderer/interior-builder.js` | WebGL Renderer | Walk-in interior geometry builder (332 lines): room shell, floor/ceiling/walls/partition/rug/lamp, and all furnishing types including `arcade-cabinet` and theater fixtures. |
| `public/src/renderer/dynamic-actors.js` | WebGL Renderer | Grounding, anatomy, dynamic meshes & labels (584 lines): `getStaticGroundY`, `getStreetSurfaceHeight`, `getPersonAnatomy`, cigarette pose/tip, `clampLabelScreenX`, NPC/dog/smoke/patrol/hero car/cockpit/inspect/storefront sign rendering, and screen-space label projection. |
| `public/src/renderer/lighting-pass.js` | WebGL Renderer | Day/dusk/night lighting & special passes (266 lines): `updateLighting`, sky quad, materials, brick facades, additive night lights (`ROAD_GLOW_Y` pools, radial halos, Greenpoint markers/sheen, strict GL state restore), and stars. |
| `public/src/renderer/world-scene-builder.js` | WebGL Renderer | Static scene builder & disposer (503 lines): consumes world JSON with `street-backdrop.js`, `alley-dressing.js`, `zone-visuals.js`, `patrol.js`, and `prop-inspector.js` to build/label/dispose world buffers and textures. |
| `public/src/procedural-textures.js` | Pure Logic | DOM-free procedural Canvas texture recipes (asphalt, brick/brownstone, sidewalk, window pane, wood awning) with seeded RNG, per-recipe painters, a shared cache registry with `dispose`, and a manifest. No WebGL context. |
| `public/src/companion-ui.js` | Companion UI | Companion panel DOM rendering, roving roster, chat transcript windowing, progressive caption reveal, memory edit/delete/export/import modal, accessibility controls, proposal preview/confirm/cancel/audit, `localStorage` & `StorageEvent` sync (`createCompanionUI`). |
| `public/src/ui-menu.js` | Menu Registry | Pure, DOM-free modular menu registry (`createMenuRegistry`, `getMenuSections`, `MENU_GROUPS`: `help`, `account`, `commerce`, `world`, `context`) driving `#menu-panel` without permanent floating HUD clutter. |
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
| `public/src/storefront-shipping.js` | Pure Logic | Merchant shipping policy validation and quote calculator: destination zones, per-service weight steps and transit days, inventory aggregation, stock/weight limits, free-shipping thresholds, and deterministic UTC business-day delivery windows. |
| `public/src/sample-fixtures.js` | Pure Logic | Sample phygital storefront catalog (3 merchants, 7 products spanning letter/parcel/freight) and 3 validated avatar fixtures (2 realistic, 1 expressive), exposed as detached-copy factories with no DOM or storage access. |
| `public/src/world-interactions.js` | Pure Logic | World-to-storefront/theater interaction router: bounded proximity-anchor schema, snapshot normalization, deterministic world/mode/radius filtering, semantic actions, and result limiting. No DOM or renderer access. |
| `public/src/zone-rules.js` | Pure Logic | World zone and safe/combat boundary evaluator: versioned zone documents with bounded rectangular bounds, unique ids, combat consent text and out-of-bounds respawn points, safety-first overlap resolution, and combat permission that requires both participants in the same opt-in arena. No DOM, renderer, or network. |
| `public/src/semantic-input.js` | Pure Logic | Semantic input action mapper: versioned keyboard/touch/gamepad/XR binding maps with conflict-free validation, radial deadzone clamping (`clampAxis`/`clampStick`), snapshot normalization, and deterministic action-value plus movement-vector resolution. No DOM, device APIs, or event listeners. |
| `public/src/storefront-hours.js` | Pure Logic | Storefront opening-hours and time-zone evaluator: validated weekly windows, date exceptions, IANA time zones via `Intl`, half-open window resolution, and open/closing-soon/closed states with the next wall-clock transition. No DOM, timers, or network. |
| `public/src/prop-inspector.js` | Pure Logic | Inspectable world prop and shelf metadata validator: prop/shelf cross-references, inspect bounds and distance, pitch/yaw rotation limits with snapping, safe home return anchor, accessibility text, and player-position inspection resolution. No DOM or renderer. |
| `public/src/street-backdrop.js` | Pure Logic | Deterministic street-end skyline layout: validated `bridge-el` / `waterfront-pier` presets, seeded silhouette generation (blocks, cornices, water towers, elevated-rail truss, harbor pier/water), and strict placement outside movement bounds, inside the floor quad, within the fog fade-out, grounded at `y = 0`, with zero colliders. No DOM or WebGL. |
| `public/src/field-journal.js` | Pure Logic | Local-only `mulyon.field-journal.v1` ledger of discovered worlds, walk-in homes, newspapers, and inspected props: strict validation, forgiving parse recovery, idempotent per-world+target recording with encounter counts, summary/description, deterministic export JSON, reset, and a never-throwing Storage adapter. No DOM, PII, or backend. |
| `public/src/alley-dressing.js` | Pure Logic | Deterministic dressing for the 2m building gaps between adjacent buildings: gap detection per side, brick side returns, low fence/gate on the 6.65m mouth line, fire-escape landings/ladders, and crates/dumpsters behind 7.1m, all dropped when they would enter a home doorway. No DOM or WebGL. |
| `public/src/sparring-ring.js` | Pure Logic | Consent-first friendly sparring state machine over `zone-rules.js`: combat-ring prompts, explicit opt-in gated by `evaluateCombatPermission`, bounded rounds and round timer, immediate Safe Zone cancellation, decline latch, forfeit/expiry respawn handoff, and UI-neutral prompt/description helpers. No DOM or renderer. |
| `public/src/night-lighting.js` | Pure Logic | Dusk/night `nightAmount` curve (lamp pools/halos, head/taillight and road glow, warm window tint), shared lamp-head position, and quad layout for dynamic night lights including the car-local → world transform matching `renderHeroCar`. No DOM or WebGL. |
| `public/src/storefront-catalog.js` | Pure Logic | Read-only 1984 shop window cards: validated declarative catalogs (labels, printed price strings, notes), availability-driven card builder over `storefront-hours.js` (open/closing-soon/closed/unposted plus formatted next change), and a one-line descriptor. Zero commerce, crypto, payments, or PII. No DOM or renderer. |
| `public/src/zone-visuals.js` | Pure Logic | Zone/portal boundary visuals: painted threshold and arena markings at surface-safe heights, Safe Promenade vs Sparring Ring signposts outside the patrol lane, portal threshold pads and chevrons on the approach side, and sign-label projection data. Validates through `zone-rules.js`. No DOM or WebGL. |
| `public/src/npc-greetings.js` | Pure Logic | Deterministic zero-PII ambient NPC greetings from the shared clock period, walking/bench-resting/resident state, and nearest storefront status, plus pure 2.4m talk-target selection. No DOM, storage, or network. |
| `public/src/arcade-session.js` | Pure Logic | Playable cabinet session bridging `arcade-cabinets.js` and `arcade-snake.js`: token spend, fixed-tick stepping, direction queue, pause/resume, paid restart, exit, high-score recording with a bounded reward loop, and leaderboard access. Original trademark-free cabinet, local practice tokens only. No DOM, canvas, storage, or timers. |
| `public/src/inspect-rotation.js` | Pure Logic | Continuous un-snapped pitch/yaw accumulator for prop inspection: clamps raw drag degrees to the prop's rotation limits before snapping display angles, so small pointer or joystick deltas cannot stall at a snap step. No DOM or renderer. |
| `public/src/media-preferences.js` | Pure Logic | Viewer media preferences (versioned/resettable locale, captions, dubbing, speech-synthesis consent, disclosure level) plus a bounded adaptation disclosure formatter with attribution, rationales, protected facts/names, and rights-gated playable-track selection. No DOM, storage, or speech engine. |
| `public/src/world-registry.js` | Pure Logic | World registry, realm manifest, and portal validator: root registry and manifest schema checks, explicit `real-world`/`era`/`fiction` realm typing, manifest-relative world path resolution, aliases, and typed cross-realm portal targets. No file system or network. |
| `public/src/world-validator.js` | Pure Logic | Declarative world document validator for street and non-street (`ocean`, `space`, `interior-hub`, `open`) worlds: relative-path checks, realm separation, unique IDs, non-overlapping doors/zones, and grounding invariants. No DOM, WebGL, or network. |
| `public/src/module-registry.js` | Pure Logic | Lightweight lifecycle and extension-point registry (`onWorldLoad`, `onTick`, `onInteract`, overlay/Escape arbitration, idempotent `onDispose`, feature flags, error isolation) plus swappable camera-rig (`first-person`/`third-person`/`overhead`) and vehicle-controller (`walk`/`car`/`submarine`/`spaceship`) contracts. |
| `public/src/expansion-registry.js` | Pure Logic | Read-only registration adapter (86 lines) for the ocean/space expansion modules (`camera-rig`, `camera-modes`, `avatar-spec`, `vehicle-contract`, `submarine`, `spaceship`, `underwater-scene`, `space-scene`, `transit-graph`, `audio-cues`, `discovery`, `vehicle-systems`): versioned descriptors gated behind the `expansions` feature flag with no-op disposal and duplicate-safe re-registration. No DOM, WebGL, storage, or network. |
| `public/src/experimental/physics/` | Inert Lab | Frozen zero-dependency 2D/3D physics kernel imported from `experiment/physics-kernel` (unwired; tested by `tests/physics-lab*.test.mjs`, documented in `docs/physics-lab/`). |
| `docs/WORLD_AUTHORING.md` | Docs | Concise declarative world authoring guide with street and non-street (`ocean`/`space`) templates and validation rules. |
| `public/src/mobile-controls.js` | Pure Logic | Multi-touch mobile twin-stick control state: independent movement and look joysticks, pointer-id isolation, shared `semantic-input.js` deadzone vector, continuous yaw/pitch look-rate stepping with pitch clamping, radius-clamped thumb offsets, and immutable updates. No DOM or pointer events. |
| `public/src/car-controller.js` | Pure Logic | Minimalist arcade car physics: throttle/brake-before-reverse, bounded forward/reverse speed, rolling drag, speed-proportional steering that inverts in reverse, a 0.1s delta cap, and immutable state updates. No DOM or renderer. |
| `public/src/door-transitions.js` | Pure Logic | Door, interior, and portal transition safety helpers: outward street/room exit poses facing away from doorways, `750ms` re-entry cooldown, and trigger-clearance exit latches to prevent ping-pong loops. No DOM or WebGL. |
| `public/src/arcade-cabinets.js` | Pure Logic | Arcade cabinet registry (original trademark-free game/cabinet metadata) and local high-score/token store: validated leaderboards with deterministic ranking, bounded token events, and forgiving parse recovery. No DOM, renderer, or storage. |
| `public/src/arcade-snake.js` | Pure Logic | Deterministic Snake mini-game state machine: seeded PRNG carried in state, validated grid/snake invariants, direction queue with reversal guard, wall/self collision, growth and score consistency, pause/exit/restart, and full-board win handling. No DOM, canvas, or timers. |
| `public/src/map-provider.js` | Pure Logic | Pluggable real-world map-provider contract: descriptor/capability validation, subpath-safe tile URL rules, offline procedural fallback, geo-anchor tangent-plane meters, and XYZ slippy tile math. No network or rendering. |
| `public/src/spatial-descriptions.js` | Pure Logic | Bilingual (English/Hebrew) LTR/RTL spatial screen-reader text for storefronts and avatars, with bidi isolation, Hebrew trait/accessory labels, direction metadata, and bounded validation. |
| `public/src/account-store.js` | Pure Logic | User profile and session store linking `iris-verifier.js` and `avatar-builder.js`: bounded profiles, validated avatars/locales, expiring sessions, strict validation, forgiving parse recovery, immutable transitions. |
| `public/worlds/registry.json` | World Data | Sharded root index (`version: 1`) of realm manifests plus backward-compatible aliases (`mulyon`, `greenpoint-1984`). |
| `public/worlds/era/1980s/manifest.json` | World Data | Era realm manifest (`era:1980s`) registering Brooklyn world ids, relative paths, `realmType`, `parentId`, venue slots, and venue/entity bundles. |
| `public/worlds/real-world/manifest.json` | World Data | Real-world realm manifest (`real-world:earth`) registering the 6 Earth ocean/space expansion worlds under `real-world:earth:ocean` / `real-world:earth:space`. |
| `public/worlds/fiction/manifest.json` | World Data | Fiction realm manifest (`fiction:imagined`) registering the 5 imagined deep-sea/space expansion worlds under `fiction:imagined:deep-sea` / `fiction:imagined:space`. |
| `public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json` | World Data | Fictional Brooklyn / Atlantic Avenue (Oct 1984): 8 buildings, 8 walk-in interiors, 4 patrolling NPCs, 2 benches, dog Benny, newspaper, portal to Greenpoint. |
| `public/worlds/era/1980s/nyc/brooklyn/greenpoint.json` | World Data | Secondary Greenpoint (Oct 1984) neighborhood: 10 buildings including a five-and-dime and lunch counter on the north block, 1 brownstone interior, 2 scheduled patrolling NPCs, benches, a neighborhood dog, and the return portal to Atlantic Avenue. |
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
| `tests/storefront-shipping.test.mjs` | Tests | Node tests for `storefront-shipping.js`: policy schema bounds, zone/service uniqueness, parse/serialize detachment, delivery-window business days, inventory aggregation, stock/weight limits, free shipping, and service selection. |
| `tests/sample-fixtures.test.mjs` | Tests | Node tests for `sample-fixtures.js`: storefront catalog and avatar fixtures validate, round-trip through serialize/parse, cover every delivery class, and return fresh detached copies. |
| `tests/world-interactions.test.mjs` | Tests | Node tests for `world-interactions.js`: anchor schema bounds, world/mode/radius filtering, inclusive radius boundary, deterministic ordering and tie-breaks, result limits, snapshot normalization, and rejection paths. |
| `tests/zone-rules.test.mjs` | Tests | Node tests for `zone-rules.js`: document/zone/bounds validation, parse/serialize detachment, safe-over-combat overlap priority, inclusive bounds, exact outside-all-zones denial reasons, same-arena consent enforcement, and description helpers. |
| `tests/semantic-input.test.mjs` | Tests | Node tests for `semantic-input.js`: binding-map schema and conflict rejection, cross-source reuse, deadzone axis/stick math, snapshot validation, keyboard/touch/gamepad/XR resolution, movement normalization, and input immutability. |
| `tests/storefront-hours.test.mjs` | Tests | Node tests for `storefront-hours.js`: weekly/exception schema validation, time-zone determinism, open/closing-soon/closed transitions, half-open boundaries, holiday overrides, and next-opening search. |
| `tests/prop-inspector.test.mjs` | Tests | Node tests for `prop-inspector.js`: prop/shelf schema and cross-reference rejection, rotation clamping/snapping, inspection range boundaries, return anchors, accessibility text, and immutability. |
| `tests/street-backdrop.test.mjs` | Tests | Node tests for `street-backdrop.js`: preset schema validation and rejection, determinism, placement outside movement bounds and inside the floor, fog-distance bounds, grounding/collider-free elements, night-glow-safe colors, and distinct Atlantic/Greenpoint silhouettes against the real world JSON. |
| `tests/field-journal.test.mjs` | Tests | Node tests for `field-journal.js`: document validation/rejection, idempotent recording and encounter counting, real world identifiers, immutability, per-kind limits, malformed/partial/future parse recovery, serialize/export round-trips, reset, and safe Storage adapter success/failure paths. |
| `tests/alley-dressing.test.mjs` | Tests | Node tests for `alley-dressing.js`: 2m gap detection per side, determinism, in-gap containment, sidewalk and 7.1m prop clearance, doorway clearance and drops, malformed input rejection, and collider-free element shape. |
| `tests/sparring-ring.test.mjs` | Tests | Node tests for `sparring-ring.js`: prompt-only ring entry, consent gating through zone-rules, refused consent outside the ring, round advancement/completion, Safe Zone auto-cancel, decline latch, forfeit/respawn consumption, respawn safety, delta capping, determinism/immutability, and schema/context rejection. |
| `tests/night-lighting.test.mjs` | Tests | Node tests for `night-lighting.js`: clamped night amount, monotonic light curve, sidewalk/asphalt clearances, lamp pool/halo layout, car light rotation against an independent shader copy, daylight suppression, determinism/immutability, and invalid-input rejection. |
| `tests/storefront-catalog.test.mjs` | Tests | Node tests for `storefront-catalog.js`: catalog schema validation/rejection, detached copies, open/closing-soon/closed cards from real Brooklyn schedules, unposted and uncatalogued fallbacks, next-change formatting, read-only/no-commerce guarantees, and invalid input handling. |
| `tests/zone-visuals.test.mjs` | Tests | Node tests for `zone-visuals.js`: road/sidewalk paint heights and upward winding, Z=-36 boundary stripes and arena outline, signpost head height and patrol-lane clearance, portal pad approach sides and chevron geometry, determinism/immutability, and invalid zone/portal/street rejection. |
| `tests/npc-greetings.test.mjs` | Tests | Node tests for `npc-greetings.js`: shared-clock periods (hour and phase), deterministic per-NPC lines, walking/resting/resident and storefront-status variation, bounded PII-free text, 2.4m boundary selection, candidate validation, and real Brooklyn data. |
| `tests/arcade-session.test.mjs` | Tests | Node tests for `arcade-session.js`: in-world registry, idle session validity, token spend/refusal, fixed-tick stepping and caps, direction queueing, pause/resume, deterministic game-over with score/reward/leaderboard, restart/exit, rejection paths, and diner cabinet placement clear of the doorway. |
| `tests/media-preferences.test.mjs` | Tests | Node tests for `media-preferences.js`: preference schema/defaults/reset, forgiving normalization and parse/serialize, partial updates, speech consent, and rights-gated adaptation disclosure with rationales, protected items, and summary/detailed formatting. |
| `tests/world-registry.test.mjs` | Tests | Node tests for `world-registry.js`: registry/manifest schema rejection, realmType gating, world id/path/alias resolution against the real Brooklyn manifests, and typed portal target validation including cross-realm declarations. |
| `tests/mobile-controls.test.mjs` | Tests | Discrete `node:test` tests for `mobile-controls.js`: left move & right look joystick deadzone/radius vectors, continuous look rates, pitch clamping, twin-stick pointer isolation, release/cancel reset, invalid input, and immutability. |
| `tests/car-controller.test.mjs` | Tests | Discrete `node:test` tests for `car-controller.js`: acceleration/braking, brake-before-reverse, speed caps, drag, steering sign in forward/reverse, delta capping, and immutability. |
| `tests/procedural-textures.test.mjs` | Tests | Node tests for `procedural-textures.js`: recipe determinism, power-of-two dimensions, manifest coverage, cache identity and disposal, and invalid-recipe rejection. |
| `tests/ui-menu.test.mjs` | Tests | Node tests for `ui-menu.js`: item schema rejection, immutable registry operations, group ordering, visibility predicates (including throwing `when`), and bounded snapshots. |
| `tests/world-placement.test.mjs` | Tests | Node tests for renderer placement invariants against both Brooklyn world files: sidewalk/prop/vehicle/doorway clearances, patrol steering, storefront alignment, smoker tip alignment, NPC grounding, alley dressing, zone paint/signposts, street micro-details, and projected label clamping. |
| `tests/door-transitions.test.mjs` | Tests | Discrete `node:test` tests for `door-transitions.js`: outward exterior/interior exit positions & yaw, obstacle fallback, transition cooldown window, and exit-latch clearance. |
| `tests/arcade-cabinets.test.mjs` | Tests | Node tests for `arcade-cabinets.js`: registry schema and lookup, score-store validation/recovery, leaderboard ranking, trimming and tie-breaks, token events, and bounded history. |
| `tests/arcade-snake.test.mjs` | Tests | Node tests for `arcade-snake.js`: seeded determinism, state invariants, movement and growth, scoring, wall/self/tail collision, pause/exit/restart, full-board win, and serialization. |
| `tests/map-provider.test.mjs` | Tests | Node tests for `map-provider.js`: geo anchors, local meter conversion, XYZ tile math, provider validation, offline fallback, and detached adapters. |
| `tests/spatial-descriptions.test.mjs` | Tests | Node tests for `spatial-descriptions.js`: bilingual storefront/avatar text, RTL/LTR metadata, bidi isolation, Hebrew trait/accessory labels, and input validation. |
| `tests/account-store.test.mjs` | Tests | Node tests for `account-store.js`: Iris-linked profiles, avatar/locale validation, profile limits, session expiry, store recovery, and immutability. |
| `tests/hub-core.test.mjs`, `hub-games-maps.test.mjs`, `hub-media.test.mjs`, `hub-pillars-integration.test.mjs`, `hub-shops.test.mjs`, `hub-ui-static.test.mjs` | Tests | Launcher Hub registry, routing, strict English-only enforcement (zero Hebrew, no language toggle), standalone `Grid Viper` + `Neon Alley` index checks, empty shops/maps/media invariants, and acyclic imports across `hub/`, `hub-ui/`, and `spatial-audio/`. |
| `tests/arcade-maze.test.mjs`, `tests/arcade-maze-session.test.mjs` | Tests | Deterministic `Neon Alley` simulation, fixed-timestep session, leaderboard cap/tie-break, and originality/hygiene static checks. |
| `tests/arcade-{rally,bastion,blocks}*.test.mjs`, `tests/arcade-games-pack-hygiene.test.mjs` | Tests | Deterministic simulation, session, leaderboard, dt-spike stress, and strict English-only/no-WebGL/no-`innerHTML` hygiene tests for `Court Rally`, `Signal Bastion`, and `Harbor Tiles`. |
| `tests/validate-game.test.mjs` | Tests | CLI validator tests for clean mock games, forbidden patterns, missing refs/`lang`, trademark warnings, and all 3 new standalone games. |
| `tests/pillar-spatial-audio.test.mjs` | Tests | `spatial-audio` pillar attenuation, panning, Doppler clamp, vacuum/underwater handling, voice budget, and lifecycle adapter. |
| `tests/physics-*.test.mjs` (12 files) | Tests | Frozen 2D/3D physics kernel lab tests and opt-in `physics-adapter.js` bridge tests. |
| `tests/expansions-*.test.mjs` (17 files) | Tests | Camera, vehicle, ocean/space biome, mesh, shader-source, audio-cue, discovery, stress, and master-integration tests. |
| `tests/split-app.test.mjs`, `tests/split-renderer.test.mjs` | Tests | Controller/renderer split contracts, acyclic import checks, and ocean/space travel-menu gating tests. |
| `public/src/core/`, `public/src/pillars/` | Architecture | Shared-primitive core (`physics-adapter.js`) and self-contained pillars (`education`, `home-editor`, `moderation`, `spatial-audio`). The `events` pillar was removed/excluded per owner directive; `public/src/pillars/education/` remains untouched. The Launcher Hub and all 5 standalone games (`Grid Viper`, `Neon Alley`, `Court Rally`, `Signal Bastion`, `Harbor Tiles`) are strictly English-only (`lang="en"`, `dir="ltr"`, no language toggle). |
| `docs/HUB_AND_PILLARS_DESIGN.md` | Docs | English-only Launcher Hub, standalone `Grid Viper` & `Neon Alley`, and kept/removed pillars design notes. |
| `AGENTS.md` / `ARCHITECTURE.md` / `.agent/rules/project-rules.md` | Docs / Rules | Persistent agent architecture rules, repo map, and session continuity instructions. |
| `README.md` / `STATUS.json` | Docs / State | Vision, onboarding, living roadmap (phases 1–660), and authoritative JSON status/history. |

---

## 5. Archived `STATUS.json` History

### Completed Entries (125)

1. הקמת לקוח WebGL ללא תלות חיצונית והגשה מקומית לצד שרת MCP
2. מיתוג הפרויקט מחדש כמול-יון — מולטי יוניברס
3. טעינת סביבת ברוקלין בדיונית מאוקטובר 1984 מתצורת JSON
4. יצירת חזיתות חנויות ובתי שורה, חלונות, מדרגות, מדרכות, מעברי חציה, רכבים וריהוט רחוב
5. הרחבת הרחוב ל-14 דמויות בוגרות, לצד עשן סיגריה מונפש ועדין
6. הוספת שדה של 1,100 כוכבים תלת-ממדיים עם הבהוב עדין
7. הוספת גאומטריית כדור/גליל חלקה לתאורת רחוב, ברזי כיבוי, גלגלים ופנסי רכב
8. הוספת תאורה כיוונית, הצללת נורמלים וערפל מרחק לשיפור עומק הסצנה
9. הוספת דוכן עיתונים ועיתון בדיוני בן התקופה עם כתבות מקומיות וחלונית קריאה
10. הוספת תוויות שילוט, גבולות תנועה והתנגשות בבניינים וברכבים
11. שיפור תווי הפנים, שיער, ידיים, תיקי כתף וסיגריות לדמויות הרחוב
12. הוספת שני בתי אבן חומים עם כניסה ויציאה בצעידה דרך הדלת וחדרי מטבח, אוכל וסלון מחוברים
13. הוספת פנים לדיינר Marina עם דוכני ישיבה, דלפק, שרפרפים, תיבת נגינה ולוח תפריט; הכניסה והיציאה מתבצעות בהליכה
14. הוספת פנים ל-Empire Barber Shop עם שתי עמדות מראה, כיסאות ספר וספסל המתנה; המעבר המרכזי נשאר פנוי
15. הוספת פנים לחנות Needle & Groove עם ארגזי תקליטים, עטיפות צבעוניות ופינת האזנה; הכניסה והיציאה מתבצעות בהליכה
16. הוספת פנים למכבסה Bright Day עם שלוש מכונות כביסה ואזור קיפול; הכניסה והיציאה מתבצעות בהליכה
17. הוספת פנים ל-Corner Pharmacy עם מדפי מוצרים, קופה ודלפק שירות; המעבר לכניסה נשאר פתוח
18. הוספת פנים ל-Rosa's Family Grocer עם ארגזי תוצרת, מדפים וקופה; הכניסה והיציאה מתבצעות בהליכה
19. הוספת כלב שכונתי בשם Benny עם גוף נושם וזנב מתנדנד בעדינות
20. צמצום עומס שלטי החנויות באמצעות הצגת תוויות קרובות בלבד ומניעת חפיפה במרחב המסך
21. הוספת תנועת נשימה והסטת ראש עדינה לדמויות הרחוב, לצד נדנוד כתרים ברוח לעצים
22. הסתרת שלטי הרחוב ורמז העיתון בזמן שהשחקן נמצא בתוך מבנה
23. הוספת התנגשויות לדוכן העיתונים ולריהוט רחוב מרכזי
24. הוספת מחזור יום, דמדומים ולילה עם שינויי שמיים, תאורה וערפל
25. הצגת כוכבים בלילה בלבד והדגשת חלונות ופנסי רחוב בלילה
26. הוספת עצי רחוב בעלי צמרות אורגניות ותמונות משפחתיות לעיצוב הפנים
27. הוספת טקסטורת לבנים פרוצדורלית עם UV לחזיתות הבניינים, כולל וריאציות עדינות בין לבנים
28. הוספת סימוני BROWNSTONE · WALK IN והכוונה הקשרית לאיתור דלתות הכניסה
29. הוספת שכונת Greenpoint משנית עם שערים פיזיים ומעבר נתונים דו-כיווני ל-Atlantic Avenue
30. פינוי מאגרי WebGL ומניעת שימוש במאפייני קודקוד שנותרו מחוקים בעת מעבר עולם
31. שמירת שרת MCP והגשת הקבצים הסטטיים באותו שרת
32. אתחול מאגר Git מקומי והוספת כללי התעלמות בסיסיים
33. הוספת תושב מדרכה מטייל (patrol NPC) עם הליכה הלוך-חזור לאורך קטע מדרכה, מחזור רגליים מונפש בשיידר, עצירות בקצוות והימנעות מחסימת פתחי כניסה לבתים
34. פיצול סימולציית הדב"שים המטיילים למודול נפרד (public/src/patrol.js) נטול תלות ב-DOM/WebGL
35. איחוד בניית דמויות סטטיות ומטיילות ב-addPersonMesh, העברת תנועת הסיור והפנייה ליוניפורמים בשיידר (u_entityOffset, u_entityYaw, u_walkAmount) עם נדנוד נגדי של רגליים וידיים ועצירת אנימציית ההליכה בעצירה
36. הוספת 3 דב"שים מטיילים נוספים ב-mulyon.json (בשני צדי הרחוב מול כל החנויות) ודב"ש מטייל ב-greenpoint-1984.json
37. שיפור הימנעות מדלתות, ריהוט רחוב, כלב, תושבים סטטיים, רכבים והשחקן באמצעות ניווט צידי מדויק על המדרכה
38. הוספת ספסלי רחוב נתוני-JSON עם מושבים/נקודות מנוחה ייחודיות, רינדור תלת-ממדי והתנגשויות לשחקן ולסיורים
39. הוספת חלונות לו"ז יום/לילה לדב"שים המטיילים: סיור בשעות הפעילות, הפסקת צהריים בהליכה לספסל שהוקצה, ישיבה/מנוחה בפתח והמשך מסלול
40. מניעת חפיפת כותרת עולם ארוכה עם תג DAY/NIGHT בבר העליון באמצעות max-width ו-ellipsis
41. הוספת עמודת Vision ומפת דרכים מפורטת (שלבים 481–540) לסוכנים אישיים ודמויות ליווי בסגנון Mul-Yon עם סכמות JSON, מתאמי LLM מקומיים/חיצוניים, זיכרון והרשאות
42. יצירת סכמת JSON לגיבוש פרסונות (schemaVersion 1) וקטלוג התחלתי מקורי עם 3 דמויות ליווי (Miri, Toby, Odette) תחת public/companions/personas.json
43. מימוש מודול companion.js נטול DOM/WebGL עם ולידציה קפדנית של פרסונות (שדות לא מוכרים, כלים אסורים, כפילויות, מקור קול סינתטי-מקורי), חוזה מתאם נטול תלות ספק ומתאם אופליין דטרמיניסטי
44. הוספת בדיקות Node ממוקדות (tests/companion.test.mjs) המאמתות קטלוג תקין, תשובות אופליין דטרמיניסטיות ודחיית פרסונות/מתאמים פסולים
45. הוספת כפתור COMPANION ופאנל נגיש (role=dialog, aria-expanded, role=log, focus management) עם בחירת פרסונות, תצוגה מקדימה, תכונות, תפקידים, ברכה והצעות שיחה
46. מימוש שיחה עם המתאם האופליין בפאנל: שליחה בטקסט או Enter, הצעות תגובה, שמירת היסטוריה לכל פרסונה, תצוגת זיכרון וספירה וכפתור Reset memory
47. שמירת בחירת הפרסונה והזיכרון ב-localStorage תחת מפתח מתוגמל גרסה mulyon.companion.store.v1 עם שחזור אחרי רענון, התאוששות מ-JSON פגום והמשך פעולה גם אם האחסון אינו זמין
48. קיצורי מקלדת C לפתיחה/סגירה של הפאנל ו-Escape לסגירה, חסימת קלט תנועה וקיצורים בזמן הקלדה בשדה השיחה, ושמירת מצב המשחק בעת פתיחת הפאנל
49. פריסה רספונסיבית לפאנל בדסקטופ ובמובייל ושמירה על מיקוד נגיש לאחר בחירת פרסונה, איפוס זיכרון ותשובת דמות
50. הוספת עריכת רשומת זיכרון בתוך הרשימה (שמירה ב-Enter או Save, ביטול, דחיית טקסט ריק, שמירת id/role/createdAt ועדכון התמליל) ומחיקת רשומה בודדת עם אישור/ביטול בתוך השורה
51. הוספת ייצוא זיכרון כקובץ JSON מתוגמל גרסה והורדה בדפדפן, וייבוא קובץ עם ולידציה קפדנית, תצוגה מקדימה של מספרים/רשומות, בחירת מצב merge/replace, ביטול ואישור מפורש לפני שינוי הזיכרון
52. הרחבת tests/companion.test.mjs לבדיקות עריכת/מחיקת רשומות, ייצוא/ייבוא, תצוגה מקדימה, מיזוג אידמפוטנטי, החלפה, שמירת גבול 40 רשומות ודחיית קלט פסול
53. בדיקת Chrome headless אישרה עריכה/ביטול/שמירה, מחיקה עם אישור/ביטול, הורדת קובץ ייצוא אמיתי, דחיית JSON פגום/פרסונה שגויה/שדה לא מוכר, תצוגת merge/replace, ייבוא בפועל, מיזוג חוזר ללא כפילות, החלפה, ניקוי מצב בעת החלפת פרסונה ופריסת תצוגה מקדימה במובייל ללא גלישה אופקית
54. הוספת חלון תמליל עם "Show earlier": ברירת מחדל 10 רשומות אחרונות, דף של 10, מונה Showing X of Y, שמירת גלילה לתחתית או לראש הדף, הסתרת הכפתור כשהכול גלוי והחזרת מיקוד לשדה הקלט, ואיפוס החלון בבחירת פרסונה, שליחה, איפוס, ייבוא וסנכרון חיצוני
55. הוספת סנכרון בין טאבים דרך storage event: טעינת מאגר מעודכן מטאב אחר, החלפת פרסונה וזיכרון, ניקוי אירוע key=null, ניקוי מצבי עריכה/ייבוא זמניים, ועדכון סטטוס; אירוע שמגיע בזמן בקשת תשובה נשמר ומאוחד עם הודעת המשתמש והתשובה
56. הוספת זיהוי מכסת אחסון (QuotaExceededError, NS_ERROR_DOM_QUOTA_REACHED, קודים 22/1014) והתראת פאנל מתמשכת (role=alert) עבור כשל קריאה/כתיבה; הודעות הסטטוס אינן טוענות שנשמר כאשר הכתיבה נכשלה, השינויים נשמרים בזיכרון ומשתרעים לאחסון בהצלחה הבאה
57. הרחבת tests/companion.test.mjs לבדיקות מיגרציה/קורופציה חלקית/גרסאות עתידיות/מזהים כפולים/חסרים/חיתוך טקסט/גבול 40 ולתחום חלון התמליל (ברירת מחדל, דפדוף, גבולות, קלט לא תקין)
58. בדיקת Chrome headless (1280x900 ו-390x844) אישרה סנכרון StorageEvent (כולל ניקוי וטאב סגור), חלון תמליל עם 25 רשומות ודפדוף, איפוס חלון בשליחה/החלפת פרסונה, התראת מכסה ושחזור בשמירה הבאה, התראת אי-זמינות ושחזור, וכשל קריאה בטעינה עם עליית WORLD ONLINE; לא נצפו חריגות runtime מלבד 404 קיים ל-favicon.ico ואזהרות pointer lock/אחסון מדומות
59. יצירת מודול נטול DOM/אחסון public/src/companion-context.js (adaptCompanionContext, normalizeClockHour, getClockPeriod, getLightPhase, formatClockLabel) הממיר תמונת מצב פשוטה של עולם/מיקום/פנים/שער/שעה להקשר מנורמל: place, interior, nearby (storefront/brownstone/gateway/interior), landmarks ממוינים לפי מרחק, gateway ו-time
60. הוספת שדות אופציונליים declarative לפרסונות ב-public/companions/personas.json: orientation (storefront/interior/returnExit/gateway עם טוקנים מאושרים) ו-timeSmallTalk לארבע תקופות יום; שלוש הפרסונות קיבלו ניסוחים ייחודיים וולידציה קפדנית דוחה שדות לא מוכרים, טוקנים לא חוקיים/חסרים ותקופות חסרות או ארוכות מדי, תוך שמירה על תאימות לאחור לפרסונות ותיקות
61. הרחבת המתאם האופליין לתשובות מודעות הקשר: שאלות שעה מציגות את השעה והתקופה מלוח השעה המשותף עם שורת timeSmallTalk של הפרסונה, שאלות מקום/יציאה/התמצאות משתמשות בתבניות Orientation, שאלות על חנות/דיינר/ספר/בית מרקחת מזהות בניין לפי שם/סוג ומציגות צד רחוב ומרחק, ושאלות 'מה יש כאן' מציגות ציון דרך קרוב או תיאור כניסה
62. חיבור app.js להקשר העולם: שמירת world.clockPhase בכל פריים وتسليم snapshot נטול DOM (world.data, מבנים, בתים, שערים, activeHome, mode, camera position, clockHour/phase/daylight) ל-adaptCompanionContext בעת שליחת הודעה, ללא תלות של מודול הליווי ב-UI הספציפי של העולם
63. הרחבת tests/companion.test.mjs לכיסוי ולידציית orientation/timeSmallTalk, פונקציות השעון ותקופות היום, איפוס/ניקוי snapshot, מיקום ליד חנויות/בתי שורה/שערים/פנים בשני קבצי העולם, זיהוי ציון דרך מפורש, תשובות זמן/מקום/יציאה/חזרה לכל הפרסונות, תאימות הקשר legacy ופרסונה ותיקה ללא שדות אופציונליים
64. בדיקת Chrome headless חדשה (1280x900 ו-390x844) אישרה תשובות שעה עם שעון מתקדם, זיהוי Marina Diner ו-Empire Barber Shop לפי מיקום אמיתי, כניסה בהליכה דרך הדלת של Rosa's Family Grocer, תשובות 'איפה אני'/'איך יוצאים' בפנים ובחוץ, יציאה בהליכה בחזרה לרחוב, ושמירה על פריסת מובייל; בדיקת הרגרסיה הקודמת של הזיכרון והאחסון עברה במלואה
65. יצירת מודול טהור נטול DOM/אחסון public/src/companion-accessibility.js עם העדפות נגישות מגורסאות (reducedMotion, textSize, captionSpeed), נרמול/פענוח/סריאליזציה/עדכון חלקי, איפוס גרסאות לא מוכרות או ערכים פסולים לברירות מחדל, ופונקציות תזמון ו-reveal לכתוביות תשובה (getCompanionCaptionReveal, getCompanionCaptionDurationMs, describeCompanionAccessibility)
66. הוספת בקרות נגישות לפאנל ב-public/index.html וב-public/styles.css: Reduced motion, Text size (compact/standard/large) ו-Caption speed (instant/fast/normal/slow), יחד עם אזור חי נסתר #companion-announcer מחוץ לפאנל, סגנונות focus-visible לבקרות החדשות, קנה מידה לכל טקסט הליווי דרך --companion-text-scale וכיבוי מעברים/אנימציות דרך data-reduced-motion על .world-shell
67. חיבור app.js להעדפות הנגישות: טעינה ושמירה תחת מפתח mulyon.companion.accessibility.v1 עם טיפול בכשלי אחסון והודעה מציאותית, סנכרון אירועי storage בין טאבים (כולל איפוס במחיקה), שמירה על העדפות לאחר רענון והחזרת מיקוד/הכרזות קורא מסך בפתיחה, סגירה, בחירת פרסונה, שינוי הגדרה ועדכון מטאב אחר
68. שיפור ניווט המקלדת והמיקוד: roving tabindex בקבוצת הפרסונות עם חצים/Home/End, בחירה ב-Enter/רווח תוך שמירת מיקוד ו-aria-pressed, העברת מיקוד לכפתור אישור Import Preview עם פתיחת תצוגה מקדימה, והחזרת מיקוד לפותח הפאנל בסגירה
69. מנגנון חשיפת תשובות איטית לפי Caption speed: תשובת הדמות נחשפת חזותית בהדרגה בזמן שהטקסט המלא זמין מיד לאלמנט נסתר לקוראי מסך, מושהה/מבוטל במצב Reduced motion או במהירות Instant, ומנוקה בבחירת פרסונה/שליחה חדשה/סנכרון/איפוס
70. הרחבת tests/companion.test.mjs לכיסוי העדפות הנגישות: ברירות מחדל, גרסאות עתידיות/חסרות/פגומות, סריאליזציה ועדכונים ללא מוטציה, קצבי כתוביות, reveal חלקי/מלא/שלילי/לא חוקי ותיאורי סטטוס
71. בדיקת Chrome headless חדשה (1280x900 ו-390x844) אישרה החזרת מיקוד לפותח, הכרזות live region בפתיחה/סגירה/בחירה/הגדרות/סנכרון, ניווט חצים/Home/End/Enter, שינוי גודל טקסט והשפעתו על fontSize, כיבוי transition-duration ב-Reduced motion, חשיפת Caption speed איטית עם טקסט מלא לקוראי מסך, ביטול reveal במצב Reduced motion, שמירה ושחזור אחרי רענון ואיפוס storage, ותאימות פריסה במובייל; בדיקות הדפדפן הקודמות (הקשר עולם וזיכרון/אחסון) עברו במלואן
72. הוספת עמודת ליבה חדשה ל-README.md — Cultural & Humor-Adaptive Media Localization (דיבוב אזורי והתאמת תרבות/הומור דינמית): התאמת התייחסויות תרבותיות וחגים (למשל Christmas ל-Hanukkah בעברית/ישראל) תוך שמירה על סיפור היוצר, מודל זכויות/אישור מפורש של יוצרים ואולפנים, hooks למיקרו-תשלום/שיתוף הכנסות עם ולידציה בצד השרת, ומסלולי cue-point JSON נפרדים מהלקוח; נוספו שלבים 621–640 למפת הדרכים וכללי בטיחות מתאימים
73. מימוש שלבים 551–552 — זרימת הצעות מלוות עם הרשאה ואישור: מודול טהור public/src/companion-proposals.js מגדיר חוזי הצעה דקלרטיביים למלאי/רכישה/לוח זמנים (proposal:inventory, proposal:purchase, proposal:schedule), בדיקת הרשאה מול confirmationRequired/defaultTools, ledger תרגול מקומי נפרד מ-mulyon.companion.ledger.v1 עם ברירות מחדל בטוחות, תצוגה מקדימה עם השפעות מדויקות וסטטוס, ואישור מפורש {confirmed:true, proposalId, kind} עם ולידטור שמחשב מחדש ומאמת invariants; אישור/ביטול/דחייה/פג תוקף מוסיפים רשומת ביקורת role=note לזיכרון הדמות, והפאנל כולל טופס בנייה, כרטיס תצוגה מקדימה, אישור/ביטול, שמירה וסנכרון storage, איפוס במעבר דמות ובניקוי storage, ושמירת מיקוד והכרזות
74. בדיקות הצעות: הורחבו בדיקות Node ב-tests/companion.test.mjs (הרשאות, ולידציית בקשה/ledger/הצעה, תצוגה מקדימה, חסימת insufficient-tokens/conflict/expired/replay, confirmation mismatch/validation-required, ולידטור זורק/מחזיר ledger לא תקין/מנפיק טוקנים/משנה קלטים, מגבלות מחסנית ומלאי, עדכון slot ושמירת אובייקטי מקור) ונוסף בדיקת Chrome headless חדשה המכסה תצוגה מקדימה, אי-שינוי לפני אישור, אישור, ביטול, שמירה אחרי רענון, סנכרון בין טאבים, החלפת דמות ופריסה במובייל 390x844; בדיקות הדפדפן הקודמות לנגישות, זיכרון/אחסון והקשר עולם עברו מחדש
75. מימוש שלבים 621–622 — סכימות בסיס לעמודת Cultural & Humor-Adaptive Media Localization: נוצר מודול טהור public/src/media-rights.js להצהרות זכויות (גרסה 1, ייחוס יוצר/בעל זכויות, רישיון, סטטוס הסכמה, locales וסוגי התאמה מותרים, opt-in עם מאשר וחתימת זמן, מצב ביטול וסיבת ביטול, בדיקת עקביות, גודל מוגבל, parse/serialize בטוחים, הערכת ברירת מחדל deny עם קודי סיבה ותיאור קריא) ומודול טהור public/src/media-tracks.js למסלולי cue-point (גרסה 1, זהות מדיה/מסלול/מניפסט זכויות, locale ושפה, סוג original/regional עם מקור תקין, עד 500 cues מסודרים ולא חופפים בטווח 6 שעות, אורך cue עד 2 דקות, טקסטי כתובית/דיבוב מוגבלים, תגיות תרבותיות namespaced ייחודיות, גבול 512KB, parse/serialize בטוחים, משך ותיאור)
76. בדיקות חדשות tests/media-localization.test.mjs מכסות ולידציה של מניפסטי זכויות (כולל approved/pending/denied/revoked, אי-עקביות opt-in/consent/revocation, locales כפולים ללא תלות באותיות, שדות לא מוכרים, גודל, immutability) והערכת ברירת מחדל deny לפי locale וסוג התאמה, וכן ולידציה של מסלולי cue-point (טווחי זמן, סדר/חפיפה, מגבלות כמות/משך/טקסט/תגיות/בייטים, כללי original/regional, parse/serialize, אי-שינוי קלט); הבדיקה עוברת במלואה
77. מימוש שלב 623 — מטא-דאטה של מדיניות התאמה לכל cue: נוצר מודול טהור public/src/media-adaptation-policy.js עם סוגי הפניות מותאמות (holiday, food, sports, local-institution, slang, humor), אובייקט policy עם adaptableReferences (referenceId, kind, rationale חובה 8–240 תווים), protectedStoryFacts ו-protectedNames נפרדים, איסור חפיפה/כפילות, בדיקת התאמת referenceId לתגיות ה-cue, מגבלות כמות וגודל (8KB), הערכת ברירת מחדל deny לשינוי reference (evaluateMediaReferenceAdaptation), ושליפת reference ותיאור; סכימת media-tracks שולבה עם adaptationPolicy אופציונלי לכל cue תוך שמירה על תאימות לאחור
78. מימוש שלב 624 — מסלולי הדגמה מקוריים תחת public/media: מניפסט זכויות creator-opt-in approved עם locales en-US/he-IL/es-MX וסוגי subtitle/dubbing/cultural-reference, ומסלול מקורי en-US (3 cues, 10.5 שניות) עם מסלול אזורי he-IL שמתאים Christmas לחנוכה ומסלול אזורי es-MX שמתאים Christmas ל-Las Posadas ואת diner/baseball ל-fonda/fútbol; כל המסלולים שומרים על אותם cueIds/timings, כתובית ודיבוב מסונכרנים, עובדות ושמות מוגנים זהים, ושינויים רק לפי policy מאושרת; בדיקות fixture מאמתות סכימות, זכויות, fallback של deny, סנכרון ותוכן מקורי
79. מימוש שלבים 625–626 — רזולוציית locale וחזרה למקור עם חשיפה + נגן cue-timeline דטרמיניסטי: מודול טהור public/src/media-locale.js (resolveMediaTrack, validateRegionalTrackAdaptation, normalizeMediaLocale, describeMediaResolution) עם אימות מניפסט/mediaId/התאמות תרבותיות, ברירת מחדל deny, ו-fallback למסלול המקורי עם 'Not adapted for your region'; ומודול טהור public/src/media-timeline.js (createMediaTimeline, play/pause/seek/advance/rate/switchMediaTimelineTrack) להחלפת וריאנטים בגבולות cue ללא תלות ב-WebGL
80. פיצול public/src/app.js למודולים world-renderer.js (שיידרים, טקסטורות, בניית גאומטריה, מאגרי WebGL, תאורה ותוויות) ו-companion-ui.js (ממשק הדמות, זיכרון, ייבוא/ייצוא, נגישות והצעות), תוך שמירה על app.js כמתאם רזה ללא תלויות מעגליות
81. מימוש שלב 627 — מודול טהור public/src/media-captions.js לכתוביות וכיתוב בטוח RTL/BiDi:זיהוי RTL לפי locale/טקסט, מגבלות מהירות קריאה (MAX_READING_CHARS_PER_SECOND), תוויות דובר, חלוקת קטעים לפי maxChars, ייצוא תמליל (buildCaptionTranscript), ו-fallback לטקסט מקורי כשקווה regional חסר או גוף כתוב RTL לא זמין; בדיקות Node ממוקדות ב-tests/media-localization.test.mjs
82. מימוש שלב 628 — מודול טהור public/src/media-speech.js להשלמת דיבוג מקומי (speech preview): consent מפורש בלבד (default deny), voice metadata לכל cue מאושרים (validated against the known-voice allowlist, no voice cloning), ו-fallback ניראי לטקסט הסורמי (subtitle) כש consent חסר או קול לא ידוע; בדיקות Node ממוקדות ב-tests/media-localization.test.mjs
83. מימוש שלב 629 — fixture theater מקורי עם קליטה קצרה rights-cleared (2 cues, 6 שניות) עם מסלול מקורי en-US ואזורי he-IL (התאריך הביתיים/הדלת על הבמה, כיסה בשורה הראשונה ואורות הבית) תוצרו שלוש קבצות חדשות: public/media/rights/theater-corner-rights.json, public/media/tracks/theater-original-en-us.json, public/media/tracks/theater-regional-he-il.json; כל המסלולים שומרים על אותו cueIds/timings וטקסטים מקוריים או תורגם עבור he-IL; בדיקות Node ממוקדות ב-tests/media-localization.test.mjs
84. מימוש שלב 630 מתוך ה-Rolling 10-Phase Backlog — אורקסטרטור טהור לסשן מדיה (public/src/media-session.js): יצירת סשן מתוך manifest ומסלולים עם רזולוציית locale, נגן cue-timeline, כתוביות RTL/BiDi ותצוגת דיבור אופציונלית (consent); פקדים טהורים play/pause/seek/advance/rate/consent/החלפת מסלול והחלפת locale השומרים על מיקום ההפעלה; תצוגת presentation לכל cue ותיאור סשן; בדיקות Node ממוקדות ב-tests/media-localization.test.mjs המחווטות את ה-theater fixture משלב 629 (en-US/he-IL, fallback לאזור לא נתמך, מסלול לא זמין, RTL וללא גופן RTL)
85. מימוש שלב 631 מתוך ה-Rolling 10-Phase Backlog (Track A) — מאמת IrisHash מדומה ל-One-Human-One-Account ורג'יסטרי מונע כפילויות (public/src/iris-verifier.js): נרמול ואימות hash נגזר באורך 64 תווי hex בלבד, דחייה מפורשת של שדות ביומטריים גולמיים (ללא תמונות/תבניות), רג'יסטרי מגורסז וחסום (10,000 חשבונות) עם מזהים ייחודיים ו-hash ייחודי לכל חשבון, רשומת חשבון עם status active/suspended/closed ו-createdAtMs, אימות מדומה שמחזיר verified/unregistered/account-suspended/account-closed, פרסור סלחני שמשחזר רשומות תקינות ומדלג על פגומות/כפולות, סריאליזציה קפדנית ותיאורים; בדיקות מקיפות ב-tests/iris-verifier.test.mjs
86. מימוש שלב 632 מתוך ה-Rolling 10-Phase Backlog (Track A) — סכמת אווטאר אקספרסיבי בלתי מוגבל ומאמת (public/src/avatar-builder.js): קטלוגים דקלרטיביים של תכונות (horns, tail, fangs, ears, wings, claws, scales, antlers, fins, whiskers) ואביזרים, ארבעה פריסטים כולל ריאליסטיים ופנטסטי, שדות גוף/פנים/שיער/צבע מוגבלים, אימות קפדני של שדות לא מוכרים ו-enums, הרכבה חופשית של כל מבנה גוף עם כל תכונה ואביזר ללא מגבלות זהות, parse/serialize מנותקים ותיאור; בדיקות מקיפות ב-tests/avatar-builder.test.mjs
87. מימוש שלב 633 מתוך ה-Rolling 10-Phase Backlog (Track A) — קטלוג חנויות פיזיטליות וגשר הצעת הזמנה למשלוח פיזי (public/src/storefront.js המחובר ל-companion-proposals.js): סכמת חנויות/מוצרים עם merchantId, worldRef בטוח, מחיר טוקנים, מלאי, משקל וסוג משלוח, אימות כתובת מסירה, בדיקות מלאי ותקרות טוקנים, יצירת הצעת purchase אינרטית דרך createCompanionProposalForPersona, תצוגה מקדימה ואישור מפורש דרך ה-ledger הקנוני; בדיקות מקיפות ב-tests/storefront.test.mjs
88. מימוש שלב 634 מתוך ה-Rolling 10-Phase Backlog (Track A) — חוזה ספק מפות תלת-ממדיות אמיתי וניתן להחלפה (public/src/map-provider.js): אימות תיאור ספק ויכולות (פורמטי גיאומטריה/טקסטורה, פוטוריאליסטי, תבליט, טווח zoom), כללי כתובת אריחים בטוחים ל-subpath ללא מפתחות/סודות, ברירת מחדל פרוצדורלית אופליין שתמיד זמינה, המרת עוגן גיאוגרפי למיטרים במישור הטנגנטי ובחזרה, ומיפוי אריחי XYZ slippy עם גבולות, מפתחות ופרסור; בדיקות מקיפות ב-tests/map-provider.test.mjs
89. מימוש שלב 635 מתוך ה-Rolling 10-Phase Backlog (Track A) — תיאורי קורא-מסך מרחביים דו-לשוניים (public/src/spatial-descriptions.js): תיאורי חנות ואווטאר באנגלית ובעברית עם כיוון LTR/RTL מפורש, בידוד BiDi של שמות מוצגים, תוויות עבריות לכל תכונה ואביזר של האווטאר עם ביטויי מיקום (קרניים על הראש, ניבים בפה), מרחק/כיוון/צד רחוב/מפלס/מצב פתיחה לחנות, בדיקות קלט חסומות, עזרי דו-לשוניות; בדיקות מקיפות ב-tests/spatial-descriptions.test.mjs
90. מימוש שלב 636 מתוך ה-Rolling 10-Phase Backlog (Track A) — מאגר פרופיל משתמש וסשן חשבון (public/src/account-store.js): פרופילים מוגבלים (עד 8) המאומתים דרך iris-verifier.js לפני יצירה/עדכון, אווטאר מאומת عبر avatar-builder.js, locale מגורסז, סשנים עם TTL של דקה עד 24 שעות ומספר סשן מונוטוני, ולידציה קפדנית של המאגר, פרסור סלחני שמשחזר פרופילים תקינים ומנקה סשן יתום, סריאליזציה, מעברים ללא מוטציה ובדיקות מקיפות ב-tests/account-store.test.mjs
91. מימוש שלב 637 מתוך ה-Rolling 10-Phase Backlog (Track A) — מחשבון מלאי סוחר ודמי משלוח לחנות (public/src/storefront-shipping.js): ולידציה קפדנית של מדיניות משלוח מגורסזת (אזורי יעד לפי מדינה, שירותים לפי סוגי אריזה, מדרגות משקל ומחיר, טווחי ימי מעבר), איגוד שורות מלאי כפולות מול קטלוג החנויות ובדיקת מלאי, מגבלות משקל וטוקנים, סף משלוח חינם, בחירת השירות הזול הזכאי עם שובר שוויון דטרמיניסטי, וחישוב חלון אספקה בימי עסקים ב-UTC; בדיקות מקיפות ב-tests/storefront-shipping.test.mjs
92. מימוש שלב 638 מתוך ה-Rolling 10-Phase Backlog (Track A) — דוגמאות פיקסטורה לחנות פיזיטלית ולפריסטים של אווטאר (public/src/sample-fixtures.js): קטלוג חנויות לדוגמה עם 3 סוחרים ו-7 מוצרים המכסים letter/parcel/freight ו-3 אווטארים מאומתים (2 ריאליסטיים ואחד אקספרסיבי עם קרניים, זנב, ניבים וכנפיים), מיוצאים כ-factories שמחזירים עותקים מנותקים ללא DOM/אחסון; בדיקות סכימה וסבב סריאליזציה/פרסור ב-tests/sample-fixtures.test.mjs
93. מימוש שלב 639 מתוך ה-Rolling 10-Phase Backlog (Track A) — נתב אינטראקציות טהור בין עולם לחנות ולתיאטרון (public/src/world-interactions.js): סכמת עוגני אינטראקציה מגורסזת (storefront/theater, worldId בטוח, targetId, תווית, מיקום x/z, רדיוס 0.5–50 מ', מצב exterior/interior/any), נירמול snapshot של עולם/מצב/מיקום, פתרון קרבה דטרמיניסטי עם סינון לפי עולם ומצב, מיון לפי מרחק ואז anchorId, הגבלת תוצאות, פעולות סמנטיות (browse-storefront/watch-theater), parse/serialize מנותקים ותיאורים; בדיקות מקיפות ב-tests/world-interactions.test.mjs. זהו השלב האחרון בתור ה-Rolling 10-Phase Backlog (630–639)
94. מימוש שלב 640 (Code 1) — העשרת הבלוק הצפוני ב-public/worlds/era/1980s/nyc/brooklyn/greenpoint.json ללא שינוי מרנדר: שני מבני חנויות/דיינר מתקופת 1984 (Mason's Five & Dime ו-Starline Lunch Counter) ב-X=±9.5, Z=17 עם סוככים ושילוט הנוצרים מהסוג והצבע הקיימים, שני פנסי רחוב, שני עצים, ספסל וברז כיבוי ב-streetFurniture, כלב שכונתי בשם Pepper, שלושה הולכי רגל מגוונים (hat/bag/smoker) עם פולט עשן תואם, ודמות סיור שנייה מתוזמנת עם ספסל מנוחה; מניין homes נשמר (1) ולכן בדיקות companion.test.mjs לא שונו, וכל 11 קבצי הבדיקה עוברים
95. מימוש שלב 641 מתוך ה-Rolling 10-Phase Backlog (Track A) — מנוע רישום ארקייד טהור וסכמת שיאים/טוקנים מקומיים (public/src/arcade-cabinets.js): רישום ארונות מגורסז עם מזהים ייחודיים, שמות מקוריים ללא סימני מסחר, סוגי משחק ופקדים קבועים, עלות טוקנים ותקרת פרס; מאגר שיאים מקומי עם ולידציה, פרסור סלחני, טבלת מובילים דטרמיניסטית לכל ארון (מיון לפי ניקוד ואז זמן השגה), דחיית רשומות כפולות, ואירועי טוקנים מוגבלים עם התאמת סיבה לסוג; בדיקות מקיפות ב-tests/arcade-cabinets.test.mjs
96. מימוש שלב 642 מתוך ה-Rolling 10-Phase Backlog (Track A) — מכונת מצב דטרמיניסטית למשחק Snake (public/src/arcade-snake.js): רשת מוגדרת עם ולידציה קפדנית של נחש רציף וייחודי, כיוון ראש/צוואר עקבי ותור כיוון שמונע היפוך; PRNG מגובר (mulberry32) שנשמר במצב המשחק ומזין מיקום אוכל דטרמיניסטי; צעד אחד שמטפל בתנועה, אכילה וגדילה, ניקוד עקבי, התנגשות בקירות ובגוף (עם מעבר חוקי לזנב מתפנה), השהיה/המשך/יציאה/התחלה מחדש, ניצחון על לוח מלא, סריאליזציה/פרסור ובדיקות מקיפות ב-tests/arcade-snake.test.mjs
97. מימוש שלב 643 מתוך ה-Rolling 10-Phase Backlog (Track A) — מעריך טהור לאזורי עולם וגבולות safe/combat (public/src/zone-rules.js): מסמך אזורים מגורסז (גרסה 1, worldId בטוח, עד 32 אזורים), גבולות מלבניים עם טווחים ומזהים ייחודיים, טקסט הסכמה ונקודת respawn מחוץ לגבולות לאזורי combat, הגבלת משתתפים, פרסור/סריאליזציה מנותקים, פתרון אזור דטרמיניסטי שבו אזור safe תמיד גובר על combat ואז האזור הקטן ביותר, ותוצאת קרב שמחייבת את שני המשתתפים באותה זירה עם אישור opt-in מפורש, אוסרת קרב באזורי safe ומדווחת סיבת דחייה מדויקת (כולל איזה משתתף מחוץ לכל האזורים); בדיקות מקיפות ב-tests/zone-rules.test.mjs
98. מימוש שלב 644 מתוך ה-Rolling 10-Phase Backlog (Track A) — ממפה טהור של פעולות קלט סמנטיות (public/src/semantic-input.js): מפת קישורים מגורסזת (גרסה 1, deadzone 0–0.9, מקורות keyboard/touch/gamepad/XR), קטלוג פעולות סמנטיות ופעולות חובה, ולידציה קפדנית של שדות לא מוכרים, קודי מקש בטוחים, מחוות מגע, כפתורי/צירי גיימפד ורכיבי XR עם עקביות thumbstick; איסור קונפליקטים והקצאה כפולה בתוך אותו מקור, נירמול snapshot של קלט נוכחי, קיצוץ deadzone רדיאלי לציר ולסטיק (עד אורך 1), פתרון דטרמיניסטי של ערך לכל פעולה (מקסימום בין המקורות) ווקטור תנועה מנורמל, parse/serialize מנותקים ותיאורים; בדיקות מקיפות ב-tests/semantic-input.test.mjs
99. מימוש שלב 645 מתוך ה-Rolling 10-Phase Backlog (Track A) — מעריך טהור לשעות פתיחה וזמינות אזורי זמן של חנויות (public/src/storefront-hours.js): מסמך שעות מגורסז (גרסה 1, עד 64 חנויות עם מזהים ייחודיים), לוח שבועי חובה לכל שבעת הימים עם חלונות HH:MM ממוינים ולא חופפים, חריגי תאריך (סגור או חלונות חלופיים עם סיבה) וגבול closingSoonMinutes; המרת instant לתאריך/שעה מקומיים דרך Intl.timeZone, מצב open/closing-soon/closed חצי-פתוח [open, close), חישוב דקות עד סגירה וחיפוש פתיחה הבאה עד שנה קדימה עם התחשבות בחריגים, parse/serialize מנותקים ותיאורים; בדיקות מקיפות ב-tests/storefront-hours.test.mjs
100. מימוש שלב 646 מתוך ה-Rolling 10-Phase Backlog (Track A) — מאמת טהור למטא-נתוני חפצים ומדפים ניתנים לבדיקה בעולם (public/src/prop-inspector.js): מסמך חפצים מגורסז (גרסה 1, עד 64 חפצים ו-32 מדפים), לכל חפץ worldId בטוח, תווית, סוג מיקום (shelf/floor/counter/wall), עוגן בית בטוח (position + rotationY) וגבולות בדיקה (מרחק 0.5–10 מ', מידות 0.05–10 מ'), מגבלות סיבוב pitch/yaw עם snap אופציונלי וטקסטי נגישות; מדפים עם משבצות ייחודיות והצלבה (חפץ קיים, אותו עולם, שיבוץ יחיד, התאמת shelf לאחרים); פתרון בדיקה לפי מיקום שחקן (in-range/out-of-range) עם מרחק, מגבלות סיבוב, עוגן החזרה ותיאורי נגישות, קיצוץ/הצמדת סיבוב ופרסור/סריאליזציה מנותקים; בדיקות מקיפות ב-tests/prop-inspector.test.mjs
101. מימוש שלב 647 מתוך ה-Rolling 10-Phase Backlog (Track A) — מודול טהור להעדפות media-locale ותקציר גילוי התאמות (public/src/media-preferences.js): העדפות צפייה מגורסזות (גרסה 1, locale מנורמל, captions/dubbing auto/on/off, דגל הסכמה מפורש לדיבור סינתטי ורמת גילוי summary/detailed) עם ולידציה קפדנית, נירמול סלחני, parse/serialize, עדכון חלקי ללא מוטציה ואיפוס; בונה גילוי שמאמת מניפסט זכויות ומסלולים, מעריך זכויות לפי locale וסוג התאמה, בוחר מסלול מושמע רק כשההתאמה מאושרת, ואוסף ייחוס יוצר/בעל זכויות/רישיון, הפניות מותאמות עם rationale ו-protected facts/names עם חסמי גודל ומונה מלא, ומפרמט summary/detailed; בדיקות מקיפות ב-tests/media-preferences.test.mjs
102. מימוש שלב 648 מתוך ה-Rolling 10-Phase Backlog (Track A) — מאמת טהור לרישום עולמות, מניפסטים ופורטלים (public/src/world-registry.js): סכמת registry.json (גרסה 1, עד 32 מניפסטים עם realmType ו-path בטוח תחת התיקייה המתאימה, עד 64 כינויים), סכמת מניפסט realm (realmId טיפוסי, תווית, bundles, עד 64 עולמות עם worldId/parentId/realmType/path/venues ייחודיים ותואמי realm), פתרון אינדקס עולמות שבו נתיב המניפסט הוא הבסיס לנתיבי העולמות, בדיקת כינויים מול העולם הפתור, וסכמת פורטלים (מיקום, כיוון, מידות, targetWorld, targetSpawn, targetYaw, צבעים) עם שער realmType מפורש למעבר בין realms; אימות מצטבר ללא חריגות ובדיקות מקיפות ב-tests/world-registry.test.mjs
103. מימוש שלב 650 (Browser Pivot) — בקרות מגע ניידות וג'ויסטיק וירטואלי: מודול טהור public/src/mobile-controls.js לתור ריבוי מגעים עם בעלות Pointer ID אחת לתנועה ואחת למבט, וקטור ג'ויסטיק דרך clampStick מ-semantic-input.js, קיצוץ thumb לרדיוס, דלתאות מבט חסומות ועדכונים ללא מוטציה; שילוב ב-public/src/app.js עם זיהוי pointer: coarse בלבד (הדסקטופ נשאר נקי), ג'ויסטיק תנועה בצד שמאל עם sprint בגרירה לקצה, פד מבט בצד ימין, כפתור הפעולה ההקשרי הקיים וכפתור התפריט הקומפקטי, שמירה על pointer lock / #resume-look-button בדסקטופ, touch-action: none, 100dvh ו-env(safe-area-inset-*); בדיקות יחידה בדידות ב-tests/mobile-controls.test.mjs
104. ספריית טקסטורות פרוצדורליות עצמאית (3b56ac3) — public/src/procedural-textures.js עם מתכוני POT דטרמיניסטיים (asphalt, brick-brownstone, sidewalk, window-pane, wood-awning), RNG מגובר, painters ל-Canvas, רג'יסטרי מטמון עם dispose ו-manifest; public/texture-preview.html לתצוגה מקדימה ו-tests/procedural-textures.test.mjs.
105. מיזוג טקסטורות לפרויקט (264ee99) — שילוב procedural textures ב-Brooklyn: שיידר brick עם mortar mask, גאומטריית חזית עם דפנות צד/אחור ו-UV עוטף פינות, תיקוני זכוכית/חלונות/מרפסות/פורטל/כביש מורחב, שמירת HUD מוסתר כברירת מחדל עם H toggle ו-:focus-visible, לצד פתרון קונפליקטים ששימר גם את תיקוני הדלתות והמבט הנייד מ-a3709ad.
106. מיזוג עמודת home-editor (3164eda) — פילאר home-editor עם M1–M4 (pillar.json, schema.js, engine.js, index.js, locale.js, PROGRESS.md) ו-tests/pillar-home-editor.test.mjs, לאחר מיזוג נקי ל-master.
107. סנכרון README (7467d90) — עץ Project layout מלא לפי הקבצים בפועל, תיאור controls מעודכן (M/H/C/E, בקרות מגע) ופקודות Validate changes רקורסיביות לכל JS/JSON.
108. העברת עזרי הכרזה מרחביים מ-fix/issue-5 (50fcdf7) — resolveSpatialLocale, buildStorefrontEntryAnnouncement, buildStorefrontItemAnnouncement ו-buildAvatarPreviewAnnouncement במודול spatial-descriptions.js הקיים, עם בידוד BiDi, fallbacks ובדיקות מורחבות; כל ה-exports הקודמים נשמרו.
109. מימוש שלב 651 (Visual Upgrade 1) — חיבור procedural textures ל-world-renderer.js: מסלול שיידר material נפרד (position/uv/tint/glow) עם ערפל ותאורת יום-לילה ללא הצללת פנים כפולה; אספלט plain לכביש, lane לרצועת מרכז, crosswalk מיושר ל-street.crosswalkAt; מדרכות עם flagstones על שתי הגדות; חלונות warm/cool ב-addWindow ובחלונות הראווה עם זוהר לילה; עץ לספסלים וסוככים striped; טקסטורות POT עם REPEAT, mipmaps ו-LINEAR filtering דרך רג'יסטרי Canvas משותף, ומחיקת gl.deleteTexture בכל מעבר עולם; מחולל הלבנים הפנימי נשמר בגלל חוזה ערוצי R/G (brick/mortar mask).
110. מימוש שלב 652 (Visual Upgrade 2) — כיפת שמיים, אטמוספרה, אור שעת זהב ואיכות מובייל אדפטיבית ב-public/src/world-renderer.js: תוכנית sky נפרדת (משולש מסך מלא) עם גרדיאנט עליון/אופק וזוהר חם בדמדומים המחושב מ-daylight, ערפל מרחק מחומם לשעת זהב, DPR אוטומטי מוגבל (עד 2, מינימום 0.6) עם התאמת קנה מידה לפי FPS (הורדה מתחת ל-38, עלייה מעל 55), צמצום כוכבים בעומס, ומחיקת מאגר השמיים ב-disposeWorldResources.
111. מימוש שלב 653 (Street Liveliness & Density Pass) — העשרת רחוב: עננים פרוצדורליים בשמיים עם סוג אנימציה ייעודי (10) ונדנוד עדין בשיידר, שני עצים נוספים, שני ספסלים, שני ברזי כיבוי ושני רכבים חונים לכל עולם, ושני הולכי רגל סטטיים נוספים בכל אחד מ-atlantic-ave.json ו-greenpoint.json; ללא שינוי ב-patrol.js וללא עלות סימולציה נוספת (עננים וגאומטריה סטטית נטענים פעם אחת), תוך שמירה על עוגני y=0 מלמטה.
112. מימוש שלב 654 (Drivable Car Rig & First-Person Cockpit) — רכב גיבור ניתן לנהיגה: סימון hero-sedan drivable בנתוני שני העולמות, הפרדת הרכב הגיבור למאגר ישויות נפרד (entityOffset/entityYaw) במקום המאגר הסטטי, גאומטריית קוקפיט גוף ראשון (דשבורד, מסגרת שמשה, עמודים, הגה, מושב נהג) המקושרת למקום הרכב, פרומפט Enter/Exit הקשרי (#interaction-prompt) בדסקטופ ובמובייל, מצלמת נהג ומצב נהיגה שעוצר תנועת הליכה; יציאה בודקת ארבע נקודות סביב הרכב מול קוליידרים ומאשרת רק כשמרווח פנוי, אחרת נשארת ברכב עם הודעה; שחרור מאגרי hero/cockpit ב-disposeWorldResources.
113. מימוש שלב 655 (Minimalist Arcade Car Controller) — מודול טהור public/src/car-controller.js (האצה, בלימה לפני הילוך אחורי, מהירות קדמית/אחורית מוגבלת, גרירת גלגול, היגוי פרופורציונלי למהירות והפוך בנסיעה אחורית, חסימת delta ל-0.1 שניות ועדכונים ללא מוטציה) עם בדיקות בדידות; חיבור ב-app.js דרך אותו movement intent של semantic-input.js (מקלדת + ג'ויסטיק מגע): עדכון מצב הרכב, בדיקת התנגשות ארבע פינות + מרכז מול קוליידרים (עצירה מלאה בחסימה), מעקב מצלמה אחרי מושב הנהג, סיבוב מבט יחד עם הרכב תוך שמירה על מבט חופשי, הגה דינמי במאגר נפרד (DYNAMIC_DRAW) ו-FOV kick עדין לפי מהירות; הרצת הרכב נשארת באותו עולם.
114. מימוש שלב 656 (Live Wiring: zone-rules & storefront-hours) — חיבור נתוני שעות פתיחה ואזורי עולם לתוך שני העולמות (storefrontHours ו-zones), חישוב מצב פתיחה חי כל 2 שניות ב-world-renderer.js דרך resolveStorefrontAvailability, שילוט אור דינמי מול כל חנות (ירוק/ענבר/אדום) עם buffer דינמי ומחיקתו ב-dispose, פרומפט הקשרי #interaction-prompt שמציג את שם החנות והמצב ומפרט בלחיצה, פידבק אזור בעת מעבר אזור דרך resolveWorldZone/describeZoneResolution ופריט 'Zone rules' בתפריט שנפתח דרך ui-menu. אין HUD קבוע.
115. מימוש שלב 657 (Live Wiring: prop-inspector) — חפץ מדף אמיתי (ארגז תקליטים) בשני העולמות דרך inspectableProps מגורסז ומאומת, רינדור החפץ במקום הבית במסלול הראשי ובעת בדיקה כעותק מודלי מול המצלמה; אינטראקציה הקשרית INSPECT/PUT BACK דרך #interaction-prompt, סיבוב בגרירת עכבר ובג'ויסטיק המבט במובייל דרך clampInspectRotation (clamp + snap), הכרזת תווית/תיאור נגישות מ-resolvePropInspection והחזרה בטוחה לעוגן הבית. תוכנית inspect נפרדת עם מטריצת מודל (yaw+pitch) ומאגר החפץ נמחק ב-dispose.
116. מימוש שלב 658 (Live Wiring: world-registry) — טעינת registry.json מורחבת לטעינת כל מניפסט realm ופתרון אינדקס עולמות דרך resolveWorldRegistry; רישום פריטי נסיעה דינמיים בתפריט (#menu-panel) לכל עולם פתור עם תווית realmType ויעד קריא, הסתרת העולם הנוכחי לפי worldPath, ונסיעה בלחיצה שממחזרת את transitionThroughPortal עם פורטל סינתטי; אימות פורטלים בכל טעינת עולם דרך validateWorldPortals מול מיפוי realmType של כל היעדים, ואזהרות קונסול/הודעה במקום קריסה. לא נשמר מצב נהיגה במעבר.
117. מימוש שלב 659 (Live Wiring: media-preferences & Cross-Device QA) — פריטי תפריט להעדפות מדיה (כתוביות, דיבוב, הסכמת דיבור, רמת גילוי ואיפוס) המחוברים ל-normalize/update/reset ולתיאור מצב; חידוד מובייל: cap DPR 1.5 במצב pointer: coarse, safe-area אופקי ל-topbar/bottombar, overscroll-behavior none והסרת tap highlight; אאודיט pointer-lock: #resume-look-button מוסתר במגע, כניסה למשחק בטאץ' לא מבקשת pointer lock, ושני הג'ויסטיקים ממשיכים לעבוד עם safe-area גם במסך נמוך.
118. Merged modular renderer split (public/src/renderer/* behind public/src/world-renderer.js) and app split (public/src/app/* behind public/src/app.js).
119. Merged frozen physics lab kernel (public/src/experimental/physics/) and opt-in public/src/core/physics-adapter.js.
120. Merged 11-world ocean/space expansion atlas (public/worlds/{real-world,fiction}/manifest.json, public/src/expansion-registry.js, and pure modules under public/src/{camera,vehicles,biomes,expansion-meshes,expansion-systems}/); WebGL ocean/space rendering pending.
121. Merged feat/hub-and-pillars (be2ceb5): 3D floating-slab Launcher Hub (public/launcher.html), standalone 2D Grid Viper (public/games/grid-viper.html), and spatial-audio pillar (public/src/pillars/spatial-audio/); events pillar removed/excluded per owner directive.
122. Merged feat/arcade-maze (55be19e): originalized Neon Alley (public/src/arcade-maze.js, public/src/arcade-maze-session.js, public/games/neon-alley.*) and registered Neon Alley alongside Grid Viper in public/src/hub/games-index.js.
123. Enforced strict English-only across Launcher Hub and standalone games (lang=en, dir=ltr, translate=no, meta google=notranslate, zero Hebrew characters, no language toggle, dead .lang-toggle and [dir=rtl] CSS removed).
124. Added safe travel-menu gate in public/src/app/ui-panels.js and public/src/app/world-travel.js so unrendered ocean, deep-sea, and space worlds are hidden from #menu-panel and refused before geometry building until WebGL passes land.
125. Synced README.md, ARCHITECTURE.md, QUEUE.md, public/src/pillars/QUEUE.md, docs/HUB_AND_PILLARS_DESIGN.md, docs/EXPANSIONS_DESIGN.md, public/src/pillars/spatial-audio/PROGRESS.md, and STATUS.json (80 test files, 553/553 tests passing).

### Historical Phase-Specific Decisions (92)

1. ES modules ו-WebGL 1 במקום מסגרת כבדה או שרשרת בנייה
2. שם המוצר הוא מול-יון (Multi-Universe)
3. תצורות עולמות ופרטי סצנה נשמרות ב-JSON
4. הארכיטקטורה העתידית תפריד בין נתוני עולם, סימולציה, מצב שחקן וקלט סמנטי לבין ממשקי Desktop, WebXR, Android ו-iOS; לא ייבחר wrapper לפני שיש צורך מוכח
5. הארכיטקטורה העתידית תעדיף רינדור וסימולציה מקומיים במכשיר, עם סנכרון חסכוני; כלכלה, בעלות ומצב משותף רגיש יישארו מאומתים בצד השרת
6. אירועי מוזיקה וקולנוע עתידיים יתחילו בתוכן מקורי או rights-cleared וידרשו תיעוד זכויות, קרדיט, ביטול הרשאה ומסלולי תגמול ליוצרים לפני מדיה בתשלום
7. סוכנים אישיים ודמויות ליווי יהיו מוגדרים ב-JSON דקלרטיבי, עם ממשק מתאם נטול תלות ספק (offline/Gemini/אחר), מצב מקומי תחילה, זיכרון שקוף וכלים הרשאה שמאמתים שינויים בכלכלה/מלאי בצד השרת
8. שדה הכוכבים מבוסס seed קבוע ומשורטט ב-WebGL כנקודות עם הבהוב בשיידר
9. גאומטריה מעוגלת משתמשת בנורמלים חלקים; תאורה וערפל מחושבים בשיידר
10. חזיתות הלבנים משתמשות במאגר UV ושיידר נפרד, כדי לשמר את הגאומטריה הקיימת של חלונות, דלתות ושילוט
11. טקסטורת הלבנים נוצרת מקומית ובאופן דטרמיניסטי ב-Canvas; אין הורדה או תלות בנכס חיצוני
12. כל בית מגדיר ב-JSON את מיקום הכניסה, גבולות הפנים, צבעים וריהוט; סצנות הפנים נבנות בנפרד מהרחוב
13. חללי פנים תומכים ברוחב פתח מותאם, רצפת אריחים, קירות מחיצה אופציונליים, אמנות קיר אופציונלית וריהוט ייעודי
14. כיסאות ספר ועמדות מראה הם סוגי ריהוט מוגדרי-נתונים עם גבולות התנגשות משלהם
15. ארגזי תקליטים ופינות האזנה מוגדרים כריהוט נתונים עם התנגשות, ושומרים נתיב גישה לדלת
16. מכונות כביסה ושולחן קיפול מוגדרים כריהוט נתונים עם גבולות התנגשות ואזור גישה פנוי
17. מדפי מוצרים ודלפק בית מרקחת מוגדרים כריהוט נתונים עם התנגשות, תוך שמירת מסלול מרכזי
18. מדפי חנות כלליים משותפים לבית המרקחת ולמכולת; ארגזי תוצרת וקופה מוגדרים בנפרד כנתוני ריהוט
19. ברז הכיבוי הועבר סמוך למעבר החציה כדי שלא יחסום את הכניסה הפיזית למכולת
20. בעלי חיים מוגדרים ב-JSON ונפשות הגוף/הזנב שלהם מונפשות בשיידר ללא בנייה מחדש של הגאומטריה
21. לכלב נוסף גבול התנגשות נתונים כדי למנוע מעבר דרך הגוף ולשמור על נתיב מדרכה קריא
22. תוויות רחוב מסוננות לפי מרחק, מיקום בפריים והתנגשות משוערת בין תיבות מסך; הקרובות ביותר מקבלות קדימות
23. תנועת דמויות וצמחייה מחושבת בשיידר לפי מטא-נתונים לכל קודקוד; גאומטריה סטטית אינה נבנית מחדש
24. כניסה ויציאה מבתים מופעלות בחציית פתח פיזי; המיקום והכיוון נשמרים לחזרה לרחוב
25. מחזור יום-לילה מבוסס זמן מקומי לסצנה; הכוכבים מוצגים רק בשעות הלילה
26. התמונה שסופקה משמשת השראה חזותית ולא רקע דו-ממדי, כדי לשמר תנועה חופשית בתלת-ממד
27. לריאליזם צילומי בהמשך יידרשו טקסטורות ונכסי תלת-ממד בעלי רישיון מתאים
28. נתיב /health מחזיר מצב ושם מוצר; הפורט ניתן להגדרה באמצעות PORT
29. Git עוקב אחר קוד/נתונים, ומתעלם מתלויות, קבצי סביבה, לוגים ותוצרי build
30. הרחוב והעיתון הם יצירה בדיונית בהשראת התקופה, לא שחזור חדשות אמיתיות
31. מודול public/src/patrol.js מבצע סימולציית סיור והימנעות דו-ממדית (דלתות, ריהוט רחוב, כלבים, תושבים, רכבים ומתן זכות קדימה לשחקן) ללא תלות בדפדפן או ב-WebGL
32. גאומטריית הדב"שים המטיילים נבנית פעם אחת בטעינת העולם לתוך patrolBuffer סטטי ומוזזת/מסובבת כל פריים באמצעות יוניפורמים בשיידר ללא בנייה מחדש של קודקודים
33. מעבר פורטל מקצה תמיד patrolBuffer חדש לפני מחיקת מאגרי העולם הקודם
34. ספסלי רחוב הם ריהוט מסוג bench עם id, facing, slots וצבעים; לכל דב"ש מטייל מוקצה מושב פנוי (restSlot) לפי schedule.benchId או הספסל הקרוב בטווח המסלול
35. חלון schedule.active קובע שעות סיור (מחוץ לו הדב"ש במנוחה/לא בתנועה) וחלון schedule.rest מפעיל הליכה לספסל, ישיבה/מנוחה במושב שמוקצה, וחזרה למסלול מהצד הפונה לרחוב
36. שעת הסצנה נגזרת משלב מחזור היום-לילה (phase 0 = צהריים) ומחושבת ב-clockHourFromPhase ללא תלות ב-DOM
37. גיבוש פרסונות סוכן הוא JSON דקלרטיבי עם רשימת שדות מותרת בלבד; כלים משנים מצב (proposal:inventory/purchase/schedule) אינם יכולים להיות ברירת מחדל וחייבים אישור מפורש, בעוד מתאם ה-AI רק מפיק טקסט ואינו משנה מצב משחק ישירות
38. מתאם ה-AI הראשון הוא אופליין ודטרמיניסטי (offline-scripted) כדי לאפשר פיתוח ובדיקות ללא מפתח API או תלות ברשת, עם נקודת החלפה עתידית ל-Gemini/מודל מקומי
39. בחירת הפרסונה והזיכרון נשמרים מקומית ב-localStorage תחת מפרט גרסה 1; המודול companion.js נשאר טהור ללא DOM או אחסון והאפליקציה מחברת אליו persistence וממשק
40. כשל בטעינת קטלוג הפרסונות או בשמירה מקומית אינו מפיל את העולם; הפאנל מציג סטטוס ברור וממשיך לפעול במצב זיכרון זמני
41. פאנל השיחה זמין ממסך הפתיחה וגם בזמן משחק; פתיחתו במשחק משחררת נעילת מצביע בלי להחזיר את השחקן למסך הפתיחה, ו-Escape סוגר קודם את הפאנל
42. הזיכרון מוצג לכל פרסונה עם ספירה וכפתור איפוס, וניתן לערוך רשומות, למחוק רשומה, לייצא ולייבא JSON ולאפס; סנכרון בין טאבים וחלון תמליל עדיין מתוכננים בשלבים 543–546
43. עריכת רשומה משנה רק את הטקסט ומשמרת id, role ו-createdAt; מחיקה דורשת אישור בתוך השורה ומציגה ספירה לפני/אחרי
44. פורמט ייצוא/ייבוא הוא mulyon.companion-memory בגרסה 1 עם שדות מותרים בלבד, עד 200 רשומות ועד 256KB; הייצוא משמיט מזהים פנימיים, merge משמר מזהים קיימים ומדלג על כפילויות לפי role+createdAt+text, ו-replace מקצה מזהים חדשים
45. התצוגה המקדימה של הייבוא אינה משנה את המאגר; רק אישור מפורש מיישם, וגבול 40 הרשומות נשמר עם דיווח droppedCount
46. חלון התמליל מחושב בפונקציה טהורה getCompanionTranscriptWindow במודול companion.js ללא שינוי סכמת המאגר; ברירת מחדל 10 רשומות ודף 10, והמצב מתאפס בפעולות שמשנות שיחה או פרסונה
47. סנכרון בין טאבים מאזין ל-storage event בלבד ומשתמש באותו parseCompanionStore; אירוע בזמן companionBusy נשמר כ-store ממתין ומיושם לפני הוספת תשובת הדמות, תוך שמירה על הודעת המשתמש. אין עדיין פתרון קונפליקטים מלא בין שני טאבים שכותבים במקביל (שלב 564/531)
48. כשלי אחסון אינם מפילים את השיחה או העולם: התראה נפרדת נשארת גלויה עד לשמירה מוצלחת, והסטטוס מציין במפורש שהשינוי נשמר רק בטאב הנוכחי
49. גרסאות מאגר לא מוכרות או עתידיות מתאפסות למאגר ריק בגרסה 1; מטענים חלקיים משמרים רשומות תקינות, מדלגים על פסולות, מתקנים מזהים כפולים/חסרים, חותכים טקסט ל-1000 תווים וגובלים ל-40 רשומות
50. מודול companion-context.js נשאר טהור ונטול DOM/אחסון/רשת; הוא מייבא רק את clockHourFromPhase מ-patrol.js, מגביל אורכי טקסט, מתעלם מרשומות פגומות, אינו משנה את ה-snapshot שמתקבל ומחזיר אובייקט הקשר חדש עם ברירת מחדל של צהריים (phase 0) כשאין שעון
51. שדות persona.personality.orientation ו-timeSmallTalk הם אופציונליים ותוספתיים תחת schemaVersion 1; תבניות orientation מותרות רק בטוקנים {name},{side},{world},{label} עם דרישת טוקני מפתח, ופרסונה חסרה נופלת חזרה ל-navigationHint/smallTalk כדי לשמור על תאימות
52. סדר כוונות במתאם האופליין נשמר עבור ברכה/ארקייד/זהות, ונוספו כוונות שעה (מלוח השעה המשותף), יציאה (returnExit בפנים או gateway בחוץ), מיקום/התמצאות וציון דרך מפורש; הקשר legacy {nearbyPlace} ממשיך להחזיר 'Look near <place>' וההצעות נשארות שתיים לכל תשובה
53. הקשר בין השחקן לעולם נבנה ב-app.js בעת שליחת הודעה מתוך world.data, activeHome, mode, camera.position ו-clockPhase/daylight; אין חשיפת נתונים סודיים ושדות חסרים אינם גורמים לקריסה, ו-adaptCompanionContext משלים ברירות מחדל בטוחות
54. אין עדיין זיהוי מסלול הליכה מדויק או מרחק לאורך רחוב (רק מרחק אווירי וצד רחוב), ואין עדיין העברת הקשר לספק מרוחק; אלה נשארים בשלבים 581 ואילך
55. ההעדפות נשמרות במפתח נפרד mulyon.companion.accessibility.v1 ואינן משנות את סכמת מאגר הזיכרון/בחירת הפרסונה; גרסה לא מוכרת, JSON פגום או ערכים לא חוקיים מחזירים ברירות מחדל בטוחות, וכשל שמירה אינו מפיל את הפאנל ומציג שההעדפה נשמרה בטאב הנוכחי בלבד
56. הבקרות מיושמות כ-data attributes על הפאנל (.companion-panel[data-text-size]) ועל .world-shell[data-reduced-motion] עם משתנה CSS --companion-text-scale; Reduced motion מכבד גם את העדפת המערכת דרך media query ומכבה גם reveal של תשובות
57. Caption speed ברירת מחדל Instant כדי לשמור על התנהגות קיימת ותאימות בדיקות; במהירויות איטיות יותר הטקסט החזותי נחשף באמצעות data-caption-body עם aria-hidden, ובמקביל מוצג span נסתר sr-only עם הטקסט המלא כדי שקורא מסך יקבל תשובה שלמה פעם אחת
58. הודעות קורא מסך עוברות דרך #companion-announcer מחוץ לפאנל (role=status, aria-live=polite, aria-atomic=true) עם ניקוי לפני עדכון כדי להכריז גם על הודעות חוזרות; הסטטוס הקבוע בפאנל ממשיך להכריז על תוצאות שיחה/שמירה
59. ניווט הפרסונות משתמש ב-roving tabindex (רק פרסונה נבחרת או הראשונה חשופה ל-Tab), חצים מעבירים מיקוד בלבד ו-Enter/רווח בוחרים; אין עדיין trapping מלא של Tab בתוך הפאנל שאינו modal (aria-modal=false)
60. סנכרון storage מטפל גם במפתח ההעדפות (כולל אירוע key=null שמאפס לברירות מחדל); אין עדיין מדיניות מיזוג קונפליקטים כששני טאבים משנים העדפות במקביל (שלב 609)
61. מדיה מותאמת-תרבות/הומור היא עמודת ליבה עתידית (שלבים 621–640): ברירת מחדל היא deny ללא זכויות ואישור יוצר לכל וריאנט אזורי; כל התאמת התייחסות תרבותית/חג/הומור חייבת rationale מוצהר, שמירה על עובדות סיפוריות מוגנות ושמות, והצגת חשיפה למשתמש; מיקרו-תשלומים/שיתוף הכנסות יאומתו רק בצד השרת עם ledger אידמפוטנטי, והלקוח קורא מסלולי cue-point JSON קלים ומבצע החלפת גרסאות/כתוביות מקומית בלי להעמיס על השרת
62. שלבים 551–552: ה-ledger המקומי (20 טוקנים, מלאי, לוח זמנים) הוא 'ledger תרגול' נפרד במפורש מכלכלת העולם ואינו מייצג התקדמות משותפת; הצעות אינן משנות דבר עד אישור מפורש וולידציה שמאשרת עותק ledger עצמאי וזהה לחישוב מחדש, וכל סטייה מזוהה כ-invariant-violation; שידור חוזר, פג תוקף, חוסר ולהטור או אי-התאמת אישור נדחים בלי שינוי, והביקורת נרשמת כהערת note בזיכרון הדמות
63. תצוגת ההצעות בפאנל: הטופס משתמש ב-novalidate כדי ששגיאות ולידציה יוצגו בהודעת שגיאה נגישה ובשורת סטטוס במקום בועות דפדפן; יצירת תצוגה מקדימה מעבירה מיקוד לכפתור האישור (או לביטול כשהאישור חסום), אישור/ביטול מחזירים מיקוד לבונה ההצעה, והתצוגה המקדימה אינה נשמרת בין רענונים
64. סכימות המדיה (שלבים 621–622): ברירת מחדל היא deny מוחלט כאשר מניפסט חסר/פגום/ממתין/נדחה/בוטל או כשה-locale או סוג ההתאמה אינם מאושרים במפורש; נדרשת עקביות בין consentStatus, optIn ו-revocation, ורק מניפסט approved עם optIn.enabled=true ולא מבוטל יכול לאשר התאמה; מסלול regional חייב sourceTrackId שונה מעצמו, ו-cues חייבים להיות מסודרים ולא חופפים עם מגבלות גודל קשיחות כדי לשמור על מסלולים קלים ללקוח
65. שלבים 623–624: adaptationPolicy הוא שדה אופציונלי ב-cue כדי לא לשבור מסלולים קיימים, אך כל reference תרבותי שאינו מופיע במפורש ב-adaptableReferences עם rationale נחשב מוגן לפי ברירת מחדל; protectedStoryFacts/protectedNames זהים בין המסלול המקורי לגרסאות האזוריות, וכל החלפת תגית חייבת לעבור הערכת policy מאושרת; ההדגמה משתמשת רק בטקסט ובדמויות מקוריים שהומצאו לפרויקט
66. שלבים 625–626: resolveMediaTrack מאמת התאמת mediaId ו-rightsManifestId בין המניפסט למסלולים ודורש אישור מפורש ל-cultural-reference כאשר תגיות תרבותיות שונות בין המקור לאזורי; switchMediaTimelineTrack ממתין לגבול cue (או מעבר גבול ב-seek) לפני החלפת מסלול כדי למנוע קטיעת כתובית/דיבוב באמצע משפט
67. ארכיטקטורת לקוח: גרף התלויות נשמר א-מעגלי — world-renderer.js מייבא רק את patrol.js, companion-ui.js מייבא רק מודולי companion טהורים, ו-app.js מחבר ביניהם ובין לולאת התנועה/פורטל/פנים
68. שלב 637: מדיניות המשלוח משויכת לסוחר (merchantId) וחייבת להתאים לחנות; כל מדינה מוקצית לאזור יעד אחד בלבד; התעריף הוא מחיר בסיס עבור מדרגת המשקל הראשונה ועוד מחיר לכל מדרגה נוספת; נבחר השירות הזול ביותר שתומך בכל סוגי האריזה בסל ובעומס המשקל, עם שובר שוויון לפי serviceId; חלון האספקה מחושב ב-UTC בימי עסקים (שבת וראשון אינם ימי עסקים), כשהמשלוח יוצא באותו יום אם ההזמנה לפני שעת החיתוך, אחרת ביום העסקים הבא, בתוספת ימי טיפול ומעבר
69. שלב 638: הדוגמאות נשמרות כמודול fixture טהור (public/src/sample-fixtures.js) ולא כקובץ JSON בשורש public/worlds/, כדי לכבד את כלל Fractal World Registry שאוסר הפקדת נתוני עולם בשורש Worlds; ה-factories מחזירים structuredClone בכל קריאה כדי למנוע שיתוף מצב בין צרכנים, והפיקסטורות מכסות את כל סוגי האריזה כדי לשרת בדיקות משלוח ואווטאר
70. שלב 639: הנתב מחזיר רק מזהי יעד ופעולות סמנטיות (browse-storefront/watch-theater) ואינו מחזיק סשן מדיה או קטלוג חנויות בעצמו, כדי שה-shell הדק יטען את מודול היעד בעת האינטראקציה; המרחק מחושב דו-ממדי (x/z) ומעוגל לסנטימטרים, ורדיוס העוגן כולל את הגבול עצמו
71. שלב 640: לא נוסף פנים חדש לבלוק הצפוני כדי לשמור על מניין homes קיים ועל assertions של companion.test.mjs; הסוככים והשילוט מנוצרים אוטומטית ממודל המבנה הקיים (type store/diner + signColor) ללא שינוי world-renderer.js, והדמות המטיילת השנייה ממופה לספסל מנוחה קיים עם משבצות פנויות
72. שלב 641: טבלת המובילים שומרת רק את N השיאים המוגדרים לכל ארון (ברירת מחדל 5, עד 10) וממיינת לפי ניקוד יורד ואז זמן השגה עולה כדי ששוויון יהיה דטרמיניסטי; אירועי טוקנים מוגבלים ל-32 האחרונים, וסיבת האירוע חייבת להתאים לסוג (earn/spend) כדי למנוע רשומות ביקורת לא עקביות; כל שמות המשחקים והארונות מקוריים וללא סימני מסחר
73. שלב 642: מצב המשחק שומר את מצב ה-PRNG (rngState) בעצמו כדי שכל צעד יהיה דטרמיניסטי וניתן לשחזור מסריאליזציה; מותר להיכנס לתא הזנב רק כשהוא מתפנה (לא באכילה), אורך הנחש חייב להיות 3 + מספר האוכלים והניקוד חייב להיות מכפלתם בנקודות לאוכל, וכל בקרה מחזירה תוצאה עם עותק חדש ואינה משנה את הקלט
74. שלב 643: אזור safe תמיד גובר על אזור combat חופף (בטיחות לפני הכרעה), ובין אזורים מאותו סוג נבחר הקטן בשטח; קרב מחייב את שני המשתתפים בתוך אותה זירת combat עם consented=true לכל אחד, ואזור safe אוסר קרב גם על איומי NPC עוין; דחיית outside-combat-zone מציינת במפורש איזה משתתף (context.attacker/context.target או שניהם) מחוץ לכל האזורים; החלטות קרב משותפות ואכיפה בצד השרת נשארות מחוץ למודול הטהור
75. שלב 644: מפת הקלט דקלרטיבית ומאומתת לפני כל פתרון; בתוך מקור פיזי אחד אותו קלט בדיוק (מקש, מחווה, כפתור/ציר+X, או רכיב XR+יד) לא יכול להיות משויך לשתי פעולות, בעוד אותו קלט במקורות שונים מותר; הערך לכל פעולה הוא המקסימום בין כל קישוריותיה, ציר אנלוגי עובר קיצוץ deadzone רדיאלי (0 נשאר 0 ו-1 נשאר 1), ותנועה משלבת strafe/forward-back ומנורמלת רק כשהאורך עולה על 1; יד XR חייבת להיות מפורשת (left/right) כדי למנוע חפיפה עמומה, וקריאת התקנים נשארת מחוץ למודול הטהור
76. שלב 645: החלון נחשב פתוח בחצי-פתוח [open, close) כדי שהיום לא ייחשב פתוח בדקת הסגירה; חריג תאריך מחליף את כל היום (סגור או חלונות משלו) ולכן הוא נבדק לפני הלוח השבועי בחיפוש הפתיחה הבאה; אזור זמן מאומת דרך Intl.DateTimeFormat (ללא רשת או מאגר חיצוני), החיפוש מוגבל ל-366 ימים כדי לכסות חסימת חריגים ממושכת, ודקות עד המעבר הן בזמן קיר (DST יכול להזיז את האינסטנט המדויק, שנשאר אחריות צד השרת); קריאת שעון מערכת או תאריך 'עכשיו' אינה חלק מהמודול הטהור - ה-instant מועבר תמיד על ידי הקורא
77. שלב 646: שיבוץ מדף הוא חלק ממטא-הנתונים של החפץ ולא אובייקט נפרד - חפץ בהנחה shelf חייב להופיע בדיוק במשבצת אחת, וחפץ floor/counter/wall לא יופיע באף משבצת; כל משבצת חייבת להפנות לחפץ קיים באותו worldId, וכל חפץ משובץ פעם אחת בלבד; גבולות הבדיקה הם מידות החפץ והמרחק נמדד תלת-ממדית מעוגן הבית (הגבול כלול), בעוד קיצוץ הסיבוב מחיל קודם את הטווח ואז snap שנשאר בתוך הטווח; עוגן הבית מוחזר תמיד כדי לאפשר החזרה בטוחה, ותוויות הנגישות נפרדות מתווית התצוגה; רינדור/הרמה בפועל נשארים מחוץ למודול הטהור
78. שלב 647: ההעדפות הן מצב צפייה מקומי ולא נתוני עולם - גרסה לא מוכרת או JSON פגום מאפסים לברירות מחדל בטוחות, שדות לא חוקיים מתעלמים, והעדכון מחזיר אובייקט חדש. הגילוי מציג רק את המסלול שיושמע בפועל: התאמה אזורית מוצגת רק כשהזכויות מאשרות את ה-locale ואת סוג ההתאמה, אחרת מוצג המקור עם סיבת הנפילה המדויקת. הייחוס מגיע מהמניפסט המאושר, המערכים מוגבלים ל-64 פריטים עם ספירה מלאה ודגל קיטוע, וההסכמה לדיבור סינתטי נשארת דגל נפרד שאינו מופעל כברירת מחדל
79. שלב 648: נתיב world במניפסט הוא יחסי למיקום המניפסט, בעוד aliases ו-targetWorld בפורטלים הם יחסיים לשורש public/worlds - לכן האינדקס משלב את השניים לנתיב מלא יחיד ומשווה לפיו; realmType הוא שער מפורש: מניפסט חייב לחלוק realmType עם רשומת ה-registry שלו, כל עולם במניפסט חייב להתאים ל-realm, ופורטל שחוצה realms חייב להצהיר targetRealmType תואם; אין שום I/O במודול - הקורא טוען JSON, והמודול מחזיר רשימת שגיאות מצטברת במקום לזרוק
80. שלב 650: בקרות המגע מוצגות רק כשה-shell במשחק, כאשר pointer: coarse מתאים ואין פאנל פתוח, והן מוסתרות ומאופסות בכל מעבר כזה; זיהוי המגע מבוסס על pointer: coarse (עם נפילה ל-maxTouchPoints רק כשאין matchMedia) כדי שמחשב נייד עם מסך מגע ועכבר יישאר נקי; הג'ויסטיק הוא בסיס קבוע בפינה השמאלית-תחתונה עם מקור במרכזו, וקטור מנורמל דרך semantic-input.js ו-sprint כאשר העוצמה >= 0.92; פד המבט מייצר דלתאות מצטברות דרך אותו state, וכל Pointer ID שייך רק לתנועה או למבט בו-זמנית; Pointer Events בלבד עם touch-action: none, בלי אירועי מגע כפולים, וה-layout מכבד safe-area insets ו-100dvh
81. שלב 651: נשמר מחולל הלבנים הפנימי ולא paintBrickBrownstone כי שיידר החזית הקיים מצפה לערוץ R = גוון לבנה ולערוץ G = מסכת טיח (0/1) כדי למנוע דימום כהה ב-mipmaps ולשמור על תפרי פינות נקיים; טקסטורות החומרים מועלות פעם אחת לכל עולם מתוך רג'יסטרי Canvas משותף ונמחקות ב-disposeWorldResources בכל מעבר, בעוד מטמון ה-Canvas נשאר. מסלול ה-material אינו מכפיל shade של addBox אלא גורם אור יום גלובלי, וחלונות מוסיפים זוהר לילה לפי u_night. כביש/מדרכה/חלונות/עץ/סוככים מצוירים כשכבות מעל הגאומטריה הקיימת (עם היסט קטן למניעת z-fighting) כדי לא לשבור תיקוני מיקום ופתחים.
82. שלב 652: כיפת השמיים מצוירת כמשולש מסך מלא עם depth מושבת לפני העולם, והצבעים מחושבים ב-updateLighting כך שהגרדיאנט והערפל החם חולקים את אותו daylight; ה-DPR מוגבל ל-2 ומכווץ עד 0.6 לפי מדידת FPS עם היסטרזיס של 90 פריימים כדי למנוע תנודה, ומאגר השמיים נמחק בכל מעבר עולם ונוצר מחדש בעצלתיים.
83. שלב 653: הגדלת הצפיפות נעשתה בנתונים סטטיים ובגאומטריית עננים סטטית עם אנימציית שיידר זולה במקום להוסיף דמויות סיור מסומלצות, כדי לא להעמיס על מכסת ה-FPS במובייל ולא להחמיר את באג ההיעלמות הידוע של patrol; סוג האנימציה 10 פנוי ולא מתנגש בטווחי 0–9 הקיימים.
84. שלב 654: הרכב הגיבור מוצא מהמאגר הסטטי ונשמר כמאגר ישות נפרד כדי שיהיה אפשר להסתיר אותו בנהיגה ולהזיז אותו בשלב 655; הקוקפיט בנוי במרחב מקומי של הרכב (קדימה -Z) ומצויר עם entityOffset/entityYaw של הרכב, כך שהמבט החופשי לא מסובב את ההגה; היציאה בודקת מועמדים בצדדים ובחזית/אחור מול isBlocked (כולל קוליידר הרכב עצמו) ואינה משחררת את המצלמה עד שנמצא מרווח בטוח.
85. שלב 655: הפיזיקה הופרדה למודול טהור עם cap של 0.1 שניות לצעד, והאפליקציה מחילה בדיקת התנגשות על התוצאה - אם הפוזה המוצעת חסומה, המהירות מתאפסת והמיקום לא משתנה; ההיגוי מוכפל בסימן המהירות כדי להתהפך בנסיעה אחורית, והמבט מסתובב עם הרכב (delta yaw מתווסף ל-camera.yaw) כך שהשחקן יכול להסתכל סביב בלי לאבד את כיוון הנהיגה. ההגה מצויר במאגר נפרד דינמי כדי להסתובב סביב מרכזו, בעוד הקוקפיט הסטטי מצויר פעם אחת.
86. שלב 656: מצבי הפתיחה מחושבים במקום אחד (renderer) ונצרכים גם על ידי השילוט וגם על ידי ה-prompt, כדי שלא תהיה כפילות ולידציה; הזמן הוא Date.now() האמיתי בעוד אזור הזמן של כל חנות מגיע מהנתונים. השילוט הוא גאומטריה דינמית קטנה שנבנית מחדש רק כשמצב משתנה, וצבעיה מקודדים open/closing-soon/closed. אזורי העולם מוטמעים ב-world JSON ונבדקים כל פריים מול מיקום השחקן; הודעת אזור מוצגת רק במעבר אמיתי (לא בטעינה הראשונה) כדי לא לדרוס את הודעת הפתיחה, והתפריט מציג את המצב הנוכחי לפי דרישה.
87. שלב 657: החפץ נבנה פעם אחת כמאגר ישות ומשמש גם לתצוגה בבית (entityOffset/entityYaw) וגם לתצוגת הבדיקה (תוכנית inspect עם u_model), כך שאין כפילות גאומטריה; סיבוב הבדיקה מוגבל ב-clampInspectRotation בדיוק כמו בסכמה, והחזרה אינה מזיזה את השחקן אלא רק סוגרת את התצוגה ומאפסת סיבוב. קלט המבט מנותב לסיבוב החפץ כשבדיקה פעילה (עכבר וג'ויסטיק), והכניסה לבדיקה דורשת מרחק תחום דרך resolvePropInspection.
88. שלב 658: מניפסטים נטענים רק מ-registry.manifests ולא מניחושים, והאינדקס נשמר אחרי worldRegistry; פריטי הנסיעה נרשמים פעם אחת (Set של מזהים) ולא נכפלים בטעינה חוזרת, ומוסתרים כשהשחקן בעולם שלהם. מעבר realms מוצג במפורש בתווית realmType; פורטל לא תקין לא חוסם את טעינת העולם - נרשמת אזהרה בלבד. נסיעה מהתפריט דורשת יציאה מהרכב ומבטלת בדיקת חפץ פעילה.
89. שלב 659: העדפות המדיה נשארות מצב לקוח בזיכרון (ללא אחסון) ומשתמשות בפונקציות הטהורות של media-preferences.js; אין פריט תפריט דינמי - כל לחיצה מחזורית מציגה את המצב המלא בהודעה. ה-DPR מוגבל ל-1.5 במגע כדי לשמור על FPS, וממשיך להיות מוגבל על ידי renderQuality.scale; safe-area מוחל אופקית על פסים עליונים/תחתונים בלבד כדי לא לשבור את פריסת ה-HUD הקיימת.
90. Launcher Hub (public/launcher.html) and standalone games (Grid Viper, Neon Alley) are strictly English-only (lang=en, dir=ltr, translate=no, no language toggle, zero Hebrew characters).
91. events pillar is removed/excluded per owner directive; education, moderation, home-editor, and spatial-audio pillars remain intact on master.
92. Unrendered ocean, deep-sea, and space expansion worlds are gated in public/src/app/ui-panels.js and public/src/app/world-travel.js until WebGL rendering passes are wired.

### Issues Resolved (50)

1. שם המותג הוגדר כמול-יון לכל הממשק והשרת
2. תוכן העיתון מסומן במפורש כבדיוני כדי להימנע מייחוס כותרות מומצאות לאירועים אמיתיים
3. נפתרה שגיאת לכידת מצביע; גרירה עובדת גם כשנעילת מצביע אינה זמינה
4. כשל בבקשת Pointer Lock אינו סוגר את מצב המשחק; Escape מאפשר לצאת
5. כניסה ויציאה משני בתי האבן מתבצעות בצעידה דרך הפתח, בלי לחצן אינטראקציה
6. המעבר הפנימי בין אזור המטבח/אוכל לסלון פתוח להליכה וחסום בקירות היכן שצריך
7. פנסי הרחוב הקיימים כעת פולטים אור חזותי בלילה; כוכבים מוסתרים ביום
8. נוספו גבולות התנגשות לדוכן העיתונים, לעצים ולריהוט רחוב מרכזי
9. תאורת החזיתות והעולם משתמשת כעת בכיוון אור ובצבע ערפל ממחזור היום-לילה, ללא דריסה בערכים קבועים
10. הכניסה לבתי האבן נבדקה בדפדפן על ידי הליכה דרך הפתחים ויציאה חזרה לרחוב
11. הכניסה לדיינר נבדקה בהליכה דרך הדלת, התנועה במעבר המרכזי והיציאה חזרה לרחוב; רמז העיתון מוסתר בפנים
12. הכניסה ל-Empire Barber Shop נבדקה בהליכה, תנועה במעבר בין הכיסאות והיציאה חזרה לרחוב
13. הכניסה לחנות Needle & Groove נבדקה בהליכה, התנועה במעבר המרכזי והיציאה חזרה לרחוב
14. הכניסה למכבסה Bright Day נבדקה בהליכה, תנועה בין המכונות ויציאה חזרה לרחוב
15. הכניסה ל-Corner Pharmacy נבדקה בהליכה, תנועה בין המדפים והיציאה חזרה לרחוב
16. כניסה למכולת נבדקה מחדש לאחר שהתגלה שברז הכיבוי חסם את הדלת; ניתן להיכנס, לנוע ולצאת בצעידה
17. הכלב נצפה ברחוב ונבדק גבול ההתנגשות שלו; גם עץ סמוך ממשיך למנוע מעבר דרך בסיסו
18. מספר התוויות בגלוי צומצם מהצטברות של כמה שורות לשלטים מקומיים; תיבות השלטים הגלויות נבדקו בדפדפן ללא חפיפה
19. תנועת הפריימים נבדקה בדפדפן; לא נמצאו שגיאות WebGL, גם לאחר מעבר פורטל ל-Greenpoint
20. מעבר מ-Atlantic Avenue ל-Greenpoint וחזרה נבדק בדפדפן; לא נצפו אזהרות WebGL לאחר פינוי המשאבים
21. בדיקת תחביר JavaScript ו-JSON עברה בהצלחה; הלולאה הראשית כוללת עדכון ורינדור של patrol NPCs
22. נפתר באג לולאת קפיצות מול דלתות ושיבוץ patrol-walker-1 בתוך קיר הבניין (-6.5 -> -5.98)
23. נפתר באג מחיקת patrolBuffer בעת מעבר פורטל בין Atlantic Avenue ל-Greenpoint
24. שופרה אנימציית ההליכה כך שהדב"שים פונים לכיוון ההליכה, מניעים רגליים וידיים לסירוגין ועוברים לנשימה רגועה בעצירה
25. סימולציית 6,000 פריימים ב-Node.js ובדיקה חיה בדפדפן אישרו אפס התנגשויות בדלתות/חפצים ואפס שגיאות WebGL גם לאחר כניסה לחנות ומעבר פורטל
26. סימולציית 240 שניות (14,400 פריימים) ב-Node.js אישרה שכל 4 הדב"שים המטיילים ב-Atlantic Avenue וכל הדב"ש ב-Greenpoint נכנסים למצב מנוחה בספסל המוקצה, ללא NaN וללא התנגשויות בדלתות/חפצים אחרים
27. תחביר public/src/patrol.js ו-public/src/app.js, כל קבצי ה-JSON, ושרת /health נבדקו לאחר השינוי
28. בדיקות tests/companion.test.mjs עברו: 3 פרסונות תקינות, מתאם אופליין דטרמיניסטי, דחיית שדות/כלים/כפילויות/מקור קול פסולים ודחיית מתאם ללא respond
29. בדיקות tests/companion.test.mjs הורחבו ועברו עבור מאגר הזיכרון: שמירה נפרדת לכל פרסונה, סבב serialize/parse, הגבלת 40 רשומות, איפוס פרסונה בלי לפגוע באחרות, התאוששות מ-JSON/גרסה/שדות פגומים ודחיית קלט לא תקין
30. בדיקת Chrome headless (1280x900 ו-390x844) אישרה פתיחה/סגירה בכפתור וב-C, בחירת 3 פרסונות, שליחה ב-Enter והצעות, שמירה ושחזור אחרי רענון, איפוס נפרד לכל פרסונה, אי-סגירה בהקלדת C בשדה, שמירת המשחק פעיל בעת פתיחת הפאנל, התאמת פריסה ללא גלישה אופקית וללא חריגות runtime (מלבד 404 קיים ל-favicon.ico); נעילת מצביע עצמה אינה זמינה ב-Chrome headless, ולכן שחרור הנעילה נבדק בקוד ולא בזמן ריצה
31. תחביר public/src/companion.js ו-public/src/app.js, בדיקות Node, תוקף כל קבצי ה-JSON ושרת /health נבדקו לאחר השינוי
32. בדיקות tests/companion.test.mjs הורחבו ועברו עבור עריכת/מחיקת רשומות וייצוא/ייבוא: שמירת id/role/createdAt, דחיית טקסט ריק/שדות לא מוכרים/מזהים פסולים, תצוגה מקדימה ללא שינוי, merge/replace, אידמפוטנטיות, שמירת גבול 40 וגילוי droppedCount
33. בדיקת Chrome headless (1280x900 ו-390x844) אישרה עריכה ושמירה ב-Enter, ביטול עריכה/מחיקה, דחיית עריכה ריקה, מחיקה מאושרת, הורדת קובץ ייצוא תקין, דחיית ייבוא פגום/לא מתאים/שדה לא מוכר, תצוגה מקדימה merge/replace, ייבוא merge ו-replace, מיזוג חוזר ללא כפילות, ניקוי מצב מעבר פרסונה ותצוגה מקדימה במובייל ללא גלישה; לא נצפו חריגות runtime מלבד 404 קיים ל-favicon.ico ואזהרת pointer lock ב-headless
34. תחביר public/src/companion.js, public/src/app.js ו-public/src/patrol.js, בדיקות Node, תוקף קבצי JSON ו-git diff --check עברו לאחר השינוי
35. בדיקות tests/companion.test.mjs עברו עבור מיגרציה/קורופציה: איפוס גרסאות לא מוכרות/עתידיות וסוגים שגויים, שחזור מאגר חלקי עם מזהים מחדש m7/m8/m9/m10, שמירת nextId מונוטוני, חיתוך טקסט ל-1000, גבול 40 ובדיקות חלון תמליל
36. בדיקת Chrome headless אישרה חלון תמליל (10→20→25, מונים, מיקוד וגלילה), סנכרון StorageEvent סנטטי כולל clear ומצב סגור, התראת מכסת אחסון עם שמירה בזיכרון ושחזור, התראת אי-זמינות ושחזור בחירה, וכשל קריאת אחסון בעת טעינה עם WORLD ONLINE; בדיקת הרגרסיה הקודמת של הפאנל והזיכרון עברה במלואה
37. בדיקות tests/companion.test.mjs עברו עבור הקשר עולם: אימות תבניות וטוקנים, תקופות יום ושעון (כולל גבולות וערכים שליליים), snapshot מלוכלך ללא מוטציה, 6 חנויות כניסה ו-3 בתי שורה בשני קבצי עולם, זיהוי דיינר/מספרה/חנות תקליטים, תשובות זמן עם שעון מתקדם, תאימות legacy ופרסונה ללא שדות אופציונליים
38. בדיקת Chrome headless אישרה תשובות מבוססות הקשר עולם חי: שעה מתקדמת בין שאלות, Marina Diner ו-Empire Barber Shop עם צד ומרחק, כניסה בהליכה ל-Rosa's Family Grocer, תשובות פנים/יציאה/חזרה לרחוב, ושמירה על פריסת מובייל; בדיקת הרגרסיה של הזיכרון, הסנכרון והאחסון עברה במלואה
39. תחביר public/src/companion-context.js, public/src/companion.js, public/src/app.js ו-public/src/patrol.js, תוקף קבצי JSON, בדיקות Node, בדיקת UI ו-git diff --check עברו לאחר השינוי
40. לא נצפו חריגות runtime או שגיאות קונסול חדשות בבדיקות הדפדפן; נותרו רק 404 קיים ל-favicon.ico ואזהרת pointer lock ב-headless
41. בדיקות tests/companion.test.mjs עברו עבור מודול הנגישות והכתוביות (גרסאות, ברירות מחדל, סריאליזציה, עדכון לא מוטציוני, reveal לפי קצב, קלט שלילי/לא חוקי ותיאור סטטוס) וכל בדיקות הליווי הקודמות נשארו ירוקות
42. בדיקת Chrome headless לנגישות אישרה focus-return, הכרזות live region, ניווט מקלדת, שינויי text size/transition/reveal, שמירה ושחזור אחרי רענון, סנכרון storage ואיפוס, ותאימות מובייל בגודל 390x844 עם טקסט גדול; בדיקות הדפדפן של הקשר עולם והאחסון/זיכרון עברו במלואן
43. תחביר public/src/companion-accessibility.js, public/src/app.js, public/src/companion.js, public/src/companion-context.js ו-public/src/patrol.js, תוקף JSON, בדיקות Node, בדיקת UI ו-git diff --check עברו לאחר השינוי
44. לא נצפו חריגות runtime או שגיאות קונסול חדשות בבדיקת הנגישות; נותרו רק 404 קיים ל-favicon.ico ואזהרות pointer lock צפויות ב-headless
45. בדיקת Chrome headless להצעות עברה במלואה (כולל 1280x900 ו-390x844): תצוגה מקדימה, השפעות ledger, אישור/ביטול, רשומות Note בזיכרון, דחיית חוסר טוקנים וקונפליקט לו"ז, שמירה אחרי רענון, סנכרון ואיפוס storage, ניקוי תצוגה מקדימה במעבר דמות וללא חריגות קונסול חדשות
46. בדיקת ההקשר של הדפדפן נכשלה פעם אחת בהליכה לדלת בעומס מקבילי (overshoot של תנועה) ועברה במלואה בהרצה נפרדת; אין שינוי בקוד התנועה או בדלת
47. node --check על public/src/media-rights.js ו-public/src/media-tracks.js, בדיקת tests/media-localization.test.mjs, בדיקת JSON ו-git diff --check עברו לאחר השינוי; לא נוספו שגיאות קונסול או שינויי runtime ללקוח
48. node --check על public/src/media-adaptation-policy.js, public/src/media-tracks.js ו-public/src/media-rights.js, בדיקת tests/media-localization.test.mjs (כולל כל תרחישי השגיאה, policy ותשתיות ההדגמה), בדיקות JSON, בדיקת UI ו-git diff --check עברו לאחר השינוי; לא נדרשה בדיקת דפדפן חדשה כי לא נוסף UI או קוד לקוח
49. node --check על public/src/media-locale.js ו-public/src/media-timeline.js וכלל בדיקות Node (node --test tests/*.test.mjs: companion.test.mjs + media-localization.test.mjs כולל רזולוציית locale, דחיית מניפסט/התאמות, נגן cue-timeline ומעבר גבולות cue) עברו במלואן
50. לאחר פיצול app.js: node --check על world-renderer.js, companion-ui.js ו-app.js, בדיקות Node (node --test tests/*.test.mjs), ובדיקת דפדפן חיה (טעינת עולם, פאנל ליווי, שיחה, אישור הצעת מלאי ו-Note audit, כניסה/יציאה מדיינר ומעבר פורטל ל-Greenpoint) עברו עם אפס שגיאות WebGL או קונסול

### Historical Created Files (76)

- `public/src/patrol.js`
- `public/src/companion.js`
- `public/companions/personas.json`
- `tests/companion.test.mjs`
- `public/src/companion-context.js`
- `public/src/companion-accessibility.js`
- `public/src/companion-proposals.js`
- `public/src/media-rights.js`
- `public/src/media-tracks.js`
- `tests/media-localization.test.mjs`
- `public/src/media-adaptation-policy.js`
- `public/media/rights/brooklyn-corner-rights.json`
- `public/media/rights/theater-corner-rights.json`
- `public/media/tracks/corner-lights-original-en-us.json`
- `public/media/tracks/corner-lights-regional-he-il.json`
- `public/media/tracks/corner-lights-regional-es-mx.json`
- `public/media/tracks/theater-original-en-us.json`
- `public/media/tracks/theater-regional-he-il.json`
- `AGENTS.md`
- `ARCHITECTURE.md`
- `.agent/rules/project-rules.md`
- `public/src/media-locale.js`
- `public/src/media-timeline.js`
- `public/src/media-captions.js`
- `public/src/media-speech.js`
- `public/src/world-renderer.js`
- `public/src/companion-ui.js`
- `public/src/media-session.js`
- `public/src/iris-verifier.js`
- `tests/iris-verifier.test.mjs`
- `public/src/avatar-builder.js`
- `tests/avatar-builder.test.mjs`
- `public/src/storefront.js`
- `tests/storefront.test.mjs`
- `public/src/map-provider.js`
- `tests/map-provider.test.mjs`
- `public/src/spatial-descriptions.js`
- `tests/spatial-descriptions.test.mjs`
- `public/src/account-store.js`
- `tests/account-store.test.mjs`
- `public/src/storefront-shipping.js`
- `tests/storefront-shipping.test.mjs`
- `public/src/sample-fixtures.js`
- `tests/sample-fixtures.test.mjs`
- `public/src/world-interactions.js`
- `tests/world-interactions.test.mjs`
- `public/src/arcade-cabinets.js`
- `tests/arcade-cabinets.test.mjs`
- `public/src/arcade-snake.js`
- `tests/arcade-snake.test.mjs`
- `public/src/zone-rules.js`
- `tests/zone-rules.test.mjs`
- `public/src/semantic-input.js`
- `tests/semantic-input.test.mjs`
- `public/src/storefront-hours.js`
- `tests/storefront-hours.test.mjs`
- `public/src/prop-inspector.js`
- `tests/prop-inspector.test.mjs`
- `public/src/media-preferences.js`
- `tests/media-preferences.test.mjs`
- `public/src/world-registry.js`
- `tests/world-registry.test.mjs`
- `public/src/mobile-controls.js`
- `tests/mobile-controls.test.mjs`
- `public/src/procedural-textures.js`
- `public/texture-preview.html`
- `tests/procedural-textures.test.mjs`
- `public/src/pillars/home-editor/pillar.json`
- `public/src/pillars/home-editor/schema.js`
- `public/src/pillars/home-editor/engine.js`
- `public/src/pillars/home-editor/index.js`
- `public/src/pillars/home-editor/locale.js`
- `public/src/pillars/home-editor/PROGRESS.md`
- `tests/pillar-home-editor.test.mjs`
- `public/src/car-controller.js`
- `tests/car-controller.test.mjs`

### Historical Modified Files (17)

- `public/src/patrol.js`
- `public/src/companion.js`
- `public/src/app.js`
- `public/companions/personas.json`
- `public/index.html`
- `public/styles.css`
- `public/worlds/mulyon.json`
- `public/worlds/greenpoint-1984.json`
- `tests/companion.test.mjs`
- `STATUS.json`
- `README.md`
- `public/src/companion-context.js`
- `public/src/media-tracks.js`
- `tests/media-localization.test.mjs`
- `public/worlds/era/1980s/nyc/brooklyn/greenpoint.json`
- `public/src/spatial-descriptions.js`
- `tests/spatial-descriptions.test.mjs`
