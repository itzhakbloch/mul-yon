// Platform-neutral companion persona validation and pluggable adapter contract.
// This module has no DOM, WebGL, network, or provider-specific dependencies.

export const COMPANION_SCHEMA_VERSION = 1;

export const COMPANION_TOOLS = Object.freeze([
  "hint:world",
  "hint:nav",
  "hint:arcade",
  "ui:open",
  "proposal:inventory",
  "proposal:purchase",
  "proposal:schedule"
]);

export const READ_ONLY_TOOLS = Object.freeze(COMPANION_TOOLS.filter(tool => !tool.startsWith("proposal:")));

const PERSONA_KEYS = new Set([
  "id", "name", "title", "summary", "personality", "appearance",
  "voice", "roles", "permissions", "safety"
]);
const PERSONALITY_KEYS = new Set([
  "traits", "speechStyle", "greeting", "smallTalk", "arcadeHint", "navigationHint",
  "fallback", "orientation", "timeSmallTalk"
]);
const ORIENTATION_KEYS = new Set(["storefront", "interior", "returnExit", "gateway"]);
const ORIENTATION_TOKENS = {
  storefront: ["name", "side"],
  interior: ["name", "world"],
  returnExit: ["name", "world"],
  gateway: ["label"]
};
const ORIENTATION_REQUIRED_TOKENS = {
  storefront: ["name"],
  interior: ["name", "world"],
  returnExit: ["name", "world"],
  gateway: ["label"]
};
const ORIENTATION_DEFAULTS = Object.freeze({
  storefront: "You're right outside {name} on the {side} side of the street. Look for the marked WALK IN doorway and step through it to go inside.",
  interior: "You're inside {name}. Take a look around, and when you're ready to return to {world}, walk through the front door.",
  returnExit: "To leave {name}, walk back through the front door and you'll return to {world}.",
  gateway: "The gateway marked {label} is nearby. Walk through it to reach the next neighborhood."
});
const BROWNSTONE_ORIENTATION_TEMPLATE = "The doorway at {name} is on the {side} side of the street. Walk through the marked doorway to go inside.";
const TIME_SMALLTALK_PERIODS = ["morning", "afternoon", "evening", "night"];
const TIME_SMALLTALK_KEYS = new Set(TIME_SMALLTALK_PERIODS);
const APPEARANCE_KEYS = new Set(["primaryColor", "accentColor", "silhouette"]);
const VOICE_KEYS = new Set(["style", "rate", "pitch", "enabledByDefault", "provenance"]);
const PERMISSION_KEYS = new Set(["defaultTools", "confirmationRequired"]);
const SAFETY_KEYS = new Set(["ageRating", "boundaries", "fictionNote"]);
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const PERSONA_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function checkString(errors, value, path, { min = 1, max = 200 } = {}) {
  if (typeof value !== "string") {
    errors.push(`${path}: expected a string`);
    return false;
  }
  const length = value.trim().length;
  if (length < min || value.length > max) {
    errors.push(`${path}: expected ${min}-${max} characters`);
    return false;
  }
  return true;
}

function checkStringArray(errors, value, path, { min = 1, max = 8, itemMax = 120 } = {}) {
  if (!Array.isArray(value)) {
    errors.push(`${path}: expected an array of strings`);
    return;
  }
  if (value.length < min || value.length > max) {
    errors.push(`${path}: expected ${min}-${max} items`);
  }
  value.forEach((item, index) => checkString(errors, item, `${path}[${index}]`, { max: itemMax }));
}

