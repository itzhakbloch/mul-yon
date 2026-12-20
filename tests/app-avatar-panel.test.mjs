import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  AVATAR_STORAGE_KEY,
  buildAvatarLayers,
  createAvatarPanel,
  createPresetAvatar,
  cycleAvatarTrait,
  describeAvatarStudio,
  loadStoredAvatar,
  removeAvatarTrait,
  saveStoredAvatar,
  setAvatarBodyField,
  setAvatarFaceField,
  toggleAvatarAccessory
} from "../public/src/app/avatar-panel.js";

const ALLOWED_TAGS = new Set(["rect", "ellipse", "circle", "path", "line", "polygon"]);

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, value);
    },
    removeItem(key) {
      map.delete(key);
    }
  };
}

function makeElement(id) {
  const listeners = new Map();
  return {
    id,
    hidden: false,
    textContent: "",
    value: "",
    focused: false,
    children: [],
    isConnected: true,
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    dispatch(type, event = {}) {
      listeners.get(type)?.(event);
    },
    setAttribute(name, value) {
      this[name] = value;
    },
    focus() {
      this.focused = true;
    }
  };
}

test("preset avatars produce deterministic, unique SVG layer descriptors", () => {
  const avatar = createPresetAvatar("fantastical-horns");
  const first = buildAvatarLayers(avatar);
  const second = buildAvatarLayers(avatar);
  assert.deepEqual(first, second);
  assert.ok(first.length >= 8);
  assert.equal(new Set(first.map(layer => layer.key)).size, first.length, "layer keys must be unique");
  for (const layer of first) {
    assert.equal(ALLOWED_TAGS.has(layer.tag), true, layer.tag);
    assert.equal(typeof layer.attrs, "object");
  }
  assert.equal(first.some(layer => layer.kind === "trait" && layer.traitId === "horns"), true);
  assert.deepEqual(buildAvatarLayers({ nope: true }), []);
});

test("traits cycle variants, remove cleanly, and accessories toggle", () => {
  let result = { ok: true, avatar: createPresetAvatar("realistic-everyday") };
  assert.equal(result.avatar.traits.length, 0);

  result = cycleAvatarTrait(result.avatar, "horns");
  assert.equal(result.ok, true, result.errors.join("; "));
  assert.deepEqual(result.avatar.traits.map(trait => [trait.traitId, trait.variantId]), [["horns", "curved"]]);
  const firstVariant = result.avatar.traits[0].variantId;

  const cycled = cycleAvatarTrait(result.avatar, "horns");
  assert.equal(cycled.ok, true);
  assert.notEqual(cycled.avatar.traits[0].variantId, firstVariant);

  const removed = removeAvatarTrait(cycled.avatar, "horns");
  assert.equal(removed.ok, true);
  assert.equal(removed.avatar.traits.length, 0);

  const withGlasses = toggleAvatarAccessory(result.avatar, "glasses-round");
  assert.equal(withGlasses.ok, true);
  assert.deepEqual(withGlasses.avatar.accessories.map(accessory => accessory.accessoryId), ["glasses-round"]);
  const withoutGlasses = toggleAvatarAccessory(withGlasses.avatar, "glasses-round");
  assert.equal(withoutGlasses.ok, true);
  assert.equal(withoutGlasses.avatar.accessories.length, 0);

  assert.equal(cycleAvatarTrait(result.avatar, "unknown").ok, false);
  assert.equal(toggleAvatarAccessory(result.avatar, "unknown").ok, false);
});

test("body and face edits validate without mutating the input", () => {
  const avatar = createPresetAvatar("realistic-everyday");
  const before = structuredClone(avatar);

  const tall = setAvatarBodyField(avatar, "heightMeters", 2.0);
  assert.equal(tall.ok, true);
  assert.equal(tall.avatar.body.heightMeters, 2.0);
  assert.deepEqual(avatar, before, "input avatar must stay untouched");

  assert.equal(setAvatarBodyField(avatar, "heightMeters", 9).ok, false);
  assert.equal(setAvatarBodyField(avatar, "build", "impossible").ok, false);
  assert.equal(setAvatarBodyField(avatar, "hair", "mullet").ok, false);

  const face = setAvatarFaceField(avatar, "eyeShape", "round");
  assert.equal(face.ok, true);
  assert.equal(face.avatar.face.eyeShape, "round");
  assert.equal(setAvatarFaceField(avatar, "eyeShape", "laser").ok, false);
  assert.equal(setAvatarFaceField(avatar, "unknown", "x").ok, false);
});

