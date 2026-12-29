import test from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/vendor/three/build/three.module.js";
import { detectDeviceTier } from "../public/src/core/engine/asset-budget.js";
import {
  QUALITY_PRESETS,
  computeDownscaledSize,
  getQualityPreset,
  resolveQualityProfile,
  resolveQualityTier
} from "../public/src/core/engine/quality-profile.js";
import {
  applyBrooklynLocalPbrBatch,
  downscaleTextureImage,
  loadBrooklynLocalPbrTextures
} from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-local-pbr.js";
import {
  computeSignboardCanvasSize,
  createPersonFaceTexture,
  createSignboardTexture,
  createSkylineFacadeTextures,
  createStorefrontWindowTextures
} from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-pbr.js";
import { buildStreetProps } from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-street-props.js";
import { buildArchitecture, createWindowMaterials } from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-architecture.js";
import { createSkyLighting } from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-sky-lighting.js";
import { createBrooklynSceneAdapter } from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-scene-adapter.js";
import { disposeSceneResources } from "../public/src/core/engine/disposal.js";
import * as CANNON from "../public/vendor/cannon-es/cannon-es.js";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const atlanticData = JSON.parse(
  fs.readFileSync(path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"), "utf8")
);

// Canvas mock that records draw calls so texture-size and downscale behavior is
// observable without a real rasterizer.
function makeRecordingCanvas() {
  const calls = { drawImage: [], fillText: [] };
  const gradient = { addColorStop() {} };
  const ctx = {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    lineCap: "butt",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    font: "10px sans-serif",
    textAlign: "start",
    textBaseline: "alphabetic",
    save() {},
    restore() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    rect() {},
    clip() {},
    fill() {},
    stroke() {},
    fillText(text, x, y, maxWidth) {
      calls.fillText.push({ text, x, y, maxWidth, font: this.font });
    },
    drawImage(...args) {
      calls.drawImage.push(args);
    },
    translate() {},
    rotate() {},
    scale() {},
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createImageData(width, height) {
      return { width, height, data: new Uint8ClampedArray(width * height * 4) };
    },
    putImageData() {}
  };
  return {
    width: 0,
    height: 0,
    calls,
    getContext(kind) {
      return kind === "2d" ? ctx : null;
    }
  };
}

function installCanvasDocument() {
  const created = [];
  globalThis.document = {
    baseURI: "",
    createElement(tag) {
      if (tag !== "canvas") return null;
      const canvas = makeRecordingCanvas();
      created.push(canvas);
      return canvas;
    }
  };
  return created;
}

function restoreDocument(previous) {
  if (previous === undefined) delete globalThis.document;
  else globalThis.document = previous;
}

function makeTexture(width, height) {
  const tex = new THREE.Texture();
  tex.image = { width, height };
  return tex;
}

test("quality profile: desktop keeps the sharp legacy specs, mobile only lowers VRAM-heavy ones", () => {
  const desktop = QUALITY_PRESETS.desktop;
  const mobile = QUALITY_PRESETS.mobile;

  assert.equal(desktop.storefrontWindowTextureSize, 256);
  assert.equal(desktop.personFaceTextureSize, 256);
  assert.deepEqual(desktop.skylineTextureSize, { width: 512, height: 256 });
  assert.deepEqual(desktop.signboard, { targetHeight: 128, maxWidth: 1536, minHeight: 64 });
  assert.equal(desktop.localPbrMaxTextureSize, 512);
  assert.equal(desktop.sunShadowMapSize, 2048);

  assert.equal(mobile.storefrontWindowTextureSize, 128);
  assert.equal(mobile.personFaceTextureSize, 128);
  assert.deepEqual(mobile.skylineTextureSize, { width: 256, height: 128 });
  assert.equal(mobile.localPbrMaxTextureSize, 256);
  assert.equal(mobile.sunShadowMapSize, 512);

  // Every size-bearing field shrinks on mobile and nothing grows.
  for (const key of ["storefrontWindowTextureSize", "personFaceTextureSize", "localPbrMaxTextureSize", "sunShadowMapSize"]) {
    assert.ok(mobile[key] < desktop[key], `${key} must shrink on mobile`);
  }
  assert.ok(mobile.skylineTextureSize.width < desktop.skylineTextureSize.width);
  assert.ok(mobile.skylineTextureSize.height < desktop.skylineTextureSize.height);
  assert.ok(mobile.signboard.maxWidth < desktop.signboard.maxWidth);

  assert.equal(Object.isFrozen(QUALITY_PRESETS), true);
  assert.equal(Object.isFrozen(mobile.signboard), true);
  assert.equal(getQualityPreset("mobile"), mobile);
  assert.equal(getQualityPreset("unknown"), desktop);
});

test("quality tier resolution is deterministic, honors explicit overrides, and defaults to desktop in Node", () => {
  assert.equal(resolveQualityTier({ env: null }), "desktop");
  assert.equal(resolveQualityTier({ tier: "mobile" }), "mobile");
  assert.equal(resolveQualityTier({ tier: "desktop", coarsePointer: true }), "desktop");
  assert.equal(resolveQualityTier({ coarsePointer: true }), "mobile");
  assert.equal(resolveQualityTier({ coarsePointer: false }), "desktop");
  assert.equal(resolveQualityTier({ env: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)" } }), "mobile");
  assert.equal(resolveQualityTier({ env: { userAgent: "Mozilla/5.0 (Windows NT 10.0)", screenWidth: 1920 } }), "desktop");
  assert.equal(resolveQualityProfile({ tier: "mobile" }).sunShadowMapSize, 512);
  assert.equal(resolveQualityProfile({ tier: "desktop" }).sunShadowMapSize, 2048);
});

test("quality tier defaults to desktop on simulated Ubuntu Node 22 CI runners without window/document", () => {
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const prevWinDesc = Object.getOwnPropertyDescriptor(globalThis, "window");
  const prevDocDesc = Object.getOwnPropertyDescriptor(globalThis, "document");
  try {
    Object.defineProperty(globalThis, "navigator", {
      value: { hardwareConcurrency: 2, userAgent: "Node.js/22" },
      configurable: true
    });
    delete globalThis.window;
    delete globalThis.document;

    assert.equal(detectDeviceTier(), "desktop");
    assert.equal(resolveQualityTier(), "desktop");
    assert.equal(resolveQualityTier({ coarsePointer: false }), "desktop");
    assert.equal(resolveQualityTier({ coarsePointer: true }), "mobile");
    assert.equal(resolveQualityTier({ tier: "mobile" }), "mobile");
    assert.equal(
      resolveQualityTier({ env: { hardwareConcurrency: 2, userAgent: "Mozilla/5.0 (Linux; Android 14)" } }),
      "mobile"
    );
    assert.equal(detectDeviceTier({ hardwareConcurrency: 4 }), "mobile");
    assert.equal(detectDeviceTier({ hardwareConcurrency: 2, userAgent: "Node.js/22" }), "desktop");
  } finally {
    if (prevNavDesc) Object.defineProperty(globalThis, "navigator", prevNavDesc);
    else delete globalThis.navigator;
    if (prevWinDesc) Object.defineProperty(globalThis, "window", prevWinDesc);
    else delete globalThis.window;
    if (prevDocDesc) Object.defineProperty(globalThis, "document", prevDocDesc);
    else delete globalThis.document;
  }
});

test("signboard sizing preserves the 12.8:1 storefront aspect on both tiers (no 512x64 squash)", () => {
  const desktop = computeSignboardCanvasSize(6.4, 0.5, QUALITY_PRESETS.desktop.signboard);
  const mobile = computeSignboardCanvasSize(6.4, 0.5, QUALITY_PRESETS.mobile.signboard);
  assert.deepEqual(desktop, { width: 1536, height: 120 });
  assert.deepEqual(mobile, { width: 768, height: 60 });

  for (const [label, size] of [["desktop", desktop], ["mobile", mobile]]) {
    const aspect = size.width / size.height;
    assert.ok(Math.abs(aspect - 12.8) < 1e-9, `${label} signboard aspect ${aspect} must stay 12.8:1`);
  }
  // Exactly one quarter of the texels (and of the mipmapped VRAM).
  assert.equal((mobile.width * mobile.height) * 4, desktop.width * desktop.height);
  assert.ok(mobile.height >= QUALITY_PRESETS.mobile.signboard.minHeight);
});

test("texture factories honor the preset dimensions and keep desktop unchanged", () => {
  const previous = globalThis.document;
  installCanvasDocument();
  try {
    const mobileDisposables = [];
    const mobileWindow = createStorefrontWindowTextures(THREE, mobileDisposables, {
      size: QUALITY_PRESETS.mobile.storefrontWindowTextureSize
    });
    const mobileSkyline = createSkylineFacadeTextures(THREE, mobileDisposables, QUALITY_PRESETS.mobile.skylineTextureSize);
    const mobileFace = createPersonFaceTexture(THREE, mobileDisposables, {
      size: QUALITY_PRESETS.mobile.personFaceTextureSize
    });
    assert.equal(mobileWindow.map.image.width, 128);
    assert.equal(mobileWindow.emissiveMap.image.height, 128);
    assert.equal(mobileSkyline.map.image.width, 256);
    assert.equal(mobileSkyline.map.image.height, 128);
    assert.equal(mobileFace.image.width, 128);
    assert.equal(mobileFace.image.height, 128);

    const desktopDisposables = [];
    const desktopWindow = createStorefrontWindowTextures(THREE, desktopDisposables, {
      size: QUALITY_PRESETS.desktop.storefrontWindowTextureSize
    });
    const desktopSkyline = createSkylineFacadeTextures(THREE, desktopDisposables, QUALITY_PRESETS.desktop.skylineTextureSize);
    const desktopFace = createPersonFaceTexture(THREE, desktopDisposables, {
      size: QUALITY_PRESETS.desktop.personFaceTextureSize
    });
    assert.equal(desktopWindow.map.image.width, 256);
    assert.equal(desktopSkyline.map.image.width, 512);
    assert.equal(desktopSkyline.map.image.height, 256);
    assert.equal(desktopFace.image.width, 256);

    for (const item of [...mobileDisposables, ...desktopDisposables]) item.dispose?.();
  } finally {
    restoreDocument(previous);
  }
});

test("mobile signboard canvas is 768x60 and keeps text at a legible font floor", () => {
  const previous = globalThis.document;
  installCanvasDocument();
  try {
    const disposables = [];
    const texture = createSignboardTexture(THREE, disposables, {
      text: "BROOKLYN HOUSE OF RECORDS",
      subtext: "WALK IN",
      meshWidth: 6.4,
      meshHeight: 0.5,
      ...QUALITY_PRESETS.mobile.signboard
    });
    assert.ok(texture);
    assert.equal(texture.image.width, 768);
    assert.equal(texture.image.height, 60);

    const mainCalls = texture.image.calls.fillText.filter(call => call.text === "BROOKLYN HOUSE OF RECORDS");
    assert.ok(mainCalls.length >= 1);
    for (const call of mainCalls) {
      const fontPx = Number(/(\d+(?:\.\d+)?)px/.exec(call.font)?.[1] || 0);
      assert.ok(fontPx >= 14, `sign font ${fontPx}px must stay at or above the 14px floor`);
      assert.ok(call.maxWidth >= texture.image.width * 0.6, "text must get most of the panel width");
    }
    for (const item of disposables) item.dispose?.();
  } finally {
    restoreDocument(previous);
  }
});

test("downscale helper preserves aspect and rebinds the texture before upload without retaining the source", () => {
  assert.deepEqual(computeDownscaledSize(512, 512, 256), { width: 256, height: 256 });
  assert.deepEqual(computeDownscaledSize(1024, 512, 256), { width: 256, height: 128 });
  assert.equal(computeDownscaledSize(512, 512, 512), null);
  assert.equal(computeDownscaledSize(0, 512, 256), null);
  assert.equal(computeDownscaledSize(512, 512, 0), null);

  const draws = [];
  const fakeDocument = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: (...args) => draws.push(args) })
    })
  };
  let closes = 0;
  const source = { width: 512, height: 512, close() { closes += 1; } };
  const texture = { image: source };
  const result = downscaleTextureImage(texture, 256, { documentRef: fakeDocument });
  assert.equal(result.resized, true);
  assert.deepEqual({ width: result.width, height: result.height }, { width: 256, height: 256 });
  assert.notEqual(texture.image, source, "texture must be rebound to the smaller canvas");
  assert.equal(texture.image.width, 256);
  assert.equal(closes, 1, "source image buffer is released exactly once");
  assert.deepEqual(draws[0].slice(1), [0, 0, 256, 256]);

  const desktopTexture = { image: { width: 512, height: 512 } };
  assert.equal(downscaleTextureImage(desktopTexture, 512, { documentRef: fakeDocument }).resized, false);
  assert.equal(desktopTexture.image.width, 512, "desktop keeps the 512 source untouched");
  assert.equal(draws.length, 1);

  assert.equal(downscaleTextureImage({ image: { width: 512, height: 512 } }, 256, { documentRef: null }).resized, false);
});

