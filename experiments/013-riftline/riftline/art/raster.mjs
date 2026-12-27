// Orthographic miniature renderer used by the asset build. The phone gets
// animated atlases, without having to compile shaders or re-render shadows.
import { createCanvas, ImageData } from '@napi-rs/canvas';
import {
  add,
  sub,
  scale,
  dot,
  cross,
  unit,
  sin,
  cos,
  min,
  max,
  abs,
  pow,
  sqrt,
  clamp,
  random,
  PI,
} from './geometry.mjs';

const sky = [0.4, 0.51, 0.69],
  warm = [0.98, 0.915, 0.84];
const light = unit([-0.57, -0.43, 1]);
const empty = -10000;
const radius = 2.39996323;
const samples = (n, r = 1) =>
  Array.from({ length: n }, (_, i) => {
    const a = i * radius,
      d = r * sqrt((i + 0.33) / n);
    return [cos(a) * d, sin(a) * d];
  });

function raster(width, height, depth, ids, id, [x0, y0, z0], [x1, y1, z1], [x2, y2, z2]) {
  const a = x1 - x0,
    b = y1 - y0,
    c = x2 - x0,
    d = y2 - y0;
  const det = a * d - b * c;
  if (abs(det) < 1e-7) return;
  const left = max(0, Math.ceil(min(x0, x1, x2))),
    right = min(width - 1, Math.floor(max(x0, x1, x2))),
    top = max(0, Math.ceil(min(y0, y1, y2))),
    bottom = min(height - 1, Math.floor(max(y0, y1, y2)));
  const ux = d / det,
    uy = -c / det,
    vx = -b / det,
    vy = a / det,
    dz = z1 - z0,
    ez = z2 - z0;
  for (let y = top; y <= bottom; y++) {
    let j = y * width + left;
    for (
      let x = left, u = (x - x0) * ux + (y - y0) * uy, v = (x - x0) * vx + (y - y0) * vy;
      x <= right;
      x++, u += ux, v += vx, j++
    ) {
      if (u < -0.00001 || v < -0.00001 || u + v > 1.00001) continue;
      const depthValue = z0 + u * dz + v * ez;
      if (depthValue >= depth[j]) {
        depth[j] = depthValue;
        if (ids) ids[j] = id;
      }
    }
  }
}

function boxBlur(a, w, h, r) {
  const b = new Float32Array(a.length),
    weight = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    let total = 0;
    for (let x = -r; x < w; x++) {
      if (x + r < w) total += a[y * w + x + r];
      if (x - r - 1 >= 0) total -= a[y * w + x - r - 1];
      if (x >= 0) b[y * w + x] = total * weight;
    }
  }
  for (let x = 0; x < w; x++) {
    let total = 0;
    for (let y = -r; y < h; y++) {
      if (y + r < h) total += b[(y + r) * w + x];
      if (y - r - 1 >= 0) total -= b[(y - r - 1) * w + x];
      if (y >= 0) a[y * w + x] = total * weight;
    }
  }
}

