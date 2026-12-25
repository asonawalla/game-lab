// The director, the script and the sound model, without a browser. (What it sounds like is checked in dev/audio.html.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { LINES, SPEAKER } from '../src/audio/lines.js';
import { VOICE } from '../src/audio/voicebank.js';
import { createComms, speedClip, coastEast } from '../src/audio/comms.js';
import { speechSeconds, firstClipSeconds, createSpeech } from '../src/audio/speech.js';
import { computeBed, computeSmall, createBedLevels } from '../src/audio/bed.js';
import { SAMPLE_NAMES, renderSample } from '../src/audio/samples.js';
import { createAudio, MIX } from '../src/audio/audio.js';
import { createState, createControls, PHASE, EV } from '../src/shared/state.js';
import { makeRng } from '../src/shared/rng.js';
import { Sim } from '../src/sim/sim.js';
import { MISSIONS, flownFrom } from '../src/game/missions.js';
import { HumanPilot } from './pilots.mjs';
import { obey } from './sim.fixtures.mjs';
import { SITES, worldToGeo } from '../src/world/sites.js';
import { M2FT, MS2KT, KT2MS, FT2M, RAD } from '../src/shared/units.js';
import { wrapPi } from '../src/shared/math.js';

const ALT = /^alt(\d+)$/;
/** Runs the director on a clock and writes down everything it says, with the state it was said in. */
function booth(seed = 3) {
  const log = [], caps = []; let t = 0, st = null;
  const comms = createComms({
    speak: (ids, who, late) => log.push({ t, late, ids: [...ids], who, mach: st?.mach || 0, end: t + speechSeconds(ids, who), ft: st ? (st.pos.y > 400 ? st.pos.y : st.radAlt) * M2FT : 0, kt: st ? st.eas * MS2KT : 0, caution: st?.caution || '', wow: !!st?.wowMain, vs: st?.vs || 0, right: st ? wrapPi(st.guid.trackCmd - st.track) : 0, xtrack: st?.guid.xtrack || 0 }),
    hush: () => { const l = log.at(-1); if (l) { l.end = Math.min(l.end, t); l.cut = true; } },
    seconds: speechSeconds, first: firstClipSeconds, caption: (text, who, o) => { if (text) caps.push({ t, text, who, o }); },
  }, { random: makeRng(seed) });
  return { comms, log, caps, step(s, dt) { t += dt; st = s; comms.update(s, dt); }, get t() { return t; } };
}
function fly(mission, { seed = 5, after = 14, pilot } = {}) {
  const b = booth(seed), sim = new Sim(mission, { seed }), c = createControls(); c.autopilot = !pilot;
  b.comms.startRun(mission); let told = false, extra = 0; const events = [];
  while (extra < after && b.t < 900) {
    if (!sim.over) { for (let i = 0; i < 2; i++) { pilot?.(sim, c); sim.step(c); } sim.drainEvents((e) => { events.push(e); b.comms.event(e, sim.state); }); } else { if (!told) { told = true; b.comms.endRun(sim.record); } extra += 1 / 60; }
    b.step(sim.state, 1 / 60);
  }
  return { ...b, sim, events, mission };
}
function rules(log, name) {
  for (let i = 1; i < log.length; i++) assert.ok(log[i].t >= log[i - 1].end - 1e-6, `${name}: ${log[i].ids} at ${log[i].t.toFixed(2)} talks over ${log[i - 1].ids}`);
  for (const l of log) {
    const m = ALT.exec(l.ids[0]); if (!m) continue; const ft = +m[1];
    assert.ok(!l.wow, `${name}: height call on the ground`);
    assert.ok(l.ft > ft - Math.max(6.5, ft * 0.18), `${name}: stale "${ft}" at ${l.ft.toFixed(0)} ft`);
    if (l.ids[1]) assert.ok(Math.abs(+l.ids[1].slice(3) - l.kt) <= 6, `${name}: said ${l.ids[1]} at ${l.kt.toFixed(0)} kt`);
  }
}

test('every line is recorded, current and inside the budget', () => {
  const proc = /^PROCESSING = (\d+)/m.exec(fs.readFileSync(new URL('../tools/voice/generate.py', import.meta.url), 'utf8'))[1];
  for (const id in LINES) {
    assert.ok(VOICE[id], `${id} has no recording: run tools/voice/generate.py`);
    const l = LINES[id], h = createHash('sha1').update(`${proc}|${l.who}|${l.say || l.text}`).digest('hex').slice(0, 6);
    assert.equal(VOICE[id][1], h, `${id} was edited after it was recorded`);
    assert.ok(VOICE[id][0] <= (l.max || 3) * 1000 + 60, `${id} runs ${VOICE[id][0]} ms, over its ${l.max} s slot`);
  }
  for (const n of [50, 40, 30, 20, 10, 5]) assert.ok(VOICE[`alt${n}`][0] < 600, `alt${n} is not snappy`);
  assert.ok(fs.statSync(new URL('../src/audio/voicebank.js', import.meta.url)).size <= 660 * 1024);
  assert.deepEqual(Object.keys(VOICE).filter((id) => !LINES[id]), [], 'and nothing is carried along that nobody says');
  assert.deepEqual([...new Set(Object.values(LINES).map((l) => SPEAKER[l.who]))].sort(), ['Houston', 'Pilot']);
});

test('a complete flight of every mission: no overlaps, nothing stale, ends with the radio call', () => {
  for (const m of MISSIONS) {
    const r = fly(m), said = r.log.map((l) => l.ids.join('+')); rules(r.log, m.id);
    assert.equal(r.caps.length, r.log.length, `${m.id}: one caption per transmission`);
    assert.ok(r.log[0].t < (m.start.preset === 'taem' ? 17 : 14), `${m.id}: ${r.log[0].t.toFixed(0)} s of nothing at the start`);
    if (r.sim.record.outcome === 'crash') continue;
    const talk = r.log.reduce((a, l) => a + l.end - l.t, 0) / r.t; assert.ok(talk < 0.45, `${m.id}: somebody talks ${(talk * 100).toFixed(0)}% of the time`);
    for (const id of ['touchdown', 'alt50', 'alt100', 'alt500']) assert.ok(said.some((x) => x.startsWith(id)), `${m.id}: never said ${id}: ${said.join(' ')}`);
    const i = said.indexOf('wheelsStop'); assert.ok(i > 0 && said[i + 1].includes('stop'), `${m.id}: ${said.slice(-4)}`);
    const stopT = r.events.find((e) => e.type === EV.WHEELS_STOP).t; assert.ok(r.log[i].t - stopT > 1.4, 'the silence comes first');
  }
});

test('a dive into the ground: calls are dropped rather than late, and after the crash nobody talks', () => {
  const m = MISSIONS.find((x) => x.id === 'drill-flare'), r = fly(m, { pilot: (sim, c) => { c.pitch = sim.state.alt < 500 ? 0.05 : 0; } });
  rules(r.log, 'dive'); assert.equal(r.sim.record.outcome, 'crash'); assert.ok(r.log.some((l) => l.ids[0] === 'warnPull'));
  const at = r.events.find((e) => e.type === EV.CRASH).t; for (const l of r.log) assert.ok(l.t <= at + 0.05 && l.end <= at + 0.1, `${l.ids} at ${l.t.toFixed(2)}, over at ${at.toFixed(2)}`);
});

