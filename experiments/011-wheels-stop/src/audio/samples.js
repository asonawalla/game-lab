// Every recorded-sounding thing in the game that is not a voice, drawn in code. name -> fn(sr, rng) returning one or two channels.
// Peaks are normalised here; how loud each is in the mix is decided where it is played (MIX in audio.js, UI_SOUNDS below).
import { TAU, buf, secs, white, pink, lp, hp, bp, biquad, modes, glide, burst, add, drive, normalise, edges, space, loopable } from './dsp.js';

const SR = 44100, SR_LOW = 24000; // the low, noisy ones do not need more
const done = (x, sr, peak = 0.9, a, b) => normalise([edges(x, sr, a, b)], peak);
const doneSpace = (x, sr, rng, o, peak = 0.9) => { const c = space(x, sr, rng, o); edges(c[0], sr); edges(c[1], sr); return normalise(c, peak); };

// --- The vehicle ---------------------------------------------------------------------------------------------------------------------------
const ONE = {
  /** Uplocks let go, doors swing: a clunk under the floor, a second one, and air. */
  gearRelease(sr, rng) {
    const x = buf(sr, 1.25);
    burst(x, sr, rng, { d: 0.05, type: 'lp', f: 1500, g: 0.5 });
    modes(x, sr, 0, [[46, 0.9, 0.34], [83, 0.7, 0.26], [131, 0.45, 0.2], [214, 0.3, 0.16], [342, 0.2, 0.12], [617, 0.1, 0.07]]);
    burst(x, sr, rng, { at: 0.17, d: 0.05, type: 'lp', f: 1100, g: 0.35 });
    modes(x, sr, 0.17, [[52, 0.6, 0.3], [97, 0.5, 0.22], [168, 0.3, 0.16], [405, 0.12, 0.09]]);
    burst(x, sr, rng, { at: 0.2, a: 0.18, d: 0.8, len: 1.0, type: 'bp', f: (t) => 240 + 260 * t, q: 0.9, g: 0.35 });
    return done(x, sr);
  },
  /** Downlocks, left, right, then the nose just under your feet. */
  gearLock(sr, rng) {
    const x = buf(sr, 0.8);
    const clunk = (at, g, k) => {
      burst(x, sr, rng, { at, d: 0.03, type: 'bp', f: 1700 * k, q: 0.6, g: 0.45 * g });
      modes(x, sr, at, [[58 * k, 1, 0.28], [92 * k, 0.8, 0.22], [163 * k, 0.6, 0.17], [411 * k, 0.32, 0.12], [782 * k, 0.2, 0.09], [1243 * k, 0.1, 0.06]], g);
    };
    clunk(0, 0.62, 1); clunk(0.085, 0.7, 1.05); clunk(0.27, 1, 1.22);
    return done(drive(x, 1.3), sr);
  },
  /** Four cold tyres going from nothing to 200 knots: two short barks and a puff. */
  chirp(sr, rng) {
    const L = buf(sr, 0.5), R = buf(sr, 0.5);
    const bark = (out, at, f0, len, g) => {
      const n = secs(sr, len), s = Math.round(at * sr); let p = 0, w = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n; w += (rng() * 2 - 1 - w) * 0.09;
        p += f0 * (1 + 0.28 * Math.sin(Math.PI * Math.min(1, t * 1.6)) - 0.35 * t * t + w * 0.3) / sr;
        const saw = 2 * (p % 1) - 1, e = Math.min(1, t * 22) * Math.pow(1 - t, 1.7);
        out[s + i] += (saw * 0.6 + Math.sin(TAU * p * 2.01) * 0.3 + (rng() * 2 - 1) * 0.35) * e * g;
      }
    };
    bark(L, 0, 870, 0.19, 1); bark(R, 0.012, 930, 0.17, 0.8); bark(R, 0.055, 790, 0.22, 1); bark(L, 0.06, 1010, 0.16, 0.6);
    for (const x of [L, R]) { biquad(x, sr, 'peak', 1500, 0.8, 6); hp(x, sr, 420); lp(x, sr, 5200); burst(x, sr, rng, { at: 0.01, a: 0.02, d: 0.34, type: 'bp', f: 2300, q: 0.6, g: 0.22 }); edges(x, sr); }
    return normalise([L, R], 0.9);
  },
  /** A hundred tonnes arriving. Scaled by sink rate when played. */
  thud(sr, rng) {
    const x = buf(sr, 0.9);
    glide(x, sr, 0, 0.55, (t) => 34 + 46 * Math.exp(-t * 16), (t) => Math.exp(-t * 9) * Math.min(1, t * 160));
    burst(x, sr, rng, { d: 0.13, type: 'lp', f: 520, q: 0.7, g: 1.2 });
    modes(x, sr, 0.01, [[71, 0.4, 0.3], [118, 0.45, 0.26], [187, 0.4, 0.22], [273, 0.28, 0.18], [431, 0.16, 0.12]]);
    burst(x, sr, rng, { at: 0.05, a: 0.03, d: 0.45, type: 'bp', f: 240, q: 0.8, g: 0.7 });
    return done(drive(x, 1.9), sr);
  },
  /** The nose gear is right under the seats: shorter, harder, with the cabin answering. */
  noseThud(sr, rng) {
    const x = buf(sr, 0.7);
    glide(x, sr, 0, 0.3, (t) => 52 + 58 * Math.exp(-t * 26), (t) => Math.exp(-t * 15) * Math.min(1, t * 240));
    burst(x, sr, rng, { d: 0.05, type: 'lp', f: 1300, g: 0.45 });
    modes(x, sr, 0.006, [[104, 0.5, 0.22], [176, 0.35, 0.18], [309, 0.22, 0.14], [548, 0.14, 0.1], [960, 0.07, 0.07]]);
    for (let i = 0; i < 7; i++) modes(x, sr, 0.03 + rng() * 0.16, [[1100 + rng() * 2100, 0.05, 0.05]]);
    return done(drive(x, 1.3), sr);
  },
  tyreBurst(sr, rng) {
    const x = buf(sr, 0.9);
    burst(x, sr, rng, { a: 0.0004, d: 0.09, type: 'lp', f: 5200, g: 1.5 });
    glide(x, sr, 0, 0.35, (t) => 48 + 150 * Math.exp(-t * 30), (t) => 1.1 * Math.exp(-t * 14));
    burst(x, sr, rng, { at: 0.01, d: 0.4, type: 'bp', f: 520, q: 0.6, g: 0.55 });
    for (let i = 0; i < 5; i++) burst(x, sr, rng, { at: 0.12 + i * 0.085 + rng() * 0.02, d: 0.05, type: 'bp', f: 340, q: 0.9, g: 0.5 - i * 0.07 });
    return doneSpace(drive(x, 2.2), sr, rng, { tail: 0.7, wet: 0.35, dark: 1500 });
  },
  /** Chute door and mortar, eighty feet behind you. */
  mortar(sr, rng) {
    const x = buf(sr, 0.7);
    glide(x, sr, 0, 0.3, (t) => 58 + 130 * Math.exp(-t * 20), (t) => Math.exp(-t * 12) * Math.min(1, t * 300));
    burst(x, sr, rng, { d: 0.14, type: 'lp', f: (t) => 1500 - 900 * t, g: 0.9 });
    burst(x, sr, rng, { at: 0.03, a: 0.05, d: 0.5, type: 'bp', f: 900, q: 0.5, g: 0.28 });
    return doneSpace(drive(x, 1.6), sr, rng, { tail: 0.5, wet: 0.3, dark: 1100 });
  },
  /** Forty feet of nylon finding the air. */
  canopy(sr, rng) {
    const x = buf(sr, 1.3);
    burst(x, sr, rng, { a: 0.035, d: 0.42, len: 0.6, type: 'lp', f: (t) => 1500 - 1100 * t, q: 0.8, g: 1.0 });
    glide(x, sr, 0.015, 0.5, (t) => 38 + 34 * Math.exp(-t * 9), (t) => 0.9 * Math.exp(-t * 7) * Math.min(1, t * 60));
    for (let i = 0; i < 9; i++) burst(x, sr, rng, { at: 0.16 + i * 0.09 + rng() * 0.05, a: 0.004, d: 0.07, type: 'bp', f: 500 + rng() * 900, q: 0.8, g: 0.34 * Math.exp(-i * 0.24) });
    return done(drive(x, 1.4), sr);
  },
  chuteAway(sr, rng) {
    const x = buf(sr, 0.9);
    modes(x, sr, 0, [[118, 0.7, 0.16], [287, 0.5, 0.12], [640, 0.3, 0.08], [1380, 0.16, 0.05]]);
    burst(x, sr, rng, { d: 0.03, type: 'bp', f: 2200, q: 0.7, g: 0.4 });
    burst(x, sr, rng, { at: 0.03, a: 0.1, d: 0.6, len: 0.8, type: 'bp', f: (t) => 900 - 640 * t, q: 0.8, g: 0.6 });
    return done(x, sr);
  },
  /** Two shock waves, nose and wing, then the sky folding it over. */
  boom(sr, rng) {
    const x = buf(sr, 1.1);
    const wave = (at, g) => {                         // an N-wave: step up, straight line down, step back up
      const n = secs(sr, 0.085), s = Math.round(at * sr);
      for (let i = 0; i < n; i++) x[s + i] += g * (1 - 2 * i / n);
      burst(x, sr, rng, { at, d: 0.22, type: 'lp', f: 300, g: g * 0.9 });
      glide(x, sr, at, 0.5, (t) => 30 + 30 * Math.exp(-t * 12), (t) => g * 0.8 * Math.exp(-t * 7));
    };
    wave(0, 1); wave(0.42, 0.86);
    lp(x, sr, 1100, 0.6);
    return doneSpace(drive(x, 2.4), sr, rng, { tail: 3.2, wet: 0.9, dark: 420, pre: 0.09 }, 0.95);
  },
  /** The end of a flight that did not reach a stop: every tone runs down together. No bang. */
  crash(sr, rng) {
    const L = buf(sr, 1.9), R = buf(sr, 1.9), n = L.length, base = [58, 87, 116.6, 174.6, 233, 349, 466];
    base.forEach((f, k) => {
      let p = rng(); const d = 1 + (rng() - 0.5) * 0.012, pan = 0.5 + 0.38 * Math.sin(k * 2.1);
      for (let i = 0; i < n; i++) {
        const t = i / sr, fall = Math.pow(Math.max(0, 1 - t / 1.55), 2.1);
        p += f * d * (0.035 + 0.965 * fall) / sr;
        const v = (2 * (p % 1) - 1) * fall * Math.min(1, t * 70) / (1 + k * 0.42);
        L[i] += v * (1 - pan); R[i] += v * pan;
      }
    });
    for (const x of [L, R]) { lp(x, sr, (t) => 90 + 3200 * Math.pow(Math.max(0, 1 - t * 1.2), 2.4), 1.1); }
    const c = buf(sr, 1.9);
    modes(c, sr, 0, [[1900, 0.12, 0.03], [840, 0.16, 0.05], [260, 0.2, 0.07]]); burst(c, sr, rng, { d: 0.012, type: 'hp', f: 2500, g: 0.12 });
    modes(c, sr, 1.42, [[63, 0.5, 0.3], [108, 0.32, 0.22], [190, 0.12, 0.13]]); burst(c, sr, rng, { at: 1.42, d: 0.03, type: 'lp', f: 900, g: 0.15 });
    normalise([L, R], 0.62); add(L, c); add(R, c); edges(L, sr); edges(R, sr);
    return normalise([L, R], 0.9);
  },

  // --- Cooling metal, after the wheels have stopped -------------------------------------------------------------------------------------------
  creak1(sr, rng) { return creak(sr, rng, 176, 0.62, 19); },
  creak2(sr, rng) { return creak(sr, rng, 241, 0.42, 27); },
  tink1(sr) { const x = buf(sr, 0.35); modes(x, sr, 0, [[2310, 0.6, 0.16], [3870, 0.4, 0.1], [5410, 0.2, 0.06]]); modes(x, sr, 0.09, [[2290, 0.3, 0.12], [3790, 0.2, 0.08]]); return done(x, sr); },
  tink2(sr) { const x = buf(sr, 0.3); modes(x, sr, 0, [[1480, 0.7, 0.14], [2630, 0.4, 0.1], [4470, 0.15, 0.05]]); return done(x, sr); },

  // --- Outside ---------------------------------------------------------------------------------------------------------------------------------
  bird1(sr, rng) { return bird(sr, rng, [[0, 0.09, 3900, 4700], [0.13, 0.08, 4100, 4900], [0.25, 0.16, 4600, 3500]]); },
  bird2(sr, rng) { return bird(sr, rng, [[0, 0.22, 2900, 3300], [0.27, 0.34, 3500, 2750]]); },
  bird3(sr, rng) { const n = []; for (let i = 0; i < 9; i++) n.push([i * 0.062, 0.04, 4300 + 260 * Math.sin(i), 5000]); return bird(sr, rng, n); },
  bird4(sr, rng) { return bird(sr, rng, [[0, 0.12, 2300, 2950], [0.15, 0.3, 2950, 2100], [0.62, 0.12, 2300, 2950], [0.77, 0.3, 2950, 2100]]); }, // plover, and it means it

  // --- Radio and warnings -------------------------------------------------------------------------------------------------------------------------
  radioOpen(sr, rng) { return key(sr, rng, 2525, true); },
  radioClose(sr, rng) { return key(sr, rng, 2475, false); },
  /** Caution and warning: 375 Hz and 1000 Hz taking turns two and a half times a second. */
  masterAlarm(sr) {
    const x = buf(sr, 1.2); let p = 0;
    for (let i = 0; i < x.length; i++) {
      const t = i / sr, c = t * 5, hi = Math.floor(c) & 1, e = Math.min(1, (c % 1) * 40, (1 - (c % 1)) * 40);
      p += (hi ? 1000 : 375) / sr; x[i] = (Math.sin(TAU * p) + 0.28 * Math.sin(TAU * 3 * p) + 0.12 * Math.sin(TAU * 5 * p)) * e * (hi ? 0.62 : 1);
    }
    return done(lp(x, sr, 3600), sr, 0.8, 0.004, 0.02);
  },
  alert(sr) { const x = buf(sr, 0.42); glide(x, sr, 0, 0.42, () => 512, (t) => Math.min(1, t * 90, (0.42 - t) * 60)); glide(x, sr, 0, 0.42, () => 1024, (t) => 0.22 * Math.min(1, t * 90, (0.42 - t) * 60)); return done(x, sr, 0.8); },
  handle(sr, rng) { const x = buf(sr, 0.22); burst(x, sr, rng, { d: 0.012, type: 'bp', f: 2600, q: 0.7, g: 0.7 }); modes(x, sr, 0, [[640, 0.4, 0.04], [1730, 0.3, 0.03]]); burst(x, sr, rng, { at: 0.075, d: 0.02, type: 'bp', f: 1500, q: 0.7, g: 0.9 }); modes(x, sr, 0.075, [[310, 0.6, 0.06], [980, 0.4, 0.04]]); return done(x, sr); },

  // --- Buttons --------------------------------------------------------------------------------------------------------------------------------
  tap(sr, rng) { const x = buf(sr, 0.05); burst(x, sr, rng, { d: 0.018, type: 'bp', f: 1900, q: 0.7 }); modes(x, sr, 0, [[520, 0.25, 0.02]]); return done(x, sr); },
  press(sr, rng) { const x = buf(sr, 0.12); burst(x, sr, rng, { d: 0.014, type: 'bp', f: 2900, q: 0.6, g: 0.8 }); modes(x, sr, 0, [[290, 0.5, 0.05], [760, 0.25, 0.03]]); burst(x, sr, rng, { at: 0.048, d: 0.012, type: 'bp', f: 3600, q: 0.7, g: 0.35 }); return done(x, sr); },
  back(sr, rng) { const x = buf(sr, 0.24); burst(x, sr, rng, { a: 0.03, d: 0.16, len: 0.22, type: 'bp', f: (t) => 4200 - 2900 * t, q: 0.7, g: 1 }); modes(x, sr, 0.1, [[190, 0.35, 0.05]]); burst(x, sr, rng, { at: 0.1, d: 0.02, type: 'bp', f: 900, q: 0.7, g: 0.6 }); return done(x, sr); },
  tick(sr, rng) { const x = buf(sr, 0.09); burst(x, sr, rng, { a: 0.004, d: 0.035, type: 'bp', f: 3300, q: 1, g: 0.6 }); burst(x, sr, rng, { at: 0.036, a: 0.003, d: 0.04, type: 'bp', f: 4300, q: 1, g: 1 }); return done(x, sr); },
  no(sr, rng) { const x = buf(sr, 0.26); for (const at of [0, 0.105]) { modes(x, sr, at, [[172, 0.8, 0.07], [289, 0.4, 0.05]]); burst(x, sr, rng, { at, d: 0.02, type: 'lp', f: 900, g: 0.4 }); } return done(x, sr); },
  toggle(sr, rng) { const x = buf(sr, 0.08); burst(x, sr, rng, { d: 0.008, type: 'bp', f: 3100, q: 0.8, g: 0.9 }); modes(x, sr, 0, [[1210, 0.35, 0.02], [470, 0.35, 0.035]]); return done(x, sr); },
};

