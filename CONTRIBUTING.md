# Contributing to Mul-Yon

Build the world you've always imagined or the game you've always wanted to make, and plug it into Mul-Yon. We're accepting Pull Requests today — whether you're shipping a standalone game, crafting an original world, or tightening up the core engine.

## Two Tracks — Clear Terms Upfront

* **Track A — Your Own Worlds, Games & Modules (recommended):**
  You keep your copyright and ownership, and you can publish or sell your work anywhere else too. Mul-Yon gets a non-exclusive license to host and showcase it while it's active here, with visible credit to your chosen name or GitHub handle. Once monetization goes live under a signed creator agreement, the share is **50% of module-attributable net revenue** (details in [`COMMERCIAL.md`](./COMMERCIAL.md) §3).
* **Track B — Core Engine, Docs & Shared Shell:**
  Core PRs are voluntary and receive public credit in [`CONTRIBUTORS.md`](./CONTRIBUTORS.md) (handle only — no legal name or email required). Core fixes carry no equity, ownership, or contractual royalties ([`CLA.md`](./CLA.md)), though if Mul-Yon reaches sustainable commercial revenue we intend to fund discretionary one-time bounties or appreciation grants for major core work.

*(Note: Mul-Yon is pre-commercial and maintained before formal legal counsel review. Terms may be refined before live payments or commercial launch — see [`COMMERCIAL.md`](./COMMERCIAL.md) and [`CLA.md`](./CLA.md).)*

## Best Places to Start

1. **Standalone 2.5D/web games:** Follow [`docs/STANDALONE_GAMES_GUIDE.md`](./docs/STANDALONE_GAMES_GUIDE.md) and validate with `node tools/validate-game.mjs public/games/<name>.html`.
2. **Plug-in modules:** Follow [`docs/BUILD_A_MODULE.md`](./docs/BUILD_A_MODULE.md).
3. **Original fantasy worlds:** Follow [`docs/WORLD_AUTHORING.md`](./docs/WORLD_AUTHORING.md) for schema, placement, and realm separation (`real-world` / `era` / `fiction`).
4. **Core fixes, tests & docs:** Check [`STATUS.json`](./STATUS.json), [`QUEUE.md`](./QUEUE.md), and [`ARCHITECTURE.md`](./ARCHITECTURE.md) so you don't overlap an active task.

*(If you use AI coding agents or touch protected engine seams, also skim `AGENTS.md` for architecture boundaries and verification conventions.)*

## Quick Setup

Requires **Node.js** only — no package build step and no bundler. Runtime dependencies (`Three.js`, `cannon-es`) are already vendored locally under `public/vendor/`.

```powershell
# Fork the repo on GitHub, then:
git clone [https://github.com/](https://github.com/)<your-account>/mul-yon.git
cd mul-yon
git remote add upstream [https://github.com/](https://github.com/)<maintainer>/mul-yon.git
```

## Making & Testing a Change

1. Open an issue (or comment on an existing one) so others know what you're tackling. Keep one focused change per PR.
2. Stick to plain ES modules, relative paths, semantic HTML/CSS, and zero external CDNs. Keep existing DOM IDs, ARIA attributes, and accessibility behavior intact.
3. Run checks before opening your PR:

```powershell
node --test tests/*.test.mjs
node --check public\src\<modified-file>.js
git diff --check
```

If you added or removed files or changed line counts significantly, run `node tools/build-repo-map.mjs` so `docs/REPO_MAP.md` stays in sync.

## The Few Hard Rules (Keeping the Repo Clean & Legal)

Because we merge PRs today without a corporate legal department, we rely on a short, clear hygiene checklist:

- [ ] **Permissive licenses only:** Any third-party code or asset must be locally vendored under `public/vendor/` or `public/assets/`, verified against its real `LICENSE` file (`MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, or `CC0-1.0`), and logged in [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md).
- [ ] **Nothing prohibited:** Zero unlicensed ("anonymous") code, `GPL`/`AGPL`/`LGPL` copyleft code, `CC-BY-NC`/editorial-only/noncommercial-only assets, unlicensed brands/trademarks/clone assets, real-person likenesses, secrets, `.env` files, or PII.
- [ ] **Right to contribute:** Confirm no employer, client, or academic institution claims ownership of your submission.
- [ ] **AI disclosure (same rule for everyone):** Mul-Yon's maintainer also uses AI coding agents under human review. If AI materially assisted your PR, note it briefly (`Yes`/`No` + short note) and confirm you reviewed the output for licensing cleanliness.
- [ ] **Credit preference:** Share the public display name or GitHub handle you want in [`CONTRIBUTORS.md`](./CONTRIBUTORS.md) (or optional `author`/`credits` metadata in your module/game).
- [ ] **Track B CLA acceptance (for core PRs):** Check the box in [`.github/PULL_REQUEST_TEMPLATE.md`](./.github/PULL_REQUEST_TEMPLATE.md) and post the PR comment `"I have read and agree to the Mul-Yon CLA (CLA.md)."` before merge. *(Independent Track A modules use the separate creator terms noted in [`COMMERCIAL.md`](./COMMERCIAL.md) §3.)*

## What to Put in Your PR Description

Keep it simple: what you built or fixed, how you tested it (including browser checks for UI/3D changes), and anything left to do.
