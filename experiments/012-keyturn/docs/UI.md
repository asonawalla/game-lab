# How Keyturn's interface looks, reads and behaves

Part 1 is the owner's brief, word for word. It wins over everything else in this repo. Part 2 says what it means here.

## 1. The brief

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

## 2. What that means in Keyturn

### One word per concept
| Say | For | Never |
|---|---|---|
| mission | a campaign level | operation, op |
| match | one fight, campaign or ladder | battle, game |
| rival | the commander you face | opponent, enemy commander |
| enemy | their units and base | foe, theirs |
| key; take a key, hold a key | the objectives | turn a key, grab, switch, jam |
| missile; launch; hit by a missile | the thing that hits bases | strike, impact, take a missile |
| tied | equal keys | deadlock, level |
| base | home building | silo, HQ, home |
| Barracks, Factory, Airfield | the three buildings units come from | structure |
| unit | anything you field | squad, troops, card |
| Rifle Squad, Bastion and so on | a unit, by its name, with "the" or "your", or in the plural | riflemen, tanks, a name without its article |
| buy | paying for a unit or a building | build, deploy, field |
| select, Select all, Select none | choosing units on the board | clear, deselect |
| promoted | a unit that got stronger by fighting | veteran, elite, rank |
| repair | getting health back, whatever does it | recover, regain, heal |
| stop | what Blackout does | freeze, stun |
| beats, loses to; good against, weak against | which unit wins | counters, hard, soft |
| loadout | the six units and commander you bring | squad, deck |
| commander; power | your leader and what they can do | ability, strike |
| harvester, credits, crate | economy | income, money, supply crate |
| Easy, Normal, Hard | difficulty | Recruit, Veteran, Elite |
| rating | your ladder number | score |
| medal | the three awards of a mission | star |

Ids in code and in saves stay as they are. Names of missions, maps, rivals, units, powers and ladder tiers are names, and stay.
Sentences are short and literal: say what to do or what is true. No jokes, quotes, flavour or epithets on screen. Sentence case everywhere, the wordmark is "Keyturn".
The same action has the same words everywhere, on its button and in its question. A question says what is lost, and only if its title does not: "Restart this mission?" needs no text.

