// Tracked material tinting helpers and static prop builders for Brooklyn GLB
// cast characters (walker, cigarette + ember, newspaper, coffee cups).
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

// --- woman_casual warm skin tint ---
// Vertex-weighted sampling of the embedded skin_d textures (Node probe):
// woman_casual mean RGB (197,152,120) luma ~162 vs man_smoker (171,101,73)
// luma ~119. Her atlas is clearly over-bright/less saturated, so multiply her
// (shared) skin material by a subtle warm tint. Applied once per material.
export const WOMAN_CASUAL_SKIN_TINT = Object.freeze([0.84, 0.70, 0.58]);

export function applyWomanCasualSkinTint(root, tint = WOMAN_CASUAL_SKIN_TINT) {
  if (!root || typeof root.traverse !== "function") return 0;
  let applied = 0;
  const seen = new Set();
  root.traverse(node => {
    if (!node?.isMesh || !node.material) return;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (const mat of mats) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);
      const name = String(mat.name || "").toLowerCase();
      if (!name.includes("skin")) continue;
      if (mat.userData && mat.userData.__mulyonWarmSkinTint) continue;
      if (typeof mat.color?.setRGB !== "function") continue;
      mat.color.setRGB(tint[0], tint[1], tint[2]);
      if (mat.userData && typeof mat.userData === "object") mat.userData.__mulyonWarmSkinTint = true;
      applied += 1;
    }
  });
  return applied;
}

// --- Distinct outfit tint for cloned GLB characters (pharmacy browser) ---
// Clones only the matched top/pants materials and registers each clone in
// `owned` so disposal can free them. Never mutates shared prototype materials.
export function applyDistinctOutfitTint(root, { top = null, pants = null, hair = null } = {}, owned = null) {
  if (!root || typeof root.traverse !== "function") return 0;
  let clonedCount = 0;
  const matches = (name, keys) => keys.some(k => name.includes(k));
  root.traverse(node => {
    if (!node?.isMesh || !node.material) return;
    const isArray = Array.isArray(node.material);
    const mats = isArray ? node.material : [node.material];
    let changed = false;
    const next = mats.map(mat => {
      if (!mat || typeof mat.clone !== "function" || typeof mat.color?.setRGB !== "function") return mat;
      const name = String(mat.name || "").toLowerCase();
      let tint = null;
      if (top && matches(name, ["sweater", "pullover", "knit", "top", "shirt", "coat", "jacket", "dress"])) tint = top;
      else if (pants && matches(name, ["pant", "trouser", "jean", "skirt", "bottom"])) tint = pants;
      else if (hair && name.includes("hair")) tint = hair;
      if (!tint) return mat;
      const copy = mat.clone();
      copy.color.setRGB(tint[0], tint[1], tint[2]);
      if (Array.isArray(owned)) owned.push(copy);
      changed = true;
      clonedCount += 1;
      return copy;
    });
    if (changed) node.material = isArray ? next : next[0];
  });
  return clonedCount;
}

export function trackLocalDisposable(localList, sharedDisposables, resource) {
  if (!resource) return resource;
  localList.push(resource);
  if (Array.isArray(sharedDisposables)) sharedDisposables.push(resource);
  return resource;
}

