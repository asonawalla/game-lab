import test from 'node:test';
import assert from 'node:assert/strict';
import { createProgress, mergeSaves, sanitise, defaultSettings, settingsFor, SETTINGS_SCHEMA, SAVE_KEY, SAVE_VERSION, dayNumber } from '../src/game/progress.js';
import { GOALS } from '../src/game/goals.js';
import { MISSIONS, missionById, createFreeFlight, flownFrom } from '../src/game/missions.js';
import { dailyMission } from '../src/game/daily.js';
import { scoreRun } from '../src/game/scoring.js';
import { createControls, createRecord } from '../src/shared/state.js';
import { makeRng } from '../src/shared/rng.js';
import { landing } from './content.fixtures.mjs';
import { Sim, DT } from '../src/sim/sim.js';
import { HumanPilot } from './pilots.mjs';

const mem = (init = {}) => { const m = new Map(Object.entries(init)); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => m.delete(k) }; };
const M = missionById('sts-41b');
const crashRec = (reason = 'WATER') => { const r = createRecord(); r.outcome = 'crash'; r.crash = { reason, t: 50, x: 0, z: 900, sink: 20, eas: 140 }; return r; };
const fly = (p, m = M, o = {}, assist = 'pilot', date = '2026-12-22') => { const rec = o.crash ? crashRec(o.crash) : landing(o); const card = scoreRun(rec, m, assist); return { card, news: p.recordRun({ mission: m, card, assist, date, seconds: 120 }) }; };

test('the records survive a reload', () => {
  const s = mem(), p = createProgress(s); assert.equal(p.loadedFrom, 'new'); const { card, news } = fly(p);
  assert.deepEqual(Object.keys(news), ['goals']); assert.ok(p.data.stats.runs === 1 && p.stars === card.stars && card.stars >= 2); assert.deepEqual(news.goals.find((g) => g.id === 'wheels-stop'), { id: 'wheels-stop', text: 'Land on the runway.' }); assert.ok(p.goals().find((g) => g.id === 'wheels-stop').done);
  p.setSetting('quality', 'high'); p.setFree({ site: 'wsh', runway: '23' });
  const q = createProgress(s); assert.equal(q.loadedFrom, 'main'); assert.equal(q.best(M.id).total, card.total); assert.equal(q.settings.quality, 'high'); assert.equal(q.data.free.site, 'wsh'); assert.equal(q.history(M.id).length, 1); assert.deepEqual(q.data, p.data);
  assert.ok(Math.abs(q.history(M.id)[0].downrange - 2600 * 0.3048) < 1); assert.equal(q.allTouchdowns()[0].missionId, M.id);
  fly(q, M, { sink: 5 }); assert.equal(q.best(M.id).total, card.total, 'best only goes up');
});

test('the same card is booked once', () => { const p = createProgress(mem()), { card, news } = fly(p); assert.equal(p.recordRun({ mission: M, card, date: '2026-12-22' }), news); assert.equal(p.data.stats.runs, 1); });

test('nothing in storage can break it', () => {
  const junk = ['', '{', 'null', '[]', '42', '"hi"', '{"version":"x"}', '{"version":1,"missions":7,"stats":[],"settings":null}', '{"version":999,"missions":{"sts-1":{"best":700,"medal":2}}}',
    '{"missions":{"__proto__":{"best":5},"constructor":{},"sts-1":{"best":1e999,"medal":-4,"history":[[1,2],null,"x",[1,2,3,4,5,6,"7"],[1,2,3,4,5,6,7]]}}}', '{"version":1,"daily":{"last":"2026-99-99","streak":50,"days":{"x":1,"2026-01-01":null}},"achievements":{"butter":true}}', '{"stats":{"runs":"many","sites":null,"softestFtS":"NaN"},"free":3}'];
  for (const j of junk) {
    const s = mem({ [SAVE_KEY]: j }), p = createProgress(s); assert.deepEqual(sanitise(p.data), p.data, j); assert.equal(({}).best, undefined);
    fly(p); assert.equal(p.best(M.id).runs, 1, j); assert.ok(p.stars >= 0 && p.nextMission()); assert.ok(!/null/.test(JSON.stringify(p.data.missions))); assert.equal(createProgress(s).data.stats.runs, p.data.stats.runs);
  }
  const future = mem({ [SAVE_KEY]: junk[8] }); assert.equal(createProgress(future).best('sts-1').total, 700); assert.ok(future.m.has(`${SAVE_KEY}.v999`), 'a newer save is kept safe');
  const hurt = mem({ [SAVE_KEY]: '{oops' }); assert.equal(createProgress(hurt).loadedFrom, 'broken'); assert.equal(hurt.m.get(`${SAVE_KEY}.broken`), '{oops');
});

test('a broken save falls back to the backup from the session before', () => {
  const s = mem(); fly(createProgress(s)); fly(createProgress(s)); s.setItem(SAVE_KEY, '{"version":1,"missi');
  const p = createProgress(s); assert.equal(p.loadedFrom, 'backup'); assert.equal(p.data.stats.runs, 1);
});

