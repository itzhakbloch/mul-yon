// Pure CPU-side indexed mesh construction for WebGL upload.
// No DOM, WebGL context, storage, or network access. Output is plain
// TypedArray data (positions/normals/uvs/colors + indices) ready for
// gl.bufferData. All geometry is deterministic and validated by
// validateMeshBuffer in tests.

export const MESH_CORE_VERSION = 1;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function numberOr(value, fallback) {
  return isFiniteNumber(value) ? value : fallback;
}

function triple(value, fallback = [0, 0, 0]) {
  if (!Array.isArray(value) || value.length < 3) return [...fallback];
  return [numberOr(value[0], fallback[0]), numberOr(value[1], fallback[1]), numberOr(value[2], fallback[2])];
}

function pair(value, fallback = [0, 0]) {
  if (!Array.isArray(value) || value.length < 2) return [...fallback];
  return [numberOr(value[0], fallback[0]), numberOr(value[1], fallback[1])];
}

export function colorFromBytes(bytes, alpha = null) {
  const source = Array.isArray(bytes) ? bytes : [255, 255, 255];
  const channels = [0, 1, 2].map(index => clamp(numberOr(source[index], 255) / 255, 0, 1));
  return alpha === null ? channels : [...channels, clamp(numberOr(alpha, 1), 0, 1)];
}

function normalize3(v) {
  const magnitude = Math.hypot(v[0], v[1], v[2]);
  return magnitude > 1e-12 ? [v[0] / magnitude, v[1] / magnitude, v[2] / magnitude] : [0, 1, 0];
}

function subtract3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function makeVertex(position, normal, uv, color) {
  return {
    position: triple(position),
    normal: normalize3(triple(normal, [0, 1, 0])),
    uv: pair(uv),
    color: Array.isArray(color) && color.length >= 3
      ? [clamp(numberOr(color[0], 1), 0, 1), clamp(numberOr(color[1], 1), 0, 1), clamp(numberOr(color[2], 1), 0, 1)]
      : [1, 1, 1]
  };
}

export function createMeshBuilder(name = "mesh") {
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  let vertexCount = 0;

  const builder = {
    name: typeof name === "string" && name.length > 0 ? name : "mesh",
    addVertex(vertex = {}) {
      const created = makeVertex(
        vertex.position,
        vertex.normal,
        vertex.uv,
        vertex.color
      );
      positions.push(...created.position);
      normals.push(...created.normal);
      uvs.push(...created.uv);
      colors.push(...created.color);
      vertexCount += 1;
      return vertexCount - 1;
    },
    addTriangle(a, b, c) {
      if (![a, b, c].every(index => Number.isInteger(index) && index >= 0 && index < vertexCount)) return false;
      indices.push(a, b, c);
      return true;
    },
    getVertexCount() {
      return vertexCount;
    },
    getTriangleCount() {
      return indices.length / 3;
    },
    build() {
      return finalizeMesh(builder.name, { positions, normals, uvs, colors, indices });
    }
  };
  return builder;
}

function toTypedPositions(values, stride) {
  const array = new Float32Array(values.length);
  for (let index = 0; index < values.length; index += 1) array[index] = values[index];
  return array;
}

function computeBoundsFromPositions(positions) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index + 2 < positions.length; index += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      const value = positions[index + axis];
      if (Number.isFinite(value)) {
        if (value < min[axis]) min[axis] = value;
        if (value > max[axis]) max[axis] = value;
      }
    }
  }
  if (!min.every(Number.isFinite)) return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0], center: [0, 0, 0] };
  return {
    min,
    max,
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]
  };
}

function finalizeMesh(name, data) {
  const positions = toTypedPositions(data.positions, 3);
  const normals = toTypedPositions(data.normals, 3);
  const uvs = toTypedPositions(data.uvs, 2);
  const colors = toTypedPositions(data.colors, 3);
  const vertexCount = positions.length / 3;
  const IndexArray = vertexCount > 65535 ? Uint32Array : Uint16Array;
  const indices = new IndexArray(data.indices.length);
  for (let index = 0; index < data.indices.length; index += 1) indices[index] = data.indices[index];
  const bounds = computeBoundsFromPositions(positions);
  const center = bounds.center;
  let radiusSq = 0;
  for (let index = 0; index + 2 < positions.length; index += 3) {
    const dx = positions[index] - center[0];
    const dy = positions[index + 1] - center[1];
    const dz = positions[index + 2] - center[2];
    radiusSq = Math.max(radiusSq, dx * dx + dy * dy + dz * dz);
  }
  return {
    version: MESH_CORE_VERSION,
    name,
    positions,
    normals,
    uvs,
    colors,
    indices,
    indexType: IndexArray === Uint16Array ? "uint16" : "uint32",
    vertexCount,
    triangleCount: indices.length / 3,
    bounds,
    boundingSphere: { center: [...center], radius: Math.sqrt(radiusSq) }
  };
}

