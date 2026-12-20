// Underwater mesh builders: terrain heightfield, shipwrecks, flora, vents,
// fish bodies, and instanced attribute packers. Pure TypedArray output.

import { getDepthLighting } from "../biomes/underwater-scene.js";
import { getSpeciesPalette } from "../biomes/fish-schooling.js";
import { createRng } from "../biomes/rng.js";
import {
  appendOrientedQuad,
  colorFromBytes,
  createBoxMesh,
  createCylinderMesh,
  createIcosphereMesh,
  createMeshBuilder,
  createPlaneMesh,
  createTubeMesh,
  createTransform,
  mergeMeshes,
  transformMesh
} from "./mesh-core.js";

export const UNDERWATER_MESH_VERSION = 1;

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

/**
 * Seafloor heightfield mesh with an edge skirt, depth-tinted colors,
 * sand-to-rock slope shading, and a caustic-ready UV channel.
 */
export function buildTerrainMesh(heightfield, options = {}) {
  const params = heightfield?.params ?? {};
  const width = Math.max(2, numberOr(params.width, numberOr(options.width, 200)));
  const depth = Math.max(2, numberOr(params.depth, numberOr(options.depth, 200)));
  const segments = clamp(Math.floor(numberOr(options.segments, params.resolution ?? 32)), 2, 128);
  const skirtDepth = clamp(numberOr(options.skirtDepth, 8), 0, 100);
  const sample = typeof heightfield?.heightAt === "function" ? heightfield.heightAt : () => -30;
  const epsilon = Math.max(0.1, Math.min(width, depth) / segments / 2);
  const builder = createMeshBuilder("underwater-terrain");
  const sand = [0.82, 0.74, 0.55];
  const rock = [0.4, 0.38, 0.36];

  const vertexAt = (x, z, u, v) => {
    const y = sample(x, z);
    const hL = sample(x - epsilon, z);
    const hR = sample(x + epsilon, z);
    const hB = sample(x, z - epsilon);
    const hF = sample(x, z + epsilon);
    const normal = normalize3([-(hR - hL) / (2 * epsilon), 1, -(hF - hB) / (2 * epsilon)]);
    const slope = 1 - normal[1];
    const water = getDepthLighting(Math.max(0, -y)).waterColor.map(channel => channel / 255);
    const base = lerpColor(sand, rock, clamp(slope / 0.6, 0, 1));
    const color = lerpColor(base, water, clamp(-y / 70, 0, 0.6));
    return { position: [x, y, z], normal, uv: [u, v], color };
  };

  const grid = [];
  for (let ix = 0; ix <= segments; ix += 1) {
    const row = [];
    const x = -width / 2 + (ix / segments) * width;
    for (let iz = 0; iz <= segments; iz += 1) {
      const z = -depth / 2 + (iz / segments) * depth;
      row.push(vertexAt(x, z, ix / segments, iz / segments));
    }
    grid.push(row);
  }
  for (let ix = 0; ix < segments; ix += 1) {
    for (let iz = 0; iz < segments; iz += 1) {
      appendOrientedQuad(builder, [grid[ix][iz], grid[ix + 1][iz], grid[ix + 1][iz + 1], grid[ix][iz + 1]], [0, 1, 0]);
    }
  }

  const skirtColor = [0.05, 0.09, 0.13];
  const addSkirt = (edge, outward) => {
    for (let index = 0; index < edge.length - 1; index += 1) {
      const a = edge[index];
      const b = edge[index + 1];
      const topA = { position: [...a.position], normal: outward, uv: [...a.uv], color: skirtColor };
      const topB = { position: [...b.position], normal: outward, uv: [...b.uv], color: skirtColor };
      const bottomA = { position: [a.position[0], a.position[1] - skirtDepth, a.position[2]], normal: outward, uv: [...a.uv], color: skirtColor };
      const bottomB = { position: [b.position[0], b.position[1] - skirtDepth, b.position[2]], normal: outward, uv: [...b.uv], color: skirtColor };
      appendOrientedQuad(builder, [topA, topB, bottomB, bottomA], outward);
    }
  };
  if (skirtDepth > 0) {
    addSkirt(grid.map(row => row[segments]), [0, 0, 1]);
    addSkirt(grid.map(row => row[0]), [0, 0, -1]);
    addSkirt(grid[segments], [1, 0, 0]);
    addSkirt(grid[0], [-1, 0, 0]);
  }
  const mesh = builder.build();
  return { ...mesh, segments, cellSize: [width / segments, depth / segments], skirtDepth };
}

