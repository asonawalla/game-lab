// Wheels, struts, tyres, brakes and drag chute: everything that happens once the ground pushes back.
//
// Three spring-damper legs carry the vehicle; lift keeps acting, so a fast or firm arrival skips or balloons by itself.
// Sideways and yaw behaviour is a "kinematic with slip" tyre model: robust down to walking pace, no stiff equations.
//
// s.pos is a point fixed to the body midway between the main wheels at their UNCOMPRESSED contact plane, so with the
// struts loaded s.pos.y is slightly negative: pos.y - ground = -strut * STROKE.
import { G0, KT2MS } from '../shared/units.js';
import { clamp, smoothstep } from '../shared/math.js';
import { CHUTE } from '../shared/state.js';
import { SURFACE } from '../world/ground.js';
import { VEHICLE } from './vehicle.js';

export const GROUND = {
  strokeMain: 0.42, strokeNose: 0.38,   // m of travel shown as strut 0..1
  kMain: 2.05e6,                        // N/m per side (static sag about 0.22 m)
  cMain: 2.6e5,                         // N s/m per side
  reboundSoft: 1.9, reboundFirm: 0.0,   // rebound damping relative to compression: a gentle arrival is absorbed ...
  skipFrom: 0.12, skipFull: 0.24,       // ... but past this much travel (m) the strut gives energy back and she skips
  kNose: 0.95e6, cNose: 1.5e5,
  tyreTau: 0.24,                        // s, sideways slip dies this quickly while grip lasts
  gripSide: 0.52,                       // g
  align: 6.0,                           // 1/s2, tyres swing the nose toward the direction of travel
  weather: 1.2,                         // 1/s2 at 300 KEAS per rad of sideslip: with the nose wheel down the tail still turns her into the wind. Ten knots across need feet
  steerFree: 0.45, noseTime: 1.0,       // share of the steering before the nose wheel is down, s until it has all of it
  steerG: 0.24,                         // g, lateral acceleration at full steering
  steerTau: 0.32,
  brakeG: 0.34,                         // g at full pedal with full weight on the wheels
  brakeCool: 135 * KT2MS, brakeHot: 185 * KT2MS, // no pedal hurts a tyre below the first, every hard one does above the second
  brakeFree: 0.40, brakeHeat: 1.2,      // pedal that never hurts; 1/s per pedal above it up there: about three seconds of standing on them after touchdown cost a tyre
  asymYaw: 0.055,                       // rad/s2 per (m/s2) of left/right brake difference
  chuteCdA: 56, chuteReef: 0.40,        // m2
  chuteArm: 9.0,                        // m, effective lever for the chute's yaw pull
  chuteMax: 230 * KT2MS, chuteMin: 60 * KT2MS, chuteJett: 60 * KT2MS,
  scrapeMu: 0.45,
};

/** Rolling resistance (g), braking and side grip multipliers, and how quickly the surface beats up the gear. */
const PROPS = {
  [SURFACE.RUNWAY]:   { roll: 0.020, grip: 1.00, rough: 0.00, sink: 1.00 },
  [SURFACE.OVERRUN]:  { roll: 0.022, grip: 0.95, rough: 0.01, sink: 1.00 },
  [SURFACE.SHOULDER]: { roll: 0.035, grip: 0.85, rough: 0.04, sink: 0.95 },
  [SURFACE.LAKEBED]:  { roll: 0.040, grip: 0.80, rough: 0.00, sink: 1.08 },
  [SURFACE.GRASS]:    { roll: 0.100, grip: 0.50, rough: 0.16, sink: 0.80 },
  [SURFACE.SAND]:     { roll: 0.130, grip: 0.50, rough: 0.14, sink: 0.85 },
  [SURFACE.WATER]:    { roll: 0.500, grip: 0.10, rough: 9.00, sink: 0.30 },
  [SURFACE.TREES]:    { roll: 0.300, grip: 0.30, rough: 9.00, sink: 0.40 },
};
export function surfaceProps(name) { return PROPS[name] || PROPS.grass; }

