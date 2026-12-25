import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecord } from '../src/shared/state.js';
import { FT2M } from '../src/shared/units.js';
import { landing, freeze } from './content.fixtures.mjs';
import { scoreRun, weightsFor, assistTotal, strayed, SCORING } from '../src/game/scoring.js';
import { SITES, geoToWorld, worldToGeo } from '../src/world/sites.js';
import { MISSIONS, missionById, createFreeFlight, flownFrom } from '../src/game/missions.js';
import { windFor } from '../src/game/conditions.js';

const M = missionById('sts-41b'), closer = (m) => flownFrom(m, 'final'), plain = (t) => t.replaceAll('\u2060', '');     // the word joiner keeps ft/s on one line
const total = (o, m = M, a = 'pilot') => scoreRun(landing(o), m, a).total;
const sums = (c) => c.items.reduce((n, i) => n + i.points, 0);

test('weights always sum to 1000, and a drill without an approach shares it out', () => {
  for (const m of MISSIONS) { const w = weightsFor(m); assert.ok(Math.abs(Object.values(w).reduce((a, b) => a + b, 0) - 1000) < 1e-6, m.id); assert.equal(w.approach === 0, m.start.preset === 'flare', m.id); }
});

test('levels: decent about 650, great 850+, perfect out of reach', () => {
  const decent = total({ sink: 4.5, down: 3400, kt: 205, lat: 20, stopLat: 20, nose: 3, ogs: 45 }), great = total({}), dream = total({ sink: 0.3, down: 2500, kt: 195, lat: 0, stopLat: 0, nose: 0.5, ogs: 1 });
  assert.ok(decent > 590 && decent < 710, `decent ${decent}`); assert.ok(great >= 870 && great < 950, `great ${great}`); assert.ok(dream > great && dream < 1000, `dream ${dream}`);
});

test('the printed items add up to the printed total, in every situation', () => {
  const cases = [{}, { bounces: 4, tyres: 4, sink: 13, down: 200, kt: 240, lat: 140, stopLat: 149, nose: 9, ogs: 400, gear: 20 }, { outcome: 'excursion', stopLat: 400, surface: 'grass' }, { outcome: 'excursion', stopLat: 4000, sink: 12, down: -4000, tyres: 4, bounces: 9 }];
  cases.push({ off: { t: 4, max: 11 } }, { off: { t: 9, max: 300 }, sink: 9, bounces: 3 }, { gear: 9000 }, { chute: 101 });
  for (const c of cases) for (const a of ['cadet', 'pilot', 'commander']) for (const m of MISSIONS) { const k = scoreRun(landing(c), m, a); assert.equal(sums(k), k.total, `${m.id} ${a}`); assert.ok(k.total >= 0 && k.total <= 1000); for (const i of k.items) assert.ok(i.note.length > 0 && i.points <= Math.max(i.max, i.kind === 'bonus' ? 999 : 0) && Number.isInteger(i.points), JSON.stringify(i)); }
});

test('no cliffs: small changes in how you flew make small changes in points', () => {
  const sweep = (key, from, to, step, extra = {}) => { let prev = null, worst = 0; for (let v = from; v <= to; v += step) { const t = total({ ...extra, [key]: v }); if (prev !== null) worst = Math.max(worst, Math.abs(t - prev)); prev = t; } return worst; };
  assert.ok(sweep('sink', 0, 14, 0.1) <= 9); assert.ok(sweep('down', 0, 14000, 25, { stop: 14900 }) <= 9); assert.ok(sweep('kt', 150, 260, 1) <= 12);
  assert.ok(sweep('lat', 0, 148, 1) <= 6); assert.ok(sweep('nose', 0, 12, 0.1) <= 4); assert.ok(sweep('ogs', 0.1, 600, 1) <= 4); assert.ok(sweep('stop', 8000, 15900, 25) <= 6); assert.ok(sweep('peak', 280, 420, 1) <= 4); assert.ok(sweep('gear', 0, 400, 2) <= 4);
  // rolling a yard off the edge is not a different game from stopping on it
  const edge = total({ stopLat: 149 }) - total({ stopLat: 153, outcome: 'excursion', surface: 'shoulder' }); assert.ok(edge >= 0 && edge < 130, `edge ${edge}`);
});

