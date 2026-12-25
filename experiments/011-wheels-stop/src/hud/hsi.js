// The horizontal situation display: orbiter fixed near the bottom pointing up, the world turning beneath it, as on
// the real HORIZ SIT page. Heading alignment circle, the path that is left to fly, runway, and three predictor
// rings at 20/40/60 s: put the rings on the circle and you are flying the turn. Energy bar on the left edge.
import { clamp, damp } from '../shared/math.js';
import { M2NM, G0, DEG } from '../shared/units.js';
import { PHASE } from '../shared/state.js';
import { COLOR } from './strokes.js';

const { GREEN, HOT, AMBER, BEZEL } = COLOR;
const TAU = Math.PI * 2;

export class Hsi {
  constructor() {
    this.k = 0;           // px per metre
    this.l = 0; this.r = 0; this.f = 0; this.b = 0; // smoothed extents of what must be visible: m left, right, ahead, behind
    this.wl = 0; this.wr = 0; this.wf = 0; this.wb = 0;
    this.energy = 0; this.fresh = true;
    // map window and transform for the current frame
    this.x0 = 0; this.y0 = 0; this.x1 = 0; this.y1 = 0;
    this.ox = 0; this.oy = 0; this.px = 0; this.pz = 0; this.ch = 1; this.sh = 0; this.s = 1;
  }
  reset() { this.fresh = true; }

  sx(wx, wz) { return this.ox + ((wx - this.px) * this.ch + (wz - this.pz) * this.sh) * this.k; }
  sy(wx, wz) { return this.oy - ((wx - this.px) * this.sh - (wz - this.pz) * this.ch) * this.k; }
  /** Grow the wanted extents to include a world point with radius rad around it. */
  want(wx, wz, rad) {
    const dx = wx - this.px, dz = wz - this.pz, right = dx * this.ch + dz * this.sh, fwd = dx * this.sh - dz * this.ch;
    if (rad - right > this.wl) this.wl = rad - right;
    if (rad + right > this.wr) this.wr = rad + right;
    if (rad + fwd > this.wf) this.wf = rad + fwd;
    if (rad - fwd > this.wb) this.wb = rad - fwd;
  }

  /** (x,y,w,h): outer frame in CSS px. s: layout scale. t: HUD clock for blinking. back: 0..1 how much the glass hides what is behind it. */
  draw(g, st, rwy, x, y, w, h, s, t, dt, back) {
    const gd = st.guid, hac = gd.hac, x0 = x + 30 * s, y0 = y + 22 * s, x1 = x + w - 5 * s, y1 = y + h - 5 * s;
    g.noClip();
    // a small display of its own: dark glass in a thin bezel, so that it reads against white sand and against the instrument panel alike
    const c = 11 * s, xr = x + w, yb = y + h, m = 6 * s, o = 4 * s;
    g.pen(1, 1, GREEN);
    g.shade(x - m, y - m, w + 2 * m, h + 2 * m, back);
    g.pen(1.6, 0.4 + 0.6 * back, BEZEL); g.box(x - o, y - o, w + 2 * o, h + 2 * o);
    g.pen(0.9, 0.55, GREEN);
    g.line(x, y + c, x, y); g.line(x, y, x + c, y); g.line(xr - c, y, xr, y); g.line(xr, y, xr, y + c);
    g.line(x, yb - c, x, yb); g.line(x, yb, x + c, yb); g.line(xr - c, yb, xr, yb); g.line(xr, yb, xr, yb - c);

    const cone = this.world(g, st, rwy, x0, y0, x1, y1, s, dt);

    // --- header: what to do on the left, track miles left to fly on the right
    const hy = y + 12 * s, nm = Math.max(gd.rangeToGo, 0) * M2NM;
    g.pen(1, 0.95, GREEN);
    g.text('NM', x1 - 2 * s, hy, 8 * s, 1);
    g.num(nm, x1 - 19 * s, hy, 11.5 * s, 1, nm < 100 ? 1 : 0, 1);
    if (gd.sTurn) {
      if (t % 0.8 < 0.55) { g.pen(1.1, 1, AMBER); g.text(gd.sTurn < 0 ? '< S-TRN' : 'S-TRN >', x0 + 2 * s, hy, 10 * s, -1); }
    } else if (cone) {
      const wd = g.num(Math.abs(hac.turnRemaining) * DEG, x0 + 2 * s, hy, 11.5 * s, -1, 0, 1); // degrees of turn left
      g.text(hac.dir >= 0 ? '* R' : '* L', x0 + 5 * s + wd, hy, 9 * s, -1);
    }

    // --- energy: hold the pointer inside the bracket. Above = too much, below = not enough.
    const bx = x + 12 * s, top = y0 + 4 * s, bot = y1 - 6 * s, mid = (top + bot) / 2, span = (bot - top) / 2, ok = span * 0.25;
    const target = clamp(gd.energy, -1, 1) || 0;
    this.energy = this.fresh ? target : damp(this.energy, target, 3, dt);
    this.fresh = false;
    const e = this.energy, bad = Math.abs(e) > 0.55;
    g.pen(0.95, 0.9, GREEN); g.text('E', bx, hy, 9.5 * s, 0);
    g.pen(0.9, 0.7, GREEN);
    g.line(bx, top, bx, bot); g.line(bx - 4 * s, top, bx + 4 * s, top); g.line(bx - 4 * s, bot, bx + 4 * s, bot);
    g.pen(1.7, 1, GREEN);
    g.line(bx - 5.5 * s, mid - ok, bx, mid - ok); g.line(bx - 5.5 * s, mid + ok, bx, mid + ok); g.line(bx - 5.5 * s, mid - ok, bx - 5.5 * s, mid + ok);
    g.pen(1, bad && t % 0.8 > 0.55 ? 0.3 : 1, bad ? AMBER : HOT);
    g.wedge(bx + 13.5 * s, mid - e * span, bx + 2 * s, mid - e * span, 5.6 * s);
  }

