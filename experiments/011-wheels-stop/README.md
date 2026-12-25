# Wheels Stop

A sim-cade Space Shuttle landing game for the browser, on a desk or in two thumbs. No engines, one approach: dive at 20 degrees and 300 kt,
pull at 2,000 ft, hold it off, and bring 100 tons of glider to a stop on the center line.

**Play:** open `dist/index.html` in a browser. It is one self-contained file: no server, no network, no install. On a phone it has to come from a web
address, see [below](#on-a-phone).

## Controls

| | Keyboard | Gamepad | Thumbs |
|---|---|---|---|
| Pitch, roll | arrows or WASD (Down = nose up) | left stick | stick, bottom right (down = nose up) |
| Rudder, steering | Z / X | bumpers or right stick | on the runway the stick steers |
| Speedbrake less, more, auto | Q / E, F | triggers, Y | lever down, up, AUTO |
| Landing gear, drag chute, brakes | G, Space, B | A, X, RT | the big button, one after the other |
| View | C, or 1 to 4 | d-pad | view button; drag the picture to look around |
| Skip ahead: the computer flies the quiet part, four times as fast | T | press the left stick | the button with two arrows, while there is something to skip |
| Restart, pause | R, Esc | Back, Start | pause button; Restart is in there |

The mouse can fly too (Settings). Everything can be inverted there as well.

## Missions

The menu is a map: the place of the chosen mission from above, and on it the way that you will fly. Press the mission's name for the others. Missions open with
the stars you earn, or simply with the flights you make.

Every mission outside the three for practice can be begun at three places, marked on the way: the final approach (two minutes), the turn (four), or the full
approach from Mach 2.5 at 83,000 ft, some sixty miles out (seven). It is the same mission with the same stars, but each has its own way in, some high, some low,
some off to one side. A start nearer than the mission's own earns no stars, and says so. The button with two arrows (T on a keyboard) lets the computer fly the quiet part at
four times the speed, above Mach 1 and again below it. You fly Mach 1 itself and everything from 15 seconds before the turn, and the flight still counts. A
speedbrake that nobody has touched for 25 seconds goes back to the computer out there, unless Assist is set to Manual speedbrake.

## On a phone

Made for the iPhone Duo, in every shape it folds into; other phones and tablets get the same two layouts.

- **Lying down** (open 951 x 585, closed 594 x 368): the whole screen is the view and the controls float over it.
- **Upright** (open 669 x 867, closed 382 x 580): the world above, a painted flight deck with stick, lever and button below. On the open phone the crease
  lies between the two: fold it halfway, stand it on a table, and it is a small cockpit.
- Fold, unfold or turn it whenever you like. The game pauses and waits for you.

**The stick** is wherever your thumb comes down in its corner; there is no need to look for it. Pull it **down, toward you, and the nose comes up**, as in
the real shuttle. Let go and the shuttle holds its attitude. Whoever wants it the other way round, or the stick under the left thumb, finds both in Settings.
**The big button** is GEAR, then CHUTE where one is fitted, then BRAKE, which wants to be held. **The lever** is the speedbrake: up opens it, for more drag.
Until you touch it the computer controls it, and AUTO hands it back.

**Sound** starts with the first tap. Silent mode silences the game, and your own music goes on playing. After a call the sound comes back by itself; if it
does not, tap once. There is a mix of its own for the phone, because its loudspeaker cannot play the rumble that a pair of earphones can.

**Put it on the Home Screen, best before your first landing.** Copy `dist/index.html` to any web space (HTTPS; one file, nothing to set up), open that
address in Safari, then Share, *Add to Home Screen*. It then opens without the browser's bars, and the picture gets their height. Opening the file from
the Files app is not enough: that only shows a preview.

It is also where your records are safe. Safari deletes what a page in a tab has saved after seven days of use without a visit to it: stars, best landings,
all of it. A Home Screen app is not cleared like that. It keeps records of its own, though, which start empty: those from the Safari tab
do not come along, and neither do those on your computer.

**What an iPhone does not allow:** vibration (a gamepad still rumbles on a desk), fullscreen from inside a page (hence the Home Screen), and catching
the mouse. The game does not offer them there.

## Work on it

```
npm install
npm run dev        # http://localhost:5173, no bundling, edit and reload
npm test           # flight model, scoring, progress, input, layout, sound, HUD and UI logic
npm run build      # writes dist/index.html
npm run play       # turn-based driver for the real game in headless Chrome, see tools/play.mjs
node tests/pilots.mjs     # survey: how often synthetic novices, average pilots and experts survive
node tools/screens.mjs    # photographs every page of the interface in every shape, see dev/ui.html
node tools/rules.mjs      # measures them against the rules in docs/INTERFACE.md
node tools/plates.mjs     # makes the still pictures behind the pages after a flight anew, from real landings and crashes
node tools/routes.mjs     # flies the ways for the map again, after a change to a mission or to the flight model
```

For the phone, without one: `?touch=1` in any browser window of the right size, or the driver with real touch events.

```
node tools/play.mjs --name me start --size 951x585 --touch --url "?q=low&mission=drill-flare"
node tools/play.mjs --name me adv 2 , touch 1 down 800,440 , touch 1 move 800,480 , adv 0.5 , touch 1 up , state , shot /tmp/a.png
node tools/play.mjs --name me size 669x867 , shot /tmp/b.png     # turn it
node tools/play.mjs --name me stop
```

`--inset 0,34,21,34` pretends a notch and a home indicator, `--dpr 2` shows the real sharpness (slow). To try it on a phone in the same Wi-Fi:
`npm run build`, then `python3 -m http.server -d dist 8000` and open `http://<your computer>:8000/` there.
Where everything stands on the glass comes from `src/shared/layout.js`; words for thumbs from `src/game/thumbs.js`; `dev/audio.html` has a switch for the phone mix.

`docs/DESIGN.md` explains the architecture and the reasoning (section 10: the phone), `docs/INTERFACE.md` the interface with its words and its rules, `docs/research/` holds the facts with their sources,
`docs/LICENSES*.md` the fonts and voices. Tuning constants sit in one object at the top of each module.

An unofficial tribute. Not affiliated with or endorsed by NASA.
