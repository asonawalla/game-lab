// The coach: every word about how to fly it better. In flight, after a landing and after a crash. Pure, no DOM.
//
//   landingAdvice(card)                      one short line for what cost the most points, without a period. '' when there is nothing worth saying
//   crashAdvice(card, mission, {device, invertPitch, invertStick})   {title, tip}: what happened, and one sentence with the thing to do, from what really happened
//   hintsFor(id, {novice, assist, chute, learning, massKg, hands}), createHintRunner(list, corrections)   the hints in flight, driven by the view state.
//                                            hands: flown with thumbs. Then the script is another one. The corrections are HAND_CORRECTIONS there, and wherever else there are no key prompts
//   legHintsFor(...), createLegCoach(list)   the hints of the first minutes of a full approach
//   formatHint(hint, { device, invertPitch, invertStick })   the words for the hands that fly
// device is 'keys' | 'mouse' | 'pad' | 'touch' everywhere. The words: "the diamond" is where to go, "the flight path" is where the shuttle goes, as the display draws them. What is to be done with
// a control is a sentence that reads the same way on every device: "Press the Down arrow at 2,000 ft.", "Pull the mouse back at 2,000 ft."
import { KT2MS, RAD, FT2M, M2FT, G0 } from '../shared/units.js';
import { GEAR, CHUTE, PHASE, gearMayGo } from '../shared/state.js';
import { clamp, wrapPi } from '../shared/math.js';
import { pullAdvice, noseFalling, PROMPT } from '../ui/prompts.js';
import { missionById } from './missions.js';
import { SCORING, fall, hasFailure, strayed, targetTouchdownKt } from './scoring.js';
import { thumbWords } from './thumbs.js';

// --- The names of the controls ---------------------------------------------------------------------------------------------------------------
/** What the hand does, as the beginning or the middle of a sentence. Those for thumbs are in thumbs.js. */
const KEYS = { bank: 'the arrow keys', open: 'hold E to open the speedbrake', close: 'hold Q to close the speedbrake', both: 'Q and E', auto: 'press F', gear: 'press G', chute: 'press Space', brakes: 'hold B', time: 'press T', look: 'drag with the right mouse button' };
const pull = (what) => ({ up: `pull the ${what} back`, down: `push the ${what} forward`, left: `move the ${what} left`, right: `move the ${what} right`, bank: `the ${what}` });
const WORDS = {
  keys: { ...KEYS, up: 'press the Down arrow', down: 'press the Up arrow', left: 'press the Left arrow', right: 'press the Right arrow' },
  mouse: { ...KEYS, ...pull('mouse') },
  pad: { ...pull('stick'), open: 'hold RT to open the speedbrake', close: 'hold LT to close the speedbrake', both: 'LT and RT', auto: 'press Y', gear: 'press A', chute: 'press X', brakes: 'hold RT', time: 'press L3', look: 'press the right stick and move it' },
};
const OTHER = { up: 'down', down: 'up' };
/** The words go in where the template has <up>, <gear> and so on, and sentences begin with a capital. With the keys or the stick reversed up and down change places; thumbs have words of their own for that. */
function speak(template, { device = 'keys', invertPitch = false, invertStick = false } = {}) {
  const touch = device === 'touch', w = touch ? thumbWords(invertStick) : WORDS[device] || WORDS.keys, flip = !touch && (device === 'keys' ? invertPitch : invertStick);
  return template.replace(/<(\w+)>/g, (_, k) => w[(flip && OTHER[k]) || k]).replace(/(^|[.!?] )([a-z])/g, (_, before, c) => before + c.toUpperCase());
}
export const formatHint = (hint, hand) => speak((hand?.device === 'touch' && hint?.touch) || hint?.template || '', hand);

// --- After a landing -------------------------------------------------------------------------------------------------------------------------
/** What to do about each thing that costs points. */
const DO = {
  hard: 'Touch down more gently', late: 'Touch down earlier', early: 'Touch down farther down the runway', short: 'Stay in the air until the runway is below you', beside: 'Touch down on the runway',
  fast: 'Slow down more before the touchdown', slow: 'Touch down a little faster', side: 'Line up with the center line earlier', strayed: 'Steer back to the center line after the touchdown',
  slam: 'Lower the nose more slowly', nose: 'Lower the nose earlier', held: 'Lower the nose later', turn: 'Stay closer to the diamond in the turn', dive: 'Stay closer to the diamond in the dive', speed: 'Keep 300 kt in the dive',
  idle: 'Move the speedbrake yourself', stop: 'Brake earlier', brakes: 'Brake gently above 140 kt', bounce: 'Keep the nose still when the wheels touch', tail: 'Keep the nose lower at the touchdown', gear: 'Lower the landing gear at 300 ft',
  off: 'Steer to stay on the runway', tyre: 'Touch down more gently and brake later', hands: 'Fly the last 300 ft yourself', assist: 'Fly with the Standard assist to earn 3 stars',
};
const ENOUGH = 950, LITTLE = 12;                    // a score that needs no advice; points that are not worth a word
const FLOAT = { slowKt: 15, longFt: 1000 };         // slower and farther than this: the speed was lost in the float, so both rows are about touching down earlier
/** card = scoreRun(...). Practice and flights with the computer get none: card.why says what there is to say about those. */
export function landingAdvice(card) {
  const a = card?.facts; if (!a || !card.counts || a.loose || a.outcome === 'crash' || card.total >= ENOUGH) return '';
  if (a.landedOn && a.runwayId) return `Land on runway ${a.runwayId}`;
  if (a.touched && !a.onRunway) return a.downFt < 0 ? DO.short : DO.beside;
  if (a.outcome !== 'landed') return DO.off;
  if (card.cap) return DO[card.cap];                // this, and not the points, is between the landing and its next star
  const lost = new Map(), add = (what, points) => lost.set(what, (lost.get(what) || 0) + points), of = (id) => { const i = card.items.find((x) => x.id === id); return i ? i.max - i.points : 0; };
  const point = a.pointErrFt > 0 ? 'late' : 'early', floated = a.speedErrKt < -FLOAT.slowKt && a.pointErrFt > FLOAT.longFt;
  // A touchdown in the wrong place loses points on the rows of descent and speed as well, however good those were. That part is about the place.
  const split = (id, own, what) => { const all = of(id), part = Math.min(all, own * (card.items.find((x) => x.id === id)?.max || 0)); add(what, part); add('point', all - part); };
  add('point', of('point')); split('sink', 1 - fall(a.worstSinkFtS, SCORING.sinkFtS, SCORING.sinkPow), 'hard');
  if (floated) add('point', of('speed')); else split('speed', 1 - fall(a.speedErrKt, a.speedErrKt > 0 ? SCORING.speedFastKt : SCORING.speedSlowKt, SCORING.speedPow), a.speedErrKt > 0 ? 'fast' : 'slow');
  add(strayed(a) ? 'strayed' : 'side', of('centre'));
  const best = a.chuteFirst ? SCORING.noseKtChute : SCORING.noseKt[0]; add(a.noseRate > 2.6 || a.noseKt === null ? 'slam' : a.noseKt < best ? 'nose' : 'held', of('derotate'));
  add(a.peakKt > SCORING.fastApproachKt[0] + 20 ? 'speed' : a.hacM / SCORING.hacM > a.ogsM / SCORING.ogsM ? 'turn' : 'dive', of('approach')); add(a.ogsHand !== null && a.ogsHand < SCORING.holdHand[1] ? 'idle' : 'speed', of('hold'));
  add(a.spareFt < 0 ? 'stop' : a.brakeFastS > 0.7 || a.tyreWhy?.brakes ? 'brakes' : 'point', of('stop'));
  add('bounce', of('bounce')); add('tail', of('tail')); add('gear', of('gear')); add('off', of('off')); add(a.tyreWhy?.brakes ? 'brakes' : a.tyreWhy?.sink ? 'hard' : 'tyre', of('tyre'));
  let most = '', points = LITTLE; for (const [what, n] of lost) if (n > points) { most = what; points = n; }
  return DO[most === 'point' ? point : most] || '';
}

// --- After a crash ---------------------------------------------------------------------------------------------------------------------------
/** The limits that tell one mistake from another. */
const LIMIT = {
  diveFtS: 30, slowKt: 170, wideFt: 500, besideFt: 200, shortFt: 300, rolledS: 1.5, balloonFt: 3 * M2FT, fellFtS: 6, turnFt: 6000, circleDeg: 400, openS: SCORING.openS, bankDeg: 22, spiralDeg: 60, push: -0.3, underFt: 8500,
                                              // circleDeg: more than any turn to a runway has, so it went round again. openS: s with the speedbrake out by hand while low that make it the reason. bankDeg: far out, more than this is a turn
  steepDeg: -10, triedG: 1.6, neverDeg: -15,  // flatter than the first, or pulled that hard on the way and still flatter than the last: that is a flare, only not enough of one
  pulling: 0.3,                               // stick over the last 2 s that is still a pull
  earlyKt: 210,                               // short of the runway with more than this, nothing had run out
  levelDeg: 30,                               // from here on level the wings before any advice to pull
  mushKt: 185,                                // pulling below this, over the runway, and still falling: too slow, and more pull does not help
};
const ON_THE_GROUND = new Set(['TERRAIN', 'WATER', 'TREES', 'HARD_LANDING', 'GEAR_COLLAPSE']), FROM_THE_AIR = new Set([...ON_THE_GROUND, 'NOSE_COLLAPSE', 'WING_STRIKE']);
/**
 * 'GEAR_LATE' | 'BALLOON' | 'SPENT' | 'TURN' | 'SPIRAL' | 'EASED' | 'PUSHED' | 'UNDER' | 'HALF' | 'DIVE' | 'SLOW' | 'EARLY' | 'SHORT' | 'LONG' | 'WIDE' | 'SKIP' | 'ROLLED' | 'ROUGH' | 'RAN_OUT', or the
 * reason code itself when that is the whole story. The order matters: each asks for something that has to be put right before the next one makes sense.
 */
