# Contributing to Mul-Yon

Welcome! Thanks for your interest in contributing to Mul-Yon. This guide explains the expected workflow. Please read it together with `AGENTS.md`, `ARCHITECTURE.md`, [`CONTRIBUTORS.md`](./CONTRIBUTORS.md), and [`COMMERCIAL.md`](./COMMERCIAL.md), which define the project's engineering rules, architecture, credit policy, and future commercial notice.

### Most Welcoming Contribution Paths

1. **Original fantasy world JSONs** — see [`docs/WORLD_AUTHORING.md`](./docs/WORLD_AUTHORING.md) for schema, placement, and realm separation rules.
2. **Standalone games** — see [`docs/STANDALONE_GAMES_GUIDE.md`](./docs/STANDALONE_GAMES_GUIDE.md) and validate with `node tools/validate-game.mjs public/games/<name>.html`.

Accepted worlds, games, assets, and code PRs receive clear public credit in [`CONTRIBUTORS.md`](./CONTRIBUTORS.md) (and optional `author` / `credits` metadata on contributed worlds or games) using your chosen public display name or GitHub handle — zero legal name or email required.

## 1. Before you start

1. Read `AGENTS.md` (including the model-tier routing and token-efficiency rules).
2. Read `ARCHITECTURE.md` for the repository map, runtime state, and current milestones.
3. Check `README.md` (`## Current status` and `## Immediate next task`) and `STATUS.json` (`nextTask`) so your work does not duplicate an in-flight task.
4. Search the issue tracker for an open issue that matches what you want to do.

## 2. Fork and clone

```powershell
# Fork the repository on GitHub, then:
git clone https://github.com/<your-account>/mul-yon.git
cd mul-yon
git remote add upstream https://github.com/<maintainer>/mul-yon.git
```

There is no package installation step or build system at present. A current Node.js runtime is the only prerequisite.

*(Starting in Stage 2, approved permissive runtime libraries such as `Three.js` and `cannon-es` plus `CC0` assets will be vendored locally under `public/vendor/` and `public/assets/` with zero external CDNs or bundlers required. None are bundled yet in this baseline.)*

## 3. Claim an open issue

- Comment on the issue you intend to work on so others know it is taken.
- If no issue exists yet, open one describing the small, focused change you propose.
- Keep one issue per pull request, and keep each change small and backward-compatible.

## 4. Make your change

- Follow `AGENTS.md` and `ARCHITECTURE.md` strictly, including the pure-logic/UI separation and the companion/economy safety rules.
- Preserve existing DOM IDs, ARIA attributes, and accessibility behavior.
- Prefer vanilla ES modules, semantic HTML/CSS, and Node.js built-ins. Any third-party library or asset must be locally vendored under `public/vendor/` or `public/assets/` with a commercial-safe permissive license (`MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, or `CC0-1.0`), verified against its actual `LICENSE` file, and logged in [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md) (zero external CDNs, zero bundler, zero `GPL`/`AGPL`/`LGPL`/`CC-BY-NC`).
- Add or update focused tests for the behavior you change.

## 5. Run the tests

From the repository root:

```powershell
node --test tests/*.test.mjs
```

For faster iteration you can run a single file, for example `node --test tests/companion.test.mjs`. Before opening a pull request, also run:

```powershell
node --check public\src\<modified-file>.js
git diff --check
```

Please describe in your pull request what you changed, what you tested (including browser checks when UI behavior changed), and what remains.

## 6. Pull request checklist

- [ ] One focused change per pull request matching an open issue.
- [ ] `node --test tests/*.test.mjs` passes and `git diff --check` reports no whitespace errors.
- [ ] Documentation (`README.md`, `STATUS.json`, `ARCHITECTURE.md`) is updated only for verified milestones.
- [ ] Any added permissive/public-domain third-party code or asset is vendored locally, verified against its real `LICENSE` file, and logged in [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md) (current baseline: zero third-party runtime binaries bundled yet).
- [ ] No unlicensed code, `GPL`/`AGPL`/`LGPL` copyleft, `CC-BY-NC` or editorial-only assets, unlicensed trademarks/brands/clone assets, copyrighted IP/likenesses, secrets, or PII are included.
- [ ] Employer, client, or academic authority clearance is confirmed (no conflicting ownership claim).
- [ ] AI-assistance disclosure completed (`Yes` / `No` + brief note if `Yes`, reviewed to confirm no unlicensed third-party material). Note: Mul-Yon's maintainer also uses AI coding agents under human review — this is for provenance clarity, not a ban or double standard.
- [ ] Optional public credit name or GitHub handle noted for [`CONTRIBUTORS.md`](./CONTRIBUTORS.md).
- [ ] [`CLA.md`](./CLA.md) is reviewed and explicitly accepted via **both** the checkbox in [`.github/PULL_REQUEST_TEMPLATE.md`](./.github/PULL_REQUEST_TEMPLATE.md) and the PR comment `"I have read and agree to the Mul-Yon CLA (CLA.md)."` before merge.

## 7. Legal Terms & Prohibited Material (Summary of `CLA.md` & `COMMERCIAL.md`)

Please review [`COMMERCIAL.md`](./COMMERCIAL.md), [`CONTRIBUTORS.md`](./CONTRIBUTORS.md), [`CLA.md`](./CLA.md) *(draft template — formal counsel review required before external PRs or commercial launch)*, and [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md) together with [`AGENTS.md`](./AGENTS.md) before submitting so you understand upfront that Mul-Yon may include sustainable commercial features:

- **Fair public credit:** Accepted Contributions receive visible attribution in [`CONTRIBUTORS.md`](./CONTRIBUTORS.md) (and optional `author`/`credits` metadata on contributed worlds/games) using your chosen public name or handle.
- **Unpaid contribution & zero profit share:** All contributions are voluntary and unpaid. Contributing grants **no ownership, equity, partnership, revenue share, or royalties** even if Mul-Yon or a derived version becomes commercial/profitable in the future (see [`COMMERCIAL.md`](./COMMERCIAL.md)).
- **Commercial relicensing license:** By submitting a Pull Request and accepting [`CLA.md`](./CLA.md), you grant the repository owner (**Itzhak Bloch**) a **perpetual, worldwide, non-exclusive, royalty-free, irrevocable license** to use, modify, distribute, sublicense, and relicense your contribution — including under commercial or proprietary terms — without further compensation or approval. You retain copyright in your own original contribution.
- **Auditable acceptance record:** External Pull Requests cannot be merged without **both** the PR template checkbox and an explicit PR comment reading `"I have read and agree to the Mul-Yon CLA (CLA.md)."`.
- **Employer authority & transparent AI disclosure:** Confirm that no employer, client, or institution claims ownership of your submission. Mul-Yon's maintainer also uses AI coding agents under human review, so disclosing material AI assistance is not a ban or double standard — it exists solely for provenance clarity and catching unlicensed third-party material.
- **Strictly prohibited:** Unlicensed ("anonymous") third-party code, `GPL`/`AGPL`/`LGPL` copyleft code, `CC-BY-NC`/editorial-only/noncommercial-only assets, unlicensed trademarks/brands/clone assets, copyrighted IP/likenesses, and committed API keys, secrets, `.env` files, or real-user personal data (PII).
