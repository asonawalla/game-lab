# Sinking Island

A two-flock strategy game for a touchscreen, sized for the iPhone Duo. `index.html` is the whole game: one file, no network, no libraries.

**Rules.** Three sheep against three rams on a 7×7 island. On your turn, move one of yours in a straight line, then sink one empty square in a straight line from where it stopped. If none of your three can move on your turn, you lose. Every turn costs one square, so a game ends within 43 turns.

## Changing it

Edit the files in `src/`, then run `node build.mjs`. It puts everything into `index.html`.

| File | What it holds |
|---|---|
| `src/engine.js` | The rules and the computer player (`Isle`) |
| `src/art.js` | Every picture, drawn by code (`Art`) |
| `src/app.js` | Touch, turns, animation, sound, saving |
| `src/style.css` | Layout for every screen size |
| `src/fonts/` | Gabarito and Londrina Solid, SIL Open Font License |

The game saves after every turn in the browser. On claude.ai it also keeps a copy in the player's own private part of the page's store, because iPhones forget what a framed page saves by itself. If the page is shared, that copy is only kept for people who may contribute or edit; for those who may only view it, the browser's copy has to do. A page left open on one device follows a game played on another; if both were played on, the one played last wins. If the store is out of reach, the game goes on without it and tries again later.

## Checking it

| Command | What it checks |
|---|---|
| `node tests/engine.test.mjs` | The rules, the cut-off count and the endings against a second, simple version of the rules, and that every level plays legally |
| `node tests/ladder.mjs 60 200 hard-expert` | How often one level beats another |
| `node tests/e2e.mjs webkit` | Whole games and every feature by touch, with each turn checked against the rules. Add part of a test's name to run only that one |
| `node tests/layout.mjs webkit` | Every state at 28 screen sizes: nothing overlaps, crowds, spills, moves about or is too small to tap |

The last two need [Playwright](https://playwright.dev) and also take `chromium`.
