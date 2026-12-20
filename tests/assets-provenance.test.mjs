// License-guard tests for public/assets/PROVENANCE.json.
// Pure, zero-dependency Node test: reads the live ledger, validates its schema,
// and proves the validator rejects forbidden licenses, unknown licenses,
// traversal paths, non-https URLs, malformed dates, and incomplete entries.
// Asset `path` values are relative to `public/assets/` (see docs/THREE_JS_MIGRATION_PLAN.md).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, "public", "assets");
const MANIFEST_PATH = path.join(ASSETS_DIR, "PROVENANCE.json");

const SCHEMA_VERSION = 1;
const REQUIRED_ALLOWED_LICENSES = ["CC0-1.0", "MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC"];
const REQUIRED_FORBIDDEN_LICENSES = ["GPL", "AGPL", "LGPL", "CC-BY-NC", "editorial-only", "unlicensed"];
const REQUIRED_ASSET_FIELDS = ["id", "path", "source", "author", "license", "url", "verifiedDate"];

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LICENSE_TOKEN = /^[A-Za-z0-9][A-Za-z0-9.+-]*$/;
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
    for (const key of Object.keys(asset)) {
      if (!REQUIRED_ASSET_FIELDS.includes(key)) errors.push(`${label}.${key}: unknown field`);
    }
    for (const field of REQUIRED_ASSET_FIELDS) {
      if (!(field in asset)) errors.push(`${label}.${field}: missing field`);
    }

    if (typeof asset.id !== "string" || asset.id.length > 64 || !ID_PATTERN.test(asset.id)) {
      errors.push(`${label}.id: expected a kebab-case identifier`);
    } else {
      if (seenIds.has(asset.id)) errors.push(`${label}.id: duplicate id "${asset.id}"`);
      seenIds.add(asset.id);
    }

    validateAssetPath(asset.path, `${label}.path`, errors);
    if (typeof asset.path === "string") {
      if (seenPaths.has(asset.path)) errors.push(`${label}.path: duplicate path "${asset.path}"`);
      seenPaths.add(asset.path);
    }

    if (!isPrintableText(asset.source, 2, 200)) errors.push(`${label}.source: expected 2-200 printable characters`);
    if (!isPrintableText(asset.author, 2, 120)) errors.push(`${label}.author: expected 2-120 printable characters`);

    if (typeof asset.license !== "string" || !LICENSE_TOKEN.test(asset.license)) {
      errors.push(`${label}.license: expected a license identifier`);
    } else if (forbidden.has(asset.license)) {
      errors.push(`${label}.license: forbidden license "${asset.license}"`);
    } else if (!allowed.has(asset.license)) {
      errors.push(`${label}.license: unknown license "${asset.license}"`);
    }

    validateAssetUrl(asset.url, `${label}.url`, errors);
    validateVerifiedDate(asset.verifiedDate, `${label}.verifiedDate`, errors);
  });

  return errors;
}

function readLiveManifest() {
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
}

function validManifest() {
  return {
    schemaVersion: SCHEMA_VERSION,
    allowedLicenses: [...REQUIRED_ALLOWED_LICENSES],
    forbiddenLicenses: [...REQUIRED_FORBIDDEN_LICENSES],
    assets: [
      {
        id: "sample-crate",
        path: "models/sample-crate.glb",
        source: "Example CC0 Studio",
        author: "Example Author",
        license: "CC0-1.0",
        url: "https://example.com/cc0/sample-crate",
        verifiedDate: "2024-01-31"
      }
    ]
  };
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

test("asset entries require every documented field", () => {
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
  duplicatePath.assets.push({ ...duplicatePath.assets[0], id: "sample-crate-copy" });
  assert.ok(validateProvenance(duplicatePath).some((error) => /duplicate path/.test(error)));

  const duplicateId = validManifest();
  duplicateId.assets.push({ ...duplicateId.assets[0], path: "models/sample-crate-copy.glb" });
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

  for (const unknownLicense of ["CC-BY-4.0", "CC-BY-NC-SA-4.0", "WTFPL", "Proprietary", ""]) {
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
  missingAuthor.assets[0].author = "   ";
  assert.ok(validateProvenance(missingAuthor).some((error) => /author:/.test(error)));
});

console.log("Assets provenance tests OK: schema, required fields, relative paths, license guard, https urls, and verified dates.");
