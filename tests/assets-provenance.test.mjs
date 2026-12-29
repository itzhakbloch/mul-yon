// License-guard tests for public/assets/PROVENANCE.json.
// Pure, zero-dependency Node test: reads the live ledger, validates its schema,
// and proves the validator rejects forbidden licenses, unknown licenses,
// traversal paths, non-https URLs, malformed dates, incomplete entries,
// kind/directory mismatches, and malformed sha256 checksums.
// Asset `path` values are relative to `public/assets/` (see docs/THREE_JS_MIGRATION_PLAN.md).
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, "public", "assets");
const MANIFEST_PATH = path.join(ASSETS_DIR, "PROVENANCE.json");

const SCHEMA_VERSION = 1;
const REQUIRED_ALLOWED_LICENSES = ["CC0-1.0", "MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC"];
const REQUIRED_FORBIDDEN_LICENSES = ["GPL", "AGPL", "LGPL", "CC-BY-NC", "editorial-only", "unlicensed"];
const REQUIRED_ASSET_FIELDS = ["id", "kind", "path", "source", "license", "verifiedDate", "sha256"];
const ASSET_FIELDS = [...REQUIRED_ASSET_FIELDS, "author", "url", "bytes", "description"];

// Every approved asset kind owns one directory and a small extension allowlist.
// Brooklyn props are glTF 2.0 models plus PBR texture sets and HDRI environments.
const ASSET_KINDS = {
  model: { directory: "models/", extensions: [".glb", ".gltf"] },
  texture: { directory: "textures/", extensions: [".png", ".jpg", ".jpeg", ".webp", ".ktx2"] },
  hdri: { directory: "hdri/", extensions: [".hdr", ".exr"] },
  audio: { directory: "audio/", extensions: [".mp3", ".ogg", ".wav", ".json"] }
};

// Copyleft and non-commercial families stay forbidden even when a contributor
// writes a more specific SPDX identifier such as "GPL-3.0-only".
const FORBIDDEN_LICENSE_PREFIXES = ["GPL", "AGPL", "LGPL", "CC-BY-NC"];
const FORBIDDEN_EXACT_LICENSES = ["editorial-only", "unlicensed"];

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LICENSE_TOKEN = /^[A-Za-z0-9][A-Za-z0-9.+-]*$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const ABSOLUTE_PATH_PATTERN = /^[a-z][a-z0-9+.-]*:/i;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isPrintableText(value, minLength, maxLength) {
  if (typeof value !== "string" || CONTROL_CHARS.test(value)) return false;
  const trimmed = value.trim();
  return trimmed.length >= minLength && value.length <= maxLength;
}

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

function validateLicenseList(list, label, errors) {
  if (!Array.isArray(list) || list.length === 0) {
    errors.push(`${label}: expected a non-empty array`);
    return;
  }
  const seen = new Set();
  for (const entry of list) {
    if (typeof entry !== "string" || !LICENSE_TOKEN.test(entry)) {
      errors.push(`${label}: invalid license identifier "${String(entry)}"`);
      continue;
    }
    if (seen.has(entry)) errors.push(`${label}: duplicate license identifier "${entry}"`);
    seen.add(entry);
  }
}

function isForbiddenLicense(license, forbidden) {
  if (forbidden.has(license)) return true;
  if (FORBIDDEN_EXACT_LICENSES.includes(license)) return true;
  return FORBIDDEN_LICENSE_PREFIXES.some((prefix) => license.startsWith(prefix));
}

function validateAssetKind(kind, label, errors) {
  if (typeof kind !== "string" || !Object.hasOwn(ASSET_KINDS, kind)) {
    errors.push(`${label}: expected one of ${Object.keys(ASSET_KINDS).join(", ")}`);
    return null;
  }
  return ASSET_KINDS[kind];
}

function validateAssetPath(assetPath, label, errors) {
  if (typeof assetPath !== "string" || assetPath.length === 0 || assetPath.length > 200) {
    errors.push(`${label}: expected a 1-200 character path relative to public/assets/`);
    return;
  }
  if (CONTROL_CHARS.test(assetPath)) errors.push(`${label}: must not contain control characters`);
  if (assetPath.startsWith("/")) errors.push(`${label}: must be relative to public/assets/ (no leading slash)`);
  if (assetPath.includes("\\")) errors.push(`${label}: must use forward slashes only`);
  if (ABSOLUTE_PATH_PATTERN.test(assetPath)) errors.push(`${label}: must not be an absolute URL or drive path`);
  if (assetPath.includes("?") || assetPath.includes("#")) errors.push(`${label}: must not contain a query or fragment`);
  const segments = assetPath.split("/");
  if (segments.includes("..")) errors.push(`${label}: must not traverse outside public/assets/`);
  if (segments.includes(".")) errors.push(`${label}: must not contain "." segments`);
  if (!/\.[a-z0-9]+$/i.test(assetPath)) errors.push(`${label}: expected a file extension`);
}

