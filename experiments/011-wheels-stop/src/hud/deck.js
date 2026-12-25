// The screen in a flight deck that is held in two hands. On a desk the map (hsi.js) comes and goes over the picture; on a phone in portrait it hangs on the panel under the window
// for the whole flight, so it always has something to say: the map until she is lined up, then the glideslope from the side with her on it, then the runway from above with her on it.
// In landscape and in the picture itself only the first page is used, on a glass one can see through a little.
//
// Any size from 84 px up. Lettering never goes below what can be read at arm's length; what does not fit any more is left out: units first, then names, never a number.
import { clamp, damp, lerp, smoothstep } from '../shared/math.js';
import { DEG, M2FT, M2NM, MS2KT, RAD } from '../shared/units.js';
import { CHUTE } from '../shared/state.js';
import { Hsi } from './hsi.js';
import { COLOR } from './strokes.js';

const { GREEN, HOT, AMBER, STANDBY, BEZEL } = COLOR, TAU = Math.PI * 2;
export const PAGE = Object.freeze({ MAP: 0, SLOPE: 1, RUNWAY: 2 });

export const DECK_TUNE = {
  digit: 12.5, label: 10,          // px, the least cap height of a number and of a word
  roomy: 128,                      // px of width from which units and names are written
  turn: 5,                         // 1/s, how fast a page goes and the next one comes
  back: 1, rim: 0.56,              // of the glass in the window: Gus hangs behind it, and his place is not on the map. The rim is that of the keys
  glow: 0.16,                      // ink of the dark glass, so that it is a screen and not a hole
  ahead: 1400, behind: 700,        // m beyond the threshold and behind her that the glideslope page shows
  low: 45, flat: 2600,             // m: it never zooms in further than this, in height and in length
  aim: 2286, igs: 305, pull: 610,  // m: where the two slopes meet the ground, before and past the threshold, and the height at which the pull starts (sim/guidance.js)
  aside: [45, 420],                // m of centreline error at the end of its scale, at the threshold and nine kilometres out
  loose: 0.97,                     // of that scale: the pointer has left its end again, and the number beside it goes
};
const T = DECK_TUNE, IGS = Math.tan(1.5 * RAD);

/** Metres before the threshold where the pull starts, and where it is done. */
const pullFrom = (slope) => T.aim + T.pull / slope, pullTo = (slope) => 2 * (slope * T.aim + IGS * T.igs) / (slope - IGS) - pullFrom(slope);
/** Height of the reference path z metres before the threshold, for drawing: outer slope, a parabola for the pull, inner slope. slope = tangent of the outer one. */
export function pathHeight(z, slope) {
  const cross = (slope * T.aim + IGS * T.igs) / (slope - IGS), top = pullFrom(slope), end = cross - (top - cross);
  if (z >= top) return slope * (z - T.aim); if (z <= end) return Math.max(0, IGS * (z + T.igs));
  const t = (top - z) / (top - end), a = slope * (top - T.aim), b = slope * (cross - T.aim), c = IGS * (end + T.igs); return lerp(lerp(a, b, t), lerp(b, c, t), t);
}

export class DeckScreen {
  constructor() { this.map = new Hsi(); this.page = -1; this.ink = 0; this.fresh = true; this.far = 9000; this.near = -T.ahead; this.top = 900; this.error = 0; this.aside = 0; this.pinned = false; this.beside = 0; this.decel = 0; this.tdZ = NaN; this.wasDown = false; }
  reset() { this.map.reset(); this.fresh = true; }
  /** The page for this moment of the flight. rank as in hud.js: 0 far out ... 8 wheels stop, 9 crashed */
  static pageFor(rank, down) { return down || rank === 7 || rank === 8 ? PAGE.RUNWAY : rank >= 3 ? PAGE.SLOPE : PAGE.MAP; }