export class Contact {
  constructor() {
    this.wow = 0;              // 0..1 fraction of the weight on the mains
    this.nN = 0;               // N on the nose wheel
    this.peakL = 0; this.peakR = 0;         // m, deepest recent strut travel
    this.brakeHeat = 0;        // 0..1+, abuse of the brakes above ~140 kt
    this.damage = 0;           // 0..1, rough-ground abuse of the gear
    this.pullSide = 0;         // -1 left / +1 right blown tyre or weak brake
    this.noseGrip = 0;         // 0..1 how much the nose wheel has taken over the steering
    this.blown = 0;            // drag asymmetry from blown tyres
    this.asymBrake = 0;        // failure ASYM_BRAKE: +1 = right side weak (pulls left)
    this.brakeDec = 0;         // m/s2, what the wheel brakes alone take off right now
    this.chuteT = -1;
    this.vRight = 0;
  }

  /**
   * Adds ground reactions to veh.ax.. and the angular accelerations. gh = ground height, ghDot = its rate under the wheels.
   * Returns true while any main wheel touches.
   */
  solve(s, veh, gh, ghDot, props, steer, brakeCmd, dt) {
    const g = GROUND, m = veh.mass;
    const y = s.pos.y - gh, vy = s.vel.y - ghDot;
    const half = VEHICLE.track / 2, sf = Math.sin(veh.phi), cf = Math.cos(veh.phi);
    const locked = s.gearPos > 0.98;
    // --- vertical legs. Roll right positive: the right wheel is lower.
    let nL = 0, nR = 0, nN = 0;
    const hL = y + half * sf, hR = y - half * sf, hd = half * cf * veh.phiDot;
    if (locked) {
      // Each strut remembers how deep it went, because that decides how it comes back.
      this.peakL = hL < 0 ? Math.max(-hL, this.peakL - dt * 0.05) : 0; this.peakR = hR < 0 ? Math.max(-hR, this.peakR - dt * 0.05) : 0;
      if (hL < 0) nL = leg(-hL, -(vy + hd), g.kMain, g.cMain, rebound(this.peakL), g.strokeMain);
      if (hR < 0) nR = leg(-hR, -(vy - hd), g.kMain, g.cMain, rebound(this.peakR), g.strokeMain);
      const nt = veh.theta - VEHICLE.sitPitch, hN = y + VEHICLE.wheelbase * Math.sin(nt) * cf;
      if (hN < 0) nN = leg(-hN, -(vy + VEHICLE.wheelbase * Math.cos(nt) * veh.thetaDot), g.kNose, g.cNose, 0.8, g.strokeNose);
      s.strutN = clamp(-hN / g.strokeNose, 0, 1);
    } else s.strutN = 0;
    s.strutL = locked ? clamp(-hL / g.strokeMain, 0, 1) : 0;
    s.strutR = locked ? clamp(-hR / g.strokeMain, 0, 1) : 0;
    this.nN = nN;
    const nMain = nL + nR, N = nMain + nN;
    this.wow = clamp(nMain / veh.weight, 0, 1);
    veh.ay += N / m;
    veh.thetaAcc += (-nMain * VEHICLE.mainAftOfCg + nN * (VEHICLE.wheelbase - VEHICLE.mainAftOfCg)) / VEHICLE.Iyy;
    // Roll inertia about the contact point is larger than about the CG; 2.2x also keeps this mode slow enough for 120 Hz.
    veh.phiAcc += (nL - nR) * half * cf / (VEHICLE.Ixx * 2.2) - (N > 0 ? 1.6 * veh.phiDot : 0);

    // --- along and across the wheels
    const sp = Math.sin(veh.psi), cp = Math.cos(veh.psi);
    const vF = s.vel.x * sp - s.vel.z * cp, vR = s.vel.x * cp + s.vel.z * sp;
    this.vRight = vR;
    s.brake = 0; this.brakeDec = 0;
    if (N > 0) {
      const load = N / veh.weight, w = Math.min(1, load);
      const vAbs = Math.abs(vF), sgn = vF >= 0 ? 1 : -1;
      const grip = props.grip * (1 - 0.18 * Math.min(2, this.blown));
      // Brakes: need weight on the mains; anti-skid caps them at the grip available.
      const bk = brakeCmd * Math.min(1, nMain / veh.weight * 1.1);
      s.brake = bk;
      let dec = (props.roll * load + g.brakeG * grip * bk + 0.045 * this.blown * w) * G0;
      // Fade the resistive force in the last half metre per second so the vehicle settles instead of buzzing.
      const fade = clamp(vAbs / 0.35, 0, 1);
      dec *= fade; this.brakeDec = g.brakeG * grip * bk * G0 * fade;
      let lat = clamp(-vR / g.tyreTau, -g.gripSide * grip * G0, g.gripSide * grip * G0) * w;
      veh.ax += -sgn * dec * sp + lat * cp;
      veh.az += sgn * dec * cp + lat * sp;

      // --- yaw: tyres align with travel, steering commands a turn, asymmetries pull
      const vd = vAbs > 6 ? vAbs : 6;
      const slip = Math.atan2(vR, vd);
      // Rudder only until the nose wheel is down; it takes hold over about a second, so contact is not a jerk on the stick.
      this.noseGrip = clamp(this.noseGrip + (nN > 0 ? dt : -dt) / g.noseTime, 0, 1);
      const rCmd = steer * this.steerShare() * Math.min(g.steerG * G0 * props.grip / vd, vAbs / 14);
      const roll = clamp(vAbs / 3, 0, 1);
      let yaw = g.align * slip * w * roll + (rCmd - veh.psiDot) / g.steerTau * w;
      yaw += g.weather * s.qbar / 14588 * s.beta * this.noseGrip;             // crosswind on the fin: a steady turn into the wind to steer against
      yaw += this.pullSide * this.blown * 0.030 * w * roll;                   // blown tyre: toward the failed side
      yaw -= this.asymBrake * g.asymYaw * g.brakeG * G0 * bk * 0.35 * roll;    // weak right brake: pulls left
      veh.psiAcc += yaw;
      // A light wheel stops hardly anything but skids instead, so the pedal counts for the tyres even before the weight is on them.
      if (brakeCmd > g.brakeFree) this.brakeHeat += Math.max(0, (brakeCmd + bk) / 2 - g.brakeFree) * smoothstep(g.brakeCool, g.brakeHot, s.gs) * dt * g.brakeHeat;
      this.damage += props.rough * smoothstep(31, 95, s.gs) * dt * (1 + this.blown * 0.5);
    }
    s.wheelSpeed += ((nMain > 0 ? Math.abs(vF) : 0) - s.wheelSpeed) * Math.min(1, dt / (nMain > 0 ? 0.09 : 6));
    return nMain > 0;
  }

