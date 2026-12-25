// Lightweight articulated 1984 Brooklyn player body for first-person look-down,
// third-person/overhead view, and future planar mirror reflections (mirrorMode).
// Zero external URLs, zero assets, zero innerHTML, zero Hebrew.
// Zero per-frame allocations inside update().

export const PLAYER_BODY_EYE_HEIGHT = 1.65;
export const PLAYER_BODY_FIRST_PERSON_BACK_OFFSET = 0.15;

const WALK_FREQ_WALK = 6.4;
const WALK_FREQ_SPRINT = 9.5;
const MAX_LEG_SWING = 0.44;
const MAX_ARM_SWING = 0.30;

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : (value > 1 ? 1 : value);
}

/**
 * Pure deterministic pose solver for the player body.
 * Writes directly into `out` when provided (zero per-frame allocations).
 */
export function computePlayerBodyPose({
  x = 0,
  groundY = 0,
  z = 0,
  yaw = 0,
  walkSpeed = 0,
  simTime = 0,
  cameraMode = "third-person",
  driving = false,
  cutscene = false,
  mirrorMode = false,
  reducedMotion = false,
  out = null
} = {}) {
  const target = out || {
    visible: false,
    showHead: false,
    x: 0,
    y: 0,
    z: 0,
    rotationY: 0,
    leftLegX: 0,
    rightLegX: 0,
    leftKneeX: 0,
    rightKneeX: 0,
    leftArmX: 0,
    rightArmX: 0,
    leftElbowX: 0,
    rightElbowX: 0,
    torsoBobY: 0,
    strideAmount: 0
  };

  const visible = !driving && !cutscene;
  const isFirstPerson = cameraMode === "first-person";
  const showHead = Boolean(mirrorMode) || !isFirstPerson;
  const backOffset = (!mirrorMode && isFirstPerson) ? PLAYER_BODY_FIRST_PERSON_BACK_OFFSET : 0;

  const px = Number.isFinite(x) ? x : 0;
  const py = Number.isFinite(groundY) ? groundY : 0;
  const pz = Number.isFinite(z) ? z : 0;
  const pyaw = Number.isFinite(yaw) ? yaw : 0;

  target.visible = visible;
  target.showHead = showHead;
  // Forward direction is (sin(yaw), -cos(yaw)), matching physics-world & runtime.
  target.x = px - Math.sin(pyaw) * backOffset;
  target.y = py;
  target.z = pz + Math.cos(pyaw) * backOffset;
  target.rotationY = -pyaw;

  const speed = Number.isFinite(walkSpeed) ? Math.max(0, walkSpeed) : 0;
  const strideAmount = reducedMotion ? 0 : clamp01(speed / 4.0);
  const freq = speed > 5.0 ? WALK_FREQ_SPRINT : WALK_FREQ_WALK;
  const t = Number.isFinite(simTime) ? simTime : 0;
  const phase = t * freq;
  const s = Math.sin(phase);
  const swing = s * MAX_LEG_SWING * strideAmount;
  const armSwing = s * MAX_ARM_SWING * strideAmount;

  target.strideAmount = strideAmount;
  target.leftLegX = swing === 0 ? 0 : swing;
  target.rightLegX = swing === 0 ? 0 : -swing;
  // Subtle knee bend on the backward/trailing phase only.
  target.leftKneeX = Math.max(0, -s) * 0.28 * strideAmount;
  target.rightKneeX = Math.max(0, s) * 0.28 * strideAmount;
  target.leftArmX = armSwing === 0 ? 0 : -armSwing;
  target.rightArmX = armSwing === 0 ? 0 : armSwing;
  target.leftElbowX = 0.08 + Math.max(0, armSwing) * 0.35;
  target.rightElbowX = 0.08 + Math.max(0, -armSwing) * 0.35;
  target.torsoBobY = reducedMotion ? 0 : Math.abs(s) * 0.014 * strideAmount;

  return target;
}

