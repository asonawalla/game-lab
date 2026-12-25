// The daily mission: one per calendar date, the same for everyone, no server. dailyMission('2026-12-22') is a pure function.
//
// It runs like a newspaper crossword. Monday is kind, Saturday is hard, Sunday is the long one. Runway and light are dealt
// from a shuffled deck per week, so no two days of a week look alike. Every draw is checked by missionProblems() plus the
// fairness rules below, and redrawn if it fails, so a cruel combination cannot reach the player.
import { makeRng, hashSeed } from '../shared/rng.js';
import { LB2KG, M2FT } from '../shared/units.js';
import { windFor, sunElevationDeg, crosswindKt, headwindKt, isNight } from './conditions.js';
import { missionProblems, outThere, startOf, FAILURES, STARTS } from './missions.js';

/** What a weekday may throw at you. fail = chance of a malfunction, twists = how many extra complications. */
const RULES = [
  { level: 3, starts: ['hac', 'hac', 'hac', 'taem'], cross: 5, head: [-2, 10], turb: [0.03, 0.15], twists: 0, fail: 0 },
  { level: 1, starts: ['final'], cross: 3, head: [2, 8], turb: [0, 0.08], twists: 0, fail: 0 },
  { level: 2, starts: ['final', 'prefinal'], cross: 6, head: [-3, 10], turb: [0.04, 0.16], twists: 1, fail: 0 },
  { level: 3, starts: ['final', 'prefinal'], cross: 8, head: [-4, 14], turb: [0.08, 0.26], twists: 1, fail: 0.35 },
  { level: 3, starts: ['final', 'prefinal'], cross: 9, head: [-4, 15], turb: [0.08, 0.28], twists: 1, fail: 0.7 },
  { level: 4, starts: ['hac', 'prefinal'], cross: 10, head: [-5, 16], turb: [0.1, 0.34], twists: 1, fail: 0.4 },
  { level: 5, starts: ['final', 'prefinal'], cross: 13, head: [-6, 19], turb: [0.15, 0.45], twists: 2, fail: 0.85 },
];
const LIT = [['ksc', '15'], ['ksc', '33'], ['edw', '22'], ['edw', '04']]; // runways with lights: darkness is only ever dealt to these
const UNLIT = [['edw', '17'], ['edw', '23'], ['edw', '33'], ['edw', '18'], ['wsh', '17'], ['wsh', '35'], ['wsh', '23'], ['wsh', '05']];
/** Light by target sun elevation; am/pm picks the side of the sky. One of each per week: before dawn, sunrise, mid-morning, noon, late afternoon, sunset, night. */
const LIGHTS = [[-8, 'am'], [3, 'am'], [28, 'am'], [90, 'pm'], [14, 'pm'], [2, 'pm'], [-40, 'pm']];

/** What is special about the day, as the parts of one sentence. m = the finished mission. */
const SPECIAL = {
  heavy: () => 'the shuttle is heavy', light: () => 'the shuttle is light', gusty: () => 'the wind is gusty', haze: () => 'there is haze',
  crosswind: (m) => `the wind blows from the ${crosswindKt(m) > 0 ? 'right' : 'left'}`, cloud: (m) => `there are clouds down to ${(Math.round(m.clouds.baseM * M2FT / 500) * 500).toLocaleString('en-US')} ft`,
  fast: () => 'you start too fast', high: () => 'you start too high', low: () => 'you start too low', offset: () => 'you start off to one side',
  tail: () => 'a light wind comes from behind', calm: () => 'there is almost no wind', fair: () => 'the wind is light',
  SB_STUCK: () => 'the speedbrake gets stuck', NO_CHUTE: () => 'the drag chute does not open', HYD_SLOW: () => 'the shuttle responds slowly', HUD_FAIL: () => 'the display goes dark', TIRE_SOFT: () => 'a tire fails',
  ASYM_BRAKE: () => 'the brakes are weak on one side', GUST_FRONT: () => 'the wind changes suddenly', NAV_BIAS: () => 'the diamond is off to one side', GEAR_LATE: () => 'the landing gear is slow',
};
function noteFor(m, about) {
  const parts = [...(isNight(m) ? ['it is dark'] : []), ...about.map((t) => SPECIAL[t](m))], last = parts.pop(), text = parts.length > 1 ? `${parts.join(', ')}, and ${last}` : parts.length ? `${parts[0]}, and ${last}` : last;
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}
const CALM_KT = 4, CROSS_KT = 6;                         // under the first the wind may be called calm, from the second a crosswind may be called one
/** The complications that are a start of its own at 10,000 ft. farFor() finds something like them for the starts farther out. */
const OWN_START = ['fast', 'high', 'low', 'offset'];

