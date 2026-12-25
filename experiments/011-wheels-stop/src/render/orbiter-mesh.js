// Triangles for the orbiter: one merged geometry per level of detail, one draw call for everything solid.
//
// Moving parts are not separate meshes. Every vertex carries a part number and the vertex shader applies one of PART_COUNT
// rigid transforms (orbiter.js fills them each frame), and a zone number that tells the fragment shader what it is made of.
import * as THREE from 'three';
import * as S from './orbiter-shape.js';

export const PART = Object.freeze({
  HULL: 0, EL_LI: 1, EL_LO: 2, EL_RI: 3, EL_RO: 4, FLAP: 5, RUD_L: 6, RUD_R: 7,
  LEG_L: 8, LEG_R: 9, LEG_N: 10, PIS_L: 11, PIS_R: 12, PIS_N: 13, WH_L: 14, WH_R: 15, WH_N: 16,
  DOOR_L: 17, DOOR_R: 18, NDOOR_L: 19, NDOOR_R: 20, WELL_M: 21, WELL_N: 22, CDOOR: 23,
});
export const PART_COUNT = 24;

export const ZONE = Object.freeze({
  FUSE: 0, WING: 1, ELEVON: 2, FIN: 3, RUDDER: 4, POD: 5, TILE: 6,      // thermal protection, painted by the shader
  GLASS: 7, FRAME: 8, BASE: 9, BELL: 10, BELLIN: 11, TIRE: 12, HUB: 13, PAINT: 14, CHROME: 15,
  WELL: 16, DOORIN: 17, PORT: 18, PANEL: 19,
});

const { REF, GEAR_DIMS: G, smooth } = S;
const P = PART, Z = ZONE, TAU = Math.PI * 2, RAD = Math.PI / 180;
const mix = (a, b, t) => a + (b - a) * t;

/** Drawing coordinates (y out, h up, s aft) to the body frame, for pivots and anchors. */
export const toBody = (y, h, s, out = new THREE.Vector3()) => out.set(y, h + REF.h, s - REF.s);

class Builder {
  constructor(maxV) {
    this.pos = new Float32Array(maxV * 3); this.nor = new Float32Array(maxV * 3); this.uv = new Float32Array(maxV * 2);
    this.info = new Uint8Array(maxV * 4); this.idx = new Uint32Array(maxV * 6); this.nv = 0; this.ni = 0;
    this.o = new Float64Array(3); this.t = new Float64Array(2);
  }
  /**
   * Parametric patch of (nu+1) x (nv+1) vertices. fn(i, j, o) writes o = [y, h, s].
   * opt: part, zone, misc 0..255, uv(i, j, t), ao number | fn(y,h,s,nx,ny,nz), closed (first and last column coincide),
   *      from [y,h,s] = faces look away from this point, or dir [y,h,s] = faces look this way.
   */
  grid(nu, nv, fn, opt) {
    const { pos, nor, uv, info, idx, o, t } = this, v0 = this.nv, i0 = this.ni, w = nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const v = this.nv++; fn(i, j, o);
      pos[v * 3] = o[0]; pos[v * 3 + 1] = o[1]; pos[v * 3 + 2] = o[2]; nor[v * 3] = nor[v * 3 + 1] = nor[v * 3 + 2] = 0;
      if (opt.uv) { opt.uv(i, j, t, o); uv[v * 2] = t[0]; uv[v * 2 + 1] = t[1]; } else uv[v * 2] = uv[v * 2 + 1] = 0;
      info[v * 4] = opt.part ?? 0; info[v * 4 + 1] = opt.zone; info[v * 4 + 2] = 255; info[v * 4 + 3] = opt.misc ?? 0;
    }
    let sign = 0;
    const tri = (a, b, c) => {
      const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2], ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az;
      const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-13) return; // collapsed at a pole
      sign += opt.dir ? nx * opt.dir[0] + ny * opt.dir[1] + nz * opt.dir[2] : nx * (ax - opt.from[0]) + ny * (ay - opt.from[1]) + nz * (az - opt.from[2]);
      idx[this.ni++] = a; idx[this.ni++] = b; idx[this.ni++] = c;
      for (const q of [a, b, c]) { nor[q * 3] += nx; nor[q * 3 + 1] += ny; nor[q * 3 + 2] += nz; }
    };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = v0 + j * w + i, b = a + 1, c = a + w, d = c + 1; tri(a, c, b); tri(b, c, d); }
    if (opt.closed) for (let j = 0; j <= nv; j++) { const a = (v0 + j * w) * 3, b = a + nu * 3; for (let c = 0; c < 3; c++) nor[a + c] = nor[b + c] = nor[a + c] + nor[b + c]; }
    if (sign < 0) for (let i = i0; i < this.ni; i += 3) { const q = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = q; }
    const f = sign < 0 ? -1 : 1, ao = opt.ao;
    for (let v = v0; v < this.nv; v++) {
      let x = nor[v * 3] * f, y = nor[v * 3 + 1] * f, z = nor[v * 3 + 2] * f; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      if (opt.flatten) { const k = opt.flatten; x = mix(x, k.n[0], k.w); y = mix(y, k.n[1], k.w); z = mix(z, k.n[2], k.w); const m = Math.hypot(x, y, z); x /= m; y /= m; z /= m; }
      nor[v * 3] = x; nor[v * 3 + 1] = y; nor[v * 3 + 2] = z;
      if (ao !== undefined) info[v * 4 + 2] = Math.max(0, Math.min(255, 255 * (typeof ao === 'number' ? ao : ao(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], x, y, z))));
    }
    return this;
  }
  /** Surface of revolution round an axis through c along unit d; profile rows [x along, radius]. uv = (turn 0..1, row 0..1). */
  lathe(c, d, prof, seg, opt) {
    const e1 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1], k = e1[0] * d[0] + e1[1] * d[1] + e1[2] * d[2];
    for (let i = 0; i < 3; i++) e1[i] -= d[i] * k; const l = Math.hypot(...e1); for (let i = 0; i < 3; i++) e1[i] /= l;
    const e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]], n = prof.length - 1;
    return this.grid(seg, n, (i, j, o) => {
      const a = (i === seg ? 0 : i) / seg * TAU, ca = Math.cos(a) * prof[j][1], sa = Math.sin(a) * prof[j][1], x = prof[j][0];
      for (let q = 0; q < 3; q++) o[q] = c[q] + d[q] * x + e1[q] * ca + e2[q] * sa;
    }, { uv: opt.polar ? (i, j, t) => { const a = i / seg * TAU; t[0] = Math.cos(a) * prof[j][1]; t[1] = Math.sin(a) * prof[j][1]; } : (i, j, t) => { t[0] = i / seg; t[1] = j / n; }, closed: true, ...opt });
  }
  tube(a, b, r0, r1, seg, opt) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d); for (let i = 0; i < 3; i++) d[i] /= l;
    return this.lathe(a, d, [[0, 0], [0, r0], [l, r1], [l, 0]].slice(opt.open ? 1 : 0, opt.open ? 3 : 4), seg, { from: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], ...opt });
  }
  /** Fan-filled ring of points [y,h,s] looking along dir. */
  cap(pts, dir, opt) {
    let y = 0, h = 0, s = 0; for (const p of pts) { y += p[0]; h += p[1]; s += p[2]; } const n = pts.length; y /= n; h /= n; s /= n;
    const c = opt.centre || [y, h, s];
    return this.grid(n, 1, (i, j, o) => { const p = pts[i % n]; o[0] = j ? c[0] : p[0]; o[1] = j ? c[1] : p[1]; o[2] = j ? c[2] : p[2]; }, { dir, ...opt });
  }
  box(y0, y1, h0, h1, s0, s1, opt) {
    const Y = [y0, y1], H = [h0, h1], T = [s0, s1];
    const face = (f, dir) => this.grid(1, 1, f, { ...opt, dir });
    for (const q of [0, 1]) {
      face((i, j, o) => { o[0] = Y[q]; o[1] = H[i]; o[2] = T[j]; }, [q ? 1 : -1, 0, 0]);
      face((i, j, o) => { o[0] = Y[i]; o[1] = H[q]; o[2] = T[j]; }, [0, q ? 1 : -1, 0]);
      face((i, j, o) => { o[0] = Y[i]; o[1] = H[j]; o[2] = T[q]; }, [0, 0, q ? 1 : -1]);
    }
    return this;
  }
}

