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
git clone https://github.com/<your-account>/my-oasis.git
cd my-oasis
git remote add upstream https://github.com/<maintainer>/my-oasis.git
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

- [ ] One focused change per pull request.
- [ ] `node --test tests/*.test.mjs` passes.
- [ ] `git diff --check` reports no whitespace errors.
- [ ] Documentation (`README.md`, `STATUS.json`, `ARCHITECTURE.md`) is updated only for verified milestones.
- [ ] No secrets, credentials, or generated build artifacts are included.
- [ ] The Contributor License Agreement below is acknowledged.

## 7. Contributor License Agreement (CLA)

By submitting a Pull Request, you acknowledge and agree that you are the author of the contribution (or have the right to submit it), and you grant the project maintainer, **Itzhak Bloch**, a **perpetual, worldwide, irrevocable, royalty-free license** to use, modify, sublicense, and commercially exploit your contribution under any license the maintainer chooses, without further compensation or approval.

You retain copyright in your contribution; this grant is a license, not an assignment. If you do not agree to these terms, please do not submit a Pull Request.
