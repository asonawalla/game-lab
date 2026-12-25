// Synthetic human pilots. They see only what the HUD shows (velocity vector, diamond, altitude, airspeed, horizon) through a
// perception delay, noise and lapses of attention, and they fly with arrow keys: a key is either down or up, and the
// deflection ramps. They exist to tune the sim so that people, not just the autopilot, can land it.
//
//   node tests/pilots.mjs [runs=150] [preset=all] [skill/assist ...]     e.g.  node tests/pilots.mjs 300 final novice/cadet
//
// Columns: survival (not crashed), on the runway, then medians and spread of the touchdown numbers that scoring looks at.
import { makeRng } from '../src/shared/rng.js';
import { DEG, MS2KT, KT2MS, FT2M } from '../src/shared/units.js';
import { clamp, wrapPi } from '../src/shared/math.js';

/** Keyboard shaping the sim is tuned for (see report to CORE): a tap gives a nudge, a held key reaches full stick in ~0.3 s. */
export const KEYS = { start: 0.18, attack: 2.9, release: 7.0 };
export function shapeKey(v, dir, dt) {
  if (dir === 0) return v > 0 ? Math.max(0, v - KEYS.release * dt) : Math.min(0, v + KEYS.release * dt);
  if (v * dir < KEYS.start) v = dir * KEYS.start;               // immediate small bite; reversing passes straight through zero
  return clamp(v + dir * KEYS.attack * dt, -1, 1);
}

/** Seconds to hold a key for an attitude change of `deg` when full stick gives `rate` deg/s (inverse of ramp + stick shaping). */
export function holdFor(deg, rate) {
  const x = deg / rate;                       // in units of "seconds of full stick"
  if (x > 0.38) return 0.5 + (x - 0.38);
  const T = [0, 0.1, 0.2, 0.3, 0.5], Y = [0, 0.03, 0.092, 0.18, 0.38];
  let i = 1; while (x > Y[i]) i++;
  return T[i - 1] + (T[i] - T[i - 1]) * (x - Y[i - 1]) / (Y[i] - Y[i - 1]);
}

export const SKILLS = {
  novice:  { pulse: 0.45, settle: 0.10, delay: 0.35, look: 0.34, lapse: 0.075, lapseS: [0.6, 1.9], see: 0.34, dead: 0.62, lead: 0.55, gain: 1.00, bankGain: 4.0, bankDead: 3.5, bankLead: 0.45, bias: 0.35, sinkSee: 1.35, flareH: 0.42, pushOk: 0.70, land: 0.0, gear: [420, 150], nose: [1.2, 4.0] },
  average: { pulse: 0.25, settle: 0.18, delay: 0.27, look: 0.20, lapse: 0.040, lapseS: [0.4, 1.0], see: 0.15, dead: 0.36, lead: 0.95, gain: 1.00, bankGain: 3.6, bankDead: 2.2, bankLead: 0.60, bias: 0.18, sinkSee: 0.80, flareH: 0.22, pushOk: 0.45, land: 0.4, gear: [360, 220], nose: [0.8, 2.5] },
  expert:  { pulse: 0.12, settle: 0.22, delay: 0.22, look: 0.12, lapse: 0.006, lapseS: [0.3, 0.6], see: 0.07, dead: 0.17, lead: 1.25, gain: 1.00, bankGain: 3.2, bankDead: 1.2, bankLead: 0.70, bias: 0.07, sinkSee: 0.36, flareH: 0.12, pushOk: 0.15, land: 1.0, gear: [320, 280], nose: [0.4, 1.2] },
};

