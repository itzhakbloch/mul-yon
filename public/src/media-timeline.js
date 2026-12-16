// Lightweight, deterministic cue-timeline player state.
// Pure and platform-neutral: no DOM, WebGL, storage, network, or media decoding.
// Callers advance time and render the returned active cue locally.

import {
  formatMediaTrackTime,
  getMediaTrackDurationMs,
  validateMediaTrack
} from "./media-tracks.js";

export const MEDIA_TIMELINE_VERSION = 1;
export const MEDIA_TIMELINE_MIN_RATE = 0.25;
export const MEDIA_TIMELINE_MAX_RATE = 4;

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isValidRate(rate) {
  return isFiniteNumber(rate) && rate >= MEDIA_TIMELINE_MIN_RATE && rate <= MEDIA_TIMELINE_MAX_RATE;
}

function findCueIndexAt(track, positionMs) {
  for (let index = 0; index < track.cues.length; index += 1) {
    const cue = track.cues[index];
    if (positionMs >= cue.startMs && positionMs < cue.endMs) return index;
  }
  return -1;
}

function buildState({
  track,
  pendingTrack = null,
  positionMs,
  playing,
  rate
}) {
  const durationMs = getMediaTrackDurationMs(track);
  const clampedPosition = Math.min(durationMs, Math.max(0, positionMs));
  const ended = clampedPosition >= durationMs;
  const effectivePlaying = ended ? false : playing;
  const activeCueIndex = ended ? -1 : findCueIndexAt(track, clampedPosition);
  return {
    version: MEDIA_TIMELINE_VERSION,
    track,
    pendingTrack,
    pendingTrackId: pendingTrack?.trackId ?? null,
    trackId: track.trackId,
    mediaId: track.mediaId,
    locale: track.locale,
    kind: track.kind,
    durationMs,
    positionMs: clampedPosition,
    playing: effectivePlaying,
    rate,
    activeCueIndex,
    activeCueId: activeCueIndex >= 0 ? track.cues[activeCueIndex].cueId : null,
    ended
  };
}

export function createMediaTimeline(track, {
  positionMs = 0,
  playing = false,
  rate = 1
} = {}) {
  const errors = validateMediaTrack(track);
  if (errors.length) throw new Error(`Invalid media track: ${errors.join("; ")}`);
  if (!isValidRate(rate)) {
    throw new Error(`Invalid media timeline rate: expected ${MEDIA_TIMELINE_MIN_RATE}-${MEDIA_TIMELINE_MAX_RATE}`);
  }
  const safePosition = isFiniteNumber(positionMs) ? positionMs : 0;
  return buildState({
    track: structuredClone(track),
    positionMs: safePosition,
    playing: Boolean(playing),
    rate
  });
}

export function findMediaCueAt(track, positionMs) {
  if (!track || !Array.isArray(track.cues) || !isFiniteNumber(positionMs)) return null;
  for (const cue of track.cues) {
    if (positionMs >= cue.startMs && positionMs < cue.endMs) return structuredClone(cue);
  }
  return null;
}

export function playMediaTimeline(state) {
  if (!state || !state.track) throw new Error("Invalid media timeline state.");
  if (state.ended) return { ...state };
  return { ...state, playing: true };
}

export function pauseMediaTimeline(state) {
  if (!state || !state.track) throw new Error("Invalid media timeline state.");
  if (!state.playing) return { ...state };
  return { ...state, playing: false };
}

export function setMediaTimelineRate(state, rate) {
  if (!state || !state.track) throw new Error("Invalid media timeline state.");
  if (!isValidRate(rate)) {
    throw new Error(`Invalid media timeline rate: expected ${MEDIA_TIMELINE_MIN_RATE}-${MEDIA_TIMELINE_MAX_RATE}`);
  }
  return { ...state, rate };
}

export function seekMediaTimeline(state, positionMs) {
  if (!state || !state.track) throw new Error("Invalid media timeline state.");
  if (!isFiniteNumber(positionMs)) throw new Error("Invalid media seek position.");
  let track = state.track;
  let pendingTrack = state.pendingTrack;
  const currentIndex = state.activeCueIndex;
  const currentCue = currentIndex >= 0 ? state.track.cues[currentIndex] : null;
  const target = Math.min(state.durationMs, Math.max(0, positionMs));
  const crossedBoundary = currentCue === null || target < currentCue.startMs || target >= currentCue.endMs;
  if (pendingTrack && crossedBoundary) {
    track = pendingTrack;
    pendingTrack = null;
  }
  return buildState({
    track,
    pendingTrack,
    positionMs: target,
    playing: state.playing,
    rate: state.rate
  });
}

