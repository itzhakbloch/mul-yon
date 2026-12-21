import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  INTERACTION_ANCHORS_VERSION,
  buildInteractionAnchorDocument,
  canonicalizeInteractionIdentity,
  resolveControllerAnchors
} from "../public/src/app/interaction-anchors.js";
import { resolveWorldInteractions } from "../public/src/world-interactions.js";

const repoFile = relative => readFileSync(new URL(`../${relative}`, import.meta.url), "utf8");
const readJson = relative => JSON.parse(repoFile(relative));
const atlantic = readJson("public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json");
const greenpoint = readJson("public/worlds/era/1980s/nyc/brooklyn/greenpoint.json");

const IDENTITY = { worldId: "era:1980s:nyc:brooklyn:atlantic-ave", realmType: "era", mode: "exterior" };

// ---- Interaction anchors ----

test("anchor documents keep street and interior coordinate spaces separate", () => {
  assert.equal(INTERACTION_ANCHORS_VERSION, 1);
  const built = buildInteractionAnchorDocument(atlantic, IDENTITY);
  assert.equal(built.ok, true, built.errors.join("; "));
  const storefronts = built.document.anchors.filter(anchor => anchor.kind === "storefront");
  const theaters = built.document.anchors.filter(anchor => anchor.kind === "theater");
  assert.ok(storefronts.length >= 6);
  assert.equal(storefronts.every(anchor => anchor.mode === "exterior"), true);
  assert.equal(theaters.length, 1);
  assert.equal(theaters[0].mode, "interior");
  assert.equal(theaters[0].targetId, "corner-theater-interior");
  assert.equal(theaters[0].worldId, IDENTITY.worldId);

  const greenpointBuilt = buildInteractionAnchorDocument(greenpoint, { ...IDENTITY, worldId: "era:1980s:nyc:brooklyn:greenpoint" });
  assert.equal(greenpointBuilt.ok, true, greenpointBuilt.errors.join("; "));
  assert.equal(greenpointBuilt.document.anchors.filter(anchor => anchor.kind === "theater").length, 0);
});

test("resolving anchors never mixes exterior street positions with interior room positions", () => {
  // One numeric probe inside both the Marina Diner storefront radius and the
  // Bijou theater room radius: mode alone must decide which anchor matches.
  const probe = { position: { x: 5, z: 2 } };
  const exterior = resolveControllerAnchors(atlantic, probe, IDENTITY);
  assert.equal(exterior.ok, true, exterior.errors.join("; "));
  assert.equal(exterior.result.ok, true);
  assert.equal(exterior.result.primary.kind, "storefront");
  assert.equal(exterior.result.primary.targetId, "marina-diner");

  // The exact same numeric position in interior mode must resolve only theater anchors.
  const interior = resolveControllerAnchors(atlantic, probe, { ...IDENTITY, mode: "interior" });
  assert.equal(interior.result.ok, true);
  assert.equal(interior.result.primary.kind, "theater");
  assert.equal(interior.result.primary.targetId, "corner-theater-interior");
  assert.equal(interior.result.available.some(entry => entry.kind === "storefront"), false);
});

test("anchor matching is scoped to the canonical worldId and rejects invalid identities", () => {
  const built = buildInteractionAnchorDocument(atlantic, IDENTITY);
  assert.equal(built.ok, true, built.errors.join("; "));
  assert.equal(built.document.anchors.every(anchor => anchor.worldId === IDENTITY.worldId), true);
  const foreignResult = resolveWorldInteractions(built.document, {
    worldId: "fiction:deep-sea:abyssal-trench",
    mode: "interior",
    position: { x: 0, z: 0 }
  });
  assert.equal(foreignResult.ok, true);
  assert.equal(foreignResult.primary, null, "a foreign worldId must never match another world's anchors");

  const invalid = canonicalizeInteractionIdentity({ worldId: "", realmType: "dream", mode: "sideways" });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.errors.length, 3);
  assert.equal(canonicalizeInteractionIdentity({ worldId: "era:x", realmType: "era" }).mode, "exterior");
  assert.equal(resolveControllerAnchors(atlantic, { position: { x: 0, z: 0 } }, { worldId: "", realmType: "" }).ok, false);
});

// ---- Panel hygiene audit ----

const PANELS = [
  { id: "theater-panel", titleId: "theater-title", className: "theater-panel", module: "public/src/app/theater-panel.js", escapeAction: "closeTheaterPanel" },
  { id: "avatar-panel", titleId: "avatar-title", className: "avatar-panel", module: "public/src/app/avatar-panel.js", escapeAction: "closeAvatarPanel" },
  { id: "home-editor-panel", titleId: "home-editor-title", className: "home-editor-panel", module: "public/src/app/home-editor-panel.js", escapeAction: "closeHomeEditorPanel" },
  { id: "education-panel", titleId: "education-title", className: "education-panel", module: "public/src/app/education-panel.js", escapeAction: "closeEducationPanel" },
  { id: "moderation-panel", titleId: "moderation-title", className: "moderation-panel", module: "public/src/app/moderation-panel.js", escapeAction: "closeModerationPanel" }
];

const html = repoFile("public/index.html");
const styles = repoFile("public/styles.css");
const controllerSource = repoFile("public/src/app/interaction-controller.js");

test("index.html has unique DOM ids and keeps the menu drawer contract", () => {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  assert.deepEqual([...new Set(duplicates)], [], "duplicate DOM ids");
  assert.match(html, /id="menu-panel"[^>]*role="dialog"/);
  assert.match(html, /id="menu-button"[^>]*aria-controls="menu-panel"[^>]*aria-expanded="false"/);
});