test('better flying never scores worse', () => {
  const mono = (key, list, extra) => { const t = list.map((v) => total({ ...extra, [key]: v })); for (let i = 1; i < t.length; i++) assert.ok(t[i] <= t[i - 1], `${key} ${list[i]}: ${t}`); };
  mono('sink', [0.2, 1, 2, 3, 5, 8, 12]); mono('lat', [0, 10, 40, 100, 145]); mono('down', [2500, 3000, 4500, 7000, 10000], { stop: 14500 }); mono('down', [2500, 1800, 1000, 100, -400]); mono('bounces', [0, 1, 2, 5]); mono('tyres', [0, 1, 4]); mono('brake', [5, 12, 18, 24]);
});

test('farming does not pay', () => {
  const honest = total({ sink: 3 });
  assert.ok(total({ sink: 0.3, down: 9000, kt: 178, stop: 14500 }) < honest - 250, 'floating to the far end for a soft touchdown');
  assert.equal(total({ stop: 8000 }), total({ stop: 11000 }), 'stopping early earns nothing');
  assert.ok(total({ stop: 6000, brake: 24, tyres: 2 }) < honest - 80, 'locking the brakes');
  assert.ok(total({ sink: 0.5, hardest: 9, bounces: 1 }) < honest - 150, 'kiss, skip, thump');
  const hac = missionById('sts-1');
  assert.ok(total({ hac: 0 }, hac) < total({ hac: 60 }, hac) - 30, 'skipping the turn is not a perfect turn');
  assert.ok(total({ ogs: 0 }) < honest, 'never being on the flight path is not a perfect flight path');
  const grass = scoreRun(landing({ lat: 900, stopLat: 900, surface: 'lakebed', outcome: 'excursion', sink: 0.5 }), missionById('sts-49'), 'pilot'); assert.ok(grass.total < 420 && !grass.medal, `lakebed beside the runway ${grass.total}`);
  const back = scoreRun(landing({ stop: -2000, crab: Math.PI * 0.99 }), M, 'pilot'); assert.equal(back.medal, null); assert.ok(back.total < 420, `wrong way ${back.total}`);
  const near = scoreRun(landing({ down: -300 }), M, 'pilot'); assert.equal(near.medal, null, 'short of the threshold');
});

test('the computer, the beginner assist and the manual speedbrake', () => {
  const r = landing({}); r.autopilotUsed = true;
  const auto = scoreRun(r, M, 'pilot'); assert.equal(auto.medal, null); assert.equal(auto.counts, false); assert.deepEqual(auto.goals, []); assert.equal(auto.stars, 0); assert.equal(auto.why, 'The computer flew part of the way. No stars.'); assert.equal(scoreRun(r, M, 'pilot', { auto: true }).why, 'The computer landed. No stars.');
  const best = { sink: 0.4, down: 2500, kt: 195, lat: 0, stopLat: 0, nose: 1, ogs: 3 };
  const cadet = scoreRun(landing(best), M, 'cadet'); assert.equal(cadet.medal, 'silver'); assert.ok(cadet.total < 850);
  const cdr = scoreRun(landing(best), M, 'commander'); assert.ok(cdr.total >= total(best) && cdr.total < 1000, `${cdr.total}`);
  for (let b = 0, p = [-1, -1, -1]; b <= 1000; b++) { const now = ['cadet', 'pilot', 'commander'].map((a) => assistTotal(b, a)); now.forEach((v, i) => assert.ok(v > p[i] && v <= 1000.0001)); p = now; }
  assert.ok(Math.abs(assistTotal(500, 'commander') / 500 - 1.07) < 0.01, 'about x1.07 for ordinary scores'); assert.ok(assistTotal(800, 'commander') <= 860 && assistTotal(800, 'commander') > 820);
});

