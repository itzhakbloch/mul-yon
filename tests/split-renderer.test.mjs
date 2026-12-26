import test from 'node:test';
import assert from 'node:assert/strict';

import * as shaders from '../public/src/renderer/shaders.js';
import {
  normalizeVector,
  perspective,
  lookAt,
  multiplyMatrices,
  composeModelMatrix,
  createMeshBuilder,
  buildEntityVertices,
  packGeometry
} from '../public/src/renderer/gl-utils.js';
import * as dynamicActors from '../public/src/renderer/dynamic-actors.js';
import {
  clampLabelScreenX,
  getStaticGroundY,
  getStreetSurfaceHeight,
  getPersonAnatomy,
  getPersonCigarettePose,
  getPersonCigaretteTip
} from '../public/worlds/packages/brooklyn-1984/src/data/street-geometry.js';
import { updateLighting, renderNightLights } from '../public/src/renderer/lighting-pass.js';
import * as geometryBuilders from '../public/src/renderer/geometry-builders.js';
import {
  addPart,
  addBackdropElement
} from '../public/src/renderer/geometry-builders.js';
import {
  SIDEWALK_TOP,
  ASPHALT_TOP,
  MANHOLE_TOP,
  DRAIN_GRATE_TOP,
  getStorefrontDoorZ,
  getStorefrontDisplayPanels
} from '../public/worlds/packages/brooklyn-1984/src/data/street-geometry.js';
import { ROAD_GLOW_Y, getNightLighting } from '../public/worlds/packages/brooklyn-1984/src/data/night-lighting.js';
import * as streetGeometry from '../public/worlds/packages/brooklyn-1984/src/data/street-geometry.js';
import { patrolYawForMovement } from '../public/worlds/packages/brooklyn-1984/src/data/patrol.js';

function isBalanced(source, open, close) {
  let depth = 0;
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === open) depth += 1;
    else if (source[i] === close) depth -= 1;
    if (depth < 0) return false;
  }
  return depth === 0;
}

function makeFakeGl() {
  const calls = [];
  const state = {
    depthMask: true,
    depthFunc: 'LESS',
    enabled: new Set()
  };
  const gl = {
    ARRAY_BUFFER: 1,
    DYNAMIC_DRAW: 2,
    TRIANGLES: 3,
    FLOAT: 4,
    CULL_FACE: 'CULL_FACE',
    BLEND: 'BLEND',
    POLYGON_OFFSET_FILL: 'POLYGON_OFFSET_FILL',
    SRC_ALPHA: 'SRC_ALPHA',
    ONE: 'ONE',
    LEQUAL: 'LEQUAL',
    LESS: 'LESS',
    useProgram: p => calls.push(['useProgram', p]),
    uniformMatrix4fv: () => {},
    uniform3fv: () => {},
    uniform3f: (location, x, y, z) => calls.push(['uniform3f', location, x, y, z]),
    uniform1f: (location, value) => calls.push(['uniform1f', location, value]),
    bindBuffer: () => {},
    bufferData: () => calls.push(['bufferData']),
    enableVertexAttribArray: () => {},
    disableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    disable: cap => { state.enabled.delete(cap); calls.push(['disable', cap]); },
    enable: cap => { state.enabled.add(cap); calls.push(['enable', cap]); },
    depthFunc: fn => { state.depthFunc = fn; calls.push(['depthFunc', fn]); },
    depthMask: flag => { state.depthMask = flag; calls.push(['depthMask', flag]); },
    polygonOffset: () => {},
    blendFunc: () => {},
    drawArrays: (mode, start, count) => calls.push(['drawArrays', count])
  };
  return { gl, calls, state };
}

