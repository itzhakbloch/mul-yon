# Mul-Yon Hub & Pillars Design

Branch: `feat/hub-and-pillars`

## Host Visual Identity Reused (Read-Only)
The Launcher Hub and standalone `Grid Viper` page inherit Mul-Yon's existing design system directly from `public/index.html` and `public/styles.css` (without modifying either file):
- **Brand mark & favicon**: Circular gradient seal (`mulyon-ring`, `mulyon-arch`, crown dot `#f2c166`) and `MUL-YON.` wordmark (`#e8f0f3`, `#7ee0c6` dot).
- **Palette**: Deep slate/void backdrop (`#07111b`, `#0b0d12`, `#111219`, `#1b1b23`, `#34323a`), mint-teal accents (`#7ee0c6`, `#9de3d0`, `#8edbc3`), warm gold accents (`#f2c166`, `#f0c77b`), and arcade screen colors (`#0c1012`, `#10181a`, `#2c4a3c`, `#b8f0d8`, `#7bc79a`, `#5fa77f`, `#e9b96e`).
- **Typography**: `"DM Sans", "Segoe UI", system-ui, sans-serif` and `"DM Mono", Consolas, monospace` (zero external fonts/CDNs).

## Architecture

### 1. Exact 6 Hub Modules (English LTR Default, Optional Hebrew RTL Toggle)
Default locale is `en` (`dir="ltr"`). Clicking `EN / עברית` switches to `he` (`dir="rtl"`):
1. **Multiverse 3D** (`./index.html`) — direct link to the 3D world.
2. **Shops** (`#shops`) — empty state `"No shops yet."` + single action button `"Open the first shop"` (explains merchant onboarding is not live yet; zero fake items, zero PII/payment fields).
3. **Games** (`#games`) — lists only genuinely playable standalone games (`Grid Viper` → `./games/grid-viper.html`).
4. **Maps** (`#maps`) — reserved strictly for present-day real-world maps (`"No present-day real-world maps yet."`); validator rejects `era`, `fiction`, and historical years.
5. **Learning Zone** / **`אזור למידה`** (`#learning-zone`) — empty state `"No learning content yet."`.
6. **Media** / **`מדיה`** (`#media`) — empty state `"No media yet."`.

### 2. True 3D Floating Opaque Slabs & Dual-Layer Starfield
- `public/launcher.css`: CSS `perspective` + `transform-style: preserve-3d` with extruded opaque front/top/bottom/left/right faces (`18px–26px` depth), staggered `translateZ`, soft detached spatial shadows, gentle idle bobbing, and full `prefers-reduced-motion: reduce` support.
- `public/src/hub-ui/starfield-3d.js`: two crisp pinpoint 2D `<canvas>` starfield layers (far layer behind the slabs, sparse translucent mid-plane drifting between depth tiers; zero blurry blobs).
- `public/src/hub-ui/tilt-3d.js`: damped pointer-driven 3D camera parallax controlling `--cam-rx` / `--cam-ry` and starfield parallax offsets.

### 3. Standalone Direct-Play `Grid Viper` (Zero WebGL / Zero 3D World Boot)
- `public/games/grid-viper.html` + `public/src/hub-ui/grid-viper-host.js` import the existing pure game engine (`public/src/arcade-session.js` and `public/src/arcade-cabinets.js`, which wrap `public/src/arcade-snake.js`) directly inside a dedicated 2D `<canvas>` viewport.
- Supports Arrows/WASD keyboard and touch D-pad controls, live score, best score, pause/resume (`P`/`Space`), restart (`R`), local non-PII high score persistence (`storage-safe.js`), and Back-to-Hub (`../launcher.html#games` / `Esc`).

### 4. Kept Infrastructure & Removed Modules
- **Kept intact**: `public/src/pillars/spatial-audio/**` (+ `tests/pillar-spatial-audio.test.mjs`), pre-existing merged `public/src/pillars/education/**`, `public/src/hub/hub-router.js` safe routing, `public/src/hub/commerce-adapter.js` provider-agnostic contract, and `public/src/hub-ui/storage-safe.js`.
- **Removed**: `public/src/pillars/events/**`, `tests/pillar-events.test.mjs`, `public/src/hub/education-tours.js`, `tests/hub-education.test.mjs`, all `events` routes/i18n/UI references, all fake demo products, fake games (`Harbor Runner`, `Skyline Puzzle`), historical/fiction map entries, and marketing slogans.

## Verification
- `node --check` on all `.js` files in `public/src/hub/` and `public/src/hub-ui/`
- `node --test tests/*.test.mjs`
- `git diff --check`
- Headless Chrome CDP screenshots (`1280x720` and `390x844`) saved under `%TEMP%\mulyon-launcher-3d\`, verifying 0 console/page errors, 3D slab parallax, direct standalone `Grid Viper` execution with live key input and tick advancement, empty Shops/Learning Zone views, Hebrew RTL toggle, and mobile layout with zero horizontal overflow.
