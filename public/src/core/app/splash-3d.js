/**
 * splash-3d.js
 * Lightweight zero-GLB Three.js splash diorama for the Mul-Yon boot screen (M37c).
 *   - Deep night black sky, crisp pinpoint varied stars, ZERO rectangular sprite edges
 *   - ALL hero elements (M brownstone towers, glowing windows, golden V, vortex,
 *     wide orbital ring, streetlamp w/ soft grounded light pool) visible TOGETHER from frame 0
 *   - Smooth ~3.7s showcase orbit + instant skip support
 *   - Intel Graphics / Win10 friendly: maxDpr capped (1.25), zero dynamic PointLight,
 *     clamped dt, debounced ResizeObserver, clean dispose() + forceContextLoss()
 * No GLBs, no external URLs, no innerHTML. All geometry/textures are procedural.
 */
export function mountSplash3D({
  host,
  THREE,
  reducedMotion = false,
  maxDpr = 1.25
} = {}) {
  if (!host || !THREE) return null;
  if (reducedMotion) return null;

  const dprCap = Math.max(1, Math.min(1.25, Number(maxDpr) || 1.25));
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "low-power"
    });
  } catch {
    return null;
  }

  const measureSize = () => {
    const w = Math.max(280, Math.min(540, host.clientWidth || 420));
    const h = Math.round(w * 0.62);
    return { w, h };
  };
  let { w: width, h: height } = measureSize();
  const dpr = Math.min(dprCap, globalThis.devicePixelRatio || 1);
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.className = "splash-3d-canvas";
  renderer.domElement.setAttribute("aria-hidden", "true");
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "auto";
  renderer.domElement.style.display = "block";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 60);

  // Lightweight directional + ambient rig (zero dynamic PointLight overhead for Intel GPUs)
  const ambient = new THREE.AmbientLight(0x9cb4d8, 0.68);
  scene.add(ambient);
  const key = new THREE.DirectionalLight(0xffe6bf, 1.18);
  key.position.set(2.8, 4.6, 4.2);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x6b92c8, 0.42);
  fill.position.set(-3.8, 2.2, 2.4);
  scene.add(fill);
  const backRim = new THREE.DirectionalLight(0xffb45a, 0.48);
  backRim.position.set(0.0, 2.4, -4.0);
  scene.add(backRim);

  const root = new THREE.Group();
  scene.add(root);
  root.position.y = 0.18;

  const disposables = [];
  const track = (r) => { disposables.push(r); return r; };

  function makeCanvasTexture(draw, w = 256, h = 256) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    draw(ctx, w, h);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return track(tex);
  }

  // Strictly hits alpha = 0.0 at r <= 0.43 * w so ZERO gray rectangular quad borders ever appear.
  const dotSpriteTex = makeCanvasTexture((ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w * 0.5;
    const cy = h * 0.5;
    const rOuter = w * 0.43;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rOuter);
    g.addColorStop(0.0, "rgba(255,255,255,1.0)");
    g.addColorStop(0.28, "rgba(255,255,255,0.85)");
    g.addColorStop(0.62, "rgba(255,255,255,0.22)");
    g.addColorStop(1.0, "rgba(255,255,255,0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, 64, 64);

  const poolGlowTex = makeCanvasTexture((ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w * 0.5;
    const cy = h * 0.5;
    const rOuter = w * 0.44;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rOuter);
    g.addColorStop(0.0, "rgba(255,222,150,0.46)");
    g.addColorStop(0.38, "rgba(255,190,100,0.18)");
    g.addColorStop(0.75, "rgba(220,130,50,0.04)");
    g.addColorStop(1.0, "rgba(0,0,0,0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, 128, 128);

  const brickTex = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#8f4334";
    ctx.fillRect(0, 0, w, h);
    const rows = 18;
    const cols = 8;
    const bh = h / rows;
    const bw = w / cols;
    for (let r = 0; r < rows; r += 1) {
      const off = (r % 2) * bw * 0.5;
      for (let c = 0; c < cols + 1; c += 1) {
        const x = c * bw - off;
        const y = r * bh;
        const shade = 0.86 + ((r * 7 + c * 13) % 5) * 0.04;
        ctx.fillStyle = `rgb(${Math.floor(150 * shade)},${Math.floor(72 * shade)},${Math.floor(56 * shade)})`;
        ctx.fillRect(x + 1, y + 1, bw - 2, bh - 2);
        ctx.fillStyle = "rgba(45,20,16,0.35)";
        ctx.fillRect(x, y + bh - 1.5, bw, 1.5);
        ctx.fillRect(x + bw - 1.5, y, 1.5, bh);
      }
    }
  }, 256, 256);

  const brickSideTex = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#6f342a";
    ctx.fillRect(0, 0, w, h);
    const rows = 18, cols = 6;
    const bh = h / rows, bw = w / cols;
    for (let r = 0; r < rows; r += 1) {
      const off = (r % 2) * bw * 0.5;
      for (let c = 0; c < cols + 1; c += 1) {
        const x = c * bw - off, y = r * bh;
        const shade = 0.82 + ((r * 5 + c * 11) % 5) * 0.035;
        ctx.fillStyle = `rgb(${Math.floor(118 * shade)},${Math.floor(56 * shade)},${Math.floor(44 * shade)})`;
        ctx.fillRect(x + 1, y + 1, bw - 2, bh - 2);
        ctx.fillStyle = "rgba(30,14,12,0.35)";
        ctx.fillRect(x, y + bh - 1.5, bw, 1.5);
      }
    }
  }, 128, 256);

  const windowTex = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#2a1f16";
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255,244,200,0.98)");
    g.addColorStop(1, "rgba(235,168,68,0.95)");
    ctx.fillStyle = g;
    ctx.fillRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = "#5a3a24";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(w / 2, 10); ctx.lineTo(w / 2, h - 10);
    ctx.moveTo(10, h / 2); ctx.lineTo(w - 10, h / 2);
    ctx.stroke();
  }, 64, 96);

  const vortexTex = makeCanvasTexture((ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, w * 0.44);
    g.addColorStop(0.0, "rgba(255,252,235,1.0)");
    g.addColorStop(0.20, "rgba(255,222,135,0.95)");
    g.addColorStop(0.50, "rgba(242,155,55,0.62)");
    g.addColorStop(0.80, "rgba(200,82,32,0.16)");
    g.addColorStop(1.0, "rgba(0,0,0,0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.42, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    for (let i = 0; i < 120; i += 1) {
      const a = i * 0.42;
      const r = 6 + i * 0.40;
      const x = Math.cos(a) * r * 0.56;
      const y = Math.sin(a) * r * 0.36;
      const alpha = Math.max(0, 0.72 - i * 0.0055);
      ctx.fillStyle = `rgba(255,${210 - (i % 40)},${120 + (i % 30)},${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, Math.max(1, 9.5 - i * 0.04), Math.max(1, 4.2 - i * 0.016), a * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }, 256, 256);

  const marqueeTex = makeCanvasTexture((ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#101826";
    roundRect(ctx, 8, 18, w - 16, h - 36, 14);
    ctx.fill();
    ctx.strokeStyle = "#d2a45a";
    ctx.lineWidth = 4;
    ctx.stroke();
    for (let x = 26; x < w - 20; x += 34) {
      ctx.fillStyle = "#ffe8a8";
      ctx.beginPath(); ctx.arc(x, 30, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x, h - 30, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.font = "bold 72px Arial Black, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#c24f3d";
    ctx.fillText("MUL-YON", w / 2 + 2, h / 2 + 2);
    ctx.fillStyle = "#f3e2c7";
    ctx.fillText("MUL-YON", w / 2, h / 2);
  }, 512, 128);

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  const matBrick = track(new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.86, metalness: 0.03 }));
  const matBrickSide = track(new THREE.MeshStandardMaterial({ map: brickSideTex, roughness: 0.88, metalness: 0.03 }));
  const matStone = track(new THREE.MeshStandardMaterial({ color: 0x8b6a5c, roughness: 0.72, metalness: 0.04 }));
  const matCornice = track(new THREE.MeshStandardMaterial({ color: 0x9b4a3a, roughness: 0.62, metalness: 0.05 }));
  const matWindow = track(new THREE.MeshStandardMaterial({ map: windowTex, emissive: 0xffcf70, emissiveIntensity: 0.72, roughness: 0.35, metalness: 0.02 }));
  const matDoor = track(new THREE.MeshStandardMaterial({ color: 0x4a2f26, roughness: 0.7, metalness: 0.05 }));
  const matGold = track(new THREE.MeshStandardMaterial({ color: 0xe8b45a, emissive: 0xc9822f, emissiveIntensity: 0.42, roughness: 0.26, metalness: 0.76 }));
  const matVortex = track(new THREE.MeshBasicMaterial({ map: vortexTex, transparent: true, opacity: 0.96, depthWrite: false, blending: THREE.AdditiveBlending }));
  const matRing = track(new THREE.MeshStandardMaterial({ color: 0xf2c166, emissive: 0xf0a84a, emissiveIntensity: 0.68, roughness: 0.22, metalness: 0.82 }));
  const matMarquee = track(new THREE.MeshBasicMaterial({ map: marqueeTex, transparent: true, depthWrite: false }));
  const matLamp = track(new THREE.MeshStandardMaterial({ color: 0x2f2f34, roughness: 0.5, metalness: 0.6 }));
  const matLampGlow = track(new THREE.MeshBasicMaterial({ color: 0xffe8a8 }));

  // --- All hero elements built & shown TOGETHER from frame 0 ---
  const buildGroup = new THREE.Group();
  root.add(buildGroup);

  function makeBuilding(xSign) {
    const g = new THREE.Group();
    g.position.x = xSign * 1.28;
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(1.02, 1.8, 0.86)), [matBrickSide, matBrickSide, matStone, matStone, matBrick, matBrickSide]);
    body.position.set(0, -0.15, 0);
    g.add(body);
    const side = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 1.65, 0.52)), [matBrickSide, matBrickSide, matStone, matStone, matBrickSide, matBrickSide]);
    side.position.set(xSign * -0.34, -0.2, -0.24);
    g.add(side);
    const corn = new THREE.Mesh(track(new THREE.BoxGeometry(1.14, 0.12, 0.96)), matCornice);
    corn.position.set(0, 0.78, 0);
    g.add(corn);
    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(1.24, 0.06, 1.04)), matStone);
    cap.position.set(0, 0.86, 0);
    g.add(cap);
    const winGeo = track(new THREE.PlaneGeometry(0.2, 0.28));
    for (const [wx, wy] of [[-0.2, 0.35], [0.2, 0.35], [-0.2, -0.15], [0.2, -0.15]]) {
      const w = new THREE.Mesh(winGeo, matWindow);
      w.position.set(wx, wy, 0.435);
      g.add(w);
    }
    const stoop = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.28, 0.28)), matStone);
    stoop.position.set(xSign * 0.18, -0.92, 0.48);
    g.add(stoop);
    const step1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.08, 0.36)), matStone);
    step1.position.set(xSign * 0.18, -1.08, 0.54);
    g.add(step1);
    const step2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.48, 0.08, 0.44)), matStone);
    step2.position.set(xSign * 0.18, -1.16, 0.58);
    g.add(step2);
    const door = new THREE.Mesh(track(new THREE.PlaneGeometry(0.18, 0.3)), matDoor);
    door.position.set(xSign * 0.18, -0.7, 0.436);
    g.add(door);
    const aw = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.05, 0.3)), matCornice);
    aw.position.set(xSign * 0.18, -0.48, 0.52);
    aw.rotation.x = 0.18;
    g.add(aw);
    return g;
  }

  buildGroup.add(makeBuilding(-1), makeBuilding(1));

  // Streetlamp on right stoop + grounded soft radial light pool fading into black
  const lampGroup = new THREE.Group();
  lampGroup.position.set(2.08, -1.2, 0.54);
  const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.034, 1.12, 8)), matLamp);
  pole.position.y = 0.56;
  lampGroup.add(pole);
  const lampHead = new THREE.Mesh(track(new THREE.SphereGeometry(0.08, 10, 10)), matLampGlow);
  lampHead.position.y = 1.14;
  lampGroup.add(lampHead);
  const lampHalo = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.62, 0.62)),
    track(new THREE.MeshBasicMaterial({ map: poolGlowTex, transparent: true, opacity: 0.72, depthWrite: false, blending: THREE.AdditiveBlending }))
  );
  lampHalo.position.y = 1.14;
  lampGroup.add(lampHalo);
  const lampPool = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.65, 1.65)),
    track(new THREE.MeshBasicMaterial({ map: poolGlowTex, transparent: true, opacity: 0.62, depthWrite: false, blending: THREE.AdditiveBlending }))
  );
  lampPool.rotation.x = -Math.PI * 0.5;
  lampPool.position.set(0, 0.01, 0);
  lampGroup.add(lampPool);
  buildGroup.add(lampGroup);

  // Golden V portal frame cradling the vortex (upright V: arms flare outward going UP!)
  const vGroup = new THREE.Group();
  const vArmGeo = track(new THREE.BoxGeometry(0.18, 1.48, 0.16));
  const vArmL = new THREE.Mesh(vArmGeo, matGold);
  vArmL.position.set(-0.34, 0.02, 0.12);
  vArmL.rotation.z = 0.44;
  const vArmR = new THREE.Mesh(vArmGeo, matGold);
  vArmR.position.set(0.34, 0.02, 0.12);
  vArmR.rotation.z = -0.44;
  vGroup.add(vArmL, vArmR);
  vGroup.position.set(0.0, -0.02, 0.0);
  buildGroup.add(vGroup);

  // Vortex swirl + soft radial halo (hits alpha=0 strictly before edge)
  const vortex = new THREE.Mesh(track(new THREE.PlaneGeometry(1.55, 1.55)), matVortex);
  vortex.position.set(0, 0.06, -0.04);
  buildGroup.add(vortex);
  const vortexGlow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(2.1, 2.1)),
    track(new THREE.MeshBasicMaterial({ map: poolGlowTex, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }))
  );
  vortexGlow.position.set(0, 0.06, -0.08);
  buildGroup.add(vortexGlow);

  // Wide golden orbital ring orbiting CLEANLY OUTSIDE both brick towers & streetlamp
  const ring = new THREE.Mesh(track(new THREE.TorusGeometry(2.60, 0.036, 12, 96)), matRing);
  ring.position.set(0, -0.06, 0.02);
  ring.rotation.x = Math.PI * 0.52;
  ring.rotation.y = -0.24;
  buildGroup.add(ring);

  // Soft circular gold dust sparkles along outer ring (alpha=0 before quad edge!)
  const sparkCount = 96;
  const sparkGeo = track(new THREE.BufferGeometry());
  const sparkPos = new Float32Array(sparkCount * 3);
  for (let i = 0; i < sparkCount; i += 1) {
    const a = (i / sparkCount) * Math.PI * 2;
    const r = 2.48 + (i % 5) * 0.08;
    sparkPos[i * 3] = Math.cos(a) * r;
    sparkPos[i * 3 + 1] = -0.06 + Math.sin(a) * r * 0.08;
    sparkPos[i * 3 + 2] = 0.02 + Math.sin(a) * r;
  }
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(
    sparkGeo,
    track(new THREE.PointsMaterial({
      color: 0xffe8a8,
      map: dotSpriteTex,
      size: 0.14,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }))
  );
  sparks.rotation.x = 0.12;
  sparks.rotation.z = -0.24;
  buildGroup.add(sparks);

  // Crisp pinpoint night stars in 3D backdrop (cool white, faint blue-white, rare warm tint)
  const starCount = 140;
  const starGeo = track(new THREE.BufferGeometry());
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  let seed = 19841018;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < starCount; i += 1) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const rad = 11 + rand() * 8;
    starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * rad;
    starPos[i * 3 + 1] = Math.cos(phi) * rad * 0.72 + 0.5;
    starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * rad - 4.0;
    const tone = rand();
    if (tone < 0.62) { starCol[i * 3] = 0.96; starCol[i * 3 + 1] = 0.97; starCol[i * 3 + 2] = 1.0; }
    else if (tone < 0.88) { starCol[i * 3] = 0.78; starCol[i * 3 + 1] = 0.87; starCol[i * 3 + 2] = 1.0; }
    else { starCol[i * 3] = 1.0; starCol[i * 3 + 1] = 0.89; starCol[i * 3 + 2] = 0.74; }
  }
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(starCol, 3));
  const bgStars = new THREE.Points(
    starGeo,
    track(new THREE.PointsMaterial({
      map: dotSpriteTex,
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }))
  );
  scene.add(bgStars);

  // Marquee wordmark visible from frame 0 with clean gap below V & stoops
  const marquee = new THREE.Mesh(track(new THREE.PlaneGeometry(2.9, 0.72)), matMarquee);
  marquee.position.set(0, -1.68, 0.35);
  buildGroup.add(marquee);

  const ORBIT_DURATION_MS = 3700;
  let raf = 0;
  let disposed = false;
  let orbitElapsedMs = 0;
  let lastNow = performance.now();
  let settled = false;
  const frameDeltas = [];
  let resizeTimer = null;
  let resizeObserver = null;

  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  function updateCameraAndMotion(elapsedMs) {
    const o = Math.max(0, Math.min(1, elapsedMs / ORBIT_DURATION_MS));
    const e = easeInOut(o);
    // Smooth showcase drone orbit from elevated 3/4 diagonal into settled hero front framing
    const a = Math.PI * 0.68 + (Math.PI * 0.5 - Math.PI * 0.68) * e;
    const r = 8.4 + (7.6 - 8.4) * e;
    const cy = 2.6 + (0.62 - 2.6) * e;
    camera.position.set(Math.cos(a) * r, cy, Math.sin(a) * r);
    camera.lookAt(0, -0.18, 0);
    // Billboard lamp halo gently toward camera
    lampHalo.lookAt(camera.position);

    vortex.rotation.z = elapsedMs * 0.00042;
    vortexGlow.rotation.z = -elapsedMs * 0.0002;
    sparks.rotation.y = elapsedMs * 0.00018;
    if (o >= 1) settled = true;
  }

  // Draw frame 0 synchronously so frame-0 capture shows ALL hero elements together!
  updateCameraAndMotion(0);
  renderer.render(scene, camera);

  function frame(now) {
    if (disposed) return;
    const rawMs = now - lastNow;
    lastNow = now;
    const clampedMs = Math.max(0, Math.min(100, rawMs));
    if (rawMs > 0 && rawMs < 5000 && frameDeltas.length < 300) {
      frameDeltas.push(rawMs);
    }
    orbitElapsedMs += clampedMs;
    updateCameraAndMotion(orbitElapsedMs);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  // Debounced ResizeObserver prevents layout-thrash stutter on Intel/Win10
  if (typeof ResizeObserver === "function") {
    resizeObserver = new ResizeObserver(() => {
      if (disposed) return;
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resizeTimer = null;
        if (disposed) return;
        const next = measureSize();
        if (next.w === width && next.h === height) return;
        width = next.w;
        height = next.h;
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height, false);
      }, 100);
    });
    resizeObserver.observe(host);
  }

  function getFrameStats() {
    if (frameDeltas.length === 0) return { count: 0, minMs: 0, medianMs: 0, maxMs: 0 };
    const sorted = frameDeltas.slice().sort((a, b) => a - b);
    const mid = sorted[Math.floor(sorted.length / 2)];
    return {
      count: sorted.length,
      minMs: Math.round(sorted[0] * 100) / 100,
      medianMs: Math.round(mid * 100) / 100,
      maxMs: Math.round(sorted[sorted.length - 1] * 100) / 100
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (raf) cancelAnimationFrame(raf);
    if (resizeTimer) { clearTimeout(resizeTimer); resizeTimer = null; }
    try { resizeObserver?.disconnect?.(); } catch {}
    resizeObserver = null;
    try { root.clear(); } catch {}
    for (const d of disposables) {
      try { d.dispose?.(); } catch {}
    }
    try { renderer.renderLists?.dispose?.(); } catch {}
    try { renderer.dispose(); } catch {}
    try { renderer.forceContextLoss?.(); } catch {}
    const c = renderer.domElement;
    if (c && c.parentNode) c.parentNode.removeChild(c);
  }

  return {
    setProgress: () => {},
    skipToSettled: () => {
      orbitElapsedMs = ORBIT_DURATION_MS;
      settled = true;
      updateCameraAndMotion(orbitElapsedMs);
      if (!disposed) renderer.render(scene, camera);
    },
    isSettled: () => settled,
    getOrbitDurationMs: () => ORBIT_DURATION_MS,
    getFrameStats,
    dispose,
    isActive: () => !disposed
  };
}

export default mountSplash3D;
