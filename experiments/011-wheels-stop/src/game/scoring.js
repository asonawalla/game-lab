// Turns the sim's record of a run into the result of a landing. Pure: same record in, same card out.
//
// Design notes (read before tuning)
// - Every scored quantity runs through a smooth curve, so one more foot never costs a star by itself.
// - The curves only touch 1.0 at an unreachable zero error, so 1000 is a horizon and not a destination.
// - The printed points always add up to the printed total. Assist and penalties are items like any other.
// - Inside, a result is still a medal: bronze, silver, gold are one, two and three stars, and saves know them by those names. The player only ever reads about stars.
// - Things a crafty player would try, and why they do not pay:
//     float to the far end for a soft touch   softness, speed and derotation credit fades outside the touchdown zone
//     lock the brakes to stop early           stopping early is worth nothing; braking above 140 kt and blown tires cost points
//     kiss, skip, thump                       sink is judged on the hardest contact, and every skip costs extra
//     land on the lakebed, grass or shoulder  off-runway touchdowns keep a fraction of the points and never earn a star
//     dive under the turn straight at the runway  the turn you did not fly scores zero, not "zero error"
//     land from the wrong end, or elsewhere   recognized by name, priced, no star
//     cut across the grass and come back      its own row by distance, one star at best
//     hand it to the computer                 the card is still filled in, but it earns nothing
//     beginner assist                         capped below three stars, and at one if the help flew the last 300 ft all but alone
//     leave the speedbrake to the computer    in the drill about the speedbrake that is the exercise: no points for its work, one star at best
//     break the shuttle on the way to a good total   a hard hit, skips, a scraped tail and blown tires cap the stars, however good the rest was
//     cut the turn and land well              the turn is what a long mission is for: two stars at best, one in the drill about it
//     land in a crosswind and let go          where the rollout is the exercise: two stars at best when it stops far from the center line
//     land well beside the center line        more than 100 ft is one star at best
//     manual speedbrake                       a small bonus: it decides a close call, it does not turn two-star work into three
//     free flight, practice                   scored like the rest, never a star
import { clamp, smoothstep } from '../shared/math.js';
import { M2FT, FT2M, MS2KT, DEG } from '../shared/units.js';
import { SITES, geoToWorld, worldToGeo } from '../world/sites.js';
import { flightGoals } from './goals.js';

export const SCORING = {
  weights: { sink: 250, point: 200, speed: 150, centre: 100, derotate: 75, approach: 125, stop: 100, hold: 0 }, // sums to 1000. hold = keeping 300 kt in the dive, only where a mission asks for it
  sinkFtS: 6.2, sinkPow: 1.9,             // 2 ft/s = 89%, 4.5 = 58%, 9 = 13%
  targetFt: 2500, longFt: 1500, shortFt: 1100, pointPow: 1.6,
  zoneLongFt: [1500, 6500], zoneShortFt: [1200, 3000], zoneFloor: 0.35, // credit for technique fades between these errors
  speedFastKt: 24, speedSlowKt: 20, speedPow: 1.8,
  centreFt: 45, centrePow: 1.5, centreTouchShare: 0.6,
  noseRate: 4.6, nosePow: 2.2,            // deg/s at nose contact
  noseKt: [158, 34], noseKtChute: 140,    // ideal KEAS at nose contact and tolerance; with the chute out first it is slower by then
  noseRateShare: 0.75,
  holdHand: [0.1, 0.6], holdCap: 0.25,    // share of the dive with the speedbrake in the pilot's hand: no credit .. full credit; below this credit it is bronze at best
  holdKt: [4, 9], holdGiven: 0.44,        // rms off the reference speed: free up to the first, e-folding from there. A start off speed is allowed for: that share of it is left even in the best rms
  ogsM: 60, ogsPow: 1.3, ogsSide: 0.5,    // m off the flight path; a meter beside the line counts half a metre above or below it
  hacM: 420, hacPow: 1.2, hacShare: 0.4,
  hacCut: 550,                            // m off the circle on average: that turn was not flown. Straight across the smallest one is 560, the shakiest honest try of the bots 380
  fastApproachKt: [322, 370],             // credit for the approach fades as peak speed runs through this band
  stopSpareFt: 2000, brakeShare: 0.3,
  brakeBest: 0.95, brakeFastS: 3, brakeTyre: 0.5, // the most a stop earns for its braking; s of hard pedal above 140 kt; share left after a tire cooked by the brakes
  offRunwayCredit: 0.4, wrongWayCredit: 0.4,
  penalty: { bounce: 35, bounceMax: 105, tyre: 60, tyreMax: 180, excursion: 250, excursionM: 40, tail: 80, tailM: 0.15, gearLate: 30, gearEarly: 30, wrongWay: 150, off: 60, offMax: 200, offM: 40, offLakebed: 0.5 },
  gearLateFt: [70, 150], gearEarlyFt: [2000, 4500],
  openS: 20,                              // s with the speedbrake out by hand and too little energy, far out, that are to blame for a touchdown short of the runway
  offGraze: { m: 1, t: 0.5 },             // a tire edge over the line for a moment is not an excursion
  stoppedMin: 160,                        // wheels stop anywhere beats the best crash (crashMax)
  handsLowS: 2.5,                         // s of stick below 300 ft that make a landing with beginner assist the pilot's own. The shakiest beginner of the bots has 4
  scrapeM: 0.002,                         // m the tail has to dig in to be on the card at all
  commanderBonus: 0.07, cadetTrim: 0.16,   // see assistTotal()
  crashMax: 150, crashAirMax: 95,
  medals: { bronze: 500, silver: 700, gold: 850 },
  // A star is for bringing the shuttle back in one piece. Past these the best is bronze / silver, whatever the total says.
  cap: { bronze: { sinkFtS: 9.6, bounces: 3, tyres: 2, sideFt: 100 }, silver: { sinkFtS: 6, bounces: 2 } },
  stopSideFt: 50,                         // stopped farther than this from the center line: that was not steered
};