export function crashKind(card) {
  const a = card?.facts || {}, c = a.crash || {}, code = Object.hasOwn(HIT, c.reason) ? c.reason : 'UNKNOWN', K = LIMIT, has = (v) => typeof v === 'number' && Number.isFinite(v);
  if (code === 'GEAR_UP') return has(a.gearFt) ? 'GEAR_LATE' : 'GEAR_UP';
  if (a.skipFt > K.balloonFt && (code === 'HARD_LANDING' || code === 'TAIL_STRIKE' || (FROM_THE_AIR.has(code) && c.sinkFtS > K.fellFtS))) return 'BALLOON';
  if (!ON_THE_GROUND.has(code) && !(code === 'STRUCTURE' && c.rolledS > K.rolledS)) return code;   // landed, rolled off and met the vehicles beside the runway: the building is not the news
  const side = has(c.sideFt) ? Math.abs(c.sideFt) : 0, end = (a.runway?.length || 4572) * M2FT, short = has(c.shortFt) ? c.shortFt : 0, half = (a.runway?.width || 91.4) * M2FT / 2;
  if (c.rolledS > K.rolledS) return code === 'HARD_LANDING' ? (a.bounces > 0 ? 'SKIP' : code) : code === 'GEAR_COLLAPSE' ? (a.off?.t > K.rolledS ? 'ROUGH' : code) : -short > end ? 'RAN_OUT' : 'ROLLED';
  const slow = has(c.kt) && c.kt < K.slowKt;             // pushing, and coming down short of the path, are what follows from it, not why
  if (a.spent && Math.max(side, short) > K.turnFt) return 'SPENT';   // lost sixty miles out. How it met the ground five minutes later teaches nobody anything
  if (side > K.turnFt || (a.turnedDeg > K.circleDeg && short > K.turnFt)) return 'TURN';
  if (Math.abs(c.rollDeg) > K.spiralDeg) return 'SPIRAL';
  if (slow) return -short > end ? 'LONG' : 'SLOW';
  const fast = c.sinkFtS > K.diveFtS, steep = has(c.gammaDeg) ? c.gammaDeg <= K.steepDeg : fast, landing = code === 'HARD_LANDING' || code === 'GEAR_COLLAPSE', tried = a.maxNz > K.triedG;
  // Abeam of the runway, or farther to the side than short of it. Everything else is short first, and beside the line as well.
  const wide = short <= 0 ? side > (landing ? half + K.besideFt : half) : side > K.wideFt && side > short;
  if (c.push < K.push && !steep && !wide && (fast ? tried || short <= 0 : code === 'HARD_LANDING' && short <= 0)) return 'EASED';   // round the corner, and then down again
  if (c.push < K.push && (steep || (fast && !tried))) return 'PUSHED';
  if (short > K.underFt && fast) return 'UNDER';
  if (fast && !wide) return -short > end ? 'LONG' : !steep || (tried && c.gammaDeg > K.neverDeg) ? 'HALF' : 'DIVE';
  if (wide) return 'WIDE';
  if (code === 'HARD_LANDING' && short <= 0 && -short <= end && c.push > K.pulling && c.kt < K.mushKt) return 'SLOW';
  return short > K.shortFt ? (c.kt > K.earlyKt ? 'EARLY' : 'SHORT') : -short > end ? 'LONG' : code;
}

/** What was hit, when there is nothing more to say about it. [what happened, what to do]. A third entry: the tip asks for more nose, which helps only with the wings level. */
const HIT = {
  TERRAIN: ['Hit the ground', 'Keep the flight path on the diamond all the way down.'],
  WATER: ['Landed in the water', 'Keep the flight path on the diamond all the way down.'],
  TREES: ['Landed in the trees', 'Keep the flight path on the diamond all the way down.'],
  GEAR_UP: ['Landing gear was up', '<gear> at 300 ft.'],
  HARD_LANDING: ['Hard touchdown', '<up> a little more in the last 50 ft.', true],
  GEAR_COLLAPSE: ['The landing gear broke', 'Stop drifting to the side before the wheels touch.'],
  WING_STRIKE: ['A wing touched the ground', 'Level the wings before you are below 100 ft.'],
  TAIL_STRIKE: ['The tail hit the runway', 'Let the shuttle touch down before the nose gets too high.'],
  NOSE_COLLAPSE: ['The nose wheel broke', 'Lower the nose slowly at 185 kt.'],
  OVERSTRESS: ['Pulled up too hard', 'Raise the nose more gently from 2,000 ft on.', true],
  OVERSPEED: ['Flew too fast', 'Above 300 kt in the dive, <open>.'],
  OUT_OF_BOUNDS: ['Flew too far away', 'Bank toward the diamond as soon as it moves to one side.'],
  STRUCTURE: ['Hit a building', 'Stay in line with the runway when you are below 1,000 ft.'],
  UNKNOWN: ['The flight ended', 'Fly the mission again.'],
};
/** And why, when the record shows it. */
const WHY = {
  GEAR_LATE: ['Landing gear came down too late', '<gear> at 300 ft.'],
  BALLOON: ['Bounced too high', 'Ease off when the shuttle climbs again.', true],
  TURN: ['Came down far from the runway', 'Bank toward the diamond as soon as it moves to one side.'],
  SPIRAL: ['Banked too far', 'Level the wings first, then <up>.'],
  PUSHED: ['The nose was held down', '<up> from 2,000 ft on.', true],
  UNDER: ['Landed short of the runway', '<up> earlier.', true],
  HALF: ['Did not pull up enough', '<up> until the flight path is on the diamond.', true],
  DIVE: ['Did not pull up', '<up> at 2,000 ft.', true],
  EASED: ['Lowered the nose too early', 'Stay on the diamond until the runway is below you.'],
  SLOW: ['Too slow to fly', null],
  EARLY: ['Landed short of the runway', '<up> as soon as the diamond moves up.', true],
  SHORT: ['Landed short of the runway', '<up> as soon as you are below the diamond.', true],
  LONG: ['Flew past the runway', 'Stay on the diamond and slow down earlier.'],
  WIDE: ['Landed beside the runway', 'Line up with the runway before you are below 5,000 ft.'],
  SKIP: ['Hard touchdown after a bounce', 'After a bounce, hold the nose where it is and wait.'],
  ROLLED: ['Rolled off the runway', 'Stay on the center line with <bank>.'],
  ROUGH: ['The ground broke the landing gear', 'Slow down before you steer back to the runway.'],
  RAN_OUT: ['Rolled past the end of the runway', 'Touch down earlier and <brakes> to brake below 140 kt.'],
};
/** Where the height went on a flight that was too low sixty miles out, and what to do there the next time. */
function spentTip(a) {
  if (a.spent.bankDeg > LIMIT.bankDeg) return a.spent.mach > 1 ? 'Bank 30 degrees at most above Mach 1.' : 'Bank only as much as the diamond asks for.';
  return boardsOut(a) ? boardsTip(a) : 'Stay on the diamond from the start.';
}
/** The speedbrake was out by hand for a good part of the way while the shuttle was low. Only for full approaches, where that adds up. */
const boardsOut = (a) => a.assumedStart === 'taem' && a.openS > LIMIT.openS;
const boardsTip = (a) => (a.assist === 'commander' ? 'When you are too low, <close>.' : 'Leave the speedbrake to the computer until the runway is ahead.');
/** Said instead, where the general tip is not the right one for this flight. '' = it is. */
function closerTip(kind, a, mission) {
  const c = a.crash, stuck = hasFailure(mission, 'SB_STUCK'), over = c.shortFt < 0 && Math.abs(c.sideFt) <= ((a.runway?.width || 91.4) * M2FT) / 2 + LIMIT.besideFt;
  if ((kind === 'SHORT' || (kind === 'SLOW' && !over)) && boardsOut(a) && !stuck) return boardsTip(a);
  switch (kind) {
    case 'SPENT': return spentTip(a);
    case 'SLOW': return over ? `Lower the nose earlier and touch down at ${targetTouchdownKt(mission)} kt.` : `Stay above ${targetTouchdownKt(mission) - 5} kt until the wheels are over the runway.`;
    case 'HALF': return a.hands === false ? '<up> yourself from 2,000 ft on.' : c.push <= LIMIT.pulling ? '' : over ? '<up> earlier.' : '<up> at 2,000 ft.';
    case 'EASED': return over ? 'Hold the nose where it is just above the runway.' : '';
    case 'LONG': return stuck ? '<gear> early to slow down with the landing gear.' : '';
    case 'OVERSPEED': return stuck ? 'Keep the flight path on the diamond and never below it.' : '';
    case 'WIDE': return hasFailure(mission, 'NAV_BIAS') ? 'Aim at the runway you can see.' : '';
    case 'TURN': return a.assumedStart === 'hac' || a.assumedStart === 'taem' ? 'Bank 45 degrees when the diamond moves to one side.' : '';
    case 'RAN_OUT': return mission?.chute === true && !hasFailure(mission, 'NO_CHUTE') ? 'Touch down earlier and <chute> for the drag chute.' : '';
    default: return '';
  }
}
/**
 * What to say after a crash: chosen from how the shuttle was flying, not from what happened to be underneath. The tip is complete: the words of this device, turned round for whoever has the
 * keys or the stick reversed.
 */
