// Where the camera of the menu's map stands. Pure: numbers in, numbers out; no three.js, no DOM. The same way in the same window always gives the same picture.
//
//   frameRoute(route, { w, h, free, keep, plate, fold, runway: { length }, name, sun, near, dragged }) -> MapView | null
//       w, h    the window; free {x0, y0, x1, y1} the part of it for the way; keep [{x0, y0, x1, y1}] what nothing may cover: name, buttons. All in CSS px
//       plate   { w, h } of the plates beside the marks
//       fold    the crease of a folding phone, a box without width or without height: the way may cross it, no plate and no mark of one may
//       name    which of the rectangles in keep is the mission's name: it stands on the sky, and the sky behind it has to be all dark or all bright, or no colour of letters can be read
//       sun     where it stands, from sunOf(): nobody likes to look at a map against the light, and it decides how bright the sky is
//       near    the camera this place is seen from now: a panel comes or goes, and the new view should be a glide away from the old one, not on the other side
//       dragged with near: it is the window that has become a little larger or smaller. { view, free }: what was seen in it and the part for the way it had then. Whoever drags its edge sees that
//               view follow, and another one only when that is clearly better
//   MapView = { cam: { pos, look, fov }, line: [[x, y], ...] as many as route.pts, runway: [[x, y], [x, y]], horizon,
//               marks: [{ id, at, x, y, dx, dy }] }
//   moved(view, route, room, cam)           the same MapView as seen from another camera, for the pictures of a glide
//   plateBox(mark, plate)                   where the plate of a mark stands. dy -1: on top of the mark, in line with its outer edge. dy 1: beside it, level with its top
//   mapMission(mission)                     the same place in a light in which it can be seen from above
//
// How the search works. A camera has a direction, a lens and a place. For a given direction and lens the place from which a set of points just fills a rectangle of the window follows in
// closed form (see fit), so only the direction, the lens and the rectangle are searched: first on a coarse grid, then downhill from the best few. What makes a picture good is in judge().
import { clamp, smoothstep, wrapPi } from '../shared/math.js';
import { RAD } from '../shared/units.js';
import { SITES } from '../world/sites.js';
import { skyToWorld, sunPosition } from '../world/env.js';
import { sunElevationDeg } from './conditions.js';

export const MAPVIEW = {
  mark: 16, plate: { w: 140, h: 48 },
  line: 4, apart: 10, crease: 4, clear: 12, strip: 20,   // px: half the line and a little; between two plates; between a plate and the crease of the phone; between the way and a name or a button; between the way and the runway, before it comes to it
  turns: 36, lenses: [34, 44, 54], tilts: [0.12, 0.22, 0.32],   // the grid: directions, degrees of lens, where the true horizon is (share of the height). The one that is seen lies lower
  lens: [26, 62], tilt: [0.02, 0.46],      // as far as the search may go from there
  aside: 1.2,                              // rad to either side of the camera from before, when there is one to stay near to
  glances: 18, tries: 10, sketch: 22,      // so many directions are worth a second look, so many of those are taken downhill; points of the way that are enough for that
  near: 0.15,                              // share of the size of the whole way that the nearest point of it stays away
  worth: 0.5,                              // by so much another view has to be better before a window that is dragged jumps to it
  sky: { dark: 6.2, light: 0.8, low: 1.7, fade: 3.3, far: 1.25, from: 20000, thin: 25000 },    // degrees over the horizon from which the sky is dark enough for white letters; up to that share of it bright enough for ink; more of both by this much with a low sun, which fades with its height in degrees; and opposite the sun. Measured in pictures from so many m up; higher there is less air to look through, by a factor e every so many m
  reads: { dark: 0.183, bright: 0.216 },   // on a sky no brighter than the one, white letters have a contrast of 4.5, on one no darker than the other, ink ones have it (legible.js)
  planet: 6.371e6,                         // m, for how far the horizon dips below a high camera
};
const V = MAPVIEW;

