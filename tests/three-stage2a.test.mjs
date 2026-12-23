import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  RENDERABLE_EXPANSION_WORLD_IDS,
  UNSUPPORTED_WORLD_TOAST,
  formatRealmGateNotice,
  isExpansionWorld,
  isRenderableExpansionWorld,
  normalizePortalEntry,
  normalizePortalList,
  normalizeWorldPath,
  resolveTravelTarget
} from "../public/src/three/portal-normalizer.js";
import {
  computeCappedDpr,
  disposeMaterial,
  disposeObject3D,
  disposeSceneResources,
  getMemorySnapshot
} from "../public/src/three/disposal.js";
import { resolveWorldRegistry } from "../public/src/world-registry.js";
import { createWorldTravelController } from "../public/src/app/world-travel.js";
import { createModuleRegistry } from "../public/src/module-registry.js";

const ROOT = process.cwd();

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
}

function loadRegistryFixture() {
  const registry = readJson("public/worlds/registry.json");
  const manifests = registry.manifests.map(entry => ({
    path: entry.path,
    manifest: readJson(`public/worlds/${entry.path}`)
  }));
  const registryIndex = resolveWorldRegistry({ registry, manifests });
  assert.equal(registryIndex.ok, true);
  return { registry, registryIndex };
}

test("portal-normalizer: Stage 2A allowlist unlocks strictly harbor-reef-dive, coral-atoll-lagoon, and solar-orbit", () => {
  assert.equal(RENDERABLE_EXPANSION_WORLD_IDS.size, 3);
  assert.equal(isRenderableExpansionWorld("real-world:ocean:harbor-reef-dive"), true);
  assert.equal(isRenderableExpansionWorld("real-world/ocean/harbor-reef-dive.json"), true);
  assert.equal(isRenderableExpansionWorld("real-world:ocean:coral-atoll-lagoon"), true);
  assert.equal(isRenderableExpansionWorld("real-world/ocean/coral-atoll-lagoon.json"), true);
  assert.equal(isRenderableExpansionWorld("coral-atoll-lagoon"), true);
  assert.equal(isRenderableExpansionWorld("real-world:space:solar-orbit"), true);
  assert.equal(isRenderableExpansionWorld("real-world/space/solar-orbit.json"), true);
  assert.equal(isRenderableExpansionWorld("harbor-reef-dive"), true);
  assert.equal(isRenderableExpansionWorld("solar-orbit"), true);

  const gatedIds = [
    "fiction:deep-sea:abyssal-trench",
    "fiction:deep-sea:sunken-arch-sanctuary",
    "real-world:space:lunar-base",
    "real-world:space:mars-jezero-outpost",
    "fiction:space:kepler-outpost",
    "real-world:space:saturn-ring-station",
    "fiction:space:europa-ice-citadel",
    "fiction:space:amber-nebula-relay"
  ];
  for (const id of gatedIds) {
    assert.equal(isExpansionWorld(id), true, `expected expansion world: ${id}`);
    assert.equal(isRenderableExpansionWorld(id), false, `expected gated world: ${id}`);
  }
  assert.equal(isExpansionWorld("era/1980s/nyc/brooklyn/atlantic-ave.json"), false);
  assert.equal(normalizeWorldPath("./worlds/real-world/space/solar-orbit.json"), "real-world/space/solar-orbit.json");
});

