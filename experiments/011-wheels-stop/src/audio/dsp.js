// Small offline synthesis kit: everything here fills Float32Arrays, nothing touches WebAudio. The one-shot sounds and loops in
// samples.js are drawn once with it and then only played back, which keeps the live audio graph small.
// Runs in node too, so sounds can be inspected without a browser.

export const TAU = Math.PI * 2;
export const secs = (sr, s) => Math.max(1, Math.round(sr * s));
export const buf = (sr, s) => new Float32Array(secs(sr, s));

export function white(out, rng, gain = 1) { for (let i = 0; i < out.length; i++) out[i] += (rng() * 2 - 1) * gain; return out; }

/** Pink-ish noise (Paul Kellet's economy filter): equal energy per octave, the natural starting point for wind. */
export function pink(out, rng, gain = 1) {
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < out.length; i++) {
    const w = rng() * 2 - 1;
    a = 0.99765 * a + w * 0.0990460; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913;
    out[i] += (a + b + c + w * 0.1848) * 0.21 * gain;
  }
  return out;
}

/** RBJ biquad in place. f may be a number or fn(t 0..1) for a sweep (coefficients are refreshed every 32 samples). */
export function biquad(x, sr, type, f, q = 0.707, gainDb = 0) {
  const moving = typeof f === 'function', n = x.length;
  let b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const set = (hz) => {
    const w = TAU * Math.min(sr * 0.48, Math.max(8, hz)) / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = Math.pow(10, gainDb / 40);
    let B0, B1, B2, A0, A1, A2;
    if (type === 'lp') { B0 = (1 - c) / 2; B1 = 1 - c; B2 = B0; A0 = 1 + al; A1 = -2 * c; A2 = 1 - al; }
    else if (type === 'hp') { B0 = (1 + c) / 2; B1 = -(1 + c); B2 = B0; A0 = 1 + al; A1 = -2 * c; A2 = 1 - al; }
    else if (type === 'bp') { B0 = al; B1 = 0; B2 = -al; A0 = 1 + al; A1 = -2 * c; A2 = 1 - al; }
    else { B0 = 1 + al * A; B1 = -2 * c; B2 = 1 - al * A; A0 = 1 + al / A; A1 = -2 * c; A2 = 1 - al / A; } // peak
    b0 = B0 / A0; b1 = B1 / A0; b2 = B2 / A0; a1 = A1 / A0; a2 = A2 / A0;
  };
  set(moving ? f(0) : f);
  for (let i = 0; i < n; i++) {
    if (moving && (i & 31) === 0) set(f(i / n));
    const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y;
  }
  return x;
}
export const lp = (x, sr, f, q) => biquad(x, sr, 'lp', f, q);
export const hp = (x, sr, f, q) => biquad(x, sr, 'hp', f, q);
export const bp = (x, sr, f, q) => biquad(x, sr, 'bp', f, q);

/** Attack-decay envelope in place: a linear rise, then an exponential fall that is 60 dB down after `d` seconds. */
function env(x, sr, a, d, at = 0) {
  const s = Math.round(at * sr), n = Math.max(1, Math.round(a * sr)), k = Math.exp(-6.9 / (d * sr));
  let g = 1;
  for (let i = 0; i < x.length; i++) {
    const j = i - s;
    if (j < 0) { x[i] = 0; continue; }
    if (j < n) { x[i] *= j / n; continue; }
    x[i] *= g; g *= k;
  }
  return x;
}

/** Struck solid: a sum of decaying partials. modes = [[hz, gain, seconds to -60 dB], ...] */
export function modes(out, sr, at, list, gain = 1) {
  const s = Math.round(at * sr);
  for (const [f, g, d] of list) {
    const w = TAU * f / sr, k = Math.exp(-6.9 / (d * sr)), c = 2 * Math.cos(w) * k, r = k * k, n = Math.min(out.length - s, Math.round(d * sr * 1.15));
    let y1 = 0, y2 = -Math.sin(w) * g * gain; // recursive decaying sine: two multiplies a sample
    y2 /= k;
    for (let i = 0; i < n; i++) { const y = c * y1 - r * y2; out[s + i] += y1; y2 = y1; y1 = y; }
  }
  return out;
}

