// Brooklyn 1980s GLB props: pharmacy interior shelf/counter goods, sidewalk
// payphone booths, newspaper honor boxes, alley crates/boxes, and high-mounted
// fire escapes. Single source of truth for placements and solid colliders.
// Pure placement/collider exports stay Node-runnable with zero Three imports.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export const BROOKLYN_PROP_ASSET_IDS = Object.freeze({
  bottles: "brooklyn-prop-pharmacy-bottles",
  boxes: "brooklyn-prop-pharmacy-boxes",
  register: "brooklyn-prop-cash-register",
  payphone: "brooklyn-prop-payphone-booth",
  crates: "brooklyn-prop-milk-crates",
  cardboard: "brooklyn-prop-cardboard-boxes",
  newsbox: "brooklyn-prop-newspaper-box",
  fireEscape: "brooklyn-prop-fire-escape",
  recordBin: "brooklyn-prop-record-bin-rack",
  turntable: "brooklyn-prop-turntable-counter",
  jukebox: "brooklyn-prop-vintage-jukebox",
  dinerBooth: "brooklyn-prop-diner-booth-set",
  dinerStool: "brooklyn-prop-diner-counter-stool",
  pieDisplay: "brooklyn-prop-retro-pie-display",
  dumpster: "brooklyn-prop-alley-dumpster",
  trafficSignal: "brooklyn-prop-nyc-traffic-signal",
  mailbox: "brooklyn-prop-nyc-mailbox",
  pierBollard: "brooklyn-prop-pier-bollard-rope",
  pierLifeRing: "brooklyn-prop-pier-life-ring",
  waterTower: "brooklyn-prop-rooftop-water-tower",
  steamStack: "brooklyn-prop-nyc-steam-stack",
  subwayEntrance: "brooklyn-prop-nyc-subway-entrance",
  busStop: "brooklyn-prop-nyc-bus-stop",
  harborBuoy: "brooklyn-prop-harbor-buoy",
  planter: "brooklyn-prop-brownstone-planter"
});

// Exact corner-pharmacy.glb interior placements (side="right", pos=[9.5,-19]).
// Countertop Y=1.04; side shelf tops=[0.815,1.265,1.715,2.165]; back shelf tops=[1.095,1.575,2.055].
function buildPharmacyInteriorPlacements() {
  const list = [
    Object.freeze({ id: "rx-register", prop: "register", x: 8.30, y: 1.04, z: -21.90, yaw: -Math.PI / 2, scale: 1.0 }),
    Object.freeze({ id: "rx-counter-boxes", prop: "boxes", x: 8.30, y: 1.04, z: -20.92, yaw: -Math.PI / 2 + 0.14, scale: 0.92 })
  ];
  const sideYs = [0.815, 1.265, 1.715, 2.165];
  const sideXs = [8.16, 9.05, 9.94];
  for (let s = 0; s < sideYs.length; s += 1) {
    for (let b = 0; b < sideXs.length; b += 1) {
      const kindA = (s + b) % 2 === 0 ? "bottles" : "boxes";
      const kindB = (s + b) % 2 === 0 ? "boxes" : "bottles";
      list.push(Object.freeze({
        id: `rx-side-a-${s}-${b}`,
        prop: kindA,
        x: sideXs[b],
        y: sideYs[s],
        z: -14.52,
        yaw: Math.PI + ((s * 3 + b) % 3 - 1) * 0.08,
        scale: 0.92 + ((s + b) % 2) * 0.08
      }));
      list.push(Object.freeze({
        id: `rx-side-b-${s}-${b}`,
        prop: kindB,
        x: sideXs[b],
        y: sideYs[s],
        z: -23.48,
        yaw: ((s * 2 + b) % 3 - 1) * 0.08,
        scale: 0.92 + ((s + b) % 2) * 0.08
      }));
    }
  }
  const backYs = [1.095, 1.575, 2.055];
  const backZs = [-17.2, -18.1, -19.9, -20.8];
  for (let s = 0; s < backYs.length; s += 1) {
    for (let b = 0; b < backZs.length; b += 1) {
      list.push(Object.freeze({
        id: `rx-back-${s}-${b}`,
        prop: (s + b) % 3 === 0 ? "boxes" : "bottles",
        x: 12.02,
        y: backYs[s],
        z: backZs[b],
        yaw: -Math.PI / 2,
        scale: 0.94
      }));
    }
  }
  return Object.freeze(list);
}

