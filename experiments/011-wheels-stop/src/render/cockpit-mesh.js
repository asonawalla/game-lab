// Small mesh builder for the flight deck: everything lands in ONE indexed buffer, so the whole interior is one draw call.
// Pure numbers, no DOM. Shapes are made of bevelled pieces because the edge highlights are what makes a dark room look built.
//
// Vertex layout (28 bytes): position f32x3 | normal i8x3 + gloss | albedo u8x3 + occlusion | uv u16x2 | aux u8x4
//   aux.x lamp id, aux.y light from the displays, aux.z daylight from the windows, aux.w height of that light (see cockpit-bake)
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _a = V(), _b = V(), _n = V();

export class MeshBuilder {
  constructor() {
    this.pos = []; this.nor = []; this.col = []; this.uv = []; this.aux = []; this.idx = [];
    this.m = new THREE.Matrix4(); this.nm = new THREE.Matrix3(); this.stack = [];
    this.mat = null; this.white = [0, 0];   // uv of a plain white texel in the atlas
    this.paint({ rgb: [0.05, 0.05, 0.05], gloss: 0.2 });
  }
  get count() { return this.pos.length / 3; }
  /** Current material: rgb linear albedo, gloss 0..1, ao 0..1 (baked), sky 0..1 daylight share, lamp 0..15, fuzz via gloss < 0 not used. */
  paint(o) { this.mat = { rgb: [0.05, 0.05, 0.05], gloss: 0.2, ao: 1, sky: 1, lamp: 0, ...o }; return this; }
  push(m) { this.stack.push(this.m.clone()); this.m.multiply(m); this.nm.setFromMatrix4(this.m).invert().transpose(); return this; }
  pop() { this.m.copy(this.stack.pop()); this.nm.setFromMatrix4(this.m).invert().transpose(); return this; }
  /** Push a frame: origin, then local x and y axes (z = x cross y). */
  at(o, x = [1, 0, 0], y = [0, 1, 0]) {
    const X = V(...x).normalize(), Z = V().crossVectors(X, V(...y)).normalize(), Y = V().crossVectors(Z, X);
    return this.push(new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(...(o.isVector3 ? [o.x, o.y, o.z] : o)));
  }
  v(p, n, uv, ao) {
    const M = this.mat, i = this.count;
    _a.copy(p).applyMatrix4(this.m); _n.copy(n).applyMatrix3(this.nm).normalize();
    this.pos.push(_a.x, _a.y, _a.z); this.nor.push(_n.x, _n.y, _n.z, M.gloss);
    this.col.push(M.rgb[0], M.rgb[1], M.rgb[2], (ao ?? 1) * M.ao); this.uv.push(...(uv || this.white)); this.aux.push(M.lamp, 0, M.sky, 0);
    return i;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quadI(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  /** Flat quad a b c d, counter-clockwise from the front. uv = [u0,v0,u1,v1] with a at (u0,v0), c at (u1,v1). */
  quad(a, b, c, d, uv, ao) {
    _n.crossVectors(_a.subVectors(b, a), _b.subVectors(d, a)).normalize(); const n = _n.clone(), w = uv && [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]];
    const i = [a, b, c, d].map((p, k) => this.v(p, n, w && w[k], ao && (ao.length ? ao[k] : ao))); this.quadI(...i); return this;
  }
  /** Quad split into nx by ny so that baked light has vertices to live on. f(p,s,t) may move points. */
  grid(a, b, c, d, nx, ny, { uv, ao, bend } = {}) {
    const base = this.count, n = V().crossVectors(_a.subVectors(b, a), _b.subVectors(d, a)).normalize(), P = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const s = i / nx, t = j / ny, p = V().lerpVectors(a, b, s).lerp(V().lerpVectors(d, c, s), t); if (bend) bend(p, s, t, n); P.push(p); }
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const at = (x, y) => P[Math.min(ny, Math.max(0, y)) * (nx + 1) + Math.min(nx, Math.max(0, x))];
      const N = V().crossVectors(V().subVectors(at(i + 1, j), at(i - 1, j)), V().subVectors(at(i, j + 1), at(i, j - 1))).normalize();
      const s = i / nx, t = j / ny; this.v(at(i, j), N, uv && [uv[0] + (uv[2] - uv[0]) * s, uv[1] + (uv[3] - uv[1]) * t], typeof ao === 'function' ? ao(s, t) : ao);
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = base + j * (nx + 1) + i; this.quadI(k, k + 1, k + nx + 2, k + nx + 1); }
    return this;
  }
  /** Box centred on the origin with chamfered edges; `faces` = letters to leave out (l r b t k f: k = back, -z). uv maps the front (+z) face. */
  box(w, h, d, r = 0.002, { omit = '', uv = null, segs = 1, ao = null } = {}) {
    const x = w / 2, y = h / 2, z = d / 2; r = Math.min(r, x, y, z); const A = [x, y, z], ax = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)];
    const corner = (sx, sy, sz, k) => { const s = [sx, sy, sz]; return V(...A.map((e, i) => s[i] * (i === k ? e : e - r))); };
    const id = (sx, sy, sz, k) => { const n = ax[k].clone().multiplyScalar([sx, sy, sz][k]); return this.v(corner(sx, sy, sz, k), n, null, ao ? (sy > 0 ? 1 : ao) : 1); };
    const face = (k, s, letter) => {
      if (omit.includes(letter)) return;
      const u = (k + 1) % 3, v = (k + 2) % 3, q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const c = [0, 0, 0]; c[k] = s; c[u] = a; c[v] = b; return c; }); if (s < 0) q.reverse();
      if (letter === 'f' && uv) this.quad(corner(-1, -1, 1, 2), corner(1, -1, 1, 2), corner(1, 1, 1, 2), corner(-1, 1, 1, 2), uv);
      else if (segs > 1) this.grid(...q.map((c) => corner(...c, k)), segs, segs, { ao: ao ? 1 : 1 });
      else this.quadI(...q.map((c) => id(...c, k)));
    };
    face(0, 1, 'r'); face(0, -1, 'l'); face(1, 1, 't'); face(1, -1, 'b'); face(2, 1, 'f'); face(2, -1, 'k');
    for (let k = 0; k < 3; k++) for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) { // edges along axis k
      const u = (k + 1) % 3, v = (k + 2) % 3, mk = (e, f) => { const c = [0, 0, 0]; c[k] = e; c[u] = s1; c[v] = s2; return id(...c, f); };
      const q = [mk(-1, u), mk(1, u), mk(1, v), mk(-1, v)]; if (s1 * s2 > 0) q.reverse(); this.quadI(...q);
    }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { const t = [id(sx, sy, sz, 0), id(sx, sy, sz, 1), id(sx, sy, sz, 2)]; if (sx * sy * sz < 0) t.reverse(); this.tri(...t); }
    return this;
  }
  /** Surface of revolution about +z. profile = [[radius, z], ...] from the base up; hard edges where a point is repeated. */
  lathe(profile, seg = 12, { cap = true, ao = null } = {}) {
    let prev = null; const ring = (r, z, nr, nz, a) => { const o = this.count; for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); this.v(V(c * r, s * r, z), V(c * nr, s * nr, nz), null, a); } return o; };
    const slope = (i) => { const [r0, z0] = profile[i], [r1, z1] = profile[i + 1], l = Math.hypot(r1 - r0, z1 - z0) || 1; return [(z1 - z0) / l, -(r1 - r0) / l]; };
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, z0] = profile[i], [r1, z1] = profile[i + 1]; if (r0 === r1 && z0 === z1) { prev = null; continue; }
      const n = slope(i), p = prev, nx = i + 2 < profile.length && !(profile[i + 2][0] === r1 && profile[i + 2][1] === z1) ? slope(i + 1) : n;
      const n0 = p ? [(p[0] + n[0]) / 2, (p[1] + n[1]) / 2] : n, n1 = [(nx[0] + n[0]) / 2, (nx[1] + n[1]) / 2];
      const a = ring(r0, z0, ...n0, ao ? ao(i) : 1), b = ring(r1, z1, ...n1, ao ? ao(i + 1) : 1);
      for (let k = 0; k < seg; k++) this.quadI(a + k, a + k + 1, b + k + 1, b + k); prev = n;
    }
    const [r, z] = profile[profile.length - 1];
    if (cap && r > 1e-5) { const c = this.v(V(0, 0, z), V(0, 0, 1)), o = ring(r, z, 0, 1); for (let k = 0; k < seg; k++) this.tri(c, o + k, o + k + 1); }
    return this;
  }
  /** Round tube through points (hard-coded to be short and simple: frames are built per point). */
  tube(pts, r, seg = 6) {
    const rings = pts.map((p, i) => {
      const t = V().subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize(), u = V().crossVectors(t, Math.abs(t.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0)).normalize(), w = V().crossVectors(t, u), o = this.count;
      for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2, n = V().addScaledVector(u, Math.cos(a)).addScaledVector(w, Math.sin(a)); this.v(V().copy(p).addScaledVector(n, typeof r === 'function' ? r(i / (pts.length - 1)) : r), n); } return o;
    });
    for (let i = 1; i < rings.length; i++) for (let k = 0; k < seg; k++) this.quadI(rings[i - 1] + k, rings[i - 1] + k + 1, rings[i] + k + 1, rings[i] + k);
    return this;
  }
  /** Ellipsoid, optionally only a band of it. */
  ball(rx, ry, rz, seg = 14, rows = 10, { ao = null, color = null } = {}) {
    const o = this.count;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
      const f = j / rows * Math.PI, t = i / seg * Math.PI * 2, n = V(Math.sin(f) * Math.cos(t), Math.cos(f), Math.sin(f) * Math.sin(t)); if (color) this.mat.rgb = color(n);
      this.v(V(n.x * rx, n.y * ry, n.z * rz), V(n.x / rx, n.y / ry, n.z / rz), null, ao ? ao(n) : 1);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const k = o + j * (seg + 1) + i; this.quadI(k, k + 1, k + seg + 2, k + seg + 1); }
    return this;
  }
  /**
   * Skin over closed or open loops of equally many points. bands[k] sits between loops k and k+1: { flat: true } keeps its own normal,
   * { flat: false } is a bevel that blends the normals of its neighbours. flip turns the surface over.
   */
  loft(loops, bands, { closed = true, flip = false } = {}) {
    const n = loops[0].length, wrap = (i) => (closed ? (i + n) % n : Math.min(n - 1, Math.max(0, i)));
    const bn = bands.map((b, k) => loops[k].map((p, i) => {
      const q = loops[k + 1], along = V().subVectors(loops[k][wrap(i + 1)], loops[k][wrap(i - 1)]), alongQ = V().subVectors(q[wrap(i + 1)], q[wrap(i - 1)]); along.add(alongQ);
      const N = V().crossVectors(along, V().subVectors(q[i], p)); if (N.lengthSq() < 1e-16) N.set(0, 0, 1); N.normalize(); return flip ? N.negate() : N;
    }));
    bands.forEach((b, k) => {
      const lo = b.flat || k === 0 ? bn[k] : bn[k - 1], hi = b.flat || k === bands.length - 1 ? bn[k] : bn[k + 1]; if (b.mat) this.paint(b.mat); if (b.skip) return;
      const o = this.count, cnt = closed ? n + 1 : n, a0 = b.ao ? b.ao[0] : 1, a1 = b.ao ? b.ao[1] : 1;
      for (let i = 0; i < cnt; i++) this.v(loops[k][i % n], lo[i % n], null, a0); for (let i = 0; i < cnt; i++) this.v(loops[k + 1][i % n], hi[i % n], null, a1);
      for (let i = 0; i < cnt - 1; i++) { const q = [o + i, o + i + 1, o + cnt + i + 1, o + cnt + i]; if (flip) q.reverse(); this.quadI(...q); }
    });
    return this;
  }
  /** Leave out what faces away from the eye (the origin) wherever the head may be within `reach` metres of it: the backs of boxes, screws and mouldings. */
  dropBacks(reach) {
    const { idx, pos } = this, put = new Int32Array(this.count).fill(-1), old = { pos, nor: this.nor, col: this.col, uv: this.uv, aux: this.aux }, a = V(), out = [];
    for (let i = 0; i < idx.length; i += 3) { a.fromArray(pos, idx[i] * 3); _n.crossVectors(_a.fromArray(pos, idx[i + 1] * 3).sub(a), _b.fromArray(pos, idx[i + 2] * 3).sub(a)); if (reach * (Math.abs(_n.x) + Math.abs(_n.y) + Math.abs(_n.z)) > _n.dot(a)) out.push(idx[i], idx[i + 1], idx[i + 2]); }
    this.idx = out; let n = 0; for (const i of out) put[i] = 0; for (let i = 0; i < put.length; i++) if (put[i] === 0) put[i] = n++; for (let i = 0; i < out.length; i++) out[i] = put[out[i]];
    for (const [k, w] of [['pos', 3], ['nor', 4], ['col', 4], ['uv', 2], ['aux', 4]]) { const to = (this[k] = []); for (let i = 0; i < put.length; i++) if (put[i] >= 0) for (let c = 0; c < w; c++) to.push(old[k][i * w + c]); }
    return this;
  }
  /**
   * Put the first `end` indices into a better order: near pieces before far ones, seen from the origin (the eye), so that the graphics card throws
   * away what is hidden before it is shaded. A piece is a run of triangles with corners of its own, so the reuse of corners stays as it was built.
   * What takes up less than `small` of the view (steradians: screws, stitches, bevels) goes behind the rest. Returns how many indices are not small.
   */
  sortPieces(end, small) {
    const { idx, pos } = this, list = [], a = _a, b = _b, c = _n; let start = 0, top = -1, far = 0, size = 0; const close = (i) => { if (i > start) list.push({ start, end: i, far, size }); start = i; far = size = 0; };
    for (let i = 0; i < end; i += 3) {
      const [p, q, r] = [idx[i], idx[i + 1], idx[i + 2]]; if (Math.min(p, q, r) > top) close(i); top = Math.max(top, p, q, r); a.fromArray(pos, p * 3); b.fromArray(pos, q * 3); c.fromArray(pos, r * 3);
      const A = a.length(), B = b.length(), C = c.length(); far = Math.max(far, A, B, C);
      const facing = -(a.x * (b.y * c.z - b.z * c.y) - a.y * (b.x * c.z - b.z * c.x) + a.z * (b.x * c.y - b.y * c.x)); size += Math.max(0, 2 * Math.atan2(facing, A * B * C + a.dot(b) * C + b.dot(c) * A + c.dot(a) * B)); // solid angle of a triangle
    }
    close(end); list.sort((x, y) => (x.size < small) - (y.size < small) || x.far - y.far);
    const out = []; let big = 0; for (const p of list) { for (let i = p.start; i < p.end; i++) out.push(idx[i]); if (p.size >= small) big = out.length; } for (let i = 0; i < end; i++) idx[i] = out[i]; return big;
  }
  /** Build the GPU buffers. extra(k, x,y,z, nx,ny,nz) -> { glow, sky, dir } fills the baked light. */
  geometry(bake) {
    const n = this.count, g = new THREE.BufferGeometry(), N = new Int8Array(n * 4), C = new Uint8Array(n * 4), U = new Uint16Array(n * 2), A = new Uint8Array(n * 4), c8 = (x) => Math.round(Math.min(1, Math.max(0, x)) * 255);
    for (let i = 0; i < n; i++) {
      const p = i * 3, q = i * 4;
      for (let k = 0; k < 3; k++) { N[q + k] = Math.round(this.nor[q + k] * 127); C[q + k] = c8(Math.sqrt(this.col[q + k])); } // albedo stored as its square root: more steps in the darks
      N[q + 3] = Math.round(this.nor[q + 3] * 127); C[q + 3] = c8(this.col[q + 3]);
      U[i * 2] = Math.round(this.uv[i * 2] * 65535); U[i * 2 + 1] = Math.round(this.uv[i * 2 + 1] * 65535);
      const b = bake ? bake(this.pos[p], this.pos[p + 1], this.pos[p + 2], this.nor[q], this.nor[q + 1], this.nor[q + 2]) : null;
      A[q] = this.aux[q]; A[q + 1] = b ? c8(b.glow) : 0; A[q + 2] = c8(b ? b.sky * this.aux[q + 2] : this.aux[q + 2]); A[q + 3] = b ? c8(b.dir * 0.5 + 0.5) : 128;
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('nrm', new THREE.BufferAttribute(N, 4, true));
    g.setAttribute('tint', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2, true)); g.setAttribute('aux', new THREE.BufferAttribute(A, 4, false));
    g.setIndex(n > 65535 ? this.idx : new THREE.BufferAttribute(new Uint16Array(this.idx), 1));
    return g;
  }
}
