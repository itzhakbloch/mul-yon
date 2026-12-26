// Pure ambient NPC greetings for Mul-Yon's 1984 Brooklyn block.
//
// Deterministic, local, zero-PII lines chosen from the shared day period
// (patrol.js's clockHourFromPhase), the NPC's state (walking vs resting on a
// bench vs static resident), and the nearest storefront's opening status.
// Proximity selection for the `E` TALK prompt is pure as well. No DOM, WebGL,
// storage, or network access.

import { clockHourFromPhase } from "./patrol.js";
import { getClockPeriod } from "../../../../../src/companion-context.js";

export const NPC_GREETINGS_VERSION = 1;
export const NPC_TALK_RADIUS = 2.4;
export const MAX_TALK_CANDIDATES = 64;
export const MAX_GREETING_LENGTH = 180;

export const NPC_GREETING_STATES = Object.freeze(["walking", "resting", "resident"]);
export const NPC_GREETING_PERIODS = Object.freeze(["morning", "afternoon", "evening", "night"]);
export const STOREFRONT_GREETING_STATES = Object.freeze(["open", "closing-soon", "closed"]);

const GREETING_LINES = Object.freeze({
  morning: Object.freeze({
    walking: [
      "Morning! The bakery ovens have been going since five.",
      "Early air today - the avenue is still quiet.",
      "Watch the curb; the delivery trucks come through before the rush."
    ],
    resting: [
      "Just taking a bench break before the morning crowd.",
      "Five minutes on the bench, then back down the block.",
      "Nice spot to watch the street wake up."
    ],
    resident: [
      "Morning. The diner's coffee is the only thing moving faster than me.",
      "They're already sweeping the sidewalk - first ones on the block.",
      "Cool enough for a jacket, warm enough for a walk."
    ]
  }),
  afternoon: Object.freeze({
    walking: [
      "Afternoon! The lunch counter is packed, as usual.",
      "Keeping an eye on the block; it's busier than it looks.",
      "If you're headed south, mind the delivery trucks."
    ],
    resting: [
      "Taking my midday break on the bench - the shade's just right.",
      "Halfway through the route, and the bench has my name on it.",
      "A few minutes off my feet, then back to it."
    ],
    resident: [
      "Afternoon. You picked a good hour for a walk.",
      "The record shop just put out a new crate - worth a look.",
      "Sun's finally over the buildings. Makes the whole block glow."
    ]
  }),
  evening: Object.freeze({
    walking: [
      "Evening! Lamps will be on any minute now.",
      "The dinner crowd is coming in; the diner smells like pie.",
      "Cooling down fast - good night for a walk."
    ],
    resting: [
      "Evening break on the bench. The street looks better from here.",
      "Just resting while the shop lights come on.",
      "Long route today; this bench is the best part of it."
    ],
    resident: [
      "Evening. Most of the shops are closing up.",
      "You can hear the harbor from here when it's quiet.",
      "The pharmacy stays open late; the bakery does not."
    ]
  }),
  night: Object.freeze({
    walking: [
      "Late shift on the block - not much to see but the lamps.",
      "Quiet now. Just me and the cats.",
      "Keeping the route short tonight; it's chilly."
    ],
    resting: [
      "Night break on the bench. The street's asleep.",
      "Resting my feet before the last stretch.",
      "Nothing open but the diner; even the dog's gone home."
    ],
    resident: [
      "Late one. The diner's still warm if you're hungry.",
      "Lamps are doing all the work now.",
      "Quiet hours on the avenue - best time to think."
    ]
  })
});