export function plateBox(mark, plate = V.plate, out = {}) {
  const half = V.mark / 2, above = mark.dy < 0, near = mark.x + mark.dx * (above ? -half : half), far = near + mark.dx * plate.w;
  out.x0 = Math.min(near, far); out.x1 = Math.max(near, far); out.y0 = above ? mark.y - half - plate.h : mark.y - half; out.y1 = out.y0 + plate.h; return out;
}

/** Projects world points with a MapView's camera into a w x h window. For tests and for whoever wants to draw something on the map. */
export function project(cam, w, h, p) {
  const [px, py, pz] = cam.pos, fx = cam.look[0] - px, fy = cam.look[1] - py, fz = cam.look[2] - pz, flat = Math.hypot(fx, fz), far = Math.hypot(flat, fy), sa = fx / flat, ca = -fz / flat, sp = -fy / far, cp = flat / far;
  const x = p[0] - px, y = p[1] - py, z = p[2] - pz, g = x * sa - z * ca, depth = g * cp - y * sp, k = h / 2 / Math.tan(cam.fov * 0.5 * RAD) / depth;
  return [w / 2 + (x * ca + z * sa) * k, h / 2 - (y * cp + g * sp) * k, depth];
}

/** Length of the piece from a to b that lies inside a box grown by g. */
function inside(ax, ay, bx, by, b, g) {
  const x0 = b.x0 - g, x1 = b.x1 + g, y0 = b.y0 - g, y1 = b.y1 + g; if ((ax < x0 && bx < x0) || (ax > x1 && bx > x1) || (ay < y0 && by < y0) || (ay > y1 && by > y1)) return 0;
  const dx = bx - ax, dy = by - ay; let t0 = 0, t1 = 1;
  for (let i = 0; i < 4; i++) {
    const p = i === 0 ? -dx : i === 1 ? dx : i === 2 ? -dy : dy, q = i === 0 ? ax - x0 : i === 1 ? x1 - ax : i === 2 ? ay - y0 : y1 - ay; if (p === 0) { if (q < 0) return 0; continue; }
    const r = q / p; if (p < 0) { if (r > t0) t0 = r; } else if (r < t1) t1 = r; if (t0 >= t1) return 0;
  }
  return (t1 - t0) * Math.hypot(dx, dy);
}
/** Do the pieces ab and cd cross? */
const side = (px, py, qx, qy, x, y) => (qx - px) * (y - py) - (qy - py) * (x - px), crosses = (ax, ay, bx, by, cx, cy, dx, dy) => side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 && side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0;
/** How far the point p is from the piece ab. */
const beside = (px, py, ax, ay, bx, by) => { const ux = bx - ax, uy = by - ay, t = clamp(((px - ax) * ux + (py - ay) * uy) / (ux * ux + uy * uy + 1e-9), 0, 1); return Math.hypot(px - ax - ux * t, py - ay - uy * t); };
/** How far the pieces ab and cd are from each other, or most when that is less. */
function between(ax, ay, bx, by, cx, cy, dx, dy, most) {
  if (Math.min(ax, bx) - Math.max(cx, dx) > most || Math.min(cx, dx) - Math.max(ax, bx) > most || Math.min(ay, by) - Math.max(cy, dy) > most || Math.min(cy, dy) - Math.max(ay, by) > most) return most;
  return crosses(ax, ay, bx, by, cx, cy, dx, dy) ? 0 : Math.min(most, beside(ax, ay, cx, cy, dx, dy), beside(bx, by, cx, cy, dx, dy), beside(cx, cy, ax, ay, bx, by), beside(dx, dy, ax, ay, bx, by));
}
/** How far two boxes reach into each other when they should be g apart, px. 0: they do not. */
const overlap = (a, b, g) => { const x = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + g, y = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + g; return x > 0 && y > 0 ? Math.min(x, y) : 0; };