test("local PBR loader caps mobile maps at 256 before upload and leaves desktop at 512", () => {
  const previous = globalThis.document;
  const created = installCanvasDocument();
  try {
    function makeFakeThree() {
      return {
        TextureLoader: class {
          load(url, onLoad) {
            const tex = {
              name: url,
              image: { width: 512, height: 512, close() {} },
              colorSpace: null,
              wrapS: null,
              wrapT: null,
              repeat: { set() {} },
              generateMipmaps: false,
              minFilter: null,
              magFilter: null,
              anisotropy: 1,
              needsUpdate: false,
              dispose() {}
            };
            onLoad(tex);
            return tex;
          }
        },
        SRGBColorSpace: "srgb",
        NoColorSpace: "none",
        RepeatWrapping: "repeat",
        LinearMipmapLinearFilter: 1,
        LinearFilter: 1
      };
    }

    const mobileLoaded = [];
    let mobileBatch = 0;
    loadBrooklynLocalPbrTextures(makeFakeThree(), {
      disposables: [],
      maxTextureSize: 256,
      onTexture: (_surface, _channel, tex) => mobileLoaded.push(tex),
      onBatchReady: () => { mobileBatch += 1; }
    });
    assert.equal(mobileLoaded.length, 15);
    assert.equal(mobileBatch, 1);
    for (const tex of mobileLoaded) {
      assert.equal(tex.image.width, 256);
      assert.equal(tex.image.height, 256);
    }
    assert.equal(created.length, 15, "one intermediate canvas per downscaled map, no larger ones");

    const desktopLoaded = [];
    loadBrooklynLocalPbrTextures(makeFakeThree(), {
      disposables: [],
      maxTextureSize: 512,
      onTexture: (_surface, _channel, tex) => desktopLoaded.push(tex)
    });
    assert.equal(desktopLoaded.length, 15);
    for (const tex of desktopLoaded) assert.equal(tex.image.width, 512);
    assert.equal(created.length, 15, "desktop cap allocates zero extra canvases");
  } finally {
    restoreDocument(previous);
  }
});