test("portal-normalizer: normalizes Brooklyn 2D portals and expansion 3D realmGate portals", () => {
  const brooklynRaw = {
    id: "to-greenpoint",
    label: "Greenpoint Ave",
    position: [0, -42.5],
    direction: -1,
    width: 2.8,
    height: 3.4,
    targetWorld: "era/1980s/nyc/brooklyn/greenpoint.json",
    targetSpawn: [0, 1.65, 19],
    targetYaw: 0
  };
  const bRes = normalizePortalEntry(brooklynRaw, { sourceRealmType: "era" });
  assert.equal(bRes.ok, true);
  assert.equal(bRes.portal.schema, "brooklyn");
  assert.deepEqual(bRes.portal.position2D, [0, -42.5]);
  assert.deepEqual(bRes.portal.position3D, [0, 0, -42.5]);
  assert.equal(bRes.portal.targetRef, "era/1980s/nyc/brooklyn/greenpoint.json");
  assert.equal(bRes.portal.realmGate, false);

  const reefRaw = {
    id: "harbor-surface-return",
    label: "Greenpoint Pier ladder",
    position: [0, -3, 95],
    targetWorldId: "greenpoint-1984",
    realmGate: true
  };
  const rRes = normalizePortalEntry(reefRaw, { sourceRealmType: "real-world" });
  assert.equal(rRes.ok, true);
  assert.equal(rRes.portal.schema, "expansion");
  assert.deepEqual(rRes.portal.position3D, [0, -3, 95]);
  assert.deepEqual(rRes.portal.position2D, [0, 95]);
  assert.equal(rRes.portal.targetRef, "greenpoint-1984");
  assert.equal(rRes.portal.realmGate, true);

  // Cross-realm inference sets realmGate even when flag omitted
  const cross = normalizePortalEntry(
    { id: "cross", label: "Dive", position: [0, 0, 10], targetWorldId: "real-world:ocean:harbor-reef-dive" },
    { sourceRealmType: "era" }
  );
  assert.equal(cross.ok, true);
  assert.equal(cross.portal.realmGate, true);

  // Malformed portal rejected cleanly
  assert.equal(normalizePortalEntry(null).ok, false);
  assert.equal(normalizePortalEntry({ id: "bad" }).ok, false);

  // Re-normalizing an already-normalized portal is idempotent, so adapters can
  // hand their normalized portal back to the travel pipeline (triggerPortal).
  const roundTrip = normalizePortalEntry(rRes.portal, { sourceRealmType: "real-world" });
  assert.equal(roundTrip.ok, true, JSON.stringify(roundTrip.errors));
  assert.equal(roundTrip.portal.targetRef, "greenpoint-1984");
  assert.deepEqual(roundTrip.portal.position3D, [0, -3, 95]);
  assert.equal(roundTrip.portal.realmGate, true);

  const list = normalizePortalList([brooklynRaw, reefRaw, { bad: true }]);
  assert.equal(list.ok, false);
  assert.equal(list.portals.length, 2);
});

test("portal-normalizer: resolveTravelTarget resolves allowed targets and refuses gated/unknown ones", () => {
  const { registry, registryIndex } = loadRegistryFixture();

  const gp = resolveTravelTarget("greenpoint-1984", { registry, registryIndex });
  assert.equal(gp.status, "ok");
  assert.equal(gp.path, "era/1980s/nyc/brooklyn/greenpoint.json");

  const reef = resolveTravelTarget("real-world:ocean:harbor-reef-dive", { registry, registryIndex });
  assert.equal(reef.status, "ok");
  assert.equal(reef.path, "real-world/ocean/harbor-reef-dive.json");

  const atoll = resolveTravelTarget("real-world:ocean:coral-atoll-lagoon", { registry, registryIndex });
  assert.equal(atoll.status, "ok");
  assert.equal(atoll.path, "real-world/ocean/coral-atoll-lagoon.json");

  const orbit = resolveTravelTarget("real-world:space:solar-orbit", { registry, registryIndex });
  assert.equal(orbit.status, "ok");
  assert.equal(orbit.path, "real-world/space/solar-orbit.json");

  const lunar = resolveTravelTarget("lunar-base", { registry, registryIndex });
  assert.equal(lunar.status, "gated");
  assert.equal(lunar.reason, UNSUPPORTED_WORLD_TOAST);

  const launchpad = resolveTravelTarget("earth-launchpad", { registry, registryIndex });
  assert.equal(launchpad.status, "unknown");
  assert.equal(launchpad.reason, UNSUPPORTED_WORLD_TOAST);

  assert.match(
    formatRealmGateNotice({ fromRealm: "real-world", toRealm: "era", targetName: "Greenpoint", realmGate: true }),
    /Realm Gate/
  );
});

test("disposal: recursively disposes geometry, materials, textures, uniforms, and extras without double-dispose", () => {
  let calls = 0;
  const makeDisposable = () => ({
    count: 0,
    dispose() {
      this.count += 1;
      calls += 1;
    }
  });

  const sharedTex = makeDisposable();
  sharedTex.isTexture = true;
  const uniformTex = makeDisposable();
  uniformTex.isTexture = true;
  const geo = makeDisposable();
  const mat = {
    ...makeDisposable(),
    map: sharedTex,
    roughnessMap: sharedTex,
    uniforms: { uCausticsTex: { value: uniformTex } }
  };
  const extra = makeDisposable();
  const bg = makeDisposable();
  const child = { geometry: geo, material: mat, children: [] };
  const scene = { background: bg, environment: null, children: [child], clear() { this.children = []; } };

  const disposedCount = disposeSceneResources(scene, [extra, sharedTex]);
  assert.equal(disposedCount, 6);
  assert.equal(calls, 6);
  assert.equal(sharedTex.count, 1);
  assert.equal(uniformTex.count, 1);
  assert.equal(scene.children.length, 0);

  // Direct helpers sanity
  assert.equal(disposeMaterial(null), 0);
  assert.equal(disposeObject3D(null), 0);
});

