import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PROCEDURAL_TEXTURES_VERSION,
  PROCEDURAL_TEXTURE_RECIPES,
  TEXTURE_VARIANTS,
  createCanvasTexture,
  createProceduralTextureRegistry,
  createSeededRandom,
  getProceduralTextureManifest,
  getProceduralTextureRecipe,
  getTextureCacheKey,
  isPowerOfTwo,
  listProceduralTextureKeys,
  resolveTextureOptions,
  validateAllProceduralTextureRecipes,
  validateTextureRecipe
} from "../public/src/procedural-textures.js";

function makeFakeDocument() {
  const calls = { created: 0 };
  const doc = {
    createElement(tag) {
      if (tag !== "canvas") return null;
      calls.created += 1;
      let _width = 0;
      let _height = 0;
      const ctx = {
        save() {},
        restore() {},
        clearRect() {},
        fillRect() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        stroke() {},
        fill() {},
        arc() {},
        ellipse() {},
        bezierCurveTo() {},
        closePath() {},
        createLinearGradient() {
          return { addColorStop() {} };
        },
        createRadialGradient() {
          return { addColorStop() {} };
        },
        getImageData(_x, _y, w, h) {
          return { data: new Uint8ClampedArray(w * h * 4).fill(120) };
        },
        putImageData() {},
        strokeRect() {},
        translate() {},
        rotate() {},
        set fillStyle(_v) {},
        get fillStyle() { return "#000"; },
        set strokeStyle(_v) {},
        get strokeStyle() { return "#000"; },
        set lineWidth(_v) {},
        get lineWidth() { return 1; },
        set lineCap(_v) {},
        get lineCap() { return "butt"; },
        set globalAlpha(_v) {},
        get globalAlpha() { return 1; }
      };
      return {
        get width() { return _width; },
        set width(v) { _width = v; },
        get height() { return _height; },
        set height(v) { _height = v; },
        getContext(kind) {
          return kind === "2d" ? ctx : null;
        }
      };
    }
  };
  return { doc, calls };
}

test("exports a versioned recipe list with expected Brooklyn texture keys", () => {
  assert.equal(PROCEDURAL_TEXTURES_VERSION, 1);
  assert.ok(Array.isArray(PROCEDURAL_TEXTURE_RECIPES));
  assert.deepEqual(listProceduralTextureKeys(), [
    "asphalt",
    "brick-brownstone",
    "sidewalk",
    "window-pane",
    "wood-awning"
  ]);
});

test("every recipe has power-of-two dimensions and valid deterministic config", () => {
  for (const recipe of PROCEDURAL_TEXTURE_RECIPES) {
    assert.equal(isPowerOfTwo(recipe.width), true, `${recipe.key} width must be POT`);
    assert.equal(isPowerOfTwo(recipe.height), true, `${recipe.key} height must be POT`);
    assert.ok([256, 512].includes(recipe.width), `${recipe.key} width should be 256 or 512`);
    assert.ok([256, 512].includes(recipe.height), `${recipe.key} height should be 256 or 512`);
    assert.equal(Number.isInteger(recipe.seed), true, `${recipe.key} seed must be integer`);
    assert.ok(recipe.seed >= 0, `${recipe.key} seed must be non-negative`);
    assert.equal(typeof recipe.tileable, "boolean", `${recipe.key} tileable must be boolean`);
    assert.equal(recipe.tileable, true, `${recipe.key} should be tileable by default`);
    assert.equal(typeof recipe.label, "string");
    assert.ok(recipe.label.length > 0);
    assert.ok(Array.isArray(recipe.variants));
    assert.ok(recipe.variants.length > 0);
    assert.ok(recipe.variants.includes(recipe.defaultOptions.variant));
  }
});

test("recipe keys are unique and manifest mirrors recipes", () => {
  const keys = listProceduralTextureKeys();
  assert.equal(new Set(keys).size, keys.length);
  const manifest = getProceduralTextureManifest();
  assert.equal(manifest.length, PROCEDURAL_TEXTURE_RECIPES.length);
  assert.deepEqual(manifest.map((m) => m.key), keys);
  for (const entry of manifest) {
    const recipe = getProceduralTextureRecipe(entry.key);
    assert.ok(recipe);
    assert.equal(entry.width, recipe.width);
    assert.equal(entry.height, recipe.height);
    assert.equal(entry.seed, recipe.seed);
    assert.equal(entry.tileable, recipe.tileable);
  }
});

