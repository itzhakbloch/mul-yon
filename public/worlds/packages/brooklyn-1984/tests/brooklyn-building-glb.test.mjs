// Corner Pharmacy unified building GLB + Three.js architecture override tests.
// Verifies the single-root hierarchy, bounds, embedded-only textures, clean
// material/alpha flags, budget class, and that only the pharmacy's fragmented
// procedural facade is skipped while every other building stays intact.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import * as THREE from "../../../../vendor/three/build/three.module.js";
import { buildArchitecture, createWindowMaterials } from "../src/scene/brooklyn-architecture.js";
import {
  BROOKLYN_BUILDING_GLB_OVERRIDES,
  resolveBuildingGlbOverride
} from "../src/scene/brooklyn-building-glb.js";
import {
  loadBudgetConfig,
  parseGlbMetrics,
  parseImageDimensions
} from "../../../../../tools/check-asset-budget.mjs";

const ROOT = process.cwd();
const GLB_REL = "worlds/packages/brooklyn-1984/assets/models/corner-pharmacy.glb";
const GLB_PATH = path.join(ROOT, "public", GLB_REL);
const GLB_BYTES = fs.readFileSync(GLB_PATH);
const BUDGET = loadBudgetConfig(path.join(ROOT, "config/asset-budget.json"));

function parseGlb(buf) {
  assert.equal(buf.readUInt32LE(0), 0x46546c67, "GLB magic");
  assert.equal(buf.readUInt32LE(4), 2, "GLB version 2");
  assert.equal(buf.readUInt32LE(8), buf.length, "GLB declared length matches file");
  const jsonLen = buf.readUInt32LE(12);
  assert.equal(buf.readUInt32LE(16), 0x4e4f534a, "first chunk is JSON");
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8").replace(/\0+$/, ""));
  let bin = Buffer.alloc(0);
  const binHeader = 20 + jsonLen;
  if (binHeader + 8 <= buf.length) {
    const binLen = buf.readUInt32LE(binHeader);
    if (buf.readUInt32LE(binHeader + 4) === 0x004e4942) {
      bin = buf.subarray(binHeader + 8, binHeader + 8 + binLen);
    }
  }
  return { json, bin };
}

function findRoots(gltf) {
  const childIds = new Set();
  for (const node of gltf.nodes || []) {
    for (const child of node.children || []) childIds.add(child);
  }
  return (gltf.nodes || []).map((node, index) => ({ node, index })).filter(entry => !childIds.has(entry.index));
}

function collectDescendantNodeIds(gltf, rootIndex) {
  const ids = new Set();
  const stack = [...(gltf.nodes[rootIndex]?.children || [])];
  while (stack.length > 0) {
    const id = stack.pop();
    if (ids.has(id)) continue;
    ids.add(id);
    for (const child of gltf.nodes[id]?.children || []) stack.push(child);
  }
  return ids;
}

function nodeLocalMatrix(node) {
  if (Array.isArray(node.matrix)) return new THREE.Matrix4().fromArray(node.matrix);
  const translation = Array.isArray(node.translation) ? new THREE.Vector3().fromArray(node.translation) : new THREE.Vector3();
  const quaternion = Array.isArray(node.rotation) ? new THREE.Quaternion().fromArray(node.rotation) : new THREE.Quaternion();
  const scale = Array.isArray(node.scale) ? new THREE.Vector3().fromArray(node.scale) : new THREE.Vector3(1, 1, 1);
  return new THREE.Matrix4().compose(translation, quaternion, scale);
}

/** Aggregate mesh POSITION accessor min/max through node world transforms. */
function measureGlbBounds(gltf) {
  const box = new THREE.Box3();
  const corner = new THREE.Vector3();
  const roots = findRoots(gltf);
  const visit = (nodeIndex, parentMatrix) => {
    const node = gltf.nodes[nodeIndex];
    const world = parentMatrix.clone().multiply(nodeLocalMatrix(node));
    if (Number.isInteger(node.mesh)) {
      for (const prim of gltf.meshes[node.mesh].primitives || []) {
        const accessor = gltf.accessors?.[prim.attributes?.POSITION];
        if (!accessor?.min || !accessor?.max) continue;
        for (const x of [accessor.min[0], accessor.max[0]]) {
          for (const y of [accessor.min[1], accessor.max[1]]) {
            for (const z of [accessor.min[2], accessor.max[2]]) {
              corner.set(x, y, z).applyMatrix4(world);
              box.expandByPoint(corner);
            }
          }
        }
      }
    }
    for (const child of node.children || []) visit(child, world);
  };
  for (const { index } of roots) visit(index, new THREE.Matrix4());
  const size = new THREE.Vector3();
  box.getSize(size);
  return { box, size };
}

