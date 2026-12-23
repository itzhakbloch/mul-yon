import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  ALLEY_WALL_CLEARANCE,
  ALLEY_WALL_DEPTH,
  PARALLEL_ALLEY,
  resolveAlleyWallCenters
} from "../public/src/three/brooklyn-parallel-block.js";

const atlantic = JSON.parse(
  readFileSync(new URL("../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json", import.meta.url), "utf8")
);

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
