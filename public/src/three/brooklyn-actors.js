// Brooklyn residents, patrolling pedestrians, dogs, ambient smoke, and the
// third-person player avatar. People use stylized faces and tapered limbs.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { buildPatrolObstacles, createPatrolStates, stepPatrolStates } from "../patrol.js";
import { hash01, mutedRgb, rgbToHex, sharedGeometry } from "./brooklyn-common.js";
import { createFamilyStrollerTrio, createSeatedReader } from "./brooklyn-cast-props.js";
import { createSeatedBeggar, createCrossingElder, findWallSpot } from "./brooklyn-cast-vignettes.js";
import {
  addHairStyle,
  addPacerDetails,
  addSoftNose,
  createHandGeometry,
  createHeadArchetypeGeometry,
  createPersonHeadMaterial,
  createShoeGeometry,
  createShoulderCapGeometry,
  getShoeMaterial,
  HEAD_ARCHETYPES,
  pickHeadArchetype
} from "./brooklyn-cast-looks.js";

export const SMOKER_CYCLE_SECONDS = 6.4;

/**
 * Purposeful idle facing for a stationary resident: always across the avenue
 * (perpendicular to the wall), either people-watching the street or turned to
 * the lit storefront window behind them. Never parallel to a blank wall.
 */
export function resolveStaticFacing(x, index = 0) {
  // This yaw feeds group.rotation.y, whose front is -z: the street side is
  // +PI/2 for the east sidewalk and -PI/2 for the west one.
  const towardStreet = x < 0 ? -Math.PI / 2 : Math.PI / 2;
  const variant = Math.abs(Math.floor(index)) % 4;
  if (variant === 3) return towardStreet + Math.PI;
  return towardStreet + (variant === 1 ? 0.32 : variant === 2 ? -0.32 : 0);
}

/**
 * Deterministic staggered head turns: every actor glances aside on its own
 * 4-9s period, holds 1.5-3.5s, then smoothly returns. Pure and allocation-free
 * with an `out` scratch; frozen completely under reduced motion.
 */
export function computeHeadTurn(simTime, seed = 0, reducedMotion = false, out = null) {
  const pose = out || { yaw: 0, pitch: 0 };
  if (reducedMotion) {
    pose.yaw = 0;
    pose.pitch = 0;
    return pose;
  }
  const s = Math.abs(Math.floor(seed)) || 0;
  const period = 4 + hash01(1201, s, 1) * 5;
  const hold = 1.5 + hash01(1211, s, 3) * 2;
  const ramp = 0.55;
  const window = ramp * 2 + hold;
  const cycle = Math.max(period, window + 1.1);
  const t = ((simTime % cycle) + hash01(1217, s, 5) * cycle) % cycle;
  if (t > window) {
    pose.yaw = 0;
    pose.pitch = 0;
    return pose;
  }
  let env = t < ramp ? t / ramp : t < ramp + hold ? 1 : 1 - (t - ramp - hold) / ramp;
  env = env * env * (3 - 2 * env);
  const dir = hash01(1223, s, 7) < 0.5 ? -1 : 1;
  const yaw = ((18 + hash01(1229, s, 9) * 18) * Math.PI) / 180;
  const pitch = ((hash01(1231, s, 11) * 2 - 1) * 5 * Math.PI) / 180;
  pose.yaw = dir * yaw * env;
  pose.pitch = pitch * env;
  return pose;
}

/**
 * Stride swing strictly derived from actual displacement. A walker pinned by a
 * curb, prop, or another walker (moved = 0) gets a perfectly still pose, while a
 * free walker gets the full stride amplitude.
 */
