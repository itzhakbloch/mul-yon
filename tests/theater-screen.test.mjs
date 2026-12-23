import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildTheaterScreenRenderState,
  drawTheaterScreen,
  resolveCaptionDirection,
  sanitizeCaptionText,
  wrapCaptionText
} from "../public/src/theater-screen.js";

test("rights denial -> fallback state", () => {
  const s = buildTheaterScreenRenderState({ status: "unavailable", trackId: null, disclosure: "denied" });
  assert.equal(s.approved, false);
  assert.equal(s.fallback, true);
});

test("arbitrary trackId without explicit rightsApproved defaults to deny", () => {
  const missingFlag = buildTheaterScreenRenderState({ status: "playing", trackId: "x", caption: { text: "secret" } });
  assert.equal(missingFlag.rightsApproved, false);
  assert.equal(missingFlag.approved, false);
  assert.equal(missingFlag.fallback, true);
  assert.equal(missingFlag.title, "Playback unavailable");

  const spoofedApproved = buildTheaterScreenRenderState({
    approved: true,
    status: "playing",
    trackId: "x",
    caption: { text: "secret" }
  });
  assert.equal(spoofedApproved.rightsApproved, false);
  assert.equal(spoofedApproved.approved, false);
  assert.equal(spoofedApproved.fallback, true);
  assert.equal(spoofedApproved.title, "Playback unavailable");

  const falseFlag = buildTheaterScreenRenderState({
    rightsApproved: false,
    status: "playing",
    trackId: "x"
  });
  assert.equal(falseFlag.approved, false);
  assert.equal(falseFlag.fallback, true);
});

test("playback state progress", () => {
  const s = buildTheaterScreenRenderState({ rightsApproved: true, status: "playing", trackId: "t1", positionMs: 500, durationMs: 1000 });
  assert.equal(s.approved, true);
  assert.equal(s.rightsApproved, true);
  assert.equal(s.progress, 0.5);
  assert.equal(s.fallback, false);
});

test("RTL/LTR switching", () => {
  assert.equal(resolveCaptionDirection({ direction: "rtl" }), "rtl");
  assert.equal(resolveCaptionDirection({ direction: "ltr" }), "ltr");
  const s = buildTheaterScreenRenderState({ rightsApproved: true, status: "playing", trackId: "t1", caption: { text: "שלום", direction: "rtl" } });
  assert.equal(s.direction, "rtl");
});

test("wrapping respects measureText bounds including overlong words", () => {
  const measure = (t) => ({ width: Array.from(t).length * 4 });
  const lines = wrapCaptionText("a b c d", 10, measure);
  assert.ok(Array.isArray(lines));
  assert.ok(lines.length >= 2);
  for (const line of lines) {
    assert.ok(measure(line).width <= 10, `line "${line}" exceeds maxWidth 10`);
  }

  const broken = wrapCaptionText("SUPERLONGWORD", 12, measure);
  assert.ok(broken.length > 1);
  for (const line of broken) {
    assert.ok(measure(line).width <= 12, `chunk "${line}" exceeds maxWidth 12`);
  }
});

test("drawTheaterScreen wraps long English and Hebrew captions within 512x288 mobile bounds", () => {
  const width = 512;
  const height = 288;
  const scale = Math.max(0.75, height / 360);
  const captionPadX = Math.round(24 * scale);
  const maxCaptionWidth = Math.max(80, width - captionPadX * 2);
  const charWidth = 14;
  const measureText = (t) => ({ width: Array.from(String(t)).length * charWidth });

  for (const sample of [
    {
      direction: "ltr",
      text: "At the Bijou Room, house lights dim slowly before the very long opening sequence begins across the wide screen."
    },
    {
      direction: "rtl",
      text: "באולם הקולנוע השכונתי האורות מעומעמים לאט והמסך עולה לקראת ההקרנה הארוכה הערב בשורה הראשונה."
    },
    {
      direction: "ltr",
      text: "UnspacedTokenWithoutBreaksABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890"
    }
  ]) {
    const calls = [];
    const ctx = {
      fillStyle: "",
      font: "",
      direction: "ltr",
      textAlign: "left",
      fillRect() {},
      fillText(text, x, y, maxWidth) {
        calls.push({ text: String(text), x, y, maxWidth, direction: this.direction, textAlign: this.textAlign, fillStyle: this.fillStyle });
      },
      measureText
    };
    const state = buildTheaterScreenRenderState(
      {
        rightsApproved: true,
        status: "playing",
        trackId: "theater-corner-test",
        title: "Bijou",
        durationMs: 6000,
        positionMs: 1000,
        caption: { text: sample.text, direction: sample.direction }
      },
      { width, height }
    );
    assert.equal(drawTheaterScreen(ctx, state), true);
    const captionCalls = calls.filter(c => c.fillStyle === "#ffffff");
    assert.ok(captionCalls.length >= 2, `expected wrapped lines for ${sample.direction}`);
    for (const c of captionCalls) {
      assert.ok(
        measureText(c.text).width <= maxCaptionWidth,
        `caption line "${c.text}" (${measureText(c.text).width}px) exceeds mobile maxCaptionWidth (${maxCaptionWidth}px)`
      );
      assert.equal(c.maxWidth, maxCaptionWidth);
      assert.equal(c.direction, sample.direction);
      assert.equal(c.textAlign, sample.direction === "rtl" ? "right" : "left");
    }
  }
});

test("mixed Hebrew/English BiDi sanitization strips override controls without raw literals in source", () => {
  const dirty = `שלום \u202EBijou Room\u202C 1984!`;
  assert.equal(sanitizeCaptionText(dirty), "שלום Bijou Room 1984!");

  const drawn = [];
  const ctx = {
    fillStyle: "",
    font: "",
    direction: "ltr",
    textAlign: "left",
    fillRect() {},
    fillText(text) {
      if (this.fillStyle === "#ffffff") drawn.push({ text: String(text), direction: this.direction, textAlign: this.textAlign });
    },
    measureText: (t) => ({ width: Array.from(t).length * 8 })
  };
  const s = buildTheaterScreenRenderState(
    {
      rightsApproved: true,
      status: "playing",
      trackId: "t1",
      durationMs: 3000,
      caption: { text: dirty, direction: "rtl" }
    },
    { width: 512, height: 288 }
  );
  assert.equal(drawTheaterScreen(ctx, s), true);
  assert.ok(drawn.length >= 1);
  assert.equal(drawn[0].direction, "rtl");
  assert.equal(drawn[0].textAlign, "right");
  const joined = drawn.map(d => d.text).join(" ");
  assert.ok(joined.includes("Bijou Room"));
  assert.ok(!/[\u202A-\u202E]/.test(joined));

  const src = readFileSync(new URL("../public/src/theater-screen.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /[\u202A-\u202E\u2066-\u2069\u200E\u200F\u061C]/);
});

test("draw with mock ctx", () => {
  const ctx = { fillStyle: "", font: "", direction: "ltr", fillRect() {}, fillText() {}, measureText(t){ return {width:t.length*4}; } };
  const s = buildTheaterScreenRenderState({ rightsApproved: true, status: "playing", trackId: "t1", durationMs: 1000 });
  assert.equal(drawTheaterScreen(ctx, s), true);
  assert.equal(ctx.direction, "ltr");
});

test("legacy/inactive safe handling", () => {
  assert.equal(drawTheaterScreen(null, {}), false);
  const s = buildTheaterScreenRenderState(null);
  assert.equal(s.approved, false);
});
