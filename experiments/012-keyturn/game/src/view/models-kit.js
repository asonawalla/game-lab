// Toolkit behind every model: a small geometry builder, a rig of rigid parts, and the one material they all share.
//
// Each model is ONE mesh and ONE draw call. Moving parts (turrets, legs, rotors) are rigid: every vertex names its
// part, and the vertex shader looks that part's matrix up in a small per-model texture. three.js already uploads
// exactly the per-object data this needs for skinned meshes, so PartMesh presents itself as one and the shader
// chunks are swapped for a cheaper single-matrix version. `bindMatrix` is unused by rigid parts and carries the
// model's live state instead (light colours, flash, stun, soot), which keeps the material shared.
import {
  BufferGeometry, BufferAttribute, DataTexture, FloatType, RGBAFormat, NearestFilter, Matrix4, Mesh, Vector3, Euler, Quaternion, Sphere, Box3, MeshStandardMaterial, MeshDepthMaterial, RGBADepthPacking,
} from '../../vendor/three.module.min.js';

// ---------- palette ----------
export const PAL = {
  cream: 0xf0e4c6, sand: 0xd3c196, khaki: 0x8d8160, olive: 0x6b6549, steel: 0x7d8589, iron: 0x4a5056, dark: 0x2c3036, black: 0x1b1d21,
  brass: 0xe6ac2e, brassHi: 0xffd873, brassLo: 0x9a6b16, glass: 0x2c4a5c, white: 0xfff9ea, amber: 0xffb52e,
  concrete: 0xc9c4b4, concreteLo: 0x9b9686, hazard: 0xf4bd22, crystal: 0x58e0b4, crystalHi: 0xb6ffe2, crystalLo: 0x239a7c, wood: 0xa77742,
  skins: [0xf0c39a, 0xc98a5c, 0x8f5a3a, 0xe3ad7e, 0x6d4630],
};
export const SIDES = [
  // Ours are lighter than theirs, so the sides hold apart without colour as well.
  { main: 0x2f8bff, hi: 0x86c0ff, lo: 0x1a5cc8, deep: 0x0e3576 },
  { main: 0xe8371c, hi: 0xff7a5a, lo: 0x9c200d, deep: 0x66140a },
];
export const mix = (a, b, t) => {
  const ch = (s) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
export const lighten = (c, t) => mix(c, 0xfffaf0, t);
export const darken = (c, t) => mix(c, 0x14110f, t);

// ---------- maths ----------
export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (v, to, rate, dt) => to + (v - to) * Math.exp(-rate * dt);
export const wrap = (a) => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
// Turn toward an angle: eased at the end, never faster than `max` rad/s.
export const turnTo = (a, to, rate, max, dt) => {
  const d = wrap(to - a), step = d * (1 - Math.exp(-rate * dt)), lim = max * dt;
  return wrap(a + clamp(step, -lim, lim));
};
export const overshoot = (t) => { t = clamp(t) - 1; return 1 + 2.4 * t * t * t + 1.4 * t * t; };

// ---------- geometry ----------
// Which live colour a face follows. The paint channels take the colour without glowing (vertex red scales it).
export const GLOW = { own: 0, a: 1, b: 2, blink: 3, paintA: 4, paintB: 5, treadL: 8, treadR: 9, lamp: 16 };
const V = (x, y, z) => new Vector3(x, y, z);
const area2 = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s; };
// Move every edge of a convex outline inward by d.
function inset(poly, d) {
  const n = poly.length, sg = Math.sign(area2(poly)) || 1, out = [];
  for (let i = 0; i < n; i++) {
    const p = poly[(i + n - 1) % n], q = poly[i], r = poly[(i + 1) % n];
    const e1x = q[0] - p[0], e1y = q[1] - p[1], e2x = r[0] - q[0], e2y = r[1] - q[1];
    const l1 = Math.hypot(e1x, e1y) || 1, l2 = Math.hypot(e2x, e2y) || 1;
    const n1x = (-e1y / l1) * sg, n1y = (e1x / l1) * sg, n2x = (-e2y / l2) * sg, n2y = (e2x / l2) * sg;
    const k = Math.max(0.35, 1 + n1x * n2x + n1y * n2y);
    out.push([q[0] + ((n1x + n2x) * d) / k, q[1] + ((n1y + n2y) * d) / k]);
  }
  return out;
}
export const rect = (w, d, r = 0, x = 0, z = 0) => {
  const a = w / 2, b = d / 2;
  const p = r ? [[a, b - r], [a - r, b], [r - a, b], [-a, b - r], [-a, r - b], [r - a, -b], [a - r, -b], [a, r - b]] : [[a, b], [-a, b], [-a, -b], [a, -b]];
  return p.map(([u, v]) => [u + x, v + z]);
};
export const ngon = (r, n, phase = 0, sx = 1, sy = 1) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU + phase; return [Math.cos(a) * r * sx, Math.sin(a) * r * sy]; });

