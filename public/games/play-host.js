import { getGameById, listGames } from "../src/hub/games-index.js";

const params = new URLSearchParams(window.location.search);
const requestedId = (params.get("game") || "").trim().toLowerCase();
const frame = document.getElementById("game-frame");
const titleEl = document.getElementById("game-title");
const statusEl = document.getElementById("host-status");
const restartBtn = document.getElementById("restart-btn");
const fullscreenBtn = document.getElementById("fullscreen-btn");
const frameWrap = document.getElementById("frame-wrap");

function setStatus(text) { statusEl.textContent = text; }

function isSafeRelativeGameTarget(target) {
  if (typeof target !== "string") return false;
  const t = target.trim();
  if (!t) return false;
  if (t.includes("\\") || t.includes("\0")) return false;
  if (t.startsWith("//") || t.startsWith("/") ) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(t)) return false; // any scheme (http:, https:, data:, javascript:, etc.)
  if (t.includes("..")) return false;
  // Allow only ./<name>.html or ./<name>/index.html (simple, no query/fragment traversal tricks)
  const ok = /^\.\/[a-z0-9][a-z0-9-]*(?:\.html|\/index\.html)$/.test(t);
  return ok;
}

function buildAllowlist() {
  const map = new Map();
  for (const game of listGames()) {
    if (!game || game.launchMode !== "standalone") continue;
    if (typeof game.id !== "string") continue;
    if (isSafeRelativeGameTarget(game.entryTarget)) {
      map.set(game.id, { id: game.id, title: game.titleEn || game.id, target: game.entryTarget });
    }
  }
  return map;
}

function isBoundedScorePayload(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  if (data.type !== "mul-yon:score") return false;
  const keys = Object.keys(data).sort();
  const allowed = ["elapsedMs", "gameId", "score", "stage", "tag", "type", "won"].sort();
  // allow subset but no unknown keys
  for (const k of keys) { if (!allowed.includes(k)) return false; }
  if (typeof data.gameId !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.gameId)) return false;
  if (!Number.isInteger(data.score) || data.score < 0 || data.score > 999999) return false;
  if (data.tag !== undefined && (typeof data.tag !== "string" || !/^[A-Z0-9]{1,3}$/.test(data.tag))) return false;
  if (data.elapsedMs !== undefined && (!Number.isInteger(data.elapsedMs) || data.elapsedMs < 0 || data.elapsedMs > 86400000)) return false;
  if (data.stage !== undefined && (!Number.isInteger(data.stage) || data.stage < 0 || data.stage > 99)) return false;
  if (data.won !== undefined && typeof data.won !== "boolean") return false;
  return true;
}

function onMessage(event) {
  // Only accept messages from our sandboxed iframe.
  if (!frame.contentWindow || event.source !== frame.contentWindow) return;
  // Sandboxed iframe without allow-same-origin should have opaque origin "null".
  // We accept "null" origin only when source matches the frame.
  if (event.origin !== "null" && event.origin !== window.location.origin) return;
  const data = event.data;
  if (!isBoundedScorePayload(data)) return;
  // Accept but do not persist PII; just surface a safe status line.
  const tag = data.tag ? ` (${data.tag})` : "";
  setStatus(`Score reported for ${data.gameId}${tag}: ${data.score}.`);
}

function resolveGame() {
  const allowlist = buildAllowlist();
  if (!requestedId) {
    return { ok: false, error: "Missing game id. Use play.html?game=<id>." };
  }
  const entry = allowlist.get(requestedId);
  if (!entry) {
    return { ok: false, error: `Unknown or disallowed game "${requestedId}".` };
  }
  const catalogEntry = getGameById(requestedId);
  if (!catalogEntry || catalogEntry.launchMode !== "standalone") {
    return { ok: false, error: "Game is not available as a standalone launch." };
  }
  // Re-validate the target from catalog (defense in depth).
  if (!isSafeRelativeGameTarget(catalogEntry.entryTarget)) {
    return { ok: false, error: "Game target failed safety validation." };
  }
  // Ensure target resolves within games folder (no .. segments).
  const target = catalogEntry.entryTarget;
  return { ok: true, entry: { id: catalogEntry.id, title: catalogEntry.titleEn || catalogEntry.id, target } };
}

function loadGame() {
  const resolved = resolveGame();
  if (!resolved.ok) {
    titleEl.textContent = "MUL YON PLAY";
    setStatus(resolved.error);
    frame.removeAttribute("src");
    return;
  }
  const { entry } = resolved;
  titleEl.textContent = "";
  const base = document.createTextNode("MUL YON ");
  const accent = document.createElement("span");
  accent.className = "brand-accent";
  accent.textContent = entry.title.toUpperCase();
  titleEl.appendChild(base);
  titleEl.appendChild(accent);
  frame.title = entry.title;
  frame.src = entry.target;
  setStatus(`Loaded ${entry.title} in sandboxed mode.`);
}

function restartGame() {
  const resolved = resolveGame();
  if (!resolved.ok) { setStatus(resolved.error); return; }
  // Reload by resetting src.
  frame.src = resolved.entry.target;
  setStatus(`Restarted ${resolved.entry.title}.`);
}

function toggleFullscreen() {
  const el = frameWrap;
  if (!el) return;
  if (document.fullscreenElement) {
    if (document.exitFullscreen) void document.exitFullscreen().catch(() => {});
    return;
  }
  if (el.requestFullscreen) void el.requestFullscreen().catch(() => { setStatus("Fullscreen unavailable."); });
  else setStatus("Fullscreen unavailable.");
}

restartBtn.addEventListener("click", restartGame);
fullscreenBtn.addEventListener("click", toggleFullscreen);
window.addEventListener("message", onMessage);
loadGame();