/** How far a box that lies on the crease, or closer to it than g, has to go to be off it, px. 0: it is off it. */
const astride = (a, fold, g) => (overlap(a, fold, g) > 0 ? g + (fold.x0 === fold.x1 ? Math.min(a.x1 - fold.x0, fold.x0 - a.x0) : Math.min(a.y1 - fold.y0, fold.y0 - a.y0)) : 0);

const NO = 1e6;   // no picture at all

class Search {
  constructor(route, { w, h, free, keep = [], plate = V.plate, fold = null, runway, name = null, sun = null, near = null, dragged = null }) {
    this.w = w; this.h = h; this.free = free; this.keep = keep; this.plate = plate; this.fold = fold; this.whole = {};
    this.name = name; this.sky = 1 + V.sky.low * Math.exp(-(sun ? Math.asin(sun.y) / RAD : 30) / V.sky.fade);
    this.glare = sun ? Math.atan2(sun.x, -sun.z) : NaN; this.sunUp = sun ? Math.atan2(sun.y, Math.hypot(sun.x, sun.z)) : 0;
    this.dragged = dragged; this.near = near ? Math.atan2(near.look[0] - near.pos[0], near.pos[2] - near.look[2]) : NaN;
    // All points in one row: the way, and the two ends of the runway.
    const all = [...route.pts, [0, 0, 0], [0, 0, -runway.length]]; this.marks = route.marks; this.rw = route.pts.length; this.n = all.length;
    const col = (k) => Float64Array.from(all, (p) => p[k]), row = () => new Float64Array(this.n); this.X = col(0); this.Y = col(1); this.Z = col(2);
    this.right = row(); this.ahead = row(); this.sx = row(); this.sy = row(); this.turned = row(); this.along = row();             // across and along the direction; px in the window; see bend()
    this.az = NaN; this.size = Math.max(...route.pts.map((p) => Math.hypot(...p)));
    const turn = this.marks.find((m) => m.id === 'turn'), final = this.marks.find((m) => m.id === 'final'); this.down = route.touchdown - 1; this.turn = turn ? [turn.at, final.at] : [0, this.down]; this.known = !!turn; this.around = final ? final.at : 0;   // turn: where it begins and ends; not known on a way with one start: then all of it. around: up to here the way has no business at the runway
    this.pos = [0, 0, 0]; this.f = 1; this.pitch = 0; this.sides = this.marks.map(() => 0); this.boxes = this.marks.map(() => [{}, {}, {}, {}]); this.spots = this.marks.map(() => ({ x0: 0, y0: 0, x1: 0, y1: 0 })); this.bare = this.marks.length < 2;
  }

  /** Turns the points into the direction az, unless they are already. */
  face(az) { if (az === this.az) return; this.az = az; const s = Math.sin(az), c = Math.cos(az), { X, Z, right, ahead } = this; for (let i = 0; i < this.n; i++) { right[i] = X[i] * c + Z[i] * s; ahead[i] = X[i] * s - Z[i] * c; } }

