// One run, from the first step to the landing. Pure: no DOM, no three, so tests can fly whole sessions in node.
import { createControls, createState, EV, gearMayGo, PHASE } from '../shared/state.js';
import { Sim, DT } from '../sim/sim.js';
import { prepareMission, runSeed } from './missions.js';
import { scoreRun } from './scoring.js';
import { CORRECTIONS, HAND_CORRECTIONS, hintsFor, legHintsFor, createHintRunner, createLegCoach } from './coach.js';
import { Recorder } from './replay.js';

export { DT };
export const RUN = {
  skipMach: 1.05, skipAhead: 15, skipStick: 0.3,  // a skip ends at this Mach number, because Mach 1 is the pilot's, and so many s before the big turn, which is too; this much stick means "mine"
  thumbSkip: 0.48,                 // the same for a thumb: its stick answers more to the same way, so that the shuttle turns alike
  boardsBack: 25, boardsTurn: 8,   // far out: s without a hand on it after which the computer takes the speedbrake back; the same at the start of the big turn
  precious: 60,                    // s: a run older than this is not thrown away by one slip on R
  legs: [2, 4],                    // full approaches after which the long way is no longer explained; the same for beginners and with the beginner assist
};
const spare = []; // recorders of finished sessions: restarting must not allocate a new megabyte

export class Session {
  /**
   * base     mission as the menus know it          assist  'cadet' | 'pilot' | 'commander'
   * attempt  1, 2, ... on this mission             spin    a number that changes per run, for the roulette
   * ground   createGround() of the site            novice  has never landed: gets the first-flight hints on any mission
   * learning has no star yet: the coach still corrects          hands   flown on a screen that is touched: the coach has other words and other patience
   * legs     full approaches so far: the first few times the long way in is explained as well (leg)
   */
  constructor(base, { assist = 'pilot', attempt = 1, spin = 0, ground, novice = false, learning = false, hands = false, legs = Infinity, record = true } = {}) {
    this.base = base; this.assist = assist; this.attempt = attempt;
    this.seed = runSeed(base, spin); this.mission = prepareMission(base, this.seed);
    this.sim = new Sim(this.mission, { seed: this.seed, assist, ground });
    this.controls = createControls(); this.view = createState();
    this.state = this.sim.state; this.record = this.sim.record; this.sim.interp(1, this.view);
    if (assist === 'commander') { this.controls.speedbrakeAuto = false; this.controls.speedbrake = this.state.speedbrakeCmd; }
    // Far out one touch of the lever would cost the whole flight: nobody remembers it for five minutes. With assist 'commander' it is the player's to work, and from the turn on it is near enough to be remembered.
    this.minds = assist !== 'commander' && this.mission.start?.preset === 'taem'; this.boardsT = 0; this.boardsAt = 0; this.boardsHome = false;   // boardsHome: the computer has just taken it back, and the player should be told
    this.recorder = record ? spare.pop() || new Recorder() : null; this.recorder?.reset(); this.recorder?.step(this.state);
    const hints = hintsFor(base.id, { novice, assist, chute: this.mission.chute !== false, learning, massKg: this.mission.massKg, hands }); this.coach = !!hints; this.hints = createHintRunner(hints, hands || assist === 'commander' ? HAND_CORRECTIONS : CORRECTIONS);
    const green = novice || learning || assist === 'cadet'; this.leg = this.mission.start?.preset === 'taem' && legs < RUN.legs[green ? 1 : 0] ? createLegCoach(legHintsFor({ first: novice, again: legs > 0 || attempt > 1, roll: !hints?.length, assist }), legs > 0 || attempt > 1) : null; this.explaining = false;
    this.card = null; this.news = null; this.closed = false; this.chuteWish = 0;
    this.skipping = this.high = this.hot = this.thumb = false;   // high: this skip began above Mach 1.05. hot: a firm hand on the stick takes over from the computer, for those who have no L. thumb: that hand is a thumb on the glass
  }
  get over() { return this.sim.over; }
  /** The result is known (wheels stopped or sim frozen), even if the sim still counts out its last two seconds. */
  get decided() { return this.record.outcome !== null; }
  get crashed() { return this.record.outcome === 'crash'; }
  /** Too much flown, or too close to a result, to be thrown away by one slip of the finger. */
  get precious() { return !this.decided && (this.state.t > RUN.precious || this.record.td !== null); }
  /** Who flies. */
  get auto() { return this.controls.autopilot; }
  /** Is the stick over far enough to mean "I fly"? */
  get firm() { return this.stick > (this.thumb ? RUN.thumbSkip : RUN.skipStick); }
  get stick() { const c = this.controls; return Math.max(Math.abs(c.pitch), Math.abs(c.roll)); }

