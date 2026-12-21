import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  BROOKLYN_FACADE_OFFSETS,
  clampInteriorFurnishing,
  resolveAwningLayout
} from "../public/src/three/brooklyn-architecture.js";
import {
  INTERIOR_EXTERIOR_FACADE_GAP,
  collectIntersectingMassIds,
  getInteriorExteriorRoomBounds
} from "../public/src/three/brooklyn-runtime.js";
import {
  CAMERA_CONTROL_TAP_MAX_MS,
  createCameraControlTapState,
  stepCameraControlTapDown,
  stepCameraControlTapUp
} from "../public/src/app/input-controller.js";

const repoFile = relative => readFileSync(new URL(`../${relative}`, import.meta.url), "utf8");

// ---- HUD camera toggle ----

test("index.html adds one camera toggle beside the menu button without breaking its contract", () => {
  const html = repoFile("public/index.html");
  const menu = html.indexOf('id="menu-button"');
  const camera = html.indexOf('id="camera-toggle-button"');
  assert.notEqual(camera, -1, "camera toggle must exist");
  assert.ok(camera > menu, "camera toggle sits after the menu button");
  assert.ok(camera - menu < 400, "camera toggle is a sibling right beside the menu button");
  assert.match(html, /id="camera-toggle-button"[^>]*aria-label="Camera: Third-person"/);
  assert.match(html, /id="menu-button"[^>]*aria-controls="menu-panel"[^>]*aria-expanded="false"/);
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, "DOM ids stay unique");
});

