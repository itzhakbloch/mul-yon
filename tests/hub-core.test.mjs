import test from "node:test";
import assert from "node:assert/strict";

import {
  HUB_REGISTRY_VERSION,
  listHubModules,
  getHubModule,
  validateHubRegistry,
  validateHubModule
} from "../public/src/hub/hub-registry.js";

import {
  parseHubRoute,
  buildWorldLaunchHref,
  isSafeRelativeHref,
  createHubHistoryState,
  navigateHubHistory,
  goBackHubHistory,
  goForwardHubHistory,
  KNOWN_WORLD_IDS
} from "../public/src/hub/hub-router.js";

import {
  HUB_DEFAULT_LOCALE,
  getHubStrings,
  getHubLocaleDirection,
  getHubI18nParityReport,
  listHubI18nKeys,
  t,
  normalizeHubLocale
} from "../public/src/hub/hub-i18n.js";

test("hub registry: exact 6 modules exist with unique ids/routes/order and no events", () => {
  assert.equal(HUB_REGISTRY_VERSION, 1);
  const modules = listHubModules();
  const ids = modules.map((m) => m.id);
  assert.deepEqual(ids, ["multiverse", "shops", "games", "maps", "learning-zone", "media"]);
  assert.equal(ids.includes("events"), false);
  assert.equal(ids.includes("education"), false);
  assert.equal(getHubModule("multiverse").entryTarget, "./index.html");
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(modules.map((m) => m.route)).size, modules.length);
  assert.equal(new Set(modules.map((m) => m.sortOrder)).size, modules.length);
  assert.deepEqual(validateHubRegistry(modules), []);
});

test("hub registry: rejects absolute/external/unsafe targets", () => {
  const bad = {
    id: "bad",
    titleKey: "x",
    subtitleKey: "y",
    status: "ready",
    route: "https://evil.example",
    entryTarget: "https://evil.example",
    iconKey: "x",
    realmAware: false,
    featureFlag: null,
    requiresWebGL: false,
    sortOrder: 999
  };
  const errors = validateHubModule(bad);
  assert.ok(errors.some((e) => e.includes("hash route")));
  assert.ok(errors.some((e) => e.includes("relative path")));
  assert.ok(errors.some((e) => e.includes("not allowed")));
});

test("hub registry: getHubModule returns copy and null for unknown", () => {
  const mod = getHubModule("maps");
  assert.equal(mod.id, "maps");
  mod.id = "mutated";
  assert.equal(getHubModule("maps").id, "maps");
  assert.equal(getHubModule("events"), null);
  assert.equal(getHubModule("nope"), null);
});

test("hub router: parses allowed 6-module routes and rejects removed events/education routes", () => {
  assert.equal(parseHubRoute("#hub").routeId, "hub");
  assert.equal(parseHubRoute("#shops").ok, true);
  assert.equal(parseHubRoute("#games").ok, true);
  assert.equal(parseHubRoute("#maps").ok, true);
  assert.equal(parseHubRoute("#learning-zone").ok, true);
  assert.equal(parseHubRoute("#media").ok, true);
  assert.equal(parseHubRoute("#events").ok, false);
  assert.equal(parseHubRoute("#events").routeId, "hub");
  assert.equal(parseHubRoute("#education").ok, false);
  assert.equal(parseHubRoute("#education").routeId, "hub");
  const launch = parseHubRoute("#launch/multiverse?world=atlantic-ave");
  assert.equal(launch.ok, true);
  assert.equal(launch.routeId, "launch-multiverse");
  assert.equal(launch.params.world, "atlantic-ave");
  assert.equal(parseHubRoute("#launch/multiverse?world=greenpoint").params.world, "greenpoint");
});

