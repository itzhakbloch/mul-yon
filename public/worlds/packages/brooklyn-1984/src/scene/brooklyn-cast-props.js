// Articulated Brooklyn cast props & hero vignettes:
// - Cross-legged seated bench reader with wide open double-page broadsheet,
//   hinged animated page-turn leaf, and coffee cup grounded flat on the slat.
// - Modest 1984 family trio: woman pushing a classic stroller with a baby
//   peeking out under a blanket, and a little girl holding the side rail.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { bakeGeometryColor, mergeStaticGeometries, sharedGeometry } from "./brooklyn-common.js";
import { createHandGeometry, createPersonHeadMaterial, createShoeGeometry, getShoeMaterial } from "./brooklyn-cast-looks.js";

export const READER_PAGE_TURN_CYCLE = 6.0;
export const READER_GREETING_RADIUS = 3.8;
export const READER_WAVE_SECONDS = 3.0;
export const READER_WAVE_COOLDOWN_SECONDS = 2.0;
const PAGE_TURN_DURATION = 0.9;

/**
 * Reader greeting state machine. A wave lasts exactly READER_WAVE_SECONDS,
 * then the arm lowers and the newspaper resumes. He only re-arms after the
 * player has left the greeting radius, so he never spasmodically re-waves.
 */
export function createReaderWaveState() {
  return { phase: "reading", timer: 0, waveAmount: 0, armed: true };
}

export function stepReaderWaveState(state, near, reducedMotion, dt) {
  const delta = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0.016;
  if (reducedMotion) {
    state.phase = "reading";
    state.timer = 0;
    state.armed = true;
    state.waveAmount = near ? 1 : 0;
    return state;
  }
  if (!near) state.armed = true;
  if (state.phase === "reading") {
    if (near && state.armed) {
      state.phase = "waving";
      state.timer = READER_WAVE_SECONDS;
      state.armed = false;
    }
  } else if (state.phase === "waving") {
    state.timer = Math.max(0, state.timer - delta);
    if (state.timer === 0) {
      state.phase = "cooldown";
      state.timer = READER_WAVE_COOLDOWN_SECONDS;
    }
  } else if (state.phase === "cooldown") {
    state.timer = Math.max(0, state.timer - delta);
    // A full cooldown plus a distance gate: lingering nearby never re-triggers.
    if (state.timer === 0 && !near) state.phase = "reading";
  }
  const target = state.phase === "waving" ? 1 : 0;
  const rate = target > state.waveAmount ? 6.5 : 3.4;
  state.waveAmount += (target - state.waveAmount) * Math.min(1, delta * rate);
  if (state.phase === "waving" && state.waveAmount > 0.995) state.waveAmount = 1;
  if (state.phase !== "waving" && state.waveAmount < 0.005) state.waveAmount = 0;
  return state;
}

/**
 * Smooth hinged page-turn angle in radians [0 .. PI] over a ~6s cycle.
 * Returns 0 when reducedMotion is enabled so the sheet rests flat.
 */
export function getReaderPageTurnAngle(simTime, reducedMotion = false) {
  if (reducedMotion) return 0;
  const raw = Number.isFinite(simTime) ? simTime : 0;
  const cycleT = ((raw % READER_PAGE_TURN_CYCLE) + READER_PAGE_TURN_CYCLE) % READER_PAGE_TURN_CYCLE;
  const start = READER_PAGE_TURN_CYCLE - PAGE_TURN_DURATION - 0.6;
  if (cycleT < start || cycleT > start + PAGE_TURN_DURATION) return 0;
  const u = (cycleT - start) / PAGE_TURN_DURATION;
  const eased = u * u * (3 - 2 * u);
  return eased * Math.PI;
}

