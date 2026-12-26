import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import * as CANNON from "../public/vendor/cannon-es/cannon-es.js";
import * as THREE from "../public/vendor/three/build/three.module.js";
import { buildActors } from "../public/src/three/brooklyn-actors.js";
import { buildArchitecture, createWindowMaterials } from "../public/src/three/brooklyn-architecture.js";
import { buildStreetProps, createVinylCrateMesh } from "../public/src/three/brooklyn-street-props.js";
import { buildVehicles } from "../public/src/three/brooklyn-vehicles.js";
import { createSkyLighting } from "../public/src/three/brooklyn-sky-lighting.js";
import { buildParallelAlleyway, buildRearConnector } from "../public/src/three/brooklyn-parallel-block.js";
import { createBrooklynSceneAdapter } from "../public/src/three/brooklyn-scene-adapter.js";
import { disposeSceneResources } from "../public/src/three/disposal.js";

const ROOT = process.cwd();
const atlanticData = JSON.parse(
  fs.readFileSync(path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"), "utf8")
);
const greenpointData = JSON.parse(
  fs.readFileSync(path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/greenpoint.json"), "utf8")
);

function makeCanvasMock() {
  const grad = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get: (_, key) => {
      if (key === "createLinearGradient" || key === "createRadialGradient") return () => grad;
      if (key === "createImageData") return (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
      return () => {};
    }
  });
  return { width: 0, height: 0, getContext: kind => (kind === "2d" ? ctx : null) };
}

function withCanvasDocument(fn) {
  const prev = globalThis.document;
  globalThis.document = { baseURI: "", createElement: tag => (tag === "canvas" ? makeCanvasMock() : null) };
  const origWarn = console.warn;
  console.warn = () => {};
  try {
    return fn();
  } finally {
    console.warn = origWarn;
    if (prev === undefined) delete globalThis.document;
    else globalThis.document = prev;
  }
}

test("static residents merge into 1 vertex-colored body mesh + head with <= 1 shadow caster and shared material", () => {
  withCanvasDocument(() => {
    const parent = new THREE.Group();
    const scene = new THREE.Group();
    const disposables = [];
    const actors = buildActors({
      THREE,
      parent,
      scene,
      data: atlanticData,
      streetSurfaceY: () => 0.18,
      contactShadowMaterial: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5 }),
      contactShadowGeometry: new THREE.PlaneGeometry(1, 1),
      disposables,
      includeHeroVignettes: true
    });

    const bodies = [];
    parent.traverse(obj => {
      if (obj.isMesh && obj.name === "person-body") bodies.push(obj);
    });
    const expectedStatic = atlanticData.people.filter(p => !p.patrol).length;
    assert.equal(bodies.length, expectedStatic);
    const sharedMat = bodies[0].material;
    assert.equal(sharedMat.vertexColors, true);
    for (const body of bodies) {
      assert.equal(body.material, sharedMat, "all static residents share one body material");
      assert.ok(body.geometry.getAttribute("color"), "body geometry has baked vertex colors");
      assert.equal(body.castShadow, true);
      const residentGroup = body.parent;
      let casters = 0;
      residentGroup.traverse(child => {
        if (child.isMesh && child.castShadow) casters += 1;
      });
      assert.equal(casters, 1, "each static resident casts at most 1 shadow");
    }

    // Patrol walkers keep animated limbs while casting only torso + 2 trouser shadows (3 each).
    const patrolGroups = [];
    parent.traverse(obj => {
      if (obj.name === "person-patrol") patrolGroups.push(obj);
    });
    assert.ok(patrolGroups.length > 0);
    for (const pg of patrolGroups) {
      let casters = 0;
      pg.traverse(child => {
        if (child.isMesh && child.castShadow) casters += 1;
      });
      assert.equal(casters, 3, "patrol walker casts torso + 2 leg shadows only");
    }

    // Smoke-test step animation (breathing + head turn + smoker arm).
    actors.step({ eyePos: [0, 1.65, 0], dt: 0.016, clockHour: 12, simTime: 2.5, reducedMotion: false, mode: "exterior" });
    disposeSceneResources(parent, disposables);
    disposeSceneResources(scene, []);
  });
});

