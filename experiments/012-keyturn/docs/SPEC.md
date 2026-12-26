# Keyturn: build contract

Single-player, real-time tactics on hexes, 2.5 to 5 minute matches, for iPhone Duo (web, WebGL, touch).
In the spirit of C&C Rivals but wholly original: names, art, sounds and text are ours. Never use C&C names or marks.

**The game in one line:** three keys arm a central silo; whoever holds more keys when the clock hits zero launches a missile at the other base; two hits win.

Read first: `game/src/sim/data.js` (all numbers), `game/src/sim/sim.js` (rules, commands, events), `game/src/sim/hex.js`, `game/src/sim/maps.js`, `game/src/match.js` (controller), `game/src/meta/*.js`.
Player is always side 0 (cobalt). Enemy is side 1 (vermilion).

## Hard rules
- Plain ES modules, relative imports, no build step, no CDN. three.js r180 is at `game/vendor/three.module.min.js` (import it by relative path). `three/examples` is NOT available; write what you need.
- Only touch files you own (listed in your task). If a contract is wrong, work round it and say so in your report.
- No `alert/confirm/prompt`, no `window.open`, no network. localStorage only through `meta/save.js`.
- Safari (WebKit) is the target. No Chrome-only APIs without a fallback. `requestAnimationFrame` is 60 Hz there.
- Budgets on the phone: under 160 draw calls and 150k triangles with 24 units on screen, no per-frame allocation in hot loops, no full-screen post-processing. Pool particles. Dispose what you create.
- Comments only where the code cannot say it. No dead code, no TODOs left behind.

## Screens (CSS px)
| name | size | layout class on `#app` |
|---|---|---|
| open (inner, unfolded) | 890x626, in Safari about 890x540 | `wide` (aspect > 1) |
| open-tall (inner, rotated) | 626x890 | `tall` (width >= 560, aspect <= 1) |
| closed (outer) | 466x678, in Safari as small as 382x580 | `compact` (width < 560) |
| split view | 445x626 | `compact` |
Everything must also survive 360x560 and any size in between, and changing size at any moment (folding mid-match).
Use `env(safe-area-inset-*)` on each side separately; left and right may differ. The crease runs down the middle of the open screen (x = 445): in `wide`, keep tap targets at least 12px clear of it. Two-handed grip: thumbs reach the lower corners and sides, so frequent actions live there. Tap targets at least 44px.

## Look
A Cold War launch-control room brought up to date. The interface is enamelled seafoam console panels with engraved cream labels, bakelite black, brass keys and one signal red. The battlefield is a bright, crisp, toy-like low-poly diorama lit by one warm sun with real shadows, so it reads instantly at a glance. Chunky silhouettes, few confident shapes, no realism, no neon, no purple gradients, no emoji.
Side colours: ours cobalt `#1F7BFF`, theirs vermilion `#FF4A2B`. Never rely on hue alone: our markers are round, theirs are pointed (diamond/triangle).
Tokens are in `game/css/base.css`. Fonts: `Stencil` (Big Shoulders Stencil; logo and big headings only) and `Barlow` (Barlow Condensed 500/600/700; everything else). Nothing under 12px; labels in sentence case.
Copy: short, plain, specific. No slogans.

## World space
Hex centres are `X[i], Z[i]` from `hex.js`; y is up; neighbours are 2 units apart; board spans about x -11..11, z -8..8. Ground top is y = 0. Player base is at -x, enemy at +x. In landscape the camera looks along -z (our base on the left). In portrait it looks along +x (our base at the bottom).
Ground units stand on y = 0 and fit a circle of radius 0.8. Aircraft hover at y about 1.5.

## Module contracts
### `view/models.js` + `view/portraits.js`
```js
makeUnit(type, side) -> { root: Object3D,            // faces +x at rotation.y = 0
  height,                                            // where the health bar floats above y=0
  update(dt, { moving, speed, aim, fired, stunned, t, hp }) } // aim: world yaw or null; fired: true on the frame it shoots; speed 0..1
  muzzle(out: Vector3) -> out                        // world position shots leave from
makeBase(side), makeStructure(kind, side), makeSilo(), makeKey(), makeCrate(), makeMissile(), makeCrystals(), makePod()
```
World yaw convention: `yaw = atan2(dz, dx)` in sim terms (`u.face`); set `root.rotation.y = -yaw`.
`makeBase(side)`: `{root, update(dt,{hp,t}), muzzle}`; shows damage states as hp drops. `makeStructure(kind, side)`: `{root, setProgress(0..1), update}` rises as it is built.
`makeSilo()`: `{root, update(dt,{phase, t, total, leader, t0}), missile}`; hatch opens and the missile climbs as the clock runs down. `makeKey()`: `{root, update(dt,{owner, turner, turn, jam})}`; a big floor plate with a brass key that visibly rotates as it is turned and lights in the holder's colour.
All unit parts share as few materials as possible (vertex colours); merge static parts. `portraits.js`: `renderPortraits(renderer|null, side, size) -> Promise<Map<type, dataURL>>` for every unit incl. harvester and the three structures, transparent background, 3/4 view, using the same models.

