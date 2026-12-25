// Guidance: where the orbiter should be, which way it should be going, and how to get there.
//
//   s      metres before the threshold along the runway axis (= world z); negative past the threshold
//   range  metres to the threshold along the reference ground track (equals s on final, plus the HAC arc before that)
//
// The final approach is closed form: outer glideslope line -> circular preflare -> 1.5 deg inner glideslope -> exponential
// flare, each piece tangent to the next, so the diamond glides through phase changes instead of jumping.
// The HAC is the real shuttle's tightening spiral, R = 14000 ft + k*psi^2.
import { G0, RAD, DEG, KT2MS, FT2M, NM2M } from '../shared/units.js';
import { clamp, lerp, smoothstep, wrapPi, wrap2Pi } from '../shared/math.js';
import { FEEL, VEHICLE, alphaFor, liftCoef, dragCoef, groundLift, groundDrag } from './vehicle.js';
import { isa } from './atmosphere.js';

export const GUID = {
  aimNominal: 7500 * FT2M, aimClose: 6500 * FT2M,  // aim point before the threshold
  igs: 1.5 * RAD, igsBeyond: 1000 * FT2M,          // inner glideslope hits the runway this far past the threshold
  preflareAlt: 2000 * FT2M,
  tdPoint: 2500 * FT2M, tdSink: 0.75,              // m past threshold, m/s
  easOgs: 300 * KT2MS, easTdLight: 195 * KT2MS, easTdHeavy: 205 * KT2MS, heavyKg: 99800,
  rollout: 7 * NM2M,                               // HAC exit before the threshold
  hacR: 14000 * FT2M, hacK: 0.093 * FT2M,          // R = hacR + hacK * psi_deg^2
  // altitude reference beyond the HAC exit: slope eases from the OGS slope to slopeFar over slopeLen metres
  slopeFar: 0.105, slopeLen: 52000,
  lead: 1.0,                                       // s, the diamond shows the path this far ahead to cover pilot + airframe lag
  // past the preflare point somebody may pull late or long: how steeply the diamond may lead back to the path from below and from
  // above (there only as steep as the height left can flare out: height / backFlare = sink), and the height error over which "above" comes in
  back: 6 * RAD, backFlare: 7, backFrom: 20, backFull: 60, // rad, s, m, m
  helpRate: 0.45 * RAD,                            // rad/s, what the Cadet's help can bend the path by: it only follows as steeply down as it can get out of again
  gearAlt: 300 * FT2M,
  trackTauHigh: 9.5, trackTauLow: 4.8, hacTau: 13, // s, how quickly cross-track error is taken out: high on final, near the runway, on the HAC
  trackGainHigh: 0.34, trackGainLow: 0.60, trackGainHac: 0.22, // 1/s, track error -> turn rate
  bankRate: 10 * RAD,                              // rad/s, how fast bankCmd may move
  // Begun far out (this.far): the energy counts as pinned from here down, and after so many s of it the way round the other side is tried. It has to be this much shorter, m.
  // Pinned for longer than lostFor and with more range than lostRatio times the height left, no wing of hers gets there: the best that ever landed had 5.72.
  pinned: -0.95, otherSide: 3, shorter: 3 * NM2M, lostFor: 10, lostRatio: 5.8,
  gammaCmdRate: 5 * RAD, trackCmdRate: 6 * RAD,    // rad/s, and the diamond: quicker than the airframe, slow enough never to jump
};

// Reference speed beyond the HAC exit, as a fraction of 300 KEAS: slows through the transonic drag rise, picks up on the HAC.
const EAS_X = [GUID.rollout, 25000, 37000, 47000, 58000, 72000, 90000, 111000];
const EAS_V = [1.0, 0.945, 0.885, 0.850, 0.860, 0.880, 0.880, 0.840];

const ROLL_IN = 3.0, ROLL_OUT = 2.6;   // s either side of the tangent points over which the turn is fed in and out
const ROLL_LAG = 1.3;                  // s, bank command to bank angle: start that much earlier

/** Which part of the ground track is being flown. Guidance owns these; the sim maps them to PHASE labels. */
export const MODE = Object.freeze({ TAEM: 0, HAC: 1, FINAL: 2 });

