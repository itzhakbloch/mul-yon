// Pure, platform-neutral WorldPackage manifest validator, registry index, and
// dynamic ES-module loader. Zero DOM, WebGL, storage, or network side effects.
// Node-runnable for validators and tests.

export const WORLD_PACKAGE_VERSION = 1;
export const WORLD_PACKAGE_REALMS = Object.freeze(["era", "real-world", "fiction"]);

const PACKAGE_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SAFE_REL_SEGMENT_RE = /^[A-Za-z0-9._-]+$/;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;

const REQUIRED_MANIFEST_KEYS = [
  "version",
  "id",
  "title",
  "realm",
  "entry",
  "assetsRoot",
  "legacyWorldIds",
  "dataFiles",
  "portals",
  "budgetMb",
  "supportsProceduralFallback"
];

const OPTIONAL_MANIFEST_KEYS = new Set([
  "environment",
  "description",
  "author",
  "license",
  "spawn",
  "proceduralOnly",
  "packagePath",
  "baseDir"
]);

const KNOWN_MANIFEST_KEYS = new Set([...REQUIRED_MANIFEST_KEYS, ...OPTIONAL_MANIFEST_KEYS]);

const REQUIRED_LIFECYCLE_METHODS = Object.freeze([
  "mount",
  "update",
  "unmount",
  "dispose"
]);

