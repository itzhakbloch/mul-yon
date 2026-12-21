// One crisp International-Style Bauhaus building among the Brooklyn
// brownstones: warm-white stucco, flat cantilevered parapet, ribbon windows
// with slender steel mullions, rounded corner balconies, and a recessed
// entrance canopy. Purely visual: positions, sizes, doorways, and colliders
// stay exactly as the world JSON declares them.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { mutedRgb } from "./brooklyn-common.js";

/** Deterministically choose one non-home storefront to reskin. */
export function pickBauhausBuilding(data, homes = []) {
  const buildings = Array.isArray(data?.buildings) ? data.buildings : [];
  const homeIds = new Set((homes || []).map(home => home.buildingId));
  return (
    buildings.find(building => building.type === "store" && !homeIds.has(building.id)) ||
    buildings.find(building => building.type !== "brownstone" && !homeIds.has(building.id)) ||
    null
  );
}

export function buildBauhausFacade({
  THREE,
  parent,
  building,
  doorZ,
  disposables
}) {
  if (!building) return null;
  const [cx, cz] = building.position;
  const [bw, bh, bd] = building.size;
  const dir = building.side === "left" ? 1 : -1;
  const faceX = cx + dir * (bw * 0.5);

  const stuccoMat = new THREE.MeshStandardMaterial({
    color: mutedRgb(building.trim, 0xe8e2d2, { saturation: 0.2, value: 1.04 }),
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.32
  });
  const parapetMat = new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.84, metalness: 0.03 });
  const ribbonGlassMat = new THREE.MeshStandardMaterial({
    color: 0x223038,
    roughness: 0.14,
    metalness: 0.42,
    envMapIntensity: 1.0
  });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x2b3033, roughness: 0.38, metalness: 0.72 });
  const balconyMat = new THREE.MeshStandardMaterial({ color: 0xf3eee3, roughness: 0.82 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb08d4f, metalness: 0.82, roughness: 0.32, envMapIntensity: 0.8 });
  const canopyUnderMat = new THREE.MeshStandardMaterial({ color: 0x2a2c2b, roughness: 0.9 });
  disposables.push(stuccoMat, parapetMat, ribbonGlassMat, steelMat, balconyMat, brassMat, canopyUnderMat);

  // Clean white mass replaces the brick facade for this single building.
  const mass = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), stuccoMat);
  mass.position.set(cx, bh * 0.5, cz);
  mass.castShadow = true;
  mass.receiveShadow = true;
  mass.name = `bauhaus-mass-${building.id}`;
  parent.add(mass);

  const floorCount = Math.max(2, building.floors || 3);
  const floorGap = (bh - 4.4) / floorCount;
  const ribbonHalf = bd * 0.4;

  // Flat cantilevered roof parapet with a crisp shadow reveal.
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.5, 0.24, bd + 0.5), parapetMat);
  parapet.position.set(cx, bh + 0.12, cz);
  parapet.castShadow = true;
  parent.add(parapet);
  const parapetShadow = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.42, 0.08, bd + 0.42), canopyUnderMat);
  parapetShadow.position.set(cx, bh - 0.02, cz);
  parent.add(parapetShadow);

  // Horizontal ribbon windows with steel mullions on the street face.
  for (let f = 1; f < floorCount; f += 1) {
    const wy = 4.3 + (f - 1) * floorGap;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.92, ribbonHalf * 2), ribbonGlassMat);
    glass.position.set(faceX + dir * 0.06, wy, cz);
    parent.add(glass);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, ribbonHalf * 2 + 0.2), parapetMat);
    sill.position.set(faceX + dir * 0.12, wy - 0.5, cz);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, ribbonHalf * 2 + 0.2), parapetMat);
    lintel.position.set(faceX + dir * 0.12, wy + 0.5, cz);
    parent.add(sill, lintel);
    for (let m = -2; m <= 2; m += 1) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.96, 0.05), steelMat);
      mullion.position.set(faceX + dir * 0.09, wy, cz + m * (ribbonHalf / 2.4));
      parent.add(mullion);
    }
    // White spandrel band between floors.
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.06, floorGap - 1.1, bd * 0.86), parapetMat);
    band.position.set(faceX + dir * 0.03, wy + (floorGap - 1.1) * 0.5, cz);
    parent.add(band);
  }

  // Rounded corner balconies with tubular railings at both street corners.
  for (const side of [-1, 1]) {
    const cornerZ = cz + side * (bd * 0.5 - 0.2);
    const slab = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.14, 14, 1, false, side > 0 ? 0 : Math.PI / 2, Math.PI / 2), balconyMat);
    slab.position.set(faceX + dir * 0.55, 4.0, cornerZ);
    parent.add(slab);
    const railing = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.035, 6, 14, Math.PI / 2), steelMat);
    railing.rotation.x = Math.PI / 2;
    railing.rotation.z = side > 0 ? 0 : Math.PI / 2;
    railing.position.set(faceX + dir * 0.55, 4.52, cornerZ);
    parent.add(railing);
    for (let post = 0; post < 4; post += 1) {
      const angle = (post / 3) * (Math.PI / 2) + (side > 0 ? 0 : Math.PI / 2);
      const baluster = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 5), steelMat);
      baluster.position.set(
        faceX + dir * 0.55 + Math.cos(angle) * 1.02,
        4.27,
        cornerZ + Math.sin(angle) * 1.02
      );
      parent.add(baluster);
    }
  }

  // Recessed entrance canopy + brass plaque.
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 2.6), parapetMat);
  canopy.position.set(faceX + dir * 0.7, 2.72, doorZ);
  canopy.castShadow = true;
  parent.add(canopy);
  const canopyUnder = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 2.5), canopyUnderMat);
  canopyUnder.position.set(faceX + dir * 0.7, 2.63, doorZ);
  parent.add(canopyUnder);
  const doorReveal = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.5, 1.5), canopyUnderMat);
  doorReveal.position.set(faceX + dir * 0.02, 1.25, doorZ);
  parent.add(doorReveal);
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.5), brassMat);
  plaque.position.set(faceX + dir * 0.09, 1.9, doorZ + 1.15);
  parent.add(plaque);
  const plaqueTrim = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.36, 0.56), stuccoMat);
  plaqueTrim.position.set(faceX + dir * 0.07, 1.9, doorZ + 1.15);
  parent.add(plaqueTrim);

  // Ground-floor glazing beside the entrance.
  const lobbyGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.7, bd * 0.34), ribbonGlassMat);
  lobbyGlass.position.set(faceX + dir * 0.06, 1.35, doorZ - bd * 0.24);
  parent.add(lobbyGlass);

  return { buildingId: building.id, mass, floorCount };
}
