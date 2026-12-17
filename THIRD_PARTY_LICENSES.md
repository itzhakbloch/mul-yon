# Third-Party Licenses & Assets Register

This file tracks all third-party code, libraries, engines, fonts, textures, 3D models, audio assets, and copied snippets included in the **Mul-Yon** repository. Mul-Yon's own software license lives separately in [`LICENSE`](./LICENSE) (PolyForm Noncommercial License 1.0.0) and must not be overwritten by third-party notices.

## Current Status

**None currently used — 100% first-party code and procedural assets.**

Verified on disk:
- No `package.json`, `node_modules/`, CDN script imports, or external npm dependencies exist; `server.js` uses Node.js built-in modules (`http`, `fs`, `path`, `crypto`) and tests use `node:test` / `node:assert`.
- No third-party fonts, image textures, 3D models, or audio assets exist; browser rendering uses procedural WebGL 1 meshes/textures (`public/src/world-renderer.js`) and inline first-party SVGs (`public/index.html`).
- *(CI tooling note only: `.github/workflows/main.yml` invokes standard GitHub-maintained deployment actions `actions/checkout@v4`, `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, and `actions/deploy-pages@v4` during GitHub Pages builds; none are bundled into runtime application code.)*

## Registry Template (For Future Permitted Additions)

Every addition must carry an explicit allowed license (`MIT`, `Apache-2.0`, `zlib`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `CC0-1.0`, or `Unlicense`). Do **not** add unlicensed/"anonymous" code, `GPL`/`AGPL` copyleft code, unapproved `LGPL`, `CC-BY-NC` / noncommercial-only assets, or royalty/revenue-sharing engines.

| Name | Type (`code`/`engine`/`font`/`texture`/`model`/`audio`) | Version / Source | License | Notice / Attribution Requirement | Commercial-Use Safe? | Added In |
| --- | --- | --- | --- | --- | --- | --- |
| *(None yet)* | — | — | — | — | — | — |

## Preservation & Attribution Rules

1. **Verbatim Notices:** Whenever an `Apache-2.0`, `MIT`, `zlib`, `BSD-2-Clause`, `BSD-3-Clause`, or `ISC` dependency is added, preserve its copyright notice and any `Apache-2.0` `NOTICE` text verbatim in a dedicated section below before committing.
2. **Visible Attribution (`CC-BY`, etc.):** Any asset or component requiring visible user-facing credit (such as `CC-BY-4.0`) must be explicitly flagged in **Notice / Attribution Requirement** above and wired into an accessible credits view before release.

## Verbatim Third-Party Notices

*(None yet.)*
