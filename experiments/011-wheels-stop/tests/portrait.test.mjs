// The picture behind the page of a landing or a crash: where the camera stands (src/game/restview.js), whether the words can be read on it (src/game/legible.js), and when it is drawn (src/game/portrait.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CAM, SteadyCamera } from '../src/game/cameras.js';
import { LEGIBLE, contrast, contrasts, findLight, luminance, luminances, pieces, share } from '../src/game/legible.js';
import { PORTRAIT, Portrait, fillOn } from '../src/game/portrait.js';
import { HULL, REST, again, restViews } from '../src/game/restview.js';
import { createState, PHASE } from '../src/shared/state.js';
import { DEG, RAD } from '../src/shared/units.js';
import { createGround } from '../src/world/ground.js';

// ------------------------------------------------------------------------------------------------ can it be read?
test('contrast as everybody counts it, from the bytes of a picture', () => {
  assert.equal(luminance([255, 255, 255]), 1); assert.equal(luminance([0, 0, 0]), 0); assert.ok(Math.abs(luminance([0x16, 0x18, 0x1a]) - LEGIBLE.ink) < 2e-4); assert.equal(contrast(1, 0), 21); assert.equal(contrast(0, 1), 21);
  const all = luminances(new Uint8Array([255, 255, 255, 255, 0, 0, 0, 255]), new Uint8Array([128, 128, 128, 255])); assert.equal(all.length, 3); assert.ok(all[0] === 0 && all[2] === 1 && Math.abs(all[1] - 0.2159) < 1e-3); assert.equal(share(all, 0), 0); assert.equal(share(all, 1), 1); assert.equal(share([], 0.5), 0);
  const c = contrasts({ low: 0.4, high: 0.1833 }); assert.ok(Math.abs(c.white - 4.5) < 0.01 && Math.abs(c.ink - contrast(0.4, LEGIBLE.ink)) < 1e-9);
});
test('the light in which words can be read: as it is if that will do, else the shorter way, else the best there is', () => {
  const T = { light: 1, nudge: 1.085, nudges: [4, 3] }, look = (low, high, need = 4.5) => { const tried = [], found = findLight((k) => { tried.push(k); return [{ low: low * k ** 2.2, high: high * k ** 2.2, need }]; }, T); return { ...found, tried }; };
  const dark = look(0.02, 0.1); assert.deepEqual([dark.tone, dark.light, dark.tried.length], ['dark', 1, 1]); const bright = look(0.5, 0.7); assert.deepEqual([bright.tone, bright.light, bright.tried.length], ['light', 1, 1]);
  const down = look(0.15, 0.22); assert.equal(down.tone, 'dark'); assert.ok(down.light < 1 && down.light > 0.7 && down.score >= 1, JSON.stringify(down)); assert.equal(down.tried.at(-1), down.light, 'and that is what has been drawn last');
  const up = look(0.19, 0.6); assert.equal(up.tone, 'light'); assert.ok(up.light > 1 && up.light < 1.3 && up.score >= 1, JSON.stringify(up));
  const none = look(0.01, 0.9); assert.ok(none.score < 1 && ['dark', 'light'].includes(none.tone)); assert.ok(Math.min(...none.tried) > 0.7 && Math.max(...none.tried) < 1.3); assert.equal(findLight(() => [], T), null);
  assert.equal(look(0.15, 0.28, 3).light, 1, 'large letters need less');
});