export class Kit {
  constructor(side = 0) {
    this.side = side; this.S = SIDES[side]; this.parts = []; this.marks = {}; this.tri = []; this.spares = [];
    this.cur = 0; this.m = new Matrix4(); this.base = null; this.look = { rough: 150, glow: 0, ch: 0, cast: true };
    this.ao = [0, 0.5, 0.62];
  }
  // Declares a moving part and makes it current. Rest position is relative to its parent.
  part(name, parent = null, x = 0, y = 0, z = 0) {
    const i = this.parts.length, up = parent == null ? -1 : this.idx(parent);
    this.parts.push({ name, parent: up, x, y, z, tumbles: !!this.parts[up]?.tumbles });
    this.cur = i; this.m.identity(); this.base = null;
    return i;
  }
  idx(n) { return typeof n === 'number' ? n : this.parts.findIndex((p) => p.name === n); }
  on(n) { this.cur = this.idx(n); this.m.identity(); this.base = null; return this; }
  mark(name, x, y, z) { this.marks[name] = { part: this.cur, x, y, z }; }
  // The current part, and whatever is hung on it later, may lean far enough to show its underside. Everything else is
  // only ever seen from above and lit from above, and is packed with that in mind.
  tumbles() { this.parts[this.cur].tumbles = true; return this; }
  // Parts that are often shrunk to nothing together. Rig.show() then leaves them out instead of drawing them at no size.
  spare(...names) { this.spares.push(names.map((n) => this.idx(n))); }
  // Places what follows. Rotation applies roll (x), then pitch (z), then yaw (y).
  at(x = 0, y = 0, z = 0, { ry = 0, rz = 0, rx = 0, s = 1 } = {}) {
    this.m.compose(V(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'YZX')), typeof s === 'number' ? V(s, s, s) : V(...s));
    if (this.base) this.m.premultiply(this.base);
    return this;
  }
  // Everything placed inside fn is relative to this spot.
  group(x, y, z, rot, fn) {
    const old = this.base;
    this.at(x, y, z, rot); this.base = this.m.clone(); this.m = this.base.clone();
    fn(this); this.base = old; this.m = old ? old.clone() : new Matrix4();
    return this;
  }

  _emit(quads, c, o) {
    // quads: [{v:[p,p,p,p?], n?:[n,n,n,n?], c?, aux?}] with a consistent winding; flipped as a whole if inside out.
    const L = this.look, tag = [this.cur, o.glow ?? L.glow, o.ch ?? L.ch, o.rough ?? L.rough];
    const tris = [];
    let cx = 0, cy = 0, cz = 0, k = 0;
    for (const q of quads) for (const p of q.v) { cx += p[0]; cy += p[1]; cz += p[2]; k++; }
    cx /= k; cy /= k; cz /= k;
    let vol = 0;
    const push = (q, a, b, d) => {
      const [A, B, D] = [q.v[a], q.v[b], q.v[d]];
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], wx = D[0] - A[0], wy = D[1] - A[1], wz = D[2] - A[2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      if (nx * nx + ny * ny + nz * nz < 1e-14) return;
      vol += nx * (A[0] - cx) + ny * (A[1] - cy) + nz * (A[2] - cz);
      tris.push({ p: [A, B, D], n: q.n ? [q.n[a], q.n[b], q.n[d]] : null, f: [nx, ny, nz], c: q.c ?? c, aux: q.aux ? [q.aux[a], q.aux[b], q.aux[d]] : null, part: this.cur });
    };
    for (const q of quads) { push(q, 0, 1, 2); if (q.v.length > 3) push(q, 0, 2, 3); }
    const flip = o.flip ?? vol < 0, sg = flip ? -1 : 1, nm = this.m.clone();
    const t = V(), out = [];
    for (const T of tris) {
      const ord = flip ? [0, 2, 1] : [0, 1, 2], r = { c: T.c, tag, part: T.part, p: [], n: [], aux: T.aux ? ord.map((i) => T.aux[i]) : null };
      for (const i of ord) {
        t.set(...T.p[i]).applyMatrix4(nm); r.p.push([t.x, t.y, t.z]);
        const n = T.n ? T.n[i] : T.f;
        t.set(n[0] * sg, n[1] * sg, n[2] * sg).transformDirection(nm); r.n.push([t.x, t.y, t.z]);
      }
      out.push(r);
    }
    // Small trim never shows in a shadow at game scale, so it skips that pass.
    let cast = o.cast ?? L.cast;
    if (o.cast === undefined) { const b = new Box3(); for (const r of out) for (const p of r.p) b.expandByPoint(t.set(...p)); if (b.getSize(t).length() < 0.24) cast = false; }
    for (const r of out) r.cast = cast;
    this.tri.push(...out);
    return this;
  }
  // Skins a stack of equal-length outlines. bands[k] tints the strip between ring k and k+1.
  loft(rings, c, o = {}) {
    const n = rings[0].length, qs = [], open = o.open, m = open ? n - 1 : n;
    const strips = [];
    for (let k = 0; k + 1 < rings.length; k++) {
      const A = rings[k], B = rings[k + 1], row = [];
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % n, v = [A[i], A[j], B[j], B[i]];
        const ax = v[2][0] - v[0][0], ay = v[2][1] - v[0][1], az = v[2][2] - v[0][2], bx = v[3][0] - v[1][0], by = v[3][1] - v[1][1], bz = v[3][2] - v[1][2];
        const f = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx], l = Math.hypot(...f) || 1;
        row.push({ v, f: f.map((q) => q / l), c: Array.isArray(o.bands?.[k]) ? o.bands[k][i % o.bands[k].length] : o.bands?.[k], aux: o.aux ? [o.aux[i], o.aux[i + 1], o.aux[i + 1], o.aux[i]] : null });
      }
      strips.push(row);
    }
    if (o.sm) {
      const avg = (list) => { const s = [0, 0, 0]; for (const f of list) if (f) for (let a = 0; a < 3; a++) s[a] += f[a]; const l = Math.hypot(...s) || 1; return s.map((q) => q / l); };
      strips.forEach((row, k) => row.forEach((q, i) => {
        const pick = (kk, ii) => (o.sm < 2 && kk !== k ? null : strips[kk]?.[open ? ii : (ii + m) % m]?.f);
        const nrm = (i2, up) => avg([pick(k, i2), pick(k, i2 - 1), pick(k + up, i2), pick(k + up, i2 - 1)]);
        q.n = [nrm(i, -1), nrm(i + 1, -1), nrm(i + 1, 1), nrm(i, 1)];
      }));
    }
    for (const row of strips) qs.push(...row);
    const cap = (ring, rev, col) => { for (let i = 1; i + 1 < n; i++) qs.push({ v: rev ? [ring[0], ring[i + 1], ring[i]] : [ring[0], ring[i], ring[i + 1]], c: col }); };
    if (o.cap0 !== false) cap(rings[0], true, o.c0);
    if (o.cap1 !== false) cap(rings[rings.length - 1], false, o.c1);
    return this._emit(qs, c, o);
  }

  // Upright block from a top-view outline [x,z]; the bevelled top edge is lighter so shapes read at a distance.
  slab(poly, y0, y1, c, o = {}) {
    const b = o.b ?? Math.min(0.03, (y1 - y0) * 0.3), t = o.t ?? 1, sh = o.sh ?? 0;
    const up = (p, y) => p.map(([x, z]) => [x, y, z]);
    const top = poly.map(([x, z]) => [x * t + sh, z * (o.tz ?? t)]);
    const rings = [up(poly, y0)], bands = [undefined];
    if (b > 0) { rings.push(up(top, y1 - b), up(inset(top, b), y1)); bands.push(o.edge ?? lighten(c, 0.3)); } else rings.push(up(top, y1));
    return this.loft(rings, c, { bands, cap0: o.under ?? false, c1: o.top, ...o });
  }
  // Centred block, w along x, h up, d along z.
  box(w, h, d, c, o = {}) { return this.slab(rect(w, d, o.r), -h / 2, h / 2, c, { under: true, ...o }); }
  // Side-view outline [x,y] extruded across z, both rims bevelled.
  xtr(prof, w, c, o = {}) {
    const b = o.b ?? 0.03, put = (p, z) => p.map(([x, y]) => [x, y, z]), hi = o.edge ?? lighten(c, 0.3);
    if (!b) return this.loft([put(prof, -w / 2), put(prof, w / 2)], c, { bands: o.faces ? [o.faces] : null, ...o });
    const ins = inset(prof, b);
    return this.loft([put(ins, -w / 2), put(prof, -w / 2 + b), put(prof, w / 2 - b), put(ins, w / 2)], c, { bands: [hi, o.faces, hi], ...o });
  }
  // Round shape from a profile of [radius, height]; o.ax lays its axis along x or z.
  lathe(prof, c, o = {}) {
    const seg = o.seg ?? 10, ph = o.ph ?? 0, ax = o.ax || 'y', [sx, sz] = o.sq || [1, 1];
    const rings = prof.map(([r, h]) => Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * TAU + ph, u = Math.cos(a) * r * sx, v = Math.sin(a) * r * sz;
      return ax === 'x' ? [h, u, v] : ax === 'z' ? [u, v, h] : [u, h, v];
    }));
    return this.loft(rings, c, { sm: 1, cap0: prof[0][0] > 1e-4 && o.cap0 !== false, cap1: prof[prof.length - 1][0] > 1e-4 && o.cap1 !== false, ...o, ...(prof[0][0] < 1e-4 ? { cap0: false } : {}), ...(prof[prof.length - 1][0] < 1e-4 ? { cap1: false } : {}) });
  }
  cyl(r, h, c, o = {}) {
    const r1 = o.r1 ?? r, b = o.b ?? 0;
    const p = b ? [[r, -h / 2], [r1, h / 2 - b], [r1 - b, h / 2]] : [[r, -h / 2], [r1, h / 2]];
    return this.lathe(p, c, { bands: b ? [undefined, o.edge ?? lighten(c, 0.3)] : null, ...o });
  }
  ball(r, c, o = {}) {
    const n = o.rings ?? 4, a0 = o.from ?? -Math.PI / 2, a1 = o.to ?? Math.PI / 2, h = o.h ?? 1, prof = [];
    for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n); prof.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r * h]); }
    return this.lathe(prof, c, { sm: 2, seg: 8, ...o });
  }
  // Flat ring around y with a square section and no underside.
  hoop(r0, r1, h, c, o = {}) {
    const seg = o.seg ?? 14, b = o.b ?? Math.min(h, r1 - r0) * 0.25, hi = o.edge ?? lighten(c, 0.3);
    return this.lathe([[r1, -h / 2], [r1, h / 2 - b], [r1 - b, h / 2], [r0, h / 2], [r0, -h / 2]], c, { bands: [undefined, hi, o.top, undefined], cap0: false, cap1: false, flip: o.flip, ...o, seg });
  }
  // Curved block of a ring.
  arc(r0, r1, a0, a1, y0, y1, c, o = {}) {
    const n = o.seg ?? Math.max(1, Math.round((a1 - a0) / 0.45));
    for (let i = 0; i < n; i++) {
      const p = lerp(a0, a1, i / n), q = lerp(a0, a1, (i + 1) / n), P = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
      this.slab([P(r0, p), P(r1, p), P(r1, q), P(r0, q)], y0, y1, c, o);
    }
    return this;
  }
  // Square strut between two points.
  bar(a, b, w, c, o = {}) {
    const d = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length(), h = o.h ?? w;
    const save = this.m.clone(), q = new Quaternion().setFromUnitVectors(V(1, 0, 0), d.divideScalar(len || 1));
    this.m.multiply(new Matrix4().compose(V((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, V(1, 1, 1)));
    if (o.round) this.cyl(w / 2, len, c, { ax: 'x', seg: o.round, ...o }); else this.box(len, h, w, c, { b: 0, ...o });
    this.m.copy(save);
    return this;
  }
  // Caterpillar track: a rounded belt whose tread scrolls in the shader. Centred on z, sitting on y = 0.
  track(len, h, w, z, o = {}) {
    const r = h / 2, a = len / 2 - r, top = o.top ?? 1, pts = [], N = 4;
    for (let i = 0; i <= N; i++) { const t = -Math.PI / 2 + (i / N) * Math.PI; pts.push([a * (t > 0 ? top : 1) + Math.cos(t) * r, r + Math.sin(t) * r]); }
    for (let i = 0; i <= N; i++) { const t = Math.PI / 2 + (i / N) * Math.PI; pts.push([-a * (t < Math.PI ? top : 1) + Math.cos(t) * r, r + Math.sin(t) * r]); }
    const acc = [0];
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; acc.push(acc[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
    const links = Math.round(acc[pts.length] / 0.19), ring = (zz) => pts.map(([x, y]) => [x, y, zz]);
    this.group(o.x || 0, 0, z, {}, () => {
      this.loft([ring(-w / 2), ring(w / 2)], 0x3a3d42, { ch: z > 0 ? GLOW.treadR : GLOW.treadL, aux: acc.map((s) => (s / acc[pts.length]) * links * 4 / 255), c0: PAL.black, c1: PAL.black, rough: 215 });
      const zs = z > 0 ? w / 2 : -w / 2, n = o.wheels ?? 4;
      for (let i = 0; i < n; i++) this.at(lerp(-a, a, i / (n - 1)), r * 0.98, zs).cyl(r * 0.66, 0.05, o.hub ?? PAL.khaki, { ax: 'z', seg: 8, cast: false });
    });
    return this;
  }
  // The badge every machine wears: ours is a disc, theirs a long diamond that never passes for a square.
  badge(r, o = {}) {
    const n = this.side ? 4 : 12, a = this.side ? 1.5 : 1, b = this.side ? 1.08 : 1;
    this.slab(ngon(r, n, 0, a, b), 0, 0.018, PAL.white, { b: 0, cast: false, sm: 0, ...o });
    this.slab(ngon(r * 0.56, n, 0, a, b), 0.018, 0.03, o.core ?? this.S.main, { b: 0, cast: false, ...o });
    return this;
  }
  // Knobbly tyre with a bright hub, axis along z, centred on the current part.
  wheel(r, w, o = {}) {
    const seg = o.seg ?? 10, out = o.out ?? 1, hub = o.hub ?? PAL.cream;
    this.at(0, 0, 0).lathe([[r * 0.8, -w / 2], [r, -w * 0.3], [r, w * 0.3], [r * 0.8, w / 2]], 0x34373c, { ax: 'z', seg, rough: 215, sm: 0, bands: [0x26282c, [0x3f4348, 0x26282c], 0x26282c] });
    this.at(0, 0, (out * w) / 2).lathe([[r * 0.56, -0.01], [r * 0.5, 0.025]], hub, { ax: 'z', seg: 6, cast: false, sm: 0 });
    this.at(0, 0, (out * w) / 2 + out * 0.025).box(r * 0.8, r * 0.2, 0.03, PAL.iron, { b: 0, cast: false });
    return this;
  }

  // Packs everything into one set of vertices. The index sorts triangles into those only the shadow needs, those both
  // passes need and those only the eye needs, so each pass draws one unbroken run of it and nothing it cannot show.
  bake() {
    const rest = [];
    this.parts.forEach((p, i) => { const q = p.parent >= 0 ? rest[p.parent] : [0, 0, 0]; rest[i] = [q[0] + p.x, q[1] + p.y, q[2] + p.z]; });
    const T = this.tri, n = T.length * 3, pos = new Float32Array(n * 3), nrm = new Int8Array(n * 4), col = new Uint8Array(n * 4), tag = new Uint8Array(n * 4);
    // The shadow map draws back faces, and a face that looks up never turns its back on the sun.
    const role = T.map((t) => {
      if (this.parts[t.part].tumbles) return t.cast ? 1 : 2;
      const [a, b, c] = t.p, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, up = ny / (Math.hypot(nx, ny, nz) || 1);
      return up < -0.85 ? (t.cast ? 0 : 3) : t.cast && up < 0.85 ? 1 : 2;
    });
    const group = T.map((t) => this.spares.findIndex((l) => l.includes(t.part)));
    const box = new Box3(), pt = V(), [ay0, ay1, lo] = this.ao;
    let k = 0;
    for (const t of T) for (let i = 0; i < 3; i++, k++) {
      const p = t.p[i], q = t.n[i], r = rest[t.part];
      pos.set(p, k * 3);
      nrm.set([q[0] * 127, q[1] * 127, q[2] * 127, 0], k * 4);
      const f = t.tag[1] ? 1 : lerp(lo, 1, smooth(ay0, ay1, p[1] + r[1]));
      col.set([((t.c >> 16) & 255) * f, ((t.c >> 8) & 255) * f, (t.c & 255) * f, t.aux ? Math.round(t.aux[i] * 255) : 255], k * 4);
      tag.set(t.tag, k * 4);
      box.expandByPoint(pt.set(p[0] + r[0], p[1] + r[1], p[2] + r[2]));
    }
    const at = { position: new BufferAttribute(pos, 3), normal: new BufferAttribute(nrm, 4, true), color: new BufferAttribute(col, 4, true), skinIndex: new BufferAttribute(tag, 4) };
    const sphere = new Sphere(box.getCenter(V()), box.getSize(V()).length() / 2 + 0.6), made = new Map(), all = (1 << this.spares.length) - 1;
    // The model with only the spare groups in `bits`.
    const cut = (bits) => {
      let g = made.get(bits); if (g) return g;
      const runs = [[], [], []];
      for (let i = 0; i < role.length; i++) if (role[i] < 3 && (group[i] < 0 || (bits >> group[i]) & 1)) runs[role[i]].push(i * 3, i * 3 + 1, i * 3 + 2);
      g = new BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]);
      g.setIndex(new BufferAttribute(new Uint16Array(runs.flat()), 1)); g.boundingBox = box; g.boundingSphere = sphere;
      g.dark = runs[0].length + runs[1].length; g.from = runs[0].length; g.span = runs[1].length + runs[2].length; g.setDrawRange(g.from, g.span);
      made.set(bits, g); return g;
    };
    this.tri = null;
    return { cut, all, parts: this.parts, marks: this.marks, box };
  }
}

// ---------- shared material ----------
const VERT_PARS = `
uniform mat4 bindMatrix; uniform highp sampler2D boneTexture;
varying vec4 vTag; varying vec3 vObj; varying float vAux;
`;
const PART = `
int pj = int( skinIndex.x + .5 ) * 3;
vec4 pa = texelFetch( boneTexture, ivec2( pj, 0 ), 0 ), pb = texelFetch( boneTexture, ivec2( pj + 1, 0 ), 0 ), pc = texelFetch( boneTexture, ivec2( pj + 2, 0 ), 0 );
`;
const PLACE = 'vec4 pv = vec4( transformed, 1. ); transformed = vec3( dot( pa, pv ), dot( pb, pv ), dot( pc, pv ) );';
const FRAG_PARS = `
uniform mat4 bindMatrix; uniform float uEncode; varying vec4 vTag; varying vec3 vObj; varying float vAux;
float kHash( vec3 p ) { p = fract( p * .3183 + .1 ); p *= 17.; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float kNoise( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3. - 2. * f );
  return mix( mix( mix( kHash( i ), kHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( kHash( i + vec3( 0, 1, 0 ) ), kHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( kHash( i + vec3( 0, 0, 1 ) ), kHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( kHash( i + vec3( 0, 1, 1 ) ), kHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
`;
// bindMatrix columns: [lightA rgb, power] [lightB rgb, power] [flash, stun, soot, time] [treadL, treadR, lamps lit 0..1, lamp count]
const TINT = `
diffuseColor = vec4( vColor.rgb, 1. );
float ch = floor( vTag.z + .5 );
if ( ch == 8. || ch == 9. ) diffuseColor.rgb *= mix( .45, 1.5, step( .5, fract( vAux * 63.75 - ( ch == 8. ? bindMatrix[3].x : bindMatrix[3].y ) ) ) );
if ( ch == 4. ) diffuseColor.rgb = bindMatrix[0].rgb * vColor.r; else if ( ch == 5. ) diffuseColor.rgb = bindMatrix[1].rgb * vColor.r;
vec4 st = bindMatrix[2];
if ( st.z > 0. ) { float n = kNoise( vObj * 4.2 ) * .65 + kNoise( vObj * 11. ) * .35; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .022, .018, .015 ), smoothstep( 1.02 - st.z, 1.2 - st.z, n + .12 ) * .88 ); }
if ( st.y > 0. ) { float g = dot( diffuseColor.rgb, vec3( .3, .59, .11 ) ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .3, .42, .62 ) * ( g * .9 + .02 ), st.y * .8 ); }
`;
const LIGHTS = `
totalEmissiveRadiance = vec3( 0. );
if ( vTag.y > .5 ) {
  float pw = vTag.y / 100.; vec3 lc = vColor.rgb;
  if ( ch == 1. ) { lc = bindMatrix[0].rgb; pw *= bindMatrix[0].a; }
  else if ( ch == 2. ) { lc = bindMatrix[1].rgb; pw *= bindMatrix[1].a; }
  else if ( ch == 4. ) lc = diffuseColor.rgb; else if ( ch == 5. ) lc = diffuseColor.rgb;
  else if ( ch == 3. ) pw *= step( .5, fract( st.w * 1.1 ) );
  else if ( ch >= 16. ) { lc = bindMatrix[0].rgb; pw *= bindMatrix[0].a * step( ch - 15.5, bindMatrix[3].z * bindMatrix[3].w ); }
  if ( ch > 0. && ch != 4. && ch != 5. ) diffuseColor.rgb = mix( diffuseColor.rgb, lc, min( 1., pw ) * .85 );
  diffuseColor.rgb *= 1. - min( 1., pw ) * .7; // a lit lamp shows its own colour, not the sun's on top of it
  totalEmissiveRadiance += ( lc * min( pw, 1. ) + vec3( max( 0., pw - 1. ) * .04 ) ) * ( 1. - st.y );
}
float rim = pow( 1. - saturate( dot( normal, normalize( vViewPosition ) ) ), 3. );
totalEmissiveRadiance += diffuseColor.rgb * rim * .4 + vec3( 1., .93, .8 ) * st.x * .55;
if ( st.y > 0. ) {
  float a = abs( kNoise( vObj * 5. + vec3( 0., - st.w * 5., st.w * 3. ) ) - .5 );
  totalEmissiveRadiance += vec3( .55, .9, 1. ) * smoothstep( .035, .0, a ) * step( .45, fract( st.w * 7. + kHash( floor( vObj * 2. ) ) ) ) * st.y * 1.6;
}
`;
export const shared = { uEncode: { value: 0 } };
export const MATERIAL = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 });
MATERIAL.name = 'keyturn-model';
MATERIAL.onBeforeCompile = (sh) => {
  sh.uniforms.uEncode = shared.uEncode;
  sh.vertexShader = sh.vertexShader
    .replace('#include <skinning_pars_vertex>', VERT_PARS)
    .replace('#include <color_vertex>', 'vColor = vec4( color.rgb * color.rgb * ( color.rgb * .305 + .695 ), 1. ); vAux = color.a;')
    .replace('#include <skinbase_vertex>', PART)
    .replace('#include <skinnormal_vertex>', 'objectNormal = vec3( dot( pa.xyz, objectNormal ), dot( pb.xyz, objectNormal ), dot( pc.xyz, objectNormal ) );')
    .replace('#include <skinning_vertex>', PLACE + ' vObj = transformed; vTag = skinIndex;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
    .replace('#include <color_fragment>', TINT)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vTag.w / 255.;')
    .replace('#include <emissivemap_fragment>', LIGHTS)
    .replace('#include <colorspace_fragment>', 'gl_FragColor = linearToOutputTexel( gl_FragColor ); if ( uEncode > .5 ) gl_FragColor.rgb = sRGBTransferOETF( vec4( gl_FragColor.rgb, 1. ) ).rgb;');
};
MATERIAL.customProgramCacheKey = () => 'keyturn-model';
const DEPTH = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
DEPTH.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader
    .replace('#include <skinning_pars_vertex>', 'uniform highp sampler2D boneTexture;')
    .replace('#include <skinbase_vertex>', PART)
    .replace('#include <skinning_vertex>', PLACE);
};
DEPTH.customProgramCacheKey = () => 'keyturn-model-depth';

