import { daily, MAPS, MODS, POWERS, STYLES } from '../src/rules.js';
import { Policy, play } from './policy.mjs';
import assert from 'node:assert/strict';

// Keep the first actual UTC seed for each daily combination. A future date
// can still play out differently even when the four setup choices match.
const total = MAPS.length * (MODS.length - 1) * POWERS.length * STYLES.length;
const variants = new Map();
for (let i = 0; i < 30000 && variants.size < total; i++) {
  const config = daily(new Date(Date.UTC(2026, 11, 26 + i)));
  const key = [config.map, config.mod, config.power, config.style].join('/');
  if (!variants.has(key)) variants.set(key, config);
}
assert.equal(variants.size, total);
function* players() {
  for (const pace of [2, 1, 3])
    for (const types of [
      [2, 1],
      [0, 2],
      [1, 2],
      [2, 0, 1],
    ])
      for (const focus of [true, false])
        for (const crystal of [true, false])
          for (const which of ['free', 'near', 'center'])
            yield new Policy(types, 'pressure', which, { pace, focus, crystal, counter: true, power: true });
}
let trials = 0,
  slowest = 0;
for (const config of variants.values()) {
  let won = false,
    attempts = 0;
  for (const pilot of players()) {
    const game = play(config, pilot);
    attempts++;
    trials++;
    assert.ok(!game.stall, 'Stalled on ' + config.date);
    if (game.won) {
      won = true;
      break;
    }
  }
  assert.ok(won, 'No winning sample on ' + config.date);
  slowest = Math.max(slowest, attempts);
}
console.log({ winnableVariants: variants.size, trials, maxAttempts: slowest });
