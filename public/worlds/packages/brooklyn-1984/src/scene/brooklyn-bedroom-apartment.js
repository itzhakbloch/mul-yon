// Cozy 1984 2nd-floor Brooklyn Bedroom Apartment (`bedroom_apartment`) above Needle & Groove Records.
// Opposite side of Atlantic Ave from `piano_apartment` (Empire Barber):
//   - Walkable solid wooden staircase from street vestibule (Y=0.19, X=7.20) east to landing (Y=3.55, X=11.20)
//   - Upper landing with partition wall & doorway opening for CLOSED hinged bedroom door
//   - Split non-overlapping floor slabs + raised walnut threshold saddle (ZERO Z-fighting!)
//   - double_bed_1984.glb + nightstand_1984.glb (warm shaded lamp + amber LED clock)
//   - Two brand-new sleepwear characters side by side with DISTINCT poses:
//       * sleeper_man   -> laying_sleeping
//       * sleeper_woman -> sleeping_idle
//   - Subtle phase-offset chest breathing so the sleeping couple feels peacefully alive
//   - Clear 2nd-floor west window looking DOWN onto Atlantic Ave + warm night window glow
// Zero external URLs, zero CDNs, zero Hebrew.

import { extractSkeletonRestPose } from "./brooklyn-animation-library.js";

export const BEDROOM_APARTMENT_BOUNDS = Object.freeze({
  buildingId: "needle-groove",
  minX: 6.75,
  maxX: 12.25,
  minZ: -9.89,
  maxZ: -2.25,
  innerMinX: 6.78,
  innerMaxX: 12.20,
  innerMinZ: -9.85,
  innerMaxZ: -2.28,
  floorY: 3.55,
  ceilingY: 6.30,
  mattressTopY: 4.11, // floorY (3.55) + double_bed_1984 mattress top (0.56)
  doorCenter: Object.freeze([11.40, 4.65, -9.90]),
  bedWorldPos: Object.freeze([10.78, 3.55, -6.05]),
  nightstandWorldPos: Object.freeze([11.48, 3.55, -7.25]),
  sleeperManPos: Object.freeze([10.84, 4.112, -6.49]),
  sleeperWomanPos: Object.freeze([10.84, 4.112, -5.61]),
  label: "2nd-Floor Bedroom Apartment",
  zoneId: "bedroom_apartment"
});

export const BEDROOM_STAIR_SPEC = Object.freeze({
  id: "bedroom-apartment-stairs",
  kind: "ramp",
  axis: "x",
  minX: 7.20,
  maxX: 11.20,
  minZ: -11.75,
  maxZ: -9.90,
  startCoord: 7.20,
  endCoord: 11.20,
  startY: 0.19,
  endY: 3.55,
  entryMinY: -0.25,
  entryMaxY: 4.30
});

// Non-overlapping landing & bedroom floor slabs (0.02m gap bridged by raised walnut threshold saddle)
export const BEDROOM_LANDING_SLAB = Object.freeze({
  id: "bedroom-apartment-landing",
  kind: "slab",
  minX: 11.15,
  maxX: 12.30,
  minZ: -11.78,
  maxZ: -9.91,
  y: 3.548,
  entryMinY: 2.80,
  entryMaxY: 4.40
});

export const BEDROOM_DOORWAY_BRIDGE_SLAB = Object.freeze({
  id: "bedroom-doorway-bridge",
  kind: "slab",
  minX: 10.75,
  maxX: 12.05,
  minZ: -10.02,
  maxZ: -9.80,
  y: 3.550,
  entryMinY: 2.80,
  entryMaxY: 4.40
});

export const BEDROOM_ROOM_SLAB = Object.freeze({
  id: "bedroom-apartment-floor",
  kind: "slab",
  minX: 6.70,
  maxX: 12.30,
  minZ: -9.89,
  maxZ: -2.20,
  y: 3.550,
  entryMinY: 2.80,
  entryMaxY: 4.40
});

