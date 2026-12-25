// The game in two hands: folds and turns in every mode, thumbs and gamepads, what a finger on the picture does, and the page of a phone. With the mocked page of core.fixtures.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bootApp, pad, target } from './core.fixtures.mjs';
import { APP } from '../src/game/app.js';
import { SAY, button } from '../src/game/say.js';
import { INPUT, Input } from '../src/game/input.js';
import { LOOP, createLoop } from '../src/game/loop.js';
import { PHONE, Burst, createAwake, createEdges, createKeeper, handheld, recordsExpire } from '../src/game/phone.js';
import { RUN } from '../src/game/session.js';
import { missionById } from '../src/game/missions.js';

const FLARE = missionById('drill-flare'), LONG = missionById('sts-135');
const OPEN = [951, 585], TALL = [669, 867], SHUT = [382, 580], SIDE = [594, 368];
const app = (o, fn) => { const T = bootApp({ phone: OPEN, ...o }); try { return fn(T); } finally { T.done(); } };
const RAD = Math.PI / 180, heard = (T, text) => T.ui.toasts.filter((t) => t === text).length, quietly = Math.ceil(PHONE.quiet * 60) + 2;
const inMode = {
  menu: () => {}, flying: (T) => { T.fly(FLARE); T.frame(30); }, paused: (T) => { T.fly(FLARE); T.frame(30); T.app.pause(); T.frame(); },
  ended: (T) => { T.fly(FLARE); T.frame(60); const S = T.app.session, card = { total: 640, counts: true, stars: 0, medal: null, why: '', items: [], goals: [], facts: { outcome: 'landed', onRunway: true } }; S.finish = () => { S.card = card; return card; }; S.record.outcome = 'landed'; S.sim.step = () => {}; S.recorder.close(S.state); T.until(() => T.app.mode === 'ended', 20); T.frame(5); },
  frozen: (T) => { T.fly(FLARE); T.frame(30); T.end('crash', 20); T.frame(5); }, landing: (T) => { T.fly(FLARE); T.frame(60); T.end('landed', 640); T.frame(5); },
  replay: (T) => { T.fly(FLARE); T.frame(60 * 9); T.end('landed', 640); T.app.startReplay(); T.until(() => T.app.mode === 'replay'); T.frame(5); },
  loading: (T) => { T.opt.slices = 90; T.ui.actions.fly(LONG, {}); T.frame(5); assert.equal(T.app.mode, 'loading'); },
};

