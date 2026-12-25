// Touchdown, bounce, nose, brakes, chute, and every way of ending a run on the ground.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CRASH, FAILURES } from '../src/sim/sim.js';
import { crashAdvice } from '../src/game/coach.js';
import { GROUND } from '../src/sim/contact.js';
import { RAD, DEG, KT2MS, MS2KT } from '../src/shared/units.js';
import { createControls, GEAR, CHUTE } from '../src/shared/state.js';
import { makeRng } from '../src/shared/rng.js';
import { missionById, prepareMission } from '../src/game/missions.js';
import { createGround } from '../src/world/ground.js';
import { shapePad } from '../src/game/input.js';
import { shapeKey } from './pilots.mjs';
import { Sim, overRunway, flatGround, calm, fly, finite } from './sim.fixtures.mjs';

const STS3 = missionById('sts-3');
const between = (x, a, b, what) => assert.ok(x >= a && x <= b, `${what}: ${x} not in ${a}..${b}`);

/** Run a placed sim to the end. pilot(controls, state, sim, seconds since the start). */
function roll(sim, pilot = () => {}) {
  const c = createControls(), s = sim.state, t0 = s.t, ev = [];
  let top = 0, minStrut = 0;
  while (!sim.over && s.t < 900) {
    pilot(c, s, sim, s.t - t0); sim.step(c); assert.ok(finite(s));
    if (sim.contacts && !sim.touching) top = Math.max(top, s.pos.y);
    minStrut = Math.min(minStrut, s.pos.y);
    sim.drainEvents((e) => ev.push({ ...e }));
  }
  return { sim, r: sim.record, s, ev, top, minStrut, has: (t) => ev.filter((e) => e.type === t).length };
}
const ease = (c, s) => { c.pitch = s.wowMain && !s.wowNose && s.eas < 185 * KT2MS ? (s.q > -1.7 * RAD ? -0.35 : 0) : 0; };
const stopper = (c, s) => { ease(c, s); c.chute = true; c.brake = s.wowNose && s.gs < 130 * KT2MS ? 0.6 : 0; c.roll = Math.max(-1, Math.min(1, -s.pos.x * 0.05 - s.track * 6)); };

test('gentle arrivals stick, firm ones skip once, hard ones end the session', () => {
  for (const sink of [0.4, 0.8, 1.2]) { const o = roll(overRunway({ sink }), stopper); assert.equal(o.r.outcome, 'landed'); assert.equal(o.r.bounces, 0, `sink ${sink}`); }
  for (const sink of [2.6, 3.2]) { const o = roll(overRunway({ sink }), stopper); assert.equal(o.r.outcome, 'landed', o.r.crash?.reason); between(o.r.bounces, 1, 2, `skips at ${sink}`); between(o.top, 0.08, 1.2, 'skip height, m'); assert.equal(o.has('bounce'), o.r.bounces); }
  assert.equal(roll(overRunway({ sink: 5 })).r.crash.reason, 'HARD_LANDING');
  assert.equal(roll(overRunway({ sink: 5, assist: 'cadet' }), stopper).r.outcome, 'landed', 'cadet limits are softer');
  assert.equal(roll(overRunway({ sink: 3.8, assist: 'commander' })).r.crash.reason, 'HARD_LANDING', 'commander limits are tighter');
  assert.equal(roll(overRunway({ sink: 3.6, massKg: 112000 })).r.crash.reason, 'HARD_LANDING', 'and a heavy orbiter takes less');
});

test('touchdown record and event carry what scoring and comms need', () => {
  const o = roll(overRunway({ sink: 1, down: 700, x: 6 }), stopper), td = o.r.td, e = o.ev.find((x) => x.type === 'touchdown');
  between(td.downrange, 700, 712, 'downrange'); between(td.lateral, 5.9, 6.2, 'lateral'); between(td.sink, 0.95, 1.2, 'sink'); between(td.eas * MS2KT, 190, 198, 'eas');
  assert.equal(td.surface, 'runway'); assert.equal(e.data.bounce, 0); assert.equal(e.data.sink, td.sink);
  between(o.r.hardest, td.sink, td.sink + 0.4, 'hardest');
});

