// Brooklyn residents, patrolling pedestrians, dogs, ambient smoke, and the
// third-person player avatar. People use stylized faces and tapered limbs.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { buildPatrolObstacles, createPatrolStates, stepPatrolStates } from "../patrol.js";
import { hash01, mutedRgb, rgbToHex, sharedGeometry } from "./brooklyn-common.js";

export const SMOKER_CYCLE_SECONDS = 6.4;

/**
 * Deterministic cigarette-lift cycle. Writes into `out` when provided so the
 * render loop can reuse one object (zero per-frame allocation).
 */
export function getSmokerPose(simTime, out = null) {
  const raw = Number.isFinite(simTime) ? simTime : 0;
  const t = (((raw % SMOKER_CYCLE_SECONDS) + SMOKER_CYCLE_SECONDS) % SMOKER_CYCLE_SECONDS) / SMOKER_CYCLE_SECONDS;
  let lift = 0;
  if (t > 0.28 && t < 0.42) lift = (t - 0.28) / 0.14;
  else if (t >= 0.42 && t <= 0.58) lift = 1;
  else if (t > 0.58 && t < 0.72) lift = 1 - (t - 0.58) / 0.14;
  const eased = lift * lift * (3 - 2 * lift);
  const pose = out || {};
  pose.t = t;
  pose.shoulder = 0.9 * eased;
  pose.elbow = 1.55 * eased;
  pose.puff = t > 0.44 && t < 0.7 ? Math.sin(((t - 0.44) / 0.26) * Math.PI) : 0;
  return pose;
}

