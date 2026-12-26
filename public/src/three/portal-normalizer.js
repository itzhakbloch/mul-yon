// Pure portal schema normalizer, Stage 2A expansion allowlist, and travel target resolver.
// Zero DOM, WebGL, Three.js, storage, or network dependencies (Node-runnable).

export const PORTAL_NORMALIZER_VERSION = 1;
export const UNSUPPORTED_WORLD_TOAST = "Coming soon — world not yet enabled in 3D renderer";

export const RENDERABLE_EXPANSION_WORLD_IDS = Object.freeze(new Set([
  "real-world:ocean:harbor-reef-dive",
  "real-world:space:solar-orbit"
]));

export const RENDERABLE_EXPANSION_WORLD_PATHS = Object.freeze(new Set([
  "real-world/ocean/harbor-reef-dive.json",
  "real-world/space/solar-orbit.json"
]));

const RENDERABLE_SHORT_IDS = Object.freeze(new Set([
  "harbor-reef-dive",
  "solar-orbit"
]));

// Dynamic package IDs registered at runtime from `public/worlds/registry.json`.
// Allows any drop-in WorldPackage folder to become renderable with zero edits here.
const dynamicRenderableWorldIds = new Set();

export function registerRenderableWorldPackages(packages = []) {
  dynamicRenderableWorldIds.clear();
  for (const pkg of Array.isArray(packages) ? packages : []) {
    if (!pkg || typeof pkg !== "object") continue;
    if (typeof pkg.id === "string" && pkg.id.trim()) dynamicRenderableWorldIds.add(pkg.id.trim());
    if (typeof pkg.packagePath === "string" && pkg.packagePath.trim()) {
      dynamicRenderableWorldIds.add(normalizeWorldPath(pkg.packagePath));
    }
    if (Array.isArray(pkg.legacyWorldIds)) {
      for (const legacyId of pkg.legacyWorldIds) {
        if (typeof legacyId === "string" && legacyId.trim()) {
          dynamicRenderableWorldIds.add(legacyId.trim());
          const tail = legacyId.includes(":") ? legacyId.split(":").pop() : null;
          if (tail) dynamicRenderableWorldIds.add(tail);
        }
      }
    }
    if (Array.isArray(pkg.dataFiles)) {
      for (const df of pkg.dataFiles) {
        const ref = typeof df === "string" ? df : (typeof df?.path === "string" ? df.path : "");
        if (ref) dynamicRenderableWorldIds.add(normalizeWorldPath(ref));
      }
    }
  }
  return dynamicRenderableWorldIds.size;
}

