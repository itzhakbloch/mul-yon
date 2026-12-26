// Declarative world document validator for Mul-Yon.
// Pure and platform-neutral: zero DOM, WebGL, storage, or network access.
// Validates street worlds (era/real-world/fiction) and non-street worlds
// (ocean, space, interior-hub, open) against relative-path, realm-separation,
// uniqueness, door/zone overlap, and grounding invariants.

import { REALM_TYPES, isWorldId, validateWorldPortals } from "./world-registry.js";
import { validateZoneDocument } from "./zone-rules.js";
import { validatePropDocument } from "../../prop-inspector.js";
import { validateUnderwaterWorld } from "../../biomes/underwater-scene.js";
import { validateSpaceWorld } from "../../biomes/space-scene.js";

export const WORLD_VALIDATOR_VERSION = 1;
export const WORLD_REALM_TYPES = REALM_TYPES;
export const WORLD_SCENE_KINDS = Object.freeze(["street", "ocean", "space", "interior-hub", "open"]);
export const WORLD_EXPANSION_ENVIRONMENTS = Object.freeze(["ocean", "space"]);

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const EXTERNAL_URL_RE = /^(?:https?:\/\/|\/\/)/i;
const PATH_KEY_SET = new Set([
  "path",
  "targetWorld",
  "url",
  "href",
  "src",
  "manifest",
  "manifestPath",
  "track",
  "trackPath",
  "tracks",
  "asset",
  "assetPath"
]);
const REAL_WORLD_ONLY_KEYS = new Set(["realWorldAddress", "liveTileUrl"]);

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

function isNumberTuple(value, length) {
  return Array.isArray(value) && value.length === length && value.every(isFiniteNumber);
}

function isColorTuple(value) {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every(channel => Number.isInteger(channel) && channel >= 0 && channel <= 255)
  );
}

function checkRelativePathString(value, label, errors) {
  if (typeof value !== "string") return;
  if (CONTROL_CHARS.test(value)) {
    errors.push(`${label}: contains control characters`);
    return;
  }
  if (EXTERNAL_URL_RE.test(value)) {
    errors.push(`${label}: external URL "${value}" is forbidden (use relative paths only)`);
    return;
  }
  if (value.startsWith("/")) {
    errors.push(`${label}: root-absolute path "${value}" is forbidden (use relative paths only)`);
    return;
  }
  if (value.includes("\\")) {
    errors.push(`${label}: backslash path separator in "${value}" is forbidden`);
    return;
  }
  if (value.split("/").includes("..")) {
    errors.push(`${label}: parent traversal ".." in "${value}" is forbidden`);
  }
}

/**
 * Recursively scan a world JSON value for unsafe/external/absolute asset or
 * world paths. Returns an array of error strings (empty when clean).
 */
