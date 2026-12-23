// Pure screening-surface render state + Canvas 2D draw helper for the in-world
// theater. No DOM, WebGL, or Three.js dependency. Driven by media-session
// presentation state; rights-first (default deny).

export const THEATER_SCREEN_VERSION = 1;

const BIDI_OVERRIDE_RE = /[\u202A-\u202E]/g;

function estimateTextWidth(text, fontPx = 16) {
  const safe = typeof text === "string" ? text : "";
  const px = Number.isFinite(fontPx) && fontPx > 0 ? fontPx : 16;
  return Math.ceil(safe.length * px * 0.62);
}

export function sanitizeCaptionText(text) {
  if (typeof text !== "string") return "";
  return text.replace(BIDI_OVERRIDE_RE, "");
}

export function resolveCaptionDirection(caption) {
  const dir = caption && typeof caption.direction === "string" ? caption.direction.toLowerCase() : "";
  if (dir === "rtl" || dir === "ltr") return dir;
  return "ltr";
}

function splitLongWord(word, limit, measureWidth) {
  const chars = Array.from(word);
  if (chars.length <= 1) return [word];
  const chunks = [];
  let chunk = "";
  for (const ch of chars) {
    const candidate = chunk + ch;
    if (chunk !== "" && measureWidth(candidate) > limit) {
      chunks.push(chunk);
      chunk = ch;
    } else {
      chunk = candidate;
    }
  }
  if (chunk !== "") chunks.push(chunk);
  return chunks;
}

export function wrapCaptionText(text, maxWidth, measureText) {
  const safe = sanitizeCaptionText(text);
  const limit = Number.isFinite(maxWidth) && maxWidth > 0 ? maxWidth : 80;
  const measureWidth = (s) => {
    if (typeof measureText === "function") {
      const measured = measureText(s);
      if (measured && Number.isFinite(measured.width) && measured.width >= 0) {
        return measured.width;
      }
    }
    return estimateTextWidth(s, 16);
  };
  const lines = [];
  const paragraphs = safe.split(/\r?\n/);
  for (const para of paragraphs) {
    if (para === "") { lines.push(""); continue; }
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) { lines.push(""); continue; }
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureWidth(candidate) <= limit) {
        current = candidate;
        continue;
      }
      if (current) {
        lines.push(current);
        current = "";
      }
      if (measureWidth(word) <= limit) {
        current = word;
      } else {
        const parts = splitLongWord(word, limit, measureWidth);
        for (let i = 0; i < parts.length - 1; i += 1) {
          lines.push(parts[i]);
        }
        current = parts[parts.length - 1] || "";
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
  const captionFontPx = Math.round(18 * scale);
  const captionPadX = Math.round(24 * scale);
  const maxCaptionWidth = Math.max(80, width - captionPadX * 2);
  const trackId = typeof p.trackId === "string" && p.trackId.trim() ? p.trackId.trim() : null;
  const rightsApproved = p.rightsApproved === true;
  const approved = rightsApproved && Boolean(trackId) && p.status !== "unavailable";
  const caption = p.caption && typeof p.caption === "object" ? p.caption : null;
  const captionText = sanitizeCaptionText(
    caption
      ? (caption.displayText || caption.text || "")
      : (typeof p.captionText === "string" ? p.captionText : "")
  );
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
  const wrapMeasure = typeof options.measureText === "function"
    ? options.measureText
    : (s) => ({ width: estimateTextWidth(s, captionFontPx) });
  return {
    version: THEATER_SCREEN_VERSION,
    rightsApproved: approved,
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
    captionLines: wrapCaptionText(captionText, maxCaptionWidth, wrapMeasure),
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
  const captionPadX = Math.round(24 * scale);
  const maxCaptionWidth = Math.max(80, w - captionPadX * 2);
  const maxMetaWidth = Math.max(80, w - padX * 2);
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
    ctx.fillText(String(s.title), padX, Math.round(28 * scale), maxMetaWidth);
    ctx.font = `${metaFontPx}px sans-serif`;
    ctx.fillText(`${Math.round(s.positionMs / 1000)}s / ${Math.round(s.durationMs / 1000)}s`, padX, Math.round(48 * scale), maxMetaWidth);
  }
  if (s.fallback) {
    if (typeof ctx.fillText === "function") {
      ctx.fillStyle = "#9ca3af";
      ctx.fillText(s.disclosure || "Playback unavailable.", padX, h / 2, maxMetaWidth);
    }
    return true;
  }
  const direction = resolveCaptionDirection({ direction: s.direction });
  ctx.fillStyle = "#ffffff";
  ctx.font = `${captionFontPx}px sans-serif`;
  if ("direction" in ctx) ctx.direction = direction;
  if ("textAlign" in ctx) ctx.textAlign = direction === "rtl" ? "right" : "left";
  const sourceText = sanitizeCaptionText(
    typeof s.captionText === "string" && s.captionText !== ""
      ? s.captionText
      : (Array.isArray(s.captionLines) ? s.captionLines.join("\n") : "")
  );
  const lines = typeof ctx.measureText === "function"
    ? wrapCaptionText(sourceText, maxCaptionWidth, str => ctx.measureText(str))
    : (Array.isArray(s.captionLines)
      ? s.captionLines.map(line => sanitizeCaptionText(String(line)))
      : wrapCaptionText(sourceText, maxCaptionWidth, str => ({ width: estimateTextWidth(str, captionFontPx) })));
  if (lines.length && typeof ctx.fillText === "function") {
    const x = direction === "rtl" ? w - captionPadX : captionPadX;
    const minY = Math.round(72 * scale);
    const maxY = h - barHeight - Math.round(8 * scale);
    let y = Math.max(
      minY,
      maxY - Math.max(1, lines.length) * lineHeight + Math.round(6 * scale)
    );
    for (const line of lines) {
      ctx.fillText(String(line), x, y, maxCaptionWidth);
      y += lineHeight;
    }
  }
  return true;
}
