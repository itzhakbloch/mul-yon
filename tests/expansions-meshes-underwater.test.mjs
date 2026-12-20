import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { buildUnderwaterZone } from "../public/src/biomes/underwater-scene.js";
import { validateMeshBuffer } from "../public/src/expansion-meshes/mesh-core.js";
import {
  buildCoralClusterMesh,
  buildFishBodyMesh,
  buildKelpFrondMesh,
  buildShipwreckMesh,
  buildTerrainMesh,
  buildVentChimneyMesh,
  packFishInstances,
  packFloraInstances,
  packInstanceColors,
  packInstanceMatrices,
  packVentInstances
} from "../public/src/expansion-meshes/underwater-meshes.js";
import {
  UNDERWATER_SHADER_SOURCES,
  UNDERWATER_FOG_FRAGMENT,
  FLORA_SWAY_VERTEX,
  SONAR_SWEEP_FRAGMENT,
  describeShader,
  validateShaderSource
} from "../public/src/expansion-meshes/underwater-shaders.js";

const OCEAN_WORLDS = [
  new URL("../public/worlds/real-world/ocean/harbor-reef-dive.json", import.meta.url),
  new URL("../public/worlds/fiction/deep-sea/abyssal-trench.json", import.meta.url)
];

const loadZones = async () => {
  const zones = [];
  for (const url of OCEAN_WORLDS) {
    const world = JSON.parse(await readFile(url, "utf8"));
    const hydrated = buildUnderwaterZone(world);
    assert.equal(hydrated.ok, true, hydrated.errors.join(", "));
    zones.push(hydrated.zone);
  }
  return zones;
};

const assertValid = (mesh, label, maxTriangles) => {
  const result = validateMeshBuffer(mesh, maxTriangles ? { maxTriangles } : {});
  assert.equal(result.ok, true, `${label}: ${result.errors.join(", ")}`);
  return result.stats;
};

const allFinite = array => Array.from(array).every(Number.isFinite);

