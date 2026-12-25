// Whole sessions without a browser: recorder, playback, ghosts, cameras and the replay director on real flights.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Session, DT, RUN } from '../src/game/session.js';
import { Playback, Ghost, GHOST, RATE, packGhost, createGhostStore, runFacts } from '../src/game/replay.js';
import { CameraRig, SteadyCamera, planReplay, cutAt, replayRate, CAM, LABELS, EARS } from '../src/game/cameras.js';
import { MISSIONS, flownFrom, missionById, slotOf } from '../src/game/missions.js';
import { Stepper, LOOP } from '../src/game/loop.js';
import { Input } from '../src/game/input.js';
import { dailyMission } from '../src/game/daily.js';
import { createGround } from '../src/world/ground.js';
import { HumanPilot } from './pilots.mjs';
import { obey } from './sim.fixtures.mjs';
import { createState, EV, PHASE, CHUTE, GEAR_LIMIT } from '../src/shared/state.js';
import { RAD } from '../src/shared/units.js';

const noop = () => {};
/** Fly a mission with the autopilot. Every keep-th step is copied, to compare the recording with the truth. */
function flyRun(mission, { assist = 'pilot', keep = 0, steer = null, seconds = 900 } = {}) {
  const S = new Session(mission, { assist, ground: createGround(mission.site, mission.runway) }), truth = [], events = [];
  S.controls.autopilot = !steer;
  for (let i = 0; i < seconds / DT; i++) {
    if (steer) steer(S, i * DT);
    const go = S.step(null); S.drain((e) => events.push(e));
    const s = S.state; if (keep && i % keep === 0 && !S.decided) truth.push({ t: s.t, x: s.pos.x, y: s.pos.y, z: s.pos.z, pitch: s.pitch, roll: s.roll, hdg: s.hdg, eas: s.eas, phase: s.phase, wow: s.wowMain, gamma: s.gamma });
    if (!go) break;
  }
  return { S, truth, events };
}
const flown = flyRun(missionById('sts-8') || MISSIONS[0], { keep: 7 });

test('a session flown to the end gives a card and a closed recording', () => {
  const { S } = flown; assert.equal(S.record.outcome, 'landed'); assert.ok(S.decided && !S.crashed);
  const card = S.finish('us'); assert.ok(card.total > 0); assert.equal(card, S.finish('us'), 'scored once');
  assert.ok(S.recorder.closed); assert.ok(Math.abs(S.recorder.duration - S.record.stop.t) < 0.05, 'recording ends with the wheels');
});

// ------------------------------------------------------------------------------------------------ keys that could cost a flight
const at = (id, steps = 1) => { const m = missionById(id), S = new Session(m, { ground: createGround(m.site, m.runway) }); for (let i = 0; i < steps; i++) S.step(null); return S; };
test('the gear handle: too fast is refused, and it does not come out later by itself', () => {
  const S = at('sts-135'); assert.ok(S.state.mach > 2); assert.equal(S.gear(), false); assert.equal(S.controls.gear, false); for (let i = 0; i < 600; i++) S.step(null); assert.equal(S.state.gearPos, 0);
  const D = at('drill-speed'); assert.ok(D.state.eas * 1.944 > GEAR_LIMIT.kt); assert.equal(D.gear(), false);
  const F = at('drill-flare'); assert.equal(F.gear(), true); for (let i = 0; i < 240; i++) F.step(null); assert.ok(F.state.gearPos > 0);
});
test('Space for the chute: kept through a skip after the first touchdown, forgotten when pressed high up', () => {
  const S = at('drill-flare'); S.controls.autopilot = true; S.wishChute(1.2); while (!S.record.td) S.step(null); assert.equal(S.controls.chute, false, 'pressed long before the touchdown');
  S.controls.autopilot = false; Object.assign(S.state, { wowMain: false, wowNose: false }); S.state.pos.y += 3; S.state.vel.y = 6; S.step(null); assert.equal(S.state.wowMain, false);
  S.wishChute(1.2); let air = 0; while (!S.state.wowMain && !S.decided && air < 20 / DT) { S.step(null); air++; if (!S.state.wowMain) assert.equal(S.state.chute, CHUTE.STOWED, 'not in the air'); }
  assert.ok(air * DT > 1.2, `${air * DT} s in the air`); for (let i = 0; i < 60; i++) S.step(null); assert.ok(S.record.chute, 'opens with the wheels back');
});
test('autoland is for the air, and R asks first when there is something to lose', () => {
  const m = missionById('drill-flare'), S = new Session(m, { ground: createGround(m.site, m.runway) }); S.controls.autopilot = true; let early = 0, down = 0, seen = false;
  for (let i = 0; i < 120 / DT && !S.decided; i++) { S.step(null); if (S.decided) break; const t = S.state.t; if (Math.abs(t - 20) < DT && !S.record.td) early += S.precious; if (S.record.td) { seen = true; if (!S.precious || S.canAutoland) down++; } else if (t < 59) assert.equal(S.precious, false); }
  assert.ok(seen); assert.equal(early, 0); assert.equal(down, 0); assert.ok(S.decided); assert.equal(S.precious, false, 'the page of a landing asks nobody');
  const L = at('sts-135'); while (L.state.t < 59.5) L.step(null); assert.equal(L.precious, false); while (L.state.t < 61) L.step(null); assert.equal(L.precious, true);
});

