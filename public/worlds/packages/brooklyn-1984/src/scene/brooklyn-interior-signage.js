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
    pos: Object.freeze([10.08, 1.65, -1.93]),
    ry: 0,
    rz: -0.024,
    w: 0.34,
    h: 0.45,
    lines: Object.freeze(["SAT NIGHT", "THE LOUD", "RADIATORS", "214 ATLANTIC", "8 PM · $3"])
  }),
  Object.freeze({
    id: "flyer-alley-cat",
    kind: "flyer",
    location: "alley",
    pos: Object.freeze([10.74, 1.46, -1.93]),
    ry: 0,
    rz: 0.022,
    w: 0.31,
    h: 0.41,
    lines: Object.freeze(["LOST CAT", "PICKLES", "GRAY TABBY", "WHITE BIB", "555-0148"])
  }),
  Object.freeze({
    id: "flyer-alley-sublet",
    kind: "flyer",
    location: "alley",
    pos: Object.freeze([12.18, 1.59, -1.93]),
    ry: 0,
    rz: -0.018,
    w: 0.33,
    h: 0.43,
    lines: Object.freeze(["1-BR SUBLET", "3RD FLOOR", "STEAM HEAT", "NOV - JAN", "555-0192"])
  }),
  Object.freeze({
    id: "flyer-alley-meeting",
    kind: "flyer",
    location: "alley",
    pos: Object.freeze([12.96, 1.69, -1.93]),
    ry: 0,
    rz: 0.026,
    w: 0.34,
    h: 0.45,
    lines: Object.freeze(["BLOCK MTG", "THU 7 PM", "DINER BOOTH", "TREE PITS &", "ALLEY LIGHTS"])
  }),
  Object.freeze({
    id: "piano-sheet-music-detail",
    kind: "sheet-music",
    location: "piano-apartment",
    // Flush against the upright piano wood music desk rail (piano at [-10.55, 3.55, -5.85], rotY=-PI/2)
    pos: Object.freeze([-10.495, 4.585, -5.85]),
    ry: Math.PI * 0.5,
    rz: 0.08,
    w: 0.44,
    h: 0.30,
    lines: Object.freeze(["NOCTURNE IN F", "OP. 14 · AUTUMN 1984"])
  })
]);