// ------------------------------------------------------------------------------------------------ folding
test('a fold in every mode: one new drawing buffer at the end, never a picture for another window, and a page or a flight afterwards', () => {
  for (const name in inMode) for (const to of [TALL, SHUT, SIDE]) app({}, (T) => {
    inMode[name](T); const was = T.app.mode, n = T.stage.resizes, wrong = T.stage.wrong, what = `${name} to ${to.join('x')}`; assert.equal(T.stage.now.split(' of ').at(-1), OPEN.join('x'));
    for (let i = 1; i <= 10; i++) { T.size(Math.round(OPEN[0] + (to[0] - OPEN[0]) * i / 10), Math.round(OPEN[1] + (to[1] - OPEN[1]) * i / 10)); T.frame(2); if (name !== 'loading') { assert.equal(T.stage.resizes, n, `${what}, on the way`); assert.equal(T.canvas.style.objectFit, 'cover'); } }
    assert.equal(T.app.layout.w, to[0], `${what}: pages and controls know at once`); const drawn = T.stage.drawn; T.frame(quietly); assert.ok(T.stage.resizes === n + 1 || (name === 'loading' && T.stage.resizes === n + 2), what); assert.equal(T.canvas.style.objectFit, '');   /* pictures are slow while a place is built, and a second is long */ assert.deepEqual([T.stage.w, T.stage.h], to); if (name !== 'loading' && name !== 'frozen') assert.ok(T.stage.drawn > drawn, `${what}: drawn again, no black window`); if (name === 'frozen') assert.equal(T.stage.freeze.active, true);
    T.frame(60); assert.equal(T.stage.wrong, wrong, `${what}: cameras and window agree`); assert.equal(T.app.mode, { flying: 'paused' }[was] || T.app.mode, what);
    if (name === 'flying') { assert.equal(T.ui.screen, 'pause'); assert.equal(T.ui.data.reason, undefined, 'the player has done it'); assert.equal(T.stage.hands.w, to[0]); assert.equal(T.stage.hands.mode, to[0] > to[1] ? 'wide' : 'deck'); T.app.resume(); T.frame(5); assert.equal(T.app.mode, 'flying'); assert.equal(T.touch.shown, true); assert.equal(T.touch.layout.w, to[0]); }
    if (name === 'loading') { T.until(() => T.app.mode === 'flying'); T.frame(3); assert.equal(T.stage.hands.w, to[0]); }
    assert.equal(T.stage.wrong, 0);
  });
});
test('somebody drags the edge of a window: the picture follows now and then, not only at the end', () => app({}, (T) => { const n = T.stage.resizes; for (let i = 0; i < 120; i++) { T.size(951 - i, 585); T.frame(); } const k = T.stage.resizes - n; assert.ok(k >= 2 && k <= 4, `${k} in two seconds`); }));
test('the desktop gets its new size in the very next picture, as ever, and no pause', () => app({ phone: undefined }, (T) => {
  T.fly(FLARE); T.frame(5); const n = T.stage.resizes; T.size(900, 700); T.frame(); assert.equal(T.stage.resizes, n + 1); assert.equal(T.canvas.style.objectFit, undefined); T.size(500, 900); T.frame(); assert.equal(T.stage.resizes, n + 2); assert.equal(T.app.mode, 'flying'); assert.equal(T.app.layout.mode, 'desk'); assert.equal(T.stage.hands, null); assert.equal(T.touch.shown, null); assert.equal(T.touch.updates, 0); assert.equal(T.app.input.device, 'keys');
}));
test('a toolbar that comes or goes, and the phone turned the other way round, are no other cockpit', () => {
  for (const [a, b] of [[OPEN, [951, 620]], [TALL, [669, 902]], [SHUT, [382, 618]], [SIDE, [594, 406]], [OPEN, OPEN]]) app({ phone: a }, (T) => { T.fly(FLARE); T.frame(20); T.size(...b, 'orientationchange'); T.frame(quietly + 5); assert.equal(T.app.mode, 'flying', b.join('x')); assert.equal(T.app.layout.h, b[1]); assert.equal(T.stage.h, b[1]); assert.equal(T.stage.hands.h, b[1]); assert.equal(T.stage.wrong, 0); });
});
test('sizes that nobody announces, screens that swap later, windows of nothing', () => {
  app({ phone: TALL }, (T) => {
    T.fly(FLARE); T.frame(20); T.size(669, 902, null); T.frame(40); assert.equal(T.stage.h, 902); T.win.screen = { width: 669, height: 1200 }; const y = T.app.layout.view.h; T.frame(40); assert.notEqual(T.app.layout.view.h, y, 'the screen has told its size later: the crease is elsewhere'); assert.equal(T.stage.hands.view.h, T.app.layout.view.h); assert.equal(T.stage.wrong, 0);
    const n = T.stage.resizes; T.size(0, 0); T.frame(60); assert.equal(T.stage.resizes, n); assert.equal(T.app.layout.w, 669); assert.equal(T.app.mode, 'paused', 'nobody can see it'); T.size(669, 902); T.frame(20); assert.equal(T.stage.resizes, n); T.app.resume(); T.frame(5); assert.equal(T.app.mode, 'flying');
  });
});
test('the safe area comes later than the size, and without a word', () => app({}, (T) => {
  const style = { paddingTop: '0px', paddingRight: '0px', paddingBottom: '0px', paddingLeft: '0px' }; T.doc.getElementById = (id) => (id === 'insets' ? {} : null); T.win.getComputedStyle = () => style; T.fly(FLARE); T.frame(30); const x = T.app.layout.corners.x; style.paddingLeft = '34px'; T.frame(30); assert.equal(T.app.layout.corners.x, x + 34); assert.equal(T.stage.hands.corners.x, x + 34); assert.equal(T.app.mode, 'flying');
}));
test('a trackpad is docked and taken away: the page becomes a desk and hands again, with a pause in between', () => app({}, (T) => {
  T.fly(FLARE); T.frame(20); T.media.touch = false; for (const f of T.media.fns) f(); T.frame(3); assert.equal(T.app.layout.mode, 'desk'); assert.equal(T.stage.hands, null); assert.equal(T.app.mode, 'paused'); assert.equal(T.app.input.device, 'keys'); T.app.resume(); T.frame(5); assert.equal(T.app.mode, 'flying'); assert.equal(T.stage.wrong, 0);
  T.media.touch = true; for (const f of T.media.fns) f(); T.frame(3); assert.equal(T.app.layout.mode, 'wide'); assert.equal(T.app.mode, 'paused'); assert.equal(T.app.input.device, 'touch'); T.app.resume(); T.frame(3); assert.equal(T.touch.shown, true);
}));
test('stick on the left: laid out again at once, in a pause, and no new drawing buffer', () => app({}, (T) => {
  T.fly(FLARE); T.frame(5); T.app.pause(); const x = T.app.layout.stick.x, n = T.stage.resizes; T.ui.actions.setting('lefty', T.app.progress.setSetting('lefty', true)); T.frame(); assert.equal(T.app.layout.stick.x, 951 - x); assert.equal(T.touch.layout.lefty, true); assert.equal(T.stage.hands.lefty, true); assert.equal(T.stage.resizes, n); assert.equal(T.app.mode, 'paused');
}));
test('deck and whole window: thumbs have their cockpit from the first picture on, and she has the whole window when the camera goes outside', () => app({ phone: TALL }, (T) => {
  const { seats } = T.stage; T.frame(5); assert.deepEqual(seats, ['whole']); const drawn = T.stage.drawn; T.fly(LONG); assert.equal(T.stage.drawn, drawn + 1); assert.equal(seats.at(-1), 'deck 669x867', 'in the first picture already'); T.app.pause(); T.frame(5); T.app.resume(); T.frame(5); assert.equal(seats.length, 2); T.end('landed', 640); assert.deepEqual(seats, ['whole', 'deck 669x867', 'whole']);
  T.app.startReplay(); T.until(() => T.app.mode === 'replay'); T.frame(5); T.app.exitReplay(); T.frame(5); assert.equal(seats.length, 3); T.app.restart(); T.until(() => T.app.mode === 'flying'); T.frame(); assert.equal(seats.length, 4); T.frame(20); T.end('crash', 20); assert.equal(seats.at(-1), 'whole'); T.app.quit(); T.frame(80); assert.equal(seats.length, 5); assert.equal(T.stage.wrong, 0);
}));
test('many events, one answer', () => { const b = new Burst(); assert.equal(b.step(1), false); let n = 0; for (let i = 0; i < 20; i++) { b.hit(); n += b.step(1 / 60); } assert.equal(n, 0); for (let i = 0; i < 60; i++) n += b.step(1 / 60); assert.equal(n, 1); assert.equal(b.on, false); });
test('no document, no style, no matchMedia: no insets and no hands', () => { const e = createEdges({ document: {} }); assert.equal(e.read(), false); assert.deepEqual(e.now, { top: 0, right: 0, bottom: 0, left: 0 }); const q = (s) => new URLSearchParams(s); assert.equal(handheld({}, q('')), false); assert.equal(handheld({}, q('touch=1')), true); assert.equal(handheld({ matchMedia: () => ({ matches: true }) }, q('touch=0')), false); });