function countObjectTriangles(root) {
  let tris = 0;
  root.traverse(node => {
    if (!node?.isMesh || !node.geometry) return;
    const geo = node.geometry;
    if (geo.index) {
      tris += Math.floor(geo.index.count / 3);
    } else if (geo.attributes?.position) {
      tris += Math.floor(geo.attributes.position.count / 3);
    }
  });
  return tris;
}

/**
 * Create the articulated 1984 Brooklyn player body rig (< 1,000 triangles).
 * - Local -Z is forward (rotation.y = -yaw aligns with player camera heading).
 * - Sneaker soles sit strictly at local y = 0.000.
 * - Head and neck live inside `headGroup`, hidden in first-person unless
 *   `setMirrorMode(true)` is enabled for planar reflections.
 */
export function createBrooklynPlayerBody(THREE, { disposables = null } = {}) {
  const owned = [];
  function track(resource) {
    if (!resource) return resource;
    owned.push(resource);
    if (Array.isArray(disposables)) disposables.push(resource);
    return resource;
  }

  const group = new THREE.Group();
  group.name = "player-body";

  // 1984 Brooklyn casual palette: muted teal bomber jacket, dark denim jeans,
  // off-white retro sneakers, warm skin, short espresso hair.
  const jacketMat = track(new THREE.MeshStandardMaterial({ color: 0x3b5c5b, roughness: 0.84, metalness: 0.02 }));
  const trimMat = track(new THREE.MeshStandardMaterial({ color: 0x263839, roughness: 0.88, metalness: 0.02 }));
  const jeansMat = track(new THREE.MeshStandardMaterial({ color: 0x2f3b4c, roughness: 0.90, metalness: 0.0 }));
  const skinMat = track(new THREE.MeshStandardMaterial({ color: 0xc99c7a, roughness: 0.72, metalness: 0.0 }));
  const hairMat = track(new THREE.MeshStandardMaterial({ color: 0x2e231c, roughness: 0.90, metalness: 0.0 }));
  const shoeUpperMat = track(new THREE.MeshStandardMaterial({ color: 0xdfd8c8, roughness: 0.76, metalness: 0.02 }));
  const shoeSoleMat = track(new THREE.MeshStandardMaterial({ color: 0x3a322a, roughness: 0.92, metalness: 0.0 }));

  const bodyRoot = new THREE.Group();
  bodyRoot.name = "player-body-torso-root";
  group.add(bodyRoot);

  // Pelvis / hips (y = 0.82 .. 0.96)
  const pelvisGeo = track(new THREE.CylinderGeometry(0.145, 0.142, 0.14, 10));
  pelvisGeo.scale(1.06, 1.0, 0.68);
  const pelvis = new THREE.Mesh(pelvisGeo, jeansMat);
  pelvis.name = "player-body-pelvis";
  pelvis.position.set(0, 0.89, 0);
  pelvis.castShadow = true;
  bodyRoot.add(pelvis);

  // Jacket torso (y = 0.94 .. 1.38; kept well below eye height 1.65)
  const torsoGeo = track(new THREE.CylinderGeometry(0.168, 0.148, 0.44, 10));
  torsoGeo.scale(1.12, 1.0, 0.62);
  const torso = new THREE.Mesh(torsoGeo, jacketMat);
  torso.name = "player-body-torso";
  torso.position.set(0, 1.16, 0);
  torso.castShadow = true;
  bodyRoot.add(torso);

  // Waistband / bomber hem + low collar rim
  const hemGeo = track(new THREE.CylinderGeometry(0.156, 0.150, 0.055, 10));
  hemGeo.scale(1.10, 1.0, 0.65);
  const hem = new THREE.Mesh(hemGeo, trimMat);
  hem.name = "player-body-waistband";
  hem.position.set(0, 0.945, 0);
  bodyRoot.add(hem);

  const collarGeo = track(new THREE.CylinderGeometry(0.088, 0.105, 0.045, 10));
  collarGeo.scale(1.05, 1.0, 0.88);
  const collar = new THREE.Mesh(collarGeo, trimMat);
  collar.name = "player-body-collar";
  collar.position.set(0, 1.385, 0);
  bodyRoot.add(collar);

  // Subtle jacket zipper strip on the front (-Z) so looking down shows clear clothing detail.
  const zipGeo = track(new THREE.BoxGeometry(0.018, 0.42, 0.012));
  const zipper = new THREE.Mesh(zipGeo, trimMat);
  zipper.name = "player-body-zipper";
  zipper.position.set(0, 1.155, -0.104);
  bodyRoot.add(zipper);

  // Shared leg/arm/shoe geometries
  const thighGeo = track(new THREE.CylinderGeometry(0.072, 0.058, 0.42, 8));
  const shinGeo = track(new THREE.CylinderGeometry(0.056, 0.044, 0.39, 8));
  const soleGeo = track(new THREE.BoxGeometry(0.095, 0.026, 0.24));
  const upperGeo = track(new THREE.BoxGeometry(0.088, 0.058, 0.20));
  const shoulderGeo = track(new THREE.SphereGeometry(0.062, 7, 5));
  const upperArmGeo = track(new THREE.CylinderGeometry(0.050, 0.044, 0.27, 7));
  const foreArmGeo = track(new THREE.CylinderGeometry(0.042, 0.035, 0.24, 7));
  const handGeo = track(new THREE.BoxGeometry(0.048, 0.082, 0.062));

  function makeLeg(side) {
    const hip = new THREE.Group();
    hip.name = side < 0 ? "player-body-leg-left" : "player-body-leg-right";
    hip.position.set(side * 0.094, 0.87, 0);

    const thigh = new THREE.Mesh(thighGeo, jeansMat);
    thigh.position.set(0, -0.21, 0);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.name = side < 0 ? "player-body-knee-left" : "player-body-knee-right";
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(shinGeo, jeansMat);
    shin.position.set(0, -0.195, 0);
    shin.castShadow = true;
    knee.add(shin);

    // Sneaker grounded strictly at local y = 0.000 (hip.y 0.87 - knee 0.42 - ankle 0.45 = 0.000).
    const shoe = new THREE.Group();
    shoe.name = side < 0 ? "player-body-shoe-left" : "player-body-shoe-right";
    shoe.position.set(0, -0.45, 0);

    const sole = new THREE.Mesh(soleGeo, shoeSoleMat);
    sole.position.set(0, 0.013, -0.052);
    sole.castShadow = true;

    const upper = new THREE.Mesh(upperGeo, shoeUpperMat);
    upper.position.set(0, 0.052, -0.038);
    upper.castShadow = true;

    shoe.add(sole, upper);
    knee.add(shoe);
    return { hip, knee, shoe };
  }

  function makeArm(side) {
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? "player-body-arm-left" : "player-body-arm-right";
    shoulder.position.set(side * 0.215, 1.335, 0);
    shoulder.rotation.z = side * 0.06;

    const cap = new THREE.Mesh(shoulderGeo, jacketMat);
    shoulder.add(cap);

    const upper = new THREE.Mesh(upperArmGeo, jacketMat);
    upper.position.set(0, -0.135, 0);
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.name = side < 0 ? "player-body-elbow-left" : "player-body-elbow-right";
    elbow.position.set(0, -0.27, 0);
    shoulder.add(elbow);

    const fore = new THREE.Mesh(foreArmGeo, jacketMat);
    fore.position.set(0, -0.12, 0);
    fore.castShadow = true;
    elbow.add(fore);

    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.set(0, -0.275, -0.008);
    elbow.add(hand);

    return { shoulder, elbow, hand };
  }

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  group.add(leftLeg.hip, rightLeg.hip);
  bodyRoot.add(leftArm.shoulder, rightArm.shoulder);

  // Separate head & neck group: strictly hidden in first-person unless mirrorMode is true.
  const headGroup = new THREE.Group();
  headGroup.name = "player-body-head-group";

  const neckGeo = track(new THREE.CylinderGeometry(0.052, 0.058, 0.11, 8));
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.name = "player-body-neck";
  neck.position.set(0, 1.445, 0);

  const headGeo = track(new THREE.SphereGeometry(0.115, 10, 8));
  headGeo.scale(0.88, 1.08, 0.96);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.name = "player-body-head";
  head.position.set(0, 1.59, -0.006);
  head.castShadow = true;

  const hairGeo = track(new THREE.SphereGeometry(0.119, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56));
  hairGeo.scale(0.90, 1.04, 0.98);
  const hair = new THREE.Mesh(hairGeo, hairMat);
  hair.name = "player-body-hair";
  hair.position.set(0, 1.608, 0.008);
  hair.rotation.x = 0.16;

  headGroup.add(neck, head, hair);
  bodyRoot.add(headGroup);

  const triangleCount = countObjectTriangles(group);
  const poseScratch = computePlayerBodyPose({ out: null });
  let mirrorMode = false;
  let lastDisposed = false;

  function applyPose(pose) {
    group.visible = pose.visible;
    group.position.set(pose.x, pose.y, pose.z);
    group.rotation.y = pose.rotationY;
    bodyRoot.position.y = pose.torsoBobY;
    headGroup.visible = pose.showHead;

    leftLeg.hip.rotation.x = pose.leftLegX;
    rightLeg.hip.rotation.x = pose.rightLegX;
    leftLeg.knee.rotation.x = pose.leftKneeX;
    rightLeg.knee.rotation.x = pose.rightKneeX;
    leftArm.shoulder.rotation.x = pose.leftArmX;
    rightArm.shoulder.rotation.x = pose.rightArmX;
    leftArm.elbow.rotation.x = pose.leftElbowX;
    rightArm.elbow.rotation.x = pose.rightElbowX;
  }

  let lastUpdateArgs = {
    x: 0,
    groundY: 0,
    z: 0,
    yaw: 0,
    walkSpeed: 0,
    simTime: 0,
    cameraMode: "third-person",
    driving: false,
    cutscene: false,
    reducedMotion: false
  };

  function update(params = {}) {
    if (lastDisposed) return poseScratch;
    lastUpdateArgs.x = params.x ?? lastUpdateArgs.x;
    lastUpdateArgs.groundY = params.groundY ?? lastUpdateArgs.groundY;
    lastUpdateArgs.z = params.z ?? lastUpdateArgs.z;
    lastUpdateArgs.yaw = params.yaw ?? lastUpdateArgs.yaw;
    lastUpdateArgs.walkSpeed = params.walkSpeed ?? 0;
    lastUpdateArgs.simTime = params.simTime ?? 0;
    lastUpdateArgs.cameraMode = params.cameraMode ?? "third-person";
    lastUpdateArgs.driving = Boolean(params.driving);
    lastUpdateArgs.cutscene = Boolean(params.cutscene);
    lastUpdateArgs.reducedMotion = Boolean(params.reducedMotion);
    lastUpdateArgs.mirrorMode = mirrorMode;
    lastUpdateArgs.out = poseScratch;
    computePlayerBodyPose(lastUpdateArgs);
    applyPose(poseScratch);
    return poseScratch;
  }

  function setMirrorMode(enabled) {
    mirrorMode = Boolean(enabled);
    lastUpdateArgs.mirrorMode = mirrorMode;
    lastUpdateArgs.out = poseScratch;
    computePlayerBodyPose(lastUpdateArgs);
    applyPose(poseScratch);
    return mirrorMode;
  }

  function dispose() {
    if (lastDisposed) return;
    lastDisposed = true;
    if (group.parent && typeof group.parent.remove === "function") {
      group.parent.remove(group);
    }
    for (const res of owned) {
      if (res && typeof res.dispose === "function") res.dispose();
    }
    owned.length = 0;
  }

  return {
    group,
    headGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    update,
    setMirrorMode,
    isMirrorMode: () => mirrorMode,
    getHeadVisible: () => headGroup.visible,
    getTriangleCount: () => triangleCount,
    getSnapshot: () => ({
      visible: group.visible,
      headVisible: headGroup.visible,
      mirrorMode,
      triangles: triangleCount,
      x: Math.round(group.position.x * 1000) / 1000,
      y: Math.round(group.position.y * 1000) / 1000,
      z: Math.round(group.position.z * 1000) / 1000
    }),
    dispose
  };
}
