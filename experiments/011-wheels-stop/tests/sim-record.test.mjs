// What the record says about a run: the numbers scoring, remarks and the time key build on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createControls } from '../src/shared/state.js';
import { DEG, KT2MS, M2FT } from '../src/shared/units.js';
import { missionById } from '../src/game/missions.js';
import { flyHuman } from './pilots.mjs';
import { Sim, calm, fly, flatGround, overRunway, quantile } from './sim.fixtures.mjs';

const roll = (sim, pilot, onEvent = () => {}) => { const c = createControls(), s = sim.state, t0 = s.t; while (!sim.over) { pilot(c, s, s.t - t0); sim.step(c); sim.drainEvents(onEvent); } return sim.record; };
const tidy = (c, s) => { c.pitch = s.wowMain && !s.wowNose && s.eas < 185 * KT2MS ? -0.4 : 0; c.brake = s.wowNose && s.gs < 130 * KT2MS ? 0.6 : 0; c.roll = Math.max(-1, Math.min(1, -s.pos.x * 0.05 - s.track * 6)); };

test('handsLow: nothing for a cadet who pulls once at 1,700 ft and lets the assist land it, seconds for a pilot who flares', () => {
  let t = -1; const free = fly(calm({ start: { preset: 'final' } }), { assist: 'cadet', pilot: (c, s) => { if (t < 0 && s.radAlt < 1700 * 0.3048) t = s.t; c.pitch = t > 0 && s.t - t < 3.3 ? 1 : 0; } }).record;
  assert.equal(free.outcome, 'landed', free.crash?.reason); assert.equal(free.handsLow, 0); assert.equal(free.autopilotUsed, false);
  for (const seed of [1, 2, 3]) { const r = flyHuman(Sim, createControls, calm({ start: { preset: 'final' }, turbulence: 0.1 }), { seed, skill: 'average' }).record; assert.ok(r.handsLow > 0.5 && r.handsLow < 40, `${r.handsLow} s`); }
  assert.equal(fly(calm({ start: { preset: 'flare' } }), { auto: true, pilot: (c) => { c.pitch = 0.5; } }).record.handsLow, 0, 'the autopilot holds the stick');
});

test('off: null on a clean run, time and distance for a trip through the grass', () => {
  assert.equal(roll(overRunway({ sink: 1 }), tidy).off, null);
  // Slow enough to survive it: out over the left edge at 70 kt, back, and stopped on the concrete.
  let back = false, far = 0, gone = 0;
  const trip = roll(overRunway({ sink: 1, chute: false }), (c, s) => {
    tidy(c, s); if (s.gs < 72 * KT2MS && s.gs > 25 * KT2MS) c.brake = 0;
    const want = s.gs > 70 * KT2MS ? 0 : back ? 0.12 : -0.12; if (s.pos.x < -50) back = true;
    c.roll = s.gs > 70 * KT2MS || (back && s.pos.x > -30) ? c.roll : Math.max(-1, Math.min(1, (want - s.track) * 8));
    if (s.pos.x < -45.7 - 1) { gone += 1 / 120; far = Math.max(far, -s.pos.x - 45.7); }
  });
  assert.equal(trip.outcome, 'landed', trip.crash?.reason || JSON.stringify(trip.stop)); assert.ok(trip.off.t > 0.5 && Math.abs(trip.off.t - gone) < 0.05, `${trip.off.t} s, seen ${gone}`); assert.ok(trip.off.max > 1 && Math.abs(trip.off.max - far) < 0.2, `${trip.off.max} m, seen ${far}`);
  const lake = roll(overRunway({ sink: 1, x: 300, ground: flatGround({ off: 'lakebed' }) }), (c, s) => { tidy(c, s); c.roll = 0; });
  assert.ok(lake.outcome === 'excursion' && lake.off.t > 10 && lake.off.max > 200, 'beside the marked runway on a lakebed counts');
});

