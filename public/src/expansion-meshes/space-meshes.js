// Space and planet mesh builders: LOD surface patches, orbital spheres,
// planetary rings, stations, outposts, starfield buffers, warp ribbons, and
// landing-pad markers. Pure TypedArray output for WebGL upload.

import { createRng } from "../biomes/rng.js";
import {
  appendOrientedQuad,
  colorFromBytes,
  createBoxMesh,
  createConeMesh,
  createCylinderMesh,
  createLatheMesh,
  createMeshBuilder,
  createPlaneMesh,
  createRingMesh,
  mergeMeshes,
  transformMesh
} from "./mesh-core.js";

export const SPACE_MESH_VERSION = 1;

function numberOr(value, fallback) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpColor(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function normalize3(v) {
  const magnitude = Math.hypot(v[0], v[1], v[2]);
  return magnitude > 1e-12 ? [v[0] / magnitude, v[1] / magnitude, v[2] / magnitude] : [0, 1, 0];
}

function surfaceVertexColor(style, y, z, half) {
  const latitude = clamp(Math.abs(z) / Math.max(1, half), 0, 1);
  const heightRamp = clamp(y / 10 + 0.5, 0, 1);
  if (style === "cratered-moon") {
    return lerpColor([0.5, 0.51, 0.55], [0.88, 0.9, 0.95], clamp(latitude * 1.2 + heightRamp * 0.2, 0, 1));
  }
  if (style === "dust-mesa") return lerpColor([0.52, 0.3, 0.18], [0.9, 0.62, 0.38], heightRamp);
  if (style === "ice-ridge") return lerpColor([0.62, 0.76, 0.86], [0.96, 0.99, 1], heightRamp);
  if (style === "bioluminescent-alien") return lerpColor([0.18, 0.08, 0.32], [0.32, 0.88, 0.78], heightRamp);
  return [0.7, 0.7, 0.7];
}

/**
 * One planet-surface LOD tile. The heightfield already flattens landing pads,
 * so pad vertices come out with ny = 1 and zero slope.
 */
export function buildPlanetPatchMesh(surface, tile = {}) {
  const bounds = surface?.bounds ?? { minX: -200, maxX: 200, minZ: -200, maxZ: 200 };
  const minX = clamp(numberOr(tile.minX, bounds.minX), bounds.minX, bounds.maxX);
  const maxX = clamp(numberOr(tile.maxX, bounds.maxX), bounds.minX, bounds.maxX);
  const minZ = clamp(numberOr(tile.minZ, bounds.minZ), bounds.minZ, bounds.maxZ);
  const maxZ = clamp(numberOr(tile.maxZ, bounds.maxZ), bounds.minZ, bounds.maxZ);
  const segments = clamp(Math.floor(numberOr(tile.segments, 8)), 2, 64);
  const lod = clamp(Math.floor(numberOr(tile.lod, 0)), 0, 4);
  const sample = typeof surface?.heightAt === "function" ? surface.heightAt : () => 0;
  const style = surface?.style ?? "cratered-moon";
  const half = (bounds.maxX - bounds.minX) / 2;
  const cellX = Math.max(1e-6, (maxX - minX) / segments);
  const cellZ = Math.max(1e-6, (maxZ - minZ) / segments);
  const epsilon = Math.max(0.25, Math.min(1, Math.min(cellX, cellZ) / 4));
  const builder = createMeshBuilder(`planet-patch-${lod}-${Math.round(minX)}-${Math.round(minZ)}`);
  const grid = [];
  for (let ix = 0; ix <= segments; ix += 1) {
    const row = [];
    const x = minX + (ix / segments) * (maxX - minX);
    for (let iz = 0; iz <= segments; iz += 1) {
      const z = minZ + (iz / segments) * (maxZ - minZ);
      const y = sample(x, z);
      const hL = sample(x - epsilon, z);
      const hR = sample(x + epsilon, z);
      const hB = sample(x, z - epsilon);
      const hF = sample(x, z + epsilon);
      const normal = normalize3([-(hR - hL) / (2 * epsilon), 1, -(hF - hB) / (2 * epsilon)]);
      row.push({
        position: [x, y, z],
        normal,
        uv: [ix / segments, iz / segments],
        color: surfaceVertexColor(style, y, z, half)
      });
    }
    grid.push(row);
  }
  for (let ix = 0; ix < segments; ix += 1) {
    for (let iz = 0; iz < segments; iz += 1) {
      appendOrientedQuad(builder, [grid[ix][iz], grid[ix + 1][iz], grid[ix + 1][iz + 1], grid[ix][iz + 1]], [0, 1, 0]);
    }
  }
  const mesh = builder.build();
  return { ...mesh, tile: { minX, maxX, minZ, maxZ }, lod, segments };
}

/** Split a surface into a tile grid; adjacent same-LOD tiles share edge heights. */
export function buildPlanetLodTiles(surface, options = {}) {
  const bounds = surface?.bounds ?? { minX: -200, maxX: 200, minZ: -200, maxZ: 200 };
  const tilesPerSide = clamp(Math.floor(numberOr(options.tiles, 2)), 1, 4);
  const segments = clamp(Math.floor(numberOr(options.segments, 8)), 2, 32);
  const lod = clamp(Math.floor(numberOr(options.lod, 0)), 0, 4);
  const stepX = (bounds.maxX - bounds.minX) / tilesPerSide;
  const stepZ = (bounds.maxZ - bounds.minZ) / tilesPerSide;
  const tiles = [];
  for (let tx = 0; tx < tilesPerSide; tx += 1) {
    for (let tz = 0; tz < tilesPerSide; tz += 1) {
      tiles.push(buildPlanetPatchMesh(surface, {
        minX: bounds.minX + tx * stepX,
        maxX: bounds.minX + (tx + 1) * stepX,
        minZ: bounds.minZ + tz * stepZ,
        maxZ: bounds.minZ + (tz + 1) * stepZ,
        segments,
        lod
      }));
    }
  }
  return tiles;
}

/** Smooth UV sphere for planets and moons. */
export function buildOrbitalSphereMesh(options = {}) {
  const radius = Math.max(0.01, numberOr(options.radius, 10));
  const segments = clamp(Math.floor(numberOr(options.segments, 24)), 3, 96);
  const rings = clamp(Math.floor(numberOr(options.rings, 12)), 2, 48);
  const profile = [];
  for (let ring = 0; ring <= rings; ring += 1) {
    const angle = -Math.PI / 2 + (ring / rings) * Math.PI;
    profile.push([Math.max(0, radius * Math.cos(angle)), radius * Math.sin(angle)]);
  }
  return createLatheMesh({
    name: options.name ?? "orbital-sphere",
    profile,
    radialSegments: segments,
    color: options.color ?? [0.6, 0.66, 0.74]
  });
}

function defaultRingBands() {
  return [
    { start: 0, end: 0.18, color: [0.62, 0.55, 0.44], alpha: 0.15 },
    { start: 0.18, end: 0.34, color: [0.85, 0.76, 0.6], alpha: 0.55 },
    { start: 0.34, end: 0.52, color: [0.9, 0.85, 0.72], alpha: 0.8 },
    { start: 0.52, end: 0.7, color: [0.55, 0.58, 0.66], alpha: 0.35 },
    { start: 0.7, end: 0.86, color: [0.8, 0.78, 0.7], alpha: 0.62 },
    { start: 0.86, end: 1, color: [0.6, 0.66, 0.74], alpha: 0.2 }
  ];
}

function normalizeBands(bands) {
  if (!Array.isArray(bands) || bands.length === 0) return defaultRingBands();
  return bands
    .filter(entry => entry && Number.isFinite(entry.start) && Number.isFinite(entry.end))
    .map(entry => ({
      start: clamp(entry.start, 0, 1),
      end: clamp(entry.end, 0, 1),
      color: Array.isArray(entry.color) ? entry.color.slice(0, 3).map(channel => clamp(numberOr(channel, 1), 0, 1)) : [0.8, 0.8, 0.8],
      alpha: clamp(numberOr(entry.alpha, 0.5), 0, 1)
    }))
    .sort((a, b) => a.start - b.start);
}

function bandAt(bands, radial) {
  const u = clamp(radial, 0, 1);
  return bands.find(band => u >= band.start && u <= band.end) ?? bands[bands.length - 1];
}

/** Flat planetary ring with radial UVs and per-vertex alpha band data. */
export function buildPlanetaryRingMesh(options = {}) {
  const inner = Math.max(0.1, numberOr(options.innerRadius, 1.4));
  const outer = Math.max(inner + 0.1, numberOr(options.outerRadius, 2.6));
  const segments = clamp(Math.floor(numberOr(options.segments, 48)), 8, 128);
  const bands = normalizeBands(options.bands);
  const builder = createMeshBuilder("planetary-ring");
  for (let segment = 0; segment < segments; segment += 1) {
    const a0 = (segment / segments) * Math.PI * 2;
    const a1 = ((segment + 1) / segments) * Math.PI * 2;
    const v0 = segment / segments;
    const v1 = (segment + 1) / segments;
    const vertex = (radius, angle, u, v) => ({
      position: [Math.cos(angle) * radius, 0, Math.sin(angle) * radius],
      normal: [0, 1, 0],
      uv: [u, v],
      color: bandAt(bands, u).color
    });
    appendOrientedQuad(builder, [
      vertex(inner, a0, 0, v0),
      vertex(outer, a0, 1, v0),
      vertex(outer, a1, 1, v1),
      vertex(inner, a1, 0, v1)
    ], [0, 1, 0]);
  }
  const mesh = builder.build();
  const alphas = new Float32Array(mesh.vertexCount);
  for (let index = 0; index < mesh.vertexCount; index += 1) {
    alphas[index] = bandAt(bands, mesh.uvs[index * 2]).alpha;
  }
  return { ...mesh, bands, alphas };
}

/** Modular orbital station: hub, ring, solar panels, mast, and dish. */
export function buildOrbitalStationMesh(options = {}) {
  const rng = createRng(numberOr(options.seed, 1));
  const hull = colorFromBytes([196, 202, 210]);
  const solar = colorFromBytes([38, 66, 128]);
  const trim = colorFromBytes([224, 228, 232]);
  const parts = [
    createCylinderMesh({ radius: 0.5, height: 2.2, radialSegments: 12, color: hull }),
    transformMesh(createRingMesh({ innerRadius: 2.2, outerRadius: 2.9, thickness: 0.18, radialSegments: 28, color: hull }), { translate: [0, 0.2, 0] }),
    transformMesh(createBoxMesh({ width: 3.4, height: 0.08, depth: 1.1, color: solar }), { translate: [-2.4, 0, 0.4], rotation: [0, 0, 0.12] }),
    transformMesh(createBoxMesh({ width: 3.4, height: 0.08, depth: 1.1, color: solar }), { translate: [2.4, 0, 0.4], rotation: [0, 0, -0.12] }),
    transformMesh(createCylinderMesh({ radius: 0.06, height: 2.8, radialSegments: 8, color: trim }), { translate: [0, 1.6, 0] }),
    transformMesh(createConeMesh({ radius: 0.55, height: 0.4, radialSegments: 16, color: trim }), { translate: [0, 3.1, 0], rotation: [Math.PI, 0, 0] }),
    transformMesh(createBoxMesh({ width: 0.3, height: 0.3, depth: 0.3, color: trim }), { translate: [0, -1.3, 0] })
  ];
  const merged = mergeMeshes(parts, { name: "orbital-station" });
  return { ...merged, id: "orbital-station", seed: rng.seed, moduleCount: parts.length };
}

/** Grounded beacon tower (base sits exactly on y=0). */
export function buildBeaconTowerMesh(options = {}) {
  const height = clamp(numberOr(options.height, 4), 1, 30);
  const color = options.color ?? colorFromBytes([226, 230, 234]);
  const light = options.lightColor ?? colorFromBytes([110, 226, 255]);
  const base = transformMesh(createCylinderMesh({ radius: 0.35, height: 0.4, radialSegments: 10, color }), { translate: [0, 0.2, 0] });
  const shaft = transformMesh(createCylinderMesh({ radius: 0.12, height, radialSegments: 8, color }), { translate: [0, 0.4 + height / 2, 0] });
  const lamp = transformMesh(createRingMesh({ innerRadius: 0.16, outerRadius: 0.26, thickness: 0.1, radialSegments: 14, color: light }), { translate: [0, 0.4 + height * 0.7, 0] });
  const antenna = transformMesh(createCylinderMesh({ radius: 0.04, height: 1, radialSegments: 6, color }), { translate: [0, 0.4 + height + 0.5, 0] });
  const merged = mergeMeshes([base, shaft, lamp, antenna], { name: "beacon-tower" });
  return { ...merged, grounded: true, height };
}

/** Grounded lunar outpost: habitat dome, base ring, solar arrays, beacon. */
export function buildLunarOutpostMesh(options = {}) {
  const domeColor = options.domeColor ?? colorFromBytes([206, 210, 216]);
  const trimColor = colorFromBytes([176, 182, 190]);
  const solarColor = colorFromBytes([40, 70, 132]);
  const dome = createLatheMesh({
    name: "outpost-dome",
    profile: [[5, 0], [4.6, 1.2], [3.6, 2.4], [2.2, 3.4], [1, 3.9], [0, 4.05]],
    radialSegments: 20,
    color: domeColor
  });
  const baseRing = transformMesh(createRingMesh({ innerRadius: 4.8, outerRadius: 5.4, thickness: 0.3, radialSegments: 24, color: trimColor }), { translate: [0, 0.15, 0] });
  const solarPostLeft = transformMesh(createBoxMesh({ width: 0.12, height: 1.6, depth: 0.12, color: trimColor }), { translate: [-7, 0.8, 0] });
  const solarPostRight = transformMesh(createBoxMesh({ width: 0.12, height: 1.6, depth: 0.12, color: trimColor }), { translate: [7, 0.8, 0] });
  const solarPanelLeft = transformMesh(createBoxMesh({ width: 2.4, height: 0.08, depth: 1.4, color: solarColor }), { translate: [-7, 1.7, 0], rotation: [0, 0, 0.35] });
  const solarPanelRight = transformMesh(createBoxMesh({ width: 2.4, height: 0.08, depth: 1.4, color: solarColor }), { translate: [7, 1.7, 0], rotation: [0, 0, -0.35] });
  const beacon = transformMesh(buildBeaconTowerMesh({ height: 3 }), { translate: [6, 0, 4] });
  const parts = [
    { id: "dome", mesh: dome },
    { id: "base-ring", mesh: baseRing },
    { id: "solar-post-left", mesh: solarPostLeft },
    { id: "solar-post-right", mesh: solarPostRight },
    { id: "solar-panel-left", mesh: solarPanelLeft },
    { id: "solar-panel-right", mesh: solarPanelRight },
    { id: "beacon", mesh: beacon }
  ];
  const merged = mergeMeshes(parts.map(part => part.mesh), { name: "lunar-outpost" });
  return { ...merged, id: "lunar-outpost", parts, grounded: true };
}

/** Interleaved-by-array starfield attributes for the point-sprite shader. */
export function packStarfieldVertices(starfield) {
  const stars = Array.isArray(starfield?.stars) ? starfield.stars : [];
  const radius = Math.max(1, numberOr(starfield?.radius, 2000));
  const positions = new Float32Array(stars.length * 3);
  const colors = new Float32Array(stars.length * 3);
  const sizes = new Float32Array(stars.length);
  const brightnesses = new Float32Array(stars.length);
  const phases = new Float32Array(stars.length);
  stars.forEach((star, index) => {
    const direction = Array.isArray(star.direction) ? star.direction : [0, 1, 0];
    positions[index * 3] = numberOr(direction[0], 0) * radius;
    positions[index * 3 + 1] = numberOr(direction[1], 0) * radius;
    positions[index * 3 + 2] = numberOr(direction[2], 0) * radius;
    for (let channel = 0; channel < 3; channel += 1) {
      colors[index * 3 + channel] = clamp(numberOr(star.color?.[channel], 255) / 255, 0, 1);
    }
    sizes[index] = Math.max(0.1, numberOr(star.size, 1));
    brightnesses[index] = clamp(numberOr(star.brightness, 0.5), 0, 1);
    phases[index] = (index * 2.399963229728653) % (Math.PI * 2);
  });
  return { count: stars.length, radius, positions, colors, sizes, brightnesses, phases };
}

/** Ribbon strip through a warp corridor's local segments. */
export function buildWarpTunnelMesh(corridor, options = {}) {
  const segments = Array.isArray(corridor?.segments) ? corridor.segments : [];
  const width = clamp(numberOr(options.width, 1.2), 0.1, 8);
  const builder = createMeshBuilder("warp-tunnel");
  for (let index = 0; index < segments.length - 1; index += 1) {
    const current = segments[index];
    const next = segments[index + 1];
    const colorA = (current.color ?? [180, 220, 255]).map(channel => clamp(channel / 255, 0, 1));
    const colorB = (next.color ?? [180, 220, 255]).map(channel => clamp(channel / 255, 0, 1));
    const offsetA = current.offset ?? [0, 0, -10];
    const offsetB = next.offset ?? [0, 0, -20];
    const aL = { position: [offsetA[0] - width / 2, offsetA[1], offsetA[2]], normal: [0, 0, 1], uv: [0, current.t], color: colorA };
    const aR = { position: [offsetA[0] + width / 2, offsetA[1], offsetA[2]], normal: [0, 0, 1], uv: [1, current.t], color: colorA };
    const bL = { position: [offsetB[0] - width / 2, offsetB[1], offsetB[2]], normal: [0, 0, 1], uv: [0, next.t], color: colorB };
    const bR = { position: [offsetB[0] + width / 2, offsetB[1], offsetB[2]], normal: [0, 0, 1], uv: [1, next.t], color: colorB };
    appendOrientedQuad(builder, [aL, aR, bR, bL], [0, 0, 1]);
  }
  return builder.build();
}

/** Holographic landing ring plus four chevrons lying on the pad plane. */
export function buildLandingPadMarkerMesh(options = {}) {
  const radius = clamp(numberOr(options.radius, 6), 1, 40);
  const segments = clamp(Math.floor(numberOr(options.segments, 32)), 8, 96);
  const color = options.color ?? [0.3, 0.9, 1];
  const entries = [
    { mesh: createRingMesh({ innerRadius: radius * 0.85, outerRadius: radius, thickness: 0.04, radialSegments: segments, color }), transform: { translate: [0, 0.02, 0] } }
  ];
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2;
    entries.push({
      mesh: createPlaneMesh({ width: radius * 0.5, height: radius * 0.12, axis: "y", color }),
      transform: {
        translate: [Math.cos(angle) * radius * 0.6, 0.02, Math.sin(angle) * radius * 0.6],
        rotation: [0, -angle, 0]
      }
    });
  }
  const merged = mergeMeshes(entries, { name: "landing-pad-marker" });
  return { ...merged, radius };
}

export function describeSpaceMeshes(zone) {
  if (!zone) return "No space zone.";
  return `Space meshes for ${zone.id ?? zone.worldId ?? "zone"} · ${zone.starfield?.count ?? 0} stars · ${zone.orbitalBodies?.length ?? 0} bodies.`;
}
