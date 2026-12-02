# Apex Racing — Crimson Coast Circuit

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/ikun52521-max/apex-racing/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/ikun52521-max/apex-racing/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

A complete, original top-down arcade racing game, built for the [make.fun](https://make.fun) best racing game bounty. Four cars, three laps around the Crimson Coast Circuit: out-brake your rivals into the hairpin, drift the S-curves, and mind the grass — it costs you speed.

![Apex Racing gameplay](screenshots/1-play.jpg)

## Play it

Open `game/index.html` in a desktop browser (or serve the folder: `node serve.ts`, then http://localhost:8080). No network, no build step, no libraries — just static files.

| Key | Action |
| --- | --- |
| ↑ / W | Accelerate |
| ↓ / S | Brake / reverse |
| ← → / A D | Steer |
| SPACE | Handbrake drift |
| ENTER | Start the race |
| R | Restart |
| M | Sound on/off |

## The game

- **Crimson Coast Circuit** — a hand-drawn closed loop with a long start straight, a hairpin, S-curves and a lakeside sweeper, with curbs, a checkered start/finish line, grandstands and a minimap.
- **Four distinct cars** — you (No. 7) against NOVA, JUNO and ORIN, each with its own top speed, acceleration, grip and driving courage, so the field spreads out and the race stays close.
- **Real race rules** — 3 laps, live positions, lap and best-lap times, race timer, speed readout in km/h, final-lap banner, and a results table when you finish.
- **Arcade physics** — drift with the handbrake (it leaves tyre marks), grass slows you down, walls push back, and cars bump each other. Get wedged and the game puts you back on the centreline.
- **Synthesised sound** — engine hum pitched by speed, tyre skid, countdown beeps and a finish fanfare, all generated with WebAudio. No audio files.
- **Deterministic** — a seeded RNG drives the grid order and every rival decision, on a fixed 1/60 s step. Same seed, same race: `?seed=7` reproduces the screenshots exactly.

## Layout

- `main.ts` — the entrypoint (Node 22): copies `game/` and `screenshots/` to `/output` and writes `dossier.json` with the vendored make.fun library.
- `game/` — the playable game: `index.html` plus `src/` modules (`track`, `car`, `ai`, `game`, `render`, `audio`, `random`, `main`, `shots`), one clear job each.
- `screenshots/` — four real renders of the game's own code: mid-race, title/grid, final-lap chase, results.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.
- `serve.ts` — a tiny static server for local play-testing only.
- `shots.json` — the screenshot list and the URL each one was staged from.

## License

MIT — see [LICENSE](LICENSE).