function checkUnknownKeys(errors, value, allowed, path) {
  if (!isPlainObject(value)) {
    errors.push(`${path}: expected an object`);
    return false;
  }
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${path}.${key}: unknown field`);
  }
  return true;
}

function validateTemplate(errors, value, path, { allowedTokens, requiredTokens }) {
  if (!checkString(errors, value, path, { max: 240 })) return;
  const tokens = [...value.matchAll(/\{([a-zA-Z]+)\}/g)].map(match => match[1]);
  const stripped = value.replace(/\{([a-zA-Z]+)\}/g, "");
  if (/[{}]/.test(stripped)) {
    errors.push(`${path}: malformed template token`);
    return;
  }
  for (const token of tokens) {
    if (!allowedTokens.includes(token)) errors.push(`${path}: unknown template token {${token}}`);
  }
  for (const token of requiredTokens) {
    if (!tokens.includes(token)) errors.push(`${path}: must include {${token}}`);
  }
}

function validateOrientation(errors, orientation, path) {
  if (!checkUnknownKeys(errors, orientation, ORIENTATION_KEYS, path)) return;
  for (const key of ORIENTATION_KEYS) {
    if (!Object.hasOwn(orientation, key)) {
      errors.push(`${path}.${key}: expected a template string`);
      continue;
    }
    validateTemplate(errors, orientation[key], `${path}.${key}`, {
      allowedTokens: ORIENTATION_TOKENS[key],
      requiredTokens: ORIENTATION_REQUIRED_TOKENS[key]
    });
  }
}

function validateTimeSmallTalk(errors, timeSmallTalk, path) {
  if (!checkUnknownKeys(errors, timeSmallTalk, TIME_SMALLTALK_KEYS, path)) return;
  for (const period of TIME_SMALLTALK_PERIODS) {
    if (!Object.hasOwn(timeSmallTalk, period)) {
      errors.push(`${path}.${period}: expected an array of strings`);
      continue;
    }
    checkStringArray(errors, timeSmallTalk[period], `${path}.${period}`, { min: 1, max: 4, itemMax: 240 });
  }
}

export function validatePersona(persona, index = 0) {
  const errors = [];
  const base = `personas[${index}]`;
  if (!checkUnknownKeys(errors, persona, PERSONA_KEYS, base)) return errors;

  if (!checkString(errors, persona.id, `${base}.id`, { min: 2, max: 48 }) || !PERSONA_ID.test(persona.id)) {
    errors.push(`${base}.id: expected kebab-case identifier`);
  }
  checkString(errors, persona.name, `${base}.name`, { max: 60 });
  checkString(errors, persona.title, `${base}.title`, { max: 80 });
  checkString(errors, persona.summary, `${base}.summary`, { max: 280 });
  checkStringArray(errors, persona.roles, `${base}.roles`, { min: 1, max: 6, itemMax: 60 });

  if (checkUnknownKeys(errors, persona.personality, PERSONALITY_KEYS, `${base}.personality`)) {
    const personality = persona.personality;
    checkStringArray(errors, personality.traits, `${base}.personality.traits`, { min: 2, max: 8, itemMax: 60 });
    checkString(errors, personality.speechStyle, `${base}.personality.speechStyle`, { max: 160 });
    checkString(errors, personality.greeting, `${base}.personality.greeting`, { max: 240 });
    checkStringArray(errors, personality.smallTalk, `${base}.personality.smallTalk`, { min: 1, max: 8, itemMax: 240 });
    checkString(errors, personality.arcadeHint, `${base}.personality.arcadeHint`, { max: 240 });
    checkString(errors, personality.navigationHint, `${base}.personality.navigationHint`, { max: 240 });
    checkString(errors, personality.fallback, `${base}.personality.fallback`, { max: 240 });
    if (Object.hasOwn(personality, "orientation")) {
      validateOrientation(errors, personality.orientation, `${base}.personality.orientation`);
    }
    if (Object.hasOwn(personality, "timeSmallTalk")) {
      validateTimeSmallTalk(errors, personality.timeSmallTalk, `${base}.personality.timeSmallTalk`);
    }
  }

  if (checkUnknownKeys(errors, persona.appearance, APPEARANCE_KEYS, `${base}.appearance`)) {
    for (const key of ["primaryColor", "accentColor"]) {
      if (typeof persona.appearance[key] !== "string" || !HEX_COLOR.test(persona.appearance[key])) {
        errors.push(`${base}.appearance.${key}: expected a #rrggbb color`);
      }
    }
    checkString(errors, persona.appearance.silhouette, `${base}.appearance.silhouette`, { max: 40 });
  }

  if (checkUnknownKeys(errors, persona.voice, VOICE_KEYS, `${base}.voice`)) {
    checkString(errors, persona.voice.style, `${base}.voice.style`, { max: 120 });
    if (typeof persona.voice.rate !== "number" || persona.voice.rate < 0.5 || persona.voice.rate > 2) {
      errors.push(`${base}.voice.rate: expected a number from 0.5 to 2`);
    }
    if (typeof persona.voice.pitch !== "number" || persona.voice.pitch < 0.5 || persona.voice.pitch > 2) {
      errors.push(`${base}.voice.pitch: expected a number from 0.5 to 2`);
    }
    if (typeof persona.voice.enabledByDefault !== "boolean") {
      errors.push(`${base}.voice.enabledByDefault: expected a boolean`);
    }
    if (persona.voice.provenance !== "synthetic-original") {
      errors.push(`${base}.voice.provenance: must be synthetic-original`);
    }
  }

  if (checkUnknownKeys(errors, persona.permissions, PERMISSION_KEYS, `${base}.permissions`)) {
    const { defaultTools, confirmationRequired } = persona.permissions;
    if (!Array.isArray(defaultTools)) {
      errors.push(`${base}.permissions.defaultTools: expected an array`);
    } else {
      for (const [toolIndex, tool] of defaultTools.entries()) {
        if (!READ_ONLY_TOOLS.includes(tool)) {
          errors.push(`${base}.permissions.defaultTools[${toolIndex}]: ${JSON.stringify(tool)} is not an allowed read-only tool`);
        }
      }
    }
    if (!Array.isArray(confirmationRequired)) {
      errors.push(`${base}.permissions.confirmationRequired: expected an array`);
    } else {
      for (const [toolIndex, tool] of confirmationRequired.entries()) {
        if (!COMPANION_TOOLS.includes(tool)) {
          errors.push(`${base}.permissions.confirmationRequired[${toolIndex}]: unknown tool ${JSON.stringify(tool)}`);
        } else if (tool === "hint:world" || tool === "hint:nav" || tool === "hint:arcade") {
          errors.push(`${base}.permissions.confirmationRequired[${toolIndex}]: read-only hint tools do not need confirmation`);
        }
      }
    }
    for (const mutating of COMPANION_TOOLS.filter(tool => tool.startsWith("proposal:"))) {
      if (Array.isArray(defaultTools) && defaultTools.includes(mutating)) {
        errors.push(`${base}.permissions.defaultTools: ${mutating} requires confirmation and cannot be default`);
      }
      if (Array.isArray(confirmationRequired) && !confirmationRequired.includes(mutating)) {
        errors.push(`${base}.permissions.confirmationRequired: must include ${mutating}`);
      }
    }
  }

  if (checkUnknownKeys(errors, persona.safety, SAFETY_KEYS, `${base}.safety`)) {
    if (persona.safety.ageRating !== "all") {
      errors.push(`${base}.safety.ageRating: expected "all" for the starter catalog`);
    }
    checkStringArray(errors, persona.safety.boundaries, `${base}.safety.boundaries`, { min: 1, max: 8, itemMax: 160 });
    checkString(errors, persona.safety.fictionNote, `${base}.safety.fictionNote`, { max: 240 });
  }

  return errors;
}