export class HumanPilot {
  constructor(skill, seed, { assist = 'pilot' } = {}) {
    const k = this.k = SKILLS[skill]; this.rng = makeRng(seed ^ 0x9e3779b9); const r = this.rng;
    this.assist = assist;
    // Personal quirks of this run
    this.biasP = r.gauss() * k.bias * 0.8; this.biasR = r.gauss() * k.bias * 0.8;    // deg, where they think "on the diamond" is
    this.flareScale = Math.exp(r.gauss() * k.flareH); this.sinkBias = r.gauss() * k.sinkSee * 0.45;
    this.gearFt = r.range(k.gear[1], k.gear[0]); this.noseWait = r.range(k.nose[0], k.nose[1]);
    this.leadScale = Math.exp(r.gauss() * k.bias * 0.8);
    this.gain = k.gain * Math.exp(r.gauss() * k.bias * 1.1);            // some people always over-control, some never do enough
    this.buf = []; this.head = 0; this.n = 64; for (let i = 0; i < this.n; i++) this.buf.push({ t: -1, ep: 0, er: 0, th: 0, ph: 0, h: 0, vs: 0, kt: 0, gd: 0, v: 100, thd: 0, tha: 0 });
    this.nextLook = 0; this.away = -1; this.px = 0; this.rl = 0;
    this.keyP = 0; this.keyR = 0; this.stickP = 0; this.stickR = 0; this.tdT = -1; this.sb = 0.5; this.nextSample = 0;
    this.lastG = 0; this.thAvg = 0; this.pulseP = 0; this.pulseR = 0;
  }

  /** Look at the state, decide which keys are down, ramp the stick. dt = sim step. */
  step(dt, s, c) {
    const k = this.k, r = this.rng, t = s.t;
    // Eyes: 30 Hz samples into a delay line.
    if (t >= this.nextSample) {
      this.nextSample = t + 1 / 30;
      const b = this.buf[this.head]; this.head = (this.head + 1) % this.n;
      b.t = t; b.ep = (s.guid.gammaCmd - s.gamma) * DEG; b.er = wrapPi(s.guid.trackCmd - s.track) * DEG;
      b.th = s.pitch * DEG; b.ph = s.roll * DEG; b.h = s.radAlt; b.vs = s.vs; b.kt = s.eas * MS2KT; b.v = s.gs; b.thd = s.q * DEG;
      const g = s.gamma * DEG; b.gd = (g - this.lastG) * 30; this.lastG = g;
      this.thAvg += (b.thd - this.thAvg) * 0.03; b.tha = this.thAvg;       // the pitch rate they have settled into
    }
    if (t >= this.nextLook) {
      this.nextLook = t + k.look * r.range(0.7, 1.4);
      if (t > this.away && r() < k.lapse) this.away = t + r.range(k.lapseS[0], k.lapseS[1]);     // looks at something else
      if (t >= this.away) this.decide(t, s, c);
    }
    this.stickP = shapeKey(this.stickP, this.keyP, dt); this.stickR = shapeKey(this.stickR, this.keyR, dt);
    c.pitch = this.stickP; c.roll = this.stickR; c.yaw = 0;
  }

  past(t) { let best = this.buf[(this.head + this.n - 1) % this.n]; for (let i = 0; i < this.n; i++) { const b = this.buf[(this.head + this.n - 1 - i) % this.n]; if (b.t < 0) break; best = b; if (b.t <= t) break; } return best; }

