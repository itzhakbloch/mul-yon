import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MESH_CORE_VERSION,
  colorFromBytes,
  computeBoundingSphere,
  computeBounds,
  createBoxMesh,
  createCapsuleMesh,
  createConeMesh,
  createCylinderMesh,
  createIcosphereMesh,
  createLatheMesh,
  createMeshBuilder,
  createPlaneMesh,
  createRingMesh,
  createTransform,
  createTubeMesh,
  getTransformDeterminant,
  mergeMeshes,
  shadeMesh,
  transformMesh,
  validateMeshBuffer
} from "../public/src/expansion-meshes/mesh-core.js";
import {
  AVATAR_PART_IDS,
  VEHICLE_MESH_VERSION,
  buildAvatarMeshes,
  buildSpaceshipMeshes,
  buildSubmarineMeshes
} from "../public/src/expansion-meshes/vehicle-meshes.js";
import { DEFAULT_AVATAR_SPEC } from "../public/src/core/camera/player-avatar-spec.js";

const assertValid = (mesh, label, maxTriangles) => {
  const result = validateMeshBuffer(mesh, maxTriangles ? { maxTriangles } : {});
  assert.equal(result.ok, true, `${label}: ${result.errors.join(", ")}`);
  assert.ok(result.stats.triangleCount > 0);
  return result.stats;
};

const contains = (outer, inner, epsilon = 1e-5) =>
  [0, 1, 2].every(axis => inner.min[axis] >= outer.min[axis] - epsilon && inner.max[axis] <= outer.max[axis] + epsilon);

test("every primitive produces a valid indexed mesh", () => {
  const primitives = {
    box: createBoxMesh({ width: 2, height: 4, depth: 6 }),
    cylinder: createCylinderMesh({ radiusTop: 0.4, radiusBottom: 0.6, height: 1.2, radialSegments: 12 }),
    cone: createConeMesh({ radius: 0.5, height: 1.4, radialSegments: 12 }),
    lathe: createLatheMesh({ profile: [[0, -1], [0.6, -0.4], [0.3, 0.5], [0, 1]], radialSegments: 14 }),
    capsule: createCapsuleMesh({ radius: 0.4, height: 1, radialSegments: 12, capSegments: 4 }),
    tube: createTubeMesh({ points: [[0, 0, 0], [0, 1, 0.4], [0.5, 2, 0.4], [1, 2.5, 0]], radius: 0.08, radialSegments: 8 }),
    ring: createRingMesh({ innerRadius: 0.6, outerRadius: 1, thickness: 0.1, radialSegments: 20 }),
    icosphere: createIcosphereMesh({ radius: 0.8, subdivisions: 2 }),
    plane: createPlaneMesh({ width: 2, height: 1 })
  };
  for (const [name, mesh] of Object.entries(primitives)) {
    const stats = assertValid(mesh, name);
    assert.equal(mesh.version, MESH_CORE_VERSION);
    assert.equal(mesh.indexType, "uint16");
    assert.ok(stats.bounds.size.some(extent => extent > 0));
    assert.ok(mesh.boundingSphere.radius > 0);
  }
  assert.equal(primitives.box.triangleCount, 12);
  assert.equal(primitives.plane.triangleCount, 2);
  assert.ok(primitives.icosphere.triangleCount > 300);
  const zPlane = createPlaneMesh({ width: 1, height: 1, axis: "z" });
  assertValid(zPlane, "z-plane");
  assert.ok(zPlane.bounds.size[2] === 0 && zPlane.bounds.size[0] > 0);
});

