// 1984 Brooklyn GLB vehicles controller: mounts provenance-verified sedan_1984,
// taxi_1984, and wagon_1984 models with live rolling wheels (Wheel_*) and exact
// column-axis steering wheel rotation (Steering_Wheel). Bypasses cleanly under
// ?renderer=procedural so legacy procedural cars stay intact.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export const BROOKLYN_VEHICLES_1984 = Object.freeze([
  Object.freeze({
    id: "brooklyn-vehicle-sedan-1984",
    role: "hero",
    label: "1984 Brooklyn Sedan",
    path: "models/brooklyn/vehicles/sedan_1984.glb",
    length: 4.38,
    width: 1.78,
    height: 1.44,
    wheelRadius: 0.32
  }),
  Object.freeze({
    id: "brooklyn-vehicle-taxi-1984",
    role: "parked-taxi",
    label: "1984 NYC Checker-Band Cab",
    path: "models/brooklyn/vehicles/taxi_1984.glb",
    length: 4.42,
    width: 1.80,
    height: 1.59,
    wheelRadius: 0.32,
    parkedSlotIndex: 1
  }),
  Object.freeze({
    id: "brooklyn-vehicle-wagon-1984",
    role: "parked-wagon",
    label: "1984 Brooklyn Station Wagon",
    path: "models/brooklyn/vehicles/wagon_1984.glb",
    length: 4.62,
    width: 1.82,
    height: 1.55,
    wheelRadius: 0.32,
    parkedSlotIndex: 3
  })
]);

export const WHEEL_NODE_NAMES = Object.freeze(["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"]);
export const FRONT_WHEEL_NODE_NAMES = Object.freeze(["Wheel_FL", "Wheel_FR"]);
export const STEERING_WHEEL_NODE_NAME = "Steering_Wheel";

/**
 * Pure rig handle extractor for a mounted 1984 vehicle GLB wrapper.
 * Sets YXZ rotation order on wheels so front steering yaw applies before axle roll.
 */
export function createVehicleGlbRigHandles(THREE, wrapper, { wheelRadius = 0.32, steeringRatio = 2.2 } = {}) {
  if (!wrapper || typeof wrapper.getObjectByName !== "function") return null;
  const wheels = [];
  const frontWheels = [];
  for (const name of WHEEL_NODE_NAMES) {
    const node = wrapper.getObjectByName(name);
    if (!node) continue;
    if (node.rotation && "order" in node.rotation) node.rotation.order = "YXZ";
    wheels.push(node);
    if (FRONT_WHEEL_NODE_NAMES.includes(name)) frontWheels.push(node);
  }
  const steeringWheel = wrapper.getObjectByName(STEERING_WHEEL_NODE_NAME) || null;
  return {
    group: wrapper,
    isGlb: true,
    wheelRadius: Number.isFinite(wheelRadius) && wheelRadius > 0 ? wheelRadius : 0.32,
    steeringRatio: Number.isFinite(steeringRatio) && steeringRatio > 0 ? steeringRatio : 2.2,
    wheels,
    frontWheels,
    steeringWheel,
    steeringWheelRestQuat: steeringWheel?.quaternion?.clone ? steeringWheel.quaternion.clone() : null,
    steeringWheelSpinQuat: steeringWheel && THREE?.Quaternion ? new THREE.Quaternion() : null,
    steeringWheelAxis: steeringWheel && THREE?.Vector3 ? new THREE.Vector3(0, 0, 1) : null,
    bodyVisual: wrapper.children?.[0] || null,
    wheelRollAngle: 0,
    suspPitch: 0,
    suspRoll: 0,
    prevSpeed: 0,
    headlightMat: null,
    headlightPoolMat: null,
    brakeMat: null,
    reverseMat: null
  };
}

