// Reusable 2-bone arm IK solver, walker grounding transform, cigarette
// pinch/cleft anchoring, finger poses, and handheld coffee-cup stabilization
// for Brooklyn GLB cast characters. Zero per-frame allocations.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

/**
 * Pure grounding solver for old_man_walker's 1984 brushed-aluminum walker.
 * Tracks wrist midpoint horizontally in wrapper space (glTF +Z forward) while
 * locking rubber feet strictly to ground y = 0.0 across the whole stride cycle.
 * Zero allocations when `out` is supplied.
 */
export function computeWalkerGroundTransform({
  leftWristX = -0.22,
  leftWristY = 0.88,
  leftWristZ = 0.24,
  rightWristX = 0.22,
  rightWristY = 0.88,
  rightWristZ = 0.24,
  minForwardZ = 0.26,
  maxForwardZ = 0.48,
  minGripY = 0.80,
  maxGripY = 0.96,
  out = null
} = {}) {
  const target = out || { x: 0, y: 0, z: 0.34, gripY: 0.88, width: 0.46 };
  const lwX = Number.isFinite(leftWristX) ? leftWristX : -0.22;
  const rwX = Number.isFinite(rightWristX) ? rightWristX : 0.22;
  const lwY = Number.isFinite(leftWristY) ? leftWristY : 0.88;
  const rwY = Number.isFinite(rightWristY) ? rightWristY : 0.88;
  const lwZ = Number.isFinite(leftWristZ) ? leftWristZ : 0.24;
  const rwZ = Number.isFinite(rightWristZ) ? rightWristZ : 0.24;

  const midX = (lwX + rwX) * 0.5;
  const midZ = (lwZ + rwZ) * 0.5 + 0.01;
  const clampedZ = Math.max(minForwardZ, Math.min(maxForwardZ, midZ));
  const clampedX = Math.max(-0.08, Math.min(0.08, midX));
  const rawGripY = (lwY + rwY) * 0.5;
  const gripY = Math.max(minGripY, Math.min(maxGripY, rawGripY));
  const spanX = Math.abs(lwX - rwX);
  const width = Math.max(0.42, Math.min(0.56, spanX > 0.1 ? spanX : 0.44));

  target.x = clampedX;
  target.y = 0.0; // Rubber tips strictly grounded on asphalt/sidewalk y = 0.000.
  target.z = clampedZ;
  target.gripY = gripY;
  target.width = width;
  return target;
}

/**
 * Create a zero-allocation IK & hand-prop pose controller bound to one GLB
 * character wrapper. All scratch vectors and quaternions are allocated once.
 */
