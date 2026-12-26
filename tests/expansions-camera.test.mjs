import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CAMERA_MODES,
  CAMERA_RIG_VERSION,
  DEFAULT_CAMERA_RIG,
  createCameraRigState,
  describeCameraState,
  directionFromAngles,
  getCameraModeProfile,
  getCameraPose,
  normalizeCameraRigState,
  resolveCameraObstacleClamp,
  restoreCameraState,
  setCameraMode,
  snapshotCameraState,
  stepCameraRig
} from "../public/src/core/camera/camera-rig.js";
import {
  AVATAR_MOTION_STATES,
  AVATAR_SPEC_VERSION,
  DEFAULT_AVATAR_SPEC,
  computeAvatarJointTransforms,
  describeAvatarPose,
  evaluateAvatarPose,
  getAvatarVisibility,
  stepAvatarMotion,
  validateAvatarSpec
} from "../public/src/core/camera/player-avatar-spec.js";

const anchor = { x: 0, y: 1.65, z: 0 };
const distance3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const finiteVec = v => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
const footIds = DEFAULT_AVATAR_SPEC.joints.filter(joint => joint.kind === "foot").map(joint => joint.id);

test("camera modes and profiles are declared", () => {
  assert.deepEqual([...CAMERA_MODES], ["first-person", "third-person", "overhead"]);
  for (const mode of CAMERA_MODES) {
    const profile = getCameraModeProfile(mode);
    assert.equal(profile.mode, mode);
    assert.ok(profile.pitchMin <= profile.pitchMax);
    assert.equal(profile.avatarVisible, mode !== "first-person");
  }
  assert.equal(getCameraModeProfile("bogus").mode, "third-person");
});

test("createCameraRigState frames every mode without NaNs", () => {
  const first = createCameraRigState({ mode: "first-person", anchor });
  const third = createCameraRigState({ mode: "third-person", anchor });
  const overhead = createCameraRigState({ mode: "overhead", anchor });
  for (const state of [first, third, overhead]) {
    assert.equal(state.version, CAMERA_RIG_VERSION);
    assert.ok(finiteVec(state.position));
    assert.ok(finiteVec(state.target));
    assert.equal(state.blend, 1);
  }
  assert.ok(distance3(first.position, anchor) < 1e-9, "first-person sits at the eye anchor");
  assert.ok(third.position.z > anchor.z, "third-person boom sits behind at yaw 0");
  assert.ok(third.position.y > anchor.y, "third-person looks down from above");
  assert.ok(overhead.position.y > third.position.y, "overhead floats higher");
  assert.ok(overhead.position.y - anchor.y > 8);
});

test("normalizeCameraRigState recovers from hostile data", () => {
  const fallback = normalizeCameraRigState(null, anchor);
  assert.equal(fallback.mode, "third-person");
  assert.ok(finiteVec(fallback.position));
  assert.equal(fallback.blend, 1);
  const normalized = normalizeCameraRigState(
    {
      version: CAMERA_RIG_VERSION,
      mode: "overhead",
      yaw: Infinity,
      pitch: 9,
      zoom: -4,
      blend: "nope",
      position: [NaN, 2, 3],
      target: { x: 1, y: NaN, z: 0 }
    },
    anchor
  );
  assert.equal(normalized.yaw, 0);
  assert.equal(normalized.pitch, getCameraModeProfile("overhead").pitchMax);
  assert.equal(normalized.zoom, DEFAULT_CAMERA_RIG.minZoom);
  assert.equal(normalized.blend, 1);
  assert.deepEqual(normalized.position, { x: 0, y: 2, z: 3 });
  assert.deepEqual(normalized.target, { x: 1, y: anchor.y, z: 0 });
});

test("look input rotates and clamps pitch per mode", () => {
  let state = createCameraRigState({ mode: "third-person", anchor });
  state = stepCameraRig(state, { look: { x: 500, y: 100000 } }, { anchor }, 0.016);
  assert.ok(state.yaw > 1);
  assert.equal(state.pitch, getCameraModeProfile("third-person").pitchMax);
  state = stepCameraRig(state, { look: { x: 0, y: -100000 } }, { anchor }, 0.016);
  assert.equal(state.pitch, getCameraModeProfile("third-person").pitchMin);
});

