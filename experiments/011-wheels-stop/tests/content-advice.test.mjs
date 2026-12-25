// What the coach says once it is over: one line after a landing, a title and a tip after a crash. Everything is chosen from what the record shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crashAdvice, crashKind, formatHint, landingAdvice } from '../src/game/coach.js';
import { CRASH } from '../src/sim/sim.js';
import { Sim } from '../src/sim/sim.js';
import { createControls } from '../src/shared/state.js';
import { FT2M, RAD } from '../src/shared/units.js';
import { MISSIONS, flownFrom, missionById } from '../src/game/missions.js';
import { hasFailure, scoreRun, targetTouchdownKt } from '../src/game/scoring.js';
import { landing, freeze } from './content.fixtures.mjs';
import { HumanPilot } from './pilots.mjs';

const M = missionById('sts-41b'), W = 'HARD_LANDING', DEVICES = ['keys', 'pad', 'mouse', 'touch'];
const crash = (o, m = M, opt = {}) => { const card = scoreRun(freeze(o), m, 'pilot'); return { kind: crashKind(card), ...crashAdvice(card, m, opt) }; };

// --- After a crash -----------------------------------------------------------------------------------------------------------------------
test('the crash page names the first thing to put right', () => {
  const kind = (o) => crash(o, missionById('sts-26')).kind, dive = { reason: 'TERRAIN', short: 7400, sink: 180, kt: 310 };
  for (const [o, want] of [
    [{ ...dive }, 'DIVE'], [{ ...dive, side: 6100 }, 'TURN'], [{ ...dive, side: -48000, short: 70000, roll: 80 }, 'TURN'], [{ ...dive, side: 5900, roll: 61 }, 'SPIRAL'], [{ ...dive, roll: -80 }, 'SPIRAL'], [{ ...dive, roll: 59 }, 'DIVE'],
    [{ ...dive, push: -0.31 }, 'PUSHED'], [{ ...dive, push: -0.29 }, 'DIVE'], [{ ...dive, push: -1, roll: 70 }, 'SPIRAL'], [{ ...dive, push: -1, short: 12000 }, 'PUSHED'], [{ ...dive, short: 8600 }, 'UNDER'], [{ ...dive, short: 8400 }, 'DIVE'], [{ ...dive, short: 9000, sink: 20 }, 'EARLY'],
    [{ ...dive, skip: 12, short: -2400, rolled: 6, reason: W }, 'BALLOON'], [{ skip: 9, short: -2400, rolled: 6, sink: 17, kt: 190, bounces: 1, reason: W }, 'SKIP'], [{ skip: 14, short: -2400, rolled: 6, sink: 2, kt: 170, reason: 'TAIL_STRIKE' }, 'BALLOON'], [{ skip: 14, short: -2400, rolled: 20, sink: 0, kt: 90, reason: 'GEAR_COLLAPSE', off: { t: 9, max: 60 } }, 'ROUGH'],
    [{ short: 1900, kt: 150, sink: 45, push: -0.8 }, 'SLOW'],     // it was falling, and then the player pushed: right, only too late
    [{ reason: 'STRUCTURE', short: -8800, side: 240, rolled: 23, sink: 0, kt: 106, off: { t: 9, max: 25 } }, 'ROLLED'], [{ reason: 'STRUCTURE', short: 900, side: 900, sink: 10, kt: 220 }, 'STRUCTURE'],   // the vehicles beside the runway, and a tower on the way there
    [{ short: 1900, kt: 195, sink: 12 }, 'SHORT'], [{ short: -1000, side: -900, kt: 205, sink: 12 }, 'WIDE'], [{ reason: 'GEAR_UP', gear: null, short: -2400, sink: 2, kt: 200 }, 'GEAR_UP'], [{ reason: 'GEAR_UP', gear: 60, short: -2400, sink: 2, kt: 200 }, 'GEAR_LATE'], [{ reason: 'WING_STRIKE', short: -2400, sink: 3, kt: 195, roll: 12 }, 'WING_STRIKE'],
  ]) assert.equal(kind(o), want, JSON.stringify(o));
  const old = freeze(dive); delete old.skipHigh; for (const k of ['roll', 'gamma', 'push']) delete old.crash[k]; assert.equal(crashKind(scoreRun(old, missionById('sts-26'), 'pilot')), 'DIVE', 'a record without what the newer recorder adds');
});

