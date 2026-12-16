// Unrestricted expressive avatar schema and validator.
// Pure and platform-neutral: no DOM, WebGL, storage, network, or executable content.
//
// Validation enforces structure, bounded numeric ranges, and known declarative
// catalogs only. It never restricts identity: every build may combine with every
// hair, face, accessory, and expressive trait (horns, tail, fangs, and more).

export const AVATAR_BUILDER_VERSION = 1;
export const AVATAR_SCHEMA_VERSION = 1;
export const AVATAR_MAX_TRAITS = 16;
export const AVATAR_MAX_ACCESSORIES = 8;
export const AVATAR_MAX_DISPLAY_NAME = 60;
export const AVATAR_MIN_HEIGHT_METERS = 0.9;
export const AVATAR_MAX_HEIGHT_METERS = 2.4;
export const AVATAR_MIN_TRAIT_SCALE = 0.25;
export const AVATAR_MAX_TRAIT_SCALE = 2;

export const AVATAR_BUILDS = Object.freeze(["slim", "average", "athletic", "curvy", "broad"]);
export const AVATAR_HAIR_STYLES = Object.freeze([
  "short-cropped",
  "wavy-shoulder",
  "curly-volume",
  "straight-long",
  "braided",
  "buzzed",
  "bald"
]);
export const AVATAR_FACE_SHAPES = Object.freeze(["oval", "round", "square", "heart", "diamond", "long"]);
export const AVATAR_EYE_SHAPES = Object.freeze(["almond", "round", "hooded", "wide", "upturned", "downturned"]);
export const AVATAR_BROW_SHAPES = Object.freeze(["soft", "straight", "arched", "thick", "thin"]);
export const AVATAR_NOSE_SHAPES = Object.freeze(["straight", "button", "wide", "aquiline", "flat"]);
export const AVATAR_MOUTH_SHAPES = Object.freeze(["smile", "neutral", "full", "thin", "upturned"]);

// Declarative trait catalog: expressive features are selected from these
// bounded variants, then tinted and scaled. No trait supplies executable code.
export const AVATAR_TRAITS = Object.freeze([
  Object.freeze({ traitId: "horns", label: "Horns", slot: "head", variants: Object.freeze(["curved", "straight", "spiral", "short"]) }),
  Object.freeze({ traitId: "tail", label: "Tail", slot: "body", variants: Object.freeze(["long", "short", "fluffy", "tufted"]) }),
  Object.freeze({ traitId: "fangs", label: "Fangs", slot: "mouth", variants: Object.freeze(["small", "prominent"]) }),
  Object.freeze({ traitId: "ears", label: "Ears", slot: "head", variants: Object.freeze(["pointed", "round", "long"]) }),
  Object.freeze({ traitId: "wings", label: "Wings", slot: "back", variants: Object.freeze(["feather", "membrane", "small"]) }),
  Object.freeze({ traitId: "claws", label: "Claws", slot: "hands", variants: Object.freeze(["soft", "sharp"]) }),
  Object.freeze({ traitId: "scales", label: "Scales", slot: "body", variants: Object.freeze(["fine", "bold"]) }),
  Object.freeze({ traitId: "antlers", label: "Antlers", slot: "head", variants: Object.freeze(["branching", "simple"]) }),
  Object.freeze({ traitId: "fins", label: "Fins", slot: "body", variants: Object.freeze(["dorsal", "side"]) }),
  Object.freeze({ traitId: "whiskers", label: "Whiskers", slot: "face", variants: Object.freeze(["short", "long"]) })
]);

export const AVATAR_ACCESSORIES = Object.freeze([
  Object.freeze({ accessoryId: "glasses-round", label: "Round glasses", slot: "face" }),
  Object.freeze({ accessoryId: "glasses-square", label: "Square glasses", slot: "face" }),
  Object.freeze({ accessoryId: "earrings-hoop", label: "Hoop earrings", slot: "ears" }),
  Object.freeze({ accessoryId: "necklace-pendant", label: "Pendant necklace", slot: "neck" }),
  Object.freeze({ accessoryId: "hat-beanie", label: "Beanie", slot: "head" }),
  Object.freeze({ accessoryId: "scarf-light", label: "Light scarf", slot: "neck" }),
  Object.freeze({ accessoryId: "bag-shoulder", label: "Shoulder bag", slot: "body" })
]);

