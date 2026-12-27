// Brooklyn distance: the street-end backdrop and the layered skyline band that
// terminates the avenue in urban depth at both ends.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { getStreetBackdropElements } from "../data/street-backdrop.js";
import { addInstancedMesh, hash01, rgbToHex } from "./brooklyn-common.js";

export function buildSkyline({
  THREE,
  parent,
  data,
  street,
  skylineTex,
  unitBoxGeo,
  disposables,
  excludeBoxes = []
}) {
  const distanceGlowMaterials = [];
  const backdropMasonryMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: skylineTex.map,
    emissive: 0xffc06a,
    emissiveMap: skylineTex.emissiveMap,
    emissiveIntensity: 0.05,
    roughness: 0.95,
    metalness: 0
  });
  distanceGlowMaterials.push(backdropMasonryMat);
  const backdropWaterMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.35, envMapIntensity: 0.6 });
  const backdropSteelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.35 });
  const backdropWoodMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0 });
  const backdropGlowWarmMat = new THREE.MeshStandardMaterial({ color: 0xffc670, emissive: 0xffb45a, emissiveIntensity: 0.8, roughness: 0.4, transparent: true, opacity: 0, depthWrite: false });
  const backdropGlowCoolMat = new THREE.MeshStandardMaterial({ color: 0xbcd4e8, emissive: 0x9cc4e8, emissiveIntensity: 0.6, roughness: 0.4, transparent: true, opacity: 0, depthWrite: false });
  distanceGlowMaterials.push(backdropGlowWarmMat, backdropGlowCoolMat);

  const isExcluded = (ex, ez, hx, hz) => {
    if (!Array.isArray(excludeBoxes) || excludeBoxes.length === 0) return false;
    for (let bi = 0; bi < excludeBoxes.length; bi += 1) {
      const box = excludeBoxes[bi];
      if (ex + hx > box.minX && ex - hx < box.maxX && ez + hz > box.minZ && ez - hz < box.maxZ) {
        return true;
      }
    }
    return false;
  };

  if (data.backdrop) {
    const backdrop = getStreetBackdropElements(data.backdrop, {
      movementBounds: data.movementBounds,
      floorSize: data.floor?.size ?? 80,
      street,
      spawn: data.spawn?.position
    });
    if (backdrop.ok) {
      const masonry = [];
      const water = [];
      const steel = [];
      const wood = [];
      const glowWarm = [];
      const glowCool = [];
      for (const el of backdrop.elements) {
        if (!Array.isArray(el.size) || !Array.isArray(el.position)) continue;
        if (isExcluded(el.position[0], el.position[2], el.size[0] * 0.5, el.size[2] * 0.5)) continue;
        const transform = {
          p: [el.position[0], el.position[1] + el.size[1] * 0.5, el.position[2]],
          s: [el.size[0], el.size[1], el.size[2]],
          color: new THREE.Color(rgbToHex(el.color, 0x3b3f44))
        };
        switch (el.type) {
          case "block":
          case "roof":
            masonry.push({ ...transform, color: transform.color.clone().multiplyScalar(0.55) });
            break;
          case "water":
          case "water-sheen":
            // Animated GLSL harbor water (greenpoint-harbor-water) replaces flat
            // backdrop water/sheen sheets so nothing masks or Z-fights the waves.
            break;
          case "water-tower":
          case "pier-post":
          case "barge":
            wood.push(transform);
            break;
          case "marker-lamp":
          case "horizon-glow":
            glowWarm.push(transform);
            break;
          case "window-speck":
            glowCool.push(transform);
            break;
          default:
            steel.push({ ...transform, color: transform.color.clone().multiplyScalar(0.8) });
        }
      }
      addInstancedMesh(THREE, parent, unitBoxGeo, backdropMasonryMat, masonry, { castShadow: false });
      addInstancedMesh(THREE, parent, unitBoxGeo, backdropWaterMat, water);
      addInstancedMesh(THREE, parent, unitBoxGeo, backdropSteelMat, steel);
      addInstancedMesh(THREE, parent, unitBoxGeo, backdropWoodMat, wood);
      addInstancedMesh(THREE, parent, unitBoxGeo, backdropGlowWarmMat, glowWarm);
      addInstancedMesh(THREE, parent, unitBoxGeo, backdropGlowCoolMat, glowCool);
    }
  }

  // Multi-layered distant skyline so the avenue terminates in urban depth at
  // both ends instead of a flat rectangle. Near facades carry a faint window
  // grid; far masses fade into the horizon haze.
  const skylineNearMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: skylineTex.map,
    emissive: 0xffc06a,
    emissiveMap: skylineTex.emissiveMap,
    emissiveIntensity: 0.05,
    roughness: 0.96,
    metalness: 0
  });
  distanceGlowMaterials.push(skylineNearMat);
  const skylineFarMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const towerWoodMat = new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.92 });
  const towerCapMat = new THREE.MeshStandardMaterial({ color: 0x3a332c, roughness: 0.88 });
  const skylineNear = [];
  const skylineFar = [];
  const towerBodies = [];
  const towerCaps = [];
  for (const end of [-1, 1]) {
    const streetEndZ = street.centerZ + end * (street.length * 0.5 + 14);
    for (let i = 0; i < 12; i += 1) {
      const n1 = hash01(811, i, end === -1 ? 3 : 7);
      const n2 = hash01(823, i, end === -1 ? 11 : 5);
      const width = 7 + n1 * 11;
      const height = 9 + n2 * 20;
      const x = -58 + i * 10 + (hash01(829, i, end === -1 ? 2 : 9) - 0.5) * 4;
      const depthSize = 7 + n2 * 6;
      const depthZ = streetEndZ + end * (8 + n1 * 10);
      if (isExcluded(x, depthZ, width * 0.5, depthSize * 0.5)) continue;
      skylineNear.push({
        p: [x, height * 0.5, depthZ],
        s: [width, height, depthSize],
        color: new THREE.Color().setHSL(0.58, 0.08, 0.12 + n2 * 0.06)
      });
      if (i % 3 === 0) {
        const farX = x + 5;
        const farZ = streetEndZ + end * 26;
        const farH = 28 + n1 * 14;
        if (!isExcluded(farX, farZ, width * 0.625, 5)) {
          skylineFar.push({
            p: [farX, farH * 0.5, farZ],
            s: [width * 1.25, farH, 10],
            color: new THREE.Color().setHSL(0.58, 0.05, 0.26 + n1 * 0.04)
          });
        }
      }
      if (i % 4 === 1) {
        towerBodies.push({ p: [x + width * 0.25, height + 2.2, depthZ], s: [2.6, 3.2, 2.6] });
        towerCaps.push({ p: [x + width * 0.25, height + 4.2, depthZ], s: [3.0, 1.2, 3.0] });
      }
    }
  }
  addInstancedMesh(THREE, parent, unitBoxGeo, skylineNearMat, skylineNear);
  addInstancedMesh(THREE, parent, unitBoxGeo, skylineFarMat, skylineFar);
  addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.5, 0.5, 1, 8), towerWoodMat, towerBodies);
  addInstancedMesh(THREE, parent, new THREE.ConeGeometry(0.5, 1, 8), towerCapMat, towerCaps);

  // Sparse backdrop categories differ per world; register every material so
  // world unload releases even the ones no element attached this time.
  disposables.push(
    backdropMasonryMat, backdropWaterMat, backdropSteelMat, backdropWoodMat,
    backdropGlowWarmMat, backdropGlowCoolMat, skylineNearMat, skylineFarMat,
    towerWoodMat, towerCapMat
  );

  return {
    setAtmosphere(atmo) {
      for (const mat of distanceGlowMaterials) mat.emissiveIntensity = 0.05 + atmo.nightAmount * 0.65;
      backdropGlowWarmMat.opacity = atmo.nightAmount * 0.55;
      backdropGlowCoolMat.opacity = atmo.nightAmount * 0.45;
    }
  };
}