// ---- how much sky each bit of the airframe sees, by hand: cheap, and it sells the wing roots and the engine bay
function hullAO(y, h, s, nx, ny) {
  const a = Math.abs(y); let k = 1;
  if (a > 2.4 && a < 3.4 && s > 8 && Math.abs(nx) > 0.6) { const wt = s < 29 ? S.wingH(2.8, s, true) : 3.4; if (h > wt - 0.3) k *= mix(0.52, 1, smooth(0, 1.9, h - wt)); }
  if (a > 2.6 && s > 8 && ny > 0.3 && h < 5) k *= mix(0.58, 1, smooth(2.6, 5.0, a));
  if (s > 27.2 && a > 2.5 && h > 5 && h < 6.6) k *= mix(1, 0.62, smooth(5.2, 6.4, h));
  if (s > 27.0 && a < 1.7 && h > 8.1) k *= mix(1, mix(0.45, 1, smooth(0.35, 1.7, a)) * mix(0.6, 1, smooth(8.4, 9.6, h)), smooth(27.0, 28.2, s));
  if (s > 31.9 && s < 32.6 && a < 3.4) k *= 0.8;
  return k;
}

const DETAIL = [
  { // close up: about 40k triangles
    subs: [3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 2],
    st: [0, 0.015, 0.046, 0.107, 0.2, 0.32, 0.47, 0.69, 0.93, 1.23, 1.6, 2.03, 2.52, 3.03, 3.64, 4.25, 4.71, 4.92, 4.99, 5.09, 5.25, 5.4, 5.55, 5.72, 5.9, 6.05, 6.2, 6.32, 6.45, 6.62, 6.8, 7.0, 7.26, 7.6, 8.1, 8.6, 9.6, 11, 13, 15, 17, 19, 21, 23, 25, 26.4, 27.15, 27.7, 28.3, 29, 29.7, 30.4, 31, 31.6, S.BODY_END],
    chord: 20, spanRows: [1.9, 2.3, 2.55, 2.7, 2.82, 2.95, 3.08, 3.22, 3.38, 3.55, 3.75, 3.95, 4.15, 4.35, 4.55, 4.75, 5.05, 5.4, 5.8, 6.3, 6.9, 7.6, 8.4, 9.2, 9.9, 10.5, 11.0, 11.35, 11.6, 11.77, 11.88],
    bell: 44, bands: true, bellIn: 9, oms: 26, pod: 2, podSt: [27.22, 27.32, 27.45, 27.67, 27.95, 28.3, 28.8, 29.4, 30.2, 31.3, 32.36],
    fin: 14, finA: [8.2, 8.63, 8.89, 9.15, 9.45, 9.8, 10.2, 10.8], finB: [10.8, 11.8, 13.0, 14.3, 15.62], finC: [15.62, 15.98, 16.28, 16.42, 16.5, 16.53],
    elev: 5, wheel: 30, tube: 12, patches: true, frames: true, port: 14, small: true, winRings: [1, 0.66, 0.33, 0], proud: 0.042,
  },
  { // across the airfield: about 8k
    subs: [1, 2, 1, 2, 1, 2, 2, 2, 1, 1, 1],
    st: [0, 0.046, 0.2, 0.47, 0.93, 1.6, 2.52, 3.64, 4.71, 4.99, 5.25, 5.55, 5.9, 6.2, 6.5, 6.9, 7.6, 8.8, 13, 19, 25, 27.15, 29, 31, S.BODY_END],
    chord: 9, spanRows: [1.9, 2.5, 2.8, 3.2, 3.8, 4.35, 4.75, 5.4, 6.3, 8.4, 10.5, 11.35, 11.77, 11.88],
    bell: 18, bands: false, bellIn: 4, oms: 12, pod: 1, podSt: [27.22, 27.45, 28.0, 28.8, 30.2, 32.36],
    fin: 7, finA: [8.2, 8.89, 9.45, 10.2, 10.8], finB: [10.8, 13.0, 15.62], finC: [15.62, 16.28, 16.48, 16.53],
    elev: 2, wheel: 14, tube: 6, patches: false, frames: true, port: 8, small: false, winRings: [1, 0], proud: 0.07,
  },
  { // a couple of kilometres out: about 3k
    subs: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    st: [0, 0.2, 0.69, 1.6, 3.03, 4.9, 5.55, 6.3, 7.6, 14, 27.15, 29, S.BODY_END],
    chord: 5, spanRows: [1.9, 2.7, 3.4, 4.4, 5.4, 8.4, 11.0, 11.77, 11.88],
    bell: 10, bands: false, bellIn: 2, oms: 8, pod: 1, podSt: [27.22, 27.67, 28.8, 32.36],
    fin: 4, finA: [8.2, 9.3, 10.8], finB: [10.8, 15.62], finC: [15.62, 16.4, 16.53],
    elev: 1, wheel: 8, tube: 4, patches: false, frames: false, port: 0, small: false, winRings: [1, 0], proud: 0.12,
  },
];
export const LOD_COUNT = DETAIL.length;

