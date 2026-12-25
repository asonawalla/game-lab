// Synthetic thumbs. The eyes, the judgement and the lapses are those of the keyboard pilots in pilots.mjs; what is different is the hand: a thumb that
// has to travel px, is late, overshoots, trembles, swings around its root and does not feel where the middle is. What it does goes through the real
// mapping of src/ui/thumbs.js, so the numbers say whether people can land her on glass as well as on keys.
//
//   node tests/thumbs.mjs [runs=400] [preset=flare,final] [skill/assist=average/pilot ...] [hands=keys,pad,wide,deck,small,low] [rest] [low=30]
//
// wide, deck, small, low ...: thumbs on the glass of that shape (GLASS below, laid out by shared/layout.js). A thumb lands near the knob and not on it, and the glass ends: one that slides over the
// edge is off, and is back a moment later. pad: the same thumb on a gamepad, which has a spring. rest: it never lets go between two corrections. low=30: it lands so many px below the knob.
import { makeRng } from '../src/shared/rng.js';
import { clamp } from '../src/shared/math.js';
import { computeLayout } from '../src/shared/layout.js';
import { shapePad } from '../src/game/input.js';
import { Thumbs, ThumbStick } from '../src/ui/thumbs.js';
import { HumanPilot } from './pilots.mjs';

/** How good the hand is. aim: relative and in px; mid: px by which it misses the middle when it goes back without letting go; w, z: how fast it moves and how much it overshoots;
 *  max: px/s; shake: px; arc: how far a pull goes sideways; lift: how often it lets go after a correction; learnt: how well it knows what the stick does; rate: share of the full rate it likes to use;
 *  land: px around the knob where it lands; late: s until the picture has moved */
export const THUMBS = {
  novice:  { aim: 0.30, px: 4.0, mid: 6.0, w: 17, z: 0.60, max: 520, shake: 1.5, arc: 0.22, lift: 0.75, learnt: 0.35, rate: 0.60, land: 16, late: 0.06 },
  average: { aim: 0.17, px: 2.8, mid: 4.0, w: 21, z: 0.68, max: 700, shake: 1.1, arc: 0.15, lift: 0.50, learnt: 0.18, rate: 0.48, land: 11, late: 0.06 },
  expert:  { aim: 0.09, px: 1.6, mid: 2.4, w: 25, z: 0.78, max: 900, shake: 0.8, arc: 0.08, lift: 0.30, learnt: 0.07, rate: 0.42, land: 7, late: 0.06 },
};
const lay = (w, h, crease = null) => computeLayout({ w, h, touch: true, crease });
/** The shapes of the glass. */
export const GLASS = { wide: lay(951, 585), deck: lay(669, 867, 392), small: lay(382, 580), low: lay(594, 368), split: lay(385, 571), wide1: lay(951, 530), low1: lay(594, 330), iphone: lay(393, 660), iphonel: lay(734, 343) };
const PAD_TRAVEL = 58;             // px that the thumb goes on a gamepad stick, about 9.5 mm on this glass
const T_KEY = [0, 0.1, 0.2, 0.3, 0.5], Y_KEY = [0, 0.03, 0.092, 0.18, 0.38];
/** The inverse of holdFor() in pilots.mjs: seconds on a key to seconds of full stick. */
const pushOf = (s) => { if (s > 0.5) return 0.38 + (s - 0.5); let i = 1; while (s > T_KEY[i]) i++; return Y_KEY[i - 1] + (Y_KEY[i] - Y_KEY[i - 1]) * (s - T_KEY[i - 1]) / (T_KEY[i] - T_KEY[i - 1]); };
/** Share of the full rate to stick, undoing the curve in the sim. */
const stickFor = (f) => { let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (0.55 * m + 0.45 * m * m * m < f) lo = m; else hi = m; } return (lo + hi) / 2; };

