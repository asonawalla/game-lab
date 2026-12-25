// People, not just the autopilot, can land it, and getting better at it shows. Small samples of the synthetic pilots in
// pilots.mjs; run "node tests/pilots.mjs 300 final" for the real survey.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createControls } from '../src/shared/state.js';
import { MISSIONS, prepareMission } from '../src/game/missions.js';
import { MS2KT, FT2M, M2FT } from '../src/shared/units.js';
import { Sim } from '../src/sim/sim.js';
import { survey } from './pilots.mjs';
import { quantile, calm, flatGround, fly as flyCalm } from './sim.fixtures.mjs';

const fly = (skill, assist, preset, runs) => {
  const v = survey(Sim, createControls, { runs, preset, skill, assist }), ok = v.sims.filter((s) => s.record.outcome !== 'crash').map((s) => s.record);
  return { live: 1 - v.crash / runs, sink: quantile(ok.map((r) => r.td.sink), 0.5), down: ok.map((r) => r.td.downrange), kt: ok.map((r) => r.td.eas * MS2KT), why: JSON.stringify(v.reasons) };
};

test('final: a novice with help mostly survives, an average pilot usually, an expert nearly always', () => {
  const n = fly('novice', 'cadet', 'final', 60), raw = fly('novice', 'pilot', 'final', 60), a = fly('average', 'pilot', 'final', 60), e = fly('expert', 'pilot', 'final', 40);
  assert.ok(n.live > 0.52 && n.live < 0.92, `novice/cadet ${n.live} ${n.why}`);
  assert.ok(raw.live < n.live - 0.15, `the cadet assist matters: ${raw.live} vs ${n.live}`);
  assert.ok(a.live > 0.66 && a.live < 0.96, `average/pilot ${a.live} ${a.why}`);
  assert.ok(e.live >= 0.92, `expert/pilot ${e.live} ${e.why}`);
  assert.ok(e.sink < a.sink && e.sink < 1.3, `skill shows in the sink rate: ${e.sink} vs ${a.sink}`);
  const spread = quantile(e.down, 0.9) - quantile(e.down, 0.1);
  assert.ok(spread > 60 && spread < 900, `experts are good, not identical: ${spread} m`);
  assert.ok(quantile(e.down, 0.1) > 200 && quantile(e.down, 0.9) < 1700 && quantile(e.kt, 0.5) > 178 && quantile(e.kt, 0.5) < 212);
});

test('the turn onto final can be flown by hand from the bank cue', () => {
  const a = fly('average', 'pilot', 'hac', 24), e = fly('expert', 'pilot', 'prefinal', 16);
  assert.ok(a.live > 0.6, `average from the HAC ${a.live} ${a.why}`); assert.ok(e.live >= 0.85, `expert from prefinal ${e.live} ${e.why}`);
});

test('Cadet, hands off: the roll help follows the cone and comes out of it over the runway centreline', () => {
  for (const m of MISSIONS.filter((x) => ['prefinal', 'hac', 'taem'].includes(x.start.preset))) for (const seed of [1, 2, 3]) {
    const sim = new Sim(prepareMission(m, seed), { seed, assist: 'cadet' }), c = createControls(), s = sim.state;
    while (!sim.over && s.pos.y > 4000 * FT2M) { sim.step(c); sim.events.length = 0; }
    assert.ok(!sim.over && Math.abs(s.pos.x * M2FT) < 100, `${m.id} seed ${seed}: ${(s.pos.x * M2FT).toFixed(0)} ft off at 4,000 ft`);
  }
});

test('Cadet: one pull somewhere near 2,000 ft, then hands off, and the pitch help brings her down', () => {
  for (const at of [2000, 1700, 1500]) for (const hold of [2.9, 3.3, 3.8, 4.5]) {
    let t = -1; const r = flyCalm(calm({ start: { preset: 'final' } }), { assist: 'cadet', pilot: (c, s) => { if (t < 0 && s.radAlt < at * FT2M) t = s.t; c.pitch = t > 0 && s.t - t < hold ? 1 : 0; } }).record;
    assert.equal(r.outcome, 'landed', `${hold} s from ${at} ft: ${r.crash?.reason}`); assert.ok(r.td.sink < 1.6, `${hold} s from ${at} ft: ${r.td.sink} m/s`);
  }
});

test('the roll help lets go of a stick that is moved, and "pilot" gets none', () => {
  // On the cone with no bank on yet: the help has something to say all the time.
  const bank = (assist, roll) => {
    const sim = new Sim(calm({ start: { preset: 'hac', hacSide: 1 } }), { assist, ground: flatGround() }), c = createControls(); let help = 0;
    while (sim.state.t < 14) { c.roll = sim.state.t > 9 ? roll : 0; sim.step(c); if (sim.state.t > 9.1) help = Math.max(help, Math.abs(sim.cmd.rollRate)); }
    return { help, p: sim.state.p, roll: sim.state.roll };
  };
  assert.ok(bank('cadet', 0).help > 0.01, 'there is a hand on the stick');
  for (const roll of [0.3, -0.3, 0.6, -1]) { const o = bank('cadet', roll); assert.equal(o.help, 0, `stick at ${roll}`); assert.ok(o.p * roll > 0 || Math.abs(o.roll) > 0.9, `${roll}: rolls the way the pilot wants, ${o.p}`); }
  const half = bank('cadet', 0.15).help, free = bank('cadet', 0.02).help; assert.ok(half > 0, 'fades, does not snap'); assert.ok(free > 0);
  for (const roll of [0, 0.1, 1]) assert.equal(bank('pilot', roll).help, 0);
});
