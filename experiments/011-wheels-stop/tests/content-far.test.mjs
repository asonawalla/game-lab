// The turn and the full approach: what each mission makes of them, flown by the computer, by people with keys and by people with thumbs, and what the coach says on the way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS, missionById, flownFrom, startsFor, prepareMission, runSeed, missionProblems } from '../src/game/missions.js';
import { dailyMission } from '../src/game/daily.js';
import { scoreRun } from '../src/game/scoring.js';
import { createProgress } from '../src/game/progress.js';
import { Session } from '../src/game/session.js';
import { LEG_HINTS, legHintsFor, formatHint } from '../src/game/coach.js';
import { Sim, DT } from '../src/sim/sim.js';
import { createControls, EV, PHASE } from '../src/shared/state.js';
import { M2FT, MS2KT, RAD } from '../src/shared/units.js';
import { createGround } from '../src/world/ground.js';
import { HumanPilot } from './pilots.mjs';
import { ThumbPilot } from './thumbs.mjs';
import { obey } from './sim.fixtures.mjs';

const real = MISSIONS.filter((m) => m.group !== 'training'), days = Array.from({ length: 14 }, (_, i) => dailyMission(`2027-03-${String(i + 1).padStart(2, '0')}`));
const farther = (m) => ['turn', 'long'].map((id) => flownFrom(m, id)).filter((v) => v.from), long = (id) => flownFrom(missionById(id), 'long');
const places = new Map(), groundOf = (m) => { const k = m.site + m.runway; if (!places.has(k)) places.set(k, createGround(m.site, m.runway)); return places.get(k); };
/** who: 'auto', 'expert', 'average', or 'thumb:wide' */
function flight(m, who = 'auto', seed = 5) {
  const p = prepareMission(m, runSeed(m, seed)), sim = new Sim(p, { seed: runSeed(m, seed), ground: groundOf(m) }), s = sim.state, c = createControls(), [kind, hands] = who.split(':');
  const pilot = kind === 'auto' ? null : kind === 'thumb' ? new ThumbPilot('average', seed * 7919 + 13, { hands }) : new HumanPilot(kind, seed * 7919 + 13, {}), o = { mach: s.mach, ft: s.pos.y * M2FT, fast: 0, turnAt: 0, sonicAt: 0, sTurn: 0, broke: [] };
  if (!pilot) c.autopilot = true;
  while (!sim.over) {
    if (pilot) pilot.step(DT, s, c); else if (s.wowMain) c.chute = true; sim.step(c);
    if (s.guid.sTurn) o.sTurn += DT; if (!o.turnAt && s.phase !== PHASE.TAEM) o.turnAt = s.t; if (!o.sonicAt && s.mach < 1) o.sonicAt = s.t; if (s.phase === PHASE.TAEM) o.fast = Math.max(o.fast, s.eas * MS2KT);
    for (const e of sim.events) if (e.type === EV.FAILURE) o.broke.push([e.data.code, Math.round(s.pos.y * M2FT)]); sim.events.length = 0;
  }
  return Object.assign(o, { t: s.t, record: sim.record, card: scoreRun(sim.record, p, 'pilot'), x: s.pos.x, z: s.pos.z, over: Math.hypot(s.pos.x, s.pos.z) });
}