export function validateCompanionCatalog(catalog) {
  const errors = [];
  if (!isPlainObject(catalog)) return ["catalog: expected an object"];
  for (const key of Object.keys(catalog)) {
    if (key !== "schemaVersion" && key !== "personas") errors.push(`catalog.${key}: unknown field`);
  }
  if (catalog.schemaVersion !== COMPANION_SCHEMA_VERSION) {
    errors.push(`catalog.schemaVersion: expected ${COMPANION_SCHEMA_VERSION}`);
  }
  if (!Array.isArray(catalog.personas) || catalog.personas.length === 0) {
    errors.push("catalog.personas: expected a non-empty array");
    return errors;
  }
  if (catalog.personas.length > 24) errors.push("catalog.personas: at most 24 starter personas are allowed");
  const seenIds = new Set();
  catalog.personas.forEach((persona, index) => {
    const personaErrors = validatePersona(persona, index);
    errors.push(...personaErrors);
    if (isPlainObject(persona) && typeof persona.id === "string") {
      if (seenIds.has(persona.id)) errors.push(`personas[${index}].id: duplicate id ${persona.id}`);
      seenIds.add(persona.id);
    }
  });
  return errors;
}

export function getPersona(catalog, personaId) {
  const errors = validateCompanionCatalog(catalog);
  if (errors.length) throw new Error(`Invalid companion catalog: ${errors.join("; ")}`);
  const persona = catalog.personas.find(candidate => candidate.id === personaId);
  if (!persona) throw new Error(`Unknown companion persona: ${personaId}`);
  return persona;
}

// Adapter contract:
// { id, label, async respond({ persona, message, context, memory }) -> { text, suggestions? } }
// Adapters are pure providers of dialogue; they never mutate game state directly.
export function validateCompanionAdapter(adapter) {
  const errors = [];
  if (!isPlainObject(adapter)) return ["adapter: expected an object"];
  if (typeof adapter.id !== "string" || !adapter.id.trim()) errors.push("adapter.id: expected a non-empty string");
  if (typeof adapter.label !== "string" || !adapter.label.trim()) errors.push("adapter.label: expected a non-empty string");
  if (typeof adapter.respond !== "function") errors.push("adapter.respond: expected a function");
  return errors;
}

function hashString(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash;
}

function contextString(value, max = 120) {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\s+/g, " ").slice(0, max);
}

function isAdaptedCompanionContext(context) {
  return isPlainObject(context)
    && isPlainObject(context.place)
    && Object.hasOwn(context, "nearby")
    && isPlainObject(context.time);
}

function isValidSide(side) {
  return side === "left" || side === "right" ? side : null;
}

export function renderCompanionTemplate(template, replacements = {}) {
  if (typeof template !== "string") return "";
  return template.replace(/\{([a-zA-Z]+)\}/g, (match, token) => {
    const value = replacements[token];
    return typeof value === "string" ? value : match;
  }).trim().slice(0, 600);
}

function getOrientationTemplates(personality) {
  const source = isPlainObject(personality?.orientation) ? personality.orientation : {};
  const templates = {};
  for (const key of Object.keys(ORIENTATION_DEFAULTS)) {
    templates[key] = typeof source[key] === "string" && source[key].trim()
      ? source[key]
      : ORIENTATION_DEFAULTS[key];
  }
  return templates;
}

function getNavigationHintText(personality) {
  return typeof personality?.navigationHint === "string" && personality.navigationHint.trim()
    ? personality.navigationHint.trim()
    : ORIENTATION_DEFAULTS.storefront;
}

function chooseSmallTalkLine(personality, seed, period = null) {
  let lines = Array.isArray(personality.smallTalk) ? personality.smallTalk.filter(line => typeof line === "string" && line.trim()) : [];
  if (period && isPlainObject(personality.timeSmallTalk)) {
    const periodLines = personality.timeSmallTalk[period];
    if (Array.isArray(periodLines) && periodLines.some(line => typeof line === "string" && line.trim())) {
      lines = periodLines.filter(line => typeof line === "string" && line.trim());
    }
  }
  if (!lines.length) return typeof personality.fallback === "string" ? personality.fallback : "";
  const index = ((seed % lines.length) + lines.length) % lines.length;
  return lines[index];
}

