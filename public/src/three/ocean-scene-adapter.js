// Realistic Three.js ocean vertical slice for real-world:ocean:harbor-reef-dive.
// Reuses existing pure simulation modules (underwater-scene, fish-schooling,
// submarine-controller, camera-rig, underwater-meshes, vehicle-contract).

import { buildUnderwaterZone, getDepthLighting } from "../biomes/underwater-scene.js";
import { createFishSchool, stepFishSchool } from "../biomes/fish-schooling.js";
import { createRng } from "../biomes/rng.js";
import {
  createSubmarineState,
  getFloodlightDescriptor,
  getSubmarineCameraHints,
  startSonarPing,
  stepSonar,
  stepSubmarine
} from "../vehicles/submarine-controller.js";
import {
  createCameraRigState,
  getCameraPose,
  setCameraMode,
  stepCameraRig
} from "../camera/camera-rig.js";
import {
  buildCoralClusterMesh,
  buildFishBodyMesh,
  buildKelpFrondMesh,
  buildShipwreckMesh,
  buildTerrainMesh,
  buildVentChimneyMesh
} from "../expansion-meshes/underwater-meshes.js";
import { normalizeControlInput } from "../vehicles/vehicle-contract.js";
import { normalizePortalList } from "./portal-normalizer.js";
import { disposeSceneResources } from "./disposal.js";
import {
  createCausticsTexture,
  createCoralTextures,
  createRustedSteelTextures,
  createSeafloorPbrTextures,
  createSoftParticleTexture,
  createSubmarineHullTextures,
  createWeatheredWoodTextures
} from "./procedural-pbr.js";

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function toThreeGeometry(THREE, pureMesh, { includeSway = false, includeBoneWeight = false } = {}) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pureMesh.positions), 3));
  if (pureMesh.normals?.length) {
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(pureMesh.normals), 3));
  }
  if (pureMesh.uvs?.length) {
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(pureMesh.uvs), 2));
  }
  if (pureMesh.colors?.length) {
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(pureMesh.colors), 3));
  }
  if (pureMesh.indices?.length) {
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(pureMesh.indices), 1));
  }
  if (!pureMesh.normals?.length) {
    geo.computeVertexNormals();
  }

  const vertexCount = pureMesh.vertexCount ?? Math.floor(pureMesh.positions.length / 3);
  if (includeSway) {
    // Use per-vertex swayWeights when present (e.g., kelp fronds), otherwise fall back
    // to uv.y or normalized height so coral clusters also sway gracefully.
    if (pureMesh.swayWeights && pureMesh.swayWeights.length === vertexCount) {
      geo.setAttribute("aSwayWeight", new THREE.BufferAttribute(new Float32Array(pureMesh.swayWeights), 1));
    } else if (pureMesh.uvs && pureMesh.uvs.length >= vertexCount * 2) {
      const weights = new Float32Array(vertexCount);
      for (let i = 0; i < vertexCount; i += 1) {
        weights[i] = clamp(pureMesh.uvs[i * 2 + 1], 0, 1);
      }
      geo.setAttribute("aSwayWeight", new THREE.BufferAttribute(weights, 1));
    } else {
      const minY = pureMesh.bounds?.min?.[1] ?? 0;
      const maxY = pureMesh.bounds?.max?.[1] ?? 1;
      const span = Math.max(1e-4, maxY - minY);
      const weights = new Float32Array(vertexCount);
      for (let i = 0; i < vertexCount; i += 1) {
        weights[i] = clamp((pureMesh.positions[i * 3 + 1] - minY) / span, 0, 1);
      }
      geo.setAttribute("aSwayWeight", new THREE.BufferAttribute(weights, 1));
    }
  }

  if (includeBoneWeight) {
    const bw = pureMesh.boneWeights && pureMesh.boneWeights.length === vertexCount
      ? new Float32Array(pureMesh.boneWeights)
      : new Float32Array(vertexCount);
    geo.setAttribute("aBoneWeight", new THREE.BufferAttribute(bw, 1));
  }

  geo.computeBoundingSphere();
  return geo;
}

function attachCausticsShader(material, causticsUniforms) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uCausticsTex = causticsUniforms.uCausticsTex;
    shader.uniforms.uCausticsTime = causticsUniforms.uTime;
    shader.uniforms.uCausticsIntensity = causticsUniforms.uCausticsIntensity;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vCausticWorldPos;
        varying vec3 vCausticWorldNormal;`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        vec4 cwp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          cwp = instanceMatrix * cwp;
        #endif
        cwp = modelMatrix * cwp;
        vCausticWorldPos = cwp.xyz;
        vec3 cwn = objectNormal;
        #ifdef USE_INSTANCING
          cwn = mat3( instanceMatrix ) * cwn;
        #endif
        vCausticWorldNormal = normalize( mat3( modelMatrix ) * cwn );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D uCausticsTex;
        uniform float uCausticsTime;
        uniform float uCausticsIntensity;
        varying vec3 vCausticWorldPos;
        varying vec3 vCausticWorldNormal;`
      )
      .replace(
        "#include <dithering_fragment>",
        `
        vec2 cUv1 = vCausticWorldPos.xz * 0.055 + vec2(uCausticsTime * 0.028, uCausticsTime * 0.017);
        vec2 cUv2 = vCausticWorldPos.xz * 0.072 - vec2(uCausticsTime * 0.021, -uCausticsTime * 0.024);
        float c1 = texture2D(uCausticsTex, cUv1).r;
        float c2 = texture2D(uCausticsTex, cUv2).g;
        float caustic = min(c1, c2) * 1.45 + (c1 + c2) * 0.14;
        float upFacing = smoothstep(0.05, 0.72, vCausticWorldNormal.y);
        float depthFade = exp(-max(0.0, -vCausticWorldPos.y) * 0.032);
        vec3 causticGlow = vec3(0.42, 0.92, 0.96) * caustic * upFacing * depthFade * uCausticsIntensity * 0.82;
        gl_FragColor.rgb += causticGlow;
        #include <dithering_fragment>`
      );
  };
  material.customProgramCacheKey = () => "mulyon-underwater-caustics-v1";
}

