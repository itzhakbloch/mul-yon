import assert from "node:assert/strict";
import {
  AVATAR_ACCESSORIES,
  AVATAR_BROW_SHAPES,
  AVATAR_BUILDER_VERSION,
  AVATAR_BUILDS,
  AVATAR_EYE_SHAPES,
  AVATAR_FACE_SHAPES,
  AVATAR_HAIR_STYLES,
  AVATAR_MAX_ACCESSORIES,
  AVATAR_MAX_DISPLAY_NAME,
  AVATAR_MAX_HEIGHT_METERS,
  AVATAR_MAX_TRAITS,
  AVATAR_MAX_TRAIT_SCALE,
  AVATAR_MIN_HEIGHT_METERS,
  AVATAR_MIN_TRAIT_SCALE,
  AVATAR_MOUTH_SHAPES,
  AVATAR_NOSE_SHAPES,
  AVATAR_SCHEMA_VERSION,
  AVATAR_TRAITS,
  createAvatarFromPreset,
  describeAvatar,
  getAvatarPreset,
  listAvatarPresets,
  parseAvatar,
  serializeAvatar,
  validateAvatar,
  withAvatarTraits
} from "../public/src/avatar-builder.js";

const clone = value => structuredClone(value);

assert.equal(AVATAR_BUILDER_VERSION, 1);
assert.equal(AVATAR_SCHEMA_VERSION, 1);
assert.ok(AVATAR_BUILDS.includes("broad"));
assert.ok(AVATAR_HAIR_STYLES.includes("bald"));
assert.ok(AVATAR_FACE_SHAPES.length > 0);
assert.ok(AVATAR_EYE_SHAPES.length > 0);
assert.ok(AVATAR_BROW_SHAPES.length > 0);
assert.ok(AVATAR_NOSE_SHAPES.length > 0);
assert.ok(AVATAR_MOUTH_SHAPES.length > 0);
assert.ok(AVATAR_TRAITS.some(trait => trait.traitId === "horns"));
assert.ok(AVATAR_TRAITS.some(trait => trait.traitId === "tail"));
assert.ok(AVATAR_TRAITS.some(trait => trait.traitId === "fangs"));
assert.ok(AVATAR_ACCESSORIES.some(accessory => accessory.accessoryId === "glasses-round"));

// ---- Presets ----
const presetSummaries = listAvatarPresets();
assert.equal(presetSummaries.length, 4);
assert.ok(presetSummaries.some(preset => preset.presetId === "realistic-everyday"));
assert.equal(getAvatarPreset("missing-preset"), null);
for (const summary of presetSummaries) {
  const preset = getAvatarPreset(summary.presetId);
  assert.deepEqual(validateAvatar(preset.avatar), []);
  const created = createAvatarFromPreset(summary.presetId);
  assert.deepEqual(validateAvatar(created), []);
}
const realistic = createAvatarFromPreset("realistic-everyday", { avatarId: "avatar-custom", displayName: "Custom" });
assert.equal(realistic.avatarId, "avatar-custom");
assert.equal(realistic.displayName, "Custom");
assert.equal(realistic.traits.length, 0);
const fantastical = createAvatarFromPreset("fantastical-horns");
assert.deepEqual(fantastical.traits.map(trait => trait.traitId), ["horns", "tail", "fangs"]);
assert.throws(() => createAvatarFromPreset("missing-preset"), /Unknown avatar preset/);
assert.throws(() => createAvatarFromPreset("realistic-everyday", { avatarId: "Bad Id" }), /Invalid avatar/);

// ---- Base schema validation ----
const base = createAvatarFromPreset("realistic-everyday");
assert.deepEqual(validateAvatar(base), []);
assert.deepEqual(validateAvatar(null), ["avatar: expected a plain object"]);

const unknownTop = clone(base);
unknownTop.extra = true;
assert.ok(validateAvatar(unknownTop).some(error => /unknown field "extra"/.test(error)));

const missingTop = clone(base);
delete missingTop.face;
assert.ok(validateAvatar(missingTop).some(error => /missing field "face"/.test(error)));

const badVersion = clone(base);
badVersion.version = 2;
assert.ok(validateAvatar(badVersion).some(error => /version/.test(error)));