export function crashAdvice(card, mission = null, hand = {}) {
  const a = card?.facts || {}, kind = crashKind(card);
  if (a.computer) return { title: 'The computer could not land', tip: 'Let the computer take over earlier.' };
  if (kind === 'ROLLED' && a.crash.reason === 'STRUCTURE') return { title: 'Rolled into a building', tip: speak(WHY.ROLLED[1], hand) };
  const [title, tip, raises] = kind === 'SPENT' ? ['Too low to reach the runway'] : WHY[kind] || HIT[kind], own = a.crash ? closerTip(kind, a, mission) : '';
  const tilted = raises && Math.abs(a.crash?.rollDeg) > LIMIT.levelDeg;                      // with a wing down a pull mostly turns
  return { title: kind === 'SLOW' && a.crash.shortFt < 0 ? 'Too slow above the runway' : title, tip: speak(tilted ? WHY.SPIRAL[1] : own || tip, hand) };
}

// --- Coaching in flight ----------------------------------------------------------------------------------------------------------------------
// A script and, above it, corrections. The script is ordered and each line fires once: when several are ready at the same moment the latest wins and the
// ones before it are dropped, so a late or unusual flight never gets stale advice. Lines about the air speak only while the flight resembles the one they
// were written for. Corrections answer what the flight path does instead; they interrupt the script and may come back.
// Which way the nose should go is decided in one place, pullAdvice (ui/prompts.js), which also drives the PULL and EASE OFF prompts and reads the diamond as
// the glass draws it. Every line here that asks for more or less nose asks it first, and goes when it no longer agrees.
// At a desk the key prompts are the only place that says pull, ease off, landing gear, drag chute, nose, brakes and steer (ui/prompts.js), and the lists leave that to them. In the hand they are
// only lights on the controls, and with the assist 'commander' there are none: there the hints say it.
// template is the wording with the names of the controls left open, touch the same for thumbs where that needs other words: formatHint() fills them in.
/**
 * when, until (s, m): s = the view state, m = what the coach remembers (see memory). until: true ends the hint early, once it has been up for o.min s: 0 for whatever is wrong from then on.
 * o.air: a line of the landing script, silent while the approach is not a normal one or a correction is due. o.must: corrections wait for it.
 * o.pair: alternatives, only one of them is ever shown. o.again: unless they are the two sides of one thing, which take turns for as long as they are true.
 * o.after: s the condition of a correction or of a live line has to last, so that nothing flashes up. o.rest: s before a correction, or one of those two sides, may come back.
 * o.live: true only for the moment. It comes back only if nobody had the time to read it (COACH.said).
 * o.turn: a call about the bank; they share one clock (COACH.turnEvery). o.more: other wordings of a correction, taken in turn.
 * o.side: which way a call about the bank wants the shuttle to roll, 1 right, -1 left. o.always: the line that stands while nothing else is to be said, for as long as when() says.
 * o.instead: other words for the same moment, taken when their own when() says so: what the pilot sees decides how it is put.
 * o.urgent: on the long way in it does not wait for its turn. o.most: how often it may be said there, and never two within COACH.legRest.
 * o.touch: the same line for thumbs, where filling in the names of the controls would not say how. Where it is about the nose it says what the nose does and
 * what the thumb does, always both, because they go opposite ways. A small caption has to hold it: 96 characters at most, 58 for a correction.
 */
const hint = (when, template, holdS = 4, until = null, o = null) => { const h = { when, template, holdS, until, air: false, must: false, live: false, turn: false, side: 0, always: false, again: false, pair: '', touch: '', after: 0.35, min: 1.2, rest: COACH.rest, more: null, instead: null, urgent: false, most: 1, ...o }; h.text = formatHint(h); h.dark = unlit(h); return Object.freeze(h); };
/** The same line while the display is dark (HUD_FAIL): without the sentences about what it would show. null: nothing is left. */
const unlit = (h) => { const cut = (t) => t.split(/(?<=\.) /).filter((x) => !/diamond|flight path/.test(x)).join(' '), template = cut(h.template); return template === h.template ? h : template ? { ...h, template, touch: cut(h.touch), text: formatHint({ template }) } : null; };
const ft = (v) => v * FT2M, kt = (v) => v * KT2MS, AIR = { air: true };

export const COACH = {
  rest: 6,                              // s before the same correction may come back
  said: 1.5, readS: 1.3,                 // s after which a live line counts as read; with less than this before the wheels touch nothing new is said about the touchdown
  slowKt: [178, 190], slowFt: [30, 100], // too slow below this, by height: close to the runway the speed is supposed to run out
  grace: 0.4,                           // s a call to pull or to ease off outlives the advice. The opposite has to be gone for PROMPT.turn, as it is for the prompts
  belowDeg: 1,                          // deg under the diamond that make "small pulls" an understatement
  settleFt: [15, 25, 60], settleSink: 0.6, settleKt: [168, 166], tailDeg: 12.6, // "hold that" is for the last feet and for a wing that still holds; from the second height on the shuttle is too high to be held
  holdKt: [195, 205], doneKt: 3, holdTo: -3500 * FT2M, // hold it off down to the touchdown speed (light, heavy) and up to here; so many knots below it it is slow enough
  skipFt: 10, climb: [0.4, -0.3], hopM: 1.2, hopUp: 1.2, // up again: a skip below this; m/s that count as climbing and as over; under so many m only a climb of so many m/s is one, the rest is a hop
  highM: 18, highFrom: 1800, highTo: -1200, highAfter: 1.5, // over the reference height, and between these distances from the threshold; s after a call to pull before the opposite may be said
  lineM: 150, sink: [14, 0.13],          // what still counts as a normal approach: m beside the centreline, and m/s + per m of height
  turnEvery: 8,                          // s from one call about the bank to the next
  bankOff: 15, bankOffWide: 5, adriftM: 800, // deg of bank missing before it is said; the same when the shuttle is this far off the circle and getting farther
  pathDeg: [2, 1], pathS: 2, pathFt: 2300, // deg off the diamond on the way down to the pull that get a word, and that end it; s they have to last; not below this
  finalDeg: [7, 10],                     // deg of bank asked for, of bank on and of heading left under which it may be called final, and over which it no longer is
  bankLeft: [20, 8], correcting: 3,      // deg of bank still on while fewer than this, or the other way, are asked for; deg/s towards the right bank that count as an answer
  // In the hand only
  pulling: 0.05, letGo: 0.4,             // back stick from here on is a pull; s without one after which "ease off" has been obeyed
  bankFor: 2, bankTurn: 5,               // s for which the bank has to be wrong before it is said, and between one order about it and the opposite one
  farRound: 30,                          // deg of turn left with which nobody is told to roll out yet
  inTurn: [25, 12],                      // deg of bank into the turn from which on the shuttle is in it, and below which it no longer is
  biasM: 10,                             // m by which a navigation bias moves the diamond while it still matters
  boardsOut: 0.4,                        // the speedbrake that far open is open
  // The practice of the speed
  keepKt: [292, 297, 308, 303], regainKt: 3, almostKt: 311, brakeFt: 3200, // too slow and no longer, too fast and no longer; kt gained again that make it too fast, so that nobody hears it who is slowing down; "almost 300"; lower than this it is no longer about the speedbrake
  // The long way in (createLegCoach)
  sonic: [1.3, 1.2, 1.04],               // Mach: the lessons of the long way are over; the word about Mach 1 comes, and is too late
  legFrom: [5.5, 11.5], legGap: 6, legAir: 1.2, // s before the first word (whoever has been here before lets Houston finish), between two of them, and of silence after Houston, whose caption stays a second longer
  legRead: 2.2,                          // s up after which a line counts as read. Cut off before that, it comes again
  asideDeg: 8, asideFor: 1.5, high: 0.36, low: -0.3,   // deg of bank the diamond asks for and does not get, and for how many s (who is on the way there needs no word); what the bar on the map calls high and low
  turnIn: [28, 9], rollIn: 5,            // s to the big turn in which it is explained, and in which it is time to roll. Whatever the diamond asks for before that is a correction
  asideTurn: 12,                         // s to that turn up to which a correction gets a word of its own
  swingDeg: 200, swingFor: 12,           // turns shorter than this may ask for an S-turn (sim/guidance.js); s of "high" before the hint about the bar, which there has to let the one about the S-turn come first
  steepDeg: [40, 34],                    // deg of bank that are too many above Mach 1, and few enough again
  offDeg: [5, 2.5], offFor: 5, offBack: 0.2, offSoon: 6, offMost: 3, legRest: 15, // deg above or below the diamond far out that get a word, and end it; s they have to last; deg/s towards it that count as an answer, if that gets there in so many s; how often in a flight; s between two of those
  pullRange: 12000,                      // m to go beyond which 2,000 feet are a field and not the place for the pull
};
const C = COACH, NOW = { live: true, min: 0 }, HARMLESS = { live: true };   // the second: still true enough while it is read to its end
/** What the coach knows beyond the moment. nose = pullAdvice's last word; up, down = s since it was last +1, -1; turn = s since the last call about the bank; adrift = far off the circle and going further; low = the lowest speed so far with the speedbrake in the player's hand.
 *  In the hand also: pull = the stick, nose up positive; free = s since it was last held back; side = the way the last call about the bank went, and rolled = s since it was last to be read; said = a line of the script is up; round = in the big turn. */