// ---------- rig ----------
class Node {
  constructor(p) { this.x = this.x0 = p.x; this.y = this.y0 = p.y; this.z = this.z0 = p.z; this.rx = this.ry = this.rz = 0; this.sx = this.sy = this.sz = 1; this.parent = p.parent; }
  set s(v) { this.sx = this.sy = this.sz = v; }
}
class PartMesh extends Mesh {
  constructor(bp, tex) {
    super(bp.cut(bp.all), MATERIAL);
    this.isSkinnedMesh = true; this.bindMatrix = new Matrix4(); this.bindMatrixInverse = new Matrix4();
    this.skeleton = { boneTexture: tex, update() {}, computeBoneTexture() {} };
    this.customDepthMaterial = DEPTH; this.castShadow = this.receiveShadow = true;
    this.bp = bp;
  }
  raycast() {} // vertices are stored per part, so a stock raycast would test the wrong shape
  onBeforeShadow(r, o, c, sc, g) { g.setDrawRange(0, g.dark); }
  onAfterShadow(r, o, c, sc, g) { g.setDrawRange(g.from, g.span); }
}
export class Rig {
  constructor(bp) {
    this.bp = bp; this.n = {}; this.rows = {}; this.nodes = bp.parts.map((p) => (this.n[p.name] = new Node(p)));
    this.data = new Float32Array(bp.parts.length * 12);
    this.tex = new DataTexture(this.data, bp.parts.length * 3, 1, RGBAFormat, FloatType);
    this.tex.minFilter = this.tex.magFilter = NearestFilter; this.tex.generateMipmaps = false;
    this.mesh = new PartMesh(bp, this.tex); this.bits = bp.all;
    this.st = this.mesh.bindMatrix.elements; this.st.fill(0);
    this.flush();
  }
  // Parts numbered from 0 under one name ('w0', 'w1', ...), as a list: animators run every frame and should not build names there.
  row(name) { let l = this.rows[name]; if (!l) { l = this.rows[name] = []; while (this.n[name + l.length]) l.push(this.n[name + l.length]); } return l; }
  light(slot, color, power) { const e = this.st, o = slot * 4; if (color !== null) for (let i = 0; i < 3; i++) e[o + i] = (((color >> (16 - i * 8)) & 255) / 255) ** 2; e[o + 3] = power; }
  set flash(v) { this.st[8] = v; } set stun(v) { this.st[9] = v; } set soot(v) { this.st[10] = v; } set time(v) { this.st[11] = v; }
  tread(l, r) { this.st[12] = l; this.st[13] = r; }
  lamps(frac, count) { this.st[14] = frac; this.st[15] = count; }
  // Which spare groups are drawn, one bit each in the order the builder declared them.
  show(bits) { if (bits !== this.bits) { this.bits = bits; this.mesh.geometry = this.bp.cut(bits); } }
  flush() {
    const D = this.data, N = this.nodes;
    for (let i = 0, o = 0; i < N.length; i++, o += 12) {
      const n = N[i];
      const cy = Math.cos(n.ry), sy = Math.sin(n.ry), cz = Math.cos(n.rz), sz = Math.sin(n.rz), cx = Math.cos(n.rx), sx = Math.sin(n.rx);
      // R = Ry * Rz * Rx, columns scaled.
      const a = cy * cz * n.sx, b = (sy * sx - cy * sz * cx) * n.sy, c = (cy * sz * sx + sy * cx) * n.sz;
      const d = sz * n.sx, e = cz * cx * n.sy, f = -cz * sx * n.sz;
      const g = -sy * cz * n.sx, h = (sy * sz * cx + cy * sx) * n.sy, k = (cy * cx - sy * sz * sx) * n.sz;
      if (n.parent < 0) { D[o] = a; D[o + 1] = b; D[o + 2] = c; D[o + 3] = n.x; D[o + 4] = d; D[o + 5] = e; D[o + 6] = f; D[o + 7] = n.y; D[o + 8] = g; D[o + 9] = h; D[o + 10] = k; D[o + 11] = n.z; continue; }
      const p = n.parent * 12;
      for (let r = 0; r < 12; r += 4) {
        const u = D[p + r], v = D[p + r + 1], w = D[p + r + 2];
        D[o + r] = u * a + v * d + w * g; D[o + r + 1] = u * b + v * e + w * h; D[o + r + 2] = u * c + v * f + w * k;
        D[o + r + 3] = u * n.x + v * n.y + w * n.z + D[p + r + 3];
      }
    }
    this.tex.needsUpdate = true;
  }
  // A named spot in world space.
  mark(name, out) {
    const m = this.bp.marks[name], o = m.part * 12, D = this.data;
    out.set(D[o] * m.x + D[o + 1] * m.y + D[o + 2] * m.z + D[o + 3], D[o + 4] * m.x + D[o + 5] * m.y + D[o + 6] * m.z + D[o + 7], D[o + 8] * m.x + D[o + 9] * m.y + D[o + 10] * m.z + D[o + 11]);
    this.mesh.updateWorldMatrix(true, false);
    return out.applyMatrix4(this.mesh.matrixWorld);
  }
  dispose() { this.tex.dispose(); }
}
const cache = new Map();
export function blueprint(key, build, side) {
  let b = cache.get(key);
  if (!b) { const k = new Kit(side); build(k); cache.set(key, (b = k.bake())); }
  return b;
}
export const modelStats = () => [...cache].map(([k, b]) => ({ k, tris: b.cut(0).span / 3, cast: b.cut(0).dark / 3, most: b.cut(b.all).span / 3, parts: b.parts.length, h: +b.box.max.y.toFixed(2), r: +Math.max(b.box.max.x, -b.box.min.x, b.box.max.z, -b.box.min.z).toFixed(2) }));
