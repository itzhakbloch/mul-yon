import test from "node:test";
import assert from "node:assert/strict";

import {
  BROOKLYN_FLAVOR_VERSION,
  FRIENDLY_WAVE_IDS,
  FRIENDLY_WAVE_RADIUS,
  FRIENDLY_WAVE_COOLDOWN_SECONDS,
  shouldTriggerFriendlyWave,
  BROOKLYN_LEDGER_EDITION,
  BROOKLYN_VINYL_SLEEVES,
  BROOKLYN_RADIO_PROFILES,
  getRadioDjBlurb,
  BROOKLYN_BARBER_BOARD,
  BROOKLYN_DINER_MOMENT,
  BROOKLYN_CHARACTER_LINES,
  getCharacterFlavorLine
} from "../public/src/brooklyn-flavor-copy.js";
import { createBrooklynLedgerModal } from "../public/src/app/brooklyn-ledger-modal.js";
import { createBrooklynVinylBrowser } from "../public/src/app/brooklyn-vinyl-browser.js";
import { createBrooklynRadioToast } from "../public/src/app/brooklyn-radio-toast.js";

test("M24: flavor copy carries zero questChain or currency grind strings", () => {
  assert.equal(BROOKLYN_FLAVOR_VERSION, 1);
  const dump = JSON.stringify({
    BROOKLYN_LEDGER_EDITION,
    BROOKLYN_VINYL_SLEEVES,
    BROOKLYN_RADIO_PROFILES,
    BROOKLYN_BARBER_BOARD,
    BROOKLYN_DINER_MOMENT,
    BROOKLYN_CHARACTER_LINES
  });
  assert.equal(/questChain/i.test(dump), false);
  assert.equal(/mission complete|xp reward|coins earned/i.test(dump), false);
  assert.equal(BROOKLYN_LEDGER_EDITION.masthead, "THE BROOKLYN LEDGER");
  assert.equal(BROOKLYN_LEDGER_EDITION.page1.length, 6);
  assert.equal(BROOKLYN_LEDGER_EDITION.page2.length, 6);
  assert.equal(BROOKLYN_VINYL_SLEEVES.length, 8);
  assert.equal(Object.keys(BROOKLYN_CHARACTER_LINES).length, 9);
});

test("M24: friendly wave enforces NPC allowlist, radius, LOS dot product, cooldown & reducedMotion", () => {
  assert.deepEqual(
    FRIENDLY_WAVE_IDS,
    ["man_worker", "woman_casual", "girl_kid", "clerk_pharmacy", "elder_guard"]
  );
  assert.equal(FRIENDLY_WAVE_RADIUS, 4.2);
  assert.ok(FRIENDLY_WAVE_COOLDOWN_SECONDS >= 18);

  assert.equal(shouldTriggerFriendlyWave({ npcId: "man_worker", distance: 3.2, lastWaveTime: -Infinity, simTime: 5, dotFacing: 0.8 }), true);
  assert.equal(shouldTriggerFriendlyWave({ npcId: "man_smoker", distance: 2.0, lastWaveTime: -Infinity, simTime: 5, dotFacing: 0.9 }), false);
  assert.equal(shouldTriggerFriendlyWave({ npcId: "girl_kid", distance: 4.5, lastWaveTime: -Infinity, simTime: 5, dotFacing: 0.9 }), false);
  assert.equal(shouldTriggerFriendlyWave({ npcId: "girl_kid", distance: 2.5, lastWaveTime: -Infinity, simTime: 5, dotFacing: 0.2 }), false);
  assert.equal(shouldTriggerFriendlyWave({ npcId: "woman_casual", distance: 2.5, lastWaveTime: 10, simTime: 25, dotFacing: 0.9 }), false);
  assert.equal(shouldTriggerFriendlyWave({ npcId: "woman_casual", distance: 2.5, lastWaveTime: 10, simTime: 28, dotFacing: 0.9 }), true);
  assert.equal(shouldTriggerFriendlyWave({ npcId: "elder_guard", distance: 2.0, lastWaveTime: -Infinity, simTime: 5, dotFacing: 0.9, reducedMotion: true }), false);
});

test("M24: radio DJ blurbs rotate across morning/evening/night & traffic updates", () => {
  const m = getRadioDjBlurb("fm-synth-funk", 9, 0);
  const e = getRadioDjBlurb("late-night-jazz", 18, 0);
  const n = getRadioDjBlurb("street-beat", 23, 0);
  const t = getRadioDjBlurb("fm-synth-funk", 9, 2);
  assert.equal(m.frequency, "WBRK 97.3 FM");
  assert.equal(e.frequency, "WHBR 88.1 FM");
  assert.equal(n.frequency, "WSTB 104.5 FM");
  assert.notEqual(t.blurb, m.blurb);
  assert.equal(getRadioDjBlurb("off", 10, 0).frequency, "RADIO OFF");
});

test("M24: all 9 characters return grounded time-of-day lines", () => {
  for (const id of Object.keys(BROOKLYN_CHARACTER_LINES)) {
    const m = getCharacterFlavorLine(id, 9);
    const e = getCharacterFlavorLine(id, 18);
    const n = getCharacterFlavorLine(id, 23);
    assert.ok(m && m.length > 12, `${id} morning`);
    assert.ok(e && e.length > 12, `${id} evening`);
    assert.ok(n && n.length > 12, `${id} night`);
  }
  assert.equal(getCharacterFlavorLine("unknown_npc", 10), null);
});

test("M24: ledger modal, vinyl browser & radio toast degrade cleanly in Node and handle keys", () => {
  let closedCount = 0;
  const ledger = createBrooklynLedgerModal({ onClose: () => { closedCount += 1; } });
  assert.equal(ledger.isOpen(), false);
  assert.equal(ledger.show(1), true);
  assert.equal(ledger.getPage(), 1);
  assert.equal(ledger.handleKeyDown({ code: "ArrowRight" }), true);
  assert.equal(ledger.getPage(), 2);
  assert.equal(ledger.handleKeyDown({ code: "Escape" }), true);
  assert.equal(ledger.isOpen(), false);
  assert.equal(closedCount, 1);

  let spun = null;
  const vinyl = createBrooklynVinylBrowser({ onSpinTrack: s => { spun = s; } });
  vinyl.show(0);
  assert.equal(vinyl.getCurrentSleeve().title, "Fog on Pier Seven");
  vinyl.step(1);
  assert.equal(vinyl.getCurrentSleeve().title, "Atlantic Slow Bounce");
  vinyl.handleKeyDown({ code: "Enter" });
  assert.equal(spun?.stationId, "fm-synth-funk");
  assert.equal(vinyl.handleKeyDown({ code: "KeyE" }), true);
  assert.equal(vinyl.isOpen(), false);
  vinyl.dispose();

  const toast = createBrooklynRadioToast({ durationMs: 10 });
  const shown = toast.show("late-night-jazz", 22);
  assert.equal(shown.frequency, "WHBR 88.1 FM");
  toast.hide();
  toast.dispose();
});
