# WHEELS STOP: design and architecture

A sim-cade Space Shuttle landing game for desktop browsers and, since section 10, for phones that are held in two hands. You are the commander of a 100-ton glider with
no engines. You get one approach. "Wheels stop" is the last call of every shuttle flight.

Read this whole file, `src/shared/state.js` (the contract) and `docs/research/*.md` before writing code.

## 1. What the player feels

1. **Dive at the ground.** 20 degrees nose down at 300 kt, the runway standing up in the window like a wall.
2. **Pull.** At 2,000 ft you flare, and 20 seconds of trading speed for flatness begins.
3. **Hold it off.** 1.5 degrees, speed draining 5 kt/s, gear down at 300 ft, looking for 2 ft/s at 200 kt.
4. **Ride it out.** Nose down gently, chute, brakes, silence. "Wheels stop."
5. **One more.** The points say exactly what you did, one line says what to do better; restart is one key and under a second.

Everything the player reads is plain and literal: no persona, no jokes, no quips (`docs/INTERFACE.md`). The voices on the radio are the pilot's and Houston's, with the real calls.
A crash is never gory or a disaster scene: the picture *holds* and turns into a drawing, a title says what happened, one line says how to do
it better, and you go again. No jokes about real accidents, and the two loss-of-crew flights are not referenced. No NASA insignia (meatball, worm)
and no claim of affiliation; "United States", the flag and orbiter names are fine. Settings, Missions says that it is an unofficial tribute.

**Session shape.** Short final (10,000 ft to stop) takes about 2 minutes, a flare drill 40 s, a HAC mission 4-5 min, the
full Mach 2.5 run 7-8 min. Most replays are of the short ones.

**Reasons to come back:** a daily mission (date-seeded, same for everyone), three stars per mission, missions that open with stars or flights,
the ghost of your best landing, goals, a drawing of all touchdowns, replays with TV cameras, random failures.

## 2. Ground rules for every module

- Plain ES modules, no TypeScript, no framework. Only runtime dependency: `three` 0.187 (`import * as THREE from 'three'`).
  WebGLRenderer path only (no WebGPU, no TSL). esbuild bundles to ONE self-contained `dist/index.html` that works from
  `file://`, any static host, and a sandboxed iframe. So: no fetch of assets, no external requests, no workers from URLs,
  no `alert/confirm/prompt`, `localStorage` always in try/catch (may throw), audio/pointer-lock/fullscreen only from a click/key.
- Everything visual is procedural or drawn in code. No downloaded textures or models.
- **Module ownership**: only edit files you own (section 8). If you need a change elsewhere, note it in your final report.
- Sim code (`src/sim`, `src/world/ground.js`, `src/world/sites.js`) is pure: no DOM, no three, no Date, no Math.random. Runs in node.
- **No per-frame allocation** in anything called each frame: preallocate vectors, reuse arrays, no closures/array spreads/`forEach`
  with fresh lambdas/template strings unless the displayed value changed.
- Every `create*` that makes GPU or DOM resources returns `dispose()`, and switching sites 20 times must not leak.
- Comments explain why, not what. Keep code readable: someone will tune it.
- Constants that shape feel live in one exported object at the top of their module.
- Verify your own work by running it: node tests for pure code; for visual code a page under `dev/` plus screenshots that you
  actually look at (Read the PNG) and iterate on until good. "It compiles" is not done.
- Commands you run should finish quickly (about a minute). Run independent slow checks in parallel, but at most 3 heavy processes at a time:
  the machine has 8 cores, no GPU, and other agents share it. Kill only processes you started. Pick your own ports (section 9).
- Do not git commit; the lead does it.

## 3. Coordinates and time

World frame = three.js frame, see `state.js`: origin at the landing threshold, +x right, +y up, -z down the runway. Sim, terrain,
renderer, HUD and replay all use it; nothing converts axes. Real geography is given in metres east/north of the runway midpoint and
converted with `geoToWorld(site, runway, east, north)`.

Sim steps at a fixed `DT = 1/120 s`. The game loop accumulates real time (clamped to 0.1 s per frame), steps, and interpolates
position and attitude for rendering. Same mission + seed + control stream = bit-identical run (used by tests, daily challenge, replays).

## 4. Flight model (src/sim)

A 6-DOF *feel* with a point-mass force model and rate-command attitude dynamics, because the real orbiter was flown through
a digital flight control system that made it rate-command/attitude-hold anyway.

**Vehicle.** m = 93,000 kg nominal (mission can set 82-108 t), S = 249.9 m2, span 23.8 m, length 37 m, main track 6.9 m, wheelbase 20.7 m.
Tail scrape pitch ~15 deg on the gear.