const badId = clone(base);
badId.avatarId = "A";
assert.ok(validateAvatar(badId).some(error => /avatarId/.test(error)));

for (const badName of ["", "x".repeat(AVATAR_MAX_DISPLAY_NAME + 1), "bad\u0000name", 7]) {
  const avatar = clone(base);
  avatar.displayName = badName;
  assert.ok(validateAvatar(avatar).some(error => /displayName/.test(error)), `displayName ${String(badName)} must fail`);
}

// ---- Body validation ----
for (const badHeight of [AVATAR_MIN_HEIGHT_METERS - 0.01, AVATAR_MAX_HEIGHT_METERS + 0.01, "1.7", NaN]) {
  const avatar = clone(base);
  avatar.body.heightMeters = badHeight;
  assert.ok(validateAvatar(avatar).some(error => /heightMeters/.test(error)));
}
const badBuild = clone(base);
badBuild.body.build = "unknown";
assert.ok(validateAvatar(badBuild).some(error => /build/.test(error)));
const badSkin = clone(base);
badSkin.body.skinTone = "brown";
assert.ok(validateAvatar(badSkin).some(error => /skinTone/.test(error)));
const badEye = clone(base);
badEye.body.eyeColor = "#12345";
assert.ok(validateAvatar(badEye).some(error => /eyeColor/.test(error)));
const badHairStyle = clone(base);
badHairStyle.body.hair.styleId = "mohawk";
assert.ok(validateAvatar(badHairStyle).some(error => /hair.styleId/.test(error)));
const badHairField = clone(base);
badHairField.body.hair.extra = true;
assert.ok(validateAvatar(badHairField).some(error => /unknown field "extra"/.test(error)));

// ---- Face validation ----
for (const key of ["faceShape", "eyeShape", "browShape", "noseShape", "mouthShape"]) {
  const avatar = clone(base);
  avatar.face[key] = "unknown";
  assert.ok(validateAvatar(avatar).some(error => new RegExp(key).test(error)), `${key} must be validated`);
}

// ---- Trait validation ----
const notArray = clone(base);
notArray.traits = {};
assert.ok(validateAvatar(notArray).some(error => /traits: expected an array/.test(error)));

const tooMany = clone(base);
tooMany.traits = Array.from({ length: AVATAR_MAX_TRAITS + 1 }, (_, index) => ({
  traitId: AVATAR_TRAITS[index % AVATAR_TRAITS.length].traitId,
  variantId: AVATAR_TRAITS[index % AVATAR_TRAITS.length].variants[0],
  color: "#112233",
  scale: 1
}));
assert.ok(validateAvatar(tooMany).some(error => /at most/.test(error)));

const duplicateTrait = clone(base);
duplicateTrait.traits = [
  { traitId: "horns", variantId: "curved", color: "#112233", scale: 1 },
  { traitId: "horns", variantId: "short", color: "#112233", scale: 1 }
];
assert.ok(validateAvatar(duplicateTrait).some(error => /duplicate trait/.test(error)));

const unknownTrait = clone(base);
unknownTrait.traits = [{ traitId: "laser-eyes", variantId: "beam", color: "#112233", scale: 1 }];
assert.ok(validateAvatar(unknownTrait).some(error => /unknown trait/.test(error)));

const badVariant = clone(base);
badVariant.traits = [{ traitId: "horns", variantId: "square", color: "#112233", scale: 1 }];
assert.ok(validateAvatar(badVariant).some(error => /variantId/.test(error)));

for (const badScale of [AVATAR_MIN_TRAIT_SCALE - 0.01, AVATAR_MAX_TRAIT_SCALE + 0.01, "1", NaN]) {
  const avatar = clone(base);
  avatar.traits = [{ traitId: "horns", variantId: "curved", color: "#112233", scale: badScale }];
  assert.ok(validateAvatar(avatar).some(error => /scale/.test(error)));
}

const badTraitColor = clone(base);
badTraitColor.traits = [{ traitId: "horns", variantId: "curved", color: "red", scale: 1 }];
assert.ok(validateAvatar(badTraitColor).some(error => /color/.test(error)));