function formatDistanceSuffix(distance) {
  if (!Number.isFinite(distance)) return "";
  return `about ${Math.max(1, Math.round(distance))} m from here`;
}

export function getCompanionOrientationHint(persona, context = {}, { intent = "general" } = {}) {
  const personality = persona?.personality || {};
  const templates = getOrientationTemplates(personality);
  const nav = getNavigationHintText(personality);
  if (isAdaptedCompanionContext(context)) {
    const world = contextString(context.worldName, 80) || "the neighborhood";
    const place = context.place;
    const placeName = contextString(place.name, 80) || world;
    if (intent === "exit") {
      if (place.kind === "interior") {
        return renderCompanionTemplate(templates.returnExit, { name: placeName, world });
      }
      if (isPlainObject(context.gateway)) {
        const label = contextString(context.gateway.label, 80);
        if (label) {
          const hint = renderCompanionTemplate(templates.gateway, { label });
          const distance = formatDistanceSuffix(context.gateway.distance);
          return distance ? `${hint} It's ${distance}.` : hint;
        }
      }
      return nav;
    }
    if (place.kind === "interior") {
      return renderCompanionTemplate(templates.interior, { name: placeName, world });
    }
    const nearby = context.nearby;
    const nearbyName = contextString(nearby?.name, 80);
    if (nearby?.kind === "storefront" && nearbyName) {
      return renderCompanionTemplate(templates.storefront, {
        name: nearbyName,
        side: isValidSide(nearby.side) || "same"
      });
    }
    if (nearby?.kind === "brownstone" && nearbyName) {
      return renderCompanionTemplate(BROWNSTONE_ORIENTATION_TEMPLATE, {
        name: nearbyName,
        side: isValidSide(nearby.side) || "same"
      });
    }
    if (nearby?.kind === "gateway" && nearbyName) {
      const hint = renderCompanionTemplate(templates.gateway, { label: nearbyName });
      const distance = formatDistanceSuffix(nearby.distance);
      return distance ? `${hint} It's ${distance}.` : hint;
    }
    const landmark = isPlainObject(context.landmark) ? context.landmark : null;
    const landmarkName = contextString(landmark?.name, 80);
    if (landmarkName) {
      const details = [];
      const side = isValidSide(landmark.side);
      if (side) details.push(`the ${side} side of the street`);
      const distance = formatDistanceSuffix(landmark.distance);
      if (distance) details.push(distance);
      const suffix = details.length ? ` — ${details.join(", ")}` : "";
      return `${nav} Nearest landmark: ${landmarkName}${suffix}.`;
    }
    return nav;
  }
  const place = contextString(context?.nearbyPlace, 80);
  if (place) return `${nav} Look near ${place}.`;
  return nav;
}

const LANDMARK_STOP_WORDS = new Set([
  "the", "and", "for", "you", "your", "this", "that", "there", "here", "where",
  "what", "whats", "with", "from", "have", "does", "about", "nearby", "around",
  "street", "block", "neighborhood", "place", "find", "look", "door", "doorway",
  "inside", "outside", "guide", "leave", "exit", "front", "open", "enter",
  "tell", "know", "which", "much", "many", "some", "kind", "shop", "store",
  "time", "clock", "hour", "morning", "afternoon", "evening", "night", "today"
]);

function tokenizeName(value) {
  return contextString(value, 120).toLowerCase().split(/[^a-z0-9]+/).filter(token => token.length >= 3);
}

function landmarkTokensMatch(messageToken, landmarkToken) {
  if (messageToken === landmarkToken) return true;
  if (messageToken.length >= 4 && landmarkToken.startsWith(messageToken)) return true;
  if (landmarkToken.length >= 4 && messageToken.startsWith(landmarkToken)) return true;
  return false;
}

function findMentionedLandmark(context, normalizedMessage) {
  if (!Array.isArray(context.landmarks) || !context.landmarks.length) return null;
  const messageTokens = tokenizeName(normalizedMessage).filter(token => !LANDMARK_STOP_WORDS.has(token));
  if (!messageTokens.length) return null;
  for (const landmark of context.landmarks) {
    if (!isPlainObject(landmark) || typeof landmark.name !== "string") continue;
    const candidates = new Set([
      ...tokenizeName(landmark.name),
      ...tokenizeName(landmark.type)
    ]);
    if (!candidates.size) continue;
    for (const messageToken of messageTokens) {
      for (const candidate of candidates) {
        if (landmarkTokensMatch(messageToken, candidate)) return landmark;
      }
    }
  }
  return null;
}

function describeTargetLandmark(personality, landmark) {
  const nav = getNavigationHintText(personality);
  const name = contextString(landmark.name, 80);
  const details = [];
  const side = isValidSide(landmark.side);
  if (side) details.push(`on the ${side} side of the street`);
  const distance = formatDistanceSuffix(landmark.distance);
  if (distance) details.push(distance);
  if (!details.length) return `${nav} ${name} is nearby.`;
  return `${nav} ${name} is ${details.join(", ")}.`;
}