// ------------------------------------------------------------------------------------------------ the time key
/** Fly on through the frames of a real loop: hz pictures a second, rate times real time, keys at sim times. */
function flyFrames(S, input, hz, keys, until) {
  const step = new Stepper(); let k = 0; const run = () => { while (k < keys.length && keys[k][0] <= S.state.t + 1e-9) { const [, down, code] = keys[k++]; if (code === 'KeyT') S.skip(!S.skipping); else if (down) input.press(code); else input.release(code); } return S.step(input); };
  for (let i = 0; i < 4e5 && !until(S); i++) { for (let left = (S.skipping ? 4 : 1) / hz; left > 1e-9; left -= LOOP.maxFrame) step.advance(Math.min(left, LOOP.maxFrame), () => !until(S) && run()); S.drain(noop); }
}
test('skipping time from Mach 2.5: counts, stops for Mach 1, and is the same flight at 30 and at 144 Hz', () => {
  const m = missionById('sts-135'), ends = [];
  for (const hz of [30, 144]) {
    const S = new Session(m, { ground: createGround(m.site, m.runway) }), I = new Input(); let off = 0; flyFrames(S, I, hz, [[1, 1, 'KeyT']], (x) => { if (!off && x.state.t > 2 && !x.skipping) off = x.state.mach; return off > 0; });
    assert.ok(off <= RUN.skipMach && off > RUN.skipMach - 0.01, `${off}`); assert.equal(S.controls.autopilot, false);
    const t0 = S.state.t; flyFrames(S, I, hz, [[t0 + 1, 1, 'ArrowRight'], [t0 + 1.6, 0, 'ArrowRight'], [t0 + 2, 1, 'ArrowDown'], [t0 + 2.2, 0, 'ArrowDown']], (x) => x.state.t >= t0 + 6);
    const s = S.state; ends.push([s.t, s.pos.x, s.pos.y, s.pos.z, s.eas, s.roll]); assert.equal(S.record.autopilotUsed, false);
  }
  assert.deepEqual(ends[0], ends[1]);
});
test('a flight that began with skipped time is a result like any other, and its replay is true', () => {
  const m = missionById('sts-135'), S = new Session(m, { ground: createGround(m.site, m.runway) }), truth = [], input = new Input(); S.skip(true); let i = 0;
  while (S.skipping) { S.step(input); if (++i % 500 === 0) truth.push([S.state.t, S.state.pos.x, S.state.pos.y, S.state.pos.z]); }
  while (!S.decided && S.state.t < 900) S.step(null);                       // and then nobody: it ends somehow
  assert.equal(S.record.autopilotUsed, false); assert.equal(S.finish('us').counts, true); const p = new Playback(S.recorder); assert.ok(truth.length > 10); for (const [t, x, y, z] of truth) { const s = p.sample(t); assert.ok(Math.hypot(s.pos.x - x, s.pos.y - y, s.pos.z - z) < 0.1); }
});
test('a hand on the stick takes her back within a moment, a light touch does not', () => {
  const S = at('sts-135'), I = new Input(); assert.equal(S.skip(true), true); I.pad.x = 0.2; for (let i = 0; i < 60; i++) S.step(I); assert.equal(S.skipping, true, 'a resting thumb'); I.pad.x = 0; I.press('ArrowRight'); let t = 0; while (S.skipping && t < 2) { S.step(I); t += DT; } assert.ok(t < 0.3, `${t}`); assert.equal(S.controls.autopilot, false);
  const C = at('sts-135'); C.controls.autopilot = true; C.skip(true); C.skip(false); assert.equal(C.auto, false, 'also when the computer had her before: nobody finds out at Mach 1 that he is a passenger');
});
test('just under Mach 1, four degrees of bank left in: the clock brings her back to the diamond, stays there, stops before the turn, and costs nothing', () => {
  const m = flownFrom(missionById('sts-26'), 'long'), S = new Session(m, { ground: createGround(m.site, m.runway) }), I = new Input(), s = S.state, D = 180 / Math.PI, G = S.sim.guid, off = () => Math.abs(Math.atan2(Math.sin(s.guid.trackCmd - s.track), Math.cos(s.guid.trackCmd - s.track))) * D; let used = false;
  S.skip(true); while (S.skipping) S.step(I); assert.ok(s.mach > 1); while (s.mach > 0.99) { obey(S.controls, s); S.step(null); } while (s.roll * D < 4) { S.controls.roll = 0.15; S.step(null); } S.controls.roll = S.controls.pitch = 0;
  assert.equal(S.canSkip, true); assert.equal(S.skip(true), true); const t0 = s.t; let high = 0, wide = 0; while (S.skipping) { S.step(I); used ||= S.record.autopilotUsed; if (s.t > t0 + 12) { high = Math.max(high, Math.abs(s.pos.y - s.guid.hRef) / 0.3048); wide = Math.max(wide, off()); } }
  assert.ok(s.t - t0 > 20, `${s.t - t0} s`); assert.ok(high < 300, `${high} ft`); assert.ok(wide < 2, `${wide} degrees`); assert.ok(G.tangentDist / s.gs > 14 && s.phase === PHASE.TAEM); assert.deepEqual([S.controls.autopilot, S.canSkip, used], [false, false, false]);
  const p = new HumanPilot('expert', 13, {}); while (!S.over) { p.step(DT, s, S.controls); assert.equal(S.canSkip, false); S.step(null); } assert.equal(S.record.outcome, 'landed'); assert.equal(S.record.autopilotUsed, false); const card = S.finish('us'); assert.ok(card.counts && card.medal, `${card.total}`);
  const L = new Session(m, { ground: createGround(m.site, m.runway), record: false }); L.controls.autopilot = true; while (L.state.mach > 0.98) L.step(null); assert.equal(L.record.autopilotUsed, true, 'L is another thing');
});
test('a start nearer than the mission\u2019s own is practice, like free flight: no ghost', () => { const p = flownFrom(missionById('sts-135'), 'final'); assert.equal(p.group, 'free'); const S = new Session(p, { ground: createGround(p.site, p.runway) }); for (let i = 0; i < 100; i++) S.step(null); assert.ok(S.state.pos.y < 3300); });

