// The orbiter as a flying object: aerodynamic coefficients, rate-command/attitude-hold flight control, forces.
//
// Attitude is integrated as Euler angles (pitch theta, bank phi, heading psi). The flight control system keeps pitch within
// +35/-55 deg and bank within 68 deg, so the usual objection (gimbal lock) cannot occur, and in return bank-hold,
// pitch-hold and turn coordination fall out for free: holding Euler pitch in a bank automatically pulls the extra g.
import { G0, RAD, DEG, KT2MS } from '../shared/units.js';
import { clamp, smoothstep } from '../shared/math.js';

export const VEHICLE = {
  mass: 93000, minMass: 82000, maxMass: 113000,
  S: 249.9, span: 23.79, length: 37.24,
  track: 6.9, wheelbase: 20.7, mainAftOfCg: 1.8,
  Iyy: 8.65e6, Ixx: 1.2e6,
  sitPitch: -3.5 * RAD,     // attitude with all wheels down
  bellyRest: 2.62,          // m, the same for the drawn hull once she lies flat on it
  bellyClear: 2.2,          // m, lowest structure above the (extended) main-wheel contact plane
};

/** Aerodynamics. alpha in degrees where noted. Fitted to CR-163108 / ALT flight data, then nudged to the DESIGN targets. */
export const AERO = {
  cl0: 0.026, clAlpha: 0.0502,        // per degree, subsonic
  clBreak: 15, clSoft: 5.5,           // deg: lift slope fades beyond clBreak
  cd0: 0.0565, k: 0.185,              // polar: CD = cd0 + k*CL^2  (L/D max 4.9 clean, as flown)
  cdSpeedbrake: 0.066, cdGear: 0.017,
  cdSeparated: 1.1,                   // extra drag * sin^2(alpha beyond the break)
  cySide: 1.0,                        // side force per rad of sideslip
  geLift: 0.13, geLiftH: 5.5,         // ground effect: +13% lift at the surface, e-folding height in m
  geDrag: 0.55, geDragH: 14,          // and up to 55% less induced drag (measured: L/D up about 25%)
  // Mach tables (linear interpolation)
  mach:  [0, 0.65, 0.85, 0.95, 1.08, 1.40, 1.80, 2.50, 3.50],
  mLift: [1, 1.00, 1.04, 1.05, 0.98, 0.83, 0.69, 0.53, 0.42],
  mCd0:  [1, 1.00, 1.14, 1.50, 2.15, 1.90, 1.75, 1.65, 1.50],
  mK:    [1, 1.00, 1.05, 1.20, 1.55, 2.00, 2.40, 2.90, 3.30],
};

/** Everything that shapes how it feels under the hand. */
export const FEEL = {
  pitchUp: 4.0 * RAD, pitchDown: 3.6 * RAD,   // rad/s at full stick
  roll: 14 * RAD,
  linear: 0.55,                 // stick shaping: rate = max * (linear*s + (1-linear)*s^3): fine near centre, full at the stop
  cmdLag: 0.12, cmdLagRelease: 0.08, // s, stick -> elevon lag; a little quicker on release so it stops where you let go
  pitchW: 3.1, pitchZ: 0.95,    // attitude loop
  rollW: 3.4, rollZ: 0.95,
  pitchAcc: 17 * RAD,           // rad/s2 available at 300 KEAS, scales with dynamic pressure
  rollAcc: 55 * RAD,
  groundPitchAcc: 46 * RAD,     // rad/s2 at 300 KEAS with the wheels on the ground: sets the speed at which the nose can no longer be held up
  groundPitchDamp: 0.9,         // 1/s, keeps a dropped nose survivable
  derotateAcc: 18 * RAD,        // rad/s2, what a steady derotation may always use: more than the weight on the mains pulls down with
  derotateLearn: 1.5,           // s until it has taken that weight over
  quicken: 0.45,                // s of alpha lead: lift follows alpha + quicken*pitchRate, so the flight path starts to move with the nose
  elevonDump: 0.50,             // fraction of the true elevon lift loss that is modelled
  holdPath: { cadet: 0.80, pilot: 0.55, commander: 0.25 }, // how much of the "raise the nose as speed bleeds" the FCS does for you
  alphaMax: 16.5 * RAD, alphaMin: -6 * RAD,
  nzMax: 2.5, nzMin: 0.0,
  alphaGain: 1.7,               // 1/s, stiffness of the alpha/Nz protection
  pitchMax: 35 * RAD, pitchMin: -55 * RAD,
  bankMax: 68 * RAD,
  levelBand: 2.0 * RAD, levelRate: 0.9,       // hands-off: settle to wings level from inside this band
  yawW: 1.35, yawZ: 0.75,       // weathercock (Dutch roll) at 300 KEAS
  rudderBeta: 6.0 * RAD,        // sideslip commanded by full pedal
  speedbrakeOpen: 0.085, speedbrakeClose: 0.135, // 1/s
  gearTime: 4.5,                // s, doors + extension
};

