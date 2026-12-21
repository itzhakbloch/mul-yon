// Shared Brooklyn cast look primitives: hair silhouettes (short, long loose,
// rich curls, bald), sculpted fingered hands, soft noses, and head materials.
// Every geometry is created once per world through the caller's shared cache so
// the whole cast stays at a handful of draw calls per feature.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { hash01 } from "./brooklyn-common.js";

export const HAIR_STYLES = Object.freeze(["short", "long", "curly", "bald"]);

export const SHOE_VARIANTS = 4;
const SHOE_COLORS = Object.freeze([0x241f1b, 0x3a2a1e, 0x2b2f33, 0x4a3428]);

/**
 * One sculpted low-poly shoe: outsole, welt rim, tapered vamp with rounded toe,
 * heel cap, and a sloped ankle collar. The sole bottom is exactly y = 0 so the
 * caller plants it on the walking surface (or scales about the sole). Merged
 * into a single draw call; built once per variant.
 */
export function createShoeGeometry(THREE, variant = 0) {
  const v = ((variant % SHOE_VARIANTS) + SHOE_VARIANTS) % SHOE_VARIANTS;
  const toe = [1, 1.04, 1.08, 0.98][v];
  return mergeCastGeometry(THREE, [
    { geometry: new THREE.BoxGeometry(0.116, 0.014, 0.21), position: [0, 0.007, -0.015] },
    { geometry: new THREE.SphereGeometry(0.058, 10, 8), position: [0, 0.056, -0.015], scale: [1, 0.76, 1.68 * toe] },
    { geometry: new THREE.SphereGeometry(0.039, 8, 6), position: [0, 0.041, 0.055], scale: [1, 0.82, 0.72] }
  ]);
}

export function getShoeMaterial(shared, THREE, variant = 0) {
  if (!shared.shoeMaterials) {
    shared.shoeMaterials = SHOE_COLORS.map(color => new THREE.MeshStandardMaterial({
      color,
      roughness: 0.62,
      metalness: 0.05
    }));
  }
  return shared.shoeMaterials[((variant % SHOE_VARIANTS) + SHOE_VARIANTS) % SHOE_VARIANTS];
}

/**
 * Five cached head silhouettes. Four are deliberately angular (squared jaw,
 * faceted oval, chiseled diamond, soft trapezoid); the round one is reserved for
 * children and the occasional adult so the cast reads stylized, never blobby.
 */
export const HEAD_ARCHETYPES = Object.freeze([
  Object.freeze({ id: "squared-jaw", angular: true, hairScale: 1.02 }),
  Object.freeze({ id: "narrow-oval", angular: true, hairScale: 0.98 }),
  Object.freeze({ id: "chiseled-diamond", angular: true, hairScale: 1.04 }),
  Object.freeze({ id: "soft-trapezoid", angular: true, hairScale: 1.0 }),
  Object.freeze({ id: "round-child", angular: false, hairScale: 0.98 })
]);

export function pickHeadArchetype(seedX = 0, seedZ = 0, height = 1.72) {
  const child = height < 1.45;
  const roll = hash01(811, seedX, seedZ);
  if (child && roll < 0.6) return 4;
  if (!child && roll < 0.12) return 4;
  return Math.floor(hash01(813, seedX, seedZ) * 4) % 4;
}