function createNewsprintTexture(THREE, disposables) {
  if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#ece3cf";
  ctx.fillRect(0, 0, 256, 320);

  // Subtle paper border and masthead rule.
  ctx.fillStyle = "#2b251e";
  ctx.fillRect(14, 18, 228, 12);
  ctx.fillRect(14, 35, 228, 3);
  ctx.fillStyle = "#ece3cf";
  ctx.font = "bold 9px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText("BOROUGH EVENING", 128, 27);

  // Bold headline block.
  ctx.fillStyle = "#241f19";
  ctx.fillRect(18, 48, 220, 14);
  ctx.fillRect(18, 67, 160, 10);

  // Photo box placeholder.
  ctx.fillStyle = "#7a7266";
  ctx.fillRect(18, 86, 104, 72);
  ctx.fillStyle = "#9a9184";
  ctx.fillRect(26, 94, 88, 42);

  // Newsprint text columns.
  ctx.fillStyle = "#4d463c";
  for (let col = 0; col < 3; col += 1) {
    const x = 18 + col * 76;
    const startY = col < 2 ? 168 : 88;
    for (let y = startY; y < 296; y += 8) {
      const w = (y % 24 === 0) ? 54 : 66;
      ctx.fillRect(x, y, w, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (disposables) disposables.push(tex);
  return tex;
}

function makeHeadMaterial(THREE, skinColor, shared, seed = 0) {
  const variants = Array.isArray(shared.faceTextures) && shared.faceTextures.length > 0
    ? shared.faceTextures
    : (shared.faceTexture ? [shared.faceTexture] : []);
  const face = variants.length > 0 ? variants[Math.abs(seed) % variants.length] : null;
  return createPersonHeadMaterial(THREE, skinColor, face);
}

function addFingeredHand(THREE, geometry, side, skinMat, y) {
  const hand = new THREE.Mesh(
    geometry(side < 0 ? "person-hand-left" : "person-hand-right", () => createHandGeometry(THREE, side)),
    skinMat
  );
  hand.name = "person-hand";
  hand.position.y = y;
  return hand;
}

/**
 * Cross-legged seated bench reader holding a wide open double-page broadsheet
 * with an animated page-turn leaf, and a coffee cup resting flat on the bench
 * slat beside him. Local y = 0 sits directly on the bench seat top (0.645m).
 */
export function createSeatedReader(THREE, shared = {}, disposables = null) {
  const group = new THREE.Group();
  group.name = "seated-bench-reader";
  const geometry = (key, factory) => sharedGeometry(shared, key, factory);

  const skinColor = 0xc99670;
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.76, emissive: skinColor, emissiveIntensity: 0.05 });
  const headMat = makeHeadMaterial(THREE, skinColor, shared, 1);
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x4b5c68, roughness: 0.88, envMapIntensity: 0.25 });
  const staticBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.88, metalness: 0.02 });
  const paperTex = createNewsprintTexture(THREE, disposables);
  const paperMat = new THREE.MeshStandardMaterial({
    color: 0xf2ebdb,
    map: paperTex,
    roughness: 0.92,
    side: THREE.DoubleSide
  });

  // Merged static lower body (pelvis, cross-legged trousers, shoes) + grounded coffee cup.
  const rightLegMat = new THREE.Matrix4().makeTranslation(0.09, 0.135, -0.04);
  const localChild = (parentMat, p, r) => parentMat.clone().multiply(
    new THREE.Matrix4().compose(
      new THREE.Vector3(...p),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r || [0, 0, 0]))),
      new THREE.Vector3(1, 1, 1)
    )
  );
  const thighGeo = geometry("reader-thigh", () => new THREE.CylinderGeometry(0.068, 0.058, 0.38, 8));
  const lowerGeo = mergeStaticGeometries(THREE, [
    { geometry: geometry("reader-pelvis", () => new THREE.BoxGeometry(0.32, 0.14, 0.26)), position: [0, 0.07, 0], color: 0x2e3540 },
    { geometry: thighGeo, position: [-0.085, 0.075, -0.19], rotation: [Math.PI / 2, 0, 0], color: 0x2e3540 },
    { geometry: geometry("reader-shin", () => new THREE.CylinderGeometry(0.054, 0.045, 0.46, 8)), position: [-0.085, -0.175, -0.36], color: 0x2e3540 },
    { geometry: geometry("reader-shoe-3", () => createShoeGeometry(THREE, 3)), position: [-0.085, -0.465, -0.415], color: 0x241f1b },
    { geometry: thighGeo, matrix: localChild(rightLegMat, [-0.075, 0.015, -0.175], [Math.PI / 2 - 0.12, 0, 0.42]), color: 0x2e3540 },
    { geometry: geometry("reader-shin-crossed", () => new THREE.CylinderGeometry(0.054, 0.045, 0.42, 8)), matrix: localChild(rightLegMat, [-0.145, -0.145, -0.41], [0.32, 0, -0.38]), color: 0x2e3540 },
    { geometry: geometry("reader-shoe-crossed", () => createShoeGeometry(THREE, 1)), matrix: localChild(rightLegMat, [-0.22, -0.38, -0.5], [0.28, -0.25, -0.22]), color: 0x241f1b },
    { geometry: geometry("reader-cup", () => new THREE.CylinderGeometry(0.036, 0.029, 0.092, 12)), position: [0.35, 0.046, 0.01], color: 0xf4f0e6 },
    { geometry: geometry("reader-cup-sleeve", () => new THREE.CylinderGeometry(0.0345, 0.032, 0.042, 12)), position: [0.35, 0.046, 0.01], color: 0x8f5d3a },
    { geometry: geometry("reader-cup-lid", () => new THREE.CylinderGeometry(0.039, 0.037, 0.014, 12)), position: [0.35, 0.096, 0.01], color: 0x2a2420 }
  ], { bakeColor: true, includeUv: false });
  group.add(new THREE.Mesh(lowerGeo, staticBodyMat));
  const crossedMarker = new THREE.Object3D();
  crossedMarker.name = "reader-crossed-leg";
  group.add(crossedMarker);
  const cupMarker = new THREE.Object3D();
  cupMarker.name = "reader-coffee-cup";
  cupMarker.position.set(0.35, 0, 0.01);
  group.add(cupMarker);

  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.12, 0);

  // Static torso, collar, neck, and static left arm segments merged into 1 mesh.
  const leftShoulderMat = new THREE.Matrix4().compose(
    new THREE.Vector3(-0.195, 0.39, -0.01),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0.6, 0.12, -0.07)),
    new THREE.Vector3(1, 1, 1)
  );
  const leftElbowMat = localChild(leftShoulderMat, [0, -0.25, 0], [0.78, -0.22, 0]);
  const shoulderPadGeo = geometry("reader-shoulder-pad", () => new THREE.SphereGeometry(0.062, 8, 6));
  const upperArmGeo = geometry("reader-upper-arm", () => new THREE.CylinderGeometry(0.05, 0.044, 0.25, 8));
  const forearmGeo = geometry("reader-forearm", () => new THREE.CylinderGeometry(0.042, 0.036, 0.24, 8));
  const torsoGeo = mergeStaticGeometries(THREE, [
    { geometry: geometry("reader-torso", () => new THREE.CylinderGeometry(0.165, 0.195, 0.44, 12)), position: [0, 0.22, 0], color: 0x4b5c68 },
    { geometry: geometry("reader-collar", () => new THREE.TorusGeometry(0.088, 0.018, 6, 10)), position: [0, 0.44, 0], rotation: [Math.PI / 2, 0, 0], color: 0x4b5c68 },
    { geometry: geometry("reader-neck", () => new THREE.CylinderGeometry(0.052, 0.058, 0.09, 8)), position: [0, 0.48, 0], color: skinColor },
    { geometry: shoulderPadGeo, matrix: leftShoulderMat, color: 0x4b5c68 },
    { geometry: upperArmGeo, matrix: localChild(leftShoulderMat, [0, -0.125, 0]), color: 0x4b5c68 },
    { geometry: forearmGeo, matrix: localChild(leftElbowMat, [0, -0.12, 0]), color: 0x4b5c68 }
  ], { bakeColor: true, includeUv: false });
  const torsoMesh = new THREE.Mesh(torsoGeo, staticBodyMat);
  torsoMesh.castShadow = true;

  // Keep left hand mesh under its exact pivot chain for world-position verification.
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.195, 0.39, -0.01);
  leftArmPivot.rotation.set(0.6, 0.12, -0.07);
  const leftElbowPivot = new THREE.Group();
  leftElbowPivot.position.y = -0.25;
  leftElbowPivot.rotation.set(0.78, -0.22, 0);
  leftElbowPivot.add(addFingeredHand(THREE, geometry, -1, skinMat, -0.24));
  leftArmPivot.add(leftElbowPivot);

  const head = new THREE.Mesh(geometry("reader-head", () => new THREE.SphereGeometry(0.128, 14, 12)), headMat);
  head.name = "reader-head";
  head.position.set(0, 0.61, -0.01);
  head.rotation.x = -0.2;
  head.castShadow = false;
  const readerHeadAcc = mergeStaticGeometries(THREE, [
    { geometry: geometry("person-nose-nub", () => new THREE.SphereGeometry(0.017, 8, 6)), position: [0, -0.006, -0.119], scale: [0.76, 1.12, 0.92], color: skinColor },
    {
      geometry: geometry("reader-hair", () => {
        const geo = new THREE.SphereGeometry(0.135, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54);
        geo.scale(1.01, 1.05, 1.0);
        return geo;
      }),
      position: [0, 0.015, 0.018],
      rotation: [0.24, 0, 0],
      color: 0x3b2c22
    }
  ], { bakeColor: true, includeUv: false });
  head.add(new THREE.Mesh(readerHeadAcc, staticBodyMat));

  // Articulated right waving arm.
  const rightArmGroup = new THREE.Group();
  rightArmGroup.position.set(0.195, 0.39, -0.01);
  rightArmGroup.rotation.set(0.72, -0.12, -0.18);
  const rPad = new THREE.Mesh(shoulderPadGeo, coatMat);
  const rUpper = new THREE.Mesh(upperArmGeo, coatMat);
  rUpper.position.y = -0.125;
  const rElbow = new THREE.Group();
  rElbow.position.y = -0.25;
  rElbow.rotation.set(0.78, 0.22, 0);
  const rFore = new THREE.Mesh(forearmGeo, coatMat);
  rFore.position.y = -0.12;
  const rHand = addFingeredHand(THREE, geometry, 1, skinMat, -0.24);
  rElbow.add(rFore, rHand);
  rightArmGroup.add(rPad, rUpper, rElbow);
  const rightArmRig = { group: rightArmGroup, elbow: rElbow, hand: rHand };

  // Wide open double-page broadsheet held squarely in front by both hands.
  const paperGroup = new THREE.Group();
  paperGroup.name = "reader-newspaper";
  paperGroup.position.set(0, 0.29, -0.37);
  paperGroup.rotation.x = -0.36;
  const pageGeo = geometry("reader-paper-page", () => new THREE.PlaneGeometry(0.23, 0.3));
  const pagesGeo = mergeStaticGeometries(THREE, [
    { geometry: pageGeo, position: [-0.112, 0, 0.02], rotation: [0, 0.18, 0] },
    { geometry: pageGeo, position: [0.112, 0, 0.02], rotation: [0, -0.18, 0] }
  ], { includeUv: true });
  const spine = new THREE.Mesh(
    geometry("reader-paper-spine", () => bakeGeometryColor(THREE, new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), 0xbcb3a1)),
    staticBodyMat
  );
  spine.position.set(0, 0, 0.04);
  const turnPivot = new THREE.Group();
  turnPivot.name = "reader-newspaper-turn-leaf";
  turnPivot.position.set(0, 0, 0.042);
  const turnLeaf = new THREE.Mesh(pageGeo, paperMat);
  turnLeaf.position.set(0.114, 0, -0.004);
  turnLeaf.rotation.y = -0.15;
  turnPivot.add(turnLeaf);
  paperGroup.add(new THREE.Mesh(pagesGeo, paperMat), spine, turnPivot);

  torsoPivot.add(torsoMesh, head, leftArmPivot, rightArmGroup, paperGroup);
  group.add(torsoPivot);

  if (shared.contactShadowMaterial && shared.contactShadowGeometry) {
    const shadow = new THREE.Mesh(shared.contactShadowGeometry, shared.contactShadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, -0.46, -0.25);
    shadow.scale.set(0.82, 0.62, 1);
    group.add(shadow);
  }

  const waveState = createReaderWaveState();
  return {
    group,
    torso: torsoPivot,
    turnLeaf: turnPivot,
    rightArm: rightArmRig,
    getWaveAmount: () => waveState.waveAmount,
    getWavePhase: () => waveState.phase,
    update(simTime, reducedMotion, dt = 0.016, playerPosition = null) {
      const delta = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0.016;
      let dx = 0;
      let dz = 0;
      let near = false;
      if (Array.isArray(playerPosition)) {
        dx = playerPosition[0] - group.position.x;
        dz = playerPosition[2] - group.position.z;
        near = dx * dx + dz * dz <= READER_GREETING_RADIUS * READER_GREETING_RADIUS;
      }
      stepReaderWaveState(waveState, near, reducedMotion, delta);
      const look = waveState.waveAmount;

      // Lift the gaze from the broadsheet up toward the approaching player.
      head.rotation.x = -0.2 + look * 0.5 + (reducedMotion ? 0 : Math.sin(simTime * 1.4) * 0.01 * (1 - look));
      const cos = Math.cos(group.rotation.y);
      const sin = Math.sin(group.rotation.y);
      const localX = dx * cos - dz * sin;
      const localZ = dx * sin + dz * cos;
      const faceYaw = Math.atan2(-localX, -localZ);
      const idleYaw = reducedMotion ? 0 : Math.sin(simTime * 0.42) * 0.06;
      head.rotation.y = (1 - look) * idleYaw + look * Math.max(-0.7, Math.min(0.7, faceYaw));

      // The right arm raises OUT to the side (never across the face): the
      // shoulder swings up and outward while the forearm oscillates at
      // shoulder/ear height.
      rightArmRig.group.rotation.x = 0.72 * (1 - look) + 0.16 * look;
      rightArmRig.group.rotation.z = -0.18 * (1 - look) + 1.95 * look;
      rightArmRig.elbow.rotation.x = 0.78 * (1 - look) + 0.05 * look;
      rightArmRig.elbow.rotation.z = look * (0.35 + (reducedMotion ? 0 : Math.sin(simTime * 7.2) * 0.25));
      // The broadsheet stays anchored to the left hand: only a whisper of tilt.
      paperGroup.position.y = 0.29 - look * 0.015;
      paperGroup.rotation.x = -0.36 + look * 0.03;
      turnPivot.rotation.y = reducedMotion ? 0 : getReaderPageTurnAngle(simTime, false) * (1 - look);

      torsoPivot.rotation.x = reducedMotion ? 0 : Math.sin(simTime * 1.4) * 0.012 * (1 - look);
    }
  };
}

