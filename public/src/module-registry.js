// Lightweight pure lifecycle & extension-point registry for Mul-Yon modules.
// Zero DOM, WebGL, storage, or network dependencies.
// Provides feature-flag gating, error-isolated lifecycle hooks, E-key/Escape
// arbitration, and swappable contracts for camera rigs and vehicle controllers
// (supporting future third-person, overhead, submarine, and spaceship expansions).

export const MODULE_REGISTRY_VERSION = 1;
export const CAMERA_RIG_MODES = Object.freeze(["first-person", "third-person", "overhead"]);
export const VEHICLE_CONTROLLER_MODES = Object.freeze(["walk", "car", "submarine", "spaceship"]);

const KEBAB_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_ID_LENGTH = 48;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isKebabId(value) {
  return typeof value === "string" && value.length >= 1 && value.length <= MAX_ID_LENGTH && KEBAB_ID_PATTERN.test(value);
}

function isValidFlag(value) {
  return value === undefined || value === null || (typeof value === "string" && value.trim().length > 0 && value.length <= 64);
}

function compareByPriorityThenId(a, b) {
  if (b.priority !== a.priority) return b.priority - a.priority;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Create a pure module & extension-point registry.
 *
 * @param {object} [options]
 * @param {Record<string, boolean>} [options.flags] Initial feature flags (default off).
 * @param {((info: { moduleId: string, hook: string, error: unknown }) => void) | null} [options.onError]
 */
export function createModuleRegistry({ flags = {}, onError = null } = {}) {
  const flagMap = new Map();
  if (isPlainObject(flags)) {
    for (const [key, value] of Object.entries(flags)) {
      if (typeof key === "string" && key.trim().length > 0) {
        flagMap.set(key, Boolean(value));
      }
    }
  }

  const modules = new Map();
  const disposedModules = new Set();
  const overlayStack = [];
  const cameraRigs = new Map();
  const vehicleControllers = new Map();
  let activeCameraRigId = null;
  let activeVehicleControllerId = null;

  const reportError = (moduleId, hook, error) => {
    if (typeof onError === "function") {
      try {
        onError({ moduleId, hook, error });
      } catch {
        // Error reporter itself must never break registry isolation.
      }
    }
    return { moduleId, hook, error: error instanceof Error ? error.message : String(error) };
  };

  const isFlagActive = featureFlag => {
    if (!featureFlag) return true;
    return flagMap.get(featureFlag) === true;
  };

  const sortedModules = () => [...modules.values()].sort(compareByPriorityThenId);

  const callHook = (entry, hookName, args, errors) => {
    const fn = entry.hooks[hookName];
    if (typeof fn !== "function") return { invoked: false, value: undefined };
    try {
      return { invoked: true, value: fn(...args) };
    } catch (error) {
      errors.push(reportError(entry.id, hookName, error));
      return { invoked: true, value: undefined, failed: true };
    }
  };

  const callProviderHook = (provider, hookName, args, errors) => {
    const fn = provider[hookName];
    if (typeof fn !== "function") return false;
    try {
      fn(...args);
      return true;
    } catch (error) {
      errors.push(reportError(provider.id, hookName, error));
      return false;
    }
  };

  // ---- Feature Flags ----
  function isEnabled(flagName, defaultValue = false) {
    if (typeof flagName !== "string" || !flagName.trim()) return Boolean(defaultValue);
    return flagMap.has(flagName) ? flagMap.get(flagName) : Boolean(defaultValue);
  }

  function setFlag(flagName, enabled) {
    if (typeof flagName !== "string" || !flagName.trim()) {
      return { ok: false, error: "flagName: expected a non-empty string" };
    }
    flagMap.set(flagName, Boolean(enabled));
    return { ok: true, flagName, enabled: Boolean(enabled) };
  }

  function getFlags() {
    const out = {};
    for (const [k, v] of flagMap) out[k] = v;
    return Object.freeze(out);
  }

  // ---- Pluggable Lifecycle Modules ----
  function register(mod) {
    if (!isPlainObject(mod)) return { ok: false, error: "module: expected a plain object" };
    if (!isKebabId(mod.id)) return { ok: false, error: "module.id: expected a kebab-case identifier (max 48 chars)" };
    if (modules.has(mod.id)) return { ok: false, error: `module.id: "${mod.id}" is already registered` };
    const priority = mod.priority === undefined ? 0 : mod.priority;
    if (typeof priority !== "number" || !Number.isFinite(priority)) {
      return { ok: false, error: "module.priority: expected a finite number" };
    }
    if (!isValidFlag(mod.featureFlag)) {
      return { ok: false, error: "module.featureFlag: expected a non-empty string when provided" };
    }
    const hooks = {};
    for (const name of [
      "onWorldLoad",
      "onTick",
      "onInteract",
      "onOverlayOpen",
      "onOverlayClose",
      "onEscape",
      "onDispose"
    ]) {
      if (mod[name] !== undefined && typeof mod[name] !== "function") {
        return { ok: false, error: `module.${name}: expected a function` };
      }
      if (typeof mod[name] === "function") hooks[name] = mod[name];
    }
    modules.set(mod.id, {
      id: mod.id,
      priority,
      featureFlag: mod.featureFlag || null,
      hooks
    });
    disposedModules.delete(mod.id);
    return { ok: true, id: mod.id };
  }

  function unregister(id, ctx) {
    const entry = modules.get(id);
    if (!entry) return { ok: false, error: `module "${id}" is not registered` };
    const errors = [];
    if (!disposedModules.has(entry.id)) {
      callHook(entry, "onDispose", [ctx], errors);
      disposedModules.add(entry.id);
    }
    modules.delete(id);
    return { ok: true, id, errors };
  }

  function listModules() {
    return Object.freeze(
      sortedModules().map(entry =>
        Object.freeze({
          id: entry.id,
          priority: entry.priority,
          featureFlag: entry.featureFlag,
          enabled: isFlagActive(entry.featureFlag)
        })
      )
    );
  }

  function notifyWorldLoad(ctx) {
    let called = 0;
    const errors = [];
    for (const entry of sortedModules()) {
      if (!isFlagActive(entry.featureFlag)) continue;
      const result = callHook(entry, "onWorldLoad", [ctx], errors);
      if (result.invoked) called += 1;
    }
    return { called, errors };
  }

  function tick(dt, ctx) {
    if (typeof dt !== "number" || !Number.isFinite(dt) || dt < 0) {
      return { called: 0, errors: [] };
    }
    let called = 0;
    const errors = [];
    for (const entry of sortedModules()) {
      if (!isFlagActive(entry.featureFlag)) continue;
      const result = callHook(entry, "onTick", [dt, ctx], errors);
      if (result.invoked) called += 1;
    }
    return { called, errors };
  }

  function resolveInteraction(ctx) {
    const errors = [];
    for (const entry of sortedModules()) {
      if (!isFlagActive(entry.featureFlag)) continue;
      const result = callHook(entry, "onInteract", [ctx], errors);
      if (result.failed || result.value === null || result.value === undefined) continue;
      const descriptor = result.value;
      if (!isPlainObject(descriptor) || typeof descriptor.label !== "string" || typeof descriptor.onTrigger !== "function") {
        errors.push(reportError(entry.id, "onInteract", new Error("invalid interaction descriptor")));
        continue;
      }
      return {
        id: typeof descriptor.id === "string" && descriptor.id ? descriptor.id : `${entry.id}-interact`,
        label: descriptor.label,
        keyHint: typeof descriptor.keyHint === "string" && descriptor.keyHint ? descriptor.keyHint : "E",
        priority: entry.priority,
        moduleId: entry.id,
        onTrigger: descriptor.onTrigger
      };
    }
    return null;
  }

  function notifyOverlayOpen(overlayId, ctx) {
    if (typeof overlayId !== "string" || !overlayId.trim()) return { called: 0, errors: [] };
    const existing = overlayStack.indexOf(overlayId);
    if (existing !== -1) overlayStack.splice(existing, 1);
    overlayStack.push(overlayId);
    let called = 0;
    const errors = [];
    for (const entry of sortedModules()) {
      if (!isFlagActive(entry.featureFlag)) continue;
      const result = callHook(entry, "onOverlayOpen", [overlayId, ctx], errors);
      if (result.invoked) called += 1;
    }
    return { called, errors };
  }

  function notifyOverlayClose(overlayId, ctx) {
    if (typeof overlayId !== "string" || !overlayId.trim()) return { called: 0, errors: [] };
    const existing = overlayStack.indexOf(overlayId);
    if (existing !== -1) overlayStack.splice(existing, 1);
    let called = 0;
    const errors = [];
    for (const entry of sortedModules()) {
      if (!isFlagActive(entry.featureFlag)) continue;
      const result = callHook(entry, "onOverlayClose", [overlayId, ctx], errors);
      if (result.invoked) called += 1;
    }
    return { called, errors };
  }

  function getActiveOverlays() {
    return Object.freeze([...overlayStack]);
  }

  function handleEscape(ctx) {
    const errors = [];
    for (const entry of sortedModules()) {
      if (!isFlagActive(entry.featureFlag)) continue;
      const result = callHook(entry, "onEscape", [ctx], errors);
      if (result.invoked && !result.failed && Boolean(result.value)) {
        return { handled: true, moduleId: entry.id, errors };
      }
    }
    return { handled: false, moduleId: null, errors };
  }

  function disposeAll(ctx) {
    const errors = [];
    let disposed = 0;
    const reverseOrder = sortedModules().reverse();
    for (const entry of reverseOrder) {
      if (disposedModules.has(entry.id)) continue;
      const result = callHook(entry, "onDispose", [ctx], errors);
      disposedModules.add(entry.id);
      if (result.invoked) disposed += 1;
    }
    overlayStack.length = 0;
    return { disposed, errors };
  }

  // ---- Swappable Camera Rig Contract (extension seam only) ----
  /**
   * Register a camera rig provider ("first-person" | "third-person" | "overhead").
   * Providers stay inert until activated with setActiveCameraRig(id, ctx).
   */
  function registerCameraRig(rig) {
    if (!isPlainObject(rig)) return { ok: false, error: "cameraRig: expected a plain object" };
    if (!isKebabId(rig.id)) return { ok: false, error: "cameraRig.id: expected a kebab-case identifier" };
    if (cameraRigs.has(rig.id)) return { ok: false, error: `cameraRig.id: "${rig.id}" is already registered` };
    if (!CAMERA_RIG_MODES.includes(rig.mode)) {
      return { ok: false, error: `cameraRig.mode: expected one of ${CAMERA_RIG_MODES.join(", ")}` };
    }
    if (!isValidFlag(rig.featureFlag)) {
      return { ok: false, error: "cameraRig.featureFlag: expected a non-empty string when provided" };
    }
    for (const fnName of ["computeView", "onActivate", "onDeactivate"]) {
      if (rig[fnName] !== undefined && typeof rig[fnName] !== "function") {
        return { ok: false, error: `cameraRig.${fnName}: expected a function` };
      }
    }
    cameraRigs.set(rig.id, {
      id: rig.id,
      mode: rig.mode,
      label: typeof rig.label === "string" && rig.label.trim() ? rig.label.trim() : rig.id,
      featureFlag: rig.featureFlag || null,
      computeView: rig.computeView || null,
      onActivate: rig.onActivate || null,
      onDeactivate: rig.onDeactivate || null
    });
    return { ok: true, id: rig.id };
  }

  function setActiveCameraRig(id, ctx) {
    const next = cameraRigs.get(id);
    if (!next) return { ok: false, error: `cameraRig "${id}" is not registered` };
    if (!isFlagActive(next.featureFlag)) {
      return { ok: false, error: `cameraRig "${id}" is disabled by feature flag "${next.featureFlag}"` };
    }
    const errors = [];
    if (activeCameraRigId === id) {
      return { ok: true, activeId: id, errors };
    }
    if (activeCameraRigId) {
      const prev = cameraRigs.get(activeCameraRigId);
      if (prev) callProviderHook(prev, "onDeactivate", [ctx], errors);
    }
    activeCameraRigId = id;
    callProviderHook(next, "onActivate", [ctx], errors);
    return { ok: true, activeId: id, errors };
  }

  function getActiveCameraRig() {
    if (!activeCameraRigId) return null;
    const entry = cameraRigs.get(activeCameraRigId);
    return entry ? Object.freeze({ ...entry }) : null;
  }

  function listCameraRigs() {
    return Object.freeze(
      [...cameraRigs.values()]
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map(entry =>
          Object.freeze({
            id: entry.id,
            mode: entry.mode,
            label: entry.label,
            featureFlag: entry.featureFlag,
            enabled: isFlagActive(entry.featureFlag),
            active: entry.id === activeCameraRigId
          })
        )
    );
  }

  // ---- Swappable Movement / Vehicle Controller Contract (extension seam only) ----
  /**
   * Register a movement or vehicle controller ("walk" | "car" | "submarine" | "spaceship").
   * Controllers stay inert until activated with setActiveVehicleController(id, ctx).
   */
  function registerVehicleController(controller) {
    if (!isPlainObject(controller)) return { ok: false, error: "vehicleController: expected a plain object" };
    if (!isKebabId(controller.id)) {
      return { ok: false, error: "vehicleController.id: expected a kebab-case identifier" };
    }
    if (vehicleControllers.has(controller.id)) {
      return { ok: false, error: `vehicleController.id: "${controller.id}" is already registered` };
    }
    if (!VEHICLE_CONTROLLER_MODES.includes(controller.mode)) {
      return {
        ok: false,
        error: `vehicleController.mode: expected one of ${VEHICLE_CONTROLLER_MODES.join(", ")}`
      };
    }
    if (!isValidFlag(controller.featureFlag)) {
      return { ok: false, error: "vehicleController.featureFlag: expected a non-empty string when provided" };
    }
    for (const fnName of ["step", "canEnter", "onEnter", "onExit"]) {
      if (controller[fnName] !== undefined && typeof controller[fnName] !== "function") {
        return { ok: false, error: `vehicleController.${fnName}: expected a function` };
      }
    }
    vehicleControllers.set(controller.id, {
      id: controller.id,
      mode: controller.mode,
      label: typeof controller.label === "string" && controller.label.trim() ? controller.label.trim() : controller.id,
      featureFlag: controller.featureFlag || null,
      step: controller.step || null,
      canEnter: controller.canEnter || null,
      onEnter: controller.onEnter || null,
      onExit: controller.onExit || null
    });
    return { ok: true, id: controller.id };
  }

  function setActiveVehicleController(id, ctx) {
    const next = vehicleControllers.get(id);
    if (!next) return { ok: false, error: `vehicleController "${id}" is not registered` };
    if (!isFlagActive(next.featureFlag)) {
      return { ok: false, error: `vehicleController "${id}" is disabled by feature flag "${next.featureFlag}"` };
    }
    const errors = [];
    if (activeVehicleControllerId === id) {
      return { ok: true, activeId: id, errors };
    }
    if (activeVehicleControllerId) {
      const prev = vehicleControllers.get(activeVehicleControllerId);
      if (prev) callProviderHook(prev, "onExit", [ctx], errors);
    }
    activeVehicleControllerId = id;
    callProviderHook(next, "onEnter", [ctx], errors);
    return { ok: true, activeId: id, errors };
  }

  function getActiveVehicleController() {
    if (!activeVehicleControllerId) return null;
    const entry = vehicleControllers.get(activeVehicleControllerId);
    return entry ? Object.freeze({ ...entry }) : null;
  }

  function listVehicleControllers() {
    return Object.freeze(
      [...vehicleControllers.values()]
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map(entry =>
          Object.freeze({
            id: entry.id,
            mode: entry.mode,
            label: entry.label,
            featureFlag: entry.featureFlag,
            enabled: isFlagActive(entry.featureFlag),
            active: entry.id === activeVehicleControllerId
          })
        )
    );
  }

  return Object.freeze({
    version: MODULE_REGISTRY_VERSION,
    isEnabled,
    setFlag,
    getFlags,
    register,
    unregister,
    listModules,
    notifyWorldLoad,
    tick,
    resolveInteraction,
    notifyOverlayOpen,
    notifyOverlayClose,
    getActiveOverlays,
    handleEscape,
    disposeAll,
    registerCameraRig,
    setActiveCameraRig,
    getActiveCameraRig,
    listCameraRigs,
    registerVehicleController,
    setActiveVehicleController,
    getActiveVehicleController,
    listVehicleControllers
  });
}