**Forces** (air-relative velocity, wind included): L = q S CL, D = q S CD, plus side force from beta.
Starting numbers, tune to the targets below: subsonic CL = 0.06 + 0.046*alpha_deg (soft break from 15 deg), CD = 0.050 + 0.236*CL^2,
speedbrake +0.045 at full, gear +0.020, chute = large; ground effect raises CL ~12% and cuts induced drag as height < 1 span;
transonic drag rise peaking near M 1.1 at about 2.2x, easing to ~1.7x by M 2.5, CL slope falling with Mach. ISA atmosphere to 30 km.
Sanity targets: L/D max about 4.5; 20 deg glide at 300 KEAS needs ~50% speedbrake; clean 20 deg glide settles near 350 KEAS, full speedbrake
near 265; alpha about 4 deg on the OGS and 9-11 deg at 195 KEAS touchdown; about 5-6 kt/s bleed in the float with gear down.

**Attitude.** Stick commands body rates with response lag (pitch up to ~4 deg/s, roll up to ~14 deg/s; time constants ~0.35-0.5 s; authority fades with
low qbar). Stick released = attitude hold with bank-hold and automatic turn coordination and pitch compensation in turns.
Bank within 2 deg of level with stick neutral settles to wings level. Elevon lift loss: nose-up command first *dumps* a little lift for ~0.4 s
(real, and the reason pilots over-controlled it), subtle but present. Soft alpha limit ~17 deg, soft Nz limit 2.5 g. Low speed: controls get mushy and sink builds;
no departure/spin. It must always be recoverable or resolve into a clear ending within a bounded time.

**Wind.** Steady wind by altitude (log/power shear), plus Dryden-like filtered gusts from the seeded RNG, thermals optional.

**Guidance** (`guidance.js`). Closed-form reference path, evaluated continuously:
- OGS: line at `ogsAngle` (20 deg, 18 heavy) to an aim point 2,286 m (7,500 ft) short of the threshold. 300 KEAS.
- Preflare: circular pull-up tangent to OGS and IGS, starting ~2,000 ft (about 1.2-1.3 g).
- IGS: 1.5 deg line meeting the runway about 300 m past the threshold (threshold crossing about 26 ft).
- Final flare: exponential to about 0.6-0.9 m/s sink, touchdown target 760 m (2,500 ft) past the threshold at 195-200 KEAS.
- HAC: circle/spiral radius about 5.5 km (min ~4.3 km at the end), rollout onto final around 7 nm from the threshold and 12-14,000 ft;
  altitude reference is a smooth function of range-to-go back to ~83,000 ft at ~60 nm, M 2.5 (TAEM interface).
`gammaCmd/trackCmd` = reference path direction plus bounded proportional correction toward it, led by the vehicle response so that a player who simply
keeps the velocity vector on the diamond flies a good approach. The diamond must move smoothly, never jump at phase changes.
`flareCue` leads preflare. `energy` normalises height+speed error. Auto speedbrake: energy control above 3,000 ft, then a "smart" setting frozen, retracts/adjusts at 500 ft, full open after touchdown.
**Autopilot** flies `gammaCmd/bankCmd` through the *same* rate-command controls as the player (no cheating the physics). Used for tests, for the way on the map, and by whoever lets the computer land.

**Ground.** Main gear and nose gear as spring-dampers with strut compression; lift remains, so a fast or firm arrival bounces or balloons. After main contact the
nose is held up by elevon authority that fades with speed; target derotation at 185 KEAS at about 1.5-2 deg/s; if held off too long it falls through (nose slapdown, penalised,
gear damage if extreme). Rolling friction, brakes (fade/energy; hard braking above ~140 kt risks blowing tyres), steering by nose wheel + rudder,
crosswind weathervaning. Surfaces from `ground.js`: runway, overrun, shoulder, grass, lakebed (forgiving, long rollout), sand, water, trees.
Chute (if fitted; vehicles before 1992 had none): available after main touchdown, deploy 230-60 kt; reefed ~3 s then full; jettisoned automatically below 60 kt; crosswind pulls the tail.

**Endings.** Stop on runway/overrun = `landed`; stop anywhere survivable = `excursion`; else `crash` with a reason code:
`TERRAIN, WATER, TREES, GEAR_UP, HARD_LANDING (sink > ~4.3 m/s adjusted by weight), GEAR_COLLAPSE, WING_STRIKE, TAIL_STRIKE (severe), NOSE_COLLAPSE, OVERSTRESS (Nz > 3.5 sustained), OVERSPEED, OUT_OF_BOUNDS, STRUCTURE (hit a building)`.
Every run terminates: bounded flight time, no infinite glides, NaN guards that end the run cleanly.

**Assist levels** (option `assist`): `cadet` (light pull toward the diamond when the stick is near neutral, softer limits x1.35, auto speedbrake, auto gear at 250 ft if forgotten, automatic chute/brakes),
`pilot` (default: auto speedbrake, no steering help), `commander` (manual speedbrake, tighter limits x0.85, score x1.07 shrinking to x1 near the top).

