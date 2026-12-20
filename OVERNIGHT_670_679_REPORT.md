# Overnight Report · Phases 670–679

- **Branch:** `overnight/670-679` (created from `master` `ecfa573`; `master` was never committed to, merged into, or pushed).
- **Scope:** Browser-visible wiring of existing pure modules and all four merged pillars into accessible DOM panels, complete Brooklyn storefront hours, Launcher Hub menu link, server MIME hygiene, anchor resolver, and documentation sync.
- **Rendering freeze respected:** `public/src/world-renderer.js`, `public/src/renderer/**`, physics modules, `launcher.*`, `hub/**`, `hub-ui/**`, `prop-inspector.js`, `inspect-rotation.js`, and every `pillars/**` internal were left untouched. The 11 expansion world JSONs under `worlds/real-world` and `worlds/fiction` were not modified (read-only).

## 1. Milestone table

| Phase | Status | Commit | Key files | Test delta |
| --- | --- | --- | --- | --- |
| 670 · Queue + MIME + Hub link | `DONE` | `96d49d0` | `QUEUE.md`, `README.md`, `STATUS.json`, `server-content-types.js`, `server.js`, `app/ui-panels.js`, `tests/server-content-types.test.mjs`, `tests/app-menu-hub-link.test.mjs` | 553 → 557 (+4) |
| 671 · Storefront hours/cards | `DONE` | `3432e82` | `atlantic-ave.json`, `greenpoint.json`, `storefront-catalog.js`, `storefront-catalog.test.mjs` | 557 → 558 (+1) |
| 672 · Theater screening panel | `DONE` | `3cf2b10` | `app/theater-panel.js`, `index.html`, `styles.css`, `app/ui-panels.js`, `app/interaction-controller.js`, `app.js`, `tests/app-theater-panel.test.mjs` | 558 → 565 (+7) |
| 673 · Spatial-audio bridge | `DONE` | `324b043` | `app/audio-bridge.js`, `app/ui-panels.js`, `app.js`, `tests/app-audio-bridge.test.mjs` | 565 → 570 (+5) |
| 674 · Avatar studio | `DONE` | `c5ff288` | `app/avatar-panel.js`, `index.html`, `styles.css`, `app/ui-panels.js`, `app/interaction-controller.js`, `app.js`, `tests/app-avatar-panel.test.mjs` | 570 → 577 (+7) |
| 675 · Home editor panel | `DONE` | `1a434bb` | `app/home-editor-panel.js`, `index.html`, `styles.css`, `app/ui-panels.js`, `app/interaction-controller.js`, `app.js`, `tests/app-home-editor-panel.test.mjs` | 577 → 584 (+7) |
| 676 · Education study desk | `DONE` | `43321d7` | `app/education-panel.js`, `index.html`, `styles.css`, `app/ui-panels.js`, `app/interaction-controller.js`, `app.js`, `tests/app-education-panel.test.mjs` | 584 → 589 (+5) |
| 677 · Moderation transparency | `DONE` | `15a3d73` | `app/moderation-panel.js`, `index.html`, `styles.css`, `app/ui-panels.js`, `app/interaction-controller.js`, `app.js`, `tests/app-moderation-panel.test.mjs` | 589 → 593 (+4) |
| 678 · Anchors + hygiene audit | `DONE` | `4ca6bad` | `app/interaction-anchors.js`, `app/theater-panel.js` (clock injection cleanup), `tests/app-panels-hygiene.test.mjs` | 593 → 601 (+8) |
| 679 · Docs + report | `DONE` | final docs commit | `README.md`, `ARCHITECTURE.md`, `QUEUE.md`, `STATUS.json`, `pillars/QUEUE.md`, this report | 601 (no change) |

Every phase was committed atomically. One pre-existing test file was extended (`tests/storefront-catalog.test.mjs` gained the all-shops-posted assertion); everything else is new.

## 2. Verification

- **Exact full-suite totals:** `node --test tests/*.test.mjs` → **89 test files, 601 tests, 601 pass, 0 fail, 0 cancelled, 0 skipped** (baseline at `ecfa573`: 80 files / 553 tests). +48 tests.
- **Circular-import check:** DFS over the import graph from `public/src/app.js` plus every `public/src/app/*.js` → **99 modules checked, zero cycles**. The scripted acyclic check in `tests/split-app.test.mjs` also passes (app modules import no siblings and no parent `app.js`).
- **`git diff --check`:** clean (only the repository's normal Windows CRLF conversion notices).
- **`git status`:** clean on `overnight/670-679` after each commit.
- **`master`:** untouched at `ecfa573`; nothing was pushed, merged, rebased, garbage-collected, or worktree-managed.
- **JSON/syntax gates:** `node --check` on every created/modified `.js`; `JSON.parse` on every modified `.json` (`STATUS.json`, both Brooklyn world files).

## 3. Five-minute morning browser checklist

Start the local server (`node server.js`), open `http://127.0.0.1:3456/`, click **Walk the block**, then press **M**:

1. **Launcher Hub** → opens `launcher.html`; use the browser back button to return.
2. **Spatial audio · Off** → click: the label becomes **Active** and a toast confirms it; click again → **Off**. Audio is a subtle procedural bed; confirm no console errors. It must stay silent until clicked.
3. **Screening room** (also available with **E** inside the Bijou) → Play/Pause, drag the timeline, switch **Caption variant** to Hebrew (caption box flips to RTL, buttons stay English), toggle **Speech preview (opt-in)**, read the disclosure block, press **Escape** (focus returns to the menu button).
4. **Avatar studio** → change preset, a trait (click cycles variants), and an accessory; the SVG portrait and description update live. Reload the page and reopen: the avatar persisted.
5. **Home editor** → add an item, move/rotate it, try moving it onto another item (status shows a collision error), Undo/Redo, Export JSON, Reset draft.
6. **Study desk** → Start session, Ask question, Offer hint, Next prompt, Mark lesson complete; reopen after reload to see the progress count.
7. **Safety & appeals** → confirm the "Local transparency preview" label, Submit sample appeal, Uphold/Overturn, Run expiry pass.
8. **Storefront check** → walk to a previously unposted shop (e.g., Empire Barber Shop or Bright Day Laundromat) and press **E**: the card now shows a real open/closed state instead of "hours not posted".
9. **Mobile check** → DevTools 390×844 and `prefers-reduced-motion: reduce`: every panel must fit without horizontal scrolling and without transitions.

**Pillar notes:** no pillar bugs were found and no pillar internals were changed. Two contracts worth remembering for future wiring: `offer-socratic-hint` requires a non-empty `hintPrompt`, and campus accessibility features must contain 2–5 entries. The travel menu still gates unrendered ocean/space worlds (unchanged from `master`) until the WebGL pass lands.

## 4. Merge command for the owner

After review, from the repository root on `master`:

```
git merge --no-ff overnight/670-679
```

(Or with an explicit message: `git merge --no-ff overnight/670-679 -m "merge(overnight): integrate phases 670-679 browser panels, storefront hours, and hub link"`.)
