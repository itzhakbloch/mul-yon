// Reusable Smart Object schema v1 loader, world-transform helpers, and anchor
// lookup for unified Brooklyn building GLBs (exported from headless Blender 5.3).
//
// Smart Object schema v1:
//   Root node userData:
//     { smartSchema: 1, buildingId: "<id>", seamlessWalkIn: true }
//   Collider Empties (`col_*`, glTF local Y-up metres, rotation 0, scale 1):
//     { smartSchema: 1, role: "collider", shape: "box", size: [sx, sy, sz],
//       tag: "wall" | "counter" | "shelf" | "ceiling",
//       blocksCamera: boolean, blocksPlayer: boolean }
//   Anchor Empties (`anchor_*`):
//     { smartSchema: 1, role: "anchor", kind: string, interactable: boolean,
//       radius: number, facing?: [fx, 0, fz], zoneId?, width?, cue?, action?,
//       storefrontId?, prompt?, clipHint?, altClipHint?, pooled?,
//       lightColor?, lightIntensity?, lightDistance?, lightDecay? }
//
// Pure & Node-testable: zero DOM, zero Three.js import, zero external URLs,
// zero Hebrew, zero innerHTML.

export const SMART_OBJECT_SCHEMA_VERSION = 1;

const ANCHOR_EXTRA_KEYS = [
  "zoneId",
  "width",
  "height",
  "cue",
  "action",
  "storefrontId",
  "prompt",
  "clipHint",
  "altClipHint",
  "pooled",
  "lightColor",
  "lightIntensity",
  "lightDistance",
  "lightDecay"
];

const _anchorScratch = {
  worldPosition: [0, 0, 0],
  worldFacing: null
};

function isFiniteNum(v) {
  return typeof v === "number" && Number.isFinite(v);
}

function isVec3(arr) {
  return Array.isArray(arr) && arr.length >= 3 && isFiniteNum(arr[0]) && isFiniteNum(arr[1]) && isFiniteNum(arr[2]);
}

function normalizeFacingXZ(arr) {
  if (!Array.isArray(arr) || arr.length < 3) return null;
  const fx = arr[0];
  const fz = arr[2];
  if (!isFiniteNum(fx) || !isFiniteNum(fz)) return null;
  const len = Math.hypot(fx, fz);
  if (len < 1e-8) return null;
  return [fx / len, 0, fz / len];
}

function readNodePos(node) {
  const p = node?.position;
  if (Array.isArray(p) && p.length >= 3) {
    return [isFiniteNum(p[0]) ? p[0] : 0, isFiniteNum(p[1]) ? p[1] : 0, isFiniteNum(p[2]) ? p[2] : 0];
  }
  if (p && typeof p === "object") {
    return [isFiniteNum(p.x) ? p.x : 0, isFiniteNum(p.y) ? p.y : 0, isFiniteNum(p.z) ? p.z : 0];
  }
  return [0, 0, 0];
}

function findSmartRoot(root) {
  if (!root || typeof root !== "object") return null;
  const queue = [root];
  while (queue.length > 0) {
    const node = queue.shift();
    if (!node || typeof node !== "object") continue;
    const ud = node.userData;
    if (ud && ud.smartSchema === SMART_OBJECT_SCHEMA_VERSION && typeof ud.buildingId === "string" && ud.buildingId.length > 0) {
      return node;
    }
    if (Array.isArray(node.children)) {
      for (const child of node.children) queue.push(child);
    }
  }
  return null;
}

function resolvePlacement(placement) {
  const pos = placement?.position;
  const px = Array.isArray(pos) ? (isFiniteNum(pos[0]) ? pos[0] : 0) : (isFiniteNum(pos?.x) ? pos.x : 0);
  const py = Array.isArray(pos) ? (isFiniteNum(pos[1]) ? pos[1] : 0) : (isFiniteNum(pos?.y) ? pos.y : 0);
  const pz = Array.isArray(pos) ? (isFiniteNum(pos[2]) ? pos[2] : 0) : (isFiniteNum(pos?.z) ? pos.z : 0);
  const yaw = isFiniteNum(placement?.yaw) ? placement.yaw : 0;
  const scale = isFiniteNum(placement?.scale) && placement.scale > 0 ? placement.scale : 1;
  return { px, py, pz, yaw, scale, cos: Math.cos(yaw), sin: Math.sin(yaw) };
}

