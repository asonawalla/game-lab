// Buildings, gantries, vehicles and aircraft of a site, merged into one mesh (one draw call) from structures.js,
// plus the living things (life.js) and the plants (flora.js).
import * as THREE from 'three';
import { geoToWorld, worldToGeo } from './sites.js';
import { buildStructures, convoy } from './structures.js';
import { SHOULDER_W } from './ground.js';
import { SHADE_GLSL, shadedUniforms } from './shade.js';
import { detailTexture } from './detail.js';
import { sliced } from './sliced.js';
import { createFlora } from './flora.js';
import { createLife } from './life.js';
import { LIGHTS, BLINK, OMNI, BEACON, COOL, RED, BLUE, WHITE, SODIUM } from './lights.js';

const rgb = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }; // linear
const PAINT = {
  white: rgb('#dcdad2'), offwhite: rgb('#c9c6bc'), grey: rgb('#8f9294'), dark: rgb('#4a4f54'), black: rgb('#1d1f22'), glass: rgb('#26333b'), concrete: rgb('#a8a296'), steel: rgb('#7f868c'), rust: rgb('#7d4a36'),
  red: rgb('#a8261d'), blue: rgb('#24427c'), flagRed: rgb('#a81f2c'), flagBlue: rgb('#1f2d5c'), yellow: rgb('#c79a1b'), lime: rgb('#a3b13a'), orange: rgb('#c4511d'), tan: rgb('#b8a37e'), sandy: rgb('#cbb893'), roof: rgb('#9a978d'), silver: rgb('#b9bcc0'), green: rgb('#54603f'), tyre: rgb('#1a1a1b'), wood: rgb('#7d6a50'),
  granite: rgb('#6d6a68'), polished: rgb('#2b2a2c'), pane: rgb('#10181d'), stripe: rgb('#d9dccb'), lampRed: rgb('#d8231a'), lampAmber: rgb('#e88a12'),
};
const TINTS = { ksc: ['white', 'offwhite', 'concrete', 'grey', 'offwhite'], edw: ['offwhite', 'tan', 'sandy', 'concrete', 'grey'], wsh: ['white', 'tan', 'offwhite', 'sandy', 'grey'] };