test('storage that is missing, throwing or full never stops play', () => {
  const boom = () => { throw new Error('denied'); };
  for (const s of [null, { getItem: boom, setItem: boom, removeItem: boom }, { getItem: () => null, setItem: boom, removeItem: () => {} }, {}]) { const p = createProgress(s); fly(p); assert.ok(p.best(M.id).total > 0); assert.equal(p.persistent, false); assert.equal(p.data.stats.runs, 1); p.setSetting('muted', true); assert.equal(p.settings.muted, true); }
  let room = 0; const full = mem({ [SAVE_KEY]: '{"version":1}' }); const set = full.setItem; full.setItem = (k, v) => { if (k === SAVE_KEY && room++ < 1) throw new Error('QuotaExceededError'); set(k, v); };
  const p = createProgress(full); fly(p); assert.equal(p.persistent, true); assert.equal(JSON.parse(full.m.get(SAVE_KEY)).stats.runs, 1);
});

test('a storage that keeps nothing is found out before the first landing, not after it', () => {
  const boom = () => { throw new Error('denied'); }, left = [];
  assert.equal(createProgress({ getItem: () => null, setItem: boom, removeItem: () => {} }).persistent, false, 'a private window: reads fine, throws on the first write'); assert.equal(createProgress({ getItem: () => null, setItem: () => {}, removeItem: () => {} }).persistent, false, 'takes everything and keeps nothing');
  const s = mem(), p = createProgress(s); assert.equal(p.persistent, true); left.push(...s.m.keys()); assert.deepEqual(left, [], 'and the test leaves nothing behind');
  let full = true; const tight = mem(), set = tight.setItem; tight.setItem = (k, v) => { if (full) throw new Error('QuotaExceededError'); set(k, v); }; const q = createProgress(tight); assert.equal(q.persistent, false); full = false; fly(q); assert.equal(q.persistent, true, 'room again');
});

test('an unversioned save migrates and its totals are rebuilt', () => {
  const p = createProgress(mem({ [SAVE_KEY]: JSON.stringify({ missions: { 'sts-1': { best: 800, medal: 2, runs: 9, landings: 6, crashes: 3 } } }) }));
  assert.equal(p.data.version, SAVE_VERSION); assert.equal(p.data.stats.runs, 9); assert.equal(p.data.stats.landings, 6); assert.equal(p.stars, 2);
});

test('settings are validated and keep their identity', () => {
  const p = createProgress(mem()), ref = p.settings; assert.deepEqual({ ...ref }, defaultSettings());
  p.setSetting('volMaster', 7); assert.equal(p.settings.volMaster, 1); p.setSetting('assist', 'god'); assert.equal(p.settings.assist, 'pilot'); p.setSetting('hudBrightness', NaN); assert.equal(p.settings.hudBrightness, 1); assert.equal(p.setSetting('nope', 1), undefined);
  fly(p); p.reset(); assert.equal(p.settings, ref); assert.equal(p.settings.volMaster, 1); assert.equal(p.data.stats.runs, 0);
  for (const s of SETTINGS_SCHEMA) { assert.ok(s.label && s.group); if (s.type === 'choice') assert.ok(s.options.some((o) => o[0] === s.def)); if (s.type === 'range') assert.ok(s.def >= s.min && s.def <= s.max); }
});

test('stick and mouse have their own way round, off by default', () => {
  const row = SETTINGS_SCHEMA.find((s) => s.key === 'invertStick'); assert.deepEqual([row.type, row.def, row.group, row.label], ['bool', false, 'Flying', 'Reverse the stick']);
  const s = mem({ [SAVE_KEY]: '{"version":1,"settings":{"invertPitch":true,"invertStick":"yes"}}' }), p = createProgress(s); assert.equal(p.settings.invertStick, false); assert.equal(p.settings.invertPitch, true, 'the keys keep theirs');
  assert.equal(p.setSetting('invertStick', true), true); p.reset(); assert.equal(p.settings.invertStick, true, 'a reset is about the records'); assert.equal(createProgress(s).settings.invertStick, true);
});

test('ten dives into the ground open no mission; a real try does, however it ends', () => {
  const dive = (id, hand) => { const m = missionById(id), sim = new Sim(m, { seed: 3, assist: 'pilot' }), c = createControls(); while (!sim.over) { c.pitch = hand(sim.state); sim.step(c); } return { m, card: scoreRun(sim.record, m, 'pilot'), record: sim.record }; };
  const p = createProgress(mem()), book = ({ m, card }) => p.recordRun({ mission: m, card, date: '2026-12-22', seconds: 9 }), before = MISSIONS.filter((m) => p.isUnlocked(m.id)).length;
  for (let i = 0; i < 10; i++) { const f = dive('drill-flare', () => -1); assert.equal(f.record.outcome, 'crash'); assert.ok(f.record.crash.t < 15 && f.card.total < 25, `${f.card.total} points after ${f.record.crash.t.toFixed(0)} s`); book(f); }
  assert.equal(p.unlockCredit, 0); assert.equal(p.data.stats.runs, 0); assert.equal(p.data.stats.crashes, 0); assert.equal(p.data.stats.abandoned, 10); assert.equal(p.best('drill-flare').runs, 10); assert.equal(MISSIONS.filter((m) => p.isUnlocked(m.id)).length, before);
  for (let i = 0; i < 2; i++) book(dive('drill-flare', (s) => (s.radAlt < 900 * 0.3048 ? 1 : 0))); assert.equal(p.data.stats.runs, 2); assert.equal(p.unlockCredit, 1, 'too late, but a try');
  for (let i = 0; i < 48; i++) fly(p, M, { crash: 'TERRAIN' }); assert.equal(p.data.stats.crashes, 50); assert.equal(p.unlockCredit, 25);
  // Beginners who try and fail are not taken for people who do not.
  let n = 0, real = 0; const q = createProgress(mem()); for (let seed = 1; seed <= 12; seed++) { const m = missionById('drill-flare'), sim = new Sim(m, { seed, assist: 'pilot' }), c = createControls(), pilot = new HumanPilot('novice', seed * 7919 + 13); while (!sim.over) { pilot.step(DT, sim.state, c); sim.step(c); } q.recordRun({ mission: m, card: scoreRun(sim.record, m, 'pilot'), date: '2026-12-22' }); n++; } real = q.data.stats.runs; assert.ok(real >= n - 1, `${real} of ${n} count`);
});