const badTraitField = clone(base);
badTraitField.traits = [{ traitId: "horns", variantId: "curved", color: "#112233", scale: 1, script: "alert(1)" }];
assert.ok(validateAvatar(badTraitField).some(error => /unknown field "script"/.test(error)));

// ---- Accessory validation ----
const badAccessory = clone(base);
badAccessory.accessories = [{ accessoryId: "glasses-round", slot: "head", color: "#112233" }];
assert.ok(validateAvatar(badAccessory).some(error => /slot: expected "face"/.test(error)));

const duplicateAccessory = clone(base);
duplicateAccessory.accessories = [
  { accessoryId: "glasses-round", slot: "face", color: "#112233" },
  { accessoryId: "glasses-round", slot: "face", color: "#445566" }
];
assert.ok(validateAvatar(duplicateAccessory).some(error => /duplicate accessory/.test(error)));

const tooManyAccessories = clone(base);
tooManyAccessories.accessories = Array.from({ length: AVATAR_MAX_ACCESSORIES + 1 }, () => ({
  accessoryId: "glasses-round",
  slot: "face",
  color: "#112233"
}));
assert.ok(validateAvatar(tooManyAccessories).some(error => /at most/.test(error)));

// ---- Unrestricted composition ----
// Every build may combine with every declarative trait and every accessory.
const allTraits = AVATAR_TRAITS.map(trait => ({
  traitId: trait.traitId,
  variantId: trait.variants[0],
  color: "#334455",
  scale: 1
}));
assert.ok(allTraits.length <= AVATAR_MAX_TRAITS);
for (const build of AVATAR_BUILDS) {
  const avatar = clone(base);
  avatar.body.build = build;
  avatar.traits = clone(allTraits);
  avatar.accessories = AVATAR_ACCESSORIES.slice(0, AVATAR_MAX_ACCESSORIES).map(accessory => ({
    accessoryId: accessory.accessoryId,
    slot: accessory.slot,
    color: "#556677"
  }));
  assert.deepEqual(validateAvatar(avatar), [], `${build} build must accept every trait and accessory`);
}

// ---- Adding traits without mutating the source ----
const beforeAdd = clone(base);
const withHorns = withAvatarTraits(base, [{ traitId: "horns", variantId: "spiral", color: "#aa8866", scale: 1.1 }]);
assert.equal(withHorns.traits.length, 1);
assert.equal(withHorns.traits[0].traitId, "horns");
assert.deepEqual(base, beforeAdd);
assert.throws(() => withAvatarTraits(base, "horns"), /Invalid traits/);
assert.throws(() => withAvatarTraits(base, [{ traitId: "horns", variantId: "spiral", color: "#aa8866", scale: 9 }]), /Invalid avatar/);
assert.throws(() => withAvatarTraits(base, [{ traitId: "horns", variantId: "spiral", color: "#aa8866", scale: 1 }, { traitId: "horns", variantId: "short", color: "#aa8866", scale: 1 }]), /Invalid avatar/);

// ---- Parse and serialize ----
const serialized = serializeAvatar(fantastical);
const parsed = parseAvatar(serialized);
assert.equal(parsed.ok, true);
assert.deepEqual(parsed.avatar, fantastical);
assert.notEqual(parsed.avatar, fantastical, "parse must return a detached copy");
assert.equal(parseAvatar("not json").ok, false);
assert.equal(parseAvatar(42).ok, false);
assert.equal(parseAvatar(JSON.stringify({ ...base, extra: true })).ok, false);
const invalidSerialized = clone(base);
invalidSerialized.traits = [{ traitId: "horns", variantId: "curved", color: "red", scale: 1 }];
assert.throws(() => serializeAvatar(invalidSerialized), /Invalid avatar/);

// ---- Descriptions ----
assert.ok(describeAvatar(fantastical).includes("Horned Wanderer"));
assert.ok(describeAvatar(fantastical).includes("horns, tail, fangs"));
assert.ok(describeAvatar(realistic).includes("no custom traits"));
assert.ok(describeAvatar({}).includes("unavailable"));

console.log("Avatar builder tests OK: presets validate, every build composes with every trait/accessory, strict schema and bounds reject malformed data, and parse/serialize stays detached.");
