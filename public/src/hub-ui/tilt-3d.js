// Damped pointer-driven 3D camera parallax controller for the Launcher Hub stage.

const BASE_RX = 8.5;
const BASE_RY = -7.0;
const MAX_RX_DELTA = 7.0;
const MAX_RY_DELTA = 10.5;
const DAMPING = 0.095;

export function mountCameraTilt({ stageEl, onParallax } = {}) {
  if (typeof window === "undefined" || !stageEl) {
    return {
      getOffset: () => ({ x: 0, y: 0 }),
      setTarget() {},
      dispose() {}
    };
  }

  const reducedQuery = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
  let reducedMotion = Boolean(reducedQuery && reducedQuery.matches);

  let targetX = 0;
  let targetY = 0;
  let currentX = 0;
  let currentY = 0;
  let rafId = null;
  let disposed = false;

  function apply() {
    const rx = BASE_RX - currentY * MAX_RX_DELTA;
    const ry = BASE_RY + currentX * MAX_RY_DELTA;
    stageEl.style.setProperty("--cam-rx", `${rx.toFixed(2)}deg`);
    stageEl.style.setProperty("--cam-ry", `${ry.toFixed(2)}deg`);
    stageEl.style.setProperty("--cam-px", `${(currentX * -12).toFixed(2)}px`);
    stageEl.style.setProperty("--cam-py", `${(currentY * -8).toFixed(2)}px`);
    if (typeof onParallax === "function") {
      onParallax(currentX, currentY);
    }
  }

  function step() {
    if (disposed) {
      rafId = null;
      return;
    }
    const dx = targetX - currentX;
    const dy = targetY - currentY;
    if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
      currentX = targetX;
      currentY = targetY;
      apply();
      rafId = null;
      return;
    }
    currentX += dx * DAMPING;
    currentY += dy * DAMPING;
    apply();
    rafId = window.requestAnimationFrame(step);
  }

  function schedule() {
    if (reducedMotion || disposed) return;
    if (rafId === null) {
      rafId = window.requestAnimationFrame(step);
    }
  }

  function setTarget(nx, ny) {
    if (reducedMotion) return;
    targetX = Math.max(-1, Math.min(1, Number.isFinite(nx) ? nx : 0));
    targetY = Math.max(-1, Math.min(1, Number.isFinite(ny) ? ny : 0));
    schedule();
  }

  function onPointerMove(event) {
    if (reducedMotion) return;
    const w = Math.max(1, window.innerWidth || 1);
    const h = Math.max(1, window.innerHeight || 1);
    const nx = (event.clientX / w) * 2 - 1;
    const ny = (event.clientY / h) * 2 - 1;
    setTarget(nx, ny);
  }

  function onPointerLeave() {
    setTarget(0, 0);
  }

  function onMotionChange(event) {
    reducedMotion = Boolean(event && event.matches);
    if (reducedMotion) {
      targetX = 0;
      targetY = 0;
      currentX = 0;
      currentY = 0;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      apply();
    }
  }

  apply();
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  document.addEventListener("pointerleave", onPointerLeave);
  window.addEventListener("blur", onPointerLeave);
  if (reducedQuery && typeof reducedQuery.addEventListener === "function") {
    reducedQuery.addEventListener("change", onMotionChange);
  }

  return {
    getOffset() {
      return { x: currentX, y: currentY };
    },
    setTarget,
    dispose() {
      disposed = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("blur", onPointerLeave);
      if (reducedQuery && typeof reducedQuery.removeEventListener === "function") {
        reducedQuery.removeEventListener("change", onMotionChange);
      }
    }
  };
}
