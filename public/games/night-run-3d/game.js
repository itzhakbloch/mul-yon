/**
 * Night Run 3D — Three.js 0.187.0 shell: procedural PMREM env, 5 POT Canvas textures,
 * batched InstancedMesh pools, 4 CC0 car GLBs, banked track GLB, fixed-step loop.
 */
import * as THREE from "../../vendor/three/build/three.module.js";
import { GLTFLoader } from "../../vendor/three/examples/jsm/loaders/GLTFLoader.js";
import { createSimulation, stepSimulation, K, clamp, sampleCenter } from "./physics.js";
import { createAudio } from "./audio.js";

const STORAGE_KEY = "mul-yon:night-run-3d:best:v1";
const MAX_SPARKS = 64, MAX_SMOKE = 48, MAX_DEBRIS = 32, MAX_FLARES = 25;
const MAX_SKYLINE = 32, MAX_LAMPS = 28, MAX_SHADOWS = 4;

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 0xffffffff; };
}

function canvasTex(size, draw, repeat = true) {
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const g = c.getContext("2d");
  draw(g, size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTextures(aniso) {
  const rand = seeded(19840512);
  const asphalt = canvasTex(512, (g, n) => {
    g.fillStyle = "#222833"; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 4200; i += 1) {
      const v = 24 + Math.floor(rand() * 26);
      g.fillStyle = `rgb(${v},${v + 4},${v + 12})`;
      g.fillRect(rand() * n, rand() * n, 2, 2);
    }
    g.fillStyle = "rgba(180,195,215,0.08)";
    g.fillRect(n * 0.24, 0, n * 0.12, n); g.fillRect(n * 0.64, 0, n * 0.12, n);
    g.fillStyle = "#f2b24a";
    for (let y = 0; y < n; y += 128) g.fillRect(n * 0.5 - 3, y, 6, 64);
    g.fillStyle = "#d8e3f0";
    g.fillRect(6, 0, 4, n); g.fillRect(n - 10, 0, 4, n);
  });
  asphalt.anisotropy = aniso;
  const rough = canvasTex(256, (g, n) => {
    g.fillStyle = "#d8d8d8"; g.fillRect(0, 0, n, n);
    g.fillStyle = "#737373";
    g.fillRect(n * 0.24, 0, n * 0.12, n); g.fillRect(n * 0.64, 0, n * 0.12, n);
  });
  rough.colorSpace = THREE.NoColorSpace; rough.anisotropy = aniso;
  const curb = canvasTex(128, (g, n) => {
    g.fillStyle = "#25252a"; g.fillRect(0, 0, n, n);
    g.fillStyle = "#f2a533";
    for (let i = -n; i < n * 2; i += 32) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 + n, n); g.lineTo(i + n, n); g.closePath(); g.fill();
    }
  });
  curb.anisotropy = aniso;
  const boost = canvasTex(256, (g, n) => {
    g.fillStyle = "#081420"; g.fillRect(0, 0, n, n);
    for (let y = -128; y < n + 128; y += 64) {
      g.strokeStyle = "#38f2ff"; g.lineWidth = 12;
      g.beginPath(); g.moveTo(20, y); g.lineTo(n / 2, y + 42); g.lineTo(n - 20, y); g.stroke();
      g.strokeStyle = "#ff4fd8"; g.lineWidth = 5;
      g.beginPath(); g.moveTo(32, y + 18); g.lineTo(n / 2, y + 60); g.lineTo(n - 32, y + 18); g.stroke();
    }
  });
  boost.anisotropy = aniso;
  const radial = canvasTex(64, (g, n) => {
    const gr = g.createRadialGradient(n / 2, n / 2, 2, n / 2, n / 2, n / 2);
    gr.addColorStop(0, "rgba(255,255,255,0.95)");
    gr.addColorStop(0.45, "rgba(255,255,255,0.45)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, n, n);
  }, false);
  return { asphalt, rough, curb, boost, radial };
}

function makeEnv(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const planes = [
    [0xffe09a, 0, 8, 0, 16, 16, 0], [0x38f2ff, 10, 2, 0, 0.1, 14, Math.PI / 2],
    [0xff4fd8, -10, 2, 0, 0.1, 14, Math.PI / 2], [0x6b92d8, 0, 2, -10, 16, 0.1, 0],
    [0x18121e, 0, -4, 0, 18, 18, 0],
  ];
  for (const [color, x, y, z, w, h, ry] of planes) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    mesh.position.set(x, y, z); mesh.rotation.y = ry; envScene.add(mesh);
  }
  const rt = pmrem.fromScene(envScene, 0.04);
  for (const obj of envScene.children) { obj.geometry.dispose(); obj.material.dispose(); }
  pmrem.dispose();
  return rt;
}

function isTouchOrMobileDevice() {
  if (typeof window === "undefined") return false;
  const coarse = Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  const touchPts = typeof navigator !== "undefined" && (navigator.maxTouchPoints || 0) > 0;
  return coarse || touchPts;
}

