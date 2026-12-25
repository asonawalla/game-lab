// The head-up display, run for real (it needs no page and no graphics card until something is rendered): what it says, where it says it,
// and whether somebody who simply chases the diamond gets home.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Euler, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { HUD_TUNE, barOf, cautionText, createHud, stepAltitude } from '../src/hud/hud.js';
import { COLOR } from '../src/hud/strokes.js';
import { DECK_TUNE, DeckScreen, PAGE, pathHeight } from '../src/hud/deck.js';
import { LAYOUT, frame } from '../src/render/cockpit-layout.js';
import { COMBINER } from '../src/render/cockpit-interior.js';
import { computeLayout, creaseOf } from '../src/shared/layout.js';
import { Session } from '../src/game/session.js';
import { flownFrom, missionById } from '../src/game/missions.js';
import { createGround } from '../src/world/ground.js';
import { skyLight } from '../src/hud/sky.js';
import { CameraRig } from '../src/game/cameras.js';
import { computeEnv } from '../src/world/env.js';
import { SITES } from '../src/world/sites.js';
import { setAtmosphere } from '../src/world/atmosphere.js';
import { LUT_W } from '../src/world/scattering.js';
import { CHUTE, EV, GEAR, PHASE, createControls, createState } from '../src/shared/state.js';
import { DEG, FT2M, KT2MS, M2FT, MS2KT, RAD } from '../src/shared/units.js';
import { DT, Sim, calm, fly } from './sim.fixtures.mjs';
import { shapeKey } from './pilots.mjs';

const FRAME = 1 / 30;
/** A HUD and the pilot's eye: 50 degrees high, along the nose, like the cockpit camera. */
function glass(w = 1280, h = 720) {
  const hud = createHud(), cam = new PerspectiveCamera(50, w / h, 2, 2e5); hud.resize(w, h, 1);
  const look = (s, opts, dt = FRAME) => { cam.position.set(s.pos.x, s.pos.y + 5, s.pos.z); cam.quaternion.set(s.quat.x, s.quat.y, s.quat.z, s.quat.w); hud.update(s, cam, opts, dt); };
  return { hud, look };
}
const over = (o) => { const s = createState(), v = o.kt * KT2MS; s.t = 10; s.phase = o.phase || PHASE.IGS; s.eas = s.tas = s.gs = v; s.alt = s.radAlt = s.pos.y = (o.ft || 0) * FT2M; s.pos.z = o.z ?? 900; s.vel.z = -v; s.gear = GEAR.DOWN; s.gearPos = 1; s.caution = o.caution || ''; return s; };
/** Everything written in a frame: read.words = [text, ink, height, x], numbers rounded. */
function reader(hud) {
  const words = [], { text, num } = hud.g;
  hud.g.text = function (str, x, y, h, a) { if (this.ink > 0.05) words.push([str, this.ink, h, x]); return text.call(this, str, x, y, h, a); };
  hud.g.num = function (v, x, y, h, ...a) { if (this.ink > 0.05) words.push([String(Math.round(v)), this.ink, h, x]); return num.call(this, v, x, y, h, ...a); };
  return { words, clear() { words.length = 0; }, has: (w) => words.some((q) => q[0] === w) };
}
/** Two text boxes of this frame on top of each other? */
function clashes(hud) {
  const b = hud.g.text4, N = hud.g.textN, m = 5 * hud.s;
  for (let i = 0; i < N; i++) for (let j = 0; j < i; j++) if (Math.min(b[i * 4 + 2], b[j * 4 + 2]) - Math.max(b[i * 4], b[j * 4]) > m && Math.min(b[i * 4 + 3], b[j * 4 + 3]) - Math.max(b[i * 4 + 1], b[j * 4 + 1]) > m) return `boxes ${i} and ${j}: ${Array.from(b.slice(i * 4, i * 4 + 4), Math.round)} | ${Array.from(b.slice(j * 4, j * 4 + 4), Math.round)}`;
  return '';
}
/** The chase view as the game shows it, and where the orbiter is in that picture: fuselage with tail and engines, wings. */
function chaseView(w, h) {
  const hud = createHud(), cam = new PerspectiveCamera(50, w / h, 2, 2e5), rig = new CameraRig(cam), v = new Vector3(); hud.resize(w, h, 1); rig.cut('chase');
  const BODY = [[-2.8, 3, -23.5], [2.8, 3, -23.5], [-2.8, 9, 8], [2.8, 9, 8], [-4, 9.5, 11], [4, 9.5, 11], [0, 17.2, 12], [-2.8, 3, 13], [2.8, 3, 13]], WINGS = [[-11.9, 3.4, 4], [11.9, 3.4, 4], [-11.9, 3.2, 9.5], [11.9, 3.2, 9.5]];
  const box = (pts, s) => { let l = 1e9, u = 1e9, r = -1e9, d = -1e9; for (const p of pts) { v.set(...p).applyQuaternion(s.quat).add(s.pos).project(cam); const x = (v.x + 1) * w / 2, y = (1 - v.y) * h / 2; l = Math.min(l, x); r = Math.max(r, x); u = Math.min(u, y); d = Math.max(d, y); } return [l, u, r, d]; };
  const hit = (a, x0, y0, x1, y1) => a[0] < x1 && a[2] > x0 && a[1] < y1 && a[3] > y0;
  return {
    hud, look(s, opts, dt = FRAME) { rig.update(s, dt, w / h); hud.update(s, cam, opts, dt); },
    /** The first text box or the standby readout that lies on her, or ''. */
    onOrbiter(s) {
      const parts = [box(BODY, s), box(WINGS, s)], b = hud.g.text4, B = hud.layout.backup;
      for (const p of parts) { for (let i = 0; i < hud.g.textN; i++) if (hit(p, ...b.slice(i * 4, i * 4 + 4))) return `text ${Array.from(b.slice(i * 4, i * 4 + 4), Math.round)} on ${p.map(Math.round)}`; if (hud.failT > 2.1 && hit(p, B.x, B.y, B.x + B.w, B.y + B.h)) return `standby readout on ${p.map(Math.round)}`; }
      return '';
    },
  };
}

// ------------------------------------------------------------------------------------------------ words and numbers
test('altitude digits show the nearest step, so 2,000 is on the glass at 2,000', () => {
  for (const [ft, shown] of [[2010, 2000], [1960, 2000], [2949, 2900], [3000, 3000], [3090, 3000], [3110, 3200], [12420, 12400], [1000, 1000], [449, 400], [396, 400], [204, 200], [51, 50], [49.6, 50], [7.4, 7], [0.2, 0], [-3, 0]]) assert.equal(stepAltitude(ft), shown, `${ft} ft`);
  let last = Infinity; for (let ft = 6000; ft >= 0; ft -= 0.25) { const s = stepAltitude(ft); assert.ok(s <= last, `going down, the number never goes up (${ft} ft)`); assert.ok(Math.abs(s - ft) <= (ft > 2900 ? 100 : 50)); last = s; }
});
test('the SPEED caution says which way, and its box fits the smallest window', () => {
  assert.equal(cautionText({ caution: 'SPEED', eas: 170 * KT2MS }), 'SPEED LOW'); assert.equal(cautionText({ caution: 'SPEED', eas: 345 * KT2MS }), 'SPEED HIGH');
  for (const c of ['', 'GEAR', 'LOW ENERGY']) assert.equal(cautionText({ caution: c, eas: 100 }), c);
  for (const mode of ['cockpit', 'chase']) for (const kt of [170, 345]) {
    const { hud, look } = glass(860, 520), s = over({ kt, ft: 500, caution: 'SPEED' }); for (let i = 0; i < 90; i++) { s.t += FRAME; look(s, { mode, map: true }); }
    const d = hud.g.data; let lo = 1e9, hi = -1e9; for (let i = 0; i < hud.g.n; i++) if (d[i * 8 + 6] === COLOR.AMBER) { lo = Math.min(lo, d[i * 8], d[i * 8 + 2]); hi = Math.max(hi, d[i * 8], d[i * 8 + 2]); }
    const tape = 430 - (HUD_TUNE.tapeX - 40) * hud.s; assert.ok(hi - lo > 80 * hud.s, 'drawn'); assert.ok(lo > tape && hi < 860 - tape, `${mode} ${kt}: ${lo}..${hi}`);
  }
});
test('the bank angle is on the glass around the cone and gone on final', () => {
  const ink = (phase) => { const { hud, look } = glass(), s = over({ kt: 270, ft: 20000, phase, z: 14000 }); s.roll = 43 * RAD; const said = []; const num = hud.g.num; hud.g.num = function (v, ...a) { said.push(Math.round(v)); return num.call(this, v, ...a); }; for (let i = 0; i < 60; i++) { said.length = 0; s.t += FRAME; look(s, { mode: 'cockpit', map: false }); } return said.includes(43); };
  assert.ok(ink(PHASE.HAC)); assert.ok(ink(PHASE.TAEM)); for (const p of [PHASE.PREFINAL, PHASE.OGS, PHASE.IGS]) assert.ok(!ink(p), p);
});

