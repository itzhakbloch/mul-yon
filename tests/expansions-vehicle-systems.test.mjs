import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_SHIP_SYSTEMS,
  DEFAULT_SUB_SYSTEMS,
  VEHICLE_SYSTEMS_VERSION,
  applyDockMaintenance,
  computeAutopilotSteering,
  createMaintenanceLedger,
  createSpaceshipSystems,
  createSubmarineSystems,
  describeVehicleSystems,
  evaluateDockingAlignment,
  getMaintenanceSummary,
  normalizeMaintenanceLedger,
  normalizeSpaceshipSystems,
  normalizeSubmarineSystems,
  recordMaintenance,
  requestDocking,
  restoreVehicleSystems,
  snapshotVehicleSystems,
  stepSpaceshipSystems,
  stepSubmarineSystems
} from "../public/src/expansion-systems/vehicle-systems.js";
import {
  quatForward,
  quatFromAxisAngle,
  quatIdentity,
  quatMultiply,
  quatNormalize
} from "../public/src/vehicles/spaceship-controller.js";

const frozen = value => JSON.stringify(value);
const approx = (a, b, epsilon = 1e-9) => Math.abs(a - b) <= epsilon;

test("submarine battery draw is conserved, clamped, and recharged at docks", () => {
  const start = createSubmarineSystems({ battery: 0.5 });
  assert.equal(start.version, VEHICLE_SYSTEMS_VERSION);
  const draw = DEFAULT_SUB_SYSTEMS.thrustDrainPerSecond + DEFAULT_SUB_SYSTEMS.floodlightDrainPerSecond + DEFAULT_SUB_SYSTEMS.sonarDrainPerSecond;
  const powered = stepSubmarineSystems(start, { thrust: 1, floodlight: true, sonar: true }, { depth: 10 }, 0.1);
  assert.ok(approx(powered.battery, 0.5 - draw * 0.1, 1e-12));
  assert.equal(stepSubmarineSystems(start, {}, { depth: 10 }, 0.1).battery, 0.5);
  assert.ok(stepSubmarineSystems(start, { docked: true }, {}, 0.1).battery > 0.5);
  let drained = createSubmarineSystems({ battery: 0.01 });
  for (let step = 0; step < 200; step += 1) {
    drained = stepSubmarineSystems(drained, { thrust: 1, floodlight: true }, { depth: 90, maxDepth: 140 }, 0.1);
    assert.ok(drained.battery >= 0 && Number.isFinite(drained.battery));
  }
  assert.equal(drained.battery, 0);
  assert.ok(drained.warnings.includes("low-battery"));
});

test("oxygen is unlimited in the shallow Safe Zone and drains in the deep trench", () => {
  const start = createSubmarineSystems({ oxygen: 0.5 });
  const shallow = stepSubmarineSystems(start, {}, { safeZone: true, depth: 20 }, 0.1);
  assert.equal(shallow.oxygen, 0.5, "protected shallow reef does not consume air");
  assert.ok(shallow.warnings.includes("protected-zone"));
  const deep = stepSubmarineSystems(start, {}, { safeZone: false, depth: 120, maxDepth: 140 }, 0.1);
  assert.ok(deep.oxygen < 0.5);
  const deepButSafe = stepSubmarineSystems(start, {}, { safeZone: true, depth: 120, maxDepth: 140 }, 0.1);
  assert.ok(deepButSafe.oxygen < 0.5, "Safe Zone only protects the shallow band");
  assert.ok(stepSubmarineSystems(start, { docked: true }, { oxygen: 0 }, 0.1).oxygen > 0.5);
});