  /**
   * (x, y, w, h): the whole glass in CSS px. rank, down: see pageFor(). ogs = outer glideslope in rad. t: clock for blinking.
   * solid: it hangs on the panel. Otherwise it is in front of the world: one page, and a frame of its own. glance: 1 = the head looks ahead, 0 = the glass with its frame is out of sight.
   */
  draw(g, st, rwy, x, y, w, h, rank, down, ogs, t, dt, solid, glance = 1) {
    const want = solid ? DeckScreen.pageFor(rank, down) : PAGE.MAP, gain = g.gain, fresh = this.fresh || this.page < 0;
    if (down && !this.wasDown) this.tdZ = fresh && st.wowNose ? NaN : st.pos.z; else if (!down && rank < 7) this.tdZ = NaN; this.wasDown = down;
    if (fresh) { this.page = want; this.ink = 1; this.fresh = false; if (want === PAGE.MAP) this.map.reset(); this.settle = true; }
    else if (this.page !== want) { this.ink -= dt * T.turn; if (this.ink <= 0) { this.page = want; this.ink = 0; this.settle = true; } } else this.ink = Math.min(1, this.ink + dt * T.turn);
    g.noClip(); g.pen(1, 1, GREEN);
    if (solid) { g.shade(x, y, w, h, 1); g.pen(1, T.glow, BEZEL); g.bar(x + 1, y + h / 2, x + w - 1, y + h / 2, h / 2 - 1); } else { g.gain = 1; g.plate(x, y, w, h, T.back * glance, T.rim * gain); }   // at night the ink is dimmed, a piece of dark glass is not
    g.gain = gain * this.ink; const u = clamp(w / 170, 0.72, 1.12), roomy = w >= T.roomy;
    if (this.page === PAGE.MAP) this.drawMap(g, st, rwy, x, y, w, h, u, roomy, t, dt); else if (this.page === PAGE.SLOPE) this.drawSlope(g, st, rwy, x, y, w, h, u, roomy, ogs, t, dt); else this.drawRunway(g, st, rwy, x, y, w, h, u, roomy, t, dt);
    g.noClip(); g.gain = gain; this.settle = false;
  }
  ease(a, b, rate, dt) { return b - b !== 0 ? a : this.settle || a - a !== 0 ? b : damp(a, b, rate, dt); }

  // --- the map: hsi.js draws the world, the lettering and the energy bar are laid out for a small glass
  drawMap(g, st, rwy, x, y, w, h, u, roomy, t, dt) {
    const gd = st.guid, hac = gd.hac, d = Math.max(T.digit, 11.5 * u), l = Math.max(T.label, 8.5 * u), hy = y + 5 + d / 2, top = y + 9 + d, bar = 13 * u, m = 4;
    const cone = this.map.world(g, st, rwy, x + bar + 3, top, x + w - 3, y + h - 3, u, dt);
    g.pen(1, 1, GREEN); let r = x + w - m; if (roomy) r -= g.text('NM', r, hy + (d - l) / 2, l, 1) + 4;
    const turning = gd.sTurn !== 0; if (!turning || roomy || t % 1.6 > 0.8) g.num(Math.max(gd.rangeToGo, 0) * M2NM, r, hy, d, 1, gd.rangeToGo * M2NM < 100 ? 1 : 0, 1);
    if (turning) { if (t % 0.8 < 0.55 && (roomy || t % 1.6 <= 0.8)) { g.pen(1.1, 1, AMBER); g.text(gd.sTurn < 0 ? '< S-TRN' : 'S-TRN >', x + m, hy, roomy ? l : d * 0.86, -1); } }
    else if (cone) { const wd = g.num(Math.abs(hac.turnRemaining) * DEG, x + m, hy, d, -1, 0, 1); if (roomy || w > 90) g.text(roomy ? (hac.dir >= 0 ? '* R' : '* L') : '*', x + m + wd + 2, hy, roomy ? l : d, -1); }
    // energy: hold the pointer inside the bracket. Above = too much, below = not enough
    this.map.fresh = false; const bx = x + bar - 3 * u, a = top + 3, b = y + h - 5, mid = (a + b) / 2, span = (b - a) / 2, ok = span * 0.25, e = this.map.energy = this.settle ? clamp(gd.energy, -1, 1) || 0 : damp(this.map.energy, clamp(gd.energy, -1, 1) || 0, 3, dt), bad = Math.abs(e) > 0.55;
    g.pen(0.9, 0.7, GREEN); g.line(bx, a, bx, b); g.line(bx - 3 * u, a, bx, a); g.line(bx - 3 * u, b, bx, b);
    g.pen(1.5, 1, GREEN); g.line(bx - 5 * u, mid - ok, bx, mid - ok); g.line(bx - 5 * u, mid + ok, bx, mid + ok); g.line(bx - 5 * u, mid - ok, bx - 5 * u, mid + ok);
    g.pen(1, bad && t % 0.8 > 0.55 ? 0.3 : 1, bad ? AMBER : HOT); g.wedge(bx + 12 * u, mid - e * span, bx + 1.5, mid - e * span, 5.4 * u);
  }

