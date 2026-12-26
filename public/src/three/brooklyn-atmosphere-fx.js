// Lightweight procedural atmospheric micro-FX for 1984 Brooklyn:
// street-grate/manhole steam wisps, woman_casual coffee-cup steam, and faint
// warm interior dust motes inside the 4 seamless walk-in storefronts.
// Zero external assets, zero per-frame allocations, clean dispose(), and
// cleanly frozen/hidden under reducedMotion.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export const BROOKLYN_ATMOSPHERE_FX_VERSION = 1;

export const BROOKLYN_STEAM_ANCHORS = Object.freeze([
  Object.freeze({ id: "steam-atlantic-manhole-1", street: "atlantic", x: -2.4, y: 0.05, z: 3.0, height: 1.55, spread: 0.34, count: 14 }),
  Object.freeze({ id: "steam-atlantic-grate-1", street: "atlantic", x: 5.15, y: 0.04, z: -6.0, height: 1.25, spread: 0.28, count: 12 }),
  Object.freeze({ id: "steam-greenpoint-manhole-1", street: "greenpoint", x: 2.8, y: 0.05, z: -8.0, height: 1.45, spread: 0.32, count: 12 })
]);

export const BROOKLYN_DUST_MOTE_ROOMS = Object.freeze([
  Object.freeze({ id: "corner-pharmacy", minX: 6.9, maxX: 12.1, minY: 0.5, maxY: 3.0, minZ: -23.5, maxZ: -14.5, count: 18 }),
  Object.freeze({ id: "empire-barber", minX: -12.1, maxX: -6.9, minY: 0.5, maxY: 3.0, minZ: -11.5, maxZ: -2.5, count: 18 }),
  Object.freeze({ id: "needle-groove", minX: 6.9, maxX: 12.1, minY: 0.5, maxY: 3.0, minZ: -11.5, maxZ: -2.5, count: 18 }),
  Object.freeze({ id: "marina-diner", minX: 6.9, maxX: 12.1, minY: 0.5, maxY: 3.0, minZ: 0.5, maxZ: 9.5, count: 20 })
]);

