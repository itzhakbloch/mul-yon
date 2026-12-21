// Brooklyn cast vignettes: an elderly man crossing the avenue at the painted
// crosswalk with a walking cane, and a seated sidewalk musician in tattered
// layers with a battered acoustic guitar and a weathered cup.
// Both are Node-safe, deterministic, reduce-motion aware, and allocate nothing
// inside their per-frame update.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { sharedGeometry } from "./brooklyn-common.js";
import {
  addSoftNose,
  createHandGeometry,
  createPersonHeadMaterial,
  createShoeGeometry
} from "./brooklyn-cast-looks.js";

const ELDER_CROSS_SPEED = 0.58;
const ELDER_WAIT_SECONDS = 1.4;
const ELDER_EXIT_SPEED = 0.82;
const ELDER_EXIT_DISTANCE = 14;
const ELDER_TRAFFIC_WINDOW_Z = 24;

/** Full spawn-to-spawn period for the crossing elder. */
export const ELDER_CYCLE_SECONDS = 60;

// Deterministic coat/hat/hair variations cycled on every fresh crossing.
const ELDER_PALETTES = Object.freeze([
  Object.freeze({ coat: 0x5b4a3b, scarf: 0x7d5a4d, hair: 0xb7b1a6, hat: 0x3c342d }),
  Object.freeze({ coat: 0x4a5262, scarf: 0x8a6a4a, hair: 0xd2cabb, hat: 0x2d323a }),
  Object.freeze({ coat: 0x66503d, scarf: 0x5d6b5a, hair: 0x9d968b, hat: 0x4a3a2b })
]);

/**
 * Pick a clear stretch of wall for a seated vignette. Scans outward from
 * `preferredZ`, keeping clear of doorways, street furniture, crosswalks, and
 * the world bounds. Pure and deterministic.
 */
export function findWallSpot({
  doorways = [],
  props = [],
  street = {},
  movementBounds = null,
  crosswalkZ = null,
  preferredZ = 0,
  side = -1
} = {}) {
  const roadHalf = (street?.width ?? 11) / 2;
  const wallX = side * (roadHalf + 0.8);
  const minZ = Number.isFinite(movementBounds?.minZ) ? movementBounds.minZ + 2 : preferredZ - 30;
  const maxZ = Number.isFinite(movementBounds?.maxZ) ? movementBounds.maxZ - 2 : preferredZ + 30;
  const spotHalfZ = 0.85;
  const crosswalk = Number.isFinite(crosswalkZ) ? crosswalkZ : street?.crosswalkAt;

  function isClear(z) {
    if (z - spotHalfZ < minZ || z + spotHalfZ > maxZ) return false;
    if (Number.isFinite(crosswalk) && Math.abs(z - crosswalk) < 3.4) return false;
    for (const doorway of doorways) {
      if (z + spotHalfZ + 0.6 < doorway.minZ || z - spotHalfZ - 0.6 > doorway.maxZ) continue;
      return false;
    }
    for (const prop of props) {
      if (z + spotHalfZ + 0.35 < prop.minZ || z - spotHalfZ - 0.35 > prop.maxZ) continue;
      return false;
    }
    return true;
  }

  const maxOffset = Math.max(Math.abs(preferredZ - minZ), Math.abs(maxZ - preferredZ));
  for (let offset = 0; offset <= maxOffset; offset += 0.5) {
    const candidates = offset === 0 ? [preferredZ] : [preferredZ - offset, preferredZ + offset];
    for (const z of candidates) {
      if (isClear(z)) return { x: wallX, z, side, facing: side < 0 ? 1 : -1 };
    }
  }
  return { x: wallX, z: preferredZ, side, facing: side < 0 ? 1 : -1 };
}

function createMaterials(THREE, skinColor) {
  return {
    skin: new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.78, metalness: 0 }),
    hair: new THREE.MeshStandardMaterial({ color: 0xb7b1a6, roughness: 0.92 }),
    beard: new THREE.MeshStandardMaterial({ color: 0xcfcac0, roughness: 0.95 }),
    shoe: new THREE.MeshStandardMaterial({ color: 0x211d1a, roughness: 0.7 })
  };
}

/**
 * Elderly pedestrian with a stooped back, flat cap, silver hair, classic
 * jacket, and a cane parented directly to his right hand. One crossing per
 * 60-second cycle: he waits at the curb for a traffic gap, crosses the painted
 * crosswalk, walks off along the far sidewalk, and despawns. A fresh variant
 * (coat/hat/hair tone) emerges on the next cycle.
 */
