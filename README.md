# BOOST LEAGUE

A Rocket League–style car football game that runs in any modern browser. No build step, no
server, no external assets — every texture is drawn procedurally on a `<canvas>` at boot.

## Play it

**Public link — works anywhere, no sign-in, no app:**

# https://mandofr321.github.io/boost-league/

One-time setup, once per repository: open **Settings → Pages**, set **Source** to
**Deploy from a branch**, branch **main**, folder **/ (root)**, then save. The URL goes live about
a minute later. From then on every push to `main` republishes the site automatically — there is
no build step and no workflow to run. `.nojekyll` is here so GitHub serves the files as they are
instead of running them through Jekyll.

**In the app:** press **Run** in the project. That opens the app's *private* preview link
(`boost-league-95aa--preview.freemilk.app`), which is signed in by the app itself.

> **Don't paste the preview link into another browser.** It is a private preview, not a public
> site: it is gated, and the app hands it a short-lived sign-in token. A bare URL — bookmarked,
> typed, or opened on another device — has no token, the gate refuses it, and you see
> *"this site can't be reached"*. That is the gate working, not the game being down. Use the
> github.io link above when you want a link that just works.

**Offline / on your own computer:** clone the repo and open `index.html` by double-clicking it.
No server, no build step, no install — the game is classic `<script>` tags plus textures drawn on
a `<canvas>` at runtime, so it runs straight from `file://` in Chrome, Firefox, Safari or Edge.

## Controls

| Key | Action |
| --- | --- |
| `W` / `S` | Throttle / reverse |
| `A` / `D` | Steer |
| `Space` | Jump — press again in the air for a flip/dodge |
| `Shift` | Boost |
| `X` | Powerslide |
| `C` | Toggle ball cam / car cam |
| `Esc` | Pause |

While airborne, `W` pitches the nose down and `S` pitches it up so you can fly at the ball
with boost.

## What's in it

- **Main menu, garage and quick-match flow** — pick a playlist (1v1, 2v2, 3v3), a bot skill
  tier, and a chassis, then go through a matchmaking queue that fills up with players before
  the kickoff countdown.
- **Six chassis, six real hitboxes.** The box is what the physics actually collides with, so
  the long Dominus reaches balls the Scarab cannot and the Tumbler blocks more of the goal.
- **Six labelled bot tiers** — Rookie, Prospect, Challenger, All-Star, Champion, Legend. Each
  one gets slower reaction times, worse aim, less boost usage and fewer aerials than the next.
- **Boost pads** — 20 small pads (12 boost, 4 s respawn) and 6 big pads (100 boost, 10 s).
- **Ball physics** — gravity, air drag, rolling friction, restitution off the floor, walls,
  goal frames and ceiling, and an oriented-box-vs-sphere impulse model for car hits. Boost hits
  and flips add extra punch.
- **Full arena** — chamfered corners, recessed goals with nets, animated boost pads, floodlights,
  crowd stands, ball trails, goal explosions and camera shake.

## Files

```
index.html          markup, overlays and script order
styles/main.css     all UI styling
vendor/three.min.js three.js r159 (UMD build, loaded as a classic script)
src/textures.js     procedural canvas textures (pitch, walls, ball, net, carbon, glows, crowd)
src/cars.js         chassis table, hitboxes, stats and the mesh builder
src/arena.js        stadium geometry, collision segments, boost pad layout
src/physics.js      ball, car and collision simulation (fixed 120 Hz step)
src/ai.js           bot brains and the difficulty table
src/game.js         match state machine, camera, renderer, HUD glue
src/ui.js           menus, garage, matchmaking queue, banners
src/main.js         boot
```

## Tuning

Most of the feel lives in a few constants:

- `src/physics.js` → `P` (gravity, ball radius, max ball speed, boost burn, restitution)
- `src/physics.js` → `updateCar` (top speed, acceleration, turn rate, grip)
- `src/arena.js` → `A` (arena size, wall height, goal size)
- `src/game.js` → `MATCH_LENGTH` (180 s, plus sudden-death overtime when tied)
- `src/ai.js` → `DIFFICULTIES` (per-tier reaction, aim error, boost use, aerials)

## Performance

A phone reports `devicePixelRatio` 3 and then asks its GPU to shade far more pixels than a
laptop, so the renderer does not trust it. `src/game.js` → `QUALITY` holds three levels — the
render buffer ratio and the shadow map size — and the game measures its own frame times: it starts
in the middle, steps down for the rest of the session if frames are being missed, and climbs back
only while the window is locked to the display's refresh rate.

What else keeps the frame budget:

- Cars cast shadows from their two shell pieces only. Every other part is covered by the soft blob
  shadow each car already drags along, and a shadow pass over thirty small meshes per car was the
  single most expensive thing in the frame.
- Four lights, not six: no point light per car, no under-light.
- `PCFShadowMap` at 1024² instead of `PCFSoftShadowMap` at 2048².
- The HUD writes to the DOM only when a displayed value actually changes, rather than rewriting the
  same text and forcing a style recalculation sixty times a second.
- The per-frame camera maths and the physics event list reuse their vectors and arrays, so the loop
  allocates nothing and the collector stays quiet.

