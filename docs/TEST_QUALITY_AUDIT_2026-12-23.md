# Test Quality Audit - `tests/*.test.mjs` (2026-12-23)

Role: QA Architect & Test-Suite Auditor (STRICT READ-ONLY on all code, configs, and test files).
Scope: all 128 files matching `tests/*.test.mjs`.
Method: read-only static scan plus targeted line inspection. Every finding records exact `file:line`, category, a short evidence snippet, impact, confidence, and a one-sentence remediation direction.

## 1. Progress table (batches of ~20 files)

| Batch | Files | Domain | Status | Flagged `file:line` |
|---|---|---|---|---|
| B1 | 20 | account-store ... arcade-rally | audited | account-store:257-259; arcade-cabinets:149-151; arcade-maze:175-179; arcade-snake:124-127; app-panels-hygiene:88,133,134-136,179-195; arcade-maze-session:354 |
| B2 | 20 | arcade-session ... brooklyn-stage5 | audited | avatar-builder:231-234; brooklyn-slice2-perf:39,47; brooklyn-cast-stage2:59,79; brooklyn-cast-polish-stage2:59,64; brooklyn-brick-shimmer:45,75 |
| B3 | 20 | build-repo-map ... expansions-submarine | audited | build-repo-map:95,112,148-150; car-controller:96-98; diag-perf-telemetry:25-28,51,53,55; expansions-camera-extra:49,91,123,169; expansions-space:98,320; expansions-submarine:97,135,198 |
| B4 | 20 | expansions-underwater-worlds ... module-registry | audited | expansions-underwater:148; hub-ui-static:124; spatial-descriptions:56-64; map-provider:287-289; iris-verifier:192-197; storefront-catalog:105-107; storefront-hours:152-155; zone-rules:113-117; world-registry:261-265; semantic-input:26,122-124,299-302 |
| B5 | 20 | net-* ... pillar-spatial-audio | audited | net-e2e-integration:26,60,80,88,94,98,100,120,158,173-175; net-phase1-regressions:119,124-125,126,128; server-security:54; pillar-education, pillar-home-editor, pillar-moderation (largest files) |
| B6 | 20 | procedural-textures ... theater-screen | audited | prop-inspector:207-211; split-app:775,783; split-renderer:101,106-107; stage2b-seams (portal data asserts: 129-193) |
| B7 | 12 | three-engine-telemetry ... zone-visuals | audited | three-engine-telemetry:5,16,37,69,92-96,149-161,222; three-stage2a:247-258,269-272; three-stage2b-brooklyn:62,461,642,730,735,739 |

Findings are flushed within each batch above; the full detail follows.

## 2. Findings

### 2.1 Flake sources (quota killers)

| File:Line | Category | Evidence (short) | Impact | Confidence | Remediation |
|---|---|---|---|---|---|
| tests/net-e2e-integration.test.mjs:94,98,100,120,158 | Flake sources (quota killers) | `await sleep(50);`, `await sleep(20);`, `await sleep(120);`, `await sleep(300);`, `await sleep(100);` gate event-driven assertions (A/B AOI sync, A eviction, rate limit) | AGENT-RETRY | High | Replace fixed sleeps with condition-based waits that poll for the expected message or state. |
| tests/three-engine-telemetry.test.mjs:222 | Flake sources (quota killers) | `assert.ok(report.frame.p50Ms >= 16 && report.frame.maxMs >= 20);` hard wall-clock ms thresholds | AGENT-RETRY | High | Assert statistical invariants (sample count, relative percentile ordering) instead of absolute ms bounds. |
| tests/three-engine-telemetry.test.mjs:5,92-96 | Flake sources (quota killers) | `const STUB_MODULES = new Map([...])` plus a `registerHooks` resolve hook that returns `data:text/javascript;base64,...` stubs for three, cannon-es, GLTFLoader, HDRLoader, Sky | AGENT-RETRY | High | Inject fake modules through dependency seams instead of process-global module hooks. |
| tests/three-engine-telemetry.test.mjs:16,37,69,149-161 | Flake sources (quota killers) | Monkey-patches `globalThis.window`, `globalThis.document`, `globalThis.location`, `globalThis.__threeEngineTestRendererInfo`, `globalThis.__threeEngineTestAdapterState` to synthesize WebGL renderer info and adapter scheduler state | AGENT-RETRY | High | Pass injected telemetry/state via engine options instead of mutating globalThis. |
| tests/server-security.test.mjs:54 | Flake sources (quota killers) | `socket.setTimeout(3000, () => { socket.destroy(); resolve(data); });` timer never cleared; socket not destroyed on `end`/`error` | AGENT-RETRY | Medium | Clear the timeout and destroy the socket in a `finally`. |
| tests/net-e2e-integration.test.mjs:60 | Flake sources (quota killers) | `t.after(() => { try { aWs.close(); } catch {} try { bWs.close(); } catch {} try { cWs.close(); } catch {} });` client closes not awaited, errors swallowed | AGENT-RETRY | Medium | Await client close and drop the empty catch blocks. |
| tests/net-phase1-regressions.test.mjs:124-125 | Flake sources (quota killers) | `await server.close();` twice with comment `// idempotent` | AGENT-RETRY | Low | Assert one close; treat repeat close as unspecified behavior. |
| tests/net-e2e-integration.test.mjs:26,128,167; tests/net-room-relay.test.mjs:82; tests/net-phase1-regressions.test.mjs:119 | Flake sources (quota killers) | `try { ws = await loadWs(); } catch { t.skip("ws package not installed"); return; }` | FALSE-GREEN | High | Make the ws dependency a hard prerequisite (fail loudly) or restore skipped coverage. |

