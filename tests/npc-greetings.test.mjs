import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { clockHourFromPhase } from "../public/worlds/packages/brooklyn-1984/src/data/patrol.js";
import {
  MAX_GREETING_LENGTH,
  MAX_TALK_CANDIDATES,
  NPC_GREETING_PERIODS,
  NPC_GREETING_STATES,
  NPC_TALK_RADIUS,
  findNearbyTalkTarget,
  getGreetingPeriod,
  getGreetingPeriodFromPhase,
  getNpcGreeting
} from "../public/worlds/packages/brooklyn-1984/src/data/npc-greetings.js";

const worlds = [
  "../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json",
  "../public/worlds/era/1980s/nyc/brooklyn/greenpoint.json"
].map(path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")));

const BASE = { npcId: "patrol-walker-1", kind: "patrol", clockHour: 9 };

test("periods follow the shared clock helper", () => {
  assert.deepEqual(
    [0, 4.9, 5, 11.9, 12, 16.9, 17, 20.9, 21, 23].map(getGreetingPeriod),
    ["night", "night", "morning", "morning", "afternoon", "afternoon", "evening", "evening", "night", "night"]
  );
  assert.equal(getGreetingPeriod(24), "night", "24h wraps to midnight");
  assert.equal(getGreetingPeriod(-1), "night", "negative hours wrap");
  assert.equal(getGreetingPeriod("dawn"), "afternoon", "invalid hours fall back to noon");
  for (const phase of [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 0.99]) {
    assert.equal(getGreetingPeriodFromPhase(phase), getGreetingPeriod(clockHourFromPhase(phase)));
  }
});

test("greetings are deterministic per NPC, period, and state", () => {
  const first = getNpcGreeting(BASE);
  const second = getNpcGreeting(BASE);
  assert.equal(first.ok, true, first.errors.join("; "));
  assert.deepEqual(first.greeting, second.greeting);
  assert.equal(first.greeting.period, "morning");
  assert.equal(first.greeting.stateKey, "walking");
  assert.ok(NPC_GREETING_PERIODS.includes(first.greeting.period));
  assert.ok(NPC_GREETING_STATES.includes(first.greeting.stateKey));
  const texts = new Set();
  for (let index = 0; index < 12; index += 1) {
    const result = getNpcGreeting({ ...BASE, npcId: `patrol-${index}` });
    assert.equal(result.ok, true);
    texts.add(result.greeting.text);
  }
  assert.ok(texts.size >= 2, "different NPCs should not all say the same line");
});

test("period, resting, and resident states change the greeting", () => {
  const morning = getNpcGreeting({ ...BASE, clockHour: 9 }).greeting;
  const night = getNpcGreeting({ ...BASE, clockHour: 23 }).greeting;
  assert.notEqual(morning.period, night.period);
  assert.notEqual(morning.text, night.text);

  const walking = getNpcGreeting({ ...BASE, resting: false }).greeting;
  const resting = getNpcGreeting({ ...BASE, resting: true }).greeting;
  assert.equal(walking.stateKey, "walking");
  assert.equal(resting.stateKey, "resting");
  assert.notEqual(walking.text, resting.text);

  const resident = getNpcGreeting({ ...BASE, npcId: "resident-4", kind: "resident", resting: true }).greeting;
  assert.equal(resident.stateKey, "resident", "residents ignore the bench-rest flag");
});

test("the shared clock phase drives the same period as an explicit hour", () => {
  for (const phase of [0, 0.2, 0.45, 0.62, 0.8]) {
    const byPhase = getNpcGreeting({ npcId: BASE.npcId, kind: BASE.kind, clockPhase: phase });
    const byHour = getNpcGreeting({ ...BASE, clockHour: clockHourFromPhase(phase) });
    assert.equal(byPhase.ok, true);
    assert.deepEqual(byPhase.greeting, byHour.greeting);
  }
});

test("nearby storefront status is folded into the greeting", () => {
  const base = getNpcGreeting({ ...BASE }).greeting.text;
  const open = getNpcGreeting({ ...BASE, storefront: { id: "marina-diner", name: "Marina Diner", state: "open" } }).greeting.text;
  const closing = getNpcGreeting({ ...BASE, storefront: { id: "marina-diner", name: "Marina Diner", state: "closing-soon" } }).greeting.text;
  const closed = getNpcGreeting({ ...BASE, storefront: { id: "marina-diner", name: "Marina Diner", state: "closed" } }).greeting.text;
  assert.ok(open.startsWith(base));
  assert.match(open, /Marina Diner is still open\./);
  assert.match(closing, /Marina Diner is closing soon\./);
  assert.match(closed, /Marina Diner is dark for the night\./);
});

test("greeting text is bounded and carries no personal data", () => {
  for (const clockHour of [3, 8, 14, 19, 23]) {
    for (const resting of [false, true]) {
      for (const npcId of ["patrol-walker-1", "resident-12", "greenpoint-patrol-2"]) {
        const result = getNpcGreeting({
          npcId,
          kind: npcId.startsWith("resident") ? "resident" : "patrol",
          resting,
          clockHour,
          storefront: { id: "corner-pharmacy", name: "Corner Pharmacy", state: "closed" }
        });
        assert.equal(result.ok, true);
        assert.ok(result.greeting.text.length <= MAX_GREETING_LENGTH);
        assert.ok(!/[\u0000-\u001f\u007f]/.test(result.greeting.text));
        assert.ok(!/\d/.test(result.greeting.text), "no street numbers or ages leak into ambient lines");
        assert.ok(!result.greeting.text.includes("@"));
      }
    }
  }
});

test("invalid greeting inputs are rejected with exact errors", () => {
  const cases = [
    [null, "input: expected a plain object"],
    [{ ...BASE, npcId: "" }, "input.npcId"],
    [{ ...BASE, kind: "dog" }, "input.kind"],
    [{ ...BASE, resting: "yes" }, "input.resting"],
    [{ npcId: "patrol-1" }, "input.clockHour"],
    [{ ...BASE, clockHour: 40 }, "input.clockHour"],
    [{ ...BASE, storefront: { name: "", state: "open" } }, "input.storefront.name"],
    [{ ...BASE, storefront: { name: "Shop", state: "sale" } }, "input.storefront.state"],
    [{ ...BASE, storefront: "marina-diner" }, "input.storefront"]
  ];
  for (const [input, expected] of cases) {
    const result = getNpcGreeting(input);
    assert.equal(result.ok, false, `expected rejection for ${expected}`);
    assert.ok(result.errors.some(error => error.startsWith(expected)), `missing ${expected}: ${result.errors.join("; ")}`);
    assert.equal(result.greeting, null);
  }
});

test("the nearest talk candidate within 2.4m wins", () => {
  const candidates = [
    { npcId: "far", kind: "patrol", resting: false, position: [0, 5] },
    { npcId: "near", kind: "resident", resting: false, position: [1, 1] },
    { npcId: "edge", kind: "patrol", resting: true, position: [0, NPC_TALK_RADIUS] }
  ];
  const result = findNearbyTalkTarget(candidates, { x: 0, z: 0 });
  assert.equal(result.ok, true);
  assert.equal(result.target.npcId, "near");
  assert.ok(Math.abs(result.target.distance - Math.hypot(1, 1)) < 1e-3);
  assert.equal(result.target.kind, "resident");

  const atEdge = findNearbyTalkTarget([{ npcId: "edge", position: [0, NPC_TALK_RADIUS] }], { x: 0, z: 0 });
  assert.equal(atEdge.target.npcId, "edge", "the radius boundary is inclusive");
  const beyondEdge = findNearbyTalkTarget([{ npcId: "edge", position: [0, NPC_TALK_RADIUS + 0.01] }], { x: 0, z: 0 });
  assert.equal(beyondEdge.target, null);
  assert.deepEqual(findNearbyTalkTarget([], { x: 0, z: 0 }).target, null);
  assert.equal(findNearbyTalkTarget([{ npcId: "x", position: [0, 1] }], { x: 0, z: 0 }, { radius: 5 }).target.npcId, "x");
});

test("talk target selection validates candidates and copies its result", () => {
  assert.equal(findNearbyTalkTarget(null, { x: 0, z: 0 }).ok, false);
  assert.equal(findNearbyTalkTarget([], null).ok, false);
  const bad = findNearbyTalkTarget([{ npcId: "", position: [0, "x"] }], { x: 0, z: 0 });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some(error => error.includes("candidates[0].npcId")));
  assert.ok(bad.errors.some(error => error.includes("candidates[0].position")));
  const tooMany = findNearbyTalkTarget(new Array(MAX_TALK_CANDIDATES + 1).fill({ npcId: "x", position: [0, 0] }), { x: 0, z: 0 });
  assert.equal(tooMany.ok, false);
  assert.equal(findNearbyTalkTarget([], { x: 0, z: 0 }, { radius: 50 }).ok, false);

  const candidates = [{ npcId: "near", kind: "patrol", resting: true, position: [1, 1] }];
  const snapshot = JSON.parse(JSON.stringify(candidates));
  const first = findNearbyTalkTarget(candidates, { x: 0, z: 0 });
  const second = findNearbyTalkTarget(candidates, { x: 0, z: 0 });
  assert.deepEqual(first.target, second.target);
  assert.deepEqual(candidates, snapshot);
  assert.notEqual(first.target.position, candidates[0].position);
});

test("real Brooklyn residents and walkers produce greetings", () => {
  for (const data of worlds) {
    const candidates = (data.people || []).map((person, index) => ({
      npcId: person.id || `resident-${index}`,
      kind: person.patrol ? "patrol" : "resident",
      resting: false,
      position: [person.position[0], person.position[2]]
    }));
    const anchor = candidates[0];
    const target = findNearbyTalkTarget(candidates, { x: anchor.position[0], z: anchor.position[1] }).target;
    assert.ok(target);
    const sign = data.storefrontHours?.storefronts?.[0];
    const greeting = getNpcGreeting({
      npcId: target.npcId,
      kind: target.kind,
      resting: target.resting,
      clockHour: 12,
      storefront: sign ? { id: sign.storefrontId, name: sign.storefrontId, state: "open" } : null
    });
    assert.equal(greeting.ok, true);
    assert.ok(greeting.greeting.text.length > 10);
  }
});
