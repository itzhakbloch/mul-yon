// Detailed articulated 1984 Brooklyn player body for first-person look-down,
// third-person/overhead view, and Empire Barber planar mirror reflections.
// <= 2,800 triangles, lightweight optional 256px procedural canvas textures
// (pure no-op in Node tests so VRAM stays minimal and zero external assets).
// Zero external URLs, zero innerHTML, zero Hebrew, zero per-frame allocations.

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

function makeCanvasTexture(THREE, size, drawFn, track) {
  if (typeof document === "undefined" || !THREE?.CanvasTexture) return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return track(tex);
}

function buildFabricTextures(THREE, track) {
  const jacketTex = makeCanvasTexture(THREE, 128, (ctx, s) => {
    ctx.fillStyle = "#365756";
    ctx.fillRect(0, 0, s, s);
    // Subtle nylon bomber twill sheen + horizontal quilt stitching lines
    for (let y = 0; y < s; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.045)";
      ctx.fillRect(0, y, s, 1);
    }
    ctx.fillStyle = "rgba(18,30,30,0.22)";
    for (let y = 24; y < s; y += 32) {
      ctx.fillRect(0, y, s, 2);
    }
  }, track);

  const denimTex = makeCanvasTexture(THREE, 128, (ctx, s) => {
    ctx.fillStyle = "#2d3c50";
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? "rgba(165,190,220,0.06)" : "rgba(12,18,28,0.08)";
      ctx.fillRect(0, y, s, 1);
    }
    for (let x = 0; x < s; x += 6) {
      ctx.fillStyle = "rgba(255,255,255,0.03)";
      ctx.fillRect(x, 0, 1, s);
    }
    // Subtle classic amber double outseam stitching
    ctx.fillStyle = "rgba(198,144,72,0.28)";
    ctx.fillRect(4, 0, 2, s);
    ctx.fillRect(s - 6, 0, 2, s);
  }, track);

  return { jacketTex, denimTex };
}

