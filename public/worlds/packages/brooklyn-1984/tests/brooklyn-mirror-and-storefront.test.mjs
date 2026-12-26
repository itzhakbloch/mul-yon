import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import * as THREE from "../../../../vendor/three/build/three.module.js";

import {
  BROOKLYN_BUILDING_GLB_OVERRIDES,
  listSeamlessWalkInBuildingIds
} from "../src/scene/brooklyn-building-glb.js";
import {
  buildSmartRoomBounds,
  extractSmartObjects
} from "../src/scene/brooklyn-smart-objects.js";
import {
  computeMirrorFrustumCamera,
  createBrooklynMirror,
  shouldRenderMirror
} from "../src/scene/brooklyn-mirror.js";

const ROOT = process.cwd();

function parseGlbNodes(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67);
  assert.equal(buf.readUInt32LE(4), 2);
  assert.equal(buf.readUInt32LE(8), buf.length);
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
}

test("empire-barber GLB is registered as seamless walk-in and contains valid Smart Objects + mirror anchor", () => {
  const ids = listSeamlessWalkInBuildingIds(BROOKLYN_BUILDING_GLB_OVERRIDES);
  assert.ok(ids.includes("corner-pharmacy"));
  assert.ok(ids.includes("empire-barber"));

  const glbPath = path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/empire-barber.glb");
  assert.ok(fs.existsSync(glbPath));
  const gltf = parseGlbNodes(glbPath);
  assert.ok(fs.statSync(glbPath).size <= 1572864);
  for (const img of gltf.images || []) {
    assert.equal(img.uri, undefined, "all textures must be embedded");
  }
  for (const mat of gltf.materials || []) {
    if (mat.alphaMode === "BLEND") {
      assert.match(String(mat.name || ""), /glass/i, `unexpected BLEND on ${mat.name}`);
    }
  }

  // Convert glTF node tree to lightweight JS object tree for extractSmartObjects().
  const nodes = gltf.nodes.map(n => ({
    name: n.name || "",
    position: n.translation || [0, 0, 0],
    userData: n.extras || {},
    children: []
  }));
  gltf.nodes.forEach((n, i) => {
    for (const c of n.children || []) nodes[i].children.push(nodes[c]);
  });
  const sceneRoot = { children: gltf.scenes[gltf.scene || 0].nodes.map(i => nodes[i]) };
  const smart = extractSmartObjects(sceneRoot);
  assert.equal(smart.buildingId, "empire-barber");
  assert.equal(smart.seamlessWalkIn, true);
  assert.ok(smart.colliders.length >= 10);

  const mirrorAnchor = smart.anchors.find(a => a.kind === "mirror");
  assert.ok(mirrorAnchor, "empire-barber must expose anchor_mirror_01");
  assert.equal(mirrorAnchor.width, 1.9);
  assert.equal(mirrorAnchor.height, 1.98);
  assert.ok(mirrorAnchor.facing[0] > 0.9, "left-side barber mirror must face +X into shop");

  const room = buildSmartRoomBounds(smart, { position: [-9.5, 0, -7], yaw: 0, scale: 1 });
  assert.ok(room);
  assert.ok(room.innerMaxX > room.innerMinX + 4.5);
  assert.ok(room.innerMaxZ > room.innerMinZ + 6.5);
});

test("shouldRenderMirror enforces room bounds, max distance, and front-side culling", () => {
  const room = { innerMinX: -12.2, innerMaxX: -6.7, innerMinZ: -11.7, innerMaxZ: -2.3 };
  const center = [-12.08, 1.29, -7.0];
  const normal = [1, 0, 0];

  assert.equal(shouldRenderMirror({
    playerPos: [-9.5, 1.65, -7.0],
    cameraPos: [-9.5, 1.65, -7.0],
    mirrorCenter: center,
    mirrorNormal: normal,
    roomBounds: room
  }), true);

  assert.equal(shouldRenderMirror({
    playerPos: [-2.0, 1.65, -7.0],
    cameraPos: [-2.0, 1.65, -7.0],
    mirrorCenter: center,
    mirrorNormal: normal,
    roomBounds: room
  }), false, "outside room must cull mirror pass");

  assert.equal(shouldRenderMirror({
    playerPos: [-12.5, 1.65, -7.0],
    cameraPos: [-12.5, 1.65, -7.0],
    mirrorCenter: center,
    mirrorNormal: normal,
    roomBounds: room
  }), false, "behind mirror plane must cull");

  assert.equal(shouldRenderMirror({
    playerPos: [-9.5, 1.65, -7.0],
    cameraPos: [-9.5, 1.65, -7.0],
    mirrorCenter: center,
    mirrorNormal: normal,
    roomBounds: room,
    maxDistance: 1.0
  }), false, "beyond maxDistance must cull");
});

