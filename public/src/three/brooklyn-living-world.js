// M18 Living World Storytelling (zero-VRAM procedural/instanced details):
//   - Alley clothesline strung high between brick walls with gently swaying shirts/sheets
//   - Warm flickering doorway lamp halo over the rear Marina Diner alley door
//   - Periodic distant 3-car elevated 1984 subway train + viaduct + rumble trigger
//   - Distant cruising East River harbor tugboat silhouette with night mast light
//   - Subtle sidewalk/road micro-detail: storm drain grates, flush manhole covers,
//     fictional 1984 poster/flyer boards proud of brick by 2cm
// Zero per-frame allocations, bypassed under ?renderer=procedural, clean dispose().
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export const EL_TRAIN_CYCLE_SECONDS = 50;
export const EL_TRAIN_PASS_SECONDS = 12;

export function computeElTrainPose(simTime, reducedMotion = false) {
  if (reducedMotion) return { visible: false, x: -24, progress: 0, distanceNorm: 1 };
  const t = ((simTime % EL_TRAIN_CYCLE_SECONDS) + EL_TRAIN_CYCLE_SECONDS) % EL_TRAIN_CYCLE_SECONDS;
  if (t > EL_TRAIN_PASS_SECONDS) return { visible: false, x: -24, progress: 0, distanceNorm: 1 };
  const progress = t / EL_TRAIN_PASS_SECONDS;
  const x = -22 + progress * 44;
  const distanceNorm = Math.min(1, Math.abs(x) / 24);
  return { visible: true, x, progress, distanceNorm };
}

export function computeTugboatPose(simTime, reducedMotion = false) {
  if (reducedMotion) return { x: 18, bobY: 0, heading: Math.PI * 0.5 };
  const cycle = 90;
  const p = ((simTime % cycle) + cycle) % cycle / cycle;
  const x = -34 + p * 84;
  const bobY = Math.sin(simTime * 1.15) * 0.08;
  return { x, bobY, heading: Math.PI * 0.5 };
}

export function computeBuoyBob(simTime, reducedMotion = false) {
  if (reducedMotion) return { offsetY: 0, tiltZ: 0, beaconOn: true };
  return {
    offsetY: Math.sin(simTime * 1.4) * 0.09,
    tiltZ: Math.sin(simTime * 0.95) * 0.075,
    beaconOn: (simTime % 2.4) < 0.75
  };
}

