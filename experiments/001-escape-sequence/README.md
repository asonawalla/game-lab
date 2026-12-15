# 001 · Escape Sequence

The prompt, model and reasoning effort are in `experiment.json`. To play, open `index.html`.

## Source

`index.html` is built from `src/` by concatenating four scripts into `src/shell.html`:

- `src/sim.js`: the game logic, with no DOM, so the bot can run it in Node. Level, physics, the deletion wave.
- `src/gfx.js`: all art, drawn by code at start-up.
- `src/audio.js`: the soundtrack and sound effects, synthesized with WebAudio.
- `src/game.js`: scenes, input (keyboard, gamepad, touch), rendering, main loop.

```sh
node tools/build.js          # writes index.html and build/debug.html
```

## Checks

```sh
node tools/bot.js --nodash --seed 3            # a bot plays the real sim start to finish
node tools/bot.js --desk --seed 5              # the same for the finale
node tools/bot.js --rec build/rec.txt          # save a run; rebuild to bake it into build/debug.html
node tools/shot.js finale "t=rec&ff=88"        # replay it in headless Chromium, screenshot at 88 s
node tools/touchtest.js                        # real multi-touch input at four screen shapes
```

The browser checks need a Chromium: set `CHROME=/path/to/chrome`, or they look for a Playwright download and then an installed Chrome. They run muted. Query-string hooks for jumping to a scene are listed at the bottom of `src/game.js`.