const memory = () => ({ nose: 0, up: 99, down: 99, turn: 0, low: 999, adrift: false, wide: -1, trend: 0, live: false, pull: 0, free: 99, side: 0, rolled: 99, said: false, round: false });
const NONE = Object.freeze(memory());
const slowAt = (s) => kt(C.slowKt[0] + (C.slowKt[1] - C.slowKt[0]) * clamp((s.radAlt - ft(C.slowFt[0])) / ft(C.slowFt[1] - C.slowFt[0]), 0, 1));
const over = (s) => s.gamma - s.guid.gammaCmd;     // rad the flight path points above the diamond
/** The same downward, in degrees, as the glass draws it: with credit for the pull already under way. */
const below = (s) => (s.guid.gammaCmd - s.gamma - PROMPT.lead * clamp((s.nz * Math.cos(s.roll) - Math.cos(s.gamma)) * G0 / Math.max(s.tas, 60), -0.08, 0.08)) / RAD;
const sinking = (s) => s.caution === 'SINK RATE' || s.caution === 'PULL UP';
const flaring = (s) => !s.wowMain && (s.phase === PHASE.PREFLARE || s.phase === PHASE.IGS || s.phase === PHASE.FLARE || s.phase === PHASE.ROLLOUT);  // the last one: it skipped, and is up again
/** The approach the landing script was written for: near the extended centreline, fast enough, coming down at a rate that fits the height. */
const normal = (s) => s.wowMain || (Math.abs(s.pos.x) < C.lineM && s.eas > slowAt(s) && s.vs < 0.3 && -s.vs < C.sink[0] + C.sink[1] * s.radAlt);
/** A little back stick is all it needs: on the diamond, not climbing, nobody shouting. */
const gently = (s, m) => m.nose === 0 && !sinking(s) && below(s) < C.belowDeg && s.vs < C.climb[0];

/** Next to no sink, above settleFt[i]: that is no landing, that is flying along. */
const floating = (s, i) => s.radAlt > ft(C.settleFt[i]) && s.vs > -C.settleSink;
/** Still time to read a line before the wheels touch. */
const time = (s) => s.radAlt > -s.vs * C.readS;
const skipped = (s) => s.phase === PHASE.ROLLOUT && !s.wowMain;
/** Flying again instead of landing: climbing in the flare, or thrown back up by the runway to more than a skip. */
const ballooned = (s) => (skipped(s) ? s.radAlt > ft(C.skipFt) : flaring(s) && s.radAlt < ft(PROMPT.lowFt)) && s.vs > C.climb[0]
  || (skipped(s) && (s.radAlt > ft(C.skipFt) ? s.vs > -1.5 : s.vs > (s.radAlt > C.hopM ? C.climb[0] : C.hopUp)));

// The turn. The words follow the diamond, which on the circle shows the bank that is missing, so the words and the picture never disagree.
const lean = (s) => (s.guid.bankCmd - s.roll) / RAD;                             // deg, + = needs more bank to the right
const byHand = (s) => !s.wowMain && !s.autopilot && s.mach < 1;
const answering = (s, side) => s.p * side > C.correcting * RAD;
const onCircle = (s) => s.phase === PHASE.HAC || (s.phase === PHASE.PREFINAL && s.guid.hac.active);
const turning = (s) => s.phase === PHASE.HAC || s.phase === PHASE.PREFINAL;         // the circle, and whatever is still missing to the line after it
/** Rad the diamond is to the right of where the shuttle goes. Once it is out of the circle a bank that is missing may be one too many on the other side, and then the diamond is not where the bank has to go. */
const besideMe = (s) => wrapPi(s.guid.trackCmd - s.track), overDone = (side) => (s) => (s.phase === PHASE.OGS || (s.phase === PHASE.PREFINAL && !s.guid.hac.active)) && besideMe(s) * side <= 0;
const easeOff = (side, key) => hint(overDone(side), `Too much bank. ${key}.`, 4, null, { side });
const offBank = (side, name, key) => hint((s, m = NONE) => byHand(s) && turning(s) && m.turn > C.turnEvery - 1 && lean(s) * side > (m.adrift ? C.bankOffWide : C.bankOff) && !answering(s, side),
  `Bank ${name} until the flight path is on the diamond.`, 4.5, (s) => lean(s) * side < C.bankOffWide, { after: 1, rest: 0, turn: true, instead: easeOff(side, key), more: [hint(null, `The diamond is on the ${name}. ${key}.`)] });
const stillBanked = (side, key) => hint((s, m = NONE) => byHand(s) && (turning(s) || s.phase === PHASE.OGS) && m.turn > C.turnEvery - 1 && s.roll * side > C.bankLeft[0] * RAD && s.guid.bankCmd * side < C.bankLeft[1] * RAD && !answering(s, -side),
  `${key} to level the wings.`, 4, (s) => s.roll * side < C.bankLeft[1] * RAD, { after: 1, rest: 0, turn: true, more: [hint(null, `Too much bank. ${key} to level the wings.`)] });
/**
 * On the way down to the pull, after the turn or from the start of a straight dive: the diamond has been off the marker for a while and nobody is bringing them
 * together. The words say where the diamond is on the glass and how to get there.
 */
const diving = (s) => !s.wowMain && !s.autopilot && (s.phase === PHASE.PREFINAL || s.phase === PHASE.OGS) && s.radAlt > ft(C.pathFt);
const offPath = (up, where, key) => hint((s) => diving(s) && !(up < 0 && sinking(s)) && below(s) * up > C.pathDeg[0], `The diamond is ${where} you. ${key}.`, 3.5,
  (s) => !diving(s) || (up < 0 && sinking(s)) || below(s) * up < C.pathDeg[1], { after: C.pathS, min: 0.8 });

/** The same sideways: the turn is over, the diamond is well to one side, and nobody banks towards it. Said until somebody does. */
const offLine = (side, name, key) => hint((s, m = NONE) => diving(s) && s.phase === PHASE.OGS && m.turn > C.turnEvery - 1 && lean(s) * side > C.bankOff && s.roll * side < C.bankLeft[1] * RAD && !answering(s, side), `The diamond is on the ${name}. ${key}.`, 4,
  (s) => !diving(s) || lean(s) * side < C.bankOffWide, { after: 2, rest: 0, turn: true, instead: easeOff(side, key) });

const KEEP_IT = 'Keep the nose where it is.';
const SLOW = hint((s, m = NONE) => !s.wowMain && m.nose <= 0 && !sinking(s) && s.radAlt > ft(C.slowFt[0]) && s.radAlt < ft(6000) && s.eas < slowAt(s), 'Too slow. <down> to lower the nose.', 3, (s) => s.wowMain || sinking(s) || s.radAlt < ft(25) || s.eas > slowAt(s) + kt(4), { min: 0 });
const climbing = (text) => hint((s, m = NONE) => ballooned(s) && !sinking(s) && m.nose <= 0, text, 9, (s, m = NONE) => s.wowMain || sinking(s) || m.nose > 0 || (s.vs < C.climb[1] && (!skipped(s) || s.radAlt < ft(C.skipFt))), { after: 0.1, min: 0 }), BALLOON = climbing('Climbing again. Ease off until the shuttle sinks.');
const SETTLE = hint((s) => flaring(s) && !skipped(s) && time(s) && s.radAlt < ft(C.settleFt[1]) && s.eas > kt(C.settleKt[0]) && !ballooned(s) && !sinking(s) && (s.pitch > C.tailDeg * RAD || floating(s, 0)), KEEP_IT, 3,
    (s) => s.wowMain || sinking(s) || ballooned(s) || s.eas < kt(C.settleKt[1]) || (s.vs < -1.2 && s.pitch < (C.tailDeg - 1) * RAD), { after: 0.6, min: 0 });
