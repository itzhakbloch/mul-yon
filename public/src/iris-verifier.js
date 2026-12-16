// Mock IrisHash verifier and one-human-one-account duplicate-guard registry.
// Pure and platform-neutral: no DOM, storage, network, biometric capture, or WebGL.
//
// Privacy contract: this module never accepts or stores raw iris images or
// biometric templates. Callers supply an already-derived IrisHash (64 hex
// characters). Real matching and zero-knowledge proofs belong behind a future
// adapter; this mock only validates hash format, uniqueness, and account state.

export const IRIS_VERIFIER_VERSION = 1;
export const IRIS_REGISTRY_VERSION = 1;
export const IRIS_HASH_HEX_LENGTH = 64;
export const IRIS_REGISTRY_MAX_ACCOUNTS = 10000;
export const IRIS_ACCOUNT_STATUSES = Object.freeze(["active", "suspended", "closed"]);
export const IRIS_VERIFICATION_CODES = Object.freeze([
  "registered",
  "verified",
  "invalid-request",
  "invalid-hash",
  "invalid-display-name",
  "invalid-registry",
  "duplicate-identity",
  "registry-full",
  "unregistered",
  "account-suspended",
  "account-closed",
  "raw-biometric-rejected"
]);

const IRIS_HASH_PATTERN = /^[a-f0-9]{64}$/;
const ACCOUNT_ID_PATTERN = /^acct-[0-9]{4,12}$/;
const CONTROL_CHARS_PATTERN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const MAX_DISPLAY_NAME_LENGTH = 80;

const REGISTRY_KEYS = new Set(["version", "nextAccountNumber", "accounts"]);
const ACCOUNT_KEYS = new Set(["accountId", "irisHash", "displayName", "status", "createdAtMs"]);
const RAW_BIOMETRIC_KEYS = new Set([
  "image",
  "imageData",
  "irisImage",
  "rawIris",
  "irisCode",
  "biometricSample",
  "template"
]);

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

function failure(code, reason, extra = {}) {
  return { ok: false, code, reason, account: null, registry: null, ...extra };
}

export function normalizeIrisHash(value) {
  if (typeof value !== "string") return "";
  const normalized = value.trim().toLowerCase();
  return IRIS_HASH_PATTERN.test(normalized) ? normalized : "";
}

export function isValidIrisHash(value) {
  return normalizeIrisHash(value) !== "";
}

function normalizeDisplayName(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_DISPLAY_NAME_LENGTH) return null;
  if (CONTROL_CHARS_PATTERN.test(trimmed)) return null;
  return trimmed;
}

function accountNumber(accountId) {
  return Number(accountId.slice("acct-".length));
}

export function createIrisRegistry() {
  return { version: IRIS_REGISTRY_VERSION, nextAccountNumber: 1, accounts: [] };
}

