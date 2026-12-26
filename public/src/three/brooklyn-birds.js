// Brooklyn wildlife birds: Rock Pigeons, House Sparrows (Atlantic Ave), and
// Herring Gulls (Greenpoint waterfront/pier).
// Pure flock AI & anchor specs are Node-runnable with zero DOM/WebGL/Three imports.
// Three.js loader clones 3 shared base GLBs via SkeletonUtils and swaps tiny
// 256px diffuse textures for pigeon color variants (zero duplicated geometry).
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export const BIRD_ASSET_IDS = Object.freeze({
  pigeon: "brooklyn-bird-nyc-pigeon",
  sparrow: "brooklyn-bird-house-sparrow",
  gull: "brooklyn-bird-herring-gull"
});

export const BIRD_VARIANT_TEXTURE_IDS = Object.freeze({
  dark: Object.freeze({
    body: "brooklyn-bird-pigeon-dark-albedo",
    feathers: "brooklyn-bird-pigeon-dark-feathers"
  }),
  pied: Object.freeze({
    body: "brooklyn-bird-pigeon-pied-albedo",
    feathers: "brooklyn-bird-pigeon-pied-feathers"
  })
});

export const BIRD_BEHAVIOR = Object.freeze({
  playerStartleRadius: 3.0,
  vehicleStartleRadius: 4.5,
  takeoffDuration: 1.2,
  flightDuration: 4.8,
  landDuration: 1.3,
  cruiseAltitude: 15.2, // Clears 12-14m Brooklyn rooftops cleanly.
  maxStrutRadius: 0.24,
  sidewalkMinAbsX: 5.80,
  sidewalkMaxAbsX: 6.26
});

// Pure verified anchor specs (Atlantic Ave street coords; Greenpoint pier coords).
export const BROOKLYN_BIRD_ANCHORS = Object.freeze([
  // Atlantic Ave pigeons (7: mixed classic / dark / pied variants, kept cleanly inside flat sidewalk away from curb)
  Object.freeze({ id: "pigeon-01", street: "atlantic", species: "pigeon", variant: "classic", x: -5.94, z: 12.2, yaw: 0.9, mode: "ground" }),
  Object.freeze({ id: "pigeon-02", street: "atlantic", species: "pigeon", variant: "dark", x: -5.96, z: 14.1, yaw: -1.2, mode: "ground" }),
  Object.freeze({ id: "pigeon-03", street: "atlantic", species: "pigeon", variant: "pied", x: 5.92, z: 13.4, yaw: -2.1, mode: "ground" }),
  Object.freeze({ id: "pigeon-04", street: "atlantic", species: "pigeon", variant: "classic", x: 5.92, z: -13.1, yaw: 2.4, mode: "ground" }),
  Object.freeze({ id: "pigeon-05", street: "atlantic", species: "pigeon", variant: "dark", x: -5.92, z: -24.5, yaw: 0.5, mode: "ground" }),
  Object.freeze({ id: "pigeon-06", street: "atlantic", species: "pigeon", variant: "pied", x: 5.92, z: -25.4, yaw: -0.7, mode: "ground" }),
  Object.freeze({ id: "pigeon-07", street: "atlantic", species: "pigeon", variant: "classic", x: -5.92, z: 18.8, yaw: 1.6, mode: "ground" }),
  // Atlantic Ave sparrows (4 near trees & stoops)
  Object.freeze({ id: "sparrow-01", street: "atlantic", species: "sparrow", variant: "classic", x: 5.85, z: 10.9, yaw: -1.4, mode: "ground" }),
  Object.freeze({ id: "sparrow-02", street: "atlantic", species: "sparrow", variant: "classic", x: -5.85, z: -1.4, yaw: 1.1, mode: "ground" }),
  Object.freeze({ id: "sparrow-03", street: "atlantic", species: "sparrow", variant: "classic", x: 5.85, z: -10.7, yaw: -2.6, mode: "ground" }),
  Object.freeze({ id: "sparrow-04", street: "atlantic", species: "sparrow", variant: "classic", x: -5.85, z: -21.1, yaw: 0.4, mode: "ground" }),
  // Greenpoint Ave waterfront/pier herring gulls (5: 3 soaring, 2 perched on pier edges)
  Object.freeze({ id: "gull-01", street: "greenpoint", species: "gull", variant: "classic", x: -1.5, z: -55.0, y: 6.4, orbitRadius: 7.2, orbitSpeed: 0.34, orbitPhase: 0.0, mode: "soar" }),
  Object.freeze({ id: "gull-02", street: "greenpoint", species: "gull", variant: "classic", x: 3.2, z: -58.5, y: 7.9, orbitRadius: 8.6, orbitSpeed: -0.28, orbitPhase: 2.1, mode: "soar" }),
  Object.freeze({ id: "gull-03", street: "greenpoint", species: "gull", variant: "classic", x: 0.8, z: -52.5, y: 5.8, orbitRadius: 6.0, orbitSpeed: 0.39, orbitPhase: 4.3, mode: "soar" }),
  Object.freeze({ id: "gull-04", street: "greenpoint", species: "gull", variant: "classic", x: 4.8, z: -46.6, y: 0.10, yaw: -2.4, mode: "ground" }),
  Object.freeze({ id: "gull-05", street: "greenpoint", species: "gull", variant: "classic", x: -4.8, z: -47.2, y: 0.10, yaw: 0.8, mode: "ground" })
]);

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function deterministicPhase(index) {
  const s = Math.sin((index + 1) * 12.9898) * 43758.5453;
  return s - Math.floor(s);
}