  /**
   * The place from which all points lie inside the rectangle and touch it on both sides one way at least. A point is right of the left edge of the picture when X - cx >= l (Z - cz), and so on:
   * four families of planes, of each only the outermost counts. q = [azimuth, lens, tilt, x0, y0, x1, y1, share of the room that is left over]
   */
  fit(q) {
    this.face(q[0]); const T = Math.tan(q[1] * 0.5 * RAD), f = this.f = this.h / 2 / T, { w, h, n, Y, right, ahead } = this, tp = (0.5 - q[2]) * 2 * T, cp = 1 / Math.sqrt(1 + tp * tp), sp = tp * cp; this.pitch = Math.atan(tp);
    const l = (q[3] - w / 2) / f, r = (q[5] - w / 2) / f, t = (h / 2 - q[4]) / f, b = (h / 2 - q[6]) / f; let xa = -Infinity, xb = Infinity, ya = -Infinity, yb = Infinity, front = Infinity;
    for (let i = 0; i < n; i++) {
      const u = right[i], v = Y[i] * cp + ahead[i] * sp, d = ahead[i] * cp - Y[i] * sp, a = u - r * d, c = u - l * d, e = v - t * d, g = v - b * d;
      if (a > xa) xa = a; if (c < xb) xb = c; if (e > ya) ya = e; if (g < yb) yb = g; if (d < front) front = d;
    }
    const cz = Math.min((xb - xa) / (r - l), (yb - ya) / (t - b), front - V.near * this.size), x0 = xa + r * cz, x1 = xb + l * cz, y0 = ya + t * cz, y1 = yb + b * cz, cx = x0 + (x1 - x0) * q[7], cy = y0 + (y1 - y0) * q[7];
    const g = cz * cp + cy * sp, s = Math.sin(q[0]), c = Math.cos(q[0]); this.pos[0] = cx * c + g * s; this.pos[1] = cy * cp - cz * sp; this.pos[2] = cx * s - g * c;
    for (let i = 0; i < n; i++) { const d = ahead[i] * cp - Y[i] * sp - cz, k = f / d; this.sx[i] = w / 2 + (right[i] - cx) * k; this.sy[i] = h / 2 - (Y[i] * cp + ahead[i] * sp - cy) * k; }
  }