/** Ground-track radius of the HAC spiral (m) with psi radians of turn remaining. */
export function hacRadius(psi) { const d = clamp(psi, 0, 7) * DEG; return GUID.hacR + GUID.hacK * d * d; }
/** Arc length (m) still to fly on the spiral. */
export function hacArc(psi) { const d = clamp(psi, 0, 7) * DEG; return (GUID.hacR * d + GUID.hacK * d * d * d / 3) * RAD; }
/** Angle by which the spiral cuts inside the local circle. */
function hacCut(psi) { const d = clamp(psi, 0, 7) * DEG; return Math.atan(2 * GUID.hacK * d * DEG / hacRadius(psi)); }

export class Guidance {
  /**
   * @param o.ogs outer glideslope angle (rad)  @param o.mass kg  @param o.hacDir +1 right-hand, -1 left-hand
   * @param o.atmosphere Atmosphere (steady wind for the energy predictor)  @param o.elevation m
   */
  constructor({ ogs, mass, hacDir, atmosphere, elevation, mode = MODE.FINAL }) {
    this.mode = mode;
    this.ogs = ogs; this.mass = mass; this.weight = mass * G0; this.dir = hacDir; this.atm = atmosphere; this.elevation = elevation;
    this.easTd = mass > GUID.heavyKg ? GUID.easTdHeavy : GUID.easTdLight;
    this.ref = { h: 0, slope: 0 };
    this.air = { rho: 1.225, a: 340, T: 288 };
    this.setAim(GUID.aimNominal);
    // Strong headwind or a heavy, draggy day: use the real close-in aim point if the smart speedbrake would run out of travel.
    this.smart = 0.2;
    this.solveSpeedbrake(this.sPre + 1150, GUID.easOgs);
    if (this.rawSmart < 0.10) { this.setAim(GUID.aimClose); this.solveSpeedbrake(this.sPre + 1150, GUID.easOgs); }
    this.psi = 0;               // HAC turn remaining, unwrapped
    this.biasX = 0;             // NAV_BIAS failure: lateral offset of the whole reference path
    this.biasGain = 1;
    this.sbInt = 0; this.smartSet = 0;
    this.helping = false;       // the path for the autopilot is flown by the Cadet's gentle help instead (the sim says so)
    this.track = 0; this.gammaAp = 0; this.gammaRate = 0; // extra outputs for the autopilot
    this.prevGammaAp = 0; this.fresh = true;
    this.tangentDist = 0;
    this.entryArc = 0;          // arc length at HAC entry (0 = never flew one)
    this.psiEntry = -1;         // largest turn-remaining seen close to the tangent point
    this.far = false;           // the run begins far out: whoever loses too much height up there gets the short way round, once, and an honest word when that is not enough either
    this.pinT = 0; this.turned = false; // s the energy has been pinned; the side has been changed
  }

  setAim(aim) {
    this.aim = aim;
    const g1 = this.ogs, g2 = GUID.igs, t1 = Math.tan(g1), t2 = Math.tan(g2);
    // Corner where the two glideslopes cross, then the circle tangent to both that starts at preflareAlt.
    const sC = (aim * t1 + GUID.igsBeyond * t2) / (t1 - t2), hC = (sC + GUID.igsBeyond) * t2;
    const T = (GUID.preflareAlt - hC) / Math.sin(g1);
    this.R = T / Math.tan((g1 - g2) / 2);
    this.sPre = sC + T * Math.cos(g1); this.hPre = GUID.preflareAlt;
    this.sIgs = sC - T * Math.cos(g2);
    // Final flare: exponential from the IGS slope to tdSink at the touchdown point (see derivation in docs/DESIGN.md 4).
    const kTd = GUID.tdSink / (this.easTd * 1.02), kIg = t2;
    const x = Math.log(kIg / kTd);            // path lengths in units of the e-folding distance
    this.flareL = kIg * (GUID.tdPoint - GUID.igsBeyond) / (kIg * x - (kIg - kTd));
    this.sFlare = -GUID.tdPoint + x * this.flareL;
    this.kTd = kTd; this.kIg = kIg;
    this.h0 = (GUID.rollout - aim) * t1;      // reference height at the HAC exit
  }

