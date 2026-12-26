// Low-poly vehicle, avatar, and cockpit mesh builders. Pure TypedArray output
// for WebGL upload; no DOM, WebGL context, storage, or network access.

import { DEFAULT_AVATAR_SPEC, computeAvatarJointTransforms } from "../core/camera/player-avatar-spec.js";
import {
  colorFromBytes,
  createBoxMesh,
  createCapsuleMesh,
  createConeMesh,
  createCylinderMesh,
  createIcosphereMesh,
  createPlaneMesh,
  createRingMesh,
  mergeMeshes,
  transformMesh
} from "./mesh-core.js";

export const VEHICLE_MESH_VERSION = 1;
export const AVATAR_PART_IDS = Object.freeze([
  "head", "visor", "torso", "hips", "pack",
  "arm-left", "forearm-left", "hand-left",
  "arm-right", "forearm-right", "hand-right",
  "leg-left", "shin-left", "foot-left",
  "leg-right", "shin-right", "foot-right"
]);

const SKIN = colorFromBytes([198, 150, 118]);
const SHIRT = colorFromBytes([64, 104, 138]);
const PANTS = colorFromBytes([52, 58, 74]);
const BOOTS = colorFromBytes([38, 34, 32]);
const VISOR = colorFromBytes([120, 220, 240]);
const PACK = colorFromBytes([84, 90, 98]);

const HULL_OCEAN = colorFromBytes([196, 148, 58]);
const HULL_DARK = colorFromBytes([58, 66, 72]);
const GLASS = colorFromBytes([120, 214, 234]);
const TRIM = colorFromBytes([222, 226, 230]);
const WARNING = colorFromBytes([214, 96, 64]);

const SHIP_WHITE = colorFromBytes([218, 222, 226]);
const SHIP_ACCENT = colorFromBytes([206, 88, 62]);
const SHIP_DARK = colorFromBytes([64, 70, 78]);
const CANOPY = colorFromBytes([110, 196, 226]);

function restJoints(spec) {
  return computeAvatarJointTransforms(spec.joints, {});
}

function part(id, jointId, mesh, options = {}) {
  return {
    id,
    jointId,
    grounded: options.grounded === true,
    mesh
  };
}

function summarize(parts, id, extra = {}) {
  const merged = mergeMeshes(parts.map(entry => entry.mesh), { name: `${id}-merged` });
  return {
    id,
    parts,
    merged,
    bounds: merged.bounds,
    triangleCount: merged.triangleCount,
    vertexCount: merged.vertexCount,
    ...extra
  };
}