export function createHeadArchetypeGeometry(THREE, index = 0) {
  const geo = new THREE.SphereGeometry(0.122, 12, 10);
  const positions = geo.getAttribute("position");
  const archetype = ((index % HEAD_ARCHETYPES.length) + HEAD_ARCHETYPES.length) % HEAD_ARCHETYPES.length;
  for (let i = 0; i < positions.count; i += 1) {
    const y = positions.getY(i) / 0.122;
    const jaw = Math.max(0, Math.min(1, (0.18 - y) / 0.9));
    const cheek = Math.exp(-(((y + 0.08) / 0.42) ** 2));
    let width = 1;
    let depth = 1;
    if (archetype === 0) {
      width = 0.94 + jaw * 0.06;
      depth = 0.98;
    } else if (archetype === 1) {
      width = 0.9 + cheek * 0.035;
      depth = 0.94;
    } else if (archetype === 2) {
      width = 0.91 + cheek * 0.09 - jaw * 0.045;
      depth = 0.95 + cheek * 0.05;
    } else if (archetype === 3) {
      width = 0.94 + (1 - jaw) * 0.06;
      depth = 0.97;
    } else {
      width = 0.98 + cheek * 0.02;
    }
    positions.setX(i, positions.getX(i) * width);
    positions.setZ(i, positions.getZ(i) * depth);
  }
  positions.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function createShoulderCapGeometry(THREE) {
  const geo = new THREE.SphereGeometry(0.062, 8, 6);
  geo.scale(1, 0.9, 0.92);
  return geo;
}

export function normalizeHairStyle(style) {
  return HAIR_STYLES.includes(style) ? style : "short";
}

/**
 * Concatenate transformed primitive geometries into one non-indexed buffer so a
 * whole hand or curl cluster costs a single draw call. Build-time only.
 */
export function mergeCastGeometry(THREE, parts) {
  const prepared = [];
  for (const part of parts) {
    const source = part.geometry;
    if (!source) continue;
    const geo = source.index ? source.toNonIndexed() : source.clone();
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(...(part.rotation || [0, 0, 0]))
    );
    matrix.compose(
      new THREE.Vector3(...(part.position || [0, 0, 0])),
      quaternion,
      new THREE.Vector3(...(part.scale || [1, 1, 1]))
    );
    geo.applyMatrix4(matrix);
    prepared.push(geo);
  }
  const merged = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"]) {
    const attributes = prepared.map(geo => geo.getAttribute(name)).filter(Boolean);
    if (attributes.length === 0) continue;
    const total = attributes.reduce((sum, attr) => sum + attr.array.length, 0);
    const out = new Float32Array(total);
    let offset = 0;
    for (const attr of attributes) {
      out.set(attr.array, offset);
      offset += attr.array.length;
    }
    merged.setAttribute(name, new THREE.BufferAttribute(out, attributes[0].itemSize));
  }
  for (const geo of prepared) geo.dispose();
  return merged;
}

/**
 * One hand: rounded palm, four fanned fingers, and an opposed thumb. `side` is
 * -1 for a left hand and 1 for a right hand so the thumb sits on the inside.
 */
export function createHandGeometry(THREE, side) {
  const palm = new THREE.SphereGeometry(0.045, 8, 6);
  const finger = new THREE.CapsuleGeometry(0.0072, 0.03, 3, 5);
  const thumb = new THREE.CapsuleGeometry(0.0088, 0.02, 3, 5);
  const parts = [{ geometry: palm, position: [0, -0.038, 0], scale: [0.68, 1.02, 0.46] }];
  for (let i = 0; i < 4; i += 1) {
    const spread = i - 1.5;
    parts.push({
      geometry: finger,
      position: [spread * 0.0155, -0.092 - Math.abs(spread) * -0.004, 0.003],
      rotation: [-0.22, 0, spread * -0.1]
    });
  }
  parts.push({
    geometry: thumb,
    position: [side * 0.032, -0.045, 0.006],
    rotation: [0.35, 0, side * -0.95]
  });
  return mergeCastGeometry(THREE, parts);
}

function createCurlClusterGeometry(THREE) {
  const curl = new THREE.IcosahedronGeometry(0.036, 0);
  const offsets = [
    [0, 0.085, 0.02], [-0.06, 0.07, 0.01], [0.06, 0.07, 0.01],
    [-0.095, 0.025, 0.01], [0.095, 0.025, 0.01], [-0.075, -0.02, 0.03],
    [0.075, -0.02, 0.03], [0, 0.04, 0.07], [-0.04, -0.015, 0.075],
    [0.04, -0.015, 0.075], [0, 0.1, -0.04]
  ];
  return mergeCastGeometry(THREE, offsets.map((position, index) => ({
    geometry: curl,
    position,
    scale: [1 + (index % 3) * 0.12, 0.9 + (index % 2) * 0.18, 1]
  })));
}

/**
 * Attach one hair silhouette to a head. Returns the normalized style name and
 * leaves a deterministic named marker on the head for every style.
 */
