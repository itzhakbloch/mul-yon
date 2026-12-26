// Lightweight world extension seam for optional plug-in activities/overlays.
// Keeps core Mul-Yon free of hardcoded mission checklists or arcade modal wiring
// while allowing downstream editions to attach features cleanly via lifecycle hooks.
// Pure, Node-runnable, zero external URLs, zero innerHTML, zero Hebrew.

export const WORLD_EXTENSIONS_VERSION = 1;

/**
 * Create an isolated registry for optional world extensions.
 * Each extension has `{ id, init?, onInteract?, onKeyDown?, onTick?, getExtraPrompts?, setPhotoMode?, isOverlayOpen?, reset?, dispose? }`.
 */
export function createWorldExtensionRegistry({ onError = null } = {}) {
  const extensions = new Map();
  let initialized = false;
  let lastContext = null;

  function reportError(extId, hook, error) {
    if (typeof onError === "function") {
      try { onError({ extensionId: extId, hook, error }); } catch {}
    }
  }

  function registerWorldExtension(ext) {
    if (!ext || typeof ext !== "object" || typeof ext.id !== "string" || !ext.id.trim()) {
      throw new Error("World extension requires a non-empty string id.");
    }
    const id = ext.id.trim();
    if (extensions.has(id)) {
      throw new Error(`World extension "${id}" is already registered.`);
    }
    extensions.set(id, ext);
    if (initialized && typeof ext.init === "function") {
      try { ext.init(lastContext); } catch (err) { reportError(id, "init", err); }
    }
    return () => unregisterWorldExtension(id);
  }

  function unregisterWorldExtension(id) {
    const ext = extensions.get(id);
    if (!ext) return false;
    extensions.delete(id);
    if (typeof ext.dispose === "function") {
      try { ext.dispose(); } catch (err) { reportError(id, "dispose", err); }
    }
    return true;
  }

  function initAll(ctx = {}) {
    initialized = true;
    lastContext = ctx;
    for (const [id, ext] of extensions) {
      if (typeof ext.init === "function") {
        try { ext.init(ctx); } catch (err) { reportError(id, "init", err); }
      }
    }
  }

  function onInteract(event = {}) {
    let handled = false;
    for (const [id, ext] of extensions) {
      if (typeof ext.onInteract === "function") {
        try {
          if (ext.onInteract(event) === true) handled = true;
        } catch (err) { reportError(id, "onInteract", err); }
      }
    }
    return handled;
  }

  function onKeyDown(event) {
    for (const [id, ext] of extensions) {
      if (typeof ext.onKeyDown === "function") {
        try {
          if (ext.onKeyDown(event) === true) return true;
        } catch (err) { reportError(id, "onKeyDown", err); }
      }
    }
    return false;
  }

  function onTick(dt, ctx = {}) {
    for (const [id, ext] of extensions) {
      if (typeof ext.onTick === "function") {
        try { ext.onTick(dt, ctx); } catch (err) { reportError(id, "onTick", err); }
      }
    }
  }

  function getExtraPrompts(ctx = {}) {
    const out = [];
    for (const [id, ext] of extensions) {
      if (typeof ext.getExtraPrompts === "function") {
        try {
          const list = ext.getExtraPrompts(ctx);
          if (Array.isArray(list)) {
            for (const item of list) {
              if (item && typeof item.id === "string" && typeof item.label === "string") {
                out.push(item);
              }
            }
          }
        } catch (err) { reportError(id, "getExtraPrompts", err); }
      }
    }
    return out;
  }

  function setPhotoMode(flag) {
    const active = Boolean(flag);
    for (const [id, ext] of extensions) {
      if (typeof ext.setPhotoMode === "function") {
        try { ext.setPhotoMode(active); } catch (err) { reportError(id, "setPhotoMode", err); }
      }
    }
  }

  function isAnyOverlayOpen() {
    for (const [id, ext] of extensions) {
      if (typeof ext.isOverlayOpen === "function") {
        try {
          if (ext.isOverlayOpen() === true) return true;
        } catch (err) { reportError(id, "isOverlayOpen", err); }
      }
    }
    return false;
  }

  function resetAll() {
    for (const [id, ext] of extensions) {
      if (typeof ext.reset === "function") {
        try { ext.reset(); } catch (err) { reportError(id, "reset", err); }
      }
    }
  }

  function disposeAll() {
    for (const [id, ext] of extensions) {
      if (typeof ext.dispose === "function") {
        try { ext.dispose(); } catch (err) { reportError(id, "dispose", err); }
      }
    }
    extensions.clear();
    initialized = false;
    lastContext = null;
  }

  return {
    version: WORLD_EXTENSIONS_VERSION,
    registerWorldExtension,
    unregisterWorldExtension,
    listExtensions: () => [...extensions.keys()],
    hasExtension: id => extensions.has(id),
    initAll,
    onInteract,
    onKeyDown,
    onTick,
    getExtraPrompts,
    setPhotoMode,
    isAnyOverlayOpen,
    resetAll,
    disposeAll
  };
}
