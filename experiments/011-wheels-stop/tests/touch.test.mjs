// Fingers on the glass: what they mean (src/ui/thumbs.js), that none of them ever sticks (src/ui/touch.js, on a page made of nothing), and whether people can land her with a thumb (thumbs.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { BigButton, Lever, LEVER_GRIP, shapeThumb, Thumbs, ThumbStick, THUMB } from '../src/ui/thumbs.js';
import { computeLayout } from '../src/shared/layout.js';
import { createControls, createState, CHUTE, GEAR, PHASE } from '../src/shared/state.js';
import { FT2M, KT2MS, RAD } from '../src/shared/units.js';
import { Input } from '../src/game/input.js';
import { FAILURES } from '../src/sim/failures.js';
import { GROUND } from '../src/sim/contact.js';
import { Sim } from '../src/sim/sim.js';
import { FEEL } from '../src/sim/vehicle.js';
import { surveyThumbs } from './thumbs.mjs';
import { page } from './ui.fixtures.mjs';

const near = (a, b, d = 0.02, m = '') => assert.ok(Math.abs(a - b) <= d, `${m} ${a} is not ${b}`);
const glass = (r = 76) => { const s = new ThumbStick(); s.fit(r, 0, 0, 951, 585); return s; };
const rate = (v) => FEEL.linear * v + (1 - FEEL.linear) * v * v * v;               // what the sim makes of a stick
const air = (o = {}) => Object.assign(createState(), { t: 20, radAlt: 250 * FT2M, gs: 140, speedbrakeCmd: 0.4, speedbrakeAuto: true, failures: [] }, o);
const ground = (o = {}) => air({ t: 90, phase: PHASE.ROLLOUT, radAlt: 0, wowMain: true, gear: GEAR.DOWN, gs: 180 * KT2MS, ...o });

// ------------------------------------------------------------------------------------------------ the stick
test('the stick is where the finger lands, wherever that is, and neutral there', () => {
  const s = glass(); for (const [x, y] of [[843, 485], [700, 300], [600, 450]]) { s.down(x, y); s.move(x, y); assert.deepEqual([s.x, s.y], [0, 0]); s.move(x, y + 38); near(rate(s.y), (0.5 - THUMB.dead) / (1 - THUMB.dead), 0.012, 'half the way is half the rate'); assert.equal(s.x, 0); s.up(); assert.deepEqual([s.on, s.x, s.y], [false, 0, 0]); }
  s.move(700, 400); assert.deepEqual([s.x, s.y], [0, 0], 'a finger that is not on it says nothing');
});
test('full travel is full stick, down is toward the pilot, right is right', () => {
  const s = glass(); s.down(700, 300); s.move(700, 377); near(s.y, 1, 0.001); s.down(700, 300); s.move(700, 223); near(s.y, -1, 0.001); s.down(700, 300); s.move(777, 300); near(s.x, 1, 0.001); assert.equal(s.y, 0);
});
test('a finger that went too far is answered at once when it turns back', () => {
  const s = glass(); s.down(700, 200); s.move(700, 420); near(s.y, 1, 0.001); s.move(700, 400); assert.ok(s.y < 0.97, `${s.y}`); const y0 = s.y; s.move(700, 380); assert.ok(s.y < y0 - 0.03); s.move(700, 430); assert.equal(s.y, 1);
  s.down(700, 300); s.move(860, 340); const y = s.y; s.move(900, 340); assert.equal(s.y, y, 'the other axis does not come along');
});
test('neutral stays where the thumb landed, however far it has been, and the scale is the usual one again after that', () => {
  const s = glass(50); s.down(309, 472); for (const y of [430, 380, 430, 472]) s.move(309, y); assert.equal(s.y, 0); assert.deepEqual([s.ox, s.oy], [309, 472]); s.move(309, 497); const half = s.y; s.up(); s.down(309, 472); s.move(309, 497); near(half, s.y, 0.02);
  s.down(400, 300); for (const [x, y] of [[480, 300], [320, 300], [401, 300]]) s.move(x, y); assert.equal(s.x, 0); s.move(375, 300); near(s.x, -shapeThumb(0.5), 0.03, 'the other side does not remember');
  for (let y = 472, was = 9, i = 0; i < 2; i++) { s.down(309, y); s.move(309, y + 100); for (let d = 98; d > 6; d -= 2) { s.move(309, y + d); assert.ok(s.y <= was || d < 0.12 * 50 + 2, `${d}`); was = s.y; } was = 9; }
});
test('behind the dead zone the rate goes with the way of the thumb, and full is still full; on the wheels she steers with the way', () => {
  for (let k = THUMB.dead + 0.01; k <= 1; k += 0.01) { const want = (k - THUMB.dead) / (1 - THUMB.dead); assert.ok(Math.abs(rate(shapeThumb(k)) - want) <= 0.02 * want, `${k}`); assert.equal(shapeThumb(-k), -shapeThumb(k)); near(shapeThumb(k, 0, false), want, 1e-9); } assert.equal(shapeThumb(1), 1);
  const s = glass(); s.wheels = true; s.down(700, 300); s.move(738, 300); near(s.x, (0.5 - THUMB.dead) / (1 - THUMB.dead), 0.01);
});
test('a pull that goes over the edge of the glass stands for a moment, any other lift is neutral at once', () => {
  const go = (x, y, to, o = {}) => { const H = hands([594, 368]); H.t.down(1, 'stick', x, y); for (const [a, b] of to) H.t.move(1, a, b); H.t.up(1); const at = (t, more) => { H.t.update(air({ t, ...more }), true); return H.T.y; }; return { ...H, at }; };
  const a = go(517, 329, [[517, 350], [517, 366]]); assert.ok(a.T.y > 0.9, `${a.T.y}`); assert.ok(a.at(20.1) > 0.9); assert.ok(a.at(20.28) > 0.9); assert.equal(a.at(20.31), 0); assert.equal(a.t.stick.slid, false);
  assert.equal(go(517, 250, [[517, 280], [517, 300]]).T.y, 0, 'in the middle'); assert.equal(go(517, 340, [[517, 366], [517, 352]]).T.y, 0, 'on the way back'); assert.equal(go(517, 355, [[517, 366]]).T.y, 0, 'hardly pulled'); assert.ok(go(517, 310, [[517, 340], [517, 352]]).T.y > 0.8, 'a quick one is gone before the glass has seen it at the edge');
  const side = go(560, 270, [[575, 270], [591, 270]]); assert.ok(side.T.x > 0.5); side.at(20.4); assert.equal(side.T.x, 0);
  const b = go(517, 329, [[517, 366]]); b.t.down(2, 'stick', 517, 300); assert.equal(b.T.y, 0, 'the thumb is back'); const c = go(517, 329, [[517, 366]]); c.t.release(); assert.deepEqual({ ...c.T }, REST); assert.equal(c.at(20.1), 0);
  assert.equal(go(517, 329, [[517, 366]]).at(20.05, { wowMain: true }), 0, 'touchdown'); const d = go(517, 329, [[517, 366]]); d.t.setLayout(computeLayout({ w: 382, h: 580, touch: true })); assert.equal(d.T.y, 0, 'another shape'); assert.equal(go(517, 329, [[517, 366]]).at(3), 0, 'another run');
});
test('near the middle is the middle, a long pull may lean, and there is no step at the edge of it', () => {
  assert.equal(shapeThumb(THUMB.dead), 0); assert.ok(shapeThumb(THUMB.dead + 0.01) < 0.02); assert.equal(shapeThumb(1), 1); assert.equal(shapeThumb(-1), -1); assert.equal(shapeThumb(0.15, 0.9), 0); assert.ok(shapeThumb(0.15, 0) > 0.05); assert.equal(shapeThumb(NaN), 0);
  let was = -1; for (let k = -1; k <= 1.0001; k += 0.01) { const v = shapeThumb(k); assert.ok(v >= was && v - was < 0.02, `${k}`); was = v; }
});
test('a finger that only trembles does not move her', () => {
  const s = glass(); s.down(700, 300); s.move(700, 330); s.move(700.3, 330.3); const y = s.y; for (let i = 0; i < 40; i++) { s.move(700 + (i % 2 ? 0.3 : -0.3), 330 + (i % 3 ? 0.3 : -0.3)); assert.equal(s.y, y); assert.equal(s.x, 0); }
});
test('close to the edge of the glass there is still a full stick, and never more than one', () => {
  const s = glass(); s.down(843, 530); s.move(843, 579); near(s.y, 1, 0.03); s.down(843, 530); s.move(843, 540); const a = s.y; s.down(700, 300); s.move(700, 310); near(a, s.y, 0.02, 'around the middle it is the same stick');
  s.down(843, 583); s.move(843, 585); assert.ok(s.y < 0.25, `a finger at the very edge does not get a stick of two pixels: ${s.y}`);
});

