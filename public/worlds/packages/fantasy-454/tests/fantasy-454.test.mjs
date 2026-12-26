import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  FANTASY_454_ISLAND_RADIUS,
  FANTASY_454_PORTAL_ID,
  FANTASY_454_PORTAL_TARGET,
  FANTASY_454_RETURN_PORTAL_POS,
  FANTASY_454_WALK_RADIUS,
  buildCrystalSpecs,
  clampIslandPosition
} from "../src/fantasy-scene.js";
import { createWorldPackage } from "../index.js";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PKG_DIR = path.resolve(DIR, "..");

test("fantasy-454 manifest declares valid fiction drop-in WorldPackage", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(PKG_DIR, "world.json"), "utf8"));
  assert.equal(manifest.version, 1);
  assert.equal(manifest.id, "fantasy-454");
  assert.equal(manifest.realm, "fiction");
  assert.equal(manifest.entry, "./index.js");
  assert.equal(manifest.proceduralOnly, true);
  assert.ok(manifest.portals.some(p => p.id === FANTASY_454_PORTAL_ID && p.targetWorldId === FANTASY_454_PORTAL_TARGET));
});

test("fantasy-454 island clamp and crystal ring math stay inside plinth bounds", () => {
  const inside = clampIslandPosition(3, 4);
  assert.deepEqual(inside, [3, 4]);
  const clamped = clampIslandPosition(40, 30);
  assert.ok(Math.hypot(clamped[0], clamped[1]) <= FANTASY_454_WALK_RADIUS + 1e-6);

  const crystals = buildCrystalSpecs(8);
  assert.equal(crystals.length, 8);
  for (const c of crystals) {
    assert.ok(Math.hypot(c.x, c.z) < FANTASY_454_ISLAND_RADIUS);
    assert.ok(c.baseY > 1.0);
  }
  assert.equal(FANTASY_454_RETURN_PORTAL_POS[2], -10.0);
});

test("createWorldPackage exposes complete lifecycle surface", () => {
  const pkg = createWorldPackage();
  for (const fn of ["mount", "update", "handleInteract", "onKeyDown", "getHudState", "getAudioControls", "isOverlayOpen", "closeOverlays", "unmount", "dispose"]) {
    assert.equal(typeof pkg[fn], "function", `missing ${fn}`);
  }
  assert.equal(pkg.isOverlayOpen(), false);
  assert.equal(pkg.getHudState().worldId, "fantasy-454");
  pkg.dispose();
});