test('nobody gets stuck: crashes open missions too, one step at a time', () => {
  const p = createProgress(mem()); assert.ok(MISSIONS.filter((m) => p.isUnlocked(m.id)).length >= 5); assert.ok(p.isUnlocked('free') && p.isUnlocked('daily-2026-12-22'));
  const need = MISSIONS.find((m) => m.unlock.credit > 0); assert.deepEqual(p.lock(need.id), { stars: 2, flights: 4 }); assert.equal(p.lock(M.id), null); assert.equal(p.lock('free'), null);
  let n = 0, open = 5, gap = 0, worst = 0; while (!MISSIONS.every((m) => p.isUnlocked(m.id))) { fly(p, M, { crash: 'TERRAIN' }); gap++; const now = MISSIONS.filter((m) => p.isUnlocked(m.id)).length; if (now > open) { worst = Math.max(worst, gap); gap = 0; open = now; } if (++n > 80) break; } assert.ok(n <= 60 && worst <= 8, `${n} crashes, ${worst} without a new mission`);
  const r = createProgress(mem()); r.setSetting('unlockAll', true); assert.equal(r.lock(need.id), null); assert.ok(MISSIONS.every((m) => r.isUnlocked(m.id)));
});

test('what a locked mission says is exactly what opens it', () => {
  for (const m of MISSIONS.filter((x) => x.unlock.credit > 0)) for (const flown of [0, 1, 2, 5]) {
    const p = createProgress(mem()); for (let i = 0; i < flown; i++) fly(p, M, { crash: 'TERRAIN' }); const lock = p.lock(m.id); if (!lock) continue; assert.equal(lock.stars, m.unlock.credit - p.unlockCredit);
    for (let i = 1; i <= lock.flights; i++) { assert.ok(p.lock(m.id), `${m.id} after ${i - 1} of ${lock.flights}`); fly(p, M, { crash: 'TERRAIN' }); } assert.equal(p.lock(m.id), null, m.id);
  }
});

/** Somebody who gets one star or two when it goes well, and tries a mission up to three times before moving on. */
function career(seed) {
  const p = createProgress(mem()), rng = makeRng(seed), gaps = [], open = () => MISSIONS.filter((m) => p.isUnlocked(m.id)).length; let was = open(); let tries = 0, last = '', since = 0, finale = 0, runs = 0;
  while (!finale && runs < 80) {
    let id = p.nextMission(); if (last && tries < 3 && !p.best(last).medal) id = last; else if (id === last) id = (MISSIONS.find((m) => m.id !== last && p.isUnlocked(m.id) && !p.best(m.id).medal) || MISSIONS.find((m) => m.id !== last && p.isUnlocked(m.id))).id;
    tries = id === last ? tries + 1 : 1; last = id; runs++; since++;
    const m = missionById(id), luck = rng(), kt = m.massKg > 99800 ? 205 : 195, o = luck < 0.4 ? { crash: 'HARD_LANDING' } : luck < 0.72 ? { sink: 5.2, down: 3600, kt: kt + 11, lat: 25, ogs: 45, hac: 300, peak: 320 } : { sink: 3.4, down: 3100, kt: kt + 5, lat: 12, ogs: 25, hac: 150 };
    fly(p, m, o); if (open() > was) { was = open(); gaps.push(since); since = 0; if (p.isUnlocked('sts-135')) finale = runs; }
  }
  return { p, gaps, finale };
}
test('the list opens step by step: something new every flight or three, the last mission after about twenty', () => {
  const ends = [], gaps = []; for (let s = 1; s <= 40; s++) { const c = career(s); ends.push(c.finale); gaps.push(...c.gaps); }
  const mid = (a, q) => a.slice().sort((x, y) => x - y)[Math.floor(a.length * q)], mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  assert.ok(mid(ends, 0.5) >= 18 && mid(ends, 0.5) <= 30, `finale after ${mid(ends, 0.5)}`); assert.ok(mid(ends, 0.05) >= 14 && mid(ends, 0.95) <= 36, `${mid(ends, 0.05)}..${mid(ends, 0.95)}`); assert.ok(mean > 1 && mean < 3 && mid(gaps, 0.95) <= 5, `news every ${mean.toFixed(1)} flights`);
});

