// Diegetic world entries for Brooklyn: the Greenpoint waterfront (wide sunlit
// harbor, wooden pier apron, moored submarine) and a retro-futuristic launch
// shuttle on a compact pad at the far end of the avenue. Pure Three.js dressing
// plus boarding anchors consumed by brooklyn-interactions.js.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { addInstancedMesh, clamp, hash01 } from "./brooklyn-common.js";

export const SUBMARINE_WORLD_ID = "real-world:ocean:harbor-reef-dive";
export const SPACESHIP_WORLD_ID = "real-world:space:solar-orbit";

// Boarding anchors stay inside the walkable movement bounds so the E prompt is
// reachable, while the vehicles themselves sit past the street end.
export const PIER_BOARDING = Object.freeze({
  id: "board-submarine",
  kind: "submarine",
  label: "BOARD THE SUBMARINE",
  position: Object.freeze([1.6, -47.9]),
  radius: 4.6,
  targetWorldId: SUBMARINE_WORLD_ID
});

export const LAUNCHPAD_BOARDING = Object.freeze({
  id: "board-spaceship",
  kind: "spaceship",
  label: "BOARD THE SPACESHIP",
  position: Object.freeze([8.4, 24.5]),
  radius: 4.2,
  targetWorldId: SPACESHIP_WORLD_ID
});

const WATER_Y = -0.18;
const PIER_Y = 0.04;

function createHarborWater({ THREE, parent, disposables, centerX = 13, centerZ, width, depth }) {
  const geometry = new THREE.PlaneGeometry(width, depth, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  const uniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color(0x163a42) },
    uSkyColor: { value: new THREE.Color(0x9fb8c4) },
    uSunColor: { value: new THREE.Color(0xffe2b0) },
    uNightAmount: { value: 0 }
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uSkyColor;
      uniform vec3 uSunColor;
      uniform float uNightAmount;
      varying vec3 vWorld;
      void main() {
        float swell = sin(vWorld.z * 0.16 + uTime * 0.42);
        float waveA = sin(vWorld.x * 0.34 + uTime * 0.72 + swell * 1.6);
        float waveB = sin(vWorld.z * 0.5 - uTime * 0.55 + vWorld.x * 0.13);
        float ripple = waveA * 0.55 + waveB * 0.45;
        vec3 color = mix(uDeepColor, uSkyColor, 0.3 + ripple * 0.1);
        float glint = pow(max(0.0, ripple * 0.5 + 0.5), 7.0);
        color += uSunColor * glint * (0.5 - uNightAmount * 0.35);
        float haze = smoothstep(60.0, 210.0, -vWorld.z);
        color = mix(color, uSkyColor, haze * 0.55);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "greenpoint-harbor-water";
  mesh.position.set(centerX, WATER_Y, centerZ);
  mesh.receiveShadow = false;
  parent.add(mesh);
  disposables.push(geometry, material);

  return {
    uniforms,
    setAtmosphere(atmo) {
      const horizon = Array.isArray(atmo?.horizonColor) ? atmo.horizonColor : null;
      const sun = Array.isArray(atmo?.sunColor) ? atmo.sunColor : null;
      uniforms.uNightAmount.value = clamp(Number(atmo?.nightAmount) || 0, 0, 1);
      if (horizon) uniforms.uSkyColor.value.setRGB(horizon[0] / 255, horizon[1] / 255, horizon[2] / 255);
      if (sun) uniforms.uSunColor.value.setRGB(sun[0] / 255, sun[1] / 255, sun[2] / 255);
      uniforms.uDeepColor.value.setRGB(
        0.05 + uniforms.uNightAmount.value * 0.02,
        0.12 + uniforms.uNightAmount.value * 0.03,
        0.15 + uniforms.uNightAmount.value * 0.04
      );
    }
  };
}

function buildPier({ THREE, parent, disposables, street, unitBoxGeo }) {
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a5c40, roughness: 0.9, metalness: 0 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x4e3a29, roughness: 0.94, metalness: 0 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x3a2f26, roughness: 0.7, metalness: 0.25 });
  disposables.push(woodMat, postMat, railMat);

  const pierStartZ = street.centerZ - street.length * 0.5 + 2.6; // just past the street end
  const pierEndZ = pierStartZ - 4.4;
  const pierHalfX = 5.6;

  const planks = [];
  const plankStep = 0.62;
  let index = 0;
  for (let z = pierStartZ; z >= pierEndZ; z -= plankStep) {
    const tone = hash01(412, index, 7);
    planks.push({
      p: [0, PIER_Y, z],
      s: [pierHalfX * 2, 0.12, 0.54],
      color: new THREE.Color().setHSL(0.08, 0.28, 0.22 + tone * 0.08)
    });
    index += 1;
  }
  addInstancedMesh(THREE, parent, unitBoxGeo, woodMat, planks, { receiveShadow: true });

  const posts = [];
  const rails = [];
  for (const x of [-pierHalfX + 0.3, -2.8, 0, 2.8, pierHalfX - 0.3]) {
    for (const z of [pierStartZ, (pierStartZ + pierEndZ) / 2, pierEndZ]) {
      posts.push({ p: [x, PIER_Y - 0.55, z], s: [0.22, 1.3, 0.22] });
    }
  }
  addInstancedMesh(THREE, parent, unitBoxGeo, postMat, posts);

  // Side railings only: the harbor-facing edge stays open for the submarine.
  for (const side of [-1, 1]) {
    const x = side * (pierHalfX - 0.12);
    for (let z = pierStartZ; z >= pierEndZ; z -= 1.1) {
      rails.push({ p: [x, PIER_Y + 0.5, z], s: [0.09, 1.0, 0.09] });
    }
    rails.push({ p: [x, PIER_Y + 0.96, (pierStartZ + pierEndZ) / 2], s: [0.08, 0.08, pierStartZ - pierEndZ] });
  }
  addInstancedMesh(THREE, parent, unitBoxGeo, railMat, rails);

  // Gangway stub toward the moored submarine.
  const gangway = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 1.6), woodMat);
  gangway.position.set(PIER_BOARDING.position[0], PIER_Y - 0.06, pierEndZ - 0.7);
  parent.add(gangway);

  return { pierStartZ, pierEndZ, pierHalfX };
}