const RANGE_TO_GO_M = { flare: 6000, final: 11500, prefinal: 14500, hac: 24000, taem: 90000 }; // crash credit: straight-line distance at the start of a run
const MEDALS = ['bronze', 'silver', 'gold'], GOOD_PATH = 9, GOOD_TURN = 61;   // m: what the tooltips call the best, a few points short of all there are. 1 ft/s is the same for the descent

const num = (v, d = null) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const obj = (v) => (v && typeof v === 'object' ? v : null);
export const hasFailure = (mis, code) => Array.isArray(mis?.failures) && mis.failures.some((x) => x === code || x?.code === code);
/** 1 at no error, falling off as it grows. */
export const fall = (err, width, pow) => Math.exp(-Math.pow(Math.abs(err) / width, pow));

/** 12345.6 -> "12,346" without depending on the locale. */
function group(n) {
  const s = String(Math.abs(Math.round(n)));
  return (n < 0 && s !== '0' ? '\u2212' : '') + s.replace(/\B(?=(\d{3})+$)/g, ',');
}
/** A slash that does not end a line: Firefox breaks "ft/s" after it. */
const PER = '/\u2060';
const feet = (v) => `${group(v)} ft`, knots = (v) => `${Math.round(v)} kt`;

/** Nominal touchdown speed in KEAS: 195, or 205 for a heavy shuttle. Same rule and weight break as the sim's guidance, so the display and the card agree. */
export function targetTouchdownKt(mission) { return num(mission?.tdKt) ?? (num(mission?.massKg, 93000) > 99800 ? 205 : 195); }
function targetTouchdownFt(mission) { return num(mission?.tdFt, SCORING.targetFt); }

function runwayOf(mission) {
  const r = SITES[mission?.site]?.runways?.[mission?.runway];
  return { length: num(r?.length, 4572), width: num(r?.width, 91.4), overrun: num(r?.overrun, 300), surface: r?.surface || 'runway' };
}

/** The weights for this mission. Drills shift them with mission.weights; an approach that is not flown is shared out. */
export function weightsFor(mission) {
  const w = { ...SCORING.weights }, custom = obj(mission?.weights) || {};
  w.hold = num(custom.hold, 0);
  if ((mission?.start?.preset ?? 'final') === 'flare') w.approach = w.hold = 0;
  let fixed = 0, free = 0;
  for (const k in w) { if (num(custom[k]) !== null && w[k] > 0) { w[k] = clamp(custom[k], 0, 1000); fixed += w[k]; } else free += w[k]; }
  const scale = free > 0 ? Math.max(0, 1000 - fixed) / free : 0;
  for (const k in w) if (num(custom[k]) === null || w[k] === 0) w[k] *= scale;
  return w;
}

/** Manual speedbrake (commander): x1.07 for ordinary scores, squeezing toward x1 at the top. Beginner (cadet): trims more the better you do, max 840. Both monotonic. */
export function assistTotal(base, assist) {
  const b = clamp(base / 1000, 0, 1);
  if (assist === 'commander') return base * (1 + SCORING.commanderBonus * (1 - b ** 4));
  if (assist === 'cadet') return base * (1 - SCORING.cadetTrim * b * b);
  return base;
}

