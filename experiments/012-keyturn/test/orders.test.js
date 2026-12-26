import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../game/src/sim/sim.js';
import { Match } from '../game/src/match.js';
import { Tutorial } from '../game/src/tutorial.js';
import { cellAt, dist, WITHIN, NEIGHBORS } from '../game/src/sim/hex.js';
import { COMBAT_UNITS, UNITS, RULES } from '../game/src/sim/data.js';

const cfg = (map = 'flats') => ({ map, seed: 5, sides: [{ deck: COMBAT_UNITS }, { deck: COMBAT_UNITS }] });
const rich = (s) => { for (const d of s.s.sides) { d.credits = 400; for (const k in d.structures) d.structures[k] = 1; } s.s.silo.t = 1e6; return s; };
const mk = (map) => rich(new Sim(cfg(map)));
const at = cellAt;
// Runs until `until` holds, recording the cells a unit walks through.
const walk = (s, u, secs, until = () => false) => { const path = [u.from]; for (let i = 0; i < secs * 20 && !until(); i++) { s.step(); if (u.from !== path.at(-1)) path.push(u.from); } return path; };
const turnsBack = (p) => p.filter((c, i) => i > 1 && c === p[i - 2]).length;

test('killing the enemy on a key is followed by taking the key', () => {
  const s = mk(); const k = s.s.keys[2]; k.owner = 1;
  const v = s._spawn(1, 'rifle', k.cell), us = [at(2, 4), at(2, 3), at(1, 5)].map((c) => s._spawn(0, 'bastion', c));
  assert.ok(s.issue(0, { t: 'attack', ids: us.map((u) => u.id), target: v.id }).ok);
  s.run(25); assert.ok(!s.unit(v.id)); assert.equal(k.owner, 0, 'key taken');
  assert.equal(us.filter((u) => u.cell === k.cell).length, 1); assert.ok(us.every((u) => u.order.k === 'idle'));
});
test('when the enemy leaves the key, one unit takes it and the rest keep after it', () => {
  const s = mk(); const k = s.s.keys[2]; k.owner = 1; const v = s._spawn(1, 'colossus', k.cell);
  const us = [at(3, 3), at(3, 5)].map((c) => s._spawn(0, 'rifle', c)); s.issue(0, { t: 'attack', ids: us.map((u) => u.id), target: v.id }); s.run(0.5);
  s.issue(1, { t: 'move', ids: [v.id], cell: at(9, 4) }); for (let i = 0; i < 200 && k.owner !== 0; i++) s.step();
  assert.equal(k.owner, 0); assert.ok(us.some((u) => u.order.k === 'attack' && u.order.id === v.id) || us.length > s.army(0).length);
});
test('a move onto a key that an enemy is just leaving still ends on the key', () => {
  const s = mk(); const k = s.s.keys[2], v = s._spawn(1, 'dingo', k.cell), u = s._spawn(0, 'aegis', at(1, 4));
  s.issue(0, { t: 'move', ids: [u.id], cell: k.cell }); s.run(3); s.issue(1, { t: 'move', ids: [v.id], cell: at(10, 4) }); s.run(7); assert.equal(u.cell, k.cell); assert.equal(k.owner, 0);
});
test('a fresh unit relieves the guard on a key, and squads only relieve a hurt one', () => {
  const s = mk(); const k = s.s.keys[2]; k.owner = 0; const old = s._spawn(0, 'rifle', k.cell), fresh = s._spawn(0, 'bastion', at(2, 4));
  s.issue(0, { t: 'move', ids: [fresh.id], cell: k.cell, relief: true }); s.run(5); assert.equal(fresh.cell, k.cell); assert.equal(dist(old.cell, k.cell), 1); assert.equal(k.owner, 0);
  const more = [at(2, 3), at(2, 5)].map((c) => s._spawn(0, 'rocket', c)); s.issue(0, { t: 'move', ids: more.map((u) => u.id), cell: k.cell, relief: true }); s.run(5); assert.equal(fresh.cell, k.cell);
  fresh.hp = 100; s.issue(0, { t: 'move', ids: more.map((u) => u.id), cell: k.cell, relief: true }); s.run(5); assert.notEqual(fresh.cell, k.cell); assert.ok(more.some((u) => u.cell === k.cell));
});
test('parked friends and distant enemies do not send a unit on a detour', () => {
  const s = mk('icebreak'); s._spawn(0, 'bastion', at(4, 4)); // idle in the middle lane
  const u = s._spawn(0, 'rifle', at(2, 4)); const goal = at(3, 6), direct = s.pathTo(u, at(6, 2)).length;
  s.issue(0, { t: 'move', ids: [u.id], cell: at(6, 2) }); const p = walk(s, u, 20, () => u.order.k === 'idle');
  assert.ok(p.length - 1 <= dist(at(2, 4), at(6, 2)) + 3, `took ${p.length - 1} steps`); assert.equal(turnsBack(p), 0); assert.ok(direct && goal);
});
test('a squad can file past a friend holding a key in a gate, and the guard goes back to its post', () => {
  const s = mk('spine'); const gate = s.s.keys.find((k) => k.cell === at(5, 0)); gate.owner = 0; const guard = s._spawn(0, 'bastion', gate.cell);
  const u = s._spawn(0, 'rifle', at(3, 0)); s.issue(0, { t: 'move', ids: [u.id], cell: at(7, 0) }); s.run(14);
  assert.equal(u.cell, at(7, 0)); assert.equal(guard.cell, gate.cell); assert.equal(gate.owner, 0);
});
test('crowds of friends sort themselves out: everyone arrives, nobody dances', () => {
  for (const map of ['flats', 'spine', 'quarry', 'shelf']) {
    const s = mk(map); const cells = WITHIN[2][s.map.bases[0]].filter((c) => s.free(c)).slice(0, 8), us = cells.map((c, i) => s._spawn(0, ['rifle', 'bastion', 'rocket', 'dingo'][i % 4], c));
    const goal = s.map.keys.reduce((a, b) => (dist(b, s.map.silo) < dist(a, s.map.silo) ? b : a)); s.issue(0, { t: 'move', ids: us.map((u) => u.id), cell: goal });
    const paths = us.map((u) => [u.from]); for (let i = 0; i < 24 * 20; i++) { s.step(); us.forEach((u, j) => { if (u.from !== paths[j].at(-1)) paths[j].push(u.from); }); }
    assert.ok(us.every((u) => dist(u.cell, goal) <= 4), map + ' arrived'); assert.ok(us.every((u) => u.order.k === 'idle'), map + ' settled');
    assert.ok(paths.reduce((n, p) => n + turnsBack(p), 0) <= 2, map + ' dithering ' + paths.map(turnsBack));
  }
});
test('units sent at the base shoot whoever shoots back first', () => {
  const s = mk(); const b = s.map.bases[1], spots = WITHIN[2][b].filter((c) => s.free(c) && dist(c, b) === 2);
  const mine = s._spawn(0, 'bastion', spots[0]), foe = s._spawn(1, 'bastion', NEIGHBORS[spots[0]].find((c) => s.free(c))); s.issue(0, { t: 'attack', ids: [mine.id], target: 'base' });
  const hp = s.s.sides[1].baseHp; s.run(1.2); assert.ok(foe.hp < foe.maxHp); assert.equal(s.s.sides[1].baseHp, hp); s.hurt(foe, 1e6, 0, 0); s.run(3); assert.ok(s.s.sides[1].baseHp < hp);
});
test('one flak track beats one gunship or one bomber, and a Dingo guts a harvester', () => {
  for (const foe of ['kestrel', 'anvil', 'wasp', 'swift']) {
    const s = mk(); const h = s._spawn(0, 'hailstorm', at(4, 6)), v = s._spawn(1, foe, at(9, 6)); s.issue(1, { t: 'attack', ids: [v.id], target: h.id }); s.run(20);
    assert.ok(s.unit(h.id) && !s.unit(v.id), 'hailstorm beats ' + foe);
  }
  const s = mk(); const h = s._spawn(1, 'harvester', at(5, 6)), d = s._spawn(0, 'dingo', at(4, 6)); h.order = { k: 'idle' }; s.issue(0, { t: 'attack', ids: [d.id], target: h.id }); s.s.sides[0].credits = 0;
  let t = 0; while (s.unit(h.id) && t < 60) { s.step(); t += 0.05; } assert.ok(t > 9 && t < 22, 'took ' + t); assert.ok(UNITS.harvester.hp && RULES.harvester.bounty > 0);
});
test('the side a missile hits gets its reserves, and the next clock varies within its limits', () => {
  const seen = new Set();
  for (let seed = 1; seed < 9; seed++) {
    const s = new Sim({ ...cfg(), seed }); s.s.keys[0].owner = 0; s.s.silo.t = 0.1; s.s.sides[1].abilityCd = 20; s.run(RULES.flight + 0.3);
    assert.ok(s.events.some((e) => e.type === 'reserves' && e.side === 1)); assert.ok(s.s.sides[1].credits - s.s.sides[0].credits > RULES.reserves - 1); assert.equal(s.s.sides[1].abilityCd, 0);
    assert.ok(Math.abs(s.s.silo.total - RULES.nextTimer) <= RULES.nextSpread); seen.add(s.s.silo.total);
  }
  assert.ok(seen.size > 2);
});
test('the reserves tell how much they really came to, and nothing when nothing changed', () => {
  const after = (credits, abilityCd) => { const s = mk(); s.s.keys[0].owner = 0; s.s.silo.t = 0.1; s.run(RULES.flight - 0.5); Object.assign(s.s.sides[1], { credits, abilityCd }); s.run(1); const e = s.events.find((q) => q.type === 'reserves'); return e && [e.credits, e.power]; };
  assert.deepEqual(after(100, 20), [RULES.reserves, true]); assert.deepEqual(after(100, 0), [RULES.reserves, false]);
  assert.deepEqual(after(RULES.creditCap, 20), [0, true]); assert.equal(after(RULES.creditCap, 0), undefined);
  const [some, power] = after(RULES.creditCap - 35, 20); assert.ok(some > 25 && some <= 35, 'got ' + some); assert.ok(power);
});

