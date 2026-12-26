// One small building with a turning part per theme, standing past the far corner of the enemy yard,
// and a plainer companion on our side.
import { rgb, mix, shade } from './arena-geo.js';

const strut = (g, a, b, w, col) => { // square beam between two points
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, u = d.map((q) => q / l);
  const s = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let p = [u[1] * s[2] - u[2] * s[1], u[2] * s[0] - u[0] * s[2], u[0] * s[1] - u[1] * s[0]]; const pl = Math.hypot(...p); p = p.map((q) => (q / pl) * w);
  const q = [u[1] * p[2] - u[2] * p[1], u[2] * p[0] - u[0] * p[2], u[0] * p[1] - u[1] * p[0]];
  const at = (o, i, j) => [o[0] + p[0] * i + q[0] * j, o[1] + p[1] * i + q[1] * j, o[2] + p[2] * i + q[2] * j];
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let k = 0; k < 4; k++) { const [i, j] = C[k], [m, n] = C[(k + 1) % 4]; g.quad(at(a, i, j), at(a, m, n), at(b, m, n), at(b, i, j), k % 2 ? shade(col, 0.85) : col); }
};
const tower = (g, x, z, y, h, r0, r1, w, col) => {
  const P = (k, t) => { const a = Math.PI / 4 + (k * Math.PI) / 2, r = r0 + (r1 - r0) * t; return [x + Math.cos(a) * r, y + h * t, z + Math.sin(a) * r]; };
  for (let k = 0; k < 4; k++) { strut(g, P(k, 0), P(k, 1), w, col); strut(g, P(k, 0.05), P(k + 1, 0.48), w * 0.6, col); strut(g, P(k + 1, 0.52), P(k, 0.95), w * 0.6, col); strut(g, P(k, 0.5), P(k + 1, 0.5), w * 0.6, col); }
};
const hut = (g, x, z, y, w, d, h, yaw, wall, roof, lit) => {
  g.box(x, y, z, w, h, d, yaw, wall, wall);
  const c = Math.cos(yaw), s = Math.sin(yaw), P = (a, b, q) => [x + a * c - b * s, q, z + a * s + b * c], W = w / 2 + 0.07, D = d / 2 + 0.07, t = y + h, r = y + h + d * 0.42;
  const A = P(-W, -D, t - 0.03), B = P(W, -D, t - 0.03), E = P(W, D, t - 0.03), F = P(-W, D, t - 0.03), R0 = P(-W, 0, r), R1 = P(W, 0, r);
  g.quad(F, E, R1, R0, roof); g.quad(B, A, R0, R1, shade(roof, 0.85)); g.tri(E, B, R1, wall); g.tri(A, F, R0, wall);
  const pane = lit || [0.05, 0.07, 0.09];
  g.glow = lit ? 0.95 : 0;
  for (const u of [-0.26, 0.2]) { g.quad(P(u * w - 0.07, d / 2 + 0.006, y + h * 0.35), P(u * w + 0.07, d / 2 + 0.006, y + h * 0.35), P(u * w + 0.07, d / 2 + 0.006, y + h * 0.78), P(u * w - 0.07, d / 2 + 0.006, y + h * 0.78), pane); }
  g.quad(P(-w / 2 - 0.006, -0.08, y + h * 0.35), P(-w / 2 - 0.006, 0.08, y + h * 0.35), P(-w / 2 - 0.006, 0.08, y + h * 0.78), P(-w / 2 - 0.006, -0.08, y + h * 0.78), pane);
  g.glow = 0;
};
const vane = (g, n, r0, r1, w, twist, col, tip) => { // blades in the xy plane, turning about z
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283, c = Math.cos(a), s = Math.sin(a), P = (r, q, z) => [c * r - s * q, s * r + c * q, z];
    const q = [P(r0, -w * 0.4, -twist), P(r1, -w, -twist), P(r1, w, twist), P(r0, w * 0.4, twist)];
    g.quad(q[0], q[1], q[2], q[3], col, tip, tip, col); g.quad(q[3], q[2], q[1], q[0], col, tip, tip, col);
  }
};
const dish = (g, col, back) => {
  const n = 9, P = (r, i, x) => { const a = (i / n) * 6.283; return [x, 0.42 + Math.sin(a) * r, Math.cos(a) * r]; };
  for (let i = 0; i < n; i++) {
    g.quad(P(0.17, i, 0.02), P(0.17, i + 1, 0.02), P(0.42, i + 1, 0.16), P(0.42, i, 0.16), col); g.tri([-0.02, 0.42, 0], P(0.17, i + 1, 0.02), P(0.17, i, 0.02), col);
    g.quad(P(0.42, i, 0.16), P(0.42, i + 1, 0.16), P(0.17, i + 1, 0), P(0.17, i, 0), back); g.tri(P(0.17, i, 0), P(0.17, i + 1, 0), [-0.05, 0.42, 0], back);
  }
  strut(g, [-0.02, 0.42, 0], [0.34, 0.42, 0], 0.016, back); g.box(0.34, 0.39, 0, 0.06, 0.06, 0.06, 0, back); g.box(-0.05, 0, 0, 0.12, 0.42, 0.12, 0, back);
};

