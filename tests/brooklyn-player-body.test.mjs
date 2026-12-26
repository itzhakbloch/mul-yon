import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "../public/vendor/three/build/three.module.js";
import {
  PLAYER_BODY_EYE_HEIGHT,
  PLAYER_BODY_FIRST_PERSON_BACK_OFFSET,
  computePlayerBodyPose,
  createBrooklynPlayerBody
} from "../public/src/three/brooklyn-player-body.js";

function collectVisibleVerticesInWorld(root) {
  root.updateMatrixWorld(true);
  const out = [];
  const v = new THREE.Vector3();
  root.traverse(node => {
    if (!node.isMesh || !node.geometry?.attributes?.position) return;
    let cur = node;
    while (cur) {
      if (cur.visible === false) return;
      cur = cur.parent;
    }
    const pos = node.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
      out.push(v.clone());
    }
  });
  return out;
}

test("player body stays within budget (<=2800 tris), grounds shoes at streetSurfaceY, and supports mirrorMode", () => {
  const disposables = [];
  const body = createBrooklynPlayerBody(THREE, { disposables });
  const tris = body.getTriangleCount();
  assert.ok(tris > 500 && tris <= 2800, `expected detailed lightweight body (501..2800 tris), got ${tris}`);

  // Third-person exterior: full body + head visible, grounded on sidewalk y=0.18
  body.update({ x: 5.5, groundY: 0.18, z: 12.0, yaw: 0, walkSpeed: 0, simTime: 0, cameraMode: "third-person" });
  assert.equal(body.group.visible, true);
  assert.equal(body.getHeadVisible(), true);
  const box = new THREE.Box3().setFromObject(body.group);
  assert.ok(Math.abs(box.min.y - 0.18) < 0.005, `shoes must rest on sidewalk y=0.18, got ${box.min.y}`);

  // Interior floor grounding y=0.0
  body.update({ x: 0, groundY: 0.0, z: 0, yaw: 0, walkSpeed: 0, simTime: 0, cameraMode: "first-person" });
  body.group.updateMatrixWorld(true);
  assert.equal(body.group.visible, true);
  assert.equal(body.getHeadVisible(), false, "head and neck must be hidden in first-person");
  const shoeBox = new THREE.Box3().setFromObject(body.leftLeg.shoe);
  assert.ok(Math.abs(shoeBox.min.y - 0.0) < 0.005, `shoes must rest on interior floor y=0.0, got ${shoeBox.min.y}`);

  // Mirror mode reveals head & neck even in first-person, centered at player XZ
  body.setMirrorMode(true);
  assert.equal(body.isMirrorMode(), true);
  assert.equal(body.getHeadVisible(), true, "mirrorMode must reveal head/neck for planar reflections");
  assert.equal(body.group.position.z, 0, "mirrorMode removes first-person back offset");
  body.setMirrorMode(false);
  assert.equal(body.getHeadVisible(), false);
  assert.ok(Math.abs(body.group.position.z - PLAYER_BODY_FIRST_PERSON_BACK_OFFSET) < 1e-6);

  // Driving and cutscene hide body completely
  body.update({ x: 0, groundY: 0.02, z: 0, yaw: 0, cameraMode: "first-person", driving: true });
  assert.equal(body.group.visible, false, "player body must hide while driving");
  body.update({ x: 0, groundY: 0.02, z: 0, yaw: 0, cameraMode: "third-person", driving: false, cutscene: true });
  assert.equal(body.group.visible, false, "player body must hide during cutscenes");

  body.dispose();
  assert.equal(body.group.parent, null);
});

test("player body animates legs when walking and freezes cleanly under reducedMotion", () => {
  const idle = computePlayerBodyPose({ walkSpeed: 0, simTime: 1.0, reducedMotion: false });
  assert.equal(idle.leftLegX, 0);
  assert.equal(idle.rightLegX, 0);

  const walking = computePlayerBodyPose({ walkSpeed: 4.0, simTime: 0.25, reducedMotion: false });
  assert.ok(Math.abs(walking.leftLegX) > 0.1, "walking must swing left leg");
  assert.ok(Math.abs(walking.rightLegX + walking.leftLegX) < 1e-6, "legs swing in opposition");

  const reduced = computePlayerBodyPose({ walkSpeed: 4.0, simTime: 0.25, reducedMotion: true });
  assert.equal(reduced.leftLegX, 0);
  assert.equal(reduced.rightLegX, 0);
  assert.equal(reduced.torsoBobY, 0);
});

test("first-person player body has zero near-plane clipping across pitch=[-1.45, 0, +1.0] and shows feet when looking down", () => {
  const body = createBrooklynPlayerBody(THREE);
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 100);
  const yaw = 0.35;
  const px = 1.2;
  const pz = 4.0;
  const groundY = 0.02;
  const eyeY = groundY + PLAYER_BODY_EYE_HEIGHT;

  body.update({
    x: px,
    groundY,
    z: pz,
    yaw,
    walkSpeed: 0,
    simTime: 0,
    cameraMode: "first-person",
    driving: false,
    reducedMotion: false
  });
  assert.equal(body.getHeadVisible(), false);
  const verts = collectVisibleVerticesInWorld(body.group);
  assert.ok(verts.length > 50, "expected visible torso/leg/shoe vertices");

  const ndc = new THREE.Vector3();
  const view = new THREE.Vector3();
  for (const pitch of [-1.45, 0, 1.0]) {
    camera.position.set(px, eyeY, pz);
    const dx = Math.sin(yaw) * Math.cos(pitch);
    const dy = Math.sin(pitch);
    const dz = -Math.cos(yaw) * Math.cos(pitch);
    camera.lookAt(px + dx * 10, eyeY + dy * 10, pz + dz * 10);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();

    let visibleInFrustum = 0;
    let clippedNear = 0;
    for (const v of verts) {
      view.copy(v).applyMatrix4(camera.matrixWorldInverse);
      // Camera looks down -Z in view space; depth > 0 means in front of eye plane.
      const depth = -view.z;
      if (depth <= 0) continue;
      ndc.copy(v).project(camera);
      const insideXY = Math.abs(ndc.x) <= 1.0 && Math.abs(ndc.y) <= 1.0;
      if (insideXY && depth < camera.near + 0.04) {
        clippedNear += 1;
      }
      if (insideXY && depth >= camera.near && depth <= camera.far) {
        visibleInFrustum += 1;
      }
    }
    assert.equal(clippedNear, 0, `pitch=${pitch} clipped ${clippedNear} player-body vertices against near plane`);
    if (pitch === -1.45) {
      assert.ok(visibleInFrustum > 20, `looking down (pitch=-1.45) must frame player body/legs/shoes, saw ${visibleInFrustum} verts`);
    }
  }

  body.dispose();
});
