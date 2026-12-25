import test from 'node:test';
import assert from 'node:assert/strict';
import { runSeed, MISSIONS, FAILURES, FREE_FLIGHT, missionById, missionProblems, prepareMission, spinFailures, pairIsFair, createFreeFlight, cleanFreeFlight, runwayOptions, flownFrom, fullMission, SITES_IN_ORDER, STARTS } from '../src/game/missions.js';
import { dailyMission, dateString } from '../src/game/daily.js';
import { crosswindKt, headwindKt, isNight, sunElevationDeg, windFor } from '../src/game/conditions.js';
import { scoreRun } from '../src/game/scoring.js';
import { createProgress } from '../src/game/progress.js';
import { SITES } from '../src/world/sites.js';
import { Sim, DT } from '../src/sim/sim.js';
import { createControls, PHASE } from '../src/shared/state.js';
import { DEG, M2FT } from '../src/shared/units.js';
import { skyToWorld, sunPosition } from '../src/world/env.js';
import { HumanPilot } from './pilots.mjs';
import { landing } from './content.fixtures.mjs';

const day = (i) => new Date(Date.UTC(2026, 11, 20 + i)).toISOString().slice(0, 10);
function autoland(m, seed = 5) {
  const sim = new Sim(m, { seed, assist: 'pilot' }), c = createControls(); c.autopilot = true;
  while (!sim.over) { if (sim.state.wowMain) c.chute = true; sim.step(c); }
  sim.record.autopilotUsed = false; sim.record.ogsHand = 1; // judge the mission, not the pilot, and let the computer's speedbrake count as theirs
  return { sim, card: scoreRun(sim.record, m, 'pilot') };
}
/** Somebody with a keyboard and good habits, or not so good ones (tests/pilots.mjs). */
function fly(m, skill, seed) {
  const sim = new Sim(m, { seed, assist: 'pilot' }), c = createControls(), pilot = new HumanPilot(skill, seed * 7919 + 13); while (!sim.over) { pilot.step(DT, sim.state, c); sim.step(c); }
  return { sim, card: scoreRun(sim.record, m, 'pilot') };
}

test('every mission is complete, valid and frozen', () => {
  const ids = new Set(), KNOWN = ['drill-flare', 'drill-speed', 'drill-hac', 'sts-26', 'sts-41b', 'sts-49', 'sts-8', 'sts-1', 'sts-51d', 'sts-3', 'sts-90', 'sts-135', 'special-boards', 'special-eyes', 'special-short', 'special-roulette'];
  for (const m of MISSIONS) {
    assert.deepEqual(missionProblems(m), [], m.id); assert.ok(!ids.has(m.id)); ids.add(m.id); assert.ok(Object.isFrozen(m) && Object.isFrozen(m.wind));
    for (const k of ['title', 'note', 'orbiter']) assert.ok(typeof m[k] === 'string' && m[k].length > 3, `${m.id}.${k}`); assert.match(m.note, /^[A-Z][^.]*\.$/, `${m.id}: one sentence`);
    for (const k of ['subtitle', 'brief', 'tips', 'whatsNew', 'objective', 'history', 'difficulty']) assert.ok(!(k in m), `${m.id}.${k} belongs to the old pages`);
  }
  assert.deepEqual([...ids].sort(), KNOWN.sort(), 'the saves know them by these names'); assert.equal(new Set(MISSIONS.map((m) => m.title)).size, MISSIONS.length); assert.deepEqual(['training', 'flightlog', 'specials'].map((g) => MISSIONS.filter((m) => m.group === g).length), [3, 9, 4]);
  assert.deepEqual(SITES_IN_ORDER.map((s) => s[0]).sort(), Object.keys(SITES).sort()); for (const s of STARTS) assert.ok(s.label && s.note && s.minutes);
});

test('the real missions have the sky and the weight of the day', () => {
  const sun = { 'sts-26': 32, 'sts-41b': 2, 'sts-49': 68, 'sts-8': -48, 'sts-1': 57, 'sts-51d': 39, 'sts-3': 38, 'sts-90': 69, 'sts-135': -9, 'special-short': 5, 'special-eyes': -53 };
  for (const id in sun) { const e = sunElevationDeg(missionById(id)); assert.ok(Math.abs(e - sun[id]) < 1.5, `${id} sun ${e.toFixed(1)} expected ${sun[id]}`); }
  for (const m of MISSIONS.filter((x) => x.group === 'flightlog')) { assert.equal(m.chute, ['sts-49', 'sts-90', 'sts-135'].includes(m.id), 'no drag chutes before 1992'); assert.ok(m.year >= 1981 && m.year <= 2011, m.id); }
});