function buildSubmarine({ THREE, parent, disposables, pier }) {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x3d4c54, roughness: 0.4, metalness: 0.42 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1f2a30, roughness: 0.36, metalness: 0.7 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xdfe7ea, roughness: 0.34, metalness: 0.45 });
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0x8be8f8,
    roughness: 0.08,
    metalness: 0.16,
    transparent: true,
    opacity: 0.44,
    emissive: new THREE.Color(0x164a58),
    emissiveIntensity: 0.6
  });
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0xff6b52, emissive: 0xff4a30, emissiveIntensity: 1.2, roughness: 0.5 });
  disposables.push(hullMat, darkMat, trimMat, domeMat, beaconMat);

  const hullGeo = new THREE.CapsuleGeometry(0.9, 3.2, 10, 20);
  hullGeo.rotateX(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.castShadow = true;
  group.add(hull);

  const bowDome = new THREE.Mesh(new THREE.SphereGeometry(0.7, 18, 14), domeMat);
  bowDome.position.set(0, 0.04, -1.85);
  group.add(bowDome);
  const bowRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.07, 10, 24), darkMat);
  bowRing.position.set(0, 0.04, -1.7);
  group.add(bowRing);

  const sail = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 0.8, 14), hullMat);
  sail.position.set(0, 0.98, -0.1);
  sail.scale.set(0.72, 1, 1.5);
  sail.castShadow = true;
  group.add(sail);

  const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.1, 14), trimMat);
  hatch.position.set(0, 1.4, -0.1);
  group.add(hatch);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.66, 8), darkMat);
  mast.position.set(0, 1.72, -0.16);
  group.add(mast);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), beaconMat);
  beacon.position.set(0, 2.06, -0.16);
  group.add(beacon);

  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 0.5), darkMat);
    fin.position.set(side * 1.08, -0.02, 0.1);
    fin.rotation.z = side * -0.05;
    group.add(fin);
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8), darkMat);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(side * 0.56, -0.92, 0);
    group.add(skid);
  }

  const propeller = new THREE.Group();
  for (let blade = 0; blade < 4; blade += 1) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.04), darkMat);
    fin.position.y = 0.26;
    const holder = new THREE.Group();
    holder.rotation.z = (blade / 4) * Math.PI * 2;
    holder.add(fin);
    propeller.add(holder);
  }
  propeller.position.set(0, 0, 1.85);
  group.add(propeller);

  // Moored broadside along the pier, bow pointing east.
  group.rotation.order = "YXZ";
  group.rotation.y = Math.PI / 2;
  group.position.set(1.6, -0.15, pier.pierEndZ - 1.7);
  parent.add(group);

  // Pooled translucent surface foam rings expanded during the dive cutscene.
  const foamRings = [];
  const foamMats = [];
  for (let i = 0; i < 2; i += 1) {
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf4fafc,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const ringGeo = new THREE.TorusGeometry(1.7 + i * 0.8, 0.08 + i * 0.03, 6, 28);
    ringGeo.rotateX(Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.name = `submarine-foam-ring-${i}`;
    ring.position.set(group.position.x, WATER_Y + 0.03, group.position.z);
    ring.visible = false;
    parent.add(ring);
    disposables.push(ringGeo, ringMat);
    foamRings.push(ring);
    foamMats.push(ringMat);
  }

  const baseY = group.position.y;
  let cutsceneActive = false;

  function resetCutscene() {
    cutsceneActive = false;
    group.position.y = baseY;
    group.rotation.x = 0;
    group.rotation.z = 0;
    for (let i = 0; i < foamRings.length; i += 1) {
      foamRings[i].visible = false;
      foamMats[i].opacity = 0;
    }
  }

  function applyCutscene(frame, dt = 0.016) {
    if (!frame || frame.kind !== "submarine") return;
    cutsceneActive = true;
    group.position.y = baseY + frame.diveY;
    group.rotation.x = frame.pitchRad;
    group.rotation.z = 0;
    propeller.rotation.z += frame.propSpeed * dt;
    const expand = frame.foamExpand;
    for (let i = 0; i < foamRings.length; i += 1) {
      const ring = foamRings[i];
      ring.visible = expand > 0.01;
      const scale = 0.65 + expand * (1.25 + i * 0.55);
      ring.scale.set(scale * 1.45, 1, scale);
      foamMats[i].opacity = Math.max(0, (1 - expand * 0.65) * (i === 0 ? 0.55 : 0.36));
    }
  }

  return {
    group,
    propeller,
    beacon,
    origin: [group.position.x, baseY, group.position.z],
    applyCutscene,
    resetCutscene,
    update(dt, simTime, reducedMotion) {
      if (cutsceneActive) return;
      if (reducedMotion) {
        group.position.y = baseY;
        group.rotation.z = 0;
        group.rotation.x = 0;
        return;
      }
      group.position.y = baseY + Math.sin(simTime * 0.8) * 0.06;
      group.rotation.z = Math.sin(simTime * 0.55) * 0.015;
      group.rotation.x = Math.cos(simTime * 0.7) * 0.01;
      propeller.rotation.z += 0.35 * dt;
    }
  };
}

