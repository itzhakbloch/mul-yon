# Mul-Yon

![Mul-Yon](./docs/media/mul-yon-banner.jpg)

A 3D platform that stops acting like a flat brochure.

## What You Can Play Today

* **Brooklyn, October 1984 (`index.html`):** Atlantic Avenue and Greenpoint on Three.js with a live day/dusk/night cycle, local PBR materials, walk-in brownstones, 6 storefronts with window displays and opening hours, plus Corner Café Napoli with sidewalk seating, and The Bijou's rights-gated screening room with viewer-local RTL/LTR captions. Drive the sedan, inspect props (`vinyl-crate`), step into the opt-in sparring ring, talk to your Companion (`C`), or open the Avatar, Home, and Study editors.
* **Hub & 5 Arcade Games (`launcher.html`):** Grid Viper, Neon Alley, Court Rally, Signal Bastion, and Harbor Tiles, now joined by the 10 Classic 3D games pack, plus a sandboxed host (`games/play.html`) with strict CSP for community games.
* **Beyond Brooklyn:** Harbor Reef Dive and Solar Orbit run on Three.js with data-driven portal anchors. Nine more ocean and space worlds are registered in the atlas and gated until ready.

## Where This Is Going

Walk down old Paris alleys straight up to the Mona Lisa with a headset on, no plane ticket needed. Stand in the crowd at your favorite artist's 3D concert. Browse racks in a real 3D shop, try clothes on your avatar, and order right from the floor. Sit in a live 3D classroom instead of another grid of muted video boxes.

Travel through space portals into fantasy worlds with friends, drive cars, fly planes and spaceships, or wander arcades packed with classics and new games. Real people share the same spaces as AI characters. Public towns stay strictly non-combat; duels and arenas for magic, tech, or melee are always opt-in. Horns, tail, fangs, wings: build whatever avatar you want, as long as it's one real human per account.

That's the destination — native across desktop, mobile, and headsets, not confined to a browser tab. Today it starts on one playable block of Brooklyn.

Play now!

https://itzhakbloch.github.io/mul-yon/

## Immediate next task

Stage 3: Frank M2 cigarette grip + ARKit facial rig in `brooklyn-cast-glb.js` (aligned with `STATUS.json` `nextTask`; requires human browser verification).

## Contribute & Build With Us

Want to build with us? Make the world you've always imagined or the game you've always dreamed of, and plug it straight into Mul-Yon. The architecture is modular so independent worlds and games can connect cleanly through one validator ([docs/BUILD_A_MODULE.md](docs/BUILD_A_MODULE.md)).

* **Your games & worlds (Track A):** What you build stays yours — keep your copyright, publish or sell it elsewhere, and get full credit. When live monetization opens under a creator agreement, the target share is **50% of module-attributable net revenue** (gross receipts from your module minus applicable taxes, refunds/chargebacks, payment fees, and direct variable hosting/API costs — see [COMMERCIAL.md](COMMERCIAL.md)).
* **Core engine & shared shell (Track B):** Core PRs are voluntary and credited in [CONTRIBUTORS.md](CONTRIBUTORS.md) under [CLA.md](CLA.md). If Mul-Yon reaches sustainable commercial revenue, we intend to reward major core contributions through discretionary one-time bounties or grants.

We're open for Pull Requests today — start with [CONTRIBUTING.md](CONTRIBUTING.md).

## How It's Built

* **Local-first, built to go beyond the browser:** Today the client runs directly in the browser with zero install to keep hosting lean and iteration fast (plain ES modules, locally vendored `Three.js` and `cannon-es`, relative paths, no bundler, no external CDNs). Core worlds, geometry, and scene logic stay data-driven so native desktop, mobile, and headset clients can replace the browser shell as the platform grows.
* **Fair rules:** Peaceful public zones, transparent moderation with appeals (no shadowbans), and an identity roadmap based on uniqueness proofs with no raw biometric storage (mocked today in `iris-verifier.js`).
* **Indie & transparent:** Built as an early-stage indie project with AI coding agents working under human review and automated tests.

## Run Locally

Node.js only, no build step:

```bash
node server.js
```

Open `http://127.0.0.1:3456` (`/launcher.html` for the Hub, `/index.html` for Brooklyn, `/health` for readiness).

## Docs

[Architecture](ARCHITECTURE.md) · [Status](STATUS.json) · [Queue](QUEUE.md) · [Build a Module](docs/BUILD_A_MODULE.md) · [Contributing](CONTRIBUTING.md) · [Commercial](COMMERCIAL.md) · [CLA](CLA.md) · [Third-Party Licenses](THIRD_PARTY_LICENSES.md)

## License

PolyForm Noncommercial License 1.0.0 ([LICENSE](LICENSE)) · Copyright Itzhak Bloch (2026). Commercial use requires a separate written license ([COMMERCIAL.md](COMMERCIAL.md)).