/** Growing triangle soup in world coordinates with a movable local frame. */
class Mesher {
  constructor() { this.p = []; this.n = []; this.c = []; this.e = []; this.i = []; this.at(0, 0, 0, 0); this.flood = 0; this.win = 0; }
  frame(x, z, yaw) { return this.at(x, 0, z, yaw); }
  /** Local frame: origin x,y,z; yaw as three's rotation.y. */
  at(x, y, z, yaw) { this.ox = x; this.oy = y; this.oz = z; this.cy = Math.cos(yaw); this.sy = Math.sin(yaw); return this; }
  vert(x, y, z, nx, ny, nz, c) {
    const { cy, sy } = this;
    this.p.push(this.ox + x * cy + z * sy, this.oy + y, this.oz - x * sy + z * cy); this.n.push(nx * cy + nz * sy, ny, -nx * sy + nz * cy);
    this.c.push(c[0], c[1], c[2]); this.e.push(this.flood, this.win); return this.p.length / 3 - 1;
  }
  quad(a, b, c, d, col) { // counter-clockwise from outside
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2]; // diagonals: survives a collapsed edge
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i = this.vert(...a, nx, ny, nz, col); this.vert(...b, nx, ny, nz, col); this.vert(...c, nx, ny, nz, col); this.vert(...d, nx, ny, nz, col);
    this.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Box standing on y0. top = roof colour (null to leave open), bottom faces are never seen. */
  box(x, y0, z, w, h, d, col, top = col) {
    const a = x - w / 2, b = x + w / 2, e = z - d / 2, f = z + d / 2, t = y0 + h;
    this.quad([a, y0, f], [b, y0, f], [b, t, f], [a, t, f], col); this.quad([b, y0, e], [a, y0, e], [a, t, e], [b, t, e], col);
    this.quad([b, y0, f], [b, y0, e], [b, t, e], [b, t, f], col); this.quad([a, y0, e], [a, y0, f], [a, t, f], [a, t, e], col);
    if (top) this.quad([a, t, f], [b, t, f], [b, t, e], [a, t, e], top);
    if (y0 > 1.5) this.quad([a, y0, e], [b, y0, e], [b, y0, f], [a, y0, f], col);
  }
  /** Tapered cylinder / cone. */
  cyl(x, y0, z, r0, r1, h, col, seg = 10, cap = true) {
    for (let k = 0; k < seg; k++) {
      const a = k / seg * 6.28318, b = (k + 1) / seg * 6.28318, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), s = (r0 - r1) / h;
      const i = this.vert(x + ca * r0, y0, z + sa * r0, ca, s, sa, col); this.vert(x + cb * r0, y0, z + sb * r0, cb, s, sb, col); this.vert(x + cb * r1, y0 + h, z + sb * r1, cb, s, sb, col); this.vert(x + ca * r1, y0 + h, z + sa * r1, ca, s, sa, col);
      this.i.push(i, i + 2, i + 1, i, i + 3, i + 2);
      if (cap && r1 > 0.05) { const j = this.vert(x, y0 + h, z, 0, 1, 0, col); this.vert(x + ca * r1, y0 + h, z + sa * r1, 0, 1, 0, col); this.vert(x + cb * r1, y0 + h, z + sb * r1, 0, 1, 0, col); this.i.push(j, j + 2, j + 1); }
    }
  }
  /** Road wheel at the outer face x, axle across the vehicle, side = which way the hub looks. */
  wheel(x, y, z, r, w, side, tyre, hub, seg = 12) {
    const a = x - side * w / 2, b = x + side * w / 2, at = (t, q) => [q, y + Math.sin(t) * r, z + Math.cos(t) * r];
    for (let k = 0; k < seg; k++) {
      const s = k / seg * 6.28318, t = (k + 1) / seg * 6.28318, cs = Math.cos(s), ss = Math.sin(s), ct = Math.cos(t), st = Math.sin(t), o = side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      let i = this.vert(...at(s, b), 0, ss, cs, tyre); this.vert(...at(s, a), 0, ss, cs, tyre); this.vert(...at(t, a), 0, st, ct, tyre); this.vert(...at(t, b), 0, st, ct, tyre); for (const j of o) this.i.push(i + j);
      const ring = (r0, r1, c) => { i = this.vert(b, y + ss * r0, z + cs * r0, side, 0, 0, c); this.vert(b, y + ss * r1, z + cs * r1, side, 0, 0, c); this.vert(b, y + st * r1, z + ct * r1, side, 0, 0, c); this.vert(b, y + st * r0, z + ct * r0, side, 0, 0, c); for (const j of o) this.i.push(i + (j === 1 ? 3 : j === 3 ? 1 : j)); };
      ring(0, r * 0.56, hub); ring(r * 0.56, r, tyre);
      i = this.vert(a, y, z, -side, 0, 0, tyre); this.vert(a, y + ss * r, z + cs * r, -side, 0, 0, tyre); this.vert(a, y + st * r, z + ct * r, -side, 0, 0, tyre); this.i.push(i, side > 0 ? i + 1 : i + 2, side > 0 ? i + 2 : i + 1); // back of the wheel, seen under the vehicle
    }
  }
  ball(x, y, z, r, col, seg = 10, rows = 6) {
    const base = this.p.length / 3;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) { const b = j / rows * Math.PI, a = i / seg * 6.28318, s = Math.sin(b), nx = Math.cos(a) * s, ny = Math.cos(b), nz = Math.sin(a) * s; this.vert(x + nx * r, y + ny * r, z + nz * r, nx, ny, nz, col); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const k = base + j * (seg + 1) + i; this.i.push(k, k + 1, k + seg + 1, k + 1, k + seg + 2, k + seg + 1); }
  }
  /** Gable or barrel roof over a w x d footprint, ridge along z. */
  roof(x, y0, z, w, d, rise, col, end, round = 1) {
    const n = round ? 8 : 2, P = (k) => { const t = k / n; return round ? [x - Math.cos(t * Math.PI) * w / 2, y0 + Math.sin(t * Math.PI) * rise] : [x + (t - 0.5) * w, y0 + (t === 0.5 ? rise : 0)]; };
    for (let k = 0; k < n; k++) {
      const [ax, ay] = P(k), [bx, by] = P(k + 1), e = z - d / 2, f = z + d / 2;
      this.quad([ax, ay, f], [bx, by, f], [bx, by, e], [ax, ay, e], col);
      this.quad([ax, y0, f], [bx, y0, f], [bx, by, f], [ax, ay, f], end); this.quad([bx, y0, e], [ax, y0, e], [ax, ay, e], [bx, by, e], end);
    }
  }
  /** A painted wall without overlapping faces: rectangles [u0,u1,v0,v1,colour] in wall metres, later ones on top. put(u,v) -> point. */
  wall(u0, u1, v0, v1, base, rects, put) {
    const us = new Set([u0, u1]), vs = new Set([v0, v1]);
    for (const r of rects) { for (const q of [r[0], r[1]]) if (q > u0 && q < u1) us.add(q); for (const q of [r[2], r[3]]) if (q > v0 && q < v1) vs.add(q); }
    const U = [...us].sort((a, b) => a - b), V = [...vs].sort((a, b) => a - b);
    for (let j = 0; j + 1 < V.length; j++) {
      const m = (V[j] + V[j + 1]) / 2, at = (c) => { let col = base; for (const r of rects) if (c > r[0] && c < r[1] && m > r[2] && m < r[3]) col = r[4]; return col; };
      for (let i = 0; i + 1 < U.length;) { // join equal neighbours
        const col = at((U[i] + U[i + 1]) / 2); let k = i + 1; while (k + 1 < U.length && at((U[k] + U[k + 1]) / 2) === col) k++;
        this.quad(put(U[i], V[j]), put(U[k], V[j]), put(U[k], V[j + 1]), put(U[i], V[j + 1]), col); i = k;
      }
    }
  }
  /** Open steelwork: four legs and rungs. */
  lattice(x, y0, z, w, d, h, col, bays, t = 0.8) {
    for (const a of [-1, 1]) for (const b of [-1, 1]) this.box(x + a * w / 2, y0, z + b * d / 2, t, h, t, col);
    for (let k = 1; k <= bays; k++) { const y = y0 + h * k / bays - t; for (const b of [-1, 1]) { this.box(x, y, z + b * d / 2, w, t, t * 0.7, col); this.box(x + b * w / 2, y, z, t * 0.7, t, d, col); } }
  }
  /** Everything so far as plain arrays: {position, normal, color, aE, index}. */
  arrays() { return { position: new Float32Array(this.p), normal: new Float32Array(this.n), color: new Float32Array(this.c), aE: new Float32Array(this.e), index: this.p.length / 3 > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i) }; }
}

/** The flag as wall rectangles, hung vertically: canton at the upper left, stripes running down. */
function flagRects(u, v, w, h) {
  const out = [], P = PAINT;
  for (let k = 0; k < 13; k++) out.push([u + w * k / 13, u + w * (k + 1) / 13, v, v + h, k % 2 ? P.white : P.flagRed]);
  const cw = w * 7 / 13, ch = h * 0.4; out.push([u, u + cw, v + h - ch, v + h, P.flagBlue]);
  for (let r = 0; r < 9; r++) for (let c = 0; c < (r % 2 ? 5 : 6); c++) { const x = u + cw * (c + (r % 2 ? 1 : 0.5)) / 6, y = v + h - ch * (r + 0.75) / 9.5, s = cw * 0.026; out.push([x - s, x + s, y - s * 1.3, y + s * 1.3, P.white]); }
  return out;
}