function resolveGroundY(anchor, x, streetSurfaceY) {
  if (Number.isFinite(anchor.y)) return anchor.y;
  return typeof streetSurfaceY === "function" ? streetSurfaceY(x) : 0.18;
}

/**
 * Build pure simulation state for the Brooklyn bird flock.
 */
export function createBirdFlockState({
  anchors = BROOKLYN_BIRD_ANCHORS,
  parallelOffsetX = 0,
  isGreenpointPrimary = false,
  streetSurfaceY = null
} = {}) {
  const birds = [];
  for (let i = 0; i < anchors.length; i += 1) {
    const a = anchors[i];
    let offsetX = 0;
    if (a.street === "greenpoint") {
      offsetX = isGreenpointPrimary ? 0 : parallelOffsetX;
    } else if (isGreenpointPrimary) {
      continue;
    }
    const anchorX = a.x + offsetX;
    const anchorZ = a.z;
    const anchorY = resolveGroundY(a, a.x, streetSurfaceY);
    const seed = deterministicPhase(i);
    birds.push({
      id: a.id,
      species: a.species,
      variant: a.variant || "classic",
      street: a.street,
      mode: a.mode || "ground",
      anchorX,
      anchorY,
      anchorZ,
      baseYaw: a.yaw ?? 0,
      orbitRadius: a.orbitRadius ?? 0,
      orbitSpeed: a.orbitSpeed ?? 0,
      orbitPhase: a.orbitPhase ?? 0,
      x: a.mode === "soar" ? anchorX + Math.cos(a.orbitPhase ?? 0) * (a.orbitRadius ?? 0) : anchorX,
      y: anchorY,
      z: a.mode === "soar" ? anchorZ + Math.sin(a.orbitPhase ?? 0) * (a.orbitRadius ?? 0) : anchorZ,
      yaw: a.yaw ?? 0,
      state: a.mode === "soar" ? "flap_glide" : "peck",
      stateTime: seed * 2.5,
      stateDuration: 2.2 + seed * 2.8,
      flightArcRadius: 4.5 + seed * 3.5,
      flightDir: seed > 0.5 ? 1 : -1,
      strutTargetX: anchorX,
      strutTargetZ: anchorZ,
      strutSeed: i * 17 + 3
    });
  }
  return { birds, simTime: 0 };
}

