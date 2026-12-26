# Playtesting Keyturn

`node tools/kt.mjs` (run from the project root) prints the tool help. It drives a real browser page with real touches.
Everyone shares ONE slow, low-priority browser on a busy machine: a command can take several seconds. Be patient, do not retry in a tight loop, never start another browser or server, never kill anything, close your session when done. Session names start with your tester name.

- `open <s> --vp closed-safari --dpr 2` starts the game from the title in *manual* time: nothing moves until you `step <s> <ms>`. This lets you think between moves, like a slow-motion replay. Menus animate in real time, so give them `wait <s> 600`.
- Sizes: `open` 890x626, `open-safari` 890x540, `open-tall` 626x890, `closed` 466x678, `closed-safari` 382x580, `split` 445x626, or any `WxH`. `resize <s> <vp>` folds or unfolds while playing.
- `touch <s> start|move|end|cancel "[[0,x,y],[1,x,y]]"` is raw multi-touch: list every finger on the glass (for `end`, the ones that stay). `reload <s>` reloads the page and keeps its storage. Without `&manual=1` in `--url` the game runs in real time.
- The Safari engine lives on the other port: `KT_PORT=4791 node tools/kt.mjs open <s> --engine webkit ...` (taps are real, drags are sent as pointer events, no raw `touch`).
- `state <s>` lists what is on screen with the position to tap: buttons, keys, units, cards. `shot <s> shots/pt/<you>/name.png` then Read the PNG: always judge with your eyes, not from the JSON.
- Play like a person: about one decision per 1 to 2 seconds of game time (`step 1000` to `2000`). Chain several commands in one shell call to go faster, for example `tap; tap; step; state`. You may write a small shell or node script (in your own folder under `shots/pt/<you>/`) that plays by tapping, as long as it only uses taps, drags and what `state` shows.
- Shortcuts to reach things quickly: `eval <s> "__kt.unlockAll()"`, `eval <s> "__kt.start('op5','veteran')"` (op1..op12; recruit, veteran, elite), `eval <s> "__kt.ladder(1400)"`, `eval <s> "__kt.rules()"` for unit numbers. Do not use them to cheat inside a match.
- `logs <s>` shows console errors since the last call. Check it often.
- Do not edit anything under `game/`, `tools/`, `test/` or `docs/`. Do not run git. Keep each shell command to about a minute; run independent checks side by side, at most 2 heavy ones, with `nice -n 19`.

A finding is worth reporting when a player would notice it. Give exact steps, the screen size, what happened, what should have happened, and a screenshot path. Say what is good too: what should not be touched.
