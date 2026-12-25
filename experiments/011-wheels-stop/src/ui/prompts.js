// Which key to press now. Pure: a view state in, names of prompts out through show(id, on); flight.js draws them. No allocation per frame.
import { PHASE, GEAR, CHUTE, gearMayGo } from '../shared/state.js';
import { FT2M, G0, KT2MS, RAD } from '../shared/units.js';

export const PROMPT = {
  dwell: 0.4,                         // s of sim time a prompt stays as it is, so that nothing flickers at the edge of a condition
  turn: 1.2,                          // s between one word about the nose and its opposite: whoever answers the first is not to be sent back by the swing of his own hand
  gearFt: 420, noseKt: 188, brakeKt: 142, brakeOffKt: 40, chuteMinKt: 65, chuteMaxKt: 228,
  // Pull and ease off. Pairs are [comes, goes]. pull and ease: degrees between the marker and the diamond as the glass draws it; climb: m/s; below pullKt more stick only makes her sink.
  pull: [0.6, 0], ease: [1.2, 0.3], above: [0.5, 0], climb: [0.6, 0], pullKt: [206, 200], lowFt: 60, // above: what the glass has to show of it, whatever the credit says
  // s: credit for the pull already under way, and for the nose that is still moving. Whoever does what the prompts say answers a good half second late, and
  // with the plain angle to the commanded path that is a crash. lead must be HUD_TUNE.leadGamma (hud/hud.js), or prompt and diamond disagree (tests/ui).
  lead: 0.75, rateLead: 0.35,
  noseRate: [-1, -0.5], noseUp: 3,    // deg/s: she comes down by herself now, and she no longer does; deg of pitch below which she is as good as down
  noseStill: 0.6,                     // s she has to hang there before another push is asked for: a small hop on the mains stops her for a moment
  // Steering: this far off the centreline and drifting further (m/s), or a crosswind in the first seconds. 5.5 kt at the wheels is 7 where the menu says it, which counts at 33 ft.
  steerFt: [20, 12], drift: [0.25, -0.15], crossKt: [5.5, 4], crossFor: 5, steerKt: 25,
};
export const PROMPTS = ['pull', 'ease', 'gear', 'chute', 'nose', 'brake', 'left', 'right', 'steer'];
const T = PROMPT;

/**
 * Which way the nose should go from the start of the pull on: 1 up, -1 down again, 0 fine as it is. was = the last answer: the way out of each is easier than the way in.
 * It reads the same quickened diamond as the pilot, so that prompt and glass never disagree, and asks for a pull only while she is fast enough for the wing to answer.
 * The credit for the moving nose may end a pull early. It never turns one into "ease off": nobody lets go while the marker is still under the diamond.
 */
export function pullAdvice(s, was = 0) {
  if (s.wowMain || s.guid.flareCue < 0.97 || s.radAlt < T.lowFt * FT2M) return 0;
  const up = was > 0 ? 1 : 0, down = was < 0 ? 1 : 0, bend = (s.nz * Math.cos(s.roll) - Math.cos(s.gamma)) * G0 / Math.max(s.tas, 60);
  const drawn = s.guid.gammaCmd - s.gamma - T.lead * (bend > 0.08 ? 0.08 : bend < -0.08 ? -0.08 : bend), e = (drawn - T.rateLead * s.q) / RAD;
  if ((e < -T.ease[down] && drawn <= -T.above[down] * RAD) || (s.vs > T.climb[down] && drawn <= 0)) return -1;
  return e > T.pull[up] && s.eas > T.pullKt[up] * KT2MS ? 1 : 0;
}
/** The ground is coming up too fast. Everything else can wait, the gear as well. */
export const sinking = (s) => s.caution === 'PULL UP' || s.caution === 'SINK RATE';
/** After the touchdown: is the nose on its way down? was = the last answer. It counts as standing still again once the rate has died away from the ground. */
export function noseFalling(s, was = false) { return s.q <= T.noseRate[was ? 1 : 0] * RAD || (was && s.pitch < T.noseUp * RAD); }
/** Rollout: 0 nothing, 1 there is a crosswind, 2 steer left, 3 steer right. since = s since the wheels touched. */
export function steerAdvice(s, since, was = 0) {
  const x = s.pos.x, k = was > 1 ? 1 : 0;
  if (!s.wowMain || s.gs < T.steerKt * KT2MS || s.vel.z > 0) return 0;
  if (Math.abs(x) > T.steerFt[k] * FT2M && (x > 0 ? s.vel.x : -s.vel.x) > T.drift[k]) return x > 0 ? 2 : 3;
  return since < T.crossFor && Math.abs(s.wind.x) > T.crossKt[was === 1 ? 1 : 0] * KT2MS ? 1 : 0;
}

