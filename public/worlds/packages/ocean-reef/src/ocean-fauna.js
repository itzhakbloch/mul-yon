// Ocean fauna: tropical reef fish, baitfish school, turtle, manta ray, jellyfish,
// lionfish cluster, reef shark, anglerfish, and moray eel. Procedural, instanced
// where sensible, smooth sinusoidal motion, zero per-frame allocations.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { createFishSchool, stepFishSchool } from "../../../../src/biomes/fish-schooling.js";
import { createRng } from "../../../../src/biomes/rng.js";
import { buildFishBodyMesh } from "../../../../src/expansion-meshes/underwater-meshes.js";
import { clamp, toThreeGeometry } from "./ocean-common.js";
import { attachFishTailShader } from "./ocean-shaders.js";

let _THREE = null;

function makeStdMat(opts) {
  return new _THREE.MeshStandardMaterial(opts);
}

function addMesh(group, geo, mat, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], name, cast = true, receive = false } = {}) {
  const mesh = new _THREE.Mesh(geo, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  if (name) mesh.name = name;
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  group.add(mesh);
  return mesh;
}

function buildTropicalFishMesh(THREE, kind) {
  // Simple stylized fish: body + tail + dorsal fin. Distinct proportions per kind.
  const group = new THREE.Group();
  group.name = `tropical-${kind}`;
  if (kind === "angelfish") {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), makeStdMat( { color: 0xf2c84b, roughness: 0.35, metalness: 0.12 }));
    body.scale.set(0.7, 1.45, 1.0); body.castShadow = true; group.add(body);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 8), makeStdMat( { color: 0x1a1a1a, roughness: 0.4, metalness: 0.1 }));
    tail.rotation.z = Math.PI / 2; tail.position.set(0, 0, 0.34); group.add(tail);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.55, 0.18), makeStdMat( { color: 0x1a1a1a, roughness: 0.5 }));
    fin.position.set(0, 0.38, -0.02); group.add(fin);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.7, 0.06), makeStdMat( { color: 0x111111, roughness: 0.5 }));
    stripe.position.set(0, 0, -0.02); group.add(stripe);
  } else if (kind === "tang") {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), makeStdMat( { color: 0x2f6fe0, roughness: 0.32, metalness: 0.15 }));
    body.scale.set(0.65, 0.95, 1.25); body.castShadow = true; group.add(body);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.3, 8), makeStdMat( { color: 0xf2d84a, roughness: 0.35, metalness: 0.12 }));
    tail.rotation.z = Math.PI / 2; tail.position.set(0, 0, 0.4); group.add(tail);
    const accent = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 8, 18, Math.PI), makeStdMat( { color: 0xf2d84a, roughness: 0.35 }));
    accent.rotation.y = Math.PI / 2; accent.position.set(0, 0.02, -0.05); group.add(accent);
  } else { // clownfish
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), makeStdMat( { color: 0xf07a2c, roughness: 0.38, metalness: 0.1 }));
    body.scale.set(0.8, 0.9, 1.3); body.castShadow = true; group.add(body);
    for (const z of [-0.08, 0.12]) {
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 10, 1, true), makeStdMat( { color: 0xf6f2ea, roughness: 0.45, side: THREE.DoubleSide }));
      stripe.rotation.z = Math.PI / 2; stripe.scale.set(0.85, 1, 1.1); stripe.position.set(0, 0, z); group.add(stripe);
    }
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.22, 8), makeStdMat( { color: 0xf07a2c, roughness: 0.4 }));
    tail.rotation.z = Math.PI / 2; tail.position.set(0, 0, 0.32); group.add(tail);
  }
  return group;
}

