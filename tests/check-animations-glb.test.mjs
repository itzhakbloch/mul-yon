import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as THREE from "../public/vendor/three/build/three.module.js";
import {
  BROOKLYN_ANIMATION_CLIPS,
  extractSkeletonRestPose,
  retargetClipToSkeleton
} from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-animation-library.js";
import {
  ANIM_LIB_FILE,
  CAFE_LIB_FILE,
  SEAM_BONES,
  splitTrackName,
  normalizeBoneKey,
  findQuaternionSignFlips,
  analyzeClipTracks,
  analyzeLoopSeam,
  analyzeBoneMismatches,
  analyzeRetargetedClip,
  evaluateStrict,
  runAnimationAudit
} from "../tools/check-animations-glb.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TOOL_PATH = path.join(REPO_ROOT, "tools", "check-animations-glb.mjs");

const EXPECTED_TARGETS = [
  "baby_stroller", "clerk_pharmacy", "elder_guard", "girl_kid", "man_smoker",
  "man_suit", "man_worker", "old_man_walker", "sleeper_man", "sleeper_woman", "woman_casual"
];
const EXPECTED_CAFE_CLIPS = [
  "seated_sip_coffee", "seated_read_paper", "standing_lean_cup", "barista_counter_idle"
];

let cachedAuditPromise = null;
function getRealAudit() {
  if (!cachedAuditPromise) cachedAuditPromise = runAnimationAudit();
  return cachedAuditPromise;
}

function negateQuat(q) {
  return new THREE.Quaternion(-q.x, -q.y, -q.z, -q.w);
}

function makeSyntheticRig(extraBoneNames) {
  const group = new THREE.Group();
  group.name = "armature";
  const rootBone = new THREE.Object3D();
  rootBone.name = "root";
  rootBone.position.set(0, 1, 0);
  group.add(rootBone);
  for (const name of extraBoneNames) {
    const bone = new THREE.Object3D();
    bone.name = name;
    bone.position.set(0, 0.1, 0);
    rootBone.add(bone);
  }
  group.updateMatrixWorld(true);
  return { group, rest: extractSkeletonRestPose(group) };
}

