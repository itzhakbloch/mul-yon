import {
  createArcadeSession,
  exitArcadeSession,
  getArcadeSessionLeaderboard,
  getWorldArcadeRegistry,
  pauseArcadeSession,
  queueArcadeDirection,
  restartArcadeSession,
  resumeArcadeSession,
  startArcadeSession,
  stepArcadeSession
} from "../arcade-session.js";
import { getArcadeCabinet, parseArcadeScoreStore, serializeArcadeScoreStore } from "../arcade-cabinets.js";

const ARCADE_STORE_KEY = "mulyon.arcade.store.v1";

const ARCADE_DIRECTION_KEYS = Object.freeze({
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right"
});

export function createArcadePanelController({
  dom,
  state,
  moduleRegistry,
  getModuleContext,
  getBrowserStorage,
  actions
}) {
  const {
    arcadePanel,
    arcadeCanvas,
    arcadeClose,
    arcadeStatus,
    arcadeScore,
    arcadeBalance,
    arcadeLeaderboard,
    arcadePause,
    arcadeRestart,
    newspaperPanel,
    storefrontPanel
  } = dom;
  const arcadeContext = arcadeCanvas.getContext("2d");

  let arcadeSession = null;
  let arcadeDirty = false;
  let arcadeReturnFocus = null;

  function loadArcadeStore() {
    try {
      return parseArcadeScoreStore(getBrowserStorage()?.getItem(ARCADE_STORE_KEY) ?? "");
    } catch {
      return parseArcadeScoreStore("");
    }
  }

  function saveArcadeStore(store) {
    const storage = getBrowserStorage();
    if (!storage) return;
    try {
      storage.setItem(ARCADE_STORE_KEY, serializeArcadeScoreStore(store));
    } catch {
      // Quota or blocked storage must never stop the cabinet from playing.
    }
  }

  function getNearbyArcadeCabinet() {
    if (!state.world?.activeHome?.interior) return null;
    for (const furnishing of state.world.activeHome.interior.furnishings || []) {
      if (furnishing.type !== "arcade-cabinet") continue;
      const distance = Math.hypot(
        state.camera.position[0] - furnishing.position[0],
        state.camera.position[2] - furnishing.position[2]
      );
      if (distance > 2.2) continue;
      const cabinet = getArcadeCabinet(getWorldArcadeRegistry(), furnishing.cabinetId || "grid-viper");
      if (cabinet) return cabinet;
    }
    return null;
  }

  function drawArcadeCanvas() {
    const width = arcadeCanvas.width;
    const height = arcadeCanvas.height;
    arcadeContext.fillStyle = "#0c1012";
    arcadeContext.fillRect(0, 0, width, height);
    arcadeContext.font = "16px 'DM Mono', Consolas, monospace";
    arcadeContext.textAlign = "center";
    const game = arcadeSession?.game;
    if (!game) {
      arcadeContext.fillStyle = "#5e7a6d";
      arcadeContext.fillText("INSERT TOKEN", width / 2, height / 2);
      return;
    }
    const cell = Math.max(6, Math.floor(Math.min((width - 48) / game.grid.width, (height - 96) / game.grid.height)));
    const originX = Math.floor((width - cell * game.grid.width) / 2);
    const originY = 52;
    arcadeContext.fillStyle = "#10181a";
    arcadeContext.fillRect(originX, originY, cell * game.grid.width, cell * game.grid.height);
    arcadeContext.strokeStyle = "#1d2a26";
    arcadeContext.lineWidth = 1;
    arcadeContext.strokeRect(originX - .5, originY - .5, cell * game.grid.width + 1, cell * game.grid.height + 1);
    if (game.food) {
      arcadeContext.fillStyle = "#e9b96e";
      arcadeContext.fillRect(originX + game.food.x * cell + 2, originY + game.food.y * cell + 2, cell - 4, cell - 4);
    }
    game.snake.forEach((segment, index) => {
      arcadeContext.fillStyle = index === 0 ? "#b8f0d8" : index % 2 ? "#5fa77f" : "#7bc79a";
      arcadeContext.fillRect(originX + segment.x * cell + 1, originY + segment.y * cell + 1, cell - 2, cell - 2);
    });
    arcadeContext.textAlign = "left";
    arcadeContext.fillStyle = "#9de3d0";
    arcadeContext.fillText(`SCORE ${game.score}`, 16, 24);
    arcadeContext.textAlign = "right";
    arcadeContext.fillStyle = "#8fb3a1";
    arcadeContext.fillText(game.status.toUpperCase(), width - 16, 24);
    if (game.status !== "running") {
      arcadeContext.fillStyle = "#0c1012cc";
      arcadeContext.fillRect(0, originY + cell * game.grid.height / 2 - 26, width, 52);
      arcadeContext.textAlign = "center";
      arcadeContext.fillStyle = "#e9d9a8";
      arcadeContext.fillText(
        game.status === "paused" ? "PAUSED" : game.status === "won" ? "BOARD CLEARED" : "GAME OVER",
        width / 2,
        originY + cell * game.grid.height / 2 + 6
      );
    }
  }

  function renderArcadePanel() {
    if (!arcadeSession) return;
    arcadeStatus.textContent = arcadeSession.message;
    arcadeBalance.textContent = `${arcadeSession.store.tokenBalance} token(s)`;
    arcadeScore.textContent = arcadeSession.game ? `SCORE ${arcadeSession.game.score}` : "";
    arcadePause.textContent = arcadeSession.status === "paused" ? "Resume" : "Pause";
    const board = getArcadeSessionLeaderboard(arcadeSession);
    arcadeLeaderboard.textContent = board.length
      ? `TOP SCORES · ${board.map((entry, index) => `${index + 1}. ${entry.initials} ${entry.score}`).join(" · ")}`
      : "TOP SCORES · none yet";
    drawArcadeCanvas();
  }

  function openArcadeCabinet(cabinetId) {
    if (state.world?.inspect?.active) actions.endPropInspect();
    if (actions.isMenuOpen()) actions.closeMenu({ restoreFocus: false, relock: false });
    if (actions.isCompanionOpen()) actions.closeCompanion(false);
    if (!newspaperPanel.hidden) actions.closeNewspaper(false);
    if (!storefrontPanel.hidden) actions.closeStorefrontCard(false);
    arcadeSession = createArcadeSession({
      cabinetId,
      registry: getWorldArcadeRegistry(),
      store: loadArcadeStore()
    });
    const started = startArcadeSession(arcadeSession, { atMs: Date.now() });
    if (started.ok) {
      arcadeSession = started.session;
      saveArcadeStore(arcadeSession.store);
    } else {
      arcadeSession = { ...arcadeSession, message: started.error };
    }
    arcadePanel.hidden = false;
    moduleRegistry.notifyOverlayOpen("arcade", getModuleContext());
    state.keys.clear();
    state.dragging = false;
    // Claim the overlay and capture focus BEFORE releasing pointer lock: the
    // async pointerlockchange handler must see the open arcade dialog and keep
    // the street session (intro hidden) instead of pausing back to the titles.
    arcadeReturnFocus = document.activeElement;
    document.exitPointerLock?.();
    arcadeDirty = true;
    renderArcadePanel();
    arcadeCanvas.focus();
  }

  function closeArcadePanel() {
    if (arcadePanel.hidden) return;
    if (arcadeSession) {
      const exited = exitArcadeSession(arcadeSession);
      if (exited.ok) {
        arcadeSession = exited.session;
        saveArcadeStore(arcadeSession.store);
      }
    }
    arcadePanel.hidden = true;
    moduleRegistry.notifyOverlayClose("arcade", getModuleContext());
    const returnTarget = arcadeReturnFocus instanceof HTMLElement && arcadeReturnFocus.isConnected && arcadeReturnFocus !== document.body
      ? arcadeReturnFocus
      : null;
    arcadeReturnFocus = null;
    returnTarget?.focus();
  }

  function toggleArcadePause() {
    if (!arcadeSession) return;
    const result = arcadeSession.status === "paused"
      ? resumeArcadeSession(arcadeSession)
      : pauseArcadeSession(arcadeSession);
    if (!result.ok) return;
    arcadeSession = result.session;
    renderArcadePanel();
  }

  function restartArcade() {
    if (!arcadeSession) return;
    const result = restartArcadeSession(arcadeSession, { atMs: Date.now() });
    if (!result.ok) {
      arcadeStatus.textContent = result.error;
      return;
    }
    arcadeSession = result.session;
    saveArcadeStore(arcadeSession.store);
    renderArcadePanel();
    arcadeCanvas.focus();
  }

  function queueArcadeFromInput(direction) {
    if (!arcadeSession) return;
    const result = queueArcadeDirection(arcadeSession, direction);
    if (!result.ok) return;
    arcadeSession = result.session;
    arcadeDirty = true;
  }

  function handleArcadeKey(event) {
    if (event.code === "Escape") {
      event.preventDefault();
      closeArcadePanel();
      return;
    }
    if (event.code === "KeyP" || event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) toggleArcadePause();
      return;
    }
    if (event.code === "KeyR") {
      event.preventDefault();
      if (!event.repeat) restartArcade();
      return;
    }
    const direction = ARCADE_DIRECTION_KEYS[event.code];
    if (direction) {
      event.preventDefault();
      queueArcadeFromInput(direction);
    }
  }

  function updateArcade(delta) {
    if (arcadePanel.hidden || !arcadeSession || arcadeSession.status !== "playing") return;
    const result = stepArcadeSession(arcadeSession, delta * 1000);
    if (!result.ok) return;
    arcadeSession = result.session;
    if (result.steps > 0) arcadeDirty = true;
    if (result.code === "finished") saveArcadeStore(arcadeSession.store);
    if (arcadeDirty) {
      renderArcadePanel();
      arcadeDirty = false;
    }
  }

  function bindEvents() {
    arcadeClose.addEventListener("click", () => closeArcadePanel());
    arcadePause.addEventListener("click", () => toggleArcadePause());
    arcadeRestart.addEventListener("click", () => restartArcade());
    for (const button of document.querySelectorAll("[data-arcade-direction]")) {
      button.addEventListener("click", () => queueArcadeFromInput(button.dataset.arcadeDirection));
    }
  }

  return {
    getNearbyArcadeCabinet,
    openArcadeCabinet,
    closeArcadePanel,
    handleArcadeKey,
    updateArcade,
    bindEvents
  };
}
