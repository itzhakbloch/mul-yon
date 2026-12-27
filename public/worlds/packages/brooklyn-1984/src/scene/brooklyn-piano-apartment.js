// Cozy 1984 2nd-floor Brooklyn Piano Apartment (`piano_apartment`) above Empire Barber.
// Features:
//   - Walkable solid wooden staircase from street vestibule (Y=0.19) up to landing (Y=3.55)
//   - Upper landing with partition wall & doorway opening for CLOSED hinged apartment door
//   - Warm honey hardwood floor, cream plaster walls, ceiling (headroom 2.75m >= 2.35m)
//   - Persian woven rug, brass floor lamp (PointLight), cast-iron radiator, swaying curtains
//   - Clear 2nd-floor windows looking straight DOWN onto Atlantic Ave
//   - upright_piano.glb + piano_bench.glb + cloned man_suit pianist (0 MB extra VRAM!)
//   - Pianist animation playback & gentle emotional sway synced to piano-envelope.json
// Pure math helpers stay Node-runnable. Zero external URLs, zero innerHTML, zero Hebrew.

export const PIANO_APARTMENT_BOUNDS = Object.freeze({
  buildingId: "empire-barber",
  minX: -12.25,
  maxX: -6.75,
  minZ: -9.90,
  maxZ: -2.25,
  innerMinX: -12.20,
  innerMaxX: -6.75,
  innerMinZ: -9.85,
  innerMaxZ: -2.28,
  floorY: 3.55,
  ceilingY: 6.30,
  doorCenter: Object.freeze([-11.40, 4.65, -9.90]),
  pianoWorldPos: Object.freeze([-10.55, 3.55, -5.85]),
  pianoKeyboardWorldPos: Object.freeze([-10.25, 4.28, -5.85]),
  benchWorldPos: Object.freeze([-9.92, 3.55, -5.85]),
  pianistWorldPos: Object.freeze([-9.98, 3.69, -5.85]),
  label: "2nd-Floor Piano Apartment",
  zoneId: "piano_apartment"
});

export const PIANO_STAIR_SPEC = Object.freeze({
  id: "piano-apartment-stairs",
  kind: "ramp",
  axis: "x",
  minX: -11.20,
  maxX: -7.20,
  minZ: -11.75,
  maxZ: -10.00,
  startCoord: -7.20,
  endCoord: -11.20,
  startY: 0.19,
  endY: 3.55,
  entryMinY: -0.25,
  entryMaxY: 4.30
});

export const PIANO_LANDING_SLAB = Object.freeze({
  id: "piano-apartment-landing",
  kind: "slab",
  minX: -12.30,
  maxX: -11.15,
  minZ: -11.78,
  maxZ: -9.75,
  y: 3.55,
  entryMinY: 2.80,
  entryMaxY: 4.40
});

export const PIANO_ROOM_SLAB = Object.freeze({
  id: "piano-apartment-floor",
  kind: "slab",
  minX: -12.30,
  maxX: -6.70,
  minZ: -9.95,
  maxZ: -2.20,
  y: 3.55,
  entryMinY: 2.80,
  entryMaxY: 4.40
});

export const PIANO_VESTIBULE_SLAB = Object.freeze({
  id: "piano-vestibule-floor",
  kind: "slab",
  minX: -7.30,
  maxX: -6.50,
  minZ: -11.75,
  maxZ: -10.00,
  y: 0.19,
  entryMinY: -0.3,
  entryMaxY: 0.9
});

export function isPointInPianoApartment(x, y, z) {
  const b = PIANO_APARTMENT_BOUNDS;
  const feetY = y - 1.65;
  return (
    feetY >= b.floorY - 0.55 &&
    feetY <= b.ceilingY &&
    x >= b.minX &&
    x <= b.maxX &&
    z >= b.minZ &&
    z <= b.maxZ
  );
}

/**
 * Sample piano-envelope.json deterministically at `trackTimeSeconds` (loops).
 * v2 adds spectral features (onset, band energies, centroidHz, dominantKey).
 * dominantKey is a monophonic spectral estimate (nearest white-key 0..51), not MIDI polyphony.
 */
export function samplePianoEnvelope(envelope, trackTimeSeconds = 0) {
  const frames = envelope?.frames;
  if (!Array.isArray(frames) || frames.length === 0) {
    return {
      rms: 0.45, energy: 0.45, rest: false, timeScale: 0.50, swayRad: 0.03,
      onset: 0, lowEnergy: 0.2, midEnergy: 0.2, highEnergy: 0.1, centroidHz: 440, dominantKey: 24
    };
  }
  const dur = Math.max(0.1, Number(envelope.durationSeconds) || frames.length * 0.1);
  const hz = Math.max(1, Number(envelope.envelopeHz) || 10);
  const t = ((trackTimeSeconds % dur) + dur) % dur;
  const idx = Math.min(frames.length - 1, Math.round(t * hz));
  const f = frames[idx] || { rms: 0.4, energy: 0.4, rest: false };
  const energy = Math.max(0, Math.min(1, Number(f.energy) || 0));
  const rest = Boolean(f.rest);
  // During true silence/rest (including opening silence) the pianist stays calm and no keys press.
  const timeScale = rest ? 0 : (0.44 + energy * 0.14);
  const swayRad = rest ? 0.008 : (0.018 + energy * 0.048);
  const onset = Math.max(0, Math.min(1, Number(f.onset) || 0));
  const lowEnergy = Math.max(0, Math.min(1, Number(f.lowEnergy) || 0));
  const midEnergy = Math.max(0, Math.min(1, Number(f.midEnergy) || 0));
  const highEnergy = Math.max(0, Math.min(1, Number(f.highEnergy) || 0));
  const centroidHz = Math.max(0, Number(f.centroidHz) || 0);
  const dominantKeyRaw = Number(f.dominantKey);
  const dominantKey = Number.isFinite(dominantKeyRaw)
    ? Math.max(0, Math.min(51, Math.round(dominantKeyRaw)))
    : Math.max(0, Math.min(51, Math.round(18 + energy * 16 + midEnergy * 10)));
  return {
    rms: Math.max(0, Math.min(1, Number(f.rms) || 0)),
    energy,
    rest,
    timeScale,
    swayRad,
    onset,
    lowEnergy,
    midEnergy,
    highEnergy,
    centroidHz,
    dominantKey
  };
}

