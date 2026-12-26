// Pure registration adapter that mounts the ocean/space expansion modules onto
// the shared module registry (public/src/module-registry.js).
// Zero DOM, WebGL, storage, or network dependencies: every descriptor is
// read-only, opt-in behind the "expansions" feature flag, and disposes as a
// no-op so existing Brooklyn gameplay is untouched.

import * as cameraRig from "./core/camera/camera-rig.js";
import * as cameraModesExtra from "./core/camera/camera-modes-extra.js";
import * as avatarSpec from "./core/camera/player-avatar-spec.js";
import * as vehicleContract from "./vehicles/vehicle-contract.js";
import * as submarineController from "./vehicles/submarine-controller.js";
import * as spaceshipController from "./vehicles/spaceship-controller.js";
import * as underwaterScene from "./biomes/underwater-scene.js";
import * as spaceScene from "./biomes/space-scene.js";
import * as transitGraph from "./biomes/transit-graph.js";
import * as audioCues from "./expansion-systems/audio-cues.js";
import * as discoveryMissions from "./expansion-systems/discovery-missions.js";
import * as vehicleSystems from "./expansion-systems/vehicle-systems.js";

export const EXPANSION_REGISTRY_VERSION = 1;
export const EXPANSION_FEATURE_FLAG = "expansions";

const EXPANSION_MODULES = Object.freeze([
  Object.freeze({ id: "expansion-camera-rig", namespace: "camera.rig", version: cameraRig.CAMERA_RIG_VERSION }),
  Object.freeze({ id: "expansion-camera-modes", namespace: "camera.modes", version: cameraModesExtra.CAMERA_EXTRA_VERSION }),
  Object.freeze({ id: "expansion-avatar-spec", namespace: "camera.avatar", version: avatarSpec.AVATAR_SPEC_VERSION }),
  Object.freeze({ id: "expansion-vehicle-contract", namespace: "vehicles.contract", version: vehicleContract.VEHICLE_CONTRACT_VERSION }),
  Object.freeze({ id: "expansion-submarine", namespace: "vehicles.submarine", version: submarineController.SUBMARINE_CONTROLLER_VERSION }),
  Object.freeze({ id: "expansion-spaceship", namespace: "vehicles.spaceship", version: spaceshipController.SPACESHIP_CONTROLLER_VERSION }),
  Object.freeze({ id: "expansion-underwater-scene", namespace: "biomes.underwater", version: underwaterScene.UNDERWATER_SCENE_VERSION }),
  Object.freeze({ id: "expansion-space-scene", namespace: "biomes.space", version: spaceScene.SPACE_SCENE_VERSION }),
  Object.freeze({ id: "expansion-transit-graph", namespace: "biomes.transit", version: transitGraph.TRANSIT_GRAPH_VERSION }),
  Object.freeze({ id: "expansion-audio-cues", namespace: "systems.audio", version: audioCues.AUDIO_CUES_VERSION }),
  Object.freeze({ id: "expansion-discovery", namespace: "systems.discovery", version: discoveryMissions.DISCOVERY_MISSIONS_VERSION }),
  Object.freeze({ id: "expansion-vehicle-systems", namespace: "systems.vehicles", version: vehicleSystems.VEHICLE_SYSTEMS_VERSION })
]);

/**
 * Describe the pure expansion modules without exposing their implementations.
 * Returns frozen metadata in stable registration order.
 */
export function listExpansionModules() {
  return Object.freeze(
    EXPANSION_MODULES.map(({ id, namespace, version }) => Object.freeze({ id, namespace, version }))
  );
}

/**
 * Register every pure expansion module on a module registry created by
 * createModuleRegistry(). All entries are read-only lifecycle descriptors
 * gated behind the "expansions" feature flag, so registering them never
 * changes existing world behavior. Registering twice skips duplicates.
 *
 * @param {object} registry Registry returned by createModuleRegistry().
 * @param {{ enabled?: boolean }} [options] `enabled: true` turns the feature flag on.
 */
export function registerExpansionModules(registry, { enabled = false } = {}) {
  const flag = EXPANSION_FEATURE_FLAG;
  if (!registry || typeof registry.register !== "function") {
    return { ok: false, flag, registered: [], skipped: [], errors: ["registry: expected a module registry"] };
  }
  if (enabled && typeof registry.setFlag === "function") {
    registry.setFlag(flag, true);
  }
  const registered = [];
  const skipped = [];
  const errors = [];
  for (const descriptor of EXPANSION_MODULES) {
    const result = registry.register({
      id: descriptor.id,
      featureFlag: flag,
      onDispose: () => {}
    });
    if (result.ok) registered.push(descriptor.id);
    else if (/already registered/.test(result.error)) skipped.push(descriptor.id);
    else errors.push(`${descriptor.id}: ${result.error}`);
  }
  return {
    ok: errors.length === 0,
    flag,
    enabled: typeof registry.isEnabled === "function" ? registry.isEnabled(flag) : enabled,
    registered,
    skipped,
    errors
  };
}
