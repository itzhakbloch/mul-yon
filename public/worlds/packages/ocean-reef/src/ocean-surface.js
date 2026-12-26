// Water surface underside (Snell window + sunlit above-water sheen) and the
// volumetric god-ray shaft band. Split out of ocean-scene-adapter.js.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { createRng } from "../../../../src/biomes/rng.js";

/**
 * Build the surface sheet and sun shafts. Returns the live uniforms/groups the
 * adapter animates each frame.
 */
export function buildOceanSurfaceAndShafts({ THREE, scene, zone, reducedMotion, causticsTex, fogColor }) {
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
  return { surfaceUniforms, shaftUniforms, shaftGroup };
}