test('something looks new on nearly every mission, and they open in order', () => {
  const look = (m) => [m.site, m.runway, Math.round(sunElevationDeg(m) / 25), sunElevationDeg(m) < 6, m.clouds.cover > 0.3].join();
  const looks = MISSIONS.map(look); assert.ok(new Set(looks).size >= 14, looks.join(' | ')); for (let i = 1; i < looks.length; i++) assert.notEqual(looks[i], looks[i - 1]);
  const log = MISSIONS.filter((m) => m.group === 'flightlog'); for (let i = 1; i < log.length; i++) assert.ok(log[i].unlock.credit >= log[i - 1].unlock.credit);
  for (const m of MISSIONS) if (isNight(m)) assert.equal(SITES[m.site].runways[m.runway].surface, 'runway', `${m.id}: the lake beds have no lights`);
});

test('wind as headwind and crosswind, and back', () => {
  for (const [s, r] of [['ksc', '15'], ['edw', '04'], ['wsh', '17'], ['ksc', '33']]) for (const [h, c] of [[10, 0], [0, 10], [-5, -7], [3, -12]]) { const m = { site: s, runway: r, wind: windFor(s, r, h, c) }; assert.ok(Math.abs(headwindKt(m) - h) < 0.1 && Math.abs(crosswindKt(m) - c) < 0.1); }
});

test('every mission can be landed well', () => {
  for (const m0 of MISSIONS) for (const seed of m0.roulette ? [1, 2, 3, 4, 5, 6, 7, 8] : [5]) {
    const m = prepareMission(m0, seed), { sim, card } = autoland(m, seed);
    assert.equal(sim.record.outcome, 'landed', `${m.id} seed ${seed} ${m.failures} ${sim.record.crash?.reason}`); assert.ok(card.total >= m.medals.silver, `${m.id} ${card.total}`); if (seed === (m0.roulette ? 1 : 5)) assert.equal(card.stars, 3, `${m.id} can be flown to three stars with the standard assist: ${card.total}`); assert.ok(card.total < 990);
    assert.ok(Math.abs(sim.state.t / 60 - m.minutes) < 0.8, `${m.id} says ${m.minutes} min, flies ${(sim.state.t / 60).toFixed(1)}`);
  }
});

test('four short approaches start beside the flight path, each on its own side', () => {
  const sides = new Set();
  for (const id of ['sts-41b', 'sts-8', 'sts-51d', 'special-eyes']) {
    const m = missionById(id), { dAltM, dX } = m.start; sides.add(`${Math.sign(dAltM)},${Math.sign(dX)}`); assert.ok(Math.abs(dAltM) >= 40 && Math.abs(dAltM) <= 50 && Math.abs(dX) >= 50 && Math.abs(dX) <= 70, id);
    // Hands in the lap for the whole dive, then the computer lands.
    const sim = new Sim(m, { seed: 3, assist: 'pilot' }), c = createControls(); while (!sim.over) { c.autopilot = sim.state.radAlt * M2FT < 2500; sim.step(c); } sim.record.autopilotUsed = false;
    const row = scoreRun(sim.record, m, 'pilot').items.find((i) => i.id === 'approach'); assert.equal(sim.record.outcome, 'landed'); assert.ok(row.points <= row.max * 2 / 3, `${id}: ${row.points} of ${row.max} for doing nothing`);
  }
  assert.equal(sides.size, 4); for (const id of ['sts-26', 'drill-flare']) assert.ok(!missionById(id).start.dAltM && !missionById(id).start.dX, `${id} is a first flight`);
});

