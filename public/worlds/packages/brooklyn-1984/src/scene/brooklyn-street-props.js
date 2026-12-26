// Brooklyn street dressing and furniture: alley clutter, zone/portal visuals,
// street-name blades, lamps, trees, benches, hydrants, mailboxes, trash cans,
// newsstands, and the inspectable vinyl crate.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { getAlleyDressingElements } from "../data/alley-dressing.js";
import { getPortalThresholdElements, getZoneBoundaryElements } from "../../../../../src/core/worlds/zone-visuals.js";
import { createSignboardTexture } from "./brooklyn-pbr.js";
import { tagBrooklynLocalPbrMaterial } from "./brooklyn-local-pbr.js";
import { QUALITY_PRESETS } from "../../../../../src/core/engine/quality-profile.js";
import { addInstancedMesh, groundShadow, hash01, mergeStaticGeometries, mutedRgb, rgbToHex } from "./brooklyn-common.js";
import { isStreetToStreetBrooklynPortal } from "./brooklyn-parallel-block.js";

/**
 * Compute a curb-safe sidewalk tree pit footprint so its street-facing border
 * clears inside the sidewalk curb boundary (zero overhang over asphalt).
 */
export function computeTreePitLayout(tx, street = null) {
  const outerW = 0.74;
  const outerD = 0.96;
  const halfW = outerW * 0.5;
  const halfD = outerD * 0.5;
  const borderThickness = 0.05;
  const borderHeight = 0.045;
  const mulchW = outerW - borderThickness;
  const mulchD = outerD - borderThickness;
  const curbMargin = 0.03;
  const roadHalf = (Number.isFinite(street?.width) ? street.width : 11) * 0.5;
  const minStreetEdge = roadHalf + curbMargin;
  const side = tx >= 0 ? 1 : -1;
  const centerAbsX = Math.max(Math.abs(tx), minStreetEdge + halfW);
  return {
    centerX: side * centerAbsX,
    outerW,
    outerD,
    halfW,
    halfD,
    borderThickness,
    borderHeight,
    mulchW,
    mulchD,
    streetEdgeAbsX: centerAbsX - halfW,
    buildingEdgeAbsX: centerAbsX + halfW,
    roadHalf
  };
}

/**
 * Build every instanced street prop and the alley/zone/portal dressing around
 * the road surface from brooklyn-street.js. Returns the lamp list for pooled
 * lighting, the portal shimmer animation, and the instanced prop count.
 */
