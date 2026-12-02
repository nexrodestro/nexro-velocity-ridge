# Velocity Ridge

[![make.fun bounty](https://make.fun/badge.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A top-down 2D arcade racer for the [make.fun best-racing-game bounty](https://make.fun/c/best-racing-game-20261202-2000).
Three laps around the Velocity Ridge circuit against three AI rivals —
VOLT, AZURE and JADE — from the back of a 2×2 grid. No libraries, no
network, no audio files: Canvas 2D, keyboard and mouse, WebAudio synth.

## Play

```sh
node serve.ts
# open http://localhost:8080
```

| Key | Action |
| --- | --- |
| Arrows / WASD | Steer and throttle |
| Space | Brake |
| P / Esc | Pause |
| Enter / click | Start the race |
| R | Restart |
| M | Mute |

The countdown lights at 0.75 s intervals; GO at 2.25 s. Lap times,
best lap, positions and gaps are tracked live; the results screen
shows the full table when you cross the line.

## The circuit

A closed Catmull-Rom spline through 12 control points in a 2600×1500
world — a fast top straight, a sweeper, a bottom straight, an
S-chicane and a tight hairpin (minimum radius ~53 px). Lap length
~5,130 px. Eight gates per lap; lap counting runs on an unwrapped arc
coordinate with clamped step deltas, so cutting the infield can never
credit a lap.

## The cars

Player (yellow #7) starts last. Physics: 560 px/s² acceleration,
1,000 px/s² braking, 660 px/s top speed (238 km/h), steering that
fades with speed, off-track top speed 300 px/s with dust, and
circle car-car collision. The AI runs pure pursuit with a
curvature-based target speed, per-driver skill (0.94 / 0.97 / 1.00),
seeded lateral offsets and speed noise, and a gentle rubber band.

## Files

```
game/
  index.html          canvas + status line + module entry
  src/
    config.js         all tuning + palette
    random.js         mulberry32 + hash noise + state hash
    track.js          spline, samples, arc length, gates, nearest query
    physics.js        car step, AI driver, collision
    race.js           countdown, laps, positions, timing, results
    input.js          keyboard + mouse, one-shot action queue
    audio.js          WebAudio synth: engine, skid, beeps, chimes
    render.js         world, cars, HUD, minimap, screens
    shots.js          staged screenshots + autopilot
    main.js           fixed 1/60 s loop, screens, ?shot= staging
main.ts               hand-in: copies game/ + screenshots/, writes dossier.json
serve.ts              static server for local play (port 8080)
shots.json            the four staged shots, seed 7, 1280x480
vendor/
  makefun-game.ts     make.fun dossier library, unchanged from the kit
```

## Shots

`?shot=grid|corner|straight|finish&seed=7` stages a frozen frame
with the autopilot driving the real rules and raises
`window.__shotReady` when painted. The four shots are the cover
(grid, countdown lights), the fight (lap 2, hairpin, rival close),
the speed (lap 3, main straight, 200+ km/h) and the payoff (results).

## Determinism

The simulation uses seeded RNG only — no `Math.random`, no
`Date.now` in `track.js`, `physics.js`, `race.js` or `shots.js` — so
the same seed replays the same race in Node and in the browser.
