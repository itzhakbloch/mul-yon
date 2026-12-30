// Dual-layer crisp pinpoint starfield renderer (no blurry blobs, no external assets).
// Far layer sits behind the 3D slabs; mid-plane layer drifts sparsely between depth tiers.

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STAR_PALETTE_FAR = Object.freeze([
  "#e8f0f3",
  "#d7e5e4",
  "#9de3d0",
  "#83a3ad",
  "#f2c166"
]);

const STAR_PALETTE_MID = Object.freeze([
  "#edf5f4",
  "#9de3d0",
  "#f2c166"
]);

function buildStars(count, seed, palette, opts) {
  const rand = mulberry32(seed);
  const stars = [];
  for (let i = 0; i < count; i += 1) {
    const color = palette[Math.floor(rand() * palette.length)];
    const size = opts.minSize + rand() * (opts.maxSize - opts.minSize);
    stars.push({
      x: rand(),
      y: rand(),
      vx: (rand() - 0.5) * opts.driftX,
      vy: -(opts.minDriftY + rand() * (opts.maxDriftY - opts.minDriftY)),
      size,
      baseAlpha: opts.minAlpha + rand() * (opts.maxAlpha - opts.minAlpha),
      twinkleAmp: opts.twinkleAmp * (0.4 + rand() * 0.6),
      twinkleSpeed: 0.45 + rand() * 1.1,
      phase: rand() * Math.PI * 2,
      color
    });
  }
  return stars;
}

export function mountDualStarfield({ farCanvas, midCanvas, getParallax } = {}) {
  if (typeof window === "undefined" || (!farCanvas && !midCanvas)) {
    return { dispose() {} };
  }

  const reducedQuery = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
  let reducedMotion = Boolean(reducedQuery && reducedQuery.matches);

  const farStars = buildStars(176, 0x1a94f3, STAR_PALETTE_FAR, {
    minSize: 1.0,
    maxSize: 1.65,
    driftX: 0.004,
    minDriftY: 0.003,
    maxDriftY: 0.009,
    minAlpha: 0.28,
    maxAlpha: 0.88,
    twinkleAmp: 0.22
  });

  const midStars = buildStars(38, 0x5c27b9, STAR_PALETTE_MID, {
    minSize: 1.0,
    maxSize: 1.5,
    driftX: 0.01,
    minDriftY: 0.009,
    maxDriftY: 0.02,
    minAlpha: 0.24,
    maxAlpha: 0.62,
    twinkleAmp: 0.16
  });

  let width = 1;
  let height = 1;
  let dpr = 1;
  let rafId = null;
  let lastTime = 0;
  let elapsed = 0;
  let disposed = false;
  let paused = false;

  const farCtx = farCanvas ? farCanvas.getContext("2d") : null;
  const midCtx = midCanvas ? midCanvas.getContext("2d") : null;

  function resizeCanvas(canvas, ctx) {
    if (!canvas || !ctx) return;
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function resize() {
    width = Math.max(1, window.innerWidth || 1);
    height = Math.max(1, window.innerHeight || 1);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    resizeCanvas(farCanvas, farCtx);
    resizeCanvas(midCanvas, midCtx);
    draw(0);
  }

  function wrapUnit(v) {
    const mod = v % 1;
    return mod < 0 ? mod + 1 : mod;
  }

  function drawLayer(ctx, stars, dt, px, py, parallaxPx) {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < stars.length; i += 1) {
      const s = stars[i];
      if (dt > 0) {
        s.x = wrapUnit(s.x + s.vx * dt);
        s.y = wrapUnit(s.y + s.vy * dt);
      }
      const ox = wrapUnit(s.x + (px * parallaxPx) / width);
      const oy = wrapUnit(s.y + (py * parallaxPx) / height);
      const sx = Math.round(ox * width * dpr) / dpr;
      const sy = Math.round(oy * height * dpr) / dpr;
      const twinkle = reducedMotion ? 0 : Math.sin(elapsed * s.twinkleSpeed + s.phase) * s.twinkleAmp;
      const alpha = Math.max(0.08, Math.min(0.95, s.baseAlpha + twinkle));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.fillRect(sx, sy, s.size, s.size);
    }
    ctx.globalAlpha = 1;
  }

  function draw(dt) {
    const offset = typeof getParallax === "function" ? getParallax() : { x: 0, y: 0 };
    const px = Number.isFinite(offset?.x) ? offset.x : 0;
    const py = Number.isFinite(offset?.y) ? offset.y : 0;
    drawLayer(farCtx, farStars, dt, px, py, 10);
    drawLayer(midCtx, midStars, dt, px, py, 28);
  }

  function tick(now) {
    if (disposed || paused || reducedMotion) {
      rafId = null;
      return;
    }
    if (!lastTime) lastTime = now;
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;
    draw(dt);
    rafId = window.requestAnimationFrame(tick);
  }

  function onMotionChange(event) {
    reducedMotion = Boolean(event && event.matches);
    if (reducedMotion && rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
      draw(0);
    } else if (!reducedMotion && rafId === null && !disposed && !paused) {
      lastTime = 0;
      rafId = window.requestAnimationFrame(tick);
    }
  }

  resize();
  window.addEventListener("resize", resize);
  if (reducedQuery && typeof reducedQuery.addEventListener === "function") {
    reducedQuery.addEventListener("change", onMotionChange);
  }

  if (!reducedMotion) {
    rafId = window.requestAnimationFrame(tick);
  }

  function startLoop() {
    if (disposed || paused || reducedMotion || rafId !== null) return;
    lastTime = 0;
    rafId = window.requestAnimationFrame(tick);
  }

  return {
    refresh() {
      draw(0);
    },
    pause() {
      if (disposed || paused) return;
      paused = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    },
    resume() {
      if (disposed || !paused) return;
      paused = false;
      draw(0);
      startLoop();
    },
    dispose() {
      disposed = true;
      paused = false;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener("resize", resize);
      if (reducedQuery && typeof reducedQuery.removeEventListener === "function") {
        reducedQuery.removeEventListener("change", onMotionChange);
      }
    }
  };
}