function buildLaunchpad({ THREE, parent, disposables, unitBoxGeo }) {
  const group = new THREE.Group();
  const padMat = new THREE.MeshStandardMaterial({ color: 0x33383c, roughness: 0.88, metalness: 0.08 });
  const hazardMat = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.7, metalness: 0.15 });
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xcfd6d9, roughness: 0.34, metalness: 0.5 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x8f3c30, roughness: 0.5, metalness: 0.3 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x22282c, roughness: 0.45, metalness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x9fe7f2, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.5, emissive: new THREE.Color(0x1d4a55), emissiveIntensity: 0.5
  });
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0xffb054, emissive: 0xff8c30, emissiveIntensity: 1.3, roughness: 0.5 });
  const shimmerMat = new THREE.MeshBasicMaterial({
    color: 0xffd9a0, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  disposables.push(padMat, hazardMat, hullMat, accentMat, darkMat, glassMat, beaconMat, shimmerMat);

  const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 0.16, 24), padMat);
  pad.position.y = 0.08;
  pad.receiveShadow = true;
  group.add(pad);
  const hazardRing = new THREE.Mesh(new THREE.TorusGeometry(2.18, 0.06, 8, 32), hazardMat);
  hazardRing.rotation.x = Math.PI / 2;
  hazardRing.position.y = 0.17;
  group.add(hazardRing);

  // Moving shuttle stack lifted vertically during the launch cutscene while the
  // pad, hazard ring, tether cables, and pad beacons remain grounded.
  const shuttleStack = new THREE.Group();
  shuttleStack.name = "launchpad-shuttle-stack";
  group.add(shuttleStack);

  // Shuttle stack: engine bell, fuselage, nose cone, canopy.
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.5, 0.55, 16), darkMat);
  bell.position.y = 0.48;
  shuttleStack.add(bell);
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 2.1, 18), hullMat);
  fuselage.position.y = 1.78;
  fuselage.castShadow = true;
  shuttleStack.add(fuselage);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.53, 0.53, 0.24, 18), accentMat);
  stripe.position.y = 1.32;
  shuttleStack.add(stripe);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.45, 18), hullMat);
  nose.position.y = 3.55;
  nose.castShadow = true;
  shuttleStack.add(nose);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), glassMat);
  canopy.scale.set(0.9, 0.7, 1.25);
  canopy.position.set(0, 2.6, 0.34);
  shuttleStack.add(canopy);

  // Three fins at 120 degrees, tether cables, and landing legs.
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.62), accentMat);
    fin.position.set(Math.sin(angle) * 0.62, 0.72, Math.cos(angle) * 0.62);
    fin.rotation.y = angle;
    shuttleStack.add(fin);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.8, 6), darkMat);
    leg.position.set(Math.sin(angle) * 1.0, 0.3, Math.cos(angle) * 1.0);
    leg.rotation.z = Math.cos(angle) * 0.45;
    leg.rotation.x = -Math.sin(angle) * 0.45;
    shuttleStack.add(leg);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.06, 10), darkMat);
    foot.position.set(Math.sin(angle) * 1.16, 0.19, Math.cos(angle) * 1.16);
    shuttleStack.add(foot);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.5, 5), darkMat);
    cable.position.set(Math.sin(angle) * 1.5, 0.85, Math.cos(angle) * 1.5);
    cable.rotation.z = Math.cos(angle) * 0.55;
    cable.rotation.x = -Math.sin(angle) * 0.55;
    group.add(cable);
  }

  // Entry ladder facing the street (-X).
  for (let rung = 0; rung < 5; rung += 1) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.3), darkMat);
    bar.position.set(-0.68, 0.6 + rung * 0.36, 0);
    shuttleStack.add(bar);
  }
  for (const z of [-0.16, 0.16]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.7, 0.05), darkMat);
    rail.position.set(-0.68, 1.32, z);
    shuttleStack.add(rail);
  }

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), beaconMat);
  beacon.position.y = 4.42;
  shuttleStack.add(beacon);
  const padBeacons = [];
  for (let i = 0; i < 4; i += 1) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.16), beaconMat);
    light.position.set(Math.sin(angle) * 2.28, 0.2, Math.cos(angle) * 2.28);
    group.add(light);
    padBeacons.push(light);
  }

  const shimmer = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 12, 1, true), shimmerMat);
  shimmer.position.y = -0.02;
  shimmer.rotation.x = Math.PI;
  shuttleStack.add(shimmer);

  // Bright warm thruster flame cone + pooled exhaust smoke puffs (cutscene only).
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xffb354,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const flameGeo = new THREE.ConeGeometry(0.55, 1.9, 14);
  flameGeo.rotateX(Math.PI);
  const flameMesh = new THREE.Mesh(flameGeo, flameMat);
  flameMesh.name = "shuttle-thruster-flame";
  flameMesh.position.y = -0.55;
  flameMesh.visible = false;
  shuttleStack.add(flameMesh);
  disposables.push(flameGeo, flameMat);

  const exhaustGeo = new THREE.SphereGeometry(0.45, 10, 8);
  const exhaustPuffs = [];
  const exhaustMats = [];
  for (let i = 0; i < 8; i += 1) {
    const puffMat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xf2dfc8 : 0xd4b69e,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const puff = new THREE.Mesh(exhaustGeo, puffMat);
    puff.name = `shuttle-exhaust-puff-${i}`;
    puff.visible = false;
    group.add(puff);
    exhaustPuffs.push(puff);
    exhaustMats.push(puffMat);
    disposables.push(puffMat);
  }
  disposables.push(exhaustGeo);

  group.position.set(LAUNCHPAD_BOARDING.position[0], 0, LAUNCHPAD_BOARDING.position[1]);
  parent.add(group);

  // Compact approach apron between the sidewalk and the pad.
  addInstancedMesh(THREE, parent, unitBoxGeo, hazardMat, [
    { p: [LAUNCHPAD_BOARDING.position[0] - 2.6, 0.02, LAUNCHPAD_BOARDING.position[1] - 1.2], s: [1.4, 0.04, 0.5] },
    { p: [LAUNCHPAD_BOARDING.position[0] - 2.0, 0.02, LAUNCHPAD_BOARDING.position[1] - 2.0], s: [0.5, 0.04, 1.4] }
  ]);

  let cutsceneActive = false;

  function resetCutscene() {
    cutsceneActive = false;
    shuttleStack.position.set(0, 0, 0);
    flameMesh.visible = false;
    for (let i = 0; i < exhaustPuffs.length; i += 1) {
      exhaustPuffs[i].visible = false;
      exhaustMats[i].opacity = 0;
    }
  }

  function applyCutscene(frame) {
    if (!frame || frame.kind !== "spaceship") return;
    cutsceneActive = true;
    const rumbleX = frame.rumble > 0 ? Math.sin(frame.t * 140) * 0.06 * frame.rumble : 0;
    const rumbleZ = frame.rumble > 0 ? Math.cos(frame.t * 165) * 0.06 * frame.rumble : 0;
    shuttleStack.position.set(rumbleX, frame.liftY, rumbleZ);
    flameMesh.visible = frame.flameScale > 0.05;
    flameMesh.scale.set(0.8 + frame.flameScale * 0.16, frame.flameScale, 0.8 + frame.flameScale * 0.16);
    flameMesh.position.y = 0.28 - 0.95 * frame.flameScale;
    const expand = frame.smokeExpand;
    for (let i = 0; i < exhaustPuffs.length; i += 1) {
      const puff = exhaustPuffs[i];
      const angle = (i / exhaustPuffs.length) * Math.PI * 2;
      const dist = 0.65 + expand * (2.6 + (i % 3) * 0.95);
      const scale = 0.85 + expand * (2.0 + (i % 2) * 0.7);
      puff.visible = expand > 0.01;
      puff.position.set(Math.cos(angle) * dist, 0.35 + expand * (0.4 + (i % 3) * 0.32), Math.sin(angle) * dist);
      puff.scale.set(scale, scale * 0.7, scale);
      exhaustMats[i].opacity = Math.max(0, (1 - expand * 0.52) * 0.62);
    }
  }

  return {
    group,
    shuttleStack,
    beacon,
    padBeacons,
    shimmer,
    origin: [LAUNCHPAD_BOARDING.position[0], 0, LAUNCHPAD_BOARDING.position[1]],
    applyCutscene,
    resetCutscene,
    update(_dt, simTime, reducedMotion) {
      const pulse = reducedMotion ? 0.7 : 0.55 + Math.sin(simTime * 2.2) * 0.45;
      beaconMat.emissiveIntensity = 0.6 + pulse * 1.1;
      shimmerMat.opacity = reducedMotion ? 0.08 : 0.1 + Math.abs(Math.sin(simTime * 3.1)) * 0.12;
      shimmer.scale.y = reducedMotion ? 1 : 0.85 + Math.abs(Math.sin(simTime * 2.4)) * 0.4;
      if (cutsceneActive) return;
      shuttleStack.position.set(0, 0, 0);
    }
  };
}

