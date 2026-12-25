// The vehicle's pictures cannot be judged in node, but what decides them can: which lights are on, which lamps glow, what the depth mask is made of.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createState, CHUTE, GEAR, PHASE } from '../src/shared/state.js';
import { SITES } from '../src/world/sites.js';
import { computeEnv } from '../src/world/env.js';
import { setShade } from '../src/world/shade.js';
import { missionById } from '../src/game/missions.js';
import { CameraRig } from '../src/game/cameras.js';
import { Governor } from '../src/game/quality.js';
import { Session } from '../src/game/session.js';
import { createGround } from '../src/world/ground.js';

// A canvas that swallows every drawing call: the atlases are only ever printed on.
const metrics = { width: 10, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 10, actualBoundingBoxAscent: 7, actualBoundingBoxDescent: 2 };
const words = [];
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, getContext: () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? () => metrics : k === 'getImageData' || k === 'createImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(4 * (w || 1) * (h || 1)), width: w, height: h }) : k === 'fillText' ? (t) => words.push(String(t)) : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } }) }) };
const { createCockpit, paneBounds } = await import('../src/render/cockpit.js');
const { createOrbiter, ORBITER_TUNE } = await import('../src/render/orbiter.js');
const { SHADOW } = await import('../src/render/orbiter-shadow.js');
const { LAMP } = await import('../src/render/cockpit-interior.js');
const { glareFrom } = await import('../src/render/cockpit-glass.js');
const { LAYOUT, WINDOWS, frame } = await import('../src/render/cockpit-layout.js');
const { createEffects } = await import('../src/render/effects.js');

const envOf = (id, patch = {}) => { const m = { ...missionById(id), ...patch }, s = SITES[m.site], env = computeEnv(m, s, s.runways[m.runway]); setShade(env, env.night > 0.35 ? env.lights : 0); return env; };
/** On the runway z metres past the threshold (negative), rolling. */
const rolling = (z, gs = 80) => { const s = createState(); s.pos.z = z; s.vel.z = -gs; s.gs = s.tas = s.eas = s.wheelSpeed = gs; s.wowMain = true; s.gear = GEAR.DOWN; s.gearPos = 1; s.phase = PHASE.ROLLOUT; return s; };
const hullOf = (o) => { const sh = { uniforms: {}, vertexShader: '', fragmentShader: '' }; o.group.children[0].material.onBeforeCompile(sh, null); return sh.uniforms; };
const sum = (v) => v.x + v.y + v.z;

test('by day the orbiter gets no night light, at touchdown or at wheels stop', () => {
  for (const id of ['sts-26', 'sts-41b', 'special-boards']) {
    const env = envOf(id), o = createOrbiter({ name: 'Discovery', quality: 'low' }), u = hullOf(o), s = rolling(-900), ground = env.air.groundColor;
    o.update(s, 1 / 60, 0, env); assert.equal(u.uDark.value, 0, id);
    s.gs = s.wheelSpeed = 0; s.vel.z = 0; s.phase = PHASE.STOPPED; for (let i = 0; i < 300; i++) o.update(s, 1 / 60, i / 60, env);
    assert.equal(u.uDark.value, 0, id); assert.deepEqual(u.uGroundRad.value.toArray(), Array.from(ground), 'what shiny tiles mirror is untouched'); o.dispose();
  }
});

test('at night the lit runway lights her from below and from the lamps, and lets go with height', () => {
  const env = envOf('sts-8'), o = createOrbiter({ name: 'Challenger', quality: 'low', chute: false }), u = hullOf(o), s = rolling(-900);
  o.update(s, 1 / 60, 0, env); const low = sum(u.uBounce.value); assert.equal(u.uDark.value, 1); assert.ok(low > 0.5, `bounce ${low}`); assert.ok(sum(u.uFillCol.value[0]) > 0.2 && sum(u.uFillCol.value[1]) > 0.2);
  assert.ok(u.uFillAt.value[0].x < -500 && u.uFillAt.value[1].x > 500, 'one source on either side'); assert.equal(sum(u.uFillCol.value[2]), 0, 'no floodlights while she rolls');
  s.wowMain = false; s.pos.y = s.alt = s.radAlt = 80; o.update(s, 1 / 60, 0, env); const mid = sum(u.uBounce.value); assert.ok(mid > 0 && mid < low * 0.8, `${mid} of ${low}`);
  s.pos.y = s.alt = s.radAlt = ORBITER_TUNE.night.gone + 5; o.update(s, 1 / 60, 0, env); assert.equal(u.uDark.value, 0); o.dispose();
});

