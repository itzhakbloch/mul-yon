// Brooklyn vehicles: the hero drivable sedan rig (with first-person cockpit
// view) and the instanced parked cars along the avenue.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { addInstancedMesh, groundShadow, mutedRgb } from "./brooklyn-common.js";

function createHeroSedanRig(THREE, colorRgb, shared = {}) {
  const group = new THREE.Group();

  const paintMat = new THREE.MeshStandardMaterial({
    color: mutedRgb(colorRgb, 0x7d3a30, { saturation: 0.85, value: 0.82 }),
    metalness: 0.12,
    roughness: 0.55,
    envMapIntensity: 0.3
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x101820,
    metalness: 0.05,
    roughness: 0.22,
    transparent: true,
    opacity: 0.88,
    envMapIntensity: 0.3
  });
  const paneGlassMat = new THREE.MeshStandardMaterial({
    color: 0x101820,
    metalness: 0.05,
    roughness: 0.22,
    transparent: true,
    opacity: 0.88,
    envMapIntensity: 0.3
  });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc9cdd0, metalness: 0.9, roughness: 0.2, envMapIntensity: 1.1 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x8f9498, metalness: 0.85, roughness: 0.3, envMapIntensity: 0.9 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: 0.72, metalness: 0.15 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.94, metalness: 0 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff2cc, emissive: 0xffd27a, emissiveIntensity: 0.35, roughness: 0.16, metalness: 0.1 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x7e1a15, emissive: 0xe62c1e, emissiveIntensity: 0.4, roughness: 0.22 });
  const interiorMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.88 });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xd8d2bc, roughness: 0.6 });

  const part = (geometry, material, position, rotation = null, shadow = true) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(position[0], position[1], position[2]);
    if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
    mesh.castShadow = shadow;
    group.add(mesh);
    return mesh;
  };
  const box = (w, h, d, material, position, rotation = null, shadow = true) =>
    part(new THREE.BoxGeometry(w, h, d), material, position, rotation, shadow);

  // Lower body, rocker, hood, trunk, and nose/tail panels.
  box(1.9, 0.58, 4.06, paintMat, [0, 0.63, 0]);
  box(1.96, 0.14, 3.7, darkMat, [0, 0.36, 0], null, false);
  box(1.8, 0.1, 1.2, paintMat, [0, 0.9, -1.38]);
  box(1.8, 0.1, 0.95, paintMat, [0, 0.9, 1.5]);
  box(1.88, 0.3, 0.18, paintMat, [0, 0.7, -1.98]);
  box(1.88, 0.3, 0.16, paintMat, [0, 0.7, 2.02]);
  box(1.92, 0.03, 4.0, chromeMat, [0, 0.92, 0], null, false);

  // Greenhouse: tinted glass core, painted roof, and A/B/C pillars.
  const cockpitHiddenMeshes = [];
  const glassCore = box(1.6, 0.42, 1.72, glassMat, [0, 1.12, 0.18], null, false);
  const roofMesh = box(1.58, 0.07, 1.72, paintMat, [0, 1.35, 0.18]);
  cockpitHiddenMeshes.push(glassCore, roofMesh);
  for (const sx of [-1, 1]) {
    cockpitHiddenMeshes.push(
      box(0.05, 0.46, 0.07, paintMat, [sx * 0.81, 1.14, -0.75], [0.5, 0, 0]),
      box(0.05, 0.44, 0.06, paintMat, [sx * 0.81, 1.13, 0.18]),
      box(0.05, 0.44, 0.07, paintMat, [sx * 0.81, 1.14, 1.02], [-0.46, 0, 0])
    );
  }
  cockpitHiddenMeshes.push(
    box(1.42, 0.44, 0.035, paneGlassMat, [0, 1.14, -0.82], [0.5, 0, 0], false),
    box(1.4, 0.4, 0.035, paneGlassMat, [0, 1.14, 1.1], [-0.46, 0, 0], false)
  );
  for (const sx of [-1, 1]) {
    cockpitHiddenMeshes.push(
      box(0.03, 0.32, 0.7, paneGlassMat, [sx * 0.795, 1.14, -0.34], null, false),
      box(0.03, 0.3, 0.65, paneGlassMat, [sx * 0.795, 1.13, 0.62], null, false)
    );

    // Door seams, chrome side trim, handles, and mirrors.
    box(0.015, 0.5, 0.02, darkMat, [sx * 0.956, 0.62, -0.5], null, false);
    box(0.015, 0.45, 0.02, darkMat, [sx * 0.956, 0.6, 0.45], null, false);
    box(0.02, 0.05, 3.7, chromeMat, [sx * 0.956, 0.68, 0], null, false);
    box(0.09, 0.03, 0.02, chromeMat, [sx * 0.965, 0.86, -0.28], null, false);
    box(0.09, 0.03, 0.02, chromeMat, [sx * 0.965, 0.86, 0.62], null, false);
    box(0.1, 0.07, 0.14, paintMat, [sx * 0.88, 1.0, -0.62]);
    box(0.04, 0.04, 0.1, chromeMat, [sx * 0.84, 0.98, -0.64], null, false);

    // Wheel-arch shadow framing.
    for (const wz of [-1.32, 1.28]) {
      box(0.06, 0.46, 0.95, darkMat, [sx * 0.95, 0.45, wz], null, false);
    }
  }

  // Chrome bumpers with dark rub strips, grille, and lamps.
  box(2.0, 0.13, 0.18, chromeMat, [0, 0.4, -2.12]);
  box(2.0, 0.13, 0.18, chromeMat, [0, 0.4, 2.12]);
  box(2.02, 0.05, 0.19, darkMat, [0, 0.4, -2.13], null, false);
  box(2.02, 0.05, 0.19, darkMat, [0, 0.4, 2.13], null, false);
  box(1.05, 0.2, 0.05, darkMat, [0, 0.64, -2.1], null, false);
  for (let i = 0; i < 5; i += 1) {
    box(1.0, 0.018, 0.06, chromeMat, [0, 0.56 + i * 0.04, -2.12], null, false);
  }
  for (const sx of [-1, 1]) {
    box(0.36, 0.17, 0.05, chromeMat, [sx * 0.66, 0.66, -2.09], null, false);
    box(0.3, 0.13, 0.04, headMat, [sx * 0.66, 0.66, -2.115], null, false);
    box(0.34, 0.15, 0.05, chromeMat, [sx * 0.66, 0.62, 2.09], null, false);
    box(0.3, 0.12, 0.04, tailMat, [sx * 0.66, 0.62, 2.115], null, false);
  }
  box(0.5, 0.14, 0.02, plateMat, [0, 0.34, -2.22], null, false);
  box(0.5, 0.14, 0.02, plateMat, [0, 0.34, 2.22], null, false);

  const exhaustGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.2, 8);
  exhaustGeo.rotateX(Math.PI / 2);
  part(exhaustGeo, chromeMat, [0.55, 0.28, 2.12], null, false);

  // Visible cabin furniture through the glass.
  box(1.3, 0.12, 0.5, interiorMat, [0, 0.95, -0.1], null, false);
  box(0.5, 0.16, 0.5, interiorMat, [0.35, 0.86, 0.15], null, false);
  box(0.5, 0.16, 0.5, interiorMat, [-0.35, 0.86, 0.15], null, false);

  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 18);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.235, 14);
  hubGeo.rotateZ(Math.PI / 2);
  const capGeo = new THREE.CylinderGeometry(0.105, 0.105, 0.248, 10);
  capGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [[-0.96, -1.32], [0.96, -1.32], [-0.96, 1.28], [0.96, 1.28]]) {
    const wGroup = new THREE.Group();
    wGroup.position.set(wx, 0.32, wz);
    const tire = new THREE.Mesh(wheelGeo, tireMat);
    tire.castShadow = true;
    wGroup.add(tire, new THREE.Mesh(hubGeo, rimMat), new THREE.Mesh(capGeo, chromeMat));
    wheels.push(wGroup);
    group.add(wGroup);
  }

  // First-person cockpit steering wheel
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.35, 0.98, -0.55);
  steeringWheel.rotation.x = 0.25;
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 8, 18), darkMat);
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.028, 10), darkMat);
  wheelHub.rotation.x = Math.PI / 2;
  const wheelSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.024, 0.02), darkMat);
  const wheelMarker = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.03, 0.028), chromeMat);
  wheelMarker.position.set(0, 0.17, 0);
  steeringWheel.add(wheelRim, wheelHub, wheelSpoke, wheelMarker);
  steeringWheel.visible = false;

  function setCockpitView(inFirstPerson) {
    for (const mesh of cockpitHiddenMeshes) {
      mesh.visible = !inFirstPerson;
    }
    if (inFirstPerson) {
      paneGlassMat.color.setHex(0x88b4c8);
      paneGlassMat.opacity = 0.16;
      paneGlassMat.depthWrite = false;
    } else {
      paneGlassMat.color.setHex(0x101820);
      paneGlassMat.opacity = 0.88;
      paneGlassMat.depthWrite = true;
    }
  }

  const headLightSpot = new THREE.SpotLight(0xffe4ad, 0, 28, Math.PI / 5, 0.45, 1.3);
  headLightSpot.position.set(0, 0.72, -2.1);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0, 0.2, -16);
  headLightSpot.target = spotTarget;

  if (shared.contactShadowMaterial && shared.contactShadowGeometry) {
    const shadow = new THREE.Mesh(shared.contactShadowGeometry, shared.contactShadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.026;
    shadow.scale.set(2.5, 4.6, 1);
    group.add(shadow);
  }

  group.add(steeringWheel, headLightSpot, spotTarget);
  return {
    group,
    wheels,
    steeringWheel,
    glassCore,
    paneGlassMat,
    setCockpitView,
    headMat,
    tailMat,
    headLightSpot,
    spotTarget,
    paintMat
  };
}