test('ogsKtErr: small on speed, large when fast, zero when never flown', () => {
  const on = fly(calm(), { auto: true }).record, fast = fly(calm({ start: { preset: 'final', dEas: 25 } }), { pilot: (c, s) => { c.autopilot = false; c.speedbrakeAuto = false; c.speedbrake = 0; } }).record;
  assert.ok(on.ogsKtErr > 0 && on.ogsKtErr < 3, `${on.ogsKtErr}`); assert.ok(fast.ogsKtErr > 8, `${fast.ogsKtErr}`);
  const none = fly(calm({ start: { preset: 'taem' } }), { maxT: 5 }).record; assert.ok(none.ogsKtErr === 0 && none.ogsErr === 0);
});

test('a start high or low is judged from the capture of the glideslope, never catching it is judged in full', () => {
  const err = (dAltM) => { const a = []; for (let seed = 1; seed <= 11; seed++) a.push(flyHuman(Sim, createControls, calm({ start: { preset: 'final', dAltM }, turbulence: 0.1 }), { seed, skill: 'expert' }).record.ogsErr); return quantile(a, 0.5); };
  const on = err(0);
  for (const dAltM of [250, -160]) { const off = err(dAltM); assert.ok(off > 0 && off < on * 1.5 + 1.5, `${dAltM} m: ${off} against ${on}`); }
  for (const dAltM of [250, -160]) { const r = fly(calm({ start: { preset: 'final', dAltM } }), { assist: 'pilot', pilot: () => {} }).record; assert.ok(r.ogsErr > 0.8 * Math.abs(dAltM), `never converged: ${r.ogsErr}`); }
  // Without an offset it stays the plain rms over the whole phase.
  let sum = 0, n = 0; const plain = fly(calm({ turbulence: 0.2 }), { auto: true, onStep: (s) => { if (s.phase === 'OGS') { sum += s.guid.hErr ** 2; n++; } } }).record;
  assert.ok(Math.abs(plain.ogsErr - Math.sqrt(sum / n)) < 0.05, `${plain.ogsErr} ${Math.sqrt(sum / n)}`);
});

test('crash.sink is the vertical speed she really had, whatever stopped the run', () => {
  const run = (o) => { let vs = 0; const sim = overRunway(o), r = roll(sim, (c, s) => { vs = s.vel.y; }); return { r: r.crash, vs }; };
  for (const [reason, o] of [['TREES', { sink: 6, x: 300, height: 14, ground: flatGround({ trees: (x) => x > 100 }) }], ['WATER', { sink: 6, x: 300, height: 5, ground: flatGround({ off: 'water' }) }], ['TERRAIN', { sink: 14, x: 300, height: 5 }], ['HARD_LANDING', { sink: 6, height: 5 }], ['GEAR_UP', { sink: 2, height: 1, gear: false }]]) {
    const { r, vs } = run(o); assert.equal(r.reason, reason); if (reason !== 'GEAR_UP') assert.ok(Math.abs(r.sink + vs) < 0.5, `${reason}: ${r.sink} against ${-vs}`); assert.ok(r.sink > 0.7 * o.sink, `${reason} ${r.sink}`);
  }
  // Into a hillside: the closing speed with the slope breaks her, the record still tells the sink rate.
  const flat = flatGround(), hill = { ...flat, heightAt: (x, z) => Math.max(0, (-z - 1500) * 0.4), surfaceAt: () => 'grass' }, { r, vs } = run({ sink: 3, x: 300, height: 60, ground: hill });
  assert.equal(r.reason, 'TERRAIN'); assert.ok(Math.abs(r.sink - Math.max(0, -vs)) < 0.5, `${r.sink} ${vs}`);
});