// ------------------------------------------------------------------------------------------------ thumbs, gamepads, words
test('a gamepad by Bluetooth flies, the controls on the glass go, the layout stays; the first finger brings them back', () => app({}, (T) => {
  T.fly(FLARE); T.frame(5); assert.equal(T.touch.shown, true); assert.equal(T.app.input.device, 'touch'); T.pads = [pad()]; T.frame(3); assert.equal(T.touch.shown, true, 'being switched on is not flying'); T.pads = [pad({ axes: [0.6, 0, 0, 0] })]; T.frame(3); assert.equal(T.app.input.device, 'pad'); assert.equal(T.touch.shown, false); assert.equal(T.stage.hands.mode, 'wide'); assert.equal(T.ui.info.device, 'pad');
  T.pads = [pad()]; T.frame(3); T.finger('down', 400, 200); T.frame(); assert.equal(T.app.input.device, 'touch'); assert.equal(T.touch.shown, true); assert.equal(T.app.mode, 'flying'); T.finger('up', 400, 200); T.pads = [pad({ axes: [0.6, 0, 0, 0] })]; T.frame(3); assert.equal(T.touch.shown, false); T.pads = [null]; T.frame(3); assert.equal(T.app.mode, 'paused'); assert.equal(T.ui.data.reason, SAY.padLost); assert.equal(T.app.input.device, 'touch', 'there are no keys to fall back on'); T.app.resume(); T.frame(3); assert.equal(T.touch.shown, true);
}));
test('while thumbs fly nobody hears of a key', () => {
  const bad = (T) => T.ui.toasts.filter((t) => /\bPress [A-Z]|\b[LTFQERY]\b|L3|LT|Esc|Enter|key/.test(t));
  app({}, (T) => {
    const S = T.fly(LONG); T.frame(60 * 6); T.app.restart(); T.until(() => T.app.mode === 'flying'); T.frame(60 * 46); assert.ok(T.ui.toasts.some((t) => t === 'Tap the two arrows to skip ahead.'));
    T.app.act('sbAuto'); T.app.act('sbAuto'); T.app.input.touch.sb = 0.4; T.frame(2); T.app.input.touch.sb = -1; T.frame(2); assert.equal(heard(T, 'You control the speedbrake. Tap AUTO to give it to the computer.'), 2, 'the button and the lever'); T.app.pause(); T.ui.actions.autoland(); T.ui.actions.autoland(); T.app.act('sbAuto'); T.app.pause(); T.app.resume(); T.until(() => T.app.session.state.mach < 1.06, 9000); assert.equal(heard(T, 'Move the stick now, or this landing earns no stars.'), 1); T.app.act('restart'); assert.ok(S); assert.deepEqual(bad(T), []);
  });
  app({ settings: { assist: 'commander' } }, (T) => { T.fly(FLARE); T.app.act('sbAuto'); assert.equal(T.ui.toasts.at(-1), 'You control the speedbrake with the lever.'); assert.deepEqual(bad(T), []); });
});
test('let the computer land, from the pause: asked once, then she flies herself, and the run does not count', () => app({}, (T) => {
  const S = T.fly(FLARE), A = T.ui.actions; T.frame(60); assert.equal(A.canAutoland(), false, 'not without the pause'); assert.equal(A.autoland(), false); T.app.pause(); assert.equal(A.canAutoland(), true); T.ui.toasts.length = 0;
  assert.equal(A.autoland(), SAY.computerAskButton(false)); assert.equal(T.app.mode, 'paused'); assert.equal(S.auto, false); assert.equal(T.ui.toasts.length, 1); T.frame(60 * (APP.sureButton + 1)); assert.equal(typeof A.autoland(), 'string', 'too late: asked again'); T.frame(30); assert.equal(A.autoland(), true); assert.equal(T.app.mode, 'flying'); assert.equal(S.auto, true); assert.equal(T.ui.toasts.at(-1), SAY.computerLands); T.frame(90); assert.equal(S.record.autopilotUsed, true);
  T.app.pause(); assert.equal(A.canAutoland(), false, 'she has her already'); T.ui.toasts.length = 0; T.app.resume(); assert.deepEqual(T.ui.toasts, ['The computer is flying. Move the stick to take over.']); T.frame(90); T.app.input.touch.x = 0.2; T.frame(20); assert.equal(S.auto, true, 'a thumb that rests'); T.app.input.touch.x = 0.6; T.frame(2); assert.equal(S.auto, false); assert.equal(T.ui.toastNow, SAY.youFly);
  T.app.input.touch.x = 0; T.app.pause(); assert.equal(A.canAutoland(), true); assert.equal(A.autoland({ quiet: true }), true, 'nothing left to lose: no question'); T.until(() => S.record.td); T.app.pause(); assert.equal(A.canAutoland(), false, 'she is down'); assert.equal(A.autoland(), false); assert.equal(T.app.mode, 'paused');
}));
test('the question belongs to its page: quiet, forgotten when one carries on, and above Mach 1 it is another one', () => app({}, (T) => {
  const S = T.fly(LONG), A = T.ui.actions; T.frame(60); T.app.pause(); T.ui.toasts.length = 0; assert.equal(A.autoland({ quiet: true }), SAY.computerAskButton(true)); assert.deepEqual(T.ui.toasts, []); T.app.resume(); T.frame(5); T.app.pause(); assert.equal(typeof A.autoland(), 'string'); assert.equal(A.autoland(), true); assert.equal(S.auto, true); assert.match(T.ui.toasts.at(-1), /Move the stick before Mach 1/);
  T.frame(90); T.app.input.touch.y = -0.6; T.frame(2); assert.equal(S.auto, false); assert.equal(S.record.autopilotUsed, false);
}));
test('on a desk the stick does not take her back: there is L', () => app({ phone: undefined }, (T) => { const S = T.fly(FLARE); T.key('KeyL'); T.key('KeyL'); assert.equal(S.auto, true); T.key('ArrowRight', { hold: true }); T.frame(60); assert.equal(S.auto, true); T.key('KeyL'); assert.equal(S.auto, false); }));
test('a thumb on the glass is a stick, a pedal and a lever', () => {
  const I = new Input(), c = { speedbrakeAuto: true, speedbrake: 0 }, s = { wowMain: false, speedbrakeCmd: 0.5 }; I.touch.x = 0.5; I.touch.y = 0.25; I.step(1 / 120, c, s); assert.deepEqual([c.roll, c.pitch], [0.5, 0.25]); I.invertStick = true; I.step(1 / 120, c, s); assert.equal(c.pitch, -0.25);
  I.touch.sb = 0.8; I.step(1 / 120, c, s); assert.deepEqual([c.speedbrakeAuto, c.speedbrake], [false, 0.8]); s.wowMain = true; I.touch.sb = 1; I.touch.brake = 1; I.step(1 / 120, c, s); assert.deepEqual([c.speedbrake, c.brake], [1, 1], 'a commander opens them himself'); c.speedbrakeAuto = true; I.touch.sb = 0; I.step(1 / 120, c, s); assert.deepEqual([c.speedbrakeAuto, c.speedbrake], [true, 1], 'the computer keeps them on the ground'); I.releaseAll(); I.step(1 / 120, c, s); assert.deepEqual([c.roll, c.pitch, c.brake, I.touch.sb], [0, 0, 0, -1]); assert.ok(INPUT.tap > 0);
});

