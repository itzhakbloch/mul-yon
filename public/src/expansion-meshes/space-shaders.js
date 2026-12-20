// Pure GLSL ES 1.00 shader source strings for the space renderer.
// No DOM or WebGL context: world-renderer.js compiles these once wired.

export const SPACE_SHADER_VERSION = 1;

export const ATMOSPHERE_LIMB_VERTEX = `
attribute vec3 aPosition;
attribute vec3 aNormal;
uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uModel;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;
void main() {
  vec4 worldPosition = uModel * vec4(aPosition, 1.0);
  vWorldPosition = worldPosition.xyz;
  vWorldNormal = normalize(mat3(uModel) * aNormal);
  gl_Position = uProjection * uView * worldPosition;
}
`;

export const ATMOSPHERE_LIMB_FRAGMENT = `
precision mediump float;
uniform vec3 uAtmosphereColor;
uniform vec3 uSunDirection;
uniform float uIntensity;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;
void main() {
  vec3 viewDirection = normalize(-vWorldPosition);
  float fresnel = pow(1.0 - abs(dot(viewDirection, normalize(vWorldNormal))), 3.0);
  float sun = clamp(dot(normalize(vWorldNormal), normalize(uSunDirection)), 0.0, 1.0);
  gl_FragColor = vec4(uAtmosphereColor, fresnel * sun * clamp(uIntensity, 0.0, 1.0));
}
`;

export const STAR_TWINKLE_VERTEX = `
attribute vec3 aPosition;
attribute vec3 aColor;
attribute float aSize;
attribute float aPhase;
uniform mat4 uProjection;
uniform mat4 uView;
uniform float uTime;
uniform float uPixelRatio;
varying vec3 vColor;
varying float vTwinkle;
void main() {
  vColor = aColor;
  vTwinkle = 0.6 + 0.4 * sin(uTime * 1.7 + aPhase);
  gl_PointSize = max(1.0, aSize * uPixelRatio * vTwinkle);
  gl_Position = uProjection * uView * vec4(aPosition, 1.0);
}
`;

export const STAR_TWINKLE_FRAGMENT = `
precision mediump float;
varying vec3 vColor;
varying float vTwinkle;
void main() {
  vec2 centered = gl_PointCoord - vec2(0.5);
  float falloff = smoothstep(0.5, 0.0, length(centered));
  gl_FragColor = vec4(vColor * vTwinkle, falloff);
}
`;

export const WARP_STREAK_VERTEX = `
attribute vec3 aPosition;
attribute vec2 aUv;
attribute float aSpeed;
uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uModel;
uniform float uTime;
varying vec2 vUv;
varying float vFade;
void main() {
  vec3 displaced = aPosition;
  displaced.z += fract(uTime * aSpeed) * 20.0;
  vUv = aUv;
  vFade = 1.0 - abs(aUv.x - 0.5) * 2.0;
  gl_Position = uProjection * uView * uModel * vec4(displaced, 1.0);
}
`;

export const WARP_STREAK_FRAGMENT = `
precision mediump float;
uniform vec3 uWarpColor;
uniform float uIntensity;
varying vec2 vUv;
varying float vFade;
void main() {
  float edge = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
  float tail = smoothstep(0.0, 1.0, vUv.y);
  gl_FragColor = vec4(uWarpColor, edge * tail * vFade * clamp(uIntensity, 0.0, 1.0));
}
`;

export const LANDING_CHEVRON_VERTEX = `
attribute vec3 aPosition;
attribute vec2 aUv;
uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uModel;
varying vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = uProjection * uView * uModel * vec4(aPosition, 1.0);
}
`;

export const LANDING_CHEVRON_FRAGMENT = `
precision mediump float;
uniform vec3 uChevronColor;
uniform float uTime;
uniform float uPulse;
varying vec2 vUv;
void main() {
  float bar = step(abs(vUv.y - 0.5), 0.08);
  float chevron = bar * step(0.15, vUv.x);
  float pulse = 0.5 + 0.5 * sin(uTime * 3.0);
  float alpha = chevron * mix(0.5, 1.0, pulse) * clamp(uPulse, 0.0, 1.0);
  gl_FragColor = vec4(uChevronColor, alpha);
}
`;

export const SPACE_SHADER_SOURCES = Object.freeze({
  atmosphereLimbVertex: ATMOSPHERE_LIMB_VERTEX,
  atmosphereLimbFragment: ATMOSPHERE_LIMB_FRAGMENT,
  starTwinkleVertex: STAR_TWINKLE_VERTEX,
  starTwinkleFragment: STAR_TWINKLE_FRAGMENT,
  warpStreakVertex: WARP_STREAK_VERTEX,
  warpStreakFragment: WARP_STREAK_FRAGMENT,
  landingChevronVertex: LANDING_CHEVRON_VERTEX,
  landingChevronFragment: LANDING_CHEVRON_FRAGMENT
});

/** Textual sanity check only: balanced delimiters, a main entry, real statements. */
export function validateSpaceShaderSource(source) {
  const errors = [];
  if (typeof source !== "string" || source.trim().length === 0) {
    return { ok: false, errors: ["shader: empty source"] };
  }
  if (!source.includes("void main")) errors.push("shader: missing void main");
  if (source.includes("${")) errors.push("shader: unresolved template interpolation");
  if (/<script/i.test(source)) errors.push("shader: HTML is not allowed");
  if (/#include/.test(source)) errors.push("shader: external includes are not allowed");
  const stripped = source.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const openBraces = (stripped.match(/\{/g) ?? []).length;
  const closeBraces = (stripped.match(/\}/g) ?? []).length;
  const openParens = (stripped.match(/\(/g) ?? []).length;
  const closeParens = (stripped.match(/\)/g) ?? []).length;
  if (openBraces !== closeBraces) errors.push(`shader: unbalanced braces (${openBraces} vs ${closeBraces})`);
  if (openParens !== closeParens) errors.push(`shader: unbalanced parentheses (${openParens} vs ${closeParens})`);
  if ((stripped.match(/;/g) ?? []).length === 0) errors.push("shader: no statements");
  if (openBraces === 0) errors.push("shader: no blocks");
  return { ok: errors.length === 0, errors };
}

export function describeSpaceShader(name) {
  const source = SPACE_SHADER_SOURCES[name];
  if (typeof source !== "string") return `Unknown space shader "${name}".`;
  return `Space shader ${name} · ${source.trim().split("\n").length} lines · ${source.length} chars.`;
}