// ------------------------------------------------------------------------------------------------ where the camera stands
/** What the pages of a landing leave free, about: [width, height, x0, y0, x1, y1]; and Points beside it. */
const ROOMS = { desk: [1280, 800, 0, 90, 1280, 585], open: [951, 585, 0, 70, 951, 370], hand: [382, 580, 0, 64, 382, 245], book: [669, 867, 0, 72, 669, 520], low: [594, 368, 0, 66, 594, 205], beside: [951, 585, 0, 0, 465, 585] };
const far = (a, b) => Math.hypot(...a.pos.map((x, i) => x - b.pos[i]));
const roomOf = (name, place) => { const [w, h, x0, y0, x1, y1] = ROOMS[name]; return { w, h, free: { x0, y0, x1, y1 }, place }; };
const placeOf = (site, rw, light, night = 0) => { const ground = createGround(site, rw), l = Math.hypot(...light); return { ground, runway: ground.runway, light: { x: light[0] / l, y: light[1] / l, z: light[2] / l }, night }; };
/** She stands there: x, z m, nose to hdg degrees, one wing down by roll, nose down by pitch. */
function parked(place, { x = 0, z = -2400, hdg = 0, pitch = 0, roll = 0, crash = false } = {}) {
  const s = createState(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * RAD, -hdg * RAD, -roll * RAD, 'YXZ')); s.quat = { x: q.x, y: q.y, z: q.z, w: q.w }; Object.assign(s.pos, { x, z, y: place.ground.heightAt(x, z) }); s.hdg = hdg * RAD; s.gearPos = 1; s.phase = crash ? PHASE.CRASHED : PHASE.STOPPED; return s;
}
/** Her outline in the window, CSS px, as three.js puts it there. */
function outline(s, { cam }, { w, h, place }) {
  const c = new THREE.PerspectiveCamera(), eye = new SteadyCamera(CAM.rest), v = new THREE.Vector3(), b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 }; eye.aim(cam, false); eye.apply(c, w / h);
  for (const p of HULL) { v.set(...p).applyQuaternion(s.quat).add(s.pos); v.y = Math.max(v.y, place.ground.heightAt(v.x, v.z)); v.project(c); assert.ok(v.z < 1, 'behind the camera'); const x = (v.x + 1) * w / 2, y = (1 - v.y) * h / 2; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); }
  return b;
}
const HOW = { straight: {}, turned: { x: 8, hdg: 160 }, 'beside the runway': { x: 95, hdg: 25 }, 'far out': { x: -1900, z: 2600, hdg: -70 }, 'a wing down': { x: 60, roll: 14, crash: true }, 'on her nose': { z: 700, pitch: -40, roll: 25, crash: true }, 'on her side': { z: 900, x: -300, roll: 95, crash: true } };
const WHERE = [['ksc', '15'], ['ksc', '33'], ['edw', '22'], ['edw', '17'], ['wsh', '17']];