export function createCrossingElder(THREE, shared = {}, {
  crosswalkZ = 13,
  nearX = -6.05,
  farX = 6.05,
  groundY = 0.18
} = {}) {
  const group = new THREE.Group();
  group.name = "crossing-elder";
  const geometry = (key, factory) => sharedGeometry(shared, key, factory);

  const skinColor = 0xc7a184;
  const mats = createMaterials(THREE, skinColor);
  const palette0 = ELDER_PALETTES[0];
  const coatMat = new THREE.MeshStandardMaterial({ color: palette0.coat, roughness: 0.9 });
  const trouserMat = new THREE.MeshStandardMaterial({ color: 0x3c3a36, roughness: 0.94 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: palette0.scarf, roughness: 0.9 });
  const hatMat = new THREE.MeshStandardMaterial({ color: palette0.hat, roughness: 0.92 });
  const caneMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.55, metalness: 0.1 });
  const headMat = createPersonHeadMaterial(THREE, skinColor, shared.faceTexture || null);

  const hips = new THREE.Group();
  hips.position.set(0, 0.82, 0);
  // Pelvis bridges torso and legs so the waist never shows an empty air gap.
  const pelvis = new THREE.Mesh(geometry("elder-pelvis", () => new THREE.CylinderGeometry(0.17, 0.145, 0.22, 10)), trouserMat);
  pelvis.name = "elder-pelvis";
  pelvis.position.y = 0.06;
  hips.add(pelvis);
  const legs = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.09, 0, 0);
    const thigh = new THREE.Mesh(geometry("elder-thigh", () => new THREE.CylinderGeometry(0.062, 0.052, 0.42, 8)), trouserMat);
    thigh.position.y = -0.21;
    const knee = new THREE.Mesh(geometry("elder-knee", () => new THREE.SphereGeometry(0.05, 8, 6)), trouserMat);
    knee.position.y = -0.42;
    const shin = new THREE.Mesh(geometry("elder-shin", () => new THREE.CylinderGeometry(0.048, 0.04, 0.4, 8)), trouserMat);
    shin.position.y = -0.6;
    const shoe = new THREE.Mesh(geometry("elder-shoe", () => createShoeGeometry(THREE, 0)), mats.shoe);
    shoe.position.set(0, -0.82, -0.04);
    leg.add(thigh, knee, shin, shoe);
    hips.add(leg);
    legs.push(leg);
  }

  // Stooped torso: the jacket and head lean forward over the cane.
  const spine = new THREE.Group();
  spine.position.set(0, 0.92, 0);
  // Negative pitch leans the upper body toward the walking direction (-Z
  // locally), so the elder reads as genuinely hunched over his cane.
  spine.rotation.x = -0.2;
  const torso = new THREE.Mesh(
    geometry("elder-torso", () => new THREE.CylinderGeometry(0.15, 0.185, 0.5, 10)),
    coatMat
  );
  torso.position.y = 0.25;
  const scarf = new THREE.Mesh(geometry("elder-scarf", () => new THREE.TorusGeometry(0.083, 0.02, 6, 10)), scarfMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 0.5;
  const neck = new THREE.Mesh(geometry("elder-neck", () => new THREE.CylinderGeometry(0.048, 0.054, 0.09, 8)), mats.skin);
  neck.position.y = 0.55;
  const head = new THREE.Mesh(geometry("elder-head", () => new THREE.SphereGeometry(0.128, 14, 12)), headMat);
  head.position.set(0, 0.66, -0.02);
  // Lift the face back toward the horizon while the spine stays stooped.
  head.rotation.x = 0.12;
  addSoftNose({ THREE, head, skinMat: mats.skin, geometry });
  const hair = new THREE.Mesh(
    geometry("elder-hair", () => new THREE.SphereGeometry(0.135, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    mats.hair
  );
  hair.position.set(0, 0.012, 0.014);
  hair.rotation.x = 0.2;
  const capCrown = new THREE.Mesh(geometry("elder-cap-crown", () => new THREE.CylinderGeometry(0.105, 0.125, 0.075, 10)), hatMat);
  capCrown.position.set(0, 0.095, 0.008);
  const capBrim = new THREE.Mesh(geometry("elder-cap-brim", () => new THREE.CylinderGeometry(0.155, 0.155, 0.012, 12)), hatMat);
  capBrim.position.set(0, 0.062, -0.01);
  capBrim.rotation.x = 0.12;
  head.add(hair, capCrown, capBrim);
  spine.add(torso, scarf, neck, head);

  // Two-segment arms with rounded shoulder caps seated inside the stooped
  // spine, so shoulders follow the hunch instead of floating beside it.
  const armRig = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? "elder-shoulder-left" : "elder-shoulder-right";
    shoulder.position.set(side * 0.185, 0.4, 0);
    shoulder.rotation.x = 0.12;
    const cap = new THREE.Mesh(geometry("elder-shoulder", () => new THREE.SphereGeometry(0.064, 8, 6)), coatMat);
    cap.scale.set(1, 0.82, 0.9);
    const upper = new THREE.Mesh(geometry("elder-upper-arm", () => new THREE.CylinderGeometry(0.05, 0.044, 0.24, 8)), coatMat);
    upper.position.y = -0.12;
    const elbow = new THREE.Group();
    elbow.name = side < 0 ? "elder-elbow-left" : "elder-elbow-right";
    elbow.position.y = -0.24;
    elbow.rotation.x = 0.1;
    const fore = new THREE.Mesh(geometry("elder-forearm", () => new THREE.CylinderGeometry(0.042, 0.036, 0.22, 8)), coatMat);
    fore.position.y = -0.11;
    const hand = new THREE.Mesh(
      geometry(side < 0 ? "person-hand-left" : "person-hand-right", () => createHandGeometry(THREE, side)),
      mats.skin
    );
    hand.name = side < 0 ? "elder-hand-left" : "elder-hand-right";
    hand.position.y = -0.23;
    elbow.add(fore, hand);
    shoulder.add(cap, upper, elbow);
    spine.add(shoulder);
    armRig.push({ shoulder, elbow, hand, side });
  }

  group.add(hips, spine);
  group.position.set(nearX, groundY, crosswalkZ);
  group.updateMatrixWorld(true);

  // Cane is a child of the right hand. Its shaft is measured at build time so
  // the rubber ferrule lands exactly on the pavement plane (group local y = 0).
  const rightHand = armRig[1].hand;
  const handWorld = new THREE.Vector3();
  const groupWorld = new THREE.Vector3();
  rightHand.getWorldPosition(handWorld);
  group.getWorldPosition(groupWorld);
  const handLocalY = handWorld.y - groupWorld.y;
  const shaftLength = Math.max(0.4, handLocalY - 0.03);
  const cane = new THREE.Group();
  cane.name = "elder-cane";
  const shaft = new THREE.Mesh(geometry("elder-cane-shaft", () => new THREE.CylinderGeometry(0.014, 0.011, 1, 8)), caneMat);
  shaft.scale.y = shaftLength;
  shaft.position.y = -shaftLength / 2;
  const grip = new THREE.Mesh(geometry("elder-cane-grip", () => new THREE.TorusGeometry(0.045, 0.013, 6, 10, Math.PI)), caneMat);
  grip.position.y = 0.01;
  grip.rotation.z = Math.PI / 2;
  const ferrule = new THREE.Mesh(geometry("elder-cane-tip", () => new THREE.CylinderGeometry(0.016, 0.014, 0.03, 8)), mats.shoe);
  ferrule.name = "elder-cane-tip";
  ferrule.position.y = -shaftLength - 0.015;
  cane.add(shaft, grip, ferrule);
  cane.rotation.x = -(spine.rotation.x + armRig[1].shoulder.rotation.x + armRig[1].elbow.rotation.x);
  rightHand.add(cane);


  // Deterministic 60-second spawn cycle: wait -> cross -> walk off -> despawn.
  let x = nearX;
  let z = crosswalkZ;
  let phase = "wait";
  let timer = 0;
  let cycleTimer = 0;
  let variant = 0;
  let direction = nearX <= farX ? 1 : -1;
  let targetX = direction > 0 ? farX : nearX;
  let exitTravel = 0;

  function applyVariant(index) {
    const palette = ELDER_PALETTES[index % ELDER_PALETTES.length];
    coatMat.color.setHex(palette.coat);
    scarfMat.color.setHex(palette.scarf);
    hatMat.color.setHex(palette.hat);
    mats.hair.color.setHex(palette.hair);
  }

  function isTrafficClose(traffic) {
    if (!traffic || !traffic.active) return false;
    return Math.abs((traffic.z ?? 0) - crosswalkZ) < ELDER_TRAFFIC_WINDOW_Z;
  }

  function setPose(walking, swing, reducedMotion) {
    legs[0].rotation.x = reducedMotion ? 0 : swing;
    legs[1].rotation.x = reducedMotion ? 0 : -swing;
    armRig[0].shoulder.rotation.x = 0.12 + (reducedMotion ? 0 : swing * 0.45);
    // The cane arm stays deliberately calm so the ferrule stays planted.
    armRig[1].shoulder.rotation.x = 0.12 + (reducedMotion ? 0 : -swing * 0.18);
    spine.rotation.x = -0.2 - (walking && !reducedMotion ? Math.abs(swing) * 0.04 : 0);
    // Counter-rotate the hand-held cane so the shaft stays vertical and the
    // ferrule keeps kissing the pavement through the whole stride.
    cane.rotation.x = -(spine.rotation.x + armRig[1].shoulder.rotation.x + armRig[1].elbow.rotation.x);
  }

  function update(dt, simTime, reducedMotion, traffic = null) {
    const delta = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;
    if (reducedMotion) {
      x = nearX;
      z = crosswalkZ;
      phase = "wait";
      timer = 0;
      cycleTimer = 0;
      exitTravel = 0;
      group.visible = true;
      group.position.set(x, groundY, z);
      group.rotation.y = direction > 0 ? -Math.PI / 2 : Math.PI / 2;
      setPose(false, 0, true);
      return;
    }
    cycleTimer += delta;
    if (phase === "hidden") {
      if (cycleTimer >= ELDER_CYCLE_SECONDS) {
        cycleTimer = 0;
        variant += 1;
        applyVariant(variant);
        x = nearX;
        z = crosswalkZ;
        exitTravel = 0;
        direction = nearX <= farX ? 1 : -1;
        targetX = direction > 0 ? farX : nearX;
        phase = "wait";
        timer = 0;
        group.visible = true;
        group.rotation.y = direction > 0 ? -Math.PI / 2 : Math.PI / 2;
      } else {
        return;
      }
    }
    if (phase === "wait") {
      timer += delta;
      setPose(false, 0, false);
      if (timer >= ELDER_WAIT_SECONDS && !isTrafficClose(traffic)) {
        phase = "cross";
        timer = 0;
      }
    } else if (phase === "cross") {
      // Yield mid-crossing too: never step into an approaching car.
      const blocked = isTrafficClose(traffic);
      if (!blocked) {
        timer += delta;
        x += direction * ELDER_CROSS_SPEED * delta;
      }
      const reached = direction > 0 ? x >= targetX : x <= targetX;
      if (reached) {
        x = targetX;
        phase = "exit";
        timer = 0;
        group.rotation.y = 0;
      }
      setPose(!blocked, blocked ? 0 : Math.sin(timer * 4.4) * 0.26, false);
    } else if (phase === "exit") {
      timer += delta;
      z -= ELDER_EXIT_SPEED * delta;
      exitTravel += ELDER_EXIT_SPEED * delta;
      setPose(true, Math.sin(timer * 4.4) * 0.3, false);
      if (exitTravel >= ELDER_EXIT_DISTANCE) {
        phase = "hidden";
        group.visible = false;
      }
    }
    group.position.set(x, groundY, z);
    if (phase !== "exit") group.rotation.y = direction > 0 ? -Math.PI / 2 : Math.PI / 2;
  }

  update(0, 0, false, null);

  return {
    group,
    update,
    getPosition: () => [x, groundY, z],
    getPhase: () => phase,
    getVariant: () => variant % ELDER_PALETTES.length
  };
}

/**
 * Seated sidewalk musician: layered patched coat with a torn hem, a battered
 * acoustic guitar across the lap, and a small dented cup beside him.
 */
export function createSeatedBeggar(THREE, shared = {}, {
  x = -6.3,
  z = -30,
  groundY = 0.18,
  rotationY = Math.PI / 2
} = {}) {
  const group = new THREE.Group();
  group.name = "street-beggar";
  group.position.set(x, groundY, z);
  group.rotation.y = rotationY;
  const geometry = (key, factory) => sharedGeometry(shared, key, factory);

  const skinColor = 0xb98a67;
  const mats = createMaterials(THREE, skinColor);
  mats.hair.color.setHex(0x6d6259);
  mats.beard.color.setHex(0x8a8177);
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x554a3d, roughness: 0.97 });
  const underMat = new THREE.MeshStandardMaterial({ color: 0x6a5a4a, roughness: 0.95 });
  const patchMat = new THREE.MeshStandardMaterial({ color: 0x3f4a44, roughness: 0.95 });
  const blanketMat = new THREE.MeshStandardMaterial({ color: 0x4c3f34, roughness: 0.98 });
  const guitarWoodMat = new THREE.MeshStandardMaterial({ color: 0x7a4e2c, roughness: 0.62, metalness: 0.05 });
  const guitarDarkMat = new THREE.MeshStandardMaterial({ color: 0x2c1b11, roughness: 0.7 });
  const stringMat = new THREE.MeshStandardMaterial({ color: 0xd9d4c4, metalness: 0.7, roughness: 0.3 });
  const cupMat = new THREE.MeshStandardMaterial({ color: 0x8a7f6c, roughness: 0.6, metalness: 0.35 });
  const headMat = createPersonHeadMaterial(THREE, skinColor, shared.faceTexture || null);

  // Folded blanket / bedroll keeps him respectfully grounded off the pavement:
  // its underside sits exactly at y = 0 and a soft front roll kills the stiff
  // floating corners.
  const blanket = new THREE.Mesh(geometry("beggar-blanket", () => new THREE.BoxGeometry(0.62, 0.05, 0.78)), blanketMat);
  blanket.position.set(0, 0.025, -0.12);
  blanket.rotation.y = 0.06;
  const blanketRoll = new THREE.Mesh(geometry("beggar-blanket-roll", () => new THREE.CylinderGeometry(0.032, 0.032, 0.6, 8)), blanketMat);
  blanketRoll.rotation.z = Math.PI / 2;
  blanketRoll.position.set(0, 0.032, -0.5);
  group.add(blanket, blanketRoll);

  const hips = new THREE.Group();
  hips.position.set(0, 0.13, 0.12);
  for (const side of [-1, 1]) {
    const thigh = new THREE.Mesh(geometry("beggar-thigh", () => new THREE.CylinderGeometry(0.062, 0.055, 0.4, 8)), underMat);
    thigh.rotation.x = Math.PI / 2 - 0.18;
    thigh.position.set(side * 0.1, 0.04, -0.2);
    const shin = new THREE.Mesh(geometry("beggar-shin", () => new THREE.CylinderGeometry(0.05, 0.044, 0.36, 8)), underMat);
    shin.rotation.x = -0.12;
    shin.position.set(side * 0.1, -0.03, -0.44);
    const shoe = new THREE.Mesh(geometry("beggar-shoe", () => createShoeGeometry(THREE, 1)), mats.shoe);
    shoe.position.set(side * 0.1, -0.135, -0.56);
    hips.add(thigh, shin, shoe);
  }

  const spine = new THREE.Group();
  spine.position.set(0, 0.18, 0.16);
  spine.rotation.x = -0.1;
  const torso = new THREE.Mesh(geometry("beggar-torso", () => new THREE.CylinderGeometry(0.16, 0.2, 0.46, 10)), coatMat);
  torso.position.y = 0.23;
  torso.castShadow = true;
  const collar = new THREE.Mesh(geometry("beggar-collar", () => new THREE.TorusGeometry(0.072, 0.016, 6, 10)), underMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.445;
  const neckMesh = new THREE.Mesh(geometry("beggar-neck", () => new THREE.CylinderGeometry(0.05, 0.055, 0.11, 8)), mats.skin);
  neckMesh.position.y = 0.5;
  const head = new THREE.Mesh(geometry("beggar-head", () => new THREE.SphereGeometry(0.124, 14, 12)), headMat);
  head.position.set(0, 0.6, -0.01);
  head.rotation.x = -0.16;
  addSoftNose({ THREE, head, skinMat: mats.skin, geometry });
  const hair = new THREE.Mesh(
    geometry("beggar-hair", () => new THREE.SphereGeometry(0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    mats.hair
  );
  hair.position.set(0, 0.01, 0.015);
  hair.rotation.x = 0.28;
  // Chin-hugging beard: sits below the mouth instead of swallowing the face.
  const beard = new THREE.Mesh(
    geometry("beggar-beard", () => new THREE.SphereGeometry(0.085, 10, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.36)),
    mats.beard
  );
  beard.position.set(0, -0.07, -0.04);
  beard.scale.set(0.9, 0.75, 0.6);
  head.add(hair, beard);
  spine.add(torso, collar, neckMesh, head);

  // Tattered hem: alternating hanging strips hugging the coat bottom.
  const tatterMat = coatMat;
  for (let i = 0; i < 7; i += 1) {
    const angle = (i / 7) * Math.PI * 2;
    const strip = new THREE.Mesh(geometry("beggar-tatter", () => new THREE.BoxGeometry(0.045, 0.13, 0.012)), tatterMat);
    strip.position.set(Math.sin(angle) * 0.183, 0.0, Math.cos(angle) * 0.183);
    strip.rotation.y = angle;
    strip.rotation.x = (i % 2 === 0 ? 1 : -1) * 0.16;
    spine.add(strip);
  }
  // Patches conform flush to the curved torso surface (zero air gap).
  for (const [px, py, rot] of [[-0.13, 0.3, 0.3], [0.12, 0.18, -0.4], [0.05, 0.36, 0.1]]) {
    const patch = new THREE.Mesh(geometry("beggar-patch", () => new THREE.BoxGeometry(0.07, 0.06, 0.008)), patchMat);
    patch.name = "beggar-patch";
    const radius = 0.2 - 0.04 * (py / 0.46);
    const pz = Math.sqrt(Math.max(0.0004, radius * radius - px * px)) + 0.004;
    patch.position.set(px, py, pz);
    patch.rotation.y = Math.atan2(px, pz);
    patch.rotation.z = rot;
    spine.add(patch);
  }

  // Right (strumming) arm routes outside and around the FRONT of the guitar:
  // shoulder -> elbow clear of the soundboard -> hand over the strings.
  const strumArm = new THREE.Group();
  strumArm.name = "beggar-strum-arm";
  strumArm.position.set(0.2, 0.42, -0.02);
  const strumUpper = makeLimb(THREE, coatMat, 0.052, 0.046, { x: 0, y: 0, z: 0 }, { x: 0.07, y: -0.17, z: -0.2 });
  const strumElbow = new THREE.Group();
  strumElbow.position.set(0.07, -0.17, -0.2);
  const strumFore = makeLimb(THREE, coatMat, 0.044, 0.038, { x: 0, y: 0, z: 0 }, { x: -0.1, y: 0.02, z: -0.16 });
  const strumHand = new THREE.Mesh(
    geometry("person-hand-right", () => createHandGeometry(THREE, 1)),
    mats.skin
  );
  strumHand.name = "beggar-strum-hand";
  strumHand.position.set(-0.1, 0.02, -0.16);
  strumElbow.add(strumFore, strumHand);
  strumArm.add(strumUpper, strumElbow);
  spine.add(strumArm);

  // Left arm reaches along the neck and grips its underside.
  const fretArm = new THREE.Group();
  fretArm.name = "beggar-fret-arm";
  fretArm.position.set(-0.2, 0.42, -0.02);
  const fretUpper = makeLimb(THREE, coatMat, 0.05, 0.044, { x: 0, y: 0, z: 0 }, { x: -0.06, y: -0.12, z: -0.12 });
  const fretElbow = new THREE.Group();
  fretElbow.position.set(-0.06, -0.12, -0.12);
  const fretFore = makeLimb(THREE, coatMat, 0.042, 0.036, { x: 0, y: 0, z: 0 }, { x: -0.12, y: 0.0, z: -0.13 });
  const fretHand = new THREE.Mesh(
    geometry("person-hand-left", () => createHandGeometry(THREE, -1)),
    mats.skin
  );
  fretHand.name = "beggar-fret-hand";
  fretHand.position.set(-0.12, 0.0, -0.13);
  fretElbow.add(fretFore, fretHand);
  fretArm.add(fretUpper, fretElbow);
  spine.add(fretArm);

  // Battered acoustic guitar across the lap, parallel to the wall.
  const guitar = new THREE.Group();
  guitar.name = "beggar-guitar";
  guitar.position.set(-0.02, 0.3, -0.24);
  guitar.rotation.set(-1.15, 0, 0.12);
  const lowerBout = new THREE.Mesh(geometry("guitar-lower-bout", () => new THREE.CylinderGeometry(0.17, 0.17, 0.06, 16)), guitarWoodMat);
  lowerBout.position.set(0.1, 0, 0);
  const upperBout = new THREE.Mesh(geometry("guitar-upper-bout", () => new THREE.CylinderGeometry(0.125, 0.125, 0.055, 14)), guitarWoodMat);
  upperBout.position.set(-0.14, 0.005, 0);
  const soundHole = new THREE.Mesh(geometry("guitar-sound-hole", () => new THREE.CylinderGeometry(0.045, 0.045, 0.062, 12)), guitarDarkMat);
  soundHole.position.set(0.02, 0, 0);
  const bridge = new THREE.Mesh(geometry("guitar-bridge", () => new THREE.BoxGeometry(0.03, 0.012, 0.13)), guitarDarkMat);
  bridge.position.set(0.19, 0.03, 0);
  const neck = new THREE.Mesh(geometry("guitar-neck", () => new THREE.BoxGeometry(0.42, 0.035, 0.05)), guitarDarkMat);
  neck.position.set(-0.38, 0.01, 0);
  const headstock = new THREE.Mesh(geometry("guitar-headstock", () => new THREE.BoxGeometry(0.11, 0.03, 0.07)), guitarWoodMat);
  headstock.position.set(-0.62, 0.015, 0);
  // Six strings as one merged strip set.
  const strings = [];
  for (let i = 0; i < 6; i += 1) {
    strings.push({
      geometry: new THREE.BoxGeometry(0.66, 0.0022, 0.0016),
      position: [-0.14, 0.032, -0.018 + i * 0.0072]
    });
  }
  const stringSet = new THREE.Mesh(mergeStrings(THREE, strings), stringMat);
  guitar.add(lowerBout, upperBout, soundHole, bridge, neck, headstock, stringSet);
  for (let i = 0; i < 3; i += 1) {
    const peg = new THREE.Mesh(geometry("guitar-peg", () => new THREE.SphereGeometry(0.008, 6, 4)), stringMat);
    peg.position.set(-0.62, 0.02, -0.03 + i * 0.03);
    guitar.add(peg);
  }
  spine.add(guitar);

  // Weathered cup beside the blanket.
  const cupGroup = new THREE.Group();
  cupGroup.name = "beggar-cup";
  cupGroup.position.set(0.42, 0.06, -0.26);
  const cup = new THREE.Mesh(geometry("beggar-cup-body", () => new THREE.CylinderGeometry(0.055, 0.045, 0.09, 10)), cupMat);
  cup.scale.x = 0.92;
  const cupInner = new THREE.Mesh(geometry("beggar-cup-inner", () => new THREE.CylinderGeometry(0.043, 0.036, 0.012, 10)), guitarDarkMat);
  cupInner.position.y = 0.042;
  cupGroup.add(cup, cupInner);
  group.add(cupGroup);

  group.add(hips, spine);

  return {
    group,
    update(simTime, reducedMotion) {
      if (reducedMotion) {
        strumArm.rotation.x = 0;
        strumElbow.rotation.x = 0;
        head.rotation.z = 0;
        return;
      }
      const strum = Math.sin(simTime * 2.4);
      strumArm.rotation.x = strum * 0.05;
      strumElbow.rotation.x = strum * 0.16;
      strumHand.rotation.z = strum * 0.2;
      head.rotation.z = Math.sin(simTime * 1.2) * 0.04;
      spine.rotation.z = Math.sin(simTime * 0.6) * 0.012;
    }
  };
}

// Build-time limb between two local points. Never called inside the frame loop.
function makeLimb(THREE, material, radiusTop, radiusBottom, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dy, dz);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, length, 8), material);
  mesh.position.set(from.x + dx * 0.5, from.y + dy * 0.5, from.z + dz * 0.5);
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(dx, dy, dz).normalize()
  );
  return mesh;
}

// Tiny local merge for the guitar strings (build time only).
function mergeStrings(THREE, parts) {
  const geos = parts.map(part => {
    const geo = part.geometry.toNonIndexed();
    geo.translate(part.position[0], part.position[1], part.position[2]);
    return geo;
  });
  const total = geos.reduce((sum, geo) => sum + geo.getAttribute("position").array.length, 0);
  const positions = new Float32Array(total);
  const normals = new Float32Array(total);
  let offset = 0;
  for (const geo of geos) {
    positions.set(geo.getAttribute("position").array, offset);
    normals.set(geo.getAttribute("normal").array, offset);
    offset += geo.getAttribute("position").array.length;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  for (const geo of geos) geo.dispose();
  return merged;
}
