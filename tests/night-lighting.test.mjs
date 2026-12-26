import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ASPHALT_TOP, SIDEWALK_TOP } from "../public/worlds/packages/brooklyn-1984/src/data/street-geometry.js";
import {
  LAMP_HEAD_HEIGHT,
  LAMP_POOL_Y,
  MAX_NIGHT_LAMPS,
  ROAD_GLOW_Y,
  getHeroCarLightElements,
  getLampHeadPosition,
  getNightAmount,
  getNightLampElements,
  getNightLighting,
  transformCarLocalPoint
} from "../public/worlds/packages/brooklyn-1984/src/data/night-lighting.js";

const worlds = [
  "../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json",
  "../public/worlds/era/1980s/nyc/brooklyn/greenpoint.json"
].map(path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")));

const hero = { position: [3, 0, -5], yaw: Math.PI / 2 };
const fullNight = getNightLighting(1);
const day = getNightLighting(0);

function shaderCarPoint(car, localX, localZ) {
  // Independent copy of renderHeroCar's shader rotation (u_entityYaw = -yaw).
  const entityYaw = -car.yaw;
  const cy = Math.cos(entityYaw);
  const sy = Math.sin(entityYaw);
  return {
    x: car.position[0] + localX * cy + localZ * sy,
    z: car.position[2] + (-localX * sy + localZ * cy)
  };
}

test("daylight maps to a clamped night amount", () => {
  assert.equal(getNightAmount(1), 0);
  assert.equal(getNightAmount(0), 1);
  assert.equal(getNightAmount(0.25), 0.75);
  assert.equal(getNightAmount(-4), 1);
  assert.equal(getNightAmount(7), 0);
  assert.equal(getNightAmount("dusk"), 1);
});

test("the night curve keeps daytime crisp and ramps lights monotonically", () => {
  assert.equal(day.lights, 0);
  assert.equal(day.lampPoolOpacity, 0);
  assert.equal(day.headlightOpacity, 0);
  assert.equal(day.windowWarmth, 0.25);
  assert.equal(fullNight.lights, 1);
  assert.equal(fullNight.lampPoolOpacity, 0.32);
  assert.equal(fullNight.lampHaloOpacity, 0.2);
  assert.equal(fullNight.headlightOpacity, 0.32);
  assert.equal(fullNight.taillightOpacity, 0.24);
  assert.equal(fullNight.roadGlowOpacity, 0.16);
  assert.equal(fullNight.windowWarmth, 1);
  let previous = getNightLighting(0);
  for (let step = 1; step <= 20; step += 1) {
    const current = getNightLighting(step / 20);
    for (const key of ["lights", "lampPoolOpacity", "lampHaloOpacity", "headlightOpacity", "taillightOpacity", "roadGlowOpacity", "windowWarmth"]) {
      assert.ok(current[key] >= previous[key], `${key} must not dip at night amount ${step / 20}`);
    }
    previous = current;
  }
  assert.deepEqual(getNightLighting(-1), day);
  assert.deepEqual(getNightLighting(9), fullNight);
  assert.deepEqual(getNightLighting(undefined), day);
});

test("lamp pools and halos sit above the sidewalk at the shared lamp head", () => {
  assert.ok(LAMP_POOL_Y > SIDEWALK_TOP, "lamp pools must clear the 0.188 sidewalk overlay");
  const lamp = { position: [-5.9, 0, 8] };
  const head = getLampHeadPosition(lamp);
  assert.deepEqual(head, [-5.9, LAMP_HEAD_HEIGHT, 7.1]);
  const result = getNightLampElements([lamp], fullNight);
  assert.equal(result.ok, true);
  assert.equal(result.elements.length, 3);
  const pool = result.elements.find(element => element.kind === "lamp-pool");
  const poolFalloff = result.elements.find(element => element.kind === "lamp-pool-falloff");
  const halo = result.elements.find(element => element.kind === "lamp-halo");
  assert.ok(poolFalloff.opacity < pool.opacity, "the pool edge must be dimmer than its core");
  assert.equal(pool.quads.length, 1);
  assert.equal(pool.quads[0].length, 4);
  for (const corner of pool.quads[0]) {
    assert.equal(corner[1], LAMP_POOL_Y);
    assert.ok(Math.abs(corner[0] + 5.9) <= 1.7 + 1e-9, "pool stays centered under the lamp");
    assert.ok(Math.abs(corner[2] - 7.1) <= 1.3 + 1e-9);
  }
  assert.equal(halo.quads.length, 2, "halo uses crossed vertical quads");
  for (const quad of halo.quads) {
    for (const corner of quad) assert.ok(Math.abs(corner[1] - LAMP_HEAD_HEIGHT) <= 1.15);
  }
});

test("car lights are grounded above the asphalt and rotate with the car", () => {
  assert.ok(ROAD_GLOW_Y > ASPHALT_TOP, "road glow must clear the 0.02 asphalt");
  const result = getHeroCarLightElements(hero, fullNight);
  assert.equal(result.ok, true);
  assert.deepEqual(
    result.elements.filter(element => !element.kind.endsWith("-falloff")).map(element => element.kind),
    ["headlights", "road-glow", "taillights"]
  );
  for (const core of result.elements.filter(element => !element.kind.endsWith("-falloff"))) {
    const falloff = result.elements.find(element => element.kind === `${core.kind}-falloff`);
    assert.ok(falloff, `${core.kind} needs a falloff layer`);
    assert.ok(falloff.opacity < core.opacity, "the falloff edge must be dimmer than the core");
  }
  for (const element of result.elements) {
    for (const quad of element.quads) {
      for (const corner of quad) assert.equal(corner[1], ROAD_GLOW_Y);
    }
  }
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 3]) {
    const car = { position: [3, 0, -5], yaw };
    for (const [localX, localZ] of [[0.62, -2.05], [-0.62, 2.05], [0, -8.2]]) {
      const point = transformCarLocalPoint(car, localX, localZ);
      const expected = shaderCarPoint(car, localX, localZ);
      assert.ok(Math.abs(point.x - expected.x) < 1e-3, `x mismatch at yaw ${yaw}`);
      assert.ok(Math.abs(point.z - expected.z) < 1e-3, `z mismatch at yaw ${yaw}`);
    }
  }
  const facingForward = getHeroCarLightElements({ position: [0, 0, 0], yaw: 0 }, fullNight);
  const headlight = facingForward.elements[0].quads[0];
  assert.ok(headlight.every(corner => corner[2] <= 0), "headlights lead the car toward -Z at yaw 0");
});

