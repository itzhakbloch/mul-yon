/**
 * Additive registry for 10 classic 3D browser games (isolated packages).
 * Does NOT modify or replace the existing 2D games index.
 */
export const CLASSIC_3D_GAMES_INDEX_VERSION = 1;

const GAMES = Object.freeze([
  Object.freeze({ id: "neon-brick-breaker-3d", title: "Neon Brick Breaker 3D", genre: "classic-3d", version: "1.0.0", entry: "./games/neon-brick-breaker-3d/index.html", launchTarget: "./neon-brick-breaker-3d/index.html", palette: ["#0b1020", "#38f2ff", "#ff4fd8", "#ffd166", "#7cff6b"], controls: "Move: Arrow Keys / A D / pointer. Launch: Space / Click. Pause: P. Reset: R. Mute: M.", storageKey: "mul-yon:classic-3d:neon-brick-breaker-3d:best:v1", additive: true, status: "ready", launchMode: "standalone" }),
  Object.freeze({ id: "viper-grid-3d", title: "Viper Grid 3D", genre: "classic-3d", version: "1.0.0", entry: "./games/viper-grid-3d/index.html", launchTarget: "./viper-grid-3d/index.html", palette: ["#101820", "#67ff8f", "#ffe66d", "#ff6b6b", "#4dd3ff"], controls: "Steer: Arrow Keys / WASD. Pause: P. Reset: R. Mute: M.", storageKey: "mul-yon:classic-3d:viper-grid-3d:best:v1", additive: true, status: "ready", launchMode: "standalone" }),
  Object.freeze({ id: "sky-hopper-3d", title: "Sky Hopper 3D", genre: "classic-3d", version: "1.0.0", entry: "./games/sky-hopper-3d/index.html", launchTarget: "./sky-hopper-3d/index.html", palette: ["#14233a", "#7af0ff", "#ffd166", "#8dff7a", "#ff8fab"], controls: "Hop: Arrow Keys / WASD. Pause: P. Reset: R. Mute: M.", storageKey: "mul-yon:classic-3d:sky-hopper-3d:best:v1", additive: true, status: "ready", launchMode: "standalone" }),
  Object.freeze({ id: "stack-spire-3d", title: "Stack Spire 3D", genre: "classic-3d", version: "1.0.0", entry: "./games/stack-spire-3d/index.html", launchTarget: "./stack-spire-3d/index.html", palette: ["#1a1430", "#ff7ad9", "#7ae7ff", "#ffd166", "#9dffb0"], controls: "Drop: Space / Click / Tap. Pause: P. Reset: R. Mute: M.", storageKey: "mul-yon:classic-3d:stack-spire-3d:best:v1", additive: true, status: "ready", launchMode: "standalone" }),
  Object.freeze({ id: "orbit-blaster-3d", title: "Orbit Blaster 3D", genre: "classic-3d", version: "1.0.0", entry: "./games/orbit-blaster-3d/index.html", launchTarget: "./orbit-blaster-3d/index.html", palette: ["#050816", "#7df9ff", "#ff5fa2", "#ffe066", "#8aff80"], controls: "Rotate: Arrow Keys / A D. Thrust: Up / W. Fire: Space. Pause: P. Reset: R. Mute: M.", storageKey: "mul-yon:classic-3d:orbit-blaster-3d:best:v1", additive: true, status: "ready", launchMode: "standalone" }),
  Object.freeze({ id: "maze-runner-3d", title: "Maze Runner 3D", genre: "classic-3d", version: "1.0.0", entry: "./games/maze-runner-3d/index.html", launchTarget: "./maze-runner-3d/index.html", palette: ["#10142a", "#ffd166", "#7df9ff", "#ff7ab6", "#8dff8a"], controls: "Move: Arrow Keys / WASD. Pause: P. Reset: R. Mute: M.", storageKey: "mul-yon:classic-3d:maze-runner-3d:best:v1", additive: true, status: "ready", launchMode: "standalone" }),
  Object.freeze({ id: "pinball-pop-3d", title: "Pinball Pop 3D", genre: "classic-3d", version: "1.0.0", entry: "./games/pinball-pop-3d/index.html", launchTarget: "./pinball-pop-3d/index.html", palette: ["#1b1030", "#ff7bd5", "#7cf4ff", "#ffe36e", "#8cff9a"], controls: "Left flipper: Z / Left Arrow. Right flipper: / / Right Arrow. Plunger: Space. Pause: P. Reset: R. Mute: M.", storageKey: "mul-yon:classic-3d:pinball-pop-3d:best:v1", additive: true, status: "ready", launchMode: "standalone" }),
  Object.freeze({ id: "tile-match-cube-3d", title: "Tile Match Cube 3D", genre: "classic-3d", version: "1.0.0", entry: "./games/tile-match-cube-3d/index.html", launchTarget: "./tile-match-cube-3d/index.html", palette: ["#171a2e", "#ffb86b", "#7de3ff", "#d58cff", "#95ff9f"], controls: "Pick tile: Click / Tap. Rotate view: Arrow Keys / drag. Pause: P. Reset: R. Mute: M.", storageKey: "mul-yon:classic-3d:tile-match-cube-3d:best:v1", additive: true, status: "ready", launchMode: "standalone" }),
  Object.freeze({ id: "kart-drift-trial-3d", title: "Kart Drift Trial 3D", genre: "classic-3d", version: "1.0.0", entry: "./games/kart-drift-trial-3d/index.html", launchTarget: "./kart-drift-trial-3d/index.html", palette: ["#15202b", "#ff5f6d", "#ffc371", "#5ee7ff", "#8dff8b"], controls: "Steer: Arrow Keys / A D. Accelerate: Up / W. Brake: Down / S. Pause: P. Reset: R. Mute: M.", storageKey: "mul-yon:classic-3d:kart-drift-trial-3d:best:v1", additive: true, status: "ready", launchMode: "standalone" }),
  Object.freeze({ id: "simon-totem-3d", title: "Simon Totem 3D", genre: "classic-3d", version: "1.0.0", entry: "./games/simon-totem-3d/index.html", launchTarget: "./simon-totem-3d/index.html", palette: ["#120f22", "#ff5d8a", "#4de1ff", "#ffe66d", "#7dff8a"], controls: "Play pads: Click / Tap / 1-4 keys. Pause: P. Reset: R. Mute: M.", storageKey: "mul-yon:classic-3d:simon-totem-3d:best:v1", additive: true, status: "ready", launchMode: "standalone" }),
  Object.freeze({ id: "night-run-3d", title: "Night Run 3D", genre: "classic-3d", version: "1.0.0", entry: "./games/night-run-3d/index.html", launchTarget: "./night-run-3d/index.html", palette: ["#090d1a", "#38f2ff", "#ff4fd8", "#ffb347", "#ffd166"], controls: "Steer: Arrow Keys / A D. Gas/Brake: W S / Up Down. Drift: Space / Shift. Boost: E / B. Pause: P. Reset: R. Mute: M.", storageKey: "mul-yon:night-run-3d:best:v1", additive: true, status: "ready", launchMode: "standalone" })
]);

