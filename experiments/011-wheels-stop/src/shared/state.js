// THE CONTRACT. Everything that draws, sounds or scores reads one of these objects ("view state").
// The Sim owns one and mutates it in place (stable identity, no per-step allocation).
// Replay and ghost playback fill another one of the same shape, so consumers cannot tell the difference.
//
// World frame (identical to three.js): origin = landing-threshold centreline on the runway surface.
//   +x = right of centreline seen by a landing pilot, +y = up, -z = down the runway (direction of landing).
//   So "downrange past threshold" = -z, and an aircraft with identity quaternion points straight down the runway.
// Units: SI, radians. Angles: pitch + = nose up, roll + = right wing down, hdg/track + = clockwise from above,
//   measured RELATIVE to the runway heading (0 = aligned with the runway). gamma + = climbing.
import { KT2MS } from './units.js';

/** Flight phases in nominal order. Phase may be skipped but never goes backwards, except GO-around like re-entries of HAC which do not exist: gliders do not go around. */
export const PHASE = Object.freeze({
  TAEM: 'TAEM',         // energy management toward HAC tangency
  HAC: 'HAC',           // turning on the heading alignment cone
  PREFINAL: 'PREFINAL', // rolling out, acquiring the outer glideslope
  OGS: 'OGS',           // outer glideslope, ~20 deg / 300 KEAS
  PREFLARE: 'PREFLARE', // ~2000 ft, 1.3 g pull up to the inner glideslope
  IGS: 'IGS',           // 1.5 deg inner glideslope, bleeding speed
  FLARE: 'FLARE',       // final flare below ~50 ft
  ROLLOUT: 'ROLLOUT',   // main gear on the ground
  STOPPED: 'STOPPED',   // wheels stop
  CRASHED: 'CRASHED',   // "sim freeze": run terminated
});

export const GEAR = Object.freeze({ UP: 0, TRANSIT: 1, DOWN: 2, FAILED: 3 });
/** Above either of these the landing gear stays up, whoever asks for it. kt, Mach number. */
export const GEAR_LIMIT = { kt: 320, mach: 1 };
export const gearMayGo = (s) => s.eas <= GEAR_LIMIT.kt * KT2MS && s.mach <= GEAR_LIMIT.mach;
export const CHUTE = Object.freeze({ STOWED: 0, REEFED: 1, FULL: 2, JETTISONED: 3, FAILED: 4 });

