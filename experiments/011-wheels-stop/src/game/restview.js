// The picture behind the page of a landing or a crash: where the camera stands. Pure: numbers in, numbers out; no three.js, no DOM. The same shuttle in the same place, light and window always gives the same picture.
//
//   restViews(s, { w, h, free, keep, place: { ground, runway, light, night, trees } }) -> [View, ...], the best one first, and a few others that differ from it, for when no words can be read on it
//       s       view state of a shuttle that no longer moves, wherever and however she lies
//       w, h    the window; free {x0, y0, x1, y1} the part of it that the page leaves for her, CSS px; keep: a box at its upper edge that she must not touch, if there is one. Above her nose there is
//               room for it, beside her fin, and she can be larger; where that does not work out she stays below it
//       light   direction to the sun or the moon, y up; night 0..1; trees: single ones around her, [[x, z, height], ...], if somebody knows them. ground only knows the woods
//   again(s, view, { w, h, free, place }) -> View     the same place, for a page that leaves another part free
//   View = { cam: { pos, look, fov }, from: the same, a little way off, for the camera to come from, or null, side: 1 right of her | -1 left, angle: rad off her nose, up: m, cost }
//
// How it is found. She is seen from the front quarter, from about as high as her cockpit: the runway runs away under her and the horizon behind her windows. Side, angle and height are tried one
// by one, first those that would look best (see worth), until one of them has nothing in the way. For each of them the lens and the direction follow: all of her, as large as it goes, in the
// middle of the free part. Where that would take a wide lens, which pulls her out of shape, the camera stands farther away instead.
import { clamp, lerp, smoothstep } from '../shared/math.js';
import { RAD } from '../shared/units.js';
import { PHASE } from '../shared/state.js';
import { LIGHTS } from '../world/lights.js';
import { boarded } from './cameras.js';

export const REST = {
  away: 58, lens: 0.42, most: 5,           // m from the camera to her; tangent of half the picture's height, and how many times farther away it may stand to stay below that
  wide: 0.88, high: 0.86, lift: 0.2,       // of the free part, for her; and how much nearer to its upper edge than to the words she is, 0 not at all, 0.5 touches it
  apart: 12,                               // px between her and a box that she must not touch
  angles: [30, 82, 4], best: 47,           // degrees off her nose: from, to, step; and the one that shows the most of her
  up: [7, 5, 10, 14, 20, 30, 44],          // m above the ground, in the order of liking. Those above 10 are for looking over things
  sun: 2.4, glare: 2.6, low: [12, 40],     // what light on the side that is seen is worth; what looking against it costs, all of it as long as it stands lower than the first (degrees), nothing above the second
  lamp: 1.6, lampAt: 50,                   // where she stands at night the convoy's lamps light her left side, around the hatch, and from this angle the light lies best on nose and flank
  belly: 1.5,                              // what it costs to see her from below: it is black, and after a crash she may lie any way up
  edge: 1.6, over: 0.07, blocked: 3,         // costs of standing beside the runway, whose stripe and shoulder would then run through the words, of every m above the best height, of one thing in front of her
  clear: 2.2, trees: 17, canopy: 3,        // m above the ground at least; how high a wood is; and above its tops
  broad: 14,                               // m to either side of her middle within which a single tree stands in front of her
  air: 40,                                 // m under her wheels from which on nothing on the ground matters
  from: { turn: 13, back: 1.14, up: 1.1 }, // where the camera comes from: so many degrees farther round, so many times farther away and higher
  others: [5, 10],                         // that many views at most, and so many degrees by which they differ
};
/** Her outline, body frame: nose, roof, fin tip, wing tips, pods, body flap, wheels. */
export const HULL = [[0, 4.7, -24], [0, 8.8, -17], [0, 17, 13.2], [-11.9, 3.8, 6.4], [11.9, 3.8, 6.4], [-4.2, 9.6, 12], [4.2, 9.6, 12], [-2.9, 3.3, 11], [2.9, 3.3, 11], [0, 0, -14], [-4, 0, 1], [4, 0, 1]];
const WHEELS = 9 /* from here on: under the belly until the gear comes */, BELLY = 3.4, R = REST, num = (x, d = 0) => (x - x === 0 ? x : d);

/** A vector of the body frame in the world. */
function turn({ x, y, z, w }, [a, b, c]) { const p = 2 * (y * c - z * b), q = 2 * (z * a - x * c), r = 2 * (x * b - y * a); return [a + w * p + y * r - z * q, b + w * q + z * p - x * r, c + w * r + x * q - y * p]; }