/** The plain rule, for somebody who never gets stuck: the first open one without a star, then the one with the fewest. */
const inOrder = (p) => { const open = MISSIONS.filter((m) => p.isUnlocked(m.id)); return (open.find((m) => !p.best(m.id).medal) || open.slice().sort((a, b) => p.best(a.id).stars - p.best(b.id).stars)[0]).id; };
test('what comes next: in order as long as it goes, another mission after three tries, the lowest score at the end', () => {
  const p = createProgress(mem()), [a, b, c] = MISSIONS, bad = { crash: 'HARD_LANDING' }, open = () => MISSIONS.filter((m) => p.isUnlocked(m.id)); assert.equal(p.nextMission(), a.id);
  for (let i = 0; i < 2; i++) { fly(p, a, bad); assert.equal(p.nextMission(), a.id, `${i + 1} tries are not stuck`); } fly(p, a, bad); assert.equal(p.nextMission(), b.id, 'never flown');
  fly(p, b, bad); assert.equal(p.nextMission(), c.id, 'the next one never flown'); fly(p, c, {}); const seen = new Set();
  for (let i = 0; i < 60; i++) { const id = p.nextMission(), left = open().filter((m) => p.best(m.id).medal !== 'gold'), runs = (x) => p.best(x).runs; assert.ok(p.isUnlocked(id) && left.some((m) => m.id === id)); assert.equal(runs(id), Math.min(...left.map((m) => runs(m.id))), id); seen.add(id); fly(p, missionById(id), bad); }
  assert.ok(MISSIONS.every((m) => p.best(m.id).medal === 'gold' || seen.has(m.id)), 'everything has its turn');
  // A star at last, and the list goes on where it was.
  fly(p, a, {}); assert.ok(p.best(a.id).medal); const q = createProgress(mem()); for (let i = 0; i < 3; i++) fly(q, a, bad); fly(q, a, {}); assert.equal(q.nextMission(), b.id);
  // Three stars everywhere: the lowest best score, not the first in the list.
  const g = createProgress(mem()); g.setSetting('unlockAll', true); const best = { sink: 1, down: 2500, lat: 0, stopLat: 0, nose: 1.4, ogs: 3, hac: 40, hold: 17 }, flat = missionById('sts-3');
  for (const m of MISSIONS) fly(g, m, { ...best, kt: m.massKg > 99800 ? 205 : 195, ...(m === flat && { sink: 2.9, ogs: 25, down: 2900 }) }); assert.ok(MISSIONS.every((m) => g.best(m.id).medal === 'gold')); assert.equal(g.nextMission(), flat.id); assert.equal(g.best(flat.id).total, Math.min(...MISSIONS.map((m) => g.best(m.id).total)));
});
test('who has no trouble gets the missions in the order it always did', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const p = createProgress(mem()), rng = makeRng(seed); let tries = 0;
    for (let i = 0; i < 60 && !MISSIONS.every((x) => p.best(x.id).medal === 'gold'); i++) { const id = p.nextMission(), m = missionById(id); assert.equal(id, inOrder(p), `seed ${seed} flight ${i}`); const ok = tries === 2 || rng() < 0.6; tries = ok ? 0 : tries + 1; fly(p, m, ok ? { kt: m.massKg > 99800 ? 205 : 195, sink: 2 + rng() * 3.5, hac: 90, hold: 17 } : { crash: 'HARD_LANDING' }); if (ok) assert.ok(p.best(id).medal, id); }
  }
});

test('what somebody has flown before stays open', () => {
  const p = createProgress(mem({ [SAVE_KEY]: JSON.stringify({ version: 1, missions: { 'sts-135': { best: 90, medal: 0, runs: 1, crashes: 1 } }, stats: { runs: 1 } }) }));
  assert.ok(p.isUnlocked('sts-135')); assert.equal(p.lock('sts-135'), null); assert.ok(!p.isUnlocked('special-roulette'));
});

test('flights of the computer and unfinished ones leave no trace in the records', () => {
  const p = createProgress(mem()), rec = landing({}); rec.autopilotUsed = true; p.recordRun({ mission: M, card: scoreRun(rec, M), date: '2026-12-22' });
  assert.equal(p.data.stats.runs, 0); assert.equal(p.stars, 0); assert.equal(p.data.last, ''); assert.equal(p.data.stats.autoRuns, 1); assert.deepEqual(p.data.achievements, {});
  for (const run of [{ mission: M, card: scoreRun(createRecord(), M) }, undefined, { mission: { id: '__proto__' }, card: { total: 5, counts: true } }]) assert.deepEqual(p.recordRun(run), { goals: [] }); assert.equal(p.data.stats.runs, 0); assert.deepEqual(p.data.missions, {});
});