const AVATAR_KEYS = new Set(["version", "avatarId", "displayName", "body", "face", "traits", "accessories"]);
const BODY_KEYS = new Set(["heightMeters", "build", "skinTone", "eyeColor", "hair"]);
const HAIR_KEYS = new Set(["styleId", "color"]);
const FACE_KEYS = new Set(["faceShape", "eyeShape", "browShape", "noseShape", "mouthShape"]);
const TRAIT_KEYS = new Set(["traitId", "variantId", "color", "scale"]);
const ACCESSORY_KEYS = new Set(["accessoryId", "slot", "color"]);

const AVATAR_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const CONTROL_CHARS_PATTERN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

const TRAIT_BY_ID = new Map(AVATAR_TRAITS.map(trait => [trait.traitId, trait]));
const ACCESSORY_BY_ID = new Map(AVATAR_ACCESSORIES.map(accessory => [accessory.accessoryId, accessory]));

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function checkKeys(value, allowed, label, errors) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}: unknown field "${key}"`);
  }
  for (const key of allowed) {
    if (!(key in value)) errors.push(`${label}: missing field "${key}"`);
  }
}

function isPrintableText(value, minLength, maxLength) {
  if (typeof value !== "string") return false;
  if (CONTROL_CHARS_PATTERN.test(value)) return false;
  const trimmed = value.trim();
  return trimmed.length >= minLength && value.length <= maxLength;
}

function isColor(value) {
  return typeof value === "string" && COLOR_PATTERN.test(value);
}

function isAvatarId(value) {
  return typeof value === "string" && AVATAR_ID_PATTERN.test(value);
}

function validateBody(body, errors) {
  if (!isPlainObject(body)) {
    errors.push("avatar.body: expected a plain object");
    return;
  }
  checkKeys(body, BODY_KEYS, "avatar.body", errors);
  if (!isFiniteNumber(body.heightMeters) || body.heightMeters < AVATAR_MIN_HEIGHT_METERS || body.heightMeters > AVATAR_MAX_HEIGHT_METERS) {
    errors.push(`avatar.body.heightMeters: expected a number from ${AVATAR_MIN_HEIGHT_METERS} to ${AVATAR_MAX_HEIGHT_METERS}`);
  }
  if (!AVATAR_BUILDS.includes(body.build)) {
    errors.push(`avatar.body.build: expected one of ${AVATAR_BUILDS.join(", ")}`);
  }
  if (!isColor(body.skinTone)) errors.push("avatar.body.skinTone: expected a #rrggbb color");
  if (!isColor(body.eyeColor)) errors.push("avatar.body.eyeColor: expected a #rrggbb color");
  if (!isPlainObject(body.hair)) {
    errors.push("avatar.body.hair: expected a plain object");
  } else {
    checkKeys(body.hair, HAIR_KEYS, "avatar.body.hair", errors);
    if (!AVATAR_HAIR_STYLES.includes(body.hair.styleId)) {
      errors.push(`avatar.body.hair.styleId: expected one of ${AVATAR_HAIR_STYLES.join(", ")}`);
    }
    if (!isColor(body.hair.color)) errors.push("avatar.body.hair.color: expected a #rrggbb color");
  }
}

function validateFace(face, errors) {
  if (!isPlainObject(face)) {
    errors.push("avatar.face: expected a plain object");
    return;
  }
  checkKeys(face, FACE_KEYS, "avatar.face", errors);
  if (!AVATAR_FACE_SHAPES.includes(face.faceShape)) {
    errors.push(`avatar.face.faceShape: expected one of ${AVATAR_FACE_SHAPES.join(", ")}`);
  }
  if (!AVATAR_EYE_SHAPES.includes(face.eyeShape)) {
    errors.push(`avatar.face.eyeShape: expected one of ${AVATAR_EYE_SHAPES.join(", ")}`);
  }
  if (!AVATAR_BROW_SHAPES.includes(face.browShape)) {
    errors.push(`avatar.face.browShape: expected one of ${AVATAR_BROW_SHAPES.join(", ")}`);
  }
  if (!AVATAR_NOSE_SHAPES.includes(face.noseShape)) {
    errors.push(`avatar.face.noseShape: expected one of ${AVATAR_NOSE_SHAPES.join(", ")}`);
  }
  if (!AVATAR_MOUTH_SHAPES.includes(face.mouthShape)) {
    errors.push(`avatar.face.mouthShape: expected one of ${AVATAR_MOUTH_SHAPES.join(", ")}`);
  }
}

function validateTraits(traits, errors) {
  if (!Array.isArray(traits)) {
    errors.push("avatar.traits: expected an array");
    return;
  }
  if (traits.length > AVATAR_MAX_TRAITS) {
    errors.push(`avatar.traits: at most ${AVATAR_MAX_TRAITS} traits are allowed`);
  }
  const seen = new Set();
  for (let index = 0; index < traits.length; index += 1) {
    const trait = traits[index];
    const label = `avatar.traits[${index}]`;
    if (!isPlainObject(trait)) {
      errors.push(`${label}: expected a plain object`);
      continue;
    }
    checkKeys(trait, TRAIT_KEYS, label, errors);
    const catalogEntry = TRAIT_BY_ID.get(trait.traitId);
    if (!catalogEntry) {
      errors.push(`${label}.traitId: unknown trait "${String(trait.traitId)}"`);
    } else {
      if (seen.has(trait.traitId)) errors.push(`${label}.traitId: duplicate trait "${trait.traitId}"`);
      seen.add(trait.traitId);
      if (!catalogEntry.variants.includes(trait.variantId)) {
        errors.push(`${label}.variantId: expected one of ${catalogEntry.variants.join(", ")} for ${trait.traitId}`);
      }
    }
    if (!isColor(trait.color)) errors.push(`${label}.color: expected a #rrggbb color`);
    if (!isFiniteNumber(trait.scale) || trait.scale < AVATAR_MIN_TRAIT_SCALE || trait.scale > AVATAR_MAX_TRAIT_SCALE) {
      errors.push(`${label}.scale: expected a number from ${AVATAR_MIN_TRAIT_SCALE} to ${AVATAR_MAX_TRAIT_SCALE}`);
    }
  }
}

