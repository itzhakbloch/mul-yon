import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import * as THREE from "../public/vendor/three/build/three.module.js";
import { createOceanSceneAdapter } from "../public/src/three/ocean-scene-adapter.js";

const ROOT = process.cwd();

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
}

function makeCanvasMock() {
  const gradient = { addColorStop() {} };
  const ctx = {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    lineCap: "butt",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    font: "10px sans-serif",
    textAlign: "start",
    textBaseline: "alphabetic",
    save() {},
    restore() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    rect() {},
    clip() {},
    fill() {},
    stroke() {},
    fillText() {},
    translate() {},
    rotate() {},
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createImageData(width, height) {
      return { width, height, data: new Uint8ClampedArray(width * height * 4) };
    },
    putImageData() {}
  };
  return {
    width: 0,
    height: 0,
    getContext(kind) {
      return kind === "2d" ? ctx : null;
    }
  };
}

function countLiveGeometries(root) {
  let count = 0;
  root.traverse((obj) => {
    if (obj.geometry && typeof obj.geometry.dispose === "function") count += 1;
  });
  return count;
}

const oceanData = readJson("public/worlds/real-world/ocean/harbor-reef-dive.json");
const atollData = readJson("public/worlds/real-world/ocean/coral-atoll-lagoon.json");

function buildAdapter(opts = {}) {
  return createOceanSceneAdapter({ THREE, data: oceanData, reducedMotion: false, actions: {}, ...opts });
}

function buildAtollAdapter(opts = {}) {
  return createOceanSceneAdapter({ THREE, data: atollData, reducedMotion: false, actions: {}, ...opts });
}