// ------------------------------------------------------------------------------------------------ the first touch
test('the first touchdown is told at once, for four seconds, and only once', () => {
  const { hud, look } = glass(), opts = { mode: 'cockpit', map: false }, s = over({ kt: 198, ft: 0, phase: PHASE.ROLLOUT, z: -804.7 });
  const td = (t, sink, downrange, bounce = 0) => hud.onEvent({ type: EV.TOUCHDOWN, t, data: { sink, eas: s.eas, downrange, lateral: 0, bounce } });
  look(s, opts); assert.equal(hud.touchInk, 0); s.wowMain = true;
  td(s.t, 2.14 * FT2M, 2640.4 * FT2M); look(s, opts); assert.equal(hud.touchInk, 1); assert.equal(hud.touch, '2.1 FT/S'); assert.equal(hud.touchFt, '2,640 FT');
  let gone = 0; for (let i = 0; i < 300; i++) { s.t += FRAME; if (i === 40) td(s.t, 1.1, 1200, 1); if (i === 200) td(s.t, 0.4, 1500, 2); look(s, opts); if (i < 119) assert.equal(hud.touchInk, 1); if (!hud.touchInk && !gone) gone = i * FRAME; if (gone) assert.equal(hud.touchInk, 0); }
  assert.ok(gone >= 4 && gone <= 5, `gone after ${gone}`); assert.equal(hud.touch, '2.1 FT/S');
  hud.reset(); assert.equal(hud.touch, ''); s.t = 0; look(s, opts); assert.equal(hud.touchInk, 0);
  s.t = 10; td(s.t, 1, 800); look(s, { ...opts, declutter: 2 }); assert.equal(hud.touchInk, 0, 'not on the bare display'); look(s, { ...opts, mode: 'off' }); assert.equal(hud.touchInk, 0); look(s, { ...opts, mode: 'chase' }); assert.equal(hud.touchInk, 1);
  for (const data of [null, {}, { sink: NaN, downrange: 1 }]) { hud.reset(); hud.onEvent({ type: EV.TOUCHDOWN, t: 1, data }); assert.equal(hud.touch, ''); }
});

// ------------------------------------------------------------------------------------------------ nothing on top of anything
test('no text runs into other text from the flare to wheels stop, in the smallest window', () => {
  for (const [w, h] of [[860, 520], [1280, 720]]) for (const mode of ['cockpit', 'chase']) for (const manual of [false, true]) {
    const { hud, look } = glass(w, h), opts = { mode, map: true, night: 0 }; let n = 0, clash = 0, first = '', most = 0;
    fly(calm({ start: { preset: 'flare' }, wind: { kt: 8, fromDeg: 60, gust: 0 }, turbulence: 0.1 }), {
      auto: true, onEvent: (e) => hud.onEvent(e),
      onStep(s) {
        if (n++ % 4) return; const was = s.speedbrakeAuto; if (manual) s.speedbrakeAuto = false; look(s, opts); s.speedbrakeAuto = was; const b = hud.g.text4, N = hud.g.textN; most = Math.max(most, N);
        for (let i = 0; i < N; i++) assert.ok(b[i * 4] > 0 && b[i * 4 + 2] < w, 'inside the window');
        const c = clashes(hud); if (c) { clash++; first ||= `t ${s.t.toFixed(2)} ${s.phase} ${c}`; }
      },
    });
    assert.ok(most >= 5 && most < 32, `boxes ${most}`); assert.equal(clash, 0, `${w}x${h} ${mode}: ${clash} frames, first ${first}`);
  }
});
test('touchdown: the flying numbers go first, then the rollout ones come, and no digit grows or shrinks on the way', () => {
  for (const mode of ['cockpit', 'chase']) {
    const { hud, look } = glass(), read = reader(hud), opts = { mode, map: false }, sizes = new Set(); let n = 0, at = 0, gone = 0, there = 0;
    fly(calm({ start: { preset: 'flare' } }), {
      auto: true, maxT: 60, onEvent: (e) => hud.onEvent(e),
      onStep(s) {
        if (n++ % 2) return; read.clear(); look(s, opts, 1 / 60); if (s.wowMain && !at) at = s.t; const age = at ? s.t - at : -1; if (age > 0.6) return;
        assert.ok(hud.air === 0 || hud.roll === 0, 'never both'); assert.equal(clashes(hud), '', `${mode} ${age.toFixed(2)} s`);
        const rolling = read.has('FT LEFT') || read.has('DECEL'), flying = read.has('R'); assert.ok(!(rolling && flying));
        if (age >= 0) { if (!flying && !gone) gone = age; if (rolling && !there) there = age; const speed = read.words.find((q) => q[0] === String(Math.round(s.eas * MS2KT)) && q[2] > 15); if (speed) sizes.add(speed[2].toFixed(2)); }
      },
    });
    assert.ok(gone > 0.05 && gone <= 0.15, `${mode}: gone after ${gone}`); assert.ok(there >= gone && there < 0.25, `${mode}: there after ${there}`); assert.equal(sizes.size, 2, `${mode}: heights ${[...sizes]}`);
  }
});
test('after a balloon the flying symbols come back until the next contact, after a small skip they do not', () => {
  for (const mode of ['cockpit', 'chase']) {
    const { hud, look } = glass(), read = reader(hud), opts = { mode, map: false }, s = over({ kt: 215, ft: 0, phase: PHASE.ROLLOUT, z: -800 }); let diamond = 0; const draw = hud.drawDiamond; hud.drawDiamond = function (...a) { diamond = this.g.gain; return draw.apply(this, a); };
    const go = (secs, ft, rate, wow) => { for (let i = 0, k = Math.round(secs * 60); i < k; i++) { ft += rate / 60; s.t += 1 / 60; s.radAlt = s.alt = s.pos.y = ft * FT2M; s.vs = s.vel.y = rate * FT2M; s.wowMain = wow; read.clear(); diamond = 0; look(s, opts, 1 / 60); } return ft; };
    const rolling = () => read.has('FT LEFT') && read.has('DECEL') && !read.has('R') && !diamond, flying = () => read.has('R') && read.has('^') && diamond > 0.3 && !read.has('FT LEFT') && !read.has('DECEL');
    s.wowMain = true; hud.onEvent({ type: EV.TOUCHDOWN, t: s.t, data: { sink: 0.6, downrange: 800 } }); go(1, 0, 0, true); assert.ok(rolling(), 'on the ground'); assert.equal(hud.touchInk, 1);
    let ft = 0; for (let i = 0; i < 12; i++) { ft = go(1 / 60, ft, 5, false); assert.ok(rolling() && hud.roll === 1, 'a skip of a foot'); } go(0.2, 0, 0, true); assert.ok(rolling() && hud.roll === 1);
    ft = go(0.25, 3, 9, false); go(1 / 60, 1, 0, false); ft = go(0.25, 3, 9, false); assert.equal(hud.roll, 1, 'the wait starts again when she comes back down');
    ft = go(0.3, 3, 0, true); ft = go(0.5, 3.1, 9, false); assert.ok(flying(), `${mode}: half a second after 3 ft: ${read.words.map((q) => q[0])}`); assert.ok(read.has(String(Math.round(ft))), 'the height'); assert.ok(read.has('9'), 'and how fast it changes'); assert.equal(hud.touchInk, 0);
    ft = go(1.5, ft, 6, false); assert.ok(flying()); assert.ok(read.has('FNLFL')); go(1, ft, -6, false); assert.ok(read.has('`'));
    go(1, 0, 0, true); assert.ok(rolling(), 'down for good'); assert.equal(hud.touchInk, 0, 'the first touch is history');
    s.phase = PHASE.CRASHED; go(0.5, 0, 0, false); assert.ok(read.has('FT LEFT'), 'a freeze leaves the picture alone');
  }
});
test('in the chase view nothing is written on the orbiter, from the final to wheels stop', () => {
  for (const [w, h] of [[1280, 720], [1920, 1080], [1024, 768], [860, 520]]) for (const failures of [[], [{ code: 'HUD_FAIL', altM: 1500 }]]) {
    const { hud, look, onOrbiter } = chaseView(w, h), read = reader(hud), opts = { mode: 'chase', map: true }; let n = 0, first = '', auto = 0, backup = 0, css = 0;
    fly(calm({ start: { preset: 'final' }, wind: { kt: 8, fromDeg: 60, gust: 0 }, failures }), {
      auto: true, onEvent: (e) => hud.onEvent(e),
      onStep(s) { if (n++ % 4) return; read.clear(); look(s, opts); first ||= onOrbiter(s) && `${s.phase} ${s.t.toFixed(1)} ${onOrbiter(s)}`; if (s.t > 6 && !s.wowMain) { if (read.has('AUTO')) auto++; if (read.has('CSS')) css++; if (read.has('SINK')) backup++; else if (!failures.length && s.phase !== PHASE.ROLLOUT) assert.ok(read.has('AUTO'), `${s.phase} ${s.t}`); } },
    });
    assert.equal(first, '', `${w}x${h}`); assert.ok(auto > 100); assert.equal(css, 0); assert.ok(failures.length ? backup > 100 : !backup);
  }
  // hands on the stick is nothing to report there; on the glass it is, as in the real thing
  for (const [mode, says] of [['chase', false], ['cockpit', true]]) { const { hud, look } = glass(), read = reader(hud), s = over({ kt: 300, ft: 6000, phase: PHASE.OGS, z: 8000 }); for (let i = 0; i < 200; i++) { s.t += FRAME; read.clear(); look(s, { mode, map: false }); } assert.equal(read.has('CSS'), says, mode); }
});
test('the units stand beside the tapes and the wind', () => {
  for (const [w, h] of [[860, 520], [1280, 720]]) for (const ft of [12000, 400]) {
    const { hud, look } = glass(w, h), read = reader(hud), s = over({ kt: 290, ft, phase: PHASE.OGS, z: 9000 }); s.wind.x = 6; for (let i = 0; i < 90; i++) { s.t += FRAME; read.clear(); look(s, { mode: 'cockpit', map: false }); assert.equal(clashes(hud), ''); }
    assert.equal(read.words.filter((q) => q[0] === 'KT').length, 2, 'speed and wind'); assert.ok(read.words.some((q) => q[0] === 'FT' && Math.abs(q[3] - (w / 2 + HUD_TUNE.tapeX * hud.s)) < 1)); for (const q of read.words) if (q[0] === 'KT' || q[0] === 'FT') assert.ok(q[2] >= 8 * hud.s && q[1] >= 0.4, `${q}`);
  }
  const { hud, look } = glass(), read = reader(hud), s = over({ kt: 290, ft: 6000, phase: PHASE.OGS, z: 9000 }); s.wind.x = 6; for (let i = 0; i < 90; i++) { s.t += FRAME; read.clear(); look(s, { mode: 'chase', map: false }); } assert.equal(read.words.filter((q) => q[0] === 'KT').length, 1, 'no tapes there');
});

