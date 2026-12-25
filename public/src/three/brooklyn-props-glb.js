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
  fireEscape: "brooklyn-prop-fire-escape"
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
  Object.freeze({ id: "fire-escape-s1", street: "alley", prop: "fireEscape", x: 15.8, y: 4.35, z: -0.54, yaw: Math.PI, solid: false })
]);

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
  let disposed = false;
  let ready = false;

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
          ...BROOKLYN_EXTERIOR_PROP_PLACEMENTS
        ];

    for (const spec of allSpecs) {
      const proto = protoByKey.get(spec.prop);
      if (!proto) continue;
      const clone = proto.clone(true);
      clone.name = `prop-${spec.id}`;
      const ox = spec.street === "greenpoint" && !isGreenpointPrimary ? parallelOffsetX : 0;
      clone.position.set(spec.x + ox, spec.y, spec.z);
      clone.rotation.y = spec.yaw || 0;
      if (Number.isFinite(spec.scale) && spec.scale !== 1) {
        clone.scale.setScalar(spec.scale);
      }
      rootGroup.add(clone);
      placed.push(clone);
    }
    ready = placed.length > 0;
    return ready;
  }

  function dispose() {
    if (disposed) return 0;
    disposed = true;
    const count = placed.length;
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
    dispose
  };
}