// ------------------------------------------------------------------------------------------------ a finger on the picture
test('a tap: the result after wheels stop, stop and go in a replay, nothing in the air, behind the menu or in the first moment', () => {
  app({}, (T) => { T.tap(); T.frame(5); assert.equal(T.app.mode, 'menu'); T.fly(FLARE); T.frame(5); T.tap(); T.frame(5); assert.equal(T.app.mode, 'flying'); assert.equal(T.canvas.locks, 0); });
  app({}, (T) => { inMode.ended(T); assert.equal(T.touch.shown, true, 'the controls stay as long as the deck they are on'); T.touch.act('chute'); assert.equal(T.app.mode, 'ended'); T.tap(); T.frame(); assert.equal(T.app.mode, 'ended', 'that was the thumb that held the brake'); T.frame(60 * APP.tapAfter); T.finger('down'); T.frame(); assert.equal(T.app.mode, 'ended'); T.finger('up'); T.stage.sunk = 200; T.frame(30); assert.equal(T.app.mode, 'ended', 'the window opens over the deck first: the words would stand on the instruments'); assert.equal(T.touch.shown, false); T.stage.sunk = -1; T.frame(); assert.equal(T.app.mode, 'result'); });
  app({}, (T) => {
    inMode.replay(T); const R = T.app.replay; T.tap(); assert.equal(R.paused, true); T.tap(); assert.equal(R.paused, false); T.finger('down', 300, 300).finger('move', 340, 300).finger('up', 340, 300); assert.equal(R.paused, false, 'a drag'); T.finger('down'); T.frame(60); T.finger('up'); assert.equal(R.paused, false, 'a long finger'); T.finger('down', 1, 1, { on: {} }).finger('up', 1, 1, { on: {} }); assert.equal(R.paused, false, 'on a button');
    R.play.seek(R.play.duration); T.frame(3); T.tap(); assert.equal(R.paused, false); assert.ok(R.play.t < R.play.duration - 1, 'from the beginning'); T.finger('down', 300, 300, { id: 1 }).finger('down', 500, 300, { id: 2 }).finger('up', 500, 300, { id: 2 }); assert.equal(R.paused, false, 'the second finger is nobody'); T.finger('up', 300, 300); assert.equal(R.paused, true);
    const A = T.ui.actions; A.playPause(); assert.equal(R.paused, false); assert.equal(R.auto, true); A.view(); assert.deepEqual([R.auto, R.view], [false, 'cockpit']); T.app.exitReplay(); T.frame(); A.view(); A.playPause(); assert.equal(T.app.mode, 'result', 'only there');
  });
});
test('goals are told in one message while the camera is on its way, the page waits until it has been read, and does not say them again', () => {
  const list = [{ id: 'a', text: 'Land on the runway.' }, { id: 'b', text: 'Earn 3 stars.' }], said = (T) => T.ui.toasts.filter((t) => /^Goals? reached/.test(t)), fly = (T) => { T.fly(FLARE); T.over('landed', 640); T.until(() => T.app.mode === 'ended'); T.app.session.news.goals = list; };
  app({}, (T) => { fly(T); T.ui.toasts.length = 0; T.until(() => said(T).length); assert.equal(T.app.mode, 'ended'); assert.deepEqual(said(T), ['Goals reached: Land on the runway. Earn 3 stars.']); T.until(() => T.app.mode === 'result'); assert.equal(T.ui.data.told, true); });
  app({}, (T) => { fly(T); T.until(() => said(T).length); T.frame(6); T.finger('down'); T.finger('up'); T.frame(2); assert.equal(T.app.mode, 'result'); assert.ok(!T.ui.data.told, 'nobody has read that: the page says it'); });
});
test('a finger that wanders looks around, in a replay and not in the air, and letting go brings the head back', () => {
  app({}, (T) => { inMode.replay(T); T.app.setView('chase'); T.frame(2); const L = T.app.input.look; T.finger('down', 300, 300); T.finger('move', 420, 260); assert.equal(T.stage.rig.shot, 'chase'); assert.equal(L.drag, true); assert.ok(L.x > 0.3 && L.y > 0, 'she turns under it'); const x = L.x; T.frame(30); assert.equal(L.x, x); T.finger('up', 420, 260); assert.equal(L.drag, false); T.frame(120); assert.equal(L.x, 0); T.finger('down', 300, 300); T.finger('move', 420, 260); T.finger('cancel'); assert.equal(L.drag, false); L.x = L.y = 0; T.stage.inside = true; T.finger('down', 300, 300); T.finger('move', 420, 260); assert.ok(L.x < -0.3 && L.y < 0, 'from the seat the world comes along'); T.finger('up'); L.x = L.y = 0; T.stage.inside = false; T.stage.rig.shot = 'tower'; T.finger('down', 300, 300); T.finger('move', 420, 260); assert.equal(L.x, 0); });
  app({}, (T) => { T.fly(FLARE); T.frame(5); T.finger('down', 300, 300).finger('move', 420, 260); assert.equal(T.app.input.look.x, 0, 'that is for the controls on the glass'); });
});

