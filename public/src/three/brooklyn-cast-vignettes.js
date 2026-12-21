// Brooklyn cast vignettes: an elderly man crossing the avenue at the painted
// crosswalk with a walking cane, and a seated sidewalk musician in tattered
// layers with a battered acoustic guitar and a weathered cup.
// Both are Node-safe, deterministic, reduce-motion aware, and allocate nothing
// inside their per-frame update.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { sharedGeometry } from "./brooklyn-common.js";
import { addSoftNose, createHandGeometry, createPersonHeadMaterial } from "./brooklyn-cast-looks.js";

const ELDER_CROSS_SPEED = 0.58;
const ELDER_WAIT_SECONDS = 1.4;
const ELDER_REST_SECONDS = 9;
const ELDER_TRAFFIC_WINDOW_Z = 24;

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
 * Elderly pedestrian with a stooped back, silver hair, classic jacket, and a
 * cane planted rhythmically. Waits at the curb while traffic approaches, then
 * crosses steadily to the far sidewalk and eventually returns.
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
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x5b4a3b, roughness: 0.9 });
  const trouserMat = new THREE.MeshStandardMaterial({ color: 0x3c3a36, roughness: 0.94 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: 0x7d5a4d, roughness: 0.9 });
  const caneMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.55, metalness: 0.1 });
  const headMat = createPersonHeadMaterial(THREE, skinColor, shared.faceTexture || null);

  const hips = new THREE.Group();
  hips.position.set(0, 0.82, 0);
  const legs = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.09, 0, 0);
    const thigh = new THREE.Mesh(geometry("elder-thigh", () => new THREE.CylinderGeometry(0.062, 0.052, 0.42, 8)), trouserMat);
    thigh.position.y = -0.21;
    const shin = new THREE.Mesh(geometry("elder-shin", () => new THREE.CylinderGeometry(0.048, 0.04, 0.4, 8)), trouserMat);
    shin.position.y = -0.6;
    const shoe = new THREE.Mesh(geometry("elder-shoe", () => new THREE.BoxGeometry(0.13, 0.075, 0.24)), mats.shoe);
    shoe.position.set(0, -0.795, -0.04);
    leg.add(thigh, shin, shoe);
    hips.add(leg);
    legs.push(leg);
  }

  // Stooped torso: the jacket leans forward over the cane.
  const spine = new THREE.Group();
  spine.position.set(0, 0.9, 0);
  spine.rotation.x = 0.15;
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
  head.rotation.x = -0.12;
  addSoftNose({ THREE, head, skinMat: mats.skin, geometry });
  const hair = new THREE.Mesh(
    geometry("elder-hair", () => new THREE.SphereGeometry(0.135, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    mats.hair
  );
  hair.position.set(0, 0.012, 0.014);
  hair.rotation.x = 0.2;
  head.add(hair);
  spine.add(torso, scarf, neck, head);

  // Right arm holds the cane; left arm balances with a small swing.
  const armRig = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.18, 1.3, 0);
    const sleeve = new THREE.Mesh(geometry("elder-sleeve", () => new THREE.CylinderGeometry(0.05, 0.044, 0.46, 8)), coatMat);
    sleeve.position.y = -0.23;
    const hand = new THREE.Mesh(
      geometry(side < 0 ? "person-hand-left" : "person-hand-right", () => createHandGeometry(THREE, side)),
      mats.skin
    );
    hand.position.y = -0.48;
    shoulder.add(sleeve, hand);
    shoulder.rotation.x = 0.12;
    group.add(shoulder);
    armRig.push({ shoulder, hand, side });
  }

  // Cane: a slim shaft from the right hand to the pavement plus a curved grip.
  const cane = new THREE.Group();
  cane.name = "elder-cane";
  cane.position.set(0.34, 0.64, -0.08);
  const shaft = new THREE.Mesh(geometry("elder-cane-shaft", () => new THREE.CylinderGeometry(0.014, 0.011, 0.64, 8)), caneMat);
  shaft.position.y = -0.32;
  const grip = new THREE.Mesh(geometry("elder-cane-grip", () => new THREE.TorusGeometry(0.045, 0.013, 6, 10, Math.PI)), caneMat);
  grip.position.y = 0.01;
  grip.rotation.z = Math.PI / 2;
  const ferrule = new THREE.Mesh(geometry("elder-cane-tip", () => new THREE.CylinderGeometry(0.016, 0.014, 0.03, 8)), mats.shoe);
  ferrule.position.y = -0.65;
  cane.add(shaft, grip, ferrule);
  group.add(cane);

  group.add(hips, spine);
  group.position.set(nearX, groundY, crosswalkZ);

  // Deterministic curb -> crossing -> rest -> return cycle.
  let x = nearX;
  let phase = "wait";
  let timer = 0;
  let direction = nearX <= farX ? 1 : -1;
  let targetX = direction > 0 ? farX : nearX;

  function isTrafficClose(traffic) {
    if (!traffic || !traffic.active) return false;
    return Math.abs((traffic.z ?? 0) - crosswalkZ) < ELDER_TRAFFIC_WINDOW_Z;
  }

  function setPose(walking, swing, reducedMotion) {
    legs[0].rotation.x = reducedMotion ? 0 : swing;
    legs[1].rotation.x = reducedMotion ? 0 : -swing;
    armRig[1].shoulder.rotation.x = 0.12 + (reducedMotion ? 0 : -swing * 0.5);
    armRig[0].shoulder.rotation.x = 0.12 + (reducedMotion ? 0 : swing * 0.6);
    cane.rotation.x = reducedMotion ? 0 : Math.sin(swing * Math.PI) * 0.16;
    spine.rotation.x = 0.15 + (walking && !reducedMotion ? Math.abs(swing) * 0.05 : 0);
  }

  function update(dt, simTime, reducedMotion, traffic = null) {
    const delta = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;
    if (reducedMotion) {
      x = nearX;
      direction = nearX <= farX ? 1 : -1;
      targetX = direction > 0 ? farX : nearX;
      phase = "wait";
      timer = 0;
      group.position.set(x, groundY, crosswalkZ);
      group.rotation.y = direction > 0 ? -Math.PI / 2 : Math.PI / 2;
      setPose(false, 0, true);
      return;
    }
    if (phase === "wait") {
      timer += delta;
      setPose(false, 0, false);
      if (timer >= ELDER_WAIT_SECONDS && !isTrafficClose(traffic)) {
        phase = "cross";
        timer = 0;
      }
    } else if (phase === "cross") {
      timer += delta;
      x += direction * ELDER_CROSS_SPEED * delta;
      const reached = direction > 0 ? x >= targetX : x <= targetX;
      if (reached) {
        x = targetX;
        phase = "rest";
        timer = 0;
      }
      setPose(true, Math.sin(timer * 4.4) * 0.26, false);
    } else {
      timer += delta;
      setPose(false, 0, false);
      if (timer >= ELDER_REST_SECONDS) {
        direction *= -1;
        targetX = direction > 0 ? farX : nearX;
        phase = "wait";
        timer = 0;
      }
    }
    group.position.set(x, groundY, crosswalkZ);
    group.rotation.y = direction > 0 ? -Math.PI / 2 : Math.PI / 2;
  }

  update(0, 0, false, null);

  return {
    group,
    update,
    getPosition: () => [x, groundY, crosswalkZ],
    getPhase: () => phase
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

  // Folded blanket / bedroll keeps him respectfully grounded off the pavement.
  const blanket = new THREE.Mesh(geometry("beggar-blanket", () => new THREE.BoxGeometry(0.62, 0.05, 0.78)), blanketMat);
  blanket.position.set(0, 0.025, -0.12);
  group.add(blanket);

  const hips = new THREE.Group();
  hips.position.set(0, 0.13, 0.12);
  for (const side of [-1, 1]) {
    const thigh = new THREE.Mesh(geometry("beggar-thigh", () => new THREE.CylinderGeometry(0.062, 0.055, 0.4, 8)), underMat);
    thigh.rotation.x = Math.PI / 2 - 0.18;
    thigh.position.set(side * 0.1, 0.04, -0.2);
    const shin = new THREE.Mesh(geometry("beggar-shin", () => new THREE.CylinderGeometry(0.05, 0.044, 0.36, 8)), underMat);
    shin.rotation.x = -0.12;
    shin.position.set(side * 0.1, -0.03, -0.44);
    const shoe = new THREE.Mesh(geometry("beggar-shoe", () => new THREE.BoxGeometry(0.12, 0.07, 0.23)), mats.shoe);
    shoe.position.set(side * 0.1, -0.1, -0.56);
    hips.add(thigh, shin, shoe);
  }

  const spine = new THREE.Group();
  spine.position.set(0, 0.18, 0.16);
  spine.rotation.x = -0.1;
  const torso = new THREE.Mesh(geometry("beggar-torso", () => new THREE.CylinderGeometry(0.16, 0.2, 0.46, 10)), coatMat);
  torso.position.y = 0.23;
  torso.castShadow = true;
  const collar = new THREE.Mesh(geometry("beggar-collar", () => new THREE.TorusGeometry(0.082, 0.02, 6, 10)), underMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.46;
  const head = new THREE.Mesh(geometry("beggar-head", () => new THREE.SphereGeometry(0.124, 14, 12)), headMat);
  head.position.set(0, 0.56, -0.01);
  head.rotation.x = -0.16;
  addSoftNose({ THREE, head, skinMat: mats.skin, geometry });
  const hair = new THREE.Mesh(
    geometry("beggar-hair", () => new THREE.SphereGeometry(0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    mats.hair
  );
  hair.position.set(0, 0.01, 0.015);
  hair.rotation.x = 0.28;
  const beard = new THREE.Mesh(
    geometry("beggar-beard", () => new THREE.SphereGeometry(0.085, 10, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.36)),
    mats.beard
  );
  beard.position.set(0, -0.035, -0.055);
  beard.scale.set(1, 1.1, 0.8);
  head.add(hair, beard);
  spine.add(torso, collar, head);

  // Tattered hem: alternating hanging strips around the coat bottom.
  const tatterMat = coatMat;
  for (let i = 0; i < 7; i += 1) {
    const angle = (i / 7) * Math.PI * 2;
    const strip = new THREE.Mesh(geometry("beggar-tatter", () => new THREE.BoxGeometry(0.045, 0.13, 0.012)), tatterMat);
    strip.position.set(Math.sin(angle) * 0.17, 0.02, Math.cos(angle) * 0.15 + 0.24);
    strip.rotation.y = angle;
    strip.rotation.x = (i % 2 === 0 ? 1 : -1) * 0.16;
    spine.add(strip);
  }
  // Visible patches on the sleeves and chest.
  for (const [px, py, pz, rot] of [[-0.13, 0.3, 0.2, 0.3], [0.12, 0.18, 0.21, -0.4], [0.05, 0.36, 0.22, 0.1]]) {
    const patch = new THREE.Mesh(geometry("beggar-patch", () => new THREE.BoxGeometry(0.07, 0.06, 0.008)), patchMat);
    patch.position.set(px, py, pz);
    patch.rotation.z = rot;
    spine.add(patch);
  }

  // Arms: left frets the neck, right strums the sound hole.
  const strumArm = new THREE.Group();
  strumArm.name = "beggar-strum-arm";
  strumArm.position.set(0.19, 0.42, 0.02);
  const strumSleeve = new THREE.Mesh(geometry("beggar-sleeve", () => new THREE.CylinderGeometry(0.05, 0.045, 0.34, 8)), coatMat);
  strumSleeve.position.y = -0.17;
  const strumHand = new THREE.Mesh(
    geometry("person-hand-right", () => createHandGeometry(THREE, 1)),
    mats.skin
  );
  strumHand.position.y = -0.36;
  strumArm.add(strumSleeve, strumHand);
  strumArm.rotation.set(0.9, 0, -0.35);
  spine.add(strumArm);

  const fretArm = new THREE.Group();
  fretArm.position.set(-0.2, 0.42, -0.06);
  const fretSleeve = new THREE.Mesh(geometry("beggar-sleeve", () => new THREE.CylinderGeometry(0.05, 0.045, 0.34, 8)), coatMat);
  fretSleeve.position.y = -0.17;
  const fretHand = new THREE.Mesh(
    geometry("person-hand-left", () => createHandGeometry(THREE, -1)),
    mats.skin
  );
  fretHand.position.y = -0.36;
  fretArm.add(fretSleeve, fretHand);
  fretArm.rotation.set(1.05, 0, 0.55);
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
        strumArm.rotation.x = 0.9;
        head.rotation.z = 0;
        return;
      }
      const strum = Math.sin(simTime * 2.4);
      strumArm.rotation.x = 0.9 + strum * 0.16;
      strumHand.rotation.z = strum * 0.2;
      head.rotation.z = Math.sin(simTime * 1.2) * 0.04;
      spine.rotation.z = Math.sin(simTime * 0.6) * 0.012;
    }
  };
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
