// Brooklyn alphaMode="MASK" street trees placer (London Plane + Honey Locust).
// Replaces procedural sphere-blob trees using computeTreePitLayout() ONLY after
// both GLBs load successfully. Keeps tree-pits and tree-pit-borders visible and
// bypasses cleanly under ?renderer=procedural.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { computeTreePitLayout } from "./brooklyn-street-props.js";

export const BROOKLYN_TREES_GLB = Object.freeze([
  Object.freeze({
    id: "brooklyn-tree-plane",
    species: "plane",
    path: "models/brooklyn/nature/brooklyn_plane_tree.glb"
  }),
  Object.freeze({
    id: "brooklyn-tree-locust",
    species: "locust",
    path: "models/brooklyn/nature/brooklyn_locust_tree.glb"
  })
]);

const SIDEWALK_Y = 0.18;

/**
 * Deterministic deterministic pseudo-random yaw + slight scale variance per slot.
 */
export function resolveTreePlacementTransform(rawTree, index, street = null) {
  const pos = Array.isArray(rawTree?.position) ? rawTree.position : [0, 0, 0];
  const rawX = Number.isFinite(pos[0]) ? pos[0] : 0;
  const tz = Number.isFinite(pos[2]) ? pos[2] : 0;
  const pit = computeTreePitLayout(rawX, street);
  const targetH = Number.isFinite(rawTree?.height) ? rawTree.height : 5.8;
  const baseH = index % 2 === 0 ? 6.0 : 5.8;
  const scale = Math.max(0.75, Math.min(1.22, targetH / baseH));
  const yaw = ((index * 2.39996) % (Math.PI * 2));
  return {
    x: pit.centerX,
    y: SIDEWALK_Y,
    z: tz,
    scale,
    yaw,
    speciesIndex: index % BROOKLYN_TREES_GLB.length,
    pit
  };
}

export function createBrooklynTreesGlbController({
  THREE,
  parent,
  assetLoader = null,
  enabled = true,
  streetProps = null,
  street = null
} = {}) {
  const active = Boolean(enabled) && Boolean(THREE) && Boolean(parent) && Boolean(assetLoader);
  const instances = [];
  let disposed = false;
  let loadedCount = 0;

  async function load() {
    if (!active || disposed || !streetProps) return false;
    const trees = Array.isArray(streetProps.furniture?.tree) ? streetProps.furniture.tree : [];
    if (trees.length === 0) return false;

    const results = await Promise.allSettled(
      BROOKLYN_TREES_GLB.map(spec => assetLoader.loadOptionalGltf(spec.id))
    );
    if (disposed) return false;
    const prototypes = results.map(r => (r?.status === "fulfilled" ? r.value : null));
    if (prototypes.some(p => !p)) return false;

    // Ensure foliage MASK materials render double-sided cleanly without alpha blending.
    for (const proto of prototypes) {
      proto.traverse?.(node => {
        if (!node.isMesh) return;
        node.castShadow = true;
        node.receiveShadow = true;
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const mat of mats) {
          if (mat && mat.alphaTest > 0) {
            mat.transparent = false;
            mat.depthWrite = true;
            if (THREE.DoubleSide !== undefined) mat.side = THREE.DoubleSide;
          }
        }
      });
    }

    // Hide procedural sphere-blob tree meshes ONLY once both GLBs loaded.
    const procMeshes = streetProps.proceduralMeshes?.tree;
    if (Array.isArray(procMeshes)) {
      for (const m of procMeshes) {
        if (m) m.visible = false;
      }
    }

    trees.forEach((rawTree, i) => {
      const tr = resolveTreePlacementTransform(rawTree, i, street);
      const clone = prototypes[tr.speciesIndex].clone(true);
      clone.name = `${BROOKLYN_TREES_GLB[tr.speciesIndex].id}-${i}`;
      clone.position.set(tr.x, tr.y, tr.z);
      clone.rotation.y = tr.yaw;
      clone.scale.setScalar(tr.scale);
      parent.add(clone);
      instances.push(clone);
    });

    loadedCount = instances.length;
    return loadedCount > 0;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const obj of instances) {
      if (obj.parent) obj.parent.remove(obj);
    }
    instances.length = 0;
  }

  return {
    enabled: active,
    load,
    dispose,
    getLoadedCount: () => loadedCount,
    getState: () => ({ enabled: active, loadedCount })
  };
}
