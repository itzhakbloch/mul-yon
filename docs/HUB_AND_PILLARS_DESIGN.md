# Hub & Pillars Design (Overnight Build)

Branch: `feat/hub-and-pillars` (based on `ecd076c`)

## Scope delivered

1. **Standalone Launcher Hub** (`public/launcher.html`, `public/launcher.css`, `public/src/hub/**`, `public/src/hub-ui/**`)
2. **Spatial Audio pillar** (`public/src/pillars/spatial-audio/**`) — complete M1-M4 pure module
3. **Events pillar** (`public/src/pillars/events/**`) — complete M1-M4 pure module
4. **Education tours/quiz module for launcher** (`public/src/hub/education-tours.js`) — pure, deterministic, no PII

### Guardrail note (H7 blocker)
`public/src/pillars/education/` already exists on this branch as a merged pillar (queue status: MERGED, different schema/engine scope). The task requested creating `public/src/pillars/education/**` (NEW) but also required **no edits to any existing pillar/test**. To avoid overwriting merged pillar work, I did **not** modify `public/src/pillars/education/**`. Instead I added `public/src/hub/education-tours.js` + `tests/hub-education.test.mjs` to provide the requested guided-tour/quiz content for the launcher in an allowed path. The existing education pillar remains untouched.

## Module map

### Hub (pure data/routing)
- `public/src/hub/hub-registry.js`
  - `listHubModules()`, `getHubModule(id)`, `validateHubRegistry()`, `validateHubModule()`
  - Declarative catalog: `multiverse`, `shops`, `games`, `maps`, `education`, `events` (id, titleKey, subtitleKey, status, route, entryTarget, iconKey, realmAware, featureFlag, requiresWebGL, sortOrder). Relative paths only.
- `public/src/hub/hub-router.js`
  - `parseHubRoute(hash)`, `buildHubHash(routeId, params)`, `buildWorldLaunchHref(worldId, {base})`, `isSafeRelativeHref(href)`
  - `createHubHistoryState()`, `navigateHubHistory()`, `goBackHubHistory()`, `goForwardHubHistory()`
  - Allowlist routes: `#hub #shops #games #maps #education #events #launch/multiverse?world=...`
  - Blocks schemes/open redirects/absolute URLs; sanitizes params; known worlds: `atlantic-ave`, `greenpoint`.
- `public/src/hub/hub-i18n.js`
  - `HUB_DEFAULT_LOCALE='he'`, `getHubLocaleDirection()`, `t(locale,key)`, `getHubI18nParityReport()`
  - Full HE/EN key parity (RTL default, LTR toggle).
- `public/src/hub/shops-catalog.js`
  - Demo catalog (`isDemo: true`), `filterProducts()`, cart reducer (`addToCart/updateCartQuantity/removeFromCart/getCartTotalMinor`), wishlist toggle, JSON round-trip.
  - Integer minor-units (ILS agorot) only; rejects non-integer/negative/NaN/overflow quantities.
- `public/src/hub/commerce-adapter.js`
  - `createDemoCommerceAdapter({nowMs})` implementing `listProducts/getInventory/createCheckoutIntent/verifyOrderStatus/refundOrder`.
  - Rejects forbidden PII/payment fields and invalid amounts. Demo only, no real charges.
- `public/src/hub/games-index.js`
  - Declarative game directory (Grid Viper ready/in-world + planned clean mini-games), local high-score schema (`recordHighScore/getHighScores`), non-PII nickname tag, deterministic tie-breaking, bounded cap.
- `public/src/hub/maps-index.js`
  - World atlas from real `public/worlds/**` metadata (Atlantic Ave `brooklyn-1984`, Greenpoint `greenpoint-1984`, era realm). Safe launch href builder, realm/env/safe-zone/status filters, recent/bookmark LRU reducer with JSON round-trip.
- `public/src/hub/education-tours.js`
  - 4 grounded bilingual tours (`brooklyn-waterfront-architecture`, `harbor-marine-science`, `orbital-mechanics-basics`, `everyday-street-physics`), tour progress state machine, multiple-choice + numeric-tolerance quiz evaluator, JSON round-trip, PII rejection.

### Hub UI (DOM only, no innerHTML for dynamic data)
- `public/launcher.html` — standalone entry portal (RTL default). Sections: hub grid, shops, games, maps, education, events.
- `public/launcher.css` — dark/warm architectural theme, responsive (desktop/tablet/mobile), reduced-motion, no external fonts/imports.
- `public/src/hub-ui/storage-safe.js` — safe localStorage wrapper (quota/private-mode safe).
- `public/src/hub-ui/main.js` — renders hub, routes, locale toggle, shops cart, games/maps/events/education views. Uses safe DOM APIs (`textContent`/`createElement`); optional dynamic import wiring for pillars with demo fallback.