const STOREFRONT_CLAUSES = Object.freeze({
  open: name => `${name} is still open.`,
  "closing-soon": name => `${name} is closing soon.`,
  closed: name => `${name} is dark for the night.`
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isBoundedText(value, minLength, maxLength) {
  if (typeof value !== "string") return false;
  if (/[\u0000-\u001f\u007f]/.test(value)) return false;
  return value.trim().length >= minLength && value.length <= maxLength;
}

function hashString(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function normalizeHour(value) {
  return ((value % 24) + 24) % 24;
}

/** Day period for a 24h clock hour (or a day/night phase through patrol.js). */
export function getGreetingPeriod(clockHour) {
  return getClockPeriod(normalizeHour(isFiniteNumber(clockHour) ? clockHour : 12));
}

/** Day period from a day/night phase using the shared clockHourFromPhase. */
export function getGreetingPeriodFromPhase(phase) {
  return getClockPeriod(clockHourFromPhase(isFiniteNumber(phase) ? phase : 0));
}

/**
 * Deterministic greeting for one NPC.
 *
 * `input`: `{ npcId, kind?, resting?, clockHour?, clockPhase?, storefront? }`
 * where `storefront` is `{ id, name, state }` or null.
 * Returns `{ ok, errors, greeting }` with `{ npcId, period, stateKey, text }`.
 */
export function getNpcGreeting(input) {
  const errors = [];
  if (!isPlainObject(input)) return { ok: false, errors: ["input: expected a plain object"], greeting: null };
  if (!isBoundedText(input.npcId, 1, 80)) errors.push("input.npcId: expected 1-80 printable characters");
  const kind = input.kind ?? "resident";
  if (!["patrol", "resident"].includes(kind)) errors.push("input.kind: expected patrol or resident");
  const resting = input.resting ?? false;
  if (typeof resting !== "boolean") errors.push("input.resting: expected a boolean");
  const hasHour = isFiniteNumber(input.clockHour);
  const hasPhase = isFiniteNumber(input.clockPhase);
  if (!hasHour && !hasPhase) errors.push("input.clockHour: expected a clock hour or a clockPhase");
  if (hasHour && (input.clockHour < 0 || input.clockHour > 24)) errors.push("input.clockHour: expected a number from 0 to 24");
  if (input.storefront !== undefined && input.storefront !== null) {
    const storefront = input.storefront;
    if (!isPlainObject(storefront)) {
      errors.push("input.storefront: expected null or a plain object");
    } else {
      if (!isBoundedText(storefront.name, 1, 60)) errors.push("input.storefront.name: expected 1-60 printable characters");
      if (!STOREFRONT_GREETING_STATES.includes(storefront.state)) {
        errors.push(`input.storefront.state: expected one of ${STOREFRONT_GREETING_STATES.join(", ")}`);
      }
    }
  }
  if (errors.length) return { ok: false, errors, greeting: null };

  const clockHour = hasHour ? normalizeHour(input.clockHour) : clockHourFromPhase(input.clockPhase);
  const period = getGreetingPeriod(clockHour);
  const stateKey = kind === "resident" ? "resident" : resting ? "resting" : "walking";
  const lines = GREETING_LINES[period][stateKey];
  const index = hashString(`${input.npcId}|${period}|${stateKey}`) % lines.length;
  let text = lines[index];
  if (input.storefront) {
    text += ` ${STOREFRONT_CLAUSES[input.storefront.state](input.storefront.name)}`;
  }
  if (text.length > MAX_GREETING_LENGTH) text = text.slice(0, MAX_GREETING_LENGTH - 1) + "…";
  return { ok: true, errors: [], greeting: { npcId: input.npcId, period, stateKey, text } };
}

/**
 * Nearest talkable NPC within `radius` (default 2.4m).
 *
 * `candidates`: `[{ npcId, kind?, resting?, position: [x, z] }]`;
 * `position`: `{ x, z }`.
 * Returns `{ ok, errors, target }` where `target` is null when nobody is near.
 */
export function findNearbyTalkTarget(candidates, position, options = {}) {
  const errors = [];
  if (!Array.isArray(candidates)) {
    errors.push("candidates: expected an array");
  } else if (candidates.length > MAX_TALK_CANDIDATES) {
    errors.push(`candidates: at most ${MAX_TALK_CANDIDATES} are allowed`);
  } else {
    candidates.forEach((candidate, index) => {
      if (!isPlainObject(candidate)) {
        errors.push(`candidates[${index}]: expected a plain object`);
        return;
      }
      if (!isBoundedText(candidate.npcId, 1, 80)) errors.push(`candidates[${index}].npcId: expected 1-80 printable characters`);
      if (candidate.kind !== undefined && !["patrol", "resident"].includes(candidate.kind)) {
        errors.push(`candidates[${index}].kind: expected patrol or resident`);
      }
      if (!Array.isArray(candidate.position) || candidate.position.length < 2 || !candidate.position.every(isFiniteNumber)) {
        errors.push(`candidates[${index}].position: expected [x, z] numbers`);
      }
    });
  }
  if (!isPlainObject(position) || !isFiniteNumber(position.x) || !isFiniteNumber(position.z)) {
    errors.push("position: expected { x, z } numbers");
  }
  const radius = options.radius ?? NPC_TALK_RADIUS;
  if (!isFiniteNumber(radius) || radius <= 0 || radius > 10) errors.push("options.radius: expected a number from 0 to 10");
  if (errors.length) return { ok: false, errors, target: null };

  let nearest = null;
  for (const candidate of candidates) {
    const distance = Math.hypot(candidate.position[0] - position.x, candidate.position[1] - position.z);
    if (distance > radius) continue;
    if (!nearest || distance < nearest.distance) {
      nearest = {
        npcId: candidate.npcId,
        kind: candidate.kind ?? "resident",
        resting: candidate.resting === true,
        position: [candidate.position[0], candidate.position[1]],
        distance: Math.round(distance * 1000) / 1000
      };
    }
  }
  return { ok: true, errors: [], target: nearest };
}
