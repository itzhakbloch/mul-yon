// Diegetic world entries for Brooklyn: the Greenpoint waterfront (wide sunlit
// harbor, wooden pier apron, moored submarine) and a retro-futuristic launch
// shuttle on a compact pad at the far end of the avenue. Pure Three.js dressing
// plus boarding anchors consumed by brooklyn-interactions.js.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { addInstancedMesh, clamp, hash01, mergeStaticGeometries } from "./brooklyn-common.js";

export const SUBMARINE_WORLD_ID = "real-world:ocean:harbor-reef-dive";
export const SPACESHIP_WORLD_ID = "real-world:space:solar-orbit";

// Boarding anchors stay inside the walkable movement bounds so the E prompt is
// reachable, while the vehicles themselves sit past the street end.
export const PIER_BOARDING = Object.freeze({
  id: "board-submarine",
  kind: "submarine",
  label: "BOARD THE SUBMARINE",
  position: Object.freeze([1.6, -47.9]),
  radius: 4.6,
  targetWorldId: SUBMARINE_WORLD_ID
});

export const LAUNCHPAD_BOARDING = Object.freeze({
  id: "board-spaceship",
  kind: "spaceship",
  label: "BOARD THE SPACESHIP",
  position: Object.freeze([8.4, 24.5]),
  radius: 4.2,
  targetWorldId: SPACESHIP_WORLD_ID
});

const WATER_Y = -0.18;
const PIER_Y = 0.04;