test('playback matches the flight to centimetres and fractions of a degree', () => {
  const { S, truth } = flown, p = new Playback(S.recorder), worst = { pos: 0, ang: 0, eas: 0 };
  for (const a of truth) {
    const s = p.sample(a.t);
    worst.pos = Math.max(worst.pos, Math.hypot(s.pos.x - a.x, s.pos.y - a.y, s.pos.z - a.z)); worst.eas = Math.max(worst.eas, Math.abs(s.eas - a.eas));
    worst.ang = Math.max(worst.ang, Math.abs(s.pitch - a.pitch), Math.abs(s.roll - a.roll), Math.abs(Math.atan2(Math.sin(s.hdg - a.hdg), Math.cos(s.hdg - a.hdg))));
  }
  assert.ok(worst.pos < 0.06, `position ${worst.pos} m`); assert.ok(worst.ang < 0.012, `angle ${worst.ang}`); assert.ok(worst.eas < 1.2, `eas ${worst.eas}`);
});

test('playback fires every event once, in order, also in slow motion, and none on a seek', () => {
  const { S, events } = flown, p = new Playback(S.recorder), got = [];
  p.seek(0); for (let i = 0; i < 200000 && p.t < p.duration; i++) p.advance(i % 3 ? 1 / 60 : 0.004, (e) => got.push(e.type));
  const early = S.recorder.events.filter((e) => e.t <= 0).length;
  assert.deepEqual(got, S.recorder.events.slice(early).filter((e) => e.t <= p.duration).map((e) => e.type)); assert.ok(events.some((e) => e.type === EV.TOUCHDOWN) && got.includes(EV.TOUCHDOWN));
  const again = []; p.seek(p.duration - 1); p.advance(0, (e) => again.push(e)); assert.equal(again.length, 0);
  for (const t of [-5, NaN, 1e9]) { p.seek(t); p.advance(NaN); assert.ok(Number.isFinite(p.sample().pos.x)); }
});