test('warnings repeat while true, but do not nag', () => {
  const b = booth(), s = createState(); Object.assign(s, { alt: 300, radAlt: 300, eas: 140, vs: -40, caution: 'PULL UP' }); s.pos.y = 300; b.comms.startRun(MISSIONS[0]);
  for (let i = 0; i < 60 * 20; i++) b.step(s, 1 / 60);
  const n = b.log.filter((l) => l.ids[0] === 'warnPull').length; assert.ok(n >= 5 && n <= 8, `${n} in 20 s`);
  s.caution = 'LOW ENERGY'; for (let i = 0; i < 60 * 200; i++) b.step(s, 1 / 60);
  assert.ok(b.log.filter((l) => l.ids[0] === 'warnLow').length <= 2);
  s.caution = 'GEAR'; s.radAlt = s.pos.y = 88; for (let i = 0; i < 60; i++) b.step(s, 1 / 60);
  assert.ok(!b.log.some((l) => l.ids[0] === 'warnGear'), '290 ft is not late');
});

test('quick restarts: no greeting, and nothing is left over from the run before', () => {
  const b = booth(), s = createState(); s.pos.y = s.radAlt = s.alt = 1500; s.phase = PHASE.PREFLARE;
  for (let run = 0; run < 12; run++) { b.comms.startRun(MISSIONS[0]); b.comms.event({ type: EV.ALT_CALL, data: { ft: 5000 } }, s); assert.equal(b.comms.speaking, ''); b.comms.startRun(MISSIONS[0]); for (let i = 0; i < 200; i++) b.step(s, 1 / 60); }
  assert.deepEqual(b.log, []);
});

test('speed clips exist for every speed they are asked for', () => { for (let kt = 100; kt < 400; kt += 0.5) { const c = speedClip(kt * KT2MS); if (c) assert.ok(LINES[c], c); } });

test('the air: quieter and lower as speed drains, and each control is audible', () => {
  const s = createState(), v = { inside: true, dist: 0, pan: 0, doppler: 1, ground: false }, site = { grooved: 1, night: 0, windMs: 3, birds: 1 }, o = createBedLevels(); let last = 9, hz = 1e9;
  s.nz = 1; s.mach = 0.4; for (let kt = 300; kt >= 0; kt -= 10) { s.eas = kt * KT2MS; computeBed(s, v, site, -1, 0, false, o); assert.ok(o.low <= last && o.midHz <= hz); last = o.low; hz = o.midHz; }
  s.eas = 300 * KT2MS; computeBed(s, v, site, -1, 0, false, o); const a300 = o.low; s.eas = 195 * KT2MS; computeBed(s, v, site, -1, 0, false, o); assert.ok(o.low < a300 * 0.32);
  s.speedbrake = 1; computeBed(s, v, site, -1, 0, false, o); assert.ok(o.boards > 0.1); s.gearPos = 1; computeBed(s, v, site, -1, 0, false, o); assert.ok(o.gear > 0.05);
  computeBed(s, v, site, -1, 0, true, o); assert.equal(o.low + o.boards + o.gear + o.roll + o.buffet, 0, 'a frozen sim is silent');
  for (const k in s) if (typeof s[k] === 'number') s[k] = NaN; computeBed(s, v, site, -1, 0, false, o); // must not throw; Dial drops the NaNs
});

test('drawn samples are finite, full scale and start and end at zero', () => {
  for (const n of SAMPLE_NAMES) { const { channels } = renderSample(n, makeRng(1)); let p = 0; for (const x of channels) for (const v of x) { assert.ok(Number.isFinite(v), n); p = Math.max(p, Math.abs(v)); } assert.ok(p > 0.5 && p <= 1, `${n} peak ${p}`); if (!['pinkA', 'whiteA', 'rattle', 'grit', 'slabs', 'flap', 'chute', 'crickets', 'hiss'].includes(n)) for (const x of channels) assert.ok(Math.abs(x[0]) < 0.02 && Math.abs(x.at(-1)) < 0.02, `${n} clicks`); }
});

test('no WebAudio, no problem: everything is callable and captions still come', () => {
  const a = createAudio(), s = createState(), caps = []; a.onCaption((t, who) => { if (t) caps.push(`${who}: ${t}`); });
  assert.equal(a.unlock(), false); a.setVolumes({ master: 0.5, sfx: NaN }); a.setMuted(true); a.ui('ok'); a.ui('nonsense'); a.update(null, 'cockpit', 0.016); a.startRun(null); a.startRun(MISSIONS[0]); s.pos.y = s.radAlt = 1000 * FT2M;
  for (let i = 0; i < 200; i++) a.update(s, 'chase', 1 / 60, { paused: i > 180 }); a.onEvent({ type: 'nonsense' }, s); a.onEvent(null, null); a.onEvent({ type: EV.TOUCHDOWN, data: { sink: 0.5, eas: 100 } }, s); a.update(s, 'chase', 0.1); a.endRun(null); a.endRun({ outcome: 'landed', stop: {} }); a.screen('menu'); a.screen('replay'); a.screen(null); a.say('nope'); a.dispose(); a.update(s, 'cockpit', 0.016);
  assert.equal(caps[0], `Pilot: ${LINES.touchdown.text}`, caps.join());
});

test('after the wheels stop: the pilot, then Houston, and then nobody', () => {
  let skips = 0; for (let seed = 1; seed <= 24; seed++) {
    const p = new HumanPilot(['novice', 'average', 'expert'][seed % 3], seed * 7919 + 13), r = fly(MISSIONS.find((m) => m.id === ['drill-flare', 'sts-26', 'sts-8'][seed % 3]), { seed, pilot: (sim, c) => p.step(1 / 120, sim.state, c) }); if (r.sim.record.outcome === 'crash') continue;
    const stop = r.log.findIndex((l) => l.ids[0] === 'wheelsStop'), after = r.log.slice(stop); assert.ok(stop > 0); assert.deepEqual(after.map((l) => l.who), ['PLT', 'CAPCOM'], `${after.map((l) => l.ids)}`);
    if (r.sim.record.bounces) skips++; if (r.sim.record.skipHigh * M2FT < 3) assert.ok(!r.log.some((l) => l.ids.includes('bounce')), 'a skip nobody can see');
  }
  assert.ok(skips > 3, `${skips} skips`);
});