export function createState() {
  return {
    t: 0,                         // s since run start
    phase: PHASE.OGS,
    // --- kinematics
    pos: { x: 0, y: 0, z: 0 },    // m. Reference point = midway between the main wheels at their uncompressed contact plane (sim/contact.js):
                                  //   pos.y - groundHeight == 0 with mains on the ground at landing attitude.
    vel: { x: 0, y: 0, z: 0 },    // m/s, ground-relative
    quat: { x: 0, y: 0, z: 0, w: 1 }, // body -> world
    pitch: 0, roll: 0, hdg: 0,    // rad (Euler of quat, order yaw-pitch-roll)
    p: 0, q: 0, r: 0,             // body rates rad/s: roll right +, pitch up +, yaw right +
    alpha: 0, beta: 0,            // rad, air-relative
    gamma: 0, track: 0,           // rad, ground-relative flight-path angle and track
    // --- air data
    eas: 0, tas: 0, gs: 0,        // m/s
    mach: 0, qbar: 0, rho: 1.225,
    nz: 1,                        // load factor along body up, g
    accelX: 0,                    // longitudinal accel, m/s2 (negative = decelerating)
    alt: 0,                       // m above runway elevation
    radAlt: 0,                    // m, main gear above the ground directly below
    vs: 0,                        // m/s, + = climbing
    wind: { x: 0, y: 0, z: 0 },   // m/s local wind velocity incl. gusts (direction the air MOVES)
    // --- configuration
    speedbrake: 0,                // 0..1 actual
    speedbrakeCmd: 0,             // 0..1 commanded
    speedbrakeAuto: true,
    elevon: 0, aileron: 0, rudder: 0, bodyFlap: 0, // -1..1 surface deflections for animation (elevon + = trailing edge up)
    gear: GEAR.UP, gearPos: 0,    // gearPos 0 up .. 1 down-and-locked
    strutL: 0, strutR: 0, strutN: 0, // 0..1 compression
    wheelSpeed: 0,                // m/s at the main tyre contact
    chute: CHUTE.STOWED, chutePos: 0, // 0..1 inflation
    brake: 0,                     // 0..1 effective braking
    failures: [],                 // codes of the malfunctions that are active; only grows during a run
    scrape: 0,                    // 0..1 structure (belly, tail) dragging on the ground
    tireBlown: 0,                 // count of blown mains
    wowMain: false, wowNose: false,
    surface: 'runway',            // surface under the mains, see world/ground.js SURFACE
    buffet: 0,                    // 0..1 shake cue (transonic, high alpha, speedbrake, rollout rumble)
    // --- guidance (what the diamond, needles, map and comms use)
    guid: {
      gammaCmd: 0, trackCmd: 0,   // commanded flight path; the guidance diamond is drawn at this direction
      bankCmd: 0,                 // rad
      hRef: 0, hErr: 0,           // m, reference altitude for this range and (actual - reference)
      gammaRef: 0,
      xtrack: 0,                  // m right of the reference ground track
      rangeToGo: 0,               // m along the reference ground track to the threshold
      toTurn: 0,                  // m of it before the big turn begins; 0 once in it
      easRef: 0,                  // m/s
      sbAuto: 0,                  // 0..1 what the auto speedbrake wants
      energy: 0,                  // normalised energy error: -1 = will not make it, 0 = on profile, +1 = far too high/fast
      sTurn: 0,                   // -1/0/+1 advisory to S-turn to dump energy
      lost: false,                // begun far out, and so far below the profile that no wing gets her to the runway any more. Never taken back
      flareCue: 0,                // 0..1 closes from 0 to 1 over the ~5 s before preflare; 1 = pull now (drives HUD flare triangles)
      hac: { active: false, x: 0, z: 0, r: 0, dir: 1, turnRemaining: 0 }, // dir +1 = right-hand (clockwise) turn. It may change once on the way to it, see guidance.js lifeline()
    },
    autopilot: false, clock: false, // who flies; and whether it is only for the clock (controls.clock, before the big turn)
    // --- latest advisory for HUD/UI; '' when none. e.g. 'GEAR', 'SINK RATE', 'SPEED', 'LOW ENERGY', 'BANK', 'TAIL SCRAPE'
    caution: '',
  };
}

/** What the pilot commands. The game mutates one instance and passes it to sim.step(). */
export function createControls() {
  return {
    pitch: 0,            // -1..1, + = nose up. Mains down, nose up: one push starts a steady derotation (sim.js RULES.derotate*)
    roll: 0,             // -1..1, + = right
    yaw: 0,              // -1..1, + = nose right. On the ground: roll+yaw both steer (rudder and nose wheel).
    speedbrakeAuto: true,
    speedbrake: 0,       // 0..1, used when !speedbrakeAuto
    gear: false,         // latching: true = lower the gear (cannot be raised again, as on the real vehicle)
    chute: false,        // latching: true = deploy when conditions allow
    brake: 0,            // 0..1
    autopilot: false,    // AUTO (for tests, and as a selectable "Autoland" demo)
    clock: false,        // the autopilot only flies because the clock runs faster on the way to the big turn: that is no help, and the record does not mention it
  };
}

/** Events emitted by the sim. Consumers: audio, comms, effects, UI, scoring. */
export const EV = Object.freeze({
  PHASE: 'phase',                 // {from,to}
  ALT_CALL: 'altCall',            // {ft} one of 5000 3000 2000 1000 500 400 300 200 100 50 40 30 20 10
  HAC_START: 'hacStart', HAC_180: 'hac180', HAC_90: 'hac90',
  MACH1: 'mach1',                 // decelerating through Mach 1
  GEAR_MOVING: 'gearMoving', GEAR_LOCKED: 'gearLocked',
  TOUCHDOWN: 'touchdown',         // {sink,eas,downrange,lateral,bounce}
                                  //   bounce = 0 for the first, then 1, 2 ... each time she comes back after real daylight under the wheels
  BOUNCE: 'bounce', NOSE_DOWN: 'noseDown', // {rate}
  CHUTE_DEPLOY: 'chuteDeploy', CHUTE_FULL: 'chuteFull', CHUTE_JETT: 'chuteJett', CHUTE_FAIL: 'chuteFail',
  TIRE_BLOWN: 'tireBlown',
  SPEED_CALL: 'speedCall',        // {kt} during rollout: 100 80 60 40 20
  OFF_RUNWAY: 'offRunway',        // {surface}
  CAUTION: 'caution',             // {code}
  FAILURE: 'failure',             // {code} injected malfunction became active
  WHEELS_STOP: 'wheelsStop',
  CRASH: 'crash',                 // {reason} see sim/sim.js CRASH
});