/** The caution box of a frame as [left, top, right, bottom], or null. */
function cautionBox(hud) { const at = { box: null }, { box } = hud.g; hud.g.box = function (x, y, w, h) { if (this.color === COLOR.AMBER) at.box = [x, y, x + w, y + h]; return box.call(this, x, y, w, h); }; return at; }
/** Does a line from the ground at (x0, z0) to (x1, z1) pass through a rectangle of the glass? */
const crosses = (hud, b, x0, z0, x1, z1) => hud.p.segment(x0, 0, z0, x1, 0, z1) && hud.p.through(...b);
test('a caution comes on beside the runway and not on it, and stays where it came on', () => {
  const low = { start: { preset: 'final', dAltM: -600, dEas: -20 }, wind: { kt: 12, fromDeg: 330, gust: 0 } }, dive = (c, s) => { c.pitch = s.gamma < -21 * RAD ? 0.2 : 0; }, float = (c, s) => { c.pitch = s.gamma < s.guid.gammaCmd - 0.03 ? 0.3 : 0; c.gear = s.radAlt < 90; };
  for (const [mode, w, h] of [['cockpit', 1280, 720], ['chase', 1280, 720], ['chase', 860, 520]]) {
    let n = 0, lower = 0, upper = 0; for (const [m, pilot] of [[low, null], [low, float], [low, dive], [{ start: { preset: 'final' } }, null], [{ start: { preset: 'final', dX: 300 } }, float], [{ start: { preset: 'final' } }, dive], [{ start: { preset: 'hac' } }, null]]) {
      const { hud, look } = mode === 'chase' ? chaseView(w, h) : glass(w, h), at = cautionBox(hud), opts = { mode, map: false }; let k = 0, last = null;
      fly(calm(m), { pilot, maxT: 200, onEvent: (e) => hud.onEvent(e), onStep(s) {
        if (k++ % 4) return; at.box = null; look(s, opts); const b = at.box, y = b && (b[1] + b[3]) / 2 - hud.fy; if (!b) { last = null; return; }
        if (last === null) { n++; if (y > 0) lower++; else upper++; const W = 45.7, L = -4572; if (hud.ground < 0.02) assert.ok(!crosses(hud, b, -W, 0, W, 0) && !crosses(hud, b, W, 0, W, L) && !crosses(hud, b, W, L, -W, L) && !crosses(hud, b, -W, L, -W, 0), `${mode} ${s.caution} at ${s.t.toFixed(1)} s, ${(s.radAlt * M2FT).toFixed(0)} ft`); }
        else assert.ok(Math.abs(y - last) < 1e-6, `${mode} ${s.caution}: it moved at ${s.t.toFixed(1)} s`);
        last = y;
      } });
    }
    assert.ok(n > 6 && lower && upper, `${mode}: ${n} cautions, ${lower} below, ${upper} above`);
  }
  // a late pull-up: the box is in the lower place when the ground bars come up there, and they pass behind it
  for (const mode of ['cockpit', 'chase']) {
    const { hud, look } = mode === 'chase' ? chaseView(1280, 720) : glass(), at = cautionBox(hud), g = hud.g, opts = { mode, map: false }, s = over({ kt: 290, ft: 420, phase: PHASE.PREFLARE, z: 1500 }), strokes = []; let on = false;
    s.vel.y = -28; s.vs = -28; s.gamma = -0.19; s.guid.gammaCmd = -0.03; const { put } = g, bars = hud.drawGround, nose = (deg) => { s.pitch = deg * RAD; s.quat = new Quaternion().setFromEuler(new Euler(s.pitch, 0, 0, 'YXZ')); };
    g.put = function (x0, y0, x1, y1, half, kind) { if (on) strokes.push([x0, y0, x1, y1, this.ink]); return put.call(this, x0, y0, x1, y1, half, kind); }; hud.drawGround = function (...a) { on = true; bars.apply(this, a); on = false; };
    nose(-14); for (let i = 0; i < 20; i++) { s.t += FRAME; look(s, opts); } s.caution = 'PULL UP'; look(s, opts); nose(-6); let crossed = 0; // it comes on nose down, with the runway in the upper place
    for (let ft = 420; ft > 40; ft -= 1.5) {
      s.t += FRAME; s.pos.y = s.radAlt = s.alt = ft / M2FT; strokes.length = 0; at.box = null; look(s, opts); const b = at.box; assert.ok(b && (b[1] + b[3]) / 2 > hud.fy, `${mode}: the lower place`);
      for (const [x0, y0, x1, y1, ink] of strokes) if (Math.abs(x0 - x1) < 0.01 && Math.abs(y0 - y1) > 6 && Math.min(y0, y1) < b[3] - 3 && Math.max(y0, y1) > b[1] + 3) { crossed++; assert.ok(ink < 0.3, `${mode}: an arrow through the words at ${ft} ft, ink ${ink}`); }
    }
    assert.ok(crossed > 5, `${mode}: ${crossed}`);
  }
  // the numbers of the touchdown go while a caution is on: no reason to move either. And one that flickers takes its old place again
  const { hud, look } = glass(), at = cautionBox(hud), opts = { mode: 'cockpit', map: false }, s = over({ kt: 200, ft: 2, phase: PHASE.FLARE, z: -900 }), y = () => { at.box = null; s.t += FRAME; look(s, opts); return at.box && Math.round(at.box[1] + at.box[3] - 2 * hud.fy) / 2; };
  look(s, opts); hud.onEvent({ type: EV.TOUCHDOWN, t: s.t, data: { sink: 2, downrange: 800 } }); y(); s.caution = 'SINK RATE'; assert.equal(y(), HUD_TUNE.cautionTouch); for (let i = 0; i < 170; i++) assert.equal(y(), HUD_TUNE.cautionTouch); assert.equal(hud.touchInk, 0);
  s.caution = ''; assert.equal(y(), null); s.caution = 'SINK RATE'; assert.equal(y(), HUD_TUNE.cautionTouch); s.caution = ''; for (let i = 0; i < 40; i++) y(); s.caution = 'SINK RATE'; assert.equal(y(), HUD_TUNE.caution);
});
test('in the chase view the runway, its line and its bracket leave the numbers out altogether; on the glass nothing changes', () => {
  let behind = 0; for (let x = 300; x < 3000; x += 90) for (const z of [7000, 11000, 15000]) {
    const { hud, look } = chaseView(1280, 720), g = hud.g, far = z > 12000, q = far ? 0.17 : 0.13, s = over({ kt: 300, ft: 1.19 * z, phase: far ? PHASE.PREFINAL : PHASE.OGS, z }); s.pos.x = x; s.vel.y = s.vel.z * 0.364; s.gamma = s.guid.gammaCmd = s.guid.gammaRef = -20 * RAD; s.pitch = -2 * q; s.quat.x = -Math.sin(q); s.quat.w = Math.cos(q);
    const lines = []; let on = false; const { put } = g; g.put = function (x0, y0, x1, y1, half, kind) { if (on && this.ink > 0.03) lines.push(kind === 1 ? [x0 - x1, y0, x0 + x1, y0] : [x0, y0, x1, y1]); return put.call(this, x0, y0, x1, y1, half, kind); };
    for (const k of ['drawRunway', 'drawLocator']) { const draw = hud[k]; hud[k] = function (...a) { on = true; draw.apply(this, a); on = false; }; }
    for (let i = 0; i < 20; i++) { s.t += FRAME; lines.length = 0; look(s, { mode: 'chase', map: false }); }
    const m = 2 * g.unit, p = hud.p; for (let i = 0; i < g.textN; i++) { if (!g.textBare[i]) continue; const b = g.text4.slice(i * 4, i * 4 + 4); if (crosses(hud, b, 0, 2286, 0, -305)) behind++; for (const l of lines) { [p.ax, p.ay, p.bx, p.by] = l; assert.ok(!p.through(b[0] + m, b[1] + m, b[2] - m, b[3] - m), `${x}, ${z}: ${l.map(Math.round)} through ${Array.from(b, Math.round)}`); } }
  }
  assert.ok(behind > 5, `numbers in front of the line: ${behind}`);
  const { hud, look } = glass(), s = over({ kt: 300, ft: 6000, phase: PHASE.OGS, z: 8000 }); for (let i = 0; i < 5; i++) look(s, { mode: 'cockpit' }); assert.ok(hud.g.textN > 4); assert.equal(Math.max(...hud.g.textBare.slice(0, hud.g.textN)), 0);
});

