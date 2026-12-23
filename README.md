# Mul-Yon

![Mul-Yon](./docs/media/mul-yon-banner.jpg)

A 3D web that stops acting like a flat brochure.

Walk down old Paris alleys straight up to the Mona Lisa with a headset on, no plane ticket needed. Stand in the crowd at your favorite artist's 3D concert. Browse racks in a real 3D shop, try clothes on your avatar, and order right from the floor. Sit in a live 3D classroom instead of another grid of muted Zoom boxes.

Take a wand into a fantasy raid with friends, drive cars, fly planes and spaceships, or wander arcades packed with classics and new games. Real people share the same streets as AI characters. Public towns stay strictly non-combat; duels and arenas for magic, tech, or melee are always opt-in. Horns, tail, fangs, wings: build whatever avatar you want, as long as it's one real human per account.

That's the destination. Today, Mul-Yon starts on a single playable block of Brooklyn in October 1984.

## Play It Now

https://itzhakbloch.github.io/mul-yon/

* **Brooklyn, October 1984 (`index.html`):** Atlantic Avenue and Greenpoint with a live day/dusk/night cycle, local PBR materials, walk-in brownstones, and 6 storefronts. Drive the sedan, inspect props (`vinyl-crate`), step into the opt-in sparring ring, talk to your Companion (`C`), or open the Avatar, Home, and Study editors.
* **Hub & 5 Arcade Games (`launcher.html`):** Grid Viper, Neon Alley, Court Rally, Signal Bastion, and Harbor Tiles, plus a sandboxed host (`games/play.html`) for drop-in community games.
* **Beyond Brooklyn:** Harbor Reef Dive and Solar Orbit already run on Three.js. Nine more ocean and space worlds are registered in the atlas and gated until ready.

## Contribute

Want to contribute? Easy: build the world you've always imagined or the game you've always dreamed of making, and plug it into Mul-Yon. The project is modular, so you can add as many as you want ([docs/BUILD_A_MODULE.md](docs/BUILD_A_MODULE.md)).

And before you ask: what you build stays yours. You can sell it too, and if your game or module makes money inside Mul-Yon, 50% of the net profit is yours.

## How It's Built

* **Runs locally, no bloat:** Simulation and rendering happen in the browser to keep hosting lean. Plain ES modules, locally vendored `Three.js` and `cannon-es`, relative paths, no bundler, no external CDNs.
* **Plug-in architecture:** Drop new games and worlds into the platform through a single validator.
* **Fair rules:** Peaceful public zones, transparent moderation with appeals (no shadowbans), and an identity roadmap based on uniqueness proofs with no raw biometric storage (mocked today in `iris-verifier.js`).

## Run Locally

Node.js only, no build step:

```bash
node server.js
```

Open `http://127.0.0.1:3456` (`/launcher.html` for the Hub, `/index.html` for Brooklyn, `/health` for readiness).

## Docs

[Architecture](ARCHITECTURE.md) · [Status](STATUS.json) · [Queue](QUEUE.md) · [Build a Module](docs/BUILD_A_MODULE.md) · [Contributing](CONTRIBUTING.md) · [Commercial](COMMERCIAL.md) · [Third-Party Licenses](THIRD_PARTY_LICENSES.md)

## License

PolyForm Noncommercial License 1.0.0 ([LICENSE](LICENSE)) · Copyright Itzhak Bloch (2026). Commercial use requires a separate written license ([COMMERCIAL.md](COMMERCIAL.md)).
