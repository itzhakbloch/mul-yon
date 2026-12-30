import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { gameCardHrefFromClickTarget, handleGameCardClick } from "../public/src/hub-ui/game-card-click.js";
import { parseEmblemManifest, computeSpritePosition, isSafeEmblemPath } from "../public/src/hub-ui/emblems.js";
import { listMediaItems, validateMediaIndex } from "../public/src/hub/media-index.js";

const root = process.cwd();

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function exists(rel) {
  return fs.existsSync(path.join(root, rel));
}

function stripAllowedNamespaces(text) {
  return text
    .replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, "")
    .replace(/xmlns='http:\/\/www\.w3\.org\/2000\/svg'/g, "")
    .replace(/xmlns="http:\/\/www\.w3\.org\/1999\/xlink"/g, "")
    .replace(/http:\/\/www\.w3\.org\/2000\/svg/g, "SVG_NS")
    .replace(/http:\/\/www\.w3\.org\/1999\/xlink/g, "XLINK_NS")
    .replace(/http:\/\/www\.w3\.org\//g, "W3_NS_")
    .replace(/"2000\/svg"/g, '"SVG_NS_TAIL"');
}

function listJsFiles(dirRel) {
  const full = path.join(root, dirRel);
  return fs.readdirSync(full)
    .filter((f) => f.endsWith(".js"))
    .map((f) => `${dirRel}/${f}`);
}

test("index.html defaults to English LTR, ships the Town-to-Orbit M brand mark, dual starfield, exact subviews", () => {
  assert.ok(exists("public/index.html"));
  assert.ok(exists("public/brooklyn.html"));
  assert.ok(exists("public/launcher.html"));
  assert.ok(exists("public/launcher.css"));
  assert.ok(exists("public/src/hub-ui/main.js"));
  assert.ok(exists("public/src/hub-ui/starfield-3d.js"));
  assert.ok(exists("public/src/hub-ui/tilt-3d.js"));
  assert.ok(exists("public/src/hub-ui/storage-safe.js"));

  const html = read("public/index.html");
  assert.match(html, /<html[^>]*lang="en"[^>]*dir="ltr"[^>]*translate="no"/i);
  assert.match(html, /<meta[^>]*name="google"[^>]*content="notranslate"/i);
  assert.match(html, /href="\.\/launcher\.css"/);
  assert.match(html, /src="\.\/src\/hub-ui\/main\.js"/);
  assert.match(html, /class="brand-mark"/);
  assert.match(html, /id="brownstone-left"/);
  assert.match(html, /id="brownstone-right"/);
  assert.match(html, /id="portal-v"/);
  assert.match(html, /id="wordmark"/);
  assert.match(html, />MUL-YON</);
  assert.doesNotMatch(html, /town-to-orbit/i);
  assert.doesNotMatch(html, /slogan|tagline/i);
  assert.match(html, /id="starfield-far"/);
  assert.match(html, /id="starfield-mid"/);
  assert.doesNotMatch(html, /id="lang-toggle"/);
  assert.match(html, /id="hub-grid"/);
  assert.match(html, /id="subview-shops"/);
  assert.match(html, /id="subview-games"/);
  assert.match(html, /id="subview-maps"/);
  assert.match(html, /id="subview-learning-zone"/);
  assert.match(html, /id="subview-media"/);
  assert.doesNotMatch(html, /id="subview-events"/);
  assert.doesNotMatch(html, /id="subview-education"/);
  assert.doesNotMatch(html, /<footer\b/i);
});

test("hub launcher no longer offers the Classic WebGL 1 shortcut; Three.js stays the default", () => {
  const main = read("public/src/hub-ui/main.js");
  assert.doesNotMatch(main, /Classic WebGL 1/);
  assert.doesNotMatch(main, /world-webgl1-fallback/);
  assert.doesNotMatch(main, /renderer=webgl1/);
});

