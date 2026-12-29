import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  BROOKLYN_GLB_CAST_SPECS,
  CAST_INDOOR_LOAD_RADIUS_M,
  CAST_INDOOR_UNLOAD_RADIUS_M,
  CAST_STREAM_LOAD_RADIUS_M,
  CAST_STREAM_UNLOAD_RADIUS_M,
  shouldWantBrooklynCastSpec
} from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-cast-specs.js";

const root = process.cwd();
const readJson = rel => JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
const readText = rel => fs.readFileSync(path.join(root, rel), "utf8");

test("atlantic-ave.json keeps 20 procedural NPC entries (preserved for procedural/WebGL1 fallback)", () => {
  const data = readJson("public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json");
  const people = Array.isArray(data.people) ? data.people : [];
  assert.equal(people.length, 20);
  const ids = people.map(p => p.id || null);
  assert.ok(ids.includes("patrol-walker-4"));
  assert.ok(ids.includes("pharmacy-window-browser"));
  assert.ok(ids.includes("patrol-walker-1"));
  assert.ok(ids.includes("patrol-walker-2"));
  assert.ok(ids.includes("patrol-walker-3"));
  // The unnamed smoker at (5.45,0,1) must remain in data (procedural mode needs it).
  const smoker = people.find(p => !p.id && p.smoker === true);
  assert.ok(smoker);
  assert.deepEqual(smoker.position, [5.45, 0, 1]);
});

test("GLB mode suppresses all 20 procedural NPCs while procedural mode keeps them intact", () => {
  const data = readJson("public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json");
  const originalPeople = data.people;

  // Mirror brooklyn-scene-world.js decision: GLB mode suppresses all procedural NPCs.
  const useGlbPedestrians = !false && Boolean({}); // proceduralRenderer=false, assetLoader truthy
  const actorsDataGlb = useGlbPedestrians ? { ...data, people: [] } : data;
  assert.equal(actorsDataGlb.people.length, 0);
  // Original data is not mutated.
  assert.equal(originalPeople.length, 20);
  assert.equal(data.people.length, 20);

  // Procedural/WebGL1 fallback: all 20 remain.
  const proceduralRenderer = true;
  const useGlbPedestriansProcedural = !proceduralRenderer && Boolean({});
  const actorsDataProcedural = useGlbPedestriansProcedural ? { ...data, people: [] } : data;
  assert.equal(actorsDataProcedural.people.length, 20);
  assert.equal(actorsDataProcedural, data);

  // Source guard: world builder must empty people only in GLB mode (main + parallel block).
  const worldSrc = readText("public/worlds/packages/brooklyn-1984/src/scene/brooklyn-scene-world.js");
  assert.match(worldSrc, /actorsData\s*=\s*useGlbPedestrians\s*\?\s*\{\s*\.\.\.data,\s*people:\s*\[\s*\]\s*\}\s*:\s*data/);
  assert.match(worldSrc, /includeHeroVignettes:\s*!useGlbPedestrians/);
  assert.match(worldSrc, /siblingData:\s*useGlbPedestrians\s*\?\s*\{\s*\.\.\.siblingData,\s*people:\s*\[\s*\]\s*\}\s*:\s*siblingData/);
  assert.match(worldSrc, /procedural\/WebGL1 fallback keeps the full people list intact/i);
});

test("cast streaming uses hysteresis load/unload radii without thrashing", () => {
  assert.equal(CAST_STREAM_LOAD_RADIUS_M, 34);
  assert.equal(CAST_STREAM_UNLOAD_RADIUS_M, 50);
  assert.ok(CAST_STREAM_UNLOAD_RADIUS_M > CAST_STREAM_LOAD_RADIUS_M);

  const spec = { label: "test", worldX: 0, worldZ: 0 };
  // Far away: not wanted.
  assert.equal(shouldWantBrooklynCastSpec(spec, 100, 0, false), false);
  // Inside load radius: wanted.
  assert.equal(shouldWantBrooklynCastSpec(spec, 33.9, 0, false), true);
  // Between load and unload while already wanted: stays wanted (hysteresis, no thrash).
  assert.equal(shouldWantBrooklynCastSpec(spec, 40, 0, true), true);
  assert.equal(shouldWantBrooklynCastSpec(spec, 49.9, 0, true), true);
  // Past unload radius while wanted: unloads.
  assert.equal(shouldWantBrooklynCastSpec(spec, 50.1, 0, true), false);
  // Between load/unload when not wanted: stays not wanted (no premature load).
  assert.equal(shouldWantBrooklynCastSpec(spec, 40, 0, false), false);
});

test("indoor clerk_pharmacy is deferred until near door/inside and unloads with hysteresis", () => {
  assert.equal(CAST_INDOOR_LOAD_RADIUS_M, 5.5);
  assert.equal(CAST_INDOOR_UNLOAD_RADIUS_M, 8.5);
  assert.ok(CAST_INDOOR_UNLOAD_RADIUS_M > CAST_INDOOR_LOAD_RADIUS_M);

  const clerk = BROOKLYN_GLB_CAST_SPECS.find(s => s.label === "clerk_pharmacy");
  assert.ok(clerk);
  assert.equal(clerk.indoor, true);
  assert.equal(clerk.worldX, 11.62);
  assert.equal(clerk.worldZ, -19.0);

  // Player at spawn/far away: must not load.
  assert.equal(shouldWantBrooklynCastSpec(clerk, 0, 19, false), false);
  // Player on sidewalk outside pharmacy (near door x=6.5,z=-19) is within 5.5m of clerk (dist ~5.12): loads.
  assert.equal(shouldWantBrooklynCastSpec(clerk, 6.5, -19, false), true);
  // Player inside pharmacy: loaded.
  assert.equal(shouldWantBrooklynCastSpec(clerk, 10.0, -19, false), true);
  // Just outside unload radius but previously wanted: still wanted (hysteresis).
  const justInsideUnloadX = 11.62 - 8.4;
  assert.equal(shouldWantBrooklynCastSpec(clerk, justInsideUnloadX, -19, true), true);
  // Beyond unload radius: unloads.
  assert.equal(shouldWantBrooklynCastSpec(clerk, 11.62 - 8.6, -19, true), false);
});

test("removing a single BROOKLYN_GLB_CAST_SPECS entry removes only that character cleanly", () => {
  const original = BROOKLYN_GLB_CAST_SPECS;
  assert.equal(original.length, 9);
  const withoutFrank = original.filter(spec => spec.label !== "man_smoker");
  assert.equal(withoutFrank.length, 8);
  assert.ok(!withoutFrank.some(spec => spec.label === "man_smoker"));
  // Other entries remain intact and in order.
  const originalLabels = original.map(s => s.label);
  const remainingLabels = withoutFrank.map(s => s.label);
  assert.deepEqual(remainingLabels, originalLabels.filter(l => l !== "man_smoker"));
  // The removed entry does not affect other specs' anchors/roles.
  const oldMan = withoutFrank.find(s => s.label === "old_man_walker");
  assert.ok(oldMan);
  assert.equal(oldMan.role, "crossing-elder");
  assert.equal(oldMan.replacesProceduralId, "crossing-elder");

  // Scene cast source supports dynamic specs (no hardcoded "8" assumption).
  const castSrc = readText("public/worlds/packages/brooklyn-1984/src/scene/brooklyn-scene-cast.js");
  assert.doesNotMatch(castSrc, /all 8 installed v11 characters/);
  assert.match(castSrc, /for \(const spec of glbPedestrianSpecs\)/);
  assert.match(castSrc, /shouldWantBrooklynCastSpec/);
});