export function createOfflineAdapter() {
  return {
    id: "offline-scripted",
    label: "Offline scripted companion",
    async respond({ persona, message = "", context = {}, memory = [] }) {
      if (!isPlainObject(persona?.personality)) throw new Error("A valid persona is required.");
      const text = String(message).trim();
      const normalized = text.toLowerCase();
      const personality = persona.personality;
      const adapted = isAdaptedCompanionContext(context);
      const place = adapted
        ? contextString(context.place?.name, 80)
        : contextString(context?.nearbyPlace, 80);
      const memoryBias = Array.isArray(memory) ? memory.length : 0;
      const seed = hashString(normalized) + memoryBias;
      const suggestions = ["Where am I?", "Any arcade tips?"];
      const timeSuggestions = ["Where am I?", "What time is it?"];

      if (!normalized || /^(hi|hello|hey|good (morning|afternoon|evening))\b/.test(normalized)) {
        return { text: personality.greeting, suggestions };
      }
      if (/\b(arcade|cabinet|game|score|token|tokens|lives|prize)\b/.test(normalized)) {
        return { text: personality.arcadeHint, suggestions: ["Guide me around the block", "Who are you?"] };
      }
      if (/\b(time|clock|hour|morning|afternoon|evening|night|tonight|midnight|noon|daylight|sunset|sunrise)\b/.test(normalized)) {
        if (adapted && isPlainObject(context.time)) {
          const period = TIME_SMALLTALK_PERIODS.includes(context.time.period) ? context.time.period : null;
          const line = chooseSmallTalkLine(personality, seed, period);
          const label = contextString(context.time.label, 32);
          const periodWord = (period || contextString(context.time.period, 24)).toLowerCase();
          const worldName = contextString(context.worldName, 80);
          const where = worldName ? ` in ${worldName}` : "";
          const clockText = label
            ? ` The clock reads ${label}${periodWord ? ` — ${periodWord}${where}` : where}.`
            : "";
          return { text: `${line}${clockText}`.trim(), suggestions: timeSuggestions };
        }
        return { text: chooseSmallTalkLine(personality, seed), suggestions };
      }
      const exitQuery = /\b(exit|leave|leaving|way out|front door|get out|how do i (leave|exit|get out))\b/.test(normalized);
      const nearbyQuery = /\b(around here|nearby|near here|near me|what'?s near|what is near|around the block|this street|this block|this neighborhood)\b/.test(normalized);
      const locationQuery = exitQuery || nearbyQuery
        || /\b(where|find|door|doorway|entrance|enter|inside|portal|gateway|map|navigate|get to|look for|guide me|orientation|storefront)\b/.test(normalized);
      if (locationQuery) {
        if (adapted) {
          if (exitQuery) {
            return { text: getCompanionOrientationHint(persona, context, { intent: "exit" }), suggestions };
          }
          if (context.place.kind === "interior") {
            return { text: getCompanionOrientationHint(persona, context, { intent: "general" }), suggestions };
          }
          const explicitLandmark = findMentionedLandmark(context, normalized);
          if (explicitLandmark) {
            return { text: describeTargetLandmark(personality, explicitLandmark), suggestions };
          }
          return { text: getCompanionOrientationHint(persona, context, { intent: "general" }), suggestions };
        }
        const detail = place ? ` Look near ${place}.` : "";
        return { text: `${personality.navigationHint}${detail}`, suggestions: ["Tell me about this era", "Any arcade tips?"] };
      }
      if (/\b(who are you|your name|about you|what do you do)\b/.test(normalized)) {
        return { text: `${persona.name} — ${persona.title}. ${persona.summary}`, suggestions };
      }
      const period = adapted && isPlainObject(context.time) && TIME_SMALLTALK_PERIODS.includes(context.time.period)
        ? context.time.period
        : null;
      return { text: chooseSmallTalkLine(personality, seed, period), suggestions };
    }
  };
}

export async function askCompanion(adapter, { persona, message, context = {}, memory = [] }) {
  const adapterErrors = validateCompanionAdapter(adapter);
  if (adapterErrors.length) throw new Error(`Invalid companion adapter: ${adapterErrors.join("; ")}`);
  const personaErrors = validatePersona(persona);
  if (personaErrors.length) throw new Error(`Invalid companion persona: ${personaErrors.join("; ")}`);
  const result = await adapter.respond({ persona, message, context, memory });
  if (!isPlainObject(result) || typeof result.text !== "string" || !result.text.trim()) {
    throw new Error("Companion adapter returned an invalid response.");
  }
  return {
    text: result.text.slice(0, 2000),
    suggestions: Array.isArray(result.suggestions)
      ? result.suggestions.filter(item => typeof item === "string").slice(0, 4)
      : []
  };
}

// Versioned local-first companion store. It is pure data: no DOM, storage, or
// network calls live here so it can be shared by browser, mobile, and tests.

export const COMPANION_STORE_VERSION = 1;
export const MAX_MEMORY_ENTRIES = 40;
export const DEFAULT_TRANSCRIPT_WINDOW = 10;
export const DEFAULT_TRANSCRIPT_PAGE_SIZE = 10;
const MEMORY_ROLES = new Set(["user", "companion", "note"]);

export function getCompanionTranscriptWindow(entries, {
  visibleCount = DEFAULT_TRANSCRIPT_WINDOW,
  pageSize = DEFAULT_TRANSCRIPT_PAGE_SIZE
} = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const page = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : DEFAULT_TRANSCRIPT_PAGE_SIZE;
  const requested = Number.isInteger(visibleCount) && visibleCount > 0 ? visibleCount : DEFAULT_TRANSCRIPT_WINDOW;
  const count = Math.min(list.length, requested);
  const hiddenCount = Math.max(0, list.length - count);
  return {
    entries: list.slice(Math.max(0, list.length - count)),
    totalCount: list.length,
    visibleCount: count,
    hiddenCount,
    pageSize: page,
    hasEarlier: hiddenCount > 0,
    earlierCount: Math.min(page, hiddenCount)
  };
}

export function createCompanionStore() {
  return {
    version: COMPANION_STORE_VERSION,
    selectedPersonaId: null,
    nextId: 1,
    byPersona: {}
  };
}

function normalizeMemoryEntry(entry) {
  if (!isPlainObject(entry)) return null;
  if (!MEMORY_ROLES.has(entry.role)) return null;
  if (typeof entry.text !== "string") return null;
  const text = entry.text.trim().slice(0, 1000);
  if (!text) return null;
  const id = typeof entry.id === "string" && /^m\d+$/.test(entry.id) ? entry.id : null;
  const createdAt = Number.isFinite(entry.createdAt) && entry.createdAt >= 0 ? entry.createdAt : 0;
  return { id, role: entry.role, text, createdAt };
}

export function parseCompanionStore(raw) {
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return createCompanionStore();
    }
  }
  if (!isPlainObject(data) || data.version !== COMPANION_STORE_VERSION) {
    return createCompanionStore();
  }
  const store = createCompanionStore();
  if (typeof data.selectedPersonaId === "string" && PERSONA_ID.test(data.selectedPersonaId)) {
    store.selectedPersonaId = data.selectedPersonaId;
  }
  let highestId = 0;
  const nextIdCandidate = Number.isInteger(data.nextId) && data.nextId > 0 ? data.nextId : 1;
  store.nextId = nextIdCandidate;
  if (isPlainObject(data.byPersona)) {
    for (const [personaId, entries] of Object.entries(data.byPersona)) {
      if (!PERSONA_ID.test(personaId) || !Array.isArray(entries)) continue;
      const cleaned = [];
      for (const rawEntry of entries.slice(-MAX_MEMORY_ENTRIES)) {
        const entry = normalizeMemoryEntry(rawEntry);
        if (!entry) continue;
        if (entry.id) {
          const numericId = Number(entry.id.slice(1));
          if (numericId > highestId) highestId = numericId;
          if (cleaned.some(existing => existing.id === entry.id)) entry.id = null;
        }
        cleaned.push(entry);
      }
      if (cleaned.length) store.byPersona[personaId] = cleaned;
    }
  }
  store.nextId = Math.max(store.nextId, highestId + 1);
  for (const entries of Object.values(store.byPersona)) {
    for (const entry of entries) {
      if (!entry.id) {
        entry.id = `m${store.nextId}`;
        store.nextId += 1;
      }
    }
  }
  return store;
}

