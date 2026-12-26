import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../game/src/sim/sim.js';
import { aiUpdate, levelOf, traitsOf } from '../game/src/sim/ai.js';
import { MAPS } from '../game/src/sim/maps.js';
import { COMBAT_UNITS, COMMANDERS, TICK } from '../game/src/sim/data.js';
import { OPS, RIVALS } from '../game/src/meta/campaign.js';
import { check, matchesFor, observe } from '../tools/characters.mjs';
import { RECIPES, seedFor, wins } from '../tools/cheese.mjs';

const DECK = ['rifle', 'rocket', 'scorcher', 'dingo', 'bastion', 'wasp'];
const mk = ({ a = 0.7, b = 0.7, deck = DECK, commander = 'voss', ...o } = {}) =>
  new Sim({ map: 'flats', seed: 11, sides: [{ deck, commander }, { deck, commander }], ai: [a, b].map((x) => (typeof x === 'number' ? { skill: x } : x)), ...o });
const play = (sim, secs) => { for (let i = Math.round(secs / TICK); i > 0 && !sim.s.over; i--) { sim.step(); sim.events.length = 0; } return sim; };

test('the same seed gives the same match, another seed a different one', () => {
  const run = (seed) => play(mk({ seed }), 70).serialize();
  assert.equal(run(5), run(5));
  assert.notEqual(run(5), run(6));
});

test('a match saved half way and resumed carries on exactly as it would have', () => {
  for (const [map, commander] of [['caldera', 'halloran'], ['quarry', 'rook']]) {
    const live = play(mk({ map, commander, a: 1, b: 0.4 }), 41.35), saved = live.serialize();
    play(live, 30);
    // Another match in between, so that nothing left over in memory can help.
    play(mk({ seed: 99, map: 'ferry' }), 12);
    assert.equal(play(Sim.restore(saved), 30).serialize(), live.serialize(), map);
  }
});

test('no map, deck, commander or persona trips it up, and every order it gives is legal', () => {
  const personas = Object.values(RIVALS), commanders = Object.keys(COMMANDERS);
  let n = 0, given = 0;
  for (const map of MAPS) for (let k = 0; k < 3; k++, n++) {
    const pick = (o) => Array.from({ length: 6 }, (_, i) => COMBAT_UNITS[(n * 5 + o + i * (1 + (n % 3) * 2)) % COMBAT_UNITS.length]);
    const side = (o) => ({ deck: [...new Set(pick(o))], commander: commanders[(n + o) % commanders.length] });
    const sim = new Sim({ map: map.id, seed: 100 + n, sides: [side(0), side(7)], ai: [0, 1].map((i) => ({ skill: [0.05, 0.45, 0.75, 1][(n + i) % 4], persona: personas[(n + i * 5) % personas.length].persona })) });
    const bad = {}, issue = sim.issue.bind(sim);
    let refused = 0;
    sim.issue = (s, cmd) => { const r = issue(s, cmd); given++; if (!r.ok) { refused++; bad[cmd.t] = (bad[cmd.t] || 0) + 1; } return r; };
    play(sim, 40);
    assert.ok(refused <= 6, `${map.id}: ${refused} refused orders ${JSON.stringify(bad)}`);
    for (const d of sim.s.sides) assert.ok(d.stats.deployed > 0, `${map.id}: a side never fielded anything`);
  }
  assert.ok(given > 200);
});

test('it never acts faster than its skill allows', () => {
  for (const skill of [0.05, 0.5, 1]) {
    const sim = mk({ a: skill, b: skill }), tr = traitsOf({ skill }), at = [[], []], issue = sim.issue.bind(sim);
    // The far half of a big group sets off a moment later on the same gesture, so gestures are what counts.
    sim.issue = (s, cmd) => { const n = sim.s.aiMem[s].acts; if (n > at[s].length) at[s].push(sim.time); return issue(s, cmd); };
    play(sim, 90);
    for (const l of at) for (const span of [1, 5, 20, 90]) for (let i = 0; i < l.length; i++) {
      const n = l.filter((t) => t >= l[i] && t < l[i] + span).length;
      assert.ok(n <= (tr.apm / 60) * span + tr.burst + 1, `skill ${skill}: ${n} actions in ${span} s`);
    }
  }
});

