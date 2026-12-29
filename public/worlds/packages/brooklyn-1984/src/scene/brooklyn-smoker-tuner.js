// Opt-in `?tune=smoker` dev tuner for Frank (man_smoker).
//
// Lazy-loaded by brooklyn-scene-adapter.js ONLY when the URL query contains
// tune=smoker, so normal play pays zero parse/DOM cost. The pure helpers in
// this module are Node-runnable (no DOM access at import time). The mounted
// panel uses createElement/textContent only: no innerHTML, no backdrop blur.
//
// The live state object is assigned to Frank's `wrapper.userData.smokerTune`;
// brooklyn-cast-glb.js reads it each frame (null = all defaults, zero cost).

export const SMOKER_TUNE_QUERY_VALUE = "smoker";

export const SMOKER_TUNE_DEFAULTS = Object.freeze({
  cigOffsetX: 0,
  cigOffsetY: 0,
  cigOffsetZ: 0,
  cigPitch: 0,
  cigYaw: 0,
  cleftShift: 0.017,
  indexCurl: 1,
  middleCurl: 1,
  ikMouthOffsetX: 0,
  ikMouthOffsetY: -0.02,
  ikMouthOffsetZ: 0.045,
  mouthPucker: null,
  mouthFunnel: null,
  mouthClose: null,
  jawOpen: null,
  browDown: null,
  eyeSquint: null,
  loopPhase: null,
  paused: false
});

// Slider metadata: key, English label, bounds, step. Morph fields default to
// null (rig-driven); moving a slider sets an explicit numeric override.
export const SMOKER_TUNE_FIELDS = Object.freeze([
  Object.freeze({ key: "cigOffsetX", label: "Cigarette offset X", min: -0.05, max: 0.05, step: 0.001 }),
  Object.freeze({ key: "cigOffsetY", label: "Cigarette offset Y", min: -0.05, max: 0.05, step: 0.001 }),
  Object.freeze({ key: "cigOffsetZ", label: "Cigarette offset Z", min: -0.05, max: 0.05, step: 0.001 }),
  Object.freeze({ key: "cigPitch", label: "Cigarette pitch tilt", min: -0.6, max: 0.6, step: 0.01 }),
  Object.freeze({ key: "cigYaw", label: "Cigarette yaw tilt", min: -0.6, max: 0.6, step: 0.01 }),
  Object.freeze({ key: "cleftShift", label: "Cleft origin shift", min: 0, max: 0.05, step: 0.001 }),
  Object.freeze({ key: "indexCurl", label: "Index finger curl", min: 0, max: 1.6, step: 0.01 }),
  Object.freeze({ key: "middleCurl", label: "Middle finger curl", min: 0, max: 1.6, step: 0.01 }),
  Object.freeze({ key: "ikMouthOffsetX", label: "Inhale IK mouth X", min: -0.08, max: 0.08, step: 0.001 }),
  Object.freeze({ key: "ikMouthOffsetY", label: "Inhale IK mouth Y", min: -0.08, max: 0.08, step: 0.001 }),
  Object.freeze({ key: "ikMouthOffsetZ", label: "Inhale IK mouth Z", min: -0.08, max: 0.08, step: 0.001 }),
  Object.freeze({ key: "mouthPucker", label: "Mouth pucker", min: 0, max: 1, step: 0.01, fallback: 0.73 }),
  Object.freeze({ key: "mouthFunnel", label: "Mouth funnel", min: 0, max: 1, step: 0.01, fallback: 0.26 }),
  Object.freeze({ key: "mouthClose", label: "Mouth close", min: 0, max: 1, step: 0.01, fallback: 0.32 }),
  Object.freeze({ key: "jawOpen", label: "Jaw open", min: 0, max: 1, step: 0.01, fallback: 0 }),
  Object.freeze({ key: "browDown", label: "Brow down", min: 0, max: 1, step: 0.01, fallback: 0 }),
  Object.freeze({ key: "eyeSquint", label: "Eye squint", min: 0, max: 1, step: 0.01, fallback: 0.18 }),
  Object.freeze({ key: "loopPhase", label: "Smoking loop phase", min: 0, max: 1, step: 0.001, fallback: 0 })
]);

const FIELD_BY_KEY = new Map(SMOKER_TUNE_FIELDS.map(f => [f.key, f]));

