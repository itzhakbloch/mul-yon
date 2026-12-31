import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import * as THREE from "../../../../vendor/three/build/three.module.js";
import {
  applyBrooklynLocalPbrBatch,
  loadBrooklynLocalPbrTextures,
  tagBrooklynLocalPbrMaterial
} from "../src/scene/brooklyn-local-pbr.js";
import { createSkyLighting } from "../src/scene/brooklyn-sky-lighting.js";
import { buildArchitecture, createWindowMaterials } from "../src/scene/brooklyn-architecture.js";
import {
  BROOKLYN_LOCAL_MODELS,
  createBrooklynLocalModelPlacer,
  prepareLocalModelPrototype
} from "../src/scene/brooklyn-local-models.js";
import { buildVehicles } from "../src/scene/brooklyn-vehicles.js";
import { disposeSceneResources } from "../../../../src/core/engine/disposal.js";

const ROOT = process.cwd();
const atlanticData = JSON.parse(
  fs.readFileSync(path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"), "utf8")
);

function makeTrackedTexture(name) {
  const tex = {
    name,
    disposeCalls: 0,
    repeat: { set(x, y) { this.x = x; this.y = y; } },
    dispose() { this.disposeCalls += 1; }
  };
  return tex;
}

function makeSimpleScene(meshes) {
  return {
    children: meshes,
    traverseCalls: 0,
    traverse(cb) {
      this.traverseCalls += 1;
      for (const node of this.children) cb(node);
    }
  };
}

function makeCountingMaterial(surface, maps = {}) {
  let updates = 0;
  const mat = {
    userData: {},
    map: maps.map ?? null,
    normalMap: maps.normalMap ?? null,
    normalScale: { value: 1, setScalar(v) { this.value = v; } },
    bumpMap: maps.bumpMap ?? null,
    bumpScale: maps.bumpMap ? 0.04 : 0,
    roughnessMap: maps.roughnessMap ?? null,
    roughness: 0.9,
    get needsUpdateCount() { return updates; },
    set needsUpdate(val) { if (val) updates += 1; },
    disposeCalls: 0,
    dispose() { this.disposeCalls += 1; }
  };
  if (surface) tagBrooklynLocalPbrMaterial(mat, surface);
  return mat;
}

test("batched local PBR swap runs one traverse, preserves still-bound textures, and avoids double-dispose", () => {
  const brickOldMap = makeTrackedTexture("brick-old-map");
  const brickOldRough = makeTrackedTexture("brick-old-rough");
  const asphaltOldMap = makeTrackedTexture("asphalt-old-map");
  const asphaltOldBump = makeTrackedTexture("asphalt-old-bump");
  const asphaltOldRough = makeTrackedTexture("asphalt-old-rough");

  const brickMat = makeCountingMaterial("brick", { map: brickOldMap, roughnessMap: brickOldRough });
  const asphaltMat = makeCountingMaterial("asphalt", { map: asphaltOldMap, bumpMap: asphaltOldBump, roughnessMap: asphaltOldRough });
  // Untagged material still referencing asphaltOldBump (generic still-bound
  // case; mulchMat in brooklyn-street-props.js is now asphalt-tagged).
  const mulchMat = makeCountingMaterial(null, { bumpMap: asphaltOldBump });

  const scene = makeSimpleScene([
    { material: brickMat },
    { material: asphaltMat },
    { material: mulchMat }
  ]);
  const disposables = [brickOldMap, brickOldRough, asphaltOldMap, asphaltOldBump, asphaltOldRough];
  const disposedTextures = new Set();
  const proceduralTriplets = {
    brick: { map: brickOldMap, roughnessMap: brickOldRough },
    asphalt: { map: asphaltOldMap, bumpMap: asphaltOldBump, roughnessMap: asphaltOldRough }
  };

  let batchCalls = 0;
  class FakeTextureLoader {
    load(url, onLoad, _onProgress, onError) {
      // Simulate partial load failure on concrete roughness map.
      if (url.includes("concrete_layers_rough")) {
        onError(new Error("simulated missing file"));
        return null;
      }
      const tex = makeTrackedTexture(url);
      onLoad(tex);
      return tex;
    }
  }
  const origWarn = console.warn;
  console.warn = () => {};
  try {
    loadBrooklynLocalPbrTextures({
      TextureLoader: FakeTextureLoader,
      SRGBColorSpace: "srgb",
      NoColorSpace: "none",
      RepeatWrapping: "repeat",
      LinearMipmapLinearFilter: "trilinear",
      LinearFilter: "linear"
    }, {
      disposables,
      onBatchReady(loadedBySurface) {
        batchCalls += 1;
        applyBrooklynLocalPbrBatch({
          scene,
          loadedBySurface,
          proceduralTriplets,
          disposables,
          disposedTextures
        });
      }
    });
  } finally {
    console.warn = origWarn;
  }

  assert.equal(batchCalls, 1, "onBatchReady fires exactly once when all 15 textures settle");
  assert.equal(scene.traverseCalls, 1, "scene.traverse runs once for the entire PBR swap");
  assert.equal(brickMat.needsUpdateCount, 1, "each tagged material compiles once");
  assert.equal(asphaltMat.needsUpdateCount, 1, "each tagged material compiles once");
  assert.equal(mulchMat.needsUpdateCount, 0, "untagged mulch material is untouched");

  assert.equal(brickOldMap.disposeCalls, 1);
  assert.equal(brickOldRough.disposeCalls, 1);
  assert.equal(asphaltOldMap.disposeCalls, 1);
  assert.equal(asphaltOldRough.disposeCalls, 1);
  assert.equal(asphaltOldBump.disposeCalls, 0, "still-bound procedural bumpMap must not be disposed");
  assert.equal(disposables.includes(brickOldMap), false, "disposed procedural map is removed from disposables");
  assert.equal(disposables.includes(asphaltOldBump), true, "still-bound texture stays tracked for exit disposal");

  // Re-running disposeSceneResources must not double-dispose already-replaced textures.
  disposeSceneResources(scene, disposables);
  assert.equal(brickOldMap.disposeCalls, 1);
  assert.equal(brickOldRough.disposeCalls, 1);
  assert.equal(asphaltOldMap.disposeCalls, 1);
  assert.equal(asphaltOldRough.disposeCalls, 1);
  assert.equal(asphaltOldBump.disposeCalls, 1, "still-bound bumpMap disposes once on world exit");
});

test("partial PBR load failure retains failed channel procedural texture without disposing it", () => {
  const stoneMap = makeTrackedTexture("stone-old-map");
  const stoneBump = makeTrackedTexture("stone-old-bump");
  const stoneRough = makeTrackedTexture("stone-old-rough");
  const stoneLocalMap = makeTrackedTexture("stone-local-map");
  const stoneMat = makeCountingMaterial("stone", { map: stoneMap, bumpMap: stoneBump, roughnessMap: stoneRough });
  const scene = makeSimpleScene([{ material: stoneMat }]);
  const disposables = [stoneMap, stoneBump, stoneRough];

  const result = applyBrooklynLocalPbrBatch({
    scene,
    loadedBySurface: { stone: { diffuse: stoneLocalMap } },
    proceduralTriplets: { stone: { map: stoneMap, bumpMap: stoneBump, roughnessMap: stoneRough } },
    disposables
  });

  assert.equal(result.updatedMaterials, 1);
  assert.equal(stoneMat.map, stoneLocalMap);
  assert.equal(stoneMat.bumpMap, stoneBump, "failed normal channel retains procedural bumpMap");
  assert.equal(stoneMat.roughnessMap, stoneRough, "failed roughness channel retains procedural roughnessMap");
  assert.equal(stoneMap.disposeCalls, 1);
  assert.equal(stoneBump.disposeCalls, 0);
  assert.equal(stoneRough.disposeCalls, 0);
});

test("skyLighting disposes overwritten envRenderTarget once and guards fallback environments", () => {
  const scene = new THREE.Scene();
  let rtDisposeCount = 0;
  const fakeTexture = { isTexture: true, dispose() {} };
  const fakeRenderTarget = {
    texture: fakeTexture,
    dispose() { rtDisposeCount += 1; }
  };
  const skyLighting = createSkyLighting({
    THREE,
    scene,
    assetLoader: {
      buildProceduralSkyEnvironment: () => ({ envMap: fakeTexture, renderTarget: fakeRenderTarget })
    },
    data: {}
  });

  assert.equal(skyLighting.envRenderTarget, fakeRenderTarget);
  // While scene.environment still points at the procedural env texture, disposal is refused.
  assert.equal(skyLighting.disposeProceduralEnvironment(), false);
  assert.equal(rtDisposeCount, 0);
  assert.equal(skyLighting.envRenderTarget, fakeRenderTarget);

  // Swap in a local HDRI env map, then dispose the overwritten procedural render target.
  scene.environment = { isTexture: true, dispose() {} };
  assert.equal(skyLighting.disposeProceduralEnvironment(), true);
  assert.equal(rtDisposeCount, 1);
  assert.equal(skyLighting.envRenderTarget, null);

  // Repeated calls (and asset-loader/scene cleanup holding the same reference) stay idempotent.
  assert.equal(skyLighting.disposeProceduralEnvironment(), false);
  fakeRenderTarget.dispose();
  disposeSceneResources(scene, [fakeRenderTarget]);
  assert.equal(rtDisposeCount, 1);
});

test("skyLighting attenuates outdoor sun/hemi/env only inside corner-pharmacy and restores on exit", () => {
  const scene = new THREE.Scene();
  const renderer = { toneMappingExposure: 1 };
  const skyLighting = createSkyLighting({
    THREE,
    scene,
    renderer,
    data: {},
    initialNightAmount: 0.12,
    initialClockHour: 12
  });

  const sunLight = scene.children.find((obj) => obj.isDirectionalLight);
  const hemiLight = scene.children.find((obj) => obj.isHemisphereLight);
  assert.ok(sunLight, "directional sun light exists");
  assert.ok(hemiLight, "hemisphere light exists");

  const baseline = skyLighting.update({
    clockPhase: 0.25,
    clockHour: 12,
    nightAmount: 0.12,
    mode: "exterior",
    reducedMotion: false,
    simTime: 1,
    playerPosition: [0, 0, 0],
    skyVisible: true,
    interiorBuildingId: null
  });
  assert.ok(baseline, "baseline atmosphere applies");

  const baseSun = sunLight.intensity;
  const baseHemi = hemiLight.intensity;
  const baseEnv = scene.environmentIntensity;
  const baseExposure = renderer.toneMappingExposure;
  const baseFogColor = scene.fog?.color?.getHex();
  const baseFogDensity = scene.fog?.density;
  const baseBackground = scene.background?.getHex();

  const insideAtmo = skyLighting.update({
    clockPhase: 0.25,
    clockHour: 12,
    nightAmount: 0.12,
    mode: "exterior",
    reducedMotion: false,
    simTime: 2,
    playerPosition: [10.5, 0, -19],
    skyVisible: true,
    interiorBuildingId: "corner-pharmacy"
  });
  assert.ok(insideAtmo, "interior building change reapplies immediately");
  assert.notEqual(insideAtmo, baseline, "interior reapply returns a fresh atmosphere object");
  assert.equal(insideAtmo.sunIntensity, baseline.sunIntensity, "returned atmo sunIntensity is not mutated");
  assert.equal(insideAtmo.hemiIntensity, baseline.hemiIntensity, "returned atmo hemiIntensity is not mutated");
  assert.equal(insideAtmo.environmentIntensity, baseline.environmentIntensity, "returned atmo environmentIntensity is not mutated");
  assert.equal(insideAtmo.exposure, baseline.exposure, "returned atmo exposure is not mutated");

  assert.equal(sunLight.intensity, baseSun * 0.6);
  assert.equal(hemiLight.intensity, baseHemi * 0.65);
  assert.equal(scene.environmentIntensity, baseEnv * 0.45);
  assert.equal(renderer.toneMappingExposure, baseExposure, "toneMappingExposure unchanged by indoor scaling");
  assert.equal(scene.fog?.density, baseFogDensity, "fog density unchanged by indoor scaling");
  assert.equal(scene.fog?.color?.getHex(), baseFogColor, "fog color unchanged by indoor scaling");
  assert.equal(scene.background?.getHex(), baseBackground, "background unchanged by indoor scaling");

  const outsideAtmo = skyLighting.update({
    clockPhase: 0.25,
    clockHour: 12,
    nightAmount: 0.12,
    mode: "exterior",
    reducedMotion: false,
    simTime: 3,
    playerPosition: [6.5, 0, -19],
    skyVisible: true,
    interiorBuildingId: null
  });
  assert.ok(outsideAtmo, "exit reapplies immediately even without clock/night change");
  assert.equal(sunLight.intensity, baseSun, "sun intensity restores to exact outdoor value");
  assert.equal(hemiLight.intensity, baseHemi, "hemi intensity restores to exact outdoor value");
  assert.equal(scene.environmentIntensity, baseEnv, "environment intensity restores to exact outdoor value");
  assert.equal(renderer.toneMappingExposure, baseExposure);
  assert.equal(scene.fog?.density, baseFogDensity);
  assert.equal(scene.background?.getHex(), baseBackground);

  const cafeAtmo = skyLighting.update({
    clockPhase: 0.25,
    clockHour: 12,
    nightAmount: 0.12,
    mode: "exterior",
    reducedMotion: false,
    simTime: 4,
    playerPosition: [0, 0, -10],
    skyVisible: true,
    interiorBuildingId: "corner-cafe"
  });
  assert.ok(cafeAtmo, "other building id still triggers a normal atmosphere apply");
  assert.equal(sunLight.intensity, baseSun, "corner-cafe keeps sun at 1.0x");
  assert.equal(hemiLight.intensity, baseHemi, "corner-cafe keeps hemi at 1.0x");
  assert.equal(scene.environmentIntensity, baseEnv, "corner-cafe keeps env at 1.0x");

  const unknownAtmo = skyLighting.update({
    clockPhase: 0.25,
    clockHour: 12,
    nightAmount: 0.12,
    mode: "exterior",
    reducedMotion: false,
    simTime: 5,
    playerPosition: [0, 0, -10],
    skyVisible: true,
    interiorBuildingId: "empire-barber"
  });
  assert.ok(unknownAtmo, "unknown building id still triggers a normal atmosphere apply");
  assert.equal(sunLight.intensity, baseSun, "unknown building keeps sun at 1.0x");
  assert.equal(hemiLight.intensity, baseHemi, "unknown building keeps hemi at 1.0x");
  assert.equal(scene.environmentIntensity, baseEnv, "unknown building keeps env at 1.0x");

  // Smooth fade: partial dt lerps toward target, then converges without spamming atmosphere changes.
  const lerpStart = skyLighting.update({
    clockPhase: 0.25,
    clockHour: 12,
    nightAmount: 0.12,
    mode: "exterior",
    reducedMotion: false,
    simTime: 6,
    playerPosition: [10.5, 0, -19],
    skyVisible: true,
    interiorBuildingId: "corner-pharmacy",
    dt: 0.05
  });
  assert.ok(lerpStart, "entering pharmacy with dt applies atmosphere on interior change");
  assert.ok(sunLight.intensity < baseSun, "partial dt moves sun below outdoor baseline");
  assert.ok(sunLight.intensity > baseSun * 0.6, "partial dt has not snapped to pharmacy target yet");
  assert.ok(hemiLight.intensity < baseHemi && hemiLight.intensity > baseHemi * 0.65, "partial dt lerps hemi smoothly");
  assert.ok(scene.environmentIntensity < baseEnv && scene.environmentIntensity > baseEnv * 0.45, "partial dt lerps env smoothly");

  const lerpMid = skyLighting.update({
    clockPhase: 0.25,
    clockHour: 12,
    nightAmount: 0.12,
    mode: "exterior",
    reducedMotion: false,
    simTime: 6.05,
    playerPosition: [10.5, 0, -19],
    skyVisible: true,
    interiorBuildingId: "corner-pharmacy",
    dt: 0.05
  });
  assert.equal(lerpMid, null, "converging fade returns null when clock/night did not change");
  assert.ok(sunLight.intensity > baseSun * 0.6, "mid-lerp still above target");
  assert.ok(sunLight.intensity < baseSun * 0.92, "mid-lerp keeps moving toward target");

  // Omitted dt snaps instantly (deterministic/unit-test friendly).
  const snapOutside = skyLighting.update({
    clockPhase: 0.25,
    clockHour: 12,
    nightAmount: 0.12,
    mode: "exterior",
    reducedMotion: false,
    simTime: 7,
    playerPosition: [6.5, 0, -19],
    skyVisible: true,
    interiorBuildingId: null
  });
  assert.ok(snapOutside, "exit with omitted dt reapplies immediately");
  assert.equal(sunLight.intensity, baseSun, "omitted dt snaps sun back to outdoor baseline");
  assert.equal(hemiLight.intensity, baseHemi, "omitted dt snaps hemi back to outdoor baseline");
  assert.equal(scene.environmentIntensity, baseEnv, "omitted dt snaps env back to outdoor baseline");
});

test("buildArchitecture keeps per-building brick tint/roughness variation while sharing textures and trim/plinth materials", () => {
  const sharedData = {
    buildings: [
      { id: "b1", name: "Shop One", type: "store", side: "left", position: [-9.5, 5], size: [6, 12, 10], brick: [130, 72, 58], trim: [200, 170, 130], floors: 3 },
      { id: "b2", name: "Shop Two", type: "store", side: "right", position: [9.5, 5], size: [6, 12, 10], brick: [130, 72, 58], trim: [200, 170, 130], floors: 3 },
      { id: "b3", name: "Shop Three", type: "store", side: "left", position: [-9.5, -9], size: [6, 12, 10], brick: [148, 84, 66], trim: [212, 184, 144], floors: 3 }
    ]
  };
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const unitPlaneGeo = new THREE.PlaneGeometry(1, 1);
  const windowVariants = [0, 1, 2].map(() => ({ map: null, emissiveMap: null, roughnessMap: null }));
  const windowMaterials = createWindowMaterials(THREE, windowVariants);
  const emptyTriplet = { map: null, bumpMap: null, roughnessMap: null };
  const materialCache = new Map();
  const disposables = [];

  const parentA = new THREE.Group();
  const parentB = new THREE.Group();
  buildArchitecture({
    THREE, parent: parentA, disposables, data: sharedData, homes: [],
    brickTex: emptyTriplet, sidewalkTex: emptyTriplet, stoneTex: emptyTriplet,
    edgeShadowTex: null, windowMaterials, unitBoxGeo, unitPlaneGeo, materialCache
  });
  buildArchitecture({
    THREE, parent: parentB, disposables, data: sharedData, homes: [],
    brickTex: emptyTriplet, sidewalkTex: emptyTriplet, stoneTex: emptyTriplet,
    edgeShadowTex: null, windowMaterials, unitBoxGeo, unitPlaneGeo, materialCache
  });

  const massA2 = parentA.getObjectByName("building-mass-b2");
  const massA3 = parentA.getObjectByName("building-mass-b3");
  const massB2 = parentB.getObjectByName("building-mass-b2");
  assert.ok(massA2 && massA3 && massB2);
  assert.notEqual(massA2.material, massA3.material, "distinct buildings get per-building brick material variation");
  assert.notEqual(massA2.material, massB2.material, "separate block build uses its own per-building material instance");
  assert.equal(massA2.material.vertexColors, true, "brick material uses per-building vertex colors");
  assert.ok(massA2.geometry.getAttribute("color"), "building mass bakes tint into vertex colors");
  // Shared textures (zero extra VRAM) — maps are the same references.
  assert.equal(massA2.material.map, massA3.material.map);
  assert.equal(massA2.material.roughnessMap, massA3.material.roughnessMap);
  const roughnesses = [massA2, massA3, massB2].map(m => m.material.roughness);
  assert.ok(new Set(roughnesses.map(v => v.toFixed(4))).size >= 2, "roughness varies across buildings");

  const plinthsA = parentA.getObjectByName("building-plinths");
  const plinthsB = parentB.getObjectByName("building-plinths");
  assert.ok(plinthsA?.isInstancedMesh && plinthsB?.isInstancedMesh);
  assert.equal(plinthsA.material, plinthsB.material, "shared plinth material is reused via materialCache");

  const trimA = parentA.getObjectByName("building-trim-courses");
  const trimB = parentB.getObjectByName("building-trim-courses");
  assert.ok(trimA?.isInstancedMesh && trimB?.isInstancedMesh);
  assert.equal(trimA.material, trimB.material, "shared trim material is reused via materialCache");

  const cachedMats = [...materialCache.values()];
  for (const mat of cachedMats) {
    assert.equal(disposables.filter(d => d === mat).length, 1, "each cached material is registered once in disposables");
  }

  disposeSceneResources(parentA, disposables);
  disposeSceneResources(parentB, []);
  unitBoxGeo.dispose();
  unitPlaneGeo.dispose();
  for (const mat of windowMaterials) mat.dispose();
});

test("localModels uses streetSurfaceY(x), never mutates source root, and serializes concurrent place() loads", async () => {
  function makeMockRoot() {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff });
    mat.name = "LampGlass";
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.0, 0.4), mat);
    mesh.position.set(0, 1.0, 0);
    group.add(mesh);
    group.position.set(3, 4, 5);
    group.scale.set(2, 2, 2);
    group.rotation.y = 0.7;
    return group;
  }

  const standaloneRoot = makeMockRoot();
  const proto = prepareLocalModelPrototype(THREE, standaloneRoot, { targetHeight: 4.0, yaw: 0.5 });
  assert.ok(proto);
  assert.deepEqual(standaloneRoot.position.toArray(), [3, 4, 5], "source root position stays untouched");
  assert.deepEqual(standaloneRoot.scale.toArray(), [2, 2, 2], "source root scale stays untouched");
  assert.equal(standaloneRoot.rotation.y, 0.7, "source root rotation stays untouched");
  assert.notEqual(proto.root, standaloneRoot, "prepared prototype uses a clone");
  standaloneRoot.children[0].geometry.dispose();
  standaloneRoot.children[0].material.dispose();

  const cachedRoots = new Map();
  const loadCalls = new Map();
  const placer = createBrooklynLocalModelPlacer({
    THREE,
    enabled: true,
    assetLoader: {
      async loadOptionalGltf(id) {
        loadCalls.set(id, (loadCalls.get(id) || 0) + 1);
        await new Promise(resolve => setTimeout(resolve, 10));
        if (!cachedRoots.has(id)) cachedRoots.set(id, makeMockRoot());
        return cachedRoots.get(id);
      }
    }
  });

  const parentA = new THREE.Group();
  const parentB = new THREE.Group();
  const streetProps = {
    furniture: { lamp: [{ position: [-6.0, 0, 2] }, { position: [0.0, 0, 2] }] },
    proceduralMeshes: { lamp: [{ visible: true }] }
  };
  const customSurfaceY = x => (Math.abs(x) < 1 ? 0.02 : 0.31);

  const [resA, resB] = await Promise.all([
    placer.place({ parent: parentA, streetProps, streetSurfaceY: customSurfaceY }),
    placer.place({ parent: parentB, streetProps })
  ]);

  assert.equal(resA.placed, 2);
  assert.equal(resB.placed, 2);
  for (const model of BROOKLYN_LOCAL_MODELS.filter(m => m.propType === "lamp")) {
    assert.equal(loadCalls.get(model.id), 1, `concurrent place() loads ${model.id} exactly once`);
  }
  assert.equal(parentA.children[0].position.y, 0.31, "sidewalk prop honors streetSurfaceY(x)");
  assert.equal(parentA.children[1].position.y, 0.02, "roadway prop honors streetSurfaceY(x)");
  assert.equal(parentB.children[0].position.y, 0.18, "omitted streetSurfaceY falls back to 0.18");

  for (const root of cachedRoots.values()) {
    assert.deepEqual(root.position.toArray(), [3, 4, 5], "concurrent place() never mutates cached root position");
    assert.deepEqual(root.scale.toArray(), [2, 2, 2], "concurrent place() never mutates cached root scale");
    assert.equal(root.rotation.y, 0.7, "concurrent place() never mutates cached root rotation");
  }

  placer.dispose();
  disposeSceneResources(parentA, []);
  disposeSceneResources(parentB, []);
  for (const root of cachedRoots.values()) disposeSceneResources(root, []);
});