test('struts: pos.y sinks by the strut travel and settles at static load', () => {
  const o = roll(overRunway({ sink: 1.2 }), stopper), s = o.s;
  between(s.strutL, 0.35, 0.8, 'static strut'); assert.ok(Math.abs(s.pos.y + s.strutL * GROUND.strokeMain) < 0.02, 'contract used by the 3D model');
  between(s.strutN, 0.2, 0.9, 'nose strut'); assert.ok(o.minStrut > -0.55, `never through the runway: ${o.minStrut}`);
  between(s.pitch * DEG, -5, -2.5, 'sits a little nose down');
});

test('nose: held it falls through as speed goes, eased it comes down gently, slammed it still survives', () => {
  const none = roll(overRunway({ sink: 1 }), (c, s) => { c.chute = false; c.brake = s.gs < 100 * KT2MS && s.wowNose ? 0.5 : 0; });
  between(-none.r.nose.rate * DEG, 3, 7.5, 'fall-through rate'); between(none.r.nose.eas * MS2KT, 85, 135, 'speed at which the elevons give up');
  const eased = roll(overRunway({ sink: 1 }), (c, s) => { stopper(c, s); c.chute = s.wowNose; });
  between(-eased.r.nose.rate * DEG, 1, 3, 'eased'); between(eased.r.nose.eas * MS2KT, 120, 175, 'eased speed');
  const slam = roll(overRunway({ sink: 1 }), (c, s) => { stopper(c, s); c.pitch = s.wowMain && !s.wowNose ? -1 : 0; });
  between(-slam.r.nose.rate * DEG, 3, 9.4, 'slap'); assert.equal(slam.r.outcome, 'landed');
  const auto = roll(overRunway({ sink: 0.8 }), (c) => { c.autopilot = true; });
  between(-auto.r.nose.rate * DEG, 1.2, 3.2, 'autopilot');
});

test('holding the nose up after touchdown lifts her off again, and letting go in time saves it', () => {
  const o = roll(overRunway({ sink: 1, kt: 215 }), (c, s, sim, t) => { c.pitch = t > 0.4 && t < 1.4 ? 0.7 : 0; if (t > 9) stopper(c, s); });
  assert.ok(o.r.bounces >= 1 && o.top > 0.5, `balloons ${o.top}`);
  assert.equal(o.r.outcome, 'landed', o.r.crash?.reason);
});

test('brakes and chute: rollout lengths, overheating, limits of use', () => {
  const both = roll(overRunway({ sink: 1 }), stopper), noChute = roll(overRunway({ sink: 1, chute: false }), stopper);
  between(both.r.stop.rollout, 1100, 2300, 'chute and brakes'); between(noChute.r.stop.rollout, 1600, 3200, 'brakes alone');
  assert.ok(noChute.r.stop.rollout > both.r.stop.rollout + 200); assert.equal(noChute.r.chute, null);
  assert.equal(both.r.tireBlown, 0);
  const abuse = roll(overRunway({ sink: 1, kt: 205, chute: false }), (c, s) => { stopper(c, s); c.pitch = s.wowNose ? 0 : -0.7; c.brake = 1; });
  assert.ok(abuse.r.tireBlown >= 1 && abuse.has('tireBlown') === abuse.r.tireBlown, 'full brakes at 180 kt cook a tyre');
  between(both.r.maxBrakeDecel, 1, 7, 'brake decel');
});