export function serializeCompanionStore(store) {
  const normalized = parseCompanionStore(store);
  return JSON.stringify(normalized);
}

export function setSelectedCompanion(store, personaId) {
  if (personaId !== null && (typeof personaId !== "string" || !PERSONA_ID.test(personaId))) {
    throw new Error("Invalid companion persona id.");
  }
  return { ...parseCompanionStore(store), selectedPersonaId: personaId };
}

export function getPersonaMemory(store, personaId) {
  const normalized = parseCompanionStore(store);
  return (normalized.byPersona[personaId] || []).map(entry => ({ ...entry }));
}

export function appendPersonaMemory(store, personaId, entry, { maxEntries = MAX_MEMORY_ENTRIES } = {}) {
  if (typeof personaId !== "string" || !PERSONA_ID.test(personaId)) {
    throw new Error("Invalid companion persona id.");
  }
  const normalized = parseCompanionStore(store);
  const role = MEMORY_ROLES.has(entry?.role) ? entry.role : null;
  const text = typeof entry?.text === "string" ? entry.text.trim().slice(0, 1000) : "";
  if (!role || !text) throw new Error("Memory entry requires a valid role and non-empty text.");
  const createdAt = Number.isFinite(entry.createdAt) && entry.createdAt >= 0 ? entry.createdAt : Date.now();
  const cap = Math.max(1, Math.min(MAX_MEMORY_ENTRIES, Number.isInteger(maxEntries) ? maxEntries : MAX_MEMORY_ENTRIES));
  const existing = normalized.byPersona[personaId] || [];
  const record = { id: `m${normalized.nextId}`, role, text, createdAt };
  return {
    ...normalized,
    nextId: normalized.nextId + 1,
    byPersona: {
      ...normalized.byPersona,
      [personaId]: [...existing, record].slice(-cap)
    }
  };
}

