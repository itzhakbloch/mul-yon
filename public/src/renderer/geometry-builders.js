import { getLampHeadPosition } from "../night-lighting.js";
import { normalizeVector } from "./gl-utils.js";

// Supporting surfaces shared by street geometry, entity grounding, and tests.
// The textured sidewalk overlay is drawn at y=0.188; the asphalt sits at 0.02.
export const SIDEWALK_TOP = 0.188;
export const ASPHALT_TOP = 0.02;
// Street micro-details sit just above the asphalt but below the 0.05 zone paint.
export const MANHOLE_TOP = ASPHALT_TOP + 0.018;
export const DRAIN_GRATE_TOP = ASPHALT_TOP + 0.024;

// Decorative storefront doors and hours signs must sit on the real doorway
// when a walk-in home exists, otherwise on the building center.
export function getStorefrontDoorZ(building, homes = []) {
  const home = Array.isArray(homes) ? homes.find(candidate => candidate.buildingId === building?.id) : null;
  return home ? home.doorCenterZ : (building?.position?.[1] ?? 0);
}

// Display panels hug the doorway symmetrically, stay inside the building
// footprint, and are skipped when a shifted walk-in door leaves no room.
export function getStorefrontDisplayPanels(building, homes = []) {
  const [, centerZ] = building.position;
  const depth = building.size[2];
  const doorZ = getStorefrontDoorZ(building, homes);
  const doorWidth = building.type === "brownstone" ? 1.45 : 1.05;
  const home = (homes || []).find(candidate => candidate.buildingId === building.id);
  const doorwayWidth = Math.max(doorWidth, home?.doorwayWidth ?? 0);
  const doorClearMin = doorZ - doorwayWidth / 2 - .15;
  const doorClearMax = doorZ + doorwayWidth / 2 + .15;
  const span = Math.max(.6, Math.min(2.2, depth - 2.4));
  const minCenter = centerZ - depth / 2 + .1 + span / 2;
  const maxCenter = centerZ + depth / 2 - .1 - span / 2;
  const panels = [];
  for (const side of [-1, 1]) {
    const edge = side > 0 ? doorClearMax + .15 : doorClearMin - .15;
    let panelZ = side > 0 ? edge + span / 2 : edge - span / 2;
    panelZ = Math.max(minCenter, Math.min(maxCenter, panelZ));
    if (panelZ + span / 2 > doorClearMin && panelZ - span / 2 < doorClearMax) continue;
    panels.push({ centerZ: panelZ, span, warm: side > 0 });
  }
  return panels;
}

export function addTriangle(mesh, points, color, smoothNormals) {
  const [a, b, c] = points;
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const faceNormal = normalizeVector([
    ab[1] * ac[2] - ab[2] * ac[1],
    ab[2] * ac[0] - ab[0] * ac[2],
    ab[0] * ac[1] - ab[1] * ac[0]
  ]);
  for (let index = 0; index < points.length; index++) {
    const point = points[index];
    mesh.vertices.push(...point);
    mesh.normals.push(...(smoothNormals ? smoothNormals[index] : faceNormal));
    mesh.colors.push(color[0], color[1], color[2], color.length > 3 ? color[3] : 1);
    mesh.animationData.push(mesh.motion[0], mesh.motion[1]);
  }
}

export function addQuad(mesh, a, b, c, d, color) {
  addTriangle(mesh, [a, b, c], color);
  addTriangle(mesh, [a, c, d], color);
}

export function addBox(mesh, box) {
  const [x, y, z] = box.position;
  const [width, height, depth] = box.size;
  const x0 = x - width / 2, x1 = x + width / 2;
  const y0 = y, y1 = y + height;
  const z0 = z - depth / 2, z1 = z + depth / 2;
  const base = box.color.map(channel => channel / 255);
  const shade = factor => base.map(channel => channel * factor);
  addQuad(mesh, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], shade(1));
  addQuad(mesh, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], shade(.72));
  addQuad(mesh, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], shade(.82));
  addQuad(mesh, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], shade(.9));
  addQuad(mesh, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], shade(1.22));
  addQuad(mesh, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], shade(.55));
}

export function addPart(mesh, position, size, color) {
  addBox(mesh, { position, size, color });
}

