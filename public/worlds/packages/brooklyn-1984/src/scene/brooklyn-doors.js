// Working hinged wood/glass doors for 1984 Brooklyn:
//   - Street-level stairwell door leading to the 2nd-floor piano apartment (closed by default, E toggles)
//   - 2nd-floor apartment entry door on upper landing (CLOSED by default, E toggles)
//   - 4 storefront swinging entrance doors (smooth auto-push open on walk approach OR toggle with E)
// Pure state exports stay Node-runnable with zero DOM/Three imports.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export const BROOKLYN_DOORS_VERSION = 1;
export const DOOR_OPEN_ANGLE_RAD = (88 * Math.PI) / 180;
export const DOOR_COLLIDER_OPEN_THRESHOLD = 0.38;

export const BROOKLYN_DOOR_SPECS = Object.freeze([
  Object.freeze({
    id: "stairwell-street-door",
    label: "STAIRWELL DOOR",
    kind: "manual",
    autoOpen: false,
    defaultOpen: false,
    // Empire Barber north stairwell opening: X=-6.54, Z=-11.45..-10.25, Y=0.19..2.38
    hinge: Object.freeze([-6.54, 0.19, -11.45]),
    width: 1.20,
    height: 2.18,
    thickness: 0.055,
    closedYaw: -Math.PI * 0.5, // leaf extends along +Z from -11.45 to -10.25
    swingDir: -1, // swings inward (-X) into vestibule
    color: 0x523424,
    glass: true,
    collider: Object.freeze({ minX: -6.72, maxX: -6.38, minZ: -11.45, maxZ: -10.25, minY: 0.18, maxY: 2.40, kind: "door" }),
    promptRadius: 2.2
  }),
  Object.freeze({
    id: "apartment-entry-door",
    label: "APARTMENT DOOR",
    kind: "manual",
    autoOpen: false,
    defaultOpen: false,
    // 2nd-floor upper landing partition wall at Z=-9.90, opening X=-11.95..-10.85, Y=3.55..5.72
    hinge: Object.freeze([-11.95, 3.55, -9.90]),
    width: 1.10,
    height: 2.16,
    thickness: 0.055,
    closedYaw: 0, // leaf extends along +X from -11.95 to -10.85
    swingDir: -1, // swings inward (+Z) into piano living room
    color: 0x5d3b27,
    glass: false,
    collider: Object.freeze({ minX: -11.95, maxX: -10.85, minZ: -10.08, maxZ: -9.72, minY: 3.50, maxY: 5.75, kind: "door" }),
    promptRadius: 2.25
  }),
  Object.freeze({
    id: "bedroom-stairwell-door",
    label: "BEDROOM STAIRWELL DOOR",
    kind: "manual",
    autoOpen: false,
    defaultOpen: false,
    // Needle & Groove north stairwell opening: X=+6.54, Z=-11.45..-10.25, Y=0.19..2.38
    hinge: Object.freeze([6.54, 0.19, -11.45]),
    width: 1.20,
    height: 2.18,
    thickness: 0.055,
    closedYaw: -Math.PI * 0.5,
    swingDir: 1, // swings inward (+X) into vestibule
    color: 0x523424,
    glass: true,
    collider: Object.freeze({ minX: 6.38, maxX: 6.72, minZ: -11.45, maxZ: -10.25, minY: 0.18, maxY: 2.40, kind: "door" }),
    promptRadius: 2.2
  }),
  Object.freeze({
    id: "bedroom-entry-door",
    label: "BEDROOM DOOR",
    kind: "manual",
    autoOpen: false,
    defaultOpen: false,
    // 2nd-floor upper landing partition wall at Z=-9.90, opening X=10.85..11.95, Y=3.55..5.72
    hinge: Object.freeze([11.95, 3.55, -9.90]),
    width: 1.10,
    height: 2.16,
    thickness: 0.055,
    closedYaw: Math.PI, // leaf extends along -X from 11.95 to 10.85
    swingDir: 1, // swings inward (+Z) into bedroom
    color: 0x5d3b27,
    glass: false,
    collider: Object.freeze({ minX: 10.85, maxX: 11.95, minZ: -10.08, maxZ: -9.72, minY: 3.50, maxY: 5.75, kind: "door" }),
    promptRadius: 2.25
  }),
  Object.freeze({
    id: "door-empire-barber",
    label: "EMPIRE BARBER DOOR",
    kind: "storefront",
    autoOpen: true,
    defaultOpen: false,
    hinge: Object.freeze([-6.54, 0.19, -7.80]),
    width: 1.56,
    height: 2.34,
    thickness: 0.045,
    closedYaw: -Math.PI * 0.5,
    swingDir: -1,
    color: 0x2c4b62,
    glass: true,
    collider: null, // storefront auto-pushes smoothly without obstructing walk-in
    promptRadius: 2.0
  }),
  Object.freeze({
    id: "door-corner-pharmacy",
    label: "CORNER PHARMACY DOOR",
    kind: "storefront",
    autoOpen: true,
    defaultOpen: false,
    hinge: Object.freeze([6.54, 0.19, -19.80]),
    width: 1.56,
    height: 2.34,
    thickness: 0.045,
    closedYaw: -Math.PI * 0.5,
    swingDir: 1,
    color: 0x2c5646,
    glass: true,
    collider: null,
    promptRadius: 2.0
  }),
  Object.freeze({
    id: "door-needle-groove",
    label: "NEEDLE & GROOVE DOOR",
    kind: "storefront",
    autoOpen: true,
    defaultOpen: false,
    hinge: Object.freeze([6.54, 0.19, -7.80]),
    width: 1.56,
    height: 2.34,
    thickness: 0.045,
    closedYaw: -Math.PI * 0.5,
    swingDir: 1,
    color: 0x4b3158,
    glass: true,
    collider: null,
    promptRadius: 2.0
  }),
  Object.freeze({
    id: "door-marina-diner",
    label: "MARINA DINER DOOR",
    kind: "storefront",
    autoOpen: true,
    defaultOpen: false,
    hinge: Object.freeze([6.54, 0.19, 1.18]),
    width: 1.44,
    height: 2.34,
    thickness: 0.045,
    closedYaw: -Math.PI * 0.5,
    swingDir: 1,
    color: 0x7e2f24,
    glass: true,
    collider: null,
    promptRadius: 2.0
  })
]);

