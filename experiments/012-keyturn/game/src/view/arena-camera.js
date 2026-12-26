// The battlefield camera. For any view direction there is one closest position that keeps a set of points
// inside the part of the screen the HUD leaves free; it is solved exactly every frame, so folding,
// rotating and panel changes are all the same smooth move and the board is always as large as it can be.
import * as THREE from '../../vendor/three.module.min.js';
import { CELLS, X, Z, HEX_R, ROWS, ROW, COL, rowLen } from '../sim/hex.js';
import { SLOTS } from './arena.js';

const LENS = 2.25;                       // focal length over the larger side of the free area: a long, calm lens
const ELEV = [52, 53.5, 55, 56.5, 58].map((d) => (d * Math.PI) / 180);
const MARGIN = { x: 4, top: 3, bottom: 4 };
const CLEAR = { top: 0.26, low: 0.9 };   // how far down the free area a base must stand to have its missile seen
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);

const POINTS = (() => {
  const l = [], add = (x, y, z) => l.push(x, y, z);
  for (let i = 0; i < CELLS; i++) {
    if (ROW[i] !== 0 && ROW[i] !== ROWS - 1 && COL[i] !== 0 && COL[i] !== rowLen(ROW[i]) - 1) continue;
    for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + (k * Math.PI) / 3; add(X[i] + Math.cos(a) * HEX_R, 0, Z[i] + Math.sin(a) * HEX_R); }
    add(X[i], 1.15, Z[i]);
  }
  for (const s of [-1, 1]) {
    for (const k in SLOTS) { add(s * 11.85, 0, SLOTS[k][1]); add(s * 11.6, 1.05, SLOTS[k][1]); }
    add(s * 10.6, 2.1, 0);
  }
  return new Float32Array(l);
})();

export class CameraRig {
  constructor() {
    this.camera = new THREE.PerspectiveCamera(20, 1, 1, 400);
    this.r = new THREE.Vector3(); this.u = new THREE.Vector3(); this.f = new THREE.Vector3();
    this.phi = 0; this.from = 0; this.to = 0; this.swing = 1; this.elev = ELEV[0]; this.elevTo = ELEV[0];
    this.rect = null; this.rectTo = { l: 0, t: 0, r: 100, b: 100 }; this.w = this.h = 100;
    this.trauma = 0; this.t = 0; this.fin = null; this.intro = 1; this.calm = false; this.unit = 20;
    this.held = false; this.eye = { x: 0, on: false, next: false, wait: 0, k: 0 };
    this.c = { x: 0, y: 0, f: 0 }; this.points = POINTS; this.port = null;
  }
  // The silo's raised missile is the other clock of the match, so a silo in the back row gets headroom under the console.
  stage(map) {
    this.points = new Float32Array(POINTS.length + 3); this.points.set(POINTS); this.points.set([X[map.silo], 2.4, Z[map.silo]], POINTS.length);
    if (this.port) this.setViewport({ ...this.port, snap: true });
  }
  setViewport({ w, h, insets, snap }) {
    this.w = w; this.h = h; this.port = { w, h, insets };
    const i = insets || { top: 0, right: 0, bottom: 0, left: 0 };
    let l = i.left + MARGIN.x, t = i.top + MARGIN.top, r = w - i.right - MARGIN.x, b = h - i.bottom - MARGIN.bottom;
    if (r - l < 80) { l = 0; r = w; } if (b - t < 80) { t = 0; b = h; }
    this.rectTo = { l, t, r, b };
    const to = w > h ? 0 : Math.PI / 2;
    if (!this.rect || snap) { this.rect = { ...this.rectTo }; this.phi = this.from = this.to = to; this.swing = 1; } else if (to !== this.to) { this.from = this.phi; this.to = to; this.swing = 0; this.rect = { ...this.rectTo }; }
    this.focal = LENS * Math.max(r - l, b - t);
    let best = 0;
    for (const e of ELEV) { this._axes(to, e); const c = this._solve(this.rectTo), s = this.focal / -c.f; const area = s * s * Math.sin(e); if (area > best * 1.004) { best = area; this.elevTo = e; } }
    if (!this._ready || snap) { this.elev = this.elevTo; this._ready = true; }
    this.update(0);
  }
  _axes(phi, e) {
    const c = Math.cos(e), s = Math.sin(e), sp = Math.sin(phi), cp = Math.cos(phi);
    this.f.set(sp * c, -s, -cp * c); this.r.set(cp, 0, sp); this.u.set(sp * s, c, -cp * s);
  }
  _solve(q) {
    const th = (q.r - q.l) / 2 / this.focal, tv = (q.b - q.t) / 2 / this.focal, { r, u, f } = this;
    let A = -1e9, B = -1e9, C = -1e9, D = -1e9;
    for (let i = 0, l = this.points, n = l.length; i < n; i += 3) {
      const px = l[i], py = l[i + 1], pz = l[i + 2];
      const x = px * r.x + pz * r.z, y = px * u.x + py * u.y + pz * u.z, d = px * f.x + py * f.y + pz * f.z, h = d * th, v = d * tv;
      if (x - h > A) A = x - h; if (-x - h > B) B = -x - h; if (y - v > C) C = y - v; if (-y - v > D) D = -y - v;
    }
    const o = this.c; o.x = (A - B) / 2; o.y = (C - D) / 2; o.f = Math.min(-(A + B) / (2 * th), -(C + D) / (2 * tv));
    return o;
  }
  get settled() { const q = this.rect, p = this.rectTo; return this.swing >= 1 && this.elev === this.elevTo && q.l === p.l && q.t === p.t && q.r === p.r && q.b === p.b; }
  shake(a) { this.trauma = Math.min(1, this.trauma + a); }
  // Slow push toward one end of the board.
  finale(x) { this.fin = { x, t: 0 }; }
  // For a moment the ends of an upright board matter more than its middle: slide just far enough that the spot at x
  // stands clear of the panels, and slide back after, slowly enough that a finger on its way down still lands on its target. While `held` (a finger is down) the board does not move at all.
  look(x, wait = 0) { const e = this.eye; e.x = x; e.next = true; e.wait = wait; }
  leave(wait = 0) { const e = this.eye; e.next = false; e.wait = wait; }
  reset() { this.fin = null; this.trauma = 0; this.intro = 0; Object.assign(this.eye, { on: false, next: false, wait: 0, k: 0 }); }
  _glance(c, q, dt) {
    const e = this.eye;
    if (e.on !== e.next && (e.wait -= dt) <= 0) e.on = e.next;
    if (!this.held) e.k = Math.max(0, Math.min(1, e.k + (e.on ? dt : -dt) / 1.4));
    if (!e.k) return;
    const { u, f } = this, y = e.x * u.x + 0.4 * u.y - c.y, far = (e.x * f.x + 0.4 * f.y - c.f) / this.focal, half = (q.b - q.t) / 2;
    const top = (half - CLEAR.top * half * 2) * far, low = (half - CLEAR.low * half * 2) * far;
    c.y += (y - Math.max(low, Math.min(top, y))) * e.k * e.k * (3 - 2 * e.k) * (this.calm ? 0.6 : 1);
  }