test('the start that is too low: possible for good hands, not for idle ones', () => {
  const m = missionById('special-short'), { sim, card } = autoland(m); assert.equal(sim.record.outcome, 'landed'); assert.ok(sim.record.td.downrange > 0, 'on the runway'); assert.ok(card.total >= m.medals.silver);
  const start = new Sim(m, { seed: 5 }).state.guid.hErr * M2FT; assert.ok(start < -1500 && start > -2100, `starts ${start.toFixed(0)} ft off the path`);
  let down = 0; for (let seed = 1; seed <= 6; seed++) { const f = fly(m, 'expert', seed); if (f.sim.record.outcome === 'landed' && f.sim.record.td.downrange > 0) down++; } assert.ok(down >= 5, `good keys: ${down} of 6`);
  // Hands in the lap until the usual 2,000 feet, then the best the computer can do: it is not enough.
  const idle = new Sim(m, { seed: 5, assist: 'pilot' }), c = createControls(); while (!idle.over) { c.autopilot = idle.state.radAlt * M2FT < 2000; idle.step(c); }
  assert.equal(idle.record.outcome, 'crash'); assert.ok(idle.record.crash.z * M2FT > 3000, `ends ${(idle.record.crash.z * M2FT).toFixed(0)} ft short`);
});

test('the last mission asks for something from the first minute, and still ends on the runway', () => {
  const m = missionById('sts-135'), sim0 = new Sim(m, { seed: 5 }), s0 = sim0.state; assert.ok(s0.guid.hErr * M2FT > 3000 && s0.guid.hErr * M2FT < 5000, `${(s0.guid.hErr * M2FT).toFixed(0)} ft high`); assert.ok(m.start.dX > 1852 && m.start.dX < 3 * 1852, 'one to three miles right');
  const { sim, card } = autoland(m); assert.equal(sim.record.outcome, 'landed'); assert.equal(card.medal, 'gold');
  let down = 0; for (let seed = 1; seed <= 3; seed++) if (fly(m, 'expert', seed).sim.record.outcome === 'landed') down++; assert.equal(down, 3, 'good keys land it');
  const idle = createControls(); while (sim0.state.mach > 1.5 && !sim0.over) sim0.step(idle); assert.ok(Math.abs(sim0.state.guid.hErr) * M2FT > 5000 || Math.abs(sim0.state.guid.trackCmd - sim0.state.track) > 0.09, 'hands off until Mach 1.5 is not free');
});

test('the long turns go to the side that the mission says', () => {
  const SIDE = { L: -1, R: 1 };
  for (const m of MISSIONS.filter((x) => ['hac', 'taem'].includes(x.start.preset))) {
    const sim = new Sim(m, { seed: 5 }), c = createControls(); let bank = 0; c.autopilot = true; while (!sim.over && sim.state.phase !== PHASE.OGS) { sim.step(c); if (sim.state.phase === PHASE.HAC || sim.state.phase === PHASE.PREFINAL) bank += sim.state.roll * DT; }
    assert.equal(Math.sign(bank), SIDE[m.start.hacSide || 'R'], `${m.id} turns`);
  }
  for (const id of ['sts-1', 'sts-135']) assert.equal(missionById(id).start.hacSide, 'L', 'as flown');
  // The last mission: the first light of the day is in the front windows all the way to the turn.
  const m = missionById('sts-135'), sim = new Sim(m, { seed: 5 }), c = createControls(), sun = skyToWorld((m.timeOfDay - 12) * 15 / DEG, sunPosition(m.dayOfYear).dec, SITES.ksc.lat / DEG, SITES.ksc.runways['15'].headingTrue); c.autopilot = true; let ahead = 0, all = 0;
  while (sim.state.phase === PHASE.TAEM && !sim.over) { sim.step(c); const s = sim.state, off = Math.acos((Math.sin(s.track) * sun.x - Math.cos(s.track) * sun.z) / Math.hypot(sun.x, sun.z)) * DEG; all++; if (off < 35) ahead++; } assert.ok(all > 1000 && ahead / all > 0.9, `${(100 * ahead / all).toFixed(0)}% of the way`);
});