test("validateTextureRecipe / validateAllProceduralTextureRecipes accept valid recipes", () => {
  for (const recipe of PROCEDURAL_TEXTURE_RECIPES) {
    const result = validateTextureRecipe(recipe);
    assert.deepEqual(result, { ok: true, errors: [] });
  }
  assert.deepEqual(validateAllProceduralTextureRecipes(PROCEDURAL_TEXTURE_RECIPES), { ok: true, errors: [] });
});

test("validateTextureRecipe rejects invalid recipe shapes", () => {
  assert.equal(validateTextureRecipe(null).ok, false);
  assert.equal(validateTextureRecipe({}).ok, false);
  const bad = {
    key: "x",
    label: "X",
    width: 300,
    height: 256,
    seed: -1,
    tileable: "yes",
    variants: ["a", "a"],
    defaultOptions: { variant: "b" }
  };
  const result = validateTextureRecipe(bad);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes("width")));
  assert.ok(result.errors.some((e) => e.includes("seed")));
  assert.ok(result.errors.some((e) => e.includes("tileable")));
  assert.ok(result.errors.some((e) => e.includes("duplicate variant")));
  assert.ok(result.errors.some((e) => e.includes("defaultOptions.variant")));
});

test("validateAllProceduralTextureRecipes catches duplicate keys", () => {
  const duped = [PROCEDURAL_TEXTURE_RECIPES[0], { ...PROCEDURAL_TEXTURE_RECIPES[0] }];
  const result = validateAllProceduralTextureRecipes(duped);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes("duplicate key")));
});

test("resolveTextureOptions normalizes variants, seeds, sizes, and tileable flag", () => {
  const resolved = resolveTextureOptions("asphalt", { variant: "crosswalk", seed: 42 });
  assert.deepEqual(resolved, {
    key: "asphalt",
    variant: "crosswalk",
    width: 512,
    height: 512,
    seed: 42,
    tileable: true
  });

  // Unknown variant falls back to recipe default
  const fallback = resolveTextureOptions("window-pane", { variant: "nope", seed: "bad" });
  assert.equal(fallback.variant, "warm");
  assert.equal(fallback.seed, 4096); // recipe default

  // Non-POT size falls back to recipe size
  const badSize = resolveTextureOptions("sidewalk", { width: 300, height: 100 });
  assert.equal(badSize.width, 512);
  assert.equal(badSize.height, 512);

  // explicit tileable override is preserved
  const noTile = resolveTextureOptions("wood-awning", { tileable: false });
  assert.equal(noTile.tileable, false);
});

test("resolveTextureOptions throws on unknown key", () => {
  assert.throws(() => resolveTextureOptions("missing"), /Unknown procedural texture key/);
  assert.throws(() => resolveTextureOptions(""), /Unknown procedural texture key/);
  assert.throws(() => resolveTextureOptions(null), /Unknown procedural texture key/);
});

test("getTextureCacheKey is deterministic and sensitive to meaningful options", () => {
  const a = getTextureCacheKey("asphalt", { variant: "plain", seed: 1337 });
  const b = getTextureCacheKey("asphalt", { variant: "plain", seed: 1337 });
  const c = getTextureCacheKey("asphalt", { variant: "crosswalk", seed: 1337 });
  const d = getTextureCacheKey("asphalt", { variant: "plain", seed: 99 });
  const e = getTextureCacheKey("asphalt", { variant: "plain", seed: 1337, tileable: false });
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.notEqual(a, d);
  assert.notEqual(a, e);
  assert.match(a, /^ptx:1:asphalt:plain:512:512:1337:tile$/);
  assert.match(e, /:notile$/);
});

test("createSeededRandom is deterministic for the same seed", () => {
  const randA = createSeededRandom(1234);
  const randB = createSeededRandom(1234);
  const seqA = [randA(), randA(), randA(), randA(), randA()];
  const seqB = [randB(), randB(), randB(), randB(), randB()];
  assert.deepEqual(seqA, seqB);
  for (const n of seqA) {
    assert.equal(typeof n, "number");
    assert.ok(n >= 0 && n < 1);
  }
  const randC = createSeededRandom(9999);
  const seqC = [randC(), randC(), randC(), randC(), randC()];
  assert.notDeepEqual(seqA, seqC);
});

