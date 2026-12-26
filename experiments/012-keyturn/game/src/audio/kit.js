// Building blocks shared by the effects and the band: guns, blasts, struck metal, drums and brass.
// Each one adds layers to a Tape `t` starting at `at` seconds.
import { hz } from './dsp.js';

const BAR = [1, 1.47, 2.09, 2.56, 3.37, 4.16, 5.43, 6.79];

// Dry gunshot: snap, crack that darkens fast, pitched body thump, and a short tail.
export function shot(t, at, g, { snap = 1, crack = 0.03, top = 9000, low = 900, body = [215, 85], bd = 0.03, thump = 0.42, tail = 0.09, tl = 2200, drive = 2.4 } = {}) {
  t.noise({ at, a: 0.0002, d: 0.0026, hp: 2600, gain: 1.3 * snap * g });
  t.noise({ at, a: 0.0004, d: crack, hp: 260, lp: [top, low, crack * 0.9], gain: 2.1 * g });
  t.noise({ at, a: 0.0006, d: crack * 1.5, bp: [low * 3, low * 1.5, crack], bq: 0.9, gain: 1.1 * g });
  t.tone({ at, f: [body[0], body[1], 0.014], a: 0.0006, d: bd, drive, gain: thump * g });
  t.noise({ at: at + 0.005, color: 'pink', a: 0.006, d: tail, lp: tl, hp: 190, gain: 0.75 * g });
}
// Loose fragments thrown out by a blast, thinning with time. `metal` is the share that ring.
export function debris(t, at, span, count, g, lo, hi, metal = 0) {
  for (let i = 0; i < count; i++) {
    const u = t.r() ** 1.5, s = at + span * u, v = g * (1 - u * 0.85) * t.rand(0.3, 1), f = lo * (hi / lo) ** t.r();
    if (t.r() < metal) t.modal({ at: s, gain: v * 0.55, modes: [[f, 0.03, 1], [f * 2.31, 0.018, 0.6], [f * 3.9, 0.01, 0.4]] });
    else t.noise({ at: s, a: 0.0006, d: t.rand(0.004, 0.016), bp: f, bq: 1.4, gain: v * 1.6 });
  }
}
// Explosion, size 0 (grenade) to 1 (ammunition truck) and beyond.
export function blast(t, at, s, g = 1, { bits = 1, metal = 0.25, air = false } = {}) {
  const f0 = 230 - 90 * s, f1 = 68 - 28 * s;
  t.noise({ at, a: 0.0002, d: 0.004 + 0.003 * s, hp: 1900, gain: 1.2 * g });
  t.noise({ at, a: 0.0006, d: 0.055 + 0.1 * s, lp: [11000, 900 - 350 * s, 0.045 + 0.09 * s], hp: 150, gain: 2.1 * g, rough: [110, 0.5] });
  if (!air) t.tone({ at, f: [f0, f1, 0.03 + 0.05 * s], a: 0.0009, d: 0.06 + 0.2 * s, drive: 2.6, gain: 0.5 * g });
  t.tone({ at, f: [f0 * 2.1, f1 * 2.6, 0.03 + 0.045 * s], a: 0.0009, d: 0.05 + 0.12 * s, drive: 2.4, gain: 0.3 * g });
  t.noise({ at: at + 0.008, color: 'pink', a: 0.012, d: 0.1 + 0.32 * s, lp: [5200, 800 - 300 * s, 0.14 + 0.3 * s], hp: 210, gain: 1.75 * g, rough: [38, 0.85] });
  if (!air) t.noise({ at: at + 0.015, color: 'brown', a: 0.03 + 0.03 * s, d: 0.16 + 0.6 * s, lp: 330, hp: 45, gain: 0.6 * g, rough: [19, 0.7] });
  if (bits) debris(t, at + 0.05 + 0.05 * s, 0.22 + 0.8 * s, Math.round((8 + 34 * s) * bits), 0.34 * g, 700, 5200, metal);
}
// Heavy iron part dropping home.
export function clunk(t, at, f, d, g, { thud = 1, modes = 7 } = {}) {
  t.noise({ at, a: 0.0002, d: 0.005, hp: 700, gain: 1.0 * g });
  t.noise({ at, a: 0.0006, d: 0.012 + d * 0.12, bp: f * 2.6, bq: 0.8, gain: 0.7 * g });
  t.modal({ at, gain: 0.36 * g, modes: BAR.slice(0, modes).map((q, i) => [f * q * t.rand(0.965, 1.035), (d * t.rand(0.65, 1.2)) / (1 + 0.42 * i), t.rand(0.55, 1) / (1 + 0.22 * i)]) });
  if (thud) t.tone({ at, f: [Math.min(260, f * 0.6), Math.min(110, f * 0.28), 0.018], d: 0.03 + d * 0.35, drive: 2.4, gain: 0.42 * thud * g });
}
// Pawl over gear teeth.
export function ratchet(t, at, teeth, f0, f1, gap0, gap1, g) {
  let s = at;
  for (let i = 0; i < teeth; i++) {
    const u = teeth > 1 ? i / (teeth - 1) : 0, f = f0 * (f1 / f0) ** u, v = g * (0.7 + 0.3 * u) * t.rand(0.88, 1.08);
    t.noise({ at: s, a: 0.0002, d: 0.0018, hp: 2200, gain: 0.55 * v });
    t.modal({ at: s, gain: 0.42 * v, modes: [[f, 0.016, 1], [f * 1.71, 0.011, 0.8], [f * 2.93, 0.007, 0.55]] });
    t.tone({ at: s, f: [f * 0.28, f * 0.17, 0.01], d: 0.014, drive: 1.6, gain: 0.45 * v });
    s += gap0 + (gap1 - gap0) * u;
  }
  return s;
}
// Struck brass bar; `d` is the ring time of the fundamental.
export function chime(t, at, midi, d, g, hard = 1) {
  const f = hz(midi);
  t.modal({ at, soft: 0.0012, gain: 0.5 * g, modes: [[f, d, 1], [f * 1.003, d * 0.8, 0.4], [f * 2.756, d * 0.32, 0.42 * hard], [f * 5.404, d * 0.13, 0.26 * hard]] });
  t.noise({ at, a: 0.0002, d: 0.0025, hp: 1800, gain: 0.16 * g * hard });
}
// Rises and falls once over `len` seconds.
export const arch = (len) => (s) => Math.max(0, Math.sin(Math.PI * Math.min(1, s / len))) ** 0.8;
// Air moving past: band-passed noise whose centre and level follow curves.
export function whoosh(t, at, len, f, env, g, { bq = 1.1, rough = [55, 0.5], hp = 160 } = {}) {
  t.noise({ at, len, color: 'pink', bp: f, bq, hp, env, rough, gain: 2.2 * g });
}
// Low brass, open or muted. `len` is the held length; the filter opens with the lip pressure.
export function brass(t, at, midi, len, g, { bright = 1, mute = 0, a = 0.035, rel = 0.07, swell = 0, bite = 0.35, vib = 9 } = {}) {
  const f = hz(midi), total = len + rel * 6;
  const env = (s) => {
    const on = Math.min(1, s / a) ** 1.4, held = swell ? 0.22 + 0.78 * Math.min(1, s / len) ** 1.8 : 0.74 + 0.26 * Math.exp(-s / 0.09);
    return on * held * (s > len ? Math.exp(-(s - len) / rel) : 1);
  };
  const cut = (s) => f * 1.3 + (1300 + f * 5) * bright * env(s) ** 1.6 * (1 + bite * Math.exp(-s / 0.05));
  const src = { at, len: total, shape: 'saw', uni: [-8, 1, 7], f: (s) => f * (1 - 0.022 * Math.exp(-s / 0.028)), vib: [5.1, vib, 0.5], env };
  t.tone({ ...src, lp: cut, q: 0.95, hp: f * 0.8, gain: 0.7 * g * (mute ? 0.55 : 1) });
  if (mute) t.tone({ ...src, uni: [-5, 5], hp: 500, bp: 1250 + f * 0.9, bq: 2.4, gain: 1.3 * g * mute });
  t.noise({ at, len: 0.05, a: 0.004, d: 0.012, bp: f * 4, gain: 0.12 * g });
}
// High-tension marching snare. v is 0..1 stroke weight.
export function snare(t, at, v, g = 1) {
  const j = t.rand(0.985, 1.015);
  t.noise({ at, a: 0.0002, d: 0.0028, hp: 2400, gain: (0.4 + 0.7 * v) * g });
  t.modal({ at, soft: 0.0005, bend: 0.12 * v, gain: 0.42 * g * (0.3 + 0.7 * v), modes: [[252 * j, 0.03, 0.9], [418 * j, 0.024, 1], [624 * j, 0.018, 0.8], [941 * j, 0.011, 0.5]] });
  t.noise({ at: at + 0.0012, a: 0.0012, d: 0.024 + 0.05 * v, hp: 1700 - 500 * v, lp: [12000, 6000, 0.05], gain: (0.42 + 0.75 * v) * g });
  t.noise({ at: at + 0.002, a: 0.002, d: 0.018 + 0.028 * v, bp: 1150, bq: 0.8, gain: 0.8 * v * g });
}
// Kettle drum: strike thud plus the near-harmonic membrane modes.
export function timpani(t, at, midi, g, d = 0.75) {
  const f = hz(midi);
  t.noise({ at, a: 0.0006, d: 0.013, lp: 2200, hp: 150, gain: 0.9 * g });
  t.modal({ at, soft: 0.002, bend: 0.05, gain: 0.3 * g, modes: [[f, d, 0.75], [f * 1.5, d * 0.8, 0.85], [f * 1.985, d * 0.6, 0.7], [f * 2.44, d * 0.4, 0.5], [f * 2.9, d * 0.3, 0.35], [f * 3.9, d * 0.12, 0.25]] });
}
export function cymbal(t, at, len, g, { up = 0, bright = 9500 } = {}) {
  const env = up ? (s) => Math.min(1, s / up) ** 2.4 * (s > up ? Math.exp(-(s - up) / (len * 0.24)) : 1) : (s) => Math.min(1, s / 0.002) * Math.exp(-s / (len * 0.24));
  t.noise({ at, len, env, hp: 2600, lp: bright, gain: 0.5 * g });
  for (let i = 0; i < 6; i++) t.tone({ at, len: len * 0.6, f: t.rand(2100, 7800), env, gain: 0.035 * g });
}
