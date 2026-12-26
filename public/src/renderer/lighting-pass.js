import { clockHourFromPhase } from "../../worlds/packages/brooklyn-1984/src/data/patrol.js";
import {
  getHeroCarLightElements,
  getNightLampElements,
  getNightLighting
} from "../../worlds/packages/brooklyn-1984/src/data/night-lighting.js";
import { normalizeVector } from "./gl-utils.js";

export function updateLighting(ctx, world, time) {
  const { gl, shell, timeOfDayLabel } = ctx;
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

export function renderMaterials(gl, world, viewProjection, camera) {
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

export function renderNightLights(gl, world, viewProjection, camera) {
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

export function renderSky(ctx, world) {
  const { gl } = ctx;
  if (!Array.isArray(world.skyTopColor)) return;
  if (!ctx.skyBuffer) {
    ctx.skyBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ctx.skyBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  }
  gl.useProgram(world.skyProgram);
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);
  gl.bindBuffer(gl.ARRAY_BUFFER, ctx.skyBuffer);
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

export function renderFacades(gl, world, viewProjection, camera) {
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

export function renderStars(ctx, world, timeSeconds, viewProjection) {
  const { gl, renderQuality } = ctx;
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
