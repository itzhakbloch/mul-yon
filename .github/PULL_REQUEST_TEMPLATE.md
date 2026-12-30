## Summary

- Linked issue: #
- What changed and why:
- Contribution track: `Track A (independent game / world / module)` / `Track B (core engine / shared shell / docs / tests)`
- Public credit name / handle for [`CONTRIBUTORS.md`](../CONTRIBUTORS.md) (optional):

## Verification Checklist

- [ ] Scope is focused, backward-compatible, and matches the issue (read `ARCHITECTURE.md`; skim `AGENTS.md` if touching protected seams or using AI coding agents).
- [ ] `node tools/run-tests.mjs` passes after the final edit (covers root and `public/worlds/packages/*/tests/`; run `node --check` on modified `.js`/`.mjs` files, `git diff --check` clean).
- [ ] `node tools/build-repo-map.mjs --check` passes (run `node tools/build-repo-map.mjs` if files or line counts changed).
- [ ] Browser behavior verified when UI, styling, input, or Three.js/WebGL rendering changed.

## Track Terms & Legal Hygiene (Required)

Please review [`COMMERCIAL.md`](../COMMERCIAL.md) and [`CONTRIBUTING.md`](../CONTRIBUTING.md) before opening your PR. Check **either** Track A **or** Track B below, plus all shared hygiene boxes.

### Pick Your Track

- [ ] **Track A (independent game, world, or module):** I retain copyright and ownership of my original module and grant Mul-Yon a non-exclusive license to host and showcase it while active here, per [`COMMERCIAL.md`](../COMMERCIAL.md) §3 (50% module-attributable net revenue share applies once live monetization opens under a signed creator agreement).
- [ ] **Track B (core engine, shared shell, docs, or tests):** I have read and accept [`CLA.md`](../CLA.md): this Contribution is voluntary and unpaid, grants no ownership, equity, or contractual royalties (beyond discretionary future grants/bounties noted in [`COMMERCIAL.md`](../COMMERCIAL.md) §4), and grants the Owner (`Itzhak Bloch`) a perpetual, worldwide, royalty-free, irrevocable license including commercial relicensing rights.
  - [ ] **Track B only:** I have posted (or will post) the explicit PR comment tied to my GitHub account: `"I have read and agree to the Mul-Yon CLA (CLA.md)."`

### Shared Hygiene (Required for Both Tracks)

- [ ] I have authority to submit this Contribution; no employer, client, academic institution, or prior agreement claims ownership or conflicts with these terms.
- [ ] AI-assistance disclosure: `No` / `Yes` *(note briefly if Yes and confirm output was reviewed for unlicensed third-party material — Mul-Yon's maintainer also uses AI coding agents under human review; this check is strictly for provenance clarity and license hygiene, not a ban or double standard)*.
- [ ] No unlicensed/"anonymous" code, `GPL`/`AGPL`/`LGPL` copyleft code, `CC-BY-NC`/editorial-only/noncommercial-only assets, unlicensed trademarks/brands/clone assets, copyrighted IP/likenesses, API keys/secrets, or personal data (PII) are included.
- [ ] Any newly added permitted third-party library, engine, font, texture, model, audio, or snippet (`MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, or `CC0-1.0`) is documented cleanly in [`THIRD_PARTY_LICENSES.md`](../THIRD_PARTY_LICENSES.md) with verbatim notices/attribution flags.