test("standalone Grid Viper exists, imports real repo arcade-session, and has zero WebGL dependency", () => {
  assert.ok(exists("public/games/grid-viper.html"));
  assert.ok(exists("public/src/hub-ui/grid-viper-host.js"));

  const html = read("public/games/grid-viper.html");
  assert.match(html, /<html[^>]*lang="en"[^>]*dir="ltr"[^>]*translate="no"/i);
  assert.match(html, /<meta[^>]*name="google"[^>]*content="notranslate"/i);
  assert.doesNotMatch(html, /id="lang-toggle"/);
  assert.match(html, /href="\.\.\/launcher\.css"/);
  assert.match(html, /href="\.\.\/index\.html#games"/);
  assert.match(html, /src="\.\.\/src\/hub-ui\/grid-viper-host\.js"/);
  assert.match(html, /id="grid-viper-canvas"/);
  assert.doesNotMatch(html, /brooklyn\.html/);
  assert.doesNotMatch(html, /launcher\.html/);
  assert.doesNotMatch(html, /webgl/i);

  const host = read("public/src/hub-ui/grid-viper-host.js");
  assert.doesNotMatch(host, /lang-toggle/);
  assert.doesNotMatch(read("public/src/hub-ui/main.js"), /lang-toggle/);
  assert.match(host, /from\s+"\.\.\/arcade-session\.js"/);
  assert.match(host, /from\s+"\.\.\/arcade-cabinets\.js"/);
  assert.match(host, /getContext\("2d"\)/);
  assert.doesNotMatch(host, /webgl|world-renderer|app\.js/i);
});

test("standalone Neon Alley exists, imports real repo arcade-maze-session, and has zero WebGL dependency", () => {
  assert.ok(exists("public/games/neon-alley.html"));
  assert.ok(exists("public/games/neon-alley-main.js"));
  assert.ok(exists("public/games/neon-alley.css"));

  const html = read("public/games/neon-alley.html");
  assert.match(html, /<html[^>]*lang="en"[^>]*dir="ltr"[^>]*translate="no"/i);
  assert.match(html, /<meta[^>]*name="google"[^>]*content="notranslate"/i);
  assert.doesNotMatch(html, /id="lang-toggle"/);
  assert.match(html, /href="\.\.\/index\.html#games"/);
  assert.doesNotMatch(html, /brooklyn\.html/);
  assert.doesNotMatch(html, /launcher\.html/);
  assert.doesNotMatch(html, /webgl/i);

  const main = read("public/games/neon-alley-main.js");
  assert.match(main, /from\s+"\.\.\/src\/arcade-maze-session\.js"/);
  assert.match(main, /getContext\("2d"\)/);
  assert.doesNotMatch(main, /webgl|world-renderer|app\.js/i);
});

test("launcher.css has balanced braces, extruded 3D slab sides, reduced-motion, mobile layout, no external URLs", () => {
  const css = read("public/launcher.css");
  let balance = 0;
  for (const ch of css) {
    if (ch === "{") balance += 1;
    if (ch === "}") balance -= 1;
    assert.ok(balance >= 0, "CSS brace balance went negative");
  }
  assert.equal(balance, 0, "CSS braces should be balanced");
  assert.match(css, /perspective:/);
  assert.match(css, /transform-style:\s*preserve-3d/);
  for (const side of [".slab-side-top", ".slab-side-bottom", ".slab-side-left", ".slab-side-right"]) {
    assert.ok(css.includes(side), `missing extruded face ${side}`);
  }
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /@media\s*\(max-width:\s*680px\)/);
  assert.doesNotMatch(css, /https?:\/\//i);
  assert.doesNotMatch(css, /@import/i);
});

