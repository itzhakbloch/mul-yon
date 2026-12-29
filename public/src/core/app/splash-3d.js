/**
 * splash-3d.js (v8)
 * Two-stage luxury GLB splash viewer for Mul-Yon:
 *   - Stage 1: lightweight 3-piece brushed-gold 3D "M" crest under a procedural PMREM
 *     night-gold studio envMap while preloading & compiling ./assets/models/splash_logo.glb.
 *   - Stage 2: golden M parts open so the merged (~23 draw call) Brooklyn GLB emerges
 *     forward into a wall-clock-timed 360-degree drone orbit (no clamped-dt slowdown).
 * Guards: try/catch/finally rAF, webglcontextlost, visibilitychange, glbFailed, skipRequested.
 */
/**
 * Compute camera distance so a centered logo bounding box fits comfortably inside
 * the viewport on both narrow portrait mobile and wide desktop aspect ratios.
 */
export function computeSplashCameraDistance(
  baseDistance,
  aspect,
  fitHalfWidth = 3.15,
  fitHalfHeight = 1.85,
  fovDeg = 36,
  margin = 1.14
) {
  const safeBase = Number.isFinite(baseDistance) && baseDistance > 0 ? baseDistance : 6.2;
  const safeAspect = Number.isFinite(aspect) && aspect > 0.1 ? aspect : 16 / 9;
  const safeFov = Number.isFinite(fovDeg) && fovDeg > 1 ? fovDeg : 36;
  const tanHalfV = Math.tan((safeFov * Math.PI) / 360);
  const tanHalfH = tanHalfV * safeAspect;
  const distForW = (fitHalfWidth * margin) / tanHalfH;
  const distForH = (fitHalfHeight * margin) / tanHalfV;
  return Math.max(safeBase, distForW, distForH);
}