test('every mission has its own turn and its own full approach, and its sentence is true there', () => {
  const seen = new Set();
  for (const m of [...real, ...days]) for (const v of [m, ...farther(m)]) {
    if (v === m && startsFor(m).findIndex((s) => s.own) < 2) continue; const o = v.start, id = `${m.id} ${v.from || 'own'}`; assert.deepEqual(missionProblems(v), [], id);
    if (m.group !== 'daily' && v.from) assert.ok(m.far?.[v.from]?.hacTurnDeg, `${id} has nothing of its own`);
    if (o.preset === 'taem' && m.group !== 'daily') { const key = [m.site, o.hacSide, o.hacTurnDeg, Math.sign(o.dX || 0), o.dAltM].join(); assert.ok(!seen.has(key), id); seen.add(key); }
    assert.ok(v.note.length > 10 && v.note.length < 111 && !/undefined|NaN/.test(v.note), `${id}: ${v.note}`);
    for (const [says, true_] of [[/start too low/, o.dAltM < 0], [/start too high/, o.dAltM > 0], [/start too fast/, o.dEas >= 25], [/start off to one side/, Math.abs(o.dX) > 100]]) if (says.test(v.note)) assert.ok(true_, `${id}: ${v.note} ${JSON.stringify(o)}`);
  }
  assert.equal(seen.size, real.length);
  const sides = real.map((m) => flownFrom(m, 'long').start.hacSide); assert.ok(sides.filter((x) => x === 'L').length >= 5 && sides.filter((x) => x === 'R').length >= 5);
  assert.deepEqual(dailyMission('2027-03-04'), dailyMission('2027-03-04'), 'the same for everybody'); assert.ok(new Set(days.map((d) => JSON.stringify(d.far.long))).size > 12);
});

test('the computer lands every one of them: Mach 2.5 at 83,000 ft, six to nine minutes, and the points of the short one', () => {
  for (const m of [...real, ...days]) {
    const own = flight(m).card.total;
    for (const v of farther(m)) {
      const f = flight(v), id = `${m.id} ${v.from}`; assert.equal(f.record.outcome, 'landed', id); assert.ok(f.card.total > own - 50, `${id}: ${f.card.total}, and ${own} from its own start`); assert.ok(f.fast < 330, `${id}: ${f.fast.toFixed(0)} kt before the turn`);
      if (v.from === 'turn') { assert.ok(f.t > 200 && f.t < 310, `${id} takes ${f.t.toFixed(0)} s`); assert.ok(f.ft > 29500 && f.ft < 46000 && f.mach > 0.8 && f.mach < 1.15, `${id} at Mach ${f.mach.toFixed(2)}, ${f.ft.toFixed(0)} ft`); continue; }
      assert.ok(Math.abs(f.mach - 2.53) < 0.1 && Math.abs(f.ft - 83000) < 500, `${id} at Mach ${f.mach.toFixed(2)}, ${f.ft.toFixed(0)} ft`); assert.ok(f.t > 345 && f.t < 540, `${id} takes ${f.t.toFixed(0)} s`);
      assert.ok(f.turnAt - f.sonicAt > 12, `${id}: subsonic ${(f.turnAt - f.sonicAt).toFixed(0)} s before the turn, or the clock ends in it`);
    }
  }
  for (const [id, yes] of [['sts-49', true], ['special-boards', true], ['sts-26', false], ['sts-8', false]]) assert.equal(flight(long(id)).sTurn > 10, yes, `${id}: an S-turn`);
});

test('people land them as well, with keys and with thumbs, and whoever does not has got as far as the runway', () => {
  let n = 0, home = 0; const points = [];
  for (const [i, m] of [...real, ...days.slice(0, 7)].entries()) for (const who of ['expert', i % 2 ? 'thumb:wide' : 'thumb:deck', i % 2 ? 'average' : 'thumb:low']) {
    const v = farther(m).at(-1) || m, f = flight(v, who, 3 + i), id = `${m.id} ${v.from || 'own'} ${who}`; n++; if (f.record.outcome === 'landed') { home++; points.push(f.card.total); }
    if (f.record.outcome === 'crash') { assert.ok(!['OUT_OF_BOUNDS', 'OVERSPEED', 'OVERSTRESS'].includes(f.record.crash.reason), `${id}: ${f.record.crash.reason}`); assert.ok(f.over < 9000 && Math.abs(f.x) < 900, `${id}: ${f.record.crash.reason} ${f.over.toFixed(0)} m from the threshold`); }
  }
  assert.ok(home / n > 0.8, `${home} of ${n}`); points.sort((a, b) => a - b); assert.ok(points[points.length >> 1] > 620, `median ${points[points.length >> 1]}`);
});

