// Injected malfunctions: each one shows up, shows up the same way every time, and can be landed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAILURES } from '../src/sim/failures.js';
import { FT2M } from '../src/shared/units.js';
import { Sim, flatGround, calm, fly } from './sim.fixtures.mjs';

const CODES = Object.keys(FAILURES);
const run = (failures, o = {}, m = {}) => { const ev = []; const sim = fly(calm({ failures, wind: { kt: 6, fromDeg: 50 }, turbulence: 0.1, ...m }), { auto: true, onEvent: (e) => ev.push({ ...e }), ...o }); return { sim, r: sim.record, s: sim.state, ev }; };

test('each failure becomes active once, is announced, and the autopilot still lands', () => {
  for (const code of CODES) for (let seed = 1; seed <= 6; seed++) {
    const o = run([code], { seed }), said = o.ev.filter((e) => e.type === 'failure');
    assert.deepEqual(said.map((e) => e.data.code), [code]); assert.deepEqual(o.s.failures, [code]);
    assert.equal(o.r.outcome, 'landed', `${code} seed ${seed}: ${o.r.crash?.reason}`);
    assert.ok(o.r.td.sink < 1.5 && Math.abs(o.r.td.lateral) < 12 && Math.abs(o.r.stop.lateral) < 20, `${code} seed ${seed} ${o.r.td.sink} ${o.r.td.lateral} ${o.r.stop.lateral}`);
  }
});

test('same seed, same failure; the pilot cannot change when it strikes', () => {
  const alt = (seed, wiggle) => { let h = 0; fly(calm({ failures: ['SB_STUCK'] }), { seed, maxT: 50, pilot: wiggle ? (c, s) => { c.roll = Math.sin(s.t * 3) * 0.3; } : null, onStep(s) { if (s.failures.length && !h) h = s.pos.y; } }); return h; };
  assert.equal(alt(3), alt(3)); assert.ok(Math.abs(alt(3) - alt(3, true)) < 1.5); assert.ok(Math.abs(alt(3) - alt(4)) > 5);
});

test('state.failures is one stable array', () => {
  const sim = new Sim(calm({ failures: ['HYD_SLOW', 'NO_CHUTE'] }), { ground: flatGround() }), a = sim.state.failures;
  assert.ok(Array.isArray(a) && a.length === 0);
  const end = fly(calm({ failures: ['HYD_SLOW', 'NO_CHUTE'] }), { auto: true }); assert.deepEqual(end.state.failures, ['HYD_SLOW', 'NO_CHUTE']);
});

test('what each one does', () => {
  let jam = -1; run([{ code: 'SB_STUCK', altM: 2000, value: 0.12 }], { onStep(s) { if (s.pos.y < 1500 && !s.wowMain) { if (jam < 0) jam = s.speedbrake; } } }); assert.ok(Math.abs(jam - 0.12) < 0.02, `jams at the asked value: ${jam}`);
  assert.equal(run(['NO_CHUTE']).r.chute, null);
  assert.equal(run(['TIRE_SOFT']).r.tireBlown, 1);
  const gear = (f) => { const e = run(f).ev; return e.find((x) => x.type === 'gearLocked').t - e.find((x) => x.type === 'gearMoving').t; };
  assert.ok(Math.abs(gear(['GEAR_LATE']) / gear([]) - 2) < 0.05);
  let before = null, after = null;
  run([{ code: 'GUST_FRONT', altM: 1500 * FT2M, value: 12, side: 1 }], { onStep(s) { if (s.pos.y > 470 && s.pos.y < 480) before = s.wind.x; if (s.pos.y < 200 && after === null) after = s.wind.x; } }, { turbulence: 0 });
  assert.ok(after - before > 3, `wind shifts: ${before} -> ${after}`);
});

test('nonsense in the failure list is ignored', () => {
  for (const f of [['NOPE'], [null, undefined, 3, {}], 'SB_STUCK', { code: 'SB_STUCK' }, [{ code: 'SB_STUCK', altM: NaN, value: 'x' }], ['HUD_FAIL', 'HUD_FAIL']]) assert.equal(run(f).r.outcome, 'landed', JSON.stringify(f));
  assert.deepEqual(run(['HUD_FAIL', 'HUD_FAIL']).s.failures, ['HUD_FAIL']);
});