// Textured layers are interleaved [position(3), uv(2), tint(3), glow(1)].
export function addTexturedQuad(layers, key, corners, tint = [1, 1, 1], glow = 0) {
  let layer = layers.get(key);
  if (!layer) {
    layer = [];
    layers.set(key, layer);
  }
  for (const index of [0, 1, 2, 0, 2, 3]) {
    const corner = corners[index];
    layer.push(corner[0], corner[1], corner[2], corner[3], corner[4], tint[0], tint[1], tint[2], glow);
  }
}

export function addSphere(mesh, center, radii, color, latitudeSteps = 10, longitudeSteps = 14) {
  const meshColor = color.map(channel => channel / 255);
  const point = (latitude, longitude) => [
    center[0] + radii[0] * Math.sin(latitude) * Math.cos(longitude),
    center[1] + radii[1] * Math.cos(latitude),
    center[2] + radii[2] * Math.sin(latitude) * Math.sin(longitude)
  ];
  const normal = (latitude, longitude) => normalizeVector([
    Math.sin(latitude) * Math.cos(longitude) / radii[0],
    Math.cos(latitude) / radii[1],
    Math.sin(latitude) * Math.sin(longitude) / radii[2]
  ]);
  for (let row = 0; row < latitudeSteps; row++) {
    const top = Math.PI * row / latitudeSteps;
    const bottom = Math.PI * (row + 1) / latitudeSteps;
    for (let column = 0; column < longitudeSteps; column++) {
      const left = Math.PI * 2 * column / longitudeSteps;
      const right = Math.PI * 2 * (column + 1) / longitudeSteps;
      const p1 = point(top, left), p2 = point(bottom, left);
      const p3 = point(bottom, right), p4 = point(top, right);
      const n1 = normal(top, left), n2 = normal(bottom, left);
      const n3 = normal(bottom, right), n4 = normal(top, right);
      addTriangle(mesh, [p1, p2, p3], meshColor, [n1, n2, n3]);
      addTriangle(mesh, [p1, p3, p4], meshColor, [n1, n3, n4]);
    }
  }
}

export function addCylinder(mesh, start, end, radius, color, segments = 12) {
  const meshColor = color.map(channel => channel / 255);
  const axis = normalizeVector([end[0] - start[0], end[1] - start[1], end[2] - start[2]]);
  const reference = Math.abs(axis[1]) > .9 ? [1, 0, 0] : [0, 1, 0];
  const tangent = normalizeVector([
    axis[1] * reference[2] - axis[2] * reference[1],
    axis[2] * reference[0] - axis[0] * reference[2],
    axis[0] * reference[1] - axis[1] * reference[0]
  ]);
  const bitangent = [
    axis[1] * tangent[2] - axis[2] * tangent[1],
    axis[2] * tangent[0] - axis[0] * tangent[2],
    axis[0] * tangent[1] - axis[1] * tangent[0]
  ];
  const ringPoint = (origin, angle) => [
    origin[0] + radius * (tangent[0] * Math.cos(angle) + bitangent[0] * Math.sin(angle)),
    origin[1] + radius * (tangent[1] * Math.cos(angle) + bitangent[1] * Math.sin(angle)),
    origin[2] + radius * (tangent[2] * Math.cos(angle) + bitangent[2] * Math.sin(angle))
  ];
  for (let index = 0; index < segments; index++) {
    const angleA = Math.PI * 2 * index / segments;
    const angleB = Math.PI * 2 * (index + 1) / segments;
    const normalA = normalizeVector([
      tangent[0] * Math.cos(angleA) + bitangent[0] * Math.sin(angleA),
      tangent[1] * Math.cos(angleA) + bitangent[1] * Math.sin(angleA),
      tangent[2] * Math.cos(angleA) + bitangent[2] * Math.sin(angleA)
    ]);
    const normalB = normalizeVector([
      tangent[0] * Math.cos(angleB) + bitangent[0] * Math.sin(angleB),
      tangent[1] * Math.cos(angleB) + bitangent[1] * Math.sin(angleB),
      tangent[2] * Math.cos(angleB) + bitangent[2] * Math.sin(angleB)
    ]);
    const bottomA = ringPoint(start, angleA), bottomB = ringPoint(start, angleB);
    const topA = ringPoint(end, angleA), topB = ringPoint(end, angleB);
    addTriangle(mesh, [bottomA, bottomB, topB], meshColor, [normalA, normalB, normalB]);
    addTriangle(mesh, [bottomA, topB, topA], meshColor, [normalA, normalB, normalA]);
    addTriangle(mesh, [start, bottomB, bottomA], meshColor, [axis.map(value => -value), axis.map(value => -value), axis.map(value => -value)]);
    addTriangle(mesh, [end, topA, topB], meshColor, [axis, axis, axis]);
  }
}