export function buildOrbiterGeometry(lod) {
  const D = DETAIL[lod], b = new Builder(30000);
  fuselage(b, D); windows(b, D); fin(b, D); engines(b, D);
  for (const side of [-1, 1]) { wing(b, D, side); pod(b, D, side); mainGear(b, D, side); noseDoor(b, D, side); }
  noseGear(b, D); bodyFlap(b, D);
  if (D.patches) details(b, D);
  if (D.port) thrusters(b, D);

  // Drawing coordinates -> body frame. Normals keep their axes.
  for (let i = 0; i < b.nv; i++) { b.pos[i * 3 + 1] += REF.h; b.pos[i * 3 + 2] -= REF.s; }
  const g = new THREE.BufferGeometry(), nv = b.nv;
  g.setAttribute('position', new THREE.BufferAttribute(b.pos.slice(0, nv * 3), 3));
  const n8 = new Int8Array(nv * 4); for (let i = 0; i < nv; i++) for (let c = 0; c < 3; c++) n8[i * 4 + c] = Math.round(b.nor[i * 3 + c] * 127);
  const ib = new THREE.InterleavedBuffer(n8, 4);
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 0, true));
  g.setAttribute('aInfo', new THREE.BufferAttribute(b.info.slice(0, nv * 4), 4));
  g.setAttribute('aUv', new THREE.BufferAttribute(b.uv.slice(0, nv * 2), 2));
  g.setIndex(new THREE.BufferAttribute(nv < 65536 ? new Uint16Array(b.idx.subarray(0, b.ni)) : b.idx.slice(0, b.ni), 1));
  // Parts move and the chute trails far behind: give culling one honest sphere instead of recomputing.
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 6, -5), 23);
  return g;
}

function fuselage(b, D) {
  const half = D.subs.reduce((a, c) => a + c, 0), n = half * 2, rings = D.st.map((s) => { const r = new Float64Array((half + 1) * 2); S.fuselageRing(s, D.subs, r); return r; });
  const at = (i, j, o) => { // column 0 = keel, up the right side, over the crown, down the left
    const k = i <= half ? half - i : i - half, r = rings[j], sgn = i <= half ? 1 : -1;
    o[0] = r[k * 2] * sgn; o[1] = r[k * 2 + 1]; o[2] = D.st[j] + S.aftLean(D.st[j], o[1]);
  };
  b.grid(n, D.st.length - 1, at, { zone: Z.FUSE, closed: true, from: [0, 4.8, 14], ao: hullAO });
  const last = [], o = [0, 0, 0]; for (let i = 0; i < n; i++) { at(i, D.st.length - 1, o); last.push([...o]); }
  b.cap(last, [0, 0, 1], { zone: Z.BASE, ao: 0.5, centre: [0, 5.6, 32.28] });
}

function windows(b, D) {
  const N = 28, step = D.small ? 1 : D.frames ? 2 : 4;
  const paint = (poly, sd, overhead) => {
    // round the corners, then inset for the pane
    const pts = [], m = poly.length, per = N / 4;
    for (let i = 0; i < m; i++) {
      const p = poly[i], a = poly[(i + m - 1) % m], c = poly[(i + 1) % m], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lc = Math.hypot(c[0] - p[0], c[1] - p[1]), r = Math.min(0.11, la * 0.4, lc * 0.4);
      for (let q = 0; q < per; q += step) { const t = q / (per - step || 1), u = 1 - t, A = [p[0] + (a[0] - p[0]) / la * r, p[1] + (a[1] - p[1]) / la * r], C = [p[0] + (c[0] - p[0]) / lc * r, p[1] + (c[1] - p[1]) / lc * r];
        pts.push([u * u * A[0] + 2 * u * t * p[0] + t * t * C[0], u * u * A[1] + 2 * u * t * p[1] + t * t * C[1]]); }
    }
    let cs = 0, cy = 0; for (const p of pts) { cs += p[0]; cy += p[1]; } cs /= pts.length; cy /= pts.length;
    const run = [0]; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; run.push(run[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
    const n = pts.length, bolts = Math.round(run[n] / 0.105), inset = (p, d) => { const l = Math.hypot(p[0] - cs, p[1] - cy); return [p[0] + (cs - p[0]) * d / l, p[1] + (cy - p[1]) * d / l]; };
    const lift = (s, y, up, o) => { o[0] = y * sd; o[1] = S.topH(s, y); o[2] = s; // push out along an approximate skin normal
      const e = 0.05, hs = (S.topH(s + e, y) - S.topH(s - e, y)) / (2 * e), hy = (S.topH(s, y + e) - S.topH(s, Math.max(0, y - e))) / (y > e ? 2 * e : y + e), l = Math.hypot(1, hs, hy);
      o[0] -= hy / l * up * sd; o[1] += up / l; o[2] -= hs / l * up; };
    const inner = 0.085, up = overhead ? 0.02 : D.proud; // proud of the skin by more than the skin's own faceting, or it pokes through the glass
    const ring = [[0, 0], [0.025, up + 0.018], [inner - 0.012, up + 0.018], [inner, up - 0.012]];
    const from = [cy * sd * 0.6, S.topH(cs, cy) - 1.5, cs + 0.6];
    if (D.frames) b.grid(n, ring.length - 1, (i, j, o) => { const p = inset(pts[i % n], ring[j][0]); lift(p[0], p[1], ring[j][1], o); }, { zone: Z.FRAME, closed: true, from, uv: (i, j, t) => { t[0] = run[i] / run[n] * bolts; t[1] = j / 3; } });
    // Panes are flat glass: bend the normals most of the way to the pane's own plane so each one catches the sky as a unit.
    const e = [0, 0, 0], q = [0, 0, 0], r = [0, 0, 0]; lift(pts[0][0], pts[0][1], 0, e); lift(pts[(n / 3) | 0][0], pts[(n / 3) | 0][1], 0, q); lift(pts[(2 * n / 3) | 0][0], pts[(2 * n / 3) | 0][1], 0, r);
    const u = [q[0] - e[0], q[1] - e[1], q[2] - e[2]], v = [r[0] - e[0], r[1] - e[1], r[2] - e[2]], nn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...nn) * (nn[1] < 0 ? -1 : 1); for (let i = 0; i < 3; i++) nn[i] /= l;
    const W = D.winRings, gi = D.frames ? inner - 0.02 : 0;
    b.grid(n, W.length - 1, (i, j, o) => { const p = inset(pts[i % n], gi), k = W[j]; lift(cs + (p[0] - cs) * k, cy + (p[1] - cy) * k, up, o); },
      { zone: Z.GLASS, closed: true, from, flatten: { n: nn, w: 0.8 }, misc: overhead ? 1 : 0, uv: (i, j, t) => { const p = pts[i % n], k = W[j]; t[0] = (p[0] - cs) * k; t[1] = (p[1] - cy) * k; } });
  };
  for (const sd of [-1, 1]) { for (const w of S.WINDOWS) paint(w, sd, false); if (D.small) paint(S.OVERHEAD, sd, true); }
}

/** Plan distance from a point to an outline polyline, and how far along the outline the nearest point lies. */
function lineDist(line, a, bb, t) {
  let best = 1e9, run = 0, at = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const p = line[i], q = line[i + 1], ux = q[0] - p[0], uy = q[1] - p[1], L2 = ux * ux + uy * uy, k = Math.max(0, Math.min(1, ((a - p[0]) * ux + (bb - p[1]) * uy) / L2));
    const dx = a - p[0] - ux * k, dy = bb - p[1] - uy * k, d = dx * dx + dy * dy, L = Math.sqrt(L2);
    if (d < best) { best = d; at = run + L * k; } run += L;
  }
  t[0] = Math.sqrt(best); t[1] = at;
}