  // --- the last miles from the side: the path to fly, her on it, how far she is off in height, and at the foot how far off to the side
  drawSlope(g, st, rwy, x, y, w, h, u, roomy, ogs, t, dt) {
    const gd = st.guid, d = Math.max(T.digit, 11.5 * u), l = Math.max(T.label, 8.5 * u), hy = y + 5 + d / 2, z = st.pos.z, slope = Math.tan(ogs), err = gd.hErr, on = Math.max(0, pathHeight(z, slope) + err), m = 4;
    const foot = y + h - 9 - 4 * u, top = y + 11 + d, x0 = x + 5, x1 = x + w - 5, sill = foot - 9 * u;       // sill: the ground
    this.far = this.ease(this.far, Math.max(z + T.behind + z * 0.06, T.flat - T.ahead), 2.5, dt); this.near = this.ease(this.near, Math.min(-T.ahead, z - T.ahead), 2.5, dt);
    this.top = this.ease(this.top, Math.max(T.low, on * 1.12, pathHeight(Math.min(z, this.far), slope) * 1.12), 2.5, dt);
    const kx = (x1 - x0) / (this.far - this.near), ky = (sill - top) / this.top, X = (q) => x1 - (q - this.near) * kx, Y = (a) => sill - a * ky;
    g.pen(0.9, 0.55, GREEN); g.line(x0, sill, x1, sill); g.pen(2.2, 1, HOT); g.line(Math.max(x0, X(0)), sill, Math.min(x1, X(-rwy.length)), sill);
    g.clip(x0, top - 2, x1, sill + 1); g.pen(1.1, 0.85, GREEN);
    const n = 14, from = pullFrom(slope), to = pullTo(slope); let px = X(this.far), py = Y(pathHeight(this.far, slope)); // two straight pieces, and the pull between them in short ones
    for (let i = 0; i <= n + 1; i++) { const q = i > n ? -T.igs : lerp(from, to, i / n); if (q >= this.far) continue; const qx = X(q), qy = Y(pathHeight(q, slope)); g.line(px, py, qx, qy); px = qx; py = qy; }
    // where she will be in five seconds, and she herself, nose along that line
    const sx = X(z), sy = Y(on), vx = -st.vel.z * 5 * kx, vy = -st.vs * 5 * ky, v = Math.hypot(vx, vy) || 1, nx = vx / v, ny = vy / v, s = Math.max(5, 5.6 * u);
    g.pen(0.9, 0.7, HOT); g.line(sx, sy, sx + vx, sy + vy); g.noClip();
    g.pen(1, 1, HOT); g.wedge(clamp(sx - nx * s, x0, x1), clamp(sy - ny * s, top, sill), clamp(sx + nx * s * 1.7, x0, x1), clamp(sy + ny * s * 1.7, top, sill), s * 0.8);
    // miles to the threshold, and the height above or below the path
    const past = z < 0, off = Math.round(err * M2FT / 10) * 10, far = Math.abs(off) > Math.max(60, Math.abs(z) * M2FT * 0.035);
    g.pen(1, 1, GREEN); const wd = g.num(Math.abs(z) * (past ? M2FT : M2NM), x + m, hy, d, -1, past ? 0 : 1, 1); if (roomy || past) g.text(past ? 'FT' : 'NM', x + m + wd + 4, hy + (d - l) / 2, l, -1);
    let r = x + w - m; if (roomy && !past) r -= g.text('FT', r, hy + (d - l) / 2, l, 1) + 4;
    if (!past) { g.pen(1.05, far && t % 0.8 > 0.55 ? 0.35 : 1, far ? AMBER : HOT); const we = g.num(Math.abs(off), r, hy, d, 1, 0, 1); if (off) g.text(off > 0 ? '+' : '-', r - we - 2, hy, d, 1); }
    // the centreline: she is the pointer, the middle is the runway. The marks are half way. A pointer that stands at the end says no more than which way, so there the scale makes room and
    // the number stands beside it, on the side she is on: feet and L or R
    const full = lerp(T.aside[0], T.aside[1], smoothstep(0, 9000, z)), way = gd.xtrack / full || 0, q = this.aside = this.ease(this.aside, clamp(way, -1, 1), 6, dt), feet = Math.min(Math.round(Math.abs(gd.xtrack) * M2FT / 10) * 10, 99990) || 0;
    this.pinned = Math.abs(way) >= (this.pinned ? T.loose : 1); this.beside = this.ease(this.beside, this.pinned ? 1 : 0, 9, dt);
    const digits = feet < 1000 ? 3 : feet < 1e4 ? 4 : 5, dn = g.textWidth(digits + 1, d) < w * 0.6 ? d : l, room = g.textWidth(digits + 1, dn) + 7 * u - 2, side = way < 0 ? -1 : 1, cx = x + w / 2 - side * this.beside * room / 2, half = Math.max(5, w / 2 - 9 - this.beside * room / 2);
    if (this.pinned && this.beside > 0.8) {  // no taller than the foot of the glass: never up to the ground line
      const ny = Math.min(foot + 2.5, y + h - 3 - dn / 2), end = side > 0 ? x + w - m : x + m + g.textWidth(digits + 1, dn), wl = g.textWidth(2, dn) - g.textWidth(1, dn);
      g.pen(1.05, far && t % 0.8 > 0.55 ? 0.35 : 1, AMBER); g.text(side > 0 ? 'R' : 'L', end, ny, dn, 1); g.num(feet, end - wl, ny, dn, 1, 0, 1);
    }
    g.pen(0.9, 0.6, GREEN); g.line(cx - half, foot, cx + half, foot); g.line(cx, foot - 4 * u, cx, foot + 4 * u); for (let i = -1; i <= 1; i += 2) { g.line(cx + half * i, foot - 2.5 * u, cx + half * i, foot + 2.5 * u); g.dot(cx + half * i / 2, foot, 1.3); }
    g.pen(1, 1, HOT); g.wedge(cx + q * half, foot + 6 * u, cx + q * half, foot - 2 * u, 4.6 * u);
  }