const Q300 = 0.5 * 1.225 * (300 * KT2MS) ** 2;

/** Index-free table lookup: returns the interpolated value of `tab` at Mach m. */
export function machTab(tab, m) {
  const x = AERO.mach;
  if (!(m > x[0])) return tab[0];
  for (let i = 1; i < x.length; i++) if (m < x[i]) return tab[i - 1] + (tab[i] - tab[i - 1]) * (m - x[i - 1]) / (x[i] - x[i - 1]);
  return tab[x.length - 1];
}

export function groundLift(h) { return h > 60 ? 1 : 1 + AERO.geLift * Math.exp(-(h > 0 ? h : 0) / AERO.geLiftH); }
export function groundDrag(h) { return h > 60 ? 1 : 1 - AERO.geDrag * Math.exp(-(h > 0 ? h : 0) / AERO.geDragH); }

/** Lift coefficient. alpha in rad; mL = machTab(mLift). Soft break, no departure. */
export function liftCoef(alpha, mL, ge) {
  let a = alpha * 57.29577951308232;
  if (a > AERO.clBreak) a = AERO.clBreak + AERO.clSoft * (1 - Math.exp((AERO.clBreak - a) / AERO.clSoft));
  else if (a < -12) a = -12;
  return (AERO.cl0 + AERO.clAlpha * mL * a) * ge;
}

/** Drag coefficient for a given CL. sb, gear 0..1. */
export function dragCoef(alpha, cl, mD, mK, gd, sb, gear) {
  let cd = AERO.cd0 * mD + AERO.k * mK * gd * cl * cl + AERO.cdSpeedbrake * sb + AERO.cdGear * gear;
  const over = Math.abs(alpha) - AERO.clBreak * RAD;
  if (over > 0) { const s = Math.sin(over > 1.5 ? 1.5 : over); cd += AERO.cdSeparated * s * s; }
  return cd;
}

/** Angle of attack (rad) that gives load factor nz (lift/weight), inverse of liftCoef in its linear range. */
export function alphaFor(nz, weight, qbar, mL, ge) {
  const cl = nz * weight / ((qbar > 200 ? qbar : 200) * VEHICLE.S * ge);
  return clamp((cl - AERO.cl0) / (AERO.clAlpha * mL), -10, 24) * RAD;
}

export class Vehicle {
  constructor(massKg, assist) {
    this.mass = clamp(massKg || VEHICLE.mass, VEHICLE.minMass, VEHICLE.maxMass);
    this.weight = this.mass * G0;
    this.holdPath = FEEL.holdPath[assist] ?? FEEL.holdPath.pilot;
    this.hyd = 1;               // hydraulic rate factor (failure HYD_SLOW)
    // attitude state
    this.theta = 0; this.phi = 0; this.psi = 0;
    this.thetaDot = 0; this.phiDot = 0; this.psiDot = 0;
    this.thetaRef = 0; this.phiRef = 0;
    this.thetaCmd = 0; this.phiCmd = 0;     // lagged rate commands
    // accelerations assembled each step (contact adds to them)
    this.ax = 0; this.ay = 0; this.az = 0;
    this.thetaAcc = 0; this.phiAcc = 0; this.psiAcc = 0;
    // derived
    this.gammaDot = 0; this.chiDot = 0; this.qbarDot = 0; this.qbarPrev = 0;
    this.alphaLim = FEEL.alphaMax;
    this.mL = 1; this.mD = 1; this.mK = 1;
    this.fcsPitchAcc = 0; this.fcsRollAcc = 0; // what the elevons are doing, for animation and lift loss
    this.nzTot = 0;
    this.trimIn = 0;            // 0..1 how far the derotation trim has taken over the load on the nose
    // body axes in the world frame
    this.fx = 0; this.fy = 0; this.fz = -1;
    this.rx = 1; this.ry = 0; this.rz = 0;
    this.ux = 0; this.uy = 1; this.uz = 0;
  }