export function buildStreetProps({
  THREE,
  parent,
  data,
  disposables,
  homes = [],
  streetIdentity = {},
  street,
  streetSurfaceY,
  asphaltTex,
  barkTex,
  foliageTex,
  woodTex,
  windowMaterials,
  contactShadowMaterial,
  contactShadowGeometry,
  unitBoxGeo,
  unitPlaneGeo,
  qualityProfile = null,
  skipProceduralMailboxes = false
}) {
  const SIDEWALK_Y = 0.18;
  const signboardOptions = qualityProfile?.signboard || QUALITY_PRESETS.desktop.signboard;
  let instancedPropCount = 0;
  // Handles for optional local GLB models: when a model set loads, only its
  // matching procedural stand-ins are hidden (contact shadows always stay).
  const proceduralMeshes = { lamp: [], bench: [], trash: [], tree: [] };
  const trackProp = (type, mesh) => {
    if (mesh) proceduralMeshes[type].push(mesh);
    return mesh;
  };

  // Alley dressing: skip the open mid-block corridor connecting to the parallel
  // street, and omit floating overhead fire-escape slabs so alley gaps stay clean.
  const openAlleySide = streetIdentity.openAlleySide || "right";
  const alley = getAlleyDressingElements(data.buildings || [], { homes });
  if (alley.ok) {
    const clutterTransforms = [];
    const ironTransforms = [];
    const brickReturnTransforms = [];
    for (const el of alley.elements) {
      if (!Array.isArray(el.size) || !Array.isArray(el.position)) continue;
      const inOpenEast = openAlleySide === "right" && el.position[0] > 0 && el.position[2] >= -2.1 && el.position[2] <= 0.1;
      const inOpenWest = openAlleySide === "left" && el.position[0] < 0 && el.position[2] >= -2.1 && el.position[2] <= 0.1;
      if (inOpenEast || inOpenWest) continue;
      if (el.type === "landing" || el.type === "landing-rail" || el.type === "ladder") continue;
      const item = {
        p: [el.position[0], el.position[1] + el.size[1] * 0.5, el.position[2]],
        s: [el.size[0], el.size[1], el.size[2]],
        color: new THREE.Color(rgbToHex(el.color, 0x454545))
      };
      if (el.type === "brick-return") {
        // Muted weathered painted iron/masonry tone matching flanking brownstone corner trim.
        item.color = new THREE.Color(0x52463d);
        brickReturnTransforms.push(item);
      } else if (el.type === "fence-post" || el.type === "fence-rail" || el.type === "gate") {
        item.color = el.type === "gate" ? new THREE.Color(0x2d3832) : new THREE.Color(0x26292a);
        ironTransforms.push(item);
      } else {
        clutterTransforms.push(item);
      }
    }
    if (clutterTransforms.length > 0) {
      const alleyClutterMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.08 });
      const clutterMesh = addInstancedMesh(THREE, parent, unitBoxGeo, alleyClutterMat, clutterTransforms);
      if (clutterMesh) clutterMesh.name = "alley-clutter-instanced";
      disposables.push(alleyClutterMat);
    }
    if (ironTransforms.length > 0) {
      const alleyIronMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.44, envMapIntensity: 0.35 });
      const ironMesh = addInstancedMesh(THREE, parent, unitBoxGeo, alleyIronMat, ironTransforms);
      if (ironMesh) ironMesh.name = "alley-fence-iron-instanced";
      disposables.push(alleyIronMat);
    }
    if (brickReturnTransforms.length > 0) {
      const returnMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: woodTex?.map || null,
        bumpMap: woodTex?.bumpMap || null,
        bumpScale: 0.015,
        roughness: 0.86,
        metalness: 0.06,
        envMapIntensity: 0.18
      });
      const returnMesh = addInstancedMesh(THREE, parent, unitBoxGeo, returnMat, brickReturnTransforms);
      if (returnMesh) returnMesh.name = "alley-corner-trim-instanced";
      disposables.push(returnMat);
    }
  }

  const paintBuckets = new Map();
  const signPartTransforms = [];
  const zoneBoxBuckets = new Map();
  const colorScratch = new THREE.Color();

  function collectZoneOrPortalElement(el, emissiveHex = 0x000000, emissiveIntensity = 0) {
    if (!el) return;
    const key = `${emissiveHex}:${emissiveIntensity}`;
    if (el.kind === "paint" && Array.isArray(el.quads)) {
      if (!paintBuckets.has(key)) paintBuckets.set(key, { emissiveHex, emissiveIntensity, positions: [], colors: [] });
      const bucket = paintBuckets.get(key);
      colorScratch.setHex(rgbToHex(el.color, 0xc8a44d));
      for (const quad of el.quads) {
        if (!Array.isArray(quad) || quad.length < 4) continue;
        bucket.positions.push(
          quad[0][0], quad[0][1], quad[0][2],
          quad[1][0], quad[1][1], quad[1][2],
          quad[2][0], quad[2][1], quad[2][2],
          quad[0][0], quad[0][1], quad[0][2],
          quad[2][0], quad[2][1], quad[2][2],
          quad[3][0], quad[3][1], quad[3][2]
        );
        for (let v = 0; v < 6; v += 1) bucket.colors.push(colorScratch.r, colorScratch.g, colorScratch.b);
      }
    } else if (el.kind === "sign") {
      for (const part of [el.post, el.board, el.face]) {
        if (!part?.size || !part?.position) continue;
        signPartTransforms.push({
          p: [part.position[0], part.position[1] + part.size[1] * 0.5, part.position[2]],
          s: [part.size[0], part.size[1], part.size[2]],
          color: new THREE.Color(rgbToHex(part.color, 0x3b4448))
        });
      }
    } else if (Array.isArray(el.size) && Array.isArray(el.position)) {
      if (!zoneBoxBuckets.has(key)) zoneBoxBuckets.set(key, { emissiveHex, emissiveIntensity, transforms: [] });
      zoneBoxBuckets.get(key).transforms.push({
        p: [el.position[0], el.position[1], el.position[2]],
        s: [el.size[0], Math.max(0.02, el.size[1]), el.size[2]],
        color: new THREE.Color(rgbToHex(el.color, 0xc8a44d))
      });
    }
  }

  if (data.zones) {
    const zv = getZoneBoundaryElements(data.zones, { street });
    if (zv.ok) {
      for (const el of zv.elements) collectZoneOrPortalElement(el);
    }
  }

  // Portals: omit street-to-street Brooklyn teleport arches (Atlantic Ave and
  // Greenpoint Ave sit side-by-side connected by the walkable mid-block alley).
  const portalRings = [];
  const visiblePortals = (data.portals || []).filter(p => !isStreetToStreetBrooklynPortal(p));
  if (visiblePortals.length) {
    const pv = getPortalThresholdElements(visiblePortals, { street });
    if (pv.ok) {
      for (const el of pv.elements) collectZoneOrPortalElement(el, 0x2f7d6e, 0.35);
    }
  }

  for (const bucket of paintBuckets.values()) {
    if (bucket.positions.length === 0) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(bucket.positions, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(bucket.colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: bucket.emissiveHex,
      emissiveIntensity: bucket.emissiveIntensity,
      roughness: 0.72,
      side: THREE.DoubleSide
    });
    const paintMesh = new THREE.Mesh(geo, mat);
    paintMesh.name = bucket.emissiveIntensity > 0 ? "portal-boundary-paint" : "zone-boundary-paint";
    parent.add(paintMesh);
    disposables.push(geo, mat);
  }
  if (signPartTransforms.length > 0) {
    const signPartMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68 });
    const signInst = addInstancedMesh(THREE, parent, unitBoxGeo, signPartMat, signPartTransforms);
    if (signInst) signInst.name = "zone-signs-instanced";
    disposables.push(signPartMat);
  }
  for (const bucket of zoneBoxBuckets.values()) {
    const boxMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: bucket.emissiveHex,
      emissiveIntensity: bucket.emissiveIntensity,
      roughness: 0.78
    });
    addInstancedMesh(THREE, parent, unitBoxGeo, boxMat, bucket.transforms);
    disposables.push(boxMat);
  }
  for (const portal of visiblePortals) {
    const [px, pz] = portal.position;
    const pw = portal.width || 2.8;
    const ph = portal.height || 3.1;
    const pillarMat = new THREE.MeshStandardMaterial({ color: rgbToHex(portal.pillarColor, 0x6f6552), roughness: 0.72 });
    const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.45, ph, 0.45), pillarMat);
    leftP.position.set(px - pw * 0.5 - 0.22, ph * 0.5, pz);
    leftP.castShadow = true;
    const rightP = new THREE.Mesh(new THREE.BoxGeometry(0.45, ph, 0.45), pillarMat);
    rightP.position.set(px + pw * 0.5 + 0.22, ph * 0.5, pz);
    rightP.castShadow = true;
    const pSignTex = createSignboardTexture(THREE, disposables, {
      text: portal.label,
      subtext: "WALK THROUGH",
      bgRgb: portal.signColor || [47, 77, 74],
      trimRgb: portal.trimColor || [178, 153, 113],
      meshWidth: pw + 0.9,
      meshHeight: 0.62,
      ...signboardOptions
    });
    const header = new THREE.Mesh(
      new THREE.BoxGeometry(pw + 0.9, 0.62, 0.48),
      new THREE.MeshStandardMaterial({ map: pSignTex, roughness: 0.48 })
    );
    header.position.set(px, ph + 0.28, pz);
    const shimmer = new THREE.Mesh(
      new THREE.PlaneGeometry(pw, ph - 0.1),
      new THREE.MeshBasicMaterial({ color: 0x7ee0c6, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })
    );
    shimmer.position.set(px, ph * 0.5, pz);
    portalRings.push(shimmer);
    parent.add(leftP, rightP, header, shimmer);
  }

  // Street name blades on corner pole
  if (streetIdentity.avenueName) {
    const bladeTex = createSignboardTexture(THREE, disposables, {
      text: streetIdentity.avenueName,
      bgRgb: [36, 78, 56],
      trimRgb: [232, 230, 222],
      meshWidth: 1.5,
      meshHeight: 0.3,
      ...signboardOptions
    });
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.3, 0.06),
      new THREE.MeshStandardMaterial({ map: bladeTex, roughness: 0.45 })
    );
    blade.position.set(-street.width * 0.5 - 0.1, 3.08, street.crosswalkAt ?? 13);
    parent.add(blade);
  }

  // ---- Street furniture, instanced by part so the avenue stays light ----
  const furniture = (Array.isArray(data.streetFurniture) ? data.streetFurniture : []).filter(item => {
    const [x, , z] = item.position || [0, 0, 0];
    if (openAlleySide === "right" && x > 4.8 && z >= -2.2 && z <= 0.3) return false;
    if (openAlleySide === "left" && x < -4.8 && z >= -2.2 && z <= 0.3) return false;
    return true;
  });
  const lamps = furniture.filter(i => i.type === "lamp");
  const trees = furniture.filter(i => i.type === "tree");
  const benches = furniture.filter(i => i.type === "bench");
  const hydrants = furniture.filter(i => i.type === "hydrant");
  const mailboxes = furniture.filter(i => i.type === "mailbox");
  const trashes = furniture.filter(i => i.type === "trash");
  const newsstands = furniture.filter(i => i.type === "newsstand");

  const ironMat = new THREE.MeshStandardMaterial({ color: 0x24282a, metalness: 0.62, roughness: 0.48, envMapIntensity: 0.6 });
  const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x1d2523, metalness: 0.55, roughness: 0.48, envMapIntensity: 0.55 });
  const lampGlobeMat = new THREE.MeshStandardMaterial({ color: 0xffe6b0, emissive: 0xffb958, emissiveIntensity: 0.2, roughness: 0.32, metalness: 0, envMapIntensity: 0.3 });
  disposables.push(ironMat, lampPoleMat, lampGlobeMat);
  const allPropShadows = [];

  if (lamps.length > 0) {
    const lampTransforms = [];
    const poles = [];
    const globes = [];
    for (const item of lamps) {
      const [lx, , lz] = item.position;
      const inward = lx < 0 ? 1 : -1;
      lampTransforms.push({ p: [lx, SIDEWALK_Y, lz], r: [0, inward > 0 ? 0 : Math.PI, 0] });
      poles.push({ p: [lx, SIDEWALK_Y + 0.34 + 2.25, lz] });
      globes.push({ p: [lx + inward * 1.05, SIDEWALK_Y + 4.78, lz] });
      allPropShadows.push(groundShadow(lx, lz, 0.9, 0.9, SIDEWALK_Y + 0.004));
    }
    const lampHardwareGeo = mergeStaticGeometries(THREE, [
      { geometry: new THREE.CylinderGeometry(0.16, 0.2, 0.24, 8), position: [0, 0.12, 0] },
      { geometry: new THREE.CylinderGeometry(0.09, 0.13, 0.1, 8), position: [0, 0.29, 0] },
      { geometry: new THREE.CylinderGeometry(0.06, 0.045, 0.12, 8), position: [0, 4.86, 0] },
      { geometry: new THREE.BoxGeometry(1.1, 0.06, 0.06), position: [0.55, 5.02, 0] },
      { geometry: new THREE.ConeGeometry(0.26, 0.2, 10, 1, true), position: [1.05, 4.94, 0] },
      { geometry: new THREE.SphereGeometry(0.035, 8, 6), position: [1.05, 5.1, 0] }
    ], { includeUv: false, disposeSources: true });
    const lampPoleGeo = new THREE.CylinderGeometry(0.045, 0.075, 4.5, 8);
    const lampGlobeGeo = new THREE.SphereGeometry(0.15, 10, 8);
    trackProp("lamp", addInstancedMesh(THREE, parent, lampHardwareGeo, ironMat, lampTransforms, { castShadow: true }));
    trackProp("lamp", addInstancedMesh(THREE, parent, lampPoleGeo, lampPoleMat, poles, { castShadow: true }));
    trackProp("lamp", addInstancedMesh(THREE, parent, lampGlobeGeo, lampGlobeMat, globes));
    disposables.push(lampHardwareGeo, lampPoleGeo, lampGlobeGeo);
    instancedPropCount += lamps.length;
  }

  if (trees.length > 0) {
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x8a7158,
      map: barkTex.map,
      bumpMap: barkTex.bumpMap,
      bumpScale: 0.04,
      roughnessMap: barkTex.roughnessMap,
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0.25
    });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: foliageTex,
      roughness: 0.9,
      metalness: 0,
      flatShading: true,
      envMapIntensity: 0.24
    });
    // The mulch pit borrows asphalt detail, so it must carry the same surface
    // tag: applyBrooklynLocalPbrBatch can then swap in the local asphalt maps
    // and dispose the procedural 512px bump instead of keeping it bound.
    const mulchMat = tagBrooklynLocalPbrMaterial(new THREE.MeshStandardMaterial({
      color: 0x2a2118,
      bumpMap: asphaltTex.bumpMap,
      bumpScale: 0.05,
      roughness: 0.98,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    }), "asphalt");
    const pitBorderMat = new THREE.MeshStandardMaterial({ color: 0x24282a, metalness: 0.55, roughness: 0.55 });

    const trunks = [], flares = [], boughs = [], clusters = [], pits = [], pitBorders = [];
    const up = new THREE.Vector3(0, 1, 0);
    trees.forEach((item, i) => {
      const [rawTx, , tz] = item.position;
      const pitLayout = computeTreePitLayout(rawTx, street);
      const tx = pitLayout.centerX;
      const th = item.height || 5.8;
      const trunkH = Math.min(3.1, th * 0.5);
      trunks.push({ p: [tx, SIDEWALK_Y + trunkH * 0.5, tz], s: [1, trunkH, 1] });
      flares.push({ p: [tx, SIDEWALK_Y + 0.17, tz] });

      for (let j = 0; j < 3; j += 1) {
        const angle = j * 2.4 + i * 1.3;
        const tilt = 0.55 + hash01(881, i, j) * 0.35;
        const dir = new THREE.Vector3(
          Math.sin(tilt) * Math.cos(angle),
          Math.cos(tilt),
          Math.sin(tilt) * Math.sin(angle)
        ).normalize();
        const length = th * 0.26;
        const start = new THREE.Vector3(tx, SIDEWALK_Y + trunkH * 0.82, tz);
        const mid = start.clone().addScaledVector(dir, length * 0.5);
        const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
        boughs.push({ p: [mid.x, mid.y, mid.z], q: [q.x, q.y, q.z, q.w], s: [1, length, 1] });
      }

      for (let j = 0; j < 9; j += 1) {
        const angle = j * 2.399 + i * 0.7;
        const radial = j === 0 ? 0 : 0.7 + hash01(907, i, j) * 1.1;
        const cy = SIDEWALK_Y + th - 1.15 + (hash01(911, i, j) - 0.5) * 1.5 + (j === 0 ? 0.35 : 0);
        const size = (0.55 + hash01(919, i, j) * 0.5) * (j === 0 ? 1.4 : 1);
        const tone = new THREE.Color(rgbToHex(item.foliage, 0x416438));
        tone.offsetHSL(
          (hash01(929, i, j) - 0.5) * 0.02,
          0,
          0.06 + (cy - (SIDEWALK_Y + th - 1.15)) * 0.08 + (hash01(937, i, j) - 0.5) * 0.05
        );
        clusters.push({
          p: [tx + Math.cos(angle) * radial, cy, tz + Math.sin(angle) * radial],
          r: [hash01(941, i, j) * Math.PI, hash01(947, i, j) * Math.PI, 0],
          s: [size, size * 0.86, size],
          color: tone
        });
      }

      pits.push({ p: [tx, SIDEWALK_Y + 0.004, tz], r: [-Math.PI / 2, 0, 0], s: [pitLayout.mulchW, pitLayout.mulchD, 1] });
      const offX = pitLayout.halfW - pitLayout.borderThickness * 0.5;
      const offZ = pitLayout.halfD - pitLayout.borderThickness * 0.5;
      for (const [ox, oz, w, d] of [
        [0, offZ, pitLayout.outerW, pitLayout.borderThickness],
        [0, -offZ, pitLayout.outerW, pitLayout.borderThickness],
        [offX, 0, pitLayout.borderThickness, pitLayout.outerD],
        [-offX, 0, pitLayout.borderThickness, pitLayout.outerD]
      ]) {
        pitBorders.push({ p: [tx + ox, SIDEWALK_Y + pitLayout.borderHeight * 0.5, tz + oz], s: [w, pitLayout.borderHeight, d] });
      }
    });

    trackProp("tree", addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.11, 0.17, 1, 8), trunkMat, trunks, { castShadow: true }));
    trackProp("tree", addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.14, 0.24, 0.34, 8), trunkMat, flares, { castShadow: true }));
    trackProp("tree", addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.03, 0.055, 1, 6), trunkMat, boughs, { castShadow: true }));
    trackProp("tree", addInstancedMesh(THREE, parent, new THREE.IcosahedronGeometry(1, 1), canopyMat, clusters, { castShadow: true, receiveShadow: true }));
    const treePitsMesh = addInstancedMesh(THREE, parent, unitPlaneGeo, mulchMat, pits);
    if (treePitsMesh) treePitsMesh.name = "tree-pits";
    const treePitBordersMesh = addInstancedMesh(THREE, parent, unitBoxGeo, pitBorderMat, pitBorders);
    if (treePitBordersMesh) treePitBordersMesh.name = "tree-pit-borders";
    instancedPropCount += trees.length;
  }

  if (benches.length > 0) {
    const benchWoodMat = tagBrooklynLocalPbrMaterial(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: woodTex.map,
      bumpMap: woodTex.bumpMap,
      bumpScale: 0.012,
      roughnessMap: woodTex.roughnessMap,
      roughness: 1,
      envMapIntensity: 0.25
    }), "wood");
    const woodParts = [];
    const ironParts = [];
    for (const item of benches) {
      const [bx, , bz] = item.position;
      const face = item.facing === -1 ? -1 : 1;
      const woodColor = new THREE.Color(mutedRgb(item.color, 0x744e33, { saturation: 0.7, value: 0.9 }));
      for (let s = 0; s < 4; s += 1) {
        woodParts.push({ p: [bx + face * 0.02 + (s - 1.5) * 0.12, SIDEWALK_Y + 0.44, bz], s: [0.11, 0.05, 1.44], color: woodColor });
      }
      for (let s = 0; s < 3; s += 1) {
        woodParts.push({ p: [bx - face * 0.27, SIDEWALK_Y + 0.6 + s * 0.14, bz], s: [0.05, 0.1, 1.44], color: woodColor });
      }
      for (const side of [-1, 1]) {
        ironParts.push({ p: [bx + face * 0.05, SIDEWALK_Y + 0.22, bz + side * 0.66], s: [0.5, 0.44, 0.08] });
        ironParts.push({ p: [bx + face * 0.05, SIDEWALK_Y + 0.47, bz + side * 0.66], s: [0.5, 0.05, 0.07] });
      }
      allPropShadows.push(groundShadow(bx, bz, 1.0, 1.7, SIDEWALK_Y + 0.004));
    }
    trackProp("bench", addInstancedMesh(THREE, parent, unitBoxGeo, benchWoodMat, woodParts, { castShadow: true, receiveShadow: true }));
    trackProp("bench", addInstancedMesh(THREE, parent, unitBoxGeo, ironMat, ironParts, { castShadow: true }));
    disposables.push(benchWoodMat);
    instancedPropCount += benches.length;
  }

  if (hydrants.length > 0) {
    const hydMat = new THREE.MeshStandardMaterial({ color: 0x8d221c, roughness: 0.52, metalness: 0.35, envMapIntensity: 0.4 });
    const hydDarkMat = new THREE.MeshStandardMaterial({ color: 0x5c1714, roughness: 0.62, metalness: 0.3 });
    const hydTransforms = [];
    for (const item of hydrants) {
      const [hx, , hz] = item.position;
      const inward = hx < 0 ? 1 : -1;
      hydTransforms.push({ p: [hx, SIDEWALK_Y, hz], r: [0, inward > 0 ? 0 : Math.PI, 0] });
      allPropShadows.push(groundShadow(hx, hz, 0.7, 0.7, SIDEWALK_Y + 0.004));
    }
    const ribGeo = new THREE.TorusGeometry(0.14, 0.012, 5, 12);
    const nozzleGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.14, 8);
    const capGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.035, 8);
    const hydBodyGeo = mergeStaticGeometries(THREE, [
      { geometry: new THREE.CylinderGeometry(0.19, 0.21, 0.07, 10), position: [0, 0.035, 0], dispose: true },
      { geometry: new THREE.CylinderGeometry(0.12, 0.145, 0.46, 10), position: [0, 0.34, 0], dispose: true },
      { geometry: ribGeo, position: [0, 0.2, 0], rotation: [Math.PI / 2, 0, 0] },
      { geometry: ribGeo, position: [0, 0.36, 0], rotation: [Math.PI / 2, 0, 0] },
      { geometry: ribGeo, position: [0, 0.52, 0], rotation: [Math.PI / 2, 0, 0] },
      { geometry: new THREE.SphereGeometry(0.145, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), position: [0, 0.565, 0], dispose: true },
      { geometry: nozzleGeo, position: [0, 0.42, -0.15], rotation: [Math.PI / 2, 0, 0] },
      { geometry: nozzleGeo, position: [0, 0.42, 0.15], rotation: [Math.PI / 2, 0, 0] },
      { geometry: new THREE.CylinderGeometry(0.06, 0.06, 0.16, 8), position: [0.15, 0.32, 0], rotation: [0, 0, Math.PI / 2], dispose: true }
    ], { includeUv: false });
    const hydDarkGeo = mergeStaticGeometries(THREE, [
      { geometry: new THREE.TorusGeometry(0.17, 0.014, 6, 12), position: [0, 0.08, 0], rotation: [Math.PI / 2, 0, 0], dispose: true },
      { geometry: new THREE.CylinderGeometry(0.055, 0.065, 0.07, 5), position: [0, 0.73, 0], dispose: true },
      { geometry: capGeo, position: [0, 0.42, -0.24], rotation: [Math.PI / 2, 0, 0] },
      { geometry: capGeo, position: [0, 0.42, 0.24], rotation: [Math.PI / 2, 0, 0] }
    ], { includeUv: false });
    ribGeo.dispose();
    nozzleGeo.dispose();
    capGeo.dispose();
    addInstancedMesh(THREE, parent, hydBodyGeo, hydMat, hydTransforms, { castShadow: true });
    addInstancedMesh(THREE, parent, hydDarkGeo, hydDarkMat, hydTransforms);
    disposables.push(hydMat, hydDarkMat, hydBodyGeo, hydDarkGeo);
    instancedPropCount += hydrants.length;
  }

  if (!skipProceduralMailboxes && mailboxes.length > 0) {
    const mailMat = new THREE.MeshStandardMaterial({ color: 0x27476f, roughness: 0.42, metalness: 0.55, envMapIntensity: 0.5 });
    const mailDark = new THREE.MeshStandardMaterial({ color: 0x172b42, roughness: 0.55, metalness: 0.45 });
    const mailTransforms = [];
    for (const item of mailboxes) {
      const [mx, , mz] = item.position;
      mailTransforms.push({ p: [mx, SIDEWALK_Y, mz] });
      allPropShadows.push(groundShadow(mx, mz, 0.75, 0.75, SIDEWALK_Y + 0.004));
    }
    const mailBodyGeo = mergeStaticGeometries(THREE, [
      { geometry: new THREE.BoxGeometry(0.46, 0.86, 0.44), position: [0, 0.63, 0] },
      { geometry: new THREE.SphereGeometry(0.23, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), position: [0, 1.05, 0] }
    ], { includeUv: false, disposeSources: true });
    const legGeo = new THREE.BoxGeometry(0.05, 0.4, 0.05);
    const mailDarkGeo = mergeStaticGeometries(THREE, [
      { geometry: legGeo, position: [-0.15, 0.18, -0.15] },
      { geometry: legGeo, position: [-0.15, 0.18, 0.15] },
      { geometry: legGeo, position: [0.15, 0.18, -0.15] },
      { geometry: legGeo, position: [0.15, 0.18, 0.15] },
      { geometry: new THREE.BoxGeometry(0.26, 0.035, 0.012), position: [0, 0.95, -0.226], dispose: true },
      { geometry: new THREE.BoxGeometry(0.2, 0.12, 0.014), position: [0, 0.8, -0.231], dispose: true }
    ], { includeUv: false });
    legGeo.dispose();
    addInstancedMesh(THREE, parent, mailBodyGeo, mailMat, mailTransforms, { castShadow: true });
    addInstancedMesh(THREE, parent, mailDarkGeo, mailDark, mailTransforms);
    disposables.push(mailMat, mailDark, mailBodyGeo, mailDarkGeo);
    instancedPropCount += mailboxes.length;
  }

  if (trashes.length > 0) {
    const trashMat = new THREE.MeshStandardMaterial({ color: 0x33413a, roughness: 0.62, metalness: 0.4, envMapIntensity: 0.45 });
    const trashDark = new THREE.MeshStandardMaterial({ color: 0x1f2a24, roughness: 0.7, metalness: 0.35 });
    const trashTransforms = [];
    const bodies = [];
    const lids = [];
    for (const item of trashes) {
      const [tx, , tz] = item.position;
      trashTransforms.push({ p: [tx, SIDEWALK_Y, tz] });
      bodies.push({ p: [tx, SIDEWALK_Y + 0.39, tz] });
      lids.push({ p: [tx, SIDEWALK_Y + 0.78, tz], s: [1, 0.5, 1] });
      allPropShadows.push(groundShadow(tx, tz, 0.8, 0.8, SIDEWALK_Y + 0.004));
    }
    const trashBodyGeo = new THREE.CylinderGeometry(0.29, 0.25, 0.78, 12);
    const trashLidGeo = new THREE.SphereGeometry(0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const ribGeo = new THREE.TorusGeometry(0.285, 0.012, 5, 12);
    const trashDarkGeo = mergeStaticGeometries(THREE, [
      { geometry: ribGeo, position: [0, 0.17, 0], rotation: [Math.PI / 2, 0, 0] },
      { geometry: ribGeo, position: [0, 0.37, 0], rotation: [Math.PI / 2, 0, 0] },
      { geometry: ribGeo, position: [0, 0.57, 0], rotation: [Math.PI / 2, 0, 0] },
      { geometry: new THREE.TorusGeometry(0.3, 0.02, 6, 14), position: [0, 0.78, 0], rotation: [Math.PI / 2, 0, 0], dispose: true },
      { geometry: new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8), position: [0, 0.9, 0], dispose: true }
    ], { includeUv: false });
    ribGeo.dispose();
    trackProp("trash", addInstancedMesh(THREE, parent, trashBodyGeo, trashMat, bodies, { castShadow: true }));
    trackProp("trash", addInstancedMesh(THREE, parent, trashLidGeo, trashMat, lids));
    trackProp("trash", addInstancedMesh(THREE, parent, trashDarkGeo, trashDark, trashTransforms));
    disposables.push(trashMat, trashDark, trashBodyGeo, trashLidGeo, trashDarkGeo);
    instancedPropCount += trashes.length;
  }

  // Newsstand booth: glazed street-facing window, magazine rack, stacked papers.
  if (newsstands.length > 0) {
    const nsBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.72, metalness: 0.12 });
    disposables.push(nsBodyMat);
    for (const ns of newsstands) {
      const nsGroup = new THREE.Group();
      nsGroup.name = "newsstand";
      const ny = streetSurfaceY(ns.position[0]);
      nsGroup.position.set(ns.position[0], ny, ns.position[2]);
      const inward = ns.position[0] < 0 ? 1 : -1;
      const bodyGeo = mergeStaticGeometries(THREE, [
        { geometry: new THREE.BoxGeometry(1.28, 2.1, 1.28), position: [0, 1.05, 0], color: 0x2f5348 },
        { geometry: new THREE.BoxGeometry(1.56, 0.16, 1.56), position: [0, 2.18, 0], color: 0x24282a },
        { geometry: new THREE.BoxGeometry(1.62, 0.05, 1.62), position: [0, 2.28, 0], color: 0x24282a },
        { geometry: new THREE.BoxGeometry(0.22, 0.1, 1.1), position: [inward * 0.72, 1.02, 0], color: 0x24282a },
        { geometry: new THREE.BoxGeometry(0.08, 0.03, 0.92), position: [inward * 0.69, 1.2, 0], color: 0x1d2b26 },
        { geometry: new THREE.BoxGeometry(0.08, 0.03, 0.92), position: [inward * 0.69, 1.04, 0], color: 0x1d2b26 },
        { geometry: new THREE.BoxGeometry(0.08, 0.03, 0.92), position: [inward * 0.69, 0.88, 0], color: 0x1d2b26 },
        { geometry: new THREE.BoxGeometry(0.46, 0.16, 0.34), position: [inward * 0.72, 1.1, 0.43], color: 0xe6dcc2 }
      ], { bakeColor: true, includeUv: false, disposeSources: true });
      const body = new THREE.Mesh(bodyGeo, nsBodyMat);
      body.castShadow = true;
      body.receiveShadow = true;
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.82), windowMaterials[0]);
      glass.position.set(inward * 0.646, 1.5, 0);
      glass.rotation.y = inward > 0 ? Math.PI / 2 : -Math.PI / 2;
      const signTex = createSignboardTexture(THREE, disposables, {
        text: "NEWS",
        bgRgb: [36, 58, 50],
        trimRgb: [214, 196, 158],
        meshWidth: 1.0,
        meshHeight: 0.24,
        ...signboardOptions
      });
      const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 });
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 1.0), signMat);
      sign.position.set(inward * 0.68, 2.0, 0);
      nsGroup.add(body, glass, sign);
      parent.add(nsGroup);
      disposables.push(bodyGeo, signMat);
      allPropShadows.push(groundShadow(ns.position[0], ns.position[2], 1.7, 1.7, ny + 0.004));
    }
  }

  if (allPropShadows.length > 0 && contactShadowGeometry && contactShadowMaterial) {
    const shadowInst = addInstancedMesh(THREE, parent, contactShadowGeometry, contactShadowMaterial, allPropShadows);
    if (shadowInst) shadowInst.name = "street-prop-shadows";
  }

  return {
    lamps,
    instancedPropCount,
    furniture: { lamp: lamps, bench: benches, trash: trashes, tree: trees },
    proceduralMeshes,
    animatePortalRings(simTime, reducedMotion) {
      for (let i = 0; i < portalRings.length; i += 1) {
        portalRings[i].material.opacity = reducedMotion
          ? 0.14
          : 0.1 + Math.sin(simTime * 2.2 + i) * 0.06;
      }
    },
    setAtmosphere(atmo) {
      lampGlobeMat.emissiveIntensity = atmo.lampGlow;
    }
  };
}