function createPersonMesh(THREE, person, shared = {}) {
  const group = new THREE.Group();
  const h = person.height || 1.72;
  group.scale.setScalar(h / 1.72);
  const geometry = (key, factory) => sharedGeometry(shared, key, factory);

  const skinColor = rgbToHex(person.skin, 0xc89a78);
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinColor,
    roughness: 0.78,
    metalness: 0,
    envMapIntensity: 0.25
  });
  const headMat = shared.faceTexture
    ? new THREE.MeshStandardMaterial({
        color: skinColor,
        map: shared.faceTexture,
        roughness: 0.8,
        metalness: 0,
        envMapIntensity: 0.2
      })
    : skinMat;
  const hairMat = new THREE.MeshStandardMaterial({
    color: mutedRgb(person.hair, 0x3b2c24, { saturation: 0.7 }),
    roughness: 0.92,
    metalness: 0
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: mutedRgb(person.shirt, 0x5c6e7f, { saturation: 0.52, value: 0.9 }),
    roughness: 0.92,
    metalness: 0,
    envMapIntensity: 0.22
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: mutedRgb(person.pants, 0x323a46, { saturation: 0.48, value: 0.9 }),
    roughness: 0.94,
    metalness: 0,
    envMapIntensity: 0.2
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: mutedRgb(person.shirt, 0x7a4a40, { saturation: 0.72, value: 0.76 }),
    roughness: 0.9,
    metalness: 0
  });
  const shoeMat = shared.shoeMaterial || new THREE.MeshStandardMaterial({ color: 0x241f1b, roughness: 0.62, metalness: 0.05 });

  function buildLeg(side) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.085, 0.86, 0);
    const trouser = new THREE.Mesh(
      geometry("person-leg", () => new THREE.CylinderGeometry(0.078, 0.052, 0.78, 8)),
      pantsMat
    );
    trouser.position.y = -0.39;
    const shoe = new THREE.Mesh(
      geometry("person-shoe", () => new THREE.BoxGeometry(0.14, 0.08, 0.25)),
      shoeMat
    );
    shoe.position.set(0, -0.82, -0.045);
    trouser.castShadow = true;
    leg.add(trouser, shoe);
    return leg;
  }

  // Two-segment arm: shoulder swing plus an elbow the smoker can fold.
  function buildArm(side) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.205, 1.35, 0);
    const sleeve = new THREE.Mesh(
      geometry("person-arm", () => new THREE.CylinderGeometry(0.068, 0.054, 0.3, 8)),
      shirtMat
    );
    sleeve.position.y = -0.15;
    const elbow = new THREE.Group();
    elbow.position.y = -0.3;
    const forearm = new THREE.Mesh(
      geometry("person-forearm", () => new THREE.CylinderGeometry(0.052, 0.044, 0.28, 8)),
      shirtMat
    );
    forearm.position.y = -0.14;
    const hand = new THREE.Mesh(
      geometry("person-hand", () => new THREE.SphereGeometry(0.055, 8, 6)),
      skinMat
    );
    hand.position.y = -0.3;
    sleeve.castShadow = true;
    elbow.add(forearm, hand);
    arm.add(sleeve, elbow);
    arm.rotation.z = -side * 0.055;
    return { group: arm, elbow, hand };
  }

  const leftLegRig = buildLeg(-1);
  const rightLegRig = buildLeg(1);
  const leftArmRig = buildArm(-1);
  const rightArmRig = buildArm(1);
  const leftLeg = leftLegRig;
  const rightLeg = rightLegRig;
  const leftArm = leftArmRig.group;
  const rightArm = rightArmRig.group;

  const torso = new THREE.Mesh(
    geometry("person-torso", () => {
      const profile = [
        new THREE.Vector2(0.0, 0),
        new THREE.Vector2(0.165, 0),
        new THREE.Vector2(0.19, 0.08),
        new THREE.Vector2(0.168, 0.22),
        new THREE.Vector2(0.185, 0.36),
        new THREE.Vector2(0.21, 0.47),
        new THREE.Vector2(0.185, 0.52),
        new THREE.Vector2(0.12, 0.555),
        new THREE.Vector2(0.055, 0.57),
        new THREE.Vector2(0.0, 0.575)
      ];
      const geo = new THREE.LatheGeometry(profile, 12);
      geo.scale(1, 1, 0.62);
      return geo;
    }),
    shirtMat
  );
  torso.position.y = 0.84;
  torso.castShadow = true;

  const belt = new THREE.Mesh(
    geometry("person-belt", () => new THREE.BoxGeometry(0.31, 0.04, 0.235)),
    accentMat
  );
  belt.position.y = 0.9;

  const neck = new THREE.Mesh(
    geometry("person-neck", () => new THREE.CylinderGeometry(0.055, 0.06, 0.1, 8)),
    skinMat
  );
  neck.position.y = 1.43;

  const head = new THREE.Mesh(
    geometry("person-head", () => {
      const geo = new THREE.SphereGeometry(0.13, 12, 10);
      geo.scale(1, 1.08, 0.95);
      return geo;
    }),
    headMat
  );
  head.position.y = 1.56;
  head.castShadow = true;

  const hair = new THREE.Mesh(
    geometry("person-hair", () => {
      const geo = new THREE.SphereGeometry(0.138, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
      geo.scale(1.01, 1.08, 1.0);
      return geo;
    }),
    hairMat
  );
  hair.position.set(0, 1.565, 0.012);
  hair.rotation.x = 0.24;

  const collar = new THREE.Mesh(
    geometry("person-collar", () => new THREE.TorusGeometry(0.088, 0.018, 6, 10)),
    accentMat
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.415;

  // Rounded shoulders and a soft layered jacket hem keep the silhouette from
  // reading as stacked boxes.
  const shoulders = new THREE.Group();
  for (const side of [-1, 1]) {
    const pad = new THREE.Mesh(
      geometry("person-shoulder", () => new THREE.SphereGeometry(0.075, 8, 6)),
      shirtMat
    );
    pad.position.set(side * 0.165, 1.345, 0);
    pad.scale.set(1, 0.72, 0.82);
    shoulders.add(pad);
  }
  const coatHem = new THREE.Mesh(
    geometry("person-coat-hem", () => new THREE.CylinderGeometry(0.175, 0.205, 0.14, 12, 1, true)),
    accentMat
  );
  coatHem.position.y = 0.84;

  group.add(leftLeg, rightLeg, leftArm, rightArm, torso, belt, neck, head, hair, collar, shoulders, coatHem);

  // Lapels / scarf / apron / bag add silhouette contrast without extra colliders.
  for (const side of [-1, 1]) {
    const lapel = new THREE.Mesh(
      geometry("person-lapel", () => new THREE.BoxGeometry(0.042, 0.16, 0.012)),
      accentMat
    );
    lapel.position.set(side * 0.045, 1.24, -0.114);
    lapel.rotation.z = side * -0.22;
    group.add(lapel);
  }
  if (person.apron) {
    const apron = new THREE.Mesh(
      geometry("person-apron", () => new THREE.BoxGeometry(0.34, 0.42, 0.02)),
      accentMat
    );
    apron.position.set(0, 0.96, -0.142);
    group.add(apron);
  }
  if (person.bag) {
    const bag = new THREE.Mesh(
      geometry("person-bag", () => new THREE.BoxGeometry(0.13, 0.24, 0.22)),
      accentMat
    );
    bag.position.set(0.275, 0.94, 0.02);
    const strap = new THREE.Mesh(
      geometry("person-strap", () => new THREE.BoxGeometry(0.03, 0.42, 0.02)),
      accentMat
    );
    strap.position.set(0.235, 1.2, 0.02);
    strap.rotation.z = -0.18;
    group.add(bag, strap);
  }

  // Deterministic headwear: brimmed hat, beanie, or bare hair.
  const seedX = Math.round((person.position?.[0] || 0) * 100);
  const seedZ = Math.round((person.position?.[2] || 0) * 100);
  const hatRoll = hash01(73, seedX, seedZ);
  if (person.hat && hatRoll > 0.42) {
    const hatMat = new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.9, metalness: 0.02 });
    const brim = new THREE.Mesh(
      geometry("person-hat-brim", () => new THREE.CylinderGeometry(0.2, 0.2, 0.022, 12)),
      hatMat
    );
    brim.position.y = 1.63;
    const crown = new THREE.Mesh(
      geometry("person-hat-crown", () => new THREE.CylinderGeometry(0.12, 0.135, 0.11, 10)),
      hatMat
    );
    crown.position.y = 1.695;
    group.add(brim, crown);
  } else if (person.hat || hatRoll > 0.86) {
    const beanieMat = new THREE.MeshStandardMaterial({ color: mutedRgb(person.hair, 0x4a4f56, { saturation: 0.7, value: 0.8 }), roughness: 0.95 });
    const cap = new THREE.Mesh(
      geometry("person-beanie", () => new THREE.SphereGeometry(0.14, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)),
      beanieMat
    );
    cap.position.y = 1.57;
    const band = new THREE.Mesh(
      geometry("person-beanie-band", () => new THREE.CylinderGeometry(0.143, 0.143, 0.05, 10)),
      beanieMat
    );
    band.position.y = 1.59;
    group.add(cap, band);
  }

  // Cigarette with a warm ember tip held in the right hand.
  if (person.smoker) {
    const emberMat = new THREE.MeshStandardMaterial({ color: 0xff8a4a, emissive: 0xff5a24, emissiveIntensity: 1.4, roughness: 0.5 });
    const paperMat = new THREE.MeshStandardMaterial({ color: 0xe9e4d6, roughness: 0.82 });
    const cigarette = new THREE.Mesh(
      geometry("person-cigarette", () => new THREE.CylinderGeometry(0.008, 0.008, 0.11, 6)),
      paperMat
    );
    cigarette.position.set(0, -0.34, -0.06);
    cigarette.rotation.x = -0.9;
    cigarette.name = "person-cigarette";
    const ember = new THREE.Mesh(
      geometry("person-ember", () => new THREE.SphereGeometry(0.014, 6, 5)),
      emberMat
    );
    ember.position.set(0, -0.375, -0.105);
    rightArmRig.elbow.add(cigarette, ember);
  }

  // Sculpted beard matching the hair tone.
  if (person.beard) {
    const beard = new THREE.Mesh(
      geometry("person-beard", () => {
        const geo = new THREE.SphereGeometry(0.09, 10, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.4);
        geo.scale(1, 1.05, 0.72);
        return geo;
      }),
      hairMat
    );
    beard.position.set(0, 1.49, -0.075);
    beard.name = "person-beard";
    const moustache = new THREE.Mesh(
      geometry("person-moustache", () => new THREE.BoxGeometry(0.07, 0.018, 0.02)),
      hairMat
    );
    moustache.position.set(0, 1.535, -0.118);
    group.add(beard, moustache);
  }

  // Classic 1984 midi dress: skirt, sleeves, soft collar, belt, and a bun.
  if (person.dress) {
    const dressMat = new THREE.MeshStandardMaterial({
      color: mutedRgb(person.shirt, 0x8a5a62, { saturation: 0.62, value: 0.82 }),
      roughness: 0.9,
      metalness: 0
    });
    const skirt = new THREE.Mesh(
      geometry("person-dress-skirt", () => new THREE.CylinderGeometry(0.17, 0.3, 0.82, 14, 1, true)),
      dressMat
    );
    skirt.position.y = 0.5;
    skirt.name = "person-dress-skirt";
    const beltSash = new THREE.Mesh(
      geometry("person-dress-belt", () => new THREE.CylinderGeometry(0.178, 0.178, 0.05, 14)),
      accentMat
    );
    beltSash.position.y = 0.9;
    const bun = new THREE.Mesh(
      geometry("person-bun", () => new THREE.SphereGeometry(0.075, 8, 6)),
      hairMat
    );
    bun.position.set(0, 1.6, 0.105);
    group.add(skirt, beltSash, bun);
  }

  if (shared.contactShadowMaterial && shared.contactShadowGeometry) {
    const shadow = new THREE.Mesh(shared.contactShadowGeometry, shared.contactShadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.006;
    shadow.scale.set(0.72, 0.5, 1);
    group.add(shadow);
  }

  return {
    group,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    leftElbow: leftArmRig.elbow,
    rightElbow: rightArmRig.elbow,
    rightHand: rightArmRig.hand,
    torso,
    head
  };
}

