// The five landscapes: palettes, light, land shape and the props that dress them.
// Heights stay low on the two camera sides (+z in landscape, -x in portrait) so nothing hides the board.
import { rgb, mix, shade, noise, fbm, smooth, clamp, lerp } from './arena-geo.js';

const C = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, rgb(v)]));

// ---------- solids shared by several themes ----------
export const rock = (g, x, z, y, r, h, rng, cols) => g.chunk(x, y, z, r, h, cols, rng, r < 0.25 ? { cuts: 5 } : undefined);
// Flat-topped butte with level bands of colour.
export function butte(g, x, z, y, r, h, rng, bands, cap, n = 8) {
  const rings = [], steps = Math.max(2, Math.round(h / 0.48));
  let rr = r;
  for (let i = 0; i < steps; i++) {
    const c = bands[i % bands.length], y0 = y + (h * i) / steps - (i ? 0 : 0.3), y1 = y + (h * (i + 1)) / steps;
    rings.push({ y: y0, r: rr, c }); rr *= 0.965; rings.push({ y: y1, r: rr, c: mix(c, cap, 0.35) });
    rr -= r * (i % 2 ? 0.05 : 0.1);
  }
  g.lathe(x, z, rings, { n, rot: rng() * 6, jit: 0.12, rng, cap });
}
export function pine(g, x, z, y, s, rng, { trunk, leaf, tip }, snow = 0) {
  g.lathe(x, z, [{ y: y - 0.1, r: 0.07 * s, c: trunk }, { y: y + 0.3 * s, r: 0.055 * s, c: trunk }], { n: 4, open: true });
  g.sway = 0.035;
  const k = rng.range(0.92, 1.08), tint = mix(leaf, tip, rng() * (snow ? 0.12 : 0.35)), n = 6;
  for (const [y0, y1, r] of s < 0.62 ? [[0.2, 0.95, 0.42], [0.68, 1.4, 0.3]] : [[0.2, 0.78, 0.42], [0.52, 1.1, 0.33], [0.86, 1.45, 0.23]]) {
    const rot = rng() * 6, a = y + y0 * s, b = y + y1 * s * k;
    if (snow) {
      g.lathe(x, z, [{ y: a, r: r * s, c: tint }, { y: lerp(a, b, 0.4), r: r * s * 0.6, c: tint }], { n, rot, open: true });
      g.lathe(x, z, [{ y: lerp(a, b, 0.38), r: r * s * 0.67, c: tip }, { y: b, r: 0, c: tip }], { n, rot });
    } else g.lathe(x, z, [{ y: a, r: r * s, c: tint, ct: tip }, { y: b, r: 0, c: mix(tint, tip, 0.5) }], { n, rot });
  }
  g.sway = 0;
}
export function tree(g, x, z, y, s, rng, { trunk, leaf, tip }) {
  g.lathe(x, z, [{ y: y - 0.1, r: 0.075 * s, c: trunk }, { y: y + 0.5 * s, r: 0.05 * s, c: trunk }], { n: 4, open: true });
  g.sway = 0.04;
  g.blob(x, y + 0.78 * s, z, 0.42 * s, 0.4 * s, 0.42 * s, leaf, tip, rng, { jit: 0.13, fine: true });
  if (rng() < 0.6) g.blob(x + rng.range(-0.3, 0.3) * s, y + 0.62 * s, z + rng.range(-0.3, 0.3) * s, 0.27 * s, 0.25 * s, 0.27 * s, leaf, tip, rng);
  g.sway = 0;
}
export function poplar(g, x, z, y, s, rng, { trunk, leaf, tip }) {
  g.lathe(x, z, [{ y: y - 0.1, r: 0.06 * s, c: trunk }, { y: y + 0.3 * s, r: 0.05 * s, c: trunk }], { n: 5 });
  g.sway = 0.05;
  g.lathe(x, z, [{ y: y + 0.18 * s, r: 0.14 * s, c: leaf }, { y: y + 0.55 * s, r: 0.26 * s, c: leaf, ct: tip }, { y: y + 1.1 * s, r: 0.19 * s, c: tip }, { y: y + 1.6 * s, r: 0, c: tip }], { n: 6, rot: rng() * 6, jit: 0.12, rng });
  g.sway = 0;
}
export function reeds(g, x, z, y, s, rng, { leaf, tip, head }, count = 11) {
  g.sway = 0.16;
  for (let i = 0; i < count; i++) {
    const a = rng() * 6.28, d = Math.sqrt(rng()) * 0.3 * s, h = rng.range(0.45, 0.85) * s, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, lean = rng.range(0.03, 0.16) * s;
    const c = mix(leaf, tip, rng());
    const w = 0.038 * s, ca = Math.cos(a), sa = Math.sin(a), T = [px + ca * lean, y + h, pz + sa * lean];
    const P = [[px + sa * w, y - 0.05, pz - ca * w], [px + ca * w * 1.6, y - 0.05, pz + sa * w * 1.6], [px - sa * w, y - 0.05, pz + ca * w]], low = shade(c, 0.8);
    for (let k = 0; k < 3; k++) g.tri(P[k], T, P[(k + 1) % 3], low, tip, low);
    if (head && i % 3 === 0) g.lathe(T[0], T[2], [{ y: T[1] - 0.05 * s, r: 0.034 * s, c: head }, { y: T[1] + 0.12 * s, r: 0.02 * s, c: head }], { n: 4 });
  }
  g.sway = 0;
}
export function shrub(g, x, z, y, s, rng, { leaf, tip }) {
  g.sway = 0.05;
  g.blob(x, y + 0.1 * s, z, 0.27 * s, 0.22 * s, 0.27 * s, leaf, tip, rng, { jit: 0.2, floor: y - 0.05 });
  if (rng() < 0.7) g.blob(x + rng.range(-0.22, 0.22) * s, y + 0.07 * s, z + rng.range(-0.22, 0.22) * s, 0.18 * s, 0.16 * s, 0.18 * s, leaf, tip, rng, { jit: 0.2, floor: y - 0.05 });
  g.sway = 0;
}
// Rosette of stiff leaves.
export function agave(g, x, z, y, s, rng, { leaf, tip }) {
  const n = 7, o = rng() * 6;
  for (let i = 0; i < n; i++) {
    const a = o + (i / n) * 6.283, r = 0.3 * s * rng.range(0.85, 1.15), ca = Math.cos(a), sa = Math.sin(a), w = 0.07 * s;
    const T = [x + ca * r, y + 0.26 * s, z + sa * r], L = [x + ca * r * 0.45 - sa * w, y + 0.1 * s, z + sa * r * 0.45 + ca * w], R = [x + ca * r * 0.45 + sa * w, y + 0.1 * s, z + sa * r * 0.45 - ca * w], O = [x, y, z], M = [x + ca * r * 0.45, y + 0.05 * s, z + sa * r * 0.45];
    g.tri(O, L, M, leaf); g.tri(O, M, R, leaf); g.tri(L, T, M, leaf, tip, leaf); g.tri(M, T, R, leaf, tip, leaf);
    g.tri(O, M, L, leaf); g.tri(O, R, M, leaf); g.tri(L, M, T, leaf, leaf, tip); g.tri(M, R, T, leaf, leaf, tip);
  }
}
// Half-buried hulk: a tilted hull, a wheel and a bent rail.
export function wreck(g, x, z, y, s, yaw, rng, { hull, rust, dark }) {
  const c = Math.cos(yaw), q = Math.sin(yaw), at = (a, b) => [x + a * c - b * q, z + a * q + b * c];
  let [px, pz] = at(0, 0);
  g.box(px, y - 0.06, pz, 0.78 * s, 0.26 * s, 0.42 * s, yaw, hull, shade(hull, 1.12), 0.9);
  [px, pz] = at(0.2 * s, 0.02); g.box(px, y + 0.18 * s, pz, 0.32 * s, 0.22 * s, 0.36 * s, yaw + 0.06, rust, shade(rust, 1.15), 0.76);
  [px, pz] = at(-0.24 * s, 0.05 * s); g.box(px, y + 0.17 * s, pz, 0.3 * s, 0.05 * s, 0.34 * s, yaw - 0.05, dark, dark);
  for (const [a, b] of [[-0.3, 0.27], [0.24, 0.27]]) { [px, pz] = at(a * s, b * s); wheel(g, px, pz, y + 0.09 * s, 0.13 * s, 0.08 * s, yaw, dark, rust); }
}
export function wheel(g, x, z, y, r, w, yaw, col, hub) {
  const n = 9, c = Math.cos(yaw), s = Math.sin(yaw), P = (i, k) => { const a = (i / n) * 6.283, u = Math.cos(a) * r; return [x + u * c - k * w * s, y + Math.sin(a) * r, z + u * s + k * w * c]; };
  const mid = (k) => [x - k * w * s, y, z + k * w * c];
  for (let i = 0; i < n; i++) { g.quad(P(i, 0.5), P(i, -0.5), P(i + 1, -0.5), P(i + 1, 0.5), col); g.tri(mid(0.5), P(i, 0.5), P(i + 1, 0.5), hub, col, col); g.tri(mid(-0.5), P(i + 1, -0.5), P(i, -0.5), hub, col, col); }
}
export function drift(g, x, z, y, rx, h, yaw, rng, { snow, blue }) {
  g.lathe(x, z, [{ y: y - 0.1, r: rx, c: blue, ct: snow }, { y: y + h * 0.6, r: rx * 0.74, x: rx * 0.05, c: snow }, { y: y + h, r: rx * 0.36, x: rx * 0.1, c: snow }], { n: 9, squash: 0.55, yaw, jit: 0.08, rng, cap: snow });
}
export function lampPost(g, x, z, y, h, toward, { metal, bulb }) {
  g.lathe(x, z, [{ y: y - 0.1, r: 0.12, c: metal }, { y: y + 0.12, r: 0.1, c: metal }, { y: y + 0.12, r: 0.045, c: metal }, { y: y + h, r: 0.035, c: metal }], { n: 6 });
  const dx = Math.cos(toward), dz = Math.sin(toward);
  g.box(x + dx * 0.2, y + h - 0.02, z + dz * 0.2, 0.5, 0.05, 0.06, toward, metal);
  g.box(x + dx * 0.42, y + h - 0.05, z + dz * 0.42, 0.26, 0.07, 0.15, toward, metal);
  g.glow = 1; g.box(x + dx * 0.42, y + h - 0.1, z + dz * 0.42, 0.22, 0.05, 0.12, toward, bulb, bulb); g.glow = 0;
}

