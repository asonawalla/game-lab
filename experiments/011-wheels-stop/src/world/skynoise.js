// Tiling noise baked once on the CPU for clouds and cirrus (pure). Deterministic, so every machine sees the same sky.
import { makeRng } from '../shared/rng.js';
import { sliced } from './sliced.js';

/** Tileable 2D gradient-ish noise on an n x n lattice. Returns fn(x, y) with x,y in [0,1), wrapping; output about -1..1. */
function tileNoise2(n, rng) {
  const g = new Float32Array(n * n * 2);
  for (let i = 0; i < n * n; i++) { const a = rng() * 6.283185307; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); }
  return (x, y) => {
    x *= n; y *= n;
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const x0 = ((xi % n) + n) % n, y0 = ((yi % n) + n) % n, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = (y0 * n + x0) * 2, b = (y0 * n + x1) * 2, c = (y1 * n + x0) * 2, d = (y1 * n + x1) * 2;
    const p = g[a] * fx + g[a + 1] * fy, q = g[b] * (fx - 1) + g[b + 1] * fy, r = g[c] * fx + g[c + 1] * (fy - 1), s = g[d] * (fx - 1) + g[d + 1] * (fy - 1);
    return 1.5 * ((p + (q - p) * u) * (1 - v) + (r + (s - r) * u) * v);
  };
}

/** Tileable 2D Worley: distance to the nearest of one jittered point per cell, 0 at a point, ~1 far away. */
function tileWorley2(n, rng) {
  const pts = new Float32Array(n * n * 2);
  for (let i = 0; i < pts.length; i++) pts[i] = rng();
  return (x, y) => {
    x *= n; y *= n;
    const xi = Math.floor(x), yi = Math.floor(y); let best = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = xi + i, cy = yi + j, k = ((((cy % n) + n) % n) * n + (((cx % n) + n) % n)) * 2;
      const dx = cx + pts[k] - x, dy = cy + pts[k + 1] - y, d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    return Math.min(1, Math.sqrt(best));
  };
}

/** RGBA8 tile: r soft fbm, g billowy (cauliflower) fbm, b fine detail, a streaky fibres along x. Cached for the page; world.js steps through it ahead of time. */
export const noiseTile = sliced(function* () {
  const size = 256, rng = makeRng(0x5ca1ab1e);
  const p = [4, 8, 16, 32, 64].map((n) => tileNoise2(n, rng)), w = [5, 10, 20, 40].map((n) => tileWorley2(n, rng));
  const fib = [3, 7, 15].map((n) => tileNoise2(n, rng));
  const data = new Uint8Array(size * size * 4);
  const put = (v) => (v < 0 ? 0 : v > 1 ? 255 : v * 255 + 0.5) | 0;
  for (let y = 0, o = 0; y < size; y++) { if (y && y % 64 === 0) yield; for (let x = 0; x < size; x++, o += 4) {
    const u = x / size, v = y / size;
    const n0 = p[0](u, v), n1 = p[1](u, v), n2 = p[2](u, v), n3 = p[3](u, v), n4 = p[4](u, v);
    const fbm = n0 * 0.5 + n1 * 0.27 + n2 * 0.14 + n3 * 0.07 + n4 * 0.035;
    const bil = 1 - (w[0](u, v) * 0.52 + w[1](u, v) * 0.27 + w[2](u, v) * 0.14 + w[3](u, v) * 0.07);
    // Fibres: noise sampled with x squeezed so it is long in u; warped a little so strands curl.
    const wv = v + 0.035 * n0 + 0.012 * n1;
    const s = fib[0](u, wv * 5) * 0.5 + fib[1](u, wv * 5) * 0.3 + fib[2](u, wv * 5 + 0.3) * 0.2;
    data[o] = put(0.5 + 0.62 * fbm); data[o + 1] = put((bil - 0.28) * 1.6); data[o + 2] = put(0.5 + 0.5 * (n3 * 0.6 + n4 * 0.6)); data[o + 3] = put(0.5 + 0.75 * s);
  } }
  return { size, data };
});
export const bakeNoiseTile = () => noiseTile.get();

/**
 * Cauliflower cloud puffs with baked six-way lighting: how bright each texel is when lit from +x, -x, +y, -y, behind and in front.
 * At run time a sprite is relit for any sun direction with two texture reads and two dot products, and its thin edges glow
 * when the sun is behind it. Returns two RGBA8 atlases of 2 x 2 variants:
 *   a: r = lit from +x (right), g = from +y (up), b = from behind,  alpha = opacity
 *   b: r = lit from -x (left),  g = from -y (down), b = from the front, alpha = opacity
 *   core: 8 radii per variant (fractions of the tile half-width): a polygon that is fully opaque in that variant. clouds.js writes
 *         these to depth first, so everything hidden behind a cloud is rejected instead of being shaded a dozen times over.
 */
