# Riftline 3 playtest report

Four AI playtesters reviewed this interface revision. Six others tested the preceding game rebuild. Browser tests ran in Chromium and WebKit on Linux. Touch, viewport and posture tests used simulated devices. There was no physical iPhone Duo or human playtest panel. Device battery life, thermal behavior and human win rates remain unmeasured.

## Findings and fixes

- **First battle.** A new player used only the visible controls and won First Contact 2–0 with all three objectives. They found the enemy counter hints helpful. They also caught a guide heading moving by about 40 pixels after a tap. The guide now reserves room for the answer. A regression test opens and closes the topic at the same coordinates. The player used a stepped browser clock, giving them extra decision time.
- **Cover screen.** Safe areas in landscape could squeeze a map preview or unit portrait out of view. The layout now uses the actual space inside the safe areas. Folded menus and small square windows have separate checks for hidden pictures and inaccessible rows.
- **Navigation.** Armory units, missions and Skirmish selections now survive reloads. Returning from the mission list takes one Back action. The help button works on touch, hover and keyboard focus. Tapping a tip dismisses it without triggering a control underneath.
- **Save protection.** A prompt to replace a saved battle used to stay active after a second window took over. It now closes when its target changes. Independent settings changes in two windows merge. Stale daily streaks disappear. When writing to storage fails, a checkpoint remains available in the open tab.
- **Offline links.** With the network disabled, an immediate reload on `#battle` missed the cache. The worker now looks up the page without the fragment and keeps the selected screen in the browser. Separate tests reload during active combat, after saving and while a particular Armory unit is selected.
- **Battle clarity.** A contested relay has split red and blue edges. Gold card strips mark useful counters and blue marks a queued order. Under No fly zone, the Armory and counter hints omit Wasps. The results screen preserves stars earned across multiple wins.

## Earlier game tests

The initial strategy tests found two openings that overwhelmed Ace. One collected crystals with a Rover before moving it to a relay and buying counters. It won 25 of 27 Standard matches. An opening raid won 54 of 54. Higher difficulties now defend mines, buy counters, bring scouts back and react to a pending launch. Unit prices and combat stats stay the same for both teams.

An earlier adversarial run tracked 30 games over 47,740 ticks and restored 180 checkpoints. Fixes preserved orders on the factory’s exact ready tick, held the support preview steady on release and corrected invalid targeting feedback. Taps on occupied relay labels are checked at 324 positions alongside 6,372 cell centers.

## Regression results

| Check | Result |
| --- | --- |
| Node unit and integration tests | 53 passed |
| Touch campaign | 9 missions, 27 stars, 334 battlefield taps per complete run. Verified folded and flat Chromium plus portrait WebKit, including a separate high-density WebKit run. |
| Menu navigation | 96 layouts per browser, including cover, book, tabletop, safe areas, small phones and laptop. Tests check tapping, fold clearance, tooltips, shared links and reloads. |
| Replay | Two First Contact wins with different objectives yielded all three stars in both engines. |
| Daily rollover | A win by 32 touches, a paused replay and three simulated UTC midnights in each engine. The briefing and streak updated, the replay kept its map and the same best time appeared only once. |
| Desktop access | Keyboard focus, reduced motion, tooltips, unit orders, canceling a queue, pause, saving and resuming in both browsers. |
| Forced losses | Two consecutive defeats in each engine with full APIs, then two with storage writes and history methods disabled. Retry, changing setup, restarting, resuming and replacing worked. |
| Delayed artwork | Held back unit sheets, canceled during loading, interrupted one download and retried. The opening image and controls kept their bounds. |
| Battery saver | At 951 × 585 with a 3× pixel ratio, the battlefield used 773,311 pixels in place of 1,998,760. Both engines requested 31 draws per simulated second in battery saver, down from 62 in WebKit and 63 in Chromium. A paused match drew zero frames. This measures scheduled work under a virtual clock. |
| Strategy trials | 5,200 head-to-head and mission games, no stalls. A Regular computer player won 79%, 51%, 9% and 2% against Recruit, Regular, Veteran and Ace respectively. |
| Campaign objectives | 144 plans per mission, 1,296 total. At least one legal plan earned all three stars on each map. |
| Daily challenges | A winning plan for all 675 combinations of map, modifier, power and opponent style in 1,222 trials. One real date seed was sampled for each combination. |
| Random input and checkpoint stress | 5,000 completed matches, 6,103,099 steps, 283,924 orders, 41,244 deployments and 4,899 restores. No stalls or persistent movement oscillations. |
| Pursuit | 700,120 stationary-target cases, no unresolved chases. |
| Mine raids | 864 games across four approaches and four ranks. The opening-raid plan won 13 of 54 against the revised Ace, and the persistent camp won 11 of 54. |
| Rotating scouts | 486 games. The counter-buying plan that cycles scouts through the home mine beat Ace in 51 of 81 Standard, 47 of 81 Gold rush and 44 of 81 Heavy metal games. |
| Offline and upgrades | Both engines migrated active saves from earlier releases, activated the new worker, resumed in another tab and played with the network disabled. All 35 cache entries were checked along with partial audio requests, mute, pause and resume. |
| Sound | Captured the mixed game output in Chromium and listened through orders, gunfire, a missile and impact. Unit tests cover priority, interruption, visibility, mute and limiting overlapping shots. |