// ------------------------------------------------------------------------------------------------ the lever
test('the lever moves from where it is, up is open, and only a finger that means it moves it', () => {
  const l = new Lever(); l.way = 100; l.grab(400, 0.4); l.move(397); assert.equal(l.held, false); l.move(394); assert.equal(l.held, true); near(l.at, 0.4); l.move(364); near(l.at, 0.7); l.move(200); assert.equal(l.at, 1); l.move(230); near(l.at, 0.7, 0.01, 'its end came along'); l.move(900); assert.equal(l.at, 0); l.drop(); assert.equal(l.on, false); l.move(100); assert.equal(l.at, 0);
});

// ------------------------------------------------------------------------------------------------ the big button
test('gear, then chute, then brakes', () => {
  const b = new BigButton(); b.update(air(), true); assert.equal(b.job, 'gear'); assert.equal(b.press(air(), true), 'gear'); b.lift(); b.update(ground(), true); assert.equal(b.job, 'chute'); assert.equal(b.press(ground({ t: 91 }), true), 'chute'); b.lift(); b.update(ground({ t: 91.1 }), true); assert.equal(b.job, 'brake'); assert.equal(b.press(ground({ t: 92 }), true), 'brake');
  const c = new BigButton(); c.update(ground(), false); assert.equal(c.job, 'brake', 'no chute on this one');
});
test('it never changes under a finger, and not back', () => {
  const b = new BigButton(); b.update(air(), true); b.press(air(), true); b.update(ground(), true); assert.equal(b.job, 'gear'); b.lift(); b.update(ground({ t: 90.1 }), true); assert.equal(b.job, 'chute'); b.update(air({ t: 91 }), true); assert.equal(b.job, 'chute', 'a bounce is no new approach'); b.update(ground({ t: 95, chute: CHUTE.FULL }), true); b.update(ground({ t: 96 }), true); assert.equal(b.job, 'brake');
});
test('a press that comes just after it has changed by itself still means the chute', () => {
  const b = new BigButton(); b.update(ground(), true); b.update(ground({ t: 100, gs: 60 * KT2MS }), true); assert.equal(b.job, 'brake'); assert.equal(b.press(ground({ t: 100.1, gs: 60 * KT2MS }), true), 'chute'); b.lift(); b.update(ground({ t: 101 }), true); assert.equal(b.press(ground({ t: 101 }), true), 'brake');
});
test('high up a press is no order for the gear, however long: a thumb rests there. It says so, and the second one is', () => {
  const b = new BigButton(), s = air({ radAlt: 9000 * FT2M }), at = (t, rate) => b.update({ ...s, t }, true, rate); at(20); assert.equal(b.press(s, true), ''); assert.equal(b.word, true); at(27); assert.equal(b.word, true); b.lift(); at(28.9); assert.equal(b.word, true); assert.equal(b.press({ ...s, t: 28.9 }, true), 'gear'); assert.equal(b.word, false); b.lift();
  b.reset(); at(30); b.press({ ...s, t: 30 }, true); b.lift(); at(32.1); assert.equal(b.word, false, 'too late'); assert.equal(b.press({ ...s, t: 32.1 }, true), ''); b.lift();
  b.reset(); at(40, 2); b.press({ ...s, t: 40 }, true); at(41, 2); b.lift(); at(44.5, 2); assert.equal(b.word, true, 'a clock at double speed takes nothing away'); assert.equal(b.press({ ...s, t: 44.5 }, true), 'gear'); b.update({ ...s, t: 44.6, gear: GEAR.TRANSIT }, true); assert.equal(b.word, false);
});
test('the brake may be held from the moment it is there: an easy pedal before its time, all of it from then on', () => {
  const { t, T, L } = hands(), at = (kt, o) => { const s = ground({ t: 90 + (200 - kt) / 10, gs: kt * KT2MS, chute: CHUTE.FULL, ...o }); t.update(s, true); return T.brake; };
  at(200); assert.equal(t.big.job, 'brake'); t.down(1, 'big', L.action.x, L.action.y); assert.equal(T.brake, THUMB.easy); assert.ok(THUMB.easy <= GROUND.brakeFree); assert.equal(at(150, { wowNose: true }), THUMB.easy); assert.equal(at(141), THUMB.easy, 'the nose is up'); assert.equal(at(140, { wowNose: true }), 1); assert.equal(at(139), 1, 'and stays'); t.up(1); assert.equal(T.brake, 0); at(138, { wowNose: true }); t.down(1, 'big', L.action.x, L.action.y); assert.equal(T.brake, 1); t.release(); assert.equal(T.brake, 0);
});
test('another run starts with the gear', () => { const b = new BigButton(); b.update(ground(), true); assert.equal(b.job, 'chute'); b.update(air({ t: 0 }), true); assert.equal(b.job, 'gear'); });