const medalsOf = (mission) => ({ ...SCORING.medals, ...(obj(mission?.medals) || {}) });
const isLoose = (mission) => mission?.group === 'free';   // free flight, and practice from a nearer start

function medalFor(total, mission) {
  const m = medalsOf(mission);
  return total >= m.gold ? 'gold' : total >= m.silver ? 'silver' : total >= m.bronze ? 'bronze' : null;
}

/**
 * @param record  sim record (createRecord shape); anything missing or non-finite scores zero for that line, never throws
 * @param assist  'cadet' | 'pilot' | 'commander'
 * @param opts    {auto}:  the computer had the controls at the end
 * @returns {total, stars, medal, cap, why, items:[{id,label,value,points,max,note,kind}], goals:[ids], counts, facts}
 *          items: value = what was done, note = what the best is. kind 'score' has a max, 'penalty' and 'bonus' have not
 *          cap: what kept the stars below what the total was worth (see medalCap), '' when nothing did. why: what to read when a landing earns no stars, '' otherwise
 *          counts=false: show it, but it is not a result (the computer flew, or an unfinished run)
 */
export function scoreRun(record, mission, assist = 'pilot', opts = {}) {
  const rec = obj(record) || {}, mis = obj(mission) || {};
  const facts = gatherFacts(rec, mis, assist); facts.computer = facts.autopilot && opts?.auto === true;   // not only had a hand in it: it was the one that flew the shuttle there
  facts.loose = isLoose(mis);
  const card = facts.outcome === 'crash' ? scoreCrash(facts, mis) : facts.outcome ? scoreLanding(facts, mis, assist) : { total: 0, items: [], medal: null, cap: '' };
  if (facts.autopilot || isLoose(mis)) { card.medal = null; card.cap = ''; }
  card.stars = MEDALS.indexOf(card.medal) + 1;
  card.why = card.stars || facts.outcome === 'crash' ? '' : noStars(facts, mis);
  card.counts = !!facts.outcome && !facts.autopilot;
  card.facts = facts;
  card.goals = card.counts ? flightGoals({ record: rec, mission: mis, assist, card, facts }) : [];
  return card;
}

/** Why a landing earns no stars. */
function noStars(a, mis) {
  if (!a.outcome) return 'The flight was not finished. No stars.';
  if (a.autopilot) return a.computer ? 'The computer landed. No stars.' : 'The computer flew part of the way. No stars.';
  if (isLoose(mis)) return mis.practiceOf ? 'This start earns no stars.' : 'Free flight earns no stars.';
  if (a.landedOn) return `You landed on runway ${a.landedOn}. The mission ends on runway ${mis.runway}.`;
  if (a.outcome !== 'landed') return 'The shuttle stopped off the runway. No stars.';
  if (a.wrongWay) return 'You landed in the wrong direction. No stars.';
  if (!a.onRunway) return 'The shuttle touched down off the runway. No stars.';
  return `The first star needs ${medalsOf(mis).bronze} points.`;
}