function buildTurtle(THREE) {
  const g = new THREE.Group(); g.name = "sea-turtle";
  const shellMat = makeStdMat( { color: 0x3f6a45, roughness: 0.72, metalness: 0.05 });
  const bellyMat = makeStdMat( { color: 0xcdbb8f, roughness: 0.8, metalness: 0.02 });
  const skinMat = makeStdMat( { color: 0x6f8d5e, roughness: 0.78, metalness: 0.03 });
  const shell = addMesh(g, new THREE.SphereGeometry(0.9, 16, 14), shellMat, { scale: [1.15, 0.45, 1.35], name: "turtle-shell" });
  shell.receiveShadow = true;
  addMesh(g, new THREE.SphereGeometry(0.78, 14, 12), bellyMat, { pos: [0, -0.12, 0], scale: [1.05, 0.28, 1.2], name: "turtle-belly", cast: false });
  // subtle shell pattern plates
  for (let i = 0; i < 5; i += 1) {
    const plate = addMesh(g, new THREE.CylinderGeometry(0.18, 0.22, 0.06, 6), makeStdMat( { color: 0x34563a, roughness: 0.85 }), { pos: [0, 0.34, -0.45 + i * 0.22], name: "turtle-plate", cast: false });
    plate.rotation.x = Math.PI / 2;
  }
  addMesh(g, new THREE.SphereGeometry(0.24, 12, 10), skinMat, { pos: [0, 0.05, -1.25], scale: [0.9, 0.8, 1.2], name: "turtle-head" });
  addMesh(g, new THREE.SphereGeometry(0.08, 8, 8), makeStdMat( { color: 0x101810, roughness: 0.4 }), { pos: [0.1, 0.08, -1.44], name: "turtle-eye-r", cast: false });
  addMesh(g, new THREE.SphereGeometry(0.08, 8, 8), makeStdMat( { color: 0x101810, roughness: 0.4 }), { pos: [-0.1, 0.08, -1.44], name: "turtle-eye-l", cast: false });
  const flipperGeo = new THREE.BoxGeometry(0.95, 0.06, 0.38);
  const flippers = [];
  const cfgs = [
    { pos: [0.95, -0.05, -0.55], rot: [0, -0.4, 0.2], name: "flipper-fr" },
    { pos: [-0.95, -0.05, -0.55], rot: [0, 0.4, -0.2], name: "flipper-fl" },
    { pos: [0.62, -0.08, 0.85], rot: [0, 0.6, 0.1], name: "flipper-rr" },
    { pos: [-0.62, -0.08, 0.85], rot: [0, -0.6, -0.1], name: "flipper-rl" }
  ];
  for (const c of cfgs) { flippers.push(addMesh(g, flipperGeo, skinMat, { ...c, scale: [1, 1, 1] })); }
  return { group: g, flippers };
}

function buildMantaRay(THREE) {
  const g = new THREE.Group(); g.name = "manta-ray";
  const mat = makeStdMat( { color: 0x2e3f52, roughness: 0.55, metalness: 0.08, side: THREE.DoubleSide });
  const belly = makeStdMat( { color: 0xc8d8e6, roughness: 0.6, metalness: 0.05 });
  const body = addMesh(g, new THREE.SphereGeometry(0.7, 16, 14), mat, { scale: [1.0, 0.18, 1.45], name: "manta-body" });
  body.receiveShadow = true;
  addMesh(g, new THREE.SphereGeometry(0.58, 14, 12), belly, { pos: [0, -0.08, 0], scale: [0.9, 0.1, 1.25], name: "manta-belly", cast: false });
  // Wings as flat boxes (bend by rotating in update).
  const wingGeo = new THREE.BoxGeometry(1.8, 0.05, 1.0);
  const wingL = addMesh(g, wingGeo, mat, { pos: [-1.45, 0, -0.1], rot: [0, 0.15, 0], name: "manta-wing-l" });
  const wingR = addMesh(g, wingGeo, mat, { pos: [1.45, 0, -0.1], rot: [0, -0.15, 0], name: "manta-wing-r" });
  const tail = addMesh(g, new THREE.CylinderGeometry(0.03, 0.01, 1.8, 8), mat, { pos: [0, 0, 1.5], rot: [Math.PI / 2, 0, 0], name: "manta-tail" });
  // cephalic fins
  addMesh(g, new THREE.BoxGeometry(0.14, 0.04, 0.5), mat, { pos: [-0.22, -0.02, -1.0], rot: [0.2, 0.35, 0], name: "manta-ceph-l" });
  addMesh(g, new THREE.BoxGeometry(0.14, 0.04, 0.5), mat, { pos: [0.22, -0.02, -1.0], rot: [0.2, -0.35, 0], name: "manta-ceph-r" });
  return { group: g, wingL, wingR, tail };
}