export function validateWorldPaths(value, label = "world") {
  const errors = [];
  const visit = (node, nodeLabel, keyName) => {
    if (typeof node === "string") {
      if (
        PATH_KEY_SET.has(keyName) ||
        EXTERNAL_URL_RE.test(node) ||
        (node.startsWith("/") && node.length > 1)
      ) {
        checkRelativePathString(node, nodeLabel, errors);
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((item, index) => visit(item, `${nodeLabel}[${index}]`, keyName));
      return;
    }
    if (isPlainObject(node)) {
      for (const [k, v] of Object.entries(node)) {
        visit(v, `${nodeLabel}.${k}`, k);
      }
    }
  };
  visit(value, label, "");
  return errors;
}

function checkUniqueIds(list, idKey, label, errors) {
  const seen = new Set();
  list.forEach((item, index) => {
    if (!isPlainObject(item) || !(idKey in item)) return;
    const id = item[idKey];
    if (typeof id !== "string" || !id.trim()) {
      errors.push(`${label}[${index}].${idKey}: expected a non-empty string`);
      return;
    }
    if (seen.has(id)) {
      errors.push(`${label}[${index}].${idKey}: duplicate id "${id}"`);
      return;
    }
    seen.add(id);
  });
  return seen;
}

// Ocean and space worlds use the expansion scene validators (strict schema,
// realm separation, bounds, uniqueness, overlap, and privacy). Their results
// are mapped onto the shared { ok, errors, warnings, summary } contract so
// callers keep one validation entry point.
function validateExpansionWorldDocument(doc, options) {
  const { expectedRealmType = "" } = isPlainObject(options) ? options : {};
  const environment = doc.environment;
  const result = environment === "ocean" ? validateUnderwaterWorld(doc) : validateSpaceWorld(doc);
  const errors = [...result.errors];
  const warnings = [];
  const realm = typeof doc.realm === "string" ? doc.realm : "";

  if ("realmType" in doc && !REALM_TYPES.includes(doc.realmType)) {
    errors.push(`world.realmType: expected one of ${REALM_TYPES.join(", ")}`);
  }
  if (expectedRealmType !== "") {
    if (!REALM_TYPES.includes(expectedRealmType)) {
      errors.push(`options.expectedRealmType: expected one of ${REALM_TYPES.join(", ")}`);
    } else if (realm) {
      if (realm !== expectedRealmType) {
        errors.push(`world.realm: expected "${expectedRealmType}", got "${realm}"`);
      }
    } else if (REALM_TYPES.includes(doc.realmType) && doc.realmType !== expectedRealmType) {
      errors.push(`world.realmType: expected "${expectedRealmType}", got "${doc.realmType}"`);
    }
  }
  for (const pathErr of validateWorldPaths(doc, "world")) {
    errors.push(pathErr);
  }

  const summary = {
    id: typeof doc.id === "string" ? doc.id : null,
    name: typeof doc.name === "string" ? doc.name : null,
    realmType: REALM_TYPES.includes(realm) ? realm : REALM_TYPES.includes(doc.realmType) ? doc.realmType : null,
    sceneKind: environment,
    counts: {
      buildings: 0,
      homes: 0,
      portals: Array.isArray(doc.portals) ? doc.portals.length : 0,
      zones: 0,
      cars: 0,
      streetFurniture: 0,
      people: 0
    }
  };

  return { ok: errors.length === 0, errors, warnings, summary };
}

/**
 * Validate a Mul-Yon world JSON document (street, ocean, space, interior-hub,
 * or open). Never throws; accumulates all errors and warnings.
 */
export function validateWorldDocument(doc, options = {}) {
  const errors = [];
  const warnings = [];
  const {
    expectedRealmType = "",
    targetRealmTypes = {},
    requireStreet = false
  } = isPlainObject(options) ? options : {};

  if (!isPlainObject(doc)) {
    return {
      ok: false,
      errors: ["world: expected a plain object"],
      warnings,
      summary: null
    };
  }

  // Ocean and space expansion worlds branch to their environment validator;
  // street, interior-hub, and open worlds keep the existing behavior exactly.
  if (WORLD_EXPANSION_ENVIRONMENTS.includes(doc.environment)) {
    return validateExpansionWorldDocument(doc, options);
  }

  // 1. Required identity & metadata
  if (!isWorldId(doc.id)) {
    errors.push("world.id: expected a safe world identifier");
  }
  if (!isBoundedText(doc.name, 2, 120)) {
    errors.push("world.name: expected 2-120 printable characters");
  }
  if (!isBoundedText(doc.description, 2, 400)) {
    errors.push("world.description: expected 2-400 printable characters");
  }

  // 2. Realm separation
  let effectiveRealm = "";
  if ("realmType" in doc) {
    if (!REALM_TYPES.includes(doc.realmType)) {
      errors.push(`world.realmType: expected one of ${REALM_TYPES.join(", ")}`);
    } else {
      effectiveRealm = doc.realmType;
    }
  }
  if (expectedRealmType !== "") {
    if (!REALM_TYPES.includes(expectedRealmType)) {
      errors.push(`options.expectedRealmType: expected one of ${REALM_TYPES.join(", ")}`);
    } else if ("realmType" in doc && REALM_TYPES.includes(doc.realmType) && doc.realmType !== expectedRealmType) {
      errors.push(`world.realmType: expected "${expectedRealmType}", got "${doc.realmType}"`);
    } else if (!effectiveRealm) {
      effectiveRealm = expectedRealmType;
    }
  }
  if (effectiveRealm === "era" || effectiveRealm === "fiction") {
    for (const key of REAL_WORLD_ONLY_KEYS) {
      if (key in doc) {
        errors.push(`world.${key}: real-world field is forbidden in "${effectiveRealm}" realm`);
      }
    }
    if (isPlainObject(doc.geo) && "tileProvider" in doc.geo) {
      errors.push(`world.geo.tileProvider: real-world tile provider is forbidden in "${effectiveRealm}" realm`);
    }
  }

  // 3. Scene kind & street requirement
  let sceneKind = doc.street ? "street" : "open";
  if ("sceneKind" in doc) {
    if (!WORLD_SCENE_KINDS.includes(doc.sceneKind)) {
      errors.push(`world.sceneKind: expected one of ${WORLD_SCENE_KINDS.join(", ")}`);
    } else {
      sceneKind = doc.sceneKind;
    }
  }
  if (requireStreet || sceneKind === "street") {
    if (!isPlainObject(doc.street)) {
      errors.push("world.street: required for street worlds");
    } else {
      if (!isFiniteNumber(doc.street.width) || doc.street.width <= 0) {
        errors.push("world.street.width: expected a positive number");
      }
      if (!isFiniteNumber(doc.street.length) || doc.street.length <= 0) {
        errors.push("world.street.length: expected a positive number");
      }
      if (!isFiniteNumber(doc.street.centerZ)) {
        errors.push("world.street.centerZ: expected a finite number");
      }
      if (!isFiniteNumber(doc.street.sidewalkWidth) || doc.street.sidewalkWidth < 0) {
        errors.push("world.street.sidewalkWidth: expected a non-negative number");
      }
    }
  }

  // 4. Floor
  let floorHeight = 0;
  if (!isPlainObject(doc.floor)) {
    errors.push("world.floor: expected a plain object");
  } else {
    if (!isFiniteNumber(doc.floor.size) || doc.floor.size <= 0) {
      errors.push("world.floor.size: expected a positive number");
    }
    if (!isFiniteNumber(doc.floor.height)) {
      errors.push("world.floor.height: expected a finite number");
    } else {
      floorHeight = doc.floor.height;
    }
    if (!isColorTuple(doc.floor.color)) {
      errors.push("world.floor.color: expected [r, g, b] integers from 0 to 255");
    }
  }

  // 5. Movement bounds
  let bounds = null;
  if (!isPlainObject(doc.movementBounds)) {
    errors.push("world.movementBounds: expected a plain object");
  } else {
    const mb = doc.movementBounds;
    const validXZ =
      isFiniteNumber(mb.minX) &&
      isFiniteNumber(mb.maxX) &&
      isFiniteNumber(mb.minZ) &&
      isFiniteNumber(mb.maxZ);
    if (!validXZ) {
      errors.push("world.movementBounds: minX, maxX, minZ, and maxZ must be finite numbers");
    } else {
      if (mb.minX >= mb.maxX) errors.push("world.movementBounds: minX must be less than maxX");
      if (mb.minZ >= mb.maxZ) errors.push("world.movementBounds: minZ must be less than maxZ");
      if (mb.minX < mb.maxX && mb.minZ < mb.maxZ) {
        bounds = { minX: mb.minX, maxX: mb.maxX, minZ: mb.minZ, maxZ: mb.maxZ };
      }
    }
    if ("minY" in mb || "maxY" in mb) {
      if (!isFiniteNumber(mb.minY) || !isFiniteNumber(mb.maxY)) {
        errors.push("world.movementBounds: minY and maxY must both be finite numbers when specified");
      } else if (mb.minY >= mb.maxY) {
        errors.push("world.movementBounds: minY must be less than maxY");
      } else if (bounds) {
        bounds.minY = mb.minY;
        bounds.maxY = mb.maxY;
      }
    }
  }

  // 6. Spawn bounds & grounding
  if (!isPlainObject(doc.spawn)) {
    errors.push("world.spawn: expected a plain object");
  } else {
    if (!isNumberTuple(doc.spawn.position, 3)) {
      errors.push("world.spawn.position: expected [x, y, z] finite numbers");
    } else {
      const [sx, sy, sz] = doc.spawn.position;
      if (bounds) {
        if (sx < bounds.minX || sx > bounds.maxX || sz < bounds.minZ || sz > bounds.maxZ) {
          errors.push("world.spawn.position: [x, z] must lie inside movementBounds");
        }
        if (bounds.minY !== undefined && (sy < bounds.minY || sy > bounds.maxY)) {
          errors.push("world.spawn.position: y must lie inside movementBounds minY..maxY");
        }
      }
      if (bounds?.minY === undefined && isPlainObject(doc.floor) && isFiniteNumber(doc.floor.height) && sy < floorHeight) {
        errors.push(`world.spawn.position: y (${sy}) sits below floor height (${floorHeight})`);
      }
    }
    if (!isFiniteNumber(doc.spawn.yaw)) {
      errors.push("world.spawn.yaw: expected a finite number");
    }
  }

  // 7. Strict relative paths across entire document
  for (const pathErr of validateWorldPaths(doc, "world")) {
    errors.push(pathErr);
  }

  // 8. Buildings & duplicate IDs
  const buildings = Array.isArray(doc.buildings) ? doc.buildings : [];
  if ("buildings" in doc && !Array.isArray(doc.buildings)) {
    errors.push("world.buildings: expected an array");
  }
  const buildingIds = checkUniqueIds(buildings, "id", "world.buildings", errors);
  buildings.forEach((b, index) => {
    const label = `world.buildings[${index}]`;
    if (!isPlainObject(b)) {
      errors.push(`${label}: expected a plain object`);
      return;
    }
    if (!isBoundedText(b.id, 1, 80)) errors.push(`${label}.id: expected a non-empty string`);
    if (!isBoundedText(b.name, 1, 120)) errors.push(`${label}.name: expected a non-empty string`);
    if (!isNumberTuple(b.position, 2)) errors.push(`${label}.position: expected [x, z] finite numbers`);
    if (!isNumberTuple(b.size, 3) || b.size.some(v => v <= 0)) {
      errors.push(`${label}.size: expected [w, h, d] positive finite numbers`);
    }
  });

  // 9. Homes, interiors, and non-overlapping doorways
  const homes = Array.isArray(doc.homes) ? doc.homes : [];
  if ("homes" in doc && !Array.isArray(doc.homes)) {
    errors.push("world.homes: expected an array");
  }
  checkUniqueIds(homes, "id", "world.homes", errors);
  const validHomes = [];
  homes.forEach((home, index) => {
    const label = `world.homes[${index}]`;
    if (!isPlainObject(home)) {
      errors.push(`${label}: expected a plain object`);
      return;
    }
    if (!isBoundedText(home.id, 1, 80)) errors.push(`${label}.id: expected a non-empty string`);
    if (buildings.length > 0 && typeof home.buildingId === "string" && !buildingIds.has(home.buildingId)) {
      errors.push(`${label}.buildingId: "${home.buildingId}" does not match any building`);
    }
    const validDoor =
      isFiniteNumber(home.entryPlaneX) &&
      (home.entryDirection === -1 || home.entryDirection === 1) &&
      isFiniteNumber(home.doorCenterZ) &&
      isFiniteNumber(home.doorwayWidth) &&
      home.doorwayWidth >= 0.5 &&
      home.doorwayWidth <= 6;
    if (!isFiniteNumber(home.entryPlaneX)) errors.push(`${label}.entryPlaneX: expected a finite number`);
    if (home.entryDirection !== -1 && home.entryDirection !== 1) {
      errors.push(`${label}.entryDirection: expected -1 or 1`);
    }
    if (!isFiniteNumber(home.doorCenterZ)) errors.push(`${label}.doorCenterZ: expected a finite number`);
    if (!isFiniteNumber(home.doorwayWidth) || home.doorwayWidth < 0.5 || home.doorwayWidth > 6) {
      errors.push(`${label}.doorwayWidth: expected a number from 0.5 to 6`);
    }
    if (validDoor) validHomes.push(home);

    if (!isPlainObject(home.interior)) {
      errors.push(`${label}.interior: expected a plain object`);
    } else {
      const interior = home.interior;
      if (!isNumberTuple(interior.size, 3) || interior.size.some(v => v <= 0)) {
        errors.push(`${label}.interior.size: expected [w, h, d] positive finite numbers`);
      } else {
        const [iw, ih, id] = interior.size;
        if (!isNumberTuple(interior.spawn, 3)) {
          errors.push(`${label}.interior.spawn: expected [x, y, z] finite numbers`);
        } else {
          const [ix, iy, iz] = interior.spawn;
          if (Math.abs(ix) > iw / 2 || iy < 0 || iy > ih || Math.abs(iz) > id / 2) {
            errors.push(`${label}.interior.spawn: must lie inside interior bounds`);
          }
        }
        if (!isFiniteNumber(interior.exitPlaneZ) || Math.abs(interior.exitPlaneZ) > id / 2) {
          errors.push(`${label}.interior.exitPlaneZ: must lie within [-depth/2, depth/2]`);
        }
      }
    }
  });
  for (let i = 0; i < validHomes.length; i += 1) {
    for (let j = i + 1; j < validHomes.length; j += 1) {
      const a = validHomes[i];
      const b = validHomes[j];
      if (Math.abs(a.entryPlaneX - b.entryPlaneX) >= 1.5) continue;
      const aMin = a.doorCenterZ - a.doorwayWidth / 2;
      const aMax = a.doorCenterZ + a.doorwayWidth / 2;
      const bMin = b.doorCenterZ - b.doorwayWidth / 2;
      const bMax = b.doorCenterZ + b.doorwayWidth / 2;
      if (aMin < bMax && aMax > bMin) {
        errors.push(`world.homes: overlapping doorways between "${a.id}" and "${b.id}"`);
      }
    }
  }

  // 10. Portals
  const portals = Array.isArray(doc.portals) ? doc.portals : [];
  if ("portals" in doc) {
    if (!Array.isArray(doc.portals)) {
      errors.push("world.portals: expected an array");
    } else {
      const portalErrors = validateWorldPortals(portals, { realmType: effectiveRealm, targetRealmTypes });
      for (const e of portalErrors) errors.push(`world.${e}`);
      if (bounds) {
        portals.forEach((portal, index) => {
          if (!isPlainObject(portal) || !isNumberTuple(portal.position, 2)) return;
          const [px, pz] = portal.position;
          if (
            px < bounds.minX - 2 ||
            px > bounds.maxX + 2 ||
            pz < bounds.minZ - 2 ||
            pz > bounds.maxZ + 2
          ) {
            errors.push(`world.portals[${index}].position: portal lies outside movementBounds (+2m tolerance)`);
          }
        });
      }
    }
  }

  // 11. Cars
  const cars = Array.isArray(doc.cars) ? doc.cars : [];
  if ("cars" in doc && !Array.isArray(doc.cars)) {
    errors.push("world.cars: expected an array");
  }
  checkUniqueIds(cars, "id", "world.cars", errors);

  // 12. Storefront hours
  if ("storefrontHours" in doc) {
    if (!isPlainObject(doc.storefrontHours)) {
      errors.push("world.storefrontHours: expected a plain object");
    } else {
      if (doc.storefrontHours.version !== 1) {
        errors.push("world.storefrontHours.version: expected 1");
      }
      if (!Array.isArray(doc.storefrontHours.storefronts)) {
        errors.push("world.storefrontHours.storefronts: expected an array");
      } else {
        const sfIds = checkUniqueIds(
          doc.storefrontHours.storefronts,
          "storefrontId",
          "world.storefrontHours.storefronts",
          errors
        );
        if (buildings.length > 0) {
          for (const sfId of sfIds) {
            if (!buildingIds.has(sfId)) {
              errors.push(`world.storefrontHours.storefronts: "${sfId}" does not match any building`);
            }
          }
        }
      }
    }
  }

  // 13. Zones (inside movementBounds & non-overlapping; touching edge allowed)
  let zoneCount = 0;
  if ("zones" in doc) {
    const zoneErrors = validateZoneDocument(doc.zones);
    for (const e of zoneErrors) errors.push(`world.${e}`);
    if (isPlainObject(doc.zones) && Array.isArray(doc.zones.zones)) {
      zoneCount = doc.zones.zones.length;
      const validZones = [];
      doc.zones.zones.forEach((zone, index) => {
        if (!isPlainObject(zone) || !isPlainObject(zone.bounds)) return;
        const zb = zone.bounds;
        if (
          !isFiniteNumber(zb.minX) ||
          !isFiniteNumber(zb.maxX) ||
          !isFiniteNumber(zb.minZ) ||
          !isFiniteNumber(zb.maxZ)
        ) {
          return;
        }
        if (
          bounds &&
          (zb.minX < bounds.minX || zb.maxX > bounds.maxX || zb.minZ < bounds.minZ || zb.maxZ > bounds.maxZ)
        ) {
          errors.push(`world.zones.zones[${index}].bounds: zone extends outside movementBounds`);
        }
        validZones.push({ id: zone.zoneId || zone.id || `#${index}`, bounds: zb });
      });
      for (let i = 0; i < validZones.length; i += 1) {
        for (let j = i + 1; j < validZones.length; j += 1) {
          const a = validZones[i].bounds;
          const b = validZones[j].bounds;
          if (a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ) {
            errors.push(`world.zones: overlapping zones "${validZones[i].id}" and "${validZones[j].id}"`);
          }
        }
      }
    }
  }

  // 14. Inspectable props
  if ("inspectableProps" in doc) {
    const propErrors = validatePropDocument(doc.inspectableProps);
    for (const e of propErrors) errors.push(`world.${e}`);
  }

  // 15. Grounding invariants for street entities
  if (isPlainObject(doc.floor) && isFiniteNumber(doc.floor.height)) {
    for (const collection of ["streetFurniture", "cars", "people", "animals"]) {
      if (!(collection in doc)) continue;
      const list = doc[collection];
      if (!Array.isArray(list)) {
        errors.push(`world.${collection}: expected an array`);
        continue;
      }
      list.forEach((entry, index) => {
        if (!isPlainObject(entry) || !("position" in entry)) return;
        if (!isNumberTuple(entry.position, 3)) {
          errors.push(`world.${collection}[${index}].position: expected [x, y, z] finite numbers`);
          return;
        }
        if (entry.position[1] < floorHeight - 0.01) {
          errors.push(
            `world.${collection}[${index}].position: y (${entry.position[1]}) is below floor height (${floorHeight})`
          );
        }
      });
    }
  }

  const summary = {
    id: isWorldId(doc.id) ? doc.id : null,
    name: typeof doc.name === "string" ? doc.name : null,
    realmType: effectiveRealm || null,
    sceneKind,
    counts: {
      buildings: buildings.length,
      homes: homes.length,
      portals: portals.length,
      zones: zoneCount,
      cars: cars.length,
      streetFurniture: Array.isArray(doc.streetFurniture) ? doc.streetFurniture.length : 0,
      people: Array.isArray(doc.people) ? doc.people.length : 0
    }
  };

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    summary
  };
}

export function describeWorldValidation(result) {
  if (!isPlainObject(result)) return "World validation unavailable: invalid result.";
  if (result.ok) {
    const id = result.summary?.id ?? "unknown";
    const realm = result.summary?.realmType ?? "untyped";
    const kind = result.summary?.sceneKind ?? "open";
    return `World "${id}" valid (${realm}, ${kind}).`;
  }
  const first = Array.isArray(result.errors) && result.errors.length ? result.errors[0] : "unknown error";
  return `World validation failed (${result.errors?.length ?? 0} error(s)): ${first}`;
}