export function addCloud(mesh, center, scale, phase) {
  const puffs = [
    [0, 0, 0, 1],
    [-.72, .06, .18, .72],
    [.68, .02, -.14, .78]
  ];
  mesh.motion = [10, phase];
  for (const [offsetX, offsetY, offsetZ, size] of puffs) {
    addSphere(
      mesh,
      [center[0] + offsetX * scale, center[1] + offsetY * scale, center[2] + offsetZ * scale],
      [scale * size, scale * size * .42, scale * size * .68],
      [232, 235, 238],
      6,
      9
    );
  }
  mesh.motion = [0, 0];
}

export function addWindow(mesh, textured, x, direction, y, z, trim) {
  const face = x + direction * .1;
  const width = 1.05, height = 1.25, frame = .12;
  addTexturedQuad(textured, "window-pane|cool", [
    [face + direction * .045, y, z - width / 2, 0, 0],
    [face + direction * .045, y, z + width / 2, 1, 0],
    [face + direction * .045, y + height, z + width / 2, 1, 1],
    [face + direction * .045, y + height, z - width / 2, 0, 1]
  ], [1, 1, 1], .6);
  for (const side of [-1, 1]) {
    // Stagger vertical, horizontal, and center-mullion X thickness so frame bars never overlap coplanarly at corners.
    addPart(mesh, [face + direction * .055, y - frame, z + side * (width / 2 + frame / 2)], [.13, height + frame * 2, frame], trim);
  }
  addPart(mesh, [face + direction * .07, y - frame, z], [.15, frame, width + frame * 2], trim);
  addPart(mesh, [face + direction * .07, y + height, z], [.15, frame, width + frame * 2], trim);
  addPart(mesh, [face + direction * .095, y, z], [.16, height, .055], trim);
}