test('it does not peek: hidden enemy state changes nothing it decides', () => {
  const sim = play(mk({ a: 1, b: 1, commander: 'okoro' }), 30);
  let compared = 0;
  for (let round = 0; round < 12; round++) {
    play(sim, 2.35);
    const [fair, odd] = [0, 1].map(() => { const c = Sim.restore(sim.serialize()); c.s.ai = [null, null]; return c; });
    const foe = odd.s.sides[1];
    Object.assign(foe, { credits: 399, abilityCd: 0, queue: { unit: 'bastion' } });
    for (const k in foe.cd) foe.cd[k] = 3;
    odd.s.aiMem[1] = {};
    for (const u of odd.s.units) if (u.side === 1) u.order = { k: 'move', cell: odd.map.keys[0] };
    const think = (c) => { const mem = structuredClone(sim.s.aiMem[0]); Object.assign(mem, { next: 0, nextPlan: 0, nextShop: 0, tokens: 0 }); aiUpdate(c, 0, { skill: 1 }, mem); return mem; };
    const [x, y] = [think(fair), think(odd)];
    assert.deepEqual(y, x);
    compared += x.queue.length;
  }
  assert.ok(compared > 0);
});

test('skill maps smoothly to playing strength, and the better commander wins', () => {
  for (let s = 0; s < 1.3; s += 0.05) assert.ok(levelOf(s + 0.05) > levelOf(s) && levelOf(s + 0.05) - levelOf(s) < 0.12, 'skill ' + s);
  let wins = 0;
  const maps = ['proving', 'flats', 'spine', 'caldera'];
  maps.forEach((map, i) => {
    const strong = i % 2, sim = play(mk({ map, seed: 40 + i, a: strong ? 0.35 : 0.85, b: strong ? 0.85 : 0.35 }), 600);
    assert.ok(sim.s.over, 'the match ends');
    if (sim.s.over.winner === strong) wins++;
  });
  assert.ok(wins >= 3, `the stronger side won ${wins} of ${maps.length}`);
});

test('an order waiting its turn keeps its place when the same decision is taken again', () => {
  const sim = mk({ a: 0.15, b: 0.35 }), was = [new Map(), new Map()];
  let kept = 0;
  for (let i = 0; i < 90 / TICK; i++) {
    sim.step(); sim.events.length = 0;
    for (const s of [0, 1]) {
      const now = new Map();
      for (const q of sim.s.aiMem[s].queue || []) if (q.cmd.ids && !q.wave) for (const id of q.cmd.ids) now.set(id + q.cmd.t + (q.cmd.cell ?? q.cmd.target), q.at);
      for (const [k, at] of now) if (was[s].has(k)) { kept++; assert.ok(at <= was[s].get(k), `order ${k} was put off`); }
      was[s] = now;
    }
  }
  assert.ok(kept > 100);
});

// The full measurement, with more matches: node tools/characters.mjs
test('every rival still plays like themselves at the skill of their own operation', () => {
  for (const id of Object.keys(RIVALS)) {
    const seen = matchesFor(id, 12).map((j) => ({ ...observe(j), against: j.against }));
    for (const c of check(id, seen)) assert.ok(c.bar < 0 ? c.v <= -c.bar * 1.7 : c.v >= c.bar * 0.6, `${id}: ${c.what} is ${c.v.toFixed(2)}, wanted ${Math.abs(c.bar)}`);
  }
});

test('Lockout is kept for the last seconds of a clock that is not won yet', () => {
  const casts = matchesFor('ives', 16).flatMap((j) => observe(j).casts), idle = casts.filter((c) => c.lead > 0 || c.T > 10).length;
  assert.ok(casts.length >= 8 && idle <= casts.length * 0.2, `${idle} of ${casts.length}`);
});

// The first of these once won nine matches in ten. The full list, with proper numbers: node tools/cheese.mjs
test('a fixed shopping list parked at their door is no way through the campaign', () => {
  const all = [];
  for (const [name, op, diff] of [['rifle-rocket@3', 'op12', 'veteran'], ['rifle-rocket@3', 'op12', 'elite'], ['rifle-rifle-rocket@4', 'op9', 'veteran'], ['swift-rifle@3', 'op9', 'veteran'], ['dingo@3', 'op10', 'veteran'], ['scorcher@den', 'op8', 'veteran']]) {
    const won = Array.from({ length: 8 }, (_, i) => wins(RECIPES[name], OPS.find((o) => o.id === op), diff, seedFor(3, i))), n = won.filter(Boolean).length;
    assert.ok(n <= (diff === 'elite' ? 4 : 6), `${name} wins ${n} of 8 on ${op}, ${diff}`);
    all.push(...won);
  }
  const n = all.filter(Boolean).length;
  assert.ok(n <= all.length * 0.45, `${n} of ${all.length} in all`);
});