test("avatar persistence is versioned, forgiving, and storage-safe", () => {
  const storage = makeStorage();
  const avatar = createPresetAvatar("realistic-expressive");
  assert.deepEqual(loadStoredAvatar(storage), { ok: false, avatar: null, error: "no saved avatar" });

  const saved = saveStoredAvatar(storage, avatar);
  assert.equal(saved.ok, true, saved.error);
  assert.equal(typeof storage.map.get(AVATAR_STORAGE_KEY), "string");

  const loaded = loadStoredAvatar(storage);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.avatar.displayName, avatar.displayName);
  assert.deepEqual(loaded.avatar.traits, avatar.traits);

  storage.setItem(AVATAR_STORAGE_KEY, "{not json");
  const corrupted = loadStoredAvatar(storage);
  assert.equal(corrupted.ok, false);
  assert.ok(corrupted.error.length > 0);

  assert.equal(loadStoredAvatar(null).ok, false);
  assert.equal(saveStoredAvatar(null, avatar).ok, false);
  const throwing = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("QuotaExceededError");
    }
  };
  assert.equal(loadStoredAvatar(throwing).ok, false);
  assert.equal(saveStoredAvatar(throwing, avatar).ok, false);
});

test("the spatial description follows the avatar live", () => {
  const plain = describeAvatarStudio(createPresetAvatar("realistic-everyday"));
  const horned = describeAvatarStudio(createPresetAvatar("fantastical-horns"));
  assert.equal(typeof plain, "string");
  assert.ok(plain.length > 10);
  assert.notEqual(plain, horned);
  assert.match(horned, /Horns/i);
  assert.equal(describeAvatarStudio({}), "Avatar preview unavailable.");
});

test("index.html ships one accessible English-chrome avatar dialog", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const panel = html.match(/<section class="avatar-panel"[\s\S]*?<\/section>/);
  assert.ok(panel, "avatar panel section must exist");
  const markup = panel[0];
  assert.match(markup, /id="avatar-panel"/);
  assert.match(markup, /role="dialog"/);
  assert.match(markup, /aria-modal="true"/);
  assert.match(markup, /aria-labelledby="avatar-title"/);
  assert.match(markup, /\bhidden\b/);
  assert.match(markup, /<svg class="avatar-preview" id="avatar-preview"/);
  for (const id of ["avatar-close", "avatar-preset", "avatar-build", "avatar-height", "avatar-face-shape", "avatar-eye-shape", "avatar-trait-list", "avatar-accessory-list", "avatar-reset", "avatar-description", "avatar-status"]) {
    assert.equal(html.split(`id="${id}"`).length, 2, `${id} must be unique`);
  }
  assert.match(markup, /Expressive traits/);
  assert.match(markup, /Accessories/);
  assert.doesNotMatch(html, /\/media\//);
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//);
  const source = readFileSync(new URL("../public/src/app/avatar-panel.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /innerHTML/);
  assert.doesNotMatch(source, /Math\.random|Date\.now|performance\.now/);
});

test("the avatar controller opens, restores storage, and closes with focus return", () => {
  const dom = {
    avatarPanel: makeElement("avatar-panel"),
    avatarClose: makeElement("avatar-close"),
    avatarPreview: makeElement("avatar-preview"),
    avatarDescription: makeElement("avatar-description"),
    avatarStatus: makeElement("avatar-status"),
    avatarBuild: makeElement("avatar-build"),
    avatarHeight: makeElement("avatar-height"),
    avatarFaceShape: makeElement("avatar-face-shape"),
    avatarEyeShape: makeElement("avatar-eye-shape"),
    avatarTraitList: makeElement("avatar-trait-list"),
    avatarAccessoryList: makeElement("avatar-accessory-list"),
    avatarReset: makeElement("avatar-reset")
  };
  dom.avatarPanel.hidden = true;
  const storage = makeStorage();
  saveStoredAvatar(storage, createPresetAvatar("fantastical-wild"));
  const panel = createAvatarPanel({ dom, actions: {}, getBrowserStorage: () => storage });
  assert.equal(panel.isOpen(), false);
  const opened = panel.open();
  assert.equal(opened.ok, true);
  assert.equal(opened.restored, true);
  assert.equal(panel.isOpen(), true);
  assert.equal(dom.avatarClose.focused, true);
  assert.equal(panel.getAvatar().displayName, "Wild Mask");
  assert.match(dom.avatarStatus.textContent, /Saved on this device/);

  panel.close();
  assert.equal(panel.isOpen(), false);
});