test("emergency ascent is soft: oxygen floors, ballast surfaces, hull never wipes out", () => {
  let state = createSubmarineSystems({ oxygen: 0.04, hull: 0.8 });
  state = stepSubmarineSystems(state, {}, { depth: 130, maxDepth: 140, safeZone: false, surfaceY: 0 }, 0.1);
  assert.equal(state.emergency.active, true);
  assert.equal(state.status, "emergency-surface");
  assert.ok(state.oxygen >= DEFAULT_SUB_SYSTEMS.emergencyOxygenFloor);
  assert.ok(state.ballastTrim > 0);
  for (let step = 0; step < 200; step += 1) {
    state = stepSubmarineSystems(state, {}, { depth: 130, maxDepth: 140, safeZone: false, surfaceY: 0 }, 0.1);
    assert.ok(state.oxygen >= DEFAULT_SUB_SYSTEMS.emergencyOxygenFloor - 1e-12);
    assert.ok(state.hull >= 0);
  }
  assert.equal(state.ballastTrim, 1);
  assert.ok(state.hull > 0, "no punitive wipeout");

  let stressed = createSubmarineSystems({ hull: 1 });
  for (let step = 0; step < 200; step += 1) stressed = stepSubmarineSystems(stressed, {}, { depth: 140, maxDepth: 140, safeZone: false }, 0.1);
  assert.ok(stressed.hull < 1 && stressed.hull > 0);
  const protectedHull = stepSubmarineSystems(createSubmarineSystems({ hull: 0.5 }), {}, { depth: 140, maxDepth: 140, safeZone: true }, 0.1);
  assert.equal(protectedHull.hull, 0.5, "Safe Zone never damages the hull");
  const repaired = stepSubmarineSystems(createSubmarineSystems({ hull: 0.5 }), { docked: true }, {}, 0.1);
  assert.ok(repaired.hull > 0.5);
});

test("submarine ballast trim responds smoothly", () => {
  let state = createSubmarineSystems();
  for (let step = 0; step < 10; step += 1) state = stepSubmarineSystems(state, { trim: 1 }, {}, 0.1);
  assert.equal(state.ballastTrim, 1);
  for (let step = 0; step < 20; step += 1) state = stepSubmarineSystems(state, { trim: -1 }, {}, 0.1);
  assert.equal(state.ballastTrim, -1);
});

test("spaceship fuel, boost capacitor, and thermal curve are bounded", () => {
  let ship = createSpaceshipSystems({ fuel: 1 });
  const burned = stepSpaceshipSystems(ship, { throttle: 1 }, {}, 0.1);
  assert.ok(approx(burned.fuel, 0.998, 1e-12));
  const boosted = stepSpaceshipSystems(ship, { throttle: 1, boost: true }, {}, 0.1);
  assert.ok(boosted.fuel < burned.fuel);
  assert.ok(boosted.boostCapacitor < 1);
  const recharged = stepSpaceshipSystems(boosted, {}, { solarFlux: 1 }, 0.1);
  assert.ok(recharged.fuel > boosted.fuel);
  assert.ok(recharged.boostCapacitor > boosted.boostCapacitor);
  assert.ok(stepSpaceshipSystems(ship, { docked: true }, {}, 0.1).fuel >= 1);
  let empty = createSpaceshipSystems({ fuel: 0.001 });
  for (let step = 0; step < 200; step += 1) {
    empty = stepSpaceshipSystems(empty, { throttle: 1, boost: true }, {}, 0.1);
    assert.ok(empty.fuel >= 0 && empty.boostCapacitor >= 0);
  }
  assert.equal(empty.fuel, 0);
  assert.ok(empty.boostCapacitor >= 0 && empty.boostCapacitor <= 1);
  const noFuelBoost = stepSpaceshipSystems(createSpaceshipSystems({ fuel: 0, boostCapacitor: 0.5 }), { boost: true }, {}, 0.1);
  assert.equal(noFuelBoost.boostCapacitor, 0.5, "holding boost on empty tanks neither drains nor recharges");
});

test("atmosphere entry heats the shield and vacuum or dock cools it", () => {
  let entry = createSpaceshipSystems();
  for (let step = 0; step < 40; step += 1) {
    entry = stepSpaceshipSystems(entry, {}, { atmosphereDensity: 1, speed: 60 }, 0.1);
  }
  assert.ok(entry.heatShield.temperature > 0.9, `temperature ${entry.heatShield.temperature}`);
  assert.ok(entry.heatShield.integrity < 1, "shield wears under thermal load");
  assert.ok(entry.warnings.includes("thermal-load"));

  const protectedEntry = createSpaceshipSystems();
  let guarded = protectedEntry;
  for (let step = 0; step < 40; step += 1) guarded = stepSpaceshipSystems(guarded, {}, { atmosphereDensity: 1, speed: 60, safeZone: true }, 0.1);
  assert.equal(guarded.heatShield.integrity, 1, "Safe Zone protects the shield");

  let cooled = entry;
  for (let step = 0; step < 40; step += 1) cooled = stepSpaceshipSystems(cooled, {}, { atmosphereDensity: 0, speed: 0 }, 0.1);
  assert.ok(cooled.heatShield.temperature < entry.heatShield.temperature);
  const docked = stepSpaceshipSystems(entry, { docked: true }, {}, 0.1);
  assert.ok(docked.heatShield.integrity > entry.heatShield.integrity);
  assert.ok(docked.heatShield.temperature < entry.heatShield.temperature);
});

