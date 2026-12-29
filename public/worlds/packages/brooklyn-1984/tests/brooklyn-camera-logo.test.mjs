import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import {
  BROOKLYN_CAMERA_MODES,
  createBrooklynInteractions,
  cycleBrooklynCameraMode
} from "../src/scene/brooklyn-interactions.js";
import { getCameraModeFov } from "../../../../src/core/camera/camera-rig.js";
import { clampBrooklynCameraPosition } from "../src/scene/brooklyn-runtime.js";
import { getModeControls } from "../../../../src/core/app/ui-panels.js";

const ROOT = process.cwd();

test("camera lenses stay comfortable and aspect/DPR stay continuously synced", () => {
  const third = getCameraModeFov("third-person");
  const overhead = getCameraModeFov("overhead");
  const first = getCameraModeFov("first-person");
  assert.ok(third >= 50 && third <= 58, `third-person FOV ${third} stays in the comfortable band`);
  assert.ok(overhead < third, "overhead hover view uses a tighter lens");
  assert.ok(first > third, "first-person opens up slightly wider");
  assert.equal(getCameraModeFov("bogus"), third, "unknown modes fall back to third-person");

  const engine = fs.readFileSync(path.join(ROOT, "public/src/core/engine/three-engine.js"), "utf8");
  assert.match(engine, /ResizeObserver/, "canvas size changes must re-sync the projection");
  assert.match(engine, /resolution: \$\{window\.devicePixelRatio/, "DPR changes must re-sync the projection");
  assert.match(engine, /activeAdapter\.camera\.aspect = width \/ height/);
  assert.doesNotMatch(engine, /16 \/ 9/, "the engine must never hardcode a widescreen aspect");

  const adapter = [
    "brooklyn-scene-adapter.js",
    "brooklyn-scene-world.js",
    "brooklyn-scene-cast.js",
    "brooklyn-scene-subsystems.js",
    "brooklyn-scene-qa.js"
  ].map(file => fs.readFileSync(path.join(ROOT, "public/worlds/packages/brooklyn-1984/src/scene", file), "utf8")).join("\n");
  assert.doesNotMatch(adapter, /16 \/ 9/, "the Brooklyn camera must be sized from the real canvas box");
  assert.match(adapter, /cameraMode: "third-person"/, "exterior spawn defaults to behind-the-player third-person");
  assert.match(adapter, /new THREE\.PerspectiveCamera\(55,/);
});

test("V camera cycles cleanly through third-person, overhead, and first-person", () => {
  assert.deepEqual(BROOKLYN_CAMERA_MODES, ["third-person", "overhead", "first-person"]);
  assert.equal(cycleBrooklynCameraMode("first-person"), "third-person");
  assert.equal(cycleBrooklynCameraMode("third-person"), "overhead");
  assert.equal(cycleBrooklynCameraMode("overhead"), "first-person");
  assert.equal(cycleBrooklynCameraMode("unknown"), "third-person");

  const messages = [];
  const runtime = { cameraMode: "first-person", headlightsOn: true, yaw: 0, pitch: 0 };
  const interactions = createBrooklynInteractions({
    physics: {
      getInspectState: () => ({ active: false }),
      getDrivingState: () => ({ active: false }),
      getMode: () => "exterior",
      getPlayerPosition: () => [0, 1.65, 10],
      getHeroCar: () => null,
      getInspectableProps: () => []
    },
    data: {},
    actions: { showInteractionMessage: msg => messages.push(msg) },
    runtime,
    getClockPhase: () => 0.2
  });

  assert.equal(interactions.handleKeyAction("KeyV"), true);
  assert.equal(runtime.cameraMode, "third-person");
  assert.equal(interactions.handleKeyAction("KeyV"), true);
  assert.equal(runtime.cameraMode, "overhead");
  assert.equal(interactions.handleKeyAction("KeyV"), true);
  assert.equal(runtime.cameraMode, "first-person");
  assert.equal(messages.length, 3);
  assert.match(messages[0], /Third-person/);
  assert.match(messages[1], /Overhead/);
  assert.match(messages[2], /First-person/);

  // Controls sheet advertises the V camera cycle for walking and driving.
  for (const mode of ["walking", "driving"]) {
    const row = getModeControls(mode).find(entry => entry.label === "Camera");
    assert.ok(row, `${mode} controls must list Camera`);
    assert.match(row.keys, /V.*3rd.*High.*1st/);
  }
});

test("clampBrooklynCameraPosition keeps exterior cameras clear of walls and interior below ceiling", () => {
  const out = { x: 0, y: 0, z: 0 };
  const res = clampBrooklynCameraPosition(
    { x: 20, y: 0.2, z: 5 },
    { mode: "exterior", bounds: { minX: -12.8, maxX: 12.8, minZ: -44, maxZ: 26 }, cameraMode: "third-person", out }
  );
  assert.equal(res, out, "reuses scratch object");
  assert.ok(res.x <= 12.35 + 1e-9);
  assert.ok(res.y >= 0.85 - 1e-9);

  const overhead = clampBrooklynCameraPosition(
    { x: 0, y: 1.2, z: 5 },
    { mode: "exterior", bounds: { minX: -12.8, maxX: 12.8, minZ: -44, maxZ: 26 }, cameraMode: "overhead" }
  );
  assert.ok(overhead.y >= 3.5);

  const interior = clampBrooklynCameraPosition(
    { x: 9, y: 5, z: -12 },
    { mode: "interior", activeHome: { interior: { size: [8, 3.2, 11] } }, cameraMode: "third-person" }
  );
  assert.ok(interior.x <= 3.65 && interior.x >= -3.65);
  assert.ok(interior.z <= 5.15 && interior.z >= -5.15);
  assert.ok(interior.y <= 2.88 + 1e-9);
});

test("in-world minimal geometric M logo sits in a static 3D warm sunset plaque with unique ids", () => {
  const html = fs.readFileSync(path.join(ROOT, "public/brooklyn.html"), "utf8");
  const styles = fs.readFileSync(path.join(ROOT, "public/styles.css"), "utf8");

  const start = html.indexOf('<svg class="brand-mark"');
  const end = html.indexOf("</svg>", start);
  const svg = html.slice(start, end);
  const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.ok(ids.length >= 4, "minimal M mark defines world-logo-* ids");
  assert.equal(new Set(ids).size, ids.length, "every world-logo-* id is unique");
  for (const id of ids) assert.match(id, /^world-logo-/);

  const brandRule = styles.match(/\.brand\s*\{([^}]*)\}/)?.[1] || "";
  assert.match(brandRule, /border:\s*2px solid #d95d47/);
  assert.match(brandRule, /border-top-color:\s*#f4bd86/);
  assert.match(brandRule, /box-shadow:[^;]*#441a16/);
  assert.doesNotMatch(styles, /backdrop-filter/);
});
