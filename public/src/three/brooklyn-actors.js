// Brooklyn residents, patrolling pedestrians, dogs, ambient smoke, and the
// third-person player avatar. People use stylized faces and tapered limbs.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { buildPatrolObstacles, createPatrolStates, stepPatrolStates } from "../patrol.js";
import { hash01, mutedRgb, rgbToHex, sharedGeometry } from "./brooklyn-common.js";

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

  function buildArm(side) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.205, 1.35, 0);
    const sleeve = new THREE.Mesh(
      geometry("person-arm", () => new THREE.CylinderGeometry(0.068, 0.046, 0.56, 8)),
      shirtMat
    );
    sleeve.position.y = -0.28;
    const hand = new THREE.Mesh(
      geometry("person-hand", () => new THREE.SphereGeometry(0.055, 8, 6)),
      skinMat
    );
    hand.position.y = -0.59;
    sleeve.castShadow = true;
    arm.add(sleeve, hand);
    arm.rotation.z = -side * 0.055;
    return arm;
  }

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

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

  group.add(leftLeg, rightLeg, leftArm, rightArm, torso, belt, neck, head, hair, collar);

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

  if (shared.contactShadowMaterial && shared.contactShadowGeometry) {
    const shadow = new THREE.Mesh(shared.contactShadowGeometry, shared.contactShadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.006;
    shadow.scale.set(0.72, 0.5, 1);
    group.add(shadow);
  }

  return { group, leftLeg, rightLeg, leftArm, rightArm, torso };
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
  for (const p of staticPeople) {
    const rig = createPersonMesh(THREE, p, personShared);
    rig.group.position.set(p.position[0], p.position[1] || streetSurfaceY(p.position[0]), p.position[2]);
    rig.group.rotation.y = p.position[0] < 0 ? -Math.PI / 2 : Math.PI / 2;
    parent.add(rig.group);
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
