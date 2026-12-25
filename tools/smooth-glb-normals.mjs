#!/usr/bin/env node
// Smooth split normals in a GLB without touching topology, skin weights, the
// skeleton, animations, textures, or material JSON.
//
// MakeHuman FBX exports carry custom split normals: every UV/normal seam
// duplicates vertices, so the same position can hold wildly different normals
// and the character shades faceted across the face, neck, and collar. This pass
// groups vertices that share a position and writes one averaged normal per
// group for body/cloth/shoe primitives (hair/brow/lash cards keep their split
// normals so card rims stay crisp). Vertex count, triangle count, and every
// other accessor stay byte-identical.
//
// Usage:
//   node tools/smooth-glb-normals.mjs --input public/assets/models/brooklyn/characters/man_worker.glb
//   node tools/smooth-glb-normals.mjs --input in.glb --output out.glb

import fs from "node:fs";
import path from "node:path";

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

const FACE_TOKENS = ["eyebrow", "eyelash", "eye", "low-poly", "high-poly"];
const HAIR_TOKENS = ["hair", "afro", "braid", "mhair"];
const SMOOTH_TOKENS = [
  "man", "woman", "male", "female", "muscle", "body", "skin", "head",
  "suit", "casual", "cloth", "shirt", "pants", "jeans", "dress", "shoe", "boot"
];

function parseArgs(argv) {
  const opts = { input: null, output: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--input" || arg === "--output") {
      if (i + 1 >= argv.length) throw new Error("missing value for " + arg);
      opts[arg.slice(2)] = argv[i + 1];
      i += 1;
    } else {
      throw new Error("unknown argument: " + arg);
    }
  }
  if (!opts.input) throw new Error("--input is required");
  if (!opts.output) opts.output = opts.input;
  return opts;
}

function parseGlb(buf) {
  if (buf.length < 20 || buf.readUInt32LE(0) !== GLB_MAGIC) throw new Error("not a GLB file");
  const version = buf.readUInt32LE(4);
  const totalLength = buf.readUInt32LE(8);
  if (version !== 2 || totalLength > buf.length) throw new Error("unsupported GLB header");
  let offset = 12;
  let json = null;
  let bin = null;
  const chunks = [];
  while (offset + 8 <= totalLength) {
    const chunkLength = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    chunks.push({ chunkType, dataStart, chunkLength });
    if (chunkType === JSON_CHUNK) {
      json = JSON.parse(buf.subarray(dataStart, dataStart + chunkLength).toString("utf8").replace(/\0+$/, "").trimEnd());
    } else if (chunkType === BIN_CHUNK) {
      bin = { dataStart, chunkLength };
    }
    offset = dataStart + chunkLength;
  }
  if (!json || !bin) throw new Error("GLB needs JSON and BIN chunks");
  return { json, bin };
}

function primitiveRole(json, prim) {
  const matName = prim.material !== undefined ? (json.materials?.[prim.material]?.name || "") : "";
  const name = matName.toLowerCase();
  if (FACE_TOKENS.some(token => name.includes(token))) return "face";
  if (HAIR_TOKENS.some(token => name.includes(token))) return "hair";
  return SMOOTH_TOKENS.some(token => name.includes(token)) ? "smooth" : "other";
}

function accessorLayout(json, index) {
  const acc = json.accessors[index];
  if (!acc || acc.componentType !== 5126 || acc.type !== "VEC3") return null;
  const view = json.bufferViews[acc.bufferView];
  if (!view) return null;
  return {
    acc,
    base: (view.byteOffset || 0) + (acc.byteOffset || 0),
    stride: view.byteStride || 12
  };
}

function readVec3(bin, layout, i) {
  const o = layout.base + i * layout.stride;
  return [bin.readFloatLE(o), bin.readFloatLE(o + 4), bin.readFloatLE(o + 8)];
}

function writeVec3(bin, layout, i, v) {
  const o = layout.base + i * layout.stride;
  bin.writeFloatLE(v[0], o);
  bin.writeFloatLE(v[1], o + 4);
  bin.writeFloatLE(v[2], o + 8);
}

function positionKey(p) {
  return Math.round(p[0] * 1e5) + "," + Math.round(p[1] * 1e5) + "," + Math.round(p[2] * 1e5);
}

function angleDeg(dot) {
  return Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
}

function readIndices(bin, json, index) {
  const acc = json.accessors[index];
  const view = json.bufferViews[acc.bufferView];
  const compSize = { 5121: 1, 5123: 2, 5125: 4 }[acc.componentType];
  if (!compSize) return null;
  const base = (view.byteOffset || 0) + (acc.byteOffset || 0);
  const stride = view.byteStride || compSize;
  const out = new Array(acc.count);
  for (let i = 0; i < acc.count; i += 1) {
    const o = base + i * stride;
    out[i] = compSize === 1 ? bin.readUInt8(o) : compSize === 2 ? bin.readUInt16LE(o) : bin.readUInt32LE(o);
  }
  return out;
}

/**
 * Recompute welded, angle-weighted smooth normals from the triangle topology.
 * Every vertex sharing a position receives the same normal, which is exactly
 * what weld + shade-smooth produces, without altering vertex or triangle count.
 */