test('a crash is worth 0 to 150, more for getting further', () => {
  const crash = (o, td) => { const r = createRecord(); r.outcome = 'crash'; r.crash = { reason: 'TERRAIN', t: 60, x: 0, z: 0, sink: 40, eas: 150, ...o }; if (td) r.td = landing(td).td; r.hardest = td ? td.sink * FT2M : 0; return scoreRun(r, M, 'pilot'); };
  const far = crash({ x: 3000, z: 9000 }), near = crash({ z: 500 }), wheels = crash({ reason: 'HARD_LANDING', z: -800 }, { sink: 15 }), late = crash({ reason: 'NOSE_COLLAPSE', z: -1500 }, { sink: 2 });
  assert.ok(far.total < near.total && near.total < wheels.total && wheels.total < late.total && late.total <= 150, [far, near, wheels, late].map((k) => k.total).join());
  for (const k of [far, near, wheels, late]) { assert.equal(k.medal, null); assert.equal(sums(k), k.total); assert.ok(k.counts); }
  assert.equal(crash({ x: NaN, z: undefined }).total, 0); assert.equal(crash({ x: 9e9, z: 9e9 }).total, 0);
});

test('garbage in, a sane card out', () => {
  const bad = [undefined, null, 0, 'x', [], {}, createRecord(), { outcome: 'landed' }, { outcome: 'landed', td: null, stop: {} }, { outcome: 'landed', td: {} }, { outcome: 'excursion' }, { outcome: 'crash' }, { crash: { reason: null } }, { outcome: 'banana', td: {} }];
  const n = landing({}); for (const k of Object.keys(n.td)) n.td[k] = NaN; n.off = { t: NaN, max: NaN }; n.handsLow = NaN; for (const k of ['hardest', 'ogsErr', 'ogsKtErr', 'hacErr', 'maxEas', 'maxBrakeDecel', 'bounces', 'tireBlown']) n[k] = NaN; n.nose.rate = Infinity; n.stop = { downrange: NaN, lateral: -Infinity }; bad.push(n);
  bad.push({ ...landing({}), nose: null, gear: null, chute: null, stop: null }, { ...landing({}), bounces: -5, tireBlown: 1e9, hardest: -3 });
  for (const r of bad) for (const m of [M, null, undefined, {}, { site: 'mars', runway: 9, start: null, medals: null, weights: 'no' }]) for (const a of ['pilot', 'cadet', 'commander', undefined, 'godmode']) {
    const k = scoreRun(r, m, a); assert.ok(Number.isInteger(k.total) && k.total >= 0 && k.total <= 1000); assert.equal(sums(k), k.total); assert.ok(k.stars >= 0 && k.stars <= 3 && typeof k.why === 'string' && Array.isArray(k.goals));
    assert.ok(!/NaN|undefined|null|Infinity/.test(JSON.stringify([k.items, k.why])), JSON.stringify(k.items));
  }
  assert.equal(scoreRun(createRecord(), M).counts, false, 'an unfinished run is not a result'); assert.equal(scoreRun({ outcome: 'landed' }, M).counts, false);
});

test('every item says what it is, what it was and what would be best', () => {
  const k = (o, m = M) => Object.fromEntries(scoreRun(landing(o), m, 'pilot').items.map((i) => [i.id, [i.label, plain(i.value), plain(i.note)]])), us = k({ down: 2840, kt: 205 });
  assert.deepEqual(Object.values(us).map((i) => i[0]), ['Descent at touchdown', 'Touchdown point', 'Touchdown speed', 'Distance from the center line', 'Lowering the nose', 'Distance from the flight path', 'Runway left']);
  assert.deepEqual(us.sink.slice(1), ['2.0 ft/s', 'Best: under 1 ft/s.']); assert.deepEqual(us.point.slice(1), ['2,840 ft', 'Best: 2,500 ft past the start of the runway.']); assert.deepEqual(us.speed.slice(1), ['205 kt', 'Best: 195 kt.']); assert.match(us.approach[2], /^Best: under \d+ ft on average\.$/);
  assert.match(us.stop[1], /^\d,\d{3} ft$/); assert.equal(us.stop[2], 'Best: at least 2,000 ft, without hard braking above 140 kt.'); assert.match(k({ stop: 15300 }).stop[1], /^\d+ ft past the end$/); assert.equal(k({ outcome: 'excursion', stopLat: 300 }).stop[1], 'None');
  assert.equal(k({}, missionById('sts-90')).speed[2], 'Best: 205 kt.', 'a heavy shuttle touches down faster'); assert.equal(k({ down: -300 }).point[1], '300 ft short');
  for (const o of [{}, { sink: 6.5 }, { nose: 9 }]) assert.ok(!/(ft|\u00b0)\/[a-z]/.test(JSON.stringify(scoreRun(landing(o), M, 'pilot').items)), 'Firefox ends a line after a slash');
});

