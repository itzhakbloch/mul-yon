// Brooklyn per-frame runtime: player/driving step, camera rig, inspectable prop
// placement, ambient life, clock, dirty-checked atmosphere, and shared state
// sync. The scene adapter owns construction; this module owns one frame.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { clockHourFromPhase } from "../data/patrol.js";
import { describeZoneResolution, resolveWorldZone } from "../../../../../src/core/worlds/zone-rules.js";
import { createCameraRigState, getCameraModeFov, getCameraPose, setCameraMode, stepCameraRig } from "../../../../../src/core/camera/camera-rig.js";
import { disposeObject3D } from "../../../../../src/core/engine/disposal.js";
import { PLAYER_EYE_HEIGHT } from "./physics-world.js";
import { getNightAmountForHour } from "./brooklyn-look.js";
import { clamp } from "./brooklyn-common.js";
import { buildInteriorGroup } from "./brooklyn-architecture.js";
import { syncHeroDriving, syncHeroWalking } from "./brooklyn-vehicles.js";
import { syncVehicleGlbRig } from "./brooklyn-vehicles-1984.js";
import { PARALLEL_ALLEY, isInRearConnector, resolveParallelStreetLabel } from "./brooklyn-parallel-block.js";
import { createCutsceneFrameScratch, stepBoardingCutscene } from "./brooklyn-cutscenes.js";
import { computeGlbPedestrianMoved, stepGlbPedestrianSteerer } from "./brooklyn-glb-pedestrian.js";
import { NPC_REACTION_CLIPS, NPC_REACTION_RADIUS, shouldTriggerNpcReaction, stepOldManCrossingState } from "./brooklyn-cast-glb.js";
import { stepTrafficSignalState } from "./brooklyn-traffic-signals.js";
import { shouldTriggerFriendlyWave } from "../data/brooklyn-flavor-copy.js";

// Distance kept between an active building facade and the interior front wall
// while inside: large enough that no facade layer (plinth 0.03, trim base 0.2,
// door frame 0.11, handle 0.17) can touch the 0.1m-half wall slab.
export const INTERIOR_EXTERIOR_FACADE_GAP = 0.3;

/**
 * Room volume expressed in exterior-local coordinates. When an interior is
 * shown, the exterior group is rotated so the active facade faces the room's
 * front wall; this helper maps the room back through that rigid transform so
 * building shells that would slice through the room can be culled.
 */
export function getInteriorExteriorRoomBounds({ side, faceX, doorZ, halfWidth, halfDepth, height, facadeGap = 0, margin = 0.25 }) {
  const w = Math.max(0.5, Number.isFinite(halfWidth) ? halfWidth : 4);
  const d = Math.max(0.5, Number.isFinite(halfDepth) ? halfDepth : 5.5);
  const h = Math.max(0.5, Number.isFinite(height) ? height : 3.2);
  const gap = Math.max(0, Number.isFinite(facadeGap) ? facadeGap : 0);
  const pad = Math.max(0, Number.isFinite(margin) ? margin : 0);
  const frontX = faceX + (side === "left" ? -gap : gap);
  return side === "left"
    ? { xMin: frontX - d * 2 - pad, xMax: frontX + pad, yMin: -pad, yMax: h + pad, zMin: doorZ - w - pad, zMax: doorZ + w + pad }
    : { xMin: frontX - pad, xMax: frontX + d * 2 + pad, yMin: -pad, yMax: h + pad, zMin: doorZ - w - pad, zMax: doorZ + w + pad };
}

/** Ids of axis-aligned boxes (`{ id, min: [x,y,z], max: [x,y,z] }`) touching bounds. */
export function collectIntersectingMassIds(bounds, masses) {
  const ids = [];
  if (!bounds) return ids;
  for (const entry of masses || []) {
    const min = entry?.min;
    const max = entry?.max;
    if (!min || !max) continue;
    if (max[0] < bounds.xMin || min[0] > bounds.xMax) continue;
    if (max[1] < bounds.yMin || min[1] > bounds.yMax) continue;
    if (max[2] < bounds.zMin || min[2] > bounds.zMax) continue;
    ids.push(entry.id);
  }
  return ids;
}

function formatClockDayLabel(clockHour) {
  if (clockHour >= 4 && clockHour < 7) return "DAWN";
  if (clockHour >= 7 && clockHour < 18) return "DAY";
  if (clockHour >= 18 && clockHour < 20.8) return "GOLDEN";
  return "NIGHT";
}

/**
 * Keep the camera safely inside building facades, interior walls, and below
 * the interior ceiling. Writes into `out` when provided (zero allocation).
 */
export function clampBrooklynCameraPosition(pos, { mode = "exterior", bounds = null, activeHome = null, cameraMode = "third-person", parallelOffsetX = 0, smartRooms = null, anchor = null, out = null } = {}) {
  const target = out || { x: 0, y: 0, z: 0 };
  let x = Number.isFinite(pos?.x) ? pos.x : 0;
  let y = Number.isFinite(pos?.y) ? pos.y : 1.65;
  let z = Number.isFinite(pos?.z) ? pos.z : 0;

  if (mode === "interior" && activeHome?.interior?.size) {
    const [w, h, d] = activeHome.interior.size;
    const halfW = w * 0.5 - 0.35;
    const halfD = d * 0.5 - 0.35;
    x = clamp(x, -halfW, halfW);
    z = clamp(z, -halfD, halfD);
    y = clamp(y, 0.55, Math.max(0.8, h - 0.32));
  } else {
    const minY = cameraMode === "overhead" ? 3.5 : 0.85;
    y = clamp(y, minY, 24);
    let clampedToSmartRoom = false;
    if (cameraMode !== "overhead" && Array.isArray(smartRooms) && smartRooms.length > 0) {
      const ax = anchor && Number.isFinite(anchor.x) ? anchor.x : x;
      const az = anchor && Number.isFinite(anchor.z) ? anchor.z : z;
      for (const room of smartRooms) {
        if (!room) continue;
        const ay = anchor && Number.isFinite(anchor.y) ? anchor.y : y;
        const rFloor = Number.isFinite(room.floorY) ? room.floorY : 0;
        const rCeil = Number.isFinite(room.ceilingY) ? room.ceilingY : 4;
        if (rFloor > 0.5 && (ay < rFloor + 0.1 || ay > rCeil + 0.5)) continue;
        if (ax >= room.innerMinX + 0.05 && ax <= room.innerMaxX - 0.05 && az >= room.innerMinZ + 0.05 && az <= room.innerMaxZ - 0.05) {
          x = clamp(x, room.innerMinX + 0.3, room.innerMaxX - 0.3);
          z = clamp(z, room.innerMinZ + 0.3, room.innerMaxZ - 0.3);
          y = clamp(y, rFloor + 0.45, Math.max(rFloor + 0.9, rCeil - 0.32));
          clampedToSmartRoom = true;
          break;
        }
      }
    }
    if (!clampedToSmartRoom && bounds && cameraMode !== "overhead") {
      // Keep third-person cameras clear of building wall planes by 0.45m when
      // inside the main straight block envelope, while allowing traversal
      // through the mid-block parallel alley and onto the sibling block.
      const pad = 0.45;
      const nearMainZ = z >= (bounds.minZ - 2) && z <= (bounds.maxZ + 2);
      if (nearMainZ) {
        if (parallelOffsetX > 0) {
          const inAlleyZ = z >= (PARALLEL_ALLEY.minZ - 0.5) && z <= (PARALLEL_ALLEY.maxZ + 0.5);
          if (isInRearConnector(x, z)) {
            // The rear cross street runs between both avenues: no wall-plane
            // clamp on either side, so the camera sweeps the whole loop.
          } else if (inAlleyZ) {
            x = clamp(x, bounds.minX + pad, parallelOffsetX + bounds.maxX - pad);
          } else if (x >= parallelOffsetX * 0.5) {
            x = clamp(x, parallelOffsetX + bounds.minX + pad, parallelOffsetX + bounds.maxX - pad);
          } else {
            x = clamp(x, bounds.minX + pad, bounds.maxX - pad);
          }
        } else {
          x = clamp(x, bounds.minX + pad, bounds.maxX - pad);
        }
      }
    }
  }
  target.x = x;
  target.y = y;
  target.z = z;
  return target;
}