export function addBuilding(mesh, textured, building, homes = [], style = {}) {
  const [centerX, centerZ] = building.position;
  const [width, height, depth] = building.size;
  const direction = building.side === "left" ? 1 : -1;
  const facadeX = centerX + direction * width / 2;
  addPart(mesh, [centerX, 0, centerZ], [width, height, depth], building.brick);
  addPart(mesh, [centerX, height - .2, centerZ], [width + .25, .35, depth + .25], building.trim);

  for (let floor = 0; floor < building.floors; floor++) {
    const windowY = 4.25 + floor * 2.35;
    if (windowY > height - 1) continue;
    for (const offset of [-1, 0, 1]) {
      addWindow(mesh, textured, facadeX, direction, windowY, centerZ + offset * 2.25, building.trim);
    }
    addPart(mesh, [facadeX + direction * .095, 3.55 + floor * 2.35, centerZ], [.13, .12, depth - .3], building.trim);
  }

  const doorZ = getStorefrontDoorZ(building, homes);
  const doorWidth = building.type === "brownstone" ? 1.45 : 1.05;
  // Offset doorway recess, windows, sign, and awning cleanly past the brick facade plane (0.028) with staggered inner X planes.
  addPart(mesh, [facadeX + direction * .105, 0, doorZ], [.12, 2.5, doorWidth], [38, 34, 30]);
  if (building.type === "brownstone") {
    addPart(mesh, [facadeX + direction * .48, 0, doorZ + .38], [.82, 2.42, .12], [89, 49, 37]);
    addPart(mesh, [facadeX + direction * .67, 1.15, doorZ + .38], [.09, .12, .09], [211, 170, 94]);
  } else {
    addPart(mesh, [facadeX + direction * .19, 1.18, doorZ + .38], [.05, .13, .045], [211, 170, 94]);
  }

  if (building.type === "brownstone") {
    for (let step = 0; step < 4; step++) {
      addPart(mesh,
        [facadeX + direction * (.18 + step * .27), 0, doorZ],
        [.48, .22 + step * .16, 1.45], building.trim);
    }
    const balconySpan = depth * .72;
    const barCount = 16;
    for (const level of [3.67, 6.02, 8.37]) {
      const railBottom = level + .12;
      const railHeight = .78;
      addPart(mesh, [facadeX + direction * .72, level, centerZ], [.72, .12, balconySpan], [47, 49, 48]);
      addPart(mesh, [facadeX + direction * 1.05, railBottom + railHeight, centerZ], [.06, .06, balconySpan], [55, 58, 56]);
      addPart(mesh, [facadeX + direction * 1.05, railBottom + .06, centerZ], [.05, .05, balconySpan], [55, 58, 56]);
      for (let bar = 0; bar <= barCount; bar++) {
        const z = centerZ - balconySpan / 2 + (balconySpan * bar) / barCount;
        addPart(mesh, [facadeX + direction * 1.05, railBottom, z], [.04, railHeight, .04], [55, 58, 56]);
      }
      for (const side of [-1, 1]) {
        const endZ = centerZ + side * (balconySpan / 2);
        addPart(mesh, [facadeX + direction * .72, railBottom + railHeight, endZ], [.72, .06, .05], [55, 58, 56]);
        addPart(mesh, [facadeX + direction * .72, railBottom, endZ], [.04, railHeight, .04], [55, 58, 56]);
      }
    }
  } else {
    const displayBottom = .7;
    const displayTop = 2.6;
    for (const panel of getStorefrontDisplayPanels(building, homes)) {
      const warm = panel.warm;
      const face = facadeX + direction * .115;
      addTexturedQuad(textured, `window-pane|${warm ? "warm" : "cool"}`, [
        [face, displayBottom, panel.centerZ - panel.span / 2, 0, 0],
        [face, displayBottom, panel.centerZ + panel.span / 2, 1, 0],
        [face, displayTop, panel.centerZ + panel.span / 2, 1, 1],
        [face, displayTop, panel.centerZ - panel.span / 2, 0, 1]
      ], warm ? [1, 1, 1] : [.88, .92, .96], warm ? 1 : .5);
      addPart(mesh, [facadeX + direction * .125, displayBottom - .08, panel.centerZ], [.1, .08, panel.span + .16], building.trim);
      addPart(mesh, [facadeX + direction * .125, displayTop, panel.centerZ], [.1, .08, panel.span + .16], building.trim);
      for (const jamb of [-1, 1]) {
        addPart(mesh, [facadeX + direction * .125, displayBottom - .08, panel.centerZ + jamb * (panel.span / 2 + .04)], [.1, displayTop - displayBottom + .16, .08], building.trim);
      }
    }
    addPart(mesh, [facadeX + direction * .25, 2.76, centerZ], [.24, .72, depth * .76], building.signColor);
    addPart(mesh, [facadeX + direction * .49, 2.72, centerZ + .65], [.82, .2, depth * .82], building.trim);
    {
      const z0 = centerZ + .65 - depth * .41;
      const z1 = centerZ + .65 + depth * .41;
      const uSpan = (depth * .82) / 1.2;
      const frontX = facadeX + direction * .915;
      addTexturedQuad(textured, "wood-awning|striped", [
        [frontX, 2.72, z0, 0, 0],
        [frontX, 2.72, z1, uSpan, 0],
        [frontX, 2.92, z1, uSpan, .4],
        [frontX, 2.92, z0, 0, .4]
      ], style.awningTint);
      const innerX = facadeX + direction * .081;
      addTexturedQuad(textured, "wood-awning|striped", [
        [innerX, 2.705, z0, 0, 0],
        [innerX, 2.705, z1, uSpan, 0],
        [frontX, 2.705, z1, uSpan, .683],
        [frontX, 2.705, z0, 0, .683]
      ], style.awningTint);
    }
    if (Array.isArray(style.trimAccent)) {
      addPart(mesh, [facadeX + direction * .14, 3.52, centerZ], [.06, .08, depth * .96], style.trimAccent);
    }
    if (building.type === "diner") {
      addPart(mesh, [facadeX + direction * .54, 2.08, centerZ + .78], [.05, .08, 1.7], [224, 74, 54]);
    }
  }
}

