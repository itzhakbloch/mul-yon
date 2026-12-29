// Realistic Three.js ocean vertical slice for real-world:ocean:harbor-reef-dive.
// Orchestrates focused ocean modules: surface, flora, fauna, atmosphere, submarine.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { buildUnderwaterZone } from "../../../../src/biomes/underwater-scene.js";
import { createRng } from "../../../../src/biomes/rng.js";
import {
  createSubmarineState,
  getFloodlightDescriptor,
  getSubmarineCameraHints,
  startSonarPing,
  stepSonar,
  stepSubmarine
} from "../../../../src/vehicles/submarine-controller.js";
import { createCameraRigState, getCameraPose, setCameraMode, stepCameraRig } from "../../../../src/core/camera/camera-rig.js";
import { buildShipwreckMesh, buildTerrainMesh } from "../../../../src/expansion-meshes/underwater-meshes.js";
import { normalizeControlInput } from "../../../../src/vehicles/vehicle-contract.js";
import { normalizePortalList } from "../../../../src/core/engine/portal-normalizer.js";
import { disposeSceneResources } from "../../../../src/core/engine/disposal.js";
import {
  createCausticsTexture,
  createCoralTextures,
  createRustedSteelTextures,
  createSeafloorPbrTextures,
  createSubmarineHullTextures,
  createWeatheredWoodTextures
} from "../../../../src/core/engine/procedural-pbr.js";
import { clamp, toThreeGeometry } from "./ocean-common.js";
import { attachCausticsShader } from "./ocean-shaders.js";
import { buildSubmarineGroup } from "./ocean-submarine.js";
import { buildHarborDock, buildSurfaceReturnPortal } from "./ocean-environment.js";
import { buildOceanSurfaceAndShafts } from "./ocean-surface.js";
import { buildOceanFlora } from "./ocean-flora.js";
import { buildOceanFauna } from "./ocean-fauna.js";
import { buildOceanAtmosphere } from "./ocean-atmosphere.js";

