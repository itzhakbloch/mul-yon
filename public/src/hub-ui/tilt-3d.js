// Damped pointer-driven 3D camera parallax & per-card tilt controller
// for the Mul-Yon Launcher Hub stage and Games subview.

const BASE_RX = 4.2;
const BASE_RY = -3.4;
const MAX_RX_DELTA = 4.2;
const MAX_RY_DELTA = 5.4;
const STAGE_DAMPING = 0.11;

const CARD_SLAB_MAX_RX = 6.5;
const CARD_SLAB_MAX_RY = 7.5;
const CARD_SLAB_LIFT = 16;

const CARD_GAME_MAX_RX = 5.0;
const CARD_GAME_MAX_RY = 2.6;
const CARD_GAME_LIFT = 14;

const CARD_DAMPING = 0.18;
const CARD_SELECTOR = ".slab-3d:not(.is-disabled), .game-card";

function clampUnit(value) {
  return Math.max(-1, Math.min(1, Number.isFinite(value) ? value : 0));
}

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

  let activeCard = null;
  let cardTargetRx = 0;
  let cardTargetRy = 0;
  let cardTargetLift = 0;
  let cardCurRx = 0;
  let cardCurRy = 0;
  let cardCurLift = 0;
  let glareX = 50;
  let glareY = 50;

  let rafId = null;
  let disposed = false;
  let suspended = false;
  // A click only fires when press and release hit the same element. Freezing
  // both stage and card tilt while a pointer button is held keeps projected
  // hit targets still for the whole click instead of drifting mid-press.
  let pressed = false;

  function applyStage() {
    if (reducedMotion) {
      stageEl.style.setProperty("--cam-rx", "0deg");
      stageEl.style.setProperty("--cam-ry", "0deg");
      stageEl.style.setProperty("--cam-px", "0px");
      stageEl.style.setProperty("--cam-py", "0px");
    } else {
      const rx = BASE_RX - currentY * MAX_RX_DELTA;
      const ry = BASE_RY + currentX * MAX_RY_DELTA;
      stageEl.style.setProperty("--cam-rx", `${rx.toFixed(2)}deg`);
      stageEl.style.setProperty("--cam-ry", `${ry.toFixed(2)}deg`);
      stageEl.style.setProperty("--cam-px", `${(currentX * -12).toFixed(2)}px`);
      stageEl.style.setProperty("--cam-py", `${(currentY * -8).toFixed(2)}px`);
    }
    if (typeof onParallax === "function") {
      onParallax(currentX, currentY);
    }
  }

  function applyCard(card) {
    if (!card || !card.isConnected) return;
    card.style.setProperty("--card-rx", `${cardCurRx.toFixed(2)}deg`);
    card.style.setProperty("--card-ry", `${cardCurRy.toFixed(2)}deg`);
    card.style.setProperty("--card-lift", `${cardCurLift.toFixed(2)}px`);
    card.style.setProperty("--glare-x", `${glareX.toFixed(1)}%`);
    card.style.setProperty("--glare-y", `${glareY.toFixed(1)}%`);
  }

  function resetCard(card) {
    if (!card || !card.isConnected) return;
    card.style.setProperty("--card-rx", "0deg");
    card.style.setProperty("--card-ry", "0deg");
    card.style.setProperty("--card-lift", "0px");
    card.style.setProperty("--glare-x", "50%");
    card.style.setProperty("--glare-y", "50%");
    card.classList.remove("is-tilting");
  }

  function clearActiveCard() {
    if (activeCard) {
      resetCard(activeCard);
      activeCard = null;
    }
    cardTargetRx = 0;
    cardTargetRy = 0;
    cardTargetLift = 0;
    cardCurRx = 0;
    cardCurRy = 0;
    cardCurLift = 0;
    glareX = 50;
    glareY = 50;
  }

  function step() {
    if (disposed || suspended || pressed) {
      rafId = null;
      return;
    }
    if (activeCard && (!activeCard.isConnected || activeCard.closest(".hidden"))) {
      clearActiveCard();
    }

    const dx = targetX - currentX;
    const dy = targetY - currentY;
    const stageSettled = Math.abs(dx) < 0.008 && Math.abs(dy) < 0.008;
    if (stageSettled) {
      currentX = targetX;
      currentY = targetY;
    } else {
      currentX += dx * STAGE_DAMPING;
      currentY += dy * STAGE_DAMPING;
    }
    applyStage();

    let cardSettled = true;
    if (activeCard) {
      const drx = cardTargetRx - cardCurRx;
      const dry = cardTargetRy - cardCurRy;
      const dl = cardTargetLift - cardCurLift;
      cardSettled = Math.abs(drx) < 0.04 && Math.abs(dry) < 0.04 && Math.abs(dl) < 0.08;
      if (cardSettled) {
        cardCurRx = cardTargetRx;
        cardCurRy = cardTargetRy;
        cardCurLift = cardTargetLift;
      } else {
        cardCurRx += drx * CARD_DAMPING;
        cardCurRy += dry * CARD_DAMPING;
        cardCurLift += dl * CARD_DAMPING;
      }
      applyCard(activeCard);
    }

    if (stageSettled && cardSettled) {
      rafId = null;
      return;
    }
    rafId = window.requestAnimationFrame(step);
  }

  function schedule() {
    if (reducedMotion || disposed || suspended || pressed) return;
    if (rafId === null) {
      rafId = window.requestAnimationFrame(step);
    }
  }

  function setTarget(nx, ny) {
    if (reducedMotion) return;
    targetX = clampUnit(nx);
    targetY = clampUnit(ny);
    schedule();
  }

  function onPointerMove(event) {
    if (reducedMotion || suspended || pressed) return;
    const w = Math.max(1, window.innerWidth || 1);
    const h = Math.max(1, window.innerHeight || 1);
    const nx = (event.clientX / w) * 2 - 1;
    const ny = (event.clientY / h) * 2 - 1;
    targetX = clampUnit(nx);
    targetY = clampUnit(ny);

    const rawCard = event.target && typeof event.target.closest === "function"
      ? event.target.closest(CARD_SELECTOR)
      : null;
    const card = rawCard && rawCard.isConnected && !rawCard.closest(".hidden")
      ? rawCard
      : null;

    if (card !== activeCard) {
      if (activeCard) resetCard(activeCard);
      activeCard = card;
      cardCurRx = 0;
      cardCurRy = 0;
      cardCurLift = 0;
      cardTargetRx = 0;
      cardTargetRy = 0;
      cardTargetLift = 0;
      glareX = 50;
      glareY = 50;
    }

    if (card) {
      const rect = card.getBoundingClientRect();
      const rw = Math.max(1, rect.width || 1);
      const rh = Math.max(1, rect.height || 1);
      const lx = clampUnit(((event.clientX - rect.left) / rw) * 2 - 1);
      const ly = clampUnit(((event.clientY - rect.top) / rh) * 2 - 1);
      const isGame = card.classList.contains("game-card");
      const maxRx = isGame ? CARD_GAME_MAX_RX : CARD_SLAB_MAX_RX;
      const maxRy = isGame ? CARD_GAME_MAX_RY : CARD_SLAB_MAX_RY;
      const lift = isGame ? CARD_GAME_LIFT : CARD_SLAB_LIFT;
      // Tilt the hovered corner toward the viewer so perspective keeps the
      // hovered hit target under the cursor instead of receding away mid-click.
      cardTargetRx = ly * maxRx;
      cardTargetRy = -lx * maxRy;
      cardTargetLift = lift;
      glareX = (lx * 0.5 + 0.5) * 100;
      glareY = (ly * 0.5 + 0.5) * 100;
      card.classList.add("is-tilting");
    }

    schedule();
  }

  function onPointerLeave() {
    clearActiveCard();
    setTarget(0, 0);
  }

  function onPointerDown() {
    pressed = true;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function onPointerUp() {
    if (!pressed) return;
    pressed = false;
    schedule();
  }

  function onMotionChange(event) {
    reducedMotion = Boolean(event && event.matches);
    if (reducedMotion) {
      targetX = 0;
      targetY = 0;
      currentX = 0;
      currentY = 0;
      clearActiveCard();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      applyStage();
    } else {
      applyStage();
    }
  }

  applyStage();
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onPointerDown, { passive: true });
  window.addEventListener("pointerup", onPointerUp, { passive: true });
  window.addEventListener("pointercancel", onPointerUp, { passive: true });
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
    pause() {
      if (disposed || suspended) return;
      suspended = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    },
    resume() {
      if (disposed || !suspended) return;
      suspended = false;
      schedule();
    },
    dispose() {
      disposed = true;
      suspended = false;
      clearActiveCard();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      document.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("blur", onPointerLeave);
      if (reducedQuery && typeof reducedQuery.removeEventListener === "function") {
        reducedQuery.removeEventListener("change", onMotionChange);
      }
    }
  };
}
