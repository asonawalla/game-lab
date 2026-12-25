# The interface

This file is the law for everything the player reads or touches outside the flying itself. It replaces the "Flight Data File" look (cue cards, stamps, handwriting, jokes).
The player saw three drawn options and chose: **the flight path as the menu**, with **the landing screen of "One mission"**. The drawings are in `docs/design/`: `*.png` is how it looks,
`*.dc.html` has the exact sizes and colours (inline styles). Where this text and a drawing disagree, this text wins; where this text is silent, the drawing wins.

## 1. The player's rules, word for word. All of them bind

Text
- Delete all text the user can act without. Don't over-explain, especially with sublabels
- Use words customers understand, with one term per concept on every surface. Don't leak codebase details or tech jargon into the UI.
- Put helpful but secondary explanations in tooltips, not directly on the page as sublabels or walls of text
- Show each fact once per page
- HTML inputs only need 1 label. Don't add a sublabel except when displaying an error code
- Write plain, literal copy. No slogans, cute headings, or "X, not Y" phrasing.
- Buttons name the exact action ("Create X", not "Submit").
- No eyebrow labels, zero-padded numbering ("01", "02"), or all caps.
- Never join words with separator characters (`word · word`, `a | b`). Use a layout that fits the content.

Less UI
- Be as minimal as reasonably possible. A page shouldn't feel busy or overwhelm the user with text or busy UI
- Delete low-value data: unnecessary counts or timestamps, KPI tiles, and share bars, unless the user can act on them.
- Use the fewest borders possible, and never nest them.
- Never use a colored left border as an accent.
- Use a badge only for an exception the user must notice, never for the default case or plain metadata.
- Use color only for meaning.
- No glows, gradients, pulsing dots, or decorative icons.
- Never use `IconSparkles`. Pick an icon that matches the meaning.
- Hide a section that doesn't apply. Show an empty state with a CTA only when the user can add the missing data.

Layout
- Use the proximity principle in all designs: related items sit close together, and larger gaps between groups give the page visual breaks.
- Put each control next to the thing it changes.
- Keep the main content above the fold on a 14-inch laptop, and check narrow widths.
- Give each view one dominant element.
- Use the shared page container. Inside it, use the available width before wrapping or truncating, and don't add extra max widths to text.
- Align items exactly, and give sibling controls the same size.
- No layout shift: reserve space for loading, hover, and selected states, and never change font weight on selection.

Behavior
- Make the full row clickable, with a cue that is visible before hover.
- Show a summary first, and cap long lists with "Show more".
- Use one skeleton that matches the final layout. Never chain skeletons or flash an empty state while loading.
- Use one filled primary button per view.
- Never nest modals. Find or propose a different mechanism.
- Keep tabs and filters in the URL so views are shareable and survive a refresh.

Consistency
- Reuse the existing component, and apply each change to all sibling pages.
- Keep pages simple but not bland, with one strong visual anchor.
- Show logos instead of words whenever possible for brands, dependencies, and integrations.
- Use monospace only for literal machine text (code, commands, IDs) and the existing button and badge themes. Dropdown and menu options use the body font.
- Draw charts with straight lines and square marks. Always show isolated points.

Process
- Study Mobbin or an alternative to find inspiration and best practices.
- Critique your own screen, then delete more, before showing it.
- When removing UI, clean up any obsolete plumbing and zombie code wherever necessary.

What the rules do not touch: the copied cockpit. The head-up display, the instruments in the 3D cockpit and the controls on the glass of a phone look like the real ones, with their capitals and their glow.

## 2. Look

- One family, 'WS Sans' (Archivo, already embedded). Weights 400, 600, 700. Big names and scores: weight 700, `font-stretch: 80%`, line-height 0.96, letter-spacing -0.01em. Sentence case.
  The handwriting font goes, unless a prop inside the 3D cockpit still draws with it.
- At most four sizes on one screen, smallest 15px. Phones: 17 for rows, labels and buttons, 26 for the primary button (on `hand` the advice after a flight has 20, and a toast there 17), the name 56 (open), 44 (hand), 40 (low), 60 (book). Desktop: 17, 26, 76. Desktop windows
  wider than 1500px or so may scale everything together.