function wing(b, D, sd) {
  const C = D.chord, rows = [...D.spanRows.map((y) => [y, 1]), [S.WING_TIP + 0.03, 0.72], [S.WING_TIP + 0.045, 0]];
  const at = (i, j, o) => {
    const [y0, k] = rows[j], y = Math.min(y0, S.WING_TIP), le = S.wingLE(y), u = Math.abs(i - C) / C, s = le + (S.WING_AFT - le) * Math.pow(u, 1.9), top = i > C;
    let h = S.wingH(y, s, top);
    if (k < 1) { const m = (S.wingH(y, s, true) + S.wingH(y, s, false)) / 2; h = mix(m, h, k); }
    o[0] = y0 * sd; o[1] = h; o[2] = s;
  };
  b.grid(2 * C, rows.length - 1, at, { zone: Z.WING, from: [5 * sd, 3.4, 26], ao: hullAO, uv: (i, j, t, o) => { lineDist(S.LE_LINE, Math.abs(o[0]), o[2], t); if (i < C) t[0] = -t[0]; } });
  // dark cove the elevons rotate in
  const cr = D.spanRows.filter((y) => y > 2.9), a = S.WING_AFT;
  b.grid(3, cr.length - 1, (i, j, o) => { const y = cr[j]; o[0] = y * sd; o[1] = S.wingH(y, a, i > 1) - (i > 1 ? 0.01 : -0.01); o[2] = i === 0 || i === 3 ? a : a - 0.35; }, { zone: Z.BASE, dir: [0, 0, 1], ao: 0.25 });
  // elevons
  S.ELEVONS.forEach((e, q) => {
    const part = sd < 0 ? (q ? P.EL_LO : P.EL_LI) : (q ? P.EL_RO : P.EL_RI), nr = D.elev, nc = Math.max(2, D.elev);
    const sec = (j) => { const v = j / nr, y = mix(e.h0, e.h1, v), top = S.wingH(y, S.HINGE_S, true), bot = S.wingH(y, S.HINGE_S, false); return { y, yt: mix(e.t0, e.t1, v), top, bot, mid: (top + bot) / 2, r: (top - bot) / 2 }; };
    const R = []; for (let j = 0; j <= nr; j++) R.push(sec(j));
    const skin = (r, u, top, o) => { const y = mix(r.y, r.yt, u), s = mix(S.HINGE_S, S.wingTE(y), u); const m = S.wingH(y, s, top), c = (S.wingH(y, s, true) + S.wingH(y, s, false)) / 2; o[0] = y * sd; o[1] = mix(m, c + (top ? 0.03 : -0.03), Math.pow(u, 6)); o[2] = s; };
    const mid = [((e.h0 + e.h1) / 2) * sd, S.wingH((e.h0 + e.h1) / 2, S.HINGE_S, true) - 0.3, S.HINGE_S + 0.7];
    b.grid(nc, nr, (i, j, o) => skin(R[j], i / nc, true, o), { part, zone: Z.ELEVON, dir: [0, 1, 0], ao: 1, uv: (i, j, t) => { const r = R[j], u = i / nc; t[0] = Math.min(mix(r.y - e.h0, r.yt - e.t0, u), mix(e.h1 - r.y, e.t1 - r.yt, u)); t[1] = (1 - u) * (S.wingTE(r.yt) - S.HINGE_S); } });
    const arc = D.small ? 8 : 4, nb = arc + nc + 1; // rounded nose, lower skin, trailing edge
    const under = (i, j, o) => { const r = R[j]; if (i <= arc) { const a = Math.PI / 2 + i / arc * Math.PI; o[0] = r.y * sd; o[1] = r.mid + Math.sin(a) * r.r; o[2] = S.HINGE_S + Math.cos(a) * r.r * 0.9; } else if (i <= arc + nc) skin(r, (i - arc) / nc, false, o); else skin(r, 1, true, o); };
    b.grid(nb, nr, under, { part, zone: Z.TILE, from: mid, ao: 0.9 });
    for (const j of [0, nr]) { const ring = [], o = [0, 0, 0]; for (let i = 0; i < nb; i++) { under(i, j, o); ring.push([...o]); } for (let i = nc; i > 0; i--) { skin(R[j], i / nc, true, o); ring.push([...o]); } b.cap(ring, [(j ? 1 : -1) * sd, 0, 0], { part, zone: Z.TILE, ao: 0.55 }); }
  });
}

function bodyFlap(b, D) {
  const n = D.small ? 6 : 2, sec = [[32.62, 3.34, 1], [32.52, 3.08, 1], [32.62, 2.80, 1], [33.6, 3.0, 0.55], [34.68, 3.19, 0], [34.70, 3.25, 0], [33.6, 3.36, 0.55]];
  const at = (i, j, o) => { const p = sec[i % sec.length], v = j / n * 2 - 1; o[0] = v * mix(2.85, 3.26, p[2]); o[1] = p[1]; o[2] = p[0]; };
  for (let i = 0; i < sec.length; i++) b.grid(1, n, (q, j, o) => at(i + q, j, o), { part: P.FLAP, zone: Z.TILE, from: [0, 3.1, 33.4], ao: 0.85 });
  for (const v of [0, n]) b.cap(sec.map((_, i) => { const o = [0, 0, 0]; at(i, v, o); return o; }), [v ? 1 : -1, 0, 0], { part: P.FLAP, zone: Z.TILE, ao: 0.8 });
}

