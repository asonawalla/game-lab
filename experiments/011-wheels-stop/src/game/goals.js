// The goals: one table with the rule and the sentence. The easier ones stand first, because the page begins with them.
// flight(ctx)      decided from a single counted flight: {record, mission, assist, card, facts}
// career(d, ctx)   decided from the saved career after the flight is booked: d = progress.data, ctx = {missions}
// skill: true = for flying, so not for a landing that the beginner assist flew the end of (facts.handsOff).
// Saves know the goals by their ids, so an id never changes and never comes back with another meaning.
import { isNight, crosswindKt } from './conditions.js';

const SITES = ['edw', 'ksc', 'wsh'];
const landed = (c) => c.facts.outcome === 'landed' && c.facts.onRunway && !c.facts.wrongWay;
const forReal = (c) => c.mission.group !== 'training' && c.mission.group !== 'free'; // calm air on order is no test of the line-up
const CROSS_KT = 8.5;                                                                 // the sentence says 9: any wind that rounds to that counts
const stars = (d, m) => d.missions[m.id]?.medal || 0;
/** Landed at least once from sixty miles out. */
const cameFar = (d, m) => d.missions[m.id]?.long > 0;
const all = (list, ok) => list.length > 0 && list.every(ok);
const ofGroup = (c, ...groups) => c.missions.filter((m) => groups.includes(m.group));

export const GOALS = Object.freeze([
  { id: 'wheels-stop', text: 'Land on the runway.', flight: landed },
  { id: 'gold', text: 'Earn 3 stars.', skill: true, flight: (c) => c.card.stars === 3 },
  { id: 'butter', text: 'Touch down at under 1 ft/s.', skill: true, flight: (c) => landed(c) && c.facts.worstSinkFtS < 1 },
  { id: 'three-sites', text: 'Land at Edwards, Kennedy and White Sands.', career: (d) => SITES.every((s) => d.stats.sites[s] > 0) },
  { id: 'daily', text: 'Land a daily mission.', career: (d) => d.daily.landed > 0 },
  { id: 'long-way-home', text: 'Land after a full approach.', flight: (c) => landed(c) && c.mission.start?.preset === 'taem' },
  { id: 'school', text: 'Earn a star in every practice mission.', career: (d, c) => all(ofGroup(c, 'training'), (m) => stars(d, m) > 0) },
  { id: 'on-the-mark', text: 'Touch down within 50 ft of the best point.', skill: true, flight: (c) => landed(c) && c.facts.pointErrFt !== null && Math.abs(c.facts.pointErrFt) <= 50 },
  { id: 'night', text: 'Earn a star at night.', skill: true, flight: (c) => c.card.stars > 0 && isNight(c.mission) },
  { id: 'commander', text: 'Earn a star with the assist set to Manual speedbrake.', skill: true, flight: (c) => c.assist === 'commander' && c.card.stars > 0 },
  { id: 'crosswind', text: 'Earn 2 stars in a crosswind of 9 kt or more.', skill: true, flight: (c) => landed(c) && Math.abs(crosswindKt(c.mission)) >= CROSS_KT && c.card.stars >= 2 },
  { id: 'by-the-book', text: 'Touch down at 2 to 3 ft/s, within 5 kt of the best speed and 500 ft of the best point.', skill: true, flight: (c) => landed(c) && c.facts.worstSinkFtS >= 2 && c.facts.worstSinkFtS <= 3 && Math.abs(c.facts.speedErrKt) <= 5 && Math.abs(c.facts.pointErrFt) <= 500 },
  { id: 'paint', text: 'Outside practice and free flight, touch down and stop within 3 ft of the center line.', skill: true, flight: (c) => landed(c) && forReal(c) && Math.abs(c.facts.lateralFt) <= 3 && c.facts.stopLateralFt !== null && Math.abs(c.facts.stopLateralFt) <= 3 },
  { id: 'week', text: 'Fly five daily missions.', career: (d) => d.daily.flown >= 5 },
  { id: 'fifty', text: 'Finish 50 flights.', career: (d) => d.stats.runs >= 50 },
  { id: 'grand-tour', text: 'Land at Edwards, Kennedy and White Sands after a full approach.', career: (d, c) => SITES.every((s) => c.missions.some((m) => m.site === s && cameFar(d, m))) },
  { id: 'logbook', text: 'Earn a star in every mission without a failure.', career: (d, c) => all(ofGroup(c, 'training', 'flightlog'), (m) => stars(d, m) > 0) },
  { id: 'specials', text: 'Earn a star in every mission with a failure.', career: (d, c) => all(ofGroup(c, 'specials'), (m) => stars(d, m) > 0) },
  { id: 'cover-to-cover', text: 'Land after a full approach in every mission that has one.', career: (d, c) => all(ofGroup(c, 'flightlog', 'specials'), (m) => cameFar(d, m)) },
  { id: 'every-star', text: 'Earn 3 stars in every mission.', career: (d, c) => all(c.missions, (m) => stars(d, m) === 3) },
]);

const BY_ID = new Map(GOALS.map((g) => [g.id, g]));
export const goalById = (id) => BY_ID.get(id) || null;

/** The ids that this flight reaches by itself. facts and card may come from a broken record: a rule that cannot be decided is not met. */
export function flightGoals(ctx) {
  const met = (g) => { try { return !!g.flight(ctx); } catch { return false; } };
  return GOALS.filter((g) => g.flight && !(g.skill && ctx.facts.handsOff) && met(g)).map((g) => g.id);
}
/** The ids that the whole career reaches. */
export const careerGoals = (data, ctx) => GOALS.filter((g) => g.career?.(data, ctx)).map((g) => g.id);
