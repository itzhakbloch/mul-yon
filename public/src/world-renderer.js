import { buildPatrolObstacles, clockHourFromPhase, createPatrolStates } from "./patrol.js";
import { createProceduralTextureRegistry } from "./procedural-textures.js";
import { resolveStorefrontAvailability } from "./storefront-hours.js";
import { validatePropDocument } from "./prop-inspector.js";
import { getStreetBackdropElements } from "./street-backdrop.js";
import { ALLEY_MOUTH_X, getAlleyDressingElements } from "./alley-dressing.js";
import {
  getHeroCarLightElements,
  getLampHeadPosition,
  getNightLampElements,
  getNightLighting
} from "./night-lighting.js";
import {
  getPortalThresholdElements,
  getZoneBoundaryElements,
  getZoneSignLabels
} from "./zone-visuals.js";

// Supporting surfaces shared by street geometry, entity grounding, and tests.
// The textured sidewalk overlay is drawn at y=0.188; the asphalt sits at 0.02.
export const SIDEWALK_TOP = 0.188;
export const ASPHALT_TOP = 0.02;
// Street micro-details sit just above the asphalt but below the 0.05 zone paint.
export const MANHOLE_TOP = ASPHALT_TOP + 0.018;
export const DRAIN_GRATE_TOP = ASPHALT_TOP + 0.024;

function entityPosition(position) {
  if (!Array.isArray(position) || position.length < 3) return [0, 0, 0];
  return [Number(position[0]) || 0, Number(position[1]) || 0, Number(position[2]) || 0];
}

// Static street entities are authored at y=0, which means the sidewalk
// surface rather than the world origin, so their mesh base is lifted.
export function getStaticGroundY(position) {
  const y = entityPosition(position)[1];
  return y === 0 ? SIDEWALK_TOP : y;
}

// Ground height for walking NPCs crossing between the asphalt gutter and the
// raised curb/sidewalk. The short blend keeps feet on both surfaces.
export function getStreetSurfaceHeight(x, street) {
  const roadHalf = (Number(street?.width) || 11) / 2;
  const distance = Math.abs(Number(x) || 0);
  const gutterEdge = roadHalf - 0.34;
  const curbEdge = roadHalf - 0.16;
  if (distance <= gutterEdge) return ASPHALT_TOP;
  if (distance >= curbEdge) return SIDEWALK_TOP;
  const t = (distance - gutterEdge) / (curbEdge - gutterEdge);
  const eased = t * t * (3 - 2 * t);
  return ASPHALT_TOP + (SIDEWALK_TOP - ASPHALT_TOP) * eased;
}

function getPersonOrigin(person, isPatrol) {
  if (isPatrol) return [0, 0, 0];
  const [x, y, z] = entityPosition(person?.position);
  return [x, getStaticGroundY([x, y, z]), z];
}

// Shared person proportions so mesh building and tests cannot drift apart.
export function getPersonAnatomy(person, options = {}) {
  const isPatrol = options.patrol ?? Boolean(person?.patrol);
  const height = Number(person?.height) || 1.72;
  const legHeight = height * 0.43;
  const baseY = isPatrol ? 0 : getPersonOrigin(person, false)[1];
  return {
    baseY,
    legHeight,
    legStart: 0.08,
    legTop: legHeight + 0.08,
    shoeCenterY: 0.055,
    shoeHalfHeight: 0.055,
    shoeBottom: baseY,
    shoeTop: baseY + 0.11,
    pelvisCenterY: legHeight + 0.04,
    pelvisHalfHeight: 0.135,
    pelvisBottom: legHeight + 0.04 - 0.135,
    pelvisTop: legHeight + 0.04 + 0.135,
    torsoCenterY: legHeight + 0.34,
    torsoHalfHeight: 0.36,
    torsoBottom: legHeight + 0.34 - 0.36,
    torsoTop: legHeight + 0.34 + 0.36,
    headY: height - 0.22
  };
}

const CIGARETTE_LENGTH = 0.075;
const CIGARETTE_RISE = 0.03;
const CIGARETTE_FORWARD = Math.sqrt(CIGARETTE_LENGTH ** 2 - CIGARETTE_RISE ** 2);

// Raised cigarette hand pose shared by addPersonMesh and smoke emitters.
export function getPersonCigarettePose(person) {
  const isPatrol = Boolean(person?.patrol);
  const [ox, oy, oz] = getPersonOrigin(person, isPatrol);
  const forward = isPatrol ? [0, 1] : [ox < 0 ? 1 : -1, 0];
  const right = isPatrol ? [1, 0] : [0, 1];
  const headY = (Number(person?.height) || 1.72) - 0.22;
  const pt = (rx, yOffset, fz) => [
    ox + right[0] * rx + forward[0] * fz,
    oy + yOffset,
    oz + right[1] * rx + forward[1] * fz
  ];
  const handY = headY - 0.14;
  const hand = pt(0.24, handY, 0.23);
  // The cigarette leaves the top of the fist so the hand sphere does not
  // swallow the whole stick.
  const grip = pt(0.24, handY + 0.05, 0.23);
  const tip = pt(0.24, handY + 0.05 + CIGARETTE_RISE, 0.23 + CIGARETTE_FORWARD);
  return { hand, grip, tip };
}

export function getPersonCigaretteTip(person) {
  return getPersonCigarettePose(person).tip;
}

const vertexShaderSource = `
  attribute vec3 a_position;
  attribute vec3 a_normal;
  attribute vec4 a_color;
  attribute vec2 a_animation;
  uniform mat4 u_viewProjection;
  uniform vec3 u_cameraPosition;
  uniform vec3 u_lightDirection;
  uniform float u_daylight;
  uniform float u_time;
  uniform vec3 u_entityOffset;
  uniform float u_entityYaw;
  uniform float u_walkAmount;
  varying vec4 v_color;
  varying float v_light;
  varying vec3 v_worldPosition;
  void main() {
    vec3 position = a_position;
    float person = step(0.5, a_animation.x) * (1.0 - step(1.5, a_animation.x));
    float foliage = step(1.5, a_animation.x) * (1.0 - step(2.5, a_animation.x));
    float dogBody = step(2.5, a_animation.x) * (1.0 - step(3.5, a_animation.x));
    float dogTail = step(3.5, a_animation.x) * (1.0 - step(4.5, a_animation.x));
    float walkLeftLeg = step(4.5, a_animation.x) * (1.0 - step(5.5, a_animation.x));
    float walkRightLeg = step(5.5, a_animation.x) * (1.0 - step(6.5, a_animation.x));
    float walkBody = step(6.5, a_animation.x) * (1.0 - step(7.5, a_animation.x));
    float walkLeftArm = step(7.5, a_animation.x) * (1.0 - step(8.5, a_animation.x));
    float walkRightArm = step(8.5, a_animation.x) * (1.0 - step(9.5, a_animation.x));
    float upperBody = person * smoothstep(0.35, 1.3, a_position.y);
    position.x += upperBody * sin(u_time * 0.72 + a_animation.y) * 0.018;
    position.y += upperBody * sin(u_time * 1.35 + a_animation.y) * 0.009;
    float headMotion = person * smoothstep(1.35, 1.75, a_position.y);
    position.x += headMotion * sin(u_time * 0.43 + a_animation.y) * 0.012;
    float windWeight = foliage * smoothstep(3.0, 4.7, a_position.y);
    position.x += windWeight * sin(u_time * 1.2 + a_animation.y + a_position.z * 0.28) * 0.04;
    position.z += windWeight * cos(u_time * 0.9 + a_animation.y + a_position.x * 0.22) * 0.024;
    position.y += windWeight * sin(u_time * 0.8 + a_animation.y) * 0.012;
    position.y += dogBody * smoothstep(0.2, 0.8, a_position.y) * sin(u_time * 1.1 + a_animation.y) * 0.006;
    position.x += dogTail * sin(u_time * 3.2 + a_animation.y) * 0.085;
    position.y += dogTail * cos(u_time * 2.6 + a_animation.y) * 0.018;
    float cloud = step(9.5, a_animation.x) * (1.0 - step(10.5, a_animation.x));
    position.x += cloud * sin(u_time * 0.05 + a_animation.y) * 0.9;
    // Drifting leaves/paper scraps: static buffer, shader-only drift.
    float leaf = step(10.5, a_animation.x) * (1.0 - step(11.5, a_animation.x));
    position.x += leaf * (sin(u_time * 0.5 + a_animation.y * 3.1) * 0.45 + sin(u_time * 0.17 + a_animation.y) * 0.25);
    position.z += leaf * cos(u_time * 0.38 + a_animation.y * 2.3) * 0.3;
    position.y += leaf * max(0.0, sin(u_time * 0.55 + a_animation.y)) * 0.3;
    float stride = sin(u_time * 6.5 + a_animation.y) * u_walkAmount;
    float legSwing = clamp((0.75 - a_position.y) / 0.65, 0.0, 1.0);
    float armSwing = clamp((1.24 - a_position.y) / 0.45, 0.0, 1.0);
    position.z += (walkLeftLeg - walkRightLeg) * legSwing * stride * 0.16;
    position.z += (walkRightArm - walkLeftArm) * armSwing * stride * 0.11;
    float isWalker = step(4.5, a_animation.x) * (1.0 - step(9.5, a_animation.x));
    position.y += isWalker * abs(stride) * 0.015;
    float walkerIdle = walkBody * (1.0 - u_walkAmount);
    position.x += walkerIdle * smoothstep(0.35, 1.3, a_position.y) * sin(u_time * 0.72 + a_animation.y) * 0.015;
    position.y += walkerIdle * smoothstep(0.35, 1.3, a_position.y) * sin(u_time * 1.35 + a_animation.y) * 0.008;
    float cy = cos(u_entityYaw);
    float sy = sin(u_entityYaw);
    position = vec3(position.x * cy + position.z * sy, position.y, -position.x * sy + position.z * cy) + u_entityOffset;
    v_worldPosition = position;
    gl_Position = u_viewProjection * vec4(position, 1.0);
    v_color = a_color;
    vec3 rotatedNormal = vec3(a_normal.x * cy + a_normal.z * sy, a_normal.y, -a_normal.x * sy + a_normal.z * cy);
    vec3 normal = normalize(rotatedNormal);
    float diffuse = max(dot(normal, normalize(u_lightDirection)), 0.0);
    v_light = mix(0.20, 0.62, u_daylight) + diffuse * mix(0.24, 0.52, u_daylight);
  }
`;

const fragmentShaderSource = `
  precision mediump float;
  varying vec4 v_color;
  varying float v_light;
  varying vec3 v_worldPosition;
  uniform vec3 u_cameraPosition;
  uniform vec3 u_fogColor;
  uniform float u_night;
  void main() {
    vec3 litColor = v_color.rgb * v_light;
    float warmSurface = smoothstep(0.58, 0.92, v_color.r) *
      smoothstep(0.38, 0.78, v_color.g) * (1.0 - smoothstep(0.62, 0.92, v_color.b));
    litColor += v_color.rgb * warmSurface * u_night * 0.7;
    float fog = smoothstep(42.0, 105.0, distance(v_worldPosition, u_cameraPosition));
    gl_FragColor = vec4(mix(litColor, u_fogColor, fog), v_color.a);
  }
`;

const facadeVertexShaderSource = `
  attribute vec3 a_position;
  attribute vec3 a_normal;
  attribute vec2 a_uv;
  attribute vec3 a_tint;
  uniform mat4 u_viewProjection;
  uniform vec3 u_cameraPosition;
  uniform vec3 u_lightDirection;
  uniform float u_daylight;
  varying vec2 v_uv;
  varying vec3 v_tint;
  varying float v_light;
  varying vec3 v_worldPosition;
  void main() {
    gl_Position = u_viewProjection * vec4(a_position, 1.0);
    vec3 normal = normalize(a_normal);
    float diffuse = max(dot(normal, normalize(u_lightDirection)), 0.0);
    v_light = mix(0.20, 0.62, u_daylight) + diffuse * mix(0.24, 0.52, u_daylight);
    v_worldPosition = a_position;
    v_uv = a_uv;
    v_tint = a_tint;
  }
`;

const facadeFragmentShaderSource = `
  precision mediump float;
  uniform sampler2D u_brickTexture;
  uniform vec3 u_fogColor;
  uniform vec3 u_cameraPosition;
  varying vec2 v_uv;
  varying vec3 v_tint;
  varying float v_light;
  varying vec3 v_worldPosition;
  void main() {
    vec4 brickPattern = texture2D(u_brickTexture, v_uv);
    vec3 mortar = mix(v_tint * 0.52, vec3(0.29, 0.26, 0.23), 0.5);
    vec3 brick = v_tint * mix(0.68, 1.12, brickPattern.r);
    vec3 color = mix(mortar, brick, brickPattern.g) * v_light;
    float fog = smoothstep(42.0, 105.0, distance(v_worldPosition, u_cameraPosition));
    gl_FragColor = vec4(mix(color, u_fogColor, fog), 1.0);
  }
`;

const materialVertexShaderSource = `
  attribute vec3 a_position;
  attribute vec2 a_uv;
  attribute vec3 a_tint;
  attribute float a_glow;
  uniform mat4 u_viewProjection;
  uniform vec3 u_cameraPosition;
  uniform float u_daylight;
  varying vec2 v_uv;
  varying vec3 v_tint;
  varying float v_glow;
  varying float v_light;
  varying vec3 v_worldPosition;
  void main() {
    gl_Position = u_viewProjection * vec4(a_position, 1.0);
    v_uv = a_uv;
    v_tint = a_tint;
    v_glow = a_glow;
    // Textured surfaces carry baked detail, so only a global daylight term is
    // applied here; the per-face addBox shade is never multiplied in.
    v_light = mix(0.34, 0.9, u_daylight);
    v_worldPosition = a_position;
  }
`;

const materialFragmentShaderSource = `
  precision mediump float;
  uniform sampler2D u_materialTexture;
  uniform vec3 u_fogColor;
  uniform vec3 u_cameraPosition;
  uniform float u_night;
  uniform float u_windowWarmth;
  varying vec2 v_uv;
  varying vec3 v_tint;
  varying float v_glow;
  varying float v_light;
  varying vec3 v_worldPosition;
  void main() {
    vec4 texel = texture2D(u_materialTexture, v_uv);
    vec3 color = texel.rgb * v_tint * v_light;
    // Lit windows glow softly at night; the tint warms toward dusk so shop
    // glass reads as lamplight instead of a flat bright panel.
    vec3 glowTint = mix(texel.rgb, vec3(1.0, 0.82, 0.52), u_windowWarmth * 0.55);
    color += glowTint * v_glow * u_night * 0.55;
    float fog = smoothstep(42.0, 105.0, distance(v_worldPosition, u_cameraPosition));
    gl_FragColor = vec4(mix(color, u_fogColor, fog), 1.0);
  }
`;

const skyVertexShaderSource = `
  attribute vec2 a_position;
  varying float v_height;
  void main() {
    v_height = a_position.y * 0.5 + 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const skyFragmentShaderSource = `
  precision mediump float;
  uniform vec3 u_topColor;
  uniform vec3 u_horizonColor;
  uniform vec3 u_glowColor;
  varying float v_height;
  void main() {
    float blend = smoothstep(0.0, 0.72, v_height);
    vec3 color = mix(u_horizonColor, u_topColor, blend);
    float horizon = 1.0 - smoothstep(0.0, 0.3, v_height);
    color += u_glowColor * horizon * 0.6;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const inspectVertexShaderSource = `
  attribute vec3 a_position;
  attribute vec3 a_normal;
  attribute vec4 a_color;
  uniform mat4 u_viewProjection;
  uniform mat4 u_model;
  uniform vec3 u_lightDirection;
  uniform float u_daylight;
  varying vec4 v_color;
  varying float v_light;
  void main() {
    gl_Position = u_viewProjection * u_model * vec4(a_position, 1.0);
    vec3 normal = normalize((u_model * vec4(a_normal, 0.0)).xyz);
    float diffuse = max(dot(normal, normalize(u_lightDirection)), 0.0);
    v_light = mix(0.24, 0.66, u_daylight) + diffuse * mix(0.26, 0.5, u_daylight);
    v_color = a_color;
  }
`;

const inspectFragmentShaderSource = `
  precision mediump float;
  varying vec4 v_color;
  varying float v_light;
  void main() {
    gl_FragColor = vec4(v_color.rgb * v_light, v_color.a);
  }
`;

// Additive pass for dynamic night lights (lamp pools/halos, car lights).
const nightVertexShaderSource = `
  attribute vec3 a_position;
  attribute vec4 a_color;
  attribute vec2 a_uv;
  uniform mat4 u_viewProjection;
  varying vec4 v_color;
  varying vec2 v_uv;
  varying vec3 v_worldPosition;
  void main() {
    gl_Position = u_viewProjection * vec4(a_position, 1.0);
    v_color = a_color;
    v_uv = a_uv;
    v_worldPosition = a_position;
  }
`;

const nightFragmentShaderSource = `
  precision mediump float;
  varying vec4 v_color;
  varying vec2 v_uv;
  varying vec3 v_worldPosition;
  uniform vec3 u_cameraPosition;
  void main() {
    // Radial falloff fades to zero well before the quad edge, so no box
    // corners are ever visible on halos or ground pools.
    float radial = 1.0 - smoothstep(0.16, 0.44, distance(v_uv, vec2(0.5)));
    float fog = smoothstep(42.0, 105.0, distance(v_worldPosition, u_cameraPosition));
    float fade = (1.0 - fog) * v_color.a * radial;
    gl_FragColor = vec4(v_color.rgb, fade);
  }
`;

const starVertexShaderSource = `
  attribute vec3 a_position;
  attribute vec3 a_starColor;
  attribute float a_starSize;
  attribute float a_starPhase;
  uniform mat4 u_viewProjection;
  uniform float u_time;
  varying vec3 v_color;
  varying float v_alpha;
  void main() {
    gl_Position = u_viewProjection * vec4(a_position, 1.0);
    float twinkle = 0.82 + 0.18 * sin(u_time * 1.7 + a_starPhase);
    gl_PointSize = a_starSize * twinkle;
    v_color = a_starColor;
    v_alpha = twinkle;
  }
`;

const starFragmentShaderSource = `
  precision mediump float;
  varying vec3 v_color;
  varying float v_alpha;
  void main() {
    float distanceFromCenter = distance(gl_PointCoord, vec2(0.5));
    if (distanceFromCenter > 0.5) discard;
    float glow = 1.0 - smoothstep(0.12, 0.5, distanceFromCenter);
    gl_FragColor = vec4(v_color, v_alpha * glow);
  }
`;

function normalizeVector(vector) {
  const length = Math.hypot(vector[0], vector[1], vector[2]) || 1;
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

// Decorative storefront doors and hours signs must sit on the real doorway
// when a walk-in home exists, otherwise on the building center.
export function getStorefrontDoorZ(building, homes = []) {
  const home = Array.isArray(homes) ? homes.find(candidate => candidate.buildingId === building?.id) : null;
  return home ? home.doorCenterZ : (building?.position?.[1] ?? 0);
}

// Display panels hug the doorway symmetrically, stay inside the building
// footprint, and are skipped when a shifted walk-in door leaves no room.
export function getStorefrontDisplayPanels(building, homes = []) {
  const [, centerZ] = building.position;
  const depth = building.size[2];
  const doorZ = getStorefrontDoorZ(building, homes);
  const doorWidth = building.type === "brownstone" ? 1.45 : 1.05;
  const home = (homes || []).find(candidate => candidate.buildingId === building.id);
  const doorwayWidth = Math.max(doorWidth, home?.doorwayWidth ?? 0);
  const doorClearMin = doorZ - doorwayWidth / 2 - .15;
  const doorClearMax = doorZ + doorwayWidth / 2 + .15;
  const span = Math.max(.6, Math.min(2.2, depth - 2.4));
  const minCenter = centerZ - depth / 2 + .1 + span / 2;
  const maxCenter = centerZ + depth / 2 - .1 - span / 2;
  const panels = [];
  for (const side of [-1, 1]) {
    const edge = side > 0 ? doorClearMax + .15 : doorClearMin - .15;
    let panelZ = side > 0 ? edge + span / 2 : edge - span / 2;
    panelZ = Math.max(minCenter, Math.min(maxCenter, panelZ));
    if (panelZ + span / 2 > doorClearMin && panelZ - span / 2 < doorClearMax) continue;
    panels.push({ centerZ: panelZ, span, warm: side > 0 });
  }
  return panels;
}

function perspective(fieldOfView, aspect, near, far) {
  const f = 1 / Math.tan(fieldOfView / 2);
  const range = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (near + far) * range, -1,
    0, 0, near * far * 2 * range, 0
  ]);
}

function lookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let length = Math.hypot(zx, zy, zz) || 1;
  zx /= length; zy /= length; zz /= length;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  length = Math.hypot(xx, xy, xz) || 1;
  xx /= length; xy /= length; xz /= length;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1
  ]);
}

function multiplyMatrices(a, b) {
  const result = new Float32Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      result[column * 4 + row] =
        a[row] * b[column * 4] +
        a[4 + row] * b[column * 4 + 1] +
        a[8 + row] * b[column * 4 + 2] +
        a[12 + row] * b[column * 4 + 3];
    }
  }
  return result;
}

function packGeometry(vertices, colors, normals, animationData = []) {
  const vertexCount = vertices.length / 3;
  const packed = new Float32Array(vertexCount * 12);
  for (let index = 0; index < vertexCount; index++) {
    const offset = index * 12;
    packed.set(vertices.slice(index * 3, index * 3 + 3), offset);
    packed.set(normals.slice(index * 3, index * 3 + 3), offset + 3);
    packed.set(colors.slice(index * 4, index * 4 + 4), offset + 6);
    packed[offset + 10] = animationData[index * 2] || 0;
    packed[offset + 11] = animationData[index * 2 + 1] || 0;
  }
  return packed;
}

// Keep a projected world label fully inside the viewport on narrow screens.
export function clampLabelScreenX(screenX, labelWidth, viewportWidth, margin = 4) {
  const half = labelWidth / 2;
  const maximum = Math.max(half + margin, viewportWidth - half - margin);
  return Math.min(maximum, Math.max(half + margin, screenX));
}

function addBuildingLabel(building, homes) {  const direction = building.side === "left" ? 1 : -1;
  const facadeX = building.position[0] + direction * building.size[0] / 2;
  const home = homes.find(candidate => candidate.buildingId === building.id);
  if (home) {
    const text = building.type === "brownstone" ? "BROWNSTONE\nWALK IN" : `${building.name}\nWALK IN`;
    return { text, position: [facadeX + direction * .8, 2.9, home.doorCenterZ] };
  }
  if (building.type === "brownstone") return null;
  return { text: building.name, position: [facadeX + direction * .64, 3.48, building.position[1]] };
}

