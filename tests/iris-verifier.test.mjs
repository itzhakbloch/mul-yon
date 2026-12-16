import assert from "node:assert/strict";
import {
  IRIS_ACCOUNT_STATUSES,
  IRIS_HASH_HEX_LENGTH,
  IRIS_REGISTRY_MAX_ACCOUNTS,
  IRIS_REGISTRY_VERSION,
  IRIS_VERIFICATION_CODES,
  IRIS_VERIFIER_VERSION,
  createIrisRegistry,
  describeIrisRegistry,
  describeIrisVerification,
  findIrisAccountByHash,
  isValidIrisHash,
  normalizeIrisHash,
  parseIrisRegistry,
  registerIrisIdentity,
  serializeIrisRegistry,
  validateIrisRegistry,
  verifyIrisIdentity
} from "../public/src/iris-verifier.js";

const clone = value => structuredClone(value);
const hashA = "a".repeat(64);
const hashB = "b".repeat(64);

// ---- Constants and hash normalization ----
assert.equal(IRIS_VERIFIER_VERSION, 1);
assert.equal(IRIS_REGISTRY_VERSION, 1);
assert.equal(IRIS_HASH_HEX_LENGTH, 64);
assert.ok(IRIS_ACCOUNT_STATUSES.includes("active"));
assert.ok(IRIS_ACCOUNT_STATUSES.includes("suspended"));
assert.ok(IRIS_VERIFICATION_CODES.includes("duplicate-identity"));

assert.equal(normalizeIrisHash(` ${hashA.toUpperCase()} `), hashA);
assert.equal(normalizeIrisHash("abc"), "");
assert.equal(normalizeIrisHash("g".repeat(64)), "");
assert.equal(normalizeIrisHash(42), "");
assert.equal(isValidIrisHash(hashA), true);
assert.equal(isValidIrisHash("not-a-hash"), false);

// ---- Empty registry ----
const empty = createIrisRegistry();
assert.deepEqual(empty, { version: 1, nextAccountNumber: 1, accounts: [] });
assert.deepEqual(validateIrisRegistry(empty), []);

// ---- Registration and duplicate guard ----
const emptySnapshot = clone(empty);
const first = registerIrisIdentity(empty, { irisHash: hashA, displayName: "Miri", now: 1000 });
assert.equal(first.ok, true);
assert.equal(first.code, "registered");
assert.equal(first.account.accountId, "acct-0001");
assert.equal(first.account.irisHash, hashA);
assert.equal(first.account.displayName, "Miri");
assert.equal(first.account.status, "active");
assert.equal(first.account.createdAtMs, 1000);
assert.deepEqual(Object.keys(first.account).sort(), ["accountId", "createdAtMs", "displayName", "irisHash", "status"]);
assert.equal(first.registry.accounts.length, 1);
assert.equal(first.registry.nextAccountNumber, 2);
assert.deepEqual(empty, emptySnapshot, "registration must not mutate the input registry");
assert.deepEqual(validateIrisRegistry(first.registry), []);

const firstRegistrySnapshot = clone(first.registry);
const duplicate = registerIrisIdentity(first.registry, { irisHash: ` ${hashA.toUpperCase()} ` });
assert.equal(duplicate.ok, false);
assert.equal(duplicate.code, "duplicate-identity");
assert.equal(duplicate.existingAccountId, "acct-0001");
assert.equal(duplicate.registry, null);
assert.deepEqual(first.registry, firstRegistrySnapshot, "duplicate rejection must not mutate the registry");

const second = registerIrisIdentity(first.registry, { irisHash: hashB });
assert.equal(second.ok, true);
assert.equal(second.account.accountId, "acct-0002");
assert.equal(second.account.displayName, "Player 2");
assert.equal(second.registry.accounts.length, 2);

assert.equal(registerIrisIdentity(second.registry, { irisHash: "bad" }).code, "invalid-hash");
assert.equal(registerIrisIdentity(second.registry, null).code, "invalid-request");
const hashC = "c".repeat(64);
assert.equal(registerIrisIdentity(second.registry, { irisHash: hashC, displayName: "" }).code, "invalid-display-name");
assert.equal(registerIrisIdentity(second.registry, { irisHash: hashC, displayName: "x".repeat(81) }).code, "invalid-display-name");
assert.equal(registerIrisIdentity(second.registry, { irisHash: hashC, displayName: "bad\u0000name" }).code, "invalid-display-name");
assert.equal(registerIrisIdentity(second.registry, { irisHash: hashC, displayName: 7 }).code, "invalid-display-name");

// Raw biometric input is rejected: only a derived IrisHash may enter the registry.
for (const rawKey of ["irisImage", "imageData", "rawIris", "irisCode", "biometricSample", "template", "image"]) {
  const rejected = registerIrisIdentity(second.registry, { irisHash: "c".repeat(64), [rawKey]: "raw-biometric" });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.code, "raw-biometric-rejected");
  assert.ok(rejected.reason.includes(rawKey));
}

// Invalid registries are rejected before any registration work.
const duplicateRegistry = clone(first.registry);
duplicateRegistry.accounts.push(clone(duplicateRegistry.accounts[0]));
assert.ok(validateIrisRegistry(duplicateRegistry).some(error => /duplicate/.test(error)));
assert.equal(registerIrisIdentity(duplicateRegistry, { irisHash: "d".repeat(64) }).code, "invalid-registry");

