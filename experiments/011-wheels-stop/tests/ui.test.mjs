// The interface without a browser: the key prompts, the words, what a screen decides, and what the shell does with keys and fingers on a page made of nothing.
// How it looks is a matter for the eye (tools/screens.mjs) and for tools/rules.mjs, which measures it on real pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HumanPilot, shapeKey } from './pilots.mjs';
import { page } from './ui.fixtures.mjs';

const { createPrompts, noseFalling, pullAdvice, sinking, steerAdvice, PROMPT } = await import('../src/ui/prompts.js');
const { clock, group, joinKeys, joinSaid } = await import('../src/ui/format.js');
const { capsFor, controlsOf, CONTROLS } = await import('../src/ui/controls.js');
const { WORDS } = await import('../src/ui/display.js');
const { createHold, pickBeside, pickRow } = await import('../src/ui/nav.js');
const { largestGap, placeFor, GAP, GAP_HAND } = await import('../src/ui/gap.js');
const { fitsWindow, isWide, scaleOf, shapeOf, POCKET, WINDOWS } = await import('../src/ui/shape.js');
const { formatAddress, parseAddress } = await import('../src/ui/address.js');
const { Taps, TAP } = await import('../src/ui/taps.js');
const { NOTICES, noticeText, saveNote, weekDue } = await import('../src/ui/notice.js');
const { lockLine, plateSize, twoLines } = await import('../src/ui/menu.js');
const { nextAfter } = await import('../src/ui/landing.js');
const { columnsFor, createAsker, icon, sliderRow } = await import('../src/ui/kit.js');
const { freeValue } = await import('../src/ui/free.js');
const { spotOf } = await import('../src/ui/records.js');
const { createUI } = await import('../src/ui/ui.js');
const { computeLayout } = await import('../src/shared/layout.js');
const { HUD_TUNE } = await import('../src/hud/hud.js');
const { CORRECTIONS, formatHint, hintsFor } = await import('../src/game/coach.js');
const { createProgress } = await import('../src/game/progress.js');
const { Session, DT } = await import('../src/game/session.js');
const { MISSIONS, FREE_FLIGHT, missionById, createFreeFlight, prepareMission, runSeed, flownFrom, startsFor } = await import('../src/game/missions.js');
const { dailyMission } = await import('../src/game/daily.js');
const { createGround } = await import('../src/world/ground.js');
const { createControls, createState, PHASE, GEAR, GEAR_LIMIT, CHUTE } = await import('../src/shared/state.js');
const { makeRng } = await import('../src/shared/rng.js');
const { FT2M, G0, KT2MS, RAD } = await import('../src/shared/units.js');
const { Sim } = await import('../src/sim/sim.js');

// ------------------------------------------------------------------------------------------------ the prompts in flight
const info = { device: 'keys', chute: true, assist: 'pilot', coach: true, replay: false };
/** In the pull at 1,200 ft and 260 kt, `off` degrees above the commanded path. */
function inFlare(off, o = {}) { const s = createState(); s.nz = Math.cos(-8 * RAD); s.tas = 140; s.t = o.t ?? 20; s.phase = PHASE.PREFLARE; s.radAlt = (o.ft ?? 1200) * FT2M; s.eas = (o.kt ?? 260) * KT2MS; s.guid.flareCue = 1; s.guid.gammaCmd = -8 * RAD; s.gamma = (-8 + off) * RAD; s.vs = o.vs ?? -15; s.gear = GEAR.DOWN; return s; }
function rolling(o = {}) { const s = createState(); s.t = o.t ?? 60; s.phase = PHASE.ROLLOUT; s.wowMain = true; s.wowNose = o.nose !== false; s.gear = GEAR.DOWN; s.chute = CHUTE.FULL; s.gs = s.eas = (o.kt ?? 120) * KT2MS; s.vel.z = -s.gs; s.pos.x = (o.ft ?? 0) * FT2M; s.vel.x = o.drift ?? 0; s.wind.x = (o.cross ?? 0) * KT2MS; return s; }
const feed = (states, i = info, hints = true) => { const p = createPrompts(() => {}); for (const s of states) p.update(s, i, hints); return p.on; };

test('pull is said below the commanded path, ease off above it, and neither at 180 knots on the way down', () => {
  assert.equal(pullAdvice(inFlare(-3)), 1); assert.equal(pullAdvice(inFlare(0)), 0); assert.equal(pullAdvice(inFlare(3)), -1);
  assert.equal(pullAdvice(inFlare(0, { vs: 2 })), -1, 'climbing'); assert.equal(pullAdvice(inFlare(-6, { kt: 180 })), 0); assert.equal(pullAdvice(inFlare(-6, { ft: 300 })), 1, 'the last little flare is a pull too'); assert.equal(pullAdvice(inFlare(-6, { ft: 58 })), 0); assert.equal(pullAdvice(inFlare(6, { ft: 58 })), 0);
  const early = inFlare(-3); early.guid.flareCue = 0.5; assert.equal(pullAdvice(early), 0, 'not before the pull');
  let on = feed([inFlare(-3)]); assert.ok(on.pull && !on.ease); on = feed([inFlare(-3), inFlare(3)]); assert.ok(on.ease && !on.pull); on = feed([inFlare(-3), inFlare(-3, { kt: 180, t: 21 })]); assert.ok(!on.pull && !on.ease);
  assert.ok(!feed([inFlare(-3)], { ...info, coach: false }).pull); assert.ok(!feed([inFlare(-3)], info, false).pull, 'hints off'); assert.ok(!feed([inFlare(-3)], { ...info, replay: true }).pull);
});

test('steering is asked for when she drifts away or in a crosswind, brakes only while they make a difference', () => {
  assert.equal(steerAdvice(rolling(), 9), 0); assert.equal(steerAdvice(rolling({ ft: 30, drift: 1 }), 9), 2); assert.equal(steerAdvice(rolling({ ft: -30, drift: -1 }), 9), 3); assert.equal(steerAdvice(rolling({ ft: 30, drift: -1 }), 9), 0, 'already coming back');
  assert.equal(steerAdvice(rolling({ ft: 10, drift: 1 }), 9), 0); assert.equal(steerAdvice(rolling({ cross: 8 }), 1), 1); assert.equal(steerAdvice(rolling({ cross: 8 }), 9), 0); assert.equal(steerAdvice(rolling({ cross: 3 }), 1), 0);
  assert.ok(feed([rolling({ kt: 120 })]).brake); assert.ok(!feed([rolling({ kt: 39 })]).brake); assert.ok(!feed([rolling({ kt: 120, t: 60 }), rolling({ kt: 39, t: 70 })]).brake);
});

test('on real flares by unsteady hands no prompt changes more often than every 0.4 s, and it never asks to pull a slow or a climbing shuttle', () => {
  const m = missionById('drill-flare'), ground = createGround(m.site, m.runway); let changes = 0, pulls = 0;
  const pilots = [...[1, 2, 3].map((n) => new HumanPilot('novice', n)), ...[4, 5].map((n) => new HumanPilot('average', n)), { step(dt, s, c) { c.pitch = s.radAlt < 2000 * FT2M ? 1 : 0; } }]; // the last one just holds Down
  for (const p of pilots) {
    const S = new Session(m, { ground }), last = {}; let t = 0; const now = (id, on) => !on && (id === 'gear' || id === 'nose' || id === 'ease'); // these go at once when they have become wrong
    const P = createPrompts((id, on) => { if (last[id] !== undefined && !S.decided && !now(id, on)) assert.ok(t - last[id] >= PROMPT.dwell - 1e-6, `${id} after ${(t - last[id]).toFixed(2)} s`); last[id] = t; changes++; if (id === 'pull' && on) pulls++; });
    for (let i = 0; i < 90 / DT; i++) { p.step(DT, S.state, S.controls); const go = S.step(null); S.drain(() => {}); if (i % 2 === 0) { t = S.state.t; P.update(S.state, info, true); if (P.on.pull && t - last.pull > PROMPT.dwell) assert.ok(S.state.eas > 199 * KT2MS && S.state.vs < 1, `pull at ${(S.state.eas / KT2MS).toFixed(0)} kt, ${S.state.vs.toFixed(1)} m/s`); assert.ok(!(P.on.pull && P.on.ease)); } if (!go) break; }
  }
  assert.ok(changes > 20 && pulls >= 3, `${changes} changes, ${pulls} pulls`);
});

/** Somebody who does what the prompts say and nothing else, 0.2 to 0.6 s late, with a key as the stick. Below 60 ft there is no prompt, only short taps by eye. */
function literal(m, ground, seed, assist, letGo, watch = null) {
  const rng = makeRng(seed * 7919 + 3), late = Math.round(rng.range(0.2, 0.6) / DT), sim = new Sim(m, { seed: runSeed(m) + seed, assist, ground }), c = createControls(), P = createPrompts(() => {}), seen = [], i = { ...info, assist, chute: m.chute };
  for (let stick = 0; !sim.over; sim.events.length = 0) {
    const s = sim.state, on = P.on; if (sim.tick % 2 === 0) P.update(s, i, true);
    if (watch) watch(sim, on);
    seen.push([on.pull ? 1 : on.ease ? -1 : 0, on.gear, on.chute, on.nose, on.brake, s.radAlt / FT2M, -s.vs / FT2M]); if (seen.length > late + 1) seen.shift();
    const [dir, gear, chute, nose, brake, ft, fall] = seen[0], e = fall - 2.2 - ft / 5; let k = 0;
    if (s.wowMain) k = nose ? -1 : 0; else if (ft > 60) k = letGo && dir < 0 ? 0 : dir; else if (sim.tick % 60 <= (e > 4 ? 40 : 18)) k = e > 1 ? 1 : e < -2.5 && ft > 8 ? -1 : 0;
    c.pitch = stick = shapeKey(stick, k, DT); c.gear ||= gear; c.chute ||= chute; c.brake = brake || c.brake ? 1 : 0; sim.step(c);
  }
  return sim.record;
}
test('whoever does exactly what the prompts say gets down in one piece, also when "ease off" only means letting go', () => {
  for (const id of ['drill-flare', 'sts-26']) {
    const m = prepareMission(missionById(id)), ground = createGround(m.site, m.runway);
    for (const [assist, least] of [['pilot', 20], ['cadet', 24]]) for (const letGo of [false, true]) {
      const lost = []; for (let seed = 1; seed <= 25; seed++) { const r = literal(m, ground, seed, assist, letGo); if (r.outcome !== 'landed') lost.push(`${seed} ${r.crash?.reason || r.outcome}`); }
      assert.ok(25 - lost.length >= least, `${id}, ${assist}, ${letGo ? 'lets go' : 'pushes'}: ${25 - lost.length} of 25 down, lost ${lost.join(', ')}`);
    }
  }
});