export function addStreetFurniture(mesh, textured, item) {
  const [x, y, z] = item.position;
  if (item.type === "lamp") {
    const [, headY, headZ] = getLampHeadPosition(item);
    addCylinder(mesh, [x, y, z], [x, y + 5.5, z], .075, [48, 49, 47]);
    addCylinder(mesh, [x, 5.35, z], [x, 5.35, headZ], .065, [48, 49, 47]);
    addSphere(mesh, [x, headY, headZ], [.23, .2, .28], [255, 224, 157], 8, 12);
  } else if (item.type === "hydrant") {
    addCylinder(mesh, [x, y, z], [x, y + .78, z], .19, [173, 47, 38]);
    addCylinder(mesh, [x, y + .12, z], [x, y + .25, z], .3, [191, 55, 42]);
    addCylinder(mesh, [x, y + .56, z], [x, y + .7, z], .24, [191, 55, 42]);
    addCylinder(mesh, [x, y + .4, z], [x + .42, y + .4, z], .11, [173, 47, 38]);
    addCylinder(mesh, [x, y + .4, z], [x - .42, y + .4, z], .11, [173, 47, 38]);
    addSphere(mesh, [x, y + .82, z], [.2, .12, .2], [191, 55, 42], 8, 12);
  } else if (item.type === "mailbox") {
    addCylinder(mesh, [x, y, z], [x, y + 1.05, z], .12, [48, 57, 57]);
    addPart(mesh, [x, 1.05, z], [.62, .68, .68], [59, 91, 83]);
    addSphere(mesh, [x, 1.72, z], [.31, .12, .34], [59, 91, 83], 8, 12);
  } else if (item.type === "trash") {
    addPart(mesh, [x, y, z], [.72, .95, .72], [76, 80, 77]);
    addPart(mesh, [x, .97, z], [.82, .12, .82], [52, 56, 54]);
  } else if (item.type === "newsstand") {
    addPart(mesh, [x, y, z], [1.15, 1.5, 1.15], [65, 74, 71]);
    addPart(mesh, [x, 1.5, z], [1.32, .22, 1.32], [142, 60, 44]);
    addPart(mesh, [x, .62, z - .61], [.85, .86, .08], [221, 209, 176]);
  } else if (item.type === "tree") {
    const height = item.height || 6;
    const foliage = item.foliage || [61, 93, 56];
    addCylinder(mesh, [x, y, z], [x, y + height * .58, z], .24, [91, 67, 48], 12);
    addCylinder(mesh, [x, y + height * .34, z], [x - .62, y + height * .77, z + .18], .11, [91, 67, 48], 9);
    addCylinder(mesh, [x, y + height * .42, z], [x + .58, y + height * .8, z - .16], .1, [91, 67, 48], 9);
    mesh.motion = [2, Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % (Math.PI * 2)];
    addSphere(mesh, [x, y + height * .8, z], [1.15, 1.2, 1.08], foliage, 10, 14);
    addSphere(mesh, [x - .72, y + height * .72, z + .12], [.82, .9, .88], foliage.map(channel => Math.min(255, channel + 10)), 9, 12);
    addSphere(mesh, [x + .7, y + height * .75, z - .12], [.86, .95, .9], foliage.map(channel => Math.max(0, channel - 8)), 9, 12);
    mesh.motion = [0, 0];
  } else if (item.type === "bench") {
    const facing = item.facing || (x < 0 ? 1 : -1);
    const wood = item.color || [116, 78, 51];
    const woodLight = wood.map(channel => Math.min(255, channel + 18));
    const iron = item.ironColor || [47, 51, 50];
    addPart(mesh, [x, y + .46, z], [.4, .075, 1.36], wood);
    addTexturedQuad(textured, "wood-awning|planks", [
      [x - .2, y + .536, z - .68, 0, 0],
      [x - .2, y + .536, z + .68, 1.7, 0],
      [x + .2, y + .536, z + .68, 1.7, .5],
      [x + .2, y + .536, z - .68, 0, .5]
    ]);
    addPart(mesh, [x + facing * .17, y + .5, z], [.06, .02, 1.3], woodLight);
    addPart(mesh, [x - facing * .19, y + .76, z], [.075, .48, 1.36], wood);
    const backFaceX = x - facing * .19 + facing * .0385;
    addTexturedQuad(textured, "wood-awning|planks", [
      [backFaceX, y + .76, z - .68, 0, 0],
      [backFaceX, y + .76, z + .68, 1.7, 0],
      [backFaceX, y + 1.24, z + .68, 1.7, .6],
      [backFaceX, y + 1.24, z - .68, 0, .6]
    ]);
    addPart(mesh, [x - facing * .155, y + .76, z], [.02, .4, 1.26], woodLight);
    for (const side of [-1, 1]) {
      const legZ = z + side * .55;
      addPart(mesh, [x - facing * .17, y, legZ], [.065, .46, .075], iron);
      addPart(mesh, [x + facing * .17, y, legZ], [.065, .46, .075], iron);
      addPart(mesh, [x - facing * .17, y + .99, legZ], [.065, .52, .07], iron);
      addPart(mesh, [x, y + .7, z + side * .63], [.48, .055, .065], iron);
      addPart(mesh, [x + facing * .21, y + .62, z + side * .63], [.06, .18, .06], iron);
    }
  }
}