const OPTIONAL_LIFECYCLE_METHODS = Object.freeze([
  "handleInteract",
  "onKeyDown",
  "getHudState",
  "getAudioControls",
  "isOverlayOpen",
  "closeOverlays"
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function isValidPackageId(value) {
  return typeof value === "string" && value.length >= 2 && value.length <= 64 && PACKAGE_ID_RE.test(value);
}

export function isSafePackageRelPath(value, { allowEmpty = false, allowDotPrefix = true, requireExt = null } = {}) {
  if (typeof value !== "string") return false;
  if (value === "") return allowEmpty;
  if (value.length > 200 || CONTROL_CHARS_RE.test(value)) return false;
  if (value.includes("\\") || value.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(value)) return false;
  if (value.includes("?") || value.includes("#")) return false;
  let normalized = value;
  if (allowDotPrefix && normalized.startsWith("./")) normalized = normalized.slice(2);
  if (!normalized) return allowEmpty;
  const segments = normalized.split("/");
  if (segments.some(seg => !seg || seg === "." || seg === ".." || !SAFE_REL_SEGMENT_RE.test(seg))) return false;
  if (requireExt && !normalized.toLowerCase().endsWith(requireExt)) return false;
  return true;
}

export function normalizePackageRelPath(value) {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\\/g, "/").replace(/^(?:\.\/)+/, "").replace(/^\/+/, "");
}

function normalizeDataFileRef(entry) {
  if (typeof entry === "string") return entry.trim();
  if (isPlainObject(entry) && typeof entry.path === "string") return entry.path.trim();
  return "";
}

/**
 * Validate a declarative `world.json` package manifest.
 */
export function validateWorldPackageManifest(manifest) {
  const errors = [];
  if (!isPlainObject(manifest)) {
    return { ok: false, errors: ["world.json: expected a plain object"] };
  }

  for (const key of Object.keys(manifest)) {
    if (!KNOWN_MANIFEST_KEYS.has(key)) {
      errors.push(`world.json.${key}: unknown field`);
    }
  }
  for (const key of REQUIRED_MANIFEST_KEYS) {
    if (!(key in manifest)) {
      errors.push(`world.json.${key}: missing required field`);
    }
  }

  if (manifest.version !== WORLD_PACKAGE_VERSION) {
    errors.push(`world.json.version: expected ${WORLD_PACKAGE_VERSION}`);
  }
  if (!isValidPackageId(manifest.id)) {
    errors.push("world.json.id: expected lowercase kebab-case slug (2-64 chars)");
  }
  if (typeof manifest.title !== "string" || manifest.title.trim().length < 2 || manifest.title.length > 100 || CONTROL_CHARS_RE.test(manifest.title)) {
    errors.push("world.json.title: expected 2-100 printable characters");
  }
  if (!WORLD_PACKAGE_REALMS.includes(manifest.realm)) {
    errors.push(`world.json.realm: expected one of ${WORLD_PACKAGE_REALMS.join(", ")}`);
  }
  if (!isSafePackageRelPath(manifest.entry, { allowEmpty: false, requireExt: ".js" })) {
    errors.push("world.json.entry: expected safe relative .js module path");
  }
  if (!isSafePackageRelPath(manifest.assetsRoot, { allowEmpty: true })) {
    errors.push("world.json.assetsRoot: expected safe relative directory path or empty string");
  }

  if (!Array.isArray(manifest.legacyWorldIds)) {
    errors.push("world.json.legacyWorldIds: expected an array of strings");
  } else {
    const seen = new Set();
    manifest.legacyWorldIds.forEach((legacyId, idx) => {
      if (typeof legacyId !== "string" || legacyId.trim().length === 0 || legacyId.length > 120 || CONTROL_CHARS_RE.test(legacyId)) {
        errors.push(`world.json.legacyWorldIds[${idx}]: expected non-empty string`);
      } else if (seen.has(legacyId)) {
        errors.push(`world.json.legacyWorldIds[${idx}]: duplicate id "${legacyId}"`);
      } else {
        seen.add(legacyId);
      }
    });
  }

  if (!Array.isArray(manifest.dataFiles)) {
    errors.push("world.json.dataFiles: expected an array");
  } else {
    manifest.dataFiles.forEach((entry, idx) => {
      if (typeof entry === "string") {
        // Allow world-root relative JSON paths (e.g. "../../era/...") OR package-local JSON paths.
        const trimmed = entry.trim();
        if (!trimmed || trimmed.includes("\\") || trimmed.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(trimmed) || !trimmed.toLowerCase().endsWith(".json")) {
          errors.push(`world.json.dataFiles[${idx}]: expected safe relative .json path`);
        }
      } else if (isPlainObject(entry)) {
        if (typeof entry.id !== "string" || !entry.id.trim()) {
          errors.push(`world.json.dataFiles[${idx}].id: expected non-empty string`);
        }
        const p = typeof entry.path === "string" ? entry.path.trim() : "";
        if (!p || p.includes("\\") || p.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(p) || !p.toLowerCase().endsWith(".json")) {
          errors.push(`world.json.dataFiles[${idx}].path: expected safe relative .json path`);
        }
      } else {
        errors.push(`world.json.dataFiles[${idx}]: expected string or { id, path }`);
      }
    });
  }

  if (!Array.isArray(manifest.portals)) {
    errors.push("world.json.portals: expected an array");
  } else {
    manifest.portals.forEach((portal, idx) => {
      if (!isPlainObject(portal)) {
        errors.push(`world.json.portals[${idx}]: expected plain object`);
        return;
      }
      if (typeof portal.id !== "string" || !portal.id.trim()) {
        errors.push(`world.json.portals[${idx}].id: expected non-empty string`);
      }
      const target = typeof portal.targetWorldId === "string" && portal.targetWorldId.trim()
        ? portal.targetWorldId.trim()
        : (typeof portal.targetWorld === "string" ? portal.targetWorld.trim() : "");
      if (!target) {
        errors.push(`world.json.portals[${idx}]: targetWorldId or targetWorld required`);
      }
    });
  }

  if (!isFiniteNumber(manifest.budgetMb) || manifest.budgetMb < 0 || manifest.budgetMb > 1024) {
    errors.push("world.json.budgetMb: expected finite number between 0 and 1024");
  }
  if (typeof manifest.supportsProceduralFallback !== "boolean") {
    errors.push("world.json.supportsProceduralFallback: expected boolean");
  }
  if ("environment" in manifest && (typeof manifest.environment !== "string" || !manifest.environment.trim())) {
    errors.push("world.json.environment: expected non-empty string when provided");
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Resolve a relative entry module path against its package `world.json` path.
 * E.g. ("packages/fantasy-454/world.json", "./index.js") -> "packages/fantasy-454/index.js"
 */
export function resolvePackageEntryRelativePath(packageJsonPath, entryPath) {
  const pkgNorm = normalizePackageRelPath(packageJsonPath);
  const parts = pkgNorm.split("/");
  parts.pop();
  const baseDir = parts.join("/");
  const cleanEntry = normalizePackageRelPath(entryPath);
  return baseDir ? `${baseDir}/${cleanEntry}` : cleanEntry;
}

/**
 * Build a fast, immutable lookup index from validated package descriptors:
 * [{ id, path: "packages/<id>/world.json", manifest }]
 */
export function buildWorldPackageIndex(packageEntries = []) {
  const packages = [];
  const byId = new Map();
  const byLegacyId = new Map();
  const byDataFile = new Map();
  const byEnvironment = new Map();

  for (const raw of Array.isArray(packageEntries) ? packageEntries : []) {
    const manifest = isPlainObject(raw?.manifest) ? raw.manifest : (isPlainObject(raw) ? raw : null);
    if (!manifest) continue;
    const validation = validateWorldPackageManifest(manifest);
    if (!validation.ok) continue;

    const packagePath = normalizePackageRelPath(
      raw?.path || manifest.packagePath || `packages/${manifest.id}/world.json`
    );
    const entryRelPath = resolvePackageEntryRelativePath(packagePath, manifest.entry);
    const packageDir = packagePath.includes("/") ? packagePath.slice(0, packagePath.lastIndexOf("/")) : "";

    const record = Object.freeze({
      id: manifest.id,
      title: manifest.title,
      realm: manifest.realm,
      environment: manifest.environment || null,
      packagePath,
      packageDir,
      entry: manifest.entry,
      entryRelPath,
      assetsRoot: manifest.assetsRoot || "",
      legacyWorldIds: Object.freeze([...manifest.legacyWorldIds]),
      dataFiles: Object.freeze([...manifest.dataFiles]),
      portals: Object.freeze([...manifest.portals]),
      budgetMb: manifest.budgetMb,
      supportsProceduralFallback: manifest.supportsProceduralFallback,
      proceduralOnly: manifest.proceduralOnly === true,
      spawn: isPlainObject(manifest.spawn) ? manifest.spawn : null,
      description: typeof manifest.description === "string" ? manifest.description : ""
    });

    packages.push(record);
    byId.set(record.id, record);
    byId.set(record.packagePath, record);
    for (const legacyId of record.legacyWorldIds) {
      byLegacyId.set(legacyId, record);
      const tail = legacyId.includes(":") ? legacyId.split(":").pop() : null;
      if (tail && !byLegacyId.has(tail)) byLegacyId.set(tail, record);
    }
    for (const df of record.dataFiles) {
      const ref = normalizePackageRelPath(normalizeDataFileRef(df));
      if (ref) byDataFile.set(ref, record);
    }
    if (record.environment && !byEnvironment.has(record.environment)) {
      byEnvironment.set(record.environment, record);
    }
  }

  return Object.freeze({
    packages: Object.freeze(packages),
    byId,
    byLegacyId,
    byDataFile,
    byEnvironment,
    listWorldIds() {
      const ids = new Set();
      for (const pkg of packages) {
        ids.add(pkg.id);
        for (const legacyId of pkg.legacyWorldIds) ids.add(legacyId);
      }
      return [...ids];
    },
    getRenderableWorldIds() {
      const ids = new Set();
      for (const pkg of packages) {
        ids.add(pkg.id);
        ids.add(pkg.packagePath);
        for (const legacyId of pkg.legacyWorldIds) {
          ids.add(legacyId);
          const tail = legacyId.includes(":") ? legacyId.split(":").pop() : null;
          if (tail) ids.add(tail);
        }
        for (const df of pkg.dataFiles) {
          const ref = normalizePackageRelPath(normalizeDataFileRef(df));
          if (ref) ids.add(ref);
        }
      }
      return ids;
    },
    getPackageById(idOrPath) {
      if (typeof idOrPath !== "string") return null;
      const clean = idOrPath.trim();
      if (!clean) return null;
      return byId.get(clean)
        ?? byId.get(normalizePackageRelPath(clean))
        ?? byLegacyId.get(clean)
        ?? null;
    }
  });
}

/**
 * Resolve a world data document or reference string to its owning WorldPackage.
 */
export function resolvePackageForWorld(index, dataOrRef) {
  if (!index || !Array.isArray(index.packages)) return null;

  if (typeof dataOrRef === "string") {
    const clean = dataOrRef.trim();
    if (!clean) return null;
    const norm = normalizePackageRelPath(clean).replace(/^worlds\//i, "");
    return index.byId?.get(clean)
      ?? index.byId?.get(norm)
      ?? index.byLegacyId?.get(clean)
      ?? index.byDataFile?.get(norm)
      ?? null;
  }

  if (!isPlainObject(dataOrRef)) return null;

  const candidates = [
    dataOrRef.packageId,
    dataOrRef.id,
    dataOrRef.worldId
  ].filter(v => typeof v === "string" && v.trim());

  for (const key of candidates) {
    const hit = index.byId?.get(key) ?? index.byLegacyId?.get(key);
    if (hit) return hit;
  }

  if (typeof dataOrRef.environment === "string" && index.byEnvironment?.has(dataOrRef.environment)) {
    return index.byEnvironment.get(dataOrRef.environment);
  }

  if (dataOrRef.street && Array.isArray(dataOrRef.buildings)) {
    return index.byId?.get("brooklyn-1984") ?? null;
  }

  return null;
}

/**
 * Validate the object returned by `createWorldPackage(ctx)`.
 */
export function validateWorldPackageInstance(instance) {
  const errors = [];
  if (!isPlainObject(instance)) {
    return { ok: false, errors: ["WorldPackage instance must be a plain object"] };
  }
  for (const method of REQUIRED_LIFECYCLE_METHODS) {
    if (typeof instance[method] !== "function") {
      errors.push(`WorldPackage instance missing required method: ${method}()`);
    }
  }
  for (const method of OPTIONAL_LIFECYCLE_METHODS) {
    if (method in instance && instance[method] !== undefined && typeof instance[method] !== "function") {
      errors.push(`WorldPackage instance optional hook ${method} must be a function`);
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Dynamically import a world package's ES module entry relative to `baseURI`
 * (or via injected `importImpl` for Node unit tests).
 */
export async function loadWorldPackageModule(pkgRecord, { baseURI = "", importImpl = null } = {}) {
  if (!pkgRecord || !pkgRecord.entryRelPath) {
    throw new Error("loadWorldPackageModule: valid package record with entryRelPath is required");
  }
  const entryPath = normalizePackageRelPath(pkgRecord.entryRelPath);
  if (entryPath.includes("..") || entryPath.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(entryPath)) {
    throw new Error(`loadWorldPackageModule: unsafe entry path "${entryPath}"`);
  }

  let specifier;
  if (baseURI) {
    const worldsBase = baseURI.endsWith("/") ? `${baseURI}worlds/` : `${baseURI}/worlds/`;
    specifier = new URL(entryPath, worldsBase).href;
  } else {
    specifier = `../../../worlds/${entryPath}`;
  }

  const mod = typeof importImpl === "function"
    ? await importImpl(specifier, pkgRecord)
    : await import(specifier);

  if (!mod || typeof mod.createWorldPackage !== "function") {
    throw new Error(`World package "${pkgRecord.id}" entry "${pkgRecord.entry}" must export createWorldPackage(ctx).`);
  }
  return mod;
}