function creak(sr, rng, f, len, rate) {               // stick-slip: a slowing train of small knocks through a resonant panel
  const x = buf(sr, len + 0.25); let t = 0;
  while (t < len) { const e = Math.sin(Math.PI * t / len); modes(x, sr, t, [[f * (1 + 0.1 * t), 0.5 * e, 0.07], [f * 2.71, 0.4 * e, 0.05], [f * 5.2, 0.2 * e, 0.03]]); t += (1 / rate) * (0.8 + 0.9 * t / len + rng() * 0.3); }
  return done(x, sr);
}
function bird(sr, rng, notes) {
  const x = buf(sr, 1.3);
  for (const [at, len, f0, f1] of notes) {
    glide(x, sr, at, len, (t) => f0 + (f1 - f0) * t / len + 60 * Math.sin(TAU * 38 * t), (t) => Math.sin(Math.PI * Math.min(1, t / len)) * 0.8);
    glide(x, sr, at, len, (t) => 2 * (f0 + (f1 - f0) * t / len), (t) => Math.sin(Math.PI * Math.min(1, t / len)) * 0.09);
  }
  return doneSpace(x, sr, rng, { tail: 1.3, wet: 0.8, dark: 3400, pre: 0.05, dry: 0.7 });
}
function key(sr, rng, hz, open) {                     // press-to-talk: contact, a wash of static, and the tone the ground stations listen for
  const len = open ? 0.21 : 0.24, x = buf(sr, len), n = white(buf(sr, len), rng);
  biquad(n, sr, 'bp', 1700, 0.6); const f = secs(sr, open ? 0.05 : 0.11);
  for (let i = 0; i < n.length; i++) x[i] += n[i] * (open ? Math.min(1, i / 60) * 0.55 : i < n.length - f ? 0.35 : 0.9 * Math.pow((n.length - i) / f, 0.7));
  burst(x, sr, rng, { d: 0.006, type: 'bp', f: 1400, q: 0.7, g: 1.1 });
  const a = open ? 0.03 : 0.0, b = open ? 0.19 : 0.15;
  glide(x, sr, a, b - a, () => hz, (t) => 0.26 * Math.min(1, t * 220, (b - a - t) * 220));
  return done(x, sr, 0.8, 0.001, 0.012);
}