test('the prompts read the diamond that is on the display: no word while the marker is in it', () => {
  assert.equal(PROMPT.lead, HUD_TUNE.leadGamma, 'prompt and display have to look equally far ahead');
  for (const nz of [0.6, 0.9, 1.3, 1.6]) for (const q of [-1.5, 0, 2]) for (const ft of [1500, 700, 200, 65]) {
    const s = inFlare(0, { ft }); s.nz = nz; s.q = q * RAD; const bend = Math.max(-0.08, Math.min(0.08, (nz - Math.cos(s.gamma)) * G0 / s.tas)); s.guid.gammaCmd = s.gamma + HUD_TUNE.leadGamma * bend - 1e-6;   // hud.js draws it on the marker
    assert.equal(pullAdvice(s), 0, `${nz} g, ${q} deg/s, ${ft} ft`); if (!q) { assert.equal(pullAdvice(s, 1), 0); assert.equal(pullAdvice(s, -1), 0); }
  }
});

/** deg the marker is under the diamond, as the display draws it. */
const under = (s) => (s.guid.gammaCmd - s.gamma - HUD_TUNE.leadGamma * Math.max(-0.08, Math.min(0.08, (s.nz * Math.cos(s.roll) - Math.cos(s.gamma)) * G0 / Math.max(s.tas, 60)))) / RAD;
test('"ease off" is never said while the marker is under the diamond, and never less than a second from "pull"', () => {
  const quick = (off, q) => { const s = inFlare(off); s.q = q * RAD; return s; };
  assert.equal(pullAdvice(quick(-0.4, 6)), 0, 'the nose is coming up fast, and the marker is not there yet'); assert.equal(pullAdvice(quick(-0.4, 6), -1), 0); assert.equal(pullAdvice(quick(1.4, 6)), -1); assert.equal(pullAdvice(inFlare(-0.4, { vs: 2 }), -1), 0);
  let eased = 0, turns = 0;
  for (const [id, assist] of [['drill-flare', 'cadet'], ['drill-flare', 'pilot'], ['sts-26', 'pilot'], ['sts-8', 'pilot']]) for (const skill of ['novice', 'average']) for (let seed = 1; seed <= 5; seed++) {
    const m = prepareMission(missionById(id)), sim = new Sim(m, { seed, assist, ground: createGround(m.site, m.runway) }), c = createControls(), p = new HumanPilot(skill, seed * 7919 + 13, { assist }), P = createPrompts(() => {}); let said = '', left = -9;
    while (!sim.over && !sim.state.wowMain) {
      p.step(DT, sim.state, c); sim.step(c); sim.events.length = 0; if (sim.tick % 2) continue; const s = sim.state, at = `${id} ${assist} ${skill} ${seed} at ${s.t.toFixed(2)}`; P.update(s, { ...info, assist }, true);
      if (P.on.ease) { eased++; assert.ok(under(s) <= 1e-9, `${at}: the marker is ${under(s).toFixed(2)} degrees under the diamond`); }
      const now = P.on.pull ? 'pull' : P.on.ease ? 'ease' : ''; if (!now) continue; if (said && said !== now) { turns++; assert.ok(s.t - left >= 1, `${at}: ${said} and ${now} within ${(s.t - left).toFixed(2)} s`); } said = now; left = s.t;
    }
  }
  assert.ok(eased > 2000 && turns > 20, `${eased} frames, ${turns} changes of mind`);
});

test('one push is enough for the nose, and the gear waits while the ground is the bigger problem', () => {
  // the nose prompt: gone within 0.3 s of the nose starting down, and not back
  for (const id of ['drill-flare', 'sts-26']) {
    const m = prepareMission(missionById(id)), ground = createGround(m.site, m.runway);
    for (let seed = 1; seed <= 12; seed++) {
      let start = -1, gone = -1, asked = false, back = false;
      literal(m, ground, seed, 'pilot', false, (sim, on) => { const s = sim.state; asked ||= on.nose; if (start < 0 && sim.derot && s.q < -0.3 * RAD) start = s.t; if (start >= 0 && gone < 0 && !on.nose) gone = s.t; if (gone >= 0 && on.nose) back = true; });
      assert.ok(asked && start >= 0 && gone - start <= 0.3 && !back, `${id} ${seed}: asked ${asked}, started ${start.toFixed(2)}, gone ${gone.toFixed(2)}, back ${back}`);
    }
  }
  const touched = (pitch, q, t) => { const s = rolling({ kt: 180, nose: false, t }); s.pitch = pitch * RAD; s.q = q * RAD; return s; };
  assert.ok(feed([touched(9, 0, 60)]).nose); assert.ok(!feed([touched(9, 0, 60), touched(9, -1.2, 60.02)]).nose, 'at once'); assert.ok(!feed([touched(9, -1.2, 60), touched(8, -0.7, 61)]).nose, 'still coming down');
  assert.ok(feed([touched(9, -1.2, 60), touched(8, -0.2, 61)]).nose, 'she stopped half way'); assert.ok(!feed([touched(9, -1.2, 60), touched(2.5, -0.2, 65)]).nose, 'as good as down'); assert.ok(!noseFalling(touched(2.5, -0.2, 65)), 'only if she came down');
  const hop = (q, t, wow = true) => { const s = touched(8, q, t); s.wowMain = wow; return s; }; assert.ok(!feed([hop(0, 60), hop(-1.6, 60.1), hop(-0.3, 60.2, false), hop(-0.2, 60.4), hop(-0.2, 60.6), hop(-1.6, 60.7)]).nose, 'a skip on the mains only stops her for a moment');
  assert.ok(feed([hop(0, 60), hop(-1.6, 60.1), hop(-0.3, 60.2, false), hop(-0.2, 60.4), hop(-0.2, 60.6), hop(-0.2, 60.9)]).nose, 'and if she stays up, he says so');
  // the gear
  const low = (caution, t) => { const s = inFlare(0, { ft: 250, t }); s.gear = GEAR.UP; s.caution = caution; return s; };
  assert.ok(feed([low('GEAR', 30)]).gear); for (const c of ['PULL UP', 'SINK RATE']) { assert.ok(sinking(low(c, 30))); assert.ok(!feed([low(c, 30)]).gear, c); assert.ok(!feed([low('GEAR', 30), low(c, 30.02)]).gear, `${c}: at once`); assert.ok(feed([low('GEAR', 30), low(c, 30.02), low('GEAR', 31)]).gear, 'and back'); }
  const fast = low('GEAR', 30); fast.eas = (GEAR_LIMIT.kt + 5) * KT2MS; assert.ok(!feed([fast]).gear, 'the game would not let it down');
});

// ------------------------------------------------------------------------------------------------ what is said, and how it breaks
test('hints break between thoughts: a number keeps its unit, a verb its key, a key its whole name', () => {
  const list = new Set(CORRECTIONS); for (const m of MISSIONS) for (const novice of [true, false]) for (const assist of ['cadet', 'pilot', 'commander']) for (const h of hintsFor(m.id, { novice, assist, chute: m.chute }) || []) list.add(h);
  assert.ok(list.size > 20);
  for (const h of list) for (const device of ['keys', 'pad', 'mouse']) {
    const plain = formatHint(h, { device }), t = joinKeys(plain); assert.equal(t.replace(/\u00a0/g, ' '), plain.replace(/\u00a0/g, ' '), 'not a word is changed');
    for (const line of t.split(/(?<=[.!?]) /).flatMap((x) => x.split(' ').slice(1))) assert.doesNotMatch(line, /^(?:degrees?|percent|seconds?|s|g|ft|feet|kt|knots|m|km\/h|miles?|arrows?|trigger|[A-Z])[.,:;]?$/, `a line can begin with "${line}": ${t}`);   // a sentence of its own may
    for (const name of plain.match(/(?:Down|Up|Left|Right) arrow|the (?:left|right) (?:stick|trigger)|stick (?:back|forward)|Z and X/gi) || []) assert.ok(t.includes(name.replace(/ /g, '\u00a0')), `"${name}" can be cut in two: ${t}`);
  }
});
test('no empty cap in any column, and the invert options turn the captions round', () => {
  for (const [n] of CONTROLS) { assert.ok(capsFor(n, 'keys', {}).length, n); assert.ok(capsFor(n, 'mouse', {}).length, n); }
  for (const c of CONTROLS) for (const caps of c.slice(1)) for (const k of caps) assert.ok(k.trim(), c[0]);
  const sticks = { invertStick: true }, keys = { invertPitch: true };
  for (const d of ['pad', 'mouse']) { assert.deepEqual(capsFor('Nose up', d, sticks), capsFor('Nose down', d, {})); assert.deepEqual(capsFor('Nose down', d, sticks), capsFor('Nose up', d, {})); assert.deepEqual(capsFor('Nose up', d, keys), capsFor('Nose up', d, {}), 'the keys have their own'); }
  assert.deepEqual(capsFor('Nose up', 'keys', keys), capsFor('Nose down', 'keys', {})); assert.deepEqual(capsFor('Nose up', 'keys', sticks), capsFor('Nose up', 'keys', {})); assert.deepEqual(capsFor('Bank and steer', 'pad', sticks), capsFor('Bank and steer', 'pad', {}));
});
test('the controls of a device are the ones it has, in words that its hands understand', () => {
  for (const device of ['keys', 'mouse', 'pad', 'touch']) { const l = controlsOf(device, {}); assert.ok(l.length >= 6, device); for (const [name, caps] of l) assert.ok(caps.length && caps.every((c) => c.trim()), `${name} on ${device}`); for (const must of ['Nose up', 'Nose down', 'Bank and steer']) assert.ok(l.some(([n]) => n === must), `${must} on ${device}`); }
  for (const [name, [words]] of controlsOf('touch', {})) assert.doesNotMatch(words, /\b(key|press|click|mouse|shift|enter|esc|space bar)\b/i, name);
  assert.deepEqual(capsFor('Nose up', 'touch', { invertStick: true }), capsFor('Nose down', 'touch', {})); assert.deepEqual(capsFor('Nose up', 'touch', { invertPitch: true }), capsFor('Nose up', 'touch', {}), 'the keys have their own');
});
test('every abbreviation on the display is explained in How to land', () => {
  const known = new Set(WORDS.flatMap(([w]) => w.split(', ')).map((w) => w.replace(/[^A-Z -]/g, '').trim()));
  const plain = ['FT LEFT', 'GEAR', 'GR FAIL', 'CHUTE', 'NO CHUTE', 'BRAKES', 'DECEL', 'ALT', 'RAD ALT', 'SINK', 'SPEED', 'SPEED LOW', 'SPEED HIGH']; let seen = 0;   // words, or warnings that say it all
  for (const f of ['hud', 'hsi']) for (const [, w] of readFileSync(new URL(`../src/hud/${f}.js`, import.meta.url), 'utf8').replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, '').matchAll(/'([*<> A-Z.-]*[A-Z][*<> A-Z.-]*)'/g)) { const t = w.replace(/[*<>]/g, '').trim(); seen++; assert.ok(known.has(t) || plain.includes(t), `${f}.js draws "${w}", and nobody says what it means`); }
  assert.ok(seen > 30, String(seen)); for (const w of ['SB', 'KT', 'GR-DN', 'FNLFL']) assert.ok(known.has(w), w);
});
test('a call from the radio is not cut in two on a narrow strip of paper', () => {
  assert.equal(joinSaid('Two thousand. Preflare now.'), 'Two\u00a0thousand. Preflare now.'); assert.equal(joinSaid('One hundred feet, wheels at 300 ft.'), 'One\u00a0hundred\u00a0feet, wheels at 300\u00a0ft.'); assert.equal(joinSaid('Welcome home.'), 'Welcome home.');
});
test('numbers are written the way they are read', () => {
  assert.equal(group(1000), '1,000'); assert.equal(group(-60), '\u221260'); assert.equal(clock(9.5), '9:30 am'); assert.equal(clock(0), '12:00 am'); assert.equal(clock(14.61), '2:37 pm');
  const of = (key, v) => freeValue(FREE_FLIGHT.find((f) => f.key === key), v); assert.equal(of('timeOfDay', 18), '6:00 pm'); assert.match(of('weight', 205), /^205,000 lb$/); assert.equal(of('turbulence', 0.1), '10%');
  for (const f of FREE_FLIGHT) if (f.min !== undefined) for (const v of [f.min, f.max]) assert.doesNotMatch(freeValue(f, v), /NaN|undefined/, f.key);
});

