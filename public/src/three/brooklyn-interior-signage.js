// Procedural Canvas 2D interior & street 1984 signage plaques (0 MB extra external assets!).
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew, clean Node mock-DOM fallback.

export const BROOKLYN_SIGNAGE_VERSION = 1;
export const WALL_CLEARANCE_M = 0.008;

export const BROOKLYN_SIGNAGE_SPECS = Object.freeze([
  Object.freeze({
    id: "sign-empire-barber-prices",
    kind: "price-board",
    location: "empire-barber",
    pos: Object.freeze([-12.16, 1.72, -3.55]),
    ry: Math.PI * 0.5,
    w: 1.05,
    h: 0.72,
    lines: Object.freeze([
      "EMPIRE BARBER · EST. 1944",
      "TRIM ................ $4.00",
      "REGULAR CUT ......... $5.00",
      "KIDS UNDER 12 ....... $3.50",
      "HOT TOWEL SHAVE ..... $4.50",
      "BEARD SHAPE ......... $2.00"
    ])
  }),
  Object.freeze({
    id: "sign-pharmacy-aisle-cold",
    kind: "aisle-sign",
    location: "corner-pharmacy",
    pos: Object.freeze([9.35, 2.38, -16.2]),
    ry: -Math.PI * 0.5,
    w: 0.88,
    h: 0.24,
    lines: Object.freeze(["COLD & COUGH"])
  }),
  Object.freeze({
    id: "sign-pharmacy-aisle-firstaid",
    kind: "aisle-sign",
    location: "corner-pharmacy",
    pos: Object.freeze([9.35, 2.38, -19.0]),
    ry: -Math.PI * 0.5,
    w: 0.88,
    h: 0.24,
    lines: Object.freeze(["FIRST AID"])
  }),
  Object.freeze({
    id: "sign-pharmacy-aisle-vitamins",
    kind: "aisle-sign",
    location: "corner-pharmacy",
    pos: Object.freeze([9.35, 2.38, -21.8]),
    ry: -Math.PI * 0.5,
    w: 0.88,
    h: 0.24,
    lines: Object.freeze(["VITAMINS & TONICS"])
  }),
  Object.freeze({
    id: "sign-bus-stop-b44",
    kind: "transit",
    location: "bus-stop-atlantic-w",
    pos: Object.freeze([-6.02, 1.48, -24.90]),
    ry: Math.PI * 0.5,
    w: 0.58,
    h: 0.72,
    lines: Object.freeze([
      "B44 · ATLANTIC AVE",
      "DOWNTOWN BROOKLYN",
      "EVERY 12-15 MIN",
      "FARE: $0.90 / TOKEN"
    ])
  }),
  Object.freeze({
    id: "sign-subway-maintenance",
    kind: "transit",
    location: "subway-atlantic-n",
    pos: Object.freeze([-7.60, 1.32, -37.85]),
    ry: 0,
    w: 0.76,
    h: 0.44,
    lines: Object.freeze([
      "TRANSIT NOTICE",
      "LOCAL PLATFORMS CLOSED",
      "11 PM TO 5 AM · SHUTTLE BUS"
    ])
  }),
  Object.freeze({
    id: "flyer-alley-gig",
    kind: "flyer",
    location: "alley",
    pos: Object.freeze([10.1, 1.62, -2.18]),
    ry: 0,
    w: 0.34,
    h: 0.44,
    lines: Object.freeze(["SAT NIGHT", "THE LOUD", "RADIATORS", "214 ATLANTIC", "8 PM · $3"])
  }),
  Object.freeze({
    id: "flyer-alley-cat",
    kind: "flyer",
    location: "alley",
    pos: Object.freeze([10.75, 1.48, -2.18]),
    ry: 0,
    w: 0.30,
    h: 0.40,
    lines: Object.freeze(["LOST CAT", "PICKLES", "GRAY TABBY", "WHITE BIB", "555-0148"])
  }),
  Object.freeze({
    id: "flyer-alley-sublet",
    kind: "flyer",
    location: "alley",
    pos: Object.freeze([12.2, 1.56, -2.18]),
    ry: 0,
    w: 0.32,
    h: 0.42,
    lines: Object.freeze(["1-BR SUBLET", "3RD FLOOR", "STEAM HEAT", "NOV - JAN", "555-0192"])
  }),
  Object.freeze({
    id: "flyer-alley-meeting",
    kind: "flyer",
    location: "alley",
    pos: Object.freeze([12.95, 1.66, -2.18]),
    ry: 0,
    w: 0.34,
    h: 0.44,
    lines: Object.freeze(["BLOCK MTG", "THU 7 PM", "DINER BOOTH", "TREE PITS &", "ALLEY LIGHTS"])
  }),
  Object.freeze({
    id: "piano-sheet-music-detail",
    kind: "sheet-music",
    location: "piano-apartment",
    pos: Object.freeze([-10.42, 4.66, -5.85]),
    ry: Math.PI * 0.5,
    w: 0.42,
    h: 0.30,
    lines: Object.freeze(["NOCTURNE IN F", "AUTUMN 1984"])
  })
]);

