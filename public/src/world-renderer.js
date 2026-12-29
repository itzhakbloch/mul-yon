import { createProceduralTextureRegistry } from "./procedural-textures.js";
import {
  ASPHALT_TOP,
  DRAIN_GRATE_TOP,
  MANHOLE_TOP,
  SIDEWALK_TOP,
  clampLabelScreenX,
  getPersonAnatomy,
  getPersonCigarettePose,
  getPersonCigaretteTip,
  getStaticGroundY,
  getStorefrontDisplayPanels,
  getStorefrontDoorZ,
  getStreetSurfaceHeight
} from "../worlds/packages/brooklyn-1984/src/data/street-geometry.js";
import {
  createWorldPrograms,
  lookAt,
  multiplyMatrices,
  perspective
} from "./renderer/gl-utils.js";
import {
  renderCockpit,
  renderHeroCar,
  renderInspectProps,
  renderInspectView,
  renderPatrol,
  renderSmoke,
  renderStorefrontSigns,
  updateStorefrontSigns,
  updateWorldLabels
} from "./renderer/dynamic-actors.js";
import {
  renderFacades,
  renderMaterials,
  renderNightLights,
  renderSky,
  renderStars,
  updateLighting
} from "./renderer/lighting-pass.js";
import {
  buildWorldScene,
  disposeWorldResources,
  rebuildWorldLabels
} from "./renderer/world-scene-builder.js";

/** @deprecated Legacy re-exports — import pure street geometry helpers from "../worlds/packages/brooklyn-1984/src/data/street-geometry.js" instead. */
export {
  SIDEWALK_TOP,
  ASPHALT_TOP,
  MANHOLE_TOP,
  DRAIN_GRATE_TOP,
  getStaticGroundY,
  getStreetSurfaceHeight,
  getPersonAnatomy,
  getPersonCigarettePose,
  getPersonCigaretteTip,
  getStorefrontDoorZ,
  getStorefrontDisplayPanels,
  clampLabelScreenX
};

export function createWorldRenderer({ canvas, shell, worldLabels, timeOfDayLabel }) {
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true });
  const ctx = {
    gl,
    canvas,
    shell,
    worldLabels,
    timeOfDayLabel,
    textureRegistry: createProceduralTextureRegistry(),
    smokeBuffer: null,
    skyBuffer: null,
    renderQuality: { scale: 1, frames: 0, elapsed: 0, lastTime: 0 }
  };

  let contextLost = false;
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    contextLost = true;
  }, false);
  canvas.addEventListener("webglcontextrestored", () => {
    // GPU resources are lost and not rebuilt by this legacy renderer.
    // Keep rendering paused to avoid invalid GL calls after restore.
    contextLost = true;
    console.warn("WebGL1 context restored; reload required to rebuild legacy renderer resources.");
  }, false);

  function resizeCanvas() {
    if (contextLost || !gl) return;
    // Automatic DPR cap plus the adaptive render scale from updateAdaptiveQuality().
    const coarsePointer = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
    const maxRatio = coarsePointer ? 1.5 : 2;
    const ratio = Math.max(.6, Math.min(window.devicePixelRatio || 1, maxRatio) * ctx.renderQuality.scale);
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
    const { renderQuality } = ctx;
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

  return {
    isSupported() {
      return Boolean(gl);
    },

    resizeCanvas,

    createWorldPrograms(name) {
      return createWorldPrograms(gl, name);
    },

    buildWorldGeometry(world, data) {
      buildWorldScene(ctx, world, data);
    },

    rebuildLabels(world) {
      rebuildWorldLabels(worldLabels, world);
    },

    disposeWorldResources(previousWorld, currentWorld) {
      disposeWorldResources(ctx, previousWorld, currentWorld);
    },

    renderFrame(world, camera, time) {
      if (contextLost || !gl) return;
      updateAdaptiveQuality(time);
      resizeCanvas();
      if (contextLost || !gl) return;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(world.program);
      updateLighting(ctx, world, time);
      renderSky(ctx, world);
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
        updateStorefrontSigns(gl, world, time);
        renderStorefrontSigns(gl, world);
        renderInspectProps(gl, world);
        renderHeroCar(gl, world);
        renderCockpit(gl, world);
        renderInspectView(gl, world, viewProjection, camera);
        renderMaterials(gl, world, viewProjection, camera);
        renderFacades(gl, world, viewProjection, camera);
        renderNightLights(gl, world, viewProjection, camera);
        if (world.nightAmount > .7) renderStars(ctx, world, time / 1000, viewProjection);
        renderSmoke(ctx, world, time / 1000);
        renderPatrol(gl, world, viewProjection, camera, time / 1000);
      }
      updateWorldLabels(canvas, world, camera, viewProjection);
    }
  };
}