test("zoom stays inside configured bounds", () => {
  let state = createCameraRigState({ mode: "third-person", anchor });
  for (let i = 0; i < 200; i += 1) state = stepCameraRig(state, { zoom: 1000 }, { anchor }, 0.016);
  assert.equal(state.zoom, DEFAULT_CAMERA_RIG.maxZoom);
  for (let i = 0; i < 400; i += 1) state = stepCameraRig(state, { zoom: -1000 }, { anchor }, 0.016);
  assert.equal(state.zoom, DEFAULT_CAMERA_RIG.minZoom);
  const pose = getCameraPose(state, { anchor });
  assert.ok(distance3(pose.position, anchor) <= DEFAULT_CAMERA_RIG.maxDistance + 1);
});

test("mode transitions are continuous and settle to a blended pose", () => {
  let state = createCameraRigState({ mode: "third-person", anchor });
  const before = { ...state.position };
  state = stepCameraRig(state, { mode: "overhead" }, { anchor }, 0.016);
  assert.ok(state.blend > 0 && state.blend < 1);
  assert.ok(distance3(state.position, before) < 0.35, "first transition frame stays near the old pose");
  assert.ok(state.transition);
  let previous = state.position;
  let maxStep = 0;
  for (let i = 0; i < 200; i += 1) {
    state = stepCameraRig(state, {}, { anchor }, 0.016);
    maxStep = Math.max(maxStep, distance3(state.position, previous));
    previous = state.position;
  }
  assert.equal(state.blend, 1);
  assert.equal(state.transition, null);
  assert.ok(maxStep < 1.5, `per-frame motion stays bounded (${maxStep})`);
  const expected = getCameraPose({ ...state, mode: "overhead" }, { anchor }).desiredPosition;
  assert.ok(distance3(state.position, expected) < 1e-6);
});

test("setCameraMode is a no-op for the active or unknown mode", () => {
  const state = createCameraRigState({ mode: "third-person", anchor });
  assert.deepEqual(setCameraMode(state, "third-person"), state);
  assert.equal(setCameraMode(state, "warp").mode, "third-person");
  const switched = setCameraMode(state, "first-person");
  assert.equal(switched.mode, "first-person");
  assert.equal(switched.blend, 0);
  assert.deepEqual(switched.transition.position, state.position);
});

test("resolveCameraObstacleClamp pulls the boom out of walls and ceilings", () => {
  const wall = { id: "rear-wall", min: [-3, 0, 4], max: [3, 3, 5] };
  const hit = resolveCameraObstacleClamp([0, 1.5, 0], [0, 1.5, 10], [wall], 0.28);
  assert.equal(hit.hit, true);
  assert.equal(hit.obstacleId, "rear-wall");
  assert.ok(hit.position.z > 3 && hit.position.z < 4, `camera stops in front of the wall (${hit.position.z})`);
  assert.ok(hit.t < 1);

  const ceiling = { id: "ceiling", min: [-10, 2.5, -10], max: [10, 2.8, 10] };
  const under = resolveCameraObstacleClamp([0, 1.5, 0], [0, 9, 0], [ceiling], 0.2);
  assert.equal(under.hit, true);
  assert.ok(under.position.y < 2.5 && under.position.y > 1.5);

  const clear = resolveCameraObstacleClamp([0, 1.5, 0], [0, 1.5, 2], [wall], 0.28);
  assert.deepEqual(clear, { position: { x: 0, y: 1.5, z: 2 }, hit: false, obstacleId: null, t: 1 });
  assert.equal(resolveCameraObstacleClamp([0, 1.5, 0], [0, 1.5, 2], [], 0.28).hit, false);
});

