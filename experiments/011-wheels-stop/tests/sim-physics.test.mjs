// The orbiter flies like the numbers in docs/DESIGN.md section 4 say it should, and feels right under the hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isa } from '../src/sim/atmosphere.js';
import { VEHICLE, liftCoef, dragCoef, alphaFor, groundLift, groundDrag, machTab, AERO } from '../src/sim/vehicle.js';
import { G0, RAD, DEG, KT2MS, MS2KT } from '../src/shared/units.js';
import { createControls } from '../src/shared/state.js';
import { Sim, flatGround, calm, fly } from './sim.fixtures.mjs';

const W = VEHICLE.mass * G0, air = {};
const between = (x, a, b, what) => assert.ok(x >= a && x <= b, `${what}: ${x} not in ${a}..${b}`);

/** KEAS on passing 2,000 ft after a hands-off ride down the 20 deg slope from 10,000 ft at 300 KEAS with a fixed speedbrake. */
function glideSpeed(sb) {
  let kt = 0;
  fly(calm(), { pilot(c) { c.speedbrakeAuto = false; c.speedbrake = sb; }, onStep(s) { if (s.pos.y > 610) kt = s.eas * MS2KT; } });
  return kt;
}

test('standard atmosphere to 30 km', () => {
  for (const [h, rho, a] of [[0, 1.225, 340.3], [3000, 0.9093, 328.6], [11000, 0.3639, 295.1], [20000, 0.0880, 295.1], [30000, 0.0180, 301.7]]) {
    isa(h, air);
    assert.ok(Math.abs(air.rho / rho - 1) < 0.01, `density at ${h}: ${air.rho}`);
    assert.ok(Math.abs(air.a / a - 1) < 0.01, `speed of sound at ${h}: ${air.a}`);
  }
  const below = isa(10999, {}).rho, above = isa(11001, {}).rho;
  assert.ok(Math.abs(below / above - 1) < 0.002, 'no step at the tropopause');
});

test('lift, drag and glide speeds hit the design targets', () => {
  let best = 0;
  for (let a = 1; a < 16; a += 0.1) { const cl = liftCoef(a * RAD, 1, 1); best = Math.max(best, cl / dragCoef(a * RAD, cl, 1, 1, 1, 0, 0)); }
  between(best, 4.3, 5.1, 'L/D max');
  const ge = groundLift(3), cl = liftCoef(9 * RAD, 1, ge);
  assert.ok(cl / dragCoef(9 * RAD, cl, 1, 1, groundDrag(3), 0, 0) > 1.15 * liftCoef(9 * RAD, 1, 1) / dragCoef(9 * RAD, liftCoef(9 * RAD, 1, 1), 1, 1, 1, 0, 0), 'ground effect floats her');
  between(glideSpeed(0.5), 290, 306, 'half speedbrake holds 300 KEAS on 20 deg');
  between(glideSpeed(0), 340, 365, 'clean 20 deg glide speed');
  between(glideSpeed(1), 248, 275, 'full speedbrake 20 deg glide speed');
  const q = (kt) => 0.5 * 1.225 * (kt * KT2MS) ** 2;
  between(alphaFor(Math.cos(20 * RAD), W, q(300), 1, 1) * DEG, 3.4, 5, 'alpha on the outer glideslope');
  between(alphaFor(1, W, q(195), 1, groundLift(1)) * DEG, 8.5, 11, 'alpha at touchdown');
});

test('transonic drag rise peaks near Mach 1.1 and lift slope falls with Mach', () => {
  const m = (x) => machTab(AERO.mCd0, x);
  between(m(1.08), 2, 2.4, 'drag rise'); assert.ok(m(0.6) === 1 && m(0.9) > 1.1 && m(1.8) < m(1.08) && m(2.5) < m(1.8));
  assert.ok(machTab(AERO.mLift, 2.5) < 0.6);
});

test('gear down at 230 KEAS she loses 4-5 knots per second, as measured in flight (docs/research/flight.md)', () => {
  const v = 230 * KT2MS, q = 0.5 * 1.225 * v * v, h = 12, a = alphaFor(1, W, q, 1, groundLift(h));
  const d = q * VEHICLE.S * dragCoef(a, liftCoef(a, 1, groundLift(h)), 1, 1, groundDrag(h), 0.1, 1) / VEHICLE.mass;
  between(d * MS2KT, 4, 5.2, 'kt/s');
});

/** Fly 2 s hands off, then `input(t)` gives {pitch, roll}; returns samples relative to the start of the input. */
function response(input, secs = 4, assist = 'pilot', start = { preset: 'final' }) {
  const sim = new Sim(calm({ start }), { seed: 1, assist, ground: flatGround() }), c = createControls(), s = sim.state, out = [];
  for (let i = 0; i < 60; i++) sim.step(c);
  const base = { pitch: s.pitch, gamma: s.gamma, roll: s.roll, nz: s.nz };
  for (let i = 0; i <= secs * 120; i++) {
    const u = input(i / 120); c.pitch = u.pitch || 0; c.roll = u.roll || 0; sim.step(c);
    out.push({ t: i / 120, pitch: (s.pitch - base.pitch) * DEG, gamma: (s.gamma - base.gamma) * DEG, roll: (s.roll - base.roll) * DEG, nz: s.nz - base.nz, q: s.q * DEG, p: s.p * DEG, alpha: s.alpha * DEG, abs: s.nz });
  }
  return { at: (t) => out[Math.round(t * 120)], out };
}

