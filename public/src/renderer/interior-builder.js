import { createMeshBuilder, packGeometry } from "./gl-utils.js";
import { addCylinder, addPart, addSphere } from "./geometry-builders.js";

export function buildInteriorGeometry(gl, interior, doorwayWidth = 1.45) {
  const mesh = createMeshBuilder();
  const [width, height, depth] = interior.size;
  const halfWidth = width / 2;
  const halfDepth = depth / 2;
  const wallThickness = .22;
  const doorwayHeight = 2.28;
  const colliders = [];

  addPart(mesh, [0, -.12, 0], [width, .12, depth], interior.floorColor);
  if (interior.floorStyle === "tile") {
    for (let x = -halfWidth + .4; x < halfWidth; x += .8) {
      addPart(mesh, [x, .003, 0], [.018, .008, depth - wallThickness * 2], interior.plankColor);
    }
    for (let z = -halfDepth + .4; z < halfDepth; z += .8) {
      addPart(mesh, [0, .004, z], [width - wallThickness * 2, .01, .018], interior.plankColor);
    }
  } else {
    for (let x = -halfWidth + .4; x < halfWidth; x += .8) {
      addPart(mesh, [x, .003, 0], [.025, .008, depth - wallThickness * 2], interior.plankColor);
    }
  }
  addPart(mesh, [0, height, 0], [width, .16, depth], interior.ceilingColor);
  addPart(mesh, [0, 0, -halfDepth + wallThickness + .035], [width - wallThickness * 2 - .04, .16, .06], interior.trimColor);
  addPart(mesh, [0, 0, halfDepth - wallThickness - .035], [width - wallThickness * 2 - .04, .16, .06], interior.trimColor);

  for (const side of [-1, 1]) {
    const wallX = side * (halfWidth - wallThickness / 2);
    addPart(mesh, [wallX, 0, 0], [wallThickness, height, depth - wallThickness * 2], interior.wallColor);
    colliders.push({ minX: wallX - wallThickness / 2, maxX: wallX + wallThickness / 2, minZ: -halfDepth, maxZ: halfDepth });
  }
  addPart(mesh, [0, 0, -halfDepth + wallThickness / 2], [width, height, wallThickness], interior.wallColor);
  colliders.push({ minX: -halfWidth, maxX: halfWidth, minZ: -halfDepth, maxZ: -halfDepth + wallThickness });
  const rearWallFace = -halfDepth + wallThickness + .03;
  if (interior.wallArt !== false) {
    addPart(mesh, [-1.25, 1.65, rearWallFace], [1.35, 1.05, .08], interior.trimColor);
    addPart(mesh, [-1.25, 1.72, rearWallFace + .05], [1.12, .78, .035], interior.accentColor);
    for (const side of [-1, 1]) {
      addSphere(mesh, [-1.25 + side * .25, 1.78, rearWallFace + .08], [.13, .2, .035], [186, 139, 105], 7, 9);
      addPart(mesh, [-1.25 + side * .25, 1.52, rearWallFace + .08], [.24, .24, .025], [63, 83, 73]);
    }
  }

  const frontZ = halfDepth - wallThickness / 2;
  const frontInnerZ = frontZ - wallThickness / 2;
  const sideWidth = (width - doorwayWidth) / 2;
  for (const side of [-1, 1]) {
    const wallX = side * (doorwayWidth / 2 + sideWidth / 2);
    addPart(mesh, [wallX, 0, frontZ], [sideWidth, height, wallThickness], interior.wallColor);
    colliders.push({ minX: wallX - sideWidth / 2, maxX: wallX + sideWidth / 2, minZ: frontZ - wallThickness / 2, maxZ: frontZ + wallThickness / 2 });
  }
  addPart(mesh, [0, doorwayHeight, frontZ], [doorwayWidth, height - doorwayHeight, wallThickness], interior.wallColor);
  // Keep interior doorway trim proud of the wall face so jambs/lintel never overlap the doorway wall opening coplanarly.
  addPart(mesh, [-doorwayWidth / 2 - .08, 0, frontInnerZ - .045], [.12, doorwayHeight, .09], interior.trimColor);
  addPart(mesh, [doorwayWidth / 2 + .08, 0, frontInnerZ - .045], [.12, doorwayHeight, .09], interior.trimColor);
  addPart(mesh, [0, doorwayHeight + .015, frontInnerZ - .055], [doorwayWidth + .3, .13, .11], interior.trimColor);

  if (interior.partitionZ !== null) {
    const partitionZ = interior.partitionZ || 0;
    const partitionThickness = .16;
    const partitionInnerZ = partitionZ - partitionThickness / 2;
    const openingWidth = interior.partitionOpeningWidth || 1.9;
    const partitionSideWidth = (width - wallThickness * 2 - openingWidth) / 2;
    for (const side of [-1, 1]) {
      const partitionX = side * (openingWidth / 2 + partitionSideWidth / 2);
      addPart(mesh, [partitionX, 0, partitionZ], [partitionSideWidth, height, partitionThickness], interior.wallColor);
      colliders.push({
        minX: partitionX - partitionSideWidth / 2,
        maxX: partitionX + partitionSideWidth / 2,
        minZ: partitionZ - partitionThickness / 2,
        maxZ: partitionZ + partitionThickness / 2
      });
    }
    for (const side of [-1, 1]) {
      addPart(mesh, [side * (openingWidth / 2 + .08), 0, partitionInnerZ - .045], [.12, 2.2, .09], interior.trimColor);
    }
    addPart(mesh, [0, 2.215, partitionInnerZ - .055], [openingWidth + .3, .13, .11], interior.trimColor);
  }

  if (interior.rug) {
    const rug = interior.rug;
    addPart(mesh, [rug.position[0], .015, rug.position[1]], [rug.size[0], .025, rug.size[1]], rug.color);
  }
  addPart(mesh, [0, height - .52, 0], [.06, .52, .06], interior.lampColor);
  addSphere(mesh, [0, height - .62, 0], [.22, .2, .22], interior.lampColor, 8, 12);

  for (const furnishing of interior.furnishings) {
    const [x, , z] = furnishing.position;
    const color = furnishing.color || interior.woodColor;
    if (furnishing.type === "sofa") {
      addPart(mesh, [x, .16, z], [2.65, .42, .9], color);
      addPart(mesh, [x, .55, z - .34], [2.55, .72, .2], color);
      for (const side of [-1, 1]) {
        addSphere(mesh, [x + side * 1.2, .53, z], [.22, .36, .48], color, 8, 12);
        addSphere(mesh, [x + side * .53, .58, z + .04], [.54, .24, .36], furnishing.cushionColor || interior.accentColor, 8, 12);
      }
      colliders.push({ minX: x - 1.42, maxX: x + 1.42, minZ: z - .5, maxZ: z + .5 });
    } else if (furnishing.type === "coffee-table") {
      for (const side of [-1, 1]) {
        for (const end of [-1, 1]) {
          addCylinder(mesh, [x + side * .62, .05, z + end * .32], [x + side * .62, .52, z + end * .32], .045, color, 7);
        }
      }
      addPart(mesh, [x, .52, z], [1.55, .12, .82], color);
      addPart(mesh, [x - .35, .65, z], [.44, .025, .3], [211, 199, 171]);
      colliders.push({ minX: x - .82, maxX: x + .82, minZ: z - .44, maxZ: z + .44 });
    } else if (furnishing.type === "television") {
      addPart(mesh, [x, .12, z], [1.55, .55, .55], color);
      addPart(mesh, [x, .68, z + .13], [1.18, .88, .22], [46, 46, 43]);
      addPart(mesh, [x, .79, z + .255], [.91, .61, .025], furnishing.screenColor || [63, 82, 91]);
      for (const side of [-1, 1]) {
        addCylinder(mesh, [x + side * .23, 1.15, z + .13], [x + side * .38, 1.42, z + .13], .018, [45, 45, 43], 6);
      }
      colliders.push({ minX: x - .82, maxX: x + .82, minZ: z - .31, maxZ: z + .31 });
    } else if (furnishing.type === "plant") {
      addCylinder(mesh, [x, .03, z], [x, .43, z], .2, color, 10);
      addCylinder(mesh, [x, .43, z], [x, 1.18, z], .035, [74, 91, 53], 7);
      for (const side of [-1, 1]) {
        addSphere(mesh, [x + side * .18, .91, z], [.3, .11, .14], furnishing.leafColor || [58, 105, 65], 7, 10);
        addSphere(mesh, [x, 1.1, z + side * .18], [.14, .3, .12], furnishing.leafColor || [58, 105, 65], 7, 10);
      }
      colliders.push({ minX: x - .28, maxX: x + .28, minZ: z - .28, maxZ: z + .28 });
    } else if (furnishing.type === "dining-set") {
      addPart(mesh, [x, .72, z], [1.4, .14, .95], color);
      for (const side of [-1, 1]) {
        for (const end of [-1, 1]) {
          addCylinder(mesh, [x + side * .53, .08, z + end * .33], [x + side * .53, .7, z + end * .33], .045, color, 7);
        }
        const chairX = x + side * .96;
        const chairColor = furnishing.chairColor || color;
        addPart(mesh, [chairX, .46, z], [.42, .1, .44], chairColor);
        for (const legX of [-1, 1]) {
          for (const legZ of [-1, 1]) {
            addCylinder(mesh, [chairX + legX * .16, .02, z + legZ * .17], [chairX + legX * .16, .41, z + legZ * .17], .022, chairColor, 6);
          }
        }
        addPart(mesh, [chairX + side * .19, .72, z], [.07, .48, .4], chairColor);
      }
      colliders.push({ minX: x - 1.2, maxX: x + 1.2, minZ: z - .62, maxZ: z + .62 });
    } else if (furnishing.type === "kitchen") {
      addPart(mesh, [x, .12, z], [1.55, .82, .58], color);
      addPart(mesh, [x, .94, z], [1.7, .12, .68], [193, 184, 165]);
      addPart(mesh, [x, 1.1, z - .25], [1.52, .75, .24], furnishing.upperColor || interior.trimColor);
      addPart(mesh, [x + .28, .98, z + .08], [.48, .035, .42], [126, 145, 147]);
      colliders.push({ minX: x - .88, maxX: x + .88, minZ: z - .4, maxZ: z + .4 });
    } else if (furnishing.type === "barber-chair") {
      addCylinder(mesh, [x, .04, z], [x, .3, z], .24, furnishing.baseColor || color, 10);
      addCylinder(mesh, [x, .3, z], [x, .58, z], .075, furnishing.baseColor || color, 8);
      addPart(mesh, [x, .64, z], [.72, .18, .72], color);
      addPart(mesh, [x, 1.12, z - .25], [.72, .94, .18], furnishing.backColor || color);
      addPart(mesh, [x, 1.65, z - .25], [.4, .2, .15], furnishing.backColor || color);
      addPart(mesh, [x, .3, z + .54], [.62, .1, .38], furnishing.baseColor || color);
      colliders.push({ minX: x - .48, maxX: x + .48, minZ: z - .62, maxZ: z + .82 });
    } else if (furnishing.type === "record-bin") {
      addPart(mesh, [x, .27, z], [1.62, .5, .82], color);
      addPart(mesh, [x, .54, z], [1.68, .08, .88], furnishing.rimColor || color);
      const sleeves = furnishing.recordColors || [
        [143, 57, 48], [52, 83, 91], [180, 145, 78], [91, 73, 105], [59, 91, 66]
      ];
      for (let index = 0; index < 9; index++) {
        addPart(mesh, [x - .56 + index * .14, .82, z],
          [.055, .5, .56], sleeves[index % sleeves.length]);
      }
      colliders.push({ minX: x - .88, maxX: x + .88, minZ: z - .5, maxZ: z + .5 });
    } else if (furnishing.type === "listening-station") {
      addPart(mesh, [x, .38, z], [1.3, .72, .9], color);
      addPart(mesh, [x, .78, z], [1.42, .1, 1.02], furnishing.topColor || [184, 174, 151]);
      addCylinder(mesh, [x, .84, z], [x, .91, z], .31, furnishing.recordColor || [35, 38, 39], 20);
      addCylinder(mesh, [x, .91, z], [x, .95, z], .045, [198, 185, 143], 10);
      addPart(mesh, [x + .35, .97, z - .26], [.24, .12, .18], furnishing.deckColor || [66, 72, 69]);
      addCylinder(mesh, [x + .33, .99, z - .22], [x + .06, .99, z + .04],
        .018, furnishing.armColor || [193, 184, 160], 6);
      colliders.push({ minX: x - .76, maxX: x + .76, minZ: z - .56, maxZ: z + .56 });
    } else if (furnishing.type === "pharmacy-shelf" || furnishing.type === "grocery-shelf") {
      addPart(mesh, [x, .08, z], [1.55, .16, .58], furnishing.baseColor || color);
      addPart(mesh, [x, .95, z - .24], [1.48, 1.82, .08], furnishing.backColor || color);
      for (const side of [-1, 1]) {
        addPart(mesh, [x + side * .7, .12, z], [.1, 1.86, .58], furnishing.trimColor || color);
      }
      const levels = [.48, 1.02, 1.56];
      const products = furnishing.productColors || [
        [186, 178, 150], [106, 136, 125], [172, 100, 79], [122, 132, 157], [204, 194, 168]
      ];
      for (let level = 0; level < levels.length; level++) {
        addPart(mesh, [x, levels[level], z], [1.45, .07, .54], furnishing.shelfColor || [131, 118, 94]);
        for (let item = 0; item < 5; item++) {
          addPart(mesh, [x - .52 + item * .26, levels[level] + .16, z + .015],
            [.19, .27, .3], products[(item + level) % products.length]);
        }
      }
      colliders.push({ minX: x - .82, maxX: x + .82, minZ: z - .34, maxZ: z + .34 });
    } else if (furnishing.type === "pharmacy-counter" || furnishing.type === "grocery-counter") {
      addPart(mesh, [x, .4, z], [2.4, .8, .86], color);
      addPart(mesh, [x, .86, z], [2.52, .12, .94], furnishing.topColor || [191, 181, 159]);
      addPart(mesh, [x + .66, 1.02, z - .14], [.42, .22, .3], furnishing.registerColor || [66, 72, 69]);
      addPart(mesh, [x + .66, 1.15, z - .14], [.28, .04, .2], furnishing.displayColor || [100, 139, 128]);
      colliders.push({ minX: x - 1.32, maxX: x + 1.32, minZ: z - .54, maxZ: z + .54 });
    } else if (furnishing.type === "produce-crate") {
      addPart(mesh, [x, .12, z], [1.3, .18, .92], furnishing.baseColor || color);
      for (const side of [-1, 1]) {
        addPart(mesh, [x, .32, z + side * .43], [1.3, .2, .08], color);
        addPart(mesh, [x + side * .61, .32, z], [.08, .2, .86], color);
      }
      const fruitColors = furnishing.fruitColors || [[166, 56, 44], [195, 115, 44], [98, 137, 64]];
      for (let row = 0; row < 2; row++) {
        for (let column = 0; column < 4; column++) {
          addSphere(mesh,
            [x - .42 + column * .28, .48 + row * .16, z - .2 + row * .4],
            [.14, .15, .14], fruitColors[(column + row) % fruitColors.length], 7, 9);
        }
      }
      colliders.push({ minX: x - .72, maxX: x + .72, minZ: z - .53, maxZ: z + .53 });
    } else if (furnishing.type === "laundry-machine") {
      addPart(mesh, [x, .04, z], [.94, 1.08, .82], color);
      addPart(mesh, [x, 1.1, z], [.98, .08, .86], furnishing.topColor || [211, 207, 190]);
      addPart(mesh, [x, .95, z + .425], [.78, .24, .035], furnishing.panelColor || [107, 111, 104]);
      addPart(mesh, [x - .19, .96, z + .45], [.22, .1, .025], furnishing.displayColor || [95, 137, 125]);
      addSphere(mesh, [x + .27, .96, z + .46], [.07, .07, .045], furnishing.knobColor || [184, 174, 150], 7, 9);
      addCylinder(mesh, [x, .54, z + .42], [x, .54, z + .49], .34, furnishing.rimColor || [92, 101, 100], 18);
      addCylinder(mesh, [x, .54, z + .49], [x, .54, z + .53], .26, furnishing.glassColor || [48, 65, 69], 18);
      addSphere(mesh, [x - .035, .54, z + .54], [.14, .16, .025], furnishing.loadColor || [142, 131, 109], 8, 10);
      colliders.push({ minX: x - .54, maxX: x + .54, minZ: z - .48, maxZ: z + .55 });
    } else if (furnishing.type === "folding-table") {
      addPart(mesh, [x, .78, z], [2.2, .12, .92], furnishing.topColor || [194, 187, 169]);
      for (const side of [-1, 1]) {
        for (const end of [-1, 1]) {
          addCylinder(mesh, [x + side * .9, .06, z + end * .32],
            [x + side * .9, .72, z + end * .32], .045, furnishing.legColor || color, 7);
        }
      }
      const foldedColors = furnishing.foldedColors || [[221, 216, 198], [173, 190, 185], [183, 151, 129]];
      for (let layer = 0; layer < foldedColors.length; layer++) {
        addPart(mesh, [x - .34, .9 + layer * .13, z - .12],
          [.78, .12, .58], foldedColors[layer]);
      }
      colliders.push({ minX: x - 1.16, maxX: x + 1.16, minZ: z - .52, maxZ: z + .52 });
    } else if (furnishing.type === "mirror-station") {
      addPart(mesh, [x, .4, z + .22], [1.55, .72, .48], color);
      addPart(mesh, [x, .84, z + .22], [1.68, .1, .56], furnishing.shelfColor || interior.trimColor);
      addPart(mesh, [x, 1.72, z], [1.48, 1.42, .12], furnishing.frameColor || interior.trimColor);
      addPart(mesh, [x, 1.72, z + .075], [1.22, 1.16, .035], furnishing.mirrorColor || [117, 145, 148]);
      colliders.push({ minX: x - .86, maxX: x + .86, minZ: z - .28, maxZ: z + .5 });
    } else if (furnishing.type === "booth") {
      addPart(mesh, [x, .28, z], [2.4, .52, .58], color);
      addPart(mesh, [x, .82, z - .22], [2.4, .92, .18], furnishing.backColor || color);
      addPart(mesh, [x, .7, z + .62], [1.55, .12, .72], furnishing.tableColor || [184, 176, 157]);
      colliders.push({ minX: x - 1.3, maxX: x + 1.3, minZ: z - .55, maxZ: z + .98 });
    } else if (furnishing.type === "counter") {
      addPart(mesh, [x, .46, z], [3.4, .9, .72], color);
      addPart(mesh, [x, .96, z], [3.58, .12, .84], furnishing.topColor || [191, 184, 164]);
      addPart(mesh, [x, .72, z + .37], [3.2, .08, .045], furnishing.accentColor || [151, 59, 43]);
      colliders.push({ minX: x - 1.82, maxX: x + 1.82, minZ: z - .46, maxZ: z + .46 });
      for (const offset of [-1.2, 0, 1.2]) {
        addCylinder(mesh, [x + offset, .04, z + .78], [x + offset, .58, z + .78], .075, furnishing.stoolColor || color, 8);
        addSphere(mesh, [x + offset, .62, z + .78], [.25, .08, .25], furnishing.stoolColor || color, 7, 10);
        colliders.push({ minX: x + offset - .28, maxX: x + offset + .28, minZ: z + .48, maxZ: z + 1.08 });
      }
    } else if (furnishing.type === "jukebox") {
      addPart(mesh, [x, .82, z], [.72, 1.55, .52], color);
      addSphere(mesh, [x, 1.55, z], [.36, .34, .27], furnishing.lightColor || [227, 173, 81], 8, 12);
      addPart(mesh, [x, .98, z + .28], [.48, .68, .035], furnishing.screenColor || [71, 106, 113]);
      colliders.push({ minX: x - .42, maxX: x + .42, minZ: z - .34, maxZ: z + .34 });
    } else if (furnishing.type === "arcade-cabinet") {
      const cabinetColor = furnishing.color || [52, 58, 66];
      const screenColor = furnishing.screenColor || [66, 128, 96];
      const marqueeColor = furnishing.marqueeColor || [196, 84, 52];
      addPart(mesh, [x, .04, z], [1.0, 1.2, .7], cabinetColor);
      addPart(mesh, [x, .04, z + .36], [.72, .86, .02], [42, 44, 48]);
      addPart(mesh, [x, 1.24, z - .08], [1.04, .52, .56], [34, 36, 42]);
      addPart(mesh, [x, 1.26, z + .205], [.94, .46, .02], [22, 24, 28]);
      addPart(mesh, [x, 1.31, z + .22], [.8, .32, .02], screenColor);
      addPart(mesh, [x, .92, z + .32], [.94, .14, .34], [66, 58, 50]);
      addPart(mesh, [x - .22, 1.06, z + .44], [.07, .14, .07], [40, 40, 42]);
      addSphere(mesh, [x - .22, 1.26, z + .44], [.06, .06, .06], [188, 60, 48], 6, 8);
      addPart(mesh, [x + .2, 1.06, z + .44], [.1, .05, .1], [52, 92, 104]);
      addPart(mesh, [x, 1.76, z - .08], [1.04, .26, .5], marqueeColor);
      addPart(mesh, [x, 1.79, z + .18], [.86, .16, .015], [244, 224, 170]);
      addPart(mesh, [x, .6, z + .355], [.28, .3, .02], [40, 42, 44]);
      colliders.push({ minX: x - .56, maxX: x + .56, minZ: z - .42, maxZ: z + .42 });
    } else if (furnishing.type === "menu-board") {
      addPart(mesh, [x, 1.95, z], [1.65, 1.05, .1], color);
      for (let row = 0; row < 4; row++) {
        addPart(mesh, [x, 2.76 - row * .2, z + .06], [.95, .035, .025], furnishing.textColor || [220, 207, 165]);
      }
    } else if (furnishing.type === "theater-screen") {
      const frameColor = furnishing.frameColor || [124, 92, 54];
      const curtainColor = furnishing.curtainColor || [122, 40, 42];
      const screenColor = furnishing.screenColor || [235, 214, 152];
      const stageColor = furnishing.stageColor || color;
      addPart(mesh, [x, .16, z + .2], [5.8, .32, 1.1], stageColor);
      addPart(mesh, [x, 1.65, z - .15], [4.9, 2.55, .14], frameColor);
      addPart(mesh, [x, 1.68, z - .06], [4.4, 2.15, .04], screenColor);
      for (const side of [-1, 1]) {
        addPart(mesh, [x + side * 2.55, 1.65, z + .06], [.45, 2.65, .28], curtainColor);
      }
      addPart(mesh, [x, 2.95, z + .08], [5.5, .28, .32], curtainColor);
      colliders.push({ minX: x - 2.95, maxX: x + 2.95, minZ: z - .45, maxZ: z + .8 });
    } else if (furnishing.type === "theater-seat") {
      const seatColor = furnishing.seatColor || [134, 48, 46];
      const frameColor = furnishing.frameColor || color;
      addPart(mesh, [x, .24, z], [1.75, .42, .56], frameColor);
      addPart(mesh, [x, .46, z], [1.68, .12, .52], seatColor);
      addPart(mesh, [x, .78, z + .22], [1.68, .58, .14], seatColor);
      for (const offset of [-.84, 0, .84]) {
        addPart(mesh, [x + offset, .56, z], [.08, .22, .48], frameColor);
      }
      colliders.push({ minX: x - .94, maxX: x + .94, minZ: z - .36, maxZ: z + .36 });
    }
  }

  const packed = packGeometry(mesh.vertices, mesh.colors, mesh.normals);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STATIC_DRAW);
  return {
    buffer,
    vertexCount: mesh.vertices.length / 3,
    colliders,
    labels: [],
    movementBounds: {
      minX: -halfWidth + wallThickness,
      maxX: halfWidth - wallThickness,
      minZ: -halfDepth + wallThickness,
      maxZ: halfDepth - wallThickness
    },
    spawn: interior.spawn,
    exitPlaneZ: interior.exitPlaneZ
  };
}