export function computeStrideSwing(strideDistance, moved, expectedStep, phaseOffset = 0) {
  if (!(moved > 1e-5)) return 0;
  const gait = expectedStep > 1e-6 ? Math.min(1, moved / expectedStep) : 1;
  return Math.sin(strideDistance * 7.2 + phaseOffset) * 0.34 * gait;
}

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
  // Stable per-person seed drives face variant, hair style, and headwear rolls.
  const seedX = Math.round((person.position?.[0] || 0) * 100);
  const seedZ = Math.round((person.position?.[2] || 0) * 100);
  const faceVariants = Array.isArray(shared.faceTextures) && shared.faceTextures.length > 0
    ? shared.faceTextures
    : (shared.faceTexture ? [shared.faceTexture] : []);
  const faceTexture = faceVariants.length > 0
    ? faceVariants[Math.floor(hash01(917, seedX, seedZ) * faceVariants.length) % faceVariants.length]
    : null;
  const headMat = createPersonHeadMaterial(THREE, skinColor, faceTexture);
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
  const shoeVariant = Math.floor(hash01(1301, seedX, seedZ) * 4) % 4;
  const shoeMaterial = shared.fadeable
    ? new THREE.MeshStandardMaterial({ color: 0x241f1b, roughness: 0.62, metalness: 0.05 })
    : getShoeMaterial(shared, THREE, shoeVariant);
  const headArchetype = pickHeadArchetype(seedX, seedZ, h);

  function buildLeg(side) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.085, 0.86, 0);
    const trouser = new THREE.Mesh(
      geometry("person-leg", () => {
        // Tapered leg with a calf swell: ankle 5cm, knee 6.6cm, thigh 8cm.
        const profile = [
          new THREE.Vector2(0.052, 0),
          new THREE.Vector2(0.048, 0.08),
          new THREE.Vector2(0.052, 0.18),
          new THREE.Vector2(0.062, 0.3),
          new THREE.Vector2(0.07, 0.45),
          new THREE.Vector2(0.078, 0.62),
          new THREE.Vector2(0.082, 0.74),
          new THREE.Vector2(0.075, 0.78)
        ];
        return new THREE.LatheGeometry(profile, 8);
      }),
      pantsMat
    );
    trouser.position.y = -0.78;
    const shoe = new THREE.Mesh(
      geometry(`person-shoe-${shoeVariant}`, () => createShoeGeometry(THREE, shoeVariant)),
      shoeMaterial
    );
    shoe.position.y = -0.86;
    trouser.castShadow = true;
    shoe.castShadow = true;
    shoe.name = "person-shoe";
    leg.add(trouser, shoe);
    return leg;
  }

  // Two-segment arm: shoulder swing plus an elbow the smoker can fold.
  function buildArm(side) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.15, 1.35, 0);
    const sleeve = new THREE.Mesh(
      geometry("person-arm", () => new THREE.CylinderGeometry(0.055, 0.052, 0.3, 8)),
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
    // Sculpted palm + fanned fingers + opposed thumb, merged into one draw call.
    const hand = new THREE.Mesh(
      geometry(side < 0 ? "person-hand-left" : "person-hand-right", () => createHandGeometry(THREE, side)),
      skinMat
    );
    hand.name = "person-hand";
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
        new THREE.Vector2(0.185, 0),
        new THREE.Vector2(0.195, 0.06),
        new THREE.Vector2(0.172, 0.16),
        new THREE.Vector2(0.158, 0.26),
        new THREE.Vector2(0.17, 0.34),
        new THREE.Vector2(0.195, 0.42),
        new THREE.Vector2(0.205, 0.47),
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
  torso.name = "person-torso";
  torso.castShadow = true;

  const belt = new THREE.Mesh(
    geometry("person-belt", () => {
      const geo = new THREE.CylinderGeometry(0.203, 0.203, 0.032, 12);
      geo.scale(1, 1, 0.635);
      return geo;
    }),
    accentMat
  );
  belt.name = "person-belt";
  belt.position.y = 0.9;

  const neck = new THREE.Mesh(
    geometry("person-neck", () => new THREE.CylinderGeometry(0.055, 0.06, 0.1, 8)),
    skinMat
  );
  neck.position.y = 1.43;

  const head = new THREE.Mesh(
    geometry(`person-head-${headArchetype}`, () => createHeadArchetypeGeometry(THREE, headArchetype)),
    headMat
  );
  head.position.y = 1.56;
  head.name = "person-head";
  head.userData.archetype = HEAD_ARCHETYPES[headArchetype]?.id || "round-child";
  head.userData.angular = Boolean(HEAD_ARCHETYPES[headArchetype]?.angular);
  head.castShadow = true;

  addSoftNose({ THREE, head, skinMat, geometry });

  addHairStyle({
    THREE,
    head,
    hairMat,
    hairStyle: person.hairStyle,
    geometry,
    fit: HEAD_ARCHETYPES[headArchetype]?.hairScale ?? 1
  });
  if (person.pacer) {
    addPacerDetails({
      THREE,
      head,
      hairMat,
      metalMat: shared.pacerMetalMaterial || new THREE.MeshStandardMaterial({ color: 0xd8b56a, metalness: 0.9, roughness: 0.3 }),
      geometry
    });
  }

  const collar = new THREE.Mesh(
    geometry("person-collar", () => new THREE.TorusGeometry(0.088, 0.018, 6, 10)),
    accentMat
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.415;

  // Sloped shoulder caps and a tailored coat hem keep the silhouette from
  // reading as stacked boxes or a bell skirt.
  const shoulders = new THREE.Group();
  for (const side of [-1, 1]) {
    const cap = new THREE.Mesh(
      geometry("person-shoulder-cap", () => createShoulderCapGeometry(THREE)),
      shirtMat
    );
    cap.position.set(side * 0.143, 1.345, 0);
    cap.name = "person-shoulder-cap";
    cap.castShadow = true;
    shoulders.add(cap);
  }
  const coatHem = new THREE.Mesh(
    geometry("person-coat-hem", () => {
      const geo = new THREE.CylinderGeometry(0.188, 0.168, 0.16, 12, 1, false);
      geo.scale(1, 1, 0.62);
      return geo;
    }),
    accentMat
  );
  coatHem.name = "person-coat-hem";
  coatHem.position.y = 0.8;

  group.add(leftLeg, rightLeg, leftArm, rightArm, torso, belt, neck, head, collar, shoulders, coatHem);

  // Scarf / apron / bag add silhouette contrast without extra colliders.
  if (person.apron) {
    // A thin curved shell hugging the torso instead of a flat chest slab.
    const apron = new THREE.Mesh(
      geometry("person-apron", () => {
        const geo = new THREE.CylinderGeometry(
          0.182, 0.198, 0.22, 10, 1, true,
          Math.PI - 0.6, 1.2
        );
        geo.scale(1, 1, 0.64);
        return geo;
      }),
      accentMat
    );
    // Waist apron below the belt, not a chest plate over the whole torso.
    apron.position.set(0, 0.93, 0);
    group.add(apron);
  }
  if (person.bag) {
    // Slim body-hugging crossbody satchel tucked cleanly behind the hip.
    const bagMat = shared.satchelMaterial || new THREE.MeshStandardMaterial({ color: 0x5b3c28, roughness: 0.72, metalness: 0.04 });
    const bag = new THREE.Mesh(
      geometry("person-satchel", () => new THREE.BoxGeometry(0.065, 0.19, 0.17)),
      bagMat
    );
    bag.position.set(0.165, 0.9, 0.075);
    const strap = new THREE.Mesh(
      geometry("person-strap", () => new THREE.BoxGeometry(0.022, 0.44, 0.018)),
      bagMat
    );
    strap.position.set(0.125, 1.15, 0.06);
    strap.rotation.z = -0.32;
    group.add(bag, strap);
  }

  // Deterministic headwear: brimmed hat, beanie, or bare hair.
  const hatRoll = hash01(73, seedX, seedZ);
  if (person.hat && hatRoll > 0.42) {
    const hatMat = new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.9, metalness: 0.02 });
    const brim = new THREE.Mesh(
      geometry("person-hat-brim", () => new THREE.CylinderGeometry(0.2, 0.2, 0.022, 12)),
      hatMat
    );
    brim.position.y = 0.07;
    const crown = new THREE.Mesh(
      geometry("person-hat-crown", () => new THREE.CylinderGeometry(0.12, 0.135, 0.11, 10)),
      hatMat
    );
    crown.position.y = 0.135;
    head.add(brim, crown);
  } else if (person.hat || hatRoll > 0.86) {
    const beanieMat = new THREE.MeshStandardMaterial({ color: mutedRgb(person.hair, 0x4a4f56, { saturation: 0.7, value: 0.8 }), roughness: 0.95 });
    const cap = new THREE.Mesh(
      geometry("person-beanie", () => new THREE.SphereGeometry(0.14, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)),
      beanieMat
    );
    cap.position.y = 0.01;
    const band = new THREE.Mesh(
      geometry("person-beanie-band", () => new THREE.CylinderGeometry(0.143, 0.143, 0.05, 10)),
      beanieMat
    );
    band.position.y = 0.03;
    head.add(cap, band);
  }

  // Crisp white cigarette cylinder with filter band and glowing ember mounted
  // as a child of the cigarette mesh so the tip can never float detached.
  let emberMesh = null;
  if (person.smoker) {
    const emberMat = new THREE.MeshStandardMaterial({ color: 0xff9254, emissive: 0xff5a1f, emissiveIntensity: 1.6, roughness: 0.45 });
    const paperMat = new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.78 });
    const filterMat = new THREE.MeshStandardMaterial({ color: 0xc9965c, roughness: 0.85 });
    const cigarette = new THREE.Mesh(
      geometry("person-cigarette", () => new THREE.CylinderGeometry(0.0075, 0.0075, 0.095, 8)),
      paperMat
    );
    cigarette.position.set(0, -0.295, -0.048);
    cigarette.rotation.x = -1.05;
    cigarette.name = "person-cigarette";

    const filter = new THREE.Mesh(
      geometry("person-cigarette-filter", () => new THREE.CylinderGeometry(0.0078, 0.0078, 0.026, 8)),
      filterMat
    );
    filter.position.set(0, -0.035, 0);
    cigarette.add(filter);

    const ember = new THREE.Mesh(
      geometry("person-ember", () => new THREE.SphereGeometry(0.0095, 6, 5)),
      emberMat
    );
    ember.position.set(0, 0.05, 0);
    ember.name = "person-ember";
    cigarette.add(ember);
    emberMesh = ember;
    rightArmRig.elbow.add(cigarette);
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
    beard.position.set(0, -0.07, -0.075);
    beard.name = "person-beard";
    const moustache = new THREE.Mesh(
      geometry("person-moustache", () => new THREE.BoxGeometry(0.07, 0.018, 0.02)),
      hairMat
    );
    moustache.position.set(0, -0.025, -0.118);
    head.add(beard, moustache);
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
    bun.position.set(0, 0.04, 0.105);
    head.add(bun);
    group.add(skirt, beltSash);
  }

  if (shared.contactShadowMaterial && shared.contactShadowGeometry) {
    const shadow = new THREE.Mesh(shared.contactShadowGeometry, shared.contactShadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.006;
    shadow.scale.set(0.72, 0.5, 1);
    group.add(shadow);
  }

  // Horizon walkers fade at the street boundary instead of popping. Transparent
  // is enabled once at build time so per-frame opacity edits never recompile.
  const fadeMaterials = [];
  if (shared.fadeable) {
    group.traverse(object => {
      if (!object.material) return;
      for (const mat of Array.isArray(object.material) ? object.material : [object.material]) {
        if (!mat || mat === shared.contactShadowMaterial || fadeMaterials.includes(mat)) continue;
        mat.transparent = true;
        fadeMaterials.push(mat);
      }
    });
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
    ember: emberMesh,
    torso,
    head,
    setFade(value) {
      if (fadeMaterials.length === 0) return;
      const opacity = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 1));
      group.visible = opacity > 0.02;
      for (const mat of fadeMaterials) mat.opacity = opacity;
    }
  };
}

