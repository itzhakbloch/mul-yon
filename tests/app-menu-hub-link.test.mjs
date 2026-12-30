import assert from "node:assert/strict";
import test from "node:test";
import { createInitialMenuRegistry, getArcadeHubHref, getLauncherHubHref } from "../public/src/core/app/ui-panels.js";

test("the menu registers a single Launcher Hub entry that navigates relatively", () => {
  const registry = createInitialMenuRegistry();
  const item = registry.getItem("launcher-hub");
  assert.ok(item, "launcher-hub menu item must exist");
  assert.equal(item.group, "world");
  assert.equal(item.label, "Launcher Hub");
  assert.equal(item.actionId, "open-launcher-hub");
  assert.equal(item.hint, "");
  assert.ok(item.description.length > 0 && item.description.length <= 160);

  const sections = registry.getMenuSections({});
  const worldSection = sections.find(section => section.group === "world");
  assert.ok(worldSection);
  assert.equal(worldSection.items.filter(entry => entry.actionId === "open-launcher-hub").length, 1);
});

test("the menu registers one Arcade Hub entry deep-linking to the Games subview", () => {
  const registry = createInitialMenuRegistry();
  const item = registry.getItem("arcade-hub");
  assert.ok(item, "arcade-hub menu item must exist");
  assert.equal(item.group, "world");
  assert.equal(item.label, "Arcade Hub");
  assert.equal(item.actionId, "open-arcade-hub");
  assert.ok(item.description.length > 0 && item.description.length <= 160);

  const sections = registry.getMenuSections({});
  const worldSection = sections.find(section => section.group === "world");
  assert.equal(worldSection.items.filter(entry => entry.actionId === "open-arcade-hub").length, 1);
  assert.equal(getArcadeHubHref("https://example.github.io/mul-yon/public/brooklyn.html"),
    "https://example.github.io/mul-yon/public/index.html#games");
});

test("the hub href stays relative to the document base for subpath deployments", () => {
  assert.equal(getLauncherHubHref("http://localhost:3456/"), "http://localhost:3456/index.html");
  assert.equal(
    getLauncherHubHref("https://example.github.io/mul-yon/public/"),
    "https://example.github.io/mul-yon/public/index.html"
  );
  assert.equal(
    getLauncherHubHref("https://example.github.io/mul-yon/public/brooklyn.html"),
    "https://example.github.io/mul-yon/public/index.html"
  );
  assert.equal(
    getArcadeHubHref("https://example.github.io/mul-yon/public/"),
    "https://example.github.io/mul-yon/public/index.html#games"
  );
  for (const base of ["http://localhost/", "https://example.github.io/mul-yon/public/"]) {
    const href = getLauncherHubHref(base);
    assert.equal(href.startsWith("http"), true);
    assert.equal(new URL(href).pathname.endsWith("/index.html"), true);
    assert.equal(href.includes("//index.html"), false, "never root-absolute");
  }
});

test("hub nav hrefs do not preserve renderer mode (prevents Brooklyn -> Hub redirect loop)", () => {
  const base = "https://example.github.io/mul-yon/public/brooklyn.html";
  const search = "?renderer=webgl1&perf=1";
  const hubHref = getLauncherHubHref(base, search);
  assert.equal(hubHref.includes("renderer="), false);
  assert.equal(hubHref.includes("perf=1"), true);
  assert.equal(new URL(hubHref).pathname.endsWith("/index.html"), true);

  const arcadeHref = getArcadeHubHref(base, search);
  assert.equal(arcadeHref.includes("renderer="), false);
  assert.equal(arcadeHref.includes("perf=1"), true);
  assert.equal(new URL(arcadeHref).hash, "#games");
});