/**
 * Create the detailed articulated 1984 Brooklyn player body rig (<= 2,800 triangles).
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

  const { jacketTex, denimTex } = buildFabricTextures(THREE, track);

  const jacketMat = track(new THREE.MeshStandardMaterial({
    color: jacketTex ? 0xffffff : 0x365756,
    map: jacketTex || null,
    roughness: 0.78,
    metalness: 0.04
  }));
  const trimMat = track(new THREE.MeshStandardMaterial({ color: 0x223334, roughness: 0.88, metalness: 0.02 }));
  const shirtMat = track(new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.90, metalness: 0.0 }));
  const zipperMat = track(new THREE.MeshStandardMaterial({ color: 0xbfc4c6, roughness: 0.34, metalness: 0.72 }));
  const beltMat = track(new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.72, metalness: 0.08 }));
  const brassMat = track(new THREE.MeshStandardMaterial({ color: 0xc9a354, roughness: 0.32, metalness: 0.80 }));
  const jeansMat = track(new THREE.MeshStandardMaterial({
    color: denimTex ? 0xffffff : 0x2d3c50,
    map: denimTex || null,
    roughness: 0.90,
    metalness: 0.0
  }));
  const cuffMat = track(new THREE.MeshStandardMaterial({ color: 0x455a74, roughness: 0.92, metalness: 0.0 }));
  const skinMat = track(new THREE.MeshStandardMaterial({ color: 0xcfa27e, roughness: 0.68, metalness: 0.0 }));
  const lipMat = track(new THREE.MeshStandardMaterial({ color: 0xa46b5c, roughness: 0.74, metalness: 0.0 }));
  const eyeWhiteMat = track(new THREE.MeshStandardMaterial({ color: 0xf2eee8, roughness: 0.25, metalness: 0.0 }));
  const irisMat = track(new THREE.MeshStandardMaterial({ color: 0x3c2c20, roughness: 0.18, metalness: 0.0 }));
  const hairMat = track(new THREE.MeshStandardMaterial({ color: 0x2e2119, roughness: 0.88, metalness: 0.0 }));
  const shoeUpperMat = track(new THREE.MeshStandardMaterial({ color: 0xe5dfd0, roughness: 0.74, metalness: 0.02 }));
  const shoeAccentMat = track(new THREE.MeshStandardMaterial({ color: 0x3a5b59, roughness: 0.76, metalness: 0.02 }));
  const shoeSoleMat = track(new THREE.MeshStandardMaterial({ color: 0x3b332b, roughness: 0.92, metalness: 0.0 }));

  const bodyRoot = new THREE.Group();
  bodyRoot.name = "player-body-torso-root";
  group.add(bodyRoot);

  // Contoured pelvis + leather belt & brass buckle (y = 0.82 .. 0.96)
  const pelvisGeo = track(new THREE.CylinderGeometry(0.148, 0.142, 0.14, 12));
  pelvisGeo.scale(1.08, 1.0, 0.68);
  const pelvis = new THREE.Mesh(pelvisGeo, jeansMat);
  pelvis.name = "player-body-pelvis";
  pelvis.position.set(0, 0.89, 0);
  pelvis.castShadow = true;
  bodyRoot.add(pelvis);

  const beltGeo = track(new THREE.CylinderGeometry(0.153, 0.151, 0.036, 12));
  beltGeo.scale(1.09, 1.0, 0.69);
  const belt = new THREE.Mesh(beltGeo, beltMat);
  belt.position.set(0, 0.935, 0);
  bodyRoot.add(belt);

  const buckleGeo = track(new THREE.BoxGeometry(0.044, 0.038, 0.016));
  const buckle = new THREE.Mesh(buckleGeo, brassMat);
  buckle.position.set(0, 0.935, -0.105);
  bodyRoot.add(buckle);

  // Rounded bomber jacket torso + ribbed waistband + chest pockets + lapel & white tee
  const torsoGeo = track(new THREE.CylinderGeometry(0.174, 0.148, 0.43, 14));
  torsoGeo.scale(1.13, 1.0, 0.64);
  const torso = new THREE.Mesh(torsoGeo, jacketMat);
  torso.name = "player-body-torso";
  torso.position.set(0, 1.165, 0);
  torso.castShadow = true;
  bodyRoot.add(torso);

  const hemGeo = track(new THREE.CylinderGeometry(0.156, 0.152, 0.056, 12));
  hemGeo.scale(1.11, 1.0, 0.66);
  const hem = new THREE.Mesh(hemGeo, trimMat);
  hem.name = "player-body-waistband";
  hem.position.set(0, 0.955, 0);
  bodyRoot.add(hem);

  const collarGeo = track(new THREE.CylinderGeometry(0.088, 0.106, 0.052, 12));
  collarGeo.scale(1.08, 1.0, 0.90);
  const collar = new THREE.Mesh(collarGeo, trimMat);
  collar.name = "player-body-collar";
  collar.position.set(0, 1.388, 0.004);
  bodyRoot.add(collar);

  // Undershirt V-neck visible above the slightly unzipped bomber jacket
  const teeGeo = track(new THREE.BoxGeometry(0.052, 0.16, 0.016));
  const tee = new THREE.Mesh(teeGeo, shirtMat);
  tee.position.set(0, 1.31, -0.104);
  bodyRoot.add(tee);

  // Metallic zipper & jacket lapels framing undershirt
  const zipGeo = track(new THREE.BoxGeometry(0.012, 0.28, 0.014));
  const zipper = new THREE.Mesh(zipGeo, zipperMat);
  zipper.name = "player-body-zipper";
  zipper.position.set(0, 1.115, -0.108);
  bodyRoot.add(zipper);

  const lapelGeo = track(new THREE.BoxGeometry(0.022, 0.18, 0.018));
  for (const s of [-1, 1]) {
    const lapel = new THREE.Mesh(lapelGeo, trimMat);
    lapel.position.set(s * 0.032, 1.30, -0.105);
    lapel.rotation.z = s * -0.14;
    bodyRoot.add(lapel);
  }

  // Shared leg/arm/hand/shoe geometries
  const thighGeo = track(new THREE.CylinderGeometry(0.075, 0.060, 0.42, 10));
  const shinGeo = track(new THREE.CylinderGeometry(0.058, 0.044, 0.37, 10));
  const jeanCuffGeo = track(new THREE.CylinderGeometry(0.047, 0.047, 0.038, 10));
  const soleGeo = track(new THREE.BoxGeometry(0.098, 0.026, 0.236));
  const toeGeo = track(new THREE.SphereGeometry(0.045, 8, 6));
  toeGeo.scale(1.06, 0.62, 1.15);
  const upperGeo = track(new THREE.BoxGeometry(0.088, 0.056, 0.165));
  const stripeGeo = track(new THREE.BoxGeometry(0.092, 0.016, 0.095));

  const shoulderGeo = track(new THREE.SphereGeometry(0.068, 9, 6));
  const upperArmGeo = track(new THREE.CylinderGeometry(0.054, 0.045, 0.27, 9));
  const foreArmGeo = track(new THREE.CylinderGeometry(0.044, 0.035, 0.225, 9));
  const sleeveCuffGeo = track(new THREE.CylinderGeometry(0.036, 0.032, 0.032, 8));
  const palmGeo = track(new THREE.BoxGeometry(0.042, 0.062, 0.054));
  const fingerClusterGeo = track(new THREE.BoxGeometry(0.032, 0.048, 0.048));
  const thumbGeo = track(new THREE.CylinderGeometry(0.009, 0.010, 0.038, 6));

  function makeLeg(side) {
    const hip = new THREE.Group();
    hip.name = side < 0 ? "player-body-leg-left" : "player-body-leg-right";
    hip.position.set(side * 0.095, 0.87, 0);

    const thigh = new THREE.Mesh(thighGeo, jeansMat);
    thigh.position.set(0, -0.21, 0);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.name = side < 0 ? "player-body-knee-left" : "player-body-knee-right";
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(shinGeo, jeansMat);
    shin.position.set(0, -0.185, 0);
    shin.castShadow = true;
    knee.add(shin);

    const cuff = new THREE.Mesh(jeanCuffGeo, cuffMat);
    cuff.position.set(0, -0.375, 0);
    knee.add(cuff);

    // Rounded retro 1984 sneaker grounded strictly at local y = 0.000
    const shoe = new THREE.Group();
    shoe.name = side < 0 ? "player-body-shoe-left" : "player-body-shoe-right";
    shoe.position.set(0, -0.45, 0);

    const sole = new THREE.Mesh(soleGeo, shoeSoleMat);
    sole.position.set(0, 0.013, -0.052);
    sole.castShadow = true;

    const upper = new THREE.Mesh(upperGeo, shoeUpperMat);
    upper.position.set(0, 0.050, -0.025);
    upper.castShadow = true;

    const toe = new THREE.Mesh(toeGeo, shoeUpperMat);
    toe.position.set(0, 0.044, -0.118);

    const stripe = new THREE.Mesh(stripeGeo, shoeAccentMat);
    stripe.position.set(0, 0.046, -0.032);

    shoe.add(sole, upper, toe, stripe);
    knee.add(shoe);
    return { hip, knee, shoe };
  }

  function makeArm(side) {
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? "player-body-arm-left" : "player-body-arm-right";
    shoulder.position.set(side * 0.222, 1.335, 0);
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
    fore.position.set(0, -0.112, 0);
    fore.castShadow = true;
    elbow.add(fore);

    const cuff = new THREE.Mesh(sleeveCuffGeo, trimMat);
    cuff.position.set(0, -0.232, 0);
    elbow.add(cuff);

    const hand = new THREE.Group();
    hand.position.set(0, -0.272, -0.006);
    const palm = new THREE.Mesh(palmGeo, skinMat);
    const fingers = new THREE.Mesh(fingerClusterGeo, skinMat);
    fingers.position.set(0, -0.048, -0.004);
    fingers.rotation.x = 0.14;
    const thumb = new THREE.Mesh(thumbGeo, skinMat);
    thumb.position.set(side * -0.018, -0.010, -0.028);
    thumb.rotation.set(0.45, 0, side * 0.35);
    hand.add(palm, fingers, thumb);
    elbow.add(hand);

    return { shoulder, elbow, hand };
  }

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  group.add(leftLeg.hip, rightLeg.hip);
  bodyRoot.add(leftArm.shoulder, rightArm.shoulder);

  // Separate detailed headGroup: strictly hidden in first-person unless mirrorMode is true.
  const headGroup = new THREE.Group();
  headGroup.name = "player-body-head-group";

  const neckGeo = track(new THREE.CylinderGeometry(0.052, 0.058, 0.11, 10));
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.name = "player-body-neck";
  neck.position.set(0, 1.445, 0);

  const headGeo = track(new THREE.SphereGeometry(0.116, 14, 10));
  headGeo.scale(0.87, 1.07, 0.96);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.name = "player-body-head";
  head.position.set(0, 1.59, -0.006);
  head.castShadow = true;

  // Sculpted jaw/chin taper, ears, nose bridge, subtle lips, eyes & brows (face looks -Z)
  const jawGeo = track(new THREE.SphereGeometry(0.072, 10, 6));
  jawGeo.scale(0.92, 0.85, 0.92);
  const jaw = new THREE.Mesh(jawGeo, skinMat);
  jaw.position.set(0, 1.515, -0.026);

  const noseGeo = track(new THREE.BoxGeometry(0.022, 0.044, 0.028));
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.position.set(0, 1.578, -0.114);
  nose.rotation.x = 0.22;

  const lipGeo = track(new THREE.BoxGeometry(0.040, 0.011, 0.012));
  const lips = new THREE.Mesh(lipGeo, lipMat);
  lips.position.set(0, 1.536, -0.104);

  const earGeo = track(new THREE.SphereGeometry(0.022, 7, 5));
  earGeo.scale(0.55, 1.15, 0.78);
  const eyeGeo = track(new THREE.SphereGeometry(0.012, 7, 5));
  const irisGeo = track(new THREE.SphereGeometry(0.007, 6, 4));
  const browGeo = track(new THREE.BoxGeometry(0.032, 0.008, 0.010));

  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(s * 0.098, 1.585, 0.0);
    const eye = new THREE.Mesh(eyeGeo, eyeWhiteMat);
    eye.position.set(s * 0.036, 1.600, -0.103);
    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.position.set(s * 0.036, 1.600, -0.111);
    const brow = new THREE.Mesh(browGeo, hairMat);
    brow.position.set(s * 0.036, 1.622, -0.104);
    brow.rotation.z = s * -0.06;
    headGroup.add(ear, eye, iris, brow);
  }

  // Layered 1984 short textured hair cap + sideburns + fringe
  const hairGeo = track(new THREE.SphereGeometry(0.121, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.56));
  hairGeo.scale(0.90, 1.05, 0.99);
  const hair = new THREE.Mesh(hairGeo, hairMat);
  hair.name = "player-body-hair";
  hair.position.set(0, 1.610, 0.008);
  hair.rotation.x = 0.16;

  const fringeGeo = track(new THREE.BoxGeometry(0.155, 0.032, 0.044));
  const fringe = new THREE.Mesh(fringeGeo, hairMat);
  fringe.position.set(0.008, 1.672, -0.082);
  fringe.rotation.set(0.28, 0, -0.08);

  const sideburnGeo = track(new THREE.BoxGeometry(0.016, 0.056, 0.026));
  for (const s of [-1, 1]) {
    const sb = new THREE.Mesh(sideburnGeo, hairMat);
    sb.position.set(s * 0.094, 1.605, -0.024);
    headGroup.add(sb);
  }

  headGroup.add(neck, head, jaw, nose, lips, hair, fringe);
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

  const lastUpdateArgs = {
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
