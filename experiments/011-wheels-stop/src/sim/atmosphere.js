// Air: International Standard Atmosphere plus a wind field (steady shear profile, Dryden-like turbulence, gust front).
// Everything here is deterministic: the turbulence draws a FIXED number of random numbers per step, whatever the
// aircraft does, so two runs with the same seed meet the same air even if they are flown differently.
import { KT2MS, RAD } from '../shared/units.js';
import { clamp, smoothstep } from '../shared/math.js';

const AIR = {
  shearExponent: 0.13,     // power law U = U10 * (h/10)^n; mission.wind.shear scales n
  shearTopM: 600,          // power law ends here (gradient height)
  aloftGrowth: 1.3,        // extra factor gained between shearTopM and 11 km
  sigmaVert: 3.0,          // m/s rms vertical gust at turbulence = 1
  sigmaHoriz: 2.8,         // m/s rms horizontal gust at turbulence = 1
  sigmaRoll: 13 * RAD,     // rad/s2 rms roll upset at turbulence = 1
  gustTau: 4.5,            // s, time scale of the surface "gusting to" component
  frontRise: 2.6,          // s, how long a gust front takes to pass
};

/** ISA density, speed of sound and temperature. hMsl in metres above sea level. Fills and returns `out`. */
export function isa(hMsl, out) {
  const h = hMsl < -500 ? -500 : hMsl > 60000 ? 60000 : hMsl;
  if (h < 11000) {
    const T = 288.15 - 0.0065 * h;
    out.T = T; out.rho = 1.225 * Math.pow(T / 288.15, 4.25588);
  } else if (h < 20000) {
    out.T = 216.65; out.rho = 0.363918 * Math.exp((11000 - h) / 6341.62);
  } else {
    const T = 216.65 + 0.001 * (h - 20000);
    out.T = T; out.rho = 0.0880349 * Math.pow(T / 216.65, -35.1632);
  }
  out.a = 20.0468 * Math.sqrt(out.T);
  return out;
}

export class Atmosphere {
  /** @param wind mission.wind {kt, fromDeg (true bearing it blows FROM), shear (1 = normal), gust (kt above the mean)} */
  constructor({ wind, turbulence = 0, elevation = 0, runwayHeading = 0, rng }) {
    this.elevation = elevation;
    this.rng = rng;
    const w = wind || {};
    const u10 = clamp(num(w.kt, 0), 0, 60) * KT2MS;
    // Direction the wind comes from, clockwise from the direction of landing (0 = pure headwind, +90 = from the right).
    const rel = num(w.fromDeg, 0) * RAD - runwayHeading;
    this.dirX = -Math.sin(rel);
    this.dirZ = Math.cos(rel);
    this.u10 = u10;
    this.exponent = AIR.shearExponent * clamp(num(w.shear, 1), 0, 3);
    this.uTop = u10 * Math.pow(AIR.shearTopM / 10, this.exponent);
    this.gustAmp = clamp(num(w.gust, 0), 0, 40) * KT2MS;
    this.turb = clamp(num(turbulence, 0), 0, 1.5);
    // filter states
    this.gu = 0; this.gv = 0; this.gw = 0; this.gg = 0; this.gp = 0;
    this.rollGust = 0;      // rad/s2, disturbance the vehicle adds to its roll acceleration
    // gust front (failure GUST_FRONT): an extra steady wind that arrives over frontRise seconds
    this.frontX = 0; this.frontZ = 0; this.frontT = -1;
    this.air = { rho: 1.225, a: 340.3, T: 288.15 };
  }

  /** Steady wind speed (m/s) at height h above the runway. */
  speedAt(h) {
    if (h <= 1.5) return this.u10 * 0.78;
    if (h < AIR.shearTopM) return this.u10 * Math.pow(h / 10, this.exponent);
    return this.uTop * (1 + AIR.aloftGrowth * Math.min(1, (h - AIR.shearTopM) / 10400));
  }

  /** Steady wind component along the landing direction at height h; positive = headwind. Used by the energy predictor. */
  headwindAt(h) { return this.speedAt(h) * this.dirZ + (this.frontT >= 0 ? this.frontZ : 0); }

  triggerFront(dx, dz) { if (this.frontT < 0) { this.frontX = dx; this.frontZ = dz; this.frontT = 0; } }

  /** Advance turbulence and write the local wind velocity into `out`. */
  step(dt, h, tas, out) {
    const r = this.rng;
    const n1 = r.gauss(), n2 = r.gauss(), n3 = r.gauss(), n4 = r.gauss(), n5 = r.gauss();
    const V = tas > 40 ? tas : 40;
    // Low-altitude Dryden scale lengths: eddies shrink toward the ground, and vertical gusts die at the surface.
    const hh = h < 5 ? 5 : h > 600 ? 600 : h;
    const Lw = hh < 20 ? 20 : hh, Lu = 120 + 0.8 * hh;
    const sH = this.turb * AIR.sigmaHoriz, sV = this.turb * AIR.sigmaVert * smoothstep(-6, 45, h);
    // Turbulence is mostly a boundary-layer thing; keep a light chop aloft.
    const aloft = h > 2500 ? Math.max(0.45, 1 - (h - 2500) / 9000) : 1;
    const au = Math.exp(-dt * V / Lu), aw = Math.exp(-dt * V / Lw);
    const bu = Math.sqrt(1 - au * au), bw = Math.sqrt(1 - aw * aw);
    this.gu = this.gu * au + sH * aloft * bu * n1;
    this.gv = this.gv * au + sH * aloft * bu * n2;
    this.gw = this.gw * aw + sV * aloft * bw * n3;
    this.gp = this.gp * aw + this.turb * AIR.sigmaRoll * aloft * bw * n4;
    this.rollGust = this.gp;
    const ag = Math.exp(-dt / AIR.gustTau);
    this.gg = this.gg * ag + Math.sqrt(1 - ag * ag) * n5;
    // "Gusting to": one-sided surges of the mean wind, fading out above ~900 m.
    const surge = this.gustAmp * 0.5 * clamp(this.gg, -1, 2) * (h < 900 ? 1 : Math.max(0, 1 - (h - 900) / 900));
    let u = this.speedAt(h) + surge;
    if (this.u10 + this.gustAmp > 0 && u < 0) u = 0;
    out.x = this.dirX * u + this.gu;
    out.z = this.dirZ * u + this.gv;
    out.y = this.gw;
    if (this.frontT >= 0) {
      this.frontT += dt;
      const k = smoothstep(0, AIR.frontRise, this.frontT);
      out.x += this.frontX * k; out.z += this.frontZ * k;
    }
  }
}

function num(v, d) { return typeof v === 'number' && Number.isFinite(v) ? v : d; }