### 2.2 Brittle implementation/regex tests

| File:Line | Category | Evidence (short) | Impact | Confidence | Remediation |
|---|---|---|---|---|---|
| tests/app-panels-hygiene.test.mjs:88 | Brittle implementation/regex tests | `const controllerSource = repoFile("public/src/app/interaction-controller.js");` | BRITTLE-REFACTOR | High | Test Escape wiring through behavior, not source regex. |
| tests/app-panels-hygiene.test.mjs:133 | Brittle implementation/regex tests | `assert.ok(controllerSource.includes(\`actions.${panel.escapeAction}?.()\`), ...)` | BRITTLE-REFACTOR | High | Drive the Escape handler with real panel actions. |
| tests/app-panels-hygiene.test.mjs:134-136 | Brittle implementation/regex tests | `assert.match(source, /restoreFocus/)` and `assert.match(source, /focus\(\)/)` per panel module | BRITTLE-REFACTOR | High | Assert focus restoration behavior on real panel instances. |
| tests/app-panels-hygiene.test.mjs:179-195 | Brittle implementation/regex tests | Regex asserts on `uiPanelsSource` internals: `/function openDialogFromMenu\(openAction\)/`, `/openAction\?\.\(\{\s*returnFocus:\s*menuButton\s*\}\)/`, `openDialogFromMenu\(actions\.<action>\)`, `/explicitReturnFocus/`, `/elements\.menuButton/`, `/document\.body/` | BRITTLE-REFACTOR | High | Test menu handoff and focus fallback through real dialog open/close calls. |
| tests/split-app.test.mjs:775 | Brittle implementation/regex tests | `const src = fs.readFileSync(path.join(ROOT, 'public/src/app.js'), 'utf8');` | BRITTLE-REFACTOR | High | Replace with a runtime import/acyclicity test of the real module graph. |
| tests/split-app.test.mjs:783 | Brittle implementation/regex tests | `assert.ok(src.includes(mod), \`app.js must import ${mod}\`);` for five expected import specifiers | BRITTLE-REFACTOR | High | Derive expected imports from the actual import statements of `app.js`. |
| tests/split-renderer.test.mjs:101 | Brittle implementation/regex tests | `assert.ok(src.includes('void main()'), ...)` | BRITTLE-REFACTOR | High | Compile or evaluate shader sources instead of substring matching. |
| tests/split-renderer.test.mjs:106-107 | Brittle implementation/regex tests | `shaders.nightFragmentShaderSource.includes('smoothstep')` and `.includes('distance(v_uv, vec2(0.5))')` | BRITTLE-REFACTOR | High | Assert shader behavior via evaluated GLSL or shared shader contracts. |
| tests/build-repo-map.test.mjs:95 | Brittle implementation/regex tests | `const map = fs.readFileSync(path.join(ROOT, "docs/REPO_MAP.md"), "utf8");` | BRITTLE-REFACTOR | Medium | Compare generated map against a checked-in golden only as a consistency check. |
| tests/build-repo-map.test.mjs:112 | Brittle implementation/regex tests | `assert.ok(map.includes(needle), ...)` for a 13-item needle list | BRITTLE-REFACTOR | Medium | Assert structural properties of the map instead of enumerating every expected substring. |
| tests/build-repo-map.test.mjs:148-150 | Brittle implementation/regex tests | Regex asserts pinning vendor summary formatting (file counts, versions, license names) | BRITTLE-REFACTOR | Medium | Keep format checks in the generator's own unit tests, not by regex-matching generated prose. |
| tests/hub-ui-static.test.mjs:124 | Brittle implementation/regex tests | `assert.ok(css.includes(side), \`missing extruded face ${side}\`);` for four slab side selectors | BRITTLE-REFACTOR | Medium | Assert computed CSS rules or stylesheet structure. |
| tests/arcade-maze-session.test.mjs:354 | Brittle implementation/regex tests | `assert.equal(html.includes('href="../launcher.html#games"'), true, ...)` | BRITTLE-REFACTOR | Medium | Load the HTML and assert the link resolves to an existing path. |
| tests/three-stage2a.test.mjs:247-258 | Brittle implementation/regex tests | Importmap assertions pinning exact strings such as `./vendor/three/build/three.module.js`, `./vendor/three/examples/jsm/`, `./vendor/cannon-es/cannon-es.js` | BRITTLE-REFACTOR | Medium | Assert importmap validity (relative, subpath-safe) rather than exact literal paths. |
| tests/three-stage2a.test.mjs:269-272 | Brittle implementation/regex tests | `readFileSync` of every file under `public/src/three` then regex asserts for zero Hebrew, no `https?://`, no `.innerHTML` | BRITTLE-REFACTOR | Medium | Centralize the static-hygiene contract in one shared scan helper with data-driven expectations. |
| tests/three-stage2b-brooklyn.test.mjs:62,461,642,730,735,739 | Brittle implementation/regex tests | `readFileSync` of world JSON, three source files, `app.js`, `brooklyn-sky-lighting.js`, and `styles.css`, then substring/regex asserts | BRITTLE-REFACTOR | Medium | Move these checks into behavior tests of the real modules. |
| (snapshot pattern) account-store:257-259; arcade-cabinets:149-151; arcade-maze:175-179; arcade-snake:124-127; avatar-builder:231-234; prop-inspector:207-211; spatial-descriptions:56-64; map-provider:287-289; iris-verifier:192-197; storefront-catalog:105-107; storefront-hours:152-155; zone-rules:113-117; world-registry:261-265; car-controller:96-98; world-interactions:147-151; expansions-camera-extra:49,91,123,169; expansions-space:98,320; expansions-submarine:97,135,198; expansions-underwater:148; semantic-input:26,122-124,299-302; sparring-ring:58,138; field-journal:248 | Brittle implementation/regex tests | `assert.ok(describeX(...).includes("..."))` and `assert.ok(list.includes("..."))` against human-readable description strings | BRITTLE-REFACTOR | High | Assert structured result fields instead of description prose. |

