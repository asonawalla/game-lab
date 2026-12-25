// The hints in flight: their words for every device, and the moments they are for. (In real flights: content-coach.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRILL_HINTS, FIRST_FLIGHT_HINTS, CORRECTIONS, HAND_CORRECTIONS, LEG_HINTS, COACH, createHintRunner, formatHint, hintsFor } from '../src/game/coach.js';
import { Sim, DT } from '../src/sim/sim.js';
import { GUID } from '../src/sim/guidance.js';
import { createControls, createState, GEAR, PHASE } from '../src/shared/state.js';
import { FT2M, KT2MS, MS2KT, M2FT, RAD } from '../src/shared/units.js';
import { MISSIONS, missionById } from '../src/game/missions.js';
import { HumanPilot } from './pilots.mjs';
import { createPrompts, pullAdvice } from '../src/ui/prompts.js';
import { Lever } from '../src/ui/thumbs.js';
import { thumbWords } from '../src/game/thumbs.js';

test('numbers in the hints are the numbers in the sim', () => {
  const all = [...Object.values(DRILL_HINTS).flat(), ...FIRST_FLIGHT_HINTS, ...CORRECTIONS, ...HAND_CORRECTIONS, ...LEG_HINTS].map((h) => h.text);
  const every = (re, value) => { let n = 0; for (const t of all) for (const m of t.matchAll(re)) { assert.ok(Math.abs(Number(m[1].replace(',', '')) - value) <= 1, `"${t}", is ${value}`); n++; } assert.ok(n >= 1, `${re}`); };
  every(/([\d,]+) ft/g, GUID.preflareAlt * M2FT); every(/Almost (300) kt/g, GUID.easOgs * MS2KT);
  const fast = new Sim(missionById('drill-speed'), { seed: 3 }).state; assert.ok(Math.abs((fast.eas - GUID.easOgs) * MS2KT - 38) < 3, 'almost 40 kt too fast');
});

test('hint text is complete for keyboard, inverted keyboard, gamepad and mouse', () => {
  for (const list of [...Object.values(DRILL_HINTS), FIRST_FLIGHT_HINTS]) for (const h of list) for (const device of ['keys', 'pad', 'mouse']) for (const invertPitch of [false, true]) { const t = formatHint(h, { device, invertPitch }); assert.ok(t.length > 5 && t.length < 90 && !/[<>]|undefined/.test(t), t); }
  const pull = DRILL_HINTS['drill-flare'].find((h) => h.template.startsWith('<up> now')), say = (hand) => formatHint(pull, hand).split('.')[0];
  assert.equal(pull.text, 'Press the Down arrow now. Follow the diamond.'); assert.equal(say({ invertPitch: true }), 'Press the Up arrow now'); assert.equal(say({ invertStick: true }), 'Press the Down arrow now');
  assert.equal(say({ device: 'pad' }), 'Pull the stick back now'); assert.equal(say({ device: 'pad', invertStick: true }), 'Push the stick forward now'); assert.equal(say({ device: 'mouse' }), 'Pull the mouse back now'); assert.equal(say({ device: 'mouse', invertStick: true, invertPitch: true }), 'Push the mouse forward now');
  for (const h of CORRECTIONS.flatMap((k) => [k, ...(k.more || [])])) for (const device of ['keys', 'pad', 'mouse']) for (const invertPitch of [false, true]) { const t = formatHint(h, { device, invertPitch }); assert.ok(t.length < 58 && !/[<>]|undefined/.test(t), t); }
  assert.equal(hintsFor('sts-1'), null); assert.ok(hintsFor('sts-1', { novice: true }).length > 10); assert.equal(hintsFor('sts-1', { assist: 'cadet' }), hintsFor('sts-1', { novice: true })); assert.equal(hintsFor('sts-1', { assist: 'commander' }), null);
  assert.equal(hintsFor('constructor'), null); assert.equal(createHintRunner(null).update(createState(), DT), null);
});