function cloneGame(game) {
  return { ...game, palette: Array.isArray(game.palette) ? [...game.palette] : [] };
}

export function listClassic3dGames() { return GAMES.map(cloneGame); }
export function getClassic3dGameById(id) {
  if (typeof id !== "string") return null;
  const found = GAMES.find((g) => g.id === id);
  return found ? cloneGame(found) : null;
}
export function validateClassic3dGameEntry(game) {
  const errors = [];
  if (!game || typeof game !== "object" || Array.isArray(game)) return ["game: expected plain object"];
  if (typeof game.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(game.id)) errors.push("game.id: invalid");
  if (typeof game.title !== "string" || !game.title.trim()) errors.push("game.title: required");
  if (game.genre !== "classic-3d") errors.push("game.genre: must be classic-3d");
  if (typeof game.version !== "string" || !/^\d+\.\d+\.\d+$/.test(game.version)) errors.push("game.version: invalid");
  if (typeof game.entry !== "string" || !game.entry.startsWith("./games/")) errors.push("game.entry: invalid");
  if (typeof game.launchTarget !== "string" || !game.launchTarget.startsWith("./")) errors.push("game.launchTarget: invalid");
  if (!Array.isArray(game.palette) || game.palette.length < 3) errors.push("game.palette: required");
  if (typeof game.controls !== "string" || !game.controls.trim()) errors.push("game.controls: required");
  if (typeof game.storageKey !== "string" || !game.storageKey.includes(game.id)) errors.push("game.storageKey: invalid");
  if (game.additive !== true) errors.push("game.additive: must be true");
  if (game.status !== "ready") errors.push("game.status: must be ready");
  if (game.launchMode !== "standalone") errors.push("game.launchMode: must be standalone");
  return errors;
}
export function validateClassic3dGamesIndex(games = GAMES) {
  const errors = [];
  if (!Array.isArray(games)) return ["games: expected array"];
  const seen = new Set();
  for (let i = 0; i < games.length; i += 1) {
    for (const err of validateClassic3dGameEntry(games[i])) errors.push(`games[${i}]: ${err}`);
    if (games[i] && typeof games[i] === "object" && seen.has(games[i].id)) errors.push(`games[${i}].id: duplicate ${games[i].id}`);
    if (games[i] && typeof games[i] === "object") seen.add(games[i].id);
  }
  return errors;
}