export function createVinylCrateMesh(THREE, woodTex) {
  const group = new THREE.Group();
  group.name = "vinyl-crate";
  const woodMat = tagBrooklynLocalPbrMaterial(new THREE.MeshStandardMaterial({
    color: 0xa67449,
    map: woodTex.map,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.015,
    roughnessMap: woodTex.roughnessMap,
    roughness: 0.85
  }), "wood");

  const sideGeo = new THREE.BoxGeometry(0.03, 0.3, 0.5);
  const endGeo = new THREE.BoxGeometry(0.62, 0.24, 0.03);
  const crateGeo = mergeStaticGeometries(THREE, [
    { geometry: new THREE.BoxGeometry(0.62, 0.04, 0.5), position: [0, 0.02, 0], dispose: true },
    { geometry: sideGeo, position: [-0.295, 0.17, 0] },
    { geometry: sideGeo, position: [0.295, 0.17, 0] },
    { geometry: endGeo, position: [0, 0.14, -0.235] },
    { geometry: endGeo, position: [0, 0.14, 0.235] }
  ], { includeUv: true });
  sideGeo.dispose();
  endGeo.dispose();
  const crateMesh = new THREE.Mesh(crateGeo, woodMat);
  crateMesh.castShadow = true;
  group.add(crateMesh);

  const sleeveColors = [0xc94e3f, 0x3b6e8c, 0xd8a845, 0x4f7d58, 0x7b5280, 0xd9d2bf];
  const sleeveGeo = new THREE.BoxGeometry(0.46, 0.34, 0.018);
  const sleevesGeo = mergeStaticGeometries(THREE, sleeveColors.map((color, i) => ({
    geometry: sleeveGeo,
    position: [0, 0.21, -0.15 + i * 0.058],
    rotation: [i % 2 === 0 ? -0.12 : 0.08, 0, 0],
    color
  })), { bakeColor: true, includeUv: false });
  sleeveGeo.dispose();
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.55 });
  group.add(new THREE.Mesh(sleevesGeo, sleeveMat));

  return group;
}