export function createWorldRenderer({ canvas, shell, worldLabels, timeOfDayLabel }) {
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true });
  const textureRegistry = createProceduralTextureRegistry();
  let smokeBuffer = null;
  let skyBuffer = null;
  const renderQuality = { scale: 1, frames: 0, elapsed: 0, lastTime: 0 };
  let activeNormals = [];
  let activeAnimationData = [];
  let activeMotion = [0, 0];

  function compileShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) || "Unknown shader compilation error.";
      gl.deleteShader(shader);
      throw new Error(message);
    }
    return shader;
  }

  function createProgram(vertexSource = vertexShaderSource, fragmentSource = fragmentShaderSource) {
    const program = gl.createProgram();
    gl.attachShader(program, compileShader(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compileShader(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "Unable to link the WebGL program.");
    }
    return program;
  }

  function addTriangle(vertices, colors, points, color, smoothNormals) {
    const [a, b, c] = points;
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const faceNormal = normalizeVector([
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0]
    ]);
    for (let index = 0; index < points.length; index++) {
      const point = points[index];
      vertices.push(...point);
      activeNormals.push(...(smoothNormals ? smoothNormals[index] : faceNormal));
      colors.push(color[0], color[1], color[2], color.length > 3 ? color[3] : 1);
      activeAnimationData.push(activeMotion[0], activeMotion[1]);
    }
  }

  function addQuad(vertices, colors, a, b, c, d, color) {
    addTriangle(vertices, colors, [a, b, c], color);
    addTriangle(vertices, colors, [a, c, d], color);
  }

  function addBox(vertices, colors, box) {
    const [x, y, z] = box.position;
    const [width, height, depth] = box.size;
    const x0 = x - width / 2, x1 = x + width / 2;
    const y0 = y, y1 = y + height;
    const z0 = z - depth / 2, z1 = z + depth / 2;
    const base = box.color.map(channel => channel / 255);
    const shade = factor => base.map(channel => channel * factor);
    addQuad(vertices, colors, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], shade(1));
    addQuad(vertices, colors, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], shade(.72));
    addQuad(vertices, colors, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], shade(.82));
    addQuad(vertices, colors, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], shade(.9));
    addQuad(vertices, colors, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], shade(1.22));
    addQuad(vertices, colors, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], shade(.55));
  }

  function addPart(vertices, colors, position, size, color) {
    addBox(vertices, colors, { position, size, color });
  }

  // Textured layers are interleaved [position(3), uv(2), tint(3), glow(1)].
  function addTexturedQuad(layers, key, corners, tint = [1, 1, 1], glow = 0) {
    let layer = layers.get(key);
    if (!layer) {
      layer = [];
      layers.set(key, layer);
    }
    for (const index of [0, 1, 2, 0, 2, 3]) {
      const corner = corners[index];
      layer.push(corner[0], corner[1], corner[2], corner[3], corner[4], tint[0], tint[1], tint[2], glow);
    }
  }

  function addCloud(vertices, colors, center, scale, phase) {
    const puffs = [
      [0, 0, 0, 1],
      [-.72, .06, .18, .72],
      [.68, .02, -.14, .78]
    ];
    activeMotion = [10, phase];
    for (const [offsetX, offsetY, offsetZ, size] of puffs) {
      addSphere(
        vertices,
        colors,
        [center[0] + offsetX * scale, center[1] + offsetY * scale, center[2] + offsetZ * scale],
        [scale * size, scale * size * .42, scale * size * .68],
        [232, 235, 238],
        6,
        9
      );
    }
    activeMotion = [0, 0];
  }

  function addSphere(vertices, colors, center, radii, color, latitudeSteps = 10, longitudeSteps = 14) {
    const meshColor = color.map(channel => channel / 255);
    const point = (latitude, longitude) => [
      center[0] + radii[0] * Math.sin(latitude) * Math.cos(longitude),
      center[1] + radii[1] * Math.cos(latitude),
      center[2] + radii[2] * Math.sin(latitude) * Math.sin(longitude)
    ];
    const normal = (latitude, longitude) => normalizeVector([
      Math.sin(latitude) * Math.cos(longitude) / radii[0],
      Math.cos(latitude) / radii[1],
      Math.sin(latitude) * Math.sin(longitude) / radii[2]
    ]);
    for (let row = 0; row < latitudeSteps; row++) {
      const top = Math.PI * row / latitudeSteps;
      const bottom = Math.PI * (row + 1) / latitudeSteps;
      for (let column = 0; column < longitudeSteps; column++) {
        const left = Math.PI * 2 * column / longitudeSteps;
        const right = Math.PI * 2 * (column + 1) / longitudeSteps;
        const p1 = point(top, left), p2 = point(bottom, left);
        const p3 = point(bottom, right), p4 = point(top, right);
        const n1 = normal(top, left), n2 = normal(bottom, left);
        const n3 = normal(bottom, right), n4 = normal(top, right);
        addTriangle(vertices, colors, [p1, p2, p3], meshColor, [n1, n2, n3]);
        addTriangle(vertices, colors, [p1, p3, p4], meshColor, [n1, n3, n4]);
      }
    }
  }

  function addCylinder(vertices, colors, start, end, radius, color, segments = 12) {
    const meshColor = color.map(channel => channel / 255);
    const axis = normalizeVector([end[0] - start[0], end[1] - start[1], end[2] - start[2]]);
    const reference = Math.abs(axis[1]) > .9 ? [1, 0, 0] : [0, 1, 0];
    const tangent = normalizeVector([
      axis[1] * reference[2] - axis[2] * reference[1],
      axis[2] * reference[0] - axis[0] * reference[2],
      axis[0] * reference[1] - axis[1] * reference[0]
    ]);
    const bitangent = [
      axis[1] * tangent[2] - axis[2] * tangent[1],
      axis[2] * tangent[0] - axis[0] * tangent[2],
      axis[0] * tangent[1] - axis[1] * tangent[0]
    ];
    const ringPoint = (origin, angle) => [
      origin[0] + radius * (tangent[0] * Math.cos(angle) + bitangent[0] * Math.sin(angle)),
      origin[1] + radius * (tangent[1] * Math.cos(angle) + bitangent[1] * Math.sin(angle)),
      origin[2] + radius * (tangent[2] * Math.cos(angle) + bitangent[2] * Math.sin(angle))
    ];
    for (let index = 0; index < segments; index++) {
      const angleA = Math.PI * 2 * index / segments;
      const angleB = Math.PI * 2 * (index + 1) / segments;
      const normalA = normalizeVector([
        tangent[0] * Math.cos(angleA) + bitangent[0] * Math.sin(angleA),
        tangent[1] * Math.cos(angleA) + bitangent[1] * Math.sin(angleA),
        tangent[2] * Math.cos(angleA) + bitangent[2] * Math.sin(angleA)
      ]);
      const normalB = normalizeVector([
        tangent[0] * Math.cos(angleB) + bitangent[0] * Math.sin(angleB),
        tangent[1] * Math.cos(angleB) + bitangent[1] * Math.sin(angleB),
        tangent[2] * Math.cos(angleB) + bitangent[2] * Math.sin(angleB)
      ]);
      const bottomA = ringPoint(start, angleA), bottomB = ringPoint(start, angleB);
      const topA = ringPoint(end, angleA), topB = ringPoint(end, angleB);
      addTriangle(vertices, colors, [bottomA, bottomB, topB], meshColor, [normalA, normalB, normalB]);
      addTriangle(vertices, colors, [bottomA, topB, topA], meshColor, [normalA, normalB, normalA]);
      addTriangle(vertices, colors, [start, bottomB, bottomA], meshColor, [axis.map(value => -value), axis.map(value => -value), axis.map(value => -value)]);
      addTriangle(vertices, colors, [end, topA, topB], meshColor, [axis, axis, axis]);
    }
  }

  function addWindow(vertices, colors, textured, x, direction, y, z, trim) {
    const face = x + direction * .1;
    const width = 1.05, height = 1.25, frame = .12;
    addTexturedQuad(textured, "window-pane|cool", [
      [face + direction * .045, y, z - width / 2, 0, 0],
      [face + direction * .045, y, z + width / 2, 1, 0],
      [face + direction * .045, y + height, z + width / 2, 1, 1],
      [face + direction * .045, y + height, z - width / 2, 0, 1]
    ], [1, 1, 1], .6);
    for (const side of [-1, 1]) {
      // Stagger vertical, horizontal, and center-mullion X thickness so frame bars never overlap coplanarly at corners.
      addPart(vertices, colors, [face + direction * .055, y - frame, z + side * (width / 2 + frame / 2)], [.13, height + frame * 2, frame], trim);
    }
    addPart(vertices, colors, [face + direction * .07, y - frame, z], [.15, frame, width + frame * 2], trim);
    addPart(vertices, colors, [face + direction * .07, y + height, z], [.15, frame, width + frame * 2], trim);
    addPart(vertices, colors, [face + direction * .095, y, z], [.16, height, .055], trim);
  }

  function addBuilding(vertices, colors, textured, building, homes = [], style = {}) {
    const [centerX, centerZ] = building.position;
    const [width, height, depth] = building.size;
    const direction = building.side === "left" ? 1 : -1;
    const facadeX = centerX + direction * width / 2;
    addPart(vertices, colors, [centerX, 0, centerZ], [width, height, depth], building.brick);
    addPart(vertices, colors, [centerX, height - .2, centerZ], [width + .25, .35, depth + .25], building.trim);

    for (let floor = 0; floor < building.floors; floor++) {
      const windowY = 4.25 + floor * 2.35;
      if (windowY > height - 1) continue;
      for (const offset of [-1, 0, 1]) {
        addWindow(vertices, colors, textured, facadeX, direction, windowY, centerZ + offset * 2.25, building.trim);
      }
      addPart(vertices, colors, [facadeX + direction * .095, 3.55 + floor * 2.35, centerZ], [.13, .12, depth - .3], building.trim);
    }

    const doorZ = getStorefrontDoorZ(building, homes);
    const doorWidth = building.type === "brownstone" ? 1.45 : 1.05;
    // Offset doorway recess, windows, sign, and awning cleanly past the brick facade plane (0.028) with staggered inner X planes.
    addPart(vertices, colors, [facadeX + direction * .105, 0, doorZ], [.12, 2.5, doorWidth], [38, 34, 30]);
    if (building.type === "brownstone") {
      addPart(vertices, colors, [facadeX + direction * .48, 0, doorZ + .38], [.82, 2.42, .12], [89, 49, 37]);
      addPart(vertices, colors, [facadeX + direction * .67, 1.15, doorZ + .38], [.09, .12, .09], [211, 170, 94]);
    } else {
      addPart(vertices, colors, [facadeX + direction * .19, 1.18, doorZ + .38], [.05, .13, .045], [211, 170, 94]);
    }

    if (building.type === "brownstone") {
      for (let step = 0; step < 4; step++) {
        addPart(vertices, colors,
          [facadeX + direction * (.18 + step * .27), 0, doorZ],
          [.48, .22 + step * .16, 1.45], building.trim);
      }
      const balconySpan = depth * .72;
      const barCount = 16;
      for (const level of [3.67, 6.02, 8.37]) {
        const railBottom = level + .12;
        const railHeight = .78;
        addPart(vertices, colors, [facadeX + direction * .72, level, centerZ], [.72, .12, balconySpan], [47, 49, 48]);
        addPart(vertices, colors, [facadeX + direction * 1.05, railBottom + railHeight, centerZ], [.06, .06, balconySpan], [55, 58, 56]);
        addPart(vertices, colors, [facadeX + direction * 1.05, railBottom + .06, centerZ], [.05, .05, balconySpan], [55, 58, 56]);
        for (let bar = 0; bar <= barCount; bar++) {
          const z = centerZ - balconySpan / 2 + (balconySpan * bar) / barCount;
          addPart(vertices, colors, [facadeX + direction * 1.05, railBottom, z], [.04, railHeight, .04], [55, 58, 56]);
        }
        for (const side of [-1, 1]) {
          const endZ = centerZ + side * (balconySpan / 2);
          addPart(vertices, colors, [facadeX + direction * .72, railBottom + railHeight, endZ], [.72, .06, .05], [55, 58, 56]);
          addPart(vertices, colors, [facadeX + direction * .72, railBottom, endZ], [.04, railHeight, .04], [55, 58, 56]);
        }
      }
    } else {
      const displayBottom = .7;
      const displayTop = 2.6;
      for (const panel of getStorefrontDisplayPanels(building, homes)) {
        const warm = panel.warm;
        const face = facadeX + direction * .115;
        addTexturedQuad(textured, `window-pane|${warm ? "warm" : "cool"}`, [
          [face, displayBottom, panel.centerZ - panel.span / 2, 0, 0],
          [face, displayBottom, panel.centerZ + panel.span / 2, 1, 0],
          [face, displayTop, panel.centerZ + panel.span / 2, 1, 1],
          [face, displayTop, panel.centerZ - panel.span / 2, 0, 1]
        ], warm ? [1, 1, 1] : [.88, .92, .96], warm ? 1 : .5);
        addPart(vertices, colors, [facadeX + direction * .125, displayBottom - .08, panel.centerZ], [.1, .08, panel.span + .16], building.trim);
        addPart(vertices, colors, [facadeX + direction * .125, displayTop, panel.centerZ], [.1, .08, panel.span + .16], building.trim);
        for (const jamb of [-1, 1]) {
          addPart(vertices, colors, [facadeX + direction * .125, displayBottom - .08, panel.centerZ + jamb * (panel.span / 2 + .04)], [.1, displayTop - displayBottom + .16, .08], building.trim);
        }
      }
      addPart(vertices, colors, [facadeX + direction * .25, 2.76, centerZ], [.24, .72, depth * .76], building.signColor);
      addPart(vertices, colors, [facadeX + direction * .49, 2.72, centerZ + .65], [.82, .2, depth * .82], building.trim);
      {
        const z0 = centerZ + .65 - depth * .41;
        const z1 = centerZ + .65 + depth * .41;
        const uSpan = (depth * .82) / 1.2;
        const frontX = facadeX + direction * .915;
        addTexturedQuad(textured, "wood-awning|striped", [
          [frontX, 2.72, z0, 0, 0],
          [frontX, 2.72, z1, uSpan, 0],
          [frontX, 2.92, z1, uSpan, .4],
          [frontX, 2.92, z0, 0, .4]
        ], style.awningTint);
        const innerX = facadeX + direction * .081;
        addTexturedQuad(textured, "wood-awning|striped", [
          [innerX, 2.705, z0, 0, 0],
          [innerX, 2.705, z1, uSpan, 0],
          [frontX, 2.705, z1, uSpan, .683],
          [frontX, 2.705, z0, 0, .683]
        ], style.awningTint);
      }
      if (Array.isArray(style.trimAccent)) {
        addPart(vertices, colors, [facadeX + direction * .14, 3.52, centerZ], [.06, .08, depth * .96], style.trimAccent);
      }
      if (building.type === "diner") {
        addPart(vertices, colors, [facadeX + direction * .54, 2.08, centerZ + .78], [.05, .08, 1.7], [224, 74, 54]);
      }
    }
  }

  function addPersonMesh(vertices, colors, person, options = {}) {
    const isPatrol = Boolean(options.patrol);
    const origin = getPersonOrigin(person, isPatrol);
    const [ox, oy, oz] = origin;
    const phase = person.phase ?? Math.abs(Math.sin(person.position[0] * 12.9898 + person.position[2] * 78.233) * 43758.5453) % (Math.PI * 2);
    const anatomy = getPersonAnatomy(person, { patrol: isPatrol });
    const legHeight = anatomy.legHeight;
    const forward = isPatrol ? [0, 1] : [ox < 0 ? 1 : -1, 0];
    const right = isPatrol ? [1, 0] : [0, 1];
    const pt = (rx, yOffset, fz) => [
      ox + right[0] * rx + forward[0] * fz,
      oy + yOffset,
      oz + right[1] * rx + forward[1] * fz
    ];
    const orientSize = (rx, ry, fz) => (Math.abs(forward[0]) > .5 ? [fz, ry, rx] : [rx, ry, fz]);
    const headY = anatomy.headY;
    const eyeY = headY + .015;
    const eyeWhite = [232, 224, 207];
    const iris = person.iris || [72, 76, 67];
    const cigarette = person.smoker ? getPersonCigarettePose(person) : null;

    for (const side of [-1, 1]) {
      activeMotion = [isPatrol ? (side < 0 ? 5 : 6) : 1, phase];
      addCylinder(vertices, colors, pt(side * .14, anatomy.legStart, 0), pt(side * .14, anatomy.legTop, 0), .105, person.pants, 10);
      addSphere(vertices, colors, pt(side * .14, anatomy.shoeCenterY, .065), orientSize(.11, anatomy.shoeHalfHeight, .165), [46, 42, 39], 5, 8);

      if (isPatrol) activeMotion = [side < 0 ? 8 : 9, phase];
      const raised = Boolean(cigarette) && side === 1;
      const shoulder = pt(side * .2, legHeight + .49, 0);
      const elbow = raised ? pt(side * .36, legHeight + .44, .1) : pt(side * .39, legHeight + .25, .025);
      const hand = raised ? cigarette.hand : pt(side * .42, legHeight + .06, .07);
      addSphere(vertices, colors, shoulder, [.095, .095, .095], person.shirt, 6, 9);
      addCylinder(vertices, colors, shoulder, elbow, .085, person.shirt, 10);
      addSphere(vertices, colors, elbow, [.075, .075, .075], person.shirt, 6, 9);
      // Stop the sleeve short of the hand and keep it narrower than the hand
      // sphere so shirt and skin never z-fight at the wrist.
      const forearm = normalizeVector([hand[0] - elbow[0], hand[1] - elbow[1], hand[2] - elbow[2]]);
      const sleeveEnd = [
        hand[0] - forearm[0] * .045,
        hand[1] - forearm[1] * .045,
        hand[2] - forearm[2] * .045
      ];
      addCylinder(vertices, colors, elbow, sleeveEnd, .062, person.shirt, 10);
      addSphere(vertices, colors, hand, [.068, .072, .068], person.skin, 6, 8);
    }

    activeMotion = [isPatrol ? 7 : 1, phase];
    addSphere(vertices, colors, pt(0, anatomy.pelvisCenterY, 0), orientSize(.245, anatomy.pelvisHalfHeight, .165), person.pants, 8, 12);
    addSphere(vertices, colors, pt(0, anatomy.torsoCenterY, 0), orientSize(.29, anatomy.torsoHalfHeight, .22), person.shirt, 9, 12);
    addCylinder(vertices, colors, pt(0, legHeight + .61, 0), pt(0, headY - .15, 0), .075, person.skin, 10);
    addSphere(vertices, colors, pt(0, headY, 0), [.18, .22, .18], person.skin, 12, 16);

    for (const side of [-1, 1]) {
      addSphere(vertices, colors, pt(side * .065, eyeY, .15), orientSize(.035, .047, .043), eyeWhite, 7, 10);
      addSphere(vertices, colors, pt(side * .065, eyeY, .183), orientSize(.021, .029, .023), iris, 6, 8);
      addSphere(vertices, colors, pt(side * .065, eyeY, .199), orientSize(.011, .016, .011), [32, 33, 31], 5, 7);
      addSphere(vertices, colors, pt(side * .065, eyeY + .067, .145), orientSize(.049, .019, .03), person.hair, 5, 8);
      addSphere(vertices, colors, pt(side * .17, headY, .025), [.04, .068, .04], person.skin, 7, 9);
    }
    addSphere(vertices, colors, pt(0, headY - .015, .2), orientSize(.055, .073, .061), person.skin, 8, 10);
    addSphere(vertices, colors, pt(0, headY - .1, .183), orientSize(.05, .022, .024), [113, 63, 56], 6, 9);

    if (person.hat) {
      addCylinder(vertices, colors, pt(0, headY + .15, 0), pt(0, headY + .25, 0), .17, person.hair, 10);
      addCylinder(vertices, colors, pt(0, headY + .16, 0), pt(0, headY + .18, 0), .22, person.hair, 12);
    } else {
      addSphere(vertices, colors, pt(0, headY + .115, 0), orientSize(.18, .115, .185), person.hair, 9, 14);
      addSphere(vertices, colors, pt(-.145, headY + .04, .02), orientSize(.035, .1, .07), person.hair, 6, 8);
      addSphere(vertices, colors, pt(.145, headY + .04, .02), orientSize(.035, .1, .07), person.hair, 6, 8);
    }

    if (person.bag) {
      const bagPos = pt(.25, .53, -.25);
      addSphere(vertices, colors, bagPos, orientSize(.14, .23, .17), [109, 84, 58], 8, 11);
      addCylinder(vertices, colors, pt(.18, legHeight + .67, 0), pt(.25, .73, -.25), .025, [73, 58, 43], 6);
    }
    if (cigarette) {
      addCylinder(vertices, colors, cigarette.grip, cigarette.tip, .0055, [233, 226, 207], 6);
      addSphere(vertices, colors, cigarette.tip, [.0065, .0065, .0065], [218, 96, 48], 5, 7);
    }
    if (person.apron) {
      addPart(vertices, colors, pt(0, legHeight + .24, .19), orientSize(.32, .43, .05), [196, 184, 155]);
    }
    activeMotion = [0, 0];
  }

  function addDog(vertices, colors, dog) {
    const [x, , z] = dog.position;
    const y = getStaticGroundY(dog.position);
    const phase = Math.abs(Math.sin(x * 19.19 + z * 7.73) * 24634.6345) % (Math.PI * 2);
    const coat = dog.coat || [133, 91, 61];
    const muzzle = dog.muzzle || [190, 157, 121];
    const paws = dog.paws || [83, 62, 48];

    activeMotion = [3, phase];
    addSphere(vertices, colors, [x, y + .48, z], [.27, .27, .46], coat, 10, 14);
    addSphere(vertices, colors, [x, y + .72, z + .37], [.22, .22, .23], coat, 10, 14);
    addSphere(vertices, colors, [x, y + .63, z + .55], [.14, .11, .16], muzzle, 8, 11);
    addSphere(vertices, colors, [x, y + .65, z + .69], [.055, .045, .045], [38, 35, 32], 6, 8);
    for (const side of [-1, 1]) {
      addSphere(vertices, colors, [x + side * .15, y + .87, z + .35], [.075, .14, .07], coat, 7, 9);
      addSphere(vertices, colors, [x + side * .15, y + .75, z + .55], [.025, .03, .025], [36, 34, 31], 6, 8);
    }
    activeMotion = [0, 0];

    for (const side of [-1, 1]) {
      for (const fore of [-1, 1]) {
        const legZ = z + (fore > 0 ? .27 : -.28);
        const legX = x + side * .17;
        addCylinder(vertices, colors, [legX, y + .08, legZ], [legX, y + .39, legZ], .075, coat, 8);
        addSphere(vertices, colors, [legX, y + .065, legZ + fore * .025], [.09, .065, .12], paws, 7, 9);
      }
    }
    addCylinder(vertices, colors, [x, y + .59, z + .18], [x, y + .62, z + .3], .19, dog.collar || [157, 52, 43], 10);
    activeMotion = [4, phase];
    addCylinder(vertices, colors, [x, y + .58, z - .36], [x, y + .79, z - .72], .065, coat, 8);
    activeMotion = [0, 0];
  }

  function addStreetFurniture(vertices, colors, textured, item) {
    const [x, y, z] = item.position;
    if (item.type === "lamp") {
      const [, headY, headZ] = getLampHeadPosition(item);
      addCylinder(vertices, colors, [x, y, z], [x, y + 5.5, z], .075, [48, 49, 47]);
      addCylinder(vertices, colors, [x, 5.35, z], [x, 5.35, headZ], .065, [48, 49, 47]);
      addSphere(vertices, colors, [x, headY, headZ], [.23, .2, .28], [255, 224, 157], 8, 12);
    } else if (item.type === "hydrant") {
      addCylinder(vertices, colors, [x, y, z], [x, y + .78, z], .19, [173, 47, 38]);
      addCylinder(vertices, colors, [x, y + .12, z], [x, y + .25, z], .3, [191, 55, 42]);
      addCylinder(vertices, colors, [x, y + .56, z], [x, y + .7, z], .24, [191, 55, 42]);
      addCylinder(vertices, colors, [x, y + .4, z], [x + .42, y + .4, z], .11, [173, 47, 38]);
      addCylinder(vertices, colors, [x, y + .4, z], [x - .42, y + .4, z], .11, [173, 47, 38]);
      addSphere(vertices, colors, [x, y + .82, z], [.2, .12, .2], [191, 55, 42], 8, 12);
    } else if (item.type === "mailbox") {
      addCylinder(vertices, colors, [x, y, z], [x, y + 1.05, z], .12, [48, 57, 57]);
      addPart(vertices, colors, [x, 1.05, z], [.62, .68, .68], [59, 91, 83]);
      addSphere(vertices, colors, [x, 1.72, z], [.31, .12, .34], [59, 91, 83], 8, 12);
    } else if (item.type === "trash") {
      addPart(vertices, colors, [x, y, z], [.72, .95, .72], [76, 80, 77]);
      addPart(vertices, colors, [x, .97, z], [.82, .12, .82], [52, 56, 54]);
    } else if (item.type === "newsstand") {
      addPart(vertices, colors, [x, y, z], [1.15, 1.5, 1.15], [65, 74, 71]);
      addPart(vertices, colors, [x, 1.5, z], [1.32, .22, 1.32], [142, 60, 44]);
      addPart(vertices, colors, [x, .62, z - .61], [.85, .86, .08], [221, 209, 176]);
    } else if (item.type === "tree") {
      const height = item.height || 6;
      const foliage = item.foliage || [61, 93, 56];
      addCylinder(vertices, colors, [x, y, z], [x, y + height * .58, z], .24, [91, 67, 48], 12);
      addCylinder(vertices, colors, [x, y + height * .34, z], [x - .62, y + height * .77, z + .18], .11, [91, 67, 48], 9);
      addCylinder(vertices, colors, [x, y + height * .42, z], [x + .58, y + height * .8, z - .16], .1, [91, 67, 48], 9);
      activeMotion = [2, Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % (Math.PI * 2)];
      addSphere(vertices, colors, [x, y + height * .8, z], [1.15, 1.2, 1.08], foliage, 10, 14);
      addSphere(vertices, colors, [x - .72, y + height * .72, z + .12], [.82, .9, .88], foliage.map(channel => Math.min(255, channel + 10)), 9, 12);
      addSphere(vertices, colors, [x + .7, y + height * .75, z - .12], [.86, .95, .9], foliage.map(channel => Math.max(0, channel - 8)), 9, 12);
      activeMotion = [0, 0];
    } else if (item.type === "bench") {
      const facing = item.facing || (x < 0 ? 1 : -1);
      const wood = item.color || [116, 78, 51];
      const woodLight = wood.map(channel => Math.min(255, channel + 18));
      const iron = item.ironColor || [47, 51, 50];
      addPart(vertices, colors, [x, y + .46, z], [.4, .075, 1.36], wood);
      addTexturedQuad(textured, "wood-awning|planks", [
        [x - .2, y + .536, z - .68, 0, 0],
        [x - .2, y + .536, z + .68, 1.7, 0],
        [x + .2, y + .536, z + .68, 1.7, .5],
        [x + .2, y + .536, z - .68, 0, .5]
      ]);
      addPart(vertices, colors, [x + facing * .17, y + .5, z], [.06, .02, 1.3], woodLight);
      addPart(vertices, colors, [x - facing * .19, y + .76, z], [.075, .48, 1.36], wood);
      const backFaceX = x - facing * .19 + facing * .0385;
      addTexturedQuad(textured, "wood-awning|planks", [
        [backFaceX, y + .76, z - .68, 0, 0],
        [backFaceX, y + .76, z + .68, 1.7, 0],
        [backFaceX, y + 1.24, z + .68, 1.7, .6],
        [backFaceX, y + 1.24, z - .68, 0, .6]
      ]);
      addPart(vertices, colors, [x - facing * .155, y + .76, z], [.02, .4, 1.26], woodLight);
      for (const side of [-1, 1]) {
        const legZ = z + side * .55;
        addPart(vertices, colors, [x - facing * .17, y, legZ], [.065, .46, .075], iron);
        addPart(vertices, colors, [x + facing * .17, y, legZ], [.065, .46, .075], iron);
        addPart(vertices, colors, [x - facing * .17, y + .99, legZ], [.065, .52, .07], iron);
        addPart(vertices, colors, [x, y + .7, z + side * .63], [.48, .055, .065], iron);
        addPart(vertices, colors, [x + facing * .21, y + .62, z + side * .63], [.06, .18, .06], iron);
      }
    }
  }

  // ---- Street micro-life: manholes, drain grates, corner blades, leaves ----
  function addManhole(vertices, colors, manhole) {
    const [x, z] = manhole.position;
    addCylinder(vertices, colors, [x, ASPHALT_TOP + .012, z], [x, MANHOLE_TOP, z], .42, [48, 50, 49], 18);
    addCylinder(vertices, colors, [x, MANHOLE_TOP, z], [x, MANHOLE_TOP + .002, z], .34, [64, 66, 62], 18);
    addPart(vertices, colors, [x, MANHOLE_TOP + .002, z], [.5, .005, .06], [38, 40, 39]);
    addPart(vertices, colors, [x, MANHOLE_TOP + .002, z], [.06, .005, .5], [38, 40, 39]);
  }

  function addDrainGrate(vertices, colors, grate) {
    const [x, z] = grate.position;
    const side = Math.sign(x) || 1;
    const y = ASPHALT_TOP + .012;
    addPart(vertices, colors, [x, y, z], [.62, .016, .92], [42, 44, 43]);
    for (let index = 0; index < 5; index += 1) {
      addPart(vertices, colors, [x, y + .016, z - .34 + index * .17], [.5, .008, .07], [28, 30, 29]);
    }
    addPart(vertices, colors, [x - side * .31, y, z], [.06, .028, .98], [66, 68, 64]);
  }

  function getAwningTint(identity) {
    const accent = identity?.awningAccent;
    if (!Array.isArray(accent) || accent.length !== 3) return [1, 1, 1];
    return accent.map(channel => Math.round((1 - (1 - channel / 255) * .45) * 1000) / 1000);
  }

  function addStreetBlades(vertices, colors, identity) {
    if (!identity) return;
    const bladeGreen = [32, 64, 50];
    const bladeEdge = [220, 214, 188];
    const poleColor = [104, 104, 96];
    for (const side of [-1, 1]) {
      const x = side * 6.42;
      const z = 13;
      addCylinder(vertices, colors, [x, SIDEWALK_TOP, z], [x, 4.05, z], .06, poleColor, 8);
      addPart(vertices, colors, [x - side * .1, 3.48, z], [.2, .06, .06], poleColor);
      addPart(vertices, colors, [x - side * .5, 3.55, z], [1.0, .2, .04], bladeGreen);
      addPart(vertices, colors, [x - side * .5, 3.55, z - .026], [.92, .12, .012], bladeEdge);
      addPart(vertices, colors, [x, 3.82, z + .25], [.04, .2, .95], bladeGreen);
      addPart(vertices, colors, [x - .026, 3.82, z + .25], [.012, .12, .87], bladeEdge);
    }
  }

  function getStreetBladeLabels(data) {
    const identity = data?.streetIdentity;
    if (!identity) return [];
    const labels = [];
    if (typeof identity.avenueName === "string" && identity.avenueName) {
      labels.push({ text: identity.avenueName, position: [-5.3, 4.32, 13] });
    }
    if (typeof identity.crossStreetName === "string" && identity.crossStreetName) {
      labels.push({ text: identity.crossStreetName, position: [5.3, 4.32, 13] });
    }
    return labels;
  }

  function addDriftingLeaves(vertices, colors, streetFurniture) {
    const trees = streetFurniture.filter(item => item.type === "tree");
    const leafColors = [[150, 92, 42], [128, 72, 36], [168, 116, 52], [142, 98, 48]];
    for (const [treeIndex, tree] of trees.entries()) {
      for (let leaf = 0; leaf < 3; leaf += 1) {
        const phase = (treeIndex * .79 + leaf * 2.13) % (Math.PI * 2);
        const x = tree.position[0] + Math.sin(phase * 3.1) * 1.3;
        const z = tree.position[2] + Math.cos(phase * 2.3) * 1.5;
        const y = 1.25 + ((treeIndex + leaf) % 4) * .58;
        activeMotion = [11, Math.round(phase * 1000) / 1000];
        addPart(vertices, colors, [x, y, z], [.15, .02, .1], leafColors[(treeIndex + leaf) % leafColors.length]);
      }
    }
    activeMotion = [0, 0];
  }

  function addCar(vertices, colors, car) {
    const [x, y, z] = car.position;
    addPart(vertices, colors, [x, y + .25, z], [1.85, .75, 4.1], car.color);
    addPart(vertices, colors, [x, y + 1, z - .15], [1.38, .38, 1.95], [95, 133, 142]);
    addPart(vertices, colors, [x, y + 1.38, z - .15], [1.58, .12, 2.15], car.color);
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const wheelCenter = [x + side * .9, y + .33, z + end * 1.28];
        addCylinder(vertices, colors,
          [wheelCenter[0], wheelCenter[1], wheelCenter[2]],
          [wheelCenter[0] + side * .22, wheelCenter[1], wheelCenter[2]],
          .34, [31, 32, 33], 14);
        addCylinder(vertices, colors,
          [wheelCenter[0], wheelCenter[1], wheelCenter[2]],
          [wheelCenter[0] + side * .23, wheelCenter[1], wheelCenter[2]],
          .13, [119, 119, 111], 12);
      }
    }
    for (const side of [-1, 1]) {
      addSphere(vertices, colors, [x + side * .62, y + .58, z - 2.03], [.13, .11, .07], [250, 225, 160], 7, 10);
      addSphere(vertices, colors, [x + side * .62, y + .58, z + 2.03], [.13, .11, .07], [177, 64, 46], 7, 10);
    }
    addCylinder(vertices, colors, [x, y + .27, z - 2.08], [x, y + .27, z - 2.2], .09, [79, 82, 82]);
    addCylinder(vertices, colors, [x, y + .27, z + 2.08], [x, y + .27, z + 2.2], .09, [79, 82, 82]);
    addPart(vertices, colors, [x, y + .36, z - 2.08], [1.2, .2, .06], [232, 209, 138]);
  }

  function addCockpit(vertices, colors) {
    const dash = [36, 33, 30];
    const trim = [126, 88, 55];
    const metal = [58, 54, 50];
    // Driver-relative interior in car-local space; the car faces -Z.
    // Dashboard/lower bar stay below the y=1.16 eye line while the header sits
    // well above it, leaving an unobstructed forward view.
    addPart(vertices, colors, [0, .72, -1.15], [1.5, .26, .26], dash);
    addPart(vertices, colors, [0, .98, -1.32], [1.62, .06, .42], [28, 26, 24]);
    addPart(vertices, colors, [0, 1.0, -1.32], [1.62, .05, .06], [28, 26, 24]);
    addPart(vertices, colors, [0, 1.5, -1.3], [1.62, .08, .08], trim);
    for (const side of [-1, 1]) {
      addPart(vertices, colors, [side * .74, .98, -1.3], [.08, .52, .08], trim);
      addPart(vertices, colors, [side * .84, .7, -.2], [.08, .5, 1.5], [30, 28, 26]);
    }
    const wheelX = -.35, wheelY = .92, wheelZ = -.72;
    addPart(vertices, colors, [wheelX, wheelY, wheelZ - .13], [.05, .05, .24], metal);
    addPart(vertices, colors, [wheelX, wheelY - .02, -.56], [.06, .06, .18], metal);
    addPart(vertices, colors, [-.35, .48, .38], [.52, .14, .5], [52, 45, 40]);
    addPart(vertices, colors, [-.35, .62, .62], [.52, .42, .12], [52, 45, 40]);
  }

  function addInspectProp(vertices, colors) {
    // Built from local y=0 upward so world JSON y is the supporting surface.
    addPart(vertices, colors, [0, 0, 0], [.62, .34, .5], [122, 84, 52]);
    addPart(vertices, colors, [0, .34, 0], [.64, .04, .52], [88, 58, 36]);
    const sleeves = [
      [[142, 58, 52], -.16],
      [[52, 92, 118], 0],
      [[142, 128, 58], .16]
    ];
    for (const [color, x] of sleeves) addPart(vertices, colors, [x, .19, 0], [.13, .3, .42], color);
  }

  function composeModelMatrix(position, yaw, pitch, pivotY = 0) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cx = Math.cos(pitch), sx = Math.sin(pitch);
    return new Float32Array([
      cy, 0, -sy, 0,
      sy * sx, cx, cy * sx, 0,
      sy * cx, -sx, cy * cx, 0,
      position[0] + pivotY * sy * sx, position[1] + pivotY * cx, position[2] + pivotY * cy * sx, 1
    ]);
  }

  function addSteeringWheel(vertices, colors, angle) {
    const wheelX = -.35, wheelY = .92, wheelZ = -.72, wheelRadius = .19;
    for (let index = 0; index < 14; index += 1) {
      const spoke = (index / 14) * Math.PI * 2 + angle;
      addPart(vertices, colors,
        [wheelX + Math.cos(spoke) * wheelRadius, wheelY + Math.sin(spoke) * wheelRadius, wheelZ],
        [.045, .045, .04], [44, 38, 34]);
    }
    addPart(vertices, colors, [wheelX, wheelY, wheelZ - .02], [.07, .07, .05], [58, 54, 50]);
  }

  function buildEntityVertices(build) {
    const vertices = [];
    const colors = [];
    const normals = [];
    const previousNormals = activeNormals;
    const previousAnimation = activeAnimationData;
    const previousMotion = activeMotion;
    activeNormals = normals;
    activeAnimationData = [];
    activeMotion = [0, 0];
    build(vertices, colors);
    activeNormals = previousNormals;
    activeAnimationData = previousAnimation;
    activeMotion = previousMotion;
    return { vertices, colors, normals };
  }

  function buildEntityBuffer(build) {
    const { vertices, colors, normals } = buildEntityVertices(build);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, packGeometry(vertices, colors, normals), gl.STATIC_DRAW);
    return { buffer, vertexCount: vertices.length / 3 };
  }

  function createHeroCar(heroData) {
    const mesh = buildEntityBuffer((vertices, colors) =>
      addCar(vertices, colors, { ...heroData, position: [0, 0, 0] }));
    return {
      id: heroData.id || "hero-car",
      buffer: mesh.buffer,
      vertexCount: mesh.vertexCount,
      position: [...heroData.position],
      yaw: Number.isFinite(heroData.yaw) ? heroData.yaw : 0,
      color: [...heroData.color]
    };
  }

  function addPortalFrame(vertices, colors, portal) {
    const [x, z] = portal.position;
    const width = portal.width;
    const height = portal.height;
    const pillarColor = portal.pillarColor || [117, 104, 83];
    const signColor = portal.signColor || [49, 77, 78];
    const pillarWidth = .32;
    const depth = .5;
    for (const side of [-1, 1]) {
      addPart(vertices, colors, [x + side * (width / 2 - pillarWidth / 2), 0, z],
        [pillarWidth, height, depth], pillarColor);
      addPart(vertices, colors, [x + side * (width / 2 - pillarWidth / 2), 0, z],
        [pillarWidth + .18, .36, depth + .12], portal.trimColor || [170, 147, 108]);
    }
    addPart(vertices, colors, [x, height - .28, z], [width, .28, depth], pillarColor);
    addPart(vertices, colors, [x, height - .69, z + depth / 2 + .04], [width - .12, .38, .12], signColor);
  }

  // Distant backdrop silhouettes are pure layout data from street-backdrop.js.
  // They join the static world buffer (never the collider list) and use cool,
  // desaturated colors so the shader's warm night glow cannot catch them.
  function addBackdropElement(vertices, colors, element) {
    const [x, y, z] = element.position;
    const [width, height] = element.size;
    if (element.type === "water-tower") {
      const radius = width / 2;
      const legHeight = Math.min(2, height * .35);
      const tankHeight = height - legHeight;
      for (const sideX of [-1, 1]) {
        for (const sideZ of [-1, 1]) {
          addCylinder(vertices, colors,
            [x + sideX * radius * .55, y, z + sideZ * radius * .55],
            [x + sideX * radius * .55, y + legHeight, z + sideZ * radius * .55],
            .09, element.color, 6);
        }
      }
      addCylinder(vertices, colors,
        [x, y + legHeight, z],
        [x, y + legHeight + tankHeight * .72, z],
        radius * .82, element.color, 10);
      addSphere(vertices, colors,
        [x, y + legHeight + tankHeight * .72, z],
        [radius * .82, tankHeight * .34, radius * .82],
        element.capColor || element.color, 6, 10);
    } else if (element.type === "pier-post") {
      addCylinder(vertices, colors, [x, y, z], [x, y + height, z], width / 2, element.color, 7);
    } else {
      addPart(vertices, colors, element.position, element.size, element.color);
    }
  }

  // Zone/portal paint and signposts come from zone-visuals.js. Paint quads are
  // already lifted above the road/sidewalk surfaces, so they never z-fight.
  function addZoneVisualElement(vertices, colors, element) {
    if (element.kind === "paint") {
      const color = element.color.map(channel => channel / 255);
      for (const quad of element.quads) addQuad(vertices, colors, quad[0], quad[1], quad[2], quad[3], color);
    } else if (element.kind === "sign") {
      addPart(vertices, colors, element.post.position, element.post.size, element.post.color);
      addPart(vertices, colors, element.board.position, element.board.size, element.board.color);
      addPart(vertices, colors, element.face.position, element.face.size, element.face.color);
    }
  }

  function collectZoneVisualElements(data) {
    const elements = [];
    const errors = [];
    if (data.zones) {
      const zoneVisuals = getZoneBoundaryElements(data.zones, { street: data.street });
      if (zoneVisuals.ok) elements.push(...zoneVisuals.elements);
      else errors.push(...zoneVisuals.errors);
    }
    if (data.portals?.length) {
      const portalVisuals = getPortalThresholdElements(data.portals, { street: data.street });
      if (portalVisuals.ok) elements.push(...portalVisuals.elements);
      else errors.push(...portalVisuals.errors);
    }
    return { ok: errors.length === 0, errors, elements };
  }

  function createBrickTexture() {
    const size = 512;
    const textureCanvas = document.createElement("canvas");
    textureCanvas.width = size;
    textureCanvas.height = size;
    const context = textureCanvas.getContext("2d");
    if (!context) throw new Error("Unable to create the procedural brick texture.");
    context.fillStyle = "rgb(140, 0, 0)";
    context.fillRect(0, 0, size, size);
    let seed = 1984;
    const random = () => {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const brickWidth = 64;
    const brickHeight = 32;
    const cols = size / brickWidth;
    const rows = size / brickHeight;

    for (let row = 0; row < rows; row++) {
      const offset = row % 2 ? -brickWidth / 2 : 0;
      const rowShades = [];
      for (let col = 0; col < cols; col++) {
        rowShades.push(Math.round(92 + random() * 145));
      }
      for (let column = -1; column <= cols; column++) {
        const x = column * brickWidth + offset;
        const y = row * brickHeight;
        const wrapCol = ((column % cols) + cols) % cols;
        const shade = rowShades[wrapCol];
        context.fillStyle = "rgb(" + shade + ", 255, 0)";
        context.fillRect(x + 1, y + 1, brickWidth - 3, brickHeight - 3);
        context.fillStyle = "rgb(" + Math.min(255, shade + 26) + ", 255, 0)";
        context.fillRect(x + 3, y + 2, brickWidth - 7, 2);
        context.fillStyle = "rgb(" + Math.max(0, shade - 24) + ", 255, 0)";
        context.fillRect(x + 3, y + brickHeight - 5, brickWidth - 7, 2);
        let bs = ((row * 73856093) ^ (wrapCol * 19349663) ^ 1984) >>> 0;
        const br = () => { bs = (1664525 * bs + 1013904223) >>> 0; return bs / 4294967296; };
        for (let speck = 0; speck < 5; speck++) {
          const speckX = x + 5 + br() * (brickWidth - 11);
          const speckY = y + 5 + br() * (brickHeight - 10);
          const delta = br() > .5 ? 18 : -18;
          context.fillStyle = "rgb(" + Math.max(0, Math.min(255, shade + delta)) + ", 255, 0)";
          context.fillRect(speckX, speckY, 2, 2);
        }
      }
    }

    const texture = gl.createTexture();
    if (!texture) throw new Error("Unable to allocate the procedural brick texture.");
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textureCanvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }

  function uploadCanvasTexture(sourceCanvas) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
    // Recipes are power-of-two, so repeat wrapping and mipmaps are WebGL 1 safe.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }

  function createMaterialLayers(layers) {
    const textures = [];
    const entries = [];
    for (const [identity, vertices] of layers) {
      if (!vertices.length) continue;
      const [key, variant] = identity.split("|");
      const source = textureRegistry.get(key, { variant });
      const texture = uploadCanvasTexture(source.canvas);
      textures.push(texture);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
      entries.push({ texture, buffer, vertexCount: vertices.length / 9 });
    }
    return { entries, textures };
  }

  function createFacadeGeometry(buildings) {
    const vertices = [];
    const pushFace = (corners, normal, tint) => {
      for (const index of [0, 1, 2, 0, 2, 3]) {
        const corner = corners[index];
        vertices.push(...corner.slice(0, 3), ...normal, ...corner.slice(3), ...tint);
      }
    };
    const eps = .028;
    for (const building of buildings) {
      const [centerX, centerZ] = building.position;
      const [width, height, depth] = building.size;
      const direction = building.side === "left" ? 1 : -1;
      const facadeX = centerX + direction * (width / 2 + eps);
      const backX = centerX - direction * (width / 2 + eps);
      const startZ = centerZ - depth / 2;
      const minZ = startZ - eps;
      const maxZ = centerZ + depth / 2 + eps;
      const uMin = (minZ - startZ) / 2;
      const uMax = (maxZ - startZ) / 2;
      const sideSpan = (width + eps * 2) / 2;
      const vTop = height / 2;
      const tint = building.brick.map(channel => channel / 255);
      pushFace([
        [facadeX, 0, minZ, uMin, 0],
        [facadeX, 0, maxZ, uMax, 0],
        [facadeX, height, maxZ, uMax, vTop],
        [facadeX, height, minZ, uMin, vTop]
      ], [direction, 0, 0], tint);
      pushFace([
        [backX, 0, minZ, uMin - sideSpan, 0],
        [facadeX, 0, minZ, uMin, 0],
        [facadeX, height, minZ, uMin, vTop],
        [backX, height, minZ, uMin - sideSpan, vTop]
      ], [0, 0, -1], tint);
      pushFace([
        [facadeX, 0, maxZ, uMax, 0],
        [backX, 0, maxZ, uMax + sideSpan, 0],
        [backX, height, maxZ, uMax + sideSpan, vTop],
        [facadeX, height, maxZ, uMax, vTop]
      ], [0, 0, 1], tint);
    }
    const buffer = gl.createBuffer();
    if (!buffer) throw new Error("Unable to allocate the building facade buffer.");
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    return { buffer, vertexCount: vertices.length / 11, texture: createBrickTexture() };
  }

  function createStarField(config) {
    let seed = config.seed >>> 0;
    const random = () => {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const data = new Float32Array(config.count * 8);
    for (let index = 0; index < config.count; index++) {
      const azimuth = random() * Math.PI * 2;
      const elevation = config.minElevation + random() * (config.maxElevation - config.minElevation);
      const radius = config.radius + random() * 12;
      const horizontal = Math.cos(elevation) * radius;
      const brightness = .72 + random() * .28;
      const size = config.minSize + random() * (config.maxSize - config.minSize);
      const phase = random() * Math.PI * 2;
      data.set([
        Math.sin(azimuth) * horizontal,
        Math.sin(elevation) * radius + config.baseHeight,
        -Math.cos(azimuth) * horizontal,
        config.color[0] / 255 * brightness,
        config.color[1] / 255 * brightness,
        config.color[2] / 255 * brightness,
        size,
        phase
      ], index * 8);
    }
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return { buffer, count: config.count };
  }

  function createWorldLabels(buildings, homes = [], portals = [], extraLabels = []) {
    worldLabels.replaceChildren();
    const labelData = [
      ...buildings.map(building => addBuildingLabel(building, homes)),
      ...portals.map(portal => ({
        text: `${portal.label} · WALK THROUGH`,
        position: [portal.position[0], portal.height - .25, portal.position[1]]
      })),
      ...extraLabels
    ].filter(Boolean);
    return labelData.map(data => {
      const label = document.createElement("span");
      label.className = "street-sign";
      label.textContent = data.text;
      worldLabels.append(label);
      return { element: label, position: data.position };
    });
  }

  function buildPatrolBuffer(patrolPeople) {
    const vertices = [];
    const colors = [];
    const normals = [];
    const animationData = [];
    activeAnimationData = animationData;
    activeMotion = [0, 0];
    activeNormals = normals;
    for (const person of patrolPeople) {
      const startVertex = vertices.length / 3;
      addPersonMesh(vertices, colors, person, { patrol: true });
      person.vertexOffset = startVertex;
      person.vertexCount = vertices.length / 3 - startVertex;
    }
    activeMotion = [0, 0];
    const vertexCount = vertices.length / 3;
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, packGeometry(vertices, colors, normals, animationData), gl.STATIC_DRAW);
    return { buffer, vertexCount };
  }

  function buildInteriorGeometry(interior, doorwayWidth = 1.45) {
    const vertices = [];
    const colors = [];
    const normals = [];
    activeAnimationData = [];
    activeMotion = [0, 0];
    activeNormals = normals;
    const [width, height, depth] = interior.size;
    const halfWidth = width / 2;
    const halfDepth = depth / 2;
    const wallThickness = .22;
    const doorwayHeight = 2.28;
    const colliders = [];

    addPart(vertices, colors, [0, -.12, 0], [width, .12, depth], interior.floorColor);
    if (interior.floorStyle === "tile") {
      for (let x = -halfWidth + .4; x < halfWidth; x += .8) {
        addPart(vertices, colors, [x, .003, 0], [.018, .008, depth - wallThickness * 2], interior.plankColor);
      }
      for (let z = -halfDepth + .4; z < halfDepth; z += .8) {
        addPart(vertices, colors, [0, .004, z], [width - wallThickness * 2, .01, .018], interior.plankColor);
      }
    } else {
      for (let x = -halfWidth + .4; x < halfWidth; x += .8) {
        addPart(vertices, colors, [x, .003, 0], [.025, .008, depth - wallThickness * 2], interior.plankColor);
      }
    }
    addPart(vertices, colors, [0, height, 0], [width, .16, depth], interior.ceilingColor);
    addPart(vertices, colors, [0, 0, -halfDepth + wallThickness + .035], [width - wallThickness * 2 - .04, .16, .06], interior.trimColor);
    addPart(vertices, colors, [0, 0, halfDepth - wallThickness - .035], [width - wallThickness * 2 - .04, .16, .06], interior.trimColor);

    for (const side of [-1, 1]) {
      const wallX = side * (halfWidth - wallThickness / 2);
      addPart(vertices, colors, [wallX, 0, 0], [wallThickness, height, depth - wallThickness * 2], interior.wallColor);
      colliders.push({ minX: wallX - wallThickness / 2, maxX: wallX + wallThickness / 2, minZ: -halfDepth, maxZ: halfDepth });
    }
    addPart(vertices, colors, [0, 0, -halfDepth + wallThickness / 2], [width, height, wallThickness], interior.wallColor);
    colliders.push({ minX: -halfWidth, maxX: halfWidth, minZ: -halfDepth, maxZ: -halfDepth + wallThickness });
    const rearWallFace = -halfDepth + wallThickness + .03;
    if (interior.wallArt !== false) {
      addPart(vertices, colors, [-1.25, 1.65, rearWallFace], [1.35, 1.05, .08], interior.trimColor);
      addPart(vertices, colors, [-1.25, 1.72, rearWallFace + .05], [1.12, .78, .035], interior.accentColor);
      for (const side of [-1, 1]) {
        addSphere(vertices, colors, [-1.25 + side * .25, 1.78, rearWallFace + .08], [.13, .2, .035], [186, 139, 105], 7, 9);
        addPart(vertices, colors, [-1.25 + side * .25, 1.52, rearWallFace + .08], [.24, .24, .025], [63, 83, 73]);
      }
    }

    const frontZ = halfDepth - wallThickness / 2;
    const frontInnerZ = frontZ - wallThickness / 2;
    const sideWidth = (width - doorwayWidth) / 2;
    for (const side of [-1, 1]) {
      const wallX = side * (doorwayWidth / 2 + sideWidth / 2);
      addPart(vertices, colors, [wallX, 0, frontZ], [sideWidth, height, wallThickness], interior.wallColor);
      colliders.push({ minX: wallX - sideWidth / 2, maxX: wallX + sideWidth / 2, minZ: frontZ - wallThickness / 2, maxZ: frontZ + wallThickness / 2 });
    }
    addPart(vertices, colors, [0, doorwayHeight, frontZ], [doorwayWidth, height - doorwayHeight, wallThickness], interior.wallColor);
    // Keep interior doorway trim proud of the wall face so jambs/lintel never overlap the doorway wall opening coplanarly.
    addPart(vertices, colors, [-doorwayWidth / 2 - .08, 0, frontInnerZ - .045], [.12, doorwayHeight, .09], interior.trimColor);
    addPart(vertices, colors, [doorwayWidth / 2 + .08, 0, frontInnerZ - .045], [.12, doorwayHeight, .09], interior.trimColor);
    addPart(vertices, colors, [0, doorwayHeight + .015, frontInnerZ - .055], [doorwayWidth + .3, .13, .11], interior.trimColor);

    if (interior.partitionZ !== null) {
      const partitionZ = interior.partitionZ || 0;
      const partitionThickness = .16;
      const partitionInnerZ = partitionZ - partitionThickness / 2;
      const openingWidth = interior.partitionOpeningWidth || 1.9;
      const partitionSideWidth = (width - wallThickness * 2 - openingWidth) / 2;
      for (const side of [-1, 1]) {
        const partitionX = side * (openingWidth / 2 + partitionSideWidth / 2);
        addPart(vertices, colors, [partitionX, 0, partitionZ], [partitionSideWidth, height, partitionThickness], interior.wallColor);
        colliders.push({
          minX: partitionX - partitionSideWidth / 2,
          maxX: partitionX + partitionSideWidth / 2,
          minZ: partitionZ - partitionThickness / 2,
          maxZ: partitionZ + partitionThickness / 2
        });
      }
      for (const side of [-1, 1]) {
        addPart(vertices, colors, [side * (openingWidth / 2 + .08), 0, partitionInnerZ - .045], [.12, 2.2, .09], interior.trimColor);
      }
      addPart(vertices, colors, [0, 2.215, partitionInnerZ - .055], [openingWidth + .3, .13, .11], interior.trimColor);
    }

    if (interior.rug) {
      const rug = interior.rug;
      addPart(vertices, colors, [rug.position[0], .015, rug.position[1]], [rug.size[0], .025, rug.size[1]], rug.color);
    }
    addPart(vertices, colors, [0, height - .35, 0], [.06, .55, .06], interior.lampColor);
    addSphere(vertices, colors, [0, height - .62, 0], [.22, .2, .22], interior.lampColor, 8, 12);

    for (const furnishing of interior.furnishings) {
      const [x, , z] = furnishing.position;
      const color = furnishing.color || interior.woodColor;
      if (furnishing.type === "sofa") {
        addPart(vertices, colors, [x, .16, z], [2.65, .42, .9], color);
        addPart(vertices, colors, [x, .55, z - .34], [2.55, .72, .2], color);
        for (const side of [-1, 1]) {
          addSphere(vertices, colors, [x + side * 1.2, .53, z], [.22, .36, .48], color, 8, 12);
          addSphere(vertices, colors, [x + side * .53, .58, z + .04], [.54, .24, .36], furnishing.cushionColor || interior.accentColor, 8, 12);
        }
        colliders.push({ minX: x - 1.42, maxX: x + 1.42, minZ: z - .5, maxZ: z + .5 });
      } else if (furnishing.type === "coffee-table") {
        for (const side of [-1, 1]) {
          for (const end of [-1, 1]) {
            addCylinder(vertices, colors, [x + side * .62, .05, z + end * .32], [x + side * .62, .52, z + end * .32], .045, color, 7);
          }
        }
        addPart(vertices, colors, [x, .52, z], [1.55, .12, .82], color);
        addPart(vertices, colors, [x - .35, .65, z], [.44, .025, .3], [211, 199, 171]);
        colliders.push({ minX: x - .82, maxX: x + .82, minZ: z - .44, maxZ: z + .44 });
      } else if (furnishing.type === "television") {
        addPart(vertices, colors, [x, .12, z], [1.55, .55, .55], color);
        addPart(vertices, colors, [x, .68, z + .13], [1.18, .88, .22], [46, 46, 43]);
        addPart(vertices, colors, [x, .79, z + .255], [.91, .61, .025], furnishing.screenColor || [63, 82, 91]);
        for (const side of [-1, 1]) {
          addCylinder(vertices, colors, [x + side * .23, 1.15, z + .13], [x + side * .38, 1.42, z + .13], .018, [45, 45, 43], 6);
        }
        colliders.push({ minX: x - .82, maxX: x + .82, minZ: z - .31, maxZ: z + .31 });
      } else if (furnishing.type === "plant") {
        addCylinder(vertices, colors, [x, .03, z], [x, .43, z], .2, color, 10);
        addCylinder(vertices, colors, [x, .43, z], [x, 1.18, z], .035, [74, 91, 53], 7);
        for (const side of [-1, 1]) {
          addSphere(vertices, colors, [x + side * .18, .91, z], [.3, .11, .14], furnishing.leafColor || [58, 105, 65], 7, 10);
          addSphere(vertices, colors, [x, 1.1, z + side * .18], [.14, .3, .12], furnishing.leafColor || [58, 105, 65], 7, 10);
        }
        colliders.push({ minX: x - .28, maxX: x + .28, minZ: z - .28, maxZ: z + .28 });
      } else if (furnishing.type === "dining-set") {
        addPart(vertices, colors, [x, .72, z], [1.4, .14, .95], color);
        for (const side of [-1, 1]) {
          for (const end of [-1, 1]) {
            addCylinder(vertices, colors, [x + side * .53, .08, z + end * .33], [x + side * .53, .7, z + end * .33], .045, color, 7);
          }
          const chairX = x + side * .96;
          const chairColor = furnishing.chairColor || color;
          addPart(vertices, colors, [chairX, .46, z], [.42, .1, .44], chairColor);
          for (const legX of [-1, 1]) {
            for (const legZ of [-1, 1]) {
              addCylinder(vertices, colors, [chairX + legX * .16, .02, z + legZ * .17], [chairX + legX * .16, .41, z + legZ * .17], .022, chairColor, 6);
            }
          }
          addPart(vertices, colors, [chairX + side * .19, .72, z], [.07, .48, .4], chairColor);
        }
        colliders.push({ minX: x - 1.2, maxX: x + 1.2, minZ: z - .62, maxZ: z + .62 });
      } else if (furnishing.type === "kitchen") {
        addPart(vertices, colors, [x, .12, z], [1.55, .82, .58], color);
        addPart(vertices, colors, [x, .94, z], [1.7, .12, .68], [193, 184, 165]);
        addPart(vertices, colors, [x, 1.1, z - .25], [1.52, .75, .24], furnishing.upperColor || interior.trimColor);
        addPart(vertices, colors, [x + .28, .98, z + .08], [.48, .035, .42], [126, 145, 147]);
        colliders.push({ minX: x - .88, maxX: x + .88, minZ: z - .4, maxZ: z + .4 });
      } else if (furnishing.type === "barber-chair") {
        addCylinder(vertices, colors, [x, .04, z], [x, .3, z], .24, furnishing.baseColor || color, 10);
        addCylinder(vertices, colors, [x, .3, z], [x, .58, z], .075, furnishing.baseColor || color, 8);
        addPart(vertices, colors, [x, .64, z], [.72, .18, .72], color);
        addPart(vertices, colors, [x, 1.12, z - .25], [.72, .94, .18], furnishing.backColor || color);
        addPart(vertices, colors, [x, 1.65, z - .25], [.4, .2, .15], furnishing.backColor || color);
        addPart(vertices, colors, [x, .3, z + .54], [.62, .1, .38], furnishing.baseColor || color);
        colliders.push({ minX: x - .48, maxX: x + .48, minZ: z - .62, maxZ: z + .82 });
      } else if (furnishing.type === "record-bin") {
        addPart(vertices, colors, [x, .27, z], [1.62, .5, .82], color);
        addPart(vertices, colors, [x, .54, z], [1.68, .08, .88], furnishing.rimColor || color);
        const sleeves = furnishing.recordColors || [
          [143, 57, 48], [52, 83, 91], [180, 145, 78], [91, 73, 105], [59, 91, 66]
        ];
        for (let index = 0; index < 9; index++) {
          addPart(vertices, colors, [x - .56 + index * .14, .82, z],
            [.055, .5, .56], sleeves[index % sleeves.length]);
        }
        colliders.push({ minX: x - .88, maxX: x + .88, minZ: z - .5, maxZ: z + .5 });
      } else if (furnishing.type === "listening-station") {
        addPart(vertices, colors, [x, .38, z], [1.3, .72, .9], color);
        addPart(vertices, colors, [x, .78, z], [1.42, .1, 1.02], furnishing.topColor || [184, 174, 151]);
        addCylinder(vertices, colors, [x, .84, z], [x, .91, z], .31, furnishing.recordColor || [35, 38, 39], 20);
        addCylinder(vertices, colors, [x, .91, z], [x, .95, z], .045, [198, 185, 143], 10);
        addPart(vertices, colors, [x + .35, .97, z - .26], [.24, .12, .18], furnishing.deckColor || [66, 72, 69]);
        addCylinder(vertices, colors, [x + .33, .99, z - .22], [x + .06, .99, z + .04],
          .018, furnishing.armColor || [193, 184, 160], 6);
        colliders.push({ minX: x - .76, maxX: x + .76, minZ: z - .56, maxZ: z + .56 });
      } else if (furnishing.type === "pharmacy-shelf" || furnishing.type === "grocery-shelf") {
        addPart(vertices, colors, [x, .08, z], [1.55, .16, .58], furnishing.baseColor || color);
        addPart(vertices, colors, [x, .95, z - .24], [1.48, 1.82, .08], furnishing.backColor || color);
        for (const side of [-1, 1]) {
          addPart(vertices, colors, [x + side * .7, .12, z], [.1, 1.86, .58], furnishing.trimColor || color);
        }
        const levels = [.48, 1.02, 1.56];
        const products = furnishing.productColors || [
          [186, 178, 150], [106, 136, 125], [172, 100, 79], [122, 132, 157], [204, 194, 168]
        ];
        for (let level = 0; level < levels.length; level++) {
          addPart(vertices, colors, [x, levels[level], z], [1.45, .07, .54], furnishing.shelfColor || [131, 118, 94]);
          for (let item = 0; item < 5; item++) {
            addPart(vertices, colors, [x - .52 + item * .26, levels[level] + .16, z + .015],
              [.19, .27, .3], products[(item + level) % products.length]);
          }
        }
        colliders.push({ minX: x - .82, maxX: x + .82, minZ: z - .34, maxZ: z + .34 });
      } else if (furnishing.type === "pharmacy-counter" || furnishing.type === "grocery-counter") {
        addPart(vertices, colors, [x, .4, z], [2.4, .8, .86], color);
        addPart(vertices, colors, [x, .86, z], [2.52, .12, .94], furnishing.topColor || [191, 181, 159]);
        addPart(vertices, colors, [x + .66, 1.02, z - .14], [.42, .22, .3], furnishing.registerColor || [66, 72, 69]);
        addPart(vertices, colors, [x + .66, 1.15, z - .14], [.28, .04, .2], furnishing.displayColor || [100, 139, 128]);
        colliders.push({ minX: x - 1.32, maxX: x + 1.32, minZ: z - .54, maxZ: z + .54 });
      } else if (furnishing.type === "produce-crate") {
        addPart(vertices, colors, [x, .12, z], [1.3, .18, .92], furnishing.baseColor || color);
        for (const side of [-1, 1]) {
          addPart(vertices, colors, [x, .32, z + side * .43], [1.3, .2, .08], color);
          addPart(vertices, colors, [x + side * .61, .32, z], [.08, .2, .86], color);
        }
        const fruitColors = furnishing.fruitColors || [[166, 56, 44], [195, 115, 44], [98, 137, 64]];
        for (let row = 0; row < 2; row++) {
          for (let column = 0; column < 4; column++) {
            addSphere(vertices, colors,
              [x - .42 + column * .28, .48 + row * .16, z - .2 + row * .4],
              [.14, .15, .14], fruitColors[(column + row) % fruitColors.length], 7, 9);
          }
        }
        colliders.push({ minX: x - .72, maxX: x + .72, minZ: z - .53, maxZ: z + .53 });
      } else if (furnishing.type === "laundry-machine") {
        addPart(vertices, colors, [x, .04, z], [.94, 1.08, .82], color);
        addPart(vertices, colors, [x, 1.1, z], [.98, .08, .86], furnishing.topColor || [211, 207, 190]);
        addPart(vertices, colors, [x, .95, z + .425], [.78, .24, .035], furnishing.panelColor || [107, 111, 104]);
        addPart(vertices, colors, [x - .19, .96, z + .45], [.22, .1, .025], furnishing.displayColor || [95, 137, 125]);
        addSphere(vertices, colors, [x + .27, .96, z + .46], [.07, .07, .045], furnishing.knobColor || [184, 174, 150], 7, 9);
        addCylinder(vertices, colors, [x, .54, z + .42], [x, .54, z + .49], .34, furnishing.rimColor || [92, 101, 100], 18);
        addCylinder(vertices, colors, [x, .54, z + .49], [x, .54, z + .53], .26, furnishing.glassColor || [48, 65, 69], 18);
        addSphere(vertices, colors, [x - .035, .54, z + .54], [.14, .16, .025], furnishing.loadColor || [142, 131, 109], 8, 10);
        colliders.push({ minX: x - .54, maxX: x + .54, minZ: z - .48, maxZ: z + .55 });
      } else if (furnishing.type === "folding-table") {
        addPart(vertices, colors, [x, .78, z], [2.2, .12, .92], furnishing.topColor || [194, 187, 169]);
        for (const side of [-1, 1]) {
          for (const end of [-1, 1]) {
            addCylinder(vertices, colors, [x + side * .9, .06, z + end * .32],
              [x + side * .9, .72, z + end * .32], .045, furnishing.legColor || color, 7);
          }
        }
        const foldedColors = furnishing.foldedColors || [[221, 216, 198], [173, 190, 185], [183, 151, 129]];
        for (let layer = 0; layer < foldedColors.length; layer++) {
          addPart(vertices, colors, [x - .34, .9 + layer * .13, z - .12],
            [.78, .12, .58], foldedColors[layer]);
        }
        colliders.push({ minX: x - 1.16, maxX: x + 1.16, minZ: z - .52, maxZ: z + .52 });
      } else if (furnishing.type === "mirror-station") {
        addPart(vertices, colors, [x, .4, z + .22], [1.55, .72, .48], color);
        addPart(vertices, colors, [x, .84, z + .22], [1.68, .1, .56], furnishing.shelfColor || interior.trimColor);
        addPart(vertices, colors, [x, 1.72, z], [1.48, 1.42, .12], furnishing.frameColor || interior.trimColor);
        addPart(vertices, colors, [x, 1.72, z + .075], [1.22, 1.16, .035], furnishing.mirrorColor || [117, 145, 148]);
        colliders.push({ minX: x - .86, maxX: x + .86, minZ: z - .28, maxZ: z + .5 });
      } else if (furnishing.type === "booth") {
        addPart(vertices, colors, [x, .28, z], [2.4, .52, .58], color);
        addPart(vertices, colors, [x, .82, z - .22], [2.4, .92, .18], furnishing.backColor || color);
        addPart(vertices, colors, [x, .7, z + .62], [1.55, .12, .72], furnishing.tableColor || [184, 176, 157]);
        colliders.push({ minX: x - 1.3, maxX: x + 1.3, minZ: z - .55, maxZ: z + .98 });
      } else if (furnishing.type === "counter") {
        addPart(vertices, colors, [x, .46, z], [3.4, .9, .72], color);
        addPart(vertices, colors, [x, .96, z], [3.58, .12, .84], furnishing.topColor || [191, 184, 164]);
        addPart(vertices, colors, [x, .72, z + .37], [3.2, .08, .045], furnishing.accentColor || [151, 59, 43]);
        colliders.push({ minX: x - 1.82, maxX: x + 1.82, minZ: z - .46, maxZ: z + .46 });
        for (const offset of [-1.2, 0, 1.2]) {
          addCylinder(vertices, colors, [x + offset, .04, z + .78], [x + offset, .58, z + .78], .075, furnishing.stoolColor || color, 8);
          addSphere(vertices, colors, [x + offset, .62, z + .78], [.25, .08, .25], furnishing.stoolColor || color, 7, 10);
          colliders.push({ minX: x + offset - .28, maxX: x + offset + .28, minZ: z + .48, maxZ: z + 1.08 });
        }
      } else if (furnishing.type === "jukebox") {
        addPart(vertices, colors, [x, .82, z], [.72, 1.55, .52], color);
        addSphere(vertices, colors, [x, 1.55, z], [.36, .34, .27], furnishing.lightColor || [227, 173, 81], 8, 12);
        addPart(vertices, colors, [x, .98, z + .28], [.48, .68, .035], furnishing.screenColor || [71, 106, 113]);
        colliders.push({ minX: x - .42, maxX: x + .42, minZ: z - .34, maxZ: z + .34 });
      } else if (furnishing.type === "arcade-cabinet") {
        const cabinetColor = furnishing.color || [52, 58, 66];
        const screenColor = furnishing.screenColor || [66, 128, 96];
        const marqueeColor = furnishing.marqueeColor || [196, 84, 52];
        addPart(vertices, colors, [x, .04, z], [1.0, 1.2, .7], cabinetColor);
        addPart(vertices, colors, [x, .04, z + .36], [.72, .86, .02], [42, 44, 48]);
        addPart(vertices, colors, [x, 1.24, z - .08], [1.04, .52, .56], [34, 36, 42]);
        addPart(vertices, colors, [x, 1.26, z + .205], [.94, .46, .02], [22, 24, 28]);
        addPart(vertices, colors, [x, 1.31, z + .22], [.8, .32, .02], screenColor);
        addPart(vertices, colors, [x, .92, z + .32], [.94, .14, .34], [66, 58, 50]);
        addPart(vertices, colors, [x - .22, 1.06, z + .44], [.07, .14, .07], [40, 40, 42]);
        addSphere(vertices, colors, [x - .22, 1.26, z + .44], [.06, .06, .06], [188, 60, 48], 6, 8);
        addPart(vertices, colors, [x + .2, 1.06, z + .44], [.1, .05, .1], [52, 92, 104]);
        addPart(vertices, colors, [x, 1.76, z - .08], [1.04, .26, .5], marqueeColor);
        addPart(vertices, colors, [x, 1.79, z + .18], [.86, .16, .015], [244, 224, 170]);
        addPart(vertices, colors, [x, .6, z + .355], [.28, .3, .02], [40, 42, 44]);
        colliders.push({ minX: x - .56, maxX: x + .56, minZ: z - .42, maxZ: z + .42 });
      } else if (furnishing.type === "menu-board") {
        addPart(vertices, colors, [x, 2.15, z], [1.65, 1.1, .1], color);
        for (let row = 0; row < 4; row++) {
          addPart(vertices, colors, [x, 2.48 - row * .22, z + .06], [.95, .035, .025], furnishing.textColor || [220, 207, 165]);
        }
      } else if (furnishing.type === "theater-screen") {
        const frameColor = furnishing.frameColor || [124, 92, 54];
        const curtainColor = furnishing.curtainColor || [122, 40, 42];
        const screenColor = furnishing.screenColor || [235, 214, 152];
        const stageColor = furnishing.stageColor || color;
        addPart(vertices, colors, [x, .16, z + .2], [5.8, .32, 1.1], stageColor);
        addPart(vertices, colors, [x, 1.65, z - .15], [4.9, 2.55, .14], frameColor);
        addPart(vertices, colors, [x, 1.68, z - .06], [4.4, 2.15, .04], screenColor);
        for (const side of [-1, 1]) {
          addPart(vertices, colors, [x + side * 2.55, 1.65, z + .06], [.45, 2.65, .28], curtainColor);
        }
        addPart(vertices, colors, [x, 2.95, z + .08], [5.5, .28, .32], curtainColor);
        colliders.push({ minX: x - 2.95, maxX: x + 2.95, minZ: z - .45, maxZ: z + .8 });
      } else if (furnishing.type === "theater-seat") {
        const seatColor = furnishing.seatColor || [134, 48, 46];
        const frameColor = furnishing.frameColor || color;
        addPart(vertices, colors, [x, .24, z], [1.75, .42, .56], frameColor);
        addPart(vertices, colors, [x, .46, z], [1.68, .12, .52], seatColor);
        addPart(vertices, colors, [x, .78, z + .22], [1.68, .58, .14], seatColor);
        for (const offset of [-.84, 0, .84]) {
          addPart(vertices, colors, [x + offset, .56, z], [.08, .22, .48], frameColor);
        }
        colliders.push({ minX: x - .94, maxX: x + .94, minZ: z - .36, maxZ: z + .36 });
      }
    }

    const packed = packGeometry(vertices, colors, normals);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STATIC_DRAW);
    return {
      buffer,
      vertexCount: vertices.length / 3,
      colliders,
      labels: [],
      movementBounds: {
        minX: -halfWidth + wallThickness,
        maxX: halfWidth - wallThickness,
        minZ: -halfDepth + wallThickness,
        maxZ: halfDepth - wallThickness
      },
      spawn: interior.spawn,
      exitPlaneZ: interior.exitPlaneZ
    };
  }

  function addSmokeSphere(vertices, colors, center, radius, color, alpha) {
    const latitudeSteps = 5, longitudeSteps = 7;
    const point = (latitude, longitude) => [
      center[0] + radius * Math.sin(latitude) * Math.cos(longitude),
      center[1] + radius * Math.cos(latitude),
      center[2] + radius * Math.sin(latitude) * Math.sin(longitude)
    ];
    for (let row = 0; row < latitudeSteps; row++) {
      const top = Math.PI * row / latitudeSteps;
      const bottom = Math.PI * (row + 1) / latitudeSteps;
      for (let column = 0; column < longitudeSteps; column++) {
        const left = Math.PI * 2 * column / longitudeSteps;
        const right = Math.PI * 2 * (column + 1) / longitudeSteps;
        const shade = .74 + .26 * Math.cos((top + bottom) / 2);
        const tint = [color[0] * shade / 255, color[1] * shade / 255, color[2] * shade / 255, alpha];
        const p1 = point(top, left), p2 = point(bottom, left);
        const p3 = point(bottom, right), p4 = point(top, right);
        const normal = p => normalizeVector([p[0] - center[0], p[1] - center[1], p[2] - center[2]]);
        addTriangle(vertices, colors, [p1, p2, p3], tint, [normal(p1), normal(p2), normal(p3)]);
        addTriangle(vertices, colors, [p1, p3, p4], tint, [normal(p1), normal(p3), normal(p4)]);
      }
    }
  }

  function resizeCanvas() {
    // Automatic DPR cap plus the adaptive render scale from updateAdaptiveQuality().
    const coarsePointer = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
    const maxRatio = coarsePointer ? 1.5 : 2;
    const ratio = Math.max(.6, Math.min(window.devicePixelRatio || 1, maxRatio) * renderQuality.scale);
    const width = Math.floor(canvas.clientWidth * ratio);
    const height = Math.floor(canvas.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
  }

  function updateAdaptiveQuality(time) {
    if (!time) return;
    if (!renderQuality.lastTime) {
      renderQuality.lastTime = time;
      return;
    }
    const delta = time - renderQuality.lastTime;
    renderQuality.lastTime = time;
    if (delta <= 0 || delta > 250) return;
    renderQuality.frames += 1;
    renderQuality.elapsed += delta;
    if (renderQuality.frames < 90) return;
    const fps = 1000 / (renderQuality.elapsed / renderQuality.frames);
    renderQuality.frames = 0;
    renderQuality.elapsed = 0;
    if (fps < 38) renderQuality.scale = Math.max(.6, renderQuality.scale - .15);
    else if (fps > 55) renderQuality.scale = Math.min(1, renderQuality.scale + .1);
  }

  function updateLighting(world, time) {
    const cycle = world.dayNight;
    const phase = (time / 1000 / cycle.durationSeconds + cycle.startPhase) % 1;
    const daylight = .5 + .5 * Math.cos(phase * Math.PI * 2);
    world.nightAmount = 1 - daylight;
    world.clockPhase = phase;
    world.clockHour = clockHourFromPhase(phase);
    const sunAngle = phase * Math.PI * 2;
    const lightDirection = normalizeVector([
      Math.sin(sunAngle) * .65,
      .18 + daylight * .82,
      Math.cos(sunAngle) * .65
    ]);
    const nightFog = [.08, .09, .15];
    const dayFog = [.62, .72, .82];
    let fogColor = nightFog.map((channel, index) => channel * (1 - daylight) + dayFog[index] * daylight);
    // Warm the distance fog toward golden hour around dawn/dusk.
    const dusk = Math.max(0, 1 - Math.abs(daylight - .45) * 2.9);
    if (dusk > 0) {
      const warmFog = [.82, .55, .4];
      fogColor = fogColor.map((channel, index) => channel * (1 - dusk * .45) + warmFog[index] * dusk * .45);
    }
    const blendChannel = (night, day, index) => (night[index] * (1 - daylight) + day[index] * daylight) / 255;
    world.skyTopColor = [0, 1, 2].map(index => blendChannel([11, 16, 34], [112, 172, 219], index));
    world.skyHorizonColor = [0, 1, 2].map(index => blendChannel([39, 43, 58], [197, 216, 229], index));
    world.skyGlowColor = [.95 * dusk, .55 * dusk, .28 * dusk];
    gl.uniform3fv(world.lightDirection, lightDirection);
    gl.uniform3fv(world.fogColor, fogColor);
    gl.uniform1f(world.daylight, daylight);
    gl.uniform1f(world.night, world.nightAmount);
    world.currentLightDirection = lightDirection;
    world.currentFogColor = fogColor;
    world.currentDaylight = daylight;
    timeOfDayLabel.textContent = daylight > .62 ? "DAY" : daylight < .23 ? "NIGHT" : "DUSK";

    if (time - world.lastSkyUpdate >= 250) {
      const nightTop = [11, 16, 34], dayTop = [112, 172, 219];
      const nightHorizon = [39, 43, 58], dayHorizon = [197, 216, 229];
      const blend = (night, day) => night.map((channel, index) => Math.round(channel * (1 - daylight) + day[index] * daylight));
      const cssColor = color => `rgb(${color.join(", ")})`;
      shell.style.background = `linear-gradient(180deg, ${cssColor(blend(nightTop, dayTop))} 0%, ${cssColor(blend(nightHorizon, dayHorizon))} 100%)`;
      world.lastSkyUpdate = time;
    }
  }

  function buildStorefrontSignGeometry(world) {
    const vertices = [];
    const colors = [];
    const normals = [];
    const previousNormals = activeNormals;
    const previousAnimation = activeAnimationData;
    const previousMotion = activeMotion;
    activeNormals = normals;
    activeAnimationData = [];
    activeMotion = [0, 0];
    for (const sign of world.storefrontSigns) {
      const state = world.storefrontStates[sign.storefrontId]?.state ?? "closed";
      const color = state === "open" ? [92, 222, 150] : state === "closing-soon" ? [240, 188, 88] : [214, 92, 82];
      addPart(vertices, colors, sign.position, [.1, .18, 1.0], color);
    }
    activeNormals = previousNormals;
    activeAnimationData = previousAnimation;
    activeMotion = previousMotion;
    gl.bindBuffer(gl.ARRAY_BUFFER, world.storefrontSignBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, packGeometry(vertices, colors, normals), gl.DYNAMIC_DRAW);
    world.storefrontSignVertexCount = vertices.length / 3;
  }

  function updateStorefrontSigns(world, time) {
    if (!world.storefrontSigns?.length) return;
    if (time - world.lastStorefrontUpdate < 2000) return;
    world.lastStorefrontUpdate = time;
    const now = Date.now();
    let changed = false;
    for (const sign of world.storefrontSigns) {
      const result = resolveStorefrontAvailability(sign.schedule, now);
      const state = result.ok ? result.state : "closed";
      if (world.storefrontStates[sign.storefrontId]?.state !== state) changed = true;
      world.storefrontStates[sign.storefrontId] = {
        state,
        reason: result.ok ? result.reason : result.error,
        nextChange: result.ok ? result.nextChange : null
      };
    }
    if (changed) buildStorefrontSignGeometry(world);
  }

  function renderInspectProps(world) {
    if (!world.inspectProps?.length) return;
    gl.useProgram(world.program);
    const heldPropId = world.inspect?.active ? world.inspect.propId : null;
    for (const entry of world.inspectProps) {
      // While a crate is held for inspection it is drawn by renderInspectView;
      // skip its home copy so it does not duplicate on the sidewalk.
      if (heldPropId && entry.prop.propId === heldPropId) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, entry.buffer);
      gl.enableVertexAttribArray(world.position);
      gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, 48, 0);
      gl.enableVertexAttribArray(world.normal);
      gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, 48, 12);
      gl.enableVertexAttribArray(world.color);
      gl.vertexAttribPointer(world.color, 4, gl.FLOAT, false, 48, 24);
      gl.enableVertexAttribArray(world.animation);
      gl.vertexAttribPointer(world.animation, 2, gl.FLOAT, false, 48, 40);
      const home = entry.prop.home;
      gl.uniform3f(world.entityOffset, home.position.x, home.position.y, home.position.z);
      gl.uniform1f(world.entityYaw, (home.rotationY * Math.PI) / 180);
      gl.uniform1f(world.walkAmount, 0);
      gl.drawArrays(gl.TRIANGLES, 0, entry.vertexCount);
    }
    gl.uniform3f(world.entityOffset, 0, 0, 0);
    gl.uniform1f(world.entityYaw, 0);
  }

  function renderInspectView(world, viewProjection, camera) {
    if (!world.inspect?.active) return;
    const entry = world.inspectProps?.find(prop => prop.prop.propId === world.inspect.propId);
    if (!entry) return;
    const direction = [
      Math.sin(camera.yaw) * Math.cos(camera.pitch),
      Math.sin(camera.pitch),
      -Math.cos(camera.yaw) * Math.cos(camera.pitch)
    ];
    const position = [
      camera.position[0] + direction[0] * 1.1,
      camera.position[1] + direction[1] * 1.1 - .12,
      camera.position[2] + direction[2] * 1.1
    ];
    gl.useProgram(world.inspectProgram);
    gl.uniformMatrix4fv(world.inspectViewProjection, false, viewProjection);
    // Pivot around the crate's vertical midpoint so pitching rotates it in
    // place instead of swinging it from its bottom edge.
    gl.uniformMatrix4fv(world.inspectModel, false, composeModelMatrix(position, world.inspect.yaw, world.inspect.pitch, -.24));
    gl.uniform3fv(world.inspectLightDirection, world.currentLightDirection);
    gl.uniform1f(world.inspectDaylight, world.currentDaylight);
    gl.bindBuffer(gl.ARRAY_BUFFER, entry.buffer);
    gl.enableVertexAttribArray(world.inspectPosition);
    gl.vertexAttribPointer(world.inspectPosition, 3, gl.FLOAT, false, 48, 0);
    gl.enableVertexAttribArray(world.inspectNormal);
    gl.vertexAttribPointer(world.inspectNormal, 3, gl.FLOAT, false, 48, 12);
    gl.enableVertexAttribArray(world.inspectColor);
    gl.vertexAttribPointer(world.inspectColor, 4, gl.FLOAT, false, 48, 24);
    // Clear only depth (depth test stays enabled) so the held crate
    // self-occludes cleanly without clipping into nearby walls or sidewalk.
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, entry.vertexCount);
    gl.disableVertexAttribArray(world.inspectPosition);
    gl.disableVertexAttribArray(world.inspectNormal);
    gl.disableVertexAttribArray(world.inspectColor);
  }

  function renderStorefrontSigns(world) {
    if (!world.storefrontSignVertexCount) return;
    gl.useProgram(world.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, world.storefrontSignBuffer);
    gl.enableVertexAttribArray(world.position);
    gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, 48, 0);
    gl.enableVertexAttribArray(world.normal);
    gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, 48, 12);
    gl.enableVertexAttribArray(world.color);
    gl.vertexAttribPointer(world.color, 4, gl.FLOAT, false, 48, 24);
    gl.enableVertexAttribArray(world.animation);
    gl.vertexAttribPointer(world.animation, 2, gl.FLOAT, false, 48, 40);
    gl.uniform3f(world.entityOffset, 0, 0, 0);
    gl.uniform1f(world.entityYaw, 0);
    gl.uniform1f(world.walkAmount, 0);
    gl.drawArrays(gl.TRIANGLES, 0, world.storefrontSignVertexCount);
  }

  function renderHeroCar(world) {
    const hero = world.heroCar;
    if (!hero || world.driving?.active) return;
    gl.useProgram(world.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, hero.buffer);
    gl.enableVertexAttribArray(world.position);
    gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, 48, 0);
    gl.enableVertexAttribArray(world.normal);
    gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, 48, 12);
    gl.enableVertexAttribArray(world.color);
    gl.vertexAttribPointer(world.color, 4, gl.FLOAT, false, 48, 24);
    gl.enableVertexAttribArray(world.animation);
    gl.vertexAttribPointer(world.animation, 2, gl.FLOAT, false, 48, 40);
    gl.uniform3f(world.entityOffset, hero.position[0], hero.position[1], hero.position[2]);
    gl.uniform1f(world.entityYaw, -hero.yaw);
    gl.uniform1f(world.walkAmount, 0);
    gl.drawArrays(gl.TRIANGLES, 0, hero.vertexCount);
    gl.uniform3f(world.entityOffset, 0, 0, 0);
    gl.uniform1f(world.entityYaw, 0);
  }

  function renderCockpit(world) {
    if (!world.driving?.active || !world.cockpit || !world.heroCar) return;
    gl.useProgram(world.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, world.cockpit.buffer);
    gl.enableVertexAttribArray(world.position);
    gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, 48, 0);
    gl.enableVertexAttribArray(world.normal);
    gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, 48, 12);
    gl.enableVertexAttribArray(world.color);
    gl.vertexAttribPointer(world.color, 4, gl.FLOAT, false, 48, 24);
    gl.enableVertexAttribArray(world.animation);
    gl.vertexAttribPointer(world.animation, 2, gl.FLOAT, false, 48, 40);
    gl.uniform3f(world.entityOffset, world.heroCar.position[0], world.heroCar.position[1], world.heroCar.position[2]);
    gl.uniform1f(world.entityYaw, -world.heroCar.yaw);
    gl.uniform1f(world.walkAmount, 0);
    gl.drawArrays(gl.TRIANGLES, 0, world.cockpit.vertexCount);
    const wheelAngle = world.driving?.steerAngle ?? 0;
    if (world.steeringWheel && Math.abs(wheelAngle - world.steeringWheelAngle) > .002) {
      const { vertices, colors, normals } = buildEntityVertices((v, c) => addSteeringWheel(v, c, wheelAngle));
      gl.bindBuffer(gl.ARRAY_BUFFER, world.steeringWheel.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, packGeometry(vertices, colors, normals), gl.DYNAMIC_DRAW);
      world.steeringWheelAngle = wheelAngle;
    }
    if (world.steeringWheel) {
      gl.bindBuffer(gl.ARRAY_BUFFER, world.steeringWheel.buffer);
      gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, 48, 0);
      gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, 48, 12);
      gl.vertexAttribPointer(world.color, 4, gl.FLOAT, false, 48, 24);
      gl.vertexAttribPointer(world.animation, 2, gl.FLOAT, false, 48, 40);
      gl.drawArrays(gl.TRIANGLES, 0, world.steeringWheel.vertexCount);
    }
    gl.uniform3f(world.entityOffset, 0, 0, 0);
    gl.uniform1f(world.entityYaw, 0);
  }

  function renderMaterials(world, viewProjection, camera) {
    const materials = world.materials;
    if (!materials || !materials.entries.length) return;
    gl.useProgram(world.materialProgram);
    gl.uniformMatrix4fv(world.materialViewProjection, false, viewProjection);
    gl.uniform3fv(world.materialCameraPosition, camera.position);
    gl.uniform1f(world.materialDaylight, world.currentDaylight);
    gl.uniform3fv(world.materialFogColor, world.currentFogColor);
    gl.uniform1f(world.materialNight, world.nightAmount);
    gl.uniform1f(world.materialWindowWarmth, getNightLighting(world.nightAmount ?? 0).windowWarmth);
    gl.uniform1i(world.materialTexture, 0);
    gl.activeTexture(gl.TEXTURE0);
    for (const entry of materials.entries) {
      gl.bindTexture(gl.TEXTURE_2D, entry.texture);
      gl.bindBuffer(gl.ARRAY_BUFFER, entry.buffer);
      gl.enableVertexAttribArray(world.materialPosition);
      gl.vertexAttribPointer(world.materialPosition, 3, gl.FLOAT, false, 36, 0);
      gl.enableVertexAttribArray(world.materialUv);
      gl.vertexAttribPointer(world.materialUv, 2, gl.FLOAT, false, 36, 12);
      gl.enableVertexAttribArray(world.materialTint);
      gl.vertexAttribPointer(world.materialTint, 3, gl.FLOAT, false, 36, 20);
      gl.enableVertexAttribArray(world.materialGlow);
      gl.vertexAttribPointer(world.materialGlow, 1, gl.FLOAT, false, 36, 32);
      gl.drawArrays(gl.TRIANGLES, 0, entry.vertexCount);
    }
    gl.disableVertexAttribArray(world.materialPosition);
    gl.disableVertexAttribArray(world.materialUv);
    gl.disableVertexAttribArray(world.materialTint);
    gl.disableVertexAttribArray(world.materialGlow);
  }

  function renderNightLights(world, viewProjection, camera) {
    if (!world.nightBuffer || !world.nightScratch) return;
    const lighting = getNightLighting(world.nightAmount ?? 0);
    if (lighting.lights <= 0.01) {
      world.nightVertexCount = 0;
      return;
    }
    const scratch = world.nightScratch;
    let offset = 0;
    const roundOpacity = value => Math.round(value * 1000) / 1000;
    const pushQuads = (quads, color, opacity) => {
      for (const quad of quads) {
        for (const [index, u, v] of [[0, 0, 0], [1, 0, 1], [2, 1, 1], [0, 0, 0], [2, 1, 1], [3, 1, 0]]) {
          const point = quad[index];
          if (offset + 9 > scratch.length) return;
          scratch[offset++] = point[0];
          scratch[offset++] = point[1];
          scratch[offset++] = point[2];
          scratch[offset++] = color[0] / 255;
          scratch[offset++] = color[1] / 255;
          scratch[offset++] = color[2] / 255;
          scratch[offset++] = opacity;
          scratch[offset++] = u;
          scratch[offset++] = v;
        }
      }
    };
    const lampElements = getNightLampElements(world.streetLamps ?? [], lighting);
    if (lampElements.ok) {
      for (const element of lampElements.elements) pushQuads(element.quads, element.color, element.opacity);
    }
    if (world.heroCar) {
      const carElements = getHeroCarLightElements(world.heroCar, lighting);
      if (carElements.ok) {
        for (const element of carElements.elements) pushQuads(element.quads, element.color, element.opacity);
      }
    }
    for (const marker of world.backdropNight ?? []) {
      const [x, y, z] = marker.position;
      if (marker.type === "marker-lamp") {
        const half = .26;
        pushQuads([
          [[x - half, y - half, z], [x + half, y - half, z], [x + half, y + half, z], [x - half, y + half, z]],
          [[x, y - half, z - half], [x, y - half, z + half], [x, y + half, z + half], [x, y + half, z - half]]
        ], marker.color, roundOpacity(lighting.lights * .55));
      } else if (marker.type === "window-speck") {
        const [width, height] = marker.size;
        pushQuads([[[
          x - width / 2, y, z
        ], [
          x + width / 2, y, z
        ], [
          x + width / 2, y + height, z
        ], [
          x - width / 2, y + height, z
        ]]], marker.color, roundOpacity(lighting.lights * .4));
      } else if (marker.type === "horizon-glow") {
        const [width, height] = marker.size;
        pushQuads([[[
          x - width / 2, y, z
        ], [
          x + width / 2, y, z
        ], [
          x + width / 2, y + height, z
        ], [
          x - width / 2, y + height, z
        ]]], marker.color, roundOpacity(lighting.lights * .3));
      } else if (marker.type === "water-sheen") {
        const [width, depth] = marker.size;
        pushQuads([[[
          x - width / 2, y, z - depth / 2
        ], [
          x - width / 2, y, z + depth / 2
        ], [
          x + width / 2, y, z + depth / 2
        ], [
          x + width / 2, y, z - depth / 2
        ]]], marker.color, roundOpacity(lighting.lights * .2));
      }
    }
    if (!offset) {
      world.nightVertexCount = 0;
      return;
    }
    world.nightVertexCount = offset / 9;
    gl.useProgram(world.nightProgram);
    gl.uniformMatrix4fv(world.nightViewProjection, false, viewProjection);
    gl.uniform3fv(world.nightCameraPosition, camera.position);
    gl.bindBuffer(gl.ARRAY_BUFFER, world.nightBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, scratch.subarray(0, offset), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(world.nightPosition);
    gl.vertexAttribPointer(world.nightPosition, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(world.nightColor);
    gl.vertexAttribPointer(world.nightColor, 4, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(world.nightUv);
    gl.vertexAttribPointer(world.nightUv, 2, gl.FLOAT, false, 36, 28);
    // Light decals never write depth; LEQUAL + polygon offset keep them stable
    // against the road, crosswalk, and zone-paint planes they sit above.
    gl.disable(gl.CULL_FACE);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, world.nightVertexCount);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.depthFunc(gl.LESS);
    gl.disableVertexAttribArray(world.nightPosition);
    gl.disableVertexAttribArray(world.nightColor);
    gl.disableVertexAttribArray(world.nightUv);
  }

  function renderSky(world) {
    if (!Array.isArray(world.skyTopColor)) return;
    if (!skyBuffer) {
      skyBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    }
    gl.useProgram(world.skyProgram);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
    gl.enableVertexAttribArray(world.skyPosition);
    gl.vertexAttribPointer(world.skyPosition, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3fv(world.skyTopColorUniform, world.skyTopColor);
    gl.uniform3fv(world.skyHorizonColorUniform, world.skyHorizonColor);
    gl.uniform3fv(world.skyGlowColorUniform, world.skyGlowColor);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(world.skyPosition);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }

  function renderFacades(world, viewProjection, camera) {
    gl.useProgram(world.facadeProgram);
    gl.uniformMatrix4fv(world.facadeViewProjection, false, viewProjection);
    gl.uniform3fv(world.facadeCameraPosition, camera.position);
    gl.uniform3fv(world.facadeLightDirection, world.currentLightDirection);
    gl.uniform3fv(world.facadeFogColor, world.currentFogColor);
    gl.uniform1f(world.facadeDaylight, world.currentDaylight);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, world.facades.texture);
    gl.uniform1i(world.facadeBrickTexture, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, world.facades.buffer);
    gl.enableVertexAttribArray(world.facadePosition);
    gl.vertexAttribPointer(world.facadePosition, 3, gl.FLOAT, false, 44, 0);
    gl.enableVertexAttribArray(world.facadeNormal);
    gl.vertexAttribPointer(world.facadeNormal, 3, gl.FLOAT, false, 44, 12);
    gl.enableVertexAttribArray(world.facadeUv);
    gl.vertexAttribPointer(world.facadeUv, 2, gl.FLOAT, false, 44, 24);
    gl.enableVertexAttribArray(world.facadeTint);
    gl.vertexAttribPointer(world.facadeTint, 3, gl.FLOAT, false, 44, 32);
    gl.drawArrays(gl.TRIANGLES, 0, world.facades.vertexCount);
  }

  function renderStars(world, timeSeconds, viewProjection) {
    gl.useProgram(world.starProgram);
    gl.uniformMatrix4fv(world.starViewProjection, false, viewProjection);
    gl.uniform1f(world.starTime, timeSeconds);
    gl.bindBuffer(gl.ARRAY_BUFFER, world.stars.buffer);
    gl.enableVertexAttribArray(world.starPosition);
    gl.vertexAttribPointer(world.starPosition, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(world.starColor);
    gl.vertexAttribPointer(world.starColor, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(world.starSize);
    gl.vertexAttribPointer(world.starSize, 1, gl.FLOAT, false, 32, 24);
    gl.enableVertexAttribArray(world.starPhase);
    gl.vertexAttribPointer(world.starPhase, 1, gl.FLOAT, false, 32, 28);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, renderQuality.scale < .8 ? Math.floor(world.stars.count / 2) : world.stars.count);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  function renderSmoke(world, timeSeconds) {
    const vertices = [];
    const colors = [];
    const normals = [];
    activeAnimationData = [];
    activeMotion = [0, 0];
    activeNormals = normals;
    for (const emitter of world.smokeEmitters) {
      for (let index = 0; index < emitter.count; index++) {
        const phase = (timeSeconds * emitter.speed + index / emitter.count) % 1;
        const angle = timeSeconds * .65 + index * 2.4;
        const radius = emitter.radius * (.2 + phase);
        const center = [
          emitter.origin[0] + Math.sin(angle) * radius,
          emitter.origin[1] + phase * emitter.height,
          emitter.origin[2] + Math.cos(angle * .8) * radius * .55
        ];
        const puffRadius = .045 + phase * emitter.radius * .72;
        const alpha = .28 * (1 - phase);
        addSmokeSphere(vertices, colors, center, puffRadius, emitter.color, alpha);
      }
    }
    const smokeVertexCount = vertices.length / 3;
    if (!smokeVertexCount) return;
    gl.useProgram(world.program);
    gl.uniform3f(world.entityOffset, 0, 0, 0);
    gl.uniform1f(world.entityYaw, 0);
    gl.uniform1f(world.walkAmount, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, smokeBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, packGeometry(vertices, colors, normals), gl.DYNAMIC_DRAW);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, 48, 0);
    gl.enableVertexAttribArray(world.position);
    gl.enableVertexAttribArray(world.normal);
    gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, 48, 12);
    gl.enableVertexAttribArray(world.color);
    gl.vertexAttribPointer(world.color, 4, gl.FLOAT, false, 48, 24);
    gl.enableVertexAttribArray(world.animation);
    gl.vertexAttribPointer(world.animation, 2, gl.FLOAT, false, 48, 40);
    gl.drawArrays(gl.TRIANGLES, 0, smokeVertexCount);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  function renderPatrol(world, viewProjection, camera, timeSeconds) {
    if (!world.patrolBuffer || !world.patrolVertexCount || !world.patrolPeople?.length) return;
    gl.useProgram(world.program);
    gl.uniformMatrix4fv(world.viewProjection, false, viewProjection);
    gl.uniform3fv(world.cameraPosition, camera.position);
    gl.uniform3fv(world.lightDirection, world.currentLightDirection);
    gl.uniform3fv(world.fogColor, world.currentFogColor);
    gl.uniform1f(world.daylight, world.currentDaylight);
    gl.uniform1f(world.night, world.nightAmount);
    gl.uniform1f(world.time, timeSeconds);
    gl.bindBuffer(gl.ARRAY_BUFFER, world.patrolBuffer);
    gl.enableVertexAttribArray(world.position);
    gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, 48, 0);
    gl.enableVertexAttribArray(world.normal);
    gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, 48, 12);
    gl.enableVertexAttribArray(world.color);
    gl.vertexAttribPointer(world.color, 4, gl.FLOAT, false, 48, 24);
    gl.enableVertexAttribArray(world.animation);
    gl.vertexAttribPointer(world.animation, 2, gl.FLOAT, false, 48, 40);
    for (const person of world.patrolPeople) {
      // Skip drawing when the NPC is too close to the camera to avoid near-plane clipping/slicing.
      const dx = person.currentX - camera.position[0];
      const dz = person.currentZ - camera.position[2];
      if ((dx * dx + dz * dz) < 0.64) continue; // < 0.8m from camera center
      gl.uniform3f(world.entityOffset, person.currentX, getStreetSurfaceHeight(person.currentX, world.data?.street), person.currentZ);
      gl.uniform1f(world.entityYaw, person.yaw);
      gl.uniform1f(world.walkAmount, person.walkIntensity);
      gl.drawArrays(gl.TRIANGLES, person.vertexOffset, person.vertexCount);
    }
    gl.uniform3f(world.entityOffset, 0, 0, 0);
    gl.uniform1f(world.entityYaw, 0);
    gl.uniform1f(world.walkAmount, 0);
  }

  function updateWorldLabels(world, camera, matrix) {
    const candidates = [];
    for (const label of world.labels) {
      const [x, y, z] = label.position;
      const clipX = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
      const clipY = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
      const clipZ = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
      const clipW = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
      const distance = Math.hypot(camera.position[0] - x, camera.position[2] - z);
      label.element.hidden = true;
      if (clipW <= 0 || distance > 30 ||
        Math.abs(clipX / clipW) >= 1 || Math.abs(clipY / clipW) >= 1 || Math.abs(clipZ / clipW) >= 1) continue;

      const screenX = (clipX / clipW * .5 + .5) * canvas.clientWidth;
      const screenY = (1 - (clipY / clipW * .5 + .5)) * canvas.clientHeight;
      const fontSize = Math.max(8, Math.min(13, 135 / clipW));
      const width = Math.max(80, Math.min(145, label.element.textContent.length * fontSize * .58 + 14));
      const charsPerLine = Math.max(1, (width - 14) / (fontSize * .58));
      const height = Math.max(24, Math.ceil(label.element.textContent.length / charsPerLine) * fontSize * 1.25 + 8);
      candidates.push({
        label,
        distance,
        screenX,
        screenY,
        fontSize,
        width,
        height,
        bounds: { left: screenX - width / 2, right: screenX + width / 2, top: screenY - height / 2, bottom: screenY + height / 2 }
      });
    }

    candidates.sort((a, b) => a.distance - b.distance);
    const visible = [];
    for (const candidate of candidates) {
      if (visible.length >= 7) break;
      const overlaps = visible.some(other =>
        candidate.bounds.left < other.bounds.right + 8 &&
        candidate.bounds.right + 8 > other.bounds.left &&
        candidate.bounds.top < other.bounds.bottom + 8 &&
        candidate.bounds.bottom + 8 > other.bounds.top
      );
      if (overlaps) continue;
      const { label, screenY, fontSize, width } = candidate;
      // Keep the label fully on screen on narrow viewports.
      const screenX = clampLabelScreenX(candidate.screenX, width, canvas.clientWidth);
      label.element.hidden = false;
      label.element.style.left = `${screenX}px`;
      label.element.style.top = `${screenY}px`;
      label.element.style.fontSize = `${fontSize}px`;
      visible.push(candidate);
    }
  }

  return {
    isSupported() {
      return Boolean(gl);
    },

    resizeCanvas,

    createWorldPrograms(name) {
      const program = createProgram();
      const facadeProgram = createProgram(facadeVertexShaderSource, facadeFragmentShaderSource);
      const materialProgram = createProgram(materialVertexShaderSource, materialFragmentShaderSource);
      const starProgram = createProgram(starVertexShaderSource, starFragmentShaderSource);
      const skyProgram = createProgram(skyVertexShaderSource, skyFragmentShaderSource);
      const inspectProgram = createProgram(inspectVertexShaderSource, inspectFragmentShaderSource);
      const nightProgram = createProgram(nightVertexShaderSource, nightFragmentShaderSource);
      return {
        program,
        facadeProgram,
        materialProgram,
        starProgram,
        skyProgram,
        inspectProgram,
        nightProgram,
        name,
        lastSkyUpdate: -Infinity,
        position: gl.getAttribLocation(program, "a_position"),
        normal: gl.getAttribLocation(program, "a_normal"),
        color: gl.getAttribLocation(program, "a_color"),
        animation: gl.getAttribLocation(program, "a_animation"),
        viewProjection: gl.getUniformLocation(program, "u_viewProjection"),
        cameraPosition: gl.getUniformLocation(program, "u_cameraPosition"),
        lightDirection: gl.getUniformLocation(program, "u_lightDirection"),
        fogColor: gl.getUniformLocation(program, "u_fogColor"),
        daylight: gl.getUniformLocation(program, "u_daylight"),
        night: gl.getUniformLocation(program, "u_night"),
        time: gl.getUniformLocation(program, "u_time"),
        entityOffset: gl.getUniformLocation(program, "u_entityOffset"),
        entityYaw: gl.getUniformLocation(program, "u_entityYaw"),
        walkAmount: gl.getUniformLocation(program, "u_walkAmount"),
        facadePosition: gl.getAttribLocation(facadeProgram, "a_position"),
        facadeNormal: gl.getAttribLocation(facadeProgram, "a_normal"),
        facadeUv: gl.getAttribLocation(facadeProgram, "a_uv"),
        facadeTint: gl.getAttribLocation(facadeProgram, "a_tint"),
        facadeViewProjection: gl.getUniformLocation(facadeProgram, "u_viewProjection"),
        facadeCameraPosition: gl.getUniformLocation(facadeProgram, "u_cameraPosition"),
        facadeLightDirection: gl.getUniformLocation(facadeProgram, "u_lightDirection"),
        facadeDaylight: gl.getUniformLocation(facadeProgram, "u_daylight"),
        facadeFogColor: gl.getUniformLocation(facadeProgram, "u_fogColor"),
        facadeBrickTexture: gl.getUniformLocation(facadeProgram, "u_brickTexture"),
        materialPosition: gl.getAttribLocation(materialProgram, "a_position"),
        materialUv: gl.getAttribLocation(materialProgram, "a_uv"),
        materialTint: gl.getAttribLocation(materialProgram, "a_tint"),
        materialGlow: gl.getAttribLocation(materialProgram, "a_glow"),
        materialViewProjection: gl.getUniformLocation(materialProgram, "u_viewProjection"),
        materialCameraPosition: gl.getUniformLocation(materialProgram, "u_cameraPosition"),
        materialDaylight: gl.getUniformLocation(materialProgram, "u_daylight"),
        materialFogColor: gl.getUniformLocation(materialProgram, "u_fogColor"),
        materialNight: gl.getUniformLocation(materialProgram, "u_night"),
        materialWindowWarmth: gl.getUniformLocation(materialProgram, "u_windowWarmth"),
        materialTexture: gl.getUniformLocation(materialProgram, "u_materialTexture"),
        nightPosition: gl.getAttribLocation(nightProgram, "a_position"),
        nightColor: gl.getAttribLocation(nightProgram, "a_color"),
        nightUv: gl.getAttribLocation(nightProgram, "a_uv"),
        nightViewProjection: gl.getUniformLocation(nightProgram, "u_viewProjection"),
        nightCameraPosition: gl.getUniformLocation(nightProgram, "u_cameraPosition"),
        skyPosition: gl.getAttribLocation(skyProgram, "a_position"),
        skyTopColorUniform: gl.getUniformLocation(skyProgram, "u_topColor"),
        skyHorizonColorUniform: gl.getUniformLocation(skyProgram, "u_horizonColor"),
        skyGlowColorUniform: gl.getUniformLocation(skyProgram, "u_glowColor"),
        inspectPosition: gl.getAttribLocation(inspectProgram, "a_position"),
        inspectNormal: gl.getAttribLocation(inspectProgram, "a_normal"),
        inspectColor: gl.getAttribLocation(inspectProgram, "a_color"),
        inspectViewProjection: gl.getUniformLocation(inspectProgram, "u_viewProjection"),
        inspectModel: gl.getUniformLocation(inspectProgram, "u_model"),
        inspectLightDirection: gl.getUniformLocation(inspectProgram, "u_lightDirection"),
        inspectDaylight: gl.getUniformLocation(inspectProgram, "u_daylight"),
        starPosition: gl.getAttribLocation(starProgram, "a_position"),
        starColor: gl.getAttribLocation(starProgram, "a_starColor"),
        starSize: gl.getAttribLocation(starProgram, "a_starSize"),
        starPhase: gl.getAttribLocation(starProgram, "a_starPhase"),
        starViewProjection: gl.getUniformLocation(starProgram, "u_viewProjection"),
        starTime: gl.getUniformLocation(starProgram, "u_time")
      };
    },

    buildWorldGeometry(world, data) {
      world.data = data;
      const vertices = [];
      const colors = [];
      const normals = [];
      const textured = new Map();
      activeAnimationData = [];
      activeMotion = [0, 0];
      activeNormals = normals;
      const floor = data.floor.size;
      addQuad(
        vertices, colors,
        [-floor, data.floor.height, -floor],
        [-floor, data.floor.height, floor],
        [floor, data.floor.height, floor],
        [floor, data.floor.height, -floor],
        data.floor.color.map(channel => channel / 255)
      );

      const street = data.street;
      const streetStart = street.centerZ - street.length / 2;
      const streetEnd = street.centerZ + street.length / 2;
      const roadHalf = street.width / 2;
      const asphaltTile = 6;
      addTexturedQuad(textured, "asphalt|plain", [
        [-roadHalf, .02, streetStart, 0, 0],
        [-roadHalf, .02, streetEnd, 0, street.length / asphaltTile],
        [roadHalf, .02, streetEnd, street.width / asphaltTile, street.length / asphaltTile],
        [roadHalf, .02, streetStart, street.width / asphaltTile, 0]
      ]);
      for (const side of [-1, 1]) {
        const sidewalkX = side * (roadHalf + street.sidewalkWidth / 2);
        addPart(vertices, colors, [sidewalkX, 0, street.centerZ], [street.sidewalkWidth, .18, street.length], street.sidewalk);
        addPart(vertices, colors, [side * (roadHalf - .08), .08, street.centerZ], [.16, .2, street.length], street.curb);
        addTexturedQuad(textured, "sidewalk|default", [
          [sidewalkX - street.sidewalkWidth / 2, .188, streetStart, 0, 0],
          [sidewalkX - street.sidewalkWidth / 2, .188, streetEnd, 0, street.length / 2.5],
          [sidewalkX + street.sidewalkWidth / 2, .188, streetEnd, street.sidewalkWidth / 2.5, street.length / 2.5],
          [sidewalkX + street.sidewalkWidth / 2, .188, streetStart, street.sidewalkWidth / 2.5, 0]
        ]);
      }
      // Center lane band uses the lane variant; the crosswalk band stays centered on street.crosswalkAt.
      addTexturedQuad(textured, "asphalt|lane", [
        [-.4, .03, streetStart, 0, 0],
        [-.4, .03, streetEnd, 0, street.length / 8],
        [.4, .03, streetEnd, 1, street.length / 8],
        [.4, .03, streetStart, 1, 0]
      ]);
      const crosswalkDepth = 2.4;
      const crosswalkStart = street.crosswalkAt - crosswalkDepth / 2;
      addTexturedQuad(textured, "asphalt|crosswalk", [
        [-roadHalf, .04, crosswalkStart, 0, 0],
        [-roadHalf, .04, crosswalkStart + crosswalkDepth, 0, crosswalkDepth / 8],
        [roadHalf, .04, crosswalkStart + crosswalkDepth, street.width / 8, crosswalkDepth / 8],
        [roadHalf, .04, crosswalkStart, street.width / 8, 0]
      ]);
      for (const [x, y, z, scale, phase] of [
        [-24, 30, street.centerZ - 18, 3.4, .4],
        [18, 33, street.centerZ + 12, 4.1, 1.7],
        [-8, 36, street.centerZ + 34, 2.9, 3.1],
        [30, 28, street.centerZ - 40, 3.2, 4.6]
      ]) {
        addCloud(vertices, colors, [x, y, z], scale, phase);
      }

      const colliders = [];
      const streetIdentity = data.streetIdentity ?? null;
      const awningTint = getAwningTint(streetIdentity);
      for (const building of data.buildings) {
        addBuilding(vertices, colors, textured, building, data.homes || [], {
          awningTint,
          trimAccent: streetIdentity?.trimAccent
        });
        const [centerX, centerZ] = building.position;
        const [width, , depth] = building.size;
        const minX = centerX - width / 2, maxX = centerX + width / 2;
        const minZ = centerZ - depth / 2, maxZ = centerZ + depth / 2;
        const home = (data.homes || []).find(candidate => candidate.buildingId === building.id);
        if (!home) {
          colliders.push({ minX, maxX, minZ, maxZ });
        } else {
          const gapStart = home.doorCenterZ - home.doorwayWidth / 2;
          const gapEnd = home.doorCenterZ + home.doorwayWidth / 2;
          if (minZ < gapStart) colliders.push({ minX, maxX, minZ, maxZ: gapStart });
          if (gapEnd < maxZ) colliders.push({ minX, maxX, minZ: gapEnd, maxZ });
        }
      }
      const portals = data.portals || [];
      for (const portal of portals) addPortalFrame(vertices, colors, portal);

      const alley = getAlleyDressingElements(data.buildings, { homes: data.homes || [] });
      if (!alley.ok) {
        console.warn("Alley dressing skipped:", alley.errors[0]);
      } else {
        activeMotion = [0, 0];
        for (const element of alley.elements) {
          addPart(vertices, colors, element.position, element.size, element.color);
        }
        // The fence closes each alley mouth so the dressing stays decorative
        // and the player cannot walk through it into the building gap.
        for (const gap of alley.gaps) {
          colliders.push({
            minX: gap.xSign * ALLEY_MOUTH_X - .06,
            maxX: gap.xSign * ALLEY_MOUTH_X + .06,
            minZ: gap.zMin + .1,
            maxZ: gap.zMax - .1
          });
        }
      }

      const backdrop = data.backdrop
        ? getStreetBackdropElements(data.backdrop, {
            movementBounds: data.movementBounds,
            floorSize: floor,
            street,
            spawn: data.spawn?.position
          })
        : null;
      if (backdrop && !backdrop.ok) {
        console.warn("Street backdrop skipped:", backdrop.errors[0]);
      } else if (backdrop) {
        activeMotion = [0, 0];
        for (const element of backdrop.elements) addBackdropElement(vertices, colors, element);
      }

      const zoneVisuals = collectZoneVisualElements(data);
      if (!zoneVisuals.ok) console.warn("Zone/portal visuals skipped:", zoneVisuals.errors[0]);
      activeMotion = [0, 0];
      for (const element of zoneVisuals.elements) addZoneVisualElement(vertices, colors, element);

      const staticPeople = (data.people || []).filter(p => !p.patrol);
      const patrolPeople = (data.people || []).filter(p => p.patrol);
      for (const person of staticPeople) addPersonMesh(vertices, colors, person, { patrol: false });

      for (const animal of data.animals || []) {
        if (animal.type !== "dog") continue;
        addDog(vertices, colors, animal);
        const [x, , z] = animal.position;
        colliders.push({ minX: x - .42, maxX: x + .42, minZ: z - .78, maxZ: z + .78 });
      }
      const furnitureFootprints = {
        newsstand: [.72, .72],
        mailbox: [.42, .42],
        trash: [.48, .48],
        hydrant: [.42, .42],
        tree: [.36, .36],
        bench: [.3, .74]
      };
      for (const item of data.streetFurniture) {
        addStreetFurniture(vertices, colors, textured, item);
        const footprint = furnitureFootprints[item.type];
        if (footprint) {
          const [x, , z] = item.position;
          colliders.push({ minX: x - footprint[0], maxX: x + footprint[0], minZ: z - footprint[1], maxZ: z + footprint[1] });
        }
      }
      for (const manhole of data.streetDetails?.manholes ?? []) addManhole(vertices, colors, manhole);
      for (const grate of data.streetDetails?.drainGrates ?? []) addDrainGrate(vertices, colors, grate);
      addStreetBlades(vertices, colors, streetIdentity);
      addDriftingLeaves(vertices, colors, data.streetFurniture);
      const heroCarData = (data.cars || []).find(car => car.drivable === true) || null;
      let heroCollider = null;
      for (const car of data.cars) {
        if (heroCarData && car === heroCarData) continue;
        addCar(vertices, colors, car);
        const [x, , z] = car.position;
        colliders.push({ minX: x - 1.15, maxX: x + 1.15, minZ: z - 2.2, maxZ: z + 2.2 });
      }
      if (heroCarData) {
        const [x, , z] = heroCarData.position;
        heroCollider = { minX: x - 1.15, maxX: x + 1.15, minZ: z - 2.2, maxZ: z + 2.2 };
        colliders.push(heroCollider);
      }

      world.materials = createMaterialLayers(textured);
      const worldVertexCount = vertices.length / 3;
      world.colliders = colliders;
      world.movementBounds = data.movementBounds;
      world.newspaper = data.newspaper;
      world.dayNight = data.dayNight;
      world.clockPhase = ((data.dayNight?.startPhase ?? 0) % 1 + 1) % 1;
      world.clockHour = clockHourFromPhase(world.clockPhase);
      // Smoke emitters follow the actual cigarette tip; JSON entries keep the
      // puff tuning (count/radius/height/speed/color) synchronized with it.
      const smokerPeople = staticPeople.filter(person => person.smoker);
      const emitterTemplates = Array.isArray(data.smokeEmitters) ? data.smokeEmitters : [];
      world.smokeEmitters = smokerPeople.map((person, index) => ({
        ...(emitterTemplates[index] || {
          count: 7,
          radius: .24,
          height: 1.7,
          speed: .3,
          color: [177, 174, 164]
        }),
        origin: getPersonCigaretteTip(person)
      }));
      for (let index = smokerPeople.length; index < emitterTemplates.length; index++) {
        world.smokeEmitters.push({ ...emitterTemplates[index], origin: [...emitterTemplates[index].origin] });
      }
      world.stars = createStarField(data.starField);
      world.facades = createFacadeGeometry(data.buildings);
      const packed = packGeometry(vertices, colors, normals, activeAnimationData);
      const worldBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, worldBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STATIC_DRAW);
      if (!smokeBuffer) smokeBuffer = gl.createBuffer();

      world.patrolObstacles = buildPatrolObstacles(data);
      world.patrolPeople = createPatrolStates(patrolPeople, data);
      const patrol = buildPatrolBuffer(world.patrolPeople);
      world.patrolBuffer = patrol.buffer;
      world.patrolVertexCount = patrol.vertexCount;

      world.labels = createWorldLabels(data.buildings, data.homes || [], portals, [
        ...getZoneSignLabels(zoneVisuals.elements),
        ...getStreetBladeLabels(data)
      ]);
      world.exterior = {
        buffer: worldBuffer,
        vertexCount: worldVertexCount,
        colliders,
        labels: world.labels,
        movementBounds: world.movementBounds
      };
      world.portals = portals;
      world.transitioning = false;
      world.heroCar = heroCarData ? createHeroCar(heroCarData) : null;
      if (world.heroCar) world.heroCar.collider = heroCollider;
      world.cockpit = buildEntityBuffer(addCockpit);
      world.steeringWheel = buildEntityBuffer((vertices, colors) => addSteeringWheel(vertices, colors, 0));
      world.steeringWheelAngle = 0;
      world.driving = { active: false };
      world.storefrontHours = Array.isArray(data.storefrontHours?.storefronts) ? data.storefrontHours.storefronts : [];
      world.storefrontStates = {};
      world.storefrontSigns = [];
      world.lastStorefrontUpdate = -Infinity;
      for (const building of data.buildings) {
        const schedule = world.storefrontHours.find(entry => entry.storefrontId === building.id);
        if (!schedule) continue;
        const direction = building.side === "left" ? 1 : -1;
        const [centerX] = building.position;
        world.storefrontSigns.push({
          storefrontId: building.id,
          name: building.name,
          schedule,
          position: [centerX + direction * (building.size[0] / 2 + .35), 2.45, getStorefrontDoorZ(building, data.homes || [])]
        });
      }
      world.storefrontSignBuffer = gl.createBuffer();
      world.storefrontSignVertexCount = 0;
      world.streetLamps = (data.streetFurniture || [])
        .filter(item => item.type === "lamp")
        .map(item => ({ position: [...item.position] }));
      world.nightBuffer = gl.createBuffer();
      world.nightScratch = new Float32Array(6144);
      world.nightVertexCount = 0;
      world.backdropNight = (backdrop?.elements ?? [])
        .filter(element => ["marker-lamp", "window-speck", "horizon-glow", "water-sheen"].includes(element.type));
      world.inspectProps = [];
      const inspectDocument = data.inspectableProps;
      if (inspectDocument) {
        const inspectErrors = validatePropDocument(inspectDocument);
        if (inspectErrors.length) {
          console.warn("Inspectable props skipped:", inspectErrors[0]);
        } else {
          for (const propData of inspectDocument.props) {
            const mesh = buildEntityBuffer(addInspectProp);
            world.inspectProps.push({ prop: structuredClone(propData), buffer: mesh.buffer, vertexCount: mesh.vertexCount });
            const home = propData.home.position;
            const bounds = propData.inspect.bounds;
            colliders.push({
              minX: home.x - bounds.width / 2,
              maxX: home.x + bounds.width / 2,
              minZ: home.z - bounds.depth / 2,
              maxZ: home.z + bounds.depth / 2
            });
          }
        }
      }
      world.inspect = { active: false, propId: null, pitch: 0, yaw: 0, rawPitch: 0, rawYaw: 0, limits: null };
      world.homes = (data.homes || []).map(home => ({
        ...home,
        scene: buildInteriorGeometry(home.interior, home.doorwayWidth)
      }));
    },

    rebuildLabels(world) {
      const zoneVisuals = collectZoneVisualElements(world.data);
      world.labels = createWorldLabels(world.data.buildings, world.data.homes || [], world.data.portals || [], [
        ...getZoneSignLabels(zoneVisuals.elements),
        ...getStreetBladeLabels(world.data)
      ]);
      world.exterior.labels = world.labels;
    },

    disposeWorldResources(previousWorld, currentWorld) {
      const oldBuffers = [
        previousWorld.exterior.buffer,
        previousWorld.facades.buffer,
        previousWorld.stars.buffer,
        ...previousWorld.homes.map(home => home.scene.buffer)
      ];
      if (previousWorld.patrolBuffer) oldBuffers.push(previousWorld.patrolBuffer);
      if (previousWorld.materials) {
        for (const entry of previousWorld.materials.entries) oldBuffers.push(entry.buffer);
      }
      if (previousWorld.heroCar) oldBuffers.push(previousWorld.heroCar.buffer);
      if (previousWorld.cockpit) oldBuffers.push(previousWorld.cockpit.buffer);
      if (previousWorld.steeringWheel) oldBuffers.push(previousWorld.steeringWheel.buffer);
      if (previousWorld.storefrontSignBuffer) oldBuffers.push(previousWorld.storefrontSignBuffer);
      if (previousWorld.nightBuffer) oldBuffers.push(previousWorld.nightBuffer);
      if (previousWorld.inspectProps) {
        for (const entry of previousWorld.inspectProps) oldBuffers.push(entry.buffer);
      }
      const oldAttributes = new Set([
        currentWorld.position, currentWorld.normal, currentWorld.color, currentWorld.animation,
        currentWorld.facadePosition, currentWorld.facadeNormal, currentWorld.facadeUv, currentWorld.facadeTint,
        currentWorld.materialPosition, currentWorld.materialUv, currentWorld.materialTint, currentWorld.materialGlow,
        currentWorld.starPosition, currentWorld.starColor, currentWorld.starSize, currentWorld.starPhase
      ]);
      for (const attribute of oldAttributes) gl.disableVertexAttribArray(attribute);
      for (const buffer of oldBuffers) gl.deleteBuffer(buffer);
      gl.deleteTexture(previousWorld.facades.texture);
      if (previousWorld.materials) {
        for (const texture of previousWorld.materials.textures) gl.deleteTexture(texture);
      }
      if (skyBuffer) {
        gl.deleteBuffer(skyBuffer);
        skyBuffer = null;
      }
    },

    renderFrame(world, camera, time) {
      updateAdaptiveQuality(time);
      resizeCanvas();
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(world.program);
      updateLighting(world, time);
      renderSky(world);
      gl.useProgram(world.program);

      const direction = [
        Math.sin(camera.yaw) * Math.cos(camera.pitch),
        Math.sin(camera.pitch),
        -Math.cos(camera.yaw) * Math.cos(camera.pitch)
      ];
      const view = lookAt(camera.position, [
        camera.position[0] + direction[0],
        camera.position[1] + direction[1],
        camera.position[2] + direction[2]
      ], [0, 1, 0]);
      const speedRatio = world.driving?.active ? Math.min(1, Math.abs(world.driving.speed || 0) / 9) : 0;
      const projection = perspective(Math.PI / 3 + speedRatio * .07, canvas.width / canvas.height, .15, 180);
      const viewProjection = multiplyMatrices(projection, view);
      gl.uniformMatrix4fv(world.viewProjection, false, viewProjection);
      gl.uniform3fv(world.cameraPosition, camera.position);
      gl.bindBuffer(gl.ARRAY_BUFFER, world.activeScene.buffer);
      gl.enableVertexAttribArray(world.position);
      gl.vertexAttribPointer(world.position, 3, gl.FLOAT, false, 48, 0);
      gl.enableVertexAttribArray(world.normal);
      gl.vertexAttribPointer(world.normal, 3, gl.FLOAT, false, 48, 12);
      gl.enableVertexAttribArray(world.color);
      gl.vertexAttribPointer(world.color, 4, gl.FLOAT, false, 48, 24);
      gl.enableVertexAttribArray(world.animation);
      gl.vertexAttribPointer(world.animation, 2, gl.FLOAT, false, 48, 40);
      gl.uniform1f(world.time, time / 1000);
      gl.uniform3f(world.entityOffset, 0, 0, 0);
      gl.uniform1f(world.entityYaw, 0);
      gl.uniform1f(world.walkAmount, 0);
      gl.drawArrays(gl.TRIANGLES, 0, world.activeScene.vertexCount);

      if (world.mode === "exterior") {
        updateStorefrontSigns(world, time);
        renderStorefrontSigns(world);
        renderInspectProps(world);
        renderHeroCar(world);
        renderCockpit(world);
        renderInspectView(world, viewProjection, camera);
        renderMaterials(world, viewProjection, camera);
        renderFacades(world, viewProjection, camera);
        renderNightLights(world, viewProjection, camera);
        if (world.nightAmount > .7) renderStars(world, time / 1000, viewProjection);
        renderSmoke(world, time / 1000);
        renderPatrol(world, viewProjection, camera, time / 1000);
      }
      updateWorldLabels(world, camera, viewProjection);
    }
  };
}