/**
 * Modest 1984 family trio on a clear sidewalk segment:
 * - Woman in long modest midi dress with sleeves & flat shoes pushing the handle
 * - Classic 1980s stroller/pram with curved hood, carriage, frame, 4 rolling wheels
 * - Baby peeking under a cozy blanket wearing a soft knit cap
 * - Little girl beside the stroller holding the side rail with one hand
 */
export function createFamilyStrollerTrio(THREE, shared = {}, { x = -6.02, centerZ = 13.45, groundY = 0.18, facingStreet = 1, heading = 0 } = {}) {
  const root = new THREE.Group();
  root.name = "family-stroller-trio";
  root.position.set(x, groundY, centerZ);
  // +1 when the street is on the trio's +X side (west sidewalk), -1 on the east
  // sidewalk. Baby, girl, and side rail all stay on the street-facing side.
  const streetSide = facingStreet < 0 ? -1 : 1;
  const streetLocalX = streetSide * Math.cos(heading);
  const girlSide = streetLocalX < 0 ? -1 : 1;
  root.rotation.y = heading;

  const geometry = (key, factory) => sharedGeometry(shared, key, factory);
  const womanSkinColor = 0xd6a584;
  const girlSkinColor = 0xdcb092;
  const babySkinColor = 0xe2b99d;
  const womanSkin = new THREE.MeshStandardMaterial({ color: womanSkinColor, roughness: 0.76, emissive: womanSkinColor, emissiveIntensity: 0.05 });
  const girlSkin = new THREE.MeshStandardMaterial({ color: girlSkinColor, roughness: 0.76, emissive: girlSkinColor, emissiveIntensity: 0.05 });
  const babySkin = new THREE.MeshStandardMaterial({ color: babySkinColor, roughness: 0.76, emissive: babySkinColor, emissiveIntensity: 0.06 });
  const womanHeadMat = makeHeadMaterial(THREE, womanSkinColor, shared, 2);
  const girlHeadMat = makeHeadMaterial(THREE, girlSkinColor, shared, 3);
  const babyHeadMat = makeHeadMaterial(THREE, babySkinColor, shared, 4);

  const cardiganMat = new THREE.MeshStandardMaterial({ color: 0xc9b498, roughness: 0.88 });
  const girlDressMat = new THREE.MeshStandardMaterial({ color: 0x4c6876, roughness: 0.9 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc4c8cc, metalness: 0.85, roughness: 0.28 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x191a1c, roughness: 0.92 });
  const hoodMat = new THREE.MeshStandardMaterial({ color: 0x2b3b47, roughness: 0.84, side: THREE.DoubleSide });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xd9a466, roughness: 0.9 });

  // ---- Classic 1980s Stroller / Pram (centered at z = -0.58) ----
  const stroller = new THREE.Group();
  stroller.name = "family-stroller";
  stroller.position.set(0, 0, -0.58);

  const basketBlanketGeo = mergeStaticGeometries(THREE, [
    { geometry: geometry("pram-basket", () => new THREE.BoxGeometry(0.46, 0.28, 0.72)), position: [0, 0.44, 0], color: 0x344856 },
    { geometry: geometry("baby-blanket", () => new THREE.BoxGeometry(0.36, 0.1, 0.4)), position: [0, 0.52, -0.2], color: 0xded3bf }
  ], { bakeColor: true, includeUv: false });
  const familyStaticMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9, metalness: 0.02 });
  const basket = new THREE.Mesh(basketBlanketGeo, familyStaticMat);
  basket.castShadow = true;
  stroller.add(basket);

  // Curved canopy hood, raised and rolled back toward the parent (+Z).
  const hood = new THREE.Mesh(
    geometry("pram-hood", () => new THREE.CylinderGeometry(0.24, 0.24, 0.47, 14, 1, false, 0, Math.PI)),
    hoodMat
  );
  hood.rotation.z = Math.PI / 2;
  hood.rotation.y = Math.PI / 2;
  hood.position.set(0, 0.66, 0.24);
  hood.name = "stroller-canopy";
  hood.castShadow = false;
  stroller.add(hood);

  // Merged tubular frame rails, handle bar, and girl side rail.
  const railGeo = geometry("pram-rail", () => new THREE.CylinderGeometry(0.015, 0.015, 0.74, 8));
  const strutGeo = geometry("pram-strut", () => new THREE.CylinderGeometry(0.015, 0.015, 0.68, 8));
  const strollerChromeGeo = mergeStaticGeometries(THREE, [
    { geometry: railGeo, position: [-0.24, 0.27, 0], rotation: [Math.PI / 2, 0, 0] },
    { geometry: strutGeo, position: [-0.24, 0.56, 0.38], rotation: [-0.52, 0, 0] },
    { geometry: railGeo, position: [0.24, 0.27, 0], rotation: [Math.PI / 2, 0, 0] },
    { geometry: strutGeo, position: [0.24, 0.56, 0.38], rotation: [-0.52, 0, 0] },
    { geometry: geometry("pram-handle", () => new THREE.CylinderGeometry(0.018, 0.018, 0.52, 8)), position: [0, 0.86, 0.56], rotation: [0, 0, Math.PI / 2] },
    { geometry: geometry("pram-side-rail", () => new THREE.CylinderGeometry(0.014, 0.014, 0.58, 8)), position: [streetLocalX * 0.255, 0.52, 0.02], rotation: [Math.PI / 2, 0, 0] }
  ], { includeUv: false });
  stroller.add(new THREE.Mesh(strollerChromeGeo, chromeMat));
  const sideRailMarker = new THREE.Object3D();
  sideRailMarker.name = "stroller-side-rail";
  sideRailMarker.position.set(streetLocalX * 0.255, 0.52, 0.02);
  stroller.add(sideRailMarker);

  // Four rotating wheels grounded exactly at y = 0 (axle y = 0.11 = radius).
  const wheelRadius = 0.11;
  const wheelGeo = geometry("pram-wheel", () => {
    const geo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.045, 14);
    geo.rotateZ(Math.PI / 2);
    return geo;
  });
  const hubGeo = geometry("pram-hub", () => {
    const geo = new THREE.CylinderGeometry(0.048, 0.048, 0.052, 10);
    geo.rotateZ(Math.PI / 2);
    return geo;
  });
  const strollerWheels = [];
  for (const [wx, wz] of [[-0.255, -0.26], [0.255, -0.26], [-0.255, 0.26], [0.255, 0.26]]) {
    const wg = new THREE.Group();
    wg.position.set(wx, wheelRadius, wz);
    wg.add(new THREE.Mesh(wheelGeo, tireMat), new THREE.Mesh(hubGeo, chromeMat));
    stroller.add(wg);
    strollerWheels.push(wg);
  }

  // Baby sitting up in the pram: face turned toward the street (+X) and tipped
  // back so both the standing camera and the overhead V camera read the face.
  const baby = new THREE.Group();
  baby.name = "family-baby";
  baby.position.set(0, 0.6, -0.02);
  baby.rotation.order = "YXZ";
  // Face the street in world space, whatever direction the trio is heading.
  baby.rotation.set(0.4, -Math.PI / 2 * streetSide - heading, 0);

  const babyHead = new THREE.Mesh(geometry("baby-head", () => new THREE.SphereGeometry(0.088, 12, 10)), babyHeadMat);
  babyHead.position.set(0, 0.075, 0.03);
  babyHead.name = "baby-head";
  const cap = new THREE.Mesh(
    geometry("baby-cap", () => new THREE.SphereGeometry(0.094, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    capMat
  );
  cap.name = "baby-knit-cap";
  cap.position.set(0, 0.04, 0.012);
  cap.rotation.x = 0.45;
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x2a1d16, roughness: 0.4 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(geometry("baby-eye", () => new THREE.SphereGeometry(0.0105, 6, 5)), eyeMat);
    eye.position.set(side * 0.028, 0.008, -0.079);
    eye.name = "baby-eye";
    babyHead.add(eye);
  }
  const smile = new THREE.Mesh(geometry("baby-smile", () => new THREE.SphereGeometry(0.009, 6, 4)), eyeMat);
  smile.position.set(0, -0.016, -0.084);
  smile.scale.set(1.3, 0.5, 0.4);
  babyHead.add(cap, smile);
  baby.add(babyHead);
  for (const side of [-1, 1]) {
    const hand = new THREE.Mesh(geometry("baby-hand", () => new THREE.SphereGeometry(0.023, 6, 5)), babySkin);
    hand.position.set(side * 0.07, -0.005, -0.028);
    hand.scale.set(1, 0.8, 1.15);
    hand.name = "baby-hand";
    baby.add(hand);
  }
  stroller.add(baby);

  // ---- Woman pushing the stroller ----
  const woman = new THREE.Group();
  woman.name = "family-woman";
  woman.position.set(0, 0, 0.28);

  const wLegs = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.08, 0.62, 0);
    const calf = new THREE.Mesh(geometry("woman-calf", () => new THREE.CylinderGeometry(0.048, 0.038, 0.56, 8)), womanSkin);
    calf.position.y = -0.28;
    const shoe = new THREE.Mesh(geometry("woman-shoe-1", () => createShoeGeometry(THREE, 1)), getShoeMaterial(shared, THREE, 1));
    shoe.position.set(0, -0.62, -0.03);
    shoe.scale.setScalar(0.82);
    leg.add(calf, shoe);
    woman.add(leg);
    wLegs.push(leg);
  }
  const wBodice = new THREE.Mesh(geometry("woman-bodice", () => new THREE.LatheGeometry([
    new THREE.Vector2(0, -0.22),
    new THREE.Vector2(0.122, -0.22),
    new THREE.Vector2(0.13, -0.17),
    new THREE.Vector2(0.138, -0.08),
    new THREE.Vector2(0.152, 0.08),
    new THREE.Vector2(0.15, 0.15),
    new THREE.Vector2(0.138, 0.2),
    new THREE.Vector2(0.105, 0.22),
    new THREE.Vector2(0, 0.22)
  ], 12)), cardiganMat);
  wBodice.position.y = 1.1;
  wBodice.name = "woman-bodice";
  wBodice.castShadow = false;
  const wHead = new THREE.Mesh(geometry("woman-head", () => new THREE.SphereGeometry(0.12, 14, 12)), womanHeadMat);
  wHead.position.y = 1.49;
  const wLongHairBack = geometry("person-hair-long-back", () => new THREE.CylinderGeometry(0.085, 0.115, 0.46, 8, 1, true));
  const wLongHairSide = geometry("person-hair-long-side", () => new THREE.CylinderGeometry(0.028, 0.02, 0.34, 6));
  const wHeadAcc = mergeStaticGeometries(THREE, [
    { geometry: geometry("person-nose-nub", () => new THREE.SphereGeometry(0.017, 8, 6)), position: [0, -0.006, -0.115], scale: [0.76, 1.12, 0.92], color: womanSkinColor },
    {
      geometry: geometry("person-hair", () => {
        const geo = new THREE.SphereGeometry(0.138, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.44);
        geo.scale(1.01, 1.08, 1.0);
        return geo;
      }),
      position: [0, 0.005, 0.012],
      rotation: [0.24, 0, 0],
      color: 0x3f2c22
    },
    { geometry: wLongHairBack, position: [0, -0.2, 0.075], rotation: [-0.12, 0, 0], color: 0x3f2c22 },
    { geometry: wLongHairSide, position: [-0.1, -0.17, 0.02], rotation: [0, 0, -0.07], color: 0x3f2c22 },
    { geometry: wLongHairSide, position: [0.1, -0.17, 0.02], rotation: [0, 0, 0.07], color: 0x3f2c22 }
  ], { bakeColor: true, includeUv: false });
  wHead.add(new THREE.Mesh(wHeadAcc, familyStaticMat));
  const wHairMarker = new THREE.Object3D();
  wHairMarker.name = "person-hair-long";
  wHead.add(wHairMarker);

  // Merge skirt, neck, and both static arms into 1 shadow-casting mesh.
  const wArmGeo = geometry("woman-arm", () => new THREE.CylinderGeometry(0.048, 0.04, 0.46, 8));
  const womanStaticParts = [
    { geometry: geometry("woman-skirt", () => new THREE.CylinderGeometry(0.15, 0.21, 0.68, 14)), position: [0, 0.56, 0], color: 0x6f434a },
    { geometry: geometry("woman-neck", () => new THREE.CylinderGeometry(0.05, 0.055, 0.09, 8)), position: [0, 1.36, 0], color: womanSkinColor }
  ];
  for (const side of [-1, 1]) {
    const shoulderCap = new THREE.Mesh(geometry("woman-shoulder-cap", () => new THREE.SphereGeometry(0.05, 8, 6)), cardiganMat);
    shoulderCap.position.set(side * 0.185, 1.24, -0.02);
    shoulderCap.scale.set(0.95, 0.85, 0.85);
    shoulderCap.name = "woman-shoulder-cap";
    woman.add(shoulderCap);
    const armMat = new THREE.Matrix4().compose(
      new THREE.Vector3(side * 0.185, 1.24, -0.02),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.92, 0, side * -0.08)),
      new THREE.Vector3(1, 1, 1)
    );
    const translateLocal = y => armMat.clone().multiply(new THREE.Matrix4().makeTranslation(0, y, 0));
    womanStaticParts.push(
      { geometry: wArmGeo, matrix: translateLocal(-0.23), color: 0xc9b498 },
      { geometry: geometry(side < 0 ? "person-hand-left" : "person-hand-right", () => createHandGeometry(THREE, side)), matrix: translateLocal(-0.47), color: womanSkinColor }
    );
  }
  const womanStaticMesh = new THREE.Mesh(mergeStaticGeometries(THREE, womanStaticParts, { bakeColor: true, includeUv: false }), familyStaticMat);
  womanStaticMesh.castShadow = true;
  woman.add(womanStaticMesh, wBodice, wHead);

  // ---- Little girl beside stroller holding its side rail ----
  const girl = new THREE.Group();
  girl.name = "family-little-girl";
  girl.position.set(girlSide * 0.49, 0, -0.46);

  const gLegs = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.055, 0.36, 0);
    const calf = new THREE.Mesh(geometry("girl-calf", () => new THREE.CylinderGeometry(0.036, 0.03, 0.32, 8)), girlSkin);
    calf.position.y = -0.16;
    const shoe = new THREE.Mesh(geometry("girl-shoe-2", () => createShoeGeometry(THREE, 2)), getShoeMaterial(shared, THREE, 2));
    shoe.position.set(0, -0.36, -0.02);
    shoe.scale.setScalar(0.55);
    leg.add(calf, shoe);
    girl.add(leg);
    gLegs.push(leg);
  }
  const gArmGeo = geometry("girl-arm", () => new THREE.CylinderGeometry(0.033, 0.028, 0.24, 8));
  const gripMat = new THREE.Matrix4().compose(
    new THREE.Vector3(-girlSide * 0.12, 0.66, 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, 0, -girlSide * 0.82)),
    new THREE.Vector3(1, 1, 1)
  );
  const gStaticMesh = new THREE.Mesh(mergeStaticGeometries(THREE, [
    { geometry: geometry("girl-dress", () => new THREE.CylinderGeometry(0.105, 0.185, 0.44, 12)), position: [0, 0.48, 0], color: 0x4c6876 },
    { geometry: gArmGeo, matrix: gripMat.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.12, 0)), color: 0x4c6876 },
    { geometry: geometry(-girlSide < 0 ? "person-hand-left" : "person-hand-right", () => createHandGeometry(THREE, -girlSide)), matrix: gripMat.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.24, 0)), color: girlSkinColor }
  ], { bakeColor: true, includeUv: false }), familyStaticMat);
  gStaticMesh.castShadow = true;

  const gHead = new THREE.Mesh(geometry("girl-head", () => new THREE.SphereGeometry(0.098, 12, 10)), girlHeadMat);
  gHead.position.y = 0.81;
  const gHeadAcc = mergeStaticGeometries(THREE, [
    { geometry: geometry("person-nose-nub", () => new THREE.SphereGeometry(0.017, 8, 6)), position: [0, -0.004, -0.094], scale: [0.76, 1.12, 0.92], color: girlSkinColor },
    { geometry: geometry("girl-hair", () => new THREE.SphereGeometry(0.105, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)), position: [0, 0.012, 0.012], rotation: [0.18, 0, 0], color: 0x4a3428 }
  ], { bakeColor: true, includeUv: false });
  gHead.add(new THREE.Mesh(gHeadAcc, familyStaticMat));

  const gripArmMarker = new THREE.Object3D();
  gripArmMarker.name = "girl-grip-arm";
  gripArmMarker.position.set(-girlSide * 0.12, 0.66, 0);

  const outerArm = new THREE.Group();
  outerArm.position.set(girlSide * 0.12, 0.66, 0);
  const outerSleeve = new THREE.Mesh(gArmGeo, girlDressMat);
  outerSleeve.position.y = -0.12;
  const outerHand = addFingeredHand(THREE, geometry, girlSide, girlSkin, -0.24);
  outerArm.add(outerSleeve, outerHand);
  outerArm.rotation.z = girlSide * 0.12;

  girl.add(gStaticMesh, gHead, gripArmMarker, outerArm);

  root.add(stroller, woman, girl);

  return {
    group: root,
    strollerWheels,
    update(simTime, reducedMotion) {
      if (reducedMotion) {
        root.position.z = centerZ;
        root.rotation.y = heading;
        for (const leg of wLegs) leg.rotation.x = 0;
        for (const leg of gLegs) leg.rotation.x = 0;
        outerArm.rotation.x = 0;
        return;
      }
      // Calm gentle stroll back and forth along a 1.3m clear sidewalk segment.
      const offset = Math.sin(simTime * 0.28) * 0.65;
      const vel = Math.cos(simTime * 0.28) * 0.65 * 0.28;
      root.position.z = centerZ + offset;
      const walkSwing = Math.sin(simTime * 3.8) * Math.min(1, Math.abs(vel) * 6) * 0.22;
      wLegs[0].rotation.x = walkSwing;
      wLegs[1].rotation.x = -walkSwing;
      gLegs[0].rotation.x = -walkSwing * 1.1;
      gLegs[1].rotation.x = walkSwing * 1.1;
      outerArm.rotation.x = walkSwing * 0.6;
      const wheelAngle = offset / wheelRadius;
      for (const w of strollerWheels) w.rotation.x = wheelAngle;
    }
  };
}
