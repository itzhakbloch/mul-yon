import assert from "node:assert/strict";
import test from "node:test";

import * as THREE from "../public/vendor/three/build/three.module.js";
import { registerTexture } from "../public/src/three/brooklyn-pbr-common.js";
import { BROOKLYN_BRICK_TONES, createBrooklynBrickTextures } from "../public/src/three/brooklyn-pbr-surfaces.js";
import { createSkyLighting } from "../public/src/three/brooklyn-sky-lighting.js";

test("registered canvas textures keep trilinear mip filtering so dense brick courses do not shimmer", () => {
  const tex = registerTexture(THREE, { width: 64, height: 64 }, [], { srgb: true });
  try {
    assert.equal(tex.generateMipmaps, true);
    assert.equal(tex.minFilter, THREE.LinearMipmapLinearFilter);
    assert.equal(tex.magFilter, THREE.LinearFilter);
    assert.equal(tex.colorSpace, THREE.SRGBColorSpace);
    assert.ok(tex.anisotropy >= 1);
    // Data maps must stay linear so bump/roughness never get sRGB-decoded.
    const data = registerTexture(THREE, { width: 64, height: 64 }, [], {});
    try {
      assert.equal(data.colorSpace, THREE.NoColorSpace);
    } finally {
      data.dispose();
    }
  } finally {
    tex.dispose();
  }
});

test("brick tone bands stay narrow enough to avoid high-frequency moire contrast", () => {
  const tones = BROOKLYN_BRICK_TONES;
  assert.ok(tones.mortar >= 170, `mortar ${tones.mortar} must not be near-black`);
  assert.ok(tones.brickMin - tones.mortar <= 20, "mortar-to-brick albedo step stays gentle");
  assert.ok(tones.brickMax - tones.brickMin <= 35, "brick-to-brick albedo spread stays gentle");
  assert.ok(tones.brickMax - tones.mortar <= 45, "bright brick-to-mortar contrast stays bounded");
  // Bump derivatives on dense brick courses alias into crawling speckle, so the
  // brick triplet deliberately ships albedo + roughness only.
  assert.equal(tones.bumpMortar, undefined);
  assert.equal(tones.bumpMin, undefined);
  assert.equal(tones.bumpMax, undefined);
});

test("brick maps use matte roughness and omit one-pixel albedo details", () => {
  const previousDocument = globalThis.document;
  const contexts = [];
  globalThis.document = {
    createElement() {
      const fills = [];
      const context = {
        fills,
        _fillStyle: "#000",
        set fillStyle(value) { this._fillStyle = value; },
        get fillStyle() { return this._fillStyle; },
        fillRect(x, y, width, height) { fills.push({ style: this._fillStyle, width, height }); },
        createLinearGradient() { return { addColorStop() {} }; }
      };
      contexts.push(context);
      return { width: 0, height: 0, getContext: () => context };
    }
  };
  const disposables = [];
  try {
    const textures = createBrooklynBrickTextures(THREE, disposables);
    assert.ok(textures.map && textures.roughnessMap);
    assert.equal(textures.bumpMap, undefined);
    const roughnessValues = contexts[1].fills
      .map(fill => /^rgb\((\d+),/.exec(fill.style))
      .filter(match => match && Number(match[1]) !== 247)
      .map(match => Number(match[1]));
    assert.ok(roughnessValues.length > 100);
    assert.ok(roughnessValues.every(value => value >= 206 && value <= 232));
    assert.equal(contexts[0].fills.filter(fill => fill.width === 1 || fill.height === 1).length, 0);
  } finally {
    for (const texture of disposables) texture.dispose();
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("directional shadow bias is tuned against the shadow-map texel size", () => {
  const scene = new THREE.Scene();
  const lighting = createSkyLighting({ THREE, scene, data: {}, initialNightAmount: 0.2 });
  const sun = scene.children.find(child => child.isDirectionalLight);
  assert.ok(sun, "sun light exists");
  const spanX = sun.shadow.camera.right - sun.shadow.camera.left;
  const spanY = sun.shadow.camera.top - sun.shadow.camera.bottom;
  const meanTexel = (spanX + spanY) / 2 / sun.shadow.mapSize.x;
  assert.ok(
    sun.shadow.normalBias >= meanTexel,
    `normalBias ${sun.shadow.normalBias} must cover the mean shadow texel ${meanTexel.toFixed(4)}m`
  );
  assert.ok(sun.shadow.bias < 0 && sun.shadow.bias > -0.001, "bias stays a small negative constant");
  assert.equal(lighting.shadowSize, sun.shadow.mapSize.x);
  for (const child of scene.children) {
    child.geometry?.dispose?.();
    child.material?.dispose?.();
  }
});
