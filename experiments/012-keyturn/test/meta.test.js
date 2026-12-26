import test from 'node:test';
import assert from 'node:assert/strict';
import { OPS, RIVALS, DIFFICULTY, opConfig, recordOp, opUnlocked, resultOf, isFresh, anyFresh } from '../game/src/meta/campaign.js';
import { nextOpponent, ladderConfig, recordLadder, skillFor } from '../game/src/meta/ladder.js';
import { newProfile, repair, merge, loadMatch, saveMatch } from '../game/src/meta/save.js';
import { UNITS, COMMANDERS, COMBAT_UNITS } from '../game/src/sim/data.js';
import { Sim } from '../game/src/sim/sim.js';
import { MAPS } from '../game/src/sim/maps.js';
import { tipFor, homeKey, nemesis, launches } from '../game/src/ui/menus/tips.js';
import { habits } from '../game/src/ui/menus/parts.js';
import { beats, beatenBy, deckWarning } from '../game/src/ui/menus/matchups.js';

test('every rival and op refers to real data', () => {
  for (const r of Object.values(RIVALS)) { assert.equal(new Set(r.deck).size, 6, r.id); r.deck.forEach((u) => assert.ok(COMBAT_UNITS.includes(u), u)); assert.ok(COMMANDERS[r.commander]); }
  const units = new Set(newProfile().units), cos = new Set(newProfile().commanders);
  for (const o of OPS) { assert.ok(RIVALS[o.rival]); if (o.reward.unit) units.add(o.reward.unit); if (o.reward.commander) cos.add(o.reward.commander); for (const d in DIFFICULTY) new Sim(opConfig(o, d, newProfile(), 1)).run(1); }
  assert.deepEqual([...units].sort(), [...COMBAT_UNITS].sort(), 'campaign unlocks everything');
  assert.equal(cos.size, Object.keys(COMMANDERS).length);
});
test('every text is one or two plain sentences in the words the game uses', () => {
  const texts = [...Object.values(UNITS).map((u) => u.blurb), ...Object.values(COMMANDERS).map((c) => c.blurb), ...OPS.map((o) => o.brief), ...MAPS.map((m) => m.note)];
  for (const t of texts) { assert.match(t, /^[A-Z].*[.]$/); assert.ok(t.split(/[.] /).length <= 2, t); }
  for (const t of [...texts, ...OPS.map((o) => o.goal.text)]) assert.ok(!/\b(tanks?|riflemen|veteran|elite|recruit|operation|opponent|battle|silo|strike|jams?|squads? of)\b|[!\u2014\u00b7|]/i.test(t), t);
});
test('a goal that can no longer be reached is known during the match', () => {
  const side = (o) => ({ stats: { harvestersLost: 0, missiles: 0, ...o } });
  for (const o of OPS) { const { text, lost } = o.goal; if (/hit by a missile/.test(text)) assert.ok(!lost(side(), side()) && lost(side(), side({ missiles: 1 })), o.id); if (/a harvester/.test(text)) assert.ok(!lost(side(), side()) && lost(side({ harvestersLost: 1 }), side()), o.id); }
});
test('a mission leaves out of the rival tip what its own text tells, and its goal can say how far along it is', () => {
  const s = new Sim(opConfig(OPS[1], 'veteran', newProfile(), 1)), r = resultOf(s);
  for (const o of OPS) {
    if (o.told) assert.notDeepEqual(habits(RIVALS[o.rival], o.told), habits(RIVALS[o.rival]), o.id);
    assert.match(o.goal.text, /^Win /); if (o.goal.count) { assert.equal(typeof r[o.goal.count], 'number', o.id); assert.ok(o.goal.count === 'time' || o.goal.count in s.s.sides[0].stats, o.id); }
  }
});
test('winning unlocks the next op once and only once', () => {
  const p = newProfile(), won = { won: true, time: 100, enemyMissiles: 0 };
  assert.ok(!opUnlocked(p, OPS[1]));
  assert.deepEqual(recordOp(p, OPS[0], 'veteran', won).gained, [0, 1]);
  assert.ok(opUnlocked(p, OPS[1]));
  assert.deepEqual(recordOp(p, OPS[0], 'elite', won), { gained: [2], unlocked: [] });
});
test('ladder converges and cannot be rerolled', () => {
  const p = newProfile(); const a = nextOpponent(p); assert.deepEqual(a, nextOpponent(p)); new Sim(ladderConfig(p, a)).run(1);
  for (let i = 0; i < 60; i++) recordLadder(p, nextOpponent(p), { won: true, time: 1 });
  assert.ok(p.ladder.rating > 1500 && skillFor(p.ladder.rating) > 0.7);
  for (let i = 0; i < 200; i++) recordLadder(p, nextOpponent(p), { won: false, time: 1 });
  assert.equal(p.ladder.rating, 800); assert.equal(p.ladder.history.length, 20);
});
test('damaged or partial saves are repaired, and merging never loses progress', () => {
  for (const bad of [null, 5, 'x', [], {}, { deck: 7, units: ['nope'], commander: 'zz', ops: { op1: 3 } }, { ladder: { rating: 'NaN', history: 3 } }]) { const r = repair(bad); assert.equal(r.deck.length, 6); assert.ok(COMMANDERS[r.commander]); r.deck.forEach((u) => assert.ok(UNITS[u])); assert.ok(Number.isFinite(r.ladder.rating)); }
  const a = newProfile(), b = newProfile(); a.updated = 1; b.updated = 2; a.units.push('anvil'); a.ops.op1 = { medals: [1, 0, 1], best: 90, tries: 2 }; b.ops.op1 = { medals: [1, 1, 0], best: 120, tries: 1 }; b.commanders.push('sable');
  for (const m of [merge(a, b), merge(b, a)]) { assert.ok(m.units.includes('anvil') && m.commanders.includes('sable')); assert.deepEqual(m.ops.op1, { medals: [1, 1, 1], best: 90, tries: 2, losses: 0 }); }
});

