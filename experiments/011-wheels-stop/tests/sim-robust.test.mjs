// Hard to break: any input, any mission object, any seed. Every run ends, stays finite and says what happened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, CRASH, RULES, copyState } from '../src/sim/sim.js';
import { createState, createControls } from '../src/shared/state.js';
import { makeRng } from '../src/shared/rng.js';
import { KT2MS } from '../src/shared/units.js';
import { SITES } from '../src/world/sites.js';
import { calm, finite, flatGround, OUTCOMES } from './sim.fixtures.mjs';

const PRESETS = ['flare', 'final', 'prefinal', 'hac', 'taem'];
const windy = (o) => calm({ wind: { kt: 9, fromDeg: 20, gust: 4 }, turbulence: 0.3, ...o });

/** Fly to the end on real terrain; every 8th step checks every published number. */
function torture(mission, pilot, { seed = 3, assist = 'pilot', ground } = {}) {
  const sim = new Sim(mission, { seed, assist, ground }), c = createControls(), s = sim.state;
  while (!sim.over) {
    pilot(c, s, sim); sim.step(c);
    if ((sim.tick & 7) === 0) assert.ok(finite(s), `not finite at t=${s.t}`);
    assert.ok(s.t < RULES.maxFlight + RULES.maxRollout + 10, 'must end');
    sim.events.length = 0;
  }
  assert.ok(finite(s)); const r = sim.record;
  assert.ok(OUTCOMES.includes(r.outcome), String(r.outcome));
  if (r.outcome === 'crash') { assert.ok(CRASH.includes(r.crash.reason), r.crash.reason); assert.ok([r.crash.t, r.crash.x, r.crash.z, r.crash.sink, r.crash.eas, r.crash.gamma, r.crash.roll, r.crash.push].every(Number.isFinite)); assert.equal(s.phase, 'CRASHED'); }
  else { assert.equal(s.phase, 'STOPPED'); assert.ok(r.td && r.stop); }
  assert.ok([r.maxNz, r.maxEas, r.maxAlpha, r.maxBrakeDecel, r.brakeFast, r.hardest, r.ogsErr, r.ogsXErr, r.ogsHand, r.hacErr, r.tailScrape, r.tailPitch, r.tailTouch, r.skipHigh].every(Number.isFinite));
  return sim;
}

const HOSTILE = {
  'does nothing': () => {},
  'dives straight down': (c) => { c.pitch = -1; },
  'full pull': (c) => { c.pitch = 1; c.gear = true; },
  'max bank forever': (c) => { c.roll = 1; },
  'max bank and pull': (c) => { c.roll = 1; c.pitch = 1; },
  'turns away': (c, s) => { c.roll = s.t < 14 ? 1 : s.t < 20 ? -0.4 : 0; c.pitch = 0.05; c.gear = s.t > 60; },
  'full pedal': (c) => { c.yaw = 1; c.roll = -1; },
  'toggles everything at 60 Hz': (c, s) => { const k = Math.floor(s.t * 60) & 1 ? 1 : -1; c.pitch = k; c.roll = -k; c.yaw = k; c.brake = k; c.speedbrakeAuto = k > 0; c.speedbrake = k; c.gear = k > 0; c.chute = k > 0; c.autopilot = false; },
  'slow full reversals': (c, s) => { const k = Math.floor(s.t * 0.5) & 1 ? 1 : -1; c.pitch = k; c.roll = -k; },
  'sends garbage': (c) => { c.pitch = NaN; c.roll = undefined; c.yaw = 'left'; c.brake = Infinity; c.speedbrake = -1e9; c.speedbrakeAuto = null; c.gear = 'yes'; c.chute = {}; c.autopilot = 'please'; },
  'sends huge numbers': (c) => { c.pitch = 1e300; c.roll = -Infinity; c.yaw = 1e9; c.brake = 1e9; c.speedbrake = 1e99; c.speedbrakeAuto = false; },
  'hangs at 200 knots with the boards out': (c, s) => { c.speedbrakeAuto = false; c.speedbrake = 1; c.pitch = s.eas > 200 * KT2MS ? 0.4 : 0.6; c.gear = true; },
  'flicks the autopilot': (c, s) => { c.autopilot = (Math.floor(s.t) & 3) === 0; c.pitch = Math.sin(s.t); },
};

for (const preset of PRESETS) test(`hostile pilots from ${preset} always reach a proper ending`, () => {
  for (const name in HOSTILE) for (const assist of ['pilot', 'cadet']) {
    if (assist === 'cadet' && preset === 'taem') continue;
    try { torture(windy({ start: { preset } }), HOSTILE[name], { assist }); } catch (e) { e.message = `${name}/${assist}: ${e.message}`; throw e; }
  }
});

test('random pilots on every runway', () => {
  const r = makeRng(99);
  for (let i = 0; i < 60; i++) {
    const site = r.pick(Object.keys(SITES)), runway = r.pick(Object.keys(SITES[site].runways)), hold = Math.floor(r.range(2, 240)), size = r.range(0.1, 1.2);
    let p = 0, q = 0, y = 0;
    torture({ site, runway, massKg: r.range(82000, 110000), ogsDeg: r.range(17, 21), chute: r() < 0.5, turbulence: r.range(0, 1), wind: { kt: r.range(0, 30), fromDeg: r.range(0, 360), gust: r.range(0, 10) }, failures: [r.pick(['SB_STUCK', 'NO_CHUTE', 'HYD_SLOW', 'TIRE_SOFT', 'ASYM_BRAKE', 'GUST_FRONT', 'NAV_BIAS', 'GEAR_LATE'])],
      start: { preset: r.pick(PRESETS), hacSide: r() < 0.5 ? -1 : 1 } }, (c, s, sim) => {
      if (sim.tick % hold === 0) { p = r.range(-size, size); q = r.range(-size, size); y = r.range(-size, size); c.brake = r(); if (r() < 0.3) c.gear = true; if (r() < 0.3) c.chute = true; }
      c.pitch = p; c.roll = q; c.yaw = y;
    }, { seed: i, assist: r.pick(['cadet', 'pilot', 'commander']) });
  }
});