test('what the notes say is what the mission has', () => {
  for (const m of MISSIONS) {
    const says = (re) => re.test(m.note), at = `${m.id}: ${m.note}`; if (says(/night/)) assert.ok(isNight(m), at); if (says(/headwind/)) assert.ok(headwindKt(m) > 5, at); if (says(/wind from behind/)) assert.ok(headwindKt(m) < 0, at); if (says(/lake/)) assert.equal(SITES[m.site].runways[m.runway].surface, 'lakebed', at);
    if (says(/drag chute/i)) assert.ok(m.chute, at); if (says(/too low/)) assert.ok(m.start.dAltM < 0, at); if (says(/sunrise|sun is rising/)) assert.ok(Math.abs(sunElevationDeg(m)) < 10 && m.timeOfDay < 12, at);
    const cross = m.note.match(/from the (left|right) at (\d+) kt/); if (cross) { assert.equal(Math.round(Math.abs(crosswindKt(m))), +cross[2], at); assert.equal(crosswindKt(m) > 0, cross[1] === 'right', at); }
    const high = m.note.match(/(?:stuck partly open|dark) at ([\d,]+) ft/); if (high) { const sim = new Sim(prepareMission(m, 1), { seed: 1 }); assert.ok(sim.fail.items.some((f) => Math.abs(f.altM * M2FT - +high[1].replace(',', '')) < 500), at); }
    const from = m.note.match(/start at ([\d,]+) ft/); if (from) assert.ok(Math.abs(new Sim(m, { seed: 5 }).state.pos.y * M2FT - +from[1].replace(',', '')) < 500, at);
    if (says(/heavy|heavier/)) assert.ok(m.massKg > 99800, at);
  }
  const heavy = missionById('sts-90'), usual = MISSIONS.filter((m) => m.massKg <= 99800).map((m) => m.massKg).sort((a, b) => a - b), more = +heavy.note.match(/([\d,]+) lb heavier/)[1].replace(',', ''); assert.ok(Math.abs((heavy.massKg - usual[usual.length >> 1]) / 0.45359237 - more) < 2500, `${((heavy.massKg - usual[usual.length >> 1]) / 0.45359237).toFixed(0)} lb more than usual`);
});

test('the start that is closer in: the end of every long mission, and the way back to the whole of it', () => {
  const long = [...MISSIONS, ...Array.from({ length: 14 }, (_, i) => dailyMission(day(i)))]; let n = 0, dailies = 0;
  for (const m of long) {
    const p = flownFrom(m, 'final'); if (['flare', 'prefinal', 'final'].includes(m.start.preset) || m.group === 'training') { assert.equal(p, m, m.id); assert.equal(fullMission(m), m); continue; }
    n++; if (m.group === 'daily') dailies++; assert.deepEqual(missionProblems(p), [], m.id); assert.deepEqual([p.id, p.group, p.practiceOf, p.start.preset, p.title, p.note], ['practice', 'free', m.id, 'final', m.title, m.note]);
    for (const k of ['site', 'runway', 'massKg', 'chute', 'wind', 'turbulence', 'clouds', 'failures', 'medals', 'timeOfDay', 'dayOfYear', 'visibilityM', 'ogsDeg']) assert.deepEqual(p[k], m[k], `${m.id}.${k}`);
    assert.equal(fullMission(p), m, m.id); assert.equal(fullMission(prepareMission(p, 3)), m, `${m.id}: prepared for flight it still knows the way back`); assert.equal(flownFrom(p, 'final').id, 'practice'); assert.ok(!('full' in { ...p }) && !JSON.stringify(p).includes('"full"')); assert.equal(runSeed(p, 4), runSeed(m, 4), 'the same air');
    assert.deepEqual(prepareMission(p, runSeed(p, 4)).failures, prepareMission(m, runSeed(m, 4)).failures, 'the same trouble');
  }
  assert.ok(n >= 6 && dailies >= 2, `${n} long missions, ${dailies} of them daily`); assert.equal(flownFrom(null, 'final'), null); assert.equal(fullMission(null), null);
  const { sim, card } = autoland(flownFrom(missionById('sts-135'), 'final')); assert.equal(sim.record.outcome, 'landed'); assert.equal(card.medal, null); assert.ok(sim.state.t < 180, 'two minutes, not seven');
});

test('the goal about the center line is not for the practice missions', () => {
  const earned = (id) => { const p = createProgress({ storage: null }), m = missionById(id), r = landing({ down: 2500, lat: 0.2, stopLat: 0.2, sink: 1.5 }); return p.recordRun({ mission: m, card: scoreRun(r, m, 'pilot'), date: '2026-12-22' }).goals.map((g) => g.id); };
  for (const m of MISSIONS) assert.equal(earned(m.id).includes('paint'), m.group !== 'training', m.id);
});