  /** What is wrong with the picture that fit() has made: 0 = nothing. Broken rules count in whole numbers and more, matters of taste below that. plates = false: without a look at them. Nothing here is ever taken back, so it stops at `enough`. */
  judge(plates, enough) {
    const { sx, sy, free, keep, w, h, rw, size } = this, fw = free.x1 - free.x0, fh = free.y1 - free.y0, high = this.pos[1]; let bad = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    if (this.near === this.near) { const off = Math.abs(wrapPi(this.az - this.near)); bad += this.dragged ? 5 * smoothstep(0.3, 0.8, off) : 2 * smoothstep(0.5, 1, off); }
    if (this.glare === this.glare) bad += this.dazzle();
    // --- high above, but not in space
    bad += 4 * smoothstep(0.24, 0.10, high / size) + 2 * smoothstep(0.32, 0.6, high / size);
    // --- the horizon that is seen: in the upper third, with calm sky above it
    const dip = Math.sqrt(2 * Math.max(0, high) / V.planet), row = (this.horizon = h / 2 - this.f * Math.tan(this.pitch - dip)) / h; bad += 5 * Math.max(0, row - 0.40) + 60 * Math.max(0, row - 0.43) + 5 * Math.max(0, 0.26 - row);
    if (this.name) bad += this.behind(row * h);
    // --- the runway: long enough to see, in the lower middle, nothing of the way below it
    const ax = sx[rw], ay = sy[rw], bx = sx[rw + 1], by = sy[rw + 1], long = Math.hypot(ax - bx, ay - by), want = clamp(0.08 * w, 38, 90), mx = ((ax + bx) / 2 - free.x0) / fw, low = Math.max(ay, by); let close = V.strip;
    bad += 1.6 * Math.max(0, 1 - long / want) + 4 * Math.max(0, 0.65 - long / want) + 0.6 * Math.max(0, 22 - long) + 1.5 * Math.max(0, Math.abs(mx - 0.5) - 0.2) + 1.2 * Math.max(0, 0.86 - (low - free.y0) / fh);
    // --- the far end up in a corner, and the way from there across the picture
    bad += 0.8 * Math.max(0, 0.45 - Math.abs((sx[0] - free.x0) / fw - mx)) + 0.8 * Math.max(0, (sy[0] - free.y0) / fh - 0.12);
    if (bad >= enough) return bad;
    // --- the way: clear of names and buttons, without corners that nobody flies (a straight leg seen from its end has some), and not across the runway
    for (let i = 0; i < rw; i++) {
      const x = sx[i], y = sy[i]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (i === 0) continue;
      const px = sx[i - 1], py = sy[i - 1]; for (const k of keep) { const d = inside(px, py, x, y, k, V.clear); if (d > 0) bad += 1 + d / 40; }
      if (i <= this.around) close = Math.min(close, between(px, py, x, y, ax, ay, bx, by, V.strip));
      if (i + 1 < rw) { const ux = x - px, uy = y - py, vx = sx[i + 1] - x, vy = sy[i + 1] - y, c = (ux * vx + uy * vy) / (Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy)) + 1e-9); if (c < 0.8) bad += 0.5 * (0.8 - c); }
    }
    bad += 4 * (1 - close / V.strip); for (const k of keep) { const d = inside(ax, ay, bx, by, k, V.clear); if (d > 0) bad += 1 + d / 40; }
    bad += 0.9 * (1 - ((x1 - x0) / fw) * ((y1 - y0) / fh)) + 1.5 * Math.max(0, y1 - low) / fh; if (bad >= enough) return bad; bad += this.curl();
    return bad >= enough ? bad : bad + (plates && !this.bare ? this.seat() : 0);
  }

  /** Against the light the ground is dull and the water glitters. With the sun itself in the picture, or right beside it, no name can be read on the sky. */
  dazzle() {
    const off = Math.cos(this.az - this.glare), T = this.h / 2 / this.f, up = this.sunUp + this.pitch, x = Math.abs(Math.tan(wrapPi(this.az - this.glare))) / (T * this.w / this.h), y = Math.tan(up) / T; let bad = 1.4 * smoothstep(0.5, 1, off);
    if (off > 0 && up < 1.3) bad += 2 * smoothstep(1.7, 0.8, x) * smoothstep(1.8, 1.1, y); return bad;
  }

  /** Is the sky behind the name all dark, or all bright? In between nothing can be read on it. */
  behind(horizon) {
    const S = V.sky, deg = this.f * RAD, from = (horizon - this.name.y1) / deg, to = (horizon - this.name.y0) / deg, dark = S.dark * this.sky * Math.exp((S.from - this.pos[1]) / S.thin) * (Math.cos(this.az - this.glare) < -0.5 ? S.far : 1);
    return 0.6 * Math.min(3, Math.max(0, dark - from), Math.max(0, to - dark * S.light));
  }

  /** The turn has to look like one: wide open, without a spike, and without a knot where that can be had. */
  curl() {
    const [a, b] = this.turn, { sx, sy } = this, n = b - a + 1; let mx = 0, my = 0, xx = 0, xy = 0, yy = 0, knots = 0;
    for (let i = a; i <= b; i++) { mx += sx[i]; my += sy[i]; } mx /= n; my /= n;
    for (let i = a; i <= b; i++) { const x = sx[i] - mx, y = sy[i] - my; xx += x * x; xy += x * y; yy += y * y; }
    const flat = Math.sqrt(Math.max(0, (xx + yy) / 2 - Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy)) / n);              // px, how thick the turn is across its long side
    for (let i = a + 1; i < this.down; i++) for (let j = 1; j < i - 1; j++) if (crosses(sx[i - 1], sy[i - 1], sx[i], sy[i], sx[j - 1], sy[j - 1], sx[j], sy[j])) knots++;
    const bend = this.bend(a, b, 0.04 * this.h); if (!this.known) return 0.8 * knots + smoothstep(0.9, 2.6, bend);      // a way with one start is mostly a straight one, and a corner in it one that nobody flies
    return 0.8 * knots + 0.8 * smoothstep(1.7, 2.8, bend) + 1.4 * Math.max(0, 1 - flat / clamp(0.03 * this.h, 11, 26));
  }

  /** The most that the way turns within so many px, in radians: half a circle is a spike and not a turn. */
  bend(a, b, reach) {
    const { sx, sy, turned, along } = this; let most = 0; turned[a] = along[a] = 0;      // both: summed up from a to here
    for (let i = a + 1; i < b; i++) {
      const ux = sx[i] - sx[i - 1], uy = sy[i] - sy[i - 1], vx = sx[i + 1] - sx[i], vy = sy[i + 1] - sy[i]; turned[i] = turned[i - 1] + Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); along[i] = along[i - 1] + Math.sqrt(ux * ux + uy * uy);
      for (let j = i - 1; j >= a; j--) { const d = Math.abs(turned[i] - turned[j]); if (d > most) most = d; if (along[i] - along[j] > reach) break; }
    }
    return most;
  }

  /** Finds the best side for every plate, all of them together, and returns what is wrong with that. */
  seat() {
    const { sx, sy, free, keep, boxes, spots, plate, fold, whole, rw, marks } = this, n = marks.length, half = V.mark / 2; let least = 1e9, best = 0;
    for (let m = 0; m < n; m++) {
      const x = sx[marks[m].at], y = sy[marks[m].at], s = spots[m]; s.x0 = x - half; s.x1 = x + half; s.y0 = y - half; s.y1 = y + half;
      for (let k = 0; k < 4; k++) {
        const b = plateBox({ x, y, dx: k & 1 ? -1 : 1, dy: k & 2 ? 1 : -1 }, plate, boxes[m][k]), out = Math.max(0, free.x0 - b.x0, b.x1 - free.x1, free.y0 - b.y0, b.y1 - free.y1); let c = out > 0 ? 3 + out / 20 : 0;
        for (const r of keep) { const d = overlap(b, r, V.apart); if (d > 0) c += 3 + d / 20; }
        if (fold) { whole.x0 = Math.min(b.x0, s.x0); whole.x1 = Math.max(b.x1, s.x1); whole.y0 = Math.min(b.y0, s.y0); whole.y1 = Math.max(b.y1, s.y1); const d = astride(whole, fold, V.crease); if (d > 0) c += 3 + d / 20; }
        let on = 0; for (let i = 1; i < rw; i++) on += inside(sx[i - 1], sy[i - 1], sx[i], sy[i], b, V.line - 1);
        const strip = inside(sx[rw], sy[rw], sx[rw + 1], sy[rw + 1], b, 6); b.cost = c + Math.min(5, on / 30) + (strip > 0 ? 2 + strip / 20 : 0) + 0.02 * k;
      }
    }
    for (let set = 0; set < 4 ** n; set++) {
      let c = 0; for (let m = 0; m < n && c < least; m++) {
        const b = boxes[m][(set >> (2 * m)) & 3]; c += b.cost;
        for (let o = 0; o < n; o++) if (o !== m) { const d = overlap(b, spots[o], V.apart / 2); if (d > 0) c += 3 + d / 20; if (o < m) { const e = overlap(b, boxes[o][(set >> (2 * o)) & 3], V.apart); if (e > 0) c += 3 + e / 20; } }
      }
      if (c < least) { least = c; best = set; }
    }
    this.sides = best; return least;
  }

  /** Rectangles worth trying: all of the free part, and what is left of it beside or below a name and above or beside a button. */
  rects() {
    const f = this.free, g = V.clear + V.line, xs = [f.x0], xe = [f.x1], ys = [f.y0], ye = [f.y1], add = (list, v) => { if (!list.some((o) => Math.abs(o - v) < 24)) list.push(v); };
    for (const k of this.keep) {
      const top = k.y0 < (f.y0 + f.y1) / 2, left = k.x0 < (f.x0 + f.x1) / 2, part = (k.x1 - k.x0) / (f.x1 - f.x0); if (!top) { if (k.y0 - g > f.y0) add(ye, k.y0 - g); continue; }
      if (part < 0.5) { if (left) add(xs, k.x1 + g); else add(xe, k.x0 - g); } if (left && k.y1 + g < f.y1) add(ys, k.y1 + g);
    }
    const up = this.bare ? 0 : this.plate.h, out = []; for (const x0 of xs) for (const x1 of xe) for (const y0 of ys) for (const y1 of ye) if (y1 - y0 - up > 80) out.push([x0 + V.mark, y0 + V.mark / 2 + up, x1 - V.mark, y1 - V.mark / 2]); return out;
  }

  /** enough: from here on it does not matter how bad it is. */
  score(q, plates = true, enough = NO) {
    const f = this.free, L = V.lens, T = V.tilt; if (q[5] - q[3] < 60 || q[6] - q[4] < 60 || q[1] < L[0] || q[1] > L[1] || q[2] < T[0] || q[2] > T[1] || q[7] < 0 || q[7] > 1) return NO;
    if (q[3] < f.x0 + V.line || q[5] > f.x1 - V.line || q[4] < f.y0 + V.line || q[6] > f.y1 - V.line) return NO; this.fit(q); const s = this.judge(plates, enough); return s === s ? s : NO;
  }

  /** The best few of the grid, from different sides: a glance in every direction, and all lenses and tilts only where that was promising. With a camera to stay near to only the directions round its own. */
  grid() {
    const rects = this.rects(), q = new Float64Array(8), look = (az, lenses, tilts) => {
      let least = NO, at = null; q[0] = az; q[7] = 0.5;
      for (const lens of lenses) for (const tilt of tilts) for (const r of rects) { q[1] = lens; q[2] = tilt; q.set(r, 3); const s = this.score(q, false, least); if (s < least) { least = s; at = q.slice(); } }
      return at && [least, at];
    }, best = (list, n) => list.filter(Boolean).sort((a, b) => a[0] - b[0]).slice(0, n);
    const step = 2 * Math.PI / V.turns, near = this.near === this.near, glance = best(Array.from({ length: V.turns }, (_, i) => look(near ? this.near + (2 * i / (V.turns - 1) - 1) * V.aside : i * step, [V.lenses[1]], [V.tilts[1]])), V.glances);
    return best(glance.map(([, at]) => look(at[0], V.lenses, V.tilts)), V.tries).map((b) => b[1]);
  }
  /** The view from before in the window as it is now: the same direction, tilt and lens, and the way in the same part of the room. */
  follow({ pos, look, fov }, { view, free: was }) {
    const f = this.free, xy = [...view.line, ...view.runway], T = Math.tan(fov * 0.5 * RAD), down = (pos[1] - look[1]) / Math.hypot(look[0] - pos[0], look[2] - pos[2]);
    const to = (pick, k, a, b) => clamp(f[a] + (pick(...xy.map((p) => p[k])) - was[a]) / (was[b] - was[a]) * (f[b] - f[a]), f[a] + V.line, f[b] - V.line);
    return Float64Array.of(this.near, fov, 0.5 - down / 2 / T, to(Math.min, 0, 'x0', 'x1'), to(Math.min, 1, 'y0', 'y1'), to(Math.max, 0, 'x0', 'x1'), to(Math.max, 1, 'y0', 'y1'), 0.5);
  }
  /** One number after the other, with smaller and smaller steps, as long as it gets better. */
  downhill(q, size, rounds) {
    const { w, h } = this, step = [8 * RAD, 6, 0.06, 0.05 * w, 0.05 * h, 0.05 * w, 0.05 * h, 0.25]; let s = this.score(q); for (let k = 0; k < q.length; k++) step[k] *= size;
    for (let round = 0; round < rounds; round++) {
      for (let again = 0, was = Infinity; again < 3 && was - s > 0.01; again++) { was = s; for (let k = 0; k < q.length; k++) for (const d of [step[k], -step[k]]) { const o = q[k]; q[k] = o + d; const t = this.score(q, true, s); if (t < s - 1e-6) { s = t; break; } q[k] = o; } }
      for (let k = 0; k < step.length; k++) step[k] /= 2;
    }
    return s;
  }
}
/** Every so-many-th point of a way: enough to find the direction with. */
function sketch(route) {
  const n = Math.max(1, Math.ceil(route.pts.length / V.sketch)), keep = new Set([0, route.touchdown, route.pts.length - 1, ...route.marks.map((m) => m.at)]), at = route.pts.map((_, i) => i).filter((i) => i % n === 0 || keep.has(i));
  return { pts: at.map((i) => route.pts[i]), touchdown: at.indexOf(route.touchdown), marks: route.marks.map((m) => ({ ...m, at: at.indexOf(m.at) })) };
}