// ------------------------------------------------------------------------------------------------ the page of a phone
test('the page goes away and comes back: a flight waits, everything is let go, the records are written', () => {
  const ways = { hidden: (T) => { T.doc.hidden = true; T.doc.fire('visibilitychange'); }, frozen: (T) => T.doc.fire('freeze'), 'put aside': (T) => T.win.fire('pagehide', { persisted: true }), blur: (T) => T.win.fire('blur') };
  for (const name in ways) app({}, (T) => {
    const S = T.fly(FLARE); T.frame(30); T.app.input.touch.x = 0.7; const n = T.touch.released, P = T.app.progress, save = P.save; let saves = 0; P.save = (...a) => { saves++; return save.apply(P, a); }; ways[name](T); assert.equal(T.app.mode, 'paused', name); assert.equal(T.ui.screen, 'pause'); assert.equal(T.app.input.touch.x, 0); assert.ok(T.touch.released > n); if (name !== 'blur') assert.ok(saves > 0, name);
    const t = S.state.t; T.clock.t += 9e5; T.doc.hidden = false; T.doc.fire('visibilitychange'); T.win.fire('pageshow', { persisted: true }); T.win.fire('focus'); T.frame(30); assert.equal(T.app.mode, 'paused'); assert.equal(S.state.t, t); assert.equal(T.app.session, S); T.app.resume(); T.frame(60); assert.equal(T.app.mode, 'flying'); assert.ok(S.state.t > t);
  });
});
test('the driver takes the picture away while thumbs fly, and the phone is folded before it comes back', () => app({}, (T) => {
  T.fly(FLARE); T.frame(20); T.canvas.fire('webglcontextlost', { preventDefault() {} }); assert.equal(T.app.mode, 'paused'); T.frame(5); assert.equal(T.touch.shown, false); T.size(...TALL); T.frame(quietly); T.canvas.fire('webglcontextrestored'); T.until(() => !T.app.loading); T.frame(5); assert.equal(T.ui.screen, 'pause'); T.app.resume(); T.frame(5); assert.equal(T.app.mode, 'flying'); assert.equal(T.touch.shown, true); assert.equal(T.stage.hands.mode, 'deck'); assert.equal(T.stage.wrong, 0); assert.equal(T.canvas.style.opacity, '1');
}));
test('the screen stays on while there is something to see, and only then; a refusal is not asked about sixty times a second', async () => {
  let given = 0, back = 0, asked = 0, no = false; const wake = () => { asked++; if (no) return Promise.reject(new Error('no')); given++; const l = target({ release() { back++; l.fire('release'); return Promise.resolve(); } }); return Promise.resolve(l); }, wait = async (T, n = 4) => { for (let i = 0; i < n; i++) { T.frame(3); await new Promise((r) => { setImmediate(r); }); } return given - back; };
  const T = bootApp({ phone: OPEN, wake }); try {
    assert.equal(await wait(T), 0, 'menu'); T.fly(FLARE); assert.equal(await wait(T), 1); assert.equal(asked, 1); T.app.pause(); assert.equal(await wait(T), 0); T.app.resume(); assert.equal(await wait(T), 1); inMode.replay(T); assert.equal(await wait(T), 1); T.app.exitReplay(); assert.equal(await wait(T), 0); no = true; T.app.restart(); T.until(() => T.app.mode === 'flying'); const n = asked; await wait(T, 60); assert.equal(asked, n + 1);
  } finally { T.done(); }
  { const T = bootApp({ phone: undefined, wake }); const n = asked; try { T.fly(FLARE); await wait(T); assert.equal(asked, n, 'a desktop is left alone'); } finally { T.done(); } }
  const lone = createAwake({ document: { hidden: false }, navigator: { wakeLock: { request() { throw new Error('SecurityError'); } } } }); lone.step(true, 0.1); assert.equal(lone.on, false); createAwake({ document: {}, navigator: {} }).step(true, 0.1);
});
test('pinch and double tap do nothing where fingers play, and everything where they do not', () => {
  for (const phone of [OPEN, undefined]) app({ phone }, (T) => { for (const [t, type] of [[T.doc, 'gesturestart'], [T.doc, 'dblclick'], [T.canvas, 'touchstart']]) { let stopped = 0; t.fire(type, { preventDefault() { stopped++; } }); assert.equal(stopped, phone ? 1 : 0, type); } });
});
test('a picture goes to the share sheet of the phone; closing it is an answer, a refusal is not', async () => {
  const no = (name) => Promise.reject(Object.assign(new Error(name), { name }));
  for (const [share, files, prints, framed] of [[() => Promise.resolve(), 0, 0], [() => no('AbortError'), 0, 0], [() => no('NotAllowedError'), 1, 0], [() => no('NotAllowedError'), 0, 1, true], [undefined, 1, 0]]) {
    const got = [], T = bootApp({ phone: OPEN, framed, share: share && ((x) => { got.push(x.files[0].name); return share(); }) });
    try { inMode.replay(T); T.app.savePicture(); await new Promise((r) => { setImmediate(r); }); assert.equal(got.length, share ? 1 : 0); assert.deepEqual([T.doc.saved, T.ui.prints.length], [files, prints], String(share)); } finally { T.done(); }
  }
  const T = bootApp({ share: () => assert.fail('not on a desk') }); try { inMode.replay(T); T.app.savePicture(); assert.equal(T.doc.saved, 1); } finally { T.done(); }
});
test('the second half of a double tap on a page does not lower the gear', () => app({}, (T) => { const S = T.fly(FLARE); T.frame(2); T.touch.act('gear'); assert.equal(S.controls.gear, false); T.frame(40); T.touch.act('gear'); assert.equal(S.controls.gear, true); }));

// ------------------------------------------------------------------------------------------------ what the coach and the controls on the glass are told
test('the drill about the speedbrake begins with the lever in the hand; on a desk, and in every other flight, the computer has them', () => {
  const DRILL = missionById('drill-speed');
  app({}, (T) => {
    for (let i = 0; i < 2; i++) {
      const S = i ? (T.app.restart(), T.until(() => T.app.mode === 'flying'), T.app.session) : T.fly(DRILL), c = S.controls; assert.equal(c.speedbrakeAuto, false); assert.ok(c.speedbrake > 0.2 && c.speedbrake < 0.35, `${c.speedbrake}`); T.frame(60);
      assert.ok(!T.ui.toasts.some((t) => t === SAY.brakeYours(button('speedbrakeAuto', 'touch'))), 'he has not taken it from anybody'); assert.ok(Math.abs(S.state.speedbrake - c.speedbrake) < 0.05); T.app.input.touch.sb = 0.6; T.frame(240); assert.equal(c.speedbrake, 0.6); T.app.input.touch.sb = -1; assert.ok(S.state.speedbrake > 0.5, 'the boards follow the thumb');
      T.app.act('sbAuto'); assert.equal(c.speedbrakeAuto, true); assert.equal(T.ui.toasts.at(-1), SAY.brakeComputer); T.frame(5); assert.equal(c.speedbrakeAuto, true); T.ui.toasts.length = 0;
    }
    assert.equal(T.fly(FLARE).controls.speedbrakeAuto, true);
  });
  app({ phone: undefined }, (T) => { const c = T.fly(DRILL).controls; assert.deepEqual([c.speedbrakeAuto, c.speedbrake], [true, 0]); });
});
test('what is flown, how far the stick is pulled and how low the sun stands goes to the glass, every picture', () => {
  app({ env: { sunElev: 3 * RAD, night: 0.2 } }, (T) => {
    T.fly(LONG); T.frame(2); const I = T.ui.info; assert.equal(I.mission, 'sts-135'); assert.equal(I.pull, 0); assert.ok(Math.abs(I.low - 0.8) < 1e-9, 'evening, and a little of it is night already'); T.app.input.touch.y = 0.5; T.frame(2); assert.equal(I.pull, T.app.session.controls.pitch); assert.ok(I.pull > 0.4);
    T.app.input.touch.y = -0.3; T.frame(2); assert.ok(I.pull < -0.2); T.app.pause(); T.frame(2); assert.equal(I.pull, 0, 'nobody holds it'); T.app.input.touch.y = 0; T.ui.actions.autoland(); T.ui.actions.autoland(); T.app.input.touch.y = 0.2; T.frame(2); assert.equal(T.app.session.auto, true); assert.equal(I.pull, 0, 'the computer has her');
    for (const [deg, low] of [[18, 0], [40, 0], [10.5, 0.4], [-5, 0.8]]) { T.stage.place.env = { sunElev: deg * RAD, night: 0.2 }; T.frame(); assert.ok(Math.abs(I.low - low) < 1e-9, `${deg}: ${I.low}`); }
    T.app.fly(missionById('sts-26')); T.until(() => T.app.mode === 'flying'); T.frame(2); assert.equal(T.ui.info.mission, 'sts-26');
  });
  app({}, (T) => { T.fly(FLARE); T.frame(2); assert.deepEqual([T.ui.info.mission, T.ui.info.low], ['drill-flare', 0], 'a place without a sky'); });
});
test('thumbs have the coach for thumbs, and he sees what the stick does', () => {
  app({}, (T) => { const S = T.fly(FLARE), had = S.hints.update; let pull = null; S.hints.update = (s, dt, p) => { pull = p; return had.call(S.hints, s, dt, p); }; T.app.input.touch.y = 0.5; T.frame(3); assert.equal(pull, S.controls.pitch); assert.ok(pull > 0.4); });
  const texts = (phone) => app({ phone }, (T) => { const s = T.fly(missionById('drill-hac')).state; for (let i = 0; i < 60 * 30; i++) { T.app.input[phone ? 'touch' : 'pad'].x = Math.max(-1, Math.min(1, (s.guid.bankCmd - s.roll) * 1.5 - s.p)); T.frame(); } return T.ui.hints.filter(Boolean).join(' | '); }); assert.match(texts(TALL), /Bank about 45 degrees\. Keep/); assert.doesNotMatch(texts(undefined), /Bank about 45 degrees\. Keep/);
});

