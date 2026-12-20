// Deep vehicle systems for submarine and spaceship: energy, oxygen, thermal,
// docking alignment, autopilot steering, and a shared maintenance ledger.
// Pure and platform-neutral: no DOM, WebGL, storage, network, or wall clock.

import { quatForward, quatNormalize, quatUp } from "../vehicles/spaceship-controller.js";

export const VEHICLE_SYSTEMS_VERSION = 1;

export const DEFAULT_SUB_SYSTEMS = Object.freeze({
  thrustDrainPerSecond: 0.035,
  floodlightDrainPerSecond: 0.008,
  sonarDrainPerSecond: 0.02,
  dockRechargePerSecond: 0.12,
  oxygenDrainPerSecond: 1 / 1800,
  oxygenRefillPerSecond: 0.25,
  shallowDepth: 50,
  lowOxygenThreshold: 0.25,
  emergencyOxygenThreshold: 0.05,
  emergencyOxygenFloor: 0.02,
  hullStressPressure: 0.75,
  hullStressRate: 0.02,
  hullRepairPerSecond: 0.05,
  ballastResponse: 2,
  lowBatteryThreshold: 0.2,
  hullWarningThreshold: 0.6,
  maxStepSeconds: 0.1
});

export const DEFAULT_SHIP_SYSTEMS = Object.freeze({
  throttleBurnPerSecond: 0.02,
  boostBurnPerSecond: 0.05,
  boostCapacitorDrainPerSecond: 0.4,
  boostCapacitorRechargePerSecond: 0.15,
  solarRechargePerSecond: 0.01,
  dockRechargePerSecond: 0.2,
  heatRiseFactor: 0.0004,
  heatRiseRate: 0.5,
  heatCoolRate: 0.3,
  shieldStressTemperature: 0.7,
  shieldStressRate: 0.05,
  shieldRepairPerSecond: 0.1,
  lowFuelThreshold: 0.2,
  maxStepSeconds: 0.1,
  docking: Object.freeze({
    radius: 12,
    maxRelativeVelocity: 2.5,
    maxPitch: 0.15,
    maxYaw: 0.15,
    maxRoll: 0.2
  }),
  autopilot: Object.freeze({
    arriveRadius: 2,
    slowRadius: 30,
    rotationGain: 1.5
  })
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function numberOr(value, fallback) {
  return isFiniteNumber(value) ? value : fallback;
}

function triple(value, fallback = [0, 0, 0]) {
  if (!Array.isArray(value) || value.length < 3) return [...fallback];
  return [numberOr(value[0], fallback[0]), numberOr(value[1], fallback[1]), numberOr(value[2], fallback[2])];
}

function normalize3(v) {
  const magnitude = Math.hypot(v[0], v[1], v[2]);
  return magnitude > 1e-12 ? [v[0] / magnitude, v[1] / magnitude, v[2] / magnitude] : [0, 0, 1];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function resolveConfig(defaults, config) {
  const resolved = { ...defaults };
  if (!isPlainObject(config)) return resolved;
  for (const [key, fallback] of Object.entries(defaults)) {
    if (key === "docking" || key === "autopilot") {
      if (isPlainObject(config[key])) resolved[key] = { ...fallback, ...config[key] };
    } else if (isFiniteNumber(config[key])) {
      resolved[key] = config[key];
    }
  }
  return resolved;
}

// ---------------------------------------------------------------------------
// Submarine systems
// ---------------------------------------------------------------------------

export function createSubmarineSystems(options = {}) {
  return {
    version: VEHICLE_SYSTEMS_VERSION,
    kind: "submarine",
    battery: clamp(numberOr(options.battery, 1), 0, 1),
    oxygen: clamp(numberOr(options.oxygen, 1), 0, 1),
    hull: clamp(numberOr(options.hull, 1), 0, 1),
    ballastTrim: clamp(numberOr(options.ballastTrim, 0), -1, 1),
    emergency: { active: options.emergency === true, targetY: null },
    status: "nominal",
    warnings: []
  };
}

export function normalizeSubmarineSystems(state) {
  if (!isPlainObject(state) || state.version !== VEHICLE_SYSTEMS_VERSION || state.kind !== "submarine") {
    return createSubmarineSystems();
  }
  return {
    ...createSubmarineSystems(state),
    emergency: {
      active: state.emergency?.active === true,
      targetY: isFiniteNumber(state.emergency?.targetY) ? state.emergency.targetY : null
    },
    warnings: Array.isArray(state.warnings) ? state.warnings.filter(warning => typeof warning === "string") : []
  };
}

/**
 * One submarine systems step. Safe shallow reef zones never drain air;
 * the deep trench drains slowly, refills at docks/buoys, and triggers a
 * non-punitive emergency ascent instead of a failure state.
 */
export function stepSubmarineSystems(systems, input = {}, environment = {}, dt = 0, config = DEFAULT_SUB_SYSTEMS) {
  const current = normalizeSubmarineSystems(systems);
  const settings = resolveConfig(DEFAULT_SUB_SYSTEMS, config);
  const delta = clamp(numberOr(dt, 0), 0, settings.maxStepSeconds);
  if (delta === 0) return current;
  const controls = isPlainObject(input) ? input : {};
  const env = isPlainObject(environment) ? environment : {};
  const thrust = clamp(numberOr(controls.thrust, 0), 0, 1);
  const floodlight = controls.floodlight === true;
  const sonar = controls.sonar === true;
  const docked = controls.docked === true || env.docked === true;
  const surfaceBuoy = controls.surfaceBuoy === true || env.surfaceBuoy === true;
  const safeZone = env.safeZone === true;
  const depth = Math.max(0, numberOr(env.depth, 0));
  const maxDepth = Math.max(1, numberOr(env.maxDepth, 140));
  const protectedShallow = safeZone && depth <= settings.shallowDepth;

  const draw = thrust * settings.thrustDrainPerSecond + (floodlight ? settings.floodlightDrainPerSecond : 0) + (sonar ? settings.sonarDrainPerSecond : 0);
  let battery = current.battery;
  if (docked || surfaceBuoy) battery += settings.dockRechargePerSecond * delta;
  else battery -= draw * delta;
  battery = clamp(battery, 0, 1);

  let oxygen = current.oxygen;
  if (docked || surfaceBuoy) oxygen += settings.oxygenRefillPerSecond * delta;
  else if (!protectedShallow) oxygen -= settings.oxygenDrainPerSecond * delta;
  oxygen = clamp(oxygen, 0, 1);

  const pressure = clamp(depth / maxDepth, 0, 1);
  let hull = current.hull;
  if (docked) hull += settings.hullRepairPerSecond * delta;
  else if (!safeZone && pressure > settings.hullStressPressure) {
    hull -= (pressure - settings.hullStressPressure) * settings.hullStressRate * delta;
  }
  hull = clamp(hull, 0, 1);

  const emergencyActive = current.emergency.active ||
    (oxygen <= settings.emergencyOxygenThreshold && !protectedShallow && !docked && !surfaceBuoy);
  if (emergencyActive) oxygen = Math.max(oxygen, settings.emergencyOxygenFloor);
  const targetTrim = emergencyActive ? 1 : clamp(numberOr(controls.trim, 0), -1, 1);
  const ballastTrim = clamp(
    current.ballastTrim + clamp(targetTrim - current.ballastTrim, -settings.ballastResponse * delta, settings.ballastResponse * delta),
    -1,
    1
  );

  const warnings = [];
  if (battery < settings.lowBatteryThreshold) warnings.push("low-battery");
  if (oxygen < settings.lowOxygenThreshold) warnings.push("low-oxygen");
  if (hull < settings.hullWarningThreshold) warnings.push("hull-integrity");
  if (protectedShallow) warnings.push("protected-zone");
  if (emergencyActive) warnings.push("emergency-ascent");
  const status = emergencyActive
    ? "emergency-surface"
    : hull < settings.hullWarningThreshold
      ? "hull-warning"
      : oxygen < settings.lowOxygenThreshold
        ? "low-oxygen"
        : battery < settings.lowBatteryThreshold
          ? "low-power"
          : "nominal";

  return {
    ...current,
    battery,
    oxygen,
    hull,
    ballastTrim,
    emergency: {
      active: emergencyActive,
      targetY: emergencyActive ? numberOr(env.surfaceY, 0) : null
    },
    status,
    warnings
  };
}

// ---------------------------------------------------------------------------
// Spaceship systems
// ---------------------------------------------------------------------------

export function createSpaceshipSystems(options = {}) {
  return {
    version: VEHICLE_SYSTEMS_VERSION,
    kind: "spaceship",
    fuel: clamp(numberOr(options.fuel, 1), 0, 1),
    boostCapacitor: clamp(numberOr(options.boostCapacitor, 1), 0, 1),
    heatShield: {
      integrity: clamp(numberOr(options.heatShield?.integrity, 1), 0, 1),
      temperature: clamp(numberOr(options.heatShield?.temperature, 0), 0, 1)
    },
    docking: {
      latched: options.docking?.latched === true,
      stationId: typeof options.docking?.stationId === "string" ? options.docking.stationId : null,
      alignment: null
    },
    autopilot: {
      active: false,
      waypoint: null,
      steering: { pitch: 0, yaw: 0, throttle: 0 },
      arrived: false
    },
    status: "nominal",
    warnings: []
  };
}

export function normalizeSpaceshipSystems(state) {
  if (!isPlainObject(state) || state.version !== VEHICLE_SYSTEMS_VERSION || state.kind !== "spaceship") {
    return createSpaceshipSystems();
  }
  return {
    ...createSpaceshipSystems(state),
    docking: {
      latched: state.docking?.latched === true,
      stationId: typeof state.docking?.stationId === "string" ? state.docking.stationId : null,
      alignment: isPlainObject(state.docking?.alignment) ? { ...state.docking.alignment } : null
    },
    autopilot: {
      active: state.autopilot?.active === true,
      waypoint: Array.isArray(state.autopilot?.waypoint) ? triple(state.autopilot.waypoint) : null,
      steering: {
        pitch: clamp(numberOr(state.autopilot?.steering?.pitch, 0), -1, 1),
        yaw: clamp(numberOr(state.autopilot?.steering?.yaw, 0), -1, 1),
        throttle: clamp(numberOr(state.autopilot?.steering?.throttle, 0), 0, 1)
      },
      arrived: state.autopilot?.arrived === true
    },
    warnings: Array.isArray(state.warnings) ? state.warnings.filter(warning => typeof warning === "string") : []
  };
}

function resolveShipConfig(config) {
  const resolved = resolveConfig(DEFAULT_SHIP_SYSTEMS, config);
  if (isPlainObject(config?.docking)) resolved.docking = { ...DEFAULT_SHIP_SYSTEMS.docking, ...config.docking };
  if (isPlainObject(config?.autopilot)) resolved.autopilot = { ...DEFAULT_SHIP_SYSTEMS.autopilot, ...config.autopilot };
  return resolved;
}

/**
 * One spaceship systems step: fuel, boost capacitor, thermal curve, docking,
 * and autopilot. `environment.vehicle` / `environment.station` enable docking.
 */
export function stepSpaceshipSystems(systems, input = {}, environment = {}, dt = 0, config = DEFAULT_SHIP_SYSTEMS) {
  const current = normalizeSpaceshipSystems(systems);
  const settings = resolveShipConfig(config);
  const delta = clamp(numberOr(dt, 0), 0, settings.maxStepSeconds);
  if (delta === 0) return current;
  const controls = isPlainObject(input) ? input : {};
  const env = isPlainObject(environment) ? environment : {};
  const docked = controls.docked === true || env.docked === true;
  const safeZone = env.safeZone === true;
  const throttle = clamp(numberOr(controls.throttle, 0), -1, 1);
  const wantsBoost = controls.boost === true;
  const solarFlux = clamp(numberOr(env.solarFlux, 0), 0, 1);

  let fuel = current.fuel;
  if (docked) fuel += settings.dockRechargePerSecond * delta;
  else if (solarFlux > 0) fuel += settings.solarRechargePerSecond * solarFlux * delta;
  if (!docked) fuel -= (Math.abs(throttle) * settings.throttleBurnPerSecond + (wantsBoost ? settings.boostBurnPerSecond : 0)) * delta;
  fuel = clamp(fuel, 0, 1);

  const boosting = wantsBoost && current.boostCapacitor > 0 && fuel > 0;
  let boostCapacitor = current.boostCapacitor;
  if (boosting) boostCapacitor -= settings.boostCapacitorDrainPerSecond * delta;
  else if (!wantsBoost) boostCapacitor += settings.boostCapacitorRechargePerSecond * delta;
  boostCapacitor = clamp(boostCapacitor, 0, 1);

  const speed = clamp(numberOr(env.speed, 0), 0, 500);
  const density = clamp(numberOr(env.atmosphereDensity, 0), 0, 1);
  const heatLoad = clamp(density * speed * speed * settings.heatRiseFactor, 0, 1);
  let temperature = current.heatShield.temperature;
  if (docked) temperature = Math.max(0, temperature - settings.heatCoolRate * delta * 2);
  else {
    const difference = heatLoad - temperature;
    const rate = difference >= 0 ? settings.heatRiseRate : settings.heatCoolRate;
    temperature = clamp(temperature + clamp(difference, -rate * delta, rate * delta), 0, 1);
  }
  let shieldIntegrity = current.heatShield.integrity;
  if (docked) shieldIntegrity += settings.shieldRepairPerSecond * delta;
  else if (!safeZone && temperature > settings.shieldStressTemperature) {
    shieldIntegrity -= (temperature - settings.shieldStressTemperature) * settings.shieldStressRate * delta;
  }
  shieldIntegrity = clamp(shieldIntegrity, 0, 1);

  let docking = { ...current.docking };
  if (isPlainObject(env.vehicle) && isPlainObject(env.station)) {
    const alignment = evaluateDockingAlignment(env.vehicle, env.station, settings.docking);
    docking = { ...docking, alignment };
    if (controls.dockRequest === true && alignment.ok) {
      docking = { latched: true, stationId: typeof env.station.id === "string" ? env.station.id : "station", alignment };
    }
  }

  let autopilot = { ...current.autopilot };
  if (Array.isArray(controls.autopilotWaypoint) && isPlainObject(env.vehicle)) {
    const steering = computeAutopilotSteering(env.vehicle, controls.autopilotWaypoint, settings.autopilot);
    autopilot = { active: true, waypoint: triple(controls.autopilotWaypoint), steering: { pitch: steering.pitch, yaw: steering.yaw, throttle: steering.throttle }, arrived: steering.arrived };
  }

  const warnings = [];
  if (fuel < settings.lowFuelThreshold) warnings.push("low-fuel");
  if (temperature > settings.shieldStressTemperature) warnings.push("thermal-load");
  if (shieldIntegrity < 0.6) warnings.push("heat-shield");
  if (!boosting && wantsBoost && boostCapacitor <= 0) warnings.push("boost-capacitor-empty");
  const status = docked || docking.latched
    ? "docked"
    : temperature > settings.shieldStressTemperature
      ? "thermal-warning"
      : fuel < settings.lowFuelThreshold
        ? "low-fuel"
        : "nominal";

  return {
    ...current,
    fuel,
    boostCapacitor,
    heatShield: { integrity: shieldIntegrity, temperature },
    docking,
    autopilot,
    status,
    warnings
  };
}

// ---------------------------------------------------------------------------
// Docking + autopilot
// ---------------------------------------------------------------------------

/**
 * Docking alignment in the station frame. `station.dockingAxis` points outward
 * from the port (the ship should face the opposite direction).
 */
export function evaluateDockingAlignment(vehicle = {}, station = {}, config = DEFAULT_SHIP_SYSTEMS.docking) {
  const settings = { ...DEFAULT_SHIP_SYSTEMS.docking, ...(isPlainObject(config) ? config : {}) };
  if (!isPlainObject(station) || !Array.isArray(station.position)) {
    return { ok: false, reasons: ["no-station"], range: Infinity, relativeVelocity: Infinity, pitchError: 0, yawError: 0, rollError: 0 };
  }
  const vehiclePosition = triple(vehicle.position);
  const vehicleVelocity = triple(vehicle.velocity);
  const stationPosition = triple(station.position);
  const stationVelocity = triple(station.velocity);
  const orientation = quatNormalize(vehicle.orientation);
  const forwardVector = quatForward(orientation);
  const upVector = quatUp(orientation);
  const forward = [forwardVector.x, forwardVector.y, forwardVector.z];
  const up = [upVector.x, upVector.y, upVector.z];
  const axis = normalize3(triple(station.dockingAxis, [0, 0, 1]));
  const desiredForward = [-axis[0], -axis[1], -axis[2]];
  const stationUp = normalize3(triple(station.up, [0, 1, 0]));
  const right = normalize3(cross3(desiredForward, stationUp));

  const range = Math.hypot(vehiclePosition[0] - stationPosition[0], vehiclePosition[1] - stationPosition[1], vehiclePosition[2] - stationPosition[2]);
  const relativeVelocity = Math.hypot(
    vehicleVelocity[0] - stationVelocity[0],
    vehicleVelocity[1] - stationVelocity[1],
    vehicleVelocity[2] - stationVelocity[2]
  );
  const pitchError = Math.asin(clamp(dot3(forward, stationUp), -1, 1));
  const yawError = Math.asin(clamp(dot3(forward, right), -1, 1));
  const rollError = Math.atan2(dot3(up, right), dot3(up, stationUp));

  const reasons = [];
  if (range > settings.radius) reasons.push("range");
  if (relativeVelocity > settings.maxRelativeVelocity) reasons.push("relative-velocity");
  if (Math.abs(pitchError) > settings.maxPitch) reasons.push("pitch");
  if (Math.abs(yawError) > settings.maxYaw) reasons.push("yaw");
  if (Math.abs(rollError) > settings.maxRoll) reasons.push("roll");
  return { ok: reasons.length === 0, reasons, range, relativeVelocity, pitchError, yawError, rollError };
}

/** Magnetic soft-capture: only a fully aligned request latches the clamp. */
export function requestDocking(systems, alignment, station = null) {
  const current = normalizeSpaceshipSystems(systems);
  if (!isPlainObject(alignment) || alignment.ok !== true) {
    return { ...current, docking: { latched: false, stationId: null, alignment: isPlainObject(alignment) ? { ...alignment } : null } };
  }
  return {
    ...current,
    docking: {
      latched: true,
      stationId: typeof station?.id === "string" ? station.id : current.docking.stationId,
      alignment: { ...alignment }
    }
  };
}

/**
 * Autopilot steering toward a waypoint. Positive pitch noses up; positive yaw
 * is applied about the vehicle's +Y axis (the caller rotates by that amount).
 */
export function computeAutopilotSteering(vehicle = {}, waypoint = [0, 0, 0], config = DEFAULT_SHIP_SYSTEMS.autopilot) {
  const settings = { ...DEFAULT_SHIP_SYSTEMS.autopilot, ...(isPlainObject(config) ? config : {}) };
  const position = triple(vehicle.position);
  const target = triple(waypoint);
  const delta = [target[0] - position[0], target[1] - position[1], target[2] - position[2]];
  const distance = Math.hypot(...delta);
  if (!(distance > 1e-6)) {
    return { pitch: 0, yaw: 0, throttle: 0, distance: 0, arrived: true, desiredDirection: [0, 0, -1] };
  }
  const desired = [delta[0] / distance, delta[1] / distance, delta[2] / distance];
  const orientation = quatNormalize(vehicle.orientation);
  const forwardVector = quatForward(orientation);
  const upVector = quatUp(orientation);
  const forward = [forwardVector.x, forwardVector.y, forwardVector.z];
  const up = [upVector.x, upVector.y, upVector.z];
  const right = normalize3(cross3(forward, up));
  const pitchError = Math.asin(clamp(dot3(desired, up), -1, 1));
  const yawError = Math.atan2(dot3(desired, right), dot3(desired, forward));
  const alignment = clamp(dot3(desired, forward), 0, 1);
  const throttle = distance <= settings.arriveRadius
    ? 0
    : clamp(alignment * clamp(distance / settings.slowRadius, 0.15, 1), 0, 1);
  return {
    pitch: clamp(pitchError * settings.rotationGain, -1, 1),
    yaw: clamp(-yawError * settings.rotationGain, -1, 1),
    throttle,
    distance,
    arrived: distance <= settings.arriveRadius,
    desiredDirection: desired
  };
}

// ---------------------------------------------------------------------------
// Shared maintenance ledger
// ---------------------------------------------------------------------------

export function createMaintenanceLedger() {
  return { version: VEHICLE_SYSTEMS_VERSION, hullIntegrity: 1, nextEntryId: 1, entries: [] };
}

export function normalizeMaintenanceLedger(ledger) {
  if (!isPlainObject(ledger) || ledger.version !== VEHICLE_SYSTEMS_VERSION) return createMaintenanceLedger();
  const entries = Array.isArray(ledger.entries)
    ? ledger.entries.filter(entry => isPlainObject(entry) && typeof entry.id === "string")
    : [];
  return {
    version: VEHICLE_SYSTEMS_VERSION,
    hullIntegrity: clamp(numberOr(ledger.hullIntegrity, 1), 0, 1),
    nextEntryId: Math.max(1, Math.floor(numberOr(ledger.nextEntryId, entries.length + 1))),
    entries: entries.map(entry => ({ ...entry }))
  };
}

/** Append one non-destructive maintenance record; hull never decreases. */
export function recordMaintenance(ledger, request = {}) {
  const current = normalizeMaintenanceLedger(ledger);
  const kind = ["repair", "recharge", "refill", "inspection"].includes(request.kind) ? request.kind : "inspection";
  const amount = clamp(numberOr(request.amount, 0), 0, 1);
  const hullIntegrity = kind === "repair" ? clamp(Math.max(current.hullIntegrity, amount), 0, 1) : current.hullIntegrity;
  const entry = {
    id: `maint-${current.nextEntryId}`,
    kind,
    amount,
    source: typeof request.source === "string" ? request.source : "dock",
    note: typeof request.note === "string" ? request.note : null
  };
  return {
    ...current,
    hullIntegrity,
    nextEntryId: current.nextEntryId + 1,
    entries: [...current.entries, entry]
  };
}

/** Restore at a safe-zone dock and record only real repairs. */
export function applyDockMaintenance(ledger, request = {}) {
  const current = normalizeMaintenanceLedger(ledger);
  const targetHull = clamp(numberOr(request.hull, 1), 0, 1);
  const restored = Math.max(0, targetHull - current.hullIntegrity);
  if (restored <= 1e-12) {
    return { ledger: current, restored: { hull: 0 }, entry: null };
  }
  const next = recordMaintenance(current, { kind: "repair", amount: targetHull, source: request.source ?? "dock", note: request.note ?? "Safe-zone dock restore" });
  return { ledger: next, restored: { hull: restored }, entry: next.entries.at(-1) };
}

export function getMaintenanceSummary(ledger) {
  const current = normalizeMaintenanceLedger(ledger);
  return {
    hullIntegrity: current.hullIntegrity,
    entryCount: current.entries.length,
    repairs: current.entries.filter(entry => entry.kind === "repair").length
  };
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

export function snapshotVehicleSystems(state) {
  if (!isPlainObject(state)) return null;
  if (state.kind === "submarine") return JSON.parse(JSON.stringify(normalizeSubmarineSystems(state)));
  if (state.kind === "spaceship") return JSON.parse(JSON.stringify(normalizeSpaceshipSystems(state)));
  return null;
}

export function restoreVehicleSystems(snapshot) {
  if (!isPlainObject(snapshot) || snapshot.version !== VEHICLE_SYSTEMS_VERSION) return null;
  if (snapshot.kind === "submarine") return normalizeSubmarineSystems(snapshot);
  if (snapshot.kind === "spaceship") return normalizeSpaceshipSystems(snapshot);
  return null;
}

export function describeVehicleSystems(state) {
  if (state?.kind === "submarine") {
    const current = normalizeSubmarineSystems(state);
    return `Submarine systems · battery ${(current.battery * 100).toFixed(0)}% · air ${(current.oxygen * 100).toFixed(0)}% · hull ${(current.hull * 100).toFixed(0)}% · ${current.status}.`;
  }
  if (state?.kind === "spaceship") {
    const current = normalizeSpaceshipSystems(state);
    return `Spaceship systems · fuel ${(current.fuel * 100).toFixed(0)}% · boost ${(current.boostCapacitor * 100).toFixed(0)}% · heat ${(current.heatShield.temperature * 100).toFixed(0)}% · ${current.status}.`;
  }
  return "No vehicle systems.";
}