test("interior camera stays inside a closed room", () => {
  const room = [
    { id: "floor", min: [-4, -1, -4], max: [4, 0, 4] },
    { id: "ceiling", min: [-4, 3, -4], max: [4, 3.2, 4] },
    { id: "north", min: [-4, 0, -4.4], max: [4, 3, -4] },
    { id: "south", min: [-4, 0, 4], max: [4, 3, 4.4] },
    { id: "west", min: [-4.4, 0, -4], max: [-4, 3, 4] },
    { id: "east", min: [4, 0, -4], max: [4.4, 3, 4] }
  ];
  const roomAnchor = { x: 0, y: 1.6, z: 0 };
  for (const mode of ["third-person", "overhead"]) {
    let state = createCameraRigState({ mode, anchor: roomAnchor });
    for (let i = 0; i < 120; i += 1) {
      state = stepCameraRig(state, { look: { x: 16, y: 4 } }, { anchor: roomAnchor, obstacles: room }, 0.016);
    }
    const p = state.position;
    assert.ok(p.x > -4 && p.x < 4 && p.y > 0 && p.y < 3 && p.z > -4 && p.z < 4, `${mode} escaped: ${JSON.stringify(p)}`);
  }
});

test("extreme dt and hostile input stay finite and bounded", () => {
  let state = createCameraRigState({ mode: "third-person", anchor });
  state = stepCameraRig(state, { look: { x: 1e12, y: -1e12 }, zoom: 1e12 }, { anchor }, 1e9);
  assert.ok(finiteVec(state.position));
  assert.ok(finiteVec(state.target));
  assert.ok(Number.isFinite(state.yaw) && Number.isFinite(state.pitch) && Number.isFinite(state.zoom));
  assert.ok(state.pitch >= getCameraModeProfile("third-person").pitchMin);
  assert.ok(state.pitch <= getCameraModeProfile("third-person").pitchMax);
  const dtZero = stepCameraRig(state, { look: { x: 10 } }, { anchor }, 0);
  assert.deepEqual(dtZero, state, "dt=0 does not move the rig");
  const bad = stepCameraRig({ nonsense: true }, { look: { x: NaN } }, { anchor: [Infinity, NaN, "x"] }, NaN);
  assert.ok(finiteVec(bad.position));
  assert.ok(finiteVec(bad.target));
});

test("camera stepping is deterministic and input-immutable", () => {
  const state = createCameraRigState({ mode: "third-person", anchor });
  const input = { look: { x: 12, y: -3 }, zoom: 4 };
  const context = { anchor, obstacles: [{ id: "box", min: [-10, 0, 2], max: [10, 4, 3] }] };
  const frozen = JSON.stringify([state, input, context]);
  const a = stepCameraRig(state, input, context, 0.016);
  const b = stepCameraRig(state, input, context, 0.016);
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify([state, input, context]), frozen);
});

test("snapshot round-trips exactly, including mid-transition", () => {
  let state = createCameraRigState({ mode: "third-person", anchor });
  state = stepCameraRig(state, { mode: "overhead" }, { anchor }, 0.05);
  const snapshot = snapshotCameraState(state);
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot)), snapshot);
  assert.deepEqual(restoreCameraState(snapshot), normalizeCameraRigState(state));
  assert.deepEqual(restoreCameraState(null), createCameraRigState());
});

test("directionFromAngles follows the +Y-up, yaw-0-faces--Z convention", () => {
  assert.deepEqual(directionFromAngles(0, 0).z, -1);
  assert.ok(Math.abs(directionFromAngles(0, 0).x) < 1e-12);
  const up = directionFromAngles(0, Math.PI / 2);
  assert.ok(Math.abs(up.y - 1) < 1e-12);
  const right = directionFromAngles(Math.PI / 2, 0);
  assert.ok(Math.abs(right.x - 1) < 1e-12);
  assert.ok(describeCameraState(createCameraRigState()).includes("camera at"));
});

test("avatar spec is valid and feet rest exactly on y=0", () => {
  assert.equal(DEFAULT_AVATAR_SPEC.version, AVATAR_SPEC_VERSION);
  const validation = validateAvatarSpec(DEFAULT_AVATAR_SPEC);
  assert.equal(validation.ok, true, validation.errors.join(", "));
  const rest = evaluateAvatarPose(DEFAULT_AVATAR_SPEC, { state: "idle", speed: 0, phase: 0 });
  for (const id of footIds) assert.ok(Math.abs(rest.joints[id].position[1]) < 1e-9);

  const broken = validateAvatarSpec({
    ...DEFAULT_AVATAR_SPEC,
    joints: [{ id: "root", parent: null, offset: [0, 0, 0] }, { id: "foot", parent: "root", offset: [0, 0.5, 0], kind: "foot" }]
  });
  assert.equal(broken.ok, false);
  assert.ok(broken.errors.some(error => error.includes("y=0")));
  assert.equal(validateAvatarSpec(null).ok, false);
});