test("buildVehicles tracks owned geometries/materials, skips shared contact shadow, and disposes idempotently", () => {
  const parent = new THREE.Group();
  const disposables = [];
  const sharedShadowGeo = new THREE.PlaneGeometry(1, 1);
  const sharedShadowMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  let shadowGeoDisposed = 0;
  let shadowMatDisposed = 0;
  sharedShadowGeo.addEventListener("dispose", () => { shadowGeoDisposed += 1; });
  sharedShadowMat.addEventListener("dispose", () => { shadowMatDisposed += 1; });

  const vehicles = buildVehicles({
    THREE,
    parent,
    data: atlanticData,
    contactShadowMaterial: sharedShadowMat,
    contactShadowGeometry: sharedShadowGeo,
    includeAmbient: true,
    disposables
  });

  assert.ok(parent.children.length > 0);
  assert.ok(disposables.length > 0);
  assert.equal(disposables.includes(sharedShadowGeo), false, "shared shadow geometry is excluded");
  assert.equal(disposables.includes(sharedShadowMat), false, "shared shadow material is excluded");
  assert.equal(new Set(disposables).size, disposables.length, "no duplicate vehicle disposables registered");

  const disposeCounts = new Map();
  for (const item of disposables) {
    disposeCounts.set(item, 0);
    item.addEventListener?.("dispose", () => disposeCounts.set(item, disposeCounts.get(item) + 1));
  }

  const firstCount = vehicles.dispose();
  assert.equal(firstCount, disposables.length);
  assert.equal(parent.children.length, 0, "vehicles.dispose() removes all vehicle objects from parent");
  assert.equal(shadowGeoDisposed, 0, "shared contact shadow geometry stays intact");
  assert.equal(shadowMatDisposed, 0, "shared contact shadow material stays intact");
  for (const [, count] of disposeCounts) assert.equal(count, 1, "each owned resource disposes once");

  const secondCount = vehicles.dispose();
  assert.equal(secondCount, 0, "repeat vehicles.dispose() is a no-op");
  for (const [, count] of disposeCounts) assert.equal(count, 1, "repeat dispose never double-disposes");

  sharedShadowGeo.dispose();
  sharedShadowMat.dispose();
  assert.equal(shadowGeoDisposed, 1);
  assert.equal(shadowMatDisposed, 1);
});