test("hub router: blocks unknown routes and open-redirect/unsafe inputs", () => {
  for (const bad of [
    "#javascript:alert(1)",
    "#//evil.example",
    "https://evil.example#maps",
    "#unknown"
  ]) {
    const parsed = parseHubRoute(bad);
    assert.equal(parsed.routeId, "hub");
    assert.equal(parsed.ok, false);
  }
  const withUnsafeParam = parseHubRoute("#maps?next=https://evil.example");
  assert.equal(withUnsafeParam.ok, true);
  assert.equal(withUnsafeParam.routeId, "maps");
  assert.equal(withUnsafeParam.params.next, undefined);
  assert.ok(!String(withUnsafeParam.hash).includes("http"));

  const badWorld = parseHubRoute("#launch/multiverse?world=https://evil.example");
  assert.equal(badWorld.ok, true);
  assert.equal(badWorld.routeId, "launch-multiverse");
  assert.equal(badWorld.params.world, undefined);
  assert.ok(!String(badWorld.hash).includes("http"));
  assert.ok(!String(badWorld.hash).includes("evil"));

  assert.equal(isSafeRelativeHref("https://evil.example"), false);
  assert.equal(isSafeRelativeHref("javascript:alert(1)"), false);
  assert.equal(isSafeRelativeHref("//evil.example"), false);
  assert.equal(isSafeRelativeHref("./index.html?world=atlantic-ave"), true);
  assert.equal(isSafeRelativeHref("./games/grid-viper.html"), true);
  assert.equal(isSafeRelativeHref("#maps"), true);
});

test("hub router: world deep-link builder allows only known world IDs and safe base", () => {
  assert.deepEqual(KNOWN_WORLD_IDS, ["atlantic-ave", "greenpoint"]);
  const ok = buildWorldLaunchHref("atlantic-ave");
  assert.equal(ok.ok, true);
  assert.equal(ok.href, "./index.html?world=atlantic-ave");
  assert.equal(buildWorldLaunchHref("https://evil.example").ok, false);
  const badBase = buildWorldLaunchHref("atlantic-ave", { base: "https://evil.example" });
  assert.equal(badBase.ok, false);
  assert.equal(isSafeRelativeHref(badBase.href), true);
  assert.equal(buildWorldLaunchHref("mars-colony").ok, false);
});

test("hub router: history stack supports back/forward and dedupes current", () => {
  let state = createHubHistoryState("#hub");
  state = navigateHubHistory(state, "#shops");
  assert.equal(state.current, "#shops");
  assert.equal(state.changed, true);
  state = navigateHubHistory(state, "#learning-zone");
  assert.equal(state.current, "#learning-zone");
  const same = navigateHubHistory(state, "#learning-zone");
  assert.equal(same.changed, false);
  const back = goBackHubHistory(state);
  assert.equal(back.current, "#shops");
  const forward = goForwardHubHistory(back);
  assert.equal(forward.current, "#learning-zone");
  assert.equal(goBackHubHistory(createHubHistoryState("#hub")).changed, false);
});

test("hub i18n: default locale is English LTR, Hebrew RTL uses exact labels, 100% parity", () => {
  assert.equal(HUB_DEFAULT_LOCALE, "en");
  assert.equal(getHubLocaleDirection("en"), "ltr");
  assert.equal(getHubLocaleDirection("he"), "rtl");
  const report = getHubI18nParityReport();
  assert.equal(report.ok, true, `missingInEn=${report.missingInEn.join(",")} missingInHe=${report.missingInHe.join(",")}`);
  assert.equal(report.enCount, report.heCount);
  assert.deepEqual(listHubI18nKeys("en"), listHubI18nKeys("he"));

  assert.equal(t("en", "module.learningZone.title"), "Learning Zone");
  assert.equal(t("he", "module.learningZone.title"), "אזור למידה");
  assert.equal(t("en", "module.media.title"), "Media");
  assert.equal(t("he", "module.media.title"), "מדיה");
  assert.equal(t("en", "shops.empty"), "No shops yet.");
  assert.equal(t("en", "shops.openFirst"), "Open the first shop");
  assert.equal(t("en", "maps.empty"), "No present-day real-world maps yet.");
  assert.equal(t("en", "learningZone.empty"), "No learning content yet.");
  assert.equal(t("en", "media.empty"), "No media yet.");

  // Zero Hebrew leakage on English table
  for (const [key, val] of Object.entries(getHubStrings("en"))) {
    if (key === "nav.languageToggle") continue;
    assert.doesNotMatch(val, /[\u0590-\u05FF]/, `Hebrew leaked into EN key ${key}`);
  }
});

test("hub i18n: t() falls back safely to English default", () => {
  assert.equal(t("en", "missing.key"), "missing.key");
  assert.equal(normalizeHubLocale("xx"), "en");
  assert.equal(normalizeHubLocale("he"), "he");
});
