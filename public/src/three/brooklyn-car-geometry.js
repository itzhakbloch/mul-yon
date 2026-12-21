// Reusable contoured beveled 1980s vehicle geometry builders (sedan, wagon, coupe).
// Uses THREE.Shape + ExtrudeGeometry (bevelEnabled: true) so cars read with sloped
// hoods, raked windshields, tapered rooflines, fender lips, and spoked rims instead
// of stacked rectangular boxes. Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { mergeStaticGeometries } from "./brooklyn-common.js";

export const CAR_VARIANTS = Object.freeze([
  Object.freeze({
    id: "sedan",
    width: 1.88,
    length: 4.18,
    color: 0x6d4638,
    bodyProfile: Object.freeze([
      // u = -z_world (front nose at +u, rear tail at -u)
      [2.04, 0.34],
      [2.06, 0.6],
      [1.82, 0.78],
      [0.82, 0.86],
      [0.68, 0.88],
      [-1.08, 0.88],
      [-1.96, 0.82],
      [-2.08, 0.62],
      [-2.06, 0.34],
      [-1.62, 0.32],
      [-1.46, 0.52],
      [-1.08, 0.52],
      [-0.92, 0.32],
      [0.96, 0.32],
      [1.12, 0.52],
      [1.52, 0.52],
      [1.68, 0.32]
    ]),
    glassProfile: Object.freeze([
      [0.84, 0.86],
      [0.44, 1.32],
      [-0.78, 1.32],
      [-1.2, 0.87]
    ]),
    roofProfile: Object.freeze([
      [0.48, 1.31],
      [0.42, 1.38],
      [-0.74, 1.38],
      [-0.82, 1.31]
    ]),
    cabinWidth: 1.48,
    bumperZ: 2.11
  }),
  Object.freeze({
    id: "wagon",
    width: 1.94,
    length: 4.52,
    color: 0x3f545a,
    bodyProfile: Object.freeze([
      [2.16, 0.34],
      [2.18, 0.62],
      [1.92, 0.82],
      [0.92, 0.9],
      [-1.88, 0.9],
      [-2.24, 0.86],
      [-2.26, 0.36],
      [-1.72, 0.32],
      [-1.56, 0.52],
      [-1.16, 0.52],
      [-1.0, 0.32],
      [1.02, 0.32],
      [1.18, 0.52],
      [1.58, 0.52],
      [1.74, 0.32]
    ]),
    glassProfile: Object.freeze([
      [0.94, 0.89],
      [0.54, 1.38],
      [-1.84, 1.36],
      [-2.08, 0.9]
    ]),
    roofProfile: Object.freeze([
      [0.58, 1.37],
      [0.52, 1.44],
      [-1.82, 1.43],
      [-1.9, 1.35]
    ]),
    cabinWidth: 1.56,
    bumperZ: 2.27
  }),
  Object.freeze({
    id: "coupe",
    width: 1.76,
    length: 3.68,
    color: 0x76663a,
    bodyProfile: Object.freeze([
      [1.78, 0.32],
      [1.82, 0.54],
      [1.54, 0.72],
      [0.56, 0.8],
      [-0.98, 0.82],
      [-1.72, 0.78],
      [-1.84, 0.56],
      [-1.82, 0.32],
      [-1.4, 0.3],
      [-1.24, 0.49],
      [-0.88, 0.49],
      [-0.72, 0.3],
      [0.74, 0.3],
      [0.9, 0.49],
      [1.26, 0.49],
      [1.42, 0.3]
    ]),
    glassProfile: Object.freeze([
      [0.58, 0.79],
      [0.14, 1.22],
      [-0.76, 1.21],
      [-1.28, 0.81]
    ]),
    roofProfile: Object.freeze([
      [0.18, 1.21],
      [0.12, 1.27],
      [-0.72, 1.26],
      [-0.8, 1.2]
    ]),
    cabinWidth: 1.36,
    bumperZ: 1.85
  })
]);

export function getCarVariant(variantId = "sedan") {
  return CAR_VARIANTS.find(v => v.id === variantId) || CAR_VARIANTS[0];
}

function extrudeCenteredProfile(THREE, points, width, {
  bevelEnabled = true,
  bevelThickness = 0.055,
  bevelSize = 0.045,
  bevelSegments = 2
} = {}, disposables = null) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const innerDepth = Math.max(0.1, width - (bevelEnabled ? bevelThickness * 2 : 0));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments: 4
  });
  // Center along Z before rotating so shape +u becomes world -Z (front nose).
  geo.translate(0, 0, -innerDepth * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  if (disposables) disposables.push(geo);
  return geo;
}

export function createContouredBodyGeometry(THREE, variantId = "sedan", disposables = null) {
  const variant = getCarVariant(variantId);
  return extrudeCenteredProfile(
    THREE,
    variant.bodyProfile,
    variant.width,
    { bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.045, bevelSegments: 2 },
    disposables
  );
}

export function createContouredGreenhouseGeometry(THREE, variantId = "sedan", disposables = null) {
  const variant = getCarVariant(variantId);
  return extrudeCenteredProfile(
    THREE,
    variant.glassProfile,
    variant.cabinWidth,
    { bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.025, bevelSegments: 1 },
    disposables
  );
}

export function createContouredRoofGeometry(THREE, variantId = "sedan", disposables = null) {
  const variant = getCarVariant(variantId);
  return extrudeCenteredProfile(
    THREE,
    variant.roofProfile,
    variant.cabinWidth + 0.04,
    { bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.025, bevelSegments: 1 },
    disposables
  );
}

/**
 * Rounded tire + recessed alloy rim + five spokes + chrome center hub.
 */
export function buildSpokedWheel(THREE, {
  tireMat,
  rimMat,
  chromeMat,
  tireGeo,
  rimGeo,
  chromeGeo
}) {
  const group = new THREE.Group();
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  const rim = new THREE.Mesh(rimGeo, rimMat);
  const chrome = new THREE.Mesh(chromeGeo, chromeMat);
  group.add(tire, rim, chrome);
  return group;
}

export function createSharedWheelGeometries(THREE, radius = 0.31, width = 0.22, disposables = null) {
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.014, 14);
  rimGeo.rotateZ(Math.PI / 2);
  const capGeo = new THREE.CylinderGeometry(radius * 0.26, radius * 0.26, width + 0.028, 10);
  capGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(width + 0.022, radius * 1.15, 0.032);
  const chromeParts = [{ geometry: capGeo }];
  for (let i = 0; i < 5; i += 1) {
    chromeParts.push({ geometry: spokeGeo, rotation: [(i / 5) * Math.PI * 2, 0, 0] });
  }
  const chromeGeo = mergeStaticGeometries(THREE, chromeParts, { includeUv: false });
  capGeo.dispose();
  spokeGeo.dispose();
  if (disposables) disposables.push(tireGeo, rimGeo, chromeGeo);
  return { tireGeo, rimGeo, chromeGeo };
}