function validateAssetLocation(asset, kindSpec, label, errors) {
  if (!kindSpec || typeof asset.path !== "string" || CONTROL_CHARS.test(asset.path)) return;
  if (!asset.path.startsWith(kindSpec.directory)) {
    errors.push(`${label}: must live under ${kindSpec.directory} for kind "${asset.kind}"`);
  }
  const extension = path.posix.extname(asset.path).toLowerCase();
  if (!kindSpec.extensions.includes(extension)) {
    errors.push(
      `${label}: unsupported extension "${extension || "(none)"}" for kind "${asset.kind}" (expected ${kindSpec.extensions.join(", ")})`
    );
  }
}

function validateAssetUrl(url, label, errors) {
  if (typeof url !== "string" || !url.startsWith("https://")) {
    errors.push(`${label}: expected an https URL`);
    return;
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    errors.push(`${label}: expected a valid https URL`);
    return;
  }
  if (parsed.protocol !== "https:") errors.push(`${label}: expected an https URL`);
  if (parsed.username || parsed.password) errors.push(`${label}: must not embed credentials`);
}

function validateSha256(value, label, errors) {
  if (typeof value !== "string" || !SHA256_PATTERN.test(value)) {
    errors.push(`${label}: expected 64 lowercase hexadecimal characters`);
  }
}

function validateVerifiedDate(value, label, errors) {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    errors.push(`${label}: expected a YYYY-MM-DD date`);
    return;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    errors.push(`${label}: expected a real calendar date`);
    return;
  }
  if (value > todayUtc()) errors.push(`${label}: must not be in the future`);
}

function validateProvenance(manifest) {
  const errors = [];
  if (!isPlainObject(manifest)) return ["manifest: expected a plain object"];

  for (const key of Object.keys(manifest)) {
    if (!["schemaVersion", "allowedLicenses", "forbiddenLicenses", "assets"].includes(key)) {
      errors.push(`manifest.${key}: unknown field`);
    }
  }

  if (manifest.schemaVersion !== SCHEMA_VERSION) {
    errors.push(`manifest.schemaVersion: expected ${SCHEMA_VERSION}`);
  }

  validateLicenseList(manifest.allowedLicenses, "manifest.allowedLicenses", errors);
  validateLicenseList(manifest.forbiddenLicenses, "manifest.forbiddenLicenses", errors);

  const allowed = new Set(Array.isArray(manifest.allowedLicenses) ? manifest.allowedLicenses : []);
  const forbidden = new Set(Array.isArray(manifest.forbiddenLicenses) ? manifest.forbiddenLicenses : []);
  for (const license of forbidden) {
    if (allowed.has(license)) errors.push(`manifest: license "${license}" is both allowed and forbidden`);
  }

  if (!Array.isArray(manifest.assets)) {
    errors.push("manifest.assets: expected an array");
    return errors;
  }

  const seenIds = new Set();
  const seenPaths = new Set();
  manifest.assets.forEach((asset, index) => {
    const label = `manifest.assets[${index}]`;
    if (!isPlainObject(asset)) {
      errors.push(`${label}: expected a plain object`);
      return;
    }
    const isCc0 = asset.license === "CC0-1.0";
    const isUserOwned = asset.license === "User-Owned-Original";
    for (const key of Object.keys(asset)) {
      if (!ASSET_FIELDS.includes(key)) errors.push(`${label}.${key}: unknown field`);
    }
    for (const field of REQUIRED_ASSET_FIELDS) {
      if (!(field in asset)) errors.push(`${label}.${field}: missing field`);
    }
    if (!isCc0 && !isUserOwned) {
      for (const field of ["author", "url"]) {
        if (!(field in asset)) errors.push(`${label}.${field}: missing field`);
      }
    } else if (isUserOwned) {
      if (!("author" in asset)) errors.push(`${label}.author: missing field`);
    }
    if ("bytes" in asset && (!Number.isInteger(asset.bytes) || asset.bytes <= 0)) {
      errors.push(`${label}.bytes: expected a positive integer`);
    }
    if ("description" in asset && !isPrintableText(asset.description, 1, 400)) {
      errors.push(`${label}.description: expected 1-400 printable characters`);
    }

    if (typeof asset.id !== "string" || asset.id.length > 64 || !ID_PATTERN.test(asset.id)) {
      errors.push(`${label}.id: expected a kebab-case identifier`);
    } else {
      if (seenIds.has(asset.id)) errors.push(`${label}.id: duplicate id "${asset.id}"`);
      seenIds.add(asset.id);
    }

    const kindSpec = validateAssetKind(asset.kind, `${label}.kind`, errors);
    validateAssetPath(asset.path, `${label}.path`, errors);
    validateAssetLocation(asset, kindSpec, `${label}.path`, errors);
    if (typeof asset.path === "string") {
      // Windows and macOS checkouts are case-insensitive, so compare path keys lowercased.
      const pathKey = asset.path.toLowerCase();
      if (seenPaths.has(pathKey)) errors.push(`${label}.path: duplicate path "${asset.path}"`);
      seenPaths.add(pathKey);
    }

    if (!isPrintableText(asset.source, 2, 200)) errors.push(`${label}.source: expected 2-200 printable characters`);

    if (typeof asset.license !== "string" || !LICENSE_TOKEN.test(asset.license)) {
      errors.push(`${label}.license: expected a license identifier`);
    } else if (isForbiddenLicense(asset.license, forbidden)) {
      errors.push(`${label}.license: forbidden license "${asset.license}"`);
    } else if (!allowed.has(asset.license)) {
      errors.push(`${label}.license: unknown license "${asset.license}"`);
    }

    if (!((isCc0 || isUserOwned) && (asset.url === undefined || (typeof asset.url === "string" && asset.url.trim() === "")))) {
      validateAssetUrl(asset.url, `${label}.url`, errors);
    }
    if (!(isCc0 && (asset.author === undefined || (typeof asset.author === "string" && asset.author.trim() === "")))) {
      if (!isPrintableText(asset.author, 2, 120)) errors.push(`${label}.author: expected 2-120 printable characters`);
    }
    validateVerifiedDate(asset.verifiedDate, `${label}.verifiedDate`, errors);
    validateSha256(asset.sha256, `${label}.sha256`, errors);
  });

  return errors;
}

