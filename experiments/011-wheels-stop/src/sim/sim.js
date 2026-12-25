// The simulator: owns one view state, one record and one event queue, and advances them by a fixed step.
//
//   const sim = new Sim(mission, { seed, assist, ground });
//   sim.step(controls);  sim.state;  sim.record;  sim.over;  sim.drainEvents(fn);  sim.interp(alpha, out);
//
// Same mission + seed + assist + control stream = bit-identical run. No Math.random, no Date, no DOM.
import { createState, createRecord, PHASE, GEAR, CHUTE, EV } from '../shared/state.js';
import { G0, RAD, KT2MS, FT2M, M2FT } from '../shared/units.js';
import { clamp, smoothstep, approach, wrapPi } from '../shared/math.js';
import { makeRng } from '../shared/rng.js';
import { createGround, SURFACE } from '../world/ground.js';
import { isa, Atmosphere } from './atmosphere.js';
import { VEHICLE, FEEL, AERO, Vehicle, alphaFor, liftCoef, dragCoef } from './vehicle.js';
import { GUID, MODE, Guidance, Autopilot, hacRadius, hacArc } from './guidance.js';
import { GROUND, Contact, surfaceProps } from './contact.js';
import { Failures, FAILURES } from './failures.js';

export { FAILURES };
/** Every reason for which crash() ends a flight. What the player reads about each is in game/coach.js, crashAdvice(). */
export const CRASH = Object.freeze(['TERRAIN', 'WATER', 'TREES', 'GEAR_UP', 'HARD_LANDING', 'GEAR_COLLAPSE', 'WING_STRIKE', 'TAIL_STRIKE', 'NOSE_COLLAPSE', 'OVERSTRESS', 'OVERSPEED', 'OUT_OF_BOUNDS', 'STRUCTURE']);
export const DT = 1 / 120;
const PUSH_LOG = 240;         // steps of stick history kept for record.crash.push: 2 s

/** Limits and house rules. Multiply by the assist factor where noted. */
export const RULES = {
  assist: {
    cadet:     { limits: 1.35, pull: 0.30, pullLow: 0.65, pullMax: 0.75 * RAD, pullRoll: 0.60, rollMax: 9 * RAD, autoGearM: 250 * FT2M, autoRollout: true },
    pilot:     { limits: 1.00, pull: 0, autoGearM: 0, autoRollout: false },
    commander: { limits: 0.85, pull: 0, autoGearM: 0, autoRollout: false },
  },
  sinkMax: 4.3, sinkLightKg: 95700, sinkHeavyKg: 113000, sinkHeavyFactor: 0.78,  // m/s, x assist
  slipMax: 13.5,              // m/s sideways at touchdown, x assist
  noseRateMax: 9.5 * RAD,     // rad/s, x assist
  steep: 7.5,                 // m/s: above this, off the runway, it is TERRAIN rather than a landing attempt
  overspeed: 415 * KT2MS, overspeedNow: 470 * KT2MS, overspeedTime: 2.0,
  nzBreak: 3.5, nzTime: 0.5,
  boundsMargin: 20000,        // m beyond the start distance
  maxFlight: 1500, maxRollout: 420, // s
  stopHold: 2.0,              // s of stillness before `over`
  derotateEas: 185 * KT2MS, derotateRate: -1.7 * RAD, // the beep trim: one push past derotatePush starts the nose down at this rate ...
  derotateFast: -3.0 * RAD, derotateHaste: 0.6,                    // ... and leaning on the stick (s, time constant) hurries it
  // What counts as that push: a quarter of the travel of a gamepad stick, for longer than the stick swings when it is let go; a firm one counts at once.
  derotatePush: 0.11, derotateEase: 0.05, derotatePull: 0.10, derotateFirm: 0.3, derotateDwell: 0.06, // stick, stick, stick, stick, s
  chuteEas: 195 * KT2MS, brakeGs: 125 * KT2MS,
  crawlGs: 40 * KT2MS, crawlBrake: 0.46, crawlRamp: 1.5, // below 40 kt somebody finishes the stop: pedal fraction, s to come on
  coolHeat: 0.65, coolBrake: 0.35,                       // the computer and the cadet's instructor ease off before a tyre goes
  daylight: 0.12,             // m under the lower main wheel before coming back down counts as a bounce and a new touchdown
  captureM: 10, captureS: 12, captureRate: 20, // started off the glideslope: judged once within 10 m of it, or after 12 s + |dAltM| / 20 s
  captureX: 30,               // m, the same for the centreline, by the offset at which the glideslope phase begins
  tailNear: 0.5, tailAhead: 0.5, // TAIL SCRAPE: m between the aft body and the runway, now or this many seconds ahead
  impactS: 0.6,               // s from the first wheel on the ground to the crash that still make it one impact
  brakeFastPedal: 0.4, brakeFastGs: 140 * KT2MS,
  handLow: 0.1, handLowM: 300 * FT2M, handPullM: 3000 * FT2M,
  spentAt: -0.9, spentFor: 5, spentOver: -0.5, // energy at which, and s after which, the height is spent far out; and from where on it is not any more
  handOpen: 0.35, handLoses: -0.25,   // a speedbrake further out than this, and the energy below which that costs height somebody needs
  handover: 0.3,              // s, autopilot stick fades into the pilot's
};

const ALT_CALLS = [5000, 3000, 2000, 1000, 500, 400, 300, 200, 100, 50, 40, 30, 20, 10];
const SPEED_CALLS = [100, 80, 60, 40, 20];
const BANK_LOG = 12, BANK_EACH = 5;      // the steepest bank of the last minute, in portions of so many s
const PHASE_ORDER = { TAEM: 0, HAC: 1, PREFINAL: 2, OGS: 3, PREFLARE: 4, IGS: 5, FLARE: 6, ROLLOUT: 7, STOPPED: 8, CRASHED: 9 };

/** Nominal start of each preset. s = metres before the threshold where that follows from the geometry. */
const PRESETS = {
  flare:    { altM: 3500 * FT2M, eas: 300 },
  final:    { altM: 10000 * FT2M, eas: 300 },
  prefinal: { turnDeg: 20, eas: 296 },
  hac:      { turnDeg: 270, lead: 5, eas: 283 },
  taem:     { turnDeg: 270, rangeM: 60 * 1852, eas: 251 },
};

const num = (v, d) => (typeof v === 'number' && v - v === 0 ? v : d);      // rejects NaN, +-Infinity, undefined, strings
/** How far the aft body reaches below the main-wheel contact plane at this pitch, m. */
const tailReach = (pitch) => 10.5 * Math.sin(pitch) - 2.735 * Math.cos(pitch);
const axis = (v) => (typeof v === 'number' && v === v ? (v > 1 ? 1 : v < -1 ? -1 : v) : 0);
const unit = (v) => (typeof v === 'number' && v === v ? (v > 1 ? 1 : v < 0 ? 0 : v) : 0);
/** Start speeds may be given in knots or m/s: no orbiter approach is flown at 180 m/s EAS or below 180 kt. */
const speed = (v, dKt) => { const x = num(v, dKt); return x > 180 ? x * KT2MS : x; };