export function createDoorSystemState(specs = BROOKLYN_DOOR_SPECS) {
  const doors = new Map();
  for (const spec of specs) {
    doors.set(spec.id, {
      id: spec.id,
      spec,
      isOpen: Boolean(spec.defaultOpen),
      targetAmount: spec.defaultOpen ? 1 : 0,
      openAmount: spec.defaultOpen ? 1 : 0,
      manualOverride: false
    });
  }
  return { doors };
}

export function getDoorCenterWorld(spec) {
  const [hx, hy, hz] = spec.hinge;
  const dx = Math.cos(spec.closedYaw) * spec.width * 0.5;
  const dz = -Math.sin(spec.closedYaw) * spec.width * 0.5;
  return [hx + dx, hy + spec.height * 0.5, hz + dz];
}

export function getDoorColliderSpec(entry) {
  if (!entry?.spec?.collider) return null;
  if (entry.openAmount >= DOOR_COLLIDER_OPEN_THRESHOLD) return null;
  return { ...entry.spec.collider };
}

export function toggleDoorState(system, doorId, forceOpen = undefined) {
  const entry = system?.doors?.get(doorId);
  if (!entry) return null;
  const next = typeof forceOpen === "boolean" ? forceOpen : !entry.isOpen;
  entry.isOpen = next;
  entry.targetAmount = next ? 1 : 0;
  entry.manualOverride = true;
  return { id: doorId, isOpen: next, openAmount: entry.openAmount };
}

