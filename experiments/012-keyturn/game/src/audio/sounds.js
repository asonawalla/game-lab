// Every one-shot effect: how many takes to draw, how loud it is heard, and the recipe.
// `lv` is perceived loudness in dB (see loudness()), so the mix is set here and nowhere else.
import { shot, blast, debris, clunk, ratchet, chime, whoosh, arch, brass, snare, timpani, cymbal } from './kit.js';
import { hz } from './dsp.js';

const hump = (rise, fall) => (s) => (s < rise ? (s / rise) ** 1.5 : Math.exp(-(s - rise) / fall));
const ROOM = [[0.019, 0.22, 3200], [0.043, 0.16, 2000], [0.081, 0.09, 1300]];
const FIELD = [[0.031, 0.2, 2600], [0.094, 0.16, 1500], [0.171, 0.1, 900]];

export const SOUNDS = {
  // ---------- weapons ----------
  rifle: { cat: 'gun', n: 5, len: 0.5, lv: -24, gap: 0.085, make(t) {
    let s = 0; const k = t.r() < 0.5 ? 3 : 2;
    for (let i = 0; i < k; i++) { shot(t, s, t.rand(0.75, 1), { crack: t.rand(0.024, 0.032), top: t.rand(9000, 12000), low: t.rand(850, 1150), body: [t.rand(225, 260), 98], tail: 0.085 }); s += t.rand(0.07, 0.105); }
    t.taps(ROOM).drive(1.7);
  } },
  smg: { cat: 'gun', n: 3, len: 0.32, lv: -27, gap: 0.08, make(t) {
    for (const s of [0, t.rand(0.055, 0.065), t.rand(0.115, 0.128)]) shot(t, s, t.rand(0.8, 1), { crack: 0.015, top: 9000, low: 1500, body: [340, 160], bd: 0.016, thump: 0.36, tail: 0.04, tl: 3000 });
    t.taps(ROOM).drive(1.4);
  } },
  mg: { cat: 'gun', n: 4, len: 0.42, lv: -23.5, gap: 0.08, make(t) {
    for (const s of [0, t.rand(0.072, 0.084)]) {
      shot(t, s, t.rand(0.88, 1), { crack: 0.038, top: 8200, low: 620, body: [180, 72], bd: 0.045, thump: 0.55, tail: 0.1, tl: 1500, drive: 3 });
      t.modal({ at: s + 0.022, gain: 0.07, modes: [[1530, 0.02, 1], [2710, 0.012, 0.7]] });
    }
    t.taps(ROOM).drive(1.9);
  } },
  wasp: { cat: 'gun', n: 4, len: 0.3, lv: -28, gap: 0.09, make(t) {
    const p = t.rand(0.023, 0.027), base = t.rand(0.95, 1.06);
    for (let i = 0; i < 5; i++) shot(t, i * p, 1 - i * 0.1, { snap: 0.7, crack: 0.008, top: 9500, low: 2300, body: [520 * base, 300 * base], bd: 0.011, tail: 0.022, tl: 3000 });
    t.tone({ shape: 'saw', f: [240 * base, 205 * base, 0.1], len: 0.2, env: hump(0.03, 0.05), bp: 1900, bq: 2, gain: 0.3 });
  } },
  swift: { cat: 'gun', n: 3, len: 0.42, lv: -24.5, gap: 0.08, make(t) {
    for (let i = 0; i < 6; i++) shot(t, i * 0.0215 + t.rand(0, 0.002), 0.75 + 0.25 * Math.sin(i), { snap: 0.8, crack: 0.019, top: 9000, low: 1100, body: [215, 125], bd: 0.02, tail: 0.07 });
    whoosh(t, 0.05, 0.34, [2300, 900, 0.12], hump(0.05, 0.07), 0.2);
    t.taps(FIELD).drive(1.8);
  } },
  sniper: { cat: 'gun', n: 2, len: 1.15, lv: -18.5, gap: 0.12, make(t) {
    t.noise({ a: 0.0001, d: 0.0016, hp: 3800, gain: 1.6 });
    shot(t, 0, 1.15, { snap: 1.6, crack: 0.055, top: 15000, low: 1000, body: [270, 66], bd: 0.07, thump: 0.5, tail: 0.24, tl: 2400, drive: 3.4 });
    t.tone({ at: 0.001, f: [2600, 900, 0.018], d: 0.02, gain: 0.3 });
    t.drive(2).taps([[0.118, 0.32, 3400], [0.236, 0.21, 2000], [0.39, 0.13, 1300], [0.58, 0.07, 800]]);
  } },
  rocket: { cat: 'gun', n: 3, len: 0.95, lv: -21.5, gap: 0.09, make(t) {
    t.noise({ a: 0.0004, d: 0.012, lp: 5200, hp: 200, gain: 1 });
    t.tone({ f: [210, 85, 0.03], d: 0.05, drive: 2.6, gain: 0.5 });
    const e = hump(0.06, 0.17), b = t.rand(0.92, 1.08);
    whoosh(t, 0.012, 0.9, (s) => b * (s < 0.12 ? 520 + 15000 * s : 760 + 1560 * Math.exp(-(s - 0.12) / 0.16)), e, 1.7, { bq: 0.8, rough: [70, 0.7], hp: 260 });
    t.noise({ at: 0.012, len: 0.7, env: hump(0.03, 0.12), hp: 3200, gain: 0.55, rough: [90, 0.7] });
    t.noise({ at: 0.012, len: 0.9, color: 'brown', env: e, lp: 300, hp: 60, gain: 0.35, rough: [30, 0.6] });
    t.drive(1.2).taps(ROOM);
  } },
  salvo: { cat: 'gun', n: 2, len: 0.85, lv: -21.5, gap: 0.1, make(t) {
    for (const s of [0, 0.095]) {
      t.noise({ at: s, a: 0.0003, d: 0.007, hp: 700, gain: 0.8 });
      t.tone({ at: s, f: [260, 130, 0.02], d: 0.025, drive: 2, gain: 0.35 });
      whoosh(t, s + 0.006, 0.7, (q) => 900 + 3200 * Math.exp(-q / 0.11), hump(0.035, 0.12), s ? 1.3 : 1.5, { bq: 1.3, rough: [90, 0.7] });
      t.tone({ at: s, shape: 'saw', len: 0.45, f: [780, 330, 0.12], env: hump(0.02, 0.09), lp: 2400, hp: 300, gain: 0.07 });
    }
    t.drive(1.3).taps(ROOM);
  } },
  shell: { cat: 'gun', n: 3, len: 0.95, lv: -16.5, gap: 0.08, make(t) {
    shot(t, 0, 1.1, { snap: 1.1, crack: 0.075, top: 8000, low: 460, body: [165, 48], bd: 0.13, thump: 0.75, tail: 0.26, tl: 1200, drive: 4 });
    t.tone({ f: [390, 130, 0.028], d: 0.06, drive: 2, gain: 0.4 });
    clunk(t, t.rand(0.27, 0.31), 410, 0.05, 0.13, { thud: 0.5 });
    t.modal({ at: 0.004, gain: 0.08, modes: [[640, 0.13, 1], [1130, 0.09, 0.7], [1790, 0.05, 0.5]] });
    t.drive(1.8).taps(FIELD);
  } },
  siege: { cat: 'boom', n: 2, len: 1.35, lv: -14, gap: 0.1, make(t) {
    for (const [s, g] of [[0, 1], [0.085, 1.1]]) {
      shot(t, s, g, { snap: 1, crack: 0.095, top: 6500, low: 330, body: [132, 38], bd: 0.19, thump: 0.8, tail: 0.38, tl: 900, drive: 4.6 });
      t.tone({ at: s, f: [300, 88, 0.035], d: 0.1, drive: 2.6, gain: 0.5 });
    }
    clunk(t, 0.42, 240, 0.11, 0.2);
    t.drive(2).taps(FIELD);
  } },
  flame: { cat: 'fire', n: 4, len: 0.62, lv: -25.5, gap: 0.1, make(t) {
    const e = (s) => Math.min(1, s / 0.05) * (s < 0.24 ? 1 : Math.exp(-(s - 0.24) / 0.09)), b = t.rand(0.9, 1.1);
    t.noise({ len: 0.62, env: e, color: 'pink', lp: (s) => b * (1500 + 2200 * Math.exp(-s / 0.09)), hp: 220, gain: 1.7, rough: [52, 0.95] });
    t.noise({ len: 0.62, env: e, bp: (s) => b * (2600 + 700 * Math.sin(s * 34)), bq: 0.8, gain: 0.75, rough: [85, 1] });
    t.tone({ len: 0.5, f: 74 * b, shape: 'saw', env: e, lp: 420, hp: 90, gain: 0.2 });
    debris(t, 0.02, 0.4, 9, 0.16, 1800, 6000);
  } },
  flak: { cat: 'gun', n: 4, len: 0.42, lv: -23.5, gap: 0.09, make(t) {
    for (const s of [0, t.rand(0.058, 0.068)]) {
      shot(t, s, 0.9, { snap: 0.75, crack: 0.022, top: 6500, low: 1000, body: [290, 135], bd: 0.035, thump: 0.45, tail: 0.06, tl: 2200, drive: 2 });
      t.modal({ at: s + 0.001, gain: 0.3, modes: [[322 * t.rand(0.98, 1.02), 0.045, 1], [655, 0.026, 0.6], [1010, 0.014, 0.35]] });
    }
    t.taps(ROOM).drive(1.5);
  } },
  howitzer: { cat: 'boom', n: 2, len: 1.5, lv: -17, gap: 0.12, make(t) {
    t.noise({ a: 0.0008, d: 0.07, lp: [5200, 420, 0.045], hp: 180, gain: 2.1 });
    t.tone({ f: [122, 40, 0.05], a: 0.0012, d: 0.18, drive: 4, gain: 0.7 });
    t.tone({ f: [290, 118, 0.045], a: 0.0012, d: 0.1, drive: 3, gain: 0.55 });
    t.noise({ at: 0.012, color: 'pink', a: 0.02, d: 0.24, lp: 900, hp: 150, gain: 1.2, rough: [22, 0.7] });
    t.noise({ at: 0.012, color: 'brown', a: 0.03, d: 0.34, lp: 340, hp: 50, gain: 0.55, rough: [15, 0.6] });
    whoosh(t, 0.03, 0.7, [1900, 620, 0.2], hump(0.04, 0.13), 0.5);
    clunk(t, 0.46, 330, 0.08, 0.13);
    t.taps([[0.13, 0.3, 900], [0.29, 0.2, 650], [0.5, 0.12, 420]]);
  } },
  whistle: { cat: 'fire', n: 2, len: 1.05, lv: -25, gap: 0.2, make(t) {
    const f = (s) => 2150 - 1150 * (s / 1.02) ** 1.5, e = (s) => 0.1 + 0.9 * (s / 1) ** 2.2;
    t.tone({ len: 1.03, f, env: e, vib: [17, 16], gain: 0.5 });
    t.tone({ len: 1.03, f: (s) => f(s) * 1.506, env: e, gain: 0.12 });
    t.noise({ len: 1.03, bp: f, bq: 5, env: e, gain: 1.5, rough: [80, 0.6] });
    t.noise({ len: 1.03, color: 'pink', bp: (s) => f(s) * 0.4, bq: 1, env: e, gain: 0.8 });
  } },
  bombs: { cat: 'gun', n: 2, len: 0.62, lv: -24, gap: 0.12, make(t) {
    clunk(t, 0, 520, 0.03, 0.7); clunk(t, 0.07, 460, 0.03, 0.55);
    const f = (s) => 1500 - 1500 * s;
    t.tone({ at: 0.04, len: 0.42, f, env: (s) => (s / 0.42) ** 1.3 * 0.9 + 0.05, vib: [22, 25], gain: 0.34 });
    t.noise({ at: 0.04, len: 0.42, bp: f, bq: 3, env: (s) => (s / 0.42) ** 1.3, gain: 0.8 });
  } },
  gun: { cat: 'gun', n: 3, len: 0.5, lv: -21.5, gap: 0.09, make(t) {
    for (const s of [0, 0.105]) {
      shot(t, s, 1, { snap: 0.9, crack: 0.045, top: 7000, low: 560, body: [195, 80], bd: 0.06, thump: 0.6, tail: 0.12, tl: 1400, drive: 3.2 });
      t.modal({ at: s + 0.002, gain: 0.16, modes: [[470, 0.07, 1], [940, 0.04, 0.5], [1480, 0.025, 0.4]] });
    }
    t.taps(ROOM).drive(1.7);
  } },
  heal: { cat: 'soft', n: 3, len: 0.75, lv: -30, gap: 0.3, make(t) {
    const k = [0, 2, 7][Math.floor(t.r() * 3)];
    for (const [s, m, g] of [[0, 74 + k, 0.7], [0.075, 81 + k, 0.55]]) t.tone({ at: s, f: hz(m), a: 0.02, d: 0.13, vib: [7, 14], fm: [2, [0.8, 0.1, 0.08]], gain: 0.4 * g });
    t.noise({ len: 0.3, env: hump(0.05, 0.07), bp: 3400, bq: 2, gain: 0.2, rough: [120, 1] });
    ratchet(t, 0.02, 3, 1500, 1900, 0.05, 0.045, 0.12);
  } },

  // ---------- shots landing ----------
  hit: { cat: 'tick', n: 6, len: 0.2, lv: -31, gap: 0.07, make(t) {
    if (t.r() < 0.5) { const f = t.rand(1500, 2900); t.modal({ gain: 0.6, bend: 0.06, modes: [[f, 0.03, 1], [f * 1.63, 0.02, 0.7], [f * 2.4, 0.01, 0.5]] }); t.noise({ d: 0.003, hp: 2500, gain: 0.7 }); }
    else { t.noise({ d: 0.016, bp: t.rand(900, 1700), bq: 0.8, gain: 1.2 }); t.tone({ f: [230, 120, 0.01], d: 0.02, gain: 0.5 }); debris(t, 0.01, 0.1, 5, 0.3, 1500, 5000); }
  } },
  thwack: { cat: 'gun', n: 2, len: 0.3, lv: -23, gap: 0.1, make(t) {
    t.noise({ d: 0.008, hp: 1500, gain: 1.6 }); t.tone({ f: [480, 160, 0.012], d: 0.022, drive: 3, gain: 0.4 });
    t.noise({ d: 0.045, bp: [2600, 900, 0.03], bq: 0.8, gain: 2.2 }); debris(t, 0.02, 0.18, 10, 0.5, 1200, 4500, 0.4);
  } },
  hit_rocket: { cat: 'boom', n: 3, len: 0.95, lv: -19, gap: 0.06, make(t) { blast(t, 0, t.rand(0.16, 0.24), 1, { bits: 1.2, metal: 0.4 }); t.drive(1.7).taps(ROOM); } },
  hit_shell: { cat: 'boom', n: 3, len: 0.95, lv: -20, gap: 0.06, make(t) {
    const f = t.rand(290, 350);
    clunk(t, 0, f, 0.12, 0.75); t.modal({ gain: 0.13, modes: [[f * 5.1, 0.12, 1], [f * 7.3, 0.08, 0.7], [f * 9.2, 0.05, 0.6]] });
    blast(t, 0.004, 0.13, 0.75, { bits: 1.4, metal: 0.6 }); t.drive(1.6).taps(ROOM);
  } },
  hit_flak: { cat: 'boom', n: 4, len: 0.5, lv: -26, gap: 0.07, make(t) { blast(t, 0, 0.02, 1, { air: true, bits: 0.8, metal: 0.5 }); t.filter('hp', 190).taps(FIELD); } },
  hit_arty: { cat: 'boom', n: 3, len: 1.7, lv: -14.5, gap: 0.08, make(t) { blast(t, 0, 0.55, 1, { bits: 1.6, metal: 0.05 }); t.drive(1.8).taps(FIELD); } },
  hit_bomb: { cat: 'boom', n: 2, len: 1.9, lv: -13.5, gap: 0.08, make(t) { blast(t, 0, 0.5, 0.85, { bits: 0.6 }); blast(t, 0.115, 0.68, 1, { bits: 1.2, metal: 0.1 }); t.drive(2).taps(FIELD); } },

  // ---------- losses, three sizes ----------
  boom_s: { cat: 'boom', n: 4, len: 0.8, lv: -21, gap: 0.05, make(t) {
    blast(t, 0, 0.06, 0.9, { bits: 0.5 });
    for (let i = 0; i < 3; i++) clunk(t, 0.09 + i * t.rand(0.06, 0.1), t.rand(620, 1300), 0.022, 0.2 - i * 0.04, { thud: 0.8, modes: 4 }); // kit hitting the ground
    t.drive(1.4).taps(ROOM);
  } },
  boom_m: { cat: 'boom', n: 3, len: 1.6, lv: -15.5, gap: 0.05, make(t) {
    blast(t, 0, 0.38, 1, { bits: 1.3, metal: 0.5 }); blast(t, t.rand(0.14, 0.2), 0.16, 0.45, { bits: 0.3 });
    clunk(t, t.rand(0.4, 0.5), t.rand(210, 270), 0.12, 0.2); t.drive(1.9).taps(FIELD);
  } },
  boom_l: { cat: 'boom', n: 2, len: 2.7, lv: -12, gap: 0.1, ch: 2, make(t) {
    blast(t, 0, 0.55, 0.8, { bits: 0.4 }); blast(t, 0.16, 0.95, 1.05, { bits: 1.2, metal: 0.35 }); blast(t, 0.52, 0.3, 0.4, { bits: 0.5 });
    clunk(t, 0.86, 150, 0.24, 0.26); clunk(t, 1.12, 185, 0.18, 0.15); t.drive(2.1).taps(FIELD);
  } },
  spindown: { cat: 'fire', n: 2, len: 0.95, lv: -25, gap: 0.12, make(t) { // aircraft falling out of the sky
    const b = t.rand(0.92, 1.1), f = (s) => b * (920 - 560 * (s / 0.9));
    t.tone({ len: 0.92, shape: 'saw', uni: [-14, 12], f, env: (s) => Math.min(1, s / 0.03) * Math.max(0, 1 - s / 0.92) ** 0.7, bp: (s) => f(s) * 2.2, bq: 1.6, am: (s) => 0.65 + 0.35 * Math.sin(s * (190 - 110 * s)), gain: 0.8 });
    whoosh(t, 0, 0.92, (s) => 1700 - 1000 * s, (s) => Math.min(1, s / 0.1) * Math.max(0, 1 - s / 0.92), 0.5);
  } },

  // ---------- building and fielding ----------
  build: { cat: 'foley', n: 2, len: 1.5, lv: -23.5, gap: 0.2, make(t) {
    clunk(t, 0, 300, 0.05, 0.8);
    t.tone({ at: 0.08, len: 1, shape: 'saw', uni: [-6, 8], f: (s) => 118 + 74 * s, env: (s) => Math.min(1, s / 0.08) * (s < 0.72 ? 1 : Math.exp(-(s - 0.72) / 0.05)), bp: (s) => 700 + 500 * s, bq: 1.2, gain: 0.5 });
    for (const [s, f] of [[0.24, 560], [0.44, 610], [0.64, 660]]) { clunk(t, s, f * t.rand(0.97, 1.03), 0.045, 0.62); t.modal({ at: s, gain: 0.09, modes: [[f * 4.3, 0.09, 1], [f * 6.9, 0.05, 0.7]] }); }
    t.noise({ at: 0.86, len: 0.5, env: hump(0.03, 0.1), hp: 1800, lp: 7000, gain: 0.35 });
    t.taps(ROOM);
  } },
  built: { cat: 'foley', n: 1, len: 1.7, lv: -19.5, gap: 0.1, make(t) {
    clunk(t, 0, 230, 0.09, 1); clunk(t, 0.07, 410, 0.05, 0.6);
    chime(t, 0.13, 62, 0.4, 0.75); chime(t, 0.13, 69, 0.4, 0.5); chime(t, 0.3, 69, 0.55, 0.7); chime(t, 0.3, 74, 0.55, 0.6);
    t.taps(ROOM);
  } },
  deploy_inf: { cat: 'foley', n: 3, len: 0.85, lv: -22, gap: 0.08, make(t) { // boots falling in
    for (const [s, g] of [[0, 0.8], [0.115, 0.7], [0.27, 1]]) for (let i = 0; i < 4; i++) {
      const q = s + t.rand(0, 0.017);
      t.noise({ at: q, d: 0.015, bp: t.rand(700, 1300), bq: 0.7, gain: 1.3 * g }); t.noise({ at: q, d: 0.004, hp: 1800, gain: 0.4 * g }); t.tone({ at: q, f: [190, 95, 0.012], d: 0.022, drive: 2, gain: 0.15 * g });
    }
    debris(t, 0.02, 0.3, 9, 0.13, 2200, 5200, 0.8); clunk(t, 0.27, 900, 0.02, 0.32, { thud: 0 });
    t.taps(ROOM);
  } },
  deploy_veh: { cat: 'foley', n: 2, len: 1.25, lv: -23.5, gap: 0.1, make(t) { // starter, diesel catches, revs
    const b = t.rand(0.94, 1.06), f = (s) => b * (34 + 58 * Math.min(1, s / 0.2) - 30 * Math.min(1, Math.max(0, s - 0.36) / 0.5));
    clunk(t, 0, 340, 0.05, 0.5);
    const e = (s) => Math.min(1, s / 0.05) * (s < 0.4 ? 1 : Math.exp(-(s - 0.4) / 0.2));
    t.tone({ at: 0.05, len: 1.15, shape: 'saw', uni: [-9, 0, 11], f, env: e, lp: (s) => 700 + 2600 * e(s) * (s < 0.4 ? 1 : 0.5), hp: 95, q: 1.1, drive: 2.4, gain: 0.42 });
    t.noise({ at: 0.05, len: 1.15, color: 'pink', env: e, am: (s) => 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(6.283 * f(s) * 0.5 * s)), bp: 900, bq: 0.6, gain: 1.9 });
    t.taps(ROOM);
  } },
  deploy_air: { cat: 'foley', n: 2, len: 1.15, lv: -23.5, gap: 0.1, make(t) { // rotors biting
    const b = t.rand(0.95, 1.06), e = (s) => Math.min(1, s / 0.35) ** 1.3 * (s < 0.5 ? 1 : Math.exp(-(s - 0.5) / 0.17)), rate = (s) => 13 + 17 * Math.min(1, s / 0.5);
    let ph = 0, last = 0;
    const chop = (s) => { ph += (s - last) * rate(s); last = s; return 0.12 + 0.88 * Math.exp(-7 * (ph - Math.floor(ph))); };
    t.noise({ len: 1.15, color: 'pink', env: e, am: chop, bp: (s) => b * (620 + 700 * Math.min(1, s / 0.5)), bq: 0.7, gain: 3.4 });
    t.tone({ len: 1.15, f: (s) => b * (330 + 520 * Math.min(1, s / 0.55) ** 0.8), shape: 'saw', uni: [-7, 7], env: e, bp: 1500, bq: 1.5, gain: 0.55 });
    t.tone({ len: 1.1, f: 104 * b, env: e, am: (s) => 0.4 + 0.6 * Math.sin(s * 95) ** 2, drive: 2.4, gain: 0.2 });
  } },
  deploy_big: { cat: 'boom', n: 1, len: 2, lv: -15.5, gap: 0.2, make(t) { // Colossus: two steps and a horn
    for (const [s, g] of [[0, 0.9], [0.42, 1.1]]) { t.tone({ at: s, f: [112, 42, 0.04], d: 0.13, drive: 3.2, gain: 0.55 * g }); t.noise({ at: s, d: 0.07, lp: [4200, 420, 0.045], hp: 150, gain: 1.6 * g }); clunk(t, s + 0.012, 190, 0.14, 0.8 * g); debris(t, s + 0.04, 0.25, 12, 0.3, 600, 3200, 0.3); }
    brass(t, 0.62, 38, 0.62, 0.75, { bright: 1.5, bite: 0.5 }); brass(t, 0.62, 45, 0.62, 0.45, { bright: 1.3 });
    t.drive(1.5).taps(FIELD);
  } },
  deploy_harv: { cat: 'foley', n: 1, len: 1.2, lv: -25, gap: 0.1, make(t) {
    const e = (s) => Math.min(1, s / 0.06) * (s < 0.55 ? 1 : Math.exp(-(s - 0.55) / 0.14));
    t.tone({ len: 1.1, shape: 'square', pw: 0.3, f: (s) => 52 + 22 * Math.min(1, s / 0.3), env: e, lp: 1800, hp: 90, drive: 1.8, gain: 0.34 });
    t.noise({ at: 0.1, len: 0.6, env: hump(0.05, 0.13), bp: [900, 2300, 0.2], bq: 1.1, gain: 0.95 });
    clunk(t, 0, 380, 0.05, 0.5); clunk(t, 0.56, 300, 0.07, 0.55); t.taps(ROOM);
  } },
  harvest: { cat: 'soft', n: 1, len: 0.7, lv: -31, gap: 0.5, make(t) { ratchet(t, 0, 5, 620, 700, 0.07, 0.07, 0.6); t.noise({ at: 0.1, len: 0.5, env: hump(0.1, 0.1), bp: 1400, bq: 0.8, gain: 0.35 }); } },

  // ---------- keys and silo ----------
  key_ours: { cat: 'key', n: 2, len: 1.9, lv: -15, gap: 0.05, duck: 0.35, make(t) {
    const s = ratchet(t, 0, 6, 820, 1700, 0.052, 0.034, 0.75) + 0.012;
    clunk(t, s, 178, 0.15, 1.15); clunk(t, s + 0.018, 395, 0.08, 0.6); t.noise({ at: s, d: 0.03, lp: 1800, gain: 0.8 });
    chime(t, s + 0.06, 62, 0.4, 0.55, 0.7); chime(t, s + 0.06, 69, 0.4, 0.42, 0.7); chime(t, s + 0.2, 74, 0.6, 0.55, 0.8); chime(t, s + 0.2, 69, 0.6, 0.38, 0.6);
    t.drive(1.3).taps(ROOM);
  } },
  key_theirs: { cat: 'key', n: 2, len: 1.9, lv: -15, gap: 0.05, duck: 0.35, make(t) {
    const s = ratchet(t, 0, 6, 1250, 560, 0.04, 0.058, 0.7) + 0.02;
    clunk(t, s, 122, 0.22, 1.2); clunk(t, s + 0.022, 260, 0.1, 0.5); t.noise({ at: s, d: 0.05, lp: 1000, gain: 0.9 });
    for (const [q, a, b, len] of [[0.07, 53, 57, 0.13], [0.24, 50, 51, 0.42]]) { brass(t, s + q, a, len, 0.55, { bright: 0.9, mute: 0.7, a: 0.018 }); brass(t, s + q, b, len, 0.4, { bright: 0.8, mute: 0.7, a: 0.018 }); }
    t.drive(1.3).taps(ROOM);
  } },
  unjam: { cat: 'key', n: 1, len: 0.9, lv: -23, gap: 0.1, make(t) { ratchet(t, 0, 4, 1400, 900, 0.03, 0.03, 0.6); clunk(t, 0.14, 520, 0.06, 0.7); t.tone({ at: 0.15, f: [310, 620, 0.09], shape: 'tri', len: 0.4, env: hump(0.01, 0.08), vib: [28, 60], gain: 0.22 }); t.taps(ROOM); } },
  // Clock relays. `u` is how close to zero we are; below five a drum and a rising pitch join in.
  ...Object.fromEntries([10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((k) => [`count_${k}`, { cat: 'key', n: 1, len: k > 5 ? 0.45 : 0.85, lv: k > 5 ? -22 + (10 - k) * 0.4 : -17.5 + (5 - k) * 0.9, gap: 0.2, make(t) {
    const near = k <= 5, m = near ? 74 + [0, 1, 3, 5, 6, 8][5 - k] : 69;
    t.noise({ d: 0.002, hp: 2800, gain: 0.7 });
    t.modal({ gain: 0.5, modes: [[1480, 0.02, 1], [2370, 0.014, 0.8], [4120, 0.008, 0.5], [610, 0.028, 0.7]] });
    t.modal({ at: 0.052, gain: 0.26, modes: [[1130, 0.018, 1], [1910, 0.012, 0.7]] });
    t.tone({ at: 0.002, f: hz(m), shape: 'square', a: 0.002, hold: near ? 0.075 : 0.04, d: 0.02, lp: 2600, gain: near ? 0.24 : 0.13 });
    if (near) {
      t.tone({ at: 0.002, f: hz(m + 6), shape: 'square', a: 0.002, hold: 0.075, d: 0.02, lp: 2200, gain: 0.07 + 0.03 * (5 - k) });
      timpani(t, 0, 45, 1 + 0.1 * (5 - k), 0.25); t.noise({ d: 0.03, lp: 3500, hp: 200, gain: 0.8 }); t.tone({ f: [160, 62, 0.03], d: 0.07, drive: 3, gain: 0.32 });
      if (k <= 3) for (let i = 1; i <= 3; i++) snare(t, 0.5 + i * 0.0625, 0.25 + i * 0.12, 0.35);
      t.drive(1.4);
    }
    t.taps(ROOM);
  } }])),
  deadlock: { cat: 'big', n: 1, len: 3.1, sr: 24000, lv: -16.5, gap: 1, duck: 0.4, make(t) {
    for (let i = 0; i < 3; i++) for (const [q, m] of [[0, 57], [0.38, 51]]) {
      const at = i * 0.86 + q;
      t.tone({ at, shape: 'saw', uni: [-11, 0, 10], f: (s) => hz(m) * (1 - 0.06 * Math.exp(-s / 0.02)), len: 0.42, env: (s) => Math.min(1, s / 0.012) * (s < 0.3 ? 1 : Math.exp(-(s - 0.3) / 0.03)), am: (s) => 0.75 + 0.25 * Math.sin(s * 190), lp: 2600, hp: 240, drive: 2.2, gain: 0.5 });
      t.tone({ at, shape: 'square', f: hz(m + 12), len: 0.42, env: (s) => Math.min(1, s / 0.012) * (s < 0.3 ? 1 : Math.exp(-(s - 0.3) / 0.03)), bp: 1450, bq: 2.4, gain: 0.35 });
      if (!q) clunk(t, at, 210, 0.08, 0.5);
    }
    t.taps([[0.061, 0.25, 2200], [0.133, 0.17, 1500], [0.24, 0.1, 900]]);
  } },
  launch: { cat: 'big', n: 1, len: 4.6, lv: -11.5, gap: 1, ch: 2, duck: 0.75, make(t) {
    roar(t, 0, 4.5, 1);
    clunk(t, 0, 120, 0.2, 0.8);
    t.tone({ at: 0.25, len: 3.6, shape: 'saw', uni: [-9, 0, 8], f: (s) => 73.4 * 2 ** (s / 2.6), env: (s) => Math.min(1, s / 1.2) * Math.exp(-Math.max(0, s - 1.6) / 0.7), lp: (s) => 500 + 700 * s, gain: 0.2 });
  } },
  launch_far: { cat: 'big', n: 1, len: 4, sr: 24000, lv: -16, gap: 1, ch: 2, duck: 0.6, make(t) { clunk(t, 0, 95, 0.25, 0.9); roar(t, 0, 3.9, 1); t.filter('lp', 1500, 0.6).taps(FIELD); } },
  // Two-rotor air-raid siren (the rotors sit a minor third apart, like the real ones).
  siren: { cat: 'big', n: 1, len: 3.4, sr: 24000, lv: -17, gap: 1, ch: 2, make(t) {
    const f = (s) => 150 + 330 * (1 - Math.exp(-s / 0.42)) - 150 * Math.max(0, s - 1.9) / 1.4;
    const e = (s) => Math.min(1, s / 0.25) * (s < 2.7 ? 1 : Math.exp(-(s - 2.7) / 0.18));
    for (const [r, g] of [[1, 0.5], [1.2, 0.42]]) {
      t.tone({ len: 3.35, shape: 'square', pw: 0.42, uni: [-3, 3], f: (s) => f(s) * r, env: e, lp: (s) => 700 + f(s) * 3.2, hp: 200, am: (s) => 0.86 + 0.14 * Math.sin(s * 24), gain: g });
    }
    t.noise({ len: 3.3, env: e, bp: (s) => f(s) * 4, bq: 1.5, gain: 0.14 });
    t.taps([[0.085, 0.3, 1800], [0.19, 0.22, 1200], [0.33, 0.14, 800]]);
  } },
  incoming: { cat: 'big', n: 1, len: 1.5, lv: -17, gap: 1, make(t) {
    const f = (s) => 1900 - 1330 * (s / 1.45) ** 1.7, e = (s) => 0.06 + 0.94 * (s / 1.45) ** 2.4;
    t.tone({ len: 1.47, f, shape: 'tri', env: e, vib: [21, 22], gain: 0.42 });
    t.noise({ len: 1.47, bp: f, bq: 3.5, env: e, gain: 1.2 });
    t.noise({ len: 1.47, color: 'brown', env: e, lp: (s) => 200 + 1400 * (s / 1.45) ** 3, gain: 1.3, rough: [34, 0.8] });
  } },
  impact: { cat: 'big', n: 1, len: 5.4, lv: -7.5, gap: 1, ch: 2, duck: 1, make(t) {
    cataclysm(t);
    t.tone({ at: 0.35, len: 3.4, f: 3150, env: (s) => Math.min(1, s / 0.5) * Math.exp(-s / 0.9), gain: 0.03 }); // ears ringing
    for (const s of [1.05, 1.42, 1.9]) clunk(t, s, t.rand(95, 160), 0.3, 0.2);
    t.drive(1.9).taps(FIELD);
  } },
  impact_far: { cat: 'big', n: 1, len: 4.9, sr: 24000, lv: -10, gap: 1, ch: 2, duck: 0.9, make(t) {
    cataclysm(t); t.filter('lp', (s) => 1500 + 7500 * Math.exp(-s / 0.16), 0.6);
    brass(t, 0.12, 38, 1.1, 0.5, { bright: 1.5, rel: 0.25 }); brass(t, 0.12, 45, 1.1, 0.35, { bright: 1.3, rel: 0.25 }); brass(t, 0.12, 50, 1.1, 0.3, { bright: 1.2, rel: 0.25 });
    t.drive(1.6).taps([[0.17, 0.3, 1100], [0.36, 0.2, 700], [0.6, 0.12, 450]]);
  } },
  reload: { cat: 'key', n: 1, len: 1.9, lv: -24, gap: 1, make(t) { // hatch closes, clock re-arms
    t.tone({ len: 0.75, shape: 'saw', uni: [-7, 9], f: (s) => 74 - 18 * s, env: (s) => Math.min(1, s / 0.1) * (s < 0.6 ? 1 : Math.exp(-(s - 0.6) / 0.03)), lp: 850, gain: 0.45 });
    clunk(t, 0.68, 105, 0.2, 1.1); ratchet(t, 0.86, 7, 700, 1250, 0.05, 0.035, 0.45); clunk(t, 1.2, 430, 0.07, 0.55); chime(t, 1.25, 62, 0.22, 0.32, 0.5);
    t.taps(FIELD);
  } },

  // ---------- rewards ----------
  promote: { cat: 'foley', n: 1, len: 1.3, lv: -20.5, gap: 0.12, make(t) {
    snare(t, 0, 0.5, 0.4); snare(t, 0.028, 0.95, 0.5);
    [[0, 62, 0.07], [0.09, 66, 0.07], [0.18, 69, 0.07], [0.27, 74, 0.34]].forEach(([s, m, l]) => { brass(t, s, m, l, 0.6, { bright: 1.5, a: 0.012, rel: 0.05, bite: 0.6 }); brass(t, s, m - 12, l, 0.3, { bright: 1.2, a: 0.012, rel: 0.05 }); });
    chime(t, 0.27, 86, 0.3, 0.22); t.taps(ROOM);
  } },
  promote_theirs: { cat: 'foley', n: 1, len: 0.8, lv: -26, gap: 0.12, make(t) { snare(t, 0, 0.7, 0.5); brass(t, 0, 50, 0.08, 0.5, { mute: 0.8, a: 0.012 }); brass(t, 0.11, 53, 0.2, 0.55, { mute: 0.8, a: 0.012 }); t.taps(ROOM); } },
  crate: { cat: 'foley', n: 1, len: 1.3, lv: -21.5, gap: 0.2, make(t) {
    whoosh(t, 0, 0.42, [1500, 500, 0.2], (s) => (s / 0.4) ** 1.4, 0.4);
    for (const [s, g] of [[0.4, 1], [0.52, 0.4]]) { t.modal({ at: s, gain: 0.5 * g, soft: 0.0006, modes: [[205, 0.05, 0.9], [342, 0.045, 1], [521, 0.03, 0.9], [838, 0.02, 0.6], [1320, 0.01, 0.4]] }); t.noise({ at: s, d: 0.02, lp: 5000, hp: 250, gain: 1.3 * g }); t.tone({ at: s, f: [150, 75, 0.02], d: 0.05, drive: 2.4, gain: 0.35 * g }); }
    chime(t, 0.6, 81, 0.16, 0.24, 0.6); chime(t, 0.7, 81, 0.16, 0.2, 0.6); t.taps(ROOM);
  } },
  pickup: { cat: 'foley', n: 1, len: 1.1, lv: -19.5, gap: 0.1, make(t) { // lid, then the till
    clunk(t, 0, 480, 0.035, 0.7); ratchet(t, 0.05, 3, 1500, 1900, 0.03, 0.03, 0.4);
    [[0.12, 74], [0.18, 78], [0.24, 81], [0.31, 86]].forEach(([s, m], i) => chime(t, s, m, 0.12 + i * 0.05, 0.42 + i * 0.08)); t.taps(ROOM);
  } },
  victory: { cat: 'big', n: 1, len: 6.4, lv: -13, gap: 1, ch: 2, duck: 1, make(t) { // Morse K, then the chord
    const B = { bright: 1.55, bite: 0.6, a: 0.02 };
    [[0, 0.34, [57, 62, 69]], [0.5, 0.11, [57, 62, 69]], [0.75, 0.62, [59, 67, 71]], [1.5, 2.3, [50, 57, 62, 66, 69, 74]]].forEach(([s, l, ch], i) => ch.forEach((m, j) => brass(t, s + t.rand(0, 0.008), m, l, (i === 3 ? 0.36 : 0.5) - j * 0.02, { ...B, rel: i === 3 ? 0.4 : 0.05 })));
    brass(t, 0, 38, 0.36, 0.5); brass(t, 0.75, 43, 0.62, 0.5); brass(t, 1.5, 38, 2.4, 0.5, { rel: 0.4 });
    brass(t, 2.5, 78, 1.3, 0.28, { ...B, a: 0.09, rel: 0.45 });
    for (const [s, m, g] of [[0, 38, 0.8], [0.5, 38, 0.5], [0.75, 43, 0.8], [1.5, 38, 1.2]]) timpani(t, s, m, g);
    for (let i = 0; i < 22; i++) timpani(t, 1.75 + i * 0.075, 38, 0.2 + 0.012 * i, 0.15); timpani(t, 3.5, 38, 1);
    snare(t, 0, 0.9, 0.5); snare(t, 0.5, 0.6, 0.4); for (let i = 0; i < 11; i++) snare(t, 0.78 + i * 0.0625, 0.25 + i * 0.05, 0.3); snare(t, 1.5, 1, 0.7); snare(t, 3.5, 1, 0.5);
    cymbal(t, 1.5, 3.2, 0.5); cymbal(t, 3.5, 2.4, 0.35);
  } },
  defeat: { cat: 'big', n: 1, len: 6.4, sr: 24000, lv: -15.5, gap: 1, ch: 2, duck: 1, make(t) {
    const B = { bright: 0.75, bite: 0.2, a: 0.05, vib: 14 };
    [[0, 0.5, [50, 57, 65]], [0.67, 0.18, [50, 57, 65]], [1, 0.8, [49, 55, 64]], [2, 2.6, [41, 46, 53, 58, 61]]].forEach(([s, l, ch], i) => ch.forEach((m) => brass(t, s + t.rand(0, 0.015), m, l, i === 3 ? 0.42 : 0.48, { ...B, rel: i === 3 ? 0.55 : 0.1 })));
    for (const [s, m, g] of [[0, 38, 0.7], [1, 37, 0.7], [2, 34, 1.1], [3.1, 34, 0.55], [4.3, 34, 0.35]]) timpani(t, s, m, g, 1);
    let s = 0.33, gap = 0.33; while (s < 5) { ratchet(t, s, 1, 1250 - s * 130, 900, 0.1, 0.1, 0.24 * (1 - s / 6)); gap *= 1.17; s += gap; } // the clock runs down
    t.tone({ at: 2, len: 4, shape: 'saw', uni: [-10, 8], f: (q) => 87.3 * (q < 2 ? 1 : 1 - 0.14 * (q - 2)), env: (q) => Math.min(1, q / 0.5) * Math.exp(-Math.max(0, q - 1.4) / 0.9), lp: 420, gain: 0.35 });
  } },

  // ---------- commander abilities: call, then effect ----------
  warn: { cat: 'key', n: 1, len: 0.95, lv: -20, gap: 0.4, make(t) { for (const [s, l] of [[0, 0.1], [0.17, 0.32]]) for (const m of [50, 56, 57]) brass(t, s, m, l, 0.42, { mute: 0.9, bright: 1, a: 0.012 }); timpani(t, 0, 38, 0.5, 0.25); timpani(t, 0.17, 38, 0.6, 0.35); t.taps(ROOM); } },
  lance: { cat: 'key', n: 1, len: 1.75, lv: -20, gap: 0.4, make(t) {
    const e = (s) => (s / 1.6) ** 1.6 * (s > 1.58 ? Math.exp(-(s - 1.58) / 0.02) : 1);
    t.tone({ len: 1.7, shape: 'saw', uni: [-6, 0, 7], f: (s) => 180 * 2 ** (2.6 * (s / 1.6) ** 1.3), env: e, lp: (s) => 700 + 2600 * (s / 1.6) ** 2, am: (s) => 0.7 + 0.3 * Math.sin(s * (30 + 60 * s)), gain: 0.4 });
    t.tone({ len: 1.7, f: (s) => 720 * 2 ** (1.7 * (s / 1.6) ** 1.3), env: e, gain: 0.16 });
    ratchet(t, 0, 2, 1600, 1600, 0.09, 0.09, 0.6); clunk(t, 0, 420, 0.05, 0.6);
  } },
  lance_hit: { cat: 'boom', n: 1, len: 2.6, lv: -12, gap: 0.2, ch: 2, duck: 0.55, make(t) {
    const e = (s) => Math.min(1, s / 0.004) * (s < 0.42 ? 1 : Math.exp(-(s - 0.42) / 0.22));
    t.noise({ len: 2, env: e, hp: 700, lp: (s) => 3200 + 9000 * Math.exp(-s / 0.25), gain: 1.1, rough: [140, 0.8] });
    t.tone({ len: 2, shape: 'saw', uni: [-22, -9, 8, 21], f: (s) => 98 + 900 * Math.exp(-s / 0.05), env: e, lp: 4200, hp: 130, drive: 2.6, gain: 0.5 });
    t.tone({ f: [170, 42, 0.09], d: 0.3, drive: 3.4, gain: 0.55 });
    blast(t, 0.02, 0.5, 0.7, { bits: 0.8, metal: 0 });
    t.noise({ at: 0.5, len: 2, env: hump(0.1, 0.5), hp: 2800, gain: 0.16, rough: [70, 1] }); // glassed earth cooling
    t.drive(1.9).taps(FIELD);
  } },
  repair: { cat: 'key', n: 1, len: 4.2, sr: 24000, lv: -22, gap: 0.4, ch: 2, make(t) {
    [[0, 62], [0.14, 66], [0.28, 69], [0.42, 74]].forEach(([s, m]) => { chime(t, s, m, 0.7, 0.45, 0.5); t.tone({ at: s, len: 3.8 - s, f: hz(m), shape: 'tri', uni: [-5, 5], env: (q) => Math.min(1, q / 0.5) * Math.exp(-Math.max(0, q - 1.6) / 0.7), lp: 1500, vib: [4.4, 7, 0.6], gain: 0.13 }); });
    for (let i = 0; i < 4; i++) { const at = 0.5 + i * 0.82; ratchet(t, at, 5, t.rand(1100, 1500), t.rand(1500, 2100), 0.04, 0.032, 0.32 - i * 0.05); t.noise({ at: at + 0.24, len: 0.4, env: hump(0.02, 0.09), hp: 3200, gain: 0.17 - i * 0.025, rough: [95, 1] }); }
  } },
  pod: { cat: 'key', n: 1, len: 1.45, lv: -19, gap: 0.4, make(t) {
    const f = (s) => 2400 - 1500 * (s / 1.4) ** 1.2, e = (s) => 0.12 + 0.88 * (s / 1.4) ** 2;
    t.noise({ len: 1.42, bp: f, bq: 1.6, env: e, gain: 1.4, rough: [60, 0.6] }); t.tone({ len: 1.42, f: (s) => f(s) * 0.5, shape: 'saw', env: e, lp: 1600, gain: 0.13 });
    t.noise({ len: 1.42, color: 'brown', env: e, lp: (s) => 180 + 700 * s, gain: 1.1, rough: [30, 0.7] });
  } },
  pod_hit: { cat: 'boom', n: 1, len: 1.9, lv: -13.5, gap: 0.2, duck: 0.35, make(t) {
    blast(t, 0, 0.42, 1, { bits: 1.2, metal: 0.2 }); clunk(t, 0.004, 128, 0.3, 0.9);
    t.noise({ at: 0.34, len: 0.7, env: hump(0.02, 0.15), hp: 1700, lp: 8000, gain: 0.35 }); clunk(t, 0.34, 420, 0.05, 0.35); clunk(t, 0.62, 260, 0.1, 0.4);
    t.drive(1.7).taps(FIELD);
  } },
  emp: { cat: 'key', n: 1, len: 0.8, lv: -20, gap: 0.4, make(t) {
    const e = (s) => (s / 0.6) ** 1.4 * (s > 0.6 ? Math.exp(-(s - 0.6) / 0.03) : 1);
    t.tone({ len: 0.75, shape: 'square', pw: 0.3, f: (s) => 90 * 2 ** (3.4 * s), env: e, bp: (s) => 500 + 3600 * s, bq: 2, gain: 0.9 });
    for (let i = 0; i < 16; i++) { const s = 0.6 * t.r() ** 0.6; t.noise({ at: s, d: t.rand(0.002, 0.008), hp: 2600, gain: 0.5 * s + 0.12 }); }
    clunk(t, 0, 600, 0.03, 0.5);
  } },
  emp_hit: { cat: 'boom', n: 1, len: 2.4, lv: -14, gap: 0.2, ch: 2, duck: 0.5, make(t) {
    t.tone({ shape: 'saw', uni: [-30, -8, 13, 29], len: 1.2, f: (s) => 46 + 2600 * Math.exp(-s / 0.07), env: (s) => Math.exp(-s / 0.24), lp: (s) => 700 + 7000 * Math.exp(-s / 0.12), drive: 2.4, gain: 0.7 });
    t.noise({ d: 0.05, hp: 1400, gain: 0.8 }); t.tone({ f: [150, 38, 0.06], d: 0.26, drive: 3, gain: 0.9 });
    for (let i = 0; i < 26; i++) { const s = 0.05 + 1.3 * t.r() ** 1.6; t.noise({ at: s, d: t.rand(0.002, 0.012), bp: t.rand(2000, 6500), bq: 1, gain: 0.7 * (1 - s / 1.6) }); }
    t.tone({ at: 0.25, len: 1.9, shape: 'saw', uni: [-5, 6], f: (s) => 230 * Math.exp(-s / 0.7) + 28, env: hump(0.08, 0.5), lp: (s) => 1400 * Math.exp(-s / 0.6) + 120, gain: 0.42 }); // machines winding down
    t.taps(FIELD);
  } },
  overdrive: { cat: 'key', n: 1, len: 2.3, lv: -18.5, gap: 0.4, ch: 2, duck: 0.3, make(t) {
    const e = (s) => Math.min(1, s / 0.9) ** 1.4 * (s < 1 ? 1 : Math.exp(-(s - 1) / 0.32));
    t.tone({ len: 2.2, shape: 'saw', uni: [-12, 0, 11], f: (s) => 55 * 2 ** (1.55 * Math.min(1, s / 1)), env: e, lp: (s) => 600 + 3400 * e(s), hp: 90, q: 1.3, drive: 3, gain: 0.42 });
    t.tone({ len: 2.2, f: (s) => 420 * 2 ** (1.6 * Math.min(1, s / 1.05)), shape: 'tri', env: e, gain: 0.12 });
    t.noise({ len: 2.2, env: e, bp: (s) => 700 + 2400 * Math.min(1, s), bq: 1, gain: 0.45, rough: [44, 0.6] });
    [0, 0.25, 0.375, 0.5, 0.75, 0.875].forEach((s, i) => { t.tone({ at: s, f: [175, 68, 0.03], d: 0.07, drive: 3, gain: 0.4 + i * 0.04 }); t.noise({ at: s, d: 0.02, lp: 3000, hp: 200, gain: 0.6 }); snare(t, s, 0.35 + i * 0.08, 0.6); });
    for (const m of [38, 45, 50, 57]) brass(t, 1, m, 0.42, 0.55, { bright: 1.7, a: 0.012, bite: 0.8, rel: 0.12 });
    timpani(t, 1, 38, 1); cymbal(t, 1, 1.2, 0.3); t.drive(1.4);
  } },
  lockout: { cat: 'key', n: 1, len: 1.9, lv: -16.5, gap: 0.4, duck: 0.35, make(t) {
    for (let i = 0; i < 9; i++) t.tone({ at: i * 0.036, shape: 'square', f: hz(86 - i * 3 + (i % 2) * 5), a: 0.001, hold: 0.018, d: 0.006, lp: 3200, gain: 0.16 });
    const s = 0.36; clunk(t, s, 108, 0.26, 1.25); clunk(t, s + 0.03, 300, 0.1, 0.7); t.noise({ at: s, d: 0.04, lp: 1500, gain: 0.9 });
    t.tone({ at: s + 0.05, len: 1.1, shape: 'saw', uni: [-13, 12], f: 92, env: (q) => Math.min(1, q / 0.01) * Math.exp(-q / 0.3), am: (q) => 0.6 + 0.4 * Math.sign(Math.sin(q * 75)), lp: 1300, gain: 0.4 });
    t.drive(1.5).taps(ROOM);
  } },

  // ---------- interface: bakelite, relays and enamel ----------
  ui_tap: { cat: 'ui', n: 3, len: 0.13, lv: -26.5, gap: 0.03, make(t) {
    for (const [s, g] of [[0, 1], [0.036, 0.42]]) { t.noise({ at: s, a: 0.0002, d: 0.0016, hp: 1500, gain: 0.7 * g }); t.modal({ at: s, gain: 0.6 * g, modes: [[1720 * t.rand(0.98, 1.02), 0.009, 1], [2940, 0.006, 0.7], [820, 0.012, 0.8]] }); t.tone({ at: s, f: [260, 150, 0.008], d: 0.012, gain: 0.45 * g }); }
  } },
  ui_confirm: { cat: 'ui', n: 1, len: 0.85, lv: -23, gap: 0.05, make(t) { clunk(t, 0, 640, 0.03, 0.75); chime(t, 0.03, 74, 0.13, 0.5, 0.8); chime(t, 0.115, 81, 0.2, 0.6, 0.8); t.taps(ROOM); } },
  ui_deny: { cat: 'ui', n: 1, len: 0.42, lv: -23.5, gap: 0.12, make(t) {
    for (const s of [0, 0.115]) { t.tone({ at: s, shape: 'square', uni: [-12, 12], f: 131, a: 0.003, hold: 0.055, d: 0.012, lp: 2400, hp: 260, gain: 0.55 }); t.tone({ at: s, f: [230, 120, 0.012], d: 0.025, drive: 2, gain: 0.4 }); t.noise({ at: s, d: 0.005, hp: 900, gain: 0.5 }); }
  } },
  ui_alarm: { cat: 'ui', n: 1, len: 0.62, lv: -24, gap: 1, make(t) { // a relay trips and a small bell falls twice: ui_confirm turned over
    clunk(t, 0, 560, 0.022, 0.5, { thud: 0.4 }); [81, 75, 81, 75].forEach((m, i) => chime(t, 0.02 + i * 0.085 + (i > 1 ? 0.03 : 0), m, 0.055, i % 2 ? 0.6 : 0.5, 0.9)); t.taps(ROOM);
  } },
  ui_select: { cat: 'ui', n: 3, len: 0.24, lv: -25, gap: 0.05, make(t) {
    t.noise({ d: 0.0022, hp: 2200, gain: 0.7 }); t.noise({ at: 0.004, len: 0.05, env: hump(0.004, 0.012), bp: 2100, bq: 1.6, gain: 0.7 });
    t.tone({ at: 0.006, f: (s) => (s < 0.03 ? 740 : 988) * 1, a: 0.002, hold: 0.045, d: 0.014, shape: 'tri', gain: 0.42 }); t.modal({ gain: 0.25, modes: [[1360, 0.012, 1], [430, 0.02, 0.9]] });
  } },
  ui_order: { cat: 'ui', n: 3, len: 0.36, lv: -24, gap: 0.05, make(t) {
    t.noise({ len: 0.05, env: hump(0.003, 0.012), bp: 1900, bq: 1.3, gain: 0.8 });
    for (const [s, f, g] of [[0.012, 285, 0.8], [0.095, 392, 1]]) { t.modal({ at: s, soft: 0.0008, bend: 0.2, gain: 0.7 * g, modes: [[f, 0.045, 1], [f * 1.59, 0.028, 0.6], [f * 2.3, 0.014, 0.4]] }); t.noise({ at: s, d: 0.006, lp: 6000, hp: 700, gain: 0.9 * g }); }
    t.taps([[0.019, 0.15, 2500]]);
  } },
  ui_deploy: { cat: 'ui', n: 2, len: 0.55, lv: -20.5, gap: 0.05, make(t) { clunk(t, 0, 900, 0.018, 0.4, { thud: 0.4 }); clunk(t, 0.055, 290, 0.055, 1); t.noise({ at: 0.055, d: 0.018, lp: 2600, gain: 0.7 }); ratchet(t, 0.12, 2, 1700, 1500, 0.03, 0.03, 0.2); t.taps(ROOM); } },
  ui_open: { cat: 'ui', n: 1, len: 0.42, lv: -26.5, gap: 0.05, make(t) { t.noise({ d: 0.002, hp: 1800, gain: 0.5 }); whoosh(t, 0, 0.2, (s) => 480 + 8500 * s, arch(0.19), 0.5, { bq: 1.4 }); clunk(t, 0.145, 760, 0.028, 0.6); } },
  ui_close: { cat: 'ui', n: 1, len: 0.4, lv: -27, gap: 0.05, make(t) { whoosh(t, 0, 0.17, (s) => 2100 - 9500 * s, arch(0.165), 0.45, { bq: 1.4 }); clunk(t, 0.115, 410, 0.035, 0.7); } },
  ui_medal: { cat: 'ui', n: 1, len: 2, lv: -19, gap: 0.08, make(t) {
    t.tone({ f: [175, 62, 0.02], d: 0.07, drive: 3, gain: 0.8 }); clunk(t, 0, 520, 0.05, 0.7);
    chime(t, 0.012, 74, 0.6, 0.6, 1.2); chime(t, 0.012, 81, 0.5, 0.45, 1.1); chime(t, 0.085, 86, 0.6, 0.5, 1.1); t.noise({ at: 0.01, len: 0.7, env: hump(0.01, 0.14), hp: 6000, gain: 0.12 }); t.taps(ROOM);
  } },
  ui_unlock: { cat: 'ui', n: 1, len: 2.4, lv: -18.5, gap: 0.2, make(t) {
    const s = ratchet(t, 0, 7, 760, 1650, 0.05, 0.03, 0.7) + 0.01; clunk(t, s, 190, 0.13, 1.1);
    [[0.09, 62], [0.09, 69], [0.2, 74], [0.31, 78], [0.42, 81]].forEach(([q, m]) => chime(t, s + q, m, 0.55, 0.45)); brass(t, s + 0.09, 50, 0.55, 0.3, { bright: 1.1 }); brass(t, s + 0.09, 57, 0.55, 0.24, { bright: 1.1 }); t.taps(ROOM);
  } },
  ui_tick: { cat: 'ui', n: 2, len: 0.06, lv: -30.5, gap: 0.02, make(t) { t.noise({ a: 0.0002, d: 0.0012, hp: 2500, gain: 0.7 }); t.modal({ gain: 0.5, modes: [[2250, 0.006, 1], [3650, 0.004, 0.7], [1100, 0.008, 0.5]] }); } },
};

