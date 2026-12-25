// The diamond: a reference path without corners, commands that never jump, and starts that never jerk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GUID, Guidance, hacRadius, hacArc } from '../src/sim/guidance.js';
import { Atmosphere } from '../src/sim/atmosphere.js';
import { FAILURES } from '../src/sim/failures.js';
import { makeRng } from '../src/shared/rng.js';
import { RAD, DEG, FT2M, KT2MS, NM2M, G0 } from '../src/shared/units.js';
import { wrapPi } from '../src/shared/math.js';
import { createControls } from '../src/shared/state.js';
import { MISSIONS, prepareMission, runSeed } from '../src/game/missions.js';
import { Sim, flatGround, calm, fly, finite, obey } from './sim.fixtures.mjs';

const PRESETS = ['flare', 'final', 'prefinal', 'hac', 'taem'];
const guide = (o = {}) => new Guidance({ ogs: 20 * RAD, mass: 93000, hacDir: 1, elevation: 0, atmosphere: new Atmosphere({ wind: { kt: 0 }, rng: makeRng(1) }), ...o });
const between = (x, a, b, what) => assert.ok(x >= a && x <= b, `${what}: ${x} not in ${a}..${b}`);

test('reference path is continuous and smooth from TAEM to the touchdown point', () => {
  for (const ogs of [18, 20]) for (const aim of [GUID.aimNominal, GUID.aimClose]) {
    const g = guide({ ogs: ogs * RAD }); g.setAim(aim);
    const p = { h: 0, slope: 0 }; let h = 0, sl = 0;
    for (let s = -GUID.tdPoint; s < 115000; s += 2) {
      g.path(s, p);
      if (s > -GUID.tdPoint) {
        assert.ok(p.h >= h - 1e-9, `never climbs (s=${s})`);
        assert.ok(Math.abs(p.h - h - (p.slope + sl) / 2 * 2) < 2e-3, `slope is the derivative of height at ${s}`);
        assert.ok(Math.abs(Math.atan(p.slope) - Math.atan(sl)) * DEG < 0.06, `no corner at ${s}: ${(p.slope - sl)}`);
      }
      h = p.h; sl = p.slope;
    }
  }
});

test('path numbers are the real ones', () => {
  const g = guide(), p = { h: 0, slope: 0 };
  g.path(0, p); between(p.h / FT2M, 23, 32, 'threshold crossing height, ft');
  g.path(-GUID.tdPoint, p); between(p.h, -0.05, 0.3, 'wheels meet the runway at 2,500 ft'); between(p.slope * 102, 0.5, 1, 'with a gentle sink, m/s');
  g.path(GUID.rollout, p); between(p.h / FT2M, 11500, 14500, 'HAC exit height, ft');
  between((300 * KT2MS * 1.02) ** 2 / (g.R * G0) + 1, 1.2, 1.45, 'preflare load factor');
  between(g.path(60 * NM2M, p).h / FT2M, 75000, 90000, 'TAEM interface height, ft');
  between(hacRadius(0) / FT2M, 13900, 14100, 'HAC final radius'); between(hacRadius(270 * RAD) / FT2M, 19000, 22000, 'HAC initial radius');
  let sum = 0; for (let a = 0; a < 270; a += 0.5) sum += hacRadius((a + 0.25) * RAD) * 0.5 * RAD;
  assert.ok(Math.abs(sum / hacArc(270 * RAD) - 1) < 1e-4, 'arc length');
});

test('every start is in trim: nothing jerks, the diamond sits on the velocity vector', () => {
  for (const preset of PRESETS) for (const massKg of [83000, 93000, 107000]) for (const wind of [{ kt: 0 }, { kt: 14, fromDeg: 60 }, { kt: 10, fromDeg: 200 }]) {
    const what = `${preset} ${massKg} ${wind.kt} kt`;
    const sim = new Sim(calm({ massKg, ogsDeg: massKg > 1e5 ? 18 : 20, start: { preset }, wind }), { ground: flatGround() }), s = sim.state, c = createControls();
    assert.ok(finite(s), what);
    assert.ok(Math.abs(s.guid.gammaCmd - s.gamma) < 0.35 * RAD, `${what} vertical diamond ${(s.guid.gammaCmd - s.gamma) * DEG}`);
    assert.ok(Math.abs(wrapPi(s.guid.trackCmd - s.track)) < 3 * RAD, `${what} lateral diamond`);
    assert.ok(Math.abs(s.guid.hErr) < 5 && Math.abs(s.guid.xtrack) < 5 && Math.abs(s.guid.energy) < 0.2, what);
    assert.ok(Math.abs(s.speedbrake - s.guid.sbAuto) < 1e-9 && Math.abs(s.beta) < 0.3 * RAD && s.caution === '', what);
    const nz = s.nz, g0 = s.gamma, r0 = s.roll, v0 = s.eas;
    for (let i = 0; i < 240; i++) {
      sim.step(c);
      assert.ok(Math.abs(s.nz - nz) < 0.12, `${what}: nz ${nz} -> ${s.nz} at ${s.t}`);
      assert.ok(Math.abs(s.p) < 1.2 * RAD, `${what}: rolls by itself`);
    }
    assert.ok(Math.abs(s.gamma - g0) < 0.8 * RAD && Math.abs(s.roll - r0) < 1 * RAD && Math.abs(s.eas - v0) < 3.5 * KT2MS, `${what}: drifts ${(s.gamma - g0) * DEG} ${(s.roll - r0) * DEG} ${(s.eas - v0) / KT2MS}`);
  }
});