function makeSignTexture(THREE, spec) {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = spec.kind === "aisle-sign" ? 256 : 256;
    canvas.height = spec.kind === "aisle-sign" ? 96 : 192;
    const ctx = canvas.getContext?.("2d");
    if (!ctx || typeof ctx.fillRect !== "function") return null;

    if (spec.kind === "price-board") {
      ctx.fillStyle = "#1d2621";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = "#c9a864";
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
      ctx.fillStyle = "#f2e7ce";
      ctx.font = "bold 14px Georgia, serif";
      ctx.fillText(spec.lines[0], 18, 30);
      ctx.fillStyle = "#d9c9a2";
      ctx.font = "12px 'Courier New', monospace";
      for (let i = 1; i < spec.lines.length; i += 1) {
        ctx.fillText(spec.lines[i], 18, 38 + i * 24);
      }
    } else if (spec.kind === "aisle-sign") {
      ctx.fillStyle = "#194366";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = "#edf2f7";
      ctx.lineWidth = 4;
      ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 20px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(spec.lines[0], canvas.width * 0.5, 55);
    } else if (spec.kind === "transit") {
      const isBus = spec.id.includes("bus");
      ctx.fillStyle = isBus ? "#1c4a82" : "#eee2c5";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = isBus ? "#f5f7fa" : "#8b2d22";
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
      ctx.fillStyle = isBus ? "#ffffff" : "#241d15";
      ctx.font = "bold 17px Arial, sans-serif";
      ctx.fillText(spec.lines[0], 20, 42);
      ctx.font = "13px Arial, sans-serif";
      for (let i = 1; i < spec.lines.length; i += 1) {
        ctx.fillText(spec.lines[i], 20, 56 + i * 32);
      }
    } else if (spec.kind === "sheet-music") {
      ctx.fillStyle = "#f4ecd6";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#2b241d";
      ctx.font = "bold 15px Georgia, serif";
      ctx.fillText(spec.lines[0], 54, 24);
      ctx.strokeStyle = "rgba(38, 30, 22, 0.72)";
      ctx.lineWidth = 1.5;
      for (let s = 0; s < 5; s += 1) {
        const y0 = 42 + s * 28;
        for (let l = 0; l < 5; l += 1) {
          ctx.fillRect(18, y0 + l * 4, canvas.width - 36, 1);
        }
        ctx.fillStyle = "#231c15";
        for (let n = 0; n < 7; n += 1) {
          ctx.fillRect(28 + n * 29, y0 + ((s + n * 3) % 4) * 4 - 2, 6, 4);
        }
      }
    } else {
      // Worn paper alley flyer
      const tone = spec.id.includes("gig") ? "#f0c869"
        : spec.id.includes("cat") ? "#efe7d6"
        : spec.id.includes("sublet") ? "#cfe0e6"
        : "#e6d8c3";
      ctx.fillStyle = tone;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = "#2f2419";
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
      ctx.fillStyle = "#211810";
      ctx.font = "bold 20px Arial, sans-serif";
      ctx.fillText(spec.lines[0], 20, 44);
      ctx.font = "15px Arial, sans-serif";
      for (let i = 1; i < spec.lines.length; i += 1) {
        ctx.fillText(spec.lines[i], 20, 56 + i * 28);
      }
      // Tiny tape strip at top
      ctx.fillStyle = "rgba(255, 250, 230, 0.65)";
      ctx.fillRect(canvas.width * 0.36, 0, canvas.width * 0.28, 12);
    }

    const tex = new THREE.CanvasTexture(canvas);
    if ("colorSpace" in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  } catch {
    return null;
  }
}

export function createBrooklynInteriorSignage({
  THREE = null,
  parent = null,
  disposables = null,
  isGreenpointPrimary = false
} = {}) {
  if (!THREE || !parent || isGreenpointPrimary || typeof THREE.Group !== "function" || typeof THREE.Mesh !== "function") {
    return {
      enabled: false,
      getCount: () => 0,
      dispose: () => 0
    };
  }

  const group = new THREE.Group();
  group.name = "brooklyn-interior-signage";
  parent.add(group);
  const owned = [];
  let disposed = false;
  let count = 0;

  for (const spec of BROOKLYN_SIGNAGE_SPECS) {
    const tex = makeSignTexture(THREE, spec);
    if (tex) owned.push(tex);
    const geo = new THREE.PlaneGeometry(spec.w, spec.h);
    owned.push(geo);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex || null,
      roughness: spec.kind === "aisle-sign" ? 0.45 : 0.86,
      metalness: spec.kind === "transit" ? 0.12 : 0.02,
      side: THREE.DoubleSide
    });
    owned.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = spec.id;
    mesh.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    mesh.rotation.y = spec.ry;
    group.add(mesh);
    count += 1;
  }

  // Subtle warm translucent sun/lamp shaft slanting into the 2nd-floor piano apartment.
  const shaftGeo = new THREE.PlaneGeometry(1.75, 2.55);
  owned.push(shaftGeo);
  const shaftMat = new THREE.MeshBasicMaterial({
    color: 0xffd592,
    transparent: true,
    opacity: 0.075,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  owned.push(shaftMat);
  const shaft = new THREE.Mesh(shaftGeo, shaftMat);
  shaft.name = "piano-apartment-window-light-shaft";
  shaft.position.set(-8.15, 4.45, -5.55);
  shaft.rotation.set(0, Math.PI * 0.5, 0.42);
  group.add(shaft);

  function dispose() {
    if (disposed) return 0;
    disposed = true;
    parent.remove(group);
    let freed = 0;
    for (const r of owned) {
      try { r.dispose?.(); freed += 1; } catch {}
    }
    owned.length = 0;
    return freed;
  }

  if (Array.isArray(disposables)) disposables.push({ dispose });

  return {
    enabled: true,
    getCount: () => count,
    dispose
  };
}