function validateAccessories(accessories, errors) {
  if (!Array.isArray(accessories)) {
    errors.push("avatar.accessories: expected an array");
    return;
  }
  if (accessories.length > AVATAR_MAX_ACCESSORIES) {
    errors.push(`avatar.accessories: at most ${AVATAR_MAX_ACCESSORIES} accessories are allowed`);
  }
  const seen = new Set();
  for (let index = 0; index < accessories.length; index += 1) {
    const accessory = accessories[index];
    const label = `avatar.accessories[${index}]`;
    if (!isPlainObject(accessory)) {
      errors.push(`${label}: expected a plain object`);
      continue;
    }
    checkKeys(accessory, ACCESSORY_KEYS, label, errors);
    const catalogEntry = ACCESSORY_BY_ID.get(accessory.accessoryId);
    if (!catalogEntry) {
      errors.push(`${label}.accessoryId: unknown accessory "${String(accessory.accessoryId)}"`);
    } else {
      if (seen.has(accessory.accessoryId)) errors.push(`${label}.accessoryId: duplicate accessory "${accessory.accessoryId}"`);
      seen.add(accessory.accessoryId);
      if (accessory.slot !== catalogEntry.slot) {
        errors.push(`${label}.slot: expected "${catalogEntry.slot}" for ${accessory.accessoryId}`);
      }
    }
    if (!isColor(accessory.color)) errors.push(`${label}.color: expected a #rrggbb color`);
  }
}

