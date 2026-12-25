// The full approach when it goes wrong: a held bank, the speedbrake left out, a nose that is too high; what the game does about it, what is said, and what goes into the records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS, missionById, flownFrom, startOf } from '../src/game/missions.js';
import { scoreRun } from '../src/game/scoring.js';
import { createProgress } from '../src/game/progress.js';
import { Session, RUN } from '../src/game/session.js';
import { COACH, crashAdvice, crashKind, formatHint } from '../src/game/coach.js';
import { DT } from '../src/sim/sim.js';
import { PHASE } from '../src/shared/state.js';
import { DEG, RAD } from '../src/shared/units.js';
import { createGround } from '../src/world/ground.js';
import { HumanPilot } from './pilots.mjs';
import { freeze } from './content.fixtures.mjs';
import { obey } from './sim.fixtures.mjs';

const real = MISSIONS.filter((m) => m.group !== 'training'), long = (id) => flownFrom(missionById(id), 'long'), farther = (m) => ['turn', 'long'].map((id) => flownFrom(m, id)).filter((v) => v.from), lim = (x) => Math.max(-1, Math.min(1, x));
const places = new Map(), groundOf = (m) => { const k = m.site + m.runway; if (!places.has(k)) places.set(k, createGround(m.site, m.runway)); return places.get(k); };
const session = (m, o = {}) => new Session(m, { ground: groundOf(m), record: false, legs: 0, ...o });
/** Hands that hold this bank, and the nose on the diamond. */
const bankTo = (c, s, deg) => { c.pitch = lim((s.guid.gammaCmd - s.gamma) * DEG * 0.9 - s.q * DEG * 0.32); c.roll = lim((deg - s.roll * DEG) * 0.09 - s.p * DEG * 0.03); };
/** What the coach puts up, line by line: { t, text, pair, s: what note() says of that moment }. steer(controls, state) once per two sim steps. */
function heard(S, steer, until = (s) => s.radAlt < 3000, device = 'keys', note = (s) => ({ sTurn: s.guid.sTurn })) {
  const log = []; let last = null; while (!S.over && !until(S.state)) { steer(S.controls, S.state); S.step(null); S.step(null); S.sim.interp(1, S.view); const h = S.hint(DT * 2); if (h && h !== last) log.push({ t: S.state.t, text: formatHint(h, { device }), pair: h.pair, s: note(S.state) }); last = h; } return log;
}

// --- the speedbrake -----------------------------------------------------------------------------------------------------------------------
test('one touch of the lever far out: 25 seconds later the computer has the speedbrake again, and the shuttle gets home', () => {
  let home = 0, n = 0;
  for (const id of ['sts-26', 'sts-41b']) for (const [assist, skill] of [['pilot', 'expert'], ['cadet', 'average']]) for (const add of [0.1, -0.1]) {
    const m = long(id), S = session(m, { assist, spin: n }), p = new HumanPilot(skill, n * 7919 + 13, { assist }); let took = 0, back = 0;
    while (!S.over) { const s = S.state, c = S.controls; p.step(DT, s, c); if (!took && s.t > 20) { took = s.t; c.speedbrakeAuto = false; c.speedbrake = Math.max(0, Math.min(1, s.speedbrakeCmd + add)); } S.step(null); if (took && !back && c.speedbrakeAuto) back = s.t; }
    n++; if (S.record.outcome === 'landed') home++; assert.ok(Math.abs(back - took - RUN.boardsBack) < 0.1, `${id} ${assist}: back after ${back - took} s`); assert.equal(S.boardsHome, true, 'and somebody says so');
  }
  assert.ok(home >= 0.9 * n - 1, `${home} of ${n}`);
});
test('it never takes it from a finger that is still there, from whoever has the manual speedbrake, or anywhere but far out', () => {
  const left = (m, o, seconds, input = null) => { const S = session(m, o), c = S.controls; for (let i = 0; i < 20 / DT; i++) { obey(c, S.state); S.step(null); } c.speedbrakeAuto = false; c.speedbrake = 0.4; for (let i = 0; i < seconds / DT && !S.over && !S.record.td; i++) { obey(c, S.state); S.step(input); } return c.speedbrakeAuto; };
  const finger = { device: 'touch', touch: { sb: 0.4 }, sbDir: 0, step() {} }; assert.equal(left(long('sts-26'), {}, 60, finger), false, 'a finger on the lever'); finger.touch.sb = -1; assert.equal(left(long('sts-26'), {}, 60, finger), true, 'and when it has gone');
  assert.equal(left(long('sts-26'), { assist: 'commander' }, 60), false, 'Commander'); assert.equal(left(flownFrom(missionById('sts-26'), 'turn'), {}, 60), false, 'from the turn'); assert.equal(left(missionById('sts-1'), {}, 60), false); assert.equal(left(missionById('sts-26'), {}, 60), false, 'on final');
});