  update(dt) {
    this.t += dt;
    if (this.swing < 1) { this.swing = Math.min(1, this.swing + dt / 0.75); this.phi = this.from + (this.to - this.from) * ease(this.swing); }
    this.elev = Math.abs(this.elev - this.elevTo) < 1e-4 ? this.elevTo : damp(this.elev, this.elevTo, 6, dt);
    const q = this.rect, p = this.rectTo;
    for (const k in p) q[k] = Math.abs(q[k] - p[k]) < 0.2 ? p[k] : damp(q[k], p[k], 9, dt);
    this.intro = Math.min(1, this.intro + dt / 1.5);
    const calm = this.calm ? 0 : 1, away = (1 - this.intro) ** 3 * calm;
    this._axes(this.phi + (Math.sin(this.t * 0.16) * 0.007 + away * 0.1) * calm, this.elev + (Math.sin(this.t * 0.11 + 1) * 0.004 - away * 0.07) * calm);
    const c = this._solve(q), { r, u, f } = this;
    c.f *= 1 + away * 0.16;
    this._glance(c, q, dt);
    if (this.fin) {
      this.fin.t += dt;
      const e = ease(Math.min(1, this.fin.t / 3.8)) * (calm ? 1 : 0.35), x = this.fin.x, y = 0.6;
      c.x += (x * r.x - c.x) * e * 0.9; c.y += (x * u.x + y * u.y - c.y) * e * 0.9; c.f += (x * f.x + y * f.y + c.f * 0.5 - c.f) * e;
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    const s = this.trauma * this.trauma * calm * 0.55, t = this.t;
    const sx = s * (Math.sin(t * 61) * 0.6 + Math.sin(t * 37 + 2) * 0.4), sy = s * (Math.sin(t * 53 + 1) * 0.6 + Math.sin(t * 43 + 4) * 0.4);
    const cam = this.camera;
    cam.position.set(0, 0, 0).addScaledVector(r, c.x + sx).addScaledVector(u, c.y + sy).addScaledVector(f, c.f);
    cam.up.copy(u); cam.quaternion.setFromRotationMatrix(M.makeBasis(r, u, F.copy(f).negate()));
    if (s) cam.rotateZ(s * 0.02 * Math.sin(t * 47));
    // The lens is centred on the free area, not on the screen, so panels never skew the perspective.
    const cx = (q.l + q.r) / 2, cy = (q.t + q.b) / 2, W = 2 * Math.max(cx, this.w - cx), H = 2 * Math.max(cy, this.h - cy), depth = -c.f;
    cam.near = Math.max(1, depth - 30); cam.far = depth + 110;
    cam.fov = (2 * Math.atan(H / 2 / this.focal) * 180) / Math.PI; cam.aspect = W / H;
    cam.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, this.w, this.h);
    cam.updateMatrixWorld();
    this.unit = this.focal / Math.max(1, depth);
  }
  // World point to css pixels.
  toScreen(p, out) { V.copy(p).project(this.camera); out.x = (V.x * 0.5 + 0.5) * this.w; out.y = (0.5 - V.y * 0.5) * this.h; return out; }
  // Css pixels to the ground plane at height y.
  toGround(x, y, out, level = 0) {
    V.set((x / this.w) * 2 - 1, 1 - (y / this.h) * 2, 0.5).unproject(this.camera).sub(this.camera.position);
    const k = (level - this.camera.position.y) / V.y;
    return out.set(this.camera.position.x + V.x * k, level, this.camera.position.z + V.z * k);
  }
}
const M = new THREE.Matrix4(), F = new THREE.Vector3(), V = new THREE.Vector3();
