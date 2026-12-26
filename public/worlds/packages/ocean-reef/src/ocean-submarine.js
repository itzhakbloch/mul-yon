// Player submarine mesh rig: pressure hull, dome, sail, planes, propeller, floodlights.
// Split out of ocean-scene-adapter.js. Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export function buildSubmarineGroup(THREE, hullTex, disposables) {
  const root = new THREE.Group();
  root.name = "player-submarine";

  const hullMat = new THREE.MeshStandardMaterial({
    map: hullTex.map,
    bumpMap: hullTex.bumpMap,
    bumpScale: 0.025,
    metalness: 0.35,
    roughness: 0.38
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x223038,
    metalness: 0.72,
    roughness: 0.34
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xe6edf2,
    metalness: 0.45,
    roughness: 0.35
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x8be8f8,
    metalness: 0.16,
    roughness: 0.08,
    transparent: true,
    opacity: 0.42,
    emissive: new THREE.Color(0x164a58),
    emissiveIntensity: 0.55
  });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xe8fbff });
  const tailBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff6b52 });
  disposables.push(hullMat, darkMetalMat, trimMat, glassMat, lampGlowMat, tailBeaconMat);

  // Main cylindrical pressure hull (oriented along -Z forward)
  const hullGeo = new THREE.CapsuleGeometry(0.92, 2.7, 12, 24);
  hullGeo.rotateX(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  root.add(hull);

  // Acrylic bow observation dome
  const domeGeo = new THREE.SphereGeometry(0.76, 20, 16);
  const dome = new THREE.Mesh(domeGeo, glassMat);
  dome.position.set(0, 0.05, -1.92);
  root.add(dome);

  // Warm interior cockpit instrument glow inside dome
  const cockpitGlow = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.25, 0.25), new THREE.MeshBasicMaterial({ color: 0x52d6c8 }));
  cockpitGlow.position.set(0, -0.15, -1.62);
  root.add(cockpitGlow);

  // Outer bow ring bezel
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.08, 12, 28), darkMetalMat);
  bezel.position.set(0, 0.05, -1.78);
  root.add(bezel);

  // Lower keel skid rails
  for (const side of [-0.62, 0.62]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 10), darkMetalMat);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(side, -0.98, -0.1);
    root.add(skid);
    for (const zOff of [-0.95, 0.8]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.14), darkMetalMat);
      strut.position.set(side, -0.82, zOff);
      root.add(strut);
    }
  }

  // Conning tower sail
  const sail = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.85, 16), hullMat);
  sail.position.set(0, 1.05, -0.15);
  sail.scale.set(0.78, 1, 1.6);
  sail.castShadow = true;
  root.add(sail);

  const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.12, 16), trimMat);
  hatch.position.set(0, 1.5, -0.15);
  root.add(hatch);

  // Mast / periscope antenna
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.68, 8), darkMetalMat);
  mast.position.set(0, 1.82, -0.22);
  root.add(mast);

  // Side hydroplane dive fins
  const finGeo = new THREE.BoxGeometry(1.15, 0.09, 0.58);
  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(finGeo, darkMetalMat);
    fin.position.set(side * 1.16, -0.04, 0.05);
    fin.rotation.z = side * -0.06;
    fin.castShadow = true;
    root.add(fin);
  }

  // Tail stabilizer fins
  const tailV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.35, 0.72), darkMetalMat);
  tailV.position.set(0, 0, 2.02);
  root.add(tailV);
  const tailH = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.08, 0.62), darkMetalMat);
  tailH.position.set(0, 0, 2.02);
  root.add(tailH);

  // Shrouded propeller housing + spinning blade group
  const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.06, 10, 24), darkMetalMat);
  shroud.position.set(0, 0, 2.28);
  root.add(shroud);

  const propeller = new THREE.Group();
  propeller.position.set(0, 0, 2.28);
  const hub = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 10), trimMat);
  hub.rotation.x = Math.PI / 2;
  propeller.add(hub);
  for (let i = 0; i < 4; i += 1) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.36, 0.03), trimMat);
    blade.rotation.z = (i * Math.PI) / 2;
    blade.position.set(Math.sin((i * Math.PI) / 2) * 0.22, Math.cos((i * Math.PI) / 2) * 0.22, 0);
    blade.rotation.y = 0.42;
    propeller.add(blade);
  }
  root.add(propeller);

  // Twin bow floodlight housings + glowing lenses
  for (const side of [-0.62, 0.62]) {
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.26, 12), darkMetalMat);
    housing.rotation.x = Math.PI / 2;
    housing.position.set(side, -0.45, -1.68);
    root.add(housing);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.1, 14), lampGlowMat);
    lens.position.set(side, -0.45, -1.82);
    lens.rotation.y = Math.PI;
    root.add(lens);
  }

  // Rear safety strobe
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), tailBeaconMat);
  beacon.position.set(0, 1.56, 0.15);
  root.add(beacon);

  return { group: root, propeller, beacon };
}