function attachVehicleLights(THREE, wrapper, rig, spec, disposables) {
  if (!THREE || !wrapper || !rig) return;
  const hw = (spec.width || 1.8) * 0.34;
  const hl = (spec.length || 4.4) * 0.5;
  const lensGeo = new THREE.BoxGeometry(0.24, 0.13, 0.04);
  const tailGeo = new THREE.BoxGeometry(0.28, 0.11, 0.04);
  const poolGeo = new THREE.PlaneGeometry(1.7, 5.2);
  poolGeo.rotateX(-Math.PI / 2);

  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xffe8a8, transparent: true, opacity: 0.0 });
  const headlightPoolMat = new THREE.MeshBasicMaterial({ color: 0xffdf99, transparent: true, opacity: 0.0, depthWrite: false });
  const brakeMat = new THREE.MeshBasicMaterial({ color: 0xff2818, transparent: true, opacity: 0.0 });
  const reverseMat = new THREE.MeshBasicMaterial({ color: 0xf4f6ff, transparent: true, opacity: 0.0 });

  for (const sx of [-hw, hw]) {
    const hlMesh = new THREE.Mesh(lensGeo, headlightMat);
    hlMesh.position.set(sx, 0.68, -hl - 0.02);
    wrapper.add(hlMesh);
    const poolMesh = new THREE.Mesh(poolGeo, headlightPoolMat);
    poolMesh.position.set(sx * 0.85, 0.03, -hl - 2.6);
    wrapper.add(poolMesh);
    const brMesh = new THREE.Mesh(tailGeo, brakeMat);
    brMesh.position.set(sx, 0.72, hl + 0.02);
    wrapper.add(brMesh);
    const rvMesh = new THREE.Mesh(tailGeo, reverseMat);
    rvMesh.position.set(sx * 0.62, 0.72, hl + 0.025);
    wrapper.add(rvMesh);
  }
  rig.headlightMat = headlightMat;
  rig.headlightPoolMat = headlightPoolMat;
  rig.brakeMat = brakeMat;
  rig.reverseMat = reverseMat;
  if (Array.isArray(disposables)) {
    disposables.push(lensGeo, tailGeo, poolGeo, headlightMat, headlightPoolMat, brakeMat, reverseMat);
  }
}

/**
 * Apply one frame of driving motion to a 1984 GLB vehicle rig (zero allocations).
 */
export function syncVehicleGlbRig(rig, {
  x = 0,
  y = 0,
  z = 0,
  yaw = 0,
  speed = 0,
  steerAngle = 0,
  throttle = 0,
  headlightsOn = false,
  nightAmount = 0,
  reducedMotion = false,
  dt = 0
} = {}) {
  if (!rig?.group) return;
  rig.group.position.set(x, y, z);
  rig.group.rotation.y = -yaw;
  const radius = rig.wheelRadius || 0.32;
  const delta = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const spd = Number.isFinite(speed) ? speed : 0;
  const dSpin = spd * delta / radius;
  rig.wheelRollAngle = (rig.wheelRollAngle || 0) - dSpin;
  const steerYaw = -(Number.isFinite(steerAngle) ? steerAngle : 0) * 0.85;

  // Damped body suspension pitch (accel/brake) and roll (steering).
  if (rig.bodyVisual) {
    if (reducedMotion || delta <= 0) {
      rig.suspPitch = 0;
      rig.suspRoll = 0;
    } else {
      const accel = (spd - (rig.prevSpeed || 0)) / Math.max(0.016, delta);
      const targetPitch = Math.max(-0.032, Math.min(0.032, -accel * 0.0022));
      const targetRoll = Math.max(-0.04, Math.min(0.04, -(Number.isFinite(steerAngle) ? steerAngle : 0) * Math.min(1, Math.abs(spd) / 8) * 0.065));
      const k = 1 - Math.exp(-8 * delta);
      rig.suspPitch = (rig.suspPitch || 0) + (targetPitch - (rig.suspPitch || 0)) * k;
      rig.suspRoll = (rig.suspRoll || 0) + (targetRoll - (rig.suspRoll || 0)) * k;
    }
    rig.bodyVisual.rotation.x = rig.suspPitch;
    rig.bodyVisual.rotation.z = rig.suspRoll;
  }
  rig.prevSpeed = spd;

  // Dusk/night headlights + brake & reverse tail lights.
  const lightAmt = headlightsOn ? Math.max(0.65, Math.min(1, nightAmount + 0.35)) : (nightAmount > 0.32 ? Math.min(1, (nightAmount - 0.32) / 0.45) : 0);
  if (rig.headlightMat) rig.headlightMat.opacity = lightAmt * 0.92;
  if (rig.headlightPoolMat) rig.headlightPoolMat.opacity = lightAmt * 0.24;
  const braking = throttle < -0.05 && spd > 0.25;
  const reversing = spd < -0.2;
  if (rig.brakeMat) rig.brakeMat.opacity = braking ? 0.95 : (lightAmt * 0.48);
  if (rig.reverseMat) rig.reverseMat.opacity = reversing ? 0.9 : 0.0;

  if (Array.isArray(rig.wheels)) {
    for (let i = 0; i < rig.wheels.length; i += 1) {
      rig.wheels[i].rotation.x = rig.wheelRollAngle;
    }
  }
  if (Array.isArray(rig.frontWheels)) {
    for (let i = 0; i < rig.frontWheels.length; i += 1) {
      rig.frontWheels[i].rotation.y = steerYaw;
    }
  }
  if (
    rig.steeringWheel &&
    rig.steeringWheelRestQuat &&
    rig.steeringWheelSpinQuat &&
    rig.steeringWheelAxis
  ) {
    rig.steeringWheel.quaternion
      .copy(rig.steeringWheelRestQuat)
      .multiply(rig.steeringWheelSpinQuat.setFromAxisAngle(
        rig.steeringWheelAxis,
        -(Number.isFinite(steerAngle) ? steerAngle : 0) * (rig.steeringRatio || 2.2)
      ));
  }
}

