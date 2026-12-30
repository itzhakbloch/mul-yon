# Platform Direction (Canonical)

> Status: owner-approved long-term direction (2026-12-30). This file is the single source of truth for these decisions; other docs must link here, not duplicate.

## 1. Current Runtime vs. Long-Term Native Target (Engine-Agnostic Portability)

- **Current runtime:** Mul-Yon stays on JavaScript / Three.js for now to prove worlds, gameplay, and assets without installer/store overhead.
- **Not the final target:** Browser / WebView / PWA are delivery shells only for now. The long-term destination for mobile and desktop is a high-speed native runtime talking directly to CPU/GPU. No specific engine or runtime name is locked in yet.
- **Consequence today (migration contract):** Keep 3D assets (`.glb`, PBR maps, ARKit morphs, embedded clips, `extras` metadata), world layout JSONs, audio, and pure simulation modules completely engine-agnostic so they migrate cleanly when the native rewrite happens. Do not bake gameplay rules into DOM, Three.js scene graph, or browser-only APIs.

## 2. Adaptive Quality Governor (Modern Devices First, 3-Signal Control)

- **Target profile:** Do **not** design Mul-Yon down to weak/obsolete phones, and do **not** treat the repo's conservative `32 MB` mobile catalog warning as a hard runtime ceiling. Target capable modern phones first while degrading gracefully on weaker hardware.
- **Future adaptive quality design (3 distinct signals):**
  1. **Entry capability hint** (device memory, GPU tier, screen resolution) selects the initial quality preset.
  2. **Live frame time** (from `frame-stats` / `qualityAutoScaler`) smoothly steps visual detail, draw distance, fog horizon, crowd count, and `LOD0` vs `LOD1` up or down.
  3. **Asset-load throughput** (network/disk speed) governs prefetch/cache horizon and streaming concurrency ? **not** GPU rendering quality of already-resident assets.
- **Budget source note:** `docs/ASSET_BUDGET_AND_STREAMING.md` ?1??2 contains older catalog/draft numbers that diverge from `config/asset-budget.json` (the live source of truth for current ratchet limits). Reconcile those doc numbers in a separate cleanup pass; do not treat the doc table as the runtime cap.

## 3. Deterministic Simulation Core & Future Hybrid Quorum Micro-Compute (Design Guardrail Only ? Not Built Yet)

- **Not built yet:** Do **not** build P2P quorum, Sybil defense, or relay routing now while user count is small.
- **Required invariant starting now:** Core simulation/world-rule modules must remain deterministic and decoupled from DOM, WebGL/Three.js, wall-clock time, and unseeded randomness.
  - Use a fixed timestep.
  - Use a seeded PRNG (no `Math.random()` inside rule steps).
  - No `Date.now()` / wall-clock reads inside rule steps (time is an input).
  - No renderer/DOM state as simulation input.
  - Define a tolerance / fixed-point rounding strategy for cross-CPU (ARM vs x86) parity before any networked deterministic replay/quorum work.
- **Future architecture (only once scale justifies it):** A lightweight authoritative server runs continuously on "low heat" (authoritative state backups, identity/anti-Sybil, dispute arbitration, instant failover). Only actively open, foreground sessions may contribute a small capped percentage of deterministic regional micro-compute, strictly gated by battery/charging/thermal/CPU caps. Never silent background mining, never trust a single client, never pin critical state to 1?3 players. Use random remote multi-user quorum verification with a defined float-tolerance policy.

## 4. Secure Server-Side Dev & Admin Control (No Security Through Obscurity)

- **Real server-side enforcement required for any dev/admin control affecting shared/server state:**
  - Explicit env flag to enable; bind to `127.0.0.1` loopback in local dev; require HTTPS if ever exposed remotely.
  - Server-side secrets only in env vars / untracked `.env` (never in code, client JSON, or URLs).
  - `POST` auth with timing-safe comparison (`crypto.timingSafeEqual`).
  - Rate limiting.
  - `HttpOnly` + `SameSite=Strict` session cookies (+ `Secure` under HTTPS).
  - Strict server-side allowlist/schema validation; zero `eval`, zero raw `innerHTML`, zero client-supplied file paths.
- **Explicitly prohibited (security through obscurity):** generic/hidden control filenames (e.g. `js.json`), secret URL tokens, or "do not read/ignore this file" instructions inside `AGENTS.md`.

## 5. What to Build Now vs. Deferred

| Decision | Active invariant now | Deferred until scale/milestone |
| --- | --- | --- |
| Engine-agnostic portability | Keep assets/layout/audio/pure-sim modules engine-agnostic; no gameplay rules in DOM/Three.js/browser-only APIs. | Native CPU/GPU runtime rewrite (engine/runtime choice not locked in). |
| Adaptive quality governor | Keep `frame-stats`/quality signals measurable; treat `config/asset-budget.json` as the live budget source of truth. | Full 3-signal governor (entry hint + live frame time + load throughput) and ?1??2 budget-doc reconciliation. |
| Deterministic simulation / hybrid quorum | Fixed timestep, seeded PRNG, no `Date.now()`/`Math.random()`/renderer state in rule steps; define cross-CPU tolerance before net replay. | P2P quorum, Sybil defense, relay routing, remote quorum verification, server-backed micro-compute distribution. |
| Secure server-side admin control | No obscurity controls; any future admin surface must follow ?4 server-side enforcement checklist. | Actual dev/admin control panel and production auth/ops hardening. |