function makeHardwoodTexture(THREE) {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext?.("2d");
    if (!ctx || typeof ctx.fillRect !== "function") return null;
    const rows = 8;
    const rowH = 256 / rows;
    for (let r = 0; r < rows; r += 1) {
      const shade = (r % 3 === 0 ? 112 : r % 3 === 1 ? 128 : 102);
      ctx.fillStyle = `rgb(${shade + 26}, ${shade - 14}, ${shade - 44})`;
      ctx.fillRect(0, r * rowH, 256, rowH);
      ctx.fillStyle = "rgba(42, 22, 10, 0.35)";
      ctx.fillRect(0, r * rowH, 256, 2);
      const seam = ((r * 83) % 200) + 28;
      ctx.fillRect(seam, r * rowH, 2, rowH);
      ctx.fillStyle = "rgba(255, 220, 170, 0.08)";
      for (let g = 0; g < 4; g += 1) {
        ctx.fillRect(0, r * rowH + 6 + g * 7, 256, 1.5);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    if ("colorSpace" in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 4);
    return tex;
  } catch {
    return null;
  }
}

function makePersianRugTexture(THREE) {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 192;
    const ctx = canvas.getContext?.("2d");
    if (!ctx || typeof ctx.fillRect !== "function" || typeof ctx.beginPath !== "function") return null;
    ctx.fillStyle = "#6a1f1e";
    ctx.fillRect(0, 0, 256, 192);
    ctx.strokeStyle = "#c9a15a";
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 236, 172);
    ctx.strokeStyle = "#1f3246";
    ctx.lineWidth = 6;
    ctx.strokeRect(22, 22, 212, 148);
    ctx.fillStyle = "#22384e";
    ctx.beginPath();
    ctx.moveTo(128, 42);
    ctx.lineTo(192, 96);
    ctx.lineTo(128, 150);
    ctx.lineTo(64, 96);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#d9b775";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#8a2d24";
    ctx.beginPath();
    ctx.moveTo(128, 66);
    ctx.lineTo(160, 96);
    ctx.lineTo(128, 126);
    ctx.lineTo(96, 96);
    ctx.closePath();
    ctx.fill();
    const tex = new THREE.CanvasTexture(canvas);
    if ("colorSpace" in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  } catch {
    return null;
  }
}

function makeFramedArtTexture(THREE, variant = 0) {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 96;
    const ctx = canvas.getContext?.("2d");
    if (!ctx || typeof ctx.fillRect !== "function" || typeof ctx.beginPath !== "function") return null;
    ctx.fillStyle = variant === 0 ? "#e8d5b2" : "#d8dde2";
    ctx.fillRect(0, 0, 128, 96);
    if (variant === 0) {
      ctx.fillStyle = "#d87d4b";
      ctx.fillRect(8, 8, 112, 80);
      ctx.fillStyle = "#3b2330";
      ctx.fillRect(8, 62, 112, 26);
      ctx.fillStyle = "#281c22";
      ctx.fillRect(42, 24, 12, 54);
      ctx.fillRect(74, 24, 12, 54);
      if (typeof ctx.quadraticCurveTo === "function") {
        ctx.strokeStyle = "#f2c97a";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(8, 64); ctx.quadraticCurveTo(48, 22, 80, 62); ctx.stroke();
      }
    } else {
      ctx.fillStyle = "#1f2e3b";
      ctx.fillRect(8, 8, 112, 80);
      ctx.fillStyle = "#e6b355";
      ctx.beginPath(); ctx.arc(48, 48, 22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#c45b42";
      ctx.fillRect(62, 28, 42, 42);
    }
    const tex = new THREE.CanvasTexture(canvas);
    if ("colorSpace" in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  } catch {
    return null;
  }
}

function makeWarmPlasterTexture(THREE) {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext?.("2d");
    if (!ctx || typeof ctx.fillRect !== "function") return null;
    if (typeof ctx.createLinearGradient === "function") {
      const grad = ctx.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0.0, "#9b8569");
      grad.addColorStop(0.14, "#bfa989");
      grad.addColorStop(0.55, "#c9b392");
      grad.addColorStop(0.88, "#b09878");
      grad.addColorStop(1.0, "#8f785c");
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = "#bfa989";
    }
    ctx.fillRect(0, 0, 128, 128);
    // Subtle warm organic plaster mottling (no harsh stripes)
    for (let i = 0; i < 180; i += 1) {
      const px = ((i * 73) % 128);
      const py = ((i * 41) % 128);
      const r = 4 + (i % 7);
      ctx.fillStyle = i % 2 === 0 ? "rgba(255, 232, 195, 0.035)" : "rgba(68, 48, 28, 0.04)";
      ctx.fillRect(px, py, r, r);
    }
    const tex = new THREE.CanvasTexture(canvas);
    if ("colorSpace" in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  } catch {
    return null;
  }
}

