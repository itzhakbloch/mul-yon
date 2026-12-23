import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  ALLEY_WALL_CLEARANCE,
  ALLEY_WALL_DEPTH,
  PARALLEL_ALLEY,
  PARALLEL_STREET_OFFSET_X,
  resolveAlleyFloorSpanX,
  resolveAlleyWallCenters
} from "../public/src/three/brooklyn-parallel-block.js";
import {
  INTERIOR_TRIM_CLEARANCE,
  resolveInteriorTrimClearances
} from "../public/src/three/brooklyn-architecture.js";

const atlantic = JSON.parse(
  readFileSync(new URL("../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json", import.meta.url), "utf8")
);
const greenpoint = JSON.parse(
  readFileSync(new URL("../public/worlds/era/1980s/nyc/brooklyn/greenpoint.json", import.meta.url), "utf8")
);

/** Sidewalk X span for one avenue on one side: [inner edge, outer edge]. */
function sidewalkSpanX(street, centerX = 0, side = 1) {
  const half = street.width * 0.5;
  const outer = Math.max(street.sidewalkWidth || 1, 1.35);
  const inner = centerX + side * half;
  return side > 0 ? [inner, inner + outer] : [inner - outer, inner];
}

function overlapX(a, b) {
  return Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
}

test("alley brick walls never share a plane with flanking building side walls", () => {
  const half = ALLEY_WALL_DEPTH * 0.5;
  const [northCenter, southCenter] = resolveAlleyWallCenters();
  const wallFaces = [northCenter - half, northCenter + half, southCenter - half, southCenter + half];
  const northInner = northCenter + half;
  const southInner = southCenter - half;

  // Inner faces sit inside the corridor, clear of the building faces by at least the clearance.
  assert.ok(northInner - PARALLEL_ALLEY.wallZNorth >= ALLEY_WALL_CLEARANCE - 1e-9);
  assert.ok(PARALLEL_ALLEY.wallZSouth - southInner >= ALLEY_WALL_CLEARANCE - 1e-9);

  // No building side face may land on an alley wall face (the old zero-gap overlap).
  for (const building of atlantic.buildings) {
    const cz = building.position[1];
    const bd = building.size[2];
    for (const face of [cz - bd / 2, cz + bd / 2]) {
      for (const wallFace of wallFaces) {
        assert.ok(
          Math.abs(face - wallFace) > 1e-6,
          `${building.id} side face ${face} overlaps alley wall face ${wallFace}`
        );
      }
    }
  }
});

test("alley floor spans between both sidewalks with zero overlap at y = 0.18", () => {
  const span = resolveAlleyFloorSpanX(PARALLEL_STREET_OFFSET_X);
  const primarySidewalk = sidewalkSpanX(atlantic.street, 0, 1);
  const siblingSidewalk = sidewalkSpanX(greenpoint.street, PARALLEL_STREET_OFFSET_X, -1);

  // Exact expected span for offsetX = 26: [6.85, 19.15], width 12.3, center 13.
  assert.ok(Math.abs(span.minX - 6.85) < 1e-9);
  assert.ok(Math.abs(span.maxX - 19.15) < 1e-9);
  assert.ok(Math.abs(span.width - 12.3) < 1e-9);
  assert.ok(Math.abs(span.centerX - 13) < 1e-9);

  // Both sidewalk tops sit at y = 0.18 (height 0.18 centered at y = 0.09), the
  // same plane as the alley floor top, so their X footprints must not overlap.
  assert.ok(Math.abs(primarySidewalk[1] - span.minX) < 1e-9);
  assert.ok(Math.abs(siblingSidewalk[0] - span.maxX) < 1e-9);
  assert.ok(overlapX([span.minX, span.maxX], primarySidewalk) <= 1e-9);
  assert.ok(overlapX([span.minX, span.maxX], siblingSidewalk) <= 1e-9);
});

test("interior doorway and window trim keeps non-coplanar clearance from wall planes", () => {
  const doorW = 1.45;
  const doorH = 2.35;
  const windowW = 1.35;
  const windowSill = 1.02;
  const trim = resolveInteriorTrimClearances({ doorW, doorH, windowW, windowSill });
  const minClearance = 0.009;
  assert.ok(INTERIOR_TRIM_CLEARANCE >= minClearance);

  // Jamb inner face clears the flanking full-height wall strips at x = +/-doorW/2.
  const jambInnerX = trim.jamb.centerX - trim.jamb.width * 0.5;
  assert.ok(jambInnerX - doorW * 0.5 >= minClearance);

  // Jamb bottom clears the floor at y = 0; jamb top clears the header bottom.
  const jambBottom = trim.jamb.centerY - trim.jamb.height * 0.5;
  const jambTop = trim.jamb.centerY + trim.jamb.height * 0.5;
  assert.ok(jambBottom >= minClearance);

  // Header bottom clears the wall-above-door bottom at y = doorH and jamb tops.
  const headerBottom = trim.header.centerY - trim.header.height * 0.5;
  assert.ok(headerBottom - doorH >= minClearance);
  assert.ok(headerBottom - jambTop >= minClearance);

  // Window hBar side faces clear the wall strips at x = wx +/- windowW/2.
  assert.ok(windowW * 0.5 - trim.hBar.width * 0.5 >= minClearance);

  // Window sill top clears the wall-below-window top at y = windowSill.
  const sillTop = trim.sill.centerY + trim.sill.height * 0.5;
  assert.ok(windowSill - sillTop >= minClearance);
});