// ------------------------------------------------------------------------------------------------ keys, gamepad, fingers
// Boxes as the page lays them out at 1280 by 800 (left, top, right, bottom, part), parts as [left, right].
const LAYOUT = {
  menu: { parts: [[0, 1280]], rows: { Name: [37, 32, 413, 178, 0], Menu: [1192, 40, 1240, 88, 0], Long: [446, 40, 586, 104, 0], Turn: [895, 296, 1035, 360, 0], Final: [894, 494, 1050, 542, 0], Fly: [1000, 688, 1240, 760, 0] } },
  missions: { parts: [[0, 1280], [40, 424], [0, 520]], rows: { Start: [562, 44, 702, 108, 0], Fly: [1000, 688, 1240, 760, 0], Kennedy: [168, 40, 296, 88, 1], Close: [432, 40, 480, 88, 0], Turn: [40, 104, 480, 158, 2], First: [40, 162, 480, 216, 2], Crosswind: [40, 220, 480, 274, 2], Random: [40, 452, 480, 506, 2], Daily: [40, 706, 480, 760, 2] } },
  settings: { parts: [[800, 1184], [0, 1280], [760, 1280]], rows: { Flying: [800, 40, 896, 88, 0], Close: [1192, 40, 1240, 88, 1], Assist: [968, 116, 1063, 164, 2], Nose: [800, 198, 1240, 252, 2], Stick: [800, 256, 1240, 310, 2], Sensitivity: [1000, 375, 1180, 423, 2], View: [1070, 454, 1154, 502, 2], Hints: [800, 512, 1240, 566, 2] } },
  landing: { parts: [[0, 1280], [736, 1168]], rows: { All: [112, 40, 243, 88, 0], Points: [551, 721, 623, 769, 0], Replay: [736, 583, 948, 654, 1], Next: [956, 583, 1168, 654, 1], Again: [736, 662, 1168, 752, 1] } },
};
test('up and down go to the next row, never past one, and then to whatever is nearest to the side', () => {
  const screens = {}; for (const [n, { parts, rows }] of Object.entries(LAYOUT)) { const ps = parts.map(([left, right]) => ({ left, right })), names = Object.keys(rows), boxes = names.map((k) => { const [left, top, right, bottom, p] = rows[k]; return { left, top, right, bottom, part: ps[p] }; }); screens[n] = { names, boxes, go: (from, dir) => { const i = names.indexOf(from), k = dir === 'down' || dir === 'up' ? pickRow(boxes, i, dir === 'down') : pickBeside(boxes, i, dir === 'right'); return names[k] ?? ''; } }; }
  for (const [n, { names, boxes }] of Object.entries(screens)) for (const down of [true, false]) boxes.forEach((a, i) => {
    const k = pickRow(boxes, i, down), b = boxes[k], mid = (x) => (x.top + x.bottom) / 2; if (!b) { assert.ok(!boxes.some((c) => c.part === a.part && (down ? c.top >= a.bottom : c.bottom <= a.top)), `${n}: ${down ? 'down' : 'up'} from ${names[i]} goes nowhere`); return; }
    assert.ok(down ? mid(b) > mid(a) : mid(b) < mid(a), `${n}: ${names[i]} to ${names[k]}`);
    boxes.forEach((c, j) => { if (c !== a && c !== b && c.part === a.part) assert.ok(!(down ? c.top >= a.bottom && c.bottom <= b.top : c.bottom <= a.top && c.top >= b.bottom), `${n}: ${down ? 'down' : 'up'} from ${names[i]} to ${names[k]} jumps over ${names[j]}`); });
  });
  const path = (n, from, dir, ...want) => { let at = from; for (const w of want) { const to = screens[n].go(at, dir); assert.equal(to, w, `${n}: ${dir} from ${at}`); at = to; } };
  path('menu', 'Name', 'down', 'Turn', 'Final', 'Fly', ''); path('menu', 'Fly', 'up', 'Final', 'Turn', 'Menu'); path('menu', 'Name', 'right', 'Long', 'Menu', ''); path('menu', 'Menu', 'left', 'Long', 'Name');
  path('missions', 'Kennedy', 'down', 'Turn', 'First', 'Crosswind', 'Random', 'Daily'); path('missions', 'Daily', 'right', 'Fly'); path('missions', 'Fly', 'left', 'Daily'); path('missions', 'Kennedy', 'right', 'Close', 'Start');
  path('settings', 'Flying', 'down', 'Assist', 'Nose', 'Stick', 'Sensitivity', 'View', 'Hints', ''); path('settings', 'Hints', 'up', 'View', 'Sensitivity', 'Stick', 'Nose', 'Assist'); path('settings', 'Flying', 'right', 'Close', '');
  path('landing', 'Again', 'up', 'Replay', 'All'); path('landing', 'Replay', 'right', 'Next', ''); path('landing', 'Again', 'left', 'Points'); path('landing', 'Next', 'down', 'Again');
});
test('a stick that is still over does not move anything on the next screen, but one that wakes up with a direction does', () => {
  let over = -1; const hold = createHold(() => over);
  hold.screen(); assert.equal(hold.on, false, 'no gamepad when the screen came up'); over = 1; assert.equal(hold.stops('down'), false, 'and its first direction counts at once'); assert.equal(hold.stops('down'), false, 'with its repeats');
  hold.screen(); assert.equal(hold.on, true, 'still over on the next screen'); for (let i = 0; i < 9; i++) { assert.equal(hold.stops('down'), true); assert.equal(hold.look(), true); }
  over = 0; assert.equal(hold.look(), false); over = 1; assert.equal(hold.stops('down'), false, 'it came back and went over again');
  hold.screen(); assert.equal(hold.stops('down'), true); assert.equal(hold.stops('left'), false, 'another direction is meant'); assert.equal(hold.stops('down'), false);
  over = 0; hold.screen(); over = 1; assert.equal(hold.stops('up'), false, 'at rest when the screen came up'); hold.screen(); over = -1; assert.equal(hold.look(), false, 'pulled out'); assert.equal(hold.stops('down'), false);
});
test('a tap beside a finger that rests counts once, a drag or a finger alone never does', () => {
  const t = new Taps(), a = {}, b = {};
  t.down(1, 500, 120, null, 1, 0, true); t.down(2, 100, 800, a, 1, 900, false); assert.equal(t.up(2, 104, 803, a)?.on, a); assert.equal(t.up(2, 104, 803, a), null, 'not a second time');
  t.down(2, 100, 800, a, 1, 950, false); t.move(2, 100, 800 + TAP.way); t.move(2, 100, 800); assert.equal(t.up(2, 100, 800, a), null, 'it went away and came back'); t.down(2, 100, 800, a, 1, 990, false); assert.equal(t.up(2, 109, 800, b), null, 'it left from another button');
  t.down(2, 100, 800, a, 1, 995, false); t.lost(2); assert.equal(t.up(2, 100, 800, a), null, 'the browser scrolls with it'); t.up(1, 500, 120, null); t.down(3, 100, 800, a, 1, 1200, true); assert.equal(t.up(3, 100, 800, a), null, 'alone: the browser makes the click'); assert.equal(t.count, 0);
  t.down(4, 0, 0, null, 1, 0, true); t.down(5, 100, 800, a, 2, 0, true); assert.equal(t.count, 1, 'a finger that nobody saw go does not rest for ever'); assert.equal(t.up(5, 100, 800, a), null);
});
test('two fingers, one of them on a button: it is pressed once in whatever order they come and go', () => {
  const a = {}, rest = (t, first) => t.down(1, 480, 250, null, 1, 0, first), tap = (t, first) => t.down(2, 135, 228, a, 1, 0, first), gone = (t) => t.up(1, 480, 250, null), lift = (t) => t.up(2, 136, 229, a)?.on;
  for (const [what, ...steps] of [['the other one was there first and goes first', rest, tap, gone, lift], ['there first, goes last', rest, tap, lift, gone], ['comes later, goes first', tap, rest, gone, lift], ['comes later, goes last', tap, rest, lift, gone]]) { const t = new Taps(); assert.deepEqual(steps.map((f, i) => f(t, i === 0)).filter(Boolean), [a], what); assert.equal(t.count, 0); }
  const t = new Taps(); rest(t, true); tap(t, false); t.move(2, 135, 228 - 3 * TAP.way); gone(t); t.move(2, 135, 228); assert.equal(lift(t), undefined, 'it has scrolled, and the other one is gone'); tap(t, true); assert.equal(lift(t), undefined, 'the next one is alone again');
});

