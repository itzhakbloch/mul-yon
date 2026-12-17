import assert from "node:assert/strict";
import { createAvatarFromPreset } from "../public/src/avatar-builder.js";
import { createIrisRegistry, registerIrisIdentity } from "../public/src/iris-verifier.js";
import {
  ACCOUNT_STORE_VERSION,
  DEFAULT_ACCOUNT_SESSION_TTL_MS,
  MAX_ACCOUNT_PROFILES,
  MAX_ACCOUNT_SESSION_TTL_MS,
  MIN_ACCOUNT_SESSION_TTL_MS,
  createAccountStore,
  describeAccountStore,
  endAccountSession,
  findAccountProfile,
  getAccountSessionStatus,
  parseAccountStore,
  serializeAccountStore,
  startAccountSession,
  upsertAccountProfile,
  validateAccountStore
} from "../public/src/account-store.js";

const clone = value => structuredClone(value);
const hashA = "a".repeat(64);
const hashB = "b".repeat(64);

let registry = createIrisRegistry();
registry = registerIrisIdentity(registry, { irisHash: hashA, displayName: "Miri", now: 0 }).registry;
registry = registerIrisIdentity(registry, { irisHash: hashB, displayName: "Toby", now: 0 }).registry;

const avatar = createAvatarFromPreset("realistic-everyday", { avatarId: "avatar-miri", displayName: "Miri" });
const avatarTwo = createAvatarFromPreset("fantastical-horns", { avatarId: "avatar-toby", displayName: "Toby" });

assert.equal(ACCOUNT_STORE_VERSION, 1);
assert.equal(DEFAULT_ACCOUNT_SESSION_TTL_MS, 60 * 60 * 1000);
assert.ok(MIN_ACCOUNT_SESSION_TTL_MS < DEFAULT_ACCOUNT_SESSION_TTL_MS);
assert.ok(MAX_ACCOUNT_SESSION_TTL_MS > DEFAULT_ACCOUNT_SESSION_TTL_MS);

// ---- Empty store ----
const empty = createAccountStore();
assert.deepEqual(empty, { version: 1, nextSessionNumber: 1, profiles: [], activeSession: null });
assert.deepEqual(validateAccountStore(empty), []);

// ---- Profile creation and update ----
const emptySnapshot = clone(empty);
const registrySnapshot = clone(registry);
const avatarSnapshot = clone(avatar);
const created = upsertAccountProfile(empty, registry, {
  irisHash: hashA,
  displayName: "Miri",
  avatar,
  locale: "he-IL",
  now: 1000
});
assert.equal(created.ok, true);
assert.equal(created.code, "profile-created");
assert.equal(created.profile.accountId, "acct-0001");
assert.equal(created.profile.displayName, "Miri");
assert.equal(created.profile.locale, "he-IL");
assert.equal(created.profile.createdAtMs, 1000);
assert.equal(created.profile.updatedAtMs, 1000);
assert.deepEqual(created.profile.avatar, avatar);
assert.equal(created.store.profiles.length, 1);
assert.deepEqual(empty, emptySnapshot, "profile creation must not mutate the source store");
assert.deepEqual(registry, registrySnapshot, "profile creation must not mutate the iris registry");
assert.deepEqual(avatar, avatarSnapshot, "profile creation must not mutate the avatar");

const updated = upsertAccountProfile(created.store, registry, {
  irisHash: hashA,
  displayName: "Miri Updated",
  avatar: avatarTwo,
  locale: "en",
  now: 2000
});
assert.equal(updated.ok, true);
assert.equal(updated.code, "profile-updated");
assert.equal(updated.store.profiles.length, 1);
assert.equal(updated.profile.createdAtMs, 1000);
assert.equal(updated.profile.updatedAtMs, 2000);
assert.equal(updated.profile.displayName, "Miri Updated");
assert.deepEqual(updated.profile.avatar, avatarTwo);

const secondProfile = upsertAccountProfile(updated.store, registry, {
  irisHash: hashB,
  displayName: "Toby",
  avatar: avatarTwo,
  now: 2100
});
assert.equal(secondProfile.ok, true);
assert.equal(secondProfile.store.profiles.length, 2);
assert.equal(findAccountProfile(secondProfile.store, "acct-0002").displayName, "Toby");
assert.equal(findAccountProfile(secondProfile.store, "acct-9999"), null);

