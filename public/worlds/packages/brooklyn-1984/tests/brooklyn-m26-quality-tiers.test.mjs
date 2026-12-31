import test from "node:test";
import assert from "node:assert/strict";

import {
  QUALITY_TIER_IDS,
  QUALITY_TIER_KNOBS,
  getQualityTierKnobs,
  normalizeQualityMode,
  detectInitialQualityTier,
  createQualityAutoScaler,
  resolveAutoUpgradeMaxTier,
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

test("M26: rolling 120-frame hysteresis steps DPR down before tier drop and caps upgrades to maxUpgrades/session", () => {
  const scaler = createQualityAutoScaler({ initialTier: "high", windowSize: 120, warmupSec: 0 });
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
  const lowScaler = createQualityAutoScaler({ initialTier: "low", windowSize: 120, warmupSec: 0 });
  let lowRes = null;
  for (let i = 0; i < 120; i += 1) {
    lowRes = lowScaler.recordFrame(45);
    if (lowRes.changed) break;
  }
  assert.equal(lowRes.changed, true);
  assert.equal(lowRes.tier, "low");
  assert.equal(lowRes.pixelRatioScale, 0.9);
  assert.equal(lowRes.reason, "dpr-step-down");

  // Upgrade is capped per session (explicit cap=1 preserves legacy contract).
  const upScaler = createQualityAutoScaler({ initialTier: "medium", windowSize: 120, warmupSec: 0, maxUpgrades: 1 });
  let upgrades = 0;
  for (let i = 0; i < 1300; i += 1) {
    const u = upScaler.recordFrame(10);
    if (u.changed && u.reason === "tier-upgrade") upgrades += 1;
  }
  assert.equal(upgrades, 1);
  assert.equal(upScaler.getState().tier, "high");
});

test("M26: startup warmup ignores load/compile spikes so desktop medium does not downgrade on boot", () => {
  const scaler = createQualityAutoScaler({ initialTier: "medium", windowSize: 120, warmupSec: 3.0 });
  // Simulate 5.4s of bad load/compile frames (30ms). First 3.0s are warmup and ignored.
  let changedDuringWarmup = false;
  for (let i = 0; i < 180; i += 1) {
    const r = scaler.recordFrame(30);
    if (r.changed) changedDuringWarmup = true;
  }
  assert.equal(changedDuringWarmup, false);
  assert.equal(scaler.getState().tier, "medium");
  // Warmup consumed the initial 3.0s (100 frames); only post-warmup frames were sampled.
  assert.equal(scaler.getState().sampleCount, 80);

  // After warmup elapses, sustained bad frames should still downgrade (protection still works).
  let downgrade = null;
  for (let i = 0; i < 260; i += 1) {
    const r = scaler.recordFrame(30);
    if (r.changed) { downgrade = r; break; }
  }
  assert.equal(downgrade?.reason, "tier-downgrade");
  assert.equal(downgrade?.tier, "low");
});

test("M26: sustained 60Hz frames upgrade eligible desktop low -> medium -> high with cooldown and cap", () => {
  const scaler = createQualityAutoScaler({ initialTier: "low", windowSize: 120, warmupSec: 0, maxUpgrades: 2, maxTier: "high" });
  const events = [];
  // Enough frames for two upgrades: each needs 30-sample fill + 10s fast + 15s cooldown.
  for (let i = 0; i < 4000; i += 1) {
    const r = scaler.recordFrame(16.67);
    if (r.changed) events.push({ ...r, i });
  }
  assert.deepEqual(events.map((e) => e.reason), ["tier-upgrade", "tier-upgrade"]);
  assert.deepEqual(events.map((e) => e.tier), ["medium", "high"]);
  assert.equal(scaler.getState().upgradesUsed, 2);
  assert.equal(scaler.getState().tier, "high");
  // Cooldown/settling: no oscillation after reaching cap.
  for (let i = 0; i < 600; i += 1) {
    const r = scaler.recordFrame(16.67);
    assert.equal(r.changed, false);
  }
  assert.equal(scaler.getState().tier, "high");
});

test("M26: genuine sustained slowdown still downgrades cleanly after warmup", () => {
  // Medium/high threshold is >22ms for 3s.
  const med = createQualityAutoScaler({ initialTier: "medium", windowSize: 120, warmupSec: 0 });
  let medDrop = null;
  for (let i = 0; i < 260; i += 1) {
    const r = med.recordFrame(24);
    if (r.changed) { medDrop = r; break; }
  }
  assert.equal(medDrop?.reason, "tier-downgrade");
  assert.equal(medDrop?.tier, "low");

  // Low threshold is >36ms for 3s (protect FPS but avoid false positives at 24ms).
  const low = createQualityAutoScaler({ initialTier: "low", windowSize: 120, warmupSec: 0 });
  let lowStep = null;
  for (let i = 0; i < 260; i += 1) {
    const r = low.recordFrame(24);
    if (r.changed) { lowStep = r; break; }
  }
  assert.equal(lowStep, null);
  assert.equal(low.getState().tier, "low");

  let lowDrop = null;
  for (let i = 0; i < 260; i += 1) {
    const r = low.recordFrame(45);
    if (r.changed) { lowDrop = r; break; }
  }
  assert.equal(lowDrop?.reason, "dpr-step-down");
  assert.equal(lowDrop?.tier, "low");
  assert.equal(lowDrop?.pixelRatioScale, 0.9);
});

test("M26: software GPU and non-flagship mobile are capped against reckless auto-upgrades", () => {
  assert.equal(resolveAutoUpgradeMaxTier({ rendererString: "Google SwiftShader" }), "medium");
  assert.equal(resolveAutoUpgradeMaxTier({ rendererString: "llvmpipe (LLVM 15.0.0, 256 bits)" }), "medium");
  assert.equal(resolveAutoUpgradeMaxTier({ coarsePointer: true, userAgent: "Mozilla/5.0 Android 11", rendererString: "Adreno (TM) 610" }), "low");
  assert.equal(resolveAutoUpgradeMaxTier({ coarsePointer: true, userAgent: "Mozilla/5.0 iPhone OS 15_0", rendererString: "Apple A12 GPU" }), "low");
  assert.equal(resolveAutoUpgradeMaxTier({ coarsePointer: true, rendererString: "Apple A17 Pro GPU" }), "medium");
  assert.equal(resolveAutoUpgradeMaxTier({ coarsePointer: false, rendererString: "NVIDIA GeForce RTX 4070" }), "high");

  // Non-flagship mobile: even sustained 60Hz should not upgrade.
  const mobileLow = createQualityAutoScaler({ initialTier: "low", windowSize: 120, warmupSec: 0, maxTier: resolveAutoUpgradeMaxTier({ coarsePointer: true, userAgent: "Android 11", rendererString: "Adreno (TM) 610" }) });
  for (let i = 0; i < 2000; i += 1) {
    const r = mobileLow.recordFrame(16.67);
    assert.equal(r.changed, false);
  }
  assert.equal(mobileLow.getState().tier, "low");

  // Software renderer: starts/ stays at medium, never upgrades to high.
  const sw = createQualityAutoScaler({ initialTier: "medium", windowSize: 120, warmupSec: 0, maxTier: resolveAutoUpgradeMaxTier({ rendererString: "Google SwiftShader" }) });
  for (let i = 0; i < 2000; i += 1) {
    const r = sw.recordFrame(16.67);
    assert.equal(r.changed, false);
  }
  assert.equal(sw.getState().tier, "medium");
});
