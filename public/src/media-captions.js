// RTL/BiDi-safe subtitle and caption rendering adapter for cue-point media tracks.
// Pure and platform-neutral: no DOM, storage, network, or media assets.

export const MEDIA_CAPTIONS_VERSION = 1;
export const MAX_READING_CHARS_PER_SECOND = 20;
export const RTL_LANGUAGE_CODES = Object.freeze(["ar", "he", "fa", "ur", "yi", "ps", "sd", "ug"]);
export const RTL_FONT_IDS = Object.freeze(["he", "hebrew", "rtl", "arabic", "arab", "diyari", "urdu"]);

const RTL_SCRIPT_PATTERN = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u0590-\u05FF\uFB50-\uFDFF]/;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isPositiveNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function optionCharsPerSecond(options) {
  if (isPlainObject(options) && isPositiveNumber(options.charsPerSecond)) return options.charsPerSecond;
  return MAX_READING_CHARS_PER_SECOND;
}

export function isRtlLocale(locale) {
  if (typeof locale !== "string") return false;
  const match = /^([A-Za-z]{2,3})(?:[-_]|$)/.exec(locale.trim());
  return Boolean(match) && RTL_LANGUAGE_CODES.includes(match[1].toLowerCase());
}

export function isRtlScriptText(text) {
  return typeof text === "string" && RTL_SCRIPT_PATTERN.test(text);
}

export function getCaptionDirection(locale) {
  return isRtlLocale(locale) ? "rtl" : "ltr";
}

export function getRequiredReadingMs(text, options) {
  const chars = typeof text === "string" ? text.trim().length : 0;
  return Math.ceil((chars / optionCharsPerSecond(options)) * 1000);
}

export function checkCaptionReadingSpeed(text, durationMs, options) {
  const requiredMs = getRequiredReadingMs(text, options);
  const duration = typeof durationMs === "number" && Number.isFinite(durationMs) ? durationMs : 0;
  const ok = duration >= requiredMs;
  return { ok, requiredMs, durationMs: duration, shortfallMs: ok ? 0 : requiredMs - duration };
}

export function getCueCaptionText(cue) {
  if (!isPlainObject(cue)) return "";
  if (typeof cue.subtitle === "string" && cue.subtitle.trim() !== "") return cue.subtitle;
  if (typeof cue.dubbingText === "string" && cue.dubbingText.trim() !== "") return cue.dubbingText;
  return "";
}

export function formatCaptionSpeaker(speaker) {
  if (typeof speaker !== "string") return "";
  return speaker.trim();
}

export function withCaptionSpeaker(text, speaker, options) {
  const include = !isPlainObject(options) || options.include !== false;
  const label = formatCaptionSpeaker(speaker);
  if (!include || !label) return text;
  return `${label}: ${text}`;
}

export function resolveCaptionCue({ cue, sourceCue } = {}) {
  if (!isPlainObject(cue)) return null;
  const cueText = getCueCaptionText(cue);
  if (cueText !== "") {
    return {
      cueId: typeof cue.cueId === "string" ? cue.cueId : null,
      startMs: typeof cue.startMs === "number" ? cue.startMs : null,
      endMs: typeof cue.endMs === "number" ? cue.endMs : null,
      speaker: formatCaptionSpeaker(cue.speaker),
      text: cueText,
      source: "regional"
    };
  }
  if (!isPlainObject(sourceCue)) return null;
  const sourceText = getCueCaptionText(sourceCue);
  if (sourceText === "") return null;
  return {
    cueId: typeof cue.cueId === "string" ? cue.cueId : (typeof sourceCue.cueId === "string" ? sourceCue.cueId : null),
    startMs: typeof cue.startMs === "number" ? cue.startMs : (typeof sourceCue.startMs === "number" ? sourceCue.startMs : null),
    endMs: typeof cue.endMs === "number" ? cue.endMs : (typeof sourceCue.endMs === "number" ? sourceCue.endMs : null),
    speaker: formatCaptionSpeaker(cue.speaker) || formatCaptionSpeaker(sourceCue.speaker),
    text: sourceText,
    source: "original-fallback"
  };
}

export function splitCaptionTextIntoChunks(text, maxChars) {
  if (typeof text !== "string" || !isPositiveNumber(maxChars)) return [];
  const chunks = [];
  let current = "";
  const pushChunk = () => {
    if (current.trim() !== "") chunks.push(current);
    current = "";
  };
  for (const word of text.split(/\s+/)) {
    if (word === "") continue;
    if (current !== "") {
      if (current.length + 1 + word.length <= maxChars) {
        current += " " + word;
        continue;
      }
      pushChunk();
    }
    let rest = word;
    while (rest.length > maxChars) {
      chunks.push(rest.slice(0, maxChars));
      rest = rest.slice(maxChars);
    }
    if (rest.length > 0) current = rest;
  }
  pushChunk();
  return chunks;
}

function buildSourceCueIndex(sourceTrack) {
  const index = new Map();
  if (isPlainObject(sourceTrack) && Array.isArray(sourceTrack.cues)) {
    for (const cue of sourceTrack.cues) {
      if (isPlainObject(cue) && typeof cue.cueId === "string" && !index.has(cue.cueId)) {
        index.set(cue.cueId, cue);
      }
    }
  }
  return index;
}

