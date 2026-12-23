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
  const width = Number.isFinite(options.width) && options.width > 0 ? options.width : 640;
  const height = Number.isFinite(options.height) && options.height > 0 ? options.height : 360;
  const scale = Math.max(0.75, height / 360);
  const trackId = typeof p.trackId === "string" && p.trackId.trim() ? p.trackId : null;
  const approved = Boolean(trackId) && p.status !== "unavailable";
  const caption = p.caption && typeof p.caption === "object" ? p.caption : null;
  const captionText = caption
    ? (caption.displayText || caption.text || "")
    : (typeof p.captionText === "string" ? p.captionText : "");
  const override = typeof options.directionOverride === "string" ? options.directionOverride.toLowerCase() : "";
  const direction = (override === "rtl" || override === "ltr")
    ? override
    : resolveCaptionDirection(caption || { direction: p.direction });
  const durationMs = Number.isFinite(p.durationMs) ? p.durationMs : 0;
  const positionMs = Number.isFinite(p.positionMs) ? p.positionMs : 0;
  const progress = durationMs > 0 ? Math.max(0, Math.min(1, positionMs / durationMs)) : 0;
  const title = approved
    ? (typeof p.title === "string" && p.title.trim() ? p.title.trim() : (trackId || "Screening"))
    : "Playback unavailable";
  return {
    version: THEATER_SCREEN_VERSION,
    approved,
    trackId,
    width,
    height,
    status: p.status || "unavailable",
    title,
    locale: p.locale || null,
    cueId: p.cueId || null,
    positionMs,
    durationMs,
    progress,
    direction,
    captionText,
    captionLines: wrapCaptionText(
      captionText,
      Math.max(80, width - Math.round(40 * scale)),
      (s) => ({ width: s.length * 8 * scale })
    ),
    disclosure: typeof p.disclosure === "string" ? p.disclosure : "",
    fallback: !approved || p.status === "paused"
  };
}

export function drawTheaterScreen(ctx, state, options = {}) {
  if (!ctx || typeof ctx.fillRect !== "function") return false;
  const s = state && typeof state === "object" ? state : buildTheaterScreenRenderState({});
  const w = s.width, h = s.height;
  const scale = Math.max(0.75, h / 360);
  const padX = Math.round(16 * scale);
  const captionPadX = Math.round(20 * scale);
  const barHeight = Math.max(4, Math.round(6 * scale));
  const titleFontPx = Math.round(16 * scale);
  const metaFontPx = Math.round(12 * scale);
  const captionFontPx = Math.round(18 * scale);
  const lineHeight = Math.round(24 * scale);

  ctx.fillStyle = "#0b0b12";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#1f2937";
  ctx.fillRect(0, h - barHeight, w, barHeight);
  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(0, h - barHeight, Math.round(w * s.progress), barHeight);

  if ("direction" in ctx) ctx.direction = "ltr";
  if ("textAlign" in ctx) ctx.textAlign = "left";
  ctx.fillStyle = "#e5e7eb";
  ctx.font = `${titleFontPx}px sans-serif`;
  if (typeof ctx.fillText === "function") {
    ctx.fillText(String(s.title), padX, Math.round(28 * scale));
    ctx.font = `${metaFontPx}px sans-serif`;
    ctx.fillText(`${Math.round(s.positionMs / 1000)}s / ${Math.round(s.durationMs / 1000)}s`, padX, Math.round(48 * scale));
  }
  if (s.fallback) {
    if (typeof ctx.fillText === "function") {
      ctx.fillStyle = "#9ca3af";
      ctx.fillText(s.disclosure || "Playback unavailable.", padX, h / 2);
    }
    return true;
  }
  const direction = resolveCaptionDirection({ direction: s.direction });
  if ("direction" in ctx) ctx.direction = direction;
  if ("textAlign" in ctx) ctx.textAlign = direction === "rtl" ? "right" : "left";
  if (s.captionLines && typeof ctx.fillText === "function") {
    ctx.fillStyle = "#ffffff";
    ctx.font = `${captionFontPx}px sans-serif`;
    const x = direction === "rtl" ? w - captionPadX : captionPadX;
    let y = Math.max(
      Math.round(72 * scale),
      h - Math.round(22 * scale) - Math.max(1, s.captionLines.length) * lineHeight
    );
    for (const line of s.captionLines) {
      ctx.fillText(String(line), x, y);
      y += lineHeight;
    }
  }
  return true;
}
