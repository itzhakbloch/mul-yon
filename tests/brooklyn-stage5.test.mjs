import assert from "node:assert/strict";
import test from "node:test";

import * as THREE from "../public/vendor/three/build/three.module.js";
import { buildInteriorGroup } from "../public/src/three/brooklyn-architecture.js";
import { buildBauhausFacade, pickBauhausBuilding } from "../public/src/three/brooklyn-bauhaus.js";
import { buildAvenueBend } from "../public/src/three/brooklyn-avenue-bend.js";
import { LAUNCHPAD_BOARDING } from "../public/src/three/brooklyn-entries.js";
import { disposeSceneResources } from "../public/src/three/disposal.js";

const HOME = Object.freeze({
  id: "test-home",
  name: "Test Home",
  buildingId: "test-building",
  doorwayWidth: 1.45,
  interior: Object.freeze({
    size: [8, 3.2, 11],
    spawn: [0, 1.65, 3.75],
    exitPlaneZ: 4.85,
    partitionZ: -0.05,
    partitionOpeningWidth: 1.9,
    floorColor: [92, 63, 47],
    wallColor: [188, 168, 141],
    trimColor: [103, 73, 54],
    ceilingColor: [210, 199, 177],
    lampColor: [239, 211, 148],
    furnishings: []
  })
});

const WOOD_TEX = Object.freeze({ map: null, bumpMap: null, roughnessMap: null });

test("interior street-facing wall has real door and window apertures with tinted glass", () => {
  const group = buildInteriorGroup({ THREE, home: HOME, woodTex: WOOD_TEX, disposables: [] });
  const halfD = 5.5;
  const wallBoxes = [];
  const glassPanels = [];
  group.traverse(object => {
    if (!object.isMesh) return;
    const params = object.geometry?.parameters;
    if (!params) return;
    if (object.geometry.type === "BoxGeometry" && Math.abs(params.depth - 0.2) < 1e-6 && Math.abs(object.position.z - halfD) < 1e-6) {
      wallBoxes.push({
        x0: object.position.x - params.width / 2,
        x1: object.position.x + params.width / 2,
        y0: object.position.y - params.height / 2,
        y1: object.position.y + params.height / 2
      });
    }
    if (object.geometry.type === "PlaneGeometry" && object.material?.transparent && object.material.depthWrite === false) {
      glassPanels.push(object.material);
    }
  });
  assert.ok(wallBoxes.length >= 6, `expected segmented wall, got ${wallBoxes.length} segments`);
  const covers = (x, y) => wallBoxes.some(box => x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1);
  assert.equal(covers(0, 1.0), false, "doorway is an open aperture");
  assert.equal(covers(-2.35, 1.6), false, "left window is open");
  assert.equal(covers(2.35, 1.6), false, "right window is open");
  assert.equal(covers(0, 2.8), true, "wall remains above the door");
  assert.equal(covers(-3.9, 1.6), true, "solid pier remains at the edge");

  assert.equal(glassPanels.length, 2, "two tinted window panes");
  for (const material of glassPanels) {
    assert.ok(material.opacity >= 0.18 && material.opacity <= 0.22, `glass opacity ${material.opacity}`);
    assert.equal(material.depthWrite, false);
  }
});

test("Bauhaus facade keeps the declared footprint while replacing the brick look", () => {
  const data = {
    buildings: [
      { id: "home-store", type: "store", side: "left", position: [-9.5, 17], size: [6, 12, 10], trim: [206, 176, 138] },
      { id: "bauhaus-store", type: "store", side: "right", position: [9.5, 5], size: [6, 11, 10], trim: [220, 210, 190] }
    ]
  };
  const picked = pickBauhausBuilding(data, [{ buildingId: "home-store" }]);
  assert.equal(picked.id, "bauhaus-store");
  // Deterministic and stable across calls.
  assert.equal(pickBauhausBuilding(data, [{ buildingId: "home-store" }]).id, "bauhaus-store");

  const parent = new THREE.Group();
  const disposables = [];
  const result = buildBauhausFacade({ THREE, parent, building: picked, doorZ: 7, disposables });
  assert.equal(result.buildingId, "bauhaus-store");
  const mass = parent.getObjectByName("bauhaus-mass-bauhaus-store");
  assert.ok(mass, "Bauhaus mass exists");
  assert.deepEqual(mass.position.toArray(), [9.5, 5.5, 5]);
  assert.deepEqual([mass.geometry.parameters.width, mass.geometry.parameters.height, mass.geometry.parameters.depth], [6, 11, 10]);

  // Ribbon windows, mullions, balconies, and the entrance canopy are all present.
  let ribbons = 0;
  let balconies = 0;
  parent.traverse(object => {
    if (!object.isMesh) return;
    if (object.geometry.type === "BoxGeometry" && Math.abs(object.geometry.parameters.height - 0.92) < 1e-6) ribbons += 1;
    if (object.geometry.type === "TorusGeometry") balconies += 1;
  });
  assert.ok(ribbons >= 2, "horizontal ribbon windows per upper floor");
  assert.equal(balconies, 2, "rounded corner balconies");

  const geometries = new Set();
  parent.traverse(object => { if (object.geometry) geometries.add(object.geometry); });
  disposeSceneResources(parent, disposables);
  assert.equal(parent.children.length, 0, "Bauhaus facade disposes cleanly");
  assert.ok(geometries.size > 0);
});

test("curved avenue bend is finite, visibly curves, clears the launchpad, and disposes", () => {
  const parent = new THREE.Group();
  const disposables = [];
  const street = { centerZ: -9, length: 76, width: 11, asphalt: [40, 40, 39], sidewalk: [112, 103, 91], curb: [177, 166, 145], laneMarking: [198, 169, 91] };
  const bend = buildAvenueBend({ THREE, parent, street, unitBoxGeo: new THREE.BoxGeometry(1, 1, 1), disposables });
  const streetEndZ = street.centerZ + street.length * 0.5;

  const points = bend.curve.getPoints(24);
  for (const point of points) {
    assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z), "finite curve point");
  }
  assert.ok(bend.length > 20, `bend length ${bend.length}`);
  assert.ok(Math.abs(points[0].z - (streetEndZ - 1.5)) < 0.01, "bend starts at the street end");
  const start = bend.curve.getTangentAt(0);
  const end = bend.curve.getTangentAt(1);
  const turn = Math.acos(Math.max(-1, Math.min(1, start.dot(end))));
  assert.ok((turn * 180) / Math.PI > 60, `visible turn ${(turn * 180) / Math.PI}`);
  assert.ok(points[points.length - 1].x < -10, "avenue sweeps away from the street axis");

  // Never intersects the launchpad plaza.
  for (const point of points) {
    const distance = Math.hypot(point.x - LAUNCHPAD_BOARDING.position[0], point.z - LAUNCHPAD_BOARDING.position[1]);
    assert.ok(distance > 5, `bend clears the launchpad (${distance})`);
  }

  let ribbons = 0;
  parent.traverse(object => { if (object.name === "avenue-bend-ribbon") ribbons += 1; });
  assert.equal(ribbons, 7, "asphalt, two curbs, two sidewalks, and double yellow");
  assert.ok(bend.buildingCount >= 6);
  assert.ok(bend.lampCount >= 3);

  disposeSceneResources(parent, disposables);
  assert.equal(parent.children.length, 0, "bend disposes cleanly");
});