function clampFieldValue(field, value) {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return field.fallback ?? null;
  return Math.max(field.min, Math.min(field.max, n));
}

export function clampSmokerTune(state = SMOKER_TUNE_DEFAULTS) {
  const out = { ...SMOKER_TUNE_DEFAULTS };
  if (!state || typeof state !== "object") return out;
  for (const field of SMOKER_TUNE_FIELDS) {
    if (field.key in state) {
      const clamped = clampFieldValue(field, state[field.key]);
      out[field.key] = clamped === null && SMOKER_TUNE_DEFAULTS[field.key] === null ? null : clamped;
      // Null morph/phase overrides stay null (rig-driven); other nulls reset.
      if (state[field.key] === null && SMOKER_TUNE_DEFAULTS[field.key] !== null) {
        out[field.key] = SMOKER_TUNE_DEFAULTS[field.key];
      }
    }
  }
  if ("paused" in state) out.paused = Boolean(state.paused);
  return out;
}

export function createSmokerTuneState(overrides = null) {
  return clampSmokerTune(overrides || {});
}

export function resetSmokerTuneState(state) {
  const fresh = createSmokerTuneState();
  for (const key of Object.keys(state || {})) {
    if (!(key in fresh)) delete state[key];
  }
  Object.assign(state, fresh);
  return state;
}

/**
 * Pure query check. Accepts a search string ("?tune=smoker"), a full URL,
 * URLSearchParams, a { get(k) } params object, or a location-like object.
 */
export function isSmokerTuneEnabled(searchOrLocation) {
  try {
    if (!searchOrLocation) return false;
    if (typeof searchOrLocation === "string") {
      const q = searchOrLocation.includes("?") ? searchOrLocation.slice(searchOrLocation.indexOf("?") + 1) : searchOrLocation;
      return new URLSearchParams(q).get("tune") === SMOKER_TUNE_QUERY_VALUE;
    }
    if (typeof searchOrLocation.get === "function") {
      return searchOrLocation.get("tune") === SMOKER_TUNE_QUERY_VALUE;
    }
    if (typeof searchOrLocation.search === "string") {
      return new URLSearchParams(searchOrLocation.search).get("tune") === SMOKER_TUNE_QUERY_VALUE;
    }
    if (typeof searchOrLocation.href === "string") {
      return new URLSearchParams(new URL(searchOrLocation.href).search).get("tune") === SMOKER_TUNE_QUERY_VALUE;
    }
  } catch {
    return false;
  }
  return false;
}

function sliderValueFor(field, state) {
  const v = state[field.key];
  if (Number.isFinite(v)) return v;
  return Number.isFinite(field.fallback) ? field.fallback : SMOKER_TUNE_DEFAULTS[field.key] || 0;
}

/**
 * Mount the compact corner panel. `getTargetWrapper()` must return Frank's
 * wrapper (its userData receives `smokerTune`) or null. Returns a disposal
 * handle, or null when no document/target handling is possible.
 */