/** Filled by the sim as the run unfolds; the only input to scoring besides the mission. */
export function createRecord() {
  return {
    td: null,      // first main-gear contact: {t,downrange,lateral,sink,eas,gs,pitch,roll,crab,surface}
    bounces: 0,
    hardest: 0,    // largest contact sink m/s over all touchdowns
    nose: null,    // {t,eas,rate}  rate = pitch rate at contact, rad/s (negative)
    gear: null,    // {t,alt,eas} when commanded
    chute: null,   // {t,eas}
    maxNz: 1, maxEas: 0, maxAlpha: 0,
    maxBrakeDecel: 0, // m/s2 the wheel brakes alone took off her (no chute, no drag, no lent braking in the last knots): 0 = never braked, about 3.3 = all they have
    brakeFast: 0,  // s the pilot's own pedal was past 0.4 above 140 kt ground speed, which is what cooks tyres
    ogsErr: 0,     // rms height error on the OGS, m (0 = not flown). After a start.dAltM offset it counts from the capture of the glideslope
    ogsKtErr: 0,   // rms of EAS minus guid.easRef over the same samples, m/s (0 = not flown)
    ogsXErr: 0,    // rms of guid.xtrack on the OGS, m (0 = not flown). Whoever starts or rolls out beside the line is judged from its capture, like ogsErr.
                   //   With a biased diamond (NAV_BIAS) anything between it and the real centreline counts as on the line
    ogsHand: 0,    // 0..1 share of the OGS samples of ogsKtErr with the speedbrake in the pilot's hand (speedbrakeAuto off, autopilot off, and moved since he took it)
    hacErr: 0,     // rms ground-track error on the HAC, m (0 when not flown)
    tireBlown: 0,
    tyreWhy: { sink: 0, brakes: 0, fault: 0 }, // the same tyres by cause: hard contact, brake heat, the TIRE_SOFT failure
    stop: null,    // {t,downrange,lateral,rollout,surface}
    outcome: null, // null while flying | 'landed' (stopped on runway/overrun) | 'excursion' (stopped elsewhere) | 'crash'
    crash: null,   // {reason,t,x,z,sink,eas,gamma,roll,push}  sink = real vertical speed into it, m/s, + = down, never negative;
                   //   gamma = flight path into it and roll, rad; push = the pilot's pitch input averaged over the last 2 s, -1 nose down .. +1 nose up
    autopilotUsed: false, // the autopilot was on below Mach 1 or on the ground. Above Mach 1 it flies the real thing too, so that does not count, and neither does controls.clock before the big turn
    handsLow: 0,   // s of |pitch input| > 0.1 by the pilot between 300 ft and the first touchdown; 0 = the assist landed it alone
    handsPull: 0,  // the same from 3,000 ft on, where the pull is: 0 = nobody has touched the stick for it
    startDist: 0,  // m in a straight line from the threshold to where the run began
    slowed: false, // she has been below Mach 1
    turned: 0,     // rad: the most she has changed her heading, to one side in all, since the way to the turn was over (a run that begins on final: since then)
    spent: null,   // begun far out: {alt,mach,bank} where the energy went to the bottom of its scale and stayed there, and the steepest bank of the minute before. null again when it came back
    handOpen: 0,   // s in the air below the profile with the speedbrake out by the pilot's own hand
    off: null,     // {t,max}: s the main gear rolled off the paved runway or overrun after touchdown, and the farthest it got from the edge in m;
                   //   null = never left it. The same test as OFF_RUNWAY, so on a lakebed the marked runway counts, not the lakebed beside it
    tailScrape: 0, // m the tail was pushed into the runway
    tailPitch: 0,  // rad, pitch at that deepest scrape (0 = no scrape)
    tailTouch: 0,  // the touchdown it belongs to, counted like EV.TOUCHDOWN's bounce: 0 = the first, 1 or more = after a bounce
    skipHigh: 0,   // m, the highest the lower main wheel has been since the first touchdown: 0.1 = a skip nobody sees, 5 = flying again
  };
}
