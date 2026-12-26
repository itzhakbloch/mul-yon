import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { resolveWorldZone } from "../public/src/core/worlds/zone-rules.js";
import {
  SPARRING_MAX_DELTA_SECONDS,
  SPARRING_MAX_ROUNDS,
  acceptSparringConsent,
  consumeSparringRespawn,
  createSparringRingState,
  declineSparringConsent,
  describeSparringRing,
  forfeitSparringRing,
  getSparringRingPrompt,
  stepSparringRing,
  validateSparringRingState
} from "../public/src/sparring-ring.js";

const worlds = [
  ["atlantic-ave", "../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json", "back-lot-arena"],
  ["greenpoint", "../public/worlds/era/1980s/nyc/brooklyn/greenpoint.json", "riverfront-ring"]
].map(([id, path, ringId]) => ({ id, ringId, data: JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) }));

const inRing = { x: 0, z: -40 };
const inSafe = { x: 0, z: -35 };
const outside = { x: 0, z: -46 };

function step(state, data, position, deltaSeconds = 0) {
  return stepSparringRing(state, { zoneDocument: data.zones, position, deltaSeconds });
}

function prompted(world = worlds[0]) {
  const result = step(createSparringRingState(), world.data, inRing);
  assert.equal(result.ok, true);
  assert.equal(result.state.status, "prompt");
  return result.state;
}

function active(world = worlds[0], options = {}) {
  const accepted = acceptSparringConsent(prompted(world), {
    zoneDocument: world.data.zones,
    position: inRing,
    ...options
  });
  assert.equal(accepted.ok, true, accepted.errors.join("; "));
  return accepted.state;
}

test("entering a combat ring only opens the explicit consent prompt", () => {
  for (const world of worlds) {
    let state = createSparringRingState();
    for (let frame = 0; frame < 60; frame += 1) state = step(state, world.data, inRing, 0.25).state;
    assert.equal(state.status, "prompt", `${world.id}: combat must never start automatically`);
    assert.equal(state.zoneId, world.ringId);
    assert.equal(state.round, 0);
    assert.equal(state.respawnPending, false);
    assert.deepEqual(state.respawn, { x: 0, z: -35 });
    assert.ok(getSparringRingPrompt(state).label.includes("SPAR"));
  }
});

test("explicit opt-in starts round one through the zone-rules permission check", () => {
  const world = worlds[0];
  const state = prompted(world);
  const accepted = acceptSparringConsent(state, { zoneDocument: world.data.zones, position: inRing });
  assert.equal(accepted.ok, true);
  assert.equal(accepted.permission.allowed, true);
  assert.equal(accepted.permission.zoneId, world.ringId);
  assert.equal(accepted.state.status, "active");
  assert.equal(accepted.state.round, 1);
  assert.equal(accepted.state.roundSecondsLeft, accepted.state.roundSeconds);
  assert.match(getSparringRingPrompt(accepted.state).label, /SPARRING 1\/3/);
});

test("consent is refused when the player is no longer inside the ring", () => {
  const world = worlds[0];
  const state = prompted(world);
  const refused = acceptSparringConsent(state, { zoneDocument: world.data.zones, position: inSafe });
  assert.equal(refused.ok, false);
  assert.match(refused.errors[0], /remain inside the ring/);
  assert.equal(refused.state.status, "prompt");
});

test("round timer advances rounds and completes the bout", () => {
  const world = worlds[0];
  let state = createSparringRingState({ roundSeconds: 5, maxRounds: 2 });
  state = step(state, world.data, inRing).state;
  state = acceptSparringConsent(state, { zoneDocument: world.data.zones, position: inRing }).state;
  assert.equal(state.round, 1);
  for (let tick = 0; tick < 20; tick += 1) state = step(state, world.data, inRing, 0.25).state;
  assert.equal(state.round, 2);
  assert.equal(state.lastEvent, "round-advanced");
  assert.equal(state.roundSecondsLeft, 5);
  for (let tick = 0; tick < 20; tick += 1) state = step(state, world.data, inRing, 0.25).state;
  assert.equal(state.status, "completed");
  assert.equal(state.respawnPending, true);
  const consumed = consumeSparringRespawn(state);
  assert.equal(consumed.ok, true);
  assert.deepEqual(consumed.respawn, { x: 0, z: -35 });
  assert.equal(consumed.state.status, "idle");
  assert.equal(consumed.state.lastEvent, "respawned");
});

test("stepping into the Safe Promenade immediately cancels an active bout", () => {
  for (const world of worlds) {
    const state = active(world);
    const cancelled = step(state, world.data, inSafe, 0.1);
    assert.equal(cancelled.ok, true);
    assert.equal(cancelled.state.status, "idle");
    assert.equal(cancelled.state.lastEvent, "cancelled");
    assert.equal(cancelled.state.round, 0);
    assert.equal(cancelled.state.respawnPending, false);
    assert.equal(getSparringRingPrompt(cancelled.state), null);
  }
});