export function mountSmokerTuner({ doc = null, getTargetWrapper = null, onChange = null } = {}) {
  const documentRef = doc || (typeof document !== "undefined" ? document : null);
  if (!documentRef || typeof documentRef.createElement !== "function") return null;

  const state = createSmokerTuneState();
  const panel = documentRef.createElement("div");
  panel.setAttribute("id", "smoker-tuner-panel");
  panel.setAttribute("aria-label", "Smoker tuning panel");
  const style = panel.style;
  style.position = "fixed";
  style.left = "8px";
  style.bottom = "8px";
  style.zIndex = "9999";
  style.maxHeight = "72vh";
  style.overflowY = "auto";
  style.background = "rgba(24,22,20,0.92)";
  style.color = "#f0e8da";
  style.font = "11px system-ui, sans-serif";
  style.padding = "8px 10px";
  style.border = "1px solid rgba(240,232,218,0.35)";
  style.borderRadius = "6px";
  style.width = "232px";

  const title = documentRef.createElement("div");
  title.textContent = "Frank smoker tuner (?tune=smoker)";
  title.style.fontWeight = "700";
  title.style.marginBottom = "6px";
  panel.append(title);

  const syncTarget = () => {
    const wrapper = typeof getTargetWrapper === "function" ? getTargetWrapper() : null;
    if (wrapper && wrapper.userData && typeof wrapper.userData === "object") {
      wrapper.userData.smokerTune = state;
    }
    return wrapper || null;
  };

  const sliders = new Map();
  for (const field of SMOKER_TUNE_FIELDS) {
    const row = documentRef.createElement("label");
    row.style.display = "flex";
    row.style.alignItems = "center";
    row.style.gap = "6px";
    row.style.margin = "2px 0";
    const caption = documentRef.createElement("span");
    caption.textContent = field.label;
    caption.style.flex = "1 1 auto";
    const input = documentRef.createElement("input");
    input.type = "range";
    input.min = String(field.min);
    input.max = String(field.max);
    input.step = String(field.step);
    input.value = String(sliderValueFor(field, state));
    input.setAttribute("aria-label", field.label);
    input.title = field.label;
    input.style.flex = "1 1 96px";
    input.addEventListener("input", () => {
      const next = Number(input.value);
      if (Number.isFinite(next)) {
        state[field.key] = Math.max(field.min, Math.min(field.max, next));
      }
      if (field.key === "loopPhase") state.paused = true;
      syncTarget();
      if (typeof onChange === "function") onChange(state);
    });
    sliders.set(field.key, input);
    row.append(caption, input);
    panel.append(row);
  }

  const pauseRow = documentRef.createElement("label");
  pauseRow.style.display = "flex";
  pauseRow.style.alignItems = "center";
  pauseRow.style.gap = "6px";
  pauseRow.style.margin = "6px 0 2px";
  const pauseBox = documentRef.createElement("input");
  pauseBox.type = "checkbox";
  pauseBox.setAttribute("aria-label", "Pause smoking loop at phase");
  pauseBox.addEventListener("change", () => {
    state.paused = Boolean(pauseBox.checked);
    if (state.paused && !Number.isFinite(state.loopPhase)) {
      state.loopPhase = sliderValueFor(FIELD_BY_KEY.get("loopPhase"), state);
    } else if (!state.paused) {
      state.loopPhase = null;
    }
    syncTarget();
    if (typeof onChange === "function") onChange(state);
  });
  const pauseCaption = documentRef.createElement("span");
  pauseCaption.textContent = "Pause at phase";
  pauseRow.append(pauseBox, pauseCaption);
  panel.append(pauseRow);

  const buttonRow = documentRef.createElement("div");
  buttonRow.style.display = "flex";
  buttonRow.style.gap = "6px";
  buttonRow.style.marginTop = "6px";
  const resetButton = documentRef.createElement("button");
  resetButton.type = "button";
  resetButton.textContent = "Reset";
  resetButton.addEventListener("click", () => {
    resetSmokerTuneState(state);
    pauseBox.checked = false;
    for (const field of SMOKER_TUNE_FIELDS) {
      const input = sliders.get(field.key);
      if (input) input.value = String(sliderValueFor(field, state));
    }
    syncTarget();
    if (typeof onChange === "function") onChange(state);
  });
  const copyButton = documentRef.createElement("button");
  copyButton.type = "button";
  copyButton.textContent = "Copy JSON";
  copyButton.addEventListener("click", () => {
    const text = JSON.stringify(state, null, 2);
    try {
      const nav = typeof navigator !== "undefined" ? navigator : null;
      if (nav?.clipboard?.writeText) {
        const result = nav.clipboard.writeText(text);
        if (result && typeof result.catch === "function") result.catch(() => {});
      }
    } catch {
      // Clipboard unavailable in this context; state remains inspectable.
    }
    copyButton.textContent = "Copied";
    copyButton.disabled = true;
    setTimeout(() => {
      copyButton.textContent = "Copy JSON";
      copyButton.disabled = false;
    }, 900);
  });
  buttonRow.append(resetButton, copyButton);
  panel.append(buttonRow);

  const host = documentRef.body || documentRef.documentElement;
  if (!host || typeof host.append !== "function") return null;
  host.append(panel);
  syncTarget();

  let disposed = false;
  return {
    state,
    panel,
    syncTarget,
    dispose() {
      if (disposed) return;
      disposed = true;
      const wrapper = typeof getTargetWrapper === "function" ? getTargetWrapper() : null;
      if (wrapper?.userData && wrapper.userData.smokerTune === state) {
        wrapper.userData.smokerTune = null;
      }
      panel.remove?.();
    },
    getState: () => state
  };
}
