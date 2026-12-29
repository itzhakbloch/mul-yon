import { clampStick } from "../input/semantic-input.js";
import {
  beginCanvasDrag,
  beginLookPointer,
  beginMovePointer,
  createCanvasDragState,
  endCanvasDrag,
  endTouchPointer,
  getJoystickThumbOffset,
  getJoystickVector,
  getLookJoystickRates,
  getLookJoystickThumbOffset,
  moveCanvasDrag,
  moveTouchPointer,
  resetTouchControls,
  scaleTouchLookRates,
  stepLookAngles
} from "../input/mobile-controls.js";
import { isTransitionAllowed, stepTransitionGuard } from "../worlds/door-transitions.js";
import { normalizeControlInput } from "../../vehicles/vehicle-contract.js";

function isTypingTarget(target) {
  const tag = target?.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(target?.isContentEditable);
}

/**
 * Pure keyboard-to-vehicle intent mapping shared by the live input loop and
 * regression tests. `keys` is any Set-like with `has(code)`.
 * Ascend: Space / R · Dive: Shift / Q / Ctrl · Steer: A / D · Throttle: W / S
 */
export function readVehicleKeyIntent(keys) {
  const has = code => Boolean(keys && typeof keys.has === "function" && keys.has(code));
  return {
    throttle: Number(has("KeyW") || has("ArrowUp")) - Number(has("KeyS") || has("ArrowDown")),
    steer: Number(has("KeyD") || has("ArrowRight")) - Number(has("KeyA") || has("ArrowLeft")),
    dive: Number(has("Space") || has("KeyR")) - Number(has("ShiftLeft") || has("ShiftRight") || has("KeyQ") || has("ControlLeft")),
    roll: Number(has("KeyF")) - Number(has("KeyQ")),
    brake: has("KeyX") || has("ShiftLeft") || has("ShiftRight") ? 1 : 0,
    boost: has("Space") ? 1 : 0
  };
}

/**
 * Tap-only Ctrl camera toggle. Holding Ctrl for a shortcut (Ctrl+C, Ctrl+R,
 * Ctrl+W, Ctrl+Tab, Ctrl+Shift+I) must never cycle the camera, so the tracker
 * only arms on a Control keydown, disarms as soon as any other key goes down,
 * and reports a toggle only for a short, unchorded tap on keyup.
 */
export const CAMERA_CONTROL_TAP_MAX_MS = 450;

function isControlCode(code) {
  return code === "ControlLeft" || code === "ControlRight";
}

export function createCameraControlTapState() {
  return { active: false, startedAt: 0, chorded: false };
}

export function stepCameraControlTapDown(state, event, nowMs) {
  const code = event?.code;
  if (isControlCode(code)) {
    if (state.active || event.repeat) return state;
    return { active: true, startedAt: Number.isFinite(nowMs) ? nowMs : 0, chorded: false };
  }
  if (state.active && !state.chorded) {
    return { active: true, startedAt: state.startedAt, chorded: true };
  }
  return state;
}

export function stepCameraControlTapUp(state, event, nowMs) {
  if (!isControlCode(event?.code) || !state.active) return { state, toggle: false };
  const now = Number.isFinite(nowMs) ? nowMs : state.startedAt;
  const elapsed = now - state.startedAt;
  const toggle = !state.chorded && elapsed >= 0 && elapsed <= CAMERA_CONTROL_TAP_MAX_MS;
  return { state: createCameraControlTapState(), toggle };
}