test('the tire that the mission takes away costs nothing', () => {
  const m = { ...M, failures: ['TIRE_SOFT'] };
  assert.equal(total({ tyres: 1 }, m), total({ tyres: 0 }, m)); assert.ok(total({ tyres: 2 }, m) < total({ tyres: 1 }, m));
});

test('goals are reached by the right landings only', () => {
  const got = (o, m = M, a = 'pilot') => scoreRun(landing(o), m, a).goals;
  assert.ok(got({ sink: 0.8 }).includes('butter')); assert.ok(!got({ sink: 0.8, hardest: 5, bounces: 1 }).includes('butter')); assert.ok(!got({ sink: 0.5, down: -500 }).includes('butter'));
  assert.ok(got({ down: 2540 }).includes('on-the-mark')); assert.ok(!got({ down: 2560 }).includes('on-the-mark'));
  assert.ok(got({}, missionById('sts-8')).includes('night')); assert.ok(!got({}).includes('night'));
  assert.ok(got({ hac: 50 }, missionById('sts-135')).includes('long-way-home')); assert.ok(got({}, M, 'commander').includes('commander'));
  assert.ok(got({}, { ...M, wind: { kt: 12, fromDeg: 240 } }).includes('crosswind')); assert.ok(got({}, missionById('sts-51d')).includes('crosswind'), 'the crosswind mission is one'); assert.ok(!got({}, { ...M, wind: windFor(M.site, M.runway, 5, 8) }).includes('crosswind')); assert.ok(got({}, { ...M, wind: windFor(M.site, M.runway, 5, -9) }).includes('crosswind'));
});

test('beginner assist: the computer can land the shuttle alone, but not for two stars', () => {
  const best = { sink: 1, down: 2500, kt: 195, lat: 0, stopLat: 0, nose: 1.4, ogs: 3 }, off = scoreRun(landing({ ...best, hands: 0 }), M, 'cadet'), on = scoreRun(landing({ ...best, hands: 3 }), M, 'cadet');
  assert.equal(off.stars, 1); assert.equal(off.cap, 'hands'); assert.equal(scoreRun(landing({ ...best, hands: 1 }), M, 'cadet').stars, 1, 'one tap is not flying');
  assert.equal(on.stars, 2); assert.equal(on.total, off.total); const old = landing({ ...best }); delete old.handsLow; assert.equal(scoreRun(old, M, 'cadet').stars, 2, 'old records get the benefit of the doubt');
  assert.equal(scoreRun(landing({ ...best, hands: 0 }), M, 'pilot').stars, 3, 'with the standard assist nobody lands without touching the stick, and nobody asks');
});

test('across the grass and back costs points and stars', () => {
  const clean = scoreRun(landing({}), M), k = scoreRun(landing({ off: { t: 5, max: 40 } }), M), row = k.items.find((i) => i.id === 'off');
  assert.equal(row.label, 'Left the runway'); assert.equal(row.value, '131 ft'); assert.ok(row.points <= -100 && row.points >= -200); assert.equal(k.stars, 1); assert.equal(k.cap, 'off'); assert.equal(k.total, clean.total + row.points);
  const fined = (o) => scoreRun(landing({ off: o }), M).items.find((i) => i.id === 'off').points; assert.ok(fined({ t: 1, max: 1.2 }) <= -60 && fined({ t: 1, max: 1.2 }) > -70, 'about 60 for a wheel in the grass'); assert.ok(fined({ t: 40, max: 900 }) >= -200 && fined({ t: 40, max: 900 }) < -195, 'and no more than 200');
  const graze = scoreRun(landing({ off: { t: 0.2, max: 0.4 } }), M); assert.equal(graze.total, clean.total); assert.equal(graze.cap, ''); assert.equal(scoreRun(landing({ off: { t: 3, max: 0.5 } }), M).cap, 'off');
  const lake = missionById('sts-26'), dust = scoreRun(landing({ off: { t: 5, max: 40 } }), lake).items.find((i) => i.id === 'off'); assert.ok(Math.abs(dust.points - row.points / 2) <= 1, 'the lakebed is kinder');
  const parked = scoreRun(landing({ outcome: 'excursion', stopLat: 300, surface: 'grass', off: { t: 9, max: 60 } }), M); assert.deepEqual(parked.items.filter((i) => ['off', 'excursion'].includes(i.id)).map((i) => i.id), ['excursion'], 'fined once');
  assert.match(scoreRun(landing({ off: { t: 4.2, max: 10.7 } }), M, 'pilot').items.find((i) => i.id === 'off').value, /^35 ft$/);
});