const GLB = parseGlb(GLB_BYTES);

test("corner-pharmacy GLB has ONE root hierarchy with every mesh under it", () => {
  const roots = findRoots(GLB.json);
  assert.equal(roots.length, 1, "exactly one scene root");
  assert.equal(roots[0].node.name, "corner-pharmacy");
  assert.equal(roots[0].node.mesh, undefined, "root is an Empty, not a mesh");
  assert.equal(GLB.json.scenes?.[0]?.nodes?.length, 1);
  assert.equal(GLB.json.scenes[0].nodes[0], roots[0].index);

  const descendants = collectDescendantNodeIds(GLB.json, roots[0].index);
  const meshNodeIds = (GLB.json.nodes || [])
    .map((node, index) => (Number.isInteger(node.mesh) ? index : -1))
    .filter(index => index >= 0);
  assert.ok(meshNodeIds.length >= 5, "building carries several mesh parts");
  for (const id of meshNodeIds) {
    assert.ok(descendants.has(id), `mesh node ${GLB.json.nodes[id].name} is parented under the root`);
  }
  const childNames = (roots[0].node.children || []).map(id => GLB.json.nodes[id].name);
  for (const part of [
    "pharmacy-shell",
    "pharmacy-stone-trim",
    "pharmacy-storefront-metal",
    "pharmacy-storefront-glass",
    "pharmacy-window-glass",
    "pharmacy-awning",
    "pharmacy-interior"
  ]) {
    assert.ok(childNames.includes(part), `root child ${part} present`);
  }
});

test("corner-pharmacy GLB is grounded at y=0 with the real footprint bounds", () => {
  const { box, size } = measureGlbBounds(GLB.json);
  assert.ok(Math.abs(box.min.y) < 1e-3, `base sits at y=0 (min ${box.min.y})`);
  assert.ok(size.y >= 12 && size.y <= 13, `height ${size.y.toFixed(2)} ~ 12m + cornice`);
  assert.ok(size.x >= 6 && size.x <= 7.2, `width ${size.x.toFixed(2)} ~ 6m + trim`);
  assert.ok(size.z >= 10 && size.z <= 11, `depth ${size.z.toFixed(2)} ~ 10m + cornice`);
});

test("corner-pharmacy GLB embeds every texture and has zero external URIs", () => {
  assert.ok(Array.isArray(GLB.json.images) && GLB.json.images.length >= 4);
  for (const image of GLB.json.images) {
    assert.equal(image.uri, undefined, "no external image URI");
    assert.ok(Number.isInteger(image.bufferView), "image lives in the GLB binary chunk");
  }
  for (const buffer of GLB.json.buffers || []) {
    assert.equal(buffer.uri, undefined, "buffer is the GLB BIN chunk");
  }
  const dims = GLB.json.images.map(image => {
    const view = GLB.json.bufferViews[image.bufferView];
    const start = view.byteOffset || 0;
    const slice = GLB.bin.subarray(start, start + view.byteLength);
    const dim = parseImageDimensions(slice);
    assert.ok(dim, "embedded image header parses");
    return dim;
  });
  assert.ok(Math.max(...dims.flatMap(d => [d.width, d.height])) <= 512, "512px max embedded textures");
});