export function mountSplash3D({
  host,
  THREE,
  reducedMotion = false,
  maxDpr = 1.25
} = {}) {
  if (!host || !THREE || reducedMotion) return null;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance"
    });
  } catch {
    return null;
  }

  const measureSize = () => {
    const vw = globalThis.innerWidth || 1280;
    const vh = globalThis.innerHeight || 720;
    const cssW = Math.min(1280, Math.round(vw * 0.95));
    const cssH = Math.min(720, Math.round(vh * 0.76));
    const rawW = host.clientWidth || cssW;
    const rawH = host.clientHeight || cssH;
    const scale = Math.min(1, 1160 / Math.max(1, rawW), 680 / Math.max(1, rawH));
    const w = Math.max(160, Math.round(rawW * scale));
    const h = Math.max(160, Math.round(rawH * scale));
    return { w, h };
  };
  let { w: width, h: height } = measureSize();
  const computeDpr = (w) => Math.min(w >= 860 ? 1.0 : Math.max(1, Math.min(1.25, Number(maxDpr) || 1.25)), globalThis.devicePixelRatio || 1);
  renderer.setPixelRatio(computeDpr(width));
  renderer.setSize(width, height, false);
  renderer.setClearColor(0x000000, 0);
  if ("outputColorSpace" in renderer && THREE.SRGBColorSpace) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  if ("toneMapping" in renderer && THREE.ACESFilmicToneMapping) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.19;
  }
  renderer.domElement.className = "splash-3d-canvas";
  renderer.domElement.setAttribute("aria-hidden", "true");
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.display = "block";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 80);

  // Tiny procedural PMREM night-gold reflection studio (0 KB download)
  let pmremGen = null;
  let envRT = null;
  try {
    if (typeof THREE.PMREMGenerator === "function") {
      pmremGen = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      const addPanel = (col, x, y, z, rx, ry, w, h) => {
        const g = new THREE.PlaneGeometry(w, h);
        const m = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(g, m);
        mesh.position.set(x, y, z);
        mesh.rotation.set(rx, ry, 0);
        envScene.add(mesh);
        return [g, m];
      };
      const envRes = [
        ...addPanel(0xffe09a, 0, 6, 4, Math.PI * 0.35, 0, 10, 6),
        ...addPanel(0xffaa44, 6, 2, 2, 0, -Math.PI * 0.4, 7, 6),
        ...addPanel(0x6b92d8, -6, 3, 2, 0, Math.PI * 0.4, 8, 6),
        ...addPanel(0xffe6b8, 0, 2, -6, 0, 0, 9, 5),
        ...addPanel(0x281c14, 0, -5, 0, -Math.PI * 0.5, 0, 14, 14)
      ];
      envRT = pmremGen.fromScene(envScene, 0.04);
      scene.environment = envRT.texture;
      for (const r of envRes) { try { r.dispose?.(); } catch {} }
    }
  } catch {}

  scene.add(new THREE.HemisphereLight(0xbcd0f0, 0x3b2214, 0.72));
  const key = new THREE.DirectionalLight(0xffe6bd, 1.94);
  key.position.set(3.4, 5.2, 5.6);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x6f95d8, 0.65);
  fill.position.set(-4.5, 2.2, 3.0);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffbc5c, 1.30);
  rim.position.set(0.0, 2.6, -4.8);
  scene.add(rim);

  const extraGeos = [];
  const extraMats = [];

  // Stage-1 hero: 3-piece beveled brushed-gold M matching twin towers + V silhouette
  const crestGroup = new THREE.Group();
  crestGroup.name = "stage1_golden_m";
  crestGroup.position.set(0, 0.30, 0);

  const makeGoldMat = () => {
    const m = new THREE.MeshStandardMaterial({
      color: 0xf4be4b,
      metalness: 0.90,
      roughness: 0.20,
      emissive: 0x704208,
      emissiveIntensity: 0.40,
      transparent: true,
      opacity: 1.0
    });
    extraMats.push(m);
    return m;
  };
  const legMatL = makeGoldMat();
  const legMatR = makeGoldMat();
  const centerVMat = makeGoldMat();

  const makeExtrudedShape = (shape, depth = 0.26, bevel = 0.04) => {
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel * 0.72,
      bevelSegments: 2
    });
    g.center();
    extraGeos.push(g);
    return g;
  };

  const pillarShape = new THREE.Shape();
  pillarShape.moveTo(-0.48, -1.16);
  pillarShape.lineTo(0.48, -1.16);
  pillarShape.lineTo(0.48, 1.16);
  pillarShape.lineTo(-0.48, 1.16);
  pillarShape.closePath();
  const pillarGeo = makeExtrudedShape(pillarShape, 0.26, 0.042);

  const leftLeg = new THREE.Mesh(pillarGeo, legMatL);
  leftLeg.position.set(-1.38, 0, 0);
  const rightLeg = new THREE.Mesh(pillarGeo, legMatR);
  rightLeg.position.set(1.38, 0, 0);

  const vShape = new THREE.Shape();
  vShape.moveTo(-1.02, 1.08);
  vShape.lineTo(-0.76, 1.08);
  vShape.lineTo(0.0, -0.52);
  vShape.lineTo(0.76, 1.08);
  vShape.lineTo(1.02, 1.08);
  vShape.lineTo(0.0, -1.10);
  vShape.closePath();
  const vGeo = makeExtrudedShape(vShape, 0.28, 0.042);
  const centerV = new THREE.Mesh(vGeo, centerVMat);
  centerV.position.set(0, -0.02, 0.03);

  crestGroup.add(leftLeg, rightLeg, centerV);
  scene.add(crestGroup);

  const leftLegRest = new THREE.Vector3(-1.38, 0, 0);
  const rightLegRest = new THREE.Vector3(1.38, 0, 0);
  const centerVRest = new THREE.Vector3(0, -0.02, 0.03);

  // Easy tuning knobs: flip to ORBIT_TURNS = 1 / SHOWCASE_ORBIT_MS = 4000 for one brisk turn
  const ORBIT_TURNS = 2;
  const SHOWCASE_ORBIT_MS = 6800;
  const EMERGE_MS = 900;

  let glbGroup = null;
  let glbReady = false;
  let glbFailed = false;
  let skipRequested = false;
  let contextLost = false;
  let fatalError = false;
  let vortexPivot = null;
  let ringTiltGroup = null;
  let ringPivot = null;
  let auraMesh = null;
  let auraBackMesh = null;
  const _camBackDir = new THREE.Vector3();
  let marqueeMeshes = [];
  let marqueeBasePositions = [];
  let stage2Started = false;
  let stage2StartedAt = 0;
  let stage2ElapsedMs = 0;
  let stage2OffsetY = 0;
  let stage2FitHalfW = 3.15;
  let stage2FitHalfH = 1.85;
  let liveSpinMs = 0;
  let hiddenAt = null;
  let readyRequested = false;
  const startTime = performance.now();
  let totalMs = 0;
  let disposed = false;
  let raf = 0;
  let lastNow = startTime;
  let settled = false;
  const stage1Deltas = [];
  const stage2Deltas = [];
  const glowMats = [];
  const sparkleMats = [];
  const ribbonMats = [];
  let resizeTimer = null;
  let resizeObserver = null;

  function easeInOut(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function makeLumGlowShader(tex, gain) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: tex },
        uOpacity: { value: 0.0 },
        uGain: { value: gain }
      },
      vertexShader: [
        "varying vec2 vUv;",
        "void main() {",
        "  vUv = uv;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform sampler2D uMap;",
        "uniform float uOpacity;",
        "uniform float uGain;",
        "varying vec2 vUv;",
        "void main() {",
        "  vec3 col = texture2D(uMap, vUv).rgb * uGain;",
        "  float lum = max(col.r, max(col.g, col.b));",
        "  float alpha = smoothstep(0.04, 0.36, lum) * uOpacity;",
        "  if (alpha < 0.005) discard;",
        "  gl_FragColor = vec4(col, alpha);",
        "}"
      ].join("\n"),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false
    });
    extraMats.push(mat);
    glowMats.push(mat);
    return mat;
  }


  function makeLightRibbonGeo(radius, bandH, segs = 128, tiltY = 0.0) {
    const pos = [];
    const uvs = [];
    const idx = [];
    const halfH = bandH * 0.5;
    for (let i = 0; i <= segs; i += 1) {
      const u = i / segs;
      const a = u * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const rIn = radius - halfH * (1 - tiltY);
      const rOut = radius + halfH * (1 - tiltY);
      const yOff = halfH * tiltY;
      pos.push(ca * rIn, -yOff, sa * rIn);
      pos.push(ca * rOut, yOff, sa * rOut);
      uvs.push(u, 0.0, u, 1.0);
      if (i < segs) {
        const b = i * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    extraGeos.push(g);
    return g;
  }

  function makeLightRibbonShader({ coreHex = 0xfff3cb, edgeHex = 0xf2a135, brightness = 1.25, speed = 0.0, phase = 0.0 } = {}) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: 0.0 },
        uTime: { value: 0.0 },
        uSpeed: { value: speed },
        uPhase: { value: phase },
        uBrightness: { value: brightness },
        uCoreColor: { value: new THREE.Color(coreHex) },
        uEdgeColor: { value: new THREE.Color(edgeHex) }
      },
      vertexShader: [
        "varying vec2 vUv;",
        "void main() {",
        "  vUv = uv;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform float uOpacity;",
        "uniform float uTime;",
        "uniform float uSpeed;",
        "uniform float uPhase;",
        "uniform float uBrightness;",
        "uniform vec3 uCoreColor;",
        "uniform vec3 uEdgeColor;",
        "varying vec2 vUv;",
        "void main() {",
        "  float v = abs(vUv.y - 0.5) * 2.0;",
        "  float core = exp(-v * v * 10.5);",
        "  float halo = exp(-v * v * 2.1);",
        "  float u1 = fract(vUv.x + uTime * uSpeed + uPhase);",
        "  float u2 = fract(vUv.x + uTime * uSpeed + uPhase + 0.50);",
        "  float d1 = min(u1, 1.0 - u1);",
        "  float d2 = min(u2, 1.0 - u2);",
        "  // Ring rotates +X -> -Z, so trailing comet dust lies at u1 in (0.0 .. 0.45)",
        "  float head1 = exp(-d1 * d1 * 90.0);",
        "  float tail1 = (1.0 - smoothstep(0.0, 0.46, u1)) * 0.92;",
        "  float head2 = exp(-d2 * d2 * 110.0) * 0.55;",
        "  float tail2 = (1.0 - smoothstep(0.0, 0.34, u2)) * 0.42;",
        "  float shimmer = 0.85 + 0.15 * sin(vUv.x * 50.265 - uTime * 2.6);",
        "  float streak = 0.24 + (tail1 + tail2) * 0.62 + (head1 + head2) * 0.82;",
        "  float intensity = (core * 0.86 + halo * 0.52) * streak * shimmer * uBrightness;",
        "  vec3 col = mix(uEdgeColor, uCoreColor, clamp(core * 0.78 + head1 * 0.65, 0.0, 1.0));",
        "  float alpha = clamp(intensity * uOpacity, 0.0, 1.0);",
        "  if (alpha < 0.004) discard;",
        "  gl_FragColor = vec4(col, alpha);",
        "}"
      ].join("\n"),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false
    });
    extraMats.push(mat);
    glowMats.push(mat);
    ribbonMats.push(mat);
    return mat;
  }

  function makeSparklePoints(specs, { colorA = 0xfff8dc, colorB = 0xf5b142 } = {}) {
    const n = specs.length;
    const pos = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const phases = new Float32Array(n);
    const speeds = new Float32Array(n);
    const kinds = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      const s = specs[i];
      pos[i * 3] = s[0];
      pos[i * 3 + 1] = s[1];
      pos[i * 3 + 2] = s[2];
      sizes[i] = s[3];
      phases[i] = s[4];
      speeds[i] = s[5];
      kinds[i] = s[6];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    g.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    g.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
    g.setAttribute("aKind", new THREE.BufferAttribute(kinds, 1));
    extraGeos.push(g);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: 0.0 },
        uTime: { value: 0.0 },
        uPixelRatio: { value: Math.min(1.5, renderer.getPixelRatio() || 1) },
        uColorA: { value: new THREE.Color(colorA) },
        uColorB: { value: new THREE.Color(colorB) }
      },
      vertexShader: [
        "attribute float aSize;",
        "attribute float aPhase;",
        "attribute float aSpeed;",
        "attribute float aKind;",
        "uniform float uTime;",
        "uniform float uPixelRatio;",
        "varying float vTwinkle;",
        "varying float vKind;",
        "void main() {",
        "  vKind = aKind;",
        "  float tw = 0.5 + 0.5 * sin(uTime * aSpeed + aPhase);",
        "  float slow = step(0.01, aSpeed);",
        "  vTwinkle = mix(1.0, mix(0.28, 1.0, tw * tw), slow);",
        "  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);",
        "  float szPulse = mix(1.0, mix(0.76, 1.34, tw), slow);",
        "  gl_PointSize = clamp(aSize * szPulse * uPixelRatio * (9.6 / max(1.0, -mvPos.z)), 2.0, 72.0);",
        "  gl_Position = projectionMatrix * mvPos;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform float uOpacity;",
        "uniform vec3 uColorA;",
        "uniform vec3 uColorB;",
        "varying float vTwinkle;",
        "varying float vKind;",
        "void main() {",
        "  vec2 p = gl_PointCoord * 2.0 - 1.0;",
        "  float d = length(p);",
        "  if (d > 1.0) discard;",
        "  float core = exp(-d * d * 17.0);",
        "  float glow = exp(-d * d * 4.2) * 0.52;",
        "  float ax = abs(p.x);",
        "  float ay = abs(p.y);",
        "  float rayH = exp(-ay * ay * 62.0) * exp(-ax * 2.5);",
        "  float rayV = exp(-ax * ax * 62.0) * exp(-ay * 2.5);",
        "  float star = max(rayH, rayV) * step(0.5, vKind) * 1.05;",
        "  float alpha = clamp((core + glow + star) * vTwinkle * uOpacity, 0.0, 1.0);",
        "  if (alpha < 0.008) discard;",
        "  vec3 col = mix(uColorB, uColorA, clamp(core * 1.15 + star * 0.55, 0.0, 1.0));",
        "  gl_FragColor = vec4(col, alpha);",
        "}"
      ].join("\n"),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    });
    extraMats.push(mat);
    glowMats.push(mat);
    sparkleMats.push(mat);
    return new THREE.Points(g, mat);
  }

  function makeWarmAuraShader(gain = 0.75, innerHex = 0xffdc8a, outerHex = 0xc96a1c, fallK = 3.2) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: 0.0 },
        uGain: { value: gain },
        uFalloff: { value: fallK },
        uColorInner: { value: new THREE.Color(innerHex) },
        uColorOuter: { value: new THREE.Color(outerHex) }
      },
      vertexShader: [
        "varying vec2 vUv;",
        "void main() {",
        "  vUv = uv;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform float uOpacity;",
        "uniform float uGain;",
        "uniform float uFalloff;",
        "uniform vec3 uColorInner;",
        "uniform vec3 uColorOuter;",
        "varying vec2 vUv;",
        "void main() {",
        "  vec2 p = vUv * 2.0 - 1.0;",
        "  float r = length(p);",
        "  float fall = exp(-r * r * uFalloff) * (1.0 - smoothstep(0.64, 0.99, r));",
        "  float alpha = clamp(fall * uGain * uOpacity, 0.0, 1.0);",
        "  if (alpha < 0.004) discard;",
        "  vec3 col = mix(uColorOuter, uColorInner, clamp(exp(-r * r * 7.5), 0.0, 1.0));",
        "  gl_FragColor = vec4(col, alpha);",
        "}"
      ].join("\n"),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false
    });
    extraMats.push(mat);
    glowMats.push(mat);
    return mat;
  }

  function seededRand(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function enterStage2(now = performance.now()) {
    if (stage2Started || disposed || !glbGroup || !glbReady || skipRequested || glbFailed) return;
    stage2Started = true;
    stage2StartedAt = now;
    stage2ElapsedMs = 0;
    liveSpinMs = 0;
    glbGroup.position.set(0, 0, 0);
    glbGroup.scale.setScalar(1);
    glbGroup.visible = true;
  }

  function updateMotion() {
    if (!stage2Started) {
      crestGroup.rotation.y = Math.sin(totalMs * 0.0011) * 0.10;
      crestGroup.rotation.x = Math.sin(totalMs * 0.00075) * 0.025;
      const pulse = 0.36 + 0.14 * (Math.sin(totalMs * 0.0022) * 0.5 + 0.5);
      legMatL.emissiveIntensity = pulse;
      legMatR.emissiveIntensity = pulse;
      centerVMat.emissiveIntensity = pulse + 0.04;
      const d1 = computeSplashCameraDistance(6.2, camera.aspect, 2.25, 1.55, camera.fov, 1.16);
      camera.position.set(0, 0.10, d1);
      camera.lookAt(0, 0.08, 0);
      return;
    }

    const tE = Math.max(0, Math.min(1, stage2ElapsedMs / EMERGE_MS));
    const eE = easeOutCubic(tE);
    const tFadeLegs = Math.max(0, Math.min(1, (stage2ElapsedMs - 140) / 620));
    const eLegs = easeInOut(tFadeLegs);
    const tFadeV = Math.max(0, Math.min(1, (stage2ElapsedMs - 260) / 560));
    const eV = easeInOut(tFadeV);

    crestGroup.visible = tFadeV < 1;
    crestGroup.rotation.y *= 1 - Math.min(1, tE * 2.2);
    crestGroup.rotation.x *= 1 - Math.min(1, tE * 2.2);

    const flare = Math.sin(Math.min(1, tE * 1.4) * Math.PI) * 0.85;
    leftLeg.position.set(leftLegRest.x - eLegs * 0.44, leftLegRest.y, leftLegRest.z - eLegs * 0.65);
    rightLeg.position.set(rightLegRest.x + eLegs * 0.44, rightLegRest.y, rightLegRest.z - eLegs * 0.65);
    leftLeg.scale.set(1 - eLegs * 0.18, 1 + eLegs * 0.04, 1);
    rightLeg.scale.set(1 - eLegs * 0.18, 1 + eLegs * 0.04, 1);
    legMatL.opacity = 1 - eLegs;
    legMatR.opacity = 1 - eLegs;
    legMatL.emissiveIntensity = 0.42 + flare;
    legMatR.emissiveIntensity = 0.42 + flare;

    centerV.position.set(centerVRest.x, centerVRest.y, centerVRest.z + eV * 0.06);
    centerVMat.opacity = 1 - eV;
    centerVMat.emissiveIntensity = 0.46 + flare * 0.9;

    if (glbGroup) {
      glbGroup.visible = true;
      const gs = 0.72 + 0.28 * eE;
      glbGroup.scale.setScalar(gs);
      glbGroup.position.set(0, stage2OffsetY * (1 - eE), -(1 - eE) * 0.95);
    }

    const tBloom = Math.max(0, Math.min(1, (stage2ElapsedMs - 110) / 760));
    const eBloom = easeOutCubic(tBloom);
    for (let i = 0; i < glowMats.length; i += 1) {
      glowMats[i].uniforms.uOpacity.value = eBloom;
    }
    const liveSec = liveSpinMs * 0.001;
    for (let i = 0; i < ribbonMats.length; i += 1) {
      ribbonMats[i].uniforms.uTime.value = liveSec;
    }
    for (let i = 0; i < sparkleMats.length; i += 1) {
      sparkleMats[i].uniforms.uTime.value = liveSec;
    }
    if (vortexPivot) {
      vortexPivot.scale.setScalar(0.42 + 1.08 * eBloom);
      vortexPivot.rotation.z = liveSpinMs * 0.00062;
    }
    if (ringTiltGroup) {
      ringTiltGroup.scale.setScalar(0.42 + 0.58 * eBloom);
    }
    if (ringPivot) {
      ringPivot.rotation.y = liveSpinMs * 0.00145;
    }

    const tMarq = Math.max(0, Math.min(1, (stage2ElapsedMs - 220) / 680));
    const eMarq = easeOutCubic(tMarq);
    for (let i = 0; i < marqueeMeshes.length; i += 1) {
      const m = marqueeMeshes[i];
      const base = marqueeBasePositions[i];
      m.visible = tMarq > 0.02;
      m.position.set(base.x, base.y + (1 - eMarq) * 0.55, base.z - (1 - eMarq) * 0.55);
    }

    const o = Math.max(0, Math.min(1, (stage2ElapsedMs - 240) / Math.max(1, SHOWCASE_ORBIT_MS - 240)));
    const e = easeInOut(o);
    const a = Math.PI * 0.5 + e * Math.PI * 2 * ORBIT_TURNS;
    const lift = ORBIT_TURNS >= 2 ? (Math.sin(e * Math.PI * ORBIT_TURNS) * 0.5 + 0.5) * Math.sin(e * Math.PI) : Math.sin(e * Math.PI);
    const baseR = 6.2 + (6.9 - 6.2) * eE;
    const framedBase = computeSplashCameraDistance(baseR, camera.aspect, stage2FitHalfW, stage2FitHalfH, camera.fov, 1.14);
    const radiusScale = framedBase / baseR;
    const cy = 0.12 + lift * 2.85 * radiusScale;
    const r = framedBase + lift * 1.95 * radiusScale;
    camera.position.set(Math.cos(a) * r, cy, Math.sin(a) * r);
    camera.lookAt(0, 0.04, 0);
    if (glbGroup && (auraMesh || auraBackMesh)) {
      _camBackDir.subVectors(glbGroup.position, camera.position).normalize();
      if (auraMesh) {
        auraMesh.position.set(0, 0.24, 0).addScaledVector(_camBackDir, 0.45);
        auraMesh.quaternion.copy(camera.quaternion);
      }
      if (auraBackMesh) {
        auraBackMesh.position.set(0, 0.06, 0).addScaledVector(_camBackDir, 1.35);
        auraBackMesh.quaternion.copy(camera.quaternion);
      }
    }
  }

  const onContextLost = (ev) => {
    try { ev?.preventDefault?.(); } catch {}
    contextLost = true;
    settled = true;
  };
  renderer.domElement.addEventListener("webglcontextlost", onContextLost, false);

  const onVisibilityChange = () => {
    if (typeof document === "undefined") return;
    if (document.hidden) {
      if (hiddenAt === null) hiddenAt = performance.now();
    } else if (hiddenAt !== null) {
      const pausedMs = Math.max(0, performance.now() - hiddenAt);
      hiddenAt = null;
      if (stage2Started) stage2StartedAt += pausedMs;
      lastNow = performance.now();
    }
  };
  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }

  try {
    updateMotion();
    renderer.render(scene, camera);
  } catch {
    fatalError = true;
    settled = true;
  }

  const glbUrl = typeof document !== "undefined" && document.baseURI
    ? new URL("./assets/models/splash_logo.glb", document.baseURI).href
    : "./assets/models/splash_logo.glb";

  import("../../../vendor/three/examples/jsm/loaders/GLTFLoader.js")
    .then(({ GLTFLoader }) => {
      if (disposed || skipRequested || contextLost || fatalError) return;
      const loader = new GLTFLoader();
      loader.load(
        glbUrl,
        (gltf) => {
          if (disposed || skipRequested || contextLost || fatalError) {
            disposeTree(gltf?.scene);
            return;
          }
          const rawRoot = gltf.scene;
          const rawBox = new THREE.Box3().setFromObject(rawRoot);
          const center = new THREE.Vector3();
          rawBox.getCenter(center);

          // Center X strictly by twin brownstones (ignore right-side streetlamp so M never jumps)
          const tmpL = new THREE.Box3();
          const tmpR = new THREE.Box3();
          rawRoot.traverse((n) => {
            if (n.isMesh && n.name === "tower_left_body") tmpL.setFromObject(n);
            if (n.isMesh && n.name === "tower_right_body") tmpR.setFromObject(n);
          });
          if (!tmpL.isEmpty() && !tmpR.isEmpty()) {
            const lc0 = new THREE.Vector3();
            const rc0 = new THREE.Vector3();
            tmpL.getCenter(lc0);
            tmpR.getCenter(rc0);
            center.x = (lc0.x + rc0.x) * 0.5;
          }

          glbGroup = new THREE.Group();
          glbGroup.name = "stage2_luxury_glb";
          glbGroup.visible = false;
          scene.add(glbGroup);

          const ringMeshes = [];
          const vortexMeshes = [];
          const leftBox = new THREE.Box3();
          const rightBox = new THREE.Box3();
          const vBox = new THREE.Box3();
          marqueeMeshes = [];
          marqueeBasePositions = [];

          rawRoot.traverse((node) => {
            if (!node.isMesh) return;
            const nm = node.name || "";
            if (/^ring_/.test(nm)) ringMeshes.push(node);
            else if (/^vortex_/.test(nm)) vortexMeshes.push(node);
            else if (/^marquee_/.test(nm)) marqueeMeshes.push(node);

            if (node.material) {
              const first = Array.isArray(node.material) ? node.material[0] : node.material;
              const mName = first?.name || "";
              if (/vortex_spiral/.test(mName)) {
                const tex = first.map || first.emissiveMap || null;
                if (tex) node.material = makeLumGlowShader(tex, /depth/.test(nm) ? 0.46 : 0.88);
              } else if (/lamp_pool|lamp_halo/.test(mName)) {
                const tex = first.map || first.emissiveMap || null;
                if (tex) node.material = makeLumGlowShader(tex, /halo/.test(mName) ? 0.72 : 0.52);
              }
            }
          });

          rawRoot.position.set(-center.x, -center.y, -center.z);
          glbGroup.add(rawRoot);
          glbGroup.updateMatrixWorld(true);

          rawRoot.traverse((node) => {
            if (!node.isMesh) return;
            if (node.name === "tower_left_body") leftBox.setFromObject(node);
            if (node.name === "tower_right_body") rightBox.setFromObject(node);
            if (node.name === "v_portal_gold") vBox.setFromObject(node);
          });
          if (!leftBox.isEmpty() && !rightBox.isEmpty()) {
            const lc = new THREE.Vector3();
            const rc = new THREE.Vector3();
            leftBox.getCenter(lc);
            rightBox.getCenter(rc);
            const avgY = (lc.y + rc.y) * 0.5;
            // Keep the visible Stage-1 golden M completely motionless; align the hidden GLB instead!
            stage2OffsetY = crestGroup.position.y - avgY;
          }

          for (const m of marqueeMeshes) {
            marqueeBasePositions.push(m.position.clone());
          }

          if (vortexMeshes.length > 0) {
            const vb = new THREE.Box3();
            for (const vm of vortexMeshes) vb.expandByObject(vm);
            const vc = new THREE.Vector3();
            vb.getCenter(vc);
            vortexPivot = new THREE.Group();
            vortexPivot.position.copy(vc);
            glbGroup.add(vortexPivot);
            for (const vm of vortexMeshes) {
              const wp = new THREE.Vector3();
              vm.getWorldPosition(wp);
              vm.parent?.remove(vm);
              vm.position.copy(wp).sub(vc);
              vortexPivot.add(vm);
            }
          }

          if (ringMeshes.length > 0) {
            const rb = new THREE.Box3();
            for (const rm of ringMeshes) rb.expandByObject(rm);
            const rc = new THREE.Vector3();
            const rsz = new THREE.Vector3();
            rb.getCenter(rc);
            rb.getSize(rsz);
            const ringR = Math.max(2.35, Math.min(2.95, Math.max(rsz.x, rsz.z) * 0.465));
            const glbBounds = new THREE.Box3().setFromObject(glbGroup);
            stage2FitHalfW = Math.max(
              3.15,
              Math.abs(glbBounds.min.x),
              Math.abs(glbBounds.max.x),
              ringR + 0.42
            );
            stage2FitHalfH = Math.max(
              1.85,
              Math.abs(glbBounds.min.y),
              Math.abs(glbBounds.max.y)
            );

            ringTiltGroup = new THREE.Group();
            ringTiltGroup.position.copy(rc);
            ringTiltGroup.rotation.set(0.24, 0, 0.26);
            glbGroup.add(ringTiltGroup);
            ringPivot = new THREE.Group();
            ringTiltGroup.add(ringPivot);

            // Hide clunky solid metal hula-hoops & matte white bead; replace with luminous ribbons + stars!
            for (const rm of ringMeshes) {
              rm.visible = false;
            }

            // Wide dreamy amber veil behind the bright comet ribbon
            const ribVeil = new THREE.Mesh(
              makeLightRibbonGeo(ringR + 0.02, 0.66, 128, 0.14),
              makeLightRibbonShader({ coreHex: 0xffd98a, edgeHex: 0xc26518, brightness: 0.18, speed: 0.0, phase: 0.0 })
            );
            // Primary luminous golden comet ribbon
            const ribFlat = new THREE.Mesh(
              makeLightRibbonGeo(ringR, 0.38, 128, 0.0),
              makeLightRibbonShader({ coreHex: 0xfff8df, edgeHex: 0xf4a030, brightness: 0.64, speed: 0.0, phase: 0.0 })
            );
            // Vertical-tilted cross ribbon so glow stays plush from straight-on & side angles
            const ribEdge = new THREE.Mesh(
              makeLightRibbonGeo(ringR + 0.04, 0.24, 128, 0.88),
              makeLightRibbonShader({ coreHex: 0xffefc0, edgeHex: 0xe38422, brightness: 0.46, speed: 0.0, phase: 0.02 })
            );
            // Delicate outer halo ribbon gliding counter-phased
            const ribOuter = new THREE.Mesh(
              makeLightRibbonGeo(ringR + 0.22, 0.20, 128, 0.24),
              makeLightRibbonShader({ coreHex: 0xfff1c9, edgeHex: 0xeb982e, brightness: 0.34, speed: 0.032, phase: 0.52 })
            );
            ringPivot.add(ribVeil, ribFlat, ribEdge, ribOuter);

            // Blazing comet-head 4-point star + rich orbiting stardust trail glued to ringPivot
            const rng = seededRand(198407);
            const orbitSpecs = [
              // Main radiant comet head star + soft core flare
              [ringR, 0.0, 0.0, 42.0, 0.0, 0.0, 1.0],
              [ringR, 0.0, 0.0, 24.0, 0.4, 3.0, 1.0],
              // Opposite secondary sparkle on the outer arc
              [-(ringR + 0.22), 0.03, 0.0, 22.0, 1.7, 2.6, 1.0]
            ];
            for (let i = 0; i < 96; i += 1) {
              const frac = rng();
              const ang = frac * Math.PI * 2;
              const rad = ringR + (rng() - 0.40) * 0.58;
              const yJit = (rng() - 0.5) * 0.42;
              const isStar = rng() > 0.68 ? 1.0 : 0.0;
              const sz = isStar > 0.5 ? (8.5 + rng() * 10.5) : (3.5 + rng() * 5.5);
              orbitSpecs.push([Math.cos(ang) * rad, yJit, Math.sin(ang) * rad, sz, rng() * 6.28, 1.2 + rng() * 3.2, isStar]);
            }
            ringPivot.add(makeSparklePoints(orbitSpecs));
          }

          // Soft warm backlit aura radiating behind the V between the brownstones + hero 4-point sparkles
          const auraAnchor = new THREE.Vector3(0, 0.25, -0.38);
          if (vortexPivot) {
            auraAnchor.copy(vortexPivot.position);
            auraAnchor.z -= 0.22;
          }
          // Inner warm golden glow radiating behind the V & vortex (billboarded in updateMotion)
          const auraGeo = new THREE.PlaneGeometry(7.2, 5.6);
          extraGeos.push(auraGeo);
          auraMesh = new THREE.Mesh(auraGeo, makeWarmAuraShader(0.34, 0xffdf8f, 0xc76b1b, 3.0));
          auraMesh.renderOrder = -1;
          auraMesh.position.copy(auraAnchor);
          glbGroup.add(auraMesh);

          // Wide atmospheric dusk-indigo-to-bronze backdrop nebula (keeps logo glowing from all 360 angles)
          const auraBackGeo = new THREE.PlaneGeometry(11.6, 7.6);
          extraGeos.push(auraBackGeo);
          auraBackMesh = new THREE.Mesh(auraBackGeo, makeWarmAuraShader(0.24, 0x996238, 0x26355c, 2.3));
          auraBackMesh.renderOrder = -2;
          auraBackMesh.position.set(0, 0.06, -1.2);
          glbGroup.add(auraBackMesh);

          // Soft warm ambient glow beneath the MUL-YON marquee
          const floorGeo = new THREE.PlaneGeometry(6.8, 2.8);
          extraGeos.push(floorGeo);
          const floorGlow = new THREE.Mesh(floorGeo, makeWarmAuraShader(0.20, 0xffca6b, 0x7d4518, 2.8));
          floorGlow.rotation.x = -Math.PI * 0.5;
          floorGlow.position.set(0, -1.86, 0.0);
          floorGlow.renderOrder = -2;
          glbGroup.add(floorGlow);

          // Warm amber lantern glow right around the right-side streetlamp globe
          const lampBox = new THREE.Box3();
          rawRoot.traverse((n) => {
            if (!n.isMesh) return;
            const nm = n.name || "";
            if (nm === "lamp_halo" || (nm.startsWith("lamp_") && nm !== "lamp_pool")) {
              lampBox.expandByObject(n);
            }
          });
          if (!lampBox.isEmpty()) {
            const lc = new THREE.Vector3();
            lampBox.getCenter(lc);
            const lampStar = [[lc.x, lampBox.max.y - 0.14, lc.z, 26.0, 0.9, 1.8, 1.0], [lc.x, lampBox.max.y - 0.14, lc.z, 16.0, 2.1, 0.0, 0.0]];
            glbGroup.add(makeSparklePoints(lampStar, { colorA: 0xffefc2, colorB: 0xf49d2a }));
          }

          const heroSpecs = [
            // Signature radiant 4-point star perched right above the golden V (matches reference!)
            [0.06, 1.86, 0.42, 40.0, 0.2, 1.9, 1.0],
            [0.06, 1.86, 0.42, 18.0, 0.2, 0.0, 0.0],
            // Outer framing sparkles around both brownstones
            [-2.42, 0.96, 0.42, 32.0, 1.1, 2.4, 1.0],
            [2.28, 1.24, 0.38, 30.0, 2.3, 2.2, 1.0],
            [-2.18, -0.22, 0.50, 24.0, 0.8, 2.8, 1.0],
            [2.24, -0.02, 0.48, 26.0, 3.1, 2.5, 1.0],
            [-1.98, 1.78, 0.32, 18.0, 4.4, 2.1, 1.0],
            [2.05, 1.84, 0.30, 19.0, 1.5, 2.3, 1.0],
            // Inner-V swirling golden stardust hugging the vortex
            [-0.45, 0.88, 0.56, 20.0, 1.9, 3.0, 1.0],
            [0.44, 0.64, 0.58, 19.0, 4.0, 2.7, 1.0],
            [0.02, 0.16, 0.62, 22.0, 2.7, 3.2, 1.0],
            [-0.36, 1.48, 0.46, 18.0, 5.1, 2.4, 1.0],
            [0.46, 1.38, 0.44, 17.0, 0.5, 2.6, 1.0],
            [-0.18, 1.12, 0.60, 12.0, 3.3, 3.4, 0.0],
            [0.24, 0.98, 0.62, 11.0, 0.9, 3.1, 0.0],
            [-0.28, 0.42, 0.60, 10.0, 2.1, 2.9, 0.0],
            [0.32, 0.36, 0.62, 11.0, 4.8, 3.5, 0.0],
            [0.0, 0.72, 0.64, 13.0, 1.2, 2.8, 0.0],
            [-0.58, 1.22, 0.52, 10.0, 5.6, 2.2, 0.0],
            [0.62, 1.06, 0.52, 10.0, 2.9, 2.5, 0.0]
          ];
          glbGroup.add(makeSparklePoints(heroSpecs));

          // Pre-compile shaders without flashing GLB during Stage 1
          const finishCompile = () => {
            if (disposed || !glbGroup) return;
            glbGroup.visible = false;
            glbGroup.scale.setScalar(1);
            glbGroup.position.set(0, 0, 0);
            glbReady = true;
            if (readyRequested && !skipRequested && !stage2Started) {
              enterStage2(performance.now());
            }
          };
          for (let i = 0; i < glowMats.length; i += 1) {
            glowMats[i].uniforms.uOpacity.value = 0.0;
          }
          glbGroup.scale.setScalar(0.0001);
          glbGroup.visible = true;
          if (typeof renderer.compileAsync === "function") {
            renderer.compileAsync(scene, camera).then(finishCompile).catch(finishCompile);
          } else {
            try { renderer.compile(scene, camera); } catch {}
            finishCompile();
          }
        },
        undefined,
        () => {
          glbFailed = true;
          settled = true;
        }
      );
    })
    .catch(() => {
      glbFailed = true;
      settled = true;
    });

  function statsFrom(arr) {
    if (arr.length === 0) return { count: 0, minMs: 0, medianMs: 0, maxMs: 0 };
    const sorted = arr.slice().sort((a, b) => a - b);
    return {
      count: sorted.length,
      minMs: Math.round(sorted[0] * 100) / 100,
      medianMs: Math.round(sorted[Math.floor(sorted.length / 2)] * 100) / 100,
      maxMs: Math.round(sorted[sorted.length - 1] * 100) / 100
    };
  }

  function frame(now) {
    if (disposed || contextLost || fatalError) return;
    try {
      const rawMs = now - lastNow;
      lastNow = now;
      if (rawMs > 0 && rawMs < 5000) {
        if (stage2Started && stage2Deltas.length < 300) stage2Deltas.push(rawMs);
        else if (stage1Deltas.length < 300) stage1Deltas.push(rawMs);
      }
      totalMs = now - startTime;

      if (readyRequested && !stage2Started && !skipRequested) {
        if (glbReady && glbGroup) enterStage2(now);
        else if (glbFailed) settled = true;
      }
      // Wall-clock progress: low FPS never stretches orbit past failsafe!
      if (stage2Started) {
        liveSpinMs = Math.max(0, now - stage2StartedAt);
        if (!settled) {
          stage2ElapsedMs = Math.min(SHOWCASE_ORBIT_MS, liveSpinMs);
          if (liveSpinMs >= SHOWCASE_ORBIT_MS) {
            settled = true;
          }
        }
      }
      updateMotion();
      renderer.render(scene, camera);
      if (typeof globalThis !== "undefined" && stage2Started) {
        globalThis.__MULYON_STAGE2_SPLASH_STATS__ = statsFrom(stage2Deltas);
      }
    } catch {
      fatalError = true;
      settled = true;
    } finally {
      if (!disposed && !contextLost && !fatalError) {
        raf = requestAnimationFrame(frame);
      }
    }
  }
  if (!fatalError) {
    raf = requestAnimationFrame(frame);
  }

  if (typeof ResizeObserver === "function") {
    resizeObserver = new ResizeObserver(() => {
      if (disposed) return;
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resizeTimer = null;
        if (disposed || contextLost) return;
        const next = measureSize();
        if (next.w === width && next.h === height) return;
        width = next.w;
        height = next.h;
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(computeDpr(width));
        renderer.setSize(width, height, false);
        try {
          updateMotion();
          renderer.render(scene, camera);
        } catch {}
      }, 100);
    });
    resizeObserver.observe(host);
  }

  function disposeTree(root) {
    if (!root) return;
    const seen = new Set();
    root.traverse?.((node) => {
      if (node.geometry && !seen.has(node.geometry)) {
        seen.add(node.geometry);
        try { node.geometry.dispose?.(); } catch {}
      }
      if (node.material) {
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const m of mats) {
          if (!m || seen.has(m)) continue;
          seen.add(m);
          for (const k of ["map", "emissiveMap", "normalMap", "roughnessMap", "metalnessMap", "alphaMap"]) {
            if (m[k] && !seen.has(m[k])) {
              seen.add(m[k]);
              try { m[k].dispose?.(); } catch {}
            }
          }
          try { m.dispose?.(); } catch {}
        }
      }
    });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (raf) cancelAnimationFrame(raf);
    if (resizeTimer) { clearTimeout(resizeTimer); resizeTimer = null; }
    try { resizeObserver?.disconnect?.(); } catch {}
    resizeObserver = null;
    if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    }
    try { renderer.domElement.removeEventListener("webglcontextlost", onContextLost); } catch {}
    for (const g of extraGeos) { try { g.dispose?.(); } catch {} }
    extraGeos.length = 0;
    for (const m of extraMats) { try { m.dispose?.(); } catch {} }
    extraMats.length = 0;
    auraMesh = null; auraBackMesh = null;
    if (glbGroup) { scene.remove(glbGroup); disposeTree(glbGroup); glbGroup = null; }
    if (crestGroup) { scene.remove(crestGroup); }
    scene.environment = null;
    try { envRT?.dispose?.(); } catch {}
    try { pmremGen?.dispose?.(); } catch {}
    try { renderer.renderLists?.dispose?.(); } catch {}
    try { renderer.dispose(); } catch {}
    try { renderer.forceContextLoss?.(); } catch {}
    const c = renderer.domElement;
    if (c && c.parentNode) c.parentNode.removeChild(c);
  }

  return {
    setProgress: () => {},
    notifyReady: () => {
      readyRequested = true;
      if (glbFailed || contextLost || fatalError || skipRequested) {
        settled = true;
        return;
      }
      if (glbReady && glbGroup && !stage2Started) {
        enterStage2(performance.now());
      }
    },
    skipToSettled: () => {
      skipRequested = true;
      readyRequested = true;
      settled = true;
      if (glbReady && glbGroup && !contextLost && !fatalError) {
        if (!stage2Started) {
          stage2Started = true;
          stage2StartedAt = performance.now() - SHOWCASE_ORBIT_MS;
          liveSpinMs = SHOWCASE_ORBIT_MS;
        }
        stage2ElapsedMs = SHOWCASE_ORBIT_MS;
        try {
          updateMotion();
          if (!disposed) renderer.render(scene, camera);
        } catch {}
      }
    },
    isSettled: () => settled,
    getOrbitDurationMs: () => SHOWCASE_ORBIT_MS,
    getElapsedMs: () => stage2ElapsedMs,
    getRemainingMs: () => {
      if (settled || glbFailed || contextLost || fatalError || skipRequested) return 0;
      if (!stage2Started) return SHOWCASE_ORBIT_MS;
      return Math.max(0, Math.round(SHOWCASE_ORBIT_MS - stage2ElapsedMs));
    },
    getFrameStats: () => statsFrom(stage2Deltas.length > 0 ? stage2Deltas : stage1Deltas),
    dispose,
    isActive: () => !disposed
  };
}

export default mountSplash3D;