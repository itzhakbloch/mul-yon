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
export const BROOKLYN_FALLEN_LEAF_COUNT = 72;

// Exact Atlantic Ave tree canopy centers matching atlantic-ave.json streetFurniture.
export const BROOKLYN_LEAF_TREES = Object.freeze([
  Object.freeze({ x: 5.9, y: 4.5, z: 12.0 }),
  Object.freeze({ x: -5.9, y: 4.3, z: -0.5 }),
  Object.freeze({ x: 5.9, y: 4.7, z: -11.5 }),
  Object.freeze({ x: -5.9, y: 4.2, z: -22.0 })
]);

// Muted realistic October Brooklyn autumn palette (zero neon orange!).
export const BROOKLYN_LEAF_COLORS = Object.freeze([
  0xa87e38, // warm ochre
  0x8b4d2a, // dried sienna
  0xb69348, // faded golden amber
  0x733c24, // russet brown
  0x8e8644, // subtle olive-yellow
  0x996532  // toasted copper
]);

function createCurvedLeafGeometry(THREE, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
  // Lightweight 4-triangle cupped organic leaf card (~8.8 x 7.2 cm) mapped to one
  // tile of the 2x2 autumn leaf atlas so leaves catch light instead of reading flat.
  const geo = new THREE.BufferGeometry();
  const hw = 0.044;
  const hh = 0.036;
  const lift = 0.009;
  const um = (u0 + u1) * 0.5;
  const verts = new Float32Array([
    -hw,  lift, -hh,
     0.0, 0.0,  -hh,
     hw,  lift, -hh,
    -hw,  lift,  hh,
     0.0, 0.0,   hh,
     hw,  lift,  hh
  ]);
  const uvs = new Float32Array([
    u0, v0,
    um, v0,
    u1, v0,
    u0, v1,
    um, v1,
    u1, v1
  ]);
  geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex([0, 3, 4, 0, 4, 1, 1, 4, 5, 1, 5, 2]);
  if (typeof geo.computeVertexNormals === "function") geo.computeVertexNormals();
  return geo;
}

