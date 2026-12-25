// The map in the menu: the ways of the missions (src/data/routes.js, src/game/route.js) and the place from which they are looked at (src/game/mapview.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ROUTES } from '../src/data/routes.js';
import { flyRoute, routeOf } from '../src/game/route.js';
import { LEGIBLE, contrasts } from '../src/game/legible.js';
import { MAPVIEW, DAYLIGHT, frameRoute, mapMission, moved, plateBox, project, sunOf } from '../src/game/mapview.js';
import { MISSIONS, flownFrom, missionById, createFreeFlight, prepareMission, runSeed, startsFor } from '../src/game/missions.js';
import { dailyMission } from '../src/game/daily.js';
import { sunElevationDeg } from '../src/game/conditions.js';
import { CAM } from '../src/game/cameras.js';
import { wrapPi } from '../src/shared/math.js';
import { SITES } from '../src/world/sites.js';
import { Sim } from '../src/sim/sim.js';
import { createControls } from '../src/shared/state.js';
import { MenuMap } from '../src/game/menumap.js';
import { SHAPES, roomOf } from './map.fixtures.mjs';

const run = (job, onYield = () => {}) => { let r = job.next(); while (!r.done) { onYield(); r = job.next(); } return r.value; };
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const begun = (m) => { const seed = runSeed(m); return new Sim(prepareMission(m, seed), { seed }); }, startOf = (m) => { const p = begun(m).state.pos; return [p.x, p.y, p.z]; };
const length = (m) => SITES[m.site].runways[m.runway].length;
const roomFor = (m, shape) => ({ ...roomOf(shape, m), runway: { length: length(m) }, sun: sunOf(mapMission(m)) });

test('src/data/routes.js is what the computer flies today: if this fails, run node tools/routes.mjs', () => {
  assert.deepEqual(Object.keys(ROUTES), MISSIONS.map((m) => m.id));
  let slices = 0, longest = 0, from = performance.now();
  for (const m of MISSIONS) assert.deepEqual(run(flyRoute(m), () => { slices++; const t = performance.now(); longest = Math.max(longest, t - from); from = t; }), ROUTES[m.id], m.id);
  assert.ok(slices > 20, `only ${slices} slices`); console.log(`  ${slices} slices of flight, the longest ${longest.toFixed(1)} ms`);
});

test('a way begins at the farthest start, comes in over the threshold, touches down on the runway and ends on it', () => {
  for (const m of MISSIONS) {
    const r = routeOf(m), { pts, touchdown, marks } = r, td = pts[touchdown], end = pts.at(-1), starts = startsFor(m).map((s) => s.id).reverse(), far = starts.length ? flownFrom(m, starts[0]) : m;
    assert.ok(pts.length >= 13 && pts.length <= 60, `${m.id}: ${pts.length} points`); assert.ok(pts.flat().every(Number.isInteger), m.id);
    assert.ok(apart(pts[0], startOf(far)) < 2, `${m.id}: begins ${apart(pts[0], startOf(far))} m from the start`);
    assert.ok(td[2] < 0 && td[2] > -1600 && Math.abs(td[0]) < 25 && Math.abs(td[1]) < 3, `${m.id}: touches down at ${td}`);
    assert.ok(end[2] < td[2] - 900 && end[2] > -length(m) && Math.abs(end[0]) < 40 && Math.abs(end[1]) < 3, `${m.id}: stops at ${end}`);
    assert.deepEqual(marks.map((k) => k.id), starts.length ? starts : ['only'], m.id); assert.ok(marks.every((k, i) => k.at < touchdown && (!i || k.at > marks[i - 1].at)), `${m.id}: ${JSON.stringify(marks.map((k) => k.at))}`);
    for (let i = 1; i < pts.length; i++) assert.ok(apart(pts[i], pts[i - 1]) > 1, `${m.id}: point ${i} twice`);
  }
});

test('one way for all starts: a mark stands where that way has as far to go as its start, so the minutes on its plate are true', () => {
  const beside = [];
  for (const m of MISSIONS) for (const k of routeOf(m).marks) {
    if (k.id === 'only' || k.at === 0) { assert.equal(k.at, 0); continue; } const { pts, touchdown } = routeOf(m), sim = begun(flownFrom(m, k.id)), from = startOf(flownFrom(m, k.id)); sim.step(createControls());
    const far = sim.state.guid.rangeToGo; let left = 0; for (let i = k.at; i < touchdown; i++) left += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][2] - pts[i][2]);
    assert.ok(Math.abs(left - far) < 0.08 * far + 700, `${m.id}, ${k.id}: ${Math.round(left)} m to go on the way, ${Math.round(far)} from the start`);
    const off = apart(pts[k.at], from); if (off > 1500) beside.push(`${m.id} ${k.id} ${(off / 1000).toFixed(1)} km`); assert.ok(off < 9000, `${m.id}, ${k.id}: ${Math.round(off)} m off`);
  }
  console.log(`  starts beside the way: ${beside.join(', ') || 'none'}`);
});

