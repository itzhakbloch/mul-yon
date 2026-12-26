import assert from "node:assert/strict";
import test from "node:test";

import * as THREE from "../../../../vendor/three/build/three.module.js";
import {
  LAUNCHPAD_BOARDING,
  PIER_BOARDING,
  SPACESHIP_WORLD_ID,
  SUBMARINE_WORLD_ID,
  buildWorldEntries
} from "../src/scene/brooklyn-entries.js";
import { createBrooklynInteractions } from "../src/scene/brooklyn-interactions.js";
import { disposeSceneResources } from "../../../../src/core/engine/disposal.js";
import { normalizePortalEntry } from "../../../../src/core/engine/portal-normalizer.js";

const STREET = Object.freeze({ width: 11, length: 76, centerZ: -9 });

function build(overrides = {}) {
  const parent = new THREE.Group();
  const disposables = [];
  const entries = buildWorldEntries({
    THREE,
    parent,
    street: STREET,
    unitBoxGeo: new THREE.BoxGeometry(1, 1, 1),
    disposables,
    reducedMotion: false,
    ...overrides
  });
  return { parent, disposables, entries };
}

test("diegetic boardings expose the submarine and spaceship anchors with valid portal targets", () => {
  const { entries } = build();
  assert.equal(entries.boardings.length, 2);
  const byKind = Object.fromEntries(entries.boardings.map(entry => [entry.kind, entry]));
  assert.equal(byKind.submarine.label, "BOARD THE SUBMARINE");
  assert.equal(byKind.submarine.targetWorldId, SUBMARINE_WORLD_ID);
  assert.equal(byKind.spaceship.label, "BOARD THE SPACESHIP");
  assert.equal(byKind.spaceship.targetWorldId, SPACESHIP_WORLD_ID);
  assert.deepEqual(byKind.submarine.position, PIER_BOARDING.position);
  assert.deepEqual(byKind.spaceship.position, LAUNCHPAD_BOARDING.position);

  // Every anchor is reachable from inside the Greenpoint movement bounds.
  const bounds = { minX: -12.8, maxX: 12.8, minZ: -44, maxZ: 26 };
  for (const boarding of entries.boardings) {
    const x = Math.min(bounds.maxX, Math.max(bounds.minX, boarding.position[0]));
    const z = Math.min(bounds.maxZ, Math.max(bounds.minZ, boarding.position[1]));
    const distance = Math.hypot(boarding.position[0] - x, boarding.position[1] - z);
    assert.ok(distance <= boarding.radius, `${boarding.id} must be reachable (${distance} > ${boarding.radius})`);
  }
});

test("harbor water and vehicles animate deterministically and respect reduced motion", () => {
  const { parent, entries } = build();
  const water = parent.getObjectByName("greenpoint-harbor-water");
  assert.ok(water, "harbor water surface must exist");
  assert.equal(water.material.uniforms.uTime.value, 0);
  entries.update(0.016, 4.2, false);
  assert.equal(water.material.uniforms.uTime.value, 4.2);

  // Atmosphere colors flow into the water uniforms without new objects.
  const deepColor = water.material.uniforms.uDeepColor.value;
  entries.setAtmosphere({ nightAmount: 1, horizonColor: [10, 20, 30], sunColor: [200, 100, 50] });
  assert.equal(water.material.uniforms.uNightAmount.value, 1);
  assert.equal(water.material.uniforms.uSkyColor.value.r, 10 / 255);
  assert.equal(water.material.uniforms.uDeepColor.value, deepColor, "uniform color instance is reused");

  // Reduced motion pins the moored submarine instead of bobbing it.
  const submarine = parent.children.find(child => child.type === "Group" && child.children.some(c => c.geometry?.type === "CapsuleGeometry"));
  assert.ok(submarine, "moored submarine group must exist");
  entries.update(0.016, 9.9, true);
  const pinnedY = submarine.position.y;
  entries.update(0.016, 12.5, true);
  assert.equal(submarine.position.y, pinnedY);
  entries.update(0.016, 12.5, false);
  assert.notEqual(submarine.position.y, pinnedY);
});

test("diegetic entries dispose every geometry and material back to zero", () => {
  const { parent, disposables } = build();
  const geometries = new Set();
  const materials = new Set();
  parent.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) {
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    }
  });
  assert.ok(geometries.size > 0);
  assert.ok(materials.size > 0);

  const disposedGeometries = new Set();
  const disposedMaterials = new Set();
  for (const geometry of geometries) {
    const original = geometry.dispose.bind(geometry);
    geometry.dispose = () => { disposedGeometries.add(geometry); original(); };
  }
  for (const material of materials) {
    const original = material.dispose.bind(material);
    material.dispose = () => { disposedMaterials.add(material); original(); };
  }

  const disposed = disposeSceneResources(parent, disposables);
  assert.equal(disposedGeometries.size, geometries.size, "geometries -> 0");
  assert.equal(disposedMaterials.size, materials.size, "materials -> 0");
  assert.equal(parent.children.length, 0);
  assert.ok(disposed >= geometries.size + materials.size);
});

test("boarding prompts synthesize a valid expansion portal and respect proximity", () => {
  const transitions = [];
  const physics = {
    getInspectState: () => ({ active: false }),
    getDrivingState: () => ({ active: false }),
    getMode: () => "exterior",
    getPlayerPosition: () => [1.6, 1.65, -44],
    getHeroCar: () => null,
    getInspectableProps: () => []
  };
  const interactions = createBrooklynInteractions({
    physics,
    data: {},
    actions: { transitionThroughPortal: portal => transitions.push(portal) },
    boardings: [PIER_BOARDING, LAUNCHPAD_BOARDING],
    runtime: { yaw: 0, pitch: 0 },
    getClockPhase: () => 0.2,
    syncSharedWorldState: () => {}
  });

  const prompt = interactions.getNearbyPrompt();
  assert.ok(prompt, "submarine prompt must appear at the waterfront");
  assert.equal(prompt.id, "board-submarine");
  assert.equal(prompt.label, "BOARD THE SUBMARINE");
  assert.equal(prompt.keyHint, "E");
  prompt.onTrigger();
  assert.equal(transitions.length, 1);
  assert.equal(transitions[0].targetWorldId, SUBMARINE_WORLD_ID);
  const normalized = normalizePortalEntry(transitions[0], { sourceRealmType: "era" });
  assert.equal(normalized.ok, true, JSON.stringify(normalized.errors));
  assert.equal(normalized.portal.realmGate, true);

  physics.getPlayerPosition = () => [8.4, 1.65, 22];
  const shuttle = interactions.getNearbyPrompt();
  assert.ok(shuttle);
  assert.equal(shuttle.label, "BOARD THE SPACESHIP");
  shuttle.onTrigger();
  assert.equal(transitions[1].targetWorldId, SPACESHIP_WORLD_ID);

  physics.getPlayerPosition = () => [0, 1.65, 10];
  assert.equal(interactions.getNearbyPrompt(), null, "no boarding prompt mid-street");
});
