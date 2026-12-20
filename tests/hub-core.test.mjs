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
  buildHubHash,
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

test("hub registry: version and required modules exist with unique ids/routes/order", () => {
  assert.equal(HUB_REGISTRY_VERSION, 1);
  const modules = listHubModules();
  const ids = modules.map((m) => m.id);
  for (const required of ["multiverse", "shops", "games", "maps", "education", "events"]) {
    assert.ok(ids.includes(required), `missing module ${required}`);
  }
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
  assert.equal(getHubModule("nope"), null);
});

test("hub router: parses allowed routes and normalizes world param", () => {
  assert.deepEqual(parseHubRoute("#hub").routeId, "hub");
  assert.equal(parseHubRoute("#maps").ok, true);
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
  // Known route with unsafe extra param: route resolves but param is stripped
  const withUnsafeParam = parseHubRoute("#maps?next=https://evil.example");
  assert.equal(withUnsafeParam.ok, true);
  assert.equal(withUnsafeParam.routeId, "maps");
  assert.equal(withUnsafeParam.params.next, undefined);
  assert.ok(!String(withUnsafeParam.hash).includes("http"));

  // Unsafe world value is stripped (no open redirect / external URL)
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
  assert.equal(isSafeRelativeHref("#maps"), true);
});

test("hub router: world deep-link builder allows only known world IDs and safe base", () => {
  assert.deepEqual(KNOWN_WORLD_IDS, ["atlantic-ave", "greenpoint"]);
  const ok = buildWorldLaunchHref("atlantic-ave");
  assert.equal(ok.ok, true);
  assert.equal(ok.href, "./index.html?world=atlantic-ave");
  const ok2 = buildWorldLaunchHref("greenpoint");
  assert.equal(ok2.href, "./index.html?world=greenpoint");
  const bad = buildWorldLaunchHref("https://evil.example");
  assert.equal(bad.ok, false);
  const badBase = buildWorldLaunchHref("atlantic-ave", { base: "https://evil.example" });
  assert.equal(badBase.ok, false);
  assert.equal(isSafeRelativeHref(badBase.href), true);
  const unknown = buildWorldLaunchHref("mars-colony");
  assert.equal(unknown.ok, false);
});

test("hub router: history stack supports back/forward and dedupes current", () => {
  let state = createHubHistoryState("#hub");
  state = navigateHubHistory(state, "#shops");
  assert.equal(state.current, "#shops");
  assert.equal(state.changed, true);
  state = navigateHubHistory(state, "#maps");
  assert.equal(state.current, "#maps");
  const same = navigateHubHistory(state, "#maps");
  assert.equal(same.changed, false);
  assert.equal(same.backStack.length, state.backStack.length);
  const back = goBackHubHistory(state);
  assert.equal(back.current, "#shops");
  assert.equal(back.forwardStack[0], "#maps");
  const forward = goForwardHubHistory(back);
  assert.equal(forward.current, "#maps");
  const backAtRoot = goBackHubHistory(createHubHistoryState("#hub"));
  assert.equal(backAtRoot.changed, false);
});

test("hub i18n: default locale is Hebrew RTL and key parity is 100%", () => {
  assert.equal(HUB_DEFAULT_LOCALE, "he");
  assert.equal(getHubLocaleDirection("he"), "rtl");
  assert.equal(getHubLocaleDirection("en"), "ltr");
  const report = getHubI18nParityReport();
  assert.equal(report.ok, true, `missingInEn=${report.missingInEn.join(",")} missingInHe=${report.missingInHe.join(",")}`);
  assert.equal(report.heCount, report.enCount);
  assert.ok(report.heCount > 50);
  const heKeys = listHubI18nKeys("he");
  const enKeys = listHubI18nKeys("en");
  assert.deepEqual(heKeys, enKeys);
});

test("hub i18n: t() returns strings and falls back safely", () => {
  assert.equal(typeof t("he", "module.maps.title"), "string");
  assert.equal(typeof t("en", "module.maps.title"), "string");
  assert.notEqual(t("he", "module.maps.title"), t("en", "module.maps.title"));
  assert.equal(t("en", "missing.key"), "missing.key");
  assert.equal(normalizeHubLocale("xx"), "he");
  assert.equal(normalizeHubLocale("en"), "en");
  assert.equal(typeof getHubStrings("he")["nav.languageToggle"], "string");
});
