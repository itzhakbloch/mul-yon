// Realistic Three.js orbital vertical slice for real-world:space:solar-orbit.
// Reuses existing pure simulation modules (space-scene, orbital-mechanics,
// spaceship-controller, vehicle-contract).

import { buildSpaceZone, getStationPosition } from "../biomes/space-scene.js";
import { getOrbitalPosition, isFloat32Safe, rebaseToOrigin } from "../biomes/orbital-mechanics.js";
import { createRng } from "../biomes/rng.js";
import {
  createSpaceshipState,
  getSpaceshipCameraHints,
  getThrusterPlumes,
  quatForward,
  quatUp,
  stepSpaceship
} from "../vehicles/spaceship-controller.js";
import { normalizeControlInput } from "../vehicles/vehicle-contract.js";
import { normalizePortalList } from "./portal-normalizer.js";
import { disposeSceneResources } from "./disposal.js";
import {
  createEarthTextures,
  createMoonTextures,
  createSoftParticleTexture,
  createStationMetalTextures
} from "./procedural-pbr.js";

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function buildAtmosphereMesh(THREE, radius, sunDirVec, disposables) {
  const geo = new THREE.SphereGeometry(radius, 64, 48);
  const uniforms = {
    uSunDir: { value: sunDirVec.clone().normalize() }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        // BackSide normal points outward; grazing limb has dot(N, -V) near 0
        float ndotv = clamp(dot(normalize(vWorldNormal), -viewDir), 0.0, 1.0);
        float rim = pow(1.0 - ndotv, 3.1);
        float sunFacing = dot(normalize(vWorldNormal), normalize(uSunDir));
        float dayWeight = smoothstep(-0.35, 0.48, sunFacing);
        float terminator = exp(-pow(sunFacing * 3.8, 2.0));
        vec3 rayleighBlue = vec3(0.26, 0.64, 1.0);
        vec3 sunsetGold = vec3(1.0, 0.56, 0.28);
        vec3 col = mix(rayleighBlue, sunsetGold, terminator * 0.35) * rim * (0.14 + dayWeight * 1.15);
        gl_FragColor = vec4(col, rim * (0.2 + dayWeight * 0.85));
      }
    `
  });
  disposables.push(geo, mat);
  return { mesh: new THREE.Mesh(geo, mat), uniforms };
}

function buildStarfieldPoints(THREE, starfield, reducedMotion, disposables) {
  const extraCount = 1400;
  const total = starfield.stars.length + extraCount;
  const positions = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  const sizes = new Float32Array(total);
  const phases = new Float32Array(total);
  const rng = createRng(4021);
  const radius = 5600;

  // Hydrate deterministic spectral starfield from pure space-scene.js
  for (let i = 0; i < starfield.stars.length; i += 1) {
    const s = starfield.stars[i];
    positions[i * 3] = s.direction[0] * radius;
    positions[i * 3 + 1] = s.direction[1] * radius;
    positions[i * 3 + 2] = s.direction[2] * radius;
    colors[i * 3] = s.color[0] / 255;
    colors[i * 3 + 1] = s.color[1] / 255;
    colors[i * 3 + 2] = s.color[2] / 255;
    sizes[i] = 1.6 + s.brightness * 3.8;
    phases[i] = rng.range(0, Math.PI * 2);
  }

  // Secondary Milky Way faint pinpoint dust band
  for (let i = 0; i < extraCount; i += 1) {
    const idx = starfield.stars.length + i;
    const isBand = i < 900;
    const angle = rng.range(0, Math.PI * 2);
    const lat = isBand ? (rng.range(-1, 1) * rng.range(-1, 1)) * 0.34 : Math.asin(rng.range(-1, 1));
    const px = Math.cos(lat) * Math.cos(angle);
    let py = Math.sin(lat);
    let pz = Math.cos(lat) * Math.sin(angle);
    if (isBand) {
      // Tilt Milky Way plane diagonally for cinematic depth
      const tilt = 0.62;
      const ny = py * Math.cos(tilt) - pz * Math.sin(tilt);
      const nz = py * Math.sin(tilt) + pz * Math.cos(tilt);
      py = ny;
      pz = nz;
    }
    const r = radius * rng.range(0.92, 1.04);
    positions[idx * 3] = px * r;
    positions[idx * 3 + 1] = py * r;
    positions[idx * 3 + 2] = pz * r;
    const temp = rng.range(0, 1);
    const bright = isBand ? rng.range(0.28, 0.72) : rng.range(0.35, 0.85);
    colors[idx * 3] = bright * (temp > 0.6 ? 1.0 : 0.85);
    colors[idx * 3 + 1] = bright * (temp > 0.4 ? 0.96 : 0.9);
    colors[idx * 3 + 2] = bright * (temp > 0.6 ? 0.84 : 1.0);
    sizes[idx] = isBand ? rng.range(1.1, 2.2) : rng.range(1.2, 2.6);
    phases[idx] = rng.range(0, Math.PI * 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

  const uniforms = {
    uTime: { value: 0 },
    uTwinkle: { value: reducedMotion ? 0.0 : 0.24 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) }
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uTwinkle;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = aColor;
        vAlpha = 1.0 - uTwinkle * (0.5 + 0.5 * sin(uTime * 2.1 + aPhase));
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPixelRatio;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = length(c) * 2.0;
        if (d > 1.0) discard;
        // Crisp Gaussian pinpoint star core + delicate halo
        float core = exp(-d * d * 5.2);
        gl_FragColor = vec4(vColor, core * vAlpha);
      }
    `
  });

  disposables.push(geo, mat);
  return { points: new THREE.Points(geo, mat), uniforms };
}