The accompanying 25-second clip uses Cold Front gameplay, from 20 to 45 seconds into the match. It follows the same legal touchscreen orders as the campaign test, with an additional inspection of a red tank. Video frames and real-time game audio were captured on separate passes through the same match. The capture rate is independent of device performance.

## Display coverage

The reported Safari sizes come from [WebKit’s iPhone Duo viewport table](https://webkit.org/blog/18486/). The small and large browser heights were both exercised.

| Layout | CSS pixels |
| --- | --- |
| Outer portrait | 382 × 580 and 382 × 618 |
| Outer landscape | 594 × 368 and 594 × 406 |
| Inner portrait | 669 × 867 and 669 × 902 |
| Inner landscape | 951 × 585 and 951 × 620 |
| Narrow side-by-side window | 385 × 571 and 385 × 609 |

Additional cases included safe-area offsets, rotation during play, input cancellation, narrow phone screens and desktop windows. The manual Folded mode was exercised in both browsers. Automatic fold geometry was tested with simulated segment data. Browser support for posture detection can vary. The settings checks verify 44 CSS pixel targets in the compact phone layouts. In WebKit, 40 trusted touches and 21 geometry checks cover rotations, a canceled order, a competing pointer, restart cancellation, a reload and preservation of a queued order. Secondary pointers and cancellations were synthetic.

## Reproducing the checks

From a source checkout with Node.js 24, run the following commands individually. The checks use one simulation process or one browser at a time.

```sh
npm ci
npm test
npm run build -- --standalone
npm run balance -- 400
npm run objectives
npm run daily
node qa/raids.mjs 54
node qa/rotate.mjs 81
node qa/pursuit.mjs
node qa/stress.mjs 5000
```

The optional browser checks use Playwright. Install it in the checkout if needed, or specify an installed module with `PLAYWRIGHT_PATH`. An alternate WebKit launcher can be provided through `WEBKIT_PATH`.

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium webkit
node qa/display.cjs chromium
node qa/display.cjs webkit
node qa/menus.cjs chromium
node qa/menus.cjs webkit
node qa/loading.cjs chromium
node qa/loading.cjs webkit
node qa/rendering.cjs chromium
node qa/rendering.cjs webkit
node qa/recovery.cjs chromium
node qa/recovery.cjs webkit
node qa/keyboard.cjs chromium
node qa/keyboard.cjs webkit
node qa/midnight.mjs chromium
node qa/midnight.mjs webkit
node qa/interruptions.cjs
node qa/offline.cjs chromium webkit
node qa/radio.cjs chromium
node qa/folding.cjs chromium
node qa/folding.cjs webkit
node qa/campaign.mjs chromium 9 1 fold
node qa/campaign.mjs chromium 9 1 flat
node qa/campaign.mjs webkit 9 1 closed
node qa/campaign.mjs webkit 9 2 closed
node qa/campaign.mjs webkit 1 1 closed replay
node qa/campaign.mjs chromium 1 1 flat replay
```

Display tests cover the ten viewport sizes above plus ten additional phone, tablet, square and desktop layouts in each engine. The offline check starts an ephemeral loopback listener for static release files and closes it on exit. To include an upgrade from an earlier build, set `RIFT_PREVIOUS` to the unpacked static directory from an earlier release. The campaign check plans legal inputs in a separate simulation and taps the built game at the corresponding locations. It reads checkpoints to confirm outcomes and never edits them. Set `RIFT_RACE_RELOAD=1` to request a reload immediately after exiting a battle. Set `RIFT_SCREENSHOTS=1` to save screenshots from the fold and campaign tests.

The game’s [asset list and image prompts](ARTWORK.md) and [play guide](README.md) are included in the source.