test('the title says what happened, and the tip what to do about that', () => {
  for (const [o, kind, title, tip] of [
    // Out of speed: over the runway, before it, past it.
    [{ reason: W, short: -5400, kt: 151, sink: 21, gamma: -4, push: 0.7, nz: 2 }, 'SLOW', 'Too slow above the runway', 'Lower the nose earlier and touch down at 195 kt.'], [{ reason: W, short: -4087, kt: 172, sink: 21, gamma: -4.1, push: 0, nz: 1.9 }, W, 'Hard touchdown', 'Press the Down arrow a little more in the last 50 ft.'],
    [{ short: 1900, kt: 150, sink: 45 }, 'SLOW', 'Too slow to fly', 'Stay above 190 kt until the wheels are over the runway.'], [{ short: -16000, kt: 160, sink: 20, gamma: -4 }, 'LONG', 'Flew past the runway', /slow down earlier\.$/],
    // Before the runway: with speed in hand, and with none.
    [{ short: 2049, kt: 247, sink: 27, gamma: -3.6 }, 'EARLY', 'Landed short of the runway', 'Press the Down arrow as soon as the diamond moves up.'], [{ short: 1900, kt: 195, sink: 12, gamma: -3 }, 'SHORT', 'Landed short of the runway', 'Press the Down arrow as soon as you are below the diamond.'],
    // Never pulled, pulled too late, stopped pulling.
    [{ short: 5920, kt: 306, sink: 155, gamma: -17.6, nz: 1.3 }, 'DIVE', 'Did not pull up', 'Press the Down arrow at 2,000 ft.'], [{ short: 617, kt: 237, sink: 52, gamma: -7.5, push: 0.6, nz: 2.5 }, 'HALF', 'Did not pull up enough', 'Press the Down arrow at 2,000 ft.'],
    [{ short: 3833, kt: 272, sink: 115, gamma: -13.8, push: -0.1, nz: 2 }, 'HALF', 'Did not pull up enough', 'Press the Down arrow until the flight path is on the diamond.'], [{ reason: W, short: -2439, kt: 193, sink: 33, gamma: -5.7, push: 0.6, nz: 2 }, 'HALF', 'Did not pull up enough', 'Press the Down arrow earlier.'],
    // Pushed: all the way down, or only at the end.
    [{ short: 7400, kt: 330, sink: 260, gamma: -28, push: -1 }, 'PUSHED', 'The nose was held down', 'Press the Down arrow from 2,000 ft on.'], [{ reason: W, short: -2011, kt: 201, sink: 28, gamma: -4.6, push: -0.5, nz: 1.9 }, 'EASED', 'Lowered the nose too early', 'Hold the nose where it is just above the runway.'],
    [{ short: 1259, kt: 219, sink: 40, gamma: -6.1, push: -0.88, nz: 2.6 }, 'EASED', 'Lowered the nose too early', 'Stay on the diamond until the runway is below you.'],
    // Beside it, the wheels, the ground.
    [{ short: -683, side: 1261, kt: 204, sink: 28, gamma: -5 }, 'WIDE', 'Landed beside the runway', /^Line up with the runway/], [{ reason: 'GEAR_UP', short: -2400, side: 8, sink: 2, kt: 200, gear: null }, 'GEAR_UP', 'Landing gear was up', 'Press G at 300 ft.'], [{ reason: 'GEAR_UP', short: -2400, side: 8, sink: 2, kt: 200, gear: 60 }, 'GEAR_LATE', 'Landing gear came down too late', 'Press G at 300 ft.'],
    [{ reason: W, short: -3800, side: 10, sink: 17, kt: 190, rolled: 6, bounces: 1 }, 'SKIP', 'Hard touchdown after a bounce', /^After a bounce, hold the nose/], [{ reason: 'GEAR_COLLAPSE', short: -8500, side: -390, sink: 0, kt: 99, rolled: 26, off: { t: 10.6, max: 74 } }, 'ROUGH', 'The ground broke the landing gear', /before you steer back/],
    // A wing down: that first, from thirty degrees on; from sixty it is the whole story.
    [{ short: 6589, kt: 299, sink: 161, gamma: -18, roll: -39 }, 'DIVE', 'Did not pull up', 'Level the wings first, then press the Down arrow.'], [{ short: 6589, kt: 299, sink: 161, gamma: -18, roll: 29 }, 'DIVE', 'Did not pull up', /^Press the Down arrow/], [{ short: 2821, kt: 257, sink: 53, gamma: -7, roll: -61 }, 'SPIRAL', 'Banked too far', 'Level the wings first, then press the Down arrow.'],
  ]) { const n = crash(o), at = `${JSON.stringify(o)}: ${JSON.stringify(n)}`; assert.equal(n.kind, kind, at); assert.equal(n.title, title, at); if (tip instanceof RegExp) assert.match(n.tip, tip, at); else assert.equal(n.tip, tip, at); }
  // A jammed speedbrake: nobody is asked to move it.
  const stuck = MISSIONS.find((m) => hasFailure(m, 'SB_STUCK')); for (const o of [{ short: 1900, kt: 195, sink: 12 }, { short: -16000, kt: 220, sink: 12 }, { reason: 'OVERSPEED', short: 20000, kt: 410 }]) assert.doesNotMatch(crash(o, stuck).tip, /speedbrake|slow down earlier/);
});