/**
 * Seated bench reader: bent legs, grounded shoes, a coffee cup in one hand and
 * a folded newspaper in the other. Local origin sits on the bench seat.
 */
function createSeatedReader(THREE, shared) {
  const group = new THREE.Group();
  const geometry = (key, factory) => sharedGeometry(shared, key, factory);
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xb98a63, roughness: 0.78 });
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x46545f, roughness: 0.9, envMapIntensity: 0.2 });
  const trouserMat = new THREE.MeshStandardMaterial({ color: 0x2d323a, roughness: 0.94 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x372a22, roughness: 0.92 });
  const shoeMat = shared.shoeMaterial || new THREE.MeshStandardMaterial({ color: 0x241f1b, roughness: 0.62 });
  const cupMat = new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.6 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x8a5a3c, roughness: 0.85 });
  const lidMat = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.5 });
  const paperMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d2, roughness: 0.95 });
  const inkMat = new THREE.MeshStandardMaterial({ color: 0x6a675e, roughness: 0.95 });

  const pelvis = new THREE.Mesh(geometry("reader-pelvis", () => new THREE.BoxGeometry(0.3, 0.14, 0.26)), trouserMat);
  pelvis.position.set(0, 0.05, 0);
  const torso = new THREE.Mesh(geometry("reader-torso", () => new THREE.CylinderGeometry(0.16, 0.19, 0.42, 10)), coatMat);
  torso.position.set(0, 0.34, 0);
  const neck = new THREE.Mesh(geometry("reader-neck", () => new THREE.CylinderGeometry(0.05, 0.055, 0.09, 8)), skinMat);
  neck.position.set(0, 0.575, 0);
  const head = new THREE.Mesh(geometry("reader-head", () => new THREE.SphereGeometry(0.125, 12, 10)), skinMat);
  head.position.set(0, 0.69, -0.01);
  const hair = new THREE.Mesh(
    geometry("reader-hair", () => {
      const geo = new THREE.SphereGeometry(0.133, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54);
      geo.scale(1.01, 1.05, 1.0);
      return geo;
    }),
    hairMat
  );
  hair.position.set(0, 0.7, 0.012);
  hair.rotation.x = 0.22;
  group.add(pelvis, torso, neck, head, hair);

  for (const side of [-1, 1]) {
    const thigh = new THREE.Mesh(geometry("reader-thigh", () => new THREE.BoxGeometry(0.13, 0.13, 0.36)), trouserMat);
    thigh.position.set(side * 0.09, 0.03, -0.18);
    const shin = new THREE.Mesh(geometry("reader-shin", () => new THREE.CylinderGeometry(0.055, 0.045, 0.4, 8)), trouserMat);
    shin.position.set(side * 0.09, -0.18, -0.35);
    const shoe = new THREE.Mesh(geometry("reader-shoe", () => new THREE.BoxGeometry(0.13, 0.07, 0.24)), shoeMat);
    shoe.position.set(side * 0.09, -0.41, -0.4);
    group.add(thigh, shin, shoe);
  }

  // Left arm rests the folded newspaper on the knee.
  const leftUpper = new THREE.Mesh(geometry("reader-arm", () => new THREE.CylinderGeometry(0.05, 0.045, 0.26, 8)), coatMat);
  leftUpper.position.set(-0.2, 0.4, -0.08);
  leftUpper.rotation.x = 0.75;
  leftUpper.rotation.z = 0.28;
  const leftFore = new THREE.Mesh(geometry("reader-forearm", () => new THREE.CylinderGeometry(0.04, 0.035, 0.24, 8)), coatMat);
  leftFore.position.set(-0.16, 0.26, -0.2);
  leftFore.rotation.x = 1.35;
  const leftHand = new THREE.Mesh(geometry("reader-hand", () => new THREE.SphereGeometry(0.045, 8, 6)), skinMat);
  leftHand.position.set(-0.13, 0.2, -0.27);
  group.add(leftUpper, leftFore, leftHand);

  // Right arm lifts the coffee cup near the chest.
  const rightUpper = new THREE.Mesh(geometry("reader-arm", () => new THREE.CylinderGeometry(0.05, 0.045, 0.26, 8)), coatMat);
  rightUpper.position.set(0.2, 0.42, -0.06);
  rightUpper.rotation.x = -0.55;
  rightUpper.rotation.z = -0.3;
  const rightFore = new THREE.Mesh(geometry("reader-forearm", () => new THREE.CylinderGeometry(0.04, 0.035, 0.22, 8)), coatMat);
  rightFore.position.set(0.17, 0.31, -0.16);
  rightFore.rotation.x = 1.5;
  const rightHand = new THREE.Mesh(geometry("reader-hand", () => new THREE.SphereGeometry(0.045, 8, 6)), skinMat);
  rightHand.position.set(0.15, 0.27, -0.2);
  group.add(rightUpper, rightFore, rightHand);

  const cup = new THREE.Mesh(geometry("reader-cup", () => new THREE.CylinderGeometry(0.032, 0.028, 0.085, 10)), cupMat);
  cup.position.set(0.15, 0.33, -0.22);
  cup.name = "reader-coffee-cup";
  const cupSleeve = new THREE.Mesh(geometry("reader-cup-sleeve", () => new THREE.CylinderGeometry(0.034, 0.034, 0.04, 10)), sleeveMat);
  cupSleeve.position.set(0.15, 0.33, -0.22);
  const cupLid = new THREE.Mesh(geometry("reader-cup-lid", () => new THREE.CylinderGeometry(0.034, 0.034, 0.014, 10)), lidMat);
  cupLid.position.set(0.15, 0.378, -0.22);
  group.add(cup, cupSleeve, cupLid);

  const paper = new THREE.Mesh(geometry("reader-paper", () => new THREE.BoxGeometry(0.2, 0.26, 0.012)), paperMat);
  paper.position.set(-0.12, 0.16, -0.32);
  paper.rotation.set(0.5, 0.55, 0.12);
  paper.name = "reader-newspaper";
  const headline = new THREE.Mesh(geometry("reader-headline", () => new THREE.BoxGeometry(0.15, 0.03, 0.004)), inkMat);
  headline.position.set(-0.12, 0.2, -0.327);
  headline.rotation.set(0.5, 0.55, 0.12);
  group.add(paper, headline);

  if (shared.contactShadowMaterial && shared.contactShadowGeometry) {
    const shadow = new THREE.Mesh(shared.contactShadowGeometry, shared.contactShadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, -0.455, -0.2);
    shadow.scale.set(0.8, 0.55, 1);
    group.add(shadow);
  }

  return {
    group,
    torso,
    update(simTime, reducedMotion) {
      if (reducedMotion) return;
      torso.rotation.x = Math.sin(simTime * 1.4) * 0.012;
      head.rotation.y = Math.sin(simTime * 0.35) * 0.08;
    }
  };
}

