import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  THEATER_DEFAULT_LOCALE,
  buildTheaterTrackRequests,
  createTheaterPanel,
  createTheaterSession,
  describeTheaterSession,
  formatTheaterTime,
  getTheaterFixture,
  resolveTheaterAssetUrl,
  rightsManifestPathForId
} from "../public/src/app/theater-panel.js";
import { formatMediaAdaptationDisclosure } from "../public/src/media-preferences.js";

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const atlantic = readJson("../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json");
const rightsManifest = readJson("../public/media/rights/theater-corner-rights.json");
const originalTrack = readJson("../public/media/tracks/theater-original-en-us.json");
const regionalTrack = readJson("../public/media/tracks/theater-regional-he-il.json");
const tracks = [originalTrack, regionalTrack];
const baseHref = "https://example.github.io/mul-yon/public/";

function makeFakeElement(id) {
  const listeners = new Map();
  return {
    id,
    hidden: false,
    textContent: "",
    dir: "",
    lang: "",
    value: "",
    max: "0",
    checked: false,
    disabled: false,
    focused: false,
    isConnected: true,
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    dispatch(type, event = {}) {
      listeners.get(type)?.(event);
    },
    setAttribute(name, value) {
      this[name] = value;
    },
    focus() {
      this.focused = true;
    }
  };
}

function makeTheaterDom() {
  const ids = [
    "theater-panel", "theater-close", "theater-kicker", "theater-title", "theater-caption",
    "theater-status", "theater-play", "theater-seek", "theater-time", "theater-variant",
    "theater-speech", "theater-disclosure"
  ];
  const dom = {};
  for (const id of ids) {
    const key = id.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
    dom[key] = makeFakeElement(id);
  }
  dom.theaterPanel.hidden = true;
  return dom;
}

test("media asset paths stay relative to the document base and reject unsafe forms", () => {
  const ok = resolveTheaterAssetUrl("media/tracks/theater-original-en-us.json", baseHref);
  assert.equal(ok.ok, true);
  assert.equal(ok.url, `${baseHref}media/tracks/theater-original-en-us.json`);

  for (const bad of ["/media/tracks/x.json", "\\media\\x.json", "https://cdn.example.com/x.json", "//cdn.example.com/x.json", "../secrets/x.json", ""]) {
    const result = resolveTheaterAssetUrl(bad, baseHref);
    assert.equal(result.ok, false, bad);
    assert.ok(result.error.length > 0);
  }
  assert.equal(resolveTheaterAssetUrl("media/x.json", "not a url").ok, false);
  assert.equal(rightsManifestPathForId("rights-theater-corner"), "media/rights/theater-corner-rights.json");
  assert.equal(rightsManifestPathForId("Bad Id"), "");
});

test("the Bijou interior exposes its media fixture and resolved requests", () => {
  const fixture = getTheaterFixture(atlantic);
  assert.ok(fixture);
  assert.equal(fixture.homeId, "corner-theater-interior");
  assert.equal(fixture.mediaId, "theater-corner");
  assert.equal(fixture.rightsManifestPath, "media/rights/theater-corner-rights.json");
  assert.equal(fixture.originalTrackPath, "media/tracks/theater-original-en-us.json");
  assert.deepEqual(fixture.regionalTrackPaths, { "he-IL": "media/tracks/theater-regional-he-il.json" });

  const requests = buildTheaterTrackRequests(fixture, baseHref);
  assert.equal(requests.ok, true, requests.errors.join("; "));
  assert.equal(requests.rightsManifestUrl, `${baseHref}media/rights/theater-corner-rights.json`);
  assert.equal(requests.originalTrackUrl, `${baseHref}media/tracks/theater-original-en-us.json`);
  assert.deepEqual(requests.regionalTrackUrls, { "he-IL": `${baseHref}media/tracks/theater-regional-he-il.json` });

  assert.equal(getTheaterFixture(null), null);
  assert.equal(getTheaterFixture({ homes: [{ id: "plain-home" }] }), null);
  assert.equal(buildTheaterTrackRequests(null, baseHref).ok, false);
});

