/**
 * Signal Bastion — original deterministic fixed-screen abstract space defense.
 * Pure ES module: no DOM, no WebGL, no Math.random(), no Date.now(), no performance.now().
 * All randomness flows through an injected/owned mulberry32 PRNG state (uint32).
 *
 * Original theme: defend 3 relay towers with a sliding deflector turret against
 * descending geometric telemetry shards. NOT legacy fixed-shooter sprite clones.
 */

export const BASTION_VERSION = 1;
export const BASTION_STATUS = Object.freeze(["ready", "running", "paused", "won", "lost"]);

export const ARENA_W = 480;
export const ARENA_H = 640;
export const TURRET_W = 44;
export const TURRET_H = 18;
export const TURRET_Y = ARENA_H - 56;
export const TURRET_SPEED = 320;
export const SHOT_SPEED = 520;
export const SHOT_RADIUS = 3;
export const SHOT_COOLDOWN_TICKS = 10; // at 16ms ticks
export const BURST_MAX = 3; // max shots in flight
export const SHIELD_COOLDOWN_TICKS = 300; // ~4.8s
export const SHIELD_DURATION_TICKS = 45; // ~0.72s
export const TOWER_COUNT = 3;
export const TOWER_W = 54;
export const TOWER_H = 28;
export const TOWER_Y = ARENA_H - 34;
export const DEFAULT_LIVES = 3;
export const MAX_LIVES = 5;
export const MAX_SCORE = 999999;
export const MAX_TICK = 1000000;
export const STAGE_MAX = 99;
const UINT32_MAX = 0xffffffff;

function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }
function isPlainObject(value) { return Boolean(value) && typeof value === "object" && !Array.isArray(value); }
function toUint32(value) { if (!Number.isInteger(value) || value < 0 || value > UINT32_MAX) return null; return value >>> 0; }
function clone(value) { return structuredClone(value); }

export function nextRandom(rngState) {
  let t = (rngState + 0x6d2b79f5) >>> 0;
  let m = Math.imul(t ^ (t >>> 15), t | 1);
  m ^= m + Math.imul(m ^ (m >>> 7), m | 61);
  const value = ((m ^ (m >>> 14)) >>> 0) / 4294967296;
  return { value, rngState: t };
}

function normalizeSeed(seed) {
  if (seed === undefined) return 1;
  return toUint32(seed);
}

function makeTower(index) {
  const gap = ARENA_W / (TOWER_COUNT + 1);
  const x = gap * (index + 1) - TOWER_W / 2;
  return { id: index, x, y: TOWER_Y, w: TOWER_W, h: TOWER_H, hp: 3, maxHp: 3, alive: true };
}

function shardSpec(kind) {
  switch (kind) {
    case "drifter": return { kind, hp: 1, score: 40, w: 22, h: 22, speed: 42 };
    case "zigzag": return { kind, hp: 1, score: 60, w: 20, h: 20, speed: 52 };
    case "armored": return { kind, hp: 2, score: 100, w: 26, h: 26, speed: 34 };
    default: return { kind: "drifter", hp: 1, score: 40, w: 22, h: 22, speed: 42 };
  }
}