function fin(b, D) {
  const C = D.fin, t = [0, 0];
  const half = (h, s) => { const le = S.finLE(h), hi = S.finHinge(Math.max(h, 10.7)), x = (s - le) / (hi - le), T = S.finHalf(h); return x <= 1 ? T * S.finSection(Math.max(0, x)) : h < 10.8 ? T : T * (1 - 0.86 * Math.min(1, (s - hi) / (S.finTE(h) - hi))); };
  const patch = (rows, rear, flat) => {
    b.grid(2 * C, rows.length - 1, (i, j, o) => {
      const h = rows[j], u = Math.abs(i - C) / C, le = S.finLE(h), s = le + (rear(h) - le) * Math.pow(u, 1.8), k = flat && h > 16.4 ? Math.sqrt(Math.max(0, (16.53 - h) / 0.13)) : 1;
      o[0] = half(h, s) * k * (i > C ? 1 : -1) * (i === C ? 0 : 1); o[1] = h; o[2] = s;
    }, { zone: Z.FIN, from: [0, 12, 33], ao: (y, h, s) => mix(0.55, 1, smooth(8.6, 10.4, h)), uv: (i, j, uv, o) => { lineDist(S.FIN_LINE, o[1], o[2], t); uv[0] = t[0]; uv[1] = (S.finHinge(o[1]) - o[2]) * 0.85; } });
  };
  const spar = (h) => S.finHinge(h) - 0.02, hc = S.CHUTE_ATTACH;
  patch(D.finA, () => 32.68); patch(D.finB, spar); patch(D.finC, S.finTE, true);
  const wall = (rows, sAt, z, ao) => b.grid(1, rows.length - 1, (i, j, o) => { const h = rows[j]; o[1] = h; o[2] = sAt(h); o[0] = half(h, o[2]) * (i ? 1 : -1); }, { zone: z, dir: [0, 0, 1], ao });
  wall(D.finB, spar, Z.BASE, 0.4); wall([8.2, 9.86], () => 32.68, Z.BASE, 0.7);
  // underside of the tip cap, closing the gap above the rudder
  b.grid(1, 2, (i, j, o) => { const s = mix(S.finHinge(15.62), S.finTE(15.62), j / 2); o[0] = half(15.62, s) * (i ? 1 : -1); o[1] = 15.62; o[2] = s; }, { zone: Z.BASE, dir: [0, -1, 0], ao: 0.5 });
  // fairing under the rudder, above the drag chute compartment
  const A = [[32.4, 10.80, 0.375], [33.4, 10.66, 0.24], [34.26, 10.52, 0.05]], B = [[32.66, 9.86, 0.40], [33.5, 10.14, 0.25], [34.18, 10.38, 0.05]];
  for (const q of [-1, 1]) b.grid(2, 1, (i, j, o) => { const p = (j ? A : B)[i]; o[0] = p[2] * q; o[1] = p[1]; o[2] = p[0]; }, { zone: Z.FIN, dir: [q, 0, 0], ao: 0.8, uv: (i, j, uv) => { uv[0] = 3; uv[1] = 3; } });
  b.grid(2, 1, (i, j, o) => { const p = B[i]; o[0] = p[2] * (j ? 1 : -1); o[1] = p[1]; o[2] = p[0]; }, { zone: Z.BASE, dir: [0, -1, 0], ao: 0.6 });
  b.grid(2, 1, (i, j, o) => { const p = A[i]; o[0] = p[2] * (j ? 1 : -1); o[1] = p[1]; o[2] = p[0]; }, { zone: Z.BASE, dir: [0, 1, 0], ao: 0.6 });
  b.grid(1, 1, (i, j, o) => { o[0] = 0.05 * (j ? 1 : -1); o[1] = i ? 10.52 : 10.38; o[2] = i ? 34.26 : 34.18; }, { zone: Z.TILE, dir: [0, 0, 1] });
  if (D.small) b.box(-0.33, 0.33, 9.25, 9.80, 32.68, 32.74, { part: P.CDOOR, zone: Z.PAINT, ao: 0.8 });

  // rudder / speedbrake: two half panels, split down the middle
  const R = S.RUDDER, nu = D.small ? 4 : 1, nv = D.small ? 4 : 1;
  for (const q of [-1, 1]) {
    const part = q < 0 ? P.RUD_L : P.RUD_R;
    const at = (u, v, outer, o) => { const s = mix(mix(R.a[0], R.b[0], u), mix(R.c[0], R.d[0], u), v), h = mix(mix(R.a[1], R.b[1], u), mix(R.c[1], R.d[1], u), v); o[1] = h; o[2] = s; o[0] = q * (outer ? mix(S.finHalf(h) * 0.98, 0.035, Math.pow(u, 0.95)) : 0.006); };
    const edge = (i, j, t2) => { const u = i / nu, v = j / nv, L = mix(1.62, 1.12, v); t2[0] = (1 - u) * L; t2[1] = v * 5.0; };
    b.grid(nu, nv, (i, j, o) => at(i / nu, j / nv, true, o), { part, zone: Z.RUDDER, dir: [q, 0, 0], misc: 1, uv: edge });
    b.grid(nu, nv, (i, j, o) => at(i / nu, j / nv, false, o), { part, zone: Z.RUDDER, dir: [-q, 0, 0], misc: 0, uv: edge, ao: 0.7 });
    b.grid(1, nv, (i, j, o) => at(0, j / nv, !!i, o), { part, zone: Z.TILE, dir: [0, 0, -1], ao: 0.6 });
    b.grid(1, nv, (i, j, o) => at(1, j / nv, !!i, o), { part, zone: Z.TILE, dir: [0, 0, 1] });
    for (const v of [0, 1]) b.grid(nu, 1, (i, j, o) => at(i / nu, v, !!j, o), { part, zone: Z.TILE, dir: [0, v ? 1 : -1, 0], ao: 0.8 });
  }
}

