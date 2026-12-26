// Drop-in WorldPackage entry for `fantasy-454` (Twilight Floating Sanctuary).
// Zero edits to core/, app.js, or three-engine.js required!
import { createFantasySceneAdapter } from "./src/fantasy-scene.js";

export function createWorldPackage(ctx = {}) {
  let adapter = null;
  let mounted = false;

  const pkg = {
    id: "fantasy-454",
    realm: "fiction",
    get scene() { return adapter?.scene ?? null; },
    get camera() { return adapter?.camera ?? null; },
    mount(mountCtx = {}) {
      if (!adapter) {
        adapter = createFantasySceneAdapter({
          THREE: mountCtx.THREE ?? ctx.THREE,
          data: mountCtx.data ?? ctx.data ?? {},
          reducedMotion: mountCtx.reducedMotion ?? ctx.reducedMotion ?? false,
          actions: mountCtx.actions ?? ctx.actions ?? {}
        });
      }
      mounted = true;
      return adapter.getDiagnostics();
    },
    update(delta, time, controlInput) {
      adapter?.update?.(delta, time, controlInput);
    },
    beforeRender(renderer) {
      adapter?.beforeRender?.(renderer);
    },
    handleInteract(event) {
      if (event?.kind === "portal") return pkg.triggerPortal(event.portalId);
      return false;
    },
    onKeyDown: () => false,
    handleKeyAction: code => adapter ? adapter.handleKeyAction(code) : false,
    handleEscape: () => false,
    isOverlayOpen: () => false,
    closeOverlays: () => {},
    getHudState: () => ({
      worldId: "fantasy-454",
      mode: "exterior",
      overlayOpen: false,
      soundMuted: adapter?.chimePad?.isMuted?.() ?? false
    }),
    getAudioControls: () => ({
      unlock: () => adapter?.chimePad?.unlock?.(),
      isMuted: () => Boolean(adapter?.chimePad?.isMuted?.()),
      toggleMute: () => Boolean(adapter?.chimePad?.toggleMute?.()),
      setMuted: flag => adapter?.chimePad?.setMuted?.(flag),
      dispose: () => adapter?.chimePad?.dispose?.()
    }),
    getNearbyPrompt: () => adapter?.getNearbyPrompt?.() ?? null,
    getTelemetryText: () => adapter?.getTelemetryText?.() ?? "",
    triggerPortal: portalId => adapter?.triggerPortal?.(portalId) ?? false,
    setReducedMotion: flag => adapter?.setReducedMotion?.(flag),
    setQualityKnobs: knobs => adapter?.setQualityKnobs?.(knobs),
    getStreamStats: () => null,
    getDiagnostics: () => adapter?.getDiagnostics?.() ?? {},
    getLiveState: () => adapter?.getLiveState?.() ?? null,
    setQaState: opts => adapter?.setQaState?.(opts) ?? null,
    unmount() {
      mounted = false;
      adapter?.chimePad?.setMuted?.(true);
    },
    dispose() {
      mounted = false;
      try { adapter?.dispose?.(); } catch {}
      adapter = null;
    }
  };

  if (ctx.data && ctx.THREE) pkg.mount(ctx);
  return pkg;
}