test('what breaks at a height breaks at that height from every start', () => {
  const all = [...real, ...Array.from({ length: 90 }, (_, i) => dailyMission(`2027-${String(4 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + i % 28).padStart(2, '0')}`))]; let n = 0;
  for (const m of all) {
    if (m.group !== 'daily' && !m.failures.length) continue; const seed = runSeed(m, 3), at = (v) => new Sim(prepareMission(v, seed), { seed, ground: groundOf(v) }).fail.items.map((f) => [f.code, Math.round(f.altM / 10)]), own = at(m);
    for (const v of farther(m)) { const far = at(v), id = `${m.id} ${v.from}`; assert.deepEqual(far.map((f) => f[0]), own.map((f) => f[0]), id); far.forEach(([code, h], i) => { n++; if (code === 'NAV_BIAS') assert.ok(h < 1300, id); else assert.ok(Math.abs(h - own[i][1]) <= 1, `${id}: ${code} at ${h * 10} m, on the short way at ${own[i][1] * 10}`); }); }
  }
  assert.ok(n > 40); const f = flight(long('special-boards')); assert.ok(f.broke[0][0] === 'SB_STUCK' && Math.abs(f.broke[0][1] - 7550) < 60, String(f.broke));
});

// --- The coach on the way ------------------------------------------------------------------------------------------------------------------
/** A session with somebody at the stick who does as the diamond says, a radio that talks now and then, and everything the coach put up. */
function coached(id, o = {}, { talk = () => false, idle = 0, until = (s) => s.phase !== PHASE.TAEM && s.t > 20 } = {}) {
  const m = long(id), S = new Session(m, { ground: groundOf(m), record: false, legs: 0, ...o }), log = []; let last = null, busy = false;
  while (!S.over && !until(S.state)) { if (S.state.t > idle) obey(S.controls, S.state); S.step(null); S.step(null); S.sim.interp(1, S.view); busy = talk(S.state.t) && (busy || !S.explaining); const h = S.hint(DT * 2, busy); if (h && S.explaining) assert.ok(!busy, `${h.text} while somebody speaks`); if (h !== last && h) log.push({ h, t: S.state.t, end: 0, mach: S.state.mach, text: formatHint(h, { device: o.hands ? 'touch' : 'keys' }) }); if (h) log[log.length - 1].end = S.state.t; last = h; }
  return log;
}
test('the first long flight is explained, one thing at a time, and the third is not', () => {
  const radio = (t) => t % 21 > 15 && t % 21 < 18.5;
  for (const id of ['sts-26', 'sts-8', 'sts-49', 'sts-51d', 'sts-135']) for (const o of [{}, { novice: true }, { hands: true }, { assist: 'cadet', novice: true, hands: true }]) {
    const log = coached(id, o, { talk: radio }), leg = log.filter((l) => l.mach > 1), text = leg.map((l) => l.text).join('\n'); assert.ok(leg.length >= 5 && leg.length <= 10, `${id}: ${leg.length} lines\n${text}`);
    assert.equal(new Set(leg.map((l) => l.text)).size, leg.length, text); for (let i = 1; i < leg.length; i++) assert.ok(leg[i].t - leg[i - 1].end > 4, `${leg[i].text} after ${(leg[i].t - leg[i - 1].end).toFixed(1)} s`);
    for (const l of leg) assert.ok(l.end - l.t > 2.2, `${l.text}: up for ${(l.end - l.t).toFixed(1)} s`);
    for (const word of [/flight path.*diamond/, /too high or too low|^Too (?:low|high)/m, /skip ahead/, /Mach 1/]) assert.match(text, word, `${id} ${JSON.stringify(o)}\n${text}`);
    assert.equal(/to raise the nose/.test(text), !!o.novice, text); if (id === 'sts-49') assert.match(text, /too high/i); if (id === 'sts-8') assert.match(text, /^Too low/m);
    assert.ok(log.some((l) => /turn to the (?:left|right) is next/.test(l.text) && l.mach < 1), `${id}: nobody mentions the turn`);
  }
  assert.ok(!coached('sts-51d').some((l) => /diamond is on the/.test(l.text)), 'who follows the diamond needs no telling'); assert.match(coached('sts-51d', {}, { idle: 20 }).map((l) => l.text).join('\n'), /The diamond is on the left/);
  for (const o of [{ legs: 1 }, { attempt: 2 }]) for (const id of ['sts-26', 'sts-49']) {   // back again: only what today is about, and only after the first call from Houston
    const again = coached(id, o), t = again.map((l) => l.text).join('\n'); assert.ok(again.length && again.length <= 4 && again[0].t > 11, t); assert.ok(!/flight path|skip ahead|slowly/.test(t), t);
  }
  for (const o of [{ legs: 2 }, { legs: 9 }, { legs: undefined }]) assert.equal(coached('sts-26', o).length, 0);
  assert.ok(coached('sts-26', { legs: 2, learning: true }).length > 0); assert.equal(new Session(missionById('sts-26'), { legs: 0, record: false }).leg, null, 'only on the long way');
});
test('after the clock has run nothing old is said: only the turn is left to explain', () => {
  const m = long('sts-26'), S = new Session(m, { ground: groundOf(m), record: false, legs: 0 }), said = []; let last = null, back = 0;
  while (S.state.phase === PHASE.TAEM || S.state.t < 5) {
    if (S.state.t > 8 && !back && !S.skipping) { assert.ok(last, 'a line is up'); S.controls.roll = S.controls.pitch = 0; assert.ok(S.skip(true)); } if (!S.skipping) obey(S.controls, S.state); S.step(null); if (S.skipping) continue; if (S.state.t > 60 && !back) { back = S.state.t; last = null; }
    S.sim.interp(1, S.view); const h = S.hint(DT); if (h && h !== last && back) said.push([S.state.t - back, h.text]); last = h;
  }
  assert.ok(said.length >= 1 && said[0][0] > 5 && /turn to the (?:left|right) is next/.test(said[0][1]), JSON.stringify(said));
});
test('the coach says when to start the turn, whatever else it has to say, and only once', () => {
  for (const o of [{}, { learning: true }, { novice: true }]) for (const hands of [false, true]) {
    let asked = 0; const m = long('sts-26'), S = new Session(m, { ground: groundOf(m), record: false, legs: 0, hands, ...o }); let last = null;
    while (S.state.phase === PHASE.TAEM || S.state.t < 5 || (S.state.guid.hac.active && S.state.guid.hac.turnRemaining > 200 * RAD)) { obey(S.controls, S.state); if (S.state.mach < 1) S.controls.roll *= S.state.guid.toTurn > 0 ? 1 : 0.12; S.step(null); S.step(null); S.sim.interp(1, S.view); const h = S.hint(DT * 2); if (h !== last && /^Start the turn/.test(h?.text)) asked++; last = h; }
    assert.equal(asked, 1, JSON.stringify({ ...o, hands }));
  }
});
test('the words for thumbs are short, and none of them names a key', () => {
  for (const h of LEG_HINTS) for (const invertStick of [false, true]) { const t = formatHint(h, { device: 'touch', invertStick }); assert.ok(t.length <= 80 && !/\barrow\b|\bkey\b|[<>{}]|undefined/i.test(t), `${t.length}: ${t}`); for (const device of ['keys', 'pad', 'mouse']) assert.ok(!/[<>{}]|undefined/.test(formatHint(h, { device })), h.text); }
  assert.ok(!legHintsFor({}).some((h) => /to raise the nose/.test(h.text))); assert.ok(legHintsFor({ first: true, roll: false }).every((h) => !/^Start the turn/.test(h.text)));
});