export const BEDROOM_VESTIBULE_SLAB = Object.freeze({
  id: "bedroom-vestibule-floor",
  kind: "slab",
  minX: 6.50,
  maxX: 7.30,
  minZ: -11.75,
  maxZ: -10.00,
  y: 0.19,
  entryMinY: -0.3,
  entryMaxY: 0.9
});

export function isPointInBedroomApartment(x, y, z) {
  const b = BEDROOM_APARTMENT_BOUNDS;
  const feetY = y - 1.65;
  return (
    feetY >= b.floorY - 0.55 &&
    feetY <= b.ceilingY &&
    x >= b.minX &&
    x <= b.maxX &&
    z >= b.minZ &&
    z <= b.maxZ
  );
}

/**
 * Pure helper computing gentle phase-offset breathing chest scale/lift.
 */
export function computeBreathingOffset(timeSeconds = 0, phase = 0, reducedMotion = false) {
  if (reducedMotion) return { scaleY: 1, liftY: 0 };
  const t = (Number(timeSeconds) || 0) * 1.45 + (Number(phase) || 0);
  const breath = Math.sin(t) * 0.5 + 0.5;
  return {
    scaleY: 1 + breath * 0.016,
    liftY: breath * 0.008
  };
}

function makeRugTexture(THREE) {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 192;
    const ctx = canvas.getContext?.("2d");
    if (!ctx || typeof ctx.fillRect !== "function") return null;
    ctx.fillStyle = "#483546";
    ctx.fillRect(0, 0, 256, 192);
    ctx.strokeStyle = "#b89a6e";
    ctx.lineWidth = 8;
    ctx.strokeRect(12, 12, 232, 168);
    ctx.strokeStyle = "#2d4048";
    ctx.lineWidth = 5;
    ctx.strokeRect(24, 24, 208, 144);
    ctx.fillStyle = "#5f495c";
    ctx.fillRect(68, 56, 120, 80);
    ctx.strokeStyle = "#cbb084";
    ctx.lineWidth = 3;
    ctx.strokeRect(72, 60, 112, 72);
    const tex = new THREE.CanvasTexture(canvas);
    if ("colorSpace" in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  } catch {
    return null;
  }
}

function makeFramedPrintTexture(THREE) {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 96;
    const ctx = canvas.getContext?.("2d");
    if (!ctx || typeof ctx.fillRect !== "function") return null;
    ctx.fillStyle = "#dfd2bc";
    ctx.fillRect(0, 0, 128, 96);
    ctx.fillStyle = "#2a3b4c";
    ctx.fillRect(8, 8, 112, 80);
    ctx.fillStyle = "#c98b52";
    ctx.fillRect(8, 58, 112, 30);
    ctx.fillStyle = "#f4df9e";
    ctx.beginPath?.();
    ctx.arc?.(88, 30, 11, 0, Math.PI * 2);
    ctx.fill?.();
    const tex = new THREE.CanvasTexture(canvas);
    if ("colorSpace" in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  } catch {
    return null;
  }
}

function makeWoodFloorTexture(THREE) {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext?.("2d");
    if (!ctx || typeof ctx.fillRect !== "function") return null;
    for (let r = 0; r < 8; r += 1) {
      const shade = r % 3 === 0 ? 104 : r % 3 === 1 ? 116 : 94;
      ctx.fillStyle = `rgb(${shade + 22}, ${shade - 12}, ${shade - 38})`;
      ctx.fillRect(0, r * 32, 256, 32);
      ctx.fillStyle = "rgba(38, 20, 10, 0.35)";
      ctx.fillRect(0, r * 32, 256, 2);
      ctx.fillRect(((r * 97) % 200) + 24, r * 32, 2, 32);
    }
    const tex = new THREE.CanvasTexture(canvas);
    if ("colorSpace" in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 4);
    return tex;
  } catch {
    return null;
  }
}

