import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  COARSE_POINTER_DPR_CAP,
  resolveQualityPixelRatioCap
} from "../public/src/core/engine/quality-profile.js";

const root = process.cwd();
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");

test("Brooklyn mobile shell: viewport-fit, touch-action, 100dvh, safe-area, and 44px targets", () => {
  const html = read("public/brooklyn.html");
  const css = read("public/styles.css");
  assert.match(html, /name="viewport"[^>]*viewport-fit=cover/, "brooklyn.html missing viewport-fit=cover");
  assert.match(html, /id="touch-controls"/, "missing touch-controls overlay");
  assert.match(html, /id="touch-stick"/, "missing touch move stick");
  assert.match(html, /id="touch-look-stick"/, "missing touch look stick");
  assert.match(css, /#world\s*\{[^}]*touch-action:\s*none/, "#world needs touch-action: none");
  assert.match(css, /\.world-shell\s*\{[^}]*100dvh/, ".world-shell needs 100dvh");
  assert.match(css, /@media \(pointer:\s*coarse\)[\s\S]*env\(safe-area-inset-/, "coarse HUD needs safe-area insets");
  assert.match(css, /\.menu-button,[\s\S]*?min-height:\s*44px/, "coarse HUD needs 44px targets");
  assert.match(css, /\.touch-stick\s*\{[^}]*touch-action:\s*none/, "touch stick needs touch-action: none");
});

test("Brooklyn hover-only styling is gated behind hover-capable pointers", () => {
  const css = read("public/styles.css");
  for (const selector of [
    ".welcome-card button:hover",
    ".interaction-prompt:hover",
    ".menu-button:hover",
    ".resume-look-button:hover",
    ".menu-item:hover",
    ".menu-close:hover",
    ".menu-back:hover",
    ".companion-close:hover"
  ]) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(
      css,
      new RegExp(`@media \\(hover:\\s*hover\\)\\s*\\{\\s*${escaped}`),
      `${selector} must be gated behind @media (hover: hover)`
    );
  }
  assert.doesNotMatch(css, /\.interaction-prompt:hover\s*,/, "interaction prompt hover must not be bundled with focus-visible");
});

test("Brooklyn coarse-pointer DPR cap stays at or below 1.25 across every quality tier", () => {
  assert.equal(COARSE_POINTER_DPR_CAP, 1.25);
  for (const tier of ["low", "medium", "high"]) {
    const cap = resolveQualityPixelRatioCap({ tier, coarsePointer: true });
    assert.ok(cap <= 1.25, `${tier} coarse cap ${cap} exceeds 1.25`);
  }
  assert.equal(resolveQualityPixelRatioCap({ tier: "low", coarsePointer: false }), 1.0);
  assert.equal(resolveQualityPixelRatioCap({ tier: "medium", coarsePointer: false }), 1.25);
  assert.equal(resolveQualityPixelRatioCap({ tier: "high", coarsePointer: false }), 2.0);
  const engine = read("public/src/core/engine/three-engine.js");
  assert.match(
    engine,
    /resolveQualityPixelRatioCap\(\{\s*tier:\s*effectiveQualityTier,\s*coarsePointer\s*\}\)/,
    "three-engine resize must use the coarse-pointer pixel ratio cap"
  );
});

test("Brooklyn visibility lifecycle pauses audio and frames while hidden and resumes on return", () => {
  const app = read("public/src/app.js");
  const bridge = read("public/src/core/app/audio-bridge.js");
  const input = read("public/src/core/app/input-controller.js");
  assert.match(app, /document\.addEventListener\("visibilitychange"/);
  assert.match(app, /audioBridge\.setPaused\(hidden\)/);
  assert.match(app, /pausedByVisibility = true;[\s\S]*?cancelAnimationFrame\(rafId\)/);
  assert.match(app, /pausedByVisibility = false;[\s\S]*?scheduleNextFrame\(render\)/);
  assert.match(app, /window\.addEventListener\("pagehide"[\s\S]*?cancelAnimationFrame\(rafId\)/);
  assert.match(app, /window\.addEventListener\("pageshow"[\s\S]*?scheduleNextFrame\(render\)/);
  assert.match(bridge, /function setPaused\(paused\)/);
  assert.match(bridge, /pausedByVisibility/);
  assert.match(input, /document\.addEventListener\("visibilitychange"[\s\S]*?state\.keys\.clear\(\)/);
  assert.match(input, /actions\.releaseVehicleControls\?\.\("visibilitychange"\)/);
});
