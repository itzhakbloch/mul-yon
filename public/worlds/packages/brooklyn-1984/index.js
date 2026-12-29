// Thin WorldPackage entry for Brooklyn 1984 (M30a wrapper; full files move here in M30b).
// Mounts and disposes Brooklyn-specific audio, ledger modal, vinyl browser, and radio toast
// strictly through the active world package lifecycle instead of static imports in app.js.
// Zero external URLs, zero Hebrew.

import { createBrooklynSceneAdapter } from "./src/scene/brooklyn-scene-adapter.js";
import { createBrooklynAudioEngine } from "./src/audio/brooklyn-audio.js";
import { createBrooklynLedgerModal } from "./src/ui/brooklyn-ledger-modal.js";
import { createBrooklynVinylBrowser } from "./src/ui/brooklyn-vinyl-browser.js";
import { createBrooklynRadioToast } from "./src/ui/brooklyn-radio-toast.js";

export function createWorldPackage(ctx = {}) {
  let adapter = null;
  let brooklynAudio = null;
  let ledgerModal = null;
  let vinylBrowser = null;
  let radioToast = null;
  let mounted = false;

  const actions = ctx.actions || {};
  const stateRef = ctx.stateRef || null;

  function ensureShellServices() {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    if (!brooklynAudio) {
      brooklynAudio = createBrooklynAudioEngine({ coarsePointer: Boolean(ctx.coarsePointer) });
    }
    if (!radioToast) {
      radioToast = createBrooklynRadioToast({ durationMs: 2500 });
    }
    if (!ledgerModal) {
      ledgerModal = createBrooklynLedgerModal({
        onClose: () => { stateRef?.keys?.clear?.(); }
      });
    }
    if (!vinylBrowser) {
      vinylBrowser = createBrooklynVinylBrowser({
        onSpinTrack: sleeve => {
          brooklynAudio?.unlock?.();
          const st = brooklynAudio?.setRadioStation?.(sleeve.stationId, [11.42, 1.0, -7.0]);
          if (st) radioToast?.show?.(st.id, stateRef?.world?.clockHour ?? 10);
          actions.showInteractionMessage?.(`Now spinning: ${sleeve.title} — ${sleeve.artist}`);
        },
        onClose: () => { stateRef?.keys?.clear?.(); }
      });
    }
  }

  function buildAdapter(loadCtx = {}) {
    return createBrooklynSceneAdapter({
      THREE: loadCtx.THREE ?? ctx.THREE,
      CANNON: loadCtx.CANNON ?? ctx.CANNON,
      GLTFLoader: loadCtx.GLTFLoader ?? ctx.GLTFLoader,
      HDRLoader: loadCtx.HDRLoader ?? ctx.HDRLoader,
      Sky: loadCtx.Sky ?? ctx.Sky,
      SkeletonUtils: loadCtx.SkeletonUtils ?? ctx.SkeletonUtils,
      renderer: loadCtx.renderer ?? ctx.renderer,
      data: loadCtx.data ?? ctx.data,
      siblingData: loadCtx.siblingData ?? ctx.siblingData ?? null,
      reducedMotion: loadCtx.reducedMotion ?? ctx.reducedMotion ?? false,
      coarsePointer: loadCtx.coarsePointer ?? ctx.coarsePointer ?? false,
      qualityTier: loadCtx.qualityTier ?? ctx.qualityTier ?? null,
      initialPose: loadCtx.initialPose ?? ctx.initialPose ?? null,
      stateRef: loadCtx.stateRef ?? stateRef,
      domRefs: loadCtx.domRefs ?? ctx.domRefs ?? null,
      actions: loadCtx.actions ?? actions
    });
  }

  function getAudioControls() {
    return {
      engine: brooklynAudio,
      unlock: onConfirmed => brooklynAudio?.unlock?.(onConfirmed),
      getContextState: () => brooklynAudio?.getContextState?.() ?? "closed",
      isRunning: () => Boolean(brooklynAudio?.isContextRunning?.()),
      isMuted: () => Boolean(brooklynAudio?.isMuted?.()),
      toggleMute: () => {
        brooklynAudio?.unlock?.();
        const muted = Boolean(brooklynAudio?.toggleMute?.());
        actions.showInteractionMessage?.(muted ? "Brooklyn soundscape muted (U to unmute)." : "Brooklyn soundscape active (U to mute).");
        return muted;
      },
      playCarHorn: () => {
        brooklynAudio?.unlock?.();
        const ok = Boolean(brooklynAudio?.playCarHorn?.());
        if (ok) actions.showInteractionMessage?.("Honk! Honk!");
        return ok;
      },
      cycleRadio: () => {
        brooklynAudio?.unlock?.();
        const st = brooklynAudio?.cycleRadioStation?.();
        if (st) radioToast?.show?.(st.id, stateRef?.world?.clockHour ?? 10);
        return st || null;
      },
      toggleMusicProp: (_anchor, buildingId) => {
        brooklynAudio?.unlock?.();
        const origin = buildingId === "marina-diner" ? [11.4, 1.0, 0.96] : [11.42, 1.0, -7.0];
        const station = brooklynAudio?.cycleRadioStation?.(origin);
        if (!station || station.id === "off") return "You switch the music off. The room settles into quiet hum.";
        return buildingId === "marina-diner"
          ? `Jukebox tuned to ${station.label} inside Marina Diner.`
          : `Needle & Groove playing ${station.label} on vinyl.`;
      },
      setMusicPlaying: flag => brooklynAudio?.setMusicPlaying?.(Boolean(flag)),
      dispose: () => brooklynAudio?.dispose?.()
    };
  }

  const pkg = {
    id: "brooklyn-1984",
    realm: "era",
    get scene() { return adapter?.scene ?? null; },
    get camera() { return adapter?.camera ?? null; },
    mount(mountCtx = {}) {
      ensureShellServices();
      if (!adapter) adapter = buildAdapter(mountCtx);
      mounted = true;
      return adapter.getDiagnostics?.() ?? null;
    },
    update(delta, time, controlInput) {
      if (!adapter) return;
      adapter.update?.(delta, time, controlInput);
    },
    beforeRender(renderer) {
      adapter?.beforeRender?.(renderer);
    },
    handleInteract(event) {
      if (event?.kind === "ledger") return pkg.openLedger(event.page);
      if (event?.kind === "vinyl") return pkg.openVinylBrowser(event.index);
      return false;
    },
    onKeyDown(event) {
      if (ledgerModal?.handleKeyDown?.(event)) return true;
      if (vinylBrowser?.handleKeyDown?.(event)) return true;
      return false;
    },
    handleKeyAction(code) {
      return adapter ? Boolean(adapter.handleKeyAction?.(code)) : false;
    },
    handleEscape() {
      if (ledgerModal?.isOpen?.()) { ledgerModal.close(true); return true; }
      if (vinylBrowser?.isOpen?.()) { vinylBrowser.close(true); return true; }
      return adapter && typeof adapter.handleEscape === "function" ? adapter.handleEscape() : false;
    },
    openLedger(page = 1) {
      ensureShellServices();
      if (typeof document !== "undefined" && document.pointerLockElement) document.exitPointerLock?.();
      stateRef?.keys?.clear?.();
      return ledgerModal?.show?.(page) ?? false;
    },
    closeLedger(restoreFocus = true) {
      return ledgerModal?.close?.(restoreFocus) ?? false;
    },
    openVinylBrowser(idx = 0) {
      ensureShellServices();
      if (typeof document !== "undefined" && document.pointerLockElement) document.exitPointerLock?.();
      stateRef?.keys?.clear?.();
      return vinylBrowser?.show?.(idx) ?? false;
    },
    closeVinylBrowser(restoreFocus = true) {
      return vinylBrowser?.close?.(restoreFocus) ?? false;
    },
    isOverlayOpen() {
      return Boolean(ledgerModal?.isOpen?.() || vinylBrowser?.isOpen?.());
    },
    closeOverlays(restoreFocus = false) {
      radioToast?.hide?.();
      ledgerModal?.close?.(restoreFocus);
      vinylBrowser?.close?.(restoreFocus);
      brooklynAudio?.setMusicPlaying?.(false);
    },
    getHudState() {
      const diag = adapter?.getDiagnostics?.() || {};
      return {
        worldId: "brooklyn-1984",
        mode: diag.mode || "exterior",
        cameraMode: diag.cameraMode || "third-person",
        overlayOpen: pkg.isOverlayOpen(),
        soundMuted: Boolean(brooklynAudio?.isMuted?.())
      };
    },
    getAudioControls,
    getNearbyPrompt: () => adapter?.getNearbyPrompt?.() ?? null,
    getTelemetryText: () => adapter?.getTelemetryText?.() ?? "",
    triggerPortal: portalId => adapter?.triggerPortal?.(portalId) ?? false,
    triggerBoardingCutscene: kind => adapter?.triggerBoardingCutscene?.(kind) ?? { ok: false, reason: "Unavailable" },
    skipBoardingCutscene: () => adapter?.skipBoardingCutscene?.() ?? false,
    setReducedMotion: flag => adapter?.setReducedMotion?.(flag),
    setQualityKnobs: knobs => adapter?.setQualityKnobs?.(knobs),
    getStreamStats: () => adapter?.getStreamStats?.() ?? null,
    getDiagnostics: () => adapter?.getDiagnostics?.() ?? {},
    getLiveState: () => adapter?.getLiveState?.() ?? null,
    setQaState: opts => adapter?.setQaState?.(opts) ?? null,
    unmount() {
      if (!mounted) return;
      pkg.closeOverlays(false);
      mounted = false;
    },
    dispose() {
      pkg.unmount();
      try { adapter?.dispose?.(); } catch {}
      adapter = null;
      try { brooklynAudio?.dispose?.(); } catch {}
      brooklynAudio = null;
      ledgerModal = null;
      vinylBrowser = null;
      radioToast = null;
    }
  };

  if (ctx.data && ctx.THREE) {
    pkg.mount(ctx);
  }
  return pkg;
}
