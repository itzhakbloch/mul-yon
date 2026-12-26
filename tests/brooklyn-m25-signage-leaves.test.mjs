import test from "node:test";
import assert from "node:assert/strict";

import {
  BROOKLYN_SIGNAGE_VERSION,
  WALL_CLEARANCE_M,
  BROOKLYN_SIGNAGE_SPECS,
  createBrooklynInteriorSignage
} from "../public/src/three/brooklyn-interior-signage.js";
import {
  BROOKLYN_LEAF_COUNT,
  BROOKLYN_LEAF_TREES,
  writeAutumnLeafTransform
} from "../public/src/three/brooklyn-atmosphere-fx.js";

test("M25: interior signage plaques are grounded, unique, and free of quest text", () => {
  assert.equal(BROOKLYN_SIGNAGE_VERSION, 1);
  assert.ok(WALL_CLEARANCE_M >= 0.005);
  assert.ok(BROOKLYN_SIGNAGE_SPECS.length >= 11);

  const ids = new Set();
  for (const s of BROOKLYN_SIGNAGE_SPECS) {
    assert.equal(ids.has(s.id), false, `duplicate ${s.id}`);
    ids.add(s.id);
    assert.ok(s.w > 0 && s.h > 0);
    assert.ok(s.pos[1] > 0.5 && s.pos[1] < 6.0);
    const text = s.lines.join(" ");
    assert.equal(/quest|mission|xp |reward/i.test(text), false, `quest leak in ${s.id}`);
  }

  // Empire Barber price board, Pharmacy aisle signs, B44 bus stop, subway notice, 4 alley flyers, piano sheet music
  assert.ok(ids.has("sign-empire-barber-prices"));
  assert.equal(BROOKLYN_SIGNAGE_SPECS.filter(s => s.kind === "aisle-sign").length, 3);
  assert.equal(BROOKLYN_SIGNAGE_SPECS.filter(s => s.kind === "flyer").length, 4);
  assert.ok(ids.has("sign-bus-stop-b44"));
  assert.ok(ids.has("sign-subway-maintenance"));
  assert.ok(ids.has("piano-sheet-music-detail"));
});

test("M25: interior signage safely degrades in Node and disposes cleanly", () => {
  const noop = createBrooklynInteriorSignage({});
  assert.equal(noop.enabled, false);
  assert.equal(noop.dispose(), 0);

  let disposedCount = 0;
  const children = [];
  const parent = {
    add: obj => children.push(obj),
    remove: obj => {
      const idx = children.indexOf(obj);
      if (idx >= 0) children.splice(idx, 1);
    }
  };
  const mockThree = {
    Group: function Group() { this.children = []; this.add = o => this.children.push(o); },
    Mesh: function Mesh(g, m) { this.geo = g; this.mat = m; this.position = { set() {} }; this.rotation = { set() {} }; },
    PlaneGeometry: function PlaneGeometry() { this.dispose = () => { disposedCount += 1; }; },
    MeshStandardMaterial: function MeshStandardMaterial() { this.dispose = () => { disposedCount += 1; }; },
    MeshBasicMaterial: function MeshBasicMaterial() { this.dispose = () => { disposedCount += 1; }; },
    DoubleSide: 2
  };
  const signage = createBrooklynInteriorSignage({ THREE: mockThree, parent });
  assert.equal(signage.enabled, true);
  assert.equal(signage.getCount(), BROOKLYN_SIGNAGE_SPECS.length);
  assert.equal(children.length, 1);
  assert.ok(signage.dispose() > 0);
  assert.equal(children.length, 0);
  assert.equal(signage.dispose(), 0);
  assert.ok(disposedCount >= BROOKLYN_SIGNAGE_SPECS.length * 2);
});

test("M25/M29: autumn leaves match real Atlantic Ave trees, stay clear of storefront glass, and drift deterministically", () => {
  assert.equal(BROOKLYN_LEAF_COUNT, 48);
  assert.equal(BROOKLYN_LEAF_TREES.length, 4);
  for (const tree of BROOKLYN_LEAF_TREES) {
    assert.equal(Math.abs(tree.x), 5.9, "leaf anchor must match real atlantic-ave.json tree X");
  }
  const posA = [0, 0, 0];
  const rotA = [0, 0, 0];
  const posB = [0, 0, 0];
  const rotB = [0, 0, 0];
  for (let i = 0; i < BROOKLYN_LEAF_COUNT; i += 1) {
    writeAutumnLeafTransform(i, 1.25 + i * 0.3, BROOKLYN_LEAF_TREES, posA, rotA);
    assert.ok(Math.abs(posA[0]) <= 6.19, `leaf ${i} must stay clear of storefront glass: x=${posA[0]}`);
    assert.ok(posA[1] >= 0.22 && posA[1] <= 5.0);
  }
  writeAutumnLeafTransform(5, 1.25, BROOKLYN_LEAF_TREES, posA, rotA);
  writeAutumnLeafTransform(5, 1.25, BROOKLYN_LEAF_TREES, posB, rotB);
  assert.deepEqual(posA, posB);
  assert.deepEqual(rotA, rotB);

  writeAutumnLeafTransform(5, 4.75, BROOKLYN_LEAF_TREES, posB, rotB);
  assert.notEqual(posA[1], posB[1]);
});
