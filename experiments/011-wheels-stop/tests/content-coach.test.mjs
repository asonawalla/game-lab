// The coach in real flights: every tick of them, next to the prompts that share the screen with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORRECTIONS, HAND_CORRECTIONS, createHintRunner, crashAdvice, crashKind, formatHint, hintsFor } from '../src/game/coach.js';
import { Sim, DT } from '../src/sim/sim.js';
import { createControls, PHASE } from '../src/shared/state.js';
import { DEG, KT2MS, M2FT, RAD } from '../src/shared/units.js';
import { MISSIONS, missionById } from '../src/game/missions.js';
import { dailyMission } from '../src/game/daily.js';
import { scoreRun } from '../src/game/scoring.js';
import { createPrompts, noseFalling, pullAdvice } from '../src/ui/prompts.js';
import { HumanPilot } from './pilots.mjs';
import { ThumbPilot } from './thumbs.mjs';

const NOVICE = { novice: true, assist: 'pilot', chute: true };
/** Fly with the coach on. hand(state, controls) flies, or a HumanPilot by name; each(state, hint, advice) sees every tick. Returns the hints in order, with the time and height each came up. hands: the lines for thumbs, which say what the prompts say at a desk. */
function coached(id, hand, { seed = 3, assist = 'pilot', each = null, hands = false } = {}) {
  const m = missionById(id), sim = new Sim(m, { seed, assist }), c = createControls(), pilot = typeof hand === 'string' ? new HumanPilot(hand, seed * 7919 + 13, { assist }) : null;
  const run = createHintRunner(hintsFor(id, { ...NOVICE, assist, chute: m.chute, hands }), hands ? HAND_CORRECTIONS : CORRECTIONS), log = []; let prev = null;
  while (!sim.over) {
    if (pilot) pilot.step(DT, sim.state, c); else { c.autopilot = false; c.pitch = c.roll = 0; hand(sim.state, c); }
    sim.step(c); sim.events.length = 0; const s = sim.state, h = run.update(s, DT, c.pitch); if (h && h !== prev) log.push({ h, text: h.text, t: s.t, ft: s.radAlt * M2FT }); prev = h; each?.(s, h);
  }
  return { log, sim, record: sim.record, card: scoreRun(sim.record, m, assist), mission: m };
}