test("mulch material is asphalt-tagged so the shared procedural bump disposes exactly once after the PBR swap", () => {
  const parent = new THREE.Group();
  const disposables = [];
  const asphaltTex = {
    map: makeTexture(512, 512),
    bumpMap: makeTexture(512, 512),
    roughnessMap: makeTexture(512, 512)
  };
  let bumpDisposeEvents = 0;
  const asphaltBump = asphaltTex.bumpMap;
  asphaltBump.addEventListener("dispose", () => { bumpDisposeEvents += 1; });

  buildStreetProps({
    THREE,
    parent,
    data: {
      buildings: [],
      streetFurniture: [{ type: "tree", position: [0, 0, 0], height: 5 }]
    },
    disposables,
    homes: [],
    streetIdentity: {},
    street: { width: 11, length: 96, crosswalkAt: 13 },
    streetSurfaceY: () => 0.18,
    asphaltTex,
    barkTex: { map: null, bumpMap: null, roughnessMap: null },
    foliageTex: null,
    woodTex: { map: null, bumpMap: null, roughnessMap: null },
    windowMaterials: [],
    contactShadowMaterial: null,
    contactShadowGeometry: null,
    unitBoxGeo: new THREE.BoxGeometry(1, 1, 1),
    unitPlaneGeo: new THREE.PlaneGeometry(1, 1),
    qualityProfile: QUALITY_PRESETS.mobile
  });

  let mulchMat = null;
  parent.traverse(node => {
    if (node?.material?.bumpMap === asphaltTex.bumpMap) mulchMat = node.material;
  });
  assert.ok(mulchMat, "mulch material must still borrow the procedural asphalt bump before the swap");
  assert.equal(mulchMat.userData.brooklynLocalPbrSurface, "asphalt", "mulch material must be tagged for the batch swap");

  const localDiffuse = makeTexture(256, 256);
  const localNormal = makeTexture(256, 256);
  const localRoughness = makeTexture(256, 256);
  const disposedTextures = new Set();
  const first = applyBrooklynLocalPbrBatch({
    scene: parent,
    loadedBySurface: { asphalt: { diffuse: localDiffuse, normal: localNormal, roughness: localRoughness } },
    proceduralTriplets: { asphalt: asphaltTex },
    disposables,
    disposedTextures
  });
  assert.equal(first.updatedMaterials, 1);
  // The swap disposes the procedural asphalt map, bump, and roughness triple.
  assert.equal(first.disposedCount, 3);
  assert.equal(mulchMat.bumpMap, null, "stale procedural bump must be unbound");
  assert.equal(mulchMat.normalMap, localNormal);
  assert.equal(mulchMat.map, localDiffuse);
  assert.equal(mulchMat.roughnessMap, localRoughness);
  assert.equal(bumpDisposeEvents, 1);
  assert.equal(disposables.includes(asphaltBump), false, "disposed bump leaves the disposable list");
  assert.equal(disposedTextures.has(asphaltBump), true);

  // Replay is a no-op and world teardown cannot double-dispose it.
  const second = applyBrooklynLocalPbrBatch({
    scene: parent,
    loadedBySurface: { asphalt: { diffuse: localDiffuse, normal: localNormal, roughness: localRoughness } },
    proceduralTriplets: { asphalt: asphaltTex },
    disposables,
    disposedTextures
  });
  assert.equal(second.disposedCount, 0);
  disposeSceneResources(parent, disposables);
  assert.equal(bumpDisposeEvents, 1);
});