export function clearPersonaMemory(store, personaId) {
  const normalized = parseCompanionStore(store);
  const byPersona = { ...normalized.byPersona };
  delete byPersona[personaId];
  return { ...normalized, byPersona };
}

function assertPersonaId(personaId) {
  if (typeof personaId !== "string" || !PERSONA_ID.test(personaId)) {
    throw new Error("Invalid companion persona id.");
  }
}

function assertEntryId(entryId) {
  if (typeof entryId !== "string" || !/^m\d+$/.test(entryId)) {
    throw new Error("Invalid companion memory entry id.");
  }
}

export function editPersonaMemoryEntry(store, personaId, entryId, patch) {
  assertPersonaId(personaId);
  assertEntryId(entryId);
  if (!isPlainObject(patch)) throw new Error("Memory edit requires an object.");
  for (const key of Object.keys(patch)) {
    if (key !== "text" && key !== "role") throw new Error(`Unknown memory edit field: ${key}`);
  }
  const normalized = parseCompanionStore(store);
  const entries = normalized.byPersona[personaId] || [];
  const index = entries.findIndex(entry => entry.id === entryId);
  if (index === -1) throw new Error("Memory entry not found.");
  const current = entries[index];
  const role = patch.role === undefined ? current.role : patch.role;
  if (!MEMORY_ROLES.has(role)) throw new Error("Memory entry requires a valid role.");
  let text = current.text;
  if (patch.text !== undefined) {
    if (typeof patch.text !== "string") throw new Error("Memory text must be a string.");
    text = patch.text.trim().slice(0, 1000);
    if (!text) throw new Error("Memory text cannot be empty.");
  }
  const updated = { ...current, role, text };
  return {
    ...normalized,
    byPersona: {
      ...normalized.byPersona,
      [personaId]: entries.map((entry, entryIndex) => entryIndex === index ? updated : entry)
    }
  };
}

export function deletePersonaMemoryEntry(store, personaId, entryId) {
  assertPersonaId(personaId);
  assertEntryId(entryId);
  const normalized = parseCompanionStore(store);
  const entries = normalized.byPersona[personaId] || [];
  const remaining = entries.filter(entry => entry.id !== entryId);
  const byPersona = { ...normalized.byPersona };
  if (remaining.length) byPersona[personaId] = remaining;
  else delete byPersona[personaId];
  return { ...normalized, byPersona };
}

export const COMPANION_MEMORY_EXPORT_FORMAT = "mulyon.companion-memory";
export const COMPANION_MEMORY_EXPORT_VERSION = 1;
export const MAX_MEMORY_EXPORT_ENTRIES = 200;
export const MAX_MEMORY_EXPORT_BYTES = 256 * 1024;
const MEMORY_EXPORT_KEYS = new Set(["format", "version", "personaId", "exportedAt", "entries"]);
const MEMORY_EXPORT_ENTRY_KEYS = new Set(["role", "text", "createdAt"]);

export function exportPersonaMemory(store, personaId, { exportedAt = new Date().toISOString() } = {}) {
  assertPersonaId(personaId);
  if (typeof exportedAt !== "string" || Number.isNaN(Date.parse(exportedAt))) {
    throw new Error("Memory export requires a valid ISO timestamp.");
  }
  const entries = getPersonaMemory(store, personaId).map(({ role, text, createdAt }) => ({ role, text, createdAt }));
  return {
    format: COMPANION_MEMORY_EXPORT_FORMAT,
    version: COMPANION_MEMORY_EXPORT_VERSION,
    personaId,
    exportedAt,
    entries
  };
}

export function validatePersonaMemoryExport(data) {
  const errors = [];
  if (!isPlainObject(data)) return ["export: expected an object"];
  for (const key of Object.keys(data)) {
    if (!MEMORY_EXPORT_KEYS.has(key)) errors.push(`export.${key}: unknown field`);
  }
  if (data.format !== COMPANION_MEMORY_EXPORT_FORMAT) {
    errors.push(`export.format: expected ${COMPANION_MEMORY_EXPORT_FORMAT}`);
  }
  if (data.version !== COMPANION_MEMORY_EXPORT_VERSION) {
    errors.push(`export.version: expected ${COMPANION_MEMORY_EXPORT_VERSION}`);
  }
  if (typeof data.personaId !== "string" || !PERSONA_ID.test(data.personaId)) {
    errors.push("export.personaId: expected a kebab-case companion id");
  }
  if (typeof data.exportedAt !== "string" || Number.isNaN(Date.parse(data.exportedAt))) {
    errors.push("export.exportedAt: expected an ISO timestamp");
  }
  if (!Array.isArray(data.entries)) {
    errors.push("export.entries: expected an array");
    return errors;
  }
  if (data.entries.length > MAX_MEMORY_EXPORT_ENTRIES) {
    errors.push(`export.entries: at most ${MAX_MEMORY_EXPORT_ENTRIES} entries are allowed`);
  }
  data.entries.forEach((entry, index) => {
    const path = `export.entries[${index}]`;
    if (!isPlainObject(entry)) {
      errors.push(`${path}: expected an object`);
      return;
    }
    for (const key of Object.keys(entry)) {
      if (!MEMORY_EXPORT_ENTRY_KEYS.has(key)) errors.push(`${path}.${key}: unknown field`);
    }
    if (!MEMORY_ROLES.has(entry.role)) errors.push(`${path}.role: expected user, companion, or note`);
    if (typeof entry.text !== "string") {
      errors.push(`${path}.text: expected a string`);
    } else {
      const length = entry.text.trim().length;
      if (length < 1 || length > 1000) errors.push(`${path}.text: expected 1-1000 characters`);
    }
    if (!Number.isFinite(entry.createdAt) || entry.createdAt < 0) {
      errors.push(`${path}.createdAt: expected a non-negative number`);
    }
  });
  return errors;
}

