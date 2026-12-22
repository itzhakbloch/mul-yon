// Thin Three.js bridge for createAssetStreamScheduler.
// Swaps visibility only after a new stage finishes committing (no blank flicker),
// pre-uploads textures when renderer.initTexture is available, and disposes
// backing GPU resources via disposal.js once refCount hits zero.

import { detectDeviceTier, estimateObjectVramBytes } from "./asset-budget.js";
import { createAssetStreamScheduler, STREAM_STAGES } from "./asset-stream-scheduler.js";
import { disposeObject3D, TEXTURE_MATERIAL_KEYS } from "./disposal.js";

function preUploadTextures(renderer, root) {
  if (!renderer || typeof renderer.initTexture !== "function" || !root) return;
  const seen = new Set();
  const visit = node => {
    if (!node || typeof node !== "object") return;
    const materials = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
    for (const mat of materials) {
      if (!mat || typeof mat !== "object") continue;
      for (const prop of TEXTURE_MATERIAL_KEYS) {
        const tex = mat[prop];
        if (!tex || typeof tex !== "object" || seen.has(tex)) continue;
        seen.add(tex);
        try {
          renderer.initTexture(tex);
        } catch {
          // Non-fatal pre-upload hint.
        }
      }
    }
  };
  if (typeof root.traverse === "function") {
    root.traverse(visit);
  } else {
    visit(root);
  }
}

function attachToParent(parent, child) {
  if (!parent || !child) return;
  if (typeof parent.add === "function") {
    parent.add(child);
  } else if (Array.isArray(parent.children)) {
    parent.children.push(child);
  }
}

function detachFromParent(parent, child) {
  if (!parent || !child) return;
  if (typeof parent.remove === "function") {
    parent.remove(child);
  } else if (Array.isArray(parent.children)) {
    const idx = parent.children.indexOf(child);
    if (idx !== -1) parent.children.splice(idx, 1);
  }
}

/**
 * Create a Three.js streaming adapter backed by `createAssetStreamScheduler`.
 */
export function createAssetStreamAdapter({
  renderer = null,
  loadModel = null,
  tier = undefined,
  prepareInstance = null,
  schedulerOptions = {}
} = {}) {
  const slots = new Map();
  let disposed = false;

  const resolvedTier = tier === "mobile" || tier === "desktop" ? tier : detectDeviceTier();

  async function loadResource(url, context) {
    if (disposed || typeof loadModel !== "function") return null;
    const loaded = await loadModel(url, context);
    if (!loaded) return null;
    const root = loaded.scene || loaded;
    if (disposed) {
      disposeObject3D(root);
      return null;
    }
    preUploadTextures(renderer, root);
    const bytes = estimateObjectVramBytes(root);
    return {
      resource: { root, key: context?.key || url },
      bytes
    };
  }

  function onCommitStage({ id, stage, key, resource }) {
    const slot = slots.get(id);
    if (!slot || disposed) return;

    if (stage === STREAM_STAGES.PROXY || !resource?.root) {
      if (slot.activeObject) {
        detachFromParent(slot.parent, slot.activeObject);
        slot.activeObject = null;
      }
      if (slot.proxyObject) slot.proxyObject.visible = true;
      slot.activeStage = STREAM_STAGES.PROXY;
      slot.activeKey = null;
      return;
    }

    const nextObject = typeof slot.prepareInstance === "function"
      ? slot.prepareInstance(resource.root, { stage, key, slot })
      : typeof prepareInstance === "function"
        ? prepareInstance(resource.root, { stage, key, slot })
        : (typeof resource.root.clone === "function" ? resource.root.clone(true) : resource.root);

    if (!nextObject) return;

    // Attach new stage BEFORE removing the previous stage or hiding the proxy (zero blank flicker).
    attachToParent(slot.parent, nextObject);
    if (slot.activeObject && slot.activeObject !== nextObject) {
      detachFromParent(slot.parent, slot.activeObject);
    }
    if (slot.proxyObject) slot.proxyObject.visible = false;

    slot.activeObject = nextObject;
    slot.activeStage = stage;
    slot.activeKey = key;
  }

  function onDisposeResource({ resource }) {
    if (resource?.root) {
      disposeObject3D(resource.root);
    }
  }

  const scheduler = createAssetStreamScheduler({
    ...schedulerOptions,
    tier: resolvedTier,
    loadResource,
    onCommitStage,
    onDisposeResource
  });

  function registerSlot(slotDesc) {
    if (disposed || !slotDesc || typeof slotDesc.id !== "string") return false;
    slots.set(slotDesc.id, {
      id: slotDesc.id,
      parent: slotDesc.parent || null,
      proxyObject: slotDesc.proxyObject || null,
      prepareInstance: slotDesc.prepareInstance || null,
      activeObject: null,
      activeStage: STREAM_STAGES.PROXY,
      activeKey: null
    });
    scheduler.registerAsset(slotDesc);
    return true;
  }

  function unregisterSlot(id, nowMs) {
    const slot = slots.get(id);
    if (!slot) return false;
    scheduler.unregisterAsset(id, nowMs);
    if (slot.activeObject) {
      detachFromParent(slot.parent, slot.activeObject);
      slot.activeObject = null;
    }
    if (slot.proxyObject) slot.proxyObject.visible = true;
    slots.delete(id);
    return true;
  }

  function setSlotPosition(id, x, z) {
    return scheduler.setAssetPosition(id, x, z);
  }

  function update(observer, nowMs, options) {
    if (disposed) return scheduler.getStats();
    return scheduler.update(observer, nowMs, options);
  }

  function selectActiveAnimatedIds(observer, outIds, options) {
    if (disposed) {
      if (Array.isArray(outIds)) outIds.length = 0;
      return 0;
    }
    return scheduler.selectActiveAnimatedIds(observer, outIds, options);
  }

  function forceEvictTo(targetBytes, nowMs) {
    if (disposed) return 0;
    return scheduler.forceEvictTo(targetBytes, nowMs);
  }

  function getSlotState(id) {
    const slot = slots.get(id);
    if (!slot) return null;
    return {
      id: slot.id,
      activeStage: slot.activeStage,
      activeKey: slot.activeKey,
      hasActiveObject: Boolean(slot.activeObject),
      proxyVisible: slot.proxyObject ? Boolean(slot.proxyObject.visible) : null,
      scheduler: scheduler.getAssetState(id)
    };
  }

  function getStats() {
    return scheduler.getStats();
  }

  function dispose() {
    if (disposed) return 0;
    disposed = true;
    for (const slot of slots.values()) {
      if (slot.activeObject) {
        detachFromParent(slot.parent, slot.activeObject);
        slot.activeObject = null;
      }
      if (slot.proxyObject) slot.proxyObject.visible = true;
    }
    const disposedCount = scheduler.disposeAll();
    slots.clear();
    return disposedCount;
  }

  return {
    registerSlot,
    unregisterSlot,
    setSlotPosition,
    update,
    selectActiveAnimatedIds,
    forceEvictTo,
    getSlotState,
    getStats,
    getTierConfig: () => scheduler.getTierConfig(),
    dispose
  };
}
