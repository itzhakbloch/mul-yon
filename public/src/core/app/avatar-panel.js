// Browser-shell avatar studio: real avatar-builder presets/validation, a
// layered 2D SVG portrait (no WebGL, no external assets), live spatial text,
// and isolated localStorage persistence. Pure helpers stay DOM-free.

import {
  AVATAR_ACCESSORIES,
  AVATAR_BUILDS,
  AVATAR_EYE_SHAPES,
  AVATAR_FACE_SHAPES,
  AVATAR_TRAITS,
  createAvatarFromPreset,
  describeAvatar,
  listAvatarPresets,
  parseAvatar,
  serializeAvatar,
  validateAvatar
} from "../../avatar-builder.js";
import { describeAvatarSpatially } from "../../spatial-descriptions.js";

export const AVATAR_PANEL_VERSION = 1;
export const AVATAR_STORAGE_KEY = "mulyon.avatar.v1";
export const AVATAR_SVG_VIEWBOX = Object.freeze({ width: 160, height: 220 });

const SVG_TAGS = new Set(["svg", "rect", "ellipse", "circle", "path", "line", "polygon", "g"]);
const HEAD_SHAPES = Object.freeze({
  oval: [26, 32],
  round: [30, 30],
  square: [28, 30],
  heart: [27, 33],
  diamond: [25, 33],
  long: [24, 36]
});
const HAIR_PATHS = Object.freeze({
  "short-cropped": "M54 92 Q80 54 106 92 L104 78 Q80 60 56 78 Z",
  "curly-volume": "M52 96 Q70 50 108 96 Q118 70 92 62 Q66 54 54 78 Z",
  braided: "M56 90 Q80 56 104 90 L102 76 Q80 62 58 76 Z",
  bald: ""
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validated(candidate) {
  const errors = validateAvatar(candidate);
  return errors.length ? { ok: false, avatar: null, errors } : { ok: true, avatar: candidate, errors: [] };
}

/** Detached, validated avatar copy for a preset (never shares preset internals). */
export function createPresetAvatar(presetId = "realistic-everyday") {
  try {
    return createAvatarFromPreset(presetId);
  } catch {
    return createAvatarFromPreset("realistic-everyday");
  }
}

export function listAvatarStudioPresets() {
  return listAvatarPresets().map(preset => ({ presetId: preset.presetId, label: preset.label, description: preset.description }));
}

export function setAvatarBodyField(avatar, field, value) {
  if (!isPlainObject(avatar?.body)) return { ok: false, avatar: null, errors: ["avatar.body: missing"] };
  if (!["heightMeters", "build", "skinTone", "eyeColor"].includes(field)) {
    return { ok: false, avatar: null, errors: [`avatar.body.${field}: unsupported field`] };
  }
  return validated({ ...structuredClone(avatar), body: { ...structuredClone(avatar.body), [field]: value } });
}

export function setAvatarFaceField(avatar, field, value) {
  if (!isPlainObject(avatar?.face)) return { ok: false, avatar: null, errors: ["avatar.face: missing"] };
  if (!["faceShape", "eyeShape", "browShape", "noseShape", "mouthShape"].includes(field)) {
    return { ok: false, avatar: null, errors: [`avatar.face.${field}: unsupported field`] };
  }
  return validated({ ...structuredClone(avatar), face: { ...structuredClone(avatar.face), [field]: value } });
}

/** Add the trait when absent, otherwise cycle to its next variant. */
export function cycleAvatarTrait(avatar, traitId) {
  const catalog = AVATAR_TRAITS.find(trait => trait.traitId === traitId);
  if (!catalog) return { ok: false, avatar: null, errors: [`trait: unknown "${traitId}"`] };
  const current = (avatar.traits ?? []).find(trait => trait.traitId === traitId) ?? null;
  const nextVariant = current
    ? catalog.variants[(catalog.variants.indexOf(current.variantId) + 1) % catalog.variants.length]
    : catalog.variants[0];
  const traits = (avatar.traits ?? []).filter(trait => trait.traitId !== traitId);
  traits.push({ traitId, variantId: nextVariant, color: current?.color ?? "#7ee0c6", scale: current?.scale ?? 1 });
  return validated({ ...structuredClone(avatar), traits });
}

export function removeAvatarTrait(avatar, traitId) {
  return validated({
    ...structuredClone(avatar),
    traits: (avatar.traits ?? []).filter(trait => trait.traitId !== traitId)
  });
}

export function toggleAvatarAccessory(avatar, accessoryId) {
  const catalog = AVATAR_ACCESSORIES.find(accessory => accessory.accessoryId === accessoryId);
  if (!catalog) return { ok: false, avatar: null, errors: [`accessory: unknown "${accessoryId}"`] };
  const existing = (avatar.accessories ?? []).filter(accessory => accessory.accessoryId !== accessoryId);
  const accessories = existing.length === (avatar.accessories ?? []).length
    ? [...existing, { accessoryId, slot: catalog.slot, color: "#f2c166" }]
    : existing;
  return validated({ ...structuredClone(avatar), accessories });
}

export function loadStoredAvatar(storage) {
  if (!storage || typeof storage.getItem !== "function") {
    return { ok: false, avatar: null, error: "storage unavailable" };
  }
  try {
    const raw = storage.getItem(AVATAR_STORAGE_KEY);
    if (typeof raw !== "string" || raw === "") return { ok: false, avatar: null, error: "no saved avatar" };
    const parsed = parseAvatar(raw);
    if (!parsed.ok) return { ok: false, avatar: null, error: parsed.errors[0] ?? "saved avatar is invalid" };
    return { ok: true, avatar: parsed.avatar, error: "" };
  } catch (error) {
    return { ok: false, avatar: null, error: error.message };
  }
}

export function saveStoredAvatar(storage, avatar) {
  const errors = validateAvatar(avatar);
  if (errors.length) return { ok: false, error: errors[0] };
  if (!storage || typeof storage.setItem !== "function") return { ok: false, error: "storage unavailable" };
  try {
    storage.setItem(AVATAR_STORAGE_KEY, serializeAvatar(avatar));
    return { ok: true, error: "" };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

/** One-line English summary merged with the bilingual spatial description. */
export function describeAvatarStudio(avatar) {
  if (validateAvatar(avatar).length) return "Avatar preview unavailable.";
  let spatial = "";
  try {
    const described = describeAvatarSpatially(avatar, { language: "en" });
    if (described.ok) spatial = described.text;
  } catch {
    spatial = "";
  }
  return `${describeAvatar(avatar)}${spatial ? ` ${spatial}` : ""}`.trim();
}

function traitLayer(trait, head) {
  const variant = trait.variantId;
  const color = trait.color || "#7ee0c6";
  const scale = Number.isFinite(trait.scale) ? trait.scale : 1;
  const layers = [];
  const add = (key, tag, attrs) => layers.push({ key: `trait-${trait.traitId}-${key}`, kind: "trait", traitId: trait.traitId, tag, attrs });
  switch (trait.traitId) {
    case "horns": {
      const lift = variant === "short" ? 12 : variant === "spiral" ? 26 : 20;
      add("left", "path", { d: `M68 ${100 - head[1]} q-6 -${lift} 2 -${lift + 6} q4 ${lift / 2} 2 ${lift + 2} Z`, fill: color, opacity: 0.9 });
      add("right", "path", { d: `M92 ${100 - head[1]} q6 -${lift} -2 -${lift + 6} q-4 ${lift / 2} -2 ${lift + 2} Z`, fill: color, opacity: 0.9 });
      break;
    }
    case "antlers":
      add("left", "path", { d: `M70 ${100 - head[1]} q-10 -14 -18 -18 M70 ${100 - head[1]} q-12 -6 -16 -2 M70 ${100 - head[1]} q-6 -12 -4 -16`, stroke: color, "stroke-width": 2.4, fill: "none", "stroke-linecap": "round" });
      add("right", "path", { d: `M90 ${100 - head[1]} q10 -14 18 -18 M90 ${100 - head[1]} q12 -6 16 -2 M90 ${100 - head[1]} q6 -12 4 -16`, stroke: color, "stroke-width": 2.4, fill: "none", "stroke-linecap": "round" });
      break;
    case "ears":
      add("left", "ellipse", { cx: 80 - head[0] - 2, cy: 100, rx: 5, ry: variant === "long" ? 12 : 8, fill: "#c68863", transform: `rotate(-18 ${80 - head[0]} 100)` });
      add("right", "ellipse", { cx: 80 + head[0] + 2, cy: 100, rx: 5, ry: variant === "long" ? 12 : 8, fill: "#c68863", transform: `rotate(18 ${80 + head[0]} 100)` });
      break;
    case "fangs":
      add("left", "polygon", { points: variant === "prominent" ? "73,124 77,124 75,132" : "74,124 77,124 75.5,128", fill: "#f7f2e8" });
      add("right", "polygon", { points: variant === "prominent" ? "87,124 83,124 85,132" : "86,124 83,124 84.5,128", fill: "#f7f2e8" });
      break;
    case "tail":
      add("tail", "path", { d: variant === "fluffy" ? "M104 176 q26 -6 20 -28 q-3 -12 -12 -10 q8 14 -12 22 Z" : "M104 176 q30 -4 24 -34", stroke: color, "stroke-width": variant === "short" ? 4 : 6, fill: variant === "fluffy" ? color : "none", "stroke-linecap": "round" });
      break;
    case "wings":
      add("left", "path", { d: "M62 156 q-32 -18 -40 4 q18 12 40 8 Z", fill: color, opacity: 0.55 });
      add("right", "path", { d: "M98 156 q32 -18 40 4 q-18 12 -40 8 Z", fill: color, opacity: 0.55 });
      break;
    case "claws":
      add("left", "path", { d: "M56 204 l-4 6 M60 204 l-2 7 M64 204 l0 7", stroke: color, "stroke-width": 2, "stroke-linecap": "round" });
      add("right", "path", { d: "M104 204 l4 6 M100 204 l2 7 M96 204 l0 7", stroke: color, "stroke-width": 2, "stroke-linecap": "round" });
      break;
    case "scales":
      for (const [index, [x, y]] of [[70, 166], [78, 172], [86, 166], [74, 184], [82, 184], [90, 172]].entries()) {
        add(`scale-${index}`, "ellipse", { cx: x, cy: y, rx: variant === "bold" ? 4 : 3, ry: 2.4, fill: color, opacity: 0.5 });
      }
      break;
    case "fins":
      add("fin", "path", { d: variant === "side" ? "M104 168 q16 -4 14 12 q-10 2 -16 -4 Z" : "M80 150 q10 -14 20 0 Z", fill: color, opacity: 0.7 });
      break;
    case "whiskers":
      add("left", "path", { d: `M70 118 l-${variant === "long" ? 16 : 10} -3 M70 122 l-${variant === "long" ? 16 : 10} 3`, stroke: color, "stroke-width": 1.2, "stroke-linecap": "round" });
      add("right", "path", { d: `M90 118 l${variant === "long" ? 16 : 10} -3 M90 122 l${variant === "long" ? 16 : 10} 3`, stroke: color, "stroke-width": 1.2, "stroke-linecap": "round" });
      break;
    default:
      break;
  }
  for (const layer of layers) layer.attrs.opacity = (layer.attrs.opacity ?? 1) * Math.min(Math.max(scale, 0.25), 2);
  return layers;
}

function accessoryLayer(accessory) {
  const color = accessory.color || "#f2c166";
  const layers = [];
  const add = (key, tag, attrs) => layers.push({ key: `accessory-${accessory.accessoryId}-${key}`, kind: "accessory", accessoryId: accessory.accessoryId, tag, attrs });
  switch (accessory.accessoryId) {
    case "glasses-round":
      add("left", "circle", { cx: 70, cy: 102, r: 8, fill: "none", stroke: color, "stroke-width": 2 });
      add("right", "circle", { cx: 90, cy: 102, r: 8, fill: "none", stroke: color, "stroke-width": 2 });
      add("bridge", "line", { x1: 78, y1: 102, x2: 82, y2: 102, stroke: color, "stroke-width": 2 });
      break;
    case "glasses-square":
      add("left", "rect", { x: 62, y: 95, width: 14, height: 12, rx: 2, fill: "none", stroke: color, "stroke-width": 2 });
      add("right", "rect", { x: 84, y: 95, width: 14, height: 12, rx: 2, fill: "none", stroke: color, "stroke-width": 2 });
      add("bridge", "line", { x1: 76, y1: 101, x2: 84, y2: 101, stroke: color, "stroke-width": 2 });
      break;
    case "earrings-hoop":
      add("left", "circle", { cx: 52, cy: 110, r: 4, fill: "none", stroke: color, "stroke-width": 2 });
      add("right", "circle", { cx: 108, cy: 110, r: 4, fill: "none", stroke: color, "stroke-width": 2 });
      break;
    case "necklace-pendant":
      add("chain", "path", { d: "M68 144 q12 12 24 0", fill: "none", stroke: color, "stroke-width": 2 });
      add("pendant", "circle", { cx: 80, cy: 152, r: 3.5, fill: color });
      break;
    case "hat-beanie":
      add("cap", "path", { d: "M54 78 q26 -30 52 0 q-26 -12 -52 0 Z", fill: color });
      add("brim", "rect", { x: 52, y: 76, width: 56, height: 8, rx: 4, fill: color, opacity: 0.8 });
      break;
    case "scarf-light":
      add("wrap", "rect", { x: 66, y: 138, width: 28, height: 10, rx: 5, fill: color, opacity: 0.85 });
      add("tail", "path", { d: "M92 144 l8 18 l-6 2 l-9 -17 Z", fill: color, opacity: 0.7 });
      break;
    case "bag-shoulder":
      add("strap", "line", { x1: 96, y1: 152, x2: 112, y2: 196, stroke: color, "stroke-width": 3 });
      add("bag", "rect", { x: 104, y: 188, width: 22, height: 16, rx: 4, fill: color, opacity: 0.8 });
      break;
    default:
      break;
  }
  return layers;
}

/**
 * Deterministic SVG layer descriptors for the avatar preview.
 * Returns [] for an invalid avatar; never touches the DOM.
 */
export function buildAvatarLayers(avatar) {
  if (validateAvatar(avatar).length) return [];
  const { body, face } = avatar;
  const head = HEAD_SHAPES[face.faceShape] ?? HEAD_SHAPES.oval;
  const layers = [];
  const push = (key, kind, tag, attrs) => layers.push({ key, kind, tag, attrs });

  push("backdrop", "frame", "rect", { x: 0, y: 0, width: 160, height: 220, rx: 12, fill: "#0f1a1e" });
  push("glow", "frame", "ellipse", { cx: 80, cy: 118, rx: 52, ry: 62, fill: "#16262b" });
  for (const trait of avatar.traits.filter(entry => entry.traitId === "wings")) {
    for (const layer of traitLayer(trait, head)) layers.push(layer);
  }
  push("torso", "body", "path", { d: "M56 220 L60 150 Q80 136 100 150 L104 220 Z", fill: "#243138" });
  push("neck", "body", "rect", { x: 74, y: 126, width: 12, height: 20, rx: 5, fill: body.skinTone });
  push("head", "face", "ellipse", { cx: 80, cy: 100, rx: head[0], ry: head[1], fill: body.skinTone });
  const hairPath = HAIR_PATHS[body.hair.styleId] ?? HAIR_PATHS["short-cropped"];
  if (hairPath) push("hair", "face", "path", { d: hairPath, fill: body.hair.color });
  push("brow-left", "face", "rect", { x: 64, y: 92, width: 12, height: 2.4, rx: 1.2, fill: body.hair.color });
  push("brow-right", "face", "rect", { x: 84, y: 92, width: 12, height: 2.4, rx: 1.2, fill: body.hair.color });
  const eyeRy = face.eyeShape === "round" ? 4 : face.eyeShape === "wide" ? 4.5 : 3.2;
  const eyeRx = face.eyeShape === "hooded" ? 5 : 6;
  for (const side of ["left", "right"]) {
    const cx = side === "left" ? 70 : 90;
    push(`eye-${side}`, "face", "ellipse", { cx, cy: 102, rx: eyeRx, ry: eyeRy, fill: "#f7f2e8" });
    push(`pupil-${side}`, "face", "circle", { cx, cy: 102, r: 2.2, fill: body.eyeColor });
  }
  push("nose", "face", "path", { d: face.noseShape === "button" ? "M78 112 q2 3 4 0" : face.noseShape === "wide" ? "M76 110 q4 5 8 0" : "M80 108 l0 6 q-2 2 -4 0", stroke: "#6d4432", "stroke-width": 1.6, fill: "none", "stroke-linecap": "round" });
  push("mouth", "face", "path", { d: face.mouthShape === "smile" ? "M72 122 q8 6 16 0" : face.mouthShape === "full" ? "M71 122 q9 8 18 0" : face.mouthShape === "thin" ? "M73 123 q7 2 14 0" : "M73 123 q7 3 14 0", stroke: "#7a3b33", "stroke-width": 2, fill: "none", "stroke-linecap": "round" });

  for (const trait of avatar.traits) {
    if (trait.traitId === "wings") continue;
    for (const layer of traitLayer(trait, head)) layers.push(layer);
  }
  for (const accessory of avatar.accessories) {
    for (const layer of accessoryLayer(accessory)) layers.push(layer);
  }
  return layers;
}

/** Query the avatar studio elements (one place for ids). */
export function getAvatarDomElements(root) {
  const byId = id => root.querySelector(`#${id}`);
  return {
    avatarPanel: byId("avatar-panel"),
    avatarClose: byId("avatar-close"),
    avatarPreview: byId("avatar-preview"),
    avatarDescription: byId("avatar-description"),
    avatarStatus: byId("avatar-status"),
    avatarPreset: byId("avatar-preset"),
    avatarBuild: byId("avatar-build"),
    avatarHeight: byId("avatar-height"),
    avatarFaceShape: byId("avatar-face-shape"),
    avatarEyeShape: byId("avatar-eye-shape"),
    avatarTraitList: byId("avatar-trait-list"),
    avatarAccessoryList: byId("avatar-accessory-list"),
    avatarReset: byId("avatar-reset")
  };
}

export function createAvatarPanel({ dom, actions, getBrowserStorage }) {
  const elements = dom ?? {};
  const SVG_NS = "http://www.w3.org/2000/svg";
  let avatar = createPresetAvatar("realistic-everyday");
  let returnFocus = null;

  const isOpen = () => Boolean(elements.avatarPanel) && elements.avatarPanel.hidden === false;

  function setStatus(message) {
    if (elements.avatarStatus) elements.avatarStatus.textContent = message;
  }

  function renderPreview() {
    if (!elements.avatarPreview || typeof document === "undefined") return;
    elements.avatarPreview.replaceChildren();
    for (const layer of buildAvatarLayers(avatar)) {
      if (!SVG_TAGS.has(layer.tag)) continue;
      const node = document.createElementNS(SVG_NS, layer.tag);
      for (const [name, value] of Object.entries(layer.attrs)) node.setAttribute(name, String(value));
      node.dataset.layerKey = layer.key;
      elements.avatarPreview.append(node);
    }
  }

  function renderControls() {
    if (elements.avatarBuild) elements.avatarBuild.value = avatar.body.build;
    if (elements.avatarHeight) elements.avatarHeight.value = String(avatar.body.heightMeters);
    if (elements.avatarFaceShape) elements.avatarFaceShape.value = avatar.face.faceShape;
    if (elements.avatarEyeShape) elements.avatarEyeShape.value = avatar.face.eyeShape;
    for (const chip of elements.avatarTraitList?.children ?? []) {
      const active = avatar.traits.find(trait => trait.traitId === chip.dataset.traitId) ?? null;
      chip.setAttribute("aria-pressed", String(Boolean(active)));
      chip.dataset.variantId = active?.variantId ?? "";
    }
    for (const chip of elements.avatarAccessoryList?.children ?? []) {
      chip.setAttribute("aria-pressed", String(avatar.accessories.some(accessory => accessory.accessoryId === chip.dataset.accessoryId)));
    }
  }

  function render() {
    renderPreview();
    renderControls();
    if (elements.avatarDescription) elements.avatarDescription.textContent = describeAvatarStudio(avatar);
    const saved = saveStoredAvatar(getBrowserStorage?.(), avatar);
    setStatus(saved.ok ? "Saved on this device." : `Not saved: ${saved.error}`);
  }

  function apply(result) {
    if (!result.ok) {
      setStatus(result.errors[0]);
      return;
    }
    avatar = result.avatar;
    render();
  }

  function isFocusableReturnTarget(el) {
    return Boolean(
      el &&
      typeof el.focus === "function" &&
      el.isConnected !== false &&
      el.hidden !== true &&
      el.offsetParent !== null &&
      (typeof el.closest !== "function" || !el.closest("[hidden]")) &&
      (typeof document === "undefined" || el !== document.body)
    );
  }

  function open({ returnFocus: explicitReturnFocus } = {}) {
    const capturedFocus = explicitReturnFocus ?? (typeof document !== "undefined" ? document.activeElement : null);
    const stored = loadStoredAvatar(getBrowserStorage?.());
    if (stored.ok) avatar = stored.avatar;
    returnFocus = capturedFocus;
    render();
    if (elements.avatarPanel) elements.avatarPanel.hidden = false;
    elements.avatarClose?.focus();
    return { ok: true, restored: stored.ok };
  }

  function close({ restoreFocus = true } = {}) {
    if (!isOpen()) return;
    elements.avatarPanel.hidden = true;
    if (restoreFocus) {
      const target = isFocusableReturnTarget(returnFocus)
        ? returnFocus
        : isFocusableReturnTarget(elements.menuButton)
          ? elements.menuButton
          : null;
      target?.focus();
    }
    returnFocus = null;
  }

  function bindEvents() {
    elements.avatarClose?.addEventListener("click", () => close());
    elements.avatarPreset?.addEventListener("change", event => {
      avatar = createPresetAvatar(event.target.value);
      render();
    });
    elements.avatarBuild?.addEventListener("change", event => apply(setAvatarBodyField(avatar, "build", event.target.value)));
    elements.avatarHeight?.addEventListener("input", event => apply(setAvatarBodyField(avatar, "heightMeters", Number(event.target.value))));
    elements.avatarFaceShape?.addEventListener("change", event => apply(setAvatarFaceField(avatar, "faceShape", event.target.value)));
    elements.avatarEyeShape?.addEventListener("change", event => apply(setAvatarFaceField(avatar, "eyeShape", event.target.value)));
    elements.avatarTraitList?.addEventListener("click", event => {
      const chip = event.target.closest?.("button[data-trait-id]");
      if (!chip) return;
      const traitId = chip.dataset.traitId;
      const active = avatar.traits.some(trait => trait.traitId === traitId);
      if (!active) apply(cycleAvatarTrait(avatar, traitId));
      else if (event.shiftKey) apply(removeAvatarTrait(avatar, traitId));
      else apply(cycleAvatarTrait(avatar, traitId));
    });
    elements.avatarAccessoryList?.addEventListener("click", event => {
      const chip = event.target.closest?.("button[data-accessory-id]");
      if (chip) apply(toggleAvatarAccessory(avatar, chip.dataset.accessoryId));
    });
    elements.avatarReset?.addEventListener("click", () => {
      avatar = createPresetAvatar(elements.avatarPreset?.value ?? "realistic-everyday");
      render();
    });
  }

  /** Populate static options/checkbox chips once the DOM exists. */
  function initialize() {
    if (typeof document === "undefined") return;
    const fillSelect = (select, values, labeler = value => value) => {
      if (!select) return;
      select.replaceChildren();
      for (const value of values) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = labeler(value);
        select.append(option);
      }
    };
    fillSelect(elements.avatarPreset, listAvatarStudioPresets().map(preset => preset.presetId), id => listAvatarStudioPresets().find(preset => preset.presetId === id)?.label ?? id);
    fillSelect(elements.avatarBuild, AVATAR_BUILDS);
    fillSelect(elements.avatarFaceShape, AVATAR_FACE_SHAPES);
    fillSelect(elements.avatarEyeShape, AVATAR_EYE_SHAPES);
    if (elements.avatarTraitList) {
      elements.avatarTraitList.replaceChildren();
      for (const trait of AVATAR_TRAITS) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "avatar-chip";
        chip.dataset.traitId = trait.traitId;
        chip.setAttribute("aria-pressed", "false");
        chip.textContent = trait.label;
        elements.avatarTraitList.append(chip);
      }
    }
    if (elements.avatarAccessoryList) {
      elements.avatarAccessoryList.replaceChildren();
      for (const accessory of AVATAR_ACCESSORIES) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "avatar-chip";
        chip.dataset.accessoryId = accessory.accessoryId;
        chip.setAttribute("aria-pressed", "false");
        chip.textContent = accessory.label;
        elements.avatarAccessoryList.append(chip);
      }
    }
  }

  return {
    version: AVATAR_PANEL_VERSION,
    open,
    close,
    isOpen,
    bindEvents,
    initialize,
    getAvatar: () => structuredClone(avatar),
    setAvatarForTest(next) {
      avatar = next;
    }
  };
}
