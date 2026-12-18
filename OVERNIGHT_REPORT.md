# Overnight Run Report - Phases 652-659

- Branch: `overnight/652-659` (created from `master` @ `44c2f98`, untouched)
- Environment: Windows / PowerShell, Chrome headless available, no `npm install`
- Gates per phase: `node --check`, JSON parse, `git diff --check`, `node --test tests/*.test.mjs`, headless Chrome smoke test on an ephemeral server.

## Summary

| Phase | Status | Commit | Summary | Tests | Chrome |
| --- | --- | --- | --- | --- | --- |
| 652 | DONE | 32c0809 | Sky dome, golden-hour fog, adaptive DPR/detail scaling | 96 / 96 / 0 | WORLD ONLINE, no error |
| 653 | DONE | fb9f39e | Street density (trees/benches/hydrants/cars/people) + drifting clouds | 96 / 96 / 0 | WORLD ONLINE, no error |
| 654 | DONE | b8b13e7 | Drivable hero car, first-person cockpit, Enter/Exit prompt with clearance-checked exit | 96 / 96 / 0 | WORLD ONLINE, no error |

## Phase 652 - Visual Upgrade 2: Sky Dome, Atmosphere, Golden-Hour Lighting & Adaptive Mobile Quality

- **Status:** DONE
- **Commit:** `32c0809`
- **Diff stat:**
```
 README.md                    |  4 +-
 STATUS.json                  |  8 ++--
 public/src/world-renderer.js | 97 ++++++++++++++++++++++++++++++++++++++++++--
 3 files changed, 101 insertions(+), 8 deletions(-)
```
- **Tests:** tests 96 / pass 96 / fail 0
- **Headless Chrome:** fresh ephemeral server on port 3465, page reached `WORLD ONLINE` with `#error-message` hidden; server killed afterward.
- **Key assumptions / risks:**
  - The sky dome is a fullscreen triangle drawn with depth disabled before world geometry; its gradient and warm horizon glow are derived from the same `daylight` phase as the existing day/night cycle.
  - Golden-hour warming is applied to the shared distance-fog color around dawn/dusk; it does not move geometry or change z-fighting offsets.
  - Adaptive DPR samples 90 frames with hysteresis (lower below 38 FPS, raise above 55), clamped to 0.6-2.0; the star draw count halves below 0.8 scale.
  - The `y = .181` sidewalk overlay above the `.18` sidewalk box was not touched.
- **Morning visual check:** Brooklyn and Greenpoint at noon, dusk, and night; sky gradient, warm horizon, no facade-corner seams, `H` HUD toggle, and DPR sharpness on a phone.

## Phase 653 - Street Liveliness & Density Pass

- **Status:** DONE
- **Commit:** `fb9f39e`
- **Diff stat:**
```
 README.md                                          |  4 +--
 STATUS.json                                        |  8 +++---
 public/src/world-renderer.js                       | 31 ++++++++++++++++++++++
 .../era/1980s/nyc/brooklyn/atlantic-ave.json       | 13 +++++++--
 .../worlds/era/1980s/nyc/brooklyn/greenpoint.json  | 12 +++++++--
 5 files changed, 59 insertions(+), 9 deletions(-)
```
- **Tests:** tests 96 / pass 96 / fail 0
- **Headless Chrome:** ephemeral server on port 3466 reached `WORLD ONLINE` with `#error-message` hidden.
- **Key assumptions / risks:**
  - Density is static data plus one static cloud draw layer, so mobile cost stays one extra draw call with no new patrol simulation.
  - Cloud sway uses a new shader animation type `10`, outside the existing `0-9` ranges, with a slow sine drift.
  - New trees/benches/hydrants/cars sit in free sidewalk/curb gaps and reuse the existing footprint colliders.
  - `patrol.js` was intentionally left untouched.
- **Morning visual check:** new furniture and cars must not block doorways or the sidewalk; clouds should sway slowly without being fogged out; both worlds load and portal cleanly.

## Phase 654 - Drivable Car Rig & First-Person Cockpit Interior

- **Status:** DONE
- **Commit:** `b8b13e7`
- **Diff stat:**
```
 README.md                                          |   4 +-
 STATUS.json                                        |   8 +-
 public/src/app.js                                  |  59 ++++++++++-
 public/src/world-renderer.js                       | 113 +++++++++++++++++++++
 .../era/1980s/nyc/brooklyn/atlantic-ave.json       |   2 +-
 .../worlds/era/1980s/nyc/brooklyn/greenpoint.json  |   2 +-
 6 files changed, 179 insertions(+), 9 deletions(-)
```
- **Tests:** tests 96 / pass 96 / fail 0
- **Headless Chrome:** ephemeral server on port 3467 reached `WORLD ONLINE` with `#error-message` hidden (entering/exiting the car still needs a manual browser check).
- **Key assumptions / risks:**
  - The hero car is separated from the static world buffer into its own entity buffer so it can be hidden while driving and moved in Phase 655.
  - The cockpit is car-local (forward `-Z`) and drawn with the car's `entityOffset`/`entityYaw`, so free-look does not rotate the steering wheel.
  - Exit tries four points around the car against `isBlocked` (including the car's own collider) and refuses to release the camera until a clear spot exists.
  - `walkingPose` is stored on enter and cleared on exit/leave.
- **Morning visual check:** walk to the red sedan near Atlantic Avenue's south end, press `E`, confirm the cockpit frames the view without clipping, look around, then exit on both sides; check a blocked-exit case and the Greenpoint hero car.