// ------------------------------------------------------------------------------------------------ windows
const PHONES = { hand: [[382, 580], [382, 530], [385, 571], [393, 660]], low: [[594, 368], [594, 330], [734, 343]], book: [[669, 867], [669, 810], [820, 1106]], open: [[951, 585], [951, 530], [1180, 746]] };
test('every phone has a shape of its own and the sizes as drawn; a large desktop window shows the same picture larger', () => {
  assert.equal(shapeOf(null), 'desk'); assert.equal(scaleOf(null), 1); assert.ok(isWide('desk') && isWide('open') && !['hand', 'book', 'low'].some(isWide));
  for (const [shape, sizes] of Object.entries(PHONES)) for (const [w, h] of sizes) { const L = computeLayout({ w, h, touch: true }); assert.equal(shapeOf(L), shape, `${w} by ${h}`); assert.equal(scaleOf(L), 1); assert.ok(fitsWindow(w, h, true), `${w} by ${h} is a phone, not a window that is too small`); assert.equal(shapeOf(computeLayout({ w, h, touch: false })), 'desk'); }
  const at = (w, h) => scaleOf(computeLayout({ w, h, touch: false })); assert.equal(at(1280, 800), 1); assert.equal(at(1440, 840), 1); assert.ok(at(1920, 1080) > 1.25 && at(1920, 1080) < 1.3); assert.equal(at(3440, 840), 1, 'wide alone is not large'); assert.equal(at(9000, 9000), 2.5);
});
test('a window that is too small is told so in words for its own device, and with the numbers that are asked for', () => {
  for (const [w, h, ok] of [[1280, 720, true], [860, 520, true], [700, 600, true], [859, 599, false], [699, 900, false], [860, 519, false], [400, 300, false]]) assert.equal(fitsWindow(w, h), ok, `${w} by ${h}`);
  for (const [w, h] of WINDOWS.slice(0, 1)) assert.ok(noticeText('small').includes(`${w} by ${h}`)); assert.doesNotMatch(noticeText('small', { hands: true }), /window|browser|zoom/i);
  for (const [w, h] of POCKET) { assert.ok(fitsWindow(w, h, true)); assert.ok(!fitsWindow(w, h)); assert.ok(!fitsWindow(w - 1, h, true)); assert.ok(!fitsWindow(w, h - 1, true)); }
});
test('the free part of the window is the largest one, or none when the shuttle would be a speck in it', () => {
  const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
  assert.deepEqual(largestGap(1280, 720, []), box(0, 0, 1280, 720)); assert.deepEqual(largestGap(1280, 720, [box(39, 39, 885, 681), box(897, 39, 1241, 556)]), box(885, 556, 1280, 720)); assert.deepEqual(largestGap(1920, 1080, [box(19, 138, 903, 941), box(919, 138, 1327, 731)]), box(1327, 0, 1920, 1080));
  assert.equal(largestGap(800, 600, [box(0, 0, 800, 600)]), null); assert.equal(largestGap(800, 600, [box(0, 0, 800 - GAP.minW + 1, 600)]), null, 'too narrow'); assert.equal(largestGap(800, 600, [box(0, 0, 800, 600 - GAP.minH + 1)]), null, 'too low'); assert.deepEqual(largestGap(800, 600, [box(-20, -20, 500, 700)]), box(500, 0, 800, 600), 'a box may hang over the edge');
  const rng = makeRng(5); for (let n = 0; n < 200; n++) { const list = Array.from({ length: 1 + (n % 5) }, () => { const x = rng.range(-50, 1100), y = rng.range(-50, 600); return box(x, y, x + rng.range(40, 700), y + rng.range(40, 400)); }), g = largestGap(1280, 720, list); if (g) { assert.ok(g.x0 >= 0 && g.y0 >= 0 && g.x1 <= 1280 && g.y1 <= 720 && g.x1 - g.x0 >= GAP.minW && g.y1 - g.y0 >= GAP.minH); for (const b of list) assert.ok(b.x1 <= g.x0 || b.x0 >= g.x1 || b.y1 <= g.y0 || b.y0 >= g.y1, 'a box in the free part'); } }
});
test('a word from the game on the map stands as high up as there is room for it, clear of everything, and in the middle of that room', () => {
  const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 }), free = box(20, 16, 931, 569), name = box(18, 10, 334, 118), menu = box(883, 16, 931, 64), fold = box(475.5, 0, 475.5, 585);
  assert.deepEqual(placeFor(380, 40, free, [name, menu, fold], 8), { x: 483.5 + (391.5 - 380) / 2, y: 16 }, 'between the fold and the menu button'); assert.deepEqual(placeFor(300, 40, free, [name, menu], 8), { x: 342 + (533 - 300) / 2, y: 16 });
  assert.deepEqual(placeFor(380, 40, free, [name, menu, fold, box(600, 20, 740, 68)], 8), { x: 483.5 + (447.5 - 380) / 2, y: 76 }, 'below a plate that is in the way'); assert.equal(placeFor(500, 40, free, [fold], 8), null, 'never across the fold'); assert.equal(placeFor(100, 40, free, [box(0, 0, 951, 585)], 8), null);
  const rng = makeRng(9); let found = 0; for (let n = 0; n < 200; n++) { const list = Array.from({ length: 2 + (n % 6) }, () => { const x = rng.range(0, 850), y = rng.range(0, 540); return box(x, y, x + rng.range(20, 300), y + rng.range(20, 200)); }), p = placeFor(260, 60, free, list, 8); if (!p) continue; found++; assert.ok(p.x >= 20 && p.x + 260 <= 931 && p.y >= 16 && p.y + 60 <= 569); for (const b of list) assert.ok(b.x1 <= p.x || b.x0 >= p.x + 260 || b.y1 <= p.y || b.y0 >= p.y + 60); } assert.ok(found > 150);
});
test('the shuttle is found a smaller place on a phone than on a desk', () => {
  const low = [{ x0: 0, y0: 104, x1: 382, y1: 580 }]; assert.equal(largestGap(382, 580, low), null); assert.deepEqual(largestGap(382, 580, low, GAP_HAND), { x0: 0, y0: 0, x1: 382, y1: 104 });
  assert.deepEqual(largestGap(951, 585, [{ x0: 48, y0: 16, x1: 179, y1: 64 }, { x0: 0, y0: 350, x1: 951, y1: 585 }], GAP_HAND), { x0: 0, y0: 64, x1: 951, y1: 350 });
});

// ------------------------------------------------------------------------------------------------ words
test('the interface says only what is so', () => {
  for (const kind of ['error', 'context']) { assert.match(noticeText(kind, { kept: true }), /Your records are saved\./); assert.match(noticeText(kind, { kept: false }), /does not save records/); assert.doesNotMatch(noticeText('context', { wait: true }), /records|Reload/, 'nothing is lost yet'); }
  assert.doesNotMatch(noticeText('webgl'), /records/); for (const n of Object.values(NOTICES)) assert.ok(n.title && !/[!?]/.test(n.title));
  const told = new Set(), note = (o) => saveNote({ persistent: true, loadedFrom: 'main', ...o }, told)?.id; assert.equal(note({}), undefined); assert.equal(note({ persistent: false }), 'none'); assert.equal(note({ loadedFrom: 'backup' }), 'backup'); told.add('none'); assert.equal(note({ persistent: false }), undefined, 'once');
});
test('that Safari deletes records is said once, on a phone on which it does, when there is something to lose', () => {
  const ctx = (o = {}, p = {}) => ({ hands: true, progress: { persistent: true, data: { stats: { landings: 1 }, seen: {} }, ...p }, ask: (n) => n === 'recordsExpire', ...o }); assert.ok(weekDue(ctx()));
  for (const [o, p] of [[{ hands: false }], [{ ask: () => undefined }], [{ ask: () => 'frame' }], [{}, { persistent: false }], [{}, { data: { stats: { landings: 0 }, seen: {} } }], [{}, { data: { stats: { landings: 9 }, seen: { week: true } } }]]) assert.ok(!weekDue(ctx(o, p)), JSON.stringify([o, p]));
});
test('a name stands on two lines that are as even as its words allow', () => {
  assert.deepEqual(twoLines('First landing at Kennedy'), ['First landing', 'at Kennedy']); assert.deepEqual(twoLines('Landing without a display'), ['Landing without', 'a display']); assert.deepEqual(twoLines('Paused'), ['Paused']);
  for (const m of [...MISSIONS, dailyMission('2026-12-22')]) { const l = twoLines(m.title); assert.equal(l.length, 2, m.title); assert.equal(l.join(' '), m.title); assert.ok(Math.max(...l.map((x) => x.length)) <= 16, `${l} is too long for the closed phone`); }
});
test('what it takes to open a mission is said in numbers that are right, also for one', () => {
  assert.equal(lockLine({ stars: 6, flights: 12 }), 'Opens with 6 more stars or 12 more flights.'); assert.equal(lockLine({ stars: 1, flights: 1 }), 'Opens with 1 more star or 1 more flight.');
  const p = createProgress(null), locked = MISSIONS.filter((m) => p.lock(m.id)); assert.ok(locked.length > 0 && locked.length < MISSIONS.length);
});
test('plates are as wide as what is on them, and a start that earns nothing says so', () => {
  const far = missionById('sts-135'), near = missionById('sts-41b'); assert.deepEqual(plateSize(near, 'desk'), { w: 140, h: 48 }); assert.deepEqual(plateSize(far, 'open'), { w: 164, h: 48 }); assert.deepEqual(plateSize(near, 'hand'), { w: 126, h: 48 }); assert.deepEqual(plateSize(far, 'low'), { w: 148, h: 48 }); assert.deepEqual(plateSize(near, 'desk', 2), { w: 280, h: 96 });
  for (const m of MISSIONS) assert.equal(plateSize(m, 'desk').w === 164, startsFor(m).some((x) => !x.counts), m.id);
});
test('the next mission is an open one, and never the one that was just flown', () => {
  const p = createProgress(null); for (const m of [...MISSIONS, dailyMission('2026-12-22'), createFreeFlight({})]) { const n = nextAfter(p, m); assert.ok(n && n.id !== m.id && !p.lock(n.id), m.id); }
  p.setSetting('unlockAll', true); for (const m of MISSIONS) assert.notEqual(nextAfter(p, m).id, m.id);
});
test('every touchdown has its place in the drawing of the runway, also one that missed it', () => {
  const at = (ft, side) => spotOf({ downrange: ft * FT2M, lateral: side * FT2M }); assert.deepEqual(at(7500, 0), { along: 0.5, across: 0.5 }); assert.ok(at(2500, -75).across < 0.5); assert.deepEqual(at(-900, 400), { along: 0, across: 1 }); assert.deepEqual(at(20000, -400), { along: 1, across: 0 });
});
test('the address has only plain words in it, and what is not one is left out', () => {
  assert.deepEqual(parseAddress('#mission=sts-41b&start=long&panel=settings&tab=sound'), { mission: 'sts-41b', start: 'long', panel: 'settings', tab: 'sound' }); assert.deepEqual(parseAddress('#mission=<b>&start=&panel=a%20b&x=1'), {}); assert.deepEqual(parseAddress(''), {});
  for (const at of [{ mission: 'daily' }, { mission: 'sts-1', start: 'turn' }, { mission: 'sts-1', panel: 'help', tab: 'steps' }]) assert.deepEqual(parseAddress(formatAddress(at)), at); assert.equal(formatAddress({ mission: '', panel: null }), '');
});