test('standing on the brakes from touchdown costs a tyre; half pedal, or full pedal from 140 kt, never does', () => {
  // Lands at 195 kt, taps the nose down after a second (or never), steers. brake(state) = pedal.
  const stop = (o, brake, nose = true) => {
    let blown = null; const sim = overRunway({ sink: 1, ...o });
    const r = roll(sim, (c, s, q, t) => { if (nose) c.pitch = t > 1 && t < 1.1 ? -1 : 0; c.roll = Math.max(-1, Math.min(1, -s.pos.x * 0.05 - s.track * 6)); c.brake = brake(s); if (blown === null && q.record.tireBlown) blown = t; });
    return { blown, r: r.r, heat: sim.contact.brakeHeat };
  };
  for (const massKg of [85000, 93000, 105000]) for (const nose of [true, false]) between(stop({ massKg, chute: false }, () => 1, nose).blown, 2, 5, `full pedal at ${massKg} kg, nose ${nose}`);
  for (const massKg of [93000, 105000]) {
    const safe = stop({ massKg, chute: false }, (s) => (s.gs < 140 * KT2MS ? 1 : 0)), half = stop({ massKg, chute: false }, () => 0.5);
    assert.ok(safe.r.tireBlown === 0 && safe.heat < 0.3, `full from 140 kt, heat ${safe.heat}`); assert.ok(half.r.tireBlown === 0 && half.heat < 0.8, `half pedal, heat ${half.heat}`);
  }
  const cadet = roll(overRunway({ sink: 1, kt: 205, massKg: 105000, chute: false, assist: 'cadet' }), (c) => { c.brake = 1; });
  assert.ok(cadet.r.outcome === 'landed' && cadet.r.tireBlown === 0, 'the instructor saves a cadet from it');
});

test('the last 40 knots do not take forever, whoever lets go of the brakes', () => {
  for (const off of ['runway', 'lakebed']) for (const assist of ['pilot', 'cadet']) {
    const flat = flatGround({ length: 9000 }), ground = { ...flat, surfaceAt: (x, z) => (off === 'runway' ? flat.surfaceAt(x, z) : 'lakebed') };
    let t40 = null, v0 = 0, most = 0, step = 0, a0 = 0;
    const o = roll(overRunway({ sink: 1, assist, ground }), (c, s) => {
      ease(c, s); c.brake = 0; if (assist === 'pilot' && s.gs > 40 * KT2MS && s.wowNose && s.gs < 130 * KT2MS) c.brake = 0.7;
      const a = (v0 - s.gs) * 120; if (s.gs < 40 * KT2MS && t40 === null) t40 = s.t; else if (t40 !== null && s.t - t40 > 0.05 && s.gs > 0.5) { most = Math.max(most, a); step = Math.max(step, a - a0); }
      v0 = s.gs; a0 = a;
    }), took = o.r.stop.t - t40;
    between(took, 8, 15, `${off}/${assist}: s from 40 kt`); assert.ok(most < 0.25 * 9.81, `${most} m/s2`); assert.ok(step < 0.12, `comes on without a jerk: ${step}`);
  }
  const coast = roll(overRunway({ sink: 1, ground: flatGround({ length: 9000 }) }), ease);
  assert.equal(coast.r.maxBrakeDecel, 0, 'and it is not booked as the pilot braking');
});