export const BROOKLYN_PHARMACY_PROP_PLACEMENTS = buildPharmacyInteriorPlacements();

// Exact Needle & Groove Records interior placements (side="right", pos=[9.5,-7], floorY=0.19).
export const BROOKLYN_RECORDS_PROP_PLACEMENTS = Object.freeze([
  Object.freeze({ id: "rec-turntable", prop: "turntable", x: 11.42, y: 0.19, z: -7.0, yaw: -Math.PI / 2, scale: 1.0 }),
  Object.freeze({ id: "rec-bin-a", prop: "recordBin", x: 8.56, y: 0.19, z: -4.68, yaw: -Math.PI / 2, scale: 1.0 }),
  Object.freeze({ id: "rec-bin-b", prop: "recordBin", x: 8.56, y: 0.19, z: -9.32, yaw: -Math.PI / 2, scale: 1.0 }),
  Object.freeze({ id: "rec-bin-c", prop: "recordBin", x: 9.70, y: 0.19, z: -3.05, yaw: Math.PI, scale: 0.96 }),
  Object.freeze({ id: "rec-bin-d", prop: "recordBin", x: 9.70, y: 0.19, z: -10.95, yaw: 0, scale: 0.96 })
]);

// Exact Marina Diner interior placements (side="right", pos=[9.5,5], floorY=0.19, counterTopY=1.06).
export const BROOKLYN_DINER_PROP_PLACEMENTS = Object.freeze([
  Object.freeze({ id: "diner-booth-a", prop: "dinerBooth", x: 8.35, y: 0.19, z: 7.08, yaw: 0, scale: 1.0 }),
  Object.freeze({ id: "diner-booth-b", prop: "dinerBooth", x: 8.35, y: 0.19, z: 4.88, yaw: 0, scale: 1.0 }),
  Object.freeze({ id: "diner-stool-0", prop: "dinerStool", x: 9.66, y: 0.19, z: 7.40, yaw: 0, scale: 1.0 }),
  Object.freeze({ id: "diner-stool-1", prop: "dinerStool", x: 9.66, y: 0.19, z: 6.30, yaw: 0, scale: 1.0 }),
  Object.freeze({ id: "diner-stool-2", prop: "dinerStool", x: 9.66, y: 0.19, z: 5.20, yaw: 0, scale: 1.0 }),
  Object.freeze({ id: "diner-stool-3", prop: "dinerStool", x: 9.66, y: 0.19, z: 4.10, yaw: 0, scale: 1.0 }),
  Object.freeze({ id: "diner-stool-4", prop: "dinerStool", x: 9.66, y: 0.19, z: 3.35, yaw: 0, scale: 1.0 }),
  Object.freeze({ id: "diner-pie-0", prop: "pieDisplay", x: 10.42, y: 1.06, z: 6.60, yaw: 0.2, scale: 1.0 }),
  Object.freeze({ id: "diner-pie-1", prop: "pieDisplay", x: 10.42, y: 1.06, z: 4.40, yaw: -0.4, scale: 1.0 }),
  Object.freeze({ id: "diner-jukebox", prop: "jukebox", x: 11.40, y: 0.19, z: 0.96, yaw: -Math.PI / 2, scale: 1.0 })
]);