// ---- Rejections keep the store untouched ----
for (const [request, code] of [
  [{ irisHash: "c".repeat(64), displayName: "Ghost", avatar, now: 0 }, "unregistered"],
  [{ irisHash: hashA, displayName: "", avatar, now: 0 }, "invalid-profile"],
  [{ irisHash: hashA, displayName: "Miri", avatar: {}, now: 0 }, "invalid-profile"],
  [{ irisHash: hashA, displayName: "Miri", avatar, locale: "!!", now: 0 }, "invalid-profile"],
  [{ irisHash: hashA, displayName: "Miri", avatar, now: -1 }, "invalid-profile"],
  [{ irisHash: hashA, displayName: "Miri", avatar, now: 0, irisImage: "raw" }, "raw-biometric-rejected"]
]) {
  const rejected = upsertAccountProfile(created.store, registry, request);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.code, code);
  assert.equal(rejected.store, null);
  assert.deepEqual(created.store, upsertAccountProfile(created.store, registry, {
    irisHash: hashA,
    displayName: "Miri",
    avatar,
    locale: "he-IL",
    now: 1000
  }).store, "source store stays unchanged after rejection");
}

const suspendedRegistry = clone(registry);
suspendedRegistry.accounts[0].status = "suspended";
assert.equal(upsertAccountProfile(empty, suspendedRegistry, { irisHash: hashA, displayName: "Miri", avatar, now: 0 }).code, "account-suspended");

// ---- Profile limit ----
let bigRegistry = createIrisRegistry();
for (let index = 1; index <= 9; index += 1) {
  bigRegistry = registerIrisIdentity(bigRegistry, {
    irisHash: index.toString(16).padStart(64, "0"),
    displayName: `Player ${index}`,
    now: 0
  }).registry;
}
let bigStore = createAccountStore();
for (let index = 1; index <= MAX_ACCOUNT_PROFILES; index += 1) {
  const result = upsertAccountProfile(bigStore, bigRegistry, {
    irisHash: index.toString(16).padStart(64, "0"),
    displayName: `Player ${index}`,
    avatar,
    now: 0
  });
  assert.equal(result.ok, true);
  bigStore = result.store;
}
assert.equal(
  upsertAccountProfile(bigStore, bigRegistry, {
    irisHash: (MAX_ACCOUNT_PROFILES + 1).toString(16).padStart(64, "0"),
    displayName: "One Too Many",
    avatar,
    now: 0
  }).code,
  "profile-limit"
);

// ---- Sessions ----
const store = secondProfile.store;
const storeSnapshot = clone(store);
const started = startAccountSession(store, registry, { irisHash: hashA, now: 1000, ttlMs: 60_000 });
assert.equal(started.ok, true);
assert.equal(started.code, "session-started");
assert.equal(started.session.sessionId, "session-0001");
assert.equal(started.session.accountId, "acct-0001");
assert.equal(started.session.startedAtMs, 1000);
assert.equal(started.session.expiresAtMs, 61_000);
assert.equal(started.store.nextSessionNumber, 2);
assert.equal(started.profile.displayName, "Miri Updated");
assert.deepEqual(store, storeSnapshot, "starting a session must not mutate the source store");

const activeStatus = getAccountSessionStatus(started.store, 1000);
assert.equal(activeStatus.status, "active");
assert.equal(activeStatus.profile.accountId, "acct-0001");
assert.equal(activeStatus.session.sessionId, "session-0001");
const expiredStatus = getAccountSessionStatus(started.store, 61_000);
assert.equal(expiredStatus.status, "expired");
assert.equal(expiredStatus.profile, null);
assert.equal(getAccountSessionStatus(started.store, 61_001).status, "expired");
assert.equal(getAccountSessionStatus(store, 1000).status, "none");
assert.equal(getAccountSessionStatus({}, 1000).status, "invalid");

const ended = endAccountSession(started.store, { now: 2000 });
assert.equal(ended.ok, true);
assert.equal(ended.code, "session-ended");
assert.equal(ended.session.sessionId, "session-0001");
assert.equal(ended.store.activeSession, null);
assert.equal(getAccountSessionStatus(ended.store, 2000).status, "none");
assert.equal(endAccountSession(ended.store).code, "no-active-session");

const restarted = startAccountSession(ended.store, registry, { irisHash: hashB, now: 3000 });
assert.equal(restarted.session.sessionId, "session-0002");
assert.equal(restarted.session.accountId, "acct-0002");
assert.equal(restarted.store.nextSessionNumber, 3);

