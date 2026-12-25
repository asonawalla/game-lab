// The app as a machine: every verb at every moment, with a mocked page and graphics card (core.fixtures.mjs) and real flights.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bootApp, pad, storage } from './core.fixtures.mjs';
import { APP } from '../src/game/app.js';
import { SAY, button } from '../src/game/say.js';
import { MENUMAP } from '../src/game/menumap.js';
import { PORTRAIT } from '../src/game/portrait.js';
import { CAM } from '../src/game/cameras.js';
import { RUN } from '../src/game/session.js';
import { createFreeFlight, flownFrom, fullMission, missionById, startOf } from '../src/game/missions.js';
import { dailyMission } from '../src/game/daily.js';
import { PHASE, EV } from '../src/shared/state.js';
import { packGhost } from '../src/game/replay.js';

const FLARE = missionById('drill-flare'), LONG = missionById('sts-135');
const app = (o, fn) => { const T = bootApp(o); try { return fn(T); } finally { T.done(); } };

// ------------------------------------------------------------------------------------------------ CORE-1: nobody is left without a page
const BUTTONS = [0, 1, 2, 3, 4, 5, 8, 9, 10, 12, 13, 14, 15];
const inMode = {
  flying: (T) => { T.fly(FLARE); T.frame(30); }, paused: (T) => { T.fly(FLARE); T.frame(30); T.app.pause(); T.frame(); },
  replay: (T) => { T.fly(FLARE); T.frame(60 * 9); T.end('landed', 640); T.app.startReplay(); T.until(() => T.app.mode === 'replay'); T.frame(5); },
  landing: (T) => { T.fly(FLARE); T.frame(60); T.end('landed', 640); T.frame(5); },
};
const shake = {
  'the driver comes back': (T) => { T.canvas.fire('webglcontextlost', { preventDefault() {} }); T.frame(3); T.canvas.fire('webglcontextrestored'); },
  'another preset': (T) => { T.ui.actions.setting('quality', T.app.progress.setSetting('quality', 'low')); ({ paused: () => T.app.resume(), result: () => T.app.startReplay(), replay: () => T.app.restart(), flying: () => T.app.restart() })[T.app.mode](); },
};
for (const from of Object.keys(inMode)) for (const how of Object.keys(shake)) {
  test(`gamepad and keys during a rebuild, ${from}, ${how}: always a page or a flight at the end`, () => {
    for (const b of BUTTONS) for (const [wait, times] of [[0, 8], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 2], [8, 1]]) app({ slices: 6 }, (T) => {
      inMode[from](T); T.press(); shake[how](T); T.frame(wait);
      for (let i = 0; i < times * 2; i++) { T.pads = [pad({ on: i % 2 ? [] : [b] })]; T.frame(); }
      T.pads = [pad()]; T.frame(80); const what = `button ${b}, ${times} times from frame ${wait}: ${T.app.mode}, page ${T.ui.screen}, loading ${!!T.app.loading}`; assert.ok(T.sound, what);
      // and it goes on from there
      const was = `${T.app.mode} ${T.ui.screen}`; if (b % 2) T.key('Escape'); else T.press(9); T.frame(60); assert.ok(T.sound, `${what}, after Esc or Start: ${T.app.mode} ${T.ui.screen}`); if (!was.startsWith('menu')) assert.notEqual(`${T.app.mode} ${T.ui.screen} ${T.app.session?.attempt}`, was, `${what}: Esc or Start does nothing`);
    });
  });
}
test('a pause that has lost its page gets it back', () => app({}, (T) => { T.fly(FLARE); T.app.pause(); T.ui.hide(); T.frame(3); assert.equal(T.ui.screen, 'pause'); }));

// ------------------------------------------------------------------------------------------------ CORE-2: the mouse
const move = (T, x, y, e = {}) => T.win.fire('pointermove', { clientX: x, clientY: y, movementX: 0, movementY: 0, pointerType: 'mouse', ...e });
const stick = (T) => { T.frame(25); /* the clock stands still for a moment after a pause */ const c = T.app.session.controls; return [Math.round(c.roll * 100) / 100, Math.round(c.pitch * 100) / 100]; };
test('mouse without a lock: neutral wherever the pointer is, at the start and after a pause; every edge is full deflection; leaving the window changes nothing', () => {
  for (const [x, y] of [[1230, 670], [640, 360], [50, 50], [1279, 0], [3, 400]]) app({ settings: { mouseStick: true }, lock: 'refuse' }, (T) => {
    move(T, 400, 300); move(T, x, y); T.fly(FLARE); assert.deepEqual(stick(T), [0, 0], `start at ${x},${y}`);
    move(T, 640, 360); for (const [ex, ey, r, p] of [[1280, null, 1, null], [0, null, -1, null], [null, 720, null, 1], [null, 0, null, -1]]) { move(T, ex ?? 640, ey ?? 360); const s = stick(T); if (r !== null) assert.equal(s[0], r, `from ${x},${y} to ${ex}`); else assert.equal(s[1], p, `from ${x},${y} to ${ey}`); }
    move(T, 900, 719); const held = stick(T); T.doc.documentElement.fire('pointerleave'); T.frame(40); assert.deepEqual(stick(T), held, 'out of the window: the stick stays'); assert.notDeepEqual(held, [0, 0]);
    T.app.pause(); T.frame(5); move(T, 700, 500); T.app.resume(); assert.deepEqual(stick(T), [0, 0], 'after a pause');
    move(T, 640, 340); T.win.fire('pointerdown', { button: 2, target: T.canvas, pointerId: 1 }); assert.deepEqual(stick(T), [0, 0]); move(T, 500, 300); T.win.fire('pointerup', { button: 2 }); assert.deepEqual(stick(T), [0, 0], 'the right button is the new middle'); move(T, 600, 300); assert.ok(stick(T)[0] > 0.2);
  });
});
test('mouse with a lock: movement adds up, nothing springs back, and letting go of it is a pause that says so', () => app({ settings: { mouseStick: true }, lock: 'give' }, (T) => {
  move(T, 1200, 700); T.fly(FLARE); assert.equal(T.doc.pointerLockElement, T.canvas); assert.deepEqual(stick(T), [0, 0]);
  move(T, 1200, 700, { movementX: 0, movementY: 100 }); const a = stick(T); assert.ok(a[1] > 0.3 && a[0] === 0, String(a)); T.frame(60); assert.deepEqual(stick(T), a); for (let i = 0; i < 9; i++) move(T, 1200, 700, { movementY: 100 }); assert.equal(stick(T)[1], 1); move(T, 1200, 700, { movementY: -80 }); assert.ok(stick(T)[1] < 0.9, 'no lost travel beyond the stop');
  assert.ok(T.ui.info.stick, 'the gauge is on'); T.doc.pointerLockElement = null; T.doc.fire('pointerlockchange'); T.frame(); assert.equal(T.app.mode, 'paused'); assert.equal(T.ui.screen, 'pause');
  T.app.resume(); T.frame(2); assert.equal(T.app.mode, 'flying'); assert.equal(T.doc.pointerLockElement, T.canvas); assert.deepEqual(stick(T), [0, 0]); T.app.pause(); assert.equal(T.doc.pointerLockElement, null, 'a page needs a pointer'); T.frame(3); assert.equal(T.app.mode, 'paused');
}));
test('without the setting nobody touches the pointer', () => app({ lock: 'give' }, (T) => { move(T, 1200, 700); T.fly(FLARE); assert.equal(T.canvas.locks, 0); move(T, 100, 100); assert.deepEqual(stick(T), [0, 0]); }));