// ------------------------------------------------------------------------------------------------ the records on a phone
test('what may become of the records: a tab of Safari, the Home Screen, a page inside another, Android, a desk', () => {
  const page = ({ standalone, shown = false, inside = false } = {}) => { const w = { navigator: { standalone }, matchMedia: (q) => ({ matches: shown && /standalone/.test(q) }) }; w.self = w; w.top = inside ? {} : w; return w; };
  assert.equal(recordsExpire(page({ standalone: false }), true), true); assert.equal(recordsExpire(page({ standalone: true }), true), false); assert.equal(recordsExpire(page({ standalone: false, shown: true }), true), false); assert.equal(recordsExpire(page({ standalone: false, inside: true }), true), false); assert.equal(recordsExpire(page({ inside: true }), true), false);
  assert.equal(recordsExpire(page(), true), false, 'Chrome on Android'); for (const o of [{}, { standalone: false }, { inside: true }]) assert.equal(recordsExpire(page(o), false), false, 'a desk');
  const locked = { get top() { throw new Error('SecurityError'); } }; assert.equal(recordsExpire(locked, true), false); assert.equal(recordsExpire({ get navigator() { throw new Error('no'); } }, true), false);
  app({ nav: { standalone: false } }, (T) => assert.equal(T.ui.actions.recordsExpire(), true)); app({ framed: true }, (T) => assert.equal(T.ui.actions.recordsExpire(), false)); app({ phone: undefined, nav: { standalone: false } }, (T) => assert.equal(T.ui.actions.recordsExpire(), false));
});
test('the browser is asked to keep the records after the first landing in them: once, on a phone, and whatever it answers', async () => {
  for (const answer of [() => Promise.resolve(true), () => Promise.reject(new Error('no')), () => { throw new Error('SecurityError'); }]) {
    let n = 0; const T = bootApp({ phone: OPEN, nav: { storage: { persist() { n++; return answer(); } } } });
    try { T.fly(FLARE); T.frame(20); T.end('crash', 20); assert.equal(n, 0, 'nothing to keep yet'); T.app.restart(); T.until(() => T.app.mode === 'flying'); T.app.session.record.autopilotUsed = true; T.end('landed', 640); assert.equal(n, 0, 'nor in what the computer has flown'); for (let i = 0; i < 3; i++) { T.app.restart(); T.until(() => T.app.mode === 'flying'); T.end('landed', 640); assert.equal(n, 1); assert.equal(T.app.mode, 'result'); } } finally { T.done(); }
    await new Promise((r) => { setImmediate(r); });
  }
  app({ phone: undefined, nav: { storage: { persist: () => assert.fail('not on a desk') } } }, (T) => { T.fly(FLARE); T.end('landed', 640); }); app({}, (T) => { T.fly(FLARE); T.end('landed', 640); assert.equal(T.app.mode, 'result', 'a browser that has never heard of it'); });
  for (const navigator of [{}, { storage: {} }, { storage: { persist: () => undefined } }]) createKeeper({ navigator })();
});