// Verified exterior placements (Atlantic Ave, mid-block alley, and Greenpoint Ave).
// Sidewalk props stay clear of doorways, benches, hydrants, crosswalk, and 65s walker corridors.
export const BROOKLYN_EXTERIOR_PROP_PLACEMENTS = Object.freeze([
  // Payphone booths tucked inside building gaps so full 1.0m sidewalk stays wide open.
  Object.freeze({ id: "payphone-atlantic-w", street: "atlantic", prop: "payphone", x: -6.96, y: 0.18, z: -13.0, yaw: Math.PI / 2, solid: true, halfX: 0.39, halfZ: 0.41, height: 2.15 }),
  Object.freeze({ id: "payphone-greenpoint-e", street: "greenpoint", prop: "payphone", x: 6.96, y: 0.18, z: -13.0, yaw: -Math.PI / 2, solid: true, halfX: 0.39, halfZ: 0.41, height: 2.15 }),
  // Newspaper honor boxes on wide clear sidewalk segments outside walker corridors.
  Object.freeze({ id: "newsbox-atlantic-w", street: "atlantic", prop: "newsbox", x: -6.26, y: 0.18, z: 14.3, yaw: Math.PI / 2, solid: true, halfX: 0.23, halfZ: 0.26, height: 1.18 }),
  Object.freeze({ id: "newsbox-greenpoint-e", street: "greenpoint", prop: "newsbox", x: 6.26, y: 0.18, z: 8.2, yaw: -Math.PI / 2, solid: true, halfX: 0.23, halfZ: 0.26, height: 1.18 }),
  // Alley crates & cardboard boxes staggered flush against north/south brick walls (>=1.32m corridor).
  Object.freeze({ id: "alley-crates-west", street: "alley", prop: "crates", x: 10.8, y: 0.18, z: -1.73, yaw: 0.12, solid: true, halfX: 0.20, halfZ: 0.20, height: 0.58 }),
  Object.freeze({ id: "alley-crates-mid", street: "alley", prop: "crates", x: 13.8, y: 0.18, z: -1.73, yaw: -0.22, solid: true, halfX: 0.20, halfZ: 0.20, height: 0.58 }),
  Object.freeze({ id: "alley-boxes-east", street: "alley", prop: "cardboard", x: 16.0, y: 0.18, z: -0.36, yaw: Math.PI + 0.08, solid: true, halfX: 0.35, halfZ: 0.28, height: 0.56 }),
  Object.freeze({ id: "gap-crates-west", street: "atlantic", prop: "crates", x: -6.92, y: 0.18, z: 11.0, yaw: 0.18, solid: true, halfX: 0.20, halfZ: 0.20, height: 0.58 }),
  // High-mounted wrought-iron fire escapes along brick alley walls (well above 4m).
  Object.freeze({ id: "fire-escape-n1", street: "alley", prop: "fireEscape", x: 10.2, y: 4.35, z: -1.46, yaw: 0, solid: false }),
  Object.freeze({ id: "fire-escape-n2", street: "alley", prop: "fireEscape", x: 10.2, y: 7.45, z: -1.46, yaw: 0, solid: false }),
  Object.freeze({ id: "fire-escape-s1", street: "alley", prop: "fireEscape", x: 15.8, y: 4.35, z: -0.54, yaw: Math.PI, solid: false }),
  // M10 outdoor street, alley, rooftop, and Greenpoint waterfront pier props.
  Object.freeze({ id: "mailbox-atlantic-e", street: "atlantic", prop: "mailbox", x: 5.8, y: 0.18, z: -14.0, yaw: -Math.PI / 2, solid: true, halfX: 0.25, halfZ: 0.26, height: 1.22 }),
  Object.freeze({ id: "mailbox-greenpoint-e", street: "greenpoint", prop: "mailbox", x: 5.8, y: 0.18, z: -14.0, yaw: -Math.PI / 2, solid: true, halfX: 0.25, halfZ: 0.26, height: 1.22 }),
  Object.freeze({ id: "alley-dumpster-north", street: "alley", prop: "dumpster", x: 18.2, y: 0.18, z: -1.69, yaw: 0, solid: true, halfX: 0.69, halfZ: 0.29, height: 1.12 }),
  Object.freeze({ id: "steam-stack-atlantic", street: "atlantic", prop: "steamStack", x: -5.28, y: 0.0, z: -12.6, yaw: 0, solid: true, halfX: 0.24, halfZ: 0.24, height: 1.56 }),
  // Crosswalk traffic signals positioned clear of old_man_walker curb endpoints (+/-5.95, 13.15).
  Object.freeze({ id: "signal-atlantic-w", street: "atlantic", prop: "trafficSignal", x: -5.85, y: 0.18, z: 12.15, yaw: 0, solid: true, halfX: 0.20, halfZ: 0.20, height: 4.40 }),
  Object.freeze({ id: "signal-atlantic-e", street: "atlantic", prop: "trafficSignal", x: 5.85, y: 0.18, z: 13.95, yaw: Math.PI, solid: true, halfX: 0.20, halfZ: 0.20, height: 4.40 }),
  Object.freeze({ id: "signal-greenpoint-w", street: "greenpoint", prop: "trafficSignal", x: -5.85, y: 0.18, z: 12.15, yaw: 0, solid: true, halfX: 0.20, halfZ: 0.20, height: 4.40 }),
  // Rooftop cedar water towers (non-colliding high skyline silhouettes).
  Object.freeze({ id: "water-tower-atlantic-laundry", street: "atlantic", prop: "waterTower", x: -9.5, y: 12.0, z: -19.0, yaw: 0.4, solid: false }),
  Object.freeze({ id: "water-tower-atlantic-east", street: "atlantic", prop: "waterTower", x: 9.5, y: 14.0, z: -31.0, yaw: -0.6, solid: false }),
  Object.freeze({ id: "water-tower-greenpoint-hw", street: "greenpoint", prop: "waterTower", x: -9.5, y: 12.0, z: -7.0, yaw: 0.8, solid: false }),
  // Greenpoint waterfront pier bollards & life ring (plank top Y=0.10, clear of submarine gangway [1.6,-47.9]).
  Object.freeze({ id: "pier-bollard-nw", street: "greenpoint", prop: "pierBollard", x: -4.9, y: 0.10, z: -45.2, yaw: 0.2, solid: true, halfX: 0.20, halfZ: 0.20, height: 0.58 }),
  Object.freeze({ id: "pier-bollard-ne", street: "greenpoint", prop: "pierBollard", x: 4.9, y: 0.10, z: -45.2, yaw: -0.3, solid: true, halfX: 0.20, halfZ: 0.20, height: 0.58 }),
  Object.freeze({ id: "pier-bollard-sw", street: "greenpoint", prop: "pierBollard", x: -4.9, y: 0.10, z: -48.2, yaw: 0.9, solid: true, halfX: 0.20, halfZ: 0.20, height: 0.58 }),
  Object.freeze({ id: "pier-bollard-se", street: "greenpoint", prop: "pierBollard", x: 4.9, y: 0.10, z: -48.2, yaw: -0.7, solid: true, halfX: 0.20, halfZ: 0.20, height: 0.58 }),
  Object.freeze({ id: "pier-life-ring-w", street: "greenpoint", prop: "pierLifeRing", x: -5.18, y: 0.10, z: -46.8, yaw: Math.PI / 2, solid: true, halfX: 0.18, halfZ: 0.28, height: 1.48 }),
  // M18 outdoor worldbuilding props (clear of pedestrian lanes, doorways & crosswalk).
  Object.freeze({ id: "subway-atlantic-n", street: "atlantic", prop: "subwayEntrance", x: -7.6, y: 0.18, z: -39.2, yaw: Math.PI * 0.5, solid: true, halfX: 1.4, halfZ: 1.1, height: 2.6 }),
  Object.freeze({ id: "bus-stop-atlantic-w", street: "atlantic", prop: "busStop", x: -6.18, y: 0.18, z: -24.9, yaw: Math.PI * 0.5, solid: true, halfX: 0.55, halfZ: 1.2, height: 2.35 }),
  Object.freeze({ id: "harbor-buoy-greenpoint", street: "greenpoint", prop: "harborBuoy", x: -9.5, y: -0.45, z: -53.5, yaw: 0.25, solid: false }),
  Object.freeze({ id: "planter-atlantic-w1", street: "atlantic", prop: "planter", x: -6.28, y: 0.18, z: -15.8, yaw: Math.PI * 0.5, solid: true, halfX: 0.28, halfZ: 0.46, height: 0.96 }),
  Object.freeze({ id: "planter-atlantic-e1", street: "atlantic", prop: "planter", x: 6.28, y: 0.18, z: -11.9, yaw: -Math.PI * 0.5, solid: true, halfX: 0.28, halfZ: 0.46, height: 0.96 })
]);

