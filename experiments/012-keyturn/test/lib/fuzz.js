// One shard of the invariant fuzz. Shards run as separate files so node runs them in parallel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../../game/src/sim/sim.js';
import { MAPS } from '../../game/src/sim/maps.js';
import { CELLS, dist } from '../../game/src/sim/hex.js';
import { UNITS, COMBAT_UNITS, COMMANDERS, RULES } from '../../game/src/sim/data.js';

const rich = (s) => { for (const d of s.s.sides) { d.credits = 400; for (const k in d.structures) d.structures[k] = 1; } return s; };

export function fuzz(from, to) {
test(`fuzz ${from}-${to}: random orders never break the invariants`, () => {
  for (let seed = from; seed <= to; seed++) {
    const all = [...COMBAT_UNITS, 'harvester'];
    let r = seed * 7919; const rnd = (n) => { r = (r * 1103515245 + 12345) & 0x7fffffff; return (r >> 8) % n; };
    const cm = Object.keys(COMMANDERS);
    const s = rich(new Sim({ map: MAPS[seed % MAPS.length].id, seed, sides: [{ deck: COMBAT_UNITS, commander: cm[seed % 6] }, { deck: COMBAT_UNITS, commander: cm[(seed + 3) % 6] }] }));
    for (let i = 0; i < 4000 && !s.s.over; i++) {
      for (const side of [0, 1]) {
        s.s.sides[side].credits = Math.max(s.s.sides[side].credits, 200);
        const mine = s.army(side), ids = mine.filter(() => rnd(3) === 0).map((u) => u.id);
        switch (rnd(24)) {
          case 0: case 1: s.issue(side, { t: 'deploy', unit: all[rnd(all.length)], to: rnd(3) ? rnd(CELLS) : undefined }); break;
          case 2: case 3: case 4: s.issue(side, { t: 'move', ids, cell: rnd(CELLS) }); break;
          case 5: { const e = s.army(1 - side); if (e.length) s.issue(side, { t: 'attack', ids, target: e[rnd(e.length)].id }); break; }
          case 6: s.issue(side, { t: 'attack', ids, target: 'base' }); break;
          case 7: s.issue(side, { t: 'ability', cell: rnd(CELLS) }); break;
          case 8: s.issue(side, { t: 'queue', unit: all[rnd(all.length)], to: rnd(CELLS) }); break;
          case 9: s.issue(side, { t: 'stop', ids }); break;
        }
      }
      s.step(); s.events.length = 0;
      const seen = [new Map(), new Map()];
      for (const u of s.s.units) {
        const L = UNITS[u.type].layer === 'air' ? 1 : 0;
        assert.ok(u.hp > 0 && u.hp <= u.maxHp + 1e-6 && Number.isFinite(u.hp), 'hp');
        for (const c of u.to >= 0 ? [u.from, u.to] : [u.from]) {
          assert.ok(s.passable(c, L), `seed ${seed} tick ${i}: ${u.type} on blocked cell`);
        }
        if (u.to < 0) { assert.ok(!seen[L].has(u.from), `seed ${seed} tick ${i}: two units parked on one cell`); seen[L].set(u.from, u.id); assert.equal(s.occ[L][u.from], u.id, `seed ${seed} tick ${i}: occupancy`); }
        else { assert.equal(dist(u.from, u.to), 1); assert.equal(s.occ[L][u.to], u.id, `seed ${seed} tick ${i}: destination not reserved`); }
      }
      for (const L of [0, 1]) for (let c = 0; c < CELLS; c++) if (s.occ[L][c]) assert.ok(s.byId.has(s.occ[L][c]), 'ghost occupant');
      for (const d of s.s.sides) assert.ok(d.credits >= 0 && d.credits <= RULES.creditCap && d.baseHp >= 0);
      assert.ok(s.army(0).length <= RULES.unitCap + 3);
    }
  }
});
}