/** Wreck hull/rib/mast/crate mesh built from Phase 1 wreck descriptors. */
export function buildShipwreckMesh(wreck, options = {}) {
  const palette = wreck?.palette ?? { hull: [92, 66, 44], trim: [142, 112, 74], deck: [124, 96, 62], accent: [76, 104, 88] };
  const hull = colorFromBytes(palette.hull);
  const trim = colorFromBytes(palette.trim);
  const deck = colorFromBytes(palette.deck);
  const accent = colorFromBytes(palette.accent);
  const entries = [];
  const add = (mesh, translate, rotation = [0, 0, 0]) => entries.push({ mesh, transform: { translate, rotation } });

  for (const part of wreck?.parts ?? []) {
    const position = Array.isArray(part.position) ? part.position : [0, 0, 0];
    const size = Array.isArray(part.size) ? part.size : [0.2, 0.2, 0.2];
    const [x, y, z] = [numberOr(position[0], 0), numberOr(position[1], 0), numberOr(position[2], 0)];
    const [w, h, d] = [Math.max(0.05, numberOr(size[0], 0.2)), Math.max(0.05, numberOr(size[1], 0.2)), Math.max(0.05, numberOr(size[2], 0.2))];
    const rotationY = numberOr(part.rotationY, 0);
    if (part.kind === "mast") {
      add(createCylinderMesh({ radius: Math.max(0.05, w / 2), height: h, radialSegments: 8, color: trim }), [x, y + h / 2, z], [0, rotationY, 0]);
    } else if (part.kind === "funnel") {
      add(createCylinderMesh({ radiusTop: w * 0.34, radiusBottom: w / 2, height: h, radialSegments: 10, color: accent }), [x, y + h / 2, z], [0, rotationY, 0]);
    } else if (part.kind === "cargo-crate") {
      add(createBoxMesh({ width: w, height: h, depth: d, color: deck }), [x, y + h / 2, z], [0, rotationY, 0]);
    } else if (part.kind === "wheelhouse") {
      add(createBoxMesh({ width: w, height: h * 0.78, depth: d, color: hull }), [x, y + (h * 0.78) / 2, z], [0, rotationY, 0]);
      add(createBoxMesh({ width: w * 0.9, height: h * 0.22, depth: d * 0.9, color: trim }), [x, y + h * 0.89, z], [0, rotationY, 0]);
    } else {
      add(createBoxMesh({ width: w, height: h, depth: d, color: part.kind === "rib" ? trim : hull }), [x, y + h / 2, z], [0, rotationY, 0]);
    }
  }
  const merged = mergeMeshes(entries, { name: `shipwreck-${wreck?.id ?? "unknown"}` });
  return { ...merged, style: wreck?.style ?? "wooden-hull", sourceId: wreck?.id ?? null, options: { ...options } };
}

/** Kelp blade mesh with a per-vertex sway weight (0 at root, 1 at tip). */
export function buildKelpFrondMesh(options = {}) {
  const rows = clamp(Math.floor(numberOr(options.segments, 7)), 3, 16);
  const height = Math.max(0.2, numberOr(options.height, 1));
  const color = options.color ?? colorFromBytes([46, 96, 58]);
  const points = [];
  for (let row = 0; row <= rows; row += 1) {
    const t = row / rows;
    points.push([Math.sin(t * 2.4) * 0.12, t * height, Math.cos(t * 2.1) * 0.06]);
  }
  const tube = createTubeMesh({ points, radius: Math.max(0.03, numberOr(options.width, 0.18) / 2), radialSegments: 5, color });
  const grounded = transformMesh(tube, { translate: [0, -tube.bounds.min[1], 0] });
  const maxY = Math.max(1e-6, grounded.bounds.max[1]);
  const swayWeights = new Float32Array(grounded.vertexCount);
  for (let index = 0; index < grounded.vertexCount; index += 1) {
    swayWeights[index] = Math.pow(clamp(grounded.positions[index * 3 + 1] / maxY, 0, 1), 1.4);
  }
  return { ...grounded, name: "kelp-frond", swayWeights };
}