export function buildBastionWave(stage, seed) {
  const s = toUint32(seed);
  if (s === null) throw new Error("buildBastionWave: seed must be uint32");
  if (!Number.isInteger(stage) || stage < 1 || stage > STAGE_MAX) throw new Error("buildBastionWave: stage must be integer 1..99");
  let rng = (s ^ Math.imul(stage, 2246822519)) >>> 0;
  const count = Math.min(6 + stage * 2, 24);
  const shards = [];
  const cols = 6;
  const marginX = 48;
  const usableW = ARENA_W - marginX * 2;
  for (let i = 0; i < count; i += 1) {
    const roll = nextRandom(rng); rng = roll.rngState;
    const col = i % cols;
    const row = Math.floor(i / cols);
    const jitterRoll = nextRandom(rng); rng = jitterRoll.rngState;
    const jitter = (jitterRoll.value - 0.5) * 18;
    const x = marginX + (col + 0.5) * (usableW / cols) + jitter;
    const y = -40 - row * 54;
    let kind = "drifter";
    if (stage >= 2 && roll.value > 0.65) kind = "zigzag";
    if (stage >= 3 && roll.value > 0.85) kind = "armored";
    if (stage >= 5 && roll.value < 0.12) kind = "armored";
    const spec = shardSpec(kind);
    const phaseRoll = nextRandom(rng); rng = phaseRoll.rngState;
    shards.push({
      id: i,
      kind: spec.kind,
      x,
      y,
      w: spec.w,
      h: spec.h,
      hp: spec.hp,
      maxHp: spec.hp,
      score: spec.score,
      speed: spec.speed + Math.min((stage - 1) * 2, 30),
      phase: Math.floor(phaseRoll.value * 1000),
      alive: true
    });
  }
  return { shards, rngState: rng >>> 0 };
}

function createInitialState(options = {}) {
  const seed = normalizeSeed(options.seed);
  if (seed === null) throw new Error("createBastionGame: seed must be an unsigned 32-bit integer");
  const stage = options.stage === undefined ? 1 : options.stage;
  if (!Number.isInteger(stage) || stage < 1 || stage > STAGE_MAX) throw new Error("createBastionGame: stage must be integer 1..99");
  const lives = options.lives === undefined ? DEFAULT_LIVES : options.lives;
  if (!Number.isInteger(lives) || lives < 1 || lives > MAX_LIVES) throw new Error("createBastionGame: lives must be integer 1..5");
  const wave = buildBastionWave(stage, seed);
  return {
    version: BASTION_VERSION,
    status: "ready",
    seed: seed >>> 0,
    rngState: wave.rngState,
    tick: 0,
    stage,
    score: 0,
    lives,
    maxLives: lives,
    arena: { w: ARENA_W, h: ARENA_H },
    turret: { x: (ARENA_W - TURRET_W) / 2, y: TURRET_Y, w: TURRET_W, h: TURRET_H, speed: TURRET_SPEED, dir: 0, cooldown: 0 },
    towers: [makeTower(0), makeTower(1), makeTower(2)],
    shots: [],
    shards: wave.shards,
    shieldCooldown: 0,
    shieldTicks: 0,
    overchargeReady: true,
    waveCleared: false,
    events: []
  };
}

export function createBastionGame(options = {}) {
  if (!isPlainObject(options)) throw new Error("createBastionGame: options must be a plain object");
  const allowed = new Set(["seed", "stage", "lives"]);
  for (const key of Object.keys(options)) {
    if (!allowed.has(key)) throw new Error(`createBastionGame: unknown option "${key}"`);
  }
  return createInitialState(options);
}

export function validateBastionState(state) {
  const errors = [];
  if (!isPlainObject(state)) return { ok: false, errors: ["state: expected plain object"] };
  if (state.version !== BASTION_VERSION) errors.push("version: unsupported");
  if (!BASTION_STATUS.includes(state.status)) errors.push("status: invalid");
  if (!Number.isInteger(state.seed) || state.seed < 0 || state.seed > UINT32_MAX) errors.push("seed: invalid");
  if (!Number.isInteger(state.tick) || state.tick < 0 || state.tick > MAX_TICK) errors.push("tick: invalid");
  if (!Number.isInteger(state.stage) || state.stage < 1 || state.stage > STAGE_MAX) errors.push("stage: invalid");
  if (!Number.isInteger(state.score) || state.score < 0 || state.score > MAX_SCORE) errors.push("score: invalid");
  if (!Number.isInteger(state.lives) || state.lives < 0 || state.lives > MAX_LIVES) errors.push("lives: invalid");
  if (!isPlainObject(state.turret)) errors.push("turret: missing");
  if (!Array.isArray(state.towers) || state.towers.length !== TOWER_COUNT) errors.push("towers: invalid");
  if (!Array.isArray(state.shots)) errors.push("shots: missing");
  if (!Array.isArray(state.shards)) errors.push("shards: missing");
  return { ok: errors.length === 0, errors };
}

