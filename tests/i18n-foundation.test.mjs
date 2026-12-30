import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_LOCALE,
  LOCALE_META,
  applyDirToElement,
  createI18n,
  detectPreferredLocale,
  en,
  getLocaleMeta,
  interpolate,
  normalizeLocaleCode
} from "../public/src/i18n/index.js";
import {
  OUTPUT_REL,
  buildI18nMap,
  checkI18nMap,
  collectUiFiles,
  isCandidateCopy,
  isExcludedSource,
  writeI18nMap
} from "../tools/scan-ui-strings.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("locale metadata: en is the default LTR locale and he-IL resolves to RTL", () => {
  assert.equal(DEFAULT_LOCALE, "en");
  assert.equal(LOCALE_META.en.dir, "ltr");
  assert.equal(getLocaleMeta("he-IL").dir, "rtl");
  assert.equal(getLocaleMeta("he-IL").code, "he");
  assert.equal(getLocaleMeta("unknown").dir, "ltr");
  assert.equal(normalizeLocaleCode(" HE_il "), "he-il");
});

test("interpolate: plain replacement, missing params stay literal, no HTML parsing", () => {
  assert.equal(interpolate("Hello {name}!", { name: "Ada" }), "Hello Ada!");
  assert.equal(interpolate("Hello {name}!", {}), "Hello {name}!");
  assert.equal(interpolate("{count} items", { count: 0 }), "0 items");
  assert.equal(interpolate("Hi {name}", { name: "<b>Ada</b>" }), "Hi <b>Ada</b>");
  assert.equal(interpolate("Hi {name}", { name: undefined }), "Hi {name}");
  assert.equal(interpolate(null, { name: "x" }), "");
});

test("t: nested lookup, interpolation, missing keys return the key", () => {
  const i18n = createI18n({ locales: { en } });
  assert.equal(i18n.getLocale(), "en");
  assert.equal(i18n.t("common.ok"), "OK");
  assert.equal(i18n.t("loading.boot"), "Initializing engine...");
  assert.equal(i18n.t("common.welcome", { name: "Ada" }), "Welcome, Ada");
  assert.equal(i18n.t("common.welcome"), "Welcome, {name}");
  assert.equal(i18n.t("missing.key"), "missing.key");
  assert.equal(i18n.t(""), "");
});

test("t: strict fallback from an incomplete active locale to en", () => {
  const i18n = createI18n({ locales: { en } });
  assert.equal(i18n.registerLocale({ code: "xx", dir: "ltr", label: "Test" }, { common: { ok: "Fine" } }), true);
  assert.equal(i18n.setLocale("xx"), true);
  assert.equal(i18n.t("common.ok"), "Fine");
  assert.equal(i18n.t("common.cancel"), "Cancel");
  assert.equal(i18n.t("nope"), "nope");
});

test("setLocale: notifies subscribers, rejects unknown locales, getDir follows metadata", () => {
  const i18n = createI18n({ locales: { en } });
  const events = [];
  const unsubscribe = i18n.subscribe((detail) => events.push(detail));
  assert.equal(i18n.getDir(), "ltr");
  assert.equal(i18n.registerLocale({ code: "rtl-demo", dir: "rtl", label: "RTL demo" }, { common: { ok: "Fine" } }), true);
  assert.equal(i18n.setLocale("rtl-demo"), true);
  assert.equal(i18n.getLocale(), "rtl-demo");
  assert.equal(i18n.getDir(), "rtl");
  assert.deepEqual(events, [{ locale: "rtl-demo", dir: "rtl" }]);
  assert.equal(i18n.setLocale("zz-unknown"), false);
  assert.equal(i18n.getLocale(), "rtl-demo");
  assert.equal(events.length, 1);
  unsubscribe();
  assert.equal(i18n.setLocale("en"), true);
  assert.equal(events.length, 1);
});

test("setLocale: region tags resolve to a registered base locale", () => {
  const i18n = createI18n({ locales: { en } });
  i18n.registerLocale({ code: "he", dir: "rtl", label: "Hebrew" }, { common: { ok: "OK" } });
  assert.equal(i18n.setLocale("he-IL"), true);
  assert.equal(i18n.getLocale(), "he");
  assert.equal(i18n.getDir(), "rtl");
});

test("getMissingKeys: reports incomplete packs and clears complete ones", () => {
  const i18n = createI18n({ locales: { en } });
  i18n.registerLocale({ code: "xx", dir: "ltr", label: "Test" }, { common: { ok: "OK" } });
  const missing = i18n.getMissingKeys("xx");
  assert.ok(missing.length > 0);
  assert.deepEqual(missing, [...missing].sort());
  assert.ok(missing.includes("common.cancel"));
  assert.ok(!missing.includes("common.ok"));
  assert.equal(i18n.getMissingKeys("en").length, 0);
  assert.equal(i18n.getMissingKeys("unknown").length, 0);
  i18n.registerLocale({ code: "xx", dir: "ltr", label: "Test" }, JSON.parse(JSON.stringify(en)));
  assert.deepEqual(i18n.getMissingKeys("xx"), []);
});

test("detectPreferredLocale: normalizes region tags and falls back cleanly", () => {
  const supported = ["en", "he"];
  assert.equal(detectPreferredLocale(["en-US"], supported), "en");
  assert.equal(detectPreferredLocale(["he-IL"], supported), "he");
  assert.equal(detectPreferredLocale(["fr-CA"], supported), "en");
  assert.equal(detectPreferredLocale(["fr-CA", "he-IL"], supported), "he");
  assert.equal(detectPreferredLocale(["EN_us"], supported), "en");
  assert.equal(detectPreferredLocale(["en-US"], ["en-US", "en"]), "en-US");
  assert.equal(detectPreferredLocale(["fr"], ["he", "en"]), "he");
  assert.equal(detectPreferredLocale(["fr"], supported, "he"), "he");
  assert.equal(detectPreferredLocale([], []), null);
});