const TOO_HIGH = hint((s) => flaring(s) && !skipped(s) && !ballooned(s) && !sinking(s) && s.radAlt < ft(C.settleFt[2]) && floating(s, 1), 'Too high. <down> a little.', 3, (s) => s.wowMain || sinking(s) || ballooned(s) || s.radAlt < ft(C.settleFt[1]) || s.vs < -1.2, { min: 0 });
const HIGH = hint((s, m = NONE) => flaring(s) && m.nose === 0 && s.radAlt > ft(40) && s.pos.z < C.highFrom && s.pos.z > C.highTo && s.eas > slowAt(s) && m.up > C.highAfter && !sinking(s) && s.guid.hErr > C.highM + Math.max(0, s.pos.z) * 0.012, 'Too high. <down> a little.', 3, (s, m = NONE) => s.wowMain || sinking(s) || m.nose > 0 || s.eas < slowAt(s) || s.guid.hErr < C.highM * 0.7, { min: 0 });
const never = () => false;
/** The same line with other conditions. */
const but = (h, when, until, o = null) => Object.freeze({ ...h, when: (s, m = NONE) => h.when(s, m) && when(s, m), until: until === never ? h.until : (s, m = NONE) => until(s, m) || h.until(s, m), ...o });
/** At a desk these are silent while a key prompt says something about the nose. */
const besidePrompts = (h) => but(h, (s, m) => m.nose === 0, (s, m) => m.nose !== 0);
/** Most urgent first. */
export const CORRECTIONS = Object.freeze([
  besidePrompts(SLOW), besidePrompts(climbing('Climbing again. Let the shuttle sink.')), SETTLE, TOO_HIGH, besidePrompts(HIGH),
  stillBanked(1, '<left>'), stillBanked(-1, '<right>'), offBank(1, 'right', '<right>'), offBank(-1, 'left', '<left>'),
  offLine(1, 'right', '<right>'), offLine(-1, 'left', '<left>'), offPath(1, 'above', '<up>'), offPath(-1, 'below', '<down>'),
]);

// --- The same for hands without prompts in words: thumbs, and everybody with the assist 'commander'. The coach knows what the hand does: "ease off" is for one that pulls.
/** NAV_BIAS: the diamond stands beside the line of the runway, and everybody has been told so. Its height is right, its side is not. On the circle and before it there is nothing wrong with it. */
const misled = (s) => s.failures.length > 0 && s.failures.includes('NAV_BIAS') && !s.guid.hac.active && s.phase !== PHASE.TAEM && Math.abs(s.pos.x - s.guid.xtrack) > C.biasM;
/** Not the opposite of what has just been asked for: the shuttle needs the time to answer, and the player the time to do it. */
const steady = (m, side) => m.side !== -side || m.rolled > C.bankTurn;
const farRound = (s) => onCircle(s) && s.guid.hac.turnRemaining > C.farRound * RAD;
const thumbBank = (side, name, key) => but(offBank(side, name, key), (s, m) => !misled(s) && steady(m, side), misled, { side, after: C.bankFor, more: [hint(null, `The diamond is on the ${name}. ${key}.`, 4, null, { side })] });
const thumbLine = (side, name, key) => but(offLine(side, name, key), (s, m) => !misled(s) && steady(m, side), misled, { side });
const tooMuchBank = (side, key) => but(stillBanked(side, key), (s, m) => !farRound(s) && steady(m, -side), never, { side: -side, after: C.bankFor, more: [hint(null, `Too much bank. ${key} to level the wings.`, 4, null, { side: -side })] });
/** In the middle of the turn the shuttle only has to come back to the circle: there is no wings level yet. */
const easeBank = (side, key) => hint((s, m = NONE) => byHand(s) && farRound(s) && m.turn > C.turnEvery - 1 && steady(m, -side) && s.roll * side > C.bankLeft[0] * RAD && s.guid.bankCmd * side < C.bankLeft[1] * RAD && !answering(s, -side),
  `Too much bank. ${key}.`, 4, (s) => s.roll * side < C.bankLeft[1] * RAD || lean(s) * side > -C.bankOffWide, { side: -side, after: C.bankFor, rest: 0, turn: true });
export const HAND_CORRECTIONS = Object.freeze([
  SLOW, BALLOON,
  hint((s, m = NONE) => m.nose < 0 && m.up > PROMPT.turn && m.pull > C.pulling, 'Too much. Ease off.', 3, (s, m = NONE) => m.nose > 0 || m.down > C.grace || m.pull <= C.pulling, { min: 0 }),
  hint((s, m = NONE) => m.nose < 0 && m.up > PROMPT.turn && m.free >= C.letGo, 'Still too high. <down>.', 6, (s, m = NONE) => m.nose > 0 || m.down > C.grace || m.pull > C.pulling, { after: 0.15, min: 0, rest: 1 }),
  hint((s, m = NONE) => m.nose > 0 && m.down > PROMPT.turn && !m.live, 'Below the diamond. <up>.', 3, (s, m = NONE) => m.nose < 0 || m.up > C.grace, { after: 0.8, min: 0 }),
  SETTLE, TOO_HIGH, HIGH,
  hint((s, m = NONE) => s.t > 1.5 && byHand(s) && diving(s) && !m.said && misled(s), 'The diamond is off to one side. Aim at the runway you can see.', 6, (s) => s.wowMain, { rest: 1e9 }),
  easeBank(1, '<left>'), easeBank(-1, '<right>'), tooMuchBank(1, '<left>'), tooMuchBank(-1, '<right>'), thumbBank(1, 'right', '<right>'), thumbBank(-1, 'left', '<left>'),
  thumbLine(1, 'right', '<right>'), thumbLine(-1, 'left', '<left>'), offPath(1, 'above', '<up>'), offPath(-1, 'below', '<down>'),
]);

const PULL = hint((s, m = NONE) => m.nose > 0 && m.down > PROMPT.turn && s.radAlt > ft(200), '<up> now. Follow the diamond.', 4.5, (s, m = NONE) => m.nose < 0 || m.up > C.grace, { ...NOW, after: 0 });
/** "Not yet" is over when it is time, and also when the ground is coming up so fast that the caution already calls for a pull. */
const NOT_YET_OVER = (s) => s.radAlt < ft(2060) || s.guid.flareCue > 0.97 || s.gamma > -12 * RAD || sinking(s);
/** Once the mains have touched, also in a small hop after that: the nose stays up until it is time to let it down, which is the next word (PROMPT.noseKt). */
const keepNose = (text, when) => hint((s) => (s.wowMain || skipped(s)) && !s.wowNose && s.eas > kt(PROMPT.noseKt + 5) && when(s), text, 3.5, (s) => s.wowNose || s.eas < kt(PROMPT.noseKt + 1), { ...HARMLESS, after: 0 });
const KEEP_NOSE = keepNose(KEEP_IT, () => true), CHUTE_HINT = keepNose(`${KEEP_IT} <chute> to open the drag chute.`, (s) => s.chute === CHUTE.STOWED);
const roundTheCorner = (s, m) => m.nose >= 0 && s.gamma < -2.2 * RAD && s.vs < 0;
const holdOff = (s, m, heavy) => gently(s, m) && s.pitch < C.tailDeg * RAD && s.eas > kt(C.holdKt[heavy]) && s.pos.z > C.holdTo;
/** Down to the touchdown speed the shuttle is held off. From there on, and also far down the runway, more of it only makes a tail strike or a very long landing. */
const HOLD_OFF = [0, 1].map((heavy) => hint((s, m = NONE) => s.radAlt < ft(35) && s.pos.z < 900 && time(s) && holdOff(s, m, heavy), 'Keep raising the nose a little.', 5, (s, m = NONE) => s.wowMain || !holdOff(s, m, heavy), { ...AIR, ...NOW }));
const landNow = (s) => flaring(s) && !skipped(s) && !sinking(s) && s.radAlt < ft(35) && s.pos.z < 900;
const LET_DOWN = [0, 1].map((heavy) => hint((s) => landNow(s) && time(s) && s.eas < kt(C.holdKt[heavy] - C.doneKt), 'Slow enough. Let the shuttle touch down.', 3, (s) => !landNow(s), { ...NOW, pair: 'down' }));
const FAR_DOWN = hint((s) => landNow(s) && time(s) && s.pos.z < C.holdTo, 'Far enough. Let the shuttle touch down.', 3, (s) => !landNow(s), { ...NOW, pair: 'down' });
/** On the mains with the nose still in the air, and nothing bringing it down yet. */
const noseUp = (s) => s.wowMain && !s.wowNose && !noseFalling(s);
/** All wheels down, and slow enough for the brakes. The last twenty knots go by themselves. */
const rolling = (s) => s.wowNose && s.gs < kt(142) && s.gs > kt(20);
const GEAR_HINT = hint((s) => s.radAlt < ft(380) && !s.wowMain && s.gear === GEAR.UP && gearMayGo(s) && !sinking(s), '<gear> to lower the landing gear.', 5, (s) => s.gear !== GEAR.UP || sinking(s), { must: true, ...NOW });
const farEnd = (text, o) => hint((s, m = NONE) => s.radAlt < ft(110) && s.pos.z < 2200 && time(s) && gently(s, m), text, 4, (s, m = NONE) => !gently(s, m), { ...AIR, ...o });
const FAR_END = farEnd('Look at the far end of the runway. Raise the nose gently.', NOW);
const NOSE_HINT = hint((s) => noseUp(s) && s.eas < kt(PROMPT.noseKt), 'Lower the nose slowly. <down>.', 4, (s) => !noseUp(s), NOW);
const BRAKE_HINT = hint((s) => rolling(s) && s.brake < 0.1, '<brakes> to brake. Steer with <bank>.', 5, (s) => !rolling(s) || s.brake >= 0.1, { ...NOW, touch: '<brakes>. Steer with <bank>.' });
const LANDING = [
  hint((s, m = NONE) => s.radAlt < ft(950) && roundTheCorner(s, m), 'Follow the diamond and let the speed drop.', 4.5, (s, m = NONE) => !roundTheCorner(s, m), { ...AIR, ...HARMLESS }),
  GEAR_HINT, FAR_END, HOLD_OFF[0], LET_DOWN[0], FAR_DOWN, CHUTE_HINT, NOSE_HINT, BRAKE_HINT,
];
/** s to the big turn, 0 in it. Until just before it whatever bank the diamond asks for only leads back to the track, and may well be the other way. */
const toTurn = (s) => s.guid.toTurn / Math.max(60, s.gs);
const roll = (side, word) => hint((s) => s.t > 3 && s.guid.hac.dir === side && ((onCircle(s) && s.guid.hac.turnRemaining > 30 * RAD) || (s.phase === PHASE.TAEM && toTurn(s) < C.rollIn && Math.abs(s.guid.bankCmd) > 0.2)) && s.guid.bankCmd * side > 0.12 && s.roll * side < 0.5 && s.mach < 1, `Start the turn. ${word} and bank about 45 degrees.`, 5, (s) => s.guid.bankCmd * side < 0.05, { pair: 'roll', turn: true });
const ROLL_IN = [roll(1, '<right>'), roll(-1, '<left>')];
// Beside the line on a straight final, or out of the turn and not on it yet: ten degrees of bank, not the forty-five of the circle.
const lineUp = (side, name, key) => hint((s) => s.t > 6 && (s.phase === PHASE.OGS || (s.phase === PHASE.PREFINAL && !s.guid.hac.active)) && s.radAlt > ft(3500) && byHand(s) && s.guid.bankCmd * side > 7 * RAD && s.guid.bankCmd * side < 25 * RAD && besideMe(s) * side > 0 && lean(s) * side > 6 && !answering(s, side),
  `The diamond is on the ${name}. ${key} a little, then level the wings.`, 5, (s) => lean(s) * side < 3, { pair: 'line', turn: true });