const DRAW = {
  vab(m, s) {
    const P = PAINT, W = s.w, D = 135, zN = -s.d / 2, zS = zN + D, H = s.h; m.flood = 1.9;
    // east and west faces: two high-bay doors each, inverted T's, between white columns and grey louvres
    const face = () => { const r = [];
      for (const c of [-33, 33]) { r.push([c - 29, c + 29, 0, 36, P.grey], [c - 11.5, c + 11.5, 36, 139, P.grey]); for (let y = 8; y < 139; y += 14) r.push([c - (y < 36 ? 29 : 11.5), c + (y < 36 ? 29 : 11.5), y, y + 0.9, P.dark]); r.push([c - 15.5, c - 13.5, 36, 146, P.dark], [c + 13.5, c + 15.5, 36, 146, P.dark]); }
      r.push([-D / 2, -D / 2 + 3, 0, H, P.dark], [D / 2 - 3, D / 2, 0, H, P.dark], [-4, 4, 40, H - 12, P.dark], [-D / 2, D / 2, H - 5, H - 2.4, P.dark]);
      return r; };
    const re = face();
    m.wall(-D / 2, D / 2, 0, H, P.white, re, (u, v) => [W / 2, v, (zN + zS) / 2 - u]);
    m.wall(-D / 2, D / 2, 0, H, P.white, re, (u, v) => [-W / 2, v, (zN + zS) / 2 + u]);
    // south face: the flag on the left; the right-hand panel stays blank
    const south = [[-W / 2, -W / 2 + 3, 0, H, P.dark], [W / 2 - 3, W / 2, 0, H, P.dark], [-W / 2, W / 2, H - 5, H - 2.4, P.dark], [-8, 8, 64, H - 8, P.grey], [-W / 2 + 12, -W / 2 + 14, 64, H - 8, P.grey], [W / 2 - 14, W / 2 - 12, 64, H - 8, P.grey], ...flagRects(-58, 84, 33.5, 64)];
    for (let y = 72; y < H - 10; y += 14) south.push([-8, 8, y, y + 0.9, P.dark]);
    m.wall(-W / 2, W / 2, 0, H, P.white, south, (u, v) => [u, v, zS]);
    const north = [[-W / 2, -W / 2 + 3, 0, H, P.dark], [W / 2 - 3, W / 2, 0, H, P.dark], [-W / 2, W / 2, H - 5, H - 2.4, P.dark]]; for (let u = -54; u <= 54; u += 27) north.push([u - 5, u + 5, 12, H - 14, P.grey]);
    m.wall(-W / 2, W / 2, 0, H, P.white, north, (u, v) => [-u, v, zN]);
    m.quad([-W / 2, H, zS], [W / 2, H, zS], [W / 2, H, zN], [-W / 2, H, zN], P.roof);
    for (const x of [-48, -16, 16, 48]) m.box(x, H, (zN + zS) / 2, 9, 3, 70, P.grey, P.roof);
    // low bay
    const LH = 64, LW = 135, zE = s.d / 2, low = []; for (let u = -LW / 2 + 9; u < LW / 2 - 6; u += 15) low.push([u, u + 7, 6, LH - 12, P.grey]);
    m.wall(-LW / 2, LW / 2, 0, LH, P.white, [...low, [-LW / 2, LW / 2, LH - 4, LH - 2, P.dark]], (u, v) => [u, v, zE]);
    for (const k of [-1, 1]) m.wall(-(zE - zS) / 2, (zE - zS) / 2, 0, LH, P.white, [[-26, 26, 6, LH - 14, P.grey], [-1, 1, 0, LH, P.white], [-50, 50, LH - 4, LH - 2, P.dark]], (u, v) => [k * LW / 2, v, (zE + zS) / 2 - k * u]);
    m.quad([-LW / 2, LH, zE], [LW / 2, LH, zE], [LW / 2, LH, zS], [-LW / 2, LH, zS], P.roof);
  },
  lcc(m, s) {
    const P = PAINT, bands = (h) => [[-h + 4, h - 4, 12, 20, P.glass], [-h + 4, h - 4, 4, 7, P.glass]]; m.flood = 0.7;
    for (const k of [-1, 1]) { m.wall(-s.d / 2, s.d / 2, 0, s.h, P.white, k > 0 ? bands(s.d / 2) : [], (u, v) => [k * s.w / 2, v, -k * u]); m.wall(-s.w / 2, s.w / 2, 0, s.h, P.white, [], (u, v) => [k * u, v, k * s.d / 2]); }
    m.quad([-s.w / 2, s.h, s.d / 2], [s.w / 2, s.h, s.d / 2], [s.w / 2, s.h, -s.d / 2], [-s.w / 2, s.h, -s.d / 2], P.roof); m.box(-4, s.h, 0, 14, 4, 26, P.offwhite);
  },
  opf(m, s) { const P = PAINT; m.flood = 0.55; m.box(0, 0, 0, s.w * 0.62, s.h, s.d * 0.62, P.white, P.roof); m.box(s.w * 0.4, 0, 0, s.w * 0.2, s.h * 0.45, s.d * 0.8, P.offwhite, P.roof); m.box(-s.w * 0.4, 0, 0, s.w * 0.2, s.h * 0.4, s.d * 0.7, P.offwhite, P.roof); m.box(0, 0, s.d * 0.4, s.w * 0.5, s.h * 0.55, s.d * 0.18, P.grey, P.roof); },
  mlp(m, s) { const P = PAINT; m.flood = 0.4; for (const a of [-1, 0, 1]) for (const b of [-1, 1]) m.box(b * s.w * 0.36, 0, a * s.d * 0.38, 3, 7, 3, P.grey); m.box(0, 7, 0, s.w, 7.6, s.d, P.steel, P.grey); m.box(-6, 14.6, -4, 7, 5, 6, P.dark); },
  mdd(m, s) { // two towers with service platforms and the great overhead sling beam
    const P = PAINT; m.flood = 0.9; const h = s.h;
    for (const a of [-1, 1]) { m.lattice(a * (s.w / 2 - 4), 0, 0, 8, 16, h, P.steel, 7, 0.75); for (const y of [9, 17, 25]) m.box(a * (s.w / 2 - 4), y, 0, 8.4, 0.5, 19, P.grey); }
    for (const z of [-4, 4]) m.box(0, h - 3.4, z, s.w + 6, 3, 1.4, P.steel); for (let x = -18; x <= 18; x += 9) m.box(x, h - 3.4, 0, 0.8, 2.4, 9, P.steel); m.box(0, h - 7.5, 0, 14, 1.2, 6, P.yellow);
  },
  tower(m, s) { const P = PAINT, r = s.w / 2; m.flood = 0.6; m.box(0, 0, 0, r * 1.15, s.h * 0.78, r * 1.15, P.offwhite); m.box(0, s.h * 0.7, 0, r * 1.7, s.h * 0.08, r * 1.7, P.concrete); m.cyl(0, s.h * 0.78, 0, r * 0.95, r * 1.2, s.h * 0.12, P.glass, 8); m.cyl(0, s.h * 0.9, 0, r * 1.3, r * 1.2, 0.9, P.white, 8); m.box(0, s.h * 0.9 + 0.9, 0, 0.25, s.h * 0.1, 0.25, P.steel); m.box(r * 2, 0, r, r * 3, 4.2, r * 3, P.offwhite, P.roof); },
  pad(m) {
    const P = PAINT; m.flood = 1.7;
    m.box(0, 0, 0, 44, 12, 88, P.concrete); // hardstand, with sloping shoulders
    for (const a of [-1, 1]) m.quad(...(a > 0 ? [[22, 12, 44], [60, 0, 44], [60, 0, -44], [22, 12, -44]] : [[-60, 0, 44], [-22, 12, 44], [-22, 12, -44], [-60, 0, -44]]), P.concrete);
    m.lattice(-13, 12, -10, 12, 12, 75, P.steel, 12, 1.0); for (let y = 24; y < 86; y += 12.5) m.box(-13, y, -10, 12, 0.6, 12, P.grey); m.box(-13, 87, -10, 1.6, 24, 1.6, P.white);
    m.box(-24, 26, 14, 15, 34, 24, P.rust, P.grey); m.box(-24, 12, 24, 3, 14, 3, P.steel); m.box(-10, 58, 0, 10, 2, 14, P.steel);
    m.cyl(68, 0, -58, 5, 3.2, 74, P.white, 10); m.ball(68, 80, -58, 9, P.white, 10, 6); m.ball(-96, 13, -76, 10.5, P.white, 12, 7); m.ball(100, 13, 72, 10.5, P.white, 12, 7);
  },
  gantry(m, s) { const P = PAINT; m.flood = 0.9; m.lattice(0, 0, 0, s.w, s.d, s.h, P.steel, 9, 1.1); m.box(0, 0, s.d, s.w * 0.4, s.h * 0.7, s.d * 0.3, P.grey); for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(a * 55, 0, b * 55, 1.3, s.h * 1.5, 1.3, P.steel); m.ball(-90, 9, 60, 8, P.white, 8, 5); },
  lighthouse(m, s) { const P = PAINT; m.flood = 0.3; for (let k = 0; k < 6; k++) m.cyl(0, k * 7, 0, 4.6 - k * 0.42, 4.2 - k * 0.42, 7, k % 2 ? P.black : P.white, 10, false); m.cyl(0, 42, 0, 1.7, 1.7, 3, P.glass, 8); m.cyl(0, 45, 0, 2, 0.2, 2, P.black, 8); },
  hangar(m, s) {
    const P = PAINT, wall = P[TINTS[m.site][s.tint % 5]], n = 6, r = []; m.flood = 0.45;
    for (let k = 0; k < n; k++) r.push([-s.w * 0.44 + k * s.w * 0.88 / n + 0.4, -s.w * 0.44 + (k + 1) * s.w * 0.88 / n - 0.4, 0, s.h * 0.62, k % 2 ? P.grey : P.offwhite]);
    const h = s.h * 0.72; m.wall(-s.w / 2, s.w / 2, 0, h, wall, r, (u, v) => [-u, v, -s.d / 2]); m.wall(-s.w / 2, s.w / 2, 0, h, wall, [], (u, v) => [u, v, s.d / 2]);
    for (const k of [-1, 1]) m.wall(-s.d / 2, s.d / 2, 0, h, wall, [[-s.d * 0.4, s.d * 0.4, h * 0.7, h * 0.82, P.glass]], (u, v) => [k * s.w / 2, v, -k * u]);
    m.roof(0, h, 0, s.w, s.d, s.h * 0.28, P.roof, wall, s.tint % 2);
    m.box(s.w * 0.56, 0, 0, s.w * 0.12, h * 0.36, s.d * 0.8, wall, P.roof);
  },
  radome(m, s) { m.flood = 0.3; m.cyl(0, 0, 0, s.w * 0.3, s.w * 0.3, s.h - s.w * 0.8, PAINT.concrete, 8); m.ball(0, s.h - s.w * 0.48, 0, s.w / 2, PAINT.white, 12, 8); },
  tank(m, s) { m.flood = 0.2; for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(a * s.w * 0.33, 0, b * s.w * 0.33, 0.6, s.h * 0.7, 0.6, PAINT.steel); m.cyl(0, s.h * 0.66, 0, s.w * 0.5, s.w * 0.5, s.h * 0.26, PAINT.white, 12); m.cyl(0, s.h * 0.92, 0, s.w * 0.5, 0.2, s.h * 0.08, PAINT.offwhite, 12); },
  shed(m, s) { const c = PAINT[TINTS[m.site][s.tint % 5]]; m.flood = 0.25; m.box(0, 0, 0, s.w, s.h * 0.75, s.d, c, null); m.roof(0, s.h * 0.75, 0, s.w, s.d, s.h * 0.25, s.tint % 2 ? PAINT.roof : PAINT.grey, c, 0); },
  box(m, s) { const c = PAINT[TINTS[m.site][s.tint % 5]]; m.flood = 0.22; m.win = s.h > 5 ? 1 : 0; m.box(0, 0, 0, s.w, s.h, s.d, c, PAINT.roof); m.win = 0; if (s.w > 24) m.box(s.w * 0.18, s.h, -s.d * 0.1, s.w * 0.22, 2.2, s.d * 0.24, PAINT.grey); },
};

