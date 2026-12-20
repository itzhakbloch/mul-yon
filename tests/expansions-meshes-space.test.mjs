import assert from "node:assert/strict";
import { test } from "node:test";
import { generatePlanetSurface, PLANET_STYLES } from "../public/src/biomes/planet-surface-generator.js";
import { generateStarfield, createWarpCorridor } from "../public/src/biomes/space-scene.js";
import { validateMeshBuffer } from "../public/src/expansion-meshes/mesh-core.js";
import {
  buildBeaconTowerMesh,
  buildLandingPadMarkerMesh,
  buildLunarOutpostMesh,
  buildOrbitalSphereMesh,
  buildOrbitalStationMesh,
  buildPlanetLodTiles,
  buildPlanetPatchMesh,
  buildPlanetaryRingMesh,
  buildWarpTunnelMesh,
  packStarfieldVertices
} from "../public/src/expansion-meshes/space-meshes.js";
import {
  ATMOSPHERE_LIMB_FRAGMENT,
  LANDING_CHEVRON_FRAGMENT,
  SPACE_SHADER_SOURCES,
  STAR_TWINKLE_VERTEX,
  WARP_STREAK_VERTEX,
  describeSpaceShader,
  validateSpaceShaderSource
} from "../public/src/expansion-meshes/space-shaders.js";

const assertValid = (mesh, label, maxTriangles) => {
  const result = validateMeshBuffer(mesh, maxTriangles ? { maxTriangles } : {});
  assert.equal(result.ok, true, `${label}: ${result.errors.join(", ")}`);
  return result.stats;
};

const makeSurface = (style) => generatePlanetSurface({
  seed: 42,
  style,
  realm: style === "bioluminescent-alien" ? "fiction" : "real-world",
  size: 400,
  amplitude: 8,
  landingPads: [{ id: "test-pad", position: [0, 0], radius: 12 }]
});