function buildOrbitalStation(THREE, stationTex, disposables) {
  const root = new THREE.Group();
  root.name = "orbital-station-alpha";

  const hullMat = new THREE.MeshStandardMaterial({
    map: stationTex.hullMap,
    bumpMap: stationTex.hullBump,
    bumpScale: 0.08,
    metalness: 0.78,
    roughness: 0.34
  });
  const trussMat = new THREE.MeshStandardMaterial({
    color: 0x7e8a98,
    metalness: 0.85,
    roughness: 0.4
  });
  const foilMat = new THREE.MeshStandardMaterial({
    color: 0xdca43b,
    metalness: 0.92,
    roughness: 0.28
  });
  const solarMat = new THREE.MeshStandardMaterial({
    map: stationTex.solarMap,
    bumpMap: stationTex.solarBump,
    bumpScale: 0.04,
    metalness: 0.55,
    roughness: 0.22,
    emissive: new THREE.Color(0x061430),
    emissiveIntensity: 0.4
  });
  const cupolaMat = new THREE.MeshBasicMaterial({ color: 0xaef4ff });
  const dockCyanMat = new THREE.MeshBasicMaterial({ color: 0x4fffe8 });
  const dockAmberMat = new THREE.MeshBasicMaterial({ color: 0xffb84d });
  disposables.push(hullMat, trussMat, foilMat, solarMat, cupolaMat, dockCyanMat, dockAmberMat);

  // Main pressurized core spine
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 22, 24), hullMat);
  spine.rotation.z = Math.PI / 2;
  root.add(spine);

  // Gold Kapton thermal foil adapter collars
  for (const xPos of [-6.5, 0, 6.5]) {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 2.2, 20), foilMat);
    collar.rotation.z = Math.PI / 2;
    collar.position.x = xPos;
    root.add(collar);
  }

  // Forward docking bay collar + cupola windows
  const dockRing = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.28, 12, 28), trussMat);
  dockRing.position.set(11.4, 0, 0);
  dockRing.rotation.y = Math.PI / 2;
  root.add(dockRing);

  const cupola = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 12), cupolaMat);
  cupola.position.set(0, -2.15, 0);
  cupola.scale.set(1, 0.6, 1);
  root.add(cupola);

  // Slowly rotating centrifuge habitat torus
  const habGroup = new THREE.Group();
  habGroup.name = "station-centrifuge";
  const habTorus = new THREE.Mesh(new THREE.TorusGeometry(8.6, 1.15, 16, 48), hullMat);
  habTorus.rotation.y = Math.PI / 2;
  habGroup.add(habTorus);
  for (let i = 0; i < 4; i += 1) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 17, 10), trussMat);
    spoke.rotation.x = (i * Math.PI) / 4;
    habGroup.add(spoke);
  }
  root.add(habGroup);

  // Cross solar truss + 4 huge photovoltaic solar wings
  const truss = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 44), trussMat);
  truss.position.x = -4.2;
  root.add(truss);

  const wingGeo = new THREE.BoxGeometry(6.8, 0.14, 14.5);
  for (const zSide of [-1, 1]) {
    for (const xOff of [-4.2, 4.2]) {
      const wing = new THREE.Mesh(wingGeo, solarMat);
      wing.position.set(xOff, 0, zSide * 14.8);
      wing.rotation.x = 0.25;
      root.add(wing);
    }
  }

  // Communications high-gain parabolic dish
  const dishMast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 4.5, 8), trussMat);
  dishMast.position.set(-11, 2.8, 0);
  root.add(dishMast);
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 0.4, 1.1, 20, 1, true), hullMat);
  dish.position.set(-11, 5.2, 0);
  dish.rotation.z = 0.55;
  root.add(dish);

  // Pulsing docking chevron marker beacons
  const beacons = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (i * Math.PI * 2) / 6;
    const mat = i % 2 === 0 ? dockCyanMat : dockAmberMat;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 10), mat);
    bulb.position.set(11.8, Math.sin(angle) * 2.55, Math.cos(angle) * 2.55);
    root.add(bulb);
    beacons.push(bulb);
  }

  return { group: root, habGroup, beacons };
}

