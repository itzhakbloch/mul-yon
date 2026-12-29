# Third-Party Licenses & Assets Register

This file tracks all third-party code, libraries, engines, fonts, textures, 3D models, audio assets, and copied snippets included in the **Mul-Yon** repository. Mul-Yon's own software license lives separately in [`LICENSE`](./LICENSE) (PolyForm Noncommercial License 1.0.0) and must not be overwritten by third-party notices.

## Current Status

**Two permissively licensed libraries are bundled locally under `public/vendor/` (both `MIT`). Brooklyn third-party CC0-1.0 and first-party User-Owned-Original asset sets are provenance-tracked under `public/worlds/packages/brooklyn-1984/assets/`; there are still no CDN imports or remote runtime dependencies (dev-only tooling such as `ws` is not browser-bundled).**

Verified on disk:
- `public/vendor/three/` — `Three.js` **`0.187.0`**, license **`MIT`**, verbatim `LICENSE` present, version/license metadata in `public/vendor/three/VERSION_META.json`.
- `public/vendor/cannon-es/` — `cannon-es` **`0.20.0`**, license **`MIT`**, verbatim `LICENSE` present, version/license metadata in `public/vendor/cannon-es/VERSION_META.json`.
- No third-party fonts or audio assets are bundled yet. The Poly Haven street-prop `glTF 2.0` models listed below are bundled under `public/worlds/packages/brooklyn-1984/assets/models/`; the vendored Three.js tree includes selected official addons, listed in the vendored file inventory below.
- Two machine-checked provenance ledgers track every bundled asset with path and SHA-256: `public/assets/PROVENANCE.json` for root-managed assets (e.g. the project-authored `models/splash_logo.glb`) and `public/worlds/packages/brooklyn-1984/assets/PROVENANCE.json` for the Brooklyn package assets (22 third-party CC0-1.0 assets, 1 Mixamo-Royalty-Free animation library, and 68 User-Owned-Original Mul-Yon assets).
- *(CI tooling note only: `.github/workflows/main.yml` invokes standard GitHub-maintained deployment actions `actions/checkout@v4`, `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, and `actions/deploy-pages@v4` during GitHub Pages builds; none are bundled into runtime application code.)*

## License and Attribution Policy

- **Third-party code:** Use an explicitly verified permissive license (`MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `zlib`, or `Unlicense`). Preserve the applicable license and copyright notices.
- **Third-party visual, audio, and font assets:** Prefer `CC0`; attribution is not required, though optional record-keeping is welcome. `CC-BY` is allowed only when the actual creator (not a sponsor or donor), source URL, license name/version, and changes made are recorded here. Credit the creator as required by the license.
- **Prohibited:** All `NC` (non-commercial) assets, `GPL`, `AGPL`, `LGPL`, editorial-only or unlicensed/"anonymous" work, and royalty or revenue-sharing engines without explicit owner approval.
- **Runtime and vendoring:** No external runtime URLs, CDNs, remote fonts, or external runtime dependencies. Local static files and dev-only tools are allowed. A bundler is not required; use subpath-safe relative paths. Keep vendored packages' license files and `VERSION_META.json` together.

## Bundled Third-Party Code (Verified on Disk)

| Name | Type (`code`/`engine`/`font`/`texture`/`model`/`audio`) | Bundled Path | Version | License | Notice / Attribution Requirement | Commercial-Use Safe? |
| --- | --- | --- | --- | --- | --- | --- |
| `Three.js` | `engine` | `public/vendor/three/` | **`0.187.0`** | **`MIT`** (verbatim text in § Verbatim Third-Party Notices) | Preserve the verbatim `LICENSE` file and the `Copyright © 2010-2026 three.js authors` notice; keep `VERSION_META.json` in sync on every upgrade | Yes — `MIT` |
| `cannon-es` | `code` | `public/vendor/cannon-es/` | **`0.20.0`** | **`MIT`** (verbatim text in § Verbatim Third-Party Notices) | Preserve the verbatim `LICENSE` file and the `Copyright (c) 2015 cannon.js Authors` notice; keep `VERSION_META.json` in sync on every upgrade | Yes — `MIT` |

Bundled file inventory (15 files total; summarized automatically by `node tools/build-repo-map.mjs` under `## Vendored Third-Party Libraries`):

- `public/vendor/three/` (12 files) — `LICENSE`, `VERSION_META.json`, `build/three.core.js`, `build/three.module.js`, and `examples/jsm/` modules `environments/RoomEnvironment.js`, `loaders/GLTFLoader.js`, `loaders/HDRLoader.js`, `loaders/RGBELoader.js`, `objects/Sky.js`, `objects/Water.js`, `utils/BufferGeometryUtils.js`, `utils/SkeletonUtils.js`.
- `public/vendor/cannon-es/` (3 files) — `cannon-es.js`, `LICENSE`, `VERSION_META.json`.