test("real assets: 42 clips retarget cleanly onto all 11 Brooklyn rigs and strict gate passes", { timeout: 180000 }, async () => {
  const audit = await getRealAudit();

  assert.equal(audit.libraries[ANIM_LIB_FILE].clipCount, 38);
  assert.equal(audit.libraries[CAFE_LIB_FILE].clipCount, 4);
  assert.equal(audit.clips.length, 42);
  assert.deepEqual(audit.targets.map(t => t.name).sort(), [...EXPECTED_TARGETS].sort());

  assert.equal(audit.libraryManifestCheck.matchesManifest, true);
  assert.deepEqual(audit.libraryManifestCheck.missingFromGlb, []);
  assert.deepEqual(audit.libraryManifestCheck.extraInGlb, []);
  assert.deepEqual(audit.libraryManifestCheck.cafeClipsInMainManifest, []);
  for (const name of EXPECTED_CAFE_CLIPS) {
    assert.equal(BROOKLYN_ANIMATION_CLIPS.includes(name), false, `${name} must not be in BROOKLYN_ANIMATION_CLIPS`);
  }

  assert.equal(audit.activeBindingRules.cafeActiveAnchorCount, 5);
  assert.deepEqual(audit.activeBindingRules.cafeSkippedAnchors, ["seat_3a"]);

  const EMBEDDED_CLERK_CLIPS = new Set(["standing_idle", "weight_shift", "bored", "relieved_sigh", "head_nod_yes", "acknowledging", "happy_hand_gesture"]);
  const EMBEDDED_MAN_WORKER_CLIPS = new Set(["walk_neutral", "standing_idle"]);
  const EMBEDDED_CLIPS_BY_TARGET = {
    clerk_pharmacy: EMBEDDED_CLERK_CLIPS,
    man_worker: EMBEDDED_MAN_WORKER_CLIPS
  };

  for (const c of audit.clips) {
    assert.equal(c.raw.nanValueCount, 0, `${c.name} raw NaN`);
    assert.equal(c.raw.infValueCount, 0, `${c.name} raw Inf`);
    assert.equal(c.raw.zeroLengthQuatCount, 0, `${c.name} raw zero-length quat`);
    assert.equal(c.raw.nonMonotonicTimeCount, 0, `${c.name} raw non-monotonic times`);

    assert.deepEqual(Object.keys(c.perTarget).sort(), [...EXPECTED_TARGETS].sort());
    for (const [targetName, p] of Object.entries(c.perTarget)) {
      const label = `${c.name} -> ${targetName}`;
      const isEmbeddedNative = p.bindingSource === "embedded";
      assert.equal(p.nanValueCount, 0, `${label} retargeted NaN`);
      assert.equal(p.infValueCount, 0, `${label} retargeted Inf`);
      assert.equal(p.zeroLengthQuatCount, 0, `${label} retargeted zero-length quat`);
      assert.equal(p.nonUnitQuatCount, 0, `${label} retargeted non-unit quat`);
      assert.equal(p.nonMonotonicTimeCount, 0, `${label} retargeted non-monotonic times`);
      assert.equal(p.signFlipCount, 0, `${label} retargeted hemisphere flips`);
      if (isEmbeddedNative) {
        assert.ok(p.retargetedTrackCount > 0, `${label} embedded track count`);
        assert.equal(Object.hasOwn(EMBEDDED_CLIPS_BY_TARGET, targetName), true, `${label} only known Character v2 rigs use embedded native clips`);
        assert.equal(EMBEDDED_CLIPS_BY_TARGET[targetName].has(c.name), true, `${label} embedded clip is an expected ${targetName} binding`);
      } else {
        assert.equal(p.retargetedTrackCount, 138, `${label} retargeted track count`);
      }
      assert.equal(p.mismatches.missingExpectedQuaternionTracks, 0, `${label} missing expected quat tracks`);
      assert.deepEqual(p.mismatches.missingInTarget, [], `${label} missingInTarget`);
      assert.deepEqual(p.mismatches.notInSourceRest, [], `${label} notInSourceRest`);
      // Embedded native clips may omit a root-position track; retargeted library clips must include it.
      if (!isEmbeddedNative) {
        assert.equal(p.mismatches.missingRootPositionTrack, false, `${label} missing root position`);
      }
      assert.equal(p.mismatches.unboundTrackCount, 0, `${label} unbound tracks`);
    }

    if (c.loopIntended && !c.nonLoopByDesign) {
      assert.equal(c.rawSeam.exceedsLoopThreshold, false, `${c.name} raw loop seam pop`);
      for (const [targetName, p] of Object.entries(c.perTarget)) {
        assert.equal(p.seam.exceedsLoopThreshold, false, `${c.name} -> ${targetName} retargeted loop seam pop`);
      }
    }
  }

  // Character v2 pilot rigs ship native embedded clips for their active bindings.
  // The audit must verify those embedded clips directly (bindingSource=embedded) instead of relying
  // on retargeted animations.glb clips for those targets.
  for (const [targetName, embeddedSet] of Object.entries(EMBEDDED_CLIPS_BY_TARGET)) {
    for (const clipName of embeddedSet) {
      const c = audit.clips.find((x) => x.name === clipName);
      assert.ok(c, `embedded ${targetName} clip ${clipName} present in audit`);
      assert.equal(c.perTarget[targetName]?.bindingSource, "embedded", `${clipName} ${targetName} source is embedded`);
      const others = Object.entries(c.perTarget).filter(([k]) => k !== targetName);
      for (const [otherName, p] of others) {
        const otherEmbedded = EMBEDDED_CLIPS_BY_TARGET[otherName]?.has(clipName) === true;
        if (otherEmbedded) {
          assert.equal(p.bindingSource, "embedded", `${clipName} -> ${otherName} embedded when expected`);
        } else {
          assert.notEqual(p.bindingSource, "embedded", `${clipName} -> ${otherName} remains retargeted`);
        }
      }
    }
  }

  const drinking = audit.clips.find(c => c.name === "drinking");
  assert.ok(drinking);
  assert.equal(drinking.duration, 10);
  assert.equal(drinking.raw.quaternionTrackCount, 137);
  assert.equal(drinking.raw.positionTrackCount, 1);
  assert.equal(drinking.raw.scaleTrackCount, 0);
  assert.equal(drinking.raw.quatKeysPerTrackMin, 121);
  assert.equal(drinking.raw.quatKeysPerTrackMax, 121);
  assert.ok(drinking.activeBindings.some(b => b.target === "woman_casual" && b.kind !== "fallback"));
  assert.ok(drinking.rawSeam.allQuatMaxSeamDeg < 0.01);
  for (const p of Object.values(drinking.perTarget)) {
    assert.ok(p.seam.allQuatMaxSeamDeg < 0.01, "drinking retargeted seam < 0.01 deg");
    assert.ok(p.seam.rootPosSeamM < 0.001, "drinking retargeted root pos seam < 1 mm");
  }

  for (const name of EXPECTED_CAFE_CLIPS) {
    const c = audit.clips.find(x => x.library === CAFE_LIB_FILE && x.name === name);
    assert.ok(c, `missing cafe clip ${name}`);
    assert.equal(c.rawSeam.allQuatMaxSeamDeg, 0, `${name} seam deg`);
    assert.equal(c.rawSeam.rootPosSeamM, 0, `${name} root seam m`);
    assert.ok(c.inventory.activePrimaryBindingCount > 0, `${name} should have active cafe primary binding`);
  }

  assert.equal(audit.unreferenced.notActivelyScheduledPrimaryCount, 22);
  assert.equal(audit.unreferenced.notActivelyScheduledIncludingFallbackCount, 22);
  assert.ok(audit.unreferenced.notActivelyScheduledPrimary.every(id => id.startsWith(`${ANIM_LIB_FILE}:`)));

  const d = audit.womanCasualDrinking;
  assert.ok(d);
  assert.equal(d.verdict.hasInvertedCupFrames, false);
  assert.equal(d.verdict.hasDroppedLeftArmGlitch, false);
  assert.equal(d.verdict.hasQuaternionSignFlip, false);
  assert.equal(d.invertedFrameCount, 0);
  assert.equal(d.tiltedOver60DegFrameCount, 0);
  assert.equal(d.leftArmSignFlipCount, 0);
  assert.equal(d.rawLeftArmSignFlipCount, 0);
  assert.equal(d.retargetedLeftArmSignFlipCount, 0);
  assert.ok(d.cupUpDotY.min > 0.9 && d.cupUpDotY.min < 0.95, `cup min dot(+Y)=${d.cupUpDotY.min}`);
  assert.ok(d.sampleTable.length >= 5);
  const row4 = d.sampleTable.find(r => Math.abs(r.requestedT - 4.0) < 1e-9);
  assert.ok(row4);
  assert.ok(Math.abs(row4.retargetedQuats.upperarm01L[0] - 0.709032) < 1e-4);
  const row0 = d.sampleTable.find(r => r.requestedT === 0);
  const row10 = d.sampleTable.find(r => r.requestedT === 10);
  assert.deepEqual(row0.retargetedQuats, row10.retargetedQuats, "drinking t=0 and t=10 retargeted quats match");

  const piano = audit.clips.find(c => c.name === "piano_playing");
  assert.ok(piano);
  assert.ok(piano.activeBindings.some(b => b.target === "man_suit" && b.retargeted === true));
  const pr = audit.pianoRawVsRetargetedOnManSuit;
  assert.ok(pr);
  assert.equal(pr.raw.nonRootPositionTrackCount, 136);
  assert.equal(pr.retargeted.nonRootPositionTrackCount, 0);
  assert.equal(pr.raw.trackCount, 411);
  assert.equal(pr.retargeted.trackCount, 138);
  for (let i = 0; i < pr.raw.samples.length; i += 1) {
    const r = pr.raw.samples[i];
    const t = pr.retargeted.samples[i];
    assert.ok(r.rootWorldYM < t.rootWorldYM - 0.1, "raw root sits lower than retargeted root on man_suit");
    assert.ok(r.meanNonRootLocalPosShiftM > 0.01, "raw non-root position tracks distort bone offsets");
    assert.equal(t.meanNonRootLocalPosShiftM, 0, "retargeted preserves rest bone offsets");
    assert.ok(r.upperArmLenLM < t.upperArmLenLM - 0.05, "raw upper arm foreshortens on man_suit");
  }

  const strict = evaluateStrict(audit);
  assert.equal(strict.ok, true, strict.failures.join("\n"));
  assert.deepEqual(strict.failures, []);
  assert.equal(strict.warnings.filter(w => /loop seam/.test(w)).length, 0);
  assert.equal(strict.warnings.filter(w => /UNRETARGETED/.test(w)).length, 0);

  assert.equal(evaluateStrict(audit, { expectedBoneKeys: ["root", "head", "spine05", "wristL"] }).ok, true);
  const missingExpected = evaluateStrict(audit, { expectedBoneKeys: ["definitely_missing_bone_xyz"] });
  assert.equal(missingExpected.ok, false);
  assert.ok(missingExpected.failures.some(f => f.includes("definitelymissingbonexyz")));
});