// ------------------------------------------------------------------------------------------------ CORE-4, 5: gamepads in the app
test('the gamepad in use disconnects: a pause that says why; another one does not matter', () => app({}, (T) => {
  T.fly(FLARE); T.pads = [pad(), pad({ index: 1 })]; T.frame(3); T.pads = [pad({ axes: [0.7, 0, 0, 0] }), pad({ index: 1 })]; T.frame(3); assert.equal(T.app.input.device, 'pad'); assert.ok(T.ui.toasts.includes(SAY.padReady));
  T.pads = [pad(), null]; T.frame(3); assert.equal(T.app.mode, 'flying'); T.pads = [null, null]; T.frame(3); assert.equal(T.app.mode, 'paused'); assert.equal(T.ui.data.reason, SAY.padLost);
}));
test('replay on a gamepad: bumpers and stick seek, X stops, Y takes a picture, D-pad changes the view, A plays and pauses, B goes back', () => app({}, (T) => {
  inMode.replay(T); const P = T.app.replay.play; T.press(); const t0 = P.t; T.press(4); assert.ok(P.t < t0 - APP.scrub + 0.2 || P.t < 0.2); P.seek(0.5); T.press(5); assert.ok(P.t > Math.min(P.duration - 0.1, 0.5 + APP.scrub - 0.2), String(P.t));
  T.press(2); assert.equal(T.app.replay.paused, true); assert.equal(T.ui.data.paused, true, 'the strip shows the other icon'); T.press(2); assert.equal(T.app.replay.paused, false); assert.equal(T.ui.data.paused, false); T.press(3); assert.equal(T.stage.snaps, 1); T.press(13); assert.equal(T.app.replay.view, 'chase'); assert.equal(T.app.replay.auto, false);
  T.press(0); assert.equal(T.app.replay.paused, true); T.press(0); assert.equal(T.app.replay.paused, false); assert.equal(T.app.mode, 'replay'); T.press(1); assert.equal(T.app.mode, 'result');
}));
test('Commander opens and shuts the boards on the ground with Y, and the texts name the device', () => app({ settings: { assist: 'commander' } }, (T) => {
  const S = T.fly(FLARE); T.press(3); assert.ok(T.ui.toasts.at(-1).includes('LT and RT')); S.state.wowMain = true; S.sim.step = () => {}; T.press(3); assert.equal(S.controls.speedbrake, 1); T.press(3); assert.equal(S.controls.speedbrake, 0);
  S.state.t = 90; T.pads = [pad({ on: [8] })]; T.frame(50); assert.equal(T.ui.toasts.at(-1), SAY.restartAsk('pad'));
}));
test('rumble: scaled with the touchdown, and never for those who want it quiet', () => {
  for (const [settings, want] of [[{}, 1], [{ reducedMotion: 'on' }, 0], [{ cameraShake: 0 }, 0]]) app({ settings }, (T) => {
    const got = [], g = (axes) => pad({ axes, vibrationActuator: { playEffect: (kind, o) => { got.push({ ...o }); return Promise.resolve(); } } }), S = T.fly(FLARE); T.pads = [g([0, 0, 0, 0])]; T.frame(2); T.pads = [g([0.6, 0, 0, 0])]; T.frame(2);
    S.sim.emit(EV.TOUCHDOWN, { sink: 0.6, eas: 100, downrange: 700, lateral: 0, bounce: 0 }); T.frame(2); assert.equal(got.length > 0, !!want, JSON.stringify(settings)); if (!want) return;
    S.sim.emit(EV.TOUCHDOWN, { sink: 3, eas: 100, downrange: 700, lateral: 0, bounce: 1 }); T.frame(2); assert.ok(got.at(-1).strongMagnitude > got[0].strongMagnitude * 2); assert.ok(got.every((x) => x.duration <= 260));
  });
});

// ------------------------------------------------------------------------------------------------ CORE-6, 16: time
test('whoever flew before, the end of a skip gives her to the pilot, and the run counts', () => app({}, (T) => {
  const S = T.fly(LONG); T.key('KeyL'); T.key('KeyL'); assert.equal(S.auto, true); T.key('KeyT'); T.frame(10); assert.equal(T.ui.info.skipping, true); assert.ok(T.ui.info.rate > 1); T.ui.toasts.length = 0;
  T.until(() => !S.skipping, 9000); assert.equal(S.auto, false); T.frame(); assert.deepEqual(T.ui.toasts, [SAY.youFly]); assert.deepEqual(T.said, ['yours']); assert.equal(T.ui.info.skipping, false); T.frame(40); assert.equal(T.ui.info.rate, 1); assert.equal(S.record.autopilotUsed, false);
}));
test('after a pause the message says who flies', () => app({}, (T) => {
  const S = T.fly(LONG); T.key('KeyT'); T.frame(20); T.app.pause(); T.ui.toasts.length = 0; T.app.resume(); assert.deepEqual([S.auto, T.ui.toasts], [false, [SAY.youFly]]);
  T.key('KeyL'); T.key('KeyL'); T.app.pause(); T.ui.toasts.length = 0; T.app.resume(); assert.deepEqual([S.auto, T.ui.toasts], [true, ['The computer is flying. Press L to take over.']]); T.key('KeyL'); T.app.pause(); T.ui.toasts.length = 0; T.app.resume(); assert.deepEqual([S.auto, T.ui.toasts], [false, []]);
}));
test('left to the computer: one warning before the run stops counting', () => app({}, (T) => {
  const S = T.fly(LONG); S.controls.autopilot = true; const say = 'Press L now, or this landing earns no stars.', heard = () => T.ui.toasts.filter((t) => t === say).length; T.until(() => S.state.mach < 1.11, 9000); assert.equal(heard(), 0); T.until(() => S.state.mach < 1.06, 9000); assert.equal(heard(), 1); assert.equal(S.record.autopilotUsed, false); T.until(() => S.state.mach < 0.98, 9000); assert.equal(heard(), 1);
}));
test('below Mach 1 the clock button means what it means above: the computer flies, four times as fast, and gives her back before the turn', () => app({}, (T) => {
  const S = T.fly(LONG); T.key('KeyT'); T.until(() => !S.skipping, 9000); assert.ok(S.state.mach > 1, 'Mach 1 itself is his'); T.until(() => S.state.mach < 0.99); assert.equal(S.state.phase, PHASE.TAEM); T.ui.toasts.length = 0; T.frame(30);
  T.key('KeyT'); T.frame(60); assert.equal(T.app.rate, 4); assert.equal(T.ui.info.skipping, true); assert.equal(S.auto, true);
  T.pads = [pad()]; T.frame(2); T.pads = [pad({ axes: [0.7, 0, 0, 0] })]; T.frame(4); assert.deepEqual([S.skipping, S.auto], [false, false], 'a hand on the stick'); T.pads = [pad()]; T.frame(60); assert.equal(T.app.rate, 1);
  T.key('KeyT'); T.until(() => !S.skipping, 9000); assert.equal(S.state.phase, PHASE.TAEM); assert.ok(S.sim.guid.tangentDist / S.state.gs > RUN.skipAhead - 1, 'time to look at the turn'); T.frame(60); assert.equal(T.app.rate, 1); assert.deepEqual([S.auto, S.record.autopilotUsed], [false, false]);
  T.key('KeyT'); T.frame(3); assert.equal(S.skipping, false); assert.equal(T.ui.toasts.at(-1), SAY.clockOver); assert.equal(S.record.autopilotUsed, false);
}));
const told = (T, re) => T.ui.toasts.filter((t) => re.test(t)).length, CLOCK = /skip ahead/;
/** Sixty miles out, and at Mach 1, in somebody's hands and without a word that is in the way. */
const toMach1 = (T) => { const S = T.fly(LONG); S.leg = null; S.controls.autopilot = true; T.until(() => S.state.mach < 1.02, 9000); S.controls.autopilot = false; return S; };
test('straight ahead below Mach 1 he says that the clock can run faster: once the bang is over, and never again to somebody who has used it', () => {
  const mem = storage(); app({ storage: mem }, (T) => {
    const S = toMach1(T); T.until(() => S.state.mach < 1); const t = S.state.t; T.until(() => told(T, CLOCK)); assert.ok(S.state.t - t > 6 && S.state.t - t < 8, `${S.state.t - t} s after Mach 1`);
    assert.equal(T.ui.toasts.at(-1), 'Press T to skip ahead.'); T.key('KeyT'); assert.equal(S.skipping, true); T.key('KeyT'); assert.equal(T.app.progress.data.seen.clock, true);
  });
  for (let i = 0; i < 2; i++) app({ storage: mem }, (T) => { T.app.progress.data.missions[LONG.id] = { ...T.app.progress.data.missions[LONG.id], long: 700, history: [] }; const S = toMach1(T); T.until(() => S.state.phase === PHASE.HAC, 9000); assert.equal(told(T, CLOCK), 0, 'after a reload as well'); });
});
test('and not to somebody who is in a steep bank, nor to somebody no runway is left for: it waits until she is level', () => {
  app({}, (T) => {
    const S = toMach1(T); T.until(() => S.state.mach < 1); const t = S.state.t; T.until(() => S.state.t > t + APP.quietAt - 2); T.key('KeyD', { hold: true }); T.until(() => S.state.t > t + APP.quietAt + 3); assert.ok(S.state.roll > APP.level, `banked by ${S.state.roll}`); assert.equal(told(T, CLOCK), 0);
    T.win.fire('keyup', { type: 'keyup', code: 'KeyD', key: 'KeyD', preventDefault() {} }); S.controls.autopilot = true; T.until(() => Math.abs(S.state.roll) < 0.03 && Math.abs(S.state.guid.bankCmd) < 0.03, 60 * 40); assert.equal(told(T, CLOCK), 0); S.controls.autopilot = false; T.frame(3); assert.equal(told(T, CLOCK), 1, 'level again, and still far from the turn');
  });
  app({}, (T) => { const S = toMach1(T); T.until(() => S.state.mach < 1); S.state.guid.lost = true; const t = S.state.t; T.until(() => S.state.t > t + 14); assert.equal(told(T, CLOCK), 0); });
});

