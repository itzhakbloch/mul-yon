import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  ALLEY_WALL_CLEARANCE,
  ALLEY_WALL_DEPTH,
  PARALLEL_ALLEY,
  PARALLEL_STREET_OFFSET_X,
  resolveAlleyAirconMounts,
  resolveAlleyFloorSpanX,
  resolveAlleyWallCenters,
  resolveAlleyWallSpanX,
  scaleBoxGeometryUvToWorld
} from "../src/scene/brooklyn-parallel-block.js";
import {
  INTERIOR_TRIM_CLEARANCE,
  resolveInteriorTrimClearances
} from "../src/scene/brooklyn-architecture.js";
import { resolveAirconMountTransform, createBrooklynLocalModelPlacer } from "../src/scene/brooklyn-local-models.js";
import * as THREE from "../../../../vendor/three/build/three.module.js";

const atlantic = JSON.parse(
  readFileSync(new URL("../../../../../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json", import.meta.url), "utf8")
);
const greenpoint = JSON.parse(
  readFileSync(new URL("../../../../../public/worlds/era/1980s/nyc/brooklyn/greenpoint.json", import.meta.url), "utf8")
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

function readGlbJson(path) {
  const bytes = readFileSync(new URL(path, import.meta.url));
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLen = dv.getUint32(12, true);
  return JSON.parse(bytes.toString("utf8", 20, 20 + jsonLen));
}

function measureAcNormalizedSize() {
  const json = readGlbJson("../../../../../public/worlds/packages/brooklyn-1984/assets/models/exterior_aircon_unit.glb");
  const pos = (json.accessors || []).find((a) => a.type === "VEC3" && Array.isArray(a.min) && Array.isArray(a.max));
  assert.ok(pos, "exterior_aircon_unit.glb must expose a POSITION accessor with min/max");
  const raw = [pos.max[0] - pos.min[0], pos.max[1] - pos.min[1], pos.max[2] - pos.min[2]];
  const targetHeight = 0.58; // BROOKLYN_LOCAL_MODELS aircon targetHeight
  const scale = targetHeight / raw[1];
  return { raw, scale, size: raw.map((v) => v * scale), targetHeight };
}

function buildingAabb(building) {
  const [x, z] = building.position;
  const [w, h, d] = building.size;
  return { id: building.id, minX: x - w / 2, maxX: x + w / 2, minY: 0, maxY: h, minZ: z - d / 2, maxZ: z + d / 2 };
}

function aabbOverlaps(a, b) {
  return a.minX < b.maxX && a.maxX > b.minX
    && a.minY < b.maxY && a.maxY > b.minY
    && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

test("alley AC mounts sit flush on exterior brick faces with no building/interior penetration", () => {
  const { size } = measureAcNormalizedSize();
  const [width, height, depth] = size;
  assert.ok(Math.abs(height - 0.58) < 1e-6, "normalized AC height should match targetHeight 0.58m");
  assert.ok(width > 0.5 && width < 1.0, `unexpected AC width ${width}`);
  assert.ok(depth > 0.2 && depth < 0.6, `unexpected AC depth ${depth}`);

  const mounts = resolveAlleyAirconMounts();
  assert.equal(mounts.length, 3);

  const buildings = [...atlantic.buildings, ...greenpoint.buildings.map((b) => ({
    ...b,
    id: `sibling-${b.id}`,
    position: [b.position[0] + PARALLEL_STREET_OFFSET_X, b.position[1]]
  }))].map(buildingAabb);

  const [northCenter, southCenter] = resolveAlleyWallCenters();
  const northInnerFaceZ = northCenter + ALLEY_WALL_DEPTH * 0.5; // +Z face faces alley
  const southInnerFaceZ = southCenter - ALLEY_WALL_DEPTH * 0.5; // -Z face faces alley

  const sconcesX = [8.6, 13.0, 17.4];

  for (const mount of mounts) {
    const t = resolveAirconMountTransform(mount, depth, mount.clearance);
    const halfW = width * 0.5;
    const box = {
      id: mount.id,
      minX: t.x - halfW,
      maxX: t.x + halfW,
      minY: t.y,
      maxY: t.y + height,
      minZ: Math.min(t.backFaceZ, t.frontFaceZ),
      maxZ: Math.max(t.backFaceZ, t.frontFaceZ)
    };

    // Back face is outside the wall surface (in the alley direction) with
    // non-penetrating clearance; never behind the brick face into a building.
    if (t.facing === 1) {
      assert.ok(Math.abs(t.wallZ - northInnerFaceZ) < 1e-6, `${mount.id} should target north inner brick face`);
      assert.ok(t.backFaceZ >= northInnerFaceZ + 0.005 - 1e-9, `${mount.id} back face must not penetrate north wall`);
      assert.ok(t.backFaceZ <= northInnerFaceZ + 0.02, `${mount.id} back face should sit flush (small clearance only)`);
      assert.ok(t.frontFaceZ > t.backFaceZ, `${mount.id} must protrude into alley (+Z)`);
    } else {
      assert.ok(Math.abs(t.wallZ - southInnerFaceZ) < 1e-6, `${mount.id} should target south inner brick face`);
      assert.ok(t.backFaceZ <= southInnerFaceZ - 0.005 + 1e-9, `${mount.id} back face must not penetrate south wall`);
      assert.ok(t.backFaceZ >= southInnerFaceZ - 0.02, `${mount.id} back face should sit flush (small clearance only)`);
      assert.ok(t.frontFaceZ < t.backFaceZ, `${mount.id} must protrude into alley (-Z)`);
    }

    // Fully inside alley corridor volume (no building interior / ceiling overlap).
    assert.ok(box.minZ >= PARALLEL_ALLEY.wallZNorth - 1e-9, `${mount.id} must not cross north building mass plane`);
    assert.ok(box.maxZ <= PARALLEL_ALLEY.wallZSouth + 1e-9, `${mount.id} must not cross south building mass plane`);
    assert.ok(box.minY >= 0.5, `${mount.id} should be wall-mounted above ground`);
    assert.ok(box.maxY <= 3.2, `${mount.id} must not hang through a ceiling/upper interior band`);

    // No overlap with any building footprint/interior volume.
    for (const b of buildings) {
      assert.ok(!aabbOverlaps(box, b), `${mount.id} overlaps building/interior volume ${b.id}`);
    }

    // Full bracket footprint must sit on solid building-backed wall spans
    // (Atlantic Ave buildings back x 6.5..12.5, Greenpoint backs 13.5..19.5).
    const backedByAtlantic = box.minX >= 6.5 - 1e-9 && box.maxX <= 12.5 + 1e-9;
    const backedByGreenpoint = box.minX >= 13.5 - 1e-9 && box.maxX <= 19.5 + 1e-9;
    assert.ok(backedByAtlantic || backedByGreenpoint, `${mount.id} lacks solid building backing behind full bracket`);

    // Clear of north-wall sconces and within solid alley wall span.
    assert.ok(box.minX >= PARALLEL_ALLEY.minX + 0.2, `${mount.id} too close to alley west end`);
    assert.ok(box.maxX <= PARALLEL_ALLEY.maxX - 0.2, `${mount.id} too close to alley east end`);
    for (const sx of sconcesX) {
      const sconceBox = { minX: sx - 0.12, maxX: sx + 0.12, minY: 2.3, maxY: 2.8, minZ: -2.2, maxZ: -1.7 };
      assert.ok(!aabbOverlaps(box, sconceBox), `${mount.id} overlaps sconce at x=${sx}`);
    }
  }
});

test("alley brick wall end faces keep the same world UV scale as broad faces", () => {
  function mockBoxGeometryUv() {
    const arr = new Float32Array(6 * 4 * 2);
    for (let f = 0; f < 6; f++) {
      const i = f * 8;
      arr[i + 0] = 0; arr[i + 1] = 1;
      arr[i + 2] = 0; arr[i + 3] = 0;
      arr[i + 4] = 1; arr[i + 5] = 0;
      arr[i + 6] = 1; arr[i + 7] = 1;
    }
    const attr = {
      itemSize: 2,
      getX: (idx) => arr[idx * 2],
      getY: (idx) => arr[idx * 2 + 1],
      setX: (idx, v) => { arr[idx * 2] = v; },
      setY: (idx, v) => { arr[idx * 2 + 1] = v; },
      needsUpdate: false
    };
    return { getAttribute: (name) => (name === "uv" ? attr : null), _uv: arr, _attr: attr };
  }

  const wallSpan = resolveAlleyWallSpanX(PARALLEL_STREET_OFFSET_X);
  const width = wallSpan.width; // inset alley wall span (12.90m)
  const height = 11.2;
  const depth = ALLEY_WALL_DEPTH;
  const geo = mockBoxGeometryUv();
  scaleBoxGeometryUvToWorld(geo, width, height, depth);

  const uv = geo._uv;
  const readFace = (face) => {
    const base = face * 8;
    return {
      u0: uv[base + 0], v0: uv[base + 1],
      u1: uv[base + 2], v1: uv[base + 3],
      u2: uv[base + 4], v2: uv[base + 5],
      u3: uv[base + 6], v3: uv[base + 7]
    };
  };

  // Front/back (+Z/-Z) are reference faces: full 0..1 range.
  for (const face of [4, 5]) {
    const f = readFace(face);
    assert.ok(Math.abs(f.u2 - 1) < 1e-6, `face ${face} U should keep 1.0`);
    assert.ok(Math.abs(f.v0 - 1) < 1e-6, `face ${face} V should keep 1.0`);
  }

  // End caps (+X/-X) are only 0.24m wide but 11.2m tall, so U must shrink to
  // depth/width while V stays 1.0. This keeps brick scale identical to the long face.
  const expectedEndU = depth / width;
  for (const face of [0, 1]) {
    const f = readFace(face);
    assert.ok(Math.abs(f.u2 - expectedEndU) < 1e-6, `face ${face} U should match world depth/width (${expectedEndU})`);
    assert.ok(Math.abs(f.v0 - 1) < 1e-6, `face ${face} V should keep full height scale`);
  }
  assert.ok(expectedEndU < 0.03, "end-cap UV width should be a small fraction (no stretched strip)");

  // Top/bottom (+Y/-Y) are width x depth, so V shrinks to depth/height.
  const expectedTopV = depth / height;
  for (const face of [2, 3]) {
    const f = readFace(face);
    assert.ok(Math.abs(f.u2 - 1) < 1e-6, `face ${face} U should keep full width scale`);
    assert.ok(Math.abs(f.v0 - expectedTopV) < 1e-6, `face ${face} V should match world depth/height`);
  }

  // World-space brick density must match even when the texture repeats non-uniformly.
  // Effective density = rawUVScale * repeat. Broad +Z face uses (1,1); end cap uses (depth/width,1).
  const repeat = [4, 2.5];
  const broadU = 1 * repeat[0];
  const broadV = 1 * repeat[1];
  const capU = expectedEndU * repeat[0];
  const capV = 1 * repeat[1];
  assert.ok(Math.abs((capU / broadU) - (depth / width)) < 1e-9, "end cap U density stays proportional to world width");
  assert.ok(Math.abs(capV - broadV) < 1e-9, "end cap V density matches broad face height density");
});

test("alley AC units mount under the alley group hidden in interior mode and restore on exit", () => {
  const adapterSrc = [
    "brooklyn-scene-adapter.js",
    "brooklyn-scene-world.js",
    "brooklyn-scene-cast.js",
    "brooklyn-scene-subsystems.js",
    "brooklyn-scene-qa.js"
  ].map(file => readFileSync(new URL(`../../../../../public/worlds/packages/brooklyn-1984/src/scene/${file}`, import.meta.url), "utf8")).join("\n");
  const localModelsSrc = readFileSync(new URL("../../../../../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-local-models.js", import.meta.url), "utf8");
  const runtimeSrc = readFileSync(new URL("../../../../../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-runtime.js", import.meta.url), "utf8");
  const parallelBlockSrc = readFileSync(new URL("../../../../../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-parallel-block.js", import.meta.url), "utf8");

  // Adapter wires ACs to the alley group (identity transform, hidden with alley walls) instead of exteriorGroup.
  assert.match(adapterSrc, /const\s+alleyAirconParent\s*=\s*parallelBlock\?\.alley\?\.group\s*\|\|\s*exteriorGroup/);
  assert.match(adapterSrc, /airconParent:\s*alleyAirconParent/);
  // The main street prop parent stays exteriorGroup.
  assert.match(adapterSrc, /localModels\.place\(\{[\s\S]*?parent:\s*exteriorGroup,[\s\S]*?airconParent:\s*alleyAirconParent/);

  // Local model placer honors an explicit aircon parent.
  assert.match(localModelsSrc, /airconParent\s*=\s*null/);
  assert.match(localModelsSrc, /parent:\s*airconParent\s*\|\|\s*parent,\s*mounts:/);

  // Runtime hides the alley group on enterHome and restores it on exitHome, so alley-mounted ACs follow.
  assert.match(runtimeSrc, /hideStreetGroup\(parallelBlock\?\.alley\?\.group\);/);
  assert.match(runtimeSrc, /function restoreStreetGroups\(\)\s*\{[\s\S]*?for\s*\(const group of hiddenStreetGroups\)\s*group\.visible = true;/);

  // Alley group is at identity world transform (coordinate parity for world-space mounts).
  assert.match(parallelBlockSrc, /const group = new THREE\.Group\(\);/);
  assert.doesNotMatch(parallelBlockSrc, /group\.position\.set\(/);

  // Behavioral lifecycle simulation: AC wrappers are children of the alley group.
  // enterHome hides the alley group (runtime.hideStreetGroup), exitHome restores it.
  const exteriorGroup = new THREE.Group();
  exteriorGroup.visible = true;
  const alleyGroup = new THREE.Group();
  alleyGroup.name = "parallel-walkable-alley";
  exteriorGroup.add(alleyGroup);

  // Simulate placed AC wrappers (as placeAircons would add to airconParent).
  const mounts = resolveAlleyAirconMounts();
  for (const mount of mounts) {
    const wrapper = new THREE.Group();
    wrapper.name = "brooklyn-exterior-aircon-unit";
    wrapper.position.set(mount.x, mount.y, mount.wallZ);
    alleyGroup.add(wrapper);
  }
  assert.equal(alleyGroup.children.length, 3);
  assert.equal(exteriorGroup.children.filter(c => c.name === "brooklyn-exterior-aircon-unit").length, 0);

  // enterHome: exterior stays visible but alley group is hidden (and so are ACs).
  const hiddenStreetGroups = [];
  const hideStreetGroup = (group) => {
    if (!group || group.visible === false) return;
    group.visible = false;
    hiddenStreetGroups.push(group);
  };
  hideStreetGroup(alleyGroup);
  assert.equal(exteriorGroup.visible, true, "exteriorGroup remains visible in interior mode");
  assert.equal(alleyGroup.visible, false, "alley group hidden in interior mode");
  assert.equal(alleyGroup.children.every(c => c.name === "brooklyn-exterior-aircon-unit"), true);

  // exitHome: restore street groups.
  for (const group of hiddenStreetGroups) group.visible = true;
  hiddenStreetGroups.length = 0;
  assert.equal(alleyGroup.visible, true, "alley group restored on exit");
  assert.equal(exteriorGroup.visible, true);
});

test("alley brick wall and coping X end caps clear marina-diner, needle-groove, and Greenpoint facades and plinths", () => {
  const span = resolveAlleyWallSpanX(PARALLEL_STREET_OFFSET_X);
  assert.ok(span.minX >= 6.5 + 0.04, `west end ${span.minX} must clear x=6.50 facade and plinth`);
  assert.ok(span.maxX <= PARALLEL_STREET_OFFSET_X - 6.5 - 0.04, `east end ${span.maxX} must clear Greenpoint west facade and plinth`);
  assert.ok(Math.abs(span.width - 12.9) < 1e-9);
  const parallelBlockSrc = readFileSync(new URL("../../../../../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-parallel-block.js", import.meta.url), "utf8");
  assert.doesNotMatch(parallelBlockSrc, /spanX\s*\+\s*0\.12/, "coping must not overhang past wall ends into flanking facades");
});
