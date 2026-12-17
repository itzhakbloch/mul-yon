# Contributing to Mul-Yon (מול-יון)

ברוכים הבאים! תודה שאתם מתעניינים בתרומה לפרויקט מול-יון. אנא קראו את `AGENTS.md` ואת `ARCHITECTURE.md` לפני שמתחילים, והריצו את בדיקות הפרויקט לפני פתיחת Pull Request.

Welcome! Thanks for your interest in contributing to Mul-Yon. This guide explains the expected workflow. Please read it together with `AGENTS.md` and `ARCHITECTURE.md`, which define the project's engineering rules and architecture.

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

## 3. Claim an open issue

- Comment on the issue you intend to work on so others know it is taken.
- If no issue exists yet, open one describing the small, focused change you propose.
- Keep one issue per pull request, and keep each change small and backward-compatible.

## 4. Make your change

- Follow `AGENTS.md` and `ARCHITECTURE.md` strictly, including the pure-logic/UI separation and the companion/economy safety rules.
- Preserve existing DOM IDs, ARIA attributes, and accessibility behavior.
- Prefer vanilla ES modules, semantic HTML/CSS, and Node.js built-ins. Do not add a framework or build chain without an approved milestone.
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
- [ ] Any added permissive/public-domain third-party code or asset is logged in [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md).
- [ ] No unlicensed code, `GPL`/`AGPL` copyleft, `CC-BY-NC` assets, copyrighted IP/brands/likenesses, secrets, or PII are included.
- [ ] [`CLA.md`](./CLA.md) is reviewed and explicitly accepted before merge (see PR checklist in [`.github/PULL_REQUEST_TEMPLATE.md`](./.github/PULL_REQUEST_TEMPLATE.md)).

## 7. Legal Terms & Prohibited Material (Summary of `CLA.md`)

Please review [`CLA.md`](./CLA.md) (draft pending formal legal review) and [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md) together with [`AGENTS.md`](./AGENTS.md) before submitting:

- **Unpaid contribution & zero profit share:** All contributions are voluntary and unpaid. Contributing grants **no ownership, equity, partnership, revenue share, or royalties** even if Mul-Yon or a derived version becomes commercial/profitable in the future.
- **Commercial relicensing license:** By submitting a Pull Request and accepting [`CLA.md`](./CLA.md), you grant the repository owner (**Itzhak Bloch**) a **perpetual, worldwide, non-exclusive, royalty-free, irrevocable license** to use, modify, distribute, sublicense, and relicense your contribution — including under commercial or proprietary terms — without further compensation or approval. You retain copyright in your own original contribution.
- **Strictly prohibited:** Unlicensed ("anonymous") third-party code, `GPL`/`AGPL` copyleft code, `CC-BY-NC` or noncommercial-only assets, copyrighted brands/IP/likenesses, and committed API keys, secrets, `.env` files, or real-user personal data (PII).
