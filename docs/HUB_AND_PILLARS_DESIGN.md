# Mul-Yon Hub & Pillars Design

Integrated on `master` via `feat/hub-and-pillars`, `feat/arcade-maze`, and `feat/standalone-arcade-pack`.

## Host Visual Identity Reused (Read-Only)
The Launcher Hub and standalone `Grid Viper` page inherit Mul-Yon's existing design system directly from `public/index.html` and `public/styles.css` (without modifying either file):
- **Brand mark & favicon**: Circular gradient seal (`mulyon-ring`, `mulyon-arch`, crown dot `#f2c166`) and `MUL-YON.` wordmark (`#e8f0f3`, `#7ee0c6` dot).
- **Palette**: Deep slate/void backdrop (`#07111b`, `#0b0d12`, `#111219`, `#1b1b23`, `#34323a`), mint-teal accents (`#7ee0c6`, `#9de3d0`, `#8edbc3`), warm gold accents (`#f2c166`, `#f0c77b`), and arcade screen colors (`#0c1012`, `#10181a`, `#2c4a3c`, `#b8f0d8`, `#7bc79a`, `#5fa77f`, `#e9b96e`).
- **Typography**: `"DM Sans", "Segoe UI", system-ui, sans-serif` and `"DM Mono", Consolas, monospace` (zero external fonts/CDNs).

## Architecture

### 1. Exact 6 Hub Modules (Strict English-Only LTR)
The Hub and standalone games are strictly English-only (`lang="en"`, `dir="ltr"`, `translate="no"`, `<meta name="google" content="notranslate">`, with no language toggle):
1. **Multiverse 3D** (`./index.html`) — direct link to the 3D world.
2. **Shops** (`#shops`) — empty state `"No shops yet."` + single action button `"Open the first shop"` (explains merchant onboarding is not live yet; zero fake items, zero PII/payment fields).
3. **Games** (`#games`) — lists only genuinely playable standalone games: `Grid Viper` (`./games/grid-viper.html`), `Neon Alley` (`./games/neon-alley.html`), `Court Rally` (`./games/court-rally.html`), `Signal Bastion` (`./games/signal-bastion.html`), and `Harbor Tiles` (`./games/harbor-tiles.html`).
4. **Maps** (`#maps`) — reserved strictly for present-day real-world maps (`"No present-day real-world maps yet."`); validator rejects `era`, `fiction`, and historical years.
5. **Learning Zone** (`#learning-zone`) — empty state `"No learning content yet."`.
6. **Media** (`#media`) — empty state `"No media yet."`.

### 2. True 3D Floating Opaque Slabs & Dual-Layer Starfield
- `public/launcher.css`: CSS `perspective` + `transform-style: preserve-3d` with extruded opaque front/top/bottom/left/right faces (`18px–26px` depth), staggered `translateZ`, soft detached spatial shadows, gentle idle bobbing, and full `prefers-reduced-motion: reduce` support.
- `public/src/hub-ui/starfield-3d.js`: two crisp pinpoint 2D `<canvas>` starfield layers (far layer behind the slabs, sparse translucent mid-plane drifting between depth tiers; zero blurry blobs).
- `public/src/hub-ui/tilt-3d.js`: damped pointer-driven 3D camera parallax controlling `--cam-rx` / `--cam-ry` and starfield parallax offsets.

### 3. Standalone Direct-Play Arcade Games (Zero WebGL / Zero 3D World Boot)
- **`Grid Viper`**: `public/games/grid-viper.html` + `public/src/hub-ui/grid-viper-host.js` import the existing pure game engine (`public/src/arcade-session.js` and `public/src/arcade-cabinets.js`, wrapping `public/src/arcade-snake.js`) directly inside a dedicated 2D `<canvas>` viewport. Supports Arrows/WASD keyboard and touch D-pad controls, live score, best score, pause/resume (`P`/`Space`), restart (`R`), local non-PII high score persistence (`storage-safe.js`), and Back-to-Hub (`../launcher.html#games` / `Esc`).
- **`Neon Alley`**: `public/games/neon-alley.html` + `public/games/neon-alley-main.js` + `public/games/neon-alley.css` host the original deterministic maze-chase engine (`public/src/arcade-maze.js` and `public/src/arcade-maze-session.js`) inside a dedicated 2D `<canvas>` viewport with zero WebGL, Arrows/WASD + touch D-pad controls, pause/resume (`P`/`Space`), restart (`R`), mute toggle, local non-PII high scores, and Back-to-Games link (`../launcher.html#games`).
- **`Court Rally`**: `public/games/court-rally.html` + `public/games/court-rally-main.js` + `public/games/court-rally.css` host the original deterministic paddle-and-prism arena (`public/src/arcade-rally.js` / `public/src/arcade-rally-session.js`), zero WebGL, muted by default.
- **`Signal Bastion`**: `public/games/signal-bastion.html` + `public/games/signal-bastion-main.js` + `public/games/signal-bastion.css` host the original deterministic abstract space defense (`public/src/arcade-bastion.js` / `public/src/arcade-bastion-session.js`), zero WebGL, muted by default.
- **`Harbor Tiles`**: `public/games/harbor-tiles.html` + `public/games/harbor-tiles-main.js` + `public/games/harbor-tiles.css` host the original deterministic signal-route tile puzzle (`public/src/arcade-blocks.js` / `public/src/arcade-blocks-session.js`), zero WebGL, muted by default.
- **Sandboxed Loader & Validator**: `public/games/play.html` + `public/games/play-host.js` + `public/games/play.css` frame allowlisted standalone games in `<iframe sandbox="allow-scripts">` (no `allow-same-origin`, normalized relative target `./<name>.html`). `tools/validate-game.mjs` validates drop-in standalone games (see `docs/STANDALONE_GAMES_GUIDE.md`).

### 4. Kept Infrastructure & Removed Modules
- **Kept intact**: `public/src/pillars/spatial-audio/**` (+ `tests/pillar-spatial-audio.test.mjs`), pre-existing merged `public/src/pillars/education/**`, `public/src/hub/hub-router.js` safe routing, `public/src/hub/commerce-adapter.js` provider-agnostic contract, and `public/src/hub-ui/storage-safe.js`.
- **Removed**: `public/src/pillars/events/**`, `tests/pillar-events.test.mjs`, `public/src/hub/education-tours.js`, `tests/hub-education.test.mjs`, all `events` routes/i18n/UI references, all fake demo products, fake games, historical/fiction map entries, and the language toggle / Hebrew locale table.

## Verification
- `node --check` on all `.js` files in `public/src/hub/`, `public/src/hub-ui/`, and `public/games/`
- `node tools/validate-game.mjs` on standalone drop-in games (`public/games/court-rally.html`, `public/games/signal-bastion.html`, `public/games/harbor-tiles.html`)
- `node --test tests/*.test.mjs`
- `git diff --check`
- Headless Chrome CDP screenshots (`1280x720`) verifying 0 console/page/HTTP errors, 6 floating 3D slabs, dual starfield canvases, Games sub-view listing all 5 standalone games (`Grid Viper`, `Neon Alley`, `Court Rally`, `Signal Bastion`, `Harbor Tiles`), sandboxed loader `public/games/play.html` (`sandbox="allow-scripts"` only), direct standalone execution with live key input and zero WebGL, strict English-only output (`lang="en"`, `dir="ltr"`, no language toggle), and clean `public/index.html` boot.