test('one push lowers the nose steadily, leaning on the stick drops it, pulling holds it', () => {
  // A keyboard: the key is down while press(t) says so. Returns nose rate at contact in deg/s and when.
  const land = (o, press, chute) => { let k = 0; const r = roll(overRunway({ sink: 0.9, kt: 197, ...o }), (c, s, q, t) => { k = shapeKey(k, s.wowNose ? 0 : press(t), 1 / 120); c.pitch = k; c.chute = chute && t > 1.5; c.brake = s.wowNose && s.gs < 130 * KT2MS ? 0.6 : 0; }).r; return { rate: -r.nose.rate * DEG, t: r.nose.t - r.td.t, kt: r.nose.eas * MS2KT }; };
  for (const massKg of [93000, 105000]) for (const chute of [true, false]) for (const at of [0.05, 1, 5]) {
    const tap = land({ massKg }, (t) => (t > at && t < at + 0.1 ? -1 : 0), chute), what = `${massKg} kg chute ${chute} tap at ${at} s`;
    between(tap.rate, 1.3, 2.1, what); between(tap.t - at, 5, 10.5, `${what}: duration`);
    const lean = land({ massKg }, (t) => (t > at ? -1 : 0), chute); between(lean.rate, tap.rate + 0.9, 4, `${what}, but held`);
  }
  // A headwind can hold her a hand's breadth over the runway for seconds after the first contact. Nobody sees that, so the push has to count there too.
  for (const at of [1.05, 1.5]) { let k2 = 0; const r = fly({ ...STS3 }, { ground: createGround(STS3.site, STS3.runway), pilot(c, s, sim) { if (!sim.record.td) { c.autopilot = true; return; } const t = s.t - sim.record.td.t; c.autopilot = false; k2 = shapeKey(k2, t > at && t < at + 0.1 ? -1 : 0, 1 / 120); c.pitch = k2; c.brake = s.wowNose ? 0.5 : 0; c.roll = Math.max(-1, Math.min(1, -s.pos.x * 0.05 - s.track * 6)); } }).record; between(-r.nose.rate * DEG, 1.3, 2.1, `tap at ${at} s while she hangs over the gypsum`); }
  // Stopping it: the nose stays where it is while there is speed to hold it.
  const nose = []; let k = 0;
  roll(overRunway({ sink: 0.9 }), (c, s, q, t) => { k = shapeKey(k, t > 1 && t < 1.1 ? -1 : t > 3 && t < 3.3 ? 1 : 0, 1 / 120); c.pitch = k; if (Math.abs(t - 4) < 0.005 || Math.abs(t - 9) < 0.005) nose.push(s.pitch * DEG); });
  assert.ok(nose[0] > 3 && nose.at(-1) > nose[0] - 1.5, `back stick holds it: ${nose}`);
  const again = land({}, (t) => (t > 1 && t < 1.1 ? -1 : t > 3 && t < 3.3 ? 1 : t > 6 && t < 6.1 ? -1 : 0), false); between(again.rate, 1.3, 2.1, 'a new push starts it again'); between(again.t, 9, 15, 'later');
});

test('a gamepad starts the nose down like the arrow key does; a resting thumb and a stick that swings back do not', () => {
  // stick(t) = pitch input after the pad's own curve.
  const land = (stick, assist = 'pilot') => { let latched = false; const r = roll(overRunway({ sink: 0.9, kt: 197, assist }), (c, s, sim, t) => { c.pitch = s.wowNose ? 0 : stick(t); c.chute = t > 1.5; c.brake = s.wowNose && s.gs < 130 * KT2MS ? 0.6 : 0; latched ||= sim.derot; }).r; return { t: r.nose.t - r.td.t, rate: -r.nose.rate * DEG, latched }; };
  let k = 0; const key = land((t) => { k = shapeKey(k, t > 1 && t < 1.1 ? -1 : 0, 1 / 120); return k; }), pad = (travel) => shapePad(0, -travel, { x: 0, y: 0 }).y;
  between(pad(0.4), -0.29, -0.23, 'a 40% push after the curve');
  for (const travel of [0.3, 0.4, 0.5]) { const p = land((t) => (t > 1 && t < 1.5 ? pad(travel) : 0)); assert.ok(p.latched && Math.abs(p.t - key.t) < 0.3, `${travel}: ${p.t} s, key ${key.t} s`); between(p.rate, 1.3, 2.1, `${travel}: no harder than the key`); }
  for (const [what, stick] of [['0.05 for ever', () => -0.05], ['released from a full pull', (t) => (t < 0.3 ? 0.4 : t < 0.35 ? -0.25 : 0)], ['trembling', (t) => (Math.floor(t * 30) & 1 ? -0.15 : 0.02)]]) assert.equal(land(stick).latched, false, what);
  assert.equal(land((t) => (t > 1 && t < 1.5 ? -1 : t < 1.55 && t > 1.5 ? 0.3 : 0)).t < key.t + 0.3, true, 'letting a full push spring back does not stop it');
  assert.ok(land((t) => (t > 1 && t < 1.5 ? pad(0.4) : t > 3 && t < 3.3 ? 0.3 : 0)).t > key.t + 5, 'but a pull does');
});