test('shaders.js exports all 7 valid GLSL pairs with balanced braces/parens and night radial falloff', () => {
  const pairs = [
    ['vertexShaderSource', 'fragmentShaderSource'],
    ['facadeVertexShaderSource', 'facadeFragmentShaderSource'],
    ['materialVertexShaderSource', 'materialFragmentShaderSource'],
    ['skyVertexShaderSource', 'skyFragmentShaderSource'],
    ['inspectVertexShaderSource', 'inspectFragmentShaderSource'],
    ['nightVertexShaderSource', 'nightFragmentShaderSource'],
    ['starVertexShaderSource', 'starFragmentShaderSource']
  ];
  for (const [vsKey, fsKey] of pairs) {
    for (const key of [vsKey, fsKey]) {
      const src = shaders[key];
      assert.equal(typeof src, 'string', `${key} must be a string`);
      assert.ok(src.trim().length > 40, `${key} must be non-empty`);
      assert.ok(src.includes('void main()'), `${key} must define void main()`);
      assert.ok(isBalanced(src, '{', '}'), `${key} braces unbalanced`);
      assert.ok(isBalanced(src, '(', ')'), `${key} parens unbalanced`);
    }
  }
  assert.ok(shaders.nightFragmentShaderSource.includes('smoothstep'), 'night shader must keep smoothstep radial falloff');
  assert.ok(shaders.nightFragmentShaderSource.includes('distance(v_uv, vec2(0.5))'), 'night shader must keep UV radial distance');
});

test('gl-utils.js matrix/vector math and mesh packing invariants hold with zero NaNs', () => {
  assert.deepEqual(normalizeVector([0, 0, 0]), [0, 0, 0]);
  const n = normalizeVector([3, 4, 0]);
  assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-6);

  const p = perspective(Math.PI / 3, 16 / 9, 0.15, 180);
  const v = lookAt([0, 1.65, 10], [0, 1.65, 0], [0, 1, 0]);
  const id = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const model = composeModelMatrix([1, 2, 3], 0.5, -0.2, -0.24);
  for (const mat of [p, v, model, multiplyMatrices(p, v)]) {
    assert.equal(mat.length, 16);
    assert.ok(mat.every(Number.isFinite));
  }
  assert.deepEqual(Array.from(multiplyMatrices(id, model)), Array.from(model));
  assert.deepEqual(Array.from(multiplyMatrices(model, id)), Array.from(model));

  // Mesh builder & 12-float vertex stride packing
  const built = buildEntityVertices(mesh => addPart(mesh, [0, 0, 0], [1, 1, 1], [128, 64, 255]));
  const vertexCount = built.vertices.length / 3;
  assert.equal(vertexCount, 36);
  const packed = packGeometry(built.vertices, built.colors, built.normals, built.animationData);
  assert.equal(packed.length, vertexCount * 12);
  assert.ok(packed.every(Number.isFinite));
  assert.equal(createMeshBuilder().vertices.length, 0);
});

test('dynamic-actors.js pure helpers clamp mobile labels and preserve grounding invariants', () => {
  assert.equal(clampLabelScreenX(-50, 100, 390, 4), 54);
  assert.equal(clampLabelScreenX(500, 100, 390, 4), 336);
  assert.equal(clampLabelScreenX(195, 100, 390, 4), 195);
  // Wide label larger than narrow viewport still yields finite value
  assert.ok(Number.isFinite(clampLabelScreenX(10, 500, 390, 4)));

  assert.equal(getStaticGroundY([0, 0, 0]), SIDEWALK_TOP);
  assert.equal(getStaticGroundY([0, 1.5, 0]), 1.5);

  const street = { width: 11 };
  const center = getStreetSurfaceHeight(0, street);
  const mid = getStreetSurfaceHeight(5.25, street);
  const walk = getStreetSurfaceHeight(6.0, street);
  assert.equal(center, ASPHALT_TOP);
  assert.equal(walk, SIDEWALK_TOP);
  assert.ok(mid >= ASPHALT_TOP && mid <= SIDEWALK_TOP);

  const person = { position: [5.45, 0, 1], height: 1.78, smoker: true };
  const anatomy = getPersonAnatomy(person);
  assert.equal(anatomy.shoeBottom, SIDEWALK_TOP);
  assert.ok(anatomy.headY > anatomy.torsoCenterY && anatomy.torsoCenterY > anatomy.legHeight);
  const cigPose = getPersonCigarettePose(person);
  const cigTip = getPersonCigaretteTip(person);
  assert.deepEqual(cigTip, cigPose.tip);
  assert.ok([...cigPose.hand, ...cigPose.grip, ...cigPose.tip].every(Number.isFinite));
});

