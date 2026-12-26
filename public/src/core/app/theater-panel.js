// Browser-shell adapter for the in-world Bijou screening room.
// Pure media/rights helpers stay DOM-free; the controller only touches the
// #theater-panel dialog and never mutates world or shared media state.
// Every media path resolves relative to the document base (never /media/...).

import {
  advanceMediaSession,
  createMediaSession,
  getMediaSessionPresentation,
  pauseMediaSession,
  playMediaSession,
  seekMediaSession,
  setMediaSessionConsent,
  switchMediaSessionLocale
} from "../../media-session.js";
import {
  buildMediaAdaptationDisclosure,
  createDefaultMediaPreferences,
  formatMediaAdaptationDisclosure
} from "../../media-preferences.js";
import { buildTheaterScreenRenderState } from "../../theater-screen.js";

export const THEATER_PANEL_VERSION = 1;
export const THEATER_DEFAULT_LOCALE = "en-US";
export const THEATER_MAX_STEP_MS = 250;
export const THEATER_SURFACE_ID = "theater-screen";
export const THEATER_DIRECTION_MODES = Object.freeze(["auto", "ltr", "rtl"]);
const THEATER_SEEK_STEP_MS = 1000;
const THEATER_SURFACE_PROGRESS_QUANT_STEPS = 40;
const THEATER_WEBGL1_STATUS_NOTE = " (In-world 3D screen requires Three.js.)";

function resolveWorldIdentity(worldData) {
  if (!worldData || typeof worldData !== "object") return null;
  const candidate = worldData.zones?.worldId || worldData.id || worldData.name || "";
  return typeof candidate === "string" && candidate.trim() !== "" ? candidate.trim() : null;
}

function sameFixture(a, b) {
  return Boolean(
    a &&
    b &&
    a.mediaId === b.mediaId &&
    a.homeId === b.homeId &&
    a.rightsManifestId === b.rightsManifestId &&
    a.originalTrackPath === b.originalTrackPath
  );
}

export function normalizeTheaterDirectionMode(mode) {
  const value = typeof mode === "string" ? mode.trim().toLowerCase() : "";
  return THEATER_DIRECTION_MODES.includes(value) ? value : "auto";
}

export function resolveTheaterDirection(sessionDirection, directionMode = "auto") {
  const mode = normalizeTheaterDirectionMode(directionMode);
  if (mode === "rtl" || mode === "ltr") return mode;
  return sessionDirection === "rtl" ? "rtl" : "ltr";
}