/** Append a triangle, flipping winding so its face normal agrees with hint. */
export function appendOrientedTriangle(builder, vertices, normalHint = [0, 1, 0]) {
  if (!Array.isArray(vertices) || vertices.length !== 3) return false;
  const [a, b, c] = vertices.map(vertex => makeVertex(vertex.position, vertex.normal, vertex.uv, vertex.color));
  const geometric = cross3(subtract3(b.position, a.position), subtract3(c.position, a.position));
  const area = Math.hypot(...geometric) / 2;
  if (!(area > 1e-12)) return false;
  const ordered = dot3(geometric, normalHint) >= 0 ? [a, b, c] : [a, c, b];
  const indices = ordered.map(vertex => builder.addVertex(vertex));
  return builder.addTriangle(indices[0], indices[1], indices[2]);
}

/** Append a quad as two triangles with consistent outward winding. */
export function appendOrientedQuad(builder, vertices, normalHint = [0, 1, 0]) {
  if (!Array.isArray(vertices) || vertices.length !== 4) return false;
  const first = appendOrientedTriangle(builder, [vertices[0], vertices[1], vertices[2]], normalHint);
  const second = appendOrientedTriangle(builder, [vertices[0], vertices[2], vertices[3]], normalHint);
  return first && second;
}

function ringVertex(radius, y, angle, normalRadial, normalY, color, u = 0, v = 0) {
  return makeVertex(
    [Math.cos(angle) * radius, y, Math.sin(angle) * radius],
    [Math.cos(angle) * normalRadial, normalY, Math.sin(angle) * normalRadial],
    [u, v],
    color
  );
}

export function createBoxMesh(options = {}) {
  const width = Math.max(1e-6, numberOr(options.width, 1));
  const height = Math.max(1e-6, numberOr(options.height, 1));
  const depth = Math.max(1e-6, numberOr(options.depth, 1));
  const color = options.color ?? [1, 1, 1];
  const hx = width / 2;
  const hy = height / 2;
  const hz = depth / 2;
  const builder = createMeshBuilder(options.name ?? "box");
  const faces = [
    { normal: [1, 0, 0], corners: [[hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz]] },
    { normal: [-1, 0, 0], corners: [[-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-hx, -hy, -hz]] },
    { normal: [0, 1, 0], corners: [[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]] },
    { normal: [0, -1, 0], corners: [[-hx, -hy, hz], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]] },
    { normal: [0, 0, 1], corners: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { normal: [0, 0, -1], corners: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] }
  ];
  const uvs = [[0, 0], [0, 1], [1, 1], [1, 0]];
  for (const face of faces) {
    appendOrientedQuad(
      builder,
      face.corners.map((corner, index) => makeVertex(corner, face.normal, uvs[index], color)),
      face.normal
    );
  }
  return builder.build();
}

export function createCylinderMesh(options = {}) {
  const radiusTop = Math.max(0, numberOr(options.radiusTop, numberOr(options.radius, 0.5)));
  const radiusBottom = Math.max(0, numberOr(options.radiusBottom, numberOr(options.radius, 0.5)));
  const height = Math.max(1e-6, numberOr(options.height, 1));
  const segments = clamp(Math.floor(numberOr(options.radialSegments, 16)), 3, 64);
  const capped = options.capped !== false;
  const color = options.color ?? [1, 1, 1];
  const builder = createMeshBuilder(options.name ?? "cylinder");
  const half = height / 2;
  const slope = (radiusBottom - radiusTop) / height;
  for (let segment = 0; segment < segments; segment += 1) {
    const a0 = (segment / segments) * Math.PI * 2;
    const a1 = ((segment + 1) / segments) * Math.PI * 2;
    const normal0 = normalize3([Math.cos(a0), slope, Math.sin(a0)]);
    const normal1 = normalize3([Math.cos(a1), slope, Math.sin(a1)]);
    const bottom0 = makeVertex([Math.cos(a0) * radiusBottom, -half, Math.sin(a0) * radiusBottom], normal0, [segment / segments, 0], color);
    const bottom1 = makeVertex([Math.cos(a1) * radiusBottom, -half, Math.sin(a1) * radiusBottom], normal1, [(segment + 1) / segments, 0], color);
    const top0 = makeVertex([Math.cos(a0) * radiusTop, half, Math.sin(a0) * radiusTop], normal0, [segment / segments, 1], color);
    const top1 = makeVertex([Math.cos(a1) * radiusTop, half, Math.sin(a1) * radiusTop], normal1, [(segment + 1) / segments, 1], color);
    if (radiusTop > 1e-9 || radiusBottom > 1e-9) {
      appendOrientedQuad(builder, [bottom0, top0, top1, bottom1], [Math.cos((a0 + a1) / 2), slope, Math.sin((a0 + a1) / 2)]);
    }
  }
  if (capped && radiusTop > 1e-9) {
    const center = makeVertex([0, half, 0], [0, 1, 0], [0.5, 0.5], color);
    for (let segment = 0; segment < segments; segment += 1) {
      const a0 = (segment / segments) * Math.PI * 2;
      const a1 = ((segment + 1) / segments) * Math.PI * 2;
      appendOrientedTriangle(builder, [
        center,
        makeVertex([Math.cos(a0) * radiusTop, half, Math.sin(a0) * radiusTop], [0, 1, 0], [0.5 + Math.cos(a0) * 0.5, 0.5 + Math.sin(a0) * 0.5], color),
        makeVertex([Math.cos(a1) * radiusTop, half, Math.sin(a1) * radiusTop], [0, 1, 0], [0.5 + Math.cos(a1) * 0.5, 0.5 + Math.sin(a1) * 0.5], color)
      ], [0, 1, 0]);
    }
  }
  if (capped && radiusBottom > 1e-9) {
    const center = makeVertex([0, -half, 0], [0, -1, 0], [0.5, 0.5], color);
    for (let segment = 0; segment < segments; segment += 1) {
      const a0 = (segment / segments) * Math.PI * 2;
      const a1 = ((segment + 1) / segments) * Math.PI * 2;
      appendOrientedTriangle(builder, [
        center,
        makeVertex([Math.cos(a0) * radiusBottom, -half, Math.sin(a0) * radiusBottom], [0, -1, 0], [0.5 + Math.cos(a0) * 0.5, 0.5 + Math.sin(a0) * 0.5], color),
        makeVertex([Math.cos(a1) * radiusBottom, -half, Math.sin(a1) * radiusBottom], [0, -1, 0], [0.5 + Math.cos(a1) * 0.5, 0.5 + Math.sin(a1) * 0.5], color)
      ], [0, -1, 0]);
    }
  }
  return builder.build();
}