// --- The clock, and what it all counts for --------------------------------------------------------------------------------------------------
/** The clock button pressed at so many seconds, wherever the shuttle is; a person at the stick before and after. */
function withClock(m, seed = 5, at = 10) {
  const S = new Session(m, { ground: groundOf(m), attempt: seed, record: false, hands: true }), p = new HumanPilot('expert', seed * 7919 + 13, {}), o = { S, took: S.canSkip, from: 0, to: 0, mach: 0, turn: 0, auto: true };
  while (!S.over) {
    if (!o.from && S.state.t >= at && o.took) { o.from = S.state.t; S.controls.pitch = S.controls.roll = 0; assert.equal(S.skip(true), true, m.id); }
    if (!S.skipping) p.step(DT, S.state, S.controls); const was = S.skipping; S.step(null); if (was && !S.skipping) Object.assign(o, { to: S.state.t, mach: S.state.mach, turn: S.state.guid.toTurn / S.state.gs, off: Math.abs(S.state.guid.bankCmd - S.state.roll) / RAD, auto: S.controls.autopilot });
  }
  o.card = S.finish(); return o;
}
test('the clock on the full approach of every mission, by night, with things that break: it ends in time, with the wings level, and it costs nothing', () => {
  const odd = Array.from({ length: 60 }, (_, i) => dailyMission(`2027-${String(5 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + i % 28).padStart(2, '0')}`)).filter((d) => d.failures.length).slice(0, 5); assert.ok(odd.length === 5); let dark = 0, broke = 0;
  for (const m of [...real, ...odd, dailyMission('2027-01-14')]) {   // on that last day the turn begins soon after Mach 1
    const v = flownFrom(m, 'long'), o = withClock(v), r = o.S.record; if (m.timeOfDay < 5.6 || m.timeOfDay > 18.9) dark++; if (o.S.mission.failures.length) broke++;
    assert.ok(o.took && o.to - o.from > 60, `${m.id}: ${(o.to - o.from).toFixed(0)} s of it`); assert.ok(o.mach > 1.04 && o.mach < (o.turn < 16 ? 1.3 : 1.06) && o.auto === false && o.turn > 14 && o.off < 6, `${m.id}: back at Mach ${o.mach.toFixed(2)}, ${o.turn.toFixed(0)} s before the turn, ${o.off.toFixed(0)} degrees off`);
    assert.equal(r.autopilotUsed, false, m.id); assert.equal(r.outcome, 'landed', `${m.id}: ${r.crash?.reason}`); assert.ok(o.card.stars > 0, `${m.id}: ${o.card.total}, no star`); assert.ok(o.card.goals.includes('long-way-home'));
  }
  assert.ok(dark >= 2 && broke >= 7, `${dark} by night, ${broke} with a failure`);
});
test('from the turn and from the final approach there is nothing to skip, and the button knows it', () => {
  for (const m of real) for (const from of ['turn', 'final']) {
    const S = new Session(flownFrom(m, from), { ground: groundOf(m), record: false }), id = `${m.id} ${from}`; if (S.mission.start.preset === 'taem') continue;
    assert.equal(S.canSkip, false, id); assert.equal(S.skip(true), false, id); assert.equal(S.controls.autopilot, false, id);
  }
});
test('landings after a full approach are counted: three places, and one from closer in is none of them', () => {
  const mem = new Map(), p = createProgress({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } }), done = (id) => p.goals().find((g) => g.id === id).done, sim = flight(long('sts-26')).record; sim.autopilotUsed = false;
  const go = (id, from) => { const v = flownFrom(missionById(id), from); p.recordRun({ mission: v, card: scoreRun(sim, v, 'pilot'), date: '2027-01-02' }); };
  for (const id of ['sts-26', 'sts-41b', 'sts-3']) for (const from of ['own', 'turn']) go(id, from); assert.ok(done('three-sites') && !done('grand-tour') && !done('long-way-home')); go('sts-26', 'long'); go('sts-41b', 'long'); assert.ok(done('long-way-home') && !done('grand-tour')); go('sts-3', 'long'); assert.ok(done('grand-tour') && !done('cover-to-cover'));
  const all = real.map((m) => m.id); for (const id of all.slice(1)) go(id, 'long'); assert.ok(done('cover-to-cover'));
});