export class Sim {
  constructor(mission = {}, { seed = 1, assist = 'pilot', ground } = {}) {
    this.mission = mission;
    this.assist = RULES.assist[assist] ? assist : 'pilot';
    this.rules = RULES.assist[this.assist];
    this.ground = ground || createGround(mission.site || 'ksc', mission.runway || '33');
    const site = this.ground.site || {}, rw = this.ground.runway || {};
    this.elevation = num(site.elevation, 0);
    this.rwLength = num(rw.length, 4572); this.rwHalf = num(rw.width, 91.4) / 2; this.rwOver = num(rw.overrun, 300);
    this.state = createState();
    this.record = createRecord();
    this.over = false;
    this.events = [];

    const rng = makeRng(((num(seed, 1) >>> 0) ^ 0x5bd1e995) >>> 0);
    this.rng = rng;
    const airRng = makeRng((rng() * 4294967296) >>> 0);
    this.failRng = makeRng((rng() * 4294967296) >>> 0);

    this.veh = new Vehicle(num(mission.massKg, VEHICLE.mass), this.assist);
    this.atm = new Atmosphere({ wind: mission.wind, turbulence: mission.turbulence, elevation: this.elevation, runwayHeading: num(rw.headingTrue, 0), rng: airRng });
    this.contact = new Contact();
    this.ap = new Autopilot();
    this.cmd = { pitch: 0, roll: 0, yaw: 0, pitchRate: 0, rollRate: 0, trim: false };
    this.chuteFitted = mission.chute !== false;

    // --- bookkeeping
    this.gh = 0; this.ghPrev = 0; this.ghDot = 0;
    this.gearCmd = false; this.chuteCmd = false;
    this.touching = false; this.airT = 0; this.contacts = 0; this.daylight = false;
    this.noseTouched = false; this.tdT = 0; this.stopT = 0; this.stillT = 0;
    this.altIdx = 0; this.spdIdx = 0; this.hac180 = false; this.hac90 = false; this.wasSuper = false;
    this.overspeedT = 0; this.nzT = 0; this.slideT = -1;
    this.ogsSum = 0; this.ogsKtSum = 0; this.ogsN = 0; this.ogsOpen = 0; this.ogsHandN = 0; this.ogsXSum = 0; this.ogsXN = 0; this.ogsXOpen = -1; this.hacSum = 0; this.hacN = 0;
    this.offRunway = false; this.cautionLast = Object.create(null); this.tick = 0;
    this.prev = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, vx: 0, vy: 0, vz: 0 };
    this.gsPrev = 0;
    this.derot = false; this.haste = 0;      // derotation latched, how hard the pilot leans on it
    this.pushT = 0; this.pullT = 0;          // s the stick has been forward / back for it
    this.foot = 0; this.footShare = 1;       // the pilot's own pedal; the part of the braking that is not the last-knots brake
    this.pushLog = new Float32Array(PUSH_LOG); this.pushSum = 0; this.pushN = 0; // the pilot's pitch input of the last two seconds
    this.bankLog = new Float32Array(BANK_LOG); this.bankN = 0; this.low = { t: 0, alt: 0, mach: 0, bank: 0 };   // the last minute's banks; since when, and where, the energy is at the bottom
    this.trackWas = 0; this.swung = 0;       // rad, for record.turned
    this.boards = false;                     // the pilot has the speedbrake, and has moved it since he took it
    this.pedal = 0; this.crawl = 0;          // the pilot's (or autobrake's) own braking, 0..1 how far the last-knots brake has come on
    this.apPitch = 0; this.apRoll = 0; this.handT = 0;   // the autopilot's last stick and how long it still counts
    this.handP = 0; this.vyWorld = 0;
    this.freeT = -9; this.freeSink = 0; this.freeGs = 0; // the last moment without ground under any wheel: when, sink, ground speed

