// GLSL shader sources for Mul-Yon's WebGL 1 world renderer.

export const vertexShaderSource = `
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

export const fragmentShaderSource = `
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

export const facadeVertexShaderSource = `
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

export const facadeFragmentShaderSource = `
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

export const materialVertexShaderSource = `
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

export const materialFragmentShaderSource = `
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

export const skyVertexShaderSource = `
  attribute vec2 a_position;
  varying float v_height;
  void main() {
    v_height = a_position.y * 0.5 + 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

export const skyFragmentShaderSource = `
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

export const inspectVertexShaderSource = `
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

export const inspectFragmentShaderSource = `
  precision mediump float;
  varying vec4 v_color;
  varying float v_light;
  void main() {
    gl_FragColor = vec4(v_color.rgb * v_light, v_color.a);
  }
`;

// Additive pass for dynamic night lights (lamp pools/halos, car lights).
export const nightVertexShaderSource = `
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

export const nightFragmentShaderSource = `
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

export const starVertexShaderSource = `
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

export const starFragmentShaderSource = `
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