function attachSwayShader(material, swayUniforms) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uSwayTime = swayUniforms.uTime;
    shader.uniforms.uSwayScale = swayUniforms.uSwayScale;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float aSwayWeight;
        uniform float uSwayTime;
        uniform float uSwayScale;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float phase = 0.0;
        #ifdef USE_INSTANCING
          phase = instanceMatrix[3][0] * 0.37 + instanceMatrix[3][2] * 0.29;
        #endif
        float wave = sin(uSwayTime * 1.35 + phase + position.y * 0.7);
        float drift = cos(uSwayTime * 0.92 + phase * 1.3 + position.y * 0.5);
        transformed.x += wave * aSwayWeight * 0.22 * uSwayScale;
        transformed.z += drift * aSwayWeight * 0.14 * uSwayScale;`
      );
  };
  material.customProgramCacheKey = () => "mulyon-underwater-sway-v1";
}

function attachFishTailShader(material, fishUniforms) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uFishTime = fishUniforms.uTime;
    shader.uniforms.uFishScale = fishUniforms.uScale;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float aBoneWeight;
        uniform float uFishTime;
        uniform float uFishScale;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float fPhase = 0.0;
        #ifdef USE_INSTANCING
          fPhase = instanceMatrix[3][0] * 1.1 + instanceMatrix[3][2] * 0.85;
        #endif
        float wag = sin(uFishTime * 9.5 + fPhase) * 0.11 * aBoneWeight * uFishScale;
        transformed.x += wag;`
      );
  };
  material.customProgramCacheKey = () => "mulyon-fish-wag-v1";
}

function buildSubmarineGroup(THREE, hullTex, disposables) {
  const root = new THREE.Group();
  root.name = "player-submarine";

  const hullMat = new THREE.MeshStandardMaterial({
    map: hullTex.map,
    bumpMap: hullTex.bumpMap,
    bumpScale: 0.025,
    metalness: 0.35,
    roughness: 0.38
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x223038,
    metalness: 0.72,
    roughness: 0.34
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xe6edf2,
    metalness: 0.45,
    roughness: 0.35
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x8be8f8,
    metalness: 0.16,
    roughness: 0.08,
    transparent: true,
    opacity: 0.42,
    emissive: new THREE.Color(0x164a58),
    emissiveIntensity: 0.55
  });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xe8fbff });
  const tailBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff6b52 });
  disposables.push(hullMat, darkMetalMat, trimMat, glassMat, lampGlowMat, tailBeaconMat);

  // Main cylindrical pressure hull (oriented along -Z forward)
  const hullGeo = new THREE.CapsuleGeometry(0.92, 2.7, 12, 24);
  hullGeo.rotateX(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  root.add(hull);

  // Acrylic bow observation dome
  const domeGeo = new THREE.SphereGeometry(0.76, 20, 16);
  const dome = new THREE.Mesh(domeGeo, glassMat);
  dome.position.set(0, 0.05, -1.92);
  root.add(dome);

  // Warm interior cockpit instrument glow inside dome
  const cockpitGlow = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.25, 0.25), new THREE.MeshBasicMaterial({ color: 0x52d6c8 }));
  cockpitGlow.position.set(0, -0.15, -1.62);
  root.add(cockpitGlow);

  // Outer bow ring bezel
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.08, 12, 28), darkMetalMat);
  bezel.position.set(0, 0.05, -1.78);
  root.add(bezel);

  // Lower keel skid rails
  for (const side of [-0.62, 0.62]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 10), darkMetalMat);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(side, -0.98, -0.1);
    root.add(skid);
    for (const zOff of [-0.95, 0.8]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.14), darkMetalMat);
      strut.position.set(side, -0.82, zOff);
      root.add(strut);
    }
  }

  // Conning tower sail
  const sail = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.85, 16), hullMat);
  sail.position.set(0, 1.05, -0.15);
  sail.scale.set(0.78, 1, 1.6);
  sail.castShadow = true;
  root.add(sail);

  const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.12, 16), trimMat);
  hatch.position.set(0, 1.5, -0.15);
  root.add(hatch);

  // Mast / periscope antenna
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.68, 8), darkMetalMat);
  mast.position.set(0, 1.82, -0.22);
  root.add(mast);

  // Side hydroplane dive fins
  const finGeo = new THREE.BoxGeometry(1.15, 0.09, 0.58);
  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(finGeo, darkMetalMat);
    fin.position.set(side * 1.16, -0.04, 0.05);
    fin.rotation.z = side * -0.06;
    fin.castShadow = true;
    root.add(fin);
  }

  // Tail stabilizer fins
  const tailV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.35, 0.72), darkMetalMat);
  tailV.position.set(0, 0, 2.02);
  root.add(tailV);
  const tailH = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.08, 0.62), darkMetalMat);
  tailH.position.set(0, 0, 2.02);
  root.add(tailH);

  // Shrouded propeller housing + spinning blade group
  const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.06, 10, 24), darkMetalMat);
  shroud.position.set(0, 0, 2.28);
  root.add(shroud);

  const propeller = new THREE.Group();
  propeller.position.set(0, 0, 2.28);
  const hub = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 10), trimMat);
  hub.rotation.x = Math.PI / 2;
  propeller.add(hub);
  for (let i = 0; i < 4; i += 1) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.36, 0.03), trimMat);
    blade.rotation.z = (i * Math.PI) / 2;
    blade.position.set(Math.sin((i * Math.PI) / 2) * 0.22, Math.cos((i * Math.PI) / 2) * 0.22, 0);
    blade.rotation.y = 0.42;
    propeller.add(blade);
  }
  root.add(propeller);

  // Twin bow floodlight housings + glowing lenses
  for (const side of [-0.62, 0.62]) {
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.26, 12), darkMetalMat);
    housing.rotation.x = Math.PI / 2;
    housing.position.set(side, -0.45, -1.68);
    root.add(housing);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.1, 14), lampGlowMat);
    lens.position.set(side, -0.45, -1.82);
    lens.rotation.y = Math.PI;
    root.add(lens);
  }

  // Rear safety strobe
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), tailBeaconMat);
  beacon.position.set(0, 1.56, 0.15);
  root.add(beacon);

  return { group: root, propeller, beacon };
}