test('chute: not in the air, not above 230 kt, reefed then full, jettisoned at 60 kt', () => {
  const inAir = fly(calm({ start: { preset: 'flare' } }), { maxT: 10, pilot: (c) => { c.chute = true; } });
  assert.equal(inAir.state.chute, CHUTE.STOWED);
  let fast = 0;
  const o = roll(overRunway({ sink: 0.8, kt: 243, pitchDeg: 4 }), (c, s) => { c.chute = true; ease(c, s); if (s.chute !== CHUTE.STOWED && !fast) fast = s.eas * MS2KT; });
  between(fast, 200, 230.5, 'waits for 230 kt');
  const full = o.ev.find((e) => e.type === 'chuteFull').t - o.ev.find((e) => e.type === 'chuteDeploy').t; between(full, 2.5, 5, 'reefed time');
  assert.equal(o.s.chute, CHUTE.JETTISONED); assert.equal(o.s.chutePos, 0); assert.equal(o.has('chuteJett'), 1);
});

test('steering holds the centreline; drift, bank and nose height have limits', () => {
  const o = roll(overRunway({ sink: 1, x: 12, crabDeg: 3, wind: { kt: 12, fromDeg: 90 } }), stopper);
  assert.equal(o.r.outcome, 'landed'); assert.ok(Math.abs(o.r.stop.lateral) < 15, `stop lateral ${o.r.stop.lateral}`);
  assert.equal(roll(overRunway({ sink: 1.5, crabDeg: 14 })).r.crash.reason, 'GEAR_COLLAPSE');
  assert.equal(roll(overRunway({ sink: 1, rollDeg: 24, height: 1.6 })).r.crash.reason, 'WING_STRIKE');
  assert.equal(roll(overRunway({ sink: 1.5, pitchDeg: 19, kt: 160 })).r.crash.reason, 'TAIL_STRIKE');
  assert.equal(roll(overRunway({ sink: 2.6, pitchDeg: -4, kt: 260 })).r.crash.reason, 'NOSE_COLLAPSE');
});

/** Autopilot to the touchdown in a 15 kt crosswind, then somebody else's feet: steer(state, t) -> -1..1 on one axis. */
const FIFTEEN = (side) => calm({ chute: false, start: { preset: 'flare' }, wind: { kt: 15, fromDeg: 90 * side, gust: 0 }, turbulence: 0.1 });
function crosswind(mission, axis, steer, seed = 1, ground = flatGround()) {
  let t0 = -1, most = 0, k = 0, gone = false;
  const r = fly(mission, { seed, ground, pilot(c, s, sim) {
    if (!s.wowMain && t0 < 0) { c.autopilot = true; return; }
    if (t0 < 0) t0 = s.t; const t = s.t - t0; c.autopilot = false;
    c.pitch = t > 1.5 && t < 1.7 ? -0.5 : 0; c.brake = s.wowNose && s.gs < 135 * KT2MS ? 0.8 : 0;
    k = shapeKey(k, steer ? steer(s, t) : 0, 1 / 120); c.roll = axis === 'yaw' ? 0 : k; c.yaw = axis === 'yaw' ? k : 0;
    most = Math.max(most, Math.abs(s.pos.x)); gone ||= !sim.onRunway();
  } }).record;
  return { r, ft: most / 0.3048, gone };
}
/** Looks three times a second at where she was 0.3 s ago, and presses a key for as long as seems right. */
function averageFeet(seed) {
  const r = makeRng(seed), seen = []; let next = 0, key = 0, until = 0;
  return (s, t) => {
    seen.push([t, s.pos.x / 0.3048, s.track * DEG]); while (seen.length > 1 && seen[1][0] <= t - 0.3) seen.shift();
    if (t >= next) { next = t + 0.35 * r.range(0.7, 1.3); const want = -(seen[0][1] * 0.045 + seen[0][2] * 1.2) + r.gauss() * 0.15; if (Math.abs(want) > 0.3) { key = Math.sign(want); until = t + Math.min(1, 0.12 + Math.abs(want) * 0.45); } }
    return t < until ? key : 0;
  };
}