test('a shuttle that stops anywhere is worth more than any crash', () => {
  const worst = [{ outcome: 'excursion', stopLat: 4000, sink: 13, down: -4000, tyres: 4, bounces: 9 }, { outcome: 'excursion', stopLat: 900, down: 9000, kt: 150, sink: 12, nose: 9, ogs: 900 }, { sink: 13, down: 200, kt: 240, lat: 140, stopLat: 149, nose: 9, ogs: 400, gear: 20, tyres: 4, bounces: 5 }];
  let low = 1e9, high = 0; for (const m of MISSIONS) for (const a of ['cadet', 'pilot', 'commander']) { for (const w of worst) low = Math.min(low, scoreRun(landing(w), m, a).total); high = Math.max(high, scoreRun(freeze({ reason: 'NOSE_COLLAPSE', short: -2500, sink: 0.1, rolled: 8 }), m, a).total); }
  assert.ok(low >= 159 && high <= 150, `${low} ${high}`);
});

test('free flight and a start that is closer in never earn a star, and say so', () => {
  const free = scoreRun(landing({}), createFreeFlight({})), p = closer(missionById('sts-1')), near = scoreRun(landing({}), p);
  assert.equal(free.stars, 0); assert.equal(free.why, 'Free flight earns no stars.'); assert.equal(near.stars, 0); assert.equal(near.why, 'This start earns no stars.'); assert.ok(free.counts && near.counts);
  for (const m of [createFreeFlight({ timeOfDay: 0, cross: 12 }), { ...p, wind: { kt: 12, fromDeg: 240 } }]) { const got = scoreRun(landing({}), m, 'commander').goals; for (const id of ['gold', 'commander', 'crosswind', 'night', 'paint']) assert.ok(!got.includes(id), id); assert.ok(got.includes('wheels-stop')); }
});

test('why there is no star: in few words, true for that landing, and none when there is one', () => {
  const why = (o, m = M, a) => scoreRun(landing(o), m, a).why;
  assert.equal(why({}), ''); assert.equal(why({ sink: 9, down: 6500, kt: 235, lat: 120, stopLat: 120 }), 'The first star needs 500 points.'); assert.equal(why({ outcome: 'excursion', stopLat: 300 }), 'The shuttle stopped off the runway. No stars.'); assert.equal(why({ down: -300 }), 'The shuttle touched down off the runway. No stars.');
  assert.equal(why({ stop: -2000, crab: Math.PI * 0.99 }), 'You landed on runway 33. The mission ends on runway 15.'); assert.equal(why({ sink: 9, down: 6500, kt: 235 }, missionById('drill-flare')), `The first star needs ${missionById('drill-flare').medals.bronze} points.`);
  assert.equal(scoreRun(createRecord(), M).why, 'The flight was not finished. No stars.'); assert.equal(scoreRun(freeze({}), M).why, '', 'a crash has a page of its own');
});