test("computeMirrorFrustumCamera reflects virtual eye across mirror plane", () => {
  const pose = computeMirrorFrustumCamera({
    cameraPos: [-9.08, 1.65, -7.0],
    mirrorCenter: [-12.08, 1.29, -7.0],
    mirrorNormal: [1, 0, 0],
    width: 1.9,
    height: 1.98
  });
  assert.equal(pose.active, true);
  assert.ok(Math.abs(pose.position[0] - (-15.08)) < 1e-6, "eye at +3m in front reflects to -3m behind");
  assert.ok(Math.abs(pose.position[1] - 1.65) < 1e-6);
  assert.ok(Math.abs(pose.lookAt[0] - (-14.08)) < 1e-6, "virtual camera looks straight along +normal");
  assert.ok(pose.right > pose.left && pose.top > pose.bottom);
});

test("createBrooklynMirror brackets playerBody.setMirrorMode(true/false) safely even on render throw and disposes", () => {
  const parent = new THREE.Group();
  const mirror = createBrooklynMirror({
    THREE,
    parent,
    mirrorCenter: [-12.08, 1.29, -7.0],
    mirrorNormal: [1, 0, 0],
    width: 1.9,
    height: 1.98,
    roomBounds: { innerMinX: -12.2, innerMaxX: -6.7, innerMinZ: -11.7, innerMaxZ: -2.3 },
    coarsePointer: false
  });
  assert.equal(mirror.getResolution(), 512);
  assert.equal(parent.children.length, 1);

  const calls = [];
  let mode = false;
  const playerBody = {
    isMirrorMode: () => mode,
    setMirrorMode(v) { mode = Boolean(v); calls.push(`mode:${mode}`); }
  };
  let curTarget = "screen";
  const mainCam = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 100);
  mainCam.position.set(-9.5, 1.65, -7.0);
  const scene = new THREE.Scene();

  const fakeRenderer = {
    getRenderTarget: () => curTarget,
    setRenderTarget(t) { curTarget = t; },
    clear() {},
    render() {
      calls.push(`render:vis=${mirror.mesh.visible}:mode=${mode}`);
      // Recursion guard check
      assert.equal(mirror.renderReflection(fakeRenderer, scene, mainCam, { playerPos: [-9.5, 1.65, -7], playerBody }), false);
    }
  };

  assert.equal(mirror.renderReflection(fakeRenderer, scene, mainCam, { playerPos: [-9.5, 1.65, -7], playerBody }), true);
  assert.deepEqual(calls, ["mode:true", "render:vis=false:mode=true", "mode:false"]);
  assert.equal(curTarget, "screen");
  assert.equal(mirror.mesh.visible, true);
  assert.equal(mode, false);

  // Error safety in finally block
  const throwingRenderer = {
    getRenderTarget: () => "screen",
    setRenderTarget(t) { curTarget = t; },
    clear() {},
    render() { throw new Error("boom"); }
  };
  assert.throws(() => mirror.renderReflection(throwingRenderer, scene, mainCam, { playerPos: [-9.5, 1.65, -7], playerBody }), /boom/);
  assert.equal(mode, false, "mirrorMode must be restored on throw");
  assert.equal(mirror.mesh.visible, true, "mirror visibility must be restored on throw");
  assert.equal(curTarget, "screen", "render target must be restored on throw");

  mirror.dispose();
  assert.equal(parent.children.length, 0);
});