function makeSignTexture(THREE, spec) {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = spec.kind === "sheet-music" ? 320 : 256;
    canvas.height = spec.kind === "aisle-sign" ? 96 : spec.kind === "flyer" ? 340 : spec.kind === "sheet-music" ? 220 : 192;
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
      // Warm aged ivory paper (prevents washed-out bloom under warm interior lamp!)
      ctx.fillStyle = "#e3d6b8";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // Subtle weathered border & center two-page fold crease
      ctx.strokeStyle = "rgba(74, 56, 36, 0.35)";
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
      ctx.fillStyle = "rgba(58, 42, 26, 0.22)";
      ctx.fillRect(canvas.width * 0.5 - 3, 0, 6, canvas.height);
      ctx.fillStyle = "rgba(255, 248, 228, 0.25)";
      ctx.fillRect(canvas.width * 0.5 - 1, 0, 2, canvas.height);
      // Crisp dark charcoal typography
      ctx.fillStyle = "#18130e";
      ctx.textAlign = "center";
      ctx.font = "bold 17px Georgia, serif";
      ctx.fillText(spec.lines[0], canvas.width * 0.5, 26);
      if (spec.lines[1]) {
        ctx.font = "italic 10px Georgia, serif";
        ctx.fillStyle = "#3a2e22";
        ctx.fillText(spec.lines[1], canvas.width * 0.5, 40);
      }
      ctx.textAlign = "left";
      // Crisp musical staves & notes across both open pages
      for (const pageX0 of [16, canvas.width * 0.5 + 14]) {
        const pageW = canvas.width * 0.5 - 30;
        for (let s = 0; s < 4; s += 1) {
          const y0 = 60 + s * 39;
          ctx.fillStyle = "#2f261d";
          for (let l = 0; l < 5; l += 1) {
            ctx.fillRect(pageX0, y0 + l * 4, pageW, 1.2);
          }
          // Barline ticks
          ctx.fillRect(pageX0, y0, 1.4, 17);
          ctx.fillRect(pageX0 + pageW * 0.5, y0, 1.1, 17);
          ctx.fillRect(pageX0 + pageW - 1.4, y0, 1.4, 17);
          // Crisp dark noteheads & stems
          ctx.fillStyle = "#14100c";
          for (let n = 0; n < 7; n += 1) {
            const nx = pageX0 + 10 + n * 17;
            const ny = y0 + ((s * 3 + n * 5) % 4) * 4;
            ctx.fillRect(nx, ny - 1, 5, 4);
            ctx.fillRect(nx + 4, ny - 12, 1.2, 12);
          }
        }
      }
    } else {
      // Aged portrait alley flyer with weathered paper grain, bold dark ink & corner tape/staples
      const isGig = spec.id.includes("gig");
      const isCat = spec.id.includes("cat");
      const isSub = spec.id.includes("sublet");
      const tone = isGig ? "#e6be68"
        : isCat ? "#e6ddc8"
        : isSub ? "#c2d4da"
        : "#dcccb2";
      ctx.fillStyle = tone;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // Subtle weathered paper margin vignette & speckles
      ctx.fillStyle = "rgba(62, 42, 22, 0.14)";
      ctx.fillRect(0, 0, canvas.width, 10);
      ctx.fillRect(0, canvas.height - 10, canvas.width, 10);
      ctx.fillRect(0, 0, 10, canvas.height);
      ctx.fillRect(canvas.width - 10, 0, 10, canvas.height);
      for (let i = 0; i < 60; i += 1) {
        ctx.fillStyle = i % 2 === 0 ? "rgba(48, 34, 20, 0.08)" : "rgba(255, 250, 236, 0.10)";
        ctx.fillRect((i * 53) % canvas.width, (i * 97) % canvas.height, 3, 2);
      }
      ctx.strokeStyle = "#1c150e";
      ctx.lineWidth = 5;
      ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);
      // Bold high-contrast dark charcoal ink headline
      ctx.fillStyle = "#120e0a";
      ctx.font = "bold 30px Arial, sans-serif";
      ctx.fillText(spec.lines[0], 28, 66);
      // Crisp divider rule
      ctx.fillRect(28, 82, canvas.width - 56, 3.5);
      // High-contrast body copy
      ctx.fillStyle = "#19130d";
      ctx.font = "bold 21px Arial, sans-serif";
      for (let i = 1; i < spec.lines.length; i += 1) {
        ctx.fillText(spec.lines[i], 28, 92 + i * 44);
      }
      // Corner masking-tape strips (top-left & top-right) + tiny staple marks
      ctx.fillStyle = "rgba(232, 214, 168, 0.88)";
      ctx.fillRect(10, 0, 48, 18);
      ctx.fillRect(canvas.width - 58, 0, 48, 18);
      ctx.strokeStyle = "rgba(90, 72, 46, 0.35)";
      ctx.lineWidth = 1;
      ctx.strokeRect(10, 0, 48, 18);
      ctx.strokeRect(canvas.width - 58, 0, 48, 18);
      // Corner staples on bottom corners
      ctx.fillStyle = "#484440";
      ctx.fillRect(22, canvas.height - 24, 12, 3);
      ctx.fillRect(canvas.width - 34, canvas.height - 24, 12, 3);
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
      roughness: spec.kind === "aisle-sign" ? 0.45 : spec.kind === "sheet-music" ? 0.94 : 0.92,
      metalness: spec.kind === "transit" ? 0.12 : 0.01,
      envMapIntensity: (spec.kind === "flyer" || spec.kind === "sheet-music") ? 0.14 : 0.45,
      side: THREE.DoubleSide
    });
    owned.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = spec.id;
    mesh.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    mesh.rotation.y = spec.ry;
    if (spec.rz) mesh.rotation.z = spec.rz;
    group.add(mesh);
    count += 1;
  }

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