test('ghosts: small, close to the flight, and never a problem', () => {
  const { S, truth } = flown, text = packGhost(S.recorder, { id: 'x', total: 900 }); assert.ok(text.length <= GHOST.each, `${text.length} characters`);
  const g = Ghost.from(text); assert.ok(g); let far = 0; for (const a of truth) { const s = g.sample(a.t); far = Math.max(far, Math.hypot(s.pos.x - a.x, s.pos.y - a.y, s.pos.z - a.z)); }
  assert.ok(far < 1.2, `ghost is ${far} m off`); assert.ok(Number.isFinite(g.sample(1e6).pos.z) && Number.isFinite(g.sample(-3).quat.w));
  for (const bad of [null, '', '{', '{}', 'null', text.slice(0, 900), text.replace('"v":1', '"v":2'), text.replace(/"n":\d+/, '"n":7'), '{"v":1,"n":9,"every":6,"at":[0,null,0],"d":""}']) assert.equal(Ghost.from(bad), null);
});

test('ghost store: bounded, evicts the oldest, survives broken storage', () => {
  const mem = new Map(), storage = { get length() { return mem.size; }, key: (i) => [...mem.keys()][i], getItem: (k) => mem.get(k) ?? null, removeItem: (k) => mem.delete(k), setItem: (k, v) => { let n = 0; for (const [a, b] of mem) if (a !== k) n += b.length; if (n + v.length > 60000) throw new Error('QuotaExceeded'); mem.set(k, v); } };
  const G = createGhostStore(storage), rec = flown.S.recorder; for (let i = 0; i < 12; i++) assert.ok(G.save(`m${i}`, rec, { total: i }, 1000 + i));
  assert.ok(G.size() <= 60000); assert.ok(G.load('m11')); assert.equal(G.load('m0'), null); assert.equal(G.load('nope'), null);
  G.save('daily-2026-01-01', rec, {}, 5000); G.save('daily-2026-01-02', rec, {}, 6000); assert.equal(G.load('daily-2026-01-01'), null); assert.ok(G.load('daily-2026-01-02')); G.clear(); assert.equal(G.size(), 0);
  const bomb = new Proxy({}, { get() { throw new Error('denied'); } }), B = createGhostStore(bomb); assert.equal(B.load('a'), null); B.clear();
  // Forbidden, or full of other things: they stay until the page is closed.
  const full = { length: 0, key: () => null, getItem: () => null, removeItem() {}, setItem() { throw new Error('quota'); } };
  for (const X of [B, createGhostStore(null), createGhostStore(full)]) { for (const id of ['a', 'b']) assert.equal(X.save(id, rec, { total: 7 }), true); assert.equal(X.load('a').meta.total, 7); assert.equal(X.load('b').meta.id, 'b'); assert.ok(X.size() > 0); X.save('a', rec, { total: 9 }); assert.equal(X.load('a').meta.total, 9); X.remove('a'); assert.equal(X.load('a'), null); X.clear(); assert.equal(X.size(), 0); }
});