test('crosswind rollout: the wind turns her, the arrow keys hold her as well as the pedals do', () => {
  const mean = (axis) => { let a = 0; for (let i = 0; i < 10; i++) { const o = crosswind(FIFTEEN(i & 1 ? 1 : -1), axis, averageFeet(i * 97 + 3), i + 1); assert.ok(o.r.outcome === 'landed' && !o.gone); a += o.ft / 10; } return a; };
  // Letting go is no way to steer: fifteen knots take her off the concrete, always toward the wind, but never into a crash.
  for (const side of [-1, 1]) { let x = 0; const free = crosswind(FIFTEEN(side), 'roll', (s) => { x = s.pos.x; return 0; }); assert.equal(free.gone, true, `${free.ft} ft`); assert.notEqual(free.r.outcome, 'crash'); assert.ok(x * side > 0, 'into the wind'); }
  const arrows = mean('roll'), pedals = mean('yaw');
  assert.ok(arrows < 20 && arrows < pedals * 2.5, `arrows ${arrows} ft, pedals ${pedals} ft`);
});

test('STS-51-D needs feet: hands off she wanders a hundred feet off the centreline, a few arrow keys hold her', () => {
  const m = missionById('sts-51d'), ground = createGround(m.site, m.runway), free = [];
  for (let seed = 1; seed <= 24; seed++) {
    free.push(crosswind(m, 'roll', null, seed, ground).ft);
    const keys = crosswind(m, 'roll', (s) => { const w = -(s.pos.x / 0.3048 * 0.05 + s.track * DEG * 1.2); return Math.abs(w) > 0.4 ? Math.sign(w) : 0; }, seed, ground), feet = crosswind(m, 'roll', averageFeet(seed * 97 + 3), seed, ground);
    for (const o of [keys, feet]) assert.ok(o.r.outcome === 'landed' && !o.gone && o.ft < 40, `seed ${seed}: ${o.ft} ft, ${o.r.outcome}`);
  }
  free.sort((a, b) => a - b); assert.ok(free[12] >= 100 && free[23] < 260, `hands off: median ${free[12]}, worst ${free[23]} ft`);
});

test('a slow trip into the grass is an excursion, a fast one still costs the gear', () => {
  // STS-51-D landed well, then nobody steers and nobody brakes: she leaves the runway at 110 to 125 kt.
  for (const kt of [999, 185]) for (let seed = 1; seed <= 24; seed++) {
    let off = 0; const r = fly(prepareMission(missionById('sts-51d'), seed), { seed, ground: undefined, pilot: (c, s, sim) => { c.autopilot = !sim.record.td; c.pitch = s.wowMain && !s.wowNose && s.eas < kt * KT2MS ? -0.4 : 0; if (!off && sim.offRunway) off = s.gs * MS2KT; } }).record;
    assert.equal(r.outcome, 'excursion', `nose down below ${kt} kt, seed ${seed}: ${r.crash?.reason}, left at ${off.toFixed(0)} kt`); assert.ok(off > 90);
  }
  const field = (kt) => roll(overRunway({ sink: 0.6, kt, x: 300 }), ease).r;
  for (const kt of [80, 100, 115]) assert.equal(field(kt).outcome, 'excursion', `${kt} kt`);
  for (const kt of [150, 175, 200]) { const r = field(kt); assert.equal(r.crash?.reason, 'GEAR_COLLAPSE', `${kt} kt`); assert.ok(r.crash.eas * MS2KT > 75, 'and not just before she stops'); }
});