**API** (`src/sim/sim.js`)
```js
new Sim(mission, { seed, assist, ground })     // ground = createGround(site, runway); defaults to it
sim.step(controls)                             // one DT
sim.state, sim.record, sim.over                // over: true ~2 s after STOPPED, at once on CRASHED
sim.drainEvents(fn)                            // fn({type,t,data}) then clears
sim.interp(alpha, out)                         // writes pos/quat blended prev->current plus copied scalars into another state
```

## 5. Look

Sunlit, clean, slightly romantic: real places in real light, a stylised high-end poster more than a photo. Humid Florida mornings, hard Mojave noon, pink gypsum dusk, xenon-lit night runways.
Strong aerial perspective is what sells a 20 degree dive from 40,000 ft.

Renderer: one `WebGLRenderer` (antialias on, ACES or AgX tone mapping, sRGB out). **No post-processing chain and no shadow maps for the world.** Bloom look comes from additive glow sprites.
Passes per frame: (1) world, (2) cockpit interior with cleared depth when in the cockpit view, (3) HUD strokes. Camera near plane >= 2 m in the world pass, far ~200 km.
Coplanar things (runway on terrain) are solved by draw order/polygon offset, never by luck.

**Budgets (High preset, 1080p):** <= 120 draw calls, <= 350k triangles, <= 60 MB GPU textures, main-thread frame cost <= 4 ms on a mid laptop, zero steady-state GC churn, load to menu <= 3 s,
<= 3 MB total HTML including voice. Presets low/medium/high/ultra change: pixel ratio cap, tree/building density, cloud count, water/terrain detail octaves, orbiter LOD.
Dynamic resolution holds 60 fps (or the display rate) by scaling pixel ratio 0.6x-1x of cap.

**Lighting environment**: `computeEnv(mission, site)` in `src/world/env.js` returns plain data (sunDir, sunColor, ambient sky/ground colours, fog colours and density, exposure, night 0..1, cloud params, stars).
Everything lit reads that one object. Aerial perspective is a shared GLSL chunk (`src/world/atmosphere.js`: `applyAtmosphere(material)`) so terrain, trees, buildings, orbiter and clouds fade into the same sky.

## 6. The interface

`docs/INTERFACE.md` is the law for everything the player reads or touches outside the flying itself: the rules, the look, the words, the screens and the contracts between the modules. The drawings are in `docs/design/`.
In short: the menu is the place of the chosen mission seen from above, with the way that will be flown as an orange line on it; everything else is a solid panel beside it or over it; one orange button per view; plain words, one for each thing.
The code says orbiter, boards, HAC, medal and HUD where the player reads shuttle, speedbrake, the turn, star and display. `tests/words.test.mjs` and `tools/rules.mjs` see to it that none of them gets out.
HUD green belongs only to the HUD, and the copied cockpit keeps its capitals and its glow. The cue cards that are painted in the 3D cockpit are props and stay.

## 7. Controls (defaults; rebinding optional)

| Action | Keyboard | Gamepad |
|---|---|---|
| Pitch / roll | Down/S = nose up, Up/W = nose down, Left/A, Right/D (invert option) | left stick (pull = nose up) |
| Rudder | Z / X  (or , / .) | right stick X / bumpers |
| Speedbrake less / more, auto | Q / E, F | LT / RT, Y |
| Gear | G | A |
| Chute | Space (after touchdown) | X |
| Wheel brakes | B (hold) | RT on the ground / B |
| View | C switches between cockpit and chase; 1 cockpit, 2 chase, 3 tower, 4 flyby | D-pad |
| HUD declutter | H | |
| Pause | Esc or P | Start |
| Restart | R | Back (hold) |
| Mute | M | |
Mouse-stick is an option (mouse offset from centre = stick deflection, on-screen indicator). Keyboard input is shaped (ramps in and out) so taps make small corrections.

## 8. File ownership and interfaces

| Owner | Files |
|---|---|
| lead | `src/shared/*`, `docs/DESIGN.md`, `tools/*`, `package.json` |
| SIM | `src/sim/*` except scoring, `tests/sim*.test.mjs` |
| WORLD | `src/world/*`, `dev/world.html` |
| ORBITER | `src/render/orbiter*.js`, `src/render/cockpit*.js`, `src/render/effects.js`, `dev/orbiter.html` |
| HUD | `src/hud/*`, `dev/hud.html` |
| AUDIO | `src/audio/*`, `tools/voice/*`, `dev/audio.html` |
| CONTENT | `src/game/missions.js`, `src/game/scoring.js`, `src/game/progress.js`, `src/game/goals.js`, `src/game/coach.js`, `src/game/conditions.js`, `src/game/daily.js`, `tests/content*.test.mjs`, `tests/words.test.mjs` |
| UI | `src/ui/*`, `index.html`, `dev/ui.html`, `tools/screens.mjs`, `tools/rules.mjs`, `tools/plates.mjs` |
| MAP | `src/game/route.js`, `mapview.js`, `menumap.js`, `legible.js`, `restview.js`, `portrait.js`, `tests/portrait.test.mjs`, `src/data/routes.js`, `tools/routes.mjs`, `dev/map.html`, `tests/map*.mjs` |
| CORE | `src/main.js`, `src/game/app.js`, `say.js`, `loop.js`, `cameras.js`, `replay.js`, `input.js`, `debug.js`, `quality.js` |

