import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../game/src/sim/sim.js';
import { WITHIN, dist, X } from '../game/src/sim/hex.js';
import { UNITS, COMBAT_UNITS, versus } from '../game/src/sim/data.js';
import { LEFT, beats, clash, goodAgainst, SUITS } from '../game/src/sim/matchup.js';
import { beats as listed, beatenBy } from '../game/src/ui/menus/matchups.js';
import { matchup } from '../game/src/view/overlay.js';

const FIGHTERS = COMBAT_UNITS.filter((t) => UNITS[t].dmg), air = (t) => (UNITS[t].layer === 'air' ? 1 : 0);
// Three squad sizes a side, as close to the same money as whole units allow.
function sizes(a, b) {
  const l = [];
  for (let x = 1; x <= 12; x++) for (let y = 1; y <= 12; y++) { const p = x * UNITS[a].cost, q = y * UNITS[b].cost, m = (p + q) / 2; if (m >= 170 && m <= 400) l.push([x, y, Math.abs(p - q) / m, m]); }
  return l.sort((p, q) => p[2] - q[2] || p[3] - q[3]).slice(0, 3);
}
// Side `lead` goes for the other, which either waits or comes too. Returns what the leading side has left minus what the other has, 1 to -1.
function fight(a, b, x, y, lead, meet, map) {
  const types = lead ? [b, a] : [a, b], n = lead ? [y, x] : [x, y];
  const s = new Sim({ map, seed: 3, sides: [{}, {}] }), home = s.map.bases;
  const teams = types.map((t, side) => WITHIN[4][side ? 50 : 44].filter((c) => s.free(c, air(t)) && (side ? X[c] > 2.5 : X[c] < -2.5) && dist(c, home[0]) > 2 && dist(c, home[1]) > 2).slice(0, n[side]).map((c) => s._spawn(side, t, c)));
  assert.deepEqual(teams.map((l) => l.length), n);
  const go = (side) => { for (const u of teams[side]) if (s.unit(u.id) && u.order.k !== 'attack') { const v = s.army(1 - side).sort((p, q) => dist(p.cell, u.cell) - dist(q.cell, u.cell))[0]; if (v) s.issue(side, { t: 'attack', ids: [u.id], target: v.id }); } };
  for (let i = 0; i < 1200 && s.army(0).length && s.army(1).length; i++) { if (i % 5 === 0) { go(lead); if (meet) go(1 - lead); } s.step(); s.events.length = 0; }
  const left = (l) => l.reduce((x, u) => x + (s.unit(u.id) ? u.hp / u.maxHp : 0), 0) / l.length;
  return left(teams[lead]) - left(teams[1 - lead]);
}
const mean = (l) => l.reduce((x, y) => x + y, 0) / l.length;
// The worse of the two fights a player can pick: going for them while they wait, and meeting them halfway.
function edge(a, b) {
  const waits = [], meets = [];
  for (const [x, y] of sizes(a, b)) for (const map of ['flats', 'proving']) for (const lead of [0, 1]) { waits.push(fight(a, b, x, y, lead, false, map)); meets.push(fight(a, b, x, y, lead, true, map)); }
  return Math.round(100 * Math.min(mean(waits), mean(meets)));
}

test('who beats whom is what really happens at equal money', () => {
  const now = {}, wrong = [];
  for (const a of FIGHTERS) for (const b of FIGHTERS) {
    const n = a !== b && versus(a, b) >= SUITS ? edge(a, b) : 0, said = LEFT[a]?.[b] || 0;
    if (n >= 30) (now[a] ||= {})[b] = n;
    if (said ? n < 15 || Math.abs(said - n) > 20 : n > 35) wrong.push(`${a} against ${b}: the table says ${said || 'nothing'}, the fights say ${n}`);
  }
  assert.deepEqual(wrong, [], `The table in game/src/sim/matchup.js should now read:\n${Object.entries(now).map(([t, o]) => `  ${t}: ${JSON.stringify(o).replace(/"/g, '').replace(/([:,{])/g, '$1 ').replace(/}/, ' }')},`).join('\n')}\n`);
});
test('nobody beats what beats them, and unarmed units beat nothing', () => {
  for (const a of Object.keys(UNITS)) for (const b of Object.keys(UNITS)) { assert.ok(!(beats(a, b) && beats(b, a)), `${a} and ${b}`); assert.equal(clash(a, b), -clash(b, a) || 0); if (!UNITS[a].dmg) assert.ok(!beats(a, b)); }
  assert.ok(beats('dingo', 'harvester') && beats('wasp', 'tender') && !beats('scorcher', 'tender'));
});
test('the icons on cards agree with the table, and three basic units beat each other in a ring', () => {
  const ring = ['rifle', 'rocket', 'bastion']; ring.forEach((t, i) => assert.ok(beats(t, ring[(i + 1) % 3]), t));
  for (const t of FIGHTERS) if (UNITS[t].layer === 'air') assert.ok(beats('hailstorm', t), t);
  for (const t of COMBAT_UNITS) for (const c of ['inf', 'veh', 'air']) {
    const good = goodAgainst(t).includes(c), beaten = FIGHTERS.filter((o) => UNITS[o].cls === c && beats(t, o)); if (good) assert.ok(beaten.length, `${t} ${c}`); else if ((UNITS[t].vs[c] || 0) <= 0.35) assert.deepEqual(beaten, [], `${t} ${c}`);
  }
});
test('marks over enemies speak for the whole selection', () => {
  const types = ['rifle', 'rocket', 'scorcher', 'tender', 'bastion'], sim = { unit: (id) => types[id] && { type: types[id] } }, mark = (ids, t) => matchup(sim, ids, { type: t });
  assert.equal(mark([0], 'rocket'), 1); assert.equal(mark([1], 'rifle'), -1); assert.equal(mark([4], 'rifle'), 1); assert.equal(mark([2], 'wasp'), 2); assert.equal(mark([3], 'rifle'), 2);
  assert.equal(mark([0, 1], 'bastion'), 0); assert.equal(mark([], 'rifle'), 0); assert.equal(mark([9], 'rifle'), 0);
  for (const a of FIGHTERS) for (const b of FIGHTERS) if (versus(a, b)) { types[5] = a; assert.equal(mark([5], b), listed(a).includes(b) ? 1 : beatenBy(a).includes(b) ? -1 : 0, `${a} at ${b}`); }
});
