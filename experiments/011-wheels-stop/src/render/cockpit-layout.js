// Where everything in the flight deck is. Frame: body axes (x right, y up, z aft), origin at the commander's nominal eye, metres.
//
// The real forward panes are small and far apart (docs/research/hud.md section 11: W3 spans 32 x 29 degrees). Seen through a monitor
// that would leave a letterbox, so the panes are authored by the ANGLES they subtend from the eye, about 1.7x the real ones, on
// plausible 3D planes. Order, count, proportions, the wide centre post and the deep reveals are kept.
import * as THREE from 'three';

const RAD = Math.PI / 180, V = (x, y, z) => new THREE.Vector3(x, y, z);

export const LAYOUT = {
  /** Nominal eye in the orbiter's body frame (see ORBITER_ANCHORS.eye), pulled 6 cm toward the centreline. */
  eye: [-0.50, 7.92, -17.51],
  centre: 0.50,            // x of the orbiter's plane of symmetry seen from the eye
  // --- framing at 16:9; see frame()
  pitch: -7.3, fov: 51.6, aspect: 16 / 9, fovPower: 0.35, pitchFollow: 0.25,   // deg
  // On a phone. pitch and half the field of view in deg at the aspect ratio they were chosen for, how they go with it, and the least of the picture's width there has to be.
  // wide: thumbs lie on the lower corners, so the eye looks further down and it is panel that they cover, not scenery.
  // deck: below the picture is a flight deck to be touched, so there need not be a second one in it: it ends just under the glareshield, and the world gets the room.
  // held: nobody flies, the picture is the whole window in any shape.
  hand: { wide: { pitch: -8.8, half: 25.4, aspect: 1.62, power: 0.30, follow: 0.3 }, deck: { pitch: -4.6, half: 24.2, aspect: 1.7, power: 0.42, follow: 0.55 }, held: { pitch: -6.8, half: 26.2, aspect: 1.6, power: 0.42, follow: 0.25 } },
  // What gives way in the same seats, for symbols that have the size a hand needs and for the thumbs. spread, rise: m by which either side of the HUD glass is further out and its upper plate
  // is longer, so that the tapes stand on it; without: loose cards that would lie under a control or behind a number. Seats that are not in here, a desk above all, have everything as it was built.
  room: {
    wide: { spread: 0.024, without: ['landing'] }, wideSmall: { without: ['landing', 'note'] },
    deck: { spread: 0.092, rise: 0.045, without: ['landing', 'energy'] }, deckSmall: { spread: 0.018, without: ['landing', 'energy'] },
  },
  revealDepth: 0.095,      // m between inner frame and outer pane
  // --- under the glareshield
  lip: { y: -0.3010, z: -0.655 }, pbi: { h: 0.0285 }, panel: { y0: -0.3430, z0: -0.672, y1: -0.615, z1: -0.565 },
  display: 0.168,
};

/** Camera framing for an aspect ratio: wide screens get a lower field of view so the sides do not stretch, tall ones a larger one. how = '' on a desk, or one of LAYOUT.hand. */
export function frame(aspect, out = {}, how = '') {
  const H = LAYOUT.hand[how]; if (H) {
    const half = Math.atan(Math.tan(H.half * RAD) * Math.min(1.5, Math.pow(H.aspect / Math.min(4, Math.max(0.5, aspect || H.aspect)), H.power))) / RAD;
    out.fov = 2 * half; out.pitch = (H.pitch - (H.half - half) * H.follow) * RAD; return out;
  }
  const L = LAYOUT, a = Math.min(4, Math.max(0.5, aspect || L.aspect)), t0 = Math.tan(L.fov / 2 * RAD);
  const half = Math.atan(t0 * Math.min(1.5, Math.pow(L.aspect / a, L.fovPower))) / RAD;
  out.fov = 2 * half; out.pitch = (L.pitch - (L.fov / 2 - half) * L.pitchFollow) * RAD; return out;
}

// Fold lines between the window facets, left (aft) to centre: [bottom, top].
const FOLD = [
  [V(-1.02, -0.390, 0.34), V(-0.86, 0.215, 0.36)],
  [V(-0.93, -0.445, -0.28), V(-0.77, 0.235, -0.15)],
  [V(-0.605, -0.352, -0.712), V(-0.482, 0.240, -0.505)],
  [V(0.50, -0.352, -0.880), V(0.50, 0.262, -0.638)],
];
const RADIUS = [0.05, 0.055, 0.068];
/** Inner opening: distance from the fold lines, per side: left, right, bottom, top (m). */
const INSET = [[0.03, 0.04, 0.05, 0.04], [0.034, 0.028, 0.040, 0.038], [0.029, 0.064, 0.033, 0.040]];
/** The reveal: how much smaller the outer pane edge appears than that opening, seen from the eye (m on the pane plane). */
const REVEAL = [[0.04, 0.03, 0.03, 0.03], [0.026, 0.022, 0.020, 0.024], [0.023, 0.020, 0.013, 0.022]];

const mirror = (p) => V(2 * LAYOUT.centre - p.x, p.y, p.z);

