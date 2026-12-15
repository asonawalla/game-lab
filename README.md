# Game Lab

Game ideas, built into something playable. Each experiment starts from a prompt handed to an AI model, and the prompt, the model and the reasoning effort are kept next to the result.

## Look at it

Live at <https://asonawalla.github.io/game-lab/>. GitHub Pages serves the `main` branch, so every push there is published.

Locally, open `index.html` in a browser. It works straight from disk; no server or build step is needed. To serve it instead (for example, to reach it from a phone on the same network):

```sh
python3 -m http.server 8000
```

## Layout

```
index.html                  the gallery
experiments.js              the list the gallery reads (generated)
tools/build-index.js        regenerates experiments.js
experiments/
  001-escape-sequence/
    experiment.json         prompt, model, reasoning effort, notes
    index.html              the game
    cover.png               16:9 screenshot for the gallery
    src/, tools/            source and checks, if the game has any
```

## Add an experiment

1. Create `experiments/NNN-short-name/` using the next free number.
2. Put the playable game at `index.html` in that folder. It should run by opening the file, with relative paths only.
3. Add a 16:9 `cover.png`.
4. Write `experiment.json` (copy the one from `001-escape-sequence` and edit it).
5. Run `node tools/build-index.js`, then open `index.html` and check the new entry.

### `experiment.json`

| Field | Required | What it holds |
| --- | --- | --- |
| `id` | yes | The folder name, e.g. `001-escape-sequence`. |
| `title`, `tagline` | yes | Name and a one-line premise. |
| `date` | yes | `YYYY-MM-DD`, the day the first prompt was given. |
| `model` | yes | `{ "name": "...", "id": "..." }` |
| `reasoning_effort` | yes | The effort setting of the session, e.g. `xhigh`. Write `unknown` if it cannot be established. |
| `prompts` | yes | In order. The first entry is the original prompt; later entries are follow-ups that changed the game. Each has `text` (verbatim) and may have `minutes` (time from that prompt to the reply) and `result` (what the follow-up changed). |
| `play`, `cover` | yes | File names inside the folder. |
| `harness` | no | The tool the model ran in, e.g. `Claude Code` or `Codex`. |
| `cover_alt` | no | Description of the cover image. |
| `controls` | no | List of `{ "input": "...", "how": "..." }`. |
| `built` | no | Paragraphs describing what was made. |
| `checked`, `unchecked` | no | What the model verified, and what it did not. |