  /** Reference height and slope (dh/ds) at distance s before the threshold (final approach) or range (before that). */
  path(s, out) {
    if (s > GUID.rollout) {
      const x = s - GUID.rollout, a = GUID.slopeFar, b = Math.tan(this.ogs), e = Math.exp(-x / GUID.slopeLen);
      out.h = this.h0 + a * x + (b - a) * GUID.slopeLen * (1 - e); out.slope = a + (b - a) * e;
    } else if (s > this.sPre) {
      out.slope = Math.tan(this.ogs); out.h = (s - this.aim) * out.slope;
    } else if (s > this.sIgs) {
      const sg = Math.sin(this.ogs) + (s - this.sPre) / this.R, cg = Math.sqrt(1 - sg * sg);
      out.h = this.hPre + this.R * (Math.cos(this.ogs) - cg); out.slope = sg / cg;
    } else if (s > this.sFlare) {
      out.slope = this.kIg; out.h = (s + GUID.igsBeyond) * this.kIg;
    } else {
      const e = this.kIg * Math.exp((s - this.sFlare) / this.flareL);
      out.slope = Math.max(e, this.kTd); out.h = Math.max(0, (e - this.kTd) * this.flareL);
    }
    return out;
  }

  /** Reference speed (m/s EAS) at a range; what the speed tape bug and the speedbrake aim for. */
  easRef(range) {
    const o = GUID.easOgs;
    if (range > GUID.rollout) {
      const x = EAS_X;
      if (range >= x[x.length - 1]) return EAS_V[x.length - 1] * o;
      let i = 1; while (range > x[i]) i++;
      return o * lerp(EAS_V[i - 1], EAS_V[i], (range - x[i - 1]) / (x[i] - x[i - 1]));
    }
    if (range > this.sPre) return o;
    if (range > this.sIgs) { const k = (this.sPre - range) / (this.sPre - this.sIgs); return o * (1 + 0.12 * k - 0.277 * k * k); }
    const e1 = o * 0.843, k = clamp((this.sIgs - range) / (this.sIgs + GUID.tdPoint), 0, 1.3);
    return Math.max(e1 + (this.easTd - e1) * k, this.easTd * 0.9);
  }

  /** Fly the reference path from s0 in coarse steps with a constant speedbrake; returns the EAS at the touchdown point. */
  predict(s0, eas0, sb) {
    const r = this.ref, W = this.weight, S = VEHICLE.S, ds = 150;
    let s = s0;
    this.path(s, r);
    isa(r.h + this.elevation, this.air);
    let V = eas0 * Math.sqrt(1.225 / this.air.rho);
    while (s > -GUID.tdPoint) {
      const step = Math.min(ds, s + GUID.tdPoint) || ds;
      this.path(s - step / 2, r);
      const h = r.h, g = Math.atan(r.slope), cg = Math.cos(g);
      isa(h + this.elevation, this.air);
      const q = 0.5 * this.air.rho * V * V;
      const curved = s < this.sPre && s > this.sIgs ? V * V / (this.R * G0) : 0;
      const a = alphaFor(cg + curved, W, q, 1, groundLift(h));
      const cl = liftCoef(a, 1, groundLift(h));
      const cd = dragCoef(a, cl, 1, 1, groundDrag(h), sb, h < GUID.gearAlt - 25 ? 1 : 0);
      const hw = this.atm.headwindAt(h), Vg = Math.max(30, V * cg - hw);
      // Air-relative path angle is shallower than the ground path in a headwind: use height rate / airspeed for the g term.
      const dt = step / Vg, sink = r.slope * Vg;
      const dHw = (this.atm.headwindAt(Math.max(0, h - r.slope * step)) - hw);
      V += (G0 * sink / V - q * S * cd / this.mass) * dt + dHw;
      if (V < 40) return 40;
      s -= step;
    }
    return V * Math.sqrt(this.air.rho / 1.225);
  }