export function createConeMesh(options = {}) {
  const radius = Math.max(1e-6, numberOr(options.radius, 0.5));
  const height = Math.max(1e-6, numberOr(options.height, 1));
  const segments = clamp(Math.floor(numberOr(options.radialSegments, 16)), 3, 64);
  const capped = options.capped !== false;
  const color = options.color ?? [1, 1, 1];
  const builder = createMeshBuilder(options.name ?? "cone");
  const half = height / 2;
  const apex = makeVertex([0, half, 0], [0, 1, 0], [0.5, 1], color);
  for (let segment = 0; segment < segments; segment += 1) {
    const a0 = (segment / segments) * Math.PI * 2;
    const a1 = ((segment + 1) / segments) * Math.PI * 2;
    const base0 = makeVertex([Math.cos(a0) * radius, -half, Math.sin(a0) * radius], normalize3([Math.cos(a0), radius / height, Math.sin(a0)]), [segment / segments, 0], color);
    const base1 = makeVertex([Math.cos(a1) * radius, -half, Math.sin(a1) * radius], normalize3([Math.cos(a1), radius / height, Math.sin(a1)]), [(segment + 1) / segments, 0], color);
    appendOrientedTriangle(builder, [base0, { ...apex, uv: [(segment + 0.5) / segments, 1] }, base1], normalize3([Math.cos((a0 + a1) / 2), radius / height, Math.sin((a0 + a1) / 2)]));
    if (capped) {
      appendOrientedTriangle(builder, [
        makeVertex([0, -half, 0], [0, -1, 0], [0.5, 0.5], color),
        makeVertex([Math.cos(a0) * radius, -half, Math.sin(a0) * radius], [0, -1, 0], [0.5 + Math.cos(a0) * 0.5, 0.5 + Math.sin(a0) * 0.5], color),
        makeVertex([Math.cos(a1) * radius, -half, Math.sin(a1) * radius], [0, -1, 0], [0.5 + Math.cos(a1) * 0.5, 0.5 + Math.sin(a1) * 0.5], color)
      ], [0, -1, 0]);
    }
  }
  return builder.build();
}