test('autopilot above Mach 1 does not void the run; below, or on the ground, it does; taking over is seamless', () => {
  const start = { preset: 'taem', dX: 2500 };                                                      // offset: the autopilot has a turn on when it lets go
  const until = (mach) => { let jump = 0, bank = 0, t = -1, nz = 1, phi = 0; const r = fly(calm({ start }), { maxT: 900, pilot(c, s) { const was = c.autopilot; c.autopilot = t < 0 && s.mach > mach; if (was && !c.autopilot) { t = s.t; nz = s.nz; phi = s.roll; } if (t > 0 && s.t - t < 0.5) { jump = Math.max(jump, Math.abs(s.nz - nz)); bank = Math.max(bank, Math.abs(s.roll - phi) * DEG); } if (t > 0 && s.t - t > 1) c.pitch = s.gamma < -0.3 ? 0.2 : 0; } }).record; return { r, jump, bank }; };
  for (const m of [2.3, 1.6, 1.05]) { const o = until(m); assert.equal(o.r.autopilotUsed, false, `off at Mach ${m}`); assert.ok(o.jump < 0.2 && o.bank < 5, `Mach ${m}: ${o.jump} g, ${o.bank} deg`); }
  assert.equal(until(0.99).r.autopilotUsed, true);
  // In the middle of the turn onto final, half-way through a roll.
  let t = -1, nz = 1, last = 0, jump = 0; const step = [];
  fly(calm({ start: { preset: 'hac' } }), { maxT: 40, pilot(c, s) { c.autopilot = t < 0 && !(s.t > 3 && Math.abs(s.p) * DEG > 5); if (t < 0 && !c.autopilot) { t = s.t; nz = s.nz; last = s.p; } if (t > 0 && s.t - t < 0.5) { jump = Math.max(jump, Math.abs(s.nz - nz)); step.push(Math.abs(s.p - last) * DEG); last = s.p; } } });
  assert.ok(t > 0 && jump < 0.2, `${jump} g`); assert.ok(Math.max(...step) < 0.6, `roll rate moves by ${Math.max(...step)} deg/s in a step`);
  const flare = roll(overRunway({ sink: 1 }), (c, s, t2) => { tidy(c, s); c.autopilot = t2 > 4 && t2 < 4.5; }); assert.equal(flare.autopilotUsed, true, 'on the ground');
});

test('ogsXErr: judged from the capture of the centreline, in full when it never comes; ogsHand: whose speedbrake it was', () => {
  const err = (dX) => { const a = []; for (let seed = 1; seed <= 11; seed++) a.push(flyHuman(Sim, createControls, calm({ start: { preset: 'final', dX }, turbulence: 0.1 }), { seed, skill: 'expert' }).record.ogsXErr); return quantile(a, 0.5); };
  const on = err(0); assert.ok(on > 0 && on < 10, `${on} m`);
  for (const dX of [250, -200]) {
    const off = err(dX); assert.ok(off < 30, `from ${dX} m: ${off} m`);
    const never = fly(calm({ start: { preset: 'final', dX } }), { pilot: () => {} }).record; assert.ok(never.ogsXErr > 0.8 * Math.abs(dX), `never converged: ${never.ogsXErr}`);
  }
  const turn = fly(calm({ start: { preset: 'prefinal' } }), { auto: true }).record; assert.ok(turn.ogsXErr > 0 && turn.ogsXErr < 30, `out of the turn: ${turn.ogsXErr} m`);
  // Told to trust the runway instead of the diamond: whoever does is on the line, whoever does not pays only for the way back.
  const biased = calm({ failures: [{ code: 'NAV_BIAS', value: 100, side: 1 }] }); assert.ok(fly(biased, { auto: true }).record.ogsXErr < 40 && fly(biased).record.ogsXErr < 1);
  const hand = (test) => fly(calm(), { pilot: (c, s) => { const was = c.speedbrakeAuto; c.speedbrakeAuto = !test(s); if (was && !c.speedbrakeAuto) c.speedbrake = s.speedbrakeCmd; } }).record.ogsHand;
  assert.equal(fly(calm(), { auto: true }).record.ogsHand, 0); assert.equal(hand(() => false), 0);
  // Taking the boards over is not flying them: they are the pilot's from the first time he moves them, and the computer's again when it gets them back.
  assert.equal(hand(() => true), 0, 'taken and never touched'); assert.equal(hand((s) => s.pos.y < 1800), 0);
  const moved = (test, nudge) => { let was = 0; return fly(calm(), { pilot: (c, s) => { const had = c.speedbrakeAuto; c.speedbrakeAuto = !test(s); if (had && !c.speedbrakeAuto) was = s.speedbrakeCmd; c.speedbrake = was + (nudge(s) ? 0.1 : 0); } }).record.ogsHand; };
  const all = moved(() => true, (s) => s.t > 1), tap = moved((s) => s.pos.y < 1800, () => true), late = moved(() => true, (s) => s.pos.y < 1800), again = moved((s) => s.pos.y < 2600 && !(s.pos.y < 2000 && s.pos.y > 1900), (s) => s.pos.y > 2000);
  assert.ok(all > 0.95, `one real movement at the start: ${all}`); assert.ok(tap > 0.3 && tap < 0.8, `taken with a notch half-way down: ${tap}`); assert.ok(Math.abs(late - tap) < 0.02, `taken at once, first moved half-way down: ${late}`);
  assert.ok(again > 0.2 && again < 0.45, `given back, then taken and left alone: ${again}`);
  assert.equal(fly(calm(), { auto: true, pilot: (c) => { c.speedbrakeAuto = false; c.speedbrake = 0.5; } }).record.ogsHand, 0, 'the autopilot does not lend its hand');
});