test('start options: hacSide mirrors, hacTurnDeg and rangeM move the start, dX dAltM dEas offset it', () => {
  const at = (start) => new Sim(calm({ start }), { ground: flatGround() }).state;
  const r = at({ preset: 'hac', hacSide: 'R' }), l = at({ preset: 'hac', hacSide: 'L' });
  assert.ok(Math.abs(r.pos.x + l.pos.x) < 1e-6 && Math.abs(r.pos.z - l.pos.z) < 1e-6);
  between(r.pos.y / FT2M, 30000, 42000, 'HAC start height'); between(r.mach, 0.85, 0.99, 'HAC start Mach');
  const t = at({ preset: 'taem' }); between(t.pos.y / FT2M, 78000, 88000, 'TAEM height'); between(t.mach, 2.2, 2.7, 'TAEM Mach'); between(t.guid.rangeToGo / NM2M, 57, 63, 'TAEM range');
  between(at({ preset: 'prefinal' }).pos.y / FT2M, 12000, 16500, 'prefinal height');
  assert.ok(at({ preset: 'hac', hacTurnDeg: 120 }).pos.y < r.pos.y - 1500, 'less turn, less height');
  const a = at({ preset: 'final' }), b = at({ preset: 'final', dX: 200, dAltM: 150, dEas: -20 });
  between(b.pos.x - a.pos.x, 199, 201, 'dX is metres right'); between(b.guid.hErr, 145, 155, 'dAltM is above path'); between((a.eas - b.eas) / KT2MS, 18, 22, 'dEas in knots');
  assert.ok(b.guid.trackCmd < 0 && b.guid.gammaCmd < a.guid.gammaCmd, 'the diamond points back to the path');
});

test('the diamond and the bank command never jump, whoever flies', () => {
  const watch = () => { let g = null, t = 0, b = 0, prev = ''; return (s) => {
    if (s.wowMain || s.phase === 'CRASHED' || s.phase === 'STOPPED') { g = null; return; }
    if (g !== null) {
      const dg = Math.abs(s.guid.gammaCmd - g) * DEG, dt = Math.abs(wrapPi(s.guid.trackCmd - t)) * DEG, db = Math.abs(s.guid.bankCmd - b) * DEG;
      assert.ok(dg < 0.045 && dt < 0.055 && db < 0.09, `${prev}->${s.phase} t=${s.t.toFixed(2)} h=${s.pos.y.toFixed(0)}: ${dg.toFixed(3)} ${dt.toFixed(3)} ${db.toFixed(3)} deg in one step`);
    }
    g = s.guid.gammaCmd; t = s.guid.trackCmd; b = s.guid.bankCmd; prev = s.phase;
  }; };
  for (const preset of PRESETS) for (const hacTurnDeg of [150, 270, 330]) for (const hacSide of [-1, 1])
    fly(calm({ start: { preset, hacTurnDeg, hacSide }, wind: { kt: 12, fromDeg: 80 * hacSide } }), { ground: flatGround(), auto: true, onStep: watch() });
  for (let seed = 0; seed < 10; seed++) {                                    // and a clumsy pilot wandering around it
    const r = makeRng(seed); let p = 0, q = 0;
    fly(calm({ start: { preset: PRESETS[seed % 5] } }), { ground: flatGround(), seed, assist: 'cadet', onStep: watch(), pilot(c, s, sim) { if (sim.tick % 90 === 0) { p = r.range(-0.4, 0.5); q = r.range(-0.6, 0.6); } c.pitch = p; c.roll = q; } });
  }
});

test('phases come in order, calls come once, transitions carry their names', () => {
  const ev = [];
  const sim = fly(calm({ start: { preset: 'taem' } }), { ground: flatGround(), auto: true, onEvent: (e) => ev.push({ ...e }) });
  const phases = ev.filter((e) => e.type === 'phase');
  assert.deepEqual(phases.map((e) => e.data.to), ['HAC', 'PREFINAL', 'OGS', 'PREFLARE', 'IGS', 'FLARE', 'ROLLOUT', 'STOPPED']);
  for (let i = 1; i < phases.length; i++) assert.equal(phases[i].data.from, phases[i - 1].data.to);
  assert.deepEqual(ev.filter((e) => e.type === 'altCall').map((e) => e.data.ft), [5000, 3000, 2000, 1000, 500, 400, 300, 200, 100, 50, 40, 30, 20, 10]);
  assert.deepEqual(ev.filter((e) => e.type === 'speedCall').map((e) => e.data.kt), [100, 80, 60, 40, 20]);
  for (const t of ['hacStart', 'hac180', 'hac90', 'mach1', 'gearMoving', 'gearLocked', 'touchdown', 'noseDown', 'chuteDeploy', 'chuteFull', 'chuteJett', 'wheelsStop']) assert.equal(ev.filter((e) => e.type === t).length, 1, t);
  for (const t of ['bounce', 'tireBlown', 'offRunway', 'crash', 'chuteFail', 'failure']) assert.equal(ev.filter((e) => e.type === t).length, 0, t);
  assert.deepEqual(ev.filter((e) => e.type === 'caution').map((e) => e.data.code), [], 'a perfect approach raises no caution');
  for (let i = 1; i < ev.length; i++) assert.ok(ev[i].t >= ev[i - 1].t);
  assert.ok(sim.record.hacErr > 0 && sim.record.hacErr < 60 && sim.record.ogsErr < 15, `${sim.record.hacErr} ${sim.record.ogsErr}`);
});