test('wherever and however she lies, all of her is in the part that the page leaves, large and in its middle, and the horizon is above the words', () => {
  for (const [site, rw] of WHERE) for (const [how, o] of Object.entries(HOW)) for (const name of Object.keys(ROOMS)) {
    const place = placeOf(site, rw, [0.5, 0.6, 0.4]), room = roomOf(name, place), s = parked(place, o), views = restViews(s, room), [best] = views, { free } = room, b = outline(s, best, room), at = `${site} ${rw}, ${how}, ${name}: ${JSON.stringify(b, (k, v) => (typeof v === 'number' ? Math.round(v) : v))}`;
    assert.ok(views.length > 1 && views.every((v, i) => !i || v.cost >= views[i - 1].cost), at); assert.ok(b.x0 >= free.x0 - 1 && b.x1 <= free.x1 + 1 && b.y0 >= free.y0 - 1 && b.y1 <= free.y1 + 1, at);
    assert.ok(Math.max((b.x1 - b.x0) / (free.x1 - free.x0), (b.y1 - b.y0) / (free.y1 - free.y0)) > 0.8, `no speck: ${at}`); assert.ok(Math.abs(b.x0 + b.x1 - free.x0 - free.x1) < 0.03 * (free.x1 - free.x0), `in the middle: ${at}`);
    const [x, y, z] = best.cam.pos, { ground } = place; assert.ok(y >= ground.heightAt(x, z) + REST.clear - 1e-6, at); assert.equal(ground.hitsStructure(x, y, z, 1), null, at); assert.ok(best.cam.fov < 60, `${at}: lens ${best.cam.fov}`);
    if (!o.crash && name !== 'beside') { const tilt = Math.atan2(best.cam.look[1] - y, Math.hypot(best.cam.look[0] - x, best.cam.look[2] - z)), sky = (1 + Math.tan(tilt) / Math.tan(best.cam.fov * RAD / 2)) / 2; assert.ok(sky > 0.03 && sky < free.y1 / room.h, `horizon at ${sky.toFixed(2)}: ${at}`); }
    for (const v of views) if (v.from) assert.ok(v.from.pos[1] > ground.heightAt(v.from.pos[0], v.from.pos[2]) + 1, at);
  }
});
test('from the front quarter, with the sun behind the camera; at night from her left, where the lamps are; and always the same', () => {
  const s = (place, o) => restViews(parked(place, o), roomOf('open', place))[0], about = (v) => Math.round(v.angle * DEG);
  for (const sun of [[1, 0.3, 0], [0.8, 0.5, -0.4], [0.6, 0.15, -0.6]]) for (const hdg of [0, 180]) {
    const place = placeOf('edw', '22', sun), v = s(place, { hdg }), right = hdg ? -1 : 1; assert.equal(v.side, right, `sun ${sun}, nose to ${hdg}`); assert.ok(about(v) >= 30 && about(v) <= 82);
    const other = s(placeOf('edw', '22', [-sun[0], sun[1], sun[2]]), { hdg }); assert.equal(other.side, -right); assert.ok(v.cam.pos[1] < place.ground.heightAt(0, -2400) + 15, 'no higher than her roof');
  }
  for (const moon of [[1, 0.5, 0], [-1, 0.5, 0]]) assert.equal(s(placeOf('ksc', '15', moon, 1)).side, -1, 'the convoy stands there');
  const place = placeOf('wsh', '17', [0.3, 0.8, 0.5]); assert.deepEqual(s(place, { hdg: 12 }), s(place, { hdg: 12 }));
});
test('another part of the window: the same side and the same place, and all of her there as well', () => {
  const place = placeOf('ksc', '15', [-0.6, 0.3, -0.5]), s = parked(place), [v] = restViews(s, roomOf('open', place)), room = roomOf('beside', place), next = again(s, v, room), b = outline(s, next, room);
  assert.equal(next.side, v.side); assert.equal(next.angle, v.angle); assert.ok(b.x0 >= 0 && b.x1 <= room.free.x1 && b.y0 >= 0 && b.y1 <= room.h, JSON.stringify(b)); assert.deepEqual(again(s, v, roomOf('open', place)).cam, v.cam);
});
test('nothing stands between the camera and her when she has rolled up to a building, and in the woods it is above the trees', () => {
  const place = placeOf('ksc', '15', [0.5, 0.6, 0.4]), { ground } = place, spots = []; for (let x = -1500; x <= 1500 && spots.length < 40; x += 60) for (let z = 800; z >= -5000; z -= 400) if (ground.hitsStructure(x, 6, z, 45) && !ground.hitsStructure(x, 6, z, 14)) spots.push([x, z]);
  assert.ok(spots.length > 3, `${spots.length} places near a building`);
  const trees = []; for (let x = -3000; x <= 3000; x += 130) for (let z = 4000; z >= -8000; z -= 900) if (ground.surfaceAt(x, z) === 'trees') trees.push([x, z]); assert.ok(trees.length > 20);
  for (const [x, z] of trees.slice(0, 40)) { const [v] = restViews(parked(place, { x, z, hdg: 200, crash: true }), roomOf('hand', place)), [a, b, c] = v.cam.pos; assert.ok(ground.surfaceAt(a, c) !== 'trees' || b > ground.heightAt(a, c) + REST.trees, `${x}, ${z}: in a tree`); }
  for (const [x, z] of spots) { const s = parked(place, { x, z, hdg: 40 }), [v] = restViews(s, roomOf('open', place)), [a, b, c] = v.cam.pos; for (let k = 0; k < 0.8; k += 0.02) assert.equal(ground.hitsStructure(a + (x - a) * k, b + (s.pos.y + 8 - b) * k, c + (z - c) * k, 0), null, `${x}, ${z}: something at ${k.toFixed(2)} of the way`); }
});

test('a single tree in front of her: the camera goes somewhere else; one behind her is no harm', () => {
  const place = placeOf('edw', '22', [0.5, 0.6, 0.4]), s = parked(place, { x: 280, hdg: 80 }), room = roomOf('open', place), at = (trees) => restViews(s, { ...room, place: { ...place, trees } })[0], free = at([]), [x, , z] = free.cam.pos, on = (k, h) => [x + (s.pos.x - x) * k, z + (s.pos.z - z) * k, h];
  assert.ok(far(at([on(0.6, 6)]).cam, free.cam) > 3); assert.ok(far(at([on(0.02, 9)]).cam, free.cam) > 3, 'right before the lens'); assert.ok(far(at([on(1.7, 6), on(0.3, 2.1)]).cam, free.cam) < 1e-6, 'nor a bush at her feet');
});

