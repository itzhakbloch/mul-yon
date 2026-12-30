# Runtime Perf Telemetry (`public/src/diag/`)

Standalone, zero-dependency, disabled-by-default diagnostics for Chrome/Android QA.
No Three.js or DOM imports. No `app.js` wiring required.

## Enable

Add `?perf=1` (or `?perf=true`) to the page URL. The helper is strict:

```js
import { shouldEnableTelemetry } from "./diag/perf-telemetry.js";
const enabled = shouldEnableTelemetry(location.search); // only perf=1|true
```

## Modules

- `frame-stats.js` - fixed-capacity ring buffer (default 300). `recordFrame(dtMs)` ignores non-finite/<=0 values and tracks jank spikes (`>33.4ms`, `>50ms`, `>100ms`) plus dropped-frame estimates.
- `renderer-probe.js` - duck-typed `renderer.info` normalizer (`calls`, `triangles`, `lines`, `points`, `geometries`, `textures`, `programs`, optional `jsHeapUsedBytes`) and `createLeakTracker()` for round-trip world diffs.
- `perf-telemetry.js` - orchestrator. Disabled mode returns fast no-ops. Enabled mode exports a JSON-serializable QA report.

## Metrics

- `avgFps`: mean FPS over the ring window.
- `p50Ms/p95Ms/p99Ms`: frame-time percentiles (ms).
- `maxMs`: worst frame time in the window.
- `onePercentLowFps`: average FPS of the slowest 1% frames.
- `jankOver33ms/50ms/100ms`: frame counts above thresholds.
- `droppedFramesEstimate`: estimated missed 60fps slots.
- Leak warnings: `geometriesDelta > 0` or `texturesDelta > 0` after a world round trip.

> **Direction note:** These frame-time signals feed the future 3-signal adaptive quality governor (entry capability hint + live frame time + asset-load throughput) documented in `docs/PLATFORM_DIRECTION.md` ?2.

## Chrome/Android leak-check workflow

1. Open the build with `?perf=1`.
2. Capture baseline on world A: `telemetry.markWorldBaseline("atlantic-ave", renderer.info)`.
3. Travel A -> B -> A (for example `atlantic-ave -> harbor-reef-dive -> atlantic-ave`).
4. Capture return: `telemetry.checkWorldReturn("atlantic-ave", renderer.info)`.
5. Read `telemetry.exportReport()`; investigate any geometry/texture/program warnings.
6. On Android Chrome, record `jsHeapUsedBytes` deltas when `performance.memory` is available.

## Minimal future wiring (do not apply now)

```js
import { createPerfTelemetry } from "./diag/index.js";

const telemetry = createPerfTelemetry({ search: location.search });

// frame loop
telemetry.beginFrame();
// ... update + render ...
telemetry.endFrame();

// world switch / round trip
telemetry.markWorldBaseline(currentWorldId, renderer.info);
telemetry.captureRenderer(renderer.info);
const leak = telemetry.checkWorldReturn(currentWorldId, renderer.info);

// QA dump
console.log(telemetry.exportReport());
telemetry.dispose();
```

Keep it opt-in (`?perf=1`) and never enable by default in production paths.