test('the convoy floodlights come up over two seconds after wheels stop, never in a crash, and go out on restart', () => {
  const env = envOf('sts-8'), o = createOrbiter({ name: 'Challenger', quality: 'low', chute: false }), u = hullOf(o), s = rolling(-3100, 0), key = () => sum(u.uFillCol.value[2]); s.phase = PHASE.STOPPED;
  o.update(s, 1 / 60, 0, env); const start = key(); for (let i = 0; i < 60; i++) o.update(s, 1 / 60, 0, env); const half = key(); for (let i = 0; i < 70; i++) o.update(s, 1 / 60, 0, env); const full = key();
  assert.ok(start < full * 0.01 && half > full * 0.4 && half < full * 0.6 && Math.abs(full - ORBITER_TUNE.night.keyCol.reduce((a, b) => a + b)) < 1e-6, `${start} ${half} ${full}`);
  o.update(s, 0, 0, env); assert.equal(key(), full, 'a paused game keeps them');
  s.phase = PHASE.CRASHED; o.update(s, 1 / 60, 0, env); assert.equal(key(), 0); s.phase = PHASE.STOPPED; for (let i = 0; i < 130; i++) o.update(s, 1 / 60, 0, env); o.reset(); o.update(s, 1 / 60, 0, env); assert.ok(key() < full * 0.01); o.dispose();
});

test('under a closed deck the shadow is faint, soft and nearly below her; under a clear sky it is what it was', () => {
  const o = createOrbiter({ name: 'Discovery', quality: 'low' }), mat = () => o.group.children.find((c) => c.name === 'orbiter-shadow').material.uniforms, s = rolling(-900); s.wowMain = false; s.pos.y = s.alt = s.radAlt = 15; s.speedbrake = 0.7;
  const clear = envOf('sts-26'); o.update(s, 1 / 60, 0, clear); let u = mat(); assert.equal(u.uSun.value, 1); assert.equal(u.uSoft.value, 0); assert.ok(Math.abs(u.uSunB.value.y - clear.lightDir.y) < 1e-6); assert.ok(Math.abs(u.uSplit.value - 0.7) < 1e-6);
  const grey = envOf('sts-26', { clouds: { cover: 0.95, baseM: 700, topM: 1100 } }); assert.ok(grey.clouds.deck > 0.9, `deck ${grey.clouds.deck}`); o.update(s, 1 / 60, 0, grey); u = mat();
  assert.ok(u.uSun.value < 0.25 && u.uSun.value > 0.1, `strength ${u.uSun.value}`); assert.ok(u.uSoft.value > 3 && u.uSoft.value <= SHADOW.soft[2]); assert.ok(u.uSunB.value.y > grey.lightDir.y + 0.1); o.dispose();
});