export const puffAtlas = sliced(function* () {
  const S = 160, D = 24, H = S >> 1, A = S * 2, rng = makeRng(0xc10d), noise = bakeNoiseTile();
  const a = new Uint8Array(A * A * 4), b = new Uint8Array(A * A * 4), core = new Float32Array(32).fill(1);
  const den = new Float32Array(S * S * D), warp = new Float32Array(S * S * D), half = new Float32Array(H * H * D), light = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(H * H * D));
  const soft = (tau) => 0.58 * Math.exp(-tau) + 0.42 * Math.exp(-0.2 * tau); // second term: light that has scattered many times
  const rim = new Float32Array(S * S); // nothing may reach the tile border, or sprites show straight edges
  for (let y = 0, o = 0; y < S; y++) for (let x = 0; x < S; x++, o++) { const r = Math.hypot((x + 0.5) * 2 / S - 1, (y + 0.5) * 2 / S - 1), t = Math.min(1, Math.max(0, (r - 0.72) / 0.23)); rim[o] = t * t * 1.6; }
  const SIG = 10.5, dx = 2 / H, dz = 2 / D;
  for (let v = 0; v < 4; v++) {
    yield; den.fill(0);
    const ball = (cx, cy, cz, r) => {
      const x0 = Math.max(0, Math.floor((cx - r + 1) * S / 2)), x1 = Math.min(S - 1, Math.ceil((cx + r + 1) * S / 2)), y0 = Math.max(0, Math.floor((cy - r + 1) * S / 2)), y1 = Math.min(S - 1, Math.ceil((cy + r + 1) * S / 2));
      const z0 = Math.max(0, Math.floor((cz - r + 1) / dz)), z1 = Math.min(D - 1, Math.ceil((cz + r + 1) / dz)), ir = 1 / (r * r);
      for (let z = z0; z <= z1; z++) { const pz = (z + 0.5) * dz - 1 - cz;
        for (let y = y0; y <= y1; y++) { const py = (y + 0.5) * 2 / S - 1 - cy, k = pz * pz + py * py; if (k > r * r) continue; let o = (z * S + y) * S + x0;
          for (let x = x0; x <= x1; x++, o++) { const px = (x + 0.5) * 2 / S - 1 - cx, q = 1 - (k + px * px) * ir; if (q > 0) { const d = Math.min(1, q * 1.5); if (d > den[o]) den[o] = d; } } } }
    };
    // Big lobes, knobs on the lobes, buds on the knobs.
    ball(0, 0, 0, 0.56);
    const dirOn = () => { const z = rng() * 2 - 1, t = rng() * 6.2832, s = Math.sqrt(1 - z * z); return [s * Math.cos(t), s * Math.sin(t), z]; };
    const lobes = [];
    for (let i = 0; i < 13; i++) { const d = dirOn(), r = rng.range(0.22, 0.36), k = rng.range(0.36, 0.52); lobes.push([d[0] * k, d[1] * k, d[2] * k, r]); ball(d[0] * k, d[1] * k, d[2] * k, r); }
    for (let i = 0; i < 95; i++) {
      if (i % 32 === 31) yield;
      const p = lobes[(rng() * lobes.length) | 0], d = dirOn(), r = rng.range(0.07, 0.16), k = p[3] * 0.95;
      const c = [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k], m = Math.hypot(c[0], c[1], c[2]);
      if (m < 0.42 || m + r > 0.94) continue;
      ball(c[0], c[1], c[2], r);
      for (let q = 0; q < 3; q++) { const e = dirOn(), s = r * rng.range(0.35, 0.6), g = r * 0.95; if (Math.hypot(c[0] + e[0] * g, c[1] + e[1] * g, c[2] + e[2] * g) + s < 0.96) ball(c[0] + e[0] * g, c[1] + e[1] * g, c[2] + e[2] * g, s); }
    }
    // Break the spheres up: shove every sample sideways by smooth noise, then fray the thin parts into wisps.
    const N = noise.size, M = N - 1, nd = noise.data;
    for (let z = 0, o = 0; z < D; z++) {
      const sl = z * S * S; if (z % 3 === 0) yield;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++, o++) {
        const i = (((y * 0.8 + z * 5 + v * 61) & M) * N + ((x * 0.8 + z * 9 + v * 97) & M)) * 4, k = (((y * 2.3 + z * 17) & M) * N + ((x * 2.3 + z * 29 + v * 41) & M)) * 4;
        const wx = (nd[i] - 128) * 0.075 + (nd[k] - 128) * 0.035 + (nd[k + 2] - 128) * 0.012, wy = (nd[(i + 45056 + 260) & (N * N * 4 - 4)] - 128) * 0.075 + (nd[(k + 90112 + 508) & (N * N * 4 - 4)] - 128) * 0.035;
        const sx = x + wx, sy = y + wy;
        if (sx < 0 || sy < 0 || sx >= S - 1 || sy >= S - 1) { warp[o] = 0; continue; }
        const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, q = sl + iy * S + ix;
        let d = (den[q] * (1 - fx) + den[q + 1] * fx) * (1 - fy) + (den[q + S] * (1 - fx) + den[q + S + 1] * fx) * fy;
        if (d > 0) { const n = nd[k + 1] / 255, m = nd[i + 1] / 255; d = d * 1.5 - (1 - n) * 0.62 - (1 - m) * 0.42 - rim[y * S + x]; d = d < 0 ? 0 : d > 1 ? 1 : d; }
        warp[o] = d;
      }
    }
    den.set(warp); yield;
    for (let z = 0, o = 0; z < D; z++) for (let y = 0; y < H; y++) for (let x = 0; x < H; x++, o++) { const i = (z * S + y * 2) * S + x * 2; half[o] = 0.25 * (den[i] + den[i + 1] + den[i + S] + den[i + S + 1]); }
    yield;
    // Light reaching each cell along the six axes is a running sum of density.
    const run = (out, start, n, step, len) => { let t = 0; for (let i = 0, o = start; i < n; i++, o += step) { t += half[o] * len * SIG * 0.5; out[o] = soft(t); t += half[o] * len * SIG * 0.5; } };
    for (let z = 0; z < D; z++) for (let i = 0; i < H; i++) {
      const row = (z * H + i) * H, col = z * H * H + i;
      run(light[0], row + H - 1, H, -1, dx); run(light[3], row, H, 1, dx); run(light[1], col + (H - 1) * H, H, -H, dx); run(light[4], col, H, H, dx);
    }
    for (let i = 0; i < H * H; i++) { run(light[5], i + (D - 1) * H * H, D, -H * H, dz); run(light[2], i, D, H * H, dz); } // z+ faces the viewer
    yield;
    // Composite front to back.
    const acc = new Float32Array(S * S * 7), mean = new Float64Array(7), c = new Float32Array(6);
    for (let y = 0; y < S; y++) { if (y && y % 32 === 0) yield; for (let x = 0; x < S; x++) {
      let T = 1; c.fill(0);
      const hx = Math.min(H - 1.001, Math.max(0, x * 0.5 - 0.25)), hy = Math.min(H - 1.001, Math.max(0, y * 0.5 - 0.25)), ix = hx | 0, iy = hy | 0, fx = hx - ix, fy = hy - iy;
      for (let z = D - 1; z >= 0 && T > 0.004; z--) {
        const d = den[(z * S + y) * S + x]; if (d <= 0) continue;
        const e = 1 - Math.exp(-d * dz * SIG), w = T * e, o = (z * H + iy) * H + ix;
        for (let k = 0; k < 6; k++) { const L = light[k]; c[k] += w * ((L[o] * (1 - fx) + L[o + 1] * fx) * (1 - fy) + (L[o + H] * (1 - fx) + L[o + H + 1] * fx) * fy); }
        T *= 1 - e;
      }
      const o = (y * S + x) * 7; for (let k = 0; k < 6; k++) { acc[o + k] = c[k]; mean[k] += c[k]; } acc[o + 6] = 1 - T; mean[6] += 1 - T;
    } }
    yield;
    const ox = (v & 1) * S, oy = (v >> 1) * S;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const s = (y * S + x) * 7, al = acc[s + 6], o = ((y + oy) * A + x + ox) * 4, g = (k) => Math.min(255, 255 * (acc[s + k] + 0.02 * mean[k] / mean[6]) / (al + 0.02) + 0.5) | 0;
      a[o] = g(0); a[o + 1] = g(1); a[o + 2] = g(2); b[o] = g(3); b[o + 1] = g(4);
      // Front light alone is flat; let the crevices keep some shade so a sunlit face still shows its knuckles.
      b[o + 2] = Math.min(255, g(5) * (0.42 + 0.60 * (a[o] + a[o + 1] + b[o] + b[o + 1]) / 510)) | 0;
      a[o + 3] = b[o + 3] = Math.min(255, al * 255 + 0.5) | 0;
    }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      if (acc[(y * S + x) * 7 + 6] >= 0.93) continue; // clouds.js sharpens alpha so that 0.93 already draws as solid
      const px = (x + 0.5) * 2 / S - 1, py = (y + 0.5) * 2 / S - 1, r = Math.hypot(px, py) - 2 / S, t = (Math.atan2(py, px) / 6.283185307 + 1) * 8;
      const k = Math.floor(t); // a hole anywhere in a sector limits both polygon corners that bound it
      const i0 = v * 8 + (k & 7), i1 = v * 8 + ((k + 1) & 7); if (r < core[i0]) core[i0] = Math.max(0, r); if (r < core[i1]) core[i1] = Math.max(0, r);
    }
  }
  return { size: A, a, b, core };
});
export const bakePuffAtlas = () => puffAtlas.get();