/** What has to be known about her: outline and middle in the world, which way her nose points over the ground, and whether she is up in the air. */
function subject(s, ground) {
  const q = s.quat || { x: 0, y: 0, z: 0, w: 1 }, down = clamp(num(s.gearPos), 0, 1), x = num(s.pos.x), y = num(s.pos.y), z = num(s.pos.z), g = num(ground.heightAt(x, z)), at = (v) => { const [a, b, c] = turn(q, v); return [a + x, b + y, c + z]; };
  const hull = HULL.map((v, i) => at(i < WHEELS ? v : [v[0], lerp(BELLY, v[1], down), v[2]])), mid = at([0, 6, -4]), nose = turn(q, [0, 0, -1]), top = turn(q, [0, 1, 0]), flat = Math.hypot(nose[0], nose[2]), aloft = y - g > R.air;
  for (const p of hull) p[1] = Math.max(p[1], num(ground.heightAt(p[0], p[2])));                   // what is in the water or in the ground after a crash is not in the picture
  mid[1] = Math.max(mid[1], g + 3); return { hull, mid, hdg: flat > 0.3 ? Math.atan2(nose[0], -nose[2]) : num(s.hdg), top, aloft, stands: s.phase !== PHASE.CRASHED, base: aloft ? y : g };
}

/** Does her fin, or anything between it and the rest of her, come near this box of the window? */
function touches(her, { pos, look }, { w, h, keep }, tan) {
  const az = Math.atan2(look[0] - pos[0], pos[2] - look[2]), el = Math.atan2(look[1] - pos[1], Math.hypot(look[0] - pos[0], look[2] - pos[2])), sa = Math.sin(az), ca = Math.cos(az), se = Math.sin(el), ce = Math.cos(el), fin = her.hull[2];
  for (const p of her.hull) for (let t = 0; t < 1; t += 0.1) {
    const [a, b, c] = p.map((v, i) => lerp(fin[i], v, t) - pos[i]), f = a * sa - c * ca, deep = Math.max(1, f * ce + b * se), x = (1 + (a * ca + c * sa) / deep / (tan * w / h)) * w / 2, y = (1 - (b * ce - f * se) / deep / tan) * h / 2;
    if (x > keep.x0 - R.apart && x < keep.x1 + R.apart && y > keep.y0 - R.apart && y < keep.y1 + R.apart) return true;
  }
  return false;
}
/** The camera at a bearing from her (rad, world), so many m away and up: which way it looks and through which lens, so that her outline fills the free part. */
function fit(her, bearing, dist, up, room) {
  if (room.keep) { const cam = fitted(her, bearing, dist, up, room); if (!touches(her, cam, room, Math.tan(cam.fov * RAD / 2))) return cam; room = { ...room, free: { ...room.free, y0: room.keep.y1 } }; }
  return fitted(her, bearing, dist, up, room);
}
function fitted(her, bearing, dist, up, room) {
  const { w, h, free, place: { ground } } = room, aspect = w / h, rx = (free.x0 + free.x1) / w - 1, ry = 1 - (free.y0 + free.y1) / h, rw = (free.x1 - free.x0) / w * R.wide, tall = (free.y1 - free.y0) / h, rh = tall * R.high; let pos, az, el, tan;
  for (let far = 0, d = dist; far < 4; far++) {
    const x = her.mid[0] + Math.sin(bearing) * d, z = her.mid[2] - Math.cos(bearing) * d; pos = [x, Math.max(her.base + up, num(ground.heightAt(x, z)) + R.clear), z];
    const P = her.hull.map((p) => [p[0] - pos[0], p[1] - pos[1], p[2] - pos[2]]), dx = her.mid[0] - pos[0], dy = her.mid[1] - pos[1], dz = her.mid[2] - pos[2]; az = Math.atan2(dx, -dz); el = Math.atan2(dy, Math.hypot(dx, dz));
    for (let n = 0; n < 5; n++) {
      const sa = Math.sin(az), ca = Math.cos(az), se = Math.sin(el), ce = Math.cos(el); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const [a, b, c] of P) { const f = a * sa - c * ca, deep = Math.max(1, f * ce + b * se), u = (a * ca + c * sa) / deep, v = (b * ce - f * se) / deep; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; }
      tan = Math.max((x1 - x0) / (2 * aspect * rw), (y1 - y0) / (2 * rh));
      const my = ry + (2 * tall - (y1 - y0) / tan) * R.lift; el = clamp(el + Math.atan((y0 + y1) / 2) - Math.atan(my * tan), -1.45, 1.45); az += (Math.atan((x0 + x1) / 2) - Math.atan(rx * tan * aspect)) / Math.max(0.3, Math.cos(el));
    }
    if (tan <= R.lens * 1.01 || d >= dist * R.most) break; d = Math.min(dist * R.most, d * tan / R.lens);
  }
  const flat = Math.cos(el) * 100; return { pos, look: [pos[0] + Math.sin(az) * flat, pos[1] + Math.sin(el) * 100, pos[2] - Math.cos(az) * flat], fov: 2 * Math.atan(tan) / RAD };
}