const PULLS = /arrow now|^Below the diamond/, EASES = /^Too much\. Ease|^Still too high|^Climbing again|^Too slow\. Press the Up|^Too high/, GENTLE = /Raise the nose gently|Keep raising the nose/;
test('one voice about the nose: the coach, the prompts and the diamond never contradict each other', () => {
  let pulls = 0, eases = 0;
  for (const hands of [false, true]) for (const [id, skill, assist, seeds] of [['drill-flare', 'novice', 'pilot', 14], ['drill-flare', 'average', 'pilot', 14], ['sts-8', 'novice', 'cadet', 8], ['sts-26', 'novice', 'pilot', 8], ['drill-speed', 'average', 'pilot', 6]]) for (let seed = 1; seed <= seeds; seed++) {
    const P = createPrompts(() => {}), info = { device: 'keys', chute: true, assist, coach: true, replay: false }; let nose = 0, up = 99, down = 99, was = null, since = 0;
    coached(id, skill, { seed, assist, hands, each(s, h) {
      P.update(s, info, true); nose = s.phase === PHASE.ROLLOUT ? 0 : pullAdvice(s, nose); up = nose > 0 ? 0 : up + DT; down = nose < 0 ? 0 : down + DT;
      if (h !== was) { was = h; since = s.t; } if (!h) return; const at = () => `${id} ${skill} seed ${seed} at ${s.t.toFixed(2)}, ${(s.radAlt * M2FT).toFixed(0)} ft: ${h.text}`;
      if (PULLS.test(h.text)) { pulls++; assert.ok(hands, `${at()} is for the prompt to say`); assert.ok(up <= 0.5, `${at()} but nobody wants a pull`); assert.ok(!P.on.ease, `${at()} next to EASE OFF`); }
      if (/^Too much\. Ease/.test(h.text)) { eases++; assert.ok(hands, `${at()} is for the prompt to say`); assert.ok(down <= 0.5, `${at()} but it is fine`); }
      if (EASES.test(h.text)) assert.ok(!P.on.pull || s.radAlt * M2FT < 60, `${at()} next to PULL`);
      if (GENTLE.test(h.text)) assert.ok(s.caution !== 'SINK RATE' && s.caution !== 'PULL UP' && nose === 0, `${at()} with ${s.caution || nose}`);
      if (GENTLE.test(h.text) || /let the speed drop/.test(h.text)) assert.ok((nose >= 0 && s.vs < 0.5) || (!GENTLE.test(h.text) && s.t - since < 1.3), at());
      const kt = s.eas / KT2MS, ft = s.radAlt * M2FT;
      if (/^Too high/.test(h.text) && ft > 60) assert.ok(!P.on.pull && nose <= 0, `${at()} next to PULL`);
      if (/^Keep the nose where it is\.$/.test(h.text)) assert.ok(s.phase === PHASE.ROLLOUT || (kt > 165 && ft < 25.5), `${at()} at ${kt.toFixed(0)} kt`);
      if (/^Keep raising the nose/.test(h.text)) assert.ok(kt > 194.5 && s.pos.z * M2FT > -3510, `${at()} at ${kt.toFixed(0)} kt, ${(-s.pos.z * M2FT).toFixed(0)} ft down the runway`);
      if (/^Too slow/.test(h.text)) assert.ok(s.caution !== 'SINK RATE' && s.caution !== 'PULL UP', `${at()} with ${s.caution}`);
      if (/^Lower the nose slowly/.test(h.text)) assert.ok(hands && !noseFalling(s) && !s.wowNose, `${at()}, and it is on its way`);
      if (/^Keep the nose where it is\.$/.test(h.text)) assert.ok(!P.on.nose, `${at()} next to LOWER THE NOSE`);
      if (/to brake\b/.test(h.text)) assert.ok(hands && s.brake < 0.1, `${at()}, and they are on`);
    } });
  }
  assert.ok(pulls > 500 && eases > 500, `${pulls} ticks of pull, ${eases} of ease off`);
});

test('nobody is told to wait with the pull while the caution calls for one', () => {
  for (const id of ['drill-flare', 'sts-26']) for (const hold of [(s, c) => { c.pitch = -1; }, (s, c) => { c.pitch = s.gamma > -32 * RAD ? -0.4 : 0; }]) {
    let called = false; coached(id, hold, { each: (s, h) => { called ||= s.caution === 'PULL UP'; assert.ok(!(s.caution === 'PULL UP' && /^Wait\./.test(h?.text)), `${id} at ${(s.radAlt * M2FT).toFixed(0)} ft`); } }); assert.ok(called);
  }
});

test('while the computer flies the coach says nothing, and whoever takes over is coached from there', () => {
  for (const id of ['drill-flare', 'drill-speed', 'drill-hac', 'sts-8']) assert.equal(coached(id, (s, c) => { c.autopilot = true; }).log.length, 0, id);
  const { log } = coached('drill-flare', (s, c) => { c.autopilot = s.radAlt * M2FT > 1500; c.pitch = 0; }, { hands: true }); assert.ok(log.length && log.every((l) => l.ft < 1500), log.map((l) => `${l.ft.toFixed(0)} ${l.text}`).join(' | ')); assert.ok(log.some((l) => PULLS.test(l.text)), 'the pull stops, and is asked for');
  let quiet = 0; coached('drill-hac', (s, c) => { c.autopilot = s.t > 10 && s.t < 20; }, { each: (s, h) => { if (s.autopilot) { quiet++; assert.equal(h, null); } } }); assert.ok(quiet > 1000);
});