test('whatever the recorder has or has not got: a short title and one short sentence, in the words of the device', () => {
  const bad = /undefined|NaN|null|Infinity|[<>{}]/, seen = new Set(), NAMES_A_KEY = /\b(arrow|Space|trigger|mouse|press)\b|\b[B-Z]\b/i;
  for (const reason of [...CRASH, 'SOMETHING_NEW', undefined]) for (const short of [-20000, -2300, 0, 400, 3000, 60000]) for (const side of [-9000, 0, 700]) for (const [sink, kt, gamma] of [[2, 200, -2], [80, 300, -17], [30, 120, -6], [16, 200, -4], [0, 0, 0]]) for (const rolled of [null, 9]) for (const [push, roll] of [[0, 0], [-1, 0], [0.6, 40], [0, -80]]) {
    const o = { reason, short, side, sink, kt, gamma, rolled, push, roll, skip: rolled && push < 0 ? 40 : 0, gear: rolled ? 90 : null }, keys = crash(o);
    for (const device of DEVICES) for (const inverted of [false, true]) {
      const n = crash(o, M, { device, invertStick: inverted, invertPitch: inverted }), at = `${device} ${JSON.stringify(o)}: ${n.title}. ${n.tip}`; seen.add(n.title); assert.equal(n.title, keys.title); assert.ok(n.title.length > 8 && n.title.length <= 34 && !/[.!?]$/.test(n.title) && !bad.test(n.title), at);
      assert.match(n.tip, /^[A-Z][^.!?]+\.$/, `one sentence. ${at}`); assert.ok(n.tip.length <= 80 && !bad.test(n.tip), at); if (device === 'touch') assert.doesNotMatch(n.tip, NAMES_A_KEY, at); if (device === 'pad') assert.doesNotMatch(n.tip, /arrow|mouse|\b[EGFQB]\b/, at);
      if (Math.abs(roll) > 30 && n.kind !== 'BALLOON') { const up = n.tip.search(/raise the nose|Down arrow|Up arrow|pull|push/i), level = n.tip.search(/level the wings/i); assert.ok(up < 0 || (level >= 0 && level < up), `with a wing down: ${at}`); }
    }
  }
  assert.ok(seen.size >= 20, `${seen.size} titles`);
  for (const c of [null, undefined, {}, { facts: {} }, scoreRun(null, null), { facts: { crash: { reason: 'TREES' } } }, { facts: { crash: { reason: 'constructor' } } }]) { const n = crashAdvice(c); assert.ok(n.title && n.tip && !bad.test(n.title + n.tip)); }
});