test('no runway is left: how to begin again, once, in the words of the hands', () => {
  for (const [hands, say] of [['keys', 'The runway is out of reach. Press R twice to restart.'], ['pad', 'The runway is out of reach. Hold Back twice to restart.'], ['touch', 'The runway is out of reach. Open Pause to restart.']]) app(hands === 'touch' ? { phone: [951, 585] } : {}, (T) => {
    if (hands === 'pad') { T.pads = [pad()]; T.frame(70); T.press(5); } const S = T.fly(LONG); T.until(() => S.precious, 9000); T.ui.toasts.length = 0; S.state.guid.lost = true; T.frame(3); assert.equal(told(T, /to restart/), 1, hands); assert.equal(T.ui.toasts.find((t) => /to restart/.test(t)), say); T.frame(200); assert.equal(told(T, /to restart/), 1);
    if (hands === 'keys') { const n = S.attempt; T.key('KeyR'); assert.equal(T.app.session, S); T.key('KeyR'); T.until(() => T.app.mode === 'flying'); assert.equal(T.app.session.attempt, n + 1, 'and it is so'); }
  });
});
test('the lesson about the speedbrake needs no second voice that explains it', () => app({}, (T) => {
  const S = T.fly(missionById('drill-speed')); T.frame(60); T.key('KeyF'); T.frame(5); assert.equal(S.controls.speedbrakeAuto, false); assert.equal(told(T, /You control the speedbrake/), 0);
}));
test('the computer takes the speedbrake back in so many words', () => app({}, (T) => {
  const S = T.fly(LONG); T.frame(60); T.key('KeyF'); assert.equal(S.controls.speedbrakeAuto, false); T.frame(5); T.ui.toasts.length = 0; T.until(() => S.controls.speedbrakeAuto, 60 * 40); T.frame(2); assert.equal(told(T, /^The computer controls the speedbrake\.$/), 1); T.frame(300); assert.equal(told(T, /speedbrake/i), 1);
}));
test('the pause asks before it throws a long flight away: precious() knows which one that is', () => app({}, (T) => {
  const A = T.ui.actions, S = T.fly(LONG); T.frame(600); assert.equal(A.precious(), false, 'ten seconds'); T.app.pause(); assert.equal(A.precious(), false); T.app.resume(); T.until(() => S.state.t > 120, 9000); assert.equal(A.precious(), false, 'nobody asks a page that is not there'); T.app.pause(); assert.equal(A.precious(), true); T.app.resume(); T.frame(60); T.end('landed', 700); assert.equal(T.app.mode, 'result'); assert.equal(A.precious(), false);
}));
test('the bar of a replay knows its view from the first frame, and Mach 1 and the turn when it began before them', () => {
  app({}, (T) => { const S = T.fly(LONG); S.controls.autopilot = true; T.until(() => T.app.mode === 'result', 60 * 700); T.app.startReplay(); T.until(() => T.app.mode === 'replay'); const M = T.ui.data.marks, F = T.app.replay.facts; assert.deepEqual(M.map((x) => x.label), ['Mach 1', 'The turn']); assert.ok(M[0].at > 0 && M[0].at < M[1].at && M[1].at < T.ui.data.mark && T.ui.data.mark < 1); assert.ok(Math.abs(M[1].at * F.end - F.turn) < 1); });
  app({}, (T) => { inMode.replay(T); assert.deepEqual(T.ui.data.marks, []); });
  app({}, (T) => { T.fly(FLARE); T.frame(60 * 9); T.end('landed', 640); const show = T.ui.show, first = []; T.ui.show = (name, data) => { first.push(data.camera); return show(name, data); }; T.app.startReplay(); T.until(() => T.app.mode === 'replay'); assert.ok(first[0], 'a button without a word'); });
});

// ------------------------------------------------------------------------------------------------ CORE-11: ghosts
test('the storage is full: the landing is kept, and old ghosts make room for it and for its own', () => {
  const mem = storage(), used = () => { let n = 0; for (let i = 0; i < mem.length; i++) n += mem.key(i).length + mem.getItem(mem.key(i)).length; return n; }, put = mem.setItem, m = missionById('sts-8'); let room = Infinity;
  mem.setItem = (k, v) => { if (used() + k.length + String(v).length - (mem.getItem(k) === null ? 0 : k.length + mem.getItem(k).length) > room) throw new Error('QuotaExceededError'); put(k, v); };
  app({ storage: mem }, (T) => {
    const S = T.fly(FLARE); T.frame(60 * 8); for (let i = 0; i < 12; i++) mem.setItem(`wheels-stop.ghost.old-${i}`, packGhost(S.recorder, { id: `old-${i}`, total: 700, saved: i + 1 })); T.end('landed', 300); T.app.quit(); T.until(() => T.ui.map.ready);
    room = used(); T.fly(m); T.frame(60 * 3); T.end('landed', 640, {}, 1); assert.ok(JSON.parse(mem.getItem('wheels-stop.save')).missions[m.id], 'in the storage and not only on the page'); assert.equal(T.app.progress.persistent, true); assert.ok(T.app.ghosts.load(m.id)); assert.equal(mem.getItem('wheels-stop.ghost.old-0'), null, 'the oldest'); assert.ok(mem.getItem('wheels-stop.ghost.old-11'));
  });
});
test('only a landing with a star leaves a ghost, and deleted records take it away', () => app({}, (T) => {
  const G = T.app.ghosts, m = missionById('sts-8'), run = (...a) => { T.fly(m); T.frame(60); T.end(...a); };
  run('excursion', 420, { onRunway: false }); assert.equal(G.load(m.id), null); run('landed', 460); assert.equal(G.load(m.id), null, 'no star'); run('landed', 640, {}, 1); assert.equal(G.load(m.id)?.meta.total, 640); T.fly(m); assert.ok(T.stage.ghost); T.app.quit();
  // One from before: the best so far was in the grass.
  const old = (total) => { const S = T.fly(m); T.frame(60); T.mem.setItem(`wheels-stop.ghost.${m.id}`, packGhost(S.recorder, { id: m.id, total, saved: 1 })); T.app.quit(); T.fly(m); const g = T.stage.ghost; T.app.quit(); return g; };
  assert.ok(old(640), 'the records know that this one had a star'); assert.equal(old(500), null); assert.equal(G.load(m.id), null);
  run('landed', 700, {}, 2); assert.ok(G.load(m.id)); T.app.quit(); T.app.progress.reset(); T.ui.show('menu', { mission: m }); assert.equal(G.size(), 0); T.fly(m); assert.equal(T.stage.ghost, null); T.app.quit();
  run('landed', 610, {}, 1); const meta = G.load(m.id)?.meta; assert.deepEqual([meta?.medal, meta?.epoch], ['bronze', T.app.progress.data.epoch]); assert.ok(meta.epoch > 0); T.fly(m); assert.ok(T.stage.ghost, 'the new records have ghosts too');
}));