  decide(t, s, c) {
    const k = this.k, r = this.rng, o = this.past(t - k.delay);
    const noise = r.gauss() * k.see;
    // ------------------------------------------------ on the ground
    if (s.wowMain) {
      if (this.tdT < 0) this.tdT = t;
      const since = t - this.tdT;
      this.keyP = 0;
      if (since > this.noseWait && !s.wowNose && o.kt < 190) this.keyP = o.thd > -1.4 ? -1 : 0;   // ease the nose down
      const want = clamp(-s.pos.x * 0.12, -4, 4) - s.track * DEG * 1.6 + r.gauss() * k.see;
      this.keyR = want > 0.8 + k.dead ? 1 : want < -0.8 - k.dead ? -1 : 0;
      if (since > this.noseWait) c.chute = true;
      c.brake = s.gs < 140 * KT2MS && s.wowNose ? 0.8 : 0;
      return;
    }
    if (this.tdT >= 0 && o.h > 0.3) this.keyP = 0;
    c.gear = c.gear || o.h < this.gearFt * FT2M;
    if (s.caution === 'GEAR') c.gear = true;
    if (this.assist === 'commander') { // manual speedbrake: nudged toward the speed on the tape
      c.speedbrakeAuto = false;
      const e = o.kt - (o.h > 900 ? 300 : s.guid.easRef * MS2KT);
      this.sb = clamp(this.sb + clamp(e, -20, 20) * 0.0016 * (k.look / 0.2), 0, 1); if (o.h < 900) this.sb = Math.min(this.sb, 0.35);
      c.speedbrake = this.sb;
    }
    // ------------------------------------------------ pitch: velocity vector onto the diamond; by eye below 50 ft
    let e;
    if (o.h > 15) e = o.ep + this.biasP + noise;
    else {
      const h = o.h * this.flareScale, sink = -o.vs + this.sinkBias + r.gauss() * k.sinkSee;
      const wantSink = 0.75 + h / 5.2 + k.land * clamp((200 - o.kt) / 25, 0, 0.9);   // on speed: let her down
      e = (sink - wantSink) / o.v * DEG;
    }
    const lead = k.lead * this.leadScale, dead = o.h > 15 ? k.dead : Math.min(k.dead, 0.42);
    // Where will the symbol be shortly? Closing rate against the diamond, plus "I just moved the nose, the symbol will follow".
    const o2 = this.past(t - k.delay - 0.2);
    const closing = o.h > 15 ? (o.ep - o2.ep) / Math.max(0.05, o.t - o2.t) : -(o.gd - 0.09);
    const ahead = e + closing * lead * 0.6 - (o.thd - o.tha) * lead * 0.6;
    // Intermittent control: judge the size of the correction, hold the key for that long, let it take effect, look again.
    if (t < this.pulseP) { if (this.keyP * ahead < -dead) this.keyP = 0; }
    else if (this.keyP !== 0) { this.keyP = 0; this.pulseP = t + k.settle; }
    else if (Math.abs(ahead) > dead) { this.keyP = ahead > 0 ? 1 : -1; this.pulseP = t + holdFor(Math.abs(ahead) * this.gain, 4) * Math.exp(r.gauss() * k.pulse); }
    if (o.h < 12 && this.keyP < 0 && e > -k.pushOk) this.keyP = 0;                                   // nobody pushes near the ground without a reason
    // ------------------------------------------------ roll: bank toward the diamond, look at the horizon tilt
    const er = o.er + this.biasR * 0.5 + r.gauss() * k.see * 0.7, turning = s.guid.hac.active || Math.abs(er) > 12;
    const lim = turning ? 56 : o.h > 600 ? 30 : o.h > 60 ? 14 : 6;
    // On the cone the HUD diamond is a bank director; on final it is a direction in space.
    const want = s.guid.hac.active || s.phase === 'TAEM' ? clamp(s.guid.bankCmd * DEG + this.biasR * 3 + r.gauss() * k.see * 4, -58, 58)
      : clamp(er * (o.h < 60 ? 0.6 : 1) * k.bankGain, -lim, lim);
    const eb = want - o.ph - s.p * DEG * k.bankLead;
    const bd = turning ? k.bankDead * 1.5 : k.bankDead;
    if (t < this.pulseR) { if (this.keyR * eb < -bd * 0.5) this.keyR = 0; }
    else if (this.keyR !== 0) { this.keyR = 0; this.pulseR = t + k.settle; }
    else if (Math.abs(eb) > bd) { this.keyR = eb > 0 ? 1 : -1; this.pulseR = t + holdFor(Math.abs(eb), 14) * Math.exp(r.gauss() * k.pulse); }
  }
}