// Registry capacity is bounded.
const fullAccounts = [];
for (let index = 1; index <= IRIS_REGISTRY_MAX_ACCOUNTS; index += 1) {
  fullAccounts.push({
    accountId: `acct-${String(index).padStart(4, "0")}`,
    irisHash: index.toString(16).padStart(64, "0"),
    displayName: `Player ${index}`,
    status: "active",
    createdAtMs: 0
  });
}
const fullRegistry = {
  version: 1,
  nextAccountNumber: IRIS_REGISTRY_MAX_ACCOUNTS + 1,
  accounts: fullAccounts
};
assert.deepEqual(validateIrisRegistry(fullRegistry), []);
assert.equal(registerIrisIdentity(fullRegistry, { irisHash: "f".repeat(64) }).code, "registry-full");

// ---- Lookup and mock verification ----
assert.equal(findIrisAccountByHash(first.registry, hashA.toUpperCase()).accountId, "acct-0001");
assert.equal(findIrisAccountByHash(first.registry, hashB), null);
assert.equal(findIrisAccountByHash(first.registry, "bad"), null);

const registrySnapshot = clone(first.registry);
const verified = verifyIrisIdentity(first.registry, hashA);
assert.equal(verified.ok, true);
assert.equal(verified.code, "verified");
assert.equal(verified.accountId, "acct-0001");
assert.equal(verified.status, "active");
assert.deepEqual(first.registry, registrySnapshot, "verification must not mutate the registry");

assert.equal(verifyIrisIdentity(first.registry, hashB).code, "unregistered");
assert.equal(verifyIrisIdentity(first.registry, "bad").code, "invalid-hash");
assert.equal(verifyIrisIdentity({}, hashA).code, "invalid-registry");

const suspendedRegistry = clone(first.registry);
suspendedRegistry.accounts[0].status = "suspended";
assert.deepEqual(validateIrisRegistry(suspendedRegistry), []);
const suspended = verifyIrisIdentity(suspendedRegistry, hashA);
assert.equal(suspended.ok, false);
assert.equal(suspended.code, "account-suspended");
assert.equal(suspended.accountId, "acct-0001");

const closedRegistry = clone(first.registry);
closedRegistry.accounts[0].status = "closed";
assert.equal(verifyIrisIdentity(closedRegistry, hashA).code, "account-closed");

// ---- Parsing, serialization, and corruption recovery ----
const serialized = serializeIrisRegistry(first.registry);
assert.deepEqual(parseIrisRegistry(serialized), first.registry);
assert.deepEqual(parseIrisRegistry("not json"), empty);
assert.deepEqual(parseIrisRegistry("null"), empty);
assert.deepEqual(parseIrisRegistry(JSON.stringify({ version: 99, accounts: [] })), empty);

const corrupted = JSON.stringify({
  version: 1,
  nextAccountNumber: 99,
  accounts: [
    { accountId: "acct-0001", irisHash: hashA, displayName: "Miri", status: "active", createdAtMs: 1000 },
    { accountId: "acct-0001", irisHash: hashB, displayName: "Duplicate id", status: "active", createdAtMs: 0 },
    { accountId: "acct-0002", irisHash: hashA, displayName: "Duplicate hash", status: "active", createdAtMs: 0 },
    { accountId: "acct-0003", irisHash: "bad", displayName: "Bad hash", status: "active", createdAtMs: 0 },
    { accountId: "acct-0004", irisHash: hashB, displayName: "Bad status", status: "bogus", createdAtMs: 0 },
    { accountId: "acct-0005", irisHash: hashB, displayName: "Unknown field", status: "active", createdAtMs: 0, image: "raw" }
  ]
});
const recovered = parseIrisRegistry(corrupted);
assert.equal(recovered.accounts.length, 1);
assert.equal(recovered.accounts[0].accountId, "acct-0001");
assert.equal(recovered.nextAccountNumber, 2);

// Parsing caps oversized registries at the bounded maximum.
const extraAccounts = [];
for (let index = 1; index <= 5; index += 1) {
  const number = IRIS_REGISTRY_MAX_ACCOUNTS + index;
  extraAccounts.push({
    accountId: `acct-${String(number).padStart(4, "0")}`,
    irisHash: (number + 0xabcde).toString(16).padStart(64, "0"),
    displayName: `Extra ${index}`,
    status: "active",
    createdAtMs: 0
  });
}
const oversized = parseIrisRegistry(JSON.stringify({
  version: 1,
  nextAccountNumber: IRIS_REGISTRY_MAX_ACCOUNTS + 6,
  accounts: [...fullAccounts, ...extraAccounts]
}));
assert.equal(oversized.accounts.length, IRIS_REGISTRY_MAX_ACCOUNTS);

assert.throws(() => serializeIrisRegistry(duplicateRegistry), /Invalid iris registry/);

// ---- Descriptions ----
assert.ok(describeIrisRegistry(first.registry).includes("1 account"));
assert.ok(describeIrisRegistry(first.registry).includes("1 active"));
assert.ok(describeIrisRegistry({}).includes("unavailable"));
assert.ok(describeIrisVerification(verified).includes("verified"));
assert.ok(describeIrisVerification(duplicate).includes("Duplicate identity"));
assert.ok(describeIrisVerification(first).includes("acct-0001"));
assert.equal(describeIrisVerification(null), "Iris verification unavailable.");

console.log("Iris verifier tests OK: IrisHash format validation, duplicate-guard registration, raw-biometric rejection, bounded registry capacity, mock verification states, versioned parse/serialize recovery, and descriptions.");