  steerShare() { return GROUND.steerFree + (1 - GROUND.steerFree) * this.noseGrip; }

  /** Drag chute state machine and its pull. Returns 0 nothing, 1 deployed, 2 full, 3 jettisoned. */
  chute(s, veh, dt) {
    let ev = 0;
    if (s.chute === CHUTE.REEFED || s.chute === CHUTE.FULL) {
      this.chuteT += dt;
      const t = this.chuteT;
      const target = t < 0.7 ? 0 : t < 3.4 ? GROUND.chuteReef : 1;
      s.chutePos += (target - s.chutePos) * Math.min(1, dt / (t < 3.4 ? 0.28 : 0.42));
      if (s.chute === CHUTE.REEFED && t > 3.4) { s.chute = CHUTE.FULL; ev = 2; }
      const V = s.tas > 1 ? s.tas : 1, D = s.qbar * GROUND.chuteCdA * s.chutePos;
      veh.ax -= D * veh.vax / V / veh.mass; veh.ay -= D * veh.vay / V / veh.mass; veh.az -= D * veh.vaz / V / veh.mass;
      // The canopy streams downwind and drags the tail with it: nose swings into the wind.
      veh.psiAcc += D * GROUND.chuteArm * Math.sin(s.beta) / 9.1e6 * (s.wowMain ? 0.55 : 1);
      if (s.gs < GROUND.chuteJett && t > 1) { s.chute = CHUTE.JETTISONED; s.chutePos = 0; ev = 3; }
    }
    return ev;
  }
}

const rebound = (peak) => GROUND.reboundSoft + (GROUND.reboundFirm - GROUND.reboundSoft) * smoothstep(GROUND.skipFrom, GROUND.skipFull, peak);

/** Oleo strut: spring, velocity damping that builds with travel, and a stiff stop at the end of the stroke. */
function leg(x, v, k, c, rebound, stroke) {
  const wet = x > 0.10 ? 1 : x / 0.10;
  let f = k * x + (v > 0 ? c : c * rebound) * v * wet;
  if (x > stroke) f += k * 5 * (x - stroke);
  return f > 0 ? f : 0;
}