  /** "Smart" speedbrake: the constant setting that puts touchdown speed on target. Result clamped, raw value kept. */
  solveSpeedbrake(s, eas) {
    const a = 0.1, b = 0.7, ya = this.predict(s, eas, a), yb = this.predict(s, eas, b);
    let x = a + (ya - this.easTd) * (b - a) / Math.max(0.5, ya - yb);
    const c = clamp(x, 0, 1), yc = this.predict(s, eas, c), slope = (yb - ya) / (b - a);
    x = c - (yc - this.easTd) / Math.min(-1, slope);
    this.rawSmart = x;
    return clamp(x, 0.02, 0.85);
  }

  hacCentre(g) { g.hac.x = this.dir * GUID.hacR; g.hac.z = GUID.rollout; g.hac.dir = this.dir; }

  /** Length of the way in over the circle on that side, m: the tangent point of update(), found from nothing. */
  wayRound(dir, p) {
    const dx = dir * GUID.hacR - p.x, dz = GUID.rollout - p.z, d = Math.sqrt(dx * dx + dz * dz) || 1, bc = Math.atan2(dx, -dz); let psi = 0, run = 0;
    for (let i = 0; i < 12; i++) {
      const R = hacRadius(psi), cut = hacCut(psi), foot = Math.min(R * Math.cos(cut), d * 0.999);
      psi = wrap2Pi(-dir * bc + Math.asin(foot / d) + cut); run = Math.sqrt(d * d - foot * foot) - R * Math.sin(cut);
    }
    return Math.max(0, run) + hacArc(psi) + GUID.rollout;
  }
  /** Far below the profile with the turn still ahead, or going on without end: is there a shorter way, and if not, is there one at all? */
  lifeline(s, dt) {
    const g = s.guid; this.pinT = g.energy <= GUID.pinned ? this.pinT + dt : 0;
    if (this.pinT < GUID.otherSide) return;
    const other = !this.turned && this.mode === MODE.TAEM ? this.wayRound(-this.dir, s.pos) : Infinity;
    if (other < g.rangeToGo - GUID.shorter) { this.turned = this.fresh = true; this.dir = -this.dir; this.psi = 0; this.psiEntry = -1; this.pinT = 0; return; }
    if (this.pinT > GUID.lostFor && Math.min(other, g.rangeToGo) > GUID.lostRatio * s.pos.y) g.lost = true;
  }