test("ocean adapter: builds harbor-reef-dive with flora/fauna/atmosphere and disposes cleanly", () => {
  const previousDocument = globalThis.document;
  globalThis.document = { baseURI: "", createElement: (tag) => (tag === "canvas" ? makeCanvasMock() : null) };
  try {
    const messages = [];
    const adapter = buildAdapter({ actions: { showInteractionMessage: (m) => messages.push(m) } });
    try {
      assert.equal(typeof adapter.update, "function");
      assert.equal(typeof adapter.handleKeyAction, "function");
      assert.equal(typeof adapter.getNearbyPrompt, "function");
      assert.equal(typeof adapter.triggerPortal, "function");
      assert.equal(typeof adapter.getTelemetryText, "function");
      assert.equal(typeof adapter.getDiagnostics, "function");
      assert.equal(typeof adapter.dispose, "function");
      assert.ok(adapter.scene);
      assert.ok(adapter.camera);

      const diag = adapter.getDiagnostics();
      assert.equal(diag.environment, "ocean");
      assert.equal(diag.worldId, oceanData.worldId);
      assert.ok(diag.counts.wrecks >= 1);
      assert.ok(diag.counts.kelp >= 20, `expected lush kelp, got ${diag.counts.kelp}`);
      assert.ok(diag.counts.seagrass >= 100, `expected seagrass meadow, got ${diag.counts.seagrass}`);
      assert.ok(diag.counts.corals >= 20, `expected coral variety, got ${diag.counts.corals}`);
      assert.ok(diag.counts.fish >= 20, `expected fish, got ${diag.counts.fish}`);
      assert.ok(diag.counts.tropicalFish >= 20, `expected tropical fish, got ${diag.counts.tropicalFish}`);
      assert.ok(diag.counts.baitfish >= 50, `expected baitfish school, got ${diag.counts.baitfish}`);
      assert.ok(diag.counts.creatures >= 8, `expected diverse creatures, got ${diag.counts.creatures}`);
      assert.ok(diag.counts.bioSpecks >= 50);
      assert.ok(diag.counts.portals >= 1);

      // Update advances smoothly and stays within bounds.
      const before = adapter.getDiagnostics().position.slice();
      for (let i = 0; i < 60; i += 1) {
        adapter.update(0.016, i * 16, { throttle: 0.6, steer: 0.1, dive: -0.2, lookX: 0, lookY: 0 });
      }
      const after = adapter.getDiagnostics();
      assert.equal(Number.isFinite(after.position[0]), true);
      assert.equal(Number.isFinite(after.position[1]), true);
      assert.equal(Number.isFinite(after.position[2]), true);
      assert.ok(after.position[1] <= -0.5, "submarine must not rise above maxY=-0.5");
      assert.ok(after.position[1] >= -45, "submarine must stay within world depth");
      assert.ok(Math.abs(after.position[0]) <= 100, "x within bounds");
      assert.ok(Math.abs(after.position[2]) <= 100, "z within bounds");
      assert.notDeepEqual(after.position, before, "simulation should move");

      // Key actions: camera/sonar/floodlight.
      assert.equal(adapter.handleKeyAction("KeyV"), true);
      assert.equal(adapter.handleKeyAction("KeyG"), true);
      assert.equal(adapter.handleKeyAction("KeyL"), true);
      assert.equal(adapter.handleKeyAction("KeyP"), true);
      assert.equal(adapter.handleKeyAction("KeyX"), false);
      assert.ok(messages.some((m) => m.includes("Camera:")));
      assert.ok(messages.some((m) => m.includes("Sonar")));
      assert.ok(messages.some((m) => m.includes("Floodlight")));

      const telem = adapter.getTelemetryText();
      assert.match(telem, /DEPTH/);
      assert.match(telem, /PRESS/);
    } finally {
      adapter.dispose();
    }
    assert.equal(adapter.scene.children.length, 0, "dispose must clear the scene graph");
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("ocean adapter: reduced motion builds and updates without NaNs", () => {
  const previousDocument = globalThis.document;
  globalThis.document = { baseURI: "", createElement: (tag) => (tag === "canvas" ? makeCanvasMock() : null) };
  try {
    const adapter = buildAdapter({ reducedMotion: true });
    try {
      for (let i = 0; i < 30; i += 1) adapter.update(0.016, i * 16, { throttle: 0.2, steer: -0.2, dive: 0.1 });
      const diag = adapter.getDiagnostics();
      for (const v of diag.position) assert.equal(Number.isFinite(v), true);
      assert.equal(Number.isFinite(diag.depth), true);
      assert.ok(diag.counts.creatures >= 8);
    } finally {
      adapter.dispose();
    }
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("ocean adapter: portal prompt and trigger preserve Greenpoint return contract", () => {
  const previousDocument = globalThis.document;
  globalThis.document = { baseURI: "", createElement: (tag) => (tag === "canvas" ? makeCanvasMock() : null) };
  try {
    const transitions = [];
    const adapter = buildAdapter({ actions: { transitionThroughPortal: (p) => transitions.push(p) } });
    try {
      // Drive submarine toward the portal area near [0,-3,28] (world JSON position).
      for (let i = 0; i < 240; i += 1) {
        adapter.update(0.05, i * 50, { throttle: 1, steer: 0, dive: 0.2 });
      }
      // Either auto-triggered by proximity or prompt is available near dock/portal.
      const prompt = adapter.getNearbyPrompt();
      if (prompt) {
        assert.equal(typeof prompt.onTrigger, "function");
        prompt.onTrigger();
      } else {
        // Force trigger by id/path from diagnostics.
        const diag = adapter.getDiagnostics();
        assert.ok(diag.portals.length >= 1);
        assert.equal(adapter.triggerPortal(diag.portals[0].id), true);
      }
      assert.ok(transitions.length >= 1, "expected a portal transition");
      const target = transitions[0];
      assert.equal(typeof target.targetRef, "string");
      assert.match(target.targetRef, /greenpoint|era\/1980s\/nyc\/brooklyn\/greenpoint/i);
    } finally {
      adapter.dispose();
    }
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("ocean adapter: builds coral-atoll-lagoon with reef flora/fauna/wrecks and disposes cleanly", () => {
  const previousDocument = globalThis.document;
  globalThis.document = { baseURI: "", createElement: (tag) => (tag === "canvas" ? makeCanvasMock() : null) };
  try {
    const transitions = [];
    const adapter = buildAtollAdapter({ actions: { transitionThroughPortal: (p) => transitions.push(p) } });
    try {
      const diag = adapter.getDiagnostics();
      assert.equal(diag.environment, "ocean");
      assert.equal(diag.worldId, atollData.worldId);
      assert.equal(diag.counts.wrecks, atollData.wrecks.length);
      assert.ok(diag.counts.corals >= 20, `expected lagoon corals, got ${diag.counts.corals}`);
      assert.ok(diag.counts.fish >= 20, `expected lagoon fish, got ${diag.counts.fish}`);
      assert.ok(diag.counts.baitfish >= 10, `expected sardine school, got ${diag.counts.baitfish}`);
      assert.equal(diag.counts.vents, atollData.vents.length);
      assert.equal(diag.counts.portals, atollData.portals.length);
      assert.equal(diag.portals[0].targetRef, "harbor-reef-dive");
      assert.equal(diag.portals[0].realmGate, false);

      for (let i = 0; i < 45; i += 1) {
        adapter.update(0.016, i * 16, { throttle: 0.5, steer: 0.1, dive: -0.1, lookX: 0, lookY: 0 });
      }
      const after = adapter.getDiagnostics();
      for (const v of after.position) assert.equal(Number.isFinite(v), true);
      assert.ok(after.position[1] <= -0.5, "submarine must remain submerged");
      assert.match(adapter.getTelemetryText(), /DEPTH/);
      assert.match(adapter.getTelemetryText(), /PRESS/);

      assert.equal(adapter.triggerPortal(diag.portals[0].id), true);
      assert.equal(transitions.length, 1);
      assert.equal(transitions[0].targetRef, "harbor-reef-dive");
    } finally {
      adapter.dispose();
    }
    assert.equal(adapter.scene.children.length, 0, "dispose must clear the scene graph");
    assert.equal(countLiveGeometries(adapter.scene), 0, "dispose must leave zero live geometries");
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