// ---- Street micro-life: manholes, drain grates, corner blades, leaves ----
export function addManhole(mesh, manhole) {
  const [x, z] = manhole.position;
  addCylinder(mesh, [x, ASPHALT_TOP + .012, z], [x, MANHOLE_TOP, z], .42, [48, 50, 49], 18);
  addCylinder(mesh, [x, MANHOLE_TOP, z], [x, MANHOLE_TOP + .002, z], .34, [64, 66, 62], 18);
  addPart(mesh, [x, MANHOLE_TOP + .002, z], [.5, .005, .06], [38, 40, 39]);
  addPart(mesh, [x, MANHOLE_TOP + .002, z], [.06, .005, .5], [38, 40, 39]);
}

export function addDrainGrate(mesh, grate) {
  const [x, z] = grate.position;
  const side = Math.sign(x) || 1;
  const y = ASPHALT_TOP + .012;
  addPart(mesh, [x, y, z], [.62, .016, .92], [42, 44, 43]);
  for (let index = 0; index < 5; index += 1) {
    addPart(mesh, [x, y + .016, z - .34 + index * .17], [.5, .008, .07], [28, 30, 29]);
  }
  addPart(mesh, [x - side * .31, y, z], [.06, .028, .98], [66, 68, 64]);
}

export function getAwningTint(identity) {
  const accent = identity?.awningAccent;
  if (!Array.isArray(accent) || accent.length !== 3) return [1, 1, 1];
  return accent.map(channel => Math.round((1 - (1 - channel / 255) * .45) * 1000) / 1000);
}

export function addStreetBlades(mesh, identity) {
  if (!identity) return;
  const bladeGreen = [32, 64, 50];
  const bladeEdge = [220, 214, 188];
  const poleColor = [104, 104, 96];
  for (const side of [-1, 1]) {
    const x = side * 6.42;
    const z = 13;
    addCylinder(mesh, [x, SIDEWALK_TOP, z], [x, 4.05, z], .06, poleColor, 8);
    addPart(mesh, [x - side * .1, 3.48, z], [.2, .06, .06], poleColor);
    addPart(mesh, [x - side * .5, 3.55, z], [1.0, .2, .04], bladeGreen);
    addPart(mesh, [x - side * .5, 3.55, z - .026], [.92, .12, .012], bladeEdge);
    addPart(mesh, [x, 3.82, z + .25], [.04, .2, .95], bladeGreen);
    addPart(mesh, [x - .026, 3.82, z + .25], [.012, .12, .87], bladeEdge);
  }
}

export function getStreetBladeLabels(data) {
  const identity = data?.streetIdentity;
  if (!identity) return [];
  const labels = [];
  if (typeof identity.avenueName === "string" && identity.avenueName) {
    labels.push({ text: identity.avenueName, position: [-5.3, 4.32, 13] });
  }
  if (typeof identity.crossStreetName === "string" && identity.crossStreetName) {
    labels.push({ text: identity.crossStreetName, position: [5.3, 4.32, 13] });
  }
  return labels;
}