test("determinism: two independent audit runs produce identical JSON", { timeout: 180000 }, async () => {
  const first = await runAnimationAudit();
  const second = await runAnimationAudit();
  assert.deepEqual(first, second);
  assert.equal(JSON.stringify(first), JSON.stringify(second));
});

test("CLI: --report and --strict exit 0 and print expected sections", { timeout: 180000 }, () => {
  const help = spawnSync(process.execPath, ["--no-warnings", TOOL_PATH, "--help"], {
    cwd: REPO_ROOT, encoding: "utf8", timeout: 30000
  });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--strict/);

  const report = spawnSync(process.execPath, ["--no-warnings", TOOL_PATH, "--report"], {
    cwd: REPO_ROOT, encoding: "utf8", timeout: 120000
  });
  assert.equal(report.status, 0, report.stderr);
  assert.match(report.stdout, /Matrix A: Clip inventory/);
  assert.match(report.stdout, /Matrix B: Raw loop seams/);
  assert.match(report.stdout, /Matrix C: Requested-bone loop-seam/);
  assert.ok(report.stdout.includes("woman_casual"));
  assert.ok(report.stdout.includes("drinking"));
  assert.ok(report.stdout.includes(CAFE_LIB_FILE));
  assert.match(report.stdout, /hasInvertedCupFrames\s+= false/);
  assert.equal(report.stdout.includes("=== STRICT RESULT ==="), false);

  const strict = spawnSync(process.execPath, ["--no-warnings", TOOL_PATH, "--strict"], {
    cwd: REPO_ROOT, encoding: "utf8", timeout: 120000
  });
  assert.equal(strict.status, 0, strict.stderr);
  assert.match(strict.stdout, /ok=true failures=0/);
});