test('the daily mission: a best score for each day, stars that open missions, and only the last sixty days', () => {
  const p = createProgress(mem()), go = (d, today = d, o) => fly(p, dailyMission(d), o, 'pilot', today).card.total;
  const first = go('2026-12-20'); go('2026-12-20', '2026-12-20', { crash: 'TERRAIN' }); assert.equal(p.bestDaily('2026-12-20').total, first); go('2026-12-21', '2026-12-21', { crash: 'TERRAIN' }); go('2026-12-19', '2026-12-22'); assert.equal(p.data.daily.flown, 3); assert.equal(p.bestDaily('2026-12-20').stars, 2); assert.ok(p.bestDaily('2026-12-20').total > 0); assert.equal(p.bestDaily('2026-12-18').total, 0); assert.equal(p.stars, 2 + p.bestDaily('2026-12-19').stars); assert.equal(p.unlockCredit, p.stars + 2, 'and four flights');
  for (let i = 0; i < 90; i++) go(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)); assert.ok(Object.keys(p.data.daily.days).length <= 60); assert.ok(p.data.achievements.week); assert.ok(Number.isNaN(dayNumber('2026-02-31')));
});

test('good landings everywhere: all the stars, and the goals that go with them', () => {
  const p = createProgress(mem());
  for (const m of MISSIONS) { const { card } = fly(p, m, { sink: 0.9, down: 2500, kt: m.massKg > 99800 ? 205 : 195, lat: 2, stopLat: 2, nose: 1.4, ogs: 8, hac: 40, peak: 300 }); assert.equal(card.stars, 3, m.id); }
  assert.equal(p.stars, MISSIONS.length * 3); for (const id of ['school', 'logbook', 'specials', 'three-sites', 'every-star']) assert.ok(p.data.achievements[id], id);
});

test('free flight and a start that is closer in count as flights, and earn nothing', () => {
  const p = createProgress(mem()); fly(p); fly(p); const before = JSON.parse(JSON.stringify(p.data)), stars = p.stars, credit = p.unlockCredit;
  const best = { sink: 1.2, down: 2520, kt: 195, lat: 1, stopLat: 1, nose: 1.4, ogs: 3, peak: 300 }, full = missionById('sts-1');
  for (const m of [createFreeFlight({ timeOfDay: 0, cross: 12 }), flownFrom(full, 'final'), flownFrom(missionById('sts-135'), 'final')]) for (const o of [best, { crash: 'WATER' }]) fly(p, m, o, 'commander');
  assert.equal(p.stars, stars); for (const id of ['sts-1', 'sts-135', M.id]) assert.deepEqual(p.data.missions[id], before.missions[id], id); assert.equal(p.best('practice').total, 0); assert.equal(p.data.missions.free.best, 0); assert.equal(p.data.stats.bestTotal, before.stats.bestTotal);
  for (const id of ['gold', 'commander', 'crosswind', 'night', 'paint']) assert.equal(p.data.achievements[id], before.achievements[id], id);
  assert.equal(p.data.stats.runs, 8); assert.equal(p.data.stats.landings, 5); assert.equal(p.history('free').length, 3); assert.equal(p.unlockCredit, credit + 3, 'turning up counts');
});

test('a landing of the beginner assist alone: one star, and no goal that is for flying', () => {
  const m = missionById('sts-8'), book = { sink: 2.5, down: 2510, kt: 195, lat: 1, stopLat: 1, nose: 1.4, ogs: 5 }, soft = { ...book, sink: 0.6 }, SKILL = ['butter', 'on-the-mark', 'paint', 'by-the-book', 'gold', 'commander', 'crosswind', 'night'];
  for (const o of [book, soft]) {
    const p = createProgress(mem()), { card, news } = fly(p, m, { ...o, hands: 1 }, 'cadet'); assert.equal(card.stars, 1); assert.deepEqual(card.goals.filter((id) => SKILL.includes(id)), []); assert.ok(news.goals.some((g) => g.id === 'wheels-stop')); assert.equal(p.data.stats.softestFtS, null); assert.ok(!p.data.achievements.paint);
    const on = fly(createProgress(mem()), m, { ...o, hands: 3 }, 'cadet').card; assert.equal(on.stars, 2); assert.ok(['on-the-mark', 'paint', 'night'].every((id) => on.goals.includes(id)) && (o !== soft || on.goals.includes('butter')), on.goals.join()); assert.equal(on.total, card.total);
  }
});

test('touchdown history stays small', () => {
  const s = mem(), p = createProgress(s); for (const m of MISSIONS) for (let i = 0; i < 45; i++) fly(p, m, { down: 2000 + i * 10 });
  for (const m of MISSIONS) assert.equal(p.history(m.id).length, 30); const size = s.m.get(SAVE_KEY).length; assert.ok(size < 40000, `${size} bytes`);
});

test('goals: about twenty, each with one sentence of its own, and the one from an old save stays reached', () => {
  assert.ok(GOALS.length >= 18 && GOALS.length <= 22, `${GOALS.length}`); assert.equal(new Set(GOALS.map((g) => g.id)).size, GOALS.length); assert.equal(new Set(GOALS.map((g) => g.text)).size, GOALS.length);
  const fresh = createProgress(mem()).goals(); assert.equal(fresh.length, GOALS.length); assert.ok(fresh.every((g) => g.done === false && Object.keys(g).join() === 'id,text,done'));
  const p = createProgress(mem({ [SAVE_KEY]: JSON.stringify({ version: 1, achievements: { butter: '2026-12-01', lagoon: '2026-12-02', kangaroo: '2026-12-02' } }) })); assert.deepEqual(p.goals().filter((g) => g.done).map((g) => g.id), ['butter']); assert.equal(p.data.achievements.lagoon, '2026-12-02', 'what is no goal any more is kept in the save');
  assert.ok(!fly(p, M, { sink: 0.8 }).news.goals.some((g) => g.id === 'butter'), 'reached once'); for (let i = 0; i < 24; i++) fly(p, M, { crash: 'WATER' }); assert.ok(!p.data.achievements.regular, 'nothing for crashing');
});