function pod(b, D, sd) {
  const F = S.POD_FRONT, L = S.POD_FULL, m = (F.length - 1) * D.pod, st = D.podSt;
  const cr = (A, i, c) => { // Catmull-Rom through the section table
    const x = i / D.pod, k = Math.min(A.length - 2, Math.floor(x)), u = x - k, p1 = A[k][c], p2 = A[k + 1][c], p0 = k ? A[k - 1][c] : 2 * p1 - p2, p3 = k < A.length - 2 ? A[k + 2][c] : 2 * p2 - p1;
    return u ? 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u) : p1;
  };
  const step = D.pod === 1 && !D.small && st.length < 5 ? 2 : 1, n = m / step;
  const at = (i, j, o) => { const s = st[j], g = S.podGrow(s); o[0] = mix(cr(F, i * step, 0), cr(L, i * step, 0), g) * sd; o[1] = mix(cr(F, i * step, 1), cr(L, i * step, 1), g); o[2] = s; };
  b.grid(n, st.length - 1, at, { zone: Z.POD, from: [2.2 * sd, 7.6, 30], ao: (y, h, s) => mix(0.42, 1, smooth(0.4, 1.8, Math.abs(y) + Math.max(0, h - 9) * 0.6)) * mix(0.75, 1, smooth(6.4, 7.4, h)) });
  const front = [], back = [], o = [0, 0, 0]; for (let i = 0; i <= n; i++) { at(i, 0, o); front.push([...o]); at(i, st.length - 1, o); back.push([...o]); }
  b.cap(back, [0, 0, 1], { zone: Z.BASE, ao: 0.75 }); b.cap(front, [0, 0, -1], { zone: Z.POD, ao: 0.6 });
  // aft thruster housing
  const H = [[2.45, 7.35], [3.02, 8.36], [3.42, 8.38], [3.77, 8.08], [3.86, 7.75], [3.74, 7.30], [3.45, 6.87], [2.98, 6.52], [2.62, 6.75]], hs = [[32.36, 1], [33.32, 1], [33.6, 0.86]];
  const hp = (i, j) => { const p = H[i % H.length], k = hs[j][1]; return [mix(3.2, p[0], k) * sd, mix(7.45, p[1], k), hs[j][0]]; };
  const put = (o2, p) => { o2[0] = p[0]; o2[1] = p[1]; o2[2] = p[2]; };
  for (let i = 0; i < H.length; i++) b.grid(1, 2, (q, j, o2) => put(o2, hp(i + q, j)), { zone: i === H.length - 1 || i === 0 ? Z.BASE : Z.POD, from: [3.2 * sd, 7.45, 32.8], ao: 0.9, misc: 1 });
  b.cap(H.map((_, i) => hp(i, 2)), [0, 0, 1], { zone: Z.BASE, ao: 0.8 });
  if (D.small) b.box(3.08 * sd, 3.86 * sd, 7.28, 7.64, 33.3, 33.88, { zone: Z.BASE, ao: 0.9 });
}

const axis = (up, out) => { const a = up * RAD, c = out * RAD; return [Math.sin(c) * Math.cos(a), Math.sin(a), Math.cos(c) * Math.cos(a)]; };
function engines(b, D) {
  for (const m of S.SSME.mounts) {
    const d = axis(m.up, m.out), prof = [], E = S.SSME, n = D.bands ? 8 : D.bell > 12 ? 5 : 3;
    for (let i = 0; i <= n; i++) { const x = mix(E.start, E.exit, i / n); prof.push([x, E.bell(x)]); }
    if (D.bands) { for (const x of E.bands) { const r = E.bell(x); prof.push([x - 0.045, r + 0.002], [x - 0.03, r + 0.045], [x + 0.03, r + 0.05], [x + 0.045, r + 0.006]); } prof.push([E.exit, E.bell(E.exit) + 0.03]); }
    prof.sort((p, q) => p[0] - q[0]);
    const aoAt = (y, h, s) => mix(0.42, 1, smooth(32.4, 34.6, s));
    b.lathe(m.g, d, prof, D.bell, { zone: Z.BELL, from: [m.g[0] + d[0] * 2, m.g[1] + d[1] * 2, m.g[2] + d[2] * 2], ao: aoAt });
    const inn = []; for (let i = 0; i <= D.bellIn; i++) { const x = mix(E.exit, 1.0, Math.pow(i / D.bellIn, 0.9)); inn.push([x, i === D.bellIn ? 0 : x < 1.3 ? 0.36 : E.bell(x) - 0.035]); }
    b.lathe(m.g, d, inn, D.bell, { zone: Z.BELLIN, dir: d, ao: (y, h, s) => mix(0.3, 1, smooth(1.0, 3.92, (y - m.g[0]) * d[0] + (h - m.g[1]) * d[1] + (s - m.g[2]) * d[2])) });
    b.lathe(m.g, d, [[E.exit, E.bell(E.exit) + 0.03], [E.exit + 0.012, E.bell(E.exit) - 0.005], [E.exit, E.bell(E.exit) - 0.035]], D.bell, { zone: Z.BELL, misc: 2, dir: d });
    // domed heat shield, with the pale blanket boot round the engine
    b.lathe(m.g, d, m.out ? [[0.86, 1.36], [1.30, 1.30], [1.47, 1.10], [1.50, 0.92]] : [[0.9, 1.40], [1.62, 1.36], [1.84, 1.14], [1.86, 0.95]], D.bell, { zone: Z.BASE, dir: d, ao: 0.6 });
    b.lathe(m.g, d, m.out ? [[1.50, 0.92], [1.44, 0.72], [1.34, 0.48]] : [[1.86, 0.95], [1.72, 0.76], [1.60, 0.55]], D.bell, { zone: Z.BASE, misc: 200, dir: d, ao: 0.62 });
  }
  for (const sd of [-1, 1]) {
    const O = S.OMS, g = [O.g[0] * sd, O.g[1], O.g[2]], d = axis(O.up, O.out * sd), p = [], q = [], n = D.small ? 7 : 3;
    for (let i = 0; i <= n; i++) { const x = mix(O.start - 0.25, O.exit, i / n); p.push([x, O.bell(Math.max(O.start, x))]); const xi = mix(O.exit, O.start, i / n); q.push([xi, i === n ? 0 : O.bell(xi) - 0.02]); }
    b.lathe(g, d, p, D.oms, { zone: Z.BELL, misc: 1, from: [g[0] + d[0] * 0.8, g[1] + d[1] * 0.8, g[2] + d[2] * 0.8], ao: (y, h, s) => mix(0.5, 1, smooth(32.4, 33.4, s)) });
    b.lathe(g, d, q, D.oms, { zone: Z.BELLIN, misc: 1, dir: d, ao: (y, h, s) => mix(0.3, 1, smooth(32.5, 33.9, s)) });
    if (D.small) b.lathe(g, d, [[-0.05, 0.66], [0.12, 0.62], [0.2, 0.45], [0.2, 0.28]], D.oms, { zone: Z.BASE, dir: d, ao: 0.7 });
  }
}

