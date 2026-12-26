// The band: single notes and strokes the score plays. Pitched parts are sampled every few semitones
// and bent to pitch on playback; `midi` in a name's suffix is the pitch it was drawn at.
import { snare, timpani, brass, clunk, chime, cymbal, whoosh } from './kit.js';
import { hz } from './dsp.js';

const HALL = [[0.017, 0.2, 3600], [0.037, 0.14, 2300], [0.066, 0.09, 1500]];
const tuned = (stem, pitches, spec, make) => pitches.map((m) => [`${stem}_${m}`, { cat: 'music', ...spec, make: (t, k) => make(t, m, k) }]);
const tom = (f, d) => (t) => {
  const j = t.rand(0.985, 1.015);
  t.noise({ d: 0.008, lp: 6000, hp: 400, gain: 1.4 });
  t.modal({ soft: 0.0009, bend: 0.22, gain: 0.5, modes: [[f * j, d, 0.8], [f * 1.59 * j, d * 0.7, 0.9], [f * 2.14 * j, d * 0.5, 0.7], [f * 2.92, d * 0.35, 0.5], [f * 4.1, d * 0.2, 0.35]] });
  t.noise({ d: 0.04, bp: f * 6, bq: 0.6, gain: 1.2 }); t.taps(HALL);
};
const tickOf = (f, g) => (t) => {
  t.noise({ a: 0.0002, d: 0.0014, hp: 3000, gain: 0.6 });
  t.modal({ gain: 0.5 * g, modes: [[f, 0.013, 1], [f * 1.62, 0.009, 0.8], [f * 2.71, 0.005, 0.5], [f * 0.41, 0.018, 0.5]] });
  t.modal({ at: 0.021, gain: 0.14 * g, modes: [[f * 1.2, 0.008, 1], [f * 2.1, 0.005, 0.6]] });
};