test("docking alignment accepts only the full cone matrix", () => {
  const station = { id: "orbital-station-alpha", position: [0, 0, 0], velocity: [0, 0, 0], dockingAxis: [0, 0, 1], up: [0, 1, 0] };
  const aligned = evaluateDockingAlignment({ position: [0, 0, 5], velocity: [0, 0, 0], orientation: quatIdentity() }, station);
  assert.equal(aligned.ok, true, aligned.reasons.join(","));
  assert.ok(approx(aligned.range, 5));
  assert.ok(approx(aligned.pitchError, 0, 1e-12));
  assert.ok(approx(aligned.yawError, 0, 1e-12));
  assert.ok(approx(aligned.rollError, 0, 1e-12));

  const far = evaluateDockingAlignment({ position: [0, 0, 100], orientation: quatIdentity() }, station);
  assert.ok(far.reasons.includes("range"));
  const fast = evaluateDockingAlignment({ position: [0, 0, 5], velocity: [8, 0, 0], orientation: quatIdentity() }, station);
  assert.ok(fast.reasons.includes("relative-velocity"));
  const yawed = evaluateDockingAlignment({ position: [0, 0, 5], orientation: quatFromAxisAngle([0, 1, 0], 0.4) }, station);
  assert.ok(yawed.reasons.includes("yaw"));
  const pitched = evaluateDockingAlignment({ position: [0, 0, 5], orientation: quatFromAxisAngle([1, 0, 0], 0.4) }, station);
  assert.ok(pitched.reasons.includes("pitch"));
  const rolled = evaluateDockingAlignment({ position: [0, 0, 5], orientation: quatFromAxisAngle([0, 0, 1], 0.4) }, station);
  assert.ok(rolled.reasons.includes("roll"));
  assert.equal(evaluateDockingAlignment({}, null).reasons[0], "no-station");

  const latched = requestDocking(createSpaceshipSystems(), aligned, station);
  assert.equal(latched.docking.latched, true);
  assert.equal(latched.docking.stationId, "orbital-station-alpha");
  assert.equal(requestDocking(createSpaceshipSystems(), yawed, station).docking.latched, false);

  const stepped = stepSpaceshipSystems(
    createSpaceshipSystems(),
    { dockRequest: true },
    { vehicle: { position: [0, 0, 5], velocity: [0, 0, 0], orientation: quatIdentity() }, station },
    0.1
  );
  assert.equal(stepped.docking.latched, true);
  assert.equal(stepped.status, "docked");
});

test("autopilot steering points at the waypoint and converges", () => {
  const identity = { position: [0, 0, 0], orientation: quatIdentity() };
  const ahead = computeAutopilotSteering(identity, [0, 0, -20]);
  assert.ok(approx(ahead.pitch, 0, 1e-9));
  assert.ok(approx(ahead.yaw, 0, 1e-9));
  assert.ok(ahead.throttle > 0);
  assert.equal(ahead.arrived, false);
  const right = computeAutopilotSteering(identity, [20, 0, 0]);
  assert.ok(right.yaw < 0, "positive yaw command rotates right under the +Y convention");
  const above = computeAutopilotSteering(identity, [0, 20, 0]);
  assert.ok(above.pitch > 0.5);
  const arrived = computeAutopilotSteering(identity, [0.5, 0, 0]);
  assert.equal(arrived.arrived, true);
  assert.equal(arrived.throttle, 0);
  assert.deepEqual(computeAutopilotSteering({ position: [1, 1, 1] }, [1, 1, 1]).arrived, true);

  const waypoint = [30, 6, -40];
  let vehicle = { position: [0, 2, 0], orientation: quatIdentity() };
  let reached = false;
  for (let step = 0; step < 3000; step += 1) {
    const steering = computeAutopilotSteering(vehicle, waypoint);
    if (steering.arrived) {
      reached = true;
      break;
    }
    let orientation = quatNormalize(quatMultiply(vehicle.orientation, quatFromAxisAngle([1, 0, 0], steering.pitch * 0.05)));
    orientation = quatNormalize(quatMultiply(orientation, quatFromAxisAngle([0, 1, 0], steering.yaw * 0.05)));
    const forwardVector = quatForward(orientation);
    const forward = [forwardVector.x, forwardVector.y, forwardVector.z];
    const speed = Math.max(1, steering.throttle * 20);
    vehicle = {
      position: vehicle.position.map((value, axis) => value + forward[axis] * speed * 0.1),
      orientation
    };
  }
  assert.equal(reached, true, `autopilot converged at ${vehicle.position.map(v => v.toFixed(1))}`);
});

