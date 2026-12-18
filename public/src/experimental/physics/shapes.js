/**
 * Shape constructors, layer bitflags, and strict validators.
 * Pure, zero-dependency, no DOM.
 */

import { assertFinite, assertNonNegative, assertPositive, wrapAngle } from './math.js';

export const LAYERS = Object.freeze({
  NONE: 0,
  WORLD: 1 << 0,
  PROP: 1 << 1,
  CHARACTER: 1 << 2,
  VEHICLE: 1 << 3,
  TRIGGER: 1 << 4,
  PROJECTILE: 1 << 5,
  ALL: 0xffff,
});

export const DEFAULT_LAYER = LAYERS.WORLD;

export function isValidLayerBits(value) {
  return Number.isInteger(value) && value >= 0 && value <= LAYERS.ALL;
}

export function assertLayerBits(value, label = 'layer') {
  if (!isValidLayerBits(value)) {
    throw new TypeError(`${label} must be an integer bitmask in [0, 0xffff]`);
  }
  return value;
}

export function matchesMask(layer, mask) {
  assertLayerBits(layer, 'layer');
  assertLayerBits(mask, 'mask');
  return (layer & mask) !== 0;
}

function assertPlainObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
  return value;
}

function assertAllowedKeys(obj, allowed, label) {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      throw new TypeError(`${label} has unknown key "${key}"`);
    }
  }
}

export function createAabb({ halfX, halfY, halfZ }) {
  const input = assertPlainObject({ halfX, halfY, halfZ }, 'aabb');
  // Validate through explicit args object pattern used by caller; also support direct.
  assertPositive(halfX, 'halfX');
  assertPositive(halfY, 'halfY');
  assertPositive(halfZ, 'halfZ');
  return Object.freeze({ kind: 'aabb', halfX, halfY, halfZ });
}

export function createSphere({ radius }) {
  assertPositive(radius, 'radius');
  return Object.freeze({ kind: 'sphere', radius });
}

export function createCylinder({ radius, halfY }) {
  assertPositive(radius, 'radius');
  assertPositive(halfY, 'halfY');
  return Object.freeze({ kind: 'cylinder', radius, halfY });
}

export function createObb2d({ halfX, halfZ, halfY, rotation = 0 }) {
  assertPositive(halfX, 'halfX');
  assertPositive(halfZ, 'halfZ');
  assertPositive(halfY, 'halfY');
  assertFinite(rotation, 'rotation');
  return Object.freeze({ kind: 'obb2d', halfX, halfZ, halfY, rotation: wrapAngle(rotation) });
}

const SHAPE_ALLOWED_KEYS = {
  aabb: new Set(['kind', 'halfX', 'halfY', 'halfZ']),
  sphere: new Set(['kind', 'radius']),
  cylinder: new Set(['kind', 'radius', 'halfY']),
  obb2d: new Set(['kind', 'halfX', 'halfZ', 'halfY', 'rotation']),
};

export function validateShape(shape) {
  assertPlainObject(shape, 'shape');
  if (typeof shape.kind !== 'string') {
    throw new TypeError('shape.kind must be a string');
  }
  const allowed = SHAPE_ALLOWED_KEYS[shape.kind];
  if (!allowed) {
    throw new TypeError(`unknown shape kind "${shape.kind}"`);
  }
  assertAllowedKeys(shape, allowed, `shape(${shape.kind})`);
  switch (shape.kind) {
    case 'aabb':
      return createAabb(shape);
    case 'sphere':
      return createSphere(shape);
    case 'cylinder':
      return createCylinder(shape);
    case 'obb2d':
      return createObb2d(shape);
    default:
      throw new TypeError(`unsupported shape kind "${shape.kind}"`);
  }
}

export function getShapeBounds(shape, position = { x: 0, y: 0, z: 0 }) {
  const s = shape?.kind ? shape : validateShape(shape);
  assertFinite(position.x, 'position.x');
  assertFinite(position.y, 'position.y');
  assertFinite(position.z, 'position.z');
  switch (s.kind) {
    case 'aabb':
      return {
        minX: position.x - s.halfX, maxX: position.x + s.halfX,
        minY: position.y - s.halfY, maxY: position.y + s.halfY,
        minZ: position.z - s.halfZ, maxZ: position.z + s.halfZ,
      };
    case 'sphere': {
      const r = s.radius;
      return {
        minX: position.x - r, maxX: position.x + r,
        minY: position.y - r, maxY: position.y + r,
        minZ: position.z - r, maxZ: position.z + r,
      };
    }
    case 'cylinder':
      return {
        minX: position.x - s.radius, maxX: position.x + s.radius,
        minY: position.y - s.halfY, maxY: position.y + s.halfY,
        minZ: position.z - s.radius, maxZ: position.z + s.radius,
      };
    case 'obb2d': {
      // Conservative AABB for a Y-rotated OBB in XZ.
      const c = Math.abs(Math.cos(s.rotation));
      const sn = Math.abs(Math.sin(s.rotation));
      const ex = c * s.halfX + sn * s.halfZ;
      const ez = sn * s.halfX + c * s.halfZ;
      return {
        minX: position.x - ex, maxX: position.x + ex,
        minY: position.y - s.halfY, maxY: position.y + s.halfY,
        minZ: position.z - ez, maxZ: position.z + ez,
      };
    }
    default:
      throw new TypeError(`unknown shape kind "${s.kind}"`);
  }
}

export function cloneShape(shape) {
  return validateShape(shape);
}