export const BROOKLYN_STEAM_STACK_ANCHORS = Object.freeze([
  Object.freeze({ id: "steam-stack-atlantic", x: -5.28, y: 1.56, z: -12.6 })
]);

export function getBrooklynTrafficSignalAnchors({ parallelOffsetX = 0, isGreenpointPrimary = false } = {}) {
  const out = [];
  for (const p of BROOKLYN_EXTERIOR_PROP_PLACEMENTS) {
    if (p.prop !== "trafficSignal") continue;
    if (isGreenpointPrimary && p.street !== "greenpoint") continue;
    const ox = p.street === "greenpoint" && !isGreenpointPrimary ? parallelOffsetX : 0;
    out.push({ id: p.id, street: p.street, x: p.x + ox, y: p.y, z: p.z, yaw: p.yaw || 0 });
  }
  return out;
}

/**
 * Pure collider specs for solid exterior ground props (single source of truth
 * shared by physics-world.js, brooklyn-glb-pedestrian.js, and check-world-collisions.mjs).
 */
export function getBrooklynPropColliders({ parallelOffsetX = 0, isGreenpointPrimary = false, includeAlley = true } = {}) {
  const out = [];
  for (const p of BROOKLYN_EXTERIOR_PROP_PLACEMENTS) {
    if (!p.solid) continue;
    let ox = 0;
    if (p.street === "greenpoint") {
      ox = isGreenpointPrimary ? 0 : parallelOffsetX;
    } else if (p.street === "alley") {
      if (!includeAlley) continue;
      ox = 0;
    } else if (isGreenpointPrimary) {
      continue;
    }
    out.push({
      kind: "prop-glb",
      id: p.id,
      x: p.x + ox,
      z: p.z,
      halfX: p.halfX,
      halfZ: p.halfZ,
      radius: Math.hypot(p.halfX, p.halfZ),
      height: p.height || 1.2
    });
  }
  return out;
}