test('the nose wheel takes hold gradually: no jerk in the turn when it touches', () => {
  for (const steer of [0.5, -1]) {
    let touch = -1, last = 0, jerk = 0;
    roll(overRunway({ sink: 1, wind: { kt: 15, fromDeg: 90 } }), (c, s, sim, t) => {
      c.pitch = s.wowMain && !s.wowNose ? -0.4 : 0; c.roll = touch < 0 ? (t > 3 ? steer : 0) : t < touch + 1 ? steer : 0;
      if (s.wowNose && touch < 0) touch = t;
      if (touch > 0 && t < touch + 0.5) jerk = Math.max(jerk, Math.abs(sim.veh.psiAcc - last)); last = sim.veh.psiAcc;
    });
    assert.ok(touch > 0 && jerk < 0.002, `yaw acceleration steps by ${jerk} rad/s2`);
  }
});

test('gear: slides on the belly if forgotten, takes its time, cannot come back up', () => {
  const o = roll(overRunway({ gear: false, sink: 1, height: 1 }));
  assert.equal(o.r.crash.reason, 'GEAR_UP');
  const sim = new Sim(calm(), { ground: flatGround() }), c = createControls(), s = sim.state;
  c.gear = true; sim.step(c); assert.equal(s.gear, GEAR.TRANSIT); c.gear = false;
  let t = 0; while (s.gear === GEAR.TRANSIT && t < 20) { sim.step(c); t += 1 / 120; }
  between(t, 4, 5.5, 'gear time'); assert.equal(s.gear, GEAR.DOWN); assert.equal(s.gearPos, 1);
});

test('where you end up decides the outcome', () => {
  const lake = roll(overRunway({ sink: 1, x: 300, ground: flatGround({ off: 'lakebed' }) }), (c, s) => { ease(c, s); c.brake = s.wowNose ? 0.4 : 0; });
  assert.equal(lake.r.outcome, 'excursion', lake.r.crash?.reason); assert.equal(lake.r.stop.surface, 'lakebed');
  const over = roll(overRunway({ sink: 1, down: 3300 }), stopper); assert.equal(over.r.outcome, 'landed'); assert.ok(over.r.stop.downrange > 4300, 'stops deep or on the overrun');
  assert.equal(roll(overRunway({ sink: 1, x: 300, ground: flatGround({ off: 'water' }) })).r.crash.reason, 'WATER');
  assert.equal(roll(overRunway({ sink: 1, x: 300, height: 12, ground: flatGround({ trees: (x) => x > 100 }) })).r.crash.reason, 'TREES');
  assert.equal(roll(overRunway({ sink: 1, height: 20, ground: flatGround({ structure: (x, y, z) => (z < -1000 ? 'tower' : null) }) })).r.crash.reason, 'STRUCTURE');
  const off = roll(overRunway({ sink: 1 }), (c, s) => { ease(c, s); c.roll = s.wowNose && s.t < 14 ? 1 : 0; c.chute = true; c.brake = 0.5; });
  assert.ok(off.has('offRunway') === 1 && ['excursion', 'crash'].includes(off.r.outcome));
});

test('wheels stop: still, square, over two seconds later', () => {
  const o = roll(overRunway({ sink: 1 }), stopper), s = o.s;
  assert.equal(s.phase, 'STOPPED'); assert.equal(o.has('wheelsStop'), 1); assert.ok(s.gs === 0 && s.vs === 0 && s.wheelSpeed === 0);
  between(s.t - o.r.stop.t, 1.95, 2.1, 'pause before over');
  const x = s.pos.x, t = s.t; o.sim.step(createControls()); assert.ok(s.pos.x === x && s.t === t, 'nothing moves after over');
});

test('the coach has words for every reason of a crash, and there are nine failures', () => {
  const said = (reason) => crashAdvice({ facts: { crash: { reason, shortFt: 0, sideFt: 0 } } }), other = said('UNKNOWN').title;
  for (const code of CRASH) { const { title, tip } = said(code); assert.ok(title && title !== other && tip, code); }
  assert.equal(Object.keys(FAILURES).length, 9);
});
