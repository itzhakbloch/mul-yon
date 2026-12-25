// Brooklyn proximity prompts, key actions, escape handling, and portal
// triggering. Kept out of the scene orchestrator so each concern stays small.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { findNearbyTalkTarget, getNpcGreeting } from "../npc-greetings.js";
import { isBoardingLatched } from "./brooklyn-cutscenes.js";
import { findNearestSmartAnchor } from "./brooklyn-smart-objects.js";

export const BROOKLYN_CAMERA_MODES = Object.freeze(["third-person", "overhead", "first-person"]);

const CAMERA_MODE_LABELS = Object.freeze({
  "third-person": "Third-person",
  overhead: "Overhead",
  "first-person": "First-person"
});

export function cycleBrooklynCameraMode(current) {
  const index = BROOKLYN_CAMERA_MODES.indexOf(current);
  if (index === -1) return BROOKLYN_CAMERA_MODES[0];
  return BROOKLYN_CAMERA_MODES[(index + 1) % BROOKLYN_CAMERA_MODES.length];
}

export function createBrooklynInteractions({
  physics,
  data,
  actions = {},
  storefrontSigns = [],
  storefrontStates = {},
  patrolPeople = [],
  normalizedPortals = [],
  boardings = [],
  cutsceneState = null,
  onStartBoardingCutscene = null,
  onSkipBoardingCutscene = null,
  runtime,
  getClockPhase,
  syncSharedWorldState = () => {},
  smartBuildings = null
}) {
  function getNearbyPrompt() {
    const inspectState = physics.getInspectState();
    if (inspectState.active) {
      const prop = physics.getInspectableProps().find(p => p.propId === inspectState.propId);
      return {
        id: "return-prop",
        label: `PUT BACK ${(prop?.label || "PROP").toUpperCase()}`,
        keyHint: "E",
        onTrigger: () => {
          physics.endInspectProp();
          actions.showInteractionMessage?.(prop ? `${prop.label} returned to its home anchor.` : "Prop returned.");
          syncSharedWorldState();
        }
      };
    }

    if (physics.getDrivingState().active) {
      return {
        id: "exit-car",
        label: "STEP OUT OF THE CAR",
        keyHint: "E",
        onTrigger: () => {
          const res = physics.exitCar();
          if (res?.ok) actions.showInteractionMessage?.("You step back onto the street.");
          else if (res?.reason) actions.showInteractionMessage?.(res.reason);
          syncSharedWorldState();
        }
      };
    }

    if (physics.getMode() !== "exterior") {
      const activeHome = physics.getActiveHome();
      if (activeHome?.mediaFixture) {
        return {
          id: `theater-${activeHome.id}`,
          label: "WATCH THE BIJOU SCREENING",
          keyHint: "E",
          onTrigger: () => actions.openTheaterPanel?.()
        };
      }
      const cabinet = actions.getNearbyArcadeCabinet?.();
      if (cabinet) {
        return {
          id: `arcade-${cabinet.cabinetId}`,
          label: `PLAY ${cabinet.name.toUpperCase()} · ${cabinet.tokenCost} TOKEN`,
          keyHint: "E",
          onTrigger: () => actions.openArcadeCabinet?.(cabinet.cabinetId)
        };
      }
      return null;
    }

    const pos = physics.getPlayerPosition();

    // Diegetic vehicle entries: a moored submarine at the waterfront pier and
    // a launch shuttle at the far end of the avenue. Suppressed while a
    // boarding cutscene is running or immediately after returning from one.
    if (!cutsceneState?.active && !isBoardingLatched(cutsceneState)) {
      for (const boarding of boardings) {
        if (!boarding || !Array.isArray(boarding.position)) continue;
        const distance = Math.hypot(pos[0] - boarding.position[0], pos[2] - boarding.position[1]);
        if (distance > (boarding.radius ?? 4.5)) continue;
        return {
          id: boarding.id,
          label: boarding.label,
          keyHint: "E",
          onTrigger: () => {
            const synthesizedPortal = {
              id: boarding.id,
              label: boarding.label,
              targetWorldId: boarding.targetWorldId,
              position: [boarding.position[0], 0, boarding.position[1]],
              realmGate: true
            };
            if (typeof onStartBoardingCutscene === "function") {
              onStartBoardingCutscene(boarding, synthesizedPortal);
            } else {
              actions.transitionThroughPortal?.(synthesizedPortal);
            }
          }
        };
      }
    }

    const drivableCars = typeof physics.getDrivableCars === "function"
      ? physics.getDrivableCars()
      : (physics.getHeroCar() ? [physics.getHeroCar()] : []);
    let nearestCar = null;
    let nearestCarDist = Infinity;
    for (const car of drivableCars) {
      if (!car || !Array.isArray(car.position)) continue;
      const dist = Math.hypot(pos[0] - car.position[0], pos[2] - car.position[2]);
      if (dist <= 3.4 && dist < nearestCarDist) {
        nearestCar = car;
        nearestCarDist = dist;
      }
    }
    if (nearestCar) {
      const carLabel = nearestCar.label === "Renault 5" ? "SIT IN THE RENAULT 5" : "SIT IN THE CAR";
      return {
        id: "enter-car",
        label: carLabel,
        keyHint: "E",
        onTrigger: () => {
          const entered = physics.enterCar(nearestCar.id);
          if (entered) {
            runtime.yaw = entered.yaw;
            runtime.pitch = 0;
            const vehicleName = nearestCar.label === "Renault 5" ? "the yellow Renault 5" : "the driver's seat";
            actions.showInteractionMessage?.(`You slide into ${vehicleName}. W/Up accelerates, S/Down brakes, A/D steers, E steps out.`);
            syncSharedWorldState();
          }
        }
      };
    }

    for (const prop of physics.getInspectableProps()) {
      const d = Math.hypot(pos[0] - prop.home.position.x, pos[2] - prop.home.position.z);
      if (d <= (prop.inspect.maxDistanceMeters || 2.5)) {
        return {
          id: `inspect-${prop.propId}`,
          label: `INSPECT ${prop.label.toUpperCase()}`,
          keyHint: "E",
          onTrigger: () => {
            const res = physics.beginInspectProp(prop.propId, { x: pos[0], y: pos[1], z: pos[2] });
            if (res.ok) {
              actions.recordJournalEntry?.("prop", prop.propId, res.inspection.accessibility.label, res.inspection.accessibility.description);
              actions.showInteractionMessage?.(`${res.inspection.accessibility.label}: ${res.inspection.accessibility.description}`);
              syncSharedWorldState();
            }
          }
        };
      }
    }

    if (data.newspaper) {
      const [nx, , nz] = data.newspaper.position;
      if (Math.hypot(pos[0] - nx, pos[2] - nz) <= 3.2) {
        return {
          id: "newsstand-read",
          label: "READ THE DAILY BULLETIN",
          keyHint: "E",
          onTrigger: () => actions.openNewspaper?.()
        };
      }
    }

    if (smartBuildings instanceof Map && smartBuildings.size > 0) {
      for (const entry of smartBuildings.values()) {
        if (!entry?.smartObjects) continue;
        const anchor = findNearestSmartAnchor(
          entry.smartObjects,
          { x: pos[0], y: pos[1], z: pos[2] },
          { interactableOnly: true, placement: entry.placement }
        );
        if (!anchor) continue;
        return {
          id: `smart-${entry.buildingId}-${anchor.id}`,
          label: anchor.prompt || "INTERACT",
          keyHint: "E",
          onTrigger: () => {
            if (anchor.action === "storefront-card" && anchor.storefrontId) {
              const sign = storefrontSigns.find(s => s.storefrontId === anchor.storefrontId);
              if (sign) {
                actions.openStorefrontCard?.(sign);
                return;
              }
            }
            if (anchor.action === "arcade") {
              actions.openArcadeCabinet?.("grid-viper");
              return;
            }
            if (anchor.action === "music-toggle" || anchor.kind === "music") {
              const msg = actions.toggleMusicProp?.(anchor, entry.buildingId);
              actions.showInteractionMessage?.(msg || "A warm 1984 groove fills the room.");
              return;
            }
            if (anchor.kind === "mirror") {
              actions.showInteractionMessage?.("Looking sharp in October 1984 Brooklyn.");
              return;
            }
            actions.showInteractionMessage?.("1984 remedies, vitamins, and glass apothecary bottles line the shelves.");
          }
        };
      }
    }

    for (const sign of storefrontSigns) {
      if (Math.hypot(pos[0] - sign.position[0], pos[2] - sign.position[2]) <= 2.4) {
        const status = storefrontStates[sign.storefrontId];
        return {
          id: `storefront-hours-${sign.storefrontId}`,
          label: `${sign.name} · ${(status?.state || "closed").toUpperCase()}`,
          keyHint: "E",
          onTrigger: () => actions.openStorefrontCard?.(sign)
        };
      }
    }

    const candidates = patrolPeople.map(p => ({
      npcId: p.id,
      kind: "patrol",
      resting: Boolean(p.resting),
      position: [p.currentX, p.currentZ]
    }));
    const talk = findNearbyTalkTarget(candidates, { x: pos[0], z: pos[2] });
    if (talk.ok && talk.target) {
      return {
        id: `talk-${talk.target.npcId}`,
        label: "TALK TO A NEIGHBOR",
        keyHint: "E",
        onTrigger: () => {
          const g = getNpcGreeting({
            npcId: talk.target.npcId,
            kind: talk.target.kind,
            resting: talk.target.resting,
            clockPhase: getClockPhase()
          });
          if (g.ok) actions.showInteractionMessage?.(g.greeting.text);
        }
      };
    }

    return null;
  }

  function handleKeyAction(code) {
    if (cutsceneState?.active && (code === "Space" || code === "Enter" || code === "Click")) {
      if (typeof onSkipBoardingCutscene === "function") {
        return Boolean(onSkipBoardingCutscene());
      }
      return false;
    }
    if (code === "KeyV") {
      runtime.cameraMode = cycleBrooklynCameraMode(runtime.cameraMode);
      actions.showInteractionMessage?.(`Camera: ${CAMERA_MODE_LABELS[runtime.cameraMode] || runtime.cameraMode}`);
      return true;
    }
    if (code === "KeyL") {
      runtime.headlightsOn = !runtime.headlightsOn;
      actions.showInteractionMessage?.(`Headlights: ${runtime.headlightsOn ? "ON" : "OFF"}`);
      return true;
    }
    return false;
  }

  function handleEscape() {
    if (cutsceneState?.active && typeof onSkipBoardingCutscene === "function") {
      return Boolean(onSkipBoardingCutscene());
    }
    if (physics.getInspectState().active) {
      const prop = physics.endInspectProp();
      actions.showInteractionMessage?.(prop ? `${prop.label} returned to its home anchor.` : "Prop returned.");
      syncSharedWorldState();
      return true;
    }
    if (physics.getDrivingState().active) {
      const res = physics.exitCar();
      if (res?.ok) {
        actions.showInteractionMessage?.("You step back onto the street.");
      } else if (res?.reason) {
        actions.showInteractionMessage?.(res.reason);
      }
      syncSharedWorldState();
      return true;
    }
    return false;
  }

  function triggerPortal(portalId) {
    const portal = normalizedPortals.find(p => p.id === portalId) ?? normalizedPortals[0] ?? null;
    if (!portal) return false;
    actions.transitionThroughPortal?.(portal);
    return true;
  }

  return { getNearbyPrompt, handleKeyAction, handleEscape, triggerPortal };
}
