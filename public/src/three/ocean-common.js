// Shared helpers for the Harbor Reef Three.js ocean modules.
// Split out of ocean-scene-adapter.js. Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

export function toThreeGeometry(THREE, pureMesh, { includeSway = false, includeBoneWeight = false } = {}) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pureMesh.positions), 3));
  if (pureMesh.normals?.length) {
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(pureMesh.normals), 3));
  }
  if (pureMesh.uvs?.length) {
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(pureMesh.uvs), 2));
  }
  if (pureMesh.colors?.length) {
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(pureMesh.colors), 3));
  }
  if (pureMesh.indices?.length) {
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(pureMesh.indices), 1));
  }
  if (!pureMesh.normals?.length) {
    geo.computeVertexNormals();
  }

  const vertexCount = pureMesh.vertexCount ?? Math.floor(pureMesh.positions.length / 3);
  if (includeSway) {
    // Use per-vertex swayWeights when present (e.g., kelp fronds), otherwise fall back
    // to uv.y or normalized height so coral clusters also sway gracefully.
    if (pureMesh.swayWeights && pureMesh.swayWeights.length === vertexCount) {
      geo.setAttribute("aSwayWeight", new THREE.BufferAttribute(new Float32Array(pureMesh.swayWeights), 1));
    } else if (pureMesh.uvs && pureMesh.uvs.length >= vertexCount * 2) {
      const weights = new Float32Array(vertexCount);
      for (let i = 0; i < vertexCount; i += 1) {
        weights[i] = clamp(pureMesh.uvs[i * 2 + 1], 0, 1);
      }
      geo.setAttribute("aSwayWeight", new THREE.BufferAttribute(weights, 1));
    } else {
      const minY = pureMesh.bounds?.min?.[1] ?? 0;
      const maxY = pureMesh.bounds?.max?.[1] ?? 1;
      const span = Math.max(1e-4, maxY - minY);
      const weights = new Float32Array(vertexCount);
      for (let i = 0; i < vertexCount; i += 1) {
        weights[i] = clamp((pureMesh.positions[i * 3 + 1] - minY) / span, 0, 1);
      }
      geo.setAttribute("aSwayWeight", new THREE.BufferAttribute(weights, 1));
    }
  }

  if (includeBoneWeight) {
    const bw = pureMesh.boneWeights && pureMesh.boneWeights.length === vertexCount
      ? new Float32Array(pureMesh.boneWeights)
      : new Float32Array(vertexCount);
    geo.setAttribute("aBoneWeight", new THREE.BufferAttribute(bw, 1));
  }

  geo.computeBoundingSphere();
  return geo;
}

