// Geometry kit for the terrain: seeded randomness, linear-space colour maths and a triangle
// collector with the few low-poly solids the arenas are made of. Everything ends up in one
// vertex-coloured buffer, so a whole landscape costs one or two draw calls.
import * as THREE from '../../vendor/three.module.min.js';

export function seeded(seed) {
  let s = seed >>> 0 || 1;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (a, b) => a + (b - a) * f();
  f.pick = (l) => l[Math.floor(f() * l.length)];
  return f;
}
export const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const cellHash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y, s = 1) {
  const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = cellHash(xi, yi, s), b = cellHash(xi + 1, yi, s), c = cellHash(xi, yi + 1, s), d = cellHash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, y, s = 1) => noise(x, y, s) * 0.55 + noise(x * 2.1, y * 2.1, s + 7) * 0.3 + noise(x * 4.3, y * 4.3, s + 13) * 0.15;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;

const tmpC = new THREE.Color();
export const rgb = (hex) => { tmpC.set(hex); return [tmpC.r, tmpC.g, tmpC.b]; };
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

const PHI = (1 + Math.sqrt(5)) / 2;
const ICO_V = [[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0], [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI], [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]]
  .map((v) => { const l = Math.hypot(...v); return v.map((q) => q / l); });
const ICO_F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
const ico2 = (() => {
  const v = ICO_V.map((q) => q), f = [], mid = new Map();
  const m = (a, b) => {
    const k = a < b ? a * 100 + b : b * 100 + a;
    if (!mid.has(k)) { const p = [0, 1, 2].map((i) => v[a][i] + v[b][i]), l = Math.hypot(...p); v.push(p.map((q) => q / l)); mid.set(k, v.length - 1); }
    return mid.get(k);
  };
  for (const [a, b, c] of ICO_F) { const x = m(a, b), y = m(b, c), z = m(c, a); f.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]); }
  return { v, f };
})();