### Pillars (pure, no DOM/WebAudio/network/PII)
- `public/src/pillars/spatial-audio/` (`init/update/dispose`)
  - `schema.js`: buses (`master/ambience/sfx/ui/spatial`), emitter/zone/listener validation, zone kinds (`street, interior-room, waterfront, underwater, space-cockpit, vacuum`).
  - `attenuation.js`: distance attenuation (`linear/inverse-clamped/exponential`), stereo pan, Doppler clamp (0.5..2), occlusion lowpass, underwater muffling, hard vacuum exterior silencing.
  - `soundscape-mixer.js`: deterministic voice limiter/priority stealing, bus mix/mute, smooth gain ramping, day/dusk/night ambient bed levels.
  - `index.js`: `init, update, dispose, registerEmitter, removeEmitter, setListener, registerZone, setBus, setSoundscape, getRenderPlan`.
- `public/src/pillars/events/` (`init/update/dispose`)
  - `schema.js`: event records (HE/EN, realm, worldId, safe-zone required, start/end epoch ms, recurrence, capacity, category enum), PII rejection.
  - `scheduler.js`: active/upcoming/past classifier, overlap detector, bounded recurrence expansion, UTC formatting, RFC-5545 `.ics` export (escaped text, CRLF).
  - `rsvp-store.js`: anonymous opaque-token RSVP/bookmark, capacity clamp, waitlist FIFO promotion, JSON round-trip, PII rejection.
  - `index.js`: `init/update/dispose`, `listDemoEvents`, `listEvents`, `getActiveEvents/getUpcomingEvents`, `toggleRsvp`, `exportEventIcs`, `getConflicts`, `createEventsPillar`.

## Morning switchover (minimal, keeps `index.html` untouched)
`index.html` remains the 3D Multiverse entry. To make the launcher the default landing page:
1. Add a small `public/index-redirect.html` or rename strategy **only in a follow-up commit on master** (do not do this on feature branch): simplest safe option is to update the Pages entrypoint config or add `public/home.html` alias and set Pages to serve `launcher.html` as root. **No change to `index.html` required.**
2. Alternatively add one line in `index.html` top-level nav linking to `./launcher.html` (and launcher already links back to `./index.html?world=...`).
3. Recommended: keep `index.html` as 3D world and make `launcher.html` the repo/Pages landing page by swapping the Pages publish target or adding a tiny root `index.html` that links/redirects to `./launcher.html` while preserving the existing 3D file renamed to `world.html` — **only with explicit owner approval**.

## Future server-side payment provider plug-in (NO credentials in static client)
- Plug point: `public/src/hub/commerce-adapter.js` exports `createDemoCommerceAdapter()` with the provider-agnostic interface (`listProducts`, `getInventory`, `createCheckoutIntent`, `verifyOrderStatus`, `refundOrder`).
- A real provider adapter must implement the same interface and be selected by a server-side/config boundary.
- **Never store API keys, secrets, payment credentials, or webhook secrets in `public/` static files.** Real checkout must be created/verified by a server endpoint; client only receives opaque order/intent IDs.
- The current demo adapter is explicitly `isDemo: true` and returns demo statuses only.

## Honest visual checks (human browser)
1. Open `public/launcher.html` locally (static server) at desktop `1280x720`: hub grid shows 6 modules (Shops/Games/Maps/Multiverse 3D/Learning/Events), Hebrew RTL default, dark warm theme.
2. Click `English` toggle: layout flips to LTR and strings switch; toggle back to Hebrew.
3. Open Shops: search/filter, add demo items to cart, quantity +/- , total updates in integer ILS; checkout shows demo order id only.
4. Open Maps: filter by realm (Era/Real-world/Fiction), open Atlantic Ave / Greenpoint deep links to `./index.html?world=...`.
5. Open Events: RSVP toggles locally, Export ICS downloads a `.ics` file.
6. Open Education: 4 grounded tours render; Start shows detail panel.
7. Mobile viewport `390x844`: cards stack to single column, controls remain tappable, no horizontal overflow.
8. Keyboard: Tab reaches cards/buttons, Enter/Space activates, Escape returns to Hub.
9. Reduced-motion: with OS reduced-motion enabled, transitions are minimized.

## Verification (H9)
- `node --check` on every new `.js` file: PASS
- `JSON.parse` on every new `.json` (`pillar.json`): PASS
- Determinism scan (no Math.random/Date.now/performance.now in `public/src/hub/` and `public/src/pillars/`): PASS
- `node --test tests/*.test.mjs`: PASS (see final report)
- `git diff --check`: PASS
- `git status`: only allowed paths / clean after commit

## Notes / follow-ups
- Wire `launcher.html` as default landing only after owner decision (keep `index.html` as 3D entry).
- Wire `events` pillar live data into launcher by replacing demo fallback when pillar API stabilizes.
- Existing merged `education` pillar remains authoritative; hub `education-tours.js` is a launcher-content adapter and can be reconciled with pillar API in a follow-up.
- No third-party deps/assets added; no `THIRD_PARTY_LICENSES.md` update required.