export function createBrooklynBedroomApartment({
  THREE = null,
  parent = null,
  physics = null,
  assetLoader = null,
  animationLibrary = null,
  enabled = true,
  isGreenpointPrimary = false,
  streamManaged = false,
  disposables = null
} = {}) {
  const owned = [];
  const track = res => {
    if (res) {
      owned.push(res);
      disposables?.push?.(res);
    }
    return res;
  };

  let group = null;
  let furnishingsGroup = null;
  let furnishingsGeneration = 0;
  let furnishingsLoadPromise = null;
  let lampLight = null;
  let nightWindowGlowMat = null;
  let bedGroup = null;
  let nightstandGroup = null;
  let sleeperMan = null;
  let sleeperWoman = null;
  let disposed = false;
  let elapsed = 0;
  let nightAmount = 0.6;
  let reducedMotion = false;

  const sleepersState = {
    man: { loaded: false, clip: "laying_sleeping", position: [...BEDROOM_APARTMENT_BOUNDS.sleeperManPos] },
    woman: { loaded: false, clip: "sleeping_idle", position: [...BEDROOM_APARTMENT_BOUNDS.sleeperWomanPos] }
  };

  if (enabled && physics) {
    physics.addWalkableSurface?.(BEDROOM_VESTIBULE_SLAB);
    physics.addWalkableSurface?.(BEDROOM_STAIR_SPEC);
    physics.addWalkableSurface?.(BEDROOM_LANDING_SLAB);
    physics.addWalkableSurface?.(BEDROOM_ROOM_SLAB);
    physics.addWalkableSurface?.(BEDROOM_DOORWAY_BRIDGE_SLAB);

    // 2nd-floor bedroom perimeter colliders (keeping doorway X: 10.85..11.95 & west window clear)
    physics.setDynamicCollider?.("bedroom-wall-north-west", {
      minX: 6.70, maxX: 10.85, minZ: -10.05, maxZ: -9.76, minY: 3.50, maxY: 6.30, kind: "wall"
    });
    physics.setDynamicCollider?.("bedroom-wall-north-east", {
      minX: 11.95, maxX: 12.35, minZ: -10.05, maxZ: -9.76, minY: 3.50, maxY: 6.30, kind: "wall"
    });
    physics.setDynamicCollider?.("bedroom-bed-collider", {
      minX: 9.72, maxX: 11.82, minZ: -6.88, maxZ: -5.22, minY: 3.55, maxY: 4.95, kind: "furniture"
    });
    physics.setDynamicCollider?.("bedroom-nightstand-collider", {
      minX: 11.21, maxX: 11.76, minZ: -7.52, maxZ: -6.98, minY: 3.55, maxY: 4.30, kind: "furniture"
    });
  }

  function buildRoomShell() {
    if (!enabled || !THREE || !parent || isGreenpointPrimary) return;
    group = new THREE.Group();
    group.name = "brooklyn-bedroom-apartment";
    parent.add(group);
    furnishingsGroup = new THREE.Group();
    furnishingsGroup.name = "brooklyn-bedroom-furnishings";
    group.add(furnishingsGroup);

    const floorTex = track(makeWoodFloorTexture(THREE));
    const rugTex = track(makeRugTexture(THREE));
    const artTex = track(makeFramedPrintTexture(THREE));

    const floorMat = track(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex || null,
      roughness: 0.72,
      metalness: 0.04,
      envMapIntensity: 0.08
    }));
    const wallMat = track(new THREE.MeshStandardMaterial({
      color: 0xd9cbb8,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.04
    }));
    const walnutMat = track(new THREE.MeshStandardMaterial({
      color: 0x4d3120,
      roughness: 0.56,
      metalness: 0.04,
      envMapIntensity: 0.05
    }));
    const stairWoodMat = track(new THREE.MeshStandardMaterial({
      color: 0x624029,
      roughness: 0.78,
      metalness: 0.02
    }));
    const plasterCeilMat = track(new THREE.MeshStandardMaterial({
      color: 0xe6dccd,
      roughness: 0.96,
      envMapIntensity: 0.03
    }));

    const addBox = (name, w, h, d, x, y, z, mat) => {
      const geo = track(new THREE.BoxGeometry(w, h, d));
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = name;
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };

    // Split non-overlapping floor slabs + raised walnut threshold saddle (ZERO Z-fighting!)
    // Ground-floor vestibule slab is provided by needle-groove.glb at Y=0.19 — omit duplicate
    // coplanar box so glass stairwell doors never show moire Z-fighting.
    addBox("bedroom-landing-floor", 1.15, 0.08, 1.87, 11.725, 3.508, -10.845, stairWoodMat);
    addBox("bedroom-room-floor", 5.60, 0.08, 7.69, 9.50, 3.510, -6.045, floorMat);
    addBox("bedroom-threshold-saddle", 1.16, 0.014, 0.14, 11.40, 3.556, -9.90, walnutMat);

    // 14 solid wooden stair treads rising east (X=7.20 -> 11.20, Y=0.19 -> 3.55)
    const steps = 14;
    const stepDx = 4.0 / steps;
    const stepDy = (3.55 - 0.19) / steps;
    for (let i = 0; i < steps; i += 1) {
      const sx = 7.20 + (i + 0.5) * stepDx;
      const sy = 0.19 + (i + 1) * stepDy - 0.04;
      addBox(`bedroom-stair-step-${i}`, stepDx + 0.02, 0.08, 1.72, sx, sy, -10.875, stairWoodMat);
    }

    // Ceiling & interior walls
    addBox("bedroom-ceiling", 5.60, 0.10, 7.65, 9.50, 6.35, -6.05, plasterCeilMat);
    addBox("bedroom-wall-east", 0.12, 2.78, 7.65, 12.26, 4.94, -6.05, wallMat);
    addBox("bedroom-wall-south", 5.60, 2.78, 0.12, 9.50, 4.94, -2.26, wallMat);

    // Non-overlapping north partition wall around CLOSED bedroom doorway (X=10.85..11.95)
    addBox("bedroom-partition-left", 4.12, 2.78, 0.14, 8.79, 4.94, -9.90, wallMat);
    addBox("bedroom-partition-right", 0.36, 2.78, 0.14, 12.13, 4.94, -9.90, wallMat);
    addBox("bedroom-partition-header", 1.12, 0.62, 0.14, 11.40, 6.02, -9.90, wallMat);
    // Walnut doorway casing
    addBox("bedroom-door-trim-l", 0.08, 2.20, 0.18, 10.83, 4.65, -9.90, walnutMat);
    addBox("bedroom-door-trim-r", 0.08, 2.20, 0.18, 11.97, 4.65, -9.90, walnutMat);
    addBox("bedroom-door-trim-t", 1.22, 0.11, 0.18, 11.40, 5.725, -9.90, walnutMat);

    // Upper stairwell enclosure walls raised clear of needle-groove.glb's ground-floor liners
    // (int-liner-side-b at Z=-11.71 & int-stair-partition at Z=-9.98..-9.86) to eliminate doorway moire.
    // Omitted redundant white box at Z=-11.75: needle-groove.glb already provides a 12.32m brick north wall there (prevents moire Z-fighting).
    addBox("bedroom-stair-south-wall", 4.00, 0.21, 0.12, 9.20, 3.445, -9.90, wallMat);

    // Woven rug beside the bed
    const rugGeo = track(new THREE.PlaneGeometry(2.6, 3.2));
    rugGeo.rotateX(-Math.PI / 2);
    const rugMat = track(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rugTex || null,
      roughness: 0.96,
      metalness: 0.0
    }));
    const rug = new THREE.Mesh(rugGeo, rugMat);
    rug.name = "bedroom-woven-rug";
    rug.position.set(9.10, 3.556, -6.05);
    rug.receiveShadow = true;
    group.add(rug);

    // Framed vintage print on south wall
    addBox("bedroom-print-frame", 1.04, 0.78, 0.05, 9.6, 5.02, -2.35, walnutMat);
    const printGeo = track(new THREE.PlaneGeometry(0.92, 0.66));
    const printMat = track(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: artTex || null,
      roughness: 0.65
    }));
    const printMesh = new THREE.Mesh(printGeo, printMat);
    printMesh.name = "bedroom-framed-print";
    printMesh.position.set(9.6, 5.02, -2.385);
    printMesh.rotation.y = Math.PI;
    group.add(printMesh);

    // Cast-iron radiator beneath west window looking onto Atlantic Ave (tucked cleanly under sill)
    const radMat = track(new THREE.MeshStandardMaterial({ color: 0xbcb3a4, roughness: 0.62, metalness: 0.45 }));
    addBox("bedroom-radiator", 0.16, 0.56, 0.92, 6.96, 3.84, -7.0, radMat);

    // Semi-sheer curtains flanking the clear 2nd-floor window looking DOWN onto Atlantic Ave
    const curtainMat = track(new THREE.MeshStandardMaterial({
      color: 0xf4ead8,
      roughness: 0.92,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide
    }));
    addBox("bedroom-curtain-left", 0.04, 1.56, 0.30, 6.84, 4.95, -7.66, curtainMat);
    addBox("bedroom-curtain-right", 0.04, 1.56, 0.30, 6.84, 4.95, -6.34, curtainMat);
    addBox("bedroom-curtain-rod", 0.04, 0.04, 1.78, 6.84, 5.77, -7.0, walnutMat);

    // Subtle exterior amber window glow visible from Atlantic Ave looking UP at night
    nightWindowGlowMat = track(new THREE.MeshBasicMaterial({
      color: 0xffba63,
      transparent: true,
      opacity: 0.06 + nightAmount * 0.34,
      depthWrite: false,
      side: THREE.DoubleSide
    }));
    for (const wz of [-4.0, -7.0]) {
      const wg = track(new THREE.PlaneGeometry(1.12, 1.48));
      const wm = new THREE.Mesh(wg, nightWindowGlowMat);
      wm.name = `bedroom-ext-window-glow-${wz}`;
      wm.position.set(6.48, 4.95, wz);
      wm.rotation.y = -Math.PI * 0.5;
      group.add(wm);
    }

    // Warm dim bedside lamp glow (emissive shade + soft local halo keeps exterior <= 4 PointLights)
    const haloGeo = track(new THREE.SphereGeometry(0.24, 12, 10));
    const haloMat = track(new THREE.MeshBasicMaterial({
      color: 0xffc375,
      transparent: true,
      opacity: 0.14 + nightAmount * 0.12,
      depthWrite: false
    }));
    lampLight = new THREE.Mesh(haloGeo, haloMat);
    lampLight.name = "bedroom-lamp-soft-glow";
    lampLight.position.set(11.37, 4.45, -7.17);
    group.add(lampLight);
  }

  function orientSleeperOnBed(modelRoot, clipName, targetPos, yawOffset, headOffset = 0.96) {
    // Align sleeper EXACTLY to the Blender CLOTH-sim collider frame:
    //   head max.x -> bedWorldPos[0] + headOffset, center Z -> targetPos[2], min.y -> mattressTopY (4.112).
    modelRoot.position.set(targetPos[0], targetPos[1], targetPos[2]);
    modelRoot.rotation.set(0, yawOffset, 0);
    modelRoot.updateMatrixWorld?.(true);

    if (THREE && typeof THREE.Box3 === "function") {
      try {
        const box = new THREE.Box3().setFromObject(modelRoot);
        if (Number.isFinite(box.min.y)) {
          const desiredMinY = BEDROOM_APARTMENT_BOUNDS.mattressTopY + 0.002;
          const dy = desiredMinY - box.min.y;
          if (Math.abs(dy) < 1.2) modelRoot.position.y += dy;
          const desiredHeadX = BEDROOM_APARTMENT_BOUNDS.bedWorldPos[0] + headOffset;
          const dx = desiredHeadX - box.max.x;
          if (Math.abs(dx) < 1.5) modelRoot.position.x += dx;
          const curMidZ = (box.min.z + box.max.z) * 0.5;
          const dz = targetPos[2] - curMidZ;
          if (Math.abs(dz) < 1.2) modelRoot.position.z += dz;
        }
      } catch {}
    }
    return clipName;
  }

  function disposeObjectTreeResources(root) {
    if (!root) return;
    const seen = new Set();
    root.traverse?.(node => {
      if (node.geometry && !seen.has(node.geometry)) {
        seen.add(node.geometry);
        try { node.geometry.dispose?.(); } catch {}
      }
      if (node.material) {
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const mat of mats) {
          if (!mat || seen.has(mat)) continue;
          seen.add(mat);
          for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap", "bumpMap", "alphaMap"]) {
            const tex = mat[key];
            if (tex && !seen.has(tex)) {
              seen.add(tex);
              try { tex.dispose?.(); } catch {}
            }
          }
          try { mat.dispose?.(); } catch {}
        }
      }
    });
  }

  function disposeFurnishings() {
    furnishingsGeneration += 1;
    furnishingsLoadPromise = null;
    try { sleeperMan?.mixer?.stopAllAction?.(); } catch {}
    try { sleeperWoman?.mixer?.stopAllAction?.(); } catch {}
    sleeperMan = null;
    sleeperWoman = null;
    if (furnishingsGroup) {
      while (furnishingsGroup.children.length > 0) {
        const child = furnishingsGroup.children[0];
        furnishingsGroup.remove(child);
        disposeObjectTreeResources(child);
      }
    }
    bedGroup = null;
    nightstandGroup = null;
    sleepersState.man = {
      loaded: false,
      clip: "laying_sleeping",
      position: [...BEDROOM_APARTMENT_BOUNDS.sleeperManPos]
    };
    sleepersState.woman = {
      loaded: false,
      clip: "sleeping_idle",
      position: [...BEDROOM_APARTMENT_BOUNDS.sleeperWomanPos]
    };
  }

  async function loadFurnishings() {
    if (!enabled || !group || !furnishingsGroup || !assetLoader || disposed) return false;
    if (furnishingsLoadPromise) return furnishingsLoadPromise;
    if (bedGroup && sleeperMan && sleeperWoman) return true;
    const gen = ++furnishingsGeneration;
    const targetParent = furnishingsGroup;

    const isStale = () => disposed || gen !== furnishingsGeneration;

    const loadBed = async () => {
      try {
        const bed = await assetLoader.loadOptionalGltf?.("brooklyn-double-bed-1984");
        if (bed && !isStale()) {
          bedGroup = bed.scene || bed;
          bedGroup.name = "bedroom-double-bed-1984";
          bedGroup.position.set(...BEDROOM_APARTMENT_BOUNDS.bedWorldPos);
          bedGroup.rotation.y = -Math.PI * 0.5; // headboard flush against east wall (+X)
          targetParent.add(bedGroup);
        }
      } catch {}
    };

    const loadNightstand = async () => {
      try {
        const ns = await assetLoader.loadOptionalGltf?.("brooklyn-nightstand-1984");
        if (ns && !isStale()) {
          nightstandGroup = ns.scene || ns;
          nightstandGroup.name = "bedroom-nightstand-1984";
          nightstandGroup.position.set(...BEDROOM_APARTMENT_BOUNDS.nightstandWorldPos);
          nightstandGroup.rotation.y = -Math.PI * 0.5;
          targetParent.add(nightstandGroup);
        }
      } catch {}
    };

    // Load both brand-new sleepwear characters with DISTINCT clips!
    const loadSleeper = async ({ assetId, key, clipName, timeScale, pos, yaw, headOffset = 0.96 }) => {
      try {
        const loaded = await assetLoader.loadOptionalGltf?.(assetId);
        if (!loaded || isStale()) {
          if (!isStale()) {
            sleepersState[key] = { ...sleepersState[key], error: loaded ? "disposed" : "load-returned-null" };
          }
          return null;
        }
        const root = loaded.scene || loaded;
        root.name = `bedroom-${assetId}`;
        targetParent.add(root);

        let mixer = null;
        let action = null;
        const breathBones = [];
        const closedEyeBones = [];
        const breathScratchQ = THREE ? new THREE.Quaternion() : null;
        const breathAxisX = THREE ? new THREE.Vector3(1, 0, 0) : null;

        if (THREE && animationLibrary) {
          mixer = new THREE.AnimationMixer(root);
          // Prefer retargeted clip when a clean rest pose is available; fall back to raw clip.
          let clip = null;
          const restPose = typeof extractSkeletonRestPose === "function" ? extractSkeletonRestPose(root) : null;
          if (restPose && typeof animationLibrary.getClipForTarget === "function") {
            clip = animationLibrary.getClipForTarget(clipName, restPose);
          }
          if (!clip) clip = animationLibrary.getClip?.(clipName);
          if (clip) {
            action = mixer.clipAction(clip);
            action.setLoop?.(THREE.LoopRepeat);
            action.timeScale = timeScale;
            action.play();
            mixer.update(0.01);
          }

          let hasOrbUpper = false;
          const oculiFallback = [];
          root.traverse?.(node => {
            if (!node?.isBone) return;
            const k = String(node.name || "").replace(/[^a-z0-9]/gi, "").toLowerCase();
            if (k === "spine02" || k === "spine03") {
              breathBones.push({ bone: node, rest: node.quaternion.clone(), scale: k === "spine02" ? 0.035 : 0.055 });
            } else if (k === "claviclel" || k === "clavicler") {
              breathBones.push({ bone: node, rest: node.quaternion.clone(), scale: 0.018 });
            } else if (k === "orbicularis03l" || k === "orbicularis03r") {
              hasOrbUpper = true;
              closedEyeBones.push({ bone: node, rest: node.quaternion.clone(), sign: -1, scale: 0.52 });
            } else if (k === "orbicularis04l" || k === "orbicularis04r") {
              closedEyeBones.push({ bone: node, rest: node.quaternion.clone(), sign: 1, scale: 0.2 });
            } else if (k === "oculi01l" || k === "oculi01r") {
              oculiFallback.push({ bone: node, rest: node.quaternion.clone(), sign: 1, scale: 0.42 });
            }
          });
          if (!hasOrbUpper && oculiFallback.length > 0) {
            for (let i = 0; i < oculiFallback.length; i += 1) closedEyeBones.push(oculiFallback[i]);
          }
        }
        orientSleeperOnBed(root, clipName, pos, yaw, headOffset);
        sleepersState[key] = {
          loaded: true,
          clip: clipName,
          position: [root.position.x, root.position.y, root.position.z]
        };
        return { root, mixer, action, baseY: root.position.y, timeScale, breathBones, closedEyeBones, breathScratchQ, breathAxisX };
      } catch (err) {
        if (!isStale()) {
          sleepersState[key] = { ...sleepersState[key], error: String(err?.message || err) };
        }
        return null;
      }
    };

    furnishingsLoadPromise = Promise.all([
      loadBed(),
      loadNightstand(),
      // M37d: BOTH laying_sleeping and sleeping_idle are authored with head at Blender +Y (glTF -Z)
      // so yaw=-PI/2 aligns BOTH heads cleanly onto the +X headboard pillows.
      loadSleeper({
        assetId: "brooklyn-sleeper-man",
        key: "man",
        clipName: "laying_sleeping",
        timeScale: 0.48,
        pos: BEDROOM_APARTMENT_BOUNDS.sleeperManPos,
        yaw: -Math.PI * 0.5,
        headOffset: 0.96
      }),
      loadSleeper({
        assetId: "brooklyn-sleeper-woman",
        key: "woman",
        clipName: "sleeping_idle",
        timeScale: 0.36,
        pos: BEDROOM_APARTMENT_BOUNDS.sleeperWomanPos,
        yaw: -Math.PI * 0.5,
        headOffset: 1.04
      })
    ]).then(([, , manRes, womanRes]) => {
      if (isStale()) return false;
      sleeperMan = manRes;
      sleeperWoman = womanRes;
      furnishingsLoadPromise = null;
      return Boolean(bedGroup || sleeperMan || sleeperWoman);
    }).catch(() => {
      if (!isStale()) furnishingsLoadPromise = null;
      return false;
    });
    return furnishingsLoadPromise;
  }

  buildRoomShell();
  const readyPromise = streamManaged ? Promise.resolve(false) : loadFurnishings();

  function applySleeperPose(sleeper, phase) {
    if (!sleeper) return;
    const b = computeBreathingOffset(elapsed, phase, reducedMotion);
    // Keep root stable (no whole-body bob). Breathe on chest/spine bones.
    sleeper.root.position.y = sleeper.baseY;
    const q = sleeper.breathScratchQ;
    const axisX = sleeper.breathAxisX;
    if (q && axisX && Array.isArray(sleeper.breathBones)) {
      for (let i = 0; i < sleeper.breathBones.length; i += 1) {
        const entry = sleeper.breathBones[i];
        if (!entry?.bone?.quaternion || !entry.rest) continue;
        const amt = (b.scaleY - 1) * (entry.scale / 0.016);
        q.setFromAxisAngle(axisX, -amt);
        entry.bone.quaternion.copy(entry.rest).multiply(q);
      }
    }
    // Eyes fully closed (orbicularis/oculi fallback bones).
    if (q && axisX && Array.isArray(sleeper.closedEyeBones)) {
      for (let i = 0; i < sleeper.closedEyeBones.length; i += 1) {
        const entry = sleeper.closedEyeBones[i];
        if (!entry?.bone?.quaternion || !entry.rest) continue;
        q.setFromAxisAngle(axisX, entry.sign * entry.scale);
        entry.bone.quaternion.copy(entry.rest).multiply(q);
      }
    }
  }

  function update(dt, opts = {}) {
    if (disposed || !group) return;
    const delta = Math.min(Math.max(Number.isFinite(dt) ? dt : 0.016, 0), 0.05);
    elapsed += delta;
    if (typeof opts.nightAmount === "number") nightAmount = opts.nightAmount;
    if (typeof opts.reducedMotion === "boolean") reducedMotion = opts.reducedMotion;

    if (nightWindowGlowMat) {
      nightWindowGlowMat.opacity = 0.06 + nightAmount * 0.34;
    }
    if (lampLight?.material) {
      lampLight.material.opacity = 0.08 + nightAmount * 0.16;
    }

    if (sleeperMan?.mixer && !reducedMotion) {
      sleeperMan.mixer.update(delta);
      applySleeperPose(sleeperMan, 0.0);
    } else if (sleeperMan) {
      // Still keep eyes closed when reduced motion freezes mixer.
      sleeperMan.root.position.y = sleeperMan.baseY;
      applySleeperPose(sleeperMan, 0.0);
    }
    if (sleeperWoman?.mixer && !reducedMotion) {
      sleeperWoman.mixer.update(delta);
      applySleeperPose(sleeperWoman, 1.9);
    } else if (sleeperWoman) {
      sleeperWoman.root.position.y = sleeperWoman.baseY;
      applySleeperPose(sleeperWoman, 1.9);
    }
  }

  function getSleepersState() {
    return {
      man: { ...sleepersState.man },
      woman: { ...sleepersState.woman }
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    disposeFurnishings();
    for (const item of owned) {
      try { item?.dispose?.(); } catch {}
    }
    owned.length = 0;
    if (group?.parent) group.parent.remove(group);
    group = null;
    furnishingsGroup = null;
  }

  return {
    bounds: BEDROOM_APARTMENT_BOUNDS,
    group,
    readyPromise,
    loadFurnishings,
    disposeFurnishings,
    update,
    getSleepersState,
    isInside: (x, y, z) => isPointInBedroomApartment(x, y, z),
    dispose
  };
}