### 2.3 Weak / false-green tests

| File:Line | Category | Evidence (short) | Impact | Confidence | Remediation |
|---|---|---|---|---|---|
| tests/net-e2e-integration.test.mjs:173-175 | Weak / false-green tests | `assert.ok(result.aoiReductionPct >= 0);`, `assert.ok(result.p50Ms >= 0);`, `assert.ok(result.p95Ms >= 0);` - comparisons that hold for any number | FALSE-GREEN | High | Assert meaningful bounds (e.g., `aoiReductionPct > 0`, finite `p50Ms`/`p95Ms`). |
| tests/net-phase1-regressions.test.mjs:126 | Weak / false-green tests | `assert.equal(server.getStats().clients >= 0, true);` - comparison always true | FALSE-GREEN | High | Assert an actual client count or range. |
| tests/net-e2e-integration.test.mjs:80,88 | Weak / false-green tests | `catch {}` around `syncB.handleMessage(...)` and `syncC.handleMessage(msg)` swallows message parse/handle errors | FALSE-GREEN | High | Record or assert on parse/handle failures. |
| tests/net-phase1-regressions.test.mjs:128 | Weak / false-green tests | `try { ws.close(); } catch { /* noop */ }` | FALSE-GREEN | Medium | Remove the noop catch; assert the close result. |