test("builder, index width, bounds, and bounding sphere are correct", () => {
  const builder = createMeshBuilder("manual");
  const a = builder.addVertex({ position: [0, 0, 0], normal: [0, 1, 0], uv: [0, 0], color: [1, 0, 0] });
  const b = builder.addVertex({ position: [1, 0, 0], normal: [0, 1, 0], uv: [1, 0], color: [0, 1, 0] });
  const c = builder.addVertex({ position: [0, 0, -1], normal: [0, 1, 0], uv: [0, 1], color: [0, 0, 1] });
  assert.equal(builder.addTriangle(a, b, c), true);
  assert.equal(builder.addTriangle(a, b, 99), false);
  const mesh = builder.build();
  assert.equal(mesh.vertexCount, 3);
  assert.equal(mesh.triangleCount, 1);
  assertValid(mesh, "manual");
  assert.deepEqual(computeBounds(mesh.positions).size, [1, 0, 1]);
  assert.ok(Math.abs(computeBoundingSphere(mesh.positions).radius - Math.hypot(0.5, 0, 0.5)) < 1e-6);

  const wide = createMeshBuilder("wide");
  for (let index = 0; index < 65537; index += 1) {
    wide.addVertex({
      position: [Math.cos(index) * 10, Math.sin(index) * 10, index * 0.001],
      normal: [0, 0, 1]
    });
  }
  wide.addTriangle(0, 1, 2);
  const wideMesh = wide.build();
  assert.equal(wideMesh.indexType, "uint32");
  assert.ok(wideMesh.indices instanceof Uint32Array);
  assertValid(wideMesh, "uint32-mesh");
  assert.equal(colorFromBytes([255, 128, 0])[1], 128 / 255);
  assert.deepEqual(colorFromBytes([0, 0, 0], 0.5), [0, 0, 0, 0.5]);
});

test("transform and merge preserve validity, including mirrored transforms", () => {
  const box = createBoxMesh({ width: 2, height: 4, depth: 6 });
  const moved = transformMesh(box, { translate: [10, 2, -3] });
  assertValid(moved, "moved");
  assert.ok(Math.abs(moved.bounds.center[0] - 10) < 1e-6);
  assert.ok(Math.abs(moved.bounds.center[1] - 2) < 1e-6);
  assert.ok(Math.abs(moved.bounds.center[2] + 3) < 1e-6);

  const mirrored = transformMesh(box, { scale: [-1, 1, 1] });
  assert.ok(getTransformDeterminant(createTransform({ scale: [-1, 1, 1] })) < 0);
  assertValid(mirrored, "mirrored");

  const merged = mergeMeshes([
    box,
    { mesh: createCylinderMesh({ radialSegments: 12 }), transform: { translate: [5, 0, 0] } }
  ], { name: "merged" });
  assert.equal(merged.triangleCount, box.triangleCount + createCylinderMesh({ radialSegments: 12 }).triangleCount);
  assertValid(merged, "merged");
  assert.ok(merged.bounds.max[0] > 5);
  assert.equal(mergeMeshes([]).vertexCount, 0);
});

test("vertex shading ramps colors and stays valid", () => {
  const sphere = createIcosphereMesh({ radius: 1, subdivisions: 1 });
  const shaded = shadeMesh(sphere, { mode: "normalY", fromColor: [0.1, 0.2, 0.3], toColor: [0.9, 0.8, 0.7] });
  assertValid(shaded, "shaded");
  for (let index = 0; index < shaded.colors.length; index += 1) {
    assert.ok(shaded.colors[index] >= 0 && shaded.colors[index] <= 1);
  }
  assert.notDeepEqual(shaded.colors, sphere.colors);
  const byHeight = shadeMesh(sphere, { mode: "height" });
  assertValid(byHeight, "height-shaded");
});

test("mesh validator catches malformed geometry", () => {
  const box = createBoxMesh();
  assert.equal(validateMeshBuffer(box).ok, true);
  assert.equal(validateMeshBuffer(null).ok, false);

  const nan = { ...box, positions: new Float32Array(box.positions) };
  nan.positions[0] = NaN;
  assert.equal(validateMeshBuffer(nan).ok, false);

  const badIndex = { ...box, indices: new Uint16Array(box.indices) };
  badIndex.indices[0] = 9999;
  assert.equal(validateMeshBuffer(badIndex).ok, false);

  const badNormal = { ...box, normals: new Float32Array(box.normals) };
  badNormal.normals[0] = 0;
  badNormal.normals[1] = 0;
  badNormal.normals[2] = 0;
  assert.equal(validateMeshBuffer(badNormal).ok, false);

  const flipped = { ...box, indices: new Uint16Array(box.indices) };
  [flipped.indices[1], flipped.indices[2]] = [flipped.indices[2], flipped.indices[1]];
  assert.equal(validateMeshBuffer(flipped).ok, false);

  const wrongType = { ...box, positions: Array.from(box.positions) };
  assert.equal(validateMeshBuffer(wrongType).ok, false);

  const degenerate = createMeshBuilder("degenerate");
  const index = degenerate.addVertex({ position: [0, 0, 0], normal: [0, 1, 0] });
  degenerate.addTriangle(index, index, index);
  assert.equal(validateMeshBuffer(degenerate.build()).ok, false);

  assert.equal(validateMeshBuffer(createIcosphereMesh({ subdivisions: 3 }), { maxTriangles: 10 }).ok, false);
});