/** Branching coral (fan) or domed coral (brain), grounded at y=0. */
export function buildCoralClusterMesh(options = {}) {
  const seed = numberOr(options.seed, 1);
  const kind = options.kind === "coral-brain" ? "coral-brain" : "coral-fan";
  const color = options.color ?? colorFromBytes(kind === "coral-fan" ? [214, 92, 110] : [226, 150, 74]);
  const rng = createRng(seed);
  if (kind === "coral-brain") {
    const dome = transformMesh(createIcosphereMesh({ radius: 0.7, subdivisions: 2, color }), {
      scale: [1, 0.65, 1],
      rotation: [0, rng.range(0, Math.PI * 2), 0]
    });
    const grounded = transformMesh(dome, { translate: [0, -dome.bounds.min[1], 0] });
    return { ...grounded, name: "coral-brain" };
  }
  const branches = [];
  for (let branch = 0; branch < 5; branch += 1) {
    const branchHeight = rng.range(0.6, 1.4);
    const lean = rng.range(-0.5, 0.5);
    const twist = rng.range(-0.3, 0.3);
    branches.push(createTubeMesh({
      points: [[0, 0, 0], [lean * 0.3, branchHeight * 0.5, twist * 0.3], [lean, branchHeight, twist]],
      radius: rng.range(0.05, 0.1),
      radialSegments: 5,
      color
    }));
  }
  const merged = mergeMeshes(branches, { name: "coral-fan" });
  return transformMesh(merged, { translate: [0, -merged.bounds.min[1], 0] });
}

/** Stacked hydrothermal vent chimney, grounded at y=0. */
export function buildVentChimneyMesh(options = {}) {
  const rng = createRng(numberOr(options.seed, 1));
  const color = options.color ?? colorFromBytes([66, 58, 54]);
  const entries = [];
  let y = 0;
  for (let layer = 0; layer < 4; layer += 1) {
    const height = rng.range(0.6, 1.1);
    const radius = Math.max(0.12, 0.36 - layer * 0.06);
    entries.push({
      mesh: createCylinderMesh({ radiusTop: radius * 0.85, radiusBottom: radius, height, radialSegments: 8, color }),
      transform: { translate: [rng.range(-0.08, 0.08), y + height / 2, rng.range(-0.08, 0.08)] }
    });
    y += height;
  }
  return mergeMeshes(entries, { name: "vent-chimney" });
}

/** Low-poly fish body with a tail-wag bone weight attribute. */
export function buildFishBodyMesh(speciesId) {
  const palette = getSpeciesPalette(speciesId);
  const bodyColor = colorFromBytes(palette.bodyColor);
  const accent = colorFromBytes(palette.accentColor);
  const body = transformMesh(createIcosphereMesh({ radius: 1, subdivisions: 1, color: bodyColor }), { scale: [0.16, 0.2, 0.42] });
  const tail = transformMesh(createPlaneMesh({ width: 0.28, height: 0.22, axis: "z", color: accent }), { translate: [0, 0, 0.46] });
  const dorsal = transformMesh(createPlaneMesh({ width: 0.06, height: 0.16, axis: "z", color: accent }), { translate: [0, 0.2, -0.04] });
  const merged = mergeMeshes([body, tail, dorsal], { name: `fish-${palette.id}` });
  const boneWeights = new Float32Array(merged.vertexCount);
  for (let index = 0; index < merged.vertexCount; index += 1) {
    boneWeights[index] = clamp((merged.positions[index * 3 + 2] + 0.25) / 0.7, 0, 1);
  }
  return { ...merged, species: palette.id, palette, boneWeights, boneCount: 2 };
}