function createHarborWater({ THREE, parent, disposables, centerX = 13, centerZ, width, depth }) {
  const geometry = new THREE.PlaneGeometry(width, depth, 128, 96);
  geometry.rotateX(-Math.PI / 2);
  const uniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color(0x102832) },
    uSkyColor: { value: new THREE.Color(0x9fb8c4) },
    uSunColor: { value: new THREE.Color(0xffe2b0) },
    uNightAmount: { value: 0 },
    uPierZ: { value: -49.5 }
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying float vCrest;

      float waveHeight(vec2 p, float t) {
        float w1 = sin(p.x * 0.32 + p.y * 0.16 + t * 0.90) * 0.048;
        float w2 = sin(p.x * -0.22 + p.y * 0.46 + t * 0.72 + 1.3) * 0.034;
        float w3 = sin(p.x * 0.62 + p.y * -0.40 + t * 1.20 + 2.7) * 0.018;
        float w4 = sin(p.x * -0.84 + p.y * -0.68 + t * 1.48 + 0.6) * 0.010;
        return w1 + w2 + w3 + w4;
      }

      void main() {
        vec4 worldBase = modelMatrix * vec4(position, 1.0);
        float distFade = 1.0 - smoothstep(65.0, 185.0, -worldBase.z);
        float eps = 0.28;
        float h = waveHeight(worldBase.xz, uTime) * distFade;
        float hx = waveHeight(worldBase.xz + vec2(eps, 0.0), uTime) * distFade;
        float hz = waveHeight(worldBase.xz + vec2(0.0, eps), uTime) * distFade;
        worldBase.y += h;
        vWorld = worldBase.xyz;
        vNormalW = normalize(vec3((h - hx) / eps, 1.0, (h - hz) / eps));
        vCrest = clamp((h + 0.06) * 7.5, 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldBase;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uSkyColor;
      uniform vec3 uSunColor;
      uniform float uNightAmount;
      uniform float uPierZ;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying float vCrest;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      void main() {
        vec2 xz = vWorld.xz;
        float distFade = 1.0 - smoothstep(45.0, 165.0, -vWorld.z);

        // Analytical multi-directional wave derivatives (4 scrolling octaves)
        float p1 = xz.x * 0.42 + xz.y * 0.24 + uTime * 1.05;
        float p2 = xz.x * -0.34 + xz.y * 0.72 + uTime * 0.88 + 1.3;
        float p3 = xz.x * 0.96 + xz.y * -0.64 + uTime * 1.42 + 2.7;
        float p4 = xz.x * -1.35 + xz.y * -1.08 + uTime * 1.78 + 0.6;
        float dfx = (cos(p1) * 0.42 * 0.28 + cos(p2) * -0.34 * 0.24 + cos(p3) * 0.96 * 0.11 + cos(p4) * -1.35 * 0.07);
        float dfz = (cos(p1) * 0.24 * 0.28 + cos(p2) * 0.72 * 0.24 + cos(p3) * -0.64 * 0.11 + cos(p4) * -1.08 * 0.07);
        float fragCrest = clamp(0.5 + (sin(p1) * 0.36 + sin(p2) * 0.30 + sin(p3) * 0.20 + sin(p4) * 0.14), 0.0, 1.0);

        // High-frequency value-noise micro-ripples
        float n1 = valueNoise(xz * 0.68 + vec2(uTime * 0.18, -uTime * 0.14));
        float n2 = valueNoise(xz * 1.45 + vec2(-uTime * 0.26, uTime * 0.21));
        float n3 = valueNoise(xz * 2.85 + vec2(uTime * 0.34, uTime * 0.17));
        float nx = dfx * 0.34 + (n1 - 0.5) * 0.34 + (n2 - 0.5) * 0.22 + (n3 - 0.5) * 0.12;
        float nz = dfz * 0.34 + (n2 - 0.5) * 0.34 + (n3 - 0.5) * 0.22 - (n1 - 0.5) * 0.12;
        vec3 N = normalize(vNormalW + vec3(nx, 0.0, nz) * (0.35 + 0.65 * distFade));
        vec3 V = normalize(cameraPosition - vWorld);

        // Crisp Schlick Fresnel sky reflection tuned for daylight, dusk, and night
        float cosTheta = max(dot(N, V), 0.0);
        float fresnel = 0.08 + (1.0 - 0.08) * pow(1.0 - cosTheta, 3.6);
        vec3 deepTint = mix(uDeepColor * 0.65, uDeepColor * 0.42 + vec3(0.01, 0.03, 0.06), uNightAmount);
        vec3 skyRefl = mix(uSkyColor * 0.58, uSkyColor * 0.48 + vec3(0.04, 0.07, 0.13), uNightAmount);
        vec3 color = mix(deepTint, skyRefl, clamp(fresnel * 0.78 + 0.08, 0.0, 0.86));

        // Clear trough-to-crest shading contrast
        float crestMix = mix(vCrest, fragCrest, 0.65);
        vec3 troughTint = deepTint * 0.58;
        vec3 crestTint = mix(color, skyRefl * 1.04 + vec3(0.03, 0.07, 0.10), 0.22);
        color = mix(troughTint, crestTint, smoothstep(0.18, 0.88, crestMix));

        // Subtle directional specular sun/moon glints
        vec3 sunDir = normalize(vec3(-0.28, mix(0.28, 0.42, uNightAmount), -0.86));
        vec3 H = normalize(sunDir + V);
        float specBroad = pow(max(dot(N, H), 0.0), mix(18.0, 26.0, uNightAmount));
        float specCrisp = pow(max(dot(N, H), 0.0), mix(80.0, 120.0, uNightAmount));
        vec3 glintTint = mix(uSunColor, vec3(0.78, 0.86, 1.0), uNightAmount * 0.55);
        color += glintTint * (specBroad * mix(0.18, 0.12, uNightAmount) + specCrisp * mix(0.55, 0.32, uNightAmount));

        // Warm harbor reflection ribbons from pier lamps
        float nearPierLamp = exp(-abs(xz.x - 1.6) * 0.11) * exp(-max(0.0, uPierZ - xz.y) * 0.06);
        float nearGreenpointLamp = exp(-abs(xz.x - 27.6) * 0.11) * exp(-max(0.0, uPierZ - xz.y) * 0.06);
        float shimmer = 0.45 + 0.55 * sin(xz.y * 1.8 - uTime * 2.1 + n2 * 5.0);
        color += vec3(1.0, 0.68, 0.34) * (nearPierLamp + nearGreenpointLamp) * shimmer * (0.14 + uNightAmount * 0.30);

        // Pier-edge shoreline foam near both pier aprons (Atlantic x~0, Greenpoint x~26)
        float distPierA = abs(xz.y - (uPierZ + 1.0)) + max(0.0, abs(xz.x) - 6.8) * 1.2;
        float distPierB = abs(xz.y - (uPierZ + 1.0)) + max(0.0, abs(xz.x - 26.0) - 6.8) * 1.2;
        float shoreDist = min(distPierA, distPierB);
        float foamNoise = valueNoise(xz * 2.6 + vec2(uTime * 0.28, -uTime * 0.19));
        float foamBand = (1.0 - smoothstep(0.0, 2.0, shoreDist)) * smoothstep(0.28, 0.72, foamNoise + crestMix * 0.32);
        float crestFoam = smoothstep(0.72, 0.96, crestMix * (0.55 + n2 * 0.95)) * 0.10 * distFade;
        vec3 foamColor = mix(vec3(0.66, 0.75, 0.82), vec3(0.42, 0.52, 0.64), uNightAmount * 0.60);
        color = mix(color, foamColor, clamp(foamBand * 0.62 + crestFoam, 0.0, 0.72));

        // Distance horizon haze blend
        float haze = smoothstep(65.0, 215.0, -vWorld.z);
        color = mix(color, uSkyColor, haze * 0.50);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "greenpoint-harbor-water";
  mesh.position.set(centerX, WATER_Y, centerZ);
  mesh.receiveShadow = false;
  parent.add(mesh);
  disposables.push(geometry, material);

  return {
    uniforms,
    setAtmosphere(atmo) {
      const horizon = Array.isArray(atmo?.horizonColor) ? atmo.horizonColor : null;
      const sun = Array.isArray(atmo?.sunColor) ? atmo.sunColor : null;
      uniforms.uNightAmount.value = clamp(Number(atmo?.nightAmount) || 0, 0, 1);
      if (horizon) uniforms.uSkyColor.value.setRGB(horizon[0] / 255, horizon[1] / 255, horizon[2] / 255);
      if (sun) uniforms.uSunColor.value.setRGB(sun[0] / 255, sun[1] / 255, sun[2] / 255);
      uniforms.uDeepColor.value.setRGB(
        0.04 + uniforms.uNightAmount.value * 0.015,
        0.10 + uniforms.uNightAmount.value * 0.025,
        0.14 + uniforms.uNightAmount.value * 0.035
      );
    }
  };
}

function buildPier({ THREE, parent, disposables, street, unitBoxGeo }) {
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a5c40, roughness: 0.9, metalness: 0 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x4e3a29, roughness: 0.94, metalness: 0 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x3a2f26, roughness: 0.7, metalness: 0.25 });
  disposables.push(woodMat, postMat, railMat);

  const pierStartZ = street.centerZ - street.length * 0.5 + 2.6; // just past the street end
  const pierEndZ = pierStartZ - 4.4;
  const pierHalfX = 5.6;

  const planks = [];
  const plankStep = 0.62;
  let index = 0;
  for (let z = pierStartZ; z >= pierEndZ; z -= plankStep) {
    const tone = hash01(412, index, 7);
    planks.push({
      p: [0, PIER_Y, z],
      s: [pierHalfX * 2, 0.12, 0.54],
      color: new THREE.Color().setHSL(0.08, 0.28, 0.22 + tone * 0.08)
    });
    index += 1;
  }
  addInstancedMesh(THREE, parent, unitBoxGeo, woodMat, planks, { receiveShadow: true });

  const posts = [];
  const rails = [];
  for (const x of [-pierHalfX + 0.3, -2.8, 0, 2.8, pierHalfX - 0.3]) {
    for (const z of [pierStartZ, (pierStartZ + pierEndZ) / 2, pierEndZ]) {
      posts.push({ p: [x, PIER_Y - 0.55, z], s: [0.22, 1.3, 0.22] });
    }
  }
  addInstancedMesh(THREE, parent, unitBoxGeo, postMat, posts);

  // Side railings only: the harbor-facing edge stays open for the submarine.
  for (const side of [-1, 1]) {
    const x = side * (pierHalfX - 0.12);
    for (let z = pierStartZ; z >= pierEndZ; z -= 1.1) {
      rails.push({ p: [x, PIER_Y + 0.5, z], s: [0.09, 1.0, 0.09] });
    }
    rails.push({ p: [x, PIER_Y + 0.96, (pierStartZ + pierEndZ) / 2], s: [0.08, 0.08, pierStartZ - pierEndZ] });
  }
  addInstancedMesh(THREE, parent, unitBoxGeo, railMat, rails);

  // Gangway stub toward the moored submarine.
  const gangway = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 1.6), woodMat);
  gangway.position.set(PIER_BOARDING.position[0], PIER_Y - 0.06, pierEndZ - 0.7);
  parent.add(gangway);

  return { pierStartZ, pierEndZ, pierHalfX };
}