test('brakes: only what the wheels did, and only what the pilot asked for', () => {
  const still = (c, s) => { tidy(c, s); c.brake = 0; }, stop = (o, brake) => roll(overRunway({ sink: 1, ...o }), (c, s) => { still(c, s); c.chute = true; c.brake = brake(s); });
  const chute = stop({}, () => 0); assert.ok(chute.chute && chute.maxBrakeDecel * M2FT < 0.5 && chute.brakeFast === 0, `chute only: ${chute.maxBrakeDecel * M2FT} ft/s2`);
  const late = stop({}, (s) => (s.gs < 135 * KT2MS ? 1 : 0)); assert.ok(late.maxBrakeDecel > 2.5 && late.maxBrakeDecel < 3.4 && late.brakeFast === 0, `${late.maxBrakeDecel}`);
  let t = 0; const early = roll(overRunway({ sink: 1, kt: 205, chute: false }), (c, s) => { still(c, s); c.brake = 0.45; if (s.wowMain && s.gs > 140 * KT2MS) t += 1 / 120; }); assert.ok(t > 3 && Math.abs(early.brakeFast - t) < 0.1, `${early.brakeFast} s, seen ${t}`); assert.equal(stop({}, () => 0.35).brakeFast, 0);
  // The last knots are braked by somebody else: a toe on the pedal down there is a toe on the pedal.
  const toe = stop({}, (s) => (s.gs < 30 * KT2MS ? 0.1 : 0)); assert.ok(toe.maxBrakeDecel > 0.1 && toe.maxBrakeDecel < 0.4, `${toe.maxBrakeDecel}`);
});

test('tyreWhy tells a hard contact, hot brakes and a bad tyre apart', () => {
  const hard = roll(overRunway({ sink: 3.9 }), tidy); assert.ok(hard.outcome === 'landed' && hard.tyreWhy.sink > 0); assert.equal(hard.tyreWhy.sink, hard.tireBlown); assert.equal(hard.tyreWhy.brakes, 0);
  const hot = roll(overRunway({ sink: 1, kt: 205, chute: false }), (c, s) => { tidy(c, s); c.brake = 1; }); assert.ok(hot.tireBlown > 0); assert.deepEqual(hot.tyreWhy, { sink: 0, brakes: hot.tireBlown, fault: 0 }); assert.ok(hot.brakeFast > 2);
  const bad = roll(overRunway({ sink: 1, failures: ['TIRE_SOFT'] }), tidy); assert.deepEqual(bad.tyreWhy, { sink: 0, brakes: 0, fault: 1 }); assert.equal(bad.tireBlown, 1);
});