function readLiveManifest() {
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
}

function assetEntry(overrides = {}) {
  return {
    id: "sample-crate",
    kind: "model",
    path: "models/sample-crate.glb",
    source: "Example CC0 Studio",
    author: "Example Author",
    license: "CC0-1.0",
    url: "https://example.com/cc0/sample-crate",
    verifiedDate: "2024-01-31",
    sha256: "0123456789abcdef".repeat(4),
    ...overrides
  };
}

function validManifest() {
  return {
    schemaVersion: SCHEMA_VERSION,
    allowedLicenses: [...REQUIRED_ALLOWED_LICENSES],
    forbiddenLicenses: [...REQUIRED_FORBIDDEN_LICENSES],
    assets: [assetEntry()]
  };
}

function walkAssetFiles(directory, relative = "") {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const relativePath = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...walkAssetFiles(path.join(directory, entry.name), relativePath));
    } else if (entry.isFile() && entry.name !== ".gitkeep" && relativePath !== "PROVENANCE.json") {
      files.push(relativePath);
    }
  }
  return files.sort();
}

test("live PROVENANCE.json parses, declares schemaVersion 1, and validates", () => {
  assert.equal(fs.existsSync(MANIFEST_PATH), true, "public/assets/PROVENANCE.json must exist");
  const manifest = readLiveManifest();
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(Array.isArray(manifest.assets), true);
  assert.deepEqual(validateProvenance(manifest), []);
});

test("live PROVENANCE.json lists every approved license and every forbidden license", () => {
  const manifest = readLiveManifest();
  for (const license of REQUIRED_ALLOWED_LICENSES) {
    assert.ok(manifest.allowedLicenses.includes(license), `allowedLicenses must include ${license}`);
  }
  for (const license of REQUIRED_FORBIDDEN_LICENSES) {
    assert.ok(manifest.forbiddenLicenses.includes(license), `forbiddenLicenses must include ${license}`);
  }
  for (const license of manifest.forbiddenLicenses) {
    assert.equal(manifest.allowedLicenses.includes(license), false, `${license} must not be allowed`);
  }
});