/** How little a direction is liked before anybody has looked whether something is in the way. */
function worth(her, side, angle, up, { place: { light, night, runway } }, cam) {
  const to = cam.pos.map((v, i) => v - her.mid[i]), off = Math.hypot(...to); let cost = ((angle / RAD - R.best) / 34) ** 2 + (up < 7 ? 0.25 : (up - 7) * R.over) + R.belly * Math.max(0, -(her.top[0] * to[0] + her.top[1] * to[1] + her.top[2] * to[2]) / off - 0.1);
  if (night > 0.35 && her.stands) cost += (side > 0 ? R.lamp : 0) + ((angle / RAD - R.lampAt) / 40) ** 2;
  else {
    const flat = Math.hypot(light.x, light.z), sun = Math.asin(clamp(light.y, -1, 1)) / RAD, high = smoothstep(R.low[0], R.low[1], sun), b = her.hdg + side * angle, sb = Math.sin(b), cb = Math.cos(b), along = (a) => light.x * Math.sin(a) - light.z * Math.cos(a);
    const flank = Math.max(0, along(her.hdg + side * Math.PI / 2)), nose = Math.max(0, along(her.hdg)), behind = flat > 0.01 ? (light.x * sb - light.z * cb) / flat : 0;                 // behind: 1 the sun is at the camera's back, -1 the camera looks into it
    cost += R.sun * (1 - Math.min(1, Math.sin(angle) * flank + Math.cos(angle) * nose + 0.5 * light.y)) + R.glare * Math.max(0, 0.15 - behind) ** 2 * (1 - high);
  }
  if (!her.aloft && Math.abs(her.mid[0]) < runway.width / 2) cost += R.edge * smoothstep(-3, 14, Math.abs(cam.pos[0]) - runway.width / 2);
  return cost;
}

/** What stands between the camera and her, or where the camera would be. 0: nothing. */
function inTheWay(her, { pos }, { place: { ground, runway, trees = [] } }) {
  if (her.aloft) return 0; const [x, y, z] = pos, wood = (a, b) => ground.surfaceAt?.(a, b) === 'trees', dist = Math.hypot(x - her.mid[0], z - her.mid[2]); let bad = 0;
  if (ground.hitsStructure?.(x, y, z, 5)) bad += 4; if (wood(x, z) && y < num(ground.heightAt(x, z)) + R.trees + R.canopy) bad += 4;
  for (const i of [0, 2, 3, 4, 9, 10, 11]) {
    const [a, b, c] = her.hull[i], n = Math.ceil(dist / 4); let hit = false;
    for (let k = 1; k < n && !hit; k++) { const t = k / n, X = lerp(x, a, t), Y = lerp(y, b + 0.4, t), Z = lerp(z, c, t); hit = !!ground.hitsStructure?.(X, Y, Z, 0.4) || Y < num(ground.heightAt(X, Z)) + (t < 0.8 && wood(X, Z) ? R.trees : -0.2); } if (hit) bad += 0.5;
  }
  for (const [a, b, h] of trees) { const u = (her.mid[0] - x) / dist, v = (her.mid[2] - z) / dist, t = ((a - x) * u + (b - z) * v) / dist; if (t > -0.05 && t < 1 && Math.abs((a - x) * v - (b - z) * u) < h / 2 + R.broad * t && num(ground.heightAt(a, b)) + h > lerp(y, her.mid[1] - 3, t)) bad += 1; }
  if (y < 16 && runway.style !== 'lakebed' && boarded(runway.length, runway.width / 2, x, z, her.mid[0], her.mid[2], 0.33, dist - 8)) bad += 1;
  const mx = LIGHTS.ball.x - x, mz = -LIGHTS.ball.along - z, md = Math.hypot(mx, mz); if (y < 16 && md < dist && Math.abs(Math.atan2(mx * (her.mid[2] - z) - mz * (her.mid[0] - x), mx * (her.mid[0] - x) + mz * (her.mid[2] - z))) < 0.4) bad += 1;
  return bad;
}

/** Where the camera comes from: a little farther round and farther away, unless something stands there. */
function start(her, side, angle, up, away, room) {
  const F = R.from; for (const t of [F.turn, -F.turn, 0]) { const cam = fit(her, her.hdg + side * (angle + t * RAD), away * F.back, up * F.up, room); if (inTheWay(her, cam, room) < 1) return cam; } return null;
}
const seen = (her, c, room) => ({ ...c, cam: c.cam, from: start(her, c.side, c.angle, c.up, R.away, room) });

export function restViews(s, room) {
  const her = subject(s, room.place.ground), all = [], [a0, a1, step] = R.angles, picked = [];
  for (const side of [-1, 1]) for (let a = a0; a <= a1; a += step) for (const up of her.aloft ? [7, 14] : R.up) { const angle = a * RAD, cam = fit(her, her.hdg + side * angle, R.away, up, room); all.push({ cam, side, angle, up, cost: worth(her, side, angle, up, room, cam), sure: false }); }
  while (picked.length < R.others[0] && all.length) {                      // the cheapest first; one that has been looked at and is still the cheapest is the best there is
    let i = 0; for (let k = 1; k < all.length; k++) if (all[k].cost < all[i].cost) i = k; const c = all[i];
    if (!c.sure) { c.sure = true; c.cost += R.blocked * inTheWay(her, c.cam, room); continue; }
    all.splice(i, 1); if (picked.every((p) => p.side !== c.side || Math.abs(p.angle - c.angle) >= R.others[1] * RAD)) picked.push(c);
  }
  return picked.map((c) => seen(her, c, room));
}
export const again = (s, view, room) => { const her = subject(s, room.place.ground); return { ...view, cam: fit(her, her.hdg + view.side * view.angle, R.away, view.up, room) }; };