/**
 * Build the wooden pier apron + moored submarine rig. Exported so the parallel
 * Greenpoint waterfront shares the exact same geometry and boarding contract.
 */
export function buildPierAndSubmarine({ THREE, parent, disposables, street, unitBoxGeo }) {
  const pier = buildPier({ THREE, parent, disposables, street, unitBoxGeo });
  const submarine = buildSubmarine({ THREE, parent, disposables, pier });
  return { pier, submarine, boarding: PIER_BOARDING };
}

/**
 * Build both diegetic entries. Returns boarding anchors plus a per-frame update
 * and an atmosphere hook. Every geometry/material lives in `disposables` so a
 * world unload returns the renderer to its baseline.
 */
export function buildWorldEntries({
  THREE,
  parent,
  street,
  unitBoxGeo,
  disposables,
  reducedMotion = false
}) {
  const waterfront = createHarborWater({
    THREE,
    parent,
    disposables,
    centerX: 13,
    centerZ: -140,
    width: 380,
    depth: 190
  });
  const pier = buildPier({ THREE, parent, disposables, street, unitBoxGeo });
  const submarine = buildSubmarine({ THREE, parent, disposables, pier });
  const launchpad = buildLaunchpad({ THREE, parent, disposables, unitBoxGeo });

  return {
    boardings: [PIER_BOARDING, LAUNCHPAD_BOARDING],
    submarine,
    launchpad,
    applyCutscene(frame, dt = 0.016) {
      if (!frame) return;
      if (frame.kind === "spaceship") launchpad.applyCutscene(frame);
      else if (frame.kind === "submarine") submarine.applyCutscene(frame, dt);
    },
    resetCutscene() {
      launchpad.resetCutscene();
      submarine.resetCutscene();
    },
    update(dt, simTime, isReducedMotion) {
      waterfront.uniforms.uTime.value = simTime;
      submarine.update(dt, simTime, isReducedMotion);
      launchpad.update(dt, simTime, isReducedMotion);
    },
    setAtmosphere(atmo) {
      waterfront.setAtmosphere(atmo);
    }
  };
}
