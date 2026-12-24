import assert from "node:assert/strict";
import test from "node:test";
import { evaluateWorldCollisions } from "../tools/check-world-collisions.mjs";

test("Brooklyn world collision check passes across Atlantic Ave, Greenpoint, 8 GLB characters, 65s walk sim, and alley seams", () => {
  const report = evaluateWorldCollisions({ simSeconds: 65 });
  assert.equal(report.ok, true, `Collision violations:\n${report.violations.slice(0, 20).join("\n")}`);
  assert.equal(report.characterCount, 8);
  assert.equal(report.walkerCount, 3);
  for (const wr of report.walkerReports) {
    assert.ok(wr.minAbsX >= 5.62 - 1e-3, `${wr.label} overhung curb: minAbsX=${wr.minAbsX}`);
    assert.ok(wr.maxAbsX <= 6.5, `${wr.label} clipped facade: maxAbsX=${wr.maxAbsX}`);
    assert.ok(wr.totalDist > 10, `${wr.label} walked too little: ${wr.totalDist}m`);
  }
});