// Two low sandbag walls: the one mark every cover hex shares, whatever grows around it.
export function sandbags(g, x, z, rng, col, lit) {
  for (const s of [0, Math.PI]) for (let row = 0; row < 2; row++) for (let i = 0; i < 4 - row; i++) {
    const a = s + (i - (3 - row) / 2) * 0.33 + rng.range(-0.03, 0.03), r = 0.8 - row * 0.02, c = mix(col, lit, rng() * 0.4);
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, yaw = a + Math.PI / 2;
    g.lathe(px, pz, [{ y: row * 0.11 - 0.02, r: 0.17, c: shade(c, 0.86), ct: c }, { y: row * 0.11 + 0.11, r: 0.125, c: lit }], { n: 6, rot: 0.3, squash: 0.62, yaw, cap: lit });
  }
}

// Around a cover hex: tall things at the back, low ones in front, nothing in the middle.
// `back` runs from 0 on the two camera sides to 1 on the far ones.
const around = (x, z, rng, n, fn, r0 = 0.72, r1 = 0.86) => {
  const o = rng() * 0.6;
  for (let i = 0; i < n; i++) {
    const a = o + (i / n) * 6.283 + rng.range(-0.18, 0.18), r = rng.range(r0, r1);
    const back = clamp(0.5 + (Math.cos(a) - Math.sin(a)) * 0.4);
    fn(x + Math.cos(a) * r, z + Math.sin(a) * r, back, a, i);
  }
};