export function stepDoorSystem(system, dt, { playerPos = null, reducedMotion = false, getDoorRateScale = null } = {}) {
  const delta = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
  const changed = [];

  for (const entry of system.doors.values()) {
    const spec = entry.spec;
    if (spec.autoOpen && Array.isArray(playerPos)) {
      const [cx, cy, cz] = getDoorCenterWorld(spec);
      const dist = Math.hypot((playerPos[0] ?? 0) - cx, (playerPos[2] ?? 0) - cz);
      const dy = Math.abs(((playerPos[1] ?? 1.65) - 1.0) - cy);
      if (dy < 1.8 && dist <= 1.75) {
        entry.targetAmount = 1;
        entry.isOpen = true;
        entry.manualOverride = false;
      } else if (!entry.manualOverride && dist > 2.4) {
        entry.targetAmount = 0;
        entry.isOpen = false;
      }
    }
    const prev = entry.openAmount;
    const isOpening = entry.targetAmount > entry.openAmount;
    const rawScale = (isOpening && typeof getDoorRateScale === "function") ? getDoorRateScale(entry.id) : 1;
    const rateScale = Number.isFinite(rawScale) && rawScale > 0 ? rawScale : 1;
    const k = reducedMotion ? 1 : (1 - Math.exp(-8.5 * rateScale * delta));
    entry.openAmount += (entry.targetAmount - entry.openAmount) * k;
    if (Math.abs(entry.openAmount - entry.targetAmount) < 0.002) {
      entry.openAmount = entry.targetAmount;
    }
    if (Math.abs(entry.openAmount - prev) > 1e-4) changed.push(entry);
  }
  return changed;
}

export function findNearestInteractableDoor(system, playerPos) {
  if (!system?.doors || !Array.isArray(playerPos)) return null;
  let best = null;
  let bestDist = Infinity;
  const px = playerPos[0] ?? 0;
  const py = (playerPos[1] ?? 1.65) - 1.0;
  const pz = playerPos[2] ?? 0;
  for (const entry of system.doors.values()) {
    const [cx, cy, cz] = getDoorCenterWorld(entry.spec);
    if (Math.abs(py - cy) > 1.75) continue;
    const d = Math.hypot(px - cx, pz - cz);
    if (d <= (entry.spec.promptRadius ?? 2.2) && d < bestDist) {
      bestDist = d;
      best = entry;
    }
  }
  return best;
}