// Each returns the turning part's pivot: {at:[x,y,z], axis:'z'|'y', yaw, speed}. Static parts go into g, turning ones into s.
export const LANDMARKS = {
  salt(g, s, x, z, y, c, rng) {
    const steel = rgb('#8d8f8a'), red = rgb('#b8573a');
    tower(g, x, z, y - 0.1, 1.95, 0.42, 0.1, 0.028, steel);
    g.box(x, y + 1.82, z - 0.06, 0.14, 0.14, 0.4, 0, red);
    g.tri([x - 0.01, y + 1.9, z - 0.26], [x - 0.01, y + 2.08, z - 0.62], [x - 0.01, y + 1.72, z - 0.62], red); g.tri([x + 0.01, y + 1.9, z - 0.26], [x + 0.01, y + 1.72, z - 0.62], [x + 0.01, y + 2.08, z - 0.62], red);
    g.lathe(x + 0.85, z + 0.3, [{ y: y - 0.1, r: 0.42, c: c.wood }, { y: y + 0.42, r: 0.42, c: c.wood }], { n: 10, cap: rgb('#2aa9a6') });
    g.ring(x + 0.85, z + 0.3, y + 0.425, 0.36, 0.44, shade(c.wood, 1.2), { n: 10 });
    vane(s, 12, 0.1, 0.52, 0.085, 0.03, rgb('#d8d4c6'), rgb('#f2efe4'));
    return { at: [x, y + 1.9, z + 0.18], axis: 'z', yaw: 0.35, speed: 0.9 };
  },
  rust(g, s, x, z, y, c) {
    const wood = rgb('#7a4a30'), iron = rgb('#54433c');
    tower(g, x, z, y - 0.1, 1.75, 0.5, 0.26, 0.045, wood);
    strut(g, [x + 0.2, y + 1.6, z], [x + 1.25, y - 0.05, z + 0.1], 0.05, wood); strut(g, [x + 0.2, y + 1.6, z - 0.22], [x + 1.25, y - 0.05, z - 0.25], 0.05, wood);
    g.box(x, y + 1.62, z, 0.62, 0.09, 0.62, 0, wood, shade(wood, 1.25));
    hut(g, x + 1.1, z + 0.62, y - 0.05, 0.8, 0.55, 0.42, 0.1, rgb('#b98a63'), rgb('#8a3f2a'));
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283, b = ((i + 1) / 9) * 6.283, P = (r, t, q) => [Math.cos(t) * r, Math.sin(t) * r, q]; s.quad(P(0.27, a, 0.03), P(0.27, b, 0.03), P(0.34, b, 0.03), P(0.34, a, 0.03), iron); s.quad(P(0.34, a, 0.03), P(0.34, b, 0.03), P(0.34, b, -0.03), P(0.34, a, -0.03), shade(iron, 1.4)); }
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283; strut(s, [0, 0, 0], [Math.cos(a) * 0.28, Math.sin(a) * 0.28, 0], 0.018, iron); }
    return { at: [x, y + 1.98, z], axis: 'z', yaw: 0.2, speed: -0.7 };
  },
  delta(g, s, x, z, y, c, rng) {
    const white = rgb('#f1e8d2'), roof = rgb('#a8553a'), wood = rgb('#7c5c3c');
    g.lathe(x, z, [{ y: y - 0.1, r: 0.5, c: rgb('#b7a98c') }, { y: y + 0.2, r: 0.47, c: white }, { y: y + 1.2, r: 0.31, c: white }], { n: 8, cap: white });
    g.lathe(x, z, [{ y: y + 1.18, r: 0.37, c: roof }, { y: y + 1.62, r: 0, c: shade(roof, 1.15) }], { n: 8 });
    g.box(x, y + 0.02, z + 0.45, 0.2, 0.34, 0.06, 0, wood); g.box(x, y + 0.72, z + 0.37, 0.13, 0.15, 0.05, 0, wood);
    strut(g, [x, y + 1.2, z + 0.2], [x, y + 1.2, z + 0.52], 0.04, wood);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * 6.283, k = Math.cos(a), q = Math.sin(a), P = (r, w, d) => [k * r - q * w, q * r + k * w, d];
      strut(s, [0, 0, 0], P(1.0, 0, 0), 0.018, wood);
      const Q = [P(0.22, 0.02, 0.01), P(0.98, 0.02, 0.01), P(0.98, 0.21, -0.03), P(0.22, 0.21, -0.03)];
      s.quad(...Q, white); s.quad(Q[3], Q[2], Q[1], Q[0], shade(white, 0.85));
    }
    return { at: [x, y + 1.2, z + 0.54], axis: 'z', yaw: 0, speed: 0.55 };
  },
  tundra(g, s, x, z, y) {
    const white = rgb('#f2f6f9'), red = rgb('#d6513a'), grey = rgb('#8b98a5');
    hut(g, x + 0.75, z + 0.4, y - 0.08, 1.0, 0.62, 0.44, -0.12, red, white);
    g.lathe(x - 0.15, z - 0.1, [{ y: y - 0.1, r: 0.38, c: grey }, { y: y + 0.42, r: 0.34, c: white }], { n: 8, cap: grey });
    g.lathe(x - 0.15, z - 0.1, [{ y: y + 0.42, r: 0.36, c: red }, { y: y + 0.5, r: 0.36, c: red }], { n: 8, cap: white });
    strut(g, [x + 0.95, y + 0.3, z - 0.35], [x + 0.95, y + 1.9, z - 0.35], 0.022, grey); g.glow = 1; g.box(x + 0.95, y + 1.9, z - 0.35, 0.08, 0.08, 0.08, 0, rgb('#ff5a3c')); g.glow = 0;
    dish(s, white, grey);
    return { at: [x - 0.15, y + 0.5, z - 0.1], axis: 'y', yaw: 0, speed: 0.7 };
  },
  night(g, s, x, z, y, c) {
    const lit = rgb('#ffc86a'), steel = rgb('#75828f');
    hut(g, x + 0.7, z + 0.42, y - 0.08, 1.05, 0.66, 0.46, -0.1, c.wall, c.roof, lit);
    g.lathe(x - 0.15, z - 0.1, [{ y: y - 0.1, r: 0.36, c: c.wall }, { y: y + 0.42, r: 0.32, c: steel }], { n: 8, cap: c.roof });
    g.lathe(x - 0.15, z - 0.1, [{ y: y + 0.42, r: 0.34, c: c.roof }, { y: y + 0.5, r: 0.34, c: c.roof }], { n: 8, cap: steel });
    strut(g, [x + 1.05, y + 0.3, z - 0.3], [x + 1.05, y + 1.9, z - 0.3], 0.022, steel); g.glow = 1; g.box(x + 1.05, y + 1.9, z - 0.3, 0.08, 0.08, 0.08, 0, rgb('#ff5a3c')); g.glow = 0;
    dish(s, mix(steel, [1, 1, 1], 0.4), steel);
    return { at: [x - 0.15, y + 0.5, z - 0.1], axis: 'y', yaw: 0, speed: 0.7 };
  },
};
// Our corner gets a modest hut, kept low because it is closest to the camera in portrait.
export function outpost(g, x, z, y, theme, c) {
  const look = { salt: ['#d9ceb2', '#8f6b4c'], rust: ['#b98a63', '#8a3f2a'], delta: ['#efe5cc', '#a8553a'], tundra: ['#4f7fb0', '#f2f6f9'], night: ['#5a6474', '#39475a'] }[theme];
  hut(g, x, z, y - 0.08, 0.9, 0.58, 0.4, 0.15, rgb(look[0]), rgb(look[1]), theme === 'night' ? rgb('#ffc86a') : null);
  g.box(x - 0.75, y - 0.05, z + 0.2, 0.3, 0.26, 0.3, 0.3, c.pad2, c.pad); g.box(x - 0.72, y + 0.21, z + 0.2, 0.2, 0.18, 0.2, 0.7, c.pad, c.pad);
}