/** Extract validated Smart Object v1 colliders and anchors from a glTF/Object3D root. */
export function extractSmartObjects(root) {
  const colliders = [];
  const anchors = [];
  const byId = new Map();
  const byRole = { collider: colliders, anchor: anchors };
  const smartRoot = findSmartRoot(root);
  if (!smartRoot) {
    return {
      schemaVersion: null,
      buildingId: null,
      seamlessWalkIn: false,
      colliders,
      anchors,
      byId,
      byRole
    };
  }

  const rootUd = smartRoot.userData || {};
  const stack = [];
  if (Array.isArray(smartRoot.children)) {
    for (const child of smartRoot.children) stack.push({ node: child, ox: 0, oy: 0, oz: 0 });
  }

  while (stack.length > 0) {
    const { node, ox, oy, oz } = stack.shift();
    if (!node || typeof node !== "object") continue;
    const lp = readNodePos(node);
    const lx = ox + lp[0];
    const ly = oy + lp[1];
    const lz = oz + lp[2];
    const ud = node.userData;
    const id = typeof node.name === "string" && node.name.length > 0 ? node.name : null;

    if (id && ud && ud.smartSchema === SMART_OBJECT_SCHEMA_VERSION) {
      if (ud.role === "collider" && ud.shape === "box" && isVec3(ud.size)) {
        const sx = ud.size[0];
        const sy = ud.size[1];
        const sz = ud.size[2];
        if (sx > 0 && sy > 0 && sz > 0) {
          const rec = {
            id,
            role: "collider",
            shape: "box",
            tag: typeof ud.tag === "string" ? ud.tag : "solid",
            position: [lx, ly, lz],
            size: [sx, sy, sz],
            blocksCamera: Boolean(ud.blocksCamera),
            blocksPlayer: ud.blocksPlayer !== false
          };
          colliders.push(rec);
          byId.set(id, rec);
        }
      } else if (ud.role === "anchor" && typeof ud.kind === "string" && ud.kind.length > 0) {
        const radius = isFiniteNum(ud.radius) && ud.radius >= 0 ? ud.radius : 1.0;
        const rec = {
          id,
          role: "anchor",
          kind: ud.kind,
          position: [lx, ly, lz],
          facing: normalizeFacingXZ(ud.facing),
          interactable: Boolean(ud.interactable),
          radius
        };
        for (const key of ANCHOR_EXTRA_KEYS) {
          if (Object.prototype.hasOwnProperty.call(ud, key) && ud[key] !== undefined) {
            rec[key] = Array.isArray(ud[key]) ? ud[key].slice() : ud[key];
          }
        }
        anchors.push(rec);
        byId.set(id, rec);
      }
    }

    if (Array.isArray(node.children)) {
      for (const child of node.children) stack.push({ node: child, ox: lx, oy: ly, oz: lz });
    }
  }

  return {
    schemaVersion: SMART_OBJECT_SCHEMA_VERSION,
    buildingId: rootUd.buildingId,
    seamlessWalkIn: Boolean(rootUd.seamlessWalkIn),
    colliders,
    anchors,
    byId,
    byRole
  };
}

/** Transform local Smart Object colliders into world-space AABB/box specs. */
export function buildSmartColliderSpecs(smartObjects, placement = null) {
  const list = smartObjects?.colliders;
  if (!Array.isArray(list) || list.length === 0) return [];
  const { px, py, pz, yaw, scale, cos, sin } = resolvePlacement(placement);
  const absCos = Math.abs(cos);
  const absSin = Math.abs(sin);
  const specs = [];
  for (const col of list) {
    if (!col || col.shape !== "box" || !isVec3(col.position) || !isVec3(col.size)) continue;
    const lx = col.position[0] * scale;
    const ly = col.position[1] * scale;
    const lz = col.position[2] * scale;
    const cx = px + lx * cos + lz * sin;
    const cy = py + ly;
    const cz = pz - lx * sin + lz * cos;
    const sx = col.size[0] * scale;
    const sy = col.size[1] * scale;
    const sz = col.size[2] * scale;
    const hx = (sx * absCos + sz * absSin) * 0.5;
    const hy = sy * 0.5;
    const hz = (sx * absSin + sz * absCos) * 0.5;
    specs.push({
      id: col.id,
      tag: col.tag || "solid",
      shape: "box",
      center: [cx, cy, cz],
      size: [hx * 2, sy, hz * 2],
      halfExtents: [hx, hy, hz],
      yaw,
      blocksCamera: Boolean(col.blocksCamera),
      blocksPlayer: col.blocksPlayer !== false,
      aabb: {
        minX: cx - hx,
        maxX: cx + hx,
        minY: cy - hy,
        maxY: cy + hy,
        minZ: cz - hz,
        maxZ: cz + hz
      }
    });
  }
  return specs;
}