```js
// world/sites.js  (pure)
SITES = { ksc, edw, wsh }           // {id,name,short,lat,lon,elevation,runways:{id:{id,headingTrue(rad),length,width,overrun,surface,threshold:{e,n}...}},features...}
geoToWorld(site, runway, e, n, out) // -> {x,z}
// world/ground.js (pure)
SURFACE = {RUNWAY:'runway',OVERRUN:'overrun',SHOULDER:'shoulder',GRASS:'grass',LAKEBED:'lakebed',SAND:'sand',WATER:'water',TREES:'trees'}
createGround(siteId, runwayId) -> { heightAt(x,z), surfaceAt(x,z), hitsStructure(x,y,z,radius) -> null|name, site, runway }
   // flat (y=0) for at least 8 km around the runway; same function drives the terrain mesh
// world/env.js
computeEnv(mission, site, runway) -> env
// world/clouds.js: clouds.keepOff(m): none nearer to the camera than this. The map looks at what lies under them
// world/world.js
createWorld({siteId, runwayId, env, quality, renderer}) -> { group, env, update(camera, viewState, dt, t), setMarks([{x,z}] newest first), setQuality(q), dispose() }
   // terrain, water, runway, markings, lights, buildings, trees, sky, sun, stars, clouds, birds, ambient props
// world/atmosphere.js
applyAtmosphere(material), setAtmosphere(env)   // shared uniforms

// render/orbiter.js
createOrbiter({name, quality, chute}) -> { group, eye:Object3D, update(viewState, dt, t, env), setGhost(bool), setLod(n), dispose() }
   // group origin = state.pos reference point. Animates surfaces, split rudder, gear, struts, wheels, chute, nav glints. Orbiter blob/projected shadow included.
// render/cockpit.js
createCockpit({quality}) -> { scene, depthScene, camera, update(viewState, env, dt, t), dispose() }
   // window frames, glareshield, combiner glass, glowing instruments; rendered as own pass
   // depthScene: drawn before the world, depth only, so that a GPU with early depth rejection need not shade what is behind the flight deck (?mask=0 or stage.mask = false: without)
// render/effects.js
createEffects({quality}) -> { group, update(viewState, dt, t, camera, env), onEvent(ev, viewState), reset(), dispose() }
   // tyre smoke, lakebed dust, wingtip vapour, transonic condensation flash, brake glow, APU puff, water spray, sparks for gear-up

// hud/hud.js
createHud() -> { scene, camera, resize(w,h,dpr), update(viewState, worldCamera, opts, dt), dispose() }
   // opts {mode:'cockpit'|'chase'|'off', declutter:0..2, map:bool, night:0..1, brightness}. All strokes in <= 2 draw calls.

// audio/audio.js
createAudio() -> { unlock(), update(viewState, camMode, dt, {paused}), onEvent(ev, viewState), say(lineId) -> taken, ui(name), setVolumes({master,sfx,voice,music}), setMuted(b), startRun(mission), endRun(record), onCaption(fn), dispose() }

// game/missions.js
MISSIONS = [ {id, group, title, note, minutes, orbiter, site, runway, massKg, chute, start:{preset,...}, far:{turn, long}, ogsDeg, wind:{kt,fromDeg,shear,gust}, turbulence, timeOfDay (local solar h), dayOfYear, clouds:{cover,baseM,topM}, visibilityM, failures:[], medals:{bronze,silver,gold}, unlock:{credit}} ]
   // start.preset: 'flare' | 'final' | 'prefinal' | 'hac' | 'taem' with optional {altM, eas, dAltM, dX, dEas, hacSide, hacTurnDeg}
// game/conditions.js: windFor, crosswindKt, headwindKt, solarHours, sunElevationDeg, isNight
// game/scoring.js
scoreRun(record, mission, assist, {auto}) -> { total 0..1000, stars 0..3, medal, cap, why, items:[{id,label,value,points,max,note,kind}], goals:[ids], counts, facts }
   // why: one line when a landing earns no stars. medal is the name of the stars in the saves
// game/progress.js
createProgress(storage) -> { data, settings, recordRun(...) -> news, isUnlocked(id), lock(id), nextMission(), best(id), bestDaily(date), history(id), allTouchdowns(), goals(), sync() -> changed, save() ... } // versioned, corruption-proof
// game/coach.js
hintsFor(id, {novice, assist, chute, learning, massKg, hands}), landingAdvice(card) -> string, crashAdvice(card, mission, {device, ...}) -> {title, tip}
// game/route.js, mapview.js, menumap.js: the way on the map, the camera that looks at it, and when it is drawn. See INTERFACE.md, section 5
// game/restview.js, legible.js, portrait.js: the picture behind the page of a landing or a crash, likewise
// game/quality.js
new AutoPreset(gpuName, guess) -> { preset, ran(governor), next({climb}) -> changed }     // the preset behind "Auto". What it learns is kept in localStorage 'wheels-stop.gpu'
// ui/ui.js: createUI(root, actions), described at its head and in INTERFACE.md, section 5
// game/debug.js: window.__ws, see section 9
```

