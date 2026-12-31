// Shared GLB cast spawning, animation library, pharmacy window browser clone,
// and opt-in ?tune=smoker dev tuner wiring for the Brooklyn scene adapter.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import {
  createBrooklynAnimationLibrary,
  extractSkeletonRestPose
} from "./brooklyn-animation-library.js";
import {
  applyDistinctOutfitTint,
  BROOKLYN_GLB_CAST_SPECS,
  BROOKLYN_GLB_SKIP_PROCEDURAL_IDS,
  BROOKLYN_VINYL_CRATE_OBSTACLE,
  attachGlbCharacterLife,
  computeBlinkAmount,
  createOldManCrossingState,
  shouldWantBrooklynCastSpec
} from "./brooklyn-cast-glb.js";
import {
  collectSidewalkObstacles,
  createGlbPedestrianPlacer,
  createGlbPedestrianSteerer,
  disposeGlbPedestrian
} from "./brooklyn-glb-pedestrian.js";
import { getBrooklynPropColliders } from "./brooklyn-props-glb.js";

const MAX_LOAD_RETRY_MS = 16000;
const MAX_REFRESH_RETRY_MS = MAX_LOAD_RETRY_MS;

export function createBrooklynSceneCast({
  THREE,
  SkeletonUtils,
  exteriorGroup,
  data,
  actors,
  parallelBlock,
  streetScene,
  assetLoader,
  streamScheduler = null,
  contactShadowMaterial,
  contactShadowGeometry,
  disposables,
  proceduralRenderer,
  isDisposed,
  getAtmosphereFx,
  getObserverPosition = null,
  coarsePointer = false,
  maxAnisotropy = 0
}) {
  // Shared GLB cast (Blender 5.3 + MPFB 2.0.18 characters). Matching procedural
  // rigs are skipped during buildActors in GLB mode so no duplicates exist.
  // One shared animation library (animations.glb) loads once per scene.
  const glbPedestrianSpecs = BROOKLYN_GLB_CAST_SPECS;
  const useGlbPedestrians = !proceduralRenderer && Boolean(assetLoader);
  const glbSkipIds = useGlbPedestrians ? new Set(BROOKLYN_GLB_SKIP_PROCEDURAL_IDS) : null;
  const glbPedestrians = [];
  const castEntries = [];
  let libraryWasLoaded = false;
  const getGlbPedestrians = () => glbPedestrians;
  const animationLibrary = useGlbPedestrians
    ? createBrooklynAnimationLibrary({ THREE, assetLoader })
    : null;
  if (animationLibrary) {
    animationLibrary.load().catch(() => false);
  }
  const extraSidewalkObstacles = useGlbPedestrians
    ? [
        BROOKLYN_VINYL_CRATE_OBSTACLE,
        ...getBrooklynPropColliders({
          parallelOffsetX: parallelBlock ? parallelBlock.offsetX : 0,
          isGreenpointPrimary: String(data.id || "").includes("greenpoint"),
          includeAlley: Boolean(parallelBlock)
        }),
        ...glbPedestrianSpecs
          .filter(spec => spec.static && !spec.indoor && !spec.seated)
          .map(spec => ({
            kind: "glb-static-npc",
            id: spec.label,
            x: spec.worldX,
            z: spec.worldZ,
            halfX: 0.22,
            halfZ: 0.22,
            radius: 0.24
          }))
      ]
    : null;
  const sidewalkObstacles = useGlbPedestrians
    ? collectSidewalkObstacles(data, { excludeIds: glbSkipIds, extraObstacles: extraSidewalkObstacles })
    : null;

  // Max 1 concurrent in-flight load keeps streaming staggered and avoids bursts.
  const maxConcurrentLoads = 1;
  void coarsePointer; // reserved: staggered policy is always 1-at-a-time for safety.

  function clearExternalHooksForSpec(spec) {
    if (!spec) return;
    if (spec.role === "smoker") {
      actors.setExternalSmokerTip?.(null, null);
    }
    if (spec.role === "crossing-elder") {
      actors.setExternalCrossingGuard?.(null);
    }
    const fx = getAtmosphereFx?.();
    if (spec.hasHandCoffeeCup && fx) {
      fx.setCoffeeOrigin?.(null);
    }
  }

  function disposeWrapperResources(wrapper) {
    if (!wrapper) return;
    // Dispose only owned (non-shared) resources created for this instance (props,
    // mounted meshes). Shared GLB prototype geometries/materials/textures and the
    // shared contact shadow material/geometry are intentionally not disposed here.
    disposeGlbPedestrian(THREE, wrapper);
  }

  function removePedestrianEntry(entry) {
    if (!entry?.wrapper) return;
    // Hide wrapper before detaching to avoid stale visual artifacts.
    entry.wrapper.visible = false;
    const idx = glbPedestrians.indexOf(entry.pedestrianRecord);
    if (idx >= 0) glbPedestrians.splice(idx, 1);
    clearExternalHooksForSpec(entry.spec);
    disposeWrapperResources(entry.wrapper);
    // Dispose + clear this entry's own disposables (instance-owned props, cloned
    // materials/geometries) without touching shared assets (contact shadow
    // material/geometry, shared GLB prototype geometries/materials).
    for (const resource of entry.disposables) {
      if (resource && typeof resource.dispose === "function") resource.dispose();
    }
    entry.disposables.length = 0;
    if (entry.wrapper.parent) entry.wrapper.parent.remove(entry.wrapper);
    entry.wrapper = null;
    entry.pedestrianRecord = null;
    entry.needsLibraryClips = false;
    clearRefreshRetry(entry);
  }

  function unloadEntry(entry) {
    if (!entry) return;
    entry.needsLibraryClips = false;
    clearRefreshRetry(entry);
    if (entry.loading) {
      // Mark for discard when the in-flight load resolves.
      entry.cancelled = true;
      entry.wanted = false;
      return;
    }
    if (entry.wrapper) {
      removePedestrianEntry(entry);
    }
    entry.wanted = false;
    entry.loaded = false;
  }

  function makePedestrianRecord(spec, wrapper, steerer, crossingState, spawnX, spawnY, spawnZ, spawnYaw) {
    return {
      label: spec.label,
      wrapper,
      patrolId: spec.static ? null : (spec.patrolId || null),
      defaultClip: spec.defaultClip || null,
      strideCadenceScale: spec.strideCadenceScale || 1,
      static: Boolean(spec.static),
      steerer,
      crossingState,
      x: spawnX,
      y: Number.isFinite(spec.worldY) ? spawnY : null,
      z: spawnZ,
      yaw: spawnYaw
    };
  }

  function mountLoadedWrapper(entry, wrapper) {
    const spec = entry.spec;
    const life = attachGlbCharacterLife(THREE, wrapper, spec, { disposables: entry.disposables });
    if (spec.role === "smoker" && life?.emberMesh) {
      actors.setExternalSmokerTip?.(life.emberMesh, wrapper.userData.getSmokePuffAmount);
    }
    const atmosphereFx = getAtmosphereFx?.();
    if (spec.hasHandCoffeeCup && (life?.coffeeSteamOrigin || life?.coffeeCupMesh) && atmosphereFx) {
      const steamWorld = new THREE.Vector3();
      const steamNode = life.coffeeSteamOrigin || life.coffeeCupMesh;
      const yOffset = life.coffeeSteamOrigin ? 0 : 0.085;
      atmosphereFx.setCoffeeOrigin(out => {
        if (!wrapper.visible || !steamNode) return null;
        steamNode.getWorldPosition(steamWorld);
        out[0] = steamWorld.x;
        out[1] = steamWorld.y + yOffset;
        out[2] = steamWorld.z;
        return out;
      });
    }
    if (entry.crossingState && spec.role === "crossing-elder") {
      const crossingPosScratch = [entry.crossingState.x, entry.spawnY, entry.crossingState.z];
      const crossingSnapScratch = { position: crossingPosScratch, phase: entry.crossingState.phase };
      actors.setExternalCrossingGuard?.(() => {
        crossingPosScratch[0] = entry.crossingState.x;
        crossingPosScratch[1] = streetScene.streetSurfaceY(entry.crossingState.x);
        crossingPosScratch[2] = entry.crossingState.z;
        crossingSnapScratch.phase = entry.crossingState.phase;
        return crossingSnapScratch;
      });
    }
    wrapper.rotation.y = entry.spawnYaw;
    wrapper.visible = true;
    exteriorGroup.add(wrapper);
    const record = makePedestrianRecord(
      spec,
      wrapper,
      entry.steerer,
      entry.crossingState,
      entry.spawnX,
      entry.spawnY,
      entry.spawnZ,
      entry.spawnYaw
    );
    entry.wrapper = wrapper;
    entry.pedestrianRecord = record;
    entry.loaded = true;
    entry.needsLibraryClips = Boolean(
      animationLibrary
      && typeof animationLibrary.isLoaded === "function"
      && !animationLibrary.isLoaded()
      && (wrapper.userData?.jointCount || 0) > 0
    );
    clearRefreshRetry(entry);
    glbPedestrians.push(record);
  }

  function noteLoadFailure(entry) {
    entry.failed = true;
    entry.retryCount = (entry.retryCount || 0) + 1;
    // 1s -> 2s -> 4s -> 8s -> 16s (cap).
    const backoffMs = Math.min(MAX_LOAD_RETRY_MS, 1000 * (2 ** Math.min(entry.retryCount - 1, 4)));
    entry.nextRetryMs = Date.now() + backoffMs;
  }

  function clearLoadFailure(entry) {
    entry.failed = false;
    entry.retryCount = 0;
    entry.nextRetryMs = 0;
  }

  function clearRefreshRetry(entry) {
    entry.refreshRetryCount = 0;
    entry.nextRefreshRetryMs = 0;
  }

  function noteRefreshRetry(entry, nowMs) {
    entry.refreshRetryCount = (entry.refreshRetryCount || 0) + 1;
    // 2s -> 4s -> 8s -> 16s (cap).
    const backoffMs = Math.min(MAX_REFRESH_RETRY_MS, 2000 * (2 ** Math.min(entry.refreshRetryCount - 1, 3)));
    entry.nextRefreshRetryMs = nowMs + backoffMs;
  }

  // Remount an already-mounted wrapper whose prototype prepared before the
  // shared animation library loaded, so instantiateGlbPedestrian binds the
  // refreshed clip map and grounding/stride metrics cleanly. Instance-owned
  // disposables are released by removePedestrianEntry before remounting.
  function remountEntryWithRefreshedClips(entry) {
    Promise.resolve()
      .then(() => (typeof entry.placer?.refreshClips === "function" ? entry.placer.refreshClips() : false))
      .then(ok => {
        if (!ok || isDisposed() || entry.cancelled || !entry.wanted || !entry.wrapper) return null;
        if (typeof entry.placer?.createPedestrian !== "function") return null;
        const old = entry.wrapper;
        const px = old.position.x;
        const py = old.position.y;
        const pz = old.position.z;
        const ry = old.rotation.y;
        return entry.placer.createPedestrian({
          x: px,
          y: py,
          z: pz,
          yawOffset: entry.spec.yawOffset || 0
        }).then(fresh => ({ fresh, old, px, py, pz, ry }));
      })
      .then(result => {
        if (!result) return;
        const { fresh, old, px, py, pz, ry } = result;
        if (!fresh) return;
        if (isDisposed() || entry.cancelled || !entry.wanted || entry.wrapper !== old) {
          disposeGlbPedestrian(THREE, fresh);
          return;
        }
        removePedestrianEntry(entry);
        mountLoadedWrapper(entry, fresh);
        fresh.position.set(px, py, pz);
        fresh.rotation.y = ry;
        if (entry.pedestrianRecord) {
          entry.pedestrianRecord.x = px;
          entry.pedestrianRecord.z = pz;
          entry.pedestrianRecord.yaw = ry;
          if (Number.isFinite(entry.pedestrianRecord.y)) entry.pedestrianRecord.y = py;
        }
        // refreshClips() succeeded: prototype now carries the library overlay.
        entry.needsLibraryClips = false;
        clearRefreshRetry(entry);
      })
      .catch(() => {})
      .finally(() => {
        entry.remounting = false;
      });
  }

  function startLoad(entry) {
    if (!entry || entry.loading || entry.loaded || entry.remounting || !entry.placer) return;
    // Clean up any previous wrapper/record to avoid leaking stale references
    // into the scene-wide disposables on every remount.
    if (entry.wrapper) {
      removePedestrianEntry(entry);
    }
    entry.loading = true;
    entry.cancelled = false;
    entry.failed = false;
    let request;
    try {
      request = entry.placer.createPedestrian({
        x: entry.spawnX,
        y: entry.spawnY,
        z: entry.spawnZ,
        yawOffset: entry.spec.yawOffset || 0
      });
    } catch (error) {
      request = Promise.reject(error);
    }
    Promise.resolve(request).then(wrapper => {
      entry.loading = false;
      if (isDisposed()) {
        clearLoadFailure(entry);
        if (wrapper) disposeGlbPedestrian(THREE, wrapper);
        return;
      }
      if (entry.cancelled || !entry.wanted) {
        clearLoadFailure(entry);
        if (wrapper) disposeGlbPedestrian(THREE, wrapper);
        return;
      }
      if (!wrapper) {
        noteLoadFailure(entry);
        console.warn(`[brooklyn] ${entry.spec.label} GLB unavailable; keeping empty slot.`);
        return;
      }
      clearLoadFailure(entry);
      mountLoadedWrapper(entry, wrapper);
    }).catch(error => {
      entry.loading = false;
      noteLoadFailure(entry);
      if (entry.cancelled || isDisposed()) return;
      console.warn(`[brooklyn] ${entry.spec.label} GLB setup failed.`, error);
    });
  }

  function getObserverXZ() {
    if (typeof getObserverPosition !== "function") return null;
    const pos = getObserverPosition();
    if (Array.isArray(pos)) {
      return Number.isFinite(pos[0]) && Number.isFinite(pos[2]) ? { x: pos[0], z: pos[2] } : null;
    }
    if (pos && typeof pos === "object") {
      const x = Number(pos.x);
      const z = Number(pos.z);
      return Number.isFinite(x) && Number.isFinite(z) ? { x, z } : null;
    }
    return null;
  }

  if (useGlbPedestrians) {
    for (const spec of glbPedestrianSpecs) {
      const placer = createGlbPedestrianPlacer({
        THREE,
        assetLoader,
        animationLibrary,
        defaultClip: spec.defaultClip || null,
        yawOffset: spec.yawOffset || 0,
        enabled: true,
        scheduler: streamScheduler,
        assetId: spec.assetId,
        targetHeight: spec.targetHeight,
        name: `${spec.label}-pedestrian`,
        estimatedBytes: spec.estimatedBytes,
        contactShadowMaterial,
        contactShadowGeometry,
        maxAnisotropy,
        coarsePointer
      });

      const hasWorldAnchor = Number.isFinite(spec.worldX) && Number.isFinite(spec.worldZ);
      const patrol = spec.patrolId ? (actors.patrolPeople || []).find(p => p.id === spec.patrolId) : null;
      const staticPerson = (spec.static && !hasWorldAnchor) ? (data.people || []).find(p => p.id === spec.staticPersonId) : null;
      if (!spec.static && !hasWorldAnchor && !patrol) {
        console.warn(`[brooklyn] ${spec.label} patrol "${spec.patrolId}" not found; skipping GLB pedestrian.`);
        placer.dispose();
        continue;
      }
      if (spec.static && !hasWorldAnchor && !staticPerson) {
        console.warn(`[brooklyn] ${spec.label} person "${spec.staticPersonId}" not found; skipping GLB pedestrian.`);
        placer.dispose();
        continue;
      }
      // worldX/worldZ spawn-anchor: only switch to live position if minimal and clean;
      // falling back to patrol/static person prevents duplicated/erratic spawns.
      const rawSpawnX = hasWorldAnchor ? spec.worldX : (patrol ? patrol.currentX : staticPerson.position[0]);
      const rawSpawnZ = hasWorldAnchor ? spec.worldZ : (patrol ? patrol.currentZ : staticPerson.position[2]);
      const crossingState = spec.crossingRoute
        ? createOldManCrossingState(spec.crossingRoute)
        : null;
      const steerer = (!spec.static && !crossingState)
        ? createGlbPedestrianSteerer({
            id: spec.patrolId || spec.label,
            side: Number.isFinite(spec.side) ? spec.side : (rawSpawnX < 0 ? -1 : 1),
            startX: rawSpawnX,
            startZ: rawSpawnZ,
            corridorMinZ: spec.corridorMinZ,
            corridorMaxZ: spec.corridorMaxZ,
            initialDirection: Number.isFinite(spec.initialDirection) ? spec.initialDirection : (patrol?.direction ?? -1),
            speed: Number.isFinite(spec.speed) ? spec.speed : (patrol?.patrol?.speed || 0.8),
            config: Number.isFinite(spec.pedRadius) ? { pedRadius: spec.pedRadius } : null,
            obstacles: sidewalkObstacles
          })
        : null;
      const spawnX = crossingState ? crossingState.x : (steerer ? steerer.x : rawSpawnX);
      const spawnZ = crossingState ? crossingState.z : (steerer ? steerer.z : rawSpawnZ);
      const spawnY = Number.isFinite(spec.worldY) ? spec.worldY : streetScene.streetSurfaceY(spawnX);
      const spawnYaw = crossingState
        ? crossingState.yaw
        : (steerer
          ? steerer.yaw
          : (Number.isFinite(spec.yaw) ? spec.yaw : (((staticPerson?.rotationY ?? 0) * Math.PI) / 180)));

      castEntries.push({
        spec,
        placer,
        steerer,
        crossingState,
        spawnX,
        spawnY,
        spawnZ,
        spawnYaw,
        wrapper: null,
        pedestrianRecord: null,
        wanted: false,
        loading: false,
        loaded: false,
        failed: false,
        retryCount: 0,
        nextRetryMs: 0,
        needsLibraryClips: false,
        refreshRetryCount: 0,
        nextRefreshRetryMs: 0,
        remounting: false,
        cancelled: false,
        // Per-entry scoped collector for instance-owned disposables (props, cloned
        // materials/geometries) so they are disposed + cleared on unload instead of
        // accumulating in the scene-wide `disposables` array on every remount.
        disposables: []
      });
    }
  }

  function updateStreaming(nowMs = Date.now()) {
    if (!useGlbPedestrians || castEntries.length === 0) return;
    const observer = getObserverXZ();
    if (!observer) return;

    let inFlight = 0;
    for (let i = 0; i < castEntries.length; i += 1) {
      const entry = castEntries[i];
      const wanted = shouldWantBrooklynCastSpec(entry.spec, observer.x, observer.z, entry.wanted);
      // If wanted flips true while already loading, reset cancelled so the load
      // can actually complete and mount the entry.
      if (wanted && entry.loading && entry.cancelled) {
        entry.cancelled = false;
      }
      entry.wanted = wanted;
      if (!wanted && (entry.loaded || entry.loading)) {
        unloadEntry(entry);
      }
      if (entry.loading || entry.remounting) inFlight += 1;
      // Leaving observer range resets backoff so re-entry retries immediately.
      if (!entry.wanted && !entry.loading && (entry.failed || entry.retryCount > 0)) {
        clearLoadFailure(entry);
      }
      if (!entry.wanted && !entry.loading && (entry.refreshRetryCount > 0 || entry.nextRefreshRetryMs > 0)) {
        clearRefreshRetry(entry);
      }
    }

    for (let i = 0; i < castEntries.length && inFlight < maxConcurrentLoads; i += 1) {
      const entry = castEntries[i];
      // Failed in-range entries stay put until their backoff elapses, then
      // retry in place without leaving/re-entering observer range.
      if (entry.failed && nowMs < (entry.nextRetryMs || 0)) continue;
      if (entry.wanted && !entry.loaded && !entry.loading && !entry.remounting) {
        startLoad(entry);
        inFlight += 1;
      }
    }

    // Recover mounted instances whose prototype prepared before the shared
    // animation library loaded. Exponential backoff 2s -> 4s -> 8s -> 16s while
    // the library stays unavailable; reset promptly once the library is loaded.
    if (animationLibrary) {
      const libraryLoaded = typeof animationLibrary.isLoaded === "function" && animationLibrary.isLoaded();
      if (libraryLoaded && !libraryWasLoaded) {
        for (let i = 0; i < castEntries.length; i += 1) clearRefreshRetry(castEntries[i]);
      }
      libraryWasLoaded = libraryLoaded;
      for (let i = 0; i < castEntries.length; i += 1) {
        const entry = castEntries[i];
        if (!entry.needsLibraryClips || !entry.loaded || !entry.wrapper) continue;
        if (!entry.wanted || entry.loading || entry.remounting || entry.cancelled) continue;
        if (nowMs < (entry.nextRefreshRetryMs || 0)) continue;
        if (!libraryLoaded) {
          noteRefreshRetry(entry, nowMs);
        } else {
          // Library is ready: avoid a tight remount loop on unexpected failures.
          entry.nextRefreshRetryMs = nowMs + 2000;
        }
        entry.remounting = true;
        remountEntryWithRefreshedClips(entry);
      }
    }
  }

  // Zero-extra-VRAM GLB clone replacing the low-poly procedural mannequin outside Corner Pharmacy window.
  let pharmacyBrowserWrap = null;
  let pharmacyBrowserMixer = null;
  let pharmacyBrowserAction = null;
  let pharmacyBrowserTried = false;
  let pharmacyBrowserBlink = null;
  function mountPharmacyBrowserClone(srcRoot, liveScale) {
    const cloned = SkeletonUtils.clone(srcRoot);
    if (liveScale && cloned.scale && typeof cloned.scale.setScalar === "function") {
      cloned.scale.setScalar(liveScale);
    }
    // Hide Blender's handheld CoffeeCup_Hand (and remove any legacy procedural cup)
    // so the pharmacy browser clone never carries a cup at the window.
    const toRemove = [];
    cloned.traverse?.(node => {
      if (node?.name === "CoffeeCup_Hand") node.visible = false;
      else if (node?.name === "woman-casual-coffee-cup") toRemove.push(node);
    });
    for (const node of toRemove) node.parent?.remove?.(node);
    const restPose = typeof extractSkeletonRestPose === "function" ? extractSkeletonRestPose(cloned) : null;
    const clip = (restPose && typeof animationLibrary.getClipForTarget === "function")
      ? animationLibrary.getClipForTarget("standing_idle", restPose)
      : animationLibrary.getClip?.("standing_idle");
    if (!clip) return false;
    // Distinct from the Marina diner watcher (red top): navy top, slate pants,
    // darker hair. Cloned materials are registered for disposal.
    applyDistinctOutfitTint(cloned, {
      top: [0.09, 0.32, 0.88],
      pants: [0.38, 0.42, 0.50],
      hair: [0.55, 0.46, 0.40]
    }, disposables);
    const wrap = new THREE.Group();
    wrap.name = "pharmacy-window-browser-glb";
    wrap.position.set(6.18, 0.18, -15.6);
    wrap.rotation.y = Math.PI * 0.5;
    wrap.add(cloned);
    exteriorGroup.add(wrap);
    const mixer = new THREE.AnimationMixer(cloned);
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
    mixer.update(0);

    // Minimal gentle blink (orbicularis fallback) for the browser clone.
    const blinkBones = [];
    const blinkScratchQ = new THREE.Quaternion();
    const blinkAxisX = new THREE.Vector3(1, 0, 0);
    cloned.traverse?.(node => {
      if (!node?.isBone) return;
      const key = String(node.name || "").replace(/[^a-z0-9]/gi, "").toLowerCase();
      if (key === "orbicularis03l" || key === "orbicularis03r") {
        blinkBones.push({ bone: node, rest: node.quaternion.clone(), sign: -1, scale: 0.52 });
      } else if (key === "orbicularis04l" || key === "orbicularis04r") {
        blinkBones.push({ bone: node, rest: node.quaternion.clone(), sign: 1, scale: 0.2 });
      }
    });
    pharmacyBrowserBlink = blinkBones.length > 0 ? { bones: blinkBones, q: blinkScratchQ, axisX: blinkAxisX, seed: 2.7 } : null;

    pharmacyBrowserWrap = wrap;
    pharmacyBrowserMixer = mixer;
    pharmacyBrowserAction = action;
    return true;
  }

  function tryMountPharmacyBrowser() {
    if (isDisposed() || proceduralRenderer || pharmacyBrowserTried || !SkeletonUtils?.clone || !animationLibrary?.isLoaded?.()) return;
    const hit = glbPedestrians.find(g => g.label === "woman_casual");
    const liveSrc = hit?.wrapper?.userData?.instance || hit?.wrapper?.children?.[0] || null;
    if (!liveSrc) return;
    pharmacyBrowserTried = true;
    // Clone from the UNPOSED cached GLB root when available. Cloning the live
    // instance copied her mid-`drinking` bone pose (raised left arm, cup-grip
    // fingers, torso lean); tracks missing from standing_idle kept that pose,
    // which read as a twisted left arm/hand.
    const loadRoot = assetLoader && typeof assetLoader.loadOptionalGltf === "function"
      ? assetLoader.loadOptionalGltf("brooklyn-woman-casual").catch(() => null)
      : Promise.resolve(null);
    Promise.resolve(loadRoot).then(root => {
      if (isDisposed()) return;
      try {
        const liveScale = liveSrc.scale?.x && liveSrc.scale.x > 0 ? liveSrc.scale.x : 1;
        if (root && mountPharmacyBrowserClone(root, liveScale)) return;
        mountPharmacyBrowserClone(liveSrc, liveScale);
      } catch {
        pharmacyBrowserTried = false;
        pharmacyBrowserBlink = null;
      }
    }).catch(() => {
      pharmacyBrowserTried = false;
    });
  }

  // Opt-in ?tune=smoker dev tuner: lazy import only when the query asks for it,
  // so normal play pays zero parse/DOM cost for brooklyn-smoker-tuner.js.
  let smokerTuner = null;
  let smokerTunerWanted = null;
  function tryMountSmokerTuner() {
    if (isDisposed() || smokerTuner) return;
    if (smokerTunerWanted === null) {
      try {
        smokerTunerWanted = typeof location !== "undefined"
          && typeof location.search === "string"
          && new URLSearchParams(location.search).get("tune") === "smoker";
      } catch {
        smokerTunerWanted = false;
      }
    }
    if (!smokerTunerWanted) return;
    const frank = glbPedestrians.find(g => g.label === "man_smoker");
    if (!frank?.wrapper) return;
    import("./brooklyn-smoker-tuner.js").then(mod => {
      if (isDisposed() || smokerTuner || !mod?.mountSmokerTuner) return;
      smokerTuner = mod.mountSmokerTuner({
        getTargetWrapper: () => glbPedestrians.find(g => g.label === "man_smoker")?.wrapper || null
      });
    }).catch(() => {});
  }

  function update(delta, simTime, isReducedMotion) {
    updateStreaming();
    tryMountPharmacyBrowser();
    tryMountSmokerTuner();
    if (pharmacyBrowserMixer && pharmacyBrowserAction) {
      pharmacyBrowserAction.timeScale = isReducedMotion ? 0 : 1;
      pharmacyBrowserMixer.update(Math.min(0.05, Math.max(0, delta || 0)));
      if (pharmacyBrowserBlink && !isReducedMotion) {
        const blink = computeBlinkAmount(simTime, pharmacyBrowserBlink.seed, false);
        const bones = pharmacyBrowserBlink.bones;
        for (let i = 0; i < bones.length; i += 1) {
          const b = bones[i];
          pharmacyBrowserBlink.q.setFromAxisAngle(pharmacyBrowserBlink.axisX, b.sign * blink * b.scale);
          b.bone.quaternion.copy(b.rest).multiply(pharmacyBrowserBlink.q);
        }
      } else if (pharmacyBrowserBlink && isReducedMotion) {
        const bones = pharmacyBrowserBlink.bones;
        for (let i = 0; i < bones.length; i += 1) {
          bones[i].bone.quaternion.copy(bones[i].rest);
        }
      }
    }
  }

  function dispose(safeDispose) {
    safeDispose(() => smokerTuner?.dispose?.());
    smokerTuner = null;
    safeDispose(() => {
      for (const entry of castEntries) {
        entry.wanted = false;
        entry.cancelled = true;
        if (entry.wrapper) removePedestrianEntry(entry);
        entry.loading = false;
      }
      glbPedestrians.length = 0;
    });
    safeDispose(() => {
      if (pharmacyBrowserMixer) pharmacyBrowserMixer.stopAllAction();
    });
    pharmacyBrowserMixer = null;
    pharmacyBrowserAction = null;
    safeDispose(() => {
      if (pharmacyBrowserWrap?.parent) {
        pharmacyBrowserWrap.parent.remove(pharmacyBrowserWrap);
      }
    });
    pharmacyBrowserWrap = null;
    pharmacyBrowserBlink = null;
    safeDispose(() => {
      for (const entry of castEntries) entry.placer?.dispose?.();
    });
    castEntries.length = 0;
  }

  return {
    glbPedestrians,
    getGlbPedestrians,
    animationLibrary,
    // Exposed for unit testing of the streaming/load state machine.
    startLoad,
    updateStreaming,
    getCastEntries: () => castEntries,
    update,
    dispose
  };
}