/** Wings level, nose on the diamond, and no idea that there is a turn. */
const straightOn = (sim, c) => { const s = sim.state; c.pitch = Math.max(-0.5, Math.min(0.5, (s.guid.gammaCmd - s.gamma) * 4 - s.q * 3)); c.roll = Math.max(-1, Math.min(1, -s.roll * 2 - s.p)); };
const SAYS_WHERE = /^(hac|final|go|(on|low|high|slightLow|slightHigh)(180|90))$/;
test('who never rolls in is told where the diamond is, not that all is well', () => {
  for (const [id, side] of [['drill-hac', 'L'], ['drill-hac', 'R'], ['sts-1', 'L'], ['sts-3', 'R']]) {
    const m = MISSIONS.find((x) => x.id === id), r = fly({ ...m, start: { ...m.start, hacSide: side } }, { pilot: straightOn }), said = r.log.flatMap((l) => l.ids); rules(r.log, id);
    assert.ok(!said.some((x) => SAYS_WHERE.test(x)), `${id}: ${said.join(' ')}`);
    const dia = r.log.filter((l) => /^dia/.test(l.ids[0])); assert.ok(dia.length >= 3, `${id}: ${dia.length} times`); assert.ok(dia[0].t < 16, `${id}: first at ${dia[0].t.toFixed(0)} s`);
    dia.forEach((l, i) => { assert.equal(l.ids[0], l.right > 0 ? 'diaRight' : 'diaLeft'); assert.ok(!i || l.t - dia[i - 1].t >= 10, 'nagging'); }); assert.equal(dia[0].ids[0], side === 'L' ? 'diaLeft' : 'diaRight', 'where the turn goes');
  }
});
test('who flies the turn hears it called as before', () => {
  for (const id of ['drill-hac', 'sts-1', 'sts-3']) for (const seed of [1, 2, 3]) {
    const p = new HumanPilot('average', seed * 7919 + 13), r = fly(MISSIONS.find((x) => x.id === id), { seed, pilot: (sim, c) => p.step(1 / 120, sim.state, c) }), at = r.log.filter((l) => l.ids.some((x) => SAYS_WHERE.test(x) || /^dia/.test(x))), said = at.flatMap((l) => l.ids).join(' ');
    assert.match(said, id === 'drill-hac' ? /^(hac )?\S*90 final (call\w+ )?go\b/ : /^hac .*\S*180 .*\S*90 .*final .*\bgo\b/, `${id} ${seed}: ${said}`); assert.ok(!said.includes('dia'), `${id} ${seed}: ${said}`);
    for (const l of at) assert.ok(Math.abs(l.xtrack) < 800 && Math.abs(l.right) < 40 * RAD);
  }
});

test('"Hold it there" is for a skip one can see, not for a balloon', () => {
  const heard = (climb, up = 0.13) => { const b = booth(), s = createState(), m = MISSIONS[0]; s.phase = PHASE.ROLLOUT; s.gs = s.eas = 100; s.wowMain = true; b.comms.startRun(m); for (let i = 0; i < 300; i++) b.step(s, 1 / 60);
    b.comms.event({ type: EV.TOUCHDOWN, data: { sink: 1, eas: 100, downrange: 500, bounce: 0 } }, s); for (let i = 0; i < 60; i++) b.step(s, 1 / 60);
    s.wowMain = false; s.pos.y = s.radAlt = up; s.vs = climb(0); b.comms.event({ type: EV.BOUNCE }, s); for (let i = 0; i < 180 && s.radAlt > 0; i++) { s.vs = climb(i / 60); s.pos.y = s.radAlt += s.vs / 60; b.step(s, 1 / 60); } return { l: b.log.find((x) => x.ids[0] === 'bounce'), caps: b.caps }; };
  assert.ok(!heard(() => 0.7).l.cut); assert.equal(heard((t) => 1.1 - 2 * t).l, undefined, 'a foot of daylight'); assert.equal(heard(() => 3).l, undefined); assert.equal(heard((t) => Math.max(1, 4 - t)).l, undefined, 'and not late either');
  assert.equal(heard((t) => 0.5 + 2.5 * t).l, undefined, 'slow yet, but being pulled up');
  const cut = heard((t) => (t < 0.6 ? 0.4 : 0.4 + 4 * (t - 0.6)), 0.9).l; assert.ok(cut.cut && cut.end - cut.t < 0.9, 'the climb begins while it is being said');
});
test('a balloon that is flown: nobody says "hold it there" while it climbs', () => {
  let n = 0; for (const hold of [0.8, 1.2, 1.6, 2, 2.6]) {
    let down = -1; const r = fly(MISSIONS.find((x) => x.id === 'drill-flare'), { pilot: (sim, c) => { const s = sim.state; if (s.wowMain && down < 0) down = s.t; c.autopilot = down < 0; c.pitch = down >= 0 && s.t - down < hold ? 1 : 0; } });
    for (const l of r.log) if (l.ids[0] === 'bounce') assert.ok(l.vs < 1.5, `climbing at ${l.vs}`); if (r.sim.record.skipHigh > 3) n++;
  }
  assert.ok(n, 'nobody ballooned');
});

test('"Well flown" is for a landing on the runway in one piece', () => {
  const last = MISSIONS.find((m) => m.id === 'sts-135'), heard = ({ x = 0, z = -3000, sink = 0.8, down = 800, tyres = 0, off = false, scrape = 0 } = {}) => {
    const all = new Set(); for (let seed = 1; seed < 9; seed++) { const b = booth(seed), s = createState(); s.phase = PHASE.ROLLOUT; s.wowMain = true; b.comms.startRun(last); s.pos.z = -down; s.gs = 90; b.comms.event({ type: EV.TOUCHDOWN, data: { sink, eas: 100, downrange: down, bounce: 0 } }, s); s.scrape = scrape; for (let i = 0; i < 60; i++) b.step(s, 1 / 60);
      s.scrape = 0; for (let i = 0; i < tyres; i++) b.comms.event({ type: EV.TIRE_BLOWN }, s); if (off) b.comms.event({ type: EV.OFF_RUNWAY, data: { surface: 'grass' } }, s); s.pos.x = x; s.pos.z = z; s.gs = 0; b.step(s, 1 / 60); s.phase = PHASE.STOPPED; b.comms.event({ type: EV.WHEELS_STOP }, s); for (let i = 0; i < 1200; i++) b.step(s, 1 / 60); for (const l of b.log) for (const i of l.ids) all.add(i); }
    return all; };
  assert.ok(heard().has('stopLast')); for (const [o, reply] of [[{ x: 90, off: true, tyres: 3 }, 'stopAway'], [{ x: 90, off: true }, 'stopAway'], [{ tyres: 1 }, 'stopHome'], [{ sink: 3.4 }, 'stopHome'], [{ scrape: 0.4 }, 'stopHome'], [{ off: true }, 'stopHome'], [{ z: -4700 }, 'stopHome'], [{ z: -5200, off: true }, 'stopAway']]) {
    const h = heard(o), t = JSON.stringify(o); assert.ok(h.has(reply), `${t}: ${[...h]}`); assert.ok(!h.has('stopLast') && !h.has('stopNice'), t);
  }
});