const DAY_MS = 864e5;
function dayIndex(date) {
  const t = /^\d{4}-\d{2}-\d{2}$/.test(String(date)) ? Date.parse(`${date}T00:00:00Z`) : NaN;
  return Number.isFinite(t) ? Math.round(t / DAY_MS) : hashSeed(String(date)) % 20000; // nonsense in, still a mission out
}
/** Local calendar day of a Date as yyyy-mm-dd. The one place that decides when "today" starts. */
export function dateString(d) { const p = (n) => String(n).padStart(2, '0'); return `${String(d.getFullYear()).padStart(4, '0')}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }

function shuffled(list, rng) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/** Runway and light for the seven days of week w, Monday first: all different within the week, dark days on lit runways. */
function dealWeek(w) {
  const rng = makeRng(hashSeed(`daily-week:${w}`));
  const runs = shuffled([...shuffled(LIT, rng).slice(0, 3), ...shuffled(UNLIT, rng).slice(0, 4)], rng), lights = shuffled(LIGHTS, rng);
  const dark = (i) => lights[i][0] < -5, lit = (i) => LIT.includes(runs[i]);
  for (let i = 0; i < 7; i++) if (dark(i) && !lit(i)) { const j = runs.findIndex((_, k) => !dark(k) && lit(k)); [runs[i], runs[j]] = [runs[j], runs[i]]; }
  return runs.map((r, i) => ({ site: r[0], runway: r[1], light: lights[i] }));
}
/** The same, with Monday kept different from the Sunday before. Sunday itself never moves, so one week of lookback is enough. */
function weekPlan(w) {
  const plan = dealWeek(w), sunday = dealWeek(w - 1)[6];
  const k = plan.findIndex((p, i) => i < 6 && p.light !== sunday.light && !(p.site === sunday.site && p.runway === sunday.runway));
  if (k > 0) [plan[0], plan[k]] = [plan[k], plan[0]];
  return plan;
}

function timeFor(site, doy, light) {
  let best = 12, err = 1e9;
  for (let t = light[1] === 'am' ? 0 : 12; t <= (light[1] === 'am' ? 12 : 23.75); t += 0.05) { const e = Math.abs(sunElevationDeg({ site, dayOfYear: doy, timeOfDay: t }) - light[0]); if (e < err) { err = e; best = t; } }
  return Math.round(best * 100) / 100;
}

/** Fairness on top of missionProblems: things that are flyable on paper and miserable in practice. */
function unfair(m) {
  const code = m.failures[0]?.code || m.failures[0], x = Math.abs(crosswindKt(m)), h = headwindKt(m), low = (m.start.dAltM || 0) < 0, night = isNight(m), ft = m.clouds.baseM / 0.3048;
  return missionProblems(m).length > 0 || (m.clouds.cover > 0.55 && ft < 3000) || (code === 'NAV_BIAS' && (m.start.dX || (m.clouds.cover > 0.55 && ft < 4500))) || (code === 'HUD_FAIL' && (m.clouds.cover > 0.55 || m.visibilityM < 14000))
    || (code === 'GUST_FRONT' && (x > 6 || low)) || (code === 'HYD_SLOW' && (x > 8 || m.turbulence > 0.3)) || ((code === 'TIRE_SOFT' || code === 'ASYM_BRAKE') && x > 8) || (code === 'SB_STUCK' && (h < 0 || h > 12 || (m.start.dEas || 0) > 0 || (m.start.dAltM || 0) > 0))
    || (low && (h > 12 || m.massKg > 99800)) || (night && x > 9) || (night && m.visibilityM < 14000);
}

export function dailyMission(date) {
  const day = dayIndex(date), weekday = (((day + 4) % 7) + 7) % 7, week = Math.floor((day + 3) / 7), slot = (weekday + 6) % 7;
  const key = String(date), rule = RULES[weekday];
  const { site, runway, light } = weekPlan(week)[slot];
  const utc = new Date(day * DAY_MS), doy = Math.min(366, Math.round((day * DAY_MS - Date.UTC(utc.getUTCFullYear(), 0, 1)) / DAY_MS) + 1); // the real season outside your window
  let m = null;
  for (let attempt = 0; attempt < 60; attempt++) { m = draw(key, attempt, { weekday, rule, site, runway, light, doy }); if (!unfair(m)) return m; }
  return draw(key, 0, { weekday, rule: RULES[1], site, runway, light, doy, plain: true });
}

function draw(key, attempt, { weekday, rule, site, runway, light, doy, plain }) {
  const rng = makeRng(hashSeed(`daily:${key}:${attempt}`)), r1 = (lo, hi) => Math.round(rng.range(lo, hi) * 10) / 10;
  const start = { preset: rng.pick(rule.starts) }, chuteless = rng() < 0.25, dark = light[0] < -5;
  if (start.preset === 'hac') { start.hacTurnDeg = Math.round(rng.range(weekday === 0 ? 200 : 100, weekday === 0 ? 300 : 190)); start.hacSide = rng() < 0.5 ? 'L' : 'R'; }
  let cross = r1(-rule.cross, rule.cross) * (dark ? 0.7 : 1), head = r1(rule.head[0], rule.head[1]), gust = 0, turbulence = rng.range(rule.turb[0], rule.turb[1]);
  let weight = Math.round(rng.range(194, 214)), visibility = Math.round(rng.range(35, 70)), clouds = { cover: r1(0, 0.35), baseM: Math.round(rng.range(1300, 2600)), topM: 0 };

  // Complications. The note comes from what was actually dealt.
  const pool = ['heavy', 'light', 'gusty', 'crosswind', 'haze', 'cloud'];
  if (start.preset === 'final') pool.push('fast', 'high', 'low', 'offset');
  const tags = [];
  while (!plain && tags.length < rule.twists) { const t = rng.pick(pool); if (!tags.includes(t) && !(t === 'light' && tags.includes('heavy')) && !(t === 'heavy' && tags.includes('light')) && !(tags.length && ['high', 'low', 'fast', 'offset'].includes(t) && ['high', 'low', 'fast', 'offset'].includes(tags[0]))) tags.push(t); }
  for (const t of tags) {
    if (t === 'heavy') weight = Math.round(rng.range(224, 236)); else if (t === 'light') weight = Math.round(rng.range(185, 190));
    else if (t === 'gusty') { gust = r1(4, 4 + rule.level); turbulence = Math.min(0.5, turbulence + 0.12); }
    else if (t === 'crosswind') cross = (rng() < 0.5 ? -1 : 1) * Math.max(CROSS_KT + 0.1, r1(rule.cross * 0.75, rule.cross) * (dark ? 0.7 : 1));
    else if (t === 'haze') visibility = Math.round(rng.range(9, 14)); else if (t === 'cloud') clouds = { cover: r1(0.75, 0.95), baseM: Math.round(rng.range(1300, 2100)), topM: 0 };
    else if (t === 'fast') start.dEas = Math.round(rng.range(25, 38)); else if (t === 'high') start.dAltM = Math.round(rng.range(180, 300)); else if (t === 'low') start.dAltM = -Math.round(rng.range(120, 200));
    else if (t === 'offset') start.dX = (rng() < 0.5 ? -1 : 1) * Math.round(rng.range(150, 290));
  }
  clouds.topM = clouds.baseM + Math.round(rng.range(500, 1100));
  const failures = [];
  if (!plain && rng() < rule.fail) { const c = rng.pick(Object.keys(FAILURES)); if (c !== 'NO_CHUTE' || !chuteless) failures.push(c); }

  const code = failures[0], massKg = Math.round(weight * 1000 * LB2KG), heavy = massKg > 99800;
  const wind = Math.abs(cross) >= 7 ? 'crosswind' : head <= -2 ? 'tail' : Math.hypot(head, cross) < CALM_KT - 0.05 ? 'calm' : 'fair', plainDay = !tags.length && !code;
  const about = plainDay ? [wind] : [...tags, ...(code ? [code] : [])];
  for (let n = plainDay && wind === 'fair' ? 3 : 2; n > 0; n--) rng();   // these draws once chose words. The shuttle comes after them, and every date has to keep its shuttle
  const m = {
    id: `daily-${key.replace(/[^A-Za-z0-9-]/g, '').slice(0, 24) || 'x'}`, group: 'daily', date: key, title: 'Daily mission', seed: hashSeed(`air:${key}`),
    orbiter: rng.pick(['Columbia', 'Discovery', 'Atlantis', 'Endeavour']), site, runway, massKg, chute: !chuteless, ogsDeg: heavy ? 18 : 20, start,
    wind: windFor(site, runway, head, cross, { gust }), turbulence: Math.round(turbulence * 100) / 100, timeOfDay: timeFor(site, doy, light), dayOfYear: doy, clouds, visibilityM: visibility * 1000, failures,
    medals: [{ bronze: 480, silver: 680, gold: 840 }, { bronze: 520, silver: 720, gold: 860 }, { bronze: 500, silver: 700, gold: 850 }, { bronze: 480, silver: 680, gold: 840 }, { bronze: 460, silver: 660, gold: 820 }, { bronze: 460, silver: 660, gold: 820 }, { bronze: 430, silver: 620, gold: 790 }][weekday],
    unlock: { credit: 0 },
  };
  m.minutes = STARTS.find((s) => s.id === startOf(m)).minutes; m.note = noteFor(m, about); m.far = farFor(key, m, about, rule.level);
  return m;
}
/**
 * The same day from farther out. Everybody gets the same one, and it has the same thing the matter with it as the short one: who is dealt high is high out there too, who is dealt offset is
 * offset, so the note stays true (too fast becomes too high, and says so). The other days get a mild form of either, or neither. From dice of its own: the mission from its own start must not change.
 */
function farFor(key, m, about, level) {
  const rng = makeRng(hashSeed(`daily-far:${key}`)), heavy = m.massKg > 99800, h = headwindKt(m), pick = about.find((t) => OWN_START.includes(t)), own = m.start;
  const kind = pick || (level < 2 ? 'even' : rng.pick(['high', 'low', 'offset', 'even'])), little = kind === 'low' && (heavy || h > 12);   // heavy, or into a proper wind: nobody is dealt low on top of that
  const what = little ? 'offset' : kind, side = own.hacSide || (rng() < 0.5 ? 'L' : 'R'), most = Math.min(level, 4);
  const spare = what === 'high' || what === 'fast' ? 3 + most * rng.range(0.6, 1.1) : what === 'low' ? -2 - most * rng.range(0.5, 1) : 0;
  const off = what === 'offset' ? (own.dX < 0 || (!own.dX && rng() < 0.5) ? -1 : 1) * Math.round(most * rng.range(1500, 2600)) : 0;
  const short = spare > 6 && rng() < 0.6, turnDeg = Math.round(level < 2 ? rng.range(230, 290) : short ? rng.range(150, 190) : rng.range(210, 325));   // high with a short turn ahead: that is where the map asks for an S-turn
  const ft = what === 'high' || what === 'fast' ? 100 * most : what === 'low' ? -80 * most : 0, dX = off ? Math.sign(off) * 130 * most : 0;
  const note = pick === 'fast' ? { note: noteFor(m, about.map((t) => (t === 'fast' ? 'high' : t))) } : {};
  return {
    long: { ...outThere(m.site, spare, m.ogsDeg), hacSide: side, hacTurnDeg: turnDeg, ...(off ? { dX: off } : {}), ...note },
    turn: { hacSide: side, hacTurnDeg: Math.max(225, turnDeg), ...(ft ? { dAltM: ft } : {}), ...(dX ? { dX } : {}), ...note },
  };
}