export class Geo {
  constructor() { this.p = []; this.c = []; this.x = []; this.glow = 0; this.sway = 0; }
  get tris() { return this.p.length / 9; }
  // Points are [x,y,z]; colours are linear [r,g,b]. cb and cc default to ca.
  tri(a, b, c, ca, cb = ca, cc = ca) {
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.c.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
    const g = this.glow, s = this.sway;
    this.x.push(g, s * Math.max(0, a[1]), g, s * Math.max(0, b[1]), g, s * Math.max(0, c[1]));
  }
  quad(a, b, c, d, ca, cb = ca, cc = ca, cd = ca) { this.tri(a, b, c, ca, cb, cc); this.tri(a, c, d, ca, cc, cd); }
  // Stack of rings [{y, r, x?, z?, c?}], bottom first. jit moves each corner outward by up to that share.
  lathe(cx, cz, rings, { n = 7, rot = 0, jit = 0, rng = null, cap = null, squash = 1, yaw = 0, open = false } = {}) {
    const off = Array.from({ length: n }, () => (jit && rng ? 1 + (rng() - 0.5) * 2 * jit : 1));
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const pts = rings.map((q) => Array.from({ length: n }, (_, i) => {
      const a = rot + (i / n) * Math.PI * 2, r = q.r * off[i];
      const lx = Math.cos(a) * r, lz = Math.sin(a) * r * squash;
      return [cx + (q.x || 0) + lx * cy - lz * sy, q.y + (q.tilt ? q.tilt * Math.cos(a - rot) : 0), cz + (q.z || 0) + lx * sy + lz * cy];
    }));
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, A = pts[k], B = pts[k + 1], c = rings[k].c;
      if (rings[k + 1].r <= 1e-4) this.tri(A[i], B[i], A[j], c);
      else { const ct = rings[k].ct || c; this.quad(A[i], B[i], B[j], A[j], c, ct, ct, c); }
    }
    const top = rings[rings.length - 1];
    if (top.r > 1e-4 && !open) {
      const P = pts[pts.length - 1], m = [cx + (top.x || 0), top.y, cz + (top.z || 0)];
      for (let i = 0; i < n; i++) this.tri(P[i], m, P[(i + 1) % n], cap || top.c);
    }
  }
  box(cx, y0, cz, sx, sy, sz, yaw, col, topCol = col, taper = 1) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (x, y, z) => [cx + x * c - z * s, y, cz + x * s + z * c];
    const a = sx / 2, b = sz / 2, t = taper, y1 = y0 + sy;
    const L = [P(-a, y0, -b), P(a, y0, -b), P(a, y0, b), P(-a, y0, b)], H = [P(-a * t, y1, -b * t), P(a * t, y1, -b * t), P(a * t, y1, b * t), P(-a * t, y1, b * t)];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(L[i], H[i], H[j], L[j], col); }
    this.quad(H[0], H[3], H[2], H[1], topCol);
  }
  // Faceted boulder or bush: a jittered icosphere, flattened below y0.
  blob(x, y, z, rx, ry, rz, col, topCol, rng, { jit = 0.14, fine = false, floor = -Infinity } = {}) {
    const src = fine ? ico2 : { v: ICO_V, f: ICO_F };
    const yaw = rng() * 6.28, c = Math.cos(yaw), s = Math.sin(yaw);
    const v = src.v.map((q) => { const k = 1 + (rng() - 0.5) * 2 * jit, a = q[0] * rx * k, b = q[2] * rz * k; return [x + a * c - b * s, Math.max(floor, y + q[1] * ry * k), z + a * s + b * c]; });
    for (const [a, b, d] of src.f) {
      const my = (v[a][1] + v[b][1] + v[d][1]) / 3;
      if (my <= floor + 1e-3) continue;
      this.tri(v[a], v[b], v[d], mix(col, topCol, smooth(-0.1, 0.7, (my - y) / ry)));
    }
  }
  // Convex boulder with broad flat faces: a sphere trimmed by random planes, standing on y.
  chunk(x, y, z, r, h, { side, top, foot }, rng, { cuts = 9, bed = 0.18 } = {}) {
    const N = [[rng.range(-0.22, 0.22), 1, rng.range(-0.22, 0.22), rng.range(0.7, 0.86)]];
    for (let i = 0; i < cuts; i++) { const a = ((i + rng() * 0.7) / cuts) * 6.283 * 2.4, e = rng.range(-0.05, 0.75); N.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), rng.range(0.72, 0.98)]); }
    for (const q of N) { const l = Math.hypot(q[0], q[1], q[2]); q[0] /= l; q[1] /= l; q[2] /= l; }
    const src = r < 0.26 ? { v: ICO_V, f: ICO_F } : ico2;
    const v = src.v.map((q) => {
      let k = 1.05;
      for (const n of N) { const d = q[0] * n[0] + q[1] * n[1] + q[2] * n[2]; if (d > 0.05) k = Math.min(k, n[3] / d); }
      return [x + q[0] * k * r, y + (q[1] * k + bed) * h * 0.92, z + q[2] * k * r];
    });
    const low = y - 0.12;
    for (const [a, b, c] of src.f) {
      const A = v[a], B = v[b], D = v[c]; if (Math.max(A[1], B[1], D[1]) < low) continue;
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], wx = D[0] - A[0], wy = D[1] - A[1], wz = D[2] - A[2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, up = ny / (Math.hypot(nx, ny, nz) || 1), my = ((A[1] + B[1] + D[1]) / 3 - y) / h;
      this.tri(A, B, D, mix(mix(foot, side, smooth(0, 0.4, my)), top, smooth(0.45, 0.72, up)));
    }
  }
  // Flat polygon strip between two radii, used for painted markings.
  ring(cx, cz, y, r0, r1, col, { n = 24, from = 0, to = Math.PI * 2 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = from + ((to - from) * i) / n, b = from + ((to - from) * (i + 1)) / n;
      const p = (r, t) => [cx + Math.cos(t) * r, y, cz + Math.sin(t) * r];
      if (r0 <= 0) this.tri([cx, y, cz], p(r1, b), p(r1, a), col); else this.quad(p(r0, a), p(r0, b), p(r1, b), p(r1, a), col);
    }
  }
  strip(x0, z0, x1, z1, y, w, col) {
    const l = Math.hypot(x1 - x0, z1 - z0) || 1, nx = (-(z1 - z0) / l) * (w / 2), nz = ((x1 - x0) / l) * (w / 2);
    this.quad([x0 + nx, y, z0 + nz], [x1 + nx, y, z1 + nz], [x1 - nx, y, z1 - nz], [x0 - nx, y, z0 - nz], col);
  }
  // Moves the triangles facing away from direction d to the front and returns how many vertices they span.
  split(d) {
    const { p, c, x } = this, back = [], front = [];
    for (let i = 0; i < p.length; i += 9) {
      const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
      ((uy * vz - uz * vy) * d[0] + (uz * vx - ux * vz) * d[1] + (ux * vy - uy * vx) * d[2] > 0 ? front : back).push(i / 9);
    }
    const order = back.concat(front), take = (a, n) => order.flatMap((t) => a.slice(t * n, t * n + n));
    this.p = take(p, 9); this.c = take(c, 9); this.x = take(x, 6);
    return back.length * 3;
  }
  build() {
    const n = this.p.length / 3, g = new THREE.BufferGeometry(), P = new Float32Array(this.p), N = new Float32Array(n * 3);
    for (let i = 0; i < P.length; i += 9) {
      const ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2], vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (let k = 0; k < 9; k += 3) { N[i + k] = nx; N[i + k + 1] = ny; N[i + k + 2] = nz; }
    }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    g.setAttribute('aux', new THREE.BufferAttribute(new Float32Array(this.x), 2));
    this.p = this.c = this.x = [];
    g.computeBoundingSphere();
    return g;
  }
}