/** Everything the rest of the game wants to know about a run, in the units it is spoken in. null = did not happen or not measurable. */
function gatherFacts(rec, mis, assist) {
  const rw = runwayOf(mis), td = obj(rec.td), nose = obj(rec.nose), stop = obj(rec.stop), crash = obj(rec.crash), gear = obj(rec.gear), chute = obj(rec.chute), off = obj(rec.off);
  const ft = (v) => (num(v) === null ? null : v * M2FT);
  const downM = num(td?.downrange), latM = num(td?.lateral), stopM = num(stop?.downrange), stopLatM = num(stop?.lateral);
  const inside = (lat, down, slack) => lat !== null && down !== null && Math.abs(lat) <= rw.width / 2 + 0.5 && down >= -slack && down <= rw.length + slack;
  let outcome = ['landed', 'excursion', 'crash'].includes(rec.outcome) ? rec.outcome : null;
  if (!outcome && crash?.reason) outcome = 'crash';
  if (outcome === 'landed' && !td) outcome = null; // a landing that never touched down is a broken record, not a result
  const crab = num(td?.crab, 0);
  const wrongWay = !!td && (Math.cos(crab) < 0 || (stopM !== null && downM !== null && stopM < downM - 60));
  const sink = num(td?.sink), hardest = num(rec.hardest, 0), handsLow = num(rec.handsLow);
  const blown = clamp(Math.floor(num(rec.tireBlown, 0)), 0, 4), y = obj(rec.tyreWhy), why = y && num(y.sink, 0) + num(y.brakes, 0) + num(y.fault, 0) > 0 ? y : null;
  const ours = Math.min(blown, why ? num(why.fault, 0) : hasFailure(mis, 'TIRE_SOFT') && td ? 1 : 0);   // the one the mission let down costs nothing
  const tailM = Math.max(0, num(rec.tailScrape, 0)), tailPitch = num(rec.tailPitch, 0) > 0 ? rec.tailPitch : num(td?.pitch);
  const onRunway = inside(latM, downM, 0), offM = num(off?.max, 0), offT = num(off?.t, 0), z = num(crash?.z), x = num(crash?.x);
  return {
    outcome, runway: rw, runwayId: mis.runway ?? null, assumedStart: mis.start?.preset || 'final',
    // Begun farther out than the mission's own start: from there, m. The rest is about the way in. null = not measured
    beganM: mis.from ? num(rec.startDist, 0) || null : null, slowed: rec.slowed === true, turnedDeg: num(rec.turned, 0) * DEG, openS: num(rec.handOpen, 0), assist, hands: assist === 'cadet' && num(rec.handsPull) !== null ? rec.handsPull > 0 : null,   // hands: has somebody pulled at all, where only the help can have done it instead
    spent: obj(rec.spent) && num(rec.spent.alt) !== null ? { ft: rec.spent.alt * M2FT, mach: num(rec.spent.mach, 0), bankDeg: num(rec.spent.bank, 0) * DEG } : null,
    touched: !!td, onRunway, onOverrun: !onRunway && inside(latM, downM, rw.overrun), wrongWay,
    landedOn: wrongWay ? otherEnd(mis) : td && !onRunway && latM !== null && downM !== null ? otherRunway(mis, latM, downM, stopLatM === null ? 0 : stopLatM - latM, stopM === null ? 1 : stopM - downM) : null, // id of the runway it was, when it was not the one of the mission
    off: off && (offM >= SCORING.offGraze.m || offT >= SCORING.offGraze.t) ? { ft: offM * M2FT, t: offT } : null,
    handsOff: assist === 'cadet' && handsLow !== null && handsLow < SCORING.handsLowS,     // records from before this was measured get the benefit of the doubt
    sinkFtS: sink === null ? null : Math.max(0, sink) * M2FT,
    worstSinkFtS: sink === null ? null : Math.max(0, sink, hardest) * M2FT,
    downFt: ft(downM), lateralFt: ft(latM), pointErrFt: downM === null ? null : ft(downM) - targetTouchdownFt(mis),
    speedErrKt: num(td?.eas) === null ? null : td.eas * MS2KT - targetTouchdownKt(mis), kt: num(td?.eas) === null ? null : td.eas * MS2KT,
    noseRate: num(nose?.rate) === null ? null : Math.abs(nose.rate) * DEG, noseKt: num(nose?.eas) === null ? null : nose.eas * MS2KT, chuteFirst: num(chute?.t) !== null && num(nose?.t) !== null && chute.t < nose.t,
    holdKt: num(rec.ogsKtErr) ? rec.ogsKtErr * MS2KT : null,
    stopLateralFt: ft(stopLatM),
    rolloutFt: num(stop?.rollout) !== null ? Math.abs(stop.rollout) * M2FT : stopM !== null && downM !== null ? Math.abs(stopM - downM) * M2FT : null,
    spareFt: stopM === null ? null : (rw.length - stopM) * M2FT,
    offPavementM: stopM === null || stopLatM === null ? null : Math.hypot(Math.max(0, Math.abs(stopLatM) - rw.width / 2), Math.max(0, stopM - rw.length - rw.overrun, -rw.overrun - stopM)),
    bounces: clamp(Math.floor(num(rec.bounces, 0)), 0, 99), skipFt: ft(rec.skipHigh), // null = nobody measured it
    // tyres: those the pilot answers for. tyreWhy counts them by cause, null when the recorder does not know.
    tyres: blown - ours, tyresOurs: ours, tyreWhy: why && { sink: num(why.sink, 0), brakes: num(why.brakes, 0) },
    ogsM: num(rec.ogsErr), ogsXM: num(rec.ogsXErr, 0), ogsHand: num(rec.ogsHand), hacM: num(rec.hacErr), peakKt: num(rec.maxEas, 0) * MS2KT, maxNz: num(rec.maxNz, 1),
    brakeFastS: Math.max(0, num(rec.brakeFast, 0)),
    tailM, scraped: tailM > SCORING.scrapeM, tailPitchDeg: tailPitch === null ? null : tailPitch * DEG,
    gearFt: ft(gear?.alt), autopilot: rec.autopilotUsed === true, handsLow,
    // shortFt: before the threshold, negative = past it. sideFt: + = right of the center line. rolledS: since the first touchdown. push: -1 nose down .. +1 nose up, the last 2 s of the stick.
    crash: crash || outcome === 'crash' ? { reason: String(crash?.reason || 'UNKNOWN'), x, z, sinkFtS: ft(crash?.sink), kt: num(crash?.eas) === null ? null : crash.eas * MS2KT, rollDeg: num(crash?.roll) === null ? null : crash.roll * DEG, gammaDeg: num(crash?.gamma) === null ? null : crash.gamma * DEG, push: num(crash?.push), shortFt: ft(z), sideFt: ft(x), rolledS: num(crash?.t) !== null && num(td?.t) !== null ? Math.max(0, crash.t - td.t) : 0 } : null,
  };
}

