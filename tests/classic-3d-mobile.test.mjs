import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const IDS = [
  "neon-brick-breaker-3d",
  "sky-hopper-3d",
  "stack-spire-3d",
  "orbit-blaster-3d",
  "pinball-pop-3d",
  "simon-totem-3d",
  "night-run-3d"
];
const KEYBOARD_ONLY = ["orbit-blaster-3d", "pinball-pop-3d", "sky-hopper-3d"];

test("classic 3D mobile shell: viewport-fit, touch-action, 100dvh, safe-area, and 44px targets", () => {
  for (const id of IDS) {
    const html = read(`public/games/${id}/index.html`);
    const css = read(`public/games/${id}/style.css`);
    assert.match(html, /viewport-fit=cover/, `${id} missing viewport-fit=cover`);
    assert.match(css, /touch-action\s*:\s*none/, `${id} missing touch-action: none`);
    assert.match(css, /100dvh/, `${id} missing 100dvh`);
    assert.match(css, /env\(safe-area-inset-/, `${id} missing safe-area inset`);
    assert.match(css, /min-height:\s*44px|min-height:\s*5[0-9]px|min-height:\s*6[0-9]px/, `${id} missing 44px tap targets`);
  }
});

test("classic 3D lifecycle: first-gesture audio unlock, visibility pause, host bridge, and dispose", () => {
  for (const id of IDS) {
    const main = read(`public/games/${id}/main.js`);
    const game = read(`public/games/${id}/game.js`);
    assert.match(main, /unlockAudioOnGesture|unlockAudio\(\)/, `${id} missing first-gesture audio unlock`);
    assert.match(game, /unlockAudio\(\)/, `${id} missing game.unlockAudio API`);
    assert.match(main, /addEventListener\("visibilitychange"/, `${id} missing visibilitychange pause`);
    assert.match(main, /mul-yon:visibility/, `${id} missing host visibility bridge`);
    assert.match(main, /game\.dispose\(\)/, `${id} missing dispose wiring`);
  }
});

test("keyboard-only classic 3D games expose touch-only overlays wired to existing input handlers", () => {
  for (const id of KEYBOARD_ONLY) {
    const html = read(`public/games/${id}/index.html`);
    const main = read(`public/games/${id}/main.js`);
    const css = read(`public/games/${id}/style.css`);
    assert.match(html, /id="touch-controls"/, `${id} missing touch control overlay`);
    assert.match(html, /id="touch-(left|right|up|down|thrust|fire|launch)-btn"/, `${id} missing touch buttons`);
    assert.match(css, /\.touch-controls\s*\{[\s\S]*display:\s*none/, `${id} touch controls must start hidden`);
    assert.match(css, /pointer:\s*coarse/, `${id} touch controls need coarse-pointer visibility rule`);
    assert.match(main, /touch-(left|right|up|down|thrust|fire|launch)-btn/, `${id} touch buttons not wired`);
  }
});

test("night-run-3d preserves its existing touch driving controls", () => {
  const html = read("public/games/night-run-3d/index.html");
  const main = read("public/games/night-run-3d/main.js");
  for (const control of ["left", "right", "gas", "brake", "drift", "boost"]) {
    assert.match(html, new RegExp(`id="touch-${control}-btn"`), `missing touch-${control}-btn`);
  }
  assert.match(main, /bindTouch\("touch-left-btn", "left"\)/);
  assert.match(main, /bindTouch\("touch-boost-btn", "boost"\)/);
});

test("play host mobile shell and visibility bridge", () => {
  const html = read("public/games/play.html");
  const css = read("public/games/play.css");
  const host = read("public/games/play-host.js");
  assert.match(html, /viewport-fit=cover/);
  assert.match(css, /100dvh/);
  assert.match(css, /env\(safe-area-inset-/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /pointer:\s*coarse/);
  assert.match(host, /mul-yon:visibility/);
  assert.match(host, /postMessage/);
  assert.match(host, /visibilitychange/);
});