/** Column-major 4x4 matrices, 16 floats per instance. */
export function packInstanceMatrices(instances = []) {
  const list = Array.isArray(instances) ? instances : [];
  const matrices = new Float32Array(list.length * 16);
  list.forEach((instance, index) => {
    const rotation = Array.isArray(instance?.rotation) ? instance.rotation : [0, numberOr(instance?.rotationY, 0), 0];
    matrices.set(createTransform({
      translate: instance?.position,
      rotation,
      scale: instance?.scale
    }), index * 16);
  });
  return matrices;
}

/** RGB float colors, 3 floats per instance. */
export function packInstanceColors(colors = []) {
  const list = Array.isArray(colors) ? colors : [];
  const packed = new Float32Array(list.length * 3);
  list.forEach((color, index) => {
    for (let channel = 0; channel < 3; channel += 1) {
      packed[index * 3 + channel] = clamp(numberOr(color?.[channel], 1), 0, 1);
    }
  });
  return packed;
}

/** Kelp/coral instance attributes for the swaying flora shader. */
export function packFloraInstances(floraField) {
  const descriptors = Array.isArray(floraField?.descriptors) ? floraField.descriptors : [];
  return {
    count: descriptors.length,
    matrices: packInstanceMatrices(descriptors.map(item => ({
      position: item.position,
      rotationY: item.swayPhase,
      scale: [item.radius, item.height, item.radius]
    }))),
    colors: packInstanceColors(descriptors.map(item =>
      item.kind === "glow-weed" ? [0.25, 0.9, 0.75] : item.kind.startsWith("coral") ? [0.86, 0.42, 0.45] : [0.2, 0.48, 0.28]
    )),
    phases: new Float32Array(descriptors.map(item => numberOr(item.swayPhase, 0))),
    speeds: new Float32Array(descriptors.map(item => numberOr(item.swayFrequency, 1))),
    amplitudes: new Float32Array(descriptors.map(item => numberOr(item.shader?.amplitude, 0.08))),
    swayWeights: new Float32Array(descriptors.map(item => clamp(numberOr(item.height, 1) / 6, 0.2, 1)))
  };
}

/** Vent chimney instance attributes. */
export function packVentInstances(bubbleField) {
  const plumes = Array.isArray(bubbleField?.plumes) ? bubbleField.plumes : [];
  return {
    count: plumes.length,
    matrices: packInstanceMatrices(plumes.map(plume => ({
      position: plume.position,
      rotationY: 0,
      scale: [plume.spread, plume.riseHeight, plume.spread]
    }))),
    colors: packInstanceColors(plumes.map(() => [0.36, 0.3, 0.28])),
    rates: new Float32Array(plumes.map(plume => numberOr(plume.rate, 1)))
  };
}

/** Multi-species fish instance attributes plus tail-wag phases. */
export function packFishInstances(school) {
  const fish = Array.isArray(school?.fish) ? school.fish : [];
  const palette = school?.palette ?? getSpeciesPalette("reef-silver");
  const matrices = new Float32Array(fish.length * 16);
  const colors = new Float32Array(fish.length * 3);
  const phases = new Float32Array(fish.length);
  const speeds = new Float32Array(fish.length);
  const bodyColor = palette.bodyColor.map(channel => channel / 255);
  fish.forEach((member, index) => {
    const velocity = member.velocity ?? { x: 0, y: 0, z: 0 };
    const heading = Math.atan2(numberOr(velocity.x, 0), -numberOr(velocity.z, 0));
    matrices.set(createTransform({
      translate: member.position,
      rotation: [0, heading, 0],
      scale: palette.size
    }), index * 16);
    colors.set(bodyColor, index * 3);
    phases[index] = ((numberOr(school?.tick, 0) * 0.35 + index * 0.83) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    speeds[index] = Math.hypot(numberOr(velocity.x, 0), numberOr(velocity.y, 0), numberOr(velocity.z, 0));
  });
  return { count: fish.length, species: palette.id, matrices, colors, phases, speeds, boneCount: 2 };
}

export function describeUnderwaterMeshes(zone) {
  if (!zone) return "No underwater zone.";
  return `Underwater meshes for ${zone.id ?? zone.worldId ?? "zone"} · ${zone.wrecks?.length ?? 0} wrecks · ${zone.flora?.count ?? 0} flora.`;
}