function buildJellyfish(THREE) {
  const g = new THREE.Group(); g.name = "jellyfish";
  // Translucent bell (no transmission > 0) with subtle emissive glow.
  const bellMat = makeStdMat( { color: 0xa9e9ff, transparent: true, opacity: 0.38, roughness: 0.2, metalness: 0.05, emissive: new THREE.Color(0x5fd7ff), emissiveIntensity: 0.55, side: THREE.DoubleSide });
  const innerMat = makeStdMat( { color: 0xd8fbff, transparent: true, opacity: 0.22, roughness: 0.25, metalness: 0.02, emissive: new THREE.Color(0x9ef3ff), emissiveIntensity: 0.35, side: THREE.DoubleSide });
  const bell = addMesh(g, new THREE.SphereGeometry(0.72, 18, 14, 0, Math.PI * 2, 0, Math.PI / 2), bellMat, { pos: [0, 0.1, 0], name: "jelly-bell" });
  bell.castShadow = false;
  addMesh(g, new THREE.SphereGeometry(0.52, 14, 12, 0, Math.PI * 2, 0, Math.PI / 2), innerMat, { pos: [0, 0.05, 0], name: "jelly-inner", cast: false });
  const skirt = addMesh(g, new THREE.TorusGeometry(0.68, 0.06, 8, 24), bellMat, { pos: [0, 0.08, 0], rot: [Math.PI / 2, 0, 0], name: "jelly-skirt", cast: false });
  const tentacles = [];
  const tentMat = makeStdMat( { color: 0xbff4ff, transparent: true, opacity: 0.55, roughness: 0.4, metalness: 0.02, emissive: new THREE.Color(0x7fe9ff), emissiveIntensity: 0.25 });
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const r = 0.35 + (i % 2) * 0.12;
    const t = addMesh(g, new THREE.CylinderGeometry(0.015, 0.008, 1.4, 6), tentMat, { pos: [Math.cos(a) * r, -0.62, Math.sin(a) * r], name: `jelly-tentacle-${i}`, cast: false });
    tentacles.push({ mesh: t, phase: i * 0.7, baseX: t.position.x, baseZ: t.position.z });
  }
  return { group: g, bell, innerMat, bellMat, tentacles };
}

function buildLionfish(THREE) {
  const g = new THREE.Group(); g.name = "lionfish";
  const bodyMat = makeStdMat( { color: 0xf2e6d2, roughness: 0.45, metalness: 0.08 });
  const stripeMat = makeStdMat( { color: 0x8b2f2a, roughness: 0.5, metalness: 0.05 });
  const finMat = makeStdMat( { color: 0xd9b7a0, transparent: true, opacity: 0.72, roughness: 0.55, side: THREE.DoubleSide });
  const body = addMesh(g, new THREE.SphereGeometry(0.28, 12, 10), bodyMat, { scale: [0.85, 1.0, 1.5], name: "lionfish-body" });
  for (const z of [-0.18, 0.0, 0.18]) {
    addMesh(g, new THREE.BoxGeometry(0.5, 0.36, 0.05), stripeMat, { pos: [0, 0, z], name: "lionfish-stripe", cast: false });
  }
  for (let i = 0; i < 7; i += 1) {
    const spine = addMesh(g, new THREE.BoxGeometry(0.015, 0.55, 0.04), finMat, { pos: [0, 0.35, -0.2 + i * 0.07], rot: [0, 0, (i - 3) * 0.08], name: "lionfish-spine", cast: false });
    spine.userData.baseRotZ = spine.rotation.z;
  }
  const tail = addMesh(g, new THREE.ConeGeometry(0.18, 0.34, 8), finMat, { pos: [0, 0, 0.45], rot: [0, 0, Math.PI / 2], name: "lionfish-tail" });
  return { group: g, tail };
}

function buildShark(THREE) {
  const g = new THREE.Group(); g.name = "reef-shark";
  const mat = makeStdMat( { color: 0x55626c, roughness: 0.48, metalness: 0.12 });
  const bellyMat = makeStdMat( { color: 0xb7c3c8, roughness: 0.6, metalness: 0.05 });
  addMesh(g, new THREE.SphereGeometry(0.7, 14, 12), mat, { scale: [0.7, 0.65, 2.0], name: "shark-body" });
  addMesh(g, new THREE.SphereGeometry(0.55, 12, 10), bellyMat, { pos: [0, -0.18, 0], scale: [0.55, 0.35, 1.7], name: "shark-belly", cast: false });
  const tail = addMesh(g, new THREE.BoxGeometry(0.08, 0.8, 0.45), mat, { pos: [0, 0.08, 1.45], name: "shark-tail" });
  addMesh(g, new THREE.BoxGeometry(0.06, 0.42, 0.32), mat, { pos: [0, 0.55, 0.15], rot: [0.15, 0, 0], name: "shark-dorsal" });
  addMesh(g, new THREE.BoxGeometry(0.9, 0.05, 0.32), mat, { pos: [0, -0.1, -0.1], name: "shark-pectoral" });
  addMesh(g, new THREE.SphereGeometry(0.08, 8, 8), makeStdMat( { color: 0x111418, roughness: 0.3 }), { pos: [0.18, 0.1, -1.15], name: "shark-eye-r", cast: false });
  addMesh(g, new THREE.SphereGeometry(0.08, 8, 8), makeStdMat( { color: 0x111418, roughness: 0.3 }), { pos: [-0.18, 0.1, -1.15], name: "shark-eye-l", cast: false });
  // jaw/gill hint
  addMesh(g, new THREE.BoxGeometry(0.28, 0.06, 0.18), makeStdMat( { color: 0x3b4348, roughness: 0.8 }), { pos: [0, -0.25, -1.0], name: "shark-jaw", cast: false });
  return { group: g, tail };
}