- Ink `#16181a`, paper `#f5f5f0`, white, row on ink `#2a2d30`, control track on ink `#4a4d52`, quiet text on ink `#a8abae` (locked names), orange `#ff5b1f`. Orange is one thing only: you and your action (your path, the
  primary button). Text on orange is ink. No other colours in the interface.
- Radius 6px. No shadows, gradients, blur, glow, text-shadow, borders or outlines round panels. Selection is a fill, never a border or a weight. The keyboard focus ring (2px, offset 2px, only with
  `:focus-visible`) is the one outline there is, and it is white on ink or on a picture and ink on paper or orange.
- Icons: inline SVG, 24px box, 2px stroke, square caps: star (filled, earned), lock, check, chevron, close, arrow, menu (three lines), play, pause. Icon-only buttons carry `aria-label`.
- Targets: at least 48px high on every phone shape, 44px on a desktop. Siblings are the same size. Rows 54px, 4px apart; 48px behind the menu button, and in the pause on `hand` and `low`.
- Clear of the edge, the same on every screen: phones 20px left and right, 16px top and bottom, plus the safe-area insets (`--inset-*`). Desktop 40px. A large score or name begins there with its ink, not with its box.
- The fold of the open phone (`open`, x=475) is crossed by no word and no button. `book` has it at half height: no button lies on it, a scrolling list may.
- Words straight on a picture (the map, a landing, a crash) are white or ink, whichever can be read there, and nothing is put behind them: no plate, no shadow, no gradient. At least 4.5:1 for 95 percent of the pixels behind them, 3:1 for large ones (24px semibold and up) and for stars.
  That holds for every piece of a line that is as wide as the line is high: a painted stripe through one word is not made up for by the rest of the line.
  Where neither color gets there, the whole picture is drawn darker or brighter. After a flight that is 30 percent at most, and a view that needs much less of it is taken instead. All of that is settled before the words can be seen. `tools/rules.mjs` measures it.
- Motion: at most 0.35s, one thing at a time, none with reduced motion. Nothing moves by itself, except for the camera once, when the shuttle has stopped (2s).
- Answers beside each other are all in one line, each as wide as the others, or as wide as its word where that is too much for the window. Where one line does not hold them they stand in columns of one width that come out even, or below each other. There is never a gap in the last line.

## 3. Words

One term each: **mission**, **star** (never medal, gold, grade), **landing**, **record**, **goal** (never achievement, patch), **shuttle** (never orbiter, vehicle, bird, "she"), **display** (never HUD, glass),
**speedbrake** (never boards), **stick**, **landing gear**, **drag chute**, **center line**, **the turn** (never HAC, cone), **view** (never camera), **skip ahead**, **flight path** (the diamond is "the diamond" where the display draws one), **the computer** (never autoland, autopilot).
American spelling (center, color, meters, tire). No jokes, no persona, no streaks, no ranks. No abbreviations except units (ft, ft/s, kt, min, lb).
There is one set of units, and what is read has their short form with digits ("2,000 ft", "190 kt"). Only a caption spells a number, as it is spoken ("Two thousand."). All other words of this section bind captions too.

Missions, in this order inside their place:

| id | title | place |
|---|---|---|
| drill-flare | Practice the touchdown | Edwards |
| drill-speed | Practice speed control | White Sands |
| drill-hac | Practice the turn | Kennedy |
| sts-26 | Dry lake landing | Edwards |
| sts-41b | First landing at Kennedy | Kennedy |
| sts-49 | First drag chute | Edwards |
| sts-8 | First night landing | Edwards |
| sts-1 | First shuttle landing | Edwards |
| sts-51d | Crosswind landing | Kennedy |
| sts-3 | White Sands landing | White Sands |
| sts-90 | Heavy landing | Kennedy |
| sts-135 | Last shuttle landing | Kennedy |
| special-boards | Jammed speedbrake | White Sands |
| special-eyes | Landing without a display | Kennedy |
| special-short | Short landing | Edwards |
| special-roulette | Random failures | Kennedy |
| (daily) | Daily mission | |