test("createCanvasTexture throws a clear error when Canvas is unavailable (Node/no document)", () => {
  assert.throws(
    () => createCanvasTexture("asphalt", { variant: "plain" }),
    /requires a document with createElement/
  );
});

test("createCanvasTexture works with an injected document/canvas factory", () => {
  const { doc, calls } = makeFakeDocument();
  const result = createCanvasTexture("brick-brownstone", { variant: "brick", seed: 7 }, { document: doc });
  assert.equal(result.key, "brick-brownstone");
  assert.equal(result.variant, "brick");
  assert.equal(result.width, 512);
  assert.equal(result.height, 512);
  assert.equal(result.seed, 7);
  assert.equal(result.tileable, true);
  assert.equal(result.cacheKey, "ptx:1:brick-brownstone:brick:512:512:7:tile");
  assert.ok(result.canvas);
  assert.equal(result.canvas.width, 512);
  assert.equal(result.canvas.height, 512);
  assert.equal(calls.created, 1);
});

test("createProceduralTextureRegistry caches by key and disposes safely", () => {
  const { doc, calls } = makeFakeDocument();
  const registry = createProceduralTextureRegistry({ document: doc });

  const a = registry.get("sidewalk");
  const b = registry.get("sidewalk"); // same default options
  const c = registry.get("sidewalk", { seed: 999 }); // different seed

  assert.equal(a, b, "same key/options should return cached entry");
  assert.notEqual(a, c, "different options should produce different entry");
  assert.equal(calls.created, 2);
  assert.equal(registry.size(), 2);
  assert.equal(registry.has("sidewalk"), true);
  assert.equal(registry.has("sidewalk", { seed: 999 }), true);
  assert.equal(registry.has("sidewalk", { seed: 1 }), false);
  assert.equal(registry.peek("sidewalk"), a);
  assert.equal(registry.peek("sidewalk", { seed: 1 }), null);

  const keys = registry.keys();
  assert.ok(keys.includes(getTextureCacheKey("sidewalk")));
  assert.ok(keys.includes(getTextureCacheKey("sidewalk", { seed: 999 })));

  registry.dispose();
  assert.equal(registry.size(), 0);
  assert.deepEqual(registry.keys(), []);
  // dispose zeroes canvas dimensions to release backing store
  assert.equal(a.canvas.width, 0);
  assert.equal(a.canvas.height, 0);
});

test("registry throws clear error when canvas unavailable and no entry cached", () => {
  const registry = createProceduralTextureRegistry(); // no document in Node
  assert.throws(() => registry.get("window-pane"), /requires a document with createElement/);
  assert.equal(registry.size(), 0);
});

test("all declared texture variants resolve and produce distinct cache keys", () => {
  const seen = new Set();
  for (const [key, variants] of Object.entries(TEXTURE_VARIANTS)) {
    for (const variant of variants) {
      const resolved = resolveTextureOptions(key, { variant });
      assert.equal(resolved.key, key);
      assert.equal(resolved.variant, variant);
      const cacheKey = getTextureCacheKey(key, { variant });
      assert.ok(!seen.has(cacheKey), `cache key collision: ${cacheKey}`);
      seen.add(cacheKey);
    }
  }
  // 3 + 2 + 1 + 2 + 2 = 10
  assert.equal(seen.size, 10);
});

test("every recipe variant paints without throwing when a 2D canvas context is available", () => {
  const { doc, calls } = makeFakeDocument();
  const registry = createProceduralTextureRegistry({ document: doc });
  let count = 0;
  for (const recipe of PROCEDURAL_TEXTURE_RECIPES) {
    for (const variant of recipe.variants) {
      const entry = registry.get(recipe.key, { variant });
      assert.equal(entry.key, recipe.key);
      assert.equal(entry.variant, variant);
      assert.ok(isPowerOfTwo(entry.width));
      assert.ok(isPowerOfTwo(entry.height));
      assert.equal(entry.tileable, true);
      count += 1;
    }
  }
  assert.equal(count, 10);
  assert.equal(calls.created, 10);
  registry.dispose();
  assert.equal(registry.size(), 0);
});