## Dev-Only Third-Party Dependencies (Not Bundled in Runtime)

| Name | Type (`code`/`engine`/`font`/`texture`/`model`/`audio`) | Bundled Path | Version | License | Notice / Attribution Requirement | Commercial-Use Safe? |
| --- | --- | --- | --- | --- | --- | --- |
| `ws` | `code` | `node_modules/ws/` (devDependency only; not bundled in `public/` and not loaded by browser runtime) | **`8.18.0`** | **`MIT`** (verbatim text in § Verbatim Third-Party Notices) | Preserve the verbatim `LICENSE` copyright notice; used strictly by `tools/net-dev/relay-server.mjs` and local loopback contract tests. Author: Einar Otto Stangvik <einaros@gmail.com> (http://2x.io). Source: https://github.com/websockets/ws | Yes — `MIT` |

### Deprecated loader note (`RGBELoader` → `HDRLoader`)

`public/vendor/three/examples/jsm/loaders/RGBELoader.js` is marked **`@deprecated, r180`** upstream. It survives only as a thin subclass that logs a deprecation warning and delegates to `HDRLoader`; both files ship under `public/vendor/three/` in the bundled `0.187.0` tree.

- New code **must** import `HDRLoader.js` from `public/vendor/three/examples/jsm/loaders/HDRLoader.js`.
- `RGBELoader.js` may be deleted as soon as no call site imports it; until then it stays in the inventory above so the bundled file count matches disk.

## Bundled Poly Haven CC0-1.0 Assets

| Asset set | Files | Creator(s) | License | Source page |
| --- | --- | --- | --- | --- |
| `red_brick` | `public/worlds/packages/brooklyn-1984/assets/textures/red_brick_*_512.jpg` | Rob Tuytel | CC0-1.0 | https://polyhaven.com/a/red_brick |
| `asphalt_02` | `public/worlds/packages/brooklyn-1984/assets/textures/asphalt_02_*_512.jpg` | Rob Tuytel | CC0-1.0 | https://polyhaven.com/a/asphalt_02 |
| `concrete_layers` | `public/worlds/packages/brooklyn-1984/assets/textures/concrete_layers_*_512.jpg` | Amal Kumar | CC0-1.0 | https://polyhaven.com/a/concrete_layers |
| `coated_pine` | `public/worlds/packages/brooklyn-1984/assets/textures/coated_pine_*_512.jpg` | Charlotte Baglioni, Rico Cilliers | CC0-1.0 | https://polyhaven.com/a/coated_pine |
| `plastered_stone_wall` | `public/worlds/packages/brooklyn-1984/assets/textures/plastered_stone_wall_*_512.jpg` | Rob Tuytel | CC0-1.0 | https://polyhaven.com/a/plastered_stone_wall |
| `qwantani_dusk_2_puresky` | `public/worlds/packages/brooklyn-1984/assets/hdri/qwantani_dusk_2_puresky_2k.hdr` | Greg Zaal, Jarod Guest | CC0-1.0 | https://polyhaven.com/a/qwantani_dusk_2_puresky |
| `street_lamp_01` | `public/worlds/packages/brooklyn-1984/assets/models/street_lamp_01.glb` | Josh Dean | CC0-1.0 | https://polyhaven.com/a/street_lamp_01 |
| `street_lamp_02` | `public/worlds/packages/brooklyn-1984/assets/models/street_lamp_02.glb` | Josh Dean | CC0-1.0 | https://polyhaven.com/a/street_lamp_02 |
| `metal_trash_can` | `public/worlds/packages/brooklyn-1984/assets/models/metal_trash_can.glb` | GurJas Studios | CC0-1.0 | https://polyhaven.com/a/metal_trash_can |
| `modular_street_seating` | `public/worlds/packages/brooklyn-1984/assets/models/modular_street_seating.glb` | Stuart Attenborrow | CC0-1.0 | https://polyhaven.com/a/modular_street_seating |
| `exterior_aircon_unit` | `public/worlds/packages/brooklyn-1984/assets/models/exterior_aircon_unit.glb` | Monsta3D | CC0-1.0 | https://polyhaven.com/a/exterior_aircon_unit |

These CC0 assets do not require attribution; creator and source details are retained here and in the machine-checked provenance ledger.

### Other Bundled CC0-1.0 & Royalty-Free Assets

- `renault-5.glb` — `public/worlds/packages/brooklyn-1984/assets/models/renault-5.glb`, source recorded as Sketchfab, license `CC0-1.0`; attribution is not required.
- `animations.glb` — `public/worlds/packages/brooklyn-1984/assets/models/animations.glb`, 16 baked Adobe Mixamo skeletal animations retargeted onto the canonical 137-bone MakeHuman Brooklyn character rig via `tools/build-animation-library.py` (animation-only GLB: 0 meshes, 0 textures, 30 FPS). Source: Adobe Mixamo (`https://www.mixamo.com/`), license `Mixamo-Royalty-Free` (royalty-free for commercial and non-commercial use in interactive runtime software per Adobe Mixamo Terms; raw `.fbx` source files are kept strictly outside Git).

## First-Party Project-Owned Assets (User-Owned-Original)

The following assets are owned by **Itzhak Bloch** and governed by Mul-Yon's [`LICENSE`](./LICENSE) (PolyForm Noncommercial License 1.0.0; commercial use requires a separate written license from the Owner). They are **not** licensed under `CC0-1.0`:

- `public/assets/models/splash_logo.glb` (`public/assets/PROVENANCE.json`, 1 asset) - generated locally with `studio/generators/props/build_splash_logo.py` (`759,472` bytes, verified `2026-12-28`).
- `public/worlds/packages/brooklyn-1984/assets/` (`PROVENANCE.json`, 68 assets) - 3 piano audio/data files (`Audio_006.mp3`, `piano-envelope.json`, `piano-notes.json`) plus 65 Mul-Yon original models, buildings, characters, vehicles, wildlife, trees, props, textures, and Cafe Napoli assets. Embedded upstream MakeHuman/MPFB2 base components and local Poly Haven texture inputs retain their respective upstream `CC0-1.0` terms.

## Planned Third-Party Assets (Not Yet Bundled)

| Name | Type (`code`/`engine`/`font`/`texture`/`model`/`audio`) | Target Path | Version / License Status | Notice / Attribution Requirement | Commercial-Use Safe? |
| --- | --- | --- | --- | --- | --- |
| `CC0 glTF 2.0 models` | `model` | `public/assets/models/<module>/` | **PARTIAL** — Brooklyn street props bundled (see the Poly Haven table above); other modules pending | Record `id`, `kind`, `path`, `source`, `author`, `license`, `url`, `verifiedDate`, `sha256` for every asset in `public/assets/PROVENANCE.json`; paths stay relative to `public/assets/` and each `kind` (`model`, `texture`, `hdri`) must match its directory | Yes for bundled CC0 models; pending for remaining modules |

### Asset Record Templates

CC0 is attribution-free; use this optional template for record-keeping:

```text
Asset:
Creator (optional):
Source URL:
License: CC0 1.0 Universal
Changes made:
Runtime path:
```

For CC-BY, record and credit the actual creator:

```text
Asset:
Creator:
Source URL:
License: CC BY <version>
Changes made:
Runtime path:
```

## Preservation & Attribution Rules

1. **Verbatim Notices:** Whenever an `Apache-2.0`, `MIT`, `zlib`, `BSD-2-Clause`, `BSD-3-Clause`, or `ISC` dependency is added, preserve its copyright notice and any `Apache-2.0` `NOTICE` text verbatim in a dedicated section below before committing.
2. **Visible Attribution (`CC-BY`, etc.):** Any asset or component requiring visible user-facing credit (such as `CC-BY-4.0`) must be explicitly flagged in **Notice / Attribution Requirement** above and wired into an accessible credits view before release.
3. **Version Drift:** Any upgrade must update the version in this file, the bundled `VERSION_META.json`, and the verbatim notice below in the same commit.

## Verbatim Third-Party Notices

### `Three.js` `0.187.0` — `MIT` — `public/vendor/three/LICENSE`

```text
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

### `cannon-es` `0.20.0` — `MIT` — `public/vendor/cannon-es/LICENSE`

```text
/*
 * Copyright (c) 2015 cannon.js Authors
 *
 * Permission is hereby granted, free of charge, to any person
 * obtaining a copy of this software and associated documentation
 * files (the "Software"), to deal in the Software without
 * restriction, including without limitation the rights to use, copy,
 * modify, merge, publish, distribute, sublicense, and/or sell copies
 * of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be
 * included in all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
 * EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
 * MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
 * LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
 * OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
 * WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
```

### `ws` `8.18.0` — `MIT` — `node_modules/ws/LICENSE` (devDependency only; not bundled)

```text
Copyright (c) 2011 Einar Otto Stangvik <einaros@gmail.com>
Copyright (c) 2013 Arnout Kazemier and contributors
Copyright (c) 2016 Luigi Pinca and contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```