export function buildMedicalWalkerProp(THREE, localOwned, sharedDisposables) {
  const group = new THREE.Group();
  group.name = "old-man-medical-walker";

  const alumMat = trackLocalDisposable(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({
    color: 0x9aa2a8,
    metalness: 0.78,
    roughness: 0.42,
    envMapIntensity: 0.65
  }));
  const gripMat = trackLocalDisposable(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({
    color: 0x1e1f22,
    metalness: 0.02,
    roughness: 0.92
  }));
  const tipMat = trackLocalDisposable(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({
    color: 0x18191b,
    metalness: 0.01,
    roughness: 0.95
  }));

  const tubeR = 0.0125;
  const halfW = 0.22;
  const frontZ = 0.14;
  const rearZ = -0.14;
  const gripY = 0.85;
  const tipH = 0.036;
  const legH = gripY - tipH;

  const legGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(tubeR, tubeR, legH, 8));
  const tipGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(tubeR * 1.38, tubeR * 1.52, tipH, 8));
  const wheelGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.036, 0.036, 0.022, 10));
  wheelGeo.rotateZ(Math.PI * 0.5);
  const railGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(tubeR, tubeR, frontZ - rearZ, 8));
  railGeo.rotateX(Math.PI * 0.5);
  const gripGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(tubeR * 1.52, tubeR * 1.52, 0.135, 8));
  gripGeo.rotateX(Math.PI * 0.5);
  const crossGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(tubeR * 0.95, tubeR * 0.95, halfW * 2, 8));
  crossGeo.rotateZ(Math.PI * 0.5);
  const braceGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(tubeR * 0.78, tubeR * 0.78, frontZ - rearZ, 6));
  braceGeo.rotateX(Math.PI * 0.5);

  for (const sx of [-halfW, halfW]) {
    // Front legs with small 1984 rubber-tired front casters (grounded at y = 0.000).
    const fLeg = new THREE.Mesh(legGeo, alumMat);
    fLeg.position.set(sx, tipH + legH * 0.5, frontZ);
    fLeg.castShadow = true;
    const fWheel = new THREE.Mesh(wheelGeo, tipMat);
    fWheel.position.set(sx, 0.036, frontZ);
    fWheel.castShadow = true;

    // Rear legs with thick rubber anti-slip tips (grounded at y = 0.000).
    const rLeg = new THREE.Mesh(legGeo, alumMat);
    rLeg.position.set(sx, tipH + legH * 0.5, rearZ);
    rLeg.castShadow = true;
    const rTip = new THREE.Mesh(tipGeo, tipMat);
    rTip.position.set(sx, tipH * 0.5, rearZ);

    // Top side handle rail + dark foam handgrip.
    const rail = new THREE.Mesh(railGeo, alumMat);
    rail.position.set(sx, gripY, 0);
    const grip = new THREE.Mesh(gripGeo, gripMat);
    grip.position.set(sx, gripY + 0.002, -0.02);

    // Mid-height side stabilizer brace.
    const brace = new THREE.Mesh(braceGeo, alumMat);
    brace.position.set(sx, 0.44, 0);

    group.add(fLeg, fWheel, rLeg, rTip, rail, grip, brace);
  }

  // Dual front horizontal crossbars (upper & lower).
  const crossTop = new THREE.Mesh(crossGeo, alumMat);
  crossTop.position.set(0, 0.74, frontZ);
  crossTop.castShadow = true;
  const crossMid = new THREE.Mesh(crossGeo, alumMat);
  crossMid.position.set(0, 0.40, frontZ);

  group.add(crossTop, crossMid);
  group.position.set(0, 0, 0.34);
  return group;
}

export function buildCigaretteProp(THREE, wristWorldScale, localOwned, sharedDisposables) {
  const invScale = wristWorldScale > 1e-4 ? 1 / wristWorldScale : 1;
  const group = new THREE.Group();
  group.name = "glb-smoker-cigarette";
  group.scale.setScalar(invScale);
  // Filter seated snugly between curled index/middle base knuckles of wrist.R, lit tip outward.
  // Nudged slightly along -dirToEmber so the filter mouth-end lands at the lips during inhale peak.
  const dirToEmber = new THREE.Vector3(0.72, -0.32, 0.62).normalize();
  const mouthNudge = 0.018;
  group.position.set(
    (-0.010 - dirToEmber.x * mouthNudge) * invScale,
    (0.112 - dirToEmber.y * mouthNudge) * invScale,
    (0.008 - dirToEmber.z * mouthNudge) * invScale
  );
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirToEmber);

  const paperGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.0052, 0.0052, 0.082, 8));
  const paperMat = trackLocalDisposable(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0xf2eee5, roughness: 0.84, metalness: 0 }));
  const paper = new THREE.Mesh(paperGeo, paperMat);
  paper.name = "glb-smoker-paper";

  const filterGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.0055, 0.0055, 0.022, 8));
  const filterMat = trackLocalDisposable(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0xc9965c, roughness: 0.86, metalness: 0 }));
  const filter = new THREE.Mesh(filterGeo, filterMat);
  filter.name = "glb-smoker-filter";
  filter.position.y = -0.0305;

  const emberGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.SphereGeometry(0.0072, 6, 5));
  const emberMat = trackLocalDisposable(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({
    color: 0xff9254,
    emissive: 0xff5a1f,
    emissiveIntensity: 1.8,
    roughness: 0.45,
    metalness: 0
  }));
  const ember = new THREE.Mesh(emberGeo, emberMat);
  ember.name = "glb-smoker-ember";
  ember.position.y = 0.044;

  group.add(paper, filter, ember);
  return { group, ember };
}

