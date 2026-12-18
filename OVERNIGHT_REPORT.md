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
| 655 | DONE | 2c2e311 | Arcade car controller, collision stop, dynamic steering wheel, FOV kick | 106 / 106 / 0 | WORLD ONLINE, no error |
| 656 | DONE | 2aac3df | Live storefront-hours signage/prompt + zone feedback and menu entry | 106 / 106 / 0 | WORLD ONLINE, no error |
| 657 | DONE | efced40 | Interactive vinyl-crate inspection with clamped drag rotation, a11y text, safe home return | 106 / 106 / 0 | WORLD ONLINE, no error |
| 658 | DONE | 35f83fd | Resolved-registry travel drawer + portal validation warnings | 106 / 106 / 0 | WORLD ONLINE, no error |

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

## Phase 655 - Minimalist Arcade Car Controller

- **Status:** DONE
- **Commit:** `2c2e311`
- **Diff stat:**
```
 README.md                     |   4 +-
 STATUS.json                   |  12 +++--
 public/src/app.js             | 100 ++++++++++++++++++++++++++++++++---------
 public/src/car-controller.js  | 102 ++++++++++++++++++++++++++++++++++++++++++
 public/src/world-renderer.js  |  52 ++++++++++++++++-----
 tests/car-controller.test.mjs |  99 ++++++++++++++++++++++++++++++++++++++++
 6 files changed, 333 insertions(+), 36 deletions(-)
```
- **Tests:** tests 106 / pass 106 / fail 0
- **Headless Chrome:** ephemeral server on port 3468 reached `WORLD ONLINE` with `#error-message` hidden.
- **Key assumptions / risks:**
  - Physics lives in pure `car-controller.js` with a 0.1s delta cap; the app applies a four-corner + center collision check and zeroes speed instead of moving into a collider.
  - Steering scales with speed and flips when reversing. Camera yaw follows the car yaw delta while free-look remains additive.
  - Steering wheel is a separate dynamic buffer (rebuilt only when the angle changes); the static cockpit is drawn once.
  - The hero car collider is removed from the active collider list while driving and restored (with updated bounds) on exit.
- **Morning visual check:** accelerate/brake/reverse, feel the steering scale, confirm curb/building stops, watch the wheel and FOV kick, and verify touch joystick driving.

## Phase 656 - Live Wiring: zone-rules.js (643) & storefront-hours.js (645)

- **Status:** DONE
- **Commit:** `2aac3df`
- **Diff stat:**
```
 README.md                                          |   4 +-
 STATUS.json                                        |   8 ++-
 public/src/app.js                                  |  72 ++++++++++++++++---
 public/src/world-renderer.js                       |  83 ++++++++++++++++++++++
 .../era/1980s/nyc/brooklyn/atlantic-ave.json       |  17 +++++
 .../worlds/era/1980s/nyc/brooklyn/greenpoint.json  |  16 +++++
 6 files changed, 185 insertions(+), 15 deletions(-)
```
- **Tests:** tests 106 / pass 106 / fail 0
- **Headless Chrome:** ephemeral server on port 3469 reached `WORLD ONLINE` with `#error-message` hidden.
- **Key assumptions / risks:**
  - Storefront states are computed once in the renderer every 2 seconds from the real clock and the schedule's IANA zone, then reused by the dynamic green/amber/red sign lights and the contextual prompt.
  - Signs are tiny dynamic geometry rebuilt only on state change; the buffer is deleted in `disposeWorldResources`.
  - Zone documents are embedded in world JSON; a message appears only on an actual zone change, and a `Zone rules` menu entry shows the current zone on demand.
  - The `y = .181` sidewalk overlay was not touched.
- **Morning visual check:** walk past Marina Diner / Rosa's / Needle & Groove / Corner Pharmacy at different times (or change system clock) and confirm sign colors + prompt text; cross into the Back Lot Arena and Riverfront Ring for zone messages; check the menu entry.

## Phase 657 - Live Wiring: prop-inspector.js (646)

- **Status:** DONE
- **Commit:** `efced40`
- **Diff stat:**
```
 README.md                                          |   4 +-
 STATUS.json                                        |   8 +-
 public/src/app.js                                  |  83 ++++++++++++-
 public/src/world-renderer.js                       | 134 +++++++++++++++++++++
 .../era/1980s/nyc/brooklyn/atlantic-ave.json       |   9 ++
 .../worlds/era/1980s/nyc/brooklyn/greenpoint.json  |   9 ++
 6 files changed, 239 insertions(+), 8 deletions(-)
```
- **Tests:** tests 106 / pass 106 / fail 0
- **Headless Chrome:** ephemeral server on port 3470 reached `WORLD ONLINE` with `#error-message` hidden.
- **Key assumptions / risks:**
  - One entity buffer per prop serves both the home display and the inspection copy; the inspection pass uses a dedicated `u_model` shader (yaw + pitch).
  - Drag input (mouse and right touch stick) is routed to the prop while inspecting; `clampInspectRotation` enforces the schema limits.
  - Returning only closes the inspection view and resets rotation; the player never moves, so the home anchor is inherently safe.
  - `inspectableProps` is validated with `validatePropDocument` at world build; invalid data logs a warning and skips.
- **Morning visual check:** walk to the record crate on the east sidewalk (Atlantic and Greenpoint), press `E`, drag to rotate (should clamp/snap), read the announcement, press `E`/`Esc` to return, and confirm the home crate never moves.

## Phase 658 - Live Wiring: world-registry.js (648)

- **Status:** DONE
- **Commit:** `35f83fd`
- **Diff stat:**
```
 README.md         |  4 +--
 STATUS.json       |  8 +++--
 public/src/app.js | 91 ++++++++++++++++++++++++++++++++++++++++++++++++++++++-
 3 files changed, 97 insertions(+), 6 deletions(-)
```
- **Tests:** tests 106 / pass 106 / fail 0
- **Headless Chrome:** ephemeral server on port 3471 reached `WORLD ONLINE` with `#error-message` hidden.
- **Key assumptions / risks:**
  - Manifests are fetched only from `registry.manifests`; the resolved index (`resolveWorldRegistry`) drives the travel items.
  - Travel items are registered once (id Set), hidden for the current `worldPath`, and labeled with the explicit `realmType`.
  - Portal validation runs on every world load via `validateWorldPortals` and only warns (console + transient message); it never blocks a world.
  - Menu travel reuses the existing portal transition with a synthetic portal; driving blocks travel and an active inspection is ended first.
- **Morning visual check:** open the Menu in Brooklyn, confirm travel rows with realm labels, go to Greenpoint and back, and check the console for portal warnings.
