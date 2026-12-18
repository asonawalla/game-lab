# Portus

Open [index.html](index.html) in a modern browser to play. That one file includes the entire game, so you can copy it to another computer and play offline. No installation or server is needed.

You have ten days at the Roman harbor of Portus in AD 120. Pack a barge each day to keep Rome supplied. The campaign is designed for about ten minutes, with no time limit.

## On the quay

1. Drag a load onto the deck, or tap the load and then a square. Select it again to rotate it. Leave the rope posts clear.
2. Fit every load to enable **Set sail**. Cover the three coins for a perfect delivery. You can move cargo, undo mistakes or ask for a free **Hint**. **Apply** carries out the suggested move.
3. Listen to the crew after each delivery. They give clues for five questions. Each correct answer earns a wax seal and you can always continue after a miss.

Open the book to explore the routes from Gades, Carthage and Alexandria. The journal also holds each completed day's story, a historical note and a source. After day ten you can replay individual days to collect missing coins or seals. Only your best results count.

**Keyboard** — Choose cargo with **1–6**. Use the **arrow keys** to aim, **R** to rotate, **Enter** to place or lift and **Esc** to deselect. **Z** undoes, **H** shows or applies a hint and **S** sets sail. Press **J** for the journal, **M** for sound or **?** for help.

Progress stays in this browser when local storage is available. Some embedded viewers and private browsing modes restrict saving. Keep the tab open in those cases. The game runs on input, with short animations and sound effects. It honors reduced motion. Only the optional external reading links need an internet connection.

## History and illustration

The people, deliveries, puzzles and rewards are fictional. The historical setting draws on [Rome’s Imperial Port](https://archaeology.org/issues/online/collection/rome-portus-rise-of-empire/), [The port system of Rome](https://www.navigareilterritorio.it/en/the-port-system-of-rome/) and [Trash Talk](https://archaeology.org/issues/online/features/trash-talk/). More sources are linked in the game and in [the story file](src/story.mjs). The map illustrates [ancient trading ports](https://www.ancientportsantiques.com/ancient-trade/ancient-trade-hubs/) with approximate routes over a simplified modern [Natural Earth coastline](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/).

The six original illustrations were generated with the built-in ImageGen tool and encoded as WebP. See the [artwork prompts](art/prompts.md) for the [harbor](art/harbor.webp), [sunset](art/dusk.webp), [barge](art/barge.webp), [cargo and rewards](art/icons.webp), [parchment](art/paper.webp) and [crew](art/people.webp). The embedded fonts are [Cinzel](fonts/Cinzel-OFL.txt) and [Source Sans 3](fonts/SourceSans3-OFL.txt), both under the SIL Open Font License.

## Editing and checks

The editable game is in [src](src/). With Node.js 20 or later, run these commands from this folder.

- `node tools/build.mjs --inline` rebuilds the standalone game and [the compact edition](output/inline.html). The compact edition uses smaller illustrations and a fixed height of 844 pixels for embedding.
- `node tools/verify.mjs` enumerates the solutions to each puzzle and checks hints from 2,000 sample boards.
- `node tools/browser-check.mjs` runs the campaign offline in a single Chromium tab at a time. This optional test requires Playwright and Chromium. Add `--sizes` to check 36 viewport sizes or `--inline` to play through the compact edition.
