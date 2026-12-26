// Pure procedural twilight floating-island sanctuary for `fantasy-454`.
// Zero GLBs, zero external URLs, zero CDNs, zero Hebrew.
// Pure helpers stay Node-runnable; Three.js & Web Audio are injected/guarded.

export const FANTASY_454_ISLAND_RADIUS = 13.5;
export const FANTASY_454_WALK_RADIUS = 11.4;
export const FANTASY_454_RETURN_PORTAL_POS = Object.freeze([0, 0, -10.0]);
export const FANTASY_454_PORTAL_ID = "fantasy-to-space";
export const FANTASY_454_PORTAL_TARGET = "real-world:space:solar-orbit";

export function clampIslandPosition(x, z, maxRadius = FANTASY_454_WALK_RADIUS) {
  const px = Number.isFinite(x) ? x : 0;
  const pz = Number.isFinite(z) ? z : 0;
  const r = Math.hypot(px, pz);
  if (r <= maxRadius || r === 0) return [px, pz];
  const s = maxRadius / r;
  return [px * s, pz * s];
}

export function buildCrystalSpecs(count = 8) {
  const specs = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + 0.35;
    const radius = i % 2 === 0 ? 7.8 : 9.4;
    const isAmber = i % 2 === 1;
    specs.push(Object.freeze({
      id: `crystal-${i + 1}`,
      x: Number((Math.cos(angle) * radius).toFixed(3)),
      z: Number((Math.sin(angle) * radius).toFixed(3)),
      baseY: isAmber ? 2.15 : 2.65,
      height: isAmber ? 1.75 : 2.25,
      radius: isAmber ? 0.38 : 0.44,
      color: isAmber ? 0xf59e0b : 0xa855f7,
      emissive: isAmber ? 0xfcd34d : 0xc084fc,
      phase: Number((i * 0.92).toFixed(3)),
      bobAmp: 0.22 + (i % 3) * 0.08,
      spinSpeed: (i % 2 === 0 ? 1 : -1) * (0.28 + (i % 3) * 0.09)
    }));
  }
  return Object.freeze(specs);
}

function makePortalPlaqueTexture(THREE, text) {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext?.("2d");
    if (!ctx || typeof ctx.fillRect !== "function") return null;
    ctx.fillStyle = "#161129";
    ctx.fillRect(0, 0, 512, 96);
    ctx.strokeStyle = "#8ce9ff";
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 504, 88);
    ctx.fillStyle = "#fff0cc";
    ctx.font = "bold 28px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 256, 48, 476);
    const tex = new THREE.CanvasTexture(canvas);
    if ("colorSpace" in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  } catch {
    return null;
  }
}