function drawLeafCell(ctx, cx, cy, kind) {
  ctx.save();
  ctx.translate(cx, cy);
  const grad = ctx.createRadialGradient(0, 4, 6, 0, 0, 56);
  grad.addColorStop(0.0, "#f5ecd8");
  grad.addColorStop(0.62, "#dccdb0");
  grad.addColorStop(1.0, "#a08968");
  ctx.fillStyle = grad;

  if (kind === 0) {
    // TL: London plane 5-lobe leaf
    ctx.beginPath();
    ctx.moveTo(0, 42);
    ctx.bezierCurveTo(-12, 28, -34, 34, -46, 20);
    ctx.bezierCurveTo(-36, 10, -40, 2, -52, -10);
    ctx.bezierCurveTo(-36, -12, -26, -16, -24, -34);
    ctx.bezierCurveTo(-14, -28, -10, -34, 0, -52);
    ctx.bezierCurveTo(10, -34, 14, -28, 24, -34);
    ctx.bezierCurveTo(26, -16, 36, -12, 52, -10);
    ctx.bezierCurveTo(40, 2, 36, 10, 46, 20);
    ctx.bezierCurveTo(34, 34, 12, 28, 0, 42);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#6c4e32";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 36); ctx.lineTo(0, 56); ctx.stroke();
    ctx.strokeStyle = "rgba(86, 54, 28, 0.56)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 36); ctx.lineTo(0, -44);
    ctx.moveTo(0, 12); ctx.lineTo(-36, -6); ctx.moveTo(0, 12); ctx.lineTo(36, -6);
    ctx.moveTo(0, 22); ctx.lineTo(-32, 16); ctx.moveTo(0, 22); ctx.lineTo(32, 16);
    ctx.stroke();
  } else if (kind === 1) {
    // TR: Serrated maple leaf (narrower pointed lobes)
    ctx.beginPath();
    ctx.moveTo(0, 40);
    ctx.lineTo(-14, 26); ctx.lineTo(-32, 32); ctx.lineTo(-26, 14);
    ctx.lineTo(-50, 4); ctx.lineTo(-34, -6); ctx.lineTo(-38, -18);
    ctx.lineTo(-20, -14); ctx.lineTo(-22, -36); ctx.lineTo(-8, -26);
    ctx.lineTo(0, -54); ctx.lineTo(8, -26); ctx.lineTo(22, -36);
    ctx.lineTo(20, -14); ctx.lineTo(38, -18); ctx.lineTo(34, -6);
    ctx.lineTo(50, 4); ctx.lineTo(26, 14); ctx.lineTo(32, 32);
    ctx.lineTo(14, 26);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#6c4e32";
    ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.moveTo(0, 34); ctx.lineTo(0, 56); ctx.stroke();
    ctx.strokeStyle = "rgba(86, 54, 28, 0.56)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 34); ctx.lineTo(0, -46);
    ctx.moveTo(0, 14); ctx.lineTo(-40, 2); ctx.moveTo(0, 14); ctx.lineTo(40, 2);
    ctx.moveTo(0, -6); ctx.lineTo(-20, -30); ctx.moveTo(0, -6); ctx.lineTo(20, -30);
    ctx.stroke();
  } else if (kind === 2) {
    // BL: Compound locust leaflets along central stem
    ctx.strokeStyle = "#6c4e32";
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(0, 48); ctx.lineTo(0, -44); ctx.stroke();
    const pairs = [[24, 18, -0.4], [6, 22, -0.35], [-12, 20, -0.25], [-28, 16, -0.2]];
    for (const [py, w, rot] of pairs) {
      for (const sx of [-1, 1]) {
        ctx.save();
        ctx.translate(sx * w, py);
        ctx.rotate(sx * rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, w * 0.9, 9.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.beginPath(); ctx.ellipse(0, -46, 8, 12, 0, 0, Math.PI * 2); ctx.fill();
  } else {
    // BR: Curled oval oak/elm leaf with serrated margin
    ctx.beginPath();
    ctx.moveTo(0, 46);
    ctx.bezierCurveTo(-24, 34, -36, 12, -30, -14);
    ctx.bezierCurveTo(-24, -32, -12, -46, 0, -54);
    ctx.bezierCurveTo(14, -46, 28, -32, 32, -10);
    ctx.bezierCurveTo(36, 16, 22, 34, 0, 46);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#6c4e32";
    ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.moveTo(0, 38); ctx.lineTo(0, 56); ctx.stroke();
    ctx.strokeStyle = "rgba(86, 54, 28, 0.56)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 40); ctx.lineTo(0, -48);
    for (const vy of [20, 4, -12, -28]) {
      ctx.moveTo(0, vy); ctx.lineTo(-20, vy - 10);
      ctx.moveTo(0, vy); ctx.lineTo(22, vy - 10);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function createAutumnLeafAtlasTexture(THREE) {
  if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext?.("2d");
    if (!ctx || typeof ctx.beginPath !== "function" || typeof ctx.bezierCurveTo !== "function") return null;
    ctx.clearRect(0, 0, 256, 256);
    // 2x2 atlas: TL(0), TR(1), BL(2), BR(3)
    drawLeafCell(ctx, 64, 66, 0);
    drawLeafCell(ctx, 192, 66, 1);
    drawLeafCell(ctx, 64, 194, 2);
    drawLeafCell(ctx, 192, 194, 3);
    const tex = new THREE.CanvasTexture(canvas);
    if ("colorSpace" in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  } catch {
    return null;
  }
}

export function writeAutumnLeafTransform(i, simTime, treeAnchors, outPos, outRot) {
  const anchor = treeAnchors[i % treeAnchors.length];
  const seed = i + 1;
  const speed = 0.065 + det01(seed, 19) * 0.055;
  const t = Number.isFinite(simTime) ? simTime : 0;
  const fall = ((t * speed + det01(seed, 23)) % 1 + 1) % 1;
  const gust = Math.sin(t * 0.35 + det01(seed, 41) * 6.28) * 0.18;
  const sway = t * (1.25 + det01(seed, 29) * 0.8) + seed * 1.7;
  const baseRadius = 0.32 + det01(seed, 31) * 0.95;
  // Bias drift gently street-ward so leaves stay beneath canopies & clear of storefront windows.
  const inward = anchor.x >= 0 ? -1 : 1;
  const rawX = anchor.x + inward * (0.28 + fall * 0.55 + Math.abs(gust)) + Math.sin(sway) * baseRadius * 0.42;
  outPos[0] = anchor.x >= 0 ? Math.min(6.18, rawX) : Math.max(-6.18, rawX);
  outPos[1] = Math.max(0.22, anchor.y - fall * (anchor.y - 0.22));
  outPos[2] = anchor.z + Math.cos(sway * 0.78) * baseRadius * 0.78 + fall * 0.24;
  // Aerodynamic rocking flutter + slow spiral tumble.
  outRot[0] = Math.sin(sway * 1.35) * 0.55;
  outRot[1] = sway * 0.65 + fall * 3.14;
  outRot[2] = Math.cos(sway * 1.15) * 0.62;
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
  const leafGeos = [];
  const leafMeshes = [];
  const fallenLeafMeshes = [];
  let leafMat = null;
  let leafTex = null;
  let qualityParticleScale = 1.0;
  let qualityLeafScale = 1.0;
  const LEAF_VARIANTS = 4;
  const LEAVES_PER_VARIANT = BROOKLYN_LEAF_COUNT / LEAF_VARIANTS; // 12 each = 48 total
  const FALLEN_PER_VARIANT = BROOKLYN_FALLEN_LEAF_COUNT / LEAF_VARIANTS; // 18 each = 72 total
  const leafScales = new Float32Array(BROOKLYN_LEAF_COUNT);
  for (let i = 0; i < BROOKLYN_LEAF_COUNT; i += 1) {
    leafScales[i] = 0.72 + det01(i + 13, 53) * 0.50;
  }

  if (typeof THREE.InstancedMesh === "function" && typeof THREE.BufferGeometry === "function" && leafDummy) {
    const tiles = [
      [0.02, 0.52, 0.48, 0.98],
      [0.52, 0.52, 0.98, 0.98],
      [0.02, 0.02, 0.48, 0.48],
      [0.52, 0.02, 0.98, 0.48]
    ];
    leafTex = createAutumnLeafAtlasTexture(THREE);
    const MatCtor = typeof THREE.MeshStandardMaterial === "function" ? THREE.MeshStandardMaterial : THREE.MeshBasicMaterial;
    leafMat = new MatCtor({
      color: 0xffffff,
      map: leafTex || null,
      alphaTest: leafTex ? 0.42 : 0,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide
    });
    if (leafMat.envMapIntensity !== undefined) leafMat.envMapIntensity = 0.22;

    for (let v = 0; v < LEAF_VARIANTS; v += 1) {
      const g = createCurvedLeafGeometry(THREE, ...tiles[v]);
      leafGeos.push(g);
      const im = new THREE.InstancedMesh(g, leafMat, LEAVES_PER_VARIANT);
      im.name = v === 0 ? "brooklyn-autumn-leaves" : `brooklyn-autumn-leaves-${v}`;
      im.frustumCulled = false;
      for (let k = 0; k < LEAVES_PER_VARIANT; k += 1) {
        const i = v * LEAVES_PER_VARIANT + k;
        if (typeof THREE.Color === "function" && typeof im.setColorAt === "function") {
          im.setColorAt(k, new THREE.Color(BROOKLYN_LEAF_COLORS[i % BROOKLYN_LEAF_COLORS.length]));
        }
        writeAutumnLeafTransform(i, 0, BROOKLYN_LEAF_TREES, leafPosScratch, leafRotScratch);
        leafDummy.position.set(leafPosScratch[0], leafPosScratch[1], leafPosScratch[2]);
        leafDummy.rotation.set(leafRotScratch[0], leafRotScratch[1], leafRotScratch[2]);
        const sc = leafScales[i];
        leafDummy.scale.set(sc, sc, sc);
        leafDummy.updateMatrix();
        im.setMatrixAt(k, leafDummy.matrix);
      }
      if (im.instanceMatrix) im.instanceMatrix.needsUpdate = true;
      rootGroup.add(im);
      leafMeshes.push(im);

      if (!isGreenpointPrimary) {
        const fm = new THREE.InstancedMesh(g, leafMat, FALLEN_PER_VARIANT);
        fm.name = v === 0 ? "brooklyn-fallen-leaves" : `brooklyn-fallen-leaves-${v}`;
        for (let k = 0; k < FALLEN_PER_VARIANT; k += 1) {
          const i = v * FALLEN_PER_VARIANT + k;
          const anchor = BROOKLYN_LEAF_TREES[i % BROOKLYN_LEAF_TREES.length];
          const sideSign = anchor.x >= 0 ? 1 : -1;
          const inGutter = (i % 3) !== 0;
          const spreadZ = (det01(i + 7, 61) - 0.5) * 3.4;
          const lx = inGutter
            ? sideSign * (5.26 + det01(i + 11, 67) * 0.20)
            : anchor.x + (det01(i + 17, 71) - 0.5) * 0.65;
          const ly = inGutter ? 0.022 : 0.188;
          const lz = anchor.z + spreadZ;
          leafDummy.position.set(lx, ly, lz);
          leafDummy.rotation.set(
            (det01(i + 3, 73) - 0.5) * 0.18,
            det01(i + 5, 79) * Math.PI * 2,
            (det01(i + 9, 83) - 0.5) * 0.18
          );
          const fsc = 0.78 + det01(i + 19, 89) * 0.52;
          leafDummy.scale.set(fsc, fsc, fsc);
          leafDummy.updateMatrix();
          fm.setMatrixAt(k, leafDummy.matrix);
          if (typeof THREE.Color === "function" && typeof fm.setColorAt === "function") {
            fm.setColorAt(k, new THREE.Color(BROOKLYN_LEAF_COLORS[(i + 2) % BROOKLYN_LEAF_COLORS.length]));
          }
        }
        if (fm.instanceMatrix) fm.instanceMatrix.needsUpdate = true;
        rootGroup.add(fm);
        fallenLeafMeshes.push(fm);
      }
    }
  }

  let disposed = false;

  function setQualityScale({ particleScale = 1.0, leafScale = 1.0 } = {}) {
    qualityParticleScale = Math.max(0, Math.min(1, Number(particleScale) || 0));
    qualityLeafScale = Math.max(0, Math.min(1, Number(leafScale) || 0));
    const perVar = Math.round(LEAVES_PER_VARIANT * qualityLeafScale);
    for (const im of leafMeshes) {
      im.count = perVar;
      im.visible = perVar > 0;
    }
    const perFallen = qualityLeafScale <= 0 ? 0 : Math.round(FALLEN_PER_VARIANT * Math.max(0.35, qualityLeafScale));
    for (const fm of fallenLeafMeshes) {
      fm.count = perFallen;
      fm.visible = perFallen > 0;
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
    if (leafMeshes.length > 0 && leafDummy && qualityLeafScale > 0) {
      const perVar = Math.min(LEAVES_PER_VARIANT, Math.round(LEAVES_PER_VARIANT * qualityLeafScale));
      for (let v = 0; v < leafMeshes.length; v += 1) {
        const im = leafMeshes[v];
        im.count = perVar;
        im.visible = perVar > 0;
        for (let k = 0; k < perVar; k += 1) {
          const i = v * LEAVES_PER_VARIANT + k;
          writeAutumnLeafTransform(i, simTime, BROOKLYN_LEAF_TREES, leafPosScratch, leafRotScratch);
          leafDummy.position.set(leafPosScratch[0], leafPosScratch[1], leafPosScratch[2]);
          leafDummy.rotation.set(leafRotScratch[0], leafRotScratch[1], leafRotScratch[2]);
          const sc = leafScales[i];
          leafDummy.scale.set(sc, sc, sc);
          leafDummy.updateMatrix();
          im.setMatrixAt(k, leafDummy.matrix);
        }
        if (im.instanceMatrix) im.instanceMatrix.needsUpdate = true;
      }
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
    for (const g of leafGeos) g?.dispose?.();
    leafGeos.length = 0;
    leafTex?.dispose?.();
    leafTex = null;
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
      leafInstances: leafMeshes.reduce((sum, im) => sum + im.count, 0),
      fallenLeafInstances: fallenLeafMeshes.reduce((sum, fm) => sum + fm.count, 0)
    }),
    dispose
  };
}
