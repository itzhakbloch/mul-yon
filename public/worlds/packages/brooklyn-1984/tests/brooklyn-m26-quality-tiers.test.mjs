import test from "node:test";
import assert from "node:assert/strict";

import {
  QUALITY_TIER_IDS,
  QUALITY_TIER_KNOBS,
  getQualityTierKnobs,
  normalizeQualityMode,
  detectInitialQualityTier,
  createQualityAutoScaler,
  resolveQualityTier
} from "../../../../src/core/engine/quality-profile.js";

test("M26: quality tier presets keep desktop/mobile compat and expose low/medium/high knobs", () => {
  assert.deepEqual(QUALITY_TIER_IDS, ["auto", "low", "medium", "high"]);
  assert.equal(resolveQualityTier({ tier: "desktop" }), "desktop");
  assert.equal(resolveQualityTier({ tier: "mobile" }), "mobile");
  assert.equal(normalizeQualityMode("HIGH"), "high");
  assert.equal(normalizeQualityMode("bogus"), null);

  assert.equal(QUALITY_TIER_KNOBS.low.shadowsEnabled, false);
  assert.equal(QUALITY_TIER_KNOBS.low.mirrorEnabled, false);
  assert.equal(QUALITY_TIER_KNOBS.low.pixelRatioCap, 1.0);
  assert.equal(QUALITY_TIER_KNOBS.medium.mirrorSize, 256);
  assert.equal(QUALITY_TIER_KNOBS.medium.mirrorFrameSkip, 2);
  assert.equal(QUALITY_TIER_KNOBS.high.mirrorSize, 512);
  assert.equal(getQualityTierKnobs("unknown").id, "medium");
});

test("M26: initial quality detection honors ?quality=, localStorage, coarse pointer & GPU hints", () => {
  assert.equal(detectInitialQualityTier({ queryString: "?quality=low", storedTier: "high" }), "low");
  assert.equal(detectInitialQualityTier({ storedTier: "high", coarsePointer: true }), "high");
  assert.equal(detectInitialQualityTier({ coarsePointer: true }), "low");
  assert.equal(detectInitialQualityTier({ userAgent: "Mozilla/5.0 Android 14" }), "low");
  assert.equal(detectInitialQualityTier({ rendererString: "ANGLE (Intel UHD Graphics 620)" }), "medium");
  assert.equal(detectInitialQualityTier({ rendererString: "NVIDIA GeForce RTX 4070" }), "high");

  // Flagship mobile GPUs graduate to medium while legacy/software/empty stay low
  assert.equal(detectInitialQualityTier({ coarsePointer: true, rendererString: "Apple A17 Pro GPU" }), "medium");
  assert.equal(detectInitialQualityTier({ coarsePointer: true, rendererString: "Apple M2" }), "medium");
  assert.equal(detectInitialQualityTier({ coarsePointer: true, userAgent: "Mozilla/5.0 Android 14", rendererString: "Adreno (TM) 740" }), "medium");
  assert.equal(detectInitialQualityTier({ coarsePointer: true, userAgent: "Mozilla/5.0 Android 14", rendererString: "Mali-G715-Immortalis MC11" }), "medium");
  assert.equal(detectInitialQualityTier({ coarsePointer: true, userAgent: "Mozilla/5.0 Android 11", rendererString: "Adreno (TM) 610" }), "low");
  assert.equal(detectInitialQualityTier({ coarsePointer: true, userAgent: "Mozilla/5.0 Android 12", rendererString: "Mali-G57" }), "low");
  assert.equal(detectInitialQualityTier({ coarsePointer: true, userAgent: "Mozilla/5.0 iPhone OS 15_0", rendererString: "Apple A12 GPU" }), "low");
  assert.equal(detectInitialQualityTier({ coarsePointer: true, rendererString: "Google SwiftShader" }), "low");
  assert.equal(detectInitialQualityTier({ queryString: "?quality=auto", coarsePointer: true, rendererString: "Adreno (TM) 750" }), "medium");
});

test("M26: rolling 120-frame hysteresis steps DPR down before tier drop and caps upgrades to 1/session", () => {
  const scaler = createQualityAutoScaler({ initialTier: "high", windowSize: 120 });
  // Feed >22ms frames for ~4s -> should step DPR down first? On high minPixelRatioScale=1.0, drops tier.
  let res = null;
  for (let i = 0; i < 130; i += 1) {
    res = scaler.recordFrame(30);
    if (res.changed) break;
  }
  assert.equal(res.changed, true);
  assert.equal(res.tier, "medium");
  assert.equal(res.reason, "tier-downgrade");

  // During 15s cooldown, even hidden/fast frames must NOT thrash
  const duringCooldown = scaler.recordFrame(8);
  assert.equal(duringCooldown.changed, false);

  // Hidden tab pauses sampling
  const hiddenSnap = scaler.recordFrame(45, { hidden: true });
  assert.equal(hiddenSnap.changed, false);

  // Low tier steps DPR down by 0.1 toward 0.75
  const lowScaler = createQualityAutoScaler({ initialTier: "low", windowSize: 120 });
  let lowRes = null;
  for (let i = 0; i < 120; i += 1) {
    lowRes = lowScaler.recordFrame(45);
    if (lowRes.changed) break;
  }
  assert.equal(lowRes.changed, true);
  assert.equal(lowRes.tier, "low");
  assert.equal(lowRes.pixelRatioScale, 0.9);
  assert.equal(lowRes.reason, "dpr-step-down");

  // Upgrade allowed max 1 time per session after 10s of <12ms frames
  const upScaler = createQualityAutoScaler({ initialTier: "medium", windowSize: 120 });
  let upgrades = 0;
  for (let i = 0; i < 1300; i += 1) {
    const u = upScaler.recordFrame(10);
    if (u.changed && u.reason === "tier-upgrade") upgrades += 1;
  }
  assert.equal(upgrades, 1);
});