// --- Two tabs -----------------------------------------------------------------------------------------------------------------------
test('two open tabs: nothing earned in one is lost to the other', () => {
  const s = mem(), a = createProgress(s), b = createProgress(s), day = '2026-12-22', m2 = missionById('sts-26');
  fly(a, M, { sink: 0.8 }); fly(b, m2, { crash: 'WATER' }); fly(a, dailyMission('2026-12-21'), {}, 'pilot', '2026-12-21'); fly(b, m2, {}); fly(b, dailyMission(day), {}, 'pilot', day);
  for (const p of [b, createProgress(s)]) {
    assert.ok(p.best(M.id).medal && p.best(m2.id).medal, 'both stars'); assert.ok(p.data.achievements.butter && p.data.achievements['wheels-stop'], 'the goals'); assert.ok(p.bestDaily('2026-12-21').total && p.bestDaily(day).total, 'both daily missions');
    assert.equal(p.data.stats.runs, 5); assert.equal(p.data.stats.crashes, 1); assert.equal(p.history(M.id).length, 1); assert.equal(p.history('daily').length, 2);
  }
  assert.equal(a.best(m2.id).medal, null); const live = a.data, set = a.settings; assert.equal(a.sync(), true); assert.equal(a.best(m2.id).total, b.best(m2.id).total); assert.equal(a.data, live); assert.equal(a.settings, set); assert.deepEqual(a.data.stats, b.data.stats); assert.equal(a.sync(), false);
  assert.equal(b.data.last, 'daily'); fly(a, m2, { sink: 5 }); b.setSetting('captions', false); assert.deepEqual([a.data.last, b.data.last, createProgress(s).data.last], [m2.id, m2.id, m2.id], 'the last landing of all, in both');
});

test('the last landing is known, whatever was flown on the same day, and a crash is none', () => {
  const s = mem(), p = createProgress(s), last = () => { const q = createProgress(s); assert.equal(q.data.last, p.data.last); return q.history(q.data.last).at(-1).downrange / 0.3048; }, first = missionById('drill-flare');
  assert.equal(p.data.last, ''); fly(p, M, { crash: 'WATER' }); assert.equal(p.data.last, '');
  for (const [m, slot, down] of [[first, 'drill-flare', 3290], [missionById('sts-26'), 'sts-26', 2835], [first, 'drill-flare', 1195], [dailyMission('2026-12-22'), 'daily', 2350], [createFreeFlight({}), 'free', 1900], [flownFrom(missionById('sts-135'), 'final'), 'free', 2100]]) { fly(p, m, { down }); assert.equal(p.data.last, slot); assert.ok(Math.abs(last() - down) < 2, slot); }
  fly(p, M, { crash: 'WATER' }); assert.equal(p.data.last, 'free'); for (const x of ['sts-1', '__proto__', 7, null]) assert.equal(sanitise({ ...p.data, last: x }).last, '', 'a slot without a landing is none'); p.reset(); assert.equal(p.data.last, '');
});

test('a goal that an old save has met already is reached, and nobody is told about it on some later flight', () => {
  const s = mem({ [SAVE_KEY]: JSON.stringify({ version: 1, daily: { flown: 6, landed: 5, medals: 3, days: {} }, stats: { runs: 60, landings: 40 } }) }), text = s.m.get(SAVE_KEY), p = createProgress(s), done = () => p.goals().filter((g) => g.done).map((g) => g.id);
  assert.deepEqual(done(), ['daily', 'week', 'fifty']); p.save(); assert.equal(s.m.get(SAVE_KEY), text, 'to look is not to write'); assert.ok(!fly(p, M, {}).news.goals.some((g) => ['daily', 'week', 'fifty'].includes(g.id))); assert.ok(createProgress(s).data.achievements.week);
});

test('a long session in two tabs keeps the last thirty touchdowns, in the order they were flown', () => {
  const s = mem(), a = createProgress(s), b = createProgress(s), last = Array.from({ length: 30 }, (_, i) => 2015 + i);
  for (let i = 0; i < 45; i++) { fly(i % 2 ? a : b, M, { down: 2000 + i }); (i % 2 ? b : a).sync(); }
  const same = (h) => h.map((x, i) => Math.abs(x.downrange / 0.3048 - last[i]) < 2).every(Boolean);
  for (const p of [a, b, createProgress(s)]) { assert.equal(p.history(M.id).length, 30); assert.ok(same(p.history(M.id)), p.history(M.id).map((x) => Math.round(x.downrange / 0.3048)).join(' ')); }
});