test('ghosts of the long way: thirteen of them beside thirteen short ones, and one of each kind for the Daily', () => {
  const L = flownFrom(missionById('sts-26'), 'long'), far = flyRun(L).S.recorder, own = flown.S.recorder, real = MISSIONS.filter((m) => m.group !== 'training'); assert.equal(real.length, 13);
  const box = (quota) => { const mem = new Map(); return { get length() { return mem.size; }, key: (i) => [...mem.keys()][i], getItem: (k) => mem.get(k) ?? null, removeItem: (k) => mem.delete(k), setItem: (k, v) => { let n = v.length; for (const [a, b] of mem) if (a !== k) n += b.length; if (n > quota) throw new Error('QuotaExceeded'); mem.set(k, v); } }; };
  for (const quota of [5e6, 450000]) { const G = createGhostStore(box(quota)); let at = 1000; for (const m of real) assert.ok(G.save(m.id, own, { total: 700 }, at++)); for (const m of real) assert.ok(G.save(`${m.id}@long`, far, { total: 800 }, at++)); for (const m of real) assert.equal(G.load(m.id)?.meta.total, 700, `${m.id}, with room for ${quota}`); if (quota > 1e6) for (const m of real) assert.equal(G.load(`${m.id}@long`)?.meta.total, 800); assert.ok(G.size() <= Math.min(quota, GHOST.total)); }
  const G = createGhostStore(box(5e6)), day = dailyMission('2027-03-04'), next = dailyMission('2027-03-05'), starts = [day, flownFrom(day, 'turn'), flownFrom(day, 'long')], ids = starts.map(slotOf); assert.equal(new Set(ids).size, 3); ids.forEach((id, i) => G.save(id, own, { total: 500 + i }, 9000 + i)); ids.forEach((id, i) => assert.equal(G.load(id)?.meta.total, 500 + i, id));
  assert.equal(G.load(slotOf(next)), null); G.save(slotOf(flownFrom(next, 'long')), own, { total: 1 }, 9900); assert.equal(G.load(ids[2]), null, 'yesterday'); assert.equal(G.load(ids[0])?.meta.total, 500);
  const old = box(5e6), text = packGhost(own, { id: day.id, total: 640, assist: 'pilot', saved: 5 }); old.setItem(`${GHOST.prefix}daily`, text); assert.equal(createGhostStore(old).load(day.id).meta.total, 640, 'a book from before');
});

test('recorders are reused and start clean', () => {
  const m = missionById('drill-flare') || MISSIONS[0], a = flyRun(m), r = a.S.recorder; a.S.release(); assert.equal(a.S.recorder, null);
  const S = new Session(m, { ground: createGround(m.site, m.runway) }); assert.equal(S.recorder, r); assert.equal(r.n, 1); assert.equal(r.closed, false); assert.equal(r.events.length, 0); S.release();
});

test('the replay director: ordered cuts, known shots, slow only around the touchdown', () => {
  const facts = runFacts(flown.S.recorder, flown.S.record), end = facts.end;
  for (const run of [facts, { end: 30, td: 5, nose: 14, chute: 6, stop: 30, crash: null }, { end: 12, td: 11, crash: 12 }, { end: 3, td: null, crash: 3 }, { end: 0.2, td: 0.1, crash: 0.2 }, { end: 500, td: null, crash: 500 }]) {
    const p = planReplay(run); assert.ok(p.cuts.length && p.cuts[0].t <= p.from + 1e-9, 'something is on from the start'); assert.ok(p.from >= 0 && p.from <= run.end);
    for (let i = 0; i < p.cuts.length; i++) { assert.ok(LABELS[p.cuts[i].shot] && EARS[p.cuts[i].shot]); if (i) assert.ok(p.cuts[i].t - p.cuts[i - 1].t >= 0.9 - 1e-9); }
    for (let t = 0; t <= run.end; t += 0.5) assert.ok(cutAt(p.cuts, t) >= 0);
  }
  const p = planReplay(facts); assert.equal(p.cuts[cutAt(p.cuts, facts.td)].shot, 'side'); assert.equal(p.cuts[cutAt(p.cuts, end)].shot, 'rest'); assert.ok(replayRate(p.slow, facts.td) < 0.4); assert.equal(replayRate(p.slow, facts.td - 6), 1); assert.equal(replayRate(null, 3), 1);
});