test("the in-world topbar brand is the Town-to-Orbit M mark with world-logo- prefixed ids", () => {
  const start = html.indexOf('<svg class="brand-mark"');
  assert.notEqual(start, -1, "brand-mark svg must exist");
  const end = html.indexOf("</svg>", start);
  const svg = html.slice(start, end);
  assert.match(svg, /viewBox="0 0 260 148"/);
  assert.match(svg, />MUL-YON</);
  assert.doesNotMatch(svg, /slogan|tagline/i);

  const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.ok(ids.length >= 10, `expected the full logo layer set, found ${ids.length}`);
  for (const id of ids) assert.match(id, /^world-logo-/, `${id} must be world-logo- prefixed`);
  const refs = [...svg.matchAll(/url\(#([^)]+)\)/g)].map(match => match[1]);
  assert.ok(refs.length >= 6);
  for (const ref of refs) assert.ok(ids.includes(ref), `url(#${ref}) must resolve inside the logo`);
  assert.doesNotMatch(html, /mulyon-ring|mulyon-arch/, "the old cyan arch logo ids are gone");
});

test("every overnight panel is one labelled, hidden, modal dialog with a live status", () => {
  for (const panel of PANELS) {
    const section = html.match(new RegExp(`<section class="${panel.className}"[\\s\\S]*?</section>`));
    assert.ok(section, `${panel.className} section must exist`);
    const markup = section[0];
    assert.match(markup, new RegExp(`id="${panel.id}"`), panel.id);
    assert.match(markup, /role="dialog"/, panel.id);
    assert.match(markup, /aria-modal="true"/, panel.id);
    assert.match(markup, new RegExp(`aria-labelledby="${panel.titleId}"`), panel.id);
    assert.match(markup, /\bhidden\b/, panel.id);
    assert.match(markup, /role="(?:status|note)"|aria-live="/, `${panel.id} needs a status region`);
    assert.equal(html.split(`id="${panel.titleId}"`).length, 2, `${panel.titleId} must be unique`);
  }
});

test("Escape closes every panel through the controller and each panel restores focus", () => {
  for (const panel of PANELS) {
    assert.ok(controllerSource.includes(`actions.${panel.escapeAction}?.()`), `${panel.escapeAction} must be in the Escape chain`);
    const source = repoFile(panel.module);
    assert.match(source, /restoreFocus/, `${panel.module} must support focus return`);
    assert.match(source, /focus\(\)/, `${panel.module} must move focus explicitly`);
  }
});

test("panels are mobile-safe and honor reduced motion in styles.css", () => {
  for (const panel of PANELS) {
    const escaped = panel.className.replace(/-/g, "\\-");
    assert.match(styles, new RegExp(`\\.${escaped}\\b`), `${panel.className} needs base styles`);
    assert.match(
      styles,
      new RegExp(`@media \\(max-width: 620px\\) \\{\\s+\\.${escaped}\\b`),
      `${panel.className} needs a 390x844-safe mobile rule`
    );
    assert.match(
      styles,
      new RegExp(`@media \\(prefers-reduced-motion: reduce\\) \\{\\s+\\.${escaped}\\b`),
      `${panel.className} needs a reduced-motion rule`
    );
  }
});

test("new browser modules stay relative, deterministic, and free of innerHTML or external URLs", () => {
  const modules = [...PANELS.map(panel => panel.module), "public/src/app/interaction-anchors.js"];
  for (const modulePath of modules) {
    const source = repoFile(modulePath);
    assert.doesNotMatch(source, /innerHTML|outerHTML|document\.write/, modulePath);
    assert.doesNotMatch(source, /Math\.random|Date\.now|performance\.now/, modulePath);
    assert.doesNotMatch(source, /from\s+"https?:\/\//, modulePath);
    assert.doesNotMatch(source, /fetch\(\s*["']https?:\/\//, modulePath);
    assert.doesNotMatch(source, /from\s+"\//, modulePath);
    for (const match of source.matchAll(/from\s+"([^"]+)"/g)) {
      assert.equal(match[1].startsWith("."), true, `${modulePath} imports non-relative ${match[1]}`);
    }
  }

  assert.doesNotMatch(html, /(?:src|href)="\//, "no root-absolute HTML resources");
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//, "no external HTML resources");
  assert.doesNotMatch(styles, /url\(\s*["']?https?:\/\//i, "no external CSS assets");
  assert.doesNotMatch(styles, /url\(\s*["']?\//, "no root-absolute CSS assets");
  assert.doesNotMatch(styles, /@import/, "no CSS imports");
});

test("menu-launched dialogs pass menuButton focus handoff and fall back cleanly from body/hidden openers", () => {
  const uiPanelsSource = repoFile("public/src/app/ui-panels.js");
  assert.match(uiPanelsSource, /function openDialogFromMenu\(openAction\)/);
  assert.match(uiPanelsSource, /openAction\?\.\(\{\s*returnFocus:\s*menuButton\s*\}\)/);
  for (const action of [
    "openAvatarPanel",
    "openHomeEditorPanel",
    "openEducationPanel",
    "openModerationPanel",
    "openTheaterPanel"
  ]) {
    assert.match(uiPanelsSource, new RegExp(`openDialogFromMenu\\(actions\\.${action}\\)`), `${action} must use openDialogFromMenu`);
  }
  for (const panel of PANELS) {
    const source = repoFile(panel.module);
    assert.match(source, /explicitReturnFocus/, `${panel.module} must accept explicit returnFocus`);
    assert.match(source, /elements\.menuButton/, `${panel.module} must fall back to menuButton`);
    assert.match(source, /document\.body/, `${panel.module} must not return focus to document.body`);
  }
});
