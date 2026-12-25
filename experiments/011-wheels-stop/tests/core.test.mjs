import test from 'node:test';
import assert from 'node:assert/strict';
import { SoftStart, Stepper, Sure, createLoop, LOOP } from '../src/game/loop.js';
import { AutoPreset, Governor, GOVERNOR, HAND_MIN, IN_HAND, LEARNED, ORDER, pixelRatio, probe, usefulLevels, rememberPreset, presetFromName, presetFromRate, PRESETS, MIN_RATIO } from '../src/game/quality.js';
import { handheld } from '../src/game/phone.js';
import { Input, INPUT, shapeKey, shapePad, part, TAPS, bindInput, createMouseLock } from '../src/game/input.js';
import { KEYS, shapeKey as pilotKey } from './pilots.mjs';
import { createControls, createState } from '../src/shared/state.js';
import { pad as gamepad, storage, target } from './core.fixtures.mjs';

const DT = 1 / 120;

// ------------------------------------------------------------------------------------------------ time
test('the stepper takes the same number of steps whatever the frame rate', () => {
  for (const hz of [24, 30, 50, 60, 75, 90, 120, 144, 165, 240]) {
    const s = new Stepper(); let n = 0; for (let i = 0; i < hz * 10; i++) s.advance(1 / hz, () => { n++; });
    assert.ok(Math.abs(n - 1200) <= 1, `${hz} Hz: ${n}`); assert.ok(s.alpha >= 0 && s.alpha <= 1);
  }
});
test('the stepper survives stalls, nonsense and early stops', () => {
  const s = new Stepper(); let n = 0;
  assert.equal(s.advance(9, () => { n++; }), Math.round(LOOP.maxFrame * 120)); assert.equal(s.advance(NaN, () => { n++; }), 0); assert.equal(s.advance(-1, () => { n++; }), 0);
  n = 0; s.advance(0.1, () => ++n < 3); assert.equal(n, 3); assert.equal(s.alpha, 0);
});
test('the loop: manual clock, one bad frame, and a broken game', () => {
  const calls = []; let id = 0, cb = null, broken = 0, fail = false; const err = console.error; console.error = () => {};
  const loop = createLoop((dt, r) => { if (fail) throw new Error('x'); calls.push([dt, r]); }, { raf: (f) => { cb = f; return ++id; }, caf: () => { cb = null; }, onBroken: () => broken++ });
  loop.start(); cb(1000); cb(1016); assert.ok(Math.abs(calls[1][0] - 0.016) < 1e-9);
  loop.setManual(true); calls.length = 0; loop.advance(0.5); assert.equal(calls.length, 30); assert.equal(calls.filter((c) => c[1]).length, 1); assert.equal(calls[29][1], true);
  loop.setManual(false); fail = true; for (let i = 0; i < 5; i++) cb(2000 + i * 16); fail = false; cb(2100); fail = true; assert.equal(broken, 0); // recovers
  for (let i = 0; i < LOOP.giveUp + 3 && cb; i++) cb(3000 + i * 16); assert.equal(broken, 1); console.error = err;
});

test('after a stall nobody leaps, and only the governor hears how long it was', () => {
  const calls = []; let cb = null; const loop = createLoop((dt, r, raw) => calls.push([dt, raw]), { raf: (f) => { cb = f; return 1; }, caf: () => { cb = null; } });
  loop.start(); cb(0); cb(16); cb(3016); assert.deepEqual(calls[2], [LOOP.maxFrame, 3]); assert.ok(Math.abs(calls[1][0] - 0.016) < 1e-9 && calls[1][1] === calls[1][0]); loop.stop();
});
test('pausing over and over is no slow motion key', () => {
  const fly = (soft, seconds, hz = 60) => { let sum = 0; const rates = new Set(); for (let i = 0; i < Math.round(seconds * hz); i++) { const h = soft.step(1 / hz); sum += h; rates.add(Math.round(h * hz * 100) / 100); } return { sum, rates }; };
  const s = new SoftStart(); assert.equal(fly(s, 1).sum.toFixed(6), '1.000000');
  s.resume(); const first = fly(s, 2); assert.ok(first.sum > 1.2 && first.sum < 1.7, `the first pause ends softly: ${first.sum}`);
  for (const every of [0.6, 1, 2.5, 5]) { const q = new SoftStart(); let flown = 0; for (let i = 0; i < 10; i++) { q.resume(); flown += fly(q, every).sum; } assert.ok(flown / (10 * every) >= 0.85, `a pause every ${every} s: ${flown / (10 * every)}`); }
  fly(s, 4); s.resume(); const quick = fly(s, 0.6); for (const r of quick.rates) assert.ok(r === 0 || r === 1, `never between standing and real time: ${r}`);
  const t = new SoftStart(); for (let i = 0; i < 40; i++) { t.resume(); fly(t, 0.1); } assert.ok(fly(t, 1).sum > 0.6, 'hammering P does not make the ramp last longer');
  fly(s, 8.5); s.resume(); assert.ok(fly(s, 0.2).sum < 0.06, 'after a while it is a soft start again');
});
test('two presses for what cannot be taken back', () => {
  const s = new Sure(); assert.equal(s.ask('restart', 2.5), false); assert.equal(s.ask('autoland', 2.5), false, 'another key does not confirm it'); assert.equal(s.ask('autoland', 2.5), true); assert.equal(s.ask('autoland', 2.5), false); s.step(2.6); assert.equal(s.ask('autoland', 2.5), false);
});

