// Per-cue adaptation policy metadata for cultural localization.
// Pure and declarative: distinguishes adaptable references from protected
// story facts and names, and requires a rationale for every adaptable reference.

export const MEDIA_ADAPTABLE_REFERENCE_KINDS = Object.freeze([
  "holiday",
  "food",
  "sports",
  "local-institution",
  "slang",
  "humor"
]);
export const MAX_ADAPTABLE_REFERENCES = 16;
export const MAX_PROTECTED_ITEMS = 24;
export const MAX_ADAPTATION_POLICY_BYTES = 8 * 1024;

const REFERENCE_ID_PATTERN = /^[a-z][a-z0-9-]*(?::[a-z0-9][a-z0-9_-]*)+$/;
const CONTROL_CHARS_PATTERN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

const POLICY_KEYS = new Set(["adaptableReferences", "protectedStoryFacts", "protectedNames"]);
const ADAPTABLE_REFERENCE_KEYS = new Set(["referenceId", "kind", "rationale"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function checkKeys(value, allowed, label, errors) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}: unknown field "${key}"`);
  }
  for (const key of allowed) {
    if (!(key in value)) errors.push(`${label}: missing field "${key}"`);
  }
}

function isPrintableText(value, minLength, maxLength) {
  if (typeof value !== "string") return false;
  if (CONTROL_CHARS_PATTERN.test(value)) return false;
  const trimmed = value.trim();
  return trimmed.length >= minLength && value.length <= maxLength;
}

function serializedSize(value) {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    return Infinity;
  }
}

function validateProtectedList(value, label, maxLength, errors) {
  if (!Array.isArray(value)) {
    errors.push(`${label}: expected an array`);
    return [];
  }
  if (value.length > MAX_PROTECTED_ITEMS) {
    errors.push(`${label}: at most ${MAX_PROTECTED_ITEMS} values are allowed`);
  }
  const seen = new Set();
  const normalized = [];
  for (let index = 0; index < value.length; index += 1) {
    const item = value[index];
    if (!isPrintableText(item, 1, maxLength)) {
      errors.push(`${label}[${index}]: expected 1-${maxLength} printable characters`);
      continue;
    }
    const key = item.trim().toLowerCase();
    if (seen.has(key)) errors.push(`${label}[${index}]: duplicate value "${item}"`);
    seen.add(key);
    normalized.push(key);
  }
  return normalized;
}

export function createEmptyMediaAdaptationPolicy() {
  return { adaptableReferences: [], protectedStoryFacts: [], protectedNames: [] };
}

export function validateMediaAdaptationPolicy(policy, { cueTags = null } = {}) {
  const errors = [];
  if (!isPlainObject(policy)) return ["adaptationPolicy: expected a plain object"];
  checkKeys(policy, POLICY_KEYS, "adaptationPolicy", errors);

  const adaptableIds = [];
  if (!Array.isArray(policy.adaptableReferences)) {
    errors.push("adaptationPolicy.adaptableReferences: expected an array");
  } else {
    if (policy.adaptableReferences.length > MAX_ADAPTABLE_REFERENCES) {
      errors.push(`adaptationPolicy.adaptableReferences: at most ${MAX_ADAPTABLE_REFERENCES} references are allowed`);
    }
    const seenReferenceIds = new Set();
    for (let index = 0; index < policy.adaptableReferences.length; index += 1) {
      const reference = policy.adaptableReferences[index];
      const label = `adaptationPolicy.adaptableReferences[${index}]`;
      if (!isPlainObject(reference)) {
        errors.push(`${label}: expected a plain object`);
        continue;
      }
      checkKeys(reference, ADAPTABLE_REFERENCE_KEYS, label, errors);
      if (typeof reference.referenceId !== "string" || reference.referenceId.length > 80 || !REFERENCE_ID_PATTERN.test(reference.referenceId)) {
        errors.push(`${label}.referenceId: expected a namespace:value lowercase reference id (at most 80 characters)`);
      } else {
        if (seenReferenceIds.has(reference.referenceId)) {
          errors.push(`${label}.referenceId: duplicate reference id "${reference.referenceId}"`);
        }
        seenReferenceIds.add(reference.referenceId);
        adaptableIds.push(reference.referenceId);
        if (Array.isArray(cueTags) && !cueTags.includes(reference.referenceId)) {
          errors.push(`${label}.referenceId: "${reference.referenceId}" must be listed in the cue's culturalReferenceTags`);
        }
      }
      if (!MEDIA_ADAPTABLE_REFERENCE_KINDS.includes(reference.kind)) {
        errors.push(`${label}.kind: expected one of ${MEDIA_ADAPTABLE_REFERENCE_KINDS.join(", ")}`);
      }
      if (!isPrintableText(reference.rationale, 8, 240)) {
        errors.push(`${label}.rationale: required, 8-240 printable characters explaining the cultural adaptation`);
      }
    }
  }

  const protectedFacts = validateProtectedList(policy.protectedStoryFacts, "adaptationPolicy.protectedStoryFacts", 160, errors);
  const protectedNames = validateProtectedList(policy.protectedNames, "adaptationPolicy.protectedNames", 80, errors);

  const protectedFactSet = new Set(protectedFacts);
  for (const name of protectedNames) {
    if (protectedFactSet.has(name)) {
      errors.push(`adaptationPolicy: "${name}" cannot be both a protected story fact and a protected name`);
    }
  }
  for (const id of adaptableIds) {
    if (protectedFactSet.has(id) || protectedNames.includes(id)) {
      errors.push(`adaptationPolicy.adaptableReferences: "${id}" cannot also be protected`);
    }
  }

  if (serializedSize(policy) > MAX_ADAPTATION_POLICY_BYTES) {
    errors.push(`adaptationPolicy: serialized size must be at most ${MAX_ADAPTATION_POLICY_BYTES} bytes`);
  }
  return errors;
}