test('PULL UP does not wait for the gear', () => {
  for (const wait of [0, 0.1, 0.5, 1]) {
    const b = booth(), s = createState(); s.phase = PHASE.IGS; s.eas = 110; s.vs = -9; s.pos.y = s.radAlt = 70; b.comms.startRun({ id: 'x', site: 'ksc', runway: '15', start: { preset: 'flare' } }); for (let i = 0; i < 300; i++) b.step(s, 1 / 60);
    const say = (code) => { s.caution = code; b.comms.event({ type: EV.CAUTION, data: { code } }, s); }; say('GEAR'); for (let i = 0; i <= wait * 60; i++) b.step(s, 1 / 60); assert.equal(b.log.at(-1).ids[0], 'warnGear');
    const t = b.t; say('PULL UP'); for (let i = 0; i < 30; i++) b.step(s, 1 / 60); const pull = b.log.at(-1); assert.equal(pull.ids[0], 'warnPull'); assert.ok(pull.t - t < 0.04, `${pull.t - t} s late`);
    say('GEAR'); for (let i = 0; i < 40; i++) b.step(s, 1 / 60); assert.ok(!pull.cut, 'and is not talked over'); for (let i = 0; i < 240; i++) b.step(s, 1 / 60); assert.equal(b.log.at(-1).ids[0], 'warnGear', 'the wheels are still up');
  }
  const ctx = deafContext(), a = createAudio({ context: ctx, random: () => 0.5 }), s = createState(); a.startRun(MISSIONS[0]); s.radAlt = s.pos.y = 60; a.update(s, 'cockpit', 0.016);
  const beep = (code) => { for (let i = 0; i < 12; i++) { ctx.currentTime += 0.1; a.update(s, 'cockpit', 0.1); } const m = a.stats().made; a.onEvent({ type: EV.CAUTION, data: { code } }, s); return a.stats().made - m; };
  assert.equal(beep('GEAR'), 1); assert.equal(beep('PULL UP'), 1, 'the alert for the ground is not used up by the wheels'); assert.equal(beep('GEAR'), 0); assert.equal(beep('PULL UP'), 0); a.dispose();
});

test('from the third attempt on, the rollout is read out in fewer numbers', () => {
  const b = booth(), s = createState(), m = MISSIONS[0]; s.wowMain = s.wowNose = true; s.phase = PHASE.ROLLOUT;
  const calls = () => { const n = b.log.length; b.comms.startRun(m); for (let i = 0; i < 40; i++) b.step(s, 0.1); for (const kt of [100, 80, 60, 40, 20]) { s.gs = kt * KT2MS; b.comms.event({ type: EV.SPEED_CALL, data: { kt } }, s); for (let i = 0; i < 30; i++) b.step(s, 0.1); } return b.log.slice(n).map((l) => l.ids[0]).filter((x) => x.startsWith('kt')).join(' '); };
  assert.equal(calls(), 'kt100 kt80 kt60 kt40 kt20'); assert.equal(calls(), 'kt100 kt80 kt60 kt40 kt20'); assert.equal(calls(), 'kt100 kt60 kt40'); assert.equal(calls(), 'kt100 kt60 kt40');
});

/** The descent from Mach 2.7 to the last turn, as often as asked, with `rate` seconds of flight to one of ours while supersonic. */
function descend(mission, { rate = 1, runs = 1, bank = null } = {}) {
  const b = booth(4), out = [];
  for (let run = 0; run < runs; run++) {
    const sim = new Sim(mission, { seed: 5 }), c = createControls(), n0 = b.log.length, t0 = b.t; c.autopilot = !bank; b.comms.startRun(mission); let sonic = 0, back = false;
    while (!sim.over && b.t - t0 < 420 && sim.state.phase !== PHASE.OGS) {
      const fast = sim.state.mach > 1.05; if (!fast && !back) { back = true; if (rate > 1) assert.ok(b.comms.say('yours')); }
      for (let i = 0; i < 2 * (fast ? rate : 1); i++) { if (bank) c.roll = bank(sim.state); sim.step(c); } sim.drainEvents((e) => b.comms.event(e, sim.state)); b.step(sim.state, 1 / 60); if (sim.state.mach > 1) sonic = b.t;
    }
    const log = b.log.slice(n0); rules(log, `${mission.id} run ${run}`); out.push({ log, sonic, t0, end: b.t });
  }
  return out;
}
test('"Rolling out on final" is said during the roll-out', () => {
  const cones = MISSIONS.filter((m) => ['hac', 'taem'].includes(m.start.preset)); assert.ok(cones.length >= 4);
  for (const m of [...cones, { ...cones[0], start: { ...cones[0].start, hacSide: 'R', hacTurnDeg: 260 } }, { ...cones[0], start: { ...cones[0].start, hacSide: 'L', hacTurnDeg: 60 } }]) for (const who of ['auto', 'average']) {
    let from = 0, most = 0; const p = new HumanPilot('average', 7932), watch = (sim, c) => { const s = sim.state, g = s.guid, bank = Math.abs(g.bankCmd); if (g.hac.active && g.hac.turnRemaining < 40 * RAD && g.hac.turnRemaining > 15 * RAD) most = Math.max(most, bank); else if (!from && most && g.hac.turnRemaining < 15 * RAD && bank < 0.9 * most) from = s.t; if (who === 'auto') c.autopilot = true; else p.step(1 / 120, s, c); };
    const r = fly(m, { pilot: watch, after: 0.1 }), said = r.log.filter((l) => l.ids[0] === 'final'), t = `${m.id} ${who}`; assert.equal(said.length, 1, t); assert.ok(from && Math.abs(said[0].t - from) < 3, `${t}: said at ${said[0].t.toFixed(1)}, rolls out from ${from.toFixed(1)}`);
    const go = r.log.find((l) => l.ids.includes('go')); assert.ok(go && go.t > said[0].t && go.t < said[0].t + 6, `${t}: and Houston answers`);
  }
});
test('the Florida coast is called where it is, whichever way it is crossed', () => {
  const last = MISSIONS.find((m) => m.id === 'sts-135'), ways = new Set();
  for (const [runway, hacSide] of [['15', 'L'], ['15', 'R'], ['33', 'L'], ['33', 'R']]) for (const who of ['auto', 'average']) {
    const m = { ...last, runway, start: { ...last.start, hacSide } }, rwy = SITES.ksc.runways[runway], o = {}, p = new HumanPilot('average', 7932), at = []; let side = 0, first = null;
    const r = fly(m, { after: 0.1, pilot: (sim, c) => { const s = sim.state; worldToGeo(SITES.ksc, rwy, s.pos.x, s.pos.z, o); const d = o.e - coastEast(o.n), k = Math.sign(d); if (side && k && k !== side && !first) { first = { t: s.t, k }; } if (k) side = k; at.push([s.t, d]); if (who === 'auto') c.autopilot = true; else p.step(1 / 120, s, c); } });
    const said = r.log.filter((l) => l.ids.includes('coast')), t = `runway ${runway} ${hacSide} ${who}`; rules(r.log, t); if (!first) { assert.equal(said.length, 0, t); continue; }
    ways.add(first.k); assert.equal(said.length, 1, t); assert.ok(said[0].t >= first.t - 0.1 && Math.abs(at.find((x) => x[0] >= said[0].t - 0.05)[1]) < 2600, `${t}: crossed at ${first.t.toFixed(0)}, called at ${said[0].t.toFixed(0)}`);
  }
  assert.equal(ways.size, 2, 'both ways flown'); for (const id of ['drill-hac', 'sts-3']) assert.ok(!fly(MISSIONS.find((m) => m.id === id), { after: 0.1 }).log.some((l) => l.ids.includes('coast')), id);
});