test('the tip names the control that really does it, also when it is turned round', () => {
  const pushed = (opt) => crash({ short: 9000, sink: 300, kt: 330, push: -1 }, missionById('drill-flare'), opt).tip;
  for (const [opt, how] of [[{}, 'Press the Down arrow'], [{ invertPitch: true }, 'Press the Up arrow'], [{ invertStick: true }, 'Press the Down arrow'], [{ device: 'pad' }, 'Pull the stick back'], [{ device: 'pad', invertPitch: true }, 'Pull the stick back'], [{ device: 'pad', invertStick: true }, 'Push the stick forward'], [{ device: 'mouse' }, 'Pull the mouse back'], [{ device: 'mouse', invertStick: true }, 'Push the mouse forward'], [{ device: 'touch' }, 'Pull the stick down'], [{ device: 'touch', invertPitch: true }, 'Pull the stick down'], [{ device: 'touch', invertStick: true }, 'Push the stick up']]) assert.equal(pushed(opt), `${how} from 2,000 ft on.`);
  assert.equal(formatHint({ template: '<up>' }, { device: 'touch', invertStick: true }), 'Push the stick up', 'as the hints in flight say it');
});

test('the computer did it: the page says so, and blames nobody at the stick', () => {
  const o = { short: 21000, side: -5200, sink: 160, kt: 240, push: -0.9, gamma: -22, roll: 40 }, m = missionById('drill-hac'), card = (auto, used = true) => scoreRun({ ...freeze(o), autopilotUsed: used }, m, 'pilot', { auto });
  assert.deepEqual(crashAdvice(card(true), m), { title: 'The computer could not land', tip: 'Let the computer take over earlier.' });
  for (const c of [card(false), card(true, false)]) assert.doesNotMatch(crashAdvice(c, m).title, /computer/);   // taken back and then lost, or flown by hand
});

test('flown into the ground on purpose, six ways', () => {
  const why = (id, hand) => { const sim = new Sim(missionById(id), { seed: 3 }), c = createControls(); while (!sim.over) { c.pitch = c.roll = 0; hand(sim.state, c); sim.step(c); sim.events.length = 0; } assert.equal(sim.record.outcome, 'crash'); return crashKind(scoreRun(sim.record, missionById(id), 'pilot')); };
  assert.equal(why('drill-flare', (s, c) => { c.pitch = s.radAlt < 900 * FT2M ? 1 : 0; }), 'DIVE', 'an honest pull, too late'); assert.equal(why('drill-flare', () => {}), 'DIVE');
  assert.equal(why('drill-flare', (s, c) => { c.pitch = s.radAlt < 2000 * FT2M ? -1 : 0; }), 'PUSHED'); assert.equal(why('sts-26', (s, c) => { c.pitch = s.gamma > -30 * RAD ? -0.3 : 0.1; }), 'UNDER');
  assert.equal(why('drill-hac', () => {}), 'TURN'); assert.equal(why('sts-26', (s, c) => { c.roll = s.t > 3 ? 1 : 0; }), 'SPIRAL');
});

