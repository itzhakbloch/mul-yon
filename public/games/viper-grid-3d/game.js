import * as THREE from "../../vendor/three/build/three.module.js";

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function makeAudio() {
  let ctx = null; let muted = false;
  function ensure() {
    if (muted) return null;
    if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C(); }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }
  function beep(freq = 440, duration = 0.08, type = "sine", gain = 0.04) {
    const c = ensure(); if (!c) return;
    const o = c.createOscillator(); const g = c.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = gain;
    o.connect(g); g.connect(c.destination); o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + duration); o.stop(c.currentTime + duration);
  }
  return { setMuted(v) { muted = !!v; }, isMuted() { return muted; }, eat() { beep(740, 0.07, "triangle", 0.05); }, turn() { beep(320, 0.03, "square", 0.015); }, die() { beep(120, 0.25, "sawtooth", 0.05); } };
}

export function createGame() {
  const GRID = 14;
  const CELL = 0.62;
  const OFFSET = (GRID * CELL) / 2 - CELL / 2;
  const state = { score: 0, best: 0, paused: false, running: false, gameOver: false, dir: { x: 1, y: 0 }, nextDir: { x: 1, y: 0 }, snake: [], food: { x: 5, y: 7 }, acc: 0, stepMs: 170, speedLevel: 1 };
  let container = null, canvas = null, renderer = null, scene = null, camera = null, raf = 0, lastTs = 0, disposed = false;
  let board = null, snakeGroup = null, foodMesh = null, onState = null;
  const audio = makeAudio();
  const reduceMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function emit() { if (typeof onState === "function") onState(getState()); }
  function getState() { return { score: state.score, best: state.best, length: state.snake.length, speed: state.speedLevel, paused: state.paused, running: state.running, gameOver: state.gameOver }; }

  function cellToPos(x, y) { return { x: -OFFSET + x * CELL, z: -OFFSET + y * CELL }; }
  function placeFood() {
    const taken = new Set(state.snake.map((s) => `${s.x},${s.y}`));
    const free = [];
    for (let y = 0; y < GRID; y += 1) for (let x = 0; x < GRID; x += 1) if (!taken.has(`${x},${y}`)) free.push({ x, y });
    if (!free.length) { state.food = { x: 0, y: 0 }; return; }
    state.food = free[Math.floor(Math.random() * free.length)];
  }

  function reset(full = false) {
    if (full) { state.score = 0; state.gameOver = false; state.speedLevel = 1; state.stepMs = 170; }
    state.snake = [{ x: 7, y: 7 }, { x: 6, y: 7 }, { x: 5, y: 7 }];
    state.dir = { x: 1, y: 0 }; state.nextDir = { x: 1, y: 0 };
    state.paused = false; state.gameOver = false; state.acc = 0;
    placeFood();
    syncMeshes();
    emit();
  }

  function loadBest() { try { const n = Number(window.localStorage.getItem("mul-yon:classic-3d:viper-grid-3d:best:v1")); if (Number.isFinite(n) && n >= 0) state.best = Math.floor(n); } catch {} }
  function saveBest() { try { window.localStorage.setItem("mul-yon:classic-3d:viper-grid-3d:best:v1", String(state.best)); } catch {} }

  function clearGroup(group) { if (!group) return; for (let i = group.children.length - 1; i >= 0; i -= 1) { const o = group.children[i]; group.remove(o); if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); } }

  function makeScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101820);
    scene.fog = new THREE.Fog(0x101820, 10, 26);
    camera = new THREE.PerspectiveCamera(50, 1, 0.1, 60);
    camera.position.set(0, 10.5, 8.5); camera.lookAt(0, 0, 0);
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const d = new THREE.DirectionalLight(0x9ad7ff, 1.0); d.position.set(4, 10, 6); scene.add(d);
    const p = new THREE.PointLight(0x67ff8f, 0.9, 30); p.position.set(-4, 6, -4); scene.add(p);

    const base = new THREE.Mesh(new THREE.BoxGeometry(GRID * CELL + 0.8, 0.5, GRID * CELL + 0.8), new THREE.MeshStandardMaterial({ color: 0x1b2b38, roughness: 0.8, metalness: 0.1 }));
    base.position.y = -0.25; scene.add(base); board = base;

    const grid = new THREE.GridHelper(GRID * CELL, GRID, 0x4dd3ff, 0x294556);
    grid.position.y = 0.01; scene.add(grid);

    snakeGroup = new THREE.Group(); scene.add(snakeGroup);
    foodMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 18), new THREE.MeshStandardMaterial({ color: 0xff6b6b, emissive: 0xff3b4f, emissiveIntensity: 0.8, roughness: 0.2 }));
    foodMesh.position.y = 0.28; scene.add(foodMesh);
  }

  function syncMeshes() {
    if (!snakeGroup || !foodMesh) return;
    clearGroup(snakeGroup);
    state.snake.forEach((seg, i) => {
      const isHead = i === 0;
      const geo = new THREE.BoxGeometry(CELL * 0.82, isHead ? 0.55 : 0.42, CELL * 0.82);
      const mat = new THREE.MeshStandardMaterial({ color: isHead ? 0x9dff8a : 0x67ff8f, emissive: isHead ? 0x77ff77 : 0x2d8a4a, emissiveIntensity: isHead ? 0.5 : 0.25, roughness: 0.35, metalness: 0.1 });
      const m = new THREE.Mesh(geo, mat);
      const p = cellToPos(seg.x, seg.y);
      m.position.set(p.x, isHead ? 0.28 : 0.22, p.z);
      snakeGroup.add(m);
    });
    const fp = cellToPos(state.food.x, state.food.y);
    foodMesh.position.x = fp.x; foodMesh.position.z = fp.z;
    if (!reduceMotion()) foodMesh.position.y = 0.28 + Math.sin(performance.now() * 0.005) * 0.05;
  }

  function setDirection(x, y) {
    if (state.dir.x === -x && state.dir.y === -y) return;
    if (state.dir.x === x && state.dir.y === y) return;
    state.nextDir = { x, y };
  }

  function step() {
    state.dir = state.nextDir;
    const head = state.snake[0];
    const next = { x: head.x + state.dir.x, y: head.y + state.dir.y };
    if (next.x < 0 || next.y < 0 || next.x >= GRID || next.y >= GRID) {
      state.gameOver = true; audio.die(); if (state.score > state.best) { state.best = state.score; saveBest(); } emit(); return;
    }
    if (state.snake.some((s) => s.x === next.x && s.y === next.y)) {
      state.gameOver = true; audio.die(); if (state.score > state.best) { state.best = state.score; saveBest(); } emit(); return;
    }
    state.snake.unshift(next);
    if (next.x === state.food.x && next.y === state.food.y) {
      state.score += 10;
      if (state.score > state.best) { state.best = state.score; saveBest(); }
      audio.eat();
      if (state.score % 50 === 0) { state.speedLevel += 1; state.stepMs = Math.max(80, 170 - (state.speedLevel - 1) * 10); }
      placeFood();
    } else {
      state.snake.pop();
    }
    emit();
  }

  function update(dt) {
    if (!state.running || state.paused || state.gameOver) return;
    state.acc += dt * 1000;
    while (state.acc >= state.stepMs) {
      state.acc -= state.stepMs;
      step();
      if (state.gameOver) break;
    }
    syncMeshes();
  }

  function render() { if (renderer && scene && camera) renderer.render(scene, camera); }
  function loop(ts) { if (disposed) return; const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016); lastTs = ts; update(dt); render(); raf = window.requestAnimationFrame(loop); }

  function resize(w, h) { if (!renderer || !camera) return; renderer.setSize(Math.max(1, Math.floor(w)), Math.max(1, Math.floor(h)), false); camera.aspect = Math.max(1, w) / Math.max(1, h); camera.updateProjectionMatrix(); }

  function mount(mountContainer, opts = {}) {
    container = mountContainer; canvas = opts.canvas || container.querySelector("canvas"); onState = typeof opts.onState === "function" ? opts.onState : null;
    loadBest();
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false }); } catch { return { ok: false, error: "WebGL unavailable" }; }
    if (!renderer || !renderer.getContext()) { renderer = null; return { ok: false, error: "WebGL unavailable" }; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    makeScene(); reset(true); resize(container.clientWidth || 800, container.clientHeight || 450); render();
    state.running = true; lastTs = performance.now(); raf = window.requestAnimationFrame(loop); emit();
    return { ok: true };
  }

  function dispose() {
    disposed = true; state.running = false; if (raf) window.cancelAnimationFrame(raf);
    if (scene) scene.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); if (obj.material) obj.material.dispose(); });
    if (renderer) { renderer.dispose(); renderer.forceContextLoss(); }
    renderer = null; scene = null; camera = null;
  }

  return { mount, update, resize, setPaused(v) { state.paused = !!v; emit(); }, reset: () => reset(true), dispose, togglePause() { state.paused = !state.paused; emit(); }, setDirection, setMuted(v) { audio.setMuted(v); }, isMuted() { return audio.isMuted(); }, getState, getScore() { return state.score; }, getBest() { return state.best; } };
}