  /** What is in the window (x0,y0)-(x1,y1): runway, cone, prediction, own ship. s: scale of the symbols. Answers whether there is a cone to fly. Whoever draws it clears `fresh` afterwards. */
  world(g, st, rwy, x0, y0, x1, y1, s, dt) {
    const hac = st.guid.hac, cone = hac.r > 100 && (hac.active || st.phase === PHASE.TAEM); // the sim marks it active only once it is being flown
    this.x0 = x0; this.y0 = y0; this.x1 = x1; this.y1 = y1; this.s = s; this.px = st.pos.x; this.pz = st.pos.z;
    this.ch = Math.cos(st.hdg); this.sh = Math.sin(st.hdg);
    // --- framing: heading up, but the view slides and zooms so that circle, runway and predictor always fit
    const near = clamp(st.gs * 62 || 0, 6000, 14000), far = 4e5; // far: a runaway position must not blow the frame up
    this.wl = this.wr = this.wb = near * 0.3; this.wf = near;
    this.want(0, 0, 900); this.want(0, -rwy.length, 0);
    if (cone) this.want(hac.x, hac.z, hac.r);
    const rate = this.fresh ? 1e3 : 1.3, h1 = this.fresh ? 1 : dt;
    this.l = damp(this.l, Math.min(this.wl, far), rate, h1); this.r = damp(this.r, Math.min(this.wr, far), rate, h1);
    this.f = damp(this.f, Math.min(this.wf, far), rate, h1); this.b = damp(this.b, Math.min(this.wb, far), rate, h1);
    const m0 = 9 * s, iw = x1 - x0 - 2 * m0, ih = y1 - y0 - 2 * m0;
    const k = this.k = Math.min(iw / (this.l + this.r), ih / (this.f + this.b));
    const ox = this.ox = x0 + m0 + (iw - (this.l + this.r) * k) / 2 + this.l * k;
    const oy = this.oy = y0 + m0 + (ih - (this.f + this.b) * k) / 2 + this.f * k;

    g.clip(x0, y0, x1, y1);
    // --- runway to scale, with the extended centreline running out toward the arrival side
    const rx = this.sx(0, 0), ry = this.sy(0, 0), finalLen = cone ? Math.max(hac.z, 4000) : 22000;
    g.pen(0.85, 0.5, GREEN);
    g.dashed(rx, ry, this.sx(0, finalLen), this.sy(0, finalLen), 6 * s, 5 * s);
    let ux = this.sx(0, -rwy.length) - rx, uy = this.sy(0, -rwy.length) - ry;
    const ul = Math.hypot(ux, uy) || 1, minL = 10 * s;
    if (ul < minL) { ux *= minL / ul; uy *= minL / ul; }
    g.pen(2.8, 1, HOT); g.line(rx, ry, rx + ux, ry + uy);
    g.pen(0.95, 0.9, GREEN); g.ring(rx, ry, 3.6 * s);

    // --- heading alignment circle and the arc that is left
    if (cone) {
      const cx = this.sx(hac.x, hac.z), cy = this.sy(hac.x, hac.z), r = hac.r * k;
      const turn = clamp(Math.abs(hac.turnRemaining), 0, TAU), dir = hac.dir >= 0 ? 1 : -1;
      const out = (dir > 0 ? Math.PI : 0) - st.hdg, into = out - dir * turn; // screen angles: the map is turned by -hdg
      g.pen(0.85, 0.45, GREEN);
      for (let i = 0; i < 24; i++) g.arc(cx, cy, r, i * TAU / 24, (i + 0.5) * TAU / 24, 2);
      if (turn > 0.02) {
        g.pen(1.6, 1, GREEN);
        // the cone is a tightening spiral: hac.r is the radius here and now, |hac.x| the one it rolls out from
        const end = Math.abs(hac.x) * k || r, steps = 3 + Math.round(turn * 5);
        let ax = 0, ay = 0;
        for (let i = 0; i <= steps; i++) {
          const f = 1 - i / steps, a = out - dir * turn * f, rr = end + (r - end) * f * f, bx = cx + rr * Math.cos(a), by = cy + rr * Math.sin(a);
          if (i) g.line(ax, ay, bx, by);
          ax = bx; ay = by;
        }
        // chevron half way round what is left: which way the turn goes
        const m = (into + out) / 2, rm = end + (r - end) * 0.25, q = 5 * s, tx = -Math.sin(m) * dir * q, ty = Math.cos(m) * dir * q;
        const qx = cx + rm * Math.cos(m), qy = cy + rm * Math.sin(m);
        g.line(qx + tx * 0.6, qy + ty * 0.6, qx - tx * 0.6 - ty, qy - ty * 0.6 + tx);
        g.line(qx + tx * 0.6, qy + ty * 0.6, qx - tx * 0.6 + ty, qy - ty * 0.6 - tx);
      }
      if (st.phase === PHASE.TAEM) {
        g.pen(1, 0.8, GREEN);
        g.dashed(ox, oy, cx + r * Math.cos(into), cy + r * Math.sin(into), 5 * s, 4 * s);
      }
    }

    // --- predictor: where this bank and speed lead
    const v = Math.max(st.gs, 1), turnRate = G0 * Math.tan(clamp(st.roll, -1.2, 1.2)) / Math.max(st.tas, 60);
    const step = 4, half = turnRate * step / 2, d = v * step * k;
    let a = st.track - st.hdg, qx = ox, qy = oy;
    for (let i = 1; i <= 15; i++) {
      a += half; const nx = qx + Math.sin(a) * d, ny = qy - Math.cos(a) * d; a += half;
      g.pen(0.8, 0.45, HOT); g.line(qx, qy, nx, ny);
      qx = nx; qy = ny;
      if (i % 5 === 0) { g.pen(1.35, 1, HOT); g.ring(qx, qy, (4.6 - i * 0.1) * s); }
    }
    // --- own ship: a small double-delta planform
    g.pen(1.3, 1, HOT);
    g.line(ox, oy - 9 * s, ox - 2 * s, oy - 3 * s); g.line(ox - 2 * s, oy - 3 * s, ox - 6.5 * s, oy + 5 * s);
    g.line(ox - 6.5 * s, oy + 5 * s, ox + 6.5 * s, oy + 5 * s); g.line(ox + 6.5 * s, oy + 5 * s, ox + 2 * s, oy - 3 * s);
    g.line(ox + 2 * s, oy - 3 * s, ox, oy - 9 * s);
    g.noClip();
    return cone;
  }
}