function tyre(b, D, part, y, h, s, R, W, hubOut) {
  const w = W / 2, n = D.wheel, c = [y, h, s], d = [1, 0, 0], full = D.small;
  const prof = full ? [[-w * 0.62, R * 0.50], [-w * 0.92, R * 0.62], [-w, R * 0.80], [-w * 0.86, R * 0.93], [-w * 0.55, R * 0.99], [0, R], [w * 0.55, R * 0.99], [w * 0.86, R * 0.93], [w, R * 0.80], [w * 0.92, R * 0.62], [w * 0.62, R * 0.50]]
    : [[-w * 0.8, R * 0.5], [-w, R * 0.8], [-w * 0.6, R], [w * 0.6, R], [w, R * 0.8], [w * 0.8, R * 0.5]];
  b.lathe(c, d, prof, n, { part, zone: Z.TIRE, from: c, ao: 0.95, uv: (i, j, t) => { t[0] = prof[j][0] / w; t[1] = prof[j][1] / R; } });
  for (const q of [-1, 1]) b.lathe(c, d, full ? [[q * w * 0.62, R * 0.51], [q * w * 0.42, R * 0.44], [q * w * 0.34, R * 0.2], [q * w * 0.46, R * 0.16], [q * w * 0.46, 0]] : [[q * w * 0.7, R * 0.51], [q * w * 0.5, 0]], full ? 24 : n, { part, zone: Z.HUB, dir: [q, 0, 0], polar: true, misc: q === hubOut ? 1 : 0, ao: q === hubOut ? 1 : 0.6 });
}

function mainGear(b, D, sd) {
  const y = sd * G.track / 2, L = sd < 0, leg = L ? P.LEG_L : P.LEG_R, pis = L ? P.PIS_L : P.PIS_R, wh = L ? P.WH_L : P.WH_R, n = D.tube, s = REF.s, piv = G.mainPivot, axle = G.mainRadius - REF.h;
  const w = { zone: Z.PAINT, part: leg, ao: (a, h) => mix(1, 0.45, smooth(1.4, 2.8, h)) };
  b.tube([y, piv.h, piv.s], [y, 1.46, s - 0.01], 0.155, 0.145, n, w);
  b.tube([y, 1.62, s - 0.01], [y, 1.28, s], 0.185, 0.185, n, w);
  for (const q of [-1, 1]) {
    b.tube([y + q * 0.70, 2.78, 22.35], [y + q * 0.07, 1.52, 23.68], 0.062, 0.07, D.small ? 8 : 4, w);
    if (D.small) { b.tube([y + q * 0.55, piv.h, piv.s], [y + q * 0.05, 1.95, 23.74], 0.05, 0.05, 6, w); b.tube([y + q * 0.36, 2.15, 23.02], [y, 2.2, 23.70], 0.03, 0.03, 5, w); }
  }
  if (D.small) { b.tube([y - 0.62, 2.62, 22.52], [y + 0.62, 2.62, 22.52], 0.045, 0.045, 6, w); b.tube([y - sd * 0.12, 1.4, s + 0.17], [y - sd * 0.12, 2.5, s + 0.12], 0.035, 0.035, 6, { ...w, zone: Z.CHROME }); }
  const c = { zone: Z.CHROME, part: pis }, p = { zone: Z.PAINT, part: pis };
  b.tube([y, 2.2, s], [y, axle + 0.12, s], 0.105, 0.105, n, c);
  b.tube([y - G.mainHalf + 0.1, axle, s], [y + G.mainHalf - 0.1, axle, s], 0.095, 0.095, n, p);
  if (D.small) {
    b.box(y - 0.14, y + 0.14, axle - 0.13, axle + 0.17, s - 0.14, s + 0.14, p);
    for (const q of [-1, 1]) { b.tube([y + q * 0.09, axle + 0.05, s + 0.12], [y + q * 0.035, axle + 0.42, s + 0.36], 0.03, 0.03, 6, p); b.tube([y + q * 0.035, axle + 0.42, s + 0.36], [y + q * 0.09, axle + 0.86, s + 0.13], 0.03, 0.03, 6, p); b.lathe([y + q * 0.235, axle, s], [1, 0, 0], [[-0.06, 0.1], [-0.06, 0.25], [0.06, 0.25], [0.06, 0.1]], 16, { zone: Z.CHROME, misc: 1, part: pis, from: [y + q * 0.235, axle, s], ao: 0.7 }); }
  }
  for (const q of [-1, 1]) tyre(b, D, wh, y + q * G.mainHalf, axle, s, G.mainRadius, G.mainWidth, q);
  doorPair(b, D, sd, L ? P.DOOR_L : P.DOOR_R, S.WELL_MAIN, (yy, ss) => S.wingH(yy, ss, false), P.WELL_M, 1);
}

/** Closed door plus the dark opening behind it. Doors are modelled shut, flush with the skin, and swing about their outer edge. */
function doorPair(b, D, sd, part, W, skin, wellPart, kind) {
  const nu = D.small ? 5 : 2, nv = D.small ? 8 : 2, at = (u, v, up, o) => { const y = mix(W.y0 + 0.01, W.y1, u), s = mix(W.s0, W.s1, v); o[0] = y * sd; o[1] = skin(y, s) + up; o[2] = s; };
  const uv = (i, j, t) => { t[0] = mix(0, W.y1 - W.y0, i / nu); t[1] = mix(0, W.s1 - W.s0, j / nv); };
  b.grid(nu, nv, (i, j, o) => at(i / nu, j / nv, -0.016, o), { part, zone: Z.TILE, dir: [0, -1, 0], misc: 1, ao: 0.95 });
  b.grid(nu, nv, (i, j, o) => at(i / nu, j / nv, 0.055, o), { part, zone: Z.DOORIN, dir: [0, 1, 0], ao: 0.85, uv });
  for (const v of [0, 1]) b.grid(nu, 1, (i, j, o) => at(i / nu, v, j ? 0.055 : -0.016, o), { part, zone: Z.DOORIN, dir: [0, 0, v ? 1 : -1], misc: 1 });
  for (const u of [0, 1]) b.grid(1, nv, (i, j, o) => at(u, j / nv, i ? 0.055 : -0.016, o), { part, zone: Z.DOORIN, dir: [(u ? 1 : -1) * sd, 0, 0], misc: 1 });
  b.grid(nu, nv, (i, j, o) => at(i / nu, j / nv, -0.008, o), { part: wellPart, zone: Z.WELL, dir: [0, -1, 0], misc: kind, uv });
}
function noseDoor(b, D, sd) { doorPair(b, D, sd, sd < 0 ? P.NDOOR_L : P.NDOOR_R, S.WELL_NOSE, (y, s) => S.botH(s, y), P.WELL_N, 2); }