// ------------------------------------------------------------------------------------------------ night, and what only looks like one
test('the night dimming is lifted in front of a dawn, and the glass of a black night is what it always was', () => {
  const place = (o) => { const site = SITES.ksc, runway = site.runways['15'], env = computeEnv({ site: 'ksc', runway: '15', dayOfYear: 202, visibilityM: 40000, ...o }, site, runway); setAtmosphere(env); return env; };
  const at = (env, az, ft, pitch = 0) => { const { hud, look } = glass(), s = over({ kt: 260, ft, phase: PHASE.TAEM, z: 40000 }), q = new Quaternion().setFromEuler(new Euler(pitch * RAD, -az, 0, 'YXZ')); s.quat = q; s.hdg = az; s.pitch = pitch * RAD; for (let i = 0; i < 20; i++) { s.t += FRAME; look(s, { mode: 'cockpit', map: true, night: env.night }); } return hud; };
  const dawn = place({ timeOfDay: 4.47 }); assert.ok(dawn.night > 0.99, 'the lamps are on'); const t = dawn.air.table, low = 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]; assert.ok(Math.abs(skyLight(Math.sin(dawn.sunAz), 1e-9, -Math.cos(dawn.sunAz), 0) / low - 1) < 0.01, 'the table of the sky dome'); assert.ok(LUT_W > 8); assert.equal(skyLight(0, -0.5, -0.8, 5000), 0, 'the ground is not the sky');
  for (const ft of [64000, 36000, 18000]) { const to = at(dawn, dawn.sunAz, ft, -2), from = at(dawn, dawn.sunAz + Math.PI, ft, -2); assert.ok(to.glare > 0.95, `${ft} ft, towards the dawn: ${to.glare}`); assert.ok(from.glare < 0.02, `${ft} ft, away from it: ${from.glare}`); assert.ok(to.g.uniforms.uEdge.value > 0.8 && from.g.uniforms.uEdge.value < 0.4); }
  assert.ok(at(dawn, dawn.sunAz, 5000, -20).glare < 0.7, 'nose down on the final there is little of it on the glass');
  for (const timeOfDay of [21.7, 0, 2]) { const env = place({ timeOfDay }); assert.equal(env.night, 1); for (let az = -3; az <= 3; az += 1.2) for (const ft of [500, 20000, 80000]) { const { glare, g } = at(env, az, ft); assert.equal(glare, 0, `${timeOfDay} h, ${az}, ${ft} ft`); assert.equal(g.uniforms.uEdge.value, 0.36); assert.equal(Math.max(...g.data.filter((v, i) => i % 8 === 5 && i < g.n * 8)), Math.fround(1 - HUD_TUNE.nightDim)); } }
  assert.equal(at({ night: 0 }, 0, 20000).glare, 0);
});

// ------------------------------------------------------------------------------------------------ after the HUD has died
test('the standby readout: inside the glass or beside the orbiter, no sink on the ground, and the HUD dies only once', () => {
  for (const mode of ['cockpit', 'chase']) {
    const { hud, look } = glass(), read = reader(hud), opts = { mode, map: false }, s = over({ kt: 200, ft: 60, z: -300 }), run = (secs) => { for (let i = 0; i < secs * 30; i++) { s.t += FRAME; read.clear(); look(s, opts); } }, B = hud.layout.backup;
    run(1); assert.ok(!read.has('SINK')); s.failures = ['HUD_FAIL']; run(0.5); assert.ok(read.has('R') && !read.has('SINK'), 'it flickers first'); run(3); assert.ok(read.has('KEAS') && read.has('RAD ALT') && read.has('SINK') && !read.has('R'));
    if (mode === 'cockpit') assert.ok(B.y > 720 * 0.485 + 80 && B.y + B.h < 525 && B.x > 330 && B.x + B.w < 950, 'above the projector, inside the frame'); else assert.ok(B.x + B.w < 640 - 100 && B.x > 100 && B.y + B.h < 440);
    s.phase = PHASE.ROLLOUT; s.wowMain = true; s.radAlt = s.pos.y = 0; s.vs = 0.4; run(0.2); assert.ok(read.has('SINK')); assert.ok(!read.words.some((q) => q[0] === '-1'), 'the struts push back, and that is not a climb'); const x1 = B.x + B.w, mid = B.x + B.w / 2;
    s.wowNose = true; run(0.1); assert.ok(read.has('KEAS') && !read.has('SINK') && !read.has('RAD ALT')); assert.ok(Math.abs(mode === 'chase' ? B.x + B.w - x1 : B.x + B.w / 2 - mid) < 1e-6, 'it stays where it was');
    s.wowNose = false; run(0.1); assert.ok(!read.has('SINK'), 'nor does a bump bring them back');
    hud.reset(); read.clear(); look(s, opts); assert.ok(!hud.g.n || !read.has('FT LEFT'), 'dead from the first frame'); run(0.3); assert.ok(read.has('KEAS') && !read.has('FT LEFT')); hud.resize(1000, 700, 1); run(0.1); assert.ok(read.has('KEAS') && !read.has('FT LEFT'));
  }
  const { hud, look } = glass(), s = over({ kt: 200, ft: 600 }), opts = { mode: 'chase' }; look(s, opts); s.failures = ['HUD_FAIL']; look(s, opts); assert.ok(hud.failT < 0.1, 'a failure in flight is still shown as one'); hud.reset(); s.failures = []; s.t = 0; look(s, opts); assert.equal(hud.failT, 0);
});
test('lines step behind text: nothing but a trace of them is left there, and nothing is lost outside', () => {
  const g = createHud().g; g.setSize(1000, 1000, 1, 1); const len = (k) => { let sum = 0; for (let i = 0; i < g.n; i++) if (Math.abs(g.data[i * 8 + 5] - k) < 1e-6) sum += Math.hypot(g.data[i * 8 + 2] - g.data[i * 8], g.data[i * 8 + 3] - g.data[i * 8 + 1]); return sum; };
  g.begin(); g.reserve(500, 500, 100, 20, 0); g.reserve(530, 500, 100, 20, 0); g.reserve(200, 500, 40, 20, -1); g.begin(); g.pen(1, 1, 0); const m = 2 * 1.6 * g.unit;
  g.behind(0, 500, 1000, 500, 0.25); assert.ok(Math.abs(len(0.25) - (130 + m + 40 + m)) < 0.01); assert.ok(Math.abs(len(0.25) + len(1) - 1000) < 0.01);
  g.n = 0; g.behind(0, 400, 1000, 400, 0.25); assert.equal(g.n, 1); g.n = 0; g.behind(500, 0, 500, 1000, 0); assert.ok(Math.abs(len(1) - (1000 - 20 - m)) < 0.01); g.n = 0; g.behind(480, 495, 520, 505, 0); assert.equal(g.n, 0); g.behind(NaN, 0, 1, 1, 1); assert.equal(g.n, 0);
  // bare text wants nothing behind it at all, also where another box lies over it
  g.begin(); g.reserve(500, 500, 200, 200, 0); g.bare = true; g.reserve(500, 500, 100, 20, 0); g.begin(); g.pen(1, 1, 0); const w = 2 * 2.6 * g.unit; g.behind(0, 500, 1000, 500, 0.25, 0); assert.ok(Math.abs(len(0.25) - (200 + m - 100 - w)) < 0.01); assert.ok(Math.abs(len(1) - (1000 - 200 - m)) < 0.01);
  g.n = 0; g.behind(0, 500, 1000, 500, 1, 0); assert.ok(Math.abs(len(1) - (1000 - 100 - w)) < 0.01); assert.equal(g.n, 2); assert.equal(g.room(500, 580, 5, 5), 0); assert.equal(g.room(500, 580, 5, 5, true), 1);
  assert.equal(g.room(500, 500, 5, 5), 0); assert.equal(g.room(500, 900, 5, 5), 1); g.begin(); assert.equal(g.keptN, 0);
});

// ------------------------------------------------------------------------------------------------ in two hands
const SMALLEST = [320, 460], NOTCH_P = { top: 47, right: 0, bottom: 34, left: 0 }, NOTCH_L = { top: 0, right: 34, bottom: 21, left: 34 };
/** A phone of this shape: its layout (null when it is only held: a replay), its HUD, and the view it shows, from the flight deck and from behind. */
function phone(w, h, { insets, lefty = false, held = false, foot = 0, crease = null } = {}) {
  const L = held ? null : computeLayout({ w, h, touch: true, insets, lefty, crease }), v = L ? L.view : { w, h }, hud = createHud(), cam = new PerspectiveCamera(50, v.w / v.h, 2, 2e5), rig = new CameraRig(cam), eye = frame(v.w / v.h, {}, L ? L.mode : 'held');
  hud.resize(w, h, 2); hud.setLayout(L, true, foot); rig.cut('chase');
  return {
    L, v, hud, name: `${w}x${h}${insets ? ' with a notch' : ''}${lefty ? ' for the left hand' : ''}${held ? ' only held' : ''}`,
    look(s, opts, dt) {
      if (opts.mode === 'chase') rig.update(s, dt, v.w / v.h);
      else { cam.fov = eye.fov; cam.aspect = v.w / v.h; cam.updateProjectionMatrix(); cam.position.set(s.pos.x, s.pos.y + 5, s.pos.z); cam.quaternion.set(s.quat.x, s.quat.y, s.quat.z, s.quat.w); cam.rotateX(eye.pitch); cam.updateMatrixWorld(); }
      hud.update(s, cam, opts, dt);
    },
    /** The first text that lies on other text (the frame of the caution box may just touch a neighbour), on something a thumb needs, or not wholly in the view: what is wrong, or ''. The words on the map belong to it. */
    trouble() {
      const g = hud.g, m = 2.6 * g.unit, map = hud.layout.map, mapOn = hud.map > 0.05, boxes = [], on = (a, r) => r.w > 0 && a[0] < r.x + r.w && a[2] > r.x && a[1] < r.y + r.h && a[3] > r.y, near = (a, c) => Math.hypot(Math.max(a[0], Math.min(c.x, a[2])) - c.x, Math.max(a[1], Math.min(c.y, a[3])) - c.y) < c.r;
      for (let i = 0; i < g.textN; i++) { const a = [g.text4[i * 4] + m, g.text4[i * 4 + 1] + m, g.text4[i * 4 + 2] - m, g.text4[i * 4 + 3] - m]; if (g.textBare[i] && !(Math.abs(a[0] - map.x) < 0.6 && Math.abs(a[1] - map.y) < 0.6)) boxes.push(a); }
      for (const [i, a] of boxes.entries()) {
        const at = a.map(Math.round).join();
        for (const b of boxes.slice(0, i)) if (Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 2.5 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 2.5) return `text ${at} on ${b.map(Math.round)}`;
        if (a[0] < 1 || a[1] < 1 || a[2] > v.w - 1 || a[3] > v.h - 1) return `text ${at} leaves the view`;
        if (mapOn && on(a, map)) return `text ${at} on the map`;
        if (L) for (const [name, r] of [['lever', L.lever], ['light of the lever', L.auto], ['caption', L.caption], ['warning lights', L.chips], ['small buttons', { x: L.corners.x, y: L.corners.y, w: 3 * L.corners.size + 2 * L.corners.gap, h: L.corners.size }]]) if (on(a, r)) return `text ${at} on the ${name}`;
        if (L && (near(a, L.stick) || near(a, L.action))) return `text ${at} under a thumb`;
        if (L && a[1] < L.field.y + 30 && a[0] > L.field.x) return `text ${at} under the hints`;
      }
      return g.textN >= 31 ? 'more text than there are boxes' : '';
    },
  };
}
const PHONES = () => [phone(951, 585), phone(669, 867), phone(594, 368), phone(382, 580), phone(385, 571), phone(393, 660, { insets: NOTCH_P }), phone(734, 343, { insets: NOTCH_L }), phone(594, 330), phone(...SMALLEST), phone(669, 867, { crease: 392 }), phone(669, 810, { crease: 335 }),
  phone(594, 368, { lefty: true }), phone(382, 580, { lefty: true }), phone(594, 368, { held: true }), phone(382, 580, { held: true }), phone(951, 585, { held: true })];