/** Autopilot to the runway, then hold the stick back for so many seconds: how a balloon is made. */
const bounce = (back, stick = 1, after = 0) => { let t0 = -1; return (s, c) => { if (t0 < 0 && s.wowMain) t0 = s.t; if (t0 < 0) { c.autopilot = s.radAlt > 14 || s.eas < 224 * KT2MS; c.pitch = s.vs < -2.5 ? 0.2 : -0.12; } else c.pitch = s.t - t0 < back ? stick : after; }; };
test('up again after the touchdown: a hop is held, a balloon is let go', () => {
  let climb = -1, came = -1, since = -1, most = 0, hop = 0;
  const big = coached('drill-flare', bounce(1), { each(s, h) {
    if (s.phase !== PHASE.ROLLOUT || s.wowMain) { if (climb > 0) since = -1; return; } const alt = s.radAlt * M2FT; if (climb < 0 && s.vs > 0.4) climb = s.t; if (came < 0 && /^Climbing again/.test(h?.text)) came = s.t;
    since = alt < 10 && s.vs < -0.4 ? (since < 0 ? s.t : since) : -1; if (since > 0 && /^Climbing again/.test(h?.text)) most = Math.max(most, s.t - since);
  } });
  assert.ok(big.record.skipHigh > 5, `${big.record.skipHigh.toFixed(1)} m`); assert.ok(came > 0 && came - climb <= 0.5, `the hint comes ${(came - climb).toFixed(2)} s after the climb begins`); assert.ok(most <= 0.5, `and stays ${most.toFixed(2)} s after it is over`);
  const small = coached('drill-flare', bounce(0.45, 0.8), { each(s) { if (s.phase === PHASE.ROLLOUT && !s.wowMain) hop = Math.max(hop, s.radAlt * M2FT); } }), said = small.log.map((l) => l.text);
  assert.ok(hop > 0.5 && hop < 3, `${hop.toFixed(1)} ft`); assert.ok(said.includes('Keep the nose where it is.') && !said.some((t) => /^Climbing again/.test(t)), said.join(' | '));
  const lost = coached('drill-flare', bounce(2)); assert.equal(lost.record.outcome, 'crash'); assert.equal(crashKind(lost.card), 'BALLOON'); assert.match(crashAdvice(lost.card, lost.mission).tip, /^Ease off/);
});

// --- Around the circle -------------------------------------------------------------------------------------------------------------------
const CUE_IN = /^(Start the turn|Bank (left|right)|The diamond is on the \w+\. Press the \w+ arrow\.)/, CUE_OUT = /^(The turn is almost over|Press the \w+ arrow to level the wings|Too much bank)/;
test('nobody turning: it is said again, and which way, until somebody does', () => {
  for (const mirror of [false, true]) {
    const m = missionById('drill-hac'), list = hintsFor('drill-hac', NOVICE), sim = new Sim(m, { seed: 3 }), c = createControls(), run = createHintRunner(list); let last = -1, gap = 0, prev = null, n = 0; const texts = new Set();
    while (!sim.over) {
      sim.step(c); const s = sim.state, side = mirror ? -1 : 1, v = mirror ? { ...s, pos: { ...s.pos, x: -s.pos.x }, roll: -s.roll, p: -s.p, guid: { ...s.guid, bankCmd: -s.guid.bankCmd, xtrack: -s.guid.xtrack, hac: { ...s.guid.hac, dir: -s.guid.hac.dir } } } : s, h = run.update(v, DT);
      if (h && h !== prev && CUE_IN.test(h.text)) { n++; last = s.t; texts.add(h.text); assert.ok(/right/i.test(h.text) === (v.guid.bankCmd > 0), `${side} ${h.text}`); } prev = h;
      if (s.phase === PHASE.HAC && Math.abs(s.guid.bankCmd - s.roll) * DEG > 15) gap = Math.max(gap, s.t - Math.max(last, 0));
    }
    assert.ok(n >= 5, `${n} times`); assert.ok(gap <= 10, `${gap.toFixed(1)} s of silence`); assert.ok(texts.size >= 3, 'in different words'); for (const t of texts) if (!/^Start the turn/.test(t)) assert.match(t, /diamond/, 'and what to look at');
  }
});
test('who turns without being told hears it once: one call to roll in, one to roll out', () => {
  for (const assist of ['pilot', 'cadet']) for (let seed = 1; seed <= 16; seed++) { const { log } = coached('drill-hac', 'average', { seed, assist }), count = (re) => log.filter((l) => re.test(l.text)).length; assert.ok(count(CUE_IN) <= 1 && count(CUE_OUT) <= 1, `seed ${seed} ${assist}: ${log.map((l) => l.text).join(' | ')}`); }
  // Around it goes, and nobody takes the bank off again.
  const stuck = coached('drill-hac', (s, c) => { c.autopilot = s.t < 40; }), at = stuck.log.filter((l) => CUE_OUT.test(l.text) || CUE_IN.test(l.text)).map((l) => l.t); assert.ok(at.filter((t) => t > 40).length >= 3, 'still banked: it is said until it is done'); for (let i = 1; i < at.length; i++) if (at[i - 1] > 40) assert.ok(at[i] - at[i - 1] >= 7, 'but not without a pause');
});