    this.place(mission.start || {});
  }

  // ------------------------------------------------------------------ start conditions
  /** Height of a start above the runway, m, as place() would make it. */
  heightOf(start) {
    const P = PRESETS[start.preset] || PRESETS.final, off = num(start.dAltM, 0); if (!P.turnDeg) return num(start.altM, P.altM) + off;
    return num(start.altM, this.guid.path(GUID.rollout + hacArc(clamp(num(start.hacTurnDeg, P.turnDeg), 5, 359) * RAD) + (P.lead || 0) * 285, {}).h) + off;
  }
  place(start) {
    const s = this.state, preset = PRESETS[start.preset] ? start.preset : 'final', P = PRESETS[preset];
    const ogs = clamp(num(this.mission.ogsDeg, 20), 14, 24) * RAD;
    const side = start.hacSide === 'L' || start.hacSide === 'left' || start.hacSide < 0 ? -1 : 1;
    const turn = clamp(num(start.hacTurnDeg, P.turnDeg || 0), 5, 359) * RAD;
    this.guid = new Guidance({ ogs, mass: this.veh.mass, hacDir: side, atmosphere: this.atm, elevation: this.elevation });
    const G = this.guid; G.far = preset === 'taem';
    s.phase = PHASE.OGS;
    let x = 0, z = 0, alt = 0, track = 0, bankR = 0;
    const eas = clamp(speed(start.eas, P.eas) + num(start.dEas, 0) * (start.eas !== undefined && start.eas <= 180 ? 1 : KT2MS), 90, 200);

    if (preset === 'flare' || preset === 'final') {
      alt = clamp(num(start.altM, P.altM), 700, 9000);
      z = G.aim + alt / Math.tan(ogs);
    } else {
      // Work back along the reference ground track: final <- spiral <- straight run-in.
      const psi = turn, R = hacRadius(psi), h = -side * psi;                 // h = heading of the local circle tangent
      const cut = preset === 'prefinal' ? 0 : Math.atan(2 * GUID.hacK * psi / RAD / RAD / R);
      const cx = side * GUID.hacR, cz = GUID.rollout;
      x = cx - side * R * Math.cos(h); z = cz - side * R * Math.sin(h);
      track = wrapPi(h + side * cut);
      let range = GUID.rollout + hacArc(psi), back = 0;
      if (preset === 'taem') back = Math.max(8000, num(start.rangeM, P.rangeM) - range);
      else if (preset === 'hac') back = P.lead * 285;
      x -= Math.sin(track) * back; z += Math.cos(track) * back;
      range += back;
      alt = clamp(num(start.altM, G.path(range, G.ref).h), 1500, 30000);
      if (preset === 'prefinal') { G.mode = MODE.HAC; G.psi = psi; G.entryArc = 1e6; s.phase = PHASE.PREFINAL; bankR = R * side; }
      else { G.mode = MODE.TAEM; G.psi = psi; s.phase = PHASE.TAEM; }
      G.path(range, G.ref);
    }
    alt += num(start.dAltM, 0);
    const off = Math.abs(num(start.dAltM, 0));
    this.ogsOpen = off ? RULES.captureS + off / RULES.captureRate : 0; // s: until then only the capture opens the glideslope books
    // dX = metres right of the reference track
    x += Math.cos(track) * num(start.dX, 0); z += Math.sin(track) * num(start.dX, 0);
    s.pos.x = x; s.pos.y = alt; s.pos.z = z;
    this.startDist = this.record.startDist = Math.sqrt(x * x + z * z); this.trackWas = track;

    // --- trim: airspeed eas, ground path along the reference, zero sideslip, load factor for the turn
    const air = isa(alt + this.elevation, this.atm.air), rho = air.rho, tas = eas * Math.sqrt(1.225 / rho);
    const gam = -(G.mode === MODE.FINAL ? ogs : Math.atan(G.ref.slope));
    const dx = Math.sin(track) * Math.cos(gam), dy = Math.sin(gam), dz = -Math.cos(track) * Math.cos(gam);
    const wS = this.atm.speedAt(alt), wx = this.atm.dirX * wS, wz = this.atm.dirZ * wS;
    s.wind.x = wx; s.wind.z = wz;
    const dw = dx * wx + dz * wz, w2 = wx * wx + wz * wz;
    const Vg = dw + Math.sqrt(Math.max(1, dw * dw - w2 + tas * tas));
    s.vel.x = dx * Vg; s.vel.y = dy * Vg; s.vel.z = dz * Vg;
    const ax = s.vel.x - wx, az = s.vel.z - wz, chiA = Math.atan2(ax, -az), gamA = Math.asin(clamp(s.vel.y / tas, -1, 1));
    const vh = Vg * Math.cos(gam), lat = bankR ? vh * vh / bankR : 0;        // m/s2 toward the right
    const bank = Math.atan2(lat, G0 * Math.cos(gamA));
    const nz = Math.sqrt(Math.cos(gamA) ** 2 + (lat / G0) ** 2);
    const v = this.veh;
    s.radAlt = alt;
    v.mL = 1; v.setAttitude(gamA, 0, chiA);
    v.airData(s, air);
    const a = alphaFor(nz, v.weight, s.qbar, v.mL, 1);
    v.setAttitude(gamA + a * Math.cos(bank), bank, chiA + a * Math.sin(bank) / Math.cos(gamA));
    v.psiDot = lat ? lat / vh : 0;
    v.airData(s, air); v.qbarPrev = s.qbar;
    v.chiDot = v.psiDot;

    // Speedbrake that already balances the path, so nothing moves in the first seconds.
    const cl = liftCoef(s.alpha, v.mL, 1), clean = dragCoef(s.alpha, cl, v.mD, v.mK, 1, 0, 0);
    const dVdh = tas / 19000;                                                // constant EAS: TAS shrinks as the air thickens
    const want = v.weight * Math.sin(-gamA) - v.mass * (dVdh * s.vel.y);
    const sb = clamp((want / (s.qbar * VEHICLE.S) - clean) / AERO.cdSpeedbrake, G.mode === MODE.TAEM ? 0.25 : 0.05, 0.9);
    s.speedbrake = s.speedbrakeCmd = sb;

    while (this.altIdx < ALT_CALLS.length && alt * M2FT <= ALT_CALLS[this.altIdx] + 20) this.altIdx++;
    this.wasSuper = s.mach > 1;
    this.hac180 = G.mode !== MODE.TAEM && G.psi < Math.PI; this.hac90 = G.mode !== MODE.TAEM && G.psi < Math.PI / 2;

    s.failures = [];                       // stable identity; codes appear when they become active
    s.scrape = 0;                          // 0..1 structure dragging on the ground (belly, tail): sparks
    const own = this.mission.from && this.mission.full?.start; // begun farther out than usual: what breaks at a height still breaks at that height
    this.fail = new Failures(this.mission.failures, this.failRng, own ? this.heightOf(own) : alt, s.failures, !!own);
    this.gh = this.ghPrev = num(this.ground.heightAt(x, z), 0);
    this.fail.step(this);
    G.biasX = this.fail.bias;
    this.derive(true);
    G.update(s, DT);
    // Preload the speedbrake loop so that the first command is the trimmed position.
    G.sbInt = clamp(G.sbInt + sb - s.guid.sbAuto, -0.35, 0.35);
    s.guid.sbAuto = sb;
    this.savePrev();
    this.checkCaution();
  }

  // ------------------------------------------------------------------ events
  emit(type, data) { if (this.events.length < 256) this.events.push({ type, t: this.state.t, data: data || null }); }
  drainEvents(fn) {
    const e = this.events;
    for (let i = 0; i < e.length; i++) fn(e[i]);
    e.length = 0;
  }

  // ------------------------------------------------------------------ one step
  step(controls) {
    if (this.over) return;
    const s = this.state, v = this.veh, c = controls || EMPTY, dt = DT, R = this.rules;
    this.savePrev();
    this.tick++;

    if (s.phase === PHASE.STOPPED) {
      s.t += dt; s.speedbrakeCmd = 0; s.speedbrake = approach(s.speedbrake, 0, FEEL.speedbrakeClose * dt);
      s.buffet = 0; s.accelX = 0; s.brake = unit(c.brake);
      if (s.t - this.stopT > RULES.stopHold) this.over = true;
      return;
    }

    // --- pilot inputs, sanitised: anything that is not a finite number is a centred stick
    const auto = c.autopilot === true;
    s.autopilot = auto; s.clock = auto && c.clock === true && s.phase === PHASE.TAEM;
    if (auto && !s.clock && (s.mach < 1 || s.wowMain)) this.record.autopilotUsed = true; // supersonic it is how the real ones were flown
    const inP = axis(c.pitch), inR = axis(c.roll), inY = axis(c.yaw);
    let brake = unit(c.brake);
    if (c.gear === true || c.gear === 1) this.lowerGear();
    if ((c.chute === true || c.chute === 1) && !this.chuteCmd) this.chuteCmd = true;

    // --- air
    const air = isa(s.pos.y + this.elevation, this.atm.air);
    this.atm.step(dt, s.radAlt, s.tas, s.wind);
    v.airData(s, air);
    this.fail.step(this);

    // --- guidance
    const G = this.guid;
    if (this.fail.bias) { G.biasX = this.fail.bias; G.biasGain = smoothstep(930, 1230, s.pos.y); }
    G.helping = R.pull > 0 && !auto;
    if (!s.wowMain || G.fresh) G.update(s, dt); else this.groundGuidance(dt);

    // --- who flies
    const cmd = this.cmd;
    cmd.pitch = inP; cmd.roll = inR; cmd.yaw = inY; cmd.pitchRate = 0; cmd.rollRate = 0; cmd.trim = false;
    const wow = this.contact.wow, onGround = s.wowMain;
    let steer = clamp(inR + inY, -1, 1);
    const auth = Math.min(1.1, s.qbar / 14588 * 1.16 / (s.qbar / 14588 + 0.16));
    this.handP = auto ? 0 : inP; this.pedal = 0; this.foot = 0;
    if (this.slideT < 0) { const i = this.pushN++ % PUSH_LOG, was = this.pushLog[i]; this.pushLog[i] = this.handP; this.pushSum += this.pushLog[i] - was; }
    if (!onGround) {
      if (auto || R.pull > 0) this.ap.solve(s, G, v);
      if (auto) {
        const cp = Math.max(0.45, Math.cos(v.phi)), pr = this.ap.pitchRate;
        cmd.pitch = Autopilot.stickFor(pr / ((pr > 0 ? FEEL.pitchUp : FEEL.pitchDown) * auth * cp));
        cmd.roll = Autopilot.stickFor(this.ap.rollRate / (FEEL.roll * auth));
        cmd.yaw = 0;
        if (s.pos.y < GUID.gearAlt) this.lowerGear();
        this.apPitch = cmd.pitch; this.apRoll = cmd.roll; this.handT = RULES.handover;
      } else if (R.pull > 0) {
        // Cadet: a gentle hand on the stick that lets go as soon as the pilot moves it.
        // It gets firmer in the last 200 ft, where a beginner has the least time to think.
        const low = smoothstep(70, 25, s.radAlt), pull = R.pull + (R.pullLow - R.pull) * low;
        const kp = pull * clamp(1 - Math.abs(inP) / 0.3, 0, 1), kr = R.pullRoll * clamp(1 - Math.abs(inR) / 0.3, 0, 1);
        cmd.pitchRate = clamp(this.ap.pitchRate * kp, -R.pullMax, R.pullMax * (1 + low));
        // And it refuses to push the nose down into a sink rate that could not be arrested any more.
        if (inP < 0 && s.radAlt < 40) cmd.pitch = inP * clamp((1.6 + s.radAlt * 0.24 + s.vs) / 1.2, 0, 1);
        cmd.rollRate = clamp(this.ap.rollRate * kr, -R.rollMax, R.rollMax);   // quick enough to stay on the cone: the turn does not wait
        if (s.radAlt < R.autoGearM) this.lowerGear();
      }
      // More than a skip is flying again. Hanging a hand's breadth over the runway is not, however long the headwind holds her there.
      if (this.record.td) { if (this.airT > 1 && this.daylight) { this.derot = false; this.pushT = 0; } else this.latch(this.handP); }
      if (!auto && this.handT > 0) {
        const k = this.handT / RULES.handover; this.handT -= dt;
        cmd.pitch += (this.apPitch - cmd.pitch) * k; cmd.roll += (this.apRoll - cmd.roll) * k;
      }
    } else {
      const help = auto || R.autoRollout;
      this.foot = auto ? 0 : brake;
      if (help) {
        if (auto || Math.abs(steer) < 0.05) steer = this.autoSteer();
        if (s.eas < RULES.chuteEas && s.t - this.tdT > 0.8) this.chuteCmd = true;
        brake = Math.max(brake, this.autoBrake());
        if (this.contact.brakeHeat > RULES.coolHeat && s.gs > GROUND.brakeCool) brake = Math.min(brake, RULES.coolBrake);
      }
      // Rudder and nose wheel answer to one steering command: fast, the rudder does the work, slow, the tyres.
      cmd.yaw = steer; this.handT = 0;
      if (auto) { cmd.pitch = 0; cmd.roll = 0; }
      this.derotate(cmd, auto ? 0 : inP, help, dt);
      this.pedal = brake;
      this.crawl = s.wowNose && s.gs < RULES.crawlGs ? Math.min(1, this.crawl + dt / RULES.crawlRamp) : 0;
      brake = Math.max(brake, RULES.crawlBrake * this.crawl);
      this.footShare = brake > this.pedal ? this.pedal / brake : 1;
    }

    // --- actuators
    // The commander level pays extra for flying the speedbrake by hand, so it never gets the automatic one: asking for it just
    // leaves the boards where they are (and opens them once the wheels are down).
    const hand = this.assist === 'commander' && !auto;
    if (hand && c.speedbrakeAuto !== false) { s.speedbrakeAuto = false; if (onGround) s.speedbrakeCmd = 1; }
    else if (hand || c.speedbrakeAuto === false && !auto) {
      // Taking the boards over is not flying them: they count as the pilot's from the first time he moves them away from where the computer left them.
      const to = unit(c.speedbrake); if (to !== s.speedbrakeCmd) this.boards = true;
      s.speedbrakeAuto = false; s.speedbrakeCmd = to;
    } else { s.speedbrakeAuto = true; s.speedbrakeCmd = s.guid.sbAuto; this.boards = false; }
    const sbTarget = this.fail.jam >= 0 ? this.fail.jam : s.speedbrakeCmd;
    s.speedbrake = approach(s.speedbrake, sbTarget, (sbTarget > s.speedbrake ? FEEL.speedbrakeOpen * (onGround ? 3 : 1) : FEEL.speedbrakeClose) * v.hyd * dt);
    if (this.gearCmd && s.gear === GEAR.TRANSIT) {
      s.gearPos = Math.min(1, s.gearPos + dt / (FEEL.gearTime * this.fail.gearFactor));
      if (s.gearPos >= 1) { s.gear = GEAR.DOWN; this.emit(EV.GEAR_LOCKED); }
    }
    s.bodyFlap = clamp(0.25 - s.mach * 0.2, -0.5, 0.25);

    // --- forces and moments
    v.control(s, cmd, dt, onGround ? Math.max(0.15, wow) : 0, this.atm.rollGust);
    v.forces(s, dt);
    this.updateGround(dt);
    const surf = s.radAlt < 40 || onGround ? this.ground.surfaceAt(s.pos.x, s.pos.z) : s.surface;
    s.surface = surf;
    const props = this.runwaySand(surf) ? surfaceProps(SURFACE.LAKEBED) : surfaceProps(surf);
    if (this.pedal > 0.05 && onGround) { this.fail.onBrake(this); this.contact.asymBrake = this.fail.brakeSide; }
    const vyIn = s.vel.y - this.ghDot; this.vyWorld = s.vel.y;
    const touching = this.slideT < 0 && this.contact.solve(s, v, this.gh, this.ghDot, props, steer, brake, dt);
    this.updateChute(dt);
    if (this.slideT >= 0) this.bellySlide(dt);

    // --- integrate (semi-implicit)
    const nzx = v.ax, nzy = v.ay + G0, nzz = v.az;
    v.nzTot = (nzx * v.ux + nzy * v.uy + nzz * v.uz) / G0;
    s.vel.x += v.ax * dt; s.vel.y += v.ay * dt; s.vel.z += v.az * dt;
    s.pos.x += s.vel.x * dt; s.pos.y += s.vel.y * dt; s.pos.z += s.vel.z * dt;
    v.integrateAttitude(dt);
    s.t += dt;

    // A numerical accident must never reach the screen: restore the last good frame and end the run.
    const sum = s.pos.x + s.pos.y + s.pos.z + s.vel.x + s.vel.y + s.vel.z + v.theta + v.phi + v.psi + v.thetaDot + v.phiDot + v.psiDot + s.eas;
    if (sum - sum !== 0) { this.restorePrev(); this.crash('OUT_OF_BOUNDS'); return; }

    this.derive(false);
    this.handleContact(touching, vyIn, surf, props);
    if (this.over) return;
    this.checkLimits();
    if (this.over) return;
    this.updatePhase();
    this.bookkeeping();
    if ((this.tick & 7) === 0) this.checkCaution();
    this.checkStop();
  }

  /**
   * Mains down, nose up: lowering it is the pilot's job on "pilot" and "commander"; if nobody does it, it falls when the elevons give up.
   * Crews did it with a beep trim switch, so one push starts the nose down at a steady rate and it keeps coming until the wheel is
   * down. Pulling stops it, a new push starts it again, leaning on the stick makes it come down faster than is good for it.
   */
  derotate(cmd, inP, help, dt) {
    const s = this.state;
    this.latch(inP);
    if (help && Math.abs(inP) < 0.05 && s.eas < RULES.derotateEas) this.derot = true;
    this.haste += (clamp(-2 * inP - 1, 0, 1) - this.haste) * Math.min(1, dt / RULES.derotateHaste);
    if (!this.derot || s.wowNose) return;
    cmd.pitch = 0; cmd.pitchRate = RULES.derotateRate + (RULES.derotateFast - RULES.derotateRate) * this.haste;
    cmd.trim = true;
  }
  /** Also listens while she skips along the runway: the push that starts the nose down must not get lost between two contacts. */
  latch(inP) {
    this.pullT = inP > RULES.derotatePull ? this.pullT + DT : 0;
    if (inP > -RULES.derotateEase) this.pushT = 0; else if (inP < -RULES.derotatePush) this.pushT += DT;
    if (this.pullT > RULES.derotateDwell) this.derot = false;
    else if (inP < -RULES.derotateFirm || this.pushT > RULES.derotateDwell) this.derot = true;
  }

  lowerGear() {
    if (this.gearCmd) return;
    this.gearCmd = true;
    const s = this.state;
    s.gear = GEAR.TRANSIT;
    this.record.gear = { t: s.t, alt: s.radAlt, eas: s.eas };
    this.emit(EV.GEAR_MOVING);
    this.fail.onGear(this);
  }

  updateGround(dt) {
    const s = this.state;
    // High up the terrain height only feeds a readout: sample it rarely.
    if (s.pos.y > 1200 && (this.tick & 15) !== 0) return;
    const h = this.ground.heightAt(s.pos.x, s.pos.z);
    this.ghPrev = this.gh;
    this.gh = h - h === 0 ? h : 0;
    this.ghDot = s.pos.y > 1200 ? 0 : clamp((this.gh - this.ghPrev) / dt, -60, 60);
  }

  /** White Sands and the Edwards lakebed have prepared runways that report a natural surface: hard and smooth when on them. */
  runwaySand(surf) {
    if (surf !== SURFACE.SAND) return false;
    return this.onRunway();
  }
  onRunway() {
    const s = this.state, d = -s.pos.z;
    return Math.abs(s.pos.x) <= this.rwHalf + 1 && d >= -this.rwOver && d <= this.rwLength + this.rwOver;
  }

  updateChute(dt) {
    const s = this.state;
    if (this.chuteCmd && s.chute === CHUTE.STOWED && this.chuteFitted && s.wowMain && s.eas < GROUND.chuteMax && s.gs > GROUND.chuteMin) {
      if (this.fail.onChute(this)) { s.chute = CHUTE.FAILED; this.emit(EV.CHUTE_FAIL); }
      else {
        s.chute = CHUTE.REEFED; this.contact.chuteT = 0;
        this.record.chute = { t: s.t, eas: s.eas };
        this.emit(EV.CHUTE_DEPLOY);
      }
    }
    const e = this.contact.chute(s, this.veh, dt);
    if (e === 2) this.emit(EV.CHUTE_FULL); else if (e === 3) this.emit(EV.CHUTE_JETT);
  }

  /** On the ground the diamond has nothing left to say; keep the numbers alive for the HUD and the map. */
  groundGuidance() {
    const s = this.state, g = s.guid;
    g.gammaCmd = 0; g.trackCmd = -Math.atan(clamp(s.pos.x / Math.max(120, s.gs * 3), -0.1, 0.1)); g.bankCmd = 0;
    g.hRef = 0; g.hErr = s.pos.y; g.xtrack = s.pos.x; g.rangeToGo = s.pos.z; g.toTurn = 0; g.sbAuto = 1; g.flareCue = 1; g.energy = 0; g.gammaRef = 0;
    g.hac.active = false;
  }

  autoSteer() {
    const s = this.state, V = s.gs > 12 ? s.gs : 12;
    const want = clamp(-s.pos.x / (V * 3.0), -5 * RAD, 5 * RAD);
    const r = 1.1 * wrapPi(want - s.track) + 0.5 * wrapPi(want - s.hdg) - 0.25 * this.veh.psiDot;
    const top = Math.min(GROUND.steerG * G0 / V, V / 14) * this.contact.steerShare();
    return clamp(r / Math.max(0.01, top), -1, 1);
  }

  /** Brakes as a crew would use them: after the nose is down and below ~125 kt, earlier and harder only when the runway is short. */
  autoBrake() {
    const s = this.state, left = this.rwLength + this.rwOver * 0.5 + s.pos.z - 180;
    const need = s.gs * s.gs / (2 * Math.max(40, left)) / (GROUND.brakeG * G0);     // fraction of full braking that just fits
    if (need > 0.62 && s.gs < 175 * KT2MS) return clamp(need * 1.1, 0, 1);
    if (!s.wowNose || s.gs > RULES.brakeGs) return 0;
    return clamp(Math.max(s.gs < 40 * KT2MS ? 0.35 : 0.5, need * 1.15), 0, 1);
  }

  // ------------------------------------------------------------------ derived quantities
  derive(first) {
    const s = this.state, v = this.veh;
    const vx = s.vel.x, vy = s.vel.y, vz = s.vel.z, vh = Math.sqrt(vx * vx + vz * vz);
    s.gs = vh; s.vs = vy; s.alt = s.pos.y;
    s.radAlt = Math.max(0, s.pos.y - this.gh);
    if (vh > 0.5 || Math.abs(vy) > 0.5) s.gamma = Math.atan2(vy, vh);
    if (s.wowMain && vh < 60) s.gamma *= smoothstep(2, 40, vh);               // strut rebound at walking pace is not a flight path
    if (vh > 3) s.track = Math.atan2(vx, -vz); else s.track = v.psi;
    v.publish(s);
    if (first) { s.nz = Math.cos(s.gamma) / Math.max(0.3, Math.cos(v.phi)); this.gsPrev = vh; return; }
    s.nz += (clamp(v.nzTot, -3, 6) - s.nz) * Math.min(1, DT / 0.06);
    s.accelX += ((vh - this.gsPrev) / DT - s.accelX) * Math.min(1, DT / 0.25);
    this.gsPrev = vh;
    // Shake: transonic buffet, high alpha, speedbrake in fast air, wheels on the ground.
    const m = s.mach, tr = m > 0.86 && m < 1.12 ? 1 - Math.abs(m - 0.98) / 0.14 : 0;
    let b = 0.55 * (tr > 0 ? tr : 0) + 0.8 * smoothstep(12.5 * RAD, 17 * RAD, s.alpha) + 0.16 * s.speedbrake * Math.min(1, s.qbar / 15000) + 0.35 * smoothstep(15500, 24000, s.qbar);
    if (s.wowMain) b = 0.10 + 0.55 * smoothstep(5, 95, vh) * (surfaceProps(s.surface).rough > 0.05 ? 1.7 : 0.75) + 0.12 * this.contact.blown;
    if (this.slideT >= 0) b = 1;
    s.buffet += (clamp(b, 0, 1) - s.buffet) * Math.min(1, DT / 0.12);
  }

  // ------------------------------------------------------------------ touching things
  sinkLimit(props) {
    const k = clamp((this.veh.mass - RULES.sinkLightKg) / (RULES.sinkHeavyKg - RULES.sinkLightKg), 0, 1);
    return RULES.sinkMax * (1 - (1 - RULES.sinkHeavyFactor) * k) * this.rules.limits * props.sink;
  }

  handleContact(touching, vyIn, surf, props) {
    const s = this.state, v = this.veh, rec = this.record, y = s.pos.y - this.gh, K = this.rules.limits;
    // Limits look at the speed into the ground (vyIn, a rising slope counts); the record says how fast she really came down.
    const fall = -this.vyWorld;
    s.scrape = this.slideT >= 0 ? 1 : 0;
    if (!touching && this.contact.nN === 0 && this.slideT < 0) { this.freeT = s.t; this.freeSink = -s.vel.y; this.freeGs = s.gs; }
    if (y > 45) { this.airT += DT; this.touching = false; s.wowMain = false; s.wowNose = false; return; }

    // Trees stand taller than wheels.
    if (surf === SURFACE.TREES && y < 9) return this.crash('TREES');
    if (surf === SURFACE.WATER && y < 0.3) return this.crash('WATER');

    // Belly, when the wheels are not there.
    const locked = s.gearPos > 0.98;
    if (!locked && this.slideT < 0) {
      const belly = y + VEHICLE.bellyClear - 9 * Math.max(0, Math.sin(v.theta - 2 * RAD));
      if (belly <= 0) {
        const sink = -vyIn;
        if (sink > RULES.steep) return this.crash(this.onRunway() ? 'HARD_LANDING' : 'TERRAIN', fall);
        // Slide for a moment, sparks and all, then the instructor freezes it.
        this.slideT = 0; this.slideSink = fall; s.radAlt = 0;
        return;
      }
    }

    const st = Math.sin(v.theta), ct = Math.cos(v.theta), sf = Math.abs(Math.sin(v.phi));
    // Wingtips
    if (y + 3.2 - 5 * st - VEHICLE.span / 2 * sf < 0) return this.crash(-vyIn < RULES.steep ? 'WING_STRIKE' : this.onRunway() ? 'HARD_LANDING' : 'TERRAIN', fall);
    // Aft body
    const tail = locked ? tailReach(v.theta) - y : 0;
    if (tail > 0) {
      s.scrape = clamp(0.3 + tail * 2, 0, 1);
      if (tail > rec.tailScrape) { rec.tailScrape = tail; rec.tailPitch = v.theta; rec.tailTouch = rec.bounces; }
      if (tail > 0.5 * K || (tail > 0.02 && -vyIn > 3.2 * K)) return this.crash('TAIL_STRIKE', fall);
      v.thetaDot -= (tail * 9 + Math.max(0, v.thetaDot) * 6) * DT;            // the runway pushes back
    }

    if (touching) {
      if (!this.touching) {
        const sink = Math.max(0, -vyIn), slip = Math.abs(this.contact.vRight), limit = this.sinkLimit(props);
        rec.hardest = Math.max(rec.hardest, sink);
        // Wheels that skim along a hand's breadth up are still landing: only daylight makes the next contact another touchdown.
        if (!rec.td || this.daylight) {
          const down = -s.pos.z, n = this.contacts++;
          if (n === 0) {
            rec.td = { t: s.t, downrange: down, lateral: s.pos.x, sink, eas: s.eas, gs: s.gs, pitch: v.theta, roll: v.phi, crab: wrapPi(v.psi - s.track), surface: surf };
            this.tdT = s.t;
          }
          this.emit(EV.TOUCHDOWN, { sink, eas: s.eas, downrange: down, lateral: s.pos.x, bounce: n });
        }
        if (sink > limit) return this.crash(sink > RULES.steep && !this.onRunway() ? 'TERRAIN' : 'HARD_LANDING', fall);
        if (surf !== SURFACE.WATER) {
          const e = (sink / limit) ** 4 + (slip / (RULES.slipMax * K)) ** 4;
          if (e > 1) return this.crash('GEAR_COLLAPSE', fall);
          if (v.theta < VEHICLE.sitPitch + 0.4 * RAD && sink > 1.6 * K) return this.crash('NOSE_COLLAPSE', fall);
          if (sink > 0.86 * limit) this.blowTyre(this.rng() < 0.5 ? -1 : 1, 'sink');
        }
        if (this.fail.onTouchdown(this)) this.blowTyre(this.fail.tyreSide, 'fault');
      }
      this.touching = true; this.airT = 0; s.wowMain = true; this.daylight = false;
    } else {
      this.airT += DT;
      if (this.touching && (this.airT > 0.30 || y > 0.35)) { this.touching = false; s.wowMain = false; }
      // Daylight under both wheels makes it a bounce, however slowly she came off.
      if (rec.td && !this.daylight && !this.touching && y - VEHICLE.track / 2 * sf > RULES.daylight && s.gs > 25) { this.daylight = true; rec.bounces++; this.emit(EV.BOUNCE); }
    }

    // Nose wheel
    const nose = this.contact.nN > 0;
    if (nose && !this.noseTouched) {
      const rate = v.thetaDot;
      this.noseTouched = true;
      rec.nose = { t: s.t, eas: s.eas, rate };
      this.emit(EV.NOSE_DOWN, { rate });
      if (-rate > RULES.noseRateMax * K) return this.crash('NOSE_COLLAPSE');
    }
    s.wowNose = nose && s.wowMain;
    if (nose) { v.thetaRef = v.theta; v.thetaCmd *= 0.9; }

    if (this.contact.damage > 1) return this.crash('GEAR_COLLAPSE');
    if (this.contact.brakeHeat > 1) { this.contact.brakeHeat = 0.15; this.blowTyre(this.rng() < 0.5 ? -1 : 1, 'brakes'); }
  }

  /** why: 'sink' | 'brakes' | 'fault' */
  blowTyre(side, why) {
    const s = this.state, c = this.contact;
    if (s.tireBlown >= 4) return;
    s.tireBlown++; this.record.tireBlown = s.tireBlown; this.record.tyreWhy[why]++;
    c.pullSide = c.blown === 0 ? side : clamp((c.pullSide * c.blown + side) / (c.blown + 1), -1, 1);
    c.blown++;
    this.emit(EV.TIRE_BLOWN);
  }

  bellySlide(dt) {
    const s = this.state, v = this.veh;
    this.slideT += dt;
    // Resting on whatever is lowest: first the tail, then, as the nose comes down, the whole belly. Friction does the rest.
    const rest = this.gh - VEHICLE.bellyRest + 9 * Math.max(0, Math.sin(v.theta - 2 * RAD));
    v.ay = 0; s.vel.y = clamp((rest - s.pos.y) * 8, -3, 1);
    const V = s.gs > 1 ? s.gs : 1, a = GROUND.scrapeMu * G0;
    v.ax -= a * s.vel.x / V; v.az -= a * s.vel.z / V;
    v.thetaAcc += (-2 * RAD - v.theta) * 6 - v.thetaDot * 4;
    v.phiAcc += -v.phi * 8 - v.phiDot * 4;
    if (this.slideT > 1.3) this.crash('GEAR_UP', this.slideSink);
  }

  checkLimits() {
    const s = this.state, p = s.pos;
    if (!s.wowMain) {
      // Overspeed and overstress are judged on sustained values so a gust cannot end a run.
      if (s.eas > RULES.overspeed) { this.overspeedT += DT; if (this.overspeedT > RULES.overspeedTime || s.eas > RULES.overspeedNow) return this.crash('OVERSPEED'); } else this.overspeedT = 0;
      if (s.nz > RULES.nzBreak) { this.nzT += DT; if (this.nzT > RULES.nzTime) return this.crash('OVERSTRESS'); } else this.nzT = 0;
    }
    if (s.radAlt < 220 && (this.tick & 3) === 0 && this.ground.hitsStructure) {
      if (this.ground.hitsStructure(p.x, p.y, p.z, 9)) return this.crash('STRUCTURE');
    }
    if (p.y < this.gh - 30) return this.crash('TERRAIN', -s.vel.y);
    if ((this.tick & 31) === 0) {
      const lim = this.startDist + RULES.boundsMargin;
      if (p.x * p.x + p.z * p.z > lim * lim || p.y > 45000 || s.t > RULES.maxFlight) return this.crash('OUT_OF_BOUNDS');
    }
  }

  crash(reason, sink) {
    if (this.over) return;
    const s = this.state, r = this.record;
    let down = sink === undefined ? -s.vel.y : sink, gs = s.gs;
    // Nose first, the nose leg has taken the edge off the fall by the time anything breaks. What counts is how she came down before it touched.
    if (s.t - this.freeT < RULES.impactS && this.freeSink > down) { down = this.freeSink; gs = this.freeGs; }
    r.crash = { reason, t: s.t, x: s.pos.x, z: s.pos.z, sink: Math.max(0, down), eas: s.eas, gamma: Math.atan2(-down, gs), roll: this.veh.phi, push: this.pushSum / clamp(this.pushN, 1, PUSH_LOG) };
    r.outcome = 'crash';
    if (r.hardest < r.crash.sink && r.td) r.hardest = r.crash.sink;
    this.finishStats();
    this.setPhase(PHASE.CRASHED);
    this.emit(EV.CRASH, { reason });
    this.over = true;
  }

  // ------------------------------------------------------------------ phases, calls, statistics
  setPhase(to) {
    const s = this.state;
    if (PHASE_ORDER[to] <= PHASE_ORDER[s.phase]) return;
    const from = s.phase;
    s.phase = to;
    this.emit(EV.PHASE, { from, to });
  }

  updatePhase() {
    const s = this.state, G = this.guid, g = s.guid, h = s.pos.y;
    if (s.wowMain) return this.setPhase(PHASE.ROLLOUT);
    if (PHASE_ORDER[s.phase] >= 7) return;
    if (G.mode === MODE.HAC && s.phase === PHASE.TAEM) { this.setPhase(PHASE.HAC); this.emit(EV.HAC_START); }
    if (G.mode === MODE.HAC || G.mode === MODE.FINAL) {
      if (!this.hac180 && G.psi < Math.PI) { this.hac180 = true; if (G.mode === MODE.HAC) this.emit(EV.HAC_180); }
      if (!this.hac90 && G.psi < Math.PI / 2) { this.hac90 = true; if (G.mode === MODE.HAC) this.emit(EV.HAC_90); }
      if (PHASE_ORDER[s.phase] < 2 && (G.mode === MODE.FINAL || G.psi < 36 * RAD)) this.setPhase(PHASE.PREFINAL);
    }
    if (G.mode !== MODE.FINAL) { if (h > 500) return; }
    const z = g.rangeToGo;
    if (PHASE_ORDER[s.phase] < 3 && ((Math.abs(g.xtrack) < 120 && Math.abs(s.track - g.trackCmd) < 5 * RAD && Math.abs(s.roll) < 12 * RAD) || h < 1500)) this.setPhase(PHASE.OGS);
    if (z <= G.sPre + s.gs * 0.4 || h < 520) this.setPhase(PHASE.PREFLARE);
    if (PHASE_ORDER[s.phase] >= 4 && (z <= G.sIgs || h < 33)) this.setPhase(PHASE.IGS);
    if (s.radAlt < 50 * FT2M) this.setPhase(PHASE.FLARE);
  }

  bookkeeping() {
    const s = this.state, r = this.record, g = s.guid;
    if (s.nz > r.maxNz && !s.wowMain) r.maxNz = s.nz;                        // pulled, not thumped
    if (s.eas > r.maxEas) r.maxEas = s.eas;
    if (s.alpha > r.maxAlpha && !s.wowMain) r.maxAlpha = s.alpha;
    if (s.wowMain && this.pedal > 0.05) r.maxBrakeDecel = Math.max(r.maxBrakeDecel, this.contact.brakeDec * this.footShare);
    if (this.foot > RULES.brakeFastPedal && s.gs > RULES.brakeFastGs) r.brakeFast += DT;
    if (r.td) r.skipHigh = Math.max(r.skipHigh, s.radAlt - VEHICLE.track / 2 * Math.abs(Math.sin(s.roll)));
    if (s.phase === PHASE.OGS) {
      // A mission that starts off the glideslope gives the pilot time to find it; whoever never does is judged on all of it.
      if (this.ogsOpen > 0 && (Math.abs(g.hErr) < RULES.captureM || s.t > this.ogsOpen)) this.ogsOpen = this.ogsSum = this.ogsKtSum = this.ogsHandN = this.ogsN = 0;
      const dv = s.eas - g.easRef;
      this.ogsSum += g.hErr * g.hErr; this.ogsKtSum += dv * dv; this.ogsN++;
      if (this.boards) this.ogsHandN++;
      // Sideways likewise, whether the offset comes from the start or from the turn onto final. With a biased diamond anything between it and the real centreline is right.
      const a = g.xtrack, b = a + this.guid.biasX * this.guid.biasGain, x = a * b < 0 ? 0 : Math.min(Math.abs(a), Math.abs(b));
      if (this.ogsXOpen < 0) this.ogsXOpen = x < RULES.captureX ? 0 : s.t + RULES.captureS + x / RULES.captureRate;
      if (this.ogsXOpen > 0 && (x < RULES.captureX || s.t > this.ogsXOpen)) this.ogsXOpen = this.ogsXSum = this.ogsXN = 0;
      this.ogsXSum += x * x; this.ogsXN++;
    }
    if (s.mach < 1) r.slowed = true;
    if (s.phase !== PHASE.TAEM && !s.wowMain) { this.swung += wrapPi(s.track - this.trackWas); r.turned = Math.max(r.turned, Math.abs(this.swung)); } this.trackWas = s.track;
    if (this.boards && !r.td && s.speedbrake > RULES.handOpen && g.energy < RULES.handLoses) r.handOpen += DT;
    if (this.guid.far && (s.phase === PHASE.TAEM || s.phase === PHASE.HAC)) this.watchHeight();
    if (s.phase === PHASE.HAC) { this.hacSum += g.xtrack * g.xtrack; this.hacN++; }
    if (this.wasSuper && s.mach < 1) { this.wasSuper = false; this.emit(EV.MACH1); }
    if (!s.wowMain) {
      if (!r.td && s.radAlt < RULES.handPullM && Math.abs(this.handP) > RULES.handLow) { r.handsPull += DT; if (s.radAlt < RULES.handLowM) r.handsLow += DT; }
      const ft = (s.pos.y > 400 ? s.pos.y : s.radAlt) * M2FT;
      while (this.altIdx < ALT_CALLS.length && ft <= ALT_CALLS[this.altIdx]) {
        const n = ALT_CALLS[this.altIdx++];
        if (this.altIdx >= ALT_CALLS.length || ft > ALT_CALLS[this.altIdx]) this.emit(EV.ALT_CALL, { ft: n });
      }
    } else {
      const kt = s.gs / KT2MS;
      while (this.spdIdx < SPEED_CALLS.length && kt <= SPEED_CALLS[this.spdIdx]) this.emit(EV.SPEED_CALL, { kt: SPEED_CALLS[this.spdIdx++] });
      const off = !this.onRunway();
      if (off && !this.offRunway) this.emit(EV.OFF_RUNWAY, { surface: s.surface });
      this.offRunway = off;
      if (off) {
        const o = r.off || (r.off = { t: 0, max: 0 }), d = -s.pos.z;
        o.t += DT; o.max = Math.max(o.max, Math.abs(s.pos.x) - this.rwHalf, -this.rwOver - d, d - this.rwLength - this.rwOver);
      }
    }
  }

  /** Far out: where the height was lost, for the card. Nobody who comes down short six minutes later remembers it. */
  watchHeight() {
    const s = this.state, r = this.record, L = this.low, n = Math.floor(s.t / BANK_EACH), i = n % BANK_LOG, bank = Math.abs(s.roll);
    if (n !== this.bankN) { this.bankN = n; this.bankLog[i] = 0; } if (bank > this.bankLog[i]) this.bankLog[i] = bank;
    if (s.guid.energy > RULES.spentAt) { L.t = 0; if (r.spent && s.guid.energy > RULES.spentOver) r.spent = null; return; }
    if (L.t === 0) { L.alt = s.pos.y; L.mach = s.mach; L.bank = 0; for (let k = 0; k < BANK_LOG; k++) L.bank = Math.max(L.bank, this.bankLog[k]); }
    L.t += DT; if (!r.spent && L.t > RULES.spentFor) r.spent = { alt: L.alt, mach: L.mach, bank: L.bank };
  }

  finishStats() {
    const r = this.record;
    r.ogsErr = this.ogsN ? Math.sqrt(this.ogsSum / this.ogsN) : 0;
    r.ogsKtErr = this.ogsN ? Math.sqrt(this.ogsKtSum / this.ogsN) : 0;
    r.ogsHand = this.ogsN ? this.ogsHandN / this.ogsN : 0;
    r.ogsXErr = this.ogsXN ? Math.sqrt(this.ogsXSum / this.ogsXN) : 0;
    r.hacErr = this.hacN ? Math.sqrt(this.hacSum / this.hacN) : 0;
  }

  /** The most urgent thing first: what ends the run in seconds before what can wait until the wheels are needed. */
  checkCaution() {
    const s = this.state, h = s.radAlt, kt = s.eas / KT2MS;
    let c = '';
    if (s.wowMain) c = '';
    else if (h >= 30 && h < 900 && h < s.tas * s.tas / (0.55 * G0) * (1 - Math.cos(s.gamma)) && s.gamma < 0) c = 'PULL UP'; // height a brisk 1.5 g pull needs
    else if (h < 30 && s.vs < -(3.2 + h * 0.14)) c = 'SINK RATE';
    else if (h < 14 && this.tailGap() < RULES.tailNear) c = 'TAIL SCRAPE';
    else if (h < 90 && !this.gearCmd) c = 'GEAR';
    else if (Math.abs(s.roll) > (h < 60 ? 9 : h < 300 ? 28 : 61) * RAD) c = 'BANK';
    else if (kt > 338 || (kt < 178 && h > 4 && s.mach < 0.9)) c = 'SPEED';
    else if (s.guid.energy < -0.62 && h > 60) c = 'LOW ENERGY';
    if (c === s.caution) return;
    s.caution = c;
    if (c && !(s.t - this.cautionLast[c] < 4)) { this.cautionLast[c] = s.t; this.emit(EV.CAUTION, { code: c }); }
  }

  /** Air between the aft body and the runway, m: the smaller of now and half a second ahead at this pitch rate and sink. The wheels hold her up. */
  tailGap() {
    const s = this.state, v = this.veh, t = RULES.tailAhead;
    return Math.min(s.radAlt - tailReach(v.theta), Math.max(0, s.radAlt + s.vs * t) - tailReach(v.theta + v.thetaDot * t));
  }

  checkStop() {
    const s = this.state;
    if (!s.wowMain) { this.stillT = 0; return; }
    const long = s.t - this.tdT > RULES.maxRollout;
    if (s.gs < 0.35 || long) this.stillT += DT; else this.stillT = 0;
    if (this.stillT < 0.25) return;
    const r = this.record, v = this.veh;
    s.vel.x = s.vel.y = s.vel.z = 0; s.gs = 0; s.vs = 0; s.gamma = 0; s.wheelSpeed = 0; s.accelX = 0;
    v.thetaDot = v.phiDot = v.psiDot = 0; s.p = s.q = s.r = 0;
    r.stop = { t: s.t, downrange: -s.pos.z, lateral: s.pos.x, rollout: r.td ? -s.pos.z - r.td.downrange : 0, surface: s.surface };
    r.outcome = this.onRunway() ? 'landed' : 'excursion';
    this.finishStats();
    this.stopT = s.t;
    this.setPhase(PHASE.STOPPED);
    this.emit(EV.WHEELS_STOP);
  }

  // ------------------------------------------------------------------ interpolation for rendering
  savePrev() {
    const p = this.prev, s = this.state;
    p.x = s.pos.x; p.y = s.pos.y; p.z = s.pos.z; p.vx = s.vel.x; p.vy = s.vel.y; p.vz = s.vel.z;
    p.qx = s.quat.x; p.qy = s.quat.y; p.qz = s.quat.z; p.qw = s.quat.w;
    p.th = this.veh.theta; p.ph = this.veh.phi; p.ps = this.veh.psi;
  }
  restorePrev() {
    const p = this.prev, s = this.state, v = this.veh;
    s.pos.x = p.x; s.pos.y = p.y; s.pos.z = p.z; s.vel.x = p.vx; s.vel.y = p.vy; s.vel.z = p.vz;
    v.theta = p.th; v.phi = p.ph; v.psi = p.ps; v.thetaDot = v.phiDot = v.psiDot = 0;
    s.nz = num(s.nz, 1); s.eas = num(s.eas, 0); s.accelX = num(s.accelX, 0); s.alpha = num(s.alpha, 0); s.beta = num(s.beta, 0);
    v.publish(s);
  }

  /** Blend previous -> current step by alpha (0..1) into `out` (another view state). Everything else is copied. */
  interp(alpha, out) {
    const s = this.state, p = this.prev, a = this.over ? 1 : clamp(num(alpha, 1), 0, 1), b = 1 - a;
    copyState(s, out);
    out.pos.x = p.x * b + s.pos.x * a; out.pos.y = p.y * b + s.pos.y * a; out.pos.z = p.z * b + s.pos.z * a;
    const d = p.qx * s.quat.x + p.qy * s.quat.y + p.qz * s.quat.z + p.qw * s.quat.w, k = d < 0 ? -b : b;
    const x = p.qx * k + s.quat.x * a, y = p.qy * k + s.quat.y * a, z = p.qz * k + s.quat.z * a, w = p.qw * k + s.quat.w * a;
    const n = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    out.quat.x = x * n; out.quat.y = y * n; out.quat.z = z * n; out.quat.w = w * n;
    out.t = s.t - DT * b;
    out.alt = s.alt - s.vel.y * DT * b; out.radAlt = Math.max(0, s.radAlt - s.vel.y * DT * b);
    return out;
  }
}