// --- Which runway was it? ----------------------------------------------------------------------------------------------------------------
const runwaysAt = (mis) => obj(SITES[mis?.site]?.runways) || {};
/** The id painted on the far end of the mission's runway. */
function otherEnd(mis) {
  const all = runwaysAt(mis), own = all[mis?.runway]; if (!own) return null;
  const far = worldToGeo(SITES[mis.site], own, 0, -own.length);
  return Object.keys(all).find((id) => Math.hypot(all[id].threshold.e - far.e, all[id].threshold.n - far.n) < 60) || null;
}
/** The runway under a touchdown that missed the mission's own; dx, dDown = where it rolled, which tells one end from the other. */
function otherRunway(mis, lat, down, dx, dDown) {
  const all = runwaysAt(mis), own = all[mis?.runway]; if (!own) return null;
  const at = worldToGeo(SITES[mis.site], own, lat, -down), p = {};
  for (const id in all) {
    const r = all[id]; if (r === own) continue; geoToWorld(SITES[mis.site], r, at.e, at.n, p);
    const turn = r.headingTrue - own.headingTrue;
    if (Math.abs(p.x) <= r.width / 2 + 3 && -p.z >= -30 && -p.z <= r.length && dx * Math.sin(turn) + dDown * Math.cos(turn) > 0) return id;
  }
  return null;
}
function scoreLanding(a, mis, assist) {
  const S = SCORING, w = weightsFor(mis), items = [];
  const add = (id, label, value, frac, max, note) => items.push({ id, label, value, points: Math.round(clamp(num(frac, 0), 0, 1) * max), max: Math.round(max), note, kind: 'score' });
  const fine = (id, label, value, amount, note) => { const p = Math.round(num(amount, 0)); if (p > 0) items.push({ id, label, value, points: -p, max: 0, note, kind: 'penalty' }); };
  const NONE = 'No data';

  // How much credit technique earns depends on where it was shown.
  const errFt = a.pointErrFt;
  let credit = errFt === null ? S.zoneFloor : 1 - (1 - S.zoneFloor) * (errFt > 0 ? smoothstep(S.zoneLongFt[0], S.zoneLongFt[1], errFt) : smoothstep(S.zoneShortFt[0], S.zoneShortFt[1], -errFt));
  if (!a.onRunway && !a.onOverrun) credit *= S.offRunwayCredit;
  if (a.wrongWay) credit *= S.wrongWayCredit;
  const half = 0.5 + 0.5 * credit;                    // speed and the nose depend on it only by half
  const reason = a.wrongWay ? 'you landed in the wrong direction' : !a.onRunway && !a.onOverrun ? 'you missed the runway' : errFt > 0 ? 'you touched down too late' : 'you touched down too early';
  const creditNote = (k) => (k > 0.95 ? '' : ` Only ${Math.round(k * 100)}% counts, because ${reason}.`);

  // 1. Descent. The hardest contact is what counts, not the first
  const s = a.worstSinkFtS;
  add('sink', 'Descent at touchdown', s === null ? NONE : `${s.toFixed(1)} ft${PER}s`, s === null ? 0 : fall(s, S.sinkFtS, S.sinkPow) * credit, w.sink, `Best: under 1 ft${PER}s.${creditNote(credit)}`);

  // 2. Touchdown point
  const where = errFt === null ? 0 : fall(errFt, errFt > 0 ? S.longFt : S.shortFt, S.pointPow) * (a.onRunway ? 1 : a.onOverrun ? 0.5 : 0) * (a.wrongWay ? 0 : 1);
  add('point', 'Touchdown point', a.downFt === null ? NONE : a.downFt < 0 ? `${feet(-a.downFt)} short` : feet(a.downFt), where, w.point,
    `Best: ${feet(targetTouchdownFt(mis))} past the start of the runway.${a.landedOn ? ` You landed on runway ${a.landedOn}.` : ''}`);

  // 3. Touchdown speed
  const tgt = targetTouchdownKt(mis), dv = a.speedErrKt;
  add('speed', 'Touchdown speed', a.kt === null ? NONE : knots(a.kt), dv === null ? 0 : fall(dv, dv > 0 ? S.speedFastKt : S.speedSlowKt, S.speedPow) * half, w.speed, `Best: ${knots(tgt)}.${creditNote(half)}`);

  // 4. Center line, at touchdown and at the stop. A mission about the rollout moves the credit there (mission.centreTouchShare)
  const share = clamp(num(mis.centreTouchShare, S.centreTouchShare), 0, 1), cT = a.lateralFt === null ? 0 : fall(a.lateralFt, S.centreFt, S.centrePow), cS = a.stopLateralFt === null ? 0 : fall(a.stopLateralFt, S.centreFt, S.centrePow);
  add('centre', 'Distance from the center line', a.lateralFt === null ? NONE : feet(Math.max(Math.abs(a.lateralFt), Math.abs(a.stopLateralFt ?? 0))), share * cT + (1 - share) * cS, w.centre,
    `${a.lateralFt === null || a.stopLateralFt === null ? '' : `${feet(Math.abs(a.lateralFt))} at touchdown, ${feet(Math.abs(a.stopLateralFt))} at the stop. `}Best: 0 ft.`);

  // 5. Lowering the nose
  const nr = a.noseRate, nk = a.noseKt;
  const nIdeal = a.chuteFirst ? S.noseKtChute : S.noseKt[0], nT = nk === null ? 0.5 : fall(nk - nIdeal, S.noseKt[1], 2), nR = nr === null ? 0 : fall(nr, S.noseRate, S.nosePow);
  const nCost = nR * (1 - S.noseRateShare) * (1 - nT) * half * w.derotate;             // points lost to the speed alone: when there are any, the note says that speed
  add('derotate', 'Lowering the nose', nr === null ? NONE : `${nr.toFixed(1)}\u00b0${PER}s`, nR * (S.noseRateShare + (1 - S.noseRateShare) * nT) * half, w.derotate,
    `Best: under 2\u00b0${PER}s, with the nose wheel down at ${knots(nIdeal)}.${nk === null || nCost < 0.75 ? '' : ` Yours was down at ${knots(nk)}.`}${creditNote(half)}`);

  // 6. The flight path
  if (w.approach > 0) scoreApproach(a, mis, w.approach, add);
  // Holding the speed is worth points where it is the exercise, and only to whoever did the holding.
  const hand = a.ogsHand === null ? 1 : smoothstep(S.holdHand[0], S.holdHand[1], a.ogsHand);
  if (w.hold > 0) {
    const given = S.holdGiven * num(mis.start?.dEas, 0), e = a.holdKt === null ? null : Math.sqrt(Math.max(0, a.holdKt ** 2 - given ** 2));
    add('hold', 'Speed in the dive', e === null ? NONE : `${knots(e)} off`, e === null ? 0 : fall(Math.max(0, e - S.holdKt[0]), S.holdKt[1], 1.3) * hand, w.hold,
      `Best: within ${knots(S.holdKt[0])} of ${knots(300)} on average.${hand > 0.95 ? '' : hand < 0.01 ? ' The computer moved the speedbrake, so it earns no points.' : ` Only ${Math.round(hand * 100)}% counts, because the computer moved the speedbrake for part of it.`}`);
  }

  // 7. Rollout and stop
  const landed = a.outcome === 'landed';
  const zone = a.spareFt === null || !landed || a.wrongWay ? 0 : smoothstep(-a.runway.overrun * M2FT, S.stopSpareFt, a.spareFt);
  // Below 140 kt the pedals may go to the floor: that is what they are for.
  const cooked = a.tyreWhy?.brakes || 0, braked = S.brakeBest * fall(a.brakeFastS, S.brakeFastS, 1.5) * S.brakeTyre ** cooked;
  add('stop', 'Runway left', a.spareFt === null ? NONE : !landed ? 'None' : a.spareFt < 0 ? `${feet(-a.spareFt)} past the end` : feet(a.spareFt), landed ? (1 - S.brakeShare) * zone + S.brakeShare * zone * braked : 0, w.stop,
    `Best: at least ${feet(S.stopSpareFt)}, without hard braking above ${knots(140)}.`);

  // Penalties
  const P = S.penalty;
  fine('bounce', a.bounces > 1 ? 'Bounces' : 'Bounce', String(a.bounces), Math.min(P.bounceMax, a.bounces * P.bounce), `Each bounce costs ${P.bounce} points.`);
  fine('tyre', a.tyres > 1 ? 'Blown tires' : 'Blown tire', String(a.tyres), Math.min(P.tyreMax, a.tyres * P.tyre), `Each blown tire costs ${P.tyre} points. ${tireCause(a)}`);
  if (a.tyresOurs) items.push({ id: 'tyre', label: 'Tire failure', value: String(a.tyresOurs), points: 0, max: 0, note: 'This failure belongs to the mission and costs no points.', kind: 'penalty' });
  if (a.scraped) fine('tail', 'Tail touched the runway', a.tailPitchDeg === null ? '' : `${a.tailPitchDeg.toFixed(1)}\u00b0`, Math.max(1, P.tail * (1 - Math.exp(-a.tailM / P.tailM))), 'The nose was too high while the wheels were on the runway.');
  if (a.gearFt !== null) fine('gear', 'Landing gear late', feet(a.gearFt), P.gearLate * (1 - smoothstep(S.gearLateFt[0], S.gearLateFt[1], a.gearFt)), `Best: ${feet(300)} above the ground.`);
  if (a.gearFt !== null && !hasFailure(mis, 'SB_STUCK')) fine('gear', 'Landing gear early', feet(a.gearFt), P.gearEarly * smoothstep(S.gearEarlyFt[0], S.gearEarlyFt[1], a.gearFt), `Best: ${feet(300)} above the ground.`);
  if (a.wrongWay) fine('wrongway', 'Wrong direction', a.landedOn ? `Runway ${a.landedOn}` : '', P.wrongWay, `The mission ends on runway ${mis.runway}.`);
  if (a.outcome === 'excursion') fine('excursion', 'Stopped off the runway', a.offPavementM === null ? '' : feet(a.offPavementM * M2FT), P.excursion * (a.offPavementM === null ? 1 : 1 - Math.exp(-Math.max(0, a.offPavementM) / P.excursionM)), 'Best: stop on the runway.');
  else if (a.off) fine('off', 'Left the runway', feet(a.off.ft), Math.min(P.offMax, P.off + (P.offMax - P.off) * (1 - Math.exp(-a.off.ft * FT2M / P.offM))) * (a.runway.surface === 'lakebed' ? P.offLakebed : 1), 'Best: keep the wheels on the runway.');

  // Totals: penalties cannot push below zero, and the list must still add up.
  let base = 0; for (const it of items) base += it.points;
  if (base < 0) { for (let i = items.length - 1; i >= 0 && base < 0; i--) if (items[i].points < 0) { const give = Math.min(-items[i].points, -base); items[i].points += give; base += give; } }
  let total = Math.round(assistTotal(base, assist)); const diff = total - base;
  if (diff > 0) items.push({ id: 'assist', label: 'Manual speedbrake', value: '', points: diff, max: 0, note: 'You moved the speedbrake yourself.', kind: 'bonus' });
  else if (diff < 0) items.push({ id: 'assist', label: 'Beginner assist', value: '', points: diff, max: 0, note: 'The computer helped you steer.', kind: 'penalty' });
  if (a.touched && total < S.stoppedMin) { items.push({ id: 'whole', label: 'Safe stop', value: '', points: S.stoppedMin - total, max: 0, note: `A shuttle that stops in one piece gets at least ${S.stoppedMin} points.`, kind: 'bonus' }); total = S.stoppedMin; }

  let medal = medalFor(total, mis), cap = '';
  if (!landed || !a.onRunway || a.wrongWay) medal = null;
  else { const [most, code] = medalCap(a, mis, assist, w.hold > 0 && hand < S.holdCap); if (MEDALS.indexOf(medal) > MEDALS.indexOf(most)) { medal = most; cap = code; } }
  return { total, items, medal, cap };
}