// ---- things parked beside the runway ---------------------------------------------------------------------------------
// Local frame of a vehicle: x across, nose toward -z. The camera stands among them when the wheels have stopped.
function truck(m, x, z, yaw, kind) {
  const P = PAINT; m.frame(x, z, yaw);
  const wheels = (half, r, at, w = 0.32) => { for (const s of [-1, 1]) for (const b of at) m.wheel(s * half, r, b, r, w, s, P.tyre, P.grey); };
  /** Painted shell from zf (front) to zb: side = [z0, z1, y0, y1, colour] on both flanks, front and back = [x0, x1, y0, y1, colour]. */
  const shell = (w, y0, y1, zf, zb, col, top, side = [], front = [], back = []) => {
    const h = w / 2;
    m.wall(-zb, -zf, y0, y1, col, side.map((r) => [-r[1], -r[0], r[2], r[3], r[4]]), (u, v) => [h, v, -u]); m.wall(zf, zb, y0, y1, col, side, (u, v) => [-h, v, u]);
    m.wall(-h, h, y0, y1, col, front, (u, v) => [-u, v, zf]); m.wall(-h, h, y0, y1, col, back, (u, v) => [u, v, zb]);
    if (top) m.quad([-h, y1, zb], [h, y1, zb], [h, y1, zf], [-h, y1, zf], top);
  };
  /** Glass house: narrower at the top, windscreen and rear window raked. */
  const cabin = (w, y0, y1, zf, zb, rakeF, rakeB, roof, inset = 0.12) => {
    const h = w / 2, k = h - inset, f = zf + rakeF, b = zb - rakeB, G = P.pane;
    m.quad([h, y0, zb], [h, y0, zf], [k, y1, f], [k, y1, b], G); m.quad([-h, y0, zf], [-h, y0, zb], [-k, y1, b], [-k, y1, f], G);
    m.quad([h, y0, zf], [-h, y0, zf], [-k, y1, f], [k, y1, f], G); m.quad([-h, y0, zb], [h, y0, zb], [k, y1, b], [-k, y1, b], G);
    m.box(0, y1, (f + b) / 2, 2 * k + 0.06, 0.09, b - f + 0.1, roof);
  };
  const beacons = (y, at, w, a, b) => { m.box(0, y, at, w, 0.07, 0.34, P.dark); const f = m.flood; m.flood = 5; for (const s of [-1, 1]) m.box(s * w * 0.29, y + 0.07, at, w * 0.4, 0.15, 0.27, s < 0 ? a : b); m.flood = f; };
  const lamps = (half, y, at) => { const f = m.flood; m.flood = 3; for (const s of [-1, 1]) m.box(s * half, y, at, 0.34, 0.17, 0.05, P.white); m.flood = f; };
  if (kind === 'van') { // the silver crew van
    shell(2.45, 0.55, 1.75, -3.7, 3.8, P.silver, null, [[-3.7, 3.8, 1.02, 1.12, P.blue], [0.2, 0.26, 0.6, 1.75, P.dark], [1.3, 1.36, 0.6, 1.75, P.dark]], [[-0.8, 0.8, 0.75, 1.1, P.dark]], [[-0.75, 0.75, 0.7, 1.7, P.offwhite]]);
    shell(2.45, 1.75, 2.45, -2.5, 3.8, P.silver, null, [[-2.2, -0.9, 1.85, 2.36, P.pane], [-0.7, 0.1, 1.85, 2.36, P.pane], [1.5, 2.4, 1.85, 2.36, P.pane], [2.6, 3.5, 1.85, 2.36, P.pane]], [], [[-0.7, 0.7, 1.9, 2.36, P.pane]]);
    m.quad([1.225, 1.75, -3.7], [-1.225, 1.75, -3.7], [-1.225, 2.45, -2.5], [1.225, 2.45, -2.5], P.pane); for (const s of [-1, 1]) m.quad(...(s > 0 ? [[1.225, 1.75, -2.5], [1.225, 1.75, -3.7], [1.225, 2.45, -2.5], [1.225, 2.45, -2.5]] : [[-1.225, 1.75, -3.7], [-1.225, 1.75, -2.5], [-1.225, 2.45, -2.5], [-1.225, 2.45, -2.5]]), P.silver);
    m.roof(0, 2.45, 0.65, 2.45, 6.3, 0.42, P.white, P.silver); m.box(0, 2.86, 1.6, 0.8, 0.26, 1.0, P.offwhite); lamps(0.95, 0.85, -3.72); wheels(1.12, 0.42, [-2.35, 2.35]);
  } else if (kind === 'fire') {
    const S = P.stripe;
    shell(2.95, 0.95, 3.15, -2.3, 5.0, P.lime, P.offwhite, [[-2.3, 5.0, 1.55, 1.75, S], [-1.7, -0.4, 1.95, 2.95, P.silver], [-0.2, 1.1, 1.95, 2.95, P.silver], [1.3, 2.6, 1.95, 2.95, P.silver], [2.8, 4.6, 1.95, 2.95, P.dark]], [], [[-1.1, 1.1, 1.2, 2.9, P.dark], [-1.475, 1.475, 1.55, 1.75, S]]);
    shell(2.95, 0.85, 1.85, -5.1, -2.3, P.lime, null, [[-5.1, -2.3, 1.55, 1.75, S]], [[-1.2, 1.2, 1.0, 1.35, P.dark], [-1.475, 1.475, 1.55, 1.75, S]]); cabin(2.95, 1.85, 3.2, -5.1, -2.3, 0.35, 0, P.lime, 0.1);
    m.cyl(0, 3.28, -3.2, 0.32, 0.26, 0.3, P.silver, 8); m.box(0, 3.5, -3.95, 0.2, 0.2, 1.5, P.dark); beacons(3.29, -4.45, 2.2, P.lampRed, P.lampRed); lamps(1.1, 1.38, -5.12); // the big water cannon on the roof
    m.box(1.2, 3.15, 1.6, 0.35, 0.16, 4.6, P.silver); wheels(1.32, 0.66, [-3.65, 1.7, 3.35], 0.45);
  } else if (kind === 'purge') { // the big purge and coolant transporters with their raised ducts
    shell(3.0, 1.35, 4.15, -3.2, 7.8, P.white, P.offwhite, [[-3.2, 7.8, 2.1, 2.45, P.orange], [-2.7, -0.5, 2.7, 3.8, P.grey], [0.4, 1.6, 1.5, 3.9, P.offwhite], [3.2, 5.4, 2.7, 3.8, P.grey], [6.0, 7.2, 1.5, 3.9, P.offwhite]], [], [[-1.2, 1.2, 1.5, 3.9, P.offwhite], [-0.03, 0.03, 1.5, 3.9, P.dark]]);
    m.box(0, 0.85, 1.8, 1.1, 0.5, 12.0, P.dark); shell(2.6, 0.7, 1.95, -6.4, -3.6, P.white, null, [[-5.0, -4.95, 0.8, 1.95, P.grey]], [[-1.0, 1.0, 0.85, 1.6, P.dark]]); cabin(2.6, 1.95, 3.15, -6.2, -3.6, 0.45, 0, P.white, 0.14);
    beacons(3.24, -5.0, 1.3, P.lampAmber, P.lampAmber); lamps(0.98, 1.1, -6.42); m.box(1.0, 4.15, 5.0, 0.7, 4.7, 0.7, P.steel); m.box(0.1, 8.5, 5.0, 2.7, 0.7, 0.7, P.steel); m.cyl(-1.1, 7.2, 5.0, 0.30, 0.34, 1.35, P.dark, 8); m.box(1.0, 5.6, 4.1, 0.14, 0.14, 2.2, P.yellow); // sling, elbow and hose
    wheels(1.22, 0.52, [-5.3], 0.36); wheels(1.32, 0.52, [-3.1, 4.6, 5.8, 7.0], 0.42);
  } else if (kind === 'stairs') {
    shell(2.3, 0.6, 1.25, -3.5, 3.6, P.white, P.grey, [[-3.5, 3.6, 0.75, 0.85, P.blue]], [[-0.8, 0.8, 0.7, 1.0, P.dark]]); cabin(2.2, 1.25, 2.15, -3.3, -1.7, 0.5, 0.05, P.white);
    for (const s of [-1, 1]) { m.quad([s * 1.0 + 0.05, 1.25, 3.3], [s * 1.0 + 0.05, 5.7, -1.4], [s * 1.0 - 0.05, 5.7, -1.4], [s * 1.0 - 0.05, 1.25, 3.3], P.steel); for (let k = 0; k <= 5; k++) m.box(s, 1.35 + k * 0.87, 3.1 - k * 0.94, 0.05, 1.0, 0.05, P.yellow); }
    for (let k = 0; k < 14; k++) m.box(0, 1.35 + k * 0.32, 3.15 - k * 0.338, 1.95, 0.06, 0.3, P.grey);
    for (const s of [-1, 1]) { const a = [s, 2.35, 3.1], b = [s, 6.72, -1.6]; m.quad(a, b, [b[0], b[1] + 0.07, b[2]], [a[0], a[1] + 0.07, a[2]], P.yellow); m.quad([a[0], a[1] + 0.07, a[2]], [b[0], b[1] + 0.07, b[2]], b, a, P.yellow); m.box(s * 0.9, 1.25, -1.5, 0.12, 4.5, 0.12, P.steel); }
    m.box(0, 5.72, -2.1, 2.1, 0.12, 1.6, P.grey); for (const s of [-1, 1]) m.box(s, 5.84, -2.1, 0.05, 1.0, 1.6, P.pane); beacons(2.24, -2.4, 1.1, P.lampAmber, P.lampAmber); lamps(0.88, 0.95, -3.52); wheels(1.02, 0.42, [-2.35, 2.35]);
  } else {
    shell(1.95, 0.48, 1.22, -2.45, 2.4, P.white, P.white, [[-0.55, -0.51, 0.5, 1.22, P.grey], [0.5, 0.54, 0.5, 1.22, P.grey], [-2.45, 2.4, 0.8, 0.88, P.blue]], [[-0.6, 0.6, 0.64, 0.95, P.dark]], [[-0.95, -0.7, 0.85, 1.12, P.red], [0.7, 0.95, 0.85, 1.12, P.red]]); cabin(1.9, 1.22, 1.95, -1.25, 2.3, 0.6, 0.2, P.white, 0.14);
    beacons(2.04, 0.1, 1.15, P.lampAmber, P.lampAmber); lamps(0.74, 0.88, -2.47); wheels(0.88, 0.39, [-1.55, 1.5], 0.27);
  }
}
function t38(m, x, z, yaw) { // white and blue, nose gear leg and all
  const P = PAINT; m.frame(x, z, yaw);
  const ring = (z0, r0, h0, z1, r1, h1, c) => { for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28318, b = (k + 1) / 8 * 6.28318, p = (t, r, h, q) => [Math.cos(t) * r, h + Math.sin(t) * r * 0.95, q]; m.quad(p(a, r0, h0, z0), p(b, r0, h0, z0), p(b, r1, h1, z1), p(a, r1, h1, z1), c); } };
  ring(-7.0, 0.05, 1.45, -4.6, 0.42, 1.6, P.white); ring(-4.6, 0.42, 1.6, -1.5, 0.62, 1.75, P.white); ring(-1.5, 0.62, 1.75, 3.6, 0.66, 1.65, P.white); ring(3.6, 0.66, 1.65, 6.0, 0.45, 1.6, P.steel);
  ring(-4.2, 0.1, 2.0, -3.0, 0.36, 2.25, P.glass); ring(-3.0, 0.36, 2.25, -0.8, 0.2, 2.2, P.glass);
  const slab = (a, b, c, d, col) => { m.quad(a, b, c, d, col); m.quad(d, c, b, a, col); };
  for (const s of [-1, 1]) { slab([s * 0.6, 1.4, -0.6], [s * 3.85, 1.4, 2.1], [s * 3.85, 1.4, 2.9], [s * 0.6, 1.4, 2.6], P.white); slab([s * 0.5, 1.5, 4.3], [s * 2.15, 1.45, 5.4], [s * 2.15, 1.45, 6.0], [s * 0.5, 1.5, 5.9], P.white); m.box(s * 1.3, 0, 1.6, 0.18, 1.4, 0.4, P.tyre); }
  slab([0, 2.2, 3.0], [0, 2.1, 5.9], [0, 4.0, 6.4], [0, 4.0, 5.4], P.blue); slab([0, 1.75, -4.6], [0, 1.95, -4.6], [0, 2.3, 3.0], [0, 2.2, 3.0], P.blue); m.box(0, 0, -4.0, 0.14, 1.2, 0.34, P.tyre);
}