/** A flight by the computer, seen on all of them at once; every caution comes up on the way. */
function fliesOn(id, mode, phones, check, from = 'own', until = () => false) {
  const m = flownFrom(missionById(id), from), runway = SITES[m.site].runways[m.runway], S = new Session(m, { ground: createGround(m.site, m.runway), record: false }), opts = { mode, declutter: 0, map: true, night: 0, brightness: 1, runway, ogsDeg: m.ogsDeg || 20 };
  S.controls.autopilot = true; let i = 0;
  for (; i < 30 * 400 && !S.over && !until(S.state); i++) {
    for (let k = 0; k < 4; k++) S.step(null); if (S.over) break; S.sim.interp(1, S.view); const s = S.view; S.drain((e) => { for (const p of phones) p.hud.onEvent(e); });
    if (!s.wowMain && i > 300) s.caution = ['', 'GEAR', 'SPEED', 'SINK RATE', 'LOW ENERGY'][Math.floor(i / 300) % 5];
    for (const p of phones) { p.look(s, opts, FRAME); check(p, s, i); }
  }
  assert.ok(i > 800, 'it was a whole flight');
}

test('on a phone nothing is written on other words, on the map, on a control or outside the view, in any shape, all the way down', () => {
  for (const [id, mode] of [['sts-26', 'cockpit'], ['sts-26', 'chase'], ['drill-hac', 'cockpit'], ['drill-hac', 'chase']]) {
    const phones = PHONES(), run = new Map(); // the digits glide from one place to the next: a touch in passing is no fault, one that lasts is
    fliesOn(id, mode, phones, (p, s) => { const t = p.trouble(), n = t ? (run.get(p) || 0) + 1 : 0; run.set(p, n); assert.ok(n < 6, `${id} ${mode} ${p.name}, ${s.phase} at ${s.t.toFixed(1)} s: ${t}`); });
  }
});

test('the Mach number: there while she is supersonic, gone soon after, on nothing else, on every glass and from behind', () => {
  const inks = (hud) => { const at = {}, { text } = hud.g; hud.g.text = function (str, x, y, h, a) { if (str === 'M' || str === 'KT') at[str] = Math.max(at[str] || 0, this.ink); return text.call(this, str, x, y, h, a); }; return at; };
  for (const mode of ['cockpit', 'chase']) {
    const phones = PHONES(), at = phones.map((p) => inks(p.hud)), run = new Map(); let above = 0, below = 0;
    fliesOn('sts-26', mode, phones, (p, s, i) => {
      const t = p.trouble(), n = t ? (run.get(p) || 0) + 1 : 0, q = at[phones.indexOf(p)]; run.set(p, n); assert.ok(n < 6, `${mode} ${p.name} at Mach ${s.mach.toFixed(2)}: ${t}`);
      if (i > 30 && s.mach > 1 && !s.caution && i % 300 > 1) { above++; assert.ok(q.M > 0.5, `${mode} ${p.name}: no Mach number at ${s.mach.toFixed(2)}`); } if (s.mach < 0.935) { below++; assert.ok(!q.M, `${mode} ${p.name}: still there at ${s.mach.toFixed(2)}`); } delete q.M; delete q.KT;
    }, 'long', (s) => s.mach < 0.9); assert.ok(above > 5000 && below > 100);
  }
  for (const [w, h] of [[1280, 800], [1920, 1080], [960, 540]]) {   // on a desk it stands in for KT at the foot of the tape, and gives the place back
    const { hud, look } = glass(w, h), q = inks(hud), s = over({ kt: 240, ft: 60000, phase: PHASE.TAEM }), seen = []; s.gear = GEAR.UP; s.gearPos = 0;
    for (const mach of [1.6, 1.02, 0.955, 0.93, 0.9]) { s.mach = mach; for (let i = 0; i < 40; i++) { delete q.M; delete q.KT; look(s, { mode: 'cockpit', declutter: 0 }); } seen.push([q.M || 0, q.KT || 0]); assert.equal(clashes(hud), '', `${w}x${h} at Mach ${mach}`); }
    assert.ok(seen[0][0] > 0.5 && !seen[0][1] && seen[1][0] > 0.5 && seen[2][0] > 0.1 && !seen[2][1] && !seen[3][0] && seen[3][1] > 0.1 && seen[4][1] > 0.5, JSON.stringify(seen));
  }
});

test('on the open phone, rolling, the words under the two strips end above the hand of the speedbrake, and the wind is not written there', () => {
  const phones = [phone(951, 585), phone(669, 867), phone(669, 867, { crease: 392 }), phone(669, 810, { crease: 335 })], at = phones.map(() => ({})); let seen = 0;
  phones.forEach((p, k) => { const { text } = p.hud.g; p.hud.g.text = function (str, x, y, h, a) { if (y < p.v.h && this.ink > 0.05) at[k][str] = y + (str === 'SB' ? 0 : h / 2); return text.call(this, str, x, y, h, a); }; });
  fliesOn('drill-flare', 'cockpit', phones, (p, s) => { const q = at[phones.indexOf(p)]; if (s.wowNose && s.gs > 5 && q.BRAKES && q.SB) { seen++; for (const w of ['BRAKES', 'FT LEFT']) assert.ok(q[w] < q.SB - 14 * p.hud.s, `${p.name}: ${w} ends at ${q[w]}, the speedbrake is at ${q.SB}`); if (p.hud.onDeck) assert.ok(!q.KT, `${p.name}: the wind`); } for (const w in q) delete q[w]; });
  assert.ok(seen > 400, 'she braked');
});

test('in a replay on a phone the rows and the standby numbers end above the bar and above the strip that the phone keeps below it', () => {
  for (const [w, h] of [[951, 585], [594, 368], [382, 580], [669, 810], [734, 343]]) for (const foot of [0, 13, 26]) {
    const { hud } = phone(w, h, { held: true, foot }), end = h - barOf(w, h) - foot; assert.ok(hud.rowB < end - 8, `${w}x${h}: the last row at ${hud.rowB}, the bar at ${end}`); assert.ok(Math.abs(phone(w, h, { held: true }).hud.rowB - hud.rowB - foot) < 0.01);
    for (const chase of [false, true]) { hud.placeBackup(chase); const b = hud.layout.backup; assert.ok(b.y + b.h <= end, `${w}x${h}: the standby numbers`); }
  }
});

test('on a phone it can be read: speed and altitude 13 px, no number under 10, lines of 1.2 px', () => {
  for (const mode of ['cockpit', 'chase']) {
    const phones = PHONES(), words = phones.map((p) => reader(p.hud).words);
    fliesOn('sts-26', mode, phones, (p, s, i) => {
      const w = words[phones.indexOf(p)], g = p.hud.g; if (i > 40) {
        if (!s.wowMain) assert.ok(p.hud.sh >= 13 && p.hud.ah >= 13, `${mode} ${p.name}: digits of ${p.hud.sh} and ${p.hud.ah} px`);
        for (const [str, , h] of w) if (/^[-\d]+$/.test(str)) assert.ok(h >= 10, `${mode} ${p.name}: "${str}" is ${h} px`); else if (/[A-Z]{2}/.test(str)) assert.ok(h >= 9, `${mode} ${p.name}: "${str}" is ${h} px`);
        for (let k = 0; k < g.n; k++) if (g.data[k * 8 + 7] < 2) assert.ok(g.data[k * 8 + 4] >= 0.6, `${mode} ${p.name}: a line of ${2 * g.data[k * 8 + 4]} px`);
      }
      w.length = 0;
    });
  }
});

