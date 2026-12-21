// Dive dock, pier shack, and surface-return realm-gate portal rigs.
// Split out of ocean-scene-adapter.js. Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export function buildHarborDock(THREE, dockSpec, woodTex, disposables) {
  const group = new THREE.Group();
  group.name = "harbor-dive-dock";
  const [dx, dy, dz] = dockSpec.position;
  const groundY = dockSpec.groundY ?? -30;

  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.06,
    roughnessMap: woodTex.roughnessMap,
    roughness: 0.88,
    metalness: 0.05
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x3b4d56, metalness: 0.68, roughness: 0.42 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffd066 });
  disposables.push(woodMat, metalMat, beaconMat);

  // Pier deck platform near surface
  const deck = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.65, 10.5), woodMat);
  deck.position.set(dx, dy, dz);
  deck.receiveShadow = true;
  deck.castShadow = true;
  group.add(deck);

  // 4 grounded pilings reaching from deck to seafloor
  const pilingHeight = Math.max(4, dy - groundY + 2);
  for (const ox of [-4.4, 4.4]) {
    for (const oz of [-4.4, 4.4]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, pilingHeight, 10), woodMat);
      piling.position.set(dx + ox, groundY + pilingHeight / 2 - 0.8, dz + oz);
      piling.castShadow = true;
      piling.receiveShadow = true;
      group.add(piling);
    }
  }

  // Hanging yellow dive ladder
  for (const ox of [-0.55, 0.55]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 7, 8), metalMat);
    rail.position.set(dx + ox, dy - 3.6, dz - 5.3);
    group.add(rail);
  }
  for (let r = 0; r < 10; r += 1) {
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.1, 8), beaconMat);
    rung.rotation.z = Math.PI / 2;
    rung.position.set(dx, dy - 0.6 - r * 0.68, dz - 5.3);
    group.add(rung);
  }

  // Guiding underwater dock lantern lights
  for (const ox of [-4.4, 4.4]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), beaconMat);
    lamp.position.set(dx + ox, dy - 0.6, dz - 4.4);
    group.add(lamp);
  }

  return group;
}

export function buildSurfaceReturnPortal(THREE, portal, disposables) {
  const group = new THREE.Group();
  group.name = `portal-${portal.id}`;
  const [px, py, pz] = portal.position3D;

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x62f2de,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide
  });
  const outerRingMat = new THREE.MeshBasicMaterial({
    color: 0xf4c86a,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide
  });
  const ladderMat = new THREE.MeshStandardMaterial({
    color: 0xd0d8de,
    metalness: 0.72,
    roughness: 0.32
  });
  disposables.push(ringMat, outerRingMat, ladderMat);

  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.14, 12, 40), ringMat);
  ring1.position.set(px, py - 1.5, pz);
  ring1.rotation.x = Math.PI / 2;
  group.add(ring1);

  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(5.1, 0.09, 10, 48), outerRingMat);
  ring2.position.set(px, py - 0.2, pz);
  ring2.rotation.x = Math.PI / 2;
  group.add(ring2);

  // Ascending light column guiding diver to Greenpoint Pier surface ladder
  const colGeo = new THREE.CylinderGeometry(3.2, 4.2, 22, 24, 1, true);
  const colMat = new THREE.MeshBasicMaterial({
    color: 0x7ef2e2,
    transparent: true,
    opacity: 0.11,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  disposables.push(colMat);
  const col = new THREE.Mesh(colGeo, colMat);
  col.position.set(px, py - 10, pz);
  group.add(col);

  // Surface ladder frame
  for (const ox of [-0.65, 0.65]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 12, 8), ladderMat);
    rail.position.set(px + ox, py - 4.5, pz);
    group.add(rail);
  }
  for (let i = 0; i < 14; i += 1) {
    const rung = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.08), ladderMat);
    rung.position.set(px, py + 0.5 - i * 0.85, pz);
    group.add(rung);
  }

  return { group, ring1, ring2, portal };
}