test('renderPatrol faces WebGL1 walkers along their travel velocity (dot > 0)', () => {
  const { gl, calls } = makeFakeGl();
  const world = {
    patrolBuffer: {},
    patrolVertexCount: 3,
    program: 'prog',
    viewProjection: 'u_viewProjection',
    cameraPosition: 'u_cameraPosition',
    lightDirection: 'u_lightDirection',
    fogColor: 'u_fogColor',
    daylight: 'u_daylight',
    night: 'u_night',
    time: 'u_time',
    position: 'a_position',
    normal: 'a_normal',
    color: 'a_color',
    animation: 'a_animation',
    entityOffset: 'u_entityOffset',
    entityYaw: 'u_entityYaw',
    walkAmount: 'u_walkAmount',
    currentLightDirection: [0, 1, 0],
    currentFogColor: [0, 0, 0],
    currentDaylight: 1,
    nightAmount: 0,
    data: { street: { width: 11 } }
  };
  const camera = { position: [0, 1.65, 100] };

  for (const direction of [-1, 1]) {
    calls.length = 0;
    world.patrolPeople = [{
      id: `patrol-${direction}`,
      currentX: 5.5,
      currentZ: 0,
      direction,
      yaw: patrolYawForMovement(0, direction),
      walkIntensity: 1,
      vertexOffset: 0,
      vertexCount: 3
    }];
    dynamicActors.renderPatrol(gl, world, new Float32Array(16), camera, 0);
    const yawCall = calls.find(call => call[0] === 'uniform1f' && call[1] === 'u_entityYaw');
    assert.ok(yawCall, `entity yaw must be uploaded for direction ${direction}`);
    const yaw = yawCall[2];
    // The procedural person's face is local +Z, rotated by the shader's yaw.
    const facing = [Math.sin(yaw), Math.cos(yaw)];
    const velocity = [0, direction];
    const dot = facing[0] * velocity[0] + facing[1] * velocity[1];
    assert.ok(dot > 0, `direction ${direction}: facing dot velocity = ${dot}`);
  }
});

test('lighting-pass.js updates DAY/DUSK/NIGHT accurately and restores WebGL state in renderNightLights', () => {
  assert.equal(ROAD_GLOW_Y, 0.052);
  const dayL = getNightLighting(0);
  const duskL = getNightLighting(0.5);
  const nightL = getNightLighting(1);
  assert.equal(dayL.lights, 0);
  assert.ok(duskL.lights > dayL.lights && nightL.lights > duskL.lights);
  assert.equal(nightL.lights, 1);

  const { gl, calls, state } = makeFakeGl();
  const shell = { style: { background: '' } };
  const timeOfDayLabel = { textContent: '' };
  const ctx = { gl, shell, timeOfDayLabel };

  const makeWorld = (startPhase) => ({
    dayNight: { durationSeconds: 90, startPhase },
    lastSkyUpdate: -Infinity,
    lightDirection: 'u_light',
    fogColor: 'u_fog',
    daylight: 'u_day',
    night: 'u_night',
    nightBuffer: {},
    nightScratch: new Float32Array(2048),
    nightProgram: 'nightProg',
    nightViewProjection: 'u_vp',
    nightCameraPosition: 'u_cam',
    nightPosition: 0,
    nightColor: 1,
    nightUv: 2,
    streetLamps: [{ position: [-5.9, 0, 8] }],
    heroCar: { position: [-4.25, 0, 8], yaw: 0 },
    backdropNight: [{ type: 'marker-lamp', position: [0, 1.25, -48], size: [0.3, 0.3, 0.3], color: [140, 176, 198] }]
  });

  const dayWorld = makeWorld(0.0);
  updateLighting(ctx, dayWorld, 0);
  assert.equal(timeOfDayLabel.textContent, 'DAY');
  assert.equal(dayWorld.nightAmount, 0);
  assert.ok(dayWorld.currentFogColor.every(Number.isFinite));

  const duskWorld = makeWorld(0.266);
  updateLighting(ctx, duskWorld, 0);
  assert.equal(timeOfDayLabel.textContent, 'DUSK');

  const nightWorld = makeWorld(0.5);
  updateLighting(ctx, nightWorld, 0);
  assert.equal(timeOfDayLabel.textContent, 'NIGHT');
  assert.equal(nightWorld.nightAmount, 1);

  // Night pass skips draw during day
  calls.length = 0;
  renderNightLights(gl, dayWorld, new Float32Array(16), { position: [0, 1.65, 10] });
  assert.equal(dayWorld.nightVertexCount, 0);
  assert.equal(calls.filter(c => c[0] === 'drawArrays').length, 0);

  // Night pass draws at peak night and explicitly restores WebGL state
  calls.length = 0;
  renderNightLights(gl, nightWorld, new Float32Array(16), { position: [0, 1.65, 10] });
  assert.ok(nightWorld.nightVertexCount > 0);
  assert.ok(calls.some(c => c[0] === 'drawArrays' && c[1] > 0));
  assert.equal(state.depthMask, true, 'depthMask must be restored true');
  assert.equal(state.depthFunc, 'LESS', 'depthFunc must be restored to LESS');
  assert.equal(state.enabled.has('BLEND'), false, 'BLEND must be disabled after night pass');
  assert.equal(state.enabled.has('POLYGON_OFFSET_FILL'), false, 'POLYGON_OFFSET_FILL must be disabled after night pass');
});