function buildSubmarine({ THREE, parent, disposables, pier }) {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x3d4c54, roughness: 0.4, metalness: 0.42 });
  const subMetalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.38, metalness: 0.58 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1f2a30, roughness: 0.36, metalness: 0.7 });
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0x8be8f8,
    roughness: 0.08,
    metalness: 0.16,
    transparent: true,
    opacity: 0.44,
    emissive: new THREE.Color(0x164a58),
    emissiveIntensity: 0.6
  });
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0xff6b52, emissive: 0xff4a30, emissiveIntensity: 1.2, roughness: 0.5 });
  disposables.push(hullMat, subMetalMat, darkMat, domeMat, beaconMat);

  const hullGeo = new THREE.CapsuleGeometry(0.9, 3.2, 10, 20);
  hullGeo.rotateX(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.castShadow = true;
  group.add(hull);
  disposables.push(hullGeo);

  const bowDomeGeo = new THREE.SphereGeometry(0.7, 18, 14);
  const bowDome = new THREE.Mesh(bowDomeGeo, domeMat);
  bowDome.position.set(0, 0.04, -1.85);
  group.add(bowDome);
  disposables.push(bowDomeGeo);

  const subParts = [
    { geometry: new THREE.TorusGeometry(0.68, 0.07, 10, 24), position: [0, 0.04, -1.7], color: 0x1f2a30 },
    { geometry: new THREE.CylinderGeometry(0.3, 0.4, 0.8, 14), position: [0, 0.98, -0.1], scale: [0.72, 1, 1.5], color: 0x3d4c54 },
    { geometry: new THREE.CylinderGeometry(0.26, 0.28, 0.1, 14), position: [0, 1.4, -0.1], color: 0xdfe7ea },
    { geometry: new THREE.CylinderGeometry(0.03, 0.04, 0.66, 8), position: [0, 1.72, -0.16], color: 0x1f2a30 }
  ];
  for (const side of [-1, 1]) {
    subParts.push(
      { geometry: new THREE.BoxGeometry(1.0, 0.08, 0.5), position: [side * 1.08, -0.02, 0.1], rotation: [0, 0, side * -0.05], color: 0x1f2a30 },
      { geometry: new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8), position: [side * 0.56, -0.92, 0], rotation: [Math.PI / 2, 0, 0], color: 0x1f2a30 }
    );
  }
  const subPartsGeo = mergeStaticGeometries(THREE, subParts, { bakeColor: true, includeUv: false, disposeSources: true });
  group.add(new THREE.Mesh(subPartsGeo, subMetalMat));
  disposables.push(subPartsGeo);

  const beaconGeo = new THREE.SphereGeometry(0.07, 8, 6);
  const beacon = new THREE.Mesh(beaconGeo, beaconMat);
  beacon.position.set(0, 2.06, -0.16);
  group.add(beacon);
  disposables.push(beaconGeo);

  const bladeGeo = new THREE.BoxGeometry(0.1, 0.5, 0.04);
  const propParts = [0, 1, 2, 3].map(blade => {
    const angle = (blade / 4) * Math.PI * 2;
    return { geometry: bladeGeo, position: [-Math.sin(angle) * 0.26, Math.cos(angle) * 0.26, 0], rotation: [0, 0, angle] };
  });
  const propGeo = mergeStaticGeometries(THREE, propParts, { includeUv: false });
  bladeGeo.dispose();
  const propeller = new THREE.Mesh(propGeo, darkMat);
  propeller.position.set(0, 0, 1.85);
  group.add(propeller);
  disposables.push(propGeo);

  // Moored broadside along the pier, bow pointing east.
  group.rotation.order = "YXZ";
  group.rotation.y = Math.PI / 2;
  group.position.set(1.6, -0.15, pier.pierEndZ - 1.7);
  parent.add(group);

  // Pooled translucent surface foam rings expanded during the dive cutscene.
  const foamRings = [];
  const foamMats = [];
  for (let i = 0; i < 2; i += 1) {
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf4fafc,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const ringGeo = new THREE.TorusGeometry(1.7 + i * 0.8, 0.08 + i * 0.03, 6, 28);
    ringGeo.rotateX(Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.name = `submarine-foam-ring-${i}`;
    ring.position.set(group.position.x, WATER_Y + 0.03, group.position.z);
    ring.visible = false;
    parent.add(ring);
    disposables.push(ringGeo, ringMat);
    foamRings.push(ring);
    foamMats.push(ringMat);
  }

  const baseY = group.position.y;
  let cutsceneActive = false;

  function resetCutscene() {
    cutsceneActive = false;
    group.position.y = baseY;
    group.rotation.x = 0;
    group.rotation.z = 0;
    for (let i = 0; i < foamRings.length; i += 1) {
      foamRings[i].visible = false;
      foamMats[i].opacity = 0;
    }
  }

  function applyCutscene(frame, dt = 0.016) {
    if (!frame || frame.kind !== "submarine") return;
    cutsceneActive = true;
    group.position.y = baseY + frame.diveY;
    group.rotation.x = frame.pitchRad;
    group.rotation.z = 0;
    propeller.rotation.z += frame.propSpeed * dt;
    const expand = frame.foamExpand;
    for (let i = 0; i < foamRings.length; i += 1) {
      const ring = foamRings[i];
      ring.visible = expand > 0.01;
      const scale = 0.65 + expand * (1.25 + i * 0.55);
      ring.scale.set(scale * 1.45, 1, scale);
      foamMats[i].opacity = Math.max(0, (1 - expand * 0.65) * (i === 0 ? 0.55 : 0.36));
    }
  }

  return {
    group,
    propeller,
    beacon,
    origin: [group.position.x, baseY, group.position.z],
    applyCutscene,
    resetCutscene,
    update(dt, simTime, reducedMotion) {
      if (cutsceneActive) return;
      if (reducedMotion) {
        group.position.y = baseY;
        group.rotation.z = 0;
        group.rotation.x = 0;
        return;
      }
      group.position.y = baseY + Math.sin(simTime * 0.8) * 0.06;
      group.rotation.z = Math.sin(simTime * 0.55) * 0.015;
      group.rotation.x = Math.cos(simTime * 0.7) * 0.01;
      propeller.rotation.z += 0.35 * dt;
    }
  };
}