test("alley clutter is instanced and zone boundary paint quads are merged into one vertex-colored mesh", () => {
  withCanvasDocument(() => {
    const parent = new THREE.Group();
    const disposables = [];
    const emptyTriplet = { map: null, bumpMap: null, roughnessMap: null };
    const windowMaterials = createWindowMaterials(THREE, [emptyTriplet, emptyTriplet, emptyTriplet]);

    buildStreetProps({
      THREE,
      parent,
      data: atlanticData,
      disposables,
      homes: atlanticData.homes || [],
      streetIdentity: atlanticData.streetIdentity || {},
      street: atlanticData.street,
      streetSurfaceY: () => 0.18,
      asphaltTex: emptyTriplet,
      barkTex: emptyTriplet,
      foliageTex: null,
      woodTex: emptyTriplet,
      windowMaterials,
      contactShadowMaterial: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5 }),
      contactShadowGeometry: new THREE.PlaneGeometry(1, 1),
      unitBoxGeo: new THREE.BoxGeometry(1, 1, 1),
      unitPlaneGeo: new THREE.PlaneGeometry(1, 1)
    });

    const clutter = parent.getObjectByName("alley-clutter-instanced");
    const iron = parent.getObjectByName("alley-fence-iron-instanced");
    const trim = parent.getObjectByName("alley-corner-trim-instanced");
    assert.ok(clutter?.isInstancedMesh, "alley clutter uses InstancedMesh");
    assert.ok(iron?.isInstancedMesh, "alley fence/gate iron uses InstancedMesh");
    assert.ok(trim?.isInstancedMesh, "alley corner trim uses InstancedMesh");
    const totalAlleyInstances = clutter.count + iron.count + trim.count;
    assert.ok(totalAlleyInstances > 40, `expected batched alley clutter, got ${totalAlleyInstances}`);
    assert.ok(clutter.instanceColor, "alley clutter carries per-instance colors");

    const paintMeshes = [];
    parent.traverse(obj => {
      if (obj.isMesh && obj.name === "zone-boundary-paint") paintMeshes.push(obj);
    });
    assert.equal(paintMeshes.length, 1, "zone boundary paint quads merge into 1 mesh");
    assert.equal(paintMeshes[0].material.vertexColors, true);
    assert.ok(paintMeshes[0].geometry.getAttribute("color"), "merged paint quads have vertex colors");
    assert.ok(paintMeshes[0].geometry.getAttribute("position").count >= 12);

    const crate = createVinylCrateMesh(THREE, emptyTriplet);
    const crateMeshes = crate.children.filter(c => c.isMesh);
    assert.equal(crateMeshes.length, 2, "vinyl crate merges into 1 wood mesh + 1 vertex-colored sleeves mesh");
    assert.equal(crateMeshes[0].material.userData?.brooklynLocalPbrSurface, "wood");
    assert.equal(crateMeshes[1].material.vertexColors, true);

    disposeSceneResources(parent, disposables);
    disposeSceneResources(crate, []);
    for (const wm of windowMaterials) wm.dispose();
  });
});

test("architecture varies facade tint/roughness across brick and stone families while sharing textures and masses stay hideable", () => {
  withCanvasDocument(() => {
    const parent = new THREE.Group();
    const disposables = [];
    const emptyTriplet = { map: null, bumpMap: null, roughnessMap: null };
    const windowMaterials = createWindowMaterials(THREE, [emptyTriplet, emptyTriplet, emptyTriplet]);
    const arch = buildArchitecture({
      THREE,
      parent,
      disposables,
      data: atlanticData,
      homes: atlanticData.homes || [],
      streetIdentity: atlanticData.streetIdentity || {},
      brickTex: emptyTriplet,
      sidewalkTex: emptyTriplet,
      stoneTex: emptyTriplet,
      edgeShadowTex: null,
      windowMaterials,
      unitBoxGeo: new THREE.BoxGeometry(1, 1, 1),
      unitPlaneGeo: new THREE.PlaneGeometry(1, 1),
      materialCache: new Map()
    });

    const masses = [...arch.buildingMasses.values()].filter(m => m.name.startsWith("building-mass-"));
    assert.ok(masses.length >= 6);
    const brickMasses = masses.filter(m => m.userData.facadeSurface === "brick");
    const stoneMasses = masses.filter(m => m.userData.facadeSurface === "stone");
    assert.ok(brickMasses.length >= 1, "a subset keeps red brick");
    assert.ok(stoneMasses.length >= 1, "other buildings use stone/plaster facades");
    assert.ok(brickMasses.length < masses.length, "red brick is no longer uniform");
    const styles = new Set(masses.map(m => m.userData.facadeStyle));
    assert.ok(styles.size >= 3, "distinct period facade styles are assigned");
    // Per-building materials for subtle tint/roughness variety, textures shared per family.
    const mats = new Set(masses.map(m => m.material));
    assert.ok(mats.size >= 3, "facade masses use per-building material variation");
    for (const family of [brickMasses, stoneMasses]) {
      const expectedSurface = family[0].userData.facadeSurface;
      const first = family[0].material;
      assert.equal(first.vertexColors, true);
      assert.equal(first.userData?.brooklynLocalPbrSurface, expectedSurface);
      for (const mass of family) {
        assert.ok(mass.geometry.parameters?.width > 0, "BoxGeometry parameters stay intact for interior culling");
        assert.ok(mass.geometry.getAttribute("color"), "per-building facade tint baked into vertex colors");
        assert.equal(mass.material.map, first.map, `${expectedSurface} texture shared`);
        assert.equal(mass.material.roughnessMap, first.roughnessMap, `${expectedSurface} roughness map shared`);
      }
    }
    const roughnesses = new Set(masses.map(m => m.material.roughness.toFixed(4)));
    assert.ok(roughnesses.size >= 2, "roughness varies across buildings");

    // Individual mass hiding (used by showInteriorForHome) leaves siblings visible.
    brickMasses[0].visible = false;
    assert.equal(brickMasses[0].visible, false);
    assert.equal(brickMasses[1].visible, true);

    const plinths = parent.getObjectByName("building-plinths");
    const trims = parent.getObjectByName("building-trim-courses");
    assert.ok(plinths?.isInstancedMesh && plinths.instanceColor);
    assert.equal(plinths.material.userData?.brooklynLocalPbrSurface, "stone");
    assert.ok(trims?.isInstancedMesh && trims.instanceColor);

    disposeSceneResources(parent, disposables);
    for (const wm of windowMaterials) wm.dispose();
  });
});

