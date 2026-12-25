// What there is to fly. Plain data plus the few helpers that build and check it.
//
// Units: start.altM, dAltM, dX meters; start.dEas KNOTS off the preset speed (as sim.js reads it); wind.kt knots, wind.fromDeg TRUE bearing the wind blows from (written
// here as headwind/crosswind through windFor); timeOfDay local SOLAR hours; turbulence 0..1 (0.15 light, 0.4 moderate, 0.7 rough).
// The missions with the number of a real flight use its recorded touchdown time, weight, wind and runway (docs/research/missions.md); year picks the lamps the field had then.
//
// title and note are all the words there are: note is one literal sentence with what is different here, and it has to be true from every start the mission has.
//
// To fly one:  const seed = runSeed(mission, attempt), m = prepareMission(mission, seed);  new Sim(m, { seed, assist });
// prepareMission settles anything random. Score and book the run with the prepared copy.
// flownFrom(m, 'final' | 'turn' | 'long') is the same mission begun nearer or farther out, fullMission(p) the way back.
//
// unlock.credit: stars won, in the daily missions as well, plus one for every two honest tries (progress.unlockCredit). Spaced so that somebody who earns a star or two per mission
// opens something every other flight and the last one after about twenty, and somebody who never earns any still gets there by turning up.
import { SITES } from '../world/sites.js';
import { FAILURES } from '../sim/failures.js';
import { LB2KG, NM2M } from '../shared/units.js';
import { clamp } from '../shared/math.js';
import { makeRng, hashSeed } from '../shared/rng.js';
import { windFor, solarHours, dayOfYear, crosswindKt, headwindKt, isNight } from './conditions.js';
export { FAILURES };

/** The places in the order in which the pages show them. Inside a place the missions keep the order of MISSIONS. */
export const SITES_IN_ORDER = Object.freeze([Object.freeze(['edw', 'Edwards']), Object.freeze(['ksc', 'Kennedy']), Object.freeze(['wsh', 'White Sands'])]);

const lb = (v) => Math.round(v * LB2KG);
/** Sky of a real landing: recorded UTC touchdown time -> local solar time and day of year. */
const flown = (site, y, m, d, utc) => { const doy = dayOfYear(y, m, d); return { timeOfDay: solarHours(utc, SITES[site].lon, doy), dayOfYear: doy, year: y }; };

/** Miles from which 83,000 ft is exactly the height it takes to arrive: on energy. The shallow path of a heavy shuttle wants more of them. */
const ON_ENERGY = (heavy) => (heavy ? 67 : 59);
/**
 * A full approach: always Mach 2.5 at 83,000 ft, as STARTS says. What differs is how much road that has to pay for. spare = nautical miles of glide in hand:
 * 8 is so high that the map asks for an S-turn (if the turn ahead is short), -7 brings the LOW ENERGY light on for a moment, 0 is on energy. Between -9 and 8 everything is landable.
 * The two lines are the reference height of guidance.js at that range (tests/content-far.test.mjs flies them); the knots make up for thinner air over a high site.
 */
export function outThere(site, spare = 0, ogsDeg = 20) {
  const heavy = ogsDeg < 19, n = ON_ENERGY(heavy) - spare - 60;
  return { rangeM: Math.round((60 + n) * NM2M), dAltM: Math.round(heavy ? 1820 - 258 * n + 1.12 * n * n : -375 - 268 * n + 1.6 * n * n), dEas: { ksc: 2, edw: -5, wsh: -10 }[site] || 0 };
}

const DEFAULTS = {
  orbiter: 'Atlantis', massKg: 93000, chute: true, ogsDeg: 20, turbulence: 0.1, timeOfDay: 11, dayOfYear: 110,
  clouds: { cover: 0, baseM: 1500, topM: 2400 }, visibilityM: 45000, failures: [], note: '',
  medals: { bronze: 500, silver: 700, gold: 850 }, unlock: { credit: 0 }, minutes: 2,
};

