# Riftline

Riftline is a single-player, real-time tactics game for touchscreens. You command the blue Vanguard against the red Legion. Both armies spend the same supply, use the same units and have access to the same support power. The computer makes its own decisions on a timer. The fight on the title screen is a live exhibition and has no effect on your record.

## First battle

1. Choose **Open campaign**, then **Start mission** on First Contact. The clock waits for your first successful order.
2. Drag a Rover to A. Tap Rifle, then tap B to queue a second squad. You can also tap a card, then a relay, for the opening order. A blue strip marks the queued card. You can move the Rover while the factory works.
3. Hold more of A, B and C than the Legion to charge a shared missile. More units on a relay capture it. A split blue and red outline means equal forces are contesting it. The charge survives a change of control.
4. Hold the lead continuously for the final three seconds to fire. Breaking the lead resets the lock. Hit the enemy base twice to win. The first hit on your base gives you up to 25 emergency supply.

Tap a blue unit and a destination to move, or tap an enemy to pursue it. With nothing selected, tap a red unit to reveal its range. Gold strips identify the best cards to counter it. Red prices mean you need more supply. Stationary units fire automatically. You can command up to five units at once.

Green crystals grant 25 supply every 24 seconds. In Gold rush they grant 45 every 12 seconds. Park a unit there to gather each load, or move a fast Rover back to the fight and return for the next one. Occupying the enemy mine also reduces their income by 1.5 per second until they drive you out.

Support powers affect one hex and its neighbors. Hold your finger on the field to check the area before releasing. Use Pulse to force an enemy off a relay, Repair to save your front line or Surge to make a last-second push.

The shared charge advances twice as fast during the last minute. After three minutes, a shot in flight resolves before scoring. More hits win, then more time in the lead. An exact tie goes to the next leader.

## On iPhone Duo

Open the private game link in Safari while signed in to the owning account. For app-style play use **Share → Add to Home Screen**, enable **Open as Web App**, then tap **Add**. [Apple’s web app instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27) cover alternate tab layouts.

The board rotates with the available space. On the inner display, **Battle layout** in **Settings** offers three choices.

- **Auto** uses two panels when the browser reports a partial fold. It uses the full screen on browsers without posture information.
- **Flat** keeps the battlefield and deck together.
- **Folded** places the board on the left in book orientation or above the controls in tabletop orientation. Pause, results and in-battle reference panels stay on the controls side. The cover screen and narrow split windows always use compact controls.

You can change game speed, cap drawing at 30 frames per second, reduce motion, use extra team symbols and toggle music, voice and effects independently. Pause to open **How to play** or inspect your available units in the **Armory**. Tap an information button for the details behind a rule, weapon or objective.

## Keep playing

The nine campaign missions award a star for victory, a star for keeping your base undamaged, and a star for a special objective. Stars can be collected across separate victories. Tap the mission name to replay any unlocked mission. Select your portrait on the home screen to see **Progress**.

Skirmish lets you pick a map, difficulty, support power and rule. Try **Veteran** for tactical pressure or **Ace** for the fastest reactions. Ace sends raiders, tries to take back a blocked mine and can bring a scout back from a mine to contest the lock. The daily challenge changes at midnight UTC and tracks your fastest win and streak. A battle already in progress keeps its original map and rules.

Copy the address from Skirmish to share a setup. The address also remembers a selected mission or Armory unit across reloads. Links respect local mission locks. Opening a link leaves any saved battle intact.

The game checkpoints commands and periodically saves during combat. Use **Save and exit** on the pause screen to leave a match. Starting a replacement match asks first. Resuming in another window on the same origin retires the original window’s checkpoint. A battle saved by the first release keeps its original terrain and crystal rules for that battle. Saves belong to the current browser and site, with no cloud sync. A Home Screen app, Safari tab and standalone HTML file can have independent storage. Start in the place you intend to keep playing. Clearing website data can remove progress.

The hosted build requests an offline cache after the first successful load. Open it once online and let its assets load completely. Browser storage policies, sign-in and cache eviction can affect offline availability. The portable HTML contains all assets and runs directly in a browser that permits local JavaScript. Mail and Files previews may suppress scripts.

## Desktop controls

Use a mouse in place of touch. Keys 1–6 select units, Q selects support, and A, B or C sends the current order to a relay. P or Space pauses. Escape clears a selection, cancels a queued order or opens pause.

## Build and verify

The release was built with Node.js 24 and npm. The bundler is esbuild. The optional art tools use @napi-rs/canvas. Gameplay has no runtime dependency on a package manager, game server, ad service, analytics or remote artwork.

```sh
npm ci
npm test
npm run build -- --standalone
npm run balance -- 400
npm run objectives
npm run daily
```

The web app goes into `dist/`. The new entry point is `play.html`. It bypasses older cached menus while keeping saves on the same origin. The default `index.html` and previous `command.html` links still work. The portable version goes one directory above the project as `Riftline.html`. Serve the web app over HTTPS for installation and offline caching.

The fixed-step simulation lives in [battle.js](src/battle.js). [rules.js](src/rules.js) defines units, maps, missions and daily seeds. [commander.js](src/commander.js) makes the enemy’s decisions. [match.js](src/match.js) coordinates time, input and checkpoints. [Field](src/field.js), [theater](src/theater.js), [formations](src/formation.js) and [effects](src/effects.js) render each battle. Unit animation frames are baked from 3D models ahead of time to reduce work on the phone. [layout.js](src/layout.js) handles device posture and the manual override.

See the [playtest report](PLAYTEST.md) for reproducible checks and limitations, and [artwork notes](ARTWORK.md) for asset paths and generation prompts.
