import test from "node:test";
import assert from "node:assert/strict";

import {
  RENDERER_ENGINE_LEGACY,
  RENDERER_ENGINE_THREE,
  isBrooklynStreetData,
  normalizeEngineName,
  parseRendererPreferenceFromSearch,
  resolveInitialBrooklynEnginePreference
} from "../public/src/core/worlds/renderer-preference.js";

test("normalizeEngineName accepts legacy/three aliases and falls back", () => {
  assert.equal(normalizeEngineName("webgl1"), RENDERER_ENGINE_LEGACY);
  assert.equal(normalizeEngineName("legacy"), RENDERER_ENGINE_LEGACY);
  assert.equal(normalizeEngineName("three"), RENDERER_ENGINE_THREE);
  assert.equal(normalizeEngineName("pbr"), RENDERER_ENGINE_THREE);
  assert.equal(normalizeEngineName("unknown", RENDERER_ENGINE_THREE), RENDERER_ENGINE_THREE);
  assert.equal(normalizeEngineName(null, RENDERER_ENGINE_THREE), RENDERER_ENGINE_THREE);
});

test("parseRendererPreferenceFromSearch reads renderer/engine/brooklyn params", () => {
  assert.equal(parseRendererPreferenceFromSearch("?renderer=webgl1"), RENDERER_ENGINE_LEGACY);
  assert.equal(parseRendererPreferenceFromSearch("?engine=three"), RENDERER_ENGINE_THREE);
  assert.equal(parseRendererPreferenceFromSearch("?brooklyn=legacy"), RENDERER_ENGINE_LEGACY);
  assert.equal(parseRendererPreferenceFromSearch("?foo=bar"), null);
  assert.equal(parseRendererPreferenceFromSearch("not a url %"), null);
});

test("explicit URL renderer wins over stale in-memory preference", () => {
  assert.equal(
    resolveInitialBrooklynEnginePreference("?renderer=three", RENDERER_ENGINE_LEGACY),
    RENDERER_ENGINE_THREE
  );
  assert.equal(
    resolveInitialBrooklynEnginePreference("?renderer=webgl1", RENDERER_ENGINE_THREE),
    RENDERER_ENGINE_LEGACY
  );
});

test("preferred engine is used only when URL has no explicit renderer", () => {
  assert.equal(resolveInitialBrooklynEnginePreference("", RENDERER_ENGINE_LEGACY), RENDERER_ENGINE_LEGACY);
  assert.equal(resolveInitialBrooklynEnginePreference("", RENDERER_ENGINE_THREE), RENDERER_ENGINE_THREE);
  assert.equal(resolveInitialBrooklynEnginePreference("", null), RENDERER_ENGINE_THREE);
});

test("isBrooklynStreetData detects street worlds only", () => {
  assert.equal(isBrooklynStreetData({ street: {}, buildings: [] }), true);
  assert.equal(isBrooklynStreetData({ buildings: [] }), false);
  assert.equal(isBrooklynStreetData(null), false);
});