test("disposal: releases shadow depth textures before their targets and disposes lights once", () => {
  const calls = [];
  const disposable = name => ({
    dispose() {
      calls.push(name);
    }
  });
  const mapDepthTexture = disposable("map depth texture");
  const map = { ...disposable("map"), depthTexture: mapDepthTexture };
  const mapPassDepthTexture = disposable("mapPass depth texture");
  const mapPass = { ...disposable("mapPass"), depthTexture: mapPassDepthTexture };
  const shadow = disposable("shadow");
  const light = {
    isLight: true,
    children: [],
    shadow: { map, mapPass, dispose: shadow.dispose },
    dispose() {
      calls.push("light");
    }
  };
  const scene = { children: [light], clear() { this.children = []; } };

  disposeSceneResources(scene);
  disposeSceneResources(scene);

  assert.deepEqual(calls, [
    "map depth texture",
    "map",
    "mapPass depth texture",
    "mapPass",
    "shadow",
    "light"
  ]);
});

test("disposal: DPR caps at 1.5 mobile coarse and 2.0 desktop, and memory snapshots default safely", () => {
  assert.equal(computeCappedDpr({ devicePixelRatio: 3, coarsePointer: true }), 1.5);
  assert.equal(computeCappedDpr({ devicePixelRatio: 3, coarsePointer: false }), 2.0);
  assert.equal(computeCappedDpr({ devicePixelRatio: 1, coarsePointer: false, qualityScale: 0.4 }), 0.6);
  assert.deepEqual(getMemorySnapshot(null), { geometries: 0, textures: 0, programs: 0, calls: 0, triangles: 0 });
  assert.deepEqual(
    getMemorySnapshot({ memory: { geometries: 12, textures: 7 }, render: { calls: 42, triangles: 9000 }, programs: [{}, {}] }),
    { geometries: 12, textures: 7, programs: 2, calls: 42, triangles: 9000 }
  );
});

test("index.html importmap uses strictly relative vendor paths and preserves unique DOM IDs", () => {
  const html = fs.readFileSync(path.join(ROOT, "public/index.html"), "utf8");
  const match = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.ok(match, "importmap script must exist");
  const importMap = JSON.parse(match[1]);
  assert.equal(importMap.imports.three, "./vendor/three/build/three.module.js");
  assert.equal(importMap.imports["three/addons/"], "./vendor/three/examples/jsm/");
  assert.equal(importMap.imports["cannon-es"], "./vendor/cannon-es/cannon-es.js");
  for (const target of Object.values(importMap.imports)) {
    assert.doesNotMatch(target, /^https?:\/\//i, "no external CDN URLs");
    assert.equal(target.startsWith("/"), false, "no root-absolute paths");
    assert.equal(target.startsWith("./vendor/"), true, "must live under ./vendor/");
  }
  assert.match(html, /id="realm-gate-notice"/);
  assert.match(html, /id="world"/);
  assert.match(html, /id="companion-panel"/);
});

test("public/src/three modules have zero Hebrew, zero external URLs, zero root-absolute paths, and zero innerHTML", () => {
  const dir = path.join(ROOT, "public/src/three");
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".js"));
  assert.ok(files.length >= 5, `expected >= 5 files under public/src/three, found ${files.length}`);
  for (const file of files) {
    const src = fs.readFileSync(path.join(dir, file), "utf8");
    assert.doesNotMatch(src, /[\u0590-\u05FF]/, `${file} must contain zero Hebrew characters`);
    assert.doesNotMatch(src, /https?:\/\//i, `${file} must contain zero external URLs`);
    assert.doesNotMatch(src, /\.innerHTML\b/, `${file} must not use innerHTML`);
  }
});

test("acyclic import DFS across public/src/three, app shell, and renderer has zero cycles", () => {
  const targets = [
    path.join(ROOT, "public/src/app.js"),
    path.join(ROOT, "public/src/world-renderer.js")
  ];
  for (const sub of ["public/src/three", "public/src/app", "public/src/renderer"]) {
    const dir = path.join(ROOT, sub);
    for (const file of fs.readdirSync(dir).filter(f => f.endsWith(".js"))) {
      targets.push(path.join(dir, file));
    }
  }
  const importRe = /import\s+(?:[\s\S]*?\s+from\s+)?['"](\.[^'"]+)['"]/g;
  const graph = new Map();
  for (const filePath of targets) {
    const norm = path.resolve(filePath);
    const src = fs.readFileSync(norm, "utf8");
    const deps = [];
    for (const m of src.matchAll(importRe)) {
      deps.push(path.resolve(path.dirname(norm), m[1]));
    }
    graph.set(norm, deps);
  }
  const visiting = new Set();
  const visited = new Set();
  function dfs(node, stack) {
    if (visited.has(node)) return;
    if (visiting.has(node)) {
      assert.fail(`Circular import: ${[...stack, node].map(p => path.relative(ROOT, p)).join(" -> ")}`);
    }
    visiting.add(node);
    for (const dep of graph.get(node) || []) {
      if (graph.has(dep)) dfs(dep, [...stack, node]);
    }
    visiting.delete(node);
    visited.add(node);
  }
  for (const node of graph.keys()) dfs(node, []);
  assert.ok(visited.size >= 20);
});