// ------------------------------------------------------------------------------------------------ all fingers
function hands(size = [951, 585], s = air(), o = {}) { const input = new Input(), acts = [], t = new Thumbs({ input, act: (a) => acts.push(a) }), L = computeLayout({ w: size[0], h: size[1], touch: true, ...o }); t.setLayout(L); t.update(s, true); return { t, input, acts, L, s, T: input.touch }; }
const REST = { x: 0, y: 0, brake: 0, sb: -1 };
test('stick, brake and lever at the same time, each with its own finger', () => {
  const rolling = ground({ chute: CHUTE.FULL, wowNose: true, gs: 60 }), { t, T, L } = hands(undefined, rolling); t.update(rolling, true); t.down(1, 'stick', L.stick.x, 300); t.down(2, 'big', L.action.x, L.action.y); t.down(3, 'lever', L.lever.x, 500); t.move(1, L.stick.x, 350); t.move(3, L.lever.x, 490); t.move(3, L.lever.x, 460);
  assert.ok(T.y > 0.5); assert.equal(T.brake, 1); assert.ok(T.sb > 0.4 && T.sb < 1); t.up(2); assert.equal(T.brake, 0); assert.ok(T.y > 0.5, 'the others stay'); t.up(1); assert.equal(T.y, 0); t.up(3); t.update(ground(), true); assert.deepEqual({ ...T }, REST);
});
test('the last word of the lever is heard before it is let go, and one that was only touched leaves the boards to the computer', () => {
  const { t, T, L, s } = hands(); t.down(1, 'lever', L.lever.x, 500); t.move(1, L.lever.x, 498); assert.equal(T.sb, -1); t.move(1, L.lever.x, 490); t.move(1, L.lever.x, 420); const sb = T.sb; assert.ok(sb > 0.5); t.up(1); assert.equal(T.sb, sb, 'a flick within one frame'); t.update(s, true); assert.equal(T.sb, sb >= 0 ? -1 : sb);
});
test('two fingers on the stick: the first flies, and when it goes the second begins in the middle', () => {
  const { t, T } = hands(); t.down(1, 'stick', 800, 400); t.move(1, 800, 460); const y = T.y; t.down(2, 'stick', 700, 500); t.move(2, 700, 300); assert.equal(T.y, y); t.up(1); assert.deepEqual([T.x, T.y], [0, 0]); t.move(2, 700, 340); assert.ok(T.y > 0.4); t.up(2); assert.deepEqual({ ...T }, REST);
});
test('a finger that rests in the zone of the stick does not fly, whether it was there first or not: the thumb does, from where it landed', () => {
  const a = hands(), { t, T } = a; t.down(1, 'stick', 843, 453); t.move(1, 843, 471); t.down(2, 'stick', 939, 231); t.up(1); assert.deepEqual({ ...T }, REST); t.down(1, 'stick', 843, 453); t.move(1, 843, 455); assert.deepEqual({ ...T }, REST, 'landed again beside it, and not measured from there'); t.move(1, 843, 513); const y = T.y; assert.ok(y > 0.8 && T.x === 0); t.move(2, 940, 233); assert.equal(T.y, y); t.up(2); assert.equal(T.y, y); t.up(1); assert.deepEqual({ ...T }, REST);
  const b = hands(); b.t.down(2, 'stick', 939, 231); b.t.move(2, 943, 236); b.t.down(1, 'stick', 843, 453); b.t.move(1, 843, 513); near(b.T.y, y, 1e-9, 'there before the thumb, and not quite still'); assert.equal(b.T.x, 0); b.t.up(1); assert.deepEqual([b.T.x, b.T.y], [0, 0], 'it begins in the middle'); b.t.down(1, 'stick', 800, 400); b.t.move(1, 860, 400); assert.ok(b.T.x > 0.8 && b.T.y === 0, 'as often as you like');
});
test('a pull in earnest is never taken away by a third finger, nor the lever by a second one', () => {
  const { t, T, L } = hands(); t.down(1, 'lever', L.lever.x, 480); t.down(2, 'stick', 843, 453); t.move(2, 843, 473); const y = T.y; assert.ok(y > 0.3); t.up(1); t.down(3, 'stick', 900, 300); t.move(3, 900, 302); assert.equal(T.y, y); t.move(3, 960, 380); assert.deepEqual([T.x, T.y], [0, y]); t.up(3); assert.deepEqual([T.x, T.y], [0, y]); t.up(2); assert.deepEqual({ ...T }, REST);
  const l = hands(); l.t.down(1, 'look', 400, 200); l.t.down(2, 'lever', L.lever.x, 500); l.t.up(1); l.t.down(1, 'lever', L.lever.x, 460); l.t.move(1, L.lever.x, 400); assert.equal(l.T.sb, -1, 'he came second'); l.t.move(2, L.lever.x, 490); l.t.move(2, L.lever.x, 470); assert.ok(l.T.sb > l.s.speedbrakeCmd);
});
test('whatever happens, nothing stays pressed', () => {
  for (const end of [(t) => t.release(), (t) => t.setLayout(computeLayout({ w: 669, h: 867, touch: true })), (t) => { t.up(1); t.up(2); t.up(3); t.up(4); t.update(air(), true); }]) {
    const { t, T, input } = hands(undefined, ground({ chute: CHUTE.FULL })); t.big.update(ground({ chute: CHUTE.FULL }), true); t.down(1, 'stick', 800, 400); t.move(1, 860, 470); t.down(2, 'big', 60, 500); t.down(3, 'lever', 150, 500); t.move(3, 150, 480); t.move(3, 150, 440); t.down(4, 'look', 400, 200); t.move(4, 460, 200); assert.equal(input.look.drag, true);
    end(t); assert.deepEqual({ ...T }, REST); assert.equal(input.look.drag, false); assert.equal(t.many, 0); assert.equal(t.stick.on || t.lever.on || t.big.held, false); t.move(1, 100, 100); assert.deepEqual({ ...T }, REST, 'and a finger from before means nothing any more');
  }
});
test('the same finger twice, a seventh finger, a finger nobody knows', () => {
  const { t, T } = hands(); t.up(99); t.move(99, 1, 1); t.down(1, 'stick', 800, 400); t.move(1, 800, 470); t.down(1, 'stick', 700, 400); assert.equal(T.y, 0); assert.equal(t.many, 1); for (let i = 2; i < 12; i++) t.down(i, 'look', 400, 200); assert.equal(t.many, 6); for (let i = 1; i < 12; i++) t.up(i); assert.equal(t.many, 0);
});
test('small buttons act once, AUTO only gives the boards back, a tap on the picture is no look', () => {
  const { t, acts, input } = hands(); for (const p of ['pause', 'view', 'clock', 'auto']) { t.down(1, p, 30, 30); t.up(1); } assert.deepEqual(acts, ['pause', 'camera', 'time']); t.update(air({ speedbrakeAuto: false }), true); t.down(1, 'auto', 150, 350); assert.equal(acts.at(-1), 'sbAuto'); t.up(1);
  t.down(1, 'look', 400, 200); t.move(1, 404, 202); assert.equal(input.look.drag, false); t.move(1, 440, 200); t.move(1, 480, 200); assert.equal(input.look.drag, true); assert.ok(input.look.x < 0, 'the picture comes along with the finger'); t.up(1); assert.equal(input.look.drag, false);
});
test('gear by thumb: at once below 1,500 ft, with the second press above', () => {
  const a = hands(); a.t.down(1, 'big', 60, 500); assert.deepEqual(a.acts, ['gear']);
  const b = hands(undefined, air({ radAlt: 9000 * FT2M })); b.t.down(1, 'big', 60, 500); assert.deepEqual(b.acts, []); b.t.update(air({ radAlt: 9000 * FT2M, t: 23 }), true); b.t.up(1); assert.deepEqual(b.acts, []); assert.equal(b.t.big.word, true); b.t.down(1, 'big', 60, 500); assert.deepEqual(b.acts, ['gear']); b.t.up(1); assert.equal(b.t.big.word, false);
});

