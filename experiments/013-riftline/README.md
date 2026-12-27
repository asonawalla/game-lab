# Riftline

[Play in the browser](https://asonawalla.github.io/game-lab/experiments/013-riftline/riftline/) or open [Riftline.html](Riftline.html) directly from disk. The browser version supports installation and offline play after the first load. The standalone file includes all assets. Each browser and site keeps its own progress.

The [game guide](riftline/README.md) covers orders, objectives and the foldable layout. You can also [watch a battle](Riftline-gameplay.mp4), read the [playtest report](riftline/PLAYTEST.md) or see [how the art and sound were made](riftline/ARTWORK.md).

## Rebuild

Run these commands from this experiment’s folder with Node.js 24.

```sh
cd riftline
npm ci
npm test
npm run build -- --standalone
```

The build writes `../Riftline.html` and a web app in `dist/`. The published web app uses the same files in [riftline/](riftline/) and shares the source assets.
