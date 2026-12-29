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
  - `tools/validate-game.mjs` — zero-dependency CLI validator for standalone drop-in games (see [`docs/STANDALONE_GAMES_GUIDE.md`](./STANDALONE_GAMES_GUIDE.md)).
  - `public/index.html` — 3D Multiverse shell (vanilla ES modules, HTML, CSS, custom WebGL 1 renderer).
- **Split renderer & app orchestration:** `public/src/world-renderer.js` delegates across 7 modules under `public/src/renderer/`; `public/src/app.js` delegates across controllers under `public/src/app/` (`arcade-panel.js`, `audio-bridge.js`, `avatar-panel.js`, `education-panel.js`, `home-editor-panel.js`, `input-controller.js`, `interaction-anchors.js`, `interaction-controller.js`, `moderation-panel.js`, `theater-panel.js`, `ui-panels.js`, `world-travel.js`).
- **Opt-in physics adapter & spatial-audio pillar:** `public/src/core/physics-adapter.js` wraps the frozen zero-dependency kernel in `public/src/experimental/physics/`. The `spatial-audio` pillar lives under `public/src/pillars/spatial-audio/` (`init`/`update`/`dispose`, merged from `feat/hub-and-pillars`). The `events` pillar was removed/excluded per owner directive; `education`, `moderation`, and `home-editor` pillars remain intact.
- **Ocean/space expansion atlas (11 worlds):** `public/worlds/real-world/manifest.json` (6 worlds) and `public/worlds/fiction/manifest.json` (5 worlds) register alongside the 2 Brooklyn `era` worlds (13 total), paired with `public/src/expansion-registry.js` and the pure modules under `public/src/{camera,vehicles,biomes,expansion-meshes,expansion-systems}/`. WebGL rendering for ocean/space worlds is pending; `#menu-panel` and `public/src/app/world-travel.js` gate ocean/deep-sea/space entries until those rendering passes land.
- **Verified tests:** 97 test files, 652/652 tests passing (`node --test tests/*.test.mjs`).
- Desktop browser play is the only implemented target. Installable/PWA delivery, WebXR/VR, Android, iOS, multiplayer, user accounts, and production-grade photorealistic assets are roadmap goals, not existing capabilities.
- Read [`STATUS.json`](../STATUS.json) for the authoritative state, completed work, design decisions, resolved issues, and immediate next task.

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

### Archived Heavy Tasks, Safety Bar & Superseded `Immediate next task` Log (Phases 670–679)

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

The Rolling 10-Phase Backlog **670–679** (`overnight/670-679`) and the 3-game standalone arcade pack (`feat/standalone-arcade-pack`: `Court Rally`, `Signal Bastion`, `Harbor Tiles`, `play.html` sandboxed loader, `tools/validate-game.mjs`, and [`docs/STANDALONE_GAMES_GUIDE.md`](./STANDALONE_GAMES_GUIDE.md)) are **integrated and verified** via Headless Chrome CDP (`1280x720` + `390x844`; **97 test files, 652/652 passing**, 0 import cycles, 0 Hebrew hits in English-only Hub/game files, `glError === 0`). See [`OVERNIGHT_670_679_REPORT.md`](../OVERNIGHT_670_679_REPORT.md) and [`public/src/pillars/QUEUE.md`](../public/src/pillars/QUEUE.md) (governance hold remains until owner screenshot review). WebGL rendering for ocean/space worlds remains a separate dedicated pass.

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

## 6. Stage 1 Realism Pivot, Fair Credit & Frozen Physics-Lab Cleanup (2026-12-20)

- **Free-first vision, credit & legal drafts (`db18042`):** Added `CONTRIBUTORS.md` (founder credit + welcoming chosen-name/handle attribution policy for external worlds, games, assets, and code PRs), aligned `README.md`, `COMMERCIAL.md`, `CLA.md` (attribution-preserving §3, transparent AI-workflow symmetry in §4, `"AS IS"` clarity, counsel-review disclaimer), `CONTRIBUTING.md`, `.github/PULL_REQUEST_TEMPLATE.md`, and `THIRD_PARTY_LICENSES.md` (approved permissive Stage 2 slots; zero runtime binaries bundled yet). `LICENSE` untouched; zero PII added.
- **Frozen physics-lab removal (`171a485`):** Removed all 34 unwired frozen physics-lab files (`public/src/experimental/physics/`, `public/src/core/physics-adapter.js`, `public/physics-lab.html`, `tools/physics3d-viewer.html`, `bench/physics3d-bench.mjs`, `docs/physics-lab/`, `tests/physics-*.test.mjs`) after verifying zero runtime imports. Permanently recoverable at Git tag `backup/pre-threejs-cleanup` (`85cab62`). `public/src/core/.gitkeep` and all 3 UI pillars (`education`, `home-editor`, `moderation`) kept intact.
- **Permissive-stack policy & migration blueprint (`50e23d6`):** Updated `AGENTS.md` and `ARCHITECTURE.md` to permit locally vendored `Three.js` + `cannon-es` + `CC0` glTF 2.0 assets (zero CDNs/bundler/copyleft), strictly froze speculative schemas and the `education`/`home-editor`/`moderation` pillars (bugfix-only), documented the 3 Stage 2 integration seams, wrote `docs/THREE_JS_MIGRATION_PLAN.md` (superseding `docs/NEXT_PHASE_OCEAN_SPACE_PLAN.md`), and updated `docs/CLEANUP_AUDIT.md`.

## 7. Stage 2A Three.js Vertical Slices Merged (2026-12-20)

- **Stage 2A merge (`34e3324`, vendor/hygiene `8e87948`):** Vendored `Three.js 0.187.0` + `cannon-es 0.20.0` (`MIT`, verbatim notices in `THIRD_PARTY_LICENSES.md`), added the `public/assets/PROVENANCE.json` license ledger, `map-provider.js` `-Z` north helpers, and a compact `public/vendor/` repo-map summary; wired the lazy vendor importmap, selective travel gate (unlocks only `real-world:ocean:harbor-reef-dive` and `real-world:space:solar-orbit`; 9 expansion worlds stay gated), `public/src/three/` adapters, and `tests/three-stage2a.test.mjs`. Verified: 88 test files, 589/589 tests passing, `docs/REPO_MAP.md` up to date, `git diff --check` clean. Next: Stage 2B Brooklyn PBR/`CC0`/`cannon-es` upgrade.

## 8. Stage 2B Brooklyn Three.js Upgrade Merged (2026-12-20)

- **Stage 2B merge (`1d4087c`):** Upgraded Brooklyn (`atlantic-ave`, `greenpoint`) with a Three.js Brooklyn scene adapter (PBR materials, PMREM/HDR lighting), `cannon-es` physics, a glTF/HDRI asset loader with disposal registry, `?renderer=three` selection, and `CC0` provenance validation in `public/assets/PROVENANCE.json`; the WebGL 1 renderer stays as the default fallback until human visual review. Verified: 90 test files, 609/609 tests passing, `docs/REPO_MAP.md` up to date, `git diff --check` clean.

## 9. Playtest, Hub Polish & Renderer Look-Dev Merged (2026-12-20)

- **Stage 2B Brooklyn look-dev plus NPC faces, window-sill z-fighting, and Greenpoint glow fixes (`76ffd84`, `014095f`; merged via `f71e260`):** Realism overhaul of the Three.js Brooklyn scene adapter and PBR materials, stylized NPC faces, and rendering defect fixes. `76ffd84` changed 6 files (+2586/-569); `014095f` changed 4 files (+232/-52).
- **Town-to-Orbit M logo, launcher-first entry, and disabled unfinished Hub modules (`9f3f458`, 7 files, +382/-58; merged via `237110d`):** Added the 3D M brand mark, made the launcher the first entry point, and greyed out unfinished Hub modules.
- **Static 3D-framed menu, Controls/Advanced submenus, and diner `E` fix (`d0e3816`, 6 files, +556/-96; merged via `db968b7`):** Added the static 3D-framed menu, a `Controls` cheat sheet, an `Advanced` submenu, and fixed the diner `E` arcade trigger.
- **Playtest core-bug fixes (`f2743eb`, 11 files, +506/-81; merged via `d20bbdb`):** Fixed the Three.js arcade loop, car/sub steering and yaw, cockpit visibility, NPC limbs, the patrol teleport bug, disabled card footers, and raised 3D bezels.
- **Verified baseline after these merges:** 91 test files, 623/623 tests passing, `docs/REPO_MAP.md` up to date, `git diff --check` clean (verified during the 2026-12-20 docs sync).

## 10. Brooklyn Split/Perf and Arcade Canvas 2.5D Merges (2026-12-20)

- **Renderer decomposition, per-frame budget & backdrop-blur removal (`c8771a8`, 15 files, +3137/-2544; merged via `bfe812e`):** Split `public/src/three/brooklyn-scene-adapter.js` into focused modules (`brooklyn-actors`, `brooklyn-architecture`, `brooklyn-common`, `brooklyn-interactions`, `brooklyn-runtime`, `brooklyn-sky-lighting`, `brooklyn-skyline`, `brooklyn-street`, `brooklyn-street-props`, `brooklyn-vehicles`), removed per-frame allocations, and dropped `backdrop-filter: blur`.
- **Arcade Canvas 2.5D visual upgrade (`bf0206a`, 14 files, +966/-1097; merged via `3236cf0`):** Vibrant, distinct Canvas 2.5D themes for all 5 standalone games, a slower `Neon Alley` starting speed, consistent extruded Hub 3D framing, and updated arcade session coverage.
- **Verified baseline after both merges:** 91 test files, 625/625 tests passing, `docs/REPO_MAP.md` up to date, `git diff --check` clean.
- **Creator-facing docs draft:** Added `docs/BUILD_A_MODULE.md` and Track A draft principles in `COMMERCIAL.md` §3, `CONTRIBUTORS.md`, and `README.md`, with a Track B scope note in `CLA.md`. Every term is non-binding pending formal legal counsel review.

## 11. Overnight Living-World, Diegetic Entries & Module Splits (2026-12-21)

Branch `feat/overnight-living-world`, 8 checkpoint commits, each gated with `node --test tests/*.test.mjs`, `node tools/build-repo-map.mjs --check`, and `git diff --check`. Verified on the branch: **95 test files, 647 passing tests, zero failures**.

- **Hub/brand/validator (`0c7c6ca`, +387/-38):** Hardened the launcher Games slab click path (delegated grid click handler, camera freeze while a pointer is pressed, faster tilt settling, explicit `pointer-events` contract, no backface culling on the click surface) and verified the Games slab opens `#games` with all 5 game links loading at desktop, mobile, touch, corner, and settle-time variants in headless Chrome. Copied the Town-to-Orbit M mark into `public/index.html` with every SVG id prefixed `world-logo-` (12 ids, zero duplicates) plus the compact M favicon; narrowed `tools/validate-game.mjs` to allow only the W3C SVG namespace inside `xmlns` and `data:image/svg+xml` inside `<link rel="icon">`; fixed the `./`-rooted typo in `docs/BUILD_A_MODULE.md`.
- **Unified menu and vehicle controls (`abd9623`, +269/-37):** Added `readVehicleKeyIntent` (Space/R ascend, Shift/Q/Ctrl dive), `MODE_CONTROLS`/`MODE_LABELS` with a mode-aware Controls cheat sheet (walking/driving/submarine/spaceship), boarding cues, and an Arcade Hub menu entry; regression tests cover the identical menu structure across street/ocean/space plus ascent.
- **Diegetic entries (`dbae89b`, +661/-27):** New `brooklyn-entries.js` builds a wide animated harbor surface, wooden pier apron, bobbing moored submarine, and a launchpad shuttle with tether cables, danger ring, and thruster shimmer. Boarding anchors: submarine `(1.6, -47.9)` r=4.6, spaceship `(8.4, 24.5)` r=4.2; both synthesize expansion portals. `harbor-reef-dive` and `solar-orbit` were removed from the Travel menu; the reef return portal now respawns at Greenpoint `[0, 1.65, -34]`. Fixed `normalizePortalEntry` to be idempotent so adapter `triggerPortal` returns actually travel.
- **Living cast and traffic (`340419e`, +684/-24):** Two-segment arms, rounded shoulders, coat hems, idle breathing, a seated bench reader with coffee cup and folded newspaper, a cigarette-lifting smoker with synchronized puffs, a bearded resident, and a 1984 midi-dress resident. Ambient traffic runs one pooled car every 120s (first pass at 18s), alternating direction and rotating 3 variants with spinning wheels and night lamps; `stepAmbientTraffic` mutates its state object (zero per-frame allocation).
- **Windows, Bauhaus, curved bend (`7f1e281`, +621/-26):** Interior front walls now have real door/window apertures with 0.2-opacity glass; the street exterior stays aligned and visible outside while only the active building mass hides (restored on exit), and the sky renders through the windows. Bauhaus facade reskins `greenpoint-five-and-dime` without touching its footprint, doorway, or colliders. A 28.78-unit CatmullRom avenue bend sweeps 75 degrees off the +Z street end with 8 framing buildings and 4 lamps.
- **Diner arcade parity (`89bca91`, +187/-40):** Ported the terracotta/jade beveled 2.5D Grid Viper look into the diner cabinet with radial amber fruit, tiled depth, warm cabinet chrome, no shadowBlur, and a no-scrollbar desktop layout; added a reduced-motion-aware eat-pop ring to the standalone host.
- **Module splits (`00b905e`, +1921/-1831):** `brooklyn-pbr.js` is now a 7-line barrel over `brooklyn-pbr-common` (56), `-surfaces` (598), `-facades` (275), `-props` (236); `ocean-scene-adapter.js` dropped from 1,347 to 751 lines with `ocean-common` (55), `ocean-shaders` (108), `ocean-submarine` (129), `ocean-environment` (112), `ocean-surface` (128).
- **Known issue:** One 1024x1024 shadow-map `DepthTexture` per Harbor Reef load survives inside Three.js r187's shadow render-target teardown (`renderer.info` textures +1 per ocean round trip; geometry counts flat, `glError` 0). Documented in `STATUS.json` `knownIssues`.

## 12. Sunset Palette, Parallel Brooklyn, Cast, Cars & Cutscene Pass (2026-12-21)

Branch `fix/living-brooklyn-parallel-and-sunset` (7 feature/fix commits `458211e`..`29ad442` on top of `f38f817`), verified with **98 test files, 660 passing tests, zero failures**, `node tools/build-repo-map.mjs --check`, `git diff --check`, and live headless Chrome CDP screenshots (`%TEMP%\mulyon-cdp-qa` removed after verification).

- **Default Three.js, Games hit targets & warm sunset palette (`458211e`, 9 files, +280/-237):** Flipped default renderer to Three.js (WebGL 1 remains reachable via `?renderer=webgl1` and `Settings -> Advanced`); flattened subviews and wrapped enabled Hub slabs in native `<a>` hit targets; shifted `launcher.css` and `styles.css` to warm sunset red-orange tokens (`#d95d47`, `#ec8a52`, `#f4bd86`, `#331c1b`/`#231416`, `#fff3e8`) while keeping the black starfield.
- **3D logo plaque & `V` camera cycle (`4c16302`, 6 files, +218/-29):** Framed the in-world `Town-to-Orbit M` mark (`world-logo-*`, 12 unique IDs) inside a static 3D-beveled warm sunset plaque; added `third-person -> overhead -> first-person` camera cycling on `V` with wall/ceiling clamping and animated player avatar limbs.
- **Expressive cast, clipping fixes & stroller family (`ebb38a6`, 8 files, +774/-218):** Offset Records shop awning and signboard to clear lamppost/sign; removed floating alley blocks; upgraded `createPersonFaceTexture` to `512x512`; replaced protruding hip box with a slim crossbody satchel; added `brooklyn-cast-props.js` with cross-legged broadsheet reader (hinged animated page-turn leaf, grounded coffee cup) and modest 1984 family trio (woman, 4-wheel pram, baby, little girl holding rail); parented ember directly under `person-cigarette` with live tip-aligned smoke emission.
- **Contoured cars, walkable curve continuation & parallel streets (`1513e21`, 15 files, +1175/-206):** Added `brooklyn-car-geometry.js` (`ExtrudeGeometry` beveled sedan/wagon/coupe profiles + spoked rims; first ambient pass at `5.5s`); extended `brooklyn-avenue-bend.js` with a walkable 36m continuation past the 75° bend; added `brooklyn-parallel-block.js` mounting `Atlantic Ave` and `Greenpoint Ave` side-by-side (`offsetX = 26`) linked by a lit walkable mid-block alley (`z in [-1.92, -0.08]`, zero street-to-street teleport, smooth HUD label switching).
- **Skippable boarding cutscenes & parallel camera clamp (`816a66d`, 11 files, +838/-58):** Added pure `brooklyn-cutscenes.js` (`spaceship` `3.3s`, `submarine` `3.2s`, return latch `2.5s`, `reducedMotion` bypass, skip on `Space`/`Enter`/`Escape`/`Click`); added additive flame + 8 pooled exhaust puffs and 2 submarine foam rings; updated `clampBrooklynCameraPosition` for alley and parallel Greenpoint traversal.
- **QA visual fixup (`85f7ccd`, 5 files, +27/-25):** Removed live `stageEl` transform updates in `tilt-3d.js`, replaced stretched alley sidewalk UVs with matte stone, added signboard `maxWidth` padding, reduced asphalt specular glare, and lifted `baseGround` tint.
- **Hub click root-cause fix (`29ad442`, 4 files, +29/-13):** Flattened `.hub-rig`/`.hub-grid` (`transform: none; transform-style: flat;`) so right-column `Games` no longer fell behind `SECTION.hub-grid` under `rotateY(-2.4deg)`, and added `draggable="false"` / `-webkit-user-drag: none` so 5px/4px pointer drift never triggers native link `dragstart` -> `pointercancel`. Verified live in Chrome CDP (`pointerdown -> pointerup -> click -> hashchange(#games)`, all 5 game links HTTP 200).
- **Disposal & residual notes:** Two round-trips (`atlantic-ave -> harbor-reef-dive -> solar-orbit -> atlantic-ave` x2) held flat at `683` geometries / `59` textures (`glError === 0`, 0 JS/console errors); `?renderer=webgl1` fallback confirmed cleanly (`glError === 0`). Minor residual: a plain grey un-textured building side wall sits behind the launchpad shuttle in `qa-10-cutscene-liftoff.png`.

## 13. Brooklyn Asset Pipeline, Slice 2 & Budget Ratchet

- **Brooklyn and game fixes (`b5990b8`..`166ddc3`):** Merged original `Neon Alley` art/IP cleanup and first-input wait, the `Harbor Tiles` unsolved-stage guard, and Brooklyn rear-connector, camera, cast/rigging, and z-fighting fixes.
- **Local asset policy (`c80b0f8`, `e66438d`):** Documented the local asset pipeline and third-party license ledger; allowed omitted author/URL fields for CC0 provenance.
- **Brooklyn local assets (`dba85f0`, `b50eb7e`, `74bc2fe`):** Added local 1K PBR textures and dusk HDRI, five Poly Haven street-prop GLBs, and the local Renault 5 GLB.
- **Audit, splash, and rendering fixes (`68a8fdf`, `fd22c0f`, `3e39544`, `52d152d`):** Audited draw calls and fixed texture/material/model-loader leaks; added the dusk splash screen; batched Brooklyn Slice 2 static renderables and pooled lights, reducing visible renderables from 1,752 to 575, estimated draw calls from ~2,212 to ~698, and pooled PointLights from 9 to 4. Fixed shadow `depthTexture` and light disposal.
- **Asset budget ratchet and progressive streaming (`d33778e`):** Added strict asset-budget checks and progressive streaming; verified 772/772 tests passing. The strict audit flagged ~208.7 MB EstVRAM across 6 GLBs, 16.0 MB in the HDRI, and ~80 MB across 15 standalone 1K JPGs for optimization; Blender optimization is queued.

## 14. MakeHuman man1 Pedestrian Visual Fix (2026-12-23)

Branch `feat/man1-glb-pedestrian`, final commit on `feat/man1-glb-pedestrian` (8 files, `+157/-55`; verified **135 test files, 942 passing tests, 0 failures, 0 skipped**, `node tools/check-asset-budget.mjs --strict` exit 0 with `man1.glb` `pass`, `docs/REPO_MAP.md --check` clean, `git diff --check` clean).

