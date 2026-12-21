// Brooklyn street dressing and furniture: alley clutter, zone/portal visuals,
// street-name blades, lamps, trees, benches, hydrants, mailboxes, trash cans,
// newsstands, and the inspectable vinyl crate.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { getAlleyDressingElements } from "../alley-dressing.js";
import { getPortalThresholdElements, getZoneBoundaryElements } from "../zone-visuals.js";
import { createSignboardTexture } from "./brooklyn-pbr.js";
import { tagBrooklynLocalPbrMaterial } from "./brooklyn-local-pbr.js";
import { addInstancedMesh, groundShadow, hash01, mutedRgb, rgbToHex } from "./brooklyn-common.js";
import { isStreetToStreetBrooklynPortal } from "./brooklyn-parallel-block.js";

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
  unitPlaneGeo
}) {
  const SIDEWALK_Y = 0.18;
  let instancedPropCount = 0;
  // Handles for optional local GLB models: when a model set loads, only its
  // matching procedural stand-ins are hidden (contact shadows always stay).
  const proceduralMeshes = { lamp: [], bench: [], trash: [] };
  const trackProp = (type, mesh) => {
    if (mesh) proceduralMeshes[type].push(mesh);
    return mesh;
  };

  // Alley dressing: skip the open mid-block corridor connecting to the parallel
  // street, and omit floating overhead fire-escape slabs so alley gaps stay clean.
  const openAlleySide = streetIdentity.openAlleySide || "right";
  const alley = getAlleyDressingElements(data.buildings || [], { homes });
  if (alley.ok) {
    for (const el of alley.elements) {
      if (!Array.isArray(el.size) || !Array.isArray(el.position)) continue;
      const inOpenEast = openAlleySide === "right" && el.position[0] > 0 && el.position[2] >= -2.1 && el.position[2] <= 0.1;
      const inOpenWest = openAlleySide === "left" && el.position[0] < 0 && el.position[2] >= -2.1 && el.position[2] <= 0.1;
      if (inOpenEast || inOpenWest) continue;
      if (el.type === "landing" || el.type === "landing-rail" || el.type === "ladder") continue;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(el.size[0], el.size[1], el.size[2]),
        new THREE.MeshStandardMaterial({ color: rgbToHex(el.color, 0x454545), roughness: 0.86 })
      );
      m.position.set(el.position[0], el.position[1] + el.size[1] * 0.5, el.position[2]);
      parent.add(m);
    }
  }

  function addZoneOrPortalElement(el, emissiveHex = 0x000000, emissiveIntensity = 0) {
    if (!el) return;
    if (el.kind === "paint" && Array.isArray(el.quads)) {
      const mat = new THREE.MeshStandardMaterial({
        color: rgbToHex(el.color, 0xc8a44d),
        emissive: emissiveHex,
        emissiveIntensity,
        roughness: 0.72,
        side: THREE.DoubleSide
      });
      for (const quad of el.quads) {
        if (!Array.isArray(quad) || quad.length < 4) continue;
        const pos = new Float32Array([
          quad[0][0], quad[0][1], quad[0][2],
          quad[1][0], quad[1][1], quad[1][2],
          quad[2][0], quad[2][1], quad[2][2],
          quad[0][0], quad[0][1], quad[0][2],
          quad[2][0], quad[2][1], quad[2][2],
          quad[3][0], quad[3][1], quad[3][2]
        ]);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        geo.computeVertexNormals();
        parent.add(new THREE.Mesh(geo, mat));
      }
    } else if (el.kind === "sign") {
      for (const part of [el.post, el.board, el.face]) {
        if (!part?.size || !part?.position) continue;
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(part.size[0], part.size[1], part.size[2]),
          new THREE.MeshStandardMaterial({ color: rgbToHex(part.color, 0x3b4448), roughness: 0.68 })
        );
        m.position.set(part.position[0], part.position[1] + part.size[1] * 0.5, part.position[2]);
        parent.add(m);
      }
    } else if (Array.isArray(el.size) && Array.isArray(el.position)) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(el.size[0], Math.max(0.02, el.size[1]), el.size[2]),
        new THREE.MeshStandardMaterial({
          color: rgbToHex(el.color, 0xc8a44d),
          emissive: emissiveHex,
          emissiveIntensity,
          roughness: 0.78
        })
      );
      m.position.set(el.position[0], el.position[1], el.position[2]);
      parent.add(m);
    }
  }

  if (data.zones) {
    const zv = getZoneBoundaryElements(data.zones, { street });
    if (zv.ok) {
      for (const el of zv.elements) addZoneOrPortalElement(el);
    }
  }

  // Portals: omit street-to-street Brooklyn teleport arches (Atlantic Ave and
  // Greenpoint Ave sit side-by-side connected by the walkable mid-block alley).
  const portalRings = [];
  const visiblePortals = (data.portals || []).filter(p => !isStreetToStreetBrooklynPortal(p));
  if (visiblePortals.length) {
    const pv = getPortalThresholdElements(visiblePortals, { street });
    if (pv.ok) {
      for (const el of pv.elements) addZoneOrPortalElement(el, 0x2f7d6e, 0.35);
    }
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
      trimRgb: portal.trimColor || [178, 153, 113]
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
      width: 384,
      height: 84
    });
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.3, 0.06),
      new THREE.MeshStandardMaterial({ map: bladeTex, roughness: 0.45 })
    );
    blade.position.set(-street.width * 0.5 - 0.1, 3.6, street.crosswalkAt ?? 13);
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
  disposables.push(lampGlobeMat);

  if (lamps.length > 0) {
    const bases = [], collars = [], poles = [], necks = [], arms = [], hoods = [], finials = [], globes = [], shadows = [];
    for (const item of lamps) {
      const [lx, , lz] = item.position;
      const inward = lx < 0 ? 1 : -1;
      bases.push({ p: [lx, SIDEWALK_Y + 0.12, lz] });
      collars.push({ p: [lx, SIDEWALK_Y + 0.29, lz] });
      poles.push({ p: [lx, SIDEWALK_Y + 0.34 + 2.25, lz] });
      necks.push({ p: [lx, SIDEWALK_Y + 4.86, lz] });
      arms.push({ p: [lx + inward * 0.55, SIDEWALK_Y + 5.02, lz] });
      hoods.push({ p: [lx + inward * 1.05, SIDEWALK_Y + 4.94, lz] });
      finials.push({ p: [lx + inward * 1.05, SIDEWALK_Y + 5.1, lz] });
      globes.push({ p: [lx + inward * 1.05, SIDEWALK_Y + 4.78, lz] });
      shadows.push(groundShadow(lx, lz, 0.9, 0.9, SIDEWALK_Y + 0.004));
    }
    trackProp("lamp", addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.16, 0.2, 0.24, 8), ironMat, bases, { castShadow: true }));
    trackProp("lamp", addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.09, 0.13, 0.1, 8), ironMat, collars));
    trackProp("lamp", addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.045, 0.075, 4.5, 8), lampPoleMat, poles, { castShadow: true }));
    trackProp("lamp", addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.06, 0.045, 0.12, 8), ironMat, necks));
    trackProp("lamp", addInstancedMesh(THREE, parent, new THREE.BoxGeometry(1.1, 0.06, 0.06), ironMat, arms));
    trackProp("lamp", addInstancedMesh(THREE, parent, new THREE.ConeGeometry(0.26, 0.2, 10, 1, true), ironMat, hoods));
    trackProp("lamp", addInstancedMesh(THREE, parent, new THREE.SphereGeometry(0.035, 8, 6), ironMat, finials));
    trackProp("lamp", addInstancedMesh(THREE, parent, new THREE.SphereGeometry(0.15, 10, 8), lampGlobeMat, globes));
    addInstancedMesh(THREE, parent, contactShadowGeometry, contactShadowMaterial, shadows);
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
    const mulchMat = new THREE.MeshStandardMaterial({
      color: 0x2a2118,
      bumpMap: asphaltTex.bumpMap,
      bumpScale: 0.05,
      roughness: 0.98,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });
    const pitBorderMat = new THREE.MeshStandardMaterial({ color: 0x24282a, metalness: 0.55, roughness: 0.55 });

    const trunks = [], flares = [], boughs = [], clusters = [], pits = [], pitBorders = [];
    const up = new THREE.Vector3(0, 1, 0);
    trees.forEach((item, i) => {
      const [tx, , tz] = item.position;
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

      pits.push({ p: [tx, SIDEWALK_Y + 0.004, tz], r: [-Math.PI / 2, 0, 0], s: [1.15, 1.15, 1] });
      for (const [ox, oz, w, d] of [[0, 0.63, 1.32, 0.07], [0, -0.63, 1.32, 0.07], [0.63, 0, 0.07, 1.32], [-0.63, 0, 0.07, 1.32]]) {
        pitBorders.push({ p: [tx + ox, SIDEWALK_Y + 0.02, tz + oz], s: [w, 0.05, d] });
      }
    });

    addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.11, 0.17, 1, 8), trunkMat, trunks, { castShadow: true });
    addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.14, 0.24, 0.34, 8), trunkMat, flares, { castShadow: true });
    addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.03, 0.055, 1, 6), trunkMat, boughs, { castShadow: true });
    addInstancedMesh(THREE, parent, new THREE.IcosahedronGeometry(1, 1), canopyMat, clusters, { castShadow: true, receiveShadow: true });
    addInstancedMesh(THREE, parent, unitPlaneGeo, mulchMat, pits);
    addInstancedMesh(THREE, parent, unitBoxGeo, pitBorderMat, pitBorders);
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
    const seatSlats = [], backSlats = [], frames = [], armrests = [], shadows = [];
    for (const item of benches) {
      const [bx, , bz] = item.position;
      const face = item.facing === -1 ? -1 : 1;
      const woodColor = new THREE.Color(mutedRgb(item.color, 0x744e33, { saturation: 0.7, value: 0.9 }));
      for (let s = 0; s < 4; s += 1) {
        seatSlats.push({ p: [bx + face * 0.02 + (s - 1.5) * 0.12, SIDEWALK_Y + 0.44, bz], s: [0.11, 0.05, 1.44], color: woodColor });
      }
      for (let s = 0; s < 3; s += 1) {
        backSlats.push({ p: [bx - face * 0.27, SIDEWALK_Y + 0.6 + s * 0.14, bz], s: [0.05, 0.1, 1.44], color: woodColor });
      }
      for (const side of [-1, 1]) {
        frames.push({ p: [bx + face * 0.05, SIDEWALK_Y + 0.22, bz + side * 0.66], s: [0.5, 0.44, 0.08] });
        armrests.push({ p: [bx + face * 0.05, SIDEWALK_Y + 0.47, bz + side * 0.66], s: [0.5, 0.05, 0.07] });
      }
      shadows.push(groundShadow(bx, bz, 1.0, 1.7, SIDEWALK_Y + 0.004));
    }
    trackProp("bench", addInstancedMesh(THREE, parent, unitBoxGeo, benchWoodMat, seatSlats, { castShadow: true, receiveShadow: true }));
    trackProp("bench", addInstancedMesh(THREE, parent, unitBoxGeo, benchWoodMat, backSlats, { castShadow: true }));
    trackProp("bench", addInstancedMesh(THREE, parent, unitBoxGeo, ironMat, frames, { castShadow: true }));
    trackProp("bench", addInstancedMesh(THREE, parent, unitBoxGeo, ironMat, armrests));
    addInstancedMesh(THREE, parent, contactShadowGeometry, contactShadowMaterial, shadows);
    instancedPropCount += benches.length;
  }

  if (hydrants.length > 0) {
    const hydMat = new THREE.MeshStandardMaterial({ color: 0x8d221c, roughness: 0.52, metalness: 0.35, envMapIntensity: 0.4 });
    const hydDarkMat = new THREE.MeshStandardMaterial({ color: 0x5c1714, roughness: 0.62, metalness: 0.3 });
    const bases = [], bolts = [], barrels = [], ribs = [], bonnets = [], nuts = [], nozzles = [], caps = [], pumpers = [], shadows = [];
    for (const item of hydrants) {
      const [hx, , hz] = item.position;
      const inward = hx < 0 ? 1 : -1;
      bases.push({ p: [hx, SIDEWALK_Y + 0.035, hz] });
      bolts.push({ p: [hx, SIDEWALK_Y + 0.08, hz], r: [Math.PI / 2, 0, 0] });
      barrels.push({ p: [hx, SIDEWALK_Y + 0.34, hz] });
      for (let k = 0; k < 3; k += 1) ribs.push({ p: [hx, SIDEWALK_Y + 0.2 + k * 0.16, hz], r: [Math.PI / 2, 0, 0] });
      bonnets.push({ p: [hx, SIDEWALK_Y + 0.66, hz] });
      nuts.push({ p: [hx, SIDEWALK_Y + 0.82, hz] });
      for (const side of [-1, 1]) {
        nozzles.push({ p: [hx, SIDEWALK_Y + 0.42, hz + side * 0.15], r: [Math.PI / 2, 0, 0] });
        caps.push({ p: [hx, SIDEWALK_Y + 0.42, hz + side * 0.24], r: [Math.PI / 2, 0, 0] });
      }
      pumpers.push({ p: [hx + inward * 0.15, SIDEWALK_Y + 0.32, hz], r: [0, 0, Math.PI / 2] });
      shadows.push(groundShadow(hx, hz, 0.7, 0.7, SIDEWALK_Y + 0.004));
    }
    addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.19, 0.21, 0.07, 10), hydMat, bases, { castShadow: true });
    addInstancedMesh(THREE, parent, new THREE.TorusGeometry(0.17, 0.014, 6, 12), hydDarkMat, bolts);
    addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.12, 0.145, 0.46, 10), hydMat, barrels, { castShadow: true });
    addInstancedMesh(THREE, parent, new THREE.TorusGeometry(0.14, 0.012, 5, 12), hydMat, ribs);
    addInstancedMesh(THREE, parent, new THREE.SphereGeometry(0.145, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), hydMat, bonnets);
    addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.055, 0.065, 0.07, 5), hydDarkMat, nuts);
    addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.05, 0.05, 0.14, 8), hydMat, nozzles);
    addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.065, 0.065, 0.035, 8), hydDarkMat, caps);
    addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.06, 0.06, 0.16, 8), hydMat, pumpers);
    addInstancedMesh(THREE, parent, contactShadowGeometry, contactShadowMaterial, shadows);
    instancedPropCount += hydrants.length;
  }

  if (mailboxes.length > 0) {
    const mailMat = new THREE.MeshStandardMaterial({ color: 0x27476f, roughness: 0.42, metalness: 0.55, envMapIntensity: 0.5 });
    const mailDark = new THREE.MeshStandardMaterial({ color: 0x172b42, roughness: 0.55, metalness: 0.45 });
    const bodies = [], tops = [], legs = [], slots = [], plates = [], shadows = [];
    for (const item of mailboxes) {
      const [mx, , mz] = item.position;
      bodies.push({ p: [mx, SIDEWALK_Y + 0.63, mz] });
      tops.push({ p: [mx, SIDEWALK_Y + 1.05, mz] });
      for (const sx of [-0.15, 0.15]) {
        for (const sz of [-0.15, 0.15]) legs.push({ p: [mx + sx, SIDEWALK_Y + 0.18, mz + sz] });
      }
      slots.push({ p: [mx, SIDEWALK_Y + 0.95, mz - 0.226] });
      plates.push({ p: [mx, SIDEWALK_Y + 0.8, mz - 0.231] });
      shadows.push(groundShadow(mx, mz, 0.75, 0.75, SIDEWALK_Y + 0.004));
    }
    addInstancedMesh(THREE, parent, new THREE.BoxGeometry(0.46, 0.86, 0.44), mailMat, bodies, { castShadow: true });
    addInstancedMesh(THREE, parent, new THREE.SphereGeometry(0.23, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), mailMat, tops);
    addInstancedMesh(THREE, parent, new THREE.BoxGeometry(0.05, 0.4, 0.05), mailDark, legs);
    addInstancedMesh(THREE, parent, new THREE.BoxGeometry(0.26, 0.035, 0.012), mailDark, slots);
    addInstancedMesh(THREE, parent, new THREE.BoxGeometry(0.2, 0.12, 0.014), mailDark, plates);
    addInstancedMesh(THREE, parent, contactShadowGeometry, contactShadowMaterial, shadows);
    instancedPropCount += mailboxes.length;
  }

  if (trashes.length > 0) {
    const trashMat = new THREE.MeshStandardMaterial({ color: 0x33413a, roughness: 0.62, metalness: 0.4, envMapIntensity: 0.45 });
    const trashDark = new THREE.MeshStandardMaterial({ color: 0x1f2a24, roughness: 0.7, metalness: 0.35 });
    const bodies = [], ribs = [], rims = [], lids = [], finials = [], shadows = [];
    for (const item of trashes) {
      const [tx, , tz] = item.position;
      bodies.push({ p: [tx, SIDEWALK_Y + 0.39, tz] });
      for (let k = 0; k < 3; k += 1) ribs.push({ p: [tx, SIDEWALK_Y + 0.17 + k * 0.2, tz], r: [Math.PI / 2, 0, 0] });
      rims.push({ p: [tx, SIDEWALK_Y + 0.78, tz], r: [Math.PI / 2, 0, 0] });
      lids.push({ p: [tx, SIDEWALK_Y + 0.78, tz], s: [1, 0.5, 1] });
      finials.push({ p: [tx, SIDEWALK_Y + 0.9, tz] });
      shadows.push(groundShadow(tx, tz, 0.8, 0.8, SIDEWALK_Y + 0.004));
    }
    trackProp("trash", addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.29, 0.25, 0.78, 12), trashMat, bodies, { castShadow: true }));
    trackProp("trash", addInstancedMesh(THREE, parent, new THREE.TorusGeometry(0.285, 0.012, 5, 12), trashDark, ribs));
    trackProp("trash", addInstancedMesh(THREE, parent, new THREE.TorusGeometry(0.3, 0.02, 6, 14), trashDark, rims));
    trackProp("trash", addInstancedMesh(THREE, parent, new THREE.SphereGeometry(0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), trashMat, lids));
    trackProp("trash", addInstancedMesh(THREE, parent, new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8), trashDark, finials));
    addInstancedMesh(THREE, parent, contactShadowGeometry, contactShadowMaterial, shadows);
    instancedPropCount += trashes.length;
  }

  // Newsstand booth: glazed street-facing window, magazine rack, stacked papers.
  for (const ns of newsstands) {
    const nsGroup = new THREE.Group();
    nsGroup.position.set(ns.position[0], streetSurfaceY(ns.position[0]), ns.position[2]);
    const inward = ns.position[0] < 0 ? 1 : -1;
    const nsMat = new THREE.MeshStandardMaterial({ color: 0x2f5348, roughness: 0.68, metalness: 0.08 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.28, 2.1, 1.28), nsMat);
    body.position.y = 1.05;
    body.castShadow = true;
    body.receiveShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 1.56), ironMat);
    roof.position.y = 2.18;
    roof.castShadow = true;
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.05, 1.62), ironMat);
    roofCap.position.y = 2.28;
    const counter = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 1.1), ironMat);
    counter.position.set(inward * 0.72, 1.02, 0);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.82), windowMaterials[0]);
    glass.position.set(inward * 0.646, 1.5, 0);
    glass.rotation.y = inward > 0 ? Math.PI / 2 : -Math.PI / 2;
    const rackMat = new THREE.MeshStandardMaterial({ color: 0x1d2b26, roughness: 0.8 });
    const racks = [];
    for (let r = 0; r < 3; r += 1) {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.92), rackMat);
      rack.position.set(inward * 0.69, 1.2 - r * 0.16, 0);
      racks.push(rack);
    }
    const paperStack = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.16, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xe6dcc2, roughness: 0.9 })
    );
    paperStack.position.set(inward * 0.72, 1.1, 0.43);
    const signTex = createSignboardTexture(THREE, disposables, {
      text: "NEWS",
      bgRgb: [36, 58, 50],
      trimRgb: [214, 196, 158],
      width: 256,
      height: 64
    });
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.24, 1.0),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 })
    );
    sign.position.set(inward * 0.68, 2.0, 0);
    const shadow = new THREE.Mesh(contactShadowGeometry, contactShadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.004;
    shadow.scale.set(1.7, 1.7, 1);
    nsGroup.add(body, roof, roofCap, counter, glass, ...racks, paperStack, sign, shadow);
    parent.add(nsGroup);
  }

  return {
    lamps,
    instancedPropCount,
    furniture: { lamp: lamps, bench: benches, trash: trashes },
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
  const woodMat = tagBrooklynLocalPbrMaterial(new THREE.MeshStandardMaterial({
    color: 0xa67449,
    map: woodTex.map,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.015,
    roughnessMap: woodTex.roughnessMap,
    roughness: 0.85
  }), "wood");

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.5), woodMat);
  base.position.set(0, 0.02, 0);
  base.castShadow = true;
  group.add(base);

  const sideGeo = new THREE.BoxGeometry(0.03, 0.3, 0.5);
  for (const sx of [-0.295, 0.295]) {
    const s = new THREE.Mesh(sideGeo, woodMat);
    s.position.set(sx, 0.17, 0);
    s.castShadow = true;
    group.add(s);
  }
  const endGeo = new THREE.BoxGeometry(0.62, 0.24, 0.03);
  for (const sz of [-0.235, 0.235]) {
    const e = new THREE.Mesh(endGeo, woodMat);
    e.position.set(0, 0.14, sz);
    e.castShadow = true;
    group.add(e);
  }

  const sleeveColors = [0xc94e3f, 0x3b6e8c, 0xd8a845, 0x4f7d58, 0x7b5280, 0xd9d2bf];
  const sleeveGeo = new THREE.BoxGeometry(0.46, 0.34, 0.018);
  sleeveColors.forEach((col, i) => {
    const sm = new THREE.MeshStandardMaterial({ color: col, roughness: 0.55 });
    const sleeve = new THREE.Mesh(sleeveGeo, sm);
    sleeve.position.set(0, 0.21, -0.15 + i * 0.058);
    sleeve.rotation.x = (i % 2 === 0 ? -0.12 : 0.08);
    group.add(sleeve);
  });

  return group;
}