test('a film from sixty miles out: no camera on the ground while she is a dot in the sky, and Mach 1 and the turn can be found on the bar', () => {
  for (const id of ['sts-26', 'sts-90']) {
    const m = flownFrom(missionById(id), 'long'), seen = {}, { S } = flyRun(m), F = runFacts(S.recorder, S.record), p = planReplay(F), P = new Playback(S.recorder); let towers = 0; for (let t = 0; t <= F.end; t += 0.5) if (p.cuts[cutAt(p.cuts, t)].shot === 'tower') { towers++; assert.ok(P.sample(t).pos.y < 15000 * 0.3048 + 100, `${id}: a tower at ${t} s, ${P.sample(t).pos.y} m`); } assert.ok(towers > 0, id);
    for (let t = 0; t <= F.end; t += 0.1) { const s = P.sample(t); if (seen.mach === undefined && s.mach < 1) seen.mach = t; if (seen.turn === undefined && s.phase === PHASE.HAC) seen.turn = t; } assert.ok(Math.abs(F.mach1 - seen.mach) < 1 && Math.abs(F.turn - seen.turn) < 1, JSON.stringify([F.mach1, F.turn, seen])); assert.ok(F.mach1 < F.turn);
  }
  const F = runFacts(flown.S.recorder, flown.S.record); assert.equal(F.near, 0); assert.deepEqual(planReplay(F), planReplay({ ...F, near: undefined }), 'a final is cut as ever');
});

test('no camera ever goes underground, loses her, or turns to NaN', () => {
  const ground = createGround('ksc', '15'), p = new Playback(flown.S.recorder), dir = new THREE.Vector3(), to = new THREE.Vector3();
  for (const shot of Object.keys(CAM).filter((k) => LABELS[k] && k !== 'rest')) for (const dt of [1 / 240, 1 / 60, 0.1]) {
    const cam = new THREE.PerspectiveCamera(), rig = new CameraRig(cam); rig.setPlace({ ground, runway: { length: 4572, width: 91 }, tower: null }); p.seek(Math.max(0, flown.S.record.td.t - 40)); rig.cut(shot, { tdZ: -760 }); let lostFor = 0;
    for (let t = p.t; t < p.duration; t += dt) {
      const s = p.sample(t); rig.update(s, dt, 16 / 9); const c = cam.position; assert.ok(Number.isFinite(c.x + c.y + c.z + cam.quaternion.w + cam.fov), `${shot} NaN`);
      assert.ok(c.y > ground.heightAt(c.x, c.z) + 1, `${shot} at ${c.y} m`);
      to.set(s.pos.x, s.pos.y + 5, s.pos.z).sub(c).normalize(); cam.getWorldDirection(dir); lostFor = to.dot(dir) < Math.cos((cam.fov * 0.95 * Math.PI) / 180) ? lostFor + dt : 0; if (shot !== 'tail') assert.ok(lostFor < 0.5, `${shot} at dt ${dt} lost her at ${t}`);
    }
  }
  const cam = new THREE.PerspectiveCamera(), rig = new CameraRig(cam), s = createState(); for (const shot of Object.keys(LABELS)) { rig.cut(shot); s.pos.x = NaN; s.quat.w = NaN; s.vs = Infinity; s.gamma = NaN; rig.update(s, NaN, 1.6); rig.update(s, 0.016, 1.6); assert.ok(Number.isFinite(cam.quaternion.x + cam.fov), shot); }
});