function buildSpaceshipGroup(THREE, stationTex, disposables) {
  const root = new THREE.Group();
  root.name = "player-spaceship";

  const bodyMat = new THREE.MeshStandardMaterial({
    map: stationTex.hullMap,
    bumpMap: stationTex.hullBump,
    bumpScale: 0.03,
    color: 0xf4f7fc,
    metalness: 0.55,
    roughness: 0.34,
    emissive: new THREE.Color(0x162234),
    emissiveIntensity: 0.28
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d63,
    metalness: 0.72,
    roughness: 0.38,
    emissive: new THREE.Color(0x0d1522),
    emissiveIntensity: 0.25
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x4ca8d8,
    metalness: 0.9,
    roughness: 0.08,
    emissive: new THREE.Color(0x104468),
    emissiveIntensity: 0.85
  });
  const plumeMat = new THREE.MeshBasicMaterial({
    color: 0x8be4ff,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const navRed = new THREE.MeshBasicMaterial({ color: 0xff524a });
  const navGreen = new THREE.MeshBasicMaterial({ color: 0x4effa0 });
  disposables.push(bodyMat, trimMat, canopyMat, plumeMat, navRed, navGreen);

  // Sleek fuselage pointing along -Z forward
  const fuselageGeo = new THREE.ConeGeometry(0.95, 5.2, 8);
  fuselageGeo.rotateX(-Math.PI / 2);
  fuselageGeo.scale(1.15, 0.58, 1);
  const fuselage = new THREE.Mesh(fuselageGeo, bodyMat);
  root.add(fuselage);

  const aftHull = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.72, 2.2), trimMat);
  aftHull.position.set(0, 0, 1.8);
  root.add(aftHull);

  // Smoked canopy
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.56, 16, 12), canopyMat);
  canopy.position.set(0, 0.36, -0.35);
  canopy.scale.set(0.88, 0.55, 1.65);
  root.add(canopy);

  // Swept delta wings
  const wingGeo = new THREE.BoxGeometry(2.6, 0.12, 2.2);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, bodyMat);
    wing.position.set(side * 1.9, -0.05, 0.95);
    wing.rotation.y = side * -0.45;
    root.add(wing);

    const tipFin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 1.25), trimMat);
    tipFin.position.set(side * 3.05, 0.32, 1.55);
    root.add(tipFin);

    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), side < 0 ? navRed : navGreen);
    nav.position.set(side * 3.1, 0.0, 1.55);
    root.add(nav);
  }

  // Twin rear thruster nozzles + ion plumes
  const plumes = [];
  for (const ox of [-0.54, 0.54]) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.65, 14), trimMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(ox, 0, 3.05);
    root.add(nozzle);

    const plumeGeo = new THREE.ConeGeometry(0.28, 2.6, 12, 1, true);
    plumeGeo.translate(0, -1.3, 0);
    plumeGeo.rotateX(Math.PI / 2);
    const plume = new THREE.Mesh(plumeGeo, plumeMat);
    plume.position.set(ox, 0, 3.35);
    root.add(plume);
    plumes.push(plume);
  }

  return { group: root, plumes, plumeMat };
}