  // --- rolling: the runway from above, where she touched, where she is, where she will stand at this rate, and what is left of it
  drawRunway(g, st, rwy, x, y, w, h, u, roomy, t, dt) {
    const d = Math.max(T.digit, (roomy ? 17.5 : 12.5) * u), l = Math.max(T.label, (roomy ? 9.5 : 8.5) * u), top = y + 10, bot = y + h - 8, L = bot - top, gone = -st.pos.z, rem = Math.max(0, rwy.length - gone), k = Math.max(5.5, 7.5 * u),
      cx = x + Math.max(k + 5, Math.min(Math.max(20, w * 0.2), w - 5 - g.textWidth(rem * M2FT < 1e4 ? 4 : 5, d) - k - 8)), at = (q) => bot - clamp(q / rwy.length, -0.02, 1.02) * L;
    this.decel = this.ease(this.decel, -st.accelX, 5, dt);
    g.pen(1, 0.8, GREEN); g.line(cx - k, bot, cx - k, top); g.line(cx + k, bot, cx + k, top); g.line(cx - k, bot, cx + k, bot); g.pen(1.9, 1, GREEN); g.line(cx - k * 1.6, top, cx + k * 1.6, top);
    g.pen(0.85, 0.5, GREEN); g.dashed(cx, bot - 4, cx, top + 4, 4 * u, 4 * u);
    if (this.tdZ - this.tdZ === 0) { const ty = at(-this.tdZ); g.pen(1.6, 0.9, STANDBY); g.line(cx - k + 2, ty, cx - 1.5, ty); g.line(cx + 1.5, ty, cx + k - 2, ty); }
    const moving = st.gs > 3; if (moving && this.decel > 0.35) {
      const stop = gone + st.gs * st.gs / (2 * this.decel), long = stop > rwy.length; g.pen(1.3, long && t % 0.8 > 0.55 ? 0.3 : 1, long ? AMBER : HOT); g.ring(cx, long ? top - 4 : at(stop), long ? 3 : 3.6 * u);
    }
    g.pen(1, 1, HOT); const me = at(gone), off = Math.max(clamp(st.pos.x / (rwy.width / 2), -2.2, 2.2) * k, x + 5 * u + 1 - cx); g.wedge(cx + off, me + 5 * u, cx + off, me - 8 * u, 5 * u);
    // what is left of it, and how fast it goes
    const r = x + w - 5, name = roomy ? 'FT LEFT' : 'LEFT', mid = y + h * 0.36, low = y + h * 0.74;
    g.pen(1.1, 1, HOT); g.num(Math.floor(rem * M2FT / 100) * 100, r, mid, d, 1, 0, 1); g.pen(0.9, 0.8, GREEN); g.text(name, r, mid + d / 2 + 4 + l / 2, l, 1);
    g.pen(1.1, 1, HOT); g.num(st.gs * MS2KT, r, low, d, 1, 0, 1); g.pen(0.9, 0.8, GREEN); g.text(st.brake > 0.05 ? 'BRAKES' : st.chute === CHUTE.REEFED || st.chute === CHUTE.FULL ? 'CHUTE' : roomy ? 'KT GND' : 'KT', r, low + d / 2 + 4 + l / 2, l, 1);
  }
}