export function createLatheMesh(options = {}) {
  const profile = (Array.isArray(options.profile) ? options.profile : [[0, -0.5], [0.5, 0], [0, 0.5]])
    .filter(entry => Array.isArray(entry) && entry.length >= 2)
    .map(entry => [Math.max(0, numberOr(entry[0], 0)), numberOr(entry[1], 0)]);
  const segments = clamp(Math.floor(numberOr(options.radialSegments, 16)), 3, 64);
  const color = options.color ?? [1, 1, 1];
  const builder = createMeshBuilder(options.name ?? "lathe");
  if (profile.length < 2) return builder.build();
  const segmentNormals = [];
  for (let index = 0; index < profile.length - 1; index += 1) {
    const dr = profile[index + 1][0] - profile[index][0];
    const dy = profile[index + 1][1] - profile[index][1];
    const magnitude = Math.hypot(dy, -dr);
    segmentNormals.push(magnitude > 1e-12 ? [dy / magnitude, -dr / magnitude] : [0, 1]);
  }
  // Average adjacent segment normals so smooth profiles (spheres, capsules)
  // get true per-vertex normals instead of per-chord facets.
  const pointNormals = profile.map((_, index) => {
    const previous = segmentNormals[index - 1];
    const next = segmentNormals[index];
    if (previous && next) {
      const sum = [previous[0] + next[0], previous[1] + next[1]];
      const magnitude = Math.hypot(sum[0], sum[1]);
      return magnitude > 1e-12 ? [sum[0] / magnitude, sum[1] / magnitude] : next;
    }
    return next ?? previous ?? [0, 1];
  });
  for (let index = 0; index < profile.length - 1; index += 1) {
    const [r0, y0] = profile[index];
    const [r1, y1] = profile[index + 1];
    const normal0 = pointNormals[index];
    const normal1 = pointNormals[index + 1];
    const v0 = index / (profile.length - 1);
    const v1 = (index + 1) / (profile.length - 1);
    for (let segment = 0; segment < segments; segment += 1) {
      const a0 = (segment / segments) * Math.PI * 2;
      const a1 = ((segment + 1) / segments) * Math.PI * 2;
      const hint = normalize3([
        Math.cos((a0 + a1) / 2) * (normal0[0] + normal1[0]),
        normal0[1] + normal1[1],
        Math.sin((a0 + a1) / 2) * (normal0[0] + normal1[0])
      ]);
      const ring0a = ringVertex(r0, y0, a0, r0 <= 1e-9 ? 0 : normal0[0], r0 <= 1e-9 ? (normal0[1] >= 0 ? 1 : -1) : normal0[1], color, segment / segments, v0);
      const ring0b = ringVertex(r0, y0, a1, r0 <= 1e-9 ? 0 : normal0[0], r0 <= 1e-9 ? (normal0[1] >= 0 ? 1 : -1) : normal0[1], color, (segment + 1) / segments, v0);
      const ring1a = ringVertex(r1, y1, a0, r1 <= 1e-9 ? 0 : normal1[0], r1 <= 1e-9 ? (normal1[1] >= 0 ? 1 : -1) : normal1[1], color, segment / segments, v1);
      const ring1b = ringVertex(r1, y1, a1, r1 <= 1e-9 ? 0 : normal1[0], r1 <= 1e-9 ? (normal1[1] >= 0 ? 1 : -1) : normal1[1], color, (segment + 1) / segments, v1);
      if (r0 <= 1e-9 && r1 <= 1e-9) continue;
      if (r0 <= 1e-9) {
        appendOrientedTriangle(builder, [ring0a, ring1a, ring1b], hint);
      } else if (r1 <= 1e-9) {
        appendOrientedTriangle(builder, [ring1a, ring0a, ring0b], hint);
      } else {
        appendOrientedQuad(builder, [ring0a, ring1a, ring1b, ring0b], hint);
      }
    }
  }
  if (options.capEnds === true) {
    for (const [entry, hint] of [[profile[0], [0, -1, 0]], [profile.at(-1), [0, 1, 0]]]) {
      const [radius, y] = entry;
      if (radius <= 1e-9) continue;
      for (let segment = 0; segment < segments; segment += 1) {
        const a0 = (segment / segments) * Math.PI * 2;
        const a1 = ((segment + 1) / segments) * Math.PI * 2;
        appendOrientedTriangle(builder, [
          makeVertex([0, y, 0], hint, [0.5, 0.5], color),
          ringVertex(radius, y, a0, hint[1] >= 0 ? 0 : 0, hint[1], color, 0, 0),
          ringVertex(radius, y, a1, 0, hint[1], color, 0, 0)
        ], hint);
      }
    }
  }
  return builder.build();
}

export function createCapsuleMesh(options = {}) {
  const radius = Math.max(1e-6, numberOr(options.radius, 0.4));
  const height = Math.max(0, numberOr(options.height, 1));
  const capSegments = clamp(Math.floor(numberOr(options.capSegments, 4)), 1, 12);
  const profile = [];
  for (let step = 0; step <= capSegments; step += 1) {
    const angle = -Math.PI / 2 + (step / capSegments) * (Math.PI / 2);
    profile.push([radius * Math.cos(angle), -height / 2 + radius * Math.sin(angle)]);
  }
  for (let step = 1; step <= capSegments; step += 1) {
    const angle = (step / capSegments) * (Math.PI / 2);
    profile.push([radius * Math.cos(angle), height / 2 + radius * Math.sin(angle)]);
  }
  return createLatheMesh({
    name: options.name ?? "capsule",
    profile,
    radialSegments: options.radialSegments ?? 12,
    color: options.color
  });
}