test('nobody goes silent on the way down from the edge of space', () => {
  const last = MISSIONS.find((m) => m.id === 'sts-135'), west = { ...last, id: 'free', site: 'edw', runway: '22', orbiter: 'Discovery' };
  for (const [m, bank] of [[last], [west], [last, (s) => (s.roll < 0.12 ? 0.3 : 0)]]) descend(m, { runs: m === last && !bank ? 5 : 2, bank }).forEach((r, run) => {
    let t = r.t0; for (const l of r.log) { if (t < r.sonic) assert.ok(l.t - t <= 35, `${m.id} run ${run}: ${(l.t - t).toFixed(0)} s of nothing before ${l.ids}`); t = l.end; }
    if (!bank) assert.ok(r.end - t < 35); const talk = r.log.reduce((a, l) => a + l.end - l.t, 0) / (r.end - r.t0); assert.ok(talk < 0.2, `talks ${(talk * 100).toFixed(0)}% of the time`);
    const said = r.log.flatMap((l) => l.ids); if (!bank) assert.equal(said.includes('coast'), m === last, 'the coast'); if (m !== last) assert.ok(!said.includes('lastView')); else if (!run) assert.equal(said.filter((x) => x === 'lastView').length, 1);
  });
});

test('skipping ahead at four times the speed: old news is dropped, and the pilot says that you have control', () => {
  const [r] = descend(MISSIONS.find((m) => m.id === 'sts-135'), { rate: 4 }), said = r.log.map((l) => l.ids[0]); assert.ok(r.log.filter((l) => l.late > 1).length <= 1, r.log.map((l) => `${l.ids} ${l.late.toFixed(1)}`).join(', '));
  for (const l of r.log) if (l.ids[0] === 'mach2') assert.ok(l.mach > 1.8 && l.mach < 2.05); assert.equal(said.filter((x) => x === 'yours').length, 1);
  assert.ok(r.log.find((l) => l.ids[0] === 'yours').late < 1);
});

test('the Florida shore is where the map has it', () => {
  const o = {}; worldToGeo(SITES.ksc, SITES.ksc.runways['15'], 0, 0, o); assert.ok(coastEast(o.n) > o.e + 5000 && coastEast(o.n) < o.e + 14000); assert.ok(Number.isNaN(coastEast(9e6)));
});

/** As much of an AudioContext as the mixer touches. Counts the sounds that start. */
function deafContext() {
  const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} }), node = () => new Proxy({ connect() {}, disconnect() {}, start() { ctx.started++; }, stop() {} }, { get: (o, k) => (k in o ? o[k] : k === 'then' ? undefined : (o[k] = param())) });
  const buffer = (ch, n, sampleRate) => { const x = new Float32Array(8); return { getChannelData: () => x, copyToChannel() {}, duration: n / sampleRate, sampleRate, length: n, numberOfChannels: ch }; };
  const ctx = { started: 0, currentTime: 0, sampleRate: 48000, state: 'running', destination: {}, resume: async () => {}, close: async () => {}, suspend: async () => {}, createBuffer: buffer, decodeAudioData: (b, ok) => ok(buffer(1, 1000, 16000)) };
  for (const k of ['Gain', 'DynamicsCompressor', 'WaveShaper', 'BiquadFilter', 'BufferSource', 'StereoPanner', 'Oscillator', 'Delay', 'Convolver', 'ConstantSource', 'ChannelMerger', 'ChannelSplitter']) ctx[`create${k}`] = node;
  return ctx;
}
test('skipping along the runway sounds like one landing', () => {
  const ctx = deafContext(), a = createAudio({ context: ctx, random: () => 0.5 }), s = createState(); a.startRun(MISSIONS[0]); s.gs = 95; s.eas = 95; s.wowMain = true; s.phase = PHASE.ROLLOUT; a.update(s, 'cockpit', 0.016);
  const touch = (sink, bounce) => { for (let i = 0; i < 6; i++) { ctx.currentTime += 0.1; s.t += 0.1; a.update(s, 'cockpit', 0.1); } const m = a.stats().made; a.onEvent({ type: EV.TOUCHDOWN, data: { sink, eas: 95, downrange: 500, lateral: 0, bounce } }, s); return a.stats().made - m; };
  assert.equal(touch(0.6, 0), 2, 'thud and chirp'); for (let i = 1; i < 8; i++) assert.equal(touch(0.2, i), 0, 'a brush is not a landing'); assert.equal(touch(0.9, 8), 2, 'a real second arrival is heard'); assert.ok(touch(2.5, 9) >= 2); a.dispose();
});

test('the pages of the interface: a flight ends on its own page, others change nothing, and the menu ends everything', () => {
  const a = createAudio(), scene = () => a.stats().scene; assert.equal(scene(), 'menu');
  a.startRun(MISSIONS[0]); assert.equal(scene(), 'flight'); a.screen('pause'); a.screen('settings'); assert.equal(scene(), 'flight'); a.endRun({ outcome: 'landed', stop: {} }); assert.equal(scene(), 'landing');
  a.screen('replay'); assert.equal(scene(), 'replay'); a.screen('landing'); assert.equal(scene(), 'landing'); a.startRun(MISSIONS[0]); a.endRun({ outcome: 'crash' }); assert.equal(scene(), 'crash'); a.screen('menu'); assert.equal(scene(), 'menu'); a.dispose();
});

test('say(): one line on request, in a run only', () => {
  const a = createAudio(), s = createState(), caps = []; a.onCaption((t) => { if (t) caps.push(t); }); s.pos.y = s.radAlt = s.alt = 9000; s.phase = PHASE.TAEM; s.mach = 1.5;
  assert.equal(a.say('yours'), false, 'in the menu'); a.startRun(MISSIONS[0]); for (let i = 0; i < 300; i++) a.update(s, 'cockpit', 1 / 60);
  assert.equal(a.say('nonsense'), false); assert.equal(a.say(), false); assert.equal(a.say('yours'), true); for (let i = 0; i < 30; i++) a.update(s, 'cockpit', 1 / 60); assert.equal(caps.at(-1), LINES.yours.text);
  const n = caps.length; a.setMuted(true); assert.equal(a.say('yours'), false); a.setMuted(false); a.endRun({ outcome: 'landed', stop: {} }); assert.equal(a.say('yours'), false); a.screen('menu'); assert.equal(a.say('yours'), false); assert.ok(!caps.slice(n).includes(LINES.yours.text)); a.dispose();
});

test('a host that hides our frame gets silence, a slow computer does not', async () => {
  const had = globalThis.AudioContext, ctx = deafContext(), wait = (ms) => new Promise((r) => setTimeout(r, ms)); let master = null;
  ctx.resume = async () => { ctx.state = 'running'; }; ctx.suspend = async () => { ctx.state = 'suspended'; };
  const gain = ctx.createGain; ctx.createGain = () => { const n = gain(); if (!master) { master = n; n.gain = { value: 0, setTargetAtTime(v) { this.value = v; } }; } return n; };   // the first one made is the master
  globalThis.AudioContext = function () { return ctx; }; const a = createAudio(), s = createState(); s.eas = 150;
  try {
    assert.ok(a.unlock()); await wait(700); assert.ok(master.gain.value > 0, 'nothing has been drawn yet: still loading'); a.startRun(MISSIONS[0]);
    for (let i = 0; i < 6; i++) { const t = performance.now(); a.update(s, 'cockpit', 0.1); await wait(200); if (performance.now() - t < MIX.dryMs) assert.ok(master.gain.value > 0 && ctx.state === 'running', '5 frames a second'); }   // on a busy machine the wait itself may be a drought
    a.update(s, 'cockpit', 0.1); for (const until = Date.now() + 900; Date.now() < until;); await wait(5); assert.ok(master.gain.value > 0, 'one long frame'); a.update(s, 'cockpit', 0.1);
    await wait(1100); assert.equal(master.gain.value, 0); assert.equal(ctx.state, 'suspended'); a.update(s, 'cockpit', 1 / 60); assert.ok(master.gain.value > 0); assert.equal(ctx.state, 'running');
    a.setMuted(true); a.update(s, 'cockpit', 1 / 60); assert.equal(master.gain.value, 0); await wait(1100); a.update(s, 'cockpit', 1 / 60); assert.equal(master.gain.value, 0, 'still muted when the frame comes back');
  } finally { a.dispose(); globalThis.AudioContext = had; }
});

