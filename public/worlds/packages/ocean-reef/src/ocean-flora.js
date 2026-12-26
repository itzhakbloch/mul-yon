// Underwater flora: giant kelp forests, seagrass meadows, sea fans, tube sponges,
// and branching staghorn corals. Instanced where sensible, swaying, caustics-lit.
// Zero per-frame allocations. Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { createRng } from "../../../../src/biomes/rng.js";
import { buildCoralClusterMesh, buildKelpFrondMesh } from "../../../../src/expansion-meshes/underwater-meshes.js";
import { clamp, toThreeGeometry } from "./ocean-common.js";
import { attachCausticsShader, attachSwayShader } from "./ocean-shaders.js";

function makeSwayMaterial(THREE, { color, roughness = 0.7, metalness = 0.04, side = THREE.FrontSide, map = null, bumpMap = null, bumpScale = 0 }) {
  return new THREE.MeshStandardMaterial({
    color,
    map,
    bumpMap,
    bumpScale,
    roughness,
    metalness,
    side,
    vertexColors: false
  });
}

export function buildOceanFlora({ THREE, scene, zone, coralTex, causticsUniforms, swayUniforms }) {
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const fgRng = createRng(8842);

  // --- Giant kelp forests (tall 5-12m fronds) ---
  const kelpPure = buildKelpFrondMesh({ segments: 10, height: 1.0, width: 0.12 });
  const kelpGeo = toThreeGeometry(THREE, kelpPure, { includeSway: true });
  const kelpMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.04, side: THREE.DoubleSide });
  attachSwayShader(kelpMat, swayUniforms);
  attachCausticsShader(kelpMat, causticsUniforms);

  const kelpList = [];
  for (const item of zone.flora.descriptors) {
    if (item.kind === "kelp" || item.kind === "sea-grass") kelpList.push(item);
  }
  // Lush foreground kelp forest framed around spawn [0,-8,0], kept out of spawn corridor.
  for (let i = 0; i < 40; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * fgRng.range(6.5, 30);
    const z = fgRng.range(-62, -8);
    const y = zone.heightfield.heightAt(x, z);
    kelpList.push({ position: [x, y, z], height: fgRng.range(6.5, 12.5), radius: fgRng.range(0.55, 1.0), swayPhase: fgRng.range(0, Math.PI * 2), kind: "kelp" });
  }
  // Extra deep-edge kelp silhouettes for depth.
  for (let i = 0; i < 18; i += 1) {
    const x = fgRng.range(-75, 75);
    const z = fgRng.range(-85, -55);
    const y = zone.heightfield.heightAt(x, z);
    kelpList.push({ position: [x, y, z], height: fgRng.range(5.0, 9.0), radius: fgRng.range(0.5, 0.9), swayPhase: fgRng.range(0, Math.PI * 2), kind: "kelp" });
  }

  const kelpInst = new THREE.InstancedMesh(kelpGeo, kelpMat, kelpList.length);
  kelpInst.name = "flora-kelp";
  kelpInst.castShadow = true;
  kelpInst.receiveShadow = true;
  kelpList.forEach((item, i) => {
    const scaleH = Math.max(2.0, item.height * (item.kind === "sea-grass" ? 1.0 : 1.35));
    const scaleR = clamp(item.radius * 0.95, 0.45, 1.15);
    dummy.position.set(item.position[0], item.position[1] - 0.1, item.position[2]);
    dummy.rotation.set(0, item.swayPhase, 0);
    dummy.scale.set(scaleR, scaleH, scaleR);
    dummy.updateMatrix();
    kelpInst.setMatrixAt(i, dummy.matrix);
    tmpColor.setRGB(0.10 + (i % 5) * 0.022, 0.34 + (i % 4) * 0.06, 0.16 + (i % 3) * 0.035);
    kelpInst.setColorAt(i, tmpColor);
  });
  kelpInst.instanceMatrix.needsUpdate = true;
  if (kelpInst.instanceColor) kelpInst.instanceColor.needsUpdate = true;
  scene.add(kelpInst);

  // --- Seagrass meadows (dense slender blades) ---
  const grassPure = buildKelpFrondMesh({ segments: 4, height: 1.0, width: 0.06 });
  const grassGeo = toThreeGeometry(THREE, grassPure, { includeSway: true });
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x6fb86a, roughness: 0.78, metalness: 0.02, side: THREE.DoubleSide });
  attachSwayShader(grassMat, swayUniforms);
  attachCausticsShader(grassMat, causticsUniforms);
  const grassCount = 220;
  const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
  grassInst.name = "flora-seagrass";
  grassInst.receiveShadow = true;
  for (let i = 0; i < grassCount; i += 1) {
    // Sandy channels/meadows around mid reef.
    const patch = i % 3;
    const cx = patch === 0 ? -10 : patch === 1 ? 14 : 0;
    const cz = patch === 0 ? -18 : patch === 1 ? -26 : -36;
    const x = cx + fgRng.range(-10, 10);
    const z = cz + fgRng.range(-8, 8);
    const y = zone.heightfield.heightAt(x, z);
    dummy.position.set(x, y - 0.05, z);
    dummy.rotation.set(0, fgRng.range(0, Math.PI * 2), 0);
    const h = fgRng.range(0.8, 1.9);
    const w = fgRng.range(0.35, 0.7);
    dummy.scale.set(w, h, w);
    dummy.updateMatrix();
    grassInst.setMatrixAt(i, dummy.matrix);
    tmpColor.setRGB(0.22 + (i % 4) * 0.03, 0.52 + (i % 5) * 0.04, 0.18 + (i % 3) * 0.02);
    grassInst.setColorAt(i, tmpColor);
  }
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  scene.add(grassInst);

  // --- Gorgonian sea fans (swaying) ---
  const fanPure = buildCoralClusterMesh({ kind: "coral-fan", seed: 204 });
  const fanGeo = toThreeGeometry(THREE, fanPure, { includeSway: true });
  const fanMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    bumpMap: coralTex.bumpMap,
    bumpScale: 0.16,
    roughness: 0.78,
    metalness: 0.04,
    side: THREE.DoubleSide
  });
  attachSwayShader(fanMat, swayUniforms);
  attachCausticsShader(fanMat, causticsUniforms);
  const fanList = [];
  for (const item of zone.flora.descriptors) {
    if (item.kind === "coral-fan") fanList.push(item);
  }
  for (let i = 0; i < 24; i += 1) {
    const x = fgRng.range(-28, 28);
    const z = fgRng.range(-48, -10);
    const y = zone.heightfield.heightAt(x, z);
    fanList.push({ position: [x, y, z], height: fgRng.range(1.8, 3.8), radius: fgRng.range(1.2, 2.4), swayPhase: fgRng.range(0, Math.PI * 2) });
  }
  const fanInst = new THREE.InstancedMesh(fanGeo, fanMat, fanList.length);
  fanInst.name = "flora-coral-fan";
  fanInst.castShadow = true;
  fanInst.receiveShadow = true;
  const fanPalette = [0xeb6a7a, 0xff8c5a, 0xe85a98, 0xf2b44f, 0x7b5fd6];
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

  // --- Tube sponges (vibrant, static sway minimal) ---
  const spongeGeo = new THREE.CylinderGeometry(0.18, 0.26, 1.0, 8, 1, true);
  spongeGeo.translate(0, 0.5, 0);
  const spongeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.03,
    side: THREE.DoubleSide,
    bumpMap: coralTex.bumpMap,
    bumpScale: 0.2
  });
  attachCausticsShader(spongeMat, causticsUniforms);
  const spongeCount = 36;
  const spongeInst = new THREE.InstancedMesh(spongeGeo, spongeMat, spongeCount);
  spongeInst.name = "flora-tube-sponges";
  spongeInst.castShadow = true;
  spongeInst.receiveShadow = true;
  const spongePalette = [0xf2b44f, 0xe86ab0, 0x7f6ae8, 0x4fc6b0];
  for (let i = 0; i < spongeCount; i += 1) {
    const x = fgRng.range(-30, 30);
    const z = fgRng.range(-50, -8);
    const y = zone.heightfield.heightAt(x, z);
    dummy.position.set(x, y - 0.02, z);
    dummy.rotation.set(fgRng.range(-0.12, 0.12), fgRng.range(0, Math.PI * 2), fgRng.range(-0.12, 0.12));
    const h = fgRng.range(1.2, 2.8);
    const r = fgRng.range(0.7, 1.4);
    dummy.scale.set(r, h, r);
    dummy.updateMatrix();
    spongeInst.setMatrixAt(i, dummy.matrix);
    tmpColor.setHex(spongePalette[i % spongePalette.length]);
    spongeInst.setColorAt(i, tmpColor);
  }
  spongeInst.instanceMatrix.needsUpdate = true;
  if (spongeInst.instanceColor) spongeInst.instanceColor.needsUpdate = true;
  scene.add(spongeInst);

  // --- Branching staghorn corals (vibrant) ---
  const stagGeo = new THREE.CylinderGeometry(0.06, 0.09, 1.0, 6);
  stagGeo.translate(0, 0.5, 0);
  const stagMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.76, metalness: 0.04 });
  attachCausticsShader(stagMat, causticsUniforms);
  // Each staghorn cluster uses 4 branches = 4 instances per cluster.
  const stagClusters = 22;
  const stagInst = new THREE.InstancedMesh(stagGeo, stagMat, stagClusters * 4);
  stagInst.name = "flora-staghorn-coral";
  stagInst.castShadow = true;
  stagInst.receiveShadow = true;
  const stagPalette = [0xff8a5a, 0x4fd3c4, 0xf3c45f, 0xc86cf0];
  let stagIndex = 0;
  for (let c = 0; c < stagClusters; c += 1) {
    const x = fgRng.range(-26, 26);
    const z = fgRng.range(-44, -10);
    const y = zone.heightfield.heightAt(x, z);
    const baseYaw = fgRng.range(0, Math.PI * 2);
    const color = stagPalette[c % stagPalette.length];
    for (let b = 0; b < 4; b += 1) {
      const yaw = baseYaw + (b * Math.PI) / 2 + fgRng.range(-0.25, 0.25);
      const lean = fgRng.range(0.25, 0.55);
      dummy.position.set(x + Math.sin(yaw) * 0.12, y - 0.02, z + Math.cos(yaw) * 0.12);
      dummy.rotation.set(Math.sin(yaw) * lean, yaw, Math.cos(yaw) * lean);
      const h = fgRng.range(0.9, 1.8);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      stagInst.setMatrixAt(stagIndex, dummy.matrix);
      tmpColor.setHex(color);
      stagInst.setColorAt(stagIndex, tmpColor);
      stagIndex += 1;
    }
  }
  stagInst.instanceMatrix.needsUpdate = true;
  if (stagInst.instanceColor) stagInst.instanceColor.needsUpdate = true;
  scene.add(stagInst);

  // --- Brain/dome corals (grounded, static) ---
  const brainPure = buildCoralClusterMesh({ kind: "coral-brain", seed: 307 });
  const brainGeo = toThreeGeometry(THREE, brainPure, { includeSway: false });
  const brainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    bumpMap: coralTex.bumpMap,
    bumpScale: 0.25,
    roughness: 0.85,
    metalness: 0.02
  });
  attachCausticsShader(brainMat, causticsUniforms);
  const brainList = [];
  for (const item of zone.flora.descriptors) {
    if (item.kind !== "kelp" && item.kind !== "sea-grass" && item.kind !== "coral-fan") brainList.push(item);
  }
  for (let i = 0; i < 18; i += 1) {
    const x = fgRng.range(-24, 24);
    const z = fgRng.range(-42, -10);
    const y = zone.heightfield.heightAt(x, z);
    brainList.push({ position: [x, y, z], height: fgRng.range(1.1, 2.2), radius: fgRng.range(1.0, 2.2), swayPhase: fgRng.range(0, Math.PI * 2) });
  }
  const brainInst = new THREE.InstancedMesh(brainGeo, brainMat, brainList.length);
  brainInst.name = "flora-coral-brain";
  brainInst.castShadow = true;
  brainInst.receiveShadow = true;
  const brainPalette = [0xe89b4d, 0xd8b85a, 0xb87ee0, 0x6ac4a8, 0xff7f66];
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

  return {
    kelpCount: kelpList.length,
    seagrassCount: grassCount,
    fanCount: fanList.length,
    spongeCount: spongeCount,
    staghornCount: stagClusters,
    brainCount: brainList.length,
    getCounts() {
      return {
        kelp: kelpList.length,
        seagrass: grassCount,
        coralFans: fanList.length,
        tubeSponges: spongeCount,
        staghornCorals: stagClusters,
        brainCorals: brainList.length
      };
    }
  };
}