function applyPendingAtBoundary(state, nextPosition) {
  if (!state.pendingTrack) return { track: state.track, pendingTrack: null };
  const currentIndex = state.activeCueIndex;
  if (currentIndex < 0) return { track: state.pendingTrack, pendingTrack: null };
  const boundary = state.track.cues[currentIndex].endMs;
  if (nextPosition >= boundary) return { track: state.pendingTrack, pendingTrack: null };
  return { track: state.track, pendingTrack: state.pendingTrack };
}

export function advanceMediaTimeline(state, deltaMs) {
  if (!state || !state.track) throw new Error("Invalid media timeline state.");
  if (!isFiniteNumber(deltaMs) || deltaMs < 0) throw new Error("Invalid media timeline delta.");
  if (!state.playing || deltaMs === 0) return { ...state };
  const nextPosition = Math.min(state.durationMs, state.positionMs + deltaMs * state.rate);
  const { track, pendingTrack } = applyPendingAtBoundary(state, nextPosition);
  return buildState({
    track,
    pendingTrack,
    positionMs: nextPosition,
    playing: state.playing,
    rate: state.rate
  });
}

export function validateMediaTimelineTrackSwitch(currentTrack, nextTrack) {
  const errors = [];
  const currentErrors = validateMediaTrack(currentTrack);
  if (currentErrors.length) errors.push(...currentErrors.map(error => `current ${error}`));
  const nextErrors = validateMediaTrack(nextTrack);
  if (nextErrors.length) errors.push(...nextErrors.map(error => `next ${error}`));
  if (errors.length) return errors;
  if (currentTrack.mediaId !== nextTrack.mediaId) {
    errors.push("Variant tracks must belong to the same mediaId.");
  }
  if (currentTrack.rightsManifestId !== nextTrack.rightsManifestId) {
    errors.push("Variant tracks must share the same rightsManifestId.");
  }
  if (currentTrack.cues.length !== nextTrack.cues.length) {
    errors.push("Variant tracks must contain the same number of cues.");
  }
  const count = Math.min(currentTrack.cues.length, nextTrack.cues.length);
  for (let index = 0; index < count; index += 1) {
    const currentCue = currentTrack.cues[index];
    const nextCue = nextTrack.cues[index];
    if (currentCue.cueId !== nextCue.cueId) {
      errors.push(`Variant cue ${index} must keep the same cueId.`);
    }
    if (currentCue.startMs !== nextCue.startMs || currentCue.endMs !== nextCue.endMs) {
      errors.push(`Variant cue ${currentCue.cueId} must keep the same timing.`);
    }
  }
  return errors;
}

export function switchMediaTimelineTrack(state, nextTrack, { atBoundary = true } = {}) {
  if (!state || !state.track) throw new Error("Invalid media timeline state.");
  const errors = validateMediaTimelineTrackSwitch(state.track, nextTrack);
  if (errors.length) throw new Error(`Cannot switch timeline track: ${errors.join("; ")}`);
  if (state.track.trackId === nextTrack.trackId) {
    return { ...state, pendingTrack: null, pendingTrackId: null };
  }
  const activeCue = state.activeCueIndex >= 0 ? state.track.cues[state.activeCueIndex] : null;
  const canSwitchNow = !atBoundary || activeCue === null || state.positionMs <= activeCue.startMs;
  if (canSwitchNow) {
    return buildState({
      track: structuredClone(nextTrack),
      pendingTrack: null,
      positionMs: state.positionMs,
      playing: state.playing,
      rate: state.rate
    });
  }
  return {
    ...state,
    pendingTrack: structuredClone(nextTrack),
    pendingTrackId: nextTrack.trackId
  };
}

export function getMediaTimelineCue(state) {
  if (!state || !state.track || state.activeCueIndex < 0 || state.activeCueIndex >= state.track.cues.length) {
    return null;
  }
  return structuredClone(state.track.cues[state.activeCueIndex]);
}

export function describeMediaTimeline(state) {
  if (!state || !state.track) return "No media timeline.";
  const label = state.kind === "regional" ? "Regional" : "Original";
  const status = state.ended ? "ended" : state.playing ? "playing" : "paused";
  const pending = state.pendingTrackId ? `, pending switch to ${state.pendingTrackId}` : "";
  return `${label} ${state.locale} @ ${formatMediaTrackTime(state.positionMs)} / ${formatMediaTrackTime(state.durationMs)} (${status}), cue ${state.activeCueId ?? "none"}${pending}.`;
}