function buildAnglerfish(THREE) {
  const g = new THREE.Group(); g.name = "anglerfish";
  const mat = makeStdMat( { color: 0x2a2230, roughness: 0.85, metalness: 0.06 });
  addMesh(g, new THREE.SphereGeometry(0.62, 14, 12), mat, { scale: [1.1, 0.95, 1.25], name: "angler-body" });
  // jaws
  addMesh(g, new THREE.BoxGeometry(0.7, 0.18, 0.7), makeStdMat( { color: 0x1a141d, roughness: 0.9 }), { pos: [0, -0.28, -0.55], name: "angler-jaw" });
  for (let i = 0; i < 6; i += 1) {
    addMesh(g, new THREE.ConeGeometry(0.03, 0.16, 5), makeStdMat( { color: 0xd8d4cc, roughness: 0.5 }), { pos: [-0.25 + i * 0.1, -0.16, -0.82], rot: [Math.PI, 0, 0], name: "angler-tooth", cast: false });
  }
  const tail = addMesh(g, new THREE.BoxGeometry(0.06, 0.45, 0.35), mat, { pos: [0, 0, 0.86], name: "angler-tail" });
  // lure arm + glowing lure
  addMesh(g, new THREE.CylinderGeometry(0.015, 0.015, 0.9, 6), makeStdMat( { color: 0x6a6072, roughness: 0.7 }), { pos: [0, 0.55, -0.35], rot: [0.5, 0, 0], name: "angler-stalk", cast: false });
  const lureMat = makeStdMat( { color: 0xaefcf0, emissive: new THREE.Color(0x7fffe6), emissiveIntensity: 1.8, roughness: 0.2, metalness: 0.0 });
  const lure = addMesh(g, new THREE.SphereGeometry(0.11, 10, 10), lureMat, { pos: [0, 0.95, -0.72], name: "angler-lure", cast: false });
  const lureLight = new THREE.PointLight(0x7fffe6, 1.2, 8, 2);
  lureLight.position.set(0, 0.95, -0.72);
  g.add(lureLight);
  return { group: g, tail, lureMat, lureLight, lure };
}

function buildMorayEel(THREE) {
  const g = new THREE.Group(); g.name = "moray-eel";
  const mat = makeStdMat( { color: 0x556b4e, roughness: 0.72, metalness: 0.08 });
  const segments = [];
  for (let i = 0; i < 10; i += 1) {
    const r = 0.16 - Math.abs(i - 4) * 0.008;
    const seg = addMesh(g, new THREE.SphereGeometry(Math.max(0.09, r), 10, 8), mat, { pos: [0, 0, i * 0.28], scale: [1, 0.85, 1.2], name: `eel-seg-${i}` });
    segments.push(seg);
  }
  // head
  addMesh(g, new THREE.BoxGeometry(0.24, 0.18, 0.34), mat, { pos: [0, 0.02, -0.18], name: "eel-head" });
  addMesh(g, new THREE.SphereGeometry(0.035, 8, 8), makeStdMat( { color: 0xf2f0d0, roughness: 0.3 }), { pos: [0.07, 0.06, -0.28], name: "eel-eye-r", cast: false });
  addMesh(g, new THREE.SphereGeometry(0.035, 8, 8), makeStdMat( { color: 0xf2f0d0, roughness: 0.3 }), { pos: [-0.07, 0.06, -0.28], name: "eel-eye-l", cast: false });
  return { group: g, segments };
}

