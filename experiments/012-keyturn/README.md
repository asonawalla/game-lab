# Keyturn

A single-player real-time tactics game on a small hex board, made for a folding phone. Matches take two to three minutes.

Hold more keys than the enemy when the clock reaches zero and your side launches a missile. Two missiles destroy a base.

## Play it

The game is `game/index.html`. It loads its code as modules, which browsers block when a page is opened straight from disk, so it needs a web address:

    python3 -m http.server 8000

Then open `http://localhost:8000/game/`. There is nothing to build.

On a phone, open it over HTTPS and add it to the Home Screen for full screen and play without a connection. Progress is kept in the browser.

## Controls

- Drag a unit to where it should go, or tap the unit and then the place.
- Tap a card to buy a unit, or drag the card to where the unit should go.
- Drag a box around several units to select them, or double tap one to select all of its kind.
- On a keyboard, Esc or P pauses.

## Where things are

| Path | What it is |
|---|---|
| `game/src/sim/` | The rules, the maps and the computer opponent. No drawing, and the same seed gives the same match |
| `game/src/view/` | The 3D board, units and effects, made by code with three.js |
| `game/src/ui/`, `game/css/` | The interface in a match and the menus |
| `game/src/meta/` | Missions, rivals, ladder and saving |
| `game/src/audio/` | Music and sounds, made by code while you play |
| `game/dev/` | Pages for looking at one part at a time |
| `docs/SPEC.md`, `docs/UI.md` | The design, and the interface brief with what it means here |
| `docs/PLAYTEST.md`, `docs/FIXES.md` | Notes for the AI playtesters and fixers. The reports they mention are not included |
| `tools/` | Simulated players, balance measurements, the test browser and the release step |

## Checks

    npm test                      # rules, opponent, saving, input and menus; needs no install
    node tools/release.mjs        # after any change under game/: updates the offline file list
    node tools/balance.mjs        # how the matches come out; prints its options
    node tools/cheese.mjs         # looks for armies that win without thinking
    node tools/characters.mjs     # does every rival still play like itself?

`tools/kt.mjs` and `tools/gallery.mjs` drive a real browser through `tools/ktd.mjs`. They need `npm install` and the browser named in that file.

## Licences

three.js is MIT (`game/vendor/three.LICENSE`). Barlow Condensed and Big Shoulders Stencil are under the SIL Open Font License (`docs/licenses/`). Names, art, music and sounds are original. Not affiliated with Command & Conquer or its owner.
