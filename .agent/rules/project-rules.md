# Mul-Yon Project Rules

Always read and strictly follow `AGENTS.md` and `ARCHITECTURE.md` at the start of every session before making any edits, then check `README.md` ("Immediate next task") and `STATUS.json` (`nextTask`).

## Non-Negotiable Guardrails
- **Pure Logic vs. UI Boundary:** Keep `public/src/patrol.js`, `public/src/companion*.js`, and `public/src/media-*.js` free of DOM, storage, network, and WebGL dependencies; keep WebGL rendering in `public/src/world-renderer.js`, companion DOM handlers in `public/src/companion-ui.js`, and shell/loop wiring in `public/src/app.js`.
- **Model-Tier Routing & Token Efficiency:** Follow Section 5 of `AGENTS.md` — match task complexity to your model tier (lightweight/free sessions stay within single-file scoped tasks; heavy/reasoning models handle multi-file refactors, WebGL math, and security-critical state machines), never scan the repo blindly, and commit after every completed sub-task.
- **Companion Proposals Safety:** All companion state mutations (`inventory`, `purchase`, `schedule`) MUST go through the `pending` -> preview -> explicit confirmation -> `canonicalLedger` validation -> `note` audit pipeline in `public/src/companion-proposals.js`. Never mutate ledger state directly.
- **DOM & Accessibility Stability:** Preserve existing DOM IDs, ARIA roles/attributes, focus restoration, and `#companion-announcer` live announcements.
- **Mandatory Verification:** Run from the repository root after every significant change: `node --test tests/*.test.mjs`, `node tools/build-repo-map.mjs --check`, and `node tools/check-asset-budget.mjs --strict` (when touching `public/assets/**` or budget config). Also run `git diff --check` before committing.
- **Documentation & Commits:** Update `ARCHITECTURE.md` whenever files are added or split, update `STATUS.json` and `README.md` for feature milestones, and make clean atomic Git commits per completed task.