test('which points are given, and for what', () => {
  const item = (o, id, m = M, a = 'pilot', opts) => scoreRun(landing(o), m, a, opts).items.find((i) => i.id === id);
  // chute first, then the nose: 140 kt is on time
  const right = { chute: 101, nose: 1.8, noseKt: 138 }; assert.ok(item(right, 'derotate').points > item({ ...right, chute: 108 }, 'derotate').points); assert.ok(!/Yours/.test(item(right, 'derotate').note), 'on time: nothing to say'); assert.match(item({ ...right, noseKt: 125 }, 'derotate').note, /at 140 kt\. Yours was down at 125 kt\.$/); assert.ok(item(right, 'derotate').points / item(right, 'derotate').max > 0.85);
  assert.match(item({ noseKt: 186 }, 'derotate').note, /at 158 kt\. Yours was down at 186 kt\.$/);
  // landing gear: both ends of the window, and the day when early is right
  assert.equal(item({ gear: 1900 }, 'gear'), undefined); assert.equal(item({ gear: 9000 }, 'gear').points, -30); assert.equal(item({ gear: 9000 }, 'gear').label, 'Landing gear early'); assert.equal(item({ gear: 9000 }, 'gear', missionById('special-boards')), undefined); assert.equal(item({ gear: 60 }, 'gear').label, 'Landing gear late');
  // the drill about the speedbrake counts the speed
  const boards = missionById('drill-speed'), full = item({ hold: 17 }, 'hold', boards), loose = item({ hold: 24 }, 'hold', boards); assert.equal(full.max, 190); assert.ok(full.points > 175, `${full.points}: the 38 knots it starts with are not your fault`); assert.ok(loose.points < 90); assert.equal(item({}, 'hold'), undefined);
});

test('three stars are for a landing without damage: every limit, and its reason', () => {
  const good = { sink: 1.5, down: 2500, kt: 195, lat: 0, stopLat: 0, nose: 1.4, ogs: 3 }, kit = { ...M, medals: { bronze: 100, silver: 150, gold: 200 } }, k = (o, m = kit, a = 'pilot') => scoreRun(landing({ ...good, ...o }), m, a), cap = (o, stars, code = '') => { const c = k(o); assert.equal(c.stars, stars, JSON.stringify(o)); assert.equal(c.cap, code, JSON.stringify(o)); };
  cap({}, 3); cap({ sink: 5.9 }, 3); cap({ sink: 6.1 }, 2, 'hard'); cap({ sink: 9.5 }, 2, 'hard'); cap({ sink: 9.7 }, 1, 'hard'); cap({ sink: 1, hardest: 9.7, bounces: 1 }, 1, 'hard');
  cap({ bounces: 1 }, 3); cap({ bounces: 2 }, 2, 'bounce'); cap({ bounces: 3 }, 1, 'bounce'); cap({ tail: 0.05, tailPitch: 15 }, 2, 'tail'); cap({ tail: 0.0005 }, 3); cap({ tyres: 1, why: { sink: 1 } }, 3); cap({ tyres: 2, why: { sink: 2 } }, 1, 'tyre');
  cap({ tyres: 2, why: { fault: 1, sink: 1 } }, 3); cap({ tyres: 3, why: { fault: 1, brakes: 2 } }, 1, 'tyre');
  // The strictest reason speaks, and a limit that does not matter says nothing.
  cap({ sink: 6.5, bounces: 3 }, 1, 'bounce'); const low = scoreRun(landing({ sink: 6.5, down: 5200, kt: 215, lat: 60 }), M); assert.ok(low.stars < 2 && low.cap === '');
  // The mission's own tire: the flight can still have three stars.
  const soft = { ...missionById('sts-51d'), failures: ['TIRE_SOFT'] }, c = k({ tyres: 1, why: { fault: 1 } }, soft); assert.equal(c.stars, 3); assert.equal(c.total, k({}, soft).total); assert.equal(c.items.find((i) => i.id === 'tyre').note, 'This failure belongs to the mission and costs no points.');
});