export function addDriftingLeaves(mesh, streetFurniture) {
  const trees = streetFurniture.filter(item => item.type === "tree");
  const leafColors = [[150, 92, 42], [128, 72, 36], [168, 116, 52], [142, 98, 48]];
  for (const [treeIndex, tree] of trees.entries()) {
    for (let leaf = 0; leaf < 3; leaf += 1) {
      const phase = (treeIndex * .79 + leaf * 2.13) % (Math.PI * 2);
      const x = tree.position[0] + Math.sin(phase * 3.1) * 1.3;
      const z = tree.position[2] + Math.cos(phase * 2.3) * 1.5;
      const y = 1.25 + ((treeIndex + leaf) % 4) * .58;
      mesh.motion = [11, Math.round(phase * 1000) / 1000];
      addPart(mesh, [x, y, z], [.15, .02, .1], leafColors[(treeIndex + leaf) % leafColors.length]);
    }
  }
  mesh.motion = [0, 0];
}

export function addCar(mesh, car) {
  const [x, y, z] = car.position;
  addPart(mesh, [x, y + .25, z], [1.85, .75, 4.1], car.color);
  addPart(mesh, [x, y + 1, z - .15], [1.38, .38, 1.95], [95, 133, 142]);
  addPart(mesh, [x, y + 1.38, z - .15], [1.58, .12, 2.15], car.color);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const wheelCenter = [x + side * .9, y + .33, z + end * 1.28];
      addCylinder(mesh,
        [wheelCenter[0], wheelCenter[1], wheelCenter[2]],
        [wheelCenter[0] + side * .22, wheelCenter[1], wheelCenter[2]],
        .34, [31, 32, 33], 14);
      addCylinder(mesh,
        [wheelCenter[0], wheelCenter[1], wheelCenter[2]],
        [wheelCenter[0] + side * .23, wheelCenter[1], wheelCenter[2]],
        .13, [119, 119, 111], 12);
    }
  }
  for (const side of [-1, 1]) {
    addSphere(mesh, [x + side * .62, y + .58, z - 2.03], [.13, .11, .07], [250, 225, 160], 7, 10);
    addSphere(mesh, [x + side * .62, y + .58, z + 2.03], [.13, .11, .07], [177, 64, 46], 7, 10);
  }
  addCylinder(mesh, [x, y + .27, z - 2.08], [x, y + .27, z - 2.2], .09, [79, 82, 82]);
  addCylinder(mesh, [x, y + .27, z + 2.08], [x, y + .27, z + 2.2], .09, [79, 82, 82]);
  addPart(mesh, [x, y + .36, z - 2.08], [1.2, .2, .06], [232, 209, 138]);
}

export function addCockpit(mesh) {
  const dash = [36, 33, 30];
  const trim = [126, 88, 55];
  const metal = [58, 54, 50];
  // Driver-relative interior in car-local space; the car faces -Z.
  // Dashboard/lower bar stay below the y=1.16 eye line while the header sits
  // well above it, leaving an unobstructed forward view.
  addPart(mesh, [0, .72, -1.15], [1.5, .26, .26], dash);
  addPart(mesh, [0, .98, -1.32], [1.62, .06, .42], [28, 26, 24]);
  addPart(mesh, [0, 1.0, -1.32], [1.62, .05, .06], [28, 26, 24]);
  addPart(mesh, [0, 1.5, -1.3], [1.62, .08, .08], trim);
  for (const side of [-1, 1]) {
    addPart(mesh, [side * .74, .98, -1.3], [.08, .52, .08], trim);
    addPart(mesh, [side * .84, .7, -.2], [.08, .5, 1.5], [30, 28, 26]);
  }
  const wheelX = -.35, wheelY = .92, wheelZ = -.72;
  addPart(mesh, [wheelX, wheelY, wheelZ - .13], [.05, .05, .24], metal);
  addPart(mesh, [wheelX, wheelY - .02, -.56], [.06, .06, .18], metal);
  addPart(mesh, [-.35, .48, .38], [.52, .14, .5], [52, 45, 40]);
  addPart(mesh, [-.35, .62, .62], [.52, .42, .12], [52, 45, 40]);
}