/** Articulated avatar matching the Phase 1 joint spec, feet grounded at y=0. */
export function buildAvatarMeshes(spec = DEFAULT_AVATAR_SPEC) {
  const avatar = spec && Array.isArray(spec.joints) ? spec : DEFAULT_AVATAR_SPEC;
  const joints = restJoints(avatar);
  const at = id => joints[id]?.position ?? [0, 0, 0];
  const head = at("head");
  const torso = at("torso");
  const hips = at("hips");
  const shoulderLeft = at("shoulder-left");
  const elbowLeft = at("elbow-left");
  const handLeft = at("hand-left");
  const shoulderRight = at("shoulder-right");
  const elbowRight = at("elbow-right");
  const handRight = at("hand-right");
  const legLeft = at("leg-left");
  const kneeLeft = at("knee-left");
  const legRight = at("leg-right");
  const kneeRight = at("knee-right");

  const parts = [
    part("head", "head", transformMesh(createIcosphereMesh({ radius: 0.14, subdivisions: 2, color: SKIN }), { translate: [head[0], head[1] + 0.02, head[2]] })),
    part("visor", "head", transformMesh(createPlaneMesh({ width: 0.18, height: 0.08, axis: "z", color: VISOR }), { translate: [head[0], head[1] + 0.03, head[2] - 0.135], rotation: [0, Math.PI, 0] })),
    part("torso", "torso", transformMesh(createBoxMesh({ width: 0.34, height: 0.46, depth: 0.2, color: SHIRT }), { translate: [torso[0], torso[1], torso[2]] })),
    part("hips", "hips", transformMesh(createBoxMesh({ width: 0.3, height: 0.16, depth: 0.19, color: PANTS }), { translate: [hips[0], hips[1], hips[2]] })),
    part("pack", "torso", transformMesh(createBoxMesh({ width: 0.24, height: 0.3, depth: 0.12, color: PACK }), { translate: [torso[0], torso[1] + 0.02, torso[2] + 0.16] })),
    part("arm-left", "shoulder-left", transformMesh(createCapsuleMesh({ radius: 0.045, height: 0.22, radialSegments: 8, capSegments: 3, color: SHIRT }), { translate: [shoulderLeft[0], (shoulderLeft[1] + elbowLeft[1]) / 2, shoulderLeft[2]] })),
    part("forearm-left", "elbow-left", transformMesh(createCapsuleMesh({ radius: 0.038, height: 0.18, radialSegments: 8, capSegments: 3, color: SKIN }), { translate: [elbowLeft[0], (elbowLeft[1] + handLeft[1]) / 2, elbowLeft[2]] })),
    part("hand-left", "hand-left", transformMesh(createIcosphereMesh({ radius: 0.055, subdivisions: 1, color: SKIN }), { translate: handLeft })),
    part("arm-right", "shoulder-right", transformMesh(createCapsuleMesh({ radius: 0.045, height: 0.22, radialSegments: 8, capSegments: 3, color: SHIRT }), { translate: [shoulderRight[0], (shoulderRight[1] + elbowRight[1]) / 2, shoulderRight[2]] })),
    part("forearm-right", "elbow-right", transformMesh(createCapsuleMesh({ radius: 0.038, height: 0.18, radialSegments: 8, capSegments: 3, color: SKIN }), { translate: [elbowRight[0], (elbowRight[1] + handRight[1]) / 2, elbowRight[2]] })),
    part("hand-right", "hand-right", transformMesh(createIcosphereMesh({ radius: 0.055, subdivisions: 1, color: SKIN }), { translate: handRight })),
    part("leg-left", "leg-left", transformMesh(createCapsuleMesh({ radius: 0.065, height: 0.3, radialSegments: 8, capSegments: 3, color: PANTS }), { translate: [legLeft[0], (legLeft[1] + kneeLeft[1]) / 2, legLeft[2]] })),
    part("shin-left", "knee-left", transformMesh(createCapsuleMesh({ radius: 0.055, height: 0.3, radialSegments: 8, capSegments: 3, color: PANTS }), { translate: [kneeLeft[0], kneeLeft[1] / 2, kneeLeft[2]] })),
    part("foot-left", "foot-left", transformMesh(createBoxMesh({ width: 0.13, height: 0.1, depth: 0.28, color: BOOTS }), { translate: [legLeft[0], 0.05, legLeft[2] - 0.05] }), { grounded: true }),
    part("leg-right", "leg-right", transformMesh(createCapsuleMesh({ radius: 0.065, height: 0.3, radialSegments: 8, capSegments: 3, color: PANTS }), { translate: [legRight[0], (legRight[1] + kneeRight[1]) / 2, legRight[2]] })),
    part("shin-right", "knee-right", transformMesh(createCapsuleMesh({ radius: 0.055, height: 0.3, radialSegments: 8, capSegments: 3, color: PANTS }), { translate: [kneeRight[0], kneeRight[1] / 2, kneeRight[2]] })),
    part("foot-right", "foot-right", transformMesh(createBoxMesh({ width: 0.13, height: 0.1, depth: 0.28, color: BOOTS }), { translate: [legRight[0], 0.05, legRight[2] - 0.05] }), { grounded: true })
  ];
  return {
    version: VEHICLE_MESH_VERSION,
    specId: avatar.id ?? DEFAULT_AVATAR_SPEC.id,
    ...summarize(parts, "player-avatar", {
      groundedParts: parts.filter(entry => entry.grounded).map(entry => entry.id)
    })
  };
}

