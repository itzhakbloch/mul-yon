// Realistic Three.js orbital vertical slice for real-world:space:solar-orbit.
// Thin orchestrator: builds modular space-* bodies, station, craft, starfield,
// and FX, then updates deterministic visuals with preallocated state.

import { buildSpaceZone, getStationPosition } from "../biomes/space-scene.js";
import { getOrbitalPosition, isFloat32Safe } from "../biomes/orbital-mechanics.js";
import {
  createSpaceshipState,
  getSpaceshipCameraHints,
  stepSpaceship
} from "../vehicles/spaceship-controller.js";
import { normalizeControlInput } from "../vehicles/vehicle-contract.js";
import { normalizePortalList } from "./portal-normalizer.js";
import { disposeSceneResources } from "./disposal.js";
import {
  SPACE_CAMERA_MODES,
  SPACE_LAYOUT,
  SPACE_STAR_EXTRA_COUNT,
  clamp,
  writeCometPose,
  writeLocalOffset,
  writeQuatForward,
  writeQuatUp,
  writeThrusterStateVisual
} from "./space-config.js";
import { createSpaceTextures } from "./space-textures.js";
import {
  buildNebulaGlow,
  buildStarfieldPoints,
  buildSunDisc,
  updateNebulaGlow
} from "./space-starfield.js";
import {
  buildAsteroidBelt,
  buildEarthSystem,
  buildMoonMesh,
  buildRingedGasGiant,
  updateAsteroidBelt
} from "./space-bodies.js";
import { buildOrbitalStation } from "./space-station.js";
import {
  applyProbeCometVisual,
  applySpaceshipThrusterVisuals,
  buildProbeComet,
  buildSpaceshipGroup
} from "./space-craft.js";
import { buildPortalBeacon, buildWarpCorridor } from "./space-fx.js";