/** update(viewState, info, hints) every frame; info as in flight.js, hints = the player wants them at all. */
export function createPrompts(show) {
  const on = {}, at = {}; for (const id of PROMPTS) { on[id] = false; at[id] = -9; }
  // the advice in force and since when; the last word about the nose and when it was last up; sim time of the last frame and of the touchdown; s since the nose stopped on its way down
  let nose = 0, noseAt = -9, side = 0, sideAt = -9, steer = 0, steerAt = -9, last = -1, down = -1, any = false, falling = false, still = 0;
  const put = (id, want) => { if (on[id] !== want) { on[id] = want; show(id, want); } };
  const off = (id, t) => { if (on[id]) { at[id] = t; put(id, false); } };     // at once: it has become wrong
  const set = (id, want, t) => { if (on[id] !== want && t - at[id] >= T.dwell) { at[id] = t; put(id, want); } };
  const free = () => { noseAt = sideAt = steerAt = -9; for (let i = 0; i < PROMPTS.length; i++) at[PROMPTS[i]] = -9; };
  function clear() { nose = side = steer = still = 0; any = falling = false; free(); for (let i = 0; i < PROMPTS.length; i++) put(PROMPTS[i], false); }
  return {
    on,
    update(s, info, hints) {
      const t = s.t, wow = s.wowMain, dt = t - last;
      if (t <= last) { free(); if (t < last) down = -1; }     // a clock that stands still or jumps back is no flight: nothing to wait for
      last = t; if (wow && down < 0) down = t;
      if (!hints || info.replay || s.autopilot || info.assist === 'commander' || s.phase === PHASE.CRASHED || s.phase === PHASE.STOPPED) { if (any) clear(); return; }
      any = true;
      let n = info.coach && down < 0 ? pullAdvice(s, nose) : 0; const w = steerAdvice(s, t - down, steer);   // after a bounce she is too low to be told to push
      if (n !== 0 && n === -side && t - sideAt < T.turn) n = 0;
      if (n !== nose && (nose < 0 || t - noseAt >= T.dwell)) { nose = n; noseAt = t; put('pull', n > 0); put('ease', n < 0); }   // "ease off" goes at once: a moment too long, and the marker is under the diamond
      if (nose !== 0) { side = nose; sideAt = t; }
      if (w !== steer && t - steerAt >= T.dwell) { steer = w; steerAt = t; put('steer', w === 1); put('left', w === 2); put('right', w === 3); }
      if (sinking(s)) off('gear', t); else set('gear', !wow && s.gear === GEAR.UP && s.radAlt < T.gearFt * FT2M && gearMayGo(s), t);
      set('chute', wow && info.chute !== false && s.chute === CHUTE.STOWED && s.gs > T.chuteMinKt * KT2MS && s.gs < T.chuteMaxKt * KT2MS, t);
      if (s.wowNose || down < 0) { falling = false; still = 0; } else if (wow && noseFalling(s, falling)) { falling = true; still = 0; } else if (falling && (still += dt) > T.noseStill) falling = false;   // one push is enough: do not ask for another
      if (falling) off('nose', t); else set('nose', wow && !s.wowNose && s.eas < T.noseKt * KT2MS, t);
      set('brake', s.wowNose && s.brake < 0.1 && s.gs < T.brakeKt * KT2MS && s.gs > T.brakeOffKt * KT2MS, t);
    },
    reset() { clear(); last = down = -1; },
  };
}
