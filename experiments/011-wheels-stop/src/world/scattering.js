// Physically based sky, computed once per mission on the CPU (pure: no three, no DOM, runs in node in ~50 ms).
// The result is a small 3D table  radiance(azimuth from sun, angle above the horizon, camera altitude)  which both the sky
// shader and the aerial perspective sample. Because distant ground fades to the very texel the sky draws behind it, there is no
// seam at the horizon at any altitude, and dusk, the Belt of Venus and the black sky at 80,000 ft come out of the physics.
//
// Model: Rayleigh + Mie + ozone on a sphere, single scattering marched along the view ray plus the
// isotropic multiple-scattering approximation of Hillaire (EGSR 2020). Units: metres, solar irradiance = 1.

/** Table size. atmosphere.js bakes these numbers into its GLSL, so change them only here. */
export const LUT_W = 32, LUT_H = 48, LUT_D = 8;
/** Table altitude axis: slice k sits at (k/(D-1))^2 * LUT_TOP metres. */
export const LUT_TOP = 28000;
/** Planet radius. Slightly small on purpose: the horizon dip and its curvature read a little stronger than life. */
export const PLANET_R = 5200e3;
const ATMO_H = 80e3;
const RT = PLANET_R + ATMO_H;
const RAY = [5.802e-6, 13.558e-6, 33.1e-6];
const OZO = [0.65e-6, 1.881e-6, 0.085e-6];

/** Angle by which the geometric horizon sits below eye level. The shader uses the same formula. */
const sinDip = (h) => Math.sqrt(Math.max(0, 2 * h / PLANET_R));

// ---- transmittance to space, tabulated in Bruneton's horizon-aware parametrisation
const TW = 64, TH = 24;
const HH = Math.sqrt(RT * RT - PLANET_R * PLANET_R);

function buildTransmittance(p) {
  const tab = new Float32Array(TW * TH * 3), N = 28;
  for (let j = 0; j < TH; j++) {
    const rho = HH * j / (TH - 1), r = Math.sqrt(rho * rho + PLANET_R * PLANET_R);
    const dMin = RT - r, dMax = rho + HH;
    for (let i = 0; i < TW; i++) {
      const d = dMin + (dMax - dMin) * i / (TW - 1);
      const mu = d < 1 ? 1 : Math.min(1, Math.max(-1, (HH * HH - rho * rho - d * d) / (2 * r * d)));
      let tr = 0, tm = 0, to = 0, prev = 0;
      for (let k = 0; k < N; k++) {
        const e = (k + 1) / N, x = d * e * e, t = 0.5 * (x + prev), dt = x - prev; prev = x;
        const h = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * mu * t) - PLANET_R);
        tr += Math.exp(-h / p.hRay) * dt; tm += Math.exp(-h / p.hMie) * dt; to += Math.max(0, 1 - Math.abs(h - 25e3) / 15e3) * dt;
      }
      const o = (j * TW + i) * 3;
      for (let c = 0; c < 3; c++) tab[o + c] = Math.exp(-(RAY[c] * tr + p.mieExt[c] * tm + p.ozone * OZO[c] * to));
    }
  }
  return tab;
}

/** Sun transmittance from radius r along cosine mu into out[3], including the planet's (softened) shadow. */
function sunTransmittance(tab, r, mu, out) {
  const rho = Math.sqrt(Math.max(0, r * r - PLANET_R * PLANET_R));
  const muH = -rho / r; // cosine of the horizon
  // The solar disc sets gradually; widened a touch so twilight layers have no ring.
  const s = (mu - muH + 0.006) / 0.012;
  if (s <= 0) { out[0] = out[1] = out[2] = 0; return; }
  const shadow = s >= 1 ? 1 : s * s * (3 - 2 * s);
  const m = Math.max(mu, muH + 1e-4);
  const d = Math.max(0, -r * m + Math.sqrt(Math.max(0, r * r * (m * m - 1) + RT * RT)));
  const dMin = RT - r, dMax = rho + HH;
  const x = Math.min(TW - 1.001, Math.max(0, (d - dMin) / (dMax - dMin) * (TW - 1)));
  const y = Math.min(TH - 1.001, rho / HH * (TH - 1));
  const i = x | 0, j = y | 0, fx = x - i, fy = y - j, a = (j * TW + i) * 3, b = a + TW * 3;
  const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
  for (let c = 0; c < 3; c++) out[c] = shadow * (tab[a + c] * w00 + tab[a + 3 + c] * w10 + tab[b + c] * w01 + tab[b + 3 + c] * w11);
}