/**
 * Ground a cloned GLB vehicle root cleanly at Y=0 and enable shadows on meshes.
 */
function prepareVehicleWrapper(THREE, root, name) {
  const wrapper = new THREE.Group();
  wrapper.name = name;
  const clone = root.clone(true);
  clone.traverse?.(node => {
    if (node.isMesh) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });
  wrapper.add(clone);
  wrapper.updateMatrixWorld?.(true);
  return wrapper;
}

export function createBrooklynVehicles1984Controller({
  THREE,
  parent,
  assetLoader = null,
  enabled = true,
  heroCarData = null,
  heroRig = null,
  parkedCars = [],
  hideParkedCarSlot = null,
  drivableCarRigs = null,
  streetSurfaceY = null,
  isGreenpointPrimary = false,
  disposables = null
} = {}) {
  const active = Boolean(enabled) && Boolean(THREE) && Boolean(parent) && Boolean(assetLoader) && !isGreenpointPrimary;
  const wrappers = [];
  let disposed = false;
  let loadedCount = 0;

  async function load() {
    if (!active || disposed) return false;
    const roadYAt = x => (typeof streetSurfaceY === "function" ? streetSurfaceY(x) : 0.02);

    const results = await Promise.allSettled(
      BROOKLYN_VEHICLES_1984.map(spec => assetLoader.loadOptionalGltf(spec.id))
    );
    if (disposed) return false;

    BROOKLYN_VEHICLES_1984.forEach((spec, idx) => {
      const res = results[idx];
      const gltfRoot = res?.status === "fulfilled" ? res.value : null;
      if (!gltfRoot) return;

      if (spec.role === "hero" && heroCarData && Array.isArray(heroCarData.position)) {
        const wrapper = prepareVehicleWrapper(THREE, gltfRoot, spec.id);
        const [hx, , hz] = heroCarData.position;
        const hy = roadYAt(hx);
        wrapper.position.set(hx, hy, hz);
        wrapper.rotation.y = -(heroCarData.yaw || 0);
        parent.add(wrapper);
        wrappers.push(wrapper);

        // Hide procedural hero sedan only once GLB succeeded.
        if (heroRig?.group) heroRig.group.visible = false;
        const handles = createVehicleGlbRigHandles(THREE, wrapper, { wheelRadius: spec.wheelRadius });
        attachVehicleLights(THREE, wrapper, handles, spec, disposables);
        if (handles && drivableCarRigs instanceof Map) {
          drivableCarRigs.set(heroCarData.id || "hero-sedan", handles);
        }
        loadedCount += 1;
        return;
      }

      if (Number.isInteger(spec.parkedSlotIndex) && parkedCars[spec.parkedSlotIndex]) {
        const slot = parkedCars[spec.parkedSlotIndex];
        const [px, , pz] = slot.position;
        const py = roadYAt(px);
        const wrapper = prepareVehicleWrapper(THREE, gltfRoot, `${spec.id}-slot-${spec.parkedSlotIndex}`);
        wrapper.position.set(px, py, pz);
        wrapper.rotation.y = -(slot.yaw || 0);
        parent.add(wrapper);
        wrappers.push(wrapper);
        const handles = createVehicleGlbRigHandles(THREE, wrapper, { wheelRadius: spec.wheelRadius });
        attachVehicleLights(THREE, wrapper, handles, spec, disposables);
        if (handles && drivableCarRigs instanceof Map) {
          const carId = spec.role === "parked-taxi"
            ? `taxi-1984-slot-${spec.parkedSlotIndex}`
            : `wagon-1984-slot-${spec.parkedSlotIndex}`;
          drivableCarRigs.set(carId, handles);
        }
        if (typeof hideParkedCarSlot === "function") hideParkedCarSlot(spec.parkedSlotIndex);
        loadedCount += 1;
      }
    });

    return loadedCount > 0;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const w of wrappers) {
      if (w.parent) w.parent.remove(w);
    }
    wrappers.length = 0;
  }

  return {
    enabled: active,
    load,
    dispose,
    getLoadedCount: () => loadedCount,
    getState: () => ({ enabled: active, loadedCount, mounted: wrappers.length })
  };
}