export function createTubeMesh(options = {}) {
  const points = (Array.isArray(options.points) ? options.points : [])
    .filter(entry => Array.isArray(entry) && entry.length >= 3)
    .map(entry => triple(entry));
  const radius = Math.max(1e-6, numberOr(options.radius, 0.08));
  const segments = clamp(Math.floor(numberOr(options.radialSegments, 8)), 3, 32);
  const closed = options.closed === true;
  const color = options.color ?? [1, 1, 1];
  const builder = createMeshBuilder(options.name ?? "tube");
  if (points.length < 2) return builder.build();
  const rings = points.map((point, index) => {
    const previous = points[index === 0 ? (closed ? points.length - 1 : 0) : index - 1];
    const next = points[index === points.length - 1 ? (closed ? 0 : points.length - 1) : index + 1];
    const tangent = normalize3(subtract3(next, previous));
    const reference = Math.abs(dot3(tangent, [0, 1, 0])) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const normal = normalize3(cross3(tangent, reference));
    const binormal = cross3(tangent, normal);
    const ring = [];
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = (segment / segments) * Math.PI * 2;
      const offset = [
        normal[0] * Math.cos(angle) + binormal[0] * Math.sin(angle),
        normal[1] * Math.cos(angle) + binormal[1] * Math.sin(angle),
        normal[2] * Math.cos(angle) + binormal[2] * Math.sin(angle)
      ];
      ring.push(makeVertex(
        [point[0] + offset[0] * radius, point[1] + offset[1] * radius, point[2] + offset[2] * radius],
        offset,
        [segment / segments, index / (points.length - 1)],
        color
      ));
    }
    return ring;
  });
  const ringCount = closed ? rings.length : rings.length - 1;
  for (let ring = 0; ring < ringCount; ring += 1) {
    const nextRing = rings[(ring + 1) % rings.length];
    for (let segment = 0; segment < segments; segment += 1) {
      const nextSegment = (segment + 1) % segments;
      const hint = [
        rings[ring][segment].normal[0] + nextRing[nextSegment].normal[0],
        rings[ring][segment].normal[1] + nextRing[nextSegment].normal[1],
        rings[ring][segment].normal[2] + nextRing[nextSegment].normal[2]
      ];
      appendOrientedQuad(builder, [
        rings[ring][segment],
        rings[ring][nextSegment],
        nextRing[nextSegment],
        nextRing[segment]
      ], hint);
    }
  }
  if (!closed && options.capped !== false) {
    for (const [ring, hint] of [[rings[0], normalize3(subtract3(points[0], points[1]))], [rings.at(-1), normalize3(subtract3(points.at(-1), points.at(-2)))]] ) {
      for (let segment = 0; segment < segments; segment += 1) {
        const nextSegment = (segment + 1) % segments;
        appendOrientedTriangle(builder, [
          makeVertex(ring[segment].position, hint, [0.5, 0.5], color),
          ring[segment],
          ring[nextSegment]
        ], hint);
      }
    }
  }
  return builder.build();
}

export function createRingMesh(options = {}) {
  const inner = Math.max(0, numberOr(options.innerRadius, 0.6));
  const outer = Math.max(inner + 1e-6, numberOr(options.outerRadius, 1));
  const thickness = Math.max(1e-4, numberOr(options.thickness, 0.08));
  const half = thickness / 2;
  const profile = [
    [inner, -half],
    [outer, -half],
    [outer, half],
    [inner, half],
    [inner, -half]
  ];
  return createLatheMesh({
    name: options.name ?? "ring",
    profile,
    radialSegments: options.radialSegments ?? 32,
    color: options.color
  });
}