export function createBrooklynLivingWorld({
  THREE = null,
  parent = null,
  enabled = true,
  parallelOffsetX = 26,
  isGreenpointPrimary = false,
  disposables = null
} = {}) {
  if (!enabled || !THREE || !parent) {
    return {
      enabled: false,
      update: () => {},
      setAtmosphere: () => {},
      getDiagnostics: () => ({ enabled: false }),
      dispose: () => 0
    };
  }

  const group = new THREE.Group();
  group.name = "brooklyn-living-world";
  parent.add(group);
  const owned = [];
  const track = res => {
    if (res) {
      owned.push(res);
      disposables?.push?.(res);
    }
    return res;
  };

  let nightAmount = 0;
  let lastTrainVisible = false;
  let disposed = false;

  // --- 1. Mid-block alley clothesline (y ~ 5.8m) + rear diner doorway lamp halo ---
  const laundryItems = [];
  const rearHaloMat = track(new THREE.MeshBasicMaterial({
    color: 0xffbe66,
    transparent: true,
    opacity: 0.22,
    depthWrite: false
  }));

  if (!isGreenpointPrimary) {
    const wireGeo = track(new THREE.BoxGeometry(11.0, 0.025, 0.025));
    const wireMat = track(new THREE.MeshStandardMaterial({ color: 0x22201f, roughness: 0.7 }));
    const wire = new THREE.Mesh(wireGeo, wireMat);
    wire.name = "alley-clothesline-wire";
    wire.position.set(13.0, 5.8, -1.0);
    group.add(wire);

    const clothColors = [0xe8e0d0, 0x7c9cb4, 0xc86e58, 0xe8d59a, 0x6c8868];
    const clothGeo = track(new THREE.PlaneGeometry(0.68, 0.92));
    for (let i = 0; i < clothColors.length; i += 1) {
      const mat = track(new THREE.MeshStandardMaterial({
        color: clothColors[i],
        roughness: 0.92,
        side: THREE.DoubleSide
      }));
      const mesh = new THREE.Mesh(clothGeo, mat);
      mesh.name = `alley-laundry-${i}`;
      mesh.position.set(9.4 + i * 1.8, 5.34, -1.0 + (i % 2 === 0 ? 0.03 : -0.03));
      group.add(mesh);
      laundryItems.push(mesh);
    }

    // Warm flickering doorway lamp halo over rear Marina Diner wall inside alley
    const haloGeo = track(new THREE.SphereGeometry(0.28, 8, 8));
    const halo = new THREE.Mesh(haloGeo, rearHaloMat);
    halo.name = "alley-rear-diner-lamp-halo";
    halo.position.set(12.2, 2.85, -1.86);
    group.add(halo);
  }

  // --- 2. Periodic distant 3-car elevated 1984 subway train + steel viaduct ---
  // Spans strictly over the Atlantic Ave vista (x = -24..+18) so the Greenpoint
  // waterfront pier at x=+26 stays 100% open to the sky and East River!
  const elGroup = new THREE.Group();
  elGroup.name = "distant-el-viaduct";
  elGroup.position.set(-3, 9.2, -62);
  group.add(elGroup);

  const girderMat = track(new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.85, metalness: 0.35 }));
  const girderGeo = track(new THREE.BoxGeometry(42, 0.9, 3.6));
  const girder = new THREE.Mesh(girderGeo, girderMat);
  girder.position.set(0, -0.45, 0);
  elGroup.add(girder);

  const pillarGeo = track(new THREE.BoxGeometry(0.85, 9.6, 0.85));
  for (let px = -18; px <= 18; px += 12) {
    const p = new THREE.Mesh(pillarGeo, girderMat);
    p.position.set(px, -5.2, 0);
    elGroup.add(p);
  }

  const trainGroup = new THREE.Group();
  trainGroup.name = "distant-el-train";
  trainGroup.visible = false;
  elGroup.add(trainGroup);

  const carMat = track(new THREE.MeshStandardMaterial({ color: 0x45494e, roughness: 0.52, metalness: 0.55 }));
  const winMat = track(new THREE.MeshBasicMaterial({ color: 0xffd17a }));
  const carGeo = track(new THREE.BoxGeometry(11.6, 2.7, 2.5));
  const winStripGeo = track(new THREE.BoxGeometry(10.6, 0.72, 2.56));
  for (let i = 0; i < 3; i += 1) {
    const car = new THREE.Mesh(carGeo, carMat);
    car.position.set((i - 1) * 12.2, 1.35, 0);
    trainGroup.add(car);
    const strip = new THREE.Mesh(winStripGeo, winMat);
    strip.position.set((i - 1) * 12.2, 1.62, 0);
    trainGroup.add(strip);
  }

  // --- 3. Distant cruising East River harbor tugboat silhouette ---
  const riverCenterX = isGreenpointPrimary ? 0 : parallelOffsetX;
  const tugGroup = new THREE.Group();
  tugGroup.name = "distant-harbor-tugboat";
  tugGroup.position.set(riverCenterX + 18, -0.18, -64);
  group.add(tugGroup);

  const hullMat = track(new THREE.MeshStandardMaterial({ color: 0x3b2220, roughness: 0.78 }));
  const cabinMat = track(new THREE.MeshStandardMaterial({ color: 0xd8cfc2, roughness: 0.72 }));
  const mastLightMat = track(new THREE.MeshBasicMaterial({ color: 0xffe49c }));
  const hullGeo = track(new THREE.BoxGeometry(2.6, 1.15, 7.6));
  const cabinGeo = track(new THREE.BoxGeometry(1.9, 1.65, 2.8));
  const stackGeo = track(new THREE.CylinderGeometry(0.32, 0.36, 1.4, 8));
  const mastGeo = track(new THREE.SphereGeometry(0.22, 8, 8));
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.set(0, 0.55, 0);
  const cabin = new THREE.Mesh(cabinGeo, cabinMat);
  cabin.position.set(0, 1.9, 0.6);
  const stack = new THREE.Mesh(stackGeo, hullMat);
  stack.position.set(0, 2.6, -1.1);
  const mastLight = new THREE.Mesh(mastGeo, mastLightMat);
  mastLight.position.set(0, 3.35, 0.6);
  tugGroup.add(hull, cabin, stack, mastLight);
  tugGroup.rotation.y = Math.PI * 0.5;

  // --- 4. Flush sidewalk/road micro-detail (drains, manholes, 1984 flyers) ---
  const ironGeo = track(new THREE.BoxGeometry(0.56, 0.012, 0.92));
  const ironMat = track(new THREE.MeshStandardMaterial({ color: 0x2a2c2f, roughness: 0.82, metalness: 0.4 }));
  const manholeGeo = track(new THREE.CylinderGeometry(0.36, 0.36, 0.012, 12));
  const streetXs = isGreenpointPrimary ? [0] : [0, parallelOffsetX];
  for (const sx of streetXs) {
    for (const dz of [-18, -4, 9]) {
      const mh = new THREE.Mesh(manholeGeo, ironMat);
      mh.name = `street-manhole-${sx}-${dz}`;
      mh.position.set(sx + (dz === -4 ? -1.4 : 1.3), 0.008, dz);
      group.add(mh);
    }
    for (const side of [-1, 1]) {
      for (const dz of [-14, 2]) {
        const drain = new THREE.Mesh(ironGeo, ironMat);
        drain.name = `storm-drain-${sx}-${side}-${dz}`;
        drain.position.set(sx + side * 5.18, 0.008, dz);
        group.add(drain);
      }
    }
  }

  // Subtle fictional 1984 poster/flyer boards mounted 2cm proud of non-enterable brick
  if (!isGreenpointPrimary) {
    const flyerGeo = track(new THREE.PlaneGeometry(0.62, 0.82));
    const flyerSpecs = [
      { x: 6.46, y: 1.55, z: -13.0, ry: -Math.PI * 0.5, color: 0xd8c398 },
      { x: -6.46, y: 1.58, z: -13.0, ry: Math.PI * 0.5, color: 0xbcccd8 }
    ];
    for (let i = 0; i < flyerSpecs.length; i += 1) {
      const f = flyerSpecs[i];
      const fMat = track(new THREE.MeshStandardMaterial({ color: f.color, roughness: 0.9 }));
      const board = new THREE.Mesh(flyerGeo, fMat);
      board.name = `flyer-board-${i}`;
      board.position.set(f.x, f.y, f.z);
      board.rotation.y = f.ry;
      group.add(board);
    }
  }

  // --- 5. Marina Diner Grid Viper CRT attract screen (purely visual prop) ---
  let attractCanvas = null;
  let attractCtx = null;
  let attractTex = null;
  let lastAttractDrawStep = -1;
  if (!isGreenpointPrimary) {
    if (typeof document !== "undefined" && typeof document.createElement === "function") {
      attractCanvas = document.createElement("canvas");
      attractCanvas.width = 128;
      attractCanvas.height = 96;
      attractCtx = attractCanvas.getContext?.("2d") || null;
      if (attractCtx) {
        attractTex = track(new THREE.CanvasTexture(attractCanvas));
        if ("colorSpace" in attractTex && THREE.SRGBColorSpace) {
          attractTex.colorSpace = THREE.SRGBColorSpace;
        }
      }
    }
    const crtGeo = track(new THREE.PlaneGeometry(0.58, 0.46));
    const crtMat = track(new THREE.MeshBasicMaterial({
      color: attractTex ? 0xffffff : 0x24b878,
      map: attractTex || null
    }));
    const crtMesh = new THREE.Mesh(crtGeo, crtMat);
    crtMesh.name = "marina-diner-grid-viper-attract";
    crtMesh.position.set(11.202, 1.33, 9.02);
    crtMesh.rotation.y = -Math.PI * 0.5;
    group.add(crtMesh);

    const drawAttractFrame = step => {
      if (!attractCtx || !attractTex) return;
      const c = attractCtx;
      c.fillStyle = "#06110d";
      c.fillRect(0, 0, 128, 96);
      c.strokeStyle = "rgba(40, 210, 140, 0.14)";
      c.lineWidth = 1;
      for (let gx = 8; gx < 128; gx += 12) {
        c.beginPath(); c.moveTo(gx, 0); c.lineTo(gx, 96); c.stroke();
      }
      for (let gy = 8; gy < 96; gy += 12) {
        c.beginPath(); c.moveTo(0, gy); c.lineTo(128, gy); c.stroke();
      }
      c.fillStyle = "#62f5a6";
      c.font = "bold 10px monospace";
      c.textAlign = "center";
      c.fillText("GRID VIPER", 64, 15);
      // Animated retro demo trail
      const len = 7;
      for (let i = 0; i < len; i += 1) {
        const idx = step - i;
        const sx = 16 + ((idx * 12) % 96);
        const row = Math.floor(((idx * 12) % 384) / 96);
        const sy = 30 + (row % 4) * 14;
        c.fillStyle = i === 0 ? "#d2ff8a" : "#32d482";
        c.fillRect(sx, sy, 9, 9);
      }
      c.fillStyle = "#ff8c52";
      c.fillRect(88, 58, 8, 8);
      if ((step & 2) === 0) {
        c.fillStyle = "#ffd57a";
        c.font = "8px monospace";
        c.fillText("1984 ATTRACT", 64, 88);
      }
      attractTex.needsUpdate = true;
    };
    drawAttractFrame(0);
    lastAttractDrawStep = 0;
    group.userData.drawAttractFrame = drawAttractFrame;
  }

  function update(simTime, reducedMotion = false, { onTrainPass = null } = {}) {
    if (disposed) return;
    // Alley clothesline gentle breeze sway
    if (!reducedMotion) {
      for (let i = 0; i < laundryItems.length; i += 1) {
        laundryItems[i].rotation.x = Math.sin(simTime * 1.45 + i * 0.9) * 0.14;
      }
      const flicker = 0.85 + Math.sin(simTime * 7.3) * 0.09 + Math.sin(simTime * 13.1) * 0.06;
      rearHaloMat.opacity = (0.14 + nightAmount * 0.34) * flicker;
    } else {
      for (let i = 0; i < laundryItems.length; i += 1) {
        laundryItems[i].rotation.x = 0;
      }
      rearHaloMat.opacity = 0.14 + nightAmount * 0.28;
    }

    // Periodic elevated 3-car subway train
    const trainPose = computeElTrainPose(simTime, reducedMotion);
    trainGroup.visible = trainPose.visible;
    trainGroup.position.x = trainPose.x;
    if (trainPose.visible && !lastTrainVisible && typeof onTrainPass === "function") {
      onTrainPass(trainPose.distanceNorm);
    }
    lastTrainVisible = trainPose.visible;

    // Slow-cruising distant harbor tugboat
    const tugPose = computeTugboatPose(simTime, reducedMotion);
    tugGroup.position.x = riverCenterX + tugPose.x;
    tugGroup.position.y = -0.18 + tugPose.bobY;
    mastLight.visible = nightAmount > 0.25;

    // Gentle 1984 CRT attract pattern (~3 Hz, frozen under reducedMotion)
    if (!reducedMotion && typeof group.userData.drawAttractFrame === "function") {
      const step = Math.floor(simTime * 3);
      if (step !== lastAttractDrawStep) {
        lastAttractDrawStep = step;
        group.userData.drawAttractFrame(step);
      }
    }
  }

  function setAtmosphere(atmo) {
    nightAmount = Math.max(0, Math.min(1, Number(atmo?.nightAmount) || 0));
    mastLight.visible = nightAmount > 0.25;
  }

  function dispose() {
    if (disposed) return 0;
    disposed = true;
    parent.remove(group);
    let count = 0;
    for (const res of owned) {
      try { res.dispose?.(); count += 1; } catch {}
    }
    owned.length = 0;
    return count;
  }

  return {
    enabled: true,
    update,
    setAtmosphere,
    getDiagnostics: () => ({
      enabled: true,
      laundryCount: laundryItems.length,
      trainVisible: trainGroup.visible,
      tugboatX: Math.round(tugGroup.position.x * 100) / 100
    }),
    dispose
  };
}
