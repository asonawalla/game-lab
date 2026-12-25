// The orbiter's shape as numbers: cross-section tables and outline curves, no three.js and no triangles.
//
// Digitised from the measured drawings of OV-103 in the Historic American Engineering Record (HAER TX-116-A, public domain,
// laser-scan based), cross-checked with published station numbers. All values are metres in "drawing coordinates":
//   s = aft of the nose tip,  y = out from the centreline (half span),  h = height above the main tyres at rest.
// Conversion to the body frame of the contract (x right, y up, z aft, origin at state.pos) is one shift, see REF.

/** state.pos sits between the main wheels at their uncompressed contact plane (see src/sim/contact.js). */
export const REF = { s: 23.81, h: 0.22 };

/** Gear numbers that must agree with src/sim (VEHICLE, GROUND): a wheel drawn elsewhere would float or sink. */
export const GEAR_DIMS = {
  track: 6.92, strokeMain: 0.42, strokeNose: 0.38, sitPitch: -3.5 * Math.PI / 180,
  mainRadius: 0.565, mainWidth: 0.42, mainHalf: 0.44, // half = wheel centre from the strut
  noseRadius: 0.405, noseWidth: 0.235, noseHalf: 0.275,
  noseS: 3.54, mainPivot: { s: 23.72, h: 3.2 }, nosePivot: { s: 3.5, h: 4.0 },
};

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