  setAttitude(theta, phi, psi) {
    this.theta = this.thetaRef = theta; this.phi = this.phiRef = phi; this.psi = psi;
    this.thetaDot = this.phiDot = this.psiDot = this.thetaCmd = this.phiCmd = 0;
    this.axes();
  }

  axes() {
    const st = Math.sin(this.theta), ct = Math.cos(this.theta), sf = Math.sin(this.phi), cf = Math.cos(this.phi);
    const sp = Math.sin(this.psi), cp = Math.cos(this.psi);
    this.fx = sp * ct; this.fy = st; this.fz = -cp * ct;
    const ux = -sp * st, uy = ct, uz = cp * st;       // up axis before banking
    this.rx = cp * cf - ux * sf; this.ry = -uy * sf; this.rz = sp * cf - uz * sf;
    this.ux = ux * cf + cp * sf; this.uy = uy * cf; this.uz = uz * cf + sp * sf;
  }

  /** Air-relative quantities into the view state. Call after axes(). */
  airData(s, air) {
    const vx = s.vel.x - s.wind.x, vy = s.vel.y - s.wind.y, vz = s.vel.z - s.wind.z;
    const V = Math.sqrt(vx * vx + vy * vy + vz * vz);
    const u = vx * this.fx + vy * this.fy + vz * this.fz;
    const v = vx * this.rx + vy * this.ry + vz * this.rz;
    const w = vx * this.ux + vy * this.uy + vz * this.uz;
    s.tas = V;
    s.rho = air.rho;
    s.qbar = 0.5 * air.rho * V * V;
    s.eas = V * Math.sqrt(air.rho / 1.225);
    s.mach = V / air.a;
    // At taxi speed the angles are meaningless and noisy: fade them out.
    const k = V < 20 ? V / 20 : 1;
    s.alpha = V > 0.5 ? Math.atan2(-w, u) * k : 0;
    s.beta = V > 0.5 ? Math.asin(clamp(v / V, -1, 1)) * k : 0;
    this.vax = vx; this.vay = vy; this.vaz = vz;
    this.mL = machTab(AERO.mLift, s.mach);
    this.mD = machTab(AERO.mCd0, s.mach);
    this.mK = machTab(AERO.mK, s.mach);
  }