test('the screen in the deck: the map, the slope, the runway, each inside its glass, never dark, whatever the picture shows', () => {
  for (const [w, h] of [[669, 867], [382, 580], [385, 571]]) {
    const p = phone(w, h), m = p.L.map, pages = []; assert.ok(m.y >= p.L.panel.y, 'it hangs on the panel'); let least = 1e9;
    for (const mode of ['cockpit', 'off']) fliesOn('drill-hac', mode, [p], (q, s, i) => {
      const { g, deck2 } = p.hud; if (i < 40) return; if (pages.at(-1) !== deck2.page) pages.push(deck2.page);
      let n = 0; for (let k = 0; k < g.n; k++) {
        const d = g.data.subarray(k * 8, k * 8 + 8), ring = d[7] === 1, r = d[7] < 2 ? d[4] + (ring ? d[2] : 0) : 0, x0 = ring ? d[0] : Math.min(d[0], d[2]), x1 = ring ? d[0] : Math.max(d[0], d[2]), y0 = ring ? d[1] : Math.min(d[1], d[3]), y1 = ring ? d[1] : Math.max(d[1], d[3]);
        if (y1 < p.v.h) continue; assert.ok(x0 - r > m.x - 1 && x1 + r < m.x + m.w + 1 && y0 - r > m.y - 1 && y1 + r < m.y + m.h + 1, `${w}x${h} ${s.phase}: a stroke at ${x0},${y0} ${x1},${y1} leaves the glass`);
        if (d[5] > 0.25) n++;
      }
      if (deck2.ink > 0.99) least = Math.min(least, n);
    });
    assert.deepEqual(pages, [PAGE.MAP, PAGE.SLOPE, PAGE.RUNWAY, PAGE.MAP, PAGE.SLOPE, PAGE.RUNWAY]); assert.ok(least >= 20, `never fewer than ${least} strokes`);
  }
});

test('the runway on the smallest glass leaves its number alone, and the slope it is measured against has no step', () => {
  const g = createHud().g, screen = new DeckScreen(), rwy = { length: 11900, width: 91 }, s = over({ kt: 200 }); s.pos.z = -700; s.wowMain = s.wowNose = true; g.setSize(382, 580, 2, 0.6, true);
  for (const w of [84, 90, 100, 111, 127, 140, 190]) {
    let left = 1e9, right = 0; const num = g.num; g.num = function (v, x, y, h, ...a) { const wd = num.call(this, v, x, y, h, ...a); if (v > 1e4) left = x - wd; return wd; };
    g.begin(); screen.reset(); screen.draw(g, s, rwy, 0, 0, w, w, 7, true, 20 * RAD, 0, 1 / 30, true); g.num = num;
    for (let k = 0; k < g.n; k++) { const d = g.data.subarray(k * 8, k * 8 + 8); if (d[7] === 0 && Math.abs(d[0] - d[2]) < 0.01 && Math.abs(d[1] - d[3]) > w / 2) right = Math.max(right, d[0]); }
    assert.ok(right > 5 && left > right + 4, `${w} px: the runway ends at ${right}, the number begins at ${left}`);
  }
  for (const deg of [18, 20, 24]) { const k = Math.tan(deg * RAD); let last = pathHeight(20000, k), slope = k; for (let z = 19990; z > -300; z -= 10) { const y = pathHeight(z, k), q = (last - y) / 10; assert.ok(q >= -1e-9 && Math.abs(q - slope) < 0.01, `${deg} degrees, ${z} m`); last = y; slope = q; } }
});

test('far beside the centreline the slope page says how far and on which side, beside its scale, and stops when the pointer moves again', () => {
  const g = createHud().g, screen = new DeckScreen(), rwy = { length: 4500, width: 91 }, s = over({ kt: 290, ft: 9000, z: 9000 }), put = g.num, write = g.text; g.setSize(669, 867, 2, 1, true);
  for (const w of [84, 88, 100, 128, 192]) for (const side of [1, -1]) for (const [ft, says] of [[570, 570], [1254, 1250], [12340, 12340], [90, 0]]) {
    let n = 0, l = '', left = 0, right = 0, top = 0; const z = ft === 90 ? 9000 : 3000, u = Math.min(1.12, Math.max(0.72, w / 170)), sill = w - 9 - 4 * u - 9 * u;
    g.num = function (v, x, y, h, ...a) { const wd = put.call(this, v, x, y, h, ...a); if (y > sill) { n = v; top = y - h / 2; left = x - wd; assert.ok(h >= 10); } return wd; };
    g.text = function (c, x, y, h, a) { const wd = write.call(this, c, x, y, h, a); if (y > sill) { l += c; right = x; } return wd; };
    s.pos.z = z; s.guid.xtrack = side * ft * 0.3048; s.guid.hErr = 0; screen.reset(); const frame = () => { n = 0; l = ''; g.begin(); screen.draw(g, s, rwy, 0, 0, w, w, 4, false, 20 * RAD, 0, 1 / 30, true); };
    frame(); const pointer = () => { let x = 0; for (let k = 0; k < g.n; k++) { const d = g.data.subarray(k * 8, k * 8 + 8); if (d[7] === 3 && d[1] > sill && Math.abs(d[0] - d[2]) < 0.01) x = d[0]; } return x; };
    if (!says) { assert.equal(n, 0); assert.equal(l, ''); continue; }
    const name = `${w} px, ${ft} ft ${side}`; assert.equal(l, side > 0 ? 'R' : 'L', name); assert.equal(n, says, name); assert.ok(top > sill + 1.5, `${name}: up to ${top}, the ground is at ${sill}`);
    const x = pointer(); assert.ok(left > 2 && right < w - 2, `${name}: ${left} to ${right}`); assert.ok(side > 0 ? x + 4 * u < left : x - 4 * u > right, `${name}: the pointer stands at ${x}, the number from ${left} to ${right}`);
    s.guid.xtrack = side * 20; for (let i = 0; i < 60; i++) frame(); assert.equal(l, '', `${name}: gone again`); assert.equal(n, 0); assert.ok(Math.abs(pointer() - w / 2) < w / 2 - 9, 'and the scale has its whole width again');
  }
  g.num = put; g.text = write;
});

test('the map in the window is a piece of glass like the keys beside it: nothing shows through, and the frame is theirs', () => {
  const css = readFileSync(new URL('../src/ui/touch.css', import.meta.url), 'utf8'), glsl = createHud().g.meshes[1].material.fragmentShader, wide = css.match(/\[data-mode='wide'\] \.t-key \{[^}]*?0 0 0 ([\d.]+)px var\(--line\), 0 0 0 ([\d.]+)px rgba\(0,0,0,([\d.]+)\)/);
  assert.ok(wide, 'the rim of a key'); for (const v of [wide[1], wide[2]]) assert.ok(glsl.includes(`d - ${Number(v).toFixed(2)}`), `a rim of ${v} px`); assert.ok(glsl.includes(Number(css.match(/\.t-key \{ border-radius: ([\d.]+)px/)[1]).toFixed(2)));
  assert.equal(DECK_TUNE.rim, Number(css.match(/--line: color-mix\(in srgb, rgba\(255,255,255,([.\d]+)\)/)[1]));
  for (const [w, h] of [[951, 585], [594, 368]]) { const p = phone(w, h), m = p.L.map; let seen = 0;
    fliesOn('drill-hac', 'cockpit', [p], () => { const { g } = p.hud; for (let k = 0; k < g.n; k++) { const d = g.data.subarray(k * 8, k * 8 + 8); if (d[7] < 5) continue; seen++; assert.deepEqual([d[0], d[1] - d[4], d[2], d[1] + d[4]].map(Math.round), [m.x, m.y, m.x + m.w, m.y + m.h].map(Math.round)); if (d[7] === 5) assert.equal(d[5], 1); } });
    assert.ok(seen > 100); }
});

/** The outline of the combiner in CSS px as this seat sees it: its left half from the foot up, [x, y] each. The right half is its mirror image but for the few px that the pilot sits beside its middle. */
function combiner(p, right) {
  const seat = LAYOUT.room[p.L.mode + (p.L.small ? 'Small' : '')], C = COMBINER, d = right ? 1 : -1, wide = seat.spread || 0, top = C.top + (seat.rise || 0), e = frame(p.v.w / p.v.h, {}, p.L.mode), cam = new PerspectiveCamera(e.fov, p.v.w / p.v.h, 0.05, 8), v = new Vector3();
  cam.rotation.x = e.pitch; cam.updateMatrixWorld(); return [[C.half + wide, 0], [C.half + wide, C.h1], [C.half2 + wide, top - C.cutH], [C.half2 + wide - C.cut, top]].map(([x, h]) => { v.copy(C.at(d * x, h)).project(cam); return [(v.x * 0.5 + 0.5) * p.v.w, (0.5 - v.y * 0.5) * p.v.h]; });
}
/** Where that edge stands at the height y. */
const edgeAt = (line, y) => { let i = 0; while (i < line.length - 2 && y < line[i + 1][1]) i++; const [a, b] = [line[i], line[i + 1]]; return a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]); };

