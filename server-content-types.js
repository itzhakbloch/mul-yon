// Static file content types served by server.js.
// Built-in Node only: no MIME dependency, no network, no third-party package.
const CONTENT_TYPES = Object.freeze({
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
});

function getContentType(filePath) {
  const dot = String(filePath).lastIndexOf(".");
  const extension = dot === -1 ? "" : String(filePath).slice(dot).toLowerCase();
  return CONTENT_TYPES[extension] || "application/octet-stream";
}

module.exports = { CONTENT_TYPES, getContentType };