test('random failures are seeded, fair and never none', () => {
  const m = missionById('special-roulette'), seen = new Set();
  for (let s = 0; s < 300; s++) { const f = prepareMission(m, s).failures; assert.deepEqual(f, prepareMission(m, s).failures); assert.ok(f.length >= 1 && f.length <= 2); f.forEach((c) => { assert.ok(FAILURES[c]); seen.add(c); }); if (f[1]) assert.ok(pairIsFair(f[0], f[1])); }
  assert.notEqual(runSeed(m, 1), runSeed(m, 2)); assert.equal(runSeed(missionById('sts-1'), 1), runSeed(missionById('sts-1'), 2)); assert.equal(runSeed(dailyMission('2026-12-22'), 4), dailyMission('2026-12-22').seed);
  assert.ok(seen.size >= 8); assert.ok(!spinFailures({ ...m, chute: false }, 3, 2, 2).includes('NO_CHUTE')); assert.deepEqual(prepareMission(missionById('sts-1')).failures, []); assert.ok(prepareMission(null).site);
});

test('free flight: any input makes a valid mission', () => {
  const junk = [undefined, null, 'x', {}, { site: 'moon', runway: '99', head: NaN, weight: 'heavy', failures: 'ALL' }, { site: 'edw', runway: '15' }, { failures: ['NO_CHUTE', 'NOPE', 'SB_STUCK', 'SB_STUCK'], chute: false }, { failures: ['ROULETTE'] }, { __proto__: { site: 'wsh' } }];
  for (const j of junk) { const m = prepareMission(createFreeFlight(j), 3); const p = missionProblems(m); assert.deepEqual(p, [], JSON.stringify(j)); assert.deepEqual(cleanFreeFlight(cleanFreeFlight(j)), cleanFreeFlight(j)); }
  for (const f of FREE_FLIGHT) if (f.type === 'range') for (const v of [f.min, f.max, -1e9, 1e9]) { const m = createFreeFlight({ [f.key]: v }); const p = missionProblems(m).filter((x) => !/^(cross|tail)wind/.test(x)); assert.deepEqual(p, [], `${f.key}=${v}`); }
  for (const s of ['ksc', 'edw', 'wsh']) for (const [r] of runwayOptions(s)) assert.equal(createFreeFlight({ site: s, runway: r }).runway, r);
  assert.equal(createFreeFlight({ weight: 230 }).ogsDeg, 18);
});

test('free flight is offered in plain words, the everyday ones first', () => {
  assert.deepEqual(FREE_FLIGHT.slice(0, 5).map((f) => f.label), ['Place', 'Runway', 'Start', 'Time of day', 'Clouds']); assert.ok(FREE_FLIGHT.every((f, i) => !!f.more === i > 4), 'and the others behind "Show more"');
  assert.equal(createFreeFlight({}).title, 'Free flight'); assert.equal(FREE_FLIGHT.find((f) => f.key === 'weight').format(205), '205,000 lb'); assert.deepEqual(runwayOptions('ksc'), [['15', '15'], ['33', '33']]); assert.deepEqual(runwayOptions('edw').map((r) => r[1]), ['17', '22', '23', '33']); assert.deepEqual(runwayOptions('wsh').map((r) => r[0]), ['17', '23']);
  for (const [site, was, now] of [['edw', '04', '17'], ['edw', '33', '33'], ['wsh', '05', '17'], ['ksc', '22', '15']]) assert.equal(cleanFreeFlight({ site, runway: was }).runway, now, 'a stored one that is no longer offered'); assert.equal(cleanFreeFlight({ start: 'prefinal' }).start, 'final'); assert.equal(FREE_FLIGHT.find((f) => f.key === 'start').options.length, 4);
});