test('defeats in a row are counted, and a win clears them', () => {
  const p = newProfile(), op = OPS[2], lost = { won: false, time: 90 };
  recordOp(p, op, 'veteran', lost); recordOp(p, op, 'veteran', lost); assert.equal(p.ops[op.id].losses, 2); assert.equal(repair(p).ops[op.id].losses, 2);
  recordOp(p, op, 'recruit', { won: true, time: 200, enemyMissiles: 1, harvestersLost: 1 }); assert.equal(p.ops[op.id].losses, 0);
});
test('unlocked things are new until looked at or used', () => {
  const p = newProfile(); assert.ok(!anyFresh(p));
  p.units.push('anvil'); p.commanders.push('sable'); assert.ok(isFresh(p, 'anvil') && isFresh(p, 'sable') && !isFresh(p, 'rifle') && !isFresh(p, 'colossus'));
  p.seen.anvil = 1; p.commander = 'sable'; assert.ok(!anyFresh(p));
});

const steal = [['keys', 12, 1, 0], ['keys', 74.1, 1, 2], ['launch', 75, 1], ['hit', 78.4, 0], ['keys', 90, 1, 1], ['launch', 140, 0], ['keys', 141, 1, 2]];
const lost = (o) => ({ won: false, reason: 'missile', time: 187, baseHp: 0, baseMax: 2000, enemyHp: 1400, missiles: 0, enemyMissiles: 2, keysTurned: 6, deployed: 14, lost: 6, killed: 5, harvesters: 0, harvestersLost: 0, fielded: {}, lostTo: {}, log: [], keys: 3, ...o });
test('advice after a defeat reads right for none, one and many, on every map', () => {
  const said = new Set(), maps = new Set(OPS.map((o) => o.map)), p = newProfile();
  for (const mapId of maps) for (const r of Object.values(RIVALS)) for (const n of [0, 1, 2, 5]) for (const time of [40, 100, 187]) for (let tries = 1; tries < 4; tries++) {
    const s = lost({ time, keysTurned: n, deployed: n, harvestersLost: n, fielded: { rifle: n, kestrel: n, anvil: n * 2, colossus: n }, lostTo: n ? { rifle: n * 2, base: 1 } : {}, lost: n * 3 });
    const text = tipFor({ result: s, rival: r, profile: p, mapId, tries }); said.add(text);
    if (!homeKey(mapId)) assert.ok(!/key near your base/.test(text), `${mapId}: ${text}`);
  }
  for (const t of said) {
    assert.ok(!/(took|lost|bought) (no|zero)\b|\bone (keys|units|harvesters|vehicles|minutes|seconds|hexes)\b|undefined|NaN|null|  /.test(t), t);
    assert.ok(!/[!\u2014]/.test(t), t); assert.match(t, /^[A-Z].*[.]$/); assert.ok(t.split(/[.] /).length <= 2, `more than two sentences: ${t}`);
  }
  assert.match(tipFor({ result: lost({ keysTurned: 0 }), rival: RIVALS.pell, profile: p, mapId: OPS[0].map }), /^You did not take a key[.]/);
});
test('advice names what really did the damage, and a key lost at the last moment', () => {
  const p = newProfile(), tip = (o, tries = 1) => tipFor({ result: lost(o), rival: RIVALS.pell, profile: p, mapId: OPS[0].map, tries });
  assert.deepEqual(nemesis({ lostTo: { anvil: 4, rifle: 2 } }), { how: 'anvil', n: 4, all: 6 }); assert.equal(nemesis({}), null); assert.equal(nemesis({ lostTo: { anvil: 2 } }), null);
  assert.match(tip({ fielded: { bastion: 4 }, lostTo: { bastion: 5 } }), /Bastions destroyed all five units you lost/);
  assert.match(tip({ fielded: { bastion: 4 }, lostTo: { bastion: 11, rifle: 14 - 5, rocket: 5 } }), /Bastions destroyed 11 of the 25 units you lost/);
  assert.match(tip({ fielded: { bastion: 4 }, lostTo: { bastion: 22 } }), /Bastions destroyed all 22 units you lost/);
  assert.match(tip({ log: steal }), /took the lead 0[.]9 seconds before the first launch/);
});
test('advice after a defeat is true: weak loadouts, few units, losses counted in units', () => {
  const p = newProfile(), all = (o, profile = p, rival = RIVALS.sato) => [1, 2, 3].map((tries) => tipFor({ result: lost(o), rival, profile, mapId: 'ferry', tries }));
  const weak = { deck: ['rifle', 'scorcher', 'dingo', 'bastion', 'marksman', 'runner'], units: [...COMBAT_UNITS] };
  assert.equal(all({ fielded: { kestrel: 3 } }, weak)[0], 'Sato used three aircraft, and your loadout is weak against aircraft. Bring Rocket Teams or Hailstorms.');
  assert.match(all({ time: 78, keysTurned: 2, deployed: 2 })[0], /^You bought two units in under two minutes[.]/);
  for (const t of all({ time: 187, keysTurned: 2 })) assert.ok(!/send a second unit/.test(t), t);
  assert.ok(!all({ lost: 5, killed: 9, enemyHp: 2000, harvesters: 1 }).some((t) => /far more units/.test(t))); assert.ok(all({ lost: 9, killed: 5, enemyHp: 2000 }).some((t) => /far more units/.test(t)));
  assert.ok(!all({ enemyHp: 2000, harvesters: 1 }).some((t) => /harvester/.test(t)));
  assert.ok(all({ enemyHp: 2000 }, p, RIVALS.adeyemi).some((t) => /Keep them apart/.test(t)));
});
test('the log tells how long the side that launched had led', () => {
  const [a, b] = launches({ log: steal }); assert.equal(a.by, 1); assert.ok(Math.abs(a.held - 0.9) < 1e-6); assert.deepEqual([b.by, b.held], [0, 0]); assert.deepEqual(launches({}), []);
});
test('a real match leaves what the results page needs', () => {
  const sim = new Sim({ ...opConfig(OPS[0], 'veteran', newProfile(), 3), ai: [{ skill: 0.9, persona: RIVALS.null.persona }, { skill: 0.3, persona: RIVALS.pell.persona }] }); sim.run(400);
  const s = resultOf(sim); assert.ok(sim.s.over && s.log.some((e) => e[0] === 'launch' || s.reason !== 'missile')); assert.ok(Object.values(s.fielded).every((n) => n > 0));
});
test('match-up lists and the loadout warning follow the unit data', () => {
  for (const t of COMBAT_UNITS) { assert.ok(!beats(t).includes(t)); for (const o of beats(t)) { assert.ok(beatenBy(o).includes(t), `${t} beats ${o}`); assert.ok(!beatenBy(t).includes(o), `${t} and ${o} beat each other`); } }
  const p = newProfile(); assert.equal(deckWarning(p), null);
  p.units = [...COMBAT_UNITS]; p.deck = ['rocket', 'bastion', 'hailstorm', 'kestrel', 'swift', 'tender']; assert.equal(deckWarning(p), 'Weak against infantry. Add Rifle Squads.');
  p.deck = ['rifle', 'scorcher', 'wasp', 'swift', 'marksman', 'tender']; assert.equal(deckWarning(p), 'Weak against vehicles. Add Rocket Teams.'); p.deck = ['rifle', 'wasp', 'swift', 'kestrel', 'anvil', 'tender']; assert.equal(deckWarning(p), 'Aircraft cannot take keys. Add ground units.');
  for (const t of COMBAT_UNITS) { p.deck = Array(6).fill(t); assert.ok((deckWarning(p) || '').length <= 44, deckWarning(p)); } // one line on the smallest phone
});
test('a saved match that cannot be read is no saved match, and an old one still opens', () => {
  const box = {}; globalThis.localStorage = { getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = v; }, removeItem: (k) => { delete box[k]; } };
  assert.equal(loadMatch(), null);
  for (const bad of [5, {}, { info: {}, sim: '{' }, { info: {}, sim: {} }, { sim: '{}' }]) { saveMatch(bad); assert.equal(loadMatch(), null); }
  const s = new Sim(opConfig(OPS[1], 'veteran', newProfile(), 3)).s, info = { mode: 'campaign', opId: 'op2', diff: 'veteran', rivalId: 'brandt' }; delete s.log; for (const sd of s.sides) { delete sd.stats.fielded; delete sd.stats.lostTo; }
  saveMatch({ info, sim: s }); const m = loadMatch(); assert.deepEqual(m.sim.log, []); assert.deepEqual(m.sim.sides[0].stats.lostTo, {});
  delete globalThis.localStorage;
});
