# Starfisher

Open **index.html** in a browser. You can copy that one file anywhere. The art, music and game run locally, with no installation or internet connection.

## Your first cast

Someone on the radio needs a trail of stars to find their way home. Point into the water and click to send your star through a fish. The dotted line shows where it will bounce. When the star stops, aim again. After the last skip it comes back to the boat, picking up fish along the way.

Each of the five seas gives you two minutes of active fishing. Your first cast starts each timer. Reading the log, pausing, and choosing a charm take no time. The last cast gets to finish its return.

| Action | Controls |
| --- | --- |
| Aim and cast | Mouse click, or drag and release on a touchscreen |
| Cancel a drag | Release above the water |
| Rotate your aim | Left and Right, or A and D. Hold Shift for fine control |
| Select a moving fish | Up and Down |
| Cast from the keyboard | Space or Enter |
| Pause and resume | P or Escape |
| Catch log | L or the book button |
| Mute all sound | M or the speaker button |

Each full constellation draws out a rare visitor. Double the star goal for a golden sky. A fish on every skip earns a perfect cast, and the fourth fish in a single cast starts a bonus streak.

Use **Postcard** after the trip to save a PNG. The game remembers your catch log, best score, sound settings and cat in browser storage when the browser allows it. A trip in progress lasts until you close or reload the page.

## Source

The short Node scripts need no packages. Run `node build.mjs` to assemble the standalone and embedded editions from `src/`. Run `node test/check.mjs` to check the fishing rules, trajectories, timers and every charm combination.
