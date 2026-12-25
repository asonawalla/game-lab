// There is no free lunch: in still air no input whatsoever may add energy, so no trick can keep a glider up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { G0, KT2MS, DEG } from '../src/shared/units.js';
import { clamp } from '../src/shared/math.js';
import { makeRng } from '../src/shared/rng.js';
import { fly, calm, flatGround, overRunway } from './sim.fixtures.mjs';
import { createControls } from '../src/shared/state.js';

const energy = (s) => G0 * s.pos.y + 0.5 * (s.vel.x ** 2 + s.vel.y ** 2 + s.vel.z ** 2);

test('still air: total energy never rises, not even for one step, whatever the stick, boards and wheels do', () => {
  for (let seed = 0; seed < 24; seed++) {
    const r = makeRng(seed + 100); let p = 0, q = 0, y = 0, sb = 0, e = Infinity;
    fly(calm({ start: { preset: ['flare', 'final', 'hac', 'taem'][seed % 4] } }), { seed, pilot(c, s, sim) {
      if (sim.tick % 40 === 0) { p = r.range(-1, 1); q = r.range(-1, 1); y = r.range(-1, 1); sb = r(); }
      c.pitch = p; c.roll = q; c.yaw = y; c.speedbrakeAuto = false; c.speedbrake = sb; c.gear = s.pos.y < 400;
    }, onStep(s) { const n = energy(s); assert.ok(n <= e + 1e-6 * e || e === Infinity, `seed ${seed} t=${s.t}: +${n - e} J/kg`); e = n; } });
  }
  for (const sink of [0.5, 2, 3.4]) {                                     // struts give back only what they took
    const sim = overRunway({ sink, kt: 215 }), c = createControls(), s = sim.state; let low = energy(s);
    while (!sim.over) { c.pitch = Math.sin(s.t * 2); sim.step(c); const n = energy(s); assert.ok(n < low + 1.5, `bounce gains ${n - low} J/kg`); low = Math.min(low, n); }
  }
});

/** Hold an airspeed with the nose: the honest way to glide far. */
const glide = (kt) => (c, s) => { c.pitch = clamp(((s.eas / KT2MS - kt) * 0.25 - 11 - s.gamma * DEG) * 0.3, -1, 1); };
const reach = (pilot) => {
  const sim = fly(calm(), { ground: flatGround({ length: 60000, width: 4000 }), pilot(c, s) { c.speedbrakeAuto = false; c.speedbrake = 0; pilot(c, s); } }), s = sim.state;
  return { far: -s.pos.z, t: s.t, r: sim.record };
};

test('no trick out-glides a steady glide', () => {
  const honest = Math.max(...[200, 215, 230, 250].map((kt) => reach(glide(kt)).far));
  assert.ok(honest < 10500, `best glide from 10,000 ft reaches ${honest} m past the threshold`);
  const tricks = {
    dolphin: (c, s) => { c.pitch = Math.sin(s.t * 0.6); }, slowDolphin: (c, s) => { c.pitch = Math.sin(s.t * 0.25); }, flutter: (c, s) => { c.pitch = s.t * 60 & 1 ? 1 : -1; },
    boards: (c, s) => { glide(215)(c, s); c.speedbrake = Math.sin(s.t * 3) > 0 ? 1 : 0; }, rock: (c, s) => { glide(215)(c, s); c.roll = Math.sin(s.t * 3); },
    pedals: (c, s) => { glide(215)(c, s); c.yaw = Math.sin(s.t * 2); }, hang: (c) => { c.pitch = 1; },
    diveAndZoom: (c, s) => { c.pitch = s.pos.y > 900 ? (s.gamma > -0.5 ? -1 : 0) : clamp((s.eas > 105 ? 2 : -8) - s.gamma * DEG, -1, 1); },
  };
  for (const k in tricks) { const o = reach(tricks[k]); assert.ok(o.far <= honest * 1.02 + 50, `${k}: ${o.far} m beats ${honest}`); assert.ok(o.t < 260, `${k}: ${o.t} s`); }
});

test('skimming in ground effect ends within half a minute', () => {
  const sim = overRunway({ sink: 0, height: 2.5, kt: 250, pitchDeg: 5, down: 0, ground: flatGround({ length: 60000 }) }), c = createControls(), s = sim.state;
  while (!sim.over && !s.wowMain && s.t < 120) { c.pitch = clamp(((2 - s.pos.y) * 0.5 - s.vs) * 0.6, -1, 1); sim.step(c); }
  assert.ok(s.t < 32 && s.t > 8, `aloft for ${s.t} s`); assert.ok(-s.pos.z < 3600, `${-s.pos.z} m`);
});

test('bouncing along loses speed every time', () => {
  const sim = overRunway({ sink: 2.5, kt: 220, ground: flatGround({ length: 60000 }) }), c = createControls(), s = sim.state, at = [];
  while (!sim.over && s.t < 400) { c.pitch = s.wowMain ? 0.8 : s.vs > 0.5 ? -0.3 : 0.15; const b = sim.contacts; sim.step(c); if (sim.contacts > b) at.push(s.gs); }
  for (let i = 1; i < at.length; i++) assert.ok(at[i] < at[i - 1], 'slower at each contact');
  assert.ok(sim.over && s.t < 200, `ends: ${sim.record.outcome} after ${s.t} s`);
});
