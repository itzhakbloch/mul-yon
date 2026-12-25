// Compact local planar mirror helper (off-axis Kooima projection via Three.js
// WebGLRenderTarget — Reflector.js is not vendored). Renders only when the
// player is inside the owning room, within distance, and on the front side of
// the mirror. During the reflection pass ONLY, toggles playerBody.setMirrorMode(true)
// inside a try/finally block so the full player body (including head) reflects
// while first-person cameras never clip their own head.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export const MIRROR_DEFAULT_MAX_DISTANCE = 7.5;

/**
 * Pure culling predicate: true only when player/camera are inside `roomBounds`
 * (when provided), within `maxDistance`, and strictly on the mirror's front side.
 */
export function shouldRenderMirror({
  playerPos = null,
  cameraPos = null,
  mirrorCenter = null,
  mirrorNormal = null,
  roomBounds = null,
  maxDistance = MIRROR_DEFAULT_MAX_DISTANCE
} = {}) {
  if (!cameraPos || !mirrorCenter || !mirrorNormal) return false;
  const cx = Array.isArray(cameraPos) ? cameraPos[0] : cameraPos.x;
  const cy = Array.isArray(cameraPos) ? cameraPos[1] : cameraPos.y;
  const cz = Array.isArray(cameraPos) ? cameraPos[2] : cameraPos.z;
  const mx = Array.isArray(mirrorCenter) ? mirrorCenter[0] : mirrorCenter.x;
  const my = Array.isArray(mirrorCenter) ? mirrorCenter[1] : mirrorCenter.y;
  const mz = Array.isArray(mirrorCenter) ? mirrorCenter[2] : mirrorCenter.z;
  const nx = Array.isArray(mirrorNormal) ? mirrorNormal[0] : mirrorNormal.x;
  const ny = Array.isArray(mirrorNormal) ? mirrorNormal[1] : mirrorNormal.y;
  const nz = Array.isArray(mirrorNormal) ? mirrorNormal[2] : mirrorNormal.z;

  if (![cx, cy, cz, mx, my, mz, nx, ny, nz].every(Number.isFinite)) return false;

  // Room-active culling (allow slight doorway margin).
  if (roomBounds) {
    const px = playerPos ? (Array.isArray(playerPos) ? playerPos[0] : playerPos.x) : cx;
    const pz = playerPos ? (Array.isArray(playerPos) ? playerPos[2] : playerPos.z) : cz;
    const pad = 0.65;
    if (
      px < roomBounds.innerMinX - pad ||
      px > roomBounds.innerMaxX + pad ||
      pz < roomBounds.innerMinZ - pad ||
      pz > roomBounds.innerMaxZ + pad
    ) {
      return false;
    }
  }

  const dx = cx - mx;
  const dy = cy - my;
  const dz = cz - mz;
  const nLen = Math.hypot(nx, ny, nz);
  if (nLen < 1e-6) return false;
  const distAlongNormal = (dx * nx + dy * ny + dz * nz) / nLen;
  if (distAlongNormal <= 0.05) return false; // camera behind or touching mirror plane

  const dist = Math.hypot(dx, dy, dz);
  return dist <= (Number.isFinite(maxDistance) && maxDistance > 0 ? maxDistance : MIRROR_DEFAULT_MAX_DISTANCE);
}

/**
 * Pure off-axis planar reflection virtual camera solver (zero allocations when
 * `out` is provided). Returns `{ active, position, lookAt, up, left, right, bottom, top, near, far }`.
 */