// ------------------------------------------------------------------------------------------------ CORE-13, 15: loose ends
test('a landing: outside after a moment, one move of the camera that ends where the page will leave room for her, and then not one picture more', () => app({}, (T) => {
  const { rig } = T.stage, eye = () => rig.eye.cam(), far = (a, b) => Math.hypot(...a.pos.map((x, i) => x - b.pos[i])), drawn = (n) => { const was = T.stage.drawn; T.frame(n); return T.stage.drawn - was; }; T.fly(FLARE); T.frame(30); const was = [T.stage.w, T.stage.h]; T.ui.free = { x0: 0, y0: 64, x1: was[0], y1: was[1] * 0.6 };
  T.over('landed', 700); T.frame(60 * (APP.orbitAt - 0.1)); assert.notEqual(rig.shot, 'rest'); T.frame(12); assert.equal(rig.shot, 'rest'); assert.equal(T.app.mode, 'ended', 'no page yet'); const a = eye(); assert.ok(rig.eye.gliding); assert.deepEqual(T.ui.grounds, [{ tone: 'dark', fill: 'ink' }], 'the letters are settled before the camera sets off');
  T.frame(60 * CAM.rest.arrive + 2); const b = eye(); assert.ok(far(a, b) > 5 && far(a, b) < 40, `${far(a, b)} m`); assert.ok(!rig.eye.gliding); assert.equal(drawn(60), 0, 'it stands still');
  T.until(() => T.app.mode === 'result'); assert.equal(T.ui.screen, 'landing'); assert.equal(drawn(300), 0); assert.deepEqual(eye(), b, 'the page changes nothing'); assert.equal(T.ui.grounds.length, 1); let judged = 0; T.app.governor.frame = () => { judged++; }; T.frame(60); assert.equal(judged, 0, 'nothing is measured of that');
  T.ui.beside = { x0: 0, y0: 0, x1: 700, y1: 800 }; const n = drawn(60); assert.ok(n > 15 && n < 30, `${n} pictures for the way to the free half`); assert.ok(far(eye(), b) > 1); assert.equal(T.ui.grounds.length, 1, 'the same letters'); T.ui.beside = null; assert.ok(drawn(60) > 15); assert.deepEqual(eye(), b, 'and back');
  T.app.startReplay(); T.until(() => T.app.mode === 'replay'); assert.ok(rig.lift > 0); T.frame(60); T.app.exitReplay(); T.frame(); assert.equal(rig.lift, 0); assert.deepEqual(eye(), b, 'at once'); T.frame(); assert.equal(drawn(60), 0); assert.equal(T.moods.at(-1), 'landing', 'the music of a landing is back');
  T.size(900, 640); T.frame(3); assert.ok(!rig.eye.gliding); assert.ok(far(eye(), b) > 1, 'another window, another view'); assert.equal(drawn(60), 0); T.size(...was); T.frame(3); assert.deepEqual(eye(), b, 'and the old one again');
}));
test('whoever does not wait gets the page at once, and the camera comes to its place behind it; for those who want it quiet it is there', () => {
  app({}, (T) => { T.fly(FLARE); T.frame(30); T.over('landed', 700); T.frame(40); T.key('Enter'); assert.equal(T.app.mode, 'result'); T.frame(2); assert.deepEqual([T.ui.screen, T.stage.rig.shot, T.stage.rig.eye.gliding], ['landing', 'rest', true]); T.frame(60 * CAM.rest.arrive + 3); assert.equal(T.stage.rig.eye.gliding, false); });
  app({ settings: { reducedMotion: 'on' } }, (T) => { T.fly(FLARE); T.frame(30); T.over('landed', 700); T.frame(80); assert.equal(T.stage.rig.shot, 'rest'); assert.equal(T.stage.rig.eye.gliding, false); });
});
test('words after a landing and after a crash: white, ink, or the picture in another light, never more than thirty percent', () => {
  const at = (low, high, how) => app({ sky: { low, high } }, (T) => { T.fly(FLARE); T.frame(30); T.end(how, 700); T.frame(300); const { tone } = T.ui.grounds.at(-1); return [tone, how === 'crash' ? T.stage.freeze.light : T.stage.light, Math.max(...T.stage.gauges.map((g) => Math.abs(g.k - 1)))]; });
  for (const how of ['landed', 'crash']) {
    const first = how === 'crash' ? PORTRAIT.drawing.light : 1;
    assert.deepEqual(at(0.02, 0.12, how).slice(0, 2), ['dark', first], how); assert.deepEqual(at(0.3, 0.6, how).slice(0, 2), ['light', first], how); const [tone, light] = at(0.1, 0.2, how); assert.equal(tone, 'dark'); assert.ok(light < 0.95 && light > 0.75, String(light));
    const [, , most] = at(0.05, 0.9, how); assert.ok(most <= 0.3, `${most}`); assert.equal(typeof at(0.05, 0.9, how)[0], 'string', 'nothing helps: whatever reads best');
  }
});
test('another monitor, pictures by the dozen, and a camera that does not know that the place is new', () => app({}, (T) => {
  T.frame(70); const n = T.stage.resizes; T.win.devicePixelRatio = 2; T.frame(70); assert.equal(T.stage.resizes, n + 1); assert.equal(T.stage.dpr, 2); T.frame(200); assert.equal(T.stage.resizes, n + 1);
  inMode.replay(T); T.frame(30); for (let i = 0; i < 30; i++) { T.app.savePicture(); T.frame(); } assert.equal(T.stage.snaps, 1); T.frame(60); T.app.savePicture(); assert.equal(T.stage.snaps, 2);
  const cuts = T.stage.rig.cuts.length, shot = T.stage.rig.shot; T.canvas.fire('webglcontextlost', { preventDefault() {} }); T.canvas.fire('webglcontextrestored'); T.until(() => !T.app.loading); T.frame(2); assert.ok(T.stage.rig.cuts.length > cuts, 'cut anew'); assert.equal(T.stage.rig.shot, shot);
}));
test('crash, replay, back: the frozen picture is there again, from the same side', () => app({}, (T) => {
  T.fly(FLARE); T.frame(30); T.end('crash', 20); assert.equal(T.ui.screen, 'crash'); assert.equal(T.stage.freeze.active, true); T.app.startReplay(); T.until(() => T.app.mode === 'replay'); T.frame(20); assert.equal(T.stage.freeze.active, false);
  T.app.exitReplay(); T.until(() => !T.app.loading); T.frame(3); assert.deepEqual([T.app.mode, T.app.scene, T.ui.screen, T.stage.rig.shot], ['result', 'run', 'crash', 'rest']); assert.equal(T.stage.freeze.active, true); assert.equal(T.canvas.style.opacity, '1');
  T.canvas.fire('webglcontextlost', { preventDefault() {} }); assert.equal(T.stage.freeze.active, false); T.canvas.fire('webglcontextrestored'); T.until(() => !T.app.loading); T.frame(3); assert.equal(T.ui.screen, 'crash'); assert.equal(T.stage.freeze.active, true);
  const D = T.stage.freeze.drawn; assert.equal(D.length, 3); for (const d of D) assert.deepEqual(d, D[0]);
}));