test("declining keeps the offer closed until the player leaves the ring", () => {
  const world = worlds[0];
  const declined = declineSparringConsent(prompted(world));
  assert.equal(declined.ok, true);
  assert.equal(declined.state.status, "declined");
  const stillDeclined = step(declined.state, world.data, inRing, 0.1);
  assert.equal(stillDeclined.state.status, "declined");
  const left = step(stillDeclined.state, world.data, inSafe, 0.1);
  assert.equal(left.state.status, "idle");
  assert.equal(left.state.lastEvent, "left-ring");
  const declinedTwice = declineSparringConsent(left.state);
  assert.equal(declinedTwice.ok, false);
});

test("forfeit returns the zone respawn point and clears the bout", () => {
  const world = worlds[1];
  const state = active(world);
  const forfeited = forfeitSparringRing(state);
  assert.equal(forfeited.ok, true);
  assert.equal(forfeited.state.status, "forfeited");
  assert.equal(forfeited.state.respawnPending, true);
  assert.equal(describeSparringRing(forfeited.state).includes("forfeited"), true);
  const consumed = consumeSparringRespawn(forfeited.state);
  assert.equal(consumed.ok, true);
  assert.deepEqual(consumed.respawn, { x: 0, z: -35 });
  assert.equal(consumeSparringRespawn(consumed.state).ok, false);
  const repeated = forfeitSparringRing(consumed.state);
  assert.equal(repeated.ok, false);
});

test("respawn points always resolve outside the combat arena", () => {
  for (const world of worlds) {
    const state = prompted(world);
    const resolution = resolveWorldZone(world.data.zones, state.respawn);
    assert.equal(resolution.ok, true);
    assert.notEqual(resolution.zoneType, "combat", `${world.id}: respawn must not land in combat`);
    assert.equal(resolution.zoneId, world.id === "atlantic-ave" ? "avenue-promenade" : "greenpoint-promenade");
  }
});

test("frame delta is capped so tab stalls cannot skip a whole bout", () => {
  const world = worlds[0];
  const state = active(world);
  const stepped = step(state, world.data, inRing, 30);
  assert.equal(stepped.ok, true);
  assert.equal(stepped.state.roundSecondsLeft, state.roundSecondsLeft - SPARRING_MAX_DELTA_SECONDS);
});

test("state transitions are deterministic and never mutate the input", () => {
  const world = worlds[0];
  const state = active(world);
  const snapshot = JSON.parse(JSON.stringify(state));
  const first = step(state, world.data, inRing, 0.1);
  const second = step(state, world.data, inRing, 0.1);
  assert.deepEqual(first.state, second.state);
  assert.deepEqual(state, snapshot);
  assert.notEqual(first.state, state);
});

test("invalid states and contexts are rejected with exact errors", () => {
  const world = worlds[0];
  const state = prompted(world);
  assert.ok(validateSparringRingState({ ...state, status: "fighting" }).some(error => error.includes("state.status")));
  assert.ok(validateSparringRingState({ ...state, extra: true }).some(error => error.includes("state.extra")));
  assert.ok(validateSparringRingState(null).length > 0);
  const badPosition = stepSparringRing(state, { zoneDocument: world.data.zones, position: { x: "0", z: -40 } });
  assert.equal(badPosition.ok, false);
  assert.ok(badPosition.errors.some(error => error.includes("context.position")));
  const badDelta = stepSparringRing(state, { zoneDocument: world.data.zones, position: inRing, deltaSeconds: -1 });
  assert.equal(badDelta.ok, false);
  assert.ok(badDelta.errors.some(error => error.includes("context.deltaSeconds")));
  const badZones = stepSparringRing(state, { zoneDocument: {}, position: inRing });
  assert.equal(badZones.ok, false);
  const badState = stepSparringRing({ version: 99 }, { zoneDocument: world.data.zones, position: inRing });
  assert.equal(badState.ok, false);
});

test("round configuration is bounded", () => {
  assert.equal(createSparringRingState({ maxRounds: 99 }).maxRounds, SPARRING_MAX_ROUNDS);
  assert.equal(createSparringRingState({ maxRounds: 0 }).maxRounds, 1);
  assert.equal(createSparringRingState({ roundSeconds: 1 }).roundSeconds, 5);
  assert.equal(createSparringRingState({ roundSeconds: 9999 }).roundSeconds, 600);
});

test("leaving to open world also ends a bout and prompts reset cleanly", () => {
  const world = worlds[0];
  const activeState = active(world);
  const left = step(activeState, world.data, outside, 0.1);
  assert.equal(left.state.status, "idle");
  assert.equal(left.state.lastEvent, "cancelled");
  const promptedState = prompted(world);
  const walkedOut = step(promptedState, world.data, outside, 0.1);
  assert.equal(walkedOut.state.status, "idle");
  assert.equal(walkedOut.state.lastEvent, "left-ring");
});