export function validateIrisRegistry(registry) {
  const errors = [];
  if (!isPlainObject(registry)) return ["registry: expected a plain object"];
  checkKeys(registry, REGISTRY_KEYS, "registry", errors);
  if (registry.version !== IRIS_REGISTRY_VERSION) {
    errors.push(`registry.version: expected ${IRIS_REGISTRY_VERSION}`);
  }
  if (!Number.isInteger(registry.nextAccountNumber) || registry.nextAccountNumber < 1) {
    errors.push("registry.nextAccountNumber: expected a positive integer");
  }
  if (!Array.isArray(registry.accounts)) {
    errors.push("registry.accounts: expected an array");
    return errors;
  }
  if (registry.accounts.length > IRIS_REGISTRY_MAX_ACCOUNTS) {
    errors.push(`registry.accounts: at most ${IRIS_REGISTRY_MAX_ACCOUNTS} accounts are allowed`);
  }
  const seenIds = new Set();
  const seenHashes = new Set();
  for (let index = 0; index < registry.accounts.length; index += 1) {
    const account = registry.accounts[index];
    const label = `registry.accounts[${index}]`;
    if (!isPlainObject(account)) {
      errors.push(`${label}: expected a plain object`);
      continue;
    }
    checkKeys(account, ACCOUNT_KEYS, label, errors);
    if (typeof account.accountId !== "string" || !ACCOUNT_ID_PATTERN.test(account.accountId)) {
      errors.push(`${label}.accountId: expected an id such as acct-0001`);
    } else {
      if (seenIds.has(account.accountId)) errors.push(`${label}.accountId: duplicate account id "${account.accountId}"`);
      seenIds.add(account.accountId);
      if (Number.isInteger(registry.nextAccountNumber) && accountNumber(account.accountId) >= registry.nextAccountNumber) {
        errors.push(`${label}.accountId: must be lower than registry.nextAccountNumber`);
      }
    }
    const hash = normalizeIrisHash(account.irisHash);
    if (!hash) {
      errors.push(`${label}.irisHash: expected ${IRIS_HASH_HEX_LENGTH} lowercase hex characters`);
    } else {
      if (seenHashes.has(hash)) errors.push(`${label}.irisHash: duplicate iris hash`);
      seenHashes.add(hash);
    }
    if (normalizeDisplayName(account.displayName) === null) {
      errors.push(`${label}.displayName: expected 1-${MAX_DISPLAY_NAME_LENGTH} printable characters`);
    }
    if (!IRIS_ACCOUNT_STATUSES.includes(account.status)) {
      errors.push(`${label}.status: expected one of ${IRIS_ACCOUNT_STATUSES.join(", ")}`);
    }
    if (!Number.isInteger(account.createdAtMs) || account.createdAtMs < 0) {
      errors.push(`${label}.createdAtMs: expected a non-negative integer`);
    }
  }
  return errors;
}

export function findIrisAccountByHash(registry, irisHash) {
  if (!isPlainObject(registry) || !Array.isArray(registry.accounts)) return null;
  const hash = normalizeIrisHash(irisHash);
  if (!hash) return null;
  const account = registry.accounts.find(candidate => (
    isPlainObject(candidate) && normalizeIrisHash(candidate.irisHash) === hash
  ));
  return account ? structuredClone(account) : null;
}

export function registerIrisIdentity(registry, request = {}) {
  const registryErrors = validateIrisRegistry(registry);
  if (registryErrors.length) return failure("invalid-registry", registryErrors[0]);
  if (!isPlainObject(request)) return failure("invalid-request", "Registration request must be a plain object.");
  const rawKey = Object.keys(request).find(key => RAW_BIOMETRIC_KEYS.has(key));
  if (rawKey) {
    return failure(
      "raw-biometric-rejected",
      `Raw biometric field "${rawKey}" is not accepted; provide only a derived IrisHash.`
    );
  }
  const hash = normalizeIrisHash(request.irisHash);
  if (!hash) {
    return failure("invalid-hash", `irisHash must be ${IRIS_HASH_HEX_LENGTH} hex characters.`);
  }
  const existing = findIrisAccountByHash(registry, hash);
  if (existing) {
    return failure(
      "duplicate-identity",
      `This IrisHash is already bound to ${existing.accountId}.`,
      { existingAccountId: existing.accountId }
    );
  }
  if (registry.accounts.length >= IRIS_REGISTRY_MAX_ACCOUNTS) {
    return failure("registry-full", "The local mock identity registry is full.");
  }
  const displayName = request.displayName === undefined
    ? `Player ${registry.nextAccountNumber}`
    : normalizeDisplayName(request.displayName);
  if (displayName === null) {
    return failure("invalid-display-name", `displayName must be 1-${MAX_DISPLAY_NAME_LENGTH} printable characters.`);
  }
  const createdAtMs = Number.isFinite(request.now) && request.now >= 0 ? Math.floor(request.now) : 0;
  const account = {
    accountId: `acct-${String(registry.nextAccountNumber).padStart(4, "0")}`,
    irisHash: hash,
    displayName,
    status: "active",
    createdAtMs
  };
  const nextRegistry = {
    version: IRIS_REGISTRY_VERSION,
    nextAccountNumber: registry.nextAccountNumber + 1,
    accounts: [...registry.accounts.map(entry => structuredClone(entry)), structuredClone(account)]
  };
  return {
    ok: true,
    code: "registered",
    reason: "",
    account: structuredClone(account),
    registry: nextRegistry
  };
}