  /**
   * One evaluation. Mutates s.guid and advances this.mode (TAEM -> HAC -> FINAL, never back).
   * Also leaves autopilot-only signals on `this` (path without human lead, feed-forward rates).
   */
  update(s, dt) {
    const g = s.guid, p = s.pos, V = s.gs > 40 ? s.gs : 40, h = s.pos.y;
    const Vt = Math.sqrt(V * V + s.vel.y * s.vel.y);
    const bias = this.biasX * this.biasGain;
    let range, chi, chiFf = 0, xt, rad = 1e9;
    const lead = GUID.lead;

    if (this.mode !== MODE.FINAL) {
      this.hacCentre(g);
      const dx = g.hac.x - p.x, dz = g.hac.z - p.z, d = Math.sqrt(dx * dx + dz * dz) || 1;
      if (this.mode === MODE.TAEM) {
        // Fly the line that meets the spiral tangentially. psi and the entry point depend on each other: one fixed-point
        // iteration per step is plenty because the geometry moves slowly.
        const bc = Math.atan2(dx, -dz);
        for (let i = 0; i < (this.fresh ? 12 : 1); i++) {
          const R = hacRadius(this.psi), cut = hacCut(this.psi), foot = Math.min(R * Math.cos(cut), d * 0.999);
          chi = bc - this.dir * Math.asin(foot / d);
          const n = wrap2Pi(-this.dir * chi + cut);
          this.psi = this.fresh ? n : this.psi + wrapPi(n - this.psi);
          this.tangentDist = Math.sqrt(d * d - foot * foot) - R * Math.sin(cut);
        }
        chi = wrapPi(chi);
        range = Math.max(0, this.tangentDist) + hacArc(this.psi) + GUID.rollout;
        xt = 0; g.hac.active = false;
        // Start rolling before the tangent point so that the bank is half way in when the turn begins.
        chiFf = this.dir * V / hacRadius(this.psi) * smoothstep(-ROLL_IN * V, ROLL_IN * V, ROLL_LAG * V - this.tangentDist);
        // On the cone when the tangent point is reached, or when the pilot has clearly begun the turn beside it.
        if (this.tangentDist < 8 * V) { if (this.psiEntry < 0 || this.psi > this.psiEntry) this.psiEntry = this.psi; } else this.psiEntry = -1;
        if (this.tangentDist <= 0 || d < hacRadius(this.psi) + 4 || (this.psiEntry - this.psi > 4 * RAD && this.tangentDist < 8 * V)) {
          this.mode = MODE.HAC; this.entryArc = hacArc(this.psi);
        }
      } else {
        const ang = wrap2Pi(-this.dir * Math.atan2(-this.dir * -dz, -this.dir * -dx));
        this.psi = this.fresh ? ang : this.psi + wrapPi(ang - this.psi);
        const psi = Math.max(0, this.psi);
        rad = hacRadius(psi);
        const err = d - rad;                                   // + = outside the cone
        const ahead = Math.max(0, psi - 0.45 * V / rad);       // look a little ahead round the turn
        chi = this.dir * (-ahead + hacCut(ahead) + clamp(err / (V * GUID.hacTau), -0.7, 0.9));
        chi = wrapPi(chi);
        const arc = hacArc(psi);
        range = arc + GUID.rollout + Math.max(0, Math.abs(err) - 200) * 0.7;
        chiFf = this.dir * V / rad * smoothstep(-ROLL_IN * V, ROLL_IN * V, this.entryArc - arc + ROLL_LAG * V) * smoothstep(-ROLL_OUT * V, ROLL_OUT * V, arc - ROLL_LAG * V);
        xt = -this.dir * err;                                  // right of track is inside for a right-hand turn
        g.hac.active = true;
        if (this.psi <= 0.004 || (range < GUID.rollout * 0.8 && Math.abs(p.x) < 400)) this.mode = MODE.FINAL;
      }
      g.hac.r = hacRadius(Math.max(0, this.psi)); g.hac.turnRemaining = Math.max(0, this.psi);
    } else {
      const x = p.x - bias, z = p.z;
      range = z;
      xt = x;
      // Centreline: close the offset with a time constant that tightens toward the runway.
      const tau = lerp(GUID.trackTauLow, GUID.trackTauHigh, smoothstep(150, 2500, h));
      const lim = lerp(9 * RAD, 38 * RAD, smoothstep(250, 1500, h));
      chi = -Math.atan(clamp(x / (V * tau), -4, 4));
      chi = clamp(chi, -lim, lim);
      // Finish rolling out of the HAC.
      if (this.entryArc > 0 && z > GUID.rollout - ROLL_OUT * V && Math.abs(x) < 400) chiFf = this.dir * V / GUID.hacR * smoothstep(-ROLL_OUT * V, ROLL_OUT * V, z - GUID.rollout - ROLL_LAG * V);
      g.hac.active = false; g.hac.turnRemaining = 0;
      if (g.hac.r === 0) { this.hacCentre(g); g.hac.r = GUID.hacR; }
    }

    // --- vertical
    const r = this.ref;
    this.path(range, r);
    const hRef = r.h, slopeHere = r.slope;
    const hErr = h - hRef;
    this.path(range - V * lead, r);
    const slopeLead = r.slope;
    this.path(range - V * 0.25, r);
    const slopeAp = r.slope;
    const tauH = range > GUID.rollout ? 11 : lerp(3.4, 6.5, smoothstep(40, 900, h));
    const limH = range > GUID.rollout ? 7 * RAD : lerp(1.1 * RAD, 7 * RAD, smoothstep(40, 1100, h));
    // Near the ground limH alone never gets a late puller back up to the path, nor a long one down before the speed is gone.
    const final = range < this.sPre, ha = s.radAlt > 0 ? s.radAlt : 0;
    const limUp = final && hErr < 0 ? Math.max(limH, GUID.back) : limH;
    const limDn = final && hErr > GUID.backFrom ? Math.max(limH, Math.min(GUID.back, ha / GUID.backFlare / Vt) * smoothstep(GUID.backFrom, GUID.backFull, hErr)) : limH;
    const corr = clamp(-hErr / (Vt * tauH), -limDn, limUp);
    g.gammaRef = -Math.atan(slopeHere);
    let gc = -Math.atan(slopeLead) + corr, ga = -Math.atan(slopeAp) + corr;
    if (this.helping && corr < -limH) ga = Math.max(ga, Math.min(-Math.atan(slopeAp) - limH, -Math.sqrt(2 * GUID.helpRate * ha / Vt)));
    // Height above the runway matters more than the paper path: never ask for a sink rate that the remaining height cannot
    // flare out (only bites below ~250 m), and always ask for a little descent so nobody is led into floating forever.
    if (final) {
      const most = (GUID.tdSink + ha / 4.6) / Vt, least = Math.min(0.012, (GUID.tdSink * 0.8 + ha / 26) / Vt);
      gc = clamp(gc, -most, -least); ga = clamp(ga, -most, -least);
    }
    // Do not chase the path into a stall or a zoom.
    const slow = smoothstep(105, 90, s.eas) * smoothstep(60, 300, h);
    if (slow > 0) { gc = lerp(gc, Math.min(gc, -11 * RAD), slow); ga = lerp(ga, Math.min(ga, -11 * RAD), slow); }
    gc = clamp(gc, -33 * RAD, 1 * RAD); ga = clamp(ga, -33 * RAD, 1 * RAD);

    // Smooth out what little is left (limits engaging, phase swaps); 0.25 s is invisible but removes every corner.
    if (this.fresh) { g.gammaCmd = gc; g.trackCmd = chi; this.gammaAp = ga; this.prevGammaAp = ga; }
    else {
      const k = Math.min(1, dt / 0.25), kc = Math.min(1, dt / (this.mode !== MODE.FINAL || h > 1500 ? 0.6 : 0.25));
      const gm = GUID.gammaCmdRate * dt, tm = GUID.trackCmdRate * dt;
      g.gammaCmd += clamp((gc - g.gammaCmd) * k, -gm, gm);
      this.gammaAp += (ga - this.gammaAp) * Math.min(1, dt / 0.1);
      g.trackCmd = wrapPi(g.trackCmd + clamp(wrapPi(chi - g.trackCmd) * kc, -tm, tm));
    }
    const gr = (this.gammaAp - this.prevGammaAp) / dt;
    this.prevGammaAp = this.gammaAp;
    this.gammaRate += (clamp(gr, -0.08, 0.08) - this.gammaRate) * Math.min(1, dt / 0.35);

    // --- bank to follow trackCmd
    // Gentle enough that a person can follow bankCmd: about 5 deg of bank per degree of track error, more only near the ground.
    const kChi = this.mode !== MODE.FINAL ? GUID.trackGainHac : lerp(GUID.trackGainLow, GUID.trackGainHigh, smoothstep(300, 1500, h));
    const chiDotCmd = kChi * wrapPi(g.trackCmd - s.track) + chiFf;
    const lim = s.mach > 1.0 ? 32 * RAD
      : this.mode !== MODE.FINAL ? 58 * RAD
      : h > 2286 ? 45 * RAD : lerp(5 * RAD, 24 * RAD, smoothstep(8, 420, h));
    const bank = Math.atan(V * chiDotCmd / (G0 * Math.max(0.5, Math.cos(s.gamma))));
    // Rate-limited so that rolling into the HAC is a manoeuvre, not a snatch.
    const bk = clamp(bank, -lim, lim), rate = GUID.bankRate * dt;
    g.bankCmd = this.fresh ? bk : clamp(bk, g.bankCmd - rate, g.bankCmd + rate);

    g.rangeToGo = range; g.toTurn = this.mode === MODE.TAEM ? Math.max(0, this.tangentDist) : 0; g.hRef = hRef; g.hErr = hErr; g.xtrack = xt;
    g.easRef = this.easRef(range);

    // --- energy: height plus speed error, scaled by what can still be corrected from here
    const eRef = this.easRef(range), sq = 1.225 / Math.max(0.02, s.rho);
    const e = hErr + (s.eas * s.eas - eRef * eRef) * sq / (2 * G0);
    const lowBand = 120 + 0.36 * hRef, highBand = 170 + 0.42 * hRef;
    g.energy = clamp(e < 0 ? e / lowBand : e / highBand, -1, 1);
    g.sTurn = this.mode === MODE.TAEM && g.energy > 0.55 && range > 48000 && this.psi < 200 * RAD ? -this.dir : 0;

    // --- flare cue
    const toGo = (range - this.sPre) / V;
    g.flareCue = clamp(1 - toGo / 5, 0, 1);

    this.autoSpeedbrake(s, dt, range, e);
    this.fresh = false;
    if (this.far && this.mode !== MODE.FINAL && !g.lost) this.lifeline(s, dt);
  }