export function computeMirrorFrustumCamera({
  cameraPos,
  mirrorCenter,
  mirrorNormal,
  mirrorUp = [0, 1, 0],
  width = 1.9,
  height = 1.98,
  nearMin = 0.08,
  farDepth = 36,
  out = null
} = {}) {
  const target = out || {
    active: false,
    position: [0, 0, 0],
    lookAt: [0, 0, 0],
    up: [0, 1, 0],
    left: -1,
    right: 1,
    bottom: -1,
    top: 1,
    near: 0.1,
    far: 36
  };
  if (!cameraPos || !mirrorCenter || !mirrorNormal) {
    target.active = false;
    return target;
  }

  const cx = Array.isArray(cameraPos) ? cameraPos[0] : cameraPos.x;
  const cy = Array.isArray(cameraPos) ? cameraPos[1] : cameraPos.y;
  const cz = Array.isArray(cameraPos) ? cameraPos[2] : cameraPos.z;
  const mx = Array.isArray(mirrorCenter) ? mirrorCenter[0] : mirrorCenter.x;
  const my = Array.isArray(mirrorCenter) ? mirrorCenter[1] : mirrorCenter.y;
  const mz = Array.isArray(mirrorCenter) ? mirrorCenter[2] : mirrorCenter.z;

  const rnx = Array.isArray(mirrorNormal) ? mirrorNormal[0] : mirrorNormal.x;
  const rny = Array.isArray(mirrorNormal) ? mirrorNormal[1] : mirrorNormal.y;
  const rnz = Array.isArray(mirrorNormal) ? mirrorNormal[2] : mirrorNormal.z;
  const nLen = Math.hypot(rnx, rny, rnz);
  if (nLen < 1e-6) {
    target.active = false;
    return target;
  }
  const nx = rnx / nLen;
  const ny = rny / nLen;
  const nz = rnz / nLen;

  const ux = Array.isArray(mirrorUp) ? mirrorUp[0] : mirrorUp.x;
  const uy = Array.isArray(mirrorUp) ? mirrorUp[1] : mirrorUp.y;
  const uz = Array.isArray(mirrorUp) ? mirrorUp[2] : mirrorUp.z;

  const d = (cx - mx) * nx + (cy - my) * ny + (cz - mz) * nz;
  if (!Number.isFinite(d) || d <= 0.05) {
    target.active = false;
    return target;
  }

  // Reflected virtual eye position behind the mirror plane.
  const vx = cx - 2 * d * nx;
  const vy = cy - 2 * d * ny;
  const vz = cz - 2 * d * nz;

  // Virtual camera looks straight out along +normal; its right = forward x up.
  const rx = ny * uz - nz * uy;
  const ry = nz * ux - nx * uz;
  const rz = nx * uy - ny * ux;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  const crx = rx / rLen;
  const cry = ry / rLen;
  const crz = rz / rLen;

  // Vector from virtual eye to mirror center.
  const ex = mx - vx;
  const ey = my - vy;
  const ez = mz - vz;
  const sx = ex * crx + ey * cry + ez * crz;
  const sy = ex * ux + ey * uy + ez * uz;

  // Place near plane just in front of the mirror plane (d - 0.01) so the back
  // brick wall and liner behind the mirror are mathematically clipped out.
  const near = Math.max(0.05, d - 0.01);
  const k = near / d;
  const hw = width * 0.5;
  const hh = height * 0.5;

  target.active = true;
  target.position[0] = vx;
  target.position[1] = vy;
  target.position[2] = vz;
  target.lookAt[0] = vx + nx;
  target.lookAt[1] = vy + ny;
  target.lookAt[2] = vz + nz;
  target.up[0] = ux;
  target.up[1] = uy;
  target.up[2] = uz;
  target.left = (sx - hw) * k;
  target.right = (sx + hw) * k;
  target.bottom = (sy - hh) * k;
  target.top = (sy + hh) * k;
  target.near = near;
  target.far = d + farDepth;
  return target;
}

/**
 * Create a live flat planar mirror backed by an offscreen WebGLRenderTarget.
 */