test('energy cue: high and fast positive, low and slow negative', () => {
  const e = (o) => new Sim(calm({ start: { preset: 'final', ...o } }), { ground: flatGround() }).state.guid.energy;
  assert.ok(e({ dAltM: 500 }) > 0.2 && e({ dEas: 25 }) > 0.1 && e({ dAltM: -400 }) < -0.2 && e({ dEas: -30 }) < -0.1);
});

test('a wrong start is recovered: high, low, fast, slow, offset', () => {
  for (const o of [{ dAltM: 250 }, { dAltM: -250 }, { dEas: 25 }, { dEas: -30 }, { dX: 350 }, { dX: -350 }]) {
    const r = fly(calm({ start: { preset: 'final', ...o } }), { ground: flatGround(), auto: true }).record;
    assert.equal(r.outcome, 'landed', JSON.stringify(o));
    assert.ok(r.td.sink < 1.6 && Math.abs(r.td.lateral) < 5 && r.td.downrange > 300 && r.td.downrange < 1300, `${JSON.stringify(o)} ${JSON.stringify(r.td)}`);
  }
});

test('late or long on the pull, every mission: whoever then follows the diamond, or asks for Autoland, still lands on the runway', () => {
  /** fly the diamond down to 2,000 ft, make the mistake, then do as told. mistake(controls, state, s since 2,000 ft) -> still at it */
  const rescue = (mission, mistake, auto, what) => {
    const seed = runSeed(mission, 0), sim = new Sim(prepareMission(mission, seed), { seed }), c = createControls(), s = sim.state; let t = -1, busy = true, cmd = null;
    while (!sim.over) {
      if (t < 0 && s.pos.y < 2000 * FT2M) t = s.t;
      obey(c, s); if (t >= 0 && busy) busy = mistake(c, s, s.t - t); c.autopilot = auto && t >= 0 && !busy;
      sim.step(c); sim.events.length = 0;
      if (cmd !== null && !s.wowMain) assert.ok(Math.abs(s.guid.gammaCmd - cmd) * DEG < 0.045, `${what}: the diamond jumps at ${s.t}`);
      cmd = s.wowMain ? null : s.guid.gammaCmd;
    }
    return sim.record;
  };
  const late = (ft) => (c, s) => { c.pitch = 0; return s.radAlt > ft * FT2M; }, long = (secs) => (c, s, t) => { c.pitch = 1; return t < secs; };
  let most = 0, n = 0;
  for (const m of MISSIONS) {
    for (const ft of [1200, 1000, 800]) {
      const what = `${m.id}, first pull at ${ft} ft`, r = rescue(m, late(ft), false, what);
      assert.equal(r.outcome, 'landed', `${what}: ${r.crash?.reason}`); assert.ok(r.td.downrange > 300 && r.td.downrange < 1300 && r.td.sink < 1.6, `${what}: ${JSON.stringify(r.td)}`);
    }
    for (const auto of [false, true]) for (const secs of [4, 5, 5.5]) {
      const what = `${m.id}, ${secs} s of full pull, then ${auto ? 'Autoland' : 'the diamond'}`, r = rescue(m, long(secs), auto, what);
      if (secs === 5.5) { n++; most += r.outcome === 'landed' ? 1 : 0; continue; }
      assert.equal(r.outcome, 'landed', `${what}: ${r.crash?.reason}`); assert.ok(r.td.downrange > 300 && r.td.downrange < 2000 && r.td.sink < 2.4, `${what}: ${JSON.stringify(r.td)}`);
    }
  }
  assert.ok(most >= 0.75 * n, `after 5.5 s ${most} of ${n} land`);
});

test('navigation bias leads the diamond aside, then lets go before the preflare', () => {
  assert.ok(FAILURES.NAV_BIAS);
  let high = 0, low = 0;
  fly(calm({ failures: [{ code: 'NAV_BIAS', side: 1, value: 100 }] }), { ground: flatGround(), auto: true, onStep(s) { if (s.pos.y > 1300 && s.pos.y < 1400) high = s.pos.x; if (s.pos.y < 600 && !low) low = s.pos.x; } });
  between(high, 60, 105, 'follows the wrong diamond while high'); assert.ok(Math.abs(low) < 30, `back by 2,000 ft: ${low}`);
});