export function validateAvatar(avatar) {
  const errors = [];
  if (!isPlainObject(avatar)) return ["avatar: expected a plain object"];
  checkKeys(avatar, AVATAR_KEYS, "avatar", errors);
  if (avatar.version !== AVATAR_SCHEMA_VERSION) {
    errors.push(`avatar.version: expected ${AVATAR_SCHEMA_VERSION}`);
  }
  if (!isAvatarId(avatar.avatarId)) {
    errors.push("avatar.avatarId: expected a 2-64 character lowercase id");
  }
  if (!isPrintableText(avatar.displayName, 1, AVATAR_MAX_DISPLAY_NAME)) {
    errors.push(`avatar.displayName: expected 1-${AVATAR_MAX_DISPLAY_NAME} printable characters`);
  }
  validateBody(avatar.body, errors);
  validateFace(avatar.face, errors);
  validateTraits(avatar.traits, errors);
  validateAccessories(avatar.accessories, errors);
  return errors;
}

const AVATAR_PRESETS = Object.freeze([
  Object.freeze({
    presetId: "realistic-everyday",
    label: "Realistic Everyday",
    description: "A grounded everyday look with no expressive traits.",
    avatar: Object.freeze({
      version: 1,
      avatarId: "preset-realistic-everyday",
      displayName: "Everyday",
      body: Object.freeze({
        heightMeters: 1.72,
        build: "average",
        skinTone: "#c68863",
        eyeColor: "#4a2c17",
        hair: Object.freeze({ styleId: "short-cropped", color: "#2b1b12" })
      }),
      face: Object.freeze({ faceShape: "oval", eyeShape: "almond", browShape: "soft", noseShape: "straight", mouthShape: "neutral" }),
      traits: Object.freeze([]),
      accessories: Object.freeze([])
    })
  }),
  Object.freeze({
    presetId: "realistic-expressive",
    label: "Realistic Expressive",
    description: "A realistic likeness with a warm palette and round glasses.",
    avatar: Object.freeze({
      version: 1,
      avatarId: "preset-realistic-expressive",
      displayName: "Expressive",
      body: Object.freeze({
        heightMeters: 1.64,
        build: "curvy",
        skinTone: "#8d5524",
        eyeColor: "#2f5d50",
        hair: Object.freeze({ styleId: "curly-volume", color: "#1c1110" })
      }),
      face: Object.freeze({ faceShape: "heart", eyeShape: "upturned", browShape: "arched", noseShape: "button", mouthShape: "smile" }),
      traits: Object.freeze([]),
      accessories: Object.freeze([
        Object.freeze({ accessoryId: "glasses-round", slot: "face", color: "#222222" })
      ])
    })
  }),
  Object.freeze({
    presetId: "fantastical-horns",
    label: "Fantastical Horns",
    description: "Curved horns, a long tail, and small fangs over a realistic base.",
    avatar: Object.freeze({
      version: 1,
      avatarId: "preset-fantastical-horns",
      displayName: "Horned Wanderer",
      body: Object.freeze({
        heightMeters: 1.86,
        build: "athletic",
        skinTone: "#b06f4a",
        eyeColor: "#c9a227",
        hair: Object.freeze({ styleId: "braided", color: "#3a2418" })
      }),
      face: Object.freeze({ faceShape: "square", eyeShape: "hooded", browShape: "thick", noseShape: "wide", mouthShape: "full" }),
      traits: Object.freeze([
        Object.freeze({ traitId: "horns", variantId: "curved", color: "#d8c3a5", scale: 1 }),
        Object.freeze({ traitId: "tail", variantId: "long", color: "#6b4226", scale: 1 }),
        Object.freeze({ traitId: "fangs", variantId: "small", color: "#f5f0e6", scale: 0.8 })
      ]),
      accessories: Object.freeze([
        Object.freeze({ accessoryId: "necklace-pendant", slot: "neck", color: "#c9a227" })
      ])
    })
  }),
  Object.freeze({
    presetId: "fantastical-wild",
    label: "Fantastical Wild",
    description: "Antlers, membrane wings, claws, scales, and whiskers composed freely.",
    avatar: Object.freeze({
      version: 1,
      avatarId: "preset-fantastical-wild",
      displayName: "Wild Mask",
      body: Object.freeze({
        heightMeters: 1.58,
        build: "slim",
        skinTone: "#6f8f6a",
        eyeColor: "#e0b13c",
        hair: Object.freeze({ styleId: "bald", color: "#000000" })
      }),
      face: Object.freeze({ faceShape: "long", eyeShape: "wide", browShape: "thin", noseShape: "flat", mouthShape: "thin" }),
      traits: Object.freeze([
        Object.freeze({ traitId: "antlers", variantId: "branching", color: "#c2a878", scale: 1.2 }),
        Object.freeze({ traitId: "wings", variantId: "membrane", color: "#4b3b63", scale: 1.5 }),
        Object.freeze({ traitId: "claws", variantId: "soft", color: "#e8e0d0", scale: 0.7 }),
        Object.freeze({ traitId: "scales", variantId: "fine", color: "#3f6b4a", scale: 1 }),
        Object.freeze({ traitId: "whiskers", variantId: "long", color: "#f0ead6", scale: 0.5 })
      ]),
      accessories: Object.freeze([
        Object.freeze({ accessoryId: "hat-beanie", slot: "head", color: "#7a4b2a" })
      ])
    })
  })
]);

