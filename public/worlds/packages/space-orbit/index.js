// Thin WorldPackage entry for Earth-Moon Solar Orbit (M30a wrapper; full files move here in M30b).
import { createSpaceSceneAdapter } from "../../src/three/space-scene-adapter.js";

export function createWorldPackage(ctx = {}) {
  let adapter = null;
  let mounted = false;

  const pkg = {
    id: "space-orbit",
    realm: "real-world",
    get scene() { return adapter?.scene ?? null; },
    get camera() { return adapter?.camera ?? null; },
    mount(mountCtx = {}) {
      if (!adapter) {
        adapter = createSpaceSceneAdapter({
          THREE: mountCtx.THREE ?? ctx.THREE,
          renderer: mountCtx.renderer ?? ctx.renderer,
          data: mountCtx.data ?? ctx.data,
          reducedMotion: mountCtx.reducedMotion ?? ctx.reducedMotion ?? false,
          actions: mountCtx.actions ?? ctx.actions ?? {},
          portalPolicy: mountCtx.portalPolicy ?? ctx.portalPolicy ?? null
        });
      }
      mounted = true;
      return adapter.getDiagnostics?.() ?? null;
    },
    update(delta, time, controlInput) {
      adapter?.update?.(delta, time, controlInput);
    },
    beforeRender(renderer) {
      adapter?.beforeRender?.(renderer);
    },
    handleInteract: () => false,
    onKeyDown: () => false,
    handleKeyAction: code => adapter ? Boolean(adapter.handleKeyAction?.(code)) : false,
    handleEscape: () => adapter?.handleEscape?.() ?? false,
    isOverlayOpen: () => false,
    closeOverlays: () => {},
    getHudState: () => ({ worldId: "space-orbit", mode: "exterior", overlayOpen: false }),
    getAudioControls: () => null,
    getNearbyPrompt: () => adapter?.getNearbyPrompt?.() ?? null,
    getTelemetryText: () => adapter?.getTelemetryText?.() ?? "",
    triggerPortal: portalId => adapter?.triggerPortal?.(portalId) ?? false,
    setReducedMotion: flag => adapter?.setReducedMotion?.(flag),
    setQualityKnobs: knobs => adapter?.setQualityKnobs?.(knobs),
    getStreamStats: () => adapter?.getStreamStats?.() ?? null,
    getDiagnostics: () => adapter?.getDiagnostics?.() ?? {},
    getLiveState: () => adapter?.getLiveState?.() ?? null,
    setQaState: opts => adapter?.setQaState?.(opts) ?? null,
    unmount() { mounted = false; },
    dispose() {
      mounted = false;
      try { adapter?.dispose?.(); } catch {}
      adapter = null;
    }
  };

  if (ctx.data && ctx.THREE) pkg.mount(ctx);
  return pkg;
}
