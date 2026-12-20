// Opt-in, feature-flag-gated Physics Bridge for Mul-Yon.
// Wraps the frozen deterministic 3D physics kernel behind a stable host API.
// Pure ESM: zero DOM, WebGL, storage, network, Math.random(), Date.now(), or
// performance.now() usage. Default mode is enabled: false (safe no-op passthrough).
// Do NOT auto-wire into app.js or world-renderer.js; opt in via module-registry.js
// under feature flag "physics-bridge".

import { createFixedStepper, advanceStepper, resetStepper } from "../experimental/physics/step.js";
import {
  createWorld3D,
  addBody3D,
  removeBody3D,
  getBody3D,
  stepWorld3D,
  snapshotWorld3D,
  restoreWorld3D,
  wakeBody3D
} from "../experimental/physics/rigidbody3d.js";
import {
  createHingeConstraint,
  addConstraint3D,
  removeConstraint3D,
  getConstraint3D,
  clearConstraints3D,
  stepConstraints3D
} from "../experimental/physics/constraints3d.js";
import { raycast3D } from "../experimental/physics/raycast3d.js";
import { quatRotateVec3 } from "../experimental/physics/math3d.js";

export const PHYSICS_ADAPTER_VERSION = 1;
export const PHYSICS_FEATURE_FLAG = "physics-bridge";
export const CURB_HEIGHT_METERS = 0.168;

