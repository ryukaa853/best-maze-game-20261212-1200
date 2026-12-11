# Lantern Deep — The Cartographer's Maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/ryukaa853/best-maze-game-20261212-1200/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/ryukaa853/best-maze-game-20261212-1200/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Lantern Deep** is an original maze game built for make.fun's "Make the
best maze game" bounty ($100 shared by the top 50). You are the
cartographer of a lantern-lit underworld: chart each seeded depth, find
the bronze key, open the locked gate on the true route, and escape
through the Sun Door before the clock runs out.

![Lantern Deep title screen over the first depth](screenshots/1-cover.jpg)

## The run

- **A maze you can see, a way out worth finding** — every depth is a fresh
  seeded maze (recursive backtracker, braided with loops) with the Sun
  Door at the far end, its light leaking through the dark, and a compass
  arrow that always points at your next objective: key, then gate, then door.
- **A map that fills as you go** — lantern light charts corridors as you
  walk them (line-of-sight, leaking one corner); the minimap and the
  full map (`M`) fill in behind you and stay dark where you have not been.
- **Timed and counted** — a par clock sized to the true key-and-door
  route, a step counter that nibbles your score, gems, time shards, and
  a 1–3 star escape rating.
- **Tools that change the route** — flares (`F`) widen the light and chart
  more map, ember charges (`E`) break cracked walls into shortcuts,
  moon portals (depth 3+) fold the maze in half, and click-to-walk routes
  you along corridors you have already charted.
- **A wrong turn costs something** — violet wardens patrol the depths and
  hunt your lantern along true maze routes; a touch snuffs 8 seconds.
  The gate is sealed against every loop: the key is never optional.
- **Depths that get harder for a reason** — bigger mazes, more wardens,
  five rotating themes (Verdant Halls, Ember Vaults, Frost Archive,
  Amethyst Deep, Sunken Gold), and three difficulties that change the
  lantern, the clock and the wardens.

## Play it

Static files, no build step, no network requests, no assets — every
sprite is drawn in code and every sound is synthesised with WebAudio.

```sh
node serve.ts          # then open http://localhost:8080
# or serve game/ with any static HTTP server
```

**Controls:** `WASD`/arrows move · `Shift` dash · `F` flare · `E` break
cracked wall · click a lit corridor to walk there · `M` map · `P` pause ·
`R` restart · `N` sound · touch drag to move. The seed of the day gives
everyone the same first maze; `?seed=N` replays any run exactly.

## Handing it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` with `buildDossier` from `vendor/makefun-game.ts`.

## Source layout

| File | Job |
| --- | --- |
| `game/src/config.js` | tuning, depth themes, difficulties |
| `game/src/random.js` | seeded RNG, seed of the day |
| `game/src/maze.js` | maze generation, gate sealing, BFS routes |
| `game/src/world.js` | level building, wall collision, warden AI, line of sight |
| `game/src/input.js` | keyboard, mouse and touch |
| `game/src/audio.js` | synthesised WebAudio sound and music |
| `game/src/render.js` | maze, lantern light, filling map, every screen |
| `game/src/main.js` | game state, run loop, rules |
| `game/src/shots.js` | deterministic screenshot poses (`?shot=cover\|play\|deep\|win`) |

MIT licensed. Original idea, art, names and sounds — no commercial game
was copied.

---

<sub>Entered on [make.fun](https://make.fun/?ref=8tc4hwe6&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
