import assert from "node:assert/strict";
import test from "node:test";
import serverContentTypes from "../server-content-types.js";

const { CONTENT_TYPES, getContentType } = serverContentTypes;

test("static server MIME map covers the browser assets shipped under public/", () => {
  const expected = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".png": "image/png",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
    ".wasm": "application/wasm",
    ".mp3": "audio/mpeg",
    ".mp4": "video/mp4"
  };
  for (const [extension, mime] of Object.entries(expected)) {
    assert.equal(CONTENT_TYPES[extension], mime, extension);
  }
  assert.equal(Object.keys(CONTENT_TYPES).length, Object.keys(expected).length, "no surprise MIME entries");
  assert.equal(Object.isFrozen(CONTENT_TYPES), true);
});

test("getContentType is case-insensitive, path-safe, and falls back to octet-stream", () => {
  assert.equal(getContentType("public/index.html"), "text/html; charset=utf-8");
  assert.equal(getContentType("public/media/cover.PNG"), "image/png");
  assert.equal(getContentType("C:\\worlds\\texture.WebP"), "image/webp");
  assert.equal(getContentType("public/fonts/body.woff2"), "font/woff2");
  assert.equal(getContentType("public/src/wasm/core.wasm"), "application/wasm");
  assert.equal(getContentType("public/favicon.ico"), "image/x-icon");
  assert.equal(getContentType("public/media/mysterious-blues.mp4"), "video/mp4");
  assert.equal(getContentType("public/media/CLIP.MP4"), "video/mp4");
  assert.equal(getContentType("public/unknown.bin"), "application/octet-stream");
  assert.equal(getContentType("LICENSE"), "application/octet-stream");
  assert.equal(getContentType(""), "application/octet-stream");
});
