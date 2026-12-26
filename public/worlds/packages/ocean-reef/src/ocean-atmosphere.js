// Depth-graded atmosphere: fog/lighting updates, vent chimneys, bubbles, marine snow,
// and bioluminescent specks that react to spotlight/sonar. Zero per-frame allocations.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { createRng } from "../../../../src/biomes/rng.js";
import { getDepthLighting } from "../../../../src/biomes/underwater-scene.js";
import { buildVentChimneyMesh } from "../../../../src/expansion-meshes/underwater-meshes.js";
import { createSoftParticleTexture } from "../../../../src/core/engine/procedural-pbr.js";
import { clamp, toThreeGeometry } from "./ocean-common.js";

export function buildOceanAtmosphere({ THREE, scene, zone, reducedMotion, fog, fogColor, surfaceUniforms, sunLight, causticsUniforms, disposables }) {
  const maxDepth = zone.dimensions.maxDepth ?? 42;
  const particleTex = createSoftParticleTexture(THREE, disposables);

  // Hydrothermal vent chimneys + rising bubble plumes.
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

  // Marine snow.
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

  // Bioluminescent specks in deeper trench (respond to sonar/spotlight).
  const bioCount = 140;
  const bioPositions = new Float32Array(bioCount * 3);
  const bioBase = new Float32Array(bioCount * 3);
  const bioPhase = new Float32Array(bioCount);
  const bioRng = createRng(7717);
  for (let i = 0; i < bioCount; i += 1) {
    const x = bioRng.range(-70, 70);
    const z = bioRng.range(-85, 55);
    const y = bioRng.range(-40, -12);
    bioBase[i * 3] = x;
    bioBase[i * 3 + 1] = y;
    bioBase[i * 3 + 2] = z;
    bioPositions[i * 3] = x;
    bioPositions[i * 3 + 1] = y;
    bioPositions[i * 3 + 2] = z;
    bioPhase[i] = bioRng.range(0, Math.PI * 2);
  }
  const bioGeo = new THREE.BufferGeometry();
  bioGeo.setAttribute("position", new THREE.BufferAttribute(bioPositions, 3));
  const bioMat = new THREE.PointsMaterial({
    map: particleTex,
    color: 0x7fffe6,
    size: 0.42,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const bioPoints = new THREE.Points(bioGeo, bioMat);
  bioPoints.name = "bioluminescent-specks";
  scene.add(bioPoints);

  // Scratch for depth color grading (no per-frame alloc).
  const deepTint = new THREE.Color(0x0a1f4a);
  const baseFog = new THREE.Color();

  function updateDepthAtmosphere(subState) {
    const depth = clamp(-subState.y, 0, maxDepth);
    const lighting = getDepthLighting(depth);
    baseFog.setRGB(
      lighting.waterColor[0] / 255,
      lighting.waterColor[1] / 255,
      lighting.waterColor[2] / 255
    ).multiplyScalar(0.72);
    // Deeper trench shifts gently cooler/deeper indigo-navy.
    const trenchT = clamp((depth - 10) / 28, 0, 1);
    fogColor.copy(baseFog).lerp(deepTint, trenchT * 0.55);
    scene.background.copy(fogColor);
    fog.color.copy(fogColor);
    surfaceUniforms.uFogColor.value.copy(fogColor);
    fog.density = lighting.fogDensity * 1.15 + trenchT * 0.012;
    sunLight.intensity = 1.2 + lighting.lightLevel * 1.5 - trenchT * 0.25;
    causticsUniforms.uCausticsIntensity.value = lighting.causticsIntensity * (1 - trenchT * 0.45);
  }

  function updateParticles(dt, simTime, { subState, sonarActive, floodlightOn }) {
    const speedMul = reducedMotion ? 0.35 : 1.0;
    const bArr = bubbleGeo.attributes.position.array;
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

    // Bioluminescent specks: visible in deeper water, pulse with sonar, brighten near spotlight.
    const depth = Math.max(0, -subState.y);
    const deepT = clamp((depth - 8) / 18, 0, 1);
    const sonarBoost = sonarActive ? 0.55 : 0.0;
    const lightBoost = floodlightOn ? 0.18 : 0.0;
    bioMat.opacity = clamp(deepT * (0.22 + sonarBoost + lightBoost), 0, 0.85);
    bioMat.size = 0.36 + (sonarActive ? 0.18 : 0.0);
    const drift = reducedMotion ? 0.02 : 0.12;
    const pArr = bioGeo.attributes.position.array;
    for (let i = 0; i < bioCount; i += 1) {
      const ph = bioPhase[i];
      pArr[i * 3] = bioBase[i * 3] + Math.sin(simTime * 0.35 + ph) * drift * 6;
      pArr[i * 3 + 1] = bioBase[i * 3 + 1] + Math.cos(simTime * 0.45 + ph * 1.3) * drift * 3;
      pArr[i * 3 + 2] = bioBase[i * 3 + 2] + Math.cos(simTime * 0.3 + ph) * drift * 6;
    }
    bioGeo.attributes.position.needsUpdate = true;
  }

  return {
    particleTex,
    updateDepthAtmosphere,
    updateParticles,
    getCounts: () => ({ bubbles: totalBubbles, snow: snowCount, bioSpecks: bioCount, vents: bubblePlumesData.length })
  };
}