// --- Loops. Played at a rate that follows speed where noted --------------------------------------------------------------------------------------
const LOOP = {
  pinkA(sr, rng) { const f = 0.4; return normalise([0, 1].map(() => loopable(pink(buf(sr, 7.3 + f), rng), sr, f)), 0.95); },
  whiteA(sr, rng) { return [0, 1].map(() => white(buf(sr, 3.1), rng, 0.9)); },
  hiss(sr, rng) { const x = white(buf(sr, 1.7), rng); biquad(x, sr, 'bp', 1500, 0.6); return normalise([x], 0.9); },
  /** Tiles, panels, a loose checklist: random small knocks in a stiff box. */
  rattle(sr, rng) {
    const n = secs(sr, 3.4), chs = [new Float32Array(n), new Float32Array(n)];
    for (let i = 0; i < 230; i++) {
      const c = chs[rng() < 0.5 ? 0 : 1], at = rng() * 3.3, f = 280 * Math.pow(9, rng()), g = 0.2 + rng() * rng();
      modes(c, sr, at, [[f, g, 0.035 + rng() * 0.03], [f * 1.83, g * 0.5, 0.02]]);
      if (rng() < 0.3) burst(c, sr, rng, { at, d: 0.012, type: 'bp', f: f * 1.4, q: 0.8, g: g * 0.6 });
    }
    return normalise(chs, 0.9);
  },
  /** Grit and clay under a tyre. rate ~ speed. */
  grit(sr, rng) {
    const n = secs(sr, 2.7), chs = [new Float32Array(n), new Float32Array(n)];
    for (const x of chs) {
      for (let i = 0; i < 5200; i++) { const g = rng() ** 5; x[Math.floor(rng() * (n - 2))] += (rng() < 0.5 ? -1 : 1) * (0.12 + g * 2.2); }
      biquad(x, sr, 'peak', 700, 0.6, 10); lp(x, sr, 3600); hp(x, sr, 120);
    }
    return normalise(chs, 0.95);
  },
  /** Slab joints: nose wheel, then mains. rate 1 = 30 m/s, 6 m slabs. */
  slabs(sr, rng) {
    const per = 6 / 30, count = 14, n = secs(sr, per * count), x = new Float32Array(n), tmp = buf(sr, 0.16);
    for (let k = 0; k < count; k++) {
      const g = 0.6 + rng() * 0.4;
      for (const [off, a] of [[0, 0.55], [0.093, 1]]) {
        tmp.fill(0); glide(tmp, sr, 0, 0.11, (t) => 52 + 50 * Math.exp(-t * 55), (t) => Math.exp(-t * 42) * Math.min(1, t * 700)); burst(tmp, sr, rng, { d: 0.03, type: 'lp', f: 480, g: 0.4 }); edges(tmp, sr);
        const at = Math.round((k * per + off) * sr); for (let i = 0; i < tmp.length; i++) x[(at + i) % n] += tmp[i] * a * g;
      }
    }
    return normalise([x], 0.9);
  },
  /** What is left of a tyre, once per turn of the wheel. rate 1 = 30 m/s. */
  flap(sr, rng) {
    const per = (Math.PI * 1.13) / 30, count = 9, n = secs(sr, per * count), x = new Float32Array(n), tmp = buf(sr, 0.09);
    for (let k = 0; k < count; k++) { tmp.fill(0); burst(tmp, sr, rng, { d: 0.05, type: 'bp', f: 260 + rng() * 120, q: 0.8, g: 1 }); burst(tmp, sr, rng, { at: 0.006, d: 0.02, type: 'bp', f: 1600, q: 0.7, g: 0.35 }); edges(tmp, sr); const at = Math.round(k * per * sr), g = 0.75 + rng() * 0.25; for (let i = 0; i < tmp.length; i++) x[(at + i) % n] += tmp[i] * g; }
    return normalise([x], 0.9);
  },
  /** Canopy flutter. rate ~ airspeed. */
  chute(sr, rng) {
    const n = secs(sr, 2.6), chs = [new Float32Array(n), new Float32Array(n)];
    for (let i = 0; i < 34; i++) {
      const at = i * 2.6 / 34 + rng() * 0.03, g = 0.4 + 0.6 * rng(), f = 170 + rng() * 420, tmp = buf(sr, 0.2);
      burst(tmp, sr, rng, { a: 0.006, d: 0.11, type: 'bp', f, q: 0.7, g: 1 }); burst(tmp, sr, rng, { a: 0.002, d: 0.03, type: 'bp', f: 1900, q: 0.6, g: 0.4 }); edges(tmp, sr);
      const s = Math.round(at * sr), p = rng(); for (let k = 0; k < tmp.length; k++) { const j = (s + k) % n; chs[0][j] += tmp[k] * g * (1 - p * 0.7); chs[1][j] += tmp[k] * g * (0.3 + p * 0.7); }
    }
    return normalise(chs, 0.9);
  },
  /** Night: a few crickets near, many far. */
  crickets(sr, rng) {
    const n = secs(sr, 6), chs = [new Float32Array(n), new Float32Array(n)];
    const singer = (f, rate, trill, g, pan, ph) => {
      const per = Math.round(sr / rate), pulse = Math.round(sr / trill), w = TAU * f / sr;
      for (let s = Math.round(ph * per); s < n; s += per) for (let k = 0; k < 3; k++) for (let i = 0; i < pulse * 0.62; i++) { const j = (s + k * pulse + i) % n, v = Math.sin(w * i) * Math.sin(Math.PI * i / (pulse * 0.62)) * g; chs[0][j] += v * (1 - pan); chs[1][j] += v * pan; }
    };
    singer(4310, 2, 31, 0.5, 0.25, 0.1); singer(4590, 2.5, 34, 0.34, 0.8, 0.4); singer(4120, 1.5, 28, 0.22, 0.5, 0.7); singer(4840, 3, 37, 0.13, 0.62, 0.3); singer(5050, 3.5, 40, 0.09, 0.12, 0.9); // rates divide six seconds evenly, so the loop closes
    return normalise(chs, 0.8);
  },
};

