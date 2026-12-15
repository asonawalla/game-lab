# Game Lab

Game Lab records what each model produced for a given prompt. `README.md` describes the layout and the `experiment.json` fields.

When adding an experiment, preserve the game exactly as delivered. Only change its code if the owner explicitly asks.

The site is published with GitHub Pages from the `main` branch, so what is pushed there is public. Flag any personal details to the owner before publishing.

## Adding an experiment

- Use the next free number in `experiments/NNN-short-name/`. Copy the existing files into that folder and preserve their relative paths.
- Add a 16:9 `cover.png` screenshot and an `experiment.json`. Set `play` to the existing entry point, usually `index.html`.
- `node tools/build-index.js` validates the metadata and regenerates the gallery index. Never edit `experiments.js` by hand.
- Open the gallery and the new experiment's page. When using a headless browser, pass `--mute-audio` to keep sound off the owner's speakers.

## What to record, and how

The metadata is the point of the repo, so it has to be true.

- **Prompts**: copy the owner's text exactly, typos and spacing included. The first entry is the original prompt. Add a later message as a follow-up only if it changed the game.
- **Model**: the display name and the model id you are actually running as.
- **Reasoning effort**: read it from the real settings of the session; do not infer it from how hard the task felt. In Claude Code the session transcript (`~/.claude/projects/<project>/<session>.jsonl`) records it as `output_config.effort` on each request; other tools keep it in their own config or session log. If you cannot establish it, ask the owner, or write `unknown`.
- **Harness**: the tool you ran in.
- **Minutes**: wall-clock time from the prompt to your reply, from the session's timestamps. Leave it out if you cannot measure it.
- **Checked / not checked**: say plainly what you verified and what you did not (for example, that you never heard the audio).