export function createGame() {
  let container = null, canvas = null, renderer = null, scene = null, camera = null;
  let sim = null, audio = null, raf = 0, lastTs = 0, disposed = false, mounted = false;
  let paused = false, lifecycleSuspended = false, dpr = 1, slowFrames = 0, slowMs = 0;
  const input = { throttle: 0, brake: 0, steer: 0, drift: false, boost: false };
  const disposables = [];
  const carWrappers = [];
  const carPrototypes = {};
  let tex = null, envRT = null, trackGLTF = null;
  let boostMat = null, skyline = null, lamps = null, shadows = null, flares = null;
  let sparks = null, smoke = null, debris = null, speedLines = null;
  let badgeEls = [], badgeTimers = [0, 0, 0], badgeCursor = 0;
  let smokeAcc = 0, sparkAcc = 0;
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const camScratch = { x: 0, y: 0, z: 0, tx: 0, tz: 0, r0x: 0, r0z: 0, yaw: 0, bank: 0 };
  let camRoll = 0, camFov = K.FOV_BASE, camMode = "chase", camSmoothY = null, visPlayerY = null; const visCarY = [null, null, null, null];
  const sparkSlots = Array.from({ length: MAX_SPARKS }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1 }));
  const smokeSlots = Array.from({ length: MAX_SMOKE }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1 }));
  const debrisSlots = Array.from({ length: MAX_DEBRIS }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0 }));
  const flareSlots = Array.from({ length: MAX_FLARES }, () => ({ active: false, x: 0, y: 0, z: 0, yaw: 0, sx: 1, sy: 1, color: 0xffffff }));
  let sparkIdx = 0, smokeIdx = 0, debrisIdx = 0;

  function loadBest() {
    try { const n = Number(window.localStorage.getItem(STORAGE_KEY)); return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0; } catch { return 0; }
  }
  function saveBest(v) { try { window.localStorage.setItem(STORAGE_KEY, String(Math.floor(v))); } catch {} }
  function getState() {
    if (!sim) return { phase: "LOADING", place: 4, lap: 0, time: 0, score: 0, best: 0, countdown: 3, wrongWay: false, paused };
    return {
      phase: sim.phase, place: sim.place, lap: sim.player.lap, time: sim.time,
      score: sim.phase === "FINISHED" ? sim.finalScore : sim.liveScore,
      best: sim.best, countdown: Math.max(0, sim.countdown),
      wrongWay: sim.player.wrongWay, paused, turboMeter: sim.player.turboMeter,
      drifting: sim.player.drifting, driftCharge: sim.player.driftCharge,
      boostTimer: sim.player.boostTimer, hp: sim.player.hp, speed: sim.player.v,
      finishTime: sim.finishTime, bestLap: sim.bestLap, newBest: sim.newBest,
    };
  }

  function hydrateCar(root, isR5) {
    root.traverse((obj) => {
      if (!obj.isMesh) return;
      if (/badge|logo|plate|lettering/i.test(obj.name || "")) { obj.visible = false; return; }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let i = 0; i < mats.length; i += 1) {
        const m = mats[i];
        if (!m) continue;
        m.transmission = 0;
        m.side = THREE.DoubleSide;
        if (/glass|auto_glass|mat_glass/i.test(m.name)) {
          m.transparent = true; m.depthWrite = false;
        } else {
          m.transparent = false; m.opacity = 1; m.depthWrite = true;
        }
        if (isR5) {
          if (/chrome/i.test(m.name)) { m.metalness = 0.72; m.roughness = 0.24; }
          if (/paint_yellow/i.test(m.name)) { m.roughness = 0.28; }
        }
      }
    });
  }

  function normalizeR5(gltfScene) {
    // Verified against R5_Lights vertex colors: -X holds white headlights, +X red tails.
    // rotation.y = -PI/2 maps -X -> -Z (forward), LHD steering to [-0.311, 0.841, -0.300].
    const holder = new THREE.Group();
    holder.rotation.y = 0; holder.add(gltfScene);
    const box = new THREE.Box3().setFromObject(holder), size = new THREE.Vector3();
    box.getSize(size); holder.scale.setScalar(3.55 / Math.max(0.01, size.z));
    holder.updateMatrixWorld(true);
    const box2 = new THREE.Box3().setFromObject(holder), c2 = new THREE.Vector3();
    box2.getCenter(c2); gltfScene.position.set(-c2.x, -box2.min.y, -c2.z);
    return holder;
  }

  function loadGLB(url) {
    return new Promise((resolve, reject) => new GLTFLoader().load(url, resolve, undefined, reject));
  }

  function makeInstanced(geo, mat, count) {
    const im = new THREE.InstancedMesh(geo, mat, count);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    scene.add(im);
    disposables.push(geo, mat);
    return im;
  }

  function buildPools() {
    // World ground plane so the track & city never float in an empty void
    const gTex = canvasTex(256, (g, n) => {
      g.fillStyle = "#0b1120"; g.fillRect(0, 0, n, n);
      g.strokeStyle = "rgba(56,242,255,0.06)"; g.lineWidth = 2;
      for (let i = 0; i <= n; i += 32) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, n); g.stroke();
        g.beginPath(); g.moveTo(0, i); g.lineTo(n, i); g.stroke();
      }
    });
    gTex.repeat.set(36, 36);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 1400),
      new THREE.MeshStandardMaterial({ map: gTex, roughness: 0.72, metalness: 0.25 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.35;
    scene.add(ground);
    disposables.push(gTex, ground.geometry, ground.material);

    // Lit city windows texture for skyline towers
    const winTex = canvasTex(128, (g, n) => {
      g.fillStyle = "#0f172a"; g.fillRect(0, 0, n, n);
      const wr = seeded(4242);
      for (let y = 8; y < n - 8; y += 12) {
        for (let x = 6; x < n - 6; x += 10) {
          if (wr() > 0.42) {
            const pick = wr();
            g.fillStyle = pick > 0.85 ? "#38f2ff" : pick > 0.7 ? "#ff4fd8" : "#ffd166";
            g.globalAlpha = 0.35 + wr() * 0.55;
            g.fillRect(x, y, 5, 7);
          }
        }
      }
      g.globalAlpha = 1;
    });
    winTex.repeat.set(1, 3);

    // 32 skyline towers placed strictly outside the track corridor
    const sGeo = new THREE.BoxGeometry(1, 1, 1);
    const sMat = new THREE.MeshBasicMaterial({ map: winTex, color: 0xffffff });
    skyline = new THREE.InstancedMesh(sGeo, sMat, MAX_SKYLINE);
    skyline.frustumCulled = false;
    const rand = seeded(1984);
    const trC = sim.track;
    let placed = 0, guard = 0;
    while (placed < MAX_SKYLINE && guard < 400) {
      guard += 1;
      const ang = (placed / MAX_SKYLINE) * Math.PI * 2 + (rand() - 0.5) * 0.22;
      const rad = 185 + rand() * 95;
      const tx = Math.cos(ang) * rad + 55;
      const tz = Math.sin(ang) * rad;
      let tooClose = false;
      for (let k = 0; k < trC.n; k += 2) {
        const dx = tx - trC.cx[k], dz = tz - trC.cz[k];
        if (dx * dx + dz * dz < 34 * 34) { tooClose = true; break; }
      }
      if (tooClose) continue;
      const h = 26 + rand() * 72;
      dummy.position.set(tx, h * 0.5 - 0.35, tz);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.set(14 + rand() * 18, h, 14 + rand() * 18);
      dummy.updateMatrix(); skyline.setMatrixAt(placed, dummy.matrix);
      tmpColor.setHSL(0.56 + rand() * 0.08, 0.28, 0.65 + rand() * 0.3);
      skyline.setColorAt(placed, tmpColor);
      placed += 1;
    }
    scene.add(skyline); skyline.visible = false;
    if (!window.__horizonBuilt) {
      window.__horizonBuilt = true;
      const hGroup = new THREE.Group();
      const rngH = seeded(9091);

      // Far 360° layered mountain ridge silhouettes
      const mtnGeoA = new THREE.BufferGeometry();
      const mtnSegs = 64, mtnR = 460;
      const mVerts = [], mIdx = [];
      for (let i = 0; i <= mtnSegs; i += 1) {
        const ang = (i / mtnSegs) * Math.PI * 2;
        const ridge = 42 + Math.sin(ang * 3) * 26 + Math.sin(ang * 7 + 1.2) * 18 + Math.sin(ang * 13) * 9;
        const x = Math.cos(ang) * mtnR + 60, z = Math.sin(ang) * mtnR;
        mVerts.push(x, -18, z, x, ridge, z);
      }
      for (let i = 0; i < mtnSegs; i += 1) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        mIdx.push(a, c, b, b, c, d);
      }
      mtnGeoA.setAttribute("position", new THREE.Float32BufferAttribute(mVerts, 3));
      mtnGeoA.setIndex(mIdx);
      mtnGeoA.computeVertexNormals();
      const mtnMatA = new THREE.MeshBasicMaterial({ color: 0x0f1a36, side: THREE.DoubleSide, fog: true });
      hGroup.add(new THREE.Mesh(mtnGeoA, mtnMatA));
      disposables.push(mtnGeoA, mtnMatA);

      // Mid-distance softer rolling hills on opposite sides for variety
      const hillMat = new THREE.MeshStandardMaterial({ color: 0x16263d, roughness: 0.96, metalness: 0.0 });
      disposables.push(hillMat);
      for (let i = 0; i < 14; i += 1) {
        const ang = (i / 14) * Math.PI * 2 + 0.2;
        const dist = 260 + rngH() * 70;
        const hGeo = new THREE.ConeGeometry(42 + rngH() * 28, 22 + rngH() * 22, 10);
        const hMesh = new THREE.Mesh(hGeo, hillMat);
        hMesh.position.set(Math.cos(ang) * dist + 60, 4, Math.sin(ang) * dist);
        hMesh.scale.set(1.4, 1.0, 1.0);
        hGroup.add(hMesh);
        disposables.push(hGeo);
      }

      // One tasteful, distant modern downtown skyline cluster (warm amber/white windows, no rainbow cubes)
      const winTex = canvasTex(128, (wg, n) => {
        wg.fillStyle = "#111a2c"; wg.fillRect(0, 0, n, n);
        const wr = seeded(5512);
        for (let wy = 8; wy < n - 8; wy += 12) {
          for (let wx = 8; wx < n - 8; wx += 14) {
            if (wr() < 0.42) continue;
            wg.fillStyle = wr() < 0.72 ? "rgba(255,222,165,0.72)" : "rgba(186,220,255,0.65)";
            wg.fillRect(wx, wy, 8, 5);
          }
        }
      });
      winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
      disposables.push(winTex);
      const towerMat = new THREE.MeshStandardMaterial({
        color: 0x162238, map: winTex, emissive: new THREE.Color(0x3a4860),
        emissiveMap: winTex, emissiveIntensity: 0.65, roughness: 0.45, metalness: 0.35
      });
      disposables.push(towerMat);
      for (let i = 0; i < 16; i += 1) {
        const ang = -1.95 + (i / 15) * 1.15 + (rngH() - 0.5) * 0.08;
        const dist = 255 + rngH() * 75;
        const tw = 14 + rngH() * 14, td = 14 + rngH() * 14, th = 40 + rngH() * 78;
        const bGeo = new THREE.BoxGeometry(tw, th, td);
        const bMesh = new THREE.Mesh(bGeo, towerMat);
        bMesh.position.set(Math.cos(ang) * dist + 60, th * 0.5 - 8, Math.sin(ang) * dist);
        bMesh.rotation.y = rngH() * 0.6;
        hGroup.add(bMesh);
        disposables.push(bGeo);
      }

      scene.add(hGroup);
    } disposables.push(winTex, sGeo, sMat);

    // Roadside sodium streetlamps outside the tunnel (~28 instances)
    const lGeo = new THREE.CylinderGeometry(0.09, 0.14, 7.2, 5);
    lGeo.translate(0, 3.6, 0);
    const lMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    lamps = new THREE.InstancedMesh(lGeo, lMat, MAX_LAMPS);
    lamps.frustumCulled = false;
    const tr = sim.track;
    for (let i = 0; i < MAX_LAMPS; i += 1) {
      const s = (i / MAX_LAMPS) * tr.L;
      sampleCenter(tr, s, camScratch);
      const side = i % 2 === 0 ? -1 : 1;
      dummy.position.set(camScratch.x + camScratch.r0x * side * 9.5, camScratch.y, camScratch.z + camScratch.r0z * side * 9.5);
      dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      lamps.setMatrixAt(i, dummy.matrix);
    }
    scene.add(lamps); disposables.push(lGeo, lMat);

    shadows = makeInstanced(new THREE.PlaneGeometry(2.6, 5.0), new THREE.MeshBasicMaterial({
      map: tex.radial, transparent: true, depthWrite: false, color: 0x05060b, opacity: 0.55,
    }), MAX_SHADOWS);

    flares = makeInstanced(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: tex.radial, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }), MAX_FLARES);
    sparks = makeInstanced(new THREE.PlaneGeometry(0.30, 0.30), new THREE.MeshBasicMaterial({
      map: tex.radial, color: 0xffd275, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    }), MAX_SPARKS);
    smoke = makeInstanced(new THREE.PlaneGeometry(0.65, 0.65), new THREE.MeshBasicMaterial({
      map: tex.radial, transparent: true, depthWrite: false, opacity: 0.34, side: THREE.DoubleSide,
    }), MAX_SMOKE);
    const dGeo = new THREE.IcosahedronGeometry(0.22, 0);
    debris = makeInstanced(dGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0.35 }), MAX_DEBRIS);

    const segPos = new Float32Array(24 * 2 * 3);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute("position", new THREE.BufferAttribute(segPos, 3));
    const lineMat = new THREE.LineBasicMaterial({ color: 0x9beeff, transparent: true, opacity: 0.35 });
    speedLines = new THREE.LineSegments(lineGeo, lineMat);
    speedLines.frustumCulled = false; speedLines.visible = false;
    camera.add(speedLines); disposables.push(lineGeo, lineMat);
  }

  function spawnSparks(x, y, z, tier, count) {
    const c = tier >= 2 ? 0xff4fd8 : tier >= 1 ? 0x38f2ff : 0xffb347;
    for (let i = 0; i < count; i += 1) {
      const s = sparkSlots[sparkIdx]; sparkIdx = (sparkIdx + 1) % MAX_SPARKS;
      s.life = 0.28; s.x = x; s.y = y; s.z = z;
      s.vx = (Math.random() - 0.5) * 5; s.vy = 1.5 + Math.random() * 3.5; s.vz = (Math.random() - 0.5) * 5;
      s.size = 1; s.color = c;
    }
  }
  function spawnSmoke(x, y, z, dark) {
    const s = smokeSlots[smokeIdx]; smokeIdx = (smokeIdx + 1) % MAX_SMOKE;
    s.life = 0.55; s.x = x; s.y = y; s.z = z;
    s.vx = (Math.random() - 0.5) * 1.1; s.vy = 1.8; s.vz = (Math.random() - 0.5) * 1.1;
    s.size = dark ? 1.3 : 0.8; s.color = dark ? 0x1b1d24 : 0xb9c6d6;
  }
  function spawnDebris(car) {
    for (let i = 0; i < 12; i += 1) {
      const d = debrisSlots[debrisIdx]; debrisIdx = (debrisIdx + 1) % MAX_DEBRIS;
      d.life = 1.15; d.x = car.x; d.y = car.y + 0.6; d.z = car.z;
      d.vx = (Math.random() - 0.5) * 10; d.vy = 3 + Math.random() * 5; d.vz = (Math.random() - 0.5) * 10;
      d.rx = Math.random() * 6; d.ry = Math.random() * 6; d.rz = Math.random() * 6;
    }
  }

  function showBadge(text) {
    const i = badgeCursor; badgeCursor = (badgeCursor + 1) % 3;
    const el = badgeEls[i];
    if (!el) return;
    el.textContent = text;
    el.style.opacity = "1";
    el.style.transform = "translate(-50%, -18px)";
    badgeTimers[i] = 1.1;
  }

  function handleEvents(events) {
    audio.handleEvents(events);
    for (let i = 0; i < events.length; i += 1) {
      const e = events[i];
      if (e.type === "shunt") showBadge("SHUNT! +50");
      else if (e.type === "takedown") showBadge("TAKEDOWN! +300");
      else if (e.type === "near_miss") showBadge("NEAR MISS! +100");
      else if (e.type === "boost" && e.tier === 2) showBadge("SUPER TURBO!");
      else if (e.type === "wall") {
        const c = sim.player;
        const sx = e.wx !== undefined ? e.wx : c.x;
        const sy = e.wy !== undefined ? e.wy : c.y + 0.55;
        const sz = e.wz !== undefined ? e.wz : c.z;
        spawnSparks(sx, sy, sz, c.driftCharge >= K.TIER1_THRESHOLD ? 1 : 0, 14);
      } else if (e.type === "finish") {
        if (sim.finalScore > sim.best) { sim.best = sim.finalScore; sim.newBest = true; saveBest(sim.best); }
      }
    }
  }

  function updatePools(dt) {
    for (let i = 0; i < MAX_FLARES; i += 1) flareSlots[i].active = false;
    let fi = 0;
    for (let ci = 0; ci < sim.cars.length; ci += 1) {
      const c = sim.cars[ci];
      const wPos = carWrappers[ci] ? carWrappers[ci].position : c; const wYaw = carWrappers[ci] ? carWrappers[ci].rotation.y : c.yaw; const fx = -Math.sin(wYaw), fz = -Math.cos(wYaw);
      // Headlight cones (2)
      for (let s = -1; s <= 1; s += 2) {
        continue; if (fi >= MAX_FLARES) break;
        const f = flareSlots[fi++];
        f.active = true; f.x = wPos.x + fx * 2.0 + (-fz) * s * 0.62; f.y = wPos.y + 0.54;
        f.z = wPos.z + fz * 2.0 + fx * s * 0.62; f.yaw = wYaw;
        f.sx = 0.8; f.sy = 4.2; f.color = 0xffe6a8;
      }
      const boosting = c.boostTimer > 0;
      const braking = c === sim.player && input.brake > 0;
      if ((boosting || braking) && fi + 2 < MAX_FLARES) {
        for (let s = -1; s <= 1; s += 2) {
          const f = flareSlots[fi++];
          f.active = true; f.x = c.x - fx * 2.2 + (-fz) * s * 0.45; f.y = c.y + (boosting ? 0.35 : 0.68);
          f.z = c.z - fz * 2.2 + fx * s * 0.45; f.yaw = wYaw;
          f.sx = boosting ? 0.55 : 0.45; f.sy = boosting ? 1.9 : 0.75;
          f.color = boosting ? 0x38f2ff : 0xff3355;
        }
      }
    }
    for (let i = 0; i < MAX_FLARES; i += 1) {
      const f = flareSlots[i];
      if (!f.active) { dummy.scale.setScalar(0); dummy.position.set(0, -100, 0); }
      else {
        dummy.position.set(f.x, f.y, f.z); dummy.rotation.set(-Math.PI / 2, 0, f.yaw);
        dummy.scale.set(f.sx, f.sy, 1);
      }
      dummy.updateMatrix(); flares.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex(f.color); flares.setColorAt(i, tmpColor);
    }
    flares.instanceMatrix.needsUpdate = true;
    if (flares.instanceColor) flares.instanceColor.needsUpdate = true;

    for (let i = 0; i < MAX_SHADOWS; i += 1) {
      const c = sim.cars[i];
      const sw = carWrappers[i] ? carWrappers[i].position : c; dummy.position.set(sw.x, sw.y - 0.06, sw.z);
      dummy.rotation.set(-Math.PI / 2, 0, carWrappers[i] ? carWrappers[i].rotation.y : c.yaw);
      dummy.scale.set(1, 1, 1); dummy.updateMatrix(); shadows.setMatrixAt(i, dummy.matrix);
    }
    shadows.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < MAX_SPARKS; i += 1) {
      const s = sparkSlots[i];
      if (s.life > 0) {
        s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.vy -= 14 * dt;
        dummy.position.set(s.x, s.y, s.z); dummy.quaternion.copy(camera.quaternion);
        dummy.scale.setScalar(Math.max(0, s.life / 0.28));
        tmpColor.setHex(s.color); sparks.setColorAt(i, tmpColor);
      } else dummy.scale.setScalar(0);
      dummy.updateMatrix(); sparks.setMatrixAt(i, dummy.matrix);
    }
    sparks.instanceMatrix.needsUpdate = true;
    if (sparks.instanceColor) sparks.instanceColor.needsUpdate = true;

    for (let i = 0; i < MAX_SMOKE; i += 1) {
      const s = smokeSlots[i];
      if (s.life > 0) {
        s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        const k = 1 - s.life / 0.55;
        dummy.position.set(s.x, s.y, s.z);
        dummy.quaternion.copy(camera.quaternion);
        dummy.scale.setScalar(s.size * (0.4 + k * 1.4));
        tmpColor.setHex(s.color); smoke.setColorAt(i, tmpColor);
      } else dummy.scale.setScalar(0);
      dummy.updateMatrix(); smoke.setMatrixAt(i, dummy.matrix);
    }
    smoke.instanceMatrix.needsUpdate = true;
    if (smoke.instanceColor) smoke.instanceColor.needsUpdate = true;

    for (let i = 0; i < MAX_DEBRIS; i += 1) {
      const d = debrisSlots[i];
      if (d.life > 0) {
        d.life -= dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        d.vy -= 18 * dt;
        const gy = sim.player.y - 0.1;
        if (d.y < gy && gy > -100) { d.y = gy; d.vy = Math.abs(d.vy) * 0.38; d.vx *= 0.7; d.vz *= 0.7; }
        d.rx += 5 * dt; d.ry += 4 * dt; d.rz += 3 * dt;
        dummy.position.set(d.x, d.y, d.z); dummy.rotation.set(d.rx, d.ry, d.rz);
        dummy.scale.setScalar(Math.max(0, Math.min(1, d.life)));
      } else dummy.scale.setScalar(0);
      dummy.updateMatrix(); debris.setMatrixAt(i, dummy.matrix);
    }
    debris.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < 3; i += 1) {
      if (badgeTimers[i] > 0) {
        badgeTimers[i] -= dt;
        if (badgeTimers[i] <= 0 && badgeEls[i]) badgeEls[i].style.opacity = "0";
      }
    }
    const p = sim.player;
    const tier = p.driftCharge >= K.TIER2_THRESHOLD ? 2 : p.driftCharge >= K.TIER1_THRESHOLD ? 1 : 0;
    if (!sim.reducedMotion) {
      const rate = p.drifting ? 18 : p.hp <= 49 && !p.wrecked ? 14 : p.hp <= 79 && !p.wrecked ? 4 : 0;
      if (rate > 0) {
        sparkAcc += rate * dt;
        while (sparkAcc >= 1) {
          sparkAcc -= 1;
          const bx = p.x - Math.sin(p.yaw) * 1.5, bz = p.z - Math.cos(p.yaw) * 1.5;
          if (p.drifting) spawnSparks(bx, p.y + 0.1, bz, tier, 1);
          else if (!p.wrecked) spawnSmoke(p.x - Math.sin(p.yaw) * 1.1, p.y + 1.1, p.z - Math.cos(p.yaw) * 1.1, true);
        }
      }
      if (p.drifting) {
        smokeAcc += 16 * dt;
        while (smokeAcc >= 1) { smokeAcc -= 1; spawnSmoke(p.x - Math.sin(p.yaw) * 1.8, p.y + 0.15, p.z - Math.cos(p.yaw) * 1.8, false); }
      }
    }
  }

  function updateCars(dt) {
    const alpha = clamp(sim.acc / (1 / 60), 0, 1);
    for (let i = 0; i < sim.cars.length; i += 1) {
      const c = sim.cars[i], w = carWrappers[i];
      if (!w) continue;
      const x = c.prevX + (c.x - c.prevX) * alpha;
      const yRaw = c.prevY + (c.y - c.prevY) * alpha;
      const z = c.prevZ + (c.z - c.prevZ) * alpha;
      const yaw = c.prevYaw + Math.atan2(Math.sin(c.yaw - c.prevYaw), Math.cos(c.yaw - c.prevYaw)) * alpha;
      let y = yRaw;
      if (visCarY[i] === null || Math.abs(yRaw - visCarY[i]) > 2.5) visCarY[i] = yRaw;
      else visCarY[i] += (yRaw - visCarY[i]) * (1 - Math.exp(-14 * dt));
      y = visCarY[i];
      if (c === sim.player) visPlayerY = y;
      w.position.set(x, y + (c.hopY || 0) + 0.08, z);
      w.rotation.order = "YXZ"; w.rotation.set(0, yaw, 0);
      // Visual bank tilt: local track bank beta(s) so tires sit flush on banked turns.
      w.rotation.z += (-c.bank + (c.flipAngle || 0) - w.rotation.z) * (1 - Math.exp(-16 * dt));
      if (c.ghostTimer > 0) w.visible = Math.floor(sim.tRaw * 8) % 2 === 0;
      else w.visible = true;
      // damage wobble disabled for steady driving
      if (c.wrecked && !c.debrisSpawned) { /* debris cubes removed */ c.debrisSpawned = true; spawnSparks(c.x, c.y + 0.8, c.z, 2, 8); }
      if (!c.wrecked) c.debrisSpawned = false;
    }

    const p = sim.player;
    const fovTarget = sim.reducedMotion ? K.FOV_BASE + (p.boostTimer > 0 ? 2.0 : 0)
      : K.FOV_BASE + K.FOV_SPEED_ADD * Math.pow(clamp(p.v / K.V_MAX, 0, 1), 1.5) + (p.boostTimer > 0 ? K.FOV_BOOST_ADD : 0);
    const fovNext = camFov + (fovTarget - camFov) * (1 - Math.exp(-K.FOV_LERP_RATE * dt));
    if (!window.__nrPosLogged && carWrappers.length) { window.__nrPosLogged = true; console.log('LIVE CAR POS:', JSON.stringify(carWrappers.map((w,i)=>({id:sim.cars[i].carId, pos:[+w.position.x.toFixed(2),+w.position.y.toFixed(2),+w.position.z.toFixed(2)], vis:w.visible, cam:[+camera.position.x.toFixed(2),+camera.position.y.toFixed(2),+camera.position.z.toFixed(2)]})))); } if (Math.abs(fovNext - camFov) > 0.02) { camFov = fovNext; camera.fov = camFov; camera.updateProjectionMatrix(); }
    const rollTarget = sim.reducedMotion ? 0
      : clamp(-0.045 * p.steer * clamp(p.v / K.V_MAX, 0, 1) - 0.055 * p.phi, -K.CAM_ROLL_MAX, K.CAM_ROLL_MAX);
    camRoll += (rollTarget - camRoll) * (1 - Math.exp(-3.5 * dt));

    sampleCenter(sim.track, p.s, camScratch);
    const px = p.prevX + (p.x - p.prevX) * alpha;
    const py = p.prevY + (p.y - p.prevY) * alpha;
    const pz = p.prevZ + (p.z - p.prevZ) * alpha;
    const pyaw = p.prevYaw + Math.atan2(Math.sin(p.yaw - p.prevYaw), Math.cos(p.yaw - p.prevYaw)) * alpha;
    const fx = -Math.sin(pyaw), fz = -Math.cos(pyaw);
    const dist = p.boostTimer > 0 ? K.CAM_DIST_BOOST : K.CAM_DIST_BASE;
    const amp = sim.reducedMotion ? 0 : Math.max(p.wallShake, p.boostTimer > 0 ? K.SHAKE_BOOST_AMP : 0);
    const shX = 0, shY = 0;
    p.wallShake *= Math.exp(-K.SHAKE_DECAY * dt);
    const playerWrapper = carWrappers[carWrappers.length - 1];
    if (camMode === "bumper") {
      if (playerWrapper) playerWrapper.visible = false;
      camera.position.set(px + fx * 1.15 + shX * 0.4, py + 1.18 + shY * 0.4, pz + fz * 1.15);
      camera.up.set(Math.sin(camRoll * 0.5), Math.cos(camRoll * 0.5), 0);
      camera.lookAt(px + fx * 26, py + 1.0, pz + fz * 26);
    } else {
      const refY = visPlayerY !== null ? visPlayerY : py; const cx = px - fx * dist, cy = refY + K.CAM_HEIGHT, cz = pz - fz * dist;
      camera.position.set(cx, cy, cz);
      camera.up.set(Math.sin(camRoll), Math.cos(camRoll), 0);
      if (!window.__carFillLight) { window.__carFillLight = new THREE.PointLight(0xdde8ff, 38, 36, 1.4); scene.add(window.__carFillLight); } window.__carFillLight.position.set(px - fx * 5.5, py + 4.8, pz - fz * 5.5); camera.lookAt(px + fx * K.CAM_LOOKAHEAD, refY + 0.9, pz + fz * K.CAM_LOOKAHEAD);
    }
    speedLines.visible = p.boostTimer > 0 && !sim.reducedMotion;
    if (boostMat) boostMat.map.offset.y -= 2.4 * dt; if (window.__crowdTex) { window.__crowdTex.offset.y = Math.sin(sim.tRaw * 5.2) * 0.006; window.__crowdMat.emissiveIntensity = 0.72 + 0.28 * Math.sin(sim.tRaw * 7.5); }
  }

  function loop(ts) {
    if (disposed || !mounted || lifecycleSuspended) return;
    const dt = clamp((ts - lastTs) / 1000 || 0.016, 0, K.DT_MAX);
    lastTs = ts;
    if (!paused && sim) {
      slowFrames += 1; slowMs += dt * 1000;
      if (slowFrames >= 120) {
        if (slowMs / slowFrames > 22 && dpr > 1.0) { dpr = 1.0; renderer.setPixelRatio(dpr); }
        slowFrames = 0; slowMs = 0;
      }
      stepSimulation(sim, dt, input);
      const events = sim.drainEvents();
      if (events.length) handleEvents(events);
      audio.update(sim, dt);
      updateCars(dt);
      updatePools(dt);
    }
    renderer.render(scene, camera);
    raf = window.requestAnimationFrame(loop);
  }

  async function mount(mountContainer, opts = {}) {
    container = mountContainer;
    canvas = opts.canvas || (container ? container.querySelector("canvas") : null);
    badgetag(opts);
    // AudioContext is created lazily on the first user gesture inside audio.js.
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }); } catch {}
    if (!renderer || !renderer.getContext()) { renderer = null; return { ok: false, error: "WebGL unavailable" }; }
    const rawDpr = window.devicePixelRatio || 1;
    dpr = isTouchOrMobileDevice() ? Math.min(rawDpr, 1.5) : Math.min(rawDpr, 1.5);
    renderer.setPixelRatio(dpr);
    renderer.shadowMap.enabled = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.45;
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x162447);
    scene.fog = new THREE.FogExp2(0x1e315c, 0.0028);
    camera = new THREE.PerspectiveCamera(K.FOV_BASE, 16 / 9, 0.5, 600);
    scene.add(camera);
    envRT = makeEnv(renderer);
    scene.environment = envRT.texture;
    scene.add(new THREE.HemisphereLight(0x7ca7e8, 0x262038, 1.55));
    const key = new THREE.DirectionalLight(0xffb86b, 2.2);
    key.position.set(-40, 32, -52); key.castShadow = false; scene.add(key);
    const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    tex = makeTextures(aniso);
    const tl = new THREE.TextureLoader();
    const loadPBR = (file, srgb = true, repX = 4, repY = 1) => {
      const t = tl.load(`../../worlds/packages/brooklyn-1984/assets/textures/${file}`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repX, repY);
      t.anisotropy = aniso;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      disposables.push(t);
      return t;
    };
    const pbrAsphalt = {
      map: loadPBR("asphalt_02_diff_512.jpg", true, 1, 1),
      normalMap: loadPBR("asphalt_02_nor_gl_512.jpg", false, 1, 1),
      roughnessMap: loadPBR("asphalt_02_rough_512.jpg", false, 1, 1),
    };
    const pbrConcrete = {
      map: loadPBR("concrete_layers_diff_512.jpg", true, 2, 1),
      normalMap: loadPBR("concrete_layers_nor_gl_512.jpg", false, 2, 1),
      roughnessMap: loadPBR("concrete_layers_rough_512.jpg", false, 2, 1),
    };
    disposables.push(tex.asphalt, tex.rough, tex.curb, tex.boost, tex.radial);
    audio = createAudio();

    const urls = ["./assets/tracks/night_run_loop.glb", "./assets/cars/renault-5.glb",
      "./assets/cars/sedan_1984.glb", "./assets/cars/taxi_1984.glb", "./assets/cars/wagon_1984.glb"];
    const [trackRes, r5, sedan, taxi, wagon] = await Promise.all(urls.map(loadGLB));
    if (disposed) return { ok: false, error: "disposed" };
    trackGLTF = trackRes;
    const root = trackRes.scene.getObjectByName("NightRunTrackRoot") || trackRes.scene;
    const extras = root.userData;
    sim = createSimulation(extras, { reducedMotion: Boolean(opts.reducedMotion) });
    sim.best = loadBest();

    trackRes.scene.traverse((obj) => {
      if (!obj.isMesh) return;
      const m = obj.material;
      if (/^Track_Crowd/.test(obj.name)) { obj.visible = false; return; } if (obj.name === "Track_Asphalt") {
        const laneMark = canvasTex(512, (lg, n) => {
          const r = seeded(7711);
          lg.fillStyle = "#2b3240"; lg.fillRect(0, 0, n, n);
          for (let i = 0; i < 3600; i += 1) {
            const v = 34 + Math.floor(r() * 24);
            lg.fillStyle = `rgb(${v},${v + 5},${v + 14})`;
            lg.fillRect(r() * n, r() * n, 2, 2);
          }
          lg.fillStyle = "rgba(255,255,255,0.06)";
          lg.fillRect(n * 0.22, 0, n * 0.14, n);
          lg.fillRect(n * 0.64, 0, n * 0.14, n);
          lg.fillStyle = "#ffd166";
          for (let y = 0; y < n; y += 128) lg.fillRect(n * 0.5 - 4, y + 12, 8, 62);
          lg.fillStyle = "#eaf4ff";
          lg.fillRect(14, 0, 7, n);
          lg.fillRect(n - 21, 0, 7, n);
        });
        laneMark.anisotropy = aniso;
        disposables.push(laneMark);
        m.map = laneMark;
        m.normalMap = pbrAsphalt.normalMap;
        m.roughnessMap = pbrAsphalt.roughnessMap;
        m.color.setHex(0xffffff);
        m.metalness = 0.12;
        m.roughness = 0.82;
      } else if (obj.name === "Track_Guardrails") {
        m.map = pbrConcrete.map;
        m.normalMap = pbrConcrete.normalMap;
        m.roughnessMap = pbrConcrete.roughnessMap;
        m.color.setHex(0x9fb0c4);
        m.metalness = 0.72;
        m.roughness = 0.35;
                  } else if (obj.name === "Track_GrandstandSeats") {
        const crowdTex = canvasTex(512, (cg, n) => {
          const r = seeded(7717);
          cg.fillStyle = "#101828";
          cg.fillRect(0, 0, n, n);
          const shirts = ["#475569", "#1e3a5f", "#5b2333", "#1d4e4f", "#6b4f2a", "#334155", "#3b2d54", "#64748b", "#4f2626", "#525e70"];
          const skin = ["#d2a684", "#b88766", "#e0bc9e", "#8f6349"];
          const rows = 6;
          for (let row = 0; row < rows; row += 1) {
            const by = 40 + row * 80;
            // Dark concrete step shadow separating tiers
            cg.fillStyle = "#080d18";
            cg.fillRect(0, by + 32, n, 14);
            // Faint stadium handrail highlight
            cg.fillStyle = "rgba(180,205,235,0.22)";
            cg.fillRect(0, by + 28, n, 2);

            for (let x = 10; x < n - 6; x += 22 + Math.floor(r() * 5)) {
              // Vertical concrete stair aisles every ~half tile
              if (x < 28 || (x > 240 && x < 276) || x > n - 24) continue;
              if (r() < 0.06) continue;
              const jx = x + (r() - 0.5) * 4;
              const jy = by + (r() - 0.5) * 6;
              const sCol = shirts[Math.floor(r() * shirts.length)];
              const sk = skin[Math.floor(r() * skin.length)];

              // Shoulders & torso
              cg.fillStyle = sCol;
              cg.beginPath(); cg.ellipse(jx, jy + 18, 8.8, 15.5, 0, 0, Math.PI * 2); cg.fill();

              // Occasional cheering arms
              if (r() < 0.28) {
                cg.strokeStyle = sCol; cg.lineWidth = 3.4; cg.lineCap = "round";
                if (r() < 0.75) { cg.beginPath(); cg.moveTo(jx - 6, jy + 10); cg.lineTo(jx - 11, jy - 8 - r() * 6); cg.stroke(); }
                if (r() < 0.75) { cg.beginPath(); cg.moveTo(jx + 6, jy + 10); cg.lineTo(jx + 11, jy - 8 - r() * 6); cg.stroke(); }
              }

              // Head + hair
              cg.fillStyle = sk;
              cg.beginPath(); cg.arc(jx, jy - 1, 5.4, 0, Math.PI * 2); cg.fill();
              cg.fillStyle = "#0f172a";
              cg.beginPath(); cg.arc(jx, jy - 2.8, 5.3, Math.PI, 0); cg.fill();

              // Subtle camera / phone flash
              if (r() < 0.09) {
                cg.fillStyle = "rgba(255,248,220,0.95)";
                cg.beginPath(); cg.arc(jx + (r() - 0.5) * 5, jy - 6, 2.2, 0, Math.PI * 2); cg.fill();
              }
            }
          }
          // Paint clean vertical stair aisles on top
          for (const ax of [0, 244, n - 20]) {
            cg.fillStyle = "#1e293b";
            cg.fillRect(ax, 0, 28, n);
            cg.fillStyle = "rgba(226,232,240,0.16)";
            for (let sy = 16; sy < n; sy += 26) cg.fillRect(ax + 3, sy, 22, 3);
          }
        });
        crowdTex.wrapS = crowdTex.wrapT = THREE.RepeatWrapping;
        crowdTex.flipY = false; crowdTex.repeat.set(2, 1);
        disposables.push(crowdTex);
        m.map = crowdTex;
        m.color.setHex(0xffffff);
        m.emissive = new THREE.Color(0x28354f);
        m.emissiveMap = crowdTex;
        m.emissiveIntensity = 0.85;
        m.roughness = 0.88;
        m.metalness = 0.04;
        m.side = THREE.DoubleSide;
        window.__crowdTex = crowdTex;
        window.__crowdMat = m;
      } else if (obj.name === "Track_TunnelArch") {
        m.map = pbrConcrete.map;
        m.normalMap = pbrConcrete.normalMap;
        m.roughnessMap = pbrConcrete.roughnessMap;
        m.color.setHex(0xb0b8c4);
        m.metalness = 0.05;
        m.roughness = 0.9;
      } else if (obj.name === "Track_Curbs") {
        m.map = tex.curb;
      } else if (obj.name === "Track_BoostPads") {
        boostMat = m; m.roughness = 1.0; m.metalness = 0.0; m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; m.transparent = true; m.depthWrite = false; m.emissiveIntensity = 1.1; m.map = tex.boost; m.roughness = 1.0; m.metalness = 0.0; m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; m.emissiveIntensity = 1.1; m.emissiveMap = tex.boost;
      }
      m.transmission = 0;
      m.needsUpdate = true;
    });
    scene.add(trackRes.scene);
    disposables.push(trackRes.scene);

    carPrototypes["renault-5"] = normalizeR5(r5.scene);
    hydrateCar(carPrototypes["renault-5"], true);
    for (const [id, gltf] of [["sedan_1984", sedan], ["taxi_1984", taxi], ["wagon_1984", wagon]]) {
      hydrateCar(gltf.scene, false);
      carPrototypes[id] = gltf.scene;
    }
    for (const c of sim.cars) {
      const proto = carPrototypes[c.carId];
      const w = new THREE.Group();
      const visual = proto.clone(true);
      w.add(visual);
      scene.add(w);
      carWrappers.push(w);
    }
    buildPools();
    mounted = true;
    resize(container ? container.clientWidth : 800, container ? container.clientHeight : 450);
    lastTs = performance.now();
    raf = window.requestAnimationFrame(loop);
    return { ok: true };
  }

  function badgetag(opts) {
    if (opts.badgeElements && opts.badgeElements.length >= 3) badgeEls = opts.badgeElements.slice(0, 3);
    else if (container) badgeEls = [0, 1, 2].map((i) => container.querySelector(`#callout-${i}`)).filter(Boolean);
  }

  function resize(w, h) {
    if (!renderer || !camera) return;
    if (isTouchOrMobileDevice()) {
      dpr = Math.min(dpr, window.devicePixelRatio || 1, 1.5);
      renderer.setPixelRatio(dpr);
    }
    const width = Math.max(1, Math.floor(w)), height = Math.max(1, Math.floor(h));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function reset() {
    if (!sim) return;
    const oldBest = sim.best;
    const fresh = createSimulation(sim.extras, { reducedMotion: sim.reducedMotion });
    fresh.best = oldBest;
    for (const key of Object.keys(sim)) delete sim[key];
    Object.assign(sim, fresh);
    paused = false; audio.setPaused(false);
  }

  function dispose() {
    disposed = true; mounted = false;
    if (raf) window.cancelAnimationFrame(raf);
    if (audio) audio.dispose();
    if (scene) scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      const ms = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
      for (const m of ms) if (m) m.dispose();
    });
    for (const d of disposables) if (d && typeof d.dispose === "function") d.dispose();
    disposables.length = 0;
    if (envRT) { envRT.dispose(); envRT = null; }
    if (renderer) { renderer.dispose(); renderer.forceContextLoss(); }
    renderer = null; scene = null; camera = null; sim = null;
  }

  function suspendForLifecycle() {
    if (disposed || lifecycleSuspended) return;
    lifecycleSuspended = true;
    if (raf) { window.cancelAnimationFrame(raf); raf = 0; }
    if (audio) audio.setPaused(true);
  }

  function resumeFromLifecycle() {
    if (disposed || !lifecycleSuspended || !mounted) return;
    lifecycleSuspended = false;
    lastTs = performance.now();
    if (audio) audio.setPaused(paused);
    if (!raf) raf = window.requestAnimationFrame(loop);
  }

  return {
    mount, update: loop, resize,
    setPaused(v) { paused = Boolean(v); if (audio) audio.setPaused(paused); },
    toggleCameraMode() { camMode = camMode === "chase" ? "bumper" : "chase"; return camMode; }, togglePause() { this.setPaused(!paused); return paused; },
    reset, dispose,
    setInput(inp) { if (inp.throttle !== undefined) input.throttle = clamp(inp.throttle, 0, 1); if (inp.brake !== undefined) input.brake = clamp(inp.brake, 0, 1); if (inp.steer !== undefined) input.steer = clamp(inp.steer, -1, 1); if (inp.drift !== undefined) input.drift = Boolean(inp.drift); if (inp.boost !== undefined) input.boost = Boolean(inp.boost); },
    setMuted(v) { if (audio) audio.setMuted(v); },
    isMuted() { return audio ? audio.isMuted() : false; },
    getState, getScore() { return getState().score; }, getBest() { return sim ? sim.best : loadBest(); },
    unlockAudio() { return audio ? audio.unlock() : false; },
    suspendForLifecycle,
    resumeFromLifecycle,
  };
}