assert.equal(startAccountSession(store, registry, { irisHash: hashA, now: 1000, ttlMs: 0 }).code, "invalid-session");
assert.equal(startAccountSession(store, registry, { irisHash: hashA, now: 1000, ttlMs: MAX_ACCOUNT_SESSION_TTL_MS + 1 }).code, "invalid-session");
assert.equal(startAccountSession(store, registry, { irisHash: hashA, now: -1 }).code, "invalid-session");
assert.equal(startAccountSession(store, registry, { irisHash: hashA, now: 1000, sessionId: "Bad Session" }).code, "invalid-session");
assert.equal(startAccountSession(store, registry, { irisHash: "c".repeat(64), now: 1000 }).code, "unregistered");
assert.equal(startAccountSession(empty, registry, { irisHash: hashA, now: 1000 }).code, "profile-required");

// ---- Store validation ----
const unknownField = clone(secondProfile.store);
unknownField.extra = true;
assert.ok(validateAccountStore(unknownField).some(error => /unknown field/.test(error)));
const badVersion = clone(secondProfile.store);
badVersion.version = 2;
assert.ok(validateAccountStore(badVersion).some(error => /version/.test(error)));
const duplicateProfile = clone(secondProfile.store);
duplicateProfile.profiles.push(clone(duplicateProfile.profiles[0]));
assert.ok(validateAccountStore(duplicateProfile).some(error => /duplicate profile/.test(error)));
const badAvatar = clone(secondProfile.store);
badAvatar.profiles[0].avatar = {};
assert.ok(validateAccountStore(badAvatar).some(error => /avatar/.test(error)));
const badLocale = clone(secondProfile.store);
badLocale.profiles[0].locale = "!!";
assert.ok(validateAccountStore(badLocale).some(error => /locale/.test(error)));
const badTimes = clone(secondProfile.store);
badTimes.profiles[0].updatedAtMs = 1;
assert.ok(validateAccountStore(badTimes).some(error => /before createdAtMs/.test(error)));
const orphanSession = clone(started.store);
orphanSession.activeSession.accountId = "acct-9999";
assert.ok(validateAccountStore(orphanSession).some(error => /no matching profile/.test(error)));
const shortSession = clone(started.store);
shortSession.activeSession.expiresAtMs = shortSession.activeSession.startedAtMs + 1000;
assert.ok(validateAccountStore(shortSession).some(error => /session length/.test(error)));
const badCounter = clone(secondProfile.store);
badCounter.nextSessionNumber = 0;
assert.ok(validateAccountStore(badCounter).some(error => /nextSessionNumber/.test(error)));

// ---- Parse, recovery, and serialization ----
const serialized = serializeAccountStore(restarted.store);
assert.deepEqual(parseAccountStore(serialized), restarted.store);
assert.deepEqual(parseAccountStore("not json"), empty);
assert.deepEqual(parseAccountStore("null"), empty);
assert.deepEqual(parseAccountStore(JSON.stringify({ version: 99, profiles: [] })), empty);

const corrupted = JSON.parse(serialized);
corrupted.profiles.push(clone(corrupted.profiles[0]));
corrupted.profiles.push({ ...clone(corrupted.profiles[1]), accountId: "acct-0003", avatar: {} });
corrupted.activeSession.accountId = "acct-9999";
corrupted.nextSessionNumber = 0;
const recovered = parseAccountStore(JSON.stringify(corrupted));
assert.equal(recovered.profiles.length, restarted.store.profiles.length);
assert.equal(recovered.activeSession, null);
assert.equal(recovered.nextSessionNumber, 1);

const oversized = {
  version: 1,
  nextSessionNumber: 1,
  profiles: [...bigStore.profiles, {
    accountId: "acct-0009",
    displayName: "Ninth",
    avatar: clone(avatar),
    locale: "en",
    createdAtMs: 0,
    updatedAtMs: 0
  }],
  activeSession: null
};
assert.equal(parseAccountStore(JSON.stringify(oversized)).profiles.length, MAX_ACCOUNT_PROFILES);
assert.throws(() => serializeAccountStore(duplicateProfile), /Invalid account store/);

// ---- Descriptions ----
assert.ok(describeAccountStore(secondProfile.store).includes("2 profile(s)"));
assert.ok(describeAccountStore(restarted.store).includes("active session session-0002"));
assert.ok(describeAccountStore({}).includes("unavailable"));

console.log("Account store tests OK: Iris-linked profiles, avatar validation, bounded store, sessions with expiry, parse recovery, and immutability.");