const EMPTY = Object.freeze({ speedbrakeAuto: true });

/** Field-by-field copy between two view states without allocating. */
export function copyState(a, b) {
  b.t = a.t; b.phase = a.phase;
  copy3(a.pos, b.pos); copy3(a.vel, b.vel); copy3(a.wind, b.wind);
  b.quat.x = a.quat.x; b.quat.y = a.quat.y; b.quat.z = a.quat.z; b.quat.w = a.quat.w;
  b.pitch = a.pitch; b.roll = a.roll; b.hdg = a.hdg; b.p = a.p; b.q = a.q; b.r = a.r; b.alpha = a.alpha; b.beta = a.beta;
  b.gamma = a.gamma; b.track = a.track; b.eas = a.eas; b.tas = a.tas; b.gs = a.gs; b.mach = a.mach; b.qbar = a.qbar; b.rho = a.rho;
  b.nz = a.nz; b.accelX = a.accelX; b.alt = a.alt; b.radAlt = a.radAlt; b.vs = a.vs;
  b.speedbrake = a.speedbrake; b.speedbrakeCmd = a.speedbrakeCmd; b.speedbrakeAuto = a.speedbrakeAuto;
  b.elevon = a.elevon; b.aileron = a.aileron; b.rudder = a.rudder; b.bodyFlap = a.bodyFlap;
  b.gear = a.gear; b.gearPos = a.gearPos; b.strutL = a.strutL; b.strutR = a.strutR; b.strutN = a.strutN; b.wheelSpeed = a.wheelSpeed;
  b.chute = a.chute; b.chutePos = a.chutePos; b.brake = a.brake; b.tireBlown = a.tireBlown;
  b.wowMain = a.wowMain; b.wowNose = a.wowNose; b.surface = a.surface; b.buffet = a.buffet;
  b.autopilot = a.autopilot; b.clock = a.clock; b.caution = a.caution; b.failures = a.failures; b.scrape = a.scrape;
  const g = a.guid, o = b.guid;
  o.gammaCmd = g.gammaCmd; o.trackCmd = g.trackCmd; o.bankCmd = g.bankCmd; o.hRef = g.hRef; o.hErr = g.hErr; o.gammaRef = g.gammaRef;
  o.xtrack = g.xtrack; o.rangeToGo = g.rangeToGo; o.toTurn = g.toTurn; o.easRef = g.easRef; o.sbAuto = g.sbAuto; o.energy = g.energy; o.sTurn = g.sTurn; o.lost = g.lost; o.flareCue = g.flareCue;
  o.hac.active = g.hac.active; o.hac.x = g.hac.x; o.hac.z = g.hac.z; o.hac.r = g.hac.r; o.hac.dir = g.hac.dir; o.hac.turnRemaining = g.hac.turnRemaining;
  return b;
}
function copy3(a, b) { b.x = a.x; b.y = a.y; b.z = a.z; }