test("space GLSL sources are balanced and complete", () => {
  assert.equal(Object.keys(SPACE_SHADER_SOURCES).length, 8);
  for (const [name, source] of Object.entries(SPACE_SHADER_SOURCES)) {
    const result = validateSpaceShaderSource(source);
    assert.equal(result.ok, true, `${name}: ${result.errors.join(", ")}`);
    assert.match(source, /void main\s*\(/);
    assert.doesNotMatch(source, /\$\{/);
    assert.ok(describeSpaceShader(name).includes(name));
  }
  assert.match(ATMOSPHERE_LIMB_FRAGMENT, /uAtmosphereColor/);
  assert.match(STAR_TWINKLE_VERTEX, /gl_PointSize/);
  assert.match(WARP_STREAK_VERTEX, /uTime/);
  assert.match(LANDING_CHEVRON_FRAGMENT, /uPulse/);
  assert.equal(validateSpaceShaderSource("").ok, false);
  assert.equal(validateSpaceShaderSource("void main() {").ok, false);
  assert.equal(validateSpaceShaderSource("void main() { float a = ${b}; }").ok, false);
  assert.equal(validateSpaceShaderSource("void main() { #include foo }").ok, false);
  assert.equal(describeSpaceShader("missing"), "Unknown space shader \"missing\".");
});

test("planet patches are valid, deterministic, and flat over landing pads", () => {
  for (const style of PLANET_STYLES) {
    const surface = makeSurface(style);
    const tile = { minX: -100, maxX: 100, minZ: -100, maxZ: 100, segments: 20 };
    const patch = buildPlanetPatchMesh(surface, tile);
    const stats = assertValid(patch, `${style} patch`, 10000);
    assert.equal(patch.lod, 0);
    assert.equal(patch.segments, 20);
    assert.ok(stats.bounds.size.every(extent => extent > 0));
    for (let index = 0; index < patch.vertexCount; index += 1) {
      assert.ok(patch.normals[index * 3 + 1] >= -1e-9, "heightfield normals point up");
      assert.ok(patch.uvs[index * 2] >= 0 && patch.uvs[index * 2] <= 1);
      assert.ok(patch.uvs[index * 2 + 1] >= 0 && patch.uvs[index * 2 + 1] <= 1);
      assert.ok(patch.colors[index * 3] >= 0 && patch.colors[index * 3] <= 1);
      assert.ok(Math.abs(patch.positions[index * 3 + 1] - surface.heightAt(patch.positions[index * 3], patch.positions[index * 3 + 2])) < 1e-4);
    }
    const padVertices = [];
    for (let index = 0; index < patch.vertexCount; index += 1) {
      const distance = Math.hypot(patch.positions[index * 3], patch.positions[index * 3 + 2]);
      if (distance <= 11) padVertices.push(index);
    }
    assert.ok(padVertices.length >= 3, "pad area is covered by vertices");
    for (const index of padVertices) assert.ok(patch.normals[index * 3 + 1] >= 0.99, `${style} pad normal ${patch.normals[index * 3 + 1]}`);
    assert.deepEqual(buildPlanetPatchMesh(surface, tile).positions, patch.positions, `${style} deterministic`);
  }
});

test("LOD tile grids share exact edge heights", () => {
  const surface = makeSurface("dust-mesa");
  const tiles = buildPlanetLodTiles(surface, { tiles: 2, segments: 8, lod: 1 });
  assert.equal(tiles.length, 4);
  for (const tile of tiles) assertValid(tile, "lod tile", 5000);
  const [bottomLeft, topLeft, bottomRight, topRight] = tiles;
  const edgeHeights = (tile, axis, value) => {
    const heights = new Map();
    for (let index = 0; index < tile.vertexCount; index += 1) {
      const coordinate = tile.positions[index * 3 + axis];
      if (Math.abs(coordinate - value) < 1e-3) {
        const along = tile.positions[index * 3 + (axis === 0 ? 2 : 0)];
        heights.set(along.toFixed(6), tile.positions[index * 3 + 1]);
      }
    }
    return heights;
  };
  const leftSeam = edgeHeights(bottomLeft, 0, bottomLeft.tile.maxX);
  const rightSeam = edgeHeights(bottomRight, 0, bottomRight.tile.minX);
  assert.ok(leftSeam.size > 0 && rightSeam.size > 0);
  for (const [key, height] of leftSeam) {
    assert.ok(rightSeam.has(key), `missing seam vertex ${key}`);
    assert.ok(Math.abs(rightSeam.get(key) - height) < 1e-6, "vertical seam matches");
  }
  const lowerSeam = edgeHeights(bottomLeft, 2, bottomLeft.tile.maxZ);
  const upperSeam = edgeHeights(topLeft, 2, topLeft.tile.minZ);
  assert.ok(lowerSeam.size > 0 && upperSeam.size > 0);
  for (const [key, height] of lowerSeam) {
    assert.ok(upperSeam.has(key), `missing horizontal seam vertex ${key}`);
    assert.ok(Math.abs(upperSeam.get(key) - height) < 1e-6, "horizontal seam matches");
  }
  assert.equal(tiles[0].lod, 1);
  assert.equal(bottomRight.tile.minX, bottomLeft.tile.maxX);
  assert.equal(topRight.tile.minZ, bottomRight.tile.maxZ);
});

test("orbital spheres have radial normals and correct bounds", () => {
  const sphere = buildOrbitalSphereMesh({ radius: 10, segments: 24, rings: 12 });
  const stats = assertValid(sphere, "orbital sphere");
  for (let index = 0; index < sphere.vertexCount; index += 1) {
    const position = [sphere.positions[index * 3], sphere.positions[index * 3 + 1], sphere.positions[index * 3 + 2]];
    const magnitude = Math.hypot(...position);
    assert.ok(Math.abs(magnitude - 10) < 1e-4);
    const normal = [sphere.normals[index * 3], sphere.normals[index * 3 + 1], sphere.normals[index * 3 + 2]];
    const dot = (normal[0] * position[0] + normal[1] * position[1] + normal[2] * position[2]) / magnitude;
    assert.ok(dot > 0.999, `normal not radial at ${index} (${dot})`);
  }
  assert.ok(Math.abs(stats.bounds.min[1] + 10) < 1e-4);
  assert.ok(Math.abs(stats.bounds.max[1] - 10) < 1e-4);
  assert.equal(sphere.indexType, "uint16");
});

test("planetary rings carry radial UVs, alpha bands, and valid geometry", () => {
  const ring = buildPlanetaryRingMesh({ innerRadius: 2, outerRadius: 4, segments: 40 });
  assertValid(ring, "planetary ring");
  assert.equal(ring.alphas.length, ring.vertexCount);
  let minU = Infinity;
  let maxU = -Infinity;
  for (let index = 0; index < ring.vertexCount; index += 1) {
    const u = ring.uvs[index * 2];
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    assert.ok(ring.alphas[index] >= 0 && ring.alphas[index] <= 1);
    assert.ok(ring.colors[index * 3] >= 0 && ring.colors[index * 3] <= 1);
  }
  assert.equal(minU, 0);
  assert.equal(maxU, 1);
  assert.ok(ring.bands.length >= 5);
  for (let index = 1; index < ring.bands.length; index += 1) assert.ok(ring.bands[index].start >= ring.bands[index - 1].start);
  assert.ok(Math.abs(ring.bounds.min[1]) < 1e-9 && Math.abs(ring.bounds.max[1]) < 1e-9);
  assert.deepEqual(buildPlanetaryRingMesh({ innerRadius: 2, outerRadius: 4, segments: 40 }).positions, ring.positions);
});

test("stations, beacon towers, and lunar outposts are grounded and deterministic", () => {
  const station = buildOrbitalStationMesh({ seed: 4 });
  assertValid(station, "orbital station");
  assert.ok(station.bounds.size.every(extent => extent > 0));
  assert.ok(station.moduleCount >= 7);
  assert.deepEqual(buildOrbitalStationMesh({ seed: 4 }).positions, station.positions);

  const beacon = buildBeaconTowerMesh({ height: 5 });
  assertValid(beacon, "beacon tower");
  assert.equal(beacon.grounded, true);
  assert.ok(Math.abs(beacon.bounds.min[1]) < 1e-9);
  assert.ok(beacon.bounds.max[1] > 5);

  const outpost = buildLunarOutpostMesh();
  assertValid(outpost, "lunar outpost");
  assert.equal(outpost.grounded, true);
  assert.ok(Math.abs(outpost.bounds.min[1]) < 1e-9, `outpost base ${outpost.bounds.min[1]}`);
  assert.ok(outpost.parts.some(part => part.id === "dome"));
  assert.ok(outpost.parts.some(part => part.id === "beacon"));
  for (const part of outpost.parts) {
    const result = validateMeshBuffer(part.mesh);
    assert.equal(result.ok, true, `${part.id}: ${result.errors.join(", ")}`);
  }
  assert.deepEqual(buildLunarOutpostMesh().positions, outpost.positions);
});

test("starfield vertex packing stays on the sky sphere", () => {
  const field = generateStarfield({ seed: 31, count: 200 });
  const packed = packStarfieldVertices(field);
  assert.equal(packed.count, 200);
  assert.equal(packed.positions.length, 600);
  assert.equal(packed.colors.length, 600);
  assert.equal(packed.sizes.length, 200);
  assert.equal(packed.phases.length, 200);
  for (let index = 0; index < packed.count; index += 1) {
    const x = packed.positions[index * 3];
    const y = packed.positions[index * 3 + 1];
    const z = packed.positions[index * 3 + 2];
    assert.ok(Math.abs(Math.hypot(x, y, z) - packed.radius) < 1e-3);
    assert.ok(packed.sizes[index] > 0);
    assert.ok(packed.brightnesses[index] >= 0 && packed.brightnesses[index] <= 1);
    assert.ok(packed.phases[index] >= 0 && packed.phases[index] < Math.PI * 2);
    for (let channel = 0; channel < 3; channel += 1) {
      assert.ok(packed.colors[index * 3 + channel] >= 0 && packed.colors[index * 3 + channel] <= 1);
    }
  }
  assert.deepEqual(packStarfieldVertices(field), packed);
});

test("warp tunnel ribbons and landing markers are valid local geometry", () => {
  const corridor = createWarpCorridor({ fromWorldId: "solar-orbit", toWorldId: "lunar-base", seed: 12 });
  const tunnel = buildWarpTunnelMesh(corridor);
  assertValid(tunnel, "warp tunnel");
  assert.ok(tunnel.bounds.max[2] < 0, "tunnel extends in front of the camera");
  for (let index = 0; index < tunnel.vertexCount; index += 1) {
    assert.ok(tunnel.uvs[index * 2] >= 0 && tunnel.uvs[index * 2] <= 1);
    assert.ok(tunnel.uvs[index * 2 + 1] >= 0 && tunnel.uvs[index * 2 + 1] <= 1);
  }
  assert.deepEqual(buildWarpTunnelMesh(corridor).positions, tunnel.positions);

  const marker = buildLandingPadMarkerMesh({ radius: 6 });
  assertValid(marker, "landing marker");
  assert.equal(marker.radius, 6);
  assert.ok(marker.bounds.min[1] >= 0 && marker.bounds.max[1] < 0.2);
  assert.ok(marker.triangleCount > 64);
  assert.deepEqual(buildLandingPadMarkerMesh({ radius: 6 }).positions, marker.positions);
});