test('in the flight deck the tapes, their boxes and the last row stand on the glass, and only pointers reach out of it', () => {
  for (const [w, h] of [[669, 867], [669, 810], [669, 902], [768, 954], [382, 580], [385, 571]]) for (const crease of w === 669 ? [null, creaseOf({ w, h, screenW: 951, screenH: 669 })] : [null]) for (const insets of [undefined, NOTCH_P]) {
    const p = phone(w, h, { crease, insets }), { hud } = p, { g } = hud, L = combiner(p, false), R = combiner(p, true), end = L[0][1], spans = [], names = []; let seen = 0;
    for (const name of p.L.small ? ['drawEdges'] : ['drawTapes', 'drawDigits', 'drawWindows']) { const was = hud[name]; hud[name] = function (...a) { const from = g.n; was.apply(this, a); spans.push(from, g.n); names.push(name); }; }
    fliesOn('sts-26', 'cockpit', [p], (_, s, i) => {
      for (let j = 0; j < spans.length; j += 2) for (let k = spans[j]; k < spans[j + 1] && i > 40 && !s.wowMain; k++) {
        const d = g.data.subarray(k * 8, k * 8 + 8); if (d[7] > 2 || d[5] < 0.15 || g.data[k * 8 - 1] === 3 && d[0] === d[2]) continue; // pointers, and the tail of one
        const row = Math.max(hud.rowT, hud.fy - 152 * hud.s), first = names[j / 2] === 'drawWindows' && Math.max(d[1], d[3]) < row + 14 * hud.s;                       // who flies, and the gear on its way
        if (p.L.small && Math.max(d[1], d[3]) < row + 16 * hud.s) continue; if (first) { assert.ok(Math.abs(d[0] - hud.cx) < (hud.tapeX - 40) * hud.s, `${p.name}, ${s.phase}: the first row at ${d[0].toFixed(0)} stands between the tapes`); continue; }  // in a tall window it is above the glass
        for (const [x, y] of [[d[0], d[1]], [d[2], d[3]]]) { seen++; assert.ok(x - d[4] > edgeAt(L, y) - 1 && x + d[4] < edgeAt(R, y) + 1 && y < end, `${p.name}, ${s.phase}: a stroke at ${x.toFixed(0)},${y.toFixed(0)}, the glass from ${edgeAt(L, y).toFixed(0)} to ${edgeAt(R, y).toFixed(0)}, down to ${end.toFixed(0)}`); }
      }
      spans.length = names.length = 0;
    });
    assert.ok(seen > 5000, `${p.name}: ${seen}`);
  }
});

test('in a closed phone held upright the horizon ends before the one who hangs in the window, level and in a bank', () => {
  for (const [w, h] of [[382, 580], [382, 530], [385, 571], [393, 660]]) {
    const p = phone(w, h), { hud } = p, { g } = hud, half = (HUD_TUNE.hand.small.gus - 0.5) * w; let seen = 0;
    const was = hud.drawHorizon; hud.drawHorizon = function (...a) { const from = g.n; was.apply(this, a); for (let k = from; k < g.n; k++) for (const x of [g.data[k * 8], g.data[k * 8 + 2]]) { seen++; assert.ok(Math.abs(x - hud.cx) < half + 1, `${p.name}: the horizon at ${x.toFixed(0)}`); } };
    for (let i = 0; i < 40; i++) { const s = over({ kt: 290, ft: 9000, phase: PHASE.OGS, z: 11000 }); s.t = i * FRAME; s.quat = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), i % 2 ? 0.5 : 0); s.roll = i % 2 ? -0.5 : 0; p.look(s, { mode: 'cockpit', map: true, night: 0 }, FRAME); }
    assert.ok(seen > 40, `${p.name}: ${seen}`);
  }
});

test('there it is whole or not there at all: no dash beside speed and altitude from 200 ft to the touchdown, level and in a small bank', () => {
  for (const [w, h, insets] of [[382, 580], [382, 530], [385, 571], [393, 660, NOTCH_P]]) {
    const p = phone(w, h, { insets }), { hud } = p, { g } = hud, pieces = []; let high = 0, low = 0;
    const was = hud.drawHorizon; hud.drawHorizon = function (...a) { const from = g.n; was.apply(this, a); pieces.length = 0; for (let k = from; k < g.n; k++) { const d = g.data.subarray(k * 8, k * 8 + 8); pieces.push(Math.hypot(d[2] - d[0], d[3] - d[1])); } };
    fliesOn('sts-26', 'cockpit', [p], (_, s, i) => { const ft = s.radAlt * M2FT; if (i < 40 || s.wowMain) return; if (ft > 3000) { high++; assert.ok(pieces.length && Math.max(...pieces) > 0.5 * w, `${p.name}: up here it is on the glass`); } if (ft < 200) { low++; for (const l of pieces) assert.ok(l > 39, `${p.name} at ${ft.toFixed(0)} ft: a dash of ${l.toFixed(0)} px`); } });
    assert.ok(high > 300 && low > 200);
    for (const deg of [-8, -4, 4, 8]) for (let sink = 0; sink <= 6; sink += 0.5) { const s = over({ kt: 230, ft: 60, z: 200 }); s.quat = new Quaternion().setFromEuler(new Euler(0.1, 0, -deg * RAD, 'YXZ')); s.pitch = 0.1; s.roll = deg * RAD; s.vel.y = -sink; for (let i = 0; i < 30; i++) { s.t += FRAME; p.look(s, { mode: 'cockpit', map: true, night: 0 }, FRAME); } for (const l of pieces) assert.ok(l > 39, `${p.name}, ${deg} deg of bank, ${sink} m/s: a dash of ${l.toFixed(0)} px`); }
  }
});

test('rolling in a closed phone held upright the strip is on the screen in the deck and not beside the glass as well; everywhere else it stays', () => {
  for (const [w, h, mode, own] of [[382, 580, 'cockpit', false], [385, 571, 'cockpit', false], [382, 580, 'chase', true], [594, 368, 'cockpit', true], [669, 867, 'cockpit', true], [951, 585, 'cockpit', true]]) {
    const p = phone(w, h), { hud } = p, { words, clear } = reader(hud), seen = new Set(), name = `${p.name} ${mode}`; let from = 0, strokes = 0; const was = hud.drawRollout; hud.drawRollout = function (...a) { from = hud.g.n; was.apply(this, a); strokes += hud.g.n - from; };
    fliesOn('sts-51d', mode, [p], (_, s) => { if (s.wowNose) for (const q of words) seen.add(q[0]); clear(); });
    assert.equal(seen.has('FT LEFT'), own, name); assert.equal(strokes > 0, own, name); assert.ok(seen.has('G'), `${name}: the speed over the ground stays`); if (!own) assert.equal(hud.deck2.page, PAGE.RUNWAY, `${name}: the screen below shows it`);
  }
  const p = phone(382, 580), { words } = reader(p.hud); for (let i = 0; i < 20; i++) { const s = over({ kt: 150, z: -1500, phase: PHASE.ROLLOUT }); s.t = 10 + i * FRAME; s.wowMain = s.wowNose = true; s.chute = CHUTE.FULL; words.length = 0; p.look(s, { mode: 'cockpit', map: true, night: 0 }, FRAME); }
  const chute = words.findLast((q) => q[0] === 'CHUTE');       // the first one is on the screen in the deck
  assert.ok(chute && Math.abs(chute[3] - p.hud.wordL) < 1, 'and the word about the chute has the corner of the glass');
});

test('on the open phone held upright no rung of the ladder and no number of it touches the last row, from 300 ft to the touchdown', () => {
  const sizes = [[669, 867], [669, 810], [669, 902]].flatMap(([w, h]) => [phone(w, h), phone(w, h, { crease: creaseOf({ w, h, screenW: 951, screenH: 669 }) })]);
  for (const id of ['sts-51d', 'special-boards']) for (const p of sizes) {
    const { hud } = p, { g } = hud, was = Object.getPrototypeOf(hud).drawLadder; let from = 0, to = 0, seen = 0; hud.drawLadder = function (...a) { from = g.n; was.apply(this, a); to = g.n; };
    fliesOn(id, 'cockpit', [p], (_, s) => { if (s.radAlt * M2FT < 300 && !s.wowMain) for (let k = from; k < to; k++) { const d = g.data.subarray(k * 8, k * 8 + 8); if (d[5] < 0.02) continue; seen++; const y = Math.max(d[1], d[3]) + d[4]; assert.ok(y < hud.lastRow(false) - 14 * hud.s, `${id} ${p.name} at ${(s.radAlt * M2FT).toFixed(0)} ft: a piece down to ${y.toFixed(0)}, the pointer of the speedbrake begins at ${(hud.lastRow(false) - 14 * hud.s).toFixed(0)}`); } from = to = 0; });
    assert.ok(seen > 2000, `${p.name}: the rest of it is there, ${seen}`);
  }
});