export function buildNewspaperProp(THREE, localOwned, sharedDisposables) {
  const group = new THREE.Group();
  group.name = "elder-guard-newspaper";
  // Held slightly tilted in front of seated chest/lap (GLB faces +Z).
  group.position.set(0, 0.82, 0.34);
  group.rotation.set(-0.42, 0, 0);

  const paperMat = trackLocalDisposable(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({
    color: 0xeee6d3,
    roughness: 0.94,
    metalness: 0,
    side: THREE.DoubleSide
  }));
  const headlineMat = trackLocalDisposable(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({
    color: 0x3b352d,
    roughness: 0.9,
    metalness: 0
  }));
  const spineMat = trackLocalDisposable(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({
    color: 0xc8bfa9,
    roughness: 0.95,
    metalness: 0
  }));

  const pageGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.PlaneGeometry(0.21, 0.28));
  const leftPage = new THREE.Mesh(pageGeo, paperMat);
  leftPage.position.set(-0.10, 0, 0.015);
  leftPage.rotation.y = -0.22;

  const rightPage = new THREE.Mesh(pageGeo, paperMat);
  rightPage.position.set(0.10, 0, 0.015);
  rightPage.rotation.y = 0.22;

  const spineGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.006, 0.006, 0.28, 6));
  const spine = new THREE.Mesh(spineGeo, spineMat);
  spine.position.set(0, 0, 0.038);

  const bandGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.BoxGeometry(0.15, 0.028, 0.004));
  const mast = new THREE.Mesh(bandGeo, headlineMat);
  mast.position.set(-0.10, 0.095, 0.012);
  mast.rotation.y = -0.22;

  group.add(leftPage, rightPage, spine, mast);
  return group;
}

export function buildCoffeeCupProp(THREE, offset, localOwned, sharedDisposables) {
  const group = new THREE.Group();
  group.name = "elder-guard-coffee-cup";
  group.position.set(offset[0], offset[1], offset[2]);

  const cupGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.036, 0.028, 0.094, 12));
  const cupMat = trackLocalDisposable(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.78, metalness: 0 }));
  const cup = new THREE.Mesh(cupGeo, cupMat);
  cup.position.y = 0.047;

  const sleeveGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.0345, 0.0315, 0.042, 12));
  const sleeveMat = trackLocalDisposable(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0x8f5d3a, roughness: 0.9, metalness: 0 }));
  const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
  sleeve.position.y = 0.046;

  const lidGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.039, 0.037, 0.014, 12));
  const lidMat = trackLocalDisposable(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.68, metalness: 0 }));
  const lid = new THREE.Mesh(lidGeo, lidMat);
  lid.position.y = 0.098;

  group.add(cup, sleeve, lid);
  return group;
}

export function buildHandCoffeeCupProp(THREE, localOwned, sharedDisposables) {
  const group = new THREE.Group();
  group.name = "woman-casual-coffee-cup";
  // Real-world ~9.6cm tall paper coffee cup, origin centered vertically at sleeve grip center
  // so the cup sits upright firmly inside the curled left palm in every clip.
  const cupGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.035, 0.027, 0.092, 14));
  const cupMat = trackLocalDisposable(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.78, metalness: 0 }));
  const cup = new THREE.Mesh(cupGeo, cupMat);
  cup.position.y = 0.0;

  const sleeveGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.0342, 0.031, 0.042, 14));
  const sleeveMat = trackLocalDisposable(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0x8f5d3a, roughness: 0.9, metalness: 0 }));
  const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
  sleeve.position.y = -0.002;

  const lidGeo = trackLocalDisposable(localOwned, sharedDisposables, new THREE.CylinderGeometry(0.0378, 0.0365, 0.011, 14));
  const lidMat = trackLocalDisposable(localOwned, sharedDisposables, new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.68, metalness: 0 }));
  const lid = new THREE.Mesh(lidGeo, lidMat);
  lid.position.y = 0.048;

  group.add(cup, sleeve, lid);
  return group;
}