test("underwater GLSL sources are balanced and complete", () => {
  const names = Object.keys(UNDERWATER_SHADER_SOURCES);
  assert.equal(names.length, 8);
  for (const [name, source] of Object.entries(UNDERWATER_SHADER_SOURCES)) {
    const result = validateShaderSource(source);
    assert.equal(result.ok, true, `${name}: ${result.errors.join(", ")}`);
    assert.match(source, /void main\s*\(/);
    assert.doesNotMatch(source, /\$\{/);
    assert.ok(describeShader(name).includes(name));
  }
  assert.match(UNDERWATER_FOG_FRAGMENT, /uFogDensity/);
  assert.match(UNDERWATER_FOG_FRAGMENT, /uWaterColor/);
  assert.match(FLORA_SWAY_VERTEX, /uSwayPhase/);
  assert.match(FLORA_SWAY_VERTEX, /aSwayWeight/);
  assert.match(SONAR_SWEEP_FRAGMENT, /uSweepRadius/);
  assert.equal(validateShaderSource("").ok, false);
  assert.equal(validateShaderSource("void main() {").ok, false);
  assert.equal(validateShaderSource("void main() { float a = ${b}; }").ok, false);
  assert.equal(validateShaderSource("void main() { <script> }").ok, false);
  assert.equal(validateShaderSource("void main() { #include foo }").ok, false);
  assert.equal(validateShaderSource("void main() { gl_FragColor = vec4(1.0); }").ok, true);
  assert.equal(describeShader("missing"), "Unknown underwater shader \"missing\".");
});

test("terrain meshes match each ocean heightfield with a clamped skirt", async () => {
  const zones = await loadZones();
  for (const zone of zones) {
    const segments = 20;
    const terrain = buildTerrainMesh(zone.heightfield, { segments, skirtDepth: 6 });
    const stats = assertValid(terrain, `${zone.id} terrain`, 20000);
    const { width, depth } = zone.heightfield.params;
    assert.ok(Math.abs(stats.bounds.min[0] + width / 2) < 1e-3);
    assert.ok(Math.abs(stats.bounds.max[0] - width / 2) < 1e-3);
    assert.ok(Math.abs(stats.bounds.min[2] + depth / 2) < 1e-3);
    assert.ok(Math.abs(stats.bounds.max[2] - depth / 2) < 1e-3);
    assert.ok(stats.bounds.min[1] >= zone.heightfield.minHeight - 6 - 1e-3);
    assert.ok(stats.bounds.max[1] <= zone.heightfield.maxHeight + 1e-3);
    assert.equal(terrain.segments, segments);

    let skirtVertices = 0;
    for (let index = 0; index < terrain.vertexCount; index += 1) {
      const ny = terrain.normals[index * 3 + 1];
      assert.ok(ny >= -1e-9, "terrain normals never point down");
      assert.ok(terrain.uvs[index * 2] >= 0 && terrain.uvs[index * 2] <= 1);
      assert.ok(terrain.uvs[index * 2 + 1] >= 0 && terrain.uvs[index * 2 + 1] <= 1);
      assert.ok(terrain.colors[index * 3] >= 0 && terrain.colors[index * 3] <= 1);
      if (ny === 0) skirtVertices += 1;
    }
    assert.equal(skirtVertices, 4 * segments * 6, "one quad pair per boundary cell");
    assert.deepEqual(buildTerrainMesh(zone.heightfield, { segments, skirtDepth: 6 }).positions, terrain.positions);
  }
});

test("shipwreck meshes stay grounded on the local heightfield", async () => {
  const zones = await loadZones();
  for (const zone of zones) {
    for (const wreck of zone.wrecks) {
      const mesh = buildShipwreckMesh(wreck);
      assertValid(mesh, `${zone.id}/${wreck.id}`, 5000);
      assert.equal(mesh.sourceId, wreck.id);
      assert.equal(mesh.style, wreck.style);
      const partBaseMin = Math.min(...wreck.parts.map(part => part.position[1]));
      assert.ok(Math.abs(mesh.bounds.min[1] - partBaseMin) < 1e-4, "wreck mesh base matches the lowest structural part");
      for (const part of wreck.parts.filter(entry => entry.grounded)) {
        assert.equal(part.position[1], zone.heightfield.heightAt(part.position[0], part.position[2]));
      }
      assert.deepEqual(buildShipwreckMesh(wreck).positions, mesh.positions);
    }
  }
  const [harbor] = zones;
  const wooden = harbor.wrecks.find(wreck => wreck.style === "wooden-hull");
  const steel = harbor.wrecks.find(wreck => wreck.style === "steel-freighter");
  assert.ok(wooden && steel);
  assert.notDeepEqual(buildShipwreckMesh(wooden).positions, buildShipwreckMesh(steel).positions);
});

test("kelp, coral, and vent meshes are grounded, valid, and seeded", () => {
  const kelp = buildKelpFrondMesh({ height: 5, width: 0.2 });
  assertValid(kelp, "kelp");
  assert.equal(kelp.swayWeights.length, kelp.vertexCount);
  assert.ok(Math.abs(kelp.bounds.min[1]) < 1e-6, "kelp root grounded");
  assert.ok(Math.min(...kelp.swayWeights) < 0.05, "root has no sway");
  assert.ok(Math.max(...kelp.swayWeights) > 0.95, "tip sways fully");

  for (const kind of ["coral-fan", "coral-brain"]) {
    const coral = buildCoralClusterMesh({ seed: 7, kind });
    assertValid(coral, kind);
    assert.ok(Math.abs(coral.bounds.min[1]) < 1e-6, `${kind} grounded`);
    assert.deepEqual(buildCoralClusterMesh({ seed: 7, kind }).positions, coral.positions);
    assert.notDeepEqual(buildCoralClusterMesh({ seed: 8, kind }).positions, coral.positions);
  }

  const vent = buildVentChimneyMesh({ seed: 3 });
  assertValid(vent, "vent-chimney");
  assert.ok(Math.abs(vent.bounds.min[1]) < 1e-6);
  assert.ok(vent.bounds.max[1] > 2);
  assert.deepEqual(buildVentChimneyMesh({ seed: 3 }).positions, vent.positions);
});

test("fish body meshes expose tail-wag bone weights for every species", async () => {
  const zones = await loadZones();
  const species = new Set(zones.flatMap(zone => zone.schools.map(school => school.species)));
  assert.ok(species.size >= 4);
  for (const speciesId of species) {
    const body = buildFishBodyMesh(speciesId);
    assertValid(body, `fish/${speciesId}`);
    assert.equal(body.species, speciesId);
    assert.equal(body.boneWeights.length, body.vertexCount);
    assert.equal(body.boneCount, 2);
    assert.ok(Math.min(...body.boneWeights) < 0.1, "head is rigid");
    assert.ok(Math.max(...body.boneWeights) > 0.9, "tail wags");
    let headTotal = 0;
    let tailTotal = 0;
    let headCount = 0;
    let tailCount = 0;
    for (let index = 0; index < body.vertexCount; index += 1) {
      if (body.positions[index * 3 + 2] < -0.1) { headTotal += body.boneWeights[index]; headCount += 1; }
      if (body.positions[index * 3 + 2] > 0.2) { tailTotal += body.boneWeights[index]; tailCount += 1; }
    }
    assert.ok(tailCount > 0 && headCount > 0);
    assert.ok(tailTotal / tailCount > headTotal / headCount, "tail weights exceed head weights");
  }
});

test("instance packers produce finite, bounded, deterministic attributes", async () => {
  const zones = await loadZones();
  for (const zone of zones) {
    const flora = packFloraInstances(zone.flora);
    assert.equal(flora.count, zone.flora.count);
    assert.equal(flora.matrices.length, flora.count * 16);
    assert.ok(allFinite(flora.matrices));
    assert.ok(Array.from(flora.colors).every(value => value >= 0 && value <= 1));
    assert.ok(Array.from(flora.phases).every(value => value >= 0 && value <= Math.PI * 2));
    assert.ok(Array.from(flora.speeds).every(value => value > 0));
    assert.ok(Array.from(flora.amplitudes).every(value => value > 0));
    assert.ok(Array.from(flora.swayWeights).every(value => value >= 0.2 && value <= 1));

    const vents = packVentInstances(zone.bubbles);
    assert.equal(vents.count, zone.bubbles.count);
    assert.ok(allFinite(vents.matrices));
    assert.ok(Array.from(vents.rates).every(value => value > 0));

    for (const school of zone.schools) {
      const fish = packFishInstances(school);
      assert.equal(fish.count, school.fish.length);
      assert.equal(fish.species, school.species);
      assert.equal(fish.matrices.length, fish.count * 16);
      assert.ok(allFinite(fish.matrices));
      assert.ok(Array.from(fish.colors).every(value => value >= 0 && value <= 1));
      assert.ok(Array.from(fish.phases).every(value => value >= 0 && value < Math.PI * 2));
      assert.ok(Array.from(fish.speeds).every(value => value >= 0));
      assert.deepEqual(packFishInstances(school), fish);
    }
  }
  const matrices = packInstanceMatrices([{ position: [1, 2, 3], rotationY: 0.5, scale: 2 }, null]);
  assert.equal(matrices.length, 32);
  assert.ok(allFinite(matrices));
  const colors = packInstanceColors([[2, -1, 0.5]]);
  assert.deepEqual(Array.from(colors), [1, 0, 0.5]);
  assert.equal(packInstanceMatrices().length, 0);
  assert.equal(packInstanceColors(null).length, 0);
});