test("asset directories models/, textures/, and hdri/ exist under brooklyn-1984 package assets/", () => {
  const pkgAssetsDir = path.join(ROOT, "public", "worlds", "packages", "brooklyn-1984", "assets");
  for (const kind of Object.keys(ASSET_KINDS)) {
    const directory = path.join(pkgAssetsDir, ASSET_KINDS[kind].directory.replace(/\/$/, ""));
    assert.equal(fs.existsSync(directory), true, `missing asset directory for ${kind}: ${directory}`);
    assert.equal(fs.statSync(directory).isDirectory(), true, `${directory} must be a directory`);
  }
  const pkgManifest = JSON.parse(fs.readFileSync(path.join(pkgAssetsDir, "PROVENANCE.json"), "utf8"));
  assert.deepEqual(validateProvenance(pkgManifest), []);
  const disk = walkAssetFiles(pkgAssetsDir);
  const listed = new Set(pkgManifest.assets.map(a => a.path));
  for (const file of disk) assert.ok(listed.has(file), `orphan file in brooklyn-1984/assets: ${file}`);
  for (const entry of pkgManifest.assets) {
    assert.ok(fs.existsSync(path.join(pkgAssetsDir, entry.path)), `missing listed file: ${entry.path}`);
  }
  // Recorded digests must match the bytes on disk (mirrors the root
  // manifest sha256 check for public/assets/).
  for (const entry of pkgManifest.assets) {
    const bytes = fs.readFileSync(path.join(pkgAssetsDir, entry.path));
    const digest = crypto.createHash("sha256").update(bytes).digest("hex");
    assert.equal(digest, entry.sha256, `brooklyn-1984 asset ${entry.id} checksum mismatch: ${entry.path}`);
  }
});

test("every file under public/assets/ is the manifest, a .gitkeep placeholder, or a listed asset", () => {
  const manifest = readLiveManifest();
  const listed = new Set(manifest.assets.map((asset) => asset.path));
  for (const file of walkAssetFiles(ASSETS_DIR)) {
    assert.equal(listed.has(file), true, `unlisted asset file: ${file}`);
  }
});

test("live PROVENANCE.json entries point at files that exist under public/assets/", () => {
  const manifest = readLiveManifest();
  for (const asset of manifest.assets) {
    const absolute = path.join(ASSETS_DIR, asset.path);
    assert.equal(
      absolute.startsWith(ASSETS_DIR + path.sep),
      true,
      `asset ${asset.id} must resolve inside public/assets/`
    );
    assert.equal(fs.existsSync(absolute), true, `asset ${asset.id} is missing on disk: ${asset.path}`);
  }
});

test("live PROVENANCE.json entries match their recorded sha256 checksums", () => {
  const manifest = readLiveManifest();
  for (const asset of manifest.assets) {
    const bytes = fs.readFileSync(path.join(ASSETS_DIR, asset.path));
    const digest = crypto.createHash("sha256").update(bytes).digest("hex");
    assert.equal(digest, asset.sha256, `asset ${asset.id} checksum mismatch`);
  }
});

test("manifest schema rejects wrong version, unknown fields, and overlapping license lists", () => {
  const wrongVersion = validManifest();
  wrongVersion.schemaVersion = 2;
  assert.ok(validateProvenance(wrongVersion).some((error) => /schemaVersion/.test(error)));

  const unknownField = validManifest();
  unknownField.notes = "extra";
  assert.ok(validateProvenance(unknownField).some((error) => /unknown field/.test(error)));

  const overlap = validManifest();
  overlap.forbiddenLicenses = [...REQUIRED_FORBIDDEN_LICENSES, "MIT"];
  assert.ok(validateProvenance(overlap).some((error) => /both allowed and forbidden/.test(error)));

  const duplicateLicense = validManifest();
  duplicateLicense.allowedLicenses = [...REQUIRED_ALLOWED_LICENSES, "MIT"];
  assert.ok(validateProvenance(duplicateLicense).some((error) => /duplicate license/.test(error)));

  const missingAssets = validManifest();
  delete missingAssets.assets;
  assert.ok(validateProvenance(missingAssets).some((error) => /manifest.assets/.test(error)));
});

test("asset entries require every core field", () => {
  for (const field of REQUIRED_ASSET_FIELDS) {
    const manifest = validManifest();
    delete manifest.assets[0][field];
    const errors = validateProvenance(manifest);
    assert.ok(
      errors.some((error) => error.includes(`${field}: missing field`)),
      `removing ${field} must fail validation`
    );
  }
  const unknownAssetField = validManifest();
  unknownAssetField.assets[0].credits = "extra";
  assert.ok(validateProvenance(unknownAssetField).some((error) => /credits: unknown field/.test(error)));
});