const RAW = [
  // ------------------------------------------------------------------------------------------------------------------ Practice
  {
    id: 'drill-flare', group: 'training', title: 'Practice the touchdown', note: 'You fly only the last 40 seconds before the touchdown.', minutes: 1,
    orbiter: 'Discovery', site: 'edw', runway: '22', chute: true, start: { preset: 'flare' },
    wind: windFor('edw', '22', 3, 0), turbulence: 0, timeOfDay: 14.6, dayOfYear: 118, clouds: { cover: 0.08, baseM: 3200, topM: 3700 }, visibilityM: 70000,
    weights: { sink: 350 }, medals: { bronze: 330, silver: 580, gold: 820 },
  },
  {
    id: 'drill-speed', group: 'training', title: 'Practice speed control', note: 'You start too fast and slow down to 300 kt with the speedbrake.', minutes: 2,
    orbiter: 'Atlantis', site: 'wsh', runway: '23', chute: true, start: { preset: 'final', dEas: 38 },
    wind: windFor('wsh', '23', 5, 0), turbulence: 0.04, timeOfDay: 12.4, dayOfYear: 160, clouds: { cover: 0.14, baseM: 3800, topM: 5200 }, visibilityM: 70000,
    weights: { approach: 150, hold: 190, speed: 180 }, medals: { bronze: 450, silver: 650, gold: 820 },
  },
  {
    id: 'drill-hac', group: 'training', title: 'Practice the turn', note: 'You start at 24,000 ft, just before the turn to the runway.', minutes: 3,
    orbiter: 'Endeavour', site: 'ksc', runway: '33', chute: true, start: { preset: 'hac', hacTurnDeg: 110 },
    wind: windFor('ksc', '33', 4, 2), turbulence: 0.06, timeOfDay: 16.3, dayOfYear: 283, clouds: { cover: 0.28, baseM: 1500, topM: 2600 }, visibilityM: 45000,
    weights: { approach: 340 }, hacShare: 0.65, medals: { bronze: 450, silver: 650, gold: 820 },
  },
  // -------------------------------------------------------------------------------------------------------- Landings that happened
  {
    id: 'sts-26', group: 'flightlog', title: 'Dry lake landing', note: 'The runway is a dry lake bed seven miles long.', minutes: 2,
    orbiter: 'Discovery', site: 'edw', runway: '17', massKg: lb(194184), chute: false, start: { preset: 'final' },
    wind: windFor('edw', '17', 5, -1), turbulence: 0.06, ...flown('edw', 1988, 10, 3, 16.62), clouds: { cover: 0, baseM: 6000, topM: 6500 }, visibilityM: 80000,
    medals: { bronze: 380, silver: 650, gold: 830 },   // the first whole approach: whoever brings the shuttle back has something to show for it
    far: { long: { ...outThere('edw'), hacSide: 'L', hacTurnDeg: 240 }, turn: { hacSide: 'L', hacTurnDeg: 250 } },
  },
  {
    id: 'sts-41b', group: 'flightlog', title: 'First landing at Kennedy', note: 'The sun is rising, and there is a light wind from behind.', minutes: 2,
    orbiter: 'Challenger', site: 'ksc', runway: '15', massKg: lb(201239), chute: false, start: { preset: 'final', dAltM: 45, dX: -60 },
    wind: windFor('ksc', '15', -3, -2), turbulence: 0.05, ...flown('ksc', 1984, 2, 11, 12.265), clouds: { cover: 0.16, baseM: 1900, topM: 2500, cirrus: 0.6 }, visibilityM: 26000,
    far: { long: { ...outThere('ksc', 3), hacSide: 'L', hacTurnDeg: 300, dX: -4200 }, turn: { hacSide: 'L', hacTurnDeg: 300, dAltM: 150 } },
  },
  {
    id: 'sts-49', group: 'flightlog', title: 'First drag chute', note: 'A drag chute slows the shuttle after the touchdown.', minutes: 2, unlock: { credit: 2 },
    orbiter: 'Endeavour', site: 'edw', runway: '22', massKg: lb(201235), chute: true, start: { preset: 'prefinal' },
    wind: windFor('edw', '22', 4, 0), turbulence: 0.16, ...flown('edw', 1992, 5, 16, 20.961), clouds: { cover: 0.2, baseM: 3400, topM: 4900 }, visibilityM: 60000,
    far: { long: { ...outThere('edw', 8), hacSide: 'R', hacTurnDeg: 150 }, turn: { hacSide: 'R', hacTurnDeg: 240, dAltM: 300 } },
  },
  {
    id: 'sts-8', group: 'flightlog', title: 'First night landing', note: 'It is night, and the shuttle has no landing lights.', minutes: 2, unlock: { credit: 4 },
    orbiter: 'Challenger', site: 'edw', runway: '22', massKg: lb(203945), chute: false, start: { preset: 'final', dAltM: -45, dX: 60 },
    wind: windFor('edw', '22', 5, -2), turbulence: 0.04, ...flown('edw', 1983, 9, 5, 7.679), clouds: { cover: 0, baseM: 5000, topM: 5500 }, visibilityM: 60000,
    medals: { bronze: 480, silver: 680, gold: 840 },
    far: { long: { ...outThere('edw', -5), hacSide: 'R', hacTurnDeg: 185 }, turn: { hacSide: 'R', hacTurnDeg: 270, dAltM: -300 } },
  },
  {
    id: 'sts-1', group: 'flightlog', title: 'First shuttle landing', note: 'The turn is long, and the runway is on a dry lake.', minutes: 4, unlock: { credit: 7 },
    orbiter: 'Columbia', site: 'edw', runway: '23', massKg: lb(195473), chute: false, start: { preset: 'hac', hacTurnDeg: 230, hacSide: 'L' },
    wind: windFor('edw', '23', 1, 1), turbulence: 0.08, ...flown('edw', 1981, 4, 14, 18.349), clouds: { cover: 0.05, baseM: 7000, topM: 7600 }, visibilityM: 80000,
    medals: { bronze: 480, silver: 680, gold: 840 },
    far: { long: { ...outThere('edw', 6), hacSide: 'L', hacTurnDeg: 230 } },
  },
  {
    id: 'sts-51d', group: 'flightlog', title: 'Crosswind landing', note: 'The wind blows across the runway from the right at 10 kt.', minutes: 2, unlock: { credit: 11 },
    orbiter: 'Discovery', site: 'ksc', runway: '33', massKg: lb(198014), chute: false, start: { preset: 'final', dAltM: -45, dX: -60 },
    wind: windFor('ksc', '33', -3, 10, { gust: 4 }), turbulence: 0.18, ...flown('ksc', 1985, 4, 19, 13.908), clouds: { cover: 0.36, baseM: 1300, topM: 2300 }, visibilityM: 24000,
    weights: { centre: 200 }, centreTouchShare: 0.3, medals: { bronze: 500, silver: 690, gold: 830 },   // the rollout is the exercise: who does not steer it stops 150 ft from the paint
    far: { long: { ...outThere('ksc', 1), hacSide: 'R', hacTurnDeg: 240, dX: 11000 }, turn: { hacSide: 'R', hacTurnDeg: 260, dX: 500 } },
  },
  {
    id: 'sts-3', group: 'flightlog', title: 'White Sands landing', note: 'There is dust in the air and a strong headwind.', minutes: 4, unlock: { credit: 15 },
    orbiter: 'Columbia', site: 'wsh', runway: '17', massKg: lb(207073), chute: false, start: { preset: 'hac', hacTurnDeg: 180 },
    wind: windFor('wsh', '17', 13, -2, { gust: 6 }), turbulence: 0.28, ...flown('wsh', 1982, 3, 30, 16.079), clouds: { cover: 0.1, baseM: 4200, topM: 4800 }, visibilityM: 17000,
    medals: { bronze: 470, silver: 670, gold: 830 },
    far: { long: { ...outThere('wsh', -6), hacSide: 'R', hacTurnDeg: 180 } },
  },
  {
    id: 'sts-90', group: 'flightlog', title: 'Heavy landing', note: 'The shuttle is 28,000 lb heavier than usual and touches down 10 kt faster.', minutes: 2, unlock: { credit: 20 },
    orbiter: 'Columbia', site: 'ksc', runway: '33', massKg: lb(232979), chute: true, ogsDeg: 18, start: { preset: 'prefinal' },
    wind: windFor('ksc', '33', -1, -4, { gust: 2 }), turbulence: 0.3, ...flown('ksc', 1998, 5, 3, 16.15), clouds: { cover: 0.42, baseM: 1150, topM: 2500 }, visibilityM: 32000,
    medals: { bronze: 470, silver: 670, gold: 830 },
    far: { long: { ...outThere('ksc', -3, 18), hacSide: 'R', hacTurnDeg: 300, dX: -5500 }, turn: { hacSide: 'R', hacTurnDeg: 300, dX: -300 } },
  },
  {
    id: 'sts-135', group: 'flightlog', title: 'Last shuttle landing', note: 'It is just before sunrise, and the shuttle is heavy.', minutes: 8, unlock: { credit: 26 },
    orbiter: 'Atlantis', site: 'ksc', runway: '15', massKg: lb(226270), chute: true, ogsDeg: 18, startNote: 'Starts 67 miles out at 87,000 ft.',
    start: { preset: 'taem', rangeM: 67.3 * 1852, dX: 4600, dAltM: 1200, hacSide: 'L' }, // the shallow path of a heavy shuttle needs the extra miles to have its reference near 83,000 ft; 2.5 nm right of it and 4,000 ft high (Mach 2.7 at 87,000 ft), so that the first minutes ask for something. In from the south-west and round to the left, as it really came: that way the dawn is ahead
    wind: windFor('ksc', '15', -1, 0), turbulence: 0.05, ...flown('ksc', 2011, 7, 21, 9.949), clouds: { cover: 0.12, baseM: 1600, topM: 2200, cirrus: 0.7 }, visibilityM: 40000,
    medals: { bronze: 450, silver: 650, gold: 820 },
  },
  // ----------------------------------------------------------------------------------------------------- Something is wrong from the start
  {
    id: 'special-boards', group: 'specials', title: 'Jammed speedbrake', note: 'The speedbrake gets stuck partly open at 7,500 ft.', minutes: 2, unlock: { credit: 9 },
    orbiter: 'Atlantis', site: 'wsh', runway: '17', chute: true, start: { preset: 'prefinal' },
    wind: windFor('wsh', '17', 6, 2), turbulence: 0.08, timeOfDay: 17.3, dayOfYear: 292, clouds: { cover: 0.2, baseM: 4600, topM: 5200, cirrus: 0.9 }, visibilityM: 45000,
    failures: [{ code: 'SB_STUCK', altM: 2300, value: 0.12 }], medals: { bronze: 420, silver: 620, gold: 790 },
    far: { long: { ...outThere('wsh', 6), hacSide: 'R', hacTurnDeg: 170 }, turn: { hacSide: 'R', hacTurnDeg: 230, dAltM: 450 } },
  },
  {
    id: 'special-eyes', group: 'specials', title: 'Landing without a display', note: 'It is night, and the display goes dark at 5,000 ft.', minutes: 2, unlock: { credit: 13 },
    orbiter: 'Endeavour', site: 'ksc', runway: '15', massKg: lb(201084), chute: true, start: { preset: 'final', dAltM: 45, dX: 60 },
    wind: windFor('ksc', '15', 7, 1, { gust: 2 }), turbulence: 0.06, ...flown('ksc', 2010, 2, 22, 3.341), clouds: { cover: 0.15, baseM: 1700, topM: 2200 }, visibilityM: 40000,
    failures: [{ code: 'HUD_FAIL', altM: 1500 }], medals: { bronze: 420, silver: 620, gold: 790 },
    far: { long: { ...outThere('ksc', 0), hacSide: 'L', hacTurnDeg: 325, dX: 9000 }, turn: { hacSide: 'L', hacTurnDeg: 325 } },
  },
  {
    id: 'special-short', group: 'specials', title: 'Short landing', note: 'You start too low and have a headwind.', minutes: 2, unlock: { credit: 17 },
    orbiter: 'Atlantis', site: 'edw', runway: '33', massKg: lb(190098), chute: false, start: { preset: 'final', dAltM: -600, dEas: -20 },
    wind: windFor('edw', '33', 12, 5, { gust: 3, shear: 1.4 }), turbulence: 0.24, ...flown('edw', 1991, 4, 11, 13.925), clouds: { cover: 0.06, baseM: 5200, topM: 5700, cirrus: 0.6 }, visibilityM: 55000,
    failures: [{ code: 'GUST_FRONT', altM: 480, value: 10, side: 1 }], medals: { bronze: 470, silver: 670, gold: 840 },
    far: { long: { ...outThere('edw', -8), hacSide: 'R', hacTurnDeg: 270 }, turn: { hacSide: 'R', hacTurnDeg: 270, dAltM: -900 } },
  },
  {
    id: 'special-roulette', group: 'specials', title: 'Random failures', note: 'One or two things fail, different ones on every flight.', minutes: 2, unlock: { credit: 22 },
    orbiter: 'Discovery', site: 'ksc', runway: '33', chute: true, start: { preset: 'prefinal' },
    wind: windFor('ksc', '33', 6, 5, { gust: 3 }), turbulence: 0.2, timeOfDay: 9.6, dayOfYear: 335, clouds: { cover: 0.88, baseM: 1750, topM: 2500 }, visibilityM: 16000,
    roulette: { min: 1, max: 2 }, failures: ['GEAR_LATE'], medals: { bronze: 450, silver: 640, gold: 800 },
    far: { long: { ...outThere('ksc', 5), hacSide: 'R', hacTurnDeg: 320, dX: -8000 }, turn: { hacSide: 'R', hacTurnDeg: 330, dAltM: 200 } },
  },
];