// --- a telephone ---------------------------------------------------------------------------------------------------------------------------------
test('a small loudspeaker: what is too low for it gets a higher voice, the rest of the world does not', () => {
  const s = createState(), v = { inside: true, dist: 0, pan: 0, doppler: 1, ground: false }, site = { grooved: 0.3, night: 0, windMs: 2, birds: 0.5 }, o = createBedLevels(), x = {};
  const at = (set, on = true) => { Object.assign(s, { eas: 150, speedbrake: 0, gearPos: 0, buffet: 0, wowMain: false }, set); return { ...computeSmall(computeBed(s, v, site, -1, 0, false, o), on, x) }; };
  const clean = at({}); assert.equal(clean.shake + clean.howl + clean.wheels + clean.joints, 0, 'wind alone needs no help');
  assert.ok(at({ speedbrake: 0.8 }).shake > 0.05); assert.ok(at({ buffet: 0.7 }).shake > 0.05); assert.ok(at({ gearPos: 1 }).howl > 0.05);
  const roll = at({ wowMain: true, wowNose: true, wheelSpeed: 90, eas: 90, strutL: 0.5, strutR: 0.5 }); assert.ok(roll.wheels > 0.05 && roll.joints > 0.05);
  for (const k of ['shakeHz', 'howlHz', 'wheelsHz']) assert.ok(roll[k] > 300 && at({ gearPos: 1, speedbrake: 1 })[k] > 300, k);
  const off = at({ speedbrake: 1, gearPos: 1, buffet: 1 }, false); assert.equal(off.shake + off.howl + off.wheels + off.joints, 0);
  // One thump on a desk is one source; on a phone it brings a small copy along. Switching back takes everything back.
  const ctx = deafContext(), a = createAudio({ context: ctx, random: () => 0.5 }); a.startRun(MISSIONS[0]); a.update(s, 'cockpit', 0.1); const plain = a.stats().nodes;
  const lock = () => { const m = a.stats().made; a.onEvent({ type: EV.GEAR_LOCKED, data: {} }, s); return a.stats().made - m; };
  assert.equal(lock(), 1); a.setSmall(true); assert.equal(lock(), 2); assert.ok(a.stats().nodes > plain && a.stats().nodes < plain + 25); a.setSmall(false); assert.equal(lock(), 1); a.dispose();
});

test('decoded voices stay within a budget, the longest unused go first, and a failure is not for ever', async () => {
  let decoded = 0, broken = 0; const ctx = deafContext(), buffer = ctx.createBuffer;
  ctx.decodeAudioData = (b, ok, bad) => { decoded++; if (broken > 0) { broken--; bad(new Error('no memory')); } else setTimeout(() => ok(buffer(1, 1000, 48000)), 0); };
  const sp = createSpeech(ctx, {}, () => null, { nodes: 0, live: 0, made: 0, peak: 0 }), ids = Object.keys(VOICE).slice(0, 6);
  for (const id of ids) await sp.prepare(id); assert.equal(sp.bytes, 24000, 'a desk keeps everything'); assert.equal(decoded, 6);
  sp.keep(12000); assert.equal(sp.bytes, 12000); assert.deepEqual(ids.map(sp.ready), [false, false, false, true, true, true]);
  await sp.prepare(ids[3]); assert.equal(decoded, 6, 'still there'); await sp.prepare(ids[0]); assert.deepEqual(ids.map(sp.ready), [true, false, false, true, false, true], 'the one just used outlives the older one');
  broken = 1; await sp.prepare(ids[1]); assert.ok(!sp.ready(ids[1])); await sp.prepare(ids[1]); assert.ok(sp.ready(ids[1]), 'the second try works');
  broken = 9; for (let i = 0; i < 9; i++) await sp.prepare(ids[2]); assert.equal(broken, 6, 'three times, then it is left alone');
});

/** A browser on a phone, as far as the ears are concerned. contexts: every one that was made, in order. */
async function pocket(fn) {
  const had = { AC: globalThis.AudioContext, win: globalThis.window, mix: { ...MIX } }, on = {}, contexts = [], wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (ok, each = () => wait(20)) => { for (let i = 0; i < 300; i++) { if (ok()) return; await each(); } assert.fail(`never: ${ok}`); };   // a busy machine may take its time
  const page = { addEventListener: (t, f) => { (on[t] ||= new Set()).add(f); }, removeEventListener: (t, f) => { on[t]?.delete(f); } }, say = (t) => { for (const f of [...(on[t] || [])]) f({}); };
  globalThis.window = page; Object.assign(MIX, { askMs: 100, stuckMs: 200, anewMs: 300 });
  globalThis.AudioContext = function (o) {
    const c = deafContext(); c.asked = 0; c.o = o; c.state = 'suspended'; c.willing = true; c.ticking = true; contexts.push(c); let t = 0, last = performance.now();
    Object.defineProperty(c, 'currentTime', { get() { const n = performance.now(); if (c.state === 'running' && c.ticking) t += (n - last) / 1000; last = n; return t; } });
    c.resume = async () => { c.asked++; if (!c.willing) throw new Error('interrupted'); c.state = 'running'; }; c.suspend = async () => { c.state = 'suspended'; }; c.close = async () => { c.state = 'closed'; }; return c;
  };
  const a = createAudio(); try { await fn({ a, on, say, contexts, wait, until }); } finally { a.dispose(); globalThis.AudioContext = had.AC; if (had.win === undefined) delete globalThis.window; else globalThis.window = had.win; Object.assign(MIX, had.mix); }
  assert.equal(Object.values(on).reduce((n, s) => n + s.size, 0), 0, 'dispose lets go of the page');
}

test('a phone: the end of a touch starts the sound, and a call does not end it', () => pocket(async ({ a, say, contexts, wait, until }) => {
  a.setSmall(true); assert.equal(contexts.length, 0, 'nothing before a touch'); await wait(150); assert.equal(contexts.length, 0);
  say('touchend'); await wait(200); const c = contexts[0]; assert.equal(contexts.length, 1); assert.equal(c.o.latencyHint, 'balanced'); assert.equal(a.stats().state, 'running');
  say('click'); say('touchend'); assert.equal(contexts.length, 1); assert.equal(c.asked, 1, 'a running one is left alone');
  const t = performance.now(); c.state = 'interrupted'; c.willing = false; await until(() => c.asked >= 4); assert.ok(c.asked - 1 <= (performance.now() - t) / MIX.askMs + 1, `asked back now and then, not all the time: ${c.asked}`);
  c.willing = true; await until(() => c.state === 'running'); assert.equal(contexts.length, 1, 'back without a touch once the phone allows it');
}));