test("CC0 entries may omit author and url while other licenses require both", () => {
  const cc0WithoutAttribution = validManifest();
  delete cc0WithoutAttribution.assets[0].author;
  delete cc0WithoutAttribution.assets[0].url;
  assert.deepEqual(validateProvenance(cc0WithoutAttribution), []);

  const cc0WithEmptyAttribution = validManifest();
  cc0WithEmptyAttribution.assets[0].author = "";
  cc0WithEmptyAttribution.assets[0].url = "";
  assert.deepEqual(validateProvenance(cc0WithEmptyAttribution), []);

  const nonCc0WithoutAttribution = validManifest();
  nonCc0WithoutAttribution.assets[0].license = "MIT";
  delete nonCc0WithoutAttribution.assets[0].author;
  delete nonCc0WithoutAttribution.assets[0].url;
  const errors = validateProvenance(nonCc0WithoutAttribution);
  assert.ok(errors.some((error) => /author: missing field/.test(error)));
  assert.ok(errors.some((error) => /url: missing field/.test(error)));
  assert.ok(errors.some((error) => /url: expected an https URL/.test(error)));

  const cc0WithInvalidUrl = validManifest();
  cc0WithInvalidUrl.assets[0].url = "http://example.com/asset";
  assert.ok(validateProvenance(cc0WithInvalidUrl).some((error) => /url:/.test(error)));
});

test("glTF 2.0 models, PBR textures, and HDRI environments validate per kind", () => {
  const manifest = validManifest();
  manifest.assets = [
    assetEntry({ id: "brick-facade", kind: "model", path: "models/brick-facade.glb" }),
    assetEntry({ id: "street-lamp", kind: "model", path: "models/street-lamp.gltf" }),
    assetEntry({ id: "brick-albedo", kind: "texture", path: "textures/brick-albedo.png" }),
    assetEntry({ id: "brick-normal", kind: "texture", path: "textures/brick-normal.jpg" }),
    assetEntry({ id: "brick-roughness", kind: "texture", path: "textures/brick-roughness.ktx2" }),
    assetEntry({ id: "golden-hour", kind: "hdri", path: "hdri/golden-hour.hdr" }),
    assetEntry({ id: "night-sky", kind: "hdri", path: "hdri/night-sky.exr" })
  ];
  assert.deepEqual(validateProvenance(manifest), []);
});

