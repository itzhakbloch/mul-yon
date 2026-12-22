# Mul-Yon — Multi-Universe

**Why stare at a flat screen when you can step inside it?**

Imagine sitting at home with a headset and walking straight through the Louvre — down old Paris alleys, right up to the Mona Lisa.

Imagine stepping into a world of magic, picking up a wand with friends, and fighting back the dark.

Imagine entering a 3D shop instead of scrolling a flat catalog: walking between shelves, trying clothes on your avatar, and ordering right from the floor.

Imagine sitting in a live 3D classroom instead of another grid of tiny video boxes.

**That is where Mul-Yon is headed.** Cars, planes, spaceships, and thousands of distinct worlds. Real people sharing space with AI characters (NPCs). Arcade halls packed with old classics and new games. Peaceful towns where combat is completely off, and opt-in arenas for magic, sci-fi, or hand-to-hand duels. Want horns, a tail, fangs, or wings? Look however you want — just keep it *one real human, one account*.

*Mul-Yon is an early indie build. The big multiverse above is the horizon — here is what you can actually explore right now.*

---

## Playable Right Now

**Main entrance:** itzhakbloch.github.io/mul-yon/hub

* **Brooklyn, October 1984 (`index.html`)** — Walk Atlantic Avenue and Greenpoint with a live day/dusk/night cycle, local PBR materials, walk-in brownstones, and 6 storefronts with shop windows and opening hours. Drive the hero sedan, inspect props (`vinyl-crate`), step into the consent-first sparring ring, talk with your Companion (`C`), customize your Avatar or Home, or open the Study Desk.
* **Launcher Hub & 5 Standalone Games (`launcher.html`)** — Clean English-only hub with 6 sections and 5 fast 2.5D arcade games: **Grid Viper**, **Neon Alley**, **Court Rally**, **Signal Bastion**, and **Harbor Tiles**, plus a sandboxed host (`games/play.html`) for drop-in community games.
* **Early Expansion Previews** — First Three.js worlds beyond Brooklyn (**Harbor Reef Dive** and **Solar Orbit**), with 9 more ocean and space destinations registered in the atlas and gated until ready.

## Why It's Built Differently

* **Free-first & lean:** Simulation and rendering run locally in your browser so Mul-Yon stays affordable to host (storage, bandwidth, and licensed media still carry real costs — see `COMMERCIAL.md`).
* **Real humans, no bots:** The account roadmap uses privacy-preserving uniqueness checks with zero raw biometric storage (`iris-verifier.js` mock today).
* **Safe zones & fair rules:** Public spaces stay non-combat. Combat is always opt-in. Moderation is transparent and appealable — no shadowbans.
* **Built as a plug-in socket:** Creators keep copyright in their own games or world modules, get visible credit, and plug in via one validator (`docs/BUILD_A_MODULE.md`).
* **Self-contained:** Vanilla ES modules, locally vendored `Three.js` and `cannon-es`, relative paths, zero external CDNs, and no bundler.

---

## Run It Locally

Requires Node.js (no bundler or build step).

```bash
node server.js
```

Open `http://127.0.0.1:3456` (set `$env:PORT = 3457` to override; health check at `/health`).

| Entry Point | URL |
| :--- | :--- |
| Launcher Hub | `/launcher.html` |
| Brooklyn 1984 (Three.js; add `?renderer=webgl1` for legacy fallback) | `/index.html` |
| Standalone games | `/games/grid-viper.html`, `/games/neon-alley.html`, `/games/court-rally.html`, `/games/signal-bastion.html`, `/games/harbor-tiles.html` |
| Sandboxed game host | `/games/play.html` |

**Controls (`index.html`):** `WASD`/Arrows move · `Shift` sprint · Mouse look (`#resume-look-button` fallback) · `E` interact · `C` Companion · `M` menu · `H` HUD · `Esc` close/exit. Touch devices automatically show twin-stick controls.

**Verify:**
```bash
node --test tests/*.test.mjs
node tools/build-repo-map.mjs --check
node tools/validate-game.mjs public/games/court-rally.html
```

---

## Go Deeper (Docs, Architecture & Contributors)

* **Build a module or game:** `docs/BUILD_A_MODULE.md` · `docs/STANDALONE_GAMES_GUIDE.md` · `docs/WORLD_AUTHORING.md`
* **Live status & roadmap:** `STATUS.json` · `QUEUE.md` · `docs/THREE_JS_MIGRATION_PLAN.md`
* **Engineering & agent rules:** `ARCHITECTURE.md` · `AGENTS.md` · `docs/REPO_MAP.md`
* **Legal, credits & history:** `CONTRIBUTORS.md` · `CONTRIBUTING.md` · `COMMERCIAL.md` · `CLA.md` · `THIRD_PARTY_LICENSES.md` · `docs/HISTORY.md` (archive)

## License

Mul-Yon is licensed under the **PolyForm Noncommercial License 1.0.0** ([LICENSE](LICENSE) · https://polyformproject.org/licenses/noncommercial/1.0.0).

**Required Notice:** Copyright Itzhak Bloch (2026)

Noncommercial, personal, educational, and public research use is permitted under the license terms. Commercial use requires a separate written license from the Licensor (Itzhak Bloch). See `COMMERCIAL.md` for details.
