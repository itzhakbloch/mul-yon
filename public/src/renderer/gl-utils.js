import {
  facadeFragmentShaderSource,
  facadeVertexShaderSource,
  fragmentShaderSource,
  inspectFragmentShaderSource,
  inspectVertexShaderSource,
  materialFragmentShaderSource,
  materialVertexShaderSource,
  nightFragmentShaderSource,
  nightVertexShaderSource,
  skyFragmentShaderSource,
  skyVertexShaderSource,
  starFragmentShaderSource,
  starVertexShaderSource,
  vertexShaderSource
} from "./shaders.js";

export function normalizeVector(vector) {
  const length = Math.hypot(vector[0], vector[1], vector[2]) || 1;
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

export function perspective(fieldOfView, aspect, near, far) {
  const f = 1 / Math.tan(fieldOfView / 2);
  const range = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (near + far) * range, -1,
    0, 0, near * far * 2 * range, 0
  ]);
}

export function lookAt(eye, target, up) {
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

export function multiplyMatrices(a, b) {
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

export function composeModelMatrix(position, yaw, pitch, pivotY = 0) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cx = Math.cos(pitch), sx = Math.sin(pitch);
  return new Float32Array([
    cy, 0, -sy, 0,
    sy * sx, cx, cy * sx, 0,
    sy * cx, -sx, cy * cx, 0,
    position[0] + pivotY * sy * sx, position[1] + pivotY * cx, position[2] + pivotY * cy * sx, 1
  ]);
}

export function createMeshBuilder() {
  return {
    vertices: [],
    colors: [],
    normals: [],
    animationData: [],
    motion: [0, 0]
  };
}

export function packGeometry(vertices, colors, normals, animationData = []) {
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

export function buildEntityVertices(build) {
  const mesh = createMeshBuilder();
  build(mesh);
  return mesh;
}

export function buildEntityBuffer(gl, build) {
  const { vertices, colors, normals } = buildEntityVertices(build);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, packGeometry(vertices, colors, normals), gl.STATIC_DRAW);
  return { buffer, vertexCount: vertices.length / 3 };
}

export function compileShader(gl, type, source) {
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

export function createProgram(gl, vertexSource = vertexShaderSource, fragmentSource = fragmentShaderSource) {
  const program = gl.createProgram();
  gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || "Unable to link the WebGL program.");
  }
  return program;
}

export function createWorldPrograms(gl, name) {
  const program = createProgram(gl);
  const facadeProgram = createProgram(gl, facadeVertexShaderSource, facadeFragmentShaderSource);
  const materialProgram = createProgram(gl, materialVertexShaderSource, materialFragmentShaderSource);
  const starProgram = createProgram(gl, starVertexShaderSource, starFragmentShaderSource);
  const skyProgram = createProgram(gl, skyVertexShaderSource, skyFragmentShaderSource);
  const inspectProgram = createProgram(gl, inspectVertexShaderSource, inspectFragmentShaderSource);
  const nightProgram = createProgram(gl, nightVertexShaderSource, nightFragmentShaderSource);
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
}

export function createBrickTexture(gl) {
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

export function uploadCanvasTexture(gl, sourceCanvas) {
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

export function createMaterialLayers(gl, textureRegistry, layers) {
  const textures = [];
  const entries = [];
  for (const [identity, vertices] of layers) {
    if (!vertices.length) continue;
    const [key, variant] = identity.split("|");
    const source = textureRegistry.get(key, { variant });
    const texture = uploadCanvasTexture(gl, source.canvas);
    textures.push(texture);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    entries.push({ texture, buffer, vertexCount: vertices.length / 9 });
  }
  return { entries, textures };
}