export const PHYSICS_MODULE_CONTRACT = Object.freeze({
  id: "physics-bridge",
  version: PHYSICS_ADAPTER_VERSION,
  featureFlag: PHYSICS_FEATURE_FLAG,
  defaultEnabled: false,
  hooks: Object.freeze(["onWorldLoad", "onTick", "onDispose"])
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isFiniteVec3Obj(v) {
  return isPlainObject(v) && isFiniteNumber(v.x) && isFiniteNumber(v.y) && isFiniteNumber(v.z);
}

function isPositiveFinite(value) {
  return isFiniteNumber(value) && value > 0;
}

function cloneVec3(v) {
  return { x: v.x, y: v.y, z: v.z };
}

function cloneQuat(q) {
  return { x: q.x, y: q.y, z: q.z, w: q.w };
}

function clonePose(body) {
  return {
    id: body.id,
    position: cloneVec3(body.position),
    rotation: cloneQuat(body.rotation),
    velocity: cloneVec3(body.velocity),
    angularVelocity: cloneVec3(body.angularVelocity),
    isSleeping: Boolean(body.isSleeping),
    isStatic: Boolean(body.isStatic),
    ccd: Boolean(body.ccd)
  };
}

/**
 * Declaratively extract validated static collider specs from a Mul-Yon world JSON.
 * Rejects malformed or degenerate extents cleanly without throwing or producing NaNs.
 */
export function extractWorldStaticColliders(worldDoc, options = {}) {
  const colliders = [];
  const rejectedDetails = [];
  let rejected = 0;
  const reject = (reason) => {
    rejected += 1;
    rejectedDetails.push(reason);
  };

  if (!isPlainObject(worldDoc)) {
    reject("worldDoc: expected a plain object");
    return { colliders, rejected, rejectedDetails };
  }

  const includeGround = options.includeGround !== false;
  const includeCurbs = options.includeCurbs !== false;
  const includePier = options.includePier !== false;
  const defaultFriction = isFiniteNumber(options.friction) && options.friction >= 0 ? options.friction : 0.85;
  const defaultRestitution = isFiniteNumber(options.restitution) && options.restitution >= 0 && options.restitution <= 1
    ? options.restitution
    : 0.0;

  // 1. Ground plane from floor.height
  let floorHeight = 0;
  if (includeGround) {
    if (isPlainObject(worldDoc.floor)) {
      if (isFiniteNumber(worldDoc.floor.height)) {
        floorHeight = worldDoc.floor.height;
      } else {
        reject("floor.height: non-finite value; defaulting ground plane to 0");
      }
    }
    colliders.push({
      id: "world:ground",
      kind: "ground",
      type: "static",
      shape: { kind: "plane", normal: { x: 0, y: 1, z: 0 }, distance: floorHeight },
      friction: defaultFriction,
      restitution: defaultRestitution
    });
  } else if (isPlainObject(worldDoc.floor) && isFiniteNumber(worldDoc.floor.height)) {
    floorHeight = worldDoc.floor.height;
  }

  // index homes by buildingId so doorways stay open in static colliders
  const homesByBuilding = new Map();
  if (Array.isArray(worldDoc.homes)) {
    for (const home of worldDoc.homes) {
      if (!isPlainObject(home) || typeof home.buildingId !== "string") continue;
      if (
        isFiniteNumber(home.doorCenterZ) &&
        isPositiveFinite(home.doorwayWidth)
      ) {
        if (!homesByBuilding.has(home.buildingId)) homesByBuilding.set(home.buildingId, []);
        homesByBuilding.get(home.buildingId).push(home);
      }
    }
  }

  // 2. Buildings (split cleanly around matching home doorways)
  if (Array.isArray(worldDoc.buildings)) {
    worldDoc.buildings.forEach((b, index) => {
      const label = `buildings[${index}]`;
      if (!isPlainObject(b)) { reject(`${label}: not an object`); return; }
      const id = typeof b.id === "string" && b.id.trim() ? b.id.trim() : `building-${index}`;
      if (!Array.isArray(b.position) || b.position.length < 2 || !isFiniteNumber(b.position[0]) || !isFiniteNumber(b.position[1])) {
        reject(`${label} (${id}): invalid position`);
        return;
      }
      if (!Array.isArray(b.size) || b.size.length < 3 || !b.size.slice(0, 3).every(isPositiveFinite)) {
        reject(`${label} (${id}): invalid or degenerate size`);
        return;
      }
      const [cx, cz] = b.position;
      const [width, height, depth] = b.size;
      const minZ = cz - depth / 2;
      const maxZ = cz + depth / 2;
      const baseY = floorHeight + height / 2;
      const buildingHomes = homesByBuilding.get(id);

      if (!buildingHomes || buildingHomes.length === 0) {
        colliders.push({
          id: `building:${id}`,
          kind: "building",
          type: "static",
          shape: { kind: "box", halfX: width / 2, halfY: height / 2, halfZ: depth / 2 },
          position: { x: cx, y: baseY, z: cz },
          friction: defaultFriction,
          restitution: defaultRestitution
        });
        return;
      }

      // Split Z span around doorway openings (supports multiple doors per building)
      const openings = buildingHomes
        .map((h) => [Math.max(minZ, h.doorCenterZ - h.doorwayWidth / 2), Math.min(maxZ, h.doorCenterZ + h.doorwayWidth / 2)])
        .filter(([a, bEnd]) => bEnd > a)
        .sort((p, q) => p[0] - q[0]);

      let cursor = minZ;
      let segIndex = 0;
      for (const [openStart, openEnd] of openings) {
        if (openStart - cursor > 1e-3) {
          const segDepth = openStart - cursor;
          colliders.push({
            id: `building:${id}:seg${segIndex++}`,
            kind: "building",
            type: "static",
            shape: { kind: "box", halfX: width / 2, halfY: height / 2, halfZ: segDepth / 2 },
            position: { x: cx, y: baseY, z: cursor + segDepth / 2 },
            friction: defaultFriction,
            restitution: defaultRestitution
          });
        }
        cursor = Math.max(cursor, openEnd);
      }
      if (maxZ - cursor > 1e-3) {
        const segDepth = maxZ - cursor;
        colliders.push({
          id: `building:${id}:seg${segIndex++}`,
          kind: "building",
          type: "static",
          shape: { kind: "box", halfX: width / 2, halfY: height / 2, halfZ: segDepth / 2 },
          position: { x: cx, y: baseY, z: cursor + segDepth / 2 },
          friction: defaultFriction,
          restitution: defaultRestitution
        });
      }
    });
  }

  // 3. Explicit static walls (if authored on worldDoc.walls)
  if (Array.isArray(worldDoc.walls)) {
    worldDoc.walls.forEach((w, index) => {
      const label = `walls[${index}]`;
      if (!isPlainObject(w)) { reject(`${label}: not an object`); return; }
      const id = typeof w.id === "string" && w.id.trim() ? w.id.trim() : `wall-${index}`;
      if (!isFiniteVec3Obj(w.position)) { reject(`${label} (${id}): invalid position`); return; }
      if (!isFiniteVec3Obj(w.size) || w.size.x <= 0 || w.size.y <= 0 || w.size.z <= 0) {
        reject(`${label} (${id}): invalid or degenerate size`);
        return;
      }
      colliders.push({
        id: `wall:${id}`,
        kind: "wall",
        type: "static",
        shape: { kind: "box", halfX: w.size.x / 2, halfY: w.size.y / 2, halfZ: w.size.z / 2 },
        position: cloneVec3(w.position),
        friction: isFiniteNumber(w.friction) && w.friction >= 0 ? w.friction : defaultFriction,
        restitution: isFiniteNumber(w.restitution) && w.restitution >= 0 && w.restitution <= 1 ? w.restitution : defaultRestitution
      });
    });
  }

  // 4. Optional street curbs & waterfront pier
  if (isPlainObject(worldDoc.street)) {
    const st = worldDoc.street;
    const validStreet =
      isPositiveFinite(st.width) &&
      isPositiveFinite(st.length) &&
      isFiniteNumber(st.centerZ) &&
      isFiniteNumber(st.sidewalkWidth) &&
      st.sidewalkWidth >= 0;
    if (!validStreet) {
      reject("street: invalid dimensions");
    } else {
      if (includeCurbs && st.sidewalkWidth > 0) {
        const curbHalfY = CURB_HEIGHT_METERS / 2;
        const halfRoad = st.width / 2;
        const curbHalfX = st.sidewalkWidth / 2;
        for (const side of [-1, 1]) {
          colliders.push({
            id: `curb:${side < 0 ? "west" : "east"}`,
            kind: "curb",
            type: "static",
            shape: { kind: "box", halfX: curbHalfX, halfY: curbHalfY, halfZ: st.length / 2 },
            position: { x: side * (halfRoad + curbHalfX), y: floorHeight + curbHalfY, z: st.centerZ },
            friction: defaultFriction,
            restitution: 0.0
          });
        }
      }
      if (includePier && worldDoc.backdrop === "waterfront-pier") {
        const streetMin = st.centerZ - st.length / 2;
        const pierZ = Math.round((streetMin - 2.2) * 100) / 100;
        colliders.push({
          id: "pier:deck",
          kind: "pier",
          type: "static",
          shape: { kind: "box", halfX: 18, halfY: 0.275, halfZ: 0.9 },
          position: { x: 0, y: floorHeight + 0.275, z: pierZ },
          friction: defaultFriction,
          restitution: 0.0
        });
      }
    }
  }

  return { colliders, rejected, rejectedDetails };
}

/**
 * Create an opt-in, deterministic physics bridge wrapping the frozen 3D kernel.
 * Default enabled state is false (safe no-op passthrough).
 */
export function createPhysicsAdapter(options = {}) {
  let enabled = Boolean(options.enabled === true);
  let ccdEnabled = Boolean(options.ccdEnabled === true);
  const fixedDt = isPositiveFinite(options.fixedDt) ? options.fixedDt : 1 / 60;
  const maxFrameDt = isPositiveFinite(options.maxFrameDt) ? options.maxFrameDt : 0.1;
  const maxSubsteps = Number.isInteger(options.maxSubsteps) && options.maxSubsteps >= 1 ? options.maxSubsteps : 8;
  const solverIterations = Number.isInteger(options.solverIterations) && options.solverIterations >= 1
    ? options.solverIterations
    : 12;
  const gravity = isFiniteVec3Obj(options.gravity) ? cloneVec3(options.gravity) : { x: 0, y: -9.81, z: 0 };

  let stepper = createFixedStepper({ fixedDt, maxFrameDt, maxSubsteps });
  let world = enabled ? createWorld3D({ gravity, solverIterations }) : null;
  const staticBodyIds = new Set();
  const capsuleDrives = new Map(); // id -> { x, z }
  let lastContacts = 0;
  let lastRejected = 0;
  let lastEvents = { onEnter: [], onStay: [], onExit: [] };

  function ensureWorld() {
    if (!enabled) return null;
    if (!world) world = createWorld3D({ gravity, solverIterations });
    return world;
  }

  function clearStaticBodies() {
    if (!world) {
      staticBodyIds.clear();
      return;
    }
    for (const id of staticBodyIds) {
      removeBody3D(world, id);
    }
    staticBodyIds.clear();
  }

  function loadWorldColliders(worldDoc, loadOpts = {}) {
    if (!enabled) {
      return { ok: true, enabled: false, loaded: 0, rejected: 0, rejectedDetails: [] };
    }
    const w = ensureWorld();
    clearStaticBodies();
    const extracted = extractWorldStaticColliders(worldDoc, loadOpts);
    let loaded = 0;
    for (const spec of extracted.colliders) {
      if (w.bodies.has(spec.id)) continue;
      addBody3D(w, {
        id: spec.id,
        type: "static",
        shape: spec.shape,
        position: spec.position ?? { x: 0, y: 0, z: 0 },
        friction: spec.friction,
        restitution: spec.restitution
      });
      staticBodyIds.add(spec.id);
      loaded += 1;
    }
    lastRejected = extracted.rejected;
    return {
      ok: true,
      enabled: true,
      loaded,
      rejected: extracted.rejected,
      rejectedDetails: extracted.rejectedDetails
    };
  }

  function addDynamicBody(spec = {}) {
    if (!enabled) return { ok: false, enabled: false, id: null, error: "physics-bridge is disabled" };
    const w = ensureWorld();
    const shape = spec.shape;
    if (!isPlainObject(shape)) return { ok: false, enabled: true, id: null, error: "shape must be an object" };
    try {
      const bodyCcd = spec.ccd !== undefined
        ? Boolean(spec.ccd)
        : (shape.kind === "sphere" ? ccdEnabled : false);
      const body = addBody3D(w, {
        ...spec,
        type: "dynamic",
        ccd: bodyCcd
      });
      return { ok: true, enabled: true, id: body.id };
    } catch (error) {
      return { ok: false, enabled: true, id: null, error: error instanceof Error ? error.message : String(error) };
    }
  }

  function applyCapsuleDrives() {
    if (!world || capsuleDrives.size === 0) return;
    for (const [id, drive] of capsuleDrives.entries()) {
      const cap = getBody3D(world, id);
      if (!cap || cap.isStatic || cap.isKinematic) continue;
      if (drive.x !== 0 || drive.z !== 0) {
        wakeBody3D(world, id);
        if (drive.x > 0) cap.velocity.x = Math.max(cap.velocity.x, drive.x);
        else if (drive.x < 0) cap.velocity.x = Math.min(cap.velocity.x, drive.x);
        cap.velocity.z = drive.z;
      }
      cap.angularVelocity.x = 0;
      cap.angularVelocity.z = 0;
    }
  }

  function step(dt) {
    if (!enabled) {
      return {
        enabled: false,
        frameDt: 0,
        steps: 0,
        droppedTime: 0,
        alpha: 0,
        contacts: 0,
        events: { onEnter: [], onStay: [], onExit: [] }
      };
    }
    const w = ensureWorld();
    const safeDt = isFiniteNumber(dt) && dt >= 0 ? dt : 0;
    const hasConstraints = w.constraints instanceof Map && w.constraints.size > 0;
    const stepHooks = hasConstraints
      ? {
          beforeSolve: (cw, stepDt) => stepConstraints3D(cw, stepDt, { iterations: 10 }),
          afterSolve: (cw, stepDt) => stepConstraints3D(cw, stepDt, { iterations: 10 })
        }
      : undefined;

    const frame = advanceStepper(stepper, safeDt, (stepDt) => {
      applyCapsuleDrives();
      const res = stepWorld3D(w, stepDt, stepHooks);
      lastContacts = res.contacts;
      lastEvents = res.events;
    });

    return {
      enabled: true,
      frameDt: frame.frameDt,
      steps: frame.steps,
      droppedTime: frame.droppedTime,
      alpha: frame.alpha,
      contacts: lastContacts,
      events: lastEvents
    };
  }

  function raycast(origin, dir, maxDist = Infinity, filter = undefined) {
    const safeMax = isFiniteNumber(maxDist) && maxDist >= 0 ? maxDist : 0;
    if (!enabled || !world) {
      return { hit: false, bodyId: null, point: null, normal: null, distance: safeMax, fraction: Number.isFinite(safeMax) ? 1 : null };
    }
    if (!isFiniteVec3Obj(origin) || !isFiniteVec3Obj(dir)) {
      return { hit: false, bodyId: null, point: null, normal: null, distance: safeMax, fraction: Number.isFinite(safeMax) ? 1 : null };
    }
    if (Math.abs(dir.x) + Math.abs(dir.y) + Math.abs(dir.z) <= 1e-9) {
      return { hit: false, bodyId: null, point: null, normal: null, distance: safeMax, fraction: Number.isFinite(safeMax) ? 1 : null };
    }
    return raycast3D(world, origin, dir, safeMax, filter);
  }

  function createCurbStepCapsule(spec = {}) {
    if (!enabled) return { ok: false, enabled: false, id: null, error: "physics-bridge is disabled" };
    const w = ensureWorld();
    const id = typeof spec.id === "string" && spec.id.trim() ? spec.id.trim() : "curb-capsule";
    const radius = isPositiveFinite(spec.radius) ? spec.radius : 0.2;
    const halfHeight = isFiniteNumber(spec.halfHeight) && spec.halfHeight >= 0 ? spec.halfHeight : 0.3;
    const position = isFiniteVec3Obj(spec.position) ? cloneVec3(spec.position) : { x: 0, y: radius + halfHeight, z: 0 };
    const mass = isPositiveFinite(spec.mass) ? spec.mass : 2;
    const friction = isFiniteNumber(spec.friction) && spec.friction >= 0 ? spec.friction : 0.6;
    const angularDamping = isFiniteNumber(spec.angularDamping) ? Math.min(1, Math.max(0, spec.angularDamping)) : 0.5;
    const linearDamping = isFiniteNumber(spec.linearDamping) ? Math.min(1, Math.max(0, spec.linearDamping)) : 0.01;
    try {
      const body = addBody3D(w, {
        id,
        type: "dynamic",
        shape: { kind: "capsule", radius, halfHeight },
        position,
        mass,
        friction,
        restitution: 0.0,
        angularDamping,
        linearDamping
      });
      if (isPlainObject(spec.driveVelocity) && isFiniteNumber(spec.driveVelocity.x) && isFiniteNumber(spec.driveVelocity.z)) {
        capsuleDrives.set(id, { x: spec.driveVelocity.x, z: spec.driveVelocity.z });
      }
      return { ok: true, enabled: true, id: body.id, curbHeight: CURB_HEIGHT_METERS };
    } catch (error) {
      return { ok: false, enabled: true, id: null, error: error instanceof Error ? error.message : String(error) };
    }
  }

  function setCapsuleDrive(id, driveVelocity) {
    if (!enabled || !world) return false;
    if (!getBody3D(world, id)) return false;
    if (!driveVelocity) {
      capsuleDrives.delete(id);
      return true;
    }
    if (!isFiniteNumber(driveVelocity.x) || !isFiniteNumber(driveVelocity.z)) return false;
    capsuleDrives.set(id, { x: driveVelocity.x, z: driveVelocity.z });
    return true;
  }

  function createHingedDoor(spec = {}) {
    if (!enabled) {
      return { ok: false, enabled: false, bodyId: null, constraintId: null, getAngle: () => 0 };
    }
    const w = ensureWorld();
    const id = typeof spec.id === "string" && spec.id.trim() ? spec.id.trim() : "hinged-door";
    const bodyId = `${id}:body`;
    const constraintId = `${id}:hinge`;
    const halfX = isPositiveFinite(spec.halfX) ? spec.halfX : 0.5;
    const halfY = isPositiveFinite(spec.halfY) ? spec.halfY : 1.0;
    const halfZ = isPositiveFinite(spec.halfZ) ? spec.halfZ : 0.05;
    const anchor = isFiniteVec3Obj(spec.anchor) ? cloneVec3(spec.anchor) : { x: 0, y: halfY, z: 0 };
    const position = isFiniteVec3Obj(spec.position)
      ? cloneVec3(spec.position)
      : { x: anchor.x + halfX, y: anchor.y, z: anchor.z };
    const mass = isPositiveFinite(spec.mass) ? spec.mass : 6;
    const minAngle = isFiniteNumber(spec.minAngle) ? spec.minAngle : 0;
    const maxAngle = isFiniteNumber(spec.maxAngle) ? spec.maxAngle : (95 * Math.PI) / 180;
    const motorTargetSpeed = isFiniteNumber(spec.motorTargetSpeed) ? spec.motorTargetSpeed : 0;
    const motorMaxTorque = isFiniteNumber(spec.motorMaxTorque) && spec.motorMaxTorque >= 0 ? spec.motorMaxTorque : 0;

    try {
      addBody3D(w, {
        id: bodyId,
        type: "dynamic",
        shape: { kind: "box", halfX, halfY, halfZ },
        position,
        mass,
        friction: isFiniteNumber(spec.friction) && spec.friction >= 0 ? spec.friction : 0.6,
        restitution: 0.0,
        angularDamping: isFiniteNumber(spec.angularDamping) ? spec.angularDamping : 0.05,
        linearDamping: isFiniteNumber(spec.linearDamping) ? spec.linearDamping : 0.02
      });
      const constraint = createHingeConstraint({
        id: constraintId,
        bodyA: null,
        bodyB: bodyId,
        localAnchorA: anchor,
        localAnchorB: { x: -halfX, y: 0, z: 0 },
        localAxisA: { x: 0, y: 1, z: 0 },
        localAxisB: { x: 0, y: 1, z: 0 },
        localRefA: { x: 1, y: 0, z: 0 },
        localRefB: { x: 1, y: 0, z: 0 },
        minAngle,
        maxAngle,
        motorTargetSpeed,
        motorMaxTorque
      });
      addConstraint3D(w, constraint);

      const getAngle = () => {
        if (!world) return 0;
        const door = getBody3D(world, bodyId);
        if (!door) return 0;
        const refDoor = quatRotateVec3(door.rotation, { x: 1, y: 0, z: 0 });
        return Math.atan2(refDoor.z, refDoor.x);
      };

      return { ok: true, enabled: true, bodyId, constraintId, minAngle, maxAngle, getAngle };
    } catch (error) {
      if (getBody3D(w, bodyId)) removeBody3D(w, bodyId);
      if (getConstraint3D(w, constraintId)) removeConstraint3D(w, constraintId);
      return {
        ok: false,
        enabled: true,
        bodyId: null,
        constraintId: null,
        error: error instanceof Error ? error.message : String(error),
        getAngle: () => 0
      };
    }
  }

  function setCcdEnabled(value) {
    ccdEnabled = Boolean(value);
    if (world) {
      for (const body of world.bodies.values()) {
        if (!body.isStatic && !body.isKinematic && body.shape.kind === "sphere") {
          body.ccd = ccdEnabled;
        }
      }
    }
    return ccdEnabled;
  }

  function getBodyPose(id) {
    if (!enabled || !world) return null;
    const body = getBody3D(world, id);
    return body ? clonePose(body) : null;
  }

  function getSnapshot() {
    if (!enabled || !world) {
      return {
        adapterVersion: PHYSICS_ADAPTER_VERSION,
        enabled: false,
        ccdEnabled,
        world: null,
        stepper: null,
        staticBodyIds: [],
        capsuleDrives: []
      };
    }
    return {
      adapterVersion: PHYSICS_ADAPTER_VERSION,
      enabled: true,
      ccdEnabled,
      world: JSON.parse(JSON.stringify(snapshotWorld3D(world))),
      stepper: {
        fixedDt: stepper.fixedDt,
        maxFrameDt: stepper.maxFrameDt,
        maxSubsteps: stepper.maxSubsteps,
        accumulator: stepper.accumulator,
        elapsed: stepper.elapsed,
        frameCount: stepper.frameCount,
        stepCount: stepper.stepCount,
        lastFrameDt: stepper.lastFrameDt,
        lastSteps: stepper.lastSteps,
        lastDroppedTime: stepper.lastDroppedTime
      },
      staticBodyIds: Array.from(staticBodyIds),
      capsuleDrives: Array.from(capsuleDrives.entries()).map(([id, drive]) => [id, { x: drive.x, z: drive.z }])
    };
  }

  function restoreSnapshot(snap) {
    if (!isPlainObject(snap) || snap.adapterVersion !== PHYSICS_ADAPTER_VERSION) {
      return { ok: false, error: "invalid physics snapshot version" };
    }
    if (!snap.enabled || !snap.world) {
      enabled = false;
      ccdEnabled = Boolean(snap.ccdEnabled);
      world = null;
      staticBodyIds.clear();
      capsuleDrives.clear();
      resetStepper(stepper);
      return { ok: true, enabled: false };
    }
    enabled = true;
    ccdEnabled = Boolean(snap.ccdEnabled);
    world = restoreWorld3D(snap.world);
    staticBodyIds.clear();
    if (Array.isArray(snap.staticBodyIds)) {
      for (const id of snap.staticBodyIds) staticBodyIds.add(id);
    }
    capsuleDrives.clear();
    if (Array.isArray(snap.capsuleDrives)) {
      for (const entry of snap.capsuleDrives) {
        if (Array.isArray(entry) && isPlainObject(entry[1])) {
          capsuleDrives.set(entry[0], { x: entry[1].x, z: entry[1].z });
        }
      }
    }
    if (isPlainObject(snap.stepper)) {
      stepper = createFixedStepper({
        fixedDt: snap.stepper.fixedDt,
        maxFrameDt: snap.stepper.maxFrameDt,
        maxSubsteps: snap.stepper.maxSubsteps
      });
      stepper.accumulator = snap.stepper.accumulator;
      stepper.elapsed = snap.stepper.elapsed;
      stepper.frameCount = snap.stepper.frameCount;
      stepper.stepCount = snap.stepper.stepCount;
      stepper.lastFrameDt = snap.stepper.lastFrameDt;
      stepper.lastSteps = snap.stepper.lastSteps;
      stepper.lastDroppedTime = snap.stepper.lastDroppedTime;
    } else {
      resetStepper(stepper);
    }
    return { ok: true, enabled: true };
  }

  function getMetrics() {
    if (!enabled || !world) {
      return {
        enabled: false,
        bodyCount: 0,
        staticCount: 0,
        dynamicCount: 0,
        sleepingCount: 0,
        constraintCount: 0,
        totalSteps: 0,
        lastSubsteps: 0,
        lastDroppedTime: 0,
        lastContacts: 0,
        lastRejected: 0,
        ccdEnabled,
        time: 0
      };
    }
    let staticCount = 0;
    let dynamicCount = 0;
    let sleepingCount = 0;
    for (const body of world.bodies.values()) {
      if (body.isStatic) staticCount += 1;
      else {
        dynamicCount += 1;
        if (body.isSleeping) sleepingCount += 1;
      }
    }
    return {
      enabled: true,
      bodyCount: world.bodies.size,
      staticCount,
      dynamicCount,
      sleepingCount,
      constraintCount: world.constraints instanceof Map ? world.constraints.size : 0,
      totalSteps: stepper.stepCount,
      lastSubsteps: stepper.lastSteps,
      lastDroppedTime: stepper.lastDroppedTime,
      lastContacts,
      lastRejected,
      ccdEnabled,
      time: world.time
    };
  }

  function dispose() {
    if (world) {
      clearConstraints3D(world);
      world.bodies.clear();
      world.broadphase.cells.clear();
      world.broadphase.entries.clear();
      world.contactCache.clear();
      world.prevCollisionPairs.clear();
    }
    staticBodyIds.clear();
    capsuleDrives.clear();
    lastContacts = 0;
    lastRejected = 0;
    lastEvents = { onEnter: [], onStay: [], onExit: [] };
    resetStepper(stepper);
    return { ok: true };
  }

  return Object.freeze({
    version: PHYSICS_ADAPTER_VERSION,
    featureFlag: PHYSICS_FEATURE_FLAG,
    isEnabled: () => enabled,
    loadWorldColliders,
    addDynamicBody,
    step,
    raycast,
    createCurbStepCapsule,
    setCapsuleDrive,
    createHingedDoor,
    setCcdEnabled,
    getBodyPose,
    getSnapshot,
    restoreSnapshot,
    getMetrics,
    dispose
  });
}

/**
 * Helper returning a module-registry.js-compatible lifecycle descriptor.
 * Remains inert until the host explicitly enables featureFlag "physics-bridge".
 * Never wired into app.js automatically.
 */
export function createPhysicsModuleDescriptor(options = {}) {
  const adapter = options.adapter ?? createPhysicsAdapter({ enabled: Boolean(options.enabled === true), ...options });
  return {
    id: PHYSICS_MODULE_CONTRACT.id,
    priority: Number.isFinite(options.priority) ? options.priority : 0,
    featureFlag: PHYSICS_MODULE_CONTRACT.featureFlag,
    adapter,
    onWorldLoad(ctx) {
      if (ctx?.world?.data) adapter.loadWorldColliders(ctx.world.data);
    },
    onTick(dt) {
      adapter.step(dt);
    },
    onDispose() {
      adapter.dispose();
    }
  };
}
