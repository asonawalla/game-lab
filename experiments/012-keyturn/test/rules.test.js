import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../game/src/sim/sim.js';
import { cellAt, dist, NEIGHBORS, WITHIN } from '../game/src/sim/hex.js';
import { UNITS, COMBAT_UNITS, COMMANDERS, RULES } from '../game/src/sim/data.js';

const mk = (map = 'flats', c0 = 'voss', c1 = 'voss') => {
  const s = new Sim({ map, seed: 5, sides: [{ deck: COMBAT_UNITS, commander: c0 }, { deck: COMBAT_UNITS, commander: c1 }] });
  for (const d of s.s.sides) { d.credits = 400; d.abilityCd = 0; for (const k in d.structures) d.structures[k] = 1; }
  s.s.silo.t = 1e6; return s;
};
const at = (c, r) => cellAt(c, r);
const has = (s, type) => s.events.filter((e) => e.type === type);

test('orbital lance hurts enemies after its delay and spares friends', () => {
  const s = mk(); const c = at(5, 6);
  const mine = s._spawn(0, 'bastion', at(4, 6)), hit = s._spawn(1, 'colossus', c), edge = s._spawn(1, 'harvester', at(6, 6));
  hit.stun = edge.stun = mine.stun = 99; edge.order = { k: 'idle' };
  assert.ok(s.issue(0, { t: 'ability', cell: c }).ok);
  s.run(COMMANDERS.voss.delay - 0.2); assert.equal(hit.hp, hit.maxHp);
  s.run(0.4); assert.ok(Math.abs(hit.maxHp - hit.hp - COMMANDERS.voss.dmg) < 1); assert.ok(Math.abs(edge.maxHp - edge.hp - COMMANDERS.voss.edge) < 1); assert.equal(mine.hp, mine.maxHp);
  assert.equal(s.issue(0, { t: 'ability', cell: c }).reason, 'cooldown');
});
test('repair, blackout, drop pod, overdrive and lockout do what their cards say', () => {
  let s = mk('flats', 'okoro'); let u = s._spawn(0, 'bastion', at(4, 6)); u.hp = 100; s.issue(0, { t: 'ability', cell: at(5, 6) }); s.run(4.2);
  assert.ok(u.hp > 100 + u.maxHp * 0.44 && u.hp < 100 + u.maxHp * 0.52, 'repair ' + u.hp);
  s = mk('flats', 'halloran'); const tank = s._spawn(1, 'bastion', at(5, 6)), inf = s._spawn(1, 'rifle', at(4, 6)); s.issue(0, { t: 'ability', cell: at(5, 6) }); s.run(0.8);
  assert.ok(tank.stun > 4 && inf.stun > 1 && inf.stun < 1.6); s.issue(1, { t: 'move', ids: [tank.id], cell: at(9, 6) }); s.run(2); assert.equal(tank.cell, at(5, 6)); s.run(8); assert.notEqual(tank.cell, at(5, 6));
  s = mk('flats', 'rook'); s.issue(0, { t: 'ability', cell: at(8, 6) }); s.run(1.6); const p = s.army(0)[0]; assert.equal(p.type, 'rifle'); assert.equal(p.rank, 1); assert.equal(p.cell, at(8, 6));
  s = mk('flats', 'drey'); u = s._spawn(0, 'colossus', at(1, 6)); s.issue(0, { t: 'move', ids: [u.id], cell: at(9, 6) }); s.issue(0, { t: 'ability', cell: -1 }); s.run(6); const fast = dist(at(1, 6), u.cell); assert.ok(fast >= 6, 'overdrive ' + fast);
  s = mk('flats', 'sable'); const k = s.s.keys[1]; k.owner = 1; const g = s._spawn(1, 'rifle', k.cell); s.issue(0, { t: 'ability', cell: k.cell }); assert.equal(k.owner, -1); s.run(6); assert.equal(k.owner, -1); s.run(4); assert.equal(k.owner, 1); assert.ok(g);
  assert.equal(mk('flats', 'sable').issue(0, { t: 'ability', cell: at(0, 1) }).reason, 'key');
});
test('aircraft cannot turn keys; runners turn them fast; a stunned unit cannot', () => {
  const s = mk(); const [a, b, c] = s.s.keys;
  s._spawn(0, 'wasp', a.cell); s._spawn(0, 'runner', b.cell); const z = s._spawn(0, 'rifle', c.cell); z.stun = 2;
  s.run(0.5); assert.equal(b.owner, 0); s.run(1.2); assert.equal(a.owner, -1); assert.equal(c.owner, -1); s.run(2.2); assert.equal(c.owner, 0);
});
test('cover and Aegis reduce damage; Aegis does not stack', () => {
  const s = mk('quarry'); const cover = s.map.terrain.findIndex((t) => t === '+'), r = s._spawn(1, 'rifle', cover);
  assert.ok(Math.abs(s.armor(r) - RULES.cover) < 1e-9);
  const n = NEIGHBORS[cover].filter((c) => s.free(c)); s._spawn(1, 'aegis', n[0]); assert.ok(Math.abs(s.armor(r) - RULES.cover * RULES.aegis) < 1e-9); s._spawn(1, 'aegis', n[1]); assert.ok(Math.abs(s.armor(r) - RULES.cover * RULES.aegis) < 1e-9);
});
test('howitzer shells land where they were aimed', () => {
  const s = mk(); const gun = s._spawn(0, 'longbow', at(3, 6)), v = s._spawn(1, 'dingo', at(7, 6)); s.issue(0, { t: 'attack', ids: [gun.id], target: v.id });
  while (!has(s, 'fire').some((e) => e.id === gun.id)) s.step();
  s.issue(1, { t: 'move', ids: [v.id], cell: at(10, 2) }); const before = v.hp; s.run(1.4); assert.ok(before - v.hp < UNITS.longbow.dmg * 0.6, 'moved clear of the shell');
});
test('crates pay once and come back; harvesters pay while alive', () => {
  const s = mk(); s.s.sides[0].credits = 0; s.s.sides[1].credits = 0; s.s.crate.t = 0.1; s.run(0.2); const c = s.s.crate.cell; assert.ok(c >= 0);
  s._spawn(0, 'rifle', c); s.run(0.1); assert.ok(s.s.sides[0].credits > RULES.crate.credits - 1); assert.equal(s.s.crate.cell, -1);
  const base = s.incomeRate(1); const h = s._spawn(1, 'harvester', WITHIN[1][s.map.bases[1]].find((q) => s.free(q))); s.run(10); assert.ok(h.working); assert.ok(s.incomeRate(1) > base + 1.5); s.hurt(h, 1e6, 0, 0); s.run(0.1); assert.ok(s.incomeRate(1) < base + 1);
});
test('kills promote, retreating repairs, and orders to occupied hexes settle beside them', () => {
  const s = mk(); const t = s._spawn(0, 'bastion', at(5, 6)); s.hurt(s._spawn(1, 'colossus', at(9, 2)), 1e6, 0, t.id); assert.equal(t.rank, 2); assert.ok(t.maxHp > UNITS.bastion.hp * 1.2);
  t.hp = 100; s.issue(0, { t: 'move', ids: [t.id], cell: WITHIN[1][s.map.bases[0]].find((q) => s.free(q)) }); s.run(20); assert.ok(t.hp > t.maxHp * 0.5, 'repaired ' + t.hp);
  const a = s._spawn(0, 'rifle', at(5, 6)), b = s._spawn(0, 'rifle', at(8, 6)); s.issue(0, { t: 'move', ids: [b.id], cell: a.cell }); s.run(8); assert.equal(dist(a.cell, b.cell), 1); assert.equal(b.order.k, 'idle');
});
test('two columns can pass each other in a one-hex corridor', () => {
  const s = mk('icebreak'); const L = s._spawn(0, 'bastion', at(1, 4)), R = s._spawn(0, 'bastion', at(9, 4));
  s.issue(0, { t: 'move', ids: [L.id], cell: at(9, 4) }); s.issue(0, { t: 'move', ids: [R.id], cell: at(1, 4) }); s.run(30); assert.ok(dist(L.cell, at(9, 4)) <= 1 && dist(R.cell, at(1, 4)) <= 1, 'they passed');
});
test('queue builds the structure, then deploys, and can be cancelled', () => {
  const s = new Sim({ map: 'flats', seed: 1, sides: [{ deck: COMBAT_UNITS }, {}] }); s.issue(0, { t: 'queue', unit: 'bastion', to: at(5, 6) }); s.run(1); assert.ok(s.s.sides[0].structures.factory > 0);
  s.run(25); assert.equal(s.army(0)[0]?.type, 'bastion'); assert.equal(s.s.sides[0].queue, null);
  s.issue(0, { t: 'queue', unit: 'colossus' }); s.issue(0, { t: 'queue', unit: null }); s.run(40); assert.equal(s.army(0).length, 1);
});
test('units on the base win the match without a missile', () => {
  const s = mk(); const b = s.map.bases[1]; for (const c of WITHIN[2][b].filter((q) => s.free(q)).slice(0, 8)) s._spawn(0, 'bastion', c); s.issue(0, { t: 'attack', ids: s.army(0).map((u) => u.id), target: 'base' });
  s.run(60); assert.equal(s.s.over?.winner, 0); assert.equal(s.s.over.reason, 'units');
});