test('beside the line on a straight final the coach asks for a little bank, never for the forty-five degrees of the circle', () => {
  for (const id of ['sts-41b', 'sts-8', 'sts-51d', 'special-eyes']) {
    const side = Math.sign(missionById(id).start.dX), idle = coached(id, () => {}), said = idle.log.map((l) => l.text).filter((t) => /a little, then level the wings/.test(t)); assert.equal(said.length, 1, idle.log.map((l) => l.text).join(' | ')); assert.match(said[0], side > 0 ? /on the left.*Left arrow/ : /on the right.*Right arrow/);
    for (let seed = 1; seed <= 6; seed++) for (const { text } of coached(id, 'novice', { seed }).log) assert.ok(!/^Start the turn|45 degrees/.test(text), `${id} seed ${seed}: ${text}`);
  }
  for (const id of ['sts-49', 'special-roulette']) for (let seed = 1; seed <= 6; seed++) for (const { text } of coached(id, 'novice', { seed }).log) assert.ok(!/^Start the turn/.test(text), `${id} joins at the end of the turn: ${text}`);
});
test('after the turn: off the diamond it is said which way within three seconds, and "the turn is over" only when it is', () => {
  for (const [off, want, not] of [[-3, /^The diamond is above you\. Press the Down arrow\.$/, /below you/], [3, /^The diamond is below you\. Press the Up arrow\.$/, /above you/]]) {
    let since = -1, came = -1, n = 0, prev = null;
    coached('drill-hac', (s, c) => { c.autopilot = s.phase !== PHASE.OGS || s.radAlt * M2FT > 11000; if (c.autopilot) return; c.pitch = Math.max(-1, Math.min(1, (s.guid.gammaCmd + off * RAD - s.gamma) * DEG * 0.25 - s.q * 3)); c.roll = Math.max(-0.5, Math.min(0.5, (s.guid.bankCmd - s.roll) * 1.5 - s.p * 1.5)); }, { each(s, h) {
      const e = (s.guid.gammaCmd - s.gamma) * DEG; if (s.autopilot || s.phase !== PHASE.OGS || s.radAlt * M2FT < 2300) return; if (since < 0 && Math.abs(e) > 2.5) since = s.t;
      if (h && h !== prev) { assert.ok(!not.test(h.text), h.text); if (want.test(h.text)) { n++; if (came < 0) came = s.t; } } prev = h;
    } });
    assert.ok(since > 0 && came > 0 && came - since <= 3, `${off} deg: after ${(came - since).toFixed(1)} s`); assert.ok(n >= 3, `${n} times on the way down`);
  }
  let final = 0; for (const skill of ['novice', 'average']) for (let seed = 1; seed <= 12; seed++) coached('drill-hac', skill, { seed, each(s, h) { if (/^The turn is over/.test(h?.text)) { final++; assert.ok(Math.max(Math.abs(s.track), Math.abs(s.guid.bankCmd)) * DEG <= 10.5, `${skill} ${seed} at ${s.t.toFixed(1)}: ${(s.track * DEG).toFixed(0)} deg off, ${(s.guid.bankCmd * DEG).toFixed(0)} asked for`); } } }); assert.ok(final > 1000);
});
test('on final and pointing past the diamond: the side is named until somebody banks toward it, and who does is left alone', () => {
  for (const side of [1, -1]) {
    const at = []; let prev = null, out = 0;
    coached('drill-hac', (s, c) => { c.autopilot = s.phase !== PHASE.OGS || s.radAlt * M2FT > 11000; if (c.autopilot) return; const e = (s.guid.gammaCmd - s.gamma) * DEG * 0.25 - s.q * 3; c.pitch = Math.max(-1, Math.min(1, e)); c.roll = Math.max(-1, Math.min(1, (s.track * DEG * side < 14 ? (12 * side) / DEG - s.roll : -s.roll) * 2 - s.p)); }, { each(s, h) {
      if (s.autopilot || s.phase !== PHASE.OGS || s.radAlt * M2FT < 2300) { prev = h; return; } if (!out && Math.abs(s.guid.bankCmd - s.roll) * DEG > 15) out = s.t;
      if (h && h !== prev && /The diamond is on the (left|right)\. Press the/.test(h.text)) { at.push(s.t); assert.match(h.text, side > 0 ? /on the left.*Left arrow/ : /on the right.*Right arrow/); } prev = h;
    } });
    assert.ok(out > 0 && at.length >= 3 && at.find((t) => t >= out - 8) - out < 9, `${side}: off from ${out.toFixed(1)}, said at ${at.map((t) => t.toFixed(1))}`); for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= 7, 'but not without a pause');
  }
  for (let seed = 1; seed <= 12; seed++) { const n = coached('drill-hac', 'average', { seed }).log.filter((l) => /The diamond is on the \w+\. Press the \w+ arrow\./.test(l.text)).length; assert.ok(n <= 1, `seed ${seed}: ${n} times to somebody who flies it`); }
});
test('the speedbrake: the coach says to take it, and to give it back only if you have', () => {
  const idle = coached('drill-speed', (s, c) => { c.pitch = s.guid.gammaCmd > s.gamma ? 0.3 : -0.1; }, { each: (s, h) => assert.ok(!(s.speedbrakeAuto && /give the speedbrake back/.test(h?.text)), 'there is nothing to hand back') });
  assert.ok(idle.log.some((l) => /^To earn the points, move the speedbrake yourself with Q and E\.$/.test(l.text)), idle.log.map((l) => l.text).join(' | ')); assert.equal(idle.record.ogsHand, 0);
  assert.ok(!idle.log.some((l) => /give the speedbrake back/.test(l.text)));
  const hand = coached('drill-speed', (s, c) => { c.pitch = Math.max(-0.3, Math.min(1, (s.guid.gammaCmd - s.gamma) * DEG * 0.25 - s.q * 3)); c.speedbrakeAuto = s.t < 2; c.speedbrake = s.radAlt * M2FT > 3300 ? 0.6 : 0.3; }); assert.ok(!hand.log.some((l) => /To earn the points/.test(l.text)) && hand.log.some((l) => /^Press F to give the speedbrake back to the computer\.$/.test(l.text)), hand.log.map((l) => l.text).join(' | '));
  assert.ok(!hintsFor('drill-speed', { assist: 'commander' }).some((h) => /give the speedbrake back/.test(h.text)), 'no computer to give it to');
});

