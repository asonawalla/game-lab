import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../game/src/sim/sim.js';
import { MAPS, getMap } from '../game/src/sim/maps.js';
import { CELLS, NEIGHBORS, mirror, dist } from '../game/src/sim/hex.js';
import { UNITS, COMBAT_UNITS, COMMANDERS, STRUCTURES, RULES } from '../game/src/sim/data.js';

const mk = (o = {}) => new Sim({ map: 'proving', seed: 7, ...o });
const rich = (s) => { for (const d of s.s.sides) { d.credits = 400; for (const k in d.structures) d.structures[k] = 1; } return s; };

test('maps are sound, mirrored, and fully connected on foot', () => {
  for (const m of MAPS) {
    const g = getMap(m.id);
    assert.equal(g.keys.length % 2, 1, m.id + ' needs an odd number of keys');
    assert.ok(g.silo >= 0 && g.bases.length === 2 && g.fields[0].length === 2 && g.fields[1].length === 2, m.id);
    for (let i = 0; i < CELLS; i++) assert.equal(g.blocked[i], g.blocked[mirror(i)], m.id + ' symmetry');
    const seen = new Set(), q = [NEIGHBORS[g.bases[0]].find((c) => !g.blocked[c])];
    while (q.length) { const c = q.pop(); if (seen.has(c) || g.blocked[c]) continue; seen.add(c); q.push(...NEIGHBORS[c]); }
    for (const c of [...g.keys, ...g.crates, ...g.fields[0], ...g.fields[1], NEIGHBORS[g.bases[1]].find((c) => !g.blocked[c])]) assert.ok(seen.has(c), `${m.id}: cell ${c} unreachable`);
  }
});

test('a unit walks to a key, turns it, and the leader launches', () => {
  const s = rich(mk());
  const key = s.map.keys[0];
  const r = s.issue(0, { t: 'deploy', unit: 'rifle', to: key });
  assert.ok(r.ok);
  s.run(15);
  assert.equal(s.s.keys[0].owner, 0);
  s.run(RULES.firstTimer + RULES.flight - 14);
  assert.equal(s.s.sides[1].baseHp, RULES.baseHp - RULES.missileDmg);
  s.run(RULES.nextTimer + RULES.flight + 1);
  assert.equal(s.s.over.winner, 0);
  assert.equal(s.s.over.reason, 'missile');
});

test('no majority holds the launch until someone breaks the tie', () => {
  const s = rich(mk());
  s.run(RULES.firstTimer + 5);
  assert.equal(s.s.silo.phase, 'deadlock');
  s.issue(1, { t: 'deploy', unit: 'runner', to: s.map.keys[0] });
  s.s.sides[1].deck.push('runner');
  assert.ok(s.issue(1, { t: 'deploy', unit: 'runner', to: s.map.keys[0] }).ok);
  s.run(12);
  assert.equal(s.s.sides[0].baseHp, RULES.baseHp - RULES.missileDmg);
});

test('same seed and commands give the same match; saves resume exactly', () => {
  const play = (hop) => {
    let s = rich(mk({ seed: 99 }));
    for (let i = 0; i < 1200; i++) {
      if (i % 60 === 0) for (const d of [0, 1]) s.issue(d, { t: 'deploy', unit: ['rifle', 'bastion', 'wasp'][(i / 60) % 3], to: (i * 7 + d * 31) % CELLS });
      if (hop && i % 97 === 0) s = Sim.restore(s.serialize());
      s.step();
    }
    return s.serialize();
  };
  const a = play(false);
  assert.equal(a, play(false));
  assert.equal(a, play(true));
});

test('every unit can fight what its table says, and counters actually win', () => {
  // Equal credits, starting three hexes apart in the open.
  const duel = (a, b, na, nb) => {
    const s = rich(new Sim({ map: 'flats', seed: 3, sides: [{ deck: COMBAT_UNITS }, { deck: COMBAT_UNITS }] }));
    s.s.silo.t = 1e6;
    const L = [47 - 2, 47 - 2 - 11, 47 - 2 + 10, 47 - 3], R = L.map(mirror);
    for (let i = 0; i < na; i++) s._spawn(0, a, L[i]);
    for (let i = 0; i < nb; i++) s._spawn(1, b, R[i]);
    for (let i = 0; i < 1200; i++) {
      if (i % 20 === 0) for (const side of [0, 1]) for (const u of s.army(side)) {
        const e = s.army(1 - side).filter((v) => s.canTarget(u, v)).sort((p, q) => dist(p.cell, u.cell) - dist(q.cell, u.cell))[0];
        if (e && u.order.k === 'idle' && !u.target) s.issue(side, { t: 'attack', ids: [u.id], target: e.id });
      }
      s.step();
      if (!s.army(0).length || !s.army(1).length) break;
    }
    const val = (sd, t) => s.army(sd).reduce((x, u) => x + u.hp / u.maxHp, 0) * UNITS[t].cost;
    return val(0, a) - val(1, b);
  };
  const beats = [['rifle', 'rocket', 3, 2], ['rocket', 'bastion', 2, 1], ['scorcher', 'rifle', 3, 4], ['dingo', 'rocket', 1, 1], ['kestrel', 'bastion', 1, 1], ['hailstorm', 'kestrel', 3, 2], ['swift', 'kestrel', 3, 2], ['bastion', 'dingo', 2, 3], ['hailstorm', 'wasp', 1, 1]];
  for (const [a, b, na, nb] of beats) assert.ok(duel(a, b, na, nb) > 0, `${na} ${a} should beat ${nb} ${b}: ${duel(a, b, na, nb).toFixed(0)}`);
});