/** Derive outer and inner room bounds for seamless camera clamping and zone cues. */
export function buildSmartRoomBounds(smartObjects, placement = null, { fallbackFloorY = 0.19, fallbackCeilingY = 3.3 } = {}) {
  const specs = buildSmartColliderSpecs(smartObjects, placement);
  const walls = specs.filter(s => s.tag === "wall" && s.blocksPlayer);
  if (walls.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const w of walls) {
    if (w.aabb.minX < minX) minX = w.aabb.minX;
    if (w.aabb.maxX > maxX) maxX = w.aabb.maxX;
    if (w.aabb.minZ < minZ) minZ = w.aabb.minZ;
    if (w.aabb.maxZ > maxZ) maxZ = w.aabb.maxZ;
  }
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  let innerMinX = minX;
  let innerMaxX = maxX;
  let innerMinZ = minZ;
  let innerMaxZ = maxZ;
  for (const w of walls) {
    const spanX = w.aabb.maxX - w.aabb.minX;
    const spanZ = w.aabb.maxZ - w.aabb.minZ;
    if (spanZ > spanX) {
      if (w.center[0] < cx && w.aabb.maxX > innerMinX) innerMinX = w.aabb.maxX;
      if (w.center[0] > cx && w.aabb.minX < innerMaxX) innerMaxX = w.aabb.minX;
    } else {
      if (w.center[2] < cz && w.aabb.maxZ > innerMinZ) innerMinZ = w.aabb.maxZ;
      if (w.center[2] > cz && w.aabb.minZ < innerMaxZ) innerMaxZ = w.aabb.minZ;
    }
  }
  const ceiling = specs.find(s => s.tag === "ceiling");
  const py = isFiniteNum(placement?.position?.[1]) ? placement.position[1] : 0;
  const doorAnchor = Array.isArray(smartObjects?.anchors)
    ? smartObjects.anchors.find(a => a.kind === "door-entry")
    : null;
  const floorY = doorAnchor ? py + doorAnchor.position[1] : py + fallbackFloorY;
  const ceilingY = ceiling ? ceiling.aabb.minY : py + fallbackCeilingY;
  return {
    buildingId: smartObjects.buildingId || null,
    minX,
    maxX,
    minZ,
    maxZ,
    innerMinX,
    innerMaxX,
    innerMinZ,
    innerMaxZ,
    floorY,
    ceilingY
  };
}

/** Transform one anchor into world space. Writes into `out` when supplied. */
export function transformSmartAnchor(anchor, placement = null, out = null) {
  const { px, py, pz, scale, cos, sin } = resolvePlacement(placement);
  const lx = (anchor?.position?.[0] ?? 0) * scale;
  const ly = (anchor?.position?.[1] ?? 0) * scale;
  const lz = (anchor?.position?.[2] ?? 0) * scale;
  const target = out || { worldPosition: [0, 0, 0], worldFacing: null };
  target.worldPosition[0] = px + lx * cos + lz * sin;
  target.worldPosition[1] = py + ly;
  target.worldPosition[2] = pz - lx * sin + lz * cos;
  if (Array.isArray(anchor?.facing) && anchor.facing.length >= 3) {
    const fx = anchor.facing[0];
    const fz = anchor.facing[2];
    const rfx = fx * cos + fz * sin;
    const rfz = -fx * sin + fz * cos;
    const len = Math.hypot(rfx, rfz);
    if (len >= 1e-8) {
      if (Array.isArray(target.worldFacing)) {
        target.worldFacing[0] = rfx / len;
        target.worldFacing[1] = 0;
        target.worldFacing[2] = rfz / len;
      } else {
        target.worldFacing = [rfx / len, 0, rfz / len];
      }
    } else {
      target.worldFacing = null;
    }
  } else {
    target.worldFacing = null;
  }
  return target;
}

/** Return true when (x, z) sits inside a building's interior room bounds. */
export function isPointInsideSmartRoom(pos, roomBounds, margin = 0) {
  if (!pos || !roomBounds) return false;
  const qx = Array.isArray(pos) ? pos[0] : pos.x;
  const qz = Array.isArray(pos) ? (pos.length >= 3 ? pos[2] : pos[1]) : pos.z;
  if (!isFiniteNum(qx) || !isFiniteNum(qz)) return false;
  const minX = isFiniteNum(roomBounds.innerMinX) ? roomBounds.innerMinX : roomBounds.minX;
  const maxX = isFiniteNum(roomBounds.innerMaxX) ? roomBounds.innerMaxX : roomBounds.maxX;
  const minZ = isFiniteNum(roomBounds.innerMinZ) ? roomBounds.innerMinZ : roomBounds.minZ;
  const maxZ = isFiniteNum(roomBounds.innerMaxZ) ? roomBounds.innerMaxZ : roomBounds.maxZ;
  if (!isFiniteNum(minX) || !isFiniteNum(maxX) || !isFiniteNum(minZ) || !isFiniteNum(maxZ)) return false;
  const m = isFiniteNum(margin) ? margin : 0;
  return qx >= minX - m && qx <= maxX + m && qz >= minZ - m && qz <= maxZ + m;
}