test('tail and daylight: which touchdown scraped, at what pitch, and how high she went in between', () => {
  const first = roll(overRunway({ sink: 0.8, pitchDeg: 15, kt: 160 }), tidy); assert.ok(first.tailScrape > 0 && first.tailTouch === 0 && first.tailPitch * DEG > 12.5 && first.tailPitch * DEG < 16, `${first.tailScrape} m at ${first.tailPitch * DEG} deg, touch ${first.tailTouch}`);
  // A clean first contact, then a skip that comes back slow and tail first.
  let set = false; const sim = overRunway({ sink: 2.8, kt: 185 }), second = roll(sim, (c, s) => { tidy(c, s); if (sim.daylight && !set) { set = true; const v = sim.veh; v.setAttitude(15 / DEG, 0, 0); v.thetaRef = v.theta; v.thetaDot = 0; s.vel.y = -0.8; s.vel.z = -160 * KT2MS; } });
  assert.ok(set && second.td.pitch * DEG < 9 && second.tailScrape > 0, second.crash?.reason); assert.equal(second.tailTouch, 1); assert.ok(second.tailPitch * DEG > 12.5, `${second.tailPitch * DEG}`);
  const clean = roll(overRunway({ sink: 1 }), tidy); assert.ok(clean.tailScrape === 0 && clean.tailPitch === 0 && clean.tailTouch === 0 && clean.skipHigh < 0.12, `${clean.skipHigh}`);
  // Pulling after the touchdown: flying again.
  let top = 0, high = 0; for (const hold of [1.2, 1.6, 2, 2.4]) { top = 0; const up = overRunway({ sink: 1, kt: 215 }), r = roll(up, (c, s, t) => { c.pitch = t > 0.4 && t < 0.4 + hold ? 0.7 : 0; if (s.wowMain && t > 4) tidy(c, s); if (up.contacts && up.touching === false) top = Math.max(top, s.radAlt); }); assert.ok(Math.abs(r.skipHigh - top) < 0.05 + 0.02 * top, `${r.skipHigh} m, seen ${top}`); high = Math.max(high, r.skipHigh); }
  assert.ok(high > 4, `a real balloon: ${high} m`);
});

test('crash: the path and the bank into it, and what the pilot was doing with the stick', () => {
  // She hits nose first in a dive; the nose leg must not make the record gentler than the fall was.
  const run = (push, o = {}) => fly(calm({ start: { preset: 'flare' }, ...o }), { pilot: (c, s) => { c.gear = true; c.pitch = push(s); } }).record.crash;
  const pushed = run((s) => (s.radAlt < 500 ? -1 : 0)), free = run(() => 0), late = run((s) => (s.radAlt < 35 ? 1 : 0));
  assert.ok(pushed.push < -0.8 && pushed.gamma * DEG < -30 && pushed.sink > 80, JSON.stringify(pushed)); assert.ok(free.push === 0 && Math.abs(free.gamma * DEG + 20) < 1.5 && Math.abs(free.sink - 53) < 3, JSON.stringify(free)); assert.ok(late.push > 0.1 && late.push < 0.9, `a late pull: ${late.push}`);
  for (const c of [pushed, free, late]) assert.ok(c.sink > 0 && c.gamma < 0 && Math.abs(c.roll) < 0.05);
  const wing = roll(overRunway({ sink: 1, rollDeg: -24, height: 1.6 }), () => {}).crash; assert.equal(wing.reason, 'WING_STRIKE'); assert.ok(wing.roll * DEG < -18 && wing.roll * DEG > -30, `${wing.roll * DEG}`);
  assert.equal(fly(calm({ start: { preset: 'flare' } }), { pilot: (c, s) => { c.autopilot = s.radAlt > 200; c.pitch = c.autopilot ? -1 : 0; } }).record.crash?.push || 0, 0, 'a stick that is not connected does not count');
});