test("the screening session is rights-gated and defaults to the original track", () => {
  const english = createTheaterSession({ rightsManifest, tracks, requestedLocale: THEATER_DEFAULT_LOCALE });
  assert.equal(english.disclosure.ok, true, english.disclosure.error);
  assert.equal(english.disclosure.adapted, false);
  assert.equal(english.disclosure.playableLocale, "en-US");
  const view = describeTheaterSession(english.session);
  assert.equal(view.locale, "en-US");
  assert.equal(view.direction, "ltr");
  assert.ok(view.caption.length > 0);
  assert.equal(view.durationMs > 0, true);
  assert.equal(formatTheaterTime(0, 6000), "0:00 / 0:06");

  const hebrew = createTheaterSession({ rightsManifest, tracks, requestedLocale: "he-IL" });
  assert.equal(hebrew.disclosure.ok, true, hebrew.disclosure.error);
  assert.equal(hebrew.disclosure.adapted, true, "approved he-IL adaptation should be playable");
  assert.equal(hebrew.disclosure.playableLocale, "he-IL");
  assert.equal(describeTheaterSession(hebrew.session).direction, "rtl");

  const optedOut = createTheaterSession({
    rightsManifest: {
      ...rightsManifest,
      consentStatus: "denied",
      optIn: { enabled: false, approvedBy: null, approvedAt: null }
    },
    tracks,
    requestedLocale: "he-IL"
  });
  assert.equal(optedOut.disclosure.ok, true, optedOut.disclosure.error);
  assert.equal(optedOut.disclosure.adapted, false, "rights default to deny");
  assert.equal(optedOut.disclosure.playableLocale, "en-US");
});

test("adaptation disclosure names the creator, rationale, and protected material", () => {
  const { disclosure } = createTheaterSession({ rightsManifest, tracks, requestedLocale: "he-IL" });
  const summary = formatMediaAdaptationDisclosure(disclosure, { level: "summary" });
  assert.match(summary, /Mul-Yon Originals/);
  assert.match(summary, /he-IL/);
  const detailed = formatMediaAdaptationDisclosure(disclosure, { level: "detailed" });
  assert.ok(detailed.length >= summary.length);
  assert.match(detailed, /protected/i);
  assert.match(formatMediaAdaptationDisclosure(null), /unavailable/);
});

