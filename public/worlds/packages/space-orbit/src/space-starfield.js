// Multi-hue twinkling starfield, layered nebula glow sprites, and the solar
// corona disc. Pure builders over THREE with deterministic seeded placement.

import { createRng } from "../../../../src/biomes/rng.js";
import { SPACE_LAYOUT, SPACE_STAR_EXTRA_COUNT, clamp } from "./space-config.js";

const STAR_TINTS = Object.freeze([
  Object.freeze([0.62, 0.78, 1.0]),
  Object.freeze([0.8, 0.9, 1.0]),
  Object.freeze([1.0, 0.98, 0.95]),
  Object.freeze([1.0, 0.86, 0.64]),
  Object.freeze([1.0, 0.72, 0.48]),
  Object.freeze([1.0, 0.68, 0.72]),
  Object.freeze([0.58, 0.95, 0.96])
]);

export function buildStarfieldPoints(THREE, starfield, reducedMotion, disposables, pixelRatio = 1) {
  const extraCount = SPACE_STAR_EXTRA_COUNT;
  const baseCount = starfield.stars.length;
  const total = baseCount + extraCount;
  const positions = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  const sizes = new Float32Array(total);
  const phases = new Float32Array(total);
  const rng = createRng(4021);
  const radius = 5600;

  for (let i = 0; i < baseCount; i += 1) {
    const s = starfield.stars[i];
    const tint = STAR_TINTS[(i * 5) % STAR_TINTS.length];
    positions[i * 3] = s.direction[0] * radius;
    positions[i * 3 + 1] = s.direction[1] * radius;
    positions[i * 3 + 2] = s.direction[2] * radius;
    const lift = 0.82 + (s.brightness ?? 0.5) * 0.18;
    colors[i * 3] = clamp((s.color[0] / 255) * tint[0] * lift, 0, 1);
    colors[i * 3 + 1] = clamp((s.color[1] / 255) * tint[1] * lift, 0, 1);
    colors[i * 3 + 2] = clamp((s.color[2] / 255) * tint[2] * lift, 0, 1);
    sizes[i] = 1.6 + s.brightness * 3.8;
    phases[i] = rng.range(0, Math.PI * 2);
  }

  for (let i = 0; i < extraCount; i += 1) {
    const idx = baseCount + i;
    const isBand = i < 900;
    const angle = rng.range(0, Math.PI * 2);
    const lat = isBand ? (rng.range(-1, 1) * rng.range(-1, 1)) * 0.34 : Math.asin(rng.range(-1, 1));
    const px = Math.cos(lat) * Math.cos(angle);
    let py = Math.sin(lat);
    let pz = Math.cos(lat) * Math.sin(angle);
    if (isBand) {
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
    const tint = STAR_TINTS[Math.floor(rng.range(0, STAR_TINTS.length)) % STAR_TINTS.length];
    const bright = isBand ? rng.range(0.42, 0.82) : rng.range(0.46, 0.98);
    colors[idx * 3] = clamp(tint[0] * bright, 0, 1);
    colors[idx * 3 + 1] = clamp(tint[1] * bright, 0, 1);
    colors[idx * 3 + 2] = clamp(tint[2] * bright, 0, 1);
    sizes[idx] = isBand ? rng.range(1.0, 2.1) : rng.range(1.2, 2.7);
    phases[idx] = rng.range(0, Math.PI * 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

  const uniforms = {
    uTime: { value: 0 },
    uTwinkle: { value: reducedMotion ? 0.0 : 0.26 },
    uPixelRatio: { value: clamp(Number.isFinite(pixelRatio) ? pixelRatio : 1, 1, 2) }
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
        vec2 q = abs(c);
        float d = length(c) * 2.0;
        if (d > 1.0) discard;
        float core = exp(-d * d * 6.6);
        float halo = exp(-d * 3.1) * 0.32;
        float spikes = (smoothstep(0.5, 0.0, q.x) * exp(-q.y * 26.0)
          + smoothstep(0.5, 0.0, q.y) * exp(-q.x * 26.0)) * 0.26;
        float alpha = clamp(core + halo + spikes, 0.0, 1.0);
        gl_FragColor = vec4(vColor, alpha * vAlpha);
      }
    `
  });

  disposables.push(geo, mat);
  return { points: new THREE.Points(geo, mat), uniforms, total };
}

export function buildNebulaGlow(THREE, nebulaTexture, disposables, sprites = SPACE_LAYOUT.nebulaSprites) {
  const group = new THREE.Group();
  group.name = "nebula-glow";
  const spritesList = Array.isArray(sprites) && sprites.length > 0 ? sprites : SPACE_LAYOUT.nebulaSprites;
  const built = [];
  for (let i = 0; i < spritesList.length; i += 1) {
    const spec = spritesList[i];
    const material = new THREE.SpriteMaterial({
      map: nebulaTexture,
      color: spec.color,
      transparent: true,
      opacity: spec.opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(spec.position[0], spec.position[1], spec.position[2]);
    sprite.scale.set(spec.scale[0], spec.scale[1], 1);
    disposables.push(material);
    group.add(sprite);
    built.push({ sprite, material, baseOpacity: spec.opacity, phase: i * 1.7 });
  }
  return { group, sprites: built };
}

export function updateNebulaGlow(nebula, simTime, reducedMotion) {
  for (let i = 0; i < nebula.sprites.length; i += 1) {
    const item = nebula.sprites[i];
    const pulse = reducedMotion ? 1 : 0.9 + 0.1 * Math.sin(simTime * 0.18 + item.phase);
    item.material.opacity = item.baseOpacity * pulse;
  }
}

export function buildSunDisc(THREE, coronaTexture, sunDir, disposables, options = {}) {
  const group = new THREE.Group();
  group.name = options.name ?? "solar-corona";
  const haloColor = Number.isFinite(options.haloColor) ? options.haloColor : 0xffc982;
  const coreColor = Number.isFinite(options.coreColor) ? options.coreColor : 0xfff3d6;
  const haloSize = Number.isFinite(options.haloScale) && options.haloScale > 0 ? options.haloScale : 1400;
  const coreScale = Number.isFinite(options.coreScale) && options.coreScale > 0 ? options.coreScale : 430;
  const distance = Number.isFinite(options.distance) && options.distance > 0 ? options.distance : 4800;
  const haloMat = new THREE.SpriteMaterial({
    map: coronaTexture,
    color: haloColor,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const coreMat = new THREE.SpriteMaterial({
    map: coronaTexture,
    color: coreColor,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(haloSize, haloSize, 1);
  const core = new THREE.Sprite(coreMat);
  core.scale.set(coreScale, coreScale, 1);
  disposables.push(haloMat, coreMat);
  group.add(halo, core);
  const offset = sunDir.clone().multiplyScalar(distance);
  group.position.copy(offset);
  return { group, offset };
}
