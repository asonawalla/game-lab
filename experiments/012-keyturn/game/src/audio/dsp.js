// Offline synthesis toolkit. Every sound in the game is drawn once into Float32Arrays with these
// layers, so playback costs one buffer source per voice and rendering needs no AudioContext.
export const SR = 44100;
const TAU = Math.PI * 2, BLOCK = 16;

export const rng = (seed) => () => {
  let t = (seed = (seed + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const db = (d) => 10 ** (d / 20);
export const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// A parameter is a number, a function of seconds, or [from, to, tau] for an exponential glide.
const curve = (p) => (typeof p === 'function' ? p : Array.isArray(p) ? (t) => p[1] + (p[0] - p[1]) * Math.exp(-t / p[2]) : () => p);

// State-variable filter with a cutoff that can move. mode: 0 low, 1 band (unity at centre), 2 high.
const svf = (mode, cutoff, q, sr) => {
  const f = curve(cutoff), k = 1 / q, top = sr * 0.45;
  let s1 = 0, s2 = 0, a1 = 0, a2 = 0, a3 = 0;
  return (x, i) => {
    if (i % BLOCK === 0) {
      const g = Math.tan((Math.PI * Math.min(top, Math.max(12, f(i / sr)))) / sr);
      a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2;
    }
    const v3 = x - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    return mode === 0 ? v2 : mode === 1 ? k * v1 : x - k * v1 - v2;
  };
};
// Band-limited step correction for saw and pulse waves.
const blep = (p, d) => { if (p < d) { p /= d; return p + p - p * p - 1; } if (p > 1 - d) { p = (p - 1) / d; return p * p + p + p + 1; } return 0; };

// Calls on a Tape queue work; run() does it, so a long sound can be drawn across several time slices.
export class Tape {
  // Structure (timing, tuning) follows `seed`; noise also follows `ch`, which makes stereo pairs wide but in step.
  constructor(sec, { seed = 1, ch = 0, sr = SR } = {}) {
    this.sr = sr; this.n = Math.ceil(sec * sr); this.x = new Float32Array(this.n); this.ops = []; this.at = 0; this.ch = ch;
    this.r = rng(seed * 7919 + 13); this.s = (seed * 104729 + ch * 1299709 + 7) | 0;
  }
  rand(a, b) { return a + (b - a) * this.r(); }
  white() { this.s = (Math.imul(this.s, 1664525) + 1013904223) | 0; return this.s / 2147483648; }

  do(fn) { this.ops.push(fn); return this; }
  // Works until `until` (performance.now time); true once everything queued is drawn.
  run(until = Infinity) { while (this.at < this.ops.length) { this.ops[this.at++](); if (performance.now() > until) break; } return this.at >= this.ops.length; }

  // Common path: source -> hp -> lp -> bp -> drive -> envelope -> mix.
  // Envelope: `a` attack, `hold`, `d` decay time constant; or env(t) for anything else over `len`.
  layer(src, o) { return this.do(() => this._layer(src, o)); }
  _layer(src, o) {
    const { at = 0, gain = 1, a = 0.0008, hold = 0, d = 0.05, env, drive = 0, q = 0.707 } = o, sr = this.sr;
    const start = Math.max(0, Math.round(at * sr));
    const n = Math.min(this.n - start, Math.ceil((o.len ?? a + hold + d * 7) * sr));
    if (n <= 0) return;
    const F = [];
    if (o.hp) F.push(svf(2, o.hp, 0.707, sr));
    if (o.lp) F.push(svf(0, o.lp, q, sr));
    if (o.bp) F.push(svf(1, o.bp, o.bq ?? 1.2, sr));
    const nf = F.length, x = this.x, na = Math.max(1, a * sr), nh = na + hold * sr, k = Math.exp(-1 / (d * sr));
    const fade = Math.min(n, Math.ceil(0.004 * sr)), norm = drive ? 1 / Math.tanh(drive) : 1;
    let e = 1, ev = 0, step = 0;
    for (let i = 0; i < n; i++) {
      let v = src(i);
      for (let j = 0; j < nf; j++) v = F[j](v, i);
      let g;
      if (env) { if (i % BLOCK === 0) { const t = i / sr; if (!i) ev = env(0); step = (env(t + BLOCK / sr) - ev) / BLOCK; } g = ev; ev += step; }
      else if (i < na) { g = Math.sin((i / na) * 1.5708); g *= g; } else if (i < nh) g = 1; else g = e *= k;
      if (drive) v = Math.tanh(v * g * drive) * norm; else v *= g;
      if (n - i < fade) v *= (n - i) / fade;
      x[start + i] += v * gain;
    }
  }
  noise(o = {}) {
    const c = o.color, am = o.am && curve(o.am), sr = this.sr;
    let b0 = 0, b1 = 0, b2 = 0, br = 0, rough = 0, tgt = 0, m = 1;
    const wob = o.rough ? Math.max(1, Math.round(sr / o.rough[0])) : 0, depth = o.rough?.[1] || 0;
    return this.layer((i) => {
      let w = this.white();
      if (c === 'pink') { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; w = (b0 + b1 + b2 + w * 0.1848) * 0.32; }
      else if (c === 'brown') { br = (br + 0.05 * w) / 1.02; w = br * 4; }
      if (wob) { if (i % wob === 0) tgt = 1 - depth * Math.abs(this.white()) * 1.6; rough += (tgt - rough) * (6 / wob); w *= rough; }
      if (am) { if (i % BLOCK === 0) m = am(i / sr); w *= m; }
      return w;
    }, o);
  }
  // shape: sine | tri | saw | square. fm: [ratio, index]. vib: [rate, cents, onset]. `uni` lists detuned copies in
  // cents; the least detuned one leads, so the pitch stays steady while the rest move around it.
  tone(o = {}) {
    const f = curve(o.f), sr = this.sr, sh = o.shape || 'sine', uni = o.uni || [0], ns = uni.length, w = o.pw ?? 0.5;
    const lead = uni.reduce((b, c, i) => (Math.abs(c) < Math.abs(uni[b]) ? i : b), 0), lv = uni.map((_, i) => (i === lead ? 1 : 0.5));
    const ph = uni.map((_, i) => o.phase ?? (ns > 1 ? (this.r() + (this.ch && i !== lead ? 0.37 : 0)) % 1 : 0)), det = uni.map((c) => 2 ** ((this.ch ? -c : c) / 1200)), g = 1 / Math.hypot(...lv);
    const fm = o.fm, idx = fm && curve(fm[1]), vib = o.vib, am = o.am && curve(o.am);
    let mp = 0, inc = 0, I = 0, m = 1;
    return this.layer((i) => {
      if (i % BLOCK === 0) {
        const t = i / sr; inc = f(t) / sr;
        if (vib) inc *= 2 ** ((vib[1] / 1200) * Math.sin(TAU * vib[0] * t) * Math.min(1, t / (vib[2] || 0.01)));
        if (fm) I = idx(t); if (am) m = am(t);
      }
      let pm = 0;
      if (fm) { mp += inc * fm[0]; pm = (I * Math.sin(TAU * mp)) / TAU; }
      let s = 0;
      for (let j = 0; j < ns; j++) {
        const dt = inc * det[j], w1 = lv[j]; let p = ph[j]; p += dt; p -= Math.floor(p); ph[j] = p;
        if (sh === 'sine') s += w1 * Math.sin(TAU * (p + pm));
        else if (sh === 'tri') { const z = p + 0.25; s += w1 * (1 - 4 * Math.abs(z - Math.floor(z) - 0.5)); }
        else if (sh === 'saw') s += w1 * (2 * p - 1 - blep(p, dt));
        else { const p2 = p + 1 - w - Math.floor(p + 1 - w); s += w1 * ((p < w ? 1 : -1) + blep(p, dt) - blep(p2, dt)); }
      }
      return s * g * m;
    }, o);
  }
  // Struck resonances: modes are [hz, decay tau, level]. `soft` rounds the strike.
  modal(o) { return this.do(() => this._modal(o)); }
  _modal({ at = 0, modes, gain = 1, soft = 0.0004, bend = 0 }) {
    const sr = this.sr, x = this.x, start = Math.max(0, Math.round(at * sr));
    for (const [f, d, g] of modes) {
      if (f > sr * 0.45) continue;
      const n = Math.min(this.n - start, Math.ceil(d * 7 * sr)), k = Math.exp(-1 / (d * sr)), ns = soft * sr;
      let c = Math.cos((TAU * f) / sr), s = Math.sin((TAU * f) / sr), re = 1, im = 0;
      for (let i = 0; i < n; i++) {
        if (bend && i % 64 === 0) { const w = (TAU * f * (1 + bend * Math.exp(-i / (0.03 * sr)))) / sr; c = Math.cos(w); s = Math.sin(w); }
        const t = (re * c - im * s) * k; im = (re * s + im * c) * k; re = t;
        x[start + i] += im * g * gain * (i < ns ? i / ns : 1);
      }
    }
  }
  // Soft saturation of the whole mix, relative to its own peak: 1 glues, 2 is hot, 3 is a wreck.
  drive(k) {
    return this.do(() => {
      const x = this.x; let p = 1e-6;
      for (let i = 0; i < this.n; i++) p = Math.max(p, Math.abs(x[i]));
      for (let i = 0; i < this.n; i++) x[i] = Math.tanh((x[i] / p) * k);
    });
  }
  filter(mode, f, q = 0.707) { return this.do(() => { const s = svf({ lp: 0, bp: 1, hp: 2 }[mode], f, q, this.sr), x = this.x; for (let i = 0; i < this.n; i++) x[i] = s(x[i], i); }); }
  // Discrete reflections: [seconds, level, lowpass hz].
  taps(list) {
    return this.do(() => {
      const dry = this.x.slice(), x = this.x;
      for (const [t, g, lp] of list) { const s = svf(0, lp, 0.6, this.sr), o = Math.round(t * this.sr); for (let i = o; i < this.n; i++) x[i] += s(dry[i - o], i - o) * g; }
    });
  }
}

// How loud a short sound is heard: high-shelf and low-cut weighting, then the loudest `ms` window, in dB.
// The low cut sits at 150 Hz because a phone speaker gives back little below that.
export function loudness(chans, sr, { ms = 125, cut = 150 } = {}) {
  const w = Math.max(1, Math.round((ms / 1000) * sr)), n = chans[0].length, sum = new Float64Array(n + 1);
  for (const x of chans) {
    const lo = svf(2, cut, 0.707, sr), hi = svf(2, 1700, 0.707, sr);
    for (let i = 0; i < n; i++) { const v = lo(x[i], i), y = v + 0.55 * hi(v, i); sum[i + 1] += (y * y) / chans.length; }
  }
  let best = 0, acc = 0;
  for (let i = 1; i <= n; i++) { acc += sum[i]; if (i > w) acc -= sum[i - w]; if (acc > best) best = acc; }
  return 10 * Math.log10(best / w + 1e-12);
}

// Remove DC, set the loudness, round off any peak above the ceiling, then trim the inaudible end and
// close both ends at zero.
export function finish(chans, sr, lv, ceil = 0.94) {
  const n = chans[0].length, R = 1 - 110 / sr;
  for (const x of chans) { let px = 0, py = 0; for (let i = 0; i < n; i++) { const v = x[i]; py = v - px + R * py; px = v; x[i] = py; } }
  const g = db(lv - loudness(chans, sr)), knee = ceil * 0.72, room = ceil - knee;
  let end = 0;
  for (const x of chans) for (let i = 0; i < n; i++) {
    const v = x[i] * g, m = Math.abs(v);
    x[i] = m <= knee ? v : Math.sign(v) * (knee + room * Math.tanh((m - knee) / room));
    if (m > 0.0007 && i > end) end = i;
  }
  const tail = Math.round(0.015 * sr), len = Math.min(n, end + tail);
  return chans.map((full) => {
    const x = full.slice(0, len);
    for (let i = 0; i < Math.min(tail, len); i++) x[len - 1 - i] *= i / tail;
    for (let i = 0; i < 8; i++) x[i] *= i / 8;
    return x;
  });
}

// Stereo impulse response: a few early slaps and a tail that darkens as it dies.
export function impulse(sr, { len, decay, pre = 0.004, early = [], bright = 6000, dark = 900, seed = 5 }) {
  return [0, 1].map((ch) => {
    const t = new Tape(len, { seed, ch, sr });
    t.noise({ at: pre, len: len - pre, env: (s) => Math.exp(-s / decay) * Math.min(1, s / 0.012), lp: (s) => dark + (bright - dark) * Math.exp(-s / (decay * 0.8)), hp: 140, gain: 0.35 });
    t.run();
    for (const [s, g] of early) t.x[Math.min(t.n - 1, Math.round((s * (ch ? 1.09 : 1)) * sr))] += g * (ch ? -1 : 1);
    let e = 0; for (const v of t.x) e += v * v;
    return t.x.map((v) => v / Math.sqrt(e));
  });
}