/** Fly one mission with a synthetic pilot; returns the finished Sim. */
export function flyHuman(Sim, createControls, mission, { seed = 1, assist = 'pilot', skill = 'average' } = {}) {
  const sim = new Sim(mission, { seed, assist }), c = createControls(), pilot = new HumanPilot(skill, seed * 7919 + 13, { assist });
  while (!sim.over) { pilot.step(1 / 120, sim.state, c); sim.step(c); sim.events.length = 0; }
  return sim;
}

const pct = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(p * b.length))] : NaN; };

export function survey(Sim, createControls, { runs = 150, preset = 'final', skill = 'average', assist = 'pilot', mission = {}, seed0 = 1 } = {}) {
  const rng = makeRng(777 + seed0), out = { n: runs, crash: 0, landed: 0, reasons: {}, sims: [] };
  for (let i = 0; i < runs; i++) {
    const m = { site: 'ksc', runway: '33', massKg: 93000, chute: true, ogsDeg: 20, start: { preset, hacSide: rng() < 0.5 ? -1 : 1 },
      wind: { kt: rng.range(0, 8), fromDeg: rng.range(0, 360), gust: 0 }, turbulence: rng.range(0.02, 0.2), failures: [], ...mission };
    const sim = flyHuman(Sim, createControls, m, { seed: seed0 + i, assist, skill });
    const r = sim.record; out.sims.push(sim);
    if (r.outcome === 'crash') { out.crash++; out.reasons[r.crash.reason] = (out.reasons[r.crash.reason] || 0) + 1; } else if (r.outcome === 'landed') out.landed++;
  }
  return out;
}

if (typeof process !== 'undefined' && process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const { Sim } = await import('../src/sim/sim.js'), { createControls } = await import('../src/shared/state.js');
  const runs = +(process.argv[2] || 150), pres = process.argv[3] && process.argv[3] !== 'all' ? process.argv[3].split(',') : ['flare', 'final', 'prefinal', 'hac', 'taem'];
  const combos = process.argv.length > 4 ? process.argv.slice(4) : ['novice/cadet', 'novice/pilot', 'average/cadet', 'average/pilot', 'expert/pilot', 'expert/commander'];
  let score = null; try { score = (await import('../src/game/scoring.js')).scoreRun; } catch { /* scoring not there yet */ }
  const f = (a, d = 1, k = 1) => `${(pct(a, 0.5) * k).toFixed(d)} [${(pct(a, 0.1) * k).toFixed(d)}..${(pct(a, 0.9) * k).toFixed(d)}]`;
  console.log('preset   pilot             surv  rwy   sink m/s          downrange m         lateral m         KEAS               nose d/s         bounce  score            crashes');
  for (const p of pres) for (const combo of combos) {
    const [skill, assist] = combo.split('/'), v = survey(Sim, createControls, { runs, preset: p, skill, assist });
    const ok = v.sims.filter((s) => s.record.outcome !== 'crash').map((s) => s.record), A = (g) => ok.map(g);
    const sc = score ? v.sims.map((s) => score(s.record, s.mission, assist).total) : [0];
    console.log(p.padEnd(8), combo.padEnd(17), `${Math.round(100 * (1 - v.crash / runs))}%`.padStart(4), `${Math.round(100 * v.landed / runs)}%`.padStart(4), ' ',
      f(A((r) => r.hardest), 2).padEnd(18), f(A((r) => r.td.downrange), 0).padEnd(19), f(A((r) => Math.abs(r.td.lateral)), 1).padEnd(17), f(A((r) => r.td.eas), 0, MS2KT).padEnd(18),
      f(A((r) => (r.nose ? -r.nose.rate : 0)), 1, DEG).padEnd(16), (A((r) => r.bounces).reduce((a, b) => a + b, 0) / Math.max(1, ok.length)).toFixed(2).padStart(5), '  ', f(sc, 0).padEnd(16),
      Object.entries(v.reasons).map(([a, b]) => `${a}:${b}`).join(' '));
  }
}