function nextStrutTarget(bird) {
  bird.strutSeed += 1;
  const ang = deterministicPhase(bird.strutSeed) * Math.PI * 2;
  const dist = 0.12 + deterministicPhase(bird.strutSeed + 5) * (BIRD_BEHAVIOR.maxStrutRadius - 0.12);
  let tx = bird.anchorX + Math.cos(ang) * dist;
  const tz = bird.anchorZ + Math.sin(ang) * dist;
  if (bird.street === "atlantic") {
    const sign = bird.anchorX >= 0 ? 1 : -1;
    const clampedAbs = clamp(Math.abs(tx), BIRD_BEHAVIOR.sidewalkMinAbsX, BIRD_BEHAVIOR.sidewalkMaxAbsX);
    tx = sign * clampedAbs;
  }
  bird.strutTargetX = tx;
  bird.strutTargetZ = tz;
}

/**
 * Step every bird's AI state machine in place (zero per-frame allocations).
 */
export function stepBirdFlockState(flock, dt, {
  playerPos = null,
  vehiclePos = null,
  reducedMotion = false
} = {}) {
  if (!flock || !Array.isArray(flock.birds)) return flock;
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
  flock.simTime += step;

  const px = Array.isArray(playerPos) ? playerPos[0] : (Number.isFinite(playerPos?.x) ? playerPos.x : Infinity);
  const py = Array.isArray(playerPos) ? playerPos[1] : (Number.isFinite(playerPos?.y) ? playerPos.y : 0);
  const pz = Array.isArray(playerPos) ? playerPos[2] : (Number.isFinite(playerPos?.z) ? playerPos.z : Infinity);
  const vx = Array.isArray(vehiclePos) ? vehiclePos[0] : (Number.isFinite(vehiclePos?.x) ? vehiclePos.x : Infinity);
  const vz = Array.isArray(vehiclePos) ? vehiclePos[2] : (Number.isFinite(vehiclePos?.z) ? vehiclePos.z : Infinity);

  const pStartleSq = BIRD_BEHAVIOR.playerStartleRadius * BIRD_BEHAVIOR.playerStartleRadius;
  const vStartleSq = BIRD_BEHAVIOR.vehicleStartleRadius * BIRD_BEHAVIOR.vehicleStartleRadius;

  for (let i = 0; i < flock.birds.length; i += 1) {
    const b = flock.birds[i];

    // Soaring gulls orbit smoothly over the harbor pier.
    if (b.mode === "soar") {
      if (reducedMotion) {
        b.state = "peck"; // Calm static glide/perch freeze under reducedMotion.
        continue;
      }
      b.state = "flap_glide";
      b.orbitPhase += b.orbitSpeed * step;
      const nx = b.anchorX + Math.cos(b.orbitPhase) * b.orbitRadius;
      const nz = b.anchorZ + Math.sin(b.orbitPhase) * b.orbitRadius;
      const tx = -Math.sin(b.orbitPhase) * b.orbitSpeed;
      const tz = Math.cos(b.orbitPhase) * b.orbitSpeed;
      b.x = nx;
      b.z = nz;
      b.y = b.anchorY + Math.sin(flock.simTime * 0.65 + i) * 0.45;
      // glTF birds face +Z forward (atan2(dx, dz)).
      b.yaw = Math.atan2(tx, tz);
      continue;
    }

    // Reduced motion keeps grounded birds calm on their safe anchors (zero startle flight).
    if (reducedMotion) {
      b.state = "peck";
      b.x = b.anchorX;
      b.y = b.anchorY;
      b.z = b.anchorZ;
      b.yaw = b.baseYaw;
      continue;
    }

    b.stateTime += step;

    // Check player & vehicle startle trigger while grounded.
    if (b.state === "peck" || b.state === "walk_bob") {
      const pdx = b.x - px;
      const pdz = b.z - pz;
      const pdy = b.y - py;
      const pDistSq = pdx * pdx + pdz * pdz + (pdy * pdy * 0.15);
      const vdx = b.x - vx;
      const vdz = b.z - vz;
      const vDistSq = vdx * vdx + vdz * vdz;
      if (pDistSq < pStartleSq || vDistSq < vStartleSq) {
        b.state = "takeoff";
        b.stateTime = 0;
        b.stateDuration = BIRD_BEHAVIOR.takeoffDuration;
        // Flee radially away from threat if possible.
        if (vDistSq < vStartleSq && Number.isFinite(vx)) {
          b.yaw = Math.atan2(vdx || 0.2, vdz || 0.2);
        } else if (Number.isFinite(px)) {
          b.yaw = Math.atan2(pdx || 0.2, pdz || 0.2);
        }
        continue;
      }
    }

    if (b.state === "peck") {
      b.y = b.anchorY;
      if (b.stateTime >= b.stateDuration) {
        b.state = "walk_bob";
        b.stateTime = 0;
        b.stateDuration = 1.6 + deterministicPhase(b.strutSeed + 9) * 1.6;
        nextStrutTarget(b);
      }
    } else if (b.state === "walk_bob") {
      const dx = b.strutTargetX - b.x;
      const dz = b.strutTargetZ - b.z;
      const d = Math.hypot(dx, dz);
      const speed = b.species === "sparrow" ? 0.34 : 0.24;
      if (d > 0.02) {
        const move = Math.min(d, speed * step);
        b.x += (dx / d) * move;
        b.z += (dz / d) * move;
        b.yaw = Math.atan2(dx, dz);
      }
      b.y = b.anchorY;
      if (b.stateTime >= b.stateDuration || d <= 0.02) {
        b.state = "peck";
        b.stateTime = 0;
        b.stateDuration = 2.4 + deterministicPhase(b.strutSeed + 13) * 2.6;
      }
    } else if (b.state === "takeoff") {
      const u = clamp(b.stateTime / Math.max(0.1, b.stateDuration), 0, 1);
      const ease = u * u;
      b.y = b.anchorY + ease * 4.2;
      b.x += Math.sin(b.yaw) * (1.8 * u * step);
      b.z += Math.cos(b.yaw) * (1.8 * u * step);
      if (u >= 1) {
        b.state = "flap_glide";
        b.stateTime = 0;
        b.stateDuration = BIRD_BEHAVIOR.flightDuration;
      }
    } else if (b.state === "flap_glide") {
      const u = clamp(b.stateTime / Math.max(0.1, b.stateDuration), 0, 1);
      const arcAngle = u * Math.PI * 2 * b.flightDir;
      const climb = Math.sin(u * Math.PI);
      const targetY = b.anchorY + 4.2 + climb * (BIRD_BEHAVIOR.cruiseAltitude - 4.2);
      const r = b.flightArcRadius * Math.sin(u * Math.PI);
      const nx = b.anchorX + Math.sin(arcAngle) * r;
      const nz = b.anchorZ + (1 - Math.cos(arcAngle)) * r * 0.5;
      const dx = nx - b.x;
      const dz = nz - b.z;
      b.x = nx;
      b.z = nz;
      b.y = targetY;
      if (dx * dx + dz * dz > 1e-6) b.yaw = Math.atan2(dx, dz);
      if (u >= 1) {
        b.state = "land";
        b.stateTime = 0;
        b.stateDuration = BIRD_BEHAVIOR.landDuration;
      }
    } else if (b.state === "land") {
      const u = clamp(b.stateTime / Math.max(0.1, b.stateDuration), 0, 1);
      const smooth = u * u * (3 - 2 * u);
      b.x += (b.anchorX - b.x) * Math.min(1, step * 5);
      b.z += (b.anchorZ - b.z) * Math.min(1, step * 5);
      b.y = b.anchorY + (1 - smooth) * 4.2;
      if (u >= 1) {
        b.x = b.anchorX;
        b.y = b.anchorY;
        b.z = b.anchorZ;
        b.yaw = b.baseYaw;
        b.state = "peck";
        b.stateTime = 0;
        b.stateDuration = 3.0 + deterministicPhase(b.strutSeed + 21) * 2.0;
      }
    }
  }
  return flock;
}