test("synthetic track names and quaternion sign-flip helpers", () => {
  assert.deepEqual(splitTrackName("upperarm01L.quaternion"), { nodeName: "upperarm01L", property: "quaternion" });
  assert.deepEqual(splitTrackName("mixamorig:LeftHand.position"), { nodeName: "mixamorig:LeftHand", property: "position" });
  assert.deepEqual(splitTrackName("noDotTrack"), { nodeName: "noDotTrack", property: "" });
  assert.deepEqual(splitTrackName(".quaternion"), { nodeName: ".quaternion", property: "" });
  assert.equal(normalizeBoneKey("upperarm01L"), "upperarm01l");
  assert.equal(normalizeBoneKey("mixamorig:LeftHand"), "mixamoriglefthand");

  const q0 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.2);
  const q1 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.4);
  const negQ1 = negateQuat(q1);
  const clip = new THREE.AnimationClip("flip", 1, [
    new THREE.QuaternionKeyframeTrack("wristL.quaternion", [0, 0.5, 1], [
      q0.x, q0.y, q0.z, q0.w,
      negQ1.x, negQ1.y, negQ1.z, negQ1.w,
      q1.x, q1.y, q1.z, q1.w
    ])
  ]);
  const flips = findQuaternionSignFlips(clip, ["wristL"]);
  assert.equal(flips.length, 2);
  assert.equal(flips[0].keyIndex, 1);
  assert.equal(flips[1].keyIndex, 2);
  assert.ok(flips[0].dot < -0.99);
  assert.equal(analyzeClipTracks(clip).signFlipCount, 2);
});