test('a phone: a context that is beyond help is replaced in the next touch, and nothing is drawn or decoded again', () => pocket(async ({ a, say, contexts, wait, until }) => {
  const s = createState(), frame = async () => { a.update(s, 'cockpit', 0.05); await wait(50); }, fly = async (n) => { while (n-- > 0) await frame(); }, touch = async () => { say('touchend'); await frame(); };
  a.setSmall(true); say('touchend'); await wait(200); a.startRun(MISSIONS[0]); await fly(1); a.ui('ok');
  contexts[0].ticking = false; await fly(10); assert.equal(contexts.length, 1, 'only a touch may do it');   // says it is running, and its clock stands still
  await until(() => contexts.length === 2, touch); assert.equal(contexts[0].state, 'closed'); await fly(3); assert.equal(a.stats().state, 'running');
  let drawn = 0; const make = contexts[1].createBuffer; contexts[1].createBuffer = (...x) => { drawn++; return make(...x); }; const m = a.stats().made; a.ui('ok'); assert.ok(a.stats().made > m, 'the cards click again at once'); assert.equal(drawn, 0);
  const asked = contexts[1].asked; contexts[1].state = 'interrupted'; contexts[1].willing = false; await fly(3); say('touchend'); assert.equal(contexts.length, 2, 'first it is asked'); assert.ok(contexts[1].asked > asked);
  await until(() => contexts.length === 3, touch); await fly(2); assert.equal(a.stats().state, 'running');
}));

test('a desk: never a second context, whatever its clock does', () => pocket(async ({ a, say, contexts, wait }) => {
  say('click'); await wait(150); assert.equal(contexts[0].o.latencyHint, 'interactive'); contexts[0].ticking = false; await wait(500); say('click'); assert.equal(contexts.length, 1); assert.equal(contexts[0].asked, 1);
}));