/** hands: 'pad' or a shape of GLASS. off: px [x, y] from the knob to where the thumb thinks that it is. */
export class ThumbPilot extends HumanPilot {
  constructor(skill, seed, { assist = 'pilot', hands = 'wide', thumb = null, off = null } = {}) {
    super(skill, seed, { assist });
    this.h = { ...THUMBS[skill], ...thumb }; this.pad = hands === 'pad'; const L = this.L = GLASS[hands] || null, r = this.hand = makeRng(seed ^ 0x51f15eed); this.r = this.pad ? PAD_TRAVEL : L.stick.r;
    this.input = { touch: { x: 0, y: 0, brake: 0, sb: -1 }, look: {} }; this.fingers = new Thumbs({ input: this.input, act() {} }); if (L) this.fingers.setLayout(L);
    this.spot = makeRng(seed ^ 0x77aa11); this.off = off || [0, 0]; this.ox = this.oy = 0; if (L) this.place();   // where neutral is, as far as the thumb knows
    this.px = this.py = 0; this.vx = this.vy = 0; this.tx = this.ty = 0; this.sx = this.sy = 0;   // px from there: where it is, how fast, where it wants to be, its trembling
    this.touching = false; this.landAt = 0; this.liftAt = -1; this.nextSend = 0; this.sent = { x: 0, y: 0 }; this.slides = 0;
    this.know = Math.exp(r.gauss() * this.h.learnt); this.tilt = r.gauss() * this.h.arc;
    this.inv = this.table(false); this.steer = this.table(true);   // what it has learnt about the stick: deflection to way, and the same for steering on the wheels
    this.line = []; for (let i = 0; i < 16; i++) this.line.push({ t: -1, x: 0, y: 0 }); this.lineAt = 0;                          // what is under way to the picture
    this.wasP = -1; this.wasR = -1; this.wantP = 0; this.wantR = 0;
  }
  /** Where it comes down: about where the knob is. */
  place() { const { x, y, zone: z } = this.L.stick, g = this.spot, n = this.h.land; this.ox = clamp(x + this.off[0] + g.gauss() * n, z.x + 4, z.x + z.w - 8); this.oy = clamp(y + this.off[1] + g.gauss() * n, z.y + 4, z.y + z.h - 8); }
  /** Deflection 0..1 to share of the travel, for the stick that is in the hand. */
  table(wheels) {
    const N = 100, a = new Float64Array(N + 1), t = new ThumbStick(), o = { x: 0, y: 0 }; t.fit(1000, -1e4, -1e4, 1e4, 1e4); t.wheels = wheels; let k = 0;
    for (let i = 0; i <= N; i++) { for (; k < 1; k += 0.002) { if (this.pad) shapePad(k, 0, o); else { t.down(0, 0); t.move(k * 1000, 0); o.x = t.x; } if (o.x >= i / N) break; } a[i] = Math.min(1, k); }
    return a;
  }
  way(v, inv = this.inv) { const x = clamp(Math.abs(v), 0, 1) * 100, i = Math.min(99, Math.floor(x)); return Math.sign(v) * (inv[i] + (inv[i + 1] - inv[i]) * (x - i)); }

  /** The keyboard pilot says which way and how much. A thumb gives the same change of attitude with less stick for longer. */
  decide(t, s, c) {
    super.decide(t, s, c); const h = this.h, r = this.hand, ground = s.wowMain;
    if (ground) { this.wantP = this.keyP * 0.5; this.wantR = this.keyR * 0.45; this.aim(t, this.steer); return; }
    if (this.keyP === 0) this.wantP = 0; else if (this.pulseP !== this.wasP) { const n = plan(this.pulseP - t, h.rate); this.wantP = this.keyP * n.v; this.pulseP = t + n.s; this.wasP = this.pulseP; }
    if (this.keyR === 0) this.wantR = 0; else if (this.pulseR !== this.wasR) { const n = plan(this.pulseR - t, h.rate); this.wantR = this.keyR * n.v; this.pulseR = t + n.s; this.wasR = this.pulseR; }
    this.aim(t);
  }
  aim(t, inv = this.inv) {
    const h = this.h, r = this.hand, key = this.wantP * 7 + this.wantR; if (key === this.lastAim) return; this.lastAim = key;
    if (this.wantP === 0 && this.wantR === 0) {
      if (this.pad || r() > h.lift) { const m = this.pad ? 0 : h.mid; this.tx = r.gauss() * m; this.ty = r.gauss() * m; this.liftAt = -1; }   // back to the middle, or what it takes for it. A spring knows better
      else this.liftAt = t + 0.05;
      return;
    }
    this.liftAt = -1; if (!this.touching && this.landAt < t) this.landAt = t + 0.06;
    const way = (v, k) => (v ? (this.way(v, k) * this.know * Math.exp(r.gauss() * h.aim)) * this.r + r.gauss() * h.px : 0), y = way(this.wantP, this.inv), x = way(this.wantR, inv);
    // Pulling is a swing around the root of the thumb: some of it goes sideways.
    this.tx = x + y * (this.tilt + r.gauss() * h.arc * 0.4) + (x ? 0 : r.gauss() * h.px * 0.6); this.ty = y - x * this.tilt * 0.6 + (y ? 0 : r.gauss() * h.px * 0.6);
  }