test("applyDirToElement: duck-typed helper with no canvas or global binding", () => {
  const calls = [];
  const fake = { setAttribute: (name, value) => calls.push([name, value]) };
  assert.equal(applyDirToElement(fake, "RTL"), true);
  assert.deepEqual(calls, [["dir", "rtl"]]);
  assert.equal(applyDirToElement(fake, "sideways"), true);
  assert.deepEqual(calls[1], ["dir", "ltr"]);
  assert.equal(applyDirToElement(null, "rtl"), false);
  assert.equal(applyDirToElement({}, "rtl"), false);
  assert.equal(typeof globalThis.document, "undefined");
});

test("t: RTL content passes through interpolation unchanged (escaped source stays ASCII)", () => {
  const i18n = createI18n({ locales: { en } });
  const hebrewSample = "\u05D0\u05D1";
  assert.equal(i18n.t("common.welcome", { name: hebrewSample }), `Welcome, ${hebrewSample}`);
  assert.equal(hebrewSample.length, 2);
});

test("scan-ui-strings: isCandidateCopy drops CSS selector fragments while keeping real copy", () => {
  assert.equal(isCandidateCopy("button:not([disabled])"), false);
  assert.equal(isCandidateCopy("[href]"), false);
  assert.equal(isCandidateCopy("[tabindex]:not([tabindex='-1'])"), false);
  assert.equal(isCandidateCopy("video, audio"), false);
  assert.equal(isCandidateCopy("button, input"), false);
  assert.equal(isCandidateCopy("All"), true);
  assert.equal(isCandidateCopy("Resume"), true);
  assert.equal(isCandidateCopy("Companion"), true);
});

test("scan-ui-strings: output is deterministic and self-describing", () => {
  const first = buildI18nMap(root);
  const second = buildI18nMap(root);
  assert.equal(first, second);
  assert.match(first, /# Mul-Yon UI String Inventory/);
  assert.match(first, /do not edit manually/i);
});

test("scan-ui-strings: diegetic Brooklyn and dev-only sources are excluded", () => {
  const excluded = [
    "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-cast-looks.js",
    "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-pbr-materials.js",
    "public/src/procedural-textures.js",
    "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json",
    "tests/i18n-foundation.test.mjs",
    "tools/scan-ui-strings.mjs"
  ];
  for (const rel of excluded) {
    const rule = isExcludedSource(rel);
    assert.ok(rule, `${rel} should be excluded`);
    assert.ok(rule.kind.length > 0);
  }
  assert.equal(isExcludedSource("public/src/core/app/ui-panels.js"), null);
  assert.equal(isExcludedSource("public/src/i18n/i18n.js"), null);
});

test("scan-ui-strings: UI chrome is inventoried while Brooklyn sign text is ignored", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mulyon-i18n-map-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const writeFixture = (rel, content) => {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, "utf8");
  };
  writeFixture("public/index.html", "<main><button aria-label=\"Save changes\">Save</button><p>Hello world</p></main>");
  writeFixture("public/src/core/app/menu.js", "export function label(el) { el.textContent = \"Open menu\"; return el; }\n");
  writeFixture("public/worlds/packages/brooklyn-1984/src/scene/brooklyn-cast-looks.js", "export const sign = \"Flatbush Avenue\";\n");
  writeFixture("public/src/procedural-textures.js", "export const plate = \"NYC 1984\";\n");
  writeFixture("public/worlds/fiction/demo/zone.json", "{\"street\": \"Flatbush Avenue\"}\n");
  writeFixture("tests/fixture.test.mjs", "const label = \"Test only string\";\n");

  const map = buildI18nMap(dir);
  assert.match(map, /Save changes/);
  assert.match(map, /Hello world/);
  assert.match(map, /Open menu/);
  assert.doesNotMatch(map, /Flatbush Avenue/);
  assert.doesNotMatch(map, /NYC 1984/);
  assert.doesNotMatch(map, /Test only string/);
  assert.doesNotMatch(map, /brooklyn-cast-looks/);

  const all = collectUiFiles(dir, ["public"]);
  assert.ok(all.includes("public/index.html"));
  assert.ok(all.includes("public/src/core/app/menu.js"));
  assert.ok(all.every((rel) => !rel.startsWith("public/src/core/engine/")));
  assert.ok(!all.includes("public/src/procedural-textures.js"));

  assert.equal(checkI18nMap(dir).ok, false);
  writeI18nMap(dir);
  assert.equal(checkI18nMap(dir).ok, true);
  fs.appendFileSync(path.join(dir, OUTPUT_REL), "stale\n");
  assert.equal(checkI18nMap(dir).ok, false);
});

test("scan-ui-strings: committed docs/I18N_MAP.md is fresh and RTL-contracted", () => {
  const result = checkI18nMap(root);
  assert.equal(result.ok, true, result.reason);
  const map = buildI18nMap(root);
  assert.match(map, /## RTL contract/);
  assert.match(map, /dir="rtl"/);
  assert.match(map, /dir="ltr"/);
  const files = collectUiFiles(root);
  assert.ok(files.length > 0);
  for (const rel of files) assert.equal(isExcludedSource(rel), null, rel);
});
