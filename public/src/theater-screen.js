// Pure screening-surface render state + Canvas 2D draw helper for the in-world
// theater. No DOM, WebGL, or Three.js dependency. Driven by media-session
// presentation state; rights-first (default deny).

export const THEATER_SCREEN_VERSION = 1;

export function resolveCaptionDirection(caption) {
  const dir = caption && typeof caption.direction === "string" ? caption.direction.toLowerCase() : "";
  if (dir === "rtl" || dir === "ltr") return dir;
  return "ltr";
}

export function wrapCaptionText(text, maxWidth, measureText) {
  const safe = typeof text === "string" ? text : "";
  const lines = [];
  const paragraphs = safe.split(/\r?\n/);
  const measure = typeof measureText === "function" ? measureText : (s) => ({ width: s.length * 8 });
  for (const para of paragraphs) {
    if (para === "") { lines.push(""); continue; }
    const words = para.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measure(candidate).width <= maxWidth || current === "") {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length ? lines : [""];
}

export function buildTheaterScreenRenderState(presentation, options = {}) {
  const p = presentation && typeof presentation === "object" ? presentation : {};
  const width = Number.isFinite(options.width) ? options.width : 640;
  const height = Number.isFinite(options.height) ? options.height : 360;
  const approved = Boolean(p.trackId) && p.status !== "unavailable";
  const caption = p.caption && typeof p.caption === "object" ? p.caption : null;
  const captionText = caption ? (caption.displayText || caption.text || "") : "";
  const direction = resolveCaptionDirection(caption || { direction: p.direction });
  const progress = p.durationMs > 0 ? Math.max(0, Math.min(1, p.positionMs / p.durationMs)) : 0;
  return {
    version: THEATER_SCREEN_VERSION,
    approved,
    width,
    height,
    status: p.status || "unavailable",
    title: approved ? (p.trackId || "Screening") : "Playback unavailable",
    locale: p.locale || null,
    cueId: p.cueId || null,
    positionMs: Number.isFinite(p.positionMs) ? p.positionMs : 0,
    durationMs: Number.isFinite(p.durationMs) ? p.durationMs : 0,
    progress,
    direction,
    captionText,
    captionLines: wrapCaptionText(captionText, width - 40, (s) => ({ width: s.length * 8 })),
    disclosure: typeof p.disclosure === "string" ? p.disclosure : "",
    fallback: !approved || p.status === "paused"
  };
}

export function drawTheaterScreen(ctx, state, options = {}) {
  if (!ctx || typeof ctx.fillRect !== "function") return false;
  const s = state && typeof state === "object" ? state : buildTheaterScreenRenderState({});
  const w = s.width, h = s.height;
  ctx.fillStyle = "#0b0b12";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#1f2937";
  ctx.fillRect(0, h - 6, w, 6);
  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(0, h - 6, Math.round(w * s.progress), 6);
  ctx.fillStyle = "#e5e7eb";
  ctx.font = "16px sans-serif";
  if (typeof ctx.fillText === "function") {
    ctx.fillText(String(s.title), 16, 28);
    ctx.font = "12px sans-serif";
    ctx.fillText(`${Math.round(s.positionMs / 1000)}s / ${Math.round(s.durationMs / 1000)}s`, 16, 48);
  }
  if (s.fallback) {
    if (typeof ctx.fillText === "function") {
      ctx.fillStyle = "#9ca3af";
      ctx.fillText(s.disclosure || "Playback unavailable.", 16, h / 2);
    }
    return true;
  }
  if (typeof ctx.direction !== "undefined") ctx.direction = s.direction;
  if (s.captionLines && typeof ctx.fillText === "function") {
    ctx.fillStyle = "#ffffff";
    ctx.font = "18px sans-serif";
    let y = h - 60;
    for (const line of s.captionLines) {
      ctx.fillText(String(line), 20, y);
      y += 24;
    }
  }
  return true;
}