test("avatar meshes match the joint spec and keep feet on y=0", () => {
  const avatar = buildAvatarMeshes();
  assert.equal(avatar.version, VEHICLE_MESH_VERSION);
  assert.deepEqual(avatar.parts.map(part => part.id), [...AVATAR_PART_IDS]);
  const jointIds = new Set(DEFAULT_AVATAR_SPEC.joints.map(joint => joint.id));
  for (const part of avatar.parts) {
    assert.ok(jointIds.has(part.jointId), `unknown joint ${part.jointId}`);
    assertValid(part.mesh, `avatar/${part.id}`);
    assert.ok(contains(avatar.bounds, part.mesh.bounds), `${part.id} escapes the avatar bounds`);
  }
  assert.deepEqual(avatar.groundedParts, ["foot-left", "foot-right"]);
  for (const part of avatar.parts.filter(entry => entry.grounded)) {
    assert.ok(Math.abs(part.mesh.bounds.min[1]) < 1e-9, `${part.id} not grounded`);
  }
  assert.ok(Math.abs(avatar.bounds.min[1]) < 1e-9);
  assert.ok(avatar.triangleCount < 3000, `avatar budget ${avatar.triangleCount}`);
  assertValid(avatar.merged, "avatar/merged", 3000);
  assert.deepEqual(buildAvatarMeshes().merged.positions, avatar.merged.positions);
});

test("submarine exterior and cockpit interior are valid and instrumented", () => {
  const submarine = buildSubmarineMeshes();
  assert.equal(submarine.id, "submarine");
  for (const collection of [submarine.exterior, submarine.interior]) {
    for (const part of collection.parts) assertValid(part.mesh, `${collection.id}/${part.id}`);
    assertValid(collection.merged, collection.id);
    assert.ok(collection.triangleCount < 5000);
    for (const part of collection.parts) assert.ok(contains(collection.bounds, part.mesh.bounds), `${part.id} escapes ${collection.id}`);
  }
  assert.ok(submarine.exterior.parts.some(part => part.id === "hull"));
  assert.ok(submarine.exterior.parts.some(part => part.id === "viewport-ring"));
  assert.ok(submarine.exterior.parts.some(part => part.id.startsWith("propeller-blade")));
  const { anchors } = submarine.interior;
  assert.ok(anchors.helm.every(Number.isFinite));
  assert.ok(anchors.pressureDial.every(Number.isFinite));
  assert.deepEqual(anchors.sonarScreen.uvRect, [0, 0, 1, 1]);
  assert.deepEqual(buildSubmarineMeshes().exterior.merged.positions, submarine.exterior.merged.positions);
});

test("spaceship skids are grounded at y=0 and cockpit anchors exist", () => {
  const spaceship = buildSpaceshipMeshes();
  assert.equal(spaceship.id, "spaceship");
  for (const collection of [spaceship.exterior, spaceship.interior]) {
    for (const part of collection.parts) assertValid(part.mesh, `${collection.id}/${part.id}`);
    assertValid(collection.merged, collection.id);
    assert.ok(collection.triangleCount < 5000);
    for (const part of collection.parts) assert.ok(contains(collection.bounds, part.mesh.bounds), `${part.id} escapes ${collection.id}`);
  }
  const skids = spaceship.exterior.parts.filter(part => part.id.startsWith("skid-"));
  assert.equal(skids.length, 3);
  for (const skid of skids) assert.ok(Math.abs(skid.mesh.bounds.min[1]) < 1e-9, `${skid.id} not grounded`);
  assert.ok(Math.abs(spaceship.exterior.bounds.min[1]) < 1e-9);
  assert.ok(spaceship.exterior.parts.some(part => part.id === "canopy"));
  assert.ok(spaceship.exterior.parts.some(part => part.id === "thruster-ring-a"));
  const { anchors } = spaceship.interior;
  assert.deepEqual(anchors.hudPane.size, [0.5, 0.3]);
  assert.ok(anchors.throttleStick.every(Number.isFinite));
  assert.ok(anchors.attitudeIndicator.every(Number.isFinite));
  assert.deepEqual(buildSpaceshipMeshes().exterior.merged.positions, spaceship.exterior.merged.positions);
});
