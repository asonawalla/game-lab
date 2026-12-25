// Paints the ground maps of a site: three nested square maps around the active threshold (inner, middle, region).
// Pure and deterministic (typed arrays in, typed arrays out), so it runs in node and can be inspected without a GPU.
//
//   colour rgb  sRGB macro albedo
//   colour a    1 = open sea (waves, surf), 0 = sheltered or land
//   ctl r       signed distance to the waterline, + = water, scaled to +-BAND texels
//   ctl g       cover of trees and shrubs 0..1 (the shader breaks it up into individual crowns)
//   ctl b       site pattern: KSC marsh pools | EDW dry lake cracks | WSH dune field
//   ctl a       buildings and street light density 0..1
import { worldToGeo, geoToWorld } from './sites.js';
import { noise2, soft, softSteps } from './noise.js';
import { makeRng, hashSeed } from '../shared/rng.js';

export const MAP_N = 1024, BAND = 8, SLOPE_MAX = 1.2;
/** Edge length of each map (m) and where it is centred relative to the threshold (m, along -z). Inner covers the runway and 5 km of final. */
export const LAYERS = [{ size: 12000, z: 0 }, { size: 96000, z: 0 }, { size: 640000, z: 0 }];

const smooth = (a, b, x) => { const t = (x - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); };

/** Shoreline and class-edge noise. The same function runs in ground.js so the sim and the picture agree on where the water is. */
export const edgeNoise = (e, n, scale) => soft(e / scale * 100, n / scale * 100) * 0.52;

/**
 * The refuge around Kennedy is cut into burn units: rectangles of wild land between dead straight sand tracks, each burnt in another winter,
 * so each has its own age and colour. In the marshes the same tracks are dikes. A table of cells, w x h metres on average.
 */
export const UNITS = { w: 700, h: 560, e0: -20000, n0: -26000, cols: 49, rows: 90, gone: 0.45 /* share of the tracks that have grown over */, clear: 7 /* m either side without trees */ };
let cells = null;
function unitCells() {
  const { cols, rows, gone } = UNITS, x = new Float32Array(rows * cols), age = new Float32Array(rows * cols), west = new Uint8Array(rows * cols), south = new Uint8Array(rows * cols), rng = makeRng(hashSeed('burn units'));
  for (let k = 0; k < rows * cols; k++) { x[k] = k % cols + 0.1 + 0.6 * rng(); age[k] = rng(); west[k] = rng() > gone ? 1 : 0; south[k] = rng() > gone ? 1 : 0; }
  return { x, age, west, south };
}
/** Which burn unit is this? out: age 0 (burnt last winter) .. 1, or -1 outside the refuge; track = metres to the nearest track or dike. */
export function burnUnit(e, n, o) {
  const { w, h, cols, rows, e0, n0 } = UNITS, a = (e - e0) / w, b = (n - n0) / h;
  if (!(a >= 1 && b >= 1 && a < cols - 2 && b < rows - 2)) { o.age = -1; o.track = 1e3; return o; }
  cells ||= unitCells(); const { x, age, west, south } = cells, r = Math.floor(b), c = Math.floor(a); let k = r * cols + c, u = k + cols;
  if (a < x[k]) k--; if (a < x[u]) u--;
  const l = west[k] ? a - x[k] : 9, q = west[k + 1] ? x[k + 1] - a : 9, s = south[k] ? b - r : 9, t = south[u] ? r + 1 - b : 9;
  o.age = age[k]; o.track = Math.min(Math.min(l, q) * w, Math.min(s, t) * h); return o;
}
/** The tracks themselves between two corners of the site, as lines [[e,n],[e,n]]. */
export function unitTracks(a0, a1, b0, b1) {
  const { w, h, cols, rows, e0, n0 } = UNITS, out = []; cells ||= unitCells(); const { x, west, south } = cells;
  const r0 = Math.max(1, Math.floor((b0 - n0) / h)), r1 = Math.min(rows - 3, Math.ceil((b1 - n0) / h)), c0 = Math.max(1, Math.floor((a0 - e0) / w)), c1 = Math.min(cols - 3, Math.ceil((a1 - e0) / w));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const k = r * cols + c, e = e0 + x[k] * w, n = n0 + r * h;
    if (west[k]) out.push([[e, n], [e, n + h]]); if (south[k]) out.push([[e, n], [e0 + x[k + 1] * w, n]]);
  }
  return out;
}

/** How light a unit looks from the air: young growth is pale, old growth dark. */
const unitTone = (age) => (age < 0.12 ? 1 : age < 0.38 ? 1.085 : 1.03 - 0.17 * (age - 0.38));
const UNIT = { age: 0, track: 0 };
/** Ponds, tidal creeks and diked impoundments in the Kennedy marshes: signed distance estimate (m, + water). Shared with ground.js. */
export function pondDistance(e, n) {
  let d = (soft((e * 0.93 + n * 0.37) * 0.36, (n * 0.93 - e * 0.37) * 0.14) * 0.42 + 0.20 * soft(e * 1.1 + 90, n * 1.1) - 0.52) * 90;
  const u = burnUnit(e, n, UNIT); if (u.age < 0) return d;
  if (u.age > 0.62) d = Math.max(d, 14 + 60 * soft(e * 0.17 + 210, n * 0.17 + 20) + 40 * (u.age - 0.7)); // kept flooded for the ducks: open water with islands of reed
  else { const bend = 70 * soft(e * 0.09 + 33, n * 0.09 + 5); d = Math.max(d, 15 - 330 * Math.abs(noise2((e + bend) / 460 + 3.3, (n - bend) / 460 + 7.7))); } // where smooth noise crosses zero runs a creek
  return Math.min(d, u.track - 14); // the dike stays dry
}

/** The small round ponds scattered through the flatwoods and scrub, kept away from the built-up areas. Also shared. */
export function landPond(site, e, n) {
  let d = (soft(e * 0.31 + 140, n * 0.22 + 60) * 0.46 + 0.17 * soft(e * 0.95, n * 0.95 + 33) - 0.86) * 120;
  if (d > -120) for (let i = 0; i < site.dry.length; i++) { const q = site.dry[i], x = e - q.e, y = n - q.n, k = 1 - (x * x + y * y) / (q.r * q.r); if (k > 0) d -= 900 * k; }
  return d;
}