  /**
   * Flight control: turns the pilot's stick into angular accelerations.
   * cmd = {pitch, roll, yaw, pitchRate, rollRate, trim}: stick -1..1 plus additive rate requests (assist, autopilot trim).
   * trim = the nose is being lowered at a steady rate on the main wheels.
   * wow = 0 airborne .. 1 weight fully on the mains.
   */
  control(s, cmd, dt, wow, rollGust) {
    const F = FEEL, qr = s.qbar / Q300;
    // Authority: full at 300 KEAS, about 85% at 195, mushy below 150.
    const auth = Math.min(1.1, qr * 1.16 / (qr + 0.16));
    const V = s.tas > 30 ? s.tas : 30;
    const cphi = Math.cos(this.phi);

    // --- pitch
    let sp = cmd.pitch; sp = F.linear * sp + (1 - F.linear) * sp * sp * sp;
    let q = sp * (sp > 0 ? F.pitchUp : F.pitchDown) * auth * Math.max(0.45, cphi) + cmd.pitchRate;
    const ge = groundLift(s.radAlt);
    this.qbarDot += ((s.qbar - this.qbarPrev) / dt - this.qbarDot) * Math.min(1, dt / 0.5);
    this.qbarPrev = s.qbar;
    if (wow === 0) {
      // Path hold: as speed bleeds off, alpha has to grow to keep the same lift. The FCS does part of it.
      const need = this.weight / ((s.qbar > 1500 ? s.qbar : 1500) * VEHICLE.S * AERO.clAlpha * this.mL * ge) * RAD;
      q += this.holdPath * clamp(-need * this.qbarDot / (s.qbar > 1500 ? s.qbar : 1500), -1.0 * RAD, 1.0 * RAD);
      // Protection: alpha and load factor. Expressed as pitch-rate ceilings so it squeezes rather than snatches.
      const aHi = Math.min(F.alphaMax, alphaFor(F.nzMax, this.weight, s.qbar, this.mL, ge));
      const aLo = Math.max(F.alphaMin, alphaFor(F.nzMin, this.weight, s.qbar, this.mL, ge));
      this.alphaLim = aHi;
      // In a bank part of the body pitch rate comes from the turn itself, so it has to be taken off the ceiling.
      const sf = Math.sin(this.phi), ct = Math.cos(this.theta), cf = Math.max(0.4, cphi);
      const path = this.gammaDot * cphi + this.chiDot * sf * ct, turn = this.psiDot * sf * ct;
      const hi = (path + F.alphaGain * (aHi - s.alpha) - turn) / cf, lo = (path + F.alphaGain * (aLo - s.alpha) - turn) / cf;
      if (q > hi) q = hi; else if (q < lo) q = lo;
    }
    const tHi = 1.5 * (F.pitchMax - this.theta), tLo = 1.5 * (F.pitchMin - this.theta);
    if (q > tHi) q = tHi; else if (q < tLo) q = tLo;
    q *= this.hyd;
    const lagP = Math.abs(q) < Math.abs(this.thetaCmd) ? F.cmdLagRelease : F.cmdLag;
    this.thetaCmd += (q - this.thetaCmd) * Math.min(1, dt / (lagP / this.hyd));
    this.thetaRef += this.thetaCmd * dt;
    // The reference may lead the airframe only a little: no wind-up when the elevons are saturated or the wheels carry the nose.
    this.thetaRef = clamp(this.thetaRef, this.theta - 1.6 * RAD, this.theta + 1.6 * RAD);
    const w = F.pitchW * Math.sqrt(auth);
    let aMax = (wow > 0 ? F.groundPitchAcc : F.pitchAcc) * qr * this.hyd;
    // Lowering the nose on purpose works to well below the speed at which it could still be held up. The trim also learns to carry the
    // weight that the main wheels lever onto the nose, so that it comes down at the asked rate instead of faster and faster.
    let carry = 0;
    if (cmd.trim) {
      const live = smoothstep(60 * KT2MS, 90 * KT2MS, s.eas);
      aMax = Math.max(aMax, F.derotateAcc * live); this.trimIn = Math.min(1, this.trimIn + dt / F.derotateLearn);
      carry = this.trimIn * live * wow * this.weight * VEHICLE.mainAftOfCg / VEHICLE.Iyy;
    } else this.trimIn = 0;
    this.fcsPitchAcc = clamp(carry + w * w * (this.thetaRef - this.theta) + 2 * F.pitchZ * w * (this.thetaCmd - this.thetaDot), -aMax, aMax);
    this.thetaAcc = this.fcsPitchAcc - (wow > 0 ? F.groundPitchDamp * this.thetaDot : 0);

    // --- roll
    let sr = cmd.roll; sr = F.linear * sr + (1 - F.linear) * sr * sr * sr;
    let p = sr * F.roll * auth + cmd.rollRate;
    if (wow > 0) { p = 0; this.phiRef += (0 - this.phiRef) * Math.min(1, dt * 3); }
    else if (Math.abs(cmd.roll) < 0.02 && cmd.rollRate === 0 && Math.abs(this.phiRef) < F.levelBand) p = -F.levelRate * this.phiRef;
    const pHi = 1.8 * (F.bankMax - this.phi), pLo = 1.8 * (-F.bankMax - this.phi);
    if (p > pHi) p = pHi; else if (p < pLo) p = pLo;
    p *= this.hyd;
    const lagR = Math.abs(p) < Math.abs(this.phiCmd) ? F.cmdLagRelease : F.cmdLag;
    this.phiCmd += (p - this.phiCmd) * Math.min(1, dt / (lagR / this.hyd));
    this.phiRef += this.phiCmd * dt;
    this.phiRef = clamp(this.phiRef, this.phi - 4 * RAD, this.phi + 4 * RAD);
    const wr = F.rollW * Math.sqrt(auth), rMax = F.rollAcc * qr * this.hyd;
    this.fcsRollAcc = clamp(wr * wr * (this.phiRef - this.phi) + 2 * F.rollZ * wr * (this.phiCmd - this.phiDot), -rMax, rMax);
    this.phiAcc = this.fcsRollAcc + (wow > 0 ? 0 : rollGust * Math.min(1, qr * 1.5));

    // --- yaw: weathercock toward the relative wind, turn coordination, pedals command sideslip
    const yw2 = F.yawW * F.yawW * (qr < 1.4 ? qr : 1.4), betaCmd = -cmd.yaw * F.rudderBeta * auth;
    this.psiAcc = yw2 * (s.beta - betaCmd) * (1 - 0.72 * wow)
      + (1 - wow) * 2 * F.yawZ * F.yawW * Math.sqrt(qr < 1.4 ? qr : 1.4) * (this.chiDot - this.psiDot);
    s.elevon = clamp(this.fcsPitchAcc / (F.pitchAcc * 0.75) + 0.10 + s.alpha * 0.8, -1, 1);
    s.aileron = clamp(this.fcsRollAcc / (F.rollAcc * 0.45) + sr * 0.35, -1, 1);
    s.rudder = clamp(cmd.yaw, -1, 1);
  }