export function addInspectProp(mesh) {
  // Built from local y=0 upward so world JSON y is the supporting surface.
  addPart(mesh, [0, 0, 0], [.62, .34, .5], [122, 84, 52]);
  addPart(mesh, [0, .34, 0], [.64, .04, .52], [88, 58, 36]);
  const sleeves = [
    [[142, 58, 52], -.16],
    [[52, 92, 118], 0],
    [[142, 128, 58], .16]
  ];
  for (const [color, x] of sleeves) addPart(mesh, [x, .19, 0], [.13, .3, .42], color);
}

export function addSteeringWheel(mesh, angle) {
  const wheelX = -.35, wheelY = .92, wheelZ = -.72, wheelRadius = .19;
  for (let index = 0; index < 14; index += 1) {
    const spoke = (index / 14) * Math.PI * 2 + angle;
    addPart(mesh,
      [wheelX + Math.cos(spoke) * wheelRadius, wheelY + Math.sin(spoke) * wheelRadius, wheelZ],
      [.045, .045, .04], [44, 38, 34]);
  }
  addPart(mesh, [wheelX, wheelY, wheelZ - .02], [.07, .07, .05], [58, 54, 50]);
}

export function addPortalFrame(mesh, portal) {
  const [x, z] = portal.position;
  const width = portal.width;
  const height = portal.height;
  const pillarColor = portal.pillarColor || [117, 104, 83];
  const signColor = portal.signColor || [49, 77, 78];
  const pillarWidth = .32;
  const depth = .5;
  for (const side of [-1, 1]) {
    addPart(mesh, [x + side * (width / 2 - pillarWidth / 2), 0, z],
      [pillarWidth, height, depth], pillarColor);
    addPart(mesh, [x + side * (width / 2 - pillarWidth / 2), 0, z],
      [pillarWidth + .18, .36, depth + .12], portal.trimColor || [170, 147, 108]);
  }
  addPart(mesh, [x, height - .28, z], [width, .28, depth], pillarColor);
  addPart(mesh, [x, height - .69, z + depth / 2 + .04], [width - .12, .38, .12], signColor);
}

const NIGHT_ONLY_BACKDROP_TYPES = new Set([
  "marker-lamp",
  "window-speck",
  "horizon-glow",
  "water-sheen"
]);

// Distant backdrop silhouettes are pure layout data from street-backdrop.js.
// They join the static world buffer (never the collider list) and use cool,
// desaturated colors so the shader's warm night glow cannot catch them.
export function addBackdropElement(mesh, element) {
  if (NIGHT_ONLY_BACKDROP_TYPES.has(element.type)) return;
  const [x, y, z] = element.position;
  const [width, height] = element.size;
  if (element.type === "water-tower") {
    const radius = width / 2;
    const legHeight = Math.min(2, height * .35);
    const tankHeight = height - legHeight;
    for (const sideX of [-1, 1]) {
      for (const sideZ of [-1, 1]) {
        addCylinder(mesh,
          [x + sideX * radius * .55, y, z + sideZ * radius * .55],
          [x + sideX * radius * .55, y + legHeight, z + sideZ * radius * .55],
          .09, element.color, 6);
      }
    }
    addCylinder(mesh,
      [x, y + legHeight, z],
      [x, y + legHeight + tankHeight * .72, z],
      radius * .82, element.color, 10);
    addSphere(mesh,
      [x, y + legHeight + tankHeight * .72, z],
      [radius * .82, tankHeight * .34, radius * .82],
      element.capColor || element.color, 6, 10);
  } else if (element.type === "pier-post") {
    addCylinder(mesh, [x, y, z], [x, y + height, z], width / 2, element.color, 7);
  } else {
    addPart(mesh, element.position, element.size, element.color);
  }
}

// Zone/portal paint and signposts come from zone-visuals.js. Paint quads are
// already lifted above the road/sidewalk surfaces, so they never z-fight.
export function addZoneVisualElement(mesh, element) {
  if (element.kind === "paint") {
    const color = element.color.map(channel => channel / 255);
    for (const quad of element.quads) addQuad(mesh, quad[0], quad[1], quad[2], quad[3], color);
  } else if (element.kind === "sign") {
    addPart(mesh, element.post.position, element.post.size, element.post.color);
    addPart(mesh, element.board.position, element.board.size, element.board.color);
    addPart(mesh, element.face.position, element.face.size, element.face.color);
  }
}