// ------------------------------------------------------------------------------------------------ the shell, on a page made of nothing
/** lay(w, h, touch): the window has that size now. press(words): a button with these words, or this label. did: what the game was asked for. */
function shell(actions = {}, hash = '') {
  const P = page(), root = P.make('div'), freed = [], did = [], log = (n) => (...a) => { did.push([n, ...a.map((x) => x?.id ?? x)]); }, place = { hash, pathname: '/', search: '' };
  Object.assign(globalThis, { document: P.doc, window: P.win, addEventListener: P.win.addEventListener, removeEventListener: P.win.removeEventListener, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, getComputedStyle: () => ({}), matchMedia: () => ({ matches: false }), innerWidth: 1280, innerHeight: 800, location: place, history: { state: null, replaceState: (s, t, url) => { place.hash = url.slice(1); } } }); P.win.top = P.win.self = P.win; URL.revokeObjectURL = (u) => { freed.push(u); };
  const ui = createUI(root, { progress: createProgress(null), look: log('look'), fly: log('fly'), restart: log('restart'), resume: log('resume'), quit: log('quit'), replay: log('replay'), exitReplay: log('exitReplay'), view: log('view'), playPause: log('playPause'), savePicture: log('savePicture'), seek: log('seek'), setting: log('setting'), ...actions });
  const lay = (w = 1280, h = 800, touch = false) => { root.clientWidth = w; root.clientHeight = h; ui.setLayout(computeLayout({ w, h, touch })); return S; }, name = (b) => b.getAttribute('aria-label') || b.textContent.replace(/\u00a0/g, ' ');
  const buttons = (within = root) => within.querySelectorAll('button'), find = (words) => buttons().find((b) => name(b) === words) || buttons().find((b) => name(b).startsWith(words));
  const S = { ui, root, doc: P.doc, win: P.win, freed, did, place, lay, find, press: (words) => { const b = find(words); assert.ok(b, `no button "${words}" among ${buttons().map(name).join(', ')}`); b.focus(); b.click(); return b; }, key: (code, o = {}) => ui.onKey({ code, type: 'keydown', preventDefault() {}, ...o }), text: (q) => root.querySelectorAll(q).map((e) => e.textContent.replace(/\u00a0/g, ' ')), touch: () => { for (const type of ['pointermove', 'pointerdown']) root.fire(type, { pointerType: 'touch', movementX: 1, movementY: 0 }); }, last: (n) => did.filter((d) => d[0] === n).at(-1) };
  return S;
}
const SIZES = [[1280, 800, false], [951, 585, true], [382, 580, true], [669, 867, true], [594, 368, true]], CARD = { total: 930, stars: 3, why: '', counts: true, goals: [], items: [{ id: 'sink', label: 'Descent at touchdown', value: '4.6 ft/s', points: 205, max: 250, kind: 'score', note: '' }, { id: 'bounce', label: 'Bounces', value: '2', points: -60, max: 0, kind: 'penalty', note: '' }], facts: { loose: false } };
const ended = (m = missionById('sts-41b'), o = {}) => ({ mission: m, card: CARD, news: { goals: [] }, ...o });