  step(dt, s, c) {
    super.step(dt, s, c); const t = s.t, h = this.h, r = this.hand, F = this.fingers, T = this.input.touch, L = this.L;
    if (!this.pad) {
      if (this.touching && this.liftAt > 0 && t >= this.liftAt) this.leave();
      if (!this.touching && this.landAt > 0 && t >= this.landAt) { this.place(); this.touching = true; this.landAt = 0; this.px = this.py = this.vx = this.vy = 0; F.view ??= s; F.down(1, 'stick', this.ox, this.oy); }
    }
    if (this.pad || this.touching) {
      const a = (q, v, to) => h.w * h.w * (to - q) - 2 * h.z * h.w * v, k = Math.exp(-dt * 9), n = Math.sqrt(1 - k * k) * h.shake;
      this.vx = clamp(this.vx + a(this.px, this.vx, this.tx) * dt, -h.max, h.max); this.vy = clamp(this.vy + a(this.py, this.vy, this.ty) * dt, -h.max, h.max);
      this.px += this.vx * dt; this.py += this.vy * dt; this.sx = this.sx * k + r.gauss() * n; this.sy = this.sy * k + r.gauss() * n;
      // The end of the glass. It notices, and comes back.
      if (!this.pad) { const x = this.ox + this.px, y = this.oy + this.py; if (y > L.h - 1 || x > L.w - 1 || x < 1) { this.leave(); this.landAt = t + 0.3; this.slides++; } }
    }
    // The page hears of it 60 times a second, in thirds of a px, and the picture answers later.
    if (t >= this.nextSend) {
      this.nextSend = t + 1 / 60; const o = this.line[this.lineAt = (this.lineAt + 1) & 15]; o.t = t;
      if (this.pad) shapePad(clamp((this.px + this.sx * 0.5) / this.r, -1, 1), clamp((this.py + this.sy * 0.5) / this.r, -1, 1), o);
      else { if (this.touching) F.move(1, Math.round((this.ox + this.px + this.sx) * 3) / 3, Math.round((this.oy + this.py + this.sy) * 3) / 3); F.update(s, true); o.x = T.x; o.y = T.y; }
    }
    for (let i = 0; i < 16; i++) { const o = this.line[(this.lineAt - i) & 15]; if (o.t < 0) break; if (o.t <= t - h.late) { this.sent = o; break; } }
    c.pitch = this.sent.y; c.roll = this.sent.x;
  }
  /** Off the glass, wherever it was. */
  leave() { this.touching = false; this.fingers.up(1); this.px = this.py = this.vx = this.vy = 0; }
}
/** The same push as a key held for s seconds, with a stick: how far, and for how long. */
function plan(s, rate) { const push = pushOf(Math.max(0, s)), T = clamp(push / rate, 0.24, 1.1); return { v: stickFor(clamp(push / Math.max(0.12, T - 0.04), 0.02, 1)), s: T }; }