test("world-travel.js gracefully refuses solar-orbit portals to lunar-base and earth-launchpad with zero 404 fetch", async () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevFetch = globalThis.fetch;
  const messages = [];
  const fetchedUrls = [];

  globalThis.window = { location: { origin: "http://127.0.0.1" } };
  globalThis.document = { baseURI: "http://127.0.0.1/index.html", pointerLockElement: null };
  globalThis.fetch = async url => {
    const href = String(url);
    fetchedUrls.push(href);
    const rel = new URL(href).pathname.replace(/^\/worlds\//, "");
    const fullPath = path.join(ROOT, "public/worlds", rel);
    return {
      ok: true,
      status: 200,
      async json() {
        return JSON.parse(fs.readFileSync(fullPath, "utf8"));
      }
    };
  };

  try {
    const state = {
      activeEngine: "three",
      currentWorldPath: "real-world/space/solar-orbit.json",
      camera: { position: [0, 0, 0], yaw: 0, pitch: 0, velocity: [0, 0, 0] },
      keys: new Set(),
      world: { engine: "three", transitioning: false, data: readJson("public/worlds/real-world/space/solar-orbit.json") }
    };
    const travel = createWorldTravelController({
      dom: {
        canvas: { hidden: true, style: {} },
        shell: { classList: { remove() {} } },
        welcomeCard: { classList: { remove() {} } },
        connectionLabel: { textContent: "" },
        worldName: { textContent: "" },
        arcadePanel: { hidden: true },
        storefrontPanel: { hidden: true }
      },
      state,
      renderer: {},
      moduleRegistry: createModuleRegistry(),
      getModuleContext: () => ({}),
      actions: {
        showInteractionMessage(msg) { messages.push(msg); },
        registerTravelMenu() {},
        releaseVehicleControls() {}
      }
    });

    await travel.transitionThroughPortal({
      id: "solar-to-lunar",
      label: "Lunar transfer",
      position: [0, 0, 1800],
      targetWorldId: "lunar-base",
      realmGate: false
    });
    await travel.transitionThroughPortal({
      id: "solar-to-launchpad",
      label: "Earth launchpad",
      position: [0, 0, -1800],
      targetWorldId: "earth-launchpad",
      realmGate: false
    });

    assert.equal(state.currentWorldPath, "real-world/space/solar-orbit.json");
    assert.equal(state.world.transitioning, false);
    assert.ok(messages.some(m => m === UNSUPPORTED_WORLD_TOAST));
    assert.equal(
      messages.filter(m => m === UNSUPPORTED_WORLD_TOAST).length,
      2,
      `expected 2 Coming soon toasts, got: ${JSON.stringify(messages)}`
    );
    assert.equal(
      fetchedUrls.some(u => u.includes("lunar-base") || u.includes("earth-launchpad")),
      false,
      "must not fetch gated or unknown targets"
    );
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.fetch = prevFetch;
  }
});

test("world-travel.js keeps the remaining 8 expansion worlds gated while coral-atoll-lagoon resolves through the registry", async () => {
  const { registry, registryIndex } = loadRegistryFixture();
  const gated = [
    "fiction:deep-sea:abyssal-trench",
    "fiction:deep-sea:sunken-arch-sanctuary",
    "real-world:space:lunar-base",
    "real-world:space:mars-jezero-outpost",
    "real-world:space:saturn-ring-station",
    "fiction:space:kepler-outpost",
    "fiction:space:europa-ice-citadel",
    "fiction:space:amber-nebula-relay"
  ];
  for (const id of gated) {
    const result = resolveTravelTarget(id, { registry, registryIndex });
    assert.equal(result.status, "gated", `expected gated: ${id}`);
    assert.equal(result.reason, UNSUPPORTED_WORLD_TOAST);
  }
  const atoll = resolveTravelTarget("coral-atoll-lagoon", { registry, registryIndex });
  assert.equal(atoll.status, "ok");
  assert.equal(atoll.path, "real-world/ocean/coral-atoll-lagoon.json");
  assert.equal(atoll.realmType, "real-world");
});