test("synthetic NaN / Inf / zero-length / non-monotonic quats fail evaluateStrict", () => {
  const nanClip = new THREE.AnimationClip("nan", 1, [
    new THREE.QuaternionKeyframeTrack("upperarm01L.quaternion", [0, 0.5, 1], [0, 0, 0, 1, NaN, 0, 0, 1, 0, 0, 0, 1])
  ]);
  const nanHealth = analyzeClipTracks(nanClip);
  assert.ok(nanHealth.nanValueCount > 0);
  assert.ok(nanHealth.nonFiniteKeyCount > 0);
  const nanStrict = evaluateStrict({ library: "syn", name: "nan", raw: nanHealth });
  assert.equal(nanStrict.ok, false);
  assert.ok(nanStrict.failures.some(f => /non-finite/.test(f)));

  const infClip = new THREE.AnimationClip("inf", 1, [
    new THREE.VectorKeyframeTrack("root.position", [0, 1], [0, 1, 0, Infinity, 1, 0])
  ]);
  const infHealth = analyzeClipTracks(infClip);
  assert.ok(infHealth.infValueCount > 0);
  assert.equal(evaluateStrict({ library: "syn", name: "inf", raw: infHealth }).ok, false);

  const zeroClip = new THREE.AnimationClip("zero", 1, [
    new THREE.QuaternionKeyframeTrack("wristL.quaternion", [0, 0.5, 1], [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1])
  ]);
  const zeroHealth = analyzeClipTracks(zeroClip);
  assert.equal(zeroHealth.zeroLengthQuatCount, 1);
  const zeroStrict = evaluateStrict({ library: "syn", name: "zero", raw: zeroHealth });
  assert.equal(zeroStrict.ok, false);
  assert.ok(zeroStrict.failures.some(f => /zero-length/.test(f)));

  const nonMonoClip = new THREE.AnimationClip("nonmono", 1, [
    new THREE.QuaternionKeyframeTrack("wristL.quaternion", [0, 0.5, 0.5], [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1])
  ]);
  const nonMonoHealth = analyzeClipTracks(nonMonoClip);
  assert.equal(nonMonoHealth.nonMonotonicTimeCount, 1);
  assert.equal(evaluateStrict({ library: "syn", name: "nonmono", raw: nonMonoHealth }).ok, false);

  const nonUnitRet = analyzeClipTracks(new THREE.AnimationClip("badRet", 1, [
    new THREE.QuaternionKeyframeTrack("wristL.quaternion", [0, 1], [0, 0, 0, 2, 0, 0, 0, 2])
  ]));
  assert.ok(nonUnitRet.nonUnitQuatCount > 0);
  assert.equal(evaluateStrict({ library: "syn", name: "badRet", perTarget: { rig1: nonUnitRet } }).ok, false);
});