test('the daily mission: pure, valid, varied, and Monday is kinder than Saturday', () => {
  assert.deepEqual(dailyMission('2026-12-22'), dailyMission('2026-12-22'));
  const notes = new Set(), wind = {}; let prev = null;
  for (let i = 0; i < 728; i++) {
    const m = dailyMission(day(i)); assert.deepEqual(missionProblems(m), [], day(i)); assert.equal(m.title, 'Daily mission'); notes.add(m.note); (wind[i % 7] ||= []).push(Math.abs(crosswindKt(m)));
    if (isNight(m)) assert.equal(SITES[m.site].runways[m.runway].surface, 'runway', day(i));
    if (prev) { assert.ok(!(prev.site === m.site && prev.runway === m.runway), `same runway twice ${day(i)}`); assert.ok(prev.timeOfDay !== m.timeOfDay, `same light twice ${day(i)}`); }
    assert.ok(m.note.length < 111 && /^[A-Z][^.]*\.$/.test(m.note) && !/undefined|NaN/.test(JSON.stringify(m)), `${day(i)}: ${m.note}`); prev = m;
  }
  assert.ok(notes.size > 90, `${notes.size} different notes`); const worst = (k) => Math.max(...wind[k]); assert.ok(worst(1) < worst(6), 'day 0 is a Sunday');
  for (const s of ['', 'yesterday', '2026-02-31', null, undefined, '../../x']) assert.deepEqual(missionProblems(dailyMission(s)), []);
  assert.equal(dateString(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('the note of the day says what the day has, from every start', () => {
  const SAID = { SB_STUCK: /speedbrake gets stuck/, NO_CHUTE: /drag chute does not open/, HYD_SLOW: /responds slowly/, HUD_FAIL: /display goes dark/, TIRE_SOFT: /tire fails/, ASYM_BRAKE: /brakes are weak on one side/, GUST_FRONT: /wind changes suddenly/, NAV_BIAS: /diamond is off to one side/, GEAR_LATE: /landing gear is slow/ };
  const seen = {}, count = (k) => { seen[k] = (seen[k] || 0) + 1; };
  for (const date of [...Array.from({ length: 400 }, (_, i) => day(i)), '2030-04-14', '2031-04-20']) for (const m of ['final', 'turn', 'long'].map((from) => flownFrom(dailyMission(date), from))) {   // the last two have a wind from behind, which is rare
    const n = m.note, at = `${date} from ${m.from || 'its own start'}: ${n}`, x = crosswindKt(m), kt = Math.hypot(headwindKt(m), x); if (m.practiceOf) continue;
    if (/almost no wind/.test(n)) { count('calm'); assert.ok(kt < 4.1, at); } if (/the wind is light/i.test(n)) { count('light'); assert.ok(kt > 3.9 && Math.abs(x) < 7, at); }
    const side = n.match(/wind blows from the (left|right)/i); if (side) { count('cross'); assert.ok(Math.abs(x) >= 6 && side[1] === (x > 0 ? 'right' : 'left'), at); } if (/from behind/.test(n)) { count('tail'); assert.ok(headwindKt(m) < -1.9, at); } if (/gusty/.test(n)) assert.ok(m.wind.gust >= 4, at);
    assert.equal(/dark/.test(n.split(/,| and /)[0]) && /it is dark/i.test(n), isNight(m), at); if (/heavy/.test(n)) assert.ok(m.massKg > 99800, at); if (/haze/.test(n)) assert.ok(m.visibilityM < 14500, at);
    for (const [re, ok] of [[/start too low/, m.start.dAltM < 0], [/start too high/, m.start.dAltM > 0], [/start too fast/, m.start.dEas >= 25], [/start off to one side/, Math.abs(m.start.dX) > 100]]) if (re.test(n)) { count(re.source); assert.ok(ok, at); }
    if (/stuck|does not open|goes dark|tire fails|weak on one side|changes suddenly|diamond is off|gear is slow|responds slowly/.test(n) || m.failures.length) { count('failure'); assert.match(n, SAID[m.failures[0]], at); }
  }
  assert.ok(Object.keys(seen).length === 9 && Object.values(seen).every((c) => c > 1), JSON.stringify(seen));
});

test('a month and a half of daily missions can all be landed to at least two stars', () => {
  for (let i = 0; i < 45; i++) { const m = dailyMission(day(i)), { sim, card } = autoland(m, m.seed); assert.ok(sim.record.outcome === 'landed' && card.total >= m.medals.silver, `${day(i)}: ${sim.record.outcome} ${sim.record.crash?.reason || ''} ${card.total}`); }
});