test('the map: the name, a plate at each start, and Fly; the game is asked to show what is chosen', () => {
  for (const size of SIZES) {
    const S = shell().lay(...size), m = flownFrom(missionById('sts-41b'), 'long'); S.ui.show('menu', { mission: m }); assert.deepEqual(S.last('look'), ['look', 'sts-41b']); assert.deepEqual(S.text('h1'), ['First landingat Kennedy']);
    S.ui.setMap({ view: { line: [[0, 0], [10, 10], [20, 20], [30, 30]], runway: [[30, 30], [40, 40]], marks: ['long', 'turn', 'final'].map((id, i) => ({ id, at: i, x: 10 * i, y: 10 * i, dx: 1, dy: -1 })) }, tone: 'light', ready: true });
    assert.deepEqual(S.text('.plate'), ['Full approach7 min', 'From the turn4 min', 'Final approach2 min']); const on = () => S.root.querySelectorAll('.start').filter((b) => String(b.attrs['aria-pressed']) === 'true').map((b) => b.textContent); assert.deepEqual(on(), ['Full approach7\u00a0min']); assert.equal(S.root.querySelector('.menu').dataset.tone, 'light');
    S.press('From the turn'); assert.match(S.place.hash, /start=turn/); assert.match(on()[0], /^From the turn/); assert.equal(S.root.querySelector('.before').attrs.d, 'M0.0 0.0L10.0 10.0'); assert.equal(S.root.querySelector('.way').attrs.d, 'M10.0 10.0L20.0 20.0L30.0 30.0'); S.press('Fly'); assert.deepEqual(S.last('fly').slice(0, 2), ['fly', 'sts-41b']);
    S.ui.setMap({ ready: false }); assert.ok(S.root.querySelector('.menu').classList.contains('dark')); S.ui.show('menu', { mission: missionById('drill-flare') }); S.ui.setMap({ view: { line: [[0, 0], [1, 1]], runway: [[1, 1], [2, 2]], marks: [{ id: 'only', at: 0, x: 0, y: 0, dx: 1, dy: 1 }] } }); assert.deepEqual(S.text('.plate'), [], 'nothing to choose'); assert.equal(S.root.querySelectorAll('.start.bare').length, 1); S.ui.dispose();
  }
});
test('a mission of the panel is shown at once; beside the map the panel stays, over it it goes', () => {
  for (const size of SIZES) {
    const S = shell().lay(...size), wide = size[0] > 900; S.ui.show('menu', { mission: missionById('sts-41b') }); S.press('First landing'); assert.equal(S.ui.panel, 'missions'); assert.equal(S.doc.activeElement.textContent, 'First landing at Kennedy', 'the chosen row');
    S.press('Edwards'); assert.match(S.place.hash, /panel=missions&tab=edw/); S.press('Dry lake landing'); assert.deepEqual(S.last('look'), ['look', 'sts-26']); assert.match(S.place.hash, /^#mission=sts-26/); assert.equal(S.ui.panel, wide ? 'missions' : null); assert.deepEqual(S.text('h1'), ['Dry lakelanding']);
    if (wide) { assert.equal(S.doc.activeElement.textContent, 'Dry lake landing'); S.press('Close'); } assert.equal(S.ui.panel, null); assert.ok(!S.place.hash.includes('panel')); S.ui.dispose();
  }
});
test('a locked mission can be looked at, and says what opens it in the place of Fly', () => {
  const p = createProgress(null), S = shell({ progress: p }).lay(), m = MISSIONS.find((x) => p.lock(x.id)); S.ui.show('menu', { mission: m }); assert.equal(S.find('Fly').hidden, true); const line = S.root.querySelector('.locked'); assert.equal(line.hidden, false); assert.equal(line.textContent.replace(/\u00a0/g, ' '), lockLine(p.lock(m.id)));
  const view = { line: [[0, 0], [10, 10], [20, 20]], runway: [[20, 20], [30, 30]], marks: startsFor(m).map((x, i) => ({ id: x.id, at: Math.min(i, 1), x: 0, y: 0, dx: 1, dy: 1 })) }, starts = () => S.root.querySelectorAll('.start').length, ways = () => ['.before', '.way'].map((q) => S.root.querySelector(q).attrs.d);
  S.ui.setMap({ view, tone: 'light', ready: true }); assert.equal(starts(), 0, 'nothing to choose where nothing can be flown'); assert.deepEqual(ways(), ['', 'M0.0 0.0L10.0 10.0L20.0 20.0'], 'the whole way'); assert.ok(S.root.querySelector('.menu').classList.contains('shut'));
  S.key('Enter'); assert.equal(S.last('fly'), undefined); p.setSetting('unlockAll', true); S.ui.show('menu', { mission: m }); assert.equal(S.find('Fly').hidden, false); assert.equal(starts(), 3); assert.ok(!S.root.querySelector('.menu').classList.contains('shut')); S.ui.dispose();
});
test('a start that counts is wished for everywhere, one that earns nothing only here', () => {
  const p = createProgress(null), S = shell({ progress: p }).lay(), at = (m) => startsFor(m).map((x) => x.id), view = (m) => ({ line: [[0, 0], [1, 1], [2, 2]], runway: [[2, 2], [3, 3]], marks: at(m).map((id, i) => ({ id, at: Math.min(i, 2), x: 0, y: 0, dx: 1, dy: 1 })) }), m = missionById('sts-26'); p.setSetting('unlockAll', true);
  S.ui.show('menu', { mission: m }); S.ui.setMap({ view: view(m), tone: 'dark', ready: true }); const from = p.settings.from; S.press('Full approach'); assert.equal(p.settings.from, 'long'); assert.notEqual(from, 'long'); assert.match(S.place.hash, /start=long/);
  const far = missionById('sts-1'), near = startsFor(far).find((x) => !x.counts); S.ui.show('menu', { mission: far }); S.ui.setMap({ view: view(far) }); S.press(near.label); assert.equal(p.settings.from, 'long', 'not a wish'); assert.match(S.place.hash, new RegExp(`start=${near.id}`)); S.ui.dispose();
});
test('the address opens what it names, once', () => {
  const S = shell({}, '#mission=sts-26&start=turn&panel=settings&tab=sound').lay(); S.ui.show('menu', { mission: missionById('sts-41b') }); assert.equal(S.ui.panel, 'settings'); assert.deepEqual(S.text('[aria-selected="true"]'), ['Sound']); assert.match(S.place.hash, /^#mission=sts-26&start=turn&panel=settings&tab=sound$/);
  S.ui.hide(); S.ui.show('menu', { mission: missionById('sts-41b') }); assert.equal(S.ui.panel, null); assert.match(S.place.hash, /^#mission=sts-41b/); S.ui.dispose();
  const odd = shell({}, '#mission=nobody&panel=points').lay(); odd.ui.show('menu', {}); assert.equal(odd.ui.panel, null); assert.ok(odd.last('look')); odd.ui.dispose();
});
test('another address in the open game is followed while the map is up', () => {
  const S = shell().lay(), go = (hash) => { S.place.hash = hash; S.win.fire('hashchange'); }; S.ui.show('menu', { mission: missionById('drill-flare') }); go('#mission=sts-26&start=turn&panel=settings&tab=sound');
  assert.deepEqual(S.last('look'), ['look', 'sts-26']); assert.equal(S.ui.panel, 'settings'); assert.deepEqual(S.text('[aria-selected="true"]'), ['Sound']); assert.equal(S.place.hash, '#mission=sts-26&start=turn&panel=settings&tab=sound'); go('#mission=sts-41b'); assert.equal(S.ui.panel, null); assert.deepEqual(S.text('h1'), ['First landingat Kennedy']);
  S.ui.hide(); S.did.length = 0; go('#mission=sts-26'); assert.equal(S.ui.screen, null); assert.deepEqual(S.did, [], 'not in the middle of a flight'); S.ui.dispose();
});
test('the address names what is open on the map, never a page of the pause, and no page at all once a flight has begun', () => {
  const S = shell().lay(), m = missionById('sts-41b'); S.ui.show('menu', { mission: m }); const plain = S.place.hash; S.press('Menu'); S.press('Free flight'); assert.match(S.place.hash, /panel=free/); S.press('Fly'); S.ui.hide(); assert.equal(S.place.hash, plain);
  S.ui.show('pause', { mission: m }); S.press('Settings'); S.press('Picture'); assert.equal(S.place.hash, plain); S.press('Close'); S.ui.hide(); assert.equal(S.place.hash, plain); S.ui.dispose();
});
test('the daily mission is the one of today, also on a page that stays open over midnight', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 22, 23, 58) }); const day = (n) => dailyMission(`2026-12-${n}`).id, S = shell().lay(); S.ui.show('menu', { mission: missionById('sts-41b') }); S.press('First landing'); S.press('Daily mission'); assert.deepEqual(S.last('look'), ['look', day(22)]); S.press('Close');
  t.mock.timers.setTime(new Date(2026, 11, 23, 0, 1).getTime()); S.press('Fly'); assert.deepEqual(S.last('fly').slice(0, 2), ['fly', day(23)], 'at Fly'); S.ui.hide(); S.ui.show('menu', { mission: dailyMission('2026-12-22') }); assert.deepEqual(S.last('look'), ['look', day(23)], 'on the way back to the map');
  S.press('Daily mission'); assert.equal(S.root.querySelector('[aria-current="true"]')?.textContent, 'Daily mission'); t.mock.timers.setTime(new Date(2026, 11, 24, 9, 0).getTime()); S.doc.fire('visibilitychange'); assert.deepEqual(S.last('look'), ['look', day(24)], 'when somebody looks at it again'); assert.equal(S.ui.panel, 'missions'); assert.equal(S.root.querySelector('[aria-current="true"]')?.textContent, 'Daily mission');
  S.did.length = 0; S.doc.fire('visibilitychange'); assert.deepEqual(S.did, [], 'once a day'); S.ui.dispose();
});
test('one panel at a time, and Close, Esc and B lead back to the screen it was opened from', () => {
  for (const size of SIZES) for (const back of [(S) => S.press('Close'), (S) => S.key('Escape'), (S) => S.ui.nav('back'), (S) => S.key('Backspace')]) {
    const S = shell().lay(...size); S.ui.show('menu', { mission: missionById('sts-41b') }); S.press('Menu'); assert.equal(S.ui.panel, 'more');
    for (const [words, name] of [['Records', 'records'], ['How to land', 'help'], ['Settings', 'settings']]) { S.press(words); assert.equal(S.ui.panel, name); assert.equal(S.root.querySelectorAll('.panel').length, 1); back(S); assert.equal(S.ui.panel, null); assert.equal(S.ui.screen, 'menu'); assert.equal(S.doc.activeElement.getAttribute('aria-label'), 'Menu', 'the button it began with'); S.press('Menu'); }
    S.ui.show('pause', { mission: missionById('sts-41b') }); assert.equal(S.ui.panel, null); S.press('Settings'); assert.equal(S.ui.panel, 'settings'); back(S); assert.equal(S.ui.screen, 'pause'); assert.equal(S.doc.activeElement.textContent, 'Settings'); S.key('Escape'); assert.ok(S.last('resume')); S.ui.dispose();
  }
});
test('the four rows of the menu lie on the map: nothing under them can be reached', () => {
  const S = shell().lay(); S.ui.show('menu', { mission: missionById('sts-41b') }); S.press('Menu'); assert.equal(S.root.querySelector('.menu').inert, true); S.press('Close'); assert.equal(S.root.querySelector('.menu').inert, false); S.press('First landing'); assert.equal(S.root.querySelector('.menu').inert, false, 'Fly stands beside this one'); S.ui.dispose();
});
test('one thing at a time: a toast goes when a panel opens, and what the game has to say waits until it is closed', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const S = shell({ progress: createProgress({ getItem: () => null, setItem() { throw new Error('full'); }, removeItem() {} }) }).lay(382, 580, true), told = () => S.text('.toast');
  S.ui.show('landing', ended(undefined, { news: { goals: [{ id: 'x', text: 'One.' }, { id: 'y', text: 'Two.' }] } })); assert.deepEqual(told(), ['Goals reached: One. Two.']); S.press('Points'); assert.deepEqual(told(), []); t.mock.timers.tick(6000); assert.deepEqual(told(), []); S.press('Close'); t.mock.timers.tick(9000); assert.deepEqual(told(), [], 'nothing about the records lies on her picture');
  S.ui.show('menu', { mission: missionById('sts-41b') }); S.press('Menu'); t.mock.timers.tick(6000); assert.deepEqual(told(), []); S.press('Close'); t.mock.timers.tick(800); assert.match(told()[0] || '', /does not save records/, 'the map says it');
  S.ui.hide(); assert.deepEqual(told(), [], 'nothing comes along into the flight'); t.mock.timers.tick(9000); assert.deepEqual(told(), []); const tell = () => { S.ui.show('menu', { mission: missionById('sts-41b') }); t.mock.timers.tick(2000); return told().length; }; assert.equal(tell(), 1, 'it was cut short: once more'); t.mock.timers.tick(9000); assert.deepEqual(told(), []); S.ui.hide(); assert.equal(tell(), 0, 'it has been read'); S.ui.dispose();
});
test('fold the phone in the middle of a list: all of it is still there, and the focus where it was', () => {
  const S = shell().lay(382, 580, true); S.ui.show('menu', { mission: missionById('sts-41b') }); S.press('Menu'); S.press('Free flight'); const rows = () => S.root.querySelectorAll('.set').length; S.press('Show more'); const all = rows(), last = S.root.querySelectorAll('.set').at(-1).querySelector('button, input'); last.focus(); const words = last.textContent;
  S.lay(951, 585, true); assert.equal(rows(), all); assert.equal(S.find('Show more'), undefined); assert.equal(S.doc.activeElement.textContent, words); assert.ok(S.root.contains(S.doc.activeElement));
  const page = S.root.querySelector('.panel-body'), sets = page.querySelectorAll('.set'); page.getBoundingClientRect = () => ({ left: 0, top: 50, right: 400, bottom: 550 }); sets.forEach((x, i) => { x.getBoundingClientRect = () => ({ left: 0, top: i * 60 - 200, right: 400, bottom: i * 60 - 140 }); });
  page.scrollTop = 200; S.root.querySelector('.drawer').fire('scroll', {}); let shown = null; const made = S.doc.createElement; S.doc.createElement = (t) => { const el = made(t); el.scrollIntoView = () => { shown = el; }; return el; }; S.lay(382, 580, true); S.doc.createElement = made; assert.equal(shown?.textContent, sets[8].textContent, 'and the line that was in the middle is there again'); assert.equal(rows(), all); S.lay(951, 585, true); S.press('Close'); S.press('Menu'); S.press('Free flight'); assert.ok(rows() < all, 'opened anew it is short again'); S.lay(382, 580, true); assert.ok(rows() < all); S.ui.dispose();
});
test('M changes the switch of the sound that is on the page', async () => {
  const p = createProgress(null), S = shell({ progress: p }).lay(), mute = () => S.root.querySelectorAll('[role="switch"]').find((b) => /^Mute/.test(b.textContent)); S.ui.show('pause', { mission: missionById('sts-41b') }); S.press('Settings'); S.press('Sound'); mute().focus(); assert.equal(String(mute().attrs['aria-checked']), 'false');
  assert.equal(S.key('KeyM'), false, 'the game does it'); p.setSetting('muted', true); await null; assert.equal(String(mute().attrs['aria-checked']), 'true'); assert.equal(S.doc.activeElement, mute()); mute().click(); assert.equal(p.settings.muted, false, 'and one click is enough'); S.ui.dispose();
});
test('free flight is on the map as long as its panel is open, and is asked for once after the last change', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); let chosen = null; const S = shell({ fly: (m) => { chosen = m; S.did.push(['fly', m.id]); } }).lay(); S.ui.show('menu', { mission: missionById('sts-41b') }); S.press('Menu'); S.did.length = 0; S.press('Free flight'); assert.deepEqual(S.did.map((d) => d[0]), ['look'], 'nobody has touched anything yet: its map at once'); t.mock.timers.tick(300); assert.equal(S.did.length, 1); S.did.length = 0; S.press('White Sands'); S.press('Edwards'); S.press('White Sands'); assert.equal(S.did.length, 0); t.mock.timers.tick(300); assert.equal(S.did.length, 1); assert.equal(S.did[0][0], 'look');
  assert.ok(S.find('Show more')); S.press('Show more'); assert.equal(S.root.querySelectorAll('.set').length, FREE_FLIGHT.length, 'a row for every value'); S.press('Fly'); assert.deepEqual(S.last('fly'), S.last('look').with(0, 'fly'), 'what is on the map'); assert.equal(chosen.site, 'wsh'); for (const marks of [['long', 'turn', 'final'], ['only']]) { S.ui.setMap({ view: { line: [[0, 0], [1, 1], [2, 2], [3, 3]], runway: [[3, 3], [4, 4]], marks: marks.map((id, at) => ({ id, at, x: 0, y: 0, dx: 1, dy: 1 })) } }); assert.equal(S.root.querySelectorAll('.start').length, 1, 'one mark, where it begins'); assert.equal(S.root.querySelectorAll('.plate').length, 0); } S.press('Close'); assert.deepEqual(S.last('look'), ['look', 'sts-41b']); S.ui.dispose();
  const H = shell().lay(382, 580, true); H.ui.show('menu', { mission: missionById('sts-41b') }); H.press('Menu'); H.press('Free flight'); assert.equal(H.root.querySelector('.menu').inert, true, 'the map lies behind it'); const foot = H.root.querySelector('.panel-foot'); assert.equal(foot.textContent, 'Fly'); foot.children[0].click(); assert.ok(H.last('fly')); H.ui.dispose();
});
test('the pause of a long flight asks once before it throws the flight away, and nobody else is asked', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); let now = 1000; t.mock.method(performance, 'now', () => now); const read = () => { now += 401; };
  for (const size of SIZES) {
    let much = true; const S = shell({ precious: () => much }).lay(...size), up = () => { S.ui.show('pause', { mission: missionById('sts-26') }); S.did.length = 0; };
    for (const [name, question, what] of [['Restart', 'Press again to restart', 'restart'], ['All missions', 'Press again to leave', 'quit']]) {
      up(); const b = S.press(name); assert.deepEqual(S.did, []); assert.equal(b.textContent, question); now += 150; b.click(); assert.deepEqual(S.did, [], 'the second half of a double tap'); assert.equal(b.textContent, question); read(); b.click(); assert.deepEqual(S.did, [[what]]);
      up(); const c = S.press(name); t.mock.timers.tick(5001); assert.equal(c.textContent, name, 'after a while it is taken back'); c.click(); assert.deepEqual(S.did, []);
      up(); const d = S.press(name), e = S.press(name === 'Restart' ? 'All missions' : 'Restart'); assert.equal(d.textContent, name, 'another button takes it back'); assert.notEqual(e.textContent, name); assert.deepEqual(S.did, []);
      much = false; up(); S.press(name); assert.deepEqual(S.did, [[what]], 'nothing to lose yet'); much = true;
    }
    up(); S.key('KeyR'); assert.deepEqual(S.did, []); read(); S.key('KeyR'); assert.deepEqual(S.did, [['restart']], 'R is the same button'); up(); S.ui.nav('restart'); read(); S.ui.nav('restart'); assert.deepEqual(S.did, [['restart']], 'and so is Back on a gamepad'); up(); S.press('Resume'); assert.deepEqual(S.did, [['resume']]); S.ui.dispose();
  }
});
test('"All missions" leads to the list, at the place of the mission that was flown; on a phone it lies over the map', () => {
  for (const size of SIZES) for (const from of ['landing', 'crash', 'pause']) {
    const m = missionById('sts-26'), S = shell({ quit: () => S.ui.show('menu', { mission: m }) }).lay(...size), data = from === 'pause' ? { mission: m } : ended(m, from === 'crash' ? { card: { ...CARD, stars: 0, facts: { crash: { reason: 'HARD' } } } } : {}); S.ui.show('menu', { mission: missionById('sts-41b') }); S.ui.hide(); S.ui.show(from, data); S.press('All missions');
    assert.equal(S.ui.screen, 'menu'); assert.equal(S.ui.panel, 'missions', from); assert.deepEqual(S.text('[aria-selected="true"]'), ['Edwards']); assert.equal(S.doc.activeElement.textContent, 'Dry lake landing'); S.press('Close'); assert.equal(S.ui.panel, null); assert.deepEqual(S.text('h1'), ['Dry lakelanding']);
    if (from !== 'pause') { S.ui.hide(); S.ui.show(from, data); S.ui.nav('back'); assert.equal(S.ui.panel, null, 'Esc and B lead to the plain map'); } S.ui.dispose();
  }
});
test('a slider stays with the finger until it is lifted, also when a part of it says that it has lost the finger', () => {
  page(); const had = globalThis.getComputedStyle, P = page(); Object.assign(globalThis, { document: P.doc, getComputedStyle: () => ({ pointerEvents: 'none' }) });
  try {
    const got = [], el = sliderRow('Volume', { min: 0, max: 1, step: 0.05 }, 0.2, (v) => got.push(v), String).querySelector('.slider'), input = el.querySelector('input'), at = (x) => ({ pointerId: 7, button: 0, target: el, clientX: 10 + x * 200 }); input.getBoundingClientRect = () => ({ left: 0, width: 220 });
    el.fire('pointerdown', at(0.2)); el.fire('pointermove', at(0.25)); el.fire('lostpointercapture', { pointerId: 7, target: input }); for (const x of [0.4, 0.6, 0.9]) el.fire('pointermove', at(x)); assert.deepEqual(got, [0.25, 0.4, 0.6, 0.9]); el.fire('pointerup', at(0.9)); el.fire('pointermove', at(0.1)); assert.equal(got.at(-1), 0.9);
  } finally { globalThis.getComputedStyle = had; }
});
test('a phone is offered that the computer lands, and asked whether it is meant', (t) => {
  let now = 1000; t.mock.method(performance, 'now', () => now);
  let n = 0; const autoland = (o) => { assert.deepEqual(o, { quiet: true }); return ++n === 1 ? 'Sure?' : true; }, S = shell({ canAutoland: () => true, autoland }).lay(382, 580, true); S.ui.show('pause', { mission: missionById('sts-26') }); const b = S.press('Let the computer land'); assert.equal(b.textContent, 'Sure?', 'in the words of the game'); b.click(); assert.equal(n, 1, 'nobody reads that fast'); now += 401; b.click(); assert.equal(n, 2); S.ui.dispose();
  const D = shell({ canAutoland: () => true, autoland }).lay(); D.ui.show('pause', { mission: missionById('sts-26') }); assert.equal(D.find('Let the computer land'), undefined, 'there is a key for it'); D.ui.dispose();
});
test('after a landing: the score, its stars, one line of advice, and what to do next', () => {
  for (const size of SIZES) {
    const S = shell().lay(...size); S.ui.show('landing', ended()); assert.deepEqual(S.text('.digits'), ['930']); assert.equal(S.root.querySelectorAll('.won')[0].children.filter((i) => !i.classList.contains('missing')).length, 3); assert.equal(S.doc.activeElement.textContent, 'Fly again'); assert.equal(S.root.querySelectorAll('.primary').length, 1);
    S.press('Points'); assert.equal(S.ui.panel, 'points'); assert.deepEqual(S.text('td'), ['4.6 ft/s', '205 of 250', '2', '\u221260', '', '930']); assert.ok(!S.place.hash.includes('points'), 'it belongs to this flight'); S.press('Close'); S.press('Next mission'); assert.ok(S.last('quit')); S.ui.show('menu', { mission: missionById('sts-41b') }); assert.notEqual(S.last('look')[1], 'sts-41b', 'and the map comes up with that one'); S.ui.dispose();
  }
  const S = shell().lay(); S.ui.show('landing', ended(undefined, { card: { ...CARD, counts: false, stars: 0, why: 'The computer landed this one. It earns no stars.' } })); assert.match(S.text('.advice')[0], /computer landed/); assert.equal(S.root.querySelectorAll('.won').length, 0);
  S.ui.show('landing', ended(undefined, { card: { ...CARD, total: 1000 } })); assert.deepEqual(S.text('.digits'), ['1,000']); assert.ok(S.root.querySelector('.score').classList.contains('long')); S.ui.dispose();
});
test('the words of these pages follow the picture, and where they will stand can be asked before the page is up', () => {
  for (const size of SIZES) {
    const S = shell().lay(...size), after = () => S.root.querySelector('.after').dataset, data = ended(), plan = S.ui.plan('landing', data); assert.equal(S.ui.screen, null); assert.equal(S.root.querySelectorAll('.after').length, 0, 'and nothing of it stays'); assert.equal(S.ui.plan('landing', data), plan, 'the same object until something moves'); assert.deepEqual([plan.w, plan.h, plan.beside], [size[0], size[1], null]);
    assert.equal(plan.words.filter((b) => b.large).length, 4, 'the score and three stars'); assert.equal(plan.buttons.length, 4, 'all of them but the orange one'); S.ui.setGround({ tone: 'light', fill: 'ink' }); S.ui.show('landing', data); assert.deepEqual([after().tone, after().fill], ['light', 'ink'], 'from its first picture on');
    S.ui.setGround({ tone: 'dark', fill: 'track' }); assert.deepEqual([after().tone, after().fill], ['dark', 'track']); assert.notEqual(S.ui.plan('landing', data), plan); S.press('Points'); assert.equal(!!S.ui.plan('landing', data).beside, isWide(shapeOf(computeLayout({ w: size[0], h: size[1], touch: size[2] })))); S.press('Close'); assert.equal(S.ui.plan('landing', data).beside, null); S.ui.dispose();
  }
});
test('answers share a line as long as there is room, and never leave a gap in the last one', () => {
  assert.equal(columnsFor([69, 69, 99], 342), 3, 'three places on the folded phone'); assert.equal(columnsFor([80, 33, 63, 37, 61], 342), 0, 'one row, each as wide as its word'); assert.equal(columnsFor([107, 104, 116, 179], 440), 2); assert.equal(columnsFor([75, 85, 79, 60, 86], 440), 1, 'five in a column rather than three and two'); assert.equal(columnsFor(Array(10).fill(150), 440), 2); assert.equal(columnsFor([20], 300), 1);
  for (let n = 1; n < 13; n++) for (let room = 60; room < 700; room += 7) for (const w of [20, 90, 200]) { const c = columnsFor(Array.from({ length: n }, (_, i) => w - i % 3), room); assert.ok(c >= 0 && (!c || n % c === 0), `${n} answers in ${c} columns`); }
});
test('a goal is told once, not again after the replay or when the phone is turned', () => {
  const p = createProgress(null), goal = p.goals()[0], S = shell({ progress: p }).lay(382, 580, true), told = () => S.text('.toast'); S.ui.show('landing', ended(undefined, { news: { goals: [{ id: goal.id, text: goal.text }] } })); assert.deepEqual(told(), [`Goal reached: ${goal.text}`.replace(/\u00a0/g, ' ')]); S.ui.toast(''); assert.deepEqual(told(), []);
  S.lay(594, 368, true); S.ui.show('replay', {}); assert.ok(S.ui.reopen()); assert.equal(S.ui.screen, 'landing'); assert.deepEqual(told(), []); S.ui.dispose();
});
test('after a crash there is a title in the place of the score, and no stars', () => {
  const S = shell().lay(); S.ui.show('crash', ended(undefined, { card: { ...CARD, stars: 0, facts: { crash: { reason: 'SHORT' } } } })); assert.equal(S.root.querySelectorAll('.digits').length, 0); assert.equal(S.root.querySelectorAll('.won').length, 0); assert.ok(S.text('h1')[0].length > 5 && S.text('.advice')[0].length > 5); S.ui.dispose();
});
test('the advice after a crash speaks of what she was flown with, whatever the buttons are pressed with', () => {
  const S = shell().lay(), crash = ended(undefined, { card: { ...CARD, stars: 0, facts: { crash: { reason: 'HARD_LANDING', shortFt: 5920, kt: 306, sinkFtS: 155, gammaDeg: -17.6 }, maxNz: 1.3 } } }), mouse = () => S.root.fire('pointermove', { pointerType: 'mouse', movementX: 3 }), said = () => S.text('.advice')[0], keys = { ...info, device: 'keys' };
  S.ui.hide(); S.ui.setFlightOverlay(createState(), keys); S.ui.show('crash', crash); const first = said(); assert.match(first, /^Press the Down arrow/); mouse(); assert.equal(S.root.dataset.input, 'mouse');
  S.ui.hide(); S.ui.setFlightOverlay(createState(), keys); mouse(); assert.equal(S.root.dataset.input, 'keys'); S.ui.show('crash', crash); assert.equal(said(), first, 'the second time as well'); mouse(); S.ui.show('replay', {}); S.ui.setFlightOverlay(createState(), keys); S.ui.reopen(); assert.equal(said(), first, 'and after the replay'); S.ui.dispose();
});
test('keys that were still meant for the shuttle do nothing after a landing, and then they do', (t) => {
  let now = 1000; t.mock.method(performance, 'now', () => now); const S = shell().lay(); S.ui.show('landing', ended()); S.key('Enter'); S.key('Space'); S.ui.nav('ok'); S.key('Escape'); assert.deepEqual(S.did, []); S.key('KeyR'); assert.deepEqual(S.did, [['restart']], 'R never means anything else');
  now += 400; S.key('Escape'); assert.deepEqual(S.did.at(-1), ['quit']); S.key('Enter'); assert.equal(S.did.length, 2); now += 400; S.key('Enter'); assert.equal(S.did.at(-1)[0], 'restart'); assert.equal(S.key('KeyM'), false, 'the sound is not ours'); assert.equal(S.key('F5'), false); assert.equal(S.key('KeyX'), true, 'nothing behind the screen may answer');
  S.ui.show('replay', {}); S.did.length = 0; S.ui.reopen(); now += 400; S.key('Enter'); assert.deepEqual(S.did.map((d) => d[0]), ['restart'], 'whoever closes the replay flies nothing: the same page needs no second wait'); S.ui.dispose();
});
test('Enter on a choice that is made already means Fly, on any other button that button', () => {
  const S = shell().lay(); S.ui.show('menu', { mission: missionById('sts-41b') }); S.press('First landing'); S.key('Enter'); assert.deepEqual(S.last('fly').slice(0, 2), ['fly', 'sts-41b']); S.did.length = 0; S.find('Practice the turn').focus(); S.key('Enter'); assert.equal(S.last('fly'), undefined); assert.deepEqual(S.last('look'), ['look', 'drill-hac']); S.ui.dispose();
});
test('the replay: the tape answers wherever it is touched, and the button of the clock says what it does', () => {
  for (const size of SIZES) {
    const S = shell().lay(...size); S.ui.show('replay', { camera: 'Outside', at: 0.2, mark: 0.9, marks: [{ at: 0.55, label: 'The turn' }] }); assert.equal(S.ui.blocking, false); const marks = () => S.root.querySelector('.tape-marks').children.map((k) => k.attrs.title); assert.deepEqual(marks(), ['The turn', 'Touchdown']);
    S.ui.show('replay', { camera: 'From the runway', at: 0.3 }); assert.deepEqual(marks(), ['The turn', 'Touchdown'], 'they stay while it runs'); assert.equal(S.root.querySelector('.strip-end').children[0].textContent, 'From the runway'); const tape = S.root.querySelector('.tape'); tape.getBoundingClientRect = () => ({ left: 100, width: 200 }); tape.fire('pointerdown', { button: 0, pointerId: 3, clientX: 210 }); tape.fire('pointermove', { buttons: 1, clientX: 900 }); assert.deepEqual(S.did, [['seek', 0.55], ['seek', 1]]);
    assert.ok(S.find('Pause')); S.ui.show('replay', { at: 1, paused: true }); assert.ok(S.find('Play')); S.ui.show('replay', { at: 0.4, paused: false }); assert.ok(S.find('Pause')); S.lay(size[1], size[0], size[2]); assert.deepEqual(marks(), ['The turn', 'Touchdown'], 'and when the phone is turned'); S.press('Close'); assert.ok(S.last('exitReplay')); assert.equal(S.key('KeyC'), false, 'the cameras are the game\u2019s'); S.ui.dispose();
  }
});
test('the buttons of the replay are reached with Tab and pressed with Enter; without that the keys belong to the game', () => {
  const S = shell().lay(); S.ui.show('replay', { camera: 'Outside', at: 0.2 }); for (const k of ['Enter', 'Space', 'ArrowLeft', 'KeyC']) assert.equal(S.key(k), false, k); assert.deepEqual(S.did, []);
  const at = () => S.doc.activeElement?.getAttribute('aria-label') || S.doc.activeElement?.textContent, seen = []; for (const b of S.root.querySelectorAll('button')) { b.offsetParent = S.root; b.getClientRects = () => [1]; } for (let i = 0; i < 5; i++) { assert.equal(S.key('Tab'), true); seen.push(at()); } assert.deepEqual(seen, ['Pause', 'Outside', 'Save picture', 'Close', 'Pause']);
  S.key('Tab'); assert.equal(S.key('Enter'), true); S.key('Tab'); S.key('Space'); assert.deepEqual(S.did, [['view'], ['savePicture']]); assert.equal(S.key('ArrowLeft'), false, 'the arrows still turn the tape'); S.key('Backspace'); assert.deepEqual(S.did.at(-1), ['exitReplay']);
  S.root.querySelector('.strip').fire('click', { detail: 1 }); assert.equal(S.doc.activeElement, null, 'a click leaves no focus behind that Space would press'); S.ui.dispose();
});
test('the picture stays when the phone is turned or folded, and goes with any other change of screen', () => {
  const S = shell().lay(669, 867, true), pictures = () => S.root.querySelectorAll('.picture').length, label = () => S.doc.activeElement?.textContent; S.ui.show('replay', { camera: 'Outside', at: 0.4, mark: 0.2 }); assert.ok(S.ui.picture('blob:1')); assert.equal(label(), 'Close');
  for (const [w, h] of [[951, 585], [382, 580], [594, 368], [669, 867]]) { S.lay(w, h, true); assert.equal(pictures(), 1, `${w} by ${h}`); assert.equal(S.ui.blocking, true); assert.equal(label(), 'Close', 'and the keys are still with it'); } assert.deepEqual(S.freed, []);
  S.doc.activeElement.click(); assert.equal(pictures(), 0); assert.deepEqual(S.freed, ['blob:1']); assert.equal(S.ui.screen, 'replay'); assert.equal(S.ui.blocking, false);
  for (const go of [() => S.ui.show('pause', { mission: MISSIONS[0] }), () => S.ui.hide(), () => S.ui.dispose()]) { S.ui.show('replay', {}); S.freed.length = 0; S.ui.picture('blob:2'); go(); assert.equal(pictures(), 0); assert.deepEqual(S.freed, ['blob:2']); }
});
test('a finger chooses the words for thumbs on a phone, also after a gamepad, and never on a desk with a touch screen', () => {
  const S = shell().lay(), words = () => S.root.dataset.input; S.ui.show('replay', {}); assert.equal(words(), 'keys'); S.touch(); assert.equal(words(), 'keys'); S.root.fire('pointerdown', { pointerType: 'mouse' }); assert.equal(words(), 'mouse'); S.touch(); assert.equal(words(), 'mouse'); S.ui.setDevice('pad'); S.touch(); assert.equal(words(), 'pad'); S.ui.dispose();
  const V = shell().lay(951, 585, true); V.ui.show('replay', {}); V.touch(); assert.equal(V.root.dataset.input, 'touch'); V.ui.setDevice('pad'); assert.equal(V.root.dataset.input, 'pad'); V.touch(); assert.equal(V.root.dataset.input, 'touch'); V.ui.dispose();
});
test('no sign carries its bare name as a class, and every page of tabs has the name of its tab', () => {
  Object.assign(globalThis, { document: page().doc }); for (const n of ['pause', 'menu', 'lock', 'close']) assert.equal(icon(n).getAttribute('class') ?? 'icon', 'icon', 'a rule for the screen of that name would hit it'); assert.ok(icon('star').classList.contains('star')); assert.ok(!icon('pause').classList.contains('pause'));
  const S = shell().lay(); S.ui.show('menu', { mission: missionById('sts-41b') }); S.press('Menu'); S.press('Settings'); const name = () => S.root.querySelector('[role="tabpanel"]').attrs['aria-label']; assert.equal(name(), 'Flying'); S.press('Sound'); assert.equal(name(), 'Sound'); S.ui.dispose();
});
test('where the way may go is the same object until something moves, and nothing when the map is not up', () => {
  const S = shell().lay(951, 585, true); assert.equal(S.ui.room(), null); S.ui.show('menu', { mission: missionById('sts-41b') }); const a = S.ui.room(); assert.ok(a.free && a.plate.w === 140 && a.fold.x0 === 475.5 && a.name); assert.equal(a.keep.length, 3); assert.equal(S.ui.room(), a); S.press('First landing'); const b = S.ui.room(); assert.notEqual(b, a); assert.equal(b.keep.length, 1, 'only Fly is left beside the panel'); S.press('Close'); assert.equal(S.ui.room().keep.length, 3);
  S.ui.show('pause', { mission: missionById('sts-41b') }); assert.equal(S.ui.room(), null); S.ui.show('landing', ended()); const g = S.ui.gap(); assert.ok(g); assert.equal(S.ui.gap(), g); S.ui.dispose();
});
test('no screen, in no shape, uses a word that was given up', () => {
  const GONE = /\b(medals?|gold|silver|bronze|grades?|achievements?|patch(es)?|orbiter|vehicle|bird|HUD|boards|cone|autoland|autopilot|simsup|centre|colour|metres?|tyres?|debrief|briefing|logbook)\b/i;
  const p = createProgress(null); p.setSetting('unlockAll', true);
  for (const size of SIZES) {
    const S = shell({ progress: p, canAutoland: () => true }).lay(...size), look = (at) => { for (const e of S.root.querySelectorAll('button, span, p, h1, h2, td, th, i, div')) for (const t of [e.childElementCount && e.children.length ? '' : e.textContent, e.attrs.title, e.attrs['aria-label']]) if (typeof t === 'string') { assert.doesNotMatch(t, GONE, `${at}: ${t}`); assert.doesNotMatch(t, / [|\u00b7\u2022] /, `${at}: ${t}`); } };
    S.ui.show('menu', { mission: missionById('sts-41b') }); look('menu'); S.press('First landing'); for (const tab of ['Edwards', 'Kennedy', 'White Sands']) { S.press(tab); look(tab); } S.press('Close');
    for (const [page_, tabs] of [['Free flight', ['Show more']], ['Records', ['Touchdowns', 'Goals', 'Show more']], ['How to land', ['Controls', 'Display']], ['Settings', ['Picture', 'Sound', 'Missions']]]) { S.press('Menu'); S.press(page_); look(page_); for (const t of tabs) { S.press(t); look(`${page_}, ${t}`); } S.press('Close'); }
    for (const [name, d] of [['pause', { mission: missionById('sts-41b') }], ['landing', ended()], ['crash', ended(undefined, { card: { ...CARD, stars: 0, facts: { crash: { reason: 'HARD' } } } })], ['replay', { camera: 'Outside' }]]) { S.ui.show(name, d); look(name); } for (const k of Object.keys(NOTICES)) { S.ui.notice(k); look(k); } S.ui.notice(null); S.ui.dispose();
  }
});
test('it goes without a trace', () => {
  const S = shell().lay(382, 580, true); S.ui.show('menu', { mission: missionById('sts-41b') }); S.press('Menu'); S.press('Settings'); S.ui.toast('Records deleted.'); S.ui.dispose(); assert.equal(S.root.listening + S.win.listening + S.doc.listening, 0); assert.equal(S.root.kids.length, 0); assert.ok(!S.root.classList.contains('hands'));
});