// --- In two hands ------------------------------------------------------------------------------------------------------------------------
/** The same for thumbs, with the words they read. hand as above, or a ThumbPilot by name; each(state, text, controls, log). from = what else is asked of hintsFor. */
function thumbed(m, hand, { seed = 3, each = null, from = NOVICE } = {}) {
  const sim = new Sim(m, { seed, assist: 'pilot' }), c = createControls(), pilot = typeof hand === 'string' ? new ThumbPilot(hand, seed * 7919 + 13, { assist: 'pilot', hands: 'deck' }) : null;
  const run = createHintRunner(hintsFor(m.id, { ...from, chute: m.chute, hands: true }), HAND_CORRECTIONS), log = []; let prev = null, text = '';
  while (!sim.over) {
    if (pilot) pilot.step(DT, sim.state, c); else { c.pitch = c.roll = 0; hand(sim.state, c, text); }
    sim.step(c); sim.events.length = 0; const s = sim.state, h = run.update(s, DT, c.pitch); if (h !== prev) { text = h ? formatHint(h, { device: 'touch' }) : ''; if (h) log.push({ text, t: s.t, ft: s.radAlt * M2FT }); } prev = h; each?.(s, text, c, log);
  }
  return { log, sim, record: sim.record };
}
const FLARING = missionById('drill-flare'), HACS = missionById('drill-hac');
/** Pulls at 300 ft until the shuttle climbs, then lets go. then(s, text, seconds since) flies from there. free = when that was. */
function balloon(then) {
  let free = -1; const words = []; const hand = (s, c, text) => {
    const ft = s.radAlt * M2FT; if (free < 0) { if (ft < 2000) c.pitch = s.gamma < s.guid.gammaCmd - 0.01 ? 0.45 : 0.05; if (ft < 420) c.gear = true; if (ft < 300) { c.pitch = 0.75; if (s.vs > 0) { free = s.t; c.pitch = 0; } } }
    else { if (text !== words.at(-1)?.text) words.push({ text, after: s.t - free }); c.pitch = then(s, text, s.t - free); }
  }; return { hand, words };
}
test('a thumb that has let go is not told to ease off: it hears what comes next, within a second', () => {
  const B = balloon(() => 0), f = thumbed(FLARING, B.hand), said = B.words.filter((w) => w.text); assert.equal(f.log.filter((l) => l.text === 'Too much. Ease off.').length, 1, 'while it pulled');
  const next = said.find((w) => /^Still too high\. Ease the stick up\.$/.test(w.text)); assert.ok(next && next.after > 0.3 && next.after < 1, JSON.stringify(said)); assert.ok(!said.some((w) => w.after > 0.1 && /Ease off/.test(w.text)), JSON.stringify(said));
});
test('who pushes a little when told to lands, and is never sent both ways at once', () => {
  let way = 0, seen = -9; const B = balloon((s, text, t) => (/Ease the stick up|Climbing again|Lower the nose/.test(text) ? -0.35 : t > 1 ? Math.max(-0.15, Math.min(0.6, (s.guid.gammaCmd - s.gamma) * DEG * 0.2 - s.q * 3)) : 0));
  const f = thumbed(FLARING, B.hand, { each(s, text) { const now = !B.words.length ? 0 : /Ease (the stick up|off)/i.test(text) ? -1 : /pull the stick/i.test(text) ? 1 : 0; if (!now) return; assert.ok(now === way || s.t - seen > 1.2, `${text} ${(s.t - seen).toFixed(1)} s after the opposite`); way = now; seen = s.t; } });
  assert.notEqual(f.record.outcome, 'crash'); assert.ok(f.record.td.sink * M2FT < 9.5, `${(f.record.td.sink * M2FT).toFixed(1)} ft/s`);
});
/** Computer to the end of the turn, then somebody who flies at the runway in the window, whatever the diamond says. */
const byEye = (s, c) => { c.autopilot = s.guid.hac.active; if (c.autopilot) return; const want = Math.max(-25, Math.min(25, (-Math.atan(s.pos.x / (s.gs * 7)) - s.track) * DEG * 4)) / DEG; c.pitch = Math.max(-1, Math.min(1, (s.guid.gammaCmd - s.gamma) * DEG * 0.3 - s.q * 3)); c.roll = Math.max(-1, Math.min(1, (want - s.roll) * 2 - s.p)); };
test('a diamond that is off to one side: thumbs are told once to believe their eyes, and nobody sends them after it', () => {
  const side = /^The diamond is on the|until the flight path is on the diamond/, told = 'The diamond is off to one side. Aim at the runway you can see.', list = [dailyMission('2026-12-23'), { ...missionById('sts-41b'), failures: ['NAV_BIAS'] }]; assert.ok(list[0].failures.includes('NAV_BIAS'));
  for (const m of list) { const { log } = thumbed(m, byEye), at = log.filter((l) => l.text === told); assert.equal(at.length, 1, m.id); assert.ok(at[0].ft > 6000, `${m.id} at ${at[0].ft.toFixed(0)} ft`); assert.ok(!log.some((l) => l.ft > 3000 && l.ft < at[0].ft && side.test(l.text)), log.map((l) => `${l.ft.toFixed(0)} ${l.text}`).join(' | ')); }
  const sound = thumbed({ ...missionById('sts-41b'), failures: [] }, () => {}); assert.ok(!sound.log.some((l) => l.text === told)); assert.ok(sound.log.some((l) => side.test(l.text)), 'a sound diamond is still to be followed');
});
test('around the circle with a thumb: never two banks against each other, never level too early, and something steady in between', () => {
  const L = /stick left/i, R = /stick right/i; let turns = 0, steady = 0;
  for (let seed = 1; seed <= 20; seed++) {
    let last = 0, at = -99, prev = ''; const { log } = thumbed(HACS, 'average', { seed, each(s, text) {
      const say = () => `seed ${seed} at ${s.t.toFixed(1)}, ${(s.guid.hac.turnRemaining * DEG).toFixed(0)} deg to go: ${text}`, now = L.test(text) ? -1 : R.test(text) ? 1 : 0;
      if (now) { assert.ok(now === last || s.t - at >= 5, say()); last = now; at = s.t; } if (text !== prev && s.guid.hac.turnRemaining * DEG > 30) assert.ok(!/level the wings|almost over/i.test(text), say()); assert.ok(!/\b(square|round)\b/.test(text), say());
      if (s.guid.hac.active && s.guid.hac.turnRemaining * DEG > 40 && s.t > 8) { turns += DT; if (text) steady += DT; } prev = text;
    } }); assert.ok(log.some((l) => l.text === 'Bank about 45 degrees. Keep the flight path on the diamond.'), `seed ${seed}`);
  }
  assert.ok(steady / turns > 0.95, `${(steady / turns * 100).toFixed(0)} % of the turn with a line`);
});
test('in the turn nobody asks for a pull as such, because a steady one leads far above the diamond', () => {
  const sim = new Sim(HACS, { seed: 3, assist: 'pilot' }), c = createControls(), s = sim.state; let high = 0; for (let i = 0; i < 45 / DT; i++) { c.roll = Math.max(-1, Math.min(1, (s.guid.bankCmd - s.roll) * 3)); c.pitch = s.guid.hac.active && Math.abs(s.roll) > 0.5 ? 0.1 : 0; sim.step(c); sim.events.length = 0; high = (s.gamma - s.guid.gammaCmd) * DEG; } assert.ok(high > 8, `${high.toFixed(1)} deg above it after 45 s with a tenth of the stick`);
  const line = hintsFor('drill-hac', { ...NOVICE, hands: true }).find((h) => h.always); assert.doesNotMatch(formatHint(line, { device: 'touch' }), /pull|stick/i); assert.match(formatHint(line, { device: 'touch' }), /diamond/);
  assert.ok(hintsFor('drill-hac', NOVICE).some((h) => /^The nose drops in the turn\. Press the Down arrow a little\.$/.test(h.text)));
});
test('"Tap CHUTE" is over as soon as the chute is out, and stays for whoever has not pulled it; the desk has a prompt for it', () => {
  /** The computer lands, then the nose is held as it is; pulled = s after the touchdown at which CHUTE is tapped. Answers from when to when the line stood. */
  const line = (pulled, chute = true) => {
    const sim = new Sim(FLARING, { seed: 3, assist: 'pilot' }), c = createControls(), run = createHintRunner(hintsFor('drill-flare', { ...NOVICE, chute, hands: true }), HAND_CORRECTIONS), s = sim.state; let down = -1, from = -1, to = -1;
    while (!sim.over && to < 0) { c.autopilot = down < 0; c.pitch = 0.25; c.chute = down >= 0 && s.t - down > pulled; sim.step(c); sim.events.length = 0; if (down < 0 && s.wowMain) down = s.t; const on = /^Keep the nose where it is/.test(formatHint(run.update(s, DT, c.pitch), { device: 'touch' })); if (on && from < 0) from = s.t; if (!on && from >= 0) to = s.t; }
    assert.ok(from >= 0 && from - down < 0.1, 'it is asked for'); return to - from;
  };
  assert.ok(line(0.1) > 1.1 && line(0.1) < 1.3, `${line(0.1).toFixed(2)} s: long enough to be read as a line`); assert.ok(Math.abs(line(1.4) - 1.4) < 0.1, `${line(1.4).toFixed(2)} s`);
  assert.ok(line(99) > 1.3); assert.ok(Math.abs(line(99) - line(99, false)) < 0.02, 'without a chute nothing is different');
  for (const id of ['drill-flare', 'drill-speed', 'drill-hac', 'sts-26']) { const of = (o) => hintsFor(id, { ...NOVICE, ...o }).filter((h) => /chute/i.test(h.text)).length; assert.deepEqual([of({}), of({ hands: true }), of({ hands: true, chute: false })], [0, 1, 0], id); }
});
test('the words for thumbs: short, no key, no shape of a symbol, and one list each', () => {
  const seen = new Set(); for (const m of MISSIONS) for (const novice of [false, true]) for (const learning of [false, true]) for (const chute of [false, true]) for (const h of hintsFor(m.id, { novice, learning, chute, assist: 'pilot', hands: true }) || []) seen.add(h); for (const h of HAND_CORRECTIONS) seen.add(h); assert.ok(seen.size > 30);
  for (const h of seen) { const t = formatHint(h, { device: 'touch' }); assert.ok(!/\b(square|round)\b|arrow|\b(press|key)\b|[<>{}]|undefined/i.test(t), t); assert.ok(t.length <= (HAND_CORRECTIONS.includes(h) ? 62 : 88), `${t.length}: ${t}`); }
  assert.notEqual(HAND_CORRECTIONS, CORRECTIONS); assert.ok(!CORRECTIONS.some((h) => /^Still too high|off to one side/.test(h.text)), 'the desk keeps its own');
});
test('the speedbrake in the hand: open it until it is open, and give it back at three thousand feet', () => {
  const m = missionById('drill-speed'), fly = (open) => thumbed(m, (s, c) => { c.speedbrakeAuto = open > 0 && s.radAlt * M2FT < 2900; c.speedbrake = s.t < 6 ? 0.28 : open || 0.28; c.pitch = Math.max(-0.3, Math.min(1, (s.guid.gammaCmd - s.gamma) * DEG * 0.25 - s.q * 3)); });
  const lazy = fly(0), order = lazy.log.find((l) => /lever/i.test(l.text)); assert.ok(order && order.t < 6, lazy.log.map((l) => `${l.t.toFixed(0)} ${l.text}`).join(' | ')); assert.ok(!lazy.log.some((l) => /To earn the points/.test(l.text)), 'the lever is in the hand already');
  const busy = fly(0.62).log.map((l) => l.text); assert.ok(busy.some((t) => /AUTO/.test(t)), busy.join(' | '));
});