/** Submarine exterior plus cockpit interior shell and instrument anchors. */
export function buildSubmarineMeshes(options = {}) {
  const hullRadius = 1.05;
  const hullCenterY = 1.2;
  const exteriorParts = [
    part("hull", null, transformMesh(createCapsuleMesh({ radius: hullRadius, height: 5.2, radialSegments: 16, capSegments: 5, color: HULL_OCEAN }), { translate: [0, hullCenterY, 0], rotation: [Math.PI / 2, 0, 0] })),
    part("conning-tower", null, transformMesh(createCylinderMesh({ radius: 0.55, height: 0.7, radialSegments: 16, color: HULL_DARK }), { translate: [0, hullCenterY + 1.0, -0.6] })),
    part("tower-hatch", null, transformMesh(createCylinderMesh({ radius: 0.36, height: 0.14, radialSegments: 16, color: TRIM }), { translate: [0, hullCenterY + 1.4, -0.6] })),
    part("viewport-glass", null, transformMesh(createPlaneMesh({ width: 0.5, height: 0.5, axis: "z", color: GLASS }), { translate: [0, hullCenterY + 0.2, -3.42] })),
    part("viewport-ring", null, transformMesh(createRingMesh({ innerRadius: 0.28, outerRadius: 0.4, thickness: 0.07, radialSegments: 20, color: TRIM }), { translate: [0, hullCenterY + 0.2, -3.44], rotation: [Math.PI / 2, 0, 0] })),
    part("dive-plane-left", null, transformMesh(createBoxMesh({ width: 1.4, height: 0.1, depth: 0.5, color: HULL_DARK }), { translate: [-1.15, hullCenterY, -1.6] })),
    part("dive-plane-right", null, transformMesh(createBoxMesh({ width: 1.4, height: 0.1, depth: 0.5, color: HULL_DARK }), { translate: [1.15, hullCenterY, -1.6] })),
    part("rudder", null, transformMesh(createBoxMesh({ width: 0.12, height: 1.1, depth: 0.8, color: HULL_DARK }), { translate: [0, hullCenterY + 0.35, 2.6] })),
    part("propeller-hub", null, transformMesh(createCylinderMesh({ radius: 0.12, height: 0.4, radialSegments: 12, color: TRIM }), { translate: [0, hullCenterY, 3.65], rotation: [Math.PI / 2, 0, 0] })),
    part("propeller-blade-a", null, transformMesh(createBoxMesh({ width: 0.12, height: 0.8, depth: 0.06, color: TRIM }), { translate: [0, hullCenterY, 3.7], rotation: [0, 0, 0.5] })),
    part("propeller-blade-b", null, transformMesh(createBoxMesh({ width: 0.12, height: 0.8, depth: 0.06, color: TRIM }), { translate: [0, hullCenterY, 3.7], rotation: [0, 0, 0.5 + Math.PI / 2] })),
    part("floodlight-left", null, transformMesh(createCylinderMesh({ radius: 0.13, height: 0.3, radialSegments: 12, color: WARNING }), { translate: [-0.55, hullCenterY - 0.55, -3.1], rotation: [Math.PI / 2, 0, 0] })),
    part("floodlight-right", null, transformMesh(createCylinderMesh({ radius: 0.13, height: 0.3, radialSegments: 12, color: WARNING }), { translate: [0.55, hullCenterY - 0.55, -3.1], rotation: [Math.PI / 2, 0, 0] }))
  ];

  const interiorParts = [
    part("cockpit-floor", null, transformMesh(createBoxMesh({ width: 1.6, height: 0.08, depth: 2.2, color: HULL_DARK }), { translate: [0, 0.6, -0.6] })),
    part("frame-front", null, transformMesh(createBoxMesh({ width: 1.6, height: 0.1, depth: 0.1, color: TRIM }), { translate: [0, 1.55, -1.7] })),
    part("frame-rear", null, transformMesh(createBoxMesh({ width: 1.6, height: 0.1, depth: 0.1, color: TRIM }), { translate: [0, 1.55, 0.5] })),
    part("frame-left", null, transformMesh(createBoxMesh({ width: 0.1, height: 0.1, depth: 2.2, color: TRIM }), { translate: [-0.8, 1.55, -0.6] })),
    part("frame-right", null, transformMesh(createBoxMesh({ width: 0.1, height: 0.1, depth: 2.2, color: TRIM }), { translate: [0.8, 1.55, -0.6] })),
    part("helm-console", null, transformMesh(createBoxMesh({ width: 1.2, height: 0.5, depth: 0.45, color: HULL_DARK }), { translate: [0, 0.92, -1.2] })),
    part("helm-wheel", null, transformMesh(createRingMesh({ innerRadius: 0.16, outerRadius: 0.22, thickness: 0.06, radialSegments: 16, color: TRIM }), { translate: [0, 1.22, -1.2], rotation: [Math.PI / 2, 0, 0] })),
    part("sonar-screen", null, transformMesh(createPlaneMesh({ width: 0.6, height: 0.4, axis: "z", color: GLASS }), { translate: [0.42, 1.35, -1.18] })),
    part("pressure-dial", null, transformMesh(createCylinderMesh({ radius: 0.11, height: 0.05, radialSegments: 16, color: TRIM }), { translate: [-0.42, 1.3, -1.18], rotation: [Math.PI / 2, 0, 0] }))
  ];

  const exterior = summarize(exteriorParts, "submarine-exterior");
  const interior = summarize(interiorParts, "submarine-interior", {
    anchors: {
      helm: [0, 1.22, -1.2],
      pressureDial: [-0.42, 1.3, -1.18],
      sonarScreen: {
        position: [0.42, 1.35, -1.18],
        size: [0.6, 0.4],
        uvRect: [0, 0, 1, 1]
      }
    }
  });
  return { version: VEHICLE_MESH_VERSION, id: "submarine", exterior, interior, options: { ...options } };
}

