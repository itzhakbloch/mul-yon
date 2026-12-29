// Data-driven Three.js space scene with a realm-safe portal anchor layer.
// The solar-orbit baseline remains visually identical: its layout resolves to
// the original orbital anchors, ring bands, belt seed/count, and beacon poses.
// New worlds supply world.spaceLayout (or body visual overrides) and portals.

import { buildSpaceZone, getStationPosition } from "../../../../src/biomes/space-scene.js";
import { getOrbitalPosition, isFloat32Safe } from "../../../../src/biomes/orbital-mechanics.js";
import {
  createSpaceshipState,
  getSpaceshipCameraHints,
  stepSpaceship
} from "../../../../src/vehicles/spaceship-controller.js";
import { normalizeControlInput } from "../../../../src/vehicles/vehicle-contract.js";
import { disposeSceneResources } from "../../../../src/core/engine/disposal.js";
import {
  SPACE_CAMERA_MODES,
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
import { buildWarpCorridor } from "./space-fx.js";
import { normalizeSpaceLayout } from "./space-layout.js";
import {
  BROOKLYN_WEBGL1_PORTAL_ID,
  BROOKLYN_WEBGL1_TARGET,
  buildPortalAnchor,
  createPortalPolicy,
  createPortalRegistry,
  normalizeSpacePortalList,
  PORTAL_COLOR_PALETTE
} from "./space-portals.js";

export function createSpaceSceneAdapter({ THREE, data, reducedMotion = false, actions = {}, portalPolicy = null }) {
  const disposables = [];
  const built = buildSpaceZone(data);
  if (!built.ok || !built.zone) {
    throw new Error(`Invalid space world: ${(built.errors || ["unknown error"]).join("; ")}`);
  }
  const zone = built.zone;
  const layout = normalizeSpaceLayout(data, zone);

  const policy = createPortalPolicy(portalPolicy ?? data.portalPolicy ?? null);
  const portalSource = Array.isArray(data.portals) ? [...data.portals] : [];
  const isSolarOrigin = zone.worldId === policy.legacySourceWorldId || data.id === "solar-orbit";
  if (isSolarOrigin && !portalSource.some(portal => portal?.id === BROOKLYN_WEBGL1_PORTAL_ID)) {
    portalSource.push({
      id: BROOKLYN_WEBGL1_PORTAL_ID,
      label: "Classic Brooklyn (WebGL 1)",
      targetWorldId: BROOKLYN_WEBGL1_TARGET,
      position: [0, 0, 3000]
    });
  }
  const normalizedPortals = normalizeSpacePortalList(portalSource, {
    sourceRealmType: data.realm ?? zone.realm ?? "real-world",
    targetRealmTypes: data.portalTargetRealms ?? {}
  });
  if (!normalizedPortals.ok) {
    throw new Error(`Invalid space portals: ${normalizedPortals.errors.join("; ")}`);
  }
  const portalEntries = normalizedPortals.portals.map((portal, index) => {
    const anchor = layout.portalAnchors?.[portal.id] ?? portal.position;
    const anchorPosition = Array.isArray(anchor)
      ? [...anchor]
      : [anchor.x, anchor.y, anchor.z];
    return {
      ...portal,
      anchorPosition,
      effectiveColor: portal.color ?? PORTAL_COLOR_PALETTE[index % PORTAL_COLOR_PALETTE.length]
    };
  });
  const registry = createPortalRegistry(portalEntries, {
    policy,
    sourceWorldId: zone.worldId,
    sourceRealmType: zone.realm
  });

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

  const textures = createSpaceTextures(THREE, disposables, {
    ringBands: layout.gasGiant.ringBands
  });

  const sunDisc = buildSunDisc(THREE, textures.corona, sunDir, disposables, {
    name: layout.star.name,
    haloColor: layout.star.haloColor,
    coreColor: layout.star.coreColor,
    haloScale: layout.star.haloScale,
    coreScale: layout.star.coreScale,
    distance: layout.star.distance
  });
  scene.add(sunDisc.group);

  // 1. Multi-hue twinkling starfield + layered nebula glow sprites
  const pixelRatio = typeof window !== "undefined" && Number.isFinite(window.devicePixelRatio)
    ? window.devicePixelRatio
    : 1;
  const starfieldObj = buildStarfieldPoints(THREE, zone.starfield, reducedMotion, disposables, pixelRatio);
  scene.add(starfieldObj.points);
  const nebula = buildNebulaGlow(THREE, textures.nebula, disposables, layout.nebulaSprites);
  scene.add(nebula.group);

  // 2. Layered PBR planet + dual cloud shells + Fresnel Rayleigh atmosphere halo
  let earthSystem = null;
  if (layout.planet.id) {
    earthSystem = buildEarthSystem(
      THREE,
      textures.earth,
      layout.planet.radius,
      sunDir,
      disposables,
      {
        name: `planet-${layout.planet.id}`,
        axialTilt: layout.planet.axialTilt
      }
    );
    scene.add(earthSystem.group);
  }

  // 3. Cratered moon driven by analytic orbital-mechanics.js
  let moonMesh = null;
  if (layout.moon.id) {
    moonMesh = buildMoonMesh(THREE, textures.moon, disposables, {
      name: `planet-${layout.moon.id}`,
      radius: layout.moon.radius
    });
    scene.add(moonMesh);
  }

  // 4. Tilted multi-band ringed gas giant anchored in distant sunlit sky
  let gasGiant = null;
  if (layout.gasGiant.enabled && (layout.gasGiant.id || layout.gasGiant.decorative)) {
    gasGiant = buildRingedGasGiant(
      THREE,
      textures.gasGiant,
      textures.ringBands,
      sunDir,
      disposables,
      {
        spec: layout.gasGiant,
        name: layout.gasGiant.id ? `ringed-${layout.gasGiant.id}` : "ringed-gas-giant"
      }
    );
    scene.add(gasGiant.group);
  }

  // 5. InstancedMesh asteroid belt(s) at a safe sightline distance
  const belts = layout.asteroidBelts.map(belt => {
    const builtBelt = buildAsteroidBelt(THREE, disposables, belt, belt.count, {
      name: belt.name
    });
    scene.add(builtBelt.mesh);
    return builtBelt;
  });

  // 6. Metallic PBR orbital station / relay hub
  let stationObj = null;
  let stationEpochPos = { x: 0, y: 0, z: 0 };
  if (layout.station.enabled && layout.station.spec) {
    stationEpochPos = getStationPosition(layout.station.spec, 0);
    stationObj = buildOrbitalStation(THREE, textures.station, disposables, {
      name: layout.station.id
    });
    scene.add(stationObj.group);
  }

  // 7. Local warp corridor rings & validated portal anchors
  const warp = buildWarpCorridor(THREE, disposables);
  scene.add(warp.group);
  const portalAnchors = registry.portals.map(portal => {
    const beacon = buildPortalAnchor(THREE, portal, disposables, {
      position: portal.anchorPosition,
      color: portal.effectiveColor,
      state: portal.state,
      radius: portal.radius
    });
    scene.add(beacon.group);
    return {
      ...beacon,
      portal,
      worldPos: {
        x: portal.anchorPosition[0],
        y: portal.anchorPosition[1],
        z: portal.anchorPosition[2]
      },
      local: { x: 0, y: 0, z: 0 }
    };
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

  // Precomputed epoch offsets so bodies frame cleanly at t = 0
  const moonEpochRaw = layout.moon.orbit ? getOrbitalPosition(layout.moon.orbit, 0) : { x: 0, y: 0, z: 0 };
  const moonCurrent = { x: moonEpochRaw.x, y: moonEpochRaw.y, z: moonEpochRaw.z };
  let moonSampleTime = 0;
  const gasEpochRaw = layout.gasGiant.orbit ? getOrbitalPosition(layout.gasGiant.orbit, 0) : { x: 0, y: 0, z: 0 };
  const gasCurrent = { x: gasEpochRaw.x, y: gasEpochRaw.y, z: gasEpochRaw.z };
  let gasSampleTime = 0;
  const stationWorld = { x: 0, y: 0, z: 0 };
  const stationLocal = { x: 0, y: 0, z: 0 };
  const moonWorld = { x: 0, y: 0, z: 0 };
  const moonLocal = { x: 0, y: 0, z: 0 };
  const gasWorld = { x: 0, y: 0, z: 0 };
  const gasLocal = { x: 0, y: 0, z: 0 };
  const earthLocal = { x: 0, y: 0, z: 0 };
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
    if (earthSystem) {
      writeLocalOffset(earthLocal, layout.planet.worldAnchor, shipPos);
      earthSystem.group.position.set(earthLocal.x, earthLocal.y, earthLocal.z);
      earthSystem.earthSphere.rotation.y += (reducedMotion ? layout.planet.reducedSpinSpeed : layout.planet.spinSpeed) * dt;
      earthSystem.cloudSphere.rotation.y += (reducedMotion ? layout.planet.reducedCloudSpinSpeed : layout.planet.cloudSpinSpeed) * dt;
      earthSystem.cloudHigh.rotation.y -= (reducedMotion ? layout.planet.reducedCloudHighSpinSpeed : layout.planet.cloudHighSpinSpeed) * dt;
    }

    if (moonMesh && layout.moon.orbit) {
      if (simTime - moonSampleTime >= 0.5) {
        const cur = getOrbitalPosition(layout.moon.orbit, simTime);
        moonCurrent.x = cur.x;
        moonCurrent.y = cur.y;
        moonCurrent.z = cur.z;
        moonSampleTime = simTime;
      }
      moonWorld.x = layout.moon.worldAnchor.x + (moonCurrent.x - moonEpochRaw.x) * layout.moon.visualOrbitScale;
      moonWorld.y = layout.moon.worldAnchor.y + (moonCurrent.y - moonEpochRaw.y) * layout.moon.visualOrbitScale;
      moonWorld.z = layout.moon.worldAnchor.z + (moonCurrent.z - moonEpochRaw.z) * layout.moon.visualOrbitScale;
      writeLocalOffset(moonLocal, moonWorld, shipPos);
      moonMesh.position.set(moonLocal.x, moonLocal.y, moonLocal.z);
      moonMesh.rotation.y += (reducedMotion ? layout.moon.reducedSpinSpeed : layout.moon.spinSpeed) * dt;
    } else if (moonMesh) {
      writeLocalOffset(moonLocal, layout.moon.worldAnchor, shipPos);
      moonMesh.position.set(moonLocal.x, moonLocal.y, moonLocal.z);
      moonMesh.rotation.y += (reducedMotion ? layout.moon.reducedSpinSpeed : layout.moon.spinSpeed) * dt;
    }

    if (gasGiant) {
      if (layout.gasGiant.orbit) {
        if (simTime - gasSampleTime >= 0.5) {
          const cur = getOrbitalPosition(layout.gasGiant.orbit, simTime);
          gasCurrent.x = cur.x;
          gasCurrent.y = cur.y;
          gasCurrent.z = cur.z;
          gasSampleTime = simTime;
        }
        gasWorld.x = layout.gasGiant.worldAnchor.x + (gasCurrent.x - gasEpochRaw.x) * layout.gasGiant.visualOrbitScale;
        gasWorld.y = layout.gasGiant.worldAnchor.y + (gasCurrent.y - gasEpochRaw.y) * layout.gasGiant.visualOrbitScale;
        gasWorld.z = layout.gasGiant.worldAnchor.z + (gasCurrent.z - gasEpochRaw.z) * layout.gasGiant.visualOrbitScale;
      } else {
        gasWorld.x = layout.gasGiant.worldAnchor.x;
        gasWorld.y = layout.gasGiant.worldAnchor.y;
        gasWorld.z = layout.gasGiant.worldAnchor.z;
      }
      writeLocalOffset(gasLocal, gasWorld, shipPos);
      gasGiant.group.position.set(gasLocal.x, gasLocal.y, gasLocal.z);
      gasGiant.planet.rotation.y += (reducedMotion ? layout.gasGiant.reducedSpinSpeed : layout.gasGiant.spinSpeed) * dt;
    }

    if (stationObj && layout.station.spec) {
      const stationCurrent = getStationPosition(layout.station.spec, simTime);
      stationWorld.x = layout.station.worldAnchor.x + (stationCurrent.x - stationEpochPos.x) * layout.station.visualOrbitScale;
      stationWorld.y = layout.station.worldAnchor.y + (stationCurrent.y - stationEpochPos.y) * layout.station.visualOrbitScale;
      stationWorld.z = layout.station.worldAnchor.z + (stationCurrent.z - stationEpochPos.z) * layout.station.visualOrbitScale;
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
    }

    for (const belt of belts) {
      belt.mesh.position.set(-shipPos.x, -shipPos.y, -shipPos.z);
      updateAsteroidBelt(belt, simTime, reducedMotion, belt.spec);
    }

    const warpSpin = reducedMotion ? 0.3 : 1;
    for (let i = 0; i < warp.rings.length; i += 1) {
      warp.rings[i].rotation.z = simTime * (0.28 + i * 0.06) * warpSpin;
    }
    for (let i = 0; i < portalAnchors.length; i += 1) {
      const beacon = portalAnchors[i];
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
    writeCometPose(cometPose, simTime, reducedMotion, layout.comet);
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
    for (const portal of registry.portals) {
      if (portal.state !== "active") continue;
      const distance = Math.hypot(
        shipState.position.x - portal.anchorPosition[0],
        shipState.position.y - portal.anchorPosition[1],
        shipState.position.z - portal.anchorPosition[2]
      );
      if (distance <= 48) {
        return {
          id: `portal-${portal.id}`,
          label: `${portal.label.toUpperCase()} · TRANSIT`,
          keyHint: "E",
          onTrigger: () => actions.transitionThroughPortal?.(portal)
        };
      }
    }
    return null;
  }

  function triggerPortal(portalId) {
    const portal = registry.get(portalId);
    if (!portal || portal.state !== "active") return false;
    actions.transitionThroughPortal?.(portal);
    return true;
  }

  function getTelemetryText() {
    const speed = Math.hypot(shipState.velocity.x, shipState.velocity.y, shipState.velocity.z);
    return `ORBIT · ${speed.toFixed(1)} m/s · ${shipState.mode.toUpperCase()} · X ${shipState.position.x.toFixed(0)} · Z ${shipState.position.z.toFixed(0)}`;
  }

  function getPortals() {
    return registry.portals.map(portal => ({
      ...portal,
      position: [...portal.anchorPosition],
      declaredPosition: [...portal.position]
    }));
  }

  function getNearbyPortals(position, radius = 96) {
    return registry.findNearby(position, radius).map(portal => ({
      ...portal,
      position: [...portal.anchorPosition]
    }));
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
        portals: registry.portals.length,
        asteroids: belts.reduce((sum, belt) => sum + belt.count, 0),
        gasGiants: gasGiant ? 1 : 0,
        ringBands: gasGiant ? layout.gasGiant.ringBands.length : 0,
        nebulaSprites: layout.nebulaSprites.length,
        probeComets: 1
      },
      portals: registry.portals.map(portal => ({
        id: portal.id,
        label: portal.label,
        targetRef: portal.targetWorldId,
        targetRealm: portal.targetRealmType,
        realmGate: Boolean(portal.targetRealmType && portal.targetRealmType !== zone.realm),
        state: portal.state,
        gated: portal.gated,
        reason: portal.reason,
        position: [...portal.anchorPosition],
        declaredPosition: [...portal.position],
        radius: portal.radius,
        color: portal.effectiveColor
      })),
      layout: {
        planet: {
          id: layout.planet.id,
          radius: layout.planet.radius,
          worldAnchor: { ...layout.planet.worldAnchor },
          visualOrbitScale: layout.planet.visualOrbitScale
        },
        moon: {
          id: layout.moon.id,
          radius: layout.moon.radius,
          worldAnchor: { ...layout.moon.worldAnchor },
          visualOrbitScale: layout.moon.visualOrbitScale
        },
        gasGiant: {
          id: layout.gasGiant.id,
          enabled: layout.gasGiant.enabled,
          decorative: layout.gasGiant.decorative,
          radius: layout.gasGiant.radius,
          worldAnchor: { ...layout.gasGiant.worldAnchor },
          ringBands: layout.gasGiant.ringBands.length,
          visualOrbitScale: layout.gasGiant.visualOrbitScale
        },
        station: {
          id: layout.station.id,
          worldAnchor: { ...layout.station.worldAnchor },
          visualOrbitScale: layout.station.visualOrbitScale
        },
        asteroidBelts: layout.asteroidBelts.map(belt => ({
          name: belt.name,
          count: belt.count,
          center: { ...belt.center },
          innerRadius: belt.innerRadius,
          outerRadius: belt.outerRadius,
          seed: belt.seed
        })),
        star: {
          name: layout.star.name,
          haloScale: layout.star.haloScale,
          coreScale: layout.star.coreScale,
          distance: layout.star.distance
        },
        comet: { ...layout.comet }
      }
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
    copyCameraState(outPosition) {
      if (outPosition && outPosition.length >= 3) {
        outPosition[0] = shipState.position.x;
        outPosition[1] = shipState.position.y;
        outPosition[2] = shipState.position.z;
      }
      return true;
    },
    getPortals,
    getNearbyPortals,
    dispose() {
      disposeSceneResources(scene, disposables);
    }
  };
}