// ------------------------------------------------------------------------------------------------ the clock, and who has her
const AT_LEISURE = (T) => { const S = T.fly(LONG); S.controls.clock = S.controls.autopilot = true; T.until(() => S.quiet, 20000); S.controls.clock = S.controls.autopilot = false; T.frame(5); T.sounds.length = T.ui.toasts.length = 0; return S; };
test('the clock button under a resting thumb: told to let go when it is too far over, and then time does run', () => app({}, (T) => {
  const S = AT_LEISURE(T), I = T.app.input.touch, say = SAY.clockStick; I.x = RUN.thumbSkip + 0.05; T.frame(2); T.app.act('time'); assert.deepEqual([S.skipping, T.ui.toasts.at(-1)], [false, say]); assert.deepEqual(T.sounds, ['no'], 'no click of a switch that does nothing');
  I.x = 0.1; T.frame(2); T.app.act('time'); assert.equal(S.skipping, true); assert.equal(T.sounds.at(-1), 'toggle'); assert.equal(T.ui.toastNow, '', 'he has let go'); I.y = -0.1; T.frame(90); assert.equal(S.skipping, true, 'a thumb that lies there'); assert.ok(T.app.rate > 3.9); I.y = RUN.thumbSkip + 0.05; T.frame(2); assert.equal(S.skipping, false, 'and one that flies'); assert.equal(S.auto, false); I.y = 0; T.frame(60); assert.equal(T.app.rate, 1); assert.equal(heard(T, say), 1); assert.equal(S.record.autopilotUsed, false);
}));
test('above Mach 1 as well: a skip does not begin under a hand that would end it', () => app({}, (T) => {
  const S = T.fly(LONG); T.app.input.touch.y = 0.6; T.frame(3); T.app.act('time'); assert.equal(S.skipping, false); assert.equal(T.ui.toasts.at(-1), SAY.clockStick); T.app.input.touch.y = 0; T.frame(3); T.app.act('time'); assert.equal(S.skipping, true); T.frame(20); T.app.input.touch.y = 0.4; T.frame(5); assert.equal(S.skipping, true); T.app.input.touch.y = 0.55; T.frame(3); assert.equal(S.skipping, false); assert.equal(S.auto, false);
}));
test('how much of the stick means "mine" depends on the hand: a thumb, and a gamepad at the same phone', () => {
  app({}, (T) => { const S = T.fly(FLARE); S.controls.autopilot = true; T.frame(60); T.app.input.touch.x = RUN.thumbSkip - 0.03; T.frame(20); assert.equal(S.auto, true); T.app.input.touch.x = RUN.thumbSkip + 0.03; T.frame(2); assert.equal(S.auto, false); });
  app({}, (T) => { const S = T.fly(FLARE); S.controls.autopilot = true; T.frame(30); T.pads = [pad()]; T.frame(2); T.pads = [pad({ axes: [0.55, 0, 0, 0] })]; T.frame(3); const x = Math.abs(S.controls.roll); assert.ok(x > RUN.skipStick && x < RUN.thumbSkip, `${x}`); assert.equal(S.auto, false); });
  app({ phone: undefined }, (T) => { const S = AT_LEISURE(T); T.key('ArrowRight', { hold: true }); T.frame(3); T.app.act('time'); assert.ok(!T.ui.toasts.includes(SAY.clockStick)); T.key('ArrowRight'); T.frame(30); T.sounds.length = 0; T.app.act('time'); assert.equal(S.skipping, true); assert.deepEqual(T.sounds, ['toggle']); });
  assert.equal(RUN.skipStick, 0.3, 'keys, mouse and gamepad as ever'); const share = (m) => 0.55 * m + 0.45 * m * m * m; assert.ok(Math.abs(share(RUN.thumbSkip) - RUN.skipStick) < 0.02, 'the same way under the thumb');
});
test('a brush of the lever while the computer flies takes nothing from it, and afterwards the lever works', () => app({}, (T) => {
  const S = T.fly(FLARE), c = S.controls, I = T.app.input.touch; c.autopilot = true; T.frame(30); I.sb = 0.9; T.frame(20); I.sb = -1; T.frame(5); assert.equal(c.speedbrakeAuto, true); I.x = 0.7; T.frame(2); I.x = 0; T.frame(20); assert.equal(S.auto, false); assert.equal(c.speedbrakeAuto, true); I.sb = 0.7; T.frame(3); assert.deepEqual([c.speedbrakeAuto, c.speedbrake], [false, 0.7]);
}));

// ------------------------------------------------------------------------------------------------ the pause
test('a question in a pause does not survive a fold, nor another pause', () => app({}, (T) => {
  const S = T.fly(FLARE), A = T.ui.actions; T.frame(60); T.app.pause(); assert.equal(typeof A.autoland(), 'string'); T.size(...TALL); T.frame(quietly); assert.equal(typeof A.autoland(), 'string', 'asked again on the new page'); assert.equal(S.auto, false); assert.equal(T.app.mode, 'paused');
  T.app.resume(); T.frame(5); T.app.pause(); assert.equal(typeof A.autoland(), 'string'); T.ui.screen = null; T.frame(3); assert.equal(T.ui.screen, 'pause', 'put back by the net'); assert.equal(typeof A.autoland(), 'string'); assert.equal(A.autoland(), true); assert.equal(S.auto, true);
}));
test('the picture was taken away and is back: so is the whole pause, with the reason it had', () => {
  for (const [phone, before, reason] of [[OPEN, () => {}, undefined], [OPEN, (T) => { T.pads = [pad()]; T.frame(3); T.pads = [pad({ axes: [0.6, 0, 0, 0] })]; T.frame(3); T.pads = [null]; T.frame(3); }, SAY.padLost], [undefined, () => {}, undefined]]) app({ phone }, (T) => {
    T.fly(FLARE); T.frame(20); before(T); const may = [], show = T.ui.show; T.ui.show = (name, data) => { const r = show.call(T.ui, name, data); if (name === 'pause') may.push(T.ui.actions.canAutoland()); return r; };
    T.canvas.fire('webglcontextlost', { preventDefault() {} }); T.frame(5); T.canvas.fire('webglcontextrestored'); T.until(() => !T.app.loading); T.frame(3); assert.equal(T.app.mode, 'paused'); assert.equal(T.ui.screen, 'pause'); assert.equal(may.at(-1), true, 'the computer could land her again'); assert.equal(T.ui.data.reason, reason);
  });
});
test('a notice came over a flight and went: in the hand there is the pause, on a desk she goes on', () => {
  for (const phone of [SIDE, undefined]) app({ phone }, (T) => {
    const S = T.fly(FLARE); T.frame(60); T.ui.notice('small'); T.frame(20); const t = S.state.t; T.frame(20); assert.equal(S.state.t, t); T.ui.notice(null); T.frame(2);
    if (phone) { assert.equal(T.app.mode, 'paused'); assert.equal(T.ui.screen, 'pause'); assert.equal(T.ui.data.reason, undefined); T.frame(60); assert.equal(S.state.t, t); T.app.resume(); }
    T.frame(120); assert.equal(T.app.mode, 'flying'); assert.ok(S.state.t > t);
  });
});