const rib = (v, w) => Math.abs(((v / w) % 1 + 1) % 1 - 0.5) * 2;

export const THEMES = {
  salt: (() => {
    const c = C({ tile: '#efe5ce', tile2: '#e6d9bd', groove: '#c5b28d', cliff: '#c9b48c', cliffLo: '#8f7f66', land: '#dccba6', land2: '#ead9b4', land3: '#cdb88f', cover: '#cfc39a', field: '#dfd2b4', road: '#c9b893', pad: '#b9b3a2', pad2: '#a49e8e', rockS: '#d3bf9e', rockT: '#fbf5e6', rockF: '#a98f6b', leaf: '#7f8f63', tip: '#a9b27c', hull: '#7d8a86', rust: '#b56a3c', dark: '#4a4640', white: '#fffaf0', wood: '#9a7a55', bag: '#b9a37c', bagT: '#dcc9a0' });
    const pools = [[-5.5, -12.4, 5.2, 2.9], [7.4, -12, 3.6, 2.3], [17, -3.5, 3.4, 3.8], [-17.6, 4.8, 2.8, 3.6], [3.5, 12.2, 5.4, 2.7], [-9.5, 13.2, 3.2, 2.5], [16, 10.5, 3.4, 2.4], [-17.5, -8.5, 2.6, 2.4], [22, 4, 3, 3]];
    return {
      c, dab: [0.75, 1.5, 0.032], horizon: '#f2e4c4', sky: '#dcebf2', bounce: '#e2c79a', sun: '#fff0d0', sunI: 2.55, hemiI: 1.62, sunDir: [-0.62, 1.12, 0.42], clouds: 0.1,
      water: { deep: '#14a3a4', shallow: '#7fe0cf', foam: '#ffffff' }, level: -0.3,
      pool: (x, z) => { let b = -9; for (const [px, pz, rx, rz] of pools) { const q = Math.hypot((x - px) / rx, (z - pz) / rz); b = Math.max(b, (1 - q) * Math.min(rx, rz) + (noise(x * 0.8, z * 0.8, 3) - 0.5) * 0.9); } return b; },
      height: (x, z, d) => fbm(x * 0.12, z * 0.12, 5) * 0.5 * smooth(1, 6, d) + smooth(5, 16, d) * fbm(x * 0.09, z * 0.09, 9) * 2.2,
      ground: (x, z, h, k) => { const n = fbm(x * 0.22, z * 0.22, 21); return shade(mix(mix(c.land, c.land2, smooth(0.35, 0.6, n)), c.land3, smooth(0.62, 0.75, n) * 0.6), 0.96 + k * 0.08); },
      detail(g, x, z, rng) { if (rng() < 0.5) g.blob(x, 0.02, z, 0.1, 0.07, 0.1, c.rockS, c.rockT, rng, { floor: 0 }); else g.lathe(x, z, [{ y: 0, r: 0.2, c: c.tile2 }, { y: 0.03, r: 0.13, c: c.white }], { n: 6, rot: rng() * 6, jit: 0.2, rng, cap: c.white }); },
      rock: (g, x, z, y, r, h, rng) => rock(g, x, z, y, r, h, rng, { side: c.rockS, top: c.rockT, foot: c.rockF }),
      cover(g, x, z, rng) {
        const yaw = rng.pick([0.4, 2.7, -0.5]);
        wreck(g, x + 0.28, z - 0.62, 0, 0.98, yaw * 0.6, rng, c);
        around(x, z, rng, 7, (px, pz, back, a, i) => { if (Math.hypot(px - x - 0.28, pz - z + 0.62) < 0.45) return; if (i % 3 === 0) rock(g, px, pz, 0, 0.17, 0.14 + back * 0.2, rng, { side: c.rockS, top: c.rockT, foot: c.rockF }); else shrub(g, px, pz, 0, 0.62 + back * 0.4, rng, c); });
      },
      props(g, x, z, y, d, cap, rng) {
        const n = noise(x * 0.23, z * 0.23, 41), r = rng();
        if (n > 0.62 && r < 0.5) { const s = Math.min(cap, rng.range(0.5, 1.05)); g.lathe(x, z, [{ y: y - 0.1, r: s * 0.78, c: c.land2, ct: c.white }, { y: y + s * 0.82, r: 0.03, c: c.white }], { n: 9, jit: 0.06, rng, rot: rng() * 6, cap: c.white }); return 1.2; }
        if (n < 0.33 && r < 0.45) { rock(g, x, z, y, rng.range(0.3, 0.75), Math.min(cap, rng.range(0.3, 1.25)), rng, { side: c.rockS, top: c.rockT, foot: c.rockF }); return 1; }
        if (r < 0.2) { shrub(g, x, z, y, rng.range(0.7, 1.2), rng, c); return 0.5; }
        if (r > 0.94) { wreck(g, x, z, y, rng.range(0.9, 1.25), rng() * 6, rng, c); return 1; }
        return 0;
      },
    };
  })(),

  rust: (() => {
    const c = C({ tile: '#f4dcc0', tile2: '#ecd0ae', groove: '#bb8a66', cliff: '#c07146', cliffLo: '#7c3d26', land: '#c9764a', land2: '#d98d5c', land3: '#b5603a', cover: '#cda574', field: '#d8a87e', road: '#dba276', pad: '#b3a08c', pad2: '#9b8773', a: '#b85a35', b: '#d8895a', d: '#8f3f28', e: '#e3a470', top: '#e9ad7c', leaf: '#8a8a4a', tip: '#b9ab62', hull: '#8d5a3e', rust: '#a8492c', dark: '#4b2c22', bag: '#a98a62', bagT: '#d2b184' });
    const bands = [c.d, c.b, c.a, c.e, c.a, c.b];
    return {
      c, dab: [0.6, 1.9, 0.04], horizon: '#f0bd8c', sky: '#f6d9bc', bounce: '#c4683e', sun: '#ffe6c2', sunI: 3.0, hemiI: 1.3, sunDir: [-0.95, 0.88, 0.5], clouds: 0.08,
      water: null, level: -1, pool: () => -9,
      height: (x, z, d) => { const f = fbm(x * 0.13, z * 0.13, 15); return smooth(1.6, 3, d) * (f * 0.6) + smooth(4, 12, d) * Math.round(f * 7) * 0.42; },
      ground: (x, z, h, k) => { const n = fbm(x * 0.2, z * 0.2, 31), s = rib(h + n * 0.3, 0.7); return shade(mix(mix(c.land, c.land2, smooth(0.3, 0.65, n)), c.land3, s * 0.35), 0.95 + k * 0.09); },
      detail(g, x, z, rng) { if (rng() < 0.65) rock(g, x, z, 0, rng.range(0.07, 0.13), rng.range(0.07, 0.13), rng, { side: c.a, top: c.e, foot: c.d }); else agave(g, x, z, 0, 0.5, rng, c); },
      rock: (g, x, z, y, r, h, rng) => butte(g, x, z, y, r, h, rng, bands, c.top, 7),
      cover(g, x, z, rng) {
        around(x, z, rng, 8, (px, pz, back, a, i) => {
          if (i % 2 === 0) agave(g, px, pz, 0, 0.8 + back * 0.55, rng, c);
          else if (back > 0.55) butte(g, px, pz, 0, 0.27, 0.34 + back * 0.22, rng, bands, c.top, 6);
          else rock(g, px, pz, 0, 0.17, 0.17, rng, { side: c.a, top: c.e, foot: c.d });
        });
      },
      props(g, x, z, y, d, cap, rng) {
        const n = noise(x * 0.16, z * 0.16, 51), r = rng();
        if (d > 1.7 && n > 0.45 && r < 0.42) { const h = Math.min(cap, rng.range(0.8, 3.4) * smooth(1, 5, d) + 0.5), w = rng.range(0.8, 1.7); butte(g, x, z, y, w, h, rng, bands, c.top, 8); return w * 1.7; }
        if (r < 0.2) { rock(g, x, z, y, rng.range(0.18, 0.5), Math.min(cap, rng.range(0.2, 0.55)), rng, { side: c.a, top: c.e, foot: c.d }); return 0.7; }
        if (r < 0.34) { agave(g, x, z, y, rng.range(1, 1.5), rng, c); return 0.5; }
        if (r < 0.4) { shrub(g, x, z, y, rng.range(0.8, 1.3), rng, c); return 0.6; }
        return 0;
      },
    };
  })(),

  delta: (() => {
    const c = C({ tile: '#ccd29a', tile2: '#c0c98b', groove: '#93a160', cliff: '#a98d5b', cliffLo: '#5d5638', land: '#a4b564', land2: '#b9c072', land3: '#d9c063', cover: '#a5b872', field: '#d3c88f', road: '#d8c48c', pad: '#bcb79f', pad2: '#a39e86', rockS: '#8f9179', rockT: '#c3c6a0', rockF: '#6b6d56', trunk: '#7c5c3c', leaf: '#5f9150', tip: '#94b85c', gold: '#e2b544', gold2: '#f2d36a', reed: '#7f9a4b', head: '#7a4f2c', wheat: '#e0bd55', wood: '#a5794b', bag: '#a89868', bagT: '#cdbd88' });
    const oak = { trunk: c.trunk, leaf: c.leaf, tip: c.tip }, gold = { trunk: c.trunk, leaf: c.gold, tip: c.gold2 }, rd = { leaf: c.reed, tip: c.tip, head: c.head };
    return {
      c, dab: [1.5, 1.7, 0.06], horizon: '#e9e6b4', sky: '#dff0ea', bounce: '#a9ac5c', sun: '#fff0c2', sunI: 2.6, hemiI: 1.55, sunDir: [-0.66, 1.05, 0.46], clouds: 0.13,
      water: { deep: '#3f8f8a', shallow: '#a3c79a', foam: '#f4f6df' }, level: -0.3,
      // The river leaves the board at both ends and winds away.
      pool: (x, z) => { const o = Math.max(0, Math.abs(z) - 7.6), cx = Math.sin(o * 0.34) * 2.6 * (z > 0 ? 1 : -1.2); return 1.25 + smooth(0, 6, o) * 1.1 - Math.abs(x - cx) + (noise(x * 0.7, z * 0.7, 8) - 0.5) * 0.5; },
      height: (x, z, d) => smooth(2, 9, d) * fbm(x * 0.1, z * 0.1, 25) * 1.7,
      ground: (x, z, h, k) => { const n = fbm(x * 0.17, z * 0.17, 61); return shade(mix(mix(c.land, c.land2, smooth(0.3, 0.55, n)), c.land3, smooth(0.6, 0.68, n) * 0.85), 0.94 + k * 0.1); },
      detail(g, x, z, rng) { const r = rng(); if (r < 0.6) reeds(g, x, z, 0, 0.36, rng, { leaf: c.reed, tip: c.tip }, 5); else if (r < 0.8) g.blob(x, 0.02, z, 0.1, 0.08, 0.1, c.rockS, c.rockT, rng, { floor: 0 }); else for (let i = 0; i < 3; i++) g.blob(x + rng.range(-0.14, 0.14), 0.05, z + rng.range(-0.14, 0.14), 0.045, 0.045, 0.045, c.gold2, c.gold2, rng); },
      rock: (g, x, z, y, r, h, rng) => rock(g, x, z, y, r, h, rng, { side: c.rockS, top: c.rockT, foot: c.rockF }),
      cover(g, x, z, rng) { around(x, z, rng, 8, (px, pz, back, a, i) => { if (back > 0.62 && i % 2 === 0) tree(g, px, pz, 0, 0.78, rng, oak); else reeds(g, px, pz, 0, 0.55 + back * 0.55, rng, rd, 9); }); },
      bank(g, x, z, y, rng) { if (rng() < 0.7) reeds(g, x, z, y, rng.range(0.7, 1.05), rng, rd, 9); },
      props(g, x, z, y, d, cap, rng) {
        const n = noise(x * 0.19, z * 0.19, 71), r = rng(), s = Math.min(1.35, cap * 0.75);
        if (n > 0.56 && r < 0.72) { if (s < 0.6) { shrub(g, x, z, y, 1.3, rng, oak); return 0.6; } tree(g, x, z, y, s * rng.range(0.9, 1.15), rng, r < 0.1 ? gold : oak); return 0.88; }
        if (n < 0.36 && r < 0.5) { if (s < 0.7) { shrub(g, x, z, y, 1.1, rng, gold); return 0.6; } poplar(g, x, z, y, s * rng.range(0.8, 1), rng, rng() < 0.55 ? gold : oak); return 0.6; }
        if (r < 0.12) { g.lathe(x, z, [{ y: y - 0.05, r: 0.34, c: c.wheat }, { y: y + 0.3, r: 0.36, c: c.wheat }, { y: y + 0.52, r: 0.2, c: c.gold2 }], { n: 8, cap: c.gold2 }); return 0.8; }
        if (r < 0.3) { shrub(g, x, z, y, rng.range(0.7, 1.1), rng, oak); return 0.5; }
        return 0;
      },
    };
  })(),

  tundra: (() => {
    const c = C({ tile: '#eff4f8', tile2: '#e2ebf3', groove: '#a9c0d6', cliff: '#a3b4c6', cliffLo: '#5d7186', land: '#dfe9f1', land2: '#f1f6fa', land3: '#c5d6e4', cover: '#cfdde8', field: '#dbe6ee', road: '#c8d2da', pad: '#aeb8c0', pad2: '#96a1ab', rockS: '#7e8fa3', rockT: '#ffffff', rockF: '#5f6f82', trunk: '#6a5141', leaf: '#3f7067', tip: '#f8fcff', snow: '#ffffff', blue: '#c3d7e8', ice: '#bfe3ee', ice2: '#e9f8fb', bag: '#8d9aa0', bagT: '#e6eef3' });
    const fir = { trunk: c.trunk, leaf: c.leaf, tip: c.tip }, stone = { side: c.rockS, top: c.rockT, foot: c.rockF };
    return {
      c, dab: [0.6, 1.5, 0.03], horizon: '#dbe8f1', sky: '#bcd8f3', bounce: '#c5d3e2', sun: '#fff1da', sunI: 2.65, hemiI: 1.95, sunDir: [-0.72, 0.92, 0.5], clouds: 0.07, snowfall: true,
      water: { deep: '#2f86a6', shallow: '#8fd0de', foam: '#ffffff' }, level: -0.3,
      pool: (x, z) => { let b = -9; for (const [px, pz, rx, rz] of [[4, -12.6, 6, 2.8], [-16.8, 6.2, 3.2, 4], [15.5, 9.5, 4.2, 3], [-3.5, 12.6, 5, 2.6], [18.5, -5, 3, 3.6], [-14.5, -11, 3.4, 2.6]]) { const q = Math.hypot((x - px) / rx, (z - pz) / rz); b = Math.max(b, (1 - q) * Math.min(rx, rz) + (noise(x * 0.9, z * 0.9, 4) - 0.5) * 0.9); } return b; },
      height: (x, z, d) => smooth(1.4, 5, d) * fbm(x * 0.16, z * 0.16, 35) * 0.9 + smooth(5, 15, d) * fbm(x * 0.1, z * 0.1, 39) * 3.4,
      ground: (x, z, h, k) => { const n = fbm(x * 0.2, z * 0.2, 81); return shade(mix(mix(c.land, c.land2, smooth(0.35, 0.6, n)), c.land3, smooth(0.6, 0.78, n) * 0.6), 0.96 + k * 0.07); },
      detail(g, x, z, rng) { if (rng() < 0.6) drift(g, x, z, 0, rng.range(0.2, 0.32), 0.07, rng.range(-0.3, 0.3), rng, c); else rock(g, x, z, 0, 0.1, 0.12, rng, stone); },
      rock: (g, x, z, y, r, h, rng) => rock(g, x, z, y, r, h, rng, stone),
      cover(g, x, z, rng) { around(x, z, rng, 8, (px, pz, back, a, i) => { if (back > 0.5 && i % 4 !== 3) pine(g, px, pz, 0, 0.5 + back * 0.24, rng, fir, 1); else if (i % 2) drift(g, px, pz, 0, 0.36, 0.2, a + 1.57, rng, c); else pine(g, px, pz, 0, 0.36, rng, fir, 1); }); },
      floes: true,
      props(g, x, z, y, d, cap, rng) {
        const n = noise(x * 0.2, z * 0.2, 91), r = rng(), s = Math.min(1.35, cap * 0.62);
        if (n > 0.46 && r < 0.62) { pine(g, x, z, y, Math.max(0.46, s * rng.range(0.75, 1.1)), rng, fir, 1); return 0.74; }
        if (n < 0.34 && r < 0.42) { const w = rng.range(0.35, 0.9); rock(g, x, z, y, w, Math.min(cap, w * rng.range(0.9, 1.5)), rng, stone); return 1.2; }
        if (r < 0.18) { drift(g, x, z, y, rng.range(0.6, 1.1), 0.28, rng.range(-0.4, 0.4), rng, c); return 0.9; }
        return 0;
      },
    };
  })(),

  night: (() => {
    const c = C({ tile: '#9aa6ae', tile2: '#8d9aa4', groove: '#56646f', cliff: '#4f637b', cliffLo: '#2a3648', land: '#56686f', land2: '#64777b', land3: '#4a5b66', cover: '#6d8784', field: '#828f9b', road: '#61758a', pad: '#7f8d9c', pad2: '#69788a', rockS: '#4a5d76', rockT: '#a9c0d8', rockF: '#334257', trunk: '#3d3a3f', leaf: '#2d5557', tip: '#6fa39b', metal: '#2f3a48', bulb: '#ffd48a', wall: '#5a6474', roof: '#39475a', bag: '#6b7580', bagT: '#a3b0bb' });
    const fir = { trunk: c.trunk, leaf: c.leaf, tip: c.tip }, stone = { side: c.rockS, top: c.rockT, foot: c.rockF };
    return {
      c, dab: [1.1, 1.3, 0.05], horizon: '#2b3e55', sky: '#8fb4e6', bounce: '#4a5a70', sun: '#d5e2fb', sunI: 2.45, hemiI: 1.55, sunDir: [0.55, 1.05, 0.55], rim: '#9cc4ff', rimI: 1.5, clouds: 0.1, fireflies: true,
      water: { deep: '#22506f', shallow: '#4c86a0', foam: '#cfe6f6' }, level: -0.3,
      lampSpots: [[-9.9, -7.6], [-3.05, -8.95], [3.05, -8.95], [9.9, -7.6], [-9.9, 7.6], [-3.05, 8.95], [3.05, 8.95], [9.9, 7.6], [-13.5, -1.9], [13.5, -1.9], [-13.5, 3], [13.5, 3]],
      pool: (x, z) => { let b = -9; for (const [px, pz, rx, rz] of [[0.5, -13.4, 9.5, 3], [16.8, 3.5, 3, 4.6], [-17, -4.5, 3, 4.2], [0, 13.2, 5, 2.4]]) { const q = Math.hypot((x - px) / rx, (z - pz) / rz); b = Math.max(b, (1 - q) * Math.min(rx, rz) + (noise(x * 0.8, z * 0.8, 6) - 0.5) * 0.8); } return b; },
      height: (x, z, d) => smooth(1.6, 7, d) * fbm(x * 0.14, z * 0.14, 45) * 1.2 + smooth(6, 15, d) * fbm(x * 0.1, z * 0.1, 49) * 2.4,
      ground: (x, z, h, k) => { const n = fbm(x * 0.2, z * 0.2, 101); return shade(mix(mix(c.land, c.land2, smooth(0.35, 0.6, n)), c.land3, smooth(0.6, 0.78, n) * 0.7), 0.94 + k * 0.1); },
      detail(g, x, z, rng) { if (rng() < 0.5) rock(g, x, z, 0, 0.1, 0.11, rng, stone); else reeds(g, x, z, 0, 0.34, rng, { leaf: c.leaf, tip: c.tip }, 5); },
      rock: (g, x, z, y, r, h, rng) => rock(g, x, z, y, r, h, rng, stone),
      cover(g, x, z, rng) { around(x, z, rng, 8, (px, pz, back, a, i) => { if (back > 0.5 && i % 4 !== 3) pine(g, px, pz, 0, 0.5 + back * 0.24, rng, fir); else shrub(g, px, pz, 0, 0.75, rng, fir); }); },
      props(g, x, z, y, d, cap, rng) {
        const n = noise(x * 0.2, z * 0.2, 111), r = rng(), s = Math.min(1.4, cap * 0.62);
        if (n > 0.44 && r < 0.64) { pine(g, x, z, y, Math.max(0.46, s * rng.range(0.75, 1.1)), rng, fir); return 0.7; }
        if (n < 0.32 && r < 0.4) { const w = rng.range(0.35, 0.85); rock(g, x, z, y, w, Math.min(cap, w * rng.range(0.8, 1.4)), rng, stone); return 1.2; }
        if (r < 0.24) { shrub(g, x, z, y, rng.range(0.7, 1.2), rng, fir); return 0.5; }
        return 0;
      },
    };
  })(),
};
