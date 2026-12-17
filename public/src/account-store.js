// Pure user profile and account session state store.
// Platform-neutral: no DOM, storage, network, biometric capture, or WebGL.
// Identity comes from the mock IrisHash registry (iris-verifier.js) and every
// profile avatar is validated by the expressive avatar schema (avatar-builder.js).

import { validateAvatar } from "./avatar-builder.js";
import { verifyIrisIdentity } from "./iris-verifier.js";

export const ACCOUNT_STORE_VERSION = 1;
export const MAX_ACCOUNT_PROFILES = 8;
export const DEFAULT_ACCOUNT_SESSION_TTL_MS = 60 * 60 * 1000;
export const MIN_ACCOUNT_SESSION_TTL_MS = 60 * 1000;
export const MAX_ACCOUNT_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const ACCOUNT_ID_PATTERN = /^acct-[0-9]{4,12}$/;
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LOCALE_PATTERN = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

const STORE_KEYS = new Set(["version", "nextSessionNumber", "profiles", "activeSession"]);
const PROFILE_KEYS = new Set(["accountId", "displayName", "avatar", "locale", "createdAtMs", "updatedAtMs"]);
const SESSION_KEYS = new Set(["sessionId", "accountId", "startedAtMs", "expiresAtMs"]);
const RAW_BIOMETRIC_KEYS = new Set(["image", "imageData", "irisImage", "rawIris", "irisCode", "biometricSample", "template"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isPrintableText(value, minLength, maxLength) {
  if (typeof value !== "string" || CONTROL_CHARS.test(value)) return false;
  const trimmed = value.trim();
  return trimmed.length >= minLength && value.length <= maxLength;
}

function isTimestamp(value) {
  return Number.isInteger(value) && value >= 0;
}

function checkKeys(value, allowed, label, errors) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}.${key}: unknown field`);
  }
  for (const key of allowed) {
    if (!(key in value)) errors.push(`${label}.${key}: missing field`);
  }
}

function clone(value) {
  return structuredClone(value);
}

function failure(code, error) {
  return { ok: false, code, error, profile: null, session: null, store: null };
}

export function createAccountStore() {
  return {
    version: ACCOUNT_STORE_VERSION,
    nextSessionNumber: 1,
    profiles: [],
    activeSession: null
  };
}

export function validateAccountStore(store) {
  const errors = [];
  if (!isPlainObject(store)) return ["store: expected a plain object"];
  checkKeys(store, STORE_KEYS, "store", errors);
  if (store.version !== ACCOUNT_STORE_VERSION) errors.push(`store.version: expected ${ACCOUNT_STORE_VERSION}`);
  if (!Number.isInteger(store.nextSessionNumber) || store.nextSessionNumber < 1) {
    errors.push("store.nextSessionNumber: expected a positive integer");
  }
  if (!Array.isArray(store.profiles)) {
    errors.push("store.profiles: expected an array");
  } else {
    if (store.profiles.length > MAX_ACCOUNT_PROFILES) errors.push(`store.profiles: at most ${MAX_ACCOUNT_PROFILES} profiles are allowed`);
    const seenAccounts = new Set();
    for (let index = 0; index < store.profiles.length; index += 1) {
      const profile = store.profiles[index];
      const label = `store.profiles[${index}]`;
      if (!isPlainObject(profile)) {
        errors.push(`${label}: expected a plain object`);
        continue;
      }
      checkKeys(profile, PROFILE_KEYS, label, errors);
      if (typeof profile.accountId !== "string" || !ACCOUNT_ID_PATTERN.test(profile.accountId)) {
        errors.push(`${label}.accountId: expected an id such as acct-0001`);
      } else {
        if (seenAccounts.has(profile.accountId)) errors.push(`${label}.accountId: duplicate profile "${profile.accountId}"`);
        seenAccounts.add(profile.accountId);
      }
      if (!isPrintableText(profile.displayName, 2, 60)) errors.push(`${label}.displayName: expected 2-60 printable characters`);
      const avatarErrors = validateAvatar(profile.avatar);
      for (const error of avatarErrors) errors.push(`${label}.avatar.${error.replace(/^avatar\./, "")}`);
      if (typeof profile.locale !== "string" || !LOCALE_PATTERN.test(profile.locale)) {
        errors.push(`${label}.locale: expected a locale such as en or he-IL`);
      }
      if (!isTimestamp(profile.createdAtMs)) errors.push(`${label}.createdAtMs: expected a non-negative integer`);
      if (!isTimestamp(profile.updatedAtMs)) {
        errors.push(`${label}.updatedAtMs: expected a non-negative integer`);
      } else if (isTimestamp(profile.createdAtMs) && profile.updatedAtMs < profile.createdAtMs) {
        errors.push(`${label}.updatedAtMs: must not be before createdAtMs`);
      }
    }
  }
  if (store.activeSession !== null) {
    if (!isPlainObject(store.activeSession)) {
      errors.push("store.activeSession: expected null or a session object");
    } else {
      const session = store.activeSession;
      checkKeys(session, SESSION_KEYS, "store.activeSession", errors);
      if (typeof session.sessionId !== "string" || session.sessionId.length > 48 || !ID_PATTERN.test(session.sessionId)) {
        errors.push("store.activeSession.sessionId: expected a kebab-case identifier");
      }
      if (typeof session.accountId !== "string" || !ACCOUNT_ID_PATTERN.test(session.accountId)) {
        errors.push("store.activeSession.accountId: expected an id such as acct-0001");
      } else if (Array.isArray(store.profiles) && !store.profiles.some(profile => isPlainObject(profile) && profile.accountId === session.accountId)) {
        errors.push("store.activeSession.accountId: no matching profile");
      }
      if (!isTimestamp(session.startedAtMs)) errors.push("store.activeSession.startedAtMs: expected a non-negative integer");
      if (!isTimestamp(session.expiresAtMs)) {
        errors.push("store.activeSession.expiresAtMs: expected a non-negative integer");
      } else if (isTimestamp(session.startedAtMs)) {
        const ttl = session.expiresAtMs - session.startedAtMs;
        if (ttl < MIN_ACCOUNT_SESSION_TTL_MS || ttl > MAX_ACCOUNT_SESSION_TTL_MS) {
          errors.push(`store.activeSession.expiresAtMs: session length must be ${MIN_ACCOUNT_SESSION_TTL_MS}-${MAX_ACCOUNT_SESSION_TTL_MS} ms`);
        }
      }
    }
  }
  return errors;
}

export function findAccountProfile(store, accountId) {
  if (!isPlainObject(store) || !Array.isArray(store.profiles)) return null;
  const profile = store.profiles.find(entry => isPlainObject(entry) && entry.accountId === accountId);
  return profile ? clone(profile) : null;
}

function verifyRequest(irisRegistry, request) {
  if (!isPlainObject(request)) return failure("invalid-request", "Account request must be a plain object.");
  const rawKey = Object.keys(request).find(key => RAW_BIOMETRIC_KEYS.has(key));
  if (rawKey) {
    return failure("raw-biometric-rejected", `Raw biometric field "${rawKey}" is not accepted; provide only a derived IrisHash.`);
  }
  const verification = verifyIrisIdentity(irisRegistry, request.irisHash);
  if (!verification.ok) return failure(verification.code, verification.reason);
  return { ok: true, code: verification.code, error: "", accountId: verification.accountId, profile: null, session: null, store: null };
}

function validateProfileInput(request, errors) {
  if (!isPrintableText(request.displayName, 2, 60)) errors.push("displayName: expected 2-60 printable characters");
  if (request.locale !== undefined && (typeof request.locale !== "string" || !LOCALE_PATTERN.test(request.locale))) {
    errors.push("locale: expected a locale such as en or he-IL");
  }
  if (request.now !== undefined && !isTimestamp(request.now)) errors.push("now: expected a non-negative integer");
  const avatarErrors = validateAvatar(request.avatar);
  for (const error of avatarErrors) errors.push(error);
}

export function upsertAccountProfile(store, irisRegistry, request = {}) {
  const storeErrors = validateAccountStore(store);
  if (storeErrors.length) return failure("invalid-store", storeErrors[0]);
  const verified = verifyRequest(irisRegistry, request);
  if (!verified.ok) return verified;
  const errors = [];
  validateProfileInput(request, errors);
  if (errors.length) return failure("invalid-profile", errors[0]);
  const now = request.now ?? 0;
  const locale = request.locale ?? "en";
  const existingIndex = store.profiles.findIndex(profile => profile.accountId === verified.accountId);
  if (existingIndex < 0 && store.profiles.length >= MAX_ACCOUNT_PROFILES) {
    return failure("profile-limit", `At most ${MAX_ACCOUNT_PROFILES} local profiles are allowed.`);
  }
  const existing = existingIndex >= 0 ? store.profiles[existingIndex] : null;
  const profile = {
    accountId: verified.accountId,
    displayName: request.displayName.trim(),
    avatar: clone(request.avatar),
    locale,
    createdAtMs: existing ? existing.createdAtMs : now,
    updatedAtMs: now
  };
  const profiles = store.profiles.map(entry => clone(entry));
  if (existingIndex >= 0) profiles[existingIndex] = profile;
  else profiles.push(profile);
  const nextStore = {
    version: ACCOUNT_STORE_VERSION,
    nextSessionNumber: store.nextSessionNumber,
    profiles,
    activeSession: store.activeSession ? clone(store.activeSession) : null
  };
  return {
    ok: true,
    code: existing ? "profile-updated" : "profile-created",
    error: "",
    profile: clone(profile),
    session: null,
    store: nextStore
  };
}

export function startAccountSession(store, irisRegistry, request = {}) {
  const storeErrors = validateAccountStore(store);
  if (storeErrors.length) return failure("invalid-store", storeErrors[0]);
  const verified = verifyRequest(irisRegistry, request);
  if (!verified.ok) return verified;
  const profile = findAccountProfile(store, verified.accountId);
  if (!profile) return failure("profile-required", "Create a local profile before starting a session.");
  const now = request.now ?? 0;
  if (!isTimestamp(now)) return failure("invalid-session", "now: expected a non-negative integer.");
  const ttlMs = request.ttlMs ?? DEFAULT_ACCOUNT_SESSION_TTL_MS;
  if (!Number.isInteger(ttlMs) || ttlMs < MIN_ACCOUNT_SESSION_TTL_MS || ttlMs > MAX_ACCOUNT_SESSION_TTL_MS) {
    return failure("invalid-session", `ttlMs: expected an integer from ${MIN_ACCOUNT_SESSION_TTL_MS} to ${MAX_ACCOUNT_SESSION_TTL_MS}.`);
  }
  const sessionId = request.sessionId === undefined
    ? `session-${String(store.nextSessionNumber).padStart(4, "0")}`
    : request.sessionId;
  if (typeof sessionId !== "string" || sessionId.length > 48 || !ID_PATTERN.test(sessionId)) {
    return failure("invalid-session", "sessionId: expected a kebab-case identifier.");
  }
  const session = {
    sessionId,
    accountId: verified.accountId,
    startedAtMs: now,
    expiresAtMs: now + ttlMs
  };
  const nextStore = {
    version: ACCOUNT_STORE_VERSION,
    nextSessionNumber: store.nextSessionNumber + 1,
    profiles: store.profiles.map(entry => clone(entry)),
    activeSession: session
  };
  return {
    ok: true,
    code: "session-started",
    error: "",
    profile: clone(profile),
    session: clone(session),
    store: nextStore
  };
}

export function endAccountSession(store, request = {}) {
  const storeErrors = validateAccountStore(store);
  if (storeErrors.length) return failure("invalid-store", storeErrors[0]);
  if (!store.activeSession) return failure("no-active-session", "There is no active account session.");
  const endedSession = clone(store.activeSession);
  const nextStore = {
    version: ACCOUNT_STORE_VERSION,
    nextSessionNumber: store.nextSessionNumber,
    profiles: store.profiles.map(entry => clone(entry)),
    activeSession: null
  };
  return {
    ok: true,
    code: "session-ended",
    error: "",
    profile: findAccountProfile(store, endedSession.accountId),
    session: endedSession,
    store: nextStore
  };
}

export function getAccountSessionStatus(store, now = 0) {
  const storeErrors = validateAccountStore(store);
  if (storeErrors.length) return { status: "invalid", error: storeErrors[0], profile: null, session: null };
  if (!store.activeSession) return { status: "none", error: "", profile: null, session: null };
  if (!isTimestamp(now)) return { status: "invalid", error: "now: expected a non-negative integer", profile: null, session: null };
  const session = clone(store.activeSession);
  if (now >= session.expiresAtMs) return { status: "expired", error: "", profile: null, session };
  return { status: "active", error: "", profile: findAccountProfile(store, session.accountId), session };
}

export function parseAccountStore(raw) {
  const empty = createAccountStore();
  if (typeof raw !== "string" || raw.trim() === "") return empty;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (!isPlainObject(data) || data.version !== ACCOUNT_STORE_VERSION || !Array.isArray(data.profiles)) return empty;
  const profiles = [];
  const seen = new Set();
  for (const candidate of data.profiles) {
    if (profiles.length >= MAX_ACCOUNT_PROFILES) break;
    if (!isPlainObject(candidate)) continue;
    if (Object.keys(candidate).some(key => !PROFILE_KEYS.has(key))) continue;
    if (typeof candidate.accountId !== "string" || !ACCOUNT_ID_PATTERN.test(candidate.accountId) || seen.has(candidate.accountId)) continue;
    if (!isPrintableText(candidate.displayName, 2, 60)) continue;
    if (validateAvatar(candidate.avatar).length) continue;
    if (typeof candidate.locale !== "string" || !LOCALE_PATTERN.test(candidate.locale)) continue;
    if (!isTimestamp(candidate.createdAtMs) || !isTimestamp(candidate.updatedAtMs) || candidate.updatedAtMs < candidate.createdAtMs) continue;
    seen.add(candidate.accountId);
    profiles.push({
      accountId: candidate.accountId,
      displayName: candidate.displayName.trim(),
      avatar: clone(candidate.avatar),
      locale: candidate.locale,
      createdAtMs: candidate.createdAtMs,
      updatedAtMs: candidate.updatedAtMs
    });
  }
  let activeSession = null;
  const session = data.activeSession;
  if (isPlainObject(session) && !Object.keys(session).some(key => !SESSION_KEYS.has(key))) {
    const accountExists = profiles.some(profile => profile.accountId === session.accountId);
    const ttl = session.expiresAtMs - session.startedAtMs;
    if (
      accountExists &&
      typeof session.sessionId === "string" && session.sessionId.length <= 48 && ID_PATTERN.test(session.sessionId) &&
      isTimestamp(session.startedAtMs) && isTimestamp(session.expiresAtMs) &&
      ttl >= MIN_ACCOUNT_SESSION_TTL_MS && ttl <= MAX_ACCOUNT_SESSION_TTL_MS
    ) {
      activeSession = clone(session);
    }
  }
  const maxSessionNumber = activeSession
    ? Number(String(activeSession.sessionId).replace(/^session-/, "")) || 0
    : 0;
  const storedNext = Number.isInteger(data.nextSessionNumber) && data.nextSessionNumber > maxSessionNumber
    ? data.nextSessionNumber
    : maxSessionNumber + 1;
  return {
    version: ACCOUNT_STORE_VERSION,
    nextSessionNumber: storedNext,
    profiles,
    activeSession
  };
}

export function serializeAccountStore(store) {
  const errors = validateAccountStore(store);
  if (errors.length) throw new Error(`Invalid account store: ${errors.join("; ")}`);
  return JSON.stringify(store);
}

export function describeAccountStore(store) {
  const errors = validateAccountStore(store);
  if (errors.length) return `Account store unavailable: ${errors[0]}`;
  const session = store.activeSession
    ? `active session ${store.activeSession.sessionId} for ${store.activeSession.accountId}`
    : "no active session";
  return `Account store: ${store.profiles.length} profile(s), ${session}, next session ${store.nextSessionNumber}.`;
}
