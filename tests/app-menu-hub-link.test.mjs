import assert from "node:assert/strict";
import test from "node:test";
import { createInitialMenuRegistry, getLauncherHubHref } from "../public/src/app/ui-panels.js";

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

test("the launcher href stays relative to the document base for subpath deployments", () => {
  assert.equal(getLauncherHubHref("http://localhost:3456/"), "http://localhost:3456/launcher.html");
  assert.equal(
    getLauncherHubHref("https://example.github.io/mul-yon/public/"),
    "https://example.github.io/mul-yon/public/launcher.html"
  );
  assert.equal(
    getLauncherHubHref("https://example.github.io/mul-yon/public/index.html"),
    "https://example.github.io/mul-yon/public/launcher.html"
  );
  for (const base of ["http://localhost/", "https://example.github.io/mul-yon/public/"]) {
    const href = getLauncherHubHref(base);
    assert.equal(href.startsWith("http"), true);
    assert.equal(new URL(href).pathname.endsWith("/launcher.html"), true);
    assert.equal(href.includes("//launcher.html"), false, "never root-absolute");
  }
});
