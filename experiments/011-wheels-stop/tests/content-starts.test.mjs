// The three starts: which mission may be flown from where, and what of it counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS, STARTS, missionById, startsFor, startOf, flownFrom, fullMission, asWished, slotOf, prepareMission, missionProblems, runSeed, createFreeFlight } from '../src/game/missions.js';
import { dailyMission } from '../src/game/daily.js';
import { createProgress, defaultSettings, sanitise, mergeSaves } from '../src/game/progress.js';
import { scoreRun, weightsFor } from '../src/game/scoring.js';
import { Sim } from '../src/sim/sim.js';
import { createControls } from '../src/shared/state.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; };
const real = MISSIONS.filter((m) => m.group !== 'training'), days = Array.from({ length: 28 }, (_, i) => dailyMission(`2027-02-${String(i + 1).padStart(2, '0')}`));

test('every mission outside practice can be flown from all three starts, on the first day', () => {
  for (const m of [...real, ...days]) {
    const list = startsFor(m); assert.deepEqual(list.map((s) => s.id), ['final', 'turn', 'long'], m.id); assert.equal(list.filter((s) => s.own).length, 1, m.id);
    const at = list.findIndex((s) => s.own); list.forEach((s, i) => assert.equal(s.counts, i >= at, `${m.id} ${s.id}`));
    for (const s of list) {
      const v = flownFrom(m, s.id); assert.equal(startOf(v), s.id, m.id); assert.deepEqual(missionProblems(v), [], `${m.id} ${s.id}`); assert.equal(fullMission(v), m); if (!s.own) assert.equal(fullMission(prepareMission(v, 3)), m, 'prepared for flight it still knows the way back');
      assert.equal(runSeed(v), runSeed(m), 'the same air'); for (const k of ['site', 'runway', 'massKg', 'chute', 'ogsDeg', 'turbulence', 'timeOfDay', 'visibilityM']) assert.equal(v[k], m[k], k); assert.deepEqual(v.wind, m.wind); assert.deepEqual(v.failures, m.failures);
      if (s.own) assert.equal(v, m); else if (s.counts) { assert.deepEqual([v.id, v.group, v.from, v.title], [m.id, m.group, s.id, m.title]); assert.deepEqual(v.medals, m.medals); assert.equal(weightsFor(v).approach > 0, true); } else assert.deepEqual([v.id, v.group, v.practiceOf], ['practice', 'free', m.id]);
      assert.deepEqual(startsFor(v), list, 'from any version the same choice'); assert.ok(s.label && s.note.endsWith('.') && s.minutes > 0, `${m.id} ${s.id}`); assert.equal(flownFrom(v, 'long').start.preset, 'taem');
    }
  }
});
test('practice and free flight have no choice', () => {
  for (const m of [...MISSIONS.filter((x) => x.group === 'training'), createFreeFlight({ start: 'taem' })]) { assert.deepEqual(startsFor(m), []); assert.equal(flownFrom(m, 'long'), m); assert.equal(asWished(m, 'long'), m); }
  assert.deepEqual(startsFor(null), []); assert.equal(asWished(null, 'long'), null); assert.equal(flownFrom(missionById('sts-26'), 'nowhere'), missionById('sts-26'));
});
test('the wish is "at least this far out", and never turns a flight into one that earns nothing', () => {
  const of = (id, w) => startOf(asWished(missionById(id), w)); assert.deepEqual(['own', 'final', 'turn', 'long', 'x', undefined].map((w) => of('sts-26', w)), ['final', 'final', 'turn', 'long', 'final', 'final']);
  assert.deepEqual(['own', 'final', 'turn', 'long'].map((w) => of('sts-1', w)), ['turn', 'turn', 'turn', 'long']); assert.deepEqual(['own', 'turn', 'long'].map((w) => of('sts-135', w)), ['long', 'long', 'long']);
  for (const m of MISSIONS) for (const w of ['own', 'final', 'turn', 'long']) assert.ok(!asWished(m, w).practiceOf); const p = flownFrom(missionById('sts-1'), 'final'); assert.equal(asWished(p, 'long').start.preset, 'taem');
  assert.equal(defaultSettings().from, 'own');
});
test('each start keeps its own ghost and its own count of tries', () => {
  const m = missionById('sts-26'), keys = STARTS.map((s) => slotOf(flownFrom(m, s.id))); assert.equal(keys[0], 'sts-26'); assert.equal(new Set(keys).size, 3);
  const l = missionById('sts-135'); assert.equal(new Set(STARTS.map((s) => slotOf(flownFrom(l, s.id)))).size, 3); assert.equal(slotOf(l), 'sts-135');
});
test('a landing after a full approach earns the stars of the mission, is remembered as one, and counts as two tries', () => {
  const m = missionById('sts-26'), v = prepareMission(flownFrom(m, 'long')), sim = new Sim(v, { seed: runSeed(v), assist: 'pilot' }), c = createControls(); c.autopilot = true;
  while (!sim.over) { const s = sim.state; if (s.radAlt < 100) c.gear = true; if (s.wowMain) c.chute = true; if (s.wowNose) c.brake = 0.5; sim.step(c); } assert.equal(sim.record.outcome, 'landed');
  sim.record.autopilotUsed = false; const card = scoreRun(sim.record, v, 'pilot'); assert.ok(card.stars > 0, String(card.total)); assert.ok(card.goals.includes('long-way-home'));
  const store = mem(), p = createProgress(store), before = p.unlockCredit; p.recordRun({ mission: flownFrom(m, 'long'), card, date: '2027-01-02' });
  assert.equal(p.stars, card.stars); assert.equal(p.best('sts-26').long, card.total); assert.equal(p.best('sts-26').total, card.total);
  assert.equal(p.tries, 2); assert.equal(p.unlockCredit, before + p.stars + 1); assert.equal(createProgress(store).best('sts-26').long, card.total, 'saved');
  const q = createProgress(mem()), short = { ...card }; q.recordRun({ mission: m, card: short, date: '2027-01-02' }); assert.equal(q.best('sts-26').long, 0); assert.equal(q.tries, 1);
  const r = createProgress(mem()); r.recordRun({ mission: flownFrom(missionById('sts-135'), 'turn'), card: { ...card, medal: null }, date: '2027-01-02' }); assert.equal(r.stars, 0); assert.equal(r.best('sts-135').runs, 0);
  const both = mergeSaves(sanitise(p.data), sanitise(q.data)); assert.equal(both.missions['sts-26'].long, card.total);
});
test('saves from before there was a choice stay as they were', () => {
  const old = { version: 1, missions: { 'sts-26': { best: 801, medal: 2, runs: 5, landings: 4, crashes: 1, bestAssist: 'pilot', history: [] } }, stats: { runs: 9, landings: 7 }, settings: { assist: 'cadet' } }, d = sanitise(old);
  assert.deepEqual([d.missions['sts-26'].best, d.missions['sts-26'].long, d.stats.runs, d.stats.longRuns, d.settings.from, d.settings.assist], [801, 0, 9, 0, 'own', 'cadet']);
  assert.equal(sanitise({ ...old, settings: { from: 'moon' }, stats: { runs: 3, longRuns: 99 } }).stats.longRuns, 3);
});