  autoSpeedbrake(s, dt, range, eErr) {
    const g = s.guid, h = s.pos.y;
    let sb;
    if (s.wowMain) sb = 1;
    else if (range > GUID.rollout + 2500 || s.mach > 0.95) {
      // Energy control; also mind the airspeed so a slow, high orbiter is not braked into a stall.
      const kE = 0.00042;
      this.sbInt = clamp(this.sbInt + eErr * dt * 0.0000035, -0.35, 0.35);
      sb = 0.39 + eErr * kE + this.sbInt + (s.eas - g.easRef) * 0.006;
    } else if (h > 914 && !this.smartSet) {
      const dv = s.eas - g.easRef;
      this.sbInt = clamp(this.sbInt + dv * dt * 0.006, -0.3, 0.45);
      sb = 0.42 + this.sbInt + dv * 0.045 + clamp(eErr, -800, 800) * 0.00025;
    } else {
      // 3,000 ft: one computed setting. 500 ft: one adjustment.
      if (this.smartSet === 0) { this.smart = this.solveSpeedbrake(Math.max(range, this.sIgs), s.eas); this.smartSet = 1; }
      else if (this.smartSet === 1 && h < 152) {
        this.smart = Math.min(0.6, this.solveSpeedbrake(clamp(range, 0, this.sPre), s.eas)); this.smartSet = 2;
      }
      sb = this.smart;
    }
    g.sbAuto = clamp(sb, 0, 1);
  }
}