const EXTERNAL_URL_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const RIGHTS_ID_PATTERN = /^rights-[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Query every element the screening-room dialog owns (kept in one place). */
export function getTheaterDomElements(root) {
  const byId = id => root.querySelector(`#${id}`);
  return {
    theaterPanel: byId("theater-panel"),
    theaterClose: byId("theater-close"),
    theaterKicker: byId("theater-kicker"),
    theaterTitle: byId("theater-title"),
    theaterCaption: byId("theater-caption"),
    theaterStatus: byId("theater-status"),
    theaterPlay: byId("theater-play"),
    theaterSeek: byId("theater-seek"),
    theaterTime: byId("theater-time"),
    theaterVariant: byId("theater-variant"),
    theaterDirection: byId("theater-direction"),
    theaterSpeech: byId("theater-speech"),
    theaterDisclosure: byId("theater-disclosure")
  };
}

/**
 * Resolve one media asset path against the document base.
 * Rejects root-absolute paths, external URLs, and cross-origin targets.
 */
export function resolveTheaterAssetUrl(relativePath, baseHref) {
  if (typeof relativePath !== "string" || relativePath.trim() === "") {
    return { ok: false, error: "media path: expected a non-empty string", url: "" };
  }
  if (relativePath.startsWith("/") || relativePath.startsWith("\\")) {
    return { ok: false, error: `media path: "${relativePath}" must be relative (no root-absolute paths)`, url: "" };
  }
  if (EXTERNAL_URL_RE.test(relativePath)) {
    return { ok: false, error: `media path: "${relativePath}" must not be an external URL`, url: "" };
  }
  if (relativePath.split("/").includes("..")) {
    return { ok: false, error: `media path: "${relativePath}" must not traverse with ".."`, url: "" };
  }
  let base;
  try {
    base = new URL(baseHref);
  } catch {
    return { ok: false, error: "media base: expected an absolute document URL", url: "" };
  }
  const url = new URL(relativePath, base);
  if (url.origin !== base.origin) {
    return { ok: false, error: "media path: must stay on the document origin", url: "" };
  }
  return { ok: true, error: "", url: url.href };
}

/** "rights-theater-corner" -> "media/rights/theater-corner-rights.json". */
export function rightsManifestPathForId(rightsManifestId) {
  if (typeof rightsManifestId !== "string" || !RIGHTS_ID_PATTERN.test(rightsManifestId)) return "";
  return `media/rights/${rightsManifestId.slice("rights-".length)}-rights.json`;
}

/**
 * Find the first home/interior that declares a media fixture and flatten it
 * into the shape the screening room needs. Returns null when the world has none.
 */
export function getTheaterFixture(worldData) {
  const homes = Array.isArray(worldData?.homes) ? worldData.homes : [];
  for (const home of homes) {
    const fixture = home?.mediaFixture;
    if (!fixture || typeof fixture !== "object") continue;
    const regionalTracks = {};
    if (fixture.regionalTracks && typeof fixture.regionalTracks === "object") {
      for (const [locale, trackPath] of Object.entries(fixture.regionalTracks)) {
        if (typeof trackPath === "string" && trackPath) regionalTracks[locale] = trackPath;
      }
    }
    return {
      homeId: typeof home.id === "string" ? home.id : "",
      name: typeof home.name === "string" ? home.name : "Screening room",
      mediaId: typeof fixture.mediaId === "string" ? fixture.mediaId : "",
      rightsManifestId: typeof fixture.rightsManifestId === "string" ? fixture.rightsManifestId : "",
      rightsManifestPath: rightsManifestPathForId(fixture.rightsManifestId),
      originalTrackPath: typeof fixture.originalTrack === "string" ? fixture.originalTrack : "",
      regionalTrackPaths: regionalTracks
    };
  }
  return null;
}

/** Resolve the fixture's rights manifest and cue tracks against the document base. */
export function buildTheaterTrackRequests(fixture, baseHref) {
  if (!fixture || typeof fixture !== "object") {
    return { ok: false, errors: ["theater fixture: unavailable"], rightsManifestUrl: "", originalTrackUrl: "", regionalTrackUrls: {} };
  }
  const errors = [];
  const rights = resolveTheaterAssetUrl(fixture.rightsManifestPath, baseHref);
  if (!rights.ok) errors.push(rights.error);
  const original = resolveTheaterAssetUrl(fixture.originalTrackPath, baseHref);
  if (!original.ok) errors.push(original.error);
  const regionalTrackUrls = {};
  for (const [locale, trackPath] of Object.entries(fixture.regionalTrackPaths ?? {})) {
    const resolved = resolveTheaterAssetUrl(trackPath, baseHref);
    if (resolved.ok) regionalTrackUrls[locale] = resolved.url;
    else errors.push(`${locale}: ${resolved.error}`);
  }
  return {
    ok: errors.length === 0,
    errors,
    rightsManifestUrl: rights.url,
    originalTrackUrl: original.url,
    regionalTrackUrls
  };
}

/**
 * Build one screening session plus its adaptation disclosure.
 * Rights are default-deny: the regional track is only playable when the
 * manifest approves the locale and the adaptation kind.
 */
export function createTheaterSession({
  rightsManifest,
  tracks,
  requestedLocale = THEATER_DEFAULT_LOCALE,
  consent = false
} = {}) {
  const list = Array.isArray(tracks) ? tracks.filter(track => track && typeof track === "object") : [];
  const original = list.find(track => track.kind === "original") ?? null;
  const regional =
    list.find(
      track =>
        track.kind === "regional" &&
        typeof track.locale === "string" &&
        track.locale.toLowerCase() === String(requestedLocale).toLowerCase()
    ) ?? null;
  const disclosure = original
    ? buildMediaAdaptationDisclosure({
        rightsManifest,
        originalTrack: original,
        regionalTrack: regional,
        locale: requestedLocale,
        adaptationKind: "subtitle"
      })
    : { ok: false, error: "original track: unavailable" };
  const session = createMediaSession({
    manifest: rightsManifest,
    tracks: list,
    requestedLocale,
    adaptationKind: "subtitle",
    consent: consent === true
  });
  return { session, disclosure };
}

/** Flatten the media session presentation into the fields the panel renders. */
export function describeTheaterSession(session) {
  const presentation = getMediaSessionPresentation(session);
  return {
    status: presentation.status,
    locale: presentation.locale,
    trackId: presentation.trackId,
    cueId: presentation.cueId,
    caption: presentation.caption?.displayText ?? "",
    direction: presentation.caption?.direction ?? presentation.direction ?? "ltr",
    positionMs: presentation.positionMs,
    durationMs: presentation.durationMs,
    pendingTrackId: presentation.pendingTrackId,
    announcement: presentation.announcement,
    speech: presentation.speech?.text ?? ""
  };
}

/** "0:07 / 0:12" clock string for the timeline row. */
export function formatTheaterTime(positionMs, durationMs) {
  const format = value => {
    const total = Math.max(0, Math.floor(Number.isFinite(value) ? value / 1000 : 0));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
  };
  return `${format(positionMs)} / ${format(durationMs)}`;
}

export function createTheaterPanel({
  dom,
  state,
  actions,
  fetchImpl = typeof fetch === "function" ? fetch.bind(globalThis) : null,
  baseHref = () => (typeof document === "undefined" ? "http://localhost/" : document.baseURI)
} = {}) {
  const elements = dom ?? {};
  let session = null;
  let disclosure = null;
  let rightsManifest = null;
  let tracks = [];
  let activeFixture = null;
  let activeWorldId = null;
  let activeWorldData = null;
  let lastLoadedWorldId = null;
  let directionMode = "auto";
  let preferences = createDefaultMediaPreferences();
  let returnFocus = null;
  let frameHandle = 0;
  let lastFrameAt = 0;
  let loading = false;
  let hooksBound = false;
  let lastSurfaceSig = null;
  let lastPublishedRenderState = null;
  const hookUnsubs = [];

  const isOpen = () => Boolean(elements.theaterPanel) && elements.theaterPanel.hidden === false;

  function getActiveEngine() {
    if (typeof actions?.getActiveRendererEngine === "function") return actions.getActiveRendererEngine();
    return state?.activeEngine;
  }

  function isLegacyWebgl1() {
    return getActiveEngine() === "webgl1";
  }

  function isInsideTheaterRoom(world = state?.world) {
    return Boolean(world?.mode === "interior" && world?.activeHome?.mediaFixture);
  }

  function stopLoop() {
    if (frameHandle && typeof cancelAnimationFrame === "function") cancelAnimationFrame(frameHandle);
    frameHandle = 0;
    lastFrameAt = 0;
  }

  function computeSurfaceSignature(presentation) {
    const p = presentation && typeof presentation === "object" ? presentation : {};
    const effectiveDirection = resolveTheaterDirection(
      p.caption?.direction ?? p.direction,
      directionMode
    );
    const trackId = typeof p.trackId === "string" && p.trackId.trim() ? p.trackId.trim() : "";
    const approved = Boolean(session && p.rightsApproved === true && trackId !== "" && p.status !== "unavailable");
    const status = typeof p.status === "string" ? p.status : "unavailable";
    const fallback = !approved || status === "paused";
    const durationMs = Number.isFinite(p.durationMs) ? p.durationMs : 0;
    const positionMs = Number.isFinite(p.positionMs) ? p.positionMs : 0;
    const progress = durationMs > 0 ? Math.max(0, Math.min(1, positionMs / durationMs)) : 0;
    const caption = p.caption && typeof p.caption === "object" ? p.caption : null;
    const captionText = caption
      ? (caption.displayText || caption.text || "")
      : (typeof p.captionText === "string" ? p.captionText : "");
    const title = approved
      ? (rightsManifest?.title || activeFixture?.name || trackId || "Screening")
      : "Playback unavailable";
    const disclosureKey = typeof p.disclosure === "string" && p.disclosure !== ""
      ? p.disclosure
      : (disclosure ? `${disclosure.ok ? 1 : 0}:${disclosure.adapted ? 1 : 0}:${disclosure.playableLocale || ""}:${disclosure.error || ""}:${preferences.disclosureLevel}` : "");
    return {
      homeId: activeFixture?.homeId ?? "",
      directionMode,
      approved,
      fallback,
      status,
      title,
      locale: p.locale || "",
      cueId: p.cueId || "",
      direction: effectiveDirection,
      captionText,
      disclosureKey,
      posSec: Math.round(positionMs / 1000),
      durSec: Math.round(durationMs / 1000),
      qProgress: Math.round(progress * THEATER_SURFACE_PROGRESS_QUANT_STEPS)
    };
  }

  function surfaceSignatureEquals(a, b) {
    return Boolean(
      a &&
      b &&
      a.homeId === b.homeId &&
      a.directionMode === b.directionMode &&
      a.approved === b.approved &&
      a.fallback === b.fallback &&
      a.status === b.status &&
      a.title === b.title &&
      a.locale === b.locale &&
      a.cueId === b.cueId &&
      a.direction === b.direction &&
      a.captionText === b.captionText &&
      a.disclosureKey === b.disclosureKey &&
      a.posSec === b.posSec &&
      a.durSec === b.durSec &&
      a.qProgress === b.qProgress
    );
  }

  function buildSurfaceState(presentation) {
    const p = presentation && typeof presentation === "object" ? presentation : {};
    const effectiveDirection = resolveTheaterDirection(
      p.caption?.direction ?? p.direction,
      directionMode
    );
    const caption = p.caption && typeof p.caption === "object"
      ? { ...p.caption, direction: effectiveDirection }
      : null;
    const formattedDisclosure = p.disclosure || (disclosure
      ? formatMediaAdaptationDisclosure(disclosure, { level: preferences.disclosureLevel })
      : "");
    return buildTheaterScreenRenderState({
      ...p,
      rightsApproved: Boolean(session && p.rightsApproved === true),
      title: rightsManifest?.title || activeFixture?.name || p.trackId || "Screening",
      direction: effectiveDirection,
      caption,
      disclosure: formattedDisclosure
    });
  }

  function publishSurfaceState(presentationOverride = null, { force = false } = {}) {
    const presentation = presentationOverride ?? (session ? getMediaSessionPresentation(session) : null);
    const sig = computeSurfaceSignature(presentation);
    if (!force && surfaceSignatureEquals(sig, lastSurfaceSig) && lastPublishedRenderState) {
      return lastPublishedRenderState;
    }
    const renderState = buildSurfaceState(presentation);
    lastSurfaceSig = sig;
    lastPublishedRenderState = renderState;
    actions?.notifyRendererSurface?.(THEATER_SURFACE_ID, renderState, {
      homeId: activeFixture?.homeId ?? null,
      directionMode
    });
    return renderState;
  }

  function render() {
    if (!session) return;
    const presentation = getMediaSessionPresentation(session);
    const view = describeTheaterSession(session);
    const effectiveDirection = resolveTheaterDirection(view.direction, directionMode);
    const caption = elements.theaterCaption;
    if (caption) {
      caption.textContent = view.caption || "…";
      caption.dir = effectiveDirection;
      caption.setAttribute("lang", view.locale || THEATER_DEFAULT_LOCALE);
    }
    if (elements.theaterDirection) elements.theaterDirection.value = directionMode;
    if (elements.theaterTime) elements.theaterTime.textContent = formatTheaterTime(view.positionMs, view.durationMs);
    if (elements.theaterSeek) {
      elements.theaterSeek.max = String(Math.max(0, view.durationMs));
      elements.theaterSeek.value = String(view.positionMs);
      elements.theaterSeek.disabled = view.durationMs <= 0;
    }
    if (elements.theaterPlay) elements.theaterPlay.textContent = view.status === "playing" ? "Pause" : "Play";
    if (elements.theaterStatus) {
      elements.theaterStatus.textContent = isLegacyWebgl1()
        ? `${view.announcement}${THEATER_WEBGL1_STATUS_NOTE}`
        : view.announcement;
    }
    if (elements.theaterDisclosure) {
      elements.theaterDisclosure.textContent = formatMediaAdaptationDisclosure(disclosure, {
        level: preferences.disclosureLevel
      });
    }
    publishSurfaceState(presentation);
  }

  function tick(timestamp) {
    frameHandle = 0;
    if (!isOpen() || !session) return;
    const stamp = Number.isFinite(timestamp) ? timestamp : lastFrameAt;
    const delta = lastFrameAt ? Math.min(Math.max(stamp - lastFrameAt, 0), THEATER_MAX_STEP_MS) : 0;
    lastFrameAt = stamp;
    if (delta > 0) session = advanceMediaSession(session, delta);
    render();
    if (getMediaSessionPresentation(session).status === "playing" && typeof requestAnimationFrame === "function") {
      frameHandle = requestAnimationFrame(tick);
    } else {
      lastFrameAt = 0;
    }
  }

  function startLoop() {
    if (frameHandle || typeof requestAnimationFrame !== "function") return;
    lastFrameAt = 0;
    frameHandle = requestAnimationFrame(tick);
  }

  function isFocusableReturnTarget(el) {
    return Boolean(
      el &&
      typeof el.focus === "function" &&
      el.isConnected !== false &&
      el.hidden !== true &&
      el.offsetParent !== null &&
      (typeof el.closest !== "function" || !el.closest("[hidden]")) &&
      (typeof document === "undefined" || el !== document.body)
    );
  }

  async function open({ returnFocus: explicitReturnFocus } = {}) {
    if (isOpen() || loading) return { ok: true, alreadyOpen: true };
    const capturedFocus = explicitReturnFocus ?? (typeof document !== "undefined" ? document.activeElement : null);
    const fixture = getTheaterFixture(state.world?.data);
    if (!fixture) {
      actions.showInteractionMessage?.("No screening rights are posted in this world.");
      return { ok: false, error: "theater fixture unavailable" };
    }
    const currentWorldId = resolveWorldIdentity(state.world?.data);
    if (
      session &&
      sameFixture(activeFixture, fixture) &&
      activeWorldId === currentWorldId &&
      activeWorldData === state.world?.data
    ) {
      returnFocus = capturedFocus;
      if (elements.theaterPanel) elements.theaterPanel.hidden = false;
      state.keys?.clear();
      state.dragging = false;
      if (typeof document !== "undefined") document.exitPointerLock?.();
      render();
      if (getMediaSessionPresentation(session).status === "playing") startLoop();
      elements.theaterClose?.focus();
      return { ok: true, reused: true };
    }
    const requests = buildTheaterTrackRequests(fixture, baseHref());
    if (!requests.ok) {
      actions.showInteractionMessage?.(requests.errors[0]);
      return { ok: false, error: requests.errors[0] };
    }
    if (!fetchImpl) {
      actions.showInteractionMessage?.("The screening room needs a browser with fetch support.");
      return { ok: false, error: "fetch unavailable" };
    }
    loading = true;
    try {
      const trackPaths = [requests.originalTrackUrl, ...Object.values(requests.regionalTrackUrls)];
      const responses = await Promise.all([fetchImpl(requests.rightsManifestUrl), ...trackPaths.map(url => fetchImpl(url))]);
      if (!responses.every(response => response && response.ok)) {
        throw new Error("one or more media files could not be loaded");
      }
      rightsManifest = await responses[0].json();
      tracks = await Promise.all(responses.slice(1).map(response => response.json()));
      activeFixture = fixture;
      activeWorldId = currentWorldId;
      activeWorldData = state.world?.data ?? null;
      lastLoadedWorldId = currentWorldId;
      directionMode = "auto";
      const built = createTheaterSession({ rightsManifest, tracks, requestedLocale: THEATER_DEFAULT_LOCALE, consent: false });
      session = built.session;
      disclosure = built.disclosure;
      preferences = createDefaultMediaPreferences();
      returnFocus = capturedFocus;
      if (elements.theaterKicker) elements.theaterKicker.textContent = `Rights-cleared demo clip · ${fixture.name}`;
      if (elements.theaterTitle) elements.theaterTitle.textContent = rightsManifest.title ?? fixture.mediaId;
      if (elements.theaterVariant) elements.theaterVariant.value = THEATER_DEFAULT_LOCALE;
      if (elements.theaterDirection) elements.theaterDirection.value = directionMode;
      if (elements.theaterSpeech) elements.theaterSpeech.checked = false;
      if (elements.theaterPanel) elements.theaterPanel.hidden = false;
      state.keys?.clear();
      state.dragging = false;
      if (typeof document !== "undefined") document.exitPointerLock?.();
      render();
      elements.theaterClose?.focus();
      return { ok: true };
    } catch (error) {
      actions.showInteractionMessage?.(`The screening room could not load its media: ${error.message}`);
      return { ok: false, error: error.message };
    } finally {
      loading = false;
    }
  }

  function close({ restoreFocus = true } = {}) {
    if (!isOpen()) return;
    stopLoop();
    const keepPlayingInWorld = Boolean(
      session &&
      getMediaSessionPresentation(session).status === "playing" &&
      getActiveEngine() === "three" &&
      isInsideTheaterRoom(state?.world)
    );
    if (session && !keepPlayingInWorld) session = pauseMediaSession(session);
    elements.theaterPanel.hidden = true;
    publishSurfaceState();
    if (restoreFocus) {
      const target = isFocusableReturnTarget(returnFocus)
        ? returnFocus
        : isFocusableReturnTarget(elements.menuButton)
          ? elements.menuButton
          : null;
      target?.focus();
    }
    returnFocus = null;
  }

  function pauseInWorld() {
    if (!session) return;
    if (getMediaSessionPresentation(session).status === "playing") {
      session = pauseMediaSession(session);
      publishSurfaceState();
    }
  }

  function resetSession({ publishFallback = true } = {}) {
    stopLoop();
    session = null;
    disclosure = null;
    rightsManifest = null;
    tracks = [];
    activeFixture = null;
    activeWorldId = null;
    activeWorldData = null;
    directionMode = "auto";
    lastSurfaceSig = null;
    lastPublishedRenderState = null;
    if (elements.theaterPanel) elements.theaterPanel.hidden = true;
    if (publishFallback) {
      publishSurfaceState(null, { force: true });
    }
  }

  function togglePlay() {
    if (!session) return;
    session = getMediaSessionPresentation(session).status === "playing" ? pauseMediaSession(session) : playMediaSession(session);
    render();
    if (getMediaSessionPresentation(session).status === "playing") startLoop();
    else stopLoop();
  }

  function seekTo(valueMs) {
    if (!session) return;
    const value = Number(valueMs);
    if (!Number.isFinite(value)) return;
    session = seekMediaSession(session, value);
    render();
  }

  function selectVariant(locale) {
    if (!session) return;
    const requested = String(locale || THEATER_DEFAULT_LOCALE);
    session = switchMediaSessionLocale(session, requested, { tracks });
    const original = tracks.find(track => track.kind === "original") ?? null;
    const regional =
      tracks.find(
        track =>
          track.kind === "regional" &&
          typeof track.locale === "string" &&
          track.locale.toLowerCase() === requested.toLowerCase()
      ) ?? null;
    if (original) {
      disclosure = buildMediaAdaptationDisclosure({
        rightsManifest,
        originalTrack: original,
        regionalTrack: regional,
        locale: requested,
        adaptationKind: "subtitle"
      });
    }
    render();
  }

  function setDirectionMode(mode) {
    directionMode = normalizeTheaterDirectionMode(mode);
    if (elements.theaterDirection) elements.theaterDirection.value = directionMode;
    if (session) render();
    else publishSurfaceState(null);
  }

  function cycleDirectionMode() {
    const idx = THEATER_DIRECTION_MODES.indexOf(directionMode);
    const next = THEATER_DIRECTION_MODES[(idx + 1) % THEATER_DIRECTION_MODES.length];
    setDirectionMode(next);
    return next;
  }

  function setSpeechConsent(consent) {
    if (!session) return;
    session = setMediaSessionConsent(session, consent === true);
    render();
  }

  function handleKey(event) {
    if (!isOpen() || !event) return false;
    if (event.code === "Escape") {
      event.preventDefault?.();
      close({ restoreFocus: true });
      return true;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return false;
    const tag = event.target?.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || Boolean(event.target?.isContentEditable)) {
      return false;
    }
    const code = event.code;
    if (tag === "BUTTON" && (code === "Space" || code === "Enter")) {
      return false;
    }
    if (code === "Space" || code === "KeyK") {
      event.preventDefault?.();
      togglePlay();
      return true;
    }
    if (code === "ArrowLeft" || code === "KeyJ") {
      event.preventDefault?.();
      if (session) seekTo(getMediaSessionPresentation(session).positionMs - THEATER_SEEK_STEP_MS);
      return true;
    }
    if (code === "ArrowRight" || code === "KeyL") {
      event.preventDefault?.();
      if (session) seekTo(getMediaSessionPresentation(session).positionMs + THEATER_SEEK_STEP_MS);
      return true;
    }
    if (code === "KeyR") {
      event.preventDefault?.();
      cycleDirectionMode();
      return true;
    }
    return false;
  }

  function bindRendererHooks() {
    if (hooksBound || typeof actions?.registerRendererHook !== "function") return;
    hooksBound = true;
    const addUnsub = fn => { if (typeof fn === "function") hookUnsubs.push(fn); };

    addUnsub(actions.registerRendererHook("onFrame", ctx => {
      if (isOpen() || !session) return;
      if (getMediaSessionPresentation(session).status !== "playing") return;
      if (!isInsideTheaterRoom(ctx?.world ?? state?.world)) {
        pauseInWorld();
        return;
      }
      const deltaMs = Number.isFinite(ctx?.delta) ? Math.min(Math.max(ctx.delta * 1000, 0), THEATER_MAX_STEP_MS) : 0;
      if (deltaMs > 0) session = advanceMediaSession(session, deltaMs);
      publishSurfaceState();
    }));

    addUnsub(actions.registerRendererHook("onWorldLoad", ctx => {
      const nextData = ctx?.world?.data ?? ctx?.data ?? null;
      const nextWorldId = resolveWorldIdentity(nextData);
      const fixture = getTheaterFixture(nextData);
      const uninterruptedSameWorld = Boolean(
        session &&
        sameFixture(activeFixture, fixture) &&
        nextWorldId !== null &&
        nextWorldId === activeWorldId &&
        lastLoadedWorldId === activeWorldId &&
        (ctx?.sameWorldRefresh === true || (activeWorldData !== null && nextData === activeWorldData))
      );
      lastLoadedWorldId = nextWorldId;
      if (!uninterruptedSameWorld) {
        resetSession();
      }
    }, { engines: ["three", "webgl1"] }));

    addUnsub(actions.registerRendererHook("onWorldDispose", () => {
      resetSession();
    }, { engines: ["three", "webgl1"] }));

    addUnsub(actions.registerRendererHook("onEngineChange", ctx => {
      if (ctx?.engine === "webgl1") {
        if (!isOpen()) pauseInWorld();
        else render();
      } else if (ctx?.engine === "three" && session) {
        publishSurfaceState(null, { force: true });
      }
    }, { engines: ["three", "webgl1"] }));
  }

  function bindEvents() {
    elements.theaterClose?.addEventListener("click", () => close());
    elements.theaterPlay?.addEventListener("click", togglePlay);
    elements.theaterSeek?.addEventListener("input", event => seekTo(event.target.value));
    elements.theaterVariant?.addEventListener("change", event => selectVariant(event.target.value));
    elements.theaterDirection?.addEventListener("change", event => setDirectionMode(event.target.value));
    elements.theaterSpeech?.addEventListener("change", event => setSpeechConsent(event.target.checked));
    bindRendererHooks();
  }

  function dispose() {
    stopLoop();
    while (hookUnsubs.length > 0) {
      const unsub = hookUnsubs.pop();
      if (typeof unsub === "function") unsub();
    }
    hooksBound = false;
    resetSession({ publishFallback: false });
  }

  return {
    version: THEATER_PANEL_VERSION,
    open,
    close,
    isOpen,
    render,
    togglePlay,
    seekTo,
    selectVariant,
    setDirectionMode,
    cycleDirectionMode,
    getDirectionMode: () => directionMode,
    setSpeechConsent,
    handleKey,
    pauseInWorld,
    bindEvents,
    dispose,
    getSession: () => session,
    getDisclosure: () => disclosure
  };
}
