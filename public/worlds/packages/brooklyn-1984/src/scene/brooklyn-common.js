// Shared pure helpers for the Brooklyn Three.js adapter modules.
// Three.js is always passed in by the caller so this module stays platform-neutral.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

export function rgbToHex(rgb, fallback = 0x888888) {
  if (!Array.isArray(rgb) || rgb.length < 3) return fallback;
  const r = clamp(Math.round(rgb[0]), 0, 255);
  const g = clamp(Math.round(rgb[1]), 0, 255);
  const b = clamp(Math.round(rgb[2]), 0, 255);
  return (r << 16) | (g << 8) | b;
}

export function hash01(seed, x, y = 0) {
  let h = Math.imul((x | 0) ^ seed, 374761393) + Math.imul((y | 0) ^ (seed >>> 1), 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Desaturate a source RGB triplet toward a period-authentic muted palette while
 * preserving its recognizable hue (navy stays navy, rust stays rust).
 */
export function mutedRgb(rgb, fallback = 0x666666, { saturation = 0.6, value = 0.94 } = {}) {
  const hex = rgbToHex(rgb, fallback);
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  const lum = r * 0.299 + g * 0.587 + b * 0.114;
  const channel = c => clamp(Math.round((lum + (c - lum) * saturation) * value), 0, 255);
  return (channel(r) << 16) | (channel(g) << 8) | channel(b);
}

export function textureMapsOf(group) {
  if (!group || typeof group !== "object") return [];
  return ["map", "bumpMap", "roughnessMap", "emissiveMap"]
    .map(key => group[key])
    .filter(Boolean);
}

export function setTextureRepeat(group, x, y) {
  for (const tex of textureMapsOf(group)) {
    if (tex?.repeat?.set) tex.repeat.set(x, y);
  }
}

export function applyTextureAnisotropy(groups, anisotropy) {
  for (const group of groups) {
    for (const tex of textureMapsOf(group)) tex.anisotropy = anisotropy;
  }
}

export function sharedGeometry(shared, key, factory) {
  const cache = shared?.geometryCache;
  if (!cache) return factory();
  if (!cache.has(key)) cache.set(key, factory());
  return cache.get(key);
}

/**
 * Compact InstancedMesh builder: every transform may set position, Euler or
 * quaternion rotation, scale, and per-instance color.
 */
export function addInstancedMesh(THREE, parent, geometry, material, transforms, options = {}) {
  if (!Array.isArray(transforms) || transforms.length === 0) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  const dummy = new THREE.Object3D();
  let hasColor = false;
  transforms.forEach((t, index) => {
    dummy.position.set(t.p[0], t.p[1], t.p[2]);
    const r = t.r || [0, 0, 0];
    dummy.rotation.set(r[0], r[1], r[2]);
    if (t.q) dummy.quaternion.set(t.q[0], t.q[1], t.q[2], t.q[3]);
    const s = t.s || [1, 1, 1];
    dummy.scale.set(s[0], s[1], s[2]);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    if (t.color) {
      mesh.setColorAt(index, t.color);
      hasColor = true;
    }
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (hasColor && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = Boolean(options.castShadow);
  mesh.receiveShadow = Boolean(options.receiveShadow);
  parent.add(mesh);
  return mesh;
}

export function groundShadow(x, z, w, d, y) {
  return { p: [x, y, z], r: [-Math.PI / 2, 0, 0], s: [w, d, 1] };
}

/**
 * Bake a flat linear RGB vertex color attribute onto a geometry.
 * Leaves BoxGeometry/primitive `.parameters` intact when `clone` is false.
 */
export function bakeGeometryColor(THREE, geometry, colorValue, { clone = false } = {}) {
  const target = clone ? geometry.clone() : geometry;
  const pos = target?.getAttribute?.("position");
  if (!pos) return target;
  const color = colorValue?.isColor ? colorValue : new THREE.Color(colorValue ?? 0xffffff);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const o = i * 3;
    colors[o] = color.r;
    colors[o + 1] = color.g;
    colors[o + 2] = color.b;
  }
  target.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return target;
}

/**
 * Merge transformed geometries into a single non-indexed BufferGeometry.
 * Supports optional linear vertex-color baking and safe source disposal.
 */
export function mergeStaticGeometries(THREE, parts, { bakeColor = false, includeUv = true, disposeSources = false } = {}) {
  if (!Array.isArray(parts) || parts.length === 0) return null;
  const matrix = new THREE.Matrix4();
  const posVec = new THREE.Vector3();
  const scaleVec = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const tmpColor = new THREE.Color();

  const prepared = [];
  const partColors = [];
  const sourcesToDispose = new Set();
  let totalVerts = 0;
  let anyUv = false;

  for (const part of parts) {
    const source = part?.geometry;
    if (!source) continue;
    const geo = source.index ? source.toNonIndexed() : source.clone();
    if (disposeSources || part.dispose) sourcesToDispose.add(source);
    if (part.matrix) {
      matrix.copy(part.matrix);
    } else {
      const p = part.position;
      const r = part.rotation;
      const s = part.scale;
      posVec.set(p ? p[0] : 0, p ? p[1] : 0, p ? p[2] : 0);
      if (part.quaternion) {
        quat.set(part.quaternion[0], part.quaternion[1], part.quaternion[2], part.quaternion[3]);
      } else {
        euler.set(r ? r[0] : 0, r ? r[1] : 0, r ? r[2] : 0, part.rotationOrder || "XYZ");
        quat.setFromEuler(euler);
      }
      scaleVec.set(s ? s[0] : 1, s ? s[1] : 1, s ? s[2] : 1);
      matrix.compose(posVec, quat, scaleVec);
    }
    geo.applyMatrix4(matrix);
    if (!geo.getAttribute("normal")) geo.computeVertexNormals();
    const pos = geo.getAttribute("position");
    if (!pos || pos.count === 0) {
      geo.dispose();
      continue;
    }
    totalVerts += pos.count;
    if (includeUv && geo.getAttribute("uv")) anyUv = true;
    prepared.push(geo);
    if (bakeColor) {
      const c = part.color;
      if (c?.isColor) tmpColor.copy(c);
      else tmpColor.set(c ?? 0xffffff);
      partColors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  for (const source of sourcesToDispose) source.dispose?.();
  if (prepared.length === 0 || totalVerts === 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = anyUv ? new Float32Array(totalVerts * 2) : null;
  const colors = bakeColor ? new Float32Array(totalVerts * 3) : null;

  let vertOffset = 0;
  for (let i = 0; i < prepared.length; i += 1) {
    const geo = prepared[i];
    const pos = geo.getAttribute("position");
    const norm = geo.getAttribute("normal");
    const count = pos.count;
    const o3 = vertOffset * 3;
    positions.set(pos.array, o3);
    if (norm) normals.set(norm.array, o3);
    if (uvs) {
      const uv = geo.getAttribute("uv");
      if (uv) uvs.set(uv.array, vertOffset * 2);
    }
    if (colors) {
      const cr = partColors[i * 3];
      const cg = partColors[i * 3 + 1];
      const cb = partColors[i * 3 + 2];
      for (let v = 0; v < count; v += 1) {
        const cv = o3 + v * 3;
        colors[cv] = cr;
        colors[cv + 1] = cg;
        colors[cv + 2] = cb;
      }
    }
    vertOffset += count;
    geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  if (uvs) merged.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  if (colors) merged.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}