Every mission also has `note`: one literal sentence with what is different about it ("The speedbrake is stuck partly open."). It is a tooltip on the name and on the row, nothing else.

Starts: **Full approach** 7 min, **From the turn** 4 min, **Final approach** 2 min. Tooltip: where that is ("Starts 60 miles out at 83,000 ft."). A start nearer than the mission's own earns no stars: its plate says
"No stars" after the minutes, as a third short line or beside the minutes with a gap, never with a separator. That is an exception the player must notice.

Pages: Missions, Free flight, Records, How to land, Settings. Buttons: Fly, Fly again, Next mission, Watch replay, All missions, Points, Resume, Restart, Close.
A locked mission: "Opens with 6 more stars or 12 more flights." (`progress.lock(id)` has the numbers: credit still missing = n stars or 2n flights, one less when one flight has been made already.)

The seven scored items: Descent at touchdown, Touchdown point, Touchdown speed, Distance from the center line, Lowering the nose, Distance from the flight path, Runway left. (`hold` where a mission has it: Speed in the dive.)

## 4. Screens

Shapes as in `ctx.shape`: `desk`, and in the hand `open` 951x585, `hand` 382x580, `book` 669x867, `low` 594x368. Real windows differ by some px: nothing may depend on the exact numbers.

### Menu (the map)  C-*-menu
The place of the chosen mission from high above, drawn by the game, standing still. On it, as page elements: the way that will be flown as a line of straight pieces (5px, orange from the chosen start on, the part before it
3px white), the runway as a white bar (10px), and at each start a square mark (16px) with its plate (name, minutes). The chosen plate is paper with an orange mark, the others ink with a white mark. Mark and plate are one button.
Missions without a choice of start (drills) have a square mark and no plate. While a mission is locked its way is thin and white, without marks and plates. Top left the mission's name on two lines with a chevron: it opens Missions. Top right the menu button. Bottom right **Fly** (full width on `hand`
and `book`). Nothing else.
- The name is white or ink, whichever reads better against the sky that is really drawn there (at least 4.5:1, `setMap({tone})`). Under a panel it keeps its color.
- When a panel comes or goes, the picture glides to its new frame. When the window is dragged larger or smaller, the same view goes with it.
- A place that cannot be seen from above in its own light is shown in a better one (`mapMission`): a night as the morning after it. Then Fly has to build the place once more.
- Choosing another mission changes name, path, marks and address at once. The picture goes dark and comes back when that place is built and its way is known. Fly may be pressed at any time.
- The menu button turns into Close and opens a panel on the right with four rows: Free flight, Records, How to land, Settings.

### Panels
One component, `panel()`: solid ink, over the map or over the held cockpit. Header: tabs of equal height (chosen tab paper, narrower letters where there are less than 400px for them) or, without tabs, the page's name; Close at the right end. Body: rows, scrolls inside itself. One panel
at a time; opening another one replaces it. Esc, B and Close lead back to where one came from (map, pause or landing). `open` and `desk`: Missions at the left, everything else at the right, half the window on `open`, 520px on `desk`,
and the map frames itself anew in the rest. `hand`, `book`, `low`: the whole screen.
- **Missions**: tabs Edwards, Kennedy, White Sands. One filled row per mission, earned stars or a lock at the right end, chosen row paper. "Daily mission" apart at the bottom. Choosing a row on `open` and `desk` leaves the panel open and shows it on
  the map, with Fly beside the panel; elsewhere it closes the panel. A locked row can be chosen: the sentence about opening stands where Fly was. Fly and the sentence are there only while the open tab, or the row at the bottom, shows the chosen mission.
- **Settings**: tabs Flying, Picture, Sound, Missions. One label and one control per row, whole row clickable for switches. The old help lines are tooltips. Missions: Unlock every mission, Delete records (asks once on itself),
  and at the end of that tab the line "An unofficial tribute. Not affiliated with NASA."
- **Free flight**: one row per value, everyday ones first (Place, Runway, Start, Time of day, Clouds), the rest behind "Show more". The runways are those that the missions use. The map shows the way that will be flown and, after a moment, the light and clouds chosen. Fly on the map side
  (on full-screen shapes at the foot of the panel).