export function buildVehicles({
  THREE,
  parent,
  data,
  contactShadowMaterial,
  contactShadowGeometry
}) {
  const heroCarData = (data.cars || []).find(c => c.drivable === true) || null;
  const parkedCars = (data.cars || []).filter(c => c !== heroCarData);

  // Hero drivable sedan
  let heroRig = null;
  if (heroCarData) {
    heroRig = createHeroSedanRig(THREE, heroCarData.color, {
      contactShadowMaterial,
      contactShadowGeometry
    });
    heroRig.group.position.set(heroCarData.position[0], 0, heroCarData.position[2]);
    heroRig.group.rotation.y = -(heroCarData.yaw || 0);
    parent.add(heroRig.group);
  }

  const lensMaterials = [];
  let instancedPropCount = 0;

  if (parkedCars.length > 0) {
    const pPaintMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.12, roughness: 0.55, envMapIntensity: 0.35 });
    const pGlassMat = new THREE.MeshStandardMaterial({ color: 0x1b252d, metalness: 0.2, roughness: 0.12, envMapIntensity: 0.9 });
    const pChromeMat = new THREE.MeshStandardMaterial({ color: 0xb9bec2, metalness: 0.88, roughness: 0.24, envMapIntensity: 1.0 });
    const pTireMat = new THREE.MeshStandardMaterial({ color: 0x161719, roughness: 0.94, metalness: 0 });
    const pHeadMat = new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffc46a, emissiveIntensity: 0.1, roughness: 0.2 });
    const pTailMat = new THREE.MeshStandardMaterial({ color: 0x6e1712, emissive: 0xd42a1c, emissiveIntensity: 0.12, roughness: 0.24 });
    lensMaterials.push(pHeadMat, pTailMat);

    const bodies = [], hoods = [], trunks = [], glassBands = [], roofs = [], bumpersF = [], bumpersR = [];
    const wheels = [], hubs = [], heads = [], tails = [], mirrors = [], shadows = [];
    for (const car of parkedCars) {
      const [cx, , cz] = car.position;
      const paint = new THREE.Color(mutedRgb(car.color, 0x3b5868, { saturation: 0.66, value: 0.88 }));
      bodies.push({ p: [cx, 0.63, cz], color: paint });
      hoods.push({ p: [cx, 0.9, cz - 1.35], color: paint });
      trunks.push({ p: [cx, 0.9, cz + 1.5], color: paint });
      glassBands.push({ p: [cx, 1.11, cz + 0.18] });
      roofs.push({ p: [cx, 1.33, cz + 0.18], color: paint });
      bumpersF.push({ p: [cx, 0.4, cz - 2.08] });
      bumpersR.push({ p: [cx, 0.4, cz + 2.08] });
      for (const [wx, wz] of [[-0.96, -1.3], [0.96, -1.3], [-0.96, 1.28], [0.96, 1.28]]) {
        wheels.push({ p: [cx + wx, 0.32, cz + wz] });
        hubs.push({ p: [cx + wx * 1.03, 0.32, cz + wz] });
      }
      for (const sx of [-1, 1]) {
        heads.push({ p: [cx + sx * 0.62, 0.64, cz - 2.06] });
        tails.push({ p: [cx + sx * 0.62, 0.62, cz + 2.06] });
        mirrors.push({ p: [cx + sx * 0.86, 1.0, cz - 0.6] });
      }
      shadows.push(groundShadow(cx, cz, 2.35, 4.5, 0.025));
    }

    addInstancedMesh(THREE, parent, new THREE.BoxGeometry(1.9, 0.58, 4.06), pPaintMat, bodies, { castShadow: true, receiveShadow: true });
    addInstancedMesh(THREE, parent, new THREE.BoxGeometry(1.8, 0.1, 1.2), pPaintMat, hoods);
    addInstancedMesh(THREE, parent, new THREE.BoxGeometry(1.8, 0.1, 0.95), pPaintMat, trunks);
    addInstancedMesh(THREE, parent, new THREE.BoxGeometry(1.6, 0.42, 1.9), pGlassMat, glassBands);
    addInstancedMesh(THREE, parent, new THREE.BoxGeometry(1.48, 0.07, 1.62), pPaintMat, roofs, { castShadow: true });
    addInstancedMesh(THREE, parent, new THREE.BoxGeometry(1.98, 0.12, 0.16), pChromeMat, bumpersF);
    addInstancedMesh(THREE, parent, new THREE.BoxGeometry(1.98, 0.12, 0.16), pChromeMat, bumpersR);

    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.23, 12);
    hubGeo.rotateZ(Math.PI / 2);
    addInstancedMesh(THREE, parent, wheelGeo, pTireMat, wheels, { castShadow: true });
    addInstancedMesh(THREE, parent, hubGeo, pChromeMat, hubs);
    addInstancedMesh(THREE, parent, new THREE.BoxGeometry(0.3, 0.12, 0.05), pHeadMat, heads);
    addInstancedMesh(THREE, parent, new THREE.BoxGeometry(0.3, 0.11, 0.05), pTailMat, tails);
    addInstancedMesh(THREE, parent, new THREE.BoxGeometry(0.08, 0.06, 0.12), pChromeMat, mirrors);
    addInstancedMesh(THREE, parent, contactShadowGeometry, contactShadowMaterial, shadows);
    instancedPropCount += parkedCars.length;
  }

  return {
    heroRig,
    instancedPropCount,
    setAtmosphere(atmo) {
      for (const mat of lensMaterials) mat.emissiveIntensity = 0.08 + atmo.nightAmount * 1.1;
      if (!heroRig) return;
      heroRig.headMat.emissiveIntensity = 0.16 + atmo.nightAmount * 1.35;
      heroRig.tailMat.emissiveIntensity = 0.2 + atmo.nightAmount * 1.05;
    }
  };
}

export function syncHeroDriving(heroRig, carRes, { dt, cameraMode, headlightsOn, nightAmount }) {
  if (!heroRig) return;
  heroRig.group.position.set(carRes.x, 0, carRes.z);
  heroRig.group.rotation.y = -carRes.yaw;
  heroRig.setCockpitView(cameraMode === "first-person");
  heroRig.steeringWheel.visible = cameraMode === "first-person";
  heroRig.steeringWheel.rotation.z = -carRes.steerAngle;
  const wheelSpin = carRes.speed * dt * 2.8;
  for (const w of heroRig.wheels) w.rotation.x -= wheelSpin;
  heroRig.headLightSpot.intensity = headlightsOn ? (0.4 + nightAmount * 22) : 0;
}

export function syncHeroWalking(heroRig, { headlightsOn, nightAmount }) {
  if (!heroRig) return;
  heroRig.setCockpitView(false);
  heroRig.steeringWheel.visible = false;
  heroRig.headLightSpot.intensity = headlightsOn && nightAmount > 0.25 ? nightAmount * 14 : 0;
}