/** Autopilot: turns the guidance commands into stick deflections. It only ever touches the same stick the player has. */
export class Autopilot {
  constructor() { this.pitchRate = 0; this.rollRate = 0; }

  /** Desired pitch and roll rates (rad/s) in flight. Dynamic inversion: path error -> load factor -> alpha -> pitch attitude. */
  solve(s, guid, veh) {
    const V = s.tas > 50 ? s.tas : 50, h = s.radAlt, g = s.guid;
    const low = smoothstep(25, 4, h);
    const kG = lerp(0.95, 1.25, low);
    const cphi = Math.max(0.4, Math.cos(s.roll));
    const gDot = clamp(kG * (guid.gammaAp - s.gamma) + guid.gammaRate * (h > 3 ? 1 : 0), -0.09, 0.075);
    const nz = clamp((V * gDot / G0 + Math.cos(s.gamma)) / cphi, 0.1, 2.35);
    const a = Math.min(alphaFor(nz, veh.weight, s.qbar, veh.mL, groundLift(h)), veh.alphaLim);
    const thetaDes = clamp(s.gamma + a * cphi, -50 * RAD, 13.2 * RAD);
    this.pitchRate = clamp(2.1 * (thetaDes - s.pitch), -FEEL.pitchDown, FEEL.pitchUp);
    this.rollRate = clamp(1.25 * (g.bankCmd - s.roll), -FEEL.roll, FEEL.roll);
  }

  /** Convert a wanted rate to stick, undoing the stick shaping: rate = max*(l*s + (1-l)*s^3). */
  static stickFor(frac) {
    const l = FEEL.linear; let x = clamp(frac, -1, 1);
    const y = x; x = Math.cbrt(y);
    for (let i = 0; i < 3; i++) x -= (l * x + (1 - l) * x * x * x - y) / (l + 3 * (1 - l) * x * x);
    return clamp(x, -1, 1);
  }
}