export function createOceanSceneAdapter({ THREE, data, reducedMotion = false, actions = {} }) {
  const disposables = [];
  const built = buildUnderwaterZone(data);
  if (!built.ok || !built.zone) {
    throw new Error(`Invalid underwater world: ${(built.errors || ["unknown error"]).join("; ")}`);
  }
  const zone = built.zone;
  const maxDepth = zone.dimensions.maxDepth ?? 42;
  const normalizedPortals = normalizePortalList(data.portals ?? [], {
    sourceRealmType: data.realm ?? "real-world",
    targetRealmTypes: { "greenpoint-1984": "era" }
  }).portals;

  const scene = new THREE.Scene();
  const fogColor = new THREE.Color(0x2f8fa0);
  scene.background = fogColor.clone();
  const fog = new THREE.FogExp2(fogColor.getHex(), 0.018);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.35, 320);

  // Lighting rig
  const sunLight = new THREE.DirectionalLight(0xc8f6ff, 2.35);
  sunLight.position.set(28, 65, 18);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 180;
  sunLight.shadow.camera.left = -85;
  sunLight.shadow.camera.right = 85;
  sunLight.shadow.camera.top = 85;
  sunLight.shadow.camera.bottom = -85;
  sunLight.shadow.bias = -0.0008;
  scene.add(sunLight);
  scene.add(new THREE.HemisphereLight(0x7be0eb, 0x0b2533, 1.15));
  const rimLight = new THREE.DirectionalLight(0x4cb8c8, 0.55);
  rimLight.position.set(-40, 20, -55);
  scene.add(rimLight);

  // Procedural PBR texture sets
  const seafloorTex = createSeafloorPbrTextures(THREE, disposables);
  const causticsTex = createCausticsTexture(THREE, disposables);
  const woodTex = createWeatheredWoodTextures(THREE, disposables);
  const steelTex = createRustedSteelTextures(THREE, disposables);
  const coralTex = createCoralTextures(THREE, disposables);
  const subHullTex = createSubmarineHullTextures(THREE, disposables);

  const causticsUniforms = { uCausticsTex: { value: causticsTex }, uTime: { value: 0 }, uCausticsIntensity: { value: 0.8 } };
  const swayUniforms = { uTime: { value: 0 }, uSwayScale: { value: reducedMotion ? 0.15 : 1.0 } };
  const fishUniforms = { uTime: { value: 0 }, uScale: { value: reducedMotion ? 0.25 : 1.0 } };

  // Seafloor
  const terrainPure = buildTerrainMesh(zone.heightfield, { segments: 64, skirtDepth: 10 });
  const terrainGeo = toThreeGeometry(THREE, terrainPure);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: seafloorTex.map,
    bumpMap: seafloorTex.bumpMap,
    bumpScale: 0.35,
    roughnessMap: seafloorTex.roughnessMap,
    roughness: 0.92,
    metalness: 0.04
  });
  attachCausticsShader(terrainMat, causticsUniforms);
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = "underwater-seafloor";
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  const { surfaceUniforms, shaftUniforms, shaftGroup } = buildOceanSurfaceAndShafts({
    THREE, scene, zone, reducedMotion, causticsTex, fogColor
  });

  // Wrecks
  const wreckGroup = new THREE.Group();
  wreckGroup.name = "shipwrecks";
  for (const wreck of zone.wrecks) {
    const pureWreck = buildShipwreckMesh(wreck);
    const wreckGeo = toThreeGeometry(THREE, pureWreck);
    const tex = wreck.style === "steel-freighter" ? steelTex : woodTex;
    const wreckMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: tex.map,
      bumpMap: tex.bumpMap,
      bumpScale: 0.24,
      roughnessMap: tex.roughnessMap,
      roughness: wreck.style === "steel-freighter" ? 0.68 : 0.88,
      metalness: wreck.style === "steel-freighter" ? 0.55 : 0.06
    });
    attachCausticsShader(wreckMat, causticsUniforms);
    const mesh = new THREE.Mesh(wreckGeo, wreckMat);
    mesh.name = `wreck-${wreck.id}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    wreckGroup.add(mesh);
  }
  scene.add(wreckGroup);

  // Reef boulders framing the opening vista
  const rockGeo = new THREE.DodecahedronGeometry(1, 2);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x5c6864,
    bumpMap: seafloorTex.bumpMap,
    bumpScale: 0.32,
    roughness: 0.94,
    metalness: 0.04
  });
  attachCausticsShader(rockMat, causticsUniforms);
  const rockRng = createRng(7079);
  const rockCount = 34;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockInst.name = "reef-rocks";
  rockInst.receiveShadow = true;
  rockInst.castShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < rockCount; i += 1) {
    const rx = i < 14 ? rockRng.range(-28, 28) : rockRng.range(-90, 90);
    const rz = i < 14 ? rockRng.range(-48, -10) : rockRng.range(-90, 60);
    const sx = rockRng.range(1.2, 4.4);
    const sy = rockRng.range(0.8, 2.8);
    const sz = rockRng.range(1.2, 4.2);
    const ry = zone.heightfield.heightAt(rx, rz);
    dummy.position.set(rx, ry + sy * 0.35, rz);
    dummy.rotation.set(rockRng.range(-0.3, 0.3), rockRng.range(0, Math.PI * 2), rockRng.range(-0.3, 0.3));
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  scene.add(rockInst);

  // Flora, fauna, atmosphere modules
  const flora = buildOceanFlora({ THREE, scene, zone, coralTex, causticsUniforms, swayUniforms });
  const atmosphere = buildOceanAtmosphere({ THREE, scene, zone, reducedMotion, fog, fogColor, surfaceUniforms, sunLight, causticsUniforms, disposables });
  const fauna = buildOceanFauna({ THREE, scene, zone, reducedMotion, fishUniforms });

  // Dock, structures, portal
  scene.add(buildHarborDock(THREE, zone.dock, woodTex, disposables));
  for (const st of zone.structures) {
    const shack = new THREE.Group();
    shack.name = `structure-${st.id}`;
    const stMat = new THREE.MeshStandardMaterial({ map: steelTex.map, bumpMap: steelTex.bumpMap, bumpScale: 0.12, roughness: 0.65, metalness: 0.45 });
    disposables.push(stMat);
    const body = new THREE.Mesh(new THREE.BoxGeometry(5.5, 4.2, 5.5), stMat);
    body.position.set(st.position[0], st.groundY + 2.1, st.position[2]);
    body.castShadow = true;
    body.receiveShadow = true;
    shack.add(body);
    const porthole = new THREE.Mesh(new THREE.CircleGeometry(0.9, 16), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
    porthole.position.set(st.position[0] - 2.78, st.groundY + 2.3, st.position[2]);
    porthole.rotation.y = -Math.PI / 2;
    shack.add(porthole);
    scene.add(shack);
  }

  const portalMeshes = normalizedPortals.map(p => {
    const builtPortal = buildSurfaceReturnPortal(THREE, p, disposables);
    scene.add(builtPortal.group);
    return builtPortal;
  });

  // Player submarine + floodlight + sonar
  const subRig = buildSubmarineGroup(THREE, subHullTex, disposables);
  scene.add(subRig.group);
  const floodlight = new THREE.SpotLight(0xdaf7ff, 14, 34, 0.52, 0.55, 1.4);
  floodlight.castShadow = false;
  const floodTarget = new THREE.Object3D();
  scene.add(floodlight);
  scene.add(floodTarget);
  floodlight.target = floodTarget;
  const beamConeGeo = new THREE.ConeGeometry(4.2, 16, 20, 1, true);
  beamConeGeo.translate(0, -8, 0);
  beamConeGeo.rotateX(Math.PI / 2);
  const beamConeMat = new THREE.MeshBasicMaterial({ color: 0x9ef4ff, transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const beamCone = new THREE.Mesh(beamConeGeo, beamConeMat);
  beamCone.position.set(0, -0.42, -1.85);
  subRig.group.add(beamCone);
  const sonarRingGeo = new THREE.RingGeometry(0.86, 1.0, 48);
  sonarRingGeo.rotateX(-Math.PI / 2);
  const sonarRingMat = new THREE.MeshBasicMaterial({ color: 0x5effe4, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const sonarRing = new THREE.Mesh(sonarRingGeo, sonarRingMat);
  sonarRing.visible = false;
  scene.add(sonarRing);

  // Simulation states
  let subState = createSubmarineState({ x: zone.spawn.position[0], y: zone.spawn.position[1], z: zone.spawn.position[2], yaw: zone.spawn.yaw ?? 0 });
  let rigState = createCameraRigState({ mode: "third-person", anchor: { x: subState.x, y: subState.y + 1.0, z: subState.z }, yaw: subState.yaw, pitch: -0.2, zoom: 1.72 });
  const cameraModes = ["third-person", "first-person", "overhead"];
  let cameraModeIndex = 0;
  let floodlightOn = true;
  let simTime = 0;
  let portalTriggered = false;
  const sonarContacts = [
    ...zone.wrecks.map(w => ({ id: w.id, kind: "wreck", position: { x: w.center[0], y: -28, z: w.center[1] } })),
    { id: zone.dock.id, kind: "dock", position: { x: zone.dock.position[0], y: zone.dock.position[1], z: zone.dock.position[2] } },
    ...normalizedPortals.map(p => ({ id: p.id, kind: "portal", position: { x: p.position3D[0], y: p.position3D[1], z: p.position3D[2] } }))
  ];
  const upVec = new THREE.Vector3(0, 1, 0);
  const lookTargetVec = new THREE.Vector3();

  function update(delta, _time, rawInput = {}) {
    const dt = clamp(Number.isFinite(delta) ? delta : 0.016, 0, 0.05);
    simTime += dt;
    causticsUniforms.uTime.value = simTime;
    surfaceUniforms.uTime.value = simTime;
    swayUniforms.uTime.value = simTime;
    fishUniforms.uTime.value = simTime;
    shaftUniforms.uTime.value = simTime;

    // Gentle volumetric shaft sway
    const shaftWaveAmp = reducedMotion ? 0.01 : 0.04;
    for (const shaft of shaftGroup.children) {
      shaft.rotation.z = shaft.userData.baseRotZ + Math.sin(simTime * 0.32 + shaft.userData.phase) * shaftWaveAmp;
    }

    const ctrl = normalizeControlInput(rawInput, { event: rawInput?.event });
    const groundY = zone.heightfield.heightAt(subState.x, subState.z);
    subState = stepSubmarine(
      subState,
      { throttle: ctrl.throttle, steer: ctrl.steer, dive: ctrl.dive },
      { current: { x: 0, y: 0, z: 0 }, minY: groundY + 1.4, maxY: -0.5, safeZone: true },
      dt
    );
    const boundX = zone.dimensions.width * 0.46;
    const boundZ = zone.dimensions.depth * 0.46;
    subState.x = clamp(subState.x, -boundX, boundX);
    subState.z = clamp(subState.z, -boundZ, boundZ);

    // Sonar pulse
    subState.sonar = stepSonar(subState.sonar, dt, sonarContacts, { origin: { x: subState.x, y: subState.y, z: subState.z } });
    if (subState.sonar.active) {
      sonarRing.visible = true;
      sonarRing.position.set(subState.x, subState.y - 0.5, subState.z);
      const r = Math.max(0.5, subState.sonar.pingRadius);
      sonarRing.scale.set(r, r, r);
      sonarRingMat.opacity = clamp(1 - r / 45, 0, 0.72);
    } else {
      sonarRing.visible = false;
    }

    // Submarine transform + prop + strobe
    subRig.group.position.set(subState.x, subState.y, subState.z);
    subRig.group.rotation.set(subState.pitch, -subState.yaw, subState.roll, "YXZ");
    subRig.propeller.rotation.z += (1.8 + Math.abs(subState.forwardSpeed) * 2.4) * dt;
    subRig.beacon.visible = Math.floor(simTime * 2) % 2 === 0;

    // Floodlight
    const fl = getFloodlightDescriptor(subState);
    floodlight.visible = floodlightOn;
    beamCone.visible = floodlightOn && rigState.mode !== "first-person";
    floodlight.position.set(fl.origin.x, fl.origin.y, fl.origin.z);
    floodTarget.position.set(fl.origin.x + fl.direction.x * 16, fl.origin.y + fl.direction.y * 16, fl.origin.z + fl.direction.z * 16);
    floodlight.intensity = 15 * fl.intensity;

    // Portal rings
    for (const pm of portalMeshes) {
      pm.ring1.rotation.z = simTime * 0.4;
      pm.ring2.rotation.z = -simTime * 0.25;
      const pulse = 0.94 + Math.sin(simTime * 2.4) * 0.06;
      pm.ring1.scale.set(pulse, pulse, 1);
    }

    // Camera rig
    const mode = cameraModes[cameraModeIndex];
    const hints = getSubmarineCameraHints(subState);
    const lookDx = Number.isFinite(rawInput?.lookX) ? rawInput.lookX : 0;
    const lookDy = Number.isFinite(rawInput?.lookY) ? rawInput.lookY : 0;
    const anchor = mode === "first-person" ? hints["first-person"].anchor : hints["third-person"].anchor;
    rigState = stepCameraRig(rigState, { mode, look: { x: lookDx, y: -lookDy } }, { anchor, obstacles: [] }, dt);
    if (mode === "third-person") {
      if (Math.abs(lookDx) < 0.01) {
        const diff = Math.atan2(Math.sin(subState.yaw - rigState.yaw), Math.cos(subState.yaw - rigState.yaw));
        rigState.yaw += diff * (1 - Math.exp(-3.2 * dt));
      }
      rigState.position.y = Math.min(-0.9, rigState.position.y);
      rigState.position.y = Math.max(zone.heightfield.heightAt(rigState.position.x, rigState.position.z) + 0.9, rigState.position.y);
    } else if (mode === "first-person") {
      rigState.yaw = subState.yaw;
      rigState.pitch = subState.pitch;
    }
    const pose = getCameraPose(rigState, { anchor });
    subRig.group.visible = pose.avatarVisible;
    camera.fov = mode === "first-person" ? 74 : mode === "overhead" ? 50 : 62;
    camera.updateProjectionMatrix();
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.up.set(upVec.x, upVec.y, upVec.z);
    lookTargetVec.set(pose.target.x, pose.target.y, pose.target.z);
    camera.lookAt(lookTargetVec);

    atmosphere.updateDepthAtmosphere(subState);
    fauna.update(dt, simTime, { subState, reducedMotion, sonarActive: subState.sonar.active, floodlightOn });
    atmosphere.updateParticles(dt, simTime, { subState, sonarActive: subState.sonar.active, floodlightOn });

    // Surface-return portal proximity (auto-transition when physically inside ring)
    if (!portalTriggered) {
      for (const p of normalizedPortals) {
        const dist = Math.hypot(subState.x - p.position3D[0], subState.y - p.position3D[1], subState.z - p.position3D[2]);
        if (dist < 4.5) {
          portalTriggered = true;
          actions.transitionThroughPortal?.(p);
          break;
        }
      }
    }
  }

  function handleKeyAction(code) {
    if (code === "KeyV") {
      cameraModeIndex = (cameraModeIndex + 1) % cameraModes.length;
      rigState = setCameraMode(rigState, cameraModes[cameraModeIndex]);
      actions.showInteractionMessage?.(`Camera: ${cameraModes[cameraModeIndex]}`);
      return true;
    }
    if (code === "KeyG" || code === "KeyP") {
      const nextSonar = startSonarPing(subState.sonar);
      if (nextSonar !== subState.sonar) {
        subState.sonar = nextSonar;
        actions.showInteractionMessage?.("Sonar ping transmitted.");
      }
      return true;
    }
    if (code === "KeyL") {
      floodlightOn = !floodlightOn;
      actions.showInteractionMessage?.(`Floodlight: ${floodlightOn ? "ON" : "OFF"}`);
      return true;
    }
    return false;
  }

  function getNearbyPrompt() {
    for (const p of normalizedPortals) {
      const dist = Math.hypot(subState.x - p.position3D[0], subState.z - p.position3D[2]);
      if (dist <= 16) {
        return { id: `portal-${p.id}`, label: `${p.label.toUpperCase()}${p.realmGate ? " · REALM GATE" : ""}`, keyHint: "E", onTrigger: () => actions.transitionThroughPortal?.(p) };
      }
    }
    const dockDist = Math.hypot(subState.x - zone.dock.position[0], subState.z - zone.dock.position[2]);
    if (dockDist <= 14 && normalizedPortals[0]) {
      const p = normalizedPortals[0];
      return { id: "dock-surface-return", label: "SURFACE TO GREENPOINT PIER · REALM GATE", keyHint: "E", onTrigger: () => actions.transitionThroughPortal?.(p) };
    }
    return null;
  }

  function triggerPortal(portalId) {
    const portal = normalizedPortals.find(p => p.id === portalId) ?? normalizedPortals[0] ?? null;
    if (!portal) return false;
    actions.transitionThroughPortal?.(portal);
    return true;
  }

  function getTelemetryText() {
    const depth = Math.max(0, -subState.y);
    const pressPct = Math.round(subState.pressure * 100);
    return `DEPTH ${depth.toFixed(1)}m · ${pressPct}% PRESS · X ${subState.x.toFixed(1)} · Z ${subState.z.toFixed(1)}`;
  }

  function getDiagnostics() {
    const floraCounts = flora.getCounts();
    const faunaCounts = fauna.getCounts();
    const atmoCounts = atmosphere.getCounts();
    return {
      environment: "ocean",
      worldId: zone.worldId,
      position: [subState.x, subState.y, subState.z],
      yaw: subState.yaw,
      depth: Math.max(0, -subState.y),
      forwardSpeed: subState.forwardSpeed,
      cameraMode: cameraModes[cameraModeIndex],
      sonarActive: subState.sonar.active,
      counts: {
        wrecks: zone.wrecks.length,
        kelp: floraCounts.kelp,
        corals: floraCounts.coralFans + floraCounts.brainCorals + floraCounts.tubeSponges + floraCounts.staghornCorals,
        seagrass: floraCounts.seagrass,
        fish: faunaCounts.fish,
        tropicalFish: faunaCounts.tropicalFish,
        baitfish: faunaCounts.baitfish,
        creatures: faunaCounts.turtles + faunaCounts.mantaRays + faunaCounts.jellyfish + faunaCounts.lionfish + faunaCounts.sharks + faunaCounts.anglerfish + faunaCounts.morayEels,
        vents: atmoCounts.vents,
        bioSpecks: atmoCounts.bioSpecks,
        portals: normalizedPortals.length
      },
      portals: normalizedPortals.map(p => ({ id: p.id, targetRef: p.targetRef, realmGate: p.realmGate }))
    };
  }

  // Initial pose sync before first render frame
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
    copyCameraState(outPosition, outAngles) {
      if (outPosition && outPosition.length >= 3) {
        outPosition[0] = subState.x;
        outPosition[1] = subState.y;
        outPosition[2] = subState.z;
      }
      if (outAngles) outAngles.yaw = subState.yaw;
      return true;
    },
    dispose() {
      disposeSceneResources(scene, disposables);
    }
  };
}