// ------------------------------------------------------------------------------------------------ quality
test('pixel ratio respects caps, window size and the floor', () => {
  assert.equal(pixelRatio('high', 1280, 720, 1), 1); assert.equal(pixelRatio('high', 1280, 720, 3), 1.5); assert.equal(pixelRatio('low', 1280, 720, 2), 1);
  for (const q in PRESETS) for (const [w, h] of [[800, 600], [1920, 1080], [3840, 2160], [7680, 4320]]) for (const d of [1, 1.25, 2, 3, NaN, 0]) for (const s of GOVERNOR.levels) {
    const r = pixelRatio(q, w, h, d, s); assert.ok(r > 0 && r <= PRESETS[q].dpr); assert.ok(r >= MIN_RATIO || r * r * w * h >= PRESETS[q].pixels * 0.99 || w > 3000); assert.ok(w * h * r * r <= PRESETS[q].pixels * 1.001 || r === MIN_RATIO, `${q} ${w} ${r}`);
  }
});
test('in the hand: a finer picture that is still smaller than a laptop\'s, and lean enough for a phone', () => {
  const duo = [[951, 620], [669, 902], [594, 406], [382, 618], [393, 852], [932, 430]];
  for (const [w, h] of duo) { assert.equal(pixelRatio('high', w, h, 3, 1, true), 2); assert.equal(pixelRatio('high', w, h, 3), 1.5, 'a desktop window of that size is what it was'); assert.ok(pixelRatio('low', w, h, 3, 1, true) >= 1.25 && pixelRatio('medium', w, h, 3, 1, true) > 1.5); }
  for (const q of ORDER) for (const [w, h] of [...duo, [1024, 1366], [320, 460]]) for (const d of [1, 2, 3, NaN]) for (const k of GOVERNOR.levels) {
    const r = pixelRatio(q, w, h, d, k, true); assert.ok(r <= IN_HAND[q].dpr && r * r * w * h <= IN_HAND[q].pixels * 1.001, `${q} ${w}x${h}: ${r}`); assert.ok(r >= Math.min(HAND_MIN, pixelRatio(q, w, h, d, 1, true)), 'a digit keeps its dots');
  }
  // 4 samples of colour and depth, the picture itself and what the browser holds to show it: 48 bytes a pixel. With 50 MB of everything else a page on an iPhone is far from its limit.
  for (const [w, h] of duo) assert.ok(pixelRatio('high', w, h, 3, 1, true) ** 2 * w * h * 48 < 120 * 2 ** 20, `${w}x${h}`);
  for (const q of ORDER) assert.ok(usefulLevels(q, 951, 585, 3, true).length >= 3, q);
});
test('what is held in the hands: a finger and nothing that hovers', () => {
  const win = (yes) => ({ matchMedia: (q) => ({ matches: yes && q === '(hover: none) and (pointer: coarse)' }) }); assert.equal(handheld(win(true)), true); assert.equal(handheld(win(false)), false); assert.equal(handheld({}), false); assert.equal(handheld({ matchMedia() { throw new Error('no'); } }), false); assert.equal(handheld(), false);
});
test('every iPhone calls itself "Apple GPU": it is measured, by the standards of a phone', () => {
  assert.equal(presetFromName('Apple GPU'), null); assert.equal(presetFromName('Apple M2'), 'high');
  assert.deepEqual([0.02, 0.1, 0.3, 3].map((r) => presetFromRate(r, true)), ['low', 'medium', 'high', 'high']); assert.deepEqual([0.02, 0.3, 3].map((r) => presetFromRate(r)), ['low', 'medium', 'high']);
  const gl = { RENDERER: 1, getExtension: () => null, getParameter: () => 'Apple GPU', createTexture() { throw new Error('asleep'); } }, r = probe(gl, true); assert.equal(r.name, 'Apple GPU'); assert.equal(r.preset, 'medium', 'not to be measured: the middle, and Auto climbs from there');
});
/** A display with vsync and a GPU whose cost grows with pixels. */
function runGovernor(g, seconds, { hz = 60, gpu = 12, fixed = 0, noise = 0.03, cpu = 2 }) {
  let t = 0, changes = 0, seed = 1, late = 0, smooth = 0; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; const log = [];
  while (t < seconds) {
    const work = (typeof gpu === 'function' ? gpu(t) : gpu) * g.scale ** 2 + fixed + cpu * 0, ms = work * (1 + noise * (rnd() - 0.5)), T = 1000 / hz, dt = Math.ceil(ms / T - 0.02) * T / 1000; t += dt;
    if (t > 60) { late += dt; if (dt < 0.018) smooth += dt; }
    if (g.frame(dt, cpu)) { changes++; log.push([t, g.scale]); }
  }
  return { changes, log, scale: g.scale, at60: late ? smooth / late : 0 };
}
test('governor: leaves a fast machine alone, at every refresh rate', () => { for (const hz of [60, 75, 120, 144, 240]) { const r = runGovernor(new Governor(), 120, { hz, gpu: 700 / hz * 0.9 }); assert.equal(r.changes, 0, `${hz}: ${JSON.stringify(r.log)}`); } });
test('governor: finds a level that holds 60 and does not hunt', () => {
  const g = new Governor(), r = runGovernor(g, 600, { gpu: 26 }); assert.ok(g.scale <= 0.8 && g.scale >= 0.7, String(g.scale)); assert.ok(r.changes <= 16, `${r.changes} changes in ten minutes`);
  const late = r.log.filter((x) => x[0] > 200).length; assert.ok(late <= 6, `${late} late changes`);
});
test('governor: gives up lowering when pixels are not the problem', () => { const g = new Governor(), r = runGovernor(g, 40, { gpu: 1, fixed: 25 }); assert.equal(g.scale, 1, JSON.stringify(r.log)); assert.ok(r.changes <= 4); const h = new Governor(); assert.equal(runGovernor(h, 60, { gpu: 1, fixed: 25, cpu: 30 }).changes, 0); });
test('governor: recovers after a heavy cloud', () => { const g = new Governor(); runGovernor(g, 90, { gpu: (t) => (t < 20 ? 30 : 9) }); assert.equal(g.scale, 1); });
test('governor: a slow GPU on a fast monitor settles for 60', () => { const g = new Governor(); g.display = 1 / 144; const r = runGovernor(g, 120, { hz: 144, gpu: 17 }); assert.ok(g.scale >= 0.7, `${g.scale} ${JSON.stringify(r.log)}`); });
test('governor: no dead zone between two vsyncs', () => {
  for (const gpu of [20, 24, 27, 28, 29, 30, 31, 32, 33, 36, 45]) { const g = new Governor(), r = runGovernor(g, 600, { gpu }); assert.ok(r.at60 > 0.9 || g.stuck > GOVERNOR.stuck, `${gpu} ms: ${r.at60}, stuck ${g.stuck}`); assert.ok(r.changes <= (gpu > 33 ? 8 : 6), `${gpu} ms: ${JSON.stringify(r.log)}`); }
  const g = new Governor(); runGovernor(g, 60, { gpu: 70 }); assert.equal(g.scale, 0.6); assert.ok(g.stuck > GOVERNOR.stuck, 'too slow even at the lowest level: the preset has to go');
});
test('governor: slow displays are not slow machines', () => {
  for (const hz of [48, 50, 30]) { const g = new Governor(), r = runGovernor(g, 600, { hz, gpu: 5 }); assert.ok(r.changes <= 2, `${hz} Hz: ${JSON.stringify(r.log)}`); assert.equal(g.scale, 1); assert.ok(g.stuck < 1); }
  // Moved from a 60 Hz monitor to a 50 Hz one in the middle of a flight, and back.
  const g = new Governor(); runGovernor(g, 60, { gpu: 5 }); const r = runGovernor(g, 600, { hz: 50, gpu: 5 }); assert.ok(r.changes <= 8, JSON.stringify(r.log)); assert.equal(g.scale, 1); assert.ok(g.stuck < GOVERNOR.stuck); runGovernor(g, 30, { gpu: 28 }); assert.ok(g.scale < 1);
});
test('governor: helps a machine at 7 fps, forgives a single stall', () => {
  const g = new Governor(); let t = 0; while (g.scale === 1 && t < 9) { g.frame(1 / 7, 4); t += 1 / 7; } assert.ok(t < 3, `${t} s`); for (; t < 9; t += 1 / 7) g.frame(1 / 7, 4); assert.ok(g.stuck > GOVERNOR.stuck);
  const h = new Governor(); for (let i = 0; i < 4000; i++) h.frame(i % 40 === 0 ? 0.4 : 1 / 60, 2); assert.equal(h.scale, 1); assert.equal(h.stuck, 0);
  const busy = new Governor(); for (let i = 0; i < 100; i++) busy.frame(1 / 7, 130); assert.equal(busy.scale, 1); assert.ok(busy.stuck > GOVERNOR.stuck, 'the processor is too slow: no fewer pixels, but a simpler preset');
});
/** Frame times as they are, without a display that rounds them up: a mean and some jitter. at(t, scale) -> ms. */
function feed(g, seconds, at, noise = 0.06) { let t = 0, seed = 7; const log = [], rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; while (t < seconds) { const dt = at(t, g.scale) * (1 + noise * (rnd() - 0.5)) / 1000; t += dt; if (g.frame(dt, 3)) log.push([Math.round(t * 10) / 10, g.scale]); } return log; }
test('governor: ten percent too slow for a long time is too slow', () => {
  for (const over of [1.1, 1.12, 1.15]) { const g = new Governor(); feed(g, 8, () => 1000 / 60); const log = feed(g, 60, (t, k) => Math.max(1000 / 60, 1000 / 60 * over * k * k)); assert.ok(g.scale < 1 && log.length && log[0][0] < 6, `${over}: ${JSON.stringify(log)}`); assert.ok(log.length <= 6, JSON.stringify(log)); }
});
test('governor: what helped is not called useless because of a better time long ago', () => {
  // At full resolution it was 20 ms once, and one level less was enough. Then comes a cloud that takes 24 ms even with the fewest pixels, and 40 with all of them.
  const g = new Governor(); feed(g, 8, () => 1000 / 60); const log = feed(g, 90, (t, k) => Math.max(1000 / 60, t < 30 ? 20 * k * k : 24 + 25 * (k * k - 0.36)));
  assert.ok(log.some((x) => x[0] < 30 && x[1] < 1), JSON.stringify(log)); assert.ok(log.every((x) => x[1] < 1), `full resolution in the cloud: ${JSON.stringify(log)}`); assert.equal(g.scale, 0.6);
  // Earlier trouble is forgiven while it leaves the picture alone.
  const h = new Governor(); feed(h, 8, () => 1000 / 60); feed(h, 12, () => 26, 0.4); assert.ok(h.rest > 0 && h.stuck > GOVERNOR.stuck, `${h.rest} ${h.stuck}`); feed(h, 30, () => 1000 / 60); assert.ok(h.rest > 0); assert.equal(h.stuck, 0, 'fine since then: no simpler preset');
});
test('governor: a steady good pace is left alone, and ten minutes of ups and downs do not make it hunt', () => {
  for (const hz of [60, 75, 120, 144]) for (const noise of [0, 0.04, 0.12]) { const g = new Governor(); assert.deepEqual(feed(g, 600, () => 1000 / hz, noise), [], `${hz} Hz, ${noise}`); }
  for (const [name, at] of Object.entries({ edge: (t, k) => 17.9 * k * k, waves: (t, k) => (18 + 3 * Math.sin(t / 25)) * k * k, scenes: (t, k) => (Math.floor(t / 40) % 2 ? 22 : 12) * k * k, fixed: () => 18.4 })) { const g = new Governor(), log = feed(g, 600, (t, k) => Math.max(1000 / 60, at(t, k))); assert.ok(log.length <= (name === 'scenes' ? 20 : 8), `${name}: ${JSON.stringify(log)}`); }
});
test('governor in the hand: keeps every pixel at 60, also where 120 are to be had, and accepts the 30 of a phone that saves its battery', () => {
  for (const [hz, gpu] of [[60, 9], [60, 15], [120, 5], [120, 11], [120, 15.5]]) { const g = new Governor(true), r = runGovernor(g, 600, { hz, gpu }); assert.equal(r.changes, 0, `${hz} Hz, ${gpu} ms: ${JSON.stringify(r.log)}`); assert.ok(g.stuck < 1); }
  const later = (g) => { runGovernor(g, 20, { hz: 120, gpu: 5 }); return runGovernor(g, 120, { hz: 120, gpu: 11 }).changes; }; assert.equal(later(new Governor(true)), 0); assert.ok(later(new Governor()) > 0, 'on a desk a fast monitor is worth some pixels');
  const saver = new Governor(true); assert.ok(runGovernor(saver, 300, { hz: 30, gpu: 5 }).changes <= 2); assert.equal(saver.scale, 1);
  // Switched on in the middle of a flight. A steady 33 ms may also be a GPU that needs 20: it takes two looks to know.
  const g = new Governor(true); runGovernor(g, 60, { gpu: 5 }); const low = runGovernor(g, 300, { hz: 30, gpu: 5 }); assert.ok(low.changes <= 6 && low.log.at(-1)[0] < 60, JSON.stringify(low.log)); assert.equal(g.scale, 1); assert.ok(g.stuck < 1);
  const back = runGovernor(g, 300, { gpu: 5 }); assert.equal(back.changes, 0); assert.equal(g.scale, 1);
});
test('governor in the hand: a phone that gets warm loses pixels in small steps, not its pace', () => {
  // From 11 ms cold to 22 ms hot within five minutes, and it stays hot. Then a rest in the shade.
  for (const hz of [60, 120]) {
    const g = new Governor(true), hot = (t) => 11 + 11 * Math.min(1, t / 300), log = feed(g, 900, (t, k) => Math.max(1000 / hz, hot(t) * k * k), 0.1);
    assert.ok(log.length <= 12, `${hz} Hz: ${log.length} changes in a quarter of an hour: ${JSON.stringify(log)}`); assert.ok(g.scale >= 0.7 && g.scale <= 0.9, String(g.scale)); assert.ok(g.stuck < GOVERNOR.stuck, 'no simpler preset');
    let was = 1; for (const [t, k] of log) { assert.ok(was - k < 0.15, `${hz} Hz: from ${was} to ${k} at ${t} s`); was = k; }
    feed(g, 1800, () => 1000 / hz, 0.05); assert.equal(g.scale, 1, 'cool again');
  }
});
test('governor: levels that would not change the picture are left out', () => {
  assert.deepEqual(usefulLevels('high', 1920, 1080, 1), [1, 0.9, 0.8, 0.7, 0.6]); assert.equal(usefulLevels('low', 1920, 1080, 1).length, 4);
  for (const q of ORDER) for (const [w, h] of [[2560, 1440], [3840, 2160]]) assert.ok(usefulLevels(q, w, h, 1).length >= 4, `${q} ${w}x${h}: ${usefulLevels(q, w, h, 1)}`);   // the letters are bigger there, so the floor is lower
  for (const q of ORDER) for (const d of [1, 2]) for (const [w, h] of [[1920, 1080], [1280, 720], [1024, 640]]) for (const k of GOVERNOR.levels) assert.ok(pixelRatio(q, w, h, d, k) >= Math.min(MIN_RATIO, pixelRatio(q, w, h, d, 1)), 'nothing changes up to 1080');
  const g = new Governor(); assert.equal(g.fit([1]), false); const r = runGovernor(g, 60, { gpu: 40 }); assert.equal(r.changes, 0); assert.ok(g.frame && g.scale === 1);
  const h = new Governor(); runGovernor(h, 5, { gpu: 40 }); assert.equal(h.scale, 0.6); assert.equal(h.fit([1, 0.8]), true); assert.equal(h.scale, 0.8); assert.equal(h.fit([1, 0.9, 0.8, 0.7]), false); assert.equal(h.scale, 0.8);
});
test('a learned preset comes back for the same graphics card only', () => {
  const m = new Map(), s = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }, day = 864e5, at = (gpu, now) => new AutoPreset(gpu, 'high', { storage: s, now: () => now }).preset; assert.equal(at('A', 0), 'high', 'a guess'); assert.ok(rememberPreset('A', 'medium', 0, s)); assert.equal(at('A', day), 'medium'); assert.equal(at('B', day), 'high'); assert.equal(at('A', 40 * day), 'high');
  for (const [k] of m) for (const bad of ['', '{', 'null', '{"gpu":"A","preset":"nonsense","at":0}']) { m.set(k, bad); assert.equal(at('A', 0), 'high'); } assert.equal(rememberPreset('A', 'low', 0, null), false);
});
/** Runs of a machine with a preset it can hold: `can` is the best one, or a function of the run number. */
function career(auto, can, runs, { climb = true } = {}) {
  const log = []; for (let i = 0; i < runs; i++) { const top = ORDER.indexOf(typeof can === 'function' ? can(i) : can), over = ORDER.indexOf(auto.preset) > top; log.push(auto.preset); auto.ran({ run: { time: 60, worst: over ? 3 : 0, rough: over ? 20 : 0, cpu: 8 }, stuck: over ? 5 : 0 }); auto.next({ climb }); } return log;
}
test('Auto: down at once, up after three easy runs, and after a failure ever more rarely', () => {
  const s = storage(), one = () => new AutoPreset('Card', 'high', { storage: s, now: () => 0 }); let a = one(); assert.equal(a.preset, 'high');
  // Once on battery it fell to low; since then the machine is fine again. Every run is another visit.
  assert.deepEqual(career(a, (i) => (i < 2 ? 'low' : 'high'), 3), ['high', 'medium', 'low']); assert.equal(one().preset, 'low'); const up = []; for (let i = 0; i < 40; i++) { a = one(); up.push(career(a, 'high', 1)[0]); } assert.equal(a.preset, 'low', 'a try that nobody has flown yet is not remembered');
  a = one(); const log = career(a, 'high', 40); assert.equal(log.at(-1), 'high', String(log)); assert.ok(log.indexOf('high') - log.indexOf('medium') > LEARNED.calm, 'medium has to pass first'); assert.ok(!log.includes('ultra'));
  // A machine that holds medium and not high.
  const b = new AutoPreset('B', 'medium', { storage: storage(), now: () => 0 }), L = career(b, 'medium', 400), tries = L.map((q, i) => (q === 'high' ? i : -1)).filter((i) => i >= 0); assert.ok(tries.length >= 2 && tries.length <= 8, String(tries)); assert.equal(tries[0], LEARNED.calm); for (let i = 1; i < tries.length; i++) assert.ok(tries[i] - tries[i - 1] > (i < 5 ? tries[i - 1] - (tries[i - 2] ?? 0) : 3), String(tries)); assert.ok(tries[1] - tries[0] >= 3);
  assert.ok(career(new AutoPreset('C', 'medium', { storage: storage() }), 'high', 20, { climb: false }).every((q) => q === 'medium'), 'never on a quick restart'); assert.ok(career(new AutoPreset('SwiftShader', 'low', { storage: storage() }), 'high', 20).every((q) => q === 'low'));
  const d = new AutoPreset('D', 'high', { storage: s, now: () => 0 }); career(d, 'low', 3); assert.equal(d.preset, 'low'); assert.ok(s.getItem(LEARNED.key)); d.forget(); assert.equal(d.preset, 'high'); assert.equal(s.getItem(LEARNED.key), null); assert.equal(new AutoPreset('D', 'high', { storage: null }).preset, 'high'); new AutoPreset('D', 'high', { storage: null }).ran({ run: { time: 60, worst: 0, rough: 0, cpu: 0 }, stuck: 0 });
  const g = new Governor(); g.startRun(); runGovernor(g, 30, { gpu: 40 }); assert.ok(g.run.time > 20 && g.run.worst > 1 && g.run.rough > 0.5, JSON.stringify(g.run)); const h = new Governor(); h.startRun(); runGovernor(h, 30, { gpu: 5 }); assert.deepEqual([h.run.worst, h.run.rough], [0, 0]); assert.ok(h.run.cpu / h.run.time < 0.2);
});
test('driver names', () => { assert.equal(presetFromName('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)'), 'low'); assert.equal(presetFromName('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)'), 'high'); assert.equal(presetFromName('ANGLE (Intel, Intel(R) UHD Graphics 620)'), 'medium'); assert.equal(presetFromName(''), null); });