function swapBirdVariantTextures(root, variantTexPair, ownedMaterials) {
  if (!root || !variantTexPair) return;
  root.traverse?.(node => {
    if (!node?.isMesh || !node.material) return;
    const isFeather = (node.material.alphaTest || 0) > 0
      || /feather/i.test(node.material.name || "");
    const nextMap = isFeather ? variantTexPair.feathers : variantTexPair.body;
    if (!nextMap) return;
    const cloned = typeof node.material.clone === "function" ? node.material.clone() : node.material;
    if (cloned !== node.material) {
      cloned.map = nextMap;
      cloned.needsUpdate = true;
      node.material = cloned;
      ownedMaterials.push(cloned);
    }
  });
}

function findClip(clips, name) {
  if (!Array.isArray(clips)) return null;
  return clips.find(c => c?.name === name) || clips.find(c => String(c?.name || "").toLowerCase().includes(name)) || null;
}

/**
 * Create the Three.js Brooklyn birds controller.
 * Cleanly returns a no-op controller when `enabled` is false (`?renderer=procedural`).
 */
export function createBrooklynBirdsController({
  THREE = null,
  SkeletonUtils = null,
  parent = null,
  assetLoader = null,
  enabled = true,
  streetSurfaceY = null,
  parallelOffsetX = 0,
  isGreenpointPrimary = false,
  disposables = null
} = {}) {
  const flock = createBirdFlockState({
    parallelOffsetX,
    isGreenpointPrimary,
    streetSurfaceY
  });

  if (!enabled || !THREE || !parent || !assetLoader) {
    return {
      enabled: false,
      ready: false,
      flock,
      load: async () => false,
      update: (_dt, opts = {}) => stepBirdFlockState(flock, _dt, opts),
      getState: () => ({ enabled: false, ready: false, count: 0 }),
      dispose: () => 0
    };
  }

  const rootGroup = new THREE.Group();
  rootGroup.name = "brooklyn-birds";
  parent.add(rootGroup);

  const entries = [];
  const ownedMaterials = [];
  const ownedTextures = [];
  let disposed = false;
  let ready = false;

  async function loadVariantTexture(assetId) {
    const entry = assetLoader.resolveAssetEntry?.(assetId);
    if (!entry?.url || typeof THREE.TextureLoader !== "function") return null;
    try {
      const loader = new THREE.TextureLoader();
      const tex = await new Promise((resolve, reject) => {
        loader.load(entry.url, resolve, undefined, reject);
      });
      if (disposed) {
        tex?.dispose?.();
        return null;
      }
      tex.flipY = false;
      if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      ownedTextures.push(tex);
      return tex;
    } catch {
      return null;
    }
  }

  async function load() {
    if (disposed) return false;
    await assetLoader.loadProvenance?.();
    if (disposed) return false;

    const [pigeonBase, sparrowBase, gullBase, darkBody, darkFeath, piedBody, piedFeath] = await Promise.all([
      assetLoader.loadOptionalGltf?.(BIRD_ASSET_IDS.pigeon),
      assetLoader.loadOptionalGltf?.(BIRD_ASSET_IDS.sparrow),
      assetLoader.loadOptionalGltf?.(BIRD_ASSET_IDS.gull),
      loadVariantTexture(BIRD_VARIANT_TEXTURE_IDS.dark.body),
      loadVariantTexture(BIRD_VARIANT_TEXTURE_IDS.dark.feathers),
      loadVariantTexture(BIRD_VARIANT_TEXTURE_IDS.pied.body),
      loadVariantTexture(BIRD_VARIANT_TEXTURE_IDS.pied.feathers)
    ]);
    if (disposed) return false;

    const baseBySpecies = {
      pigeon: pigeonBase,
      sparrow: sparrowBase,
      gull: gullBase
    };
    const variantMaps = {
      dark: darkBody || darkFeath ? { body: darkBody, feathers: darkFeath } : null,
      pied: piedBody || piedFeath ? { body: piedBody, feathers: piedFeath } : null
    };

    const cloneFn = typeof SkeletonUtils?.clone === "function"
      ? SkeletonUtils.clone
      : obj => obj.clone(true);

    for (const bird of flock.birds) {
      const base = baseBySpecies[bird.species];
      if (!base) continue;
      const instance = cloneFn(base);
      instance.name = `bird-${bird.id}`;
      instance.position.set(bird.x, bird.y, bird.z);
      instance.rotation.y = bird.yaw;
      if (bird.species === "pigeon" && bird.variant !== "classic" && variantMaps[bird.variant]) {
        swapBirdVariantTextures(instance, variantMaps[bird.variant], ownedMaterials);
      }
      rootGroup.add(instance);

      const clips = Array.isArray(base.animations) ? base.animations : [];
      const mixer = typeof THREE.AnimationMixer === "function" ? new THREE.AnimationMixer(instance) : null;
      const actions = new Map();
      if (mixer) {
        for (const clipName of ["peck", "walk_bob", "takeoff", "flap_glide", "land"]) {
          const clip = findClip(clips, clipName);
          if (!clip) continue;
          const act = mixer.clipAction(clip);
          if (clipName === "takeoff" || clipName === "land") {
            act.setLoop(THREE.LoopOnce, 1);
            act.clampWhenFinished = true;
          } else {
            act.setLoop(THREE.LoopRepeat, Infinity);
          }
          actions.set(clipName, act);
        }
      }
      const initialAct = actions.get(bird.state);
      if (initialAct) initialAct.play();

      const meshes = [];
      instance.traverse?.(node => { if (node?.isMesh) meshes.push(node); });
      entries.push({
        bird,
        instance,
        meshes,
        shadowsEnabled: true,
        mixer,
        actions,
        activeClip: initialAct ? bird.state : null
      });
    }
    ready = entries.length > 0;
    return ready;
  }

  function update(dt, { playerPos = null, vehiclePos = null, reducedMotion = false, onStartle = null } = {}) {
    if (disposed) return;
    stepBirdFlockState(flock, dt, { playerPos, vehiclePos, reducedMotion });
    if (!ready) return;

    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    for (let i = 0; i < entries.length; i += 1) {
      const e = entries[i];
      const b = e.bird;
      e.instance.position.set(b.x, b.y, b.z);
      e.instance.rotation.y = b.yaw;
      // Distance-based shadow culling on tiny birds beyond 18m from player.
      if (Array.isArray(playerPos) && e.meshes && e.meshes.length > 0) {
        const dx = b.x - (playerPos[0] ?? 0);
        const dz = b.z - (playerPos[2] ?? 0);
        const wantShadow = (dx * dx + dz * dz) <= 324;
        if (wantShadow !== e.shadowsEnabled) {
          e.shadowsEnabled = wantShadow;
          for (let m = 0; m < e.meshes.length; m += 1) e.meshes[m].castShadow = wantShadow;
        }
      }
      if (e.mixer) {
        if (e.activeClip !== b.state) {
          if (b.state === "takeoff" && typeof onStartle === "function") {
            onStartle(b.species);
          }
          const next = e.actions.get(b.state);
          const prev = e.activeClip ? e.actions.get(e.activeClip) : null;
          if (next) {
            next.reset();
            next.fadeIn?.(0.14);
            next.play();
            prev?.fadeOut?.(0.14);
            e.activeClip = b.state;
          }
        }
        e.mixer.update(reducedMotion ? 0 : step);
      }
    }
  }

  function dispose() {
    if (disposed) return 0;
    disposed = true;
    let count = 0;
    for (const e of entries) {
      e.mixer?.stopAllAction?.();
      e.mixer?.uncacheRoot?.(e.instance);
      rootGroup.remove(e.instance);
      count += 1;
    }
    entries.length = 0;
    for (const mat of ownedMaterials) {
      mat?.dispose?.();
      count += 1;
    }
    ownedMaterials.length = 0;
    for (const tex of ownedTextures) {
      tex?.dispose?.();
      count += 1;
    }
    ownedTextures.length = 0;
    parent.remove?.(rootGroup);
    return count;
  }

  if (Array.isArray(disposables)) {
    disposables.push({ dispose });
  }

  return {
    enabled: true,
    get ready() { return ready; },
    flock,
    load,
    update,
    getState: () => ({
      enabled: true,
      ready,
      count: entries.length,
      states: flock.birds.map(b => ({ id: b.id, species: b.species, variant: b.variant, state: b.state, y: Math.round(b.y * 100) / 100 }))
    }),
    dispose
  };
}