function det01(seed, salt) {
  let x = (seed * 374761393 + salt * 668265263) >>> 0;
  x = ((x ^ (x >>> 13)) * 1274126177) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/**
 * Pure deterministic update for one rising steam emitter slice (zero allocations).
 */
export function writeSteamEmitterPositions(arr, offsetFloats, count, simTime, origin, maxHeight, spread) {
  const ox = origin[0];
  const oy = origin[1];
  const oz = origin[2];
  const tBase = Number.isFinite(simTime) ? simTime : 0;
  for (let i = 0; i < count; i += 1) {
    const phase = det01(i + 17, 3);
    const speed = 0.24 + det01(i + 31, 7) * 0.18;
    const life = ((tBase * speed + phase) % 1 + 1) % 1;
    const swirl = tBase * 0.8 + i * 1.9;
    const drift = life * spread;
    const idx = (offsetFloats + i) * 3;
    arr[idx] = ox + Math.sin(swirl) * drift + life * 0.18;
    arr[idx + 1] = oy + life * maxHeight;
    arr[idx + 2] = oz + Math.cos(swirl * 0.83) * drift;
  }
}

export const BROOKLYN_LEAF_COUNT = 48;

export const BROOKLYN_LEAF_TREES = Object.freeze([
  Object.freeze({ x: -5.4, y: 4.8, z: -15.0 }),
  Object.freeze({ x: 5.4, y: 4.8, z: -15.0 }),
  Object.freeze({ x: -5.4, y: 4.6, z: 14.0 }),
  Object.freeze({ x: 5.4, y: 4.6, z: 12.0 })
]);

export function writeAutumnLeafTransform(i, simTime, treeAnchors, outPos, outRot) {
  const anchor = treeAnchors[i % treeAnchors.length];
  const seed = i + 1;
  const speed = 0.09 + det01(seed, 19) * 0.07;
  const t = Number.isFinite(simTime) ? simTime : 0;
  const fall = ((t * speed + det01(seed, 23)) % 1 + 1) % 1;
  const sway = t * (0.9 + det01(seed, 29) * 0.6) + seed * 1.7;
  const baseRadius = 0.8 + det01(seed, 31) * 2.4;
  outPos[0] = anchor.x + Math.sin(sway) * baseRadius * 0.55 + fall * 0.65;
  outPos[1] = Math.max(0.22, anchor.y - fall * (anchor.y - 0.22));
  outPos[2] = anchor.z + Math.cos(sway * 0.8) * baseRadius * 0.55;
  outRot[0] = sway * 0.7;
  outRot[1] = sway * 1.1;
  outRot[2] = Math.sin(sway * 1.3) * 0.6;
}

export function createBrooklynAtmosphereFx({
  THREE,
  parent,
  softParticleTex = null,
  isGreenpointPrimary = false,
  parallelOffsetX = 0,
  reducedMotion = false,
  disposables = null
} = {}) {
  if (!THREE || !parent || typeof THREE.BufferGeometry !== "function" || typeof THREE.Points !== "function") {
    return {
      enabled: false,
      addSteamAnchor: () => {},
      setCoffeeOrigin: () => {},
      setQualityScale: () => {},
      update: () => {},
      getStats: () => ({ enabled: false, steamEmitters: 0, steamParticles: 0, dustParticles: 0, leafInstances: 0 }),
      dispose: () => {}
    };
  }

  const rootGroup = new THREE.Group();
  rootGroup.name = "brooklyn-atmosphere-fx";
  parent.add(rootGroup);

  const steamAnchors = [];
  for (const a of BROOKLYN_STEAM_ANCHORS) {
    if (isGreenpointPrimary && a.street !== "greenpoint") continue;
    const ox = a.street === "greenpoint" && !isGreenpointPrimary ? parallelOffsetX : 0;
    steamAnchors.push({
      id: a.id,
      origin: [a.x + ox, a.y, a.z],
      height: a.height,
      spread: a.spread,
      count: a.count
    });
  }

  // Reserve optional slots for extra steam vents (e.g. M10 nyc_steam_stack) + coffee cup.
  const MAX_EXTRA_STEAM = 48;
  const COFFEE_PARTICLES = 8;
  const baseSteamCount = steamAnchors.reduce((sum, a) => sum + a.count, 0);
  const totalSteamCapacity = baseSteamCount + MAX_EXTRA_STEAM + COFFEE_PARTICLES;
  const extraAnchors = [];
  let extraUsed = 0;

  const steamPositions = new Float32Array(totalSteamCapacity * 3);
  steamPositions.fill(-999);
  const steamGeo = new THREE.BufferGeometry();
  const steamAttr = new THREE.BufferAttribute(steamPositions, 3);
  steamGeo.setAttribute("position", steamAttr);
  const steamMat = new THREE.PointsMaterial({
    color: 0xe6e4dc,
    map: softParticleTex || null,
    size: 0.48,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.24,
    depthWrite: false
  });
  const steamPoints = new THREE.Points(steamGeo, steamMat);
  steamPoints.name = "brooklyn-steam-wisps";
  steamPoints.frustumCulled = false;
  rootGroup.add(steamPoints);

  // Subtle warm coffee steam emitter (separate smaller sprite size).
  let coffeeOriginProvider = null;
  const coffeePositions = new Float32Array(COFFEE_PARTICLES * 3);
  coffeePositions.fill(-999);
  const coffeeGeo = new THREE.BufferGeometry();
  const coffeeAttr = new THREE.BufferAttribute(coffeePositions, 3);
  coffeeGeo.setAttribute("position", coffeeAttr);
  const coffeeMat = new THREE.PointsMaterial({
    color: 0xf4f0e8,
    map: softParticleTex || null,
    size: 0.11,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.26,
    depthWrite: false
  });
  const coffeePoints = new THREE.Points(coffeeGeo, coffeeMat);
  coffeePoints.name = "brooklyn-coffee-steam";
  coffeePoints.frustumCulled = false;
  rootGroup.add(coffeePoints);

  // Faint warm interior dust motes inside the 4 seamless walk-in storefronts.
  const dustRooms = isGreenpointPrimary ? [] : BROOKLYN_DUST_MOTE_ROOMS;
  const totalDust = dustRooms.reduce((sum, r) => sum + r.count, 0);
  const dustPositions = new Float32Array(Math.max(1, totalDust) * 3);
  const dustBase = new Float32Array(Math.max(1, totalDust) * 3);
  let di = 0;
  for (let ri = 0; ri < dustRooms.length; ri += 1) {
    const r = dustRooms[ri];
    for (let i = 0; i < r.count; i += 1) {
      const bx = r.minX + det01(ri * 97 + i, 11) * (r.maxX - r.minX);
      const by = r.minY + det01(ri * 97 + i, 19) * (r.maxY - r.minY);
      const bz = r.minZ + det01(ri * 97 + i, 29) * (r.maxZ - r.minZ);
      dustBase[di * 3] = bx;
      dustBase[di * 3 + 1] = by;
      dustBase[di * 3 + 2] = bz;
      dustPositions[di * 3] = bx;
      dustPositions[di * 3 + 1] = by;
      dustPositions[di * 3 + 2] = bz;
      di += 1;
    }
  }
  const dustGeo = new THREE.BufferGeometry();
  const dustAttr = new THREE.BufferAttribute(dustPositions, 3);
  dustGeo.setAttribute("position", dustAttr);
  const dustMat = new THREE.PointsMaterial({
    color: 0xffe4b2,
    map: softParticleTex || null,
    size: 0.06,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.34,
    depthWrite: false
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.name = "brooklyn-interior-dust-motes";
  dustPoints.visible = totalDust > 0;
  rootGroup.add(dustPoints);

  const coffeeScratch = [0, 0, 0];
  const leafPosScratch = [0, 0, 0];
  const leafRotScratch = [0, 0, 0];
  const leafDummy = typeof THREE.Object3D === "function" ? new THREE.Object3D() : null;
  let leafMesh = null;
  let leafGeo = null;
  let leafMat = null;
  let qualityParticleScale = 1.0;
  let qualityLeafScale = 1.0;

  if (typeof THREE.InstancedMesh === "function" && typeof THREE.PlaneGeometry === "function" && leafDummy) {
    leafGeo = new THREE.PlaneGeometry(0.11, 0.075);
    leafMat = new THREE.MeshBasicMaterial({
      color: 0xc87d2e,
      side: THREE.DoubleSide
    });
    leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, BROOKLYN_LEAF_COUNT);
    leafMesh.name = "brooklyn-autumn-leaves";
    leafMesh.frustumCulled = false;
    const leafColors = [0xc87d2e, 0xd89b3c, 0xa84f2a, 0xbfa048];
    for (let i = 0; i < BROOKLYN_LEAF_COUNT; i += 1) {
      if (typeof THREE.Color === "function" && typeof leafMesh.setColorAt === "function") {
        leafMesh.setColorAt(i, new THREE.Color(leafColors[i % leafColors.length]));
      }
      writeAutumnLeafTransform(i, 0, BROOKLYN_LEAF_TREES, leafPosScratch, leafRotScratch);
      leafDummy.position.set(leafPosScratch[0], leafPosScratch[1], leafPosScratch[2]);
      leafDummy.rotation.set(leafRotScratch[0], leafRotScratch[1], leafRotScratch[2]);
      leafDummy.updateMatrix();
      leafMesh.setMatrixAt(i, leafDummy.matrix);
    }
    if (leafMesh.instanceMatrix) leafMesh.instanceMatrix.needsUpdate = true;
    rootGroup.add(leafMesh);
  }

  let disposed = false;

  function setQualityScale({ particleScale = 1.0, leafScale = 1.0 } = {}) {
    qualityParticleScale = Math.max(0, Math.min(1, Number(particleScale) || 0));
    qualityLeafScale = Math.max(0, Math.min(1, Number(leafScale) || 0));
    if (leafMesh) {
      const targetLeaves = Math.round(BROOKLYN_LEAF_COUNT * qualityLeafScale);
      leafMesh.count = targetLeaves;
      leafMesh.visible = targetLeaves > 0;
    }
    steamPoints.visible = qualityParticleScale > 0;
    dustPoints.visible = totalDust > 0 && qualityParticleScale > 0;
  }

  function addSteamAnchor(x, y, z, { height = 1.65, spread = 0.38, count = 16, id = "steam-extra" } = {}) {
    if (disposed || extraUsed + count > MAX_EXTRA_STEAM) return false;
    extraAnchors.push({
      id,
      origin: [x, y, z],
      height,
      spread,
      count,
      offset: baseSteamCount + extraUsed
    });
    extraUsed += count;
    return true;
  }

  function setCoffeeOrigin(fnOrArr) {
    coffeeOriginProvider = fnOrArr || null;
  }

  function update(_dt, simTime, { reducedMotion: rm = reducedMotion } = {}) {
    if (disposed) return;
    if (rm) {
      steamPoints.visible = false;
      coffeePoints.visible = false;
      dustPoints.visible = totalDust > 0 && qualityParticleScale > 0;
      return;
    }
    if (leafMesh && leafDummy && qualityLeafScale > 0) {
      const activeLeaves = Math.min(BROOKLYN_LEAF_COUNT, Math.round(BROOKLYN_LEAF_COUNT * qualityLeafScale));
      leafMesh.count = activeLeaves;
      leafMesh.visible = activeLeaves > 0;
      for (let i = 0; i < activeLeaves; i += 1) {
        writeAutumnLeafTransform(i, simTime, BROOKLYN_LEAF_TREES, leafPosScratch, leafRotScratch);
        leafDummy.position.set(leafPosScratch[0], leafPosScratch[1], leafPosScratch[2]);
        leafDummy.rotation.set(leafRotScratch[0], leafRotScratch[1], leafRotScratch[2]);
        leafDummy.updateMatrix();
        leafMesh.setMatrixAt(i, leafDummy.matrix);
      }
      if (leafMesh.instanceMatrix) leafMesh.instanceMatrix.needsUpdate = true;
    }
    steamPoints.visible = qualityParticleScale > 0;
    if (qualityParticleScale <= 0) {
      coffeePoints.visible = false;
      dustPoints.visible = false;
      return;
    }
    let offset = 0;
    for (let i = 0; i < steamAnchors.length; i += 1) {
      const a = steamAnchors[i];
      writeSteamEmitterPositions(steamPositions, offset, a.count, simTime, a.origin, a.height, a.spread);
      offset += a.count;
    }
    for (let i = 0; i < extraAnchors.length; i += 1) {
      const a = extraAnchors[i];
      writeSteamEmitterPositions(steamPositions, a.offset, a.count, simTime, a.origin, a.height, a.spread);
    }
    steamAttr.needsUpdate = true;

    const coffeeOrigin = typeof coffeeOriginProvider === "function"
      ? coffeeOriginProvider(coffeeScratch)
      : (Array.isArray(coffeeOriginProvider) ? coffeeOriginProvider : null);
    if (coffeeOrigin && Number.isFinite(coffeeOrigin[0])) {
      coffeePoints.visible = true;
      writeSteamEmitterPositions(coffeePositions, 0, COFFEE_PARTICLES, simTime, coffeeOrigin, 0.36, 0.06);
      coffeeAttr.needsUpdate = true;
    } else {
      coffeePoints.visible = false;
    }

    if (totalDust > 0) {
      dustPoints.visible = true;
      const t = Number.isFinite(simTime) ? simTime : 0;
      for (let i = 0; i < totalDust; i += 1) {
        const p = i * 3;
        dustPositions[p] = dustBase[p] + Math.sin(t * 0.25 + i * 1.1) * 0.14;
        dustPositions[p + 1] = dustBase[p + 1] + Math.sin(t * 0.18 + i * 0.7) * 0.10;
        dustPositions[p + 2] = dustBase[p + 2] + Math.cos(t * 0.21 + i * 1.3) * 0.14;
      }
      dustAttr.needsUpdate = true;
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    steamGeo.dispose();
    steamMat.dispose();
    coffeeGeo.dispose();
    coffeeMat.dispose();
    dustGeo.dispose();
    dustMat.dispose();
    leafGeo?.dispose?.();
    leafMat?.dispose?.();
    if (rootGroup.parent) rootGroup.parent.remove(rootGroup);
  }

  if (Array.isArray(disposables)) disposables.push({ dispose });

  return {
    enabled: true,
    addSteamAnchor,
    setCoffeeOrigin,
    setQualityScale,
    update,
    getStats: () => ({
      enabled: !disposed,
      steamEmitters: steamAnchors.length + extraAnchors.length,
      steamParticles: baseSteamCount + extraUsed,
      dustParticles: totalDust,
      leafInstances: leafMesh ? leafMesh.count : 0
    }),
    dispose
  };
}