export function createBrooklynMirror({
  THREE,
  parent,
  mirrorCenter = [0, 1.3, 0],
  mirrorNormal = [1, 0, 0],
  width = 1.9,
  height = 1.98,
  roomBounds = null,
  coarsePointer = false,
  maxDistance = MIRROR_DEFAULT_MAX_DISTANCE,
  name = "brooklyn-planar-mirror"
} = {}) {
  const resolution = coarsePointer ? 256 : 512;
  const renderTarget = new THREE.WebGLRenderTarget(resolution, resolution, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter
  });

  const geometry = new THREE.PlaneGeometry(width, height);
  // Flip U horizontally so virtual camera view mirrors left-for-left / right-for-right.
  const uv = geometry.attributes?.uv;
  if (uv && typeof uv.getX === "function" && typeof uv.setX === "function") {
    for (let i = 0; i < uv.count; i += 1) {
      uv.setX(i, 1 - uv.getX(i));
    }
    uv.needsUpdate = true;
  }

  const material = new THREE.MeshBasicMaterial({
    map: renderTarget.texture,
    toneMapped: false
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(mirrorCenter[0], mirrorCenter[1], mirrorCenter[2]);
  mesh.lookAt(
    mirrorCenter[0] + mirrorNormal[0],
    mirrorCenter[1] + mirrorNormal[1],
    mirrorCenter[2] + mirrorNormal[2]
  );
  parent?.add?.(mesh);

  const virtualCamera = new THREE.PerspectiveCamera(50, width / Math.max(0.01, height), 0.1, 40);
  const frustumScratch = {
    active: false,
    position: [0, 0, 0],
    lookAt: [0, 0, 0],
    up: [0, 1, 0],
    left: -1,
    right: 1,
    bottom: -1,
    top: 1,
    near: 0.1,
    far: 36
  };
  let rendering = false;
  let disposed = false;
  let passCount = 0;

  function renderReflection(renderer, scene, mainCamera, { playerPos = null, playerBody = null } = {}) {
    if (disposed || rendering || !renderer || !scene || !mainCamera) return false;
    const camPos = mainCamera.position;
    if (!shouldRenderMirror({ playerPos, cameraPos: camPos, mirrorCenter, mirrorNormal, roomBounds, maxDistance })) {
      return false;
    }

    const pose = computeMirrorFrustumCamera({
      cameraPos: camPos,
      mirrorCenter,
      mirrorNormal,
      width,
      height,
      out: frustumScratch
    });
    if (!pose.active) return false;

    rendering = true;
    const prevVisible = mesh.visible;
    const prevTarget = typeof renderer.getRenderTarget === "function" ? renderer.getRenderTarget() : null;
    const prevMirrorMode = Boolean(playerBody?.isMirrorMode?.());
    try {
      mesh.visible = false;
      playerBody?.setMirrorMode?.(true);

      virtualCamera.position.set(pose.position[0], pose.position[1], pose.position[2]);
      virtualCamera.up.set(pose.up[0], pose.up[1], pose.up[2]);
      virtualCamera.lookAt(pose.lookAt[0], pose.lookAt[1], pose.lookAt[2]);
      virtualCamera.projectionMatrix.makePerspective(
        pose.left, pose.right, pose.top, pose.bottom, pose.near, pose.far
      );
      if (virtualCamera.projectionMatrixInverse?.copy) {
        virtualCamera.projectionMatrixInverse.copy(virtualCamera.projectionMatrix).invert();
      }
      virtualCamera.updateMatrixWorld(true);

      renderer.setRenderTarget(renderTarget);
      renderer.clear?.();
      renderer.render(scene, virtualCamera);
      passCount += 1;
      return true;
    } finally {
      playerBody?.setMirrorMode?.(prevMirrorMode);
      mesh.visible = prevVisible;
      renderer.setRenderTarget(prevTarget);
      rendering = false;
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (mesh.parent) mesh.parent.remove(mesh);
    geometry?.dispose?.();
    material?.dispose?.();
    renderTarget?.dispose?.();
  }

  return {
    mesh,
    renderTarget,
    virtualCamera,
    renderReflection,
    dispose,
    getResolution: () => resolution,
    getPassCount: () => passCount
  };
}