test('nonsense missions still give a flight', () => {
  const g = flatGround();
  for (const m of [undefined, {}, { start: null }, { start: { preset: 'moon', altM: NaN, eas: 'fast', dX: Infinity, hacTurnDeg: -900 } }, { massKg: NaN, ogsDeg: 0, turbulence: 1e9, wind: null }, { massKg: 1e9, ogsDeg: 89, wind: { kt: 1e9, fromDeg: NaN } },
    { massKg: -5, start: { preset: 'taem', rangeM: 1, altM: -100 } }, { start: { preset: 'hac', hacTurnDeg: 1e6, eas: 1e6 } }, { failures: 'all of them', chute: 'maybe' }, { site: 'nowhere', runway: '99' }]) {
    torture(m, (c) => { c.autopilot = true; }, { ground: g });
    torture(m, () => {}, { ground: g });
  }
  assert.ok(torture({ site: 'nowhere', runway: '99' }, (c) => { c.autopilot = true; }).record.outcome === 'landed', 'unknown site falls back');
  const sim = new Sim(calm(), { ground: g, seed: 'abc', assist: 'admiral' }); assert.equal(sim.assist, 'pilot'); sim.step(); sim.step(null); assert.ok(finite(sim.state));
});

test('same mission, seed and controls give the same bits; another seed does not', () => {
  const trace = (seed) => {
    const sim = new Sim(windy({ start: { preset: 'prefinal' }, failures: ['GUST_FRONT', 'HYD_SLOW'] }), { seed }), c = createControls(), s = sim.state, r = makeRng(5), out = [];
    while (!sim.over) { if (sim.tick % 30 === 0) { c.pitch = r.range(-0.3, 0.4); c.roll = r.range(-0.4, 0.4); } sim.step(c); if (sim.tick % 60 === 0) out.push(s.pos.x, s.pos.y, s.pos.z, s.pitch, s.roll, s.hdg, s.wind.x, s.speedbrake); }
    return JSON.stringify([out, sim.record, sim.events]);
  };
  const a = trace(7); assert.equal(a, trace(7)); assert.notEqual(a, trace(8));
});

test('interp lies between the last two steps, keeps unit quaternions and stable identities', () => {
  const sim = new Sim(windy({ start: { preset: 'final' } }), { ground: flatGround() }), c = createControls(), out = createState(), s = sim.state, pos = out.pos, guid = out.guid;
  for (let i = 0; i < 400; i++) {
    const y0 = s.pos.y, z0 = s.pos.z; c.roll = Math.sin(i / 20); sim.step(c);
    assert.equal(sim.interp(0.25, out), out);
    assert.ok(Math.abs(out.pos.y - (y0 * 0.75 + s.pos.y * 0.25)) < 1e-9 && Math.abs(out.pos.z - (z0 * 0.75 + s.pos.z * 0.25)) < 1e-9);
    const q = out.quat; assert.ok(Math.abs(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w - 1) < 1e-12);
  }
  assert.ok(out.pos === pos && out.guid === guid && out.pos !== s.pos && finite(out));
  sim.interp(NaN, out); assert.ok(finite(out)); sim.interp(7, out); assert.equal(out.pos.z, s.pos.z);
  const copy = createState(); copyState(s, copy); for (const k of Object.keys(createState())) assert.deepEqual(copy[k], s[k], `copyState forgets ${k}`);
});

test('events are handed over once', () => {
  const sim = new Sim(calm({ start: { preset: 'flare' } }), { ground: flatGround() }), c = createControls(); c.gear = true;
  for (let i = 0; i < 30; i++) sim.step(c);
  let n = 0; sim.drainEvents((e) => { n++; assert.ok(typeof e.type === 'string' && Number.isFinite(e.t) && 'data' in e); }); assert.ok(n >= 1);
  sim.drainEvents(() => assert.fail('already drained'));
});

test('a step costs microseconds and next to no garbage', () => {
  const sim = new Sim(windy({ start: { preset: 'hac' } }), { seed: 1 }), c = createControls(), out = createState(); c.autopilot = true;
  for (let i = 0; i < 6000; i++) { sim.step(c); sim.interp(0.5, out); }
  sim.events.length = 0;
  const h0 = process.memoryUsage().heapUsed, t0 = performance.now();
  for (let i = 0; i < 12000; i++) { sim.step(c); sim.interp(0.5, out); }
  const us = (performance.now() - t0) * 1000 / 12000, grew = (process.memoryUsage().heapUsed - h0) / 12000;
  assert.ok(!sim.over, 'still flying'); assert.ok(us < 25, `${us.toFixed(1)} us per step`);   // about 2 us when the machine is quiet
  assert.ok(grew < 700, `${grew.toFixed(1)} bytes per step`);     // about 350: numbers V8 boxes when functions return them, no objects
});
