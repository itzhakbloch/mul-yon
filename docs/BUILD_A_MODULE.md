# Build a Module or Game

Mul-Yon is designed as a plug-in socket: small, self-contained modules snap in without touching the
core engine. This guide walks you through the standalone-arcade socket in four steps. The longer
reference is [`STANDALONE_GAMES_GUIDE.md`](./STANDALONE_GAMES_GUIDE.md).

> **Draft terms note:** the creator-friendly Track A principles in
> [`CONTRIBUTORS.md`](../CONTRIBUTORS.md) and [`COMMERCIAL.md`](../COMMERCIAL.md) are a
> **non-binding draft** pending formal legal review. Nothing in this guide is a contract.

## Step 1 - Folder and relative-path layout

- Preferred drop-in layout: `public/games/<id>/index.html` plus sibling `*.css`, `*-main.js`, and
  local assets. A single file such as `public/games/<id>.html` also works (all 5 current games do this).
- Use **relative paths only** (`./main.js`, `../launcher.css`). Never `./`-rooted absolute paths such
  as `/games/main.js` - they break GitHub Pages subpaths.
- Keep a drop-in folder self-contained (no `..` traversal); shared shell files are the only exception.
- Start from this shell:

```html
<!doctype html>
<html lang="en" dir="ltr" translate="no">
<head>
  <meta charset="utf-8">
  <meta name="google" content="notranslate">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>My Module - Mul-Yon</title>
  <link rel="stylesheet" href="./my-module.css">
</head>
<body>
  <a href="../launcher.html#games">Back to Games</a>
  <canvas id="game-canvas" width="480" height="360" tabindex="0"
          aria-label="My module game screen"></canvas>
  <script type="module" src="./my-module-main.js"></script>
</body>
</html>
```

- In-world (non-arcade) modules live under `public/src/<area>/` and plug into
  `public/src/module-registry.js` instead of the launcher index.

## Step 2 - Runtime, visual, and safety bar

- **English UI chrome only**, `lang="en"`, zero Hebrew, zero external URLs, CDNs, or fonts.
- **Zero `innerHTML`**: build DOM with `createElement`, `textContent`, and attributes.
- **Original work only**: no trademarked names, logos, or trade-dress clones.
- **Zero WebGL in standalone arcade games** - use 2D `<canvas>`, DOM, or SVG.
- **Zero Canvas 2D `shadowBlur`** - fake glow with layered gradients and alpha fills.
- **Deterministic simulation**: keep rules in a pure session module (see `public/src/arcade-*.js`),
  step it with a clamped delta (`session.step(dt)`), and render from session state. No wall-clock
  physics, no randomness without a seed.
- **Vibrant Canvas 2.5D look**: match the current arcade themes - layered gradients, offset parallax
  bands, rim highlights, and chunky cabinet framing (see `public/games/neon-alley-main.js`,
  `public/src/hub-ui/grid-viper-host.js`, and `public/launcher.css`).
- **Respectful content, local-only**: no PII, trackers, network calls, cookies, gambling/wager
  loops, or pay-to-win. High scores stay local with non-PII nickname tags.
- **Playable and accessible**: keyboard plus touch controls, visible focus, `aria-live` status, and
  `prefers-reduced-motion` support.

## Step 3 - Register your module and credit

For a standalone game, add one frozen entry to the `GAMES` array in
[`public/src/hub/games-index.js`](../public/src/hub/games-index.js):

```js
Object.freeze({
  id: "my-module",                         // kebab-case, unique
  titleEn: "My Module",
  descriptionEn: "Short original description.",
  status: "ready",                         // "ready" | "preview"
  launchMode: "standalone",
  launchModes: Object.freeze(["standalone"]),
  route: "#games/my-module",
  entryTarget: "./games/my-module.html",    // safe relative page path
  worldEntryRoute: null,                   // must stay null for standalone
  tags: Object.freeze(["arcade", "standalone"]),
  supportsLocalHighScores: true,
  highScoreCap: 10
})
```

`validateGamesIndex()` in the same file checks the shape. The sandboxed host at
`public/games/play.html?game=my-module` picks the entry up automatically.

For an in-world module, use [`public/src/module-registry.js`](../public/src/module-registry.js):

```js
registry.register({
  id: "my-module",                         // kebab-case, max 48 chars
  priority: 10,
  featureFlag: "my-module",                 // optional flag gate
  onWorldLoad, onTick, onInteract,
  onOverlayOpen, onOverlayClose, onEscape, onDispose
});
```

The registry handles flag gating, error isolation, and `E`/`Escape` arbitration for you.

Credit: add a row with your preferred public name or GitHub handle to
[`CONTRIBUTORS.md`](../CONTRIBUTORS.md). Never include a legal name, email, or address.

## Step 4 - Validate in one step

```powershell
node tools/validate-game.mjs public/games/my-module
node --test tests/*.test.mjs
node tools/build-repo-map.mjs --check
git diff --check
```

The validator prints `{ ok, errors, warnings }` as JSON and exits non-zero on any error. It treats
every `http(s)://` string (even an SVG `xmlns` identifier) and every `data:` URL as an error, so keep
assets local and plain. Warnings are advisory: parent traversal, network APIs, `innerHTML` mentions,
and trademark-like names.

## Before you submit externally

Read the draft Track A principles in [`CONTRIBUTORS.md`](../CONTRIBUTORS.md) and
[`COMMERCIAL.md`](../COMMERCIAL.md) first: you keep copyright in your module, Mul-Yon receives a
non-exclusive hosting license, and the proposed revenue share is **draft only** until counsel review
and a signed creator agreement.