test("corner-pharmacy GLB materials stay clean: OPAQUE except one BLEND glass, zero transmission", () => {
  const used = GLB.json.extensionsUsed || [];
  const required = GLB.json.extensionsRequired || [];
  for (const ext of [...used, ...required]) {
    assert.ok(!/transmission|basisu|webp|draco|meshopt/i.test(ext), `forbidden extension ${ext}`);
  }
  const materials = GLB.json.materials || [];
  assert.ok(materials.length >= 6 && materials.length <= 8);
  const alphaModes = materials.map(m => m.alphaMode || "OPAQUE");
  const blend = materials.filter(m => (m.alphaMode || "OPAQUE") === "BLEND");
  assert.equal(blend.length, 1, "only the storefront glass is BLEND");
  assert.equal(blend[0].name, "pharmacy-storefront-glass");
  assert.ok((blend[0].pbrMetallicRoughness?.baseColorFactor?.[3] ?? 1) < 1, "glass has alpha < 1");
  for (const material of materials) {
    const mode = material.alphaMode || "OPAQUE";
    assert.ok(["OPAQUE", "MASK", "BLEND"].includes(mode), `valid alphaMode ${mode}`);
    const ext = material.extensions || {};
    assert.equal(ext.KHR_materials_transmission, undefined, "no transmission");
  }
  const brick = materials.find(m => m.name === "pharmacy-brick");
  assert.ok(brick?.pbrMetallicRoughness?.baseColorTexture, "brick material uses an embedded texture");
  assert.ok(brick?.normalTexture, "brick material keeps a moderate normal map");
});

test("corner-pharmacy GLB fits its declared building budget class", () => {
  assert.equal(BUDGET.assetClasses[GLB_REL], "building");
  const targets = BUDGET.classes.building;
  const metrics = parseGlbMetrics(GLB_BYTES);
  assert.equal(metrics.ok, true);
  assert.ok(metrics.fileBytes <= targets.maxFileBytes, `${metrics.fileBytes} <= ${targets.maxFileBytes}`);
  assert.ok(metrics.triangles <= targets.maxTriangles, `${metrics.triangles} tris`);
  assert.ok(metrics.primitives <= targets.maxPrimitives);
  assert.ok(metrics.materials <= targets.maxMaterials);
  assert.ok(metrics.maxTextureDim <= targets.maxTextureDim);
  assert.equal(BUDGET.assetResidency[GLB_REL], "shared-persistent");
});