test('the turn is round to the eye: no corner of more than 15 degrees between two pieces of it', () => {
  for (const m of MISSIONS) {
    const { pts, touchdown } = routeOf(m), way = pts.slice(0, touchdown); let most = 0;
    for (let i = 1; i + 1 < way.length; i++) { const [a, b, c] = [way[i - 1], way[i], way[i + 1]], u = [b[0] - a[0], b[2] - a[2]], v = [c[0] - b[0], c[2] - b[2]]; most = Math.max(most, Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) * 180 / Math.PI); }
    assert.ok(most < 15, `${m.id}: ${most.toFixed(1)} degrees`);
  }
});

test('the ways of the daily mission and of free flight are flown when they are needed', () => {
  const free = createFreeFlight({}), daily = dailyMission('2027-03-14'); assert.equal(routeOf(free), null); assert.equal(routeOf(daily), null); assert.equal(routeOf(flownFrom(missionById('sts-1'), 'final')), ROUTES['sts-1']);
  for (const m of [free, daily]) { const r = run(flyRoute(m)); assert.ok(r.pts.length >= 13 && r.pts.length <= 60 && r.marks.length && r.touchdown > 0, m.id); assert.deepEqual(run(flyRoute(m)), r); }
});

/** What must not be in any picture. */
function broken(v, m, room) {
  const { free, keep, plate, fold, w, h } = room, r = ROUTES[m.id], bad = [], half = MAPVIEW.mark / 2, box = (a, b, g = 0) => a.x0 < b.x1 + g && a.x1 > b.x0 - g && a.y0 < b.y1 + g && a.y1 > b.y0 - g, within = ([x, y], e = 0.2) => x >= free.x0 - e && x <= free.x1 + e && y >= free.y0 - e && y <= free.y1 + e;
  const under = (line, b) => { let n = 0; line.forEach((q, i) => { if (!i) return; const p = line[i - 1], long = Math.hypot(q[0] - p[0], q[1] - p[1]); for (let t = 0.05; t < 1; t += 0.1) { const x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t; if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) n += long / 10; } }); return n; };      // px
  const hits = (line, b) => line.some((q, i) => { if (!i) return false; const p = line[i - 1]; for (let t = 0; t <= 1; t += 0.02) { const x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t; if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) return true; } return false; });
  const lines = [v.line, v.runway]; if (!lines.every((l) => l.every((p) => within(p)))) bad.push('the way leaves the free part');
  for (const k of keep) if (lines.some((l) => hits(l, k))) bad.push('the way runs through a name or a button');
  if (!(v.horizon > 0 && v.horizon < 0.45 * h)) bad.push(`horizon at ${(v.horizon / h).toFixed(2)}`);
  const plates = v.marks.map((k) => plateBox(k, plate)), spots = v.marks.map((k) => ({ x0: k.x - half, x1: k.x + half, y0: k.y - half, y1: k.y + half })); if (plates.length < 2) return bad;   // the only start has no plate
  plates.forEach((p, i) => {
    if (!(p.x0 >= free.x0 - 0.2 && p.x1 <= free.x1 + 0.2 && p.y0 >= free.y0 - 0.2 && p.y1 <= free.y1 + 0.2 && p.x0 >= 0 && p.x1 <= w)) bad.push(`plate ${i} leaves the free part`);
    if (keep.some((k) => box(p, k))) bad.push(`plate ${i} lies on a name or a button`);
    if (under(v.runway, p) > 0) bad.push(`plate ${i} lies on the runway`); const on = under(v.line, p); if (on > (w < 360 ? 60 : 30)) bad.push(`plate ${i} covers ${Math.round(on)} px of the way`);      // no phone is that narrow
    if (fold && (box(p, fold) || box(spots[i], fold))) bad.push(`plate ${i} lies on the crease`);
    for (let j = 0; j < plates.length; j++) if (j !== i) { if (box(p, plates[j])) bad.push(`plates ${i} and ${j} overlap`); if (box(p, spots[j])) bad.push(`plate ${i} covers mark ${j}`); }
  });
  assert.equal(v.line.length, r.pts.length); return bad;
}
test('every mission in every window: the way, the runway, marks and plates are in the free part and in nobody\'s way', () => {
  const rows = [], failed = [], ms = [];
  for (const shape of Object.keys(SHAPES)) {
    let cost = 0, worst = ['', 0], strip = 1e9, wide = 1e9;
    for (const m of MISSIONS) {
      const room = roomFor(m, shape), t = performance.now(), v = frameRoute(ROUTES[m.id], room); ms.push(performance.now() - t); if (!v) { failed.push(`${m.id}, ${shape}: no picture`); continue; }
      for (const b of broken(v, m, room)) failed.push(`${m.id}, ${shape}: ${b}`);
      const xs = v.line.map((p) => p[0]); cost += v.cost; if (v.cost > worst[1]) worst = [m.id, v.cost]; strip = Math.min(strip, Math.hypot(v.runway[0][0] - v.runway[1][0], v.runway[0][1] - v.runway[1][1])); wide = Math.min(wide, (Math.max(...xs) - Math.min(...xs)) / (room.free.x1 - room.free.x0));
    }
    rows.push(`  ${shape.padEnd(24)} cost ${(cost / MISSIONS.length).toFixed(2)}, worst ${worst[1].toFixed(2)} (${worst[0]}); shortest runway ${Math.round(strip)} px; narrowest way ${Math.round(wide * 100)}% of the width`);
    assert.ok(strip > 19, `${shape}: a runway of ${strip.toFixed(0)} px`);
  }
  ms.sort((a, b) => a - b); console.log(rows.join('\n')); console.log(`  search: median ${ms[ms.length >> 1].toFixed(1)} ms, 9 of 10 under ${ms[Math.floor(ms.length * 0.9)].toFixed(1)} ms`); assert.deepEqual(failed, []);
});
test('a plate is moved off the crease even where another picture is a little finer', () => {
  const m = missionById('sts-49'), name = { x0: 76.8, y0: 10.1, x1: 340.6, y1: 117.6 }, keep = [name, { x0: 824, y0: 16, x1: 872, y1: 64 }, { x0: 672, y0: 480, x1: 872, y1: 548 }];      // as the interface said it on a phone with its camera at the side
  const room = { ...roomFor(m, 'open'), free: { x0: 79, y0: 16, x1: 872, y1: 548 }, keep, name }; assert.deepEqual(broken(frameRoute(ROUTES[m.id], room), m, room), []);
});
test('the same window gives the same picture; no window, no picture', () => {
  const m = missionById('sts-1'), room = roomFor(m, 'open'); assert.deepEqual(frameRoute(ROUTES['sts-1'], room), frameRoute(ROUTES['sts-1'], room));
  for (const bad of [{ w: 0 }, { h: 0 }, { free: { x0: 0, y0: 0, x1: 40, y1: 500 } }]) assert.equal(frameRoute(ROUTES['sts-1'], { ...room, ...bad }), null); assert.equal(frameRoute(null, room), null);
});
test('the pixels are those of the camera that comes with them, also half way of a glide', () => {
  for (const id of ['sts-1', 'sts-49']) {
    const m = missionById(id), room = roomFor(m, 'hand'), r = ROUTES[id], v = frameRoute(r, room), near = (a, b) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.2, `${id}: ${a} and ${b}`);
    r.pts.forEach((p, i) => near(v.line[i], project(v.cam, room.w, room.h, p))); near(v.runway[1], project(v.cam, room.w, room.h, [0, 0, -length(m)]));
    const same = moved(v, r, room, v.cam); same.line.forEach((p, i) => near(p, v.line[i])); same.marks.forEach((k, i) => near([k.x, k.y], [v.marks[i].x, v.marks[i].y]));
    const c = { ...v.cam, fov: v.cam.fov + 5 }, wider = moved(v, r, room, c); near(wider.line[3], project(c, room.w, room.h, r.pts[3])); assert.equal(wider.marks[0].dx, v.marks[0].dx);
  }
});
test('a panel that comes or goes is a glide, seldom a cut to another side of the runway', () => {
  const az = (v) => Math.atan2(v.cam.look[0] - v.cam.pos[0], v.cam.pos[2] - v.cam.look[2]), cuts = []; let glides = 0;
  for (const m of MISSIONS) for (const [from, to] of [['open', 'open left'], ['open', 'open right'], ['open left', 'open'], ['desk', 'desk left'], ['desk', 'desk right'], ['desk left', 'desk']]) {
    const a = frameRoute(ROUTES[m.id], roomFor(m, from)), room = { ...roomFor(m, to), near: a.cam }, b = frameRoute(ROUTES[m.id], room), turn = Math.abs(wrapPi(az(a) - az(b)));
    if (turn > CAM.map.turn) cuts.push(`${m.id} from ${from} to ${to}`); else glides++; assert.deepEqual(broken(b, m, room), [], `${m.id}, ${from} to ${to}`);
  }
  console.log(`  cuts: ${cuts.join(', ') || 'none'}`); assert.ok(cuts.length < glides / 20, `${cuts.length} cuts, ${glides} glides`);
});
test('somebody drags the edge of the window: the picture grows with it, and does not jump', () => {
  const az = (v) => Math.atan2(v.cam.look[0] - v.cam.pos[0], v.cam.pos[2] - v.cam.look[2]), turns = []; let steps = 0, jumps = 0;
  for (const [shape, to] of [['desk', [1480, 800]], ['desk', [1280, 940]], ['open', [1001, 585]], ['hand', [382, 680]]]) for (const m of MISSIONS) {
    const whole = SHAPES[shape]; let { w, h } = whole, room = roomOf(shape, m); const ui = { room: () => room, setMap() {} }, map = new MenuMap({ ui: () => ui, stage: () => ({ matches: () => true }), size: () => ({ w, h }), calm: () => false, build() {}, dim() {} }); map.look(m);
    while (w < to[0] || h < to[1]) {
      const was = map.view; w = Math.min(to[0], w + 20); h = Math.min(to[1], h + 20); SHAPES[shape] = { ...whole, w, h }; room = roomOf(shape, m); map.step(1 / 60); steps++;
      const turn = Math.abs(wrapPi(az(was) - az(map.view))) * 180 / Math.PI; if (turn > 30) turns.push(`${m.id}, ${shape} ${w}x${h}: ${Math.round(turn)} degrees`); if (map.view.line.some((p, i) => Math.hypot(p[0] - was.line[i][0], p[1] - was.line[i][1]) > 0.25 * Math.min(w, h))) jumps++; assert.ok(!map.eye.gliding, 'the way stays under the hand');
    }
    SHAPES[shape] = whole;
  }
  console.log(`  dragged: ${jumps} jumps in ${steps} steps`); assert.ok(steps > 300); assert.deepEqual(turns, []); assert.ok(jumps < steps / 100, `${jumps} jumps`);
});
test('a place that is up stays covered until there is a way to show on it, and the letters keep their colour under a panel', () => {
  const m = createFreeFlight({ site: 'edw', runway: '22', start: 'final' }), told = []; let room = roomOf('desk', missionById('drill-flare')), read = { low: 0.6, high: 0.7 };
  const map = new MenuMap({ ui: () => ({ room: () => room, setMap: (x) => told.push(x) }), stage: () => ({ matches: () => true, survey() {}, draw: () => true, brightness: () => read }), size: () => SHAPES.desk, calm: () => true, build() {}, dim() {} }), last = () => told.at(-1);
  map.look(m); map.up(); assert.deepEqual([last().view, last().ready, last().tone], [null, false, 'dark'], 'what the canvas holds is another picture'); map.step(1 / 60, true); map.draw(); assert.ok(last().view); assert.deepEqual([last().ready, last().tone], [true, 'light']);
  room = { ...room, name: null, keep: [], free: { ...room.free, x1: 700 } }; map.step(1 / 60); map.draw(); assert.equal(last().tone, 'light', 'white for a moment when the panel closes');
});
test('a way that has been flown beforehand is there with the first look', () => {
  const m = createFreeFlight({ site: 'edw', runway: '22', start: 'turn' }), map = new MenuMap({ ui: () => ({ room: () => roomOf('desk', m), setMap() {} }), stage: () => ({ matches: () => false }), size: () => SHAPES.desk, calm: () => true, build() {}, dim() {} });
  map.know(missionById('sts-1')); assert.equal(map.ways.map.size, 0, 'the missions have theirs already'); map.know(m); map.look(m); assert.equal(map.job, null); assert.ok(map.view);
});
test('a free flight straight in looks straight: no hairpin that nobody flies', () => {
  const sharp = [];
  for (const [site, runway] of [['edw', '04'], ['ksc', '15'], ['wsh', '17']]) {
    const m = createFreeFlight({ site, runway, start: 'final' }), route = run(flyRoute(m));
    for (const shape of ['desk', 'desk left', 'wide', 'open', 'open left', 'hand']) {
      const { line } = frameRoute(route, roomFor(m, shape)), reach = 0.04 * SHAPES[shape].h; let most = 0;
      for (let i = 1; i < route.touchdown; i++) { let turn = 0, way = 0; for (let j = i; j < route.touchdown && way < reach; j++) { const [a, b, c] = [line[j - 1], line[j], line[j + 1]], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]]; turn += Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]); way += Math.hypot(...v); most = Math.max(most, Math.abs(turn)); } }
      if (most > 1.4) sharp.push(`${site} ${runway}, ${shape}: ${Math.round(most * 180 / Math.PI)} degrees`);
    }
  }
  assert.deepEqual(sharp, []);
});
test('it is day on the map; a mission that can be seen as it is stays the very same object', () => {
  const same = [], changed = [];
  for (const m of MISSIONS) {
    const d = mapMission(m); (d === m ? same : changed).push(m.id); assert.ok(sunElevationDeg(d) >= DAYLIGHT.low, `${m.id}: sun at ${sunElevationDeg(d).toFixed(1)} degrees`);
    assert.ok((d.clouds?.cover || 0) <= DAYLIGHT.most && d.visibilityM >= DAYLIGHT.hazy, m.id); assert.equal(d.id, m.id); assert.equal(d.site, m.site); assert.equal(d.runway, m.runway); assert.equal(mapMission(d), d, 'once is enough');
  }
  assert.ok(changed.includes('sts-8') && changed.includes('sts-135'), 'the two that land at night'); assert.ok(same.length > changed.length); console.log(`  changed: ${changed.join(', ')}`);
  const m = missionById('sts-1'), grey = mapMission({ ...m, clouds: { cover: 0.95, base: 900 } }), haze = mapMission({ ...m, visibilityM: 6000 }); assert.equal(grey.clouds.cover, DAYLIGHT.cover); assert.equal(grey.clouds.base, 900); assert.equal(haze.visibilityM, DAYLIGHT.clear); assert.equal(m.visibilityM >= DAYLIGHT.hazy, true);
});
test('contrast of the name: white on black is 21, and the limits of the search are those of 4.5:1', () => {
  assert.ok(Math.abs(contrasts({ low: 0, high: 0 }).white - 21) < 1e-9); const { dark, bright } = MAPVIEW.reads; assert.ok(Math.abs(contrasts({ low: 0, high: dark }).white - LEGIBLE.small) < 0.03); assert.ok(Math.abs(contrasts({ low: bright, high: 1 }).ink - LEGIBLE.small) < 0.03);
});
test('free flight: its first map is made at once, while its way is still being flown; at the knobs it waits for the last change', () => {
  let up = null; const built = [], ui = { room: () => roomOf('open', missionById('drill-flare')), setMap() {} }, place = (m) => JSON.stringify([m.site, m.runway, m.timeOfDay]);
  const map = new MenuMap({ ui: () => ui, stage: () => ({ matches: (p) => up === place(p) }), size: () => SHAPES.open, calm: () => true, build(p) { built.push(place(p)); }, dim() {} }), arrive = () => { up = built.at(-1); map.up(); }, free = (o) => createFreeFlight({ site: 'edw', runway: '22', start: 'full', ...o });
  map.look(missionById('sts-41b')); map.step(1 / 60); assert.equal(built.length, 1); arrive(); assert.equal(map.ready, true);
  map.look(free()); assert.ok(map.job, 'nobody has flown this one yet'); map.step(1 / 60); assert.equal(built.length, 2, 'the place does not wait for the way'); arrive(); map.step(1 / 60, true); assert.ok(map.ready && map.view && !map.job);
  map.look(free({ timeOfDay: 18 })); for (let i = 0; i < 20; i++) map.step(1 / 60, true); assert.equal(built.length, 2); assert.ok(map.ready && map.view, 'the old picture stays that long'); map.look(free({ timeOfDay: 19 })); for (let i = 0; i < 20; i++) map.step(1 / 60, true); assert.equal(built.length, 2, 'somebody is still at it'); for (let i = 0; i < 20; i++) map.step(1 / 60, true); assert.equal(built.length, 3);
});