export function getMediaAdaptableReference(policy, referenceId) {
  if (validateMediaAdaptationPolicy(policy).length > 0) return null;
  const found = policy.adaptableReferences.find(reference => reference.referenceId === referenceId);
  return found ? structuredClone(found) : null;
}

// Default deny: a cultural reference can only change if the cue's policy
// explicitly lists the original reference as adaptable with a rationale.
export function evaluateMediaReferenceAdaptation(policy, {
  originalReferenceId = "",
  adaptedReferenceId = "",
  cueTags = null
} = {}) {
  const errors = validateMediaAdaptationPolicy(policy, { cueTags });
  if (errors.length) {
    return { allowed: false, code: "invalid-policy", reason: `Adaptation policy is invalid: ${errors[0]}` };
  }
  if (typeof originalReferenceId !== "string" || !REFERENCE_ID_PATTERN.test(originalReferenceId)) {
    return { allowed: false, code: "invalid-reference", reason: "Original reference id is missing or malformed." };
  }
  if (typeof adaptedReferenceId !== "string" || !REFERENCE_ID_PATTERN.test(adaptedReferenceId)) {
    return { allowed: false, code: "invalid-reference", reason: "Adapted reference id is missing or malformed." };
  }
  if (Array.isArray(cueTags) && !cueTags.includes(originalReferenceId)) {
    return { allowed: false, code: "reference-not-in-cue", reason: `Reference "${originalReferenceId}" is not present on this cue.` };
  }
  const reference = policy.adaptableReferences.find(item => item.referenceId === originalReferenceId);
  if (!reference) {
    return { allowed: false, code: "reference-not-adaptable", reason: `Reference "${originalReferenceId}" is protected or not listed as adaptable.` };
  }
  if (adaptedReferenceId === originalReferenceId) {
    return { allowed: true, code: "unchanged", reason: reference.rationale };
  }
  return { allowed: true, code: "adaptable", reason: reference.rationale };
}

export function describeMediaAdaptationPolicy(policy) {
  const errors = validateMediaAdaptationPolicy(policy);
  if (errors.length) return "Adaptation policy unavailable.";
  const references = policy.adaptableReferences;
  const kinds = [...new Set(references.map(reference => reference.kind))].join(", ") || "none";
  const factCount = policy.protectedStoryFacts.length;
  const nameCount = policy.protectedNames.length;
  return `Adaptation policy: ${references.length} adaptable reference${references.length === 1 ? "" : "s"} (${kinds}); ${factCount} protected fact${factCount === 1 ? "" : "s"}; ${nameCount} protected name${nameCount === 1 ? "" : "s"}.`;
}