export function createFantasyChimePad() {
  let audioCtx = null;
  let masterGain = null;
  let oscs = [];
  let lfo = null;
  let muted = false;
  let started = false;
  let disposed = false;

  function ensureStarted() {
    if (disposed || started || typeof window === "undefined") return false;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (typeof Ctx !== "function") return false;
    try {
      audioCtx = new Ctx();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = muted ? 0 : 0.045;
      masterGain.connect(audioCtx.destination);

      const filter = audioCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 920;
      filter.connect(masterGain);

      // Gentle crystalline twilight triad (D3, A3, E4, F#4)
      const freqs = [146.83, 220.0, 329.63, 369.99];
      oscs = freqs.map((hz, i) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = i < 2 ? "sine" : "triangle";
        osc.frequency.value = hz;
        g.gain.value = i < 2 ? 0.35 : 0.14;
        osc.connect(g);
        g.connect(filter);
        osc.start();
        return osc;
      });

      lfo = audioCtx.createOscillator();
      const lfoGain = audioCtx.createGain();
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  return {
    unlock() {
      if (!started) ensureStarted();
      if (audioCtx?.state === "suspended") {
        audioCtx.resume?.().catch?.(() => {});
      }
    },
    isMuted: () => muted,
    toggleMute() {
      muted = !muted;
      if (masterGain) masterGain.gain.value = muted ? 0 : 0.045;
      return muted;
    },
    setMuted(flag) {
      muted = Boolean(flag);
      if (masterGain) masterGain.gain.value = muted ? 0 : 0.045;
    },
    dispose() {
      disposed = true;
      for (const osc of oscs) {
        try { osc.stop(); osc.disconnect(); } catch {}
      }
      oscs = [];
      try { lfo?.stop?.(); lfo?.disconnect?.(); } catch {}
      lfo = null;
      try { masterGain?.disconnect?.(); } catch {}
      masterGain = null;
      try { audioCtx?.close?.(); } catch {}
      audioCtx = null;
      started = false;
    }
  };
}

export function createFantasySceneAdapter({ THREE, data = {}, reducedMotion = false, actions = {} } = {}) {
  const disposables = [];
  const track = res => {
    if (res) disposables.push(res);
    return res;
  };

  let isReducedMotion = Boolean(reducedMotion);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0f0b21);
  scene.fog = new THREE.FogExp2(0x160f30, 0.011);

  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.2, 420);
  const spawn = Array.isArray(data?.spawn?.position) ? data.spawn.position : [0, 1.65, 8.2];
  const player = {
    x: Number.isFinite(spawn[0]) ? spawn[0] : 0,
    y: Number.isFinite(spawn[1]) ? spawn[1] : 1.65,
    z: Number.isFinite(spawn[2]) ? spawn[2] : 8.2,
    yaw: Number.isFinite(data?.spawn?.yaw) ? data.spawn.yaw : 0,
    pitch: 0.08
  };

  // Stylized twilight starlit sky dome
  const skyGeo = track(new THREE.SphereGeometry(240, 28, 18));
  const skyMat = track(new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0x070514) },
      uMid: { value: new THREE.Color(0x1f1442) },
      uHorizon: { value: new THREE.Color(0x52316b) },
      uGlow: { value: new THREE.Color(0xd99b52) }
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGlow;
      varying vec3 vWorldDir;
      void main() {
        float h = clamp(vWorldDir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.42, 0.68, h));
        col = mix(col, uZenith, smoothstep(0.64, 0.96, h));
        float band = exp(-pow((vWorldDir.y - 0.04) * 5.2, 2.0));
        col += uGlow * band * 0.22;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  }));
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = "fantasy-twilight-sky";
  scene.add(skyDome);

  // Starfield points (deterministic LCG)
  const starCount = 480;
  const starPositions = new Float32Array(starCount * 3);
  let seed = 4541984;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < starCount; i += 1) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(rand() * 0.92 + 0.08);
    const dist = 165 + rand() * 55;
    starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * dist;
    starPositions[i * 3 + 1] = Math.cos(phi) * dist;
    starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * dist;
  }
  const starGeo = track(new THREE.BufferGeometry());
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  const starMat = track(new THREE.PointsMaterial({ color: 0xf7e7ff, size: 1.05, sizeAttenuation: true }));
  const stars = new THREE.Points(starGeo, starMat);
  stars.name = "fantasy-stars";
  scene.add(stars);

  // Lighting
  const hemiLight = new THREE.HemisphereLight(0xb99aff, 0x261a38, 0.85);
  scene.add(hemiLight);
  const keyLight = new THREE.DirectionalLight(0xffdcb0, 1.35);
  keyLight.position.set(18, 26, 14);
  scene.add(keyLight);
  const amethystLight = new THREE.PointLight(0xb072ff, 22, 34, 1.5);
  amethystLight.position.set(-5.5, 4.2, -2.5);
  scene.add(amethystLight);
  const amberLight = new THREE.PointLight(0xf6b146, 18, 30, 1.5);
  amberLight.position.set(5.5, 3.8, 3.0);
  scene.add(amberLight);

  // Floating layered basalt plinth
  const islandGroup = new THREE.Group();
  islandGroup.name = "fantasy-floating-island";
  const topStoneMat = track(new THREE.MeshStandardMaterial({ color: 0x3b3550, roughness: 0.88, metalness: 0.12 }));
  const underStoneMat = track(new THREE.MeshStandardMaterial({ color: 0x252036, roughness: 0.94, metalness: 0.08 }));
  const deckGeo = track(new THREE.CylinderGeometry(FANTASY_454_ISLAND_RADIUS, FANTASY_454_ISLAND_RADIUS * 0.92, 1.6, 12));
  const deckMesh = new THREE.Mesh(deckGeo, topStoneMat);
  deckMesh.position.y = -0.8;
  islandGroup.add(deckMesh);

  const keelGeo = track(new THREE.ConeGeometry(FANTASY_454_ISLAND_RADIUS * 0.84, 10.5, 10));
  keelGeo.rotateX(Math.PI);
  const keelMesh = new THREE.Mesh(keelGeo, underStoneMat);
  keelMesh.position.y = -6.8;
  islandGroup.add(keelMesh);

  // Inner luminous carved stone dais & rune ring
  const daisGeo = track(new THREE.CylinderGeometry(4.2, 4.7, 0.22, 8));
  const daisMat = track(new THREE.MeshStandardMaterial({ color: 0x4b4266, roughness: 0.72, metalness: 0.18 }));
  const daisMesh = new THREE.Mesh(daisGeo, daisMat);
  daisMesh.position.y = 0.02;
  islandGroup.add(daisMesh);

  const runeRingGeo = track(new THREE.RingGeometry(4.45, 4.78, 48));
  runeRingGeo.rotateX(-Math.PI / 2);
  const runeRingMat = track(new THREE.MeshBasicMaterial({
    color: 0xc084fc,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide
  }));
  const runeRing = new THREE.Mesh(runeRingGeo, runeRingMat);
  runeRing.position.y = 0.025;
  islandGroup.add(runeRing);

  const outerRingGeo = track(new THREE.RingGeometry(11.75, 12.05, 48));
  outerRingGeo.rotateX(-Math.PI / 2);
  const outerRingMat = track(new THREE.MeshBasicMaterial({
    color: 0xf6b146,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide
  }));
  const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
  outerRing.position.y = 0.02;
  islandGroup.add(outerRing);

  scene.add(islandGroup);

  // Softly floating amethyst & amber crystals
  const crystalSpecs = buildCrystalSpecs(8);
  const crystalMeshes = crystalSpecs.map(spec => {
    const geo = track(new THREE.OctahedronGeometry(spec.radius, 0));
    geo.scale(1, spec.height / (spec.radius * 2), 1);
    const mat = track(new THREE.MeshStandardMaterial({
      color: spec.color,
      emissive: spec.emissive,
      emissiveIntensity: 0.85,
      roughness: 0.18,
      metalness: 0.35
    }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = spec.id;
    mesh.position.set(spec.x, spec.baseY, spec.z);
    scene.add(mesh);
    return { mesh, spec };
  });

  // Gentle drifting mist ring around perimeter
  const mistGeo = track(new THREE.TorusGeometry(FANTASY_454_ISLAND_RADIUS + 2.4, 1.35, 10, 48));
  mistGeo.rotateX(Math.PI / 2);
  const mistMat = track(new THREE.MeshBasicMaterial({
    color: 0x9b7be6,
    transparent: true,
    opacity: 0.16,
    depthWrite: false
  }));
  const mistRing = new THREE.Mesh(mistGeo, mistMat);
  mistRing.name = "fantasy-mist-ring";
  mistRing.position.y = -0.9;
  scene.add(mistRing);

  // Return Portal arch to Earth–Moon Solar Orbit
  const portalGroup = new THREE.Group();
  portalGroup.name = "fantasy-return-portal";
  portalGroup.position.set(...FANTASY_454_RETURN_PORTAL_POS);
  const archGeo = track(new THREE.TorusGeometry(2.35, 0.22, 12, 36));
  const archMat = track(new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.05,
    roughness: 0.22,
    metalness: 0.65
  }));
  const archMesh = new THREE.Mesh(archGeo, archMat);
  archMesh.position.y = 2.5;
  portalGroup.add(archMesh);

  const vortexGeo = track(new THREE.CircleGeometry(2.1, 32));
  const vortexMat = track(new THREE.MeshBasicMaterial({
    color: 0x8be9fd,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false
  }));
  const vortexMesh = new THREE.Mesh(vortexGeo, vortexMat);
  vortexMesh.position.y = 2.5;
  portalGroup.add(vortexMesh);

  const plaqueTex = makePortalPlaqueTexture(THREE, "RETURN TO SOLAR ORBIT");
  if (plaqueTex) track(plaqueTex);
  const plaqueGeo = track(new THREE.PlaneGeometry(3.8, 0.72));
  const plaqueMat = track(new THREE.MeshBasicMaterial({
    map: plaqueTex || null,
    color: plaqueTex ? 0xffffff : 0x262040,
    side: THREE.DoubleSide
  }));
  const plaqueMesh = new THREE.Mesh(plaqueGeo, plaqueMat);
  plaqueMesh.position.set(0, 5.25, 0.15);
  portalGroup.add(plaqueMesh);
  scene.add(portalGroup);

  // Subtle crystalline ambient chime pad (respects mute, starts on interaction)
  const chimePad = createFantasyChimePad();

  let simTime = 0;
  let disposed = false;

  function syncCamera() {
    camera.position.set(player.x, player.y, player.z);
    camera.rotation.order = "YXZ";
    camera.rotation.y = player.yaw;
    camera.rotation.x = player.pitch;
  }
  syncCamera();

  function triggerPortal(portalId = FANTASY_454_PORTAL_ID) {
    if (portalId && portalId !== FANTASY_454_PORTAL_ID) return false;
    actions.transitionThroughPortal?.({
      id: FANTASY_454_PORTAL_ID,
      label: "Earth–Moon Solar Orbit",
      targetWorldId: FANTASY_454_PORTAL_TARGET,
      position: [...FANTASY_454_RETURN_PORTAL_POS],
      realmGate: true
    });
    return true;
  }

  function update(delta, _time, input = {}) {
    if (disposed) return;
    const dt = Math.min(Math.max(Number.isFinite(delta) ? delta : 0.016, 0), 0.05);
    simTime += dt;

    if (!input.overlayOpen) {
      if (Number.isFinite(input.lookX) && input.lookX !== 0) {
        player.yaw -= input.lookX * 0.0028;
      }
      if (Number.isFinite(input.lookY) && input.lookY !== 0) {
        player.pitch = Math.max(-1.05, Math.min(1.05, player.pitch - input.lookY * 0.0024));
      }
      const fwd = Number(input.throttle) || 0;
      const strafe = Number(input.steer) || 0;
      if (fwd !== 0 || strafe !== 0) {
        const speed = input.sprint ? 7.2 : 4.4;
        const sinY = Math.sin(player.yaw);
        const cosY = Math.cos(player.yaw);
        const nextX = player.x + (-sinY * fwd + cosY * strafe) * speed * dt;
        const nextZ = player.z + (-cosY * fwd - sinY * strafe) * speed * dt;
        const [cx, cz] = clampIslandPosition(nextX, nextZ);
        player.x = cx;
        player.z = cz;
      }
    }

    const motionScale = isReducedMotion ? 0.15 : 1.0;
    for (const { mesh, spec } of crystalMeshes) {
      mesh.position.y = spec.baseY + Math.sin(simTime * 1.15 + spec.phase) * spec.bobAmp * motionScale;
      mesh.rotation.y += spec.spinSpeed * dt * motionScale;
    }
    mistRing.rotation.z += 0.045 * dt * motionScale;
    vortexMesh.rotation.z -= 0.42 * dt * motionScale;
    runeRingMat.opacity = 0.60 + Math.sin(simTime * 1.6) * 0.14 * motionScale;

    syncCamera();
  }

  function getNearbyPrompt() {
    const dist = Math.hypot(player.x - FANTASY_454_RETURN_PORTAL_POS[0], player.z - FANTASY_454_RETURN_PORTAL_POS[2]);
    if (dist <= 4.4) {
      return {
        id: FANTASY_454_PORTAL_ID,
        key: "E",
        label: "Return to Earth–Moon Orbit",
        onTrigger: () => triggerPortal(FANTASY_454_PORTAL_ID)
      };
    }
    return null;
  }

  function handleKeyAction(code) {
    if (code === "KeyE") {
      const prompt = getNearbyPrompt();
      if (prompt) {
        prompt.onTrigger();
        return true;
      }
    }
    if (code === "KeyU") {
      const muted = chimePad.toggleMute();
      actions.showInteractionMessage?.(muted ? "Sanctuary chimes muted." : "Sanctuary chimes active.");
      return true;
    }
    return false;
  }

  function getDiagnostics() {
    return {
      worldId: "fantasy-454",
      environment: "fantasy-sanctuary",
      mode: "exterior",
      position: [player.x, player.y, player.z],
      yaw: player.yaw,
      pitch: player.pitch,
      crystalCount: crystalMeshes.length,
      proceduralOnly: true,
      soundMuted: chimePad.isMuted()
    };
  }

  function setQaState(opts = {}) {
    if (Array.isArray(opts.position) && opts.position.length === 3) {
      player.x = Number(opts.position[0]) || 0;
      player.y = Number(opts.position[1]) || 1.65;
      player.z = Number(opts.position[2]) || 0;
    }
    if (typeof opts.yaw === "number") player.yaw = opts.yaw;
    if (typeof opts.pitch === "number") player.pitch = opts.pitch;
    syncCamera();
    return getDiagnostics();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    chimePad.dispose();
    for (const item of disposables) {
      try { item.dispose?.(); } catch {}
    }
    disposables.length = 0;
    scene.clear?.();
  }

  return {
    scene,
    camera,
    chimePad,
    update,
    beforeRender: () => {},
    handleKeyAction,
    handleEscape: () => false,
    setReducedMotion: flag => { isReducedMotion = Boolean(flag); },
    setQualityKnobs: () => {},
    getNearbyPrompt,
    getTelemetryText: () => "Fantasy 454 · Twilight Floating Sanctuary",
    triggerPortal,
    getStreamStats: () => null,
    getDiagnostics,
    getLiveState: () => getDiagnostics(),
    setQaState,
    dispose
  };
}
