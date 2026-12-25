// Deterministic noise used by the terrain height function (sim) and by the texture bakers. Pure: only + - * floor and
// integer hashing, so every browser and node produce identical ground.
import { makeRng } from '../shared/rng.js';

const PERM = new Uint8Array(512);
const GX = new Float64Array(256), GY = new Float64Array(256);
{
  const rng = makeRng(20110721); // the last wheels stop
  for (let i = 0; i < 256; i++) PERM[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rng() * (i + 1)), t = PERM[i]; PERM[i] = PERM[j]; PERM[j] = t; }
  for (let i = 0; i < 256; i++) PERM[i + 256] = PERM[i];
  for (let i = 0; i < 256; i++) { // unit gradients without trig: rejection-sampled directions
    let x, y, l;
    do { x = rng() * 2 - 1; y = rng() * 2 - 1; l = x * x + y * y; } while (l > 1 || l < 0.05);
    l = Math.sqrt(l); GX[i] = x / l; GY[i] = y / l;
  }
}

/** Gradient noise, about -1..1 (rms ~0.35). */
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi, X = xi & 255, Y = yi & 255;
  const a = PERM[X] + Y, b = PERM[X + 1] + Y; // PERM is 512 long, a and b <= 510
  const g00 = PERM[a & 511], g01 = PERM[(a + 1) & 511], g10 = PERM[b & 511], g11 = PERM[(b + 1) & 511];
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const n00 = GX[g00] * fx + GY[g00] * fy, n10 = GX[g10] * (fx - 1) + GY[g10] * fy;
  const n01 = GX[g01] * fx + GY[g01] * (fy - 1), n11 = GX[g11] * (fx - 1) + GY[g11] * (fy - 1);
  const p = n00 + u * (n10 - n00), q = n01 + u * (n11 - n01);
  return (p + v * (q - p)) * 1.5;
}

/** Ridged multifractal, 0..1, sharp crests: mountains and canyons. */
export function ridged(x, y, octaves) {
  let s = 0, a = 0.5, w = 1;
  for (let i = 0; i < octaves; i++) {
    let n = noise2(x, y); n = 1 - (n < 0 ? -n : n); n *= n;
    s += a * n * w; w = n; a *= 0.5;
    const t = x * 1.6 + y * 1.2; y = y * 1.6 - x * 1.2 + 17.3; x = t + 31.7;
  }
  return s * 1.05;
}

// ---- tiling fields for textures -------------------------------------------------------------------------------------

/** Tileable gradient noise fractal, size x size, normalised to mean 0.5 and the given contrast. */
export function tileFbm(...a) { const job = tileFbmSteps(...a); let r; do r = job.next(); while (!r.done); return r.value; }
/** The same with a breath after every other octave. */
export function* tileFbmSteps(size, cells, octaves, seed, gain = 0.5, ridge = false) {
  const out = new Float32Array(size * size);
  let amp = 1, off = seed * 37;
  for (let o = 0; o < octaves; o++) {
    const c = cells << o, step = c / size, m = c - 1;
    for (let j = 0, k = 0; j < size; j++) {
      const y = j * step, yi = Math.floor(y), fy = y - yi, v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const y0 = (yi & m) + off, y1 = ((yi + 1) & m) + off;
      for (let i = 0; i < size; i++, k++) {
        const x = i * step, xi = Math.floor(x), fx = x - xi, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
        const h0 = PERM[(xi & m) & 255], h1 = PERM[((xi + 1) & m) & 255];
        const a = PERM[(h0 + y0) & 511], b = PERM[(h1 + y0) & 511], d = PERM[(h0 + y1) & 511], e = PERM[(h1 + y1) & 511];
        const p = GX[a] * fx + GY[a] * fy, q = GX[b] * (fx - 1) + GY[b] * fy;
        const r = GX[d] * fx + GY[d] * (fy - 1), s = GX[e] * (fx - 1) + GY[e] * (fy - 1);
        const n0 = p + u * (q - p), n1 = r + u * (s - r);
        let n = n0 + v * (n1 - n0);
        if (ridge) n = 0.35 - Math.abs(n) * 1.4;
        out[k] += amp * n;
      }
    }
    amp *= gain; off += 71; if (o & 1) yield;
  }
  return normalise(out, 0.5, 0.22);
}

/** Rescale to a given mean and standard deviation, clamped 0..1, so distant mips converge to a known value. */
export function normalise(f, mean, sd) {
  let m = 0, v = 0;
  for (let i = 0; i < f.length; i++) m += f[i];
  m /= f.length;
  for (let i = 0; i < f.length; i++) { const d = f[i] - m; v += d * d; }
  const k = sd / Math.sqrt(v / f.length || 1);
  for (let i = 0; i < f.length; i++) { const x = mean + (f[i] - m) * k; f[i] = x < 0 ? 0 : x > 1 ? 1 : x; }
  return f;
}

/** Tileable cellular noise. Returns { f1, f2, id } in units of cell size. */
export function tileWorley(size, cells, seed, jitter = 0.9) {
  const rng = makeRng(seed), n = cells * cells, px = new Float32Array(n), py = new Float32Array(n), pid = new Float32Array(n);
  for (let i = 0; i < n; i++) { px[i] = 0.5 + (rng() - 0.5) * jitter; py[i] = 0.5 + (rng() - 0.5) * jitter; pid[i] = rng(); }
  const f1 = new Float32Array(size * size), f2 = new Float32Array(size * size), id = new Float32Array(size * size), s = cells / size;
  for (let j = 0, k = 0; j < size; j++) {
    const y = j * s, cy = Math.floor(y);
    for (let i = 0; i < size; i++, k++) {
      const x = i * s, cx = Math.floor(x);
      let a = 9, b = 9, best = 0;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
        const q = ((cy + v + cells) % cells) * cells + (cx + u + cells) % cells;
        const dx = cx + u + px[q] - x, dy = cy + v + py[q] - y, d = dx * dx + dy * dy;
        if (d < a) { b = a; a = d; best = pid[q]; } else if (d < b) b = d;
      }
      f1[k] = Math.sqrt(a); f2[k] = Math.sqrt(b); id[k] = best;
    }
  }
  return { f1, f2, id };
}

// ---- cheap fractal: one 512 x 512 tile of tileFbm read bilinearly, ten times faster than evaluating it ---------------------
const SN = 512, SM = SN - 1;
let SOFT = null;
/** Makes the tile ahead of time, in slices; soft() does it on the spot otherwise. */
export function* softSteps() {
  if (SOFT !== null) return;
  const t = yield* tileFbmSteps(SN, 4, 6, 5, 0.55); for (let i = 0; i < t.length; i++) t[i] = t[i] * 4.4 - 2.2;
  SOFT = t;
}
/** Soft fractal noise in sigma units (mean 0, sd 1). Largest features span about 128 units, the pattern repeats every 512. */
export function soft(x, y) {
  if (SOFT === null) for (const job = softSteps(); !job.next().done;);
  const xf = Math.floor(x), yf = Math.floor(y), fx = x - xf, fy = y - yf, i = xf & SM, j = (yf & SM) << 9, i1 = (i + 1) & SM, j1 = ((yf + 1) & SM) << 9;
  const a = SOFT[j | i], c = SOFT[j1 | i], p = a + (SOFT[j | i1] - a) * fx;
  return p + (c + (SOFT[j1 | i1] - c) * fx - p) * fy;
}