// ------------------------------------------------------------------------------------------------ CON-12: two tabs
test('a setting changed in another tab reaches the hands and the picture, after a run and not in the middle of one', () => app({}, (T) => {
  const KEY = 'wheels-stop.save', { app: A } = T, elsewhere = (o) => { T.app.progress.save(); const v = JSON.parse(T.mem.getItem(KEY)) || {}; T.mem.setItem(KEY, JSON.stringify({ ...v, version: 1, settings: { ...A.progress.settings, ...o } })); T.win.fire('storage', { key: KEY }); };
  A.progress.setSetting('volMusic', 0.3); elsewhere({ invertStick: true, sensitivity: 0.7 });
  assert.equal(A.input.invertStick, true); assert.equal(A.input.sensitivity, 0.7); assert.equal(A.progress.settings.volMusic, 0.3);
  T.fly(FLARE); T.frame(30); elsewhere({ invertStick: false, quality: 'low' }); assert.equal(A.input.invertStick, true, 'not while she flies');
  A.quit(); T.until(() => !A.loading && T.ui.screen === 'menu'); assert.equal(A.input.invertStick, false); assert.equal(T.stage.preset, 'low');
  // Read together with the booking of a landing, or with a key that saves something, it must not get lost either.
  T.fly(FLARE); T.frame(30); elsewhere({ sensitivity: 1.3 }); T.key('KeyM'); assert.equal(A.input.sensitivity, 0.7); T.end('landed', 640); A.restart(); T.until(() => A.mode === 'flying'); assert.equal(A.input.sensitivity, 1.3); assert.equal(A.progress.settings.muted, true);
}));

