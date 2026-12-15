# Game Lab

A collection of playable game experiments. The owner gives a game concept as a prompt; you, whichever model you are, build a playable version. The repo doubles as a record of what a given model could do, so each experiment stores the prompt, the model and the reasoning effort next to the result. `README.md` has the layout and the `experiment.json` fields.

The site is published with GitHub Pages from the `main` branch, so what is pushed there is public.

## Adding an experiment

- Use the next free number: `experiments/NNN-short-name/`.
- The game is `index.html` in that folder. It must run when the file is opened from disk as well as when served: relative paths only, no server, no build step needed to play. Keep source and any build or check scripts in the same folder (`src/`, `tools/`), and commit the built `index.html`.
- Add a 16:9 `cover.png` screenshot and an `experiment.json`, then run `node tools/build-index.js`. It validates the metadata and regenerates `experiments.js`; never edit `experiments.js` by hand.
- Open the gallery and the new experiment's page before calling it done.

## What to record, and how

The metadata is the point of the repo, so it has to be true.

- **Prompts**: copy the owner's text exactly, typos and spacing included. The first entry is the original prompt. Add a later message as a follow-up only if it changed the game.
- **Model**: the display name and the model id you are actually running as.
- **Reasoning effort**: read it from the real settings of the session; do not infer it from how hard the task felt. In Claude Code the session transcript (`~/.claude/projects/<project>/<session>.jsonl`) records it as `output_config.effort` on each request; other tools keep it in their own config or session log. If you cannot establish it, ask the owner, or write `unknown`.
- **Harness**: the tool you ran in.
- **Minutes**: wall-clock time from the prompt to your reply, from the session's timestamps. Leave it out if you cannot measure it.
- **Checked / not checked**: say plainly what you verified and what you did not (for example, that you never heard the audio).

## Building the games

- Experiments get played on a phone as well as on a desktop. Ship touch controls with the first version; experiment 001 needed a follow-up for this.
- A game may be shown inside a frame by the gallery. Do not let a blocked browser feature (gamepad, fullscreen, storage) stop it from running.
- Build an original game from the concept. Do not recreate a specific existing game.
- When running a game in a headless browser for checks, pass `--mute-audio`. Unmuted checks play through the owner's speakers.
- Keep absolute paths, usernames and other personal details out of committed files.