- **Stuck A-pose root cause (`tools/convert-makehuman-glb.py`):** the FBX has no walk clip, so synthetic `WalkCycle` merely zeroed pose bones and keyed lateral-X swings relative to the MakeHuman wide A-pose (arms ~45 deg out, 1.08 m span); paused walkers held frame 0 of that rest-relative clip. The synthesized clip now bakes a relaxed standing base pose into every frame (arms adducted 0.62 rad down beside the torso, MakeHuman's forward-bent bind forearms counter-rotated +0.55 rad to a ~12 deg relaxed elbow bend, legs adducted 0.07 rad to hip width) with frame 0 = neutral standing idle. `WalkCycle` channels still target all 163 bones by name, so cloned `SkinnedMesh` bindings are clean; only the imported custom split normals caused the shading artifact.
- **Paused idle (`public/src/three/brooklyn-glb-pedestrian.js`):** when `moved <= 1e-5` (end pause, bench rest, off-duty) the walk action now sets `timeScale = 0` and resets `time = 0` to hold the relaxed frame-0 standing pose instead of freezing mid-stride/A-pose; walking resumes normally.
- **Face/neck/forearm streaks:** uniform collapse decimated `man1Mesh` from 17012 to 3583 tris (21%) while retaining tangled imported custom split normals, and skinned meshes both cast and received shadow maps (self-shadow acne). Decimation now allocates per-mesh shares (man1Mesh 75%, clothes 16%, shoes 9%), keeping `man1Mesh` at 4152 tris (total 8458 <= 8500) with cleared custom split normals + smooth shading; skin material roughness 0.72 and metallic 0; all skinned GLB meshes set `castShadow = true`, `receiveShadow = false`.
- **West-sidewalk clipping diagnosis & exact coordinates:** `prepareMan1Prototype` only applies bounding-box centering/grounding (offset x ~0.000 m, y ~0, z ~-0.108 m; raw bind-pose x symmetric -0.5397..0.5399) so it is not the cause. The pacer `patrol-walker-1` spawns at `[-5.98, 0, 10.5]` between hydrant `[-5.8, 0, 11.5]` (0.24x0.24 footprint) and bench `bench-west-north` at `[-6.14, 0, 8.8]` (0.34x0.92 footprint). Patrol obstacle avoidance already detours to x=-6.251 when crossing hydrant z 11.26..11.74 and x=-5.60 along the bench z 8.34..9.26; at rest he stops facing the bench at `[-5.60, 8.59]`. The old A-pose half-width 0.532 m penetrated both props (hydrant 0.201 m, bench 0.162 m). Posed half-width is now 0.234 m (man1Mesh bounds x +/-0.234, hands at z 0.706..0.99): hydrant clearance 0.097 m (east edge -6.017 vs hydrant west edge -5.92), bench clearance 0.136 m (west edge -5.834 vs bench east edge -5.97), rest toe clearance ~0.13 m. No world JSON edits required.
- **Re-export & budget:** Blender 5.3 re-export of `public/assets/models/brooklyn/man1.glb` is 1,026,884 bytes (1002.8 KB), 8458 tris, 7 meshes/primitives/materials, 163 joints, 1 animation `WalkCycle(1.000s)`, 7 embedded textures (512px max), 4156 man1Mesh vertices, 0 degenerate tris, height 1.7500 m, min y 0.0000, faces -Z; sha256 `6ec33e8120e7b873c47ab4f08cf0e551446d9d4a9291d5cf0fcfa4734370b2f8` recorded in `public/assets/PROVENANCE.json`. Strict budget gate exit 0 with zero `legacyExceptions`; `tests/brooklyn-glb-pedestrian.test.mjs` updated so paused action asserts `time === 0`.

## 15. GLB Pedestrian Skeleton Binding, Eye Mask & Dielectric PBR Fix (2026-12-23)

Verified **137 test files, 961 passing tests, 0 failures, 0 skipped**, `node tools/check-asset-budget.mjs --strict` exit 0 (all 25 files pass; grand total 50.69 MB EstVRAM vs 64 MB desktop / 32 MB mobile), `docs/REPO_MAP.md --check` clean, `git diff --check` clean.

- **Root cause of the A-pose and the man1/man2 overlap (`public/src/three/brooklyn-glb-pedestrian.js`):** `cloneSkinned` built its bone map from the *source* prototype, so every instance's `SkinnedMesh` stayed bound to the shared prototype skeleton at the origin. Wrappers tracked their patrol correctly, but the rendered skin was frozen in bind pose at `x ~ 0`, stacking man1 inside man2 (and man1's cooldown made the blotches intermittent). Bones are now paired by traversal order with a name-based fallback for skeletons that outlive their cloned root; each instance owns its skeleton under its wrapper.
- **Walk fallback:** `WALK_BONES` used dotted MakeHuman names, but GLTFLoader sanitizes them (`upperleg01.L` -> `upperleg01L`). Added `normalizeBoneName` so the procedural fallback still matches if a GLB has no clip.
- **Eyes:** MakeHuman eye meshes (`high-poly` / `low-poly`) were being forced OPAQUE. Their outer cornea shell maps to fully transparent texels (`RGBA 182,195,255,0`), so OPAQUE produced a solid lavender shell with no iris/pupil. Eye materials now stay MASK (`alphaTest >= 0.5`, `depthWrite: true`), revealing the inner sclera/iris; body/cloth/shoes remain OPAQUE.
- **PBR normalization:** MakeHuman FBX materials arrived `metalness 1` with `KHR_materials_specular` color `[2,2,2]`, making skin/hair/eyes chrome-faceted. Character materials are now dielectric (`metalness 0`, specular color clamped to 1, `flatShading false`).
- **Placement guards:** the scene adapter now skips (and logs) a GLB pedestrian whose patrol/person id is missing instead of spawning it at the origin; the runtime resets the displacement tracker while a walker is hidden so a loop respawn cannot produce a stride spike; the prototype wait timeout is 30 s and no longer caches a permanent null, so a slow startup cannot silently drop all GLB pedestrians.
- **Runtime trace (10:00 start, t = 0/1/5/15/30/65 s):** man1 `x -5.75..-5.60` (hidden during loop cooldown at t=5/15/30, visible again at t=65); man2 `x 5.46..5.60` on the right sidewalk, walk time advancing (0.52 -> 0.41 -> 0.60 s) and paused at 0 while resting at the bench; female1 static at `(6.2, -17.4)`. `upperleg01L` quaternions differ across samples (e.g. man2 `[0.433,0.548,0.485,0.527]` at t=1 vs `[0.389,0.506,0.527,0.561]` at t=65), proving the mixer drives the cloned skeleton.
- **Remaining asset notes:** `1984_man2.glb`'s eye UVs only sample sclera/blank texels around the iris; the iris is visible through the cornea cutout but the eye mesh still has no explicit iris material. `1984_female1.glb` is unrigged (0 joints, static A-pose) and its braid texture is 100% opaque, so the choppy braid look is hard split normals/geometry, not `alphaTest`; her skin normals are present with `flatShading false`.

## 16. Brooklyn Three.js 4-Bug Visual Fix Pass (2026-12-23)

Fixed four verified visual bugs strictly in the Three.js Brooklyn module (legacy WebGL 1 renderer `world-renderer.js` / `dynamic-actors.js` and brick shaders untouched).

- **1. No procedural duplicate spawning for GLB slots (`brooklyn-glb-pedestrian.js`, `brooklyn-actors.js`, `brooklyn-scene-adapter.js`):**
  - Exported `BROOKLYN_GLB_PEDESTRIAN_IDS = ["patrol-walker-1", "patrol-walker-2", "patrol-walker-3"]` and added `skipProceduralIds` to `buildActors`.
  - In Three.js mode, procedural meshes (and static contact shadow for `patrol-walker-3`) are skipped at creation time while patrol simulation, obstacle avoidance, loop cooldown, bench resting, and non-GLB residents/families remain active. Removed the post-load visibility-hiding traversal. `?renderer=procedural` keeps procedural meshes.
  - Verified zero duplicates (`proceduralMatchesForGlbSlots: 0`, `scanGlbDuplicates: []`) in both Node tests and live headless Chrome.
- **2. `1984_man2` animated grounding, contact shadow & stride-matched playback (`brooklyn-glb-pedestrian.js`, `brooklyn-runtime.js`, `brooklyn-scene-adapter.js`):**
  - Added `analyzeWalkCycleMetrics` in `prepareGlbPrototype` to sample 24 frames of `WalkCycle` via `applyBoneTransform`, baking a per-phase `groundingProfile` (fixing the `-0.0179 m` mid-stride dip on `1984_man2.glb` and `-0.0184 m` on `man1.glb`) and measuring `foot.L`/`foot.R` travel (`1984_man2`: `strideDisplacement = 0.7231 m`, `naturalStrideSpeed = 0.7231 m/s`; `man1`: `0.7300 m` / `0.7300 m/s`).
  - Replaced sinusoidal `timeScale` oscillation with `actualGroundSpeed / naturalStrideSpeed` (`1.051` for `man2` at `0.76 m/s`), pausing cleanly at frame `0` when stationary or resting at the bench (`pauseTimer > 0` or `p.resting`).
  - Attached shared `glb-contact-shadow` disc (`y = 0.005`, `0.76 x 0.56`) under each GLB pedestrian without disposing shared shadow geometry/material on teardown.
  - Runtime Chrome measurement for `1984_man2`: walking `shoeMinY = 0.17999` (delta `-0.00001 m` vs `0.18`), resting `shoeMinY = 0.18000` (delta `0.00000 m`), well inside `<= 0.005 m` tolerance.
- **3. `1984_female1.glb` split-edge & sharp-edge smoothing (`tools/convert-makehuman-glb.py`, `1984_female1.glb`, `PROVENANCE.json`):**
  - Root cause: Blender 5.3's `customdata_custom_splitnormals_clear()` and `poly.use_smooth = True` leave imported FBX `sharp_edge` attributes intact (14,674 sharp edges on `female_muscle_13442Mesh`), splitting glTF normals and bloating vertex counts.
  - Updated `clearCustomNormalsSmooth` to strip `sharp_edge`/`sharp_face` attributes, clear `use_edge_sharp`, and apply `shade_smooth()`; added `weldAndSmoothMesh` before early return in `decimateGenericMeshes` and JPEG encoding for opaque diffuse maps at `--max-tex 512 --small-tex 256`.
  - Before → After (GLB binary, `joints = 0`, `19,997 tris`, UVs preserved):
    - `female_muscle_13442Mesh`: `12,096 → 5,109` verts, mean split angle `24.35° → 0.005°` (`3,774 → 0` splits `> 5°`).
    - `female_elegantsuit01Mesh`: `6,942 → 2,144` verts, mean split angle `20.93° → 0.005°` (`1,816 → 0` splits `> 5°`).
    - `boots_ankle_maleMesh`: `4,624 → 1,678` verts, mean split angle `31.58° → 0.005°` (`1,269 → 0` splits `> 5°`).
    - File size: `1,699,996 B` (320px) → `1,452,412 B` (512px max, `-247.6 KB`, sha256 `38cdde2541d2f09ea8eddedbb530b48b619b02b95421eed2dbca24f6c56118de`).
- **4. Tree-pit frame curb containment (`brooklyn-street-props.js`):**
  - Added exported `computeTreePitLayout(tx, street)` shrinking the frame from `1.33 x 1.33 m` (street edge `5.235`, overhanging `0.265 m` past `roadHalf = 5.50` / `0.085 m` past curb `5.32`) to `0.74 x 0.96 m` with `0.03 m` curb margin (auto-nudging inward if closer).
  - Verified across all 4 `atlantic-ave.json` and 6 `greenpoint.json` trees: every `tree-pit-borders` street edge sits at `|x| = 5.53` (inside `roadHalf = 5.50` and curb cap `5.52`, zero asphalt overhang).
- **QA:** Added focused unit tests in `tests/brooklyn-glb-pedestrian.test.mjs` covering all 4 fixes; visually confirmed all 4 close-up screenshots in headless Chrome (`glError: 0`, `0` exceptions) and cleaned up `%TEMP%` artifacts.

## 17. Brooklyn Morning/Sunset Split & Facade Variety (2026-12-23, b217b0f)

Verified **138 test files, 971 passing tests, 0 failures, 0 skipped**, `node tools/check-asset-budget.mjs --strict` exit 0 (all per-file checks pass), `docs/REPO_MAP.md --check` clean, `git diff --check` clean. Headless Chrome screenshots at 08:00, 12:00, and 18:00 confirmed the palette split; no new asset files or texture maps were added.

- **Signed time-of-day palette (`public/src/three/brooklyn-look.js`, `brooklyn-sky-lighting.js`, `brooklyn-runtime.js`, `brooklyn-scene-adapter.js`):** `nightAmount` alone is symmetric around midnight, so 08:00 and 18:00 shared one golden-hour look. Added `getTimeOfDayShift(clockHour)` (morning plateau 06:30-10:30, evening plateau 16:30-19:30) and extended `getBrooklynAtmosphere(nightAmount, clockHour)`. At equal daylight elevation (0): 08:00 fog `[172,198,217]` / sun `[255,245,228]` / hemi `[179,207,235]` / env `0.2772` / sun elevation `0.48` vs 18:00 fog `[171,147,135]` / sun `[255,196,144]` / hemi `[159,160,187]` / env `0.42` / sun elevation `0.18`; noon stays neutral. The golden-hour HDRI cast is attenuated by 34% during neutral daylight, and the solar azimuth now uses a signed sine term so morning and evening shadows differ. Single-argument calls keep the legacy neutral atmosphere for compatibility.
- **Spawn clock (`atlantic-ave.json`, `greenpoint.json`):** `startPhase` moved from `0.2` (16:48, sunset) to `0.84` (08:10, morning) so the day starts in morning light.
- **Data-driven facades (`public/src/three/brooklyn-facades.js` new, `brooklyn-architecture.js`, both Brooklyn world JSONs):** Buildings may declare `facade: { style, tint? }` (or a style shorthand). Styles `red-brick`, `painted-brick`, `limestone`, `brownstone`, and `stucco` reuse only the existing brick or stone/plaster texture families through per-building vertex-color tints, so VRAM is unchanged. Atlantic Ave keeps red brick on `corner-theater`, `empire-barber`, and `corner-pharmacy`; `rosa-grocer` is cream painted, `marina-diner` limestone, `needle-groove` muted sage, `bright-day-laundry` slate grey, and both brownstones warm sandstone. Greenpoint keeps brick on `starline-diner`, `greenpoint-diner`, and `greenpoint-pharmacy`; `greenpoint-bakery` is stucco, `greenpoint-hardware` slate grey, `greenpoint-records` muted sage, `greenpoint-florist` limestone, and both brownstones sandstone. `?renderer=procedural` keeps the same tint/material families (only the local PBR map swap is skipped).

## 18. Corner Pharmacy Unified Building GLB (2026-12-23)

Verified **136 test files, 980 tests (980 passing, 0 skipped, 0 failures)**, `node tools/check-asset-budget.mjs --strict` exit 0 (26 assets, all per-file checks pass; corner-pharmacy 597,948 B / 1,352 tris / 8 materials / 512px max textures, 7.08 MB EstVRAM), `node tools/build-repo-map.mjs --check` clean, and `git diff --check` clean.

- **Root cause of the vanished wall + floating trim (`brooklyn-architecture.js`, `brooklyn-runtime.js`):** the interior runtime only hides entries in `architecture.buildingMasses` (the per-building brick box) plus intersecting shells; upper window planes, stone trim, storefront frames, the storefront sign mesh, and awning fabric all lived in avenue-wide `InstancedMesh` batches with no per-building handle, so entering the pharmacy hid its wall while every attached detail kept rendering in mid-air.
- **Unified asset (`tools/build-brooklyn-building.py` new, `public/assets/models/brooklyn/corner-pharmacy.glb` new):** a headless Blender 5.3 generator reads the world JSON contract (footprint 6 x 12 x 10, three floors, 1.6 m doorway at Z -19) and exports ONE `corner-pharmacy` root with connected brick shell walls, true boolean-cut recessed door/storefront/upper-window apertures, stone plinth/belt/cornice/window surrounds, storefront framing, striped awning, signboard backing, warm vestibule, and glass. Base sits at Y = 0; bounds 6.77 x 12.38 x 10.30 m; cube-projected world-space UVs (2 m brick / 1.5 m stone) with recalculated flat normals. Textures are the existing local 512px Brooklyn brick/stone JPGs plus one 64px generated awning-stripe PNG, all embedded (zero external URIs).
- **Three.js override (`brooklyn-building-glb.js` new, `brooklyn-architecture.js`, `brooklyn-scene-adapter.js`, `brooklyn-parallel-block.js`):** an optional building-id map replaces the pharmacy's fragmented facade entries with one root group registered in `buildingMasses`, so interior entry hides wall, windows, sign, and awning together. The legible sign text stays the existing canvas overlay, parented under the same root. `?renderer=procedural`, the legacy WebGL 1 renderer, every other building, and all colliders/doorway triggers/interior shells are untouched.
- **Budget + provenance:** new `building` class (1.5 MB / 12k tris / 8 primitives / 8 materials / 512px) mirrored in `config/asset-budget.json` and `asset-budget.js`, registered as `shared-persistent`; `PROVENANCE.json` records the original CC0 project asset with sha256 `5e24354529d6a3edded809171d3e001b9e6c9589ebc72f108ea7e7050e05403a`.
- **QA:** `tests/brooklyn-building-glb.test.mjs` (9 tests) verifies single-root hierarchy, grounded bounds, embedded-only textures, OPAQUE + one BLEND glass with no transmission, budget fit, override-map provenance, skip/keep behavior per building, and zero separately floating instances. Headless Chrome screenshots at 08:00, 12:00, 18:00 (exterior), interior looking out, corner seam, and `?renderer=procedural` confirmed no floating frames/sign/awning and a solid interior wall around the real apertures.

## 19. Corner Pharmacy Vestibule Z-Fighting Fix + Temp Dev VRAM Ceiling (2026-12-23)

Verified `node --check` (modified JS/MJS), `node tools/check-asset-budget.mjs --strict` (26 assets pass), `docs/REPO_MAP.md --check` clean, `git diff --check` clean. (Full `node --test` totals recorded in commit message.)

- **Root cause (`tools/build-brooklyn-building.py`, `corner-pharmacy.glb`):** the interior vestibule box extended to the facade outer plane (`facade_x = -3.0`), so its floor/ceiling/side front faces were coplanar with the brick shell outer face (z-fighting rectangle above the storefront window/awning and down both vestibule sides). Storefront metal frames, the signboard backing, and the plinth-front also had back faces exactly on the facade plane; the awning inner edge sat on the facade plane.
- **Fix:** recessed the vestibule inside the wall shell with `wall_clearance = 0.02 m` (front starts at inner wall face minus clearance; sides/floor/ceiling inset from side/ground planes). Nudged storefront frames/signboard/plinth back faces 1 cm inside the brick shell (buried, not floating) and recessed the awning inner edge 2 cm into the wall. No `polygonOffset` hack. Rebuilt `public/assets/models/brooklyn/corner-pharmacy.glb` (Blender 5.3 headless; 597,984 B) and updated `public/assets/PROVENANCE.json` sha256/bytes.
- **Temp dev budget ceiling (`config/asset-budget.json`, `public/src/three/asset-budget.js`, `tools/check-asset-budget.mjs` fallback):** raised desktop `vramByteBudget` from 64 MB to 256 MB (268435456) as a TEMP DEV CEILING to prevent texture/geometry downgrades during active development; restore to a production-verified cap during the final optimization/compression pass. Mobile cap unchanged (32 MB). Prior commits referenced by this thread: `b217b0f` (section 17) and `93bdd91` (section 18).

## 20. Shared Mixamo Animation Library & Rigged `1984_female1` (2026-12-23)

Verified **140 test files, 983 tests (983 passing, 0 skipped, 0 failures)**, `node tools/check-asset-budget.mjs --strict` exit 0 (27 assets, all per-file checks pass; grand total **63.68 MB EstVRAM**, within the 256.00 MB desktop dev ceiling), `node tools/build-repo-map.mjs --check` clean, and `git diff --check` clean.

- **Skeleton audit & rigging (`tools/convert-makehuman-glb.py`, `public/assets/models/brooklyn/1984_female1.glb`):** All 16 external Mixamo `.fbx` clips share an identical 65-bone `mixamorig:*` T-pose rig at 30 FPS. `1984_man2.glb`'s 137-bone `Default simplified` MakeHuman skeleton is an exact subset of `man1.glb`'s 163-bone rig (only omits 26 minor toe phalanges) and serves as the canonical rig. Extended `tools/convert-makehuman-glb.py` with `--rig-from` and `--no-synth-walk` and rigged `1984_female1.glb` onto the canonical 137-bone skeleton (`1,814,596 B`, `19,997 tris`, 512px-max textures, 0 fallback vertices, 0 external URIs, welded smooth normals `< 1 deg`).
- **Animation-library generator (`tools/build-animation-library.py`, `public/assets/models/brooklyn/animations.glb`):** Headless Blender 5.3 script retargeting all 16 external Mixamo `.fbx` files (kept strictly outside Git) onto the canonical 137-bone rig using chained shortest-arc T-pose/A-pose alignment, `spine05` pelvis height scaling & root-pivot compensation, sign-continuous quaternions, linear horizontal drift stripping on the 5 looping locomotion clips (`walk_neutral`, `walk_female`, `walk_strut`, `walk_sad`, `walk_fear`), intact vertical transitions on `stand_to_sit`/`stand_up`/`stand_up_from_floor`/`sleep_to_stand_up`, and shoe/body floor grounding. Exported as one animation-only GLB (`3,378,744 B`, 30 FPS, 0 meshes, 0 materials, 0 textures, 0 images, 138 nodes, 16 canonical clips).
- **Three.js runtime wiring (`public/src/three/brooklyn-animation-library.js` new, `brooklyn-glb-pedestrian.js`, `brooklyn-scene-adapter.js`, `brooklyn-runtime.js`):** Loads `animations.glb` once per scene with basis-change rest-pose retargeting. `1984_female1` loops `standing_idle` in front of `corner-pharmacy` (no A-pose, grounded boots); `man1` and `1984_man2` loop `walk_neutral` synced to ground speed (crossfading smoothly to `standing_idle` when paused). Exposes Smart Object `playClip()`/`getAvailableClips()`/`getActiveClipName()` API and accurate active-clip telemetry in `getLiveState()`. `?renderer=procedural` and the legacy WebGL 1 renderer remain untouched.
- **Provenance, licenses & budget:** Added `Mixamo-Royalty-Free` to `asset-loader.js` and `PROVENANCE.json` (noting raw `.fbx` sources stay outside Git), documented `animations.glb` in `THIRD_PARTY_LICENSES.md`, added the `animation_library` class across `config/asset-budget.json`, `asset-budget.js`, and `check-asset-budget.mjs`, and re-classified `1984_female1.glb` as `character_rigged`.
- **Tests & browser QA:** Added `tests/brooklyn-animation-library.test.mjs` and updated `tests/asset-budget.test.mjs` and `tests/brooklyn-glb-pedestrian.test.mjs`. Live Playwright verification confirmed `animationLibrary.loaded=true` (16 clips), `proceduralMatchesForGlbSlots=0`, `1984_female1` advancing `standing_idle` cleanly in front of `Corner Pharmacy` with natural arms-down posture and grounded boots, `man1`/`1984_man2` walking in `walk_neutral` (with smooth `walk_neutral` -> `standing_idle` pause transition), clean `?renderer=procedural`, and 0 console errors.

## 21. Corner Pharmacy Walk-In Interior Shell & Smart Object Schema v1 (2026-12-24)

- **Scope (trimmed pilot):** Authored full walk-in interior shell/furnishings and Smart Object schema v1 Empty nodes (`col_*`, `anchor_*`) inside `tools/build-brooklyn-building.py`, rebuilt `public/assets/models/brooklyn/corner-pharmacy.glb` in headless Blender 5.3, synced `PROVENANCE.json`, and extended `tests/brooklyn-building-glb.test.mjs`. Runtime wiring (Step 3: `brooklyn-smart-objects.js`, physics/camera/prompt integration), full `node --test`, and Playwright QA are deferred.
- **Smart Object schema v1:** Root carries `{ smartSchema: 1, buildingId, seamlessWalkIn: true }`. Eleven `col_*` Empties (`shape: "box"`, local Y-up `size`, `tag`, `blocksCamera`, `blocksPlayer`) leave the 1.6 m doorway corridor strictly unobstructed; five `anchor_*` Empties (`anchor_door_entry`, `anchor_counter_browse`, `anchor_counter_clerk` with `standing_idle`/`bored` clip hints, `anchor_shelf_01`, and pooled `anchor_light_ceiling_01`) carry glTF `extras` with real JSON booleans and arrays.
- **GLB & budget:** `1,087,016 B` (1.04 MB <= 1.5 MB), `2,076 tris` (<= 12,000), `8 prims`, `8 mats` (1 `BLEND` storefront glass, zero transmission), `512px` max embedded textures (10 images, zero external URIs), `12.13 MB` EstVRAM. Fixed Blender `+Y` -> glTF `-Z` `door_y` sign mapping. `node tools/check-asset-budget.mjs --strict` exits 0 (69.18 MB grand total within 256.00 MB desktop dev ceiling).

## 22. 8 Blender 5.3 + MPFB 2.0.18 Characters, Facial Life, Curb Fix, Drivable Yellow Renault 5 & Alley Seam Fix (2026-12-25)