export function createGlbCastIkController(THREE, {
  wrapper,
  instance,
  ud,
  axisX,
  axisY,
  axisZ,
  qScratch,
  qScratch2,
  bones,
  props
}) {
  const {
    upperArmL,
    lowerArmL,
    upperArmR,
    lowerArmR,
    wristLEntry,
    wristREntry,
    wristL,
    wristR,
    headEntry,
    jawEntry,
    lipLowerEntry,
    lipUpperEntry,
    midKnuckleL,
    indexKnuckleL,
    pinkyKnuckleL,
    cupGripFingersL,
    smokerRelaxFingersL,
    smokerIdx1,
    smokerIdx2,
    smokerIdx3,
    smokerMid1,
    smokerMid2,
    smokerMid3,
    walkerGripFingersL,
    walkerGripFingersR
  } = bones;
  const {
    cigarette,
    emberMesh,
    cigFilterMesh,
    walkerMesh,
    coffeeCupMesh
  } = props;

  // Zero-allocation scratch math for dynamic finger-anchored smoker cigarette grip
  const _cigP21 = new THREE.Vector3();
  const _cigP22 = new THREE.Vector3();
  const _cigP31 = new THREE.Vector3();
  const _cigP32 = new THREE.Vector3();
  const _cigG2 = new THREE.Vector3();
  const _cigG3 = new THREE.Vector3();
  const _cigGrip = new THREE.Vector3();
  const _cigF2Dir = new THREE.Vector3();
  const _cigF3Dir = new THREE.Vector3();
  const _cigAvgDir = new THREE.Vector3();
  const _cigMidMinusIdx = new THREE.Vector3();
  const _cigPalmN = new THREE.Vector3();
  const _cigOutDir = new THREE.Vector3();
  const _cigOrigin = new THREE.Vector3();
  const _cigWristScale = new THREE.Vector3(1, 1, 1);
  const _cigUp = new THREE.Vector3(0, 1, 0);
  const _cigWristQ = new THREE.Quaternion();
  const _cigWorldQ = new THREE.Quaternion();
  const _cigQ1 = new THREE.Quaternion();
  const _cigQ2 = new THREE.Quaternion();
  const _cigTargetQ = new THREE.Quaternion();

  // Zero-allocation scratch math for handheld coffee cup pose
  const cupWristScratch = new THREE.Vector3();
  const cupKnuckleScratch = new THREE.Vector3();
  const cupIndexScratch = new THREE.Vector3();
  const cupPinkyScratch = new THREE.Vector3();
  const cupPalmFwd = new THREE.Vector3();
  const cupPalmAcross = new THREE.Vector3();
  const cupPalmNormal = new THREE.Vector3();
  const cupHeadScratch = new THREE.Vector3();
  const cupWristQScratch = new THREE.Quaternion();
  const cupWrapQScratch = new THREE.Quaternion();

  // Zero-allocation scratch vectors/quats for old_man_walker 2-bone arm IK onto black grips
  const _wSh = new THREE.Vector3();
  const _wEl = new THREE.Vector3();
  const _wWr = new THREE.Vector3();
  const _wTgt = new THREE.Vector3();
  const _wToT = new THREE.Vector3();
  const _wDir = new THREE.Vector3();
  const _wPole = new THREE.Vector3();
  const _wNewEl = new THREE.Vector3();
  const _wCurD = new THREE.Vector3();
  const _wDstD = new THREE.Vector3();
  const _wDeltaQ = new THREE.Quaternion();
  const _wCurQ = new THREE.Quaternion();
  const _wParQ = new THREE.Quaternion();
  const _wDesQ = new THREE.Quaternion();
  const _wWrapQ = new THREE.Quaternion();

  // Zero-allocation scratch for the smoker mouth-anchored IK pull.
  const _ikMouth = new THREE.Vector3();
  const _ikLipTmp = new THREE.Vector3();
  const _ikFilter = new THREE.Vector3();
  const _ikWrist = new THREE.Vector3();
  const _ikDelta = new THREE.Vector3();
  const _ikPole = new THREE.Vector3();
  const _ikHeadQ = new THREE.Quaternion();

  function solveWalkerArmIk(upperEntry, lowerEntry, wrBone, targetWorld, sideSign, poleWorld = null) {
    if (!upperEntry?.bone || !lowerEntry?.bone || !wrBone || !upperEntry.bone.parent || !lowerEntry.bone.parent) return;
    if (typeof upperEntry.bone.getWorldPosition !== "function" || typeof _wDeltaQ.setFromUnitVectors !== "function") return;
    const uBone = upperEntry.bone;
    const lBone = lowerEntry.bone;
    wrapper.updateMatrixWorld?.(true);
    uBone.getWorldPosition(_wSh);
    lBone.getWorldPosition(_wEl);
    wrBone.getWorldPosition(_wWr);
    const l1 = Math.max(0.05, _wEl.distanceTo(_wSh));
    const l2 = Math.max(0.05, _wWr.distanceTo(_wEl));
    _wToT.subVectors(targetWorld, _wSh);
    const rawD = _wToT.length();
    const d = Math.max(0.08, Math.min(l1 + l2 - 0.01, rawD));
    _wDir.copy(_wToT).multiplyScalar(1 / Math.max(1e-4, rawD));
    const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    if (poleWorld) {
      _wPole.copy(poleWorld);
    } else {
      // Elbow pole points slightly outward & back, in WRAPPER-LOCAL space
      // (character faces local +Z; right side is local -X).
      _wPole.set(sideSign * 0.6, -0.35, -0.65);
      if (typeof wrapper.getWorldQuaternion === "function") {
        wrapper.getWorldQuaternion(_wWrapQ);
        _wPole.applyQuaternion(_wWrapQ);
      }
    }
    const dot = _wPole.dot(_wDir);
    _wPole.addScaledVector(_wDir, -dot);
    if (_wPole.lengthSq() < 1e-5) _wPole.set(0, -1, 0);
    _wPole.normalize();
    _wNewEl.copy(_wSh).addScaledVector(_wDir, cosA * l1).addScaledVector(_wPole, sinA * l1);
    _wCurD.subVectors(_wEl, _wSh).normalize();
    _wDstD.subVectors(_wNewEl, _wSh).normalize();
    _wDeltaQ.setFromUnitVectors(_wCurD, _wDstD);
    uBone.getWorldQuaternion(_wCurQ);
    uBone.parent.getWorldQuaternion(_wParQ);
    _wDesQ.multiplyQuaternions(_wDeltaQ, _wCurQ);
    uBone.quaternion.copy(_wParQ.invert().multiply(_wDesQ));

    wrapper.updateMatrixWorld?.(true);
    lBone.getWorldPosition(_wEl);
    wrBone.getWorldPosition(_wWr);
    _wCurD.subVectors(_wWr, _wEl).normalize();
    _wDstD.subVectors(targetWorld, _wEl).normalize();
    _wDeltaQ.setFromUnitVectors(_wCurD, _wDstD);
    lBone.getWorldQuaternion(_wCurQ);
    lBone.parent.getWorldQuaternion(_wParQ);
    _wDesQ.multiplyQuaternions(_wDeltaQ, _wCurQ);
    lBone.quaternion.copy(_wParQ.invert().multiply(_wDesQ));
  }

  function applyFingerPose(entry, rx, rz, weight) {
    if (!entry?.bone?.quaternion || !entry.rest) return;
    _cigQ1.setFromAxisAngle(axisX, rx);
    _cigQ2.setFromAxisAngle(axisZ, rz);
    _cigTargetQ.copy(entry.rest).multiply(_cigQ1).multiply(_cigQ2);
    if (weight >= 0.999 || typeof entry.bone.quaternion.slerp !== "function") {
      entry.bone.quaternion.copy(_cigTargetQ);
    } else {
      entry.bone.quaternion.slerp(_cigTargetQ, weight);
    }
  }

  function applySmokerPinchAndCigarette(pinchWeight = 1.0) {
    if (!cigarette || !wristR) return;
    if (!smokerIdx1?.bone || !smokerIdx2?.bone || !smokerMid1?.bone || !smokerMid2?.bone) return;
    if (typeof smokerIdx1.bone.getWorldPosition !== "function" || typeof wristR.worldToLocal !== "function") return;
    const w = Number.isFinite(pinchWeight) ? Math.max(0, Math.min(1, pinchWeight)) : 1.0;
    if (w > 0.001) {
      // Verified MPFB right-hand axes: +X curls inward toward palm, +Z swings index toward middle (-Z vice versa).
      // Relaxed pinch (slightly reduced from the earlier claw): index/middle wrap
      // the filter naturally alongside smoking_loop's curled ring/pinky.
      // Optional ?tune=smoker multipliers scale each finger group (null = 1).
      const tune = ud.smokerTune;
      const idxMul = tune && Number.isFinite(tune.indexCurl) ? Math.max(0, Math.min(1.6, tune.indexCurl)) : 1;
      const midMul = tune && Number.isFinite(tune.middleCurl) ? Math.max(0, Math.min(1.6, tune.middleCurl)) : 1;
      applyFingerPose(smokerIdx1, 0.26 * idxMul, 0.12, w);
      applyFingerPose(smokerIdx2, 0.30 * idxMul, 0.03, w);
      applyFingerPose(smokerIdx3, 0.18 * idxMul, 0.0, w);
      applyFingerPose(smokerMid1, 0.30 * midMul, -0.12, w);
      applyFingerPose(smokerMid2, 0.33 * midMul, -0.03, w);
      applyFingerPose(smokerMid3, 0.19 * midMul, 0.0, w);
    }
    wrapper.updateMatrixWorld?.(true);
    smokerIdx1.bone.getWorldPosition(_cigP21);
    smokerIdx2.bone.getWorldPosition(_cigP22);
    smokerMid1.bone.getWorldPosition(_cigP31);
    smokerMid2.bone.getWorldPosition(_cigP32);
    // Anchor snugly inside proximal phalanx cleft (0.60 from MCP toward PIP).
    _cigG2.copy(_cigP21).lerp(_cigP22, 0.60);
    _cigG3.copy(_cigP31).lerp(_cigP32, 0.60);
    _cigGrip.addVectors(_cigG2, _cigG3).multiplyScalar(0.5);
    _cigF2Dir.subVectors(_cigP22, _cigP21);
    if (_cigF2Dir.lengthSq() > 1e-8) _cigF2Dir.normalize();
    _cigF3Dir.subVectors(_cigP32, _cigP31);
    if (_cigF3Dir.lengthSq() > 1e-8) _cigF3Dir.normalize();
    _cigAvgDir.addVectors(_cigF2Dir, _cigF3Dir);
    if (_cigAvgDir.lengthSq() > 1e-8) _cigAvgDir.normalize();
    _cigMidMinusIdx.subVectors(_cigP31, _cigP21);
    _cigPalmN.crossVectors(_cigAvgDir, _cigMidMinusIdx);
    if (_cigPalmN.lengthSq() > 1e-8) {
      _cigPalmN.normalize();
      // +crossN faces palm/mouth side; negate so cigarette +Y (paper + ember) protrudes outward.
      _cigOutDir.copy(_cigPalmN).negate().addScaledVector(_cigAvgDir, -0.22);
      if (_cigOutDir.lengthSq() > 1e-8) {
        _cigOutDir.normalize();
        // Shift origin outward by 1.7cm so the pinch cleft holds near the filter/paper boundary
        // (strictly < 0.020m from cleft while keeping the tan filter visible on the lip/palm side).
        // ?tune=smoker may override the cleft shift (meters along the outward axis).
        const tunePinch = ud.smokerTune;
        const cleftShift = tunePinch && Number.isFinite(tunePinch.cleftShift)
          ? Math.max(0, Math.min(0.05, tunePinch.cleftShift))
          : 0.017;
        _cigOrigin.copy(_cigGrip).addScaledVector(_cigOutDir, cleftShift);
        wristR.worldToLocal(_cigOrigin);
        cigarette.position.copy(_cigOrigin);
        if (typeof wristR.getWorldQuaternion === "function" && typeof _cigWorldQ.setFromUnitVectors === "function") {
          _cigWorldQ.setFromUnitVectors(_cigUp, _cigOutDir);
          wristR.getWorldQuaternion(_cigWristQ);
          cigarette.quaternion.copy(_cigWristQ).invert().multiply(_cigWorldQ);
          if (tunePinch) {
            const tunePitch = Number.isFinite(tunePinch.cigPitch) ? tunePinch.cigPitch : 0;
            const tuneYaw = Number.isFinite(tunePinch.cigYaw) ? tunePinch.cigYaw : 0;
            if (tunePitch !== 0 || tuneYaw !== 0) {
              _cigQ1.setFromAxisAngle(axisX, tunePitch);
              _cigQ2.setFromAxisAngle(axisY, tuneYaw);
              cigarette.quaternion.multiply(_cigQ1).multiply(_cigQ2);
            }
          }
        }
      }
    }
    const ws = typeof wristR.getWorldScale === "function"
      ? (wristR.getWorldScale(_cigWristScale).y || instance.scale?.y || 1)
      : (instance.scale?.y || 1);
    const invS = ws > 1e-4 ? 1 / ws : 1;
    const tuneOff = ud.smokerTune;
    if (tuneOff) {
      if (Number.isFinite(tuneOff.cigOffsetX)) cigarette.position.x += tuneOff.cigOffsetX * invS;
      if (Number.isFinite(tuneOff.cigOffsetY)) cigarette.position.y += tuneOff.cigOffsetY * invS;
      if (Number.isFinite(tuneOff.cigOffsetZ)) cigarette.position.z += tuneOff.cigOffsetZ * invS;
    }
    cigarette.scale.setScalar(invS);
    cigarette.updateMatrixWorld?.(true);
    emberMesh?.updateWorldMatrix?.(true, false);
  }

  function applySmokerLeftHandRelax() {
    if (smokerRelaxFingersL.length === 0) return;
    // Gentle relaxed inward curl: +X curls toward the palm on MPFB hands
    // (same verified axis as the walker grip, both sides). The old -0.34
    // bent the left fingers backward.
    qScratch.setFromAxisAngle(axisX, 0.18);
    for (let i = 0; i < smokerRelaxFingersL.length; i += 1) {
      smokerRelaxFingersL[i].bone.quaternion.copy(smokerRelaxFingersL[i].rest).multiply(qScratch);
    }
  }

  function applySmokerMouthIk(inhaleAmt, tune) {
    // Mouth-anchored right-arm IK pull, blended by inhale: move the wrist
    // target so the tan FILTER mouth-end (not the wrist or filter center)
    // kisses the lips at peak. Anchor directly to the actual lip bones
    // (oris02/oris06 midpoint) so fingers never jam into the nose/cheek,
    // and use a downward pole derived from the animated elbow so it never
    // flips above the shoulder into a chicken-wing pose.
    if (!(inhaleAmt > 0.01) || !upperArmR || !lowerArmR || !wristR || !cigFilterMesh
      || !headEntry?.bone
      || typeof cigFilterMesh.getWorldPosition !== "function"
      || typeof wristR.getWorldPosition !== "function") {
      return;
    }
    const hasLipBones = Boolean(lipLowerEntry?.bone?.getWorldPosition && lipUpperEntry?.bone?.getWorldPosition);
    if (hasLipBones) {
      lipLowerEntry.bone.getWorldPosition(_ikMouth);
      lipUpperEntry.bone.getWorldPosition(_ikLipTmp);
      _ikMouth.add(_ikLipTmp).multiplyScalar(0.5);
    } else if (jawEntry?.bone?.getWorldPosition) {
      jawEntry.bone.getWorldPosition(_ikMouth);
    } else {
      headEntry.bone.getWorldPosition(_ikMouth);
    }
    if (typeof headEntry.bone.getWorldQuaternion === "function") {
      headEntry.bone.getWorldQuaternion(_ikHeadQ);
      _ikDelta.set(
        tune && Number.isFinite(tune.ikMouthOffsetX) ? tune.ikMouthOffsetX : 0,
        tune && Number.isFinite(tune.ikMouthOffsetY) ? tune.ikMouthOffsetY : (hasLipBones ? -0.01 : -0.045),
        tune && Number.isFinite(tune.ikMouthOffsetZ) ? tune.ikMouthOffsetZ : (hasLipBones ? 0.026 : 0.095)
      );
      _ikDelta.applyQuaternion(_ikHeadQ);
      _ikMouth.add(_ikDelta);
    }
    // Capture a natural downward elbow pole from the raw animated arm
    // BEFORE iterating IK (prevents yaw-relative flip above the shoulder).
    upperArmR.bone.getWorldPosition(_wSh);
    lowerArmR.bone.getWorldPosition(_wEl);
    _ikPole.subVectors(_wEl, _wSh);
    if (_ikPole.lengthSq() > 1e-6) _ikPole.normalize();
    else _ikPole.set(0, -1, 0);
    _ikPole.y = Math.min(_ikPole.y - 0.65, -0.75);
    _ikPole.normalize();
    // Iterate IK -> pinch re-anchor a few times: moving the wrist rotates
    // the forearm/hand, which swings the filter tip around the wrist.
    // Target the tan filter mouth-end (local y = -0.011 on the 22mm filter).
    const ikWeight = Math.min(1, inhaleAmt);
    for (let ikIter = 0; ikIter < 3; ikIter += 1) {
      applySmokerPinchAndCigarette(1.0);
      if (cigFilterMesh.matrixWorld) {
        _ikFilter.set(0, -0.011, 0).applyMatrix4(cigFilterMesh.matrixWorld);
      } else {
        cigFilterMesh.getWorldPosition(_ikFilter);
      }
      wristR.getWorldPosition(_ikWrist);
      _ikDelta.subVectors(_ikMouth, _ikFilter);
      if (_ikDelta.lengthSq() < 0.000016) break;
      _wTgt.copy(_ikWrist).addScaledVector(_ikDelta, ikWeight);
      solveWalkerArmIk(upperArmR, lowerArmR, wristR, _wTgt, -1, _ikPole);
      wrapper.updateMatrixWorld?.(true);
    }
    applySmokerPinchAndCigarette(1.0);
  }

  function applyWalkerGripIk() {
    if (!walkerMesh || !wristL || !wristR || typeof wrapper.worldToLocal !== "function") return;
    // Zero per-frame allocations: anchor walker comfortably in front of old_man_walker
    // and drive 2-bone arm IK + palm-down wrist orientation + curled fingers ON the black foam grips!
    wrapper.updateMatrixWorld?.(true);
    walkerMesh.position.set(0.0, 0.0, 0.33);
    const gripTopY = 0.85 + 0.012;
    const gripZ = -0.02;
    _wTgt.set(0.22, gripTopY, gripZ);
    walkerMesh.localToWorld?.(_wTgt);
    solveWalkerArmIk(upperArmL, lowerArmL, wristL, _wTgt, 1);
    _wTgt.set(-0.22, gripTopY, gripZ);
    walkerMesh.localToWorld?.(_wTgt);
    solveWalkerArmIk(upperArmR, lowerArmR, wristR, _wTgt, -1);
    // Roll wrists palm-down onto the top of the black foam handle bars
    if (wristLEntry) {
      qScratch.setFromAxisAngle(axisY, -1.25);
      qScratch2.setFromAxisAngle(axisX, -0.35);
      wristLEntry.bone.quaternion.copy(wristLEntry.rest).multiply(qScratch).multiply(qScratch2);
    }
    if (wristREntry) {
      qScratch.setFromAxisAngle(axisY, 1.25);
      qScratch2.setFromAxisAngle(axisX, -0.35);
      wristREntry.bone.quaternion.copy(wristREntry.rest).multiply(qScratch).multiply(qScratch2);
    }
    if (walkerGripFingersL.length > 0) {
      qScratch.setFromAxisAngle(axisX, 0.68);
      for (let i = 0; i < walkerGripFingersL.length; i += 1) {
        walkerGripFingersL[i].bone.quaternion.copy(walkerGripFingersL[i].rest).multiply(qScratch);
      }
    }
    if (walkerGripFingersR.length > 0) {
      qScratch.setFromAxisAngle(axisX, 0.68);
      for (let i = 0; i < walkerGripFingersR.length; i += 1) {
        walkerGripFingersR[i].bone.quaternion.copy(walkerGripFingersR[i].rest).multiply(qScratch);
      }
    }
  }

  function applyHandCoffeeCupPose(lastWomanClip) {
    if (!coffeeCupMesh || !wristL || typeof wristL.getWorldQuaternion !== "function") return;
    // Seat coffee cup cleanly inside the INNER PALM POCKET (offset outward along palm normal
    // by cup radius so it NEVER pierces the wrist or palm), upright in idle/walk and gently
    // tilted toward the mouth during drinking. Non-cumulative finger curl from rest pose!
    wrapper.updateMatrixWorld?.(true);
    if (midKnuckleL) {
      midKnuckleL.getWorldPosition(cupKnuckleScratch);
      wristL.getWorldPosition(cupWristScratch);
      cupWristScratch.lerp(cupKnuckleScratch, 0.84);
      if (indexKnuckleL && pinkyKnuckleL) {
        indexKnuckleL.getWorldPosition(cupIndexScratch);
        pinkyKnuckleL.getWorldPosition(cupPinkyScratch);
        cupPalmFwd.subVectors(cupKnuckleScratch, cupWristScratch);
        cupPalmAcross.subVectors(cupPinkyScratch, cupIndexScratch);
        cupPalmNormal.crossVectors(cupPalmAcross, cupPalmFwd);
        if (cupPalmNormal.lengthSq() > 1e-6) {
          cupPalmNormal.normalize();
          cupWristScratch.addScaledVector(cupPalmNormal, 0.028);
        }
      }
      wristL.worldToLocal(cupWristScratch);
      coffeeCupMesh.position.copy(cupWristScratch);
    }
    wristL.getWorldQuaternion(cupWristQScratch);
    if (typeof wrapper.getWorldQuaternion === "function") {
      wrapper.getWorldQuaternion(cupWrapQScratch);
    } else {
      cupWrapQScratch.identity();
    }
    let sipTilt = 0;
    if (lastWomanClip === "drinking" && headEntry?.bone) {
      headEntry.bone.getWorldPosition(cupHeadScratch);
      wristL.getWorldPosition(cupWristScratch);
      const nearMouth = Math.max(0, Math.min(1, (cupWristScratch.y - (cupHeadScratch.y - 0.18)) / 0.18));
      sipTilt = -nearMouth * 0.28;
    }
    qScratch.setFromAxisAngle(axisX, sipTilt);
    cupWrapQScratch.multiply(qScratch);
    coffeeCupMesh.quaternion.copy(cupWristQScratch).invert().multiply(cupWrapQScratch);
    if (cupGripFingersL.length > 0) {
      // +X curls inward toward the palm on MPFB hands (verified axis doc
      // and both-side walker grip at +0.68). The old negative angles bent her
      // left fingers backward around the cup.
      qScratch.setFromAxisAngle(axisX, lastWomanClip === "drinking" ? 0.44 : 0.52);
      for (let i = 0; i < cupGripFingersL.length; i += 1) {
        cupGripFingersL[i].bone.quaternion.copy(cupGripFingersL[i].rest).multiply(qScratch);
      }
    }
  }

  return {
    solveWalkerArmIk,
    applyFingerPose,
    applySmokerPinchAndCigarette,
    applySmokerLeftHandRelax,
    applySmokerMouthIk,
    applyWalkerGripIk,
    applyHandCoffeeCupPose
  };
}