test("asset kind must match its directory and file extension", () => {
  const wrongDirectory = validManifest();
  wrongDirectory.assets[0] = assetEntry({ kind: "texture", path: "models/brick.png" });
  assert.ok(validateProvenance(wrongDirectory).some((error) => /must live under textures\//.test(error)));

  const wrongExtension = validManifest();
  wrongExtension.assets[0] = assetEntry({ kind: "model", path: "models/brick.png" });
  assert.ok(validateProvenance(wrongExtension).some((error) => /unsupported extension/.test(error)));

  const hdriAsModel = validManifest();
  hdriAsModel.assets[0] = assetEntry({ kind: "model", path: "hdri/golden-hour.hdr" });
  assert.ok(validateProvenance(hdriAsModel).some((error) => /must live under models\//.test(error)));

  const unknownKind = validManifest();
  unknownKind.assets[0] = assetEntry({ kind: "video", path: "models/sample-crate.glb" });
  assert.ok(validateProvenance(unknownKind).some((error) => /kind: expected one of/.test(error)));

  const userOwnedAudio = validManifest();
  userOwnedAudio.allowedLicenses.push("User-Owned-Original");
  userOwnedAudio.assets[0] = assetEntry({
    id: "user-piano-clip",
    kind: "audio",
    path: "audio/piano.mp3",
    license: "User-Owned-Original",
    author: "Project Owner"
  });
  delete userOwnedAudio.assets[0].url;
  assert.deepEqual(validateProvenance(userOwnedAudio), []);
});

test("asset paths must stay relative to public/assets/", () => {
  for (const badPath of ["/models/crate.glb", "models\\crate.glb", "../crate.glb", "models/../../crate.glb", "C:/assets/crate.glb", "https://example.com/crate.glb", "models/./crate.glb", "models/crate?raw=1"]) {
    const manifest = validManifest();
    manifest.assets[0].path = badPath;
    const errors = validateProvenance(manifest);
    assert.ok(
      errors.some((error) => error.includes("path:")),
      `path ${badPath} must be rejected`
    );
  }

  const duplicatePath = validManifest();
  duplicatePath.assets.push(assetEntry({ id: "sample-crate-copy" }));
  assert.ok(validateProvenance(duplicatePath).some((error) => /duplicate path/.test(error)));

  const duplicatePathCaseInsensitive = validManifest();
  duplicatePathCaseInsensitive.assets.push(assetEntry({ id: "sample-crate-copy", path: "models/Sample-Crate.GLB" }));
  assert.ok(validateProvenance(duplicatePathCaseInsensitive).some((error) => /duplicate path/.test(error)));

  const duplicateId = validManifest();
  duplicateId.assets.push(assetEntry({ path: "models/sample-crate-copy.glb" }));
  assert.ok(validateProvenance(duplicateId).some((error) => /duplicate id/.test(error)));
});

test("forbidden and unknown licenses are rejected while approved licenses pass", () => {
  for (const forbiddenLicense of REQUIRED_FORBIDDEN_LICENSES) {
    const manifest = validManifest();
    manifest.assets[0].license = forbiddenLicense;
    const errors = validateProvenance(manifest);
    assert.ok(
      errors.some((error) => /forbidden license/.test(error)),
      `license ${forbiddenLicense} must be rejected as forbidden`
    );
  }

  for (const unknownLicense of ["CC-BY-4.0", "WTFPL", "Proprietary", ""]) {
    const manifest = validManifest();
    manifest.assets[0].license = unknownLicense;
    assert.ok(
      validateProvenance(manifest).some((error) => /license:/.test(error)),
      `license ${unknownLicense || "(empty)"} must be rejected`
    );
  }

  for (const allowedLicense of REQUIRED_ALLOWED_LICENSES) {
    const manifest = validManifest();
    manifest.assets[0].license = allowedLicense;
    assert.deepEqual(validateProvenance(manifest), [], `license ${allowedLicense} must be accepted`);
  }
});

test("forbidden license families are rejected by prefix, not only by exact token", () => {
  for (const forbiddenLicense of ["GPL-3.0-only", "GPL-2.0-or-later", "AGPL-3.0-only", "LGPL-2.1-only", "CC-BY-NC-4.0", "CC-BY-NC-SA-4.0"]) {
    const manifest = validManifest();
    manifest.assets[0].license = forbiddenLicense;
    assert.ok(
      validateProvenance(manifest).some((error) => /forbidden license/.test(error)),
      `license ${forbiddenLicense} must be rejected as a forbidden family`
    );
  }
});

test("sha256 checksums must be 64 lowercase hexadecimal characters", () => {
  const validChecksums = ["a".repeat(64), "0123456789abcdef".repeat(4)];
  for (const checksum of validChecksums) {
    const manifest = validManifest();
    manifest.assets[0].sha256 = checksum;
    assert.deepEqual(validateProvenance(manifest), [], `checksum ${checksum} must be accepted`);
  }

  for (const badChecksum of ["", "A".repeat(64), "g".repeat(64), "a".repeat(63), "a".repeat(65), 123]) {
    const manifest = validManifest();
    manifest.assets[0].sha256 = badChecksum;
    assert.ok(
      validateProvenance(manifest).some((error) => /sha256:/.test(error)),
      `checksum ${String(badChecksum) || "(empty)"} must be rejected`
    );
  }
});

test("asset urls must be credential-free https and dates must be real and not in the future", () => {
  for (const badUrl of ["http://example.com/asset", "https://user:pass@example.com/asset", "example.com/asset", "ftp://example.com/asset"]) {
    const manifest = validManifest();
    manifest.assets[0].url = badUrl;
    assert.ok(validateProvenance(manifest).some((error) => /url:/.test(error)), `url ${badUrl} must be rejected`);
  }

  for (const badDate of ["31-01-2024", "2024-13-01", "2024-02-30", "9999-12-31", ""]) {
    const manifest = validManifest();
    manifest.assets[0].verifiedDate = badDate;
    assert.ok(
      validateProvenance(manifest).some((error) => /verifiedDate:/.test(error)),
      `verifiedDate ${badDate || "(empty)"} must be rejected`
    );
  }

  const missingAuthor = validManifest();
  missingAuthor.assets[0].license = "MIT";
  missingAuthor.assets[0].author = "   ";
  assert.ok(validateProvenance(missingAuthor).some((error) => /author:/.test(error)));
});

console.log("Assets provenance tests OK: schema, kinds, checksums, relative paths, license guard, https urls, and verified dates.");