/** Sine with a gliding pitch. f = fn(seconds) -> hz, g = fn(seconds) -> gain. */
export function glide(out, sr, at, len, f, g) {
  const s = Math.round(at * sr), n = Math.min(out.length - s, Math.round(len * sr));
  const tail = Math.min(n, Math.round(0.02 * sr));   // whatever the envelope says, never end on a step
  let p = 0;
  for (let i = 0; i < n; i++) { const t = i / sr; p += f(t) / sr; out[s + i] += Math.sin(TAU * p) * g(t) * Math.min(1, (n - i) / tail); }
  return out;
}

/** Filtered noise burst added at `at` seconds. */
export function burst(out, sr, rng, { at = 0, a = 0.001, d = 0.1, len = d * 1.3, type = 'bp', f = 1000, q = 0.8, g = 1 }) {
  const x = white(buf(sr, len), rng); biquad(x, sr, type, f, q); env(x, sr, a, d);
  return add(out, x, Math.round(at * sr), g);
}

export function add(out, x, at = 0, g = 1) { const n = Math.min(x.length, out.length - at); for (let i = 0; i < n; i++) out[at + i] += x[i] * g; return out; }
function scale(x, g) { for (let i = 0; i < x.length; i++) x[i] *= g; return x; }
export function drive(x, k) { const n = Math.tanh(k); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(k * x[i]) / n; return x; }
function peakOf(chs) { let p = 0; for (const x of chs) for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > p) p = v; } return p; }
export function normalise(chs, peak = 0.9) { const g = peak / (peakOf(chs) || 1); for (const x of chs) scale(x, g); return chs; }
/** No sample may start or end with a step. */
export function edges(x, sr, a = 0.0015, b = 0.01) {
  const n = Math.min(x.length >> 1, Math.round(a * sr)), m = Math.min(x.length >> 1, Math.round(b * sr));
  for (let i = 0; i < n; i++) x[i] *= i / n;
  for (let i = 0; i < m; i++) x[x.length - 1 - i] *= i / m;
  return x;
}

/** A short diffuse tail baked into a sound (outdoors: long and dark). Returns a new, longer stereo pair. */
export function space(x, sr, rng, { tail = 1.2, wet = 0.25, dark = 1800, pre = 0.02, dry = 1 } = {}) {
  const n = x.length + secs(sr, tail + pre), L = new Float32Array(n), R = new Float32Array(n), k = 34;
  // Sparse random taps with a falling envelope: cheap, and dense enough once it has been through the low-pass.
  const wetL = new Float32Array(n), wetR = new Float32Array(n), taps = Math.round(k * tail * 6);
  for (let i = 0; i < taps; i++) {
    const t = pre + tail * Math.pow(i / taps, 1.25), g = Math.exp(-5.2 * t / tail) * (rng() < 0.5 ? -1 : 1) / Math.sqrt(taps) * 3;
    add(i & 1 ? wetL : wetR, x, Math.round((t + rng() * 0.02) * sr), g);
  }
  lp(wetL, sr, dark, 0.6); lp(wetR, sr, dark * 0.93, 0.6);
  add(L, x, 0, dry); add(R, x, 0, dry); add(L, wetL, 0, wet); add(R, wetR, 0, wet);
  return [L, R];
}

/** Make a noise-like buffer loop without a seam by folding its tail over its head. */
export function loopable(x, sr, fold = 0.25) {
  const m = secs(sr, fold), n = x.length - m, y = x.slice(0, n);
  for (let i = 0; i < m; i++) { const t = i / m; y[i] = x[i] * Math.sqrt(t) + x[n + i] * Math.sqrt(1 - t); }
  return y;
}