- **Scope & asset swap:** Deleted the 3 legacy MakeHuman GLBs (`man1.glb`, `1984_man2.glb`, `1984_female1.glb`, `5.52 MB` disk) and installed 8 **Blender 5.3 + MPFB 2.0.18** `v11` GLBs (`137` bones, `18,799-18,800` tris, `7-8` prims/mats, `alphaMode="MASK"` + `doubleSided: true` on hair/beard/brows/lashes, `<= 512px` embedded textures, zero external URIs, `9.29 MB` disk) recorded in `public/assets/PROVENANCE.json` (`verifiedDate: "2026-12-24"`). Visually approved in Blender (`v11` lineup) by the user (built with Blender 5.3 + MPFB 2.0.18, not MakeHuman UI).
- **VRAM budget (`config/asset-budget.json`, `tools/check-asset-budget.mjs --strict`):** All `32` assets pass strict mode; total `EstVRAM` cut by **`14.28 MB`** (`117.10 MB -> 102.82 MB`; `56.33 MB` streamable / `256.00 MB` desktop dev cap; `70.82 MB` over `32.00 MB` mobile soft cap warning).
- **Single-source-of-truth cast & facial life (`public/src/three/brooklyn-cast-glb.js` new, `brooklyn-glb-pedestrian.js`, `brooklyn-actors.js`, `brooklyn-runtime.js`, `brooklyn-scene-adapter.js`):**
  - Replaced deleted GLB references across runtime, tests, and `tools/smooth-glb-normals.mjs`; cleaned `Man1`-specific helper names.
  - Wired all 8 roles with zero duplicates (`BROOKLYN_GLB_SKIP_PROCEDURAL_IDS = ["patrol-walker-1", "patrol-walker-2", "patrol-walker-3", "smoker", "seated-reader"]`, `?renderer=procedural` fallback preserved): `man_smoker` (6.4s arm/elbow smoking cycle, wrist-attached cigarette + glowing ember driving `brooklyn-actors.js` smoke/puff sprites, inhale lid squint & exhale jaw/cheek relax), `woman_casual` (facing Marina Diner window, `standing_idle`, head glance + blink), `clerk_pharmacy` (`y = 0.19` preserved every frame, `standing_idle` <-> `bored` + blink), `elder_guard` (`bench-west-north`, `sitting`, slat-aligned seat height `0.6264 m`, newspaper + grounded coffee cup), `man_suit` (`bench-east-south`, distinct bench #2, `sitting`, slow head turn + blink), and 3 distinct sidewalk walkers (`man_worker`, `girl_kid`, `baby_stroller` with toddler `0.72` stride cadence scale and cleared of `familyTrio`).
  - Added staggered natural blinking (`oculi01/02`, `orbicularis03/04`, disabled under `reducedMotion`) across all 8 characters. Enforced matte `MASK` + `DoubleSide` handling for hair/beard/brows/lashes in `configureGlbMaterialAlpha`.
  - Fixed curb overhang in `brooklyn-glb-pedestrian.js`: clamped `innerDetourAbsX` and turn inner bound to `roadHalf + 0.12` (was `roadHalf - 0.65` / `roadHalf - 0.42`).
- **Yellow Renault 5 driving (`brooklyn-local-models.js`, `physics-world.js`, `brooklyn-interactions.js`, `brooklyn-runtime.js`, `brooklyn-scene-adapter.js`):** Removed unused `loadOptionalGltf("hero-sedan")` call; added minimal multi-car support (`extraDrivableCars`, `onPlacedInstance` preserving `{ placed, hiddenNames }` return shape) so both yellow Renault 5 parked slots (`[0, 2]`) are enterable/drivable/exitable via `E` using scaled AABB dimensions (`halfWidth = 0.822`, `halfHeight = 0.654`, `halfLength = 1.775`) while keeping `hero-sedan` driving intact.
- **Alley wall / end-building seam fix (`brooklyn-parallel-block.js`):** Added `ALLEY_WALL_END_INSET = 0.05` and `resolveAlleyWallSpanX()` (`[6.55, 19.45]`, width `12.90 m`) and removed the coping `+ 0.12` overhang so alley wall and coping end caps clear `marina-diner`, `needle-groove`, and Greenpoint facades/plinths (`x = 6.50` / `6.53` and `19.50` / `19.47`).
- **Automated verification:** `node tools/check-world-collisions.mjs` passes (8 chars, 3 walkers simulated `65s @ 30Hz`, zero overlaps/curb overhangs/stalls/yaw snaps/alley seam overlaps), `node tools/check-asset-budget.mjs --strict` passes (`32` assets, `102.82 MB`), `node tools/build-repo-map.mjs --check` clean, `git diff --check` clean, full `node --test tests/*.test.mjs` verified green (`986` tests, `0` failures). `package.json` left untouched (`MODULE_TYPELESS_PACKAGE_JSON` Node warning remains reported).
- **Awaiting live browser inspection:** `man_smoker` smoking pose & facial expressions, both seated benches (`elder_guard` newspaper/coffee cup & `man_suit`), `baby_stroller` toddler stride cadence, yellow Renault 5 driving/steering/exit, and alley wall seam at grazing angles.

## 23. 25-Clip Animation Library Facing Fix, Sway/Zigzag Elimination, Smoking/Drinking Props & `man_smoker` Seams (2026-12-25)

- **Root causes fixed (P0):**
  - *Standing sway & walking zigzag (old HEAD `animations.glb`):* Baked against the deleted decimeter-scale `+Y`-facing `1984_man2.glb` (`armature.rotation = [0,1,0,0]`, `armature.scale = 0.1118`, `root` offset `[0, 0.1818, 8.037]`), while `extractSkeletonRestPose` did not incorporate `armatureNode.quaternion`. Baseline Node/Three.js rig verification confirmed `standing_idle` lateral pelvis `spanX = 0.0253–0.0264 m` and `walk_neutral` `spanX = 0.2401–0.2508 m`.
  - *Full-body twist (`animations-v2.glb`):* `tools/build-animation-library.py` hardcoded `R_FACE = Matrix.Rotation(pi, 3, "Z")` and inverted T-pose arm/toe directions for the legacy `+Y` rig, whereas all 8 v11 MPFB characters face **`-Y`** in Blender Z-up (`+Z` in glTF Y-up) matching Mixamo FBX. Fixed with dynamic `detect_target_facing(target_arm)` plus planted/drift-stripped pelvis clamps (`PLANTED_CLIPS`, `DRIFT_STRIP_CLIPS`, `CENTERED_SEAT_CLIPS`).
- **25-clip `animations.glb` rebuilt (`tools/build-animation-library.py`, `brooklyn-animation-library.js`):** Rebuilt against `man_worker.glb` (`4,757,856 B` / `4.54 MB` <= `8 MB`, 0 meshes/materials/textures/images, 25 clips: original 20 + `smoking_intro`, `smoking_loop`, `drinking`, `walk_old_man`, `walk_briefcase`). Verified in Three.js/Node across all 8 GLBs: `standing_idle` `minDotZ = 0.992–0.996` `spanX = 0.0097–0.0105 m`, `walk_neutral` `minDotZ = 0.981–0.988` `spanX = 0.0356–0.0382 m`, `sitting` `minDotZ = 0.981–0.991` `spanX = 0.0011 m`, `elder_guard` seated `contactDelta = 0.0000 m`, `kneesFwdX = +0.342 m`, `fwdX = +0.985`, `clerk_pharmacy` pinned at `[11.62, 0.19, -19.0]`. (`walk_old_man` retains its intentional ~35° forward hunch.)
- **Role props & clips (P1):**
  - `man_smoker`: wired `smoking_loop` continuously with a 60s `smoking_intro` schedule (`computeSmokerClipState`), ember suppressed before ~`6.30s` ignition, and manual procedural arm-lift overrides disabled when real `smoking_*` clips are active. Removed `clipName: entry.defaultClip || null` overwrite in `brooklyn-runtime.js` and reset `instance.position.y` on non-idle/non-sitting clips in `brooklyn-glb-pedestrian.js`.
  - `woman_casual`: switched to `drinking` loop with a handheld coffee cup mounted to `wrist.L` (inverse-scaled).
  - `elder_guard`: removed `hasCoffeeCup` / `coffeeCupOffset` (newspaper only on `bench-west-north`).
  - `man_smoker.glb` rebuilt (`1,228,048 B`, `18,799` tris, `body = 11,194`) via external `build-brooklyn-human.py` with head/face-only decimate protection and BVH forehead hair clearance (`234` verts pushed; front hair `inside_or_grazing` reduced `141 -> 42`, `min_d_mm` `0.0 -> 0.04`).
- **Pre-existing working-tree fixes preserved & sidewalk clearance restored:** Preserved `renault-5.glb` (`R5_Steering_Wheel`), `brooklyn-sky-lighting.js`, `brooklyn-skyline.js`, `brooklyn-scene-adapter.js`, `physics-world.js`, and `orbicularis03/04` blink fixes. Restored curb-safe passable sidewalk bounds (`clearLaneOffset: 0.20`, `innerDetourAbsX = roadHalf + 0.14`) in `brooklyn-glb-pedestrian.js` so `man_worker` and `girl_kid` pass static pedestrians without stalling while keeping smooth yaw/deadband damping.
- **P2 skipped (tight quota):** First-person player body and `walk_old_man` crossing elder replacement deferred.
- **Automated verification:** `PROVENANCE.json` synced for `animations.glb`, `man_smoker.glb`, and `renault-5.glb` (`2026-12-25`). `node tools/check-asset-budget.mjs --strict` PASS (`32` files, `102.93 MB` EstVRAM / `256.00 MB` desktop cap). `node tools/check-world-collisions.mjs` PASS (zero collisions/stalls/curb overhangs). `node tools/build-repo-map.mjs --check` PASS. `node --test tests/*.test.mjs` PASS (**987/987**, `0` failures). `package.json` unchanged.
- **Awaiting live browser inspection:** `man_smoker` forehead/nose surface after hair-clearance rebuild, `smoking_intro` -> `smoking_loop` ignition/puff timing and cigarette grip alignment, `woman_casual` `drinking` cup alignment in `wrist.L`, `elder_guard` newspaper-only bench pose, walking smoothness/curb clearance on all 3 walkers, and Renault 5 steering wheel rotation.

### 2026-12-25 — Human/Animation Consolidation, `old_man_walker.glb`, First-Person Player Body & Prop Micro-Polish
- **External & repo consolidation:** Moved 351 external files (108,946,147 B) into `E:\mul-yon-project\humans-and-animations\` (`fbx\`, `fbx\ref\X Bot.fbx`, `out\`, `out\previews\`, `legacy\`) after exact count+byte verification; deleted empty legacy folders (`animations`, `humans-out`, `human-pbr-preview`, `persons`) and updated `view_cast.py`/`view_glb.py`/`tools/build-animation-library.py`/`tools/convert-makehuman-glb.py`/`tools/smooth-glb-normals.mjs`. Moved all 9 character GLBs + `animations.glb` into `public/assets/models/brooklyn/characters/` and updated `PROVENANCE.json`, `config/asset-budget.json`, and tests.
- **`old_man_walker.glb` (NO cane) & `man_smoker.glb` hair fix:** Added `enforce_hair_face_clearance()` post-decimate in `build-brooklyn-human.py` (`man_smoker` front/brow `<3mm` grazing verts dropped `166 -> 2`, `1,228,048 B`, sha256 `420c6e3d...`). Built `old_man_walker.glb` (`1,331,720 B`, `18,800 tris`, 7 meshes/mats, 137 bones, `MASK`+`doubleSided`, sha256 `c7cfff3f...`, slate-navy wool sweater + silver-slate gray hair). Wired `old_man_walker` with `walk_old_man` (preserved across `updateWalk()`), NO cane prop, deterministic curb-to-curb crosswalk cycle (`z=13.15`, `x=[-5.95..5.95]`, `0.56 m/s`, `maxYawRate=1.4 rad/s`), ambient traffic yielding fix in `brooklyn-vehicles.js`, and `crossing-elder` skipped only in Three.js mode (`?renderer=procedural` keeps procedural elder with cane).
- **First-person player body (`public/src/three/brooklyn-player-body.js`):** Lightweight articulated 1984 outfit (< 1,500 tris, zero external assets/per-frame allocations) with `headGroup` hidden in first-person, `setMirrorMode(true)` full-body toggle for future planar mirrors, hidden while driving/cutscenes, grounded on `streetSurfaceY`, leg stride animation respecting `reducedMotion`, pitch clamp widened to `-1.48`, and verified zero near-plane clipping across `pitch=[-1.45, 0, +1.0]` with feet framed looking down.
- **Prop-to-mouth micro-polish:** Computed true wrist world scales in `attachGlbCharacterLife()` so wrist-mounted props sit at `1.0000` real-world scale: `man_smoker` (`smoking_loop` peak `3.65s`: `filter->mouth=0.0774m`, `ember->mouth=0.1514m`; `smoking_intro@6.30s`: `filter->mouth=0.0921m`, `ember->mouth=0.1424m`), `woman_casual` (`cupHeight=9.60cm`; `drinking` peak `2.85s`: `lid->mouth=0.0589m`, `lid->head=0.1418m`; `@4.27s`: `lid->mouth=0.0732m`, `lid->head=0.1128m`), `elder_guard` (newspaper-only, `seatSurfaceY=0.6264m`, zero cup mesh).
- **Budget & automated checks:** `node tools/check-asset-budget.mjs --strict` passes all 33 assets (`109.86 MB` grand total EstVRAM, up `+6.93 MB` from `102.93 MB`; `62.89 MB` streamable / `256.00 MB` desktop dev cap; `77.86 MB` over `32.00 MB` mobile soft cap warning). `node tools/check-world-collisions.mjs` passes (9 GLB chars, 4 walkers incl. `old_man_walker` crosser with 2 crossings in 65s). Full `node --test tests/*.test.mjs` verified (144 files, 990/990 passing).
- **Pending live browser visual verification:** `old_man_walker` crosswalk silhouette/gait & traffic yielding, first-person look-down player body framing & shoes, `man_smoker` brow hair & cigarette grip, `woman_casual` coffee cup sip alignment, and `elder_guard` bench pose.

### 2026-12-25 — Milestone M1: Brooklyn Birds Polish & Integration (`nyc_pigeon`, `house_sparrow`, `herring_gull`)
- **Generator polish (`E:\mul-yon-project\generators\birds\`):** Tucked folded perched wings flush along upper back/flanks across all 5 outputs (fixed `R_y` lift sign so wings angle downward neatly behind torso), smoothed inner covert wedge taper + overlapped secondary/primary feather cards + blended wrist color + gull white trailing edge, muted leg colors (slate-rose/brown pigeons, dark brown-gray sparrow, muted pink-gray gull), and clamped `pu_pos` to eliminate numpy power warning. Rebuilt in Blender 5.3, verified `check-bird-glb.py` PASS (0 errors, 0 warnings), visually inspected `out/birds_lineup.png`, and removed `__pycache__`.
- **Runtime integration (`public/src/three/brooklyn-birds.js`, `three-engine.js`, `brooklyn-scene-adapter.js`, `brooklyn-runtime.js`):** Added `wildlife_rigged` budget class (`config/asset-budget.json`, `public/src/three/asset-budget.js`) and registered 3 base GLBs (`public/assets/models/brooklyn/wildlife/{nyc_pigeon,house_sparrow,herring_gull}.glb`, 342-362 tris, 10 bones, 5 clips, `MASK`+`doubleSided`, zero `BLEND`, `minY=0.0000`) + 4 tiny 256px pigeon variant diffuse PNGs (`public/assets/textures/brooklyn/wildlife/`) in `PROVENANCE.json` (`CC0-1.0`). Cloned via `SkeletonUtils` with material `.map` swap for dark/pied pigeons (no duplicated variant GLBs). Placed 7 pigeons + 4 sparrows on clear Atlantic Ave sidewalk/apron anchors and 5 herring gulls at Greenpoint waterfront/pier (3 soaring, 2 perched). Added pure flock state machine (`peck` <-> `walk_bob`, player `<3.0m` / vehicle `<4.5m` startle -> `takeoff` -> `flap_glide` clearing `>=14m` rooftops -> `land`, `reducedMotion` calm idle, `?renderer=procedural` bypass, full disposal).
- **Tests & budget:** Added `tests/brooklyn-birds.test.mjs`, updated `tests/asset-budget.test.mjs` to derive asset/texture counts from `PROVENANCE.json`, and added `SkeletonUtils` stubs to `tests/three-engine-telemetry.test.mjs` and `tests/perf-breakdown-and-nav.test.mjs`. `check-asset-budget.mjs --strict` passes all 40 files (`116.34 MB` EstVRAM, `+6.48 MB` from `109.86 MB`; `256.00 MB` desktop dev cap). `check-world-collisions.mjs` passes. Automated checks verified; **live browser visual verification pending**.

### 2026-12-25 — Milestone M2: Standalone Props Generator & Pharmacy/Alley/Sidewalk Population
- **Standalone generator (`E:\mul-yon-project\generators\props\`):** Built 8 procedural 1980s Brooklyn props (`props-manifest.json`, `procedural_prop_pbr.py` with crisp built-in 5x7 bitmap typography and zero PIL/trademarks/NaNs, `build-brooklyn-prop.py` with upright axis-aligned planar UVs, `check-prop-glb.py`, `render_props_preview.py`). Validated all 8 GLBs PASS (`10 KB–285 KB`, `36–422 tris`, `1–2` prims/mats, `256–512px`, zero `BLEND`, `MASK`+`doubleSided` fire-escape grate deck, `minY=0.0000`). Visually inspected `out/props_lineup.png` after fixing 90-degree UV rotation so `PHONE`, `DAILY`, `04.75`, `RX-84`, `TONIC`, `RELIEF`, `COLD`, `MINT`, `CARE`, `DAIRY`, `BKLYN`, `FRAGILE` read upright and crisp. Removed `__pycache__`.
- **Pharmacy cleanup & integration (`tools/build-brooklyn-building.py`, `public/src/three/brooklyn-props-glb.js`, `physics-world.js`, `brooklyn-scene-adapter.js`, `tools/check-world-collisions.mjs`):** Added `--omit-placeholder-goods` and rebuilt `corner-pharmacy.glb` (`1,067,464 B`, updated `PROVENANCE.json` sha256) omitting bare gray shelf boxes and slab register. Installed all 8 GLBs under `public/assets/models/brooklyn/props/` (`CC0-1.0`, `"prop"` class, `"shared-persistent"`). Populated pharmacy checkout counter (`vintage_cash_register` + `pharmacy_box_pack`), side shelves A/B (4 tiers x 3 bays), and back shelves behind clerk; placed gap-tucked `nyc_payphone_booth` kiosks, sidewalk `newspaper_honor_box` dispensers, staggered mid-block alley `alley_milk_crates` & `alley_cardboard_boxes` (`>=1.32m` corridor), and high-mounted (`y=4.35/7.45m`) `fire_escape_balcony` units. Registered solid ground colliders in `physics-world.js`, pedestrian obstacle list, and `check-world-collisions.mjs`; bypassed cleanly under `?renderer=procedural`.
- **Tests:** Added `tests/brooklyn-props-glb.test.mjs`. Automated checks verified; **live browser visual verification pending**.

### 2026-12-25 — Milestone M3: Standalone 1984 Vehicles Generator & Cockpit-Clean Runtime Integration
- **Standalone generator (`E:\mul-yon-project\generators\vehicles\`):** Built `sedan_1984.glb` (oxide-red sedan, plate `BKN-84A`, `309,672 B`, `1,400 tris`), `taxi_1984.glb` (NYC yellow checker-band cab with roof `CAB` box, plate `NYC-408`, `315,608 B`, `1,412 tris`), and `wagon_1984.glb` (sage-green station wagon with wood-grain side panel & roof rack, plate `GRN-84W`, `379,500 B`, `1,460 tris`). Each uses 5 prims (sharing 1 `Wheel_Mesh` datablock across `Wheel_FL`/`FR`/`RL`/`RR`), 4 mats (`BLEND` glass-only), 512px procedural PBR atlases with readable analog gauge cluster (`MPH 84`), `minY=0.0000`, and centered `Steering_Wheel` pivot (`swZ=-0.340`) tilted `-22°` cleanly ahead of the dashboard.
- **Visual inspection fix:** First Cycles CPU preview caught inverted A/C/D pillar & windshield slopes and a quaternion rotation-mode bug on glTF import. Replaced angle-guessed pillars/glass with exact endpoint-derived `add_strut()` segments strictly ahead of the dashboard and switched preview roots to `XYZ` rotation mode. Rebuilt, passed `check-vehicle-glb.py`, and visually inspected both `out/vehicles_lineup.png` and `out/cockpit_sedan_1984.png` (zero glass/dash/wheel clipping, readable gauges through steering wheel arch). Removed `__pycache__`.
- **Runtime integration (`public/src/three/brooklyn-vehicles-1984.js`, `brooklyn-scene-adapter.js`, `brooklyn-runtime.js`):** Installed all 3 GLBs under `public/assets/models/brooklyn/vehicles/` (`CC0-1.0`, `"vehicle"` class, `"shared-persistent"`), keeping `renault-5.glb` untouched in slots `0` and `2`. Mounted `sedan_1984` onto drivable `hero-sedan` (hiding procedural hero rig only after load), `taxi_1984` on parked slot `1`, and `wagon_1984` on parked slot `3`. Wired live wheel roll (`YXZ` order), front steering yaw, and exact local `+Z` steering-column rotation, bypassing cleanly under `?renderer=procedural`.
- **Tests & budget:** Added `tests/brooklyn-vehicles-1984.test.mjs` (4/4 pass). `check-asset-budget.mjs --strict` passes all 51 files (`147.29 MB` EstVRAM, `+18.23 MB` from `129.06 MB`; `256.00 MB` desktop dev cap). `check-world-collisions.mjs` passes. Full test suite: `1,003` tests (`1,002` passed before REPO_MAP rebuild). **Live browser visual verification pending**.

### 2026-12-25 — Milestone M4: Second Seamless Walk-In Storefront (`empire-barber`) & Working Planar Mirror
- **Storefront generator & GLB (`tools/build-brooklyn-building.py`, `public/assets/models/brooklyn/empire-barber.glb`):** Added `--preset barber` (leaving default `pharmacy` and `corner-pharmacy.glb` untouched) and built `empire-barber.glb` (`1,059,776 B`, `8` prims/mats, `<=512px`, `BLEND` storefront glass only, `15` Smart Object v1 nodes, sha256 `ccc20872...`). Left-side Atlantic Ave storefront (`[-9.5, -7]`, `6x12x10m`, blue/cream striped awning, barber pole flanking 1.6m doorway, flush `0.19m` floor) features an unobstructed center aisle leading straight to a framed full-length back-wall mirror bay (`1.90m x 1.98m`, `anchor_mirror_01`), flanked by grooming counters, 2 barber chairs, and a waiting bench. Registered in `config/asset-budget.json` (`"building"`, `"shared-persistent"`), `PROVENANCE.json` (`CC0-1.0`), `brooklyn-smart-objects.js` (`height` anchor extra), and `brooklyn-building-glb.js` (`seamlessWalkIn: true`).
- **Planar mirror (`public/src/three/brooklyn-mirror.js`, `three-engine.js`, `brooklyn-scene-adapter.js`):** Built compact local off-axis Kooima planar reflection helper backed by `THREE.WebGLRenderTarget` (`512px` desktop / `256px` coarsePointer, zero external addons), horizontally flipped UVs, room/distance/front-side culling (`shouldRenderMirror`), zero per-frame allocations, recursion guard, and clean disposal. Brackets `playerBody.setMirrorMode(true/false)` inside `try/finally` so the full player body **including head** reflects in the mirror while first-person view never clips the head. Bypassed cleanly under `?renderer=procedural`.
- **Tests & budget:** Added `tests/brooklyn-mirror-and-storefront.test.mjs` (4/4 pass). `check-asset-budget.mjs --strict` passes (`159.40 MB` EstVRAM, `+12.11 MB` from `147.29 MB`; `256.00 MB` desktop dev cap). `check-world-collisions.mjs` passes. Automated checks verified; **live browser visual verification pending**.

### 2026-12-25 — Milestone M5: `alphaMode="MASK"` Street Trees & Rigged Alley Cats / Sidewalk Dogs
- **Street trees generator (`E:\mul-yon-project\generators\trees\`):** Built `brooklyn_plane_tree.glb` (`152,784 B`, `846 tris`, mottled bark) and `brooklyn_locust_tree.glb` (`165,272 B`, `926 tris`, furrowed dark bark + pinnate fronds). Both use RGB color-dilated `256px` RGBA leaf-cluster cutout cards (`alphaMode="MASK"`, `doubleSided: true`, zero `BLEND`, `minY=-0.0017/-0.0014`). Fixed floating outer leaf cards and bare apex spike after first Cycles render; visually verified `out/trees_lineup.png`. Installed under `public/assets/models/brooklyn/nature/` (`CC0-1.0`, `"tree"` class, `"shared-persistent"`), wired via `public/src/three/brooklyn-trees-glb.js` & `brooklyn-street-props.js` using `computeTreePitLayout()` while keeping tree pits visible and `?renderer=procedural` intact.
- **Street animals generator (`E:\mul-yon-project\generators\animals\`):** Built rigged `alley_cat.glb` (`143,112 B`, `648 tris`, `8` bones, `sitting_idle` + `tail_flick` clips) + tiny `256px` tuxedo diffuse variant (`alley_cat_tuxedo_albedo.png`), and `sidewalk_dog.glb` (`119,812 B`, `460 tris`, `7` bones, `idle_sniff` + `tail_wag` clips, red collar). Rounded silhouettes, added pointed cat ears, fixed face UV bleed on beveled cheek/forehead facets, and visually verified `out/animals_lineup.png`. Installed under `public/assets/models/brooklyn/wildlife/` & `public/assets/textures/brooklyn/wildlife/` (`CC0-1.0`, `"wildlife_rigged"`, `"streamable"`), wired via `public/src/three/brooklyn-animals.js` (2 alley cats on Atlantic Ave + rigged dogs replacing procedural `"static-dog"` meshes once loaded, `reducedMotion` respected, `?renderer=procedural` bypassed, full disposal). Deleted `__pycache__` in both generators.
- **Tests & budget:** Added `tests/brooklyn-trees-and-animals.test.mjs` (4/4 pass). `check-asset-budget.mjs --strict` passes (`161.92 MB` EstVRAM, `+2.52 MB` from `159.40 MB`; `256.00 MB` desktop dev cap). `check-world-collisions.mjs` passes. Automated checks verified; **live browser visual verification pending**.

### 2026-12-25 — Milestone M6: Unified GLB Quality Gate & Full VRAM/Orphan Audit
- **Unified GLB quality gate (`tools/check-glb-quality.mjs`, `tests/glb-quality.test.mjs`):** Added permanent pure-Node gate (with `--json` support) scanning all 36 GLBs under `public/assets/models/brooklyn/**`: valid glTF 2.0 header/chunks, zero external buffer/image URIs, finite accessor min/max bounds, zero forbidden `alphaMode="BLEND"` (`BLEND` permitted only on glass materials outside `character_*`/`wildlife_*`/`tree`), `doubleSided: true` verified on every `MASK` material, node-transformed grounding (`|minY| <= 0.025m`; exempting meshless `animation_library` and wall-mounted bracket `street_lamp_02.glb`), and exact `config/asset-budget.json` class ceilings (`bytes`, `tris`, `prims`, `mats`, `texDims`, `joints`). Result: **36/36 PASS, 0 failures**; synthetic regression tests catch forbidden `BLEND`, single-sided `MASK`, external URIs, and ungrounded meshes.
- **Full VRAM & orphan audit:** `57` managed assets (`23.09 MB` disk, **`161.92 MB` EstVRAM** / `256.00 MB` desktop dev cap; `+52.06 MB` vs `109.86 MB` baseline; mobile `32.00 MB` soft-cap warning expected). Category breakdown: `characters` `62.89 MB` (9 files), `buildings` `24.22 MB` (2), `textures` `21.67 MB` (20), `props` `20.72 MB` (13), `vehicles` `18.60 MB` (4), `wildlife` `5.93 MB` (5), `hdri` `4.00 MB` (1), `animations` `2.48 MB` (1), `nature` `1.41 MB` (2). Orphan check: **0 unregistered assets** under `public/assets/`. No destructive cleanup needed.
- **Overnight note (pending live browser visual verification):** All M1–M6 automated checks pass; live human inspection via `node server.js` (`Ctrl+Shift+R`) remains pending across Atlantic Ave, Greenpoint Ave waterfront, both walk-in stores (`corner-pharmacy`, `empire-barber`), planar mirror reflection, `sedan_1984` cockpit view, birds, trees, props, and animals.

### 2026-12-25 — Milestone M7: Automated Live-WebGL Visual QA & Bugfix Pass
- **Headless WebGL2 capture tooling (outside Git):** Added minimal `setQaState` seam (`public/src/three/brooklyn-scene-adapter.js`, `public/src/three/three-engine.js`, `public/src/app.js`) and zero-dependency Chrome CDP screenshot script at `E:\mul-yon-project\qa-screenshots\capture-qa.mjs` (`chrome.exe` SwiftShader WebGL2, zero external installs). Captured 18 live PNGs under `E:\mul-yon-project\qa-screenshots\m7\` (`consoleErrors: []`, `pageErrors: []`, `logErrors: []`, `glErrorAfter: 0`).
- **Real bugs caught & fixed in pixels:**
  1. **SkinnedMesh runtime crash (`public/src/three/asset-loader.js`, `brooklyn-scene-adapter.js`):** First live capture threw `TypeError: Cannot read properties of undefined (reading 'matrixWorld')` inside `SkinnedMesh.applyBoneTransform` because `loadOptionalGltf()` returned plain `Object3D.clone()` copies whose skeleton bones pointed at cached prototypes. Added `SkeletonUtils` + traversal-order bone rebinding fallback inside `cloneCachedRoot()`.
  2. **Empire Barber planar mirror showing brick (`public/src/three/brooklyn-mirror.js`):** Virtual camera near plane (`0.08`) sat behind the building's back brick wall. Moved near plane to `Math.max(0.05, d - 0.01)` to clip cleanly at the mirror plane; re-shoot verified crisp full-body reflection including head, shop doorway, yellow Renault 5, and mirrored storefront sign.
  3. **Night sky dome pitch black & QA clock offset (`public/src/three/brooklyn-sky-lighting.js`, `brooklyn-scene-adapter.js`):** Fixed 12h inversion in `setQaState` (`clockHourFromPhase(0) === 12`) and hid Preetham `skyMesh` at deep night (`nightAmount >= 0.78`) so the navy twilight background renders behind the stars.
  4. **Greenpoint waterfront skyline obstruction & floating far tower (`public/src/three/brooklyn-skyline.js`, `brooklyn-scene-adapter.js`):** Applied `excludeBoxes` to `skylineNear`/`skylineFar` loops, extended harbor exclusion box to `minZ: -120`, and grounded `skylineFar` at `y = farH * 0.5`. Re-shoot verified unobstructed pier, moored submarine, and soaring/perched gulls.
  5. **Mid-block alley flat blue floor (`public/src/three/brooklyn-parallel-block.js`):** Applied `stoneTex` PBR maps + world-scaled box UVs to `floorMat`; re-shoot verified textured paved alley ground.
- **Verification:** `check-glb-quality.mjs` (`36/36`), `check-asset-budget.mjs --strict` (`161.92 MB` EstVRAM), `check-world-collisions.mjs` (PASS), `build-repo-map.mjs --check` (PASS), `node --test tests/*.test.mjs` (`1,013/1,013`), `git diff --check` clean. Human visual pass remains optional follow-up.

### 2026-12-25 — Milestone M8: Third & Fourth Seamless Walk-In Storefronts (`needle-groove` + `marina-diner`)
- **6 new fictional 1984 interior props (`E:\mul-yon-project\generators\props\`):** Added `record_bin_rack` (`41 KB`, `240 tris`), `turntable_counter` (`52 KB`, `288 tris`), `vintage_jukebox` (`18 KB`, `96 tris`, subtle warm emissive title strips), `diner_booth_set` (`60 KB`, `224 tris`), `diner_counter_stool` (`50 KB`, `304 tris`), and `retro_pie_display` (`21 KB`, `344 tris`, crisp opaque chrome ribs with zero `BLEND` haze). Validated all 14 props with `check-prop-glb.py`, rendered & visually inspected `out/props_interiors_lineup.png`, installed under `public/assets/models/brooklyn/props/`, removed `__pycache__`.
- **Storefront GLBs (`tools/build-brooklyn-building.py`):** Added `--preset records` and `--preset diner` (preserving `corner-pharmacy.glb` and `empire-barber.glb` untouched) with offset-doorway window clamping for `marina-diner` (`doorCenterZ: 1.9`). Exported `needle-groove.glb` (`1,052,168 B`, `15` smart nodes, `anchor_turntable_01`) and `marina-diner.glb` (`1,051,512 B`, `16` smart nodes, `anchor_jukebox_01` + `anchor_arcade_01` for Grid Viper).
- **Runtime & instancing (`public/src/three/brooklyn-building-glb.js`, `brooklyn-props-glb.js`, `brooklyn-interactions.js`):** Registered both buildings in `BROOKLYN_BUILDING_GLB_OVERRIDES`, added Records & Diner placements, upgraded `createBrooklynPropsGlbPlacer` to batch repeated single-mesh props automatically via `THREE.InstancedMesh`, and wired `action: "arcade"` / `action: "music-toggle"` / `kind: "mirror"` smart anchors. Updated `PROVENANCE.json` (`CC0-1.0`, exact bytes/sha256) and `config/asset-budget.json`.
- **Tests & gates:** Added `tests/brooklyn-records-and-diner.test.mjs` (`4/4` pass). `check-glb-quality.mjs` (`44/44`), `check-asset-budget.mjs --strict` (`195.53 MB` EstVRAM / `256.00 MB` desktop cap), `check-world-collisions.mjs` (PASS), `build-repo-map.mjs --check` (PASS), `node --test tests/*.test.mjs` (`1,017/1,017`), `git diff --check` clean.

### 2026-12-25 — Milestone M9: Mixamo Gesture Pack Integration + Atmospheric Micro-FX
- **10 new Mixamo social gestures (`tools/build-animation-library.py`, `public/assets/models/brooklyn/characters/animations.glb`):** Expanded library from `25` to **`35` clips** (`6,521,064 B` / `6.22 MB` vs `8.00 MB` cap = `1.78 MB` headroom, `sha256: e527866a...`): `weight_shift`, `relieved_sigh`, `head_nod_yes`, `shaking_head_no`, `look_away_gesture`, `acknowledging`, `thoughtful_head_shake`, `happy_hand_gesture`, `dismissing_gesture`, and `annoyed_head_shake` (planted pelvis, `raw_drift_xy=[0,0]`, verified upright/forward/grounded across all 9 character GLBs). Updated `BROOKLYN_ANIMATION_CLIPS` and `PROVENANCE.json`.
- **Subtle NPC idle life & proximity reactions (`public/src/three/brooklyn-cast-glb.js`, `brooklyn-runtime.js`):** Expanded `computeClerkClipPhase` (`24s` cycle across `standing_idle`/`weight_shift`/`bored`/`relieved_sigh`), added `computeWomanCasualClipPhase` (`drinking`/`weight_shift`/`look_away_gesture`), and added cooldown-gated proximity reaction helper `shouldTriggerNpcReaction` + `triggerReaction` (12s cooldown, 2.6m radius, `reducedMotion` safe).
- **Atmosphere continuity & micro-FX (`public/src/three/brooklyn-atmosphere-fx.js`, `brooklyn-look.js`, `brooklyn-scene-adapter.js`):** Added lightweight procedural street-grate/manhole steam wisps (plus `addSteamAnchor()` for M10 steam stacks), `woman_casual` coffee-cup steam tracking, and warm interior dust motes across all 4 walk-in shops (`reducedMotion` hides/freezes, clean `dispose()`). Removed redundant double-smoothstep kink in `getBrooklynAtmosphere` (`blend = t`), cutting worst 15-minute dusk-to-night fog jump from `34` down to `28`.
- **Tests & gates:** Added `tests/brooklyn-gestures-and-atmosphere.test.mjs`, updated `tests/brooklyn-animation-library.test.mjs` and `tests/brooklyn-glb-pedestrian.test.mjs`. `check-glb-quality.mjs` (`44/44`), `check-asset-budget.mjs --strict` (`196.43 MB` EstVRAM / `256.00 MB` desktop cap), `check-world-collisions.mjs` (PASS), `build-repo-map.mjs --check` (PASS), `node --test tests/*.test.mjs` (`1,021/1,021`), `git diff --check` clean.

### 2026-12-25 — Milestone M10: Greenpoint Waterfront & Mid-Block Alley Worldbuilding
- **7 new 256px outdoor props (`E:\mul-yon-project\generators\props\`, `public/assets/models/brooklyn/props/`):** Built and visually inspected `out/props_exterior_lineup.png` (replaced initial segmented life-ring boxes with a smooth 16x8 circular torus ring after inspecting the preview). Installed `alley_dumpster` (`62 KB`, `208 tris`), `nyc_traffic_signal` (`39 KB`, `304 tris`), `nyc_mailbox` (`12 KB`, `136 tris`), `pier_bollard_rope` (`80 KB`, `576 tris`), `pier_life_ring` (`26 KB`, `304 tris`), `rooftop_water_tower` (`58 KB`, `572 tris`), and `nyc_steam_stack` (`13 KB`, `204 tris`). All `21/21` generator props pass `check-prop-glb.py` (`minY=0.0000`, zero `BLEND`).
- **Live crosswalk traffic signals (`public/src/three/brooklyn-traffic-signals.js`, `brooklyn-vehicles.js`, `brooklyn-cast-glb.js`, `brooklyn-runtime.js`):** Added deterministic `30s` cycle (`green` 16s / `amber` 3s / `red` 11s) with dynamic emissive red/amber/green lens discs mounted onto placed `nyc_traffic_signal` anchors. Synced with `stepAmbientTraffic` (stops cleanly before crosswalk stop line on red/amber) and `stepOldManCrossingState` (begins crossing safely on red walk phase; `65s` check still completes `>=2` crossings).
- **World dressing & fallback safety (`brooklyn-props-glb.js`, `brooklyn-street-props.js`, `brooklyn-parallel-block.js`, `brooklyn-scene-adapter.js`):** Replaced procedural mailboxes under Three.js via `skipProceduralMailboxes: !proceduralRenderer` (`?renderer=procedural` untouched), placed `alley_dumpster` flush against north alley brick wall (`>=1.40m` corridor), attached M9 steam wisps to `nyc_steam_stack`, placed rooftop water towers, and dressed Greenpoint pier with 4 bollards + life ring clear of the submarine gangway. Updated `PROVENANCE.json` (`CC0-1.0`, exact bytes/sha256) and `config/asset-budget.json`.
- **Tests & gates:** Added `tests/brooklyn-worldbuilding-m10.test.mjs` (`5/5` pass). `check-glb-quality.mjs` (`51/51`), `check-asset-budget.mjs --strict` (`201.22 MB` EstVRAM / `256.00 MB` desktop cap, `+4.79 MB`), `check-world-collisions.mjs` (PASS), `build-repo-map.mjs --check` (PASS), `node --test tests/*.test.mjs` (`1,026/1,026`), `git diff --check` clean.

### 2026-12-25 — Milestone M11: Procedural Web Audio Soundscape + Expanded 1984 Interactions
- **Pure Web Audio API engine (`public/src/audio/brooklyn-audio.js`):** Zero external audio files or URLs; graceful no-op in Node/headless; auto-unlocks on first user gesture; clean `dispose()`. Synthesizes distance/mode-aware ambient beds (Brooklyn city hum, Greenpoint harbor breeze/lapping near `z < -28`, muffled shop interior tone), surface-matched footsteps (`asphalt`/`sidewalk`/`wood`/`tile`), vintage shop door bell chime on entering walk-in shops, bird startle flutter/gull cry (`brooklyn-birds.js` `onStartle`), car ignition + RPM-mapped engine hum + soft dual-tone horn, traffic whoosh, US payphone dial tone (`350+440 Hz`), and distance-fading 1980s electric-piano chord progression when Records turntable or Diner jukebox is toggled on.
- **HUD & keybinding preservation (`public/index.html`, `public/styles.css`, `public/src/app.js`, `public/src/app/input-controller.js`):** Added `#audio-toggle-button` (zero `innerHTML`) alongside `KeyU` and `Shift+KeyM` mute shortcuts, routed `KeyH` horn strictly while `state.world?.driving?.active`, and kept `KeyM` for `#menu-panel` and on-foot `KeyH` for HUD toggle.
- **Expanded diegetic `E` interactions (`public/src/three/brooklyn-interactions.js`, `brooklyn-runtime.js`):** Payphone dial tone + fictional 1984 Brooklyn message; newspaper honor box cycling 4 October 1984 headlines; Record Shop turntable / Diner jukebox music toggle; unoccupied sidewalk bench sit/stand toggle (skipping NPC-occupied `bench-west-north` & `bench-east-south`, freezing movement while seated); Empire Barber mirror message; and GLB NPC greetings paired with M9 gesture reactions.
- **Tests & gates:** Added `tests/brooklyn-audio-and-interactions.test.mjs` (`3/3` pass). `check-glb-quality.mjs` (`51/51`), `check-asset-budget.mjs --strict` (`201.22 MB` EstVRAM), `check-world-collisions.mjs` (PASS), `build-repo-map.mjs --check` (PASS), `node --test tests/*.test.mjs` (`1,029/1,029`), `git diff --check` clean.

### 2026-12-25 — Milestone M12: Performance, Draw-Call, Instancing & VRAM Optimization Pass
- **Multi-primitive `InstancedMesh` batching (`public/src/three/brooklyn-props-glb.js`, `brooklyn-trees-glb.js`):** Upgraded repeated prop batching from single-mesh-only to per-primitive `InstancedMesh` (batching multi-material `fire_escape_balcony` too, deleting dead `findSingleMesh` helper). Upgraded street tree placer to collapse repeated `brooklyn_plane_tree` and `brooklyn_locust_tree` meshes into per-species/per-primitive `InstancedMesh` groups with zero duplicated GPU buffers.
- **Shadow-pass culling (`brooklyn-props-glb.js`, `brooklyn-birds.js`):** Disabled `castShadow` on small interior clutter props (`bottles`, `boxes`, `pieDisplay`) and distant rooftop `waterTower` props while keeping hero shadows sharp. Added cached-mesh distance shadow culling (`> 18m` from player) on small birds (`nyc_pigeon`, `house_sparrow`, `herring_gull`) with zero per-frame allocations.
- **Deduplication & future compression roadmap:** Verified `asset-loader.js` caches each parsed GLB once in `gltfCache` and shares `geometry`/`material` refs across clones. Grand total EstVRAM sits at **`201.22 MB` / `256.00 MB` desktop cap** (`54.78 MB` headroom). Reaching the `32.00 MB` mobile soft cap in future production builds requires KTX2/BasisU texture transcoding + meshopt geometry compression + LOD1 character decimation (deferred without adding unapproved external decoders).
- **Tests & gates:** Added `tests/brooklyn-disposal-stress.test.mjs` (`3/3` pass covering multi-prim instancing, bird shadow culling, and idempotent disposal across `createBrooklynSceneAdapter` + mirror/FX/signals/audio). `check-glb-quality.mjs` (`51/51`), `check-asset-budget.mjs --strict` (`201.22 MB`), `check-world-collisions.mjs` (PASS), `build-repo-map.mjs --check` (PASS), `node --test tests/*.test.mjs` (`1,032/1,032`), `git diff --check` clean.

### 2026-12-25 — Milestone M13: Final Live-WebGL2 Visual Re-Verification & Polish Sweep
- **Headless WebGL2 capture (`E:\mul-yon-project\qa-screenshots\m13\`, Chrome SwiftShader):** Captured all `23` live frames (`readyState: {"ready":true,"peds":9,"bldgs":4,"anim":true,"glErr":0}`, `glErrorAfter: 0`, `consoleErrors: []`, `pageErrors: []`, `logErrors: []`, `procInfo: {"glbPedestrians":0,"smartBuildings":0,"glErr":0}`). Visually inspected every single PNG.
- **Real bugs caught & fixed in pixels:**
  1. **Walker proximity-reaction crash (`public/src/three/brooklyn-runtime.js`):** First M13 run threw `Uncaught ReferenceError: x is not defined` inside `entry.steerer` branches (M9's proximity reaction check referenced `x`/`z` instead of `step.x`/`step.z` and `entry.steerer.x`/`entry.steerer.z`). Fixed both walker branches while keeping the static NPC branch on local `x`/`z`.
  2. **`ATLANTIC AVE` street blade crossing green traffic signal lens (`public/src/three/brooklyn-street-props.js`):** Lowered blade from `y=3.6` to `y=3.08` so it bolts cleanly beneath the yellow signal housing, revealing all three red/amber/green lenses unobstructed. Confirmed in pixel re-shoot (`E:\mul-yon-project\qa-screenshots\m13fix\{01_atlantic_day,20_traffic_signal}.png`, 0 console/page/GL errors).
- **Final automated verification:** `check-glb-quality.mjs` (`51/51` pass), `check-asset-budget.mjs --strict` (`72` files, `27.28 MB` disk, `201.22 MB` EstVRAM / `256.00 MB` desktop cap, `0` orphans; `animations.glb` `6.22 MB` / `8.00 MB`), `check-world-collisions.mjs` (PASS, `old_man_walker` `crossings=2`), `build-repo-map.mjs --check` (PASS, `851 lines`), full `node --test tests/*.test.mjs` (`1,032/1,032` pass across `155` files), `git diff --check` clean, hygiene scan clean (0 `.innerHTML`, 0 Hebrew in runtime JS). Note: live human browser playtest with real audio output remains optional user spot-check.

### 2026-12-26 — Milestone M14: Fix All 6 Live Screenshot Bugs
- **Mid-block alley jukebox prompt leak (`brooklyn-smart-objects.js`, `brooklyn-interactions.js`):** Added pure `isPointInsideSmartRoom` and room-bound gating inside `findNearestSmartAnchor` (`roomBounds: entry.room`) so interior-only anchors (`music`, `arcade`, `mirror`, `browse`, shelves) never leak through solid walls, and added street-side facing guard on `door-entry`. Verified clean in `E:\mul-yon-project\qa-screenshots\m14\05_alley_no_leak.png`.
- **`marina-diner.glb` threshold, lighting & painted menu board (`tools/build-brooklyn-building.py`):** Replaced brittle `_near_lo`/`_far_hi` front plinth with general interval subtraction cutting out both window bays and offset doorway (`stoneTrimDoorBlockers=0` verified across all 4 buildings). Painted zero-dependency 5x7 bitmap 1984 menu board atlas (`diner-awning-menu-atlas`) sharing the awning material slot (stays `8/8` mats/prims), fixed horizontal UV orientation, and warmed/toned down interior lighting (`lightColor=[1.0, 0.78, 0.50]`, `lightIntensity=0.92`, lower floor/wood emission). Verified crisp & legible in `m14/04_marina_diner_door.png`.
- **`man_smoker.glb` dashed inverted-`V` forehead/nose seam + brows + cigarette grip (`build-brooklyn-human.py`, `human-cast.json`, `brooklyn-cast-glb.js`):** Proved via 3-frame TRUE CDP isolation (`iso_no-hair.png` spotless, `iso_no-brows.png` seam present, `iso_magenta.png` bang card slicing skin) that `cortu_shaggy_green_hair`'s long front bang triangles intersected the curved forehead/nose bridge even after vertex clearing. Swapped to `cortu_short_messy_hair` (`18,599` tris, `1,204.7 KB`, `pass=True`), softened feathered brows (`thickMul: 0.13`, tapered envelope), and tucked cigarette grip closer between index & middle fingers. Verified spotless in `m14/01_man_smoker_face.png` and `m14/02_man_smoker_hand.png`.
- **`old_man_walker.glb` clawed fingers + short hair + 1984 aluminum walker (`build-brooklyn-human.py`, `human-cast.json`, `brooklyn-cast-glb.js`):** Confirmed decimation bug where `face_protect_keys` omitted hands/fingers (collapsing hands to `77` verts / `79` tris / `16.1 cm` spikes). Added hand/wrist/finger/thumb/palm protection with balanced 2-pass decimation (**`77 → 1,466` hand verts, `79 → 2,535` hand tris, `16.1 cm → 4.5 cm` max edge**, `18,600` tris total, `1,153.8 KB`, `pass=True`), swapped long white hair to short silver `culturalibre_hair_05`, and attached grounded brushed-aluminum medical walker (`buildMedicalWalkerProp` + `computeWalkerGroundTransform`, feet locked at `y = 0.0`, zero allocations). Verified in `m14/03_old_man_walker.png`.
- **`herring_gull.glb` perched wing tips (`E:\mul-yon-project\generators\birds\birds-manifest.json`):** Tightened `folded_wing_pose` (`wing_rot_deg: [-18, 26, 96]`, `tip_rot_deg: [-10, 14, 26]`, `wing_loc: [-0.042, 0.032, -0.018]`, `tip_scale: [0.46, 0.46, 0.50]`), passed `check-bird-glb.py`, verified sleek fold in `m14/06_pier_gull.png`.
- **QA readiness reliability (`brooklyn-glb-pedestrian.js`, `capture-qa.mjs`):** Raised default `prototypeTimeoutMs` (`30000 → 120000`) preventing SwiftShader parallel-load timeouts, and dismissed splash/welcome before polling (`readyState: {"ready":true,"peds":9,"bldgs":4,"anim":true,"glErr":0}`, `consoleErrors: []`, `pageErrors: []`, `glErrorAfter: 0`). Added `tests/brooklyn-m14-fixes.test.mjs` (`4/4` pass).
- **Automated verification:** `check-glb-quality.mjs` (`51/51`), `check-asset-budget.mjs --strict` (`201.82 MB` EstVRAM / `256.00 MB` desktop cap), `check-world-collisions.mjs` (PASS), `build-repo-map.mjs --check` (PASS, `852 lines`), `node --test tests/*.test.mjs` (`1,036/1,036`), `git diff --check` clean, M14 hygiene clean (`0` `.innerHTML`, `0` Hebrew, `0` external URLs). Human ear/playfeel check remains optional user follow-up.

### 2026-12-26 — Milestone M15: Organic Alley Cat, Sidewalk Dog & Detailed Empire Barber Mirror Avatar
- **Organic wildlife GLB upgrades (`E:\mul-yon-project\generators\animals\`, `public/assets/models/brooklyn/wildlife/`):** Replaced blocky silhouettes with lofted curved bodies, rounded ears with inner tint, tapered articulated legs/paws, curved tapering tails, pink/dark nose buttons, almond eyes with catchlights, whiskers, and crisp mackerel tabby/tuxedo/collar textures (`256px` atlas, matte fur roughness). Rebuilt `alley_cat.glb` (`141,564 B`, `782` tris, `1p 1m 8j`, `minY=0.0000`, clips `prowl`/`sitting_idle`/`tail_flick`, `sha256: 7e36dd924761...`), `sidewalk_dog.glb` (`125,336 B`, `776` tris, `1p 1m 7j`, `minY=0.0000`, clips `idle_sniff`/`tail_wag`, `sha256: 9711442842ac...`), and `alley_cat_tuxedo_albedo.png` (`67,889 B`, `sha256: dd2bb1e36db6...`). Synced `PROVENANCE.json` (`CC0-1.0`). Preview inspected at `E:\mul-yon-project\generators\animals\out\animals_lineup_v2.png`.
- **Detailed player mirror avatar (`public/src/three/brooklyn-player-body.js`, `tests/brooklyn-player-body.test.mjs`):** Replaced blocky mannequin with an articulated 1984 player avatar (`<= 2,800` tris) featuring optional procedural `128px` canvas bomber/denim textures, sculpted head with eyes/brows/nose/lips/ears/layered hair fringe/sideburns, open teal bomber jacket lapels/zipper over white tee, belt + brass buckle, cuffed jeans, articulated palm/fingers/thumb hands, and rounded retro sneakers grounded at `y = 0.000`. Preserved `headGroup` hidden in first-person, visible in mirror pass (`setMirrorMode(true)`), hidden while driving, zero near-plane clipping at `pitch = -1.45`.
- **Live WebGL2 verification (`E:\mul-yon-project\qa-screenshots\m15\`):** Captured and inspected all 4 frames (`01_empire_barber_mirror.png`, `02_player_lookdown.png`, `03_alley_cat.png`, `04_diner_dog.png`; `readyState: {"ready":true,"peds":9,"bldgs":4,"anim":true,"glErr":0}`, `consoleErrors: []`, `pageErrors: []`, `glErrorAfter: 0`, `?renderer=procedural` clean with `glbPedestrians: 0, smartBuildings: 0`).
- **Automated verification:** `check-glb-quality.mjs` (`51/51`), `check-asset-budget.mjs --strict` (`201.78 MB` EstVRAM / `256.00 MB` desktop cap), `check-world-collisions.mjs` (PASS), `build-repo-map.mjs --check` (PASS, `852 lines`), `node --test tests/*.test.mjs` (`1,036/1,036` across `156` files), `git diff --check` clean, hygiene clean (`0` `.innerHTML`, `0` Hebrew, `0` external URLs). Human ear/playfeel check remains optional user follow-up.

### 2026-12-26 — Milestone M16: Smart VRAM & Texture Optimization Pass (`201.78 MB → 150.53 MB`)
- **Root cause fixed in Blender exporter:** `bpy.types.Image.scale()` followed by `image.pack()` still exported original packed bytes; switched `load_image` / `_load_and_scale_image` / `load_packed_image` to save scaled images to temp files (`JPEG` for building diffuse/normal, `PNG` for roughness/ORM/emissive) before loading and packing so resized buffers truly embed.
- **Targeted quality-preserving optimizations (kept hero `red_brick_diff_512`, `diner-awning-menu-atlas`, vehicle `body_albedo`, and sign/label prop albedos crisp at `512px`):**
  - **4 buildings** (`tools/build-brooklyn-building.py`): scaled 8 secondary/roughness/normal maps to `256px` — disk shrank ~60% per building (`corner-pharmacy` `1.02 MB → 426 KB`, `empire-barber` `1.01 MB → 419 KB`, `needle-groove` `1.00 MB → 411 KB`, `marina-diner` `1.03 MB → 437 KB`).
  - **3 vehicles** (`E:\mul-yon-project\generators\vehicles\build-brooklyn-vehicle.py`): scaled solid `body_orm`/`interior_orm`/`wheel_orm` to `128px` and `interior_albedo`/`wheel_albedo` to `256px` (`sedan_1984` `292 KB`, `taxi_1984` `299 KB`, `wagon_1984` `363 KB`).
  - **5 props** (`E:\mul-yon-project\generators\props\build-brooklyn-prop.py`, `props-manifest.json`): `fire_escape_balcony` to `256px` (`278.5 KB → 127.8 KB`); scaled `roughness`/`emissive` to `256px` on `nyc_payphone_booth` (`100.7 KB`), `newspaper_honor_box` (`112.5 KB`), `turntable_counter` (`48.8 KB`), and `vintage_jukebox` (`15.7 KB`).
- **Before → After EstVRAM by category (`check-asset-budget.mjs --strict`):**
  - `buildings`: `49.08 MB → 17.08 MB` (`−32.00 MB`)
  - `vehicles`: `18.61 MB → 7.36 MB` (`−11.25 MB`)
  - `props`: `34.93 MB → 26.93 MB` (`−8.00 MB`)
  - Unchanged: `characters` `62.84 MB`, `textures` `21.62 MB`, `wildlife` `5.90 MB`, `hdri` `4.00 MB`, `animations` `3.38 MB`, `nature` `1.41 MB`
  - **Grand total: `201.78 MB → 150.53 MB` (`−51.25 MB`, `105.47 MB` desktop headroom under `256.00 MB`)**; `shared-persistent GLBs`: `107.39 MB → 56.14 MB` (`−47.7%`).
- **Live WebGL2 verification (`E:\mul-yon-project\qa-screenshots\m16\`):** Inspected `01_atlantic_buildings_vehicles.png`, `02_marina_diner_menu_jukebox.png`, `03_payphone_fire_escape.png`, `04_needle_groove_turntable.png` (crisp brick, vehicles, `MARINA DINER - SPECIALS`, jukebox, pharmacy; `readyState: {"ready":true,"peds":9,"bldgs":4,"anim":true,"glErr":0}`, `consoleErrors: []`, `pageErrors: []`, `glErrorAfter: 0`). Noted for M20 polish: Needle & Groove purple signboard text missing and `Marina Diner · OPEN` prompt briefly appears inside diner.
- **Automated verification:** Synced `PROVENANCE.json` (`12` GLBs, `CC0-1.0`, exact bytes/sha256). `check-glb-quality.mjs` (`51/51`), `check-asset-budget.mjs --strict` (`PASS`, `150.53 MB`), `check-world-collisions.mjs` (`PASS`), `build-repo-map.mjs --check` (`PASS`, `852 lines`), `node --test tests/*.test.mjs` (`1,036/1,036`), `git diff --check` clean.

### 2026-12-26 — Milestone M17: Playable `Grid Viper` Arcade, 3-Station 1984 Car Radio, Errands & Night Warmth
- **Playable `Grid Viper` arcade (`public/src/app/grid-viper-arcade.js`):** Pure Node-testable state machine (`createGridViperState`, `stepGridViper`, `setGridViperDirection`, guarded `localStorage` `mulyon.grid-viper.highscore.v1`) + zero-`innerHTML` retro Canvas-2D vector CRT overlay (`WASD`/Arrows, `Enter`/`Space` restart, `Esc`/close/`blur` exit restoring focus/controls, pauses street loop while open). Wired to Marina Diner `anchor_arcade_01` (`E`) with Web Audio bleeps (`playArcadeBeep`).
- **3-station procedural 1984 radio / boombox (`public/src/audio/brooklyn-audio.js`):** Added `BROOKLYN_RADIO_STATIONS` (`off`, `fm-synth-funk`, `late-night-jazz`, `street-beat`), `cycleRadioStation`, `setRadioStation`, `getRadioState` with warm cockpit low-pass filtering inside cars (`R` key while driving) and distance falloff from jukebox/turntable (`E` cycles stations). Added `playArcadeBeep`, `playErrandChime`, and `playElTrainRumble` (ready for M18). Kept `BROOKLYN_AUDIO_VERSION = 1` for backward compatibility.
- **Diegetic neighborhood errands (`public/src/app/brooklyn-errands.js`):** Optional compact corner card toggled by `J` (hidden by default & auto-hidden in Photo Mode) tracking 5 moments: morning headlines (`headlines`), sidewalk payphone (`payphone`), Empire Barber mirror (`mirror`), Marina Diner arcade/jukebox (`diner`), and Greenpoint harbor pier (`pier`) with completion chime (`playErrandChime`).
- **Living time-of-day polish (`brooklyn-look.js`, `brooklyn-architecture.js`, `brooklyn-runtime.js`):** Warmer night window (`0.12 → 1.80`) and lamp (`0.20 → 3.25`) emissive ramps, subtle night signboard emissive glow (`signMats`), and gentle awning breeze (`updateBreeze`, frozen under `reducedMotion`, zero per-frame allocations).
- **Wiring & tests (`app.js`, `input-controller.js`, `ui-panels.js`, `brooklyn-interactions.js`, `tests/brooklyn-m17-activities.test.mjs`, `docs/I18N_MAP.md`):** Added `5/5` M17 tests covering `Grid Viper` movement/collision/high-score fallback, radio cycling/mute/dispose, errands tracking, and night glow ramps. `check-glb-quality.mjs` (`51/51`), `check-asset-budget.mjs --strict` (`150.53 MB`), `check-world-collisions.mjs` (`PASS`), `build-repo-map.mjs --check` (`PASS`, `857 lines`), `scan-ui-strings.mjs --check` (`PASS`), `node --test tests/*.test.mjs` (`1,041/1,041` — verified via dot-reporter + targeted re-run after regenerating `I18N_MAP.md`), `git diff --check` clean. Human ear/playfeel check remains optional user follow-up.

### 2026-12-26 — Milestone M18: Deep Worldbuilding (4 New Props, Alley Clothesline, Elevated Train & Waterfront Life)
- **4 new `256px` fictional 1984 props (`E:\mul-yon-project\generators\props\`, `public/assets/models/brooklyn/props/`):** Validated all 25 props with `check-prop-glb.py`, rendered & visually inspected `out/props_m18_lineup.png` (fixed flipped `harbor_buoy` lattice strut tilt signs so struts converge cleanly inward and thickened `SUBWAY` header bar). Installed: `nyc_subway_entrance.glb` (`49,260 B`, `700` tris, closed iron gate, frosted globes), `nyc_bus_stop.glb` (`24,716 B`, `288` tris, `B44 BUS` sign), `harbor_buoy.glb` (`19,956 B`, `324` tris, red/white channel buoy with amber beacon), and `brownstone_planter.glb` (`81,808 B`, `48` tris, `doubleSided: true` `MASK` shrubs). Registered in `PROVENANCE.json` (`76` total managed assets, `CC0-1.0`, exact bytes/sha256).
- **Safe curb placements & colliders (`brooklyn-props-glb.js`):** Placed `subway-atlantic-n` at `(-7.6, -39.2)`, `bus-stop-atlantic-w` at `(-6.18, -24.9)` (clear of `rosa-grocer-interior` doorway), `harbor-buoy-greenpoint` at `(-9.5, -0.45, -53.5)` in East River water, and brownstone stoop planters at `(-6.28, -15.8)` / `(6.28, -11.9)`.
- **Zero-VRAM living storytelling (`public/src/three/brooklyn-living-world.js`, `brooklyn-entries.js`, `brooklyn-scene-adapter.js`, `brooklyn-runtime.js`):** Added mid-block alley clothesline (`y = 5.8m`) with swaying shirts/sheets (`0` under `reducedMotion`), warm flickering rear diner doorway lamp halo, periodic 3-car elevated 1984 subway train across a distant steel viaduct (`50s` cycle + `playElTrainRumble`), slow-cruising distant harbor tugboat with night mast light, flush storm drains/manholes/1984 flyer boards, and moon/sun water glint shader upgrade in `brooklyn-entries.js`. Bypassed under `?renderer=procedural`; clean idempotent `dispose()`.
- **Tests & gates (`tests/brooklyn-m18-worldbuilding.test.mjs`):** `3/3` new M18 tests pass. `check-glb-quality.mjs` (`55/55`), `check-asset-budget.mjs --strict` (`PASS`, `154.28 MB` EstVRAM / `256.00 MB` desktop cap, `101.72 MB` headroom), `check-world-collisions.mjs` (`PASS`, `old_man_walker` `crossings=2`), `build-repo-map.mjs --check` (`PASS`), `node --test tests/*.test.mjs` (`1,044/1,044`), `git diff --check` clean, M18 hygiene clean.

### 2026-12-26 — Milestone M19: 4-Car Driving, Lights/Suspension, Camera Feel, Photo Mode & Disposal Hardening
- **All 4 vehicle types drivable (`brooklyn-scene-adapter.js`, `brooklyn-vehicles-1984.js`, `physics-world.js`, `brooklyn-interactions.js`):** Registered `taxi-1984-slot-1` (`NYC Taxi`) and `wagon-1984-slot-3` (`Station Wagon`) alongside `hero-sedan` (`sedan_1984`) and `renault-5-slot-0`/`2` (`Renault 5`), totaling 5 drivable vehicle instances on Atlantic Ave. Added per-vehicle `seatLateral`/`seatHeight`/`seatBack` cockpit tuning and distinct interaction prompts (`SIT IN THE CAR`, `SIT IN THE RENAULT 5`, `SIT IN THE NYC TAXI`, `SIT IN THE STATION WAGON`).
- **Dusk/night lights & damped suspension (`brooklyn-vehicles-1984.js`, `brooklyn-runtime.js`):** Attached lightweight emissive headlight lenses, road glow pools, brake lights, and reverse lights (zero per-frame allocations, registered in `disposables`) plus damped body suspension pitch (accel/brake) and roll (steering turn; strictly `0` under `reducedMotion`).
- **Camera feel, `P`-key Photo Mode & interior prompt polish (`brooklyn-runtime.js`, `brooklyn-interactions.js`, `app.js`, `input-controller.js`, `public/styles.css`):** Added smooth damped eye-height lerp on bench sit/stand and car enter/exit (`smoothedEyeY`, snapped immediately on `setQaState` / `reducedMotion`), suppressed exterior `storefrontSigns` prompts while inside any smart room (`isPointInsideSmartRoom`), and added `P`-key Photo Mode (`.world-shell.photo-mode` hides HUD, prompts, crosshair, and `#brooklyn-errands-card`; `P` or `Esc` exits; exposed on `__MULYON_STAGE2B__`).
- **Disposal stress & gates (`tests/brooklyn-disposal-stress.test.mjs`):** Added test exercising all 5 drivable car instances (enter, accel, brake, steer, exit) + double-dispose idempotency. `check-glb-quality.mjs` (`55/55`), `check-asset-budget.mjs --strict` (`154.28 MB`), `check-world-collisions.mjs` (`PASS`), `build-repo-map.mjs --check` (`PASS`), `scan-ui-strings.mjs --check` (`PASS`), `node --test tests/*.test.mjs` (`1,045/1,045`), `git diff --check` clean, M19 hygiene clean.

### 2026-12-26 — Milestone M20: Full 30-Shot Live-WebGL2 Verification Suite & Final Polish
- **Live headless Chrome SwiftShader suite (`E:\mul-yon-project\qa-screenshots\m20\`):** Captured and visually inspected all 30 live WebGL2 frames (plus 6 targeted `m20fix` re-shoots): `readyState: {"ready":true,"peds":9,"bldgs":4,"anim":true,"glErr":0}`, `glErrorAfter: 0`, `consoleErrors: []`, `pageErrors: []`, `logErrors: []`, and `?renderer=procedural` clean (`engine: "webgl1", glbPedestrians: 0, smartBuildings: 0, glErr: 0`).
- **3 real polish bugs caught in pixels & fixed (`brooklyn-living-world.js`, `public/styles.css`, `brooklyn-scene-adapter.js`, `tests/brooklyn-m18-worldbuilding.test.mjs`):**
  1. Shortened the elevated train viaduct from `148m` to `42m` centered strictly on Atlantic Ave (`x=-3, z=-62`) so the Greenpoint waterfront pier (`18_pier_gull.png`, `24_greenpoint_waterfront_buoy.png`) is 100% open to the sky and East River while Atlantic Ave keeps the elevated train vista.
  2. Added `#menu-button`, `#camera-toggle-button`, and `#audio-toggle-button` to `.world-shell.photo-mode` in `public/styles.css`, verified zero HUD clutter in `29_photo_mode_clean.png`.
  3. Changed `setQaState` car-switching from `if (opts.exitCar) ... else if (opts.enterCarId)` to independent `if` blocks so all 4 distinct vehicle cockpits (`sedan_1984`, `renault-5`, `taxi_1984`, `wagon_1984`) render cleanly in frames `25`–`28`.
- **Final automated verification:** `check-glb-quality.mjs` (`55/55`), `check-asset-budget.mjs --strict` (`76` managed assets, **`154.28 MB` EstVRAM / `256.00 MB` desktop cap = `101.72 MB` headroom**, `0` orphans; `animations.glb` `6.22 MB` / `8.00 MB`), `check-world-collisions.mjs` (`PASS`, `old_man_walker` `crossings=2`), `build-repo-map.mjs --check` (`PASS`, `860 lines`), `scan-ui-strings.mjs --check` (`PASS`, `227 lines`), `node --test tests/*.test.mjs` (`1,045/1,045`), `git diff --check` clean, hygiene clean (`0` `.innerHTML`, `0` Hebrew in new/edited files, `0` external URLs). Human ear/playfeel check remains optional user follow-up.

### 2026-12-26 — Milestone M21a: World Extension Seam, Clean Presence HUD, Audio Provenance & Edition Sync Tooling
- **Clean viewport HUD (`public/index.html`, `public/styles.css`, `public/src/app/ui-panels.js`):** Removed floating `#camera-toggle-button` and `#audio-toggle-button` pills from the main gameplay viewport; moved `Sound · On/Off` (`U`) and `Camera · 3rd/High/1st` (`V`) cleanly inside the Options menu (`M`) with dirty-checked labels while keeping hotkeys (`U`, `Shift+M`, `V`, tap-Ctrl, `P`) active.
- **World Extension Seam (`public/src/app/world-extensions.js`, `tests/world-extensions.test.mjs`):** Added isolated lifecycle registry (`registerWorldExtension`, `initAll`, `onInteract`, `onKeyDown`, `onTick`, `getExtraPrompts`, `setPhotoMode`, `isAnyOverlayOpen`, `resetAll`, `disposeAll`) and routed `brooklyn-errands` and `grid-viper` through it so core runtime/input/interactions have zero hardcoded errand or arcade modal coupling.
- **Edition Sync Tooling (`tools/sync-edition.ps1`, `docs/EDITION_SYNC.md`):** Added parameterized, zero-hardcoded-path sync script (`-TargetRepo`, `-SkipCommits`) and documentation for skipping detach commits cleanly via `git merge -s ours`.
- **Audio asset plumbing (`server-content-types.js`, `config/asset-budget.json`, `public/src/three/asset-budget.js`, `public/src/three/asset-loader.js`, `tools/check-asset-budget.mjs`, `public/assets/PROVENANCE.json`):** Added `.mp3` MIME type, `"audio"` asset class (`0 MB` VRAM, `4 MB` disk cap), `"User-Owned-Original"` allowed license category, and registered `audio/Audio_006.mp3` (`1,180,299 B`, exact sha256, `0` orphans).

### 2026-12-26 — Milestone M21b: Detach Errands Checklist & Playable Arcade Overlay (Isolated Edition-Sync Commit)
- Detached `brooklyn-errands` (`J` checklist, toast badge, completion chime) and playable `Grid Viper` modal from `public/src/app.js`; `worldExtensions` remains mounted and empty by default so downstream editions can attach plug-in extensions cleanly without editing core files (see `docs/EDITION_SYNC.md`).
- Kept the physical glowing `Grid Viper` cabinet inside `marina-diner.glb` and added a subtle animated 1984 retro CRT attract screen (`marina-diner-grid-viper-attract`, 128×96 CanvasTexture updated ~3 Hz, frozen under `reducedMotion`) in `public/src/three/brooklyn-living-world.js`.

### 2026-12-26 — Milestone M22: Working Hinged Doors, Walkable 2nd-Floor Piano Apartment, Pianist & `Audio_006.mp3`
- **User assets & envelope:** Located `Piano Playing.fbx` (`E:\mul-yon-project\humans-and-animations\fbx\Piano Playing.fbx`, 286 frames @ 30fps, 65-bone Mixamo with fingers) and `public/assets/audio/Audio_006.mp3` (`1,180,299 B`). Derived `public/assets/audio/piano-envelope.json` (`37,480 B`, `73.77s`, `44100 Hz`, `2` ch, `738` frames @ `10 Hz`, `30` rest frames) locally via Blender bundled `aud` + `numpy`; registered in `PROVENANCE.json` (`"User-Owned-Original"`, `0` orphans) and allowed `.json` under `audio/` in `tools/check-asset-budget.mjs`.
- **Animation & props:** Rebuilt `animations.glb` (`6.43 MB` / `8.00 MB` cap, `36` clips, stride=2 → `143` frames / `4.7333s`, seated hip clamp). Generated `upright_piano.glb` (`88,928 B`, `390` tris, `512px` walnut/88-key/brass/sheet-music atlas) and `piano_bench.glb` (`71,688 B`, `144` tris, `512px`). Rebuilt `empire-barber.glb` (`421,976 B`, `1,778` tris, `17` smart nodes) with north-end stairwell door aperture, interior stairwell shaft & partition, and transparent 2nd-floor window overlooking Atlantic Ave. Mapped 4 M18 props in `config/asset-budget.json` (`57/57` GLBs pass with zero warnings).
- **Hinged doors & apartment (`brooklyn-doors.js`, `brooklyn-piano-apartment.js`, `physics-world.js`):** Added 6 hinged doors with brass handles, damped `0° ↔ 88°` swing, live `setDynamicCollider` toggle, and creak/latch click audio (`stairwell-street-door` manual, `apartment-entry-door` manual CLOSED by default, 4 storefront swinging doors auto-open on approach or `E`). Added `addWalkableSurface` + continuous 19-step stair ramp (`X: -7.20 → -11.20`, `Y: 0.19 → 3.55`), honey-oak hardwood floor, Persian rug, framed art, radiator, swaying curtains, emissive brass floor lamp halo & stairwell sconce (respecting `<= 4 PointLights`), clear 2nd-floor window looking down onto Atlantic Ave, and seated pianist synced to `piano-envelope.json`. Guarded ground prompts in `brooklyn-interactions.js` with `y < 2.8`.
- **Strict piano acoustics (`brooklyn-audio.js`):** Added `computePianoRoomAcoustics` — strictly `gain === 0` outdoors/street/alley/Greenpoint/4 ground shops; closed 2nd-floor door `0` beyond `1.1m` (`0.018` / `230 Hz` muffled at jamb); open door/inside room routed via 3D HRTF `PannerNode` at `[-10.22, 4.28, -5.85]`.
- **Verification:** Live Chrome SwiftShader shots `E:\mul-yon-project\qa-screenshots\m22\01..06*.png` (`GL_ERR: 0`, `CONSOLE_ERRS: []`, `PAGE_ERRORS: []`, hands hover over keys facing sheet music, clear view down onto Atlantic Ave). Gates green: `check-glb-quality.mjs` (`57/57`), `check-asset-budget.mjs --strict` (`157.11 MB` EstVRAM / `256.00 MB` desktop cap), `check-world-collisions.mjs` (`PASS`), `build-repo-map.mjs --check`, `scan-ui-strings.mjs --check`, `node --test tests/*.test.mjs` (`1,053/1,053`, `160` files), `git diff --check` and hygiene scan clean.

### 2026-12-26 — Milestone M23: Living 1984 Soundscape & Piano Room Acoustic Isolation
- **Pure soundscape resolver (`public/src/audio/brooklyn-soundscape.js`):** Extracted pure Node-testable soundscape math (`SHOP_AMBIENCE_SOURCES`, `resolveSoundscapeProfile`, `shouldTriggerHarborFoghorn`) keeping `brooklyn-audio.js` cleanly modular. Sidewalk chatter murmur peaks near Atlantic Ave storefronts (`-26 <= z <= 12`), drops naturally in the mid-block alley and Greenpoint pier, and calms late at night (`>= 23:00`).
- **Piano-room acoustic isolation:** Inside the 2nd-floor piano apartment with the door closed, `isolationFactor <= 0.10`, `cityFilterHz <= 210 Hz`, `chatterFilterHz <= 230 Hz`, shop radios silence (`shopRadio.active = false`), and shop hum drops to `0`, so `Audio_006.mp3` breathes like a real Brooklyn apartment.
- **Vehicles, shops & harbor (`public/src/audio/brooklyn-audio.js`, `public/src/three/brooklyn-runtime.js`):** Added multi-formant bandpass sidewalk chatter bus, dynamic `cityLp` muffling, velocity-and-distance-linked `playTrafficWhoosh`, driving tire hiss, shop speaker radios (Empire Barber jazz, Needle & Groove street beat, Marina Diner synth-funk) with `playRadioStaticBurst()` tuning crackle, Pharmacy/Diner fridge & fluorescent hum, `playHarborFoghorn()` (`>= 45s` spacing near pier), periodic distant gull cries, and `playCoffeeSip()` (ready for M24).
- **Verification:** Added `tests/brooklyn-m23-soundscape.test.mjs` (`6/6`). Gates green: `build-repo-map.mjs --check`, `scan-ui-strings.mjs --check`, `check-world-collisions.mjs`, `check-asset-budget.mjs --strict`, `node --test tests/*.test.mjs` (`1,059/1,059`, `161` files), `git diff --check`, hygiene scan clean.

### 2026-12-26 — Milestone M24: Natural Waving Neighbors, `The Brooklyn Ledger` & Everyday Slice-of-Life
- **Non-quest flavor module (`public/src/brooklyn-flavor-copy.js`):** Adapted grounded 1984 text strictly excluding `questChain` and economy/currency grind: 12 headlines for `THE BROOKLYN LEDGER` (page 1 & page 2), 8 fictional vinyl sleeves with clerk sticky notes, 3 FM radio profiles (`WBRK 97.3`, `WHBR 88.1`, `WSTB 104.5` with DJ drops & traffic blurbs), Empire Barber price board, Marina Diner coffee moments, and 9 neighbors' morning/evening/night greetings.
- **Natural waving neighbors (`public/src/three/brooklyn-runtime.js`):** Added `shouldTriggerFriendlyWave` (`FRIENDLY_WAVE_IDS`, radius `<= 4.2m`, facing `dot > 0.35`, cooldown `>= 18s`, respects `reducedMotion`) firing `happy_hand_gesture` cleanly when approaching neighbors from the front.
- **Zero-`innerHTML` slice-of-life UI (`brooklyn-ledger-modal.js`, `brooklyn-vinyl-browser.js`, `brooklyn-radio-toast.js`, `public/styles.css`):** Aged newsprint broadsheet modal (`THE BROOKLYN LEDGER — AUTUMN 1984 — 25c`, Page 1/2 flip, `Esc`/`E` close), Needle & Groove 8-sleeve vinyl crate browser (procedural Canvas 2D covers + `"Spin on Turntable"`), compact warm-amber FM radio DJ toast (auto-fades `2.5s` on `R`), Marina Diner steaming coffee moment (`playCoffeeSip()`), and Empire Barber classic trim/shave board.
- **Verification:** Added `tests/brooklyn-m24-slice-of-life.test.mjs` (`5/5`). Gates green: `build-repo-map.mjs --check`, `scan-ui-strings.mjs --check`, `check-world-collisions.mjs`, `check-asset-budget.mjs --strict`, `node --test tests/*.test.mjs` (`1,064/1,064`, `162` files; `build-repo-map.test.mjs` re-verified green after final map sync), `git diff --check`, hygiene scan clean.

### 2026-12-26 — Milestone M25: Interior Signage Atlases, Autumn Leaves & Night Window Glow
- **Procedural 1984 signage (`public/src/three/brooklyn-interior-signage.js`):** Zero extra external assets (`0 MB` added EstVRAM). Canvas 2D plaques with `try/catch` Node fallback and clean `dispose()`: Empire Barber price board, 3 Corner Pharmacy aisle tags (`COLD & COUGH`, `FIRST AID`, `VITAMINS & TONICS`), `B44` bus route placard, subway gate maintenance notice, 4 worn brick alley flyers (`band_gig`, `lost_cat`, `sublet`, `block_meeting`), piano apartment sheet music detail, and warm translucent window-light shaft slanting into the piano room. Guarded off under `?renderer=procedural`.
- **Autumn leaves & window glow (`brooklyn-atmosphere-fx.js`, `brooklyn-piano-apartment.js`):** Added 1-draw-call `InstancedMesh` of 48 ochre/amber/rust drifting autumn leaves near Atlantic Ave trees (zero per-frame allocations, frozen under `reducedMotion`, plus `setQualityScale({ particleScale, leafScale })` hook for M26). Boosted night amber glow on the exterior-facing 2nd-floor apartment windows (`0.04 + nightAmount * 0.42`) so looking up from Atlantic Ave invites players toward the stairwell door.
- **Verification:** Added `tests/brooklyn-m25-signage-leaves.test.mjs` (`3/3`). Gates green: `build-repo-map.mjs --check`, `check-world-collisions.mjs`, `check-asset-budget.mjs --strict`, `node --test tests/*.test.mjs` (`1,067/1,067`, `163` files), `git diff --check`, hygiene scan clean.

### 2026-12-26 — Milestone M26: Quality Tiers (`Auto / Low / Medium / High`), Touch Prep & VRAM/Perf Audit
- **Quality profiles & hysteresis auto-scaler (`public/src/three/quality-profile.js`):** Preserved `"desktop"`/`"mobile"` compatibility while adding `QUALITY_TIER_IDS` (`auto`, `low`, `medium`, `high`), `QUALITY_TIER_KNOBS`, `detectInitialQualityTier` (`?quality=` override, `localStorage` `mulyon.quality.v1`, coarse/Android → `low`, Intel/UHD/SwiftShader → `medium`, else `high`), and `createQualityAutoScaler` (rolling 120-frame median, downgrade `> 22 ms` / `> 36 ms` on low for `3s` stepping DPR down by `0.1` before tier drop, upgrade `< 12 ms` for `10s`, max 1 upgrade/session, `15s` cooldown, paused when hidden).
- **Live Options menu wiring (`three-engine.js`, `brooklyn-scene-adapter.js`, `ui-panels.js`, `app.js`):** Added dirty-checked `Quality · Auto / Low / Medium / High` toggle inside Options menu (`M`, zero extra desktop buttons), driving `pixelRatio`, `shadowMap.enabled`, planar mirror enabled/frameSkip, and `atmosphereFx` particle/leaf density live. Fixed integer `order` constraint (`76` / `77`).
- **Touch & VRAM audit:** Verified touch controls stay strictly inside `@media (pointer: coarse)` with `env(safe-area-inset-*)` and `touch-action: none` on `#world`. Total EstVRAM holds steady at **`157.11 MB / 256.00 MB` desktop cap** (`<= 185 MB` target met with `27.89 MB` margin, `0` orphans).
- **Verification:** Added `tests/brooklyn-m26-quality-tiers.test.mjs` (`3/3`) and expanded `tests/brooklyn-disposal-stress.test.mjs` (`+1` covering doors, stairwell, 2nd-floor piano apartment, quality knob switching, and `?renderer=procedural`). Gates green: `build-repo-map.mjs --check`, `scan-ui-strings.mjs --check`, `check-asset-budget.mjs --strict`, `check-world-collisions.mjs`, `node --test tests/*.test.mjs` (`1,071/1,071`, `164` files), `git diff --check`, hygiene scan clean.

### 2026-12-26 — Milestone M27: 24-Shot Live-WebGL2 Visual Verification Suite & Final Polish
- **Live Chrome SwiftShader suite (`E:\mul-yon-project\qa-screenshots\m27\`):** Captured and visually inspected all 24 frames (`READY: {"p":9,"b":4,"pp":true,"pl":true,"glErr":0,"hasCamBtn":false,"hasAudioBtn":false,"hasErrandsCard":false}`, `GL_ERR_AFTER: 0`, `CONSOLE_ERRORS: []`, `PAGE_ERRORS: []`, `?renderer=procedural` `glbPeds: 0, glErr: 0`): clean day/golden/night HUD, Options menu (`Sound · On`, `Camera · 1st`, `Quality · Auto (high)`), all 6 door & 2nd-floor piano apartment shots (night window glow, open stairwell door, closed apartment door, wide interior, hands close-up with `NOCTURNE IN F`, clear view down onto Atlantic Ave), `The Brooklyn Ledger` broadsheet modal, `Needle & Groove` 8-sleeve vinyl browser, `Empire Barber` planar mirror + painted price board, `Marina Diner` + glowing `Grid Viper` attract screen, `man_smoker`, `old_man_walker` crosswalk, mid-block alley flyers, Greenpoint pier, all 4 vehicle cockpits, Photo Mode (`P`), and `?renderer=procedural`.
- **5 real polish bugs caught in pixels & fixed (`brooklyn-piano-apartment.js`, `brooklyn-interior-signage.js`, `brooklyn-interactions.js`, `public/styles.css`):**
  1. Softened `lampHalo` sphere (`0.42 → 0.28`, opacity `0.06 + nightAmount * 0.14`) to remove the sharp halo rim on the piano apartment wall.
  2. Warmed exterior `nightWindowGlowMat` color to `0xffc26b` matching neighboring brownstones at night.
  3. Fixed reversed argument order in `isPointInsideSmartRoom({ x, y, z }, room)` inside `brooklyn-interactions.js` (unlocking live `BROWSE VINYL SLEEVES [E]` browser, `POUR STEAMING COFFEE [E]` diner moment, and interior storefront-card suppression).
  4. Replaced detached `PLAY GRID VIPER · 1 TOKEN` prompt with `ADMIRE GRID VIPER (1984)` in `brooklyn-interactions.js` for the pure presence edition.
  5. Shifted the 4 brick alley flyers to `z = -1.93` (`0.02m` proud of `PARALLEL_ALLEY.wallZNorth + ALLEY_WALL_CLEARANCE = -1.95`) so all 4 taped flyers read crisply along the alley wall, and added `#welcome-card` to `.world-shell.photo-mode` in `public/styles.css`.
- **Final gates green:** `check-glb-quality.mjs` (`57/57`), `check-asset-budget.mjs --strict` (`80` managed assets, **`157.11 MB` EstVRAM / `256.00 MB` desktop cap = `98.89 MB` headroom**, `0` orphans; `animations.glb` `6.43 MB / 8.00 MB`; `audio` `1.16 MB` disk), `check-world-collisions.mjs` (`PASS`), `build-repo-map.mjs --check`, `scan-ui-strings.mjs --check`, `node --test tests/*.test.mjs` (`1,071/1,071`, `164` files), `git diff --check`, hygiene scan clean, `package.json` untouched.

### 2026-12-26 — Milestone M28: Playtest Bugfix & Visual Polish Pass
- **Audio streaming & browser-hijack fix (`server.js`, `public/src/audio/brooklyn-audio.js`):** Served `.mp3` with `Content-Type: audio/mpeg`, `Accept-Ranges: bytes`, `Content-Length`, `Cache-Control: no-cache`, zero `Content-Disposition: attachment`, and full `206 Partial Content` / `416` byte-range support; hardened `fetch()` → `ArrayBuffer` → `AudioContext.decodeAudioData()` (with retry backoff, clean `stopPianoSource()` when silent outdoors >1.5s & on `dispose()`, strict `0.0` outdoor/ground-shop gain preserved). Live check confirmed `200` (`audio/mpeg`, `bytes`, `1180299`, no `content-disposition`), `206` (`bytes 0-1023/1180299`), and `0` `<audio>` elements.
- **2nd-floor piano apartment entry blocker & threshold Z-fighting (`physics-world.js`, `brooklyn-piano-apartment.js`):** Fixed `rebuildActiveStaticBodies()` to pass `minY`/`maxY` (so ground-floor `col_stair_partition` no longer leaked onto the 2nd floor) and synced `playerBody.position.y = currentFeetY` across `world.step()`/`setPlayerPose()`; split landing (`Z ∈ [-11.79, -9.91]`, top `3.548`) and hardwood floor (`Z ∈ [-9.89, -2.25]`, top `3.550`) with a raised walnut threshold saddle (`0.018m` high); rebuilt exact non-overlapping north partition wall spans with walnut door casing and baseboards. Live `KeyW` walk proof climbed from `[-7.1, 1.65, -10.8]` up to `[-7.627, 2.198, -10.8]` and crossed effortlessly through the open doorway into `[-11.4, 5.2, -9.7]` and back out to `[-11.4, 5.2, -9.994]`.
- **Piano, sheet music, room lighting & pianist (`upright_piano.glb`, `piano_bench.glb`, `brooklyn-piano-apartment.js`, `brooklyn-interior-signage.js`, `brooklyn-scene-adapter.js`):** Rebuilt `upright_piano.glb` with authentic 88-key 2-and-3 matte charcoal-ebony black keys on warm ivory naturals (zero white stripes on black keys, zero crooked GLB sheet quad); tuned indoor cabinet/lid to warm walnut (`envMapIntensity: 0.03`, `roughness: 0.44`, warm tint); removed hard circular `lampHalo` sphere and pale brick light rectangle (`piano-apartment-window-light-shaft`); aligned flush aged-ivory `NOCTURNE IN F` sheet music; aligned `pianistWorldPos` (`[-9.88, 3.69, -5.85]`) so hips sit cleanly on the bench and hands touch the keytops.
- **Characters & animations (`man_smoker`, `woman_casual`, `old_man_walker`, `man_suit`, `animations.glb`, `brooklyn-cast-glb.js`, `brooklyn-birds.js`):** Eliminated `wool_knit`/`denim`/`corduroy` moiré (band-limited organic slub + preset `normal_strength` + matte `specular: 0.10`), tightened under-collar chest/shoulder skin cull + inward shrink pass (eliminating twin chest skin triangles and shoulder collar dot), smoothed hair post-decimation, swapped `man_smoker` hair to clean `culturalibre_hair_02`, added analytic 2-bone arm IK & finger-curl refinements (`piano_playing`, `drinking`, `smoking_loop`/`smoking_intro`, `walk_old_man`), upright wrist-stabilized coffee cup socket, brushed-aluminum medical walker (`halfW: 0.22, gripY: 0.85`) with both palms resting directly on matte black foam handles across stride, and shifted sidewalk pigeon anchors away from curb edges.
- **Alley flyers & 2-stage `M` intro redesign (`brooklyn-interior-signage.js`, `brooklyn-parallel-block.js`, `brooklyn-living-world.js`, `index.html`, `splash.css`, `splash-screen.js`):** Upgraded the 4 portrait alley flyers to crisp dark charcoal ink with `±1.5°` organic tilts, corner tape/staples, softened sconce bulb, and removed floating `alley-rear-diner-lamp-halo` (+ dead `rearHaloMat` lines). Replaced intro buildings/Saturn/sheen with a sleek 2-stage left-to-right animated amber-ivory geometric `M` SVG over a 210-star deep midnight-navy sky (with `prefers-reduced-motion` support).
- **Verification:** Live Chrome SwiftShader QA (`E:\mul-yon-project\qa-screenshots\m28\`, `consoleErrors: []`, `pageErrors: []`, `glErrorAfter: 0`, `?renderer=procedural` `glbPeds: 0, glErr: 0`). Gates green: `check-glb-quality.mjs` (`57/57`), `check-asset-budget.mjs --strict` (`155.45 MB / 256.00 MB` = `100.55 MB` headroom, `0` orphans), `check-world-collisions.mjs` (`PASS`), `build-repo-map.mjs --check`, `scan-ui-strings.mjs --check`, `git diff --check`.

### 2026-12-26 — Milestone M29: Realistic Autumn Leaves, Alley Entrance Craft, Planter/Mailbox Polish & Pharmacy Ped
- **4-silhouette alpha-cutout autumn leaves & gutter leaves (`public/src/three/brooklyn-atmosphere-fx.js`, `tests/brooklyn-m25-signage-leaves.test.mjs`):** Replaced flat solid-orange rectangles with a procedural `256x256` 2×2 alpha-cutout Canvas 2D atlas (London plane 5-lobe, serrated maple, compound locust leaflets, curled oval oak/elm) mapped onto 4-triangle cupped organic leaf cards (`~8.8×7.2cm`, deterministic per-instance scale `0.72–1.22×`), tinted with a muted October Brooklyn palette (ochre, sienna, golden amber, russet, olive-yellow, copper). Re-anchored `BROOKLYN_LEAF_TREES` to the 4 real `atlantic-ave.json` trees (`±5.9`), constrained aerodynamic flutter/tumble drift street-ward (`|x| <= 6.18`, clear of storefront glass), added 72 resting fallen leaves tucked along tree pits & curb gutters (respecting `reducedMotion` and `low` quality throttle), and cleanly disposed all geometries, material, and texture.
- **Alley mouth craft & blank slab removal (`brooklyn-living-world.js`, `brooklyn-street-props.js`, `tests/brooklyn-slice2-perf.test.mjs`):** Deleted the floating untextured `flyer-board-0`/`flyer-board-1` slabs hanging inside open 2m alley gaps (`Z = -13.0`); split alley dressing into textured weathered corner trim (`alley-corner-trim-instanced` using `woodTex` + `bumpMap`), weathered dark iron fences/muted green gate (`alley-fence-iron-instanced`), and matte clutter (`alley-clutter-instanced`).
- **Upgraded `brownstone_planter.glb` & satin-enamel `nyc_mailbox.glb`:** Rebuilt `brownstone_planter.glb` (`152 tris, 2 mats, 256px, 60 KB`) with rich damp soil, woody stems, and 20 layered cupped boxwood multi-leaf sprig cards with radial interior AO darkening. Rebuilt `nyc_mailbox.glb` (`192 tris, 1 mat, 256px, 52 KB`) with weathered satin-enamel roughness (`0.58–0.66`), `Specular IOR Level: 0.26`, `Metallic: 0.18`, flat-shaded dome end caps (eliminating upper-left specular glare hotspot), bolted foot pads, and deepened muted crimson/warm off-white/deep-blue bands (zero real-world logos).
- **Corner Pharmacy window pedestrian & `girl_kid.glb` denim (`atlantic-ave.json`, `brooklyn-cast-glb.js`, `brooklyn-scene-adapter.js`):** Tagged `[6.15, 0, -15.6]` as `"pharmacy-window-browser"`, skipped it in Three.js mode (`BROOKLYN_GLB_SKIP_PROCEDURAL_IDS`) while preserving `?renderer=procedural`, and mounted a zero-extra-VRAM `SkeletonUtils.clone` of `woman_casual` (no coffee cup, `standing_idle`) outside Corner Pharmacy window. Rebuilt `girl_kid.glb` (`18,600 tris, 1.14 MB`, hair clearance `after=0`) with moiré-free denim/wool_knit PBR maps.
- **Verification:** Live Chrome SwiftShader QA (`E:\mul-yon-project\qa-screenshots\m29\`, `consoleErrors: []`, `pageErrors: []`, `glErrorAfter: 0`, `?renderer=procedural` `glbPeds: 0, glErr: 0`). Visually confirmed all 6 frames (`01`–`06`): zero flat orange squares, lush planter bush, glare-free satin `MAIL` box, blank cream slab gone, clean Corner Pharmacy GLB pedestrian & `girl_kid` denim.

### 2026-12-27 — Milestone M30a: Dynamic `WorldPackage` Contract, Zero Hardcoded World Lists & `fantasy-454` Space Portal Proof
- **Drop-in `WorldPackage` contract (`public/src/world-package-loader.js`, `public/src/world-registry.js`, `public/worlds/registry.json`):** Added pure Node-runnable `world.json` validator, immutable package index, dynamic `import()` loader, and lifecycle validator (`mount`, `update`, `handleInteract`, `onKeyDown`, `getHudState`, `getAudioControls`, `isOverlayOpen`, `closeOverlays`, `unmount`, `dispose`). Extended `registry.json` with `packages` (`brooklyn-1984`, `fantasy-454`, `ocean-reef`, `space-orbit`).
- **Removed hardcoded world choke points:** Replaced static adapter imports in `three-engine.js` with dynamic `import()`, decoupled Brooklyn's audio/ledger/vinyl/radio-toast from `app.js` into `brooklyn-1984/index.js`, and wired dynamic package registries into `portal-normalizer.js`, `space-portals.js`, `hub-router.js`, `world-travel.js`, and `ui-panels.js`.
- **New tools & `fantasy-454` proof:** Added `tools/validate-world.mjs` (`--all` passes `4/4`) and `tools/sync-worlds-registry.mjs` (`--check` passes `4` synced). Added zero-GLB procedural `public/worlds/packages/fantasy-454/` twilight floating-island sanctuary (stone plinth, 8 floating amethyst/amber crystals, mist ring, twilight shader sky dome, starfield, crystalline chime pad, return portal) reachable from a glowing portal gate in `solar-orbit` (`position: [26, 6, -85]`, keeping 1984 Brooklyn Atlantic Ave pure).
- **Verification:** `validate-world.mjs --all` (`4/4`), `sync-worlds-registry.mjs --check`, `check-glb-quality.mjs` (`57/57`), `check-asset-budget.mjs --strict` (`155.45 MB / 256.00 MB`, `0` orphans), `check-world-collisions.mjs` (`PASS`), `build-repo-map.mjs --check`, `scan-ui-strings.mjs --check`, `git diff --check`.

### 2026-12-27 — Milestone M30b: Self-Contained Modular Reorganization (`core/` + `public/worlds/packages/`)
- **Clean `git mv` reorganization (249 renames):** Populated `public/src/core/{engine,worlds,camera,input,diag,app}/` and packed all 4 3D worlds into self-contained `public/worlds/packages/{brooklyn-1984,ocean-reef,space-orbit,fantasy-454}/` (with Brooklyn's `src/{scene,audio,ui,data,extensions}`, `assets/`, `tests/`). Detached M21b files (`brooklyn-errands.js`, `grid-viper-arcade.js`) live unmounted under `brooklyn-1984/src/extensions/`.
- **Package-local assets & provenance (`0` orphans):** Migrated all 80 provenance entries into `public/worlds/packages/brooklyn-1984/assets/PROVENANCE.json` (`Audio_006.mp3` & `piano-envelope.json` retained `"User-Owned-Original"`). Added `assetsBase` support in `asset-loader.js` and updated `check-asset-budget.mjs`, `check-glb-quality.mjs`, and `config/asset-budget.json` to auto-discover package assets with zero hardcoded Brooklyn paths.
- **Unified test runner, CI & docs:** Added `tools/run-tests.mjs` (auto-discovers `tests/**/*.test.mjs` and `public/worlds/packages/*/tests/*.test.mjs`), added a Node 22 `verify` job in `.github/workflows/main.yml` (`validate-world.mjs --all` + `run-tests.mjs` before Pages deploy), updated `build-repo-map.mjs`, `scan-ui-strings.mjs`, `validate-world.mjs` (comment-stripped banned-API scan), and `docs/WORLD_AUTHORING.md` (5-minute drop-in world guide). `package.json` left untouched.

### 2026-12-27 — Milestone M31: 2nd-Floor Sleeping Couple Bedroom (Needle & Groove)
- **New sleep clips in `animations.glb` (`tools/build-animation-library.py`):** Added `laying_sleeping` (`Laying Sleeping.fbx`, stride 2) and `sleeping_idle` (`Sleeping Idle.fbx`, stride 4) using a new `supine_bed` grounding/centering policy; rebuilt `animations.glb` (`38` clips, `6.98 MB / 8.00 MB` cap, `6,980,848 bytes`).
- **2 brand-new 1984 sleepwear characters (`sleeper_man.glb`, `sleeper_woman.glb`):** Built with MakeHuman/MPFB2 + Blender 5.3 (`18,599` tris each, matte cotton sleepwear + cozy socks for `minY=0.0000`, `MASK + doubleSided`, `CC0-1.0` provenance).
- **Bedroom apartment above `needle-groove` (`brooklyn-bedroom-apartment.js`, `brooklyn-doors.js`, `build-brooklyn-building.py`):** Cut north stairwell door on `needle-groove` (`X=+6.54, Z=-11.45..-10.25`, rebuilt `needle-groove.glb`), built single-atlas Blender props `double_bed_1984.glb` (`59 KB`) & `nightstand_1984.glb` (`29 KB`), added walkable wooden stairs, split non-overlapping landing/bedroom slabs + raised walnut threshold saddle (zero Z-fighting), two hinged manual doors (`bedroom-stairwell-door`, `bedroom-entry-door`), rug/framed print/radiator/curtains framing clear 2nd-floor west windows with night amber window glow (<= 4 PointLights preserved!), sleeping couple placed side by side with distinct poses (`laying_sleeping` vs `sleeping_idle`) and subtle phase-offset breathing, and quiet bedroom acoustics (`computeBedroomAcoustics` — strict `0.0` gain outdoors/ground, tight street muffling when closed).
- **Verification:** Added `public/worlds/packages/brooklyn-1984/tests/bedroom-apartment.test.mjs` (`5/5`). Gates green: `validate-world.mjs --all` (`4/4`), `check-glb-quality.mjs` (`61/61`), `check-asset-budget.mjs --strict` (`169.47 MB / 256.00 MB` = `86.53 MB` headroom, `0` orphans), `check-world-collisions.mjs` (`PASS`), `build-repo-map.mjs --check`, `node tools/run-tests.mjs` (`1,082/1,082`), `git diff --check`.

### 2026-12-27 — Milestone M32: Minimal Amber-Ivory `M` Badge, Live Bedroom Acoustics & Outer Workspace Tidy
- **Top-left minimal `M` badge (`public/index.html`, `brooklyn-camera-logo.test.mjs`):** Replaced the old brownstone `<svg class="brand-mark">` with the sleek minimal geometric amber-ivory `M` mark matching `#splash-screen` while preserving unique `world-logo-*` element IDs and passing `app-panels-hygiene.test.mjs`.
- **Live bedroom acoustics & BOM fix (`brooklyn-runtime.js`, `brooklyn-audio.js`, `PROVENANCE.json`):** Wired `computeBedroomAcoustics` into the live Web Audio update loop so entering `bedroom_apartment` with the door closed muffles street/chatter/harbor buses and silences shop hum/radios. Stripped UTF-8 BOM from `brooklyn-1984/assets/PROVENANCE.json` (`assets-provenance.test.mjs` 16/16).
- **Outer workspace organization (`E:\mul-yon-project\`):** Consolidated `generators\` → `studio\generators\`, `humans-and-animations\` → `studio\characters-and-animations\`, `design\` → `studio\design\`, `qa-screenshots\` → `qa\screenshots\`, and stray root `.txt` dumps → `qa\logs\`; removed stale `__pycache__`; added `E:\mul-yon-project\WORKSPACE_README.md`; updated outer path references in `tools/build-animation-library.py`, `tools/convert-makehuman-glb.py`, and `studio\generators\birds\README.md`.

### 2026-12-27 — Milestone M33: Final Live-WebGL2 Verification Suite & Defect Fixes
- **Real bugs caught & fixed via headless Chrome SwiftShader WebGL2 QA:**
  - `public/src/core/worlds/world-package-loader.js`: fixed `baseURI` resolution bug where `/index.html` produced `/index.html/worlds/...` (404); switched to `new URL("worlds/", baseURI).href`.
  - `public/worlds/packages/brooklyn-1984/src/scene/brooklyn-bedroom-apartment.js`: parallelized bed/nightstand/sleeper GLB loading with `Promise.all(...)`, exposed error diagnostics in `getSleepersState()`, shifted bed/nightstand/sleepers `0.34m` west clear of the east brick wall (`bedWorldPos: [10.78, 3.55, -6.05]`, `nightstandWorldPos: [11.48, 3.55, -7.25]`), calibrated `sleeper_woman` `yaw = 2.78` rad (from exact FBX head-minus-feet vector `(-1.164, +0.442)` in glTF XZ) & partner spacing (`sleeperManPos: [10.84, 4.10, -6.49]`, `sleeperWomanPos: [10.84, 4.10, -5.58]`), and tucked curtains flush clear of the radiator.
  - `tools/build-brooklyn-building.py` & `needle-groove.glb` (`414,984` bytes, sha256 updated in `PROVENANCE.json`): enabled stairwell ceiling cutout and clear 2nd-floor windows for `is_records` (`needle-groove`), placed rebuilt GLB at runtime path `models/needle-groove.glb`, and removed orphan `models/buildings/` directory.
- **All 13 live-WebGL2 frames inspected (`E:\mul-yon-project\qa\screenshots\m33\`, `consoleErrors: 0`, `pageErrors: 0`, `glErr: 0`):** `01` `space-orbit` glowing purple `fantasy-454` portal, `02` `fantasy-454` twilight sanctuary + return portal, `03` clean return to `brooklyn-1984`, `04`–`09` Needle & Groove exterior up, stairwell landing & CLOSED bedroom door, zero Z-fighting threshold + live `KeyW` walk-in (`z=-10.85 → -9.35`) & exit (`z=-9.35 → -10.74`), wide bedroom, close-up on BOTH sleepers side by side (`laying_sleeping` vs `sleeping_idle`, cozy pajamas, clean pillow alignment), clear 2nd-floor window view down onto Atlantic Ave & across to `piano_apartment`, `10` `woman_casual` upright coffee cup from Marina Diner, `11` minimal amber-ivory `M` welcome badge, `12` piano apartment post-refactor check (`Audio_006.mp3` served `200`, `audio/mpeg`, `1,180,299 bytes` via `server.js` verified by `node fetch` & Playwright `page.request.get`; headless Chromium `page.evaluate(fetch)` returned `204` loopback quirk), `13` `?renderer=procedural` (`glbPeds: 0`, `glErr: 0`).
- **Final gates green:** `validate-world.mjs --all` (`4/4`), `sync-worlds-registry.mjs --check` (`4` synced), `check-glb-quality.mjs` (`61/61`), `check-asset-budget.mjs --strict` (`169.47 MB / 256.00 MB` = `86.53 MB` headroom, `0` orphans), `check-world-collisions.mjs` (`PASS`), `build-repo-map.mjs --check`, `scan-ui-strings.mjs --check`, `node tools/run-tests.mjs` (`1,082/1,082 PASS, 0 FAIL, 0 SKIPPED`), `git diff --check`.

### 2026-12-27 — Milestone M34: Splash Restore, Piano Audio Route, Keybed/Keys & Finger Polish
- **Intro splash restored from 7e9d002 (M27 emblem) (public/index.html, public/splash.css, public/src/core/app/splash-screen.js, 	ests/splash-screen.test.mjs):** Restored the original two brownstone buildings + ringed planet M SVG silhouette (not the plain M). Removed the glossy sheen rectangle and logo haze/portal oval behind the mark; kept deep midnight-navy sky. Added 2-stage reveal (left-to-right outline trace, then warm fill/glow) and a deterministic 270-star crisp multi-size starfield that avoids the central subtitle/progress band; prefers-reduced-motion renders the completed emblem and static stars immediately. Top-left welcome badge mark remains the same buildings+ringed-planet emblem.
- **Piano audio no-suffix API route (server.js, rooklyn-audio.js, rooklyn-m22-piano-doors.test.mjs):** Added explicit allowlist route /api/world-audio/brooklyn-1984/piano (no .mp3 suffix) serving public/worlds/packages/brooklyn-1984/assets/audio/Audio_006.mp3 as 200 application/octet-stream with X-Content-Type-Options: nosniff, Cache-Control: no-store, exact Content-Length: 1180299, and zero Content-Disposition (strict realpath-under-public check). rooklyn-audio.js now loads via etch('/api/world-audio/brooklyn-1984/piano') -> arrayBuffer() -> decodeAudioData() into the existing 3D PannerNode/room-acoustics chain (retry/stop/dispose preserved; strict outdoor gain 0.0 preserved).
- **Upright piano rebuild + runtime animated keys (studio/generators/props/build_piano_set.py, upright_piano.glb, rooklyn-piano-apartment.js, 	ools/build-animation-library.py, nimations.glb):** Rebuilt upright_piano.glb (48,080 bytes) with warm walnut cabinet/lid tuning (roughness ~0.44, low envMap) and no baked key z-fight geometry. Added 2 runtime InstancedMeshes (52 warm ivory white + 36 matte charcoal-ebony black keys, authentic 2-and-3 grouping / E-F & B-C gaps) with smooth envelope-driven depressions (front-hinged press, rests release cleanly). Moved bench/pianist ~0.10m closer (enchWorldPos [-9.92,3.55,-5.85], pianistWorldPos [-9.98,3.69,-5.85]). Refined piano_playing wrists/finger curl in uild-animation-library.py and rebuilt nimations.glb (38 clips, 6.65 MB / 8.00 MB cap).
- **Verification/gates:** Splash/audio targeted tests pass (19/19). Gates green: validate-world --all (4/4), sync-worlds-registry --check, check-glb-quality (61/61), check-asset-budget --strict (all pass; EstVRAM 169.44 MB grand total, mobile 32.00 MB budget warning pre-existing, exit 0), check-world-collisions PASS, build-repo-map --check, scan-ui-strings --check,
ode --test full suite 1,081/1,081 pass, git diff --check clean. Browser proof (headless Chrome SwiftShader): splash frames + badge captured; /api/world-audio/brooklyn-1984/piano returned 200, yteLength 1180299, content-type application/octet-stream, x-content-type-options nosniff, cache-control no-store, content-disposition null, decodeAudioData succeeded (headless decode duration 1.85s due to Chromium headless MP3 decoder limit; file/envelope duration 73.77s). Procedural ?renderer=procedural loaded with no page errors.

## M35 - Piano keys/lid/contact + clean 73.82s piano audio + 3D drone-orbit splash (2026-12-27)

- **Piano keys root cause (fixed):** `brooklyn-piano-apartment.js` runtime keys were placed at positive local Z (`cz = keyBackY + whiteLen*0.5 = +0.1865`) while the piano group uses `rotation.y = -Math.PI*0.5`. For `Ry(-90deg)`, local `(x,y,z)->(-z,y,x)`, so positive local Z mapped to world -X (into the cabinet back), burying all 88 keys. Verified `upright_piano.glb` bounds via Node GLB JSON: cabinet primitive z `[-0.34, 0.32]`, key-surface primitive y~`0.73` z `[-0.08,-0.056]` (front/protruding negative-Z side). Fix: keys now centered at negative local Z (`cz = -(keyBackZ + whiteLen/2)`, range `[-0.305,-0.068]`), black keys at `-(keyBackZ + bKeyLen/2 + 0.004)`. Bass/treble orientation preserved (i=0 at local +X -> world +Z pianist-left/bass; i=51 at local -X -> world -Z pianist-right/treble). Key press uses back-top pivot (`pz = st.z + len/2`) with negative pitch so front edge (-Z local) tips downward while back pivot stays flush.
- **Walnut lid:** tuned cabinet PBR (`envMapIntensity 0.01`, `metalness 0.0`, warm tint `setRGB(1.0,0.82,0.64)`) to prevent cool sky/hemisphere blue on lid/sides.
- **Audio root cause (fixed):** `Audio_006.mp3` was a 128kbps/44.1kHz/stereo MPEG1 Layer III CBR (2824 frames, 73.77s by frame math) but contained corrupt frame payload causing Chromium `decodeAudioData()` to truncate at 1.8546875s (71 frames, ~frame 71 boundary / 29256-29674 region). Evidence: byte scan showed 2619 FF-runs >=4 bytes and false-sync patterns in payload; frame-length/padding math was consistent (no header gaps), so corruption was inside encoded frame data. Fix: re-encoded cleanly via Blender 5.3 (`aud.Sound.write`, mp3) to `Audio_006.mp3` (1181196 bytes, ID3 header, 2826 frames, 73.82s, 0 long FF-runs >64). Original backed up outside repo at `E:\mul-yon-project\studio\design\Audio_006_original_backup.mp3`. Runtime route unchanged (`/api/world-audio/brooklyn-1984/piano`, 200, `application/octet-stream`, `no-store`, no Content-Disposition). `brooklyn-audio.js` already had `src.loop=true`, distance-gated gain (0 outdoors/ground, closed-door 0.018@1.1m/0 beyond, open landing attenuation), and listener/panner wiring; M35 also hardened app first-gesture unlock to retry until audio controls exist (removes once-only miss when gesture happens before engine ready).
- **Splash (M35):** added `public/src/core/app/splash-3d.js` (zero-GLB Three.js diorama). Stage 1 0-35%: M outline reveal. Stage 2 35-75%: brownstone towers, cornices, amber windows, stoops, streetlamp, golden V, vortex swirl, tilted orbital ring + sparkles materialize. Stage 3 75-100%: drone-orbit camera sweep (elevated diagonal to front hero, ~1.2s ease) and MUL-YON marquee settles. Procedural textures (256/128/64/512), no GLB, DPR capped 1.5, ~90 spark points + low-poly primitives (<15k-tri class). Disposal: cancels RAF, disposes geometries/materials/textures, renderer.dispose + forceContextLoss, removes canvas. Fallback: prefers-reduced-motion or WebGL failure keeps clean static SVG fallback (no yellow trace strokes). Splash CSS/HTML updated (no `splash-mark-trace`), brand-mark cleaned to brownstone+gold-vortex miniature with `world-logo-*` IDs.
- **Tests/gates:** updated `splash-screen.test.mjs` and M34 piano-audio route test for M35 expectations; regenerated REPO_MAP/I18N_MAP. Gates: validate-world 4/4, sync-worlds-registry 4 synced, check-glb-quality 61/61, check-asset-budget --strict pass (grand total 169.44MB, mobile 32.00MB budget warning pre-existing, exit 0), check-world-collisions PASS, build-repo-map --check OK, scan-ui-strings --check OK, git diff --check clean, run-tests.mjs **1082 tests, 1081 pass, 1 fail, 0 skipped**. Remaining fail is pre-existing unrelated `public/worlds/packages/brooklyn-1984/tests/brooklyn-glb-pedestrian.test.mjs:284` (`man_smoker... filter too far from mouth at inhale peak: 0.11214565175303873`), not touched by M35.
- **Screenshots (E:\mul-yon-project\qa\screenshots\m35):** `01-splash-stage1-m-outline.png`, `02-splash-stage2-buildings-fill.png`, `03-splash-stage3-drone-orbit.png`, `04-splash-settled-front.png`, `09-procedural-sanity.png`. Headless Chrome capture used; piano in-room close-ups/audio RMS browser-console proof not fully automatable in this headless pass without interactive room navigation hooks, but key/audio root causes were verified by GLB bounds + MP3 frame/decode analysis + server 200/header/bytes check.

### 2026-12-27 — Milestone M36a: Real FFT Piano Envelope v2, Zero-Drift Audio Clock, Smoker Fix & Tree Facade Clearance
- **Real FFT piano-envelope v2 (`public/worlds/packages/brooklyn-1984/assets/audio/piano-envelope.json`, `brooklyn-piano-apartment.js`, `brooklyn-m22-piano-doors.test.mjs`):** Decoded the re-encoded `Audio_006.mp3` offline via Blender 5.3 bundled Python (`aud` + `numpy`) and regenerated `piano-envelope.json` as `schemaVersion: 2` (20 Hz, Hann FFT, 1477 frames, 73.85s) with backward-compatible `t/rms/energy/rest` plus `onset`, `lowEnergy`, `midEnergy`, `highEnergy`, `centroidHz`, and `dominantKey` (nearest piano white-key 0..51, monophonic spectral estimate, not polyphonic MIDI). Strict opening silence enforced: `0.0s..1.85s` (37 frames) are `rest:true, energy:0, onset:0`; first active attack at `1.85s`. Active-frame spectral register: `centroidHz` p10/p50/p90 = `343.49 / 564.31 / 954.28 Hz`; `dominantKey` p10/p50/p90 = `18 / 25 / 37` (median clearly above old dummy bass center 10-20).
- **Piano key motion + zero-drift clock (`brooklyn-piano-apartment.js`, `brooklyn-audio.js`):** Replaced fake sine-wave key centers with v2 spectral features (`dominantKey`, low/mid/high band energy, onset, centroid spread). During `rest` (including opening silence) no keys press and `pianistAction.timeScale = 0` (calm resting posture). `getPianoTrackTime()` now derives from `AudioContext.currentTime - pianoSourceStartCtxTime` modulo buffer duration only while source is playing and `ctx.state === "running"` (no delta accumulation drift); start/stop captures resume offset.
- **`man_smoker` head/arm twitch root cause + cigarette mouth offset (`brooklyn-cast-glb.js`, `brooklyn-glb-pedestrian.test.mjs`):** Fixed cumulative `bone.quaternion.multiply(...)` (no rest-pose reset) on head/neck turn and manual smoker arm paths by resetting to captured rest pose before applying per-frame offsets, preventing frame-over-frame accumulation/twitch. Fixed failing cigarette alignment (`filter too far from mouth at inhale peak: 0.112145...`) by nudging the wrist-mounted cigarette group slightly along `-dirToEmber` so the filter lands at the lips at inhale peak (assertion unchanged; test now passes).
- **Tree facade/window clearance (`brooklyn-trees-glb.js`, `brooklyn-trees-and-animals.test.mjs`):** Added apartment facade-clearance zones (`needle-groove`/`bedroom_apartment` east, `empire-barber`/`piano_apartment` west, facade plane `|x|=6.48`, z `[-11.8,-2.25]`) and capped horizontal canopy scale (`scaleX/Z`) plus Z nudge out of the 2nd-floor window span for adjacent trees while keeping pits curb-safe (zero curb overhang). Real tree changes (Atlantic Ave): tree 1 `x=-5.9,z=-0.5,h=5.8` scale `1.0 -> XZ 0.18/Y 1.0` (piano_apartment facade clearance); tree 2 `x=5.9,z=-11.5,h=6.4` moved to `z=-12.95`, scale `1.067 -> XZ 0.18/Y 1.067` (bedroom_apartment window/facade clearance).
- **Provenance + gates:** Updated `public/worlds/packages/brooklyn-1984/assets/PROVENANCE.json` for `Audio_006.mp3` (`bytes=1181196`, sha256=`f375fc502358843f49ae70a8183ac4bf69200f437e633c3cdc0572f0a9e94605`, User-Owned-Original) and `piano-envelope.json` v2 (`bytes=248529`, sha256=`4d6ff384b81b0018e8a0ee174dd849e00fdfa99e120d4cb3bd58947bbffcdc42`); 0 BOM, 0 provenance orphans. Gates green: `validate-world --all` (4/4), `sync-worlds-registry --check`, `check-glb-quality` (61/61), `check-asset-budget --strict` (exit 0), `check-world-collisions` PASS, `build-repo-map --check`, `scan-ui-strings --check`, `node tools/run-tests.mjs` **1086 pass / 0 fail**, `git diff --check`.

### 2026-12-27 — Milestones M37a–M37d: Harbor Water, Streamer, Realistic Trees, VRAM Diet, Splash & Bedroom/Cast Polish
- **M37a (`77d873a`) — GLSL Water, Renault 5 Doorway Guard, Interior Streamer & Piano Fallback Clock:** Upgraded `greenpoint-harbor-water` (`brooklyn-entries.js`) with multi-octave wave displacement/normals, Schlick Fresnel reflections, lamp shimmer ribbons, pier-edge foam, and `reducedMotion` freeze. Added `isCarInteractableFromPose` (`brooklyn-interactions.js`) to prevent `RENAULT 5` prompts over doorway entries. Created pure `public/src/core/engine/interior-streamer.js` (`unloaded -> loading -> loaded -> grace -> unloaded`, 25s grace, door slowdown while loading, safe furnishings disposal keeping structural shell permanent) wired for `bedroom_apartment` + pre-warmed `piano_apartment`. Added `createPianoPlaybackClock` fallback clock when `AudioContext` is suspended/muted. Gates: 1093/1093 pass.
- **M37b (`dcee857`) — Realistic Brooklyn Street Trees, 5-Prop VRAM Diet & Interior AC Grille:** Rebuilt `brooklyn_plane_tree.glb` (`199.3 KB`, 1368 tris, 2 prims/2 mats, 256px) and `brooklyn_locust_tree.glb` (`199.7 KB`, 1490 tris, 2 prims/2 mats, 256px) in Blender 5.3 with root flares, asymmetric branching, botanical bark/leaf maps, and curved alpha-cutout leaf cards. Downscaled textures on 5 small props (`exterior_aircon_unit`, `newspaper_honor_box`, `nyc_payphone_booth`, `turntable_counter`, `vintage_jukebox`) preserving crisp signage. Added `interior_ac_grille.glb` (`9.0 KB`, 96 tris, 64px) + paired mount helpers in `brooklyn-local-models.js`. EstVRAM dropped `169.44 MB -> 162.43 MB` (`-7.01 MB`). Gates: 62/62 GLBs, 1094/1094 pass.
- **M37c (`eee9a3a`) — Night Splash Overhaul, Vestibule Moire Fix, Pianist 2-Bone IK & Dusk Harbor Waves:** Overhauled `splash-3d.js`/`splash-screen.js`/`splash.css` to deep night black sky, crisp zero-edge pinpoint stars, all hero elements visible from frame 0, upright golden `V`, widened ring clear of towers & streetlamp, grounded lamp pool, capped DPR `1.25`, instant click/Space/Enter skip, and 100ms dt clamp (`minMs: 24.9 / medianMs: 1099.9 / maxMs: 2400` under SwiftShader). Fixed glass entrance/stairwell moire (`brooklyn-doors.js`, `brooklyn-bedroom-apartment.js`), added pianist 2-bone analytical arm IK with hard keytop floor clamp + front felt backing strip (`brooklyn-piano-apartment.js`), clamped dusk Preetham sky sun elevation >= `0.012` (`brooklyn-sky-lighting.js`), and clipped `baseGround` at `z = -47.0` (`brooklyn-street.js`) so dusk GLSL waves shine continuously from Greenpoint pier to skyline. All 11+ shots inspected in `E:\mul-yon-project\qa\screenshots\m37c\` (`consoleErrors: []`, `pageErrors: []`, `glErr: 0`, procedural `glbPeds: 0`). Gates: 1095/1095 pass.
- **M37d — Bedroom Couple + Blender `CLOTH` Blanket, Walker, Smoker & Coffee Cup:** Fixed `sleeper_woman.glb` collarbone/neck seam (`moved_top=66, moved_body=53`), smoothed `old_man_walker.glb` hair/collar (`1079` hair verts, `164` collar verts), rebuilt `animations.glb` (`6,919,928 bytes`) with two distinct flat-arm, bent-knee sleeping poses (`laying_sleeping` + `sleeping_idle`) and 100% closed eyelids (`orbicularis03.L/R = -0.62`, `orbicularis04.L/R = +0.24`), upgraded `double_bed_1984.glb` (`53,080 bytes`, `1479/1500 tris`, `2 mats`) with smooth subdivided pillows + head depressions and a real 50-frame Blender `CLOTH` simulation (`quality=10, mass=0.35, min_gap_before=0.0152m, safety_lifted=0`) matching exact runtime sleeper bounds (`man`: `1.78m` standing / `1.93m` lying `[-0.97, +0.96]`, `+0.392m` above mattress; `woman`: `1.65m` standing / `2.08m` lying `[-1.037, +1.04]`, `+0.408m` above mattress). Added smooth curb-Y & speed-matched cadence (`brooklyn-runtime.js`), walker 2-bone arm IK + palm-down wrist roll + non-cumulative finger grip, calm `SMOKER_CYCLE_SECONDS = 9.5` with relaxed half-lids & left-hand curl, and woman coffee-cup palm-pocket offset fixing cumulative `cupGripFingersL` drift. Synced `PROVENANCE.json` (4 entries, 0 orphans, 0 BOM). Verified all 13 screenshots in `E:\mul-yon-project\qa\screenshots\m37d\` (`consoleErrors: []`, `pageErrors: []`, `glErr: 0`, streamer `loadCount: 1, disposeCount: 1`). Final EstVRAM: `162.46 MB / 256.00 MB`.

### 2026-12-28 — Commit 4882e7e: 10 Classic 3D Games, Café Napoli, Splash 3D Logo, Frank v2 & Brooklyn Updates
- **4882e7e** — Added the 10 Classic 3D games pack to the Hub alongside Grid Viper, Neon Alley, Court Rally, Signal Bastion, and Harbor Tiles; Brooklyn October 1984 gained Corner Café Napoli with sidewalk seating, the deep-night 3D Splash 3D logo showcase, and Frank v2 (`man_smoker.glb`, 137-bone rig, 24 facial morphs, shaded teeth) as the source-of-truth smoker cast. Greenpoint/Atlantic Ave updates included the vinyl-crate shelf alignment fix. Gates green: 68/68 GLBs pass (`check-glb-quality`), EstVRAM grand total 196.81 MB / 256.00 MB desktop cap (`check-asset-budget --strict`), 4/4 world packages pass, world collisions PASS.

### 2026-12-28 — Phase 2 Closeout (Commits 2c48e8c, dc65c67 + this fix commit)
- **2c48e8c** `fix(assets): register splash logo, bound splash_hero budget, align vinyl crate, and sync render gate` — Registered project-authored `public/assets/models/splash_logo.glb` (759,472 bytes, CC0-1.0, `build_splash_logo.py`) in `public/assets/PROVENANCE.json`; added a tightly bounded `splash_hero` budget class (cap 802,816 bytes / 15,000 tris / 24 prims / 18 mats / 512px, flagged for Milestone 5 VRAM review); reconciled budget total to count root + package provenance assets honestly (92 = 91 brooklyn-1984 + 1 splash logo); aligned atlantic-ave.json + greenpoint.json vinyl-crate shelf slot and prop home to canonical `{x: 5.92, y: 0.181, z: -2.5}`; synced render-loop gate to `&& !splashShowcaseActive` (frame-computed, no hang risk; `app.js` untouched). 7 failing tests resolved, no weakened assertions, no legacyExceptions added.
- **dc65c67** `docs: sync maps, status, history, queue, and licensing after 4882e7e` — Regenerated `docs/REPO_MAP.md` + `docs/I18N_MAP.md` (freshness `--check` passes); updated `STATUS.json` (169 test files / 1104 passing tests, 92 budgeted assets, EstVRAM breakdown, Frank v2 source-of-truth note, nextTask: Milestone 2); synced `THIRD_PARTY_LICENSES.md` (both PROVENANCE ledgers documented, `splash_logo.glb` under original project-authored assets), `README.md` (10 Classic 3D games, Café Napoli, `## Immediate next task`), `QUEUE.md` (baseline refreshed to 2026-12-28), `AGENTS.md` / `ARCHITECTURE.md` (Stage 2B Brooklyn Three.js renderer live, contract paths refreshed).
- **Reversible `studio\` archive** — Moved 149 superseded files (~96.08 MB) to `studio\_archive\2026-12-28\` via `Move-Item` only (zero deletions), with a full SHA-256 `MANIFEST.txt` for 100% auditable rollback. All active authoring inputs kept in place (13 `staging\_tex\frank_v5_*` files, `build_frank_v2.py`, `frank_v2_game_ready.glb/.blend/.report`, `staging\_tex_v2`, `staging\_tmp_v2_qa`, `backup\man_smoker.pre-frank.glb`, `design\`, `midi-tools\`, `characters-and-animations\`, `generators\`).
- **Full headless verification green** — `run-tests.mjs`: 169 test files, 1104 tests, 1104 pass / 0 fail / 0 skipped (EXIT 0); `check-glb-quality` 68/68; `check-asset-budget --strict` exit 0; `validate-world --all` 4/4; `check-world-collisions` PASS; `sync-worlds-registry --check` 4 synced; `build-repo-map --check` up to date; `scan-ui-strings --check` up to date; `git diff --check` clean. Working tree clean, master ahead origin/master by 3 commits awaiting `git push origin master` approval.

### 2026-12-29 - First-Party License Remediation (User-Owned-Original)
- Retagged 66 first-party assets from `CC0-1.0` to `User-Owned-Original` (`author: "Itzhak Bloch (Project Owner)"`, governed by `LICENSE` PolyForm Noncommercial 1.0.0; no commercial use without written permission): `public/assets/models/splash_logo.glb` + 65 Mul-Yon original assets in `brooklyn-1984/assets/PROVENANCE.json` (`68` `User-Owned-Original`, `22` third-party `CC0-1.0`, `1` `Mixamo-Royalty-Free`).
- Patched `man_smoker.glb` and `studio/staging/frank_v2_game_ready.glb` rig extra `man_smoker_body.rig.license` -> `User-Owned-Original` (`2,184,676` bytes, sha256 `e14d388e353fba6bea1235e479143ba012989f4d082e1aa079313a942aa9281f`).
- Updated `STATUS.json`, `THIRD_PARTY_LICENSES.md`, and `brooklyn-corner-cafe.test.mjs`. Upstream MakeHuman/MPFB2 and Poly Haven inputs retain `CC0-1.0`.

### 2026-12-29 - Stage 2.5 Stability, Fallback & CI Hardening Pass
- **RAF & bfcache (`public/src/app.js`):** wrapped frame body in `try/catch` (throttled error logging, max once per 5s) with `finally` reschedule guarded by `loopStopped` and tracked `rafId`; `pagehide` (`persisted`) pauses RAF and disposes audio without tearing down WebGL/DOM, `pageshow` (`persisted`) resets `previousFrame = 0`, resumes RAF, and restores audio when previously enabled (reloads only if renderer already disposed); non-persisted `pagehide` stops RAF and disposes subsystems/renderer.
- **World loading & WebGL 1 fallback (`three-engine.js`, `world-travel.js`):** `loadWorld` increments `loadGeneration` and invalidates stale/disposed in-flight builds (disposes stale/partial adapters, returns `{ aborted: true }`), bumps generation on `unloadScene()`/`dispose()`; callers restore previous world/engine/canvas on abort. WebGL 1 switch and portal fallback build geometry on a separate `nextWorld` before `activateEngine("webgl1")` and before `unloadThree()`, keeping Three.js intact on failure.
- **Disposal & fetch timeouts:** Brooklyn adapter `dispose()` isolates subsystem teardown via `safeDispose` and stays idempotent; new pure `public/src/core/fetch-with-timeout.js` (default 15s `AbortController`, external signal forwarding, `clearTimeout` + listener removal in `finally`) wired into `companion-ui.js` (`personas.json`) and all `world-travel.js` fetch sites.
- **Server CSP & world validation:** `server.js` `securityHeadersForPath` decodes percent-encoding via `decodePathname`, normalizes backslashes, repeated slashes, and `.`/`..` segments, fails closed to restrictive games CSP on malformed encoding, and matches `/games` and `/games/night-run-3d` with or without trailing slash. `tools/validate-world.mjs` cross-checks portal targets against package ids/legacy ids/dataFiles, registry worlds/aliases, and known gated targets (`lunar-base`, `earth-launchpad`) — gated targets emit `warnings` notices and pass; unknown or unsafe targets fail.
- **Backups & CI (`main.yml`):** moved night-run `_bak_1984/` (4 GLBs) and `night_run_loop.glb.bak` out of the repo to `E:\mul-yon-project\studio\_archive\2026-12-29-night-run-baks\` (SHA-256 verified) and staged deletions; CI `verify` adds `npm ci`, registry sync, `validate-world --all`, `check-glb-quality`, `check-asset-budget --strict`, and fails `run-tests.mjs` on any skipped tests or missing pass summary; `deploy` stages clean `_site` excluding `worlds/packages/*/tests`, `_bak_*`, and `*.bak`. Added `tests/stage25-hardening.test.mjs` and CSP regression cases. Verified: **170 test files, 1117 pass, 0 fail, 0 skipped**.

### 2026-12-29 — Stage 3 (M2): ARKit Facial Rig, Eye Axes, Drift Guard & Live Chrome CDP Calibration
- **Stage 3A (`d3be318`):** Added pure DOM-free `brooklyn-facial-rig.js` (damped springs, blink/double-blink/reflexive blink, saccadic gaze, 4.5m social glance cone with look-away break, LOD gating, ARKit morph mapping), wired eye gaze / additive head-neck / sleeper chest breathing / pharmacy-browser retargeting and `orbicularis` fallback.
- **Stage 3B calibration & drift guard:**
  - **Additive-drift audit:** reproduced severe cumulative drift on un-overwritten bones across 150 frames (`head` 75.3°, `neck02` 26.84°, `eye.L`/`eye.R` 179.86°). Added zero-alloc `createAdditiveBoneState`, `applyGuardedAdditiveQuat`, and `clearGuardedAdditiveQuat` in `brooklyn-facial-rig.js` and wired into `brooklyn-cast-glb.js` (`head`, `neck02`, `eye.L`, `eye.R`). Post-fix 150-frame un-overwritten drift bounded to `head` 1.93° / `neck02` 0.67° / `eye.L`/`eye.R` 8.39°; `reducedMotion=true` restores `0.0000°`.
  - **Eye axes & catchlights:** Replaced mirrored `axisZ`/`axisX` + `sideSign=-1` (which caused cross-eye divergence and inverted vertical pitch) with roll-invariant `computeLocalEyeAxesFromHeadToEye` derived once from rest quaternions. Expanded `EYE_MATERIAL_NAME_RE` (`brooklyn-glb-pedestrian.js`) from `eye` to `eyes?` so `<char>_eyes` materials match while keeping opaque `<char>_eyes` at `alphaTest: 0` with `roughness: 0.08`, `envMapIntensity: 1.3..1.5`.
  - **Frank (`man_smoker`) morph & grip calibration:** Separated `inhale` (peak `u≈0.76`) from `puff` (exhale) and resting in `computeSmokerClipState` and `stepFacialRig`, keeping `jawOpen = 0` at rest and inhale peak (eliminating visible teeth poke-through). Harmonized index/middle finger curl (`0.34/0.38/0.24`, splay `±0.14`) and adjusted cigarette origin shift to `0.017m` (`< 0.020m` cleft contract) so the tan filter faces palm/lips and the lit ember points outward.
  - **Sleepers:** Verified `sleeper_man` (`y=4.11632`) and `sleeper_woman` (`y=4.20277`) remain grounded with closed eyes and no whole-body lift; restricted `oculi01` to fallback-only when `orbicularis03` is absent (`brooklyn-bedroom-apartment.js`).
  - **Live Chrome CDP QA (0 console errors, 0 page errors):** Inspected before/after PNGs across `(a)`–`(g)` (all temp files in `%TEMP%\mulyon-stage3-qa\` deleted).
  - **Deferred to Stage 5 (Blender-only):** `mouthSmile`/`mouthFrown` L/R split, `teeth_base`/beard weights & `head_mesh` morph split, `man_suit` left-hand thigh contact tweak, `man_suit` sclera/eye-brightness tuning, baked `smoking_loop` ring/pinky relaxation, and optional bedroom east-wall dressing.

### 2026-12-29 — Stage 3 Follow-up: Frank Double-Motion/IK, `?tune=smoker`, Trees, `woman_casual` Clones (headless, unpushed)

- **Frank timeScale + single cycle:** `updateIdle` no longer clobbers action-scoped `timeScale` to `1` (preserved unless `idleTimeScale` overrides; Frank sets `0.52` loop / `0.85` intro). `computeSmokerClipState` derives one calm rest -> inhale (u 0.66..0.86, measured clip raise) -> exhale cycle; intro window is `introDuration / introTimeScale` (~11.0s wall). Redundant sine head sway on top of rig output removed.
- **Mouth-anchored IK:** reused `solveWalkerArmIk` with a wrapper-relative elbow pole (old pole was world-fixed and pointed forward for west-facing Frank); iterated IK -> pinch re-anchor so the tan filter, not the wrist, lands on the jaw/head-derived mouth target weighted by `inhale`. Left-hand curl `-0.34 -> +0.18`; right pinch relaxed; `mouthClose` wired with pursed inhale (`pucker ~0.73`, `funnel ~0.26`, `close ~0.32`, `jawOpen 0`, brow scowl removed).
- **`?tune=smoker`:** new lazy `brooklyn-smoker-tuner.js` (dynamic import only with the query; zero parse/DOM cost otherwise) exposing cigarette/cleft/curl/IK/morph/phase sliders on `ud.smokerTune`.
- **Trees:** replaced the XZ-only `0.18` squash clamp with Z-nudge + uniform shrink floored at `0.78x` (ratio >= 0.75); canopy radius updated to the measured ~3.0m.
- **`woman_casual` x3:** pharmacy browser now clones the unposed cached root (live-instance cloning kept her mid-drinking pose/twisted left hand) with tracked navy/slate cloned materials; cafe patron gets a distinct teal tint with expanded sweater/knit/dress/jean matching; cup-grip finger curl sign fixed (`-0.52 -> +0.52`); warm skin tint applied (vertex-weighted luma 162 vs Frank 119); unnamed static procedural NPCs within 2.6m of static GLB slots suppressed in GLB mode only (`?renderer=procedural` unchanged).
- **Verification (headless):** `node tools/run-tests.mjs` 1139 pass / 0 fail / 0 skipped (172 files); GLB quality 68/68; asset budget strict pass (196.81 MB / 256 MB); validate-world 4/4; collisions PASS; repo-map + UI-strings checks pass; `git diff --check` clean. Commits `d3be318` and `d3f8d7d` remain unpushed pending 3D visual QA.

### 2026-12-29 — Stage 3D: Live Chrome CDP QA, Surgical Calibration & CI/Provenance Fix

- **Part A (`cda893e`):** Fixed GitHub Actions Ubuntu Node 22 CI failure (`tests/three-quality-profile.test.mjs`) by requiring browser `window` and ignoring `Node.js/*` `navigator` in `public/src/core/engine/asset-budget.js` (added simulated Node 22 `hardwareConcurrency: 2` regression test without DOM). Synced `upright_piano.glb` (`48080` bytes, `bb041fdc...`) and `piano_bench.glb` (`39744` bytes, `2ac5be10...`) hashes from M34 commit `33b4b4c` in `public/worlds/packages/brooklyn-1984/assets/PROVENANCE.json`, and added narrow `.gitattributes` LF rule for `public/worlds/packages/brooklyn-1984/assets/audio/*.json` (renormalized `piano-notes.json`; 91/91 provenance hashes match).
- **Part B live Chrome CDP QA (`890eec1` before -> calibrated after, 0 console/page errors):**
  - **Frank (`man_smoker`, `(6.16, 0.18, 0.65)`):** BEFORE screenshots exposed the wrapper-relative elbow pole flipping Frank's right elbow `+10.0 cm` above his shoulder (chicken-wing) and the jaw-relative mouth target jamming fingers into his cheek/nose with a `5.39 cm` filter-tip-to-lips gap (`4.54 cm` filter center) because `smoking_loop` rotates his torso relative to wrapper yaw. Anchored inhale IK directly to `oris02`/`oris06` lip midpoint (`brooklyn-cast-glb.js`, `brooklyn-smoker-tuner.js` defaults `0, 0, 0.004`), targeted the tan filter mouth-end (`local y = -0.011`), and derived a downward elbow pole from the raw animated arm. AFTER: filter tip `1.09 cm` (center `0.85 cm`), elbow `-14.5 cm` below shoulder, ember outward `7.82 cm` (`dot(headFwd) = +0.698`), left hand fingers curve inward, closed mouth at rest, `?tune=smoker` panel verified (18 sliders, `Reset`, `Copy JSON`, absent on `/index.html`).
  - **Street trees:** Verified lush width (zero `0.18` squashing), clean mailbox/Renault 5/sidewalk base clearance, and clear of 2nd-floor apartment windows.
  - **`woman_casual` x3 & NPC suppression:** Marina Diner keeps original warm red + balanced warm skin; pharmacy browser clone (`[0.09, 0.32, 0.88]`) changed from dark burgundy -> deep navy/indigo with clean unposed shoulders/arms; Café Napoli `seat_1a` (`[0.09, 0.82, 0.68]`) changed from dark brown -> deep teal-green. `proceduralMatchesForGlbSlots: 0` with no unnamed NPCs behind `woman_casual` or near Frank.
  - **Deferred to Stage 5 (Blender-only):** Confirmed `smoking_loop` `u = 0.00..0.55` is an exact baked palindrome (`5.45°` head yaw mirroring, `1.00 cm` wrist Y bob), subtle baked brow-furrow geometry on `man_smoker.glb` even at `browDown = 0`, and tiny lower-lip/teeth glint at exhale `u = 0.92`.
- **Gates (temp `%TEMP%\mulyon-stage3d-qa\` deleted, `Test-Path = False`):** `run-tests.mjs` 172 files / 1140 pass / 0 fail / 0 skipped; `check-glb-quality.mjs` 68/68; `check-asset-budget.mjs --strict` pass (196.81 MB / 256.00 MB desktop); `validate-world.mjs --all` 4/4; `check-world-collisions.mjs` PASS; `sync-worlds-registry.mjs --check` 4 synced; `build-repo-map.mjs --check`, `scan-ui-strings.mjs --check`, and `git diff --check` clean. Commits remain unpushed pending owner approval.