function buildLaunchpad({ THREE, parent, disposables, unitBoxGeo }) {
  const group = new THREE.Group();
  const padBaseMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.78, metalness: 0.22 });
  const hazardMat = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.7, metalness: 0.15 });
  const shuttleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.4, metalness: 0.48 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x9fe7f2, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.5, emissive: new THREE.Color(0x1d4a55), emissiveIntensity: 0.5
  });
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0xffb054, emissive: 0xff8c30, emissiveIntensity: 1.3, roughness: 0.5 });
  const shimmerMat = new THREE.MeshBasicMaterial({
    color: 0xffd9a0, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  disposables.push(padBaseMat, hazardMat, shuttleMat, glassMat, beaconMat, shimmerMat);

  const staticPadParts = [
    { geometry: new THREE.CylinderGeometry(2.4, 2.6, 0.16, 24), position: [0, 0.08, 0], color: 0x33383c },
    { geometry: new THREE.TorusGeometry(2.18, 0.06, 8, 32), position: [0, 0.17, 0], rotation: [Math.PI / 2, 0, 0], color: 0xc9a24a }
  ];
  const shuttleParts = [
    { geometry: new THREE.CylinderGeometry(0.36, 0.5, 0.55, 16), position: [0, 0.48, 0], color: 0x22282c },
    { geometry: new THREE.CylinderGeometry(0.52, 0.52, 2.1, 18), position: [0, 1.78, 0], color: 0xcfd6d9 },
    { geometry: new THREE.CylinderGeometry(0.53, 0.53, 0.24, 18), position: [0, 1.32, 0], color: 0x8f3c30 },
    { geometry: new THREE.ConeGeometry(0.52, 1.45, 18), position: [0, 3.55, 0], color: 0xcfd6d9 }
  ];

  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2;
    shuttleParts.push(
      { geometry: new THREE.BoxGeometry(0.1, 0.9, 0.62), position: [Math.sin(angle) * 0.62, 0.72, Math.cos(angle) * 0.62], rotation: [0, angle, 0], color: 0x8f3c30 },
      { geometry: new THREE.CylinderGeometry(0.045, 0.045, 0.8, 6), position: [Math.sin(angle) * 1.0, 0.3, Math.cos(angle) * 1.0], rotation: [-Math.sin(angle) * 0.45, 0, Math.cos(angle) * 0.45], color: 0x22282c },
      { geometry: new THREE.CylinderGeometry(0.16, 0.2, 0.06, 10), position: [Math.sin(angle) * 1.16, 0.19, Math.cos(angle) * 1.16], color: 0x22282c }
    );
    staticPadParts.push({
      geometry: new THREE.CylinderGeometry(0.014, 0.014, 1.5, 5),
      position: [Math.sin(angle) * 1.5, 0.85, Math.cos(angle) * 1.5],
      rotation: [-Math.sin(angle) * 0.55, 0, Math.cos(angle) * 0.55],
      color: 0x22282c
    });
  }
  for (let rung = 0; rung < 5; rung += 1) {
    shuttleParts.push({ geometry: new THREE.BoxGeometry(0.05, 0.05, 0.3), position: [-0.68, 0.6 + rung * 0.36, 0], color: 0x22282c });
  }
  for (const z of [-0.16, 0.16]) {
    shuttleParts.push({ geometry: new THREE.BoxGeometry(0.05, 1.7, 0.05), position: [-0.68, 1.32, z], color: 0x22282c });
  }

  const staticPadGeo = mergeStaticGeometries(THREE, staticPadParts, { bakeColor: true, includeUv: false, disposeSources: true });
  const staticPadMesh = new THREE.Mesh(staticPadGeo, padBaseMat);
  staticPadMesh.receiveShadow = true;
  group.add(staticPadMesh);
  disposables.push(staticPadGeo);

  const shuttleStack = new THREE.Group();
  shuttleStack.name = "launchpad-shuttle-stack";
  group.add(shuttleStack);

  const shuttleBodyGeo = mergeStaticGeometries(THREE, shuttleParts, { bakeColor: true, includeUv: false, disposeSources: true });
  const shuttleBodyMesh = new THREE.Mesh(shuttleBodyGeo, shuttleMat);
  shuttleBodyMesh.castShadow = true;
  shuttleStack.add(shuttleBodyMesh);
  disposables.push(shuttleBodyGeo);

  const canopyGeo = new THREE.SphereGeometry(0.3, 14, 10);
  const canopy = new THREE.Mesh(canopyGeo, glassMat);
  canopy.scale.set(0.9, 0.7, 1.25);
  canopy.position.set(0, 2.6, 0.34);
  shuttleStack.add(canopy);
  disposables.push(canopyGeo);

  const beaconGeo = new THREE.SphereGeometry(0.1, 10, 8);
  const beacon = new THREE.Mesh(beaconGeo, beaconMat);
  beacon.position.y = 4.42;
  shuttleStack.add(beacon);
  disposables.push(beaconGeo);

  const padBeaconGeo = mergeStaticGeometries(THREE, [0, 1, 2, 3].map(i => {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    return { geometry: new THREE.BoxGeometry(0.16, 0.1, 0.16), position: [Math.sin(angle) * 2.28, 0.2, Math.cos(angle) * 2.28] };
  }), { includeUv: false, disposeSources: true });
  const padBeaconMesh = new THREE.Mesh(padBeaconGeo, beaconMat);
  group.add(padBeaconMesh);
  const padBeacons = [padBeaconMesh];
  disposables.push(padBeaconGeo);

  const shimmerGeo = new THREE.ConeGeometry(0.34, 0.9, 12, 1, true);
  const shimmer = new THREE.Mesh(shimmerGeo, shimmerMat);
  shimmer.position.y = -0.02;
  shimmer.rotation.x = Math.PI;
  shuttleStack.add(shimmer);
  disposables.push(shimmerGeo);

  // Bright warm thruster flame cone + pooled exhaust smoke puffs (cutscene only).
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xffb354,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const flameGeo = new THREE.ConeGeometry(0.55, 1.9, 14);
  flameGeo.rotateX(Math.PI);
  const flameMesh = new THREE.Mesh(flameGeo, flameMat);
  flameMesh.name = "shuttle-thruster-flame";
  flameMesh.position.y = -0.55;
  flameMesh.visible = false;
  shuttleStack.add(flameMesh);
  disposables.push(flameGeo, flameMat);

  const exhaustGeo = new THREE.SphereGeometry(0.45, 10, 8);
  const exhaustPuffs = [];
  const exhaustMats = [];
  for (let i = 0; i < 8; i += 1) {
    const puffMat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xf2dfc8 : 0xd4b69e,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const puff = new THREE.Mesh(exhaustGeo, puffMat);
    puff.name = `shuttle-exhaust-puff-${i}`;
    puff.visible = false;
    group.add(puff);
    exhaustPuffs.push(puff);
    exhaustMats.push(puffMat);
    disposables.push(puffMat);
  }
  disposables.push(exhaustGeo);

  group.position.set(LAUNCHPAD_BOARDING.position[0], 0, LAUNCHPAD_BOARDING.position[1]);
  parent.add(group);

  // Compact approach apron between the sidewalk and the pad.
  addInstancedMesh(THREE, parent, unitBoxGeo, hazardMat, [
    { p: [LAUNCHPAD_BOARDING.position[0] - 2.6, 0.02, LAUNCHPAD_BOARDING.position[1] - 1.2], s: [1.4, 0.04, 0.5] },
    { p: [LAUNCHPAD_BOARDING.position[0] - 2.0, 0.02, LAUNCHPAD_BOARDING.position[1] - 2.0], s: [0.5, 0.04, 1.4] }
  ]);

  let cutsceneActive = false;

  function resetCutscene() {
    cutsceneActive = false;
    shuttleStack.position.set(0, 0, 0);
    flameMesh.visible = false;
    for (let i = 0; i < exhaustPuffs.length; i += 1) {
      exhaustPuffs[i].visible = false;
      exhaustMats[i].opacity = 0;
    }
  }

  function applyCutscene(frame) {
    if (!frame || frame.kind !== "spaceship") return;
    cutsceneActive = true;
    const rumbleX = frame.rumble > 0 ? Math.sin(frame.t * 140) * 0.06 * frame.rumble : 0;
    const rumbleZ = frame.rumble > 0 ? Math.cos(frame.t * 165) * 0.06 * frame.rumble : 0;
    shuttleStack.position.set(rumbleX, frame.liftY, rumbleZ);
    flameMesh.visible = frame.flameScale > 0.05;
    flameMesh.scale.set(0.8 + frame.flameScale * 0.16, frame.flameScale, 0.8 + frame.flameScale * 0.16);
    flameMesh.position.y = 0.28 - 0.95 * frame.flameScale;
    const expand = frame.smokeExpand;
    for (let i = 0; i < exhaustPuffs.length; i += 1) {
      const puff = exhaustPuffs[i];
      const angle = (i / exhaustPuffs.length) * Math.PI * 2;
      const dist = 0.65 + expand * (2.6 + (i % 3) * 0.95);
      const scale = 0.85 + expand * (2.0 + (i % 2) * 0.7);
      puff.visible = expand > 0.01;
      puff.position.set(Math.cos(angle) * dist, 0.35 + expand * (0.4 + (i % 3) * 0.32), Math.sin(angle) * dist);
      puff.scale.set(scale, scale * 0.7, scale);
      exhaustMats[i].opacity = Math.max(0, (1 - expand * 0.52) * 0.62);
    }
  }

  return {
    group,
    shuttleStack,
    beacon,
    padBeacons,
    shimmer,
    origin: [LAUNCHPAD_BOARDING.position[0], 0, LAUNCHPAD_BOARDING.position[1]],
    applyCutscene,
    resetCutscene,
    update(_dt, simTime, reducedMotion) {
      const pulse = reducedMotion ? 0.7 : 0.55 + Math.sin(simTime * 2.2) * 0.45;
      beaconMat.emissiveIntensity = 0.6 + pulse * 1.1;
      shimmerMat.opacity = reducedMotion ? 0.08 : 0.1 + Math.abs(Math.sin(simTime * 3.1)) * 0.12;
      shimmer.scale.y = reducedMotion ? 1 : 0.85 + Math.abs(Math.sin(simTime * 2.4)) * 0.4;
      if (cutsceneActive) return;
      shuttleStack.position.set(0, 0, 0);
    }
  };
}