/** Monotone cubic (Fritsch-Carlson) through rows [x, v0, v1 ...]: smooth, and never overshoots a table value. */
function curves(rows) {
  const n = rows.length, m = rows[0].length - 1, x = rows.map((r) => r[0]);
  const v = [], t = [];
  for (let c = 0; c < m; c++) {
    const y = rows.map((r) => r[c + 1]), d = [], k = new Array(n);
    for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
    k[0] = d[0]; k[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) { k[i] = 0; continue; }
      const w1 = 2 * (x[i + 1] - x[i]) + x[i] - x[i - 1], w2 = x[i + 1] - x[i] + 2 * (x[i] - x[i - 1]);
      k[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
    v.push(y); t.push(k);
  }
  return (q, c = 0) => {
    const y = v[c], k = t[c];
    if (q <= x[0]) return y[0];
    if (q >= x[n - 1]) return y[n - 1];
    let i = 0, j = n - 1;
    while (j - i > 1) { const mid = (i + j) >> 1; if (x[mid] <= q) i = mid; else j = mid; }
    const h = x[j] - x[i], u = (q - x[i]) / h, u2 = u * u, u3 = u2 * u;
    return y[i] * (2 * u3 - 3 * u2 + 1) + k[i] * h * (u3 - 2 * u2 + u) + y[j] * (3 * u2 - 2 * u3) + k[j] * h * (u3 - u2);
  };
}

// ------------------------------------------------------------------------------------------------ fuselage
// Each station is 12 control points from the crown (0) down the side to the keel (11). Their meaning stays the same along the
// body (3 = lower edge of the windows / upper edge of the payload bay door, 5 = where full width is reached, 6 = start of the
// chine) so interpolating point by point along s gives clean flow lines. Regular stations come from two super-ellipses.
const UPPER_F = [0, 0.30, 0.53, 0.76, 0.92, 1], LOWER_F = [1, 0.95, 0.80, 0.55, 0.28, 0];
//  s, crown, keel, half width, h of shoulder, h of chine, upper exponent, lower exponent
const NOSE = [
  [0.000, 4.450, 4.450, 0.001, 4.45, 4.45, 2, 2],
  [0.015, 4.565, 4.330, 0.135, 4.45, 4.445, 2, 2],
  [0.046, 4.665, 4.245, 0.250, 4.45, 4.44, 2, 2],
  [0.107, 4.790, 4.100, 0.365, 4.43, 4.42, 2, 2],
  [0.200, 4.920, 3.995, 0.470, 4.41, 4.39, 2, 2],
  [0.320, 5.050, 3.890, 0.590, 4.38, 4.35, 2, 2.05],
  [0.470, 5.180, 3.785, 0.725, 4.36, 4.30, 2, 2.1],
  [0.690, 5.335, 3.675, 0.877, 4.36, 4.25, 2, 2.2],
  [0.930, 5.465, 3.585, 1.014, 4.38, 4.20, 2, 2.25],
  [1.230, 5.625, 3.495, 1.150, 4.42, 4.15, 2, 2.3],
  [1.600, 5.815, 3.410, 1.300, 4.50, 4.12, 1.97, 2.35],
  [2.030, 6.005, 3.325, 1.456, 4.65, 4.12, 1.95, 2.4],
  [2.520, 6.235, 3.240, 1.620, 4.85, 4.15, 1.93, 2.4],
  [3.030, 6.460, 3.150, 1.776, 5.10, 4.20, 1.90, 2.4],
  [3.640, 6.700, 3.060, 1.930, 5.35, 4.25, 1.90, 2.45],
  [4.250, 6.935, 2.985, 2.080, 5.45, 4.20, 1.90, 2.5],
  [4.710, 7.130, 2.955, 2.170, 5.50, 4.15, 1.90, 2.6],
];
// From the windshield aft the upper points are explicit: the cabin has flat window planes and tumblehome sides.
//  s, crown, keel, half width, shoulder h, chine h, lower exponent, [y, h] x4 for points 1..4, half width at the chine
const BODY = [
  [4.98, 7.26, 2.940, 2.235, 5.50, 4.10, 2.7, [0.60, 7.18, 1.10, 7.00, 1.60, 6.67, 2.00, 6.20]],
  [5.25, 7.51, 2.930, 2.295, 5.50, 4.10, 2.8, [0.35, 7.47, 0.90, 7.23, 1.45, 6.90, 1.97, 6.38]],
  [5.55, 7.81, 2.915, 2.350, 5.50, 4.10, 2.9, [0.40, 7.72, 0.95, 7.42, 1.50, 7.02, 2.02, 6.48]],
  [5.90, 8.16, 2.900, 2.410, 5.50, 4.05, 3.0, [0.45, 8.06, 0.90, 7.85, 1.66, 7.09, 2.10, 6.52]],
  [6.20, 8.37, 2.890, 2.470, 5.50, 4.05, 3.1, [0.50, 8.29, 1.10, 7.92, 1.78, 7.08, 2.19, 6.50]],
  [6.45, 8.475, 2.885, 2.515, 5.50, 4.00, 3.2, [0.55, 8.42, 1.25, 7.95, 1.87, 7.08, 2.25, 6.50]],
  [6.84, 8.57, 2.878, 2.580, 5.50, 3.95, 3.4, [0.62, 8.50, 1.40, 7.94, 1.94, 7.10, 2.32, 6.48]],
  [7.26, 8.575, 2.870, 2.625, 5.55, 3.90, 3.6, [0.68, 8.51, 1.48, 7.97, 2.14, 7.15, 2.44, 6.55]],
  [8.60, 8.56, 2.835, 2.680, 6.30, 3.80, 4.2, [0.78, 8.45, 1.52, 8.18, 2.18, 7.66, 2.54, 7.08]],
  [11.0, 8.56, 2.780, 2.680, 6.85, 3.70, 5.0, [0.80, 8.46, 1.54, 8.22, 2.20, 7.85, 2.57, 7.47]],
  [14.0, 8.56, 2.715, 2.680, 6.90, 3.60, 5.0, [0.80, 8.46, 1.54, 8.23, 2.20, 7.87, 2.57, 7.50]],
  [20.0, 8.56, 2.590, 2.680, 6.90, 3.50, 5.0, [0.80, 8.46, 1.54, 8.23, 2.20, 7.87, 2.57, 7.50]],
  [25.0, 8.56, 2.455, 2.680, 6.90, 3.45, 5.0, [0.80, 8.46, 1.54, 8.23, 2.20, 7.87, 2.57, 7.50]],
  [27.15, 8.56, 2.425, 2.680, 6.90, 3.45, 5.0, [0.80, 8.46, 1.54, 8.23, 2.20, 7.87, 2.57, 7.50], 2.68],
  [28.2, 8.55, 2.430, 2.740, 6.60, 3.45, 5.5, [0.80, 8.42, 1.52, 8.12, 2.20, 7.68, 2.60, 7.20], 2.80],
  [29.7, 8.50, 2.525, 2.880, 6.45, 3.45, 6.0, [0.80, 8.36, 1.50, 8.02, 2.20, 7.55, 2.70, 7.00], 3.05],
  [31.0, 8.45, 2.640, 2.960, 6.45, 3.45, 6.0, [0.80, 8.32, 1.50, 7.98, 2.22, 7.52, 2.76, 6.95], 3.22],
  [32.22, 8.40, 2.780, 3.000, 6.45, 3.48, 6.0, [0.80, 8.28, 1.50, 7.95, 2.24, 7.50, 2.80, 6.95], 3.32],
];
export const BODY_END = 32.22;

function controlRow(s, crown, keel, w, hu, hl, el, upper, wl) {
  const row = [s, ...upper, wl, hl];
  for (let i = 1; i < 6; i++) { const f = LOWER_F[i]; row.push(wl * f, hl - (hl - keel) * Math.pow(Math.max(0, 1 - Math.pow(f, el)), 1 / el)); }
  return row;
}
const RINGS = curves([
  ...NOSE.map(([s, t, b, w, hu, hl, eu, el]) => {
    const up = []; for (const f of UPPER_F) up.push(w * f, hu + (t - hu) * Math.pow(Math.max(0, 1 - Math.pow(f, eu)), 1 / eu));
    return controlRow(s, t, b, w, hu, hl, el, up, w);
  }),
  ...BODY.map(([s, t, b, w, hu, hl, el, p, wl]) => controlRow(s, t, b, w, hu, hl, el, [0, t, ...p, w, hu], wl ?? w)),
]);
const keel = curves([...NOSE, ...BODY].map((r) => [r[0], r[2]]));
const crown = curves([...NOSE, ...BODY].map((r) => [r[0], r[1]]));

/**
 * One half ring at station s: spline through the 12 control points with `subs[i]` steps in segment i.
 * Writes [y, h, y, h ...] from crown to keel into out and returns the point count.
 */
const CP = new Float64Array(24), TAN = new Float64Array(24), CH = new Float64Array(12);
export function fuselageRing(s, subs, out) {
  for (let i = 0; i < 24; i++) CP[i] = RINGS(s, i);
  for (let i = 0; i < 11; i++) CH[i] = Math.max(1e-5, Math.hypot(CP[i * 2 + 2] - CP[i * 2], CP[i * 2 + 3] - CP[i * 2 + 1]));
  for (let i = 0; i < 12; i++) for (let c = 0; c < 2; c++) {
    // Non-uniform Catmull-Rom tangents; crown and keel are mirrored so the ring is smooth across the centreline.
    const p = CP[i * 2 + c], prev = i ? CP[i * 2 - 2 + c] : (c ? CP[3] : -CP[2]), next = i < 11 ? CP[i * 2 + 2 + c] : (c ? CP[21] : -CP[20]);
    const a = i ? CH[i - 1] : CH[0], b = i < 11 ? CH[i] : CH[10];
    TAN[i * 2 + c] = ((p - prev) / a * b + (next - p) / b * a) / (a + b);
  }
  let k = 0;
  for (let i = 0; i < 11; i++) {
    const n = subs[i], L = CH[i];
    for (let q = 0; q < n; q++) {
      const u = q / n, u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * L, c = 3 * u2 - 2 * u3, d = (u3 - u2) * L;
      out[k++] = CP[i * 2] * a + TAN[i * 2] * b + CP[i * 2 + 2] * c + TAN[i * 2 + 2] * d;
      out[k++] = CP[i * 2 + 1] * a + TAN[i * 2 + 1] * b + CP[i * 2 + 3] * c + TAN[i * 2 + 3] * d;
    }
  }
  out[k++] = 0; out[k++] = CP[23];
  return k / 2;
}
/** The aft bulkhead leans: its foot is further aft than its top. Shift for a ring point near the end of the body. */
export const aftLean = (s, h) => (s <= 31 ? 0 : (s - 31) / (BODY_END - 31) * (5 - h) * 0.177);

const FINE = [6, 6, 6, 6, 6, 6, 6, 4, 4, 4, 4], ring = new Float64Array(140);
let ringS = -1, ringN = 0;
const need = (s) => { if (s !== ringS) { ringN = fuselageRing(s, FINE, ring); ringS = s; } };
/** Half width of the fuselage skin at station s and height h (side surfaces). */
export function sideY(s, h) {
  need(s);
  for (let i = 0; i < ringN - 1; i++) { const a = ring[i * 2 + 1], b = ring[i * 2 + 3]; if (a >= h && b <= h) return mix(ring[i * 2], ring[i * 2 + 2], a === b ? 0 : (a - h) / (a - b)); }
  return 0;
}
/** Height of the upper skin at station s, y from the centreline. */
export function topH(s, y) {
  need(s); y = Math.abs(y);
  for (let i = 0; i < ringN - 1; i++) { const a = ring[i * 2], b = ring[i * 2 + 2]; if (a <= y && b >= y) return mix(ring[i * 2 + 1], ring[i * 2 + 3], a === b ? 0 : (y - a) / (b - a)); }
  return ring[1];
}
/** Height of the lower skin at station s, y from the centreline. */
export function botH(s, y) {
  need(s); y = Math.abs(y);
  for (let i = ringN - 1; i > 0; i--) { const a = ring[i * 2], b = ring[i * 2 - 2]; if (a <= y && b >= y) return mix(ring[i * 2 + 1], ring[i * 2 - 1], a === b ? 0 : (y - a) / (b - a)); }
  return ring[ringN * 2 - 1];
}

// ------------------------------------------------------------------------------------------------ wing
/** Leading edge: s at span y. 81 degree glove running into a 45 degree wing, rounded tip. */
export const wingLE = curves([
  [1.80, 6.10], [2.10, 6.20], [2.40, 6.45], [2.60, 6.95], [2.70, 7.40], [2.80, 7.92], [2.92, 8.67], [3.04, 9.44], [3.30, 10.96], [3.54, 12.45], [3.80, 14.0], [4.05, 15.5], [4.31, 17.06],
  [4.52, 18.25], [4.73, 19.04], [5.05, 19.80], [5.51, 20.56], [6.12, 21.30], [6.87, 22.09], [7.65, 22.86], [8.41, 23.62], [9.17, 24.38], [9.93, 25.14],
  [10.69, 25.90], [11.30, 26.66], [11.58, 27.43], [11.76, 28.19], [11.88, 28.85], [11.92, 29.0]]);
/** Trailing edge: swept forward 10 degrees. */
export const wingTE = (y) => 32.06 - (y - 3.93) * 0.1782;
export const HINGE_S = 29.34;       // elevon hinge line (Xo 1387)
export const WING_AFT = 29.30;      // where the fixed skins stop, lapping over the round elevon noses
export const WING_TIP = 11.88;
const leH = curves([[1.8, 3.95], [2.4, 3.80], [2.7, 3.70], [2.95, 3.62], [3.3, 3.55], [4.3, 3.47], [5, 3.42], [6, 3.37], [7, 3.41], [8.4, 3.47], [9.9, 3.545], [11.5, 3.64], [11.9, 3.66]]);
const teH = (y) => 3.05 + (y - 3.58) * 0.0571;
const upBump = curves([[2, 1.0], [4.74, 0.84], [5.65, 0.80], [6.57, 0.735], [8.4, 0.565], [10.2, 0.38], [11.45, 0.26], [11.92, 0.22]]);
const loBump = curves([[2, 0.72], [4.74, 0.56], [5.65, 0.47], [6.57, 0.43], [8.4, 0.345], [10.2, 0.24], [11.45, 0.2], [11.92, 0.2]]);
const rootTop = curves([[6.0, 3.85], [7.2, 3.95], [8.98, 4.09], [11.4, 4.22], [14.5, 4.37], [17.5, 4.48], [19.65, 4.54], [21, 4.51], [22.7, 4.33], [24.8, 4.08], [27, 3.80], [29.26, 3.55], [32.1, 3.14]]);
const rootBot = (s) => (s < 28.4 ? keel(s) + 0.03 : mix(keel(28.4) + 0.03, 2.98, Math.pow((s - 28.4) / 3.7, 1.3)));
const nacaN = (c) => { const x = c < 0.4 ? c * 0.75 : 0.3 + (c - 0.4) * 7 / 6; return (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1036 * x * x * x * x) / 0.1; };
const round = (d) => (d >= 1 ? 1 : Math.sqrt(1 - (1 - d) * (1 - d)));

/** Height of the upper (top = true) or lower skin at span y, station s. Glove and wing are one blended surface. */
export function wingH(y, s, top) {
  const le = wingLE(y), te = wingTE(y), c = clamp01((s - le) / (te - le)), a = leH(y), b = teH(y), line = mix(a, b, c);
  const w = smooth(2.75, 5.3, y);
  const outer = top ? line + upBump(y) * nacaN(c) : line - loBump(y) * nacaN(c);
  if (w >= 1) return outer;
  const d = (s - le) * 0.171; // distance in from the 81 degree edge
  const slope = Math.max(0, y - 2.7);
  const inner = top ? a + (rootTop(s) - 0.17 * slope - a) * round(d / 0.85) : a + (rootBot(s) + 0.055 * slope - a) * round(d / 1.25);
  return mix(inner, outer, w);
}

/** Polyline of the leading edge, for "distance from the edge" which drives the RCC panels and black borders. */
export const LE_LINE = (() => { const p = []; for (let i = 0; i <= 60; i++) { const y = mix(2.4, WING_TIP, i / 60); p.push([y, wingLE(y)]); } return p; })();

/** Elevons per side: inboard and outboard, y range at the hinge and at the trailing edge. */
export const ELEVONS = [
  { h0: 3.12, h1: 7.80, t0: 3.62, t1: 7.80 },
  { h0: 7.98, h1: 11.84, t0: 7.98, t1: 11.84 },
];

// ------------------------------------------------------------------------------------------------ fin and rudder
export const finLE = curves([[8.2, 27.24], [8.63, 27.27], [8.89, 27.30], [9.34, 27.46], [9.80, 27.77], [10.2, 28.16], [12, 29.97], [14, 31.98], [15.98, 33.97], [16.28, 34.40], [16.45, 34.80], [16.53, 35.3]]);
export const finHinge = (h) => 32.64 + (h - 10.79) * (3.05 / 4.96);
export const finTE = curves([[10.5, 34.3], [15.6, 36.83], [16.10, 37.06], [16.43, 36.95], [16.53, 36.7]]);
export const finHalf = curves([[8.2, 0.46], [8.9, 0.44], [10.07, 0.40], [10.8, 0.37], [12.36, 0.31], [13.9, 0.255], [15.4, 0.206], [16.0, 0.19], [16.53, 0.17]]);
/** Half thickness fraction from the leading edge (0) to the hinge line (1): blunt nose, then a wedge. */
export const finSection = (x) => 0.34 * round(x / 0.05) + 0.66 * Math.pow(x, 0.85);
export const RUDDER = { a: [32.70, 10.84], b: [34.28, 10.58], c: [35.68, 15.62], d: [36.80, 15.62] }; // hinge low, TE low, hinge top, TE top
export const FIN_LINE = (() => { const p = []; for (let i = 0; i <= 40; i++) { const h = mix(8.2, 16.53, i / 40); p.push([h, finLE(h)]); } for (const s of [35.8, 36.3, 36.7]) p.push([16.53, s]); return p; })();

// ------------------------------------------------------------------------------------------------ OMS pods
/** Cross-section [y, h] of the right pod, inboard foot over the top to the outboard foot: at its blunt front and at full size. */
export const POD_FRONT = [[0.90, 8.30], [0.95, 8.46], [1.10, 8.56], [1.28, 8.62], [1.52, 8.60], [1.78, 8.53], [2.02, 8.42], [2.24, 8.28], [2.42, 8.10], [2.55, 7.88], [2.64, 7.64], [2.68, 7.40], [2.69, 7.16], [2.69, 6.98], [2.60, 6.82]];
export const POD_FULL = [[0.52, 8.25], [0.52, 8.90], [1.00, 9.17], [1.41, 9.40], [1.76, 9.57], [2.14, 9.67], [2.53, 9.60], [2.94, 9.34], [3.36, 8.89], [3.67, 8.42], [3.84, 8.00], [3.85, 7.66], [3.74, 7.32], [3.45, 6.87], [2.98, 6.40]];
export const podGrow = curves([[27.22, 0], [27.40, 0.17], [27.67, 0.37], [28.1, 0.58], [28.8, 0.755], [29.9, 0.92], [31.2, 0.985], [32.36, 1]]);

// ------------------------------------------------------------------------------------------------ engines
/** Main engine bell radius against distance from the gimbal, along its axis. */
export const SSME = {
  exit: 3.92, start: 1.30,
  bell: curves([[1.30, 0.50], [1.55, 0.62], [1.9, 0.755], [2.3, 0.885], [2.7, 0.985], [3.1, 1.065], [3.5, 1.13], [3.92, 1.185]]),
  bands: [1.62, 1.98, 2.34, 2.70, 3.06, 3.42, 3.76],
  mounts: [ // gimbal [y, h, s], thrust axis pitched up and yawed out
    { g: [0, 7.11, 30.70], up: 16, out: 0 },
    { g: [1.346, 4.56, 31.30], up: 10, out: 3.5 },
    { g: [-1.346, 4.56, 31.30], up: 10, out: -3.5 },
  ],
};
export const OMS = {
  bell: curves([[0.10, 0.20], [0.35, 0.33], [0.7, 0.44], [1.1, 0.535], [1.48, 0.585]]), exit: 1.48, start: 0.10,
  g: [2.235, 8.36, 32.50], up: 15.8, out: 3,
};

// ------------------------------------------------------------------------------------------------ small things
/** Window outlines, port side, as (s, y) seen from above, clockwise. The skin supplies the height. */
export const WINDOWS = [
  [[5.27, 0.15], [5.80, 0.20], [5.95, 0.33], [5.90, 0.86], [5.58, 0.95], [5.41, 0.92]],                 // forward
  [[5.52, 1.02], [6.02, 0.93], [6.16, 0.97], [6.39, 1.24], [6.37, 1.36], [6.08, 1.69], [5.86, 1.70]],   // middle
  [[6.14, 1.72], [6.42, 1.29], [6.55, 1.26], [6.90, 1.40], [7.03, 1.58], [6.95, 1.92], [6.46, 1.93], [6.20, 1.86]], // side
];
export const OVERHEAD = [[7.75, 0.10], [8.42, 0.10], [8.42, 0.73], [7.75, 0.73]];
/** Payload bay door hinge covers: station and half length. */
export const HINGES = [[9.30, 0.17], [11.0, 0.17], [12.73, 0.17], [13.9, 0.17], [15.6, 0.17], [17.3, 0.17], [18.55, 0.09], [20.2, 0.09], [21.9, 0.09], [23.0, 0.09], [24.55, 0.09], [26.1, 0.09], [26.9, 0.09]];
export const WELL_MAIN = { s0: 20.4, s1: 24.28, y0: 2.66, y1: 4.28 };
export const WELL_NOSE = { s0: 0.92, s1: 3.80, y0: 0.0, y1: 0.56 };
/** Commander's eye: left seat, mid windshield height. */
export const EYE = { s: 6.30, y: -0.56, h: 7.70 };
/** Drag chute attach point on the aft face of the fin root. */
export const CHUTE_ATTACH = { s: 32.75, h: 9.55 };