const LINE_UP = [lineUp(1, 'right', '<right>'), lineUp(-1, 'left', '<left>')];
const ROLL_OUT = hint((s) => turning(s) && s.guid.hac.turnRemaining < 28 * RAD && Math.abs(s.roll) > 8 * RAD && (s.guid.bankCmd * s.roll < 0 || Math.abs(s.guid.bankCmd) < Math.abs(s.roll) - 5 * RAD), 'The turn is almost over. Level the wings.', 4, null, { turn: true });
/** Out of the turn for good: nothing left to bank for, wings level, and the runway straight ahead. */
const onFinal = (s, i = 0) => (s.phase === PHASE.OGS || s.phase === PHASE.PREFINAL) && !s.guid.hac.active && Math.abs(s.pos.x) < C.adriftM && Math.max(Math.abs(s.guid.bankCmd), Math.abs(s.roll), Math.abs(s.track)) < C.finalDeg[i] * RAD;
const HANDS_BACK = hint((s) => s.radAlt < ft(3300) && !s.speedbrakeAuto, '<auto> to give the speedbrake back to the computer.', 3.5, (s) => s.speedbrakeAuto, NOW);
/** Said before it is needed: in the practice of the touchdown the pull comes ten seconds after the start. */
const WAIT = 'Wait. <up> at 2,000 ft.';

const HANG_ON = hint((s) => s.guid.hac.active && s.guid.hac.turnRemaining < 75 * RAD && Math.abs(s.roll) > 15 * RAD && over(s) < 0.4 * RAD, 'The nose drops in the turn. <up> a little.', 4, (s) => over(s) > 0.8 * RAD, NOW);
const OPEN_UP = hint((s) => s.t > 0.6, 'Almost 40 kt too fast. <open>.', 5, (s) => !s.speedbrakeAuto && s.speedbrakeCmd > 0.6);
const BITE = hint((s) => s.t > 5 && !s.speedbrakeAuto && s.eas > kt(312), 'Slowing down. Keep the flight path on the diamond.', 4);
const CLOSING = hint((s) => s.t > 3 && s.eas < kt(C.almostKt) && !s.speedbrakeAuto, 'Almost 300 kt. <close> a little.', 4);
/** And from there on it is held, now with a little less of it and now with a little more. */
const holding = (s) => !s.speedbrakeAuto && s.radAlt > ft(C.brakeFt), HOLDING = { pair: 'speed', again: true };
const TOO_SLOW = hint((s) => s.t > 3 && holding(s) && s.eas < kt(C.keepKt[0]), 'Too slow. <close> a little.', 4, (s) => s.eas > kt(C.keepKt[1]), HOLDING);
const TOO_FAST = hint((s, m = NONE) => holding(s) && m.low < kt(C.almostKt) && s.eas > Math.max(kt(C.keepKt[2]), m.low + kt(C.regainKt)), 'Too fast. <open> a little.', 4, (s) => s.eas < kt(C.keepKt[3]), HOLDING);

export const DRILL_HINTS = Object.freeze({
  'drill-flare': Object.freeze([
    hint((s) => s.t > 0.5, 'This steep dive is normal.', 3, null, { touch: 'This steep dive is normal. <up>, <near>, to raise the nose.' }),
    hint((s) => s.t > 3.2 && s.radAlt < ft(2900) && !NOT_YET_OVER(s), WAIT, 4, NOT_YET_OVER, NOW),
    PULL, ...LANDING,
  ]),
  'drill-speed': Object.freeze([
    OPEN_UP, BITE,
    hint((s) => s.t > 6 && s.speedbrakeAuto && s.radAlt > ft(5500), 'To earn the points, move the speedbrake yourself with <both>.', 6, (s) => !s.speedbrakeAuto),
    CLOSING, TOO_SLOW, TOO_FAST,
    HANDS_BACK, PULL, ...LANDING,
  ]),
  'drill-hac': Object.freeze([
    hint((s) => s.t > 0.8, 'Follow the diamond around the turn to the runway.', 4),
    ...ROLL_IN, HANG_ON, ROLL_OUT,
    hint((s) => onFinal(s) && s.radAlt > ft(3500), 'The turn is over. Keep the flight path on the diamond.', 4, (s) => !onFinal(s, 1), NOW),
    ...LINE_UP,
    PULL, ...LANDING,
  ]),
});
/** For somebody who has never landed, and for everybody with the beginner assist: the bare minimum, on any mission. */
export const FIRST_FLIGHT_HINTS = Object.freeze([hint((s) => s.t > 1 && s.t < 60 && s.mach < C.sonic[0], 'Keep the flight path on the diamond. <up> to raise the nose.', 5, null, { touch: 'Keep the flight path on the diamond. <up>, <near>, to raise the nose.' }), ...ROLL_IN, ROLL_OUT, ...LINE_UP, hint((s) => s.radAlt < ft(2600) && s.guid.rangeToGo > 0 && s.guid.rangeToGo < C.pullRange && !NOT_YET_OVER(s), WAIT, 3, NOT_YET_OVER, NOW), PULL, ...LANDING]);
/** The same list with other lines in the place of some; [] = none. */
const swap = (list, lines) => Object.freeze(list.flatMap((h) => lines.get(h) || h)), swapAll = (lists, lines) => new Map(lists.map((l) => [l, swap(l, lines)]));
/** For a heavy shuttle, which touches down ten knots faster, and for one without a drag chute. */
const LISTS = [...Object.values(DRILL_HINTS), FIRST_FLIGHT_HINTS], HEAVY = swapAll(LISTS, new Map([[HOLD_OFF[0], HOLD_OFF[1]], [LET_DOWN[0], LET_DOWN[1]]]));
const DRY = swapAll([...LISTS, ...HEAVY.values()], new Map([[CHUTE_HINT, KEEP_NOSE]]));
/** Without the computer's speedbrake (assist 'commander') there is nothing to hand it back to. */
const BY_HAND = Object.freeze(DRILL_HINTS['drill-speed'].filter((h) => h !== HANDS_BACK));

/** No script: the coach speaks up only when something is going wrong. The prompts follow the same rule, so they stay as well. */
const CORRECTIONS_ONLY = Object.freeze([]), ALL = [...LISTS, ...HEAVY.values(), ...DRY.values(), BY_HAND, CORRECTIONS_ONLY];

/** At a desk, beside the key prompts: what they say is left out. */
const AT_DESK = swapAll(ALL, new Map([
  [PULL, hint(PULL.when, 'Follow the diamond.', 4.5, PULL.until, HARMLESS)], [GEAR_HINT, []], [FAR_END, farEnd('Look at the far end of the runway.', HARMLESS)], [CHUTE_HINT, KEEP_NOSE], [NOSE_HINT, []], [BRAKE_HINT, []],
]));