export function verifyIrisIdentity(registry, irisHash) {
  const registryErrors = validateIrisRegistry(registry);
  if (registryErrors.length) {
    return { ok: false, code: "invalid-registry", reason: registryErrors[0], accountId: null, status: null };
  }
  const hash = normalizeIrisHash(irisHash);
  if (!hash) {
    return { ok: false, code: "invalid-hash", reason: `irisHash must be ${IRIS_HASH_HEX_LENGTH} hex characters.`, accountId: null, status: null };
  }
  const account = findIrisAccountByHash(registry, hash);
  if (!account) {
    return { ok: false, code: "unregistered", reason: "No account is bound to this IrisHash.", accountId: null, status: null };
  }
  if (account.status === "suspended") {
    return { ok: false, code: "account-suspended", reason: "This account is temporarily suspended.", accountId: account.accountId, status: account.status };
  }
  if (account.status === "closed") {
    return { ok: false, code: "account-closed", reason: "This account is closed.", accountId: account.accountId, status: account.status };
  }
  return { ok: true, code: "verified", reason: "", accountId: account.accountId, status: account.status };
}

export function parseIrisRegistry(raw) {
  const empty = createIrisRegistry();
  if (typeof raw !== "string" || raw.trim() === "") return empty;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (!isPlainObject(data) || data.version !== IRIS_REGISTRY_VERSION || !Array.isArray(data.accounts)) return empty;
  const accounts = [];
  const seenIds = new Set();
  const seenHashes = new Set();
  for (const candidate of data.accounts) {
    if (accounts.length >= IRIS_REGISTRY_MAX_ACCOUNTS) break;
    if (!isPlainObject(candidate)) continue;
    if (Object.keys(candidate).some(key => !ACCOUNT_KEYS.has(key))) continue;
    const accountId = typeof candidate.accountId === "string" && ACCOUNT_ID_PATTERN.test(candidate.accountId)
      ? candidate.accountId
      : "";
    const irisHash = normalizeIrisHash(candidate.irisHash);
    const displayName = normalizeDisplayName(candidate.displayName);
    const status = IRIS_ACCOUNT_STATUSES.includes(candidate.status) ? candidate.status : "";
    const createdAtMs = Number.isInteger(candidate.createdAtMs) && candidate.createdAtMs >= 0
      ? candidate.createdAtMs
      : null;
    if (!accountId || !irisHash || displayName === null || !status || createdAtMs === null) continue;
    if (seenIds.has(accountId) || seenHashes.has(irisHash)) continue;
    seenIds.add(accountId);
    seenHashes.add(irisHash);
    accounts.push({ accountId, irisHash, displayName, status, createdAtMs });
  }
  let nextAccountNumber = 1;
  for (const account of accounts) {
    nextAccountNumber = Math.max(nextAccountNumber, accountNumber(account.accountId) + 1);
  }
  return { version: IRIS_REGISTRY_VERSION, nextAccountNumber, accounts };
}

export function serializeIrisRegistry(registry) {
  const errors = validateIrisRegistry(registry);
  if (errors.length) throw new Error(`Invalid iris registry: ${errors.join("; ")}`);
  return JSON.stringify({
    version: IRIS_REGISTRY_VERSION,
    nextAccountNumber: registry.nextAccountNumber,
    accounts: registry.accounts.map(account => structuredClone(account))
  });
}

export function describeIrisRegistry(registry) {
  const errors = validateIrisRegistry(registry);
  if (errors.length) return `Iris registry unavailable: ${errors[0]}`;
  const counts = { active: 0, suspended: 0, closed: 0 };
  for (const account of registry.accounts) counts[account.status] += 1;
  const total = registry.accounts.length;
  return `Iris registry: ${total} account${total === 1 ? "" : "s"} (${counts.active} active, ${counts.suspended} suspended, ${counts.closed} closed), next acct-${String(registry.nextAccountNumber).padStart(4, "0")}.`;
}

export function describeIrisVerification(result) {
  if (!isPlainObject(result)) return "Iris verification unavailable.";
  if (result.code === "verified") return `Iris identity verified for ${result.accountId}.`;
  if (result.code === "registered") {
    return `Iris identity registered as ${result.account?.accountId ?? "a new account"}.`;
  }
  if (result.code === "duplicate-identity") return `Duplicate identity rejected: ${result.reason}`;
  return `Iris verification failed (${result.code}): ${result.reason}`;
}
