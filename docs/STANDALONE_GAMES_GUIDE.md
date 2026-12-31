# Standalone Games Guide (Mul Yon)

This guide explains how to add a new standalone 2D game to the Mul Yon launcher in about 60 seconds.

## 1) Drop the game files

Create a folder:

- `public/games/<id>/index.html` (preferred for drop-ins), or
- `public/games/<id>.html` (single-file entry, like existing games)

Rules (required):
- English-only UI: `<html lang="en" dir="ltr" translate="no">` and `<meta name="google" content="notranslate">`
- Include a mobile viewport meta tag.
- Use **relative paths only** for local assets (`./main.js`, `./style.css`). No leading `/` paths.
- No external URLs/CDNs/fonts, no `eval` / `new Function`, no `innerHTML` for dynamic data.
- No WebGL. Use 2D `<canvas>` / DOM / SVG only.
- No PII collection, no trackers, no network calls.
- Add a Back-to-Games link: `../index.html#games` (or `../../index.html#games` if inside a subfolder).
- Keep the game original (no trademarked names or trade-dress clones).

## 2) Validate before registering

Run the zero-dependency validator:

```bash
node tools/validate-game.mjs public/games/<id>
# or
node tools/validate-game.mjs public/games/<id>.html
```

The validator returns JSON `{ ok, errors, warnings }` and exits non-zero on hard errors.
Fix all errors before continuing.

## 3) Register the game in the launcher index

Add one entry to `public/src/hub/games-index.js` in the `GAMES` array:

```js
Object.freeze({
  id: "my-game",
  titleEn: "My Game",
  descriptionEn: "Short original description.",
  status: "ready",
  launchMode: "standalone",
  launchModes: Object.freeze(["standalone"]),
  route: "#games/my-game",
  entryTarget: "./games/my-game.html", // flat file; or "./games/my-game/" for a folder drop-in (never index.html)
  worldEntryRoute: null,
  tags: Object.freeze(["arcade", "standalone"]),
  supportsLocalHighScores: true,
  highScoreCap: 10
})
```

`validateGameEntry` in `public/src/hub/games-index.js` rejects any standalone `entryTarget` containing `index.html` ("standalone games must not redirect to index.html"). Use `./games/<id>.html` (flat file) or `./games/<id>/` (folder drop-in) — never `./games/<id>/index.html`.

## 4) (Optional) Use the sandboxed host

The sandboxed wrapper loads allowlisted standalone games in an isolated iframe (`sandbox="allow-scripts"` with no same-origin):

- `public/games/play.html?game=<id>`

The host accepts only bounded non-PII score messages (`type: "mul-yon:score"`) from the iframe.

## 5) Verify

```bash
node --check public/src/hub/games-index.js
node tools/validate-game.mjs public/games/<id>
node --test tests/*.test.mjs
git diff --check
```