const BEST = { sink: 1.5, down: 2500, kt: 195, lat: 0, stopLat: 0, nose: 1.4, ogs: 3, hac: 60 };
test('the turn is what a long mission is for: who leaves it out loses a star', () => {
  const k = (id, o, a = 'pilot') => scoreRun(landing({ ...BEST, kt: missionById(id).massKg > 99800 ? 205 : 195, ...o }), missionById(id), a);
  for (const [id, cap] of [['drill-hac', 'bronze'], ['sts-1', 'silver'], ['sts-3', 'silver'], ['sts-135', 'silver']]) {
    assert.equal(k(id, {}).medal, 'gold', id); assert.equal(k(id, { hac: SCORING.hacCut - 10 }).cap, '', `${id}: shaky, but flown`);
    for (const hac of [SCORING.hacCut + 10, 0]) { const c = k(id, { hac }); assert.equal(c.medal, cap, `${id} ${hac}: ${c.total}`); assert.equal(c.cap, 'turn'); }
  }
  assert.equal(k('sts-41b', { hac: 0 }).medal, 'gold', 'no turn, nothing to leave out');
});
test('a speedbrake that is stuck is nobody\'s bad work', () => {
  const m = missionById('special-boards'), row = (o, x = m) => scoreRun(landing({ ...BEST, ...o }), x).items.find((i) => i.id === 'approach'); assert.ok(m.failures.some((x) => (x.code || x) === 'SB_STUCK'));
  assert.equal(row({ peak: 385 }).points, row({ peak: 300 }).points); assert.ok(!/top speed/.test(row({ peak: 385 }).note), row({ peak: 385 }).note); assert.ok(row({ peak: 385 }, { ...m, failures: [] }).points < row({ peak: 300 }, { ...m, failures: [] }).points - 30); assert.match(row({ peak: 385 }, { ...m, failures: [] }).note, /A top speed of 385 kt cost points/);
});
test('beside the center line: one star at best from 100 ft', () => {
  const easy = { ...M, medals: { bronze: 100, silver: 150, gold: 200 } }, k = (lat, o = {}) => scoreRun(landing({ ...BEST, lat, ...o }), easy);
  for (const side of [1, -1]) { assert.equal(k(99 * side).stars, 3); assert.equal(k(120 * side).stars, 1); assert.equal(k(120 * side).cap, 'side'); }
  assert.equal(k(0, { stopLat: 120 }).stars, 3, 'the rule is about the touchdown');
});
test('landing in a crosswind: whoever does not steer after the touchdown loses points and a star', () => {
  const m = missionById('sts-51d'), k = (stopLat, x = m) => scoreRun(landing({ ...BEST, sink: 2.7, nose: 1.8, ogs: 20, lat: 2, stopLat, stop: 12500 }), x), left = k(150), right = k(-150), steered = k(21), before = { ...m, weights: undefined, centreTouchShare: undefined };
  assert.equal(weightsFor(m).centre, 200); assert.equal(left.medal, 'silver'); assert.ok(steered.total >= 880 && steered.medal === 'gold', `${steered.total}`); assert.equal(k(150, before).medal, 'gold', 'which is what this is about'); assert.ok(steered.total - left.total >= 85, `${steered.total} ${left.total}`);
  for (const side of [left, right]) assert.ok(strayed(side.facts)); for (const assist of ['pilot', 'commander']) { const c = scoreRun(landing({ ...BEST, sink: 1, lat: 2, stopLat: 150, stop: 12500 }), m, assist); assert.equal(c.stars, 2, `${assist}: ${c.total}`); assert.equal(c.cap, 'strayed'); }
  assert.ok(!strayed(k(45).facts), 'fifty feet are nobody\'s business'); assert.equal(left.items.find((i) => i.id === 'centre').value, '150 ft');
});
test('the drill about the speedbrake: the points are for whoever moved it', () => {
  const m = missionById('drill-speed'), best = { sink: 1, down: 2500, kt: 195, lat: 0, stopLat: 0, nose: 1.4, ogs: 3, hold: 17 }, k = (hand) => scoreRun(landing({ ...best, hand }), m), row = (hand) => k(hand).items.find((i) => i.id === 'hold');
  assert.equal(row(0).points, 0); assert.match(row(0).note, /The computer moved the speedbrake, so it earns no points\.$/); assert.equal(k(0).stars, 1); assert.equal(k(0).cap, 'idle'); assert.equal(row(0.05).points, 0);
  assert.equal(row(0.6).points, row(1).points); assert.ok(row(1).points > 175); assert.equal(k(1).medal, 'gold'); assert.ok(row(0.35).points > 60 && row(0.35).points < 130); assert.match(row(0.35).note, /Only 50% counts, because the computer moved the speedbrake for part of it\.$/);
  const old = landing({ ...best }); delete old.ogsHand; assert.equal(scoreRun(old, m).total, k(1).total, 'records from before this was measured'); assert.equal(scoreRun(landing({ hand: 0 }), M).total, total({}), 'everywhere else the computer may keep them');
});

