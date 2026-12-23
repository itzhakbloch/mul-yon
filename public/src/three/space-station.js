// Upgraded orbital station / relay hub: rotating centrifuge habitat, lit window
// strips, photovoltaic solar wings, truss spine, and a rotating docking beacon ring.

function addLitWindowInstances(THREE, parent, geometry, material, transforms, colors) {
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  mesh.name = "station-window-lights";
  const dummy = new THREE.Object3D();
  for (let i = 0; i < transforms.length; i += 1) {
    const item = transforms[i];
    dummy.position.set(item.x, item.y, item.z);
    dummy.rotation.set(item.rx || 0, item.ry || 0, item.rz || 0);
    if (item.s) dummy.scale.set(item.s[0], item.s[1], item.s[2]);
    else dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, colors[i % colors.length]);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  parent.add(mesh);
  return mesh;
}

export function buildOrbitalStation(THREE, stationTex, disposables, options = {}) {
  const root = new THREE.Group();
  root.name = options.name ?? "orbital-station-alpha";

  const hullMat = new THREE.MeshStandardMaterial({
    map: stationTex.hullMap,
    bumpMap: stationTex.hullBump,
    bumpScale: 0.08,
    metalness: 0.78,
    roughness: 0.34
  });
  const trussMat = new THREE.MeshStandardMaterial({
    color: 0x7e8a98,
    metalness: 0.85,
    roughness: 0.4
  });
  const foilMat = new THREE.MeshStandardMaterial({
    color: 0xdca43b,
    metalness: 0.92,
    roughness: 0.28
  });
  const solarMat = new THREE.MeshStandardMaterial({
    map: stationTex.solarMap,
    bumpMap: stationTex.solarBump,
    bumpScale: 0.04,
    metalness: 0.55,
    roughness: 0.22,
    emissive: new THREE.Color(0x0a2454),
    emissiveIntensity: 0.5
  });
  const cupolaMat = new THREE.MeshBasicMaterial({ color: 0xaef4ff, toneMapped: false });
  const dockCyanMat = new THREE.MeshBasicMaterial({ color: 0x4fffe8, toneMapped: false });
  const dockAmberMat = new THREE.MeshBasicMaterial({ color: 0xffb84d, toneMapped: false });
  const dockRingMat = new THREE.MeshStandardMaterial({
    color: 0x8ba0b8,
    metalness: 0.88,
    roughness: 0.32,
    emissive: new THREE.Color(0x0d2a3a),
    emissiveIntensity: 0.5
  });
  const windowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const navRedMat = new THREE.MeshBasicMaterial({ color: 0xff5748, toneMapped: false });
  const navGreenMat = new THREE.MeshBasicMaterial({ color: 0x5dffb2, toneMapped: false });
  const navAmberMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false });
  disposables.push(
    hullMat, trussMat, foilMat, solarMat, cupolaMat,
    dockCyanMat, dockAmberMat, dockRingMat, windowMat,
    navRedMat, navGreenMat, navAmberMat
  );

  // Main pressurized core spine (axis along X)
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 22, 24), hullMat);
  spine.rotation.z = Math.PI / 2;
  root.add(spine);

  for (const xPos of [-6.5, 0, 6.5]) {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 2.2, 20), foilMat);
    collar.rotation.z = Math.PI / 2;
    collar.position.x = xPos;
    root.add(collar);
  }

  // Lit window strips wrapped around the spine (single instanced draw call)
  const windowGeo = new THREE.BoxGeometry(0.96, 0.16, 0.16);
  const windowColors = [new THREE.Color(0xffd58a), new THREE.Color(0x9ee6ff), new THREE.Color(0xfff0cc)];
  const spineWindows = [];
  const spineX = [-7.8, -6.2, -4.6, -3.0, -1.4, 0.2, 1.8, 3.4, 5.0, 6.6, 8.2];
  const radialAngles = [Math.PI / 2, 0.55, -0.55, -Math.PI / 2, 2.5, -2.5];
  for (let xi = 0; xi < spineX.length; xi += 1) {
    for (let ai = 0; ai < radialAngles.length; ai += 1) {
      const a = radialAngles[ai];
      spineWindows.push({
        x: spineX[xi],
        y: Math.cos(a) * 2.12,
        z: Math.sin(a) * 2.12,
        rx: a
      });
    }
  }
  const spineWindowMesh = addLitWindowInstances(
    THREE, root, windowGeo, windowMat, spineWindows, windowColors
  );

  // Forward docking bay collar + cupola windows
  const dockRing = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.28, 12, 28), trussMat);
  dockRing.position.set(11.4, 0, 0);
  dockRing.rotation.y = Math.PI / 2;
  root.add(dockRing);

  const cupola = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 12), cupolaMat);
  cupola.position.set(0, -2.15, 0);
  cupola.scale.set(1, 0.6, 1);
  root.add(cupola);

  // Rotating centrifuge habitat torus with its own ring of lit windows
  const habGroup = new THREE.Group();
  habGroup.name = "station-centrifuge";
  const habTorus = new THREE.Mesh(new THREE.TorusGeometry(8.6, 1.15, 16, 48), hullMat);
  habTorus.rotation.y = Math.PI / 2;
  habGroup.add(habTorus);
  for (let i = 0; i < 4; i += 1) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 17, 10), trussMat);
    spoke.rotation.x = (i * Math.PI) / 4;
    habGroup.add(spoke);
  }
  const habTransforms = [];
  for (let i = 0; i < 18; i += 1) {
    const angle = (i / 18) * Math.PI * 2;
    const radius = 8.6;
    habTransforms.push({
      x: 0,
      y: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      s: [0.36, 2.6, 2.6]
    });
  }
  const habWindowMesh = addLitWindowInstances(
    THREE, habGroup, windowGeo, windowMat, habTransforms, windowColors
  );
  root.add(habGroup);

  // Cross solar truss + 4 photovoltaic wings with center spars
  const truss = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 44), trussMat);
  truss.position.x = -4.2;
  root.add(truss);
  const wingSparGeo = new THREE.BoxGeometry(0.26, 0.24, 14.6);
  const wingGeo = new THREE.BoxGeometry(6.8, 0.14, 14.5);
  for (const zSide of [-1, 1]) {
    for (const xOff of [-4.2, 4.2]) {
      const wing = new THREE.Mesh(wingGeo, solarMat);
      wing.position.set(xOff, 0, zSide * 14.8);
      wing.rotation.x = 0.25;
      root.add(wing);
      const spar = new THREE.Mesh(wingSparGeo, trussMat);
      spar.position.set(xOff, 0.06, zSide * 14.8);
      spar.rotation.x = 0.25;
      root.add(spar);
    }
  }

  // Communications high-gain parabolic dish
  const dishMast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 4.5, 8), trussMat);
  dishMast.position.set(-11, 2.8, 0);
  root.add(dishMast);
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 0.4, 1.1, 20, 1, true), hullMat);
  dish.position.set(-11, 5.2, 0);
  dish.rotation.z = 0.55;
  root.add(dish);

  // Rotating docking beacon ring around the forward bay
  const dockRingGroup = new THREE.Group();
  dockRingGroup.name = "station-docking-ring";
  dockRingGroup.position.set(11.4, 0, 0);
  const bayTorus = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.2, 12, 36), dockRingMat);
  bayTorus.rotation.y = Math.PI / 2;
  dockRingGroup.add(bayTorus);
  const outerHalo = new THREE.Mesh(new THREE.TorusGeometry(3.05, 0.06, 8, 36), dockRingMat);
  outerHalo.rotation.y = Math.PI / 2;
  dockRingGroup.add(outerHalo);

  const beaconGeo = new THREE.SphereGeometry(0.24, 10, 10);
  const beacons = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (i * Math.PI * 2) / 6;
    const mat = i % 2 === 0 ? dockCyanMat : dockAmberMat;
    const bulb = new THREE.Mesh(beaconGeo, mat);
    bulb.position.set(0, Math.sin(angle) * 2.55, Math.cos(angle) * 2.55);
    dockRingGroup.add(bulb);
    beacons.push(bulb);
  }
  root.add(dockRingGroup);

  // Blinking navigation lights at wing tips, dish mast, and truss ends
  const navSpecs = [
    { position: [-4.2, 0.15, 22.2], material: navAmberMat, phase: 0 },
    { position: [4.2, 0.15, -22.2], material: navAmberMat, phase: 2 },
    { position: [-4.2, 0.15, -22.2], material: navRedMat, phase: 4 },
    { position: [4.2, 0.15, 22.2], material: navGreenMat, phase: 1 },
    { position: [-11, 5.9, 0], material: navRedMat, phase: 3 },
    { position: [11.4, 0, -2.55], material: navGreenMat, phase: 5 }
  ];
  const navLights = [];
  for (const spec of navSpecs) {
    const light = new THREE.Mesh(beaconGeo, spec.material);
    light.position.set(spec.position[0], spec.position[1], spec.position[2]);
    light.userData.phase = spec.phase;
    root.add(light);
    navLights.push(light);
  }

  return {
    group: root,
    habGroup,
    dockRingGroup,
    beacons,
    navLights,
    spineWindowMesh,
    habWindowMesh
  };
}
