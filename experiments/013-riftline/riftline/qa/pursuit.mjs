import assert from 'node:assert/strict';
import { Battle } from '../src/battle.js';
import { MAPS, UNIT, CELLS, skirmish } from '../src/rules.js';

// Place a mutual pursuit on every ordered pair of legal starting hexes.
// Exclude one-sided matchups, such as a ground-only tank vs a gunship.
let total = 0,
  unresolved = 0;
for (const first of UNIT.keys())
  for (const second of UNIT.keys()) {
    if (!UNIT[first].hit[UNIT[second].type] || !UNIT[second].hit[UNIT[first].type]) continue;
    let cases = 0,
      missed = 0;
    for (const map of MAPS.keys()) {
      const config = skirmish({ map, mod: 3 }, 1);
      const can = new Battle(config),
        free = (id) => CELLS.filter((i) => can.passable(id, i));
      const blue = free(first),
        red = free(second);
      for (const left of blue)
        for (const right of red) {
          if (left === right) continue;
          const g = new Battle(config);
          const a = g.deploy(0, first, g.map.zones[0][0]),
            b = g.deploy(1, second, g.map.zones[2][0]);
          assert.ok(a && b, `Could not place test units on ${g.map.name}`);
          g.block.fill(null);
          g.block[(a.cell = left)] = a;
          g.block[(b.cell = right)] = b;
          g.order(0, a.id, right, b.id);
          g.order(1, b.id, left, a.id);
          while (g.tick < 240 && g.units.length === 2 && a.lastShot < 0 && b.lastShot < 0) g.step();
          cases++;
          if (g.units.length === 2 && a.lastShot < 0 && b.lastShot < 0) {
            if (!missed) console.log('No contact', map, first, second, left, right);
            missed++;
          }
        }
    }
    total += cases;
    unresolved += missed;
    console.log(UNIT[first].name, UNIT[second].name, { cases, missed });
  }
console.log({ total, unresolved });
assert.equal(unresolved, 0);