test('between two thumbs the numbers of the tapes, their units and the wind stand on the glass, in a low window as well', () => {
  for (const [w, h, insets, lefty] of [[951, 530], [951, 560], [951, 585], [951, 620], [951, 530, NOTCH_L], [951, 585, NOTCH_L], [951, 530, undefined, true]]) {
    const p = phone(w, h, { insets, lefty }), { hud } = p, { g } = hud, L = combiner(p, false), R = combiner(p, true), tapes = [], wind = []; let at = null, seen = 0, blown = 0;
    const put = (x, y, wd, hh, a) => at?.push([a < 0 ? x : a > 0 ? x - wd : x - wd / 2, y - hh / 2, wd, hh]), { text, num } = g, { drawTapes, feelWind } = hud;
    g.text = function (str, x, y, hh, a) { const wd = text.call(this, str, x, y, hh, a); if (this.ink > 0.05) put(x, y, wd, hh, a); return wd; }; g.num = function (v, x, y, hh, a, ...r) { const wd = num.call(this, v, x, y, hh, a, ...r); if (this.ink > 0.05) put(x, y, wd, hh, a); return wd; };
    hud.drawTapes = function (...a) { at = tapes; drawTapes.apply(this, a); at = null; }; hud.feelWind = function (...a) { at = wind; return feelWind.apply(this, a); };          // the wind is the last thing that is written
    fliesOn('sts-26', 'cockpit', [p], (_, s, i) => {
      at = null; if (i > 40 && !s.wowMain) {
        for (const [x, y, wd, hh] of tapes) { if (y < L[2][1]) continue; seen++; assert.ok(x > Math.max(edgeAt(L, y), edgeAt(L, y + hh)) + 2 && x + wd < Math.min(edgeAt(R, y), edgeAt(R, y + hh)) - 2, `${p.name}, ${s.phase}: a number from ${x.toFixed(0)} to ${(x + wd).toFixed(0)}, the posts at ${edgeAt(L, y).toFixed(0)} and ${edgeAt(R, y).toFixed(0)}`); }   // above the posts there is only the thin edge of the glass
        const units = tapes.slice(-2), foot = Math.max(...units.map((u) => u[1] + u[3])); for (const [x, y, , hh] of wind) { blown++; assert.ok(x > edgeAt(L, y + hh) + 2 && y + hh < L[0][1] - 1.5, `${p.name}, ${s.phase}: the wind ends at ${(y + hh).toFixed(0)}, the glass at ${L[0][1].toFixed(0)}`); assert.ok(y > foot + 20, 'and its arrow has room under the unit'); }
      } tapes.length = wind.length = 0;
    });
    assert.ok(seen > 5000 && blown > 500, `${p.name}: ${seen}, ${blown}`);
  }
});

test('the head turns: the symbols and the glass of the map go with their frame, whatever the brightness; a map in the panel stays', () => {
  const m = flownFrom(missionById('sts-26'), 'long'), S = new Session(m, { ground: createGround(m.site, m.runway), record: false }), runway = SITES[m.site].runways[m.runway], ink = (hud, all = true) => { let sum = 0; for (let i = 0; i < hud.g.n; i++) if (all || hud.g.data[i * 8 + 7] === 5) sum += hud.g.data[i * 8 + 5]; return sum; }; S.controls.autopilot = true; for (let i = 0; i < 600; i++) S.step(null); S.sim.interp(1, S.view);
  for (const [w, h] of [[951, 585], [669, 867], [594, 368], [382, 580]]) for (const brightness of [1, 0.3]) {
    let p; const draw = (glance) => { p = phone(w, h); const o = { mode: 'cockpit', declutter: 0, map: true, night: 0, brightness, runway, ogsDeg: 20 }; if (glance !== undefined) o.glance = glance; for (let i = 0; i < 40; i++) p.look(S.view, o, FRAME); return p.hud.g.data.slice(0, p.hud.g.n * 8); };
    const as = draw(undefined), plate = ink(p.hud, false); assert.deepEqual(draw(1), as, 'straight ahead nothing is different'); if (!p.hud.onDeck) assert.ok(plate > 0.3, `${p.name}: dark glass, and not dimmed with the ink: ${plate}`);
    draw(0.5); if (!p.hud.onDeck) assert.ok(Math.abs(ink(p.hud, false) - plate / 2) < 1e-3, p.name); draw(0); if (p.hud.onDeck) assert.ok(ink(p.hud) > 5, `${p.name}: it is built in`); else assert.equal(ink(p.hud), 0, `${p.name}: a black square is left`);
  }
});
test('from behind, the Mach number stands clear of the speed under it, on every glass', () => {
  const see = (hud, o) => { const { text } = hud.g; hud.g.text = function (str, x, y, h, a) { if (str === 'M') { o.m = y + h / 2; o.gap = hud.sy - hud.sh / 2 - o.m; } return text.call(this, str, x, y, h, a); }; return o; }, s = over({ kt: 240, ft: 60000, phase: PHASE.TAEM }); s.gear = GEAR.UP; s.gearPos = 0; s.mach = 1.8;
  for (const p of [phone(382, 580), phone(594, 368), phone(669, 867), phone(951, 585)]) { const o = see(p.hud, {}); for (let i = 0; i < 40; i++) p.look(s, { mode: 'chase', declutter: 0 }, FRAME); assert.ok(o.gap >= 6.9 && o.gap < 14, `${p.name}: ${o.gap} px`); }
  for (const [w, h] of [[1280, 720], [1920, 1080]]) { const { hud, look } = glass(w, h), o = see(hud, {}); for (let i = 0; i < 40; i++) look(s, { mode: 'chase', declutter: 0 }); assert.ok(o.gap >= 8.9 * hud.s - 1e-6, `${w}: ${o.gap}`); }
});
test('back on a desk not a stroke is different from a HUD that was never in anybody\'s hands', () => {
  const a = createHud(), b = createHud(), cam = new PerspectiveCamera(50, 1280 / 720, 2, 2e5), L = computeLayout({ w: 382, h: 580, touch: true }), rwy = Object.values(Object.values(SITES)[0].runways)[0], opts = { mode: 'cockpit', declutter: 0, map: true, night: 0, brightness: 1, runway: rwy, ogsDeg: 20 };
  b.resize(382, 580, 2); b.setLayout(L, true); b.setLayout(null, true); a.resize(1280, 720, 1); b.resize(1280, 720, 1); b.setLayout(null, false);
  for (const mode of ['cockpit', 'chase']) for (let i = 0; i < 60; i++) {
    const s = over({ kt: 280, ft: 900 - i * 10, z: 2000 - i * 20 }); s.t = 10 + i * FRAME; opts.mode = mode; cam.position.set(s.pos.x, s.pos.y + 5, s.pos.z); cam.updateMatrixWorld(); a.update(s, cam, opts, FRAME); b.update(s, cam, opts, FRAME);
    assert.equal(b.g.n, a.g.n); assert.deepEqual(b.g.data.slice(0, b.g.n * 8), a.g.data.slice(0, a.g.n * 8), `${mode}, frame ${i}`);
  }
});

// ------------------------------------------------------------------------------------------------ chasing the diamond
/** Flies with arrow keys and looks at one thing: how far the diamond is from the marker, in px, a moment ago. Taps in proportion, waits, looks again. */
function chaser(mission, { gainR = 2, gainP = 2, delay = 0.2, dead = 4, seed = 1, wait = 0.18 }) {
  const sim = new Sim(mission, { seed, assist: 'pilot' }), c = createControls(), s = sim.state, { hud, look } = glass(), opts = { mode: 'cockpit', map: false, declutter: 2 };
  const seen = []; let keyP = 0, keyR = 0, endP = 0, endR = 0, freeP = 0, freeR = 0, n = 0, bank = 0;
  while (!sim.over && !s.wowMain && s.t < 900) {
    if (n++ % 4 === 0) { look(s, opts); seen.push([s.t, hud.diamond.x - hud.marker.x, hud.diamond.y - hud.marker.y]); while (seen.length > 1 && seen[1][0] <= s.t - delay) seen.shift(); }
    const [, x, y] = seen[0], t = s.t;
    if (keyP) { if (t >= endP) { keyP = 0; freeP = t + wait; } } else if (t > freeP && Math.abs(y) > dead) { keyP = Math.sign(y); endP = t + Math.min(0.7, 0.05 + Math.abs(y) * 0.011 * gainP); }
    if (keyR) { if (t >= endR) { keyR = 0; freeR = t + wait; } } else if (t > freeR && Math.abs(x) > dead) { keyR = Math.sign(x); endR = t + Math.min(0.6, 0.04 + Math.abs(x) * 0.007 * gainR); }
    c.pitch = shapeKey(c.pitch, -keyP, DT); c.roll = shapeKey(c.roll, keyR, DT); if (s.radAlt < 95) c.gear = true;
    sim.step(c); sim.events.length = 0; if (s.phase !== PHASE.HAC && s.phase !== PHASE.TAEM && s.phase !== PHASE.PREFINAL) bank = Math.max(bank, Math.abs(s.roll * DEG));
  }
  const td = sim.record.td; return { home: !!td && !sim.record.crash && Math.abs(td.lateral) < 40 && td.downrange > -300, bank, why: sim.record.crash?.reason || (td ? `${Math.round(td.lateral * M2FT)} ft beside, at ${Math.round(td.downrange * M2FT)} ft, ${Math.round(td.eas * MS2KT)} kt` : 'never came down') };
}
const windy = (start, i) => calm({ start, wind: { kt: [0, 6, 10][i % 3], fromDeg: [330, 60, 240][i % 3], gust: 0 }, turbulence: 0.1 });
// HUD_TUNE.leadTrack is what this is about. At 1.6 s, the value before the first playtest, most of these are lost to a growing swing from side to side.
test('whoever only chases the diamond lands, however far beside the centreline the final starts', () => {
  let i = 0; for (const dX of [-305, -200, -100, 0, 100, 200, 305]) for (const [gainR, delay] of [[1, 0.3], [2, 0.15], [3, 0.3], [5, 0.15]]) {
    const r = chaser(windy({ preset: 'final', dX }, i), { gainR, delay, seed: 1 + i % 5 }); i++;
    assert.ok(r.home, `${dX} m, gain ${gainR}, ${delay} s: ${r.why}`); assert.ok(r.bank < 40, `${dX} m, gain ${gainR}, ${delay} s: ${r.bank.toFixed(0)} degrees of bank`);
  }
});
test('...and around the heading alignment cone', () => {
  let i = 0; for (const hacSide of [-1, 1]) for (const [gainR, delay] of [[1, 0.15], [1, 0.3], [2, 0.15], [3, 0.3], [5, 0.3]]) { const r = chaser(windy({ preset: 'hac', hacSide }, i), { gainR, delay, seed: 1 + i % 5 }); i++; assert.ok(r.home, `side ${hacSide}, gain ${gainR}, ${delay} s: ${r.why}`); }
});