function buildPortalBeacon(THREE, portal, localPos, colorHex, disposables) {
  const group = new THREE.Group();
  group.name = `portal-beacon-${portal.id}`;
  group.position.set(localPos.x, localPos.y, localPos.z);

  const ringMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  disposables.push(ringMat, glowMat);

  const outer = new THREE.Mesh(new THREE.TorusGeometry(9, 0.26, 12, 48), ringMat);
  group.add(outer);
  const inner = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.14, 10, 36), ringMat);
  group.add(inner);
  const midRing = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.1, 8, 28), glowMat);
  group.add(midRing);

  return { group, outer, inner, portal };
}

export function createSpaceSceneAdapter({ THREE, data, reducedMotion = false, actions = {} }) {
  const disposables = [];
  const built = buildSpaceZone(data);
  if (!built.ok || !built.zone) {
    throw new Error(`Invalid space world: ${(built.errors || ["unknown error"]).join("; ")}`);
  }
  const zone = built.zone;
  const normalizedPortals = normalizePortalList(data.portals ?? [], {
    sourceRealmType: data.realm ?? "real-world"
  }).portals;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02040a);

  // Calibrated frustum: near/far ratio = 32,000 for crisp 24-bit depth precision (zero z-fighting)
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.5, 16000);

  // Strong solar directional key light + subtle Earthshine bounce
  const sunDir = new THREE.Vector3(0.72, 0.36, 0.58).normalize();
  const sunLight = new THREE.DirectionalLight(0xfff5e4, 3.15);
  sunLight.position.copy(sunDir).multiplyScalar(4500);
  scene.add(sunLight);

  const earthBounce = new THREE.HemisphereLight(0x4676b8, 0x16243c, 0.62);
  scene.add(earthBounce);
  // Subtle aft rim light so the player spaceship fuselage reads crisply in shadow
  const shipFillLight = new THREE.DirectionalLight(0x78b0f0, 0.68);
  shipFillLight.position.set(-0.4, 0.6, 1.0).multiplyScalar(1200);
  scene.add(shipFillLight);

  const stationTex = createStationMetalTextures(THREE, disposables);
  const earthTex = createEarthTextures(THREE, disposables);
  const moonTex = createMoonTextures(THREE, disposables);
  const coronaTex = createSoftParticleTexture(THREE, disposables);

  // Solar disc & corona billboard far along sun direction
  const sunSpriteMat = new THREE.SpriteMaterial({
    map: coronaTex,
    color: 0xffe8ba,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const sunSprite = new THREE.Sprite(sunSpriteMat);
  sunSprite.scale.set(950, 950, 1);
  sunSprite.position.copy(sunDir).multiplyScalar(4800);
  scene.add(sunSprite);

  // 1. Multi-layer crisp pinpoint twinkling starfield
  const starfieldObj = buildStarfieldPoints(THREE, zone.starfield, reducedMotion, disposables);
  scene.add(starfieldObj.points);

  // 2. High-detail PBR Earth + Cloud Sphere + Fresnel Rayleigh Atmosphere Shell
  // Offset orbital hub above Earth's curved horizon so spawn [0,0,0] looks across the limb!
  const EARTH_WORLD_ANCHOR = { x: -640, y: -980, z: -2450 };
  const EARTH_RADIUS = 1120;

  const earthGroup = new THREE.Group();
  earthGroup.name = "planet-earth";
  const earthMat = new THREE.MeshStandardMaterial({
    map: earthTex.map,
    bumpMap: earthTex.bumpMap,
    bumpScale: 2.5,
    roughnessMap: earthTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.06,
    emissive: new THREE.Color(0xffd088),
    emissiveMap: earthTex.nightMap,
    emissiveIntensity: 0.45
  });
  const earthSphere = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS, 64, 48), earthMat);
  earthSphere.rotation.z = 0.24;
  earthGroup.add(earthSphere);

  // Cloud shell (+18u clearance -> zero z-fighting)
  const cloudMat = new THREE.MeshStandardMaterial({
    map: earthTex.cloudMap,
    transparent: true,
    depthWrite: false,
    roughness: 0.92,
    metalness: 0.0
  });
  const cloudSphere = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS + 18, 64, 48), cloudMat);
  earthGroup.add(cloudSphere);

  // Fresnel Rayleigh Atmosphere limb glow (+68u clearance -> zero z-fighting)
  const atmos = buildAtmosphereMesh(THREE, EARTH_RADIUS + 68, sunDir, disposables);
  earthGroup.add(atmos.mesh);
  scene.add(earthGroup);

  // 3. Cratered PBR Moon driven by analytic orbital-mechanics.js
  const moonBody = zone.orbitalBodies.find(b => b.id === "moon") ?? null;
  const moonMat = new THREE.MeshStandardMaterial({
    map: moonTex.map,
    bumpMap: moonTex.bumpMap,
    bumpScale: 14,
    roughness: 0.94,
    metalness: 0.02
  });
  const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(210, 48, 36), moonMat);
  moonMesh.name = "planet-moon";
  scene.add(moonMesh);

  // 4. Metallic PBR Orbital Station Alpha
  const stationSpec = zone.stations.stations[0] ?? {
    id: "orbital-station-alpha",
    orbitRadius: 1200,
    periodSeconds: 5400,
    phaseAtEpoch: 0.2,
    inclination: 0.05
  };
  const stationEpochPos = getStationPosition(stationSpec, 0);
  const STATION_VISUAL_OFFSET = { x: 18, y: 10, z: -68 };
  const stationObj = buildOrbitalStation(THREE, stationTex, disposables);
  scene.add(stationObj.group);

  // 5. Local warp corridor rings (originRebase: true) & portal beacons (gracefully refused)
  const warpGroup = new THREE.Group();
  warpGroup.name = "warp-corridor-cues";
  const warpMat = new THREE.MeshBasicMaterial({
    color: 0x56d8ff,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const warpRingGeo = new THREE.TorusGeometry(6.2, 0.14, 10, 32);
  disposables.push(warpMat, warpRingGeo);
  for (let i = 0; i < 6; i += 1) {
    const ring = new THREE.Mesh(warpRingGeo, warpMat);
    ring.position.set(0, 2, -135 - i * 16);
    ring.scale.setScalar(1 + i * 0.1);
    warpGroup.add(ring);
  }
  scene.add(warpGroup);

  // Place visible orbital beacon gates in local space along corridor vectors
  const portalVisualAnchors = normalizedPortals.map((p, i) => ({
    portal: p,
    worldPos: i === 0 ? { x: 110, y: 24, z: -210 } : { x: -115, y: -12, z: -165 },
    color: i === 0 ? 0x62e2ff : 0xffc66e
  }));
  const portalBeacons = portalVisualAnchors.map(entry => {
    const b = buildPortalBeacon(THREE, entry.portal, entry.worldPos, entry.color, disposables);
    scene.add(b.group);
    return { ...b, worldPos: entry.worldPos };
  });

  // 6. Player spaceship (pure quaternion flight via stepSpaceship)
  const shipRig = buildSpaceshipGroup(THREE, stationTex, disposables);
  scene.add(shipRig.group);

  let shipState = createSpaceshipState({
    position: zone.spawn.position,
    mode: "assisted",
    regime: "orbit"
  });

  const cameraModes = ["third-person", "first-person", "overhead"];
  let cameraModeIndex = 0;
  let simTime = 0;
  let rebasedSafe = true;
  let lastRebasedOrigin = { x: 0, y: 0, z: 0 };

  // Precomputed Moon epoch offset so Moon frames cleanly in upper-right sky at t = 0
  const moonEpochRaw = moonBody ? getOrbitalPosition(moonBody.orbit, 0) : { x: 0, y: 0, z: 0 };
  const MOON_VISUAL_OFFSET = { x: 760, y: 420, z: -2400 };

  const tmpFwd = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpTarget = new THREE.Vector3();
  const tmpCamPos = new THREE.Vector3();
  const smoothCamPos = new THREE.Vector3(0, 2.2, 9.5);

  function getStationWorldPos(t) {
    const cur = getStationPosition(stationSpec, t);
    return {
      x: STATION_VISUAL_OFFSET.x + (cur.x - stationEpochPos.x) * 0.25,
      y: STATION_VISUAL_OFFSET.y + (cur.y - stationEpochPos.y) * 0.25,
      z: STATION_VISUAL_OFFSET.z + (cur.z - stationEpochPos.z) * 0.25
    };
  }

  function getMoonWorldPos(t) {
    const cur = moonBody ? getOrbitalPosition(moonBody.orbit, t) : { x: 0, y: 0, z: 0 };
    return {
      x: MOON_VISUAL_OFFSET.x + (cur.x - moonEpochRaw.x) * 0.08,
      y: MOON_VISUAL_OFFSET.y + (cur.y - moonEpochRaw.y) * 0.08,
      z: MOON_VISUAL_OFFSET.z + (cur.z - moonEpochRaw.z) * 0.08
    };
  }

  function update(delta, _time, rawInput = {}) {
    const dt = clamp(Number.isFinite(delta) ? delta : 0.016, 0, 0.05);
    simTime += dt;
    starfieldObj.uniforms.uTime.value = simTime;

    const ctrl = normalizeControlInput(rawInput, { event: rawInput?.event });
    const lookDx = Number.isFinite(rawInput?.lookX) ? rawInput.lookX : 0;
    const lookDy = Number.isFinite(rawInput?.lookY) ? rawInput.lookY : 0;

    // Combine keyboard steering with mouse drag / look deltas
    const yawInput = clamp(-ctrl.steer - lookDx * 0.035, -1, 1);
    const pitchInput = clamp(-ctrl.pitch - lookDy * 0.035, -1, 1);

    shipState = stepSpaceship(
      shipState,
      {
        throttle: ctrl.throttle,
        yaw: yawInput,
        pitch: pitchInput,
        roll: -ctrl.roll,
        brake: ctrl.brake,
        boost: ctrl.boost
      },
      { regime: "orbit", atmosphereDensity: 0 },
      dt
    );

    // Floating-origin rebase keeps GPU coordinates strictly float32-safe around the ship at (0,0,0)
    const stationWorld = getStationWorldPos(simTime);
    const moonWorld = getMoonWorldPos(simTime);
    const tracked = [
      { id: "earth", position: EARTH_WORLD_ANCHOR },
      { id: "moon", position: moonWorld },
      { id: "station", position: stationWorld },
      { id: "warp", position: { x: 0, y: 0, z: 0 } },
      ...portalBeacons.map((b, i) => ({ id: `portal-${i}`, position: b.worldPos }))
    ];
    const rebased = rebaseToOrigin(shipState.position, tracked);
    lastRebasedOrigin = rebased.origin;

    const earthLocal = rebased.points[0].local;
    const moonLocal = rebased.points[1].local;
    const stationLocal = rebased.points[2].local;
    const warpLocal = rebased.points[3].local;

    rebasedSafe =
      isFloat32Safe(stationLocal.x) &&
      isFloat32Safe(stationLocal.y) &&
      isFloat32Safe(stationLocal.z);

    // Place rebased bodies safely relative to origin ship
    earthGroup.position.set(earthLocal.x, earthLocal.y, earthLocal.z);
    earthSphere.rotation.y += (reducedMotion ? 0.002 : 0.012) * dt;
    cloudSphere.rotation.y += (reducedMotion ? 0.003 : 0.018) * dt;

    moonMesh.position.set(moonLocal.x, moonLocal.y, moonLocal.z);
    moonMesh.rotation.y += 0.004 * dt;

    stationObj.group.position.set(stationLocal.x, stationLocal.y, stationLocal.z);
    stationObj.habGroup.rotation.x += (reducedMotion ? 0.04 : 0.22) * dt;
    stationObj.beacons.forEach((bulb, i) => {
      bulb.visible = Math.floor(simTime * 2.4 + i) % 3 !== 0;
    });

    warpGroup.position.set(warpLocal.x, warpLocal.y, warpLocal.z);
    warpGroup.children.forEach((ring, i) => {
      ring.rotation.z = simTime * (0.28 + i * 0.06);
    });

    portalBeacons.forEach((b, i) => {
      const pLocal = rebased.points[4 + i].local;
      b.group.position.set(pLocal.x, pLocal.y, pLocal.z);
      b.outer.rotation.z = simTime * 0.35;
      b.inner.rotation.z = -simTime * 0.55;
    });

    // Spaceship stays at GPU origin (0,0,0), oriented strictly via quaternion (zero gimbal lock)
    const q = shipState.orientation;
    shipRig.group.position.set(0, 0, 0);
    shipRig.group.quaternion.set(q.x, q.y, q.z, q.w);

    const plumes = getThrusterPlumes(shipState);
    const mainPlume = plumes[0];
    const plumeScale = Math.max(0.18, mainPlume.length * 0.38);
    shipRig.plumeMat.color.setRGB(
      mainPlume.color[0] / 255,
      mainPlume.color[1] / 255,
      mainPlume.color[2] / 255
    );
    shipRig.plumeMat.opacity = clamp(0.25 + mainPlume.intensity * 0.55, 0.22, 0.9);
    for (const pMesh of shipRig.plumes) {
      pMesh.scale.set(1, 1, plumeScale);
    }

    // Quaternion-derived chase / cockpit / overhead camera (zero gimbal lock)
    const mode = cameraModes[cameraModeIndex];
    const hints = getSpaceshipCameraHints(shipState);
    const f = quatForward(q);
    const u = quatUp(q);
    tmpFwd.set(f.x, f.y, f.z);
    tmpUp.set(u.x, u.y, u.z);

    if (mode === "first-person") {
      shipRig.group.visible = false;
      camera.fov = hints["first-person"].fov;
      camera.position.copy(tmpFwd).multiplyScalar(1.1).addScaledVector(tmpUp, 0.48);
      tmpTarget.copy(camera.position).addScaledVector(tmpFwd, 40);
      camera.up.copy(tmpUp);
      camera.lookAt(tmpTarget);
    } else if (mode === "overhead") {
      shipRig.group.visible = true;
      camera.fov = hints.overhead.fov;
      tmpCamPos.copy(tmpUp).multiplyScalar(18).addScaledVector(tmpFwd, -10);
      smoothCamPos.lerp(tmpCamPos, dt === 0 ? 1 : 1 - Math.exp(-8 * dt));
      camera.position.copy(smoothCamPos);
      camera.up.copy(tmpFwd);
      camera.lookAt(0, 0, 0);
    } else {
      shipRig.group.visible = true;
      camera.fov = hints["third-person"].fov;
      tmpCamPos.copy(tmpFwd).multiplyScalar(-12.2).addScaledVector(tmpUp, 3.1);
      smoothCamPos.lerp(tmpCamPos, dt === 0 ? 1 : 1 - Math.exp(-9 * dt));
      camera.position.copy(smoothCamPos);
      tmpTarget.copy(tmpFwd).multiplyScalar(28).addScaledVector(tmpUp, 0.5);
      camera.up.copy(tmpUp);
      camera.lookAt(tmpTarget);
    }
    camera.updateProjectionMatrix();

    // Starfield stays infinitely centered around camera
    starfieldObj.points.position.copy(camera.position);
    sunSprite.position.copy(camera.position).addScaledVector(sunDir, 4800);
  }

  function handleKeyAction(code) {
    if (code === "KeyV") {
      cameraModeIndex = (cameraModeIndex + 1) % cameraModes.length;
      actions.showInteractionMessage?.(`Camera: ${cameraModes[cameraModeIndex]}`);
      return true;
    }
    if (code === "KeyI") {
      shipState.mode = shipState.mode === "assisted" ? "inertial" : "assisted";
      actions.showInteractionMessage?.(`Flight mode: ${shipState.mode}`);
      return true;
    }
    return false;
  }

  function getNearbyPrompt() {
    for (const b of portalBeacons) {
      const dist = Math.hypot(
        shipState.position.x - b.worldPos.x,
        shipState.position.y - b.worldPos.y,
        shipState.position.z - b.worldPos.z
      );
      if (dist <= 48) {
        return {
          id: `portal-${b.portal.id}`,
          label: `${b.portal.label.toUpperCase()} · TRANSIT`,
          keyHint: "E",
          onTrigger: () => actions.transitionThroughPortal?.(b.portal)
        };
      }
    }
    return null;
  }

  function triggerPortal(portalId) {
    const portal = normalizedPortals.find(p => p.id === portalId) ?? null;
    if (!portal) return false;
    actions.transitionThroughPortal?.(portal);
    return true;
  }

  function getTelemetryText() {
    const speed = Math.hypot(shipState.velocity.x, shipState.velocity.y, shipState.velocity.z);
    return `ORBIT · ${speed.toFixed(1)} m/s · ${shipState.mode.toUpperCase()} · X ${shipState.position.x.toFixed(0)} · Z ${shipState.position.z.toFixed(0)}`;
  }

  function getDiagnostics() {
    const q = shipState.orientation;
    return {
      environment: "space",
      worldId: zone.worldId,
      position: [shipState.position.x, shipState.position.y, shipState.position.z],
      orientation: { x: q.x, y: q.y, z: q.z, w: q.w },
      quatLength: Math.hypot(q.x, q.y, q.z, q.w),
      flightMode: shipState.mode,
      cameraMode: cameraModes[cameraModeIndex],
      float32Safe: rebasedSafe,
      rebasedOrigin: { ...lastRebasedOrigin },
      counts: {
        stars: zone.starfield.stars.length + 1400,
        bodies: zone.orbitalBodies.length,
        stations: zone.stations.stations.length,
        portals: normalizedPortals.length
      },
      portals: normalizedPortals.map(p => ({ id: p.id, targetRef: p.targetRef, realmGate: p.realmGate }))
    };
  }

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