export function addHairStyle({ THREE, head, hairMat, hairStyle, geometry, fit = 1 }) {
  const style = normalizeHairStyle(hairStyle);
  if (style === "bald") {
    // Clean smooth scalp: a semantic marker only, no geometry cost.
    const marker = new THREE.Group();
    marker.name = "person-hair-bald";
    head.add(marker);
    return style;
  }

  const cap = new THREE.Mesh(
    geometry("person-hair", () => {
      const geo = new THREE.SphereGeometry(0.138, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.44);
      geo.scale(1.01, 1.08, 1.0);
      return geo;
    }),
    hairMat
  );
  const headPositions = head.geometry?.getAttribute("position");
  let headRadius = 0;
  if (headPositions) {
    for (let i = 0; i < headPositions.count; i += 1) {
      headRadius = Math.max(headRadius, Math.hypot(headPositions.getX(i), headPositions.getZ(i)));
    }
  }
  const hairFit = Math.max(
    Number.isFinite(fit) && fit > 0 ? fit : 1,
    (headRadius + 0.012) / (0.138 * Math.sin(Math.PI * 0.44))
  );
  cap.name = "person-hair-cap";
  cap.position.set(0, 0.005, 0.012);
  cap.rotation.x = 0.24;
  cap.scale.setScalar(hairFit);
  head.add(cap);

  if (style === "curly") {
    const curls = new THREE.Mesh(
      geometry("person-hair-curly", () => createCurlClusterGeometry(THREE)),
      hairMat
    );
    curls.name = "person-hair-curly";
    curls.position.set(0, 0.02, 0.01);
    head.add(curls);
    return style;
  }

  if (style === "long") {
    // Loose flowing mass draping past the shoulders onto the upper back.
    const back = new THREE.Mesh(
      geometry("person-hair-long-back", () => new THREE.CylinderGeometry(0.085, 0.115, 0.46, 8, 1, true)),
      hairMat
    );
    back.name = "person-hair-long";
    back.position.set(0, -0.2, 0.075);
    back.rotation.x = -0.12;
    head.add(back);
    for (const side of [-1, 1]) {
      const strand = new THREE.Mesh(
        geometry("person-hair-long-side", () => new THREE.CylinderGeometry(0.028, 0.02, 0.34, 6)),
        hairMat
      );
      strand.position.set(side * 0.1, -0.17, 0.02);
      strand.rotation.z = side * 0.07;
      head.add(strand);
    }
  }
  return style;
}

/** Ponytail + small hoop earring for the single sidewalk pacer. */
export function addPacerDetails({ THREE, head, hairMat, metalMat, geometry }) {
  const tie = new THREE.Mesh(
    geometry("pacer-ponytail-tie", () => new THREE.TorusGeometry(0.026, 0.007, 4, 8)),
    hairMat
  );
  tie.position.set(0, 0.045, 0.112);
  tie.rotation.x = Math.PI / 2 - 0.18;
  const tail = new THREE.Mesh(
    geometry("pacer-ponytail", () => new THREE.CapsuleGeometry(0.026, 0.15, 4, 6)),
    hairMat
  );
  tail.name = "person-ponytail";
  // Flush against the scalp: the tail starts at the tie and sweeps back, never
  // floating in a gap behind the head.
  tail.position.set(0, -0.012, 0.128);
  tail.rotation.x = 0.2;
  const earring = new THREE.Mesh(
    geometry("pacer-earring", () => new THREE.TorusGeometry(0.011, 0.0028, 4, 10)),
    metalMat
  );
  earring.name = "person-earring";
  earring.position.set(0.127, -0.018, 0.005);
  earring.rotation.y = Math.PI / 2;
  head.add(tie, tail, earring);
}

/** Soft rounded nose (never a protruding wedge) shared by every face. */
export function addSoftNose({ THREE, head, skinMat, geometry, y = -0.006, z = -0.119 }) {
  const nose = new THREE.Mesh(
    geometry("person-nose-nub", () => new THREE.SphereGeometry(0.017, 8, 6)),
    skinMat
  );
  nose.position.set(0, y, z);
  nose.scale.set(0.76, 1.12, 0.92);
  head.add(nose);
}

export function createPersonHeadMaterial(THREE, skinColor, faceTexture) {
  if (!faceTexture) {
    return new THREE.MeshStandardMaterial({
      color: skinColor,
      emissive: skinColor,
      emissiveIntensity: 0.06,
      roughness: 0.78,
      metalness: 0
    });
  }
  return new THREE.MeshStandardMaterial({
    color: skinColor,
    map: faceTexture,
    emissive: skinColor,
    emissiveIntensity: 0.08,
    roughness: 0.78,
    metalness: 0,
    envMapIntensity: 0.45
  });
}