// --- a bank that is held ------------------------------------------------------------------------------------------------------------------
/** Seven ways to look out of the window for too long: deg of bank, s at which it begins, s for which it is held. */
const LOST_IN_THOUGHT = [[60, 60, 60], [60, 5, 60], [30, 60, 120], [45, 40, 110], [60, 100, 60], [60, 60, 30], [45, 60, 45]];
test('after a bank that was held for a minute the way round changes once if that helps, and "you can\u2019t reach it" is only said when it is so', () => {
  let home = 0, n = 0, lost = 0;
  for (const m0 of real) for (const [bank, at, dur] of LOST_IN_THOUGHT) {
    const m = flownFrom(m0, 'long'), S = session(m), p = new HumanPilot('expert', 77 * 7919 + 13, {}), g = S.state.guid, id = `${m0.id} ${bank}/${at}/${dur}`; let dir = 0, turned = 0, said = false;
    while (!S.over) { const s = S.state; p.step(DT, s, S.controls); if (s.t >= at && s.t < at + dur) bankTo(S.controls, s, bank); S.step(null); if (dir && g.hac.dir !== dir) turned++; dir = g.hac.dir; said ||= g.lost; }
    n++; const down = S.record.outcome !== 'crash'; if (down) home++; if (said) lost++; assert.ok(turned <= 1, `${id}: ${turned} times`); assert.ok(!(said && down), `${id}: out of reach, they said, and it landed`);
  }
  assert.equal(n, 91); assert.ok(home >= 52, `${home} of ${n}`); assert.ok(lost > 15, `${lost}`);
});
test('who flies as asked never sees the turn change sides', () => {
  for (const m0 of real) for (const skill of ['auto', 'novice']) { const S = session(flownFrom(m0, 'long')), p = skill === 'auto' ? null : new HumanPilot(skill, 7932, {}), g = S.state.guid; S.controls.autopilot = !p; let dir = 0; while (!S.over && S.state.radAlt > 3000) { p?.step(DT, S.state, S.controls); S.step(null); assert.equal(g.lost, false, m0.id); if (dir) assert.equal(g.hac.dir, dir, m0.id); dir = g.hac.dir; } }
});

