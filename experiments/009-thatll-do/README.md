# That'll Do

A ten-minute sheepdog trial on a patchwork quilt. You are the dog. To play, open `index.html` in a browser. It is one file and needs no network.

Drag to run, let go to lie down, tap to bark. With a mouse: move, stop, click. With keys: arrows and space. `M` mutes.

## Build

    node tools/build.mjs index.html

This glues `src/` into one HTML file. There are no dependencies.

## Where things are

| Path | What it is |
|---|---|
| `src/flock.js` | How the sheep and the dog move |
| `src/places/` | The eight fields and the night, one file each |
| `src/lines.js`, `src/lines2.js` | Everything the radio says: the first day, and the days after |
| `src/sound.js` | All sound, made while you play; there are no recordings |
| `src/cloth.js`, `src/cast.js`, `src/world.js` | The fabric, the sheep and the dog, the quilt |
| `src/bed.js`, `src/label.js` | The ending |
| `src/game.js`, `src/hud.js`, `src/main.js` | The engine, the radio and the tune, starting up |
| `tools/` | Simulated players and checks |

To start in the middle, add `?place=village` (or `top`, `wall`, `bridge`, `stones`, `marsh`, `hill`, `home`, `night`). `&day=1` gives the second day's lines.

## Checks

Simulated hands play the game: `good`, `slow`, `wave`, `charge`, `wild`, `still` and `gate` (see `tools/hands.js`).

    node tools/day.mjs --html index.html --hand good --day 0               # a whole day without a browser, in about ten seconds: every line said, every place timed
    node tools/full.mjs --html index.html --hands good,wave,charge,still   # the same in a browser
    node tools/touch.mjs index.html                                         # fingers, mouse and keys
    node tools/again.mjs index.html                                         # the second day
    node tools/carry.mjs index.html                                         # close the page half way, open it again
    node tools/flocktest.js --n 20                                               # what the flock promises to do
    node tools/play.mjs --html index.html --shape phone --hand good --at 5,20,60 --out shots/day   # pictures
    node tools/sit.mjs start ME --shape phone                                    # play it by hand from the terminal

Heavy jobs wait for each other, so only one runs at a time (`tools/turn.mjs`).

## The tune

*All Through the Night* (*Ar Hyd y Nos*), a Welsh melody first printed in 1784 and in the public domain.