/** Where Atlantis' nose wheel came to rest on 21 July 2011, 11,361 ft down runway 15: the stone stands beside the shoulder. World frame of `runway`, null elsewhere. */
export function plaqueSpot(site, runway, out = {}) {
  if (site.id !== 'ksc') return null;
  const g = worldToGeo(site, site.runways['15'], -(runway.width / 2 + SHOULDER_W + 8), -11361 * 0.3048); return geoToWorld(site, runway, g.e, g.n, out);
}
function plaque(m, x, z) { // rough granite block with a sloping polished face toward the runway; local +x is that way
  const w = 1.25, a = [-0.45, 0.2], b = [0.6, 0.2], c = [0.5, 0.5], d = [-0.25, 1.25]; m.at(x, 0, z, x < 0 ? 0 : Math.PI); m.box(0.05, 0, 0, 2.1, 0.2, 3.3, PAINT.concrete);
  m.quad([b[0], b[1], w], [b[0], b[1], -w], [c[0], c[1], -w], [c[0], c[1], w], PAINT.granite); m.quad([c[0], c[1], w], [c[0], c[1], -w], [d[0], d[1], -w], [d[0], d[1], w], PAINT.polished); m.quad([a[0], a[1], -w], [a[0], a[1], w], [d[0], d[1], w], [d[0], d[1], -w], PAINT.granite);
  for (const s of [-1, 1]) { const P = [a, b, c, d].map(([u, v]) => [u, v, s * w]); if (s > 0) m.quad(P[0], P[1], P[2], P[3], PAINT.granite); else m.quad(P[3], P[2], P[1], P[0], PAINT.granite); }
  for (const [t, l] of [[0.30, 0.8], [0.52, 1.0], [0.72, 0.6]]) { const at = (k) => [c[0] + (d[0] - c[0]) * k + 0.012, c[1] + (d[1] - c[1]) * k + 0.012], p = at(t - 0.045), q = at(t + 0.045); m.quad([p[0], p[1], l], [p[0], p[1], -l], [q[0], q[1], -l], [q[0], q[1], l], PAINT.white); }
}

