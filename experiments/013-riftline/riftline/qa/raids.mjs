import { Policy } from './policy.mjs';
import { Battle } from '../src/battle.js';
import { Commander } from '../src/commander.js';
import { BOTS, MAPS, STYLES, skirmish, STEP } from '../src/rules.js';
import assert from 'node:assert/strict';

// Compare identical games with and without a dedicated raider. Park the
// opening scout by the ore. A second strategy always replaces the raider.
const rounds = Number(process.argv[2] || 90);
const results = [];
for (let rank = 0; rank < BOTS.length; rank++) {
  for (const tactic of ['relays', 'collect', 'opening raid', 'camp']) {
    let wins = 0,
      duration = 0,
      interrupted = 0,
      against = 0,
      ore = 0;
    for (let n = 0; n < rounds; n++) {
      const cfg = skirmish(
        { map: n % MAPS.length, bot: rank, power: Math.floor(n / 3) % 3, style: STYLES[n % 5] },
        n * 17479 + 93,
      );
      const g = new Battle(cfg);
      const blue = new Policy([2, 1], 'pressure', 'free', {
        pace: 1.6,
        focus: true,
        counter: true,
        power: true,
        crystal: tactic === 'collect',
      });
      const red = new Commander(1, rank, cfg.style, cfg.seed);
      const destination = g.map.crystals[1];
      let last = 0;
      while (g.winner < 0 && g.time < 193) {
        if (g.time >= last) {
          last = g.time + 1.6;
          const wants =
            (tactic === 'camp' && !g.units.some((u) => !u.team && u.goal === destination)) ||
            (tactic === 'opening raid' && !g.started);
          if (!(wants && g.deploy(0, 2, destination))) blue.think(g);
        }
        red.think(g);
        if (g.mineBlocked(1)) interrupted += STEP;
        if (g.mineBlocked(0)) against += STEP;
        assert.ok(g.started);
        g.step();
      }
      assert.notEqual(g.winner, -1);
      wins += +(g.winner === 0);
      duration += g.time;
      ore += g.sides[0].stats.ore;
    }
    const mean = (n) => +(n / rounds).toFixed(1);
    results.push({
      bot: BOTS[rank].name,
      tactic,
      games: rounds,
      winPct: mean(wins * 100),
      seconds: mean(duration),
      enemyOutage: mean(interrupted),
      blueOutage: mean(against),
      ore: mean(ore),
    });
  }
}
console.table(results);