test("strict English-only: zero Hebrew characters and zero forbidden patterns across Hub and standalone games", () => {
  const gameFiles = fs.readdirSync(path.join(root, "public/games"))
    .filter((f) => /\.(html|css|js)$/i.test(f))
    .map((f) => `public/games/${f}`);
  const codeFiles = [
    "public/index.html",
    "public/launcher.html",
    "public/launcher.css",
    ...gameFiles,
    ...listJsFiles("public/src/hub"),
    ...listJsFiles("public/src/hub-ui")
  ];
  const forbidden = [
    /#events\b/i,
    /subview-events/i,
    /pillars\/events/i,
    /family-friendly/i,
    /open-world gateway/i,
    /local demo only/i,
    /Harbor Runner/i,
    /Skyline Puzzle/i,
    /\b1980\b/,
    /\b1984\b/,
    /Alpha Centauri/i,
    /demo store/i
  ];
  for (const rel of codeFiles) {
    const content = read(rel);
    assert.doesNotMatch(content, /[\u0590-\u05FF]/, `Hebrew character found in ${rel}`);
    for (const pattern of forbidden) {
      assert.doesNotMatch(content, pattern, `forbidden pattern ${pattern} found in ${rel}`);
    }
  }
  assert.doesNotMatch(read("docs/HUB_AND_PILLARS_DESIGN.md"), /[\u0590-\u05FF]/, "Hebrew character found in docs/HUB_AND_PILLARS_DESIGN.md");
});

