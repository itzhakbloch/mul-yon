// Procedural space bodies: layered Earth and Moon, Fresnel atmosphere shell,
// tilted multi-band ringed gas giant, and an InstancedMesh asteroid belt.

import { createRng } from "../../../../src/biomes/rng.js";
import {
  SPACE_ASTEROID_COUNT,
  SPACE_LAYOUT,
  clamp,
  writeAsteroidPose
} from "./space-config.js";

const EARTH_RAYLEIGH = Object.freeze([0.26, 0.64, 1.0]);
const EARTH_SUNSET = Object.freeze([1.0, 0.56, 0.28]);
const GIANT_RAYLEIGH = Object.freeze([0.98, 0.72, 0.44]);
const GIANT_SUNSET = Object.freeze([1.0, 0.42, 0.22]);

/** Additive Fresnel limb shader (no MeshPhysicalMaterial transmission). */
export function buildAtmosphereMesh(THREE, radius, sunDirVec, disposables, options = {}) {
  const rayleigh = options.rayleigh ?? EARTH_RAYLEIGH;
  const sunset = options.sunset ?? EARTH_SUNSET;
  const geo = new THREE.SphereGeometry(radius, 64, 48);
  const uniforms = {
    uSunDir: { value: sunDirVec.clone().normalize() },
    uRayleigh: { value: new THREE.Vector3(rayleigh[0], rayleigh[1], rayleigh[2]) },
    uSunset: { value: new THREE.Vector3(sunset[0], sunset[1], sunset[2]) },
    uRimPower: { value: options.rimPower ?? 3.1 },
    uIntensity: { value: options.intensity ?? 1 }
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
      uniform vec3 uRayleigh;
      uniform vec3 uSunset;
      uniform float uRimPower;
      uniform float uIntensity;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = clamp(dot(normalize(vWorldNormal), -viewDir), 0.0, 1.0);
        float rim = pow(1.0 - ndotv, uRimPower);
        float sunFacing = dot(normalize(vWorldNormal), normalize(uSunDir));
        float dayWeight = smoothstep(-0.35, 0.48, sunFacing);
        float terminator = exp(-pow(sunFacing * 3.8, 2.0));
        vec3 col = mix(uRayleigh, uSunset, terminator * 0.35) * rim * (0.14 + dayWeight * 1.15) * uIntensity;
        gl_FragColor = vec4(col, rim * (0.2 + dayWeight * 0.85) * clamp(uIntensity, 0.0, 1.0));
      }
    `
  });
  disposables.push(geo, mat);
  return { mesh: new THREE.Mesh(geo, mat), uniforms };
}

export function buildEarthSystem(THREE, earthTex, earthRadius, sunDirVec, disposables, options = {}) {
  const name = options.name ?? "planet-earth";
  const axialTilt = Number.isFinite(options.axialTilt) ? options.axialTilt : 0.24;
  const cloudOffset = Number.isFinite(options.cloudOffset) ? options.cloudOffset : 18;
  const atmosphereOffset = Number.isFinite(options.atmosphereOffset) ? options.atmosphereOffset : 68;
  const group = new THREE.Group();
  group.name = name;
  const earthMat = new THREE.MeshStandardMaterial({
    map: earthTex.map,
    bumpMap: earthTex.bumpMap,
    bumpScale: 2.6,
    roughnessMap: earthTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.06,
    emissive: new THREE.Color(0xffd088),
    emissiveMap: earthTex.nightMap,
    emissiveIntensity: 0.55
  });
  const earthSphere = new THREE.Mesh(new THREE.SphereGeometry(earthRadius, 64, 48), earthMat);
  earthSphere.rotation.z = axialTilt;
  group.add(earthSphere);

  const cloudMat = new THREE.MeshStandardMaterial({
    map: earthTex.cloudMap,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    roughness: 0.92,
    metalness: 0
  });
  const cloudGeo = new THREE.SphereGeometry(earthRadius + cloudOffset, 64, 48);
  const cloudSphere = new THREE.Mesh(cloudGeo, cloudMat);
  const cloudHigh = new THREE.Mesh(cloudGeo, cloudMat);
  cloudHigh.scale.setScalar(1.016);
  cloudHigh.rotation.y = 1.1;
  group.add(cloudSphere, cloudHigh);

  const atmosphere = buildAtmosphereMesh(THREE, earthRadius + atmosphereOffset, sunDirVec, disposables);
  group.add(atmosphere.mesh);
  disposables.push(earthMat, cloudMat);
  return { group, earthSphere, cloudSphere, cloudHigh, atmosphere };
}

export function buildMoonMesh(THREE, moonTex, disposables, options = {}) {
  const radius = Number.isFinite(options.radius) && options.radius > 0 ? options.radius : 210;
  const name = options.name ?? "planet-moon";
  const bumpScale = Number.isFinite(options.bumpScale) ? options.bumpScale : 14;
  const moonMat = new THREE.MeshStandardMaterial({
    map: moonTex.map,
    bumpMap: moonTex.bumpMap,
    bumpScale,
    roughness: 0.94,
    metalness: 0.02
  });
  const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 36), moonMat);
  moonMesh.name = name;
  disposables.push(moonMat);
  return moonMesh;
}

function remapRingUV(THREE, geometry, inner, outer) {
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const span = Math.max(1e-6, outer - inner);
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const radial = clamp((Math.hypot(x, y) - inner) / span, 0, 1);
    uv.setXY(i, radial, 0.5);
  }
  uv.needsUpdate = true;
  return geometry;
}

export function buildRingedGasGiant(THREE, gasTex, ringTextures, sunDirVec, disposables, options = {}) {
  const spec = options.spec ?? SPACE_LAYOUT.gasGiant;
  const group = new THREE.Group();
  group.name = options.name ?? "ringed-gas-giant";

  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.x = spec.tiltX;
  tiltGroup.rotation.z = spec.tiltZ;
  group.add(tiltGroup);

  const planetPivot = new THREE.Group();
  planetPivot.rotation.z = spec.axialTilt;
  tiltGroup.add(planetPivot);

  const planetMat = new THREE.MeshStandardMaterial({
    map: gasTex.map,
    bumpMap: gasTex.bumpMap,
    bumpScale: 4.2,
    roughness: 0.86,
    metalness: 0.03,
    emissive: new THREE.Color(0x3a1f0c),
    emissiveIntensity: 0.24
  });
  const planet = new THREE.Mesh(new THREE.SphereGeometry(spec.radius, 48, 32), planetMat);
  planet.name = "gas-giant-core";
  planetPivot.add(planet);

  const halo = buildAtmosphereMesh(THREE, spec.radius + 10, sunDirVec, disposables, {
    rayleigh: GIANT_RAYLEIGH,
    sunset: GIANT_SUNSET,
    rimPower: 2.6,
    intensity: 0.72
  });
  planetPivot.add(halo.mesh);

  const ringGroup = new THREE.Group();
  ringGroup.name = "gas-giant-ring-bands";
  ringGroup.rotation.x = Math.PI / 2;
  tiltGroup.add(ringGroup);

  const rings = [];
  for (let i = 0; i < spec.ringBands.length; i += 1) {
    const band = spec.ringBands[i];
    const geo = remapRingUV(THREE, new THREE.RingGeometry(band.inner, band.outer, 96, 1), band.inner, band.outer);
    const mat = new THREE.MeshBasicMaterial({
      map: ringTextures[i],
      color: band.tint,
      transparent: true,
      opacity: band.opacity,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ring = new THREE.Mesh(geo, mat);
    ring.name = `gas-giant-ring-${band.palette}`;
    ringGroup.add(ring);
    rings.push(ring);
    disposables.push(geo, mat);
  }
  disposables.push(planetMat);
  return { group, tiltGroup, planetPivot, planet, rings, ringGroup, halo };
}

export function updateAsteroidBelt(belt, simTime, reducedMotion, beltSpec = SPACE_LAYOUT.asteroidBelt) {
  const dummy = belt.dummy;
  const pose = belt.pose;
  for (let i = 0; i < belt.descriptors.length; i += 1) {
    const desc = belt.descriptors[i];
    writeAsteroidPose(pose, desc, simTime, reducedMotion, beltSpec);
    dummy.position.set(pose.x, pose.y, pose.z);
    dummy.rotation.set(pose.rx, pose.ry, pose.rz);
    dummy.scale.set(desc.scaleX, desc.scaleY, desc.scaleZ);
    dummy.updateMatrix();
    belt.mesh.setMatrixAt(i, dummy.matrix);
  }
  belt.mesh.instanceMatrix.needsUpdate = true;
}

export function buildAsteroidBelt(
  THREE,
  disposables,
  spec = SPACE_LAYOUT.asteroidBelt,
  count = SPACE_ASTEROID_COUNT,
  options = {}
) {
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xb8ab98,
    roughness: 0.94,
    metalness: 0.08,
    flatShading: true
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.name = options.name ?? "asteroid-belt";
  mesh.frustumCulled = false;
  disposables.push(geo, mat);

  const rng = createRng(spec.seed);
  const palette = [
    new THREE.Color(0x9b8e7d),
    new THREE.Color(0xb8a48d),
    new THREE.Color(0x7d8590),
    new THREE.Color(0xc9b295),
    new THREE.Color(0x6f6a63)
  ];
  const descriptors = [];
  for (let i = 0; i < count; i += 1) {
    const big = i % 13 === 0;
    const baseScale = big ? rng.range(9, 16) : rng.range(2.2, 7.4);
    const radialScale = rng.range(0.72, 1.3);
    const desc = {
      angle: (i / count) * Math.PI * 2 + rng.range(-0.35, 0.35),
      radius: rng.range(spec.innerRadius, spec.outerRadius),
      radialWobble: rng.range(0, 18),
      height: rng.range(-spec.heightSpread, spec.heightSpread),
      verticalWobble: rng.range(0, 11),
      phase: rng.range(0, Math.PI * 2),
      angularSpeed: rng.range(0.014, 0.042),
      tiltX: rng.range(0, Math.PI * 2),
      tiltY: rng.range(0, Math.PI * 2),
      tiltZ: rng.range(0, Math.PI * 2),
      spinX: rng.range(-0.65, 0.65),
      spinY: rng.range(-0.65, 0.65),
      spinZ: rng.range(-0.65, 0.65),
      scaleX: baseScale * radialScale,
      scaleY: baseScale * rng.range(0.7, 1.25),
      scaleZ: baseScale * rng.range(0.72, 1.18)
    };
    descriptors.push(desc);
    mesh.setColorAt(i, palette[Math.floor(rng.range(0, palette.length)) % palette.length]);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  const belt = {
    mesh,
    dummy: new THREE.Object3D(),
    descriptors,
    count,
    spec,
    pose: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 }
  };
  updateAsteroidBelt(belt, 0, false, spec);
  return belt;
}