// ---- multiple scattering: isotropic source strength by altitude and sun height
// Columns by the cosine of the sun's zenith angle: twelve thousandths apart where the light goes out (-0.3 .. 0.06), wide elsewhere. Evenly bent columns
// were five to that whole stretch, and every one of them stood as a vertical edge in a dawn sky.
const MS_LOW = 3, MS_FINE = 30, MS_HIGH = 11, MS_A = -0.3, MS_B = 0.06, MW = MS_LOW + MS_FINE + MS_HIGH + 1, MH = 12;
export const msMu = (i) => (i <= MS_LOW ? -1 + (MS_A + 1) * i / MS_LOW : i <= MS_LOW + MS_FINE ? MS_A + (MS_B - MS_A) * (i - MS_LOW) / MS_FINE : MS_B + (1 - MS_B) * ((i - MS_LOW - MS_FINE) / MS_HIGH) ** 2);
/** Inverse of msMu: the (fractional) column of a cosine. */
export const msColumn = (mu) => (mu < MS_A ? (mu + 1) * (MS_LOW / (MS_A + 1)) : mu < MS_B ? MS_LOW + (mu - MS_A) * (MS_FINE / (MS_B - MS_A)) : MS_LOW + MS_FINE + Math.sqrt((mu - MS_B) / (1 - MS_B)) * MS_HIGH);
function* buildMultiScatter(p, tab) {
  const out = new Float32Array(MW * MH * 3), T = [0, 0, 0], N = 14, DIRS = 24;
  const L = [0, 0, 0], F = [0, 0, 0], thr = [0, 0, 0];
  for (let j = 0; j < MH; j++) {
    if (j && j % 3 === 0) yield;
    const r = PLANET_R + 5 + (ATMO_H - 10) * (j / (MH - 1)) ** 2;
    for (let i = 0; i < MW; i++) {
      const muS = msMu(i), sinS = Math.sqrt(1 - muS * muS);
      L[0] = L[1] = L[2] = F[0] = F[1] = F[2] = 0;
      for (let q = 0; q < DIRS; q++) {
        const cy = 1 - 2 * (q + 0.5) / DIRS, sy = Math.sqrt(1 - cy * cy), ph = q * 2.399963;
        const dx = sy * Math.cos(ph); // sun lies in the x-y plane
        const disc = r * r * (cy * cy - 1);
        const g2 = disc + PLANET_R * PLANET_R;
        const hit = cy < 0 && g2 >= 0;
        const len = hit ? -r * cy - Math.sqrt(g2) : -r * cy + Math.sqrt(disc + RT * RT);
        thr[0] = thr[1] = thr[2] = 1;
        let prev = 0;
        for (let k = 0; k < N; k++) {
          const e = (k + 1) / N, x = len * e * e, t = 0.5 * (x + prev), dt = x - prev; prev = x;
          const px = dx * t, py = r + cy * t, rr = Math.sqrt(px * px + py * py + (sy * sy - dx * dx) * t * t), h = Math.max(0, rr - PLANET_R);
          const dR = Math.exp(-h / p.hRay), dM = Math.exp(-h / p.hMie), dO = Math.max(0, 1 - Math.abs(h - 25e3) / 15e3) * p.ozone;
          sunTransmittance(tab, rr, (px * sinS + py * muS) / rr, T);
          for (let c = 0; c < 3; c++) {
            const sc = RAY[c] * dR + p.mieSca[c] * dM, ex = RAY[c] * dR + p.mieExt[c] * dM + OZO[c] * dO;
            const tr = Math.exp(-ex * dt), w = thr[c] * (ex > 1e-12 ? (1 - tr) / ex : dt) * sc;
            L[c] += w * T[c] / (4 * Math.PI); F[c] += w; thr[c] *= tr;
          }
        }
        if (hit) { // one bounce off the ground lights the haze from below: strong over gypsum
          const px = dx * len, py = r + cy * len, rr = Math.sqrt(px * px + py * py + (sy * sy - dx * dx) * len * len), m = (px * sinS + py * muS) / rr;
          if (m > 0) { sunTransmittance(tab, rr + 1, m, T); for (let c = 0; c < 3; c++) L[c] += thr[c] * T[c] * m * p.albedo[c] / Math.PI; }
        }
      }
      const o = (j * MW + i) * 3;
      for (let c = 0; c < 3; c++) out[o + c] = (L[c] / DIRS) / (1 - Math.min(0.92, F[c] / DIRS)); // geometric series over orders
    }
  }
  return out;
}

const HG = (g, mu) => { const k = 1 + g * g - 2 * g * mu; return (1 - g * g) / (4 * Math.PI * k * Math.sqrt(k)); };

/**
 * The sky table's columns: sin(half the azimuth from the sun) of column i. Evenly spaced away from the sun, but bent so that it starts out level there:
 * straight interpolation in evenly spaced columns drew a crease up the dawn sky exactly above the sun. atmosphere.js has the inverse.
 */
export const LUT_SOFT = 1.5, LUT_REACH = Math.hypot(LUT_W - 1, LUT_SOFT) - LUT_SOFT;
export const lutAzimuth = (i) => { const t = i * LUT_REACH / (LUT_W - 1) + LUT_SOFT; return Math.sqrt(Math.max(0, t * t - LUT_SOFT * LUT_SOFT)) / (LUT_W - 1); };