test("no innerHTML or external URLs across hub-ui and game host, and pure hub/ modules are deterministic", () => {
  const uiFiles = listJsFiles("public/src/hub-ui");
  for (const rel of uiFiles) {
    const src = stripAllowedNamespaces(read(rel));
    assert.doesNotMatch(src, /\binnerHTML\b/, `${rel} must not use innerHTML`);
    assert.doesNotMatch(src, /https?:\/\//i, `${rel} must not contain external URLs`);
  }

  for (const rel of ["public/index.html", "public/games/grid-viper.html"]) {
    const html = stripAllowedNamespaces(read(rel));
    assert.doesNotMatch(html, /https?:\/\//i, `${rel} must not contain external URLs`);
    assert.doesNotMatch(html, /fonts\.googleapis|cdn\.|unpkg|jsdelivr/i);
  }

  for (const rel of listJsFiles("public/src/hub")) {
    const src = read(rel);
    assert.doesNotMatch(src, /\bMath\.random\b/, `${rel} must not call Math.random`);
    assert.doesNotMatch(src, /\bDate\.now\b/, `${rel} must not call Date.now`);
    assert.doesNotMatch(src, /\bperformance\.now\b/, `${rel} must not call performance.now`);
  }
});

test("launcher slabs and game cards preserve interactive 3D motion, pass-through wrappers, and drag-safe clicks", () => {
  const css = read("public/launcher.css");
  const ruleBody = (selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?:^|\\n)\\s*(?:[^{]*,\\s*)?${escaped}\\s*(?:,[^{]*)?\\{([^}]*)\\}`, "g");
    const chunks = [];
    let match;
    while ((match = re.exec(css)) !== null) {
      chunks.push(match[1]);
    }
    return chunks.join("\n");
  };

  // Interactive 3D perspective & motion stay active (never flattened to transform: none).
  const rig = ruleBody(".hub-rig");
  assert.match(rig, /transform-style:\s*preserve-3d/);
  assert.match(rig, /--cam-rx/);
  assert.match(rig, /--cam-ry/);
  assert.match(rig, /pointer-events:\s*none/);

  // Non-interactive 3D layout wrappers pass clicks straight through.
  for (const sel of [".hub-grid", ".subview", ".subview-panel", ".panel-face", ".games-grid"]) {
    const body = ruleBody(sel);
    assert.match(body, /transform-style:\s*preserve-3d/, `${sel} must preserve 3D space`);
    assert.match(body, /pointer-events:\s*none/, `${sel} must stay pointer-events: none`);
  }

  // Decorative extruded sides and shadows must never intercept clicks.
  for (const sel of [
    ".slab-side-top", ".slab-side-bottom", ".slab-side-left", ".slab-side-right", ".slab-shadow",
    ".card-side-top", ".card-side-bottom", ".card-side-left", ".card-side-right", ".card-shadow",
    ".panel-extrude-top", ".panel-extrude-bottom", ".panel-extrude-left", ".panel-extrude-right", ".panel-shadow"
  ]) {
    assert.match(ruleBody(sel), /pointer-events:\s*none/, `${sel} must stay pointer-events: none`);
  }

  // Active interactive faces/cards stay hit-testable and immune to HTML5 drag-click cancellation.
  const face = ruleBody(".slab-face-front");
  assert.match(face, /pointer-events:\s*auto/);
  assert.match(face, /-webkit-user-drag:\s*none/);
  assert.match(face, /user-select:\s*none/);
  assert.doesNotMatch(face, /backface-visibility:\s*hidden/);

  const gameCard = ruleBody(".game-card");
  assert.match(gameCard, /transform-style:\s*preserve-3d/);
  assert.match(gameCard, /pointer-events:\s*auto/);
  assert.match(gameCard, /-webkit-user-drag:\s*none/);
  assert.match(gameCard, /user-select:\s*none/);
  assert.match(gameCard, /--card-rx/);
  assert.match(gameCard, /--card-ry/);
  assert.match(gameCard, /--card-lift/);

  const gameFace = ruleBody(".game-card-face");
  assert.match(gameFace, /pointer-events:\s*auto/);
  assert.match(gameFace, /transform-style:\s*preserve-3d/);

  const gameLink = ruleBody(".game-card a");
  assert.match(gameLink, /pointer-events:\s*auto/);
  assert.match(gameLink, /-webkit-user-drag:\s*none/);
  assert.match(gameLink, /user-select:\s*none/);

  const slabBtn = ruleBody(".slab-btn");
  assert.match(slabBtn, /pointer-events:\s*auto/);
  assert.match(slabBtn, /-webkit-user-drag:\s*none/);
  assert.match(slabBtn, /user-select:\s*none/);

  // Disabled slabs stay clearly non-clickable.
  assert.match(ruleBody(".slab-3d.is-disabled"), /pointer-events:\s*none/);

  // No expensive backdrop-filter blur anywhere, and reduced motion disables 3D motion.
  assert.doesNotMatch(css, /backdrop-filter\s*:\s*blur/i);
  const reducedBlock = css.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(reducedBlock, "missing prefers-reduced-motion block");
  assert.match(reducedBlock[1], /\.hub-rig[\s\S]*transform:\s*none\s*!important/);

  // The tilt camera drives live stage + card variables, pauses on pointerdown,
  // respects reduced motion, and never cancels or synthesizes clicks.
  const tilt = read("public/src/hub-ui/tilt-3d.js");
  assert.doesNotMatch(tilt, /preventDefault|stopPropagation|stopImmediatePropagation/);
  assert.doesNotMatch(tilt, /\.click\s*\(/);
  for (const prop of ["--cam-rx", "--cam-ry", "--card-rx", "--card-ry", "--card-lift"]) {
    assert.ok(tilt.includes(prop), `tilt-3d.js must drive ${prop}`);
  }
  assert.match(tilt, /pointerdown/);
  assert.match(tilt, /pointerup/);
  assert.match(tilt, /pointercancel/);
  assert.match(tilt, /prefers-reduced-motion/);

  // Delegated click handlers guard native anchors and disable drag on links/cards.
  const main = read("public/src/hub-ui/main.js");
  assert.match(main, /byId\("hub-grid"\)\?\.addEventListener\("click"/);
  assert.match(main, /byId\("games-grid"\)\?\.addEventListener\("click"/);
  assert.match(main, /draggable:\s*"false"/);
  assert.match(main, /"aria-disabled":\s*"true"/);
  assert.doesNotMatch(main, /slab\.addEventListener\("click"/);
});

test("game card click resolution: card clicks navigate, Play anchors keep native navigation", () => {
  const makeTarget = ({ inAnchor = false, href = null } = {}) => ({
    closest(selector) {
      if (selector === "a") return inAnchor ? {} : null;
      if (selector === ".game-card[data-href]") return href ? { dataset: { href } } : null;
      return null;
    }
  });
  // Clicking anywhere on a card (2D arcade "#games-grid" or classic 3D
  // sibling section) resolves to that card's href; both render the same
  // .game-card[data-href] shape, so one resolution path serves both grids.
  assert.equal(gameCardHrefFromClickTarget(makeTarget({ href: "./games/grid-viper.html" })), "./games/grid-viper.html");
  assert.equal(gameCardHrefFromClickTarget(makeTarget({ href: "./games/orbit-blaster-3d/index.html" })), "./games/orbit-blaster-3d/index.html");
  // Anchors (the PLAY link) are left to native navigation, never double-fired.
  assert.equal(gameCardHrefFromClickTarget(makeTarget({ inAnchor: true, href: "./games/orbit-blaster-3d/index.html" })), null);
  // Clicks outside any card, and malformed targets, are no-ops.
  assert.equal(gameCardHrefFromClickTarget(makeTarget({})), null);
  assert.equal(gameCardHrefFromClickTarget(null), null);
  assert.equal(gameCardHrefFromClickTarget({}), null);
  const navigated = [];
  assert.equal(handleGameCardClick({ target: makeTarget({ href: "./games/neon-brick-breaker-3d/index.html" }) }, (href) => navigated.push(href)), "./games/neon-brick-breaker-3d/index.html");
  assert.deepEqual(navigated, ["./games/neon-brick-breaker-3d/index.html"]);
  assert.equal(handleGameCardClick({ target: makeTarget({ inAnchor: true, href: "./games/neon-brick-breaker-3d/index.html" }) }, (href) => navigated.push(href)), null);
  assert.deepEqual(navigated, ["./games/neon-brick-breaker-3d/index.html"]);

  // Static wiring: main.js binds the shared handler to #games-grid (2D cards)
  // and to the classic 3D section it creates as a sibling of that grid.
  const main = read("public/src/hub-ui/main.js");
  assert.match(main, /from "\.\/game-card-click\.js"/);
  assert.match(main, /byId\("games-grid"\)\?\.addEventListener\("click", onGameCardClick\)/);
  assert.match(main, /section\.addEventListener\("click", onGameCardClick\)/);
  assert.match(main, /grid\.insertAdjacentElement\("beforebegin", section\)/);
  assert.doesNotMatch(main, /innerHTML/);
});

test("v3 Blender emblems manifest, loader, full-card active slabs, Media picker, and obsidian vertical Games CSS", () => {
  assert.ok(exists("public/src/hub-ui/emblems.js"));
  const rawManifest = JSON.parse(read("public/hub-assets/emblems/manifest.json"));
  assert.equal(rawManifest.version, 3);
  const parsed = parseEmblemManifest(rawManifest);
  const expectedIds = ["multiverse", "shops", "games", "maps", "learning-zone", "media"];
  assert.deepEqual(Object.keys(parsed), expectedIds);
  for (const id of expectedIds) {
    const entry = parsed[id];
    assert.ok(isSafeEmblemPath(entry.poster), `${id} poster must be safe relative path`);
    assert.ok(isSafeEmblemPath(entry.sheet), `${id} sheet must be safe relative path`);
    assert.ok(exists(entry.poster.replace(/^\.\//, "public/")), `${id} poster missing on disk`);
    assert.ok(exists(entry.sheet.replace(/^\.\//, "public/")), `${id} sheet missing on disk`);
    assert.equal(entry.frameWidth, 512);
    assert.equal(entry.frameHeight, 384);
    assert.equal(entry.cols, 4);
    assert.equal(entry.rows, 4);
    assert.equal(entry.frames, 16);
    assert.equal(entry.fps, id === "multiverse" ? 8.4 : 12);
  }
  const p0 = computeSpritePosition(0, 4, 4);
  assert.equal(p0.x, "0.0000%");
  assert.equal(p0.y, "0.0000%");
  assert.equal(p0.backgroundSize, "400% 400%");
  const pLast = computeSpritePosition(15, 4, 4);
  assert.equal(pLast.col, 3);
  assert.equal(pLast.row, 3);
  assert.equal(pLast.x, "100.0000%");
  assert.equal(pLast.y, "100.0000%");
  assert.equal(isSafeEmblemPath("/hub-assets/emblems/games-poster.webp"), false);
  assert.equal(isSafeEmblemPath("../secret.webp"), false);
  assert.equal(isSafeEmblemPath("data:image/webp;base64,abc"), false);

  const html = read("public/index.html");
  assert.match(html, /id="media-workspace"/);
  assert.match(html, /id="media-player-pane"/);
  assert.match(html, /id="media-catalog"[^>]*role="listbox"/);

  const main = read("public/src/hub-ui/main.js");
  assert.match(main, /from "\.\/emblems\.js"/);
  assert.match(main, /loadEmblemManifest\(\)/);
  assert.doesNotMatch(main, /slab-badge/);
  assert.doesNotMatch(main, /slab-footer|slab-link/);
  assert.doesNotMatch(main, /action\.launch|action\.open/);
  assert.match(main, /el\("a",\s*\{\s*className:\s*"slab-3d slab-3d--nav"/);
  assert.match(main, /new Set\(\["multiverse", "games", "media"\]\)/);
  assert.match(main, /el\("video"/);
  assert.match(main, /preload:\s*"metadata"/);
  assert.match(main, /playsinline:\s*true/);
  assert.match(main, /media-item-row/);
  assert.match(main, /role:\s*"option"/);
  assert.match(main, /"aria-selected"/);
  assert.match(main, /tr\("status\.comingSoon"\)/);

  const media = listMediaItems();
  assert.deepEqual(validateMediaIndex(media), []);
  assert.ok(media.some((item) => item.id === "mysterious-blues" && item.src === "./media/mysterious-blues.mp4"));

  const css = read("public/launcher.css");
  assert.match(css, /\.game-card-face\s*\{[^}]*flex-direction:\s*column/);
  assert.match(css, /\.game-card-face\s*\{[^}]*align-items:\s*stretch/);
  assert.match(css, /\.game-preview\s*\{[^}]*flex:\s*0 0 auto/);
  assert.match(css, /\.game-preview\s*\{[^}]*aspect-ratio:\s*16\s*\/\s*9/);
  assert.match(css, /body:not\(\[data-view="hub"\]\)\s*\.hub-rig\s*\{[^}]*--stage-tilt-scale:\s*0/);
  assert.doesNotMatch(css, /\.slab-badge\b/);
  assert.doesNotMatch(css, /\.slab-footer\b/);
  assert.doesNotMatch(css, /\.slab-link\b/);
  for (const oldHex of ["#331c1b", "#231416", "#180d10", "#6b2920", "#4f1d18"]) {
    assert.equal(css.toLowerCase().includes(oldHex), false, `old brown/rust hex ${oldHex} must be replaced`);
  }
});

test("index.html local refs resolve to existing files and launcher.html redirects with search/hash", () => {
  const html = read("public/index.html");
  const refs = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 2);
  for (const ref of refs) {
    const rel = ref.replace(/^\.\//, "public/");
    assert.ok(exists(rel), `missing referenced file: ${ref} -> ${rel}`);
  }

  const redirect = read("public/launcher.html");
  assert.match(redirect, /<meta http-equiv="refresh" content="0; url=\.\/index\.html">/);
  assert.match(redirect, /location\.replace\("\.\/index\.html" \+ location\.search \+ location\.hash\)/);

  const brooklyn = read("public/brooklyn.html");
  assert.match(brooklyn, /<title>Mul-Yon — Brooklyn, 1984<\/title>/);
  assert.match(brooklyn, /<script type="module" src="\.\/src\/app\.js"><\/script>/);
  assert.match(brooklyn, /href="\.\/styles\.css"/);
});