// ------------------------------------------------------------------------------------------------ the page
async function shell(size = [951, 585], fly = air(), settings = {}) {
  const P = page(); globalThis.document = P.doc; const { createTouch, LAMPS } = await import('../src/ui/touch.js'); P.root = P.make('div'); const input = new Input(), acts = [], touch = createTouch(P.root, { input, act: (a) => acts.push(a), sound() {}, settings }), info = { device: 'touch', chute: true, assist: 'pilot', coach: true, night: 0, outside: false, canSkip: false };
  const lay = (w, h, o) => touch.setLayout(computeLayout({ w, h, touch: true, ...o })), frame = (s = fly, on = true) => { touch.update(s, info); touch.show(on); }; lay(...size); frame();
  const ev = (type, id, part, x, y, o = {}) => { const e = () => ({ pointerId: id, pointerType: 'touch', clientX: x, clientY: y, target: P.find(touch.el, part), ...o }); P.win.fire(type, e()); if (type === 'pointerdown' && part) touch.el.fire(type, e()); };   // the window hears of all of them, the controls only of what lands on them
  const of = (cls, e = P.root) => { for (const k of e.kids || []) if (k.nodeType) { if (k.classList.contains(cls)) return k; const f = of(cls, k); if (f) return f; } return null; };
  return { ...P, touch, input, acts, info, lay, frame, ev, of, T: input.touch, LAMPS, el: touch.el };
}
test('a finger down, along and up again, and one that slides off is still ours', async () => {
  const S = await shell(); S.ev('pointerdown', 7, 'stick', 800, 400); assert.deepEqual(S.made.caught, [7]); S.ev('pointermove', 7, null, 800, 450); assert.ok(S.T.y > 0.5); S.ev('pointermove', 7, null, 100, 450); near(S.T.x, -1, 1e-6); S.ev('pointerup', 7, null, 100, 450); assert.deepEqual({ ...S.T }, REST);
});
test('cancelled, lost, called away: every way a finger can vanish lets go', async () => {
  const S = await shell(), pull = () => { S.ev('pointerdown', 7, 'stick', 800, 400); S.ev('pointermove', 7, null, 800, 450); assert.ok(S.T.y > 0.5); };
  for (const [what, go] of Object.entries({
    pointercancel: () => S.ev('pointercancel', 7), 'capture lost': () => S.el.fire('lostpointercapture', { pointerId: 7 }), blur: () => S.win.fire('blur'), pagehide: () => S.win.fire('pagehide'), hidden: () => { S.doc.hidden = true; S.doc.fire('visibilitychange'); S.doc.hidden = false; },
    'an empty glass': () => S.win.fire('touchend', { touches: [] }), 'touches cancelled': () => S.win.fire('touchcancel', { touches: [] }), 'a card': () => S.touch.show(false), 'another shape': () => S.lay(669, 867), release: () => S.touch.release(),
  })) { S.frame(); pull(); go(); assert.deepEqual({ ...S.T }, REST, what); assert.equal(S.touch.hand.many, 0, what); }
  S.lay(951, 585); S.frame(); pull(); S.el.fire('lostpointercapture', { pointerId: 7, target: S.find(S.el, 'stick') }); assert.ok(S.T.y > 0.5, 'from the part to the whole is no loss'); S.win.fire('touchend', { touches: [{}] }); assert.ok(S.T.y > 0.5, 'another finger went');
});
test('a toolbar that goes and a safe area that comes take nothing out of the hand, another shape does, and the same shape is no news', async () => {
  const s = ground({ chute: CHUTE.FULL, wowNose: true, gs: 60 }), S = await shell(undefined, s); S.ev('pointerdown', 7, 'stick', 800, 400); S.ev('pointermove', 7, null, 800, 450); S.ev('pointerdown', 8, 'big', 68, 517); const y = S.T.y; assert.ok(y > 0.5); assert.equal(S.T.brake, 1);
  for (const [w, h, o] of [[951, 585], [951, 620], [951, 585, { insets: { top: 0, right: 0, bottom: 21, left: 0 } }], [951, 585]]) { S.lay(w, h, o); S.frame(); near(S.T.y, y, 0.02, `${w}x${h}`); assert.equal(S.T.brake, 1); } S.ev('pointermove', 7, null, 800, 460); assert.ok(S.T.y > y, 'and it goes on'); S.lay(669, 867); assert.deepEqual({ ...S.T }, REST);
  S.frame(); const n = S.made.writes; S.lay(669, 867); assert.equal(S.made.writes, n, 'nothing is painted again');
});
test('taken away is not lifted: the sim waits. A pull that slid over the edge, a finger on the picture and a run that is over do not stop it', async () => {
  const S = await shell(), pauses = () => S.acts.filter((a) => a === 'pause').length; let n = 0;
  for (const end of [() => S.ev('pointercancel', 7), () => S.win.fire('touchcancel', { touches: [] })]) for (const [part, x, y, y1] of [['stick', 800, 400, 450], ['lever', 150, 500, 440]]) { S.frame(); S.ev('pointerdown', 7, part, x, y); S.ev('pointermove', 7, null, x, y - 8); S.ev('pointermove', 7, null, x, y1); end(); assert.equal(pauses(), ++n, part); assert.deepEqual({ ...S.T }, REST); }
  S.ev('pointerdown', 7, 'stick', 800, 400); S.ev('pointermove', 7, null, 800, 450); S.ev('pointerup', 7, null, 800, 450); S.ev('pointerdown', 7, 'look', 400, 200); S.ev('pointercancel', 7); S.ev('pointerdown', 7, 'stick', 843, 540); S.ev('pointermove', 7, null, 843, 581); assert.ok(S.T.y > 0.9); S.ev('pointercancel', 7); assert.ok(S.T.y > 0.9, 'over the edge'); assert.equal(pauses(), n); S.frame(air({ t: 20.35 })); assert.equal(S.T.y, 0);
  const over = ground({ t: 130, phase: PHASE.STOPPED, gs: 0 }); S.frame(over); S.ev('pointerdown', 7, 'stick', 800, 400); S.ev('pointermove', 7, null, 860, 400); S.ev('pointercancel', 7); assert.equal(pauses(), n); assert.deepEqual({ ...S.T }, REST);
});
test('a thumb that waits on the glass where the stick will be has it from the first moment, neutral there; on a button it has pressed nothing', async () => {
  const S = await shell(); S.frame(air(), false); S.ev('pointerdown', 7, null, 843, 485); S.ev('pointermove', 7, null, 840, 480); S.frame(); assert.deepEqual({ ...S.T }, REST); assert.ok(S.made.caught.includes(7)); S.ev('pointermove', 7, null, 840, 530); assert.ok(S.T.y > 0.4); S.ev('pointerup', 7, null, 840, 530); assert.deepEqual({ ...S.T }, REST);
  S.frame(air(), false); S.ev('pointerdown', 8, null, 68, 517); S.frame(); assert.equal(S.touch.hand.many, 0); assert.deepEqual(S.acts, []); S.ev('pointermove', 8, null, 843, 500); assert.deepEqual({ ...S.T }, REST); S.ev('pointerup', 8);
  S.frame(air(), false); S.ev('pointerdown', 9, null, 843, 485); S.ev('pointerup', 9, null, 843, 485); S.frame(); S.ev('pointermove', 9, null, 843, 560); assert.deepEqual({ ...S.T }, REST, 'the finger that pressed "Carry on" is gone'); assert.equal(S.touch.hand.many, 0);
});
test('two that rest there through a pause: the one that moves has the stick, and then the other one', async () => {
  const S = await shell(); S.ev('pointerdown', 7, 'stick', 939, 231); S.frame(air(), false); S.ev('pointerdown', 8, null, 843, 453); S.frame(); assert.equal(S.touch.hand.many, 2); assert.deepEqual({ ...S.T }, REST); S.ev('pointermove', 8, null, 843, 513); assert.ok(S.T.y > 0.8); S.ev('pointerup', 8, null, 843, 513); assert.deepEqual({ ...S.T }, REST);
  S.ev('pointermove', 7, null, 900, 231); assert.ok(S.T.x < -0.4 && S.T.y === 0); S.ev('pointerup', 7, null, 900, 231); assert.deepEqual({ ...S.T }, REST); assert.equal(S.touch.hand.many, 0);
});
test('on a panel that scrolls that thumb is not taken away for it, and elsewhere nobody asks', async () => {
  const S = await shell(), card = S.make('div'), move = () => card.fire('touchmove', { cancelable: true }).stopped; S.frame(air(), false); S.win.fire('touchstart', { target: card }); assert.ok(!move(), 'the card scrolls'); S.frame(); assert.ok(move()); assert.equal(S.win.fire('touchmove', { cancelable: true }).stopped, true);
  S.info.outside = true; S.frame(air({ phase: PHASE.STOPPED }), false); S.touch.show(false); assert.ok(!S.win.fire('touchmove', { cancelable: true }).stopped);
});
test('"Ease off" is for a thumb that pulls; to one that has let go it says "Nose down", the way the stick is turned', async () => {
  const fly = (t) => { const s = air({ t, radAlt: 200 * FT2M, eas: 230 * KT2MS, tas: 125, nz: 1, vs: 4, gamma: 0.03 }); s.guid.flareCue = 1; s.guid.gammaCmd = -0.02; return s; };
  for (const turned of [false, true]) {
    const S = await shell(undefined, fly(30), { invertStick: turned }), k = turned ? -1 : 1, up = turned ? 'down' : 'up', w = S.of('t-say'), say = () => (w.classList.contains('on') ? `${w.textContent} ${w.dataset.way}` : ''); let t = 30; const on = (sec) => { for (const end = t + sec; t < end - 1e-9;) { t += 0.05; S.frame(fly(t)); } };
    S.T.y = 0.5 * k; on(1); assert.equal(say(), `Ease off ${up}`); S.T.y = 0; on(0.3); assert.equal(say(), `Ease off ${up}`); on(0.15); assert.equal(say(), `Nose down ${up}`); S.T.y = -0.4 * k; on(1); assert.equal(say(), `Nose down ${up}`, 'and stays while it pushes'); S.T.y = 0.3 * k; on(0.05); assert.equal(say(), `Ease off ${up}`);
  }
});
test('the word at the stick names the way the thumb goes: "Pull", and "Nose up" where that is a push', async () => {
  const fly = (t) => { const s = air({ t, radAlt: 1200 * FT2M, eas: 260 * KT2MS, tas: 140, nz: 1, vs: -15, gamma: -11 * RAD }); s.guid.flareCue = 1; s.guid.gammaCmd = -8 * RAD; return s; };
  for (const [turned, word] of [[false, 'Pull down'], [true, 'Nose up up']]) { const S = await shell(undefined, fly(30), { invertStick: turned }), w = S.of('t-say'); for (let t = 30; t < 31; t += 0.05) S.frame(fly(t)); assert.equal(`${w.textContent} ${w.dataset.way}`, word); }
});
test('a finger whose end nobody reported is forgotten when the next one lands', async () => {
  const S = await shell(undefined, ground({ chute: CHUTE.FULL })); S.ev('pointerdown', 7, 'big', 60, 500); assert.equal(S.T.brake, THUMB.easy); S.ev('pointerdown', 8, 'stick', 800, 400); const e = S.el.fire('touchstart', { cancelable: true, touches: [{}] }); assert.equal(e.stopped, true, 'no selection, no zoom, no click afterwards'); assert.equal(S.T.brake, 0); assert.equal(S.touch.hand.many, 1); S.ev('pointermove', 8, null, 800, 450); assert.ok(S.T.y > 0.5, 'the new one flies');
  S.ev('pointerdown', 9, 'view', 95, 34); S.el.fire('touchstart', { cancelable: true, touches: [{}] }); assert.deepEqual(S.acts, ['camera'], 'a small button has done its work: once'); assert.deepEqual({ ...S.T }, REST);
});
test('nothing answers while a screen is up, and it is gone from the page when the picture has all of it', async () => {
  const S = await shell(); S.frame(air(), false); S.ev('pointerdown', 7, 'stick', 800, 400); S.ev('pointermove', 7, null, 800, 450); assert.deepEqual({ ...S.T }, REST); assert.ok(S.el.classList.contains('seen'), 'paused: the panel is a part of the cockpit');
  const over = air({ phase: PHASE.STOPPED }); S.info.outside = true; S.frame(over, true); assert.ok(S.find(S.el, 'look').classList.contains('off'), 'a tap on the picture is for the screen'); S.frame(over, false); S.frame(over, false); assert.ok(!S.el.classList.contains('seen'));
  S.info.replay = true; S.frame(air(), false); assert.ok(!S.el.classList.contains('seen')); S.touch.dispose(); assert.equal(S.win.listening + S.doc.listening + S.el.listening, 0);
});
test('in a steady state nothing is written to the page, and little when she moves', async () => {
  for (const size of [[951, 585], [669, 867], [382, 580], [594, 368]]) { const S = await shell(size); S.frame(); S.frame(); const n = S.made.writes; for (let i = 0; i < 60; i++) S.frame(); assert.equal(S.made.writes, n, `${size}`); S.ev('pointerdown', 1, 'stick', size[0] - 90, size[1] - 80); const m = S.made.writes; for (let i = 1; i <= 20; i++) { S.ev('pointermove', 1, null, size[0] - 90, size[1] - 80 + i); S.frame(); } assert.ok(S.made.writes - m <= 20 * 8 + 2, `${size}: ${S.made.writes - m}`); }
});
test('what the instructor says begins to the right of the clock while there is one, and is in the middle again without it; on the deck it need not move', async () => {
  const S = await shell(), lane = () => [parseFloat(S.el.parent.style['--lane-x']), parseFloat(S.el.parent.style['--lane-w'])];
  for (const [w, h] of [[951, 585], [594, 368], [734, 343], [669, 867], [382, 580]]) {
    S.info.canSkip = false; S.lay(w, h); S.frame(); const L = computeLayout({ w, h, touch: true }), a = lane(), clear = L.corners.x + 3 * L.corners.size + 2 * L.corners.gap; S.info.canSkip = true; S.frame(); const b = lane();
    if (L.panel) assert.deepEqual(b, a, `${w}x${h}`); else assert.ok(b[0] >= clear + 4 && b[1] > 180, `${w}x${h}: from ${b[0]}, ${b[1]} wide`); near(a[0] + a[1], b[0] + b[1], 0.01, 'the right end stays'); S.info.canSkip = false; S.frame(); assert.deepEqual(lane(), a);
  }
});
test('every malfunction has its lamp, in every shape', async () => {
  const S = await shell(); assert.deepEqual(Object.keys(S.LAMPS).sort(), Object.keys(FAILURES).sort());
  for (const size of [[951, 585], [669, 867], [382, 580], [594, 368]]) { S.lay(...size); for (const code of Object.keys(FAILURES)) { S.frame(air({ failures: [] })); S.frame(air({ failures: [code] })); const lit = []; const walk = (e) => { for (const k of e.kids || []) if (k.nodeType) { if (k.classList.contains('cell') && k.classList.contains('lit')) lit.push(k.textContent); walk(k); } }; walk(S.el); assert.deepEqual(lit, [S.LAMPS[code]], `${size} ${code}`); } }
});