- **Records**: tabs Missions, Touchdowns, Goals. Missions: only the ones that have been landed, the daily one among them, a row each with name, stars and best score; the row opens that mission on the map. Touchdowns: one drawing of the runway with a square mark for each of the last 30 landings, the very last one orange, and one label, "Best point".
  Goals: one literal sentence each, a check at the end of the ones that are done. Lists show the first eight rows and "Show more". Nothing landed yet: "Your landings appear here." and nothing else.
- **How to land**: tabs Steps, Controls, Display. Steps: when and what, one line each where it fits. Controls: for the device in use, a small switch for the others. Display: the symbols and what they mean.

### Loading
Boot and loading are the menu's skeleton: ink, the name top left where it will stand afterwards ("Wheels Stop" at boot, the mission's name before a flight), a thin white bar at the bottom. No tips, no steps.

### Pause
The held picture, a panel on the right (on `hand` and `book` at the bottom, as wide as the window, with the picture above it): name "Paused", rows Restart, How to land, Settings, All missions, on a phone also "Let the computer land", and the
primary **Resume**. If the game paused by itself, one line says why, unless the player has just turned or folded the phone and knows. Restart and All missions ask once on themselves when a long flight would be lost ("Press again to restart").

### Landing  A-*-landing
The shuttle where it stopped fills the window: the picture goes from edge to edge, and score, words and buttons stand straight on it. When the wheels have stopped the camera takes one unhurried way to the best view and stays there: from the front quarter, a little above the
runway, the sun behind it, all of the shuttle as large as it goes in the part that the page leaves free, the runway in the foreground under the words. At night it stands on the side of the convoy's lamps. The same landing always gives the same picture. No building, wood or single tree stands between the camera and the shuttle.
Top left "All missions", as in the pause: it leads to the map with Missions open at the place of the mission just flown. Below: the score (the largest thing on the page), its stars stacked at its right (earned ones in the color of the words, missing ones the same at 30 percent), "Points" as an ink button with a chevron.
One line of advice for the biggest loss of points ("Touch down more gently"), without a period, after a crash too, two on `hand` where it must be, none when there is nothing to say. Buttons: Watch replay, Next mission (ink, same size), **Fly again**.
- Words and stars are white on dark ground and ink on bright ground (section 2). Buttons are ink; only where white words stand on a ground that is so dark that ink cannot be seen on it (less than 1.25:1 under the lower buttons) do they have the fill of a control track.
- With Points open on `open` and `desk` the camera glides until all of the shuttle stands in the free half, and back. After the replay, and in a window of another size, the right view is there at once.
- When nothing moves any more, nothing is drawn any more.
- **Points** is a panel: a row per scored item with what was done and its points ("205 of 250"), deductions as rows with a minus, then the total, which stays in sight when the rows do not all fit. Tooltip per row: what the best value is.
- Practice and flights landed by the computer have no stars and no advice; one line says why ("The computer landed. No stars.").
- Whoever does not want to wait taps or presses a key. On the folded phone and on the one held like a book the window opens over the flight deck first: the words never stand on the instruments.
- Goals are told once, all of them in one toast: "Goal reached: Touch down at under 1 ft/s." It comes with the view from outside and stands under the shuttle, where the words of the page will be. The page waits until there was time to read it (at most 8s). Only whoever sends for the page in the first second reads it there, below "All missions"; there it goes when a panel opens.

### Crash
The same component without a score. The drawing of the shuttle where it came down fills the window, seen and measured like a landing; a literal title in the place of the score ("Landed short of the runway"), one line of advice in the words for what the shuttle was flown with, the same buttons (Next mission only if that mission is open and another one).

### Replay
A strip at the bottom: play or pause, the tape (straight line, square marks for touchdown and so on), the name of the view as a button that changes it, Save picture, Close. No primary button. A on a gamepad plays and pauses.