// --- the page after the crash ---------------------------------------------------------------------------------------------------------------
test('lost far out: the page says so, and not how the ground was hit', () => {
  const S = session(long('sts-26')), p = new HumanPilot('expert', 13, {}); while (!S.over) { p.step(DT, S.state, S.controls); if (S.state.mach < 2 && S.state.t < 100) bankTo(S.controls, S.state, 60); S.step(null); }
  assert.ok(S.crashed); const card = S.finish(); assert.equal(crashKind(card), 'SPENT'); assert.ok(card.facts.spent.ft > 20000); assert.deepEqual(crashAdvice(card, S.mission), { title: 'Too low to reach the runway', tip: 'Bank only as much as the diamond asks for.' });
});
test('who left the speedbrake out all the way hears about that, and only on a full approach', () => {
  const tip = (m, open, assist = 'pilot') => { const r = freeze({ short: 1900, kt: 195, sink: 12 }); r.handOpen = open; return crashAdvice(scoreRun(r, m, assist), m).tip; };
  assert.match(tip(long('sts-26'), 60), /^Leave the speedbrake to the computer/); assert.match(tip(long('sts-26'), 60, 'commander'), /^When you are too low, hold Q to close the speedbrake\.$/); for (const m of [missionById('sts-26'), long('special-boards')]) assert.doesNotMatch(tip(m, 60), /speedbrake/); assert.doesNotMatch(tip(long('sts-26'), 5), /speedbrake/);
});
test('who went round and round hears that, however close to the line it ended', () => {
  const kind = (turned, m) => { const r = freeze({ reason: 'TERRAIN', short: 44000, side: -5700, sink: 60, kt: 280 }); Object.assign(r, { turned: turned * RAD, startDist: 60000 }); return crashKind(scoreRun(r, m, 'pilot')); };
  for (const id of ['sts-26', 'special-eyes']) for (const from of ['turn', 'long']) { const m = flownFrom(missionById(id), from); assert.equal(kind(615, m), 'TURN'); assert.equal(kind(325, m), 'UNDER', 'the longest turn there is'); }
});

// --- the records --------------------------------------------------------------------------------------------------------------------------
test('straight down from sixty miles out is no try and opens no mission; a crash in the turn or on final still counts', () => {
  const P = createProgress(null), book = (S) => P.recordRun({ mission: S.base, card: S.finish(), assist: S.assist, seconds: S.state.t });
  for (const m0 of real) for (const m of farther(m0)) { const S = session(m); while (!S.over) { S.controls.pitch = -1; S.controls.roll = 0; S.step(null); } assert.ok(S.crashed, m.id); book(S); }
  assert.deepEqual([P.data.stats.runs, P.data.stats.longRuns], [0, 0]); assert.equal(P.unlockCredit, 0);
  const S = session(long('sts-26')), p = new HumanPilot('expert', 13, {}); while (!S.over) { p.step(DT, S.state, S.controls); if (S.state.guid.hac.active && S.state.guid.hac.turnRemaining < 150 * RAD) S.controls.pitch = -1; S.step(null); } assert.ok(S.crashed); book(S); assert.deepEqual([P.data.stats.runs, P.data.stats.longRuns], [1, 1]);
});
test('an old save: STS-135 always began sixty miles out, so what it won there is on the list', () => {
  const store = (save) => { const m = new Map(save ? [['wheels-stop.save', JSON.stringify(save)]] : []); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: () => null, length: 0 }; };
  const old = (missions) => ({ version: 1, stats: { runs: 9, landings: 5 }, missions }), won = { best: 812, medal: 2, runs: 4, landings: 3 }, far = (P) => real.filter((m) => P.best(m.id).long > 0).length;
  assert.equal(startOf(missionById('sts-135')), 'long'); let P = createProgress(store(old({ 'sts-135': won, 'sts-26': won }))); assert.equal(far(P), 1); assert.equal(P.best('sts-135').long, 812); assert.equal(P.data.stats.longRuns, 4);
  const again = createProgress(store(JSON.parse(JSON.stringify(P.data)))); assert.deepEqual([far(again), again.data.stats.longRuns], [1, 4], 'and the second time nothing is added');
  P = createProgress(store(old({ 'sts-26': won }))); assert.deepEqual([far(P), P.data.stats.longRuns], [0, 0]); P = createProgress(store({ ...old({ 'sts-135': { ...won, long: 0 } }), stats: { runs: 9, longRuns: 0 } })); assert.deepEqual([far(P), P.data.stats.longRuns], [0, 0], 'a nought that was written down stays one');
});