## 9. Dev and test tooling

- `node tools/serve.mjs [port]` static dev server for the project (default 5173). The game and the `dev/*.html` pages load their modules as they are, from `/src/...`.
- `node tools/build.mjs` writes `dist/index.html`.
- `node tools/routes.mjs` flies every mission with the computer and writes the ways for the map (`src/data/routes.js`). Run it again after any change to a mission, to the flight model or to the autopilot: `tests/map.test.mjs` notices when they are old.
- `dev/ui.html?screen=landing&shape=hand` shows any page of the interface in any shape, without the game behind it. `node tools/screens.mjs` photographs them, `node tools/rules.mjs` measures them against the rules (sizes, edges, folds, overlaps, words); both take names of pages, `--shape`, `--size` and `--inset`.
- `dev/map.html` shows the map of every mission with the real picture.
- `node tools/play.mjs` drives a real headless Chrome (SwiftShader) as a turn-based player; see its header. Each agent uses its own `--name` and nothing collides.
- `window.__ws` (always present, harmless): `{app, state, record, manual(bool), advance(seconds, {hz=60}), start(missionId, opts), press(key)...}`. In manual mode the clock only moves through `advance`,
  which runs the real frame function at a virtual 60 Hz and renders only the last frame, so a slow software renderer can still "play" at full fidelity.
- Rendering in CI is software: judge GPU cost by `renderer.info` (calls, triangles, textures), shader complexity, overdraw and pixel ratio, not fps. Measure CPU cost with `performance.now()` around the non-GL part of the frame.

## 10. In the hand: phones, and the iPhone Duo above all

The player this is for has an iPhone Duo: a phone that opens like a book. Closed 5.4", open 7.6", both OLED at 430-460 ppi and up to 120 Hz, A20 Pro. The game must be a joy there:
thumbs instead of keys, every fold state, nothing cramped, nothing that says "desktop". **The desktop game stays exactly as it is**: everything here is behind `hands` (app), `layout.mode !== 'desk'` (UI, HUD) or
`#ui[data-layout=wide|deck]` (CSS). `npm test` stays green, and a desktop screenshot before and after is the same picture.

**Screens** (CSS px in Safari 27.1; smaller number with toolbars, larger without). Test at the smaller ones, and one step lower, because the artifact host takes a bar as well.

| State | Size | Mode |
|---|---|---|
| open, landscape | 951 x 585 / 620 | wide: the showpiece |
| open, portrait | 669 x 867 / 902 | deck: the crease runs across at 392 / 427 |
| closed, portrait | 382 x 580 / 618 | deck, `small` |
| closed, landscape | 594 x 368 / 406 | wide, `small`: the tightest one |
| open, two windows side by side | 385 x 571 / 609 | deck, `small` |

Device pixel ratio is probably 3. Safe-area insets are not documented, so nothing may depend on them being there or not. Viewport segments and device posture exist only behind Safari flags: use them when present, never need them.
Ordinary phones and tablets get the same two modes.