// --- Instruments: one note each, repitched by playback rate ---------------------------------------------------------------------------------------------
const TONE = {
  /** A felt-damped electric piano, D4. */
  keys(sr, rng) {
    const len = 4.2, L = buf(sr, len), R = buf(sr, len), f = 293.66;
    for (let i = 0; i < L.length; i++) {
      const t = i / sr, idx = 1.5 * Math.exp(-t * 5) + 0.28 * Math.exp(-t * 1.1), e = Math.min(1, t * 130) * (0.75 * Math.exp(-t * 1.5) + 0.25 * Math.exp(-t * 0.8));
      const bell = 0.13 * Math.exp(-t * 7) * Math.sin(TAU * f * 7.01 * t), m = Math.sin(TAU * f * 1.0 * t), a = Math.sin(TAU * f * t + idx * m) + bell, trem = 0.12 * Math.sin(TAU * 1.7 * t);
      L[i] = a * e * (1 + trem); R[i] = (Math.sin(TAU * f * 1.0002 * t + idx * m) + bell) * e * (1 - trem);
    }
    lp(L, sr, 2600); lp(R, sr, 2600); edges(L, sr, 0.002, 0.6); edges(R, sr, 0.002, 0.6);
    return normalise([L, R], 0.8);
  },
  /** Slow strings from somewhere else in the building, D3. */
  pad(sr, rng) {
    const len = 13, L = buf(sr, len), R = buf(sr, len), f = 146.83, n = L.length;
    for (let h = 1; h <= 6; h++) for (let v = 0; v < 3; v++) {
      if (h > 4 && v === 1) continue;
      const w = TAU * f * h * (1 + (v - 1) * 0.0021 + (rng() - 0.5) * 0.0008) / sr, c = 2 * Math.cos(w), g = 0.32 / Math.pow(h, 1.45), pan = v / 2, ph = rng() * TAU;
      let y1 = Math.sin(ph), y2 = Math.sin(ph - w); const gl = g * (1 - 0.8 * pan), gr = g * (0.2 + 0.8 * pan);
      for (let i = 0; i < n; i++) { const y = c * y1 - y2; L[i] += y1 * gl; R[i] += y1 * gr; y2 = y1; y1 = y; }
    }
    for (let i = 0; i < n; i++) { const t = i / n, e = Math.min(1, t / 0.33), d = Math.min(1, (1 - t) / 0.45), g = Math.sin(e * Math.PI / 2) ** 2 * Math.sin(d * Math.PI / 2) ** 2; L[i] *= g; R[i] *= g; }
    return normalise([L, R], 0.8);
  },
};

const RATE = { pinkA: 32000, hiss: 16000, rattle: 32000, pad: SR_LOW, keys: SR_LOW, slabs: SR_LOW, chute: SR_LOW, thud: SR_LOW, boom: SR_LOW, canopy: SR_LOW, flap: SR_LOW, bird1: SR_LOW, bird2: SR_LOW, bird3: SR_LOW, bird4: SR_LOW, crickets: SR_LOW, crash: SR_LOW, mortar: SR_LOW, gearRelease: SR_LOW, tyreBurst: 32000 };
export const SAMPLE_NAMES = [...Object.keys(ONE), ...Object.keys(LOOP), ...Object.keys(TONE)];
/** -> { sr, channels: [Float32Array, ...] } */
export function renderSample(name, rng) {
  const fn = ONE[name] || LOOP[name] || TONE[name]; if (!fn) return null;
  const sr = RATE[name] || SR; return { sr, channels: fn(sr, rng) };
}
