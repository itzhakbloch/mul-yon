import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  MEDIA_INDEX_VERSION,
  MEDIA_KINDS,
  listMediaItems,
  getMediaItem,
  validateMediaItem,
  validateMediaIndex,
  filterMediaItems
} from "../public/src/hub/media-index.js";

test("media index: ships Mysterious Blues video entry and validates cleanly", () => {
  assert.equal(MEDIA_INDEX_VERSION, 1);
  assert.deepEqual(MEDIA_KINDS, ["audio", "video", "image", "stream"]);
  const items = listMediaItems();
  assert.deepEqual(items, [
    {
      id: "mysterious-blues",
      titleEn: "Mysterious Blues",
      kind: "video",
      src: "./media/mysterious-blues.mp4",
      tags: ["original", "blues", "music"]
    }
  ]);
  assert.deepEqual(validateMediaIndex(), []);
  assert.ok(fs.existsSync(path.join(process.cwd(), "public/media/mysterious-blues.mp4")));
});

test("media index: validates safe relative items and rejects external URLs and PII", () => {
  const sample = {
    id: "clip-one",
    titleEn: "Clip One",
    kind: "audio",
    src: "./media/clip-one.ogg",
    durationSeconds: 42,
    tags: ["intro"]
  };
  assert.deepEqual(validateMediaItem(sample), []);
  assert.deepEqual(validateMediaIndex([sample]), []);
  assert.equal(getMediaItem("clip-one", [sample]).id, "clip-one");
  assert.equal(filterMediaItems([sample], { kind: "audio", text: "clip" }).length, 1);
  assert.equal(filterMediaItems([sample], { kind: "video" }).length, 0);

  for (const badSrc of ["https://cdn.example/a.mp4", "http://evil.test/x", "//evil.test/x", "javascript:alert(1)", "data:text/html,hi", "#hash-only", "a\\b"]) {
    const errs = validateMediaItem({ ...sample, src: badSrc });
    assert.ok(errs.length > 0, `expected rejection for ${badSrc}`);
  }

  const piiErrs = validateMediaItem({ ...sample, email: "user@example.com" });
  assert.ok(piiErrs.some((e) => e.includes("email")));
});
