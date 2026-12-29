# Contributing to Mul-Yon

Thanks for checking out **Mul-Yon** — an early-stage, local-first 3D project built with plain Node.js and ES modules. You can contribute either by building your own game or world to plug into it, or by improving the core codebase.

If you use an AI coding assistant, have it read [`AGENTS.md`](AGENTS.md) first so it follows the repository layout, boundaries, and verification checks.

## Ways to Contribute

### Track A — Build Your Own Game or World (Recommended)
- You keep copyright and full ownership of your module, and you remain free to publish or sell it elsewhere.
- You receive visible public credit alongside your module and in [`CONTRIBUTORS.md`](CONTRIBUTORS.md).
- Once live monetization opens under a written creator agreement, the proposed target share is **50% of module-attributable net revenue** (non-binding draft pending legal review; see [`COMMERCIAL.md`](COMMERCIAL.md)).
- Start with [`docs/BUILD_A_MODULE.md`](docs/BUILD_A_MODULE.md) for folder layout, registration, and validation.

### Track B — Core Engine, Shell, Tools, or Docs
- Bug fixes, performance improvements, accessibility work, and documentation updates are voluntary and unpaid, credited in [`CONTRIBUTORS.md`](CONTRIBUTORS.md) (no equity or contractual royalties; see [`COMMERCIAL.md`](COMMERCIAL.md) §4 for discretionary future bounty intent).
- Before an external Track B Pull Request can be merged, accept [`CLA.md`](CLA.md) using the two steps listed under *Opening a Pull Request* below.

Mul-Yon's first-party code and original assets are published under the **PolyForm Noncommercial License 1.0.0** ([`LICENSE`](LICENSE)). Noncommercial use is permitted; commercial use by third parties requires a separate written license from **Itzhak Bloch**.

## Run Locally

No build step or bundler is required:

```bash
git clone [https://github.com/itzhakbloch/mul-yon.git](https://github.com/itzhakbloch/mul-yon.git)
cd mul-yon
npm ci          # optional: installs dev-only ws so network tests run instead of skipping
node server.js
```

Open:
- `http://127.0.0.1:3456/launcher.html` — Hub & games
- `http://127.0.0.1:3456/index.html` — 1984 Brooklyn
- `http://127.0.0.1:3456/health` — readiness check

## Project Guidelines

- **Local-first & relative paths:** Zero external CDNs, remote fonts, trackers, or runtime network dependencies. Relative paths keep GitHub Pages subpaths working.
- **Licensing & attribution:**
  - Third-party code must use a permissive license (`MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `zlib`, or `Unlicense`).
  - Third-party visual, audio, and font assets should use `CC0-1.0` (or `CC-BY` with creator, source URL, license, and modification note).
  - Avoid anonymous/unlicensed assets, `GPL`/`AGPL`/`LGPL`, third-party `NC` or editorial-only assets, trademarks/clones, and real-person likenesses.
  - Record any third-party addition in [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md) in the same PR.
- **Hygiene & safety:** Never commit API keys, secrets, `.env` files, personal data, or backup files (`.bak`, `_bak_*`). Avoid `innerHTML`, gambling/wager loops, and pay-to-win mechanics. Keep UI copy, code comments, and new docs in English (see `public/src/spatial-descriptions.js` for the bilingual accessibility helper).
- **AI transparency:** The maintainer also uses AI coding agents under human review. If AI tools generated or substantially assisted with your PR, note that briefly and confirm you reviewed the output for unlicensed material.

## Checks Before Opening a PR

Run from the repository root:

```bash
# Always run
node tools/run-tests.mjs
git diff --check

# When files, exports, imports, or UI copy change
node tools/build-repo-map.mjs --check
node tools/scan-ui-strings.mjs --check

# Standalone game
node tools/validate-game.mjs public/games/<your-game-id>

# World package or assets
node tools/sync-worlds-registry.mjs --check
node tools/validate-world.mjs --all
node tools/check-glb-quality.mjs
node tools/check-asset-budget.mjs --strict
node tools/check-world-collisions.mjs
```

If you added files or exports, run `node tools/build-repo-map.mjs` (without `--check`) to refresh [`docs/REPO_MAP.md`](docs/REPO_MAP.md). Keep browser QA scripts and screenshots outside the repository.

## Opening a Pull Request

1. Keep each PR focused on a single change or module.
2. Describe what changed, how you tested it, and any AI assistance used.
3. Optional: add your chosen public name or GitHub handle to [`CONTRIBUTORS.md`](CONTRIBUTORS.md) (no legal name or email required).
4. **For Track B (core) PRs**, complete both acceptance steps from [`CLA.md`](CLA.md) §6 before merge:
   - Check the CLA box in [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md), and
   - Post a PR comment reading verbatim:
     ```text
     I have read and agree to the Mul-Yon CLA (CLA.md).
     ```

Not sure which track fits your idea? Open a GitHub Issue before writing code.

*Policy documents ([`COMMERCIAL.md`](COMMERCIAL.md), [`CLA.md`](CLA.md)) are maintained prior to commercial launch and will undergo formal legal review before live payments or accounts open.*