// The scripts for thumbs. Calls about the bank do not contradict each other, nor follow a diamond that is wrong. In the drill about the speedbrake the lever is in the player's hand from the start
// (game/app.js), so the coach waits until it has been moved. And in the drill about the turn one line stands for as long as it lasts, instead of silence between two corrections.
const HOLD_TURN = hint((s, m = NONE) => m.round, 'Bank about 45 degrees. Keep the flight path on the diamond.', 4, null, { always: true });
const isOut = (s) => s.speedbrakeCmd > C.boardsOut;
const BY_THUMBS = swapAll(ALL, new Map([
  ...[1, -1].map((side, i) => [ROLL_IN[i], but(ROLL_IN[i], (s, m) => steady(m, side), never, { side })]), ...[1, -1].map((side, i) => [LINE_UP[i], but(LINE_UP[i], (s, m) => !misled(s) && steady(m, side), misled, { side })]),
  [ROLL_OUT, [1, -1].map((side) => but(ROLL_OUT, (s, m) => s.roll * side > 0 && steady(m, -side), never, { side: -side, pair: 'out' }))],
  [OPEN_UP, but(OPEN_UP, () => true, (s) => s.eas < kt(C.almostKt), { holdS: 60 })], [BITE, but(BITE, isOut, never)], [CLOSING, but(CLOSING, isOut, never)], [TOO_SLOW, but(TOO_SLOW, (s) => s.speedbrakeCmd > 0.05, never)],
  [HANG_ON, HOLD_TURN],
  [CHUTE_HINT, but(CHUTE_HINT, () => true, (s) => s.chute !== CHUTE.STOWED)],   // the button under the thumb has done it: nobody is asked twice
]));
// --- The long way in ----------------------------------------------------------------------------------------------------------------------------
// Two minutes and more above Mach 1 in which nothing is urgent: the time to learn what the glass says up here. One line at a time, each once, in the order of the list when several are ready, never
// while Houston speaks (and Houston waits for the coach: comms.js update(reading)). For the first few long flights only.
const aloft = (s) => s.phase === PHASE.TAEM && s.mach > C.sonic[0], legAside = (s) => (s.guid.bankCmd - s.roll) / RAD;
const legHold = (t) => clamp(1.9 + t.length * 0.046, 3.6, 6.4);
const leg = (when, template, until = null, o = null) => hint(when, template, legHold(speak(template)), until, { pair: '', after: 0, ...o });
/** Back on track. low: below the Mach number of the lessons, on the straight way to the turn, and long enough before it not to be taken for it. */
const beside = (side, name, key, low = false) => leg((s) => (low ? s.phase === PHASE.TAEM && s.mach <= C.sonic[0] && toTurn(s) > C.asideTurn : aloft(s)) && s.t > 9 && !s.guid.sTurn && Math.abs(s.guid.bankCmd) > C.asideDeg * RAD && legAside(s) * side > C.asideDeg,
  `The diamond is on the ${name}. ${key} to bank 30 degrees.`, (s) => s.guid.bankCmd * side < 3 * RAD, { side, pair: low ? 'aside again' : 'aside', after: C.asideFor });
const swing = (side, key) => leg((s) => aloft(s) && s.t > 8 && s.guid.sTurn === side, `Too high. ${key} to bank 30 degrees until S-TRN disappears.`, (s) => s.guid.sTurn !== side, { side, pair: 'swing' });
const roundIt = (side, name) => leg((s) => s.phase === PHASE.TAEM && s.mach < 1 && s.guid.hac.dir === side && toTurn(s) < C.turnIn[0] && toTurn(s) > C.turnIn[1], `The turn to the ${name} is next. Follow the diamond.`, null, { pair: 'round' });
/** The nose, far out: up there half a mile of height goes in ten seconds, and nothing else says so. */
const bending = (s) => (s.nz * Math.cos(s.roll) - Math.cos(s.gamma)) * G0 / Math.max(s.tas, 60);   // rad/s the path turns upward: on a quick way back to the diamond no word is needed
const offLeg = (up, where, key) => leg((s) => (s.phase === PHASE.TAEM || s.phase === PHASE.HAC) && s.t > 9 && !s.guid.lost && over(s) * up < -C.offDeg[0] * RAD && bending(s) * up < Math.max(C.offBack * RAD, (-over(s) * up - C.offDeg[0] * RAD) / C.offSoon), `The diamond is ${where} you. ${key}, then wait.`, (s) => over(s) * up > -C.offDeg[1] * RAD,
  { pair: 'height', after: C.offFor, urgent: true, most: C.offMost });
/** With a short turn ahead "high" is on its way to an S-turn, and that has a word of its own. It gets the time to come first. */
const tooHigh = (short) => leg((s) => aloft(s) && s.t > 24 && s.guid.energy > C.high && s.speedbrakeAuto && !s.guid.sTurn && (s.guid.hac.turnRemaining < C.swingDeg * RAD) === short, 'Too high, so the speedbrake is open. Follow the diamond.', null, { pair: 'bar', after: short ? C.swingFor : 0 });
/** Low with the speedbrake in the player's own hand: once with a computer to give it back to, once without. */
const lowByHand = (text) => leg((s) => aloft(s) && s.t > 24 && s.guid.energy < C.low && !s.speedbrakeAuto, `Too low. ${text}`, null, { pair: 'bar' });
const LOW_LENT = lowByHand('<auto> to let the computer close the speedbrake.'), LOW_OWN = lowByHand('<close>.');
const HALF_YOURS = leg((s) => aloft(s) && s.t > 56 && s.speedbrakeAuto, 'The computer moves the speedbrake here. You steer.', null, { pair: 'computer' });
/** With the beginner assist it steers as well: whoever lets go sees the shuttle fly by itself, and has to know where that ends. */
const HELD = leg((s) => aloft(s) && s.t > 34, 'The computer steers here. At 2,000 ft you raise the nose.', null, { pair: 'computer' });
const ABOUT_BAR = leg((s) => aloft(s) && s.t > 34 && Math.abs(s.guid.energy) < 0.25, 'The bar beside the map shows if you are too high or too low.', null, { pair: 'bar' });
export const LEG_HINTS = Object.freeze([
  beside(1, 'right', '<right>'), beside(-1, 'left', '<left>'), beside(1, 'right', '<right>', true), beside(-1, 'left', '<left>', true), swing(1, '<right>'), swing(-1, '<left>'),
  leg((s) => s.phase === PHASE.TAEM && s.mach > 1 && s.t > 5 && Math.abs(s.roll) > C.steepDeg[0] * RAD, 'Too much bank. Stay at 30 degrees or less.', (s) => Math.abs(s.roll) < C.steepDeg[1] * RAD, { pair: 'steep', after: 2, urgent: true }),
  offLeg(1, 'above', '<up>'), offLeg(-1, 'below', '<down>'),
  leg((s) => aloft(s), 'The flight path shows where you go. Keep it on the diamond.', null, { pair: 'first' }),
  leg((s) => aloft(s), '<up> to raise the nose. Bank with <bank>.', null, { pair: 'stick', touch: '<up>, <near>, to raise the nose. Move it sideways to bank.' }),   // for whoever has never flown at all
  leg((s) => aloft(s) && s.t > 14, 'The shuttle responds slowly here. Steer a little, then wait.', null, { pair: 'slow' }),
  tooHigh(false), tooHigh(true),
  leg((s) => aloft(s) && s.t > 24 && s.guid.energy < C.low && s.speedbrakeAuto, 'Too low. Fly straight to the turn.', null, { pair: 'bar' }), LOW_LENT, LOW_OWN,
  ABOUT_BAR,
  leg((s) => aloft(s) && s.t > 44 && s.mach > 1.4, 'To skip ahead, <time>. The computer flies this part.', null, { pair: 'clock' }),
  HELD, HALF_YOURS,
  leg((s) => s.phase === PHASE.TAEM && s.t > 66 && s.mach > C.sonic[1], '<look> to look around.', null, { pair: 'look' }),
  leg((s) => s.phase === PHASE.TAEM && s.mach < C.sonic[1] && s.mach > C.sonic[2], 'The shuttle shakes at Mach 1. Stay on the diamond.', null, { pair: 'sonic' }),
  roundIt(1, 'right'), roundIt(-1, 'left'), ...ROLL_IN,
]);
/** Who has flown it once, or is back after a restart, hears only what today is about. */
const TODAY = new Set(['aside', 'aside again', 'swing', 'steep', 'height', 'bar', 'round', 'roll']), LEG_AGAIN = Object.freeze(LEG_HINTS.filter((h) => (TODAY.has(h.pair) && h !== ABOUT_BAR) || h === HELD));
/** first: has never landed, and is told which way the stick goes. again: has been here before. roll: nobody else says when to roll in. assist: how much the computer does. */
export function legHintsFor({ first = false, again = false, roll = true, assist = 'pilot' } = {}) {
  const not = [assist === 'cadet' ? HALF_YOURS : HELD, assist === 'commander' ? LOW_LENT : LOW_OWN]; return (again ? LEG_AGAIN : LEG_HINTS).filter((h) => (first || h.pair !== 'stick') && (roll || h.pair !== 'roll') && !not.includes(h));
}
/** update(viewState, dt, busy) -> hint or null. busy: somebody is speaking. again: the first words belong to the one about the clock. Allocation free. */
export function createLegCoach(list, again = false) {
  const n = list.length, left = new Uint8Array(n), held = new Float32Array(n), rest = new Float32Array(n); let cur = -1, up = 0, wait = 0; for (let i = 0; i < n; i++) left[i] = list[i].most;
  function drop(read) { const p = list[cur].pair; for (let k = 0; k < n; k++) if (list[k].pair === p) { if (read) rest[k] = C.legRest; else left[k]++; } cur = -1; wait = C.legGap; }
  function show(i) { cur = i; up = 0; const p = list[i].pair; for (let k = 0; k < n; k++) if (list[k].pair === p) left[k]--; return list[i]; }
  const due = (i, s) => left[i] > 0 && rest[i] <= 0 && (list[i].after > 0 ? held[i] >= list[i].after : list[i].when(s, NONE));
  /** Something about the nose or the bank that will not wait. Where to turn goes before that, whatever the pause between two lines says. */
  function pressing(s) {
    let u = -1; for (let i = 0; i < n && u < 0; i++) if (list[i].urgent && due(i, s)) u = i; if (u < 0) return -1;
    for (let i = 0; i < n; i++) if (list[i].side !== 0 && due(i, s)) return i; return u;
  }
  return {
    /** The clock ran faster, or stopped doing so: whatever was up belongs to another moment. */
    rest() { if (cur >= 0) drop(up > C.legRead); wait = C.legGap; held.fill(0); },
    update(s, dt, busy = false) {
      if (s.autopilot || s.wowMain || s.radAlt < 3000) { if (cur >= 0) drop(up > C.legRead); held.fill(0); return null; }
      for (let i = 0; i < n; i++) { if (rest[i] > 0) rest[i] -= dt; if (list[i].after > 0) held[i] = list[i].when(s, NONE) ? held[i] + dt : 0; }
      if (cur >= 0) {
        up += dt; const h = list[cur];
        if (busy) drop(up > C.legRead); else if (up >= h.holdS || (h.until && up > h.min && h.until(s, NONE))) drop(true); else if (h.urgent || h.side !== 0 || pressing(s) < 0) return h; else drop(up > C.legRead);
      }
      if (busy) wait = Math.max(wait, C.legAir); else wait -= dt;
      if (busy || s.t < C.legFrom[again ? 1 : 0]) return null; const u = pressing(s); if (u >= 0) return show(u);
      if (wait > 0) return null;
      for (let i = 0; i < n; i++) if (due(i, s)) return show(i);
      return null;
    },
  };
}

