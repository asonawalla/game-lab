// Projects world directions and points to CSS pixels with the camera that draws the world, so conformal
// symbols sit exactly on what they describe in any view. Results land in fields: nothing is allocated.
import { Matrix4 } from 'three';

const NEAR = 1; // m; segments are cut here before the perspective divide

export class Projector {
  constructor() {
    this.vp = new Matrix4();
    this.w = 1; this.h = 1;
    this.x = 0; this.y = 0; this.front = true; // result of dir() / point()
    this.pxPerRad = 700;                       // at the view centre
    this.rx = 1; this.ry = 0; this.rz = 0;     // camera right / up / forward in world space
    this.ux = 0; this.uy = 1; this.uz = 0;
    this.fx = 0; this.fy = 0; this.fz = -1;
    this.ax = 0; this.ay = 0; this.bx = 0; this.by = 0; // result of segment()
  }
  update(camera, w, h) {
    camera.updateWorldMatrix(true, false);     // also refreshes matrixWorldInverse
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.w = w; this.h = h;
    const e = camera.matrixWorld.elements;
    this.rx = e[0]; this.ry = e[1]; this.rz = e[2];
    this.ux = e[4]; this.uy = e[5]; this.uz = e[6];
    this.fx = -e[8]; this.fy = -e[9]; this.fz = -e[10];
    this.pxPerRad = 0.5 * h * camera.projectionMatrix.elements[5];
  }
  set(cx, cy, cw) {
    this.front = cw > 1e-5;
    // behind the camera the divide mirrors the image; use the magnitude and push far out so limiting picks the right edge
    const k = this.front ? 1 / cw : 1e3 / Math.max(Math.abs(cw), 1e-3);
    this.x = (cx * k * 0.5 + 0.5) * this.w;
    this.y = (0.5 - cy * k * 0.5) * this.h;
  }
  dir(x, y, z) {
    const m = this.vp.elements;
    this.set(m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[3] * x + m[7] * y + m[11] * z);
  }
  /** Direction given as flight-path angle and track (rad, runway-relative, clockwise). */
  path(gamma, track) { const c = Math.cos(gamma); this.dir(Math.sin(track) * c, Math.sin(gamma), -Math.cos(track) * c); }
  point(x, y, z) {
    const m = this.vp.elements;
    this.set(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[3] * x + m[7] * y + m[11] * z + m[15]);
  }
  /** World segment to screen with near clipping. false when entirely behind. */
  segment(x0, y0, z0, x1, y1, z1) {
    const m = this.vp.elements;
    let w0 = m[3] * x0 + m[7] * y0 + m[11] * z0 + m[15], w1 = m[3] * x1 + m[7] * y1 + m[11] * z1 + m[15];
    if (w0 < NEAR && w1 < NEAR) return false;
    if (w0 < NEAR) { const t = (NEAR - w0) / (w1 - w0); x0 += (x1 - x0) * t; y0 += (y1 - y0) * t; z0 += (z1 - z0) * t; }
    else if (w1 < NEAR) { const t = (NEAR - w1) / (w0 - w1); x1 += (x0 - x1) * t; y1 += (y0 - y1) * t; z1 += (z0 - z1) * t; }
    this.point(x1, y1, z1); this.bx = this.x; this.by = this.y;
    this.point(x0, y0, z0); this.ax = this.x; this.ay = this.y;
    return true;
  }
  /** Does the segment found last pass through this rectangle of the screen? */
  through(l, u, r, d) {
    const dx = this.bx - this.ax, dy = this.by - this.ay; let t0 = 0, t1 = 1;
    for (let e = 0; e < 4; e++) {
      const p = e === 0 ? -dx : e === 1 ? dx : e === 2 ? -dy : dy, q = e === 0 ? this.ax - l : e === 1 ? r - this.ax : e === 2 ? this.ay - u : d - this.ay;
      if (p === 0) { if (q < 0) return false; } else if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p);
    }
    return t0 <= t1;
  }
}