test("building GLB override map lists only real, local, provenance-registered assets", () => {
  const entry = resolveBuildingGlbOverride("corner-pharmacy");
  assert.deepEqual(entry, BROOKLYN_BUILDING_GLB_OVERRIDES["corner-pharmacy"]);
  assert.equal(entry.assetId, "brooklyn-corner-pharmacy-building");
  assert.equal(resolveBuildingGlbOverride("rosa-grocer"), null);
  assert.equal(resolveBuildingGlbOverride(""), null);
  assert.equal(resolveBuildingGlbOverride(null), null);

  const provenance = JSON.parse(fs.readFileSync(path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/PROVENANCE.json"), "utf8"));
  for (const spec of Object.values(BROOKLYN_BUILDING_GLB_OVERRIDES)) {
    assert.ok(fs.existsSync(path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets", spec.path)), `${spec.path} exists`);
    assert.ok(provenance.assets.some(asset => asset.id === spec.assetId), `${spec.assetId} is registered`);
    assert.ok(!/^[a-z]+:/i.test(spec.path) && !spec.path.startsWith("/"), "relative subpath-safe asset path");
  }
});

function makeArchitectureArgs(parent, buildingData, extra = {}) {
  const emptyTriplet = { map: null, bumpMap: null, roughnessMap: null };
  const windowMaterials = createWindowMaterials(THREE, [
    { map: null, emissiveMap: null, roughnessMap: null },
    { map: null, emissiveMap: null, roughnessMap: null },
    { map: null, emissiveMap: null, roughnessMap: null }
  ]);
  return {
    THREE,
    parent,
    disposables: [],
    data: buildingData,
    homes: buildingData.homes || [],
    streetIdentity: { awningAccent: [151, 59, 43] },
    brickTex: emptyTriplet,
    sidewalkTex: emptyTriplet,
    stoneTex: emptyTriplet,
    edgeShadowTex: null,
    windowMaterials,
    unitBoxGeo: new THREE.BoxGeometry(1, 1, 1),
    unitPlaneGeo: new THREE.PlaneGeometry(1, 1),
    materialCache: new Map(),
    ...extra
  };
}

const PHARMACY_BUILDING = {
  id: "corner-pharmacy",
  name: "Corner Pharmacy",
  type: "store",
  side: "right",
  position: [9.5, -19],
  size: [6, 12, 10],
  brick: [116, 72, 59],
  trim: [194, 169, 130],
  window: [235, 190, 117],
  signColor: [72, 94, 72],
  floors: 3
};

const PHARMACY_HOME = {
  id: "corner-pharmacy-interior",
  name: "Corner Pharmacy",
  buildingId: "corner-pharmacy",
  entryPlaneX: 6.5,
  entryDirection: 1,
  doorCenterZ: -19,
  doorwayWidth: 1.6,
  interior: { size: [8, 3.2, 11] }
};

const ROSA_BUILDING = {
  id: "rosa-grocer",
  name: "Rosa's Grocer",
  type: "store",
  side: "left",
  position: [-9.5, 5],
  size: [6, 12, 10],
  brick: [130, 72, 58],
  trim: [200, 170, 130],
  floors: 3
};

test("Three.js skips the pharmacy's fragmented procedural facade but keeps other buildings intact", async () => {
  const data = {
    buildings: [PHARMACY_BUILDING, ROSA_BUILDING],
    homes: [PHARMACY_HOME],
    storefrontHours: { storefronts: [{ storefrontId: "corner-pharmacy", hours: [[8, 20]] }] }
  };
  const parent = new THREE.Group();
  const gltfRoot = new THREE.Group();
  gltfRoot.name = "corner-pharmacy-glb-source";
  const arch = buildArchitecture(makeArchitectureArgs(parent, data, {
    assetLoader: { loadOptionalGltf: async () => gltfRoot },
    buildingGlbOverrides: BROOKLYN_BUILDING_GLB_OVERRIDES
  }));

  assert.deepEqual(arch.buildingGlbIds, ["corner-pharmacy"]);
  const root = arch.buildingMasses.get("corner-pharmacy");
  assert.ok(root?.isGroup, "pharmacy mass slot is the single GLB root group");
  assert.equal(root.name, "building-glb-corner-pharmacy");
  assert.equal(parent.getObjectByName("building-mass-corner-pharmacy"), undefined, "no fragmented pharmacy mass");
  assert.ok(arch.buildingMasses.has("rosa-grocer"), "the other building keeps its procedural facade slot");
  assert.equal(arch.buildingMasses.get("rosa-grocer").userData.glbAssetId, undefined);
  assert.ok(!arch.buildingGlbIds.includes("rosa-grocer"));

  // Every pharmacy visual hangs off the same root: sign now, GLB after load.
  const sign = root.getObjectByName("storefront-sign-corner-pharmacy");
  assert.ok(sign, "legible sign overlay exists");
  assert.equal(sign.parent, root);
  assert.ok(arch.storefrontSigns.some(entry => entry.storefrontId === "corner-pharmacy"), "interaction prompt data preserved");

  await new Promise(resolve => setTimeout(resolve, 0));
  const mounted = root.getObjectByName("corner-pharmacy-glb");
  assert.ok(mounted, "unified GLB mounted");
  assert.equal(mounted.parent, root);
  assert.equal(root.getObjectByName("building-mass-corner-pharmacy-glb-fallback"), undefined, "fallback mass removed after load");
});

test("without an override the pharmacy keeps its procedural facade (legacy + ?renderer=procedural path)", () => {
  const data = { buildings: [PHARMACY_BUILDING], homes: [PHARMACY_HOME] };
  const parent = new THREE.Group();
  const arch = buildArchitecture(makeArchitectureArgs(parent, data));
  assert.equal(arch.buildingGlbIds.length, 0);
  assert.ok(parent.getObjectByName("building-mass-corner-pharmacy"), "procedural mass untouched");
  assert.ok(parent.children.some(child => child.isInstancedMesh), "procedural window/trim instances still built");
});

test("one-building override leaves zero separately floating facade instances", () => {
  const data = { buildings: [PHARMACY_BUILDING], homes: [PHARMACY_HOME] };
  const parent = new THREE.Group();
  buildArchitecture(makeArchitectureArgs(parent, data, {
    buildingGlbOverrides: BROOKLYN_BUILDING_GLB_OVERRIDES
  }));
  const instanced = parent.children.filter(child => child.isInstancedMesh);
  assert.equal(instanced.length, 0, "no avenue-wide window/trim/awning instances for an all-override block");
  const root = parent.getObjectByName("building-glb-corner-pharmacy");
  assert.ok(root);
  // Hiding the root (what the interior runtime does via buildingMasses) hides
  // the sign and every future GLB child with it.
  root.visible = false;
  assert.equal(root.visible, false);
  assert.equal(root.getObjectByName("storefront-sign-corner-pharmacy").parent, root);
});

const PLAYER_RADIUS = 0.34;
const VALID_COLLIDER_TAGS = new Set(["wall", "counter", "shelf", "ceiling"]);
const REQUIRED_ANCHORS = [
  "anchor_door_entry",
  "anchor_counter_browse",
  "anchor_counter_clerk",
  "anchor_shelf_01",
  "anchor_light_ceiling_01"
];

function isIdentityRotation(rot) {
  if (rot === undefined) return true;
  return Array.isArray(rot) && rot.length === 4 &&
    Math.abs(rot[0]) < 1e-5 && Math.abs(rot[1]) < 1e-5 &&
    Math.abs(rot[2]) < 1e-5 && Math.abs(rot[3] - 1) < 1e-5;
}

function isUnitScale(scale) {
  if (scale === undefined) return true;
  return Array.isArray(scale) && scale.length === 3 &&
    Math.abs(scale[0] - 1) < 1e-5 && Math.abs(scale[1] - 1) < 1e-5 &&
    Math.abs(scale[2] - 1) < 1e-5;
}

test("corner-pharmacy GLB exports valid Smart Object schema v1 Empty nodes", () => {
  const roots = findRoots(GLB.json);
  const root = roots[0];
  assert.equal(root.node.extras?.smartSchema, 1, "root declares smartSchema: 1");
  assert.equal(root.node.extras?.seamlessWalkIn, true, "root declares seamlessWalkIn: true");
  assert.equal(root.node.extras?.buildingId, "corner-pharmacy");

  const descendants = collectDescendantNodeIds(GLB.json, root.index);
  const colliders = [];
  const anchors = [];

  for (let i = 0; i < (GLB.json.nodes || []).length; i += 1) {
    const node = GLB.json.nodes[i];
    const isCol = typeof node.name === "string" && node.name.startsWith("col_");
    const isAnchor = typeof node.name === "string" && node.name.startsWith("anchor_");
    if (!isCol && !isAnchor) continue;

    assert.ok(descendants.has(i), `${node.name} is a descendant of the root`);
    assert.equal(node.mesh, undefined, `${node.name} is an Empty (no mesh)`);
    assert.ok(isIdentityRotation(node.rotation), `${node.name} has identity rotation`);
    assert.ok(isUnitScale(node.scale), `${node.name} has unit scale`);
    assert.ok(
      Array.isArray(node.translation) && node.translation.length === 3 && node.translation.every(Number.isFinite),
      `${node.name} has finite translation`
    );
    const extras = node.extras || {};
    assert.equal(extras.smartSchema, 1, `${node.name} smartSchema === 1`);

    if (isCol) {
      assert.equal(extras.role, "collider", `${node.name} role === collider`);
      assert.equal(extras.shape, "box", `${node.name} shape === box`);
      assert.ok(
        Array.isArray(extras.size) && extras.size.length === 3 && extras.size.every(v => Number.isFinite(v) && v > 0),
        `${node.name} size has 3 finite positive numbers`
      );
      assert.ok(VALID_COLLIDER_TAGS.has(extras.tag), `${node.name} valid tag ${extras.tag}`);
      assert.equal(typeof extras.blocksCamera, "boolean", `${node.name} blocksCamera is boolean`);
      assert.equal(typeof extras.blocksPlayer, "boolean", `${node.name} blocksPlayer is boolean`);
      colliders.push(node);
    } else {
      assert.equal(extras.role, "anchor", `${node.name} role === anchor`);
      assert.equal(typeof extras.interactable, "boolean", `${node.name} interactable is boolean`);
      assert.ok(Number.isFinite(extras.radius) && extras.radius > 0, `${node.name} radius is finite positive`);
      if (Array.isArray(extras.facing)) {
        assert.equal(extras.facing.length, 3, `${node.name} facing is 3-tuple`);
        assert.ok(Math.abs(extras.facing[1]) < 1e-5, `${node.name} facing y === 0`);
        const len = Math.hypot(extras.facing[0], extras.facing[2]);
        assert.ok(Math.abs(len - 1) < 1e-3, `${node.name} facing is normalized (got ${len})`);
      }
      anchors.push(node);
    }
  }

  assert.ok(colliders.length >= 10, `expected >= 10 colliders, got ${colliders.length}`);
  const anchorByName = new Map(anchors.map(n => [n.name, n]));
  for (const name of REQUIRED_ANCHORS) {
    assert.ok(anchorByName.has(name), `required anchor ${name} present`);
  }
  assert.equal(anchorByName.get("anchor_counter_browse").extras.interactable, true);
  assert.equal(anchorByName.get("anchor_light_ceiling_01").extras.pooled, true);
  assert.equal(anchorByName.get("anchor_counter_clerk").extras.clipHint, "standing_idle");
});

test("corner-pharmacy doorway corridor is unobstructed and front walls block both sides", () => {
  const nodesByName = new Map((GLB.json.nodes || []).map(n => [n.name, n]));
  const playerBoxes = (GLB.json.nodes || [])
    .filter(n => n.name?.startsWith("col_") && n.extras?.blocksPlayer === true)
    .map(n => {
      const [cx, cy, cz] = n.translation;
      const [sx, sy, sz] = n.extras.size;
      return {
        name: n.name,
        tag: n.extras.tag,
        minX: cx - sx * 0.5,
        maxX: cx + sx * 0.5,
        minY: cy - sy * 0.5,
        maxY: cy + sy * 0.5,
        minZ: cz - sz * 0.5,
        maxZ: cz + sz * 0.5
      };
    });

  // Sample z = 0 from sidewalk (-4.0) through doorway (-3.0..-2.75) to interior center (0.0).
  for (let x = -4.0; x <= 0.0 + 1e-6; x += 0.02) {
    for (const box of playerBoxes) {
      const hit = x > box.minX - PLAYER_RADIUS && x < box.maxX + PLAYER_RADIUS &&
        0 > box.minZ - PLAYER_RADIUS && 0 < box.maxZ + PLAYER_RADIUS;
      assert.ok(!hit, `corridor point (${x.toFixed(2)}, 0) collides with ${box.name}`);
    }
  }

  const frontWalls = playerBoxes.filter(b => b.name === "col_wall_front_a" || b.name === "col_wall_front_b");
  assert.equal(frontWalls.length, 2, "both front wall colliders present");
  for (const [px, pz] of [[-2.9, 1.3], [-2.9, -1.3]]) {
    const inside = frontWalls.some(b => px > b.minX && px < b.maxX && pz > b.minZ && pz < b.maxZ);
    assert.ok(inside, `front wall blocks (${px}, ${pz})`);
  }

  const wallA = nodesByName.get("col_wall_front_a");
  const wallB = nodesByName.get("col_wall_front_b");
  const minZA = wallA.translation[2] - wallA.extras.size[2] * 0.5;
  const maxZB = wallB.translation[2] + wallB.extras.size[2] * 0.5;
  const clearWidth = minZA - maxZB;
  assert.ok(clearWidth >= 1.6 - 1e-3, `doorway clear width ${clearWidth.toFixed(3)} >= 1.6`);
});

test("corner-pharmacy interior floor threshold is flush with the 0.18 sidewalk", () => {
  const entry = (GLB.json.nodes || []).find(n => n.name === "anchor_door_entry");
  assert.ok(entry, "anchor_door_entry present");
  const y = entry.translation[1];
  assert.ok(y >= 0.18 && y <= 0.2, `anchor_door_entry y=${y} lies in [0.18, 0.2]`);
});
