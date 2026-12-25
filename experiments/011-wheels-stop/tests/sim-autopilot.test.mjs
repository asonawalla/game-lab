// The autopilot is the attract mode: it must grease it on from anywhere, on every runway, in any weight and reasonable wind.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../src/shared/rng.js';
import { DEG, KT2MS, MS2KT } from '../src/shared/units.js';
import { SITES } from '../src/world/sites.js';
import { MISSIONS, prepareMission, runSeed } from '../src/game/missions.js';
import { Sim } from '../src/sim/sim.js';
import { createControls } from '../src/shared/state.js';
import { calm, fly, flatGround, quantile } from './sim.fixtures.mjs';

const land = (mission, seed, assist = 'pilot') => { const sim = new Sim(mission, { seed, assist }), c = createControls(); c.autopilot = true; while (!sim.over) { sim.step(c); sim.events.length = 0; } return sim; };

for (const preset of ['flare', 'final', 'prefinal', 'hac', 'taem']) test(`autopilot Monte Carlo from ${preset}: any runway, 82-108 t, 15 kt from anywhere`, () => {
  const r = makeRng(1000 + preset.length), sinks = [], n = preset === 'taem' ? 16 : 30;
  for (let i = 0; i < n; i++) {
    const site = r.pick(Object.keys(SITES)), rw = r.pick(Object.keys(SITES[site].runways)), massKg = r.range(82000, 108000), turn = preset === 'hac' || preset === 'taem' ? r.range(120, 330) : undefined;
    const m = { site, runway: rw, massKg, ogsDeg: massKg > 1e5 ? 18 : 20, chute: r() < 0.7, turbulence: r.range(0, 0.5), wind: { kt: r.range(0, 15), fromDeg: r.range(0, 360), gust: r.range(0, 5) }, failures: [], start: { preset, hacSide: r() < 0.5 ? -1 : 1, hacTurnDeg: turn } };
    const s = land(m, i), d = s.record, what = `${preset} #${i} ${JSON.stringify(m)}`;
    // The one short lakebed strip can be too short for a heavy orbiter without a chute; rolling off its end is not the autopilot's fault.
    if (SITES[site].runways[rw].length > 3500) assert.equal(d.outcome, 'landed', `${what} ${d.crash?.reason}`); else assert.notEqual(d.outcome, 'crash', what);
    assert.ok(d.td.sink > 0.4 && d.td.sink < 1.2, `sink ${d.td.sink} ${what}`);
    assert.ok(d.td.downrange > 600 && d.td.downrange < 1000, `downrange ${d.td.downrange} ${what}`);
    assert.ok(Math.abs(d.td.lateral) < 3, `lateral ${d.td.lateral} ${what}`);
    assert.ok(d.bounces === 0 && d.tireBlown === 0, `bounce or tyre ${what}`);
    assert.ok(-d.nose.rate * DEG < 4.6 && Math.abs(d.stop.lateral) < 5 && d.maxNz < 2.4 && d.maxEas * MS2KT < 325, what);
    sinks.push(d.td.sink);
  }
  const p50 = quantile(sinks, 0.5); assert.ok(p50 > 0.6 && p50 < 1, `median sink ${p50}`);
});

test('autopilot flies every mission in the catalogue, failures included', () => {
  for (const mission of MISSIONS) for (const attempt of [0, 1]) {
    const seed = runSeed(mission, attempt), m = prepareMission(mission, seed), d = land(m, seed).record;
    assert.equal(d.outcome, 'landed', `${mission.id}: ${d.crash?.reason}`);
    assert.ok(d.td.sink < 1.3 && d.td.downrange > 550 && d.td.downrange < 1100 && Math.abs(d.td.lateral) < 5, `${mission.id} ${JSON.stringify(d.td)}`);
  }
});

test('left and right are mirror images', () => {
  const at = (hacSide) => fly(calm({ start: { preset: 'hac', hacSide } }), { auto: true }).record.td, a = at(1), b = at(-1);
  assert.ok(Math.abs(a.lateral + b.lateral) < 1e-3 && Math.abs(a.downrange - b.downrange) < 1e-3 && Math.abs(a.sink - b.sink) < 1e-3);
});

test('handing over: autopilot takes a mess and makes a landing of it, and a pilot can take it back', () => {
  for (const roll of [-1, 1]) {
    const r = fly(calm({ start: { preset: 'final' } }), { pilot(c, s) { c.autopilot = s.t > 5; c.roll = s.t < 2.5 ? roll : 0; c.pitch = s.t < 2 ? 0.6 : 0; } }).record;
    assert.equal(r.outcome, 'landed'); assert.ok(r.td.sink < 1.4 && Math.abs(r.td.lateral) < 5 && r.autopilotUsed);
  }
  assert.equal(fly(calm({ start: { preset: 'flare' } }), { maxT: 3 }).record.autopilotUsed, false);
});

test('it uses the same stick as the player: rates stay inside human authority', () => {
  fly(calm({ start: { preset: 'hac' }, wind: { kt: 12, fromDeg: 70 }, turbulence: 0.4 }), { ground: flatGround(), auto: true, onStep(s) {
    if (s.wowMain) return;
    assert.ok(Math.abs(s.p) * DEG < 17 && Math.abs(s.q) * DEG < 7, `${s.p * DEG} ${s.q * DEG} at ${s.t}`);
    assert.ok(s.eas > 170 * KT2MS);
  } });
});