export function createIcosphereMesh(options = {}) {
  const radius = Math.max(1e-6, numberOr(options.radius, 0.5));
  const subdivisions = clamp(Math.floor(numberOr(options.subdivisions, 2)), 0, 4);
  const color = options.color ?? [1, 1, 1];
  const t = (1 + Math.sqrt(5)) / 2;
  let vertices = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]
  ].map(normalize3);
  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]
  ];
  for (let level = 0; level < subdivisions; level += 1) {
    const cache = new Map();
    const midpoint = (a, b) => {
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      if (cache.has(key)) return cache.get(key);
      const created = normalize3([
        (vertices[a][0] + vertices[b][0]) / 2,
        (vertices[a][1] + vertices[b][1]) / 2,
        (vertices[a][2] + vertices[b][2]) / 2
      ]);
      vertices = [...vertices, created];
      const index = vertices.length - 1;
      cache.set(key, index);
      return index;
    };
    const next = [];
    for (const [a, b, c] of faces) {
      const ab = midpoint(a, b);
      const bc = midpoint(b, c);
      const ca = midpoint(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
  }
  const builder = createMeshBuilder(options.name ?? "icosphere");
  const indexOf = new Map();
  const vertexIndex = (index) => {
    if (!indexOf.has(index)) {
      const [x, y, z] = vertices[index];
      indexOf.set(index, builder.addVertex({
        position: [x * radius, y * radius, z * radius],
        normal: [x, y, z],
        uv: [0.5 + Math.atan2(z, x) / (Math.PI * 2), 0.5 - Math.asin(clamp(y, -1, 1)) / Math.PI],
        color
      }));
    }
    return indexOf.get(index);
  };
  for (const [a, b, c] of faces) builder.addTriangle(vertexIndex(a), vertexIndex(b), vertexIndex(c));
  return builder.build();
}

export function createPlaneMesh(options = {}) {
  const width = Math.max(1e-6, numberOr(options.width, 1));
  const height = Math.max(1e-6, numberOr(options.height, 1));
  const axis = options.axis === "z" ? "z" : "y";
  const color = options.color ?? [1, 1, 1];
  const builder = createMeshBuilder(options.name ?? "plane");
  if (axis === "y") {
    const corners = [
      [-width / 2, 0, -height / 2],
      [-width / 2, 0, height / 2],
      [width / 2, 0, height / 2],
      [width / 2, 0, -height / 2]
    ];
    const uvs = [[0, 0], [0, 1], [1, 1], [1, 0]];
    appendOrientedQuad(builder, corners.map((corner, index) => makeVertex(corner, [0, 1, 0], uvs[index], color)), [0, 1, 0]);
  } else {
    const corners = [
      [-width / 2, -height / 2, 0],
      [width / 2, -height / 2, 0],
      [width / 2, height / 2, 0],
      [-width / 2, height / 2, 0]
    ];
    const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
    appendOrientedQuad(builder, corners.map((corner, index) => makeVertex(corner, [0, 0, 1], uvs[index], color)), [0, 0, 1]);
  }
  return builder.build();
}

// ---------------------------------------------------------------------------
// Transforms, merging, shading, and validation
// ---------------------------------------------------------------------------

export function createTransform(options = {}) {
  const translate = triple(options.translate, [0, 0, 0]);
  const rotation = triple(options.rotation, [0, 0, 0]);
  const scaleValue = options.scale;
  const scale = Array.isArray(scaleValue)
    ? triple(scaleValue, [1, 1, 1])
    : [numberOr(scaleValue, 1), numberOr(scaleValue, 1), numberOr(scaleValue, 1)];
  const [cx, sx] = [Math.cos(rotation[0]), Math.sin(rotation[0])];
  const [cy, sy] = [Math.cos(rotation[1]), Math.sin(rotation[1])];
  const [cz, sz] = [Math.cos(rotation[2]), Math.sin(rotation[2])];
  // R = Rz * Ry * Rx (row-major math), then scale, then translate.
  const r = [
    [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
    [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
    [-sy, cy * sx, cy * cx]
  ];
  const a = [
    [r[0][0] * scale[0], r[0][1] * scale[1], r[0][2] * scale[2]],
    [r[1][0] * scale[0], r[1][1] * scale[1], r[1][2] * scale[2]],
    [r[2][0] * scale[0], r[2][1] * scale[1], r[2][2] * scale[2]]
  ];
  // Column-major 4x4
  return new Float32Array([
    a[0][0], a[1][0], a[2][0], 0,
    a[0][1], a[1][1], a[2][1], 0,
    a[0][2], a[1][2], a[2][2], 0,
    translate[0], translate[1], translate[2], 1
  ]);
}

export function transformPoint(matrix, point) {
  const p = triple(point);
  return [
    matrix[0] * p[0] + matrix[4] * p[1] + matrix[8] * p[2] + matrix[12],
    matrix[1] * p[0] + matrix[5] * p[1] + matrix[9] * p[2] + matrix[13],
    matrix[2] * p[0] + matrix[6] * p[1] + matrix[10] * p[2] + matrix[14]
  ];
}

function transformNormal(matrix, normal) {
  const n = triple(normal, [0, 1, 0]);
  const a00 = matrix[0], a10 = matrix[1], a20 = matrix[2];
  const a01 = matrix[4], a11 = matrix[5], a21 = matrix[6];
  const a02 = matrix[8], a12 = matrix[9], a22 = matrix[10];
  const c00 = a11 * a22 - a12 * a21;
  const c01 = a12 * a20 - a10 * a22;
  const c02 = a10 * a21 - a11 * a20;
  const c10 = a02 * a21 - a01 * a22;
  const c11 = a00 * a22 - a02 * a20;
  const c12 = a01 * a20 - a00 * a21;
  const c20 = a01 * a12 - a02 * a11;
  const c21 = a02 * a10 - a00 * a12;
  const c22 = a00 * a11 - a01 * a10;
  const determinant = a00 * (a11 * a22 - a12 * a21) - a01 * (a10 * a22 - a12 * a20) + a02 * (a10 * a21 - a11 * a20);
  // The cofactor matrix is det·A⁻ᵀ. Normalize with the determinant sign so
  // mirrored transforms keep outward-facing normals (winding flips separately).
  const sign = determinant < 0 ? -1 : 1;
  return normalize3([
    sign * (c00 * n[0] + c01 * n[1] + c02 * n[2]),
    sign * (c10 * n[0] + c11 * n[1] + c12 * n[2]),
    sign * (c20 * n[0] + c21 * n[1] + c22 * n[2])
  ]);
}

export function getTransformDeterminant(matrix) {
  const a00 = matrix[0], a10 = matrix[1], a20 = matrix[2];
  const a01 = matrix[4], a11 = matrix[5], a21 = matrix[6];
  const a02 = matrix[8], a12 = matrix[9], a22 = matrix[10];
  return a00 * (a11 * a22 - a12 * a21) - a01 * (a10 * a22 - a12 * a20) + a02 * (a10 * a21 - a11 * a20);
}

export function transformMesh(mesh, transform) {
  const matrix = transform instanceof Float32Array ? transform : createTransform(transform);
  const flip = getTransformDeterminant(matrix) < 0;
  const positions = [];
  const normals = [];
  for (let index = 0; index < mesh.vertexCount; index += 1) {
    const position = transformPoint(matrix, [mesh.positions[index * 3], mesh.positions[index * 3 + 1], mesh.positions[index * 3 + 2]]);
    const normal = transformNormal(matrix, [mesh.normals[index * 3], mesh.normals[index * 3 + 1], mesh.normals[index * 3 + 2]]);
    positions.push(...position);
    normals.push(...normal);
  }
  const indices = [];
  for (let index = 0; index < mesh.indices.length; index += 3) {
    const a = mesh.indices[index];
    const b = mesh.indices[index + 1];
    const c = mesh.indices[index + 2];
    if (flip) indices.push(a, c, b);
    else indices.push(a, b, c);
  }
  return finalizeMesh(mesh.name, {
    positions,
    normals,
    uvs: Array.from(mesh.uvs),
    colors: Array.from(mesh.colors),
    indices
  });
}

/** Merge meshes (optionally transformed) into one indexed buffer. */
export function mergeMeshes(entries = [], options = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  for (const entry of list) {
    const mesh = entry?.mesh ?? entry;
    if (!mesh || !mesh.positions) continue;
    const transform = entry?.transform ?? null;
    const matrix = transform ? (transform instanceof Float32Array ? transform : createTransform(transform)) : null;
    const flip = matrix ? getTransformDeterminant(matrix) < 0 : false;
    const offset = positions.length / 3;
    for (let index = 0; index < mesh.vertexCount; index += 1) {
      const position = matrix
        ? transformPoint(matrix, [mesh.positions[index * 3], mesh.positions[index * 3 + 1], mesh.positions[index * 3 + 2]])
        : [mesh.positions[index * 3], mesh.positions[index * 3 + 1], mesh.positions[index * 3 + 2]];
      const normal = matrix
        ? transformNormal(matrix, [mesh.normals[index * 3], mesh.normals[index * 3 + 1], mesh.normals[index * 3 + 2]])
        : [mesh.normals[index * 3], mesh.normals[index * 3 + 1], mesh.normals[index * 3 + 2]];
      positions.push(...position);
      normals.push(...normal);
      uvs.push(mesh.uvs[index * 2], mesh.uvs[index * 2 + 1]);
      colors.push(mesh.colors[index * 3], mesh.colors[index * 3 + 1], mesh.colors[index * 3 + 2]);
    }
    for (let index = 0; index < mesh.indices.length; index += 3) {
      const a = mesh.indices[index] + offset;
      const b = mesh.indices[index + 1] + offset;
      const c = mesh.indices[index + 2] + offset;
      if (flip) indices.push(a, c, b);
      else indices.push(a, b, c);
    }
  }
  return finalizeMesh(options.name ?? "merged", { positions, normals, uvs, colors, indices });
}

/** Recolor vertices by normal height or world height with a linear ramp. */
export function shadeMesh(mesh, options = {}) {
  const mode = options.mode === "height" ? "height" : "normalY";
  const from = Array.isArray(options.fromColor) ? options.fromColor : [0.2, 0.24, 0.3];
  const to = Array.isArray(options.toColor) ? options.toColor : [1, 1, 1];
  const values = [];
  for (let index = 0; index < mesh.vertexCount; index += 1) {
    values.push(mode === "height" ? mesh.positions[index * 3 + 1] : mesh.normals[index * 3 + 1]);
  }
  const min = numberOr(options.min, Math.min(...values));
  const max = numberOr(options.max, Math.max(...values));
  const span = Math.max(1e-9, max - min);
  const colors = new Float32Array(mesh.vertexCount * 3);
  for (let index = 0; index < mesh.vertexCount; index += 1) {
    const t = clamp((values[index] - min) / span, 0, 1);
    for (let channel = 0; channel < 3; channel += 1) {
      colors[index * 3 + channel] = clamp(numberOr(from[channel], 0) + (numberOr(to[channel], 1) - numberOr(from[channel], 0)) * t, 0, 1);
    }
  }
  return { ...mesh, colors };
}

export function computeBounds(positions) {
  const source = positions instanceof Float32Array || Array.isArray(positions) ? positions : [];
  return computeBoundsFromPositions(source);
}

export function computeBoundingSphere(positions) {
  const bounds = computeBounds(positions);
  const center = bounds.center;
  let radiusSq = 0;
  for (let index = 0; index + 2 < positions.length; index += 3) {
    const dx = positions[index] - center[0];
    const dy = positions[index + 1] - center[1];
    const dz = positions[index + 2] - center[2];
    radiusSq = Math.max(radiusSq, dx * dx + dy * dy + dz * dz);
  }
  return { center: [...center], radius: Math.sqrt(radiusSq) };
}

/**
 * Independent structural + geometric check: typed arrays, finiteness, unit
 * normals, index bounds, non-degenerate triangles, winding agreement with
 * vertex normals, and a positive bounding box.
 */
export function validateMeshBuffer(mesh, options = {}) {
  const errors = [];
  if (!isPlainObject(mesh)) return { ok: false, errors: ["mesh: not an object"], stats: null };
  const typed = {
    positions: mesh.positions instanceof Float32Array,
    normals: mesh.normals instanceof Float32Array,
    uvs: mesh.uvs instanceof Float32Array,
    colors: mesh.colors instanceof Float32Array,
    indices: mesh.indices instanceof Uint16Array || mesh.indices instanceof Uint32Array
  };
  for (const [key, valid] of Object.entries(typed)) if (!valid) errors.push(`mesh.${key}: wrong TypedArray type`);
  if (errors.length > 0) return { ok: false, errors, stats: null };
  if (mesh.positions.length % 3 !== 0) errors.push("mesh.positions: length must be a multiple of 3");
  if (mesh.normals.length !== mesh.positions.length) errors.push("mesh.normals: must match positions");
  if (mesh.uvs.length !== (mesh.positions.length / 3) * 2) errors.push("mesh.uvs: must be two per vertex");
  if (mesh.colors.length !== mesh.positions.length) errors.push("mesh.colors: must be three per vertex");
  if (mesh.indices.length % 3 !== 0) errors.push("mesh.indices: length must be a multiple of 3");
  const vertexCount = mesh.positions.length / 3;
  if (vertexCount === 0) errors.push("mesh: no vertices");
  if (mesh.indices.length === 0) errors.push("mesh: no triangles");

  for (let index = 0; index < mesh.positions.length; index += 1) {
    if (!Number.isFinite(mesh.positions[index])) { errors.push(`mesh.positions[${index}]: not finite`); break; }
  }
  for (let index = 0; index < mesh.normals.length; index += 1) {
    if (!Number.isFinite(mesh.normals[index])) { errors.push(`mesh.normals[${index}]: not finite`); break; }
  }
  for (let index = 0; index < mesh.uvs.length; index += 1) {
    if (!Number.isFinite(mesh.uvs[index])) { errors.push(`mesh.uvs[${index}]: not finite`); break; }
  }
  for (let index = 0; index < mesh.colors.length; index += 1) {
    if (!Number.isFinite(mesh.colors[index]) || mesh.colors[index] < 0 || mesh.colors[index] > 1) {
      errors.push(`mesh.colors[${index}]: must be finite in [0,1]`);
      break;
    }
  }
  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    const length = Math.hypot(mesh.normals[vertex * 3], mesh.normals[vertex * 3 + 1], mesh.normals[vertex * 3 + 2]);
    if (Math.abs(length - 1) > (options.normalTolerance ?? 1e-4)) {
      errors.push(`mesh.normals[${vertex}]: not unit length (${length})`);
      break;
    }
  }
  for (let index = 0; index < mesh.indices.length; index += 1) {
    const value = mesh.indices[index];
    if (!Number.isInteger(value) || value < 0 || value >= vertexCount) {
      errors.push(`mesh.indices[${index}]: out of bounds (${value} / ${vertexCount})`);
      break;
    }
  }
  let degenerate = 0;
  let flipped = 0;
  for (let index = 0; index + 2 < mesh.indices.length; index += 3) {
    const [ia, ib, ic] = [mesh.indices[index], mesh.indices[index + 1], mesh.indices[index + 2]];
    const point = i => [mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]];
    const normal = i => [mesh.normals[i * 3], mesh.normals[i * 3 + 1], mesh.normals[i * 3 + 2]];
    const a = point(ia);
    const b = point(ib);
    const c = point(ic);
    const geometric = cross3(subtract3(b, a), subtract3(c, a));
    const area = Math.hypot(...geometric) / 2;
    if (!(area > 1e-12)) {
      degenerate += 1;
      continue;
    }
    const average = [
      normal(ia)[0] + normal(ib)[0] + normal(ic)[0],
      normal(ia)[1] + normal(ib)[1] + normal(ic)[1],
      normal(ia)[2] + normal(ib)[2] + normal(ic)[2]
    ];
    if (dot3(geometric, average) <= 0) flipped += 1;
  }
  if (degenerate > 0) errors.push(`mesh: ${degenerate} degenerate triangles`);
  if (flipped > 0) errors.push(`mesh: ${flipped} triangles wind against their normals`);
  const bounds = computeBounds(mesh.positions);
  if (!(bounds.size.some(extent => extent > 0))) errors.push("mesh: zero-size bounding box");
  if (!bounds.min.every(Number.isFinite) || !bounds.max.every(Number.isFinite)) errors.push("mesh: non-finite bounds");
  if (options.maxTriangles && mesh.indices.length / 3 > options.maxTriangles) {
    errors.push(`mesh: triangle budget exceeded (${mesh.indices.length / 3} > ${options.maxTriangles})`);
  }
  return {
    ok: errors.length === 0,
    errors,
    stats: {
      vertexCount,
      triangleCount: mesh.indices.length / 3,
      indexType: mesh.indexType,
      bounds,
      boundingSphere: mesh.boundingSphere
    }
  };
}
