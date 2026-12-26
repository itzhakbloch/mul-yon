import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  BROOKLYN_FACADE_STYLES,
  BROOKLYN_FACADE_SURFACES,
  DEFAULT_BROOKLYN_FACADE_STYLE,
  resolveBrooklynFacade,
  summarizeBrooklynFacades
} from "../src/scene/brooklyn-facades.js";

const ROOT = process.cwd();
const WORLD_FILES = [
  "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json",
  "public/worlds/era/1980s/nyc/brooklyn/greenpoint.json"
];

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
}

test("brooklyn facades: resolver normalizes styles, tints, and safe fallbacks", () => {
  assert.equal(DEFAULT_BROOKLYN_FACADE_STYLE, "red-brick");
  assert.deepEqual([...BROOKLYN_FACADE_SURFACES], ["brick", "stone"]);

  const legacy = resolveBrooklynFacade({});
  assert.equal(legacy.style, "red-brick");
  assert.equal(legacy.surface, "brick");
  assert.deepEqual(legacy.tint, [130, 72, 56]);

  const legacyTinted = resolveBrooklynFacade({ brick: [200, 100, 50] });
  assert.equal(legacyTinted.style, "red-brick");
  assert.deepEqual(legacyTinted.tint, [200, 100, 50]);

  const shorthand = resolveBrooklynFacade({ facade: "limestone" });
  assert.equal(shorthand.style, "limestone");
  assert.equal(shorthand.surface, "stone");
  assert.deepEqual(shorthand.tint, BROOKLYN_FACADE_STYLES.limestone.tint);

  const clamped = resolveBrooklynFacade({ facade: { style: "nope", tint: [300, -5, 12.7] } });
  assert.equal(clamped.style, "red-brick");
  assert.deepEqual(clamped.tint, [255, 0, 13]);

  const malformedTint = resolveBrooklynFacade({ facade: { style: "brownstone", tint: ["x", 1, 2] } });
  assert.equal(malformedTint.style, "brownstone");
  assert.deepEqual(malformedTint.tint, BROOKLYN_FACADE_STYLES.brownstone.tint);

  const clampedRoughness = resolveBrooklynFacade({ facade: { style: "stucco", roughness: 9, envMapIntensity: -3 } });
  assert.equal(clampedRoughness.roughness, 1);
  assert.equal(clampedRoughness.envMapIntensity, 0);
});

test("brooklyn facades: both avenues mix red brick with period stone/plaster styles", () => {
  for (const rel of WORLD_FILES) {
    const data = readJson(rel);
    const summary = summarizeBrooklynFacades(data);
    assert.ok(summary.length >= 9, `${rel}: expected a full block of buildings`);
    const brick = summary.filter(entry => entry.surface === "brick");
    const stone = summary.filter(entry => entry.surface === "stone");
    assert.ok(brick.length >= 1, `${rel}: keep red brick on a subset`);
    assert.ok(stone.length >= 1, `${rel}: add non-brick facades`);
    assert.ok(stone.length > brick.length, `${rel}: red brick must not stay the majority`);
    const styles = new Set(summary.map(entry => entry.style));
    assert.ok(styles.size >= 4, `${rel}: expected at least 4 facade styles, got ${[...styles].join(", ")}`);
    const stoneTints = new Set(stone.map(entry => entry.tint.join(",")));
    assert.ok(stoneTints.size >= 3, `${rel}: stone/plaster facades should not share one tint`);
  }
});

test("brooklyn facades: only existing texture families are reused (zero new VRAM sources)", () => {
  for (const [name, style] of Object.entries(BROOKLYN_FACADE_STYLES)) {
    assert.ok(BROOKLYN_FACADE_SURFACES.includes(style.surface), `${name} must reuse brick or stone`);
    if (style.tint) {
      assert.equal(style.tint.length, 3);
      for (const channel of style.tint) assert.ok(channel >= 0 && channel <= 255);
    }
  }
  // The module stays pure data: no Three.js, no DOM, no texture loading.
  const src = fs.readFileSync(path.join(ROOT, "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-facades.js"), "utf8");
  assert.doesNotMatch(src, /new THREE|TextureLoader|document\.|canvas\./);
});