/** Spaceship exterior plus cockpit interior shell and instrument anchors. */
export function buildSpaceshipMeshes(options = {}) {
  const centerY = 1.1;
  const exteriorParts = [
    part("fuselage", null, transformMesh(createCapsuleMesh({ radius: 0.45, height: 3, radialSegments: 14, capSegments: 4, color: SHIP_WHITE }), { translate: [0, centerY, 0.2], rotation: [Math.PI / 2, 0, 0] })),
    part("nose-cone", null, transformMesh(createConeMesh({ radius: 0.45, height: 1.2, radialSegments: 14, color: SHIP_WHITE }), { translate: [0, centerY, -2.2], rotation: [-Math.PI / 2, 0, 0] })),
    part("wing-left", null, transformMesh(createBoxMesh({ width: 2.6, height: 0.1, depth: 1.3, color: SHIP_WHITE }), { translate: [-1.3, centerY - 0.1, 0.5], rotation: [0, -0.35, 0.06] })),
    part("wing-right", null, transformMesh(createBoxMesh({ width: 2.6, height: 0.1, depth: 1.3, color: SHIP_WHITE }), { translate: [1.3, centerY - 0.1, 0.5], rotation: [0, 0.35, -0.06] })),
    part("wing-stripe-left", null, transformMesh(createBoxMesh({ width: 2.2, height: 0.12, depth: 0.16, color: SHIP_ACCENT }), { translate: [-1.3, centerY - 0.08, 0.2], rotation: [0, -0.35, 0.06] })),
    part("wing-stripe-right", null, transformMesh(createBoxMesh({ width: 2.2, height: 0.12, depth: 0.16, color: SHIP_ACCENT }), { translate: [1.3, centerY - 0.08, 0.2], rotation: [0, 0.35, -0.06] })),
    part("canopy", null, transformMesh(createIcosphereMesh({ radius: 1, subdivisions: 2, color: CANOPY }), { translate: [0, centerY + 0.36, -1.0], scale: [0.32, 0.2, 0.5] })),
    part("dorsal-stabilizer", null, transformMesh(createBoxMesh({ width: 0.1, height: 0.9, depth: 1.1, color: SHIP_WHITE }), { translate: [0, centerY + 0.55, 1.35] })),
    part("thruster-nozzle", null, transformMesh(createCylinderMesh({ radius: 0.34, radiusTop: 0.42, height: 0.5, radialSegments: 14, color: SHIP_DARK }), { translate: [0, centerY, 2.05], rotation: [Math.PI / 2, 0, 0] })),
    part("thruster-ring-a", null, transformMesh(createRingMesh({ innerRadius: 0.26, outerRadius: 0.36, thickness: 0.06, radialSegments: 18, color: SHIP_ACCENT }), { translate: [0, centerY, 2.25], rotation: [Math.PI / 2, 0, 0] })),
    part("thruster-ring-b", null, transformMesh(createRingMesh({ innerRadius: 0.18, outerRadius: 0.26, thickness: 0.05, radialSegments: 18, color: SHIP_ACCENT }), { translate: [0, centerY, 2.32], rotation: [Math.PI / 2, 0, 0] })),
    part("skid-nose", null, transformMesh(createBoxMesh({ width: 0.12, height: 0.55, depth: 0.12, color: SHIP_DARK }), { translate: [0, 0.275, -1.3] }), { grounded: true }),
    part("skid-left", null, transformMesh(createBoxMesh({ width: 0.12, height: 0.55, depth: 0.12, color: SHIP_DARK }), { translate: [-0.8, 0.275, 1.2] }), { grounded: true }),
    part("skid-right", null, transformMesh(createBoxMesh({ width: 0.12, height: 0.55, depth: 0.12, color: SHIP_DARK }), { translate: [0.8, 0.275, 1.2] }), { grounded: true })
  ];

  const interiorParts = [
    part("cockpit-floor", null, transformMesh(createBoxMesh({ width: 0.9, height: 0.06, depth: 1.4, color: SHIP_DARK }), { translate: [0, 0.85, -0.6] })),
    part("seat", null, transformMesh(createBoxMesh({ width: 0.42, height: 0.6, depth: 0.4, color: SHIP_DARK }), { translate: [0, 1.1, 0.1] })),
    part("dashboard", null, transformMesh(createBoxMesh({ width: 1.0, height: 0.32, depth: 0.28, color: SHIP_DARK }), { translate: [0, 1.12, -1.05] })),
    part("hud-pane", null, transformMesh(createPlaneMesh({ width: 0.5, height: 0.3, axis: "z", color: CANOPY }), { translate: [0, 1.5, -0.9], rotation: [0, Math.PI, 0] })),
    part("throttle-stick", null, transformMesh(createCylinderMesh({ radius: 0.04, height: 0.34, radialSegments: 10, color: TRIM }), { translate: [0.34, 1.2, -0.7], rotation: [0.4, 0, 0.2] })),
    part("attitude-ball", null, transformMesh(createIcosphereMesh({ radius: 0.09, subdivisions: 1, color: GLASS }), { translate: [-0.3, 1.28, -1.0] })),
    part("canopy-rim", null, transformMesh(createRingMesh({ innerRadius: 0.42, outerRadius: 0.48, thickness: 0.05, radialSegments: 20, color: TRIM }), { translate: [0, 1.58, -0.9], rotation: [Math.PI / 2, 0, 0] }))
  ];

  const exterior = summarize(exteriorParts, "spaceship-exterior");
  const interior = summarize(interiorParts, "spaceship-interior", {
    anchors: {
      hudPane: { position: [0, 1.5, -0.9], size: [0.5, 0.3] },
      throttleStick: [0.34, 1.2, -0.7],
      attitudeIndicator: [-0.3, 1.28, -1.0]
    }
  });
  return { version: VEHICLE_MESH_VERSION, id: "spaceship", exterior, interior, options: { ...options } };
}