/**
 * Standing residents near a brownstone stoop must stand ON the tread, not sink
 * inside it. Mirrors the three stepped trim slabs built in brooklyn-architecture.
 */
export function resolveStoopSurfaceY(x, z, data, baseY = 0) {
  const buildings = data?.buildings || [];
  const homes = data?.homes || [];
  let best = Number.isFinite(baseY) ? baseY : 0;
  for (const home of homes) {
    const building = buildings.find(candidate => candidate.id === home.buildingId);
    if (!building || building.type !== "brownstone") continue;
    const doorZ = Number.isFinite(home.doorCenterZ) ? home.doorCenterZ : null;
    if (doorZ === null) continue;
    if (Math.abs(z - doorZ) > (home.doorwayWidth || 1.45) / 2 + 0.35) continue;
    const faceX = building.position[0] + (building.side === "left" ? 1 : -1) * building.size[0] / 2;
    const dir = building.side === "left" ? 1 : -1;
    const treads = [
      { offset: 0.375, halfWidth: 0.375, top: 0.35 },
      { offset: 0.25, halfWidth: 0.25, top: 0.52 },
      { offset: 0.15, halfWidth: 0.15, top: 0.69 }
    ];
    for (const tread of treads) {
      const center = faceX + dir * tread.offset;
      if (Math.abs(x - center) <= tread.halfWidth && tread.top > best) best = tread.top;
    }
  }
  return best;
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
  faceTextures = null,
  softParticleTex = null,
  disposables = null,
  includeHeroVignettes = true
}) {
  const personShared = {
    geometryCache: new Map(),
    contactShadowMaterial,
    contactShadowGeometry,
    faceTexture: faceTex,
    faceTextures: Array.isArray(faceTextures) && faceTextures.length > 0 ? faceTextures : (faceTex ? [faceTex] : []),
    shoeMaterial: new THREE.MeshStandardMaterial({ color: 0x241f1b, roughness: 0.62, metalness: 0.05 }),
    satchelMaterial: new THREE.MeshStandardMaterial({ color: 0x5b3c28, roughness: 0.72, metalness: 0.04 }),
    pacerMetalMaterial: new THREE.MeshStandardMaterial({ color: 0xd8b56a, metalness: 0.9, roughness: 0.3 })
  };
  // Prime the shared shoe-material palette once so per-rig shallow copies all
  // reference the same four cached materials.
  getShoeMaterial(personShared, THREE, 0);
  // Cycled silhouettes guarantee a visibly diverse cast: rich curls, a clean
  // bald scalp, and several long loose manes among the short cuts.
  const STATIC_HAIR_STYLES = ["long", "short", "curly", "short", "long", "bald", "short", "long", "short", "long", "curly", "short", "bald", "long", "short", "short"];
  const staticPeople = (data.people || []).filter(p => !p.patrol && (includeHeroVignettes || !p.smoker));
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
    styled.hairStyle = p.hairStyle || STATIC_HAIR_STYLES[i % STATIC_HAIR_STYLES.length];
    const rig = createPersonMesh(THREE, styled, personShared);
    const standY = p.position[1] || streetSurfaceY(p.position[0]);
    rig.group.position.set(p.position[0], resolveStoopSurfaceY(p.position[0], p.position[2], data, standY), p.position[2]);
    rig.group.rotation.y = resolveStaticFacing(p.position[0], i);
    parent.add(rig.group);
    staticRigs.push({ rig, phase: i * 1.37 });
    if (p.smoker) smokerRigs.push({ rig, anchor: p, phase: i * 0.9 });
  }

  // Seated cross-legged coffee & broadsheet reader on the first bench (top slat y = 0.645m).
  const benches = (data.streetFurniture || []).filter(item => item.type === "bench");
  const readerBench = benches[0] || null;
  let seatedReader = null;
  if (includeHeroVignettes && readerBench) {
    seatedReader = createSeatedReader(THREE, personShared, disposables);
    const face = readerBench.facing === -1 ? -1 : 1;
    seatedReader.group.position.set(
      readerBench.position[0] + face * 0.12,
      0.645,
      readerBench.position[2] + 0.12
    );
    seatedReader.group.rotation.y = face === -1 ? Math.PI / 2 : -Math.PI / 2;
    parent.add(seatedReader.group);
  }

  // Modest 1984 family trio ahead of spawn on the clear east sidewalk, between
  // the crossing and the tree so the player meets them on the first walk.
  const familyTrio = includeHeroVignettes && data.id !== "greenpoint-1984"
    ? createFamilyStrollerTrio(THREE, personShared, { x: 5.82, centerZ: 9.75, groundY: 0.18, facingStreet: -1, heading: Math.PI })
    : null;
  if (familyTrio) parent.add(familyTrio.group);

  // Pooled cigarette puff sprites emitted directly from the live ember tip.
  const leadSmoker = smokerRigs[0] || null;
  const puffCount = leadSmoker ? 3 : 0;
  const puffSprites = [];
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
  const smokeTipScratch = new THREE.Vector3();

  const patrolObstacles = buildPatrolObstacles(data);

  // Seated musician against a clear stretch of brick wall. He owns a patrol
  // obstacle footprint so walkers steer around him instead of clipping through.
  let beggar = null;
  if (includeHeroVignettes) {
    const beggarSpot = findWallSpot({
      doorways: patrolObstacles.doorways,
      props: patrolObstacles.props,
      street: data.street,
      movementBounds: data.movementBounds,
      crosswalkZ: data.street?.crosswalkAt,
      preferredZ: -31,
      side: -1
    });
    beggar = createSeatedBeggar(THREE, personShared, {
      x: beggarSpot.x,
      z: beggarSpot.z,
      groundY: streetSurfaceY(beggarSpot.x),
      rotationY: beggarSpot.side < 0 ? -Math.PI / 2 : Math.PI / 2
    });
    parent.add(beggar.group);
    patrolObstacles.props.push({
      kind: "beggar",
      minX: beggarSpot.x - 0.4,
      maxX: beggarSpot.x + 0.4,
      minZ: beggarSpot.z - 0.8,
      maxZ: beggarSpot.z + 0.8
    });
  }

  // Elderly crosser: waits on the west curb, yields to passing traffic, then
  // crosses the painted crosswalk with a rhythmically planted cane.
  const elder = includeHeroVignettes
    ? createCrossingElder(THREE, personShared, {
      crosswalkZ: Number.isFinite(data.street?.crosswalkAt) ? data.street.crosswalkAt : 13,
      nearX: -6.05,
      farX: 6.05,
      groundY: 0.18
    })
    : null;
  if (elder) parent.add(elder.group);

  const patrolPeople = createPatrolStates(
    (data.people || []).filter(p => p.patrol && (includeHeroVignettes || !p.smoker)),
    data
  );
  const PATROL_HAIR = ["long", "curly", "short"];
  const patrolRigs = patrolPeople.map((p, index) => {
    p.hairStyle = p.pacer ? "short" : PATROL_HAIR[index % PATROL_HAIR.length];
    // Walkers get their own shoe/satchel materials so the horizon fade never
    // touches a shared material, and transparent is pre-enabled at build time.
    const rig = createPersonMesh(THREE, p, {
      ...personShared,
      fadeable: p.mode === "horizon",
      shoeMaterial: undefined,
      satchelMaterial: undefined
    });
    rig.group.name = "person-patrol";
    rig.group.userData.patrolId = p.id;
    rig.group.position.set(p.currentX, streetSurfaceY(p.currentX), p.currentZ);
    rig.group.rotation.y = p.yaw ?? 0;
    // Stride is driven by ACTUAL displacement, never wall-clock time: a walker
    // wedged against a curb, prop, or another walker stands perfectly still.
    p.lastX = p.currentX;
    p.lastZ = p.currentZ;
    p.strideDistance = 0;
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
  const headTurnScratch = { yaw: 0, pitch: 0 };

  return {
    patrolPeople,
    playerAvatar,
    getCrossingGuardPosition: () => elder?.getPosition() ?? null,
    // QA-only snapshot (allocates on demand, never in the frame loop).
    getLiveCastState() {
      const walkers = [];
      for (const person of patrolPeople) {
        walkers.push({
          id: person.id,
          mode: person.mode,
          z: Math.round(person.currentZ * 100) / 100,
          yaw: Math.round(person.yaw * 10000) / 10000,
          fade: Math.round((person.fade ?? 1) * 100) / 100,
          direction: person.direction
        });
      }
      const markers = {
        curlyHair: 0, bald: 0, longHair: 0, ponytail: 0, earring: 0,
        cane: 0, babyEyes: 0, babyHands: 0, canopy: 0, beggarGuitar: 0
      };
      parent.traverse(object => {
        switch (object.name) {
          case "person-hair-curly": markers.curlyHair += 1; break;
          case "person-hair-bald": markers.bald += 1; break;
          case "person-hair-long": markers.longHair += 1; break;
          case "person-ponytail": markers.ponytail += 1; break;
          case "person-earring": markers.earring += 1; break;
          case "elder-cane": markers.cane += 1; break;
          case "baby-eye": markers.babyEyes += 1; break;
          case "baby-hand": markers.babyHands += 1; break;
          case "stroller-canopy": markers.canopy += 1; break;
          case "beggar-guitar": markers.beggarGuitar += 1; break;
          default: break;
        }
      });
      return {
        crossingElder: elder ? { position: elder.getPosition(), phase: elder.getPhase() } : null,
        readerWave: seatedReader ? Math.round(seatedReader.getWaveAmount() * 100) / 100 : 0,
        markers,
        walkers
      };
    },
    step({ eyePos, dt, clockHour, simTime, reducedMotion, mode, ambientTraffic = null }) {
      if (mode !== "exterior") return;
      stepPatrolStates(patrolPeople, patrolObstacles, eyePos, dt, clockHour);
      for (let i = 0; i < patrolPeople.length; i += 1) {
        const p = patrolPeople[i];
        const rig = patrolRigs[i];
        rig.group.position.set(p.currentX, streetSurfaceY(p.currentX), p.currentZ);
        rig.group.rotation.y = p.yaw ?? 0;
        rig.setFade?.(p.fade ?? 1);
        const moved = Math.hypot(p.currentX - p.lastX, p.currentZ - p.lastZ);
        p.lastX = p.currentX;
        p.lastZ = p.currentZ;
        p.strideDistance += moved;
        if (p.strideDistance > 4096) p.strideDistance -= 4096;
        const expected = Math.max(1e-4, (p.patrol?.speed || 0.8) * Math.max(dt, 1e-4));
        const swing = reducedMotion
          ? 0
          : computeStrideSwing(p.strideDistance, moved, expected, i);
        rig.leftLeg.rotation.x = swing;
        rig.rightLeg.rotation.x = -swing;
        rig.leftArm.rotation.x = -swing * 0.7;
        rig.rightArm.rotation.x = swing * 0.7;
        computeHeadTurn(simTime, 40 + i * 13, reducedMotion, headTurnScratch);
        rig.head.rotation.y = headTurnScratch.yaw;
        rig.head.rotation.x = headTurnScratch.pitch;
      }
      // Idle breathing keeps the standing cast alive without any new objects.
      for (let i = 0; i < staticRigs.length; i += 1) {
        const entry = staticRigs[i];
        const breathe = reducedMotion ? 0 : Math.sin(simTime * 1.5 + entry.phase) * 0.008;
        entry.rig.torso.scale.y = 1 + breathe;
        computeHeadTurn(simTime, 200 + i * 7, reducedMotion, headTurnScratch);
        entry.rig.head.rotation.y = headTurnScratch.yaw;
        entry.rig.head.rotation.x = headTurnScratch.pitch;
      }
      let leadPuff = 0;
      for (let i = 0; i < smokerRigs.length; i += 1) {
        const entry = smokerRigs[i];
        const pose = getSmokerPose(reducedMotion ? 0 : simTime + entry.phase, smokerPoseScratch);
        entry.rig.rightArm.rotation.x = pose.shoulder;
        entry.rig.rightElbow.rotation.x = pose.elbow;
        if (i === 0) leadPuff = pose.puff;
      }
      if (leadSmoker && leadSmoker.rig.ember) {
        leadSmoker.rig.group.updateMatrixWorld(true);
        leadSmoker.rig.ember.getWorldPosition(smokeTipScratch);
        parent.worldToLocal(smokeTipScratch);
        for (let i = 0; i < puffSprites.length; i += 1) {
          const sprite = puffSprites[i];
          const amount = leadPuff * (1 - i / puffSprites.length);
          sprite.visible = amount > 0.02;
          if (!sprite.visible) continue;
          sprite.material.opacity = amount * 0.32;
          sprite.position.set(
            smokeTipScratch.x + Math.sin(simTime * 1.6 + i) * 0.02 * (i + 1),
            smokeTipScratch.y + i * 0.08 + amount * 0.1,
            smokeTipScratch.z
          );
          const scale = 0.1 + i * 0.045 + amount * 0.06;
          sprite.scale.set(scale, scale, 1);
        }
      }
      seatedReader?.update(simTime, reducedMotion, dt, eyePos);
      familyTrio?.update(simTime, reducedMotion);
      beggar?.update(simTime, reducedMotion);
      elder?.update(dt, simTime, reducedMotion, ambientTraffic);
    },
    updateSmoke(simTime, reducedMotion, mode) {
      const visible = mode === "exterior" && smokePoints.length > 0;
      smokeMesh.visible = visible;
      if (!visible) return;
      const speedMul = reducedMotion ? 0.15 : 1.0;
      const arr = smokeGeo.attributes.position.array;
      const hasLiveTip = Boolean(leadSmoker && leadSmoker.rig.ember);
      if (hasLiveTip) {
        leadSmoker.rig.group.updateMatrixWorld(true);
        leadSmoker.rig.ember.getWorldPosition(smokeTipScratch);
        parent.worldToLocal(smokeTipScratch);
      }
      for (let i = 0; i < smokePoints.length; i += 1) {
        const sp = smokePoints[i];
        const t = ((simTime * sp.speed * speedMul + sp.phase) % 1);
        const ox = hasLiveTip && i < 8 ? smokeTipScratch.x : sp.origin[0];
        const oy = hasLiveTip && i < 8 ? smokeTipScratch.y : sp.origin[1];
        const oz = hasLiveTip && i < 8 ? smokeTipScratch.z : sp.origin[2];
        arr[i * 3] = ox + Math.sin(simTime + sp.phase) * 0.05 * t;
        arr[i * 3 + 1] = oy + t * sp.height * 0.55;
        arr[i * 3 + 2] = oz + Math.cos(simTime * 0.9 + sp.phase) * 0.05 * t;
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
