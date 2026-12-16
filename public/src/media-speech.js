// Opt-in local speech preview adapter for dubbing cues.
// Pure and platform-neutral: no DOM, storage, network, or media assets.

export const MEDIA_SPEECH_VERSION = 1;
export const MAX_SPEECH_VOICES = 32;
export const KNOWN_SPEECH_VOICES = Object.freeze([
  { voiceId: "en-us-female", lang: "en-US", rate: 1, pitch: 1 },
  { voiceId: "en-us-male", lang: "en-US", rate: 1, pitch: 1 },
  { voiceId: "he-il-female", lang: "he-IL", rate: 1, pitch: 1 }
]);

const VOICE_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const LANG_PATTERN = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isValidVoiceId(value) {
  return typeof value === "string" && VOICE_ID_PATTERN.test(value);
}

function isValidLang(value) {
  return typeof value === "string" && LANG_PATTERN.test(value);
}

function isValidRate(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 3;
}

function isValidPitch(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 2;
}

function findKnownVoice(voiceId, voices) {
  if (typeof voiceId !== "string") return null;
  if (!Array.isArray(voices)) return null;
  for (const voice of voices) {
    if (isPlainObject(voice) && voice.voiceId === voiceId) return voice;
  }
  return null;
}

export function isKnownSpeechVoiceId(voiceId, options) {
  const voices = isPlainObject(options) && Array.isArray(options.voices) ? options.voices : KNOWN_SPEECH_VOICES;
  return findKnownVoice(voiceId, voices) !== null;
}

export function validateSpeechVoice(voice, options) {
  const voices = isPlainObject(options) && Array.isArray(options.voices) ? options.voices : KNOWN_SPEECH_VOICES;
  const errors = [];
  if (!isPlainObject(voice)) {
    errors.push("voice: expected a plain object");
    return errors;
  }
  if (!isValidVoiceId(voice.voiceId)) {
    errors.push("voice.voiceId: expected a 1-64 character lowercase id");
  } else if (!isKnownSpeechVoiceId(voice.voiceId, { voices })) {
    errors.push(`voice.voiceId: "${voice.voiceId}" is not a known voice`);
  }
  if (!isValidLang(voice.lang)) {
    errors.push("voice.lang: expected a locale such as en-US");
  }
  if (!isValidRate(voice.rate)) {
    errors.push("voice.rate: expected a finite number greater than 0 and at most 3");
  }
  if (!isValidPitch(voice.pitch)) {
    errors.push("voice.pitch: expected a finite number between 0 and 2");
  }
  return errors;
}

export function isSpeechConsentGranted(consent) {
  // Explicit consent only: missing, false, or any other value means deny.
  return consent === true;
}

function getCueDubbingText(cue) {
  if (isPlainObject(cue) && typeof cue.dubbingText === "string" && cue.dubbingText.trim() !== "") return cue.dubbingText;
  return "";
}

export function resolveSpeechCue({ cue, consent, voices = KNOWN_SPEECH_VOICES } = {}) {
  if (!isPlainObject(cue)) return null;
  if (!isSpeechConsentGranted(consent)) return null;
  if (getCueDubbingText(cue) === "") return null;
  if (typeof cue.voiceId !== "string") return null;
  const voice = findKnownVoice(cue.voiceId, voices);
  if (!voice) return null;
  return {
    cueId: typeof cue.cueId === "string" ? cue.cueId : null,
    startMs: typeof cue.startMs === "number" ? cue.startMs : null,
    endMs: typeof cue.endMs === "number" ? cue.endMs : null,
    voiceId: voice.voiceId,
    lang: voice.lang,
    rate: voice.rate,
    pitch: voice.pitch,
    text: getCueDubbingText(cue),
    source: "dubbing"
  };
}

function fallbackReason(cue, consent, voices) {
  if (!isPlainObject(cue)) return "invalid-cue";
  if (!isSpeechConsentGranted(consent)) return "consent-not-granted";
  if (getCueDubbingText(cue) === "") return "missing-dubbing-text";
  if (typeof cue.voiceId !== "string") return "missing-voice-id";
  if (!findKnownVoice(cue.voiceId, voices)) return "unknown-voice";
  return "unavailable";
}

export function buildSpeechPreview({ cues, consent, voices = KNOWN_SPEECH_VOICES } = {}) {
  const entries = [];
  const fallbacks = [];
  if (!Array.isArray(cues)) return { entries, fallbacks };
  for (const cue of cues) {
    const entry = resolveSpeechCue({ cue, consent, voices });
    if (entry) {
      entries.push(entry);
      continue;
    }
    fallbacks.push({
      cueId: isPlainObject(cue) && typeof cue.cueId === "string" ? cue.cueId : null,
      reason: fallbackReason(cue, consent, voices)
    });
  }
  return { entries, fallbacks };
}

export function describeSpeechPreview(plan) {
  if (!isPlainObject(plan)) return "Speech preview unavailable.";
  return `Speech preview: ${plan.entries ? plan.entries.length : 0} dubbing cues with speech, ${plan.fallbacks ? plan.fallbacks.length : 0} cues falling back to subtitle.`;
}