test("maintenance ledger restores at dock without ever decreasing hull", () => {
  const damaged = normalizeMaintenanceLedger({ version: 1, hullIntegrity: 0.4, nextEntryId: 1, entries: [] });
  const repaired = applyDockMaintenance(damaged, { hull: 1, source: "harbor-dive-dock" });
  assert.equal(repaired.ledger.hullIntegrity, 1);
  assert.ok(approx(repaired.restored.hull, 0.6));
  assert.equal(repaired.entry.kind, "repair");
  assert.equal(repaired.entry.source, "harbor-dive-dock");
  const again = applyDockMaintenance(repaired.ledger, { hull: 0.5 });
  assert.equal(again.entry, null);
  assert.equal(again.restored.hull, 0);
  const lower = applyDockMaintenance(createMaintenanceLedger(), { hull: 0.2 });
  assert.equal(lower.ledger.hullIntegrity, 1, "dock maintenance never damages");
  assert.equal(lower.entry, null);
  const recorded = recordMaintenance(recordMaintenance(createMaintenanceLedger(), { kind: "recharge", amount: 0.5 }), { kind: "inspection", source: "crew" });
  assert.deepEqual(recorded.entries.map(entry => entry.id), ["maint-1", "maint-2"]);
  assert.equal(getMaintenanceSummary(recorded).entryCount, 2);
  assert.deepEqual(normalizeMaintenanceLedger(null), createMaintenanceLedger());
});

test("vehicle systems serialize, clamp dt, and stay deterministic", () => {
  const sub = stepSubmarineSystems(createSubmarineSystems({ battery: 0.6 }), { thrust: 1, trim: 0.5 }, { depth: 30 }, 0.05);
  const subSnapshot = snapshotVehicleSystems(sub);
  assert.deepEqual(JSON.parse(JSON.stringify(subSnapshot)), subSnapshot);
  assert.deepEqual(restoreVehicleSystems(subSnapshot), normalizeSubmarineSystems(sub));
  const ship = stepSpaceshipSystems(createSpaceshipSystems(), { throttle: 0.8, boost: true }, { atmosphereDensity: 0.4, speed: 20 }, 0.05);
  assert.deepEqual(restoreVehicleSystems(snapshotVehicleSystems(ship)), normalizeSpaceshipSystems(ship));
  assert.equal(restoreVehicleSystems(null), null);
  assert.equal(restoreVehicleSystems({ version: 99 }), null);
  assert.equal(snapshotVehicleSystems({ kind: "hoverboard" }), null);

  const before = frozen(sub);
  const a = stepSubmarineSystems(sub, { thrust: 1 }, { depth: 60 }, 0.1);
  const b = stepSubmarineSystems(sub, { thrust: 1 }, { depth: 60 }, 0.1);
  assert.deepEqual(a, b);
  assert.equal(frozen(sub), before);
  assert.deepEqual(stepSubmarineSystems(sub, { thrust: 1 }, { depth: 60 }, 5), stepSubmarineSystems(sub, { thrust: 1 }, { depth: 60 }, 0.1));
  assert.deepEqual(stepSubmarineSystems(sub, { thrust: 1 }, { depth: 60 }, 0), normalizeSubmarineSystems(sub));
  assert.ok(describeVehicleSystems(sub).includes("Submarine systems"));
  assert.ok(describeVehicleSystems(ship).includes("Spaceship systems"));
  assert.equal(describeVehicleSystems(null), "No vehicle systems.");
  assert.equal(DEFAULT_SHIP_SYSTEMS.docking.radius, 12);
});