const ID_LIKE = Object.keys(DRILL_HINTS).concat('sts-8');
test('at a desk no hint says what a key prompt says: not in the words, and not in flight', () => {
  const PROMPT_WORDS = /\bnow\b|ease off|landing gear|chute|lower the nose|brake\b(?<!speedbrake)|\bsteer\b/i;
  for (const id of ID_LIKE) for (const assist of ['pilot', 'cadet']) for (const chute of [true, false]) for (const h of hintsFor(id, { novice: true, assist, chute })) assert.doesNotMatch(h.text, PROMPT_WORDS);
  for (const h of CORRECTIONS) assert.doesNotMatch(h.text, /ease off|landing gear|chute|\bsteer\b/i);
  // Without prompts, and in the hand, where they are only lights, the words stay.
  for (const id of ID_LIKE) for (const o of [{ assist: 'commander' }, { hands: true }]) { const all = hintsFor(id, { novice: true, ...o }).map((h) => h.template).join(' | '); for (const what of ['<up> now', '<gear>', '<chute>', 'Lower the nose slowly. <down>', '<brakes>']) assert.ok(all.includes(what), `${id} ${JSON.stringify(o)}: ${what}`); }
  const SAME = { pull: /raise the nose|raising the nose|down arrow/i, ease: /lower the nose|up arrow|ease off/i, gear: /landing gear/i, chute: /chute/i, nose: /lower the nose|up arrow/i, brake: /\bbrake\b/i, left: /steer|left arrow/i, right: /steer|right arrow/i, steer: /steer/i };
  const twice = {}; let both = 0;
  for (const id of ID_LIKE) for (let seed = 1; seed <= 6; seed++) {
    const m = missionById(id), sim = new Sim(m, { seed, assist: 'pilot' }), c = createControls(), pilot = new HumanPilot('novice', seed * 7919 + 13), run = createHintRunner(hintsFor(id, { novice: true, chute: m.chute })), prompts = createPrompts(() => {}), info = { device: 'keys', chute: m.chute, assist: 'pilot', coach: true, replay: false };
    while (!sim.over) { pilot.step(DT, sim.state, c); sim.step(c); sim.events.length = 0; const h = run.update(sim.state, DT); prompts.update(sim.state, info, true); for (const k in SAME) if (h && prompts.on[k]) { both++; if (SAME[k].test(h.text)) twice[`${k} + ${h.text}`] = (twice[`${k} + ${h.text}`] || 0) + DT; } }
  }
  assert.ok(both > 1000, 'hints and prompts do stand together'); for (const [what, seconds] of Object.entries(twice)) assert.ok(seconds < 0.5, `${seconds.toFixed(1)} s of ${what}`);
});