/**
 * Build and attach role-appropriate static props (smoker cigarette + ember,
 * crossing-elder medical walker, seated reader newspaper, handheld or bench
 * coffee cup) to an instantiated GLB character wrapper.
 */
export function mountGlbCastProps(THREE, {
  wrapper,
  instance,
  spec,
  ud,
  wristR,
  wristL,
  benchSeatOffsetY,
  localOwned,
  disposables
}) {
  const scaleScratch = new THREE.Vector3(1, 1, 1);

  // Smoker cigarette + glowing ember mounted to right wrist bone.
  let cigarette = null;
  let emberMesh = null;
  let cigFilterMesh = null;
  if (spec.role === "smoker" && wristR) {
    const wristScaleR = typeof wristR.getWorldScale === "function"
      ? (wristR.getWorldScale(scaleScratch).y || instance.scale?.y || 1)
      : (instance.scale?.y || 1);
    const built = buildCigaretteProp(THREE, wristScaleR, localOwned, disposables);
    wristR.add(built.group);
    cigarette = built.group;
    emberMesh = built.ember;
    cigFilterMesh = cigarette.getObjectByName?.("glb-smoker-filter") || null;
    ud.cigaretteMesh = cigarette;
    ud.emberMesh = emberMesh;
  }

  // 1984 folding brushed-aluminum medical walker for old_man_walker (NO cane).
  let walkerMesh = null;
  if (spec.role === "crossing-elder") {
    walkerMesh = buildMedicalWalkerProp(THREE, localOwned, disposables);
    wrapper.add(walkerMesh);
    ud.walkerMesh = walkerMesh;
  }

  // Seated reader props: newspaper in hands/lap + coffee cup grounded on bench slat.
  let newspaperMesh = null;
  let coffeeCupMesh = null;
  if (spec.hasNewspaper) {
    newspaperMesh = buildNewspaperProp(THREE, localOwned, disposables);
    wrapper.add(newspaperMesh);
    ud.newspaperMesh = newspaperMesh;
  }
  // Handheld coffee cup mounted directly to wrist.L (world scale ~1.0, stabilized upright in applyLife).
  if (spec.hasHandCoffeeCup && wristL) {
    const wristScaleL = typeof wristL.getWorldScale === "function"
      ? (wristL.getWorldScale(scaleScratch).y || instance.scale?.y || 1)
      : (instance.scale?.y || 1);
    const wristScaleLInv = wristScaleL > 1e-4 ? 1 / wristScaleL : 1;
    coffeeCupMesh = buildHandCoffeeCupProp(THREE, localOwned, disposables);
    coffeeCupMesh.scale.setScalar(wristScaleLInv);
    coffeeCupMesh.position.set(0.0, 0.085 * wristScaleLInv, 0.02 * wristScaleLInv);
    wristL.add(coffeeCupMesh);
    ud.coffeeCupMesh = coffeeCupMesh;
  } else if (spec.hasCoffeeCup) {
    const offset = Array.isArray(spec.coffeeCupOffset)
      ? spec.coffeeCupOffset
      : [-0.42, benchSeatOffsetY, -0.02];
    coffeeCupMesh = buildCoffeeCupProp(THREE, offset, localOwned, disposables);
    wrapper.add(coffeeCupMesh);
    ud.coffeeCupMesh = coffeeCupMesh;
  }

  return { cigarette, emberMesh, cigFilterMesh, walkerMesh, newspaperMesh, coffeeCupMesh };
}