export function createInputController({ dom, state, renderer, actions }) {
  const {
    canvas,
    shell,
    welcomeCard,
    enterButton,
    newspaperPanel,
    storefrontPanel,
    arcadePanel,
    resumeLookButton,
    photoModeExitButton,
    touchControls,
    touchStick,
    touchStickThumb,
    touchLookStick,
    touchLookThumb
  } = dom;

  const coarsePointerQuery = typeof window.matchMedia === "function" ? window.matchMedia("(pointer: coarse)") : null;
  let resumeLookVisible = false;
  let dragState = createCanvasDragState();

  function resetDragState() {
    dragState = createCanvasDragState();
    state.dragging = false;
  }

  function getActiveCanvas() {
    if (typeof renderer?.getActiveCanvas === "function") {
      return renderer.getActiveCanvas() || canvas;
    }
    return state.activeEngine === "three" && state.threeCanvas ? state.threeCanvas : canvas;
  }

  // Re-lock helper. Must be called synchronously from a user gesture (click/keydown).
  function lockPointer() {
    const activeCanvas = getActiveCanvas();
    if (state.touchMode || !activeCanvas.requestPointerLock) return false;
    if (actions.isAnyOverlayOpen()) return false;
    if (!shell.classList.contains("is-playing")) {
      shell.classList.add("is-playing");
      welcomeCard.classList.add("is-hidden");
    }
    activeCanvas.focus();
    if (document.pointerLockElement === activeCanvas) return true;
    try {
      const result = activeCanvas.requestPointerLock();
      if (result && typeof result.catch === "function") {
        result.catch(handlePointerLockBlocked);
      }
    } catch {
      handlePointerLockBlocked();
      return false;
    }
    return true;
  }

  function handlePointerLockBlocked() {
    actions.showInteractionMessage("Mouse lock was blocked. Use Resume look to try again.");
    updateResumeLook();
    if (!resumeLookButton.hidden) resumeLookButton.focus();
  }

  function updateResumeLook() {
    const activeCanvas = getActiveCanvas();
    const visible = Boolean(
      !state.touchMode &&
      !state.world?.inspect?.active &&
      activeCanvas.requestPointerLock &&
      shell.classList.contains("is-playing") &&
      document.pointerLockElement !== activeCanvas &&
      !actions.isAnyOverlayOpen()
    );
    if (visible === resumeLookVisible) return;
    resumeLookVisible = visible;
    resumeLookButton.hidden = !visible;
  }

  function changeLook(deltaX, deltaY) {
    state.camera.yaw -= deltaX * .0025;
    state.camera.pitch = Math.max(-1.35, Math.min(1.35, state.camera.pitch - deltaY * .0025));
  }

  // ---- Mobile touch controls (coarse pointers only) ----
  function detectTouchMode() {
    state.touchMode = coarsePointerQuery ? coarsePointerQuery.matches : navigator.maxTouchPoints > 0;
  }

  function updateTouchStickVisual() {
    const moveOffset = getJoystickThumbOffset(state.touchState);
    touchStickThumb.style.transform = `translate(-50%, -50%) translate(${moveOffset.x}px, ${moveOffset.y}px)`;
    const lookOffset = getLookJoystickThumbOffset(state.touchState);
    touchLookThumb.style.transform = `translate(-50%, -50%) translate(${lookOffset.x}px, ${lookOffset.y}px)`;
  }

  function resetTouchState() {
    state.touchState = resetTouchControls();
    resetDragState();
    updateTouchStickVisual();
  }

  function syncTouchControls() {
    const activeCanvas = getActiveCanvas();
    const photoModeActive = Boolean(actions.isPhotoMode?.());
    if (photoModeExitButton) {
      photoModeExitButton.hidden = !(photoModeActive && state.touchMode);
    }
    const shouldShow = Boolean(
      state.touchMode &&
      shell.classList.contains("is-playing") &&
      document.pointerLockElement !== activeCanvas &&
      !photoModeActive &&
      !actions.isAnyOverlayOpen()
    );
    if (shouldShow === state.touchControlsVisible) return;
    state.touchControlsVisible = shouldShow;
    touchControls.hidden = !shouldShow;
    if (!shouldShow) resetTouchState();
  }

  function readThreeControlIntent(delta) {
    const pending = state.pendingLookDelta || [0, 0];
    const lookX = pending[0];
    const lookY = pending[1];
    state.pendingLookDelta = [0, 0];

    const touchMove = state.touchControlsVisible ? getJoystickVector(state.touchState) : { x: 0, y: 0, magnitude: 0 };
    const touchLook = state.touchControlsVisible ? getLookJoystickRates(state.touchState) : { yawRate: 0, pitchRate: 0 };
    const touchLookDelta = scaleTouchLookRates(touchLook, delta);
    const keyIntent = readVehicleKeyIntent(state.keys);

    const normalized = normalizeControlInput({
      throttle: keyIntent.throttle + touchMove.y,
      steer: keyIntent.steer + touchMove.x,
      dive: keyIntent.dive,
      roll: keyIntent.roll,
      brake: keyIntent.brake,
      boost: keyIntent.boost,
      pitch: 0,
      yaw: 0
    }, { source: state.touchControlsVisible ? "touch" : "keyboard" });

    return {
      ...normalized,
      sprint: state.keys.has("ShiftLeft") || state.keys.has("ShiftRight") || touchMove.magnitude >= 0.92,
      isPlaying: shell.classList.contains("is-playing"),
      overlayOpen: Boolean(actions.isAnyOverlayOpen?.()),
      pointerLocked: document.pointerLockElement === getActiveCanvas(),
      touchMove,
      lookX: lookX + touchLookDelta.lookX,
      lookY: lookY + touchLookDelta.lookY
    };
  }

  function readMovementIntent() {
    const keyboardForward = Number(state.keys.has("KeyW") || state.keys.has("ArrowUp")) - Number(state.keys.has("KeyS") || state.keys.has("ArrowDown"));
    const keyboardStrafe = Number(state.keys.has("KeyD") || state.keys.has("ArrowRight")) - Number(state.keys.has("KeyA") || state.keys.has("ArrowLeft"));
    const touch = state.touchControlsVisible ? getJoystickVector(state.touchState) : { x: 0, y: 0, magnitude: 0 };
    // semantic-input.js clampStick keeps combined keyboard + touch intent inside
    // the unit circle so diagonals never move faster than straight lines.
    const intent = clampStick(keyboardStrafe + touch.x, keyboardForward + touch.y, 0);
    return {
      forward: intent.y,
      strafe: intent.x,
      sprint: state.keys.has("ShiftLeft") || state.keys.has("ShiftRight") || touch.magnitude >= .92
    };
  }

  function updateMovement(delta) {
    if (state.world.transitioning) return;
    if (state.world.inspect?.active) {
      const rates = getLookJoystickRates(state.touchState);
      if (rates.yawRate || rates.pitchRate) {
        actions.applyInspectRotation(rates.pitchRate * delta * 57.2958, -rates.yawRate * delta * 57.2958);
      }
    } else if (state.touchControlsVisible) {
      const nextAngles = stepLookAngles(state.camera, state.touchState, delta);
      state.camera.yaw = nextAngles.yaw;
      state.camera.pitch = nextAngles.pitch;
    }
    if (state.world.inspect?.active) return;
    const intent = readMovementIntent();
    if (state.world.driving?.active) {
      actions.updateDriving(delta, intent);
      return;
    }
    const nowMs = performance.now();
    state.transitionGuard = stepTransitionGuard(state.transitionGuard, {
      mode: state.world.mode,
      position: state.camera.position
    });
    const forward = intent.forward;
    const strafe = intent.strafe;
    const speed = intent.sprint ? 8 : 4;
    const targetX = (Math.sin(state.camera.yaw) * forward + Math.cos(state.camera.yaw) * strafe) * speed;
    const targetZ = (-Math.cos(state.camera.yaw) * forward + Math.sin(state.camera.yaw) * strafe) * speed;
    const smoothing = 1 - Math.exp(-12 * delta);
    state.camera.velocity[0] += (targetX - state.camera.velocity[0]) * smoothing;
    state.camera.velocity[2] += (targetZ - state.camera.velocity[2]) * smoothing;
    const nextX = state.camera.position[0] + state.camera.velocity[0] * delta;
    const nextZ = state.camera.position[2] + state.camera.velocity[2] * delta;
    if (state.world.mode === "exterior") {
      const home = actions.crossedHomeDoor(state.camera.position[0], state.camera.position[2], nextX, nextZ);
      if (home && isTransitionAllowed(state.transitionGuard, { mode: "exterior", triggerKind: "home-enter", triggerId: home.id, position: state.camera.position }, nowMs)) {
        const progress = (home.entryPlaneX - state.camera.position[0]) / (nextX - state.camera.position[0]);
        state.camera.position[0] = home.entryPlaneX;
        state.camera.position[2] += (nextZ - state.camera.position[2]) * progress;
        actions.enterHome(home);
        return;
      }
      const portal = actions.crossedWorldPortal(state.camera.position[0], state.camera.position[2], nextX, nextZ);
      if (portal && isTransitionAllowed(state.transitionGuard, { mode: "exterior", triggerKind: "portal", triggerId: portal.id, position: state.camera.position }, nowMs)) {
        const progress = (portal.position[1] - state.camera.position[2]) / (nextZ - state.camera.position[2]);
        state.camera.position[2] = portal.position[1];
        state.camera.position[0] += (nextX - state.camera.position[0]) * progress;
        actions.transitionThroughPortal(portal);
        return;
      }
    } else if (actions.crossedHomeExit(state.camera.position[0], state.camera.position[2], nextX, nextZ)) {
      if (isTransitionAllowed(state.transitionGuard, { mode: "interior", triggerKind: "home-exit", triggerId: state.world.activeHome.id, position: state.camera.position }, nowMs)) {
        const plane = state.world.activeHome.interior.exitPlaneZ;
        const progress = (plane - state.camera.position[2]) / (nextZ - state.camera.position[2]);
        state.camera.position[2] = plane;
        state.camera.position[0] += (nextX - state.camera.position[0]) * progress;
        actions.exitHome();
        return;
      }
    }
    if (!actions.isBlocked(nextX, state.camera.position[2])) state.camera.position[0] = nextX;
    else state.camera.velocity[0] = 0;
    if (!actions.isBlocked(state.camera.position[0], nextZ)) state.camera.position[2] = nextZ;
    else state.camera.velocity[2] = 0;
  }

  function bindEvents() {
    let controlTapState = createCameraControlTapState();
    document.addEventListener("pointerlockerror", handlePointerLockBlocked);
    resumeLookButton.addEventListener("click", () => {
      if (!lockPointer()) updateResumeLook();
    });

    touchStick.addEventListener("pointerdown", event => {
      if (touchControls.hidden) return;
      event.preventDefault();
      const rect = touchStick.getBoundingClientRect();
      state.touchState = beginMovePointer(state.touchState, {
        pointerId: event.pointerId,
        originX: rect.left + rect.width / 2,
        originY: rect.top + rect.height / 2,
        x: event.clientX,
        y: event.clientY
      });
      touchStick.setPointerCapture?.(event.pointerId);
      updateTouchStickVisual();
    });

    touchStick.addEventListener("pointermove", event => {
      const result = moveTouchPointer(state.touchState, { pointerId: event.pointerId, x: event.clientX, y: event.clientY });
      state.touchState = result.state;
      updateTouchStickVisual();
    });

    touchLookStick.addEventListener("pointerdown", event => {
      if (touchControls.hidden) return;
      event.preventDefault();
      const rect = touchLookStick.getBoundingClientRect();
      state.touchState = beginLookPointer(state.touchState, {
        pointerId: event.pointerId,
        originX: rect.left + rect.width / 2,
        originY: rect.top + rect.height / 2,
        x: event.clientX,
        y: event.clientY
      });
      touchLookStick.setPointerCapture?.(event.pointerId);
      updateTouchStickVisual();
    });

    touchLookStick.addEventListener("pointermove", event => {
      const result = moveTouchPointer(state.touchState, { pointerId: event.pointerId, x: event.clientX, y: event.clientY });
      state.touchState = result.state;
      updateTouchStickVisual();
    });

    for (const element of [touchStick, touchLookStick]) {
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
        element.addEventListener(type, event => {
          state.touchState = endTouchPointer(state.touchState, event.pointerId);
          updateTouchStickVisual();
        });
      }
      element.addEventListener("contextmenu", event => event.preventDefault());
    }

    shell.addEventListener("pointerdown", event => {
      if (event.target !== canvas && event.target !== state.threeCanvas) return;
      if (actions.isAnyOverlayOpen()) return;
      if (!state.dragging && dragState.active) resetDragState();
      if (event.pointerType === "touch") {
        if (!shell.classList.contains("is-playing")) return;
        const rect = event.target.getBoundingClientRect?.() ?? null;
        const nextDrag = beginCanvasDrag(dragState, state.touchState, {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          pointerType: "touch",
          rect
        });
        if (!nextDrag.active || nextDrag === dragState) return;
        event.preventDefault();
        dragState = nextDrag;
        state.dragging = true;
        state.previousPointer = [event.clientX, event.clientY];
        try { event.target.setPointerCapture?.(event.pointerId); } catch {}
        return;
      }
      if (state.activeEngine === "three" && actions.handleThreeKeyAction?.("Click")) return;
      dragState = beginCanvasDrag(createCanvasDragState(), state.touchState, {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        pointerType: event.pointerType || "mouse"
      });
      state.dragging = dragState.active;
      state.previousPointer = [event.clientX, event.clientY];
    });
    shell.addEventListener("lostpointercapture", event => {
      dragState = endCanvasDrag(dragState, event.pointerId);
      state.dragging = dragState.active;
    });
    window.addEventListener("pointermove", event => {
      if (!state.dragging || document.pointerLockElement === getActiveCanvas()) return;
      let deltaX;
      let deltaY;
      if (!dragState.active) {
        deltaX = event.clientX - state.previousPointer[0];
        deltaY = event.clientY - state.previousPointer[1];
      } else {
        const result = moveCanvasDrag(dragState, {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY
        });
        if (!result.delta) return;
        dragState = result.state;
        deltaX = result.delta.dx;
        deltaY = result.delta.dy;
      }
      if (state.activeEngine === "three") {
        const cur = state.pendingLookDelta || [0, 0];
        state.pendingLookDelta = [cur[0] + deltaX, cur[1] + deltaY];
      } else if (state.world?.inspect?.active) actions.applyInspectRotation(-deltaY * .35, -deltaX * .35);
      else changeLook(deltaX, deltaY);
      state.previousPointer = [event.clientX, event.clientY];
    });
    window.addEventListener("pointerup", event => {
      dragState = endCanvasDrag(dragState, event?.pointerId);
      state.dragging = dragState.active;
    });
    window.addEventListener("pointercancel", event => {
      const prevActive = dragState.active;
      dragState = endCanvasDrag(dragState, event?.pointerId);
      state.dragging = dragState.active;
      if (prevActive && !dragState.active) {
        state.pendingLookDelta = [0, 0];
      }
      if (!dragState.active && !state.touchState?.move && !state.touchState?.look) {
        actions.releaseVehicleControls?.("pointercancel");
      }
    });

    document.addEventListener("pointerlockchange", () => {
      resetDragState();
      const activeCanvas = getActiveCanvas();
      if (document.pointerLockElement === activeCanvas) {
        state.hadPointerLock = true;
      } else if (state.hadPointerLock) {
        state.hadPointerLock = false;
        // Opening a panel (arcade cabinet, screening room, prop inspect, ...)
        // intentionally releases pointer lock. Only treat the exit as leaving
        // the street when no overlay claimed it first, otherwise the intro
        // titles would reappear on top of the just-opened panel.
        const overlayOpen = Boolean(actions.isAnyOverlayOpen?.());
        if (shell.classList.contains("is-playing") && !overlayOpen && !state.world?.inspect?.active) {
          actions.leaveWorld();
        } else if (actions.isCompanionOpen() && (document.activeElement === activeCanvas || document.activeElement === document.body)) {
          actions.focusCompanionRoster();
        }
      }
      updateResumeLook();
    });
    document.addEventListener("mousemove", event => {
      if (document.pointerLockElement !== getActiveCanvas()) return;
      if (state.activeEngine === "three") {
        const cur = state.pendingLookDelta || [0, 0];
        state.pendingLookDelta = [cur[0] + event.movementX, cur[1] + event.movementY];
      } else {
        changeLook(event.movementX, event.movementY);
      }
    });

    window.addEventListener("keydown", event => {
      controlTapState = stepCameraControlTapDown(controlTapState, event, event.timeStamp);
      if (!arcadePanel.hidden) {
        actions.handleArcadeKey(event);
        return;
      }
      if (actions.isSliceOfLifeOverlayOpen?.()) {
      actions.handleSliceOfLifeKeyDown?.(event);
      return;
    }
    if (actions.isExtensionOverlayOpen?.()) {
        actions.handleExtensionKeyDown?.(event);
        return;
      }
      if (dom.theaterPanel?.hidden === false) {
        actions.handleTheaterKey?.(event);
        return;
      }
      if (event.code === "Escape") {
        if (actions.isPhotoMode?.()) {
          actions.setPhotoMode(false);
          actions.showInteractionMessage?.("Photo mode OFF.");
          return;
        }
        actions.handleEscape();
        return;
      }
      if (isTypingTarget(event.target)) return;
      if (!newspaperPanel.hidden || !storefrontPanel.hidden) return;
      if (event.code === "KeyM" && event.shiftKey) {
        if (!event.repeat) {
          event.preventDefault();
          actions.toggleBrooklynAudio?.();
        }
        return;
      }
      if (event.code === "KeyU") {
        if (!event.repeat) {
          event.preventDefault();
          actions.toggleBrooklynAudio?.();
        }
        return;
      }
      if (event.code === "KeyM") {
        if (!event.repeat) {
          event.preventDefault();
          actions.toggleMenu();
        }
        return;
      }
      if (event.code === "KeyC") {
        if (!event.repeat) {
          event.preventDefault();
          if (actions.isMenuOpen()) actions.openCompanionFromMenu();
          else actions.toggleCompanion();
        }
        return;
      }
      if (event.code === "KeyH") {
        if (!event.repeat) {
          event.preventDefault();
          if (state.world?.driving?.active) {
            actions.playCarHorn?.();
          } else {
            actions.toggleHudVisibility();
          }
        }
        return;
      }
      if (actions.handleExtensionKeyDown?.(event)) {
        return;
      }
      if (event.code === "KeyR" && !event.repeat && state.world?.driving?.active) {
        event.preventDefault();
        actions.cycleCarRadio?.();
        return;
      }
      if (actions.isCompanionOpen() || actions.isMenuOpen()) return;
      if (event.code === "KeyE" && !event.repeat) {
        const currentInteraction = actions.getCurrentInteraction();
        if (!currentInteraction) return;
        event.preventDefault();
        currentInteraction.onTrigger();
        return;
      }
      if (state.activeEngine === "three" && !event.repeat && (event.code === "Space" || event.code === "Enter")) {
        if (actions.handleThreeKeyAction?.(event.code)) {
          event.preventDefault();
          return;
        }
      }
      if (event.code === "KeyP" && !event.repeat && state.activeEngine === "three") {
        event.preventDefault();
        actions.togglePhotoMode?.();
        return;
      }
      if (state.activeEngine === "three" && !event.repeat && ["KeyV", "KeyG", "KeyL", "KeyI"].includes(event.code)) {
        event.preventDefault();
        actions.handleThreeKeyAction?.(event.code);
        return;
      }
      if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight"].includes(event.code) ||
        (state.activeEngine === "three" && ["Space", "KeyQ", "KeyR", "KeyF", "KeyX", "ControlLeft"].includes(event.code))) {
        event.preventDefault();
        state.keys.add(event.code);
      }
    });
    window.addEventListener("keyup", event => {
      state.keys.delete(event.code);
      const tap = stepCameraControlTapUp(controlTapState, event, event.timeStamp);
      controlTapState = tap.state;
      if (!tap.toggle) return;
      if (state.activeEngine !== "three") return;
      if (isTypingTarget(event.target) || !arcadePanel.hidden || !newspaperPanel.hidden || !storefrontPanel.hidden) return;
      if (actions.isAnyOverlayOpen?.() || actions.isMenuOpen?.() || actions.isCompanionOpen?.()) return;
      actions.handleThreeKeyAction?.("KeyV");
    });
    window.addEventListener("blur", () => {
      controlTapState = createCameraControlTapState();
      state.keys.clear();
      state.pendingLookDelta = [0, 0];
      resetTouchState();
      actions.releaseVehicleControls?.("blur");
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) return;
      controlTapState = createCameraControlTapState();
      state.keys.clear();
      state.pendingLookDelta = [0, 0];
      resetTouchState();
      actions.releaseVehicleControls?.("visibilitychange");
    });
    window.addEventListener("resize", () => {
      if (typeof renderer?.resize === "function") {
        renderer.resize();
        return;
      }
      if (state.activeEngine === "three") state.threeEngine?.resize();
      else if (renderer?.isSupported?.()) renderer.resizeCanvas();
    });

    enterButton.addEventListener("click", async () => {
      if (actions.isMenuOpen()) actions.closeMenu({ restoreFocus: false, relock: false });
      if (actions.isCompanionOpen()) actions.closeCompanion(false);
      shell.classList.add("is-playing");
      welcomeCard.classList.add("is-hidden");
      const activeCanvas = getActiveCanvas();
      activeCanvas.focus();
      if (state.touchMode) {
        syncTouchControls();
        return;
      }
      if (!document.pointerLockElement && activeCanvas.requestPointerLock) {
        try {
          await activeCanvas.requestPointerLock();
        } catch (error) {
          actions.showInteractionMessage("Pointer lock is unavailable - drag the canvas to look around.");
          console.warn("Pointer lock is unavailable; drag the canvas to look around.", error);
        }
      } else if (!activeCanvas.requestPointerLock) {
        actions.showInteractionMessage("Pointer lock is unavailable - drag the canvas to look around.");
      }
    });

    coarsePointerQuery?.addEventListener?.("change", () => {
      detectTouchMode();
      updateResumeLook();
      syncTouchControls();
    });
  }

  return {
    lockPointer,
    updateResumeLook,
    detectTouchMode,
    resetTouchState,
    syncTouchControls,
    readThreeControlIntent,
    updateMovement,
    bindEvents
  };
}