test("both Brooklyn worlds light their street lamps at night", () => {
  for (const data of worlds) {
    const lamps = data.streetFurniture.filter(item => item.type === "lamp");
    assert.ok(lamps.length > 0);
    const result = getNightLampElements(lamps, fullNight);
    assert.equal(result.ok, true);
    assert.equal(result.elements.length, lamps.length * 3);
    assert.ok(result.elements.every(element => element.quads.every(quad => quad.length === 4)));
  }
});

test("light elements disappear during the day", () => {
  const lampResult = getNightLampElements([{ position: [0, 0, 0] }], day);
  assert.equal(lampResult.ok, true);
  assert.deepEqual(lampResult.elements, []);
  const carResult = getHeroCarLightElements(hero, day);
  assert.equal(carResult.ok, true);
  assert.deepEqual(carResult.elements, []);
});

test("invalid lamps, heroes, and lighting are rejected with exact errors", () => {
  const badLamps = getNightLampElements([{ position: [0, 0] }], fullNight);
  assert.equal(badLamps.ok, false);
  assert.match(badLamps.errors[0], /lamps\[0\]\.position/);
  const tooMany = getNightLampElements(Array.from({ length: MAX_NIGHT_LAMPS + 1 }, () => ({ position: [0, 0, 0] })), fullNight);
  assert.equal(tooMany.ok, false);
  assert.match(tooMany.errors[0], /at most/);
  const notArray = getNightLampElements(null, fullNight);
  assert.equal(notArray.ok, false);

  const badHero = getHeroCarLightElements({ position: [0, 0, 0] }, fullNight);
  assert.equal(badHero.ok, false);
  assert.match(badHero.errors[0], /hero\.yaw/);
  const badHeroPosition = getHeroCarLightElements({ position: [0, "x", 0], yaw: 0 }, fullNight);
  assert.equal(badHeroPosition.ok, false);
  assert.match(badHeroPosition.errors[0], /hero\.position/);

  const badLighting = getNightLampElements([{ position: [0, 0, 0] }], { lights: 1 });
  assert.equal(badLighting.ok, false);
  assert.match(badLighting.errors[0], /lighting\./);
  assert.equal(getNightLampElements([{ position: [0, 0, 0] }], null).ok, false);
});

test("layout is deterministic and never mutates its inputs", () => {
  const lamps = [{ position: [1, 0, 2] }, { position: [-3, 0, 4] }];
  const snapshot = JSON.parse(JSON.stringify(lamps));
  const lighting = getNightLighting(0.7);
  const lightingSnapshot = { ...lighting };
  const first = getNightLampElements(lamps, lighting);
  const second = getNightLampElements(lamps, lighting);
  assert.deepEqual(first.elements, second.elements);
  assert.deepEqual(lamps, snapshot);
  assert.deepEqual(lighting, lightingSnapshot);
  const carFirst = getHeroCarLightElements(hero, lighting);
  const carSecond = getHeroCarLightElements(hero, lighting);
  assert.deepEqual(carFirst.elements, carSecond.elements);
});

test("every light quad is finite with bounded opacity", () => {
  const lampResult = getNightLampElements(worlds[0].streetFurniture.filter(item => item.type === "lamp"), getNightLighting(0.6));
  const carResult = getHeroCarLightElements(hero, getNightLighting(0.6));
  for (const element of [...lampResult.elements, ...carResult.elements]) {
    assert.ok(element.opacity > 0 && element.opacity <= 1);
    assert.equal(element.color.length, 3);
    assert.ok(element.quads.length > 0);
    for (const quad of element.quads) {
      assert.equal(quad.length, 4);
      for (const corner of quad) {
        assert.equal(corner.length, 3);
        assert.ok(corner.every(Number.isFinite));
      }
    }
  }
});
