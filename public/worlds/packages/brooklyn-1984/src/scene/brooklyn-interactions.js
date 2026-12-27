// Brooklyn proximity prompts, key actions, escape handling, and portal
// triggering. Kept out of the scene orchestrator so each concern stays small.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { findNearbyTalkTarget, getNpcGreeting } from "../data/npc-greetings.js";
import { isBoardingLatched } from "./brooklyn-cutscenes.js";
import { findNearestSmartAnchor, isPointInsideSmartRoom } from "./brooklyn-smart-objects.js";
import { BROOKLYN_EXTERIOR_PROP_PLACEMENTS } from "./brooklyn-props-glb.js";
import { NPC_REACTION_CLIPS } from "./brooklyn-cast-glb.js";
import {
  BROOKLYN_BARBER_BOARD,
  BROOKLYN_DINER_MOMENT,
  getCharacterFlavorLine
} from "../data/brooklyn-flavor-copy.js";
import { clockHourFromPhase } from "../data/patrol.js";

export const BROOKLYN_NEWSBOX_HEADLINES = Object.freeze([
  "OCT 18, 1984 · ATLANTIC AVE: Harbor ferry adds late Friday run past Pier 4.",
  "OCT 18, 1984 · BROOKLYN: Marina Diner pie special sells out before 2 PM again.",
  "OCT 18, 1984 · GREENPOINT: Local merchants prep autumn sidewalk fair and coat drive.",
  "OCT 18, 1984 · WEATHER: Crisp evening ahead — glowing street lamps along Hoyt St."
]);

export const BROOKLYN_OCCUPIED_BENCH_IDS = Object.freeze(["bench-west-north", "bench-east-south"]);

export const BROOKLYN_BENCH_SEAT_EYE_Y = 1.18;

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

export const CAR_INTERACT_MAX_RADIUS = 2.55;
export const RENAULT5_INTERACT_MAX_RADIUS = 2.45;
export const CAR_INTERACT_CLOSE_RADIUS = 1.85;
export const CAR_INTERACT_FACING_DOT = 0.45;
export const CAR_INTERACT_CLOSE_DOT = -0.25;

/**
 * Pure proximity + facing check for entering a parked/drivable car.
 * Prevents sidewalk doorway interactions (facing toward shop/apartment doors)
 * from being hijacked by a curb-parked Renault 5 / sedan / taxi.
 */