**Geometry** is `src/shared/layout.js` (lead; pure; `tests/layout.test.mjs`): `computeLayout({w,h,touch,insets,crease,lefty}, out)` gives `mode, small, unit, view, panel, field, stick {zone,x,y,r}, action {x,y,r}, lever, auto, map, caption, chips, corners {x,y,size,gap}` in CSS px (`auto`: the light of the speedbrake, with the lever).
Everybody draws where it says, so that picture, symbol and finger agree. If a number in it is wrong for you, change it there **together with its test** and say so in your report (HANDS and HUD may edit it; keep each other's cases green).

- **wide**: the whole window is the view. Stick bottom right, big button and lever bottom left, small buttons top left, map top right, symbols between the hands, radio captions bottom centre.
- **deck**: the world fills the part above the crease, the flight deck the part below. A half folded phone on a table is then a small cockpit: window upright, controls flat. `stage.setHands(layout, held, foot)` confines world and cockpit to `layout.view`
  and paints the rest in the clear colour; the HUD draws on the whole canvas, so the map hangs on the deck.
- The cockpit has another seat for each shape: `LAYOUT.room` in `src/render/cockpit-layout.js` says how wide and high the combiner is there, and which paper stays in the drawer (no cue cards in the deck, no landing card under the lever in wide); Gus moves out of the way of the numbers. Picture and depth mask share one buffer,
  written again only when the seat changes. In the deck the symbols stand on that glass: tapes, boxes and the last row inside its edges, only pointers reach out, and the horizon ends before Gus. In the closed phone it goes away as soon as only a dash would be left of it beside the digits, and while she rolls the strip of the runway is on the screen in the deck alone. Between two thumbs the numbers of the tapes and the wind stand on the glass as well. `tests/hud.test.mjs` measures it. The three screens are a strip at the crease there and are painted every 1/4 s, the ball in every frame.
- Outside she is always whole: a window held upright gets a wider lens (`CAM.tall` in `src/game/cameras.js`). After a landing and after a crash `src/game/restview.js` works out one view for every window: twelve points of her hull fill the part that the page leaves free, seen from the side the light falls on,
  with nothing in the way. `src/game/portrait.js` draws it, measures it behind the words, takes the next best view where they cannot be read, and draws nothing more until something changes. Woods and buildings are known to `ground`, single trees come from `world.props.flora.near(x, z, r)`.
- Thumbs get their layout only while there is something to fly (`seat()` in app.js: flying, paused, just landed). From the moment the camera leaves the cockpit after wheels stop, in a freeze and in replays she has the whole window.
- Fold, unfold, turn: `measure()` in app.js computes everything again and holds the sim with a pause (no word about why: the hand has just done it). A toolbar that comes or goes is not a new shape.

**Modules that came with the phone**, and what the others got for it

| File | What it is |
|---|---|
| `src/shared/layout.js` | where everything stands on the glass (above) |
| `src/game/phone.js` | what a phone asks of the page: sizes that come in a burst while it is folded, safe areas, the wake lock, `handheld` |
| `src/game/thumbs.js` | words for thumbs: what stands for `<up>`, `<down>`, `<gear>` and so on in the lines of coach.js. Those for keys, mouse and gamepad are in coach.js |
| `src/ui/thumbs.js` | what fingers mean: `ThumbStick`, `Lever`, `BigButton`, `Thumbs`; px in, `input.touch` out; pure |
| `src/ui/touch.js`, `panel.js`, `touch.css` | the hardware that moves, and the painted flight deck behind it |
| `src/ui/shape.js` | which of the shapes `desk`, `open`, `hand`, `book`, `low` a layout is (`data-shape`): the pages are laid out by it, in ui.css |
| `src/ui/taps.js` | a tap on a page while another finger is or was on the glass with it: the browser makes no click of it, so `ui.js` presses the button itself; pure |
| `src/hud/deck.js` | the screen in the flight deck: map, then glideslope, then runway; a pointer that stands at the end of its scale gets a number, feet and L or R |

```js
stage.setHands(layout|null, held, foot)  // null: she has the whole window. held: it is a phone all the same (a replay). foot: px that the phone keeps free at its lower edge
stage.sight -> px, stage.sunk -> px|-1   // height of the picture; how far the deck has gone down after wheels stop, -1 when it does not move
hud.setLayout(layout|null, held, foot)
ui.setLayout(layout)                     // makes the screen and its panel anew when the shape has changed
touch.setLayout(layout), touch.show(on, sunk), touch.release()
audio.setSmall(bool)                     // the mix for a small loudspeaker
rig.eye                                  // SteadyCamera: where the shot 'rest' stands. Whoever puts it there steps it (portrait.js)
stage.rehearse(s), stage.gauge(boxes, light)   // the picture made ready with all lamps up; and drawn small and read back once, only to be measured behind some boxes of the window
```

**The controls** (`src/ui/touch.js`, `src/ui/touch.css`). They look like orbiter hardware, not like a mobile game: grey flight-deck paint, engraved white legends, square push-button indicators that light up, a lever in a slot, a real stick grip or its boot seen from above. In wide they are the same things, translucent, so
that the world shows through. They must be readable in Florida noon and in a xenon-lit night.

| Control | What it does |
|---|---|
| Stick | A finger may land anywhere in `stick.zone`; where it lands is neutral (the knob comes to it). Down = nose up, like every stick here; `invertStick` applies. Neutral stays there for as long as the finger is down: a thumb that goes back to where it landed has let go. Full deflection after `stick.r` px; a finger that goes further stretches the scale along (until it is home again), so that turning back answers at once. Small dead zone; behind it the curve that the sim lays over every stick (`FEEL.linear`) is taken out again, so half the way is half the rate. Letting go = neutral at once = she holds her attitude; only a finger that leaves the glass over its edge in the middle of a pull keeps it for up to 0.3 s. On the ground the same stick steers, without that curve. |
| Speedbrake lever | Shows where the boards are and who has them. Dragging it (relative to where it is, not where the finger lands) takes them over (`input.touch.sb`), its AUTO light gives them back (`act('sbAuto')`). It is still a lever after the wheels touch: whoever holds the boards may put them away again. |
| Big button | One thing at a time: GEAR (`act('gear')`; unlit until it makes sense, lit when the prompt asks, green when down and locked; above 1,500 ft the first press only says TOO EARLY, TAP AGAIN, and a second one within 2 s is meant) → after the wheels touch CHUTE where one is fitted (`act('chute')`) → BRAKE, held (`input.touch.brake`). It is due with the nose down below 142 kt: before that it is dim, says 140 KT, and whoever holds it already has an easy pedal (0.4, which costs no tyre) that becomes a full one by itself; green is only the full one. No chute: straight to BRAKE. It must never turn into something else under a finger that is on its way down. |
| Small buttons | Pause, view (C), and the clock (T) only while `info.canSkip`. |
| Look around | A finger that drags on the picture outside every control looks around (`input.look`); letting go brings the head back. |

Prompts (`prompts.js`) do not appear as key caps here: gear, chute and brake light the big button; pull, ease off, nose down, steer light an arrow at the stick with the word beside it. "Ease off" is only for a thumb that pulls: 0.4 s after it has let go the word is "Nose down". Two and more fingers work at once, always.
Several on one thing: the one that came first has it. On the stick a second contact is mostly a knuckle or the other hand that only rests, so there one that moves in earnest (out of the dead zone, and twice as far from where it landed as the one that has the stick) takes over, from where it landed; but a pull of more than a quarter of the travel (`THUMB.rests`) is never taken away. When the one that flies lifts, the next one begins in the middle, where it is then.
Fingers that vanish: a finger that is lost (`lostpointercapture`, page hidden, a screen up) lets go of everything. One that the system takes away in flight (`pointercancel` on stick, lever or a held brake) holds the sim as well: nobody has her then. A toolbar that comes or goes takes nothing out of the hand. A finger that rests in `stick.zone` when the flight begins or goes on has the stick from there, neutral where it is (of several, the one that moves); on a button it has pressed nothing.
The thumb of glass (`teach()` in flight.js, until `seen.thumb`) shows what nobody guesses: a pull, with the sign "Nose up", at the start of "Practice the touchdown"; a pull, without it, in any flight while "Pull" is asked and none comes; the lever, in the mission about speed control. Learnt is a real pull (over a quarter of the stick for 0.2 s), never a touch.
On the deck every control has a painted plate (`plates()` in panel.js, sizes in `LAYOUT.plate`) and sits in the middle of it. The paint follows the light: `--night` from the UI, `--low` from `info.low` (a sun below 18 degrees).
Targets are at least 44 px. Nothing is on the crease, nothing within 18 px of the left and right edge (the browser's swipe), nothing on the home indicator.
Not on the glass but in the pause: start again, let the computer land, settings.

**Words.** `device` is now `'keys' | 'mouse' | 'pad' | 'touch'`. No text may name a key while thumbs fly. "Tap", never "click" or "press Enter". Caps (`key()`) disappear on touch.
At a desk the key prompts say what to press, and the coach never says it again (INTERFACE.md, In flight). In the hand the prompts are only lights, so the words are his: he has other lists there (`hintsFor(id, { hands })` and
`HAND_CORRECTIONS` in coach.js; `hands` of the session, and he sees the stick): "Ease off" only while somebody pulls, then what to do next; nobody is sent after a diamond that a failure has moved; in the big turn one steady order,
never two banks against each other within five seconds; "the flight path", because its symbol is round or square by turns.

**Pages.** INTERFACE.md, sections 2 and 4, has the sizes and the places per shape. On `hand`, `book` and `low` a panel is the whole screen; scrolling with the finger inside it, no sideways overflow, the main button always in reach at the bottom and never under a toolbar.
`100dvh` and `--sat/--sar/--sab/--sal` (safe area), nothing that is only told by hovering and has to be known, no pinch or double-tap zoom, no text selection or callout on controls.

**iOS Safari.** WebGL2, one canvas. Sound starts with the first tap and comes back after a call or a locked screen (AudioContext state `interrupted`). The ringer switch silences the page, which is right for a game. No vibration, no pointer lock, no fullscreen: never offer them. Keep the screen awake while flying if `navigator.wakeLock` is there.
Safari throws away what a tab has saved after seven days of use without a visit: `recordsExpire()` in phone.js knows such a tab, the map says it to the player once, and the browser is asked once to keep the records after the first landing.
Everything new is feature-detected and in try/catch: in the artifact the game runs in a sandboxed frame of another origin. Memory is tight: no second drawing buffer, textures within the budget of section 5.

**Quality.** 951 x 585 at ratio 2 is 2.2 million pixels, less than a laptop. Phones need a finer ratio than monitors: up to 2 on High. The governor does the rest; heat makes phones slower after some minutes, so it must work without a visible jump.
A phone in the hand is never asked for more than it needs: 60 pictures a second on a screen that shows 120 (`Halver` in loop.js, by counting callbacks, not by timing them), and none at all behind the map, a landing or a crash once the picture stands still.

**Ownership for this part**

| Owner | Files |
|---|---|
| CORE | `src/game/app.js`, `phone.js`, `input.js`, `debug.js`, `session.js`, `index.html`, `src/main.js`, `tests/core*.mjs` |
| HANDS | `src/ui/touch.js`, `thumbs.js`, `panel.js`, `src/ui/touch.css`, `src/ui/flight.js`, `src/ui/prompts.js`, `dev/touch.html`, `tests/touch.test.mjs`, thumb pilots |
| VIEW | `src/hud/*`, `src/game/stage.js`, `quality.js`, `cameras.js`, `src/render/cockpit*.js`, `src/render/effects*.js`, their tests |
| PAGES | everything else in `src/ui`, `tests/ui*.mjs`, `tools/screens.mjs`, `tools/rules.mjs` |
| WORDS | `src/game/coach.js`, `goals.js`, `say.js`, `thumbs.js`, `missions.js`, `progress.js`, `scoring.js`, `daily.js`, `src/audio/*`, `README.md`, their tests |

**Trying it.** `node tools/play.mjs --name you start --size 951x585 --touch --url "?q=low&mission=sts-26"`, then `tap`, `drag`, `touch <finger> down|move|up <x,y>`; `size 669x867` turns it, `--inset 0,34,21,34` pretends a safe area, `--dpr 2` shows real sharpness (slow). `?touch=1` in any browser. `__ws.app.layout` is the layout in force.

## 11. How far out: three starts for every mission

The player's words: "it's just the final approach, I want the option to fly the much longer approach as well". Every mission outside the drills can be begun at three places. Whoever may fly it may choose, and the daily mission and some others are open from the first day:

| id | label | on the clocks | time |
|---|---|---|---|
| `final` | Final approach | 10,000 ft, in the dive | 2 min |
| `turn` | From the turn | about Mach 1, 30,000 to 45,000 ft, as the turn is long | 4 min |
| `long` | Full approach | Mach 2.5, 83,000 ft, 60 nm | 7 min |

**One mission, whatever the start.** Each has a start of its own (`startOf`). Farther out than that is the same mission: same id, runway, air, weight, trouble, stars, records, day (`from: 'turn' | 'long'`, `fullMission()` leads back). Nearer is practice (`practiceOf`): it earns no stars, and its plate on the map says so. The same pilot scores the same from every start, so nothing in the scoring depends on it.
**What a full approach earns on top**: three goals (one, one at each place, every mission; `best(id).long` keeps the count), and it counts as two flights towards the next mission (`progress.tries`).
**The wish** `settings.from` = `'own' | 'turn' | 'long'` means "at least this far out" for all missions. It is set by choosing a start on the map (`ctx.begin` in ui.js), and never turns a flight into practice. A nearer start holds for that one flight only.

```
// game/missions.js
STARTS = [{id, preset, label, note, minutes}]
startOf(m) -> 'final' | 'turn' | 'long' | null
startsFor(m) -> [{...STARTS entry, minutes, own, counts}]      // [] for drills and free flight
flownFrom(m, id) -> mission      // from any version of it; the mission itself for its own start
asWished(m, settings.from) -> mission
slotOf(m) -> string              // key of ghosts and of this sitting's tries: one per mission and start
mission.far = {turn: {...start options}, long: {...}}
outThere(site, spareNm, ogsDeg)  // start options for Mach 2.5 at 83,000 ft with so many miles of glide in hand (minus: short); above +5 or so the map asks for an S-turn
```

**Where it is offered:** on the map, a plate at each start; in free flight, the row "Start". Restart in a pause or after a landing begins at the same start again, and whatever throws away more than a minute of flight asks once, whether by finger, by key or on a gamepad (`precious()`).

**The seven minutes.** Every mission has its own way in (`far.long`: side and angle of the turn, energy in hand, off to one side), and the Daily rolls one from dice of its own, so its flight from its own start did not change. What breaks at a height breaks there from every start (`heightOf(m.start)` in sim.js). On the way something happens every quarter of a minute or so:

| | who | where |
|---|---|---|
| the coach of the long way: square and diamond, patience, the energy bar, the clock, the speedbrake, Mach 1, the turn | hints, on the first two full approaches (four for beginners) | `createLegCoach`, `LEG_HINTS` in coach.js |
| energy, track, Mach 2 and 1.5, 50,000 ft, one sight that is in the picture that day, the S-turn and back, the shaking, half a minute to the turn, the booms | Houston and the pilot; less of it from the third try on | `descent`, `sight`, `sTurn` in comms.js |
| the Mach number, in the place of KT until 0.94 | HUD | `drawMach` in hud.js |

One voice at a time: no hint comes while the radio talks, and the radio waits while one is up (`S.explaining` -> `ears.reading`). The clock (`session.skip`) ends at Mach 1.05, so that nobody misses that moment (`session.fast`), can be had again below it until 15 s before the turn (`session.quiet`), and never costs a star. `guid.toTurn` = metres to the start of the big turn, 0 in it.

Whoever gets low on the way in is given the shorter turn, on the other side if need be, once; when no wing gets her there any more `guid.lost` is set for good, the radio says so and a line says how to start over. The boards that somebody has opened by hand go back to the computer after a while on the way in, or when the turn begins. The bar of the replay has notches at Mach 1 and at the turn (`marks`).
