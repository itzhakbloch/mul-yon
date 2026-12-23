import assert from "node:assert/strict";
import test from "node:test";
import { buildTheaterScreenRenderState, drawTheaterScreen, resolveCaptionDirection, wrapCaptionText } from "../public/src/theater-screen.js";

test("rights denial -> fallback state", () => {
  const s = buildTheaterScreenRenderState({ status: "unavailable", trackId: null, disclosure: "denied" });
  assert.equal(s.approved, false);
  assert.equal(s.fallback, true);
});

test("playback state progress", () => {
  const s = buildTheaterScreenRenderState({ status: "playing", trackId: "t1", positionMs: 500, durationMs: 1000 });
  assert.equal(s.approved, true);
  assert.equal(s.progress, 0.5);
  assert.equal(s.fallback, false);
});

test("RTL/LTR switching", () => {
  assert.equal(resolveCaptionDirection({ direction: "rtl" }), "rtl");
  assert.equal(resolveCaptionDirection({ direction: "ltr" }), "ltr");
  const s = buildTheaterScreenRenderState({ status: "playing", trackId: "t1", caption: { text: "שלום", direction: "rtl" } });
  assert.equal(s.direction, "rtl");
});

test("wrapping", () => {
  const lines = wrapCaptionText("a b c d", 10, (t) => ({ width: t.length * 4 }));
  assert.ok(Array.isArray(lines));
  assert.ok(lines.length >= 1);
});

test("draw with mock ctx", () => {
  const ctx = { fillStyle: "", font: "", direction: "ltr", fillRect() {}, fillText() {}, measureText(t){ return {width:t.length*4}; } };
  const s = buildTheaterScreenRenderState({ status: "playing", trackId: "t1", durationMs: 1000 });
  assert.equal(drawTheaterScreen(ctx, s), true);
  assert.equal(ctx.direction, "ltr");
});

test("legacy/inactive safe handling", () => {
  assert.equal(drawTheaterScreen(null, {}), false);
  const s = buildTheaterScreenRenderState(null);
  assert.equal(s.approved, false);
});