export function frameRoute(route, room) {
  if (!route || !(room.w > 0 && room.h > 0) || room.free.x1 - room.free.x0 < 80 || room.free.y1 - room.free.y0 < 80) return null;
  const rough = new Search(sketch(route), room), S = new Search(route, room), found = rough.grid().map((q) => [rough.downhill(q, 1, 3), q]).sort((a, b) => a[0] - b[0]).slice(0, 2); if (!found.length) return null;
  const ends = found.map(([, q]) => [S.downhill(q, 0.25, 2), q]); if (room.dragged) { const q = S.follow(room.near, room.dragged); ends.push([S.downhill(q, 0.25, 2) - V.worth, q]); }
  const [, q] = ends.sort((a, b) => a[0] - b[0])[0], cost = S.score(q); if (cost >= NO) return null;
  const px = (i) => [Math.round(S.sx[i] * 10) / 10, Math.round(S.sy[i] * 10) / 10], cp = Math.cos(S.pitch), [x, y, z] = S.pos, far = S.size;
  return {
    cam: { pos: [x, y, z], look: [x + Math.sin(q[0]) * cp * far, y - Math.sin(S.pitch) * far, z - Math.cos(q[0]) * cp * far], fov: q[1] }, horizon: S.horizon, cost,
    line: route.pts.map((_, i) => px(i)), runway: [px(S.rw), px(S.rw + 1)],
    marks: S.marks.map((m, i) => { const k = (S.sides >> (2 * i)) & 3, [x, y] = px(m.at); return { id: m.id, at: m.at, x, y, dx: k & 1 ? -1 : 1, dy: k & 2 ? 1 : -1 }; }),
  };
}