test('geometry-builders.js skips night-only backdrop elements and preserves storefront helpers', () => {
  const mesh = createMeshBuilder();
  for (const type of ['marker-lamp', 'window-speck', 'horizon-glow', 'water-sheen']) {
    addBackdropElement(mesh, { type, position: [0, 0, -50], size: [30, 20, 0.01], color: [66, 92, 118] });
  }
  assert.equal(mesh.vertices.length, 0, 'night-only backdrop elements must emit zero static solid vertices');

  addBackdropElement(mesh, { type: 'block', position: [0, 0, -60], size: [6, 10, 4], color: [50, 60, 70] });
  assert.ok(mesh.vertices.length > 0, 'solid backdrop blocks must emit geometry');

  const building = { id: 'marina-diner', type: 'diner', position: [9.5, 5], size: [6, 11, 10] };
  const homes = [{ buildingId: 'marina-diner', doorCenterZ: 1.9, doorwayWidth: 1.45 }];
  assert.equal(getStorefrontDoorZ(building, homes), 1.9);
  const panels = getStorefrontDisplayPanels(building, homes);
  assert.ok(Array.isArray(panels));
  for (const p of panels) {
    assert.ok(Number.isFinite(p.centerZ) && p.span > 0);
  }
});

test('street-geometry.js exports all 12 canonical pure contracts and legacy renderer modules re-export them identically', () => {
  const expectedNumbers = { SIDEWALK_TOP, ASPHALT_TOP, MANHOLE_TOP, DRAIN_GRATE_TOP };
  for (const [key, val] of Object.entries(expectedNumbers)) {
    assert.equal(streetGeometry[key], val, `${key} canonical export mismatch`);
    assert.equal(geometryBuilders[key], val, `${key} geometry-builders re-export mismatch`);
  }
  const geometryFunctions = ['getStorefrontDoorZ', 'getStorefrontDisplayPanels'];
  for (const fnName of geometryFunctions) {
    assert.equal(typeof streetGeometry[fnName], 'function', `${fnName} must be exported as a function`);
    assert.equal(geometryBuilders[fnName], streetGeometry[fnName], `${fnName} geometry-builders re-export mismatch`);
  }
  const actorFunctions = [
    'getStaticGroundY',
    'getStreetSurfaceHeight',
    'getPersonAnatomy',
    'getPersonCigarettePose',
    'getPersonCigaretteTip',
    'clampLabelScreenX'
  ];
  for (const fnName of actorFunctions) {
    assert.equal(typeof streetGeometry[fnName], 'function', `${fnName} must be exported as a function`);
    assert.equal(dynamicActors[fnName], streetGeometry[fnName], `${fnName} dynamic-actors re-export mismatch`);
  }
});
