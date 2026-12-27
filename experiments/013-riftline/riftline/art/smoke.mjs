// Soft particle materials. Trace through a turbulent volume into an atlas,
// keeping the light direction shared by the launch trail and ground dust.
import { createCanvas, ImageData } from '@napi-rs/canvas';
import { random, sqrt, cos, sin, min, max, clamp, lerp } from './geometry.mjs';
import fs from 'node:fs';
const w = 144,
  rng = random(64611);
const mat = new Float32Array(64 * 64 * 64);
for (let i = 0; i < mat.length; i++) mat[i] = rng();
const f = (t) => t * t * (3 - 2 * t);
function noise(x, y, z) {
  const i = x | 0,
    j = y | 0,
    k = z | 0,
    a = f(x - i),
    b = f(y - j),
    c = f(z - k);
  const x0 = i & 63,
    x1 = (i + 1) & 63,
    y0 = (j & 63) * 64,
    y1 = ((j + 1) & 63) * 64,
    z0 = (k & 63) * 4096,
    z1 = ((k + 1) & 63) * 4096;
  const u = y0 + z0,
    v = y1 + z0,
    r = y0 + z1,
    s = y1 + z1;
  return lerp(
    lerp(lerp(mat[u + x0], mat[u + x1], a), lerp(mat[v + x0], mat[v + x1], a), b),
    lerp(lerp(mat[r + x0], mat[r + x1], a), lerp(mat[s + x0], mat[s + x1], a), b),
    c,
  );
}
function mass(x, y, z) {
  const r =
    noise(x, y, z) * 0.55 +
    noise(2.25 * y, 2.25 * z, 2.25 * x) * 0.26 +
    noise(4.81 * z, 4.81 * x, 4.81 * y) * 0.137 +
    noise(10 * x, 10 * y, 10 * z) * 0.068;
  return r;
}
function ramp(p, t, j) {
  const k = clamp(t) * (p.length - 1),
    n = min(k | 0, p.length - 2);
  return lerp(p[n][j], p[n + 1][j], k - n);
}
const colors = [
  [
    [66, 36, 27],
    [168, 38, 8],
    [255, 93, 5],
    [255, 181, 29],
    [255, 246, 147],
    [255, 255, 240],
  ],
  [
    [32, 23, 26],
    [54, 41, 40],
    [92, 80, 76],
    [142, 136, 139],
    [182, 184, 191],
  ],
  [
    [136, 70, 41],
    [168, 100, 66],
    [206, 150, 95],
    [235, 198, 138],
    [252, 226, 180],
  ],
  [
    [111, 117, 129],
    [148, 151, 153],
    [201, 199, 186],
    [245, 235, 213],
    [255, 253, 241],
  ],
];
function render(column, row) {
  const offset = 14 + rng() * 32;
  const data = new Uint8ClampedArray(w * w * 4);
  const field = new Float32Array(w * w),
    a = new Float32Array(w * w),
    burn = new Float32Array(w * w);
  const lumps = Array.from({ length: 10 }, (_, i) => {
    const angle = i * 2.3999 + 0.5 * column;
    return [cos(angle) * 0.38, sin(angle) * 0.38, (rng() - 0.5) * 0.43, 0.28 + rng() * 0.155];
  });
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const X = (x * 2) / w - 1,
        Y = (y * 2) / w - 1;
      const xy = X * X + Y * Y;
      if (xy > 0.995) continue;
      let coverage = 0,
        value = 0,
        fire = 0;
      for (let k = 0; k < 30; k++) {
        const Z = 0.98 - k / 15;
        const r2 = Z * Z + xy;
        if (r2 > 0.99) continue;
        let edge = 0.606 - sqrt(r2);
        for (let j = 0; j < lumps.length; j++) {
          const l = lumps[j];
          edge = max(edge, l[3] - sqrt((X - l[0]) ** 2 + (Y - l[1]) ** 2 + (Z - l[2]) ** 2));
        }
        const q = mass(offset + X * 3.55, 17.65 + Y * 3.55, 12.7 + Z * 4.15);
        const density = clamp((edge + (q - 0.51) * 0.944) * 5) * clamp((1 - r2) * 4.6);
        if (!density) continue;
        const alpha = (1 - coverage) * density * (row === 0 ? 0.69 : 0.46);
        value += Z * alpha;
        fire +=
          ((1 - xy) * 0.595 +
            0.36 * (q - 0.49) +
            0.56 * (mass(offset + 8 * X, 46 + 8 * Y, 39 + 6 * Z) - 0.5)) *
          alpha;
        coverage += alpha;
        if (coverage > 0.991) break;
      }
      field[i] = value;
      a[i] = coverage;
      burn[i] = fire;
    }
  for (let y = 1; y < w - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const slope = field[i + 1] - field[i - 1] + field[i + w] - field[i - w];
      const ao = field[i + w + 1] - field[i - w - 1];
      const ambient = clamp((1 - (y * 0.66 + x * 0.34) / w) * 0.63 + 0.15 + slope * 0.94 + ao * 0.32);
      for (let j = 0; j < 3; j++) {
        const value = row === 0 ? burn[i] * 1.12 + 0.22 * (ambient - 0.5) : ambient;
        data[i * 4 + j] = ramp(colors[row], value, j);
      }
      data[i * 4 + 3] = 255 * a[i];
    }
  return new ImageData(data, w, w);
}
const c = createCanvas(4 * w, 4 * w),
  g = c.getContext('2d');
for (let j = 0; j < 4; j++)
  for (let i = 0; i < 4; i++) {
    g.putImageData(render(i, j), i * w, j * w);
  }
fs.writeFileSync('assets/smoke.webp', c.toBuffer('image/webp', 89));