function smoothPrimitive(bin, json, prim, posLayout, norLayout) {
  const groups = new Map();
  for (let i = 0; i < posLayout.acc.count; i += 1) {
    const key = positionKey(readVec3(bin, posLayout, i));
    let group = groups.get(key);
    if (!group) {
      group = [];
      groups.set(key, group);
    }
    group.push(i);
  }
  let worstBefore = 0;
  for (const indices of groups.values()) {
    if (indices.length < 2) continue;
    const n0 = readVec3(bin, norLayout, indices[0]);
    for (let a = 1; a < indices.length; a += 1) {
      const n = readVec3(bin, norLayout, indices[a]);
      worstBefore = Math.max(worstBefore, angleDeg(n0[0] * n[0] + n0[1] * n[1] + n0[2] * n[2]));
    }
  }

  const indices = prim.indices !== undefined ? readIndices(bin, json, prim.indices) : null;
  if (!indices) return { changed: 0, worstBefore, worstAfter: worstBefore, groups: groups.size };
  const accum = new Map();
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const ia = indices[t];
    const ib = indices[t + 1];
    const ic = indices[t + 2];
    const a = readVec3(bin, posLayout, ia);
    const b = readVec3(bin, posLayout, ib);
    const c = readVec3(bin, posLayout, ic);
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nx = ab[1] * ac[2] - ab[2] * ac[1];
    const ny = ab[2] * ac[0] - ab[0] * ac[2];
    const nz = ab[0] * ac[1] - ab[1] * ac[0];
    const faceLen = Math.hypot(nx, ny, nz);
    if (faceLen < 1e-12) continue;
    const corners = [
      { index: ia, e1: ab, e2: ac },
      { index: ib, e1: [-ab[0], -ab[1], -ab[2]], e2: [c[0] - b[0], c[1] - b[1], c[2] - b[2]] },
      { index: ic, e1: [-ac[0], -ac[1], -ac[2]], e2: [b[0] - c[0], b[1] - c[1], b[2] - c[2]] }
    ];
    for (const corner of corners) {
      const l1 = Math.hypot(corner.e1[0], corner.e1[1], corner.e1[2]);
      const l2 = Math.hypot(corner.e2[0], corner.e2[1], corner.e2[2]);
      if (l1 < 1e-9 || l2 < 1e-9) continue;
      const dot = (corner.e1[0] * corner.e2[0] + corner.e1[1] * corner.e2[1] + corner.e1[2] * corner.e2[2]) / (l1 * l2);
      const weight = Math.acos(Math.max(-1, Math.min(1, dot)));
      const key = positionKey(readVec3(bin, posLayout, corner.index));
      let sum = accum.get(key);
      if (!sum) {
        sum = [0, 0, 0];
        accum.set(key, sum);
      }
      sum[0] += nx * weight;
      sum[1] += ny * weight;
      sum[2] += nz * weight;
    }
  }

  let changed = 0;
  for (const indicesAtPosition of groups.values()) {
    const sum = accum.get(positionKey(readVec3(bin, posLayout, indicesAtPosition[0])));
    if (!sum) continue;
    const len = Math.hypot(sum[0], sum[1], sum[2]);
    if (len < 1e-9) continue;
    const avg = [sum[0] / len, sum[1] / len, sum[2] / len];
    for (const i of indicesAtPosition) {
      const current = readVec3(bin, norLayout, i);
      if (Math.abs(current[0] - avg[0]) + Math.abs(current[1] - avg[1]) + Math.abs(current[2] - avg[2]) > 1e-6) {
        writeVec3(bin, norLayout, i, avg);
        changed += 1;
      }
    }
  }

  let worstAfter = 0;
  for (const indicesAtPosition of groups.values()) {
    if (indicesAtPosition.length < 2) continue;
    const n0 = readVec3(bin, norLayout, indicesAtPosition[0]);
    for (let a = 1; a < indicesAtPosition.length; a += 1) {
      const n = readVec3(bin, norLayout, indicesAtPosition[a]);
      worstAfter = Math.max(worstAfter, angleDeg(n0[0] * n[0] + n0[1] * n[1] + n0[2] * n[2]));
    }
  }
  return { changed, worstBefore, worstAfter, groups: groups.size };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const buf = fs.readFileSync(opts.input);
  const { json, bin } = parseGlb(buf);
  const binBuffer = Buffer.from(buf.subarray(bin.dataStart, bin.dataStart + bin.chunkLength));
  let totalChanged = 0;
  for (const mesh of json.meshes || []) {
    for (const prim of mesh.primitives || []) {
      if (prim.attributes?.POSITION === undefined || prim.attributes?.NORMAL === undefined) continue;
      if (primitiveRole(json, prim) !== "smooth") continue;
      const posLayout = accessorLayout(json, prim.attributes.POSITION);
      const norLayout = accessorLayout(json, prim.attributes.NORMAL);
      if (!posLayout || !norLayout) continue;
      const res = smoothPrimitive(binBuffer, json, prim, posLayout, norLayout);
      totalChanged += res.changed;
      const meshName = mesh.name || "?";
      const matName = prim.material !== undefined ? (json.materials?.[prim.material]?.name || "?") : "-";
      console.log(
        `${meshName} (${matName}): verts=${posLayout.acc.count} groups=${res.groups} ` +
        `normalsWritten=${res.changed} worstGap ${res.worstBefore.toFixed(1)}deg -> ${res.worstAfter.toFixed(1)}deg`
      );
    }
  }
  if (totalChanged === 0) {
    console.log("nothing to smooth");
    return;
  }
  const out = Buffer.from(buf);
  binBuffer.copy(out, bin.dataStart);
  const target = path.resolve(opts.output);
  if (target === path.resolve(opts.input)) {
    const temp = target + ".tmp";
    fs.writeFileSync(temp, out);
    fs.renameSync(temp, target);
  } else {
    fs.writeFileSync(target, out);
  }
  console.log(`wrote ${totalChanged} smoothed normals to ${opts.output}`);
}

main();