export function listAvatarPresets() {
  return AVATAR_PRESETS.map(preset => ({
    presetId: preset.presetId,
    label: preset.label,
    description: preset.description
  }));
}

export function getAvatarPreset(presetId) {
  const preset = AVATAR_PRESETS.find(entry => entry.presetId === presetId);
  if (!preset) return null;
  return {
    presetId: preset.presetId,
    label: preset.label,
    description: preset.description,
    avatar: structuredClone(preset.avatar)
  };
}

export function createAvatarFromPreset(presetId, options = {}) {
  const preset = getAvatarPreset(presetId);
  if (!preset) throw new Error(`Unknown avatar preset: ${String(presetId)}`);
  const config = isPlainObject(options) ? options : {};
  const avatar = {
    ...preset.avatar,
    avatarId: config.avatarId === undefined ? preset.avatar.avatarId : config.avatarId,
    displayName: config.displayName === undefined ? preset.avatar.displayName : config.displayName
  };
  if (config.traits !== undefined) avatar.traits = structuredClone(config.traits);
  const errors = validateAvatar(avatar);
  if (errors.length) throw new Error(`Invalid avatar: ${errors.join("; ")}`);
  return avatar;
}

export function withAvatarTraits(avatar, traits) {
  const errors = validateAvatar(avatar);
  if (errors.length) throw new Error(`Invalid avatar: ${errors.join("; ")}`);
  if (!Array.isArray(traits)) throw new Error("Invalid traits: expected an array.");
  const next = {
    ...structuredClone(avatar),
    traits: [...structuredClone(avatar.traits), ...structuredClone(traits)]
  };
  const nextErrors = validateAvatar(next);
  if (nextErrors.length) throw new Error(`Invalid avatar: ${nextErrors.join("; ")}`);
  return next;
}

export function parseAvatar(raw) {
  if (typeof raw !== "string") {
    return { ok: false, avatar: null, errors: ["avatar: expected JSON text"] };
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, avatar: null, errors: ["avatar: invalid JSON"] };
  }
  const errors = validateAvatar(data);
  if (errors.length) return { ok: false, avatar: null, errors };
  return { ok: true, avatar: structuredClone(data), errors: [] };
}

export function serializeAvatar(avatar) {
  const errors = validateAvatar(avatar);
  if (errors.length) throw new Error(`Invalid avatar: ${errors.join("; ")}`);
  return JSON.stringify(avatar);
}

export function describeAvatar(avatar) {
  const errors = validateAvatar(avatar);
  if (errors.length) return `Avatar unavailable: ${errors[0]}`;
  const traitLabel = avatar.traits.length === 0
    ? "no custom traits"
    : avatar.traits.map(trait => trait.traitId).join(", ");
  const accessoryLabel = `${avatar.accessories.length} accessor${avatar.accessories.length === 1 ? "y" : "ies"}`;
  return `Avatar "${avatar.displayName}" (${avatar.avatarId}): ${avatar.body.build} build at ${avatar.body.heightMeters} m, ${traitLabel}, ${accessoryLabel}.`;
}