test('cautions: the ground first, then the tail, then the gear', () => {
  const says = (o) => { const sim = overRunway({ kt: 200, ...o }); sim.checkCaution(); return sim.state.caution; };
  assert.equal(says({ gear: false, height: 60, sink: 30, kt: 250 }), 'PULL UP'); assert.equal(says({ gear: false, height: 20, sink: 8 }), 'SINK RATE'); assert.equal(says({ gear: false, height: 60, sink: 2 }), 'GEAR');
  // 13 degrees of pitch: the aft body hangs 0.3 m above the wheels.
  const gap = 0.303; assert.equal(says({ pitchDeg: 13, height: 12, kt: 190 }), ''); assert.equal(says({ pitchDeg: 13, height: 0.4 - gap, kt: 190, sink: 0.5 }), 'TAIL SCRAPE'); assert.equal(says({ pitchDeg: 9, height: 0.1, sink: 1 }), '');
  // The whole dive without a pull or a gear lever: from the first PULL UP on nothing else gets a word in but SINK RATE.
  const heard = []; fly(missionById('drill-flare'), { onStep: (s) => { if (s.caution && s.caution !== heard.at(-1)) heard.push(s.caution); } });
  assert.ok(heard.includes('PULL UP') && !heard.slice(heard.indexOf('PULL UP')).includes('GEAR'), heard.join());
  // The computer never hears about its tail.
  for (let seed = 1; seed <= 4; seed++) fly(calm({ turbulence: 0.2, massKg: 90000 + 5000 * seed }), { seed, auto: true, onStep: (s) => assert.notEqual(s.caution, 'TAIL SCRAPE') });
});

test('SPEED speaks up in a slow zoom at any height, and stays quiet supersonic', () => {
  const said = new Set(); let low = 999;
  fly(calm({ start: { preset: 'final', altM: 4600 } }), { maxT: 60, pilot: (c, s) => { c.pitch = s.pos.y > 3600 ? 1 : 0.2; if (s.pos.y > 3600 && s.caution) said.add(s.caution); if (s.pos.y > 4000) low = Math.min(low, s.eas / KT2MS); } });
  assert.ok(low < 178, `slow enough: ${low} kt`); assert.ok(said.has('SPEED'), [...said].join());
  fly(calm({ start: { preset: 'taem' } }), { auto: true, maxT: 120, onStep: (s) => assert.notEqual(s.caution, 'SPEED') });
});

test('one landing, one touchdown event; a real bounce makes it two', () => {
  const land = (o) => { const ev = []; let top = 0; const sim = overRunway(o), r = roll(sim, (c, s) => { tidy(c, s); if (sim.contacts && !sim.touching) top = Math.max(top, s.pos.y); }, (e) => { if (e.type === 'touchdown' || e.type === 'bounce') ev.push({ ...e }); }); return { r, top, td: ev.filter((e) => e.type === 'touchdown'), bounce: ev.filter((e) => e.type === 'bounce').length }; };
  for (const massKg of [88000, 93000, 104000]) for (const sink of [0.6, 1.0, 1.52, 1.9, 2.6, 3.2]) for (const kt of [185, 200]) {
    const o = land({ sink, massKg, kt }), what = `${sink} m/s ${massKg} kg ${kt} kt, up ${o.top.toFixed(2)} m`;
    assert.equal(o.r.outcome, 'landed', what); assert.equal(o.td.length, 1 + o.r.bounces, what); assert.equal(o.bounce, o.r.bounces, what); assert.deepEqual(o.td.map((e) => e.data.bounce), o.td.map((e, i) => i));
    if (o.top < 0.1) assert.equal(o.td.length, 1, what);
  }
  const real = land({ sink: 2.8 }); assert.ok(real.r.bounces === 1 && real.td.length === 2 && real.td[1].t - real.td[0].t > 0.3, `${real.r.bounces}`);
});