/**
 * Build the wooden pier apron + moored submarine rig. Exported so the parallel
 * Greenpoint waterfront shares the exact same geometry and boarding contract.
 */
export function buildPierAndSubmarine({ THREE, parent, disposables, street, unitBoxGeo }) {
  const pier = buildPier({ THREE, parent, disposables, street, unitBoxGeo });
  const submarine = buildSubmarine({ THREE, parent, disposables, pier });
  return { pier, submarine, boarding: PIER_BOARDING };
}

/**
 * Build both diegetic entries. Returns boarding anchors plus a per-frame update
 * and an atmosphere hook. Every geometry/material lives in `disposables` so a
 * world unload returns the renderer to its baseline.
 */
export function buildWorldEntries({
  THREE,
  parent,
  street,
  unitBoxGeo,
  disposables,
  reducedMotion = false
}) {
  const waterfront = createHarborWater({
    THREE,
    parent,
    disposables,
    centerX: 13,
    centerZ: -140,
    width: 380,
    depth: 190
  });
  const pier = buildPier({ THREE, parent, disposables, street, unitBoxGeo });
  waterfront.uniforms.uPierZ.value = pier.pierEndZ;
  const submarine = buildSubmarine({ THREE, parent, disposables, pier });
  const launchpad = buildLaunchpad({ THREE, parent, disposables, unitBoxGeo });
  let waterTime = 0;

  return {
    boardings: [PIER_BOARDING, LAUNCHPAD_BOARDING],
    submarine,
    launchpad,
    waterfront,
    applyCutscene(frame, dt = 0.016) {
      if (!frame) return;
      if (frame.kind === "spaceship") launchpad.applyCutscene(frame);
      else if (frame.kind === "submarine") submarine.applyCutscene(frame, dt);
    },
    resetCutscene() {
      launchpad.resetCutscene();
      submarine.resetCutscene();
    },
    update(dt, simTime, isReducedMotion) {
      if (!isReducedMotion) {
        waterTime = Number.isFinite(simTime) ? simTime : waterTime + (Number.isFinite(dt) && dt > 0 ? dt : 0);
        waterfront.uniforms.uTime.value = waterTime;
      }
      submarine.update(dt, simTime, isReducedMotion);
      launchpad.update(dt, simTime, isReducedMotion);
    },
    setAtmosphere(atmo) {
      waterfront.setAtmosphere(atmo);
    }
  };
}