test('cameras beside the runway: her lit side, and no distance board or lamp mast in the way', () => {
  const s = createState(); s.gs = 100; s.vel.z = -100; s.pos.y = 1;
  for (const [site, rw] of [['ksc', '15'], ['ksc', '33'], ['edw', '22'], ['wsh', '17']]) for (const sun of [1, -1]) for (const shot of ['side', 'wide', 'flyby']) for (let td = -300; td > -2600; td -= 37) {
    const ground = createGround(site, rw), runway = ground.runway, cam = new THREE.PerspectiveCamera(), rig = new CameraRig(cam); rig.setPlace({ ground, runway, tower: null, env: { night: 0, lightDir: { x: 0.6 * sun, y: 0.7, z: 0.3 } } });
    s.pos.z = td; rig.cut(shot, { tdZ: td, side: -sun }); rig.update(s, 1 / 60, 16 / 9); const c = cam.position; assert.equal(Math.sign(c.x), sun, `${shot} at ${td} stands on the lit side`); assert.ok(Math.abs(c.x) > runway.width / 2); assert.equal(ground.hitsStructure(c.x, c.y, c.z, 1), null);
    if (shot === 'side') assert.equal(rig.boarded(c.x, c.z, 0, td, Math.atan(Math.tan(cam.fov * Math.PI / 360) * 16 / 9)), false, `${site} ${rw}: a board in the picture of a touchdown at ${td}`);
    if (shot === 'side') assert.equal(rig.masted(c.x, c.z), false, `${site} ${rw}: the ball-bar in front of the lens for a touchdown at ${td}`);
  }
});
test('the fly-by camera has her big, from the lit side, with ground or horizon behind her', () => {
  const p = new Playback(flown.S.recorder), g = createGround('edw', '22'); let shots = 0;
  for (const from of [2, 12, 22, 30]) {
    const cam = new THREE.PerspectiveCamera(), rig = new CameraRig(cam), up = new THREE.Vector3(); rig.setPlace({ ground: g, runway: g.runway, tower: null, env: { night: 0, lightDir: { x: -0.7, y: 0.5, z: -0.3 } } }); rig.cut('flyby'); let near = 1e9, wide = 0, low = 0;
    for (let t = from; t < from + 5; t += 1 / 60) { const s = p.sample(t); rig.update(s, 1 / 60, 16 / 9); if (s.gamma < -0.26 && rig.since < 0.02) assert.ok(cam.position.y > s.pos.y + s.vs * CAM.flyby.ahead + 25, 'in the dive it waits well above her path'); if (rig.dist < near) { near = rig.dist; wide = 34 / (2 * near * Math.tan(cam.fov * Math.PI / 360) * 16 / 9); cam.getWorldDirection(up); low = Math.asin(up.y) * 180 / Math.PI - cam.fov / 2; } }
    assert.ok(near > 20 && near < 95, `passes at ${near} m`); assert.ok(wide > 0.15 && wide < 0.62, `fills ${wide}`); assert.ok(low < -1, `lower edge of the picture at ${low} deg`); shots++;
  }
  assert.equal(shots, 4);
  // In a steep turn she would come to the camera if it waited beside the straight line.
  const m = missionById('sts-3'), T = flyRun(m, { seconds: 80 }).S, q = new Playback(T.recorder), cam = new THREE.PerspectiveCamera(), rig = new CameraRig(cam), gw = createGround(m.site, m.runway); let banked = 0;
  for (let from = 20; from < 70; from += 6) { rig.setPlace({ ground: gw, runway: gw.runway, tower: null, env: { night: 0, lightDir: { x: -0.7, y: 0.5, z: -0.3 } } }); rig.cut('flyby'); let near = 1e9; for (let t = from; t < from + 4.5; t += 1 / 60) { const s = q.sample(t); if (Math.abs(s.roll) > 0.5) banked++; rig.update(s, 1 / 60, 16 / 9); near = Math.min(near, rig.dist); } assert.ok(near > 24 && near < 95, `in the turn at ${from} s: ${near} m`); }
  assert.ok(banked > 200, 'there was a turn');
});
test('the replay bar: the wheels are above it', () => {
  const cam = new THREE.PerspectiveCamera(), rig = new CameraRig(cam), s = createState(), v = new THREE.Vector3(), g = createGround('edw', '22'), low = () => { v.set(0, 0, s.pos.z).project(cam); return v.y; }; s.pos.z = -3000; rig.setPlace({ ground: g, runway: g.runway, tower: null });
  for (const shot of ['side', 'chute', 'chase']) { rig.lift = 0; rig.cut(shot, { tdZ: -2900, side: 1 }); rig.update(s, 1 / 60, 16 / 9); const a = low(); rig.lift = CAM.lift; rig.cut(shot, { side: 1 }); rig.update(s, 1 / 60, 16 / 9); assert.ok(low() - a > 0.07 && low() - a < 0.13, `${shot}: ${low() - a}`); }
});
test('the tower camera keeps her big: from 12 s before the touchdown, and in the dive', () => {
  for (const [id, tower] of [['sts-8', null], ['sts-26', null]]) {
    const m = missionById(id), g = createGround(m.site, m.runway), { S } = id === 'sts-8' ? flown : flyRun(m), p = new Playback(S.recorder), cam = new THREE.PerspectiveCamera(), rig = new CameraRig(cam), td = S.record.td.t; rig.setPlace({ ground: g, runway: g.runway, tower });
    for (const from of [td - 45, td - 12]) { rig.cut('tower'); for (let t = from; t < Math.min(td, from + 10); t += 1 / 60) { rig.update(p.sample(t), 1 / 60, 16 / 9); const wide = 23.8 / (2 * rig.dist * Math.tan(cam.fov * Math.PI / 360) * 16 / 9); assert.ok(wide > 0.08, `${id} ${(t - td).toFixed(1)} s: ${(wide * 100).toFixed(1)}%`); } }
  }
});