export function createSpaceSceneAdapter({ THREE, data, reducedMotion = false, actions = {} }) {
  const disposables = [];
  const built = buildSpaceZone(data);
  if (!built.ok || !built.zone) {
    throw new Error(`Invalid space world: ${(built.errors || ["unknown error"]).join("; ")}`);
  }
  const zone = built.zone;
  const normalizedPortals = normalizePortalList(data.portals ?? [], {
    sourceRealmType: data.realm ?? "real-world"
  }).portals;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02040a);

  // Calibrated frustum: near/far ratio = 32,000 for crisp 24-bit depth precision (zero z-fighting)
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.5, 16000);

  // Strong solar directional key light + subtle Earthshine bounce
  const sunDir = new THREE.Vector3(0.72, 0.36, 0.58).normalize();
  const sunLight = new THREE.DirectionalLight(0xfff5e4, 3.15);
  sunLight.position.copy(sunDir).multiplyScalar(4500);
  scene.add(sunLight);

  const earthBounce = new THREE.HemisphereLight(0x4676b8, 0x16243c, 0.62);
  scene.add(earthBounce);
  // Subtle aft rim light so the player spaceship fuselage reads crisply in shadow
  const shipFillLight = new THREE.DirectionalLight(0x78b0f0, 0.68);
  shipFillLight.position.set(-0.4, 0.6, 1.0).multiplyScalar(1200);
  scene.add(shipFillLight);

  const textures = createSpaceTextures(THREE, disposables);
  const earthAnchor = SPACE_LAYOUT.earthWorldAnchor;
  const stationOffset = SPACE_LAYOUT.stationVisualOffset;
  const moonOffset = SPACE_LAYOUT.moonVisualOffset;
  const gasGiantAnchor = SPACE_LAYOUT.gasGiant.worldAnchor;

  const sunDisc = buildSunDisc(THREE, textures.corona, sunDir, disposables);
  scene.add(sunDisc.group);

  // 1. Multi-hue twinkling starfield + layered nebula glow sprites
  const pixelRatio = typeof window !== "undefined" && Number.isFinite(window.devicePixelRatio)
    ? window.devicePixelRatio
    : 1;
  const starfieldObj = buildStarfieldPoints(THREE, zone.starfield, reducedMotion, disposables, pixelRatio);
  scene.add(starfieldObj.points);
  const nebula = buildNebulaGlow(THREE, textures.nebula, disposables);
  scene.add(nebula.group);

  // 2. Layered PBR Earth + dual cloud shells + Fresnel Rayleigh atmosphere halo
  const earthSystem = buildEarthSystem(
    THREE,
    textures.earth,
    SPACE_LAYOUT.earthRadius,
    sunDir,
    disposables
  );
  scene.add(earthSystem.group);

  // 3. Cratered PBR Moon driven by analytic orbital-mechanics.js
  const moonBody = zone.orbitalBodies.find(b => b.id === "moon") ?? null;
  const moonMesh = buildMoonMesh(THREE, textures.moon, disposables);
  scene.add(moonMesh);

  // 4. Tilted multi-band ringed gas giant anchored in distant sunlit sky
  const gasGiant = buildRingedGasGiant(
    THREE,
    textures.gasGiant,
    textures.ringBands,
    sunDir,
    disposables
  );
  scene.add(gasGiant.group);

  // 5. InstancedMesh tumbling asteroid belt at a safe sightline distance
  const asteroidBelt = buildAsteroidBelt(THREE, disposables);
  scene.add(asteroidBelt.mesh);

  // 6. Metallic PBR orbital station / relay hub
  const stationSpec = zone.stations.stations[0] ?? {
    id: "orbital-station-alpha",
    orbitRadius: 1200,
    periodSeconds: 5400,
    phaseAtEpoch: 0.2,
    inclination: 0.05
  };
  const stationEpochPos = getStationPosition(stationSpec, 0);
  const stationObj = buildOrbitalStation(THREE, textures.station, disposables);
  scene.add(stationObj.group);

  // 7. Local warp corridor rings & portal beacons (gracefully refused targets still render)
  const warp = buildWarpCorridor(THREE, disposables);
  scene.add(warp.group);
  const portalVisualAnchors = normalizedPortals.map((p, i) => ({
    portal: p,
    worldPos: i === 0 ? { x: 110, y: 24, z: -210 } : { x: -115, y: -12, z: -165 },
    color: i === 0 ? 0x62e2ff : 0xffc66e
  }));
  const portalBeacons = portalVisualAnchors.map(entry => {
    const beacon = buildPortalBeacon(THREE, entry.portal, entry.worldPos, entry.color, disposables);
    scene.add(beacon.group);
    return { ...beacon, worldPos: entry.worldPos, local: { x: 0, y: 0, z: 0 } };
  });

  // 8. Player spaceship (pure quaternion flight via stepSpaceship) + drifting probe/comet
  const shipRig = buildSpaceshipGroup(THREE, textures.station, textures.corona, disposables);
  scene.add(shipRig.group);
  const comet = buildProbeComet(THREE, textures.cometTail, textures.corona, disposables);
  scene.add(comet.group);

  let shipState = createSpaceshipState({
    position: zone.spawn.position,
    mode: "assisted",
    regime: "orbit"
  });
  let cameraModeIndex = 0;
  let simTime = 0;
  let rebasedSafe = true;
  const lastRebasedOrigin = { x: 0, y: 0, z: 0 };

  // Reuse the controller's camera FOV contract without allocating hints per frame
  const initialHints = getSpaceshipCameraHints(shipState);
  const cameraFovs = {
    "third-person": initialHints["third-person"].fov,
    "first-person": initialHints["first-person"].fov,
    overhead: initialHints.overhead.fov
  };

  // Precomputed epoch offsets so Moon and station frame cleanly at t = 0
  const moonEpochRaw = moonBody ? getOrbitalPosition(moonBody.orbit, 0) : { x: 0, y: 0, z: 0 };
  const moonCurrent = { x: moonEpochRaw.x, y: moonEpochRaw.y, z: moonEpochRaw.z };
  let moonSampleTime = 0;
  const stationWorld = { x: 0, y: 0, z: 0 };
  const stationLocal = { x: 0, y: 0, z: 0 };
  const moonWorld = { x: 0, y: 0, z: 0 };
  const moonLocal = { x: 0, y: 0, z: 0 };
  const earthLocal = { x: 0, y: 0, z: 0 };
  const gasLocal = { x: 0, y: 0, z: 0 };
  const cometPose = { x: 0, y: 0, z: 0, rotationY: 0, tailAngle: 0, glowOpacity: 0, headScale: 1 };
  const plumeVisual = {
    intensity: 0,
    normalized: 0,
    scale: 1,
    coreScale: 1,
    glowScale: 1,
    opacity: 1,
    coreOpacity: 1,
    r: 1,
    g: 1,
    b: 1,
    coreR: 1,
    coreG: 1,
    coreB: 1
  };

  const tmpFwd = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpTarget = new THREE.Vector3();
  const tmpCamPos = new THREE.Vector3();
  const smoothCamPos = new THREE.Vector3(0, 2.2, 9.5);

  function update(delta, _time, rawInput = {}) {
    const dt = clamp(Number.isFinite(delta) ? delta : 0.016, 0, 0.05);
    simTime += dt;
    starfieldObj.uniforms.uTime.value = simTime;

    const ctrl = normalizeControlInput(rawInput, { event: rawInput?.event });
    const lookDx = Number.isFinite(rawInput?.lookX) ? rawInput.lookX : 0;
    const lookDy = Number.isFinite(rawInput?.lookY) ? rawInput.lookY : 0;

    // Combine keyboard steering with mouse drag / look deltas
    const yawInput = clamp(-ctrl.steer - lookDx * 0.035, -1, 1);
    const pitchInput = clamp(-ctrl.pitch - lookDy * 0.035, -1, 1);

    shipState = stepSpaceship(
      shipState,
      {
        throttle: ctrl.throttle,
        yaw: yawInput,
        pitch: pitchInput,
        roll: -ctrl.roll,
        brake: ctrl.brake,
        boost: ctrl.boost
      },
      { regime: "orbit", atmosphereDensity: 0 },
      dt
    );

    const shipPos = shipState.position;
    lastRebasedOrigin.x = shipPos.x;
    lastRebasedOrigin.y = shipPos.y;
    lastRebasedOrigin.z = shipPos.z;

    // Floating-origin rebase: express all world anchors relative to the ship origin
    writeLocalOffset(earthLocal, earthAnchor, shipPos);
    earthSystem.group.position.set(earthLocal.x, earthLocal.y, earthLocal.z);
    earthSystem.earthSphere.rotation.y += (reducedMotion ? 0.002 : 0.012) * dt;
    earthSystem.cloudSphere.rotation.y += (reducedMotion ? 0.003 : 0.018) * dt;
    earthSystem.cloudHigh.rotation.y -= (reducedMotion ? 0.0015 : 0.009) * dt;

    if (moonBody && simTime - moonSampleTime >= 0.5) {
      const cur = getOrbitalPosition(moonBody.orbit, simTime);
      moonCurrent.x = cur.x;
      moonCurrent.y = cur.y;
      moonCurrent.z = cur.z;
      moonSampleTime = simTime;
    }
    moonWorld.x = moonOffset.x + (moonCurrent.x - moonEpochRaw.x) * 0.08;
    moonWorld.y = moonOffset.y + (moonCurrent.y - moonEpochRaw.y) * 0.08;
    moonWorld.z = moonOffset.z + (moonCurrent.z - moonEpochRaw.z) * 0.08;
    writeLocalOffset(moonLocal, moonWorld, shipPos);
    moonMesh.position.set(moonLocal.x, moonLocal.y, moonLocal.z);
    moonMesh.rotation.y += (reducedMotion ? 0.0012 : 0.004) * dt;

    writeLocalOffset(gasLocal, gasGiantAnchor, shipPos);
    gasGiant.group.position.set(gasLocal.x, gasLocal.y, gasLocal.z);
    gasGiant.planet.rotation.y += (reducedMotion ? 0.004 : 0.03) * dt;

    const stationCurrent = getStationPosition(stationSpec, simTime);
    stationWorld.x = stationOffset.x + (stationCurrent.x - stationEpochPos.x) * 0.25;
    stationWorld.y = stationOffset.y + (stationCurrent.y - stationEpochPos.y) * 0.25;
    stationWorld.z = stationOffset.z + (stationCurrent.z - stationEpochPos.z) * 0.25;
    writeLocalOffset(stationLocal, stationWorld, shipPos);
    rebasedSafe = isFloat32Safe(stationLocal.x) && isFloat32Safe(stationLocal.y) && isFloat32Safe(stationLocal.z);
    stationObj.group.position.set(stationLocal.x, stationLocal.y, stationLocal.z);
    stationObj.habGroup.rotation.x += (reducedMotion ? 0.04 : 0.22) * dt;
    stationObj.dockRingGroup.rotation.x += (reducedMotion ? 0.09 : 0.38) * dt;
    const beaconPulse = Math.floor(simTime * 2.4);
    for (let i = 0; i < stationObj.beacons.length; i += 1) {
      stationObj.beacons[i].visible = (beaconPulse + i) % 3 !== 0;
    }
    const navRate = reducedMotion ? 0.9 : 1.8;
    for (let i = 0; i < stationObj.navLights.length; i += 1) {
      const light = stationObj.navLights[i];
      light.visible = Math.floor(simTime * navRate + light.userData.phase) % 4 < 2;
    }

    asteroidBelt.mesh.position.set(-shipPos.x, -shipPos.y, -shipPos.z);
    updateAsteroidBelt(asteroidBelt, simTime, reducedMotion);

    const warpSpin = reducedMotion ? 0.3 : 1;
    for (let i = 0; i < warp.rings.length; i += 1) {
      warp.rings[i].rotation.z = simTime * (0.28 + i * 0.06) * warpSpin;
    }
    for (let i = 0; i < portalBeacons.length; i += 1) {
      const beacon = portalBeacons[i];
      writeLocalOffset(beacon.local, beacon.worldPos, shipPos);
      beacon.group.position.set(beacon.local.x, beacon.local.y, beacon.local.z);
      beacon.outer.rotation.z = simTime * 0.35 * warpSpin;
      beacon.inner.rotation.z = -simTime * 0.55 * warpSpin;
      beacon.midRing.rotation.z = simTime * 0.2 * warpSpin;
    }

    // Spaceship stays at GPU origin (0,0,0), oriented strictly via quaternion (zero gimbal lock)
    const q = shipState.orientation;
    shipRig.group.position.set(0, 0, 0);
    shipRig.group.quaternion.set(q.x, q.y, q.z, q.w);
    writeThrusterStateVisual(plumeVisual, shipState, simTime, reducedMotion);
    applySpaceshipThrusterVisuals(shipRig, plumeVisual);
    writeCometPose(cometPose, simTime, reducedMotion);
    comet.group.position.set(cometPose.x - shipPos.x, cometPose.y - shipPos.y, cometPose.z - shipPos.z);
    applyProbeCometVisual(comet, cometPose);

    updateNebulaGlow(nebula, simTime, reducedMotion);

    // Quaternion-derived chase / cockpit / overhead camera (zero gimbal lock)
    const mode = SPACE_CAMERA_MODES[cameraModeIndex];
    writeQuatForward(tmpFwd, q);
    writeQuatUp(tmpUp, q);
    if (mode === "first-person") {
      shipRig.group.visible = false;
      camera.fov = cameraFovs["first-person"];
      camera.position.copy(tmpFwd).multiplyScalar(1.1).addScaledVector(tmpUp, 0.48);
      tmpTarget.copy(camera.position).addScaledVector(tmpFwd, 40);
      camera.up.copy(tmpUp);
      camera.lookAt(tmpTarget);
    } else if (mode === "overhead") {
      shipRig.group.visible = true;
      camera.fov = cameraFovs.overhead;
      tmpCamPos.copy(tmpUp).multiplyScalar(18).addScaledVector(tmpFwd, -10);
      smoothCamPos.lerp(tmpCamPos, dt === 0 ? 1 : 1 - Math.exp(-8 * dt));
      camera.position.copy(smoothCamPos);
      camera.up.copy(tmpFwd);
      camera.lookAt(0, 0, 0);
    } else {
      shipRig.group.visible = true;
      camera.fov = cameraFovs["third-person"];
      tmpCamPos.copy(tmpFwd).multiplyScalar(-12.2).addScaledVector(tmpUp, 3.1);
      smoothCamPos.lerp(tmpCamPos, dt === 0 ? 1 : 1 - Math.exp(-9 * dt));
      camera.position.copy(smoothCamPos);
      tmpTarget.copy(tmpFwd).multiplyScalar(28).addScaledVector(tmpUp, 0.5);
      camera.up.copy(tmpUp);
      camera.lookAt(tmpTarget);
    }
    camera.updateProjectionMatrix();

    // Sky layers stay infinitely centered around the camera
    starfieldObj.points.position.copy(camera.position);
    nebula.group.position.copy(camera.position);
    sunDisc.group.position.copy(camera.position).add(sunDisc.offset);
  }

  function handleKeyAction(code) {
    if (code === "KeyV") {
      cameraModeIndex = (cameraModeIndex + 1) % SPACE_CAMERA_MODES.length;
      actions.showInteractionMessage?.(`Camera: ${SPACE_CAMERA_MODES[cameraModeIndex]}`);
      return true;
    }
    if (code === "KeyI") {
      shipState.mode = shipState.mode === "assisted" ? "inertial" : "assisted";
      actions.showInteractionMessage?.(`Flight mode: ${shipState.mode}`);
      return true;
    }
    return false;
  }

  function getNearbyPrompt() {
    for (const b of portalBeacons) {
      const dist = Math.hypot(
        shipState.position.x - b.worldPos.x,
        shipState.position.y - b.worldPos.y,
        shipState.position.z - b.worldPos.z
      );
      if (dist <= 48) {
        return {
          id: `portal-${b.portal.id}`,
          label: `${b.portal.label.toUpperCase()} · TRANSIT`,
          keyHint: "E",
          onTrigger: () => actions.transitionThroughPortal?.(b.portal)
        };
      }
    }
    return null;
  }

  function triggerPortal(portalId) {
    const portal = normalizedPortals.find(p => p.id === portalId) ?? null;
    if (!portal) return false;
    actions.transitionThroughPortal?.(portal);
    return true;
  }

  function getTelemetryText() {
    const speed = Math.hypot(shipState.velocity.x, shipState.velocity.y, shipState.velocity.z);
    return `ORBIT · ${speed.toFixed(1)} m/s · ${shipState.mode.toUpperCase()} · X ${shipState.position.x.toFixed(0)} · Z ${shipState.position.z.toFixed(0)}`;
  }

  function getDiagnostics() {
    const q = shipState.orientation;
    return {
      environment: "space",
      worldId: zone.worldId,
      position: [shipState.position.x, shipState.position.y, shipState.position.z],
      orientation: { x: q.x, y: q.y, z: q.z, w: q.w },
      quatLength: Math.hypot(q.x, q.y, q.z, q.w),
      flightMode: shipState.mode,
      cameraMode: SPACE_CAMERA_MODES[cameraModeIndex],
      float32Safe: rebasedSafe,
      rebasedOrigin: { ...lastRebasedOrigin },
      layerDetails: { ...textures.layered },
      counts: {
        stars: zone.starfield.stars.length + SPACE_STAR_EXTRA_COUNT,
        bodies: zone.orbitalBodies.length,
        stations: zone.stations.stations.length,
        portals: normalizedPortals.length,
        asteroids: asteroidBelt.count,
        gasGiants: 1,
        ringBands: gasGiant.rings.length,
        nebulaSprites: nebula.sprites.length,
        probeComets: 1
      },
      portals: normalizedPortals.map(p => ({ id: p.id, targetRef: p.targetRef, realmGate: p.realmGate }))
    };
  }

  update(0, 0, {});

  return {
    scene,
    camera,
    update,
    handleKeyAction,
    getNearbyPrompt,
    triggerPortal,
    getTelemetryText,
    getDiagnostics,
    dispose() {
      disposeSceneResources(scene, disposables);
    }
  };
}