function buildHarborDock(THREE, dockSpec, woodTex, disposables) {
  const group = new THREE.Group();
  group.name = "harbor-dive-dock";
  const [dx, dy, dz] = dockSpec.position;
  const groundY = dockSpec.groundY ?? -30;

  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.06,
    roughnessMap: woodTex.roughnessMap,
    roughness: 0.88,
    metalness: 0.05
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x3b4d56, metalness: 0.68, roughness: 0.42 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffd066 });
  disposables.push(woodMat, metalMat, beaconMat);

  // Pier deck platform near surface
  const deck = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.65, 10.5), woodMat);
  deck.position.set(dx, dy, dz);
  deck.receiveShadow = true;
  deck.castShadow = true;
  group.add(deck);

  // 4 grounded pilings reaching from deck to seafloor
  const pilingHeight = Math.max(4, dy - groundY + 2);
  for (const ox of [-4.4, 4.4]) {
    for (const oz of [-4.4, 4.4]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, pilingHeight, 10), woodMat);
      piling.position.set(dx + ox, groundY + pilingHeight / 2 - 0.8, dz + oz);
      piling.castShadow = true;
      piling.receiveShadow = true;
      group.add(piling);
    }
  }

  // Hanging yellow dive ladder
  for (const ox of [-0.55, 0.55]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 7, 8), metalMat);
    rail.position.set(dx + ox, dy - 3.6, dz - 5.3);
    group.add(rail);
  }
  for (let r = 0; r < 10; r += 1) {
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.1, 8), beaconMat);
    rung.rotation.z = Math.PI / 2;
    rung.position.set(dx, dy - 0.6 - r * 0.68, dz - 5.3);
    group.add(rung);
  }

  // Guiding underwater dock lantern lights
  for (const ox of [-4.4, 4.4]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), beaconMat);
    lamp.position.set(dx + ox, dy - 0.6, dz - 4.4);
    group.add(lamp);
  }

  return group;
}

function buildSurfaceReturnPortal(THREE, portal, disposables) {
  const group = new THREE.Group();
  group.name = `portal-${portal.id}`;
  const [px, py, pz] = portal.position3D;

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x62f2de,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide
  });
  const outerRingMat = new THREE.MeshBasicMaterial({
    color: 0xf4c86a,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide
  });
  const ladderMat = new THREE.MeshStandardMaterial({
    color: 0xd0d8de,
    metalness: 0.72,
    roughness: 0.32
  });
  disposables.push(ringMat, outerRingMat, ladderMat);

  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.14, 12, 40), ringMat);
  ring1.position.set(px, py - 1.5, pz);
  ring1.rotation.x = Math.PI / 2;
  group.add(ring1);

  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(5.1, 0.09, 10, 48), outerRingMat);
  ring2.position.set(px, py - 0.2, pz);
  ring2.rotation.x = Math.PI / 2;
  group.add(ring2);

  // Ascending light column guiding diver to Greenpoint Pier surface ladder
  const colGeo = new THREE.CylinderGeometry(3.2, 4.2, 22, 24, 1, true);
  const colMat = new THREE.MeshBasicMaterial({
    color: 0x7ef2e2,
    transparent: true,
    opacity: 0.11,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  disposables.push(colMat);
  const col = new THREE.Mesh(colGeo, colMat);
  col.position.set(px, py - 10, pz);
  group.add(col);

  // Surface ladder frame
  for (const ox of [-0.65, 0.65]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 12, 8), ladderMat);
    rail.position.set(px + ox, py - 4.5, pz);
    group.add(rail);
  }
  for (let i = 0; i < 14; i += 1) {
    const rung = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.08), ladderMat);
    rung.position.set(px, py + 0.5 - i * 0.85, pz);
    group.add(rung);
  }

  return { group, ring1, ring2, portal };
}

