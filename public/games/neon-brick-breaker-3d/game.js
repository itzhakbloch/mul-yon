import * as THREE from "../../vendor/three/build/three.module.js";

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

function makeAudio() {
  let ctx = null;
  let muted = false;
  function ensure() {
    if (muted) return null;
    if (!ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      ctx = new Ctx();
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }
  function beep(freq = 440, duration = 0.08, type = "sine", gain = 0.04) {
    const c = ensure();
    if (!c) return;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = gain;
    osc.connect(g);
    g.connect(c.destination);
    osc.start();
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + duration);
    osc.stop(c.currentTime + duration);
  }
  return {
    unlock() {
      const c = ensure();
      if (!c) return false;
      if (c.state === "suspended") c.resume().catch(() => {});
      return c.state === "running";
    },
    setMuted(v) { muted = !!v; },
    isMuted() { return muted; },
    bounce() { beep(520, 0.06, "square", 0.03); },
    brick() { beep(880, 0.08, "triangle", 0.04); },
    lose() { beep(160, 0.2, "sawtooth", 0.04); },
    win() { beep(660, 0.08, "triangle", 0.04); setTimeout(() => beep(990, 0.12, "triangle", 0.04), 70); }
  };
}

export function createGame() {
  const state = {
    score: 0,
    best: 0,
    lives: 3,
    level: 1,
    paused: false,
    running: false,
    launched: false,
    gameOver: false,
    won: false,
    paddleX: 0,
    paddleDir: 0,
    ballX: 0,
    ballZ: 4.2,
    ballVX: 0,
    ballVZ: 0,
    bricks: [],
    time: 0
  };
  const bounds = { w: 8.4, d: 12, paddleZ: 5.1, paddleW: 1.8, paddleH: 0.4, paddleD: 0.8, ballR: 0.28 };
  let container = null;
  let canvas = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let raf = 0;
  let lastTs = 0;
  let disposed = false;
  let paddleMesh = null;
  let ballMesh = null;
  let wallGroup = null;
  let brickGroup = null;
  let brickMeshes = [];
  let light1 = null;
  let light2 = null;
  let floor = null;
  let onState = null;
  let pointerActive = false;
  const audio = makeAudio();
  const reduceMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function emit() { if (typeof onState === "function") onState(getPublicState()); }

  function getPublicState() {
    return {
      score: state.score,
      best: state.best,
      lives: state.lives,
      level: state.level,
      paused: state.paused,
      running: state.running,
      launched: state.launched,
      gameOver: state.gameOver,
      won: state.won
    };
  }

  function resetBallAndPaddle() {
    state.paddleX = 0;
    state.ballX = state.paddleX;
    state.ballZ = bounds.paddleZ - 0.7;
    state.ballVX = 0;
    state.ballVZ = 0;
    state.launched = false;
  }

  function buildBricks() {
    const cols = 8;
    const rows = 4 + Math.min(state.level - 1, 2);
    state.bricks = [];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        state.bricks.push({
          x: -3.5 + c * 1.0,
          z: -4.6 + r * 0.8,
          w: 0.86,
          d: 0.46,
          h: 0.45,
          alive: true,
          hp: 1 + (r === 0 && state.level > 1 ? 1 : 0),
          color: [0x38f2ff, 0xff4fd8, 0xffd166, 0x7cff6b, 0x9a7dff][(r + state.level) % 5]
        });
      }
    }
  }

  function clearGroup(group) {
    if (!group) return;
    for (let i = group.children.length - 1; i >= 0; i -= 1) {
      const obj = group.children[i];
      group.remove(obj);
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    }
  }

  function rebuildBrickMeshes() {
    clearGroup(brickGroup);
    brickMeshes = [];
    for (const brick of state.bricks) {
      const geo = new THREE.BoxGeometry(brick.w, brick.h, brick.d);
      const mat = new THREE.MeshStandardMaterial({ color: brick.color, emissive: new THREE.Color(brick.color), emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.2 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(brick.x, brick.h / 2, brick.z);
      mesh.visible = brick.alive;
      brickGroup.add(mesh);
      brickMeshes.push(mesh);
    }
  }

  function makeScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x091022);
    scene.fog = new THREE.Fog(0x091022, 12, 28);
    camera = new THREE.PerspectiveCamera(50, 1, 0.1, 60);
    camera.position.set(0, 10.5, 10.5);
    camera.lookAt(0, 0, 0.5);

    const amb = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(amb);
    light1 = new THREE.DirectionalLight(0x8fd7ff, 1.1);
    light1.position.set(5, 10, 4);
    scene.add(light1);
    light2 = new THREE.PointLight(0xff4fd8, 1.2, 40);
    light2.position.set(-5, 6, -2);
    scene.add(light2);

    const floorGeo = new THREE.PlaneGeometry(10.5, 14);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x121a2f, roughness: 0.9, metalness: 0.05 });
    floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.01;
    scene.add(floor);

    wallGroup = new THREE.Group();
    scene.add(wallGroup);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x23315f, emissive: 0x112244, emissiveIntensity: 0.4, roughness: 0.4 });
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.8, 14), wallMat);
    left.position.set(-4.6, 0.4, 0);
    const right = left.clone();
    right.position.set(4.6, 0.4, 0);
    const top = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.8, 0.4), wallMat.clone());
    top.position.set(0, 0.4, -6.8);
    wallGroup.add(left, right, top);

    paddleMesh = new THREE.Mesh(
      new THREE.BoxGeometry(bounds.paddleW, bounds.paddleH, bounds.paddleD),
      new THREE.MeshStandardMaterial({ color: 0x7cff6b, emissive: 0x2aff88, emissiveIntensity: 0.45, roughness: 0.25, metalness: 0.2 })
    );
    paddleMesh.position.set(0, 0.25, bounds.paddleZ);
    scene.add(paddleMesh);

    ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(bounds.ballR, 20, 20),
      new THREE.MeshStandardMaterial({ color: 0xfff2a8, emissive: 0xffd166, emissiveIntensity: 0.7, roughness: 0.15, metalness: 0.1 })
    );
    ballMesh.position.set(0, 0.28, bounds.paddleZ - 0.7);
    scene.add(ballMesh);

    brickGroup = new THREE.Group();
    scene.add(brickGroup);
  }

  function resize(w, h) {
    if (!renderer || !camera) return;
    const width = Math.max(1, Math.floor(w));
    const height = Math.max(1, Math.floor(h));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function syncMeshes() {
    if (!paddleMesh || !ballMesh) return;
    paddleMesh.position.x = state.paddleX;
    ballMesh.position.x = state.ballX;
    ballMesh.position.z = state.ballZ;
    for (let i = 0; i < state.bricks.length; i += 1) {
      const b = state.bricks[i];
      const m = brickMeshes[i];
      if (m) m.visible = b.alive;
    }
    if (light2 && !reduceMotion()) {
      light2.intensity = 1.0 + Math.sin(state.time * 0.002) * 0.2;
    }
  }

  function launch() {
    if (state.gameOver || state.won) return;
    if (!state.launched) {
      state.launched = true;
      const angle = (Math.random() * 0.8 - 0.4);
      const speed = 5.2 + (state.level - 1) * 0.35;
      state.ballVX = Math.sin(angle) * speed;
      state.ballVZ = -Math.cos(angle) * speed;
      emit();
    }
  }

  function reset(full = false) {
    if (full) {
      state.score = 0;
      state.lives = 3;
      state.level = 1;
      state.gameOver = false;
      state.won = false;
    }
    state.paused = false;
    buildBricks();
    rebuildBrickMeshes();
    resetBallAndPaddle();
    state.time = 0;
    emit();
  }

  function nextLevel() {
    state.level += 1;
    state.launched = false;
    buildBricks();
    rebuildBrickMeshes();
    resetBallAndPaddle();
    audio.win();
    emit();
  }

  function loseLife() {
    state.lives -= 1;
    audio.lose();
    if (state.lives <= 0) {
      state.gameOver = true;
      state.launched = false;
      state.best = Math.max(state.best, state.score);
      persistBest();
    } else {
      resetBallAndPaddle();
    }
    emit();
  }

  function persistBest() {
    try { window.localStorage.setItem("mul-yon:classic-3d:neon-brick-breaker-3d:best:v1", String(state.best)); } catch {}
  }
  function loadBest() {
    try {
      const raw = window.localStorage.getItem("mul-yon:classic-3d:neon-brick-breaker-3d:best:v1");
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0) state.best = Math.floor(n);
    } catch {}
  }

  function update(dt) {
    if (!state.running || state.paused || state.gameOver) return;
    state.time += dt * 1000;
    const speedPad = 6.2;
    state.paddleX = clamp(state.paddleX + state.paddleDir * speedPad * dt, -3.7, 3.7);
    if (!state.launched) {
      state.ballX = state.paddleX;
      state.ballZ = bounds.paddleZ - 0.7;
      syncMeshes();
      return;
    }
    state.ballX += state.ballVX * dt;
    state.ballZ += state.ballVZ * dt;

    // walls
    if (state.ballX < -4.1) { state.ballX = -4.1; state.ballVX = Math.abs(state.ballVX); audio.bounce(); }
    if (state.ballX > 4.1) { state.ballX = 4.1; state.ballVX = -Math.abs(state.ballVX); audio.bounce(); }
    if (state.ballZ < -6.3) { state.ballZ = -6.3; state.ballVZ = Math.abs(state.ballVZ); audio.bounce(); }

    // paddle
    if (state.ballVZ > 0 && state.ballZ >= bounds.paddleZ - 0.55 && state.ballZ <= bounds.paddleZ + 0.35) {
      if (Math.abs(state.ballX - state.paddleX) <= bounds.paddleW * 0.62) {
        const hit = clamp((state.ballX - state.paddleX) / (bounds.paddleW * 0.62), -1, 1);
        const speed = Math.min(9.5, Math.hypot(state.ballVX, state.ballVZ) + 0.08);
        state.ballVX = hit * speed * 0.75;
        state.ballVZ = -Math.sqrt(Math.max(1, speed * speed - state.ballVX * state.ballVX));
        state.ballZ = bounds.paddleZ - 0.56;
        audio.bounce();
      }
    }

    // bricks
    for (let i = 0; i < state.bricks.length; i += 1) {
      const b = state.bricks[i];
      if (!b.alive) continue;
      const dx = Math.abs(state.ballX - b.x);
      const dz = Math.abs(state.ballZ - b.z);
      if (dx <= b.w * 0.5 + bounds.ballR && dz <= b.d * 0.5 + bounds.ballR) {
        b.hp -= 1;
        if (b.hp <= 0) {
          b.alive = false;
          state.score += 10;
          if (state.score > state.best) { state.best = state.score; persistBest(); }
        } else {
          state.score += 5;
          if (state.score > state.best) { state.best = state.score; persistBest(); }
          if (brickMeshes[i] && brickMeshes[i].material) brickMeshes[i].material.emissiveIntensity = 0.8;
        }
        if (dx / b.w > dz / b.d) state.ballVX *= -1;
        else state.ballVZ *= -1;
        audio.brick();
        break;
      }
    }

    // miss
    if (state.ballZ > 7.4) {
      loseLife();
    }

    if (state.bricks.every((b) => !b.alive)) {
      nextLevel();
    }
    syncMeshes();
    emit();
  }

  function render() {
    if (!renderer || !scene || !camera) return;
    renderer.render(scene, camera);
  }

  function loop(ts) {
    if (disposed) return;
    const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
    lastTs = ts;
    update(dt);
    render();
    raf = window.requestAnimationFrame(loop);
  }

  function mount(mountContainer, opts = {}) {
    container = mountContainer;
    canvas = opts.canvas || container.querySelector("canvas");
    onState = typeof opts.onState === "function" ? opts.onState : null;
    loadBest();
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    } catch (err) {
      return { ok: false, error: "WebGL unavailable" };
    }
    if (!renderer || !renderer.getContext()) {
      renderer = null;
      return { ok: false, error: "WebGL unavailable" };
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    makeScene();
    buildBricks();
    rebuildBrickMeshes();
    resetBallAndPaddle();
    resize(container.clientWidth || 800, container.clientHeight || 450);
    syncMeshes();
    render();
    state.running = true;
    lastTs = performance.now();
    raf = window.requestAnimationFrame(loop);
    emit();
    return { ok: true };
  }

  function setDirection(dir) { state.paddleDir = clamp(dir, -1, 1); }
  function setPaused(v) { state.paused = !!v; emit(); }
  function togglePause() { setPaused(!state.paused); }
  function setMuted(v) { audio.setMuted(v); }
  function isMuted() { return audio.isMuted(); }

  function onPointer(clientX) {
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const ratio = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    state.paddleX = -3.7 + ratio * 7.4;
    if (!state.launched) state.ballX = state.paddleX;
  }

  function dispose() {
    disposed = true;
    state.running = false;
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
    if (scene) {
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
    if (renderer) {
      renderer.dispose();
      renderer.forceContextLoss();
    }
    renderer = null;
    scene = null;
    camera = null;
    container = null;
    canvas = null;
    brickMeshes = [];
  }

  function getScore() { return state.score; }
  function getBest() { return state.best; }

  return {
    mount,
    update: (dt) => update(dt),
    resize,
    setPaused,
    reset: () => reset(true),
    dispose,
    launch,
    setDirection,
    togglePause,
    setMuted,
    isMuted,
    unlockAudio() { return audio.unlock(); },
    onPointer,
    getScore,
    getBest,
    getState: getPublicState
  };
}

