// Local warp corridor cue rings and per-portal beacon gates. Shared geometry
// and materials keep draw overhead and disposal bookkeeping compact.

export function buildWarpCorridor(THREE, disposables) {
  const group = new THREE.Group();
  group.name = "warp-corridor-cues";
  const warpMat = new THREE.MeshBasicMaterial({
    color: 0x56d8ff,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const ringGeo = new THREE.TorusGeometry(6.2, 0.14, 10, 32);
  disposables.push(warpMat, ringGeo);
  const rings = [];
  for (let i = 0; i < 6; i += 1) {
    const ring = new THREE.Mesh(ringGeo, warpMat);
    ring.position.set(0, 2, -135 - i * 16);
    ring.scale.setScalar(1 + i * 0.1);
    group.add(ring);
    rings.push(ring);
  }
  return { group, rings };
}

export function buildPortalBeacon(THREE, portal, localPos, colorHex, disposables, options = {}) {
  const radius = Number.isFinite(options.radius) && options.radius > 0 ? options.radius : 9;
  const gated = options.gated === true;
  const group = new THREE.Group();
  group.name = options.name ?? `portal-beacon-${portal.id}`;
  group.position.set(localPos.x, localPos.y, localPos.z);

  const opacityScale = gated ? 0.62 : 1;
  const ringMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.82 * opacityScale,
    side: THREE.DoubleSide,
    toneMapped: false
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.22 * opacityScale,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const outerGeo = new THREE.TorusGeometry(9, 0.26, 12, 48);
  const innerGeo = new THREE.TorusGeometry(6.8, 0.14, 10, 36);
  const midGeo = new THREE.TorusGeometry(4.4, 0.1, 8, 28);
  disposables.push(ringMat, glowMat, outerGeo, innerGeo, midGeo);

  const outer = new THREE.Mesh(outerGeo, ringMat);
  const inner = new THREE.Mesh(innerGeo, ringMat);
  const midRing = new THREE.Mesh(midGeo, glowMat);
  group.add(outer, inner, midRing);
  group.scale.setScalar(radius / 9);
  return { group, outer, inner, midRing, portal };
}