/** What the lamps of the ball-bar are bolted to: a mast with a crossarm for the white ball, low frames for the red bar. */
function ballBar(m) {
  const { bar, ball } = LIGHTS, P = PAINT, x = ball.x - 0.7, z = -ball.along + 0.12, h = ball.h; m.at(0, 0, 0, 0); // just behind the glass, seen from the approach side
  for (const s of [-1, 1]) m.box(x + s * 0.85, 0, z - 0.2, 0.11, h + 0.1, 0.11, P.offwhite);
  for (const y of [h - 0.09, h * 0.52]) m.box(x, y, z - 0.2, 1.9, 0.1, 0.1, P.offwhite); m.box(x, 0, z - 0.2, 2.4, 0.16, 1.1, P.concrete);
  for (let a = 0; a < 6; a++) { const c = bar.x - a * 4.6 - 0.93, q = -bar.along - 0.16; m.box(c, bar.h - 0.16, q, 2.3, 0.1, 0.1, P.offwhite); for (const s of [-1, 1]) m.box(c + s * 0.95, 0, q, 0.09, bar.h - 0.16, 0.09, P.steel); }
}

function parked(m, site, runway) {
  // world frame directly: beside the active runway, right-hand side, well clear of the shoulder
  m.flood = 0.1; m.win = -1; // -1 = clean paint, no rain streaks
  for (const [kind, x, z, yaw] of convoy(runway)) truck(m, x, z, yaw, kind);
  ballBar(m);
  const stone = plaqueSpot(site, runway); if (stone) plaque(m, stone.x, stone.z);
  const o = { x: 0, z: 0 }, put = (e, n, hdg, f) => { geoToWorld(site, runway, e, n, o); f(o.x, o.z, runway.headingTrue - hdg * Math.PI / 180); };
  if (site.id === 'ksc') { put(1322, -1768, 330, (x, z, y) => t38(m, x, z, y)); put(1306, -1752, 330, (x, z, y) => t38(m, x, z, y)); put(1290, -1738, 330, (x, z, y) => t38(m, x, z, y)); }
  if (site.id === 'edw') for (let k = 0; k < 7; k++) { put(-60 - (k % 2) * 6, 4620 + k * 17, 90, (x, z, y) => t38(m, x, z, y)); if (k < 6) put(-330 + k * 22, 2050 + k * 13.6, 148, (x, z, y) => t38(m, x, z, y)); }
  if (site.id === 'wsh') { put(-1240, -3180, 187, (x, z, y) => t38(m, x, z, y)); put(-1258, -3186, 187, (x, z, y) => t38(m, x, z, y)); }
}