### One look
- Flat. One ground colour for every page and for the console around the board (`--ground`). No gradients, bevels, shadows that glow, textures, screws, lamps, plates or frames, in CSS, SVG or canvas UI. The 3D board is the game's picture and keeps its look; the interface around it is quiet.
- **A filled shape is something you can press.** Buttons, tiles, tabs and rows sit on `--raised`. Information sits straight on the ground with no box, border or background. Groups are made with space: 8px inside a group, 24 to 32px between groups. Pictures are pictures: a face, a map and a medal have their own shape. A medal is a disc, gold when it is earned and dark until then, so a list keeps its left edge.
- Colour means something: blue is you, red is the enemy (and destructive buttons), gold is keys, credits and medals you earned, green is good against. Everything else is cream, dim cream or a green-grey. The one primary button of a view is solid cream with dark text.
- Selected is `--held` behind the same text in the same weight, for tabs, switches, tiles, places and cards. One exception: the selected mission on the campaign map is cream, because the map's land is the same green as `--held`. Disabled is dimmed.
- Borders: none. The focus ring is the only outline.
- `--display` (the stencil face) is for the single h1 of a screen. Everything else is `--font`, and so is the rating on the Ladder, because the foot of the stencil 4 reads as a decimal point.
- Type: h1 34px (30 folded), headings 20px, text 17px, smallest 15px. Buttons, tabs and switches 19px. Buttons and tabs are 52px high with their track, all siblings the same size.
- Icons only where they carry meaning alone (pause, settings, back, a unit's class). Never beside words that already say it.
- Every page has one picture that anchors it: the rocket, the campaign map, a rival's face, a unit, the title's landscape on Settings, the board itself.
- Nothing moves when something is selected, loaded or opened. Space for the longest text is reserved, and tags like "New" lie outside the flow.
- Motion only shows a change of state, and stops under Reduce motion. Nothing loops except a warning in a match that needs an answer now.

### Secondary facts live in a tip
`info(ui, label, build)` from `ui/menus/parts.js` makes the one tip we have: a round "i" button that opens a small card. `tipOn()` gives the same to a whole row that carries an "i".
- It opens below what was pressed, else above it, else to its left, and never covers the "i" if there is any other place.
- The next press closes it and does nothing else, wherever it lands: on the tip, beside it, or on the same button. That goes for touch, mouse and Enter. Escape, scrolling, moving the focus and folding close it as well.
- It is not a modal, never opens from another tip, and never holds the only copy of something a player needs to act. It does not repeat what the page says: a mission names the habit its text already tells (`told` in `OPS`), and the rival's tip leaves that out.
- In a match, holding a card opens the same kind of tip.

### Shared pieces (reuse them, do not restyle them)
`css/ui.css` owns the tokens and these classes, `ui/menus/parts.js` their makers:
`.scr` screen, `.pages` the two halves either side of the fold, `.page` one half, `topbar()` back and heading, `hub()` the four tabs, `.tabs` and `.seg` one track with the current choice held, `.btn` `.btn.primary` `.btn.danger` `.btn.icon`, `.row` a full-width pressable row with a chevron, `medal()` `goals()` the three medals with what earns them, `units()` a line of unit faces, `rivalRow()` face, name and tip, `info()` the tip, `playRow()` the buttons that start, resume, restart or concede, `ui.ask()` the one dialog. While a question is open the page behind it rests: no presses, no focus.

### URL
Each screen names itself in the address: `#campaign`, `#mission-6`, `#ladder`, `#loadout`, `#loadout-bastion`, `#options`, `#help-keys`, `#match`. Loading the page there opens it again, and so do the browser's Back and an address typed by hand. Going to a page is a step Back returns from; choosing a mission or a unit on a page is not. While a match exists the address is `#match`, also on Paused and on every menu opened over it. Back pauses the match, on a page opened over Paused it returns to Paused, and from Paused it leaves as Save and quit does; a typed address does the same. Loading `#match` picks the saved match up, paused.
Coming back to a tab shows what was picked there.

### Screens
**Loading.** The wordmark and a bar. "Still loading." with Reload after 15 seconds, or what went wrong. It leaves when the fonts are there, so no word jumps.
**Title.** The rocket and the wordmark fill the screen. Under them one primary button and no prose. New player: "Start mission 1", straight into the match. Saved match: "Resume match", with Campaign and Ladder beside it. Otherwise "Campaign" is primary and "Ladder" is plain. Help and settings are two icon buttons.
**Hub.** Tabs Campaign, Ladder, Loadout, Settings in one track as wide as the page: on top unfolded, at the bottom folded. Their words stand at the same place on all four. No heading that repeats the tab, no home button. "New" shows on Loadout only while something unlocked has not been looked at.
**Campaign.** The map anchors it and gets all the height the page about the mission leaves. Won and open missions show number and name, and three small dots for medals once won. Locked ones show a lock. Folded, the names are left out, and at the narrowest size the map is one row to swipe along. The selected mission's page is beside the map, or under it on a tall screen. There is no separate briefing; "Next mission" opens the campaign with that mission selected.
**Mission page.** Mission name (h1) with the map in a tip, one or two sentences that help you win, the rival (face, name, their units, tip with the power and habits), the three goals each with its medal, the first also saying what winning unlocks, difficulty, one primary button "Start mission". Every goal begins with "Win". A match saved in this mission takes the place of difficulty and Start: "Restart mission" and "Resume match", at the difficulty it was started with. A locked mission says only "Win mission 8 to unlock."
**Loadout.** Units by building on the left, your six and the picked unit on the right. The picked unit's picture is the anchor: name, cost, one or two sentences, four numbers, what it beats and loses to. Locked units say which mission unlocks them, once. The heading over your six gives way to what to do next or to a hole in the loadout, in the same line.
**Ladder.** Your rating as one big number with its tier under it, and the chart of recent matches. The chart is always there. Its scale always reaches the next tier, and that line carries the tier's name beside its number, so nothing else says it. The rival's face anchors the other page with name, rating, units and tip, then the map's name, with its picture where there is room and else in its tip. One primary button: "Start match" or "Resume match".
**Settings.** Sound effects, Music, Graphics, Vibration, Reduce motion, How to play (a row), and apart from them Erase progress. One label each, close to its control. Unfolded and tall the title's landscape fills the lower part. During a match there are no tabs and no Erase progress.
**How to play.** Four topics in tabs, each one picture and at most three short lines.
**Paused.** "Paused", the mission's bonus goal with the number so far, and Resume match, Restart mission or Concede match, Settings, How to play, Save and quit. The board and the dimmed top band stay in view, the bottom band is plain ground. A question about restarting takes the place of the buttons. The keys p and Escape resume from here only.
**Results.** "Victory" or "Defeat" anchors it. A win: the three goals, stamped, and each unlock as a row that opens it in Loadout. A loss: one piece of advice. Ladder: new rating, change, tier if it changed. Then one primary ("Next mission", "Try again", "Next match") and at most two others.
**Rival card** before a match, and before a match picked up with "Resume match": face and name over the board, then it runs.
**Match.** Top: pause, your base, the clock with the keys under it, their base, the rival's face. One status under the clock says who launches, that a missile was launched ("You launched"), and in a tie at zero what to do ("Take a key to launch"). Bottom: Select all, harvester, the six cards, credits, power.
- A card has one picture, one name, one cost and the icons for what it is good against. While its building is missing, name and cost are the building's, because that is what a tap buys, and there are no icons. Everything else, the unit's own name and cost included, is in the tip you get by holding the card and in its spoken label.
- "Select all" reads "Select none" while units are selected, and shows "12/12" in a line of its own when the army is full.
- Banners are for hits only: "The enemy base is hit", "Your base is hit". Banners and messages are one line, and never lie over a tip.
**Lessons in mission 1.** One sentence each, true at the moment it shows. A lesson about a card stands directly above that card, touching it, and the card itself wears the cream look. A lesson about a place on the board points at it with an arrow. A lesson whose moment passes comes back once at most, and none starts in the last seconds of the clock.