test('closing a tab in which nothing happened writes nothing; one that changed a setting keeps the stars', () => {
  const s = mem(), a = createProgress(s), b = createProgress(s); let writes = 0; const set = s.setItem; s.setItem = (k, v) => { writes++; set(k, v); };
  b.save(); a.save(); assert.equal(writes, 0); fly(a); writes = 0; b.save(); a.save(); assert.equal(writes, 0); assert.ok(createProgress(s).best(M.id).total > 0);
  b.setSetting('quality', 'high'); const c = createProgress(s); assert.ok(c.best(M.id).medal); assert.equal(c.settings.quality, 'high'); assert.equal(a.settings.quality, 'auto'); writes = 0; c.save(); c.setSetting('quality', 'high'); c.markSeen('x'); c.markSeen('x'); assert.equal(writes, 2, 'once for the notice, once for the backup');
});

test('two tabs, two settings: both stay, and the last hand on one wins', () => {
  const s = mem(), a = createProgress(s), b = createProgress(s); a.setSetting('volMusic', 0.2); b.setSetting('quality', 'high'); b.setSetting('assist', 'cadet');
  assert.deepEqual([b.settings.volMusic, b.settings.quality], [0.2, 'high'], 'the second tab does not put the music back'); assert.equal(a.sync(), true); assert.deepEqual([a.settings.volMusic, a.settings.quality, a.settings.assist], [0.2, 'high', 'cadet']); assert.equal(a.sync(), false);
  a.setSetting('assist', 'pilot'); fly(b); assert.equal(b.settings.assist, 'pilot', 'flying in one tab does not undo the other'); assert.equal(createProgress(s).settings.assist, 'pilot'); assert.equal(createProgress(s).settings.quality, 'high');
  a.setFree({ site: 'wsh', runway: '23' }); fly(b); assert.deepEqual([createProgress(s).data.free.site, createProgress(s).data.free.runway], ['wsh', '23']); b.setFree({ site: 'ksc', runway: '33' }); a.sync(); assert.equal(a.data.free.runway, '33');
  a.reset(); b.setSetting('captions', false); assert.equal(b.settings.volMusic, 0.2); a.sync(); assert.equal(a.settings.captions, false, 'across a reset as well');
  const x = sanitise({ settings: { quality: 'high' } }), y = sanitise({ settings: { muted: true } }); assert.deepEqual([mergeSaves(x, y).settings.quality, mergeSaves(x, y).settings.muted], ['high', false], 'nothing to compare with: ours'); const z = mergeSaves(x, y, sanitise({})); assert.deepEqual([z.settings.quality, z.settings.muted], ['high', true]);
});

test('a reset stays a reset, whatever the other tab remembers', () => {
  const s = mem(), a = createProgress(s); fly(a); a.setSetting('volMusic', 0.2); const b = createProgress(s); fly(b, missionById('sts-26'));
  a.reset(); assert.equal(a.data.stats.runs, 0); assert.equal(createProgress(s).data.stats.runs, 0); b.setSetting('quality', 'high'); assert.equal(b.data.stats.runs, 0, 'the other tab follows'); assert.equal(createProgress(s).stars, 0); assert.equal(b.settings.volMusic, 0.2);
  fly(b); assert.equal(a.sync(), true); assert.equal(a.data.stats.runs, 1); assert.equal(a.best('sts-26').total, 0); assert.equal(createProgress(s).data.stats.runs, 1);
  a.reset(); a.save(); assert.equal(a.sync(), false); assert.equal(a.data.stats.runs, 0, 'nothing comes back in the tab that did it');
});

test('a race or garbage from outside does no harm', () => {
  const s = mem(), a = createProgress(s); fly(a); const mine = s.m.get(SAVE_KEY);
  for (const junk of ['', '{', 'null', '[1]', '{"version":1,"missions":7,"epoch":"x","stats":{"runs":-3,"bounces":1e99}}', '{"version":999,"daily":{"last":"2026-99-99"}}']) { s.m.set(SAVE_KEY, junk); a.sync(); fly(a); assert.ok(a.best(M.id).medal, junk); assert.deepEqual(sanitise(a.data), a.data); assert.ok(createProgress(s).best(M.id).medal); }
  assert.ok(s.m.has(`${SAVE_KEY}.v999`)); s.m.delete(SAVE_KEY); fly(a); assert.ok(createProgress(s).best(M.id).medal);
  // both wrote on top of the same save without seeing each other: the merge has the union, and shared landings once
  const x = sanitise(JSON.parse(mine)), y = sanitise(JSON.parse(mine)); x.missions[M.id].history.push([900, 1, 1, 100, 700, 2, 20001]); y.missions[M.id].history.push([950, 2, 1, 100, 710, 2, 20001]); x.achievements.butter = '2026-12-20'; y.achievements.butter = '2026-12-19'; y.stats.softestFtS = 0.4; y.stats.runs = x.stats.runs + 1;
  const z = mergeSaves(x, y); assert.equal(z.missions[M.id].history.length, 3); assert.equal(z.achievements.butter, '2026-12-19'); assert.equal(z.stats.softestFtS, 0.4); assert.deepEqual(mergeSaves(z, z), z);
});