const frozen = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const k in o) frozen(o[k]); } return o; };
/** The whole mission behind a practice run. Not enumerable: spreading or saving a practice run does not drag it along, but preparing one for flight keeps it. */
const remember = (p, full) => (full ? Object.defineProperty(p, 'full', { value: full }) : p);
const complete = (m) => remember({ ...DEFAULTS, ...m, clouds: { ...DEFAULTS.clouds, ...m.clouds }, wind: { kt: 0, fromDeg: 0, shear: 1, gust: 0, ...m.wind } }, m.full);

export const MISSIONS = frozen(RAW.map(complete));
const BY_ID = new Map(MISSIONS.map((m) => [m.id, m]));
export const missionById = (id) => BY_ID.get(id) || null;

// --- Before flight ---------------------------------------------------------------------------------------------------------------
const ROULETTE_POOL = Object.freeze(['SB_STUCK', 'NO_CHUTE', 'HYD_SLOW', 'HUD_FAIL', 'TIRE_SOFT', 'ASYM_BRAKE', 'GUST_FRONT', 'NAV_BIAS', 'GEAR_LATE']);
/** Each of these is landable alone; together they ask for luck. */
const BAD_PAIRS = [['HUD_FAIL', 'NAV_BIAS'], ['HYD_SLOW', 'GUST_FRONT'], ['TIRE_SOFT', 'ASYM_BRAKE'], ['SB_STUCK', 'NO_CHUTE'], ['HUD_FAIL', 'HYD_SLOW']];
export const pairIsFair = (a, b) => a !== b && !BAD_PAIRS.some((p) => p.includes(a) && p.includes(b));