/** [the best medal this landing can have, what for]. The strictest reason speaks; the words for it are in coach.js. */
function medalCap(a, mis, assist, idle) {
  const B = SCORING.cap.bronze, V = SCORING.cap.silver;
  if (a.off) return ['bronze', 'off'];
  if (a.handsOff) return ['bronze', 'hands'];
  if (idle) return ['bronze', 'idle'];
  if (a.worstSinkFtS > B.sinkFtS) return ['bronze', 'hard'];
  if (a.tyres >= B.tyres) return ['bronze', 'tyre'];
  if (a.bounces >= B.bounces) return ['bronze', 'bounce'];
  if (Math.abs(a.lateralFt) > B.sideFt) return ['bronze', 'side'];
  const cut = hasTurn(mis) && !(a.hacM > 0 && a.hacM <= SCORING.hacCut);
  if (cut && num(mis.hacShare, 0) > SCORING.hacShare) return ['bronze', 'turn'];
  if (a.worstSinkFtS > V.sinkFtS) return ['silver', 'hard'];
  if (cut) return ['silver', 'turn'];
  if (num(mis.centreTouchShare, 1) < SCORING.centreTouchShare && strayed(a)) return ['silver', 'strayed'];   // where the rollout is the exercise, on every level
  if (a.scraped) return ['silver', 'tail'];
  if (a.bounces >= V.bounces) return ['silver', 'bounce'];
  return assist === 'cadet' ? ['silver', 'assist'] : ['gold', ''];
}
/** Stopped well off the center line, and farther off than the touchdown was: that is steering, not line-up. */
export const strayed = (a) => Math.abs(a.stopLateralFt ?? 0) > SCORING.stopSideFt && Math.abs(a.stopLateralFt) > Math.abs(a.lateralFt ?? 0);
function tireCause(a) {
  const w = a.tyreWhy, sink = w?.sink > 0, brakes = w?.brakes > 0, hot = `braking hard above ${knots(140)}`;
  return sink === brakes ? `A hard touchdown and ${hot} can cause it.` : `The cause was ${sink ? 'the hard touchdown' : hot}.`;
}

