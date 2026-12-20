import test from "node:test";
import assert from "node:assert/strict";

import {
  BASTION_STATUS,
  BASTION_VERSION,
  DEFAULT_LIVES,
  SHIELD_COOLDOWN_TICKS,
  buildBastionWave,
  createBastionGame,
  fireBastionShot,
  getBastionSnapshot,
  parseBastionState,
  pauseBastionGame,
  restartBastionGame,
  resumeBastionGame,
  serializeBastionState,
  setBastionDirection,
  startBastionGame,
  stepBastionGame,
  triggerBastionPulse,
  validateBastionState
} from "../public/src/arcade-bastion.js";

function started(seed = 1) {
  const g = createBastionGame({ seed });
  const s = startBastionGame(g);
  assert.equal(s.ok, true);
  return s.state;
}

test("bastion constants and initial state", () => {
  assert.equal(BASTION_VERSION, 1);
  assert.deepEqual([...BASTION_STATUS], ["ready", "running", "paused", "won", "lost"]);
  const g = createBastionGame({ seed: 7, lives: 3 });
  assert.equal(g.status, "ready");
  assert.equal(g.seed, 7);
  assert.equal(g.lives, 3);
  assert.equal(g.score, 0);
  assert.equal(g.stage, 1);
  assert.equal(g.towers.length, 3);
  assert.ok(g.shards.length > 0);
  assert.equal(validateBastionState(g).ok, true);
  const snap = getBastionSnapshot(g);
  assert.equal(snap.ok, true);
  assert.equal(snap.snapshot.remainingShards, g.shards.length);
});

test("bastion wave is deterministic and stage-dependent", () => {
  const a = buildBastionWave(1, 10);
  const b = buildBastionWave(1, 10);
  const c = buildBastionWave(2, 10);
  assert.deepEqual(a, b);
  assert.notEqual(a.shards.length, c.shards.length);
  assert.ok(c.shards.some((s) => s.kind === "zigzag" || s.kind === "armored"));
});

test("bastion start/pause/resume/fire/pulse transitions", () => {
  const g = createBastionGame({ seed: 1 });
  assert.equal(fireBastionShot(g).ok, false);
  const s = startBastionGame(g).state;
  assert.equal(s.status, "running");
  const p = pauseBastionGame(s).state;
  assert.equal(p.status, "paused");
  const r = resumeBastionGame(p).state;
  assert.equal(r.status, "running");
  const fired = fireBastionShot(r);
  assert.equal(fired.ok, true);
  assert.equal(fired.state.shots.length, 1);
  // cooldown blocks immediate second shot
  const fired2 = fireBastionShot(fired.state);
  assert.equal(fired2.ok, false);
  const pulse = triggerBastionPulse(r);
  assert.equal(pulse.ok, true);
  assert.equal(pulse.state.shieldTicks > 0, true);
  assert.equal(pulse.state.shieldCooldown, SHIELD_COOLDOWN_TICKS);
  assert.equal(triggerBastionPulse(pulse.state).ok, false);
});

test("bastion determinism: same seed + inputs = same state", () => {
  function play(seed) {
    let s = started(seed);
    for (let i = 0; i < 300; i += 1) {
      const dir = i % 40 < 20 ? 1 : -1;
      s = setBastionDirection(s, dir).state;
      if (i % 15 === 0) {
        const f = fireBastionShot(s);
        if (f.ok) s = f.state;
      }
      if (i === 50) {
        const p = triggerBastionPulse(s);
        if (p.ok) s = p.state;
      }
      const r = stepBastionGame(s, 16);
      assert.equal(r.ok, true);
      s = r.state;
      if (s.status !== "running") break;
    }
    return s;
  }
  const a = play(33);
  const b = play(33);
  const c = play(34);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test("bastion dt clamp prevents spiral on extreme spike", () => {
  let s = started(1);
  const before = structuredClone(s);
  const r = stepBastionGame(s, 5000);
  assert.equal(r.ok, true);
  assert.equal(r.dtMs, 250);
  assert.ok(r.ticks <= 16);
  assert.ok(r.state.tick <= before.tick + 16);
  assert.equal(Number.isFinite(r.state.turret.x), true);
  for (const shard of r.state.shards) {
    assert.equal(Number.isFinite(shard.x), true);
    assert.equal(Number.isFinite(shard.y), true);
  }
  const bad = stepBastionGame(started(1), Number.NaN);
  assert.equal(bad.ok, false);
});

test("bastion shot can destroy a shard and award score", () => {
  let s = started(2);
  // Place a weak shard directly above turret and fire.
  s.shards = [{ id: 0, kind: "drifter", x: s.turret.x + 10, y: s.turret.y - 60, w: 22, h: 22, hp: 1, maxHp: 1, score: 40, speed: 0, phase: 0, alive: true }];
  const fired = fireBastionShot(s);
  assert.equal(fired.ok, true);
  s = fired.state;
  let destroyed = false;
  for (let i = 0; i < 30; i += 1) {
    const r = stepBastionGame(s, 16);
    assert.equal(r.ok, true);
    s = r.state;
    if (r.events.some((e) => e.type === "shard-destroyed")) { destroyed = true; break; }
  }
  assert.equal(destroyed, true);
  assert.ok(s.score >= 40);
});

test("bastion tower destruction / breach leads to gameover", () => {
  let s = started(3);
  // Force a shard onto a tower.
  s.shards = [{ id: 0, kind: "drifter", x: s.towers[0].x, y: s.towers[0].y - 1, w: 22, h: 22, hp: 1, maxHp: 1, score: 40, speed: 200, phase: 0, alive: true }];
  s.towers[0].hp = 1;
  s.towers[1].alive = false; s.towers[1].hp = 0;
  s.towers[2].alive = false; s.towers[2].hp = 0;
  s.lives = 1;
  let over = false;
  for (let i = 0; i < 20; i += 1) {
    const r = stepBastionGame(s, 16);
    s = r.state;
    if (s.status === "lost") { over = true; break; }
  }
  assert.equal(over, true);
  assert.equal(s.status, "lost");
});

test("bastion restart resets cleanly and JSON round-trip works", () => {
  let s = started(4);
  s = setBastionDirection(s, 1).state;
  s = stepBastionGame(s, 16).state;
  const restarted = restartBastionGame(s, { seed: 99 });
  assert.equal(restarted.ok, true);
  assert.equal(restarted.state.status, "ready");
  assert.equal(restarted.state.seed, 99);
  assert.equal(restarted.state.score, 0);
  assert.equal(restarted.state.tick, 0);

  const json = serializeBastionState(started(5));
  const parsed = parseBastionState(json);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.state, started(5));
  assert.equal(parseBastionState("nope").ok, false);
});
