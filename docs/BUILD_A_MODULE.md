# Build a Module, Game, or World

Mul-Yon is built around plug-in sockets so new games, worlds, and in-world modules snap in cleanly without rewriting the core engine. Pick the socket that fits what you're building:

- **Standalone 2D game** (`public/games/<id>/` + `games-index.js`) — see also [`STANDALONE_GAMES_GUIDE.md`](./STANDALONE_GAMES_GUIDE.md)
- **Standalone 3D game** (`public/games/<id>/` + `games-classic-3d-index.js`)
- **World package** (`public/worlds/packages/<id>/`) — see also [`WORLD_AUTHORING.md`](./WORLD_AUTHORING.md)
- **In-world module** (`public/src/<area>/` + `module-registry.js`)

> **Draft terms note:** The creator-friendly Track A principles in [`COMMERCIAL.md`](../COMMERCIAL.md) §3 are non-binding until legal review and a signed creator agreement before live monetization. Start with [`CONTRIBUTING.md`](../CONTRIBUTING.md) before opening a PR.

---

## Shared Rules for Every Socket

- **Relative paths only** (`./game.js`, `../../vendor/three/build/three.module.js`) — never `/`-rooted paths like `/games/...` (breaks GitHub Pages subpaths).
- **Zero external runtime URLs, CDNs, remote fonts, or trackers.**
- **Zero `innerHTML`** — build DOM with `createElement`, `textContent`, and attributes.
- **English UI chrome**, `lang="en"`, `dir="ltr"`, `translate="no"`, accessible keyboard + touch controls, visible focus, `aria-live` status, and `prefers-reduced-motion` support.
- **Original or properly licensed assets only:** Log third-party code/assets in [`THIRD_PARTY_LICENSES.md`](../THIRD_PARTY_LICENSES.md) and register managed world/root assets in `PROVENANCE.json` (no `.bak` / `_bak_*` files, no `NC` third-party assets, no trademarked clones, no PII).
- **Safe content & local storage:** No gambling/wager loops, no pay-to-win, no cookies/telemetry; keep high scores local with non-PII tags.

---

## Option A — Standalone Game (2D or 3D)

### 1. Folder layout
Place your game under `public/games/<id>/` (kebab-case) with an entry HTML file, CSS, JS modules, and any local assets. Flat 2D games can also use a single file at `public/games/<id>.html` (like the existing arcade games). Include a Back-to-Games link (`../../index.html#games` from a subfolder, or `../index.html#games` from a flat file), mobile viewport meta, `google notranslate` meta, and a restrictive CSP meta tag required by `tools/validate-game.mjs`:

- **Offline 2D / procedural games (default):** `connect-src 'none'`
- **Local-GLB 3D games** (`.glb` files inside `public/games/<id>/assets/`): `connect-src 'self'` or `'self' blob:` (also configure a narrowly scoped route CSP in `server.js` if your game requires an inline importmap hash or `blob:` decoding, leaving `GAMES_CSP` strict for all other games).

Keep simulation deterministic in a pure module stepped with a clamped delta. For 2D games, avoid Canvas 2D `shadowBlur` (use layered gradients/alpha fills). For 3D games, import locally vendored Three.js (`../../vendor/three/build/three.module.js`).

Starter shell (adapt the CSP if loading local `.glb` assets):

```html
<!doctype html>
<html lang="en" dir="ltr" translate="no">
<head>
  <meta charset="utf-8">
  <meta name="google" content="notranslate">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self'; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
  <title>My Game - Mul-Yon</title>
  <link rel="stylesheet" href="./style.css">
</head>
<body>
  <a href="../../index.html#games">Back to Games</a>
  <canvas id="game-canvas" width="480" height="360" tabindex="0" aria-label="My game screen"></canvas>
  <script type="module" src="./main.js"></script>
</body>
</html>
```

### 2. Register your game
- **2D / Arcade pack** (`public/src/hub/games-index.js`): add a frozen entry to `GAMES`:

```js
Object.freeze({
  id: "my-game",
  titleEn: "My Game",
  descriptionEn: "Short original description.",
  status: "ready",                         // "ready" | "preview"
  launchMode: "standalone",
  launchModes: Object.freeze(["standalone"]),
  route: "#games/my-game",
  entryTarget: "./games/my-game.html",     // flat file; 2D validator rejects entryTarget ending with index.html
  worldEntryRoute: null,                   // must stay null for standalone
  tags: Object.freeze(["arcade", "standalone"]),
  supportsLocalHighScores: true,
  highScoreCap: 10
})
```

> **Hub UI note:** Games page filter chips and card labels in `public/src/hub-ui/game-previews.js` are currently hardcoded per game id (`GAME_GENRE_CHIPS` / `GAME_GENRE_LABELS` / `GAME_HOOKS`); a new 2D game will still be listed, but add matching entries there if you want its genre chip/label/hook to appear.

- **Classic 3D pack** (`public/src/hub/games-classic-3d-index.js`): add a frozen entry to `GAMES` matching the existing pack shape (`id`, `title`, `genre: "classic-3d"`, `version`, `entry`, `launchTarget`, `palette`, `controls`, `storageKey`, `additive: true`, `status: "ready"`, `launchMode: "standalone"`). Update `tests/games-classic-3d-pack.test.mjs` if adding a game to that pack, and run `node tools/smoke-games-classic-3d.mjs`.

The sandboxed host at `public/games/play.html?game=<id>` resolves registered entries automatically.

---

## Option B — World Package

1. Create `public/worlds/packages/<id>/` with:
   - `world.json` (manifest declaring package `id`, `entry`, realm metadata, and portals)
   - `index.js` exporting `createWorldPackage(ctx)`
   - `src/` (scene adapter, data, optional audio/UI)
   - `assets/` + `assets/PROVENANCE.json` (if shipping textures, audio, HDRIs, or `.glb` models)
   - `tests/*.test.mjs` (unit tests — auto-discovered by `tools/run-tests.mjs`)
2. Follow [`WORLD_AUTHORING.md`](./WORLD_AUTHORING.md) for world placement, realm separation (`era` / `real-world` / `fiction`), and portal rules, and [`ASSET_BUDGET_AND_STREAMING.md`](./ASSET_BUDGET_AND_STREAMING.md) for triangle/texture/VRAM limits.
3. Keep raw source files (`.blend`, `.fbx`, 2K textures) outside the repo. Register every bundled package asset with lowercase `sha256` in `assets/PROVENANCE.json`.
4. Sync the registry: `node tools/sync-worlds-registry.mjs` (verify with `--check`).

---

## Option C — In-World Module

In-world activities and overlays live under `public/src/<area>/` and register through [`public/src/module-registry.js`](../public/src/module-registry.js):

```js
registry.register({
  id: "my-module",                         // kebab-case, max 48 chars
  priority: 10,
  featureFlag: "my-module",                // optional gate
  onWorldLoad, onTick, onInteract,
  onOverlayOpen, onOverlayClose, onEscape, onDispose
});
```

---

## Validate Before You Submit

```bash
# Game validation
node tools/validate-game.mjs public/games/<id>

# World package validation (when adding/changing worlds or assets)
node tools/sync-worlds-registry.mjs --check
node tools/validate-world.mjs --all
node tools/check-glb-quality.mjs
node tools/check-asset-budget.mjs --strict
node tools/check-world-collisions.mjs

# Always run before opening a PR
node tools/run-tests.mjs
node tools/build-repo-map.mjs --check
node tools/scan-ui-strings.mjs --check
git diff --check
```

`validate-game.mjs` prints `{ ok, errors, warnings }` as JSON and exits non-zero on errors (including any `http(s)://` string or unapproved `data:` URL). If you added files, exports, or UI strings, regenerate maps with `node tools/build-repo-map.mjs` and `node tools/scan-ui-strings.mjs`, and add your public name or GitHub handle to [`CONTRIBUTORS.md`](../CONTRIBUTORS.md).
