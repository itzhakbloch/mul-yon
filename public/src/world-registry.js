// World registry, realm manifest, and portal reference validator.
// Pure and platform-neutral: no DOM, file system, storage, or network access.
// Callers load registry.json, realm manifests, and world documents as plain
// JSON; this module validates their shape, resolves world ids/paths/aliases,
// enforces explicit realmType gating, and checks portal targets.

export const WORLD_REGISTRY_VERSION = 1;
export const REALM_TYPES = Object.freeze(["real-world", "era", "fiction"]);
export const MAX_MANIFESTS = 32;
export const MAX_WORLDS_PER_MANIFEST = 64;
export const MAX_ALIASES = 64;
export const MAX_VENUES_PER_WORLD = 32;
export const MAX_BUNDLES = 16;
export const MAX_PORTALS_PER_WORLD = 16;
export const MAX_WORLD_DOCUMENTS = 128;
export const MAX_WORLD_ID_LENGTH = 120;
export const MAX_WORLD_PATH_LENGTH = 160;
export const MAX_WORLD_POSITION = 100000;

const ALIAS_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const REALM_ID_PATTERN = /^[a-z][a-z0-9-]*(?::[a-z0-9-]+)+$/;
const WORLD_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const VENUE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PATH_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const ROOT_KEYS = new Set(["version", "manifests", "packages", "aliases"]);
const OPTIONAL_ROOT_KEYS = new Set(["packages", "aliases"]);
const PACKAGE_REF_KEYS = new Set(["id", "path"]);
const MANIFEST_REF_KEYS = new Set(["realmType", "path"]);
const MANIFEST_KEYS = new Set(["version", "realmType", "realmId", "label", "bundles", "worlds"]);
const OPTIONAL_MANIFEST_KEYS = new Set(["bundles"]);
const WORLD_ENTRY_KEYS = new Set(["worldId", "parentId", "realmType", "path", "venues"]);
const MANIFEST_WRAPPER_KEYS = new Set(["path", "manifest"]);
const WORLD_WRAPPER_KEYS = new Set(["path", "document"]);
const PORTAL_KEYS = new Set([
  "id",
  "label",
  "position",
  "direction",
  "width",
  "height",
  "targetWorld",
  "targetSpawn",
  "targetYaw",
  "pillarColor",
  "trimColor",
  "signColor",
  "targetRealmType"
]);
const OPTIONAL_PORTAL_KEYS = new Set(["pillarColor", "trimColor", "signColor", "targetRealmType"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isBoundedText(value, minLength, maxLength) {
  if (typeof value !== "string" || CONTROL_CHARS.test(value)) return false;
  return value.trim().length >= minLength && value.length <= maxLength;
}

function isKebabId(value) {
  return typeof value === "string" && value.length <= 48 && VENUE_ID_PATTERN.test(value);
}

export function isWorldId(value) {
  return (
    typeof value === "string" &&
    value.length <= MAX_WORLD_ID_LENGTH &&
    WORLD_ID_PATTERN.test(value) &&
    !value.includes("..")
  );
}

function isSafeRelativePath(value, { requireJson = false } = {}) {
  if (typeof value !== "string" || value.length < 1 || value.length > MAX_WORLD_PATH_LENGTH) return false;
  if (value.includes("\\") || value.startsWith("/") || value.includes("..") || CONTROL_CHARS.test(value)) {
    return false;
  }
  if (requireJson && !value.endsWith(".json")) return false;
  return value
    .split("/")
    .every(segment => segment.length > 0 && segment !== "." && PATH_SEGMENT_PATTERN.test(segment));
}

export function isSafeWorldPath(value) {
  return isSafeRelativePath(value, { requireJson: true });
}

function checkKeys(value, allowed, label, errors, optional = null) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}.${key}: unknown field`);
  }
  for (const key of allowed) {
    if (optional?.has(key)) continue;
    if (!(key in value)) errors.push(`${label}.${key}: missing field`);
  }
}

function isNumberTuple(value, length, limit = MAX_WORLD_POSITION) {
  return (
    Array.isArray(value) &&
    value.length === length &&
    value.every(item => isFiniteNumber(item) && Math.abs(item) <= limit)
  );
}

function isColorTuple(value) {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every(item => Number.isInteger(item) && item >= 0 && item <= 255)
  );
}

export function validateRootRegistry(registry) {
  const errors = [];
  if (!isPlainObject(registry)) return ["registry: expected a plain object"];
  checkKeys(registry, ROOT_KEYS, "registry", errors, OPTIONAL_ROOT_KEYS);
  if (registry.version !== WORLD_REGISTRY_VERSION) {
    errors.push(`registry.version: expected ${WORLD_REGISTRY_VERSION}`);
  }
  if (!Array.isArray(registry.manifests)) {
    errors.push("registry.manifests: expected an array");
  } else {
    if (registry.manifests.length > MAX_MANIFESTS) {
      errors.push(`registry.manifests: at most ${MAX_MANIFESTS} manifests are allowed`);
    }
    const seenPaths = new Set();
    registry.manifests.forEach((entry, index) => {
      const label = `registry.manifests[${index}]`;
      if (!isPlainObject(entry)) {
        errors.push(`${label}: expected a plain object`);
        return;
      }
      checkKeys(entry, MANIFEST_REF_KEYS, label, errors);
      if (!REALM_TYPES.includes(entry.realmType)) {
        errors.push(`${label}.realmType: expected one of ${REALM_TYPES.join(", ")}`);
      }
      if (!isSafeWorldPath(entry.path)) {
        errors.push(`${label}.path: expected a safe relative JSON path`);
      } else {
        if (seenPaths.has(entry.path)) errors.push(`${label}.path: duplicate manifest "${entry.path}"`);
        seenPaths.add(entry.path);
        if (REALM_TYPES.includes(entry.realmType) && !entry.path.startsWith(`${entry.realmType}/`)) {
          errors.push(`${label}.path: expected a path under ${entry.realmType}/`);
        }
      }
    });
  }
  if ("packages" in registry) {
    if (!Array.isArray(registry.packages)) {
      errors.push("registry.packages: expected an array");
    } else {
      if (registry.packages.length > MAX_MANIFESTS) {
        errors.push(`registry.packages: at most ${MAX_MANIFESTS} packages are allowed`);
      }
      const seenIds = new Set();
      const seenPkgPaths = new Set();
      registry.packages.forEach((entry, index) => {
        const label = `registry.packages[${index}]`;
        if (!isPlainObject(entry)) {
          errors.push(`${label}: expected a plain object`);
          return;
        }
        checkKeys(entry, PACKAGE_REF_KEYS, label, errors);
        if (!isKebabId(entry.id)) {
          errors.push(`${label}.id: expected a kebab-case package id`);
        } else if (seenIds.has(entry.id)) {
          errors.push(`${label}.id: duplicate package "${entry.id}"`);
        } else {
          seenIds.add(entry.id);
        }
        if (!isSafeWorldPath(entry.path)) {
          errors.push(`${label}.path: expected a safe relative JSON path`);
        } else {
          if (seenPkgPaths.has(entry.path)) {
            errors.push(`${label}.path: duplicate package path "${entry.path}"`);
          }
          seenPkgPaths.add(entry.path);
          if (!entry.path.startsWith("packages/")) {
            errors.push(`${label}.path: expected a path under packages/`);
          }
        }
      });
    }
  }
  if ("aliases" in registry) {
    if (!isPlainObject(registry.aliases)) {
      errors.push("registry.aliases: expected a plain object");
    } else {
      const aliases = Object.entries(registry.aliases);
      if (aliases.length > MAX_ALIASES) errors.push(`registry.aliases: at most ${MAX_ALIASES} aliases are allowed`);
      for (const [alias, target] of aliases) {
        if (!isKebabId(alias)) errors.push(`registry.aliases.${alias}: expected a kebab-case alias`);
        if (!isSafeWorldPath(target)) {
          errors.push(`registry.aliases.${alias}: expected a safe relative world JSON path`);
        }
      }
    }
  }
  return errors;
}

export function validateRealmManifest(manifest) {
  const errors = [];
  if (!isPlainObject(manifest)) return ["realmManifest: expected a plain object"];
  checkKeys(manifest, MANIFEST_KEYS, "realmManifest", errors, OPTIONAL_MANIFEST_KEYS);
  if (manifest.version !== WORLD_REGISTRY_VERSION) {
    errors.push(`realmManifest.version: expected ${WORLD_REGISTRY_VERSION}`);
  }
  if (!REALM_TYPES.includes(manifest.realmType)) {
    errors.push(`realmManifest.realmType: expected one of ${REALM_TYPES.join(", ")}`);
  }
  if (typeof manifest.realmId !== "string" || !REALM_ID_PATTERN.test(manifest.realmId)) {
    errors.push('realmManifest.realmId: expected a typed id such as "era:1980s"');
  }
  if (!isBoundedText(manifest.label, 2, 80)) {
    errors.push("realmManifest.label: expected 2-80 printable characters");
  }
  if ("bundles" in manifest) {
    if (!isPlainObject(manifest.bundles)) {
      errors.push("realmManifest.bundles: expected a plain object");
    } else {
      const bundles = Object.entries(manifest.bundles);
      if (bundles.length > MAX_BUNDLES) errors.push(`realmManifest.bundles: at most ${MAX_BUNDLES} bundles are allowed`);
      for (const [name, path] of bundles) {
        if (!isKebabId(name)) errors.push(`realmManifest.bundles.${name}: expected a kebab-case name`);
        if (!isSafeRelativePath(path)) {
          errors.push(`realmManifest.bundles.${name}: expected a safe relative directory path`);
        }
      }
    }
  }
  if (!Array.isArray(manifest.worlds)) {
    errors.push("realmManifest.worlds: expected an array");
    return errors;
  }
  if (manifest.worlds.length > MAX_WORLDS_PER_MANIFEST) {
    errors.push(`realmManifest.worlds: at most ${MAX_WORLDS_PER_MANIFEST} worlds are allowed`);
  }
  const seenWorldIds = new Set();
  const seenPaths = new Set();
  manifest.worlds.forEach((world, index) => {
    const label = `realmManifest.worlds[${index}]`;
    if (!isPlainObject(world)) {
      errors.push(`${label}: expected a plain object`);
      return;
    }
    checkKeys(world, WORLD_ENTRY_KEYS, label, errors);
    if (!isWorldId(world.worldId)) {
      errors.push(`${label}.worldId: expected a safe world identifier`);
    } else {
      if (seenWorldIds.has(world.worldId)) errors.push(`${label}.worldId: duplicate world "${world.worldId}"`);
      seenWorldIds.add(world.worldId);
    }
    if (!isWorldId(world.parentId)) {
      errors.push(`${label}.parentId: expected a safe realm/world identifier`);
    } else if (typeof manifest.realmId === "string" && world.parentId !== manifest.realmId && !world.parentId.startsWith(`${manifest.realmId}:`)) {
      errors.push(`${label}.parentId: expected the manifest realmId or one of its descendants`);
    }
    if (!REALM_TYPES.includes(world.realmType)) {
      errors.push(`${label}.realmType: expected one of ${REALM_TYPES.join(", ")}`);
    } else if (REALM_TYPES.includes(manifest.realmType) && world.realmType !== manifest.realmType) {
      errors.push(`${label}.realmType: expected "${manifest.realmType}" to match the realm manifest`);
    }
    if (!isSafeWorldPath(world.path)) {
      errors.push(`${label}.path: expected a safe relative world JSON path`);
    } else {
      if (seenPaths.has(world.path)) errors.push(`${label}.path: duplicate world path "${world.path}"`);
      seenPaths.add(world.path);
    }
    if (!Array.isArray(world.venues)) {
      errors.push(`${label}.venues: expected an array`);
    } else {
      if (world.venues.length > MAX_VENUES_PER_WORLD) {
        errors.push(`${label}.venues: at most ${MAX_VENUES_PER_WORLD} venues are allowed`);
      }
      const seenVenues = new Set();
      world.venues.forEach((venue, venueIndex) => {
        if (!isKebabId(venue)) {
          errors.push(`${label}.venues[${venueIndex}]: expected a kebab-case venue id`);
        } else if (seenVenues.has(venue)) {
          errors.push(`${label}.venues[${venueIndex}]: duplicate venue "${venue}"`);
        }
        seenVenues.add(venue);
      });
    }
  });
  return errors;
}

function joinWorldPath(manifestPath, entryPath) {
  const base = manifestPath.split("/").slice(0, -1).join("/");
  return base ? `${base}/${entryPath}` : entryPath;
}

/**
 * Resolve registry manifests into a flat world index (id/path/realmType) and
 * resolved aliases. All errors are accumulated; nothing throws.
 */
export function resolveWorldRegistry({ registry, manifests } = {}) {
  const errors = [];
  const rootErrors = validateRootRegistry(registry);
  if (rootErrors.length) return { ok: false, errors: rootErrors, worlds: [], aliases: {} };
  if (!Array.isArray(manifests)) {
    return { ok: false, errors: ["manifests: expected an array"], worlds: [], aliases: {} };
  }
  const manifestByPath = new Map();
  manifests.forEach((wrapper, index) => {
    const label = `manifests[${index}]`;
    if (!isPlainObject(wrapper)) {
      errors.push(`${label}: expected a plain object`);
      return;
    }
    checkKeys(wrapper, MANIFEST_WRAPPER_KEYS, label, errors);
    if (!isSafeWorldPath(wrapper.path)) {
      errors.push(`${label}.path: expected a safe relative JSON path`);
      return;
    }
    if (manifestByPath.has(wrapper.path)) {
      errors.push(`${label}.path: duplicate manifest "${wrapper.path}"`);
      return;
    }
    const manifestErrors = validateRealmManifest(wrapper.manifest);
    for (const error of manifestErrors) errors.push(`${label}.manifest ${error}`);
    manifestByPath.set(wrapper.path, wrapper.manifest);
  });
  for (const reference of registry.manifests) {
    if (!manifestByPath.has(reference.path)) {
      errors.push(`registry.manifests: "${reference.path}" was not provided`);
    }
  }
  for (const [path, manifest] of manifestByPath) {
    const reference = registry.manifests.find(entry => entry.path === path);
    if (!reference) {
      errors.push(`manifests: "${path}" is not listed in registry.manifests`);
    } else if (
      isPlainObject(manifest) &&
      REALM_TYPES.includes(manifest.realmType) &&
      manifest.realmType !== reference.realmType
    ) {
      errors.push(
        `manifests: "${path}" realmType "${manifest.realmType}" does not match registry "${reference.realmType}"`
      );
    }
  }

  const worlds = [];
  const byPath = new Map();
  const byId = new Map();
  for (const [manifestPath, manifest] of manifestByPath) {
    if (!isPlainObject(manifest) || !Array.isArray(manifest.worlds)) continue;
    for (const entry of manifest.worlds) {
      if (
        !isPlainObject(entry) ||
        !isWorldId(entry.worldId) ||
        !isSafeWorldPath(entry.path) ||
        !REALM_TYPES.includes(entry.realmType)
      ) {
        continue;
      }
      const resolvedPath = joinWorldPath(manifestPath, entry.path);
      if (!isSafeWorldPath(resolvedPath)) {
        errors.push(`manifests: "${manifestPath}" declares an over-long or unsafe world path`);
        continue;
      }
      if (byId.has(entry.worldId)) {
        errors.push(`manifests: duplicate worldId "${entry.worldId}"`);
        continue;
      }
      if (byPath.has(resolvedPath)) {
        errors.push(`manifests: duplicate world path "${resolvedPath}"`);
        continue;
      }
      const world = {
        worldId: entry.worldId,
        path: resolvedPath,
        realmType: entry.realmType,
        parentId: entry.parentId,
        manifestPath
      };
      byId.set(world.worldId, world);
      byPath.set(world.path, world);
      worlds.push(world);
    }
  }

  const packageByPath = new Map();
  if (Array.isArray(registry.packages)) {
    for (const entry of registry.packages) {
      if (isPlainObject(entry) && typeof entry.id === "string" && typeof entry.path === "string") {
        packageByPath.set(entry.path, entry);
      }
    }
  }

  const aliases = {};
  if (isPlainObject(registry.aliases)) {
    for (const [alias, path] of Object.entries(registry.aliases)) {
      const target = byPath.get(path);
      if (target) {
        aliases[alias] = { path, worldId: target.worldId };
        continue;
      }
      const pkgTarget = packageByPath.get(path);
      if (pkgTarget) {
        aliases[alias] = { path, worldId: pkgTarget.id };
        continue;
      }
      errors.push(`registry.aliases.${alias}: target "${path}" is not a registered world`);
    }
  }
  return { ok: errors.length === 0, errors, worlds, aliases };
}

export function validateWorldPortals(portals, { realmType = "", targetRealmTypes = {} } = {}) {
  const errors = [];
  if (realmType !== "" && !REALM_TYPES.includes(realmType)) {
    errors.push(`realmType: expected one of ${REALM_TYPES.join(", ")}`);
  }
  if (!isPlainObject(targetRealmTypes)) {
    errors.push("targetRealmTypes: expected a plain object mapping world paths to realm types");
    targetRealmTypes = {};
  }
  const realmByPath = new Map();
  for (const [path, type] of Object.entries(targetRealmTypes)) {
    if (!isSafeWorldPath(path) || !REALM_TYPES.includes(type)) {
      errors.push(`targetRealmTypes.${path}: expected a safe world path mapped to one of ${REALM_TYPES.join(", ")}`);
      continue;
    }
    realmByPath.set(path, type);
  }
  if (!Array.isArray(portals)) return [...errors, "portals: expected an array"];
  if (portals.length > MAX_PORTALS_PER_WORLD) {
    errors.push(`portals: at most ${MAX_PORTALS_PER_WORLD} portals are allowed`);
  }
  const knownTargets = realmByPath.size > 0;
  const seenIds = new Set();
  portals.forEach((portal, index) => {
    const label = `portals[${index}]`;
    if (!isPlainObject(portal)) {
      errors.push(`${label}: expected a plain object`);
      return;
    }
    checkKeys(portal, PORTAL_KEYS, label, errors, OPTIONAL_PORTAL_KEYS);
    if (!isKebabId(portal.id)) {
      errors.push(`${label}.id: expected a kebab-case identifier`);
    } else {
      if (seenIds.has(portal.id)) errors.push(`${label}.id: duplicate portal "${portal.id}"`);
      seenIds.add(portal.id);
    }
    if (!isBoundedText(portal.label, 2, 80)) {
      errors.push(`${label}.label: expected 2-80 printable characters`);
    }
    if (!isNumberTuple(portal.position, 2)) {
      errors.push(`${label}.position: expected [x, z] finite numbers within bounds`);
    }
    if (portal.direction !== -1 && portal.direction !== 1) {
      errors.push(`${label}.direction: expected -1 or 1`);
    }
    for (const dimension of ["width", "height"]) {
      if (!isFiniteNumber(portal[dimension]) || portal[dimension] < 0.5 || portal[dimension] > 10) {
        errors.push(`${label}.${dimension}: expected a number from 0.5 to 10`);
      }
    }
    if (!isSafeWorldPath(portal.targetWorld)) {
      errors.push(`${label}.targetWorld: expected a safe relative world JSON path`);
    }
    if (!isNumberTuple(portal.targetSpawn, 3)) {
      errors.push(`${label}.targetSpawn: expected [x, y, z] finite numbers within bounds`);
    }
    if (!isFiniteNumber(portal.targetYaw) || Math.abs(portal.targetYaw) > 360) {
      errors.push(`${label}.targetYaw: expected a number from -360 to 360`);
    }
    for (const color of ["pillarColor", "trimColor", "signColor"]) {
      if (color in portal && !isColorTuple(portal[color])) {
        errors.push(`${label}.${color}: expected [r, g, b] integers from 0 to 255`);
      }
    }
    if ("targetRealmType" in portal && !REALM_TYPES.includes(portal.targetRealmType)) {
      errors.push(`${label}.targetRealmType: expected one of ${REALM_TYPES.join(", ")}`);
    }
    if (isSafeWorldPath(portal.targetWorld)) {
      const targetRealm = realmByPath.get(portal.targetWorld);
      if (knownTargets && !targetRealm) {
        errors.push(`${label}.targetWorld: "${portal.targetWorld}" is not a registered world`);
      } else if (REALM_TYPES.includes(realmType) && REALM_TYPES.includes(targetRealm)) {
        if (targetRealm !== realmType && !("targetRealmType" in portal)) {
          errors.push(
            `${label}.targetRealmType: a cross-realm portal from ${realmType} to ${targetRealm} must declare the target realm type`
          );
        }
        if (REALM_TYPES.includes(portal.targetRealmType) && portal.targetRealmType !== targetRealm) {
          errors.push(`${label}.targetRealmType: expected "${targetRealm}"`);
        }
      }
    }
  });
  return errors;
}

export function validateWorldRegistry({ registry, manifests, worlds } = {}) {
  const resolution = resolveWorldRegistry({ registry, manifests });
  const errors = [...resolution.errors];
  if (!Array.isArray(worlds)) {
    errors.push("worlds: expected an array");
    return errors;
  }
  if (worlds.length > MAX_WORLD_DOCUMENTS) {
    errors.push(`worlds: at most ${MAX_WORLD_DOCUMENTS} world documents are allowed`);
  }
  const targetRealmTypes = {};
  for (const world of resolution.worlds) targetRealmTypes[world.path] = world.realmType;
  const seenPaths = new Set();
  worlds.forEach((wrapper, index) => {
    const label = `worlds[${index}]`;
    if (!isPlainObject(wrapper)) {
      errors.push(`${label}: expected a plain object`);
      return;
    }
    checkKeys(wrapper, WORLD_WRAPPER_KEYS, label, errors);
    if (!isSafeWorldPath(wrapper.path)) {
      errors.push(`${label}.path: expected a safe relative JSON path`);
      return;
    }
    if (seenPaths.has(wrapper.path)) errors.push(`${label}.path: duplicate world document "${wrapper.path}"`);
    seenPaths.add(wrapper.path);
    const registered = resolution.worlds.find(entry => entry.path === wrapper.path);
    if (!registered) {
      errors.push(`${label}.path: "${wrapper.path}" is not registered by any realm manifest`);
      return;
    }
    if (!isPlainObject(wrapper.document)) {
      errors.push(`${label}.document: expected a plain object`);
      return;
    }
    if ("realmType" in wrapper.document && wrapper.document.realmType !== registered.realmType) {
      errors.push(`${label}.document.realmType: expected "${registered.realmType}"`);
    }
    const portalErrors = validateWorldPortals(wrapper.document.portals ?? [], {
      realmType: registered.realmType,
      targetRealmTypes
    });
    for (const error of portalErrors) errors.push(`${label} ${error}`);
  });
  return errors;
}

export function describeWorldRegistry(resolution) {
  if (!isPlainObject(resolution) || resolution.ok !== true) {
    const reason =
      isPlainObject(resolution) && Array.isArray(resolution.errors) && resolution.errors.length
        ? resolution.errors[0]
        : "invalid result";
    return `World registry unavailable: ${reason}`;
  }
  const counts = REALM_TYPES.map(
    type => `${type} ${resolution.worlds.filter(world => world.realmType === type).length}`
  ).join(", ");
  return `World registry: ${resolution.worlds.length} world(s) and ${Object.keys(resolution.aliases).length} alias(es) (${counts}).`;
}
