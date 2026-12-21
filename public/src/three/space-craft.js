// Player spaceship with twin layered ion plumes and a drifting probe/comet
// streak with additive tail. All transforms use preallocated scalars.

export function buildSpaceshipGroup(THREE, stationTex, coronaTex, disposables) {
  const root = new THREE.Group();
  root.name = "player-spaceship";

  const bodyMat = new THREE.MeshStandardMaterial({
    map: stationTex.hullMap,
    bumpMap: stationTex.hullBump,
    bumpScale: 0.03,
    color: 0xf4f7fc,
    metalness: 0.55,
    roughness: 0.34,
    emissive: new THREE.Color(0x162234),
    emissiveIntensity: 0.28
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d63,
    metalness: 0.72,
    roughness: 0.38,
    emissive: new THREE.Color(0x0d1522),
    emissiveIntensity: 0.25
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x4ca8d8,
    metalness: 0.9,
    roughness: 0.08,
    emissive: new THREE.Color(0x104468),
    emissiveIntensity: 0.85
  });
  const plumeMat = new THREE.MeshBasicMaterial({
    color: 0x8be4ff,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const plumeCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const engineGlowMat = new THREE.SpriteMaterial({
    map: coronaTex,
    color: 0x9fe6ff,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const navRed = new THREE.MeshBasicMaterial({ color: 0xff524a, toneMapped: false });
  const navGreen = new THREE.MeshBasicMaterial({ color: 0x4effa0, toneMapped: false });
  disposables.push(bodyMat, trimMat, canopyMat, plumeMat, plumeCoreMat, engineGlowMat, navRed, navGreen);

  // Sleek fuselage pointing along -Z forward
  const fuselageGeo = new THREE.ConeGeometry(0.95, 5.2, 8);
  fuselageGeo.rotateX(-Math.PI / 2);
  fuselageGeo.scale(1.15, 0.58, 1);
  root.add(new THREE.Mesh(fuselageGeo, bodyMat));

  const aftHull = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.72, 2.2), trimMat);
  aftHull.position.set(0, 0, 1.8);
  root.add(aftHull);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.56, 16, 12), canopyMat);
  canopy.position.set(0, 0.36, -0.35);
  canopy.scale.set(0.88, 0.55, 1.65);
  root.add(canopy);

  // Swept delta wings + canted tip fins
  const wingGeo = new THREE.BoxGeometry(2.6, 0.12, 2.2);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, bodyMat);
    wing.position.set(side * 1.9, -0.05, 0.95);
    wing.rotation.y = side * -0.45;
    root.add(wing);

    const tipFin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 1.25), trimMat);
    tipFin.position.set(side * 3.05, 0.32, 1.55);
    root.add(tipFin);

    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), side < 0 ? navRed : navGreen);
    nav.position.set(side * 3.1, 0.0, 1.55);
    root.add(nav);
  }

  // Twin rear thruster nozzles with outer plume + hot inner core layers
  const outerGeo = new THREE.ConeGeometry(0.3, 2.8, 12, 1, true);
  outerGeo.translate(0, -1.4, 0);
  outerGeo.rotateX(Math.PI / 2);
  const coreGeo = new THREE.ConeGeometry(0.15, 2.0, 10, 1, true);
  coreGeo.translate(0, -1.0, 0);
  coreGeo.rotateX(Math.PI / 2);
  const plumes = [];
  const corePlumes = [];
  for (const ox of [-0.54, 0.54]) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.65, 14), trimMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(ox, 0, 3.05);
    root.add(nozzle);

    const outer = new THREE.Mesh(outerGeo, plumeMat);
    outer.position.set(ox, 0, 3.35);
    root.add(outer);
    plumes.push(outer);

    const core = new THREE.Mesh(coreGeo, plumeCoreMat);
    core.position.set(ox, 0, 3.38);
    root.add(core);
    corePlumes.push(core);
  }
  const engineGlow = new THREE.Sprite(engineGlowMat);
  engineGlow.position.set(0, 0, 3.58);
  engineGlow.scale.set(4.2, 4.2, 1);
  root.add(engineGlow);

  return { group: root, plumes, corePlumes, plumeMat, plumeCoreMat, engineGlow, engineGlowMat };
}

export function applySpaceshipThrusterVisuals(shipRig, visual) {
  shipRig.plumeMat.color.setRGB(visual.r, visual.g, visual.b);
  shipRig.plumeMat.opacity = visual.opacity;
  shipRig.plumeCoreMat.color.setRGB(visual.coreR, visual.coreG, visual.coreB);
  shipRig.plumeCoreMat.opacity = visual.coreOpacity;
  shipRig.engineGlowMat.color.setRGB(visual.r, visual.g, visual.b);
  shipRig.engineGlowMat.opacity = clampOpacity(visual.opacity * 0.78);
  const glowScale = Math.max(1.6, visual.glowScale);
  shipRig.engineGlow.scale.set(glowScale, glowScale, 1);
  for (let i = 0; i < shipRig.plumes.length; i += 1) {
    shipRig.plumes[i].scale.set(1, 1, visual.scale);
    shipRig.corePlumes[i].scale.set(1, 1, visual.coreScale);
  }
}

function clampOpacity(value) {
  return Math.min(1, Math.max(0, value));
}

export function buildProbeComet(THREE, cometTailTex, coronaTex, disposables) {
  const group = new THREE.Group();
  group.name = "drifting-probe-comet";
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xdde9f6,
    metalness: 0.76,
    roughness: 0.3,
    emissive: new THREE.Color(0x1c436e),
    emissiveIntensity: 0.5
  });
  const glowMat = new THREE.SpriteMaterial({
    map: coronaTex,
    color: 0xa8ecff,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const tailMatA = new THREE.SpriteMaterial({
    map: cometTailTex,
    color: 0xd6f4ff,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const tailMatB = new THREE.SpriteMaterial({
    map: cometTailTex,
    color: 0x8fc8ff,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  disposables.push(headMat, glowMat, tailMatA, tailMatB);

  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 1), headMat);
  group.add(head);

  const tailA = new THREE.Sprite(tailMatA);
  tailA.position.set(26, 2, 0);
  tailA.scale.set(62, 13, 1);
  tailA.material.rotation = -0.42;
  group.add(tailA);

  const tailB = new THREE.Sprite(tailMatB);
  tailB.position.set(30, -4, 0);
  tailB.scale.set(46, 8, 1);
  tailB.material.rotation = 0.3;
  group.add(tailB);

  const glow = new THREE.Sprite(glowMat);
  glow.scale.set(9, 9, 1);
  group.add(glow);

  return { group, head, glow, glowMat, tails: [tailA, tailB], tailMats: [tailMatA, tailMatB] };
}

export function applyProbeCometVisual(comet, pose) {
  comet.group.rotation.y = pose.rotationY;
  comet.head.scale.setScalar(pose.headScale);
  comet.glow.scale.setScalar(8 + pose.headScale * 2.5);
  comet.glowMat.opacity = pose.glowOpacity;
  comet.tailMats[0].rotation = pose.tailAngle;
  comet.tailMats[1].rotation = pose.tailAngle * 0.62 + 0.28;
  comet.tailMats[0].opacity = 0.88 * Math.min(1, pose.glowOpacity + 0.15);
  comet.tailMats[1].opacity = 0.5 * Math.min(1, pose.glowOpacity + 0.1);
}