test("synthetic loop-seam jump fixtures are measured and flagged (including hemisphere mirror)", () => {
  const q90 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const seamClip = new THREE.AnimationClip("seamJump", 1, [
    new THREE.QuaternionKeyframeTrack("upperarm01L.quaternion", [0, 0.5, 1], [
      0, 0, 0, 1,
      0, 0, 0, 1,
      q90.x, q90.y, q90.z, q90.w
    ]),
    new THREE.VectorKeyframeTrack("root.position", [0, 1], [0, 0, 0, 0.3, 0.4, 0])
  ]);
  const seam = analyzeLoopSeam(seamClip, SEAM_BONES, { rootKey: "root", rootScaleToMeters: 2 });
  assert.ok(Math.abs(seam.perBone.upperarm01L.deg - 90) < 1e-3, `deg=${seam.perBone.upperarm01L.deg}`);
  assert.ok(Math.abs(seam.allQuatMaxSeamDeg - 90) < 1e-3);
  assert.equal(seam.allQuatMaxSeamBone, "upperarm01L");
  assert.equal(seam.perBone.root.deg, 0);
  assert.equal(seam.rootPosSeamLocal, 0.5);
  assert.equal(seam.rootPosSeamM, 1);
  assert.equal(seam.exceedsLoopThreshold, true);

  const cleanSeam = analyzeLoopSeam(new THREE.AnimationClip("cleanLoop", 1, [
    new THREE.QuaternionKeyframeTrack("upperarm01L.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1])
  ]), SEAM_BONES, { rootScaleToMeters: 2 });
  assert.equal(cleanSeam.allQuatMaxSeamDeg, 0);
  assert.equal(cleanSeam.exceedsLoopThreshold, false);

  const cleanStrict = evaluateStrict({
    library: "syn", name: "cleanLoop", loopIntended: true, nonLoopByDesign: false,
    raw: analyzeClipTracks(new THREE.AnimationClip("cleanLoop", 1, [
      new THREE.QuaternionKeyframeTrack("upperarm01L.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1])
    ])), rawSeam: cleanSeam
  });
  assert.equal(cleanStrict.ok, true);
  assert.equal(cleanStrict.warnings.filter(w => /loop seam/.test(w)).length, 0);

  const seamStrict = evaluateStrict({
    library: "syn", name: "seamJump", loopIntended: true, nonLoopByDesign: false,
    raw: analyzeClipTracks(seamClip), rawSeam: seam
  });
  assert.ok(seamStrict.warnings.some(w => /loop seam/.test(w)), "loop-intended seam jump produces a seam warning");

  const negQ90 = negateQuat(q90);
  const mirrorClip = new THREE.AnimationClip("mirrorSeam", 1, [
    new THREE.QuaternionKeyframeTrack("wristR.quaternion", [0, 1], [
      0, 0, 0, 1,
      negQ90.x, negQ90.y, negQ90.z, negQ90.w
    ])
  ]);
  // First key is identity [0,0,0,1], last key is -q90 (negated hemisphere of +90 deg about X).
  const mirrorSeam = analyzeLoopSeam(mirrorClip, ["wristR"]);
  assert.ok(Math.abs(mirrorSeam.perBone.wristR.deg - 90) < 1e-3, "abs(dot) uses shortest arc across hemispheres");
  assert.ok(mirrorSeam.perBone.wristR.signedDot < 0, "signedDot stays negative for sign-mirrored endpoint");
  const mirrorTracks = analyzeClipTracks(mirrorClip);
  assert.equal(mirrorTracks.signFlipCount, 1, "dot<0 sign flip counted on consecutive keys");
});

test("synthetic mismatched bones and missing channels fail strict retarget checks", () => {
  const src = makeSyntheticRig(["spine05"]);
  const tgt = makeSyntheticRig(["spine05"]);

  const goodClip = new THREE.AnimationClip("good", 1, [
    new THREE.QuaternionKeyframeTrack("root.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]),
    new THREE.QuaternionKeyframeTrack("spine05.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]),
    new THREE.VectorKeyframeTrack("root.position", [0, 1], [0, 1, 0, 0, 1.1, 0])
  ]);
  const goodRet = retargetClipToSkeleton(THREE, goodClip, src.rest, tgt.rest);
  const goodInfo = analyzeRetargetedClip(goodClip, goodRet, src.rest, tgt.rest, { targetRoot: tgt.group });
  assert.equal(goodInfo.mismatches.missingInTarget.length, 0);
  assert.equal(goodInfo.mismatches.missingExpectedQuaternionTracks, 0);
  assert.equal(goodInfo.mismatches.unboundTrackCount, 0);
  assert.equal(evaluateStrict({
    library: "syn", name: "good",
    raw: analyzeClipTracks(goodClip),
    perTarget: { rig1: { ...goodInfo.tracks, mismatches: goodInfo.mismatches, seam: goodInfo.seam } }
  }).ok, true);

  const extraBoneClip = new THREE.AnimationClip("extraBone", 1, [
    ...goodClip.tracks,
    new THREE.QuaternionKeyframeTrack("nonexistentBone.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1])
  ]);
  const extraRet = retargetClipToSkeleton(THREE, extraBoneClip, src.rest, tgt.rest);
  const extraInfo = analyzeRetargetedClip(extraBoneClip, extraRet, src.rest, tgt.rest, { targetRoot: tgt.group });
  assert.deepEqual(extraInfo.mismatches.missingInTarget, ["nonexistentbone"]);
  const extraStrict = evaluateStrict({
    library: "syn", name: "extraBone",
    raw: analyzeClipTracks(extraBoneClip),
    perTarget: { rig1: { ...extraInfo.tracks, mismatches: extraInfo.mismatches, seam: extraInfo.seam } }
  });
  assert.equal(extraStrict.ok, false);
  assert.ok(extraStrict.failures.some(f => f.includes("nonexistentbone")));

  const partialTgt = makeSyntheticRig([]);
  const partialInfo = analyzeBoneMismatches(goodClip, src.rest, partialTgt.rest, null, partialTgt.group);
  assert.deepEqual(partialInfo.missingInTarget, ["spine05"]);

  const droppedTrackRet = goodRet.clone();
  droppedTrackRet.tracks = droppedTrackRet.tracks.filter(t => !t.name.startsWith("spine05."));
  const droppedInfo = analyzeRetargetedClip(goodClip, droppedTrackRet, src.rest, tgt.rest, { targetRoot: tgt.group });
  assert.equal(droppedInfo.mismatches.missingExpectedQuaternionTracks, 1);
  assert.deepEqual(droppedInfo.mismatches.missingExpectedBones, ["spine05"]);
  const droppedStrict = evaluateStrict({
    library: "syn", name: "droppedChannel",
    raw: analyzeClipTracks(goodClip),
    perTarget: { rig1: { ...droppedInfo.tracks, mismatches: droppedInfo.mismatches, seam: droppedInfo.seam } }
  });
  assert.equal(droppedStrict.ok, false);
  assert.ok(droppedStrict.failures.some(f => /expected retargeted quaternion track/.test(f)));

  const expectedMissing = evaluateStrict({
    library: "syn", name: "expectedKeys",
    raw: analyzeClipTracks(goodClip),
    perTarget: { rig1: { ...goodInfo.tracks, mismatches: goodInfo.mismatches } }
  }, { expectedBoneKeys: ["root", "wristL"] });
  assert.equal(expectedMissing.ok, false);
  assert.ok(expectedMissing.failures.some(f => /missing expected quaternion channels/.test(f)));

  const orphanTrackRet = goodRet.clone();
  orphanTrackRet.tracks.push(new THREE.QuaternionKeyframeTrack("phantomNode.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]));
  const orphanInfo = analyzeRetargetedClip(goodClip, orphanTrackRet, src.rest, tgt.rest, { targetRoot: tgt.group });
  assert.equal(orphanInfo.mismatches.unboundTrackCount, 1);
  assert.equal(evaluateStrict({
    library: "syn", name: "orphanTrack",
    raw: analyzeClipTracks(goodClip),
    perTarget: { rig1: { ...orphanInfo.tracks, mismatches: orphanInfo.mismatches } }
  }).ok, false);
});