test("avatar poses ground feet for idle/walk/pilot and never dip below root", () => {
  for (const state of AVATAR_MOTION_STATES) {
    for (const phase of [0, 0.4, 1.2, 2.6, 4.1, 5.9]) {
      const pose = evaluateAvatarPose(DEFAULT_AVATAR_SPEC, { state, speed: 4, phase });
      const ys = Object.values(pose.joints).map(joint => joint.position[1]);
      assert.ok(Math.min(...ys) >= -1e-9, `${state} dipped below root at phase ${phase}`);
      const lowestFoot = Math.min(...footIds.map(id => pose.joints[id].position[1]));
      if (state === "swim") assert.ok(lowestFoot >= -1e-9);
      else assert.ok(Math.abs(lowestFoot) < 1e-9, `${state} feet not grounded: ${lowestFoot}`);
    }
  }
  const walk = evaluateAvatarPose(DEFAULT_AVATAR_SPEC, { state: "walk", speed: 4, phase: 1.1 });
  const opposite = evaluateAvatarPose(DEFAULT_AVATAR_SPEC, { state: "walk", speed: 4, phase: 1.1 + Math.PI });
  assert.notDeepEqual(walk.joints["leg-left"].rotation, opposite.joints["leg-left"].rotation);
});

test("avatar motion advances deterministically with speed and clamps dt", () => {
  const a = stepAvatarMotion({ state: "walk", phase: 0 }, { state: "walk", speed: 5 }, 0.05);
  const b = stepAvatarMotion({ state: "walk", phase: 0 }, { state: "walk", speed: 5 }, 0.05);
  assert.deepEqual(a, b);
  assert.ok(a.phase > 0);
  assert.deepEqual(stepAvatarMotion({ state: "walk", phase: 1 }, {}, 0), { state: "walk", speed: 0, phase: 1 });
  const clamped = stepAvatarMotion({ state: "walk", phase: 0 }, { state: "walk", speed: 999 }, 99);
  assert.equal(clamped.speed, 20);
  const wrapped = stepAvatarMotion({ state: "walk", phase: Math.PI * 2 - 0.01 }, { speed: 20 }, 0.1);
  assert.ok(wrapped.phase >= 0 && wrapped.phase < Math.PI * 2);
  assert.equal(stepAvatarMotion(null, { state: "bogus" }, 0.1).state, "idle");
});

test("avatar visibility follows the camera mode", () => {
  assert.equal(getAvatarVisibility("first-person").visible, false);
  assert.equal(getAvatarVisibility("first-person").castShadow, false);
  for (const mode of ["third-person", "overhead"]) {
    assert.equal(getAvatarVisibility(mode).visible, true);
    assert.equal(getAvatarVisibility(mode).castShadow, true);
  }
  const pose = evaluateAvatarPose(DEFAULT_AVATAR_SPEC, { state: "walk", speed: 2, phase: 0.5 });
  assert.ok(describeAvatarPose(pose).includes("walk"));
});

test("joint transforms are pure and preserve parent ordering", () => {
  const transforms = computeAvatarJointTransforms(DEFAULT_AVATAR_SPEC.joints, {}, [1, 2, 3]);
  assert.deepEqual(transforms.root.position, [1, 2, 3]);
  assert.deepEqual(transforms.hips.position, [1, 2.94, 3]);
  const rotated = computeAvatarJointTransforms(
    DEFAULT_AVATAR_SPEC.joints,
    { "leg-left": { x: Math.PI / 2, y: 0, z: 0 } }
  );
  assert.ok(Math.abs(rotated["foot-left"].position[1] - 0.88) < 1e-9, "90-degree hip swing lifts the foot to hip height");
  const reordered = computeAvatarJointTransforms(
    [{ id: "child", parent: "missing", offset: [0, 0, 0] }],
    {}
  );
  assert.deepEqual(reordered, {});
});
