import { getGameById, listGames } from "../src/hub/games-index.js";
import { getClassic3dGameById, listClassic3dGames } from "../src/hub/games-classic-3d-index.js";

const params = new URLSearchParams(window.location.search);
const requestedId = (params.get("game") || "").trim().toLowerCase();
const frame = document.getElementById("game-frame");
const titleEl = document.getElementById("game-title");
const statusEl = document.getElementById("host-status");
const restartBtn = document.getElementById("restart-btn");
const fullscreenBtn = document.getElementById("fullscreen-btn");
const frameWrap = document.getElementById("frame-wrap");

function setStatus(text) { statusEl.textContent = text; }

function normalizeGameFrameTarget(target) {
  if (typeof target !== "string") return null;
  const t = target.trim();
  if (!t) return null;
  if (t.includes("\\") || t.includes("\0") || t.includes("?") || t.includes("#")) return null;
  if (t.startsWith("//") || t.startsWith("/")) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(t)) return null; // any scheme (http:, https:, data:, javascript:, etc.)
  if (t.includes("..")) return null;
  // Catalog entries use ./games/<name>.html relative to index.html; normalize to ./<name>.html for play.html.
  const normalized = t.startsWith("./games/") ? `./${t.slice("./games/".length)}` : t;
  // Allow only ./<name>.html or ./<name>/index.html and never allow framing play.html recursively.
  if (normalized === "./play.html") return null;
  if (!/^\.\/[a-z0-9][a-z0-9-]*(?:\.html|\/index\.html)$/.test(normalized)) return null;
  return normalized;
}

function isSafeRelativeGameTarget(target) {
  return normalizeGameFrameTarget(target) !== null;
}

function buildAllowlist() {
  const map = new Map();
  for (const game of listGames()) {
    if (!game || game.launchMode !== "standalone") continue;
    if (typeof game.id !== "string") continue;
    const normalized = normalizeGameFrameTarget(game.entryTarget);
    if (normalized) {
      map.set(game.id, { id: game.id, title: game.titleEn || game.id, target: normalized });
    }
  }
  // Additive: classic 3D games (isolated packages) use launchTarget relative to public/games/.
  for (const game of listClassic3dGames()) {
    if (!game || game.launchMode !== "standalone" || typeof game.id !== "string") continue;
    const normalized = normalizeGameFrameTarget(game.launchTarget || game.entry);
    if (normalized) {
      map.set(game.id, { id: game.id, title: game.title || game.id, target: normalized });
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
  const classic3dEntry = catalogEntry ? null : getClassic3dGameById(requestedId);
  const source = catalogEntry || classic3dEntry;
  if (!source || source.launchMode !== "standalone") {
    return { ok: false, error: "Game is not available as a standalone launch." };
  }
  // Re-validate and normalize the target from catalog (defense in depth).
  const rawTarget = catalogEntry ? catalogEntry.entryTarget : (classic3dEntry.launchTarget || classic3dEntry.entry);
  const target = normalizeGameFrameTarget(rawTarget);
  if (!target) {
    return { ok: false, error: "Game target failed safety validation." };
  }
  const title = catalogEntry ? (catalogEntry.titleEn || catalogEntry.id) : (classic3dEntry.title || classic3dEntry.id);
  return { ok: true, entry: { id: source.id, title, target } };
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

function notifyGameVisibility() {
  if (!frame.contentWindow) return;
  try {
    frame.contentWindow.postMessage({ type: "mul-yon:visibility", hidden: document.hidden === true }, "*");
  } catch {
    // Cross-origin sandbox frame may reject postMessage during teardown.
  }
}

function initVisibilityBridge() {
  frame.addEventListener("load", notifyGameVisibility);
  document.addEventListener("visibilitychange", notifyGameVisibility);
  window.addEventListener("pageshow", notifyGameVisibility);
  window.addEventListener("pagehide", () => {
    if (!frame.contentWindow) return;
    try {
      frame.contentWindow.postMessage({ type: "mul-yon:visibility", hidden: true }, "*");
    } catch {
      // Ignore teardown errors.
    }
  });
}

restartBtn.addEventListener("click", restartGame);
fullscreenBtn.addEventListener("click", toggleFullscreen);
window.addEventListener("message", onMessage);
initVisibilityBridge();
loadGame();