export function createBrooklynRuntime({
  THREE,
  camera,
  physics,
  actions = {},
  data,
  siblingData = null,
  parallelBlock = null,
  runtime,
  actors,
  playerBody = null,
  birdsController = null,
  animalsController = null,
  parallelAnimalsController = null,
  atmosphereFx = null,
  livingWorld = null,
  doorsController = null,
  interiorStreamer = null,
  pianoApartment = null,
  bedroomApartment = null,
  cornerCafe = null,
  trafficSignalState = null,
  trafficSignalVisuals = null,
  vehicles,
  streetProps,
  entries,
  cutsceneState = null,
  skyLighting,
  architecture,
  skyline,
  inspectPropMeshes,
  exteriorGroup,
  interiorGroup,
  theaterScreenSurface = null,
  woodTex,
  disposables,
  stateRef = null,
  domRefs = null,
  isReducedMotion = () => false,
  streetSurfaceY = null,
  getGlbPedestrian = () => null,
  getGlbPedestrians = null,
  drivableCarRigs = null,
  smartRooms = null,
  seatedState = null,
  isGreenpointPrimary = false
}) {
  let lastAudioShopId = null;
  let currentZone = null;
  let currentStreetName = data.name;
  let interiorLoadedHomeId = null;
  let exteriorAlignedHomeId = null;
  let insideSmartBuildingId = null;
  const hiddenBuildingMasses = [];
  const hiddenStreetGroups = [];
  const startPos = physics.getPlayerPosition();
  const cameraClampScratch = { x: 0, y: 0, z: 0 };
  const rigAnchorScratch = { x: 0, y: 0, z: 0 };
  const rigInputScratch = { mode: "third-person", look: { x: 0, y: 0 } };
  const rigContextScratch = { anchor: rigAnchorScratch, obstacles: [] };
  const cutsceneFrameScratch = createCutsceneFrameScratch();
  const dynamicPedObstacles = [];
  const solidPeopleScratch = [];
  const glbPatrolIdsSet = new Set();
  const lifeOpts = { reducedMotion: false, observerX: 0, observerY: 1.6, observerZ: 0, isVisible: true };
  const steererOptionsScratch = { dynamicObstacles: dynamicPedObstacles, playerPos: null };
  const parallelOffsetX = parallelBlock ? parallelBlock.offsetX : 0;
  let lastFadeWritten = 0;
  let lastTimeOfDayLabel = null;
  let lastStorefrontRefreshMs = -Infinity;
  let lastStorefrontMode = null;
  let lastStorefrontZoneId = null;
  let lastStorefrontZoneType = null;
  let lastStorefrontInteriorHomeId = null;
  let lastStorefrontClockHour = null;

  function setCutsceneFade(value) {
    const v = clamp(Number.isFinite(value) ? value : 0, 0, 1);
    if (Math.abs(v - lastFadeWritten) < 0.002) return;
    lastFadeWritten = v;
    domRefs?.shell?.style?.setProperty?.("--cutscene-fade", v.toFixed(3));
  }
  let rigState = createCameraRigState({
    mode: "third-person",
    position: { x: startPos[0], y: startPos[1], z: startPos[2] },
    yaw: runtime.yaw,
    pitch: runtime.pitch
  });

  function syncSharedWorldState() {
    if (!stateRef?.world) return;
    stateRef.world.mode = physics.getMode();
    stateRef.world.activeHome = physics.getActiveHome();
    stateRef.world.clockPhase = runtime.clockPhase;
    stateRef.world.clockHour = runtime.clockHour;
    stateRef.world.currentDaylight = 1 - runtime.nightAmount;
    stateRef.world.currentZone = currentZone;
    stateRef.world.driving = physics.getDrivingState();
    stateRef.world.inspect = physics.getInspectState();
    stateRef.world.newspaper = data.newspaper || null;
    stateRef.world.storefrontSigns = architecture.storefrontSigns;
    stateRef.world.storefrontStates = architecture.storefrontStates;
    if (domRefs?.timeOfDayLabel) {
      const dayLabel = formatClockDayLabel(runtime.clockHour);
      if (dayLabel !== lastTimeOfDayLabel) {
        lastTimeOfDayLabel = dayLabel;
        domRefs.timeOfDayLabel.textContent = dayLabel;
      }
    }
  }

  function restoreHiddenBuildingMasses() {
    for (const mass of hiddenBuildingMasses) mass.visible = true;
    hiddenBuildingMasses.length = 0;
  }

  function hideStreetGroup(group) {
    if (!group || group.visible === false) return;
    group.visible = false;
    hiddenStreetGroups.push(group);
  }

  function restoreStreetGroups() {
    for (const group of hiddenStreetGroups) group.visible = true;
    hiddenStreetGroups.length = 0;
  }

  // Every exterior shell (main avenue, sibling parallel street, and the
  // Bauhaus reskin) as an exterior-local AABB. Box masses expose their size
  // through geometry parameters, so this stays allocation-light and never
  // walks the scene graph per frame.
  function collectBuildingMassBoxes() {
    const boxes = [];
    const push = (prefix, map, offsetX) => {
      if (!map) return;
      for (const [id, mass] of map) {
        const geo = mass?.geometry?.parameters;
        if (!geo) continue;
        const cx = mass.position.x + offsetX;
        const cy = mass.position.y;
        const cz = mass.position.z;
        boxes.push({
          id: `${prefix}${id}`,
          mass,
          min: [cx - geo.width * 0.5, cy - geo.height * 0.5, cz - geo.depth * 0.5],
          max: [cx + geo.width * 0.5, cy + geo.height * 0.5, cz + geo.depth * 0.5]
        });
      }
    };
    push("main:", architecture.buildingMasses, 0);
    push("sibling:", parallelBlock?.buildingMasses, parallelOffsetX);
    return boxes;
  }

  function showInteriorForHome(home) {
    if (interiorLoadedHomeId !== home.id) {
      // Unmount the dynamic theater screen surface before interior disposal so
      // disposeObject3D never double-disposes its texture/material/geometry.
      theaterScreenSurface?.unmount?.();
      // Protect shared exterior textures (wood planks are reused by benches and
      // crates) from the interior-only disposal pass.
      const sharedSeen = new Set([woodTex.map, woodTex.bumpMap, woodTex.normalMap, woodTex.roughnessMap].filter(Boolean));
      disposeObject3D(interiorGroup, { seen: sharedSeen });
      const built = buildInteriorGroup({ THREE, home, woodTex, disposables });
      interiorGroup.add(built);
      interiorLoadedHomeId = home.id;
      if (built.userData?.theaterScreenAnchor) {
        theaterScreenSurface?.mount?.(built.userData.theaterScreenAnchor, { homeId: home.id });
      } else {
        theaterScreenSurface?.unmount?.();
      }
    } else {
      const built = interiorGroup.children.find(child => child?.userData?.theaterScreenAnchor);
      if (built?.userData?.theaterScreenAnchor) {
        const diag = theaterScreenSurface?.getDiagnostics?.();
        if (!diag?.mounted) {
          theaterScreenSurface?.mount?.(built.userData.theaterScreenAnchor, { homeId: home.id });
        }
      } else {
        theaterScreenSurface?.unmount?.();
      }
    }
    // Always force visibility on entry so the screen cannot remain hidden after
    // a previous exit/home switch or a missed mount-path toggle.
    theaterScreenSurface?.setVisible?.(true);
    // Keep the street alive outside the windows: align the exterior so the
    // active building's facade sits just in front of the interior's
    // street-facing wall (a 30cm gap keeps plinth/trim/door layers from sharing
    // the wall slab plane), then cull every shell that intersects the room.
    restoreHiddenBuildingMasses();
    // The sibling street, its walkable alley, and the rear cross street sit
    // behind the active facade; their walls would otherwise slice through the
    // room volume, so they are hidden for the duration of the visit.
    hideStreetGroup(parallelBlock?.siblingGroup);
    hideStreetGroup(parallelBlock?.alley?.group);
    hideStreetGroup(parallelBlock?.rearConnector?.group);
    const building = (data.buildings || []).find(entry => entry.id === home.buildingId);
    const [roomW, roomH, roomD] = home.interior?.size || [8, 3.2, 11];
    const halfD = roomD * 0.5;
    if (building) {
      const dir = building.side === "left" ? 1 : -1;
      const faceX = building.position[0] + dir * (building.size[0] * 0.5);
      const doorZ = Number.isFinite(home.doorCenterZ) ? home.doorCenterZ : building.position[1];
      const bounds = getInteriorExteriorRoomBounds({
        side: building.side,
        faceX,
        doorZ,
        halfWidth: roomW * 0.5,
        halfDepth: halfD,
        height: roomH,
        facadeGap: INTERIOR_EXTERIOR_FACADE_GAP
      });
      const boxes = collectBuildingMassBoxes();
      const occluderIds = new Set(collectIntersectingMassIds(bounds, boxes));
      for (const entry of boxes) {
        if (!occluderIds.has(entry.id)) continue;
        entry.mass.visible = false;
        hiddenBuildingMasses.push(entry.mass);
      }
      // Always hide the home's own shell even if a bespoke mass shape sits
      // outside the computed room volume.
      const activeMass = architecture.buildingMasses?.get(home.buildingId);
      if (activeMass && activeMass.visible) {
        activeMass.visible = false;
        hiddenBuildingMasses.push(activeMass);
      }
      if (dir > 0) {
        exteriorGroup.rotation.y = -Math.PI / 2;
        exteriorGroup.position.set(doorZ, 0, halfD + INTERIOR_EXTERIOR_FACADE_GAP - faceX);
      } else {
        exteriorGroup.rotation.y = Math.PI / 2;
        exteriorGroup.position.set(-doorZ, 0, halfD + INTERIOR_EXTERIOR_FACADE_GAP + faceX);
      }
      exteriorAlignedHomeId = home.id;
    }
    exteriorGroup.visible = true;
    interiorGroup.visible = true;
    actions.recordJournalEntry?.("home", home.id, home.name);
    actions.showInteractionMessage?.(`Welcome inside ${home.name}. Step through the doorway to return to the street.`);
  }

  function showExterior() {
    interiorGroup.visible = false;
    theaterScreenSurface?.setVisible?.(false);
    restoreHiddenBuildingMasses();
    restoreStreetGroups();
    if (exteriorAlignedHomeId) {
      exteriorAlignedHomeId = null;
      exteriorGroup.position.set(0, 0, 0);
      exteriorGroup.rotation.set(0, 0, 0);
    }
    exteriorGroup.visible = true;
    actions.showInteractionMessage?.("You are back on the street.");
  }

  function updateZoneState() {
    if (!data.zones || physics.getMode() !== "exterior") return;
    const p = physics.getPlayerPosition();
    const res = resolveWorldZone(data.zones, { x: p[0], z: p[2] });
    if (!res.ok) return;
    const prev = currentZone;
    currentZone = res;
    if (prev && (prev.zoneId !== res.zoneId || prev.zoneType !== res.zoneType)) {
      actions.showInteractionMessage?.(describeZoneResolution(res));
    }
  }

  function update(delta, time, rawInput = {}) {
    if (rawInput?.event === "blur" || rawInput?.event === "pointercancel" || rawInput?.event === "visibilitychange") {
      physics.releaseControls(rawInput.event);
      runtime.lastReleaseEvent = rawInput.event;
      syncSharedWorldState();
      return;
    }

    const reducedMotion = Boolean(isReducedMotion());
    const dt = clamp(Number.isFinite(delta) ? delta : 0.016, 0, 0.05);
    runtime.simTime += dt;
    const nowMs = Number.isFinite(time) ? time : runtime.simTime * 1000;

    // Lens FOV follows the active camera mode; only touch the projection
    // matrix when the value actually changes (zero per-frame churn).
    const targetFov = getCameraModeFov(runtime.cameraMode);
    if (camera.fov !== targetFov) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    // Skippable boarding cutscene (spaceship liftoff / submarine dive).
    if (cutsceneState) {
      const cutFrame = stepBoardingCutscene(cutsceneState, dt, cutsceneFrameScratch);
      if (cutFrame.active) {
        actors.playerAvatar.group.visible = false;
        if (playerBody?.group) playerBody.group.visible = false;
        entries?.applyCutscene?.(cutFrame, dt);
        if (cutFrame.kind === "submarine") {
          parallelBlock?.submarine?.applyCutscene?.(cutFrame, dt);
        }
        camera.position.set(cutFrame.camPos[0], cutFrame.camPos[1], cutFrame.camPos[2]);
        camera.lookAt(cutFrame.lookAt[0], cutFrame.lookAt[1], cutFrame.lookAt[2]);
        setCutsceneFade(cutFrame.fade);
        syncSharedWorldState();
        return;
      }
      if (cutFrame.ended) {
        setCutsceneFade(cutFrame.fireTransition ? 1 : 0);
        if (cutFrame.fireTransition && cutFrame.targetPortal) {
          actions.transitionThroughPortal?.(cutFrame.targetPortal);
          return;
        }
      } else if (lastFadeWritten !== 0) {
        setCutsceneFade(0);
      }
    }

    // Look deltas
    const lookX = Number.isFinite(rawInput?.lookX) ? rawInput.lookX : 0;
    const lookY = Number.isFinite(rawInput?.lookY) ? rawInput.lookY : 0;
    const inspectState = physics.getInspectState();
    if (inspectState.active) {
      if (lookX || lookY) {
        physics.rotateInspectProp(-lookY * 0.35, -lookX * 0.35);
      }
    } else if (lookX || lookY) {
      runtime.yaw += lookX * 0.0025;
      runtime.pitch = clamp(runtime.pitch - lookY * 0.0025, -1.48, 1.35);
    }

    // Driving vs walking step
    const drivingState = physics.getDrivingState();
    let eyePos = physics.getPlayerPosition();
    let surfaceY = 0;
    if (drivingState.active) {
      const carRes = physics.stepDriving(dt, {
        throttle: rawInput?.throttle ?? 0,
        steer: rawInput?.steer ?? 0,
        event: rawInput?.event
      });
      if (carRes) {
        runtime.yaw += carRes.yawDelta || 0;
        eyePos = carRes.driverSeat;
        const customCarRig = carRes.vehicleId && drivableCarRigs instanceof Map
          ? drivableCarRigs.get(carRes.vehicleId)
          : null;
        if (customCarRig?.group) {
          syncHeroWalking(vehicles.heroRig, { headlightsOn: runtime.headlightsOn, nightAmount: runtime.nightAmount });
          const roadY = typeof streetSurfaceY === "function" ? streetSurfaceY(carRes.x) : 0.02;
          if (Array.isArray(customCarRig.wheels) && customCarRig.wheels.length > 0) {
            syncVehicleGlbRig(customCarRig, {
              x: carRes.x,
              y: roadY,
              z: carRes.z,
              yaw: carRes.yaw,
              speed: carRes.speed || 0,
              steerAngle: carRes.steerAngle || 0,
              throttle: rawInput?.throttle ?? 0,
              headlightsOn: Boolean(runtime.headlightsOn),
              nightAmount: runtime.nightAmount,
              reducedMotion,
              dt
            });
          } else {
            customCarRig.group.position.set(carRes.x, roadY, carRes.z);
            customCarRig.group.rotation.y = -carRes.yaw;
            if (
              customCarRig.steeringWheel &&
              customCarRig.steeringWheelRestQuat &&
              customCarRig.steeringWheelSpinQuat &&
              customCarRig.steeringWheelAxis
            ) {
              customCarRig.steeringWheel.quaternion
                .copy(customCarRig.steeringWheelRestQuat)
                .multiply(customCarRig.steeringWheelSpinQuat.setFromAxisAngle(
                  customCarRig.steeringWheelAxis,
                  -(carRes.steerAngle || 0)
                ));
            }
          }
        } else {
          syncHeroDriving(vehicles.heroRig, carRes, {
            dt,
            cameraMode: runtime.cameraMode,
            headlightsOn: runtime.headlightsOn,
            nightAmount: runtime.nightAmount
          });
        }
      }
    } else {
      syncHeroWalking(vehicles.heroRig, { headlightsOn: runtime.headlightsOn, nightAmount: runtime.nightAmount });
      const stepMode = physics.getMode();
      let solidPeopleCount = 0;
      if (stepMode === "exterior") {
        const solidList = typeof getGlbPedestrians === "function" ? getGlbPedestrians() : null;
        if (Array.isArray(solidList)) {
          for (let i = 0; i < solidList.length; i += 1) {
            const entry = solidList[i];
            const wrapper = entry?.wrapper;
            if (!wrapper || !wrapper.visible) continue;
            const sx = entry.steerer ? entry.steerer.x : (Number.isFinite(entry.x) ? entry.x : wrapper.position.x);
            const sz = entry.steerer ? entry.steerer.z : (Number.isFinite(entry.z) ? entry.z : wrapper.position.z);
            const rad = entry.label === "baby_stroller" ? 0.36 : (entry.label === "girl_kid" ? 0.40 : 0.50);
            const slot = solidPeopleScratch[solidPeopleCount] || (solidPeopleScratch[solidPeopleCount] = { x: 0, z: 0, radius: 0.5 });
            slot.x = sx;
            slot.z = sz;
            slot.radius = rad;
            solidPeopleCount += 1;
          }
        }
      }
      solidPeopleScratch.length = solidPeopleCount;
      const stepRes = physics.stepPlayer(dt, {
        forward: seatedState?.active ? 0 : (rawInput?.throttle ?? 0),
        strafe: seatedState?.active ? 0 : (rawInput?.steer ?? 0),
        sprint: seatedState?.active ? false : Boolean(rawInput?.sprint),
        yaw: runtime.yaw,
        patrolPeople: stepMode === "exterior" ? actors.patrolPeople : null,
        solidPeople: stepMode === "exterior" ? solidPeopleScratch : null,
        nowMs,
        event: rawInput?.event
      });
      if (stepRes) {
        eyePos = stepRes.position;
        surfaceY = stepRes.surfaceY;
        if (seatedState?.active && Number.isFinite(seatedState.eyeY)) {
          eyePos = [eyePos[0], seatedState.eyeY, eyePos[2]];
        }
        if (stepRes.transition?.kind === "home-enter") {
          runtime.yaw = stepRes.transition.pose.yaw;
          runtime.pitch = stepRes.transition.pose.pitch;
          showInteriorForHome(stepRes.transition.target);
          actions.getBrooklynAudio?.()?.playShopBell?.();
        } else if (stepRes.transition?.kind === "home-exit") {
          runtime.yaw = stepRes.transition.pose.yaw;
          runtime.pitch = stepRes.transition.pose.pitch;
          showExterior();
        } else if (stepRes.transition?.kind === "portal") {
          actions.transitionThroughPortal?.(stepRes.transition.target);
        }
      }
    }

    // Camera sync (third-person, overhead, or first-person via camera-rig.js)
    const walkVel = physics.getPlayerVelocity();
    const walkSpeed = Math.hypot(walkVel[0], walkVel[2]);
    const bob = (!reducedMotion && !drivingState.active && !inspectState.active && walkSpeed > 0.4)
      ? Math.sin(runtime.simTime * (walkSpeed > 5 ? 11.5 : 8.2)) * 0.035
      : 0;
    const activeMode = physics.getMode();
    const activeHome = physics.getActiveHome();
    const activeBounds = physics.getActiveBounds?.() || data.movementBounds || null;

    if (runtime.cameraMode === "third-person" || runtime.cameraMode === "overhead") {
      if (drivingState.active) {
        const customCarRig = drivingState.vehicleId && drivableCarRigs instanceof Map
          ? drivableCarRigs.get(drivingState.vehicleId)
          : null;
        const activeCarGroup = customCarRig?.group || vehicles.heroRig?.group || null;
        if (activeCarGroup) {
          rigAnchorScratch.x = activeCarGroup.position.x;
          rigAnchorScratch.y = 1.35;
          rigAnchorScratch.z = activeCarGroup.position.z;
        } else {
          rigAnchorScratch.x = eyePos[0];
          rigAnchorScratch.y = PLAYER_EYE_HEIGHT;
          rigAnchorScratch.z = eyePos[2];
        }
      } else {
        rigAnchorScratch.x = eyePos[0];
        rigAnchorScratch.y = eyePos[1];
        rigAnchorScratch.z = eyePos[2];
      }
      const isOverhead = runtime.cameraMode === "overhead";
      rigState = setCameraMode(rigState, isOverhead ? "overhead" : "third-person");
      rigState.yaw = runtime.yaw;
      rigState.pitch = isOverhead
        ? -1.16
        : clamp(runtime.pitch - 0.14, -0.8, 0.5);
      rigInputScratch.mode = isOverhead ? "overhead" : "third-person";
      rigState = stepCameraRig(rigState, rigInputScratch, rigContextScratch, dt);
      const pose = getCameraPose(rigState, rigContextScratch);
      const clamped = clampBrooklynCameraPosition(pose.position, {
        mode: activeMode,
        bounds: activeBounds,
        activeHome,
        cameraMode: runtime.cameraMode,
        parallelOffsetX,
        smartRooms,
        anchor: rigAnchorScratch,
        out: cameraClampScratch
      });
      camera.position.set(clamped.x, clamped.y, clamped.z);
      camera.lookAt(pose.target.x, pose.target.y, pose.target.z);

      if (playerBody) {
        actors.playerAvatar.group.visible = false;
        playerBody.update({
          x: eyePos[0],
          groundY: surfaceY,
          z: eyePos[2],
          yaw: runtime.yaw,
          walkSpeed,
          simTime: runtime.simTime,
          cameraMode: runtime.cameraMode,
          driving: drivingState.active,
          cutscene: false,
          reducedMotion
        });
      } else {
        const showAvatar = !drivingState.active;
        actors.playerAvatar.group.visible = showAvatar;
        if (showAvatar) {
          actors.playerAvatar.group.position.set(eyePos[0], surfaceY, eyePos[2]);
          actors.playerAvatar.group.rotation.y = -runtime.yaw;
          const walkAmt = reducedMotion ? 0 : clamp(walkSpeed / 4, 0, 1);
          const swing = Math.sin(runtime.simTime * (walkSpeed > 5 ? 9.5 : 6.4)) * 0.42 * walkAmt;
          if (actors.playerAvatar.leftLeg) actors.playerAvatar.leftLeg.rotation.x = swing;
          if (actors.playerAvatar.rightLeg) actors.playerAvatar.rightLeg.rotation.x = -swing;
          if (actors.playerAvatar.leftArm) actors.playerAvatar.leftArm.rotation.x = -swing * 0.72;
          if (actors.playerAvatar.rightArm) actors.playerAvatar.rightArm.rotation.x = swing * 0.72;
        }
      }
    } else {
      actors.playerAvatar.group.visible = false;
      const targetEyeY = eyePos[1];
      if (!Number.isFinite(runtime.smoothedEyeY) || reducedMotion || dt <= 0) {
        runtime.smoothedEyeY = targetEyeY;
      } else {
        const k = 1 - Math.exp(-10 * dt);
        runtime.smoothedEyeY += (targetEyeY - runtime.smoothedEyeY) * k;
      }
      const viewY = runtime.smoothedEyeY + (drivingState.active || seatedState?.active ? 0 : bob);
      camera.position.set(eyePos[0], viewY, eyePos[2]);
      const dirX = Math.sin(runtime.yaw) * Math.cos(runtime.pitch);
      const dirY = Math.sin(runtime.pitch);
      const dirZ = -Math.cos(runtime.yaw) * Math.cos(runtime.pitch);
      camera.lookAt(eyePos[0] + dirX * 10, viewY + dirY * 10, eyePos[2] + dirZ * 10);
      if (playerBody) {
        playerBody.update({
          x: eyePos[0],
          groundY: surfaceY,
          z: eyePos[2],
          yaw: runtime.yaw,
          walkSpeed,
          simTime: runtime.simTime,
          cameraMode: runtime.cameraMode,
          driving: drivingState.active,
          cutscene: false,
          reducedMotion
        });
      }
    }

    // Update inspectable props (move in front of camera while inspecting)
    const activeInspect = physics.getInspectState();
    for (const [propId, entry] of inspectPropMeshes.entries()) {
      const { mesh, prop } = entry;
      if (activeInspect.active && activeInspect.propId === propId) {
        const fwdX = Math.sin(runtime.yaw);
        const fwdZ = -Math.cos(runtime.yaw);
        mesh.position.set(
          camera.position.x + fwdX * 1.15,
          camera.position.y - 0.18,
          camera.position.z + fwdZ * 1.15
        );
        mesh.rotation.set(activeInspect.pitch, runtime.yaw + Math.PI + activeInspect.yaw, 0, "YXZ");
      } else {
        mesh.position.set(prop.home.position.x, prop.home.position.y, prop.home.position.z);
        mesh.rotation.set(0, ((prop.home.rotationY || 0) * Math.PI) / 180, 0);
      }
    }

    // Ambient life only runs while the street is actually visible.
    const mode = physics.getMode();
    actors.step({
      eyePos,
      dt,
      clockHour: runtime.clockHour,
      simTime: runtime.simTime,
      reducedMotion,
      mode,
      ambientTraffic: vehicles.ambientState || null
    });
    if (animalsController) animalsController.update(dt, { reducedMotion });
    if (parallelAnimalsController) parallelAnimalsController.update(dt, { reducedMotion });
    // Update GLB cast characters (smokers, window watchers, clerk, seated benches, and walkers).
    const glbPedestrians = typeof getGlbPedestrians === "function"
      ? getGlbPedestrians()
      : (getGlbPedestrian() ? [{ wrapper: getGlbPedestrian(), patrolId: actors.patrolPeople?.[0]?.id || null, static: false }] : []);
    glbPatrolIdsSet.clear();
    if (Array.isArray(glbPedestrians)) {
      for (let i = 0; i < glbPedestrians.length; i += 1) {
        glbPatrolIdsSet.add(glbPedestrians[i]?.patrolId);
      }
    }
    if (glbPedestrians && glbPedestrians.length > 0) {
      lifeOpts.reducedMotion = reducedMotion;
      lifeOpts.observerX = eyePos?.[0] ?? 0;
      lifeOpts.observerY = eyePos?.[1] ?? 1.6;
      lifeOpts.observerZ = eyePos?.[2] ?? 0;
      lifeOpts.isVisible = true;
      for (const entry of glbPedestrians) {
        const wrapper = entry?.wrapper;
        if (!wrapper) continue;
        if (entry.static) {
          // Keep static GLB characters visible in interior mode too so they can
          // be seen through house windows (exteriorGroup is transformed into the
          // interior doorway view). Preserve explicit entry.y (e.g. clerk_pharmacy 0.19).
          wrapper.visible = true;
          if (wrapper.visible) {
            const x = Number.isFinite(entry.x) ? entry.x : wrapper.position.x;
            const z = Number.isFinite(entry.z) ? entry.z : wrapper.position.z;
            const groundY = Number.isFinite(entry.y) ? entry.y : (typeof streetSurfaceY === "function" ? streetSurfaceY(x) : 0.188);
            wrapper.position.set(x, groundY, z);
            if (Number.isFinite(entry.yaw)) wrapper.rotation.y = entry.yaw;
            if (typeof wrapper.userData?.updateIdle === "function") {
              wrapper.userData.updateIdle(dt, { reducedMotion });
            }
            if (typeof wrapper.userData?.applyLife === "function") {
              wrapper.userData.applyLife(runtime.simTime, dt, lifeOpts);
            }
            // Subtle proximity greeting / natural wave-hello when player approaches in front.
            if (!reducedMotion && mode === "exterior" && typeof wrapper.userData?.triggerReaction === "function") {
              const dxP = (eyePos[0] ?? 0) - x;
              const dzP = (eyePos[2] ?? 0) - z;
              const distP = Math.hypot(dxP, dzP);
              const nyaw = Number.isFinite(entry.yaw) ? entry.yaw : wrapper.rotation.y;
              const dotFacing = distP > 0.05 ? (Math.sin(nyaw) * dxP + Math.cos(nyaw) * dzP) / distP : 1;
              if (shouldTriggerFriendlyWave({
                npcId: entry.label,
                distance: distP,
                lastWaveTime: entry.lastWaveTime,
                simTime: runtime.simTime,
                dotFacing,
                reducedMotion
              })) {
                entry.lastWaveTime = runtime.simTime;
                wrapper.userData.triggerReaction("happy_hand_gesture", runtime.simTime, { force: true, reducedMotion });
              } else {
                const lastR = typeof wrapper.userData.getLastReactionTime === "function" ? wrapper.userData.getLastReactionTime() : -Infinity;
                if (shouldTriggerNpcReaction({ distance: distP, lastReactionTime: lastR, simTime: runtime.simTime, reducedMotion, radius: NPC_REACTION_RADIUS })) {
                  const pick = NPC_REACTION_CLIPS[Math.floor(Math.abs(x + z) * 3) % NPC_REACTION_CLIPS.length];
                  wrapper.userData.triggerReaction(pick, runtime.simTime, { reducedMotion });
                }
              }
            }
          }
          continue;
        }
        const p = entry.patrolId
          ? actors.patrolPeople?.find(pp => pp.id === entry.patrolId)
          : actors.patrolPeople?.[0];
        if (entry.crossingState) {
          wrapper.visible = true;
          const hasWalk = Boolean(wrapper.userData?.hasWalkClip) || (Array.isArray(wrapper.userData?.fallback) && wrapper.userData.fallback.length > 0);
          const step = mode === "exterior"
            ? stepOldManCrossingState(entry.crossingState, dt, {
                traffic: vehicles.ambientState || null,
                signalState: trafficSignalState || null,
                reducedMotion
              })
            : entry.crossingState;
          // Smooth curb-to-crosswalk transition so old_man_walker never sinks into curb/asphalt.
          const absX = Math.abs(step.x);
          let groundY;
          if (absX >= 5.65) {
            groundY = 0.18;
          } else if (absX <= 4.85) {
            groundY = 0.02;
          } else {
            const uCurb = (absX - 4.85) / (5.65 - 4.85);
            const sCurb = uCurb * uCurb * (3 - 2 * uCurb);
            groundY = 0.02 + sCurb * (0.18 - 0.02);
          }
          wrapper.position.set(step.x, groundY, step.z);
          wrapper.rotation.y = step.yaw;
          entry.x = step.x;
          entry.z = step.z;
          entry.yaw = step.yaw;
          if (hasWalk && wrapper.userData && typeof wrapper.userData.updateWalk === "function") {
            const strideSwing = step.walking && !reducedMotion ? Math.sin(runtime.simTime * 3.8) * 0.26 : 0;
            // Match walk_old_man clip cadence to actual horizontal speed (~0.70 m/s native stride)
            wrapper.userData.updateWalk(strideSwing, step.moved, dt, {
              groundSpeed: step.walking ? step.groundSpeed : 0,
              nativeSpeed: 0.70,
              resting: !step.walking,
              reducedMotion
            });
          }
          if (typeof wrapper.userData?.applyLife === "function") {
            wrapper.userData.applyLife(runtime.simTime, dt, lifeOpts);
          }
          continue;
        }
        if (entry.steerer) {
          // Continuous corridor steering: never hide/disappear mid-street.
          wrapper.visible = true;
          const hasWalk = Boolean(wrapper.userData?.hasWalkClip) || (Array.isArray(wrapper.userData?.fallback) && wrapper.userData.fallback.length > 0);
          if (mode === "exterior" && !reducedMotion) {
            let pedObstacleCount = 0;
            for (let i = 0; i < glbPedestrians.length; i += 1) {
              const other = glbPedestrians[i];
              if (other === entry || !other?.wrapper?.visible) continue;
              const ox = other.steerer ? other.steerer.x : other.wrapper.position.x;
              const oz = other.steerer ? other.steerer.z : other.wrapper.position.z;
              const slot = dynamicPedObstacles[pedObstacleCount] || (dynamicPedObstacles[pedObstacleCount] = {
                kind: "pedestrian", id: null, x: 0, z: 0, halfX: 0.24, halfZ: 0.24, radius: 0.26
              });
              slot.id = other.patrolId || other.label || null;
              slot.x = ox;
              slot.z = oz;
              pedObstacleCount += 1;
            }
            if (Array.isArray(actors.patrolPeople)) {
              for (let i = 0; i < actors.patrolPeople.length; i += 1) {
                const pp = actors.patrolPeople[i];
                if (!pp || pp.id === entry.patrolId || pp.hidden || pp.offDuty) continue;
                if (glbPatrolIdsSet.has(pp.id)) continue;
                const slot = dynamicPedObstacles[pedObstacleCount] || (dynamicPedObstacles[pedObstacleCount] = {
                  kind: "pedestrian", id: null, x: 0, z: 0, halfX: 0.24, halfZ: 0.24, radius: 0.26
                });
                slot.id = pp.id || null;
                slot.x = pp.currentX;
                slot.z = pp.currentZ;
                pedObstacleCount += 1;
              }
            }
            dynamicPedObstacles.length = pedObstacleCount;
            steererOptionsScratch.playerPos = eyePos;
            const step = stepGlbPedestrianSteerer(entry.steerer, dt, steererOptionsScratch);
            const groundY = typeof streetSurfaceY === "function" ? streetSurfaceY(step.x) : 0.188;
            wrapper.position.set(step.x, groundY, step.z);
            wrapper.rotation.y = step.yaw;
            if (wrapper.userData) {
              wrapper.userData.prevX = step.x;
              wrapper.userData.prevZ = step.z;
            }
            if (p) {
              p.currentX = step.x;
              p.currentZ = step.z;
              p.yaw = step.yaw;
              p.hidden = false;
              p.offDuty = false;
              p.fade = 1;
              p.direction = step.direction;
              p.strideDistance = (p.strideDistance || 0) + step.moved;
            }
            if (hasWalk && wrapper.userData && typeof wrapper.userData.updateWalk === "function") {
              const strideSwing = Math.sin(entry.steerer.distance * 7.2) * 0.34;
              wrapper.userData.updateWalk(strideSwing, step.moved, dt, {
                groundSpeed: step.groundSpeed,
                resting: false,
                reducedMotion,
                strideCadenceScale: entry.strideCadenceScale
              });
            }
            if (typeof wrapper.userData?.applyLife === "function") {
              wrapper.userData.applyLife(runtime.simTime, dt, lifeOpts);
            }
            // Subtle proximity greeting / natural wave-hello when player walks near a walker NPC.
            if (!reducedMotion && mode === "exterior" && typeof wrapper.userData?.triggerReaction === "function") {
              const dxP = (eyePos[0] ?? 0) - step.x;
              const dzP = (eyePos[2] ?? 0) - step.z;
              const distP = Math.hypot(dxP, dzP);
              const nyaw = Number.isFinite(step.yaw) ? step.yaw : wrapper.rotation.y;
              const dotFacing = distP > 0.05 ? (Math.sin(nyaw) * dxP + Math.cos(nyaw) * dzP) / distP : 1;
              if (shouldTriggerFriendlyWave({
                npcId: entry.label,
                distance: distP,
                lastWaveTime: entry.lastWaveTime,
                simTime: runtime.simTime,
                dotFacing,
                reducedMotion
              })) {
                entry.lastWaveTime = runtime.simTime;
                wrapper.userData.triggerReaction("happy_hand_gesture", runtime.simTime, { force: true, reducedMotion });
              } else {
                const lastR = typeof wrapper.userData.getLastReactionTime === "function" ? wrapper.userData.getLastReactionTime() : -Infinity;
                if (shouldTriggerNpcReaction({ distance: distP, lastReactionTime: lastR, simTime: runtime.simTime, reducedMotion, radius: NPC_REACTION_RADIUS })) {
                  const pick = NPC_REACTION_CLIPS[Math.floor(Math.abs(step.x + step.z) * 3) % NPC_REACTION_CLIPS.length];
                  wrapper.userData.triggerReaction(pick, runtime.simTime, { reducedMotion });
                }
              }
            }
          } else {
            const groundY = typeof streetSurfaceY === "function" ? streetSurfaceY(entry.steerer.x) : 0.188;
            wrapper.position.set(entry.steerer.x, groundY, entry.steerer.z);
            wrapper.rotation.y = entry.steerer.yaw;
            if (hasWalk && wrapper.userData && typeof wrapper.userData.updateWalk === "function") {
              wrapper.userData.updateWalk(0, 0, dt, {
                groundSpeed: 0,
                resting: true,
                reducedMotion
              });
            }
            if (typeof wrapper.userData?.applyLife === "function") {
              wrapper.userData.applyLife(runtime.simTime, dt, lifeOpts);
            }
            // Subtle proximity greeting gesture when player walks close to a paused walker NPC.
            if (!reducedMotion && mode === "exterior" && typeof wrapper.userData?.triggerReaction === "function") {
              const sx = entry.steerer.x;
              const sz = entry.steerer.z;
              const distP = Math.hypot((eyePos[0] ?? 0) - sx, (eyePos[2] ?? 0) - sz);
              const lastR = typeof wrapper.userData.getLastReactionTime === "function" ? wrapper.userData.getLastReactionTime() : -Infinity;
              if (shouldTriggerNpcReaction({ distance: distP, lastReactionTime: lastR, simTime: runtime.simTime, reducedMotion, radius: NPC_REACTION_RADIUS })) {
                const pick = NPC_REACTION_CLIPS[Math.floor(Math.abs(sx + sz) * 3) % NPC_REACTION_CLIPS.length];
                wrapper.userData.triggerReaction(pick, runtime.simTime, { reducedMotion });
              }
            }
          }
          continue;
        }
        if (!p) continue;
        const hidden = Boolean(p.hidden) || Boolean(p.offDuty);
        // Visible in both exterior and interior modes (exteriorGroup is rendered
        // as the doorway/window street view while inside).
        wrapper.visible = !hidden;
        if (!wrapper.visible) {
          // Keep the displacement tracker in sync while hidden so the first
          // visible frame after a loop respawn does not read as a huge stride.
          if (wrapper.userData) {
            wrapper.userData.prevX = p.currentX;
            wrapper.userData.prevZ = p.currentZ;
          }
          continue;
        }
        const moved = computeGlbPedestrianMoved(wrapper, p);
        const effectiveMoved = moved > 1.0 ? 0 : moved;
        const resting = Boolean(p.resting) || (p.pauseTimer > 0) || reducedMotion;
        const expected = Math.max(1e-4, (p.patrol?.speed || 0.8) * Math.max(dt, 1e-4));
        const strideSwing = resting
          ? 0
          : Math.sin(p.strideDistance * 7.2) * 0.34 * (effectiveMoved > 1e-5 ? Math.min(1, effectiveMoved / expected) : 0);
        const actualGroundSpeed = (!resting && effectiveMoved > 1e-5 && dt > 1e-6) ? (effectiveMoved / dt) : 0;
        const groundY = typeof streetSurfaceY === "function" ? streetSurfaceY(p.currentX) : 0.188;
        wrapper.position.set(p.currentX, groundY, p.currentZ);
        wrapper.rotation.y = p.yaw ?? 0;
        const hasWalk = Boolean(wrapper.userData?.hasWalkClip) || (Array.isArray(wrapper.userData?.fallback) && wrapper.userData.fallback.length > 0);
        if (hasWalk && wrapper.userData && typeof wrapper.userData.updateWalk === "function") {
          wrapper.userData.updateWalk(strideSwing, resting ? 0 : effectiveMoved, dt, {
            groundSpeed: actualGroundSpeed,
            resting
          });
        }
      }
    }
    actors.updateSmoke(runtime.simTime, reducedMotion, mode);
    atmosphereFx?.update?.(dt, runtime.simTime, { reducedMotion });
    livingWorld?.update?.(runtime.simTime, reducedMotion, {
      onTrainPass: distNorm => actions.getBrooklynAudio?.()?.playElTrainRumble?.(distNorm)
    });
    interiorStreamer?.update?.(nowMs, eyePos);
    doorsController?.update?.(dt, {
      playerPos: eyePos,
      reducedMotion,
      getDoorRateScale: interiorStreamer ? id => interiorStreamer.getDoorOpenRateScale(id) : null
    });
    const pianoAudioRef = actions.getBrooklynAudio?.();
    pianoApartment?.update?.(dt, runtime.simTime, {
      reducedMotion,
      trackTime: pianoAudioRef?.getPianoTrackTime?.() ?? null,
      audioClockRunning: Boolean(pianoAudioRef?.isPianoAudioClockRunning?.())
    });
    bedroomApartment?.update?.(dt, {
      nightAmount: runtime.nightAmount ?? 0.5,
      reducedMotion
    });
    cornerCafe?.update?.(dt, runtime.simTime, {
      nightAmount: runtime.nightAmount ?? 0.5,
      reducedMotion
    });
    if (trafficSignalState) {
      stepTrafficSignalState(trafficSignalState, dt, { reducedMotion });
      trafficSignalVisuals?.setPhase?.(trafficSignalState.phase, runtime.nightAmount);
    }
    parallelBlock?.step?.({ eyePos, dt, clockHour: runtime.clockHour, simTime: runtime.simTime, reducedMotion, mode });
    vehicles.updateAmbient?.(dt, {
      reducedMotion,
      playerPosition: eyePos,
      crossingGuard: actors.getCrossingGuardPosition?.() || null,
      signalState: trafficSignalState || null
    });
    if (birdsController && mode === "exterior") {
      const vehPos = drivingState.active
        ? eyePos
        : (vehicles.ambientState?.active ? [vehicles.ambientState.direction < 0 ? -2.0 : 2.0, 0, vehicles.ambientState.z] : null);
      birdsController.update(dt, {
        playerPos: eyePos,
        vehiclePos: vehPos,
        reducedMotion,
        onStartle: species => actions.getBrooklynAudio?.()?.playBirdStartle?.(species)
      });
    }
    entries?.update?.(dt, runtime.simTime, reducedMotion);
    architecture.updateBreeze?.(runtime.simTime, reducedMotion);
    if (mode === "exterior") streetProps.animatePortalRings(runtime.simTime, reducedMotion);
    if (mode === "exterior" && (eyePos[2] ?? 0) < -30) {
      const onGreenpoint = isGreenpointPrimary || (parallelOffsetX > 0 && (eyePos[0] ?? 0) > parallelOffsetX * 0.65);
      if (onGreenpoint) actions.notifyExtensionInteract?.({ kind: "pier-visit", errandId: "pier" });
    }

    // M11 procedural Web Audio update & shop door bell chime on walk-in entry.
    const audioEngine = actions.getBrooklynAudio?.();
    if (audioEngine) {
      if (insideSmartBuildingId && insideSmartBuildingId !== lastAudioShopId) {
        audioEngine.playShopBell?.();
      }
      lastAudioShopId = insideSmartBuildingId;
      const trafficActive = Boolean(vehicles.ambientState?.active);
      const trafficDist = trafficActive ? Math.hypot((eyePos[0] ?? 0) - (vehicles.ambientState.direction < 0 ? -2.0 : 2.0), (eyePos[2] ?? 0) - vehicles.ambientState.z) : 99;
      audioEngine.update?.(dt, {
        mode,
        x: eyePos[0] ?? 0,
        y: eyePos[1] ?? PLAYER_EYE_HEIGHT,
        z: eyePos[2] ?? 0,
        yaw: runtime.yaw,
        walkSpeed: seatedState?.active ? 0 : walkSpeed,
        driving: Boolean(drivingState.active),
        carSpeed: Math.abs(drivingState.speed || 0),
        parallelOffsetX,
        isGreenpointPrimary,
        activeSmartBuildingId: insideSmartBuildingId,
        pianoRoomBounds: pianoApartment?.bounds || null,
        pianoDoorOpenAmount: doorsController?.getOpenAmount?.("apartment-entry-door") ?? 0,
        pianoDoorPos: pianoApartment?.bounds?.doorCenter || [-11.40, 4.65, -9.90],
        bedroomRoomBounds: bedroomApartment?.bounds || null,
        bedroomDoorOpenAmount: doorsController?.getOpenAmount?.("bedroom-entry-door") ?? 0,
        bedroomDoorPos: bedroomApartment?.bounds?.doorCenter || [11.40, 4.65, -9.90],
        trafficActive,
        trafficDist,
        trafficSpeed: Math.abs(vehicles.ambientState?.speed || 0),
        clockHour: runtime.clockHour,
        reducedMotion
      });
    }

    // Seamless parallel-street HUD switch when walking across the alley midline.
    if (parallelBlock && siblingData && mode === "exterior") {
      const nextName = resolveParallelStreetLabel(eyePos[0], data.name, siblingData.name, parallelBlock.offsetX);
      if (nextName && nextName !== currentStreetName) {
        currentStreetName = nextName;
        if (domRefs?.worldName) domRefs.worldName.textContent = nextName;
        if (stateRef?.world) stateRef.world.name = nextName;
      }
    }

    // Clock + dirty-checked atmosphere.
    const duration = Math.max(30, data.dayNight?.durationSeconds ?? 180);
    runtime.clockPhase = (runtime.clockPhase + (dt / duration) * (reducedMotion ? 0.3 : 1)) % 1;
    runtime.clockHour = clockHourFromPhase(runtime.clockPhase);
    runtime.nightAmount = getNightAmountForHour(runtime.clockHour);
    const atmo = skyLighting.update({
      clockPhase: runtime.clockPhase,
      clockHour: runtime.clockHour,
      nightAmount: runtime.nightAmount,
      mode,
      reducedMotion,
      simTime: runtime.simTime,
      playerPosition: eyePos,
      skyVisible: exteriorGroup.visible,
      interiorBuildingId: mode === "exterior" ? insideSmartBuildingId : null,
      dt
    });
    if (atmo) {
      architecture.setAtmosphere(atmo);
      streetProps.setAtmosphere(atmo);
      vehicles.setAtmosphere(atmo);
      actors.setAtmosphere(atmo);
      skyline.setAtmosphere(atmo);
      livingWorld?.setAtmosphere?.(atmo);
      pianoApartment?.setAtmosphere?.(atmo);
      cornerCafe?.setAtmosphere?.(atmo);
      entries?.setAtmosphere?.(atmo);
      parallelBlock?.setAtmosphere?.(atmo);
    }

    const zoneId = currentZone?.zoneId ?? null;
    const zoneType = currentZone?.zoneType ?? null;
    let storefrontClockJumped = false;
    if (lastStorefrontClockHour !== null) {
      const clockDiff = Math.abs(runtime.clockHour - lastStorefrontClockHour) % 24;
      storefrontClockJumped = Math.min(clockDiff, 24 - clockDiff) > 1;
    }
    const storefrontContextChanged = mode !== lastStorefrontMode
      || zoneId !== lastStorefrontZoneId
      || zoneType !== lastStorefrontZoneType
      || interiorLoadedHomeId !== lastStorefrontInteriorHomeId
      || storefrontClockJumped;
    if (storefrontContextChanged || nowMs - lastStorefrontRefreshMs >= 1000) {
      architecture.refreshStorefrontStates(nowMs, storefrontContextChanged);
      lastStorefrontRefreshMs = nowMs;
      lastStorefrontMode = mode;
      lastStorefrontZoneId = zoneId;
      lastStorefrontZoneType = zoneType;
      lastStorefrontInteriorHomeId = interiorLoadedHomeId;
      lastStorefrontClockHour = runtime.clockHour;
    }
    if (mode === "exterior" && Array.isArray(smartRooms) && smartRooms.length > 0) {
      let nowInside = null;
      for (const room of smartRooms) {
        if (!room) continue;
        const rFloor = Number.isFinite(room.floorY) ? room.floorY : 0;
        const rCeil = Number.isFinite(room.ceilingY) ? room.ceilingY : 4;
        if (rFloor > 0.5 && ((eyePos[1] ?? 1.65) - 1.65 < rFloor - 0.55 || (eyePos[1] ?? 1.65) - 1.65 > rCeil)) continue;
        if (eyePos[0] > room.innerMinX + 0.1 && eyePos[0] < room.innerMaxX - 0.1 && eyePos[2] > room.innerMinZ + 0.1 && eyePos[2] < room.innerMaxZ - 0.1) {
          nowInside = room;
          break;
        }
      }
      if (nowInside && insideSmartBuildingId !== nowInside.buildingId) {
        insideSmartBuildingId = nowInside.buildingId;
        actions.recordJournalEntry?.("home", nowInside.zoneId || nowInside.buildingId, nowInside.label || nowInside.buildingId);
        actions.showInteractionMessage?.(`Welcome inside ${nowInside.label || nowInside.buildingId}. Walk back out the doorway to return to the street.`);
      } else if (!nowInside && insideSmartBuildingId) {
        const prev = smartRooms.find(r => r && r.buildingId === insideSmartBuildingId);
        if (!prev || eyePos[0] < prev.minX - 0.15 || eyePos[0] > prev.maxX + 0.15 || eyePos[2] < prev.minZ - 0.15 || eyePos[2] > prev.maxZ + 0.15) {
          insideSmartBuildingId = null;
          actions.showInteractionMessage?.("You are back on the street.");
        }
      }
    }
    updateZoneState();
    syncSharedWorldState();
  }

  return {
    update,
    syncSharedWorldState,
    resetFade: () => setCutsceneFade(0)
  };
}