function plane(a, b, c) { const n = V(0, 0, 0).crossVectors(V().subVectors(b, a), V().subVectors(c, a)).normalize(); return { n, d: n.dot(a) }; }
/** Offset quad (2D, counter-clockwise) outward by e[left,right,bottom,top]; sides are bottom, right, top, left. */
function offset(q, e) {
  const s = [e[2], e[1], e[3], e[0]], L = q.map((p, i) => { const r = q[(i + 1) % 4], dx = r[0] - p[0], dy = r[1] - p[1], l = Math.hypot(dx, dy), n = [dy / l, -dx / l]; return [n[0], n[1], n[0] * p[0] + n[1] * p[1] + s[i]]; });
  return q.map((_, i) => { const a = L[(i + 3) % 4], b = L[i], det = a[0] * b[1] - a[1] * b[0]; return [(a[2] * b[1] - a[1] * b[2]) / det, (a[0] * b[2] - a[2] * b[0]) / det]; });
}
const edges = (q) => q.map((p, i) => { const r = q[(i + 1) % 4], dx = r[0] - p[0], dy = r[1] - p[1], l = Math.hypot(dx, dy), n = [dy / l, -dx / l]; return [n[0], n[1], n[0] * p[0] + n[1] * p[1]]; });

/** Points round a rounded quad, always the same count and order so that loops can be lofted. t = outline parameter for matching the outer frame. */
const ARC = 6, SIDE = 4;
function outline(q, r) {
  const out = [], E = edges(q);
  for (let i = 0; i < 4; i++) { // corner i sits between edge i-1 and edge i
    const a = E[(i + 3) % 4], b = E[i], det = a[0] * b[1] - a[1] * b[0], da = a[2] - r, db = b[2] - r, cx = (da * b[1] - a[1] * db) / det, cy = (a[0] * db - da * b[0]) / det;
    const t0 = Math.atan2(a[1], a[0]); let dt = Math.atan2(b[1], b[0]) - t0; while (dt < 0) dt += Math.PI * 2;
    for (let k = 0; k < ARC; k++) { const t = t0 + dt * k / (ARC - 1); out.push([cx + r * Math.cos(t), cy + r * Math.sin(t), i, 0]); }
    out.push(null); // straight side filled below
  }
  const pts = []; let n = 0;
  for (const p of out) { if (p) { pts.push(p); continue; } const i = n++, a = pts[pts.length - 1], nx = (i + 1) % 4; pts.push({ a, i, nx }); }
  const res = [];
  for (const p of pts) { if (!p.a) { res.push(p); continue; } const first = p.nx === 0 ? res[0] : pts.find((z) => !z.a && z[2] === p.nx); for (let k = 1; k <= SIDE; k++) { const s = k / (SIDE + 1); res.push([p.a[0] + (first[0] - p.a[0]) * s, p.a[1] + (first[1] - p.a[1]) * s, p.i, s]); } }
  return res;
}

function buildWindow(i) {
  const left = i < 3, k = left ? i : 5 - i, f = [FOLD[k], FOLD[k + 1]], quad = [f[0][0], f[1][0], f[1][1], f[0][1]]; // bottom left, bottom right, top right, top left
  const mid = V().addVectors(quad[2], quad[3]).multiplyScalar(0.5), pl = plane(quad[0], quad[1], mid); if (pl.n.z < 0 && k > 0) { pl.n.negate(); pl.d = -pl.d; } if (k === 0 && pl.n.x < 0) { pl.n.negate(); pl.d = -pl.d; }
  const D = LAYOUT.revealDepth; let corners = quad.map((p) => p.clone()); const n = pl.n.clone(); let d = pl.d;
  if (!left) { const m = (q) => [q[1], q[0], q[3], q[2]].map(mirror); corners = m(corners); n.x = -n.x; d = n.dot(corners[0]); }
  const U = V().subVectors(corners[1], corners[0]); U.addScaledVector(n, -U.dot(n)).normalize(); const W = V().crossVectors(n, U);
  const to2 = (p) => [p.dot(U), p.dot(W)], at = (uv, h) => V(0, 0, 0).addScaledVector(U, uv[0]).addScaledVector(W, uv[1]).addScaledVector(n, d + h);
  const side = (e) => (left ? e : [e[1], e[0], e[2], e[3]]).map((x) => -x);
  const inner2 = offset(corners.map(to2), side(INSET[k]));
  // Seen from "its own" seat the reveal is even all round; the other seat's windows mirror that.
  const eye = left ? V(0, 0, 0) : V(2 * LAYOUT.centre, 0, 0), dOut = d - D;
  const outer2 = offset(inner2.map((uv) => { const r = at(uv, 0).sub(eye); return to2(r.multiplyScalar((dOut - n.dot(eye)) / n.dot(r)).add(eye)); }), side(REVEAL[k]));
  return { i, n, d, U, W, corners, outer2, inner2, r: RADIUS[k], at, depth: D };
}

export const WINDOWS = [0, 1, 2, 3, 4, 5].map(buildWindow);

/** Loop of 3D points for window w: `mix` 0 = inner opening .. 1 = aperture, grown by e, h metres toward the cabin (negative = outside). */
export function windowLoop(w, mix, e, h) {
  const q = w.inner2.map((p, i) => [p[0] + (w.outer2[i][0] - p[0]) * mix, p[1] + (w.outer2[i][1] - p[1]) * mix]), g = offset(q, [e, e, e, e]);
  return outline(g, Math.max(0.004, w.r + e)).map((p) => w.at(p, h));
}
/** The facet outline (fold lines), sampled to match windowLoop. shrink pulls it off the folds. */
export function facetLoop(w) {
  const o = outline(w.inner2, w.r), c = w.corners; return o.map(([, , i, s]) => (s === 0 ? c[i].clone() : V().lerpVectors(c[i], c[(i + 1) % 4], s)));
}
/** Aperture edges for the light calculation: plane n.p = d with outward edge normals in (U, W). */
export function apertureOf(w) { return { n: w.n, d: w.d - w.depth, U: w.U, W: w.W, edges: edges(w.outer2), r: w.r, corners: w.outer2.map((p) => w.at(p, -w.depth)) }; }
