import test from "node:test";
import assert from "node:assert/strict";

import {
  listGames,
  validateGamesIndex,
  filterGames,
  recordHighScore,
  getHighScores,
  createEmptyScoreBoard,
  normalizeNicknameTag,
  serializeScoreBoard,
  parseScoreBoard
} from "../public/src/hub/games-index.js";

import {
  listWorldAtlasEntries,
  validateMapsIndex,
  filterWorldAtlas,
  groupAtlasByRealm,
  buildAtlasLaunchHref,
  recordRecentWorld,
  toggleWorldBookmark,
  createEmptyWorldLists,
  serializeWorldLists,
  parseWorldLists
} from "../public/src/hub/maps-index.js";

test("games index: valid and includes Grid Viper", () => {
  const games = listGames();
  assert.deepEqual(validateGamesIndex(games), []);
  const gv = games.find((g) => g.id === "grid-viper");
  assert.ok(gv);
  assert.equal(gv.status, "ready");
  assert.ok(gv.launchModes.includes("in-world"));
  assert.equal(gv.supportsLocalHighScores, true);
});

test("games index: filtering is deterministic", () => {
  const games = listGames();
  assert.equal(filterGames(games, { status: "ready" }).length, 1);
  assert.equal(filterGames(games, { mode: "in-world" }).length, 1);
  assert.deepEqual(filterGames(games, { text: "grid" }).map((g) => g.id), ["grid-viper"]);
});

test("games high scores: cap, deterministic tie-breaking, and non-PII nickname", () => {
  let board = createEmptyScoreBoard();
  const e1 = recordHighScore(board, { gameId: "grid-viper", score: 100, nickname: "bob", achievedAtMs: 1000 }, { cap: 2 });
  assert.equal(e1.ok, true);
  board = e1.board;
  const e2 = recordHighScore(board, { gameId: "grid-viper", score: 100, nickname: "alice", achievedAtMs: 900 }, { cap: 2 });
  board = e2.board;
  const e3 = recordHighScore(board, { gameId: "grid-viper", score: 50, nickname: "eve", achievedAtMs: 800 }, { cap: 2 });
  board = e3.board;
  const top = getHighScores(board, "grid-viper", 10);
  // cap 2
  assert.equal(top.length, 2);
  // tie on score: earlier achievedAtMs first
  assert.equal(top[0].nickname, "ALICE");
  assert.equal(top[1].nickname, "BOB");

  // nickname normalization rejects weird/PII-like long input
  assert.equal(normalizeNicknameTag("  ok_name  "), "OK_NAME");
  assert.equal(normalizeNicknameTag(""), "GUEST");
  assert.equal(normalizeNicknameTag("this-name-is-way-too-long"), "GUEST");

  // rejects invalid score entries
  const bad = recordHighScore(board, { gameId: "grid-viper", score: -1, nickname: "A", achievedAtMs: 1 }, { cap: 2 });
  assert.equal(bad.ok, false);
  const pii = recordHighScore(board, { gameId: "grid-viper", score: 1, nickname: "A", achievedAtMs: 1, email: "x@y.com" }, { cap: 2 });
  assert.equal(pii.ok, false);

  const roundTrip = parseScoreBoard(serializeScoreBoard(board));
  assert.deepEqual(roundTrip, board);
});

test("maps index: matches real Brooklyn world metadata and validates", () => {
  const entries = listWorldAtlasEntries();
  assert.deepEqual(validateMapsIndex(entries), []);
  const atlantic = entries.find((e) => e.key === "atlantic-ave");
  const greenpoint = entries.find((e) => e.key === "greenpoint");
  assert.ok(atlantic);
  assert.ok(greenpoint);
  // exact metadata from world files
  assert.equal(atlantic.worldId, "brooklyn-1984");
  assert.equal(atlantic.name, "Brooklyn, October 1984");
  assert.equal(atlantic.realmType, "era");
  assert.equal(atlantic.launchWorldId, "atlantic-ave");
  assert.equal(greenpoint.worldId, "greenpoint-1984");
  assert.equal(greenpoint.name, "Greenpoint Avenue, Brooklyn · October 1984");
  assert.equal(greenpoint.realmType, "era");
  assert.equal(greenpoint.launchWorldId, "greenpoint");
  assert.equal(greenpoint.environment, "waterfront-street");
});

test("maps index: strict realm separation and filters", () => {
  const entries = listWorldAtlasEntries();
  const grouped = groupAtlasByRealm(entries);
  assert.equal(grouped.era.length, 2);
  assert.equal(grouped["real-world"].length, 0);
  assert.equal(grouped.fiction.length, 0);
  // no cross-realm leakage
  assert.ok(grouped.era.every((e) => e.realmType === "era"));

  assert.equal(filterWorldAtlas(entries, { realm: "fiction" }).length, 0);
  assert.equal(filterWorldAtlas(entries, { realm: "era" }).length, 2);
  assert.equal(filterWorldAtlas(entries, { environment: "waterfront-street" }).length, 1);
  assert.equal(filterWorldAtlas(entries, { safeZoneOnly: true }).length, 2);
  assert.equal(filterWorldAtlas(entries, { text: "גרינפוינט" }).length, 1);
});

test("maps index: safe launch href builder and invalid targets rejected", () => {
  const a = buildAtlasLaunchHref("atlantic-ave");
  assert.equal(a.ok, true);
  assert.equal(a.href, "./index.html?world=atlantic-ave");
  const g = buildAtlasLaunchHref("greenpoint");
  assert.equal(g.ok, true);
  assert.equal(g.href, "./index.html?world=greenpoint");

  const bad = buildAtlasLaunchHref("https://evil.example");
  assert.equal(bad.ok, false);
  const badBase = buildAtlasLaunchHref("atlantic-ave", "https://evil.example");
  assert.equal(badBase.ok, false);
});

test("maps index: recent worlds LRU and bookmarks are pure and round-trip safe", () => {
  let state = createEmptyWorldLists();
  const r1 = recordRecentWorld(state, "atlantic-ave");
  assert.equal(r1.ok, true);
  state = r1.state;
  const r2 = recordRecentWorld(state, "greenpoint");
  state = r2.state;
  assert.deepEqual(state.recent, ["greenpoint", "atlantic-ave"]);
  // LRU bump
  const r3 = recordRecentWorld(state, "atlantic-ave");
  state = r3.state;
  assert.deepEqual(state.recent, ["atlantic-ave", "greenpoint"]);

  // unknown world rejected
  const bad = recordRecentWorld(state, "mars");
  assert.equal(bad.ok, false);

  // bookmarks
  const b1 = toggleWorldBookmark(state, "greenpoint");
  assert.equal(b1.ok, true);
  assert.equal(b1.active, true);
  state = b1.state;
  const b2 = toggleWorldBookmark(state, "greenpoint");
  assert.equal(b2.active, false);
  state = b2.state;
  assert.deepEqual(state.bookmarks, []);

  const roundTrip = parseWorldLists(serializeWorldLists(r3.state));
  assert.deepEqual(roundTrip.recent, ["atlantic-ave", "greenpoint"]);

  // parse filters unknowns
  const cleaned = parseWorldLists(JSON.stringify({ version: 1, recent: ["mars", "greenpoint", "greenpoint"], bookmarks: ["nope", "atlantic-ave"] }));
  assert.deepEqual(cleaned.recent, ["greenpoint"]);
  assert.deepEqual(cleaned.bookmarks, ["atlantic-ave"]);
});
