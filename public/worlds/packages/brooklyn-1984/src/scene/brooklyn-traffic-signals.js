// Pure deterministic 1984 NYC traffic signal state machine + Three.js emissive
// lens updater. Syncs ambient vehicle stopping and old_man_walker crosswalk
// crossings cleanly with visible red/amber/green lamps on nyc_traffic_signal.glb.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export const TRAFFIC_SIGNAL_PERIOD = Object.freeze({
  greenSeconds: 16,
  amberSeconds: 3,
  redSeconds: 11,
  totalSeconds: 30
});

// Local glTF (+Y up, +Z forward) coordinates for the 3 recessed lens bays on
// nyc_traffic_signal.glb; updated to match exact centered export bbox.
export const SIGNAL_LENS_LOCAL = Object.freeze({
  redY: 4.18,
  amberY: 3.88,
  greenY: 3.58,
  z: 0.215,
  radius: 0.095
});

export function createTrafficSignalState({ initialTime = 0, crosswalkZ = 13.0 } = {}) {
  const t = Number.isFinite(initialTime) ? initialTime : 0;
  return {
    elapsed: t,
    phase: getTrafficSignalPhase(t),
    crosswalkZ: Number.isFinite(crosswalkZ) ? crosswalkZ : 13.0
  };
}

export function getTrafficSignalPhase(elapsedSeconds) {
  const raw = Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0;
  const mod = ((raw % TRAFFIC_SIGNAL_PERIOD.totalSeconds) + TRAFFIC_SIGNAL_PERIOD.totalSeconds) % TRAFFIC_SIGNAL_PERIOD.totalSeconds;
  if (mod < TRAFFIC_SIGNAL_PERIOD.greenSeconds) return "green";
  if (mod < TRAFFIC_SIGNAL_PERIOD.greenSeconds + TRAFFIC_SIGNAL_PERIOD.amberSeconds) return "amber";
  return "red";
}

export function stepTrafficSignalState(state, dt, { reducedMotion = false } = {}) {
  if (!state || typeof state !== "object") return createTrafficSignalState();
  if (reducedMotion) {
    state.phase = getTrafficSignalPhase(state.elapsed);
    return state;
  }
  const delta = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
  state.elapsed += delta;
  state.phase = getTrafficSignalPhase(state.elapsed);
  return state;
}

export function shouldVehicleStopAtSignal(signalState) {
  if (!signalState) return false;
  return signalState.phase === "red" || signalState.phase === "amber";
}

export function shouldPedestrianCrossAtSignal(signalState) {
  if (!signalState) return true;
  return signalState.phase === "red";
}

/**
 * Mounts lightweight emissive red/amber/green lens discs onto each placed
 * nyc_traffic_signal anchor and updates their intensities from signalState.
 */
export function createBrooklynTrafficSignalVisuals({
  THREE = null,
  parent = null,
  anchors = [],
  lensLocal = SIGNAL_LENS_LOCAL,
  enabled = true,
  disposables = null
} = {}) {
  if (!enabled || !THREE || !parent || !Array.isArray(anchors) || anchors.length === 0) {
    return {
      enabled: false,
      count: 0,
      setPhase: () => {},
      dispose: () => 0
    };
  }

  const group = new THREE.Group();
  group.name = "brooklyn-traffic-signal-lenses";
  parent.add(group);

  const discGeo = new THREE.CircleGeometry(lensLocal.radius, 12);
  const redMat = new THREE.MeshStandardMaterial({
    color: 0x3b1210, emissive: 0xff3b2f, emissiveIntensity: 0.08, roughness: 0.25, metalness: 0
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: 0x3a2a10, emissive: 0xffb324, emissiveIntensity: 0.08, roughness: 0.25, metalness: 0
  });
  const greenMat = new THREE.MeshStandardMaterial({
    color: 0x0f2e1e, emissive: 0x2de072, emissiveIntensity: 2.2, roughness: 0.25, metalness: 0
  });

  const lensMeshes = [];
  for (const anchor of anchors) {
    const holder = new THREE.Group();
    holder.name = `signal-lenses-${anchor.id || "signal"}`;
    holder.position.set(anchor.x || 0, anchor.y || 0, anchor.z || 0);
    holder.rotation.y = anchor.yaw || 0;

    const specs = [
      { name: "red", y: lensLocal.redY, mat: redMat },
      { name: "amber", y: lensLocal.amberY, mat: amberMat },
      { name: "green", y: lensLocal.greenY, mat: greenMat }
    ];
    for (const s of specs) {
      const m = new THREE.Mesh(discGeo, s.mat);
      m.name = `${holder.name}-${s.name}`;
      m.position.set(0, s.y, lensLocal.z);
      holder.add(m);
      lensMeshes.push(m);
    }
    group.add(holder);
  }

  let currentPhase = "green";
  let disposed = false;

  function setPhase(phase, nightAmount = 0) {
    if (disposed) return;
    currentPhase = phase === "red" || phase === "amber" ? phase : "green";
    const boost = 1.6 + Math.max(0, Math.min(1, nightAmount || 0)) * 1.4;
    redMat.emissiveIntensity = currentPhase === "red" ? boost : 0.06;
    amberMat.emissiveIntensity = currentPhase === "amber" ? boost : 0.06;
    greenMat.emissiveIntensity = currentPhase === "green" ? boost : 0.06;
  }

  function dispose() {
    if (disposed) return 0;
    disposed = true;
    parent.remove?.(group);
    discGeo.dispose?.();
    redMat.dispose?.();
    amberMat.dispose?.();
    greenMat.dispose?.();
    const count = lensMeshes.length;
    lensMeshes.length = 0;
    return count;
  }

  if (Array.isArray(disposables)) disposables.push({ dispose });

  setPhase(currentPhase, 0);

  return {
    enabled: true,
    count: anchors.length,
    getPhase: () => currentPhase,
    setPhase,
    dispose
  };
}