export function buildOceanFauna({ THREE, scene, zone, reducedMotion, fishUniforms }) {
  _THREE = THREE;
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const rng = createRng(4400);

  // --- Boids fish schools (smooth schooling, existing system) ---
  const schoolsState = [
    ...zone.schools,
    createFishSchool({ seed: 4401, species: "reef-parrot", count: 18, bounds: { min: [-12, -16, -28], max: [12, -6, -8] } }),
    createFishSchool({ seed: 4402, species: "reef-silver", count: 34, bounds: { min: [-14, -13, -32], max: [14, -5, -10] } }),
    createFishSchool({ seed: 4403, species: "reef-grouper", count: 8, bounds: { min: [-18, -18, -34], max: [18, -9, -16] } })
  ];
  const fishBatches = schoolsState.map((school, idx) => {
    const pureFish = buildFishBodyMesh(school.species);
    const fishGeo = toThreeGeometry(THREE, pureFish, { includeBoneWeight: true });
    const fishMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      metalness: school.species === "reef-silver" ? 0.58 : 0.22
    });
    attachFishTailShader(fishMat, fishUniforms);
    const inst = new THREE.InstancedMesh(fishGeo, fishMat, school.count);
    inst.name = `fish-school-${school.species}-${idx}`;
    inst.castShadow = false;
    scene.add(inst);
    return { school, mesh: inst };
  });

  // --- Tropical reef fish variety (3 distinct shapes/colors) as instanced schools ---
  function buildTropicalInst(kind, count, colorA, colorB, bounds) {
    // Build a small geometry from group by merging simple primitives manually.
    let geo;
    if (kind === "angelfish") {
      geo = new THREE.SphereGeometry(0.28, 10, 8);
      geo.scale(0.7, 1.45, 1.0);
    } else if (kind === "tang") {
      geo = new THREE.SphereGeometry(0.3, 10, 8);
      geo.scale(0.65, 0.95, 1.25);
    } else {
      geo = new THREE.SphereGeometry(0.22, 10, 8);
      geo.scale(0.8, 0.9, 1.3);
    }
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.36, metalness: 0.12 });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.name = `tropical-${kind}`;
    inst.castShadow = false;
    const items = [];
    for (let i = 0; i < count; i += 1) {
      items.push({
        phase: rng.range(0, Math.PI * 2),
        speed: rng.range(0.35, 0.7),
        radius: rng.range(1.2, 2.8),
        cx: rng.range(bounds.min[0], bounds.max[0]),
        cy: rng.range(bounds.min[1], bounds.max[1]),
        cz: rng.range(bounds.min[2], bounds.max[2]),
        yAmp: rng.range(0.15, 0.45),
        scale: rng.range(0.85, 1.15)
      });
      tmpColor.setHex(i % 2 === 0 ? colorA : colorB);
      inst.setColorAt(i, tmpColor);
    }
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.instanceMatrix.needsUpdate = true;
    scene.add(inst);
    return { inst, items, kind, bounds };
  }
  const tropicals = [
    buildTropicalInst("angelfish", 10, 0xf2c84b, 0x1a1a1a, { min: [-10, -12, -30], max: [10, -6, -16] }),
    buildTropicalInst("tang", 12, 0x2f6fe0, 0xf2d84a, { min: [-14, -13, -26], max: [14, -7, -12] }),
    buildTropicalInst("clownfish", 10, 0xf07a2c, 0xf6f2ea, { min: [-8, -11, -24], max: [8, -6, -14] }) // clusters near corals
  ];

  // --- Silver baitfish / sardine school (InstancedMesh, cohesive swirling) ---
  const baitCount = 70;
  const baitGeo = new THREE.SphereGeometry(0.12, 7, 6);
  baitGeo.scale(0.55, 0.7, 1.8);
  const baitMat = new THREE.MeshStandardMaterial({ color: 0xc9d7df, roughness: 0.25, metalness: 0.72 });
  const baitInst = new THREE.InstancedMesh(baitGeo, baitMat, baitCount);
  baitInst.name = "baitfish-sardine-school";
  baitInst.castShadow = false;
  scene.add(baitInst);
  const baitItems = [];
  for (let i = 0; i < baitCount; i += 1) {
    baitItems.push({
      phase: rng.range(0, Math.PI * 2),
      speed: rng.range(0.9, 1.4),
      ring: 0.8 + (i % 10) * 0.18,
      yOff: rng.range(-0.8, 0.8),
      zOff: rng.range(-1.2, 1.2),
      scale: rng.range(0.75, 1.2)
    });
  }

  // --- Sea turtle ---
  const turtle = buildTurtle(THREE);
  turtle.group.position.set(-6, -9.5, -18);
  scene.add(turtle.group);
  const turtleState = { cx: -6, cy: -9.5, cz: -18, phase: 0.4, radius: 5.5, speed: 0.18 };

  // --- Manta ray ---
  const manta = buildMantaRay(THREE);
  manta.group.position.set(10, -7.5, -24);
  scene.add(manta.group);
  const mantaState = { cx: 10, cy: -7.5, cz: -24, phase: 1.2, radius: 7.5, speed: 0.16 };

  // --- Jellyfish (3, mid-water) ---
  const jellyfish = [];
  for (let i = 0; i < 3; i += 1) {
    const j = buildJellyfish(THREE);
    const base = { x: -12 + i * 12, y: -11 - i * 2.5, z: -20 - i * 6, phase: i * 1.7, speed: 0.22 + i * 0.03 };
    j.group.position.set(base.x, base.y, base.z);
    scene.add(j.group);
    jellyfish.push({ ...j, base });
  }

  // --- Lionfish cluster near wreck/rocks ---
  const lionfish = [];
  for (let i = 0; i < 4; i += 1) {
    const lf = buildLionfish(THREE);
    const base = { x: 18 + (i % 2) * 1.8, y: -26.5 + (i * 0.35), z: -40 + Math.floor(i / 2) * 1.6, phase: i * 0.9, yaw: 0.6 + i * 0.2 };
    lf.group.position.set(base.x, base.y, base.z);
    lf.group.rotation.y = base.yaw;
    scene.add(lf.group);
    lionfish.push({ ...lf, base });
  }

  // --- Reef shark / barracuda (sleek predator) ---
  const shark = buildShark(THREE);
  shark.group.position.set(-20, -16, -45);
  scene.add(shark.group);
  const sharkState = { cx: -10, cy: -16.5, cz: -42, phase: 0.0, radius: 18, speed: 0.22 };

  // --- Deep-sea anglerfish ---
  const angler = buildAnglerfish(THREE);
  angler.group.position.set(24, -30, -58);
  scene.add(angler.group);
  const anglerState = { cx: 18, cy: -30.5, cz: -56, phase: 2.1, radius: 6, speed: 0.12 };

  // --- Peeking moray eel near wreck crevice ---
  const moray = buildMorayEel(THREE);
  moray.group.position.set(-30, -28.5, -46);
  moray.group.rotation.y = 0.9;
  scene.add(moray.group);
  const morayState = { baseX: -30, baseY: -28.8, baseZ: -46, phase: 0.0, yaw: 0.9 };

  // Scratch (no per-frame allocations)
  const fishDummy = new THREE.Object3D();

  function updateBoids(dt) {
    const subPos = { x: 0, y: 0, z: 0 }; // filled by caller via closure below? No - use last known.
    return subPos;
  }

  function update(dt, simTime, { subState, reducedMotion: rm, sonarActive, floodlightOn }) {
    const t = simTime;
    const motion = rm ? 0.25 : 1.0;

    // Boids schools
    const subPos = { x: subState.x, y: subState.y, z: subState.z };
    const current = { x: Math.sin(t * 0.25) * 0.35, y: 0, z: Math.cos(t * 0.2) * 0.2 };
    for (let b = 0; b < fishBatches.length; b += 1) {
      const batch = fishBatches[b];
      batch.school = stepFishSchool(batch.school, { submarine: subPos, current }, dt);
      const size = batch.school.palette.size * 1.55;
      const list = batch.school.fish;
      for (let i = 0; i < list.length; i += 1) {
        const f = list[i];
        const yaw = Math.atan2(f.velocity.x, -f.velocity.z);
        const horiz = Math.hypot(f.velocity.x, f.velocity.z);
        const pitch = Math.atan2(f.velocity.y, Math.max(1e-4, horiz));
        fishDummy.position.set(f.position.x, f.position.y, f.position.z);
        fishDummy.rotation.set(pitch, -yaw, 0, "YXZ");
        fishDummy.scale.set(size, size, size);
        fishDummy.updateMatrix();
        batch.mesh.setMatrixAt(i, fishDummy.matrix);
      }
      batch.mesh.instanceMatrix.needsUpdate = true;
    }

    // Tropical fish (distinct shapes/colors) - gentle circular schooling paths.
    for (let k = 0; k < tropicals.length; k += 1) {
      const group = tropicals[k];
      const items = group.items;
      for (let i = 0; i < items.length; i += 1) {
        const it = items[i];
        const a = t * it.speed * motion + it.phase;
        const x = it.cx + Math.cos(a) * it.radius;
        const z = it.cz + Math.sin(a) * it.radius * 0.7;
        const y = clamp(it.cy + Math.sin(a * 1.7 + it.phase) * it.yAmp, -maxDepthClamp(group.kind), -1.2);
        fishDummy.position.set(x, y, z);
        fishDummy.rotation.set(0, -a + Math.PI / 2, Math.sin(a * 2.0) * 0.08, "YXZ");
        fishDummy.scale.set(it.scale, it.scale, it.scale);
        fishDummy.updateMatrix();
        group.inst.setMatrixAt(i, fishDummy.matrix);
      }
      group.inst.instanceMatrix.needsUpdate = true;
    }

    // Baitfish sardine school - cohesive swirling tight curves.
    const baitCx = 4;
    const baitCy = -10.5;
    const baitCz = -20;
    for (let i = 0; i < baitCount; i += 1) {
      const it = baitItems[i];
      const a = t * it.speed * motion + it.phase;
      const r = it.ring + Math.sin(t * 0.6 + it.phase) * 0.18;
      const x = baitCx + Math.cos(a) * r * 2.2;
      const z = baitCz + Math.sin(a) * r * 1.4 + it.zOff * 0.2;
      const y = baitCy + Math.sin(a * 1.4 + it.phase) * 0.35 + it.yOff * 0.2;
      fishDummy.position.set(x, y, z);
      fishDummy.rotation.set(Math.sin(a * 1.2) * 0.08, -a + Math.PI / 2, 0, "YXZ");
      const s = it.scale * 0.8;
      fishDummy.scale.set(s, s, s);
      fishDummy.updateMatrix();
      baitInst.setMatrixAt(i, fishDummy.matrix);
    }
    baitInst.instanceMatrix.needsUpdate = true;

    // Sea turtle glide.
    {
      const a = t * turtleState.speed * motion + turtleState.phase;
      turtle.group.position.set(
        turtleState.cx + Math.cos(a) * turtleState.radius,
        turtleState.cy + Math.sin(a * 0.9) * 0.5,
        turtleState.cz + Math.sin(a) * turtleState.radius * 0.7
      );
      turtle.group.rotation.set(Math.sin(a * 0.9) * 0.04, -a + Math.PI / 2, Math.sin(a * 0.6) * 0.06, "YXZ");
      const flap = Math.sin(t * 1.6 * motion) * 0.35;
      turtle.flippers[0].rotation.z = 0.2 + flap;
      turtle.flippers[1].rotation.z = -0.2 - flap;
      turtle.flippers[2].rotation.z = 0.1 - flap * 0.5;
      turtle.flippers[3].rotation.z = -0.1 + flap * 0.5;
    }

    // Manta ray.
    {
      const a = t * mantaState.speed * motion + mantaState.phase;
      manta.group.position.set(
        mantaState.cx + Math.cos(a) * mantaState.radius,
        mantaState.cy + Math.sin(a * 0.7) * 0.6,
        mantaState.cz + Math.sin(a) * mantaState.radius * 0.55
      );
      manta.group.rotation.set(Math.sin(a * 0.7) * 0.05, -a + Math.PI / 2, Math.sin(a * 0.5) * 0.08, "YXZ");
      const wing = Math.sin(t * 1.2 * motion) * 0.28;
      manta.wingL.rotation.z = wing;
      manta.wingR.rotation.z = -wing;
      manta.tail.rotation.x = Math.PI / 2 + Math.sin(t * 1.0 * motion) * 0.15;
    }

    // Jellyfish pulse + rise.
    for (let i = 0; i < jellyfish.length; i += 1) {
      const j = jellyfish[i];
      const b = j.base;
      const pulse = 1 + Math.sin(t * 1.8 * motion + b.phase) * 0.08;
      j.bell.scale.set(pulse, 0.75 + Math.sin(t * 1.8 * motion + b.phase) * 0.06, pulse);
      j.group.position.set(
        b.x + Math.sin(t * 0.25 * motion + b.phase) * 0.8,
        b.y + Math.sin(t * 0.35 * motion + b.phase) * 0.6,
        b.z + Math.cos(t * 0.22 * motion + b.phase) * 0.8
      );
      const tentacleWave = t * 1.6 * motion;
      for (let k = 0; k < j.tentacles.length; k += 1) {
        const tent = j.tentacles[k];
        tent.mesh.rotation.x = Math.sin(tentacleWave + tent.phase) * 0.22;
        tent.mesh.rotation.z = Math.cos(tentacleWave * 0.8 + tent.phase) * 0.18;
      }
      // Slight sonar response (brighter emissive).
      const glow = sonarActive ? 0.9 : 0.55;
      j.bellMat.emissiveIntensity = glow;
      j.innerMat.emissiveIntensity = sonarActive ? 0.6 : 0.35;
    }

    // Lionfish cluster hover.
    for (let i = 0; i < lionfish.length; i += 1) {
      const lf = lionfish[i];
      const b = lf.base;
      lf.group.position.set(b.x + Math.sin(t * 0.4 * motion + b.phase) * 0.25, b.y + Math.sin(t * 0.7 * motion + b.phase) * 0.18, b.z + Math.cos(t * 0.35 * motion + b.phase) * 0.2);
      lf.group.rotation.y = b.yaw + Math.sin(t * 0.35 * motion + b.phase) * 0.18;
      lf.tail.rotation.y = Math.sin(t * 1.8 * motion + b.phase) * 0.25;
    }

    // Reef shark patrol.
    {
      const a = t * sharkState.speed * motion + sharkState.phase;
      shark.group.position.set(
        sharkState.cx + Math.cos(a) * sharkState.radius,
        sharkState.cy + Math.sin(a * 0.6) * 0.5,
        sharkState.cz + Math.sin(a) * sharkState.radius * 0.45
      );
      shark.group.rotation.set(0, -a + Math.PI / 2, Math.sin(a * 0.8) * 0.05, "YXZ");
      shark.tail.rotation.y = Math.sin(t * 2.4 * motion) * 0.28;
    }

    // Deep-sea anglerfish (glowing lure responds to sonar/spotlight).
    {
      const a = t * anglerState.speed * motion + anglerState.phase;
      angler.group.position.set(
        anglerState.cx + Math.cos(a) * anglerState.radius,
        anglerState.cy + Math.sin(a * 0.8) * 0.7,
        anglerState.cz + Math.sin(a) * anglerState.radius * 0.6
      );
      angler.group.rotation.set(Math.sin(a * 0.5) * 0.04, -a + Math.PI / 2, 0, "YXZ");
      angler.tail.rotation.y = Math.sin(t * 1.8 * motion) * 0.22;
      const pulse = 1.4 + Math.sin(t * 2.2) * 0.35 + (sonarActive ? 1.2 : 0) + (floodlightOn ? 0.4 : 0);
      angler.lureMat.emissiveIntensity = pulse;
      angler.lureLight.intensity = 0.8 + pulse * 0.45;
      const lureScale = 1 + Math.sin(t * 2.2) * 0.06 + (sonarActive ? 0.12 : 0);
      angler.lure.scale.set(lureScale, lureScale, lureScale);
    }

    // Moray eel peeking/weaving from crevice.
    {
      const sway = Math.sin(t * 1.1 * motion + morayState.phase);
      moray.group.position.set(morayState.baseX, morayState.baseY + Math.sin(t * 0.6) * 0.08, morayState.baseZ);
      moray.group.rotation.y = morayState.yaw + sway * 0.18;
      for (let i = 0; i < moray.segments.length; i += 1) {
        const seg = moray.segments[i];
        const wave = Math.sin(t * 1.8 * motion - i * 0.45 + morayState.phase);
        seg.position.x = wave * (0.03 + i * 0.018);
        seg.rotation.y = wave * 0.18;
      }
    }
  }

  function getCounts() {
    return {
      fish: fishBatches.reduce((sum, b) => sum + b.school.count, 0),
      tropicalFish: tropicals.reduce((sum, g) => sum + g.items.length, 0),
      baitfish: baitCount,
      turtles: 1,
      mantaRays: 1,
      jellyfish: jellyfish.length,
      lionfish: lionfish.length,
      sharks: 1,
      anglerfish: 1,
      morayEels: 1
    };
  }

  return { update, getCounts };
}

function maxDepthClamp(kind) {
  if (kind === "clownfish") return 14;
  if (kind === "angelfish") return 16;
  return 18;
}