  /** Aerodynamic + gravity acceleration into ax, ay, az. Uses the angles from airData and the elevon activity from control. */
  forces(s, dt) {
    const V = s.tas > 1 ? s.tas : 1, m = this.mass, qS = s.qbar * VEHICLE.S;
    const cl = liftCoef(s.alpha, this.mL, groundLift(s.radAlt));
    const cd = dragCoef(s.alpha, cl, this.mD, this.mK, groundDrag(s.radAlt), s.speedbrake, s.gearPos);
    // Up-elevon is a download at the tail: pulling costs lift for a moment before the extra alpha pays it back.
    const dump = FEEL.elevonDump * VEHICLE.Iyy / 10.5 * this.fcsPitchAcc;
    const quick = s.wowMain ? 0 : qS * AERO.clAlpha * DEG * this.mL * FEEL.quicken * this.thetaDot;
    const L = qS * cl - dump + quick, D = qS * cd;
    const Y = -qS * AERO.cySide * s.beta;
    const ex = this.vax / V, ey = this.vay / V, ez = this.vaz / V;
    // lift direction = body right x velocity direction, side = velocity x lift
    let lx = this.ry * ez - this.rz * ey, ly = this.rz * ex - this.rx * ez, lz = this.rx * ey - this.ry * ex;
    const ln = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1; lx /= ln; ly /= ln; lz /= ln;
    const sx = ey * lz - ez * ly, sy = ez * lx - ex * lz, sz = ex * ly - ey * lx;
    const cx = (L * lx - D * ex + Y * sx) / m, cy = (L * ly - D * ey + Y * sy) / m, cz = (L * lz - D * ez + Y * sz) / m;
    this.ax = cx; this.ay = cy - G0; this.az = cz;
    // Rates of the air-relative path, for alpha protection and turn coordination.
    const vh2 = this.vax * this.vax + this.vaz * this.vaz, vh = Math.sqrt(vh2) || 1;
    const dVv = this.ay, dVh = (this.vax * this.ax + this.vaz * this.az) / vh;
    this.gammaDot = (dVv * vh - this.vay * dVh) / (V * V > 400 ? V * V : 400);
    this.chiDot = clamp((this.vax * this.az - this.vaz * this.ax) / (vh2 > 900 ? vh2 : 900), -0.6, 0.6);
  }

  integrateAttitude(dt) {
    this.thetaDot = clamp(this.thetaDot + this.thetaAcc * dt, -0.6, 0.6);
    this.phiDot = clamp(this.phiDot + this.phiAcc * dt, -1.2, 1.2);
    this.psiDot = clamp(this.psiDot + this.psiAcc * dt, -0.8, 0.8);
    this.theta = clamp(this.theta + this.thetaDot * dt, -1.35, 1.2);
    this.phi = clamp(this.phi + this.phiDot * dt, -1.4, 1.4);
    this.psi += this.psiDot * dt;
    if (this.psi > Math.PI) this.psi -= 2 * Math.PI; else if (this.psi <= -Math.PI) this.psi += 2 * Math.PI;
    this.axes();
  }

  /** Publish attitude into the view state (quaternion = Ry(-psi) * Rx(theta) * Rz(-phi)). */
  publish(s) {
    const c1 = Math.cos(this.theta / 2), s1 = Math.sin(this.theta / 2);
    const c2 = Math.cos(-this.psi / 2), s2 = Math.sin(-this.psi / 2);
    const c3 = Math.cos(-this.phi / 2), s3 = Math.sin(-this.phi / 2);
    const q = s.quat;
    q.x = s1 * c2 * c3 + c1 * s2 * s3;
    q.y = c1 * s2 * c3 - s1 * c2 * s3;
    q.z = c1 * c2 * s3 - s1 * s2 * c3;
    q.w = c1 * c2 * c3 + s1 * s2 * s3;
    s.pitch = this.theta; s.roll = this.phi; s.hdg = this.psi;
    const st = Math.sin(this.theta), ct = Math.cos(this.theta), sf = Math.sin(this.phi), cf = Math.cos(this.phi);
    s.p = this.phiDot - this.psiDot * st;
    s.q = this.thetaDot * cf + this.psiDot * sf * ct;
    s.r = this.psiDot * ct * cf - this.thetaDot * sf;
  }
}