// ------------------------------------------------------------------------------------------------ round 3
const heard = (T, text) => T.ui.toasts.filter((t) => t === text).length;
/** Frames with this gamepad in the hands. */
const hold = (T, o, n = 3) => { T.pads = [pad(o)]; T.frame(n); };
test('the list of gamepads becomes shorter: stick in the middle, a pause that says why, no exception', () => {
  for (const after of [[], [null]]) app({}, (T) => {
    const err = console.error, said = []; console.error = (...a) => said.push(a); try {
      const S = T.fly(FLARE); hold(T, {}); hold(T, { axes: [0.7, 0.6, 0, 0] }, 20); assert.ok(S.controls.roll > 0.4); T.pads = after; T.frame(200); assert.equal(T.app.mode, 'paused'); assert.equal(T.ui.data.reason, SAY.padLost);
      T.app.resume(); T.frame(80); assert.deepEqual([S.controls.roll, S.controls.pitch], [0, 0]); assert.equal(T.app.mode, 'flying'); T.key('KeyP'); assert.equal(T.app.mode, 'paused'); assert.deepEqual(said, []);
    } finally { console.error = err; }
  });
});
test('the boards: a resting finger leaves them to the computer, taking them is said once, and the key says who has them', () => app({}, (T) => {
  T.pads = [pad()]; T.frame(70); hold(T, { on: [12] }); hold(T, {}); const S = T.fly(FLARE), text = SAY.brakeYours(button('speedbrakeAuto', 'pad')); hold(T, {}); for (const v of [0.1, 0.2, 0.25]) hold(T, { values: { 7: v } }, 60); assert.equal(S.controls.speedbrakeAuto, true); assert.equal(heard(T, text), 0);
  hold(T, { values: { 7: 0.4 } }); assert.equal(S.controls.speedbrakeAuto, false); assert.equal(heard(T, text), 1); T.press(3); assert.equal(S.controls.speedbrakeAuto, true); assert.equal(T.ui.toastNow, SAY.brakeComputer); T.press(3); assert.equal(T.ui.toastNow, text); T.press(3); hold(T, { values: { 6: 0.9 } }); assert.equal(S.controls.speedbrakeAuto, false); T.frame(30); hold(T, {}); hold(T, { values: { 6: 0.9 } }, 30); assert.equal(heard(T, text), 3, 'once for each time they are taken');
  // Held while the next run begins.
  T.app.restart(); T.until(() => T.app.mode === 'flying'); hold(T, { values: { 6: 0.9 } }, 60); assert.equal(T.app.session.controls.speedbrakeAuto, true); hold(T, {}); hold(T, { values: { 6: 0.9 } }); assert.equal(T.app.session.controls.speedbrakeAuto, false); assert.equal(heard(T, text), 4);
  T.app.restart(); T.until(() => T.app.mode === 'flying'); T.key('KeyE'); T.frame(3); T.app.input.press('ArrowUp'); T.frame(); assert.equal(heard(T, 'You control the speedbrake. Press F to give it to the computer.') + heard(T, text), 5);
}));
test('A on a page is not the gear, Back on the settings is not a restart', () => {
  for (const again of [1, 5, 20, 45]) app({}, (T) => {
    T.pads = [pad()]; T.frame(70); T.ui.pick = FLARE; T.press(12); T.press(0); T.until(() => T.app.mode === 'flying'); T.frame(again); T.press(0); const S = T.app.session; assert.equal(S.controls.gear, false, `${again} frames later`); T.frame(60); T.press(0); assert.equal(S.controls.gear, true, 'the first press that is meant');
    T.app.restart(); T.until(() => T.app.mode === 'flying'); T.frame(80); T.app.pause(); T.press(0); assert.equal(T.app.mode, 'flying'); T.press(0); assert.equal(T.app.session.controls.gear, false, 'after a pause'); T.frame(60); T.press(0); assert.equal(T.app.session.controls.gear, true);
  });
  app({}, (T) => {
    T.fly(FLARE); hold(T, {}); T.app.pause(); for (const panel of ['settings', 'help']) { T.ui.open(panel); hold(T, { on: [8] }, 60); assert.equal(T.app.mode, 'paused', panel); assert.equal(T.app.session.attempt, 1); hold(T, {}); T.ui.close(); }
    hold(T, { on: [8] }, 60); T.until(() => T.app.mode === 'flying'); assert.equal(T.app.session.attempt, 2); hold(T, {}); T.end('landed', 640); T.ui.open('points'); hold(T, { on: [8] }, 60); assert.equal(T.app.mode, 'result'); hold(T, {}); T.ui.close(); hold(T, { on: [8] }, 60); T.until(() => T.app.mode === 'flying'); assert.equal(T.app.session.attempt, 3);
  });
});
test('a hint in the picture follows the hands and their settings, in a pause as well', () => app({}, (T) => {
  T.pads = [pad()]; T.frame(70); const S = T.fly(FLARE), said = () => T.ui.hints.at(-1), set = (k, v) => T.ui.actions.setting(k, T.app.progress.setSetting(k, v)); T.frame(3); S.hints = { update: () => ({ template: 'Now. <up>, smoothly.' }) }; const h = S.hints.update(); S.hints.update = () => h; T.frame(); assert.match(said(), /Down arrow/); const n = T.ui.hints.length; T.frame(20); assert.equal(T.ui.hints.length, n, 'said once');
  hold(T, { axes: [0, 0.5, 0, 0] }, 1); assert.match(said(), /stick back/i); hold(T, {}); T.key('ArrowDown'); T.frame(); assert.match(said(), /Down arrow/);
  T.app.pause(); set('invertPitch', true); T.frame(); assert.match(said(), /Up arrow/); const k = T.ui.hints.length; set('invertStick', true); T.frame(); assert.equal(T.ui.hints.length, k + 1, 'flight.js turns the stick round'); T.frame(20); assert.equal(T.ui.hints.length, k + 1);
}));
test('a frame that was hidden, or a machine that stood still: a pause that says so', () => {
  for (const [gap, want] of [[1000, 'flying'], [1400, 'flying'], [1700, 'paused'], [5000, 'paused']]) app({}, (T) => { const S = T.fly(FLARE); T.frame(150); const t = S.state.t; T.frame(1, gap); assert.equal(T.app.mode, want, `${gap} ms`); if (want === 'paused') { assert.equal(T.ui.data.reason, SAY.stalled); assert.equal(S.state.t, t); T.app.resume(); T.frame(60); assert.equal(T.app.mode, 'flying'); } });
  app({}, (T) => { T.fly(FLARE); T.frame(1, 2500); T.frame(60); T.frame(1, 2500); assert.equal(T.app.mode, 'flying', 'the first pictures of a flight may take their time'); T.frame(150); T.app.loop.setManual(true); T.clock.t += 9e5; T.app.loop.advance(30); assert.notEqual(T.app.mode, 'paused', 'by hand'); });
});
test('messages: nothing old stays on, and the clock is told to those who come back', () => {
  app({}, (T) => { T.fly(FLARE); T.frame(20); T.key('KeyM'); assert.equal(T.ui.toastNow, 'Sound off'); T.app.pause(); assert.equal(T.ui.toastNow, ''); T.ui.actions.setting('assist', T.app.progress.setSetting('assist', 'cadet')); assert.equal(T.app.session.assist, 'pilot', 'from the next start'); assert.equal(T.ui.toastNow, ''); T.app.restart(); T.until(() => T.app.mode === 'flying'); assert.equal(T.app.session.assist, 'cadet'); });
  app({}, (T) => {
    T.app.progress.data.stats.longRuns = 7; T.fly(LONG); T.frame(60 * 50); assert.equal(told(T, CLOCK), 0, 'the first time on this mission'); T.app.restart(); T.until(() => T.app.mode === 'flying'); T.frame(60 * 21); assert.equal(told(T, CLOCK), 0); T.frame(60 * 24); assert.equal(told(T, CLOCK), 1);
    T.app.restart(); T.until(() => T.app.mode === 'flying'); T.key('KeyT'); T.frame(20); T.key('KeyT'); T.frame(60 * 50); assert.equal(told(T, CLOCK), 1, 'he knows it'); for (let i = 0; i < 2; i++) { T.fly(FLARE); T.frame(60 * 6); } assert.equal(told(T, CLOCK), 1, 'nothing to skip');
  });
});
test('sixty miles out: a newcomer has it explained, who is back hears what today is about and about the clock in between, and never two at once', () => {
  const words = (T) => T.ui.hints.filter(Boolean).map((h) => h.text || h);
  app({}, (T) => { const S = T.fly(LONG); assert.ok(S.leg); T.frame(60 * 24); assert.match(words(T).join(), /diamond/); assert.ok(!T.ui.toasts.some((t) => CLOCK.test(t))); T.ui.actions.setting('hints', T.app.progress.setSetting('hints', false)); T.frame(3); const n = words(T).length; T.frame(60 * 20); assert.equal(words(T).length, n, 'switched off is off'); });
  app({}, (T) => {
    T.app.progress.data.stats.landings = 3; T.app.progress.data.stats.longRuns = 1; T.fly(LONG); T.frame(60 * 5); T.app.restart(); T.until(() => T.app.mode === 'flying'); T.ui.hints.length = 0; T.frame(60 * 8); assert.equal(words(T).length, 0, words(T).join());
    T.until(() => T.ui.toasts.some((t) => CLOCK.test(t)), 60 * 40); assert.ok(words(T).length > 0); assert.equal(T.ui.hints.at(-1), null, 'he has stopped talking');
  });
  app({}, (T) => { T.app.progress.data.stats.landings = 30; T.app.progress.data.stats.longRuns = 9; assert.equal(T.fly(LONG).leg, null); });
});
test('the coach stays until the first star that is not from a drill', () => {
  const m = missionById('sts-26'); app({}, (T) => {
    T.fly(FLARE); T.frame(20); T.end('landed', 900, {}, 3); assert.equal(T.app.progress.best(FLARE.id).stars, 3); const S = T.fly(m); assert.equal(S.coach, true); T.frame(); assert.equal(T.ui.info.coach, true); assert.equal(S.hints.update(S.state, 0), null, 'no script, only corrections');
    T.end('landed', 480); assert.equal(T.fly(m).coach, true, 'a landing without a star'); T.end('landed', 700, {}, 1); T.fly(m); assert.equal(T.app.session.coach, false); T.frame(); assert.equal(T.ui.info.coach, false);
  });
  app({ settings: { assist: 'commander' } }, (T) => { T.fly(FLARE); T.frame(20); T.end('landed', 500); assert.equal(T.fly(m).coach, false); });
});
test('tries are counted by the records, not by the page', () => {
  const day = dailyMission('2026-12-22'), mem = storage(), m = missionById('sts-26');
  app({ storage: mem }, (T) => { for (let i = 1; i < 3; i++) { assert.equal(T.fly(day).attempt, i); T.frame(20); T.end('landed', 600); assert.equal(T.app.session.attempt, i); } T.fly(m); T.frame(20); T.end('crash', 40); });
  app({ storage: mem }, (T) => { T.fly(day); T.frame(20); T.end('landed', 610); assert.equal(T.app.session.attempt, 3); assert.equal(T.fly(dailyMission('2026-12-21')).attempt, 1, 'another day'); assert.equal(T.fly(m).attempt, 2); T.app.restart(); T.until(() => T.app.mode === 'flying'); assert.equal(T.app.session.attempt, 3, 'given up and begun again'); assert.equal(T.fly(flownFrom(LONG, 'final')).attempt, 1); });
  app({ storage: null }, (T) => { for (let i = 1; i < 4; i++) { assert.equal(T.fly(day).attempt, i); T.frame(20); T.end('landed', 600); } });
});
test('storage that is forbidden: the best run flies along all the same, until the page is closed', () => app({ storage: null }, (T) => {
  const m = missionById('sts-8'); T.fly(m); assert.equal(T.stage.ghost, null); T.frame(90); T.end('landed', 640, {}, 1); T.fly(m); assert.equal(T.stage.ghost?.meta.total, 640); T.frame(90); T.end('landed', 620, {}, 1); T.app.restart(); T.until(() => T.app.mode === 'flying'); assert.equal(T.stage.ghost.meta.total, 640, 'the best one');
}));
test('a picture: a file in a window of our own, a page over it in somebody else\u2019s, and never a word that is not so', () => {
  app({}, (T) => { inMode.replay(T); T.app.savePicture(); assert.equal(T.doc.saved, 1); assert.equal(T.ui.toastNow, SAY.saved); assert.deepEqual(T.ui.prints, []); });
  app({ framed: true }, (T) => { inMode.replay(T); T.app.savePicture(); assert.equal(T.doc.saved, 0); assert.equal(T.ui.prints.length, 1); assert.match(T.ui.prints[0], /^blob:/); assert.equal(heard(T, SAY.saved), 0); T.frame(70); T.ui.picture = undefined; T.app.savePicture(); assert.equal(T.ui.toastNow, SAY.noFiles); assert.equal(heard(T, SAY.saved), 0); });
});
test('a picture in a host that saves files for us: its word is what we pass on', async () => {
  for (const [answer, toast, cards] of [[() => Promise.resolve({ status: 'saved' }), SAY.saved, 0], [() => Promise.reject({ code: 'declined' }), '', 0], [() => Promise.reject({ code: 'unavailable' }), '', 1]]) {
    const asked = [], T = bootApp({ framed: true, claude: { use: async (n) => (n === 'downloads' ? { save: (r) => { asked.push(r.filename); return answer(); } } : null) } });
    try {
      await new Promise((r) => { setImmediate(r); }); inMode.replay(T); T.ui.toasts.length = 0; T.app.savePicture(); await new Promise((r) => { setImmediate(r); });
      assert.equal(asked.length, 1); assert.match(asked[0], /^wheels-stop-.*\.png$/); assert.equal(heard(T, SAY.saved), toast ? 1 : 0); assert.equal(T.ui.prints.length, cards); assert.equal(T.doc.saved, 0);
    } finally { T.app.dispose(); }
  }
});
test('a lock that is refused is asked for once more, then only after a click or a pause', async () => {
  const T = bootApp({ settings: { mouseStick: true }, lock: 'refuse' }), wait = async (n = 6) => { for (let i = 0; i < n; i++) { await new Promise((r) => { setImmediate(r); }); T.frame(100); } return T.canvas.locks; };
  try {
    T.fly(missionById('sts-26')); assert.equal(await wait(), 2); T.win.fire('pointerdown', { button: 0, target: T.canvas }); assert.equal(await wait(), 4, 'a click'); T.app.pause(); assert.equal(await wait(), 4); T.app.resume(); assert.equal(await wait(), 6); assert.equal(T.app.mode, 'flying', 'and being refused is no pause');
  } finally { T.done(); }
});