const M = { cat: 'music' };
export const BAND = {
  sn_hi: { ...M, n: 4, len: 0.42, lv: -20, make(t) { snare(t, 0, t.rand(0.88, 1)); t.taps(HALL).drive(1.2); } },
  sn_mid: { ...M, n: 4, len: 0.3, lv: -26, make(t) { snare(t, 0, t.rand(0.45, 0.58)); t.taps(HALL); } },
  sn_lo: { ...M, n: 4, len: 0.2, lv: -34, make(t) { snare(t, 0, t.rand(0.14, 0.26)); } },
  sn_buzz: { ...M, n: 3, len: 0.34, lv: -28, make(t) { let s = 0; for (let i = 0; i < 7; i++) { snare(t, s, 0.5 - i * 0.055, 0.8); s += 0.024 - i * 0.0016; } t.taps(HALL); } },
  rim: { ...M, n: 2, len: 0.16, lv: -25, make(t) { t.noise({ d: 0.002, hp: 2000, gain: 1 }); t.modal({ gain: 0.7, modes: [[790 * t.rand(0.98, 1.02), 0.016, 1], [1840, 0.012, 0.9], [2650, 0.007, 0.5]] }); t.taps(HALL); } },
  bd: { ...M, n: 2, len: 0.75, sr: 32000, lv: -21, make(t) {
    t.noise({ d: 0.007, lp: 5200, hp: 350, gain: 1.7 }); t.tone({ f: [138, 58, 0.028], a: 0.001, d: 0.11, drive: 2.2, gain: 0.45 });
    t.modal({ soft: 0.001, gain: 0.35, modes: [[108, 0.12, 0.8], [178, 0.09, 0.9], [276, 0.06, 0.8], [410, 0.03, 0.5]] }); t.noise({ d: 0.03, bp: 560, bq: 0.6, gain: 1.6 }); t.taps(HALL);
  } },
  tom_l: { ...M, n: 3, len: 0.8, sr: 32000, lv: -22, make: tom(98, 0.16) },
  tom_h: { ...M, n: 3, len: 0.65, sr: 32000, lv: -23, make: tom(147, 0.12) },
  timp: { ...M, n: 2, len: 2.2, sr: 24000, lv: -20, make(t) { timpani(t, 0, 38, 1, 0.5); t.taps(HALL); } },
  boom: { ...M, n: 1, len: 3, sr: 24000, lv: -17, make(t) {
    t.tone({ f: [118, 37, 0.07], a: 0.0015, d: 0.5, drive: 3, gain: 0.7 }); t.noise({ d: 0.1, lp: [3600, 300, 0.07], hp: 120, gain: 1.1 }); timpani(t, 0, 38, 0.8, 0.8); clunk(t, 0, 92, 0.3, 0.5); t.taps([[0.11, 0.25, 900], [0.23, 0.15, 600]]);
  } },
  tick: { ...M, n: 3, len: 0.1, lv: -30, make: (t) => tickOf(2480 * t.rand(0.99, 1.01), 1)(t) },
  tock: { ...M, n: 3, len: 0.1, lv: -31, make: (t) => tickOf(1860 * t.rand(0.99, 1.01), 1)(t) },
  hat: { ...M, n: 4, len: 0.09, lv: -34, make(t) { t.noise({ a: 0.0003, d: t.rand(0.009, 0.014), hp: 6200, gain: 1 }); t.modal({ gain: 0.12, modes: [[5230, 0.012, 1], [7410, 0.01, 0.9], [8870, 0.007, 0.7]] }); } },
  shut: { ...M, n: 2, len: 0.34, lv: -30, make(t) { t.noise({ a: 0.001, d: 0.055, hp: 5200, gain: 1 }); t.modal({ gain: 0.08, modes: [[4120, 0.06, 1], [6330, 0.05, 0.8]] }); } },
  anvil: { ...M, n: 2, len: 0.9, lv: -25, make(t) { const j = t.rand(0.985, 1.015); t.noise({ d: 0.002, hp: 2500, gain: 0.8 }); t.modal({ gain: 0.4, modes: [[1175 * j, 0.09, 0.8], [1892 * j, 0.13, 1], [2954 * j, 0.09, 0.8], [4407 * j, 0.06, 0.6], [6120 * j, 0.04, 0.4]] }); t.taps(HALL); } },
  geiger: { ...M, n: 4, len: 0.05, lv: -39, make(t) { t.noise({ a: 0.0001, d: 0.0009, hp: 1800, gain: 1 }); t.modal({ gain: 0.35, modes: [[t.rand(2700, 3500), 0.004, 1]] }); } },
  crash: { ...M, n: 1, len: 2.6, lv: -25, make(t) { cymbal(t, 0, 2.5, 1); } },
  crash_up: { ...M, n: 1, len: 2.3, lv: -25, make(t) { cymbal(t, 0, 2.3, 1, { up: 1.98 }); } },
  ping: { ...M, n: 1, len: 2.6, sr: 24000, lv: -31, make(t) { t.tone({ f: (s) => 1175 * (1 - 0.012 * Math.min(1, s / 0.5)), a: 0.004, d: 0.32, gain: 0.5 }); t.tone({ f: 1762, a: 0.004, d: 0.12, gain: 0.1 }); t.taps([[0.34, 0.3, 1700], [0.68, 0.14, 1200], [1.02, 0.07, 900]]); } },
  morse_s: { ...M, n: 1, len: 0.16, sr: 24000, lv: -31, make(t) { t.tone({ f: 880, a: 0.006, hold: 0.085, d: 0.008, gain: 0.5 }); t.tone({ f: 1760, a: 0.006, hold: 0.085, d: 0.008, gain: 0.07 }); t.noise({ len: 0.12, a: 0.004, hold: 0.09, d: 0.006, bp: 1500, gain: 0.08 }); } },
  morse_l: { ...M, n: 1, len: 0.42, sr: 24000, lv: -31, make(t) { t.tone({ f: 880, a: 0.006, hold: 0.33, d: 0.008, gain: 0.5 }); t.tone({ f: 1760, a: 0.006, hold: 0.33, d: 0.008, gain: 0.07 }); t.noise({ len: 0.36, a: 0.004, hold: 0.33, d: 0.006, bp: 1500, gain: 0.08 }); } },
  // Eight seconds of climb ending in a cut-off at 7.75: the last quarter second before launch is silence.
  riser: { ...M, n: 1, len: 7.8, lv: -19, ch: 2, sr: 32000, make(t) {
    const e = (s) => (0.05 + 0.95 * (s / 7.75) ** 2.3) * (s > 7.72 ? Math.max(0, 1 - (s - 7.72) / 0.03) : 1), up = (s) => 2 ** (s / 7.75);
    t.noise({ len: 7.78, color: 'pink', env: e, bp: (s) => 420 * up(s) ** 3.2, bq: 1.1, gain: 1.7 });
    t.tone({ len: 7.78, shape: 'saw', uni: [-13, 0, 12], f: (s) => 146.8 * up(s), env: e, lp: (s) => 500 + 2600 * (s / 7.75) ** 2, am: (s) => 0.7 + 0.3 * Math.sin(s * s * 5.2), gain: 0.34 });
    t.tone({ len: 7.78, shape: 'saw', uni: [-9, 10], f: (s) => 220 * up(s), env: (s) => e(s) * (1 - s / 8.5), lp: 1800, gain: 0.2 });
  } },
  ...Object.fromEntries([
    // Analog bass: two saws over a square an octave down, through a snapping filter. 0 dull, 2 bright.
    ...[0, 1, 2].flatMap((k) => tuned(`bass${k}`, [26, 30, 34, 38, 42], { n: 1, len: 0.62, sr: 32000, lv: [-24, -23, -22][k] }, (t, m) => {
      const f = hz(m), top = [950, 2100, 3900][k], low = [270, 350, 470][k];
      t.tone({ shape: 'saw', uni: [-7, 0, 6], phase: 0.5, f, a: 0.003, hold: 0.04, d: 0.12, hp: 62, lp: [top, low, 0.055 + 0.02 * k], q: 1.9, drive: 2.2, gain: 0.6 });
      t.tone({ shape: 'saw', phase: 0.5, f, a: 0.003, hold: 0.04, d: 0.09, bp: [low * 5, low * 2.4, 0.07], bq: 1.6, drive: 2, gain: 0.6 + 0.2 * k });
      t.tone({ shape: 'square', phase: 0, f: f * 2, a: 0.003, hold: 0.03, d: 0.09, lp: [top * 1.1, low * 1.4, 0.05], q: 1.4, gain: 0.42 });
      t.tone({ f, a: 0.003, hold: 0.05, d: 0.1, gain: 0.1 }); t.noise({ d: 0.003, hp: 1200, gain: 0.12 + 0.1 * k });
    })),
    ...tuned('stab', [50, 54, 58, 62, 66, 70], { n: 2, len: 0.75, sr: 32000, lv: -25 }, (t, m) => { brass(t, 0, m, 0.13, 0.8, { mute: 0.8, bright: 1.5, a: 0.011, rel: 0.055, bite: 0.9 }); t.taps(HALL); }),
    ...tuned('call', [45, 50, 55, 60, 65, 70], { n: 1, len: 0.95, sr: 32000, lv: -22.5 }, (t, m) => { brass(t, 0, m, 0.33, 0.9, { bright: 1.05, a: 0.024, rel: 0.08, bite: 0.4 }); t.taps(HALL); }),
    ...tuned('swell', [38, 45, 50, 56], { n: 1, len: 3, lv: -21, sr: 24000 }, (t, m) => { brass(t, 0, m, 2.35, 0.9, { bright: 1.1, a: 0.3, rel: 0.07, swell: 1, vib: 6 }); t.taps(HALL); }),
    // Bowed, breathing chord tone: one second in, four held, one out, so notes four seconds apart cross-fade.
    ...tuned('pad', [38, 45, 50, 57, 62, 69], { n: 1, len: 6.2, lv: -29, ch: 2, sr: 22050 }, (t, m) => {
      const f = hz(m), e = (s) => Math.sin(Math.min(1, s / 1.4) * 1.5708) ** 2 * (s < 4 ? 1 : Math.cos(Math.min(1, (s - 4) / 2.1) * 1.5708) ** 2);
      t.tone({ len: 6.15, shape: 'saw', uni: [-9, 1, 10], f, env: e, vib: [4.7, 6, 1.5], lp: (s) => 420 + f * 1.6 + 260 * Math.sin(s * 0.9 + m), q: 0.8, gain: 0.5 });
      t.noise({ len: 6.15, env: e, color: 'pink', bp: f * 4, bq: 2, gain: 0.12 });
    }),
    ...tuned('bell', [57, 62, 67, 72, 77, 82], { n: 1, len: 2.6, sr: 24000, lv: -27 }, (t, m) => {
      const f = hz(m); chime(t, 0, m, 0.42, 0.5, 0.35); t.tone({ f, a: 0.003, d: 0.42, fm: [1, [1.5, 0.12, 0.12]], am: (s) => 0.86 + 0.14 * Math.sin(s * 30), gain: 0.4 }); t.taps([[0.021, 0.2, 2600], [0.045, 0.14, 1700]]);
    }),
  ]),
  gust: { ...M, n: 1, len: 5.5, lv: -34, ch: 2, sr: 12000, make(t) { whoosh(t, 0, 5.4, (s) => 420 + 260 * Math.sin(s * 1.1), (s) => Math.sin(Math.PI * Math.min(1, s / 5.4)) ** 2, 0.6, { bq: 1.6, rough: [9, 0.4] }); } },
};
