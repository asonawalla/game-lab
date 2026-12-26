# Fix round after the first playtest

Eight testers played. All of them would play again tomorrow, so nothing here is a rebuild: keep what they loved.
Loved, do not break: the title key turn, the top console language, the last-ten-seconds drama, drag labels, the hold-card panel,
two-thumb play, ground picking tolerance, the rivals' lines, match length (2.5 to 4.5 minutes).

Full reports: `python3 tools/findings.py shots/pt/findings.output <tester>[,<tester>]` with testers newcomer-folded, newcomer-open,
rivals-veteran, tryhard, art-director, ux-copy, thumbs, ai-watcher. Screenshots and scripts sit in `shots/pt/<tester>/`. Read the reports named for your area.

## Already changed in the sim and match controller (`sim.js`, `data.js`, `match.js` are finished; ask in your report if you need more)

Rules
- Paths treat units in the way as a delay, not a wall. Allies swap places. A key guard lets friends past and returns to its post. No turning back within 1.5 s.
- An attack order on an enemy standing on a key carries `order.take` (the key cell): when that enemy dies or leaves, the nearest fit unit takes the key.
- `{t:'move', ids, cell, relief:true}` onto our own guard's key swaps a fresh unit in (single unit always; a squad only when the guard is under 60%). Event `relieve {id, old, side, cell}`.
- A move onto a hex an enemy is standing on waits beside it, fighting, up to 8 s, then steps in when it is free.
- Units attacking the base shoot defenders in range first, then the building.
- Later clocks last 54 to 70 s (whole seconds, random, visible at once). `silo.total` is the full length of the running clock. Never assume `nextTimer` is exact.
- The side hit by a missile gets +70 credits and a charged commander power. Event `reserves {side, credits}` right after `reload`.
- Destroying a harvester pays 20 credits. `death` events carry `bounty` (0 or 20). Side is the victim's side.
- Hailstorm now beats any one aircraft. Lance edge damage 195, so a full-health Rocket Team survives it. Dingo does full damage to harvesters (`vs.civ`). `versus(a, b)` in data.js is the damage multiplier of type a on type b: use it instead of reading `vs[...]` for unit pairs.
- `s.log` = `['keys', t, ours, theirs] | ['launch', t, by] | ['hit', t, side]` for a results timeline. `sides[i].stats.fielded = {type: n}` (what that side really fielded) and `sides[i].stats.lostTo = {type|'base'|'lance'|'pod': n}` (what destroyed that side's units).

Match controller
- `match.targetAt(cell, unitId, ids)` also returns `key: true` (enemy stands on a key: label it "Attack and take key") and `relieve: id` (our guard would be relieved: label it "Swap in").
- `match.playCard` when the card is not ready: queues it, clears the selection and sets `match.mode = {k:'dest', unit}`. The next board tap sends that unit there (event 'order' with `ids: []`, `queued: type`). Tapping one of our units just selects it. A quick second tap on the same card (0.45 s) is ignored.
- `match.fire('notice', n)` with `n.k`: `queue-cancelled {unit}`, `queue-replaced {unit, old}`, `guards-stay {n}`.
- A lined-up unit nobody aimed arrives selected (if nothing else is selected).
- `match.selectAll()`: everyone except units guarding our keys; called again, everyone; again, back. `match.guards()`. `match.nearestFree(cell)` = best unit to answer trouble at a key.
- `match.pause()` does nothing once `sim.s.over` is set.

## Rules for this round
- Edit only the files listed for you. If something you need sits in another file, say so in your report under `requests`.
- Plain JS, no build step, no new dependencies, compact code in the style that is there. Comments say why, not what.
- Player-facing words: short, plain, true. No em dashes. No exclamation marks. Numbers from `data.js`, never typed in by hand.
- Check your work in the running game, by eye, at `closed-safari` (382x580), `closed` (466x678), `open-safari` (890x540), `open` (890x626) and `open-tall` (626x890). `docs/PLAYTEST.md` explains the browser tool; `KT_PORT=4791 node tools/kt.mjs open <s> --engine webkit` runs the Safari engine.
- The machine is shared with other people's work: one browser page at a time each, `nice -n 19`, at most 2 worker processes, commands about a minute or less, never start another browser or server, never kill anything.
- `npm test` must stay green. Other builders edit other files at the same time; if something outside your files breaks for a minute, wait and retry.

# Second round, after nine testers tried to break it

`python3 tools/breaks.py <tester>[,<tester>]` prints their findings in full (testers: fold, fingers, saves, cheese, soak, safari, newcomer, veteran, reader). Findings are named `tester#number`. Scripts and pictures: `shots/break/<tester>/`.

Already done in the rules and the match controller:
- Saves made while two units trade places resume correctly (saves#1, reader#1). `lostTo` no longer counts harvesters (newcomer#5, veteran#5).
- A parked unit that lets a friend past steps back to its hex (veteran#2). Units sent home by tapping the base gather round the base (reader#2): the move order's cell is now the base cell itself.
- Hailstorm has 420 health (reader#4).
- `match.pause()` keeps `mode.k === 'dest'` (fold#4). `match.select()` and playing a ready card put an armed power away (fingers#7).
- In 'dest' mode a tap on one of our units sends the lined-up card to that hex and also selects the unit.
