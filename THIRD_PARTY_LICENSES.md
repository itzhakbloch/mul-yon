# Third-Party Licenses & Assets Register

This file tracks all third-party code, libraries, engines, fonts, textures, 3D models, audio assets, and copied snippets included in the **Mul-Yon** repository. Mul-Yon's own software license lives separately in [`LICENSE`](./LICENSE) (PolyForm Noncommercial License 1.0.0) and must not be overwritten by third-party notices.

## Current Status

**Zero third-party runtime dependencies are bundled in this commit — 100% first-party code and procedural assets.**

Verified on disk:
- No `package.json`, `node_modules/`, `public/vendor/`, CDN script imports, or external npm dependencies exist; `server.js` uses Node.js built-in modules (`http`, `fs`, `path`, `crypto`) and tests use `node:test` / `node:assert`.
- No third-party fonts, image textures, 3D models, or audio assets exist; browser rendering currently uses procedural WebGL 1 meshes/textures (`public/src/world-renderer.js`) and inline first-party SVGs (`public/index.html`).
- *(CI tooling note only: `.github/workflows/main.yml` invokes standard GitHub-maintained deployment actions `actions/checkout@v4`, `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, and `actions/deploy-pages@v4` during GitHub Pages builds; none are bundled into runtime application code.)*

## Approved Permissive License Policy & Stage 2 Vendoring Table

- **Allowed licenses (commercial-safe, locally vendored):** `MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `CC0-1.0` (plus `zlib` / `Unlicense` where applicable).
- **Strictly forbidden:** `GPL`, `AGPL`, `LGPL`, `CC-BY-NC`, editorial-only, noncommercial-only, unlicensed/"anonymous" code or assets, and royalty or revenue-sharing engines.
- **Stage 2 target slots (NOT yet downloaded or bundled in this repository):**

| Name | Type (`code`/`engine`/`font`/`texture`/`model`/`audio`) | Target Path | Version / License Status | Notice / Attribution Requirement | Commercial-Use Safe? |
| --- | --- | --- | --- | --- | --- |
| `Three.js` | `engine` | `public/vendor/three/` | **`PLANNED — verify exact version and package LICENSE file when vendoring in Stage 2`** (expected `MIT`) | Preserve verbatim `LICENSE` file and copyright notice in § Verbatim Third-Party Notices | Pending Stage 2 verification |
| `cannon-es` | `code` | `public/vendor/cannon-es/` | **`PLANNED — verify exact version and package LICENSE file when vendoring in Stage 2`** (expected `MIT`) | Preserve verbatim `LICENSE` file and copyright notice in § Verbatim Third-Party Notices | Pending Stage 2 verification |
| `CC0 glTF 2.0 & PBR Assets` | `model` / `texture` / `hdri` | `public/assets/` | **`PLANNED — verify exact version and package LICENSE file when vendoring in Stage 2`** (`CC0-1.0`) | Record `path`, `source`, `author`, `license`, `url`, `verifiedDate` in `public/assets/PROVENANCE.json` | Pending Stage 2 verification |

## Registry Template (For Future Bundled Additions)

| Name | Type (`code`/`engine`/`font`/`texture`/`model`/`audio`) | Version / Source | License | Notice / Attribution Requirement | Commercial-Use Safe? | Added In |
| --- | --- | --- | --- | --- | --- | --- |
| *(None bundled yet)* | — | — | — | — | — | — |

## Preservation & Attribution Rules

1. **Verbatim Notices:** Whenever an `Apache-2.0`, `MIT`, `zlib`, `BSD-2-Clause`, `BSD-3-Clause`, or `ISC` dependency is added, preserve its copyright notice and any `Apache-2.0` `NOTICE` text verbatim in a dedicated section below before committing.
2. **Visible Attribution (`CC-BY`, etc.):** Any asset or component requiring visible user-facing credit (such as `CC-BY-4.0`) must be explicitly flagged in **Notice / Attribution Requirement** above and wired into an accessible credits view before release.

## Verbatim Third-Party Notices

*(None yet.)*
