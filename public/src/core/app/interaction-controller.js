import { createCarState, stepCarState } from "../../car-controller.js";
import { describeZoneResolution, resolveWorldZone } from "../worlds/zone-rules.js";
import { resolvePropInspection } from "../../prop-inspector.js";
import { stepInspectRotation } from "../../inspect-rotation.js";
import {
  acceptSparringConsent,
  consumeSparringRespawn,
  declineSparringConsent,
  describeSparringRing,
  forfeitSparringRing,
  getSparringRingPrompt,
  stepSparringRing
} from "../../sparring-ring.js";
import { findNearbyTalkTarget, getNpcGreeting } from "../../../worlds/packages/brooklyn-1984/src/data/npc-greetings.js";

export function createInteractionController({
  dom,
  state,
  moduleRegistry,
  getModuleContext,
  actions
}) {
  const { shell, newspaperPanel, storefrontPanel, arcadePanel, theaterPanel, avatarPanel, homeEditorPanel, educationPanel, moderationPanel } = dom;

  function applyInspectRotation(pitchDeltaDegrees, yawDeltaDegrees) {
    if (!state.world?.inspect?.active || !state.world.inspect.limits) return;
    // Accumulate continuous drag degrees before snapping. Snapping the stored
    // display angle on every pointermove made small deltas round back to 0.
    const next = stepInspectRotation(
      { pitch: state.world.inspect.rawPitch ?? 0, yaw: state.world.inspect.rawYaw ?? 0 },
      state.world.inspect.limits,
      pitchDeltaDegrees,
      yawDeltaDegrees
    );
    state.world.inspect.rawPitch = next.rawPitch;
    state.world.inspect.rawYaw = next.rawYaw;
    state.world.inspect.pitch = (next.pitch * Math.PI) / 180;
    state.world.inspect.yaw = (next.yaw * Math.PI) / 180;
  }

  function beginPropInspect(prop) {
    const inspection = resolvePropInspection(prop, {
      x: state.camera.position[0],
      y: state.camera.position[1],
      z: state.camera.position[2]
    });
    if (!inspection.ok || !inspection.inRange) return;
    state.world.inspect = {
      active: true,
      propId: inspection.propId,
      pitch: 0,
      yaw: 0,
      rawPitch: 0,
      rawYaw: 0,
      limits: inspection.rotationLimits
    };
    state.keys.clear();
    state.dragging = false;
    document.exitPointerLock?.();
    actions.recordJournalEntry("prop", inspection.propId, inspection.accessibility.label, inspection.accessibility.description);
    actions.showInteractionMessage(`${inspection.accessibility.label}: ${inspection.accessibility.description}`);
  }

  function endPropInspect() {
    if (!state.world?.inspect?.active) return;
    const entry = state.world.inspectProps?.find(candidate => candidate.prop.propId === state.world.inspect.propId);
    state.world.inspect = { active: false, propId: null, pitch: 0, yaw: 0, rawPitch: 0, rawYaw: 0, limits: null };
    actions.showInteractionMessage(entry ? `${entry.prop.label} returned to its home anchor.` : "Prop returned.");
  }

  function getNearbyInspectableProp() {
    if (!state.world?.inspectProps?.length) return null;
    let nearest = null;
    for (const entry of state.world.inspectProps) {
      const inspection = resolvePropInspection(entry.prop, {
        x: state.camera.position[0],
        y: state.camera.position[1],
        z: state.camera.position[2]
      });
      if (!inspection.ok || !inspection.inRange) continue;
      if (!nearest || inspection.distanceMeters < nearest.inspection.distanceMeters) {
        nearest = { prop: entry.prop, inspection };
      }
    }
    return nearest;
  }

  function getNearbyStorefront() {
    if (!state.world?.storefrontSigns?.length) return null;
    let nearest = null;
    for (const sign of state.world.storefrontSigns) {
      const distance = Math.hypot(
        state.camera.position[0] - sign.position[0],
        state.camera.position[2] - sign.position[2]
      );
      if (distance > 2.4) continue;
      if (!nearest || distance < nearest.distance) nearest = { ...sign, distance };
    }
    return nearest;
  }

  // ---- Ambient NPC greetings (lowest prompt priority) ----
  function getNearbyTalkTarget() {
    if (!state.world || state.world.mode !== "exterior") return null;
    const candidates = [];
    for (const person of state.world.patrolPeople || []) {
      candidates.push({
        npcId: person.id,
        kind: "patrol",
        resting: Boolean(person.resting),
        position: [person.currentX, person.currentZ]
      });
    }
    (state.world.data?.people || []).forEach((person, index) => {
      if (person.patrol) return;
      candidates.push({
        npcId: `resident-${index}`,
        kind: "resident",
        resting: false,
        position: [person.position[0], person.position[2]]
      });
    });
    const result = findNearbyTalkTarget(candidates, { x: state.camera.position[0], z: state.camera.position[2] });
    return result.ok ? result.target : null;
  }

  function talkToNearbyNpc(target) {
    let nearestSign = null;
    let nearestDistance = Infinity;
    for (const sign of state.world.storefrontSigns || []) {
      const distance = Math.hypot(sign.position[0] - target.position[0], sign.position[2] - target.position[1]);
      if (distance < nearestDistance && distance <= 12) {
        nearestSign = sign;
        nearestDistance = distance;
      }
    }
    const status = nearestSign ? state.world.storefrontStates?.[nearestSign.storefrontId] : null;
    const result = getNpcGreeting({
      npcId: target.npcId,
      kind: target.kind,
      resting: target.resting,
      clockPhase: state.world.clockPhase ?? 0,
      storefront: nearestSign
        ? { id: nearestSign.storefrontId, name: nearestSign.name, state: status?.state ?? "closed" }
        : null
    });
    if (!result.ok) {
      actions.showInteractionMessage(result.errors[0]);
      return;
    }
    actions.showInteractionMessage(result.greeting.text);
  }

  function updateZoneFeedback() {
    if (!state.world?.data?.zones) return;
    const resolution = resolveWorldZone(state.world.data.zones, {
      x: state.camera.position[0],
      z: state.camera.position[2]
    });
    if (!resolution.ok) return;
    const previous = state.world.currentZone;
    state.world.currentZone = resolution;
    if (!previous) return;
    if (previous.zoneId !== resolution.zoneId || previous.zoneType !== resolution.zoneType) {
      actions.showInteractionMessage(describeZoneResolution(resolution));
    }
  }

  // ---- Friendly sparring ring (consent first) ----
  function handleSparringAction(action) {
    if (!state.world?.data?.zones) return;
    const context = {
      zoneDocument: state.world.data.zones,
      position: { x: state.camera.position[0], z: state.camera.position[2] }
    };
    if (action === "consent") {
      const result = acceptSparringConsent(state.sparringRing, context);
      if (!result.ok) {
        actions.showInteractionMessage(result.errors[0]);
        return;
      }
      state.sparringRing = result.state;
      actions.showInteractionMessage(`Friendly sparring started at ${state.sparringRing.zoneLabel}: round 1 of ${state.sparringRing.maxRounds}. Press E to forfeit.`);
    } else if (action === "forfeit") {
      const result = forfeitSparringRing(state.sparringRing);
      if (result.ok) state.sparringRing = result.state;
    }
  }

  function findSafeRespawn(respawn) {
    for (const [offsetX, offsetZ] of [[0, 0], [.8, 0], [-.8, 0], [0, .8], [0, -.8], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) {
      const x = respawn.x + offsetX;
      const z = respawn.z + offsetZ;
      if (!actions.isBlocked(x, z)) return { x, z };
    }
    return null;
  }

  function updateSparringRing(delta) {
    if (!state.world?.data?.zones || !shell.classList.contains("is-playing")) return;
    const result = stepSparringRing(state.sparringRing, {
      zoneDocument: state.world.data.zones,
      position: { x: state.camera.position[0], z: state.camera.position[2] },
      deltaSeconds: delta
    });
    if (!result.ok) return;
    const previousEvent = state.sparringRing.lastEvent;
    state.sparringRing = result.state;
    if (state.sparringRing.lastEvent !== previousEvent && ["prompt", "round-advanced", "completed", "cancelled"].includes(state.sparringRing.lastEvent)) {
      actions.showInteractionMessage(describeSparringRing(state.sparringRing));
    }
    if (!state.sparringRing.respawnPending) return;
    const consumed = consumeSparringRespawn(state.sparringRing);
    if (!consumed.ok) return;
    const target = findSafeRespawn(consumed.respawn);
    if (!target) return;
    state.sparringRing = consumed.state;
    state.camera.position = [target.x, state.camera.position[1], target.z];
    state.camera.velocity = [0, 0, 0];
    actions.showInteractionMessage(`Returned to the promenade at X ${target.x.toFixed(1)} · Z ${target.z.toFixed(1)}.`);
  }

  // ---- Drivable hero car ----
  function getDriverSeat(hero) {
    const yaw = hero.yaw;
    const rightX = Math.cos(yaw), rightZ = Math.sin(yaw);
    const forwardX = Math.sin(yaw), forwardZ = -Math.cos(yaw);
    return [hero.position[0] - rightX * .35 - forwardX * .12, 1.16, hero.position[2] - rightZ * .35 - forwardZ * .12];
  }

  function isCarBlocked(x, z, yaw) {
    const halfWidth = 1.0;
    const halfLength = 2.05;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    for (const [localX, localZ] of [
      [-halfWidth, -halfLength],
      [halfWidth, -halfLength],
      [-halfWidth, halfLength],
      [halfWidth, halfLength],
      [0, 0]
    ]) {
      if (actions.isBlocked(x + localX * cos - localZ * sin, z + localX * sin + localZ * cos)) return true;
    }
    return false;
  }

  function updateDriving(delta, intent) {
    const hero = state.world.heroCar;
    if (!hero) return;
    const previousYaw = state.world.driving.carState.yaw;
    const stepped = stepCarState(
      state.world.driving.carState,
      { throttle: intent.forward, steer: intent.strafe },
      delta
    );
    if (stepped.speed !== 0 && isCarBlocked(stepped.x, stepped.z, stepped.yaw)) {
      state.world.driving.carState = { ...state.world.driving.carState, speed: 0 };
      state.world.driving.blocked = true;
    } else {
      state.world.driving.carState = stepped;
      state.world.driving.blocked = false;
    }
    const carState = state.world.driving.carState;
    hero.position = [carState.x, hero.position[1], carState.z];
    hero.yaw = carState.yaw;
    state.camera.yaw += carState.yaw - previousYaw;
    state.camera.position = getDriverSeat(hero);
    state.camera.velocity = [0, 0, 0];
    state.world.driving.speed = carState.speed;
    state.world.driving.steerAngle = carState.steer * 1.1;
  }

  function enterCar() {
    const hero = state.world?.heroCar;
    if (!hero || state.world.driving?.active) return;
    state.world.walkingPose = { position: [...state.camera.position], yaw: state.camera.yaw, pitch: state.camera.pitch };
    state.world.driving = {
      active: true,
      carState: createCarState({ x: hero.position[0], z: hero.position[2], yaw: hero.yaw }),
      speed: 0,
      steerAngle: 0,
      blocked: false,
      savedColliders: state.world.activeScene.colliders
    };
    moduleRegistry.setActiveVehicleController("builtin-car", getModuleContext());
    // The parked hero's own collider must not block the car once it is driven.
    state.world.activeScene.colliders = state.world.activeScene.colliders.filter(collider => collider !== hero.collider);
    state.keys.clear();
    state.dragging = false;
    state.camera.position = getDriverSeat(hero);
    state.camera.yaw = hero.yaw;
    state.camera.pitch = 0;
    state.camera.velocity = [0, 0, 0];
    actions.showInteractionMessage("You slide into the driver's seat. W/Up accelerates, S/Down brakes, A/D steers, E steps out.");
  }

  function exitCar() {
    const hero = state.world?.heroCar;
    if (!hero || !state.world.driving?.active) return;
    const candidates = [
      [1.6, 0],
      [-1.6, 0],
      [0, 2.6],
      [0, -2.6]
    ].map(([localX, localZ]) => [
      hero.position[0] + localX * Math.cos(hero.yaw) - localZ * Math.sin(hero.yaw),
      hero.position[2] + localX * Math.sin(hero.yaw) + localZ * Math.cos(hero.yaw)
    ]);
    const clear = candidates.find(([x, z]) => !actions.isBlocked(x, z));
    if (!clear) {
      actions.showInteractionMessage("No clear space to step out of the car.");
      return;
    }
    hero.collider.minX = hero.position[0] - 1.15;
    hero.collider.maxX = hero.position[0] + 1.15;
    hero.collider.minZ = hero.position[2] - 2.2;
    hero.collider.maxZ = hero.position[2] + 2.2;
    if (state.world.driving.savedColliders) state.world.activeScene.colliders = state.world.driving.savedColliders;
    state.world.driving = { active: false };
    state.world.walkingPose = null;
    moduleRegistry.setActiveVehicleController("builtin-walk", getModuleContext());
    state.camera.position = [clear[0], 1.65, clear[1]];
    state.camera.velocity = [0, 0, 0];
    actions.showInteractionMessage("You step back onto the street.");
  }

  function getNearbyInteraction() {
    if (
      !state.world ||
      !shell.classList.contains("is-playing") ||
      !newspaperPanel.hidden ||
      !storefrontPanel.hidden ||
      !arcadePanel.hidden ||
      actions.isMenuOpen() ||
      actions.isCompanionOpen()
    ) {
      return null;
    }
    if (state.world.inspect?.active) {
      const entry = state.world.inspectProps?.find(candidate => candidate.prop.propId === state.world.inspect.propId);
      return {
        id: "return-prop",
        label: `PUT BACK ${(entry?.prop.label ?? "PROP").toUpperCase()}`,
        keyHint: "E",
        onTrigger: endPropInspect
      };
    }
    if (state.world.driving?.active) {
      return { id: "exit-car", label: "STEP OUT OF THE CAR", keyHint: "E", onTrigger: exitCar };
    }
    if (state.world.mode !== "exterior") {
      const activeHome = state.world.activeHome;
      if (activeHome?.mediaFixture) {
        return {
          id: `theater-${activeHome.id}`,
          label: "WATCH THE BIJOU SCREENING",
          keyHint: "E",
          onTrigger: () => actions.openTheaterPanel?.()
        };
      }
      const cabinet = actions.getNearbyArcadeCabinet();
      if (!cabinet) return null;
      return {
        id: `arcade-${cabinet.cabinetId}`,
        label: `PLAY ${cabinet.name.toUpperCase()} · ${cabinet.tokenCost} TOKEN`,
        keyHint: "E",
        onTrigger: () => actions.openArcadeCabinet(cabinet.cabinetId)
      };
    }
    if (state.world.heroCar) {
      const [carX, , carZ] = state.world.heroCar.position;
      if (Math.hypot(state.camera.position[0] - carX, state.camera.position[2] - carZ) <= 3.4) {
        return { id: "enter-car", label: "SIT IN THE CAR", keyHint: "E", onTrigger: enterCar };
      }
    }
    const inspectable = getNearbyInspectableProp();
    if (inspectable) {
      return {
        id: `inspect-${inspectable.prop.propId}`,
        label: `INSPECT ${inspectable.prop.label.toUpperCase()}`,
        keyHint: "E",
        onTrigger: () => beginPropInspect(inspectable.prop)
      };
    }
    if (state.world.newspaper) {
      const [standX, , standZ] = state.world.newspaper.position;
      if (Math.hypot(state.camera.position[0] - standX, state.camera.position[2] - standZ) <= 3.2) {
        return {
          id: "newsstand-read",
          label: "READ THE DAILY BULLETIN",
          keyHint: "E",
          onTrigger: () => actions.openNewspaper()
        };
      }
    }
    const storefront = getNearbyStorefront();
    if (storefront) {
      const status = state.world.storefrontStates?.[storefront.storefrontId];
      const stateLabel = status?.state ?? "closed";
      return {
        id: `storefront-hours-${storefront.storefrontId}`,
        label: `${storefront.name} · ${stateLabel.toUpperCase()}`,
        keyHint: "E",
        onTrigger: () => actions.openStorefrontCard(storefront)
      };
    }
    const sparring = getSparringRingPrompt(state.sparringRing);
    if (sparring) {
      return {
        id: sparring.id,
        label: sparring.label,
        keyHint: sparring.keyHint,
        onTrigger: () => handleSparringAction(sparring.action)
      };
    }
    const talkTarget = getNearbyTalkTarget();
    if (talkTarget) {
      return {
        id: `talk-${talkTarget.npcId}`,
        label: "TALK TO A NEIGHBOR",
        keyHint: "E",
        onTrigger: () => talkToNearbyNpc(talkTarget)
      };
    }
    return moduleRegistry.resolveInteraction(getModuleContext());
  }

  function updateInteractionPrompt() {
    actions.setInteractionPrompt(getNearbyInteraction());
  }

  function handleEscape() {
    if (theaterPanel?.hidden === false) actions.closeTheaterPanel?.();
    else if (avatarPanel?.hidden === false) actions.closeAvatarPanel?.();
    else if (homeEditorPanel?.hidden === false) actions.closeHomeEditorPanel?.();
    else if (educationPanel?.hidden === false) actions.closeEducationPanel?.();
    else if (moderationPanel?.hidden === false) actions.closeModerationPanel?.();
    else if (state.world?.inspect?.active) endPropInspect();
    else if (!newspaperPanel.hidden) actions.closeNewspaper();
    else if (!storefrontPanel.hidden) actions.closeStorefrontCard();
    else if (actions.isCompanionOpen()) actions.closeCompanion();
    else if (actions.isMenuOpen()) actions.closeMenu({ relock: false });
    else if (moduleRegistry.handleEscape(getModuleContext()).handled) { /* handled by module */ }
    else if (state.activeEngine === "three" && actions.handleThreeEscape?.()) { /* handled by Three.js adapter */ }
    else if (state.sparringRing.status === "prompt") {
      const declined = declineSparringConsent(state.sparringRing);
      if (declined.ok) {
        state.sparringRing = declined.state;
        actions.showInteractionMessage(describeSparringRing(state.sparringRing));
      }
    } else if (state.sparringRing.status === "active") {
      const forfeited = forfeitSparringRing(state.sparringRing);
      if (forfeited.ok) state.sparringRing = forfeited.state;
    } else if (shell.classList.contains("is-playing")) actions.leaveWorld();
  }

  return {
    applyInspectRotation,
    endPropInspect,
    updateZoneFeedback,
    updateSparringRing,
    updateDriving,
    updateInteractionPrompt,
    handleEscape
  };
}