/** Every sentence a pair of thumbs can be shown in flight, both ways round. */
const thumbHints = (invertStick) => [...Object.values(DRILL_HINTS).flat(), ...FIRST_FLIGHT_HINTS, ...HAND_CORRECTIONS.flatMap((k) => [k, ...(k.more || [])]), ...['drill-flare', 'sts-90', 'sts-26'].flatMap((id) => hintsFor(id, { novice: true, chute: false, hands: true }))].map((h) => [h, formatHint(h, { device: 'touch', invertStick })]);
const NAMES_A_KEY = /\b(press|click|key|keys|keyboard|mouse|arrow|space|esc|enter|trigger|bumper|right stick|left stick|back stick|stick back|stick forward)\b|<|>|undefined|\b[A-Z]\b(?!')/i;
test('thumbs: no hint names a key, each fits a small caption, and what is about the nose says where the thumb goes', () => {
  for (const invertStick of [false, true]) {
    const all = thumbHints(invertStick); assert.ok(all.length > 60);
    for (const [h, t] of all) {
      assert.ok(t.length > 5 && t.length <= 96 && !NAMES_A_KEY.test(t.replace(/\bA\b|\ba\b/g, '')), t); assert.ok(/^[A-Z]/.test(t) && !/[.!?] [a-z]/.test(t), t);
      if (/<up>/.test(h.touch || h.template)) assert.match(t, invertStick ? /push the stick up/i : /pull the stick down/i, t); if (/<down>/.test(h.touch || h.template)) assert.match(t, invertStick ? /ease the stick down/i : /ease the stick up/i, t);
      if (/to (?:raise|lower) the nose/.test(t)) assert.equal(/to raise/.test(t), /stick down/i.test(t) !== invertStick, `the wrong way round: ${t}`);
    }
    for (const h of HAND_CORRECTIONS.flatMap((k) => [k, ...(k.more || [])])) { const t = formatHint(h, { device: 'touch', invertStick }); assert.ok(t.length <= 62, t); }
  }
  // The first thing anybody reads who flies with thumbs, on the first drill and on any other first flight: down the glass is towards you, and that raises the nose.
  for (const list of [DRILL_HINTS['drill-flare'], FIRST_FLIGHT_HINTS]) { assert.match(formatHint(list[0], { device: 'touch' }), /Pull the stick down, toward you, to raise the nose\.$/); assert.match(formatHint(list[0], { device: 'touch', invertStick: true }), /Push the stick up, away from you, to raise the nose\.$/); }
  const say = (start) => formatHint(DRILL_HINTS['drill-flare'].find((h) => h.template.startsWith(start)), { device: 'touch', invertPitch: true });
  assert.equal(say('<up> now'), 'Pull the stick down now. Follow the diamond.', 'the setting about the keys is not for thumbs'); assert.equal(say('<gear>'), 'Tap GEAR to lower the landing gear.'); assert.equal(say('<brakes>'), 'Hold BRAKE. Steer with the stick.');
});

test('thumbs: the words go the way the glass goes', () => {
  const l = new Lever(); l.way = 100; l.grab(0, 0.5); l.move(20); l.move(60); const down = l.at > 0.5; assert.notEqual(l.at, 0.5);   // the lever of ui/touch.js, dragged down the glass
  for (const inv of [false, true]) { const w = thumbWords(inv); assert.match(w.open, down ? /lever down/ : /lever up/); assert.match(w.close, down ? /lever up/ : /lever down/); }
});

const DESK = ['This steep dive', 'Wait. Press the Down arrow at 2,000', 'Follow the diamond.', 'Follow the diamond and', 'Look at', 'Keep raising', 'Keep the nose'];
const WORDS = ['This steep dive', 'Wait. Press the Down arrow at 2,000', 'Press the Down arrow now', 'Follow the diamond and', 'Press G', 'Look at', 'Keep raising', 'Keep the nose', 'Lower the nose', 'Hold B to brake'];
test('flying a drill shows its hints in order, each once', () => {
  for (const id of Object.keys(DRILL_HINTS)) for (const assist of ['pilot', 'commander']) {
    const list = hintsFor(id, { assist }); assert.ok(MISSIONS.some((m) => m.id === id)); for (const h of [...list, ...CORRECTIONS]) assert.equal(typeof h.when(createState()), 'boolean', `${id}: ${h.text}`);
    const sim = new Sim(missionById(id), { seed: 3 }), c = createControls(), run = createHintRunner(list), log = []; c.autopilot = true; let prev = null;
    while (!sim.over) { sim.step(c); sim.state.autopilot = false; const h = run.update(sim.state, DT); if (h && h !== prev) log.push(h); prev = h; }     // the computer's hand, taken for a very good pilot's: to a computer the coach says nothing
    assert.ok(!log.some((h) => CORRECTIONS.includes(h)), `${id}: nothing to correct on a textbook run`);
    assert.equal(new Set(log).size, log.length); assert.deepEqual(log, list.filter((h) => log.includes(h)), id); assert.ok(log.length >= 6, `${id}: ${log.length}`); assert.ok(log.some((h) => /^Follow the diamond\.$|arrow now/.test(h.text)), id);
    if (id === 'drill-flare') (assist === 'pilot' ? DESK : WORDS).forEach((t, i) => assert.ok(log[i]?.text.startsWith(t), `${id} ${i}: ${log[i]?.text}, expected ${t}`));
  }
});

test('with the display dark no hint speaks of what it would show, and the call to pull stays', () => {
  const m = missionById('special-eyes'), told = { true: new Set(), false: new Set() };
  for (const hands of [false, true]) for (let seed = 1; seed <= 4; seed++) {
    const sim = new Sim(m, { seed, assist: 'pilot' }), c = createControls(), pilot = new HumanPilot('novice', seed), run = createHintRunner(hintsFor(m.id, { novice: true, hands }), hands ? HAND_CORRECTIONS : CORRECTIONS); let lit = 0;
    while (!sim.over) { pilot.step(DT, sim.state, c); sim.step(c); sim.events.length = 0; const h = run.update(sim.state, DT, c.pitch), text = h && formatHint(h, { device: hands ? 'touch' : 'keys' }); if (!h) continue; if (sim.state.failures.includes('HUD_FAIL')) told[hands].add(text); else if (/diamond/.test(text)) lit++; }
    assert.ok(lit > 0, 'before that it does');
  }
  for (const hands of [false, true]) { assert.ok(told[hands].size > 4); for (const t of told[hands]) assert.ok(t.length > 5 && !/diamond|flight path|undefined|</.test(t), t); }
  assert.ok(told.true.has('Pull the stick down now.'), [...told.true].join(' | '));
});

// --- Coaching off the ideal path ---------------------------------------------------------------------------------------------------------
/** A moment in the air as the view state has it. ft, kt, deg, ft/s. */
function moment(o) {
  const s = createState(), v = { alt: 400, kt: 230, gamma: -3, cmd: -3, sink: 12, pitch: 6, roll: 0, z: 1200, x: 0, cue: 1, phase: PHASE.PREFLARE, hErr: 0, gear: GEAR.LOCKED, bank: 0, ...o };
  s.t = 60; s.phase = v.phase; s.radAlt = v.alt * FT2M; s.eas = s.gs = v.kt * KT2MS; s.gamma = v.gamma * RAD; s.vs = -v.sink * FT2M; s.pitch = v.pitch * RAD; s.roll = v.roll * RAD; s.pos.x = v.x; s.pos.y = s.radAlt; s.pos.z = v.z; s.gear = v.gear; s.mach = v.kt / 600;
  s.guid.gammaCmd = v.cmd * RAD; s.guid.flareCue = v.cue; s.guid.hErr = v.hErr; s.guid.bankCmd = v.bank * RAD; s.guid.rangeToGo = v.z; return s;
}
const [SLOW, BALLOON, SETTLE, TOO_HIGH, HIGH] = CORRECTIONS, [HAND_SLOW, , EASE, STILL, BELOW] = HAND_CORRECTIONS, DESK_FIRST = hintsFor('sts-8', { novice: true });
const runner = (list, hands = false) => createHintRunner(list, hands ? HAND_CORRECTIONS : CORRECTIONS);
function shown(list, s, seconds, run = runner(list), pull = 0) { const log = []; let prev = null; for (let t = 0; t < seconds; t += DT) { const h = run.update(s, DT, pull); if (h && h !== prev) log.push(h); prev = h; } return log; }

/** A runner that has already coached the dive down to 2,500 ft, so that what follows is only about what happens next. */
function primed(list, hands = false) { const run = runner(list, hands); for (const alt of [9000, 6000, 3000, 2500]) { const s = moment({ alt, kt: 300, gamma: -19, cmd: -19, sink: 170, z: alt, cue: 0, phase: PHASE.OGS, pitch: -14 }); for (let t = 0; t < 7; t += DT) run.update(s, DT); } return run; }

test('off the ideal path the coach says what to do about it, and the script waits', () => {
  assert.deepEqual([SLOW, BALLOON, SETTLE, TOO_HIGH, HIGH, EASE, STILL, BELOW].map((h) => h.text), ['Too slow. Press the Up arrow to lower the nose.', 'Climbing again. Let the shuttle sink.', 'Keep the nose where it is.', 'Too high. Press the Up arrow a little.', 'Too high. Press the Up arrow a little.', 'Too much. Ease off.', 'Still too high. Press the Up arrow.', 'Below the diamond. Press the Down arrow.']);
  for (const id of ID_LIKE) for (const hands of [false, true]) {
    const list = hintsFor(id, { novice: true, hands }), ready = () => primed(list, hands), say = (log) => log.map((h) => h.text).join(' | ');
    // Ballooned to 400 ft at 215 kt and climbing: at a desk the prompt says "Ease off". Then the same at 178 kt, which is worse.
    const ballooned = shown(list, moment({ gamma: 2, sink: -13, pitch: 10, kt: 215 }), 20, ready(), 0.5); if (hands) assert.ok(ballooned.length >= 2 && ballooned.every((h) => h === EASE), say(ballooned)); else assert.deepEqual(ballooned, []);
    const slow = shown(list, moment({ kt: 178, gamma: 1, sink: -5, pitch: 12 }), 20, ready(), 0.5); if (hands) { assert.equal(slow[0], HAND_SLOW); assert.ok(slow.every((h) => HAND_CORRECTIONS.includes(h)), say(slow)); } else assert.deepEqual(slow, []);
    if (!hands) assert.equal(shown(list, moment({ kt: 178, gamma: -4, cmd: -4 }), 2, ready())[0], SLOW, 'no prompt, so the hint says it');
    for (const [alt, want] of [[20, SETTLE], [40, TOO_HIGH]]) assert.equal(shown(list, moment({ alt, kt: 200, sink: 0, gamma: 0, cmd: -0.5, pitch: 8, z: -300 }), 2, ready())[0], want); assert.match(shown(list, moment({ alt: 250, kt: 250, z: 100, hErr: 45, gamma: -2 }), 2, ready())[0].text, /^Too high/);
  }
  // High, slow and falling: this will not be a long landing, it will be here.
  const spent = shown(DESK_FIRST, moment({ alt: 2400, kt: 135, sink: 95, gamma: -24, cmd: -11, z: 0, hErr: 400 }), 30, primed(DESK_FIRST)); assert.ok(spent.length >= 2 && spent.every((h) => h === SLOW), spent.map((h) => h.text).join(' | '));
  // Up again after the first touchdown: that is where most second landings go wrong. A skip is held, a balloon is not: let go, or the speed is gone up there.
  const skip = (o) => shown(DESK_FIRST, moment({ kt: 192, gamma: 0, cmd: -1.2, pitch: 11.5, z: -1000, phase: PHASE.ROLLOUT, ...o }), 1.5, primed(DESK_FIRST))[0];
  assert.equal(skip({ alt: 24, sink: -4 }), BALLOON); assert.equal(skip({ alt: 8, sink: -4 }), BALLOON, 'still low, but on its way up'); for (const o of [{ alt: 2, sink: -1 }, { alt: 2, sink: 2 }, { alt: 7, sink: 3 }]) assert.equal(skip({ kt: 200, ...o }).text, 'Keep the nose where it is.');
  assert.equal(shown(DESK_FIRST, moment({ alt: 30, kt: 205, sink: -3, gamma: 0.5, cmd: -0.8, pitch: 9, z: -400, phase: PHASE.FLARE }), 1, primed(DESK_FIRST))[0], BALLOON, 'climbing in the flare');
  for (const o of [{ kt: 240, gamma: -8, cmd: -8, alt: 1200, sink: 55, z: 2600 }, { alt: 20, kt: 201, gamma: -0.6, cmd: -0.6, sink: 3, z: -400, pitch: 8 }]) assert.ok(shown(DESK_FIRST, moment(o), 6).every((h) => !CORRECTIONS.includes(h)), 'on the path there is nothing to correct');
});

test('the last feet: held down to the touchdown speed, let down below it, and never held from too high or too far', () => {
  const low = (o, list = hintsFor('drill-flare')) => shown(list, moment({ alt: 20, kt: 201, gamma: -0.6, cmd: -0.6, sink: 3, z: -400, pitch: 8, phase: PHASE.FLARE, ...o }), 2, primed(list)).at(-1)?.text || '';
  assert.match(low({}), /^Keep raising/); assert.equal(low({ kt: 191 }), 'Slow enough. Let the shuttle touch down.'); assert.equal(low({ kt: 215, z: -3700 * FT2M }), 'Far enough. Let the shuttle touch down.');
  const heavy = hintsFor('sts-90', { novice: true }); assert.ok(missionById('sts-90').massKg > GUID.heavyKg); assert.match(low({ kt: 210 }, heavy), /^Keep raising/); assert.equal(low({}, heavy), 'Slow enough. Let the shuttle touch down.'); assert.equal(low({}, hintsFor('free', { novice: true, massKg: 105000 })), 'Slow enough. Let the shuttle touch down.');
  const still = { sink: 0, gamma: 0, cmd: -0.5 }; assert.equal(low({ ...still, kt: 185 }), SETTLE.text); assert.notEqual(low({ ...still, kt: 164 }), SETTLE.text, 'the wing holds nothing any more'); assert.equal(low({ ...still, alt: 45, kt: 185 }), TOO_HIGH.text);
  // High over the runway, but under the diamond a moment ago or right now: one word at a time.
  for (const [o, high] of [[{}, true], [{ cmd: 0 }, false]]) assert.equal(shown(DESK_FIRST, moment({ alt: 250, kt: 250, z: 100, hErr: 45, gamma: -2, ...o }), 6, primed(DESK_FIRST)).includes(HIGH), high);
});
test('landed but no star yet: corrections without a script, and after the first star silence', () => {
  const list = hintsFor('sts-26', { novice: false, assist: 'pilot', learning: true }); assert.ok(Array.isArray(list) && Object.isFrozen(list) && list.length === 0); assert.equal(list, hintsFor('sts-1', { learning: true }), 'one and the same for all');
  for (const o of [{}, { learning: false }, { learning: true, assist: 'commander' }]) assert.equal(hintsFor('sts-26', { novice: false, assist: 'pilot', ...o }), null);
  assert.equal(hintsFor('sts-26', { novice: true, learning: true }), hintsFor('sts-26', { novice: true })); assert.equal(hintsFor('drill-hac', { learning: true }), hintsFor('drill-hac')); assert.equal(hintsFor('sts-26', { assist: 'cadet', learning: true }), hintsFor('sts-26', { assist: 'cadet' }));
  assert.equal(shown(list, moment({ gamma: 2, sink: -13, pitch: 10, kt: 215 }), 3, runner(list, true), 0.5)[0], EASE); assert.equal(shown(list, moment({ kt: 178, gamma: -4, cmd: -4 }), 3)[0], SLOW); assert.deepEqual(shown(list, moment({ kt: 240, gamma: -8, cmd: -8, alt: 1200, sink: 55, z: 2600 }), 10), []);
});

test('a correction comes back only after a rest, and the gear call is never talked over', () => {
  const list = hintsFor('sts-8', { novice: true, hands: true }), s = moment({ gamma: 2, sink: -13, pitch: 10 }), run = runner(list, true); let last = -99, prev = null, n = 0;
  for (let t = 0; t < 40; t += DT) { const h = run.update(s, DT, 0.5); if (h === EASE && prev !== EASE) { assert.ok(t - last >= COACH.rest, `${(t - last).toFixed(1)} s`); n++; } if (h === EASE) last = t; prev = h; } assert.ok(n >= 4, `${n} times in 40 s`);
  const low = moment({ alt: 290, kt: 230, gamma: -2, cmd: -2, gear: GEAR.UP, sink: 10 }), g = runner(list, true); assert.match(shown(null, low, 0.5, g).at(-1).text, /to lower the landing gear/); low.vs = 3; low.gamma = 2 * RAD; assert.match(g.update(low, 0.6, 0.5).text, /to lower the landing gear/); low.gear = GEAR.LOCKED; let h = null; for (let i = 0; i < 240; i++) h = g.update(low, DT, 0.5); assert.equal(h, EASE);
});

test('the pull is called while guidance wants more nose, and only then', () => {
  const list = hintsFor('sts-8', { novice: true, hands: true }), pull = (o) => shown(list, moment({ alt: 1900, kt: 295, sink: 170, z: 3800, ...o }), 3, runner(list, true)).some((h) => /arrow now/.test(h.text)); assert.ok(pull({ gamma: -19, cmd: -17 })); assert.ok(!pull({ gamma: -12, cmd: -12.3 })); assert.ok(!pull({ gamma: -9, cmd: -12 })); assert.ok(!pull({ gamma: -19, cmd: -17, kt: 180 }), 'not when it is too slow for that');
});

test('a line that is true only for a moment is not shown for a moment', () => {
  const run = primed(DESK_FIRST), on = moment({ alt: 80, kt: 225, gamma: -1.5, cmd: -1.5, sink: 6, z: 300, phase: PHASE.IGS }), off = moment({ alt: 80, kt: 225, gamma: -1.5, cmd: -1.5, sink: 6, z: 300, phase: PHASE.IGS }); off.vs = 1; const far = DESK_FIRST.find((h) => h.text.startsWith('Look at the far end'));
  for (let k = 0; k < 6; k++) { for (let t = 0; t < far.after - 0.1; t += DT) assert.notEqual(run.update(on, DT), far, `flash ${k}`); for (let t = 0; t < 0.3; t += DT) assert.notEqual(run.update(off, DT), far); }
  let up = 0; for (let t = 0; t < 1; t += DT) if (run.update(on, DT) === far) up += DT; assert.ok(up > 0.5, 'and when it lasts, it comes'); for (let t = 0; t < 3; t += DT) if (run.update(off, DT) === far) up += DT; assert.ok(up > 1.1 && up < 1.6, `it stands ${up.toFixed(1)} s, long enough to read it`);
});

test('the practice of the speed: too fast again is said as well as too slow, for as long as it takes', () => {
  for (const hands of [false, true]) {
    const run = runner(hintsFor('drill-speed', { novice: true, hands }), hands), log = []; let t = 0, prev = null;
    const fly = (kt, seconds, boards = 0.5) => { for (const end = t + seconds; t < end; t += DT) { const s = moment({ alt: 9000, kt, gamma: -19, cmd: -19, sink: 170, z: 9000, cue: 0, phase: PHASE.OGS, pitch: -14 }); s.t = t; s.speedbrakeAuto = false; s.speedbrakeCmd = s.speedbrake = boards; const h = run.update(s, DT); if (h && h !== prev) log.push(h.text.split('.')[0]); prev = h; } };
    fly(338, 6, 0); fly(325, 5, 0.9); assert.ok(!log.includes('Too fast'), `on the way down it is not said: ${log}`); fly(310, 5, 0.6); log.length = 0;
    fly(304, 2, 0.1); fly(315, 3, 0.1); assert.deepEqual(log, ['Too fast']); fly(325, 14, 0.1); assert.deepEqual(log, ['Too fast', 'Too fast'], 'again after a while'); fly(299, 3); fly(288, 5, 0.9); assert.deepEqual(log.slice(2), ['Too slow']); fly(312, 5, 0.1); assert.deepEqual(log.slice(3), ['Too fast'], 'and the other way round');
  }
});

test('no chute, no chute call; and the turn is named the way the diamond points', () => {
  for (const id of ['sts-1', 'sts-8', ...Object.keys(DRILL_HINTS)]) for (const o of [{ novice: true, hands: true }, { assist: 'cadet', hands: true }]) {
    const list = hintsFor(id, { ...o, chute: false }); for (const h of list) for (const device of ['keys', 'pad', 'mouse']) assert.ok(!/chute/i.test(formatHint(h, { device })), h.text);
    assert.equal(list, hintsFor(id, { ...o, chute: false }), 'the same object every time'); assert.ok(hintsFor(id, { ...o, chute: true }).some((h) => /chute/.test(h.text)));
  }
  for (const id of ['drill-hac', 'sts-1', 'sts-3']) for (const bank of [35, -35]) for (const hand of [1, -1]) { const s = moment({ alt: 20000, kt: 280, gamma: -12, cmd: -12, z: 15000, x: 5000, cue: 0, bank, sink: 100, phase: PHASE.HAC }); s.guid.hac.active = true; s.guid.hac.side = hand; s.guid.hac.dir = Math.sign(bank); s.guid.hac.turnRemaining = 3; const roll = shown(hintsFor(id, { novice: true }), s, 12).filter((h) => /^Start the turn/.test(h.text)); assert.equal(roll.length, 1); assert.match(roll[0].text, bank > 0 ? /Right arrow/ : /Left arrow/);
    s.guid.hac.dir *= -1; assert.equal(shown(hintsFor(id, { novice: true }), s, 12).filter((h) => /^Start the turn/.test(h.text)).length, 0, 'a correction the other way is not the turn'); }
  // And flown, both ways round and for real: at the moment it is said, the word and bankCmd agree.
  for (const id of ['drill-hac', 'sts-1', 'sts-3', 'sts-49']) { const m = missionById(id), sim = new Sim(m, { seed: 3 }), c = createControls(), run = createHintRunner(hintsFor(id, { novice: true, chute: m.chute })); c.autopilot = true; let prev = null; let rolled = 0; while (!sim.over) { sim.step(c); sim.state.autopilot = false; const h = run.update(sim.state, DT); if (h !== prev && /^Start the turn/.test(h?.text)) { rolled++; assert.equal(/Right/.test(h.text), sim.state.guid.bankCmd > 0, id); } prev = h; } assert.equal(rolled, id === 'sts-49' ? 0 : 1, id); }
});

test('real first flights: beginners get corrections, and never advice the flight contradicts', () => {
  for (const hands of [false, true]) {
    let said = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const m = missionById('sts-8'), sim = new Sim(m, { seed, assist: 'pilot' }), c = createControls(), pilot = new HumanPilot('novice', seed * 7919 + 13), run = runner(hintsFor('sts-8', { novice: true, chute: m.chute, hands }), hands); let prev = null, nose = 0;
      while (!sim.over) {
        pilot.step(DT, sim.state, c); sim.step(c); const s = sim.state, h = run.update(s, DT, c.pitch); nose = s.phase === PHASE.ROLLOUT ? 0 : pullAdvice(s, nose); if (!h || h === prev) { prev = h; continue; } prev = h; const kt = s.eas * MS2KT, at = `seed ${seed} at ${s.t.toFixed(1)}: ${h.text}`;
        if ((hands ? HAND_CORRECTIONS : CORRECTIONS).includes(h)) said++; if (h === EASE || h === STILL) assert.ok(nose < 0, at); if (h === BELOW || /arrow now/.test(h.text)) assert.ok(nose > 0, at); if (/^Climbing again/.test(h.text)) assert.ok(s.vs > -1.6 && !s.wowMain, at); if (/^Too slow/.test(h.text)) assert.ok(kt < 190.5 && !s.wowMain && (hands || nose === 0), at);
        if (/^(Keep raising|Follow the diamond and|Look at)/.test(h.text) && !s.wowMain) assert.ok(s.vs < 0.4 && kt > 177, at); assert.ok(!/chute/i.test(h.text), at);
      }
    }
    assert.ok(said >= 6, `${said} corrections in 24 flights`);
  }
});