test("architecture signboards follow the tier preset: 1536x120 desktop vs 768x60 mobile", () => {
  const previous = globalThis.document;
  installCanvasDocument();
  try {
    const buildingData = {
      buildings: [
        { id: "b1", name: "Shop One", type: "store", side: "left", position: [-9.5, 5], size: [6, 12, 10], brick: [130, 72, 58], trim: [200, 170, 130], floors: 3 },
        { id: "b2", name: "Shop Two", type: "store", side: "right", position: [9.5, 5], size: [6, 12, 10], brick: [148, 84, 66], trim: [212, 184, 144], floors: 3 },
        { id: "b3", name: "Shop Three", type: "store", side: "left", position: [-9.5, -9], size: [6, 12, 10], brick: [120, 64, 52], trim: [196, 168, 128], floors: 3 }
      ]
    };
    const windowVariants = [0, 1, 2].map(() => ({ map: null, emissiveMap: null, roughnessMap: null }));
    const windowMaterials = createWindowMaterials(THREE, windowVariants);

    function signboardSizes(qualityProfile) {
      const parent = new THREE.Group();
      const disposables = [];
      const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
      const unitPlaneGeo = new THREE.PlaneGeometry(1, 1);
      const emptyTriplet = { map: null, bumpMap: null, roughnessMap: null };
      buildArchitecture({
        THREE, parent, disposables, data: buildingData, homes: [],
        brickTex: emptyTriplet, sidewalkTex: emptyTriplet, stoneTex: emptyTriplet,
        edgeShadowTex: null, windowMaterials, unitBoxGeo, unitPlaneGeo,
        materialCache: new Map(),
        qualityProfile
      });
      const sizes = disposables
        .filter(item => item?.isTexture && item.image?.width && item.image?.height)
        .map(item => `${item.image.width}x${item.image.height}`);
      disposeSceneResources(parent, disposables);
      unitBoxGeo.dispose();
      unitPlaneGeo.dispose();
      return sizes;
    }

    const desktopSizes = signboardSizes(QUALITY_PRESETS.desktop);
    const mobileSizes = signboardSizes(QUALITY_PRESETS.mobile);
    assert.ok(desktopSizes.includes("1536x120"), `desktop signboard missing: ${desktopSizes.join(", ")}`);
    assert.ok(mobileSizes.includes("768x60"), `mobile signboard missing: ${mobileSizes.join(", ")}`);
    assert.equal(mobileSizes.includes("1536x120"), false, "mobile must not allocate the desktop sign cap");
    assert.equal(mobileSizes.includes("512x64"), false, "mobile must never squash the sign to 512x64");
    for (const mat of windowMaterials) mat.dispose();
  } finally {
    restoreDocument(previous);
  }
});