/**
 * p: { sunElev (rad), hRay, hMie, mieExt[3], mieSca[3] (1/m at sea level), g, ozone, albedo[3] }
 * In some fifteen slices. Returns { data: Float32Array(W*H*D*3), sun(h, out): solar transmittance at altitude h, ambient: [3] sky irradiance on level ground }.
 */
export function* skySteps(p) {
  const tab = buildTransmittance(p); yield;
  const ms = yield* buildMultiScatter(p, tab);
  const data = new Float32Array(LUT_W * LUT_H * LUT_D * 3), N = 26;
  const sinE = Math.sin(p.sunElev), cosE = Math.cos(p.sunElev);
  const T = [0, 0, 0], L = [0, 0, 0], thr = [0, 0, 0], ambient = [0, 0, 0];
  let ambW = 0;
  for (let d = 0; d < LUT_D; d++) {
    yield;
    const h0 = Math.max(3, LUT_TOP * (d / (LUT_D - 1)) ** 2), r0 = PLANET_R + h0, dip = Math.asin(sinDip(h0));
    for (let j = 0; j < LUT_H; j++) {
      const v = j / (LUT_H - 1), el = Math.asin(v * v) - dip;
      const cy = Math.sin(el), sy = Math.cos(el);
      const len = -r0 * cy + Math.sqrt(r0 * r0 * (cy * cy - 1) + RT * RT);
      for (let i = 0; i < LUT_W; i++) {
        const u = lutAzimuth(i), ca = 1 - 2 * u * u, sa = Math.sqrt(Math.max(0, 1 - ca * ca)); // u = sin(half azimuth from the sun)
        const mu = sy * ca * cosE + cy * sinE;
        const pR = 3 / (16 * Math.PI) * (1 + mu * mu);
        const pM = 0.82 * HG(p.g, mu) + 0.18 * HG(-0.25, mu);
        L[0] = L[1] = L[2] = 0; thr[0] = thr[1] = thr[2] = 1;
        let prev = 0;
        for (let k = 0; k < N; k++) {
          const e = (k + 1) / N, x = len * e * e, t = 0.5 * (x + prev), dt = x - prev; prev = x;
          const px = sy * ca * t, pz = sy * sa * t, py = r0 + cy * t;
          const rr = Math.sqrt(px * px + py * py + pz * pz), h = Math.max(0, rr - PLANET_R);
          const dR = Math.exp(-h / p.hRay), dM = Math.exp(-h / p.hMie), dO = Math.max(0, 1 - Math.abs(h - 25e3) / 15e3) * p.ozone;
          const muS = (px * cosE + py * sinE) / rr;
          sunTransmittance(tab, Math.max(rr, PLANET_R + 1), muS, T);
          const mx = Math.min(MW - 1.001, Math.max(0, msColumn(muS))), my = Math.min(MH - 1.001, Math.sqrt(h / ATMO_H) * (MH - 1));
          const mi = mx | 0, mj = my | 0, fx = mx - mi, fy = my - mj, ma = (mj * MW + mi) * 3, mb = ma + MW * 3;
          for (let c = 0; c < 3; c++) {
            const sR = RAY[c] * dR, sM = p.mieSca[c] * dM, ex = sR + p.mieExt[c] * dM + OZO[c] * dO;
            const M = (ms[ma + c] * (1 - fx) + ms[ma + 3 + c] * fx) * (1 - fy) + (ms[mb + c] * (1 - fx) + ms[mb + 3 + c] * fx) * fy;
            const src = T[c] * (sR * pR + sM * pM) + M * (sR + sM);
            const tr = Math.exp(-ex * dt);
            L[c] += thr[c] * src * (ex > 1e-12 ? (1 - tr) / ex : dt); thr[c] *= tr;
          }
        }
        const o = ((d * LUT_H + j) * LUT_W + i) * 3;
        data[o] = L[0]; data[o + 1] = L[1]; data[o + 2] = L[2];
        if (d === 0) { // cosine-weighted hemisphere integral; dΩ = d(sin el) dφ with sin el = v², φ = 2 asin u
          const w = v * v * v / Math.sqrt(Math.max(0.02, 1 - u * u)) * (lutAzimuth(Math.min(i + 0.5, LUT_W - 1)) - lutAzimuth(Math.max(i - 0.5, 0)));
          ambient[0] += L[0] * w; ambient[1] += L[1] * w; ambient[2] += L[2] * w; ambW += w;
        }
      }
    }
  }
  for (let c = 0; c < 3; c++) ambient[c] *= Math.PI / ambW;
  const sun = (h, out) => { const r = PLANET_R + Math.max(2, h); sunTransmittance(tab, r, sinE, out); return out; };
  return { data, sun, ambient };
}