// ------------------------------------------------------------------------------------------------ what is said beside it
/** The same page with the captions, the instructor and the thumb of glass (src/ui/flight.js). */
async function lesson(mission, settings = {}) {
  const S = await shell([669, 867], air(), settings), { createFlight } = await import('../src/ui/flight.js'), marks = [], progress = { settings, data: { seen: {} }, markSeen: (k) => { marks.push(k); progress.data.seen[k] = 1; } }, info = { device: 'touch', chute: true, assist: 'pilot', coach: true, stick: null, replay: false, night: 0, outside: false, seated: true, sunk: -1, mission, pull: 0 };
  S.root.dataset.layout = 'deck'; const F = createFlight(S.root, { progress, device: 'touch', sound() {}, setNight() {} }); F.fit(); const show = S.of('t-show'), up = (id) => show.classList.contains(id);
  let t = 0; const fly = (sec, o, pull = 0) => { info.pull = pull; for (const end = t + sec; t < end - 1e-9;) { t += 0.05; const s = air({ t, speedbrake: 0.2, speedbrakeAuto: false, ...o }); s.guid.flareCue = o.cue ?? 0; s.guid.gammaCmd = o.want ?? 0; s.gamma = o.gamma ?? 0; F.update(s, info); } };
  return { ...S, F, info, marks, fly, now: () => (!up('on') ? '' : `${up('mute') ? 'thumb' : show.kids[0].textContent}${up('lever') ? ' at the lever' : ''}${up('done') ? ', done' : ''}`), again: () => { t = 0; F.reset(); } };
}
const high = { radAlt: 3300 * FT2M }, flare = { radAlt: 1900 * FT2M, eas: 300 * KT2MS, tas: 170, nz: 1, cue: 1, gamma: -0.33, want: -0.28 };
test('the thumb of glass shows a pull at the start of its drill, and in any flight while one is asked for and none comes; a real pull is the end of it', async () => {
  for (const id of ['sts-41b', '2026-12-23']) { const S = await lesson(id); S.fly(3, high); assert.equal(S.now(), '', id); S.fly(1, flare); assert.equal(S.now(), 'thumb', id); S.F.dispose(); }
  const S = await lesson('drill-flare'); S.fly(0.5, high); assert.equal(S.now(), ''); S.fly(0.5, high); assert.equal(S.now(), 'Nose up'); S.fly(0.1, high, 0.6); S.fly(1, high); assert.equal(S.now(), 'Nose up', 'a jerk is no pull'); S.fly(1, { radAlt: 2800 * FT2M }); assert.equal(S.now(), '');
  S.fly(1, flare, 0.1); assert.equal(S.now(), 'thumb'); assert.deepEqual(S.marks, []); S.fly(0.1, flare, 0.2); assert.equal(S.now(), ''); S.fly(0.15, flare, 0.5); assert.deepEqual(S.marks, []); S.fly(0.2, flare, 0.5); assert.deepEqual(S.marks, ['thumb']); S.fly(1, flare); assert.equal(S.now(), '', 'learnt'); S.F.dispose();
  const Q = await lesson('drill-flare'); Q.fly(1, high); Q.fly(0.4, high, 0.4); assert.equal(Q.now(), 'Nose up, done'); Q.fly(1.5, high); assert.equal(Q.now(), ''); assert.deepEqual(Q.marks, ['thumb']); Q.F.dispose();
});
test('in the drill about the speedbrake it goes to the lever, for ten seconds or until it is open', async () => {
  const S = await lesson('drill-speed'); S.fly(1, high); assert.equal(S.now(), 'Speedbrake at the lever'); S.fly(9, high); assert.ok(S.now()); S.fly(1, high); assert.equal(S.now(), ''); S.again(); S.fly(1, high); S.fly(0.2, { ...high, speedbrake: 0.6, speedbrakeAuto: true }); assert.equal(S.now(), 'Speedbrake at the lever', 'that was the computer'); S.fly(0.2, { ...high, speedbrake: 0.6 }); assert.equal(S.now(), 'Speedbrake at the lever, done'); S.fly(2, high); assert.equal(S.now(), ''); assert.deepEqual(S.marks, []); S.F.dispose();
});
test('what the radio said last stays on the strip, in the shade, until the next run', async () => {
  const S = await lesson('sts-26'), c = S.of('caption'), is = () => ['on', 'spent'].filter((k) => c.classList.contains(k)).join(); assert.equal(is(), ''); S.F.caption('Go for landing.', 'Houston', { hold: 0.01 }); assert.equal(is(), 'on'); await new Promise((r) => { setTimeout(r, 60); }); assert.equal(is(), 'spent'); S.F.caption('Gear.', 'Pilot', { hold: 9 }); assert.equal(is(), 'on'); S.F.caption(null); assert.equal(is(), 'spent'); S.F.reset(); assert.equal(is(), ''); S.F.dispose();
  const Q = await lesson('sts-26', { captions: false }); Q.F.caption('Go for landing.', 'Houston'); assert.ok(!Q.of('caption').classList.contains('spent') && !Q.of('caption').classList.contains('on')); Q.F.dispose();
});

// ------------------------------------------------------------------------------------------------ people
test('the lever has a way to go in every shape', () => { for (const [w, h] of [[951, 585], [669, 867], [594, 330], [382, 530], [385, 571]]) assert.ok(computeLayout({ w, h, touch: true }).lever.h - LEVER_GRIP >= 32); });
test('an average thumb lands her at least as well as an average keyboard, on the open phone and on the closed one', () => {
  const runs = 60, of = (h) => { const v = surveyThumbs(Sim, createControls, { runs, hands: h }), a = v.sinks.sort((x, y) => x - y); return { alive: 1 - v.crash / runs, sink: a[a.length >> 1] }; }, keys = of('keys');
  for (const k of ['wide', 'deck', 'small', 'low']) { const v = of(k); assert.ok(v.alive >= keys.alive - 0.05, `${k}: ${v.alive} of them alive, keys ${keys.alive}`); assert.ok(v.sink <= keys.sink + 0.35, `${k}: ${v.sink} m/s, keys ${keys.sink}`); }
});