test("hero sedan preserves wheels, lights, cockpit toggle, and reduces mesh count with idempotent dispose", () => {
  const parent = new THREE.Group();
  const disposables = [];
  const vehicles = buildVehicles({ THREE, parent, data: atlanticData, includeAmbient: false, disposables });
  assert.ok(vehicles.heroRig);
  assert.equal(vehicles.heroRig.wheels.length, 4);
  for (const wheel of vehicles.heroRig.wheels) {
    assert.equal(wheel.children.length, 3, "each wheel merges spokes + cap into 3 meshes");
  }
  assert.ok(vehicles.heroRig.headMat);
  assert.ok(vehicles.heroRig.tailMat);
  assert.ok(parent.getObjectByName("hero-sedan-body"));
  assert.ok(parent.getObjectByName("hero-sedan-windshield"));

  let visibleMeshes = 0;
  vehicles.heroRig.group.traverse(obj => {
    if (!obj.isMesh) return;
    let vis = true;
    for (let o = obj; o; o = o.parent) if (o.visible === false) { vis = false; break; }
    if (vis) visibleMeshes += 1;
  });
  assert.ok(visibleMeshes <= 24, `expected hero sedan visible meshes <= 24, got ${visibleMeshes}`);

  const disposedFirst = vehicles.dispose();
  assert.ok(disposedFirst > 0);
  assert.equal(vehicles.dispose(), 0, "repeat vehicles.dispose() is idempotent");
});

test("unified exterior PointLight pool caps scene at <= 4 PointLights and attaches fixtures dynamically", () => {
  const scene = new THREE.Scene();
  const disposables = [];
  const parent = new THREE.Group();
  const emptyTex = { map: null, bumpMap: null, roughnessMap: null };

  const alley = buildParallelAlleyway({ THREE, parent, disposables, brickTex: emptyTex, sidewalkTex: emptyTex });
  const rear = buildRearConnector({ THREE, parent, disposables, street: atlanticData.street });
  assert.equal(alley.sconceLights.length, 0, "alley sconces use pooled fixtures instead of dedicated PointLights");
  assert.equal(alley.lightFixtures.length, 3);
  assert.equal(rear.lightFixtures.length, 2);

  let directPointLights = 0;
  parent.traverse(obj => { if (obj.isPointLight) directPointLights += 1; });
  assert.equal(directPointLights, 0);

  const skyLighting = createSkyLighting({ THREE, scene, data: atlanticData, initialNightAmount: 0.8 });
  skyLighting.setLampPositions([
    { position: [-6, 0, 10] },
    { position: [6, 0, -20] },
    ...alley.lightFixtures,
    ...rear.lightFixtures
  ]);
  const poolLights = scene.children.filter(obj => obj.isPointLight);
  assert.equal(poolLights.length, 4, "pool creates exactly 4 PointLights for all exterior fixtures");

  // Moving near the alley selects the alley sconces with non-zero intensity.
  skyLighting.update({ clockPhase: 0.8, nightAmount: 0.8, mode: "exterior", playerPosition: [13, 1.65, -1] });
  assert.ok(poolLights.some(l => l.intensity > 0 && Math.abs(l.position.z - (-1.58)) < 0.1));

  // Entering an interior zeroes all pooled exterior lights.
  skyLighting.update({ clockPhase: 0.8, nightAmount: 0.8, mode: "interior", playerPosition: [13, 1.65, -1] });
  assert.ok(poolLights.every(l => l.intensity === 0));

  disposeSceneResources(scene, []);
  disposeSceneResources(parent, disposables);
});

test("full Brooklyn exterior scene (Atlantic + Greenpoint) stays lean with <= 4 PointLights", () => {
  withCanvasDocument(() => {
    const adapter = createBrooklynSceneAdapter({ THREE, CANNON, Sky: null, renderer: null, data: atlanticData, siblingData: greenpointData });
    let pointLights = 0;
    let visRenderables = 0;
    let visShadowCasters = 0;
    adapter.scene.traverse(obj => {
      if (obj.isPointLight) pointLights += 1;
      if (!obj.isMesh && !obj.isPoints && !obj.isSprite) return;
      for (let o = obj; o; o = o.parent) if (o.visible === false) return;
      visRenderables += 1;
      if (obj.castShadow) visShadowCasters += 1;
    });
    assert.ok(pointLights <= 4, `expected <= 4 exterior PointLights, got ${pointLights}`);
    assert.ok(visRenderables < 700, `expected < 700 visible renderables, got ${visRenderables}`);
    assert.ok(visShadowCasters < 180, `expected < 180 visible shadow casters, got ${visShadowCasters}`);
    adapter.dispose();
  });
});