// --- After a landing ---------------------------------------------------------------------------------------------------------------------
const after = (o, { m = M, assist = 'pilot', record = {}, opt } = {}) => { const card = scoreRun(Object.assign(landing(o), record), m, assist, opt); return { card, line: landingAdvice(card) }; };
test('one line for what cost the most points', () => {
  for (const [o, want] of [
    [{ sink: 7 }, 'Touch down more gently'], [{ down: 5200, stop: 13000 }, 'Touch down earlier'], [{ down: 700 }, 'Touch down farther down the runway'], [{ kt: 222 }, 'Slow down more before the touchdown'], [{ kt: 172 }, 'Touch down a little faster'], [{ kt: 172, down: 4600, stop: 12500 }, 'Touch down earlier'],
    [{ lat: 60, stopLat: 60 }, 'Line up with the center line earlier'], [{ lat: 4, stopLat: 120 }, 'Steer back to the center line after the touchdown'], [{ nose: 6 }, 'Lower the nose more slowly'], [{ ogs: 120 }, 'Stay closer to the diamond in the dive'], [{ sink: 0.8, ogs: 45, hac: 1500 }, 'Stay closer to the diamond in the turn'], [{ peak: 345 }, 'Keep 300 kt in the dive'],
    [{ bounces: 2 }, 'Keep the nose still when the wheels touch'], [{ down: -200 }, 'Stay in the air until the runway is below you'], [{ outcome: 'excursion', stopLat: 300 }, 'Steer to stay on the runway'], [{ off: { t: 5, max: 40 } }, 'Steer to stay on the runway'],
    [{ tyres: 1, why: { brakes: 1 } }, 'Brake gently above 140 kt'], [{ tyres: 1, why: { sink: 1 }, sink: 6 }, 'Touch down more gently'],
  ]) { const { card, line } = after(o); assert.equal(line, want, `${JSON.stringify(o)}: ${card.total} ${card.cap} ${card.items.map((i) => `${i.id} ${i.points}/${i.max}`)}`); }
  assert.equal(after({}, { assist: 'cadet', record: { handsLow: 0 } }).line, 'Fly the last 300 ft yourself');
});
test('nothing to say: a very good landing, practice, free flight, the computer, a crash', () => {
  const good = after({ down: 2500, lat: 1, stopLat: 1, sink: 1.5, ogs: 5 }); assert.ok(good.card.total >= 950, `${good.card.total}`); assert.equal(good.line, '');
  const poor = { sink: 7, down: 5200, stop: 13000 }; assert.notEqual(after(poor).line, ''); assert.equal(after(poor, { m: flownFrom(missionById('sts-1'), 'final') }).line, ''); assert.equal(after(poor, { m: { ...M, group: 'free' } }).line, ''); assert.equal(after(poor, { record: { autopilotUsed: true } }).line, '');
  assert.equal(landingAdvice(scoreRun(freeze({}), M, 'pilot')), ''); for (const c of [null, undefined, {}, { facts: {} }, scoreRun(null, null)]) assert.equal(landingAdvice(c), '');
  assert.ok(after(poor, { m: flownFrom(missionById('sts-1'), 'final') }).card.why, 'then the card says why there are no stars');
});
test('real landings: the line is about the largest loss, and few are left without one', () => {
  let n = 0, silent = 0; const heard = new Set();
  for (let seed = 1; seed <= 60; seed++) {
    const m = missionById(['drill-flare', 'sts-26', 'sts-8', 'sts-41b'][seed % 4]), sim = new Sim(m, { seed }), c = createControls(), p = new HumanPilot(['novice', 'average', 'expert'][seed % 3], seed * 7919 + 13); while (!sim.over) { p.step(1 / 120, sim.state, c); sim.step(c); sim.events.length = 0; }
    if (sim.record.outcome === 'crash') continue; const card = scoreRun(sim.record, m, 'pilot'), line = landingAdvice(card), worst = Math.max(...card.items.map((i) => i.max - i.points)); n++; heard.add(line);
    if (!line) { silent++; assert.ok(card.total >= 950 || (worst <= 12 && card.stars === 3), `${seed}: ${card.total}, ${worst} lost on one row, and nothing said`); } else assert.ok(line.length <= 55 && !/[.!?:;]/.test(line), line);
    assert.ok(!/center line/.test(line) || Math.abs(card.facts.lateralFt) > 5 || Math.abs(card.facts.stopLateralFt) > 5, `${seed}: ${line}`); if (/more gently/.test(line)) assert.ok(card.facts.worstSinkFtS > 2, line); if (/a little faster/.test(line)) assert.ok(card.facts.kt < targetTouchdownKt(m), line);
  }
  assert.ok(n > 30 && silent < n / 2 && heard.size >= 5, `${n} landings, ${silent} without a line, ${[...heard].join(' | ')}`);
});
