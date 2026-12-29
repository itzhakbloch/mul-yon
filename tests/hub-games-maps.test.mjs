import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  listGames,
  validateGamesIndex,
  validateGameEntry,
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
  validateAtlasEntry,
  filterWorldAtlas,
  groupAtlasByRealm,
  recordRecentWorld,
  toggleWorldBookmark,
  createEmptyWorldLists,
  serializeWorldLists,
  parseWorldLists
} from "../public/src/hub/maps-index.js";

test("games index: contains ONLY genuinely playable standalone arcade games (Grid Viper, Neon Alley, Court Rally, Signal Bastion, Harbor Tiles)", () => {
  const games = listGames();
  assert.deepEqual(validateGamesIndex(games), []);
  assert.equal(games.length, 5);
  assert.deepEqual(games.map((g) => g.id), ["grid-viper", "neon-alley", "court-rally", "signal-bastion", "harbor-tiles"]);

  for (const game of games) {
    assert.equal(game.status, "ready");
    assert.equal(game.launchMode, "standalone");
    assert.deepEqual(game.launchModes, ["standalone"]);
    assert.equal(game.worldEntryRoute, null);
    assert.equal(game.supportsLocalHighScores, true);
    const targetPath = path.join(process.cwd(), game.entryTarget.replace(/^\.\//, "public/"));
    assert.ok(fs.existsSync(targetPath), `missing target file: ${targetPath}`);
    const html = fs.readFileSync(targetPath, "utf8");
    assert.doesNotMatch(html, /brooklyn\.html/);
    assert.doesNotMatch(html, /webgl/i);
  }
  assert.equal(games[0].entryTarget, "./games/grid-viper.html");
  assert.equal(games[1].entryTarget, "./games/neon-alley.html");
  assert.equal(games[2].entryTarget, "./games/court-rally.html");
  assert.equal(games[3].entryTarget, "./games/signal-bastion.html");
  assert.equal(games[4].entryTarget, "./games/harbor-tiles.html");
  assert.equal(filterGames(games, { mode: "standalone" }).length, 5);
  assert.equal(filterGames(games, { mode: "in-world" }).length, 0);
});

test("games index: validator rejects standalone game redirecting to 3D world index.html", () => {
  const bad = validateGameEntry({
    id: "bad-game",
    titleEn: "Bad",
    status: "ready",
    launchMode: "standalone",
    launchModes: ["standalone"],
    entryTarget: "./index.html?world=atlantic-ave",
    worldEntryRoute: "./index.html",
    supportsLocalHighScores: false,
    highScoreCap: 5
  });
  assert.ok(bad.some((e) => e.includes("must not redirect to index.html")));
  assert.ok(bad.some((e) => e.includes("must not link to the 3D world")));
});

test("games high scores: cap, deterministic tie-breaking, and non-PII nickname", () => {
  let board = createEmptyScoreBoard();
  board = recordHighScore(board, { gameId: "grid-viper", score: 100, nickname: "bob", achievedAtMs: 1000 }, { cap: 2 }).board;
  board = recordHighScore(board, { gameId: "grid-viper", score: 100, nickname: "alice", achievedAtMs: 900 }, { cap: 2 }).board;
  board = recordHighScore(board, { gameId: "grid-viper", score: 50, nickname: "eve", achievedAtMs: 800 }, { cap: 2 }).board;
  const top = getHighScores(board, "grid-viper", 10);
  assert.equal(top.length, 2);
  assert.equal(top[0].nickname, "ALICE");
  assert.equal(top[1].nickname, "BOB");
  assert.equal(normalizeNicknameTag("  ok_name  "), "OK_NAME");
  assert.equal(normalizeNicknameTag(""), "GUEST");
  assert.equal(normalizeNicknameTag("this-name-is-way-too-long"), "GUEST");
  assert.equal(recordHighScore(board, { gameId: "grid-viper", score: -1, nickname: "A", achievedAtMs: 1 }, { cap: 2 }).ok, false);
  assert.equal(recordHighScore(board, { gameId: "grid-viper", score: 1, nickname: "A", achievedAtMs: 1, email: "x@y.com" }, { cap: 2 }).ok, false);
  assert.deepEqual(parseScoreBoard(serializeScoreBoard(board)), board);
});

test("maps index: empty by default and strictly reserved for present-day real-world maps", () => {
  assert.deepEqual(listWorldAtlasEntries(), []);
  assert.deepEqual(validateMapsIndex([]), []);
  assert.deepEqual(groupAtlasByRealm([]), { "real-world": [] });

  const presentDay = {
    key: "present-sample",
    worldId: "present-sample-id",
    nameEn: "Present Day Sample",
    realmType: "real-world",
    period: "present-day",
    year: 2026,
    environment: "urban-street",
    safeZone: true,
    status: "ready",
    sourcePath: "public/worlds/real-world/sample.json",
    tags: ["sample"]
  };
  assert.deepEqual(validateAtlasEntry(presentDay), []);

  // Reject era, fiction, historical years, and non-real-world source paths
  assert.ok(validateAtlasEntry({ ...presentDay, realmType: "era" }).length > 0);
  assert.ok(validateAtlasEntry({ ...presentDay, realmType: "fiction" }).length > 0);
  assert.ok(validateAtlasEntry({ ...presentDay, era: "1980s" }).length > 0);
  assert.ok(validateAtlasEntry({ ...presentDay, period: "historical" }).length > 0);
  assert.ok(validateAtlasEntry({ ...presentDay, year: 1984 }).length > 0);
  assert.ok(validateAtlasEntry({ ...presentDay, sourcePath: "public/worlds/era/1980s/sample.json" }).length > 0);

  assert.equal(filterWorldAtlas([presentDay, { ...presentDay, key: "bad", realmType: "era" }]).length, 1);

  let lists = createEmptyWorldLists();
  lists = recordRecentWorld(lists, "present-sample", [presentDay]).state;
  assert.deepEqual(lists.recent, ["present-sample"]);
  const b1 = toggleWorldBookmark(lists, "present-sample", [presentDay]);
  assert.equal(b1.active, true);
  assert.deepEqual(parseWorldLists(serializeWorldLists(b1.state), [presentDay]).bookmarks, ["present-sample"]);
});
