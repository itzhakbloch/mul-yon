// Pure playback/caption/speech session orchestrator for rights-gated media.
// Platform-neutral: no DOM, storage, network, or media decoding. A caller owns
// the clock, advances the session, and renders the returned presentation.

import { formatMediaTrackTime } from "./media-tracks.js";
import { describeMediaResolution, resolveMediaTrack } from "./media-locale.js";
import {
  MEDIA_TIMELINE_MAX_RATE,
  MEDIA_TIMELINE_MIN_RATE,
  advanceMediaTimeline,
  createMediaTimeline,
  describeMediaTimeline,
  getMediaTimelineCue,
  pauseMediaTimeline,
  playMediaTimeline,
  seekMediaTimeline,
  setMediaTimelineRate,
  switchMediaTimelineTrack
} from "./media-timeline.js";
import {
  buildCaptionSegments,
  buildCaptionTranscript,
  getCaptionDirection
} from "./media-captions.js";
import { buildSpeechPreview, describeSpeechPreview } from "./media-speech.js";

export const MEDIA_SESSION_VERSION = 1;
export const MEDIA_SESSION_STATUSES = Object.freeze(["unavailable", "paused", "playing", "ended"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isValidRate(rate) {
  return isFiniteNumber(rate) && rate >= MEDIA_TIMELINE_MIN_RATE && rate <= MEDIA_TIMELINE_MAX_RATE;
}

function assertSession(state) {
  if (!isPlainObject(state) || state.version !== MEDIA_SESSION_VERSION) {
    throw new Error("Invalid media session state.");
  }
}

function getTimelineStatus(timeline) {
  if (!timeline) return "unavailable";
  if (timeline.ended) return "ended";
  return timeline.playing ? "playing" : "paused";
}

function findSourceTrack(tracks, track) {
  if (!Array.isArray(tracks) || !isPlainObject(track) || track.kind !== "regional") return null;
  const originals = tracks.filter(candidate => (
    isPlainObject(candidate) &&
    candidate.kind === "original" &&
    candidate.mediaId === track.mediaId &&
    candidate.rightsManifestId === track.rightsManifestId
  ));
  return originals.find(candidate => candidate.trackId === track.sourceTrackId) || originals[0] || null;
}

function buildSessionCaptions(track, sourceTrack, options) {
  const captionOptions = {
    locale: track.locale,
    includeSpeakerLabel: options.includeSpeakerLabel !== false
  };
  if (options.font !== undefined) captionOptions.font = options.font;
  return {
    segments: buildCaptionSegments({ cues: track.cues, sourceTrack, options: captionOptions }),
    transcript: buildCaptionTranscript({ cues: track.cues, sourceTrack, options: captionOptions })
  };
}

function buildSessionSpeech(track, consent, voices) {
  return buildSpeechPreview({ cues: track.cues, consent, voices });
}

function resolutionForTrack(resolution, track) {
  return {
    ...resolution,
    track: structuredClone(track),
    trackId: track.trackId,
    kind: track.kind,
    adapted: track.kind === "regional",
    resolvedLocale: track.locale,
    fallbackOriginal: false,
    reasonCode: "manual-track-selected",
    reason: "",
    disclosure: ""
  };
}

function defaultAnnouncement(resolution, timeline) {
  const status = getTimelineStatus(timeline);
  if (!resolution || !resolution.track) {
    return resolution && resolution.disclosure ? resolution.disclosure : "Media playback unavailable.";
  }
  if (resolution.fallbackOriginal) return `${resolution.disclosure} Playback ${status}.`;
  if (resolution.adapted) return `Regional ${resolution.track.locale} adaptation selected. Playback ${status}.`;
  return `Original ${resolution.track.locale} track selected. Playback ${status}.`;
}

function buildSessionState({
  manifest,
  tracks,
  requestedLocale,
  adaptationKind,
  consent,
  voices,
  rate,
  font,
  includeSpeakerLabel,
  positionMs,
  playing
}) {
  const safeManifest = isPlainObject(manifest) ? structuredClone(manifest) : null;
  const safeTracks = Array.isArray(tracks) ? structuredClone(tracks) : [];
  const safeVoices = Array.isArray(voices) ? structuredClone(voices) : undefined;
  const resolution = resolveMediaTrack({
    requestedLocale,
    manifest: safeManifest,
    tracks: safeTracks,
    adaptationKind
  });
  const base = {
    version: MEDIA_SESSION_VERSION,
    manifest: safeManifest,
    tracks: safeTracks,
    requestedLocale: typeof requestedLocale === "string" ? requestedLocale : "",
    adaptationKind,
    consent: consent === true,
    voices: safeVoices,
    font,
    includeSpeakerLabel: includeSpeakerLabel !== false,
    resolution,
    track: null,
    sourceTrack: null,
    timeline: null,
    captions: { segments: [], transcript: [] },
    speech: { entries: [], fallbacks: [] },
    status: "unavailable",
    announcement: ""
  };
  if (!resolution.track) {
    return { ...base, announcement: describeMediaResolution(resolution) };
  }
  const sourceTrack = findSourceTrack(safeTracks, resolution.track);
  const timeline = createMediaTimeline(resolution.track, {
    positionMs: isFiniteNumber(positionMs) ? positionMs : 0,
    playing: Boolean(playing),
    rate
  });
  return {
    ...base,
    track: structuredClone(resolution.track),
    sourceTrack: sourceTrack ? structuredClone(sourceTrack) : null,
    timeline,
    captions: buildSessionCaptions(resolution.track, sourceTrack, { font, includeSpeakerLabel }),
    speech: buildSessionSpeech(resolution.track, base.consent, safeVoices),
    status: getTimelineStatus(timeline),
    announcement: defaultAnnouncement(resolution, timeline)
  };
}

export function createMediaSession(options = {}) {
  const config = isPlainObject(options) ? options : {};
  const rate = config.rate === undefined ? 1 : config.rate;
  if (!isValidRate(rate)) {
    throw new Error(`Invalid media session rate: expected ${MEDIA_TIMELINE_MIN_RATE}-${MEDIA_TIMELINE_MAX_RATE}`);
  }
  return buildSessionState({
    manifest: config.manifest ?? null,
    tracks: config.tracks ?? [],
    requestedLocale: config.requestedLocale ?? "",
    adaptationKind: config.adaptationKind ?? "subtitle",
    consent: config.consent === true,
    voices: config.voices,
    rate,
    font: config.font,
    includeSpeakerLabel: config.includeSpeakerLabel !== false,
    positionMs: config.positionMs ?? 0,
    playing: config.playing === true
  });
}

function withTimeline(state, timeline, announcement) {
  const trackChanged = !state.timeline || state.timeline.trackId !== timeline.trackId;
  let sourceTrack = state.sourceTrack;
  let resolution = state.resolution;
  let captions = state.captions;
  let speech = state.speech;
  if (trackChanged) {
    sourceTrack = findSourceTrack(state.tracks, timeline.track);
    resolution = resolutionForTrack(state.resolution, timeline.track);
    captions = buildSessionCaptions(timeline.track, sourceTrack, state);
    speech = buildSessionSpeech(timeline.track, state.consent, state.voices);
  }
  return {
    ...state,
    timeline,
    track: structuredClone(timeline.track),
    sourceTrack: sourceTrack ? structuredClone(sourceTrack) : null,
    resolution,
    captions,
    speech,
    status: getTimelineStatus(timeline),
    announcement: announcement || state.announcement
  };
}

export function playMediaSession(state) {
  assertSession(state);
  if (!state.timeline) return { ...state };
  const timeline = playMediaTimeline(state.timeline);
  return withTimeline(state, timeline, timeline.playing ? "Playback started." : "Playback ended.");
}

export function pauseMediaSession(state) {
  assertSession(state);
  if (!state.timeline) return { ...state };
  const timeline = pauseMediaTimeline(state.timeline);
  return withTimeline(state, timeline, "Playback paused.");
}

export function seekMediaSession(state, positionMs) {
  assertSession(state);
  if (!state.timeline) return { ...state };
  const timeline = seekMediaTimeline(state.timeline, positionMs);
  return withTimeline(state, timeline, `Seeked to ${formatMediaTrackTime(timeline.positionMs)}.`);
}

export function advanceMediaSession(state, deltaMs) {
  assertSession(state);
  if (!state.timeline) return { ...state };
  const previous = state.timeline;
  const timeline = advanceMediaTimeline(previous, deltaMs);
  let announcement = state.announcement;
  const pendingCommitted = previous.pendingTrackId !== null && timeline.trackId !== previous.trackId;
  if (timeline.ended) {
    announcement = "Playback ended.";
  } else if (pendingCommitted) {
    announcement = `Switched to ${timeline.locale} at the cue boundary.`;
  }
  return withTimeline(state, timeline, announcement);
}

export function setMediaSessionRate(state, rate) {
  assertSession(state);
  if (!state.timeline) {
    if (!isValidRate(rate)) {
      throw new Error(`Invalid media timeline rate: expected ${MEDIA_TIMELINE_MIN_RATE}-${MEDIA_TIMELINE_MAX_RATE}`);
    }
    return { ...state };
  }
  const timeline = setMediaTimelineRate(state.timeline, rate);
  return withTimeline(state, timeline, `Playback rate set to ${timeline.rate}x.`);
}

export function setMediaSessionConsent(state, consent) {
  assertSession(state);
  const granted = consent === true;
  const speech = state.timeline
    ? buildSessionSpeech(state.timeline.track, granted, state.voices)
    : { entries: [], fallbacks: [] };
  return {
    ...state,
    consent: granted,
    speech,
    announcement: granted ? "Speech preview enabled." : "Speech preview disabled."
  };
}

export function switchMediaSessionTrack(state, nextTrack, { atBoundary = true } = {}) {
  assertSession(state);
  if (!state.timeline) return { ...state };
  const timeline = switchMediaTimelineTrack(state.timeline, nextTrack, { atBoundary });
  let announcement;
  if (timeline.pendingTrackId) {
    announcement = `Variant switch to ${nextTrack.locale} queued for the next cue boundary.`;
  } else if (timeline.trackId === state.timeline.trackId) {
    announcement = `Variant ${timeline.locale} is already active.`;
  } else {
    announcement = `Variant switched to ${timeline.locale}.`;
  }
  return withTimeline(state, timeline, announcement);
}

export function switchMediaSessionLocale(state, requestedLocale, options = {}) {
  assertSession(state);
  const config = isPlainObject(options) ? options : {};
  return buildSessionState({
    manifest: config.manifest ?? state.manifest,
    tracks: config.tracks ?? state.tracks,
    requestedLocale,
    adaptationKind: config.adaptationKind ?? state.adaptationKind,
    consent: state.consent,
    voices: state.voices,
    rate: state.timeline ? state.timeline.rate : 1,
    font: state.font,
    includeSpeakerLabel: state.includeSpeakerLabel,
    positionMs: state.timeline ? state.timeline.positionMs : 0,
    playing: state.timeline ? state.timeline.playing : false
  });
}

export function getMediaSessionPresentation(state) {
  assertSession(state);
  if (!state.timeline) {
    return {
      version: MEDIA_SESSION_VERSION,
      status: "unavailable",
      trackId: null,
      locale: null,
      kind: null,
      cueId: null,
      positionMs: 0,
      durationMs: 0,
      pendingTrackId: null,
      direction: null,
      caption: null,
      speech: null,
      rightsApproved: false,
      disclosure: state.resolution?.disclosure ?? "",
      announcement: state.announcement
    };
  }
  const timeline = state.timeline;
  const cue = getMediaTimelineCue(timeline);
  const direction = getCaptionDirection(timeline.locale);
  let caption = null;
  if (cue) {
    const segment = state.captions.segments.find(entry => (
      entry.cueId === cue.cueId &&
      timeline.positionMs >= entry.startMs &&
      timeline.positionMs < entry.endMs
    ));
    if (segment) {
      caption = {
        cueId: segment.cueId,
        text: segment.text,
        displayText: segment.displayText,
        direction: segment.direction,
        source: segment.source
      };
    } else {
      const text = cue.subtitle || cue.dubbingText || "";
      if (text !== "") {
        caption = { cueId: cue.cueId, text, displayText: text, direction, source: "cue" };
      }
    }
  }
  const speechEntry = cue ? state.speech.entries.find(entry => entry.cueId === cue.cueId) : null;
  const rightsApproved = Boolean(
    state.manifest &&
    state.manifest.consentStatus === "approved" &&
    state.manifest.optIn?.enabled === true &&
    state.manifest.revocation?.revoked !== true &&
    state.resolution &&
    state.resolution.track &&
    typeof state.resolution.manifestId === "string" &&
    state.resolution.manifestId !== "" &&
    state.resolution.manifestId === state.manifest.manifestId &&
    timeline.trackId
  );
  return {
    version: MEDIA_SESSION_VERSION,
    status: state.status,
    trackId: timeline.trackId,
    locale: timeline.locale,
    kind: timeline.kind,
    cueId: cue ? cue.cueId : null,
    positionMs: timeline.positionMs,
    durationMs: timeline.durationMs,
    pendingTrackId: timeline.pendingTrackId,
    direction,
    caption,
    speech: speechEntry ? structuredClone(speechEntry) : null,
    rightsApproved,
    disclosure: state.resolution?.disclosure ?? "",
    announcement: state.announcement
  };
}

export function describeMediaSession(state) {
  assertSession(state);
  if (!state.timeline) {
    const detail = state.resolution?.disclosure || state.resolution?.reason || "no playable track";
    return `Media session unavailable: ${detail}`;
  }
  return `${describeMediaResolution(state.resolution)} ${describeMediaTimeline(state.timeline)} ${describeSpeechPreview(state.speech)} Captions: ${state.captions.segments.length} segments, ${state.captions.transcript.length} transcript entries.`;
}