function resolveEntry({ cue, sourceIndex, options }) {
  if (!isPlainObject(cue)) return null;
  let sourceCue = null;
  if (typeof cue.cueId === "string") {
    sourceCue = sourceIndex.get(cue.cueId) || null;
  }
  const resolved = resolveCaptionCue({ cue, sourceCue });
  const locale = typeof options.locale === "string"
    ? options.locale
    : (isPlainObject(options.sourceTrack) && typeof options.sourceTrack.locale === "string" ? options.sourceTrack.locale : "");
  const direction = getCaptionDirection(locale);
  const font = options.font;
  if (font !== undefined && direction === "rtl" && !isRtlCapableFont(font, { locale })) {
    // Regional font is unavailable for an RTL locale: fall back to the source cue text.
    const originalCue = typeof cue.cueId === "string" ? (sourceIndex.get(cue.cueId) || null) : null;
    if (!isPlainObject(originalCue)) return null;
    const originalText = getCueCaptionText(originalCue);
    if (originalText === "") return null;
    return {
      resolved: {
        cueId: typeof cue.cueId === "string" ? cue.cueId : (typeof originalCue.cueId === "string" ? originalCue.cueId : null),
        startMs: typeof cue.startMs === "number" ? cue.startMs : (typeof originalCue.startMs === "number" ? originalCue.startMs : null),
        endMs: typeof cue.endMs === "number" ? cue.endMs : (typeof originalCue.endMs === "number" ? originalCue.endMs : null),
        speaker: formatCaptionSpeaker(cue.speaker) || formatCaptionSpeaker(originalCue.speaker),
        text: originalText,
        source: "original-fallback"
      },
      direction
    };
  }
  if (!resolved) return null;
  return { resolved, direction };
}

function getEntryLocale(options) {
  if (typeof options.locale === "string") return options.locale;
  if (isPlainObject(options.sourceTrack) && typeof options.sourceTrack.locale === "string") return options.sourceTrack.locale;
  return "";
}

export function isRtlCapableFont(font, options) {
  if (typeof font === "string") {
    return RTL_FONT_IDS.includes(font.trim().toLowerCase());
  }
  if (isPlainObject(font) && typeof font.fontId === "string") {
    return RTL_FONT_IDS.includes(font.fontId.trim().toLowerCase());
  }
  // No explicit font: an RTL-locale caption requires an RTL-capable font.
  return isRtlLocale(getEntryLocale(options || {}));
}

export function buildCaptionSegments({ cues, sourceTrack = null, options = {} } = {}) {
  if (!isPlainObject(options)) options = {};
  const sourceIndex = buildSourceCueIndex(sourceTrack);
  const effectiveOptions = { ...options, sourceTrack };
  const segments = [];
  if (!Array.isArray(cues)) return segments;
  for (const cue of cues) {
    const entry = resolveEntry({ cue, sourceIndex, options: effectiveOptions });
    if (!entry) continue;
    const resolved = entry.resolved;
    const direction = entry.direction;
    if (typeof resolved.startMs !== "number" || typeof resolved.endMs !== "number") continue;
    const durationMs = resolved.endMs - resolved.startMs;
    if (!(durationMs > 0)) continue;
    const check = checkCaptionReadingSpeed(resolved.text, durationMs, { charsPerSecond: optionCharsPerSecond(effectiveOptions) });
    if (!check.ok) continue;
    const maxChars = Math.max(1, Math.floor((durationMs / 1000) * optionCharsPerSecond(effectiveOptions)));
    const chunks = splitCaptionTextIntoChunks(resolved.text, maxChars);
    const count = chunks.length > 0 ? chunks.length : 1;
    for (let index = 0; index < count; index += 1) {
      const text = chunks[index] !== undefined ? chunks[index] : resolved.text;
      const startMs = resolved.startMs + Math.floor((index * durationMs) / count);
      const endMs = index === count - 1 ? resolved.endMs : resolved.startMs + Math.floor(((index + 1) * durationMs) / count);
      segments.push({
        segmentId: `${resolved.cueId || "cue"}#${index + 1}`,
        cueId: resolved.cueId,
        startMs,
        endMs,
        text,
        displayText: withCaptionSpeaker(text, resolved.speaker, { include: options.includeSpeakerLabel !== false }),
        speaker: resolved.speaker,
        source: resolved.source,
        direction
      });
    }
  }
  return segments;
}

export function buildCaptionTranscript({ cues, sourceTrack = null, options = {} } = {}) {
  if (!isPlainObject(options)) options = {};
  const sourceIndex = buildSourceCueIndex(sourceTrack);
  const effectiveOptions = { ...options, sourceTrack };
  const entries = [];
  if (!Array.isArray(cues)) return entries;
  for (const cue of cues) {
    const entry = resolveEntry({ cue, sourceIndex, options: effectiveOptions });
    if (!entry) continue;
    const resolved = entry.resolved;
    if (typeof resolved.startMs !== "number" || typeof resolved.endMs !== "number") continue;
    const durationMs = resolved.endMs - resolved.startMs;
    const check = checkCaptionReadingSpeed(resolved.text, durationMs, { charsPerSecond: optionCharsPerSecond(effectiveOptions) });
    entries.push({
      cueId: resolved.cueId,
      startMs: resolved.startMs,
      endMs: resolved.endMs,
      speaker: resolved.speaker,
      text: resolved.text,
      source: resolved.source,
      direction: entry.direction,
      readingSpeedOk: check.ok
    });
  }
  return entries;
}

export function describeMediaCaptions(config) {
  if (!isPlainObject(config)) return "Media captions unavailable.";
  const segments = buildCaptionSegments(config);
  const transcript = buildCaptionTranscript(config);
  const locale = getEntryLocale(config);
  const direction = getCaptionDirection(locale);
  return `Media captions for ${config.cues && Array.isArray(config.cues) ? config.cues.length : 0} cues: ${segments.length} segments, ${transcript.length} transcript entries, direction ${direction}.`;
}