// Rocket motor: a wall of noise that opens as thrust builds, with the sharp crackle of a big engine.
function roar(t, at, len, g) {
  const e = (s) => Math.min(1, s / 0.5) ** 1.2 * (s < 1.7 ? 1 : Math.exp(-(s - 1.7) / 0.85));
  t.noise({ at, a: 0.0006, d: 0.12, lp: [7000, 400, 0.08], gain: 1.2 * g });
  t.tone({ at, f: [130, 44, 0.07], d: 0.28, drive: 3.6, gain: 0.7 * g });
  t.noise({ at, len, color: 'brown', env: e, lp: 420, hp: 42, gain: 1.05 * g, rough: [23, 0.8] });
  t.noise({ at, len, color: 'pink', env: e, lp: (s) => 900 + 5200 * e(s), hp: 210, gain: 2.7 * g, rough: [61, 0.95] });
  t.tone({ at, len, shape: 'saw', uni: [-25, 0, 31], f: (s) => 55 + 4 * Math.sin(s * 9), env: e, lp: 900, hp: 90, drive: 2.5, gain: 0.3 * g });
  for (let i = 0, s = 0.2; s < len - 0.4 && i < 170; i++) { t.noise({ at: at + s, a: 0.0003, d: t.rand(0.003, 0.011), hp: 500, lp: 6500, gain: e(s) * t.rand(0.25, 1) ** 2 * 2.1 * g }); s += t.rand(0.004, 0.035); }
}
// The missile landing: crack, pressure drop, a second front, then rubble for a long time.
function cataclysm(t) {
  t.noise({ a: 0.0001, d: 0.006, hp: 1500, gain: 1.2 });
  blast(t, 0, 1.1, 1.2, { bits: 0 });
  t.tone({ f: [180, 27, 0.22], a: 0.001, d: 0.6, drive: 4.5, gain: 0.6 });
  t.tone({ f: [470, 96, 0.13], a: 0.001, d: 0.4, drive: 3.5, gain: 0.8 });
  t.noise({ d: 0.42, lp: [12000, 900, 0.26], hp: 200, gain: 4.4, rough: [75, 0.8] });
  blast(t, 0.19, 1.3, 1, { bits: 1, metal: 0.25 });
  t.noise({ at: 0.1, len: 5.2, color: 'brown', env: (s) => Math.min(1, s / 0.15) * Math.exp(-s / 1.15), lp: 420, hp: 38, gain: 0.95, rough: [13, 0.75] });
  t.noise({ at: 0.2, len: 4.6, color: 'pink', env: (s) => Math.min(1, s / 0.3) * Math.exp(-s / 1.15), lp: (s) => 900 + 4200 * Math.exp(-s / 0.6), hp: 220, gain: 3.4, rough: [29, 0.95] });
  debris(t, 0.45, 2.7, 90, 0.8, 420, 4600, 0.3);
}
