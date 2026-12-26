import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  BROOKLYN_LOCAL_PBR_TEXTURES,
  isBrooklynProceduralRenderer,
  loadBrooklynLocalPbrTextures
} from "../src/scene/brooklyn-local-pbr.js";
import { parseImageDimensions } from "../../../../../tools/check-asset-budget.mjs";

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, "public", "worlds", "packages", "brooklyn-1984", "assets");

test("Brooklyn local PBR manifest files exist and match provenance entries", () => {
  const provenance = JSON.parse(fs.readFileSync(path.join(ASSETS_DIR, "PROVENANCE.json"), "utf8"));
  const listed = new Set(provenance.assets.map(asset => asset.path));
  for (const texture of BROOKLYN_LOCAL_PBR_TEXTURES) {
    const relativePath = `textures/${texture.file}`;
    const absolutePath = path.join(ASSETS_DIR, relativePath);
    assert.ok(fs.existsSync(absolutePath), `missing ${relativePath}`);
    assert.ok(listed.has(relativePath), `unregistered ${relativePath}`);
    assert.deepEqual(parseImageDimensions(fs.readFileSync(absolutePath)), {
      format: "jpeg",
      width: 512,
      height: 512
    });
  }
  assert.equal(fs.readdirSync(path.join(ASSETS_DIR, "textures"))
    .some(file => file.endsWith("_1k.jpg")), false);
});

test("local PBR diffuse maps use sRGB while normal and roughness maps use NoColorSpace", () => {
  const textures = [];
  const loaded = [];
  const disposables = [];
  class TextureLoader {
    load(url, onLoad) {
      const texture = {
        url,
        repeat: { set(x, y) { this.x = x; this.y = y; } },
        dispose() {}
      };
      textures.push(texture);
      onLoad(texture);
      return texture;
    }
  }
  const THREE = {
    TextureLoader,
    SRGBColorSpace: "srgb",
    NoColorSpace: "none",
    RepeatWrapping: "repeat",
    LinearMipmapLinearFilter: "trilinear",
    LinearFilter: "linear"
  };

  loadBrooklynLocalPbrTextures(THREE, {
    disposables,
    anisotropy: 8,
    repeats: { brick: [6, 4] },
    onTexture: (surface, channel, texture) => loaded.push({ surface, channel, texture })
  });

  assert.equal(loaded.length, 15);
  assert.equal(disposables.length, 15);
  for (const { channel, texture } of loaded) {
    assert.equal(texture.colorSpace, channel === "diffuse" ? "srgb" : "none");
    assert.equal(texture.wrapS, "repeat");
    assert.equal(texture.generateMipmaps, true);
    assert.equal(texture.minFilter, "trilinear");
    assert.equal(texture.magFilter, "linear");
    assert.equal(texture.anisotropy, 8);
  }
  assert.equal(textures.find(texture => texture.url.endsWith("red_brick_diff_512.jpg")).repeat.x, 6);
});

test("failed texture loads retain the procedural materials without invoking upgrades", () => {
  let upgrades = 0;
  const originalWarn = console.warn;
  console.warn = () => {};
  class FailingTextureLoader {
    load(_url, _onLoad, _onProgress, onError) {
      onError(new Error("offline"));
      return null;
    }
  }
  try {
    loadBrooklynLocalPbrTextures({ TextureLoader: FailingTextureLoader }, {
      onTexture: () => { upgrades += 1; }
    });
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(upgrades, 0);
});

test("procedural query bypasses local texture loading and Node has no DOM dependency", () => {
  assert.equal(isBrooklynProceduralRenderer("?renderer=procedural"), true);
  assert.equal(isBrooklynProceduralRenderer("?renderer=three"), false);
  let loads = 0;
  class TextureLoader {
    load() {
      loads += 1;
    }
  }
  const THREE = { TextureLoader };

  assert.doesNotThrow(() => loadBrooklynLocalPbrTextures({}));
  loadBrooklynLocalPbrTextures(THREE, { searchString: "?renderer=procedural" });
  assert.equal(loads, 0);
});
