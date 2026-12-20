// Pure GLSL ES 1.00 shader source strings for the underwater renderer.
// No DOM, no WebGL context, no compilation here: world-renderer.js uploads
// and compiles these strings once wired. Tests only check textual integrity.

export const UNDERWATER_SHADER_VERSION = 1;

export const UNDERWATER_FOG_VERTEX = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aUv;
uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uModel;
varying vec3 vWorldPosition;
varying vec3 vNormal;
varying vec2 vUv;
void main() {
  vec4 worldPosition = uModel * vec4(aPosition, 1.0);
  vWorldPosition = worldPosition.xyz;
  vNormal = normalize(mat3(uModel) * aNormal);
  vUv = aUv;
  gl_Position = uProjection * uView * worldPosition;
}
`;

export const UNDERWATER_FOG_FRAGMENT = `
precision mediump float;
uniform vec3 uWaterColor;
uniform vec3 uSunColor;
uniform float uFogDensity;
uniform float uLightLevel;
uniform float uCausticIntensity;
varying vec3 vWorldPosition;
varying vec3 vNormal;
varying vec2 vUv;
void main() {
  float depth = max(0.0, -vWorldPosition.y);
  float absorption = 1.0 - exp(-uFogDensity * depth);
  float facing = clamp(dot(normalize(vNormal), vec3(0.0, 1.0, 0.0)) * 0.5 + 0.5, 0.0, 1.0);
  vec3 ambient = mix(uWaterColor * 0.30, uSunColor, clamp(uLightLevel, 0.0, 1.0) * (1.0 - absorption) * facing);
  vec3 caustic = uWaterColor * uCausticIntensity * 0.08 * sin(vUv.x * 40.0) * sin(vUv.y * 40.0);
  vec3 color = mix(ambient, uWaterColor, absorption) + caustic;
  gl_FragColor = vec4(color, 1.0);
}
`;

export const FLORA_SWAY_VERTEX = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aUv;
attribute float aSwayWeight;
uniform mat4 uProjection;
uniform mat4 uView;
uniform mat4 uModel;
uniform float uTime;
uniform float uSwayPhase;
uniform float uSwayAmplitude;
uniform float uSwaySpeed;
varying vec2 vUv;
varying vec3 vNormal;
varying float vSway;
void main() {
  float phase = uTime * uSwaySpeed + uSwayPhase;
  float bend = sin(phase + aUv.y * 3.14159265) * uSwayAmplitude * aSwayWeight;
  vec3 displaced = aPosition + vec3(bend, 0.0, bend * 0.35);
  vUv = aUv;
  vNormal = aNormal;
  vSway = aSwayWeight;
  gl_Position = uProjection * uView * uModel * vec4(displaced, 1.0);
}
`;

export const FLORA_SWAY_FRAGMENT = `
precision mediump float;
uniform vec3 uFloraColor;
uniform float uGlow;
varying vec2 vUv;
varying vec3 vNormal;
varying float vSway;
void main() {
  float tipGlow = smoothstep(0.4, 1.0, vSway) * uGlow;
  vec3 color = uFloraColor + vec3(0.1, 0.5, 0.4) * tipGlow;
  gl_FragColor = vec4(color, 1.0);
}
`;

export const CAUSTIC_OVERLAY_VERTEX = `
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

export const CAUSTIC_OVERLAY_FRAGMENT = `
precision mediump float;
uniform float uTime;
uniform vec3 uCausticColor;
uniform float uCausticIntensity;
varying vec2 vUv;
void main() {
  vec2 uv = vUv * 12.0;
  float a = sin(uv.x + uTime) * sin(uv.y * 0.8 - uTime * 0.7);
  float b = sin(uv.y * 1.3 + uTime * 0.5) * sin(uv.x * 0.9 - uTime * 0.4);
  float pattern = smoothstep(0.55, 1.0, abs(a + b));
  float alpha = pattern * clamp(uCausticIntensity, 0.0, 1.0) * 0.35;
  gl_FragColor = vec4(uCausticColor, alpha);
}
`;

export const SONAR_SWEEP_VERTEX = `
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

export const SONAR_SWEEP_FRAGMENT = `
precision mediump float;
uniform float uSweepRadius;
uniform float uMaxRadius;
uniform vec2 uOrigin;
uniform vec3 uSonarColor;
varying vec2 vUv;
void main() {
  vec2 delta = vUv - uOrigin;
  float distanceFromOrigin = length(delta);
  float ring = smoothstep(0.04, 0.0, abs(distanceFromOrigin - uSweepRadius));
  float falloff = 1.0 - clamp(distanceFromOrigin / max(uMaxRadius, 0.001), 0.0, 1.0);
  float angle = atan(delta.y, delta.x);
  float sweep = smoothstep(-0.8, 0.8, sin(angle - uSweepRadius));
  float alpha = ring * falloff * 0.9 + sweep * falloff * 0.12;
  gl_FragColor = vec4(uSonarColor, alpha);
}
`;

export const UNDERWATER_SHADER_SOURCES = Object.freeze({
  underwaterFogVertex: UNDERWATER_FOG_VERTEX,
  underwaterFogFragment: UNDERWATER_FOG_FRAGMENT,
  floraSwayVertex: FLORA_SWAY_VERTEX,
  floraSwayFragment: FLORA_SWAY_FRAGMENT,
  causticOverlayVertex: CAUSTIC_OVERLAY_VERTEX,
  causticOverlayFragment: CAUSTIC_OVERLAY_FRAGMENT,
  sonarSweepVertex: SONAR_SWEEP_VERTEX,
  sonarSweepFragment: SONAR_SWEEP_FRAGMENT
});

/** Textual sanity check only: balanced delimiters, a main entry, real statements. */
export function validateShaderSource(source) {
  const errors = [];
  if (typeof source !== "string" || source.trim().length === 0) {
    return { ok: false, errors: ["shader: empty source"] };
  }
  if (!source.includes("void main")) errors.push("shader: missing void main");
  if (source.includes("${")) errors.push("shader: unresolved template interpolation");
  if (/<script/i.test(source)) errors.push("shader: HTML is not allowed");
  if (/#include/.test(source)) errors.push("shader: external includes are not allowed");
  const stripped = source.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const counts = {
    "{": (stripped.match(/\{/g) ?? []).length,
    "}": (stripped.match(/\}/g) ?? []).length,
    "(": (stripped.match(/\(/g) ?? []).length,
    ")": (stripped.match(/\)/g) ?? []).length
  };
  if (counts["{"] !== counts["}"]) errors.push(`shader: unbalanced braces (${counts["{"]} vs ${counts["}"]})`);
  if (counts["("] !== counts[")"]) errors.push(`shader: unbalanced parentheses (${counts["("]} vs ${counts[")"]})`);
  if ((stripped.match(/;/g) ?? []).length === 0) errors.push("shader: no statements");
  if (counts["{"] === 0) errors.push("shader: no blocks");
  return { ok: errors.length === 0, errors };
}

export function describeShader(name) {
  const source = UNDERWATER_SHADER_SOURCES[name];
  if (typeof source !== "string") return `Unknown underwater shader "${name}".`;
  const lines = source.trim().split("\n").length;
  return `Underwater shader ${name} · ${lines} lines · ${source.length} chars.`;
}