/**
 * What grows wild on Merritt Island: old dune ridges parallel to the coast, scrub on the crests, wet prairie in the swales, dark hammocks.
 * The painter mixes its colours from this and the sim asks it where the woods are, so nobody hits a tree that is not there.
 * k = map layer. out: q scrub, s prairie, t hammock, y bare sand, v cover of trees and shrubs 0..1, age and track of the burn unit
 */
export function islandCover(e, n, k, o) {
  const near = k === 0, fk = 1 / 48, fA = fk * (k === 2 ? 0.2 : 0.62), fm = k === 2 ? 0.1 : 1;
  const a = soft(e * fA + 11, n * fA), b = soft(e * fk * 0.071 + 77, n * fk * 0.071 + 31), c = near ? soft(e * 0.11 + 5, n * 0.11 + 9) : 0;
  const ridge = soft((e * 0.93 + n * 0.37) * 0.075 * fm, (n * 0.93 - e * 0.37) * 0.011 * fm + 40), d = soft(e * 0.052 * fm + 19, n * 0.034 * fm + 7);
  const q = smooth(-1.25, 1.2, a * 0.4 + b * 0.35 + d * 0.65 + ridge * 0.55 + c * 0.2), s = smooth(0.35, 1.45, d * 0.75 - a * 0.35 - ridge * 0.6 + c * 0.25) * (near ? 0.9 : 0.68);
  const t = smooth(0.7, 1.5, soft(e * 0.066 * fm + 250, n * 0.05 * fm + 380) - ridge * 0.2), y = smooth(1.55, 2.2, soft(e * 0.12 * fm + 330, n * 0.09 * fm + 110) + ridge * 0.4) * (near ? 0.7 : 0.35);
  let v = (0.82 - 0.42 * q) * (1 - 0.72 * s); v += (0.93 - v) * t; v *= 1 - 0.8 * y;
  if (k === 2) { o.age = -1; o.track = 1e3; } else { burnUnit(e, n, o); if (o.age >= 0) v *= o.age < 0.12 ? 0.45 : o.age < 0.38 ? 0.84 : 1.05; } // black ground and stumps, young growth, old growth
  o.q = q; o.s = s; o.t = t; o.y = y; o.v = v; return o;
}

/** Nobody lets trees grow under a glideslope: the cleared lane off both ends of Kennedy's runway. half = guaranteed free width, reach = how far out (m). */
const LANE = { half: 215, ragged: 170, reach: 6300 };
/** Signed distance (m, + inside) to the ragged edge of that lane. Shared by painter, planter and sim. */
export function laneDistance(site, e, n) {
  const s = site.strips[0], de = e - s.e, dn = n - s.n, sn = Math.sin(s.heading), cs = Math.cos(s.heading);
  const along = Math.abs(de * sn + dn * cs) - s.length / 2, across = Math.abs(de * cs - dn * sn);
  if (along < -500 || along > LANE.reach + 400 || across > LANE.half + LANE.ragged + 130) return -1e3;
  const wander = Math.min(1, Math.max(0, 0.5 + 0.3 * soft(e * 0.16 + 71, n * 0.16 + 23) + 0.16 * soft(e * 0.6 + 7, n * 0.6 + 51))); // bays and headlands, never closer than half
  return Math.min(LANE.half + LANE.ragged * wander + Math.min(0, along) * 0.18 - across, LANE.reach + 90 * wander - along); // narrows to the moat beside the runway
}

/** Signed distance (m, + inside) to a polygon [[e,n],...]. Exact; used for single points. */
export function polyDistance(poly, x, y) {
  let best = 1e30, inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j][0], ay = poly[j][1], bx = poly[i][0], by = poly[i][1], dx = bx - ax, dy = by - ay, px = x - ax, py = y - ay;
    let t = (px * dx + py * dy) / (dx * dx + dy * dy || 1); t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - t * dx, ey = py - t * dy, d = ex * ex + ey * ey;
    if (d < best) best = d;
    if ((ay > y) !== (by > y) && x < dx * (y - ay) / dy + ax) inside = !inside;
  }
  best = Math.sqrt(best);
  return inside ? best : -best;
}

// ---- palettes, sRGB 0..255
const C = {
  ksc: {
    scrub: [103, 107, 58], flatwoods: [67, 76, 39], prairie: [141, 133, 80], marsh: [126, 124, 69], hammock: [51, 65, 33], clearing: [181, 167, 128], burnt: [88, 78, 55], track: [170, 158, 118], verge: [140, 138, 86], grove: [73, 90, 46], farm: [118, 122, 78], mown: [104, 116, 68],
    sand: [232, 221, 192], urban: [140, 138, 130], crown: [44, 62, 36], shallow: [104, 101, 69], weed: [50, 66, 48], flat: [66, 90, 78], mud: [80, 80, 56], tannin: [42, 50, 42], lagoon: [36, 74, 88], sea: [22, 74, 108], seaShallow: [58, 126, 134], lake: [44, 62, 66], canal: [48, 62, 56],
  },
  edw: {
    desert: [168, 146, 109], pale: [194, 176, 140], dark: [132, 113, 82], rock: [92, 75, 43], rockHi: [128, 107, 67], playa: [211, 194, 162], playaDark: [158, 139, 107], forest: [74, 80, 58], farm: [120, 120, 76], pivot: [86, 112, 58],
    urban: [150, 142, 130], mine: [204, 198, 186], sand: [220, 208, 180], shallow: [96, 118, 116], lagoon: [58, 88, 100], sea: [26, 66, 96], seaShallow: [70, 116, 122], lake: [52, 78, 88], canal: [70, 100, 106], snow: [232, 236, 242],
  },
  wsh: {
    desert: [166, 142, 106], pale: [192, 173, 140], dark: [130, 108, 80], rock: [112, 89, 56], rockHi: [147, 124, 85], gypsum: [233, 229, 219], alkali: [212, 203, 185], alkaliDark: [180, 164, 138], forest: [82, 98, 84], green: [92, 112, 62],
    lava: [54, 49, 46], urban: [156, 148, 136], sand: [236, 232, 222], shallow: [150, 158, 146], lagoon: [104, 126, 128], sea: [26, 66, 96], seaShallow: [70, 116, 122], lake: [110, 130, 130], canal: [70, 100, 106], snow: [232, 236, 242],
  },
};