test("sun shadow map follows the quality preset where it is configured in public/src/three", () => {
  const sunOf = scene => scene.children.find(child => child.isDirectionalLight);
  const mobile = createSkyLighting({ THREE, scene: new THREE.Scene(), data: {}, qualityProfile: QUALITY_PRESETS.mobile });
  assert.equal(mobile.shadowSize, 512);
  const desktop = createSkyLighting({ THREE, scene: new THREE.Scene(), data: {}, qualityProfile: QUALITY_PRESETS.desktop });
  assert.equal(desktop.shadowSize, 2048);
  const legacyCoarse = createSkyLighting({ THREE, scene: new THREE.Scene(), data: {}, isCoarsePointer: true });
  assert.equal(legacyCoarse.shadowSize, 1024);
  const mobileScene = new THREE.Scene();
  createSkyLighting({ THREE, scene: mobileScene, data: {}, qualityProfile: QUALITY_PRESETS.mobile });
  assert.equal(sunOf(mobileScene).shadow.mapSize.x, 512);
});

test("adapter resolves the mobile profile end-to-end (tier + 512 shadow) without touching desktop", () => {
  const previous = globalThis.document;
  installCanvasDocument();
  try {
    const mobileAdapter = createBrooklynSceneAdapter({
      THREE, CANNON, Sky: null, renderer: null, data: atlanticData, coarsePointer: true, qualityTier: "mobile"
    });
    try {
      const diag = mobileAdapter.getDiagnostics();
      assert.equal(diag.qualityTier, "mobile");
      assert.equal(diag.coarsePointer, true);
      assert.equal(diag.shadowMapSize, 512);
    } finally {
      mobileAdapter.dispose();
    }

    const desktopAdapter = createBrooklynSceneAdapter({
      THREE, CANNON, Sky: null, renderer: null, data: atlanticData, coarsePointer: false, qualityTier: "desktop"
    });
    try {
      const diag = desktopAdapter.getDiagnostics();
      assert.equal(diag.qualityTier, "desktop");
      assert.equal(diag.shadowMapSize, 2048);
    } finally {
      desktopAdapter.dispose();
    }
  } finally {
    restoreDocument(previous);
  }
});