export function buildActors({
  THREE,
  parent,
  scene,
  data,
  streetSurfaceY,
  contactShadowMaterial,
  contactShadowGeometry,
  faceTex = null,
  softParticleTex = null
}) {
  const personShared = {
    geometryCache: new Map(),
    contactShadowMaterial,
    contactShadowGeometry,
    faceTexture: faceTex,
    shoeMaterial: new THREE.MeshStandardMaterial({ color: 0x241f1b, roughness: 0.62, metalness: 0.05 })
  };
  const staticPeople = (data.people || []).filter(p => !p.patrol);
  const staticRigs = [];
  const smokerRigs = [];
  const eligible = [];
  for (let i = 0; i < staticPeople.length; i += 1) if (!staticPeople[i].smoker) eligible.push(i);
  const beardIndex = eligible.length > 0 ? eligible[0] : -1;
  const dressIndex = eligible.length > 1 ? eligible[eligible.length - 1] : -1;
  for (let i = 0; i < staticPeople.length; i += 1) {
    const p = staticPeople[i];
    // Enrich existing residents instead of adding clutter: one gets a beard,
    // another a period dress. Both keep their original anchors.
    const styled = { ...p };
    if (i === beardIndex) styled.beard = true;
    if (i === dressIndex) styled.dress = true;
    const rig = createPersonMesh(THREE, styled, personShared);
    rig.group.position.set(p.position[0], p.position[1] || streetSurfaceY(p.position[0]), p.position[2]);
    rig.group.rotation.y = p.position[0] < 0 ? -Math.PI / 2 : Math.PI / 2;
    parent.add(rig.group);
    staticRigs.push({ rig, phase: i * 1.37 });
    if (p.smoker) smokerRigs.push({ rig, anchor: p, phase: i * 0.9 });
  }

  // Seated coffee & newspaper reader on the first bench (slot beside the centre).
  const benches = (data.streetFurniture || []).filter(item => item.type === "bench");
  const readerBench = benches[0] || null;
  let seatedReader = null;
  if (readerBench) {
    seatedReader = createSeatedReader(THREE, personShared);
    const face = readerBench.facing === -1 ? -1 : 1;
    seatedReader.group.position.set(
      readerBench.position[0] + face * 0.1,
      0.62,
      readerBench.position[2] + 0.34
    );
    seatedReader.group.rotation.y = face === -1 ? Math.PI / 2 : -Math.PI / 2;
    parent.add(seatedReader.group);
  }

  // Pooled cigarette puff sprites synchronized with the first smoker's arm.
  const puffCount = 3;
  const puffSprites = [];
  const puffAnchors = [];
  for (let i = 0; i < puffCount; i += 1) {
    const puffMat = new THREE.SpriteMaterial({
      map: softParticleTex,
      color: 0xd8d2c4,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const sprite = new THREE.Sprite(puffMat);
    sprite.visible = false;
    parent.add(sprite);
    puffSprites.push(sprite);
  }
  const leadSmoker = smokerRigs[0] || null;
  if (leadSmoker) {
    puffAnchors.push(
      leadSmoker.anchor.position[0] + 0.18,
      (leadSmoker.anchor.position[1] || 0) + 1.42,
      leadSmoker.anchor.position[2] - 0.16
    );
  }

  const patrolObstacles = buildPatrolObstacles(data);
  const patrolPeople = createPatrolStates((data.people || []).filter(p => p.patrol), data);
  const patrolRigs = patrolPeople.map(p => {
    const rig = createPersonMesh(THREE, p, personShared);
    rig.group.position.set(p.currentX, streetSurfaceY(p.currentX), p.currentZ);
    rig.group.rotation.y = (p.yaw ?? 0) + Math.PI;
    parent.add(rig.group);
    return rig;
  });

  for (const animal of data.animals || []) {
    if (animal.type !== "dog") continue;
    const dGroup = new THREE.Group();
    dGroup.position.set(animal.position[0], streetSurfaceY(animal.position[0]), animal.position[2]);
    const coat = new THREE.MeshStandardMaterial({ color: rgbToHex(animal.coat, 0x855b3d), roughness: 0.9 });
    const collar = new THREE.MeshStandardMaterial({ color: rgbToHex(animal.collar, 0x9d342b), roughness: 0.5 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.62), coat);
    body.position.y = 0.34;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.26), coat);
    head.position.set(0, 0.48, -0.34);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.08), collar);
    band.position.set(0, 0.41, -0.22);
    const paws = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.42), coat);
    paws.position.set(0, 0.1, 0.02);
    const dogShadow = new THREE.Mesh(contactShadowGeometry, contactShadowMaterial);
    dogShadow.rotation.x = -Math.PI / 2;
    dogShadow.position.y = 0.005;
    dogShadow.scale.set(0.7, 0.9, 1);
    dGroup.add(body, head, band, paws, dogShadow);
    parent.add(dGroup);
  }

  // Ambient smoke particles
  const smokeEmitters = Array.isArray(data.smokeEmitters) ? data.smokeEmitters : [];
  const smokePoints = [];
  for (const em of smokeEmitters) {
    const count = Math.min(8, em.count || 6);
    for (let i = 0; i < count; i += 1) {
      smokePoints.push({
        origin: em.origin || [0, 1.6, 0],
        phase: (i / count) * Math.PI * 2,
        speed: em.speed || 0.3,
        height: em.height || 1.7
      });
    }
  }
  const smokeGeo = new THREE.BufferGeometry();
  const smokeArr = new Float32Array(Math.max(1, smokePoints.length) * 3);
  smokeGeo.setAttribute("position", new THREE.BufferAttribute(smokeArr, 3));
  const smokeMat = new THREE.PointsMaterial({
    map: softParticleTex,
    color: 0xc4c0b6,
    size: 0.4,
    transparent: true,
    opacity: 0.08,
    depthWrite: false
  });
  const smokeMesh = new THREE.Points(smokeGeo, smokeMat);
  smokeMesh.visible = smokePoints.length > 0;
  parent.add(smokeMesh);

  // Player avatar indicator (visible only in third-person camera mode)
  const playerAvatar = createPersonMesh(THREE, { height: 1.72, shirt: [64, 128, 120], pants: [46, 52, 60] }, personShared);
  playerAvatar.group.visible = false;
  scene.add(playerAvatar.group);
  const smokerPoseScratch = {};

  return {
    patrolPeople,
    playerAvatar,
    step({ eyePos, dt, clockHour, simTime, reducedMotion, mode }) {
      if (mode !== "exterior") return;
      stepPatrolStates(patrolPeople, patrolObstacles, eyePos, dt, clockHour);
      for (let i = 0; i < patrolPeople.length; i += 1) {
        const p = patrolPeople[i];
        const rig = patrolRigs[i];
        rig.group.position.set(p.currentX, streetSurfaceY(p.currentX), p.currentZ);
        rig.group.rotation.y = (p.yaw ?? 0) + Math.PI;
        const walkAmt = p.resting || p.offDuty || reducedMotion ? 0 : Math.min(1, Math.max(0, p.walkIntensity ?? 1));
        const swing = Math.sin(simTime * 5.4 + i) * 0.34 * walkAmt;
        rig.leftLeg.rotation.x = swing;
        rig.rightLeg.rotation.x = -swing;
        rig.leftArm.rotation.x = -swing * 0.7;
        rig.rightArm.rotation.x = swing * 0.7;
      }
      // Idle breathing keeps the standing cast alive without any new objects.
      for (let i = 0; i < staticRigs.length; i += 1) {
        const entry = staticRigs[i];
        const breathe = reducedMotion ? 0 : Math.sin(simTime * 1.5 + entry.phase) * 0.008;
        entry.rig.torso.scale.y = 1 + breathe;
      }
      let leadPuff = 0;
      for (let i = 0; i < smokerRigs.length; i += 1) {
        const entry = smokerRigs[i];
        const pose = getSmokerPose(reducedMotion ? 0 : simTime + entry.phase, smokerPoseScratch);
        entry.rig.rightArm.rotation.x = pose.shoulder;
        entry.rig.rightElbow.rotation.x = pose.elbow;
        if (i === 0) leadPuff = pose.puff;
      }
      if (leadSmoker) {
        for (let i = 0; i < puffSprites.length; i += 1) {
          const sprite = puffSprites[i];
          const amount = leadPuff * (1 - i / puffSprites.length);
          sprite.visible = amount > 0.02;
          if (!sprite.visible) continue;
          sprite.material.opacity = amount * 0.32;
          sprite.position.set(
            puffAnchors[0] + Math.sin(simTime * 1.7 + i) * 0.03,
            puffAnchors[1] + i * 0.09 + amount * 0.12,
            puffAnchors[2] - i * 0.03
          );
          const scale = 0.14 + i * 0.05 + amount * 0.08;
          sprite.scale.set(scale, scale, 1);
        }
      }
      seatedReader?.update(simTime, reducedMotion);
    },
    updateSmoke(simTime, reducedMotion, mode) {
      const visible = mode === "exterior" && smokePoints.length > 0;
      smokeMesh.visible = visible;
      if (!visible) return;
      const speedMul = reducedMotion ? 0.15 : 1.0;
      const arr = smokeGeo.attributes.position.array;
      for (let i = 0; i < smokePoints.length; i += 1) {
        const sp = smokePoints[i];
        const t = ((simTime * sp.speed * speedMul + sp.phase) % 1);
        arr[i * 3] = sp.origin[0] + Math.sin(simTime + sp.phase) * 0.08 * t;
        arr[i * 3 + 1] = sp.origin[1] + t * sp.height * 0.7;
        arr[i * 3 + 2] = sp.origin[2] + Math.cos(simTime * 0.9 + sp.phase) * 0.08 * t;
      }
      smokeGeo.attributes.position.needsUpdate = true;
    },
    setAtmosphere(atmo) {
      // Smoke stays pale and low-opacity by day so it never reads as a dark speck.
      smokeMat.color.setHex(atmo.nightAmount > 0.55 ? 0xd8d2c4 : 0xd8d5cc);
      smokeMat.opacity = 0.05 + atmo.nightAmount * 0.22;
    }
  };
}
