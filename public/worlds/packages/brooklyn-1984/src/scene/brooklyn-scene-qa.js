// Telemetry, diagnostics, QA state setter, and on-demand live-state snapshot
// helpers for the Brooklyn Three.js scene adapter.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { getNightAmountForHour } from "./brooklyn-look.js";
import { BROOKLYN_GLB_PEDESTRIAN_IDS } from "./brooklyn-glb-pedestrian.js";

export function createBrooklynSceneQa({
  scene,
  camera,
  renderer,
  physics,
  data,
  homes,
  runtime,
  qualityProfile,
  skyLighting,
  anisotropy,
  instancedPropCount,
  localModels,
  architecture,
  avenueBend,
  actors,
  normalizedPortals,
  cutsceneState,
  theaterScreenSurface,
  vehicles,
  brickTex,
  smartBuildings,
  animationLibrary,
  glbPedestrians,
  playerBody,
  birdsController,
  doorsController,
  pianoApartment,
  bedroomApartment,
  cornerCafe,
  interiorStreamer,
  getReducedMotion,
  isCoarsePointer,
  isDisposed,
  actions,
  runtimeLoop
}) {
  function getTelemetryText() {
    const pos = physics.getPlayerPosition();
    const d = physics.getDrivingState();
    const prefix = d.active ? `CAR ${Math.abs(d.speed).toFixed(1)}m/s · ` : "";
    return `${prefix}PBR · X ${pos[0].toFixed(1)} · Z ${pos[2].toFixed(1)}`;
  }

  function getDiagnostics() {
    const physStats = physics.getStats();
    return {
      environment: "street",
      renderer: "three-pbr",
      worldId: data.zones?.worldId || data.id,
      legacyWorldId: data.id,
      position: physStats.playerPosition,
      yaw: runtime.yaw,
      pitch: runtime.pitch,
      clockPhase: runtime.clockPhase,
      clockHour: runtime.clockHour,
      cameraMode: runtime.cameraMode,
      cameraFov: camera.fov,
      cameraAspect: camera.aspect,
      reducedMotion: getReducedMotion(),
      coarsePointer: isCoarsePointer,
      qualityTier: qualityProfile.tier,
      shadowMapSize: skyLighting.shadowSize,
      hasPmremEnv: Boolean(scene.environment),
      anisotropy,
      environmentIntensity: scene.environmentIntensity,
      toneMappingExposure: renderer?.toneMappingExposure,
      instancedPropCount,
      localModelCount: localModels.getPlacedCount(),
      bauhausBuildingId: architecture.bauhausBuildingId,
      buildingGlbIds: architecture.buildingGlbIds,
      avenueBend: {
        length: avenueBend.length,
        buildings: avenueBend.buildingCount,
        lamps: avenueBend.lampCount
      },
      counts: {
        buildings: (data.buildings || []).length,
        homes: homes.length,
        portals: normalizedPortals.length,
        patrols: actors.patrolPeople.length,
        instancedProps: instancedPropCount,
        physicsBodies: physStats.bodyCount
      },
      physics: physStats,
      lastReleaseEvent: runtime.lastReleaseEvent,
      cutscene: {
        active: cutsceneState.active,
        kind: cutsceneState.kind,
        elapsed: cutsceneState.elapsed,
        duration: cutsceneState.duration,
        latched: cutsceneState.returnLatchSeconds > 0
      },
      theaterScreen: theaterScreenSurface.getDiagnostics(),
      portals: normalizedPortals.map(p => ({ id: p.id, targetRef: p.targetRef, realmGate: p.realmGate }))
    };
  }

  function setQaState(opts = {}) {
    if (isDisposed() || !opts || typeof opts !== "object") return null;
    if (opts.exitCar) {
      physics.exitCar();
    }
    if (typeof opts.enterCarId === "string" && opts.enterCarId) {
      const entered = physics.enterCar(opts.enterCarId);
      if (entered && Number.isFinite(entered.yaw)) runtime.yaw = entered.yaw;
    } else if (opts.enterHeroCar) {
      const hero = physics.getHeroCar?.();
      if (hero?.id) {
        const entered = physics.enterCar(hero.id);
        if (entered && Number.isFinite(entered.yaw)) runtime.yaw = entered.yaw;
      }
    }
    if (Number.isFinite(opts.x) || Number.isFinite(opts.z)) {
      const cur = physics.getPlayerPosition();
      const nextX = Number.isFinite(opts.x) ? opts.x : cur[0];
      const nextY = Number.isFinite(opts.y) ? opts.y : cur[1];
      const nextZ = Number.isFinite(opts.z) ? opts.z : cur[2];
      const nextYaw = Number.isFinite(opts.yaw) ? opts.yaw : runtime.yaw;
      physics.setPlayerPose([nextX, nextY, nextZ], nextYaw);
      runtime.smoothedEyeY = NaN;
    }
    if (Number.isFinite(opts.yaw)) runtime.yaw = opts.yaw;
    if (Number.isFinite(opts.pitch)) runtime.pitch = opts.pitch;
    if (typeof opts.cameraMode === "string" && ["third-person", "overhead", "first-person"].includes(opts.cameraMode)) {
      runtime.cameraMode = opts.cameraMode;
      actions.syncCameraButton?.();
    }
    if (Number.isFinite(opts.clockHour)) {
      const hour = ((opts.clockHour % 24) + 24) % 24;
      // clockHourFromPhase(phase) maps phase 0 -> 12:00, so invert by -12h.
      runtime.clockPhase = (((hour - 12) / 24) % 1 + 1) % 1;
      runtime.clockHour = hour;
      runtime.nightAmount = getNightAmountForHour(hour);
    }
    if (Number.isFinite(opts.simTime)) {
      runtime.simTime = Math.max(0, opts.simTime);
    }
    if (typeof opts.headlightsOn === "boolean") {
      runtime.headlightsOn = opts.headlightsOn;
    }
    if (typeof opts.toggleDoorId === "string" && opts.toggleDoorId) {
      doorsController?.toggleDoor?.(opts.toggleDoorId, opts.doorOpen);
      doorsController?.update?.(1.0, { playerPos: physics.getPlayerPosition(), reducedMotion: true });
    }
    if (Number.isFinite(opts.streamerNowMs)) {
      interiorStreamer?.update?.(opts.streamerNowMs, physics.getPlayerPosition());
    }
    if (typeof opts.streamerRequestZone === "string" && opts.streamerRequestZone) {
      interiorStreamer?.requestLoad?.(opts.streamerRequestZone, Number.isFinite(opts.streamerNowMs) ? opts.streamerNowMs : performance.now());
    }
    runtimeLoop.update(0.016, runtime.simTime * 1000, {});
    return getDiagnostics();
  }

  // QA-only snapshot (allocates on demand, never in the frame loop).
  function getLiveState() {
    const traffic = vehicles.ambientState;
    const glbSlotIdSet = new Set(BROOKLYN_GLB_PEDESTRIAN_IDS);
    let proceduralMatchesForGlbSlots = 0;
    scene.traverse(object => {
      const id = object?.userData?.patrolId || object?.userData?.personId;
      if (id && glbSlotIdSet.has(id)) proceduralMatchesForGlbSlots += 1;
    });
    return {
      ambientTraffic: {
        active: Boolean(traffic?.active),
        z: Math.round((traffic?.z ?? 0) * 100) / 100,
        direction: traffic?.direction ?? 0,
        speed: Math.round((traffic?.speed ?? 0) * 100) / 100,
        passCount: traffic?.passCount ?? 0
      },
      brickTexture: {
        anisotropy: brickTex.map?.anisotropy ?? 0,
        minFilter: brickTex.map?.minFilter ?? 0,
        magFilter: brickTex.map?.magFilter ?? 0,
        generateMipmaps: Boolean(brickTex.map?.generateMipmaps),
        hasBumpMap: Boolean(brickTex.bumpMap)
      },
      proceduralMatchesForGlbSlots,
      smartBuildings: Array.from(smartBuildings.values()).map(entry => ({
        buildingId: entry.buildingId,
        colliderCount: entry.smartObjects.colliders.length,
        anchorCount: entry.smartObjects.anchors.length,
        seamlessWalkIn: Boolean(entry.smartObjects.seamlessWalkIn)
      })),
      animationLibrary: {
        loaded: Boolean(animationLibrary?.isLoaded?.()),
        clipCount: animationLibrary ? animationLibrary.listClipNames().length : 0,
        clipNames: animationLibrary ? animationLibrary.listClipNames() : []
      },
      glbPedestrians: glbPedestrians.map(entry => {
        const w = entry.wrapper;
        const ud = w?.userData || {};
        const activeClip = typeof ud.getActiveClipName === "function" ? ud.getActiveClipName() : null;
        const act = (activeClip && ud.actionsByName instanceof Map ? ud.actionsByName.get(activeClip) : null)
          || ud.walkAction
          || null;
        return {
          label: entry.label || w?.name || null,
          patrolId: entry.patrolId,
          static: Boolean(entry.static),
          visible: Boolean(w?.visible),
          activeClip,
          availableClipCount: typeof ud.getAvailableClips === "function" ? ud.getAvailableClips().length : 0,
          x: Math.round((w?.position?.x ?? 0) * 1000) / 1000,
          y: Math.round((w?.position?.y ?? 0) * 1000) / 1000,
          z: Math.round((w?.position?.z ?? 0) * 1000) / 1000,
          yaw: Math.round((w?.rotation?.y ?? 0) * 10000) / 10000,
          hasContactShadow: Boolean(ud.hasContactShadow),
          naturalStrideSpeed: Math.round((ud.naturalStrideSpeed ?? 0) * 10000) / 10000,
          strideDisplacement: ud.strideDisplacement == null ? null : Math.round(ud.strideDisplacement * 10000) / 10000,
          timeScale: Math.round((act?.timeScale ?? 0) * 10000) / 10000,
          paused: Boolean(act?.paused),
          time: Math.round((act?.time ?? 0) * 10000) / 10000,
          instanceOffsetY: Math.round((ud.instance?.position?.y ?? 0) * 100000) / 100000
        };
      }),
      cast: actors.getLiveCastState(),
      playerBody: playerBody.getSnapshot(),
      birds: birdsController.getState(),
      doors: {
        stairwell: doorsController?.getOpenAmount?.("stairwell-street-door") ?? 0,
        apartment: doorsController?.getOpenAmount?.("apartment-entry-door") ?? 0,
        bedroomStairwell: doorsController?.getOpenAmount?.("bedroom-stairwell-door") ?? 0,
        bedroom: doorsController?.getOpenAmount?.("bedroom-entry-door") ?? 0
      },
      pianoApartment: pianoApartment?.getPianistState?.() ?? { loaded: false },
      bedroomApartment: bedroomApartment?.getSleepersState?.() ?? { man: { loaded: false }, woman: { loaded: false } },
      cornerCafe: cornerCafe?.getCafeState?.() ?? { enabled: false, loaded: false },
      interiorStreamer: interiorStreamer?.getSnapshot?.() ?? null
    };
  }

  return {
    getTelemetryText,
    getDiagnostics,
    setQaState,
    getLiveState
  };
}