const EXPANSION_ID_PATTERN = /:(?:ocean|deep-sea|space):/i;
const EXPANSION_PATH_PATTERN = /(?:^|\/)(?:ocean|deep-sea|space)\//i;
const EXPANSION_ENV_SET = new Set(["ocean", "space"]);
const KNOWN_GATED_SHORT_IDS = new Set([
  "coral-atoll-lagoon",
  "abyssal-trench",
  "sunken-arch-sanctuary",
  "lunar-base",
  "mars-jezero-outpost",
  "kepler-outpost",
  "saturn-ring-station",
  "europa-ice-citadel",
  "amber-nebula-relay"
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function numberOr(value, fallback) {
  return isFiniteNumber(value) ? value : fallback;
}

/**
 * Normalize a relative world JSON path by stripping leading slashes, `./`, and `worlds/`.
 */
export function normalizeWorldPath(input) {
  if (typeof input !== "string") return "";
  return input
    .trim()
    .replace(/\\/g, "/")
    .replace(/^(?:\.\/)+/, "")
    .replace(/^\/+/, "")
    .replace(/^worlds\//i, "");
}

/**
 * True when the world object or reference belongs to an ocean, deep-sea, or space expansion.
 */
export function isExpansionWorld(input) {
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return false;
    if (EXPANSION_ID_PATTERN.test(trimmed)) return true;
    const normalizedPath = normalizeWorldPath(trimmed);
    if (EXPANSION_PATH_PATTERN.test(normalizedPath)) return true;
    return RENDERABLE_SHORT_IDS.has(trimmed) || KNOWN_GATED_SHORT_IDS.has(trimmed);
  }
  if (!isPlainObject(input)) return false;
  if (typeof input.environment === "string" && EXPANSION_ENV_SET.has(input.environment.toLowerCase())) {
    return true;
  }
  const worldId = typeof input.worldId === "string" ? input.worldId.trim() : "";
  if (worldId && EXPANSION_ID_PATTERN.test(worldId)) return true;
  const path = normalizeWorldPath(input.path ?? "");
  if (path && EXPANSION_PATH_PATTERN.test(path)) return true;
  const id = typeof input.id === "string" ? input.id.trim() : "";
  return Boolean(id && (RENDERABLE_SHORT_IDS.has(id) || KNOWN_GATED_SHORT_IDS.has(id)));
}

/**
 * Strict Stage 2A allowlist: only harbor-reef-dive and solar-orbit are enabled in Three.js.
 */
export function isRenderableExpansionWorld(input, options = null) {
  const pkgSet = options?.packages ? new Set(
    (Array.isArray(options.packages) ? options.packages : []).flatMap(p => [
      p?.id,
      p?.packagePath ? normalizeWorldPath(p.packagePath) : null,
      ...(Array.isArray(p?.legacyWorldIds) ? p.legacyWorldIds : []),
      ...(Array.isArray(p?.dataFiles) ? p.dataFiles.map(df => normalizeWorldPath(typeof df === "string" ? df : (df?.path || ""))) : [])
    ].filter(Boolean))
  ) : dynamicRenderableWorldIds;

  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return false;
    if (RENDERABLE_EXPANSION_WORLD_IDS.has(trimmed)) return true;
    if (RENDERABLE_SHORT_IDS.has(trimmed)) return true;
    const norm = normalizeWorldPath(trimmed);
    if (RENDERABLE_EXPANSION_WORLD_PATHS.has(norm)) return true;
    if (pkgSet.has(trimmed) || pkgSet.has(norm)) return true;
    return false;
  }
  if (!isPlainObject(input)) return false;
  const worldId = typeof input.worldId === "string" ? input.worldId.trim() : "";
  if (worldId && (RENDERABLE_EXPANSION_WORLD_IDS.has(worldId) || pkgSet.has(worldId))) return true;
  const path = normalizeWorldPath(input.path ?? "");
  if (path && (RENDERABLE_EXPANSION_WORLD_PATHS.has(path) || pkgSet.has(path))) return true;
  const id = typeof input.id === "string" ? input.id.trim() : "";
  if (id && (RENDERABLE_SHORT_IDS.has(id) || pkgSet.has(id))) return true;
  return false;
}

function inferRealmFromWorldId(worldId) {
  if (typeof worldId !== "string") return null;
  const trimmed = worldId.trim();
  if (trimmed.startsWith("era:")) return "era";
  if (trimmed.startsWith("real-world:")) return "real-world";
  if (trimmed.startsWith("fiction:")) return "fiction";
  return null;
}

function inferRealmFromPath(path) {
  const normalized = normalizeWorldPath(path);
  if (normalized.startsWith("era/")) return "era";
  if (normalized.startsWith("real-world/")) return "real-world";
  if (normalized.startsWith("fiction/")) return "fiction";
  return null;
}

/**
 * Normalize either a Brooklyn street portal (`targetWorld`, 2D `[x, z]`)
 * or an expansion portal (`targetWorldId`, 3D `[x, y, z]`, `realmGate`).
 */
export function normalizePortalEntry(raw, options = {}) {
  const errors = [];
  if (!isPlainObject(raw)) {
    return { ok: false, errors: ["portal: expected a plain object"], portal: null };
  }
  const sourceRealmType = typeof options.sourceRealmType === "string" && options.sourceRealmType
    ? options.sourceRealmType
    : null;
  const targetRealmTypes = isPlainObject(options.targetRealmTypes) ? options.targetRealmTypes : {};

  const id = typeof raw.id === "string" && raw.id.trim().length > 0 ? raw.id.trim() : "";
  if (!id) errors.push("portal.id: required non-empty string");

  const label = typeof raw.label === "string" && raw.label.trim().length > 0
    ? raw.label.trim()
    : (id || "Portal");

  const hasTargetWorld = typeof raw.targetWorld === "string" && raw.targetWorld.trim().length > 0;
  const hasTargetWorldId = typeof raw.targetWorldId === "string" && raw.targetWorldId.trim().length > 0;
  // Already-normalized portals (from an adapter's triggerPortal) carry
  // targetRef instead of the raw target fields; accept them for round-tripping.
  const carriedTargetRef = typeof raw.targetRef === "string" ? raw.targetRef.trim() : "";
  if (!hasTargetWorld && !hasTargetWorldId && !carriedTargetRef) {
    errors.push("portal: targetWorld or targetWorldId is required");
  }

  const schema = raw.schema === "expansion" || (hasTargetWorldId && !hasTargetWorld)
    ? "expansion"
    : "brooklyn";
  const targetRef = (hasTargetWorldId ? raw.targetWorldId : raw.targetWorld)?.trim?.() ?? carriedTargetRef;

  let position3D = [0, 0, 0];
  let position2D = [0, 0];
  if (raw.position === undefined) {
    if (Array.isArray(raw.position3D) && raw.position3D.length === 3 && raw.position3D.every(isFiniteNumber)) {
      position3D = [raw.position3D[0], raw.position3D[1], raw.position3D[2]];
      position2D = [position3D[0], position3D[2]];
    } else if (Array.isArray(raw.position2D) && raw.position2D.length === 2 && raw.position2D.every(isFiniteNumber)) {
      position2D = [raw.position2D[0], raw.position2D[1]];
      position3D = [position2D[0], 0, position2D[1]];
    } else if (id !== "menu-travel") {
      errors.push("portal.position: required [x, z] or [x, y, z] array");
    }
  } else if (Array.isArray(raw.position) && raw.position.length === 2 && raw.position.every(isFiniteNumber)) {
    position2D = [raw.position[0], raw.position[1]];
    position3D = [raw.position[0], 0, raw.position[1]];
  } else if (Array.isArray(raw.position) && raw.position.length === 3 && raw.position.every(isFiniteNumber)) {
    position3D = [raw.position[0], raw.position[1], raw.position[2]];
    position2D = [raw.position[0], raw.position[2]];
  } else {
    errors.push("portal.position: expected finite [x, z] or [x, y, z] coordinates");
  }

  const direction = raw.direction === -1 || raw.direction === 1 ? raw.direction : 1;
  const width = isFiniteNumber(raw.width) && raw.width > 0 ? raw.width : 2.8;
  const height = isFiniteNumber(raw.height) && raw.height > 0 ? raw.height : 3.2;
  const radius = isFiniteNumber(raw.radius) && raw.radius > 0 ? raw.radius : Math.max(width * 0.5, 4);

  let targetSpawn = null;
  if (Array.isArray(raw.targetSpawn) && raw.targetSpawn.length === 3 && raw.targetSpawn.every(isFiniteNumber)) {
    targetSpawn = [raw.targetSpawn[0], raw.targetSpawn[1], raw.targetSpawn[2]];
  }

  const targetYaw = isFiniteNumber(raw.targetYaw) ? raw.targetYaw : undefined;
  const normalizedTargetPath = normalizeWorldPath(targetRef);
  const resolvedTargetRealm =
    (typeof raw.targetRealmType === "string" && raw.targetRealmType) ||
    targetRealmTypes[targetRef] ||
    targetRealmTypes[normalizedTargetPath] ||
    inferRealmFromWorldId(targetRef) ||
    inferRealmFromPath(normalizedTargetPath) ||
    null;

  const realmGate = Boolean(
    raw.realmGate === true ||
    (sourceRealmType && resolvedTargetRealm && resolvedTargetRealm !== sourceRealmType)
  );

  if (errors.length > 0) {
    return { ok: false, errors, portal: null };
  }

  return {
    ok: true,
    errors: [],
    portal: {
      id,
      label,
      schema,
      position3D,
      position2D,
      direction,
      width,
      height,
      radius,
      targetRef,
      targetSpawn,
      targetYaw,
      targetRealmType: resolvedTargetRealm,
      realmGate
    }
  };
}

/**
 * Normalize an array of portals, collecting errors without throwing.
 */
export function normalizePortalList(portals, options = {}) {
  if (!Array.isArray(portals)) {
    return { ok: false, errors: ["portals: expected an array"], portals: [] };
  }
  const normalized = [];
  const errors = [];
  portals.forEach((entry, index) => {
    const result = normalizePortalEntry(entry, options);
    if (result.ok) {
      normalized.push(result.portal);
    } else {
      for (const err of result.errors) errors.push(`portals[${index}]: ${err}`);
    }
  });
  return { ok: errors.length === 0, errors, portals: normalized };
}

/**
 * Resolve a world reference (alias, worldId, relative path, or short id) against
 * the registry and enforce the Stage 2A selective expansion allowlist.
 */
export function resolveTravelTarget(ref, { registry = null, registryIndex = null } = {}) {
  const raw = typeof ref === "string" ? ref.trim() : "";
  if (!raw) {
    return { status: "unknown", path: null, worldId: null, realmType: null, reason: UNSUPPORTED_WORLD_TOAST };
  }

  const aliases = isPlainObject(registry?.aliases) ? registry.aliases : {};
  const worlds = Array.isArray(registryIndex?.worlds) ? registryIndex.worlds : [];
  const packages = Array.isArray(registry?.packages) ? registry.packages : (Array.isArray(registryIndex?.packages) ? registryIndex.packages : []);
  const normalizedRawPath = normalizeWorldPath(raw);

  // 0. Direct match against registered WorldPackage descriptors (drop-in packages).
  const matchedPkg = packages.find(pkg =>
    pkg && (
      pkg.id === raw ||
      normalizeWorldPath(pkg.path || pkg.packagePath || "") === normalizedRawPath ||
      (Array.isArray(pkg.legacyWorldIds) && pkg.legacyWorldIds.includes(raw))
    )
  ) ?? null;
  if (matchedPkg) {
    const pkgPath = normalizeWorldPath(matchedPkg.path || matchedPkg.packagePath || `packages/${matchedPkg.id}/world.json`);
    return {
      status: "ok",
      path: pkgPath,
      worldId: matchedPkg.id,
      packageId: matchedPkg.id,
      realmType: matchedPkg.realm || inferRealmFromPath(pkgPath),
      reason: null
    };
  }

  // 1. Check alias map first (e.g. "mulyon", "greenpoint-1984", "fantasy-454").
  let candidatePath = null;
  let candidateWorld = null;
  if (Object.prototype.hasOwnProperty.call(aliases, raw) && typeof aliases[raw] === "string") {
    candidatePath = normalizeWorldPath(aliases[raw]);
    candidateWorld = worlds.find(entry => normalizeWorldPath(entry.path) === candidatePath) ?? null;
    if (!candidateWorld && candidatePath.startsWith("packages/")) {
      const aliasPkg = packages.find(p => normalizeWorldPath(p.path || p.packagePath || "") === candidatePath) ?? null;
      return {
        status: "ok",
        path: candidatePath,
        worldId: aliasPkg?.id || raw,
        packageId: aliasPkg?.id || raw,
        realmType: aliasPkg?.realm || null,
        reason: null
      };
    }
  }

  // 2. Match exact worldId.
  if (!candidateWorld) {
    candidateWorld = worlds.find(entry => entry.worldId === raw) ?? null;
    if (candidateWorld) candidatePath = normalizeWorldPath(candidateWorld.path);
  }

  // 3. Match normalized relative JSON path.
  if (!candidateWorld && normalizedRawPath.endsWith(".json")) {
    candidateWorld = worlds.find(entry => normalizeWorldPath(entry.path) === normalizedRawPath) ?? null;
    candidatePath = candidateWorld ? normalizeWorldPath(candidateWorld.path) : normalizedRawPath;
  }

  // 4. Match short-id tail (e.g. "lunar-base", "harbor-reef-dive", "solar-orbit").
  if (!candidateWorld) {
    candidateWorld = worlds.find(entry => {
      if (typeof entry.worldId !== "string") return false;
      return entry.worldId.endsWith(`:${raw}`);
    }) ?? null;
    if (candidateWorld) candidatePath = normalizeWorldPath(candidateWorld.path);
  }

  if (!candidateWorld && !candidatePath) {
    return { status: "unknown", path: null, worldId: null, realmType: null, reason: UNSUPPORTED_WORLD_TOAST };
  }

  // If a path was passed directly without a matching registry entry, verify it isn't unknown.
  if (!candidateWorld && worlds.length > 0) {
    const checkInput = { path: candidatePath, worldId: raw };
    if (isExpansionWorld(checkInput) && !isRenderableExpansionWorld(checkInput)) {
      return {
        status: "gated",
        path: candidatePath,
        worldId: null,
        realmType: inferRealmFromPath(candidatePath),
        reason: UNSUPPORTED_WORLD_TOAST
      };
    }
    return { status: "unknown", path: null, worldId: null, realmType: null, reason: UNSUPPORTED_WORLD_TOAST };
  }

  const resolvedPath = candidateWorld ? normalizeWorldPath(candidateWorld.path) : candidatePath;
  const resolvedWorldId = candidateWorld?.worldId ?? null;
  const resolvedRealmType = candidateWorld?.realmType ?? inferRealmFromPath(resolvedPath);
  const descriptor = { path: resolvedPath, worldId: resolvedWorldId, realmType: resolvedRealmType };

  if (isExpansionWorld(descriptor) && !isRenderableExpansionWorld(descriptor)) {
    return {
      status: "gated",
      path: resolvedPath,
      worldId: resolvedWorldId,
      realmType: resolvedRealmType,
      reason: UNSUPPORTED_WORLD_TOAST
    };
  }

  return {
    status: "ok",
    path: resolvedPath,
    worldId: resolvedWorldId,
    realmType: resolvedRealmType,
    reason: null
  };
}

/**
 * Build a clear accessible notice for cross-realm gate transitions.
 */
export function formatRealmGateNotice({ fromRealm = "", toRealm = "", targetName = "", portalLabel = "", realmGate = false } = {}) {
  const destination = (targetName || portalLabel || "destination").trim();
  const isCrossRealm = Boolean(realmGate || (fromRealm && toRealm && fromRealm !== toRealm));
  if (!isCrossRealm) {
    return `Welcome to ${destination}.`;
  }
  const verb = toRealm === "era" ? "Returning to" : "Crossing to";
  const realmSuffix = toRealm ? ` (${toRealm})` : "";
  return `Realm Gate · ${verb} ${destination}${realmSuffix}.`;
}

export function clampPortalRadius(value, fallback = 4) {
  const num = numberOr(value, fallback);
  return Math.max(1, Math.min(200, num));
}