/** Height of the unloaded nose wheel's contact point: exactly where the sim says it meets the ground (sitPitch). */
export const NOSE_CONTACT_H = (REF.s - G.noseS) * Math.tan(-G.sitPitch) - REF.h;
function noseGear(b, D) {
  const n = D.tube, s = G.noseS, piv = G.nosePivot, axle = NOSE_CONTACT_H + G.noseRadius;
  const w = { zone: Z.PAINT, part: P.LEG_N, ao: (a, h) => mix(1, 0.5, smooth(2.0, 3.2, h)) };
  b.tube([0, piv.h, piv.s], [0, 2.02, s], 0.105, 0.10, n, w); b.tube([0, 2.12, s], [0, 1.92, s], 0.13, 0.13, n, w);
  for (const q of [-1, 1]) b.tube([q * 0.34, 3.35, 2.55], [q * 0.05, 2.18, 3.46], 0.035, 0.04, D.small ? 7 : 3, w);
  const p = { zone: Z.PAINT, part: P.PIS_N };
  b.tube([0, 2.6, s], [0, axle, s], 0.068, 0.068, n, { zone: Z.CHROME, part: P.PIS_N });
  b.tube([-G.noseHalf + 0.05, axle, s], [G.noseHalf - 0.05, axle, s], 0.055, 0.055, n, p);
  if (D.small) for (const q of [-1, 1]) { b.tube([q * 0.05, axle + 0.05, s + 0.06], [q * 0.025, axle + 0.33, s + 0.27], 0.02, 0.02, 5, p); b.tube([q * 0.025, axle + 0.33, s + 0.27], [q * 0.05, axle + 0.68, s + 0.1], 0.02, 0.02, 5, p); }
  for (const q of [-1, 1]) tyre(b, D, P.WH_N, q * G.noseHalf, axle, s, G.noseRadius, G.noseWidth, q);
}

/** Rectangular patch laid on the fuselage side, a finger's width proud. */
function sidePatch(b, sd, s0, s1, h0, h1, zone, misc, up = 0.016) {
  const nh = h1 - h0 > 0.4 ? 3 : 1;
  b.grid(1, nh, (i, j, o) => { const s = i ? s1 : s0, h = mix(h0, h1, j / nh); o[0] = (S.sideY(s, h) + up) * sd; o[1] = h; o[2] = s; }, { zone, misc, dir: [sd, 0, 0], ao: hullAO, uv: (i, j, t) => { t[0] = i * 2 - 1; t[1] = j / nh * 2 - 1; } });
}
function details(b) {
  for (const sd of [-1, 1]) {
    for (const [s, l] of S.HINGES) sidePatch(b, sd, s - l, s + l, 6.42, 6.60, Z.TILE, 1, 0.03);
    // access panels, vents and the launch umbilical plate
    for (const [s0, s1, h0, h1, m] of [[12.19, 13.10, 4.40, 5.28, 0], [14.50, 15.90, 4.68, 5.50, 0], [8.64, 8.94, 4.62, 4.95, 0], [9.62, 9.87, 4.38, 4.88, 1], [26.90, 27.24, 4.42, 4.68, 1],
      [28.05, 29.05, 5.20, 6.28, 2], [29.12, 29.62, 4.78, 5.10, 1], [29.72, 30.12, 4.78, 5.10, 0], [30.20, 30.56, 4.78, 5.0, 0], [29.78, 30.1, 4.36, 4.6, 1], [24.7, 25.1, 5.92, 6.06, 1], [19.2, 19.6, 5.92, 6.06, 1], [14.0, 14.4, 5.98, 6.10, 1]]) sidePatch(b, sd, s0, s1, h0, h1, Z.PANEL, m);
  }
}
/** Discs lying on a surface for thruster ports: centre, two half axes (each a vector), raised a little. */
function port(b, D, c, u, v, dir, misc = 0) {
  b.grid(D.port, 1, (i, j, o) => { const a = i / D.port * TAU, k = j ? 0 : 1; for (let q = 0; q < 3; q++) o[q] = c[q] + (u[q] * Math.cos(a) + v[q] * Math.sin(a)) * k; }, { zone: Z.PORT, misc, dir, uv: (i, j, t) => { const a = i / D.port * TAU, k = j ? 0 : 1; t[0] = Math.cos(a) * k; t[1] = Math.sin(a) * k; } });
}
function thrusters(b, D) {
  const e = 0.03, up = 0.018;
  const topPort = (s, y, rs, ry) => { const hs = (S.topH(s + e, y) - S.topH(s - e, y)) / (2 * e), hy = Math.sign(y) * (S.topH(s, Math.abs(y) + e) - S.topH(s, Math.max(0, Math.abs(y) - e))) / (Math.abs(y) > e ? 2 * e : Math.abs(y) + e), sag = 0.5 * ry * ry * 0.35;
    port(b, D, [y, S.topH(s, y) + up + sag * 0.3, s], [0, hs * rs, rs], [ry, hy * ry, 0], [0, 1, -0.3]); };
  const sidePort = (sd, s, h, rs, rh, tilt = 0) => { const y = S.sideY(s, h), ys = (S.sideY(s + e, h) - S.sideY(s - e, h)) / (2 * e), yh = (S.sideY(s, h + e) - S.sideY(s, h - e)) / (2 * e), c = Math.cos(tilt), q = Math.sin(tilt);
    port(b, D, [(y + up) * sd, h, s], [(ys * c + yh * q) * rs * sd, q * rs, c * rs], [(-ys * q + yh * c) * rh * sd, c * rh, -q * rh], [sd, 0, 0]); };
  for (const y of [-0.40, 0, 0.40]) { topPort(1.86, y, 0.33, 0.165); topPort(2.89, y * 0.93, 0.13, 0.13); }
  for (const sd of [-1, 1]) {
    sidePort(sd, 2.50, 5.02, 0.155, 0.35, 0.12); sidePort(sd, 2.86, 5.02, 0.155, 0.35, 0.12); sidePort(sd, 3.21, 5.37, 0.15, 0.15); sidePort(sd, 3.26, 5.0, 0.15, 0.15); sidePort(sd, 2.27, 4.92, 0.07, 0.12);
    for (const s of [32.55, 32.90, 33.25, 33.58]) port(b, D, [(3.86 - (s > 33.4 ? 0.02 : 0)) * sd + 0.015 * sd, 7.52, s], [0, 0, 0.135], [0.02 * sd, 0.135, 0], [sd, 0, 0]);
    for (const s of [32.55, 32.88, 33.2]) port(b, D, [3.22 * sd, 8.395, s], [0, 0, 0.13], [0.13, 0.0, 0], [0, 1, 0]);
    for (const y of [3.27, 3.60]) port(b, D, [y * sd, 7.47, 33.895], [0.125, 0, 0], [0, 0.125, 0], [0, 0, 1]);
  }
}