export function isCarInteractableFromPose(car, playerPos, playerYaw = 0, options = {}) {
  if (!car || !Array.isArray(car.position) || !Array.isArray(playerPos)) return false;
  const px = Number(playerPos[0]) || 0;
  const py = Number.isFinite(playerPos[1]) ? playerPos[1] : 1.65;
  const pz = Number(playerPos[2]) || 0;
  // Never prompt for street-level cars from 2nd-floor apartments.
  if (py > 2.6) return false;

  const dx = (Number(car.position[0]) || 0) - px;
  const dz = (Number(car.position[2]) || 0) - pz;
  const dist = Math.hypot(dx, dz);
  const isCompact = car.label === "Renault 5";
  const maxRadius = Number.isFinite(options.maxRadius)
    ? options.maxRadius
    : (isCompact ? RENAULT5_INTERACT_MAX_RADIUS : CAR_INTERACT_MAX_RADIUS);
  if (dist > maxRadius) return false;

  const yaw = Number.isFinite(playerYaw) ? playerYaw : 0;
  const fwdX = Math.sin(yaw);
  const fwdZ = -Math.cos(yaw);

  // Sidewalk/doorway guard: if standing near a facade (|x| >= 5.65) and facing
  // toward the building wall/door, never hijack with a street car behind the player.
  if (Math.abs(px) >= 5.65 && (fwdX * Math.sign(px)) > 0.25) {
    return false;
  }

  if (dist < 1e-4) return true;
  const dot = (fwdX * dx + fwdZ * dz) / dist;
  const minDot = dist > CAR_INTERACT_CLOSE_RADIUS ? CAR_INTERACT_FACING_DOT : CAR_INTERACT_CLOSE_DOT;
  return dot >= minDot;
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
  smartBuildings = null,
  doorsController = null,
  getGlbPedestrians = null,
  seatedState = null,
  parallelOffsetX = 0,
  isGreenpointPrimary = false
}) {
  let newsboxIndex = 0;
  let dinerMomentIndex = 0;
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

    if (seatedState?.active) {
      return {
        id: "stand-bench",
        label: "STAND UP",
        keyHint: "E",
        onTrigger: () => {
          seatedState.active = false;
          seatedState.benchId = null;
          actions.showInteractionMessage?.("You stand back up on the sidewalk.");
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

    // Working hinged doors (street stairwell door, 2nd-floor apartment door, swinging shop doors)
    const doorPrompt = doorsController?.getPrompt?.(pos);
    if (doorPrompt) return doorPrompt;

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
      if (!isCarInteractableFromPose(car, pos, runtime?.yaw ?? 0)) continue;
      const dist = Math.hypot(pos[0] - car.position[0], pos[2] - car.position[2]);
      if (dist < nearestCarDist) {
        nearestCar = car;
        nearestCarDist = dist;
      }
    }
    if (nearestCar) {
      const carLabel = nearestCar.label === "Renault 5"
        ? "SIT IN THE RENAULT 5"
        : nearestCar.label === "NYC Taxi"
          ? "SIT IN THE NYC TAXI"
          : nearestCar.label === "Station Wagon"
            ? "SIT IN THE STATION WAGON"
            : "SIT IN THE CAR";
      return {
        id: "enter-car",
        label: carLabel,
        keyHint: "E",
        onTrigger: () => {
          const entered = physics.enterCar(nearestCar.id);
          if (entered) {
            runtime.yaw = entered.yaw;
            runtime.pitch = 0;
            actions.getBrooklynAudio?.()?.unlock?.();
            actions.getBrooklynAudio?.()?.playCarIgnition?.();
            const vehicleName = nearestCar.label === "Renault 5"
              ? "the yellow Renault 5"
              : nearestCar.label === "NYC Taxi"
                ? "the 1984 NYC taxi"
                : nearestCar.label === "Station Wagon"
                  ? "the station wagon"
                  : "the 1984 sedan";
            actions.showInteractionMessage?.(`You slide into ${vehicleName}. W/Up accelerates, S/Down brakes, A/D steers, R radio, H honks, E steps out.`);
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
          onTrigger: () => {
            actions.notifyExtensionInteract?.({ kind: "newsstand", errandId: "headlines" });
            if (typeof actions.openBrooklynLedger === "function") actions.openBrooklynLedger();
            else actions.openNewspaper?.();
          }
        };
      }
    }

    if (smartBuildings instanceof Map && smartBuildings.size > 0 && (pos[1] ?? 1.65) < 2.8) {
      for (const entry of smartBuildings.values()) {
        if (!entry?.smartObjects) continue;
        const anchor = findNearestSmartAnchor(
          entry.smartObjects,
          { x: pos[0], y: pos[1], z: pos[2] },
          { interactableOnly: true, placement: entry.placement, roomBounds: entry.room || null }
        );
        if (!anchor) continue;
        const promptLabel = anchor.action === "arcade"
          ? "ADMIRE GRID VIPER (1984)"
          : (anchor.prompt || "INTERACT");
        return {
          id: `smart-${entry.buildingId}-${anchor.id}`,
          label: promptLabel,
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
              if (actions.notifyExtensionInteract?.({ kind: "arcade-cabinet", buildingId: entry.buildingId, anchorId: anchor.id, errandId: "diner" })) {
                return;
              }
              actions.showInteractionMessage?.("Grid Viper (1984) — CRT attract screen glowing softly.");
              return;
            }
            if (anchor.action === "music-toggle" || anchor.kind === "music") {
              if (entry.buildingId === "marina-diner") actions.notifyExtensionInteract?.({ kind: "music", buildingId: entry.buildingId, errandId: "diner" });
              const msg = actions.toggleMusicProp?.(anchor, entry.buildingId);
              actions.showInteractionMessage?.(msg || "A warm 1984 groove fills the room.");
              return;
            }
            if (anchor.kind === "mirror") {
              actions.notifyExtensionInteract?.({ kind: "mirror", buildingId: entry.buildingId, errandId: "mirror" });
              actions.showInteractionMessage?.(`${BROOKLYN_BARBER_BOARD.title} — ${BROOKLYN_BARBER_BOARD.summary}`);
              return;
            }
            actions.showInteractionMessage?.("1984 remedies, vitamins, and glass apothecary bottles line the shelves.");
          }
        };
      }

      // M24 Needle & Groove vinyl crate browser (record_bin_rack).
      const ngRoom = smartBuildings.get("needle-groove")?.room;
      const inNgRoom = ngRoom
        ? isPointInsideSmartRoom({ x: pos[0], y: pos[1], z: pos[2] }, ngRoom)
        : (pos[0] >= 6.9 && pos[0] <= 12.1 && pos[2] >= -11.5 && pos[2] <= -2.5);
      if (inNgRoom) {
        const binHit = (Math.hypot(pos[0] - 8.56, pos[2] + 4.68) <= 2.5 ||
                        Math.hypot(pos[0] - 8.56, pos[2] + 9.32) <= 2.5 ||
                        Math.hypot(pos[0] - 9.70, pos[2] + 3.05) <= 2.5 ||
                        Math.hypot(pos[0] - 9.70, pos[2] + 10.95) <= 2.5);
        if (binHit) {
          return {
            id: "needle-groove-vinyl-browser",
            label: "BROWSE VINYL SLEEVES",
            keyHint: "E",
            onTrigger: () => actions.openVinylBrowser?.()
          };
        }
      }

      // M24 Marina Diner coffee & specials moment (pure slice-of-life, zero currency).
      const dinerRoom = smartBuildings.get("marina-diner")?.room;
      if (dinerRoom && isPointInsideSmartRoom({ x: pos[0], y: pos[1], z: pos[2] }, dinerRoom)) {
        if (pos[0] >= 9.0 && pos[0] <= 11.1 && pos[2] >= 2.8 && pos[2] <= 7.9) {
          return {
            id: "marina-diner-coffee-moment",
            label: "POUR STEAMING COFFEE",
            keyHint: "E",
            onTrigger: () => {
              const audio = actions.getBrooklynAudio?.();
              audio?.unlock?.();
              audio?.playCoffeeSip?.();
              const line = BROOKLYN_DINER_MOMENT.lines[dinerMomentIndex % BROOKLYN_DINER_MOMENT.lines.length];
              dinerMomentIndex += 1;
              actions.showInteractionMessage?.(line);
            }
          };
        }
      }
    }

    // M11 payphone booths & newspaper honor boxes (world-space prop placements).
    for (const prop of BROOKLYN_EXTERIOR_PROP_PLACEMENTS) {
      if (prop.prop !== "payphone" && prop.prop !== "newsbox") continue;
      if (isGreenpointPrimary && prop.street !== "greenpoint") continue;
      const ox = prop.street === "greenpoint" && !isGreenpointPrimary ? parallelOffsetX : 0;
      const d = Math.hypot(pos[0] - (prop.x + ox), pos[2] - prop.z);
      if (d > 2.2) continue;
      if (prop.prop === "payphone") {
        return {
          id: `payphone-${prop.id}`,
          label: "PICK UP PAYPHONE",
          keyHint: "E",
          onTrigger: () => {
            const audio = actions.getBrooklynAudio?.();
            audio?.unlock?.();
            audio?.playPayphoneDialTone?.();
            actions.notifyExtensionInteract?.({ kind: "payphone", propId: prop.id, errandId: "payphone" });
            actions.showInteractionMessage?.("Dial tone... 10 cents for a local Brooklyn call. (555-0184)");
          }
        };
      }
      return {
        id: `newsbox-${prop.id}`,
        label: "READ THE BROOKLYN LEDGER",
        keyHint: "E",
        onTrigger: () => {
          actions.notifyExtensionInteract?.({ kind: "newsbox", propId: prop.id, errandId: "headlines" });
          if (typeof actions.openBrooklynLedger === "function") {
            actions.openBrooklynLedger();
            return;
          }
          const line = BROOKLYN_NEWSBOX_HEADLINES[newsboxIndex % BROOKLYN_NEWSBOX_HEADLINES.length];
          newsboxIndex += 1;
          actions.showInteractionMessage?.(line);
        }
      };
    }

    // M11 unoccupied sidewalk benches (skip benches occupied by elder_guard / man_suit).
    const benches = (data.streetFurniture || []).filter(item => item.type === "bench" && item.id && !BROOKLYN_OCCUPIED_BENCH_IDS.includes(item.id));
    for (const bench of benches) {
      const [bx, , bz] = bench.position || [0, 0, 0];
      if (Math.hypot(pos[0] - bx, pos[2] - bz) <= 2.1) {
        return {
          id: `bench-sit-${bench.id}`,
          label: "SIT ON BENCH",
          keyHint: "E",
          onTrigger: () => {
            if (seatedState) {
              seatedState.active = true;
              seatedState.benchId = bench.id;
              seatedState.eyeY = BROOKLYN_BENCH_SEAT_EYE_Y;
            }
            actions.showInteractionMessage?.("You take a quiet seat on the wooden bench. Press E to stand back up.");
          }
        };
      }
    }

    // Hide exterior storefront hours prompts while player is inside any smart room.
    let insideAnySmartRoom = false;
    if (smartBuildings instanceof Map) {
      for (const entry of smartBuildings.values()) {
        if (entry?.room && isPointInsideSmartRoom({ x: pos[0], y: pos[1], z: pos[2] }, entry.room)) {
          insideAnySmartRoom = true;
          break;
        }
      }
    }
    if (!insideAnySmartRoom && (pos[1] ?? 1.65) < 2.8) {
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
    }

    const candidates = patrolPeople.map(p => ({
      npcId: p.id,
      kind: "patrol",
      resting: Boolean(p.resting),
      position: [p.currentX, p.currentZ]
    }));
    const glbList = typeof getGlbPedestrians === "function" ? getGlbPedestrians() : null;
    if (Array.isArray(glbList)) {
      for (const entry of glbList) {
        if (!entry?.wrapper?.visible) continue;
        const gx = entry.steerer ? entry.steerer.x : (Number.isFinite(entry.x) ? entry.x : entry.wrapper.position.x);
        const gz = entry.steerer ? entry.steerer.z : (Number.isFinite(entry.z) ? entry.z : entry.wrapper.position.z);
        candidates.push({
          npcId: entry.label || entry.patrolId || "neighbor",
          kind: "resident",
          resting: Boolean(entry.static),
          position: [gx, gz],
          wrapper: entry.wrapper
        });
      }
    }
    if ((pos[1] ?? 1.65) < 2.8) {
      const talk = findNearbyTalkTarget(candidates, { x: pos[0], z: pos[2] });
      if (talk.ok && talk.target) {
        return {
          id: `talk-${talk.target.npcId}`,
          label: "GREET NEIGHBOR",
          keyHint: "E",
          onTrigger: () => {
            const matched = candidates.find(c => c.npcId === talk.target.npcId && c.wrapper);
            if (matched?.wrapper?.userData?.triggerReaction) {
              const clip = NPC_REACTION_CLIPS[Math.floor(Math.abs(pos[0] + pos[2]) * 3) % NPC_REACTION_CLIPS.length];
              matched.wrapper.userData.triggerReaction(clip, runtime.simTime || 0, { force: true });
            }
            const flavor = getCharacterFlavorLine(talk.target.npcId, clockHourFromPhase(getClockPhase()));
            if (flavor) {
              actions.showInteractionMessage?.(flavor);
              return;
            }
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
