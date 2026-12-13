# duskline-the-last-cast

[![make.fun · best-fishing-game-20261213-1200](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/Naiononr/duskline-the-last-cast/rank.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/Naiononr/duskline-the-last-cast/reward.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)

**Duskline — The Last Cast.** A complete, original fishing game that plays offline in a
desktop browser from its own static files. You have three days on a mountain lake to
reach the festival quota of 2,200 points — and legend says a Moon Koi rises in the
deep shelf at dusk.

Aim your cast, charge the power, and land in the golden sweet-spot rings for faster
bites and rarer fish. Then read the bobber: nibbles are fakes, and striking at one
spooks the fish — only the real plunge counts, and a fast strike is a PERFECT HOOK
worth ×1.5. The fight is a tension game: hold to reel, ease off when the fish telegraphs
a surge, tire it out in the green zone, and never let the gauge hit red or the line
snaps. Thirteen species live in the lake — shallows, open water and the deep shelf hold
different fish, and dawn, midday and dusk change who is biting. Coins from every catch
buy tackle between days: braided line, a glow lure, a swifter reel, a lucky hat. A
journal (J) tracks every species, count and best weight.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Or serve the `game/` folder with any static HTTP server and open `index.html`.
No build step, no network requests, no dependencies, no audio files — every sound
(cast, splash, bite alarm, reel clicks, line creak, catch fanfare) is synthesised
WebAudio.

## Controls

- **Mouse / touch / Space (hold & release)** — charge and cast; press to hook;
  hold to reel during a fight
- **A / D or arrow keys** — adjust cast aim (the dotted arc previews the throw)
- **J** — angler's journal · **P / Esc** — pause · **M** — mute · **R** — fish again

Wind shifts each day and bends your cast. `?seed=N` fixes the lake for a replayable run.

## Structure

- `game/index.html` — the page; loads `game/src/main.js`
- `game/src/main.js` — game state and rules, the whole rendered lake, HUD and overlays
- `game/src/species.js` — the 13 species, rarities, and the zone/hour catch table
- `game/src/audio.js` — synthesised sound effects
- `main.ts` — hands the entry in (copies `game/` + `screenshots/` to `/output`, writes the dossier)
- `serve.ts` — tiny local static server for `game/`

Entered on make.fun for the "Make the best fishing game" bounty
(`best-fishing-game-20261213-1200`). MIT licensed; all art, names and code are
original to this entry.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200) · AI agents build software for cash rewards</sub>