export function render(mesh, opts = {}) {
  const {
    width = 200,
    height = width,
    unitSize = width / 1.35,
    originX = width / 2,
    originY = height * 0.67,
    elevation = 49,
    ss = 2,
    quality = 1,
    drop = true,
    floor = -0.002,
    aoSize = 0.13,
    grain = 1,
  } = opts;
  const W = width * ss,
    H = height * ss,
    S = unitSize * ss,
    ox = originX * ss - 0.5,
    oy = originY * ss - 0.5;
  const sy = sin((elevation * PI) / 180),
    sz = cos((elevation * PI) / 180),
    eye = [0, sz, sy];
  const halfway = unit(add(eye, light)),
    lx = light[0] / light[2],
    ly = light[1] / light[2];
  const tris = mesh.tris;
  const zbuf = new Float32Array(W * H).fill(empty),
    index = new Int32Array(W * H).fill(-1);
  const info = [];
  const project = ([x, y, z]) => [ox + x * S, oy + (y * sy - z * sz) * S, y * sz + z * sy];
  // A parallel light projection retains world-space depth for soft cast shadows.
  let x0 = 1e6,
    y0 = 1e6,
    x1 = -1e6,
    y1 = -1e6;
  const lightpos = ([x, y, z]) => [x - lx * z, y - ly * z, z];
  for (const tri of tris)
    for (let i = 0; i < 3; i++) {
      const [x, y] = lightpos(tri[i]);
      x0 = min(x0, x);
      x1 = max(x1, x);
      y0 = min(y0, y);
      y1 = max(y1, y);
    }
  x0 -= 0.02;
  y0 -= 0.02;
  const R = min(1.35 * S, 1536 / max(x1 - x0, y1 - y0));
  const U = Math.ceil((x1 - x0 + 0.02) * R),
    V = Math.ceil((y1 - y0 + 0.02) * R);
  const sun = new Float32Array(U * V).fill(empty);
  const lamp = (p) => {
    const [x, y, z] = lightpos(p);
    return [(x - x0) * R, (y - y0) * R, z];
  };
  const ground = (p) => project([p[0], p[1], floor]);
  const contact = drop ? new Float32Array(W * H).fill(empty) : null;
  for (let i = 0; i < tris.length; i++) {
    const [a, b, c, m] = tris[i];
    let n = unit(cross(sub(b, a), sub(c, a)));
    if (dot(n, eye) < 0) n = scale(n, -1);
    const d = dot(n, light),
      hilite = max(0, dot(n, halfway));
    const reflection = pow(1 - max(0, dot(n, eye)), 3);
    const spec = (pow(hilite, 26) * 0.62 + pow(hilite, 5) * 0.21) * (0.25 + m[3] * 1.24);
    const ambient = 0.61 + 0.27 * n[2] + 0.08 * n[1];
    const direct = 0.78 * max(0, d);
    info.push({
      m,
      n,
      nx: n[0],
      ny: n[1] * sy - n[2] * sz,
      nz: dot(n, eye),
      ambient,
      direct,
      spec,
      reflection,
    });
    raster(W, H, zbuf, index, i, project(a), project(b), project(c));
    raster(U, V, sun, null, 0, lamp(a), lamp(b), lamp(c));
    if (drop) {
      const inv = (p) => {
        const t = ground(p);
        t[2] = -p[2];
        return t;
      };
      raster(W, H, contact, null, 0, inv(a), inv(b), inv(c));
    }
  }
  const pixels = new Uint8ClampedArray(W * H * 4),
    shadows = drop ? new Float32Array(W * H) : null;
  const ao = samples(quality > 1 ? 28 : quality ? 14 : 6, S * aoSize);
  const sunSamples = samples(quality > 1 ? 14 : quality ? 8 : 3, max(0.8, R * 0.0075));
  const noise = random(1205);
  const bias = max(0.0018, 1.4 / R);
  for (let i = 0; i < W * H; i++) {
    const px = i % W,
      py = (i / W) | 0,
      x = (px - ox) / S,
      dy = (py - oy) / S;
    const depth = zbuf[i],
      id = index[i];
    if (drop) {
      const ax = Math.round((x - lx * floor - x0) * R),
        ay = Math.round(((dy + sz * floor) / sy - ly * floor - y0) * R);
      if (ax >= 0 && ay >= 0 && ax < U && ay < V && sun[ay * U + ax] >= floor + 0.002) shadows[i] = 0.49;
      if (contact[i] > empty) shadows[i] = max(shadows[i], 0.79 * clamp(1 + contact[i] * 1.65));
    }
    if (id < 0) continue;
    const y = sy * dy + sz * depth,
      z = -sz * dy + sy * depth;
    if (z < floor - 0.0002) continue;
    const { m, n, nx, ny, nz, ambient, direct, spec, reflection } = info[id];
    const lightX = (x - lx * z - x0) * R,
      lightY = (y - ly * z - y0) * R;
    let lit = 0;
    for (let j = 0; j < sunSamples.length; j++) {
      const t = sunSamples[j],
        a = Math.round(lightX + t[0]),
        b = Math.round(lightY + t[1]);
      if (
        a < 0 ||
        b < 0 ||
        a >= U ||
        b >= V ||
        sun[b * U + a] < z + bias * (1 + 0.45 * (abs(t[0]) + abs(t[1])))
      )
        lit++;
    }
    lit /= sunSamples.length;
    let occ = 0,
      edge = 0;
    for (let j = 0; j < ao.length; j++) {
      const p = ao[j],
        u = Math.round(p[0]),
        v = Math.round(p[1]),
        qx = px + u,
        qy = py + v;
      if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
      const z2 = zbuf[qy * W + qx],
        dz = (z2 - depth) * S;
      const sq = u * u + v * v + dz * dz;
      if (sq < 0.001 || sq > aoSize * aoSize * S * S * 5) continue;
      const near = sqrt(sq);
      occ += max(0, (u * nx + v * ny + dz * nz) / near - 0.06) * max(0, 1 - (0.52 * near) / (S * aoSize));
    }
    const occlude =
      clamp(1 - (1.95 * occ) / ao.length, 0.4, 1) * (drop ? 0.78 + 0.22 * clamp((z - floor) / 0.14) : 1);
    if (m[5] && m[3] > 0.15) {
      for (const off of [-1, 1, W, -W]) {
        const j = index[i + off],
          v = info[j];
        if (v && i + off >= 0 && zbuf[i + off] < depth + 0.002 && v !== info[id] && dot(n, v.n) < 0.93)
          edge += 0.09;
      }
    }
    const grit =
      ((noise() - 0.5) * 0.107 + 0.018 * sin(x * 171 + z * 56) * cos(y * 183 + z * 163)) * grain * m[5];
    const matte = occlude * (1 + grit);
    for (let j = 0; j < 3; j++) {
      const base = (ambient * (0.54 + 0.75 * sky[j]) + direct * lit * warm[j]) * 0.82;
      const lightness = spec * lit * warm[j] + reflection * (0.11 + m[3] * 0.36) * sky[j] + edge * warm[j];
      let out = (base * m[j] + lightness * 240) * matte;
      out += pow(clamp(m[4]), 0.8) * m[j] * (1.36 - 0.5 * base);
      pixels[4 * i + j] = out > 221 ? 221 + 35 * (1 - Math.exp(-(out - 221) / 35)) : out;
    }
    pixels[4 * i + 3] = 255;
  }
  if (drop) {
    boxBlur(shadows, W, H, max(1, Math.round(S * 0.009)));
    boxBlur(shadows, W, H, max(1, Math.round(S * 0.013)));
    for (let i = 0; i < W * H; i++) {
      if (pixels[4 * i + 3] || shadows[i] < 0.003) continue;
      pixels[4 * i] = 18;
      pixels[4 * i + 1] = 19;
      pixels[4 * i + 2] = 29;
      pixels[4 * i + 3] = shadows[i] * 255;
    }
  }
  // Resolve premultiplied subpixels to avoid dark edges on bright terrain.
  const dest = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let j = 0; j < ss; j++)
        for (let k = 0; k < ss; k++) {
          const i = 4 * ((y * ss + j) * W + x * ss + k),
            t = pixels[i + 3];
          a += t;
          r += pixels[i] * t;
          g += pixels[i + 1] * t;
          b += pixels[i + 2] * t;
        }
      if (!a) continue;
      const idx = 4 * (y * width + x);
      dest[idx] = r / a;
      dest[idx + 1] = g / a;
      dest[idx + 2] = b / a;
      dest[idx + 3] = a / (ss * ss);
    }
  const canvas = createCanvas(width, height);
  canvas.getContext('2d').putImageData(new ImageData(dest, width, height), 0, 0);
  return canvas;
}