// --- the coach ----------------------------------------------------------------------------------------------------------------------------
test('the call to roll in comes just before the turn and names its side, and near the runway no word leads away from the diamond, whatever a shaky hand has done', () => {
  let rolls = 0; for (const m0 of real) for (const [assist, seed] of [['pilot', 1], ['cadet', 1], ['commander', 0]]) {
    const m = flownFrom(m0, 'long'), S = session(m, { novice: true, assist, spin: seed }), p = new HumanPilot('novice', seed * 7919 + 13 + m.id.length, { assist }), aim = (s) => Math.atan2(Math.sin(s.guid.trackCmd - s.track), Math.cos(s.guid.trackCmd - s.track)) * DEG, id = `${m.id} ${assist}`;
    for (const l of heard(S, (c, s) => p.step(2 * DT, s, c), () => false, 'keys', (s) => ({ dir: s.guid.hac.dir, turn: s.guid.toTurn / s.gs, phase: s.phase, circle: s.guid.hac.active, aim: aim(s), t: s.t }))) {
      if (/^Start the turn/.test(l.text)) { rolls++; assert.match(l.text, l.s.dir > 0 ? /Right/ : /Left/, id); if (l.s.phase === PHASE.TAEM) assert.ok(l.s.turn < COACH.rollIn + 0.1, `${id}: ${l.s.turn} s before the turn`); }
      const way = /^(?:Bank (left|right)|The diamond is on the (left|right))/.exec(l.text); if (way && !l.s.circle && (l.s.phase === PHASE.PREFINAL || l.s.phase === PHASE.OGS)) assert.ok(l.s.aim * ((way[1] || way[2]) === 'right' ? 1 : -1) > -3, `${id} at ${l.t.toFixed(0)} s: ${l.text}, and it is ${l.s.aim.toFixed(0)} degrees to the right`);
    }
  }
  assert.ok(rolls > 25, `${rolls}`);
});
test('too high for a short turn: the call for the S-turn comes while there is one to fly', () => {
  for (const id of ['sts-49', 'special-boards']) { const log = heard(session(long(id), { novice: true }), obey, (s) => s.mach < 1), l = log.find((x) => /until S-TRN disappears/.test(x.text)); assert.ok(l, id); assert.ok(l.s.sTurn !== 0, id); assert.match(l.text, l.s.sTurn > 0 ? /Right arrow/ : /Left arrow/); }
});
test('the nose off the diamond far out: which way it is, within seconds and three times at most; who follows it never hears that', () => {
  const S = session(long('sts-26'), { novice: true }); let hold = 0, from = 0; const log = heard(S, (c, s) => { obey(c, s); if (!hold && s.mach < 1.8) hold = s.t; if (!hold || s.t > hold + 40) return; c.pitch = lim((s.guid.gammaCmd + 8 * RAD - s.gamma) * DEG * 0.9 - s.q * DEG * 0.32); if (!from && s.gamma - s.guid.gammaCmd > COACH.offDeg[0] * RAD) from = s.t; }), off = log.filter((l) => l.pair === 'height');
  assert.ok(off.length >= 1 && off.length <= COACH.offMost, JSON.stringify(off)); assert.match(off[0].text, /^The diamond is below you\. Press the Up arrow, then wait\.$/); assert.ok(from && off[0].t - from < 6, `${off[0].t - from} s`);
  for (const id of ['sts-26', 'sts-135', 'special-short']) { const p = new HumanPilot('expert', 7932, {}); assert.equal(heard(session(long(id), { novice: true }), (c, s) => p.step(2 * DT, s, c)).filter((l) => l.pair === 'height').length, 0, id); }
});
test('the pull at 2,000 ft is not called out over a field twelve miles away', () => {
  const S = session(long('sts-26'), { novice: true, learning: true }), log = heard(S, (c, s) => { bankTo(c, s, s.t < 200 ? 45 : 0); }, () => false); assert.ok(S.crashed && S.state.guid.rangeToGo > 12000, `${S.state.guid.rangeToGo}`); for (const l of log) assert.ok(!/arrow now|2,000/i.test(l.text), `${l.t}: ${l.text}`);
});