test('where the sun reaches the ground under her belly it is hardly dark, or she has a second shadow; by moonlight and under a deck it is what it was', () => {
  const o = createOrbiter({ name: 'Discovery', quality: 'low' }), u = o.group.children.find((c) => c.name === 'orbiter-shadow').material.uniforms, s = rolling(-3000, 0), old = () => 1 - 0.45 * u.uSun.value;
  const lit = (env) => { o.update(s, 1 / 60, 0, env); return u.uLit.value; }, near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a}, not ${b}`);
  for (const [id, most] of [['sts-26', 0.2], ['sts-90', 0.2], ['sts-1', 0.2], ['sts-3', 0.2], ['drill-hac', 0.2], ['special-boards', 0.35], ['sts-41b', 0.52]]) { const k = lit(envOf(id)); assert.ok(k > 0.05 && k < most && k < old() * 0.85, `${id}: ${k}, was ${old()}`); }
  for (const z of [-900, -3000]) { s.pos.z = z; for (const id of ['sts-8', 'special-eyes']) near(lit(envOf(id)), old(), id); }
  near(lit(envOf('sts-26', { clouds: { cover: 1, baseM: 700, topM: 1100 } })), old(), 'under a deck'); assert.ok(u.uLit.value > 0.9); o.dispose();
});

test('without a drag chute its three caps are blank and never light, and no screen speaks of one; with one all is as before', () => {
  const env = envOf('sts-1'), glow = (chute) => {
    words.length = 0; const c = createCockpit({ quality: 'low', chute }), col = c.scene.getObjectByName('cockpit-deck').material.uniforms.uLampCol.value, s = rolling(-900), legends = words.filter((x) => x === 'CHUTE').length; let most = 0;
    for (const w of [false, true]) for (const k of Object.values(CHUTE)) { s.wowMain = w; s.chute = k; for (let i = 0; i < 40; i++) { s.t += 1 / 60; c.update(s, env, 1 / 60, s.t); for (const l of [LAMP.chArm, LAMP.chDply, LAMP.chJett]) most = Math.max(most, sum(col[l])); } }
    const total = words.filter((x) => x === 'CHUTE').length; c.dispose(); return { most, legends, total };
  };
  const none = glow(false), has = glow(true); assert.equal(none.most, 0); assert.ok(has.most > 0.5); assert.equal(has.legends - none.legends, 5, 'three caps and two lines on the cue card'); assert.equal(none.total, 0); assert.ok(has.total > has.legends, 'the systems screen still shows its state');
});

test('the depth mask shares the deck and leaves out what moves', () => {
  const c = createCockpit({ quality: 'low' }), deck = c.scene.getObjectByName('cockpit-deck'), mask = c.depthScene.children[0]; assert.equal(c.depthScene.children.length, 1);
  assert.equal(mask.geometry, deck.geometry, 'no second copy'); const [m] = mask.material; assert.ok(!m.colorWrite && m.depthWrite && !m.transparent && m.side === deck.material.side);
  const [g] = mask.geometry.groups, part = mask.geometry.getAttribute('aux'), idx = mask.geometry.index; assert.equal(mask.geometry.groups.length, 1); let moving = 0; for (let i = 0; i < idx.count; i++) if (part.getX(idx.getX(i)) >> 5) { moving++; assert.ok(i >= g.start + g.count, 'hand controller and lever are outside the group'); } assert.ok(moving > 0);
  let freed = 0; m.addEventListener('dispose', () => freed++); c.dispose(); assert.equal(freed, 1);
});

test('every seat has its own furniture: no cue card in the window of a flight deck, a wider glass above an open one, and on the desk not a corner has moved', () => {
  const c = createCockpit({ quality: 'low' }), deck = c.scene.getObjectByName('cockpit-deck'), pos = deck.geometry.getAttribute('position'), home = pos.array.slice(), kept = pos.array, idx = deck.geometry.index, plates = c.scene.getObjectByName('cockpit-glass').geometry.getAttribute('position'), glass = plates.array.slice();
  const faces = () => { let n = 0; const p = pos.array; for (let i = 0; i < idx.count; i += 3) { const [a, b, d] = [0, 1, 2].map((k) => idx.getX(i + k) * 3), u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[d + k] - p[a + k]); if (Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) < 1e-12) n++; } return n; };
  const none = faces(), moved = () => { let n = 0; for (let i = 0; i < home.length; i++) if (Math.abs(home[i] - pos.array[i]) > 1e-9) n++; return n; };
  c.resize(1280, 720); assert.equal(moved(), 0); const gone = {};
  for (const [seat, w, h, small] of [['deck', 669, 392, false], ['wide', 951, 585, false], ['deck', 382, 306, true], ['wide', 594, 368, true], ['held', 669, 867, false], ['', 1280, 720, false]]) {
    c.resize(w, h, seat, small); gone[seat + (small ? ' small' : '')] = faces() - none; assert.equal(pos.array, kept, 'one buffer for the picture and the depth mask');
    if (seat && seat !== 'held') assert.ok(moved() > 0, seat); else { assert.equal(moved(), 0, `'${seat}': as it was built`); assert.deepEqual(plates.array, glass); }
  }
  assert.ok(gone.wide > 0 && gone.deck > gone.wide && gone['wide small'] > gone.wide, JSON.stringify(gone)); assert.equal(gone.held, 0); assert.equal(gone[''], 0); c.dispose();
});

test('the screens over a flight deck are painted four times a second, everywhere else as often as ever, and at once again when the phone is unfolded', () => {
  const s = createState(), env = envOf('sts-26'), c = createCockpit({ quality: 'high' }), u = c.scene.getObjectByName('cockpit-deck') && c.scene.children.map((m) => m.material?.uniforms).find((q) => q?.uS0), sent = () => [0, 1, 2, 3].reduce((n, i) => n + u[`uS${i}`].value.version, 0);
  const rate = (seconds) => { const from = sent(); for (let i = 0; i < seconds * 60; i++) { s.t += 1 / 60; c.update(s, env, 1 / 60, s.t); } return (sent() - from) / seconds; };
  c.resize(1280, 720); rate(1); const desk = rate(8); assert.ok(desk > 14 && desk < 17, `desk ${desk}`);
  c.resize(669, 392, 'deck'); rate(1); const deck = rate(8); assert.ok(deck > 3 && deck <= 5, `deck ${deck}`); const roll = u.uAtt.value.x; s.roll = 0.3; c.update(s, env, 1 / 60, s.t); assert.notEqual(u.uAtt.value.x, roll, 'the ball turns every frame');
  c.resize(951, 585, 'wide'); const from = sent(); for (let i = 0; i < 15; i++) { s.t += 1 / 60; c.update(s, env, 1 / 60, s.t); } assert.ok(sent() - from >= 3, 'a quarter of a second after unfolding'); assert.ok(Math.abs(rate(8) - desk) < 0.6); c.dispose();
});

/** A phone in the hand: 4 ms of script, a display of hz(t), and a chip that needs ms at full size. */
function inHand(g, seconds, hz, ms = 11) {
  const seen = { lowest: 0, levels: new Map(), last: 0 }; let was = g.level;
  for (let t = 0; t < seconds;) { const beat = 1 / hz(t), dt = beat * Math.ceil(ms * (0.4 + 0.6 * g.scale * g.scale) / 1000 / beat - 0.02) * (1 + 0.01 * Math.sin(t * 91)); t += dt; seen.levels.set(g.scale, (seen.levels.get(g.scale) || 0) + dt); g.frame(dt, 4); if (g.level !== was) { was = g.level; if (g.lowest) seen.lowest++; } }
  return seen;
}
test('a phone that saves its battery at 30 Hz is asked once whether fewer pixels would help, and not again until it is faster', () => {
  const g = new Governor(true); g.startRun(); inHand(g, 60, () => 60); assert.equal(g.level, 0); assert.ok(Math.abs(g.target - 1 / 60) < 2e-3);
  const r = inHand(g, 300, () => 30), low = 300 - r.levels.get(1); assert.equal(r.lowest, 1, 'one visit to the lowest level in five minutes'); assert.ok(low < 15, `${low.toFixed(1)} s softer than it could be`); assert.equal(g.scale, 1); assert.equal(g.stuck, 0);
  for (let i = 0; i < 4; i++) { g.settle(); g.startRun(); assert.equal(inHand(g, 40, () => 30).lowest, 0, 'a new flight does not ask again'); assert.equal(g.scale, 1); }
  const back = inHand(g, 60, () => 60); assert.equal(back.lowest, 0); assert.ok(Math.abs(g.target - 1 / 60) < 2e-3, `the goal is ${(1 / g.target).toFixed(0)} Hz again`);
  assert.ok(inHand(g, 30, () => 60, 26).lowest + g.level > 0, 'and a picture that is too heavy is made smaller again');
  const desk = new Governor(false); inHand(desk, 60, () => 60); assert.equal(inHand(desk, 300, () => 30).lowest, 2, 'on a desk, where a window can move to another monitor, as before');
});

test('under a low sun she throws a long shadow with a soft end; it does not change while the sun stands still, and by day it is the old one', () => {
  const o = createOrbiter({ name: 'Challenger', quality: 'low', chute: false }), u = o.group.children.find((c) => c.name === 'orbiter-shadow').material.uniforms, s = rolling(-3100, 0), low = (hour) => envOf('sts-41b', { timeOfDay: hour }); s.phase = PHASE.STOPPED;
  const dusk = envOf('sts-41b'); assert.ok(dusk.lightDir.y > 0.015 && dusk.lightDir.y < 0.05, `the sunset mission has its sun at ${dusk.lightDir.y}`); const h0 = missionById('sts-41b').timeOfDay; let last = 0;
  for (const dh of [-0.1, -0.05, 0, 0.06, 0.12]) { // the sun is rising
    const env = low(h0 + dh), y = env.lightDir.y; if (y < SHADOW.rise[0]) continue; o.update(s, 1 / 60, 0, env); const k = u.uSun.value, a = u.uAxis.value; assert.ok(k >= last, `${y}: ${k} after ${last}`); last = k;
    if (y > 0.025) assert.ok(k > 0.75, `sun at ${y}: ${k}`); assert.equal(u.uFar.value.y, 1); assert.ok(a.w > 200 && a.w < 460, `${a.w} m long`); if (y > 0.02) assert.ok(u.uTint.value.x < 0.8, `it takes away enough to be seen: ${u.uTint.value.x}`);
    for (let i = 0; i < 20; i++) { s.t += 0.1; o.update(s, 1 / 60, s.t, env); assert.equal(u.uSun.value, k); }
  }
  assert.ok(last > 0.75); s.wowMain = false; let before = 1; for (let h = 0; h < 200; h += 4) { s.pos.y = s.alt = s.radAlt = h; o.update(s, 1 / 60, 0, dusk); const k = u.uSun.value; assert.ok(!h || (k <= before + 1e-9 && before - k < 0.1), `fades with height, ${h} m`); before = k; } assert.equal(before, 0, 'kilometres away there is nothing to see');
  s.pos.y = s.alt = s.radAlt = 0; for (const id of ['sts-26', 'sts-1', 'drill-hac']) { const e = envOf(id); o.update(s, 1 / 60, 0, e); assert.equal(u.uSun.value, 1); assert.equal(u.uFar.value.y, 0); assert.ok(Math.abs(u.uAxis.value.w - (25 + 17 * Math.hypot(e.lightDir.x, e.lightDir.z) / e.lightDir.y)) < 1e-6); }
  o.dispose();
});

test('the panes of the flight deck cost nothing without a light ahead, and a little where its glare can be seen', () => {
  assert.equal(glareFrom(0), 2); assert.equal(glareFrom(0.01), 2); const sun = glareFrom(15), moon = glareFrom(1.5); assert.ok(sun > 0.7 && sun < 0.85 && moon >= sun && moon < 0.9, `${sun} ${moon}`);
  const c = createCockpit({ quality: 'low', chute: true }), panes = c.scene.getObjectByName('cockpit-glass').material[1], s = rolling(-900), face = (env) => { const l = env.lightDir; s.hdg = Math.atan2(l.x, -l.z); s.quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -s.hdg); };
  const see = (env, turn = 0) => { face(env); if (turn) s.quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn)); c.reset(); c.update(s, env, 1 / 60, 0); return panes.visible; };
  const dusk = envOf('sts-41b'), night = envOf('sts-8'); assert.ok(see(dusk)); assert.ok(!see(dusk, Math.PI)); assert.ok(see(night)); assert.ok(!see(night, Math.PI));
  assert.ok(!see({ ...night, lightColor: { r: 0, g: 0, b: 0 } }), 'moon not lit'); assert.ok(!see({ ...night, lightDir: { x: 0, y: -0.2, z: -0.98 } }), 'moon below the horizon'); c.dispose();
});

test('the flight deck is drawn from near to far, without what turns its back to the eye, and simpler on the low preset only', () => {
  const c = createCockpit({ quality: 'high' }), low = createCockpit({ quality: 'low' }), at = (o, n) => o.scene.getObjectByName(n), deck = at(c, 'cockpit-deck'), g = deck.geometry, p = g.getAttribute('position'), i = g.index, big = g.groups[0].count, a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), used = new Set();
  assert.ok(i.count / 3 < 20000 && big / 3 < 8000, `${i.count / 3} triangles, ${big / 3} in the mask`); for (let k = 0; k < i.count; k++) used.add(i.getX(k)); assert.equal(used.size, p.count, 'no corner is left over');
  let back = 0, far = 0, worst = 0; const part = g.getAttribute('aux');
  for (let k = 0; k < i.count; k += 3) { a.fromBufferAttribute(p, i.getX(k)); b.fromBufferAttribute(p, i.getX(k + 1)).sub(a); d.fromBufferAttribute(p, i.getX(k + 2)).sub(a); b.cross(d).normalize(); if (!(part.getX(i.getX(k)) >> 5) && b.dot(a) > 0.14) back++; if (k < big) { const m = a.length(); worst = Math.max(worst, far - m); far = Math.max(far, m); } }
  assert.equal(back, 0); const thirds = [0, 1, 2].map((n) => { let sum = 0; const from = Math.floor(big / 9) * 3 * n, to = Math.floor(big / 9) * 3 * (n + 1); for (let k = from; k < to; k++) sum += a.fromBufferAttribute(p, i.getX(k)).length(); return sum / (to - from); }); assert.ok(thirds[0] < thirds[1] && thirds[1] < thirds[2], thirds.join(' '));
  assert.ok(c.scene.children.find((m) => m.material.name === 'cockpit-screens').renderOrder < deck.renderOrder, 'the screens hide the panel behind them');
  for (const m of c.scene.children) for (const x of [m.material].flat()) assert.ok(!x.defines?.LITE, x.name); for (const n of ['cockpit-deck', 'cockpit-glass']) for (const x of [at(low, n).material].flat()) assert.ok(x.defines.LITE, n); c.dispose(); low.dispose();
});

test('no texture is read inside a branch that depends on the pixel, where its level of detail is undefined', () => {
  const list = [], add = (root) => root.traverse((o) => { for (const m of [o.material].flat()) if (m?.isShaderMaterial) list.push(m); }), c = createCockpit({ quality: 'high' }), fx = createEffects({ quality: 'high' }); add(c.scene); add(fx.group); assert.ok(list.length >= 9);
  const same = /^\s*(uWinN|u[A-Z]\w*)\s*[<>=]+\s*[\d.]+\s*$/; // the same answer for every pixel
  for (const m of list) {
    const src = m.fragmentShader.replace(/\/\/[^\n]*/g, '').replace(/^\s*#.*$/gm, ''), stack = [];
    for (let k = 0; k < src.length; k++) {
      if (src[k] === '{') { const head = src.slice(Math.max(0, k - 200), k), t = head.match(/\b(if|for|while)\s*\(((?:[^()]|\([^()]*\))*)\)\s*$/); stack.push(t ? !same.test(t[2]) : /\belse\s*$/.test(head)); } else if (src[k] === '}') stack.pop();
      else if (stack.includes(true) && /^texture(2D)?\s*\(/.test(src.slice(k, k + 12)) && !/\w/.test(src[k - 1])) assert.fail(`${m.name}: ${src.slice(k, k + 60)}`);
    }
  }
  c.dispose(); fx.dispose();
});

test('no noise is read in a branch that cuts through a zone of the hull, but on the pods, where nothing is painted at the edge of it', () => {
  const o = createOrbiter({ name: 'Discovery', quality: 'low' }), sh = { uniforms: {}, vertexShader: '', fragmentShader: '#include <common>' }; o.group.children[0].material.onBeforeCompile(sh, null); o.dispose();
  const src = sh.fragmentShader.replace(/\/\/[^\n]*/g, ''), flat = /^(\s*(vZone|vMisc)\s*[<>=]+\s*[\w.]+\s*(&&|\|\||$))+$/, found = []; assert.ok(src.length > 10000); // flat: the same all over a triangle
  const close = (k, a, b) => { let d = 0; do { if (src[k] === a) d++; else if (src[k] === b) d--; k++; } while (d); return k; };
  for (const m of src.matchAll(/\bif \(/g)) {
    const q = close(m.index + 3, '(', ')'), why = src.slice(m.index + 4, q - 1); if (flat.test(why)) continue; let k = q; while (/\s/.test(src[k])) k++;
    for (const c of src.slice(k, src[k] === '{' ? close(k, '{', '}') : src.indexOf(';', k)).matchAll(/\b(texture2D|texture|cloud|grit|blackTile|whiteCloth)\s*\(/g)) found.push(`${c[1]} if ${why}`);
  }
  assert.deepEqual(found, ['blackTile if vMisc < 0.5 && y > 2.2 && s < 29.2']);
});

test('the flight deck has no slit to the outside but its panes, and all that is seen through them lies in the rectangle the world is drawn in', () => {
  const W = 640, H = 360, c = createCockpit({ quality: 'low' }), g = c.depthScene.children[0].geometry, P = g.getAttribute('position'), I = g.index.array, cam = new THREE.PerspectiveCamera(LAYOUT.fov, W / H, 0.05, 8), M = new THREE.Matrix4(), v = new THREE.Vector4(); cam.rotation.order = 'YXZ';
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], clip = (x, y, z) => { v.set(x, y, z, 1).applyMatrix4(M); return [v.x, v.y, v.w]; };
  /** marks the pixels whose centre lies in a triangle that faces the eye; edges in homogeneous coordinates, so nothing needs clipping */
  const mark = (to, a, b, d, slack = 0) => {
    if (a[2] < 0.05 && b[2] < 0.05 && d[2] < 0.05) return; const e = [cross(a, b), cross(b, d), cross(d, a)]; if (a[0] * e[1][0] + a[1] * e[1][1] + a[2] * e[1][2] <= 0) return; const s = e.map((q) => -slack * Math.hypot(q[0], q[1])), t = [a, b, d], all = t.some((q) => q[2] < 0.05), xs = t.map((q) => (q[0] / q[2] + 1) * W / 2), ys = t.map((q) => (q[1] / q[2] + 1) * H / 2);
    const x0 = all ? 0 : Math.max(0, Math.floor(Math.min(...xs)) - 1), x1 = all ? W : Math.min(W, Math.max(...xs) + 1), y0 = all ? 0 : Math.max(0, Math.floor(Math.min(...ys)) - 1), y1 = all ? H : Math.min(H, Math.max(...ys) + 1);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const X = (x + 0.5) / W * 2 - 1, Y = (y + 0.5) / H * 2 - 1; if (e[0][0] * X + e[0][1] * Y + e[0][2] >= s[0] && e[1][0] * X + e[1][1] * Y + e[1][2] >= s[1] && e[2][0] * X + e[2][1] * Y + e[2][2] >= s[2]) to[y * W + x] = 1; }
  };
  for (const [yaw, pitch, ...eye] of [[0, 0, 0, 0, 0], [0, 0, -0.03, 0.03, 0], [0.6, 0, 0, 0, 0], [-0.6, -0.1, 0, 0, 0], [-0.6, -0.1, 0.02, 0.03, 0.02], [0, -0.55, 0, 0, 0], [-1.25, -0.4, 0, 0, 0], [1.25, 0.3, 0, 0, 0], [0, 0.45, 0, 0, 0]]) {
    cam.rotation.set(LAYOUT.pitch * Math.PI / 180 + pitch, -yaw, 0); cam.position.set(...eye); cam.updateMatrixWorld(true); M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const pts = Array.from({ length: P.count }, (_, i) => clip(P.getX(i), P.getY(i), P.getZ(i))), deck = new Uint8Array(W * H), pane = new Uint8Array(W * H), at = [yaw, pitch, ...eye].join(' ');
    for (let i = 0; i < I.length; i += 3) mark(deck, pts[I[i]], pts[I[i + 1]], pts[I[i + 2]]);
    for (const w of WINDOWS) { const q = w.outer2.map((p) => { const o = w.at(p, -w.depth); return clip(o.x, o.y, o.z); }); for (const t of [[0, 1, 2], [0, 2, 3], [2, 1, 0], [3, 2, 0]]) mark(pane, q[t[0]], q[t[1]], q[t[2]], 2 / W); }
    const [l, b, r, t] = paneBounds(cam); let slits = 0, lost = 0, seen = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, X = (x + 0.5) / W * 2 - 1, Y = (y + 0.5) / H * 2 - 1; if (deck[i]) continue; seen++; if (!pane[i]) slits++; if (X < l || X > r || Y < b || Y > t) lost++; }
    assert.ok(seen > 1000, `${at}: a window in view`); assert.equal(slits, 0, `${at}: slits`); assert.equal(lost, 0, `${at}: outside the rectangle`); if (!yaw && !pitch) assert.ok(b > -0.75, `nothing of the world behind the instrument panel: ${b}`);
  }
  cam.rotation.set(0, Math.PI, 0); cam.position.set(0, 0, 0); cam.updateMatrixWorld(true); const back = paneBounds(cam); assert.ok(back[2] <= back[0] || back[3] <= back[1], 'no pane behind the seat'); c.dispose();
});

// ------------------------------------------------------------------------------------------------ on a phone
test('the seat: on a desk what it always was; in two hands the way down and the glareshield are in every picture, and the deck shows more world than the wide one', () => {
  for (const [a, fov, pitch] of [[1.32, 56.42823, -0.1168755], [1.6, 53.27470, -0.1237554], [16 / 9, 51.6, -0.1274090], [2.4, 47.03908, -0.1373594]]) { const f = frame(a); assert.ok(Math.abs(f.fov - fov) < 1e-4 && Math.abs(f.pitch - pitch) < 1e-6, `${a}: ${f.fov}, ${f.pitch}`); }
  const DEG = 180 / Math.PI, lip = Math.atan(LAYOUT.lip.y / -LAYOUT.lip.z) * DEG;
  for (const [how, shapes] of [['wide', [1.5, 1.6, 1.8, 2.14, 2.3]], ['deck', [1.2, 1.25, 1.33, 1.54, 1.71, 1.8]], ['held', [0.6, 0.66, 0.77, 1.54, 1.62, 2.14, 2.3]]]) for (const a of shapes) {
    const f = frame(a, {}, how), up = f.pitch * DEG + f.fov / 2, down = f.pitch * DEG - f.fov / 2, across = 2 * Math.atan(Math.tan(f.fov / 2 / DEG) * a) * DEG;
    assert.ok(up > 13 && up < 34, `${how} ${a}: ${up} degrees up`); assert.ok(down < lip - 1 && down > -45, `${how} ${a}: ${down} degrees down`); assert.ok(across > 43 && across < 96, `${how} ${a}: ${across} degrees across`);
  }
  assert.ok(frame(1.62, {}, 'deck').pitch > frame(1.62, {}, 'wide').pitch + 0.05, 'under the picture of the deck there is a panel already');
});

test('outside cameras on a phone held upright: all of her in the picture and never a speck; in landscape they are the old ones', () => {
  const PTS = [[0, 4, -24], [0, 9, -10], [0, 4, 13], [0, 17.2, 13.5], [-11.9, 3.4, 6], [11.9, 3.4, 6], [-4, 9.5, 12], [4, 9.5, 12], [0, 0, -14]], v = new THREE.Vector3(), q = new THREE.Quaternion();
  const m = missionById('sts-26'), ground = createGround(m.site, m.runway), S = new Session(m, { ground, record: false }), rigs = []; S.controls.autopilot = true;
  const used = { chase: () => true, lead: () => true, tower: (s) => s.radAlt < 2500, flyby: () => true, side: (s) => s.radAlt < 45 && s.gs > 40 && Math.abs(s.pos.z + 900) < 700 };
  for (const shot of Object.keys(used)) for (const a of [0.6, 0.66, 0.77, 1.11, 1.6]) { const cam = new THREE.PerspectiveCamera(50, a, 2, 2e5), rig = new CameraRig(cam); rig.setPlace({ ground, runway: SITES[m.site].runways[m.runway] }); rig.cut(shot, { side: 1, tdZ: -900 }); rigs.push({ shot, a, cam, rig, size: [], cut: 0 }); }
  for (let i = 0; i < 30 * 400 && S.view.phase !== PHASE.STOPPED; i++) {
    for (let k = 0; k < 4; k++) S.step(null); S.sim.interp(1, S.view); const s = S.view;
    for (const r of rigs) {
      if (!used[r.shot](s)) continue; if (r.shot === 'flyby' && r.rig.done) r.rig.cut('flyby', {}); r.rig.update(s, 1 / 30, r.a); if (i % 10) continue;
      let l = 9, u = -9, far = 0; q.set(s.quat.x, s.quat.y, s.quat.z, s.quat.w); for (const p of PTS) { v.set(...p).applyQuaternion(q); v.x += s.pos.x; v.y += s.pos.y; v.z += s.pos.z; v.project(r.cam); l = Math.min(l, v.x); u = Math.max(u, v.x); far = Math.max(far, Math.abs(v.x), Math.abs(v.y), v.z > 1 ? 9 : 0); }
      r.size.push((u - l) / 2); if (far > 1) r.cut++;
    }
  }
  for (const r of rigs) {
    const size = r.size.sort((x, y) => x - y)[r.size.length >> 1], at = `${r.shot} at ${r.a}: ${size?.toFixed(2)} of the width, cut off in ${r.cut} of ${r.size.length} pictures`;
    if (r.a > 1.05) { assert.equal(r.rig.upright, 0, at); continue; }
    assert.ok(r.size.length > 20 && size > 0.35 && size < 0.8, at); assert.ok(r.cut <= r.size.length * (r.shot === 'flyby' || r.shot === 'side' ? 0.12 : 0), at);  // those two let her rush past the lens
  }
});

test('the drawing of a crash: the light it gets for the words, and what it will be like at the end, before it is there', async () => {
  const { createFreezeEffect } = await import('../src/render/effects-freeze.js'), f = createFreezeEffect(), renderer = { autoClear: true, getDrawingBufferSize: (v) => v.set(64, 32), setRenderTarget() {}, copyFramebufferToTexture() {}, getContext: () => ({ isContextLost: () => false }), render(scene) { drawn.push(scene.children[0].material.uniforms.uP.value); dims.push(scene.children[0].material.uniforms.uDim.value); } }, drawn = [], dims = [];
  f.start(renderer); assert.ok(f.active && f.captured); f.render(renderer); f.light = 0.75; f.finished(() => f.render(renderer)); f.render(renderer); assert.deepEqual(drawn, [0, 1, 0]); assert.ok(Math.abs(dims[1] / dims[0] - 0.75) < 1e-9); f.finish(); f.render(renderer); assert.equal(drawn.at(-1), 1); assert.equal(f.progress, 1);
  f.start(renderer); f.render(renderer); assert.equal(f.light, 1); assert.equal(dims.at(-1), dims[0]); f.dispose(); assert.equal(f.active, false);
});