### 2.4 Context bloat & duplication

| File:Line | Category | Evidence (short) | Impact | Confidence | Remediation |
|---|---|---|---|---|---|
| (largest files) pillar-education:2160; pillar-home-editor:1571; pillar-moderation:1348; media-localization:1324; companion:1311; arcade-maze-session:573; arcade-maze:562; split-app:943; three-stage2b-brooklyn:742; asset-stream-scheduler:580; storefront-shipping:594; expansions-stress:415; three-stage2a:402; asset-budget:387; assets-provenance:537 | Context bloat & duplication | These single files hold thousands of lines each, mixing many module behaviors | CONTEXT-BLOAT | High | Split by responsibility (state machine, renderer adapter, UI panel) with focused tests. |
| (duplication) ~35 files | Context bloat & duplication | Same `describeX(...).includes("...")` snapshot style: account-store:257-259, arcade-cabinets:149-151, arcade-maze:175-179, arcade-snake:124-127, avatar-builder:231-234, prop-inspector:207-211, spatial-descriptions:56-64, map-provider:287-289, iris-verifier:192-197, storefront-catalog:105-107, storefront-hours:152-155, zone-rules:113-117, world-registry:261-265, car-controller:96-98, world-interactions:147-151, expansions-camera-extra:49,91,123,169, expansions-space:98,320, expansions-submarine:97,135,198, expansions-underwater:148, semantic-input:26,122-124,299-302, sparring-ring:58,138, field-journal:248 | CONTEXT-BLOAT | High | Consolidate duplicated description-snapshot tests into shared table-driven tests. |
| (duplication) ~15 files | Context bloat & duplication | Same source-read + substring/regex pattern: app-panels-hygiene:88,133,134-136,179-195; split-app:775,783; split-renderer:101,106-107; build-repo-map:95,112,148-150; hub-ui-static:124; arcade-maze-session:354; three-stage2a:247-258,269-272; three-stage2b-brooklyn:62,461,642,730,735,739 | CONTEXT-BLOAT | High | Extract one shared static-contract test module and data-drive the expectations. |
| (huge unrelated reads) tests/three-stage2b-brooklyn.test.mjs:730; tests/playtest-core-bugs.test.mjs:328; tests/split-app.test.mjs:775; tests/companion.test.mjs:87,610-617 | Context bloat & duplication | Tests read `app.js`, `public/companions/personas.json`, world registry and manifests just to substring-match | CONTEXT-BLOAT | Medium | Test the same properties through the real imported modules. |

### 2.5 High-value blind spots

| File:Line | Category | Evidence (short) | Impact | Confidence | Remediation |
|---|---|---|---|---|---|
| server.js internals (tests/server-security.test.mjs:11 only imports it; no test references parseHostHeader, isLoopbackHostHeader, isForbiddenWriteName, isWindowsReservedBasename, resolveWriteTarget, serveStatic OPTIONS/DELETE/HEAD edge cases) | High-value blind spots | server.js exports parseHostHeader, isLoopbackHostHeader, isForbiddenWriteName, resolveWriteTarget, serveStatic; tests only hit HTTP endpoints | FALSE-GREEN | High | Add direct unit tests for the exported pure helpers and serveStatic edge cases. |
| public/games/play.html (only path listed at tests/arcade-games-pack-hygiene.test.mjs:30) | High-value blind spots | No test loads or asserts play.html content, scripts, or DOM ids | FALSE-GREEN | High | Add a static/runtime test for the standalone game shell. |
| public/src/app.js (only source reads: tests/split-app.test.mjs:775, tests/playtest-core-bugs.test.mjs:328, tests/three-stage2b-brooklyn.test.mjs:730) | High-value blind spots | No test imports or executes app.js | FALSE-GREEN | High | Add a runtime import/behavior test for the app entry module. |
| Three.js disposal (assertions only against mock/stub objects: tests/three-engine-telemetry.test.mjs:223-228, tests/perf-breakdown-and-nav.test.mjs:237, tests/diag-perf-telemetry.test.mjs:226) | High-value blind spots | Disposal counts are asserted on injected fake renderer info; no real WebGL disposal integration test | FALSE-GREEN | High | Add a real-engine disposal round-trip test (geometry/texture counts return to baseline). |
| RTL/LTR (public/index.html:2 declares `<html lang="en">` with no dir; only pure module tests cover RTL in media-localization, spatial-descriptions, i18n-foundation) | High-value blind spots | No test asserts dir attribute on hub HTML surfaces | FALSE-GREEN | Medium | Add a static HTML contract test for lang/dir on index.html and hub pages. |
| ?renderer=webgl1 (only pure resolver unit tests: tests/three-stage2b-brooklyn.test.mjs:444-451) | High-value blind spots | No end-to-end test loads a page with `?renderer=webgl1` and asserts which engine boots | FALSE-GREEN | Medium | Add an end-to-end query-driven engine selection test. |