test('settings for the desk and for the hand: each sees what concerns it, and the save knows all of them', () => {
  const desk = settingsFor(false), hand = settingsFor(true), keys = (l) => l.map((s) => s.key);
  assert.ok(!keys(desk).includes('lefty')); assert.ok(keys(desk).includes('invertPitch') && keys(desk).includes('mouseStick')); assert.ok(keys(hand).includes('lefty')); assert.ok(!keys(hand).includes('invertPitch') && !keys(hand).includes('mouseStick'));
  assert.equal(desk, settingsFor(), 'the desk is the rule'); assert.equal(hand, settingsFor(true), 'the same list every time');
  for (const s of desk) assert.equal(s, SETTINGS_SCHEMA.find((x) => x.key === s.key), 'untouched');
  for (const s of hand) { assert.ok(!/mouse|\bkeys?\b|keyboard|press|click|\bEsc\b/i.test(`${s.label} ${s.note || ''}`), `${s.key}: ${s.label}. ${s.note}`); assert.equal(s.def, SETTINGS_SCHEMA.find((x) => x.key === s.key).def); }
  assert.match(hand.find((s) => s.key === 'invertStick').note, /stick up raises the nose/); for (const l of [desk, hand]) { assert.ok(!keys(l).includes('from'), 'chosen on the map'); assert.deepEqual([...new Set(l.map((s) => s.group))], ['Flying', 'Picture', 'Sound', 'Missions']); }
  // A save from before there were thumbs, and one that was made on a phone and is opened at a desk.
  const old = JSON.parse(JSON.stringify(createProgress(mem()).data)); delete old.settings.lefty; old.settings.invertStick = true; old.settings.mouseStick = true; old.stats.runs = 12;
  const p = createProgress(mem({ [SAVE_KEY]: JSON.stringify(old) })); assert.equal(p.loadedFrom, 'main'); assert.equal(p.settings.lefty, false); assert.equal(p.settings.invertStick, true); assert.equal(p.settings.mouseStick, true); assert.equal(p.data.stats.runs, 12);
  assert.equal(p.setSetting('lefty', true), true); assert.equal(p.setSetting('lefty', 'yes'), false); for (const k of ['invertPitch', 'mouseStick', 'lefty']) assert.ok(k in defaultSettings(), k);
});

test('a save of the version before this one: every record, star, open mission and setting is still there', () => {
  const old = { version: 1, epoch: 2, missions: { 'drill-flare': { best: 812, medal: 2, bestAssist: 'pilot', runs: 7, landings: 5, crashes: 2, long: 0, history: [[900, 1, 1, 100, 812, 2, 20001]] }, 'sts-26': { best: 903, medal: 3, bestAssist: 'commander', runs: 3, landings: 3, crashes: 0, long: 701, history: [] }, daily: { best: 700, medal: 2, bestAssist: 'pilot', runs: 4, landings: 3, crashes: 1, long: 0, history: [] } },
    daily: { last: '2026-12-21', streak: 4, bestStreak: 6, flown: 9, landed: 7, medals: 5, days: { '2026-12-20': { best: 700, medal: 2, runs: 2 }, '2026-12-21': { best: 0, medal: 0, runs: 1, late: true } } }, stats: { runs: 14, longRuns: 2, landings: 11, crashes: 3, cleanStreak: 3, bestCleanStreak: 9, softestFtS: 0.7, bestTotal: 903, sites: { ksc: 2, edw: 9, wsh: 0 }, reasons: { WATER: 1 } },
    achievements: { butter: '2026-12-01', 'on-a-roll': '2026-12-02' }, seen: { welcome: true }, free: { site: 'wsh', runway: '23' }, settings: { ...defaultSettings(), assist: 'commander', units: 'metric', from: 'long', quality: 'ultra', reducedMotion: 'off', lefty: true, volMusic: 0.15 } };
  const s = mem({ [SAVE_KEY]: JSON.stringify(old) }), p = createProgress(s); assert.equal(p.loadedFrom, 'main'); fly(p, M, { crash: 'WATER' }); const q = createProgress(s);
  for (const x of [p, q]) {
    assert.deepEqual(x.settings, { ...defaultSettings(), assist: 'commander', from: 'long', quality: 'ultra', reducedMotion: 'off', lefty: true, volMusic: 0.15 }, 'and one that is no more is dropped'); for (const id of ['drill-flare', 'sts-26', 'daily']) assert.deepEqual(x.data.missions[id], old.missions[id], id); assert.equal(x.stars, 7, 'with those of the daily missions'); assert.deepEqual([x.best('sts-26').stars, x.best('sts-26').long, x.best('sts-26').assist], [3, 701, 'commander']);
    assert.deepEqual(x.data.daily, { flown: 9, landed: 7, medals: 5, days: { '2026-12-20': { best: 700, medal: 2, runs: 2 }, '2026-12-21': { best: 0, medal: 0, runs: 1 } } }); assert.equal(x.data.achievements.butter, '2026-12-01'); assert.equal(x.data.epoch, 2); assert.equal(x.unlockCredit, 7 + Math.floor(17 / 2)); assert.equal(x.data.stats.softestFtS, 0.7); assert.equal(x.data.seen.welcome, true); assert.equal(x.data.free.runway, '23');
  }
});