test('the velocity vector answers the stick within half a second', () => {
  const r = response(() => ({ pitch: 1 }));
  assert.ok(r.at(0.5).gamma > 0.25, `0.5 s: ${r.at(0.5).gamma}`);
  assert.ok(r.at(1).gamma > 1.1, `1 s: ${r.at(1).gamma}`);
  between(r.at(2).pitch / 2, 3, 4.6, 'pitch rate at full stick, deg/s');
  const dip = Math.min(...r.out.slice(0, 18).map((o) => o.nz));
  assert.ok(dip < -0.005 && dip > -0.12, `elevon lift loss is there but subtle: ${dip}`);
  const roll = response(() => ({ roll: 1 }), 3);
  assert.ok(roll.at(0.5).roll > 3 && roll.at(1).roll > 9, 'roll');
  between(roll.at(2).p, 10, 16, 'roll rate');
});

test('release means stop: attitude hold without overshoot', () => {
  const r = response((t) => ({ pitch: t < 1 ? 1 : 0 }));
  assert.ok(Math.abs(r.at(2).q) < 0.6, `still pitching at ${r.at(2).q}`);
  const peak = Math.max(...r.out.map((o) => o.pitch));
  assert.ok(peak - r.at(4).pitch < 0.7, `overshoot ${peak - r.at(4).pitch}`);
  const b = response((t) => ({ roll: t < 1 ? 1 : 0 }));
  assert.ok(Math.abs(b.at(2.5).p) < 0.8 && Math.abs(b.at(4).roll - b.at(2.5).roll) < 1, 'bank hold');
});

test('a keyboard tap is a tiny correction', () => {
  const r = response((t) => ({ pitch: t < 0.08 ? 0.18 + 2.9 * t : 0, roll: t < 0.08 ? 0.18 + 2.9 * t : 0 }));
  between(r.at(3).pitch, 0.02, 0.3, 'pitch per tap, deg');
  assert.ok(Math.max(...r.out.map((o) => Math.abs(o.roll))) < 0.8, 'roll per tap');
});

test('hands off: small banks level themselves, larger ones hold and do not drop the nose', () => {
  const small = response((t) => ({ roll: t < 0.45 ? 0.32 : 0 }), 8);
  const got = Math.max(...small.out.map((o) => o.roll));
  assert.ok(got > 0.4 && got < 2, `banked ${got}`);
  assert.ok(Math.abs(small.at(8).roll) < 0.25, 'levelled');
  const big = response((t) => ({ roll: t < 2 ? 1 : 0 }), 8);
  assert.ok(big.at(3).roll > 20, 'big bank');
  assert.ok(Math.abs(big.at(8).roll - big.at(3).roll) < 1.5, 'bank holds');
  assert.ok(big.at(8).gamma > -3.5, `turn compensation: ${big.at(8).gamma}`);
});

test('alpha and load factor protection hold at every speed', () => {
  for (const eas of [185, 200, 240, 300, 340]) for (const roll of [0, 1]) {
    const r = response(() => ({ pitch: 1, roll }), 8, 'pilot', { preset: 'final', eas, altM: 6000 });
    assert.ok(Math.max(...r.out.map((o) => o.alpha)) < 17.6, `alpha at ${eas}`);
    assert.ok(Math.max(...r.out.map((o) => o.abs)) < 2.8, `nz at ${eas}: ${Math.max(...r.out.map((o) => o.abs))}`);
  }
});

test('attitude, quaternion and axes agree, and beta/crab follow the contract signs', () => {
  const g = flatGround();
  fly(calm({ start: { preset: 'hac' }, turbulence: 0.4, wind: { kt: 12, fromDeg: 70 } }), { ground: g, auto: true, maxT: 60, onStep(s, sim) {
    const q = s.quat, v = sim.veh;
    const fx = -2 * (q.x * q.z + q.w * q.y), fy = -2 * (q.y * q.z - q.w * q.x), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
    assert.ok(Math.abs(fx - v.fx) + Math.abs(fy - v.fy) + Math.abs(fz - v.fz) < 1e-9);
    assert.ok(Math.abs(v.fx * v.rx + v.fy * v.ry + v.fz * v.rz) < 1e-9 && Math.abs(v.ux * v.rx + v.uy * v.ry + v.uz * v.rz) < 1e-9);
    assert.ok(Math.abs(fy - Math.sin(s.pitch)) < 1e-9 && Math.sign(-v.ry) === Math.sign(s.roll || 0));
  } });
  // Wind from the right: she points right of track to stay on the centreline.
  const s = new Sim(calm({ wind: { kt: 20, fromDeg: 90 } }), { ground: g }).state;
  assert.ok(s.wind.x < -3 && s.hdg > 2 * RAD && Math.abs(s.track) < 0.2 * RAD && Math.abs(s.beta) < 0.01);
});

test('headwind and tailwind change the ground speed, not the airspeed', () => {
  const at = (fromDeg) => new Sim(calm({ wind: { kt: 15, fromDeg } }), { ground: flatGround() }).state;
  const h = at(0), t = at(180);
  assert.ok(Math.abs(h.eas - t.eas) < 0.5 && t.gs - h.gs > 15);
});