// ------------------------------------------------------------------------------------------------ the map behind the menu
const shown = (T) => ({ mission: fullMission(T.app.map.mission).id, ready: T.ui.map.ready, marks: T.ui.map.view?.marks.map((m) => m.id).join(' ') });
const NIGHT = missionById('sts-8'), DAY = missionById('sts-26'), FREE = (o) => createFreeFlight({ site: 'edw', runway: '22', ...o });
test('the menu shows the place of a mission and draws it once', () => app({ hash: '#mission=sts-26&start=final' }, (T) => {
  T.frame(5); assert.deepEqual([T.app.mode, T.app.scene, T.ui.data.mission.id, startOf(T.ui.data.mission)], ['menu', 'map', 'sts-26', 'final'], 'the address says which'); assert.deepEqual(shown(T), { mission: 'sts-26', ready: true, marks: 'long turn final' }); assert.equal(T.ui.map.tone, 'dark');
  const n = T.stage.drawn; T.frame(600); assert.equal(T.stage.drawn, n, 'ten seconds, and not one picture'); assert.equal(T.canvas.style.opacity, '1');
}));
test('another mission: name and way at once, dark, then its place; the last choice wins', () => app({}, (T) => {
  T.frame(3); T.app.look(DAY); assert.deepEqual(shown(T), { mission: 'sts-26', ready: false, marks: 'long turn final' }); assert.equal(T.ui.map.tone, 'dark'); assert.equal(T.canvas.style.opacity, '0');
  for (const id of ['sts-41b', 'sts-3', 'sts-90', 'sts-8']) { T.frame(17); T.app.look(missionById(id)); } T.until(() => T.ui.map.ready); T.frame(60); assert.deepEqual(shown(T), { mission: 'sts-8', ready: true, marks: 'long turn final' }); assert.equal(T.canvas.style.opacity, '1');
  const at = T.stage.builds.at(-1); assert.equal(at.split('/')[0], 'edw'); assert.notEqual(Number(at.split('/')[2]), NIGHT.timeOfDay, 'by day'); const n = T.stage.builds.length, k = T.stage.drawn;
  T.app.look(flownFrom(NIGHT, 'final')); T.frame(30); assert.deepEqual([T.stage.builds.length, T.stage.drawn], [n, k], 'another start of it is the same picture');
}));
test('Fly at any time: at once where the place is up, and a place that is half built is not begun again', () => {
  app({}, (T) => { T.app.look(DAY); T.until(() => T.ui.map.ready); const n = T.ui.loads; T.app.fly(DAY); assert.equal(T.app.mode, 'flying', 'in the same moment'); assert.equal(T.ui.loads, n); });
  app({}, (T) => { T.frame(3); const n = T.stage.builds.length; T.app.look(DAY); T.frame(17); assert.ok(T.app.loading.job, 'being built'); const job = T.app.loading.job; T.app.fly(DAY); assert.equal(T.app.mode, 'loading'); assert.equal(T.app.loading.job, job); assert.ok(T.ui.moving); T.until(() => T.app.mode === 'flying'); assert.equal(T.stage.builds.length, n + 1); });
  app({}, (T) => { T.frame(3); T.app.look(DAY); T.frame(17); T.app.fly(NIGHT); T.frame(2); T.key('Escape'); T.until(() => T.ui.map.ready); T.frame(30); assert.deepEqual([T.app.mode, shown(T).mission], ['menu', 'sts-8'], 'Esc on the loading screen: the map of the mission that was to be flown'); });
});
test('an address that opens Free flight: its place and its way are there with the page', () => app({ hash: '#mission=sts-26&panel=free' }, (T) => {
  const { mission, ready, view, job } = T.app.map; assert.equal(mission.group, 'free'); assert.deepEqual([ready, !!view, job], [true, true, null]); assert.ok(T.stage.matches(T.app.map.place));
}));
test('a panel comes and goes: another view, a glide with the way in every picture of it, and the first view again', () => app({ hash: '#mission=sts-26' }, (T) => {
  T.frame(5); const was = T.ui.map.view, n = T.stage.surveys.length; T.ui.covered = [0, 520]; T.ui.open('missions'); T.ui.maps.length = 0; T.frame(1); assert.ok(T.app.map.eye.gliding); T.frame(40); assert.ok(!T.app.map.eye.gliding);
  const cams = T.stage.surveys.slice(n).map((s) => s.cam.pos); assert.ok(cams.length > 12 && cams.length < 24, `${cams.length} pictures`); for (let i = 2; i < cams.length; i++) assert.ok(Math.hypot(...cams[i].map((v, k) => v - cams[i - 1][k])) < 12000, 'no jump');
  assert.ok(T.ui.maps.length >= cams.length); assert.equal(new Set(T.ui.maps.map((m) => m.view.line[0].join())).size > 10, true, 'the way moves along'); assert.ok(T.ui.map.view.line.every(([x]) => x > 520), 'all of it beside the panel');
  T.ui.covered = null; T.ui.close(); T.frame(40); assert.equal(T.ui.map.view, was);
  T.ui.actions.setting('reducedMotion', T.app.progress.setSetting('reducedMotion', 'on')); T.ui.covered = [0, 520]; T.ui.open('missions'); const k = T.stage.surveys.length; T.frame(30); assert.ok(T.stage.surveys.length - k <= 2, 'a cut for those who want it quiet');
}));
test('white letters or ink ones, and in which light: settled for the end of the glide before it begins', () => app({ hash: '#mission=sts-26' }, (T) => {
  T.frame(5); assert.equal(T.ui.map.tone, 'dark'); for (const [covered, sky, tone] of [[[900, 1280], { low: 0.5, high: 0.8 }, 'light'], [null, null, 'dark']]) {
    T.opt.sky = sky; T.ui.covered = covered; const n = T.stage.surveys.length; T.frame(); assert.ok(T.app.map.eye.gliding); assert.equal(T.ui.map.tone, tone, 'in the first picture'); T.ui.maps.length = 0; const k = T.stage.surveys.length;
    T.frame(60); assert.ok(!T.app.map.eye.gliding); assert.deepEqual([...new Set(T.ui.maps.map((m) => m.tone))], [tone]); assert.equal(new Set(T.stage.surveys.slice(k - 1).map((s) => s.light)).size, 1); assert.ok(k - n < 14, 'looked at once');
  }
}));
test('a setting that the map does not show draws nothing, the quality does', () => app({}, (T) => {
  T.frame(5); const n = T.stage.drawn, set = (k, v) => { T.ui.actions.setting(k, T.app.progress.setSetting(k, v)); T.frame(3); };
  for (const [k, v] of [['volMaster', 0.3], ['volSfx', 0.2], ['muted', true], ['camera', 'chase'], ['hudBrightness', 0.5], ['sensitivity', 1.2], ['assist', 'cadet'], ['hints', false], ['ghost', false], ['lefty', true], ['reducedMotion', 'on'], ['quality', T.stage.preset]]) { set(k, v); assert.equal(T.stage.drawn, n, k); }
  set('quality', 'low'); T.until(() => T.ui.map.ready); T.frame(3); assert.ok(T.stage.drawn > n);
}));
test('the window gets another size: framed again at once, and drawn once', () => app({ hash: '#mission=sts-26' }, (T) => {
  T.frame(5); const a = T.ui.map.view; T.size(900, 700); T.frame(2); assert.notEqual(T.ui.map.view, a); assert.ok(T.ui.map.view.line.every(([x, y]) => x > 0 && x < 900 && y > 0 && y < 700)); const n = T.stage.drawn; T.frame(100); assert.equal(T.stage.drawn, n);
}));
test('free flight: the way after a moment, the place only when nobody has turned a knob for half a second', () => app({}, (T) => {
  T.frame(3); T.app.look(FREE({ timeOfDay: 12 })); assert.equal(T.ui.map.view, null, 'nobody has flown it yet'); assert.equal(T.ui.map.ready, false); T.until(() => T.ui.map.view); assert.equal(T.ui.map.ready, false); T.until(() => T.ui.map.ready); T.frame(3);
  const n = T.stage.builds.length, view = T.ui.map.view; T.app.look(FREE({ timeOfDay: 17.5 })); assert.equal(T.ui.map.ready, true, 'the picture stays for the moment'); assert.equal(T.ui.map.view, view); T.frame(20); assert.equal(T.stage.builds.length, n); assert.equal(T.canvas.style.opacity, '1');
  T.app.look(FREE({ timeOfDay: 7 })); T.until(() => !T.ui.map.ready); T.until(() => T.ui.map.ready); assert.equal(T.stage.builds.length, n + 1, 'the one in between was never built'); T.app.look(FREE({ timeOfDay: 12 })); T.until(() => T.app.loading); assert.ok(!T.app.map.job, 'flown before');
}));
test('the daily mission: a dark page, the way when it is flown, then the place', () => app({}, (T) => {
  const day = dailyMission('2026-12-24'); T.frame(3); T.app.look(day); assert.deepEqual([T.ui.map.view, T.ui.map.ready], [null, false]); T.until(() => T.ui.map.ready && T.ui.map.view); assert.equal(T.app.map.mission, day); assert.ok(T.ui.map.view.marks.length);
}));
test('Fly, and Esc while its place is being built: the menu stays, with the map of that mission', () => {
  const day = dailyMission('2026-12-24'); for (const m of [day, DAY, NIGHT, LONG]) for (const wait of [0, 1, 4, 30]) app({ slices: 40 }, (T) => {
    T.frame(3); T.app.look(m); T.frame(wait); T.app.fly(m); T.frame(5); assert.equal(T.app.mode, 'loading'); T.key('Escape'); T.frame(600); assert.deepEqual([T.app.mode, T.ui.screen, T.app.loading, T.ui.map.ready, T.canvas.style.opacity], ['menu', 'menu', null, true, '1'], `${m.id} after ${wait}`);
  });
  app({ slices: 40 }, (T) => { T.app.look(NIGHT); T.until(() => T.ui.map.ready); T.frame(5); const n = T.stage.builds.length; T.app.fly(NIGHT); T.frame(20); assert.equal(T.app.mode, 'loading', 'by night it is another place'); T.key('Escape'); T.frame(300); assert.deepEqual([T.app.mode, T.app.loading, T.ui.map.ready, T.canvas.style.opacity, T.stage.builds.length], ['menu', null, true, '1', n]); });
});
test('back from a flight: the map of the mission that was flown, or of the next one', () => app({}, (T) => {
  T.fly(flownFrom(LONG, 'final')); T.frame(20); T.end('landed', 640); T.ui.nav('back'); T.until(() => T.ui.map.ready); assert.deepEqual([T.app.mode, shown(T).mission, startOf(T.ui.data.mission)], ['menu', LONG.id, 'final']);
  T.fly(LONG); T.frame(20); T.end('landed', 640); T.app.look(DAY); assert.equal(T.app.mode, 'result', 'only the map can show one'); T.app.quit(DAY); assert.equal(T.app.mode, 'menu'); T.until(() => T.ui.map.ready); assert.equal(shown(T).mission, DAY.id); T.fly(FLARE); T.app.pause(); T.app.quit(NIGHT); T.until(() => T.ui.map.ready); assert.equal(shown(T).mission, NIGHT.id);
}));
test('the name can be read: white, ink, or in another light', () => {
  const at = (low, high) => app({ hash: '#mission=sts-26', sky: { low, high } }, (T) => { T.frame(3); return [T.ui.map.tone, T.stage.surveys.at(-1).light]; });
  assert.deepEqual(at(0.01, 0.15), ['dark', MENUMAP.light]); assert.deepEqual(at(0.3, 0.6), ['light', MENUMAP.light]); assert.deepEqual(at(0.1, 0.6), [null, MENUMAP.light], 'nothing helps: as it was');
});
test('the picture quality is changed on the map, or the driver takes it away: built again, and drawn', () => app({}, (T) => {
  T.frame(3); T.ui.actions.setting('quality', T.app.progress.setSetting('quality', 'low')); assert.equal(T.ui.map.ready, false); T.until(() => T.ui.map.ready); const n = T.stage.drawn; T.canvas.fire('webglcontextlost', { preventDefault() {} }); T.frame(3); T.canvas.fire('webglcontextrestored'); T.until(() => T.ui.map.ready); T.frame(2); assert.ok(T.stage.drawn > n);
}));
test('the driver takes the picture away while a place is being built: from the beginning again, for the map and for a flight', () => {
  for (const cover of [false, true]) app({ slices: 40 }, (T) => {
    T.frame(5); if (cover) T.app.fly(DAY); else T.app.look(DAY); T.until(() => T.app.loading?.f > 0.8); const job = T.app.loading.job, n = T.stage.builds.length; T.canvas.fire('webglcontextlost', { preventDefault() {} }); T.frame(30); T.canvas.fire('webglcontextrestored'); T.frame(3); assert.notEqual(T.app.loading.job, job); assert.ok(T.app.loading.f < 0.5, String(T.app.loading.f));
    T.until(() => (cover ? T.app.mode !== 'loading' : T.ui.map.ready)); assert.equal(T.stage.builds.length, n + 1); T.frame(5); assert.ok(T.sound);
  });
});
test('for those who want it quiet the picture changes at once instead of fading', () => {
  for (const [v, want] of [['on', 'none'], ['off', 'opacity 0.22s']]) app({ settings: { reducedMotion: v } }, (T) => { T.frame(3); T.app.look(DAY); assert.equal(T.canvas.style.transition, want); });
});