## 3. Executive Summary - Top 15 highest-ROI test cleanups

1. Replace fixed sleeps in `tests/net-e2e-integration.test.mjs:94,98,100,120,158` with condition-based waits (highest flake ROI).
2. Remove globalThis monkey-patching and node:module hook stubbing in `tests/three-engine-telemetry.test.mjs:5,16,37,69,92-96,149-161`; inject dependencies instead (kills the whole stub-flake cluster).
3. Clear/destroy sockets and timers in `tests/server-security.test.mjs:54` and await client closes in `tests/net-e2e-integration.test.mjs:60`.
4. Convert source-text assertions (`tests/app-panels-hygiene.test.mjs:88,133,134-136,179-195`, `tests/split-app.test.mjs:775,783`, `tests/split-renderer.test.mjs:101,106-107`, `tests/build-repo-map.test.mjs:95,112,148-150`, `tests/hub-ui-static.test.mjs:124`, `tests/arcade-maze-session.test.mjs:354`) into behavior tests (biggest context-bloat win).
5. Delete tautological assertions: `tests/net-e2e-integration.test.mjs:173-175`, `tests/net-phase1-regressions.test.mjs:126`.
6. Remove swallowing catches: `tests/net-e2e-integration.test.mjs:80,88`, `tests/net-phase1-regressions.test.mjs:128`, `tests/net-e2e-integration.test.mjs:60`.
7. Make the missing `ws` package a hard prerequisite instead of silent `t.skip` (`tests/net-e2e-integration.test.mjs:26,128,167`, `tests/net-room-relay.test.mjs:82`, `tests/net-phase1-regressions.test.mjs:119`).
8. Collapse the ~35 duplicated `describeX(...).includes(...)` snapshot tests into shared table-driven tests.
9. Split the oversized files: `pillar-education:2160`, `pillar-home-editor:1571`, `pillar-moderation:1348`, `media-localization:1324`, `companion:1311`, `arcade-maze-session:573`, `arcade-maze:562`, `split-app:943`, `three-stage2b-brooklyn:742`, `asset-stream-scheduler:580`, `storefront-shipping:594`, `expansions-stress:415`, `three-stage2a:402`, `asset-budget:387`, `assets-provenance:537`.
10. Deduplicate the ~15 source-read static-contract tests into one shared module.
11. Add direct unit tests for exported `server.js` helpers (`parseHostHeader`, `isLoopbackHostHeader`, `isForbiddenWriteName`, `isWindowsReservedBasename`, `resolveWriteTarget`) and `serveStatic` edge cases.
12. Add a runtime/static test for `public/games/play.html` (currently only its path is listed).
13. Add a runtime import/behavior test for `public/src/app.js` instead of source substring checks.
14. Add a real-engine disposal round-trip test (geometry/texture counts return to baseline) and an end-to-end `?renderer=webgl1` engine-selection test.
15. Add an HTML contract test for `lang`/`dir` on hub surfaces (index.html currently has no `dir` attribute).

## 4. `git status --short`

```
?? docs/SECURITY_AND_BUG_AUDIT_2026-12-23.md
?? docs/TEST_QUALITY_AUDIT_2026-12-23.md
```

Note: `docs/SECURITY_AND_BUG_AUDIT_2026-12-23.md` was already untracked before this audit; this audit added only `docs/TEST_QUALITY_AUDIT_2026-12-23.md`.