  /** What the coach has to say in this frame, or null. busy = somebody speaks on the radio. explaining = it is a word about the long way, for which the radio waits. */
  hint(dt, busy = false) {
    const h = this.hints.update(this.view, dt, this.controls.pitch), l = this.leg ? this.leg.update(this.view, dt, busy || h !== null) : null;
    this.explaining = h === null && l !== null; return h || l;
  }

  /** One sim step. false when the run is over. */
  step(input) {
    const s = this.state, c = this.controls;
    if (input) input.step(DT, c, s); this.thumb = this.hot && (!input || input.device === 'touch');
    if (this.hot && c.autopilot && !this.skipping && this.firm) { c.autopilot = false; if (!c.speedbrakeAuto) c.speedbrake = s.speedbrakeCmd; }
    // Ends inside a step, not between two frames: the same keys give the same flight at 30 and at 240 Hz.
    if (this.skipping && (!(this.fast || (this.quiet && !this.high)) || !c.autopilot || this.firm)) this.skip(false);
    if (this.minds) this.mindBoards(input);
    if (this.chuteWish > 0) { this.chuteWish -= DT; if (s.wowMain) { c.chute = true; this.chuteWish = 0; } }
    this.sim.step(c);
    const r = this.recorder; if (r && !r.closed) { if (this.decided) r.close(s); else r.step(s); }
    return !this.sim.over;
  }
  /** The speedbrake, far out: back to the computer once nobody has had a hand on it for a while. A finger that rests on the lever, and a key that is held, are hands. */
  mindBoards(input) {
    const s = this.state, c = this.controls, far = s.phase === PHASE.TAEM; if (!far) this.minds = false;
    if (c.speedbrakeAuto || s.failures.includes('SB_STUCK')) { this.boardsT = 0; this.boardsAt = c.speedbrake; return; }
    this.boardsT = c.speedbrake !== this.boardsAt || input?.touch?.sb >= 0 || input?.sbDir ? 0 : this.boardsT + DT; this.boardsAt = c.speedbrake;
    if (this.boardsT > (far ? RUN.boardsBack : RUN.boardsTurn)) { c.speedbrakeAuto = this.boardsHome = true; this.boardsT = 0; }
  }
  /** Space: at once on the ground, and in a skip after the first touchdown, when it opens as soon as the wheels are back. Before that only a press just
   *  before the wheels touch counts, so nobody arms it by accident at 10,000 ft. */
  wishChute(seconds = 1.2) { if (this.state.wowMain || this.record.td) this.controls.chute = true; else this.chuteWish = seconds; }

  /**
   * The clock: the autopilot flies, and the app lets time run faster. Close to the big turn, and from there on, there is nothing to skip. Returns whether it is on.
   * It is the same thing above and below Mach 1, only that it stops in between, so that nobody misses that. It costs no star (controls.clock), and when it ends
   * the player flies, whoever flew before: a computer that kept on in silence would cost the whole result.
   */
  skip(on) {
    on = on && this.canSkip;
    if (on === this.skipping) return on; const c = this.controls; this.skipping = c.clock = on; this.high = on && this.fast; this.leg?.rest();
    if (on) c.autopilot = true; else { c.autopilot = false; if (!c.speedbrakeAuto) c.speedbrake = this.state.speedbrakeCmd; } // the speedbrake stays where the computer left it
    return on;
  }
  /** Is there anything that the clock key would do right now? For a button that is only there when it works. */
  get canSkip() { return !this.decided && (this.fast || this.quiet); }
  /** Above Mach 1.05 and not yet at the turn: from some starts, and on some days, that begins close to Mach 1. */
  get fast() { const s = this.state; return s.mach > RUN.skipMach && s.phase === PHASE.TAEM && this.sim.guid.tangentDist > RUN.skipAhead * s.gs; }
  /** Slower than that and still on the way to the turn: straight ahead, and little to do. */
  get quiet() { const s = this.state; return s.mach <= RUN.skipMach && s.phase === PHASE.TAEM && this.sim.guid.tangentDist > RUN.skipAhead * s.gs; }
  /** Lower the gear. false = too fast, and the handle stays where it was, so it does not come out later by itself. */
  gear() {
    return (this.controls.gear ||= gearMayGo(this.state));
  }
  /** May the computer take over? Not once the wheels are down. */
  get canAutoland() { return !this.decided && this.record.td === null && !this.state.wowMain; }

  /** Hand every new event to fn, and keep a copy for the replay. */
  drain(fn) { this.sim.drainEvents((e) => { this.recorder?.event(e); fn(e); }); }

  /** The result of the landing. Once per run. */
  finish() {
    return (this.card ||= scoreRun(this.record, this.mission, this.assist, { auto: this.auto }));
  }
  /** Give the recorder back. The replay of this run is gone after that. */
  release() { if (this.recorder) { spare.push(this.recorder); this.recorder = null; } this.closed = true; }
}

export { EV };