export function createOceanSceneAdapter({ THREE, data, reducedMotion = false, actions = {} }) {
  const disposables = [];
  const built = buildUnderwaterZone(data);
  if (!built.ok || !built.zone) {
    throw new Error(`Invalid underwater world: ${(built.errors || ["unknown error"]).join("; ")}`);
  }
  const zone = built.zone;
  const maxDepth = zone.dimensions.maxDepth ?? 42;
  const normalizedPortals = normalizePortalList(data.portals ?? [], {
    sourceRealmType: data.realm ?? "real-world",
    targetRealmTypes: { "greenpoint-1984": "era" }
  }).portals;

  const scene = new THREE.Scene();
  const initialLighting = getDepthLighting(Math.max(0, -zone.spawn.position[1]));
  const fogColor = new THREE.Color(
    initialLighting.waterColor[0] / 255,
    initialLighting.waterColor[1] / 255,
    initialLighting.waterColor[2] / 255
  ).multiplyScalar(0.72);
  scene.background = fogColor.clone();
  const fog = new THREE.FogExp2(fogColor.getHex(), initialLighting.fogDensity * 1.15);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.35, 320);

  // Lighting rig
  const sunLight = new THREE.DirectionalLight(0xc8f6ff, 2.35);
  sunLight.position.set(28, 65, 18);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 180;
  sunLight.shadow.camera.left = -85;
  sunLight.shadow.camera.right = 85;
  sunLight.shadow.camera.top = 85;
  sunLight.shadow.camera.bottom = -85;
  sunLight.shadow.bias = -0.0008;
  scene.add(sunLight);

  const hemiLight = new THREE.HemisphereLight(0x7be0eb, 0x0b2533, 1.15);
  scene.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(0x4cb8c8, 0.55);
  rimLight.position.set(-40, 20, -55);
  scene.add(rimLight);

  // Procedural PBR texture sets
  const seafloorTex = createSeafloorPbrTextures(THREE, disposables);
  const causticsTex = createCausticsTexture(THREE, disposables);
  const woodTex = createWeatheredWoodTextures(THREE, disposables);
  const steelTex = createRustedSteelTextures(THREE, disposables);
  const coralTex = createCoralTextures(THREE, disposables);
  const subHullTex = createSubmarineHullTextures(THREE, disposables);
  const particleTex = createSoftParticleTexture(THREE, disposables);

  const causticsUniforms = {
    uCausticsTex: { value: causticsTex },
    uTime: { value: 0 },
    uCausticsIntensity: { value: initialLighting.causticsIntensity }
  };
  const swayUniforms = {
    uTime: { value: 0 },
    uSwayScale: { value: reducedMotion ? 0.15 : 1.0 }
  };
  const fishUniforms = {
    uTime: { value: 0 },
    uScale: { value: reducedMotion ? 0.25 : 1.0 }
  };

  // 1. PBR Seafloor heightfield with animated projected caustics
  const terrainPure = buildTerrainMesh(zone.heightfield, { segments: 64, skirtDepth: 10 });
  const terrainGeo = toThreeGeometry(THREE, terrainPure);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: seafloorTex.map,
    bumpMap: seafloorTex.bumpMap,
    bumpScale: 0.35,
    roughnessMap: seafloorTex.roughnessMap,
    roughness: 0.92,
    metalness: 0.04
  });
  attachCausticsShader(terrainMat, causticsUniforms);
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = "underwater-seafloor";
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // 2. Water surface underside (Snell's window + smooth radial fog fade, zero hard cut line)
  const surfaceGeo = new THREE.PlaneGeometry(zone.dimensions.width * 2.2, zone.dimensions.depth * 2.2, 36, 36);
  surfaceGeo.rotateX(Math.PI / 2);
  const surfaceUniforms = {
    uTime: { value: 0 },
    uCausticsTex: { value: causticsTex },
    uFogColor: { value: fogColor.clone() }
  };
  const surfaceMat = new THREE.ShaderMaterial({
    uniforms: surfaceUniforms,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      void main() {
        vec3 p = position;
        p.y += sin(p.x * 0.14 + uTime * 1.05) * 0.42 + cos(p.z * 0.12 - uTime * 0.88) * 0.35;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform sampler2D uCausticsTex;
      uniform vec3 uFogColor;
      varying vec3 vWorldPos;
      void main() {
        vec3 toPoint = vWorldPos - cameraPosition;
        float dist = length(toPoint);
        vec3 viewDir = normalize(toPoint);
        float upCos = clamp(viewDir.y, 0.0, 1.0);
        float snell = smoothstep(0.28, 0.78, upCos);
        vec2 rUv = vWorldPos.xz * 0.03 + vec2(uTime * 0.018, -uTime * 0.014);
        vec2 rUv2 = vWorldPos.xz * 0.045 - vec2(uTime * 0.012, uTime * 0.016);
        float shimmer = texture2D(uCausticsTex, rUv).r * 0.65 + texture2D(uCausticsTex, rUv2).g * 0.35;
        vec3 rimColor = uFogColor * 0.85;
        vec3 skyColor = vec3(0.54, 0.92, 0.99) + vec3(0.22, 0.28, 0.26) * shimmer;
        vec3 col = mix(rimColor, skyColor, snell);
        float distFade = 1.0 - smoothstep(28.0, 130.0, dist);
        float alpha = mix(0.25, 0.55, snell) * distFade;
        // Above the waterline (overhead camera at the surface) show a sunlit
        // wave sheen instead of the underwater Snell window.
        float above = smoothstep(-0.4, 0.8, cameraPosition.y);
        vec3 topColor = vec3(0.16, 0.42, 0.5) + vec3(0.30, 0.30, 0.18) * shimmer;
        topColor += vec3(0.10, 0.13, 0.12) * sin(vWorldPos.x * 0.35 + uTime * 0.9) * sin(vWorldPos.z * 0.28 - uTime * 0.7);
        col = mix(col, topColor, above);
        alpha = mix(alpha, 0.86, above);
        gl_FragColor = vec4(col, alpha);
      }
    `
  });
  const surfaceMesh = new THREE.Mesh(surfaceGeo, surfaceMat);
  surfaceMesh.name = "water-surface-underside";
  surfaceMesh.position.y = 0;
  scene.add(surfaceMesh);

  // 3. Volumetric sunlit god-ray shafts
  const shaftUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: reducedMotion ? 0.045 : 0.085 }
  };
  const shaftMat = new THREE.ShaderMaterial({
    uniforms: shaftUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        float fresnel = pow(abs(dot(normalize(vNormal), normalize(vViewPos))), 1.8);
        float vertical = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.35, vUv.y);
        float shimmer = 0.72 + 0.28 * sin(uTime * 0.55 + vUv.x * 12.0);
        float a = fresnel * vertical * shimmer * uOpacity;
        gl_FragColor = vec4(0.55, 0.95, 1.0, a);
      }
    `
  });
  const shaftRng = createRng(5197);
  const shaftPositions = [
    [-8, -15, -22], [10, -14, -18], [-22, -16, -34], [24, -15, -36],
    [0, -16, -42], [-14, -14, -5], [16, -15, 6], [-42, -17, -28],
    [46, -17, -42], [-6, -15, 22], [12, -15, 38], [-58, -17, -44]
  ];
  const shaftGroup = new THREE.Group();
  shaftGroup.name = "sunlight-shafts";
  const shaftGeo = new THREE.CylinderGeometry(1.4, 6.2, 34, 16, 1, true);
  shaftPositions.forEach(([sx, sy, sz], i) => {
    const shaft = new THREE.Mesh(shaftGeo, shaftMat);
    shaft.position.set(sx, sy, sz);
    shaft.rotation.z = shaftRng.range(0.18, 0.34);
    shaft.rotation.x = shaftRng.range(-0.1, 0.12);
    shaft.scale.set(shaftRng.range(0.8, 1.4), 1, shaftRng.range(0.8, 1.4));
    shaft.userData.baseRotZ = shaft.rotation.z;
    shaft.userData.phase = i * 0.9;
    shaftGroup.add(shaft);
  });
  scene.add(shaftGroup);

  // 4. Curated foreground reef rocks + grounded shipwrecks
  const wreckGroup = new THREE.Group();
  wreckGroup.name = "shipwrecks";
  for (const wreck of zone.wrecks) {
    const pureWreck = buildShipwreckMesh(wreck);
    const wreckGeo = toThreeGeometry(THREE, pureWreck);
    const tex = wreck.style === "steel-freighter" ? steelTex : woodTex;
    const wreckMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: tex.map,
      bumpMap: tex.bumpMap,
      bumpScale: 0.24,
      roughnessMap: tex.roughnessMap,
      roughness: wreck.style === "steel-freighter" ? 0.68 : 0.88,
      metalness: wreck.style === "steel-freighter" ? 0.55 : 0.06
    });
    attachCausticsShader(wreckMat, causticsUniforms);
    const mesh = new THREE.Mesh(wreckGeo, wreckMat);
    mesh.name = `wreck-${wreck.id}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    wreckGroup.add(mesh);
  }
  scene.add(wreckGroup);

  // Natural foreground reef boulders framed around the opening vista
  const rockGeo = new THREE.DodecahedronGeometry(1, 2);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x5c6864,
    bumpMap: seafloorTex.bumpMap,
    bumpScale: 0.32,
    roughness: 0.94,
    metalness: 0.04
  });
  attachCausticsShader(rockMat, causticsUniforms);
  const rockRng = createRng(7079);
  const rockCount = 34;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockInst.name = "reef-rocks";
  rockInst.receiveShadow = true;
  rockInst.castShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < rockCount; i += 1) {
    const rx = i < 14 ? rockRng.range(-28, 28) : rockRng.range(-90, 90);
    const rz = i < 14 ? rockRng.range(-48, -10) : rockRng.range(-90, 60);
    const sx = rockRng.range(1.2, 4.4);
    const sy = rockRng.range(0.8, 2.8);
    const sz = rockRng.range(1.2, 4.2);
    const ry = zone.heightfield.heightAt(rx, rz);
    dummy.position.set(rx, ry + sy * 0.35, rz);
    dummy.rotation.set(rockRng.range(-0.3, 0.3), rockRng.range(0, Math.PI * 2), rockRng.range(-0.3, 0.3));
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  scene.add(rockInst);

  // 5. Swaying kelp beds & coral clusters (swayWeights with uv.y fallback)
  const kelpPure = buildKelpFrondMesh({ segments: 10, height: 1.0, width: 0.12 });
  const kelpGeo = toThreeGeometry(THREE, kelpPure, { includeSway: true });
  const kelpMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.04,
    side: THREE.DoubleSide
  });
  attachSwayShader(kelpMat, swayUniforms);
  attachCausticsShader(kelpMat, causticsUniforms);

  const fanPure = buildCoralClusterMesh({ kind: "coral-fan", seed: 204 });
  const fanGeo = toThreeGeometry(THREE, fanPure, { includeSway: true });
  const brainPure = buildCoralClusterMesh({ kind: "coral-brain", seed: 307 });
  const brainGeo = toThreeGeometry(THREE, brainPure, { includeSway: false });
  const coralMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    bumpMap: coralTex.bumpMap,
    bumpScale: 0.16,
    roughness: 0.78,
    metalness: 0.04
  });
  attachSwayShader(coralMat, swayUniforms);
  attachCausticsShader(coralMat, causticsUniforms);

  const brainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    bumpMap: coralTex.bumpMap,
    bumpScale: 0.25,
    roughness: 0.85,
    metalness: 0.02
  });
  attachCausticsShader(brainMat, causticsUniforms);

  const kelpList = [];
  const fanList = [];
  const brainList = [];
  for (const item of zone.flora.descriptors) {
    if (item.kind === "kelp" || item.kind === "sea-grass") kelpList.push(item);
    else if (item.kind === "coral-fan") fanList.push(item);
    else brainList.push(item);
  }
  // Seed lush foreground reef vista framed around submarine spawn [0, -8, 0]
  const fgRng = createRng(8842);
  for (let i = 0; i < 28; i += 1) {
    // Keep spawn corridor clear so kelp frames left & right edges instead of slicing across camera
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * fgRng.range(7.5, 28);
    const z = fgRng.range(-52, -14);
    const y = zone.heightfield.heightAt(x, z);
    kelpList.push({ position: [x, y, z], height: fgRng.range(6.5, 13.5), radius: fgRng.range(0.55, 0.95), swayPhase: fgRng.range(0, Math.PI * 2) });
  }
  for (let i = 0; i < 20; i += 1) {
    const x = fgRng.range(-24, 24);
    const z = fgRng.range(-44, -12);
    const y = zone.heightfield.heightAt(x, z);
    fanList.push({ position: [x, y, z], height: fgRng.range(1.9, 3.8), radius: fgRng.range(1.4, 2.6), swayPhase: fgRng.range(0, Math.PI * 2) });
  }
  for (let i = 0; i < 14; i += 1) {
    const x = fgRng.range(-22, 22);
    const z = fgRng.range(-42, -12);
    const y = zone.heightfield.heightAt(x, z);
    brainList.push({ position: [x, y, z], height: fgRng.range(1.2, 2.4), radius: fgRng.range(1.2, 2.4), swayPhase: fgRng.range(0, Math.PI * 2) });
  }

  const kelpInst = new THREE.InstancedMesh(kelpGeo, kelpMat, kelpList.length);
  kelpInst.name = "flora-kelp";
  kelpInst.castShadow = true;
  kelpInst.receiveShadow = true;
  const tmpColor = new THREE.Color();
  kelpList.forEach((item, i) => {
    const scaleH = Math.max(2.0, item.height * (item.kind === "sea-grass" ? 1.0 : 1.35));
    const scaleR = clamp(item.radius * 0.95, 0.45, 1.15);
    dummy.position.set(item.position[0], item.position[1] - 0.1, item.position[2]);
    dummy.rotation.set(0, item.swayPhase, 0);
    dummy.scale.set(scaleR, scaleH, scaleR);
    dummy.updateMatrix();
    kelpInst.setMatrixAt(i, dummy.matrix);
    tmpColor.setRGB(0.11 + (i % 5) * 0.022, 0.36 + (i % 4) * 0.055, 0.18 + (i % 3) * 0.032);
    kelpInst.setColorAt(i, tmpColor);
  });
  kelpInst.instanceMatrix.needsUpdate = true;
  if (kelpInst.instanceColor) kelpInst.instanceColor.needsUpdate = true;
  scene.add(kelpInst);

  const fanInst = new THREE.InstancedMesh(fanGeo, coralMat, fanList.length);
  fanInst.name = "flora-coral-fan";
  fanInst.castShadow = true;
  fanInst.receiveShadow = true;
  const fanPalette = [0xeb6a7a, 0xff8c5a, 0xe85a98, 0xf2b44f];
  fanList.forEach((item, i) => {
    const sc = Math.max(0.9, item.height * 0.85);
    dummy.position.set(item.position[0], item.position[1] - 0.08, item.position[2]);
    dummy.rotation.set(0, item.swayPhase, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    fanInst.setMatrixAt(i, dummy.matrix);
    tmpColor.setHex(fanPalette[i % fanPalette.length]);
    fanInst.setColorAt(i, tmpColor);
  });
  fanInst.instanceMatrix.needsUpdate = true;
  if (fanInst.instanceColor) fanInst.instanceColor.needsUpdate = true;
  scene.add(fanInst);

  const brainInst = new THREE.InstancedMesh(brainGeo, brainMat, brainList.length);
  brainInst.name = "flora-coral-brain";
  brainInst.castShadow = true;
  brainInst.receiveShadow = true;
  const brainPalette = [0xe89b4d, 0xd8b85a, 0xb87ee0, 0x6ac4a8];
  brainList.forEach((item, i) => {
    const sc = Math.max(0.9, item.radius * 1.1);
    dummy.position.set(item.position[0], item.position[1] - 0.12, item.position[2]);
    dummy.rotation.set(0, item.swayPhase, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    brainInst.setMatrixAt(i, dummy.matrix);
    tmpColor.setHex(brainPalette[i % brainPalette.length]);
    brainInst.setColorAt(i, tmpColor);
  });
  brainInst.instanceMatrix.needsUpdate = true;
  if (brainInst.instanceColor) brainInst.instanceColor.needsUpdate = true;
  scene.add(brainInst);

  // 6. Dive dock, shack, and surface-return realm-gate portal
  scene.add(buildHarborDock(THREE, zone.dock, woodTex, disposables));
  for (const st of zone.structures) {
    const shack = new THREE.Group();
    shack.name = `structure-${st.id}`;
    const stMat = new THREE.MeshStandardMaterial({
      map: steelTex.map,
      bumpMap: steelTex.bumpMap,
      bumpScale: 0.12,
      roughness: 0.65,
      metalness: 0.45
    });
    disposables.push(stMat);
    const body = new THREE.Mesh(new THREE.BoxGeometry(5.5, 4.2, 5.5), stMat);
    body.position.set(st.position[0], st.groundY + 2.1, st.position[2]);
    body.castShadow = true;
    body.receiveShadow = true;
    shack.add(body);
    const porthole = new THREE.Mesh(new THREE.CircleGeometry(0.9, 16), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
    porthole.position.set(st.position[0] - 2.78, st.groundY + 2.3, st.position[2]);
    porthole.rotation.y = -Math.PI / 2;
    shack.add(porthole);
    scene.add(shack);
  }

  const portalMeshes = normalizedPortals.map(p => {
    const builtPortal = buildSurfaceReturnPortal(THREE, p, disposables);
    scene.add(builtPortal.group);
    return builtPortal;
  });

  // 7. Hydrothermal vent chimneys + rising bubble particles + drifting marine snow
  const bubblePlumesData = [];
  for (let i = 0; i < zone.bubbles.plumes.length; i += 1) {
    const plume = zone.bubbles.plumes[i];
    const chimneyGeo = toThreeGeometry(THREE, buildVentChimneyMesh({ seed: 901 + i }));
    const chimneyMat = new THREE.MeshStandardMaterial({ color: 0x4b4844, roughness: 0.94, metalness: 0.08 });
    const chimney = new THREE.Mesh(chimneyGeo, chimneyMat);
    chimney.position.set(plume.position[0], plume.groundY, plume.position[2]);
    chimney.scale.set(1.8, 1.5, 1.8);
    scene.add(chimney);
    bubblePlumesData.push(plume);
  }

  const totalBubbles = 160;
  const bubblePositions = new Float32Array(totalBubbles * 3);
  const bubbleMeta = [];
  const bubbleRng = createRng(3311);
  for (let i = 0; i < totalBubbles; i += 1) {
    const usePlume = bubblePlumesData.length > 0 && i < 70;
    const plume = usePlume ? bubblePlumesData[i % bubblePlumesData.length] : null;
    const bx = plume ? plume.position[0] + bubbleRng.range(-0.9, 0.9) : bubbleRng.range(-28, 28);
    const bz = plume ? plume.position[2] + bubbleRng.range(-0.9, 0.9) : bubbleRng.range(-48, 20);
    const floorY = zone.heightfield.heightAt(bx, bz);
    const by = bubbleRng.range(floorY + 0.5, -1.0);
    bubblePositions[i * 3] = bx;
    bubblePositions[i * 3 + 1] = by;
    bubblePositions[i * 3 + 2] = bz;
    bubbleMeta.push({ baseX: bx, baseZ: bz, floorY, speed: bubbleRng.range(0.9, 2.3), phase: bubbleRng.range(0, Math.PI * 2) });
  }
  const bubbleGeo = new THREE.BufferGeometry();
  bubbleGeo.setAttribute("position", new THREE.BufferAttribute(bubblePositions, 3));
  const bubbleMat = new THREE.PointsMaterial({
    map: particleTex,
    color: 0xdafaff,
    size: 0.55,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const bubblePoints = new THREE.Points(bubbleGeo, bubbleMat);
  bubblePoints.name = "rising-bubbles";
  scene.add(bubblePoints);

  // Marine snow particles
  const snowCount = 240;
  const snowPositions = new Float32Array(snowCount * 3);
  const snowRng = createRng(9931);
  for (let i = 0; i < snowCount; i += 1) {
    snowPositions[i * 3] = snowRng.range(-45, 45);
    snowPositions[i * 3 + 1] = snowRng.range(-36, -1);
    snowPositions[i * 3 + 2] = snowRng.range(-55, 35);
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPositions, 3));
  const snowMat = new THREE.PointsMaterial({
    map: particleTex,
    color: 0xb2e8f2,
    size: 0.28,
    transparent: true,
    opacity: 0.42,
    depthWrite: false
  });
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.name = "marine-snow";
  scene.add(snowPoints);

  // 8. Instanced schooling fish (driven by pure boids stepFishSchool)
  const schoolsState = [
    ...zone.schools,
    createFishSchool({
      seed: 4401,
      species: "reef-parrot",
      count: 18,
      bounds: { min: [-12, -16, -28], max: [12, -6, -8] }
    }),
    createFishSchool({
      seed: 4402,
      species: "reef-silver",
      count: 34,
      bounds: { min: [-14, -13, -32], max: [14, -5, -10] }
    })
  ];
  const fishBatches = schoolsState.map((school, idx) => {
    const pureFish = buildFishBodyMesh(school.species);
    const fishGeo = toThreeGeometry(THREE, pureFish, { includeBoneWeight: true });
    const fishMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      metalness: school.species === "reef-silver" ? 0.58 : 0.22
    });
    attachFishTailShader(fishMat, fishUniforms);
    const inst = new THREE.InstancedMesh(fishGeo, fishMat, school.count);
    inst.name = `fish-school-${school.species}-${idx}`;
    inst.castShadow = false;
    scene.add(inst);
    return { school, mesh: inst };
  });

  // 9. Player Submarine, Floodlight SpotLight + volumetric beam cone, and Sonar Ring
  const subRig = buildSubmarineGroup(THREE, subHullTex, disposables);
  scene.add(subRig.group);

  const floodlight = new THREE.SpotLight(0xdaf7ff, 14, 34, 0.52, 0.55, 1.4);
  floodlight.castShadow = false;
  const floodTarget = new THREE.Object3D();
  scene.add(floodlight);
  scene.add(floodTarget);
  floodlight.target = floodTarget;

  const beamConeGeo = new THREE.ConeGeometry(4.2, 16, 20, 1, true);
  beamConeGeo.translate(0, -8, 0);
  beamConeGeo.rotateX(Math.PI / 2);
  const beamConeMat = new THREE.MeshBasicMaterial({
    color: 0x9ef4ff,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
  const beamCone = new THREE.Mesh(beamConeGeo, beamConeMat);
  beamCone.position.set(0, -0.42, -1.85);
  subRig.group.add(beamCone);

  const sonarRingGeo = new THREE.RingGeometry(0.86, 1.0, 48);
  sonarRingGeo.rotateX(-Math.PI / 2);
  const sonarRingMat = new THREE.MeshBasicMaterial({
    color: 0x5effe4,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const sonarRing = new THREE.Mesh(sonarRingGeo, sonarRingMat);
  sonarRing.visible = false;
  scene.add(sonarRing);

  // Pure simulation states
  let subState = createSubmarineState({
    x: zone.spawn.position[0],
    y: zone.spawn.position[1],
    z: zone.spawn.position[2],
    yaw: zone.spawn.yaw ?? 0
  });
  let rigState = createCameraRigState({
    mode: "third-person",
    anchor: { x: subState.x, y: subState.y + 1.0, z: subState.z },
    yaw: subState.yaw,
    pitch: -0.2,
    zoom: 1.72
  });

  const cameraModes = ["third-person", "first-person", "overhead"];
  let cameraModeIndex = 0;
  let floodlightOn = true;
  let simTime = 0;
  let portalTriggered = false;
  let sonarContacts = [
    ...zone.wrecks.map(w => ({ id: w.id, kind: "wreck", position: { x: w.center[0], y: -28, z: w.center[1] } })),
    { id: zone.dock.id, kind: "dock", position: { x: zone.dock.position[0], y: zone.dock.position[1], z: zone.dock.position[2] } },
    ...normalizedPortals.map(p => ({ id: p.id, kind: "portal", position: { x: p.position3D[0], y: p.position3D[1], z: p.position3D[2] } }))
  ];
  const fishDummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const lookTargetVec = new THREE.Vector3();

  function updateDepthAtmosphere() {
    const depth = clamp(-subState.y, 0, maxDepth);
    const lighting = getDepthLighting(depth);
    fogColor.setRGB(
      lighting.waterColor[0] / 255,
      lighting.waterColor[1] / 255,
      lighting.waterColor[2] / 255
    ).multiplyScalar(0.72);
    scene.background.copy(fogColor);
    fog.color.copy(fogColor);
    surfaceUniforms.uFogColor.value.copy(fogColor);
    fog.density = lighting.fogDensity * 1.15;
    sunLight.intensity = 1.2 + lighting.lightLevel * 1.5;
    causticsUniforms.uCausticsIntensity.value = lighting.causticsIntensity;
  }

  function updateFish(dt) {
    const subPos = { x: subState.x, y: subState.y, z: subState.z };
    const current = { x: Math.sin(simTime * 0.25) * 0.35, y: 0, z: Math.cos(simTime * 0.2) * 0.2 };
    for (let b = 0; b < fishBatches.length; b += 1) {
      const batch = fishBatches[b];
      batch.school = stepFishSchool(batch.school, { submarine: subPos, current }, dt);
      const size = batch.school.palette.size * 1.55;
      const list = batch.school.fish;
      for (let i = 0; i < list.length; i += 1) {
        const f = list[i];
        const yaw = Math.atan2(f.velocity.x, -f.velocity.z);
        const horiz = Math.hypot(f.velocity.x, f.velocity.z);
        const pitch = Math.atan2(f.velocity.y, Math.max(1e-4, horiz));
        fishDummy.position.set(f.position.x, f.position.y, f.position.z);
        fishDummy.rotation.set(pitch, -yaw, 0, "YXZ");
        fishDummy.scale.set(size, size, size);
        fishDummy.updateMatrix();
        batch.mesh.setMatrixAt(i, fishDummy.matrix);
      }
      batch.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function updateParticles(dt) {
    const bArr = bubbleGeo.attributes.position.array;
    const speedMul = reducedMotion ? 0.35 : 1.0;
    for (let i = 0; i < totalBubbles; i += 1) {
      const m = bubbleMeta[i];
      let y = bArr[i * 3 + 1] + m.speed * dt * speedMul;
      if (y > -0.6) y = m.floorY + 0.35;
      bArr[i * 3] = m.baseX + Math.sin(simTime * 1.6 + m.phase) * 0.26;
      bArr[i * 3 + 1] = y;
      bArr[i * 3 + 2] = m.baseZ + Math.cos(simTime * 1.2 + m.phase) * 0.22;
    }
    bubbleGeo.attributes.position.needsUpdate = true;

    const sArr = snowGeo.attributes.position.array;
    for (let i = 0; i < snowCount; i += 1) {
      let y = sArr[i * 3 + 1] - 0.14 * dt * speedMul;
      if (y < -38) y = -1;
      sArr[i * 3 + 1] = y;
    }
    snowGeo.attributes.position.needsUpdate = true;
  }

  function update(delta, _time, rawInput = {}) {
    const dt = clamp(Number.isFinite(delta) ? delta : 0.016, 0, 0.05);
    simTime += dt;
    causticsUniforms.uTime.value = simTime;
    surfaceUniforms.uTime.value = simTime;
    swayUniforms.uTime.value = simTime;
    fishUniforms.uTime.value = simTime;
    shaftUniforms.uTime.value = simTime;

    // Gentle volumetric shaft sway
    const shaftWaveAmp = reducedMotion ? 0.01 : 0.04;
    for (const shaft of shaftGroup.children) {
      shaft.rotation.z = shaft.userData.baseRotZ + Math.sin(simTime * 0.32 + shaft.userData.phase) * shaftWaveAmp;
    }

    const ctrl = normalizeControlInput(rawInput, { event: rawInput?.event });
    const groundY = zone.heightfield.heightAt(subState.x, subState.z);
    subState = stepSubmarine(
      subState,
      { throttle: ctrl.throttle, steer: ctrl.steer, dive: ctrl.dive },
      {
        current: { x: 0, y: 0, z: 0 },
        minY: groundY + 1.4,
        maxY: -0.5,
        safeZone: true
      },
      dt
    );

    // Clamp horizontally inside harbor reef basin
    const boundX = zone.dimensions.width * 0.46;
    const boundZ = zone.dimensions.depth * 0.46;
    subState.x = clamp(subState.x, -boundX, boundX);
    subState.z = clamp(subState.z, -boundZ, boundZ);

    // Step sonar pulse
    subState.sonar = stepSonar(subState.sonar, dt, sonarContacts, {
      origin: { x: subState.x, y: subState.y, z: subState.z }
    });
    if (subState.sonar.active) {
      sonarRing.visible = true;
      sonarRing.position.set(subState.x, subState.y - 0.5, subState.z);
      const r = Math.max(0.5, subState.sonar.pingRadius);
      sonarRing.scale.set(r, r, r);
      sonarRingMat.opacity = clamp(1 - r / 45, 0, 0.72);
    } else {
      sonarRing.visible = false;
    }

    // Update submarine mesh transform + spinning prop + strobe
    subRig.group.position.set(subState.x, subState.y, subState.z);
    subRig.group.rotation.set(subState.pitch, -subState.yaw, subState.roll, "YXZ");
    subRig.propeller.rotation.z += (1.8 + Math.abs(subState.forwardSpeed) * 2.4) * dt;
    subRig.beacon.visible = Math.floor(simTime * 2) % 2 === 0;

    // Update floodlight from pure descriptor
    const fl = getFloodlightDescriptor(subState);
    floodlight.visible = floodlightOn;
    beamCone.visible = floodlightOn && rigState.mode !== "first-person";
    floodlight.position.set(fl.origin.x, fl.origin.y, fl.origin.z);
    floodTarget.position.set(
      fl.origin.x + fl.direction.x * 16,
      fl.origin.y + fl.direction.y * 16,
      fl.origin.z + fl.direction.z * 16
    );
    floodlight.intensity = 15 * fl.intensity;

    // Animate surface-return realm-gate portal rings
    for (const pm of portalMeshes) {
      pm.ring1.rotation.z = simTime * 0.4;
      pm.ring2.rotation.z = -simTime * 0.25;
      const pulse = 0.94 + Math.sin(simTime * 2.4) * 0.06;
      pm.ring1.scale.set(pulse, pulse, 1);
    }

    // Step camera rig smoothly
    const mode = cameraModes[cameraModeIndex];
    const hints = getSubmarineCameraHints(subState);
    const lookDx = Number.isFinite(rawInput?.lookX) ? rawInput.lookX : 0;
    const lookDy = Number.isFinite(rawInput?.lookY) ? rawInput.lookY : 0;
    const anchor = mode === "first-person" ? hints["first-person"].anchor : hints["third-person"].anchor;
    rigState = stepCameraRig(
      rigState,
      { mode, look: { x: lookDx, y: -lookDy } },
      { anchor, obstacles: [] },
      dt
    );
    if (mode === "third-person") {
      // Gently align chase yaw behind submarine heading when not actively dragging
      if (Math.abs(lookDx) < 0.01) {
        const diff = Math.atan2(Math.sin(subState.yaw - rigState.yaw), Math.cos(subState.yaw - rigState.yaw));
        rigState.yaw += diff * (1 - Math.exp(-3.2 * dt));
      }
      rigState.position.y = Math.min(-0.9, rigState.position.y);
      rigState.position.y = Math.max(zone.heightfield.heightAt(rigState.position.x, rigState.position.z) + 0.9, rigState.position.y);
    } else if (mode === "first-person") {
      rigState.yaw = subState.yaw;
      rigState.pitch = subState.pitch;
    }

    const pose = getCameraPose(rigState, { anchor });
    subRig.group.visible = pose.avatarVisible;
    camera.fov = mode === "first-person" ? 74 : mode === "overhead" ? 50 : 62;
    camera.updateProjectionMatrix();
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.up.set(upVec.x, upVec.y, upVec.z);
    lookTargetVec.set(pose.target.x, pose.target.y, pose.target.z);
    camera.lookAt(lookTargetVec);

    updateDepthAtmosphere();
    updateFish(dt);
    updateParticles(dt);

    // Check proximity to surface-return portal (auto-transition only when physically driven inside ring)
    if (!portalTriggered) {
      for (const p of normalizedPortals) {
        const dist = Math.hypot(subState.x - p.position3D[0], subState.y - p.position3D[1], subState.z - p.position3D[2]);
        if (dist < 4.5) {
          portalTriggered = true;
          actions.transitionThroughPortal?.(p);
          break;
        }
      }
    }
  }

  function handleKeyAction(code) {
    if (code === "KeyV") {
      cameraModeIndex = (cameraModeIndex + 1) % cameraModes.length;
      rigState = setCameraMode(rigState, cameraModes[cameraModeIndex]);
      actions.showInteractionMessage?.(`Camera: ${cameraModes[cameraModeIndex]}`);
      return true;
    }
    if (code === "KeyG" || code === "KeyP") {
      const nextSonar = startSonarPing(subState.sonar);
      if (nextSonar !== subState.sonar) {
        subState.sonar = nextSonar;
        actions.showInteractionMessage?.("Sonar ping transmitted.");
      }
      return true;
    }
    if (code === "KeyL") {
      floodlightOn = !floodlightOn;
      actions.showInteractionMessage?.(`Floodlight: ${floodlightOn ? "ON" : "OFF"}`);
      return true;
    }
    return false;
  }

  function getNearbyPrompt() {
    for (const p of normalizedPortals) {
      const dist = Math.hypot(subState.x - p.position3D[0], subState.z - p.position3D[2]);
      if (dist <= 16) {
        return {
          id: `portal-${p.id}`,
          label: `${p.label.toUpperCase()}${p.realmGate ? " · REALM GATE" : ""}`,
          keyHint: "E",
          onTrigger: () => actions.transitionThroughPortal?.(p)
        };
      }
    }
    const dockDist = Math.hypot(subState.x - zone.dock.position[0], subState.z - zone.dock.position[2]);
    if (dockDist <= 14 && normalizedPortals[0]) {
      const p = normalizedPortals[0];
      return {
        id: "dock-surface-return",
        label: "SURFACE TO GREENPOINT PIER · REALM GATE",
        keyHint: "E",
        onTrigger: () => actions.transitionThroughPortal?.(p)
      };
    }
    return null;
  }

  function triggerPortal(portalId) {
    const portal = normalizedPortals.find(p => p.id === portalId) ?? normalizedPortals[0] ?? null;
    if (!portal) return false;
    actions.transitionThroughPortal?.(portal);
    return true;
  }

  function getTelemetryText() {
    const depth = Math.max(0, -subState.y);
    const pressPct = Math.round(subState.pressure * 100);
    return `DEPTH ${depth.toFixed(1)}m · ${pressPct}% PRESS · X ${subState.x.toFixed(1)} · Z ${subState.z.toFixed(1)}`;
  }

  function getDiagnostics() {
    return {
      environment: "ocean",
      worldId: zone.worldId,
      position: [subState.x, subState.y, subState.z],
      yaw: subState.yaw,
      depth: Math.max(0, -subState.y),
      forwardSpeed: subState.forwardSpeed,
      cameraMode: cameraModes[cameraModeIndex],
      sonarActive: subState.sonar.active,
      counts: {
        wrecks: zone.wrecks.length,
        kelp: kelpList.length,
        corals: fanList.length + brainList.length,
        fish: fishBatches.reduce((sum, b) => sum + b.school.count, 0),
        portals: normalizedPortals.length
      },
      portals: normalizedPortals.map(p => ({ id: p.id, targetRef: p.targetRef, realmGate: p.realmGate }))
    };
  }

  // Run one initial pose sync before the first render frame
  update(0, 0, {});

  return {
    scene,
    camera,
    update,
    handleKeyAction,
    getNearbyPrompt,
    triggerPortal,
    getTelemetryText,
    getDiagnostics,
    dispose() {
      disposeSceneResources(scene, disposables);
    }
  };
}
