// Platform-neutral companion accessibility preferences and caption reveal helpers.
// Pure module: no DOM, storage, or network access. The browser app owns persistence
// and applies these normalized values to the panel and world shell.
export const COMPANION_ACCESSIBILITY_VERSION = 1;
export const COMPANION_ACCESSIBILITY_STORAGE_KEY = "mulyon.companion.accessibility.v1";
export const COMPANION_TEXT_SIZES = Object.freeze(["compact", "standard", "large"]);
export const COMPANION_CAPTION_SPEEDS = Object.freeze(["instant", "fast", "normal", "slow"]);
export const COMPANION_CAPTION_RATES = Object.freeze({
  instant: Number.POSITIVE_INFINITY,
  fast: 140,
  normal: 80,
  slow: 40
});

export const DEFAULT_COMPANION_ACCESSIBILITY = Object.freeze({
  version: COMPANION_ACCESSIBILITY_VERSION,
  reducedMotion: false,
  textSize: "standard",
  captionSpeed: "instant"
});

const TEXT_SIZE_LABELS = Object.freeze({
  compact: "Compact",
  standard: "Standard",
  large: "Large"
});

const CAPTION_SPEED_LABELS = Object.freeze({
  instant: "Instant",
  fast: "Fast",
  normal: "Normal",
  slow: "Slow"
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function defaultAccessibility() {
  return {
    version: COMPANION_ACCESSIBILITY_VERSION,
    reducedMotion: DEFAULT_COMPANION_ACCESSIBILITY.reducedMotion,
    textSize: DEFAULT_COMPANION_ACCESSIBILITY.textSize,
    captionSpeed: DEFAULT_COMPANION_ACCESSIBILITY.captionSpeed
  };
}

export function normalizeCompanionAccessibility(value) {
  if (!isPlainObject(value)) return defaultAccessibility();
  if (Object.hasOwn(value, "version") && value.version !== COMPANION_ACCESSIBILITY_VERSION) return defaultAccessibility();
  const normalized = defaultAccessibility();
  if (typeof value.reducedMotion === "boolean") normalized.reducedMotion = value.reducedMotion;
  if (COMPANION_TEXT_SIZES.includes(value.textSize)) normalized.textSize = value.textSize;
  if (COMPANION_CAPTION_SPEEDS.includes(value.captionSpeed)) normalized.captionSpeed = value.captionSpeed;
  return normalized;
}

export function parseCompanionAccessibility(raw) {
  if (raw === null || raw === undefined || raw === "") return defaultAccessibility();
  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return defaultAccessibility();
    }
  }
  if (!isPlainObject(parsed)) return defaultAccessibility();
  if (parsed.version !== COMPANION_ACCESSIBILITY_VERSION) return defaultAccessibility();
  return normalizeCompanionAccessibility(parsed);
}

export function serializeCompanionAccessibility(prefs) {
  return JSON.stringify(normalizeCompanionAccessibility(prefs));
}

export function updateCompanionAccessibility(prefs, patch = {}) {
  const next = normalizeCompanionAccessibility(prefs);
  if (!isPlainObject(patch)) return next;
  if (typeof patch.reducedMotion === "boolean") next.reducedMotion = patch.reducedMotion;
  if (COMPANION_TEXT_SIZES.includes(patch.textSize)) next.textSize = patch.textSize;
  if (COMPANION_CAPTION_SPEEDS.includes(patch.captionSpeed)) next.captionSpeed = patch.captionSpeed;
  return next;
}

export function getCompanionCaptionRate(speed) {
  return COMPANION_CAPTION_SPEEDS.includes(speed) ? COMPANION_CAPTION_RATES[speed] : Number.POSITIVE_INFINITY;
}

export function getCompanionCaptionDurationMs(text, speed) {
  const source = typeof text === "string" ? text : "";
  const rate = getCompanionCaptionRate(speed);
  if (!source || !Number.isFinite(rate)) return 0;
  return Math.ceil((source.length / rate) * 1000);
}

export function getCompanionCaptionReveal(text, elapsedMs, speed) {
  const source = typeof text === "string" ? text : "";
  const rate = getCompanionCaptionRate(speed);
  const elapsed = typeof elapsedMs === "number" && Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  if (!source) return { text: "", complete: true, visible: 0, total: 0 };
  if (!Number.isFinite(rate)) return { text: source, complete: true, visible: source.length, total: source.length };
  const visible = Math.min(source.length, Math.floor((elapsed / 1000) * rate));
  return {
    text: source.slice(0, visible),
    complete: visible >= source.length,
    visible,
    total: source.length
  };
}

export function describeCompanionAccessibility(prefs) {
  const normalized = normalizeCompanionAccessibility(prefs);
  return `Reduced motion ${normalized.reducedMotion ? "on" : "off"}, text size ${TEXT_SIZE_LABELS[normalized.textSize]}, caption speed ${CAPTION_SPEED_LABELS[normalized.captionSpeed]}.`;
}
