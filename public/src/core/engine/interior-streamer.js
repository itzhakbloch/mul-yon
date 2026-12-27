// Pure, Node-runnable door-masked interior streaming state machine.
// Keeps structural walls/floors/colliders permanently loaded while lazily
// loading and grace-disposing heavy furnishings/actors behind closed doors.
//
// States: unloaded -> loading -> loaded -> grace -> unloaded
// Default unloadGraceMs = 25000 prevents shader-recompile stutters on quick
// trips down and back up the stairs.
// Zero DOM, zero WebGL, zero external URLs, zero innerHTML, zero Hebrew.

export const STREAMER_STATES = Object.freeze({
  UNLOADED: "unloaded",
  LOADING: "loading",
  LOADED: "loaded",
  GRACE: "grace"
});

export const DEFAULT_UNLOAD_GRACE_MS = 25000;
export const DEFAULT_LOADING_DOOR_RATE_SCALE = 0.42;

/**
 * Create a reusable door-masked apartment/interior streamer.
 */
export function createInteriorStreamer({
  defaultUnloadGraceMs = DEFAULT_UNLOAD_GRACE_MS,
  loadingDoorRateScale = DEFAULT_LOADING_DOOR_RATE_SCALE,
  onTransition = null
} = {}) {
  const zones = new Map();
  const doorToZones = new Map();
  let disposed = false;

  const emitTransition = (zone, from, to, nowMs) => {
    zone.history.push({ from, to, nowMs });
    if (zone.history.length > 32) zone.history.shift();
    if (typeof onTransition === "function") {
      try { onTransition({ id: zone.id, from, to, nowMs }); } catch {}
    }
  };

  function setState(zone, next, nowMs) {
    if (zone.state === next) return;
    const prev = zone.state;
    zone.state = next;
    emitTransition(zone, prev, next, nowMs);
  }

  function registerZone({
    id,
    doorIds = [],
    prewarmed = false,
    unloadGraceMs = defaultUnloadGraceMs,
    isInsideOrApproach = () => false,
    load = null,
    dispose = null
  } = {}) {
    if (!id || typeof id !== "string") {
      throw new Error("createInteriorStreamer.registerZone: id is required");
    }
    const normalizedDoors = Array.isArray(doorIds) ? doorIds.filter(d => typeof d === "string" && d) : [];
    const graceMs = Number.isFinite(unloadGraceMs) && unloadGraceMs >= 0
      ? unloadGraceMs
      : defaultUnloadGraceMs;
    const initialState = prewarmed ? STREAMER_STATES.LOADED : STREAMER_STATES.UNLOADED;
    const zone = {
      id,
      doorIds: normalizedDoors,
      prewarmed: Boolean(prewarmed),
      unloadGraceMs: graceMs,
      isInsideOrApproach: typeof isInsideOrApproach === "function" ? isInsideOrApproach : () => false,
      load: typeof load === "function" ? load : async () => {},
      dispose: typeof dispose === "function" ? dispose : () => {},
      state: initialState,
      graceStartedAt: null,
      loadPromise: null,
      loadGeneration: 0,
      loadCount: prewarmed ? 1 : 0,
      disposeCount: 0,
      graceCancelCount: 0,
      history: [{ from: null, to: initialState, nowMs: 0 }]
    };
    zones.set(id, zone);
    for (const doorId of normalizedDoors) {
      let list = doorToZones.get(doorId);
      if (!list) {
        list = [];
        doorToZones.set(doorId, list);
      }
      if (!list.includes(id)) list.push(id);
    }
    return zone;
  }

  function requestLoad(id, nowMs = 0) {
    if (disposed) return Promise.resolve(false);
    const zone = zones.get(id);
    if (!zone) return Promise.resolve(false);
    if (zone.prewarmed) return Promise.resolve(true);

    if (zone.state === STREAMER_STATES.GRACE) {
      zone.graceStartedAt = null;
      zone.graceCancelCount += 1;
      setState(zone, STREAMER_STATES.LOADED, nowMs);
      return Promise.resolve(true);
    }
    if (zone.state === STREAMER_STATES.LOADED) {
      return Promise.resolve(true);
    }
    if (zone.state === STREAMER_STATES.LOADING && zone.loadPromise) {
      return zone.loadPromise;
    }

    const gen = ++zone.loadGeneration;
    setState(zone, STREAMER_STATES.LOADING, nowMs);
    zone.graceStartedAt = null;
    zone.loadCount += 1;

    let loadResult;
    try {
      loadResult = zone.load();
    } catch (err) {
      loadResult = Promise.reject(err);
    }
    const promise = Promise.resolve(loadResult)
      .then(() => {
        if (disposed || zone.loadGeneration !== gen) return false;
        zone.loadPromise = null;
        if (zone.state === STREAMER_STATES.LOADING) {
          setState(zone, STREAMER_STATES.LOADED, nowMs);
        }
        return true;
      })
      .catch(() => {
        if (disposed || zone.loadGeneration !== gen) return false;
        zone.loadPromise = null;
        if (zone.state === STREAMER_STATES.LOADING) {
          setState(zone, STREAMER_STATES.UNLOADED, nowMs);
        }
        return false;
      });
    zone.loadPromise = promise;
    return promise;
  }

  function notifyDoorInteraction(doorId, nowMs = 0) {
    if (disposed || !doorId) return [];
    const zoneIds = doorToZones.get(doorId);
    if (!zoneIds || zoneIds.length === 0) return [];
    const started = [];
    for (const id of zoneIds) {
      const zone = zones.get(id);
      if (!zone || zone.prewarmed) continue;
      if (zone.state === STREAMER_STATES.UNLOADED || zone.state === STREAMER_STATES.GRACE) {
        requestLoad(id, nowMs);
        started.push(id);
      }
    }
    return started;
  }

  function forceDisposeZone(zone, nowMs) {
    zone.loadGeneration += 1;
    zone.loadPromise = null;
    zone.graceStartedAt = null;
    try { zone.dispose(); } catch {}
    zone.disposeCount += 1;
    setState(zone, STREAMER_STATES.UNLOADED, nowMs);
  }

  function update(nowMs = 0, playerPos = null) {
    if (disposed) return;
    const t = Number.isFinite(nowMs) ? nowMs : 0;
    for (const zone of zones.values()) {
      if (zone.prewarmed) continue;
      const near = Array.isArray(playerPos) ? Boolean(zone.isInsideOrApproach(playerPos)) : false;
      if (near) {
        if (zone.state === STREAMER_STATES.UNLOADED) {
          requestLoad(zone.id, t);
        } else if (zone.state === STREAMER_STATES.GRACE) {
          zone.graceStartedAt = null;
          zone.graceCancelCount += 1;
          setState(zone, STREAMER_STATES.LOADED, t);
        }
      } else {
        if (zone.state === STREAMER_STATES.LOADED) {
          zone.graceStartedAt = t;
          setState(zone, STREAMER_STATES.GRACE, t);
        } else if (zone.state === STREAMER_STATES.GRACE) {
          if (zone.graceStartedAt === null) {
            zone.graceStartedAt = t;
          } else if ((t - zone.graceStartedAt) >= zone.unloadGraceMs) {
            forceDisposeZone(zone, t);
          }
        }
      }
    }
  }

  function getDoorOpenRateScale(doorId) {
    if (disposed || !doorId) return 1.0;
    const zoneIds = doorToZones.get(doorId);
    if (!zoneIds || zoneIds.length === 0) return 1.0;
    for (const id of zoneIds) {
      const zone = zones.get(id);
      if (zone && !zone.prewarmed && zone.state === STREAMER_STATES.LOADING) {
        return loadingDoorRateScale;
      }
    }
    return 1.0;
  }

  function getZoneState(id) {
    const zone = zones.get(id);
    if (!zone) return null;
    return {
      id: zone.id,
      state: zone.state,
      prewarmed: zone.prewarmed,
      unloadGraceMs: zone.unloadGraceMs,
      graceStartedAt: zone.graceStartedAt,
      loadCount: zone.loadCount,
      disposeCount: zone.disposeCount,
      graceCancelCount: zone.graceCancelCount,
      history: zone.history.slice()
    };
  }

  function getSnapshot() {
    const out = {};
    for (const zone of zones.values()) {
      out[zone.id] = {
        state: zone.state,
        prewarmed: zone.prewarmed,
        unloadGraceMs: zone.unloadGraceMs,
        graceStartedAt: zone.graceStartedAt,
        loadCount: zone.loadCount,
        disposeCount: zone.disposeCount,
        graceCancelCount: zone.graceCancelCount
      };
    }
    return out;
  }

  function disposeAll(nowMs = 0) {
    if (disposed) return;
    disposed = true;
    for (const zone of zones.values()) {
      if (!zone.prewarmed && zone.state !== STREAMER_STATES.UNLOADED) {
        forceDisposeZone(zone, nowMs);
      }
    }
    zones.clear();
    doorToZones.clear();
  }

  return {
    registerZone,
    requestLoad,
    notifyDoorInteraction,
    update,
    getDoorOpenRateScale,
    getZoneState,
    getSnapshot,
    disposeAll
  };
}