const VERT = /* glsl */`
attribute vec3 color; attribute vec2 aE; varying vec3 vW, vN, vC; varying vec2 vE;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normal; vC = color; vE = aE; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAG = /* glsl */`
varying vec3 vW, vN, vC; varying vec2 vE; uniform sampler2D uDet;
${SHADE_GLSL}
void main() {
  vec3 n = normalize(vN), c = vC; float wall = 1.0 - step(0.7, n.y);
  vec2 q = mix(vW.xz, vec2(dot(vW.xz, vec2(n.z, -n.x)), vW.y), wall); float f = max(fwidth(q.x), fwidth(q.y));
  // weathering: broad stains, rain streaks down the walls, cladding ribs up close
  vec4 a = texture2D(uDet, q / 71.0), b = texture2D(uDet, vec2(q.x / 9.0, q.y / 90.0));
  float worn = 1.0 + 0.22 * (a.r - 0.5) + 0.26 * (b.b - 0.5) * wall; worn *= 1.0 - 0.10 * wall * smoothstep(0.35, 0.05, f) * step(0.82, fract(q.x / 1.2));
  c *= mix(worn, 1.0, step(vE.y, -0.5));
  float lit = 0.0;
  if (vE.y > 0.5 && wall > 0.5) { // offices: ribbon windows, some with the lights on
    vec2 g = vec2(q.x / 3.0, q.y / 3.6), k = abs(fract(g) - 0.5); float w = step(k.x, 0.36) * step(k.y, 0.24) * smoothstep(1.2, 0.3, f);
    float avg = 0.34 * smoothstep(0.3, 1.2, f), on = step(0.62, fract(sin(dot(floor(g), vec2(12.99, 78.23))) * 43758.5));
    c = mix(c, vec3(0.035, 0.050, 0.060), w + avg); lit = (w * on + avg * 0.4) * uNight;
  }
  vec3 rgb = shadeMatt(c, n, vW, mix(1.0, 0.55 + 0.45 * smoothstep(0.0, 6.0, vW.y), wall));
  // building floodlights: strongest near the foot of the wall, thrown upward
  float h = vW.y; rgb += c * vE.x * uNight * uNight * vec3(1.0, 0.93, 0.80) * mix(0.18, 0.24 + 0.85 * exp(-h / 55.0), wall);
  rgb += vec3(1.0, 0.80, 0.50) * lit * 0.55;
  gl_FragColor = vec4(atmApply(rgb, vW), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Is this spot on a concrete runway, its shoulders or its overrun? A taxiway is drawn right up to the centreline, its lamps stop at the edge. */
const onStrip = (site, e, n) => site.strips.some((s) => {
  if (s.style !== 'concrete') return false;
  const x = e - s.e, y = n - s.n, sn = Math.sin(s.heading), cs = Math.cos(s.heading);
  return Math.abs(x * cs - y * sn) < s.width / 2 + SHOULDER_W + 3 && Math.abs(x * sn + y * cs) < s.length / 2 + s.overrun + 10;
});

/** Obstruction, ramp and taxiway lights that belong to structures; handed to createLights as `extra`. */
export function structureLights(site, runway) {
  return (L) => {
    const o = { x: 0, z: 0 }, put = (e, n) => geoToWorld(site, runway, e, n, o);
    for (const s of buildStructures(site)) {
      put(s.e, s.n);
      if (s.kind === 'vab') for (const a of [-1, 1]) for (const b of [-1, 1]) { put(s.e + a * 76, s.n + 42 + b * 64); L.add(o.x, s.h + 3, o.z, RED, BLINK, 5, 0, 0.8); }
      else if (s.kind === 'tower') { L.add(o.x, s.h + 4, o.z, WHITE, BEACON, 40, 0.03, 1.3); L.add(o.x, s.h + 2.5, o.z, RED, OMNI, 0.8); }
      else if (s.kind === 'pad') { for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; put(s.e + Math.cos(a) * 95, s.n + Math.sin(a) * 95); L.add(o.x, 22, o.z, COOL, OMNI, 7); } put(s.e - 13, s.n + 10); L.add(o.x, 112, o.z, RED, BLINK, 4, 0, 1); }
      else if (s.kind === 'gantry') { L.add(o.x, s.h + 2, o.z, RED, BLINK, 4, 0, 0.7); L.add(o.x + 20, 14, o.z, COOL, OMNI, 4); }
      else if (s.kind === 'mdd') for (const a of [-20, 20]) { L.add(o.x + a, s.h + 1, o.z, SODIUM, OMNI, 2.2); L.add(o.x + a, 12, o.z, COOL, OMNI, 1.6); }
      else if (s.kind === 'lighthouse') L.add(o.x, 44, o.z, WHITE, BEACON, 160, 0.0, 0.2);
      else if (s.kind === 'hangar' && Math.abs(o.x) < 9000) { const c = Math.cos(runway.headingTrue - s.heading), k = Math.sin(runway.headingTrue - s.heading); L.add(o.x - k * (s.d / 2 + 2), s.h * 0.7, o.z - c * (s.d / 2 + 2), SODIUM, OMNI, 1.4); }
    }
    for (const r of site.roads) if (r.kind === 'concrete' && runway.style === 'concrete') { // blue taxiway edges
      let carry = 0;
      for (let i = 1; i < r.pts.length; i++) {
        const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], len = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / len, ny = (bx - ax) / len; let s = carry;
        for (; s < len; s += 60) for (const k of [-1, 1]) { const e = ax + (bx - ax) * s / len + nx * k * (r.w / 2 + 2), n = ay + (by - ay) * s / len + ny * k * (r.w / 2 + 2); if (onStrip(site, e, n)) continue; put(e, n); L.add(o.x, 0.4, o.z, BLUE, OMNI, 0.18); }
        carry = s - len;
      }
    }
  };
}