export function moved(view, route, { w, h, runway }, cam) {
  const at = (p) => { const q = project(cam, w, h, p); return [q[0], q[1]]; }, line = route.pts.map(at);
  return {
    ...view, cam, line, runway: [at([0, 0, 0]), at([0, 0, -runway.length])],
    marks: view.marks.map((m) => { const [x, y] = line[m.at]; return { ...m, x, y }; }),
  };
}

/** The direction to the sun over the place of a mission, in the world frame. */
export function sunOf(m) { const site = SITES[m.site], runway = site.runways[m.runway]; return skyToWorld((m.timeOfDay - 12) * 15 * RAD, sunPosition(m.dayOfYear).dec, site.lat * RAD, runway.headingTrue); }

/** What a place needs to be seen from high above: the sun (degrees over the horizon) no lower than this, or else as high as that; no more cloud than `most`, or else `cover`; so much clear air (m), or else `clear`. */
export const DAYLIGHT = { low: 0.5, high: 16, most: 0.5, cover: 0.3, hazy: 20000, clear: 36000 };
/** Night becomes the morning after it, with a warm, low sun (the evening would be against the light at Edwards and at Kennedy), a closed sky an open one, thick haze a clear day. Everything else stays, and most missions stay as they are: then the place is the very one that is flown in. */
export function mapMission(m) {
  const D = DAYLIGHT, dark = sunElevationDeg(m) < D.low, closed = (m.clouds?.cover || 0) > D.most, hazy = m.visibilityM < D.hazy; if (!dark && !closed && !hazy) return m;
  const out = { ...m }; if (closed) out.clouds = { ...m.clouds, cover: D.cover }; if (hazy) out.visibilityM = D.clear;
  if (dark) { out.timeOfDay = 4; while (out.timeOfDay < 12 && sunElevationDeg(out) < D.high) out.timeOfDay += 0.25; }
  return out;
}