### `view/fx.js`
```js
class Fx { constructor(scene, {quality}); event(ev, ctx); update(dt, camera); clear(); }
// ctx = { unitPos(id, out)->bool, muzzle(id, out)->bool, cellPos(cell, out), basePos(side, out), shake(amount), silo }
```
Turns sim events into visuals: tracers, rockets with smoke, shells, flame, flak puffs, howitzer arcs, bombs, impacts per surface, deaths with debris and scorch, repair sparkles, all six commander abilities (incl. telegraph rings during their delay), key-turn burst, crate drop, promotion, and the launch: ignition, pillar of smoke, missile arc to the enemy base, very big impact. Shots must arrive when the sim says (`ev.time`).

### `view/view.js` (+ `view/arena.js`)
```js
class GameView {
  constructor(canvas, { quality })            // 'high'|'low'|'auto'
  setViewport({ w, h, dpr, insets:{top,right,bottom,left}, snap })  // insets = area covered by HUD; board must fit the rest
  load(sim)                                   // build arena for sim.map (theme = map.theme)
  frame(sim, dt, { events, alpha, ui })       // alpha: 0..1 between sim ticks; renders once
  project(cell) -> {x,y}; projectUnit(id) -> {x,y}|null; pick(x, y, {prefer}) -> { cell, unit }   // forgiving: fat fingers, prefers units
  preload() -> Promise; dispose(); stats() -> {calls, tris}
  finale(winner)                              // end-of-match camera move
}
```
`ui` (written by match/input, read by the view every frame):
```js
{ selection:Set<id>, preview:null|{ids, cell, target:id|'base'|null}, ability:null|{cell, radius, ok}, deploy:null|{unit, cell}, hint:null|{cells:[...]} }
```
The view draws: selection rings, health bars (pips readable at 47px hexes; ours round-capped, theirs pointed), rank chevrons, stun/overdrive/shield state, destination line + marker for selected units, target reticles, range of a single selected unit, matchup hint on enemies when something is selected (clear mark for "you beat this" / "this beats you"), key ownership, base health, hex highlights for preview/ability/deploy/hint. Board orientation flips with aspect ratio with a short camera swing unless `snap`.

### `ui/hud.js`, `ui/input.js`
```js
class Hud { constructor(root, match, { portraits, haptic }); update(dt); insets() -> {top,right,bottom,left}; relayout(); coach(null|{text, at, button, onButton}); toast(text, tone); destroy(); }
class Input { constructor(canvas, match, hud); destroy(); }
```
`coach.at`: `card:<unit>`, `cell:<id>`, `clock`, `keys`, `credits`, `harvester`, `ability`, `none`; draws attention to that thing and never blocks it.

### `ui/menus.js`
```js
class Menus { constructor(root, app); show(screen, data); hide(); get current(); }
// screens: title, campaign, briefing{op}, loadout{next}, ladder, results{...}, settings, howto, pause{match}
// app = { profile, portraits, save(), startOp(op, diff), startLadder(opp), resumeMatch(), hasSavedMatch, quitMatch(), restartMatch(), audio, applySettings() }
```

### `audio/audio.js`
```js
class GameAudio { unlock(); setVolumes({sfx, music}); event(ev, { pan }); ui(name); music({ scene, intensity, countdown, leader }); suspend(); resume(); }
```
All synthesised with WebAudio. `ui` names: tap, confirm, deny, select, order, deploy, open, close, medal, unlock, promote, tick.

### `sim/ai.js`
`aiUpdate(sim, side, params, mem)` is called every tick; acts only through `sim.issue(side, cmd)`; keeps all state in `mem` (plain JSON); uses only `sim.rand()` for chance. `params = { skill: 0..1, persona:{aggression, greed, harass, patience, air} }`.

## Tools (this machine is shared: stay light)
- `node tools/kt.mjs` prints help. It drives ONE shared headless Chrome through a daemon that is already running; it also serves the project at `http://127.0.0.1:4790/`. Never launch your own browser or server, never kill the daemon. Close your session when done.
- Rendering is software-only here, so frame rate means nothing; judge draw calls and triangles instead.
- Screenshots go in `shots/<your-area>/`; Read the PNG to look at it. Look at your work often and at the sizes above.
- Module sandboxes go in `game/dev/<area>.html` (not shipped).
- CPU-heavy node scripts: `nice -n 15`, at most 3 worker processes, about a minute per run.
- Do not run git commands. `npm test` must stay green.