export function flyThumb(Sim, createControls, mission, { seed = 1, assist = 'pilot', skill = 'average', hands = 'wide', thumb = null, off = null } = {}) {
  const sim = new Sim(mission, { seed, assist }), c = createControls(), o = { assist, hands, thumb, off }, pilot = hands === 'keys' ? new HumanPilot(skill, seed * 7919 + 13, o) : new ThumbPilot(skill, seed * 7919 + 13, o);
  while (!sim.over) { pilot.step(1 / 120, sim.state, c); sim.step(c); sim.events.length = 0; }
  return sim;
}
const pct = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(p * b.length))] : NaN; };
/** The same weather for every pair of hands. */
export function surveyThumbs(Sim, createControls, { runs = 100, preset = 'final', skill = 'average', assist = 'pilot', hands = 'wide', thumb = null, off = null, missions = null } = {}) {
  const rng = makeRng(778), v = { n: runs, crash: 0, short: 0, landed: 0, reasons: {}, sinks: [], hardest: [], bounces: 0, down: [], lat: [], sims: [] };
  for (let i = 0; i < runs; i++) {
    const m = missions ? missions[i % missions.length] : { site: 'ksc', runway: '33', massKg: 93000, chute: true, ogsDeg: 20, start: { preset, hacSide: rng() < 0.5 ? -1 : 1 }, wind: { kt: rng.range(0, 8), fromDeg: rng.range(0, 360), gust: 0 }, turbulence: rng.range(0.02, 0.2), failures: [] };
    const sim = flyThumb(Sim, createControls, m, { seed: 1 + i, assist, skill, hands, thumb, off }), r = sim.record; v.sims.push(sim);
    if (r.outcome === 'crash') { v.crash++; if (sim.state.pos.z > 0) v.short++; v.reasons[r.crash.reason] = (v.reasons[r.crash.reason] || 0) + 1; continue; }
    if (r.outcome === 'landed') v.landed++; v.sinks.push(r.td.sink); v.hardest.push(r.hardest); v.bounces += r.bounces; v.down.push(r.td.downrange); v.lat.push(Math.abs(r.td.lateral));
  }
  return v;
}

if (typeof process !== 'undefined' && process.argv[1] && import.meta.url.endsWith('/' + process.argv[1].split('/').pop())) {
  const { Sim } = await import('../src/sim/sim.js'), { createControls } = await import('../src/shared/state.js'), { scoreRun } = await import('../src/game/scoring.js');
  const words = process.argv.slice(2), take = (test) => { const i = words.findIndex((x) => test.test(x)); return i < 0 ? null : words.splice(i, 1)[0]; };
  const rest = !!take(/^rest$/), low = Number(take(/^low=/)?.slice(4)) || 0, combos = words.filter((x) => x.includes('/')), plain = words.filter((x) => !x.includes('/')), runs = +(plain[0] || 400), presets = (plain[1] || 'flare,final').split(','), hands = (plain[2] || 'keys,pad,wide,deck,small,low').split(',');
  const { MISSIONS, prepareMission } = await import('../src/game/missions.js');
  const f = (a, d = 1, k = 1) => `${(pct(a, 0.5) * k).toFixed(d)} [${(pct(a, 0.1) * k).toFixed(d)}..${(pct(a, 0.9) * k).toFixed(d)}]`;
  console.log('preset   pilot            hands    alive  short  rwy   first sink m/s     hardest m/s        downrange m         lateral m        bounce score            crashes');   // short: of all, those that came down short of the runway
  for (const p of presets) for (const combo of combos.length ? combos : ['average/pilot']) for (const hd of hands) {
    const [skill, assist] = combo.split('/'), missions = p === 'missions' ? MISSIONS.filter((m) => !['taem'].includes(m.start.preset)).map((m) => prepareMission(m, 5)) : null;
    const v = surveyThumbs(Sim, createControls, { runs, preset: p, skill, assist, hands: hd, thumb: rest ? { lift: 0 } : null, off: low ? [0, low] : null, missions }), sc = v.sims.map((x) => scoreRun(x.record, x.mission, assist).total);
    console.log(p.padEnd(8), combo.padEnd(16), hd.padEnd(8), `${Math.round(100 * (1 - v.crash / runs))}%`.padStart(4), `${Math.round(100 * v.short / runs)}%`.padStart(5), `${Math.round(100 * v.landed / runs)}%`.padStart(5), ' ', f(v.sinks, 2).padEnd(18), f(v.hardest, 2).padEnd(18), f(v.down, 0).padEnd(19), f(v.lat, 1).padEnd(17),
      (v.bounces / Math.max(1, v.sinks.length)).toFixed(2), ' ', f(sc, 0).padEnd(16), Object.entries(v.reasons).map(([a, b]) => `${a}:${b}`).join(' '));
  }
}