test("index.html ships one accessible English-chrome screening dialog", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const panel = html.match(/<section class="theater-panel"[\s\S]*?<\/section>/);
  assert.ok(panel, "theater panel section must exist");
  const markup = panel[0];
  assert.match(markup, /id="theater-panel"/);
  assert.match(markup, /role="dialog"/);
  assert.match(markup, /aria-modal="true"/);
  assert.match(markup, /aria-labelledby="theater-title"/);
  assert.match(markup, /\bhidden\b/);
  for (const id of ["theater-close", "theater-caption", "theater-play", "theater-seek", "theater-variant", "theater-speech", "theater-disclosure", "theater-status"]) {
    assert.equal(html.split(`id="${id}"`).length, 2, `${id} must be unique`);
  }
  assert.match(markup, /Speech preview \(opt-in\)/);
  assert.match(markup, /Caption variant/);
  assert.match(markup, /dir="ltr"/);
  assert.doesNotMatch(html, /\/media\//);
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//);
  const source = readFileSync(new URL("../public/src/app/theater-panel.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /innerHTML/);
});

test("the panel controller loads, plays, switches variants, and closes idempotently", async () => {
  const dom = makeTheaterDom();
  const state = { world: { data: atlantic }, keys: new Set(["KeyW"]), dragging: true };
  const messages = [];
  const byUrl = {
    [`${baseHref}media/rights/theater-corner-rights.json`]: rightsManifest,
    [`${baseHref}media/tracks/theater-original-en-us.json`]: originalTrack,
    [`${baseHref}media/tracks/theater-regional-he-il.json`]: regionalTrack
  };
  const requested = [];
  const fetchImpl = async url => {
    requested.push(url);
    if (!(url in byUrl)) return { ok: false, json: async () => ({}) };
    return { ok: true, json: async () => structuredClone(byUrl[url]) };
  };
  const panel = createTheaterPanel({
    dom,
    state,
    actions: { showInteractionMessage: message => messages.push(message) },
    fetchImpl,
    baseHref: () => baseHref
  });
  assert.equal(panel.isOpen(), false);

  const opened = await panel.open();
  assert.equal(opened.ok, true);
  assert.equal(panel.isOpen(), true);
  assert.equal(requested.length, 3);
  assert.equal(state.keys.size, 0);
  assert.equal(state.dragging, false);
  assert.equal(dom.theaterCaption.dir, "ltr");
  assert.equal(dom.theaterPlay.textContent, "Play");
  assert.match(dom.theaterTitle.textContent, /Curtain Rise/);
  assert.match(dom.theaterDisclosure.textContent, /Mul-Yon Originals/);

  panel.togglePlay();
  assert.equal(dom.theaterPlay.textContent, "Pause");
  panel.seekTo(3000);
  assert.equal(dom.theaterSeek.value, "3000");
  panel.selectVariant("he-IL");
  assert.equal(dom.theaterCaption.dir, "rtl");
  panel.setSpeechConsent(true);
  assert.match(dom.theaterStatus.textContent, /Speech preview enabled/);

  panel.close();
  assert.equal(panel.isOpen(), false);
  panel.close();
  assert.equal(dom.theaterPanel.hidden, true);
  assert.equal(messages.length, 0);
});

test("the panel refuses to open without a fixture or network support", async () => {
  const dom = makeTheaterDom();
  const messages = [];
  const emptyPanel = createTheaterPanel({
    dom,
    state: { world: { data: { homes: [] } }, keys: new Set() },
    actions: { showInteractionMessage: message => messages.push(message) },
    fetchImpl: async () => ({ ok: true, json: async () => ({}) }),
    baseHref: () => baseHref
  });
  const missing = await emptyPanel.open();
  assert.equal(missing.ok, false);
  assert.equal(dom.theaterPanel.hidden, true);

  const offline = createTheaterPanel({
    dom: makeTheaterDom(),
    state: { world: { data: atlantic }, keys: new Set() },
    actions: { showInteractionMessage: message => messages.push(message) },
    fetchImpl: null,
    baseHref: () => baseHref
  });
  assert.equal((await offline.open()).ok, false);
  assert.equal(messages.length >= 1, true);
});

test("closing the theater panel returns focus to the explicit opener or falls back to menuButton", async () => {
  const prevDoc = globalThis.document;
  const fakeBody = { focus() { this.focused = true; }, isConnected: true, hidden: false, offsetParent: {}, focused: false };
  globalThis.document = { activeElement: fakeBody, body: fakeBody, exitPointerLock() {} };
  try {
    const dom = makeTheaterDom();
    dom.menuButton = makeFakeElement("menu-button");
    dom.menuButton.offsetParent = {};
    const byUrl = {
      [`${baseHref}media/rights/theater-corner-rights.json`]: rightsManifest,
      [`${baseHref}media/tracks/theater-original-en-us.json`]: originalTrack,
      [`${baseHref}media/tracks/theater-regional-he-il.json`]: regionalTrack
    };
    const panel = createTheaterPanel({
      dom,
      state: { world: { data: atlantic }, keys: new Set(), dragging: false },
      actions: {},
      fetchImpl: async url => ({ ok: true, json: async () => structuredClone(byUrl[url]) }),
      baseHref: () => baseHref
    });

    // When activeElement is body, close() falls back to menuButton.
    await panel.open();
    panel.close();
    assert.equal(dom.menuButton.focused, true);
    assert.equal(fakeBody.focused, false);

    // When opened with an explicit visible opener, close() returns focus to it.
    dom.menuButton.focused = false;
    const opener = makeFakeElement("custom-opener");
    opener.offsetParent = {};
    await panel.open({ returnFocus: opener });
    panel.close();
    assert.equal(opener.focused, true);
    assert.equal(dom.menuButton.focused, false);

    // If the explicit opener becomes hidden before close(), fall back to menuButton.
    opener.focused = false;
    dom.menuButton.focused = false;
    await panel.open({ returnFocus: opener });
    opener.hidden = true;
    panel.close();
    assert.equal(opener.focused, false);
    assert.equal(dom.menuButton.focused, true);
  } finally {
    globalThis.document = prevDoc;
  }
});