/** Is there a turn to fly at all? */
const hasTurn = (mis) => mis.start?.preset === 'hac' || mis.start?.preset === 'taem';
function scoreApproach(a, mis, max, add) {
  const S = SCORING, hasHac = hasTurn(mis);
  // An rms of exactly zero means "never flown": nobody tracks perfectly, but plenty of people skip the turn.
  const wide = S.ogsSide * a.ogsXM, off = Math.hypot(a.ogsM || 0, wide), beside = wide > a.ogsM;
  const o = a.ogsM ? fall(off, S.ogsM, S.ogsPow) : 0, h = a.hacM ? fall(a.hacM, S.hacM, S.hacPow) : 0;
  const hShare = hasHac ? num(mis.hacShare, S.hacShare) : 0;
  const own = num(mis.start?.eas), startKt = (own === null ? 300 : own > 180 ? own : own * MS2KT) + num(mis.start?.dEas, 0);
  const lim = Math.max(S.fastApproachKt[0], startKt + 6);
  const calm = hasFailure(mis, 'SB_STUCK') ? 1 : 1 - 0.5 * smoothstep(lim, lim + S.fastApproachKt[1] - S.fastApproachKt[0], a.peakKt);   // a speedbrake that does not answer is nobody's bad work
  const turn = !hasHac ? '' : a.hacM ? ` In the turn it was ${feet(a.hacM * M2FT)}, best: under ${feet(GOOD_TURN * M2FT)}.` : ' The turn was not flown.';
  add('approach', 'Distance from the flight path', a.ogsM ? feet((beside ? a.ogsXM : a.ogsM) * M2FT) : 'Not flown', ((1 - hShare) * o + hShare * h) * calm, max,
    `Best: under ${feet(GOOD_PATH * M2FT)} on average.${turn}${calm < 0.97 ? ` A top speed of ${knots(a.peakKt)} cost points.` : ''}`);
}

/** 0..150 for how far you got: up to 95 for closing on the runway, 100+ once wheels touched. */
function scoreCrash(a, mis) {
  const S = SCORING, c = a.crash;
  let pts = 0, value = '';
  if (a.touched && a.onRunway) {
    const good = a.worstSinkFtS === null ? 0 : fall(a.worstSinkFtS, 14, 2);
    pts = 100 + (S.crashMax - 100) * good; value = 'On the runway';
  } else if (c && c.x !== null && c.z !== null) {
    const togo = Math.hypot(c.x, c.z + targetTouchdownFt(mis) * FT2M), start = a.beganM || RANGE_TO_GO_M[a.assumedStart] || RANGE_TO_GO_M.final;
    const p = clamp(1 - togo / start, 0, 1);
    pts = S.crashAirMax * p * p; value = feet(togo * M2FT);
  }
  const points = Math.round(clamp(num(pts, 0), 0, S.crashMax));
  return { total: points, items: [{ id: 'progress', label: 'Distance to the runway', value, points, max: S.crashMax, note: 'The closer to the runway, the more points.', kind: 'score' }], medal: null, cap: '' };
}