test('the camera of the map: glides to another view of a place, jumps to the other side of it', () => {
  const eye = new SteadyCamera(CAM.map), at = (deg, fov = 40) => ({ pos: [Math.sin(deg * RAD) * 4e4, 2e4, Math.cos(deg * RAD) * 4e4], look: [0, 0, 0], fov }), run = (dt, n) => { for (let i = 0; i < n; i++) eye.step(dt); return eye.cam(); };
  const near = (a, b, m = 1) => a.pos.every((x, i) => Math.abs(x - b.pos[i]) < m) && Math.abs(a.fov - b.fov) < 1e-6; eye.aim(at(10)); assert.equal(eye.gliding, false, 'the first one is simply there'); assert.ok(near(eye.cam(), at(10)));
  eye.aim(at(40, 50)); assert.equal(eye.gliding, true); const half = run(1 / 60, 9); assert.ok(!near(half, at(10), 100) && !near(half, at(40, 50), 100)); assert.ok(near(run(1 / 60, 12), at(40, 50))); assert.equal(eye.gliding, false); eye.aim(at(200)); assert.equal(eye.gliding, false); assert.ok(near(eye.cam(), at(200)));
  eye.aim(at(180), false); assert.equal(eye.gliding, false, 'whoever wants it quiet gets a cut'); eye.aim(at(-175)); assert.equal(eye.gliding, true, 'the short way round');
  const cam = new THREE.PerspectiveCamera(), v = new THREE.Vector3(); eye.aim(at(30), false); eye.apply(cam, 1.6); v.set(0, 0, 0).project(cam); assert.ok(Math.hypot(v.x, v.y) < 1e-6 && v.z < 1, 'what it looks at is in the middle'); assert.ok(cam.near > 1000 && cam.far > 3e5);
});

test('every mission and a week of dailies can be flown to a card by the autopilot, at every assist', () => {
  const list = MISSIONS.concat([1, 2, 3, 4, 5, 6, 7].map((d) => dailyMission(`2026-03-0${d}`))); let i = 0; const lost = [];
  for (const m of list) { const { S } = flyRun(m, { assist: ['cadet', 'pilot', 'commander'][i++ % 3] }); const card = S.finish('us'); if (S.crashed) lost.push(`${m.id}: ${S.record.crash.reason}`); assert.ok(S.decided && Number.isFinite(card.total), m.id); S.release(); }
  assert.deepEqual(lost, []);
});

test('hands off: the run ends in a sim freeze, with a card and a replay', () => {
  const { S } = flyRun(missionById('drill-flare') || MISSIONS[0], { steer: (s) => { s.controls.pitch = 1; } }); assert.ok(S.crashed); assert.ok(S.finish('us')); assert.ok(S.recorder.closed && S.recorder.n > 5); assert.ok(planReplay(runFacts(S.recorder, S.record)).cuts.length); assert.ok(S.recorder.duration * RATE + 3 >= S.recorder.n);
});
