#!/usr/bin/env node
/**
 * Pure-Node world collision, sidewalk grounding, walker simulation (>=60s),
 * building AABB, and alley seam checker for Brooklyn (Atlantic Ave & Greenpoint).
 * Imports the single-source-of-truth character placement specs from
 * public/src/three/brooklyn-cast-glb.js (zero duplicated coordinates).
 *
 * Usage:
 *   node tools/check-world-collisions.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  BENCH_MODEL_RAW_SEAT_TOP_Y,
  BENCH_MODEL_SCALE,
  BROOKLYN_FAMILY_TRIO_OBSTACLE,
  BROOKLYN_GLB_CAST_SPECS,
  BROOKLYN_GLB_SKIP_PROCEDURAL_IDS,
  BROOKLYN_VINYL_CRATE_OBSTACLE,
  computeBenchSeatSurfaceY,
  createOldManCrossingState,
  stepOldManCrossingState
} from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-cast-glb.js";
import {
  PEDESTRIAN_STEER_DEFAULTS,
  collectSidewalkObstacles,
  createGlbPedestrianSteerer,
  stepGlbPedestrianSteerer
} from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-glb-pedestrian.js";
import {
  ALLEY_WALL_CLEARANCE,
  ALLEY_WALL_DEPTH,
  PARALLEL_ALLEY,
  PARALLEL_STREET_OFFSET_X,
  resolveAlleyFloorSpanX,
  resolveAlleyWallCenters,
  resolveAlleyWallSpanX
} from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-parallel-block.js";
import { BROOKLYN_FACADE_OFFSETS } from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-architecture.js";
import { getBrooklynPropColliders } from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-props-glb.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ATLANTIC_PATH = path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json");
const GREENPOINT_PATH = path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/greenpoint.json");

function aabbOverlap2D(a, b, pad = 0) {
  return (
    Math.abs(a.x - b.x) < a.halfX + b.halfX - pad &&
    Math.abs(a.z - b.z) < a.halfZ + b.halfZ - pad
  );
}

function buildingAabb(b, offsetX = 0) {
  const [cx, cz] = b.position;
  const [bw, bh, bd] = b.size;
  return {
    id: b.id,
    side: b.side,
    minX: cx + offsetX - bw * 0.5,
    maxX: cx + offsetX + bw * 0.5,
    minY: 0,
    maxY: bh,
    minZ: cz - bd * 0.5,
    maxZ: cz + bd * 0.5,
    cz,
    bd,
    bw
  };
}

function aabbOverlap3D(a, b, eps = 1e-6) {
  return (
    a.minX < b.maxX - eps && a.maxX > b.minX + eps &&
    a.minY < b.maxY - eps && a.maxY > b.minY + eps &&
    a.minZ < b.maxZ - eps && a.maxZ > b.minZ + eps
  );
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function checkBuildingsAndAlley(atlantic, greenpoint, violations) {
  const atlanticBoxes = (atlantic.buildings || []).map(b => buildingAabb(b, 0));
  const greenpointBoxes = (greenpoint.buildings || []).map(b => buildingAabb(b, PARALLEL_STREET_OFFSET_X));
  const allBoxes = [...atlanticBoxes, ...greenpointBoxes];

  for (let i = 0; i < allBoxes.length; i += 1) {
    for (let j = i + 1; j < allBoxes.length; j += 1) {
      if (aabbOverlap3D(allBoxes[i], allBoxes[j])) {
        violations.push(`Building AABB overlap: ${allBoxes[i].id} <-> ${allBoxes[j].id}`);
      }
    }
  }

  // Alley wall Z clearance vs flanking building side walls.
  const [northZ, southZ] = resolveAlleyWallCenters();
  const halfD = ALLEY_WALL_DEPTH * 0.5;
  const northInnerZ = northZ + halfD;
  const southInnerZ = southZ - halfD;
  if (northInnerZ - PARALLEL_ALLEY.wallZNorth < ALLEY_WALL_CLEARANCE - 1e-6) {
    violations.push(`Alley north wall inner face lacks clearance (${northInnerZ} vs ${PARALLEL_ALLEY.wallZNorth})`);
  }
  if (PARALLEL_ALLEY.wallZSouth - southInnerZ < ALLEY_WALL_CLEARANCE - 1e-6) {
    violations.push(`Alley south wall inner face lacks clearance (${southInnerZ} vs ${PARALLEL_ALLEY.wallZSouth})`);
  }

  // Alley wall & coping X span clearance vs Atlantic east / Greenpoint west facades & plinths.
  const wallSpan = resolveAlleyWallSpanX(PARALLEL_STREET_OFFSET_X);
  for (const b of allBoxes) {
    if (Math.abs(b.maxZ - 0) > 0.5 && Math.abs(b.minZ - 0) > 0.5 && Math.abs(b.maxZ - (-2)) > 0.5 && Math.abs(b.minZ - (-2)) > 0.5) {
      continue;
    }
    const dir = b.side === "left" ? 1 : -1;
    const faceX = dir > 0 ? b.maxX : b.minX;
    const plinthEdgeX = faceX + dir * (BROOKLYN_FACADE_OFFSETS.plinth + 0.06);
    if (Math.abs(faceX - 6.5) < 0.01) {
      if (wallSpan.minX <= Math.max(faceX, plinthEdgeX) + 0.009) {
        violations.push(`Alley west end (${wallSpan.minX}) touches/overlaps ${b.id} facade/plinth (${faceX}/${plinthEdgeX})`);
      }
    } else if (Math.abs(faceX - (PARALLEL_STREET_OFFSET_X - 6.5)) < 0.01) {
      if (wallSpan.maxX >= Math.min(faceX, plinthEdgeX) - 0.009) {
        violations.push(`Alley east end (${wallSpan.maxX}) touches/overlaps ${b.id} facade/plinth (${faceX}/${plinthEdgeX})`);
      }
    }
  }

  // Alley floor non-overlap with sidewalks.
  const floorSpan = resolveAlleyFloorSpanX(PARALLEL_STREET_OFFSET_X);
  const atlanticEastOuter = (atlantic.street.width * 0.5) + Math.max(atlantic.street.sidewalkWidth || 1, 1.35);
  const greenpointWestOuter = PARALLEL_STREET_OFFSET_X - (greenpoint.street.width * 0.5) - Math.max(greenpoint.street.sidewalkWidth || 1, 1.35);
  if (floorSpan.minX < atlanticEastOuter - 1e-6) {
    violations.push(`Alley floor minX ${floorSpan.minX} overlaps Atlantic east sidewalk outer edge ${atlanticEastOuter}`);
  }
  if (floorSpan.maxX > greenpointWestOuter + 1e-6) {
    violations.push(`Alley floor maxX ${floorSpan.maxX} overlaps Greenpoint west sidewalk outer edge ${greenpointWestOuter}`);
  }
}

export function evaluateWorldCollisions({
  atlantic = JSON.parse(fs.readFileSync(ATLANTIC_PATH, "utf8")),
  greenpoint = JSON.parse(fs.readFileSync(GREENPOINT_PATH, "utf8")),
  specs = BROOKLYN_GLB_CAST_SPECS,
  simSeconds = 65
} = {}) {
  const violations = [];
  const warnings = [];
  const skipIds = new Set(BROOKLYN_GLB_SKIP_PROCEDURAL_IDS);
  const roadHalf = (atlantic.street?.width || 11) * 0.5;
  const facadeAbsX = roadHalf + (atlantic.street?.sidewalkWidth || 1);
  const sidewalkY = 0.18;
  const seatSurfaceY = computeBenchSeatSurfaceY(sidewalkY);

  checkBuildingsAndAlley(atlantic, greenpoint, violations);

  // Build static obstacle list (excluding skipped procedural IDs).
  const baseObs = collectSidewalkObstacles(atlantic, { excludeIds: skipIds });
  const benches = (atlantic.streetFurniture || []).filter(item => item.type === "bench");
  const benchesById = new Map(benches.map(b => [b.id, b]));
  const doorways = (atlantic.homes || []).map(h => ({
    id: h.id,
    x: h.entryPlaneX,
    z: h.doorCenterZ,
    halfX: 0.35,
    halfZ: (h.doorwayWidth || 1.45) * 0.5
  }));

  const outdoorSpecs = specs.filter(s => !s.indoor);
  const staticOutdoorSpecs = outdoorSpecs.filter(s => s.static);
  const seatedBenchesUsed = new Set();

  // Check indoor clerk placement.
  const clerk = specs.find(s => s.label === "clerk_pharmacy");
  if (!clerk) {
    violations.push("Missing clerk_pharmacy spec.");
  } else {
    if (Math.abs((clerk.worldY ?? 0) - 0.19) > 1e-6) {
      violations.push(`clerk_pharmacy worldY must be 0.19, got ${clerk.worldY}`);
    }
    const pharm = (atlantic.buildings || []).find(b => b.id === "corner-pharmacy");
    if (pharm) {
      const box = buildingAabb(pharm);
      if (clerk.worldX < box.minX || clerk.worldX > box.maxX || clerk.worldZ < box.minZ || clerk.worldZ > box.maxZ) {
        violations.push(`clerk_pharmacy (${clerk.worldX}, ${clerk.worldZ}) is outside corner-pharmacy bounds`);
      }
    }
  }

  // Check static & seated outdoor characters against sidewalk bounds, furniture, doors, props, and each other.
  const extraWorldProps = [
    BROOKLYN_FAMILY_TRIO_OBSTACLE,
    BROOKLYN_VINYL_CRATE_OBSTACLE,
    ...getBrooklynPropColliders({ parallelOffsetX: PARALLEL_STREET_OFFSET_X, includeAlley: true })
  ];
  for (const spec of staticOutdoorSpecs) {
    const r = 0.18;
    const fp = { x: spec.worldX, z: spec.worldZ, halfX: r, halfZ: r };
    const absX = Math.abs(spec.worldX);

    if (spec.seated) {
      const bench = benchesById.get(spec.benchId);
      if (!bench) {
        violations.push(`${spec.label} assigned missing bench "${spec.benchId}"`);
        continue;
      }
      if (seatedBenchesUsed.has(spec.benchId)) {
        violations.push(`${spec.label} shares bench "${spec.benchId}" with another seated NPC`);
      }
      seatedBenchesUsed.add(spec.benchId);
      const seatOffset = Math.hypot(spec.worldX - bench.position[0], spec.worldZ - bench.position[2]);
      if (seatOffset > 0.45) {
        violations.push(`${spec.label} is too far (${seatOffset.toFixed(3)}m) from bench ${spec.benchId}`);
      }
      if (spec.hasCoffeeCup && Array.isArray(spec.coffeeCupOffset)) {
        const expectedCupY = BENCH_MODEL_RAW_SEAT_TOP_Y * BENCH_MODEL_SCALE;
        if (Math.abs(spec.coffeeCupOffset[1] - expectedCupY) > 0.005) {
          violations.push(`${spec.label} coffee cup Y offset ${spec.coffeeCupOffset[1]} != bench slat ${expectedCupY.toFixed(4)}`);
        }
      }
    } else {
      if (absX < roadHalf + 0.18 - 1e-6 || absX > facadeAbsX - 0.18 + 1e-6) {
        violations.push(`${spec.label} X=${spec.worldX} outside safe sidewalk [${roadHalf + 0.18}, ${facadeAbsX - 0.18}]`);
      }
      for (const door of doorways) {
        if (aabbOverlap2D(fp, door, 0.01)) {
          violations.push(`${spec.label} blocks doorway ${door.id} at (${door.x}, ${door.z})`);
        }
      }
    }

    for (const ob of baseObs.items) {
      if (spec.seated && ob.kind === "bench") {
        const bench = benchesById.get(spec.benchId);
        if (bench && Math.abs(ob.x - bench.position[0]) < 0.05 && Math.abs(ob.z - bench.position[2]) < 0.05) {
          continue; // Exempt own assigned bench.
        }
      }
      if (aabbOverlap2D(fp, ob, 0.02)) {
        violations.push(`${spec.label} (${spec.worldX}, ${spec.worldZ}) overlaps ${ob.kind}${ob.id ? `:${ob.id}` : ""} at (${ob.x}, ${ob.z})`);
      }
    }

    for (const extra of extraWorldProps) {
      if (aabbOverlap2D(fp, extra, 0.01)) {
        violations.push(`${spec.label} (${spec.worldX}, ${spec.worldZ}) overlaps ${extra.kind} at (${extra.x}, ${extra.z})`);
      }
    }
  }

  // Pairwise static character separation.
  for (let i = 0; i < staticOutdoorSpecs.length; i += 1) {
    for (let j = i + 1; j < staticOutdoorSpecs.length; j += 1) {
      const a = staticOutdoorSpecs[i];
      const b = staticOutdoorSpecs[j];
      const dist = Math.hypot(a.worldX - b.worldX, a.worldZ - b.worldZ);
      if (dist < 0.5) {
        violations.push(`Characters too close: ${a.label} <-> ${b.label} (${dist.toFixed(3)}m)`);
      }
    }
  }

  // Walk simulation (>=60s) for longitudinal sidewalk walkers (separate from crosswalk walker).
  const walkerSpecs = outdoorSpecs.filter(s => !s.static && !s.crossingRoute);
  const crossingSpecs = outdoorSpecs.filter(s => !s.static && s.crossingRoute);
  const fullObs = collectSidewalkObstacles(atlantic, {
    excludeIds: skipIds,
    extraObstacles: [
      ...extraWorldProps,
      ...staticOutdoorSpecs
        .filter(s => !s.seated)
        .map(s => ({
          kind: "glb-static-npc",
          id: s.label,
          x: s.worldX,
          z: s.worldZ,
          halfX: 0.22,
          halfZ: 0.22,
          radius: 0.24
        }))
    ]
  });

  const walkers = walkerSpecs.map(spec => ({
    spec,
    steerer: createGlbPedestrianSteerer({
      id: spec.label,
      side: spec.side,
      startX: spec.worldX,
      startZ: spec.worldZ,
      corridorMinZ: spec.corridorMinZ,
      corridorMaxZ: spec.corridorMaxZ,
      initialDirection: spec.initialDirection,
      speed: spec.speed,
      config: Number.isFinite(spec.pedRadius) ? { pedRadius: spec.pedRadius } : null,
      obstacles: fullObs
    }),
    prevYaw: 0,
    prevDir: spec.initialDirection,
    turnNeg: false,
    turnPos: false,
    minAbsX: Infinity,
    maxAbsX: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
    stallFrames: 0,
    maxYawRate: 0,
    totalDist: 0
  }));
  for (const w of walkers) w.prevYaw = w.steerer.yaw;

  const dt = 1 / 30;
  const totalSteps = Math.ceil(simSeconds / dt);
  const maxYawRateLimit = PEDESTRIAN_STEER_DEFAULTS.maxYawRate + 1e-3;
  const dynamicScratch = [];

  for (let stepIdx = 0; stepIdx < totalSteps; stepIdx += 1) {
    for (const w of walkers) {
      dynamicScratch.length = 0;
      for (const other of walkers) {
        if (other === w) continue;
        dynamicScratch.push({
          kind: "pedestrian",
          id: other.spec.label,
          x: other.steerer.x,
          z: other.steerer.z,
          halfX: other.steerer.cfg.pedRadius,
          halfZ: other.steerer.cfg.pedRadius,
          radius: other.steerer.cfg.pedRadius + 0.04
        });
      }
      const res = stepGlbPedestrianSteerer(w.steerer, dt, { dynamicObstacles: dynamicScratch });
      const absX = Math.abs(res.x);
      w.minAbsX = Math.min(w.minAbsX, absX);
      w.maxAbsX = Math.max(w.maxAbsX, absX);
      w.minZ = Math.min(w.minZ, res.z);
      w.maxZ = Math.max(w.maxZ, res.z);
      w.totalDist += res.moved;

      if (absX < roadHalf + 0.12 - 1e-3) {
        violations.push(`${w.spec.label} step ${stepIdx} stepped toward/into road: |x|=${absX.toFixed(4)} < ${(roadHalf + 0.12).toFixed(2)}`);
      }
      if (absX > facadeAbsX - 1e-3) {
        violations.push(`${w.spec.label} step ${stepIdx} clipped building facade: |x|=${absX.toFixed(4)} > ${facadeAbsX}`);
      }

      const yawRate = Math.abs(angleDiff(res.yaw, w.prevYaw)) / dt;
      if (yawRate > w.maxYawRate) w.maxYawRate = yawRate;
      if (yawRate > maxYawRateLimit) {
        violations.push(`${w.spec.label} step ${stepIdx} yaw snapped: ${yawRate.toFixed(3)} rad/s > ${maxYawRateLimit}`);
      }
      if (res.moved < 1e-4) w.stallFrames += 1;
      else w.stallFrames = 0;
      if (w.stallFrames >= 15) {
        violations.push(`${w.spec.label} stalled for >=0.5s at (${res.x.toFixed(2)}, ${res.z.toFixed(2)})`);
        w.stallFrames = 0;
      }

      const r = w.steerer.cfg.pedRadius;
      for (const ob of fullObs.items) {
        if (ob.x * w.steerer.side < 0) continue;
        const dx = Math.abs(res.x - ob.x);
        const dz = Math.abs(res.z - ob.z);
        if (dx < ob.halfX + r - 0.02 && dz < ob.halfZ + r - 0.02) {
          violations.push(`${w.spec.label} step ${stepIdx} clipped ${ob.kind}${ob.id ? `:${ob.id}` : ""} at (${ob.x.toFixed(2)}, ${ob.z.toFixed(2)})`);
        }
      }

      if (res.direction !== w.prevDir) {
        if (w.prevDir < 0) w.turnNeg = true;
        else w.turnPos = true;
        w.prevDir = res.direction;
      }
      w.prevYaw = res.yaw;
    }
  }

  for (const w of walkers) {
    if (w.totalDist < w.spec.speed * simSeconds * 0.45) {
      violations.push(`${w.spec.label} traveled too little in ${simSeconds}s: ${w.totalDist.toFixed(2)}m`);
    }
    if (!w.turnNeg || !w.turnPos) {
      warnings.push(`${w.spec.label} turnNeg=${w.turnNeg} turnPos=${w.turnPos} in ${simSeconds}s`);
    }
  }

  // Simulate crosswalk walkers (e.g. old_man_walker back-and-forth without cane).
  const crossingReports = [];
  for (const cSpec of crossingSpecs) {
    const cs = createOldManCrossingState(cSpec.crossingRoute);
    let prevYaw = cs.yaw;
    let prevDir = cs.direction;
    let crossCount = 0;
    let maxYawRate = 0;
    let totalDist = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    for (let stepIdx = 0; stepIdx < totalSteps; stepIdx += 1) {
      const res = stepOldManCrossingState(cs, dt, { traffic: null, reducedMotion: false });
      minX = Math.min(minX, res.x);
      maxX = Math.max(maxX, res.x);
      totalDist += res.moved;
      const yawRate = Math.abs(angleDiff(res.yaw, prevYaw)) / dt;
      if (yawRate > maxYawRate) maxYawRate = yawRate;
      if (yawRate > cSpec.crossingRoute.maxYawRate + 1e-3) {
        violations.push(`${cSpec.label} crosswalk yaw snapped: ${yawRate.toFixed(3)} rad/s`);
      }
      if (res.direction !== prevDir) {
        crossCount += 1;
        prevDir = res.direction;
      }
      prevYaw = res.yaw;
    }
    // Check curb endpoints clear street furniture.
    for (const endX of [cSpec.crossingRoute.nearX, cSpec.crossingRoute.farX]) {
      const fp = { x: endX, z: cSpec.crossingRoute.crosswalkZ, halfX: 0.22, halfZ: 0.22 };
      for (const ob of baseObs.items) {
        if (ob.kind === "tree-pit" || ob.kind === "hydrant" || ob.kind === "bench" || ob.kind === "newsstand") {
          if (aabbOverlap2D(fp, ob, 0.02)) {
            violations.push(`${cSpec.label} curb wait (${endX}, ${cSpec.crossingRoute.crosswalkZ}) overlaps ${ob.kind} at (${ob.x}, ${ob.z})`);
          }
        }
      }
    }
    if (crossCount < 2) {
      violations.push(`${cSpec.label} completed fewer than 2 crossings in ${simSeconds}s (${crossCount})`);
    }
    crossingReports.push({
      label: cSpec.label,
      minX: +minX.toFixed(3),
      maxX: +maxX.toFixed(3),
      z: cSpec.crossingRoute.crosswalkZ,
      totalDist: +totalDist.toFixed(2),
      maxYawRate: +maxYawRate.toFixed(3),
      crossings: crossCount
    });
  }

  return {
    ok: violations.length === 0,
    simSeconds,
    seatSurfaceY,
    characterCount: specs.length,
    walkerCount: walkers.length + crossingReports.length,
    crossingReports,
    walkerReports: walkers.map(w => ({
      label: w.spec.label,
      minAbsX: +w.minAbsX.toFixed(3),
      maxAbsX: +w.maxAbsX.toFixed(3),
      minZ: +w.minZ.toFixed(3),
      maxZ: +w.maxZ.toFixed(3),
      totalDist: +w.totalDist.toFixed(2),
      maxYawRate: +w.maxYawRate.toFixed(3),
      turnNeg: w.turnNeg,
      turnPos: w.turnPos
    })),
    warnings,
    violations
  };
}

function main() {
  const report = evaluateWorldCollisions({ simSeconds: 65 });
  console.log(`World Collision Check — ${report.characterCount} GLB characters, ${report.walkerCount} walkers (${report.simSeconds}s @ 30Hz)`);
  console.log(`Bench seat surface Y: ${report.seatSurfaceY.toFixed(4)}m`);
  for (const wr of report.walkerReports) {
    console.log(
      `  walker ${wr.label}: |x|=[${wr.minAbsX}..${wr.maxAbsX}] z=[${wr.minZ}..${wr.maxZ}] ` +
      `dist=${wr.totalDist}m maxYawRate=${wr.maxYawRate}rad/s turns=(${wr.turnNeg},${wr.turnPos})`
    );
  }
  for (const cr of report.crossingReports || []) {
    console.log(
      `  crosser ${cr.label}: x=[${cr.minX}..${cr.maxX}] z=${cr.z} ` +
      `dist=${cr.totalDist}m maxYawRate=${cr.maxYawRate}rad/s crossings=${cr.crossings}`
    );
  }
  for (const w of report.warnings) console.log(`  WARN: ${w}`);
  if (!report.ok) {
    for (const v of report.violations.slice(0, 30)) console.error(`  FAIL: ${v}`);
    if (report.violations.length > 30) {
      console.error(`  ... and ${report.violations.length - 30} more violations`);
    }
    process.exit(1);
  }
  console.log("PASS: zero world collisions, curb overhangs, stalls, or alley seam overlaps.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