const game = () => { const m = new Match({ cfg: cfg() }); rich(m.sim); return m; };
test('after lining up a card, the next tap on the board sends that unit, not the old squad', () => {
  const m = game(); const old = m.sim._spawn(0, 'rifle', at(2, 4)); m.select([old.id]); m.me.credits = 10;
  const said = []; m.on('notice', (n) => said.push(n.k));
  m.playCard('bastion'); assert.equal(m.selection.size, 0); assert.equal(m.mode.k, 'dest'); m.playCard('bastion'); assert.equal(m.me.queue.unit, 'bastion', 'a nervous second tap changes nothing');
  m.tap(at(5, 6), 0); assert.equal(m.me.queue.to, at(5, 6)); assert.equal(old.order.k, 'idle'); assert.equal(m.mode, null);
  m.me.credits = 200; for (let i = 0; i < 300; i++) m.advance(0.05); const b = m.sim.army(0).find((u) => u.type === 'bastion'); assert.equal(b.cell, at(5, 6));
  m.me.credits = 0; m.playCard('rocket'); m.advance(0.25); m.advance(0.25); m.playCard('scorcher'); m.advance(0.25); m.advance(0.25); m.playCard('scorcher'); assert.deepEqual(said, ['queue-replaced', 'queue-cancelled']); assert.equal(m.me.queue, null);
});
test('a lined-up card nobody aimed arrives selected', () => {
  const m = game(); m.me.credits = 85; m.playCard('bastion'); for (let i = 0; i < 100; i++) m.advance(0.05); assert.equal(m.selection.size, 1); assert.equal(m.mode, null);
});
test('select all leaves key guards at their posts until it is tapped again', () => {
  const m = game(); const k = m.sim.s.keys[2]; k.owner = 0; const g = m.sim._spawn(0, 'rifle', k.cell), a = m.sim._spawn(0, 'rocket', at(2, 4)), b = m.sim._spawn(0, 'wasp', at(2, 5));
  m.selectAll(); assert.deepEqual([...m.selection].sort(), [a.id, b.id]); m.selectAll(); assert.equal(m.selection.size, 3); assert.ok(m.selection.has(g.id)); m.selectAll(); assert.equal(m.selection.size, 2);
});
test('a decided match cannot be paused, and still reports its result', () => {
  const m = game(); let done = null; m.on('finished', (r) => { done = r; }); m.sim.hurtBase(1, 1e6, 0, 'missile'); m.advance(0.05); m.pause('fold'); assert.equal(m.paused, false); for (let i = 0; i < 100; i++) m.advance(0.05); assert.equal(done?.winner, 0);
});
test('a match saved while two friends trade places resumes with both standing where they should', () => {
  let n = 0;
  for (const first of [0, 1]) for (let wait = 1; wait < 30; wait += 2) {
    let s = mk(); const k = s.s.keys[1]; k.owner = 0; const mkA = () => s._spawn(0, 'rifle', k.cell), mkB = () => s._spawn(0, 'bastion', at(4, 4));
    let guard, fresh; if (first) { guard = mkA(); fresh = mkB(); } else { fresh = mkB(); guard = mkA(); }
    s.issue(0, { t: 'move', ids: [fresh.id], cell: k.cell, relief: true }); for (let i = 0; i < wait; i++) s.step(); if (s.unit(guard.id).to >= 0) n++;
    s = Sim.restore(s.serialize()); s.run(5); const f = s.unit(fresh.id), g = s.unit(guard.id);
    assert.equal(s.occ[0][k.cell], f.id); assert.equal(s.occ[0][g.cell], g.id); assert.equal(s.free(k.cell), false);
  }
  assert.ok(n > 5, 'the swap was caught in the act');
});
test('a unit parked in cover lets friends past and steps back into cover', () => {
  const s = mk('quarry'); const spot = s.map.terrain.findIndex((t, c) => t === '+' && c < 47); const u = s._spawn(0, 'rocket', spot); s.run(3);
  const [a, b] = NEIGHBORS[spot].filter((c) => s.free(c)); const v = s._spawn(0, 'bastion', a); s.issue(0, { t: 'move', ids: [v.id], cell: b }); s.run(12); assert.equal(u.cell, spot); assert.equal(v.cell, b);
});
test('hurt units sent home all end up beside the base, where they mend', () => {
  const m = game(); const us = [at(5, 6), at(6, 6), at(5, 5)].map((c) => { const u = m.sim._spawn(0, 'rifle', c); u.hp = 80; return u; });
  m.order(us.map((u) => u.id), m.sim.map.bases[0], 0); for (let i = 0; i < 700; i++) m.advance(0.05); assert.ok(us.every((u) => u.hp > 230), us.map((u) => Math.round(u.hp)).join());
});
test('a lined-up card can be sent to a hex where a friend stands, and still asks after a pause', () => {
  const m = game(); const f = m.sim._spawn(0, 'rifle', at(4, 4)); m.me.credits = 5; m.playCard('bastion'); m.pause('user'); assert.equal(m.mode?.k, 'dest'); m.resume();
  m.tap(f.cell, f.id); assert.equal(m.me.queue.to, f.cell); assert.ok(m.selection.has(f.id)); assert.equal(m.mode, null);
});
test('playing a card or picking units puts an armed power away', () => {
  const m = game(); m.me.abilityCd = 0; const f = m.sim._spawn(0, 'rifle', at(4, 4)); m.tapAbility(); assert.equal(m.mode.k, 'ability'); m.playCard('rifle'); assert.equal(m.mode, null); m.tapAbility(); m.select([f.id]); assert.equal(m.mode, null);
});
test('a Hailstorm ordered at a Kestrel wins too', () => {
  for (const gap of [3, 4, 5, 6]) { const s = mk(); const h = s._spawn(0, 'hailstorm', at(2, 6)), v = s._spawn(1, 'kestrel', at(2 + gap, 6)); s.issue(1, { t: 'attack', ids: [v.id], target: h.id }); s.issue(0, { t: 'attack', ids: [h.id], target: v.id }); s.run(25); assert.ok(s.unit(h.id) && !s.unit(v.id), 'gap ' + gap); }
});
test('a power that is almost ready can be aimed ahead and goes off by itself; nobody walks into it', () => {
  const m = game(), said = [], cmds = []; m.on('notice', (n) => said.push(n.k)); m.on('deny', (d) => said.push(d.reason)); m.on('command', ({ cmd }) => cmds.push(cmd.t)); const go = (s) => { for (let i = 0; i < s * 20; i++) m.advance(0.05); };
  const a = m.sim._spawn(0, 'rifle', at(2, 4)); m.me.abilityCd = 9; m.select([a.id]); m.tapAbility(); assert.deepEqual(said, ['cooldown'], 'too early to be of use'); assert.equal(m.mode, null);
  m.me.abilityCd = 3; go(0.5); m.tapAbility(); assert.equal(m.mode.k, 'ability'); m.tap(at(7, 4), 0); assert.equal(m.strike, at(7, 4)); assert.deepEqual(cmds, []);
  m.tap(at(3, 6), 0); assert.deepEqual(cmds, ['move'], 'the squad can go on with its own business'); go(1); assert.equal(m.ui.ability.cell, at(7, 4), 'the board shows where it will land'); m.pause(); m.resume(); go(1); assert.deepEqual(cmds, ['move']);
  m.me.credits = 0; m.playCard('bastion'); m.me.credits = 80; go(1.5); assert.deepEqual(cmds, ['move', 'queue', 'ability']); assert.equal(m.strike, -1); assert.equal(m.ui.ability, null); assert.equal(m.mode?.k, 'dest', 'a lined-up card still asks where it should go'); m.cancelMode();
  // A second tap on the button calls it off. Credits that went elsewhere call it off as well, and the player hears why.
  m.issue({ t: 'queue', unit: null }); m.me.credits = 200; m.me.abilityCd = 3; m.tapAbility(); m.tap(at(7, 4), 0); go(0.5); said.length = 0; m.tapAbility(); assert.deepEqual(said, ['strike-cancelled']); go(4); assert.equal(cmds.filter((c) => c === 'ability').length, 1);
  m.me.abilityCd = 3; m.tapAbility(); m.tap(at(7, 4), 0); m.me.credits = 0; said.length = 0; go(3.5); assert.deepEqual(said, ['credits']); assert.equal(m.strike, -1);
});
test('a nervous second tap on the power does not switch it off again', () => {
  const m = game(); m.me.abilityCd = 0; m.tapAbility(); m.advance(0.2); m.tapAbility(); assert.equal(m.mode?.k, 'ability'); m.advance(0.25); m.advance(0.25); m.tapAbility(); assert.equal(m.mode, null);
});
test('the first lesson waits for its player, but not for ever', () => {
  const lesson = (each, cap = 200) => { // plays on until the enemy and the clock are let go; says when, and after how many steps
    const m = new Match({ cfg: { ...cfg(), ai: [null, 'x'] }, info: {} }); m.sim.s.ai[1] = { level: 1 }; const seen = [], t = new Tutorial(m, { coach: (c) => { if (c) seen.push(c); } }), aiOf = () => m.sim.s.ai[1]; const ai = m.info.ai; m.sim.step = () => {};
    let now = 0; for (; now < cap && !aiOf(); now += 0.1) { each?.(m, t, now); t.update(0.1); } return { now, m, t, seen, ai, free: aiOf() === ai && !t.clock };
  };
  const idle = lesson(); assert.ok(idle.free && Math.abs(idle.now - 45) < 1, `nobody plays: ${idle.now}`); assert.equal(idle.t.i, 0, 'the lesson itself is still there');
  const read = lesson((m, t) => { if (t.i < 2) t.finish(); }); assert.ok(read.t.i === 4 && read.now > 12 && read.now < 40, 'a button nobody presses gives way, and so does advice nobody takes'); assert.ok(read.seen.some((c) => c.button) && read.seen.at(-1).at === 'harvester');
  const rush = lesson((m, t, now) => { if (m.sim.army(0).length < Math.floor(now / 4)) m.sim._spawn(0, 'rifle', m.sim._spawnCell(0, 0)); }); assert.ok(rush.free && rush.now < 13, `three units: ${rush.now}`);
  rush.m.sim.s.units.length = 0; rush.t.update(0.1); assert.ok(rush.m.sim.s.ai[1], 'and it stays that way when one of them falls');
});
test('a tip waits for a quiet moment, and one whose moment passes comes back only once', () => {
  const m = new Match({ cfg: { ...cfg(), ai: [null, null] }, info: { tut: 4 } }), said = [], hud = { loud: false, coach: (c) => { if (c) said.push(c.at); } }, t = new Tutorial(m, hud), silo = m.sim.s.silo, go = (s) => { for (let i = 0; i < s * 10; i++) t.update(0.1); };
  for (const id of ['mid', 'icons', 'keep']) t.told.push(id);
  m.me.abilityCd = 0; m.me.credits = 200; silo.t = 40; for (const c of WITHIN[1][at(8, 4)].filter((q) => m.sim.free(q)).slice(0, 3)) m.sim._spawn(1, 'rifle', c);
  hud.loud = true; go(1); hud.loud = false; silo.phase = 'flight'; go(1); assert.deepEqual(said, [], 'not over a banner, not while a missile flies');
  silo.phase = 'count'; go(1); assert.deepEqual(said, ['ability']);
  m.me.credits = 0; go(1); m.me.credits = 200; go(1); assert.equal(said.length, 2); m.me.credits = 0; go(1); m.me.credits = 200; go(5); assert.equal(said.length, 2, 'twice is enough'); assert.ok(t.told.includes('power'));
});
test('the second key is worth a lesson only while it would put us ahead', () => {
  const m = new Match({ cfg: { ...cfg(), ai: [null, null] }, info: { tut: 4 } }), t = new Tutorial(m, { coach() {} }), ks = m.sim.s.keys, mid = ks.find((k) => k.cell === t.mid), [a, b] = ks.filter((k) => k !== mid);
  assert.ok(t.leads(t.mid), 'nobody holds one'); a.owner = 0; assert.ok(!t.leads(t.mid), 'ahead already'); b.owner = 1; assert.ok(t.leads(t.mid));
  a.owner = -1; assert.ok(!t.leads(t.mid), 'one would only draw level'); mid.owner = 1; b.owner = -1; assert.ok(t.leads(t.mid), 'taking it from them counts twice');
});