export function getBastionSnapshot(state) {
  const v = validateBastionState(state);
  if (!v.ok) return { ok: false, error: v.errors[0], code: "invalid-state", snapshot: null };
  return {
    ok: true, error: "", code: "ok",
    snapshot: {
      version: state.version,
      status: state.status,
      seed: state.seed,
      tick: state.tick,
      stage: state.stage,
      score: state.score,
      lives: state.lives,
      maxLives: state.maxLives,
      arena: { ...state.arena },
      turret: { ...state.turret },
      towers: state.towers.map((t) => ({ ...t })),
      shots: state.shots.map((s) => ({ ...s })),
      shards: state.shards.map((s) => ({ ...s })),
      shieldCooldown: state.shieldCooldown,
      shieldTicks: state.shieldTicks,
      overchargeReady: state.shieldCooldown <= 0,
      remainingShards: state.shards.filter((s) => s.alive).length
    }
  };
}

function cloneState(state) { return clone(state); }
function withEvents(state, events) { state.events = events; return state; }

export function startBastionGame(state) {
  const v = validateBastionState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (state.status !== "ready") return { ok: false, code: "invalid-transition", error: "start: only allowed from ready", state };
  const next = cloneState(state);
  next.status = "running";
  return { ok: true, code: "ok", error: "", state: withEvents(next, [{ type: "start" }]) };
}
export function pauseBastionGame(state) {
  const v = validateBastionState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (state.status !== "running") return { ok: false, code: "invalid-transition", error: "pause: only allowed from running", state };
  const next = cloneState(state); next.status = "paused";
  return { ok: true, code: "ok", error: "", state: withEvents(next, [{ type: "pause" }]) };
}
export function resumeBastionGame(state) {
  const v = validateBastionState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (state.status !== "paused") return { ok: false, code: "invalid-transition", error: "resume: only allowed from paused", state };
  const next = cloneState(state); next.status = "running";
  return { ok: true, code: "ok", error: "", state: withEvents(next, [{ type: "resume" }]) };
}
export function setBastionDirection(state, dir) {
  const v = validateBastionState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (dir !== -1 && dir !== 0 && dir !== 1) return { ok: false, code: "invalid-direction", error: "direction: expected -1, 0, or 1", state };
  const next = cloneState(state); next.turret.dir = dir;
  return { ok: true, code: "ok", error: "", state: withEvents(next, []) };
}
export function fireBastionShot(state) {
  const v = validateBastionState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (state.status !== "running") return { ok: false, code: "invalid-transition", error: "fire: game not running", state };
  const next = cloneState(state);
  if (next.turret.cooldown > 0) return { ok: false, code: "cooldown", error: "fire: cooldown active", state };
  if (next.shots.length >= BURST_MAX) return { ok: false, code: "limit", error: "fire: max shots in flight", state };
  next.shots.push({ x: next.turret.x + next.turret.w / 2, y: next.turret.y - 4, vy: -SHOT_SPEED, r: SHOT_RADIUS, alive: true });
  next.turret.cooldown = SHOT_COOLDOWN_TICKS;
  return { ok: true, code: "ok", error: "", state: withEvents(next, [{ type: "shot" }]) };
}
export function triggerBastionPulse(state) {
  const v = validateBastionState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (state.status !== "running") return { ok: false, code: "invalid-transition", error: "pulse: game not running", state };
  if (state.shieldCooldown > 0) return { ok: false, code: "cooldown", error: "pulse: cooldown active", state };
  const next = cloneState(state);
  next.shieldTicks = SHIELD_DURATION_TICKS;
  next.shieldCooldown = SHIELD_COOLDOWN_TICKS;
  next.overchargeReady = false;
  return { ok: true, code: "ok", error: "", state: withEvents(next, [{ type: "pulse" }]) };
}
export function restartBastionGame(state, options = {}) {
  const v = validateBastionState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (!isPlainObject(options)) return { ok: false, code: "invalid-options", error: "options: expected plain object", state };
  const allowed = new Set(["seed"]);
  for (const key of Object.keys(options)) {
    if (!allowed.has(key)) return { ok: false, code: "invalid-options", error: `options.${key}: unknown field`, state };
  }
  const seed = options.seed === undefined ? state.seed : options.seed;
  const normalized = normalizeSeed(seed);
  if (normalized === null) return { ok: false, code: "invalid-options", error: "options.seed: expected unsigned 32-bit integer", state };
  const next = createInitialState({ seed: normalized, stage: 1, lives: state.maxLives });
  return { ok: true, code: "ok", error: "", state: withEvents(next, [{ type: "restart" }]) };
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
function circleHitsRect(c, r) {
  const nx = clamp(c.x, r.x, r.x + r.w);
  const ny = clamp(c.y, r.y, r.y + r.h);
  const dx = c.x - nx;
  const dy = c.y - ny;
  return (dx * dx + dy * dy) <= c.r * c.r;
}

function spawnNextWave(state) {
  state.stage += 1;
  const wave = buildBastionWave(state.stage, state.seed);
  state.shards = wave.shards;
  state.rngState = wave.rngState;
  state.shots = [];
  state.turret.cooldown = 0;
  // small deterministic bonus for clear
  state.score = clamp(state.score + 150 + state.stage * 10, 0, MAX_SCORE);
}

export function stepBastionGame(state, dtMs) {
  const v = validateBastionState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state, dtMs: 0, ticks: 0, events: [] };
  if (!Number.isFinite(dtMs)) return { ok: false, code: "invalid-dt", error: "dtMs: expected finite number", state, dtMs: 0, ticks: 0, events: [] };
  if (state.status !== "running") return { ok: false, code: "not-running", error: "step: game not running", state, dtMs: 0, ticks: 0, events: [] };

  const clamped = clamp(dtMs, 0, 250);
  const fixedMs = 16;
  let budget = clamped;
  let ticks = 0;
  const events = [];
  const next = cloneState(state);

  while (budget >= fixedMs && ticks < 100) {
    budget -= fixedMs;
    ticks += 1;
    next.tick = Math.min(next.tick + 1, MAX_TICK);

    // Turret movement
    if (next.turret.dir !== 0) {
      next.turret.x += next.turret.dir * next.turret.speed * (fixedMs / 1000);
      next.turret.x = clamp(next.turret.x, 8, next.arena.w - next.turret.w - 8);
    }
    if (next.turret.cooldown > 0) next.turret.cooldown -= 1;
    if (next.shieldCooldown > 0) {
      next.shieldCooldown -= 1;
      if (next.shieldCooldown === 0) { next.overchargeReady = true; events.push({ type: "pulse-ready" }); }
    }
    if (next.shieldTicks > 0) next.shieldTicks -= 1;

    // Shots
    for (const shot of next.shots) {
      if (!shot.alive) continue;
      shot.y += shot.vy * (fixedMs / 1000);
      if (shot.y < -20) shot.alive = false;
    }

    // Shards movement
    for (const shard of next.shards) {
      if (!shard.alive) continue;
      const t = (next.tick + shard.phase);
      let dx = 0;
      if (shard.kind === "zigzag") {
        // deterministic zigzag based on tick
        dx = (Math.floor(t / 20) % 2 === 0 ? 1 : -1) * 34 * (fixedMs / 1000);
      } else if (shard.kind === "armored") {
        dx = (Math.floor(t / 40) % 2 === 0 ? 1 : -1) * 10 * (fixedMs / 1000);
      } else {
        dx = (Math.floor(t / 50) % 2 === 0 ? 1 : -1) * 8 * (fixedMs / 1000);
      }
      shard.x += dx;
      shard.y += shard.speed * (fixedMs / 1000);
      // keep in bounds horizontally
      if (shard.x < 8) shard.x = 8;
      if (shard.x + shard.w > next.arena.w - 8) shard.x = next.arena.w - 8 - shard.w;
    }

    // Shot vs shard collisions
    for (const shot of next.shots) {
      if (!shot.alive) continue;
      for (const shard of next.shards) {
        if (!shard.alive) continue;
        if (circleHitsRect(shot, shard)) {
          shot.alive = false;
          shard.hp -= 1;
          if (shard.hp <= 0) {
            shard.alive = false;
            next.score = clamp(next.score + shard.score, 0, MAX_SCORE);
            events.push({ type: "shard-destroyed", kind: shard.kind, score: shard.score });
          } else {
            events.push({ type: "shard-hit", kind: shard.kind });
          }
          break;
        }
      }
    }

    // Shield pulse damages nearby shards
    if (next.shieldTicks > 0) {
      const pulseRadius = 90;
      const cx = next.turret.x + next.turret.w / 2;
      const cy = next.turret.y;
      for (const shard of next.shards) {
        if (!shard.alive) continue;
        const sx = shard.x + shard.w / 2;
        const sy = shard.y + shard.h / 2;
        const dx = sx - cx;
        const dy = sy - cy;
        if (dx * dx + dy * dy <= pulseRadius * pulseRadius) {
          shard.hp -= 1;
          if (shard.hp <= 0) {
            shard.alive = false;
            next.score = clamp(next.score + shard.score, 0, MAX_SCORE);
            events.push({ type: "shard-destroyed", kind: shard.kind, score: shard.score, by: "pulse" });
          } else {
            events.push({ type: "shard-hit", kind: shard.kind, by: "pulse" });
          }
        }
      }
    }

    // Shard vs tower / bottom
    for (const shard of next.shards) {
      if (!shard.alive) continue;
      let impacted = false;
      for (const tower of next.towers) {
        if (!tower.alive) continue;
        if (rectsOverlap(shard, tower)) {
          tower.hp -= 1;
          shard.alive = false;
          impacted = true;
          if (tower.hp <= 0) { tower.hp = 0; tower.alive = false; events.push({ type: "tower-destroyed", towerId: tower.id }); }
          else { events.push({ type: "tower-hit", towerId: tower.id, hp: tower.hp }); }
          break;
        }
      }
      if (impacted) continue;
      if (shard.y + shard.h >= next.arena.h - 8) {
        shard.alive = false;
        next.lives -= 1;
        events.push({ type: "breach", lives: next.lives });
        if (next.lives <= 0) {
          next.lives = 0;
          next.status = "lost";
          events.push({ type: "gameover" });
          break;
        }
      }
    }

    // Cleanup dead shots
    next.shots = next.shots.filter((s) => s.alive && s.y > -30);

    // Wave clear
    if (next.status === "running" && next.shards.every((s) => !s.alive)) {
      if (next.stage >= STAGE_MAX) {
        next.status = "won";
        events.push({ type: "win" });
        break;
      } else {
        spawnNextWave(next);
        events.push({ type: "stage-clear", stage: next.stage });
      }
    }

    // Lose if all towers destroyed
    if (next.status === "running" && next.towers.every((t) => !t.alive)) {
      next.status = "lost";
      next.lives = 0;
      events.push({ type: "gameover", reason: "towers" });
      break;
    }

    if (next.status !== "running") break;
  }

  return { ok: true, code: "ok", error: "", state: withEvents(next, events), dtMs: clamped, ticks, events };
}

export function serializeBastionState(state) {
  const v = validateBastionState(state);
  if (!v.ok) throw new Error(`serializeBastionState: ${v.errors[0]}`);
  return JSON.stringify(state);
}
export function parseBastionState(raw) {
  if (typeof raw !== "string") return { ok: false, error: "parseBastionState: expected JSON string", state: null };
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return { ok: false, error: "parseBastionState: invalid JSON", state: null }; }
  const v = validateBastionState(parsed);
  if (!v.ok) return { ok: false, error: `parseBastionState: ${v.errors[0]}`, state: null };
  return { ok: true, error: "", state: parsed };
}