test('the notes say what the record has, and no more', () => {
  const item = (o, id, m = M, opts) => scoreRun(landing(o), m, 'pilot', opts).items.find((i) => i.id === id), note = (o, id, m, opts) => item(o, id, m, opts).note;
  // a long landing costs points for the descent, the speed and the nose as well, and they say so
  for (const id of ['sink', 'speed', 'derotate']) { assert.match(note({ down: 8200, stop: 14000 }, id), /Only \d+% counts, because you touched down too late\.$/, id); assert.ok(!/counts/.test(note({}, id)), id); } assert.match(note({ down: 100 }, 'sink'), /because you touched down too early/);
  // the tires: by cause, and both when nobody knows
  assert.match(note({ tyres: 1, why: { sink: 1 } }, 'tyre'), /The cause was the hard touchdown\.$/); assert.match(note({ tyres: 1, why: { brakes: 1 } }, 'tyre'), /The cause was braking hard above 140 kt\.$/); assert.match(note({ tyres: 1 }, 'tyre'), /can cause it\.$/); assert.equal(item({ tail: 0.05, tailPitch: 14.9 }, 'tail').value, '14.9\u00b0');
  // the brakes: full pedal below 140 is what they are for
  assert.equal(item({ brake: 24 }, 'stop').points, item({}, 'stop').points); assert.ok(item({ brakeFast: 3 }, 'stop').points < item({}, 'stop').points);
  // beside the flight path counts like above or below it, and the larger of the two is shown
  assert.ok(item({ ogs: 10, ogsX: 60 }, 'approach').points < item({ ogs: 10 }, 'approach').points - 25); assert.equal(item({ ogs: 45 }, 'approach').value, '148 ft'); assert.equal(item({ ogs: 10, ogsX: 60 }, 'approach').value, '197 ft');
  assert.match(note({ hac: 0 }, 'approach', missionById('sts-1')), /The turn was not flown\.$/); assert.match(note({ hac: 60 }, 'approach', missionById('sts-1')), /In the turn it was 197 ft, best: under \d+ ft\.$/);
  // A recorder from before all this: no claims, no NaN, and the points of a good landing are what they were.
  const old = landing({}); for (const key of ['ogsXErr', 'ogsHand', 'brakeFast', 'tyreWhy', 'tailPitch', 'tailTouch', 'skipHigh']) delete old[key]; assert.equal(scoreRun(old, M).total, total({})); assert.ok(!/NaN|undefined/.test(JSON.stringify(scoreRun(old, M).items)));
});

test('the wrong runway gets its name', () => {
  const back = scoreRun(landing({ stop: -2000, crab: Math.PI * 0.99 }), M); assert.equal(back.facts.landedOn, '33'); assert.match(back.items.find((i) => i.id === 'wrongway').value, /Runway 33/);
  // Edwards: down on the lakebed beside the concrete, in the direction of 17
  const m = missionById('sts-49'), own = SITES.edw.runways['22'], other = SITES.edw.runways['17'], at = (d) => { const g = worldToGeo(SITES.edw, other, 5, -d); return geoToWorld(SITES.edw, own, g.e, g.n, {}); }, a = at(2500), b = at(9000);
  const r = landing({}); r.outcome = 'excursion'; r.td.lateral = a.x; r.td.downrange = -a.z; r.stop.lateral = b.x; r.stop.downrange = -b.z; const k = scoreRun(r, m); assert.equal(k.facts.landedOn, '17'); assert.equal(k.why, 'You landed on runway 17. The mission ends on runway 22.'); assert.equal(k.stars, 0);
  assert.equal(scoreRun(landing({ lat: 300, stopLat: 300, outcome: 'excursion' }), M).facts.landedOn, null, 'grass has no number');
});
