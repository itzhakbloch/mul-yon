/**
 * splash-3d.js
 * Lightweight zero-GLB Three.js splash diorama for the Mul-Yon boot screen.
 * Stages (driven by boot progress 0..100):
 *   1 (0-35):  M outline frame emerges left-to-right.
 *   2 (35-75): Brownstone towers + golden V + vortex + ring materialize.
 *   3 (75-100): Drone-orbit camera sweep around the 3D emblem; marquee settles.
 * No GLBs, no external URLs, no innerHTML. All geometry/textures are procedural.
 */
export function mountSplash3D({
  host,
  THREE,
  reducedMotion = false,
  maxDpr = 1.5
} = {}) {
  if (!host || !THREE) return null;
  if (reducedMotion) return null;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  } catch {
    return null;
  }

  const width = Math.max(280, Math.min(420, host.clientWidth || 340));
  const height = Math.round(width * 0.62);
  const dpr = Math.min(maxDpr, (globalThis.devicePixelRatio || 1));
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
  const clock = { last: performance.now() };

  const ambient = new THREE.AmbientLight(0xc9d8f2, 0.72);
  scene.add(ambient);
  const key = new THREE.DirectionalLight(0xffe6bf, 1.05);
  key.position.set(2.5, 4.5, 4.0);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x7ea4d8, 0.35);
  fill.position.set(-3.5, 2.0, 2.5);
  scene.add(fill);
  const rim = new THREE.PointLight(0xffb45a, 1.1, 20);
  rim.position.set(0, 1.8, -2.5);
  scene.add(rim);

  const root = new THREE.Group();
  scene.add(root);
  root.position.y = 0.15;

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
        const rr = Math.floor(150 * shade);
        const gg = Math.floor(72 * shade);
        const bb = Math.floor(56 * shade);
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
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
        ctx.fillStyle = `rgb(${Math.floor(118*shade)},${Math.floor(56*shade)},${Math.floor(44*shade)})`;
        ctx.fillRect(x + 1, y + 1, bw - 2, bh - 2);
        ctx.fillStyle = "rgba(30,14,12,0.35)";
        ctx.fillRect(x, y + bh - 1.5, bw, 1.5);
      }
    }
  }, 128, 256);

  const windowTex = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = "#2a1f16";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#f7d37a";
    ctx.fillRect(10, 10, w - 20, h - 20);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255,244,200,0.95)");
    g.addColorStop(1, "rgba(235,170,70,0.9)");
    ctx.fillStyle = g;
    ctx.fillRect(12, 12, w - 24, h - 24);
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
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, w * 0.48);
    g.addColorStop(0, "rgba(255,252,235,1)");
    g.addColorStop(0.18, "rgba(255,225,140,0.98)");
    g.addColorStop(0.45, "rgba(242,160,60,0.72)");
    g.addColorStop(0.75, "rgba(210,90,40,0.28)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.translate(cx, cy);
    for (let i = 0; i < 140; i += 1) {
      const a = i * 0.42;
      const r = 6 + i * 0.42;
      const x = Math.cos(a) * r * 0.55;
      const y = Math.sin(a) * r * 0.35;
      const alpha = Math.max(0, 0.75 - i * 0.0045);
      ctx.fillStyle = `rgba(255,${210 - (i % 40)},${120 + (i % 30)},${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 10 - i * 0.03, 4.5 - i * 0.012, a * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }, 256, 256);

  const marqueeTex = makeCanvasTexture((ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#18253a";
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
  const matWindow = track(new THREE.MeshStandardMaterial({ map: windowTex, emissive: 0xffd37a, emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.02 }));
  const matDoor = track(new THREE.MeshStandardMaterial({ color: 0x4a2f26, roughness: 0.7, metalness: 0.05 }));
  const matGold = track(new THREE.MeshStandardMaterial({ color: 0xe8b45a, emissive: 0xc9822f, emissiveIntensity: 0.35, roughness: 0.28, metalness: 0.72 }));
  const matGoldDark = track(new THREE.MeshStandardMaterial({ color: 0xb06a2f, emissive: 0x8a4a1e, emissiveIntensity: 0.2, roughness: 0.35, metalness: 0.65 }));
  const matVortex = track(new THREE.MeshBasicMaterial({ map: vortexTex, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
  const matRing = track(new THREE.MeshStandardMaterial({ color: 0xf2c166, emissive: 0xf0a84a, emissiveIntensity: 0.55, roughness: 0.22, metalness: 0.8 }));
  const matMarquee = track(new THREE.MeshBasicMaterial({ map: marqueeTex, transparent: true }));
  const matLamp = track(new THREE.MeshStandardMaterial({ color: 0x2f2f34, roughness: 0.5, metalness: 0.6 }));
  const matLampGlow = track(new THREE.MeshBasicMaterial({ color: 0xffe8a8 }));
  const matOutline = track(new THREE.LineBasicMaterial({ color: 0xf6dfb8, transparent: true, opacity: 0.95 }));

  // --- M outline (Stage 1) ---
  const outlineShape = [];
  function addOutline(points) {
    const geo = track(new THREE.BufferGeometry().setFromPoints(points.map(p => new THREE.Vector3(p[0], p[1], p[2]))));
    const line = new THREE.Line(geo, matOutline);
    line.computeLineDistances?.();
    root.add(line);
    outlineShape.push(line);
    return line;
  }
  // Outer M outline
  addOutline([[-2.35, -1.25, 0.2], [-2.35, 1.35, 0.2], [-1.65, 1.35, 0.2], [-0.35, 0.0, 0.2], [0.95, 1.35, 0.2], [1.65, 1.35, 0.2], [1.65, -1.25, 0.2]]);
  addOutline([[-1.65, -1.25, 0.2], [-1.65, 0.35, 0.2], [-0.35, -0.85, 0.2], [0.95, 0.35, 0.2], [0.95, -1.25, 0.2]]);
  // inner V portal outline
  addOutline([[-1.05, -0.95, 0.25], [-0.35, -0.2, 0.25], [0.35, -0.95, 0.25]]);

  const outlineGroup = new THREE.Group();
  outlineShape.forEach(l => { root.remove(l); outlineGroup.add(l); });
  root.add(outlineGroup);

  // --- Buildings (Stage 2) ---
  const buildGroup = new THREE.Group();
  root.add(buildGroup);

  function makeBuilding(xSign) {
    const g = new THREE.Group();
    g.position.x = xSign * 1.35;
    // main body
    const bodyGeo = track(new THREE.BoxGeometry(1.05, 1.8, 0.9));
    const body = new THREE.Mesh(bodyGeo, [matBrickSide, matBrickSide, matStone, matStone, matBrick, matBrickSide]);
    body.position.set(0, -0.15, 0);
    g.add(body);
    // side wing (depth)
    const sideGeo = track(new THREE.BoxGeometry(0.45, 1.65, 0.55));
    const side = new THREE.Mesh(sideGeo, [matBrickSide, matBrickSide, matStone, matStone, matBrickSide, matBrickSide]);
    side.position.set(xSign * -0.35, -0.2, -0.25);
    g.add(side);
    // cornice
    const cornGeo = track(new THREE.BoxGeometry(1.18, 0.12, 1.0));
    const corn = new THREE.Mesh(cornGeo, matCornice);
    corn.position.set(0, 0.78, 0);
    g.add(corn);
    const capGeo = track(new THREE.BoxGeometry(1.28, 0.06, 1.08));
    const cap = new THREE.Mesh(capGeo, matStone);
    cap.position.set(0, 0.86, 0);
    g.add(cap);
    // windows
    const winGeo = track(new THREE.PlaneGeometry(0.2, 0.28));
    for (const [wx, wy] of [[-0.2, 0.35], [0.2, 0.35], [-0.2, -0.15], [0.2, -0.15]]) {
      const w = new THREE.Mesh(winGeo, matWindow);
      w.position.set(wx, wy, 0.455);
      g.add(w);
    }
    // stoop
    const stoopGeo = track(new THREE.BoxGeometry(0.36, 0.28, 0.28));
    const stoop = new THREE.Mesh(stoopGeo, matStone);
    stoop.position.set(xSign * 0.18, -0.92, 0.5);
    g.add(stoop);
    const step1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.08, 0.36)), matStone);
    step1.position.set(xSign * 0.18, -1.08, 0.56);
    g.add(step1);
    const step2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.48, 0.08, 0.44)), matStone);
    step2.position.set(xSign * 0.18, -1.16, 0.6);
    g.add(step2);
    // door
    const door = new THREE.Mesh(track(new THREE.PlaneGeometry(0.18, 0.3)), matDoor);
    door.position.set(xSign * 0.18, -0.7, 0.455);
    g.add(door);
    // awning
    const aw = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.05, 0.3)), matCornice);
    aw.position.set(xSign * 0.18, -0.48, 0.55);
    aw.rotation.x = 0.18;
    g.add(aw);
    return g;
  }

  const leftB = makeBuilding(-1);
  const rightB = makeBuilding(1);
  buildGroup.add(leftB, rightB);

  // Streetlamp on right stoop
  const lampGroup = new THREE.Group();
  lampGroup.position.set(2.15, -1.2, 0.55);
  const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.035, 1.1, 8)), matLamp);
  pole.position.y = 0.55;
  lampGroup.add(pole);
  const lampHead = new THREE.Mesh(track(new THREE.SphereGeometry(0.08, 10, 10)), matLampGlow);
  lampHead.position.y = 1.12;
  lampGroup.add(lampHead);
  const lampHalo = new THREE.Mesh(track(new THREE.SphereGeometry(0.16, 10, 10)), track(new THREE.MeshBasicMaterial({ color: 0xffe3a0, transparent: true, opacity: 0.25 })));
  lampHalo.position.y = 1.12;
  lampGroup.add(lampHalo);
  buildGroup.add(lampGroup);

  // Golden V portal frame
  const vGroup = new THREE.Group();
  buildGroup.add(vGroup);
  const vMat = matGold;
  const vLeft = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 1.45, 0.16)), vMat);
  vLeft.position.set(-0.62, -0.05, 0.08);
  vLeft.rotation.z = -0.52;
  vGroup.add(vLeft);
  const vRight = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 1.45, 0.16)), vMat);
  vRight.position.set(-0.08, -0.05, 0.08);
  vRight.rotation.z = 0.52;
  vGroup.add(vRight);
  // mirror to make M shape? no, M is two towers + V. The V is the inner valley.
  // Better: a golden V at center bottom pointing down? Wait - reference: "sculpted beveled golden V portal frame cradling..."
  // In the logo the V sits in the middle valley of M.
  const vLeft2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 1.35, 0.14)), matGoldDark);
  vLeft2.position.set(-0.33, -0.1, 0.02);
  vLeft2.rotation.z = -0.52;
  vGroup.add(vLeft2);
  const vRight2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 1.35, 0.14)), matGoldDark);
  vRight2.position.set(-0.37, -0.1, 0.02);
  vRight2.rotation.z = 0.52;
  vGroup.add(vRight2);
  // Simplify V: one clear golden V
  vGroup.clear();
  const vArmGeo = track(new THREE.BoxGeometry(0.2, 1.55, 0.18));
  const vArmL = new THREE.Mesh(vArmGeo, vMat);
  vArmL.position.set(-0.52, -0.02, 0.1);
  vArmL.rotation.z = -0.5;
  vGroup.add(vArmL);
  const vArmR = new THREE.Mesh(vArmGeo, vMat);
  vArmR.position.set(-0.18, -0.02, 0.1);
  vArmR.rotation.z = 0.5;
  vGroup.add(vArmR);
  // center the V
  vGroup.position.x = 0.35;
  vGroup.position.y = -0.05;

  // Vortex swirl
  const vortex = new THREE.Mesh(track(new THREE.CircleGeometry(0.72, 48)), matVortex);
  vortex.position.set(0, -0.25, -0.05);
  buildGroup.add(vortex);
  const vortexGlow = new THREE.Mesh(track(new THREE.CircleGeometry(0.9, 32)), track(new THREE.MeshBasicMaterial({ color: 0xffcc66, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false })));
  vortexGlow.position.set(0, -0.25, -0.08);
  buildGroup.add(vortexGlow);

  // Tilted golden orbital ring
  const ring = new THREE.Mesh(track(new THREE.TorusGeometry(1.05, 0.035, 12, 80)), matRing);
  ring.position.set(0, -0.15, 0.15);
  ring.rotation.x = Math.PI * 0.52;
  ring.rotation.y = -0.35;
  buildGroup.add(ring);

  // Gold dust sparkles
  const sparkCount = 90;
  const sparkGeo = track(new THREE.BufferGeometry());
  const sparkPos = new Float32Array(sparkCount * 3);
  for (let i = 0; i < sparkCount; i += 1) {
    const a = (i / sparkCount) * Math.PI * 2;
    const r = 0.9 + (i % 7) * 0.08;
    sparkPos[i * 3] = Math.cos(a) * r;
    sparkPos[i * 3 + 1] = -0.15 + Math.sin(a) * r * 0.35;
    sparkPos[i * 3 + 2] = 0.15 + Math.sin(a) * 0.2;
  }
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkGeo, track(new THREE.PointsMaterial({ color: 0xffe3a0, size: 0.035, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })));
  sparks.rotation.x = Math.PI * 0.52;
  sparks.rotation.y = -0.35;
  buildGroup.add(sparks);

  // Marquee wordmark
  const marquee = new THREE.Mesh(track(new THREE.PlaneGeometry(2.8, 0.7)), matMarquee);
  marquee.position.set(0, -1.55, 0.35);
  buildGroup.add(marquee);

  // Initial state
  outlineGroup.visible = true;
  buildGroup.visible = true;
  buildGroup.traverse((obj) => {
    if (obj.isMesh && obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) { m.transparent = true; m._baseOpacity = m.opacity ?? 1; m.opacity = 0; }
    }
  });
  marquee.position.y = -1.85;

  let progress = 0;
  let raf = 0;
  let disposed = false;
  let orbitStartMs = null;
  let settled = false;

  function setProgress(p) {
    progress = Math.max(0, Math.min(100, Number(p) || 0));
  }

  function applyStage(now) {
    const p = progress / 100;
    // Stage 1: outline reveal 0..0.35
    const outlineT = Math.max(0, Math.min(1, p / 0.35));
    outlineGroup.visible = true;
    outlineGroup.scale.x = 0.02 + 0.98 * easeOut(outlineT);
    outlineGroup.position.x = -1.2 * (1 - easeOut(outlineT));
    matOutline.opacity = 0.15 + 0.85 * easeOut(outlineT);

    // Stage 2: buildings fill 0.35..0.75
    const fillT = Math.max(0, Math.min(1, (p - 0.35) / 0.40));
    const fillE = easeOut(fillT);
    buildGroup.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) { m.opacity = (m._baseOpacity ?? 1) * fillE; }
      }
    });
    // Fade outline out as fill comes in
    matOutline.opacity = (0.15 + 0.85 * easeOut(outlineT)) * (1 - fillE * 0.85);
    buildGroup.position.y = (1 - fillE) * 0.08;

    // Vortex spin
    vortex.rotation.z = now * 0.00035;
    vortexGlow.rotation.z = -now * 0.00018;
    sparks.rotation.z = -0.35 + now * 0.00025;

    // Stage 3: drone orbit 0.75..1.0
    const orbitT = Math.max(0, Math.min(1, (p - 0.75) / 0.25));
    if (orbitT > 0 && orbitStartMs === null) orbitStartMs = now;
    const orbitElapsed = orbitStartMs === null ? 0 : (now - orbitStartMs);
    const orbitDur = 1200; // 1.2s
    const o = reducedMotion ? 1 : Math.max(0, Math.min(1, orbitElapsed / orbitDur));
    // camera starts elevated diagonal/top-down and arcs to front hero
    const startA = Math.PI * 0.62;
    const endA = Math.PI * 0.5;
    const a = startA + (endA - startA) * easeInOut(o);
    const startR = 7.2;
    const endR = 6.6;
    const r = startR + (endR - startR) * easeInOut(o);
    const startY = 2.8;
    const endY = 0.75;
    const cy = startY + (endY - startY) * easeInOut(o);
    camera.position.set(Math.cos(a) * r, cy, Math.sin(a) * r);
    camera.lookAt(0, -0.15, 0);

    // Marquee rises/settles
    const marqueeT = easeOut(Math.max(0, Math.min(1, (p - 0.78) / 0.18)));
    marquee.position.y = -1.85 + ( -1.45 - (-1.85)) * marqueeT;
    if (marquee.material) marquee.material.opacity = (marquee.material._baseOpacity ?? 1) * fillE;

    // Subtle idle settle
    if (orbitT >= 1) settled = true;
  }

  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  function frame(now) {
    if (disposed) return;
    applyStage(now);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (raf) cancelAnimationFrame(raf);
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

  return { setProgress, dispose, isActive: () => !disposed };
}

export default mountSplash3D;