export function createBrooklynDoorsController({
  THREE = null,
  parent = null,
  physics = null,
  enabled = true,
  isGreenpointPrimary = false,
  onDoorSwing = null,
  disposables = null
} = {}) {
  const system = createDoorSystemState(BROOKLYN_DOOR_SPECS);
  const owned = [];
  const pivots = new Map();
  let group = null;
  let disposed = false;

  const track = res => {
    if (res) {
      owned.push(res);
      disposables?.push?.(res);
    }
    return res;
  };

  if (enabled && THREE && parent && !isGreenpointPrimary) {
    group = new THREE.Group();
    group.name = "brooklyn-hinged-doors";
    parent.add(group);

    const brassMat = track(new THREE.MeshStandardMaterial({
      color: 0xd8b158,
      metalness: 0.78,
      roughness: 0.28
    }));
    const glassMat = track(new THREE.MeshStandardMaterial({
      color: 0xcfe4ee,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      roughness: 0.08,
      metalness: 0.12
    }));

    for (const spec of BROOKLYN_DOOR_SPECS) {
      const pivot = new THREE.Group();
      pivot.name = `door-pivot-${spec.id}`;
      pivot.position.set(spec.hinge[0], spec.hinge[1], spec.hinge[2]);
      pivot.rotation.y = spec.closedYaw;

      const woodMat = track(new THREE.MeshStandardMaterial({
        color: spec.color,
        roughness: 0.52,
        metalness: 0.08
      }));

      if (spec.glass) {
        const stileW = 0.12;
        const railBotH = 0.62;
        const railTopH = 0.14;
        const botGeo = track(new THREE.BoxGeometry(spec.width, railBotH, spec.thickness));
        const bot = new THREE.Mesh(botGeo, woodMat);
        bot.position.set(spec.width * 0.5, railBotH * 0.5, 0);
        pivot.add(bot);

        const topGeo = track(new THREE.BoxGeometry(spec.width, railTopH, spec.thickness));
        const top = new THREE.Mesh(topGeo, woodMat);
        top.position.set(spec.width * 0.5, spec.height - railTopH * 0.5, 0);
        pivot.add(top);

        const sideH = spec.height - railBotH - railTopH;
        const sideGeo = track(new THREE.BoxGeometry(stileW, sideH, spec.thickness));
        const sA = new THREE.Mesh(sideGeo, woodMat);
        sA.position.set(stileW * 0.5, railBotH + sideH * 0.5, 0);
        const sB = new THREE.Mesh(sideGeo, woodMat);
        sB.position.set(spec.width - stileW * 0.5, railBotH + sideH * 0.5, 0);
        pivot.add(sA, sB);

        const paneGeo = track(new THREE.BoxGeometry(spec.width - stileW * 2 - 0.004, sideH - 0.004, 0.012));
        const pane = new THREE.Mesh(paneGeo, glassMat);
        pane.position.set(spec.width * 0.5, railBotH + sideH * 0.5, 0);
        pivot.add(pane);
      } else {
        const leafGeo = track(new THREE.BoxGeometry(spec.width, spec.height, spec.thickness));
        const leaf = new THREE.Mesh(leafGeo, woodMat);
        leaf.position.set(spec.width * 0.5, spec.height * 0.5, 0);
        pivot.add(leaf);
        // Subtle recessed wood door panel trim on both sides
        const trimGeo = track(new THREE.BoxGeometry(spec.width * 0.72, spec.height * 0.36, spec.thickness + 0.016));
        const trimMat = track(new THREE.MeshStandardMaterial({ color: 0x452b1b, roughness: 0.62 }));
        const tTop = new THREE.Mesh(trimGeo, trimMat);
        tTop.position.set(spec.width * 0.5, spec.height * 0.70, 0);
        const tBot = new THREE.Mesh(trimGeo, trimMat);
        tBot.position.set(spec.width * 0.5, spec.height * 0.28, 0);
        pivot.add(tTop, tBot);
      }

      // Brass handles on both sides of the door leaf
      const handleGeo = track(new THREE.BoxGeometry(0.11, 0.032, spec.thickness + 0.095));
      const handle = new THREE.Mesh(handleGeo, brassMat);
      handle.position.set(spec.width - 0.16, 1.02, 0);
      pivot.add(handle);

      group.add(pivot);
      pivots.set(spec.id, pivot);
    }
  }

  function syncPhysicsColliders() {
    if (!physics?.setDynamicCollider || isGreenpointPrimary) return;
    for (const entry of system.doors.values()) {
      if (!entry.spec.collider) continue;
      physics.setDynamicCollider(entry.id, getDoorColliderSpec(entry));
    }
  }

  if (enabled && !isGreenpointPrimary) {
    syncPhysicsColliders();
  }

  function toggleDoor(doorId, forceOpen = undefined) {
    const res = toggleDoorState(system, doorId, forceOpen);
    if (res && typeof onDoorSwing === "function") {
      onDoorSwing(res.id, res.isOpen);
    }
    return res;
  }

  function update(dt, { playerPos = null, reducedMotion = false, getDoorRateScale = null } = {}) {
    if (disposed || !enabled || isGreenpointPrimary) return;
    stepDoorSystem(system, dt, { playerPos, reducedMotion, getDoorRateScale });
    for (const entry of system.doors.values()) {
      const pivot = pivots.get(entry.id);
      if (pivot) {
        pivot.rotation.y = entry.spec.closedYaw + entry.spec.swingDir * entry.openAmount * DOOR_OPEN_ANGLE_RAD;
      }
    }
    syncPhysicsColliders();
  }

  function getOpenAmount(doorId) {
    return system.doors.get(doorId)?.openAmount ?? 0;
  }

  function getPrompt(playerPos) {
    if (!enabled || isGreenpointPrimary) return null;
    const entry = findNearestInteractableDoor(system, playerPos);
    if (!entry) return null;
    const label = entry.isOpen ? `CLOSE ${entry.spec.label}` : `OPEN ${entry.spec.label}`;
    return {
      id: `door-${entry.id}`,
      label,
      keyHint: "E",
      onTrigger: () => toggleDoor(entry.id)
    };
  }

  function dispose() {
    if (disposed) return 0;
    disposed = true;
    if (physics?.setDynamicCollider) {
      for (const entry of system.doors.values()) {
        if (entry.spec.collider) physics.setDynamicCollider(entry.id, null);
      }
    }
    if (group && parent) parent.remove(group);
    let count = 0;
    for (const res of owned) {
      try { res.dispose?.(); count += 1; } catch {}
    }
    owned.length = 0;
    pivots.clear();
    return count;
  }

  return {
    enabled: Boolean(enabled && !isGreenpointPrimary),
    system,
    toggleDoor,
    getOpenAmount,
    getPrompt,
    update,
    dispose
  };
}