/** Deterministic nearest Smart Object anchor lookup with tie-breaking by id. */
export function findNearestSmartAnchor(
  smartObjects,
  pos,
  {
    radius = null,
    kind = null,
    interactableOnly = false,
    placement = null,
    use3D = false,
    roomBounds = null,
    requireInsideForInterior = true,
    roomMargin = 0.05
  } = {}
) {
  const list = smartObjects?.anchors;
  if (!Array.isArray(list) || list.length === 0 || !pos) return null;
  const qx = Array.isArray(pos) ? pos[0] : pos.x;
  const qy = Array.isArray(pos) ? pos[1] : (isFiniteNum(pos.y) ? pos.y : 0);
  const qz = Array.isArray(pos) ? (pos.length >= 3 ? pos[2] : pos[1]) : pos.z;
  if (!isFiniteNum(qx) || !isFiniteNum(qz)) return null;

  const hasRoomBounds = Boolean(roomBounds && (isFiniteNum(roomBounds.innerMinX) || isFiniteNum(roomBounds.minX)));
  const insideRoom = hasRoomBounds ? isPointInsideSmartRoom(pos, roomBounds, roomMargin) : false;

  let best = null;
  let bestDist = Infinity;
  let bestWx = 0;
  let bestWy = 0;
  let bestWz = 0;
  let bestFacing = null;

  for (const anchor of list) {
    if (!anchor) continue;
    if (interactableOnly && !anchor.interactable) continue;
    if (kind && anchor.kind !== kind) continue;
    // Interior-only anchors (jukebox, turntable, shelves, arcade, mirror, browse, etc.)
    // must never leak through solid walls into sidewalks or mid-block alleys.
    if (requireInsideForInterior && hasRoomBounds && anchor.kind !== "door-entry" && !insideRoom) {
      continue;
    }
    const maxR = isFiniteNum(radius) ? radius : (isFiniteNum(anchor.radius) ? anchor.radius : Infinity);
    transformSmartAnchor(anchor, placement, _anchorScratch);
    const wx = _anchorScratch.worldPosition[0];
    const wy = _anchorScratch.worldPosition[1];
    const wz = _anchorScratch.worldPosition[2];
    if (anchor.kind === "door-entry" && hasRoomBounds) {
      // Keep doorway prompts on the street-facing apron only (not rear walls/alleys).
      const fx = _anchorScratch.worldFacing ? _anchorScratch.worldFacing[0] : 0;
      const fz = _anchorScratch.worldFacing ? _anchorScratch.worldFacing[2] : 0;
      if (fx !== 0 || fz !== 0) {
        const dot = (qx - wx) * fx + (qz - wz) * fz;
        if (dot < -0.35) continue;
      }
    }
    const dist = use3D ? Math.hypot(qx - wx, qy - wy, qz - wz) : Math.hypot(qx - wx, qz - wz);
    if (dist > maxR) continue;
    if (dist < bestDist - 1e-9 || (Math.abs(dist - bestDist) <= 1e-9 && best && anchor.id < best.id)) {
      best = anchor;
      bestDist = dist;
      bestWx = wx;
      bestWy = wy;
      bestWz = wz;
      bestFacing = _anchorScratch.worldFacing ? _anchorScratch.worldFacing.slice() : null;
    }
  }
  if (!best) return null;
  return {
    ...best,
    worldPosition: [bestWx, bestWy, bestWz],
    worldFacing: bestFacing,
    distance: bestDist
  };
}

/** Idempotent reference cleanup (never touches shared GLB GPU resources). */
export function disposeSmartObjects(smartObjects) {
  if (!smartObjects || typeof smartObjects !== "object") return;
  if (Array.isArray(smartObjects.colliders)) smartObjects.colliders.length = 0;
  if (Array.isArray(smartObjects.anchors)) smartObjects.anchors.length = 0;
  if (smartObjects.byId instanceof Map) smartObjects.byId.clear();
  smartObjects.buildingId = null;
  smartObjects.seamlessWalkIn = false;
  smartObjects.schemaVersion = null;
}