/**
 * In slices of a few tens of milliseconds, so it can be spread over the frames of a menu.
 * @param site SITES entry   @param runway one of its runways   @param relief heightAt(e,n) or null
 * @returns {size, color: RGBA8, ctl: RGBA8 half size, slope: RG8 half size (dh/dx, dh/dz of layers 1 and 2) or null, layers:[{cx,cz,size}]}, layer after layer, rows along +z, columns along +x
 */
export function* bakeSteps(site, runway, relief, timing = null, N = MAP_N) {
  const NN = N * N, L = LAYERS.length;
  const H = N / 2, color = new Uint8Array(NN * 4 * L), ctl = new Uint8Array(H * H * 4 * L), acc = new Float32Array(H * 4); // ctl is smooth data, half the resolution is plenty
  const slope = relief ? new Uint8Array(H * H * 2 * 2) : null; // layers 1 and 2, half resolution
  const layers = LAYERS.map((l) => ({ cx: 0, cz: l.z, size: l.size }));
  // scratch, one float per texel
  const R = new Float32Array(NN), G = new Float32Array(NN), B = new Float32Array(NN), veg = new Float32Array(NN), pat = new Float32Array(NN), urb = new Float32Array(NN);
  const wet = new Float32Array(NN), sea = new Float32Array(NN), oce = new Float32Array(NN), mag = new Float32Array(NN), sgn = new Uint8Array(NN), MM = (H + 1) ** 2, hgt = relief ? new Float32Array(MM) : null;
  const cR = new Float32Array(MM), cG = new Float32Array(MM), cB = new Float32Array(MM), cV = new Float32Array(MM), cP = new Float32Array(MM), cU = new Float32Array(MM), ksc = site.id === 'ksc', cW = ksc ? new Float32Array(MM) : null;
  /** Bilinear doubling of a coarse (H+1)^2 field onto the N^2 texels. */
  const grow = (src, dst) => {
    for (let j = 0, o = 0; j < N; j++) {
      let a = (j >> 1) * (H + 1); const b = j & 1 ? a + H + 1 : a, off = b - a;
      for (let i = 0; i < H; i++, a++) { const p = (src[a] + src[a + off]) * 0.5, q = (src[a + 1] + src[a + off + 1]) * 0.5; dst[o++] = p; dst[o++] = (p + q) * 0.5; }
    }
  };
  yield; yield* softSteps(); yield;
  const pal = C[site.id], now = () => (typeof performance !== 'undefined' ? performance.now() : 0);

  for (let k = 0; k < L; k++) {
    const t0 = now(), lay = layers[k], T = lay.size / N, band = BAND * T, x0 = lay.cx - lay.size / 2, z0 = lay.cz - lay.size / 2;
    const col = (x) => (x - x0) / T - 0.5, row = (z) => (z - z0) / T - 0.5; // world to texel-centre coordinates
    const px = (i) => x0 + (i + 0.5) * T, pz = (j) => z0 + (j + 0.5) * T;
    const g = { e: 0, n: 0 }, w = { x: 0, z: 0 };
    const toTex = (pts) => pts.map(([e, n]) => { geoToWorld(site, runway, e, n, w); return [col(w.x), row(w.z)]; });
    // e,n advance linearly along a row: de/dx, dn/dx
    const eX = runway.cos * T, nX = -runway.sin * T, eZ = -runway.sin * T, nZ = -runway.cos * T;
    worldToGeo(site, runway, px(0), pz(0), g);
    const e00 = g.e, n00 = g.n;

    const SLICE = 90000; let load = 0; // texels touched since the last breath
    /** Signed distance (m, clamped to +-reach texels, + inside) of a polygon into mag[]; returns the touched box or null. */
    const stamp = (poly, reach, closed = true, coarse = false) => {
      const p = toTex(poly), W = coarse ? H + 1 : N, U = coarse ? 2 * T : T; if (coarse) for (const q of p) { q[0] *= 0.5; q[1] *= 0.5; }
      let i0 = 1e9, i1 = -1e9, j0 = 1e9, j1 = -1e9;
      for (const q of p) { i0 = Math.min(i0, q[0]); i1 = Math.max(i1, q[0]); j0 = Math.min(j0, q[1]); j1 = Math.max(j1, q[1]); }
      i0 = Math.max(0, Math.floor(i0 - reach)); j0 = Math.max(0, Math.floor(j0 - reach)); i1 = Math.min(W - 1, Math.ceil(i1 + reach)); j1 = Math.min(W - 1, Math.ceil(j1 + reach));
      if (i0 > i1 || j0 > j1) return null;
      for (let j = j0; j <= j1; j++) { mag.fill(reach, j * W + i0, j * W + i1 + 1); if (closed) sgn.fill(0, j * W + i0, j * W + i1 + 1); }
      const r2 = reach * reach, xs = [];
      for (let s = closed ? 0 : 1, q = closed ? p.length - 1 : 0; s < p.length; q = s++) {
        const [ax, ay] = p[q], [bx, by] = p[s], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 48)); // short pieces keep the boxes tight
        for (let c = 0; c < n; c++) {
          const cx = ax + (bx - ax) * c / n, cy = ay + (by - ay) * c / n, dx = (bx - ax) / n, dy = (by - ay) / n, l2 = dx * dx + dy * dy || 1;
          const a0 = Math.max(i0, Math.ceil(Math.min(cx, cx + dx) - reach)), a1 = Math.min(i1, Math.floor(Math.max(cx, cx + dx) + reach));
          const b0 = Math.max(j0, Math.ceil(Math.min(cy, cy + dy) - reach)), b1 = Math.min(j1, Math.floor(Math.max(cy, cy + dy) + reach));
          for (let j = b0; j <= b1; j++) {
            const qy = j - cy;
            for (let i = a0, o = j * W + a0; i <= a1; i++, o++) {
              const qx = i - cx; let t = (qx * dx + qy * dy) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
              const ex = qx - t * dx, ey = qy - t * dy, d = ex * ex + ey * ey;
              if (d < r2) { const m = Math.sqrt(d); if (m < mag[o]) mag[o] = m; }
            }
          }
        }
      }
      if (closed) { // even-odd scanlines give the sign
        for (let j = j0; j <= j1; j++) {
          xs.length = 0;
          for (let s = 0, q = p.length - 1; s < p.length; q = s++) { const ay = p[q][1], by = p[s][1]; if ((ay > j) !== (by > j)) xs.push(p[q][0] + (j - ay) / (by - ay) * (p[s][0] - p[q][0])); }
          xs.sort((a, b) => a - b);
          for (let s = 0; s + 1 < xs.length; s += 2) { const a = Math.max(i0, Math.ceil(xs[s])), b = Math.min(i1, Math.floor(xs[s + 1])); if (b >= a) sgn.fill(1, j * W + a, j * W + b + 1); }
        }
        for (let j = j0; j <= j1; j++) for (let i = i0, o = j * W + i0; i <= i1; i++, o++) mag[o] = (sgn[o] ? mag[o] : -mag[o]) * U;
      } else for (let j = j0; j <= j1; j++) for (let i = i0, o = j * W + i0; i <= i1; i++, o++) mag[o] *= U;
      load += (i1 - i0 + 1) * (j1 - j0 + 1); return [i0, i1, j0, j1];
    };

    // ---- 1. natural ground
    // Painted on every second texel and interpolated: nothing in here is finer than that, the shader's grain takes over below.
    const fk = 1 / 48, fA = fk * (k === 2 ? 0.2 : 0.62), fm = k === 2 ? 0.1 : 1, near = k === 0, M = H + 1, isle = {};
    const hilly = hgt && k > 0; // the inner map lies inside the flat zone by construction
    const heights = (j0, j1) => { for (let j = j0; j < j1; j++) for (let i = 0; i < M; i++) hgt[j * M + i] = relief(e00 + (i * 2) * eX + (j * 2) * eZ, n00 + (i * 2) * nX + (j * 2) * nZ); };
    const slopes = () => {
      for (let j = 0, o = (k - 1) * H * H * 2; j < H; j++) for (let i = 0; i < H; i++, o += 2) {
        const a = j * M + i, sx = (hgt[a + 1] - hgt[a] + hgt[a + M + 1] - hgt[a + M]) / (4 * T), sz = (hgt[a + M] - hgt[a] + hgt[a + M + 1] - hgt[a + 1]) / (4 * T);
        slope[o] = Math.max(0, Math.min(255, 127.5 + sx / SLOPE_MAX * 127.5)); slope[o + 1] = Math.max(0, Math.min(255, 127.5 + sz / SLOPE_MAX * 127.5));
      }
    };
    const natural = (j0, j1) => { for (let j = j0, o = j0 * M; j < j1; j++) {
      let e = e00 + j * 2 * eZ, n = n00 + j * 2 * nZ;
      for (let i = 0; i < M; i++, o++, e += 2 * eX, n += 2 * nX) {
        let r, gg, bb, v = 0, p = 0;
        if (ksc) {
          const { q, s, t, y } = islandCover(e, n, k, isle);
          r = pal.flatwoods[0] + (pal.scrub[0] - pal.flatwoods[0]) * q; gg = pal.flatwoods[1] + (pal.scrub[1] - pal.flatwoods[1]) * q; bb = pal.flatwoods[2] + (pal.scrub[2] - pal.flatwoods[2]) * q;
          r += (pal.prairie[0] - r) * s; gg += (pal.prairie[1] - gg) * s; bb += (pal.prairie[2] - bb) * s;
          v = isle.v; p = 0.22 * s * (1 - t);
          r += (pal.hammock[0] - r) * t * 0.75; gg += (pal.hammock[1] - gg) * t * 0.75; bb += (pal.hammock[2] - bb) * t * 0.75;
          r += (pal.clearing[0] - r) * y; gg += (pal.clearing[1] - gg) * y; bb += (pal.clearing[2] - bb) * y;
          if (near) { const m = unitTone(isle.age), f = isle.age >= 0 && isle.age < 0.12 ? 0.4 : 0; r += (pal.burnt[0] - r) * f; gg += (pal.burnt[1] - gg) * f; bb += (pal.burnt[2] - bb) * f; r *= m; gg *= m; bb *= m; }
          cW[o] = k < 2 ? landPond(site, e, n) : -1e3;
        } else {
          // creosote flats crossed by pale braided washes
          const a = soft(e * fA + 11, n * fA), b = soft(e * fk * 0.071 + 77, n * fk * 0.071 + 31), c = near ? soft(e * 0.11 + 5, n * 0.11 + 9) : 0;
          const d = soft(e * 0.047 * fm + 19, n * 0.041 * fm + 7), wash = k === 2 ? 0 : soft((e + b * 420 + d * 90) * 0.0068, (n - e * 0.25 + a * 300 + d * 60) * 0.031);
          const q = smooth(-1.7, 1.7, a * 0.55 + b * 0.5 + d * 0.6 + c * 0.35), s = smooth(0.5, 2.1, wash + 0.4 * b + d * 0.35 + c * 0.2) * 0.75;
          r = pal.dark[0] + (pal.desert[0] - pal.dark[0]) * q; gg = pal.dark[1] + (pal.desert[1] - pal.dark[1]) * q; bb = pal.dark[2] + (pal.desert[2] - pal.dark[2]) * q;
          r += (pal.pale[0] - r) * s; gg += (pal.pale[1] - gg) * s; bb += (pal.pale[2] - bb) * s;
          v = 0.34 - 0.22 * s + 0.05 * a + 0.05 * d;
          const h = hilly ? hgt[o] : 0;
          if (h > 0.5) {
            const hx = hgt[i < H ? o + 1 : o - 1], hz = hgt[j < H ? o + M : o - M], steep = smooth(0.05, 0.34, (Math.abs(hx - h) + Math.abs(hz - h)) / (2.7 * T)), up = smooth(20, 260, h), rk = Math.max(steep, up * 0.75);
            const band2 = site.id === 'wsh' ? 0.5 + 0.26 * Math.sin(h * 0.045 + a * 0.5 + b) + 0.2 * a : 0.5 + 0.3 * a;
            const lr = pal.rock[0] + (pal.rockHi[0] - pal.rock[0]) * band2, lg = pal.rock[1] + (pal.rockHi[1] - pal.rock[1]) * band2, lb = pal.rock[2] + (pal.rockHi[2] - pal.rock[2]) * band2;
            r += (lr - r) * rk; gg += (lg - gg) * rk; bb += (lb - bb) * rk; v *= 1 - 0.55 * steep;
            const tree = smooth(1000, 1650, h + a * 220) * (1 - 0.5 * steep); // juniper and pine on the high ground
            r += (pal.forest[0] - r) * tree * 0.7; gg += (pal.forest[1] - gg) * tree * 0.7; bb += (pal.forest[2] - bb) * tree * 0.7; v = Math.max(v, tree * 0.75);
          }
        }
        cR[o] = r; cG[o] = gg; cB[o] = bb; cV[o] = v; cP[o] = p;
      }
    } };
    if (hilly) { for (let j = 0; j < M; j += 64) { heights(j, Math.min(M, j + 64)); yield; } slopes(); }
    for (let j = 0; j < M; j += 96) { natural(j, Math.min(M, j + 96)); yield; }
    if (timing) timing.push([`L${k} base`, now() - t0]); yield;

    // ---- 2. land cover polygons, painter's order, still on the coarse grid (their edges are soft)
    let t1 = now();
    const cover = function* (area) {
      const fine = area.cls === 'pivot', W = fine ? N : M, U = fine ? T : 2 * T, st = fine ? 1 : 2, A = fine ? [R, G, B, veg, pat] : [cR, cG, cB, cV, cP], r = A[0], g = A[1], bl = A[2], ve = A[3], pa = A[4];
      const feather = Math.max(area.soft, U), reach = Math.min(64, Math.ceil((feather + area.rough * 1.4) / U) + 1), box = stamp(area.poly, reach, true, !fine);
      if (!box) return;
      const rough = U < area.scale ? area.rough : area.rough * 0.4, sc = area.scale, cls = area.cls;
      for (let j = box[2]; j <= box[3]; j++) { if (load > SLICE && j % 40 === 0) yield; for (let i = box[0], o = j * W + i; i <= box[1]; i++, o++) {
        const d0 = mag[o];
        if (d0 <= -feather - rough * 1.3) continue;
        const e = e00 + (i * eX + j * eZ) * st, n = n00 + (i * nX + j * nZ) * st;
        const d = rough > 0 && d0 < feather + rough * 1.3 ? d0 + rough * edgeNoise(e, n, sc) : d0;
        let cov = smooth(-feather, feather, d);
        if (cov <= 0) continue;
        let c0, c1, c2, v = 0, p = 0, u = 0;
        const a = soft(e * 0.013 + 3, n * 0.013 + 8);
        switch (cls) {
          case 'urban': { // blocks with parks between; the shader adds the street grid
            const q = smooth(-0.9, 0.5, a + soft(e * 0.0021, n * 0.0021) * 0.8); c0 = pal.urban[0]; c1 = pal.urban[1]; c2 = pal.urban[2]; cov *= (0.35 + 0.65 * q) * area.dens; u = 1; v = site.id === 'ksc' ? 0.35 : 0.12;
            cU[o] = Math.max(cU[o], cov); r[o] += (c0 - r[o]) * cov * 0.8; g[o] += (c1 - g[o]) * cov * 0.8; bl[o] += (c2 - bl[o]) * cov * 0.8; ve[o] += (v - ve[o]) * cov; continue;
          }
          case 'marsh': { const q = 0.95 + 0.06 * a; c0 = pal.marsh[0] * q; c1 = pal.marsh[1] * q; c2 = pal.marsh[2] * q; v = 0.12 + 0.08 * a; p = 1;
            if (k < 2 && cov > 0.5) { const pd = pondDistance(e, n) - 30 * (1 - cov); if (pd > cW[o]) cW[o] = pd; } break; }
          case 'hammock': { const q = 1 + 0.08 * a; c0 = pal.hammock[0] * q; c1 = pal.hammock[1] * q; c2 = pal.hammock[2] * q; v = 0.95; break; }
          case 'grove': { const s = near ? 0.9 + 0.05 * Math.sin((e * 0.99 + n * 0.12) * 0.06 + a * 0.6) : 0.9; // windbreaks every hundred metres; from the outer maps only their mean
            c0 = pal.grove[0] * s; c1 = pal.grove[1] * s; c2 = pal.grove[2] * s; v = 0.3; break; }
          case 'farm': case 'green': { // quarter-section fields
            const S = 800, f = noise2(Math.floor(e / S) * 7.31 + 0.5, Math.floor(n / S) * 3.77 + 0.5), P = cls === 'farm' ? pal.farm : pal.green, q = 0.92 + 0.3 * f; c0 = P[0] * q; c1 = P[1] * (q + 0.04); c2 = P[2] * q; v = 0.05; break;
          }
          case 'pivot': { // centre-pivot alfalfa circles, half a mile across, scattered on desert
            const S = 820, ce = Math.floor(e / S), cn = Math.floor(n / S), id = noise2(ce * 5.3 + 0.37, cn * 9.1 + 0.61), dx = e - (ce + 0.5) * S, dn = n - (cn + 0.5) * S, rr = Math.sqrt(dx * dx + dn * dn);
            const ring = id > -0.05 ? 1 - smooth(S * 0.47 - T * 0.6, S * 0.47 + T * 0.6, rr) : 0; if (ring <= 0) continue;
            const q = id > 0.42 ? 1.5 : 0.9 + id * 0.5; c0 = pal.pivot[0] * q; c1 = pal.pivot[1] * (0.9 + 0.1 * q); c2 = pal.pivot[2] * q; cov *= ring; v = 0; break;
          }
          case 'forest': { const q = 1 + 0.1 * a; c0 = pal.forest[0] * q; c1 = pal.forest[1] * q; c2 = pal.forest[2] * q; v = 0.85; cov *= 0.35 + 0.65 * smooth(-0.6, 0.5, a); break; }
          case 'playa': { // bleached clay, a damp darker rim and old shorelines
            const sw = soft(e * 0.023 + 60, n * 0.017 + 10), tide = 1 - smooth(0.02, 0.13, Math.abs(sw * 1.6 - Math.round(sw * 1.6))); // each winter's water left its own shoreline
            const rim = Math.min(1, smooth(260, 0, d) * 0.5 + smooth(-0.4, 1.6, a + 0.7 * sw + soft(e * 0.0031, n * 0.0031)) * 0.5 + 0.22 * tide); c0 = pal.playa[0] + (pal.playaDark[0] - pal.playa[0]) * rim; c1 = pal.playa[1] + (pal.playaDark[1] - pal.playa[1]) * rim; c2 = pal.playa[2] + (pal.playaDark[2] - pal.playa[2]) * rim; v = 0; p = 1; break;
          }
          case 'alkali': { const q = smooth(-0.8, 1.2, a + 0.8 * soft(e * 0.0027, n * 0.0027)); c0 = pal.alkali[0] + (pal.alkaliDark[0] - pal.alkali[0]) * q; c1 = pal.alkali[1] + (pal.alkaliDark[1] - pal.alkali[1]) * q; c2 = pal.alkali[2] + (pal.alkaliDark[2] - pal.alkali[2]) * q; v = 0.05 * q; p = 0.22; break; }
          case 'dune': c0 = pal.gypsum[0]; c1 = pal.gypsum[1]; c2 = pal.gypsum[2]; v = 0.02; p = 1; break;
          case 'lava': { const q = 1 + 0.16 * a; c0 = pal.lava[0] * q; c1 = pal.lava[1] * q; c2 = pal.lava[2] * q; v = 0.12; break; }
          case 'mine': { const q = 0.98 - 0.30 * smooth(-60, 820, d); // one bowl, darker the deeper: its benches are finer than a texel out here and came out as a chequerboard
            c0 = pal.mine[0] * q; c1 = pal.mine[1] * q; c2 = pal.mine[2] * q; break; }
          default: continue;
        }
        r[o] += (c0 - r[o]) * cov; g[o] += (c1 - g[o]) * cov; bl[o] += (c2 - bl[o]) * cov; ve[o] += (v - ve[o]) * cov; pa[o] += (p - pa[o]) * cov;
      } }
    };
    cU.fill(0);
    for (const area of site.land) if (area.cls !== 'pivot') { yield* cover(area); if (load > SLICE) { load = 0; yield; } }
    if (ksc && k < 2) for (let j = 0, o = 0; j < M; j++) { // the lane under both finals: rough grass and low palmetto, whatever stood there before
      if (j % 128 === 0) yield;
      let e = e00 + j * 2 * eZ, n = n00 + j * 2 * nZ;
      for (let i = 0; i < M; i++, o++, e += 2 * eX, n += 2 * nX) {
        const d = laneDistance(site, e, n), cut = smooth(-60, 0, d), tint = smooth(-120, 60, d); if (tint <= 0) continue;
        const w = tint * 0.66 * smooth(0.15, 0.5, cV[o]), t = Math.min(1, Math.max(0, 0.6 + 0.6 * soft(e * 0.13 + 31, n * 0.13 + 3))); // cut-over scrub, greener in the hollows
        cR[o] += (pal.prairie[0] + (pal.scrub[0] - pal.prairie[0]) * t - cR[o]) * w; cG[o] += (pal.prairie[1] + (pal.scrub[1] - pal.prairie[1]) * t - cG[o]) * w; cB[o] += (pal.prairie[2] + (pal.scrub[2] - pal.prairie[2]) * t - cB[o]) * w;
        cV[o] += (Math.min(cV[o], 0.16) - cV[o]) * cut;
      }
    }
    yield; grow(cR, R); grow(cG, G); yield; grow(cB, B); grow(cV, veg); yield; grow(cP, pat); grow(cU, urb); yield;
    if (cW) grow(cW, wet); else wet.fill(-1e9);
    sea.fill(0); oce.fill(-1e9); yield;
    for (const area of site.land) if (area.cls === 'pivot') { yield* cover(area); if (load > SLICE) { load = 0; yield; } } // small sharp circles, painted at full resolution
    if (timing) timing.push([`L${k} land`, now() - t1]); yield; t1 = now();

    // ---- 3. water: union of the bodies, minus islands
    const reach = BAND + 3, LAGOON = 0.001; // too little to show in the map; tells the big shallow waters from ponds below
    const near2 = (rough) => (k < 2 ? rough : rough * 0.5);
    const flood = function* (body) {
      const box = stamp(body.poly, body.kind === 'ocean' && k < 2 ? 30 : near ? 40 : Math.min(40, reach + Math.ceil(body.rough * 1.4 / T)));
      if (!box) return; if (load > SLICE) { load = 0; yield; }
      const rough = near2(body.rough), sc = body.scale, open = body.kind === 'ocean' ? 1 : body.kind === 'bay' ? 0.35 : body.kind === 'lagoon' ? LAGOON : 0, lim = band * 1.2 + rough * 1.4;
      for (let j = box[2]; j <= box[3]; j++) for (let i = box[0], o = j * N + i; i <= box[1]; i++, o++) {
        let d = mag[o];
        if (rough > 0 && d > -lim && d < lim) d += rough * edgeNoise(e00 + i * eX + j * eZ, n00 + i * nX + j * nZ, sc);
        if (open === 1 && d > oce[o]) oce[o] = d;
        if (d > wet[o]) { wet[o] = d; if (d > 0) sea[o] = open; }
      }
    };
    const raise = (isle) => {
      const ir = reach + Math.ceil(isle.rough * 1.4 / T), far = (ir - 0.5) * T, box = stamp(isle.poly, ir);
      if (!box) return;
      for (let j = box[2]; j <= box[3]; j++) for (let i = box[0], o = j * N + i; i <= box[1]; i++, o++) {
        let d = mag[o]; if (wet[o] < -band || d < -far) continue; if (isle.rough) d += isle.rough * edgeNoise(e00 + i * eX + j * eZ, n00 + i * nX + j * nZ, isle.scale);
        if (-d < wet[o]) wet[o] = -d;
      }
    };
    for (const body of site.water) yield* flood(body);
    for (const isle of site.islands) { raise(isle); if (load > SLICE) { load = 0; yield; } }
    // inland lakes of central Florida: thousands in life, a few hundred here
    if (site.id === 'ksc' && k === 2) for (let q = 0; q < 420; q++) {
      const u = noise2(q * 1.37 + 0.5, 3.3) + 0.35 * noise2(q * 7.7, 9.1), v = noise2(4.4, q * 1.91 + 0.5) + 0.35 * noise2(2.2, q * 5.3);
      const e = -98000 + u * 42000 + v * 15000, n = -30000 - v * 118000, r = 500 + 2100 * Math.abs(noise2(q * 3.1 + 0.4, q * 0.7)) ** 1.5;
      geoToWorld(site, runway, e, n, w); const ci = col(w.x), cj = row(w.z), rt = r / T, m = Math.ceil(rt + 3);
      for (let j = Math.max(0, Math.floor(cj - m)); j <= Math.min(N - 1, cj + m); j++) for (let i = Math.max(0, Math.floor(ci - m)); i <= Math.min(N - 1, ci + m); i++) {
        const d = (rt - Math.hypot(i - ci, (j - cj) * 1.15)) * T, o = j * N + i; if (d > wet[o]) { wet[o] = d; if (d > 0) sea[o] = 0; }
      }
    }
    if (timing) timing.push([`L${k} water`, now() - t1]); yield; t1 = now();

    // ---- 4. roads, pads and runways as soft stamps: what remains of them once the crisp decals have faded out with distance
    const pave = { road: [98, 96, 92], asphalt: [88, 87, 85], concrete: [188, 184, 172], crawler: [196, 184, 158], dirt: site.id === 'ksc' ? [178, 166, 134] : site.id === 'edw' ? [198, 176, 142] : [226, 220, 206], gravel: [190, 180, 162] };
    const paint = (box, half, c, amt = 1) => { // half = line width / 2, or 0 for a filled polygon
      for (let j = box[2]; j <= box[3]; j++) for (let i = box[0], o = j * N + i; i <= box[1]; i++, o++) {
        const lo = -mag[o] - half + 0.5 * T; // distance outside the edge, half a texel of softness
        if (lo >= T) continue;
        const cov = Math.min(1, (T - lo) / T) * (half > 0 ? Math.min(1, 2 * half / T) : 1) * amt; if (cov <= 0) continue;
        R[o] += (c[0] - R[o]) * cov; G[o] += (c[1] - G[o]) * cov; B[o] += (c[2] - B[o]) * cov; veg[o] *= 1 - cov; pat[o] *= 1 - cov;
      }
    };
    const line = (pts, width, c, amt) => { const half = width / 2, box = stamp(pts, Math.ceil(half / T) + 2, false); if (!box) return; for (let j = box[2]; j <= box[3]; j++) for (let i = box[0], o = j * N + i; i <= box[1]; i++, o++) mag[o] = -mag[o]; paint(box, half, c, amt); };
    if (ksc && k < 2) { // sand tracks and dikes, and the mown verges of the roads
      if (!near) for (let j = 0, o = 0; j < N; j++) { // out here a unit is only seven texels wide: its edges need every one of them
        if (j % 256 === 0) yield;
        const ea = e00 + j * eZ, na = n00 + j * nZ; let i0 = 0, i1 = N - 1; // the part of this row that lies inside the refuge
        for (const [a, d, lo, hi] of [[ea, eX, UNITS.e0, UNITS.e0 + UNITS.cols * UNITS.w], [na, nX, UNITS.n0, UNITS.n0 + UNITS.rows * UNITS.h]]) { const p = (lo - a) / d, q = (hi - a) / d; i0 = Math.max(i0, Math.ceil(Math.min(p, q))); i1 = Math.min(i1, Math.floor(Math.max(p, q))); }
        let e = ea + i0 * eX, n = na + i0 * nX; o = j * N + i0;
        for (let i = i0; i <= i1; i++, o++, e += eX, n += nX) {
          if (wet[o] > 0 || urb[o] > 0.5 || pat[o] > 0.45) continue; const { age } = burnUnit(e, n, isle); if (age < 0) continue;
          const m = unitTone(age), f = age < 0.12 ? 0.4 : 0; R[o] = (R[o] + (pal.burnt[0] - R[o]) * f) * m; G[o] = (G[o] + (pal.burnt[1] - G[o]) * f) * m; B[o] = (B[o] + (pal.burnt[2] - B[o]) * f) * m;
        }
      }
      const half = near ? lay.size / 2 : 0, c = worldToGeo(site, runway, lay.cx, lay.cz), hold = near ? [Math.max(-9000, c.e - half * 1.4), Math.min(9000, c.e + half * 1.4), Math.max(-16000, c.n - half * 1.4), Math.min(18000, c.n + half * 1.4)] : [-9000, 9000, -21000, 18000];
      for (const t of unitTracks(...hold)) { line(t, 7, pal.track, near ? 0.5 : 2); if (load > SLICE) { load = 0; yield; } }
      if (near) for (const r of site.roads) if (r.kind === 'road') line(r.pts, r.w + 26, pal.verge, 0.8);
      yield;
    }
    if (k < 2) {
      for (const r of site.roads) line(r.pts, r.w * (r.kind === 'road' && !near ? 1.6 : 1), pave[r.kind], r.kind === 'dirt' ? 0.75 : 1);
      for (const p of site.pads) { const box = stamp(p.poly, 3); if (box) paint(box, 0, pave[p.kind]); }
    }
    for (const s of site.strips) {
      const l = s.length / 2 + (s.style === 'concrete' ? s.overrun : 0), sn = Math.sin(s.heading), cs = Math.cos(s.heading), pts = [[s.e - sn * l, s.n - cs * l], [s.e + sn * l, s.n + cs * l]];
      if (s.style === 'concrete') {
        if (site.id === 'ksc' && near) { // mown safety strip
          const m = s.length / 2 + 520, box = stamp([[s.e - sn * m, s.n - cs * m], [s.e + sn * m, s.n + cs * m]], Math.ceil(170 / T) + 2, false);
          if (box) for (let j = box[2]; j <= box[3]; j++) for (let i = box[0], o = j * N + i; i <= box[1]; i++, o++) { const cov = 1 - smooth(146, 168, mag[o]); if (cov <= 0) continue; R[o] += (pal.mown[0] - R[o]) * cov; G[o] += (pal.mown[1] - G[o]) * cov; B[o] += (pal.mown[2] - B[o]) * cov; veg[o] *= 1 - cov; pat[o] *= 1 - cov; wet[o] = Math.min(wet[o], -4 * T * cov); }
        }
        if (k > 0) line(pts, s.width + 30, pave.concrete, 1);
      } else if (s.style === 'gypsum') {
        line([[s.e - sn * (l + s.overrun), s.n - cs * (l + s.overrun)], [s.e + sn * (l + s.overrun), s.n + cs * (l + s.overrun)]], s.width * (s.width > 80 ? 3 : 1.2), [230, 226, 214], 0.8);
        if (k > 0) line(pts, s.width, [150, 146, 138], 0.55);
      } else if (k > 0) line(pts, s.width * (s.lanes || 1), [176, 162, 136], 0.35);
    }
    if (timing) timing.push([`L${k} paint`, now() - t1]); yield; t1 = now();

    // ---- 5. beaches, water colour, pack
    const base = k * NN * 4, beach = site.beach, mow = site.id === 'ksc' && near, canalIn = 172, canalOut = 200;
    const pack = (j0, j1) => { for (let j = j0, o = j0 * N; j < j1; j++) for (let i = 0; i < N; i++, o++) {
      let d = wet[o], r = R[o], gg = G[o], b = B[o], v = veg[o], p = pat[o], s = sea[o];
      const e = e00 + i * eX + j * eZ, n = n00 + i * nX + j * nZ;
      if (mow) { // drainage moat along both sides of the runway
        const x = Math.abs(px(i)), z = pz(j), zz = Math.max(z - 330, -z - (runway.length + 330));
        const m = Math.min(Math.min(x - canalIn, canalOut - x), -zz); if (m > d) { d = m; s = 0; }
      }
      if (beach > 0 && k < 2 && oce[o] > -beach * 1.8) { // sand along the open sea only, lagoons keep their mangroves
        const cov = 1 - smooth(beach * 0.9, beach * 1.7, -oce[o]); r += (pal.sand[0] - r) * cov; gg += (pal.sand[1] - gg) * cov; b += (pal.sand[2] - b) * cov; v *= 1 - cov; p *= 1 - cov;
      }
      if (d > -T) { // bottom colour of the water, by distance from the shore
        let c0, c1, c2; const a = soft(e * 0.006, n * 0.006);
        if (s > 0.6) { const q = smooth(-200, 2700, d + a * 260); c0 = pal.seaShallow[0] + (pal.sea[0] - pal.seaShallow[0]) * q; c1 = pal.seaShallow[1] + (pal.sea[1] - pal.seaShallow[1]) * q; c2 = pal.seaShallow[2] + (pal.sea[2] - pal.seaShallow[2]) * q; if (site.beach) { const f = 1 - smooth(0, 160, d); c0 += (pal.sand[0] * 0.72 - c0) * f * 0.6; c1 += (pal.sand[1] * 0.78 - c1) * f * 0.6; c2 += (pal.sand[2] * 0.74 - c2) * f * 0.6; } } else {
          if (ksc && s > 0) { // sand flats, beds of sea grass and channels: the bottom follows the shore only roughly
            const u = k < 2 ? soft(e * 0.16 + 60, n * 0.16 + 15) : 0, D = d * 0.72 + 70 * a + 90 * u, q = smooth(10, 210, D), f = smooth(150, 430, D), w = smooth(0.1, 1.1, k < 2 ? soft(e * 0.37 + 7, n * 0.37 + 81) - 0.3 * u : 0) * (1 - f) * 0.75;
            c0 = pal.shallow[0] + (pal.flat[0] - pal.shallow[0]) * q; c1 = pal.shallow[1] + (pal.flat[1] - pal.shallow[1]) * q; c2 = pal.shallow[2] + (pal.flat[2] - pal.shallow[2]) * q;
            c0 += (pal.weed[0] - c0) * w; c1 += (pal.weed[1] - c1) * w; c2 += (pal.weed[2] - c2) * w; c0 += (pal.lagoon[0] - c0) * f; c1 += (pal.lagoon[1] - c1) * f; c2 += (pal.lagoon[2] - c2) * f;
          } else if (ksc) { const q = smooth(-6, 20, d + a * 6); c0 = pal.mud[0] + (pal.tannin[0] - pal.mud[0]) * q; c1 = pal.mud[1] + (pal.tannin[1] - pal.mud[1]) * q; c2 = pal.mud[2] + (pal.tannin[2] - pal.mud[2]) * q; } // ponds: black water in a brown rim
          else { const q = smooth(0, 330, d + a * 90); c0 = pal.shallow[0] + (pal.lagoon[0] - pal.shallow[0]) * q; c1 = pal.shallow[1] + (pal.lagoon[1] - pal.shallow[1]) * q; c2 = pal.shallow[2] + (pal.lagoon[2] - pal.shallow[2]) * q; }
        }
        const cov = smooth(-0.7 * T, 0.7 * T, d); r += (c0 - r) * cov; gg += (c1 - gg) * cov; b += (c2 - b) * cov; v *= 1 - cov; p *= 1 - cov;
        if (d > 0) urb[o] = 0;
      }
      const q = base + o * 4;
      color[q] = r < 0 ? 0 : r > 255 ? 255 : r; color[q + 1] = gg < 0 ? 0 : gg > 255 ? 255 : gg; color[q + 2] = b < 0 ? 0 : b > 255 ? 255 : b; color[q + 3] = s * 255;
      const m = 127.5 + d / band * 127.5;
      const h = (i >> 1) * 4; acc[h] += m < 0 ? 0 : m > 255 ? 255 : m; acc[h + 1] += v <= 0 ? 0 : v >= 1 ? 255 : v * 255; acc[h + 2] += p <= 0 ? 0 : p >= 1 ? 255 : p * 255; acc[h + 3] += Math.min(1, urb[o]) * 255;
      if (i === N - 1 && j & 1) { const w0 = (k * H * H + (j >> 1) * H) * 4; for (let c = 0; c < H * 4; c++) { ctl[w0 + c] = acc[c] * 0.25; acc[c] = 0; } }
    } };
    for (let j = 0; j < N; j += 128) { pack(j, j + 128); yield; }
    if (timing) timing.push([`L${k} pack`, now() - t1]);
  }
  return { size: N, color, ctl, slope, layers };
}