/**
 * What to coach on this flight: the drill's own script, the first-flight one for novices and with the beginner assist, corrections alone for whoever flies with
 * the standard assist and has landed, but without a star so far (learning), else null: no hints. massKg matters when it is not the weight in the mission list (free flight, the daily mission).
 * hands: thumbs fly. Else the lines leave out what the key prompts say, except with the assist 'commander', which has none.
 */
export function hintsFor(missionId, { novice = false, assist = 'pilot', chute = true, learning = false, massKg = missionById(missionId)?.massKg, hands = false } = {}) {
  let list = (Object.hasOwn(DRILL_HINTS, missionId) && DRILL_HINTS[missionId]) || (novice || assist === 'cadet' ? FIRST_FLIGHT_HINTS : null);
  if (!list) list = learning && assist === 'pilot' ? CORRECTIONS_ONLY : null;
  else if (assist === 'commander' && list === DRILL_HINTS['drill-speed']) list = BY_HAND;
  else { if (targetTouchdownKt({ massKg }) > C.holdKt[0]) list = HEAVY.get(list); if (chute === false) list = DRY.get(list); }
  return list && (hands ? BY_THUMBS.get(list) : assist === 'commander' ? list : AT_DESK.get(list));
}

/**
 * runner.update(viewState, dt, pull) -> the hint object to show, or null. Allocation free; call it every frame. Without a list it says nothing, corrections included,
 * and with the autopilot on neither: a computer needs no coach, and whoever takes over is coached from there. pull: what the pilot does with the stick, nose up
 * positive. Only HAND_CORRECTIONS ask for it.
 */
export function createHintRunner(list, corrections = CORRECTIONS) {
  const stands = list?.find((h) => h.always) || null, n = corrections.length, held = new Float32Array(n), rest = new Float32Array(n), times = new Uint16Array(n), ripe = new Float32Array(list?.length || 0), m = memory();
  let next = 0, cur = null, at = -1, left = 0, shown = 0, said = 0, fix = -1, fixLeft = 0, fixShown = 0, word = null;
  function remember(s, dt, pull) {
    m.nose = s.phase === PHASE.ROLLOUT ? 0 : pullAdvice(s, m.nose);       // like the prompts: once it has touched, it is too low for a word
    m.up = m.nose > 0 ? 0 : m.up + dt; m.down = m.nose < 0 ? 0 : m.down + dt; m.turn += dt; if (!s.speedbrakeAuto && s.eas < m.low) m.low = s.eas;
    const wide = Math.abs(s.guid.xtrack); if (dt > 0 && m.wide >= 0) m.trend += ((wide - m.wide) / dt - m.trend) * Math.min(1, dt / 0.6); m.wide = wide;
    m.adrift = wide > C.adriftM && m.trend > 3; m.pull = pull; m.free = pull > C.pulling ? 0 : m.free + dt; m.rolled += dt;
    if (stands) { const k = C.inTurn[m.round ? 1 : 0] * RAD, dir = s.guid.hac.dir; m.round = byHand(s) && farRound(s) && s.roll * dir > k && s.guid.bankCmd * dir > k; }
  }
  /** Whatever was up goes. What has been said stays said. */
  function quiet() { cur = null; at = -1; left = shown = said = 0; fix = -1; word = null; held.fill(0); ripe.fill(0); m.nose = 0; m.up = m.down = 99; m.live = m.said = m.round = false; }
  /** Which way to put it this time. */
  function wording(i, s) { const h = corrections[i], k = h.more ? times[i]++ % (h.more.length + 1) : 0; if (h.turn) m.turn = 0; return h.instead && h.instead.when(s, m) ? h.instead : k ? h.more[k - 1] : h; }
  function choose(s, dt) {
    let due = -1, busy = false;
    for (let i = 0; i < n; i++) {
      if (rest[i] > 0) rest[i] -= dt;
      if (corrections[i].when(s, m)) { held[i] += dt; busy = true; if (due < 0 && held[i] >= corrections[i].after && rest[i] <= 0) due = i; } else held[i] = 0;
    }
    if (fix >= 0) {
      fixLeft -= dt; fixShown += dt; const h = corrections[fix];
      if (fixLeft <= 0 || (fixShown > h.min && h.until(s, m))) fix = -1;
      else if (!(due >= 0 && due < fix && fixShown > h.min)) return word;
    }
    if (due >= 0 && !(cur && cur.must && !cur.until(s, m))) {
      if (cur && cur.until && !(cur.live && said >= C.said) && !cur.until(s, m)) { next = at; ripe[at] = 0; }   // cut short before it was done, or before anybody could read it: it may come again
      cur = null; fix = due; fixLeft = corrections[due].holdS; fixShown = 0; rest[due] = fixLeft + corrections[due].rest;
      return word = wording(due, s);
    }
    const fits = !busy && normal(s);
    for (let i = list.length - 1; i >= next; i--) {
      const h = list[i]; if (h.always) continue;
      ripe[i] = !(h.air && !fits) && h.when(s, m) ? ripe[i] + dt : Math.min(ripe[i], 0); if (ripe[i] <= 0 || (h.live && ripe[i] < h.after)) continue;
      if (cur && shown < 1.1 && i === next && !s.wowMain) break;
      if (i !== at) said = 0;
      cur = h; at = i; left = h.holdS; shown = 0; next = i + 1; if (h.turn) m.turn = 0;
      if (h.again) { ripe[i] = -h.holdS - h.rest; while (next > 0 && list[next - 1].pair === h.pair) next--; } else while (h.pair && next < list.length && list[next].pair === h.pair) next++;
      break;
    }
    if (!cur) return standing(s);
    left -= dt; shown += dt; said += dt;
    if (left <= 0) cur = null;
    else if (shown > cur.min && ((cur.until && cur.until(s, m)) || (cur.air && !cur.live && !fits))) { if (cur.live && next === at + 1 && said < C.said) { next = at; ripe[at] = 0; } cur = null; }
    return cur || standing(s);
  }
  const standing = (s) => (stands && stands.when(s, m) ? stands : null);
  return {
    update(s, dt, pull = 0) {
      if (!list) return null;
      if (s.autopilot) { quiet(); return null; }
      m.live = !!cur && cur.live && !cur.must; m.said = !!cur; remember(s, dt, pull);
      const h = choose(s, dt); if (h !== null && h.side !== 0) { m.side = h.side; m.rolled = 0; } return h !== null && s.failures.length > 0 && s.failures.includes('HUD_FAIL') ? h.dark : h;
    },
    reset() { quiet(); next = 0; rest.fill(0); times.fill(0); Object.assign(m, NONE); },
  };
}