/** The failures that make sense for this mission (no chute to lose, no time for it to matter...). */
function failuresFor(mission) {
  return ROULETTE_POOL.filter((c) => (c !== 'NO_CHUTE' || mission.chute) && !(mission.start?.preset === 'flare' && ['SB_STUCK', 'NAV_BIAS', 'HUD_FAIL'].includes(c)) && !(c === 'HUD_FAIL' && isNight(mission) && mission.clouds.cover > 0.6)
    && !(c === 'GUST_FRONT' && Math.abs(crosswindKt(mission)) > 8));
}
export function spinFailures(mission, seed, min = 1, max = 2) {
  const rng = makeRng((seed ^ 0x5157a11) >>> 0), pool = failuresFor(mission), out = [];
  const want = Math.min(max, min + (rng() < 0.35 ? 1 : 0));
  for (let guard = 0; out.length < want && guard < 60; guard++) { const c = rng.pick(pool); if (out.every((o) => pairIsFair(o, c))) out.push(c); }
  return out;
}

/** A flyable copy with everything random settled by the seed. Same mission and seed, same result. Safe on any input. */
export function prepareMission(mission, seed = 1) {
  const m = complete(mission || MISSIONS[0]);
  if (m.roulette) m.failures = spinFailures(m, seed, m.roulette.min, m.roulette.max);
  return m;
}