// ------------------------------------------------------------------------------------------------ a phone gets warm
const draws = (T, frames = 60) => { const n = T.stage.drawn; T.frame(frames); return T.stage.drawn - n; };
test('under the page of a landing the picture stands still: none is drawn until something changes, and nothing is measured of that', () => { for (const phone of [OPEN, SHUT]) app({ phone }, (T) => {
  T.fly(FLARE); assert.equal(draws(T, 60 * 6), 60 * 6, 'in the air every picture'); T.end('landed', 640); T.frame(60 * 3); let judged = 0; const G = T.app.governor, f = G.frame; G.frame = (...a) => { judged++; return f.apply(G, a); }; assert.equal(draws(T, 600), 0); T.finger('down').finger('up'); assert.equal(draws(T), 0); assert.equal(judged, 0);
  T.app.startReplay(); T.until(() => T.app.mode === 'replay'); T.frame(60 * 6); assert.equal(draws(T), 60, 'a film has all of them'); assert.ok(judged > 60);
}); });
test('the menu stands still: no pictures at all, and nothing is measured of that', () => { for (const phone of [OPEN, SHUT, undefined]) app({ phone }, (T) => { T.frame(5); let judged = 0; T.app.governor.frame = () => { judged++; }; assert.equal(draws(T, 600), 0); assert.equal(judged, 0); }); });
/** Callbacks after these ms, over and over. Returns what frame() got. */
function screen(sixty, gaps, callbacks) { let cb = null, t = 1000; const got = [], loop = createLoop((dt, render, raw) => got.push(raw), { sixty, raf: (f) => { cb = f; return 1; }, caf() {} }); loop.start(); const run = (g, n) => { for (let i = 0; i < n; i++) { t += g[i % g.length]; cb(t); } }; run(gaps, callbacks); return { got, loop, run }; }
const yes = () => true, about = (list, ms) => list.every((d) => Math.abs(d * 1000 - ms) < 1.1);
test('a phone that shows 120 pictures a second gets sixty even ones, and no other screen is touched', () => {
  const A = screen(yes, [8, 8, 9], 600); const n = A.got.length; A.run([8, 8, 9], 120); assert.equal(A.got.length - n, 60); assert.ok(about(A.got.slice(-200), 16.7), A.got.slice(-6).join(' ')); assert.ok(A.got.slice(3).findIndex((d) => d > 0.015) < 100, 'soon');
  for (const [what, gaps] of [['60', [17, 16, 17]], ['90', [11, 11, 11.3]], ['50', [20]], ['30', [33, 34]]]) assert.equal(screen(yes, gaps, 600).got.length, 600, what); assert.equal(screen(() => false, [8.3], 600).got.length, 600, 'a fast monitor on a desk'); assert.equal(screen(null, [8.3], 600).got.length, 600);
  // It saves power: thirty a second at once, or sixty. Half of that would be seen.
  for (const slow of [33.3, 16.7]) { const B = screen(yes, [8.3], 600); assert.equal(B.loop.halved, true); B.run([slow], LOOP.late + 3); assert.equal(B.loop.halved, false); const k = B.got.length; B.run([slow], 100); assert.equal(B.got.length - k, 100); }
  // Pictures that take 8 to 16 ms: some callbacks come late, some do not, and what comes out would stutter. The card can do sixty.
  const C = screen(yes, [8.3, 16.7, 8.3], 600); assert.ok(C.got.length < 600, 'tried'); const D = screen(yes, [8.3], 6000); let flips = 0, was = D.loop.halved; for (let i = 0; i < 3000; i++) { D.run([i % 2 ? 8.3 : 16.7], 1); if (D.loop.halved !== was) { flips++; was = D.loop.halved; } } assert.ok(flips <= 12, `${flips} times in half a minute`);
  const E = screen(yes, [8.3], 600); E.run([4000], 1); assert.equal(E.loop.halved, true, 'the page was away'); E.loop.setManual(true); E.loop.setManual(false); assert.ok(E.loop.halved);
});
test('a page inside another one gets half its pictures until it is touched: nothing is measured of that', () => {
  const count = (o, before) => app(o, (T) => { let n = 0; const G = T.app.governor, f = G.frame, fresh = G.fresh; let anew = 0; G.frame = (...a) => { n++; return f.apply(G, a); }; G.fresh = () => { anew++; return fresh.call(G); }; T.fly(FLARE); n = 0; T.frame(100, 33.3); assert.equal(n, before); T.finger('down').finger('up'); T.frame(30); assert.equal(n, before + 30); T.finger('down').finger('up'); return anew; });
  assert.equal(count({ framed: true }, 0), 1); assert.equal(count({}, 100), 0); assert.equal(count({ framed: true, phone: undefined }, 100), 0);
});

// ------------------------------------------------------------------------------------------------ and the rest
test('a page that forbids to keep the screen on is asked three times at most, and once more when somebody comes back', async () => {
  const flight = async (name, inside, ask) => {
    const doc = target({ hidden: false }), win = { document: doc, navigator: { wakeLock: { request: () => { n++; return ask ? ask() : Promise.reject(Object.assign(new Error(name), { name })); } } } }; win.self = win; win.top = inside ? {} : win; let n = 0; const A = createAwake(win), minute = async () => { const from = n; for (let i = 0; i < 60; i++) { A.step(true, 1); await null; await null; await null; } return n - from; };
    const first = await minute(), later = await minute(); doc.hidden = true; doc.fire('visibilitychange'); const away = await minute(); doc.hidden = false; doc.fire('visibilitychange'); return [first, later, away, await minute(), A];
  };
  assert.deepEqual((await flight('NotAllowedError', true)).slice(0, 4), [1, 0, 0, 1], 'the page around it forbids it'); assert.deepEqual((await flight('NotAllowedError', false)).slice(0, 4), [3, 0, 0, 3], 'the battery is low, perhaps'); assert.deepEqual((await flight('AbortError', true)).slice(0, 4), [3, 0, 0, 3]);
  const lock = target({ release: () => Promise.resolve() }), fine = await flight('', false, () => Promise.resolve(lock)); assert.deepEqual(fine.slice(0, 4), [1, 0, 0, 0]); assert.equal(fine[4].on, true); lock.fire('release'); fine[4].step(true, 1); await null; await null; assert.equal(fine[4].on, true, 'the system took it, and gives it again');
});
test('a crash: the card knows whether the computer was flying, or somebody', () => {
  for (const [phone, auto] of [[OPEN, true], [OPEN, false], [undefined, true]]) app({ phone }, (T) => { const S = T.fly(FLARE); T.frame(30); S.controls.autopilot = auto; T.frame(10); S.record.outcome = 'crash'; S.record.crash = { reason: 'TERRAIN', t: S.state.t, z: 900, x: 0, sink: 30, eas: 120 }; T.until(() => T.app.mode === 'result', 900); assert.equal(S.card.facts.computer, auto); });
});