### In flight
Hints, captions, key prompts, failures, toasts: ink plates, white text, 17px (15 on the folded phone), literal, one at a time in each place. Speakers are "Pilot" and "Houston". Nothing that was said on the map comes along into the flight; what was cut short there is said once more the next time.
- With keys, a mouse or a gamepad the key prompt is the only place that says pull, ease off, landing gear, drag chute, nose, brakes, steer. A hint never says it again: for the flare it is "Follow the diamond.". Where no prompt can stand, a hint may name the key ("Too high. Press the Up arrow a little."). In the hand the
  prompts are only lights on the controls, so there the hints have the words. With Assist on Manual speedbrake there are no prompts, and the hints have the words on every device.
- What is to be done with a control is a sentence on every device: "Pull the mouse back at 2,000 ft." The word at the stick is "Pull", and "Nose up" for a player who has reversed it. A button on the glass without a word is called by its picture: "Tap the two arrows to skip ahead."
- Nobody is asked for what the game would refuse: above 320 kt or Mach 1 no prompt, light or hint asks for the landing gear.
- A hint stays long enough to be read, and none begins in the last moments before the wheels touch.

## 5. Contracts

```js
// src/game/route.js (pure: node and browser)
flyRoute(mission) -> generator            // flies it with the computer; yields every few ms of work so that a caller can slice it; returns a Route
routeOf(mission)  -> Route | null         // ready-made for MISSIONS (src/data/routes.js, written by `node tools/routes.mjs`), null for daily and free flight. Any start of the mission gives the same route
Route = { pts: [[x, y, z], ...] /* world meters, start to stop, thinned to what the eye sees */, touchdown: index into pts, marks: [{ id: 'long'|'turn'|'final'|'only', at: index }] }      // one way for all starts

// src/game/mapview.js (pure)
frameRoute(route, { w, h, free, keep, name, plate, fold, runway:{length}, sun?, near?, dragged? }) -> MapView | null      // all but the last four are what ui.room() says, and the window. CSS px
                                          // near = the camera from before: stay on its side. dragged = { view, free } from before, when it is the window that has changed: keep that view unless another one is clearly better
MapView = { cam: { pos, look, fov }, line: [[x,y],...] /* as many as pts */, runway: [[x,y],[x,y]], horizon, marks: [{ id, at, x, y, dx: 1|-1, dy: 1|-1 /* on which side of the mark the plate stands */ }] }
mapMission(m) -> mission                  // the same place in a light in which it can be seen from above: morning for a night, few clouds for a closed sky, no dust; m itself where that is so anyway
// src/game/menumap.js: new MenuMap(deps): look(mission), know(mission), step(dt), up(), draw(). know: flies the way of a free flight at once, before there is a page, so that an address that opens Free flight has its map from the first moment. Asks ui.room() in every frame of the menu and compares by identity

// src/game/restview.js (pure)
restViews(s, { w, h, free, keep, place: { ground, runway, light, night, trees? } }) -> [View]      // where the camera may stand to look at a shuttle that no longer moves, the best first. keep: a button she may stand beside but must not touch. trees: single ones, [[x, z, height]]
again(s, view, room) -> View              // from the same place, for another free part
// src/game/legible.js (pure)
findLight(shoot, { light, nudge, nudges, darker? }) -> { tone, light, score } | null      // which letters, and in which light: the map and the pages after a flight ask the same function
pieces(box) -> [box]                      // a line of words in pieces as wide as it is high: portrait.js and tools/rules.mjs measure these
// src/game/portrait.js: new Portrait(deps): begin(s, page, data, arrive), step(dt), draw(scale), freeze(s, data), film(s, free, arrive), end(). Asks ui.plan() in every frame and compares by identity, tells with ui.setGround()

// src/ui/ui.js (all of it is described at its head)
ui.show('menu', { mission })              // the map with this mission chosen, or with the one that the address or "Next mission" asks for: it answers with actions.look()
ui.show('pause', { mission, reason? }), ui.show('landing' | 'crash', { mission, card, news })      // card = scoreRun(...), news = progress.recordRun(...)
ui.show('replay', { camera, at: 0..1, paused, mark, marks })      // once more with what has changed: the strip stays. paused is true at the end as well
ui.screen, ui.panel                       // 'menu' | 'pause' | 'landing' | 'crash' | 'replay' | null, and what lies over it: 'missions','more','free','records','help','settings','points', opened by the player
ui.setMap({ view: MapView|null, tone: 'light'|'dark'|null, ready: bool })   // whenever one of them changes. ready=false while there is no picture of the place yet. tone: of the picture behind the name; 'light' gets ink letters
ui.room() -> { free, keep, name, plate, fold } | null      // where the way may go, from the elements that are really on the page; name = the box of the mission's name (one of keep, null while a panel lies on it);
                                          // plate = {w,h}; fold = the crease as a box without width or height, or null. The same object until something has moved. null when the map is not up
ui.gap()                                  // the same for the replay: the largest part of the window that the strip leaves free
ui.plan('landing' | 'crash', data) -> { w, h, gap, beside, words: [{ x0, y0, x1, y1, large }], buttons: [box] }      // where things are on that page, up or not yet: gap = the largest part without them, beside = what Points leaves, or null. The same object until something has moved
ui.setGround({ tone: 'dark'|'light', fill: 'ink'|'track' })      // the picture behind that page: dark = white words, track = its buttons need the lighter fill (fillOn() in portrait.js; never with 'light'). Before the page is up, and whenever the picture is another one
ui.toast(text, { hold?, below?, done? }) -> s      // one message, the next one takes its place. below = the data of a landing whose page is not up yet: under the shuttle in its picture. done(): its time is over and nothing has cut it short
ui.loading({ title } | null, fraction), ui.boot(fraction)
actions.look(mission)                     // the player has chosen this mission, from this start (or free flight values that make it): show its place. Only the interface calls it
actions.fly(mission)                      // what is on the map
actions.precious(), actions.autoland({ quiet }), actions.canAutoland(), actions.recordsExpire(), actions.screen(name)
// src/ui/address.js
missionAt(address, settings.from) -> mission | null      // the game reads the address once at the start, to build the right place first; from then on it is the interface that reads and writes it

// src/game/missions.js
MISSIONS[i] = { id, group, site, runway, title, note, minutes, unlock, ...what the sim needs }
SITES_IN_ORDER = [['edw', 'Edwards'], ['ksc', 'Kennedy'], ['wsh', 'White Sands']]
STARTS[i] = { id, preset, label, note, minutes }
startsFor(m) -> [{ ...STARTS entry, minutes, own, counts }]      // counts=false: "No stars"
FREE_FLIGHT[i] = { key, label, type, def, options | min, max, step, format, more? }      // more: behind "Show more"
runwayOptions(site) -> [[id, label]]      // the runways that missions use there. Any other one, from an old save, becomes the default
// src/game/scoring.js
card = { total, stars, why, items: [{ id, label, value, points, max, note, kind }], goals: [ids], counts, facts, medal, cap }      // why: the sentence for a landing without stars. medal: the name of the stars in the saves
// src/game/progress.js
progress.lock(id) -> null | { stars, flights }; progress.best(id) -> { total, stars, runs, landings, ... }; progress.bestDaily(date); progress.goals() -> [{ id, text, done }]; progress.stars      // all stars, those of the daily mission too: they open missions
progress.data.last                       // where the last landing is booked: the id of a mission, 'daily' or 'free'; '' before the first one
progress.recordRun(...) -> news = { goals: [{ id, text }] }
SETTINGS_SCHEMA[i] = { key, group, label, note?, type, def, options, ... , hidden? }    // note = tooltip. `from` stays as the remembered start, hidden
// src/game/coach.js
landingAdvice(card) -> string | ''        // "Touch down more gently"
crashAdvice(card, mission, opts) -> { title, tip }   // title: what happened, up to about 34 characters. tip: one sentence that says what to do, up to 80
// the address: #mission=sts-41b&start=long&panel=settings&tab=sound   history.replaceState, in try/catch. A panel only while it lies on the map; tab=controls-gamepad names the device as well. ?mission= (straight into the cockpit, for tests) stays as it is
```

Settings, keys and saved records of players who already have some must survive: ids never change, unknown fields are dropped quietly.