/**
 * The seed to fly with. The air is the same on every attempt at a mission, so practice pays and the ghost flew the same gusts as you.
 * Random failures are drawn again each time: pass a counter that changes per attempt. The daily mission carries its own seed.
 */
export function runSeed(mission, attempt = 0) {
  if (Number.isFinite(mission?.seed)) return mission.seed >>> 0;
  return hashSeed(`${mission?.practiceOf || mission?.id || 'free'}${mission?.roulette ? `#${attempt}` : ''}`);
}

/** Problems that would make a mission unflyable or unfair; [] when fine. Used by tests and by the daily mission to throw back a bad draw. */
export function missionProblems(m) {
  const bad = [], say = (ok, text) => { if (!ok) bad.push(text); };
  const n = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  if (!m || typeof m !== 'object') return ['not a mission'];
  const site = SITES[m.site], rw = site?.runways?.[m.runway];
  say(typeof m.id === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(m.id), 'id'); say(!!rw, `runway ${m.site}/${m.runway}`);
  say(['flare', 'final', 'prefinal', 'hac', 'taem'].includes(m.start?.preset), 'start preset');
  for (const k in m.start || {}) if (k !== 'preset' && k !== 'hacSide') say(typeof m.start[k] === 'number' && Number.isFinite(m.start[k]), `start.${k}`);
  say(n(m.massKg, 82000, 108500), 'mass'); say(n(m.ogsDeg, 17, 21), 'flight path'); say(typeof m.chute === 'boolean', 'chute');
  say(n(m.timeOfDay, 0, 24), 'time'); say(n(m.dayOfYear, 1, 366), 'day'); say(n(m.visibilityM, 5000, 200000), 'visibility'); say(n(m.turbulence, 0, 1), 'turbulence');
  say(n(m.wind?.kt, 0, 30) && n(m.wind?.fromDeg, 0, 360) && n(m.wind?.gust, 0, 12) && n(m.wind?.shear, 0, 3), 'wind');
  say(n(m.clouds?.cover, 0, 1) && n(m.clouds?.baseM, 300, 12000) && m.clouds.topM > m.clouds.baseM, 'clouds');
  if (rw) {
    const x = Math.abs(crosswindKt(m)) + (m.wind?.gust || 0) * 0.5, h = headwindKt(m);
    say(x <= (isNight(m) ? 12.5 : 16), `crosswind ${x.toFixed(1)}`); say(h >= -10, `tailwind ${(-h).toFixed(1)}`); say(h <= 25, `headwind ${h.toFixed(1)}`);
  }
  const codes = (m.failures || []).map((f) => (typeof f === 'string' ? f : f?.code));
  for (const c of codes) { say(!!FAILURES[c], `failure ${c}`); say(c !== 'NO_CHUTE' || m.chute, 'no chute to lose'); }
  for (let i = 0; i < codes.length; i++) for (let j = 0; j < i; j++) say(pairIsFair(codes[i], codes[j]), `pair ${codes[j]}+${codes[i]}`);
  const g = m.medals || {}; say(g.bronze > 150 && g.bronze < g.silver && g.silver < g.gold && g.gold <= 900, 'medals');
  return bad;
}

// --- How far out ---------------------------------------------------------------------------------------------------------------------
/**
 * Three places to begin, nearest first. Every mission outside the drills and free flight can be flown from each of them (startsFor), and has one that is its own.
 *   farther out than its own    the same mission in every way: same id, air, weight, trouble, medals, records. Only start and minutes change, and `from` says which
 *   nearer than its own         practice: id 'practice', group 'free', practiceOf. No stars
 */
export const STARTS = Object.freeze([
  Object.freeze({ id: 'final', preset: 'final', label: 'Final approach', note: 'Starts 6 miles out, after the turn.', minutes: 2 }),
  Object.freeze({ id: 'turn', preset: 'hac', label: 'From the turn', note: 'Starts 20 miles out, where the turn begins.', minutes: 4 }),
  Object.freeze({ id: 'long', preset: 'taem', label: 'Full approach', note: 'Starts 60 miles out at 83,000 ft.', minutes: 7 }),
]);
const START_AT = { final: 0, prefinal: 0, hac: 1, taem: 2 }, startIndex = (id) => STARTS.findIndex((s) => s.id === id);
/** Where this mission, or this version of one, begins: 'final' | 'turn' | 'long'. null for practicing the touchdown, which begins below all of them. */
export const startOf = (m) => STARTS[START_AT[m?.start?.preset]]?.id || null;
/** Has it a choice at all? Drills teach one thing, and free flight has a page of its own. */
const hasStarts = (m) => !!m && m.group !== 'training' && m.group !== 'free' && startOf(m) !== null;

/** The nearer version: same runway, air, weight and trouble, less of the way. Booked like free flight. */
function nearer(m, to) {
  const s = STARTS[to];
  return remember(complete({ ...m, id: 'practice', group: 'free', practiceOf: m.id, start: { preset: s.preset, ...(to && m.start.hacSide ? { hacSide: m.start.hacSide } : {}) }, minutes: s.minutes, unlock: { credit: 0 } }), m);
}
/**
 * The farther version. mission.far = {turn: {...}, long: {...}}: the options of that start (hacSide, hacTurnDeg, rangeM, dX, dAltM, dEas; outThere() makes a set),
 * and a note where the mission's own would not be true from there.
 */
function farther(m, to) {
  const s = STARTS[to], { note = m.note, ...own } = m.far?.[s.id] || {};
  return remember(complete({ ...m, from: s.id, start: { preset: s.preset, ...own }, minutes: s.minutes, note }), m);
}
/** This mission begun at 'final' | 'turn' | 'long'. m may be any version of it. The very mission itself when that is its own start, or when there is no choice. */
export function flownFrom(m, id) {
  const whole = fullMission(m), to = startIndex(id); if (!hasStarts(whole) || to < 0) return whole; const own = START_AT[whole.start.preset];
  return to === own ? whole : to < own ? nearer(whole, to) : farther(whole, to);
}
/** Every way to begin it, nearest first: [{...STARTS entry, own, counts}]. counts = a landing from there can earn stars. [] when there is no choice. */
export function startsFor(m) {
  const whole = fullMission(m); if (!hasStarts(whole)) return []; const own = START_AT[whole.start.preset];
  return STARTS.map((s, i) => ({ ...s, note: (i === own && whole.startNote) || s.note, minutes: i === own ? whole.minutes : s.minutes, own: i === own, counts: i >= own }));
}
/** settings.from is a wish: "at least this far out". 'own' or anything nearer than a mission's own start leaves the mission as it is, so a wish never turns a flight for stars into practice. */
export function asWished(m, from) {
  const whole = fullMission(m); if (!hasStarts(whole)) return m; return startIndex(from) > START_AT[whole.start.preset] ? flownFrom(whole, from) : whole;
}
/** The key of everything that belongs to one mission from one start: ghosts, tries of this sitting. A mission from its own start keeps its bare id. */
export const slotOf = (m) => (m.practiceOf ? `${m.practiceOf}/practice${m.start.preset === 'final' ? '' : `-${startOf(m)}`}` : m.from ? `${m.id}@${m.from}` : m.id);

/** The mission a practice run or a farther start belongs to; anything else is its own. */
export const fullMission = (p) => (p?.practiceOf ? p.full || missionById(p.practiceOf) : p?.from ? p.full || missionById(p.id) || p : p || null);

// --- Free flight -------------------------------------------------------------------------------------------------------------------
const CLOUDS = { clear: [0, 3000, 3500], few: [0.15, 1500, 2300], scattered: [0.36, 1300, 2400], broken: [0.6, 1500, 2300], overcast: [0.9, 1200, 2000] };
const SEASON = { spring: 95, summer: 185, autumn: 275, winter: 5 };
/**
 * The values of a free flight: same shape as SETTINGS_SCHEMA, the everyday ones first. more = behind "Show more". `runway` options depend on the place: runwayOptions(site).
 * cleanFreeFlight() goes through them in this order, so the place has to stand before the runway.
 */
export const FREE_FLIGHT = Object.freeze([
  { key: 'site', label: 'Place', type: 'choice', def: 'ksc', options: SITES_IN_ORDER },
  { key: 'runway', label: 'Runway', type: 'choice', def: '15', options: null },
  { key: 'start', label: 'Start', type: 'choice', def: 'final', options: [['taem', 'Full approach'], ['hac', 'From the turn'], ['final', 'Final approach'], ['flare', 'Just before touchdown']] },
  { key: 'timeOfDay', label: 'Time of day', type: 'range', def: 9.5, min: 0, max: 23.75, step: 0.25, unit: 'h' },
  { key: 'clouds', label: 'Clouds', type: 'choice', def: 'few', options: [['clear', 'None'], ['few', 'Few'], ['scattered', 'Some'], ['broken', 'Many'], ['overcast', 'Overcast']] },
  { key: 'season', label: 'Season', type: 'choice', def: 'spring', options: [['spring', 'Spring'], ['summer', 'Summer'], ['autumn', 'Fall'], ['winter', 'Winter']], more: true },
  { key: 'visibility', label: 'Visibility', type: 'range', def: 45, min: 5, max: 90, step: 5, format: (km) => `${Math.round(km / 1.609)} miles`, more: true },
  { key: 'head', label: 'Headwind', note: 'Below zero the wind comes from behind.', type: 'range', def: 5, min: -12, max: 25, step: 1, unit: 'kt', more: true },
  { key: 'cross', label: 'Crosswind', note: 'Above zero the wind comes from the right, below zero from the left.', type: 'range', def: 0, min: -20, max: 20, step: 1, unit: 'kt', more: true },
  { key: 'gust', label: 'Gusts', type: 'range', def: 0, min: 0, max: 12, step: 1, unit: 'kt', more: true },
  { key: 'turbulence', label: 'Turbulence', type: 'range', def: 0.1, min: 0, max: 1, step: 0.05, more: true },
  { key: 'orbiter', label: 'Shuttle', type: 'choice', def: 'Atlantis', options: ['Columbia', 'Challenger', 'Discovery', 'Atlantis', 'Endeavour'].map((n) => [n, n]), more: true },
  { key: 'weight', label: 'Weight', note: 'Above 220,000 lb the shuttle flies a shallower path and touches down faster.', type: 'range', def: 205, min: 185, max: 238, step: 1, format: (v) => `${v},000 lb`, more: true },
  { key: 'chute', label: 'Drag chute', type: 'bool', def: true, more: true },
  { key: 'failures', label: 'Failures', type: 'multi', def: [], options: [['ROULETTE', 'Random failures'], ...ROULETTE_POOL.map((c) => [c, FAILURES[c].title])], more: true },
]);
/** [[id, label]]: the runways of a place that a mission uses. The others stay on the ground, where they are part of the picture. */
export const runwayOptions = (site) => [...new Set(MISSIONS.filter((m) => m.site === site).map((m) => m.runway))].sort().map((id) => [id, id]);

/** Any object in (a saved setup, UI values, nonsense), a complete and valid set of free flight values out. */
export function cleanFreeFlight(values) {
  const v = values && typeof values === 'object' ? values : {}, out = {};
  for (const f of FREE_FLIGHT) {
    const x = v[f.key];
    if (f.key === 'runway') { const o = runwayOptions(out.site); out.runway = o.some((r) => r[0] === String(x)) ? String(x) : (o.find((r) => r[0] === f.def) || o[0])[0]; }
    else if (f.type === 'choice') out[f.key] = f.options.some((o) => o[0] === x) ? x : f.def;
    else if (f.type === 'bool') out[f.key] = typeof x === 'boolean' ? x : f.def;
    else if (f.type === 'multi') out[f.key] = Array.isArray(x) ? [...new Set(x)].filter((c) => f.options.some((o) => o[0] === c)) : [];
    else out[f.key] = typeof x === 'number' && Number.isFinite(x) ? clamp(x, f.min, f.max) : f.def;
  }
  return out;
}

export function createFreeFlight(values) {
  const v = cleanFreeFlight(values), c = CLOUDS[v.clouds], massKg = clamp(lb(v.weight * 1000), 82000, 108000), heavy = massKg > 99800;
  return complete({
    id: 'free', group: 'free', title: 'Free flight', minutes: STARTS[START_AT[v.start]]?.minutes || 1,
    orbiter: v.orbiter, site: v.site, runway: v.runway, massKg, chute: v.chute, ogsDeg: heavy ? 18 : 20, start: { preset: v.start },
    wind: windFor(v.site, v.runway, v.head, v.cross, { gust: v.gust }), turbulence: v.turbulence, timeOfDay: v.timeOfDay, dayOfYear: SEASON[v.season],
    clouds: { cover: c[0], baseM: c[1], topM: c[2] }, visibilityM: v.visibility * 1000,
    failures: v.failures.filter((f) => f !== 'ROULETTE' && (f !== 'NO_CHUTE' || v.chute)), roulette: v.failures.includes('ROULETTE') ? { min: 1, max: 2 } : undefined, freeFlight: v,
  });
}