export function createBrooklynPianoApartment({
  THREE = null,
  SkeletonUtils = null,
  parent = null,
  physics = null,
  assetLoader = null,
  animationLibrary = null,
  getSourceCharacter = () => null,
  smartRooms = null,
  enabled = true,
  isGreenpointPrimary = false,
  disposables = null
} = {}) {
  if (!enabled || isGreenpointPrimary || !THREE || !parent) {
    return {
      enabled: false,
      bounds: PIANO_APARTMENT_BOUNDS,
      update: () => {},
      setAtmosphere: () => {},
      getPianistState: () => ({ loaded: false }),
      getEnvelope: () => null,
      dispose: () => 0
    };
  }

  const group = new THREE.Group();
  group.name = "brooklyn-piano-apartment";
  parent.add(group);
  const owned = [];
  const track = res => {
    if (res) {
      owned.push(res);
      disposables?.push?.(res);
    }
    return res;
  };

  let disposed = false;
  let nightAmount = 0;
  let envelope = null;
  let pianistWrapper = null;
  let pianistMixer = null;
  let pianistAction = null;
  let pianistSpine = null;
  let pianistSpineRestX = 0;
  let pianistHead = null;
  let pianistHeadRestY = 0;
  let pianistLoadStarted = false;
  let propsLoaded = false;

  const b = PIANO_APARTMENT_BOUNDS;
  const roomW = b.maxX - b.minX;
  const roomD = b.maxZ - b.minZ;
  const roomH = b.ceilingY - b.floorY;
  const roomCX = (b.minX + b.maxX) * 0.5;
  const roomCZ = (b.minZ + b.maxZ) * 0.5;

  // Register walkable floor/landing/ramp physics surfaces
  if (physics?.addWalkableSurface) {
    physics.addWalkableSurface(PIANO_VESTIBULE_SLAB);
    physics.addWalkableSurface(PIANO_STAIR_SPEC);
    physics.addWalkableSurface(PIANO_LANDING_SLAB);
    physics.addWalkableSurface(PIANO_ROOM_SLAB);
  }
  // Register 2nd-floor partition wall collider (leaving doorway X=-11.95..-10.85 open!)
  if (physics?.setDynamicCollider) {
    physics.setDynamicCollider("piano-apt-part-east", {
      minX: -10.85, maxX: -6.75, minZ: -10.02, maxZ: -9.80, minY: 3.55, maxY: 6.30, kind: "wall"
    });
    physics.setDynamicCollider("piano-apt-part-west", {
      minX: -12.30, maxX: -11.95, minZ: -10.02, maxZ: -9.80, minY: 3.55, maxY: 6.30, kind: "wall"
    });
    physics.setDynamicCollider("piano-apt-piano-col", {
      minX: -10.90, maxX: -10.20, minZ: -6.60, maxZ: -5.10, minY: 3.55, maxY: 4.82, kind: "piano"
    });
  }
  // Register elevated room bounds for camera clamping
  if (Array.isArray(smartRooms)) {
    smartRooms.push({ ...b });
  }

  // Materials (low envMapIntensity keeps the 1984 apartment warm instead of sky-blue!)
  const hardwoodTex = track(makeHardwoodTexture(THREE));
  const hardwoodMat = track(new THREE.MeshStandardMaterial({
    color: hardwoodTex ? 0xf2dfc8 : 0x8a5b34,
    map: hardwoodTex || null,
    roughness: 0.56,
    metalness: 0.02,
    envMapIntensity: 0.10
  }));
  const stairWoodMat = track(new THREE.MeshStandardMaterial({
    color: 0x6f4728,
    roughness: 0.68,
    metalness: 0.02,
    envMapIntensity: 0.10
  }));
  const plasterTex = track(makeWarmPlasterTexture(THREE));
  const plasterMat = track(new THREE.MeshStandardMaterial({
    color: plasterTex ? 0xffffff : 0xc0a682,
    map: plasterTex || null,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.09
  }));
  const ceilingMat = track(new THREE.MeshStandardMaterial({
    color: 0xbfa98c,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.08
  }));
  const trimMat = track(new THREE.MeshStandardMaterial({
    color: 0x4a2e1a,
    roughness: 0.54,
    metalness: 0.02,
    envMapIntensity: 0.12
  }));
  const brassMat = track(new THREE.MeshStandardMaterial({
    color: 0xc99c42,
    metalness: 0.78,
    roughness: 0.30,
    envMapIntensity: 0.35
  }));
  const radiatorMat = track(new THREE.MeshStandardMaterial({
    color: 0x5c5b58,
    metalness: 0.45,
    roughness: 0.58,
    envMapIntensity: 0.22
  }));

  // 1. Solid wooden staircase (19 steps ascending from X=-7.20,Y=0.19 west to X=-11.20,Y=3.55)
  const stepCount = 19;
  const runTotal = PIANO_STAIR_SPEC.startCoord - PIANO_STAIR_SPEC.endCoord;
  const riseTotal = PIANO_STAIR_SPEC.endY - PIANO_STAIR_SPEC.startY;
  const treadD = runTotal / stepCount;
  const riserH = riseTotal / stepCount;
  const stairW = PIANO_STAIR_SPEC.maxZ - PIANO_STAIR_SPEC.minZ - 0.04;
  const stairCZ = (PIANO_STAIR_SPEC.minZ + PIANO_STAIR_SPEC.maxZ) * 0.5;
  const stepGeo = track(new THREE.BoxGeometry(treadD + 0.025, riserH + 0.02, stairW));
  for (let i = 0; i < stepCount; i += 1) {
    const sy = PIANO_STAIR_SPEC.startY + (i + 0.5) * riserH;
    const sx = PIANO_STAIR_SPEC.startCoord - (i + 0.5) * treadD;
    const step = new THREE.Mesh(stepGeo, stairWoodMat);
    step.position.set(sx, sy, stairCZ);
    group.add(step);
  }
  // Wooden handrail along south stair wall (stops cleanly before upper partition wall)
  const railRun = runTotal - 0.55;
  const railRise = (riseTotal * railRun) / runTotal;
  const railLen = Math.hypot(railRun, railRise);
  const railGeo = track(new THREE.BoxGeometry(railLen, 0.055, 0.065));
  const rail = new THREE.Mesh(railGeo, trimMat);
  rail.position.set(PIANO_STAIR_SPEC.startCoord - railRun * 0.5, PIANO_STAIR_SPEC.startY + railRise * 0.5 + 0.92, -10.08);
  rail.rotation.z = -Math.atan2(railRise, railRun);
  group.add(rail);

  // Upper landing floor slab: ends cleanly at Z=-9.91 (1cm clear of threshold, 2mm lower than hardwood)
  const landingGeo = track(new THREE.BoxGeometry(1.18, 0.14, 1.88));
  const landing = new THREE.Mesh(landingGeo, stairWoodMat);
  landing.name = "piano-apt-landing";
  landing.position.set(-11.73, b.floorY - 0.072, -10.85);
  group.add(landing);

  // 2. Cozy 2nd-floor apartment shell (east face left OPEN to empire-barber's clear 2nd-floor windows!)
  // Hardwood starts cleanly at Z=-9.89 (zero coplanar overlap with landing floor!).
  const floorGeo = track(new THREE.BoxGeometry(roomW, 0.14, roomD - 0.01));
  const floor = new THREE.Mesh(floorGeo, hardwoodMat);
  floor.name = "piano-apt-floor";
  floor.position.set(roomCX, b.floorY - 0.07, roomCZ + 0.005);
  group.add(floor);

  // Raised walnut threshold saddle bridging landing <-> apartment hardwood with zero Z-fighting
  const thresholdGeo = track(new THREE.BoxGeometry(1.12, 0.018, 0.14));
  const threshold = new THREE.Mesh(thresholdGeo, trimMat);
  threshold.name = "piano-apt-threshold-saddle";
  threshold.position.set(-11.40, b.floorY + 0.009, -9.90);
  group.add(threshold);

  const ceilGeo = track(new THREE.BoxGeometry(roomW + 1.15, 0.16, roomD + 1.95));
  const ceil = new THREE.Mesh(ceilGeo, ceilingMat);
  ceil.position.set(roomCX, b.ceilingY + 0.08, -7.02);
  group.add(ceil);

  // West & south warm plaster interior walls
  const westWallGeo = track(new THREE.BoxGeometry(0.10, roomH, roomD + 1.9));
  const westWall = new THREE.Mesh(westWallGeo, plasterMat);
  westWall.position.set(b.minX + 0.04, b.floorY + roomH * 0.5, -7.02);
  group.add(westWall);

  const southWallGeo = track(new THREE.BoxGeometry(roomW, roomH, 0.10));
  const southWall = new THREE.Mesh(southWallGeo, plasterMat);
  southWall.position.set(roomCX, b.floorY + roomH * 0.5, b.maxZ - 0.04);
  group.add(southWall);

  // North partition wall separating upper landing from piano room (doorway X=-11.95..-10.85 open!)
  // Exact non-overlapping abutting spans eliminate vertical seam artifacts above the doorway.
  const partEastGeo = track(new THREE.BoxGeometry(4.10, roomH, 0.12));
  const partEast = new THREE.Mesh(partEastGeo, plasterMat);
  partEast.position.set(-8.80, b.floorY + roomH * 0.5, -9.90);
  group.add(partEast);

  const partWestGeo = track(new THREE.BoxGeometry(0.30, roomH, 0.12));
  const partWest = new THREE.Mesh(partWestGeo, plasterMat);
  partWest.position.set(-12.10, b.floorY + roomH * 0.5, -9.90);
  group.add(partWest);

  const headerGeo = track(new THREE.BoxGeometry(1.10, roomH - 2.16, 0.12));
  const header = new THREE.Mesh(headerGeo, plasterMat);
  header.position.set(-11.40, b.floorY + 2.16 + (roomH - 2.16) * 0.5, -9.90);
  group.add(header);

  // Clean walnut door casing/frame around opening (covers seam proud of wall on both faces)
  const jambGeo = track(new THREE.BoxGeometry(0.06, 2.20, 0.155));
  const jambW = new THREE.Mesh(jambGeo, trimMat);
  jambW.position.set(-11.95, b.floorY + 1.10, -9.90);
  const jambE = new THREE.Mesh(jambGeo, trimMat);
  jambE.position.set(-10.85, b.floorY + 1.10, -9.90);
  const lintelGeo = track(new THREE.BoxGeometry(1.22, 0.07, 0.16));
  const lintel = new THREE.Mesh(lintelGeo, trimMat);
  lintel.position.set(-11.40, b.floorY + 2.185, -9.90);
  group.add(jambW, jambE, lintel);

  // Matching walnut baseboards along south, west, north partition, and landing brick junction
  const baseSouth = new THREE.Mesh(track(new THREE.BoxGeometry(roomW, 0.14, 0.04)), trimMat);
  baseSouth.position.set(roomCX, b.floorY + 0.07, b.maxZ - 0.11);
  const baseWest = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.14, roomD)), trimMat);
  baseWest.position.set(b.minX + 0.11, b.floorY + 0.07, roomCZ);
  const basePartE = new THREE.Mesh(track(new THREE.BoxGeometry(4.08, 0.14, 0.04)), trimMat);
  basePartE.position.set(-8.80, b.floorY + 0.07, -9.82);
  const basePartW = new THREE.Mesh(track(new THREE.BoxGeometry(0.30, 0.14, 0.04)), trimMat);
  basePartW.position.set(-12.10, b.floorY + 0.07, -9.82);
  const baseLandingBrick = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.14, 1.88)), trimMat);
  baseLandingBrick.position.set(-12.16, b.floorY + 0.07, -10.85);
  const baseLandingPartE = new THREE.Mesh(track(new THREE.BoxGeometry(0.30, 0.14, 0.04)), trimMat);
  baseLandingPartE.position.set(-12.10, b.floorY + 0.07, -9.98);
  group.add(baseSouth, baseWest, basePartE, basePartW, baseLandingBrick, baseLandingPartE);

  // 3. Persian woven rug under piano area
  const rugTex = track(makePersianRugTexture(THREE));
  const rugMat = track(new THREE.MeshStandardMaterial({
    color: rugTex ? 0xffffff : 0x6a1f1e,
    map: rugTex || null,
    roughness: 0.96,
    envMapIntensity: 0.08
  }));
  const rugGeo = track(new THREE.PlaneGeometry(3.2, 2.5));
  const rug = new THREE.Mesh(rugGeo, rugMat);
  rug.rotation.x = -Math.PI * 0.5;
  rug.position.set(-9.75, b.floorY + 0.012, -5.85);
  group.add(rug);

  // 4. Brass floor lamp + warm amber PointLight + subtle street-visible night window glow
  const lampBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.22, 0.05, 14)), brassMat);
  lampBase.position.set(-8.65, b.floorY + 0.025, -3.75);
  const lampPole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.026, 1.62, 10)), brassMat);
  lampPole.position.set(-8.65, b.floorY + 0.83, -3.75);
  const shadeMat = track(new THREE.MeshStandardMaterial({
    color: 0xe6cca0,
    emissive: 0xffa842,
    emissiveIntensity: 0.45,
    roughness: 0.88,
    envMapIntensity: 0.08,
    side: THREE.DoubleSide
  }));
  const lampShade = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.28, 0.32, 16, 1, true)), shadeMat);
  lampShade.position.set(-8.65, b.floorY + 1.68, -3.75);
  group.add(lampBase, lampPole, lampShade);

  // Small warm bulb tucked cleanly inside the shade (no hard circular halo sphere!)
  const bulbMat = track(new THREE.MeshStandardMaterial({
    color: 0xfff0d0,
    emissive: 0xffba5c,
    emissiveIntensity: 1.0,
    roughness: 0.35
  }));
  const lampBulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 8, 6)), bulbMat);
  lampBulb.name = "piano-apt-lamp-bulb";
  lampBulb.position.set(-8.65, b.floorY + 1.66, -3.75);
  group.add(lampBulb);

  // Subtle cozy emissive sconce fixture along stairwell (keeps exterior scene strictly <= 4 PointLights!)
  const stairSconceMat = track(new THREE.MeshStandardMaterial({
    color: 0xf4dfb4,
    emissive: 0xffb34e,
    emissiveIntensity: 0.9,
    roughness: 0.7
  }));
  const stairSconce = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 8, 6)), stairSconceMat);
  stairSconce.position.set(-9.1, 3.05, -10.02);
  group.add(stairSconce);

  // Subtle ambient warm glow panel on the exterior window sill at night (invites player upstairs!)
  const nightWindowGlowMat = track(new THREE.MeshBasicMaterial({
    color: 0xffc26b,
    transparent: true,
    opacity: 0.0,
    depthWrite: false
  }));
  const nightWindowGlowGeo = track(new THREE.PlaneGeometry(1.06, 1.42));
  for (const wz of [-4.0, -7.0]) {
    const glow = new THREE.Mesh(nightWindowGlowGeo, nightWindowGlowMat);
    glow.position.set(-6.51, 4.95, wz);
    glow.rotation.y = Math.PI * 0.5;
    glow.name = `piano-apt-window-glow-${wz}`;
    group.add(glow);
  }

  // 5. Cast-iron radiator under east window + framed Brooklyn prints + swaying sheer curtains
  const radGeo = track(new THREE.BoxGeometry(0.18, 0.58, 0.92));
  const rad = new THREE.Mesh(radGeo, radiatorMat);
  rad.position.set(-6.90, b.floorY + 0.29, -4.0);
  group.add(rad);

  const frameGeo = track(new THREE.BoxGeometry(0.04, 0.62, 0.82));
  const artTex0 = track(makeFramedArtTexture(THREE, 0));
  const art0 = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.74, 0.54)),
    track(new THREE.MeshStandardMaterial({ color: artTex0 ? 0xffffff : 0xd8b288, map: artTex0 || null, roughness: 0.6 }))
  );
  const f0 = new THREE.Mesh(frameGeo, trimMat);
  f0.position.set(b.minX + 0.11, b.floorY + 1.65, -5.85);
  art0.position.set(b.minX + 0.135, b.floorY + 1.65, -5.85);
  art0.rotation.y = Math.PI * 0.5;
  group.add(f0, art0);

  const artTex1 = track(makeFramedArtTexture(THREE, 1));
  const art1 = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.74, 0.54)),
    track(new THREE.MeshStandardMaterial({ color: artTex1 ? 0xffffff : 0x8ea0b2, map: artTex1 || null, roughness: 0.6 }))
  );
  const f1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.82, 0.62, 0.04)), trimMat);
  f1.position.set(-9.5, b.floorY + 1.65, b.maxZ - 0.11);
  art1.position.set(-9.5, b.floorY + 1.65, b.maxZ - 0.135);
  art1.rotation.y = Math.PI;
  group.add(f1, art1);

  const curtains = [];
  const curtainMat = track(new THREE.MeshStandardMaterial({
    color: 0xf4ead8,
    transparent: true,
    opacity: 0.52,
    roughness: 0.92,
    side: THREE.DoubleSide
  }));
  const curtainGeo = track(new THREE.PlaneGeometry(0.32, 1.56));
  for (const wz of [-4.0, -7.0]) {
    for (const side of [-1, 1]) {
      const c = new THREE.Mesh(curtainGeo, curtainMat);
      c.position.set(-6.86, 4.95, wz + side * 0.66);
      c.rotation.y = Math.PI * 0.5;
      group.add(c);
      curtains.push(c);
    }
  }

  // Runtime piano keys (2 instanced meshes for press animation, zero z-fight with GLB).
  // Piano GLB bounds (verified from upright_piano.glb): cabinet z in [-0.34, 0.32], key surface y~0.73 z in [-0.08,-0.056].
  // Keys protrude on the NEGATIVE local Z side (front). With group rotation.y = -PI/2 this maps to world +X (toward pianist).
  // Local +X maps to world +Z (pianist's left = bass, A0 i=0). Local -X maps to world -Z (pianist's right = treble, C8 i=51).
  const pianoKeysGroup = new THREE.Group();
  pianoKeysGroup.name = "piano-runtime-keys";
  pianoKeysGroup.position.set(...b.pianoWorldPos);
  pianoKeysGroup.rotation.y = -Math.PI * 0.5;
  group.add(pianoKeysGroup);
  const whiteKeyMat = track(new THREE.MeshStandardMaterial({ color: 0xf2ead6, roughness: 0.58, metalness: 0.02, envMapIntensity: 0.04 }));
  const blackKeyMat = track(new THREE.MeshStandardMaterial({ color: 0x1b1a19, roughness: 0.72, metalness: 0.03, envMapIntensity: 0.03 }));
  const keyX0 = -0.645;
  const keyX1 = 0.645;
  const keyFrontZ = 0.305; // distance from origin toward front (negative local Z)
  const keyBackZ = 0.068;  // distance from origin toward front for key back/pivot edge
  const keyTopZ = 0.732;
  const nWhite = 52;
  const kw = (keyX1 - keyX0) / nWhite;
  const whiteGap = 0.004;
  const whiteW = kw - whiteGap;
  const whiteLen = keyFrontZ - keyBackZ;
  const whiteH = 0.022;
  const whiteGeo = track(new THREE.BoxGeometry(whiteW, whiteH, whiteLen));
  const bKeyW = kw * 0.56;
  const bKeyLen = 0.145;
  const bKeyH = 0.015;
  const bKeyCy = keyTopZ + bKeyH * 0.5;
  // Front edge is -keyFrontZ, back/pivot edge is -keyBackZ (negative local Z = toward pianist at world +X).
  const bKeyCz = -(keyBackZ + bKeyLen * 0.5 + 0.004);
  const blackGeo = track(new THREE.BoxGeometry(bKeyW, bKeyH, bKeyLen));
  const blackAfterLocal = new Set([0, 2, 3, 5, 6]);
  const blackIndices = [];
  for (let k = 0; k < nWhite - 1; k += 1) {
    if (blackAfterLocal.has(k % 7)) blackIndices.push(k);
  }
  const whiteInst = new THREE.InstancedMesh(whiteGeo, whiteKeyMat, nWhite);
  const blackInst = new THREE.InstancedMesh(blackGeo, blackKeyMat, blackIndices.length);
  whiteInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  blackInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pianoKeysGroup.add(whiteInst);
  pianoKeysGroup.add(blackInst);
  const whiteKeyState = [];
  const blackKeyState = [];
  const _keyMat = new THREE.Matrix4();
  const _keyPos = new THREE.Vector3();
  const _keyQuat = new THREE.Quaternion();
  const _keyScale = new THREE.Vector3(1, 1, 1);
  const _keyEuler = new THREE.Euler();
  const _keyPivot = new THREE.Matrix4();
  for (let i = 0; i < nWhite; i += 1) {
    // i=0 is bass (A0) at local +X => world +Z (pianist's left). i=51 is treble (C8) at local -X => world -Z.
    const cx = keyX1 - (i + 0.5) * kw;
    const cy = keyTopZ - whiteH * 0.5;
    const cz = -(keyBackZ + whiteLen * 0.5); // center on protruding negative-Z keybed
    whiteKeyState.push({ restY: cy, x: cx, z: cz, press: 0, keyIndex: i });
    _keyPos.set(cx, cy, cz);
    _keyEuler.set(0, 0, 0);
    _keyQuat.setFromEuler(_keyEuler);
    _keyMat.compose(_keyPos, _keyQuat, _keyScale);
    whiteInst.setMatrixAt(i, _keyMat);
  }
  for (let j = 0; j < blackIndices.length; j += 1) {
    const k = blackIndices[j];
    const bx = keyX1 - (k + 1) * kw;
    blackKeyState.push({ restY: bKeyCy, x: bx, z: bKeyCz, press: 0, keyIndex: k });
    _keyPos.set(bx, bKeyCy, bKeyCz);
    _keyEuler.set(0, 0, 0);
    _keyQuat.setFromEuler(_keyEuler);
    _keyMat.compose(_keyPos, _keyQuat, _keyScale);
    blackInst.setMatrixAt(j, _keyMat);
  }
  whiteInst.instanceMatrix.needsUpdate = true;
  blackInst.instanceMatrix.needsUpdate = true;

  // Load upright_piano.glb, piano_bench.glb, and piano-envelope.json lazily
  if (assetLoader && typeof assetLoader.loadOptionalGltf === "function") {
    Promise.all([
      assetLoader.loadOptionalGltf("brooklyn-prop-upright-piano").catch(() => null),
      assetLoader.loadOptionalGltf("brooklyn-prop-piano-bench").catch(() => null)
    ]).then(([pianoRoot, benchRoot]) => {
      if (disposed) return;
      const tuneIndoorPbr = (rootObj) => {
        rootObj.traverse?.(node => {
          if (!node?.isMesh || !node.material) return;
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (const m of mats) {
            const isKeys = /key/i.test(m.name || "");
            if ("envMapIntensity" in m) m.envMapIntensity = isKeys ? 0.04 : 0.01;
            if (!isKeys && "roughness" in m) m.roughness = 0.44;
            if (!isKeys && "metalness" in m) m.metalness = 0.0;
            if (!isKeys && m.color && typeof m.color.setRGB === "function") {
              // Warm walnut tint so lid/sides do not pick up cool sky blue indoors.
              m.color.setRGB(1.0, 0.82, 0.64);
            }
            m.needsUpdate = true;
          }
        });
      };
      if (pianoRoot) {
        // Blender +Y exports to glTF -Z; rotating -PI/2 aims the keyboard straight toward +X (the pianist!).
        tuneIndoorPbr(pianoRoot);
        pianoRoot.position.set(...b.pianoWorldPos);
        pianoRoot.rotation.y = -Math.PI * 0.5;
        group.add(pianoRoot);
      }
      if (benchRoot) {
        tuneIndoorPbr(benchRoot);
        benchRoot.position.set(...b.benchWorldPos);
        benchRoot.rotation.y = Math.PI * 0.5;
        group.add(benchRoot);
      }
      propsLoaded = Boolean(pianoRoot || benchRoot);
    }).catch(() => {});
  }

  if (typeof fetch === "function") {
    const envUrl = typeof document !== "undefined" && document.baseURI
      ? new URL("worlds/packages/brooklyn-1984/assets/audio/piano-envelope.json", document.baseURI).href
      : "worlds/packages/brooklyn-1984/assets/audio/piano-envelope.json";
    fetch(envUrl).then(r => (r.ok ? r.json() : null)).then(json => {
      if (!disposed && json && Array.isArray(json.frames)) envelope = json;
    }).catch(() => {});
  }

  function tryMountPianist() {
    if (disposed || pianistLoadStarted || !SkeletonUtils || typeof SkeletonUtils.clone !== "function") return;
    if (!animationLibrary?.isLoaded?.()) return;
    const src = getSourceCharacter("man_suit");
    if (!src) return;
    const clip = animationLibrary.getClip?.("piano_playing");
    if (!clip) return;
    pianistLoadStarted = true;
    try {
      const cloned = SkeletonUtils.clone(src);
      const wrap = new THREE.Group();
      wrap.name = "piano-apartment-pianist";
      // Pianist faces -X (straight at the upright piano keyboard!).
      wrap.position.set(...b.pianistWorldPos);
      wrap.rotation.y = -Math.PI * 0.5;
      wrap.add(cloned);
      group.add(wrap);

      const mixer = new THREE.AnimationMixer(cloned);
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.timeScale = 0.5;
      action.play();

      cloned.traverse(node => {
        if (!pianistSpine && /spine03/i.test(node.name || "")) {
          pianistSpine = node;
          pianistSpineRestX = node.rotation?.x || 0;
        }
        if (!pianistHead && /^head$/i.test(node.name || "")) {
          pianistHead = node;
          pianistHeadRestY = node.rotation?.y || 0;
        }
      });

      pianistWrapper = wrap;
      pianistMixer = mixer;
      pianistAction = action;
    } catch {
      pianistLoadStarted = false;
    }
  }

  function update(dt, simTime, { reducedMotion = false, trackTime = null } = {}) {
    if (disposed) return;
    tryMountPianist();
    const tSec = trackTime ?? simTime;
    const env = samplePianoEnvelope(envelope, tSec);
    if (pianistMixer && pianistAction) {
      // During rest/silence (including opening silence) freeze to calm resting posture.
      pianistAction.timeScale = (reducedMotion || env.rest) ? 0.0 : env.timeScale;
      pianistMixer.update(Math.min(0.05, Math.max(0, dt || 0)));
      if (!reducedMotion && !env.rest && pianistSpine) {
        pianistSpine.rotation.x = pianistSpineRestX + Math.sin(simTime * 1.45) * env.swayRad;
      }
      if (!reducedMotion && !env.rest && pianistHead) {
        pianistHead.rotation.y = pianistHeadRestY + Math.sin(simTime * 0.85) * env.swayRad * 1.3;
      }
    }
    // Smooth key depressions driven by real FFT envelope features (monophonic spectral estimate, not MIDI).
    // During rest/silence (including opening silence) no keys press and pianist stays calm.
    const dtClamped = Math.min(0.05, Math.max(0, dt || 0));
    const playActive = !reducedMotion && !env.rest && env.energy > 0.02;
    const dominant = Number.isFinite(env.dominantKey) ? env.dominantKey : 24;
    const bassCenter = Math.max(2, Math.min(24, Math.round(dominant * 0.42 + env.lowEnergy * 12 - env.highEnergy * 3)));
    const trebleCenter = Math.max(20, Math.min(50, Math.round(dominant + env.highEnergy * 5 - env.lowEnergy * 2)));
    const spread = 1 + Math.floor((Math.max(0, env.centroidHz) / 1800) * 1.5);
    const sweep = 2 + Math.floor(env.energy * 2) + spread;
    const onsetBoost = 0.75 + Math.max(0, Math.min(1, env.onset)) * 0.45;
    const updateKeys = (states, inst, isWhite) => {
      let changed = false;
      const h = isWhite ? whiteH : bKeyH;
      const len = isWhite ? whiteLen : bKeyLen;
      for (let i = 0; i < states.length; i += 1) {
        const st = states[i];
        const idx = st.keyIndex;
        let target = 0;
        if (playActive) {
          const distBass = Math.abs(idx - bassCenter);
          const distTreble = Math.abs(idx - trebleCenter);
          const inBass = distBass <= sweep;
          const inTreble = distTreble <= sweep;
          const pulse = Math.sin(tSec * (isWhite ? 7.5 : 6.2) + idx * 0.55);
          if ((inBass || inTreble) && pulse > 0.15) {
            const zone = Math.min(distBass, distTreble);
            const zoneFactor = 1 - zone / (sweep + 1);
            const bandBias = inBass
              ? (0.55 + env.lowEnergy * 0.45)
              : (0.55 + (env.midEnergy * 0.30 + env.highEnergy * 0.25));
            target = (0.28 + env.energy * 0.55) * zoneFactor * (0.65 + 0.35 * pulse) * onsetBoost * bandBias;
            target = Math.min(1, target);
          }
        }
        const speed = target > st.press ? 18 : 10;
        const next = st.press + (target - st.press) * Math.min(1, dtClamped * speed);
        const pressed = next < 0.0005 ? 0 : next;
        if (Math.abs(pressed - st.press) < 0.0002 && pressed === 0 && st.press === 0) continue;
        st.press = pressed;
        // Rotate around back-top pivot so front edge (-Z local) tips downward and back stays flush.
        const pitch = isWhite ? -0.042 * st.press : -0.032 * st.press;
        const pivotY = st.restY + h / 2; // top surface
        const pz = st.z + len / 2; // actual back edge (max Z, closest to 0 = cabinet side)
        _keyPos.set(st.x, pivotY, pz);
        _keyEuler.set(pitch, 0, 0);
        _keyQuat.setFromEuler(_keyEuler);
        _keyMat.compose(_keyPos, _keyQuat, _keyScale);
        // Offset from pivot (top-back edge) to box center.
        _keyPivot.makeTranslation(0, -(h / 2), -(len / 2));
        _keyMat.multiply(_keyPivot);
        inst.setMatrixAt(i, _keyMat);
        changed = true;
      }
      if (changed) inst.instanceMatrix.needsUpdate = true;
    };
    updateKeys(whiteKeyState, whiteInst, true);
    updateKeys(blackKeyState, blackInst, false);
    if (!reducedMotion) {
      for (let i = 0; i < curtains.length; i += 1) {
        curtains[i].rotation.x = Math.sin(simTime * 0.9 + i * 1.1) * 0.035;
      }
    }
  }

  function setAtmosphere(atmo) {
    nightAmount = Math.max(0, Math.min(1, Number(atmo?.nightAmount) || 0));
    bulbMat.emissiveIntensity = 0.75 + nightAmount * 0.95;
    stairSconceMat.emissiveIntensity = 0.50 + nightAmount * 0.95;
    shadeMat.emissiveIntensity = 0.42 + nightAmount * 0.68;
    nightWindowGlowMat.opacity = 0.02 + nightAmount * 0.36;
  }

  function dispose() {
    if (disposed) return 0;
    disposed = true;
    if (pianistMixer) {
      try { pianistMixer.stopAllAction(); } catch {}
      pianistMixer = null;
    }
    pianistAction = null;
    pianistWrapper = null;
    if (physics?.setDynamicCollider) {
      physics.setDynamicCollider("piano-apt-part-east", null);
      physics.setDynamicCollider("piano-apt-part-west", null);
      physics.setDynamicCollider("piano-apt-piano-col", null);
    }
    parent.remove(group);
    let count = 0;
    for (const res of owned) {
      try { res.dispose?.(); count += 1; } catch {}
    }
    owned.length = 0;
    return count;
  }

  return {
    enabled: true,
    bounds: PIANO_APARTMENT_BOUNDS,
    update,
    setAtmosphere,
    getPianistState: () => ({
      loaded: Boolean(pianistWrapper),
      propsLoaded,
      hasEnvelope: Boolean(envelope)
    }),
    getEnvelope: () => envelope,
    dispose
  };
}