/**
 * Async Three.js loader & placer for all M2 Brooklyn props.
 * Bypasses cleanly when `enabled` is false (`?renderer=procedural`).
 */
export function createBrooklynPropsGlbPlacer({
  THREE = null,
  parent = null,
  assetLoader = null,
  enabled = true,
  parallelOffsetX = 0,
  isGreenpointPrimary = false,
  disposables = null
} = {}) {
  if (!enabled || !THREE || !parent || !assetLoader) {
    return {
      enabled: false,
      ready: false,
      load: async () => false,
      getPlacedCount: () => 0,
      dispose: () => 0
    };
  }

  const rootGroup = new THREE.Group();
  rootGroup.name = "brooklyn-props-glb";
  parent.add(rootGroup);

  const placed = [];
  const instancedMeshes = [];
  let disposed = false;
  let ready = false;

  const NO_SHADOW_PROPS = new Set(["bottles", "boxes", "pieDisplay", "waterTower"]);

  function collectSingleMaterialMeshes(proto) {
    const meshes = [];
    proto?.traverse?.(node => {
      if (node?.isMesh && !Array.isArray(node.material) && node.geometry) {
        meshes.push(node);
      }
    });
    return meshes;
  }

  async function load() {
    if (disposed) return false;
    await assetLoader.loadProvenance?.();
    if (disposed) return false;

    const entries = Object.entries(BROOKLYN_PROP_ASSET_IDS);
    const loaded = await Promise.all(entries.map(async ([key, assetId]) => {
      try {
        const obj = await assetLoader.loadOptionalGltf?.(assetId);
        return [key, obj];
      } catch {
        return [key, null];
      }
    }));
    if (disposed) return false;

    const protoByKey = new Map(loaded.filter(([, obj]) => Boolean(obj)));
    const allSpecs = isGreenpointPrimary
      ? BROOKLYN_EXTERIOR_PROP_PLACEMENTS.filter(p => p.street === "greenpoint")
      : [
          ...BROOKLYN_PHARMACY_PROP_PLACEMENTS.map(p => ({ ...p, street: "atlantic" })),
          ...BROOKLYN_RECORDS_PROP_PLACEMENTS.map(p => ({ ...p, street: "atlantic" })),
          ...BROOKLYN_DINER_PROP_PLACEMENTS.map(p => ({ ...p, street: "atlantic" })),
          ...BROOKLYN_EXTERIOR_PROP_PLACEMENTS
        ];

    const groupsByProp = new Map();
    for (const spec of allSpecs) {
      if (!protoByKey.has(spec.prop)) continue;
      if (!groupsByProp.has(spec.prop)) groupsByProp.set(spec.prop, []);
      groupsByProp.get(spec.prop).push(spec);
    }

    const canInstance = typeof THREE.InstancedMesh === "function" && typeof THREE.Object3D === "function";
    const dummy = canInstance ? new THREE.Object3D() : null;

    for (const [propKey, specs] of groupsByProp) {
      const proto = protoByKey.get(propKey);
      const shouldCastShadow = !NO_SHADOW_PROPS.has(propKey);
      const primMeshes = canInstance && specs.length >= 2 ? collectSingleMaterialMeshes(proto) : [];
      if (primMeshes.length >= 1 && dummy) {
        for (let mIdx = 0; mIdx < primMeshes.length; mIdx += 1) {
          const pm = primMeshes[mIdx];
          const im = new THREE.InstancedMesh(pm.geometry, pm.material, specs.length);
          im.name = primMeshes.length === 1 ? `prop-instanced-${propKey}` : `prop-instanced-${propKey}-${mIdx}`;
          im.castShadow = shouldCastShadow;
          im.receiveShadow = true;
          for (let i = 0; i < specs.length; i += 1) {
            const spec = specs[i];
            const ox = spec.street === "greenpoint" && !isGreenpointPrimary ? parallelOffsetX : 0;
            dummy.position.set(spec.x + ox, spec.y, spec.z);
            dummy.rotation.set(0, spec.yaw || 0, 0);
            const sc = Number.isFinite(spec.scale) ? spec.scale : 1;
            dummy.scale.set(sc, sc, sc);
            dummy.updateMatrix();
            im.setMatrixAt(i, dummy.matrix);
          }
          im.instanceMatrix.needsUpdate = true;
          rootGroup.add(im);
          placed.push(im);
          instancedMeshes.push(im);
        }
        continue;
      }
      for (const spec of specs) {
        const clone = proto.clone(true);
        clone.name = `prop-${spec.id}`;
        clone.traverse?.(node => {
          if (node?.isMesh) {
            node.castShadow = shouldCastShadow;
            node.receiveShadow = true;
          }
        });
        const ox = spec.street === "greenpoint" && !isGreenpointPrimary ? parallelOffsetX : 0;
        clone.position.set(spec.x + ox, spec.y, spec.z);
        clone.rotation.y = spec.yaw || 0;
        if (Number.isFinite(spec.scale) && spec.scale !== 1) {
          clone.scale.setScalar(spec.scale);
        }
        rootGroup.add(clone);
        placed.push(clone);
      }
    }
    ready = placed.length > 0;
    return ready;
  }

  function dispose() {
    if (disposed) return 0;
    disposed = true;
    const count = placed.length;
    for (const im of instancedMeshes) im?.dispose?.();
    instancedMeshes.length = 0;
    for (const obj of placed) rootGroup.remove(obj);
    placed.length = 0;
    parent.remove?.(rootGroup);
    return count;
  }

  if (Array.isArray(disposables)) {
    disposables.push({ dispose });
  }

  return {
    enabled: true,
    get ready() { return ready; },
    load,
    getPlacedCount: () => placed.length,
    getInstancedGroupCount: () => instancedMeshes.length,
    dispose
  };
}