// ------------------------------------------------------------------------------------------------ input
const run = (i, s, c = createControls(), st = createState()) => { for (let k = 0; k < Math.round(s / DT); k++) i.step(DT, c, st); return c; };
test('keys are shaped exactly as the sim was tuned for', () => {
  let a = 0, b = 0; for (const [dir, n] of [[1, 30], [0, 10], [-1, 50], [1, 60], [0, 40]]) for (let k = 0; k < n; k++) { a = shapeKey(a, dir, DT); b = pilotKey(b, dir, DT); assert.equal(a, b); }
  assert.equal(INPUT.bite, KEYS.start);
});
test('a tap shorter than a frame still moves the stick, always by the same amount', () => {
  const sum = (hold) => { const i = new Input(), c = createControls(), s = createState(); let t = 0; i.press('ArrowDown'); if (!hold) i.release('ArrowDown'); for (let k = 0; k < 60; k++) { if (k * DT >= hold && hold) i.release('ArrowDown'); i.step(DT, c, s); t += c.pitch * DT; } return t; };
  assert.ok(sum(0) > 0.01); assert.ok(Math.abs(sum(0) - sum(0.02)) < 0.004); assert.ok(sum(0.3) > sum(0) * 5);
});
test('directions, last key wins, invert, both sets of keys', () => {
  const i = new Input(); i.press('ArrowLeft'); assert.ok(run(i, 0.5).roll < -0.99); i.press('ArrowRight'); assert.ok(run(i, 0.5).roll > 0.99); i.release('ArrowRight'); assert.ok(run(i, 0.5).roll < -0.99); i.release('ArrowLeft'); assert.equal(run(i, 0.5).roll, 0);
  i.press('KeyS'); assert.ok(run(i, 0.5).pitch > 0.99); i.invert = true; assert.ok(run(i, 0.5).pitch < -0.99);
});
test('losing focus lets go of everything', () => { const i = new Input(); i.press('ArrowUp'); i.press('KeyB'); i.press('KeyX'); run(i, 0.3); i.releaseAll(); const c = run(i, 0.02); assert.equal(c.pitch, 0); assert.equal(c.brake, 0); assert.equal(c.yaw, 0); });
test('the speedbrake is taken over from where the computer had it', () => {
  const i = new Input(), c = createControls(), s = createState(); s.speedbrakeCmd = 0.42; i.press('KeyE'); i.release('KeyE'); run(i, 0.2, c, s); assert.equal(c.speedbrakeAuto, false); assert.ok(Math.abs(c.speedbrake - 0.52) < 1e-9, String(c.speedbrake));
  i.press('KeyE'); run(i, 1.2, c, s); assert.equal(c.speedbrake, 1); i.release('KeyE'); i.press('KeyQ'); run(i, 3, c, s); assert.equal(c.speedbrake, 0);
});
test('gamepad: deadzone, expo, hot plug, menu repeat, held Back', () => {
  const o = {}; assert.deepEqual(shapePad(0.1, 0.05, o), { x: 0, y: 0 }); shapePad(1, 0, o); assert.ok(o.x > 0.98); shapePad(0.5, 0, o); assert.ok(o.x > 0.25 && o.x < 0.45);
  const pad = (axes = [0, 0, 0, 0], on = []) => [gamepad({ axes, on })];
  const i = new Input(), got = [], act = (a, d) => got.push(d ? `${a}:${d}` : a), poll = (p, s) => { for (let t = 0; t < s; t += 1 / 60) i.pollPad(1 / 60, act, p); };
  poll(pad([0, 0, 0, 0], [0]), 0.1); assert.deepEqual(got, [], 'plugged in with a button down is not a press');
  const w = new Input(), first = []; w.pollPad(1 / 60, (x, d) => first.push(d ? `${x}:${d}` : x), pad([0, 0, 0, 0], [13])); assert.ok(first.includes('nav:down'), 'the cross is: the browser shows a gamepad only once something on it is pressed');
  poll(pad(), 0.05); poll(pad([0, 0, 0, 0], [0]), 0.3); assert.deepEqual(got, ['padReady', 'padA']); got.length = 0;
  poll(pad(), 0.05); poll(pad([0, 1, 0, 0]), 1.0); assert.ok(got.filter((g) => g === 'nav:down').length >= 5); got.length = 0; const c = run(i, 0.02); assert.ok(c.pitch > 0.9, 'stick back raises the nose');
  poll(pad([0, 0, 0, 0], [8]), 0.3); poll(pad(), 0.1); assert.ok(!got.includes('restart')); poll(pad([0, 0, 0, 0], [8]), 2); assert.equal(got.filter((g) => g === 'restart').length, 1);
  poll([null], 0.05); assert.ok(got.includes('padLost')); assert.equal(run(i, 0.02).pitch, 0);
});
test('several gamepads: the one that is touched flies, none by being there', () => {
  const i = new Input(), got = [], act = (a, d) => got.push(d ? `${a}:${d}` : a), poll = (...p) => { for (let k = 0; k < 3; k++) i.pollPad(1 / 60, act, p); }, c = () => run(i, 0.02), P = (index, o) => gamepad({ index, ...o });
  poll(P(0)); poll(P(0, { axes: [0.8, 0, 0, 0] })); assert.ok(c().roll > 0.5); assert.deepEqual(got.filter((x) => x === 'padReady'), ['padReady']);
  poll(P(0, { axes: [0.8, 0, 0, 0] }), P(1, { axes: [-1, 1, 0, 0], on: [0] })); assert.equal(i.padIndex, 0, 'a wheel that rests at its stop, plugged in'); assert.ok(c().roll > 0.5); poll(P(0, { axes: [0.8, 0, 0, 0] }), P(1, { axes: [0, 0.2, 0, 0] })); assert.equal(i.padIndex, 0);
  got.length = 0; poll(P(0, { axes: [0.8, 0, 0, 0] }), null); assert.equal(i.padIndex, 0); assert.deepEqual(got, [], 'the other one goes: nobody cares'); poll(P(0), P(1)); poll(P(0), P(1, { on: [2] })); assert.equal(i.padIndex, 1); assert.ok(got.includes('chute'), 'and its first press counts');
  // Both held over: no fight, the last one that moved keeps her.
  poll(P(0, { axes: [-0.9, 0, 0, 0] }), P(1)); poll(P(0, { axes: [-0.9, 0, 0, 0] }), P(1, { axes: [0.9, 0, 0, 0] })); const at = []; for (let k = 0; k < 6; k++) { i.pollPad(1 / 60, act, [P(0, { axes: [-0.9, 0, 0, 0] }), P(1, { axes: [0.9, 0, 0, 0] })]); at.push(i.padIndex); } assert.deepEqual(new Set(at), new Set([1]));
  got.length = 0; poll(null, null); assert.deepEqual(got, ['padLost']); assert.equal(c().roll, 0); assert.equal(i.device, 'keys');
  // Not in use any more: the keyboard flies.
  const j = new Input(), g2 = []; const p2 = (...p) => j.pollPad(1 / 60, (a) => g2.push(a), p); p2(P(0)); p2(P(0, { on: [0] })); p2(P(0)); j.press('ArrowLeft'); p2(null); assert.ok(!g2.includes('padLost'));
});
test('a joystick with four buttons that does not say how it is laid out: stick, confirm and back, nothing by guesswork', () => {
  const i = new Input(), got = [], act = (a) => got.push(a), J = (o) => gamepad({ mapping: '', buttons: 4, ...o }), poll = (o) => { for (let k = 0; k < 2; k++) i.pollPad(1 / 60, act, [J(o)]); };
  poll({ axes: [0, 0, -1, 1, 1, 1] }); poll({ axes: [0, 0.9, -1, 1, 1, 1] }); const c = run(i, 0.02); assert.ok(c.pitch > 0.6 && c.yaw === 0 && c.brake === 0 && i.pad.less === 0 && i.pad.more === 0); poll({}); got.length = 0; poll({ on: [0] }); poll({}); poll({ on: [1] }); assert.deepEqual(got, ['padA', 'padB']); poll({}); poll({ on: [2, 3] }); assert.deepEqual(got, ['padA', 'padB']);
});
test('either trigger is a brake on the ground, and neither shuts the boards there', () => {
  for (const b of [6, 7]) { const i = new Input(), s = createState(), c = createControls(); s.speedbrakeCmd = 0.5; i.pollPad(1 / 60, () => {}, [gamepad()]); i.pollPad(1 / 60, () => {}, [gamepad({ values: { [b]: 0.8 } })]); s.wowMain = true; run(i, 0.3, c, s); assert.ok(Math.abs(c.brake - 0.8) < 1e-9); assert.equal(c.speedbrakeAuto, true); s.wowMain = false; run(i, 0.3, c, s); assert.equal(c.brake, 0); assert.equal(c.speedbrakeAuto, true, 'a skip with the foot on the pedal');
    i.pollPad(1 / 60, () => {}, [gamepad()]); i.pollPad(1 / 60, () => {}, [gamepad({ values: { [b]: 0.8 } })]); run(i, 0.3, c, s); assert.equal(c.speedbrakeAuto, false); assert.ok(b === 6 ? c.speedbrake < 0.5 : c.speedbrake > 0.5); }
});
test('a finger that rests on a trigger leaves the boards to the computer, a pull takes them, and only one that began in this run', () => {
  for (const b of [6, 7]) {
    const i = new Input(), s = createState(), c = createControls(), at = (v, t = 0.4) => { i.pollPad(1 / 60, () => {}, [gamepad({ values: { [b]: v } })]); run(i, t, c, s); return c.speedbrakeAuto; }; s.speedbrakeCmd = 0.5;
    at(0); i.pollPad(1 / 60, () => {}, [gamepad({ on: [3] })]); i.startRun(); at(0);
    for (const v of [0.1, 0.15, 0.2, 0.25, 0.29]) assert.equal(at(v, 5), true, `${v}`); assert.equal(at(0.4), false); assert.ok(b === 6 ? c.speedbrake < 0.5 : c.speedbrake > 0.5);
    // Once they are the pilot's, a light touch is a slow one.
    c.speedbrake = 0.5; at(0); at(0.2, 0.5); assert.ok(Math.abs(c.speedbrake - 0.5) > 0.1); at(0);
    // Held since the last run, or since the card.
    c.speedbrakeAuto = true; at(0.9); c.speedbrakeAuto = true; i.startRun(); assert.equal(at(0.9, 3), true); assert.equal(at(0.35, 1), true); assert.equal(at(0.05), true); assert.equal(at(0.9), false);
  }
});
test('a gamepad that vanishes from the list: the stick goes back to the middle, once a pause, never an exception', () => {
  for (const after of [[], [null], null, undefined, [gamepad({ index: 0, id: 'other' })]]) {
    const i = new Input(), got = [], act = (a) => got.push(a), at = after?.[0] ? 1 : 0, held = gamepad({ index: at, axes: [0.8, 0.9, 0, 0], values: { 7: 0.6 } }), rest = at ? [after[0]] : []; let list = [...rest, gamepad({ index: at })];
    Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => list }, configurable: true }); const poll = (n = 1) => { for (let k = 0; k < n; k++) i.pollPad(1 / 60, act); };
    poll(3); list = [...rest, held]; poll(3); assert.ok(run(i, 0.02).pitch > 0.5); got.length = 0; list = after; poll(600); assert.deepEqual(got, ['padLost'], JSON.stringify(after)); const c = run(i, 0.02); assert.deepEqual([c.pitch, c.roll, c.yaw, c.brake, i.pad.more], [0, 0, 0, 0, 0]); assert.equal(i.device, 'keys');
    list = [...rest, gamepad({ index: at })]; poll(70); list = [...rest, held]; poll(3); assert.ok(run(i, 0.02).pitch > 0.5, 'and it may come back');
  }
});
test('a page that may not ask for gamepads asks once, and the keyboard flies', () => {
  let asked = 0, name = 'SecurityError'; Object.defineProperty(globalThis, 'navigator', { value: { getGamepads() { asked++; throw Object.assign(new Error('policy'), { name }); } }, configurable: true });
  const i = new Input(); for (let k = 0; k < 600; k++) i.pollPad(1 / 60, () => assert.fail()); assert.equal(asked, 1); i.press('ArrowDown'); assert.ok(run(i, 0.5).pitch > 0.99);
  name = 'TypeError'; asked = 0; const j = new Input(); for (let k = 0; k < 600; k++) j.pollPad(1 / 60, () => assert.fail()); assert.ok(asked > 5 && asked < 12, 'anything else may pass');
});
test('L3 is the clock, and the stick that is inverted is not the keyboard', () => {
  const i = new Input(), got = [], act = (a) => got.push(a); i.pollPad(1 / 60, act, [gamepad()]); i.pollPad(1 / 60, act, [gamepad({ on: [10] })]); assert.ok(got.includes('time'));
  i.pollPad(1 / 60, act, [gamepad({ axes: [0, 1, 0, 0] })]); assert.ok(run(i, 0.02).pitch > 0.9); i.invertStick = true; assert.ok(run(i, 0.02).pitch < -0.9); i.pollPad(1 / 60, act, [gamepad()]); i.press('ArrowDown'); assert.ok(run(i, 0.5).pitch > 0.9, 'keys have a setting of their own'); i.release('ArrowDown'); run(i, 0.5);
  i.mouseStick = true; i.setMouse(640, 360, 1280, 720); i.setMouse(640, 420, 1280, 720); i.setMouse(640, 360, 1280, 720); i.setMouse(640, 719, 1280, 720); assert.equal(run(i, 0.05).pitch, -1); assert.equal(i.stick.y, 1, 'the gauge shows the hand'); i.invertStick = undefined; assert.equal(run(i, 0.05).pitch, 1);
});
test('rumble: only for the gamepad that flies, and never a crash', () => {
  const i = new Input(), got = [], v = { playEffect: (k, o) => { got.push([k, o.duration]); return Promise.reject(new Error('x')); } }; assert.equal(i.rumble(1, 1, 100), false); i.pollPad(1 / 60, () => {}, [gamepad({ vibrationActuator: v })]); assert.equal(i.rumble(1, 1, 100), false); i.pollPad(1 / 60, () => {}, [gamepad({ vibrationActuator: v, on: [0] })]); assert.equal(i.rumble(2, 1, 100), true); assert.deepEqual(got, [['dual-rumble', 100]]);
  i.pollPad(1 / 60, () => {}, [gamepad()]); assert.equal(i.rumble(1, 1, 100), false); i.pollPad(1 / 60, () => {}, [gamepad({ vibrationActuator: { playEffect() { throw new Error('no'); } } })]); assert.equal(i.rumble(1, 1, 1), false);
});
test('mouse stick: neutral where it starts, edges are full, keys take over one axis at a time', () => {
  const i = new Input(); i.mouseStick = true; i.setMouse(640, 360, 1280, 720); assert.equal(run(i, 0.05).pitch, 0); i.setMouse(640, 719, 1280, 720); assert.equal(run(i, 0.05).pitch, 1); assert.equal(i.device, 'mouse');
  i.press('ArrowLeft'); let c = run(i, 0.4); assert.ok(c.roll < -0.9 && c.pitch === 1, 'a roll key leaves the pull alone'); assert.equal(i.device, 'keys'); i.release('ArrowLeft'); c = run(i, 0.4); assert.deepEqual([c.roll, c.pitch], [0, 1]); i.press('ArrowUp'); assert.ok(run(i, 0.4).pitch < -0.9);
  // From 50 px beside an edge, and from the very corner.
  for (const [x, y] of [[1230, 50], [50, 670], [1279, 719], [0, 0], [640, 360]]) { const j = new Input(); j.mouseStick = true; j.setMouse(300, 300, 1280, 720); j.setMouse(x, y, 1280, 720); j.centreMouse(); assert.deepEqual([j.mouse.x, j.mouse.y], [0, 0]); j.setMouse(640, 360, 1280, 720); for (const [ex, ey, k, v] of [[1280, 360, 'x', 1], [0, 360, 'x', -1], [640, 720, 'y', 1], [640, 0, 'y', -1]]) { j.setMouse(ex, ey, 1280, 720); assert.equal(j.mouse[k], v, `${x},${y} to ${ex},${ey}`); } }
});
test('mouse stick without a lock: a nudge is the same on both sides wherever it started, the edge is full, and it never turns back', () => {
  const reach = 720 * INPUT.mouseRange;
  for (const side of [48, 60, 90, 120, 200, 259, 400]) {
    for (const d of [1, 2, 4, side / 20, side / 10]) { const a = part(d, reach, 5000, side), b = -part(-d, reach, 5000, side); assert.ok(Math.abs(a - b) <= 0.05 * b, `${d} px of ${side}: ${a} and ${b}`); assert.equal(part(-d, reach, side, 5000), -a); }
    assert.equal(part(side, reach, 0, side), Math.min(1, Math.max(1, side / reach))); assert.equal(part(side * 3, reach, 0, side), 1); let last = -2; for (let d = -side; d <= side; d += 0.5) { const v = part(d, reach, side, side); assert.ok(v > last || Math.abs(v) === 1, `${d} of ${side}`); last = v; }
  }
  assert.equal(part(0, reach, 0, 0), 0); for (const d of [1, -1]) assert.equal(Math.abs(part(d, reach, 0, 0)), 1);
  // The way it is felt: in the lower part of the window.
  const i = new Input(); i.mouseStick = true; i.setMouse(640, 500, 1280, 720); i.setMouse(640, 600, 1280, 720); i.centreMouse(); const at = (dy) => { i.setMouse(640, 600 + dy, 1280, 720); return run(i, 0.05).pitch; }; for (const d of [10, 14, 18]) { const down = at(d), up = at(-d); assert.ok(down > 0.005 && Math.abs(down + up) <= 0.05 * down, `${d}: ${down} ${up}`); } assert.equal(at(120), 1); assert.equal(at(-600), -1);
});
test('a bumped mouse does not fly while a gamepad does, a moved one does', () => {
  const i = new Input(), poll = (axes) => i.pollPad(1 / 60, () => {}, [gamepad({ axes })]); i.mouseStick = true; i.setMouse(640, 360, 1280, 720); i.setMouse(700, 360, 1280, 720); poll([0, 0, 0, 0]); poll([0.6, 0, 0, 0]); assert.equal(i.device, 'pad'); const r = run(i, 0.05).roll;
  i.setMouse(710, 360, 1280, 720); assert.equal(run(i, 0.05).roll, r, '10 px'); assert.equal(i.device, 'pad'); assert.equal(i.mouseActs, false); poll([0, 0, 0, 0]); assert.equal(run(i, 0.05).roll, 0); i.setMouse(740, 360, 1280, 720); assert.equal(i.device, 'mouse'); assert.equal(run(i, 0.05).roll, 0, 'it starts from the middle'); i.setMouse(800, 360, 1280, 720); assert.ok(run(i, 0.05).roll > 0.15); assert.equal(i.mouseActs, true);
});
test('only the first press of a stick key says that the keyboard flies', () => {
  const i = new Input(); const poll = (axes) => i.pollPad(1 / 60, () => {}, [gamepad({ axes })]); poll([0, 0, 0, 0]); poll([0.6, 0, 0, 0]); poll([0, 0, 0, 0]); for (const k of ['KeyB', 'KeyE', 'KeyZ']) i.press(k); i.press('ArrowDown', true); assert.equal(i.device, 'pad'); i.press('ArrowDown'); assert.equal(i.device, 'keys');
});
test('pointer lock: granted late, refused, given back, taken away', () => {
  const doc = target({ pointerLockElement: null, exitPointerLock() { doc.exits++; } }), log = []; doc.exits = 0; let asked = 0; const canvas = { requestPointerLock: () => { asked++; } }, set = (e) => { doc.pointerLockElement = e; doc.fire('pointerlockchange'); };
  const L = createMouseLock(canvas, { lost: () => log.push('lost'), refused: () => log.push('refused') }, doc); L.request(); set(canvas); assert.equal(L.on, true); L.request(); assert.equal(asked, 1, 'it has it'); set(null); assert.deepEqual(log, ['lost']);
  L.request(); set(canvas); L.release(); assert.equal(doc.exits, 1); L.request(); set(null); set(canvas); assert.deepEqual(log, ['lost'], 'paused and resumed before the browser had answered'); L.release(); set(null); assert.deepEqual(log, ['lost']); L.request(); L.release(); set(canvas); assert.equal(doc.exits, 3, 'too late: a card is up'); set(null); L.request(); doc.fire('pointerlockerror'); assert.deepEqual(log, ['lost', 'refused']); L.dispose(); assert.equal(doc.l.pointerlockchange.length, 0); createMouseLock({}, {}, doc).request();
});
test('the page: shortcuts stay shortcuts, scrolling keys are eaten, blur releases', () => {
  const win = target(), doc = target(), canvas = target(); doc.documentElement = target(); win.document = doc; win.innerWidth = 1280; win.innerHeight = 720;
  const i = new Input(), keys = []; let blurs = 0, used = false; const off = bindInput(canvas, i, { gesture() {}, key: (e) => { keys.push(e.code); return used; }, blur: () => blurs++ }, win);
  const ev = (code, o = {}) => { const e = { code, key: code, preventDefault() { this.defaultPrevented = true; }, defaultPrevented: false, ...o }; win.fire('keydown', e); return e; };
  assert.equal(ev('ArrowDown').defaultPrevented, true); assert.equal(i.direction('pitch'), 1); assert.equal(ev('Space').defaultPrevented, true); assert.equal(ev('F5').defaultPrevented, false); assert.equal(ev('KeyR', { ctrlKey: true }).defaultPrevented, false); assert.equal(i.direction('pitch'), 0);
  used = true; ev('ArrowUp'); assert.equal(i.direction('pitch'), 0, 'a key the menu used does not reach the stick'); used = false; ev('ArrowUp', { repeat: true }); assert.equal(i.direction('pitch'), -1, 'still held after the card closed');
  win.fire('blur', {}); assert.equal(blurs, 1); assert.equal(i.direction('pitch'), 0); off(); assert.ok(Object.values(win.l).every((x) => x.length === 0)); assert.ok(TAPS.Space === 'chute');
});
test('a finger that brushes Ctrl or Alt does not drop the pull, a shortcut and lost focus do', () => {
  const win = target(), doc = target(), canvas = target(); doc.documentElement = target(); win.document = doc; const i = new Input(); let flying = true; bindInput(canvas, i, { gesture() {}, key: () => false, blur() {}, flying: () => flying }, win);
  const ev = (t, code, o = {}) => { const e = { code, key: code, preventDefault() { this.prevented = true; }, ...o }; win.fire(t, e); return e; }, held = () => i.direction('pitch'); ev('keydown', 'ArrowDown');
  for (const [code, key, flag] of [['ControlLeft', 'Control', 'ctrlKey'], ['AltLeft', 'Alt', 'altKey'], ['AltRight', 'AltGraph', 'altKey']]) { const e = ev('keydown', code, { key, [flag]: true }); assert.equal(held(), 1); assert.equal(!!e.prevented, key !== 'Control', 'Alt alone would open the menu of the browser'); ev('keydown', 'ArrowDown', { [flag]: true, repeat: true }); assert.equal(held(), 1); ev('keydown', 'ArrowRight', { [flag]: true }); assert.equal(i.direction('roll'), 1, 'and another stick key works meanwhile'); ev('keyup', 'ArrowRight', { [flag]: true }); ev('keyup', code, { key }); assert.equal(held(), 1); }
  const e = ev('keydown', 'KeyT', { ctrlKey: true }); assert.equal(held(), 0, 'Ctrl+T'); assert.ok(!e.prevented); ev('keydown', 'ArrowDown'); ev('keydown', 'MetaLeft', { key: 'Meta', metaKey: true }); assert.equal(held(), 0, 'the system swallows what follows'); ev('keydown', 'ArrowDown'); win.fire('blur'); assert.equal(held(), 0);
  flying = false; ev('keydown', 'ArrowDown'); assert.ok(!ev('keydown', 'ArrowLeft', { altKey: true }).prevented, 'on a card Alt+Left is the browser\u2019s'); assert.equal(held(), 0);
});