export function parsePersonaMemoryExport(raw) {
  let data = raw;
  if (typeof raw === "string") {
    if (raw.length > MAX_MEMORY_EXPORT_BYTES) throw new Error("Companion memory export is too large.");
    try {
      data = JSON.parse(raw);
    } catch (error) {
      throw new Error(`Companion memory export is not valid JSON: ${error.message}`);
    }
  }
  const errors = validatePersonaMemoryExport(data);
  if (errors.length) throw new Error(`Invalid companion memory export: ${errors.join("; ")}`);
  return {
    format: COMPANION_MEMORY_EXPORT_FORMAT,
    version: COMPANION_MEMORY_EXPORT_VERSION,
    personaId: data.personaId,
    exportedAt: data.exportedAt,
    entries: data.entries.map(entry => ({ role: entry.role, text: entry.text.trim(), createdAt: entry.createdAt }))
  };
}

function assertImportMode(mode) {
  if (mode !== "merge" && mode !== "replace") {
    throw new Error("Companion import mode must be merge or replace.");
  }
}

function memoryEntryKey(entry) {
  return `${entry.role}\u0000${entry.createdAt}\u0000${entry.text}`;
}

function uniqueImportedEntries(currentEntries, importedEntries) {
  const seen = new Set(currentEntries.map(memoryEntryKey));
  const unique = [];
  for (const entry of importedEntries) {
    const key = memoryEntryKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(entry);
  }
  return unique;
}

function loadMatchingMemoryExport(store, personaId, raw, mode) {
  assertPersonaId(personaId);
  assertImportMode(mode);
  const exportData = parsePersonaMemoryExport(raw);
  if (exportData.personaId !== personaId) {
    throw new Error(`Memory export belongs to ${exportData.personaId}, not ${personaId}.`);
  }
  const normalized = parseCompanionStore(store);
  return { normalized, exportData, current: normalized.byPersona[personaId] || [] };
}

export function previewPersonaMemoryImport(store, personaId, raw, { mode = "merge" } = {}) {
  const { exportData, current } = loadMatchingMemoryExport(store, personaId, raw, mode);
  if (mode === "merge") {
    const unique = uniqueImportedEntries(current, exportData.entries);
    const combined = [...current, ...unique];
    const totalAfter = Math.min(MAX_MEMORY_ENTRIES, combined.length);
    return {
      mode,
      personaId,
      exportedAt: exportData.exportedAt,
      importedCount: exportData.entries.length,
      newCount: unique.length,
      duplicateCount: exportData.entries.length - unique.length,
      droppedCount: combined.length - totalAfter,
      currentCount: current.length,
      totalAfter,
      entries: exportData.entries.map(entry => ({ ...entry }))
    };
  }
  const totalAfter = Math.min(MAX_MEMORY_ENTRIES, exportData.entries.length);
  return {
    mode,
    personaId,
    exportedAt: exportData.exportedAt,
    importedCount: exportData.entries.length,
    newCount: totalAfter,
    duplicateCount: 0,
    droppedCount: exportData.entries.length - totalAfter,
    currentCount: current.length,
    totalAfter,
    entries: exportData.entries.map(entry => ({ ...entry }))
  };
}

export function importPersonaMemory(store, personaId, raw, { mode = "merge" } = {}) {
  const { normalized, exportData, current } = loadMatchingMemoryExport(store, personaId, raw, mode);
  let nextId = normalized.nextId;
  let nextEntries;
  if (mode === "merge") {
    const unique = uniqueImportedEntries(current, exportData.entries);
    const combined = [...current, ...unique.map(entry => ({ ...entry, id: null }))];
    const kept = combined.slice(-MAX_MEMORY_ENTRIES);
    nextEntries = kept.map(entry => entry.id
      ? { ...entry }
      : { id: `m${nextId++}`, role: entry.role, text: entry.text, createdAt: entry.createdAt });
  } else {
    nextEntries = exportData.entries.slice(-MAX_MEMORY_ENTRIES).map(entry => ({
      id: `m${nextId++}`,
      role: entry.role,
      text: entry.text,
      createdAt: entry.createdAt
    }));
  }
  const byPersona = { ...normalized.byPersona };
  if (nextEntries.length) byPersona[personaId] = nextEntries;
  else delete byPersona[personaId];
  return { ...normalized, nextId, byPersona };
}