// --- The long way in -------------------------------------------------------------------------------------------------------------------
const FAR = MISSIONS.filter((m) => m.group !== 'training').map((m) => flownFrom(m, 'long')), NEWS = ['alt50000', 'alt40000', 'mach15', 'seeLakes', 'seeDark', 'seeStars', 'sLeft', 'sRight', 'sBack', 'turnSoon', 'booms', 'shortWay'];
/** From sixty miles out to the runway with a person at the stick. */
const farFlight = (m, seed = 5, who = 'expert') => { const p = new HumanPilot(who, seed); return fly(m, { seed, after: 0.1, pilot: (sim, c) => p.step(1 / 120, sim.state, c) }); };
test('sixty miles out, on every mission: every quarter of a minute or so there is something to hear, and it is so', () => {
  const heard = new Set();
  for (const [m, seed] of [...FAR.map((m) => [m, 5]), ...[1, 2, 3].map((k) => [FAR.find((m) => m.id === 'sts-90'), k])]) {   // the last one in bumps that carry the shuttle back above a number
    const r = farFlight(m, seed), said = r.log.flatMap((l) => l.ids), on = (id) => r.log.find((l) => l.ids.includes(id)), turn = on('hac')?.t ?? Infinity; rules(r.log, m.id); for (const x of said) heard.add(x); let t = 0, talk = 0;
    for (const l of r.log) { if (l.t > turn) break; assert.ok(l.t - t < 24, `${m.id}: ${(l.t - t).toFixed(0)} s of nothing before ${l.ids}`); t = l.end; talk += l.end - l.t; } assert.ok(talk / turn < 0.2, `${m.id}: talks ${(talk / turn * 100).toFixed(0)}% of the time`);
    for (const x of [...NEWS, 'mach2', 'mach1']) assert.ok(said.filter((y) => y === x).length <= 1, `${m.id}: ${x} twice`); assert.ok(on('alt50000') && on('mach15') && on('booms'), m.id); assert.ok(Math.abs(on('mach15').mach - 1.48) < 0.03);
    const wait = on('booms').t - on('mach1').t; assert.ok(wait > 20 && wait < 50, `${m.id}: the booms are heard ${wait.toFixed(0)} s after Mach 1`); if (on('turnSoon')) { const left = turn - on('turnSoon').t; assert.ok(left > 17 && left < 42, `${m.id}: half a minute was ${left.toFixed(0)} s`); }
    const dark = m.timeOfDay < 4 || m.timeOfDay > 20, lakes = on('seeLakes'), sky = on('seeDark'); assert.equal(!!on('seeStars'), dark, `${m.id}: the stars`); if (lakes) assert.ok(m.site === 'edw' && !dark && m.visibilityM >= 30000 && !(m.clouds?.cover > 0.3), `${m.id}: lakes`);
    if (sky) assert.ok(sky.ft > 69000 && m.timeOfDay > 8 && m.timeOfDay < 16.5, `${m.id}: a dark sky at ${sky.ft.toFixed(0)} ft, ${m.timeOfDay} h`);
  }
  for (const x of ['seeLakes', 'seeDark', 'seeStars', 'turnSoon', 'sLeft']) assert.ok(heard.has(x), `nobody ever hears ${x}`);
});
test('the swing to lose height: which way, once, and back when it is enough and the shuttle points elsewhere', () => {
  for (const id of ['sts-49', 'special-boards']) for (const does of [true, false]) {
    const m = FAR.find((x) => x.id === id); let side = 0, over = 0; const r = fly(m, { after: 0.1, pilot: (sim, c) => { obey(c, sim.state); const g = sim.state.guid.sTurn; if (g) { side = g; over = sim.state.t; } if (does && g && sim.state.mach > 1) c.roll = Math.max(-1, Math.min(1, (g * 0.55 - sim.state.roll) * 2)); } });
    const said = r.log.filter((l) => /^s(Left|Right|Back)$/.test(l.ids[0])), t = `${id} ${does}: ${said.map((l) => `${l.t.toFixed(0)} ${l.ids}`)}`; rules(r.log, t); assert.equal(said[0]?.ids[0], side < 0 ? 'sLeft' : 'sRight', t); assert.ok(said.length <= 2, t);
    if (does && id === 'sts-49') assert.ok(said.length === 2 && said[1].ids[0] === 'sBack' && Math.abs(said[1].t - over) < 6, `${t}, out at ${over.toFixed(0)}`);
  }
});
test('what is new is for sixty miles out only, and an old hand hears less of it', () => {
  for (const m of [...MISSIONS.filter((x) => x.start.preset !== 'taem'), ...FAR.slice(0, 3).map((x) => flownFrom(MISSIONS.find((y) => y.id === x.id), 'turn'))]) { const r = fly(m, { after: 0.1 }); assert.deepEqual(r.log.flatMap((l) => l.ids).filter((x) => NEWS.includes(x)), [], m.id); }
  const b = booth(9), m = FAR[0], count = []; for (let k = 0; k < 4; k++) { const sim = new Sim(m, { seed: 5 }), c = createControls(), n = b.log.length; c.autopilot = true; b.comms.startRun(m); while (sim.state.phase === PHASE.TAEM || sim.state.t < 5) { sim.step(c); sim.step(c); sim.drainEvents((e) => b.comms.event(e, sim.state)); b.step(sim.state, 1 / 60); } count.push(b.log.length - n); }
  assert.ok(count[3] < count[0] && count[3] >= 5, count.join(' '));
});
const far = (id) => FAR.find((m) => m.id === id), idsOf = (r) => r.log.flatMap((l) => l.ids), bankTo = (sim, c, deg) => { obey(c, sim.state); c.roll = Math.max(-1, Math.min(1, (deg * RAD - sim.state.roll) * 5 - sim.state.p * 1.7)); };
test('on the first flight from sixty miles out somebody soon points out of the window, and on the next one not', () => {
  for (const id of ['sts-26', 'sts-51d', 'sts-8']) {
    const m = far(id), b = booth(2), heard = []; for (let k = 0; k < 2; k++) { const sim = new Sim(m, { seed: 5 }), c = createControls(), n = b.log.length; c.autopilot = true; b.comms.startRun(m); while (sim.state.t < 40) { sim.step(c); sim.step(c); sim.drainEvents((e) => b.comms.event(e, sim.state)); b.step(sim.state, 1 / 60); } const t0 = b.t - 40; heard.push(b.log.slice(n).map((l) => ({ id: l.ids[0], t: l.t - t0 }))); }
    const saw = heard[0].filter((l) => /^see/.test(l.id)); assert.equal(saw.length, 1, id); assert.ok(!heard[1].some((l) => /^see/.test(l.id) && l.t < 25), id); assert.ok(saw[0].t > 11.9 && saw[0].t < 25, `${id}: ${saw[0].id} at ${saw[0].t.toFixed(1)} s`);
  }
});
test('fifty degrees of bank above Mach 1 cost too much height, and the pilot says so: once it is held, not for a swing, and not below Mach 1', () => {
  const held = (deg, from, seconds, mach = 9) => { let t0 = 0; const r = fly(far('sts-26'), { after: 0.1, pilot: (sim, c) => { const s = sim.state; obey(c, s); if (s.mach < mach && s.t > from) t0 ||= s.t; if (t0 && s.t < t0 + seconds) bankTo(sim, c, deg); } }); return { r, n: idsOf(r).filter((x) => x === 'warnBank').length, cautions: r.sim.record.cautions }; };
  const long = held(50, 40, 9), swing = held(47, 40, 2.6), none = held(0, 1e9, 0), low = held(50, 40, 9, 0.97); assert.equal(long.n, 1); assert.equal(swing.n, 0); assert.equal(none.n, 0); assert.equal(low.n, 0, 'below Mach 1 the caution at 61 degrees is enough'); assert.deepEqual(long.cautions, none.cautions, 'no caution, and nothing on the card');
});
test('far too low is not "a little low", and no height before a flare is called out where there is no runway', () => {
  const r = fly(far('sts-26'), { after: 0.1, pilot: (sim, c) => bankTo(sim, c, sim.state.t < 150 ? 55 : 0) }), said = idsOf(r); assert.ok(r.sim.state.guid.rangeToGo > 20000, `${r.sim.state.guid.rangeToGo}`); assert.ok(said.includes('enWellLow'), said.join(' ')); assert.ok(!said.includes('track') && !said.includes('go'), said.join(' '));
  assert.ok(!said.some((x) => /^(alt3000|alt2000|preflare|flare|gear\w*Call)$/.test(x)), said.join(' '));
  const b = booth(3), sim = new Sim(far('sts-26'), { seed: 5 }), c = createControls(); c.autopilot = true; b.comms.startRun(far('sts-26')); while (sim.state.mach > 0.9) { sim.step(c); sim.step(c); const s = sim.state; s.guid.energy = -0.9; sim.drainEvents((e) => b.comms.event(e, s)); b.step(s, 1 / 60); } const low = b.log.flatMap((l) => l.ids); assert.ok(low.includes('enWellLow'), low.join(' ')); assert.ok(!low.includes('enLow') && !low.includes('track') && !low.includes('enOn'), low.join(' '));
});
test('the turn has changed sides, or no runway is left: it is said, once, and nobody praises after that', () => {
  let ways = 0, lost = 0; for (const [id, bank, at, dur] of [['sts-26', 60, 60, 60], ['sts-8', 60, 5, 60], ['sts-90', 60, 60, 60], ['sts-51d', 60, 60, 60], ['sts-49', 30, 60, 120], ['sts-41b', 45, 40, 110]]) {
    const p = new HumanPilot('expert', 77), dirs = []; let gone = 0; const r = fly(far(id), { after: 0.1, pilot: (sim, c) => { const s = sim.state; p.step(1 / 120, s, c); if (s.t >= at && s.t < at + dur) bankTo(sim, c, bank); if (dirs.at(-1) !== s.guid.hac.dir) dirs.push(s.guid.hac.dir); if (s.guid.lost) gone ||= s.t; } }), said = idsOf(r), count = (x) => said.filter((y) => y === x).length; rules(r.log, id);
    assert.equal(count('shortWay'), dirs.length - 1, `${id}: ${dirs}`); if (gone) assert.ok(r.log.some((l) => l.ids.includes('enWellLow') && l.t > gone - 20 && l.t < gone + 11), `${id}: the runway is out of reach, and nobody said so`); ways += count('shortWay'); if (gone) { lost++; const after = r.log.filter((l) => l.t > gone + 1).flatMap((l) => l.ids); assert.ok(!after.some((x) => /^(track|go|en(On|Low|High|Hac)|data)$/.test(x)), `${id}: ${after.join(' ')}`); }
  } assert.ok(ways > 0 && lost > 0, `${ways} ${lost}`);
});
test('after an S-turn that was flown Houston says that the energy is right again, and never without one', () => {
  let n = 0; for (const id of ['sts-49', 'special-boards', 'sts-26']) {
    const r = fly(far(id), { after: 0.1, pilot: (sim, c) => { obey(c, sim.state); const g = sim.state.guid.sTurn; if (g && sim.state.mach > 1) c.roll = Math.max(-1, Math.min(1, (g * 0.55 - sim.state.roll) * 2)); } }), said = idsOf(r), back = said.indexOf('sBack'); if (id === 'sts-26') { assert.equal(back, -1); continue; }
    if (back >= 0 && said.indexOf('enOn', back) > back) n++;
  } assert.ok(n >= 1, 'nobody says so');
});
test('while somebody has to read the coach the radio waits, and what it had to say is not old afterwards', () => {
  const run = (reading) => { const b = booth(4), m = FAR[0], sim = new Sim(m, { seed: 5 }), c = createControls(), log = []; c.autopilot = true; b.comms.startRun(m); let t = 0; while (sim.state.t < 60) { sim.step(c); sim.step(c); sim.drainEvents((e) => b.comms.event(e, sim.state)); const n = b.log.length, r = reading(sim.state.t) && (t > 0 || !b.comms.talking); t = r ? 1 : 0; b.comms.update(sim.state, 1 / 60, r); if (b.log.length > n) log.push([sim.state.t, b.log.at(-1).ids[0]]); } return log; };
  const free = run(() => false), polite = run((t) => t % 14 > 6 && t % 14 < 12); assert.ok(polite.length >= 2 && free.length >= polite.length); for (const [t, id] of polite) assert.ok(!(t % 14 > 6.1 && t % 14 < 11.9), `${id} at ${t.toFixed(1)}, over a hint`);
});