test("styles.css gives the camera toggle mobile, coarse-pointer, focus, and reduced-motion rules", () => {
  const styles = repoFile("public/styles.css");
  assert.match(styles, /\.camera-toggle-button\s*\{[^}]*position:\s*absolute/);
  assert.match(styles, /\.camera-toggle-button:focus-visible/);
  const section = (marker, useLast = false) => {
    const start = useLast ? styles.lastIndexOf(marker) : styles.indexOf(marker);
    assert.notEqual(start, -1, `${marker} must exist`);
    const next = styles.indexOf("@media", start + marker.length);
    return styles.slice(start, next === -1 ? undefined : next);
  };
  const coarse = section("@media (pointer: coarse)");
  assert.match(coarse, /\.camera-toggle-button\s*\{[^}]*min-height:\s*44px/);
  const mobile = section("@media (max-width: 620px)");
  assert.match(mobile, /\.camera-toggle-button\s*\{/);
  const reduced = section("@media (prefers-reduced-motion: reduce)", true);
  assert.match(
    styles,
    /@media \(prefers-reduced-motion: reduce\) \{[^@]*\.camera-toggle-button[^@]*\}/,
    "some reduced-motion block must cover the camera toggle"
  );
  assert.ok(reduced.length > 0);
});

test("app.js and ui-panels.js wire the toggle defensively with no per-frame writes", () => {
  const app = repoFile("public/src/app.js");
  assert.match(app, /cameraButton:\s*document\.querySelector\("#camera-toggle-button"\)/);
  assert.match(app, /cycleCameraMode:\s*\(\)\s*=>\s*Boolean\(state\.threeEngine\?\.handleKeyAction\?\.\("KeyV"\)\)/);
  assert.match(app, /getCameraMode:\s*\(\)\s*=>\s*state\.threeEngine\?\.getDiagnostics\?\.\(\)\.cameraMode/);
  const panels = repoFile("public/src/app/ui-panels.js");
  assert.match(panels, /cameraButton\?\.addEventListener\("click"/);
  assert.match(panels, /if \(label === cameraLabelCache\) return;/, "label writes are dirty-checked");
  assert.match(panels, /actions\.cycleCameraMode\?\.\(\)/);
});

// ---- Tap-only Control ----

const ctrl = { code: "ControlLeft" };
const tapDown = (state, event, at) => stepCameraControlTapDown(state, event, at);
const tapUp = (state, event, at) => stepCameraControlTapUp(state, event, at);

test("a short unchorded Control tap toggles the camera on keyup", () => {
  let state = tapDown(createCameraControlTapState(), ctrl, 1000);
  const result = tapUp(state, ctrl, 1000 + CAMERA_CONTROL_TAP_MAX_MS);
  assert.equal(result.toggle, true);
  assert.deepEqual(result.state, createCameraControlTapState());
});

test("holding Control longer than the tap window never toggles", () => {
  const state = tapDown(createCameraControlTapState(), ctrl, 0);
  assert.equal(tapUp(state, ctrl, CAMERA_CONTROL_TAP_MAX_MS + 1).toggle, false);
});

test("Control chords (Ctrl+C, Ctrl+R, Ctrl+W, Ctrl+Tab, Ctrl+Shift+I) never toggle", () => {
  for (const chord of ["KeyC", "KeyR", "KeyW", "Tab", "ShiftLeft"]) {
    let state = tapDown(createCameraControlTapState(), ctrl, 0);
    state = tapDown(state, { code: chord }, 20);
    if (chord === "ShiftLeft") state = tapDown(state, { code: "KeyI" }, 40);
    assert.equal(tapUp(state, ctrl, 90).toggle, false, `${chord} must suppress the toggle`);
  }
});

test("keyup of a non-Control key leaves the tracker alone and repeats do not rearm", () => {
  const state = tapDown(createCameraControlTapState(), ctrl, 0);
  const other = tapUp(state, { code: "KeyC" }, 30);
  assert.equal(other.toggle, false);
  assert.equal(other.state, state);
  const repeated = tapDown(state, { code: "ControlLeft", repeat: true }, 300);
  assert.equal(repeated.startedAt, 0, "a repeat keeps the original press time");
  assert.equal(tapUp(repeated, ctrl, 320).toggle, true);
  assert.ok(CAMERA_CONTROL_TAP_MAX_MS <= 500);
});

test("input-controller wires the tracker into keydown/keyup and resets on blur", () => {
  const source = repoFile("public/src/app/input-controller.js");
  assert.match(source, /controlTapState = stepCameraControlTapDown\(controlTapState, event/);
  assert.match(source, /const tap = stepCameraControlTapUp\(controlTapState, event/);
  assert.match(source, /if \(!tap\.toggle\) return;/);
  assert.match(source, /actions\.handleThreeKeyAction\?\.\("KeyV"\)/);
  assert.match(source, /actions\.isAnyOverlayOpen\?\.\(\)/);
  assert.match(source, /window\.addEventListener\("blur", \(\) => \{\s*controlTapState = createCameraControlTapState\(\);/);
});

// ---- Awning and facade clearance ----

function rotatedExtent(entry) {
  const [px, py] = entry.p;
  const [sx, sy] = entry.s;
  const tilt = entry.r?.[2] || 0;
  const ex = Math.abs((sx / 2) * Math.cos(tilt)) + Math.abs((sy / 2) * Math.sin(tilt));
  const ey = Math.abs((sx / 2) * Math.sin(tilt)) + Math.abs((sy / 2) * Math.cos(tilt));
  return { xMin: px - ex, xMax: px + ex, yMin: py - ey, yMax: py + ey };
}

test("awning fabric, underlay, valance, and sign keep layered clearance on both sides", () => {
  for (const dir of [1, -1]) {
    const faceX = dir > 0 ? -6.5 : 6.5;
    const layout = resolveAwningLayout({ faceX, dir, depth: 10, centerZ: 3 });
    const fabric = rotatedExtent(layout.fabric);
    const underlay = rotatedExtent(layout.underlay);
    const valance = rotatedExtent(layout.valance);
    const sign = rotatedExtent(layout.sign);
    const wallDistance = dir > 0 ? fabric.xMin - faceX : faceX - fabric.xMax;
    assert.ok(wallDistance >= 0.03, `fabric clears the brick by ${wallDistance.toFixed(3)}m (dir ${dir})`);
    assert.ok(sign.yMin - fabric.yMax >= 0.03, `sign clears the fabric top by ${(sign.yMin - fabric.yMax).toFixed(3)}m`);
    assert.ok(fabric.yMin - valance.yMax >= 0.03, `valance hangs ${(fabric.yMin - valance.yMax).toFixed(3)}m below the fabric`);
    // Underlay shares the tilt, so compare in the rotated frame.
    const dy = layout.fabric.p[1] - layout.underlay.p[1];
    const gap = dy - (layout.fabric.s[1] + layout.underlay.s[1]) * 0.5;
    assert.ok(gap >= 0.02 - 1e-9, `underlay sits ${gap.toFixed(3)}m inside the fabric`);
    const offset = x => (x - faceX) * dir;
    assert.ok(offset(underlay.xMax) < offset(valance.xMin), "valance stays beyond the underlay");
    assert.ok(underlay.yMin > valance.yMax, "valance top stays under the underlay");
  }
});

test("facade offset stack stays ordered and separated", () => {
  const o = BROOKLYN_FACADE_OFFSETS;
  for (const [name, value] of Object.entries(o)) {
    assert.ok(Number.isFinite(value) && value >= 0.02, `${name} must be at least 2cm off the wall`);
  }
  assert.ok(o.windowGlass < o.windowJamb);
  assert.ok(o.windowJamb < o.windowLintel);
  assert.ok(o.windowLintel < o.windowSill);
  assert.ok(o.windowSill < o.flowerBox);
  assert.ok(o.storefrontGlass < o.storefrontFrame);
  assert.ok(o.shopDoorGlass < o.shopDoorFrame);
  assert.ok(o.shopDoorFrame < o.shopDoorHandle);
  assert.ok(o.plinth >= 0.03);
});

// ---- Interior culling and shell clearance ----

test("room bounds map through the interior alignment and include the facade gap", () => {
  const right = getInteriorExteriorRoomBounds({
    side: "right", faceX: 6.5, doorZ: 1.9, halfWidth: 4, halfDepth: 5.5, height: 3.2,
    facadeGap: INTERIOR_EXTERIOR_FACADE_GAP, margin: 0.25
  });
  assert.equal(right.xMin, 6.5 + INTERIOR_EXTERIOR_FACADE_GAP - 0.25);
  assert.equal(right.xMax, 6.5 + INTERIOR_EXTERIOR_FACADE_GAP + 11 + 0.25);
  assert.equal(right.zMin, 1.9 - 4 - 0.25);
  assert.equal(right.zMax, 1.9 + 4 + 0.25);
  const left = getInteriorExteriorRoomBounds({
    side: "left", faceX: -6.5, doorZ: -7, halfWidth: 4, halfDepth: 5.5, height: 3.2,
    facadeGap: INTERIOR_EXTERIOR_FACADE_GAP, margin: 0.25
  });
  assert.equal(left.xMin, -6.5 - INTERIOR_EXTERIOR_FACADE_GAP - 11 - 0.25);
  assert.equal(left.xMax, -6.5 - INTERIOR_EXTERIOR_FACADE_GAP + 0.25);
  assert.equal(left.zMin, -7 - 4 - 0.25);
  assert.ok(INTERIOR_EXTERIOR_FACADE_GAP - 0.1 >= 0.03, "facade gap clears the interior wall slab");
});

test("multi-mass culling hides every shell touching the room and keeps far shells", () => {
  const bounds = getInteriorExteriorRoomBounds({
    side: "right", faceX: 6.5, doorZ: 1.9, halfWidth: 4, halfDepth: 5.5, height: 3.2,
    facadeGap: INTERIOR_EXTERIOR_FACADE_GAP, margin: 0.25
  });
  const masses = [
    { id: "main:marina-diner", min: [6.5, 0, -5], max: [12.5, 11, 5] },
    { id: "sibling:greenpoint-west", min: [13.5, 0, 0], max: [19.5, 12, 10] },
    { id: "sibling:greenpoint-far", min: [13.5, 0, -24], max: [19.5, 12, -14] },
    { id: "main:opposite", min: [-12.5, 0, -5], max: [-6.5, 12, 5] },
    { id: "sibling:too-high", min: [13.5, 9, 0], max: [19.5, 12, 10] }
  ];
  assert.deepEqual(
    collectIntersectingMassIds(bounds, masses),
    ["main:marina-diner", "sibling:greenpoint-west"]
  );
  assert.deepEqual(collectIntersectingMassIds(null, masses), []);
});

test("parallel block exposes sibling masses and the Bauhaus shell is registered", () => {
  const parallel = repoFile("public/src/three/brooklyn-parallel-block.js");
  assert.match(parallel, /buildingMasses:\s*arch\.buildingMasses/);
  const architecture = repoFile("public/src/three/brooklyn-architecture.js");
  assert.match(architecture, /buildingMasses\.set\(bauhaus\.buildingId, bauhaus\.mass\)/);
  const runtime = repoFile("public/src/three/brooklyn-runtime.js");
  assert.match(runtime, /push\("main:", architecture\.buildingMasses, 0\)/);
  assert.match(runtime, /push\("sibling:", parallelBlock\?\.buildingMasses, parallelOffsetX\)/);
  assert.match(runtime, /restoreHiddenBuildingMasses\(\)/);
  assert.match(runtime, /hideStreetGroup\(parallelBlock\?\.siblingGroup\)/);
  assert.match(runtime, /hideStreetGroup\(parallelBlock\?\.alley\?\.group\)/);
  assert.match(runtime, /hideStreetGroup\(parallelBlock\?\.rearConnector\?\.group\)/);
  assert.match(runtime, /restoreStreetGroups\(\)/);
});

test("interior shell is inset and every furnishing is clamped clear of the walls", () => {
  const architecture = repoFile("public/src/three/brooklyn-architecture.js");
  assert.match(architecture, /const wallInset = 0\.05;/);
  assert.match(architecture, /-halfD \+ wallInset/);
  const menuBoard = clampInteriorFurnishing({ x: 0, z: -5.15, width: 1.1, depth: 0.7 });
  assert.ok(menuBoard.z - 0.35 >= -5.5 + 0.05 + 0.1, "menu board clears the inset back wall");
  const mirror = clampInteriorFurnishing({ x: -1.7, z: -4.95, width: 1.1, depth: 0.7 });
  assert.ok(mirror.z - 0.35 >= -5.5 + 0.05 + 0.1);
  const shelf = clampInteriorFurnishing({ x: 2.7, z: -4.5, width: 1.25, depth: 0.6 });
  assert.ok(shelf.x + 0.625 <= 4 - 0.05 - 0.1);
  const interior = clampInteriorFurnishing({ x: 0, z: 0, width: 2, depth: 1 });
  assert.deepEqual(interior, { x: 0, z: 0 }, "centered items stay put");
});
