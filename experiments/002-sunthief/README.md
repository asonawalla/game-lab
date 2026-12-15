# Sunthief

[Play the game](index.html) · [Watch the 92-second film](Sunthief.mp4) · [Read the original prompt and test notes](experiment.json)

Open `index.html` directly in a browser. The game works offline and never loads the movie.

The cat runs automatically. Press **Space** to jump and **X** to dash. In the air, dash to clear wide gaps. When the wings appear, hold jump to climb and release to dive. On a touchscreen, use the left and right pads.

## Build and check

Run these commands from this folder with Node.js.

```sh
node tools/build.mjs
node tools/check.mjs
node tools/recovery.mjs
```

The build combines the files in `src/` into `index.html`. The first check plays the route with a simulated runner. The second deliberately misses each obstacle and checks the return to the last checkpoint.

## Browser replay and film

These optional tools need Chrome and `playwright-core`. The full movie export also needs FFmpeg with libx264. Run the commands from this folder. They write to the ignored `build/` directory.

```sh
npm install --no-save --no-package-lock playwright-core
node tools/release.mjs
node tools/film.mjs --preview
node tools/film.mjs
```

The replay sends timed keystrokes to the built game and saves screenshots. The film uses the game simulation with a separate camera and an offline audio mix. Preview mode produces stills and audio. The full render writes a high-quality master to `build/Sunthief.mp4`. The smaller copy in this folder keeps the master's 1728 × 972 resolution, 60 fps and stereo soundtrack.