function* solidSteps(site, runway) {
  const m = new Mesher(), o = { x: 0, z: 0 }; m.site = site.id; let k = 0;
  for (const s of buildStructures(site)) { geoToWorld(site, runway, s.e, s.n, o); m.at(o.x, 0, o.z, runway.headingTrue - s.heading); m.flood = 0; m.win = 0; (DRAW[s.kind] || DRAW.box)(m, s); if (++k % 24 === 0) yield; }
  yield; parked(m, site, runway); yield;
  return m.arrays();
}
const solids = []; // the last few places: {key, step, get}
/** Everything built and parked at a place, as plain arrays; step through it ahead of time or just get() it. */
export function solidWork(site, runway) {
  const key = `${site.id}/${runway.id}`; let s = solids.find((x) => x.key === key);
  if (!s) { solids.unshift(s = { key, ...sliced(() => solidSteps(site, runway)) }); solids.length = Math.min(solids.length, 2); }
  return s;
}

export function createProps({ site, runway, env, quality = 'high', maps = null }) {
  const group = new THREE.Group(); group.name = 'props';
  const a = solidWork(site, runway).get(), shape = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['aE', 2]]) shape.setAttribute(name, new THREE.BufferAttribute(a[name], size));
  shape.setIndex(new THREE.BufferAttribute(a.index, 1));
  const solid = new THREE.Mesh(shape, new THREE.ShaderMaterial({ name: 'buildings', vertexShader: VERT, fragmentShader: FRAG, uniforms: shadedUniforms({ uDet: { value: detailTexture(site.id) } }) }));
  solid.frustumCulled = false; solid.matrixAutoUpdate = false; solid.name = 'buildings'; group.add(solid);
  const flora = createFlora({ site, runway, quality, maps }), life = createLife({ site, runway, env, det: detailTexture(site.id) });
  group.add(flora.group, life.group);
  return {
    group, solid, flora, life, gator: life.gator, windsock: life.windsock,
    update(camera, viewState, dt, t) { flora.update(camera); life.update(camera, viewState, dt, t); },
    setQuality(q) { flora.setQuality(q); },
    dispose() { solid.geometry.dispose(); solid.material.dispose(); flora.dispose(); life.dispose(); },
  };
}