// ------------------------------------------------------------------------------------------------ when it is drawn
/** A stage and a page that only count. grounds(cam) = how bright it is behind the words from there. */
function bench({ grounds = () => ({ low: 0.03, high: 0.1, mid: 0.06 }), calm = false } = {}) {
  const place = placeOf('ksc', '15', [0.6, 0.4, 0.4]), eye = new SteadyCamera(CAM.rest), rig = { shot: '', eye, cut(x) { rig.shot = x; } }, plan = { w: 951, h: 585, gap: { x0: 0, y0: 70, x1: 951, y1: 370 }, beside: null, words: [{ x0: 40, y0: 480, x1: 260, y1: 560, large: true }, { x0: 500, y0: 420, x1: 760, y1: 440, large: false }], buttons: [{ x0: 20, y0: 16, x1: 150, y1: 64 }] };
  const B = {
    plan, told: [], drawn: 0, tried: [], place, page: { page: 'landing', data: {} },
    stage: { width: 951, height: 585, sunk: -1, light: 1, rig, renderer: {}, freeze: { active: false, light: 1, whole: false, start() { this.active = true; this.whole = false; this.light = 1; }, finish() { this.whole = true; } }, place: { ground: place.ground, runway: place.runway, env: { lightDir: place.light, night: 0 } }, rehearse() {}, setScale() {}, update() {}, draw() { B.drawn++; B.last = { light: B.stage.light, cam: eye.cam() }; return true; }, gauge: (boxes, k) => { B.tried.push(k); const g = grounds(eye.cam()); return boxes.map(() => ({ low: g.low * k ** 2.2, high: g.high * k ** 2.2, mid: g.mid * k ** 2.2 })); } },
    ui: { plan: () => B.plan, setGround: (g) => B.told.push({ ...g, drawn: B.drawn }) }, run(n, dt = 1 / 60) { let k = 0; for (let i = 0; i < n; i++) { P.step(dt); if (P.draw(1)) k++; } return k; },
  };
  const P = new Portrait({ ui: () => B.ui, stage: () => B.stage, size: () => ({ w: B.stage.width, h: B.stage.height }), calm: () => calm }); return Object.assign(B, { P, s: parked(place) });
}
test('she comes to her place once, in two seconds, slower and slower; then nothing is drawn any more', () => {
  const B = bench(); B.P.begin(B.s, 'landing', {}, true); assert.equal(B.run(1), 1); assert.deepEqual(B.told.map((g) => [g.tone, g.fill, g.drawn]), [['dark', 'ink', 0]], 'which letters: before the first picture'); const goal = B.P.view.cam, way = []; assert.ok(far(B.last.cam, goal) > 3);
  for (let i = 0; i < 12; i++) { B.run(10); way.push(far(B.last.cam, goal)); } for (let i = 1; i < 12; i++) assert.ok(way[i] <= way[i - 1] && (i < 2 || way[i - 1] - way[i] <= way[i - 2] - way[i - 1] + 1e-6), way.map((x) => x.toFixed(2)).join(' '));
  B.run(10); assert.ok(far(B.last.cam, goal) < 1e-6); assert.equal(B.run(600), 0, 'it stands still'); assert.equal(B.told.length, 1);
  B.P.begin(B.s, 'landing', {}); assert.equal(B.run(60), 1, 'back from the replay: at once'); assert.ok(far(B.last.cam, goal) < 1e-6); const C = bench({ calm: true }); C.P.begin(C.s, 'landing', {}, true); assert.equal(C.run(60), 1, 'a cut for those who want it quiet'); assert.ok(far(C.last.cam, goal) < 1e-6);
});
test('Points beside her: a short glide into the free half and back, and the same letters', () => {
  const B = bench(); B.P.begin(B.s, 'landing', {}); B.run(3); const home = B.last.cam; B.plan = { ...B.plan, beside: { x0: 0, y0: 0, x1: 465, y1: 585 } }; const n = B.run(120); assert.ok(n > 5 && n < 40, `${n} pictures`); assert.ok(outline(B.s, B.P.view, roomOf('beside', B.place)).x1 <= 466);
  B.plan = { ...B.plan, beside: null }; assert.ok(B.run(120) < 40); assert.ok(far(B.last.cam, home) < 1e-6); assert.equal(B.told.length, 1); assert.equal(B.tried.length, 1, 'and it is not measured again');
});
test('the window changes: the view for the new one at once; one that has only been laid out again is the same', () => {
  const B = bench(); B.P.begin(B.s, 'landing', {}); B.run(3); B.plan = { ...B.plan }; assert.equal(B.run(30), 0); Object.assign(B.stage, { width: 382, height: 580 }); B.plan = { ...B.plan, w: 382, h: 580, gap: { x0: 0, y0: 64, x1: 382, y1: 245 } }; assert.equal(B.run(30), 1);
  const b = outline(B.s, B.P.view, roomOf('hand', B.place)); assert.ok(b.x0 >= -1 && b.x1 <= 383 && b.y1 <= 246, JSON.stringify(b));
});
test('a ground on which nothing can be read: a little less light, no more than thirty percent, or else another view', () => {
  const B = bench({ grounds: () => ({ low: 0.13, high: 0.2, mid: 0.16 }) }); B.P.begin(B.s, 'landing', {}); B.run(2); assert.equal(B.told[0].tone, 'dark'); assert.ok(B.last.light < 1 && B.last.light > 0.7); assert.equal(B.last.light, B.P.base.light);
  let first = null; const C = bench({ grounds: (cam) => { first ||= cam; return far(cam, first) < 1e-6 ? { low: 0.01, high: 0.9, mid: 0.3 } : { low: 0.5, high: 0.8, mid: 0.6 }; } }); C.P.begin(C.s, 'landing', {}); C.run(2); assert.ok(far(C.last.cam, first) > 3, 'from somewhere else'); assert.deepEqual([C.told[0].tone, C.told[0].fill], ['light', 'ink']); assert.equal(C.told.length, 1);
  for (const k of [...B.tried, ...C.tried]) assert.ok(k > 0.7 && k < 1.3, `${k}`);
});
test('a painted line through one word: the words are measured piece by piece, and another view has them on clean ground', () => {
  const box = { x0: 500, y0: 420, x1: 760, y1: 440, large: false }, all = pieces(box); assert.equal(all.length, 13); assert.deepEqual([all[0].x0, all.at(-1).x1, all[3].y0, all[3].large], [500, 760, 420, false]); all.forEach((p, i) => assert.ok(!i || Math.abs(p.x0 - all[i - 1].x1) < 1e-9)); assert.equal(pieces({ x0: 0, y0: 0, x1: 17, y1: 17 }).length, 1);
  let first = null; const B = bench(), { eye } = B.stage.rig; B.stage.gauge = (boxes) => { first ||= eye.cam(); const here = far(eye.cam(), first) < 1e-6; return boxes.map((b) => (here && b.x0 <= 600 && b.x1 > 600 ? { low: 0.02, high: 0.6, mid: 0.5 } : { low: 0.5, high: 0.6, mid: 0.55 })); };
  B.P.begin(B.s, 'landing', {}); B.run(2); assert.ok(far(B.last.cam, first) > 3); assert.deepEqual([B.told[0].tone, B.P.base.light], ['light', 1]);
});
test('a view that keeps its light is taken before one that needs a much darker one', () => {
  let first = null; const B = bench({ grounds: (cam) => { first ||= cam; return far(cam, first) < 1e-6 ? { low: 0.12, high: 0.28, mid: 0.2 } : { low: 0.03, high: 0.1, mid: 0.06 }; } }); B.P.begin(B.s, 'landing', {}); B.run(2); assert.ok(far(B.last.cam, first) > 3); assert.equal(B.P.base.light, 1);
  const C = bench({ grounds: () => ({ low: 0.12, high: 0.28, mid: 0.2 }) }); C.P.begin(C.s, 'landing', {}); C.run(2); assert.ok(C.P.base.light < 0.8 && C.P.base.score >= 1, 'where there is no other one it is still good');
});
test('a crash: the drawing gets the light for its words as well, from the first moment; and is there at once when only the window has changed', () => {
  const B = bench({ grounds: () => ({ low: 0.1, high: 0.21, mid: 0.15 }) }), { freeze } = B.stage; B.P.freeze(B.s, {}); assert.ok(freeze.active && !freeze.whole); assert.deepEqual(B.told.map((g) => g.tone), ['dark']); assert.equal(freeze.light, B.P.base.light); assert.ok(freeze.light < 1); B.P.freeze(B.s, {}, true); assert.ok(freeze.whole); assert.equal(B.run(30), 0, 'the drawing is shown by the freeze itself');
  const C = bench({ grounds: () => ({ low: 0.01, high: 0.9, mid: 0.3 }) }); C.P.freeze(C.s, {}); assert.ok(C.tried.length > 5); for (const k of [...B.tried, ...C.tried]) assert.ok(k > 0.7 && k < 1.3, `${k}`);
});
test('ink is the fill of a button wherever it can be seen', () => {
  const F = PORTRAIT.fills; assert.ok(Math.abs(luminance([0x4b, 0x4e, 0x52]) - F.track) < 0.01); assert.equal(fillOn([{ mid: 0.5 }, { mid: 0.2 }], 'dark'), 'ink'); assert.equal(fillOn([{ mid: 0.005 }], 'dark'), 'track'); assert.equal(fillOn([{ mid: 0.3 }, { mid: 0.01 }], 'dark'), 'track'); assert.equal(fillOn([{ mid: 0.027 }], 'dark'), 'ink', 'it can be seen there, even if the other one stands out more'); assert.equal(fillOn([{ mid: 0.01 }], 'light'), 'ink', 'as the words are'); assert.equal(fillOn([], 'dark'), 'ink');
});
