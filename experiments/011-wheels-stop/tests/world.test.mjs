// Geography and ground: the numbers the sim, the HUD and the pictures all have to agree on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SITES, geoToWorld, worldToGeo, latLonToGeo } from '../src/world/sites.js';
import { createGround, SURFACE, MOAT, siteRelief } from '../src/world/ground.js';
import { buildStructures, convoy, parkedBoxes } from '../src/world/structures.js';
import { bakeSteps, burnUnit, unitTracks, UNITS } from '../src/world/bake.js';
import { meshWork } from '../src/world/terrain.js';
import { createMarks, rubberMarks, boardSpots } from '../src/world/runway.js';
import { lensHaze, lensGrey, heightHaze, setHaze, setAtmosphere, atmosphereUniforms } from '../src/world/atmosphere.js';
import { LUT_W, LUT_SOFT, LUT_REACH, lutAzimuth } from '../src/world/scattering.js';
import { createLights, LIGHTS, BEAM, BLUE, WHITE } from '../src/world/lights.js';
import { structureLights, plaqueSpot, solidWork } from '../src/world/props.js';
import { createLife, lifeWork, LIFE } from '../src/world/life.js';
import { cloudWork, createClouds, CLOUDS } from '../src/world/clouds.js';
import { computeEnv } from '../src/world/env.js';
import { MISSIONS, missionById } from '../src/game/missions.js';
import { makeRng } from '../src/shared/rng.js';
import { PerspectiveCamera } from 'three';

const FT = 0.3048, all = [];
for (const site of Object.values(SITES)) for (const runway of Object.values(site.runways)) all.push([site, runway]);
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);
const bakeGround = (site, runway, relief, N) => { const job = bakeSteps(site, runway, relief, null, N); let r; do r = job.next(); while (!r.done); return r.value; };

test('every site and runway of the contract exists', () => {
  assert.deepEqual(Object.keys(SITES), ['ksc', 'edw', 'wsh']);
  for (const [s, ids] of [['ksc', ['15', '33']], ['edw', ['22', '04', '17', '23']], ['wsh', ['17', '23']]]) for (const id of ids) assert.ok(SITES[s].runways[id], `${s} ${id}`);
});

test('geoToWorld puts the threshold at the origin and the far end straight down -z, exactly', () => {
  for (const [site, r] of all) {
    const name = `${site.id} ${r.id}`, o = geoToWorld(site, r, r.threshold.e, r.threshold.n);
    assert.equal(Math.abs(o.x), 0, name); assert.equal(Math.abs(o.z), 0, name);
    for (const d of [1, 1000, r.length, 26000]) {
      const p = geoToWorld(site, r, r.threshold.e + Math.sin(r.headingTrue) * d, r.threshold.n + Math.cos(r.headingTrue) * d);
      near(p.x, 0, 1e-8, `${name} x at ${d}`); near(p.z, -d, 1e-8, `${name} z at ${d}`);
      const q = geoToWorld(site, r, r.threshold.e + Math.cos(r.headingTrue) * d, r.threshold.n - Math.sin(r.headingTrue) * d); // 90 deg right of the heading
      near(q.x, d, 1e-8, `${name} right x`); near(q.z, 0, 1e-8, `${name} right z`);
    }
  }
});

test('worldToGeo undoes geoToWorld, and distances survive', () => {
  for (const [site, r] of all) for (const [e, n] of [[0, 0], [12345.6, -7890.1], [-150000, 220000]]) {
    const p = geoToWorld(site, r, e, n), g = worldToGeo(site, r, p.x, p.z);
    near(g.e, e, 1e-6, 'e'); near(g.n, n, 1e-6, 'n');
    near(Math.hypot(p.x, p.z), Math.hypot(e - r.threshold.e, n - r.threshold.n), 1e-6, 'distance');
  }
});

test('opposite ends of one strip share it', () => {
  for (const [site, r] of all) {
    const b = site.runways[r.strip.ids[1 - r.end]]; assert.ok(b, `${site.id} ${r.id} has no opposite end`);
    assert.equal(b.length, r.length); near(Math.hypot(b.threshold.e - r.threshold.e, b.threshold.n - r.threshold.n), r.length, 1e-6, 'length');
    near(Math.cos(b.headingTrue - r.headingTrue), -1, 1e-12, 'opposed');
  }
});

test('real landmarks fall where they should', () => {
  const { ksc } = SITES, vab = latLonToGeo(ksc, 28.5862, -80.6509), p = geoToWorld(ksc, ksc.runways['33'], vab.e, vab.n);
  assert.ok(p.x > 1900 && p.x < 2400 && p.z > 2300 && p.z < 3000, `VAB at ${p.x | 0},${p.z | 0} from runway 33`); // right of and short of the threshold
  near(ksc.runways['33'].length, 15000 * FT, 1, 'SLF length');
});

test('the ground is exactly flat for 8 km around every runway and has mountains beyond', () => {
  for (const [site, r] of all) {
    const g = createGround(site.id, r.id);
    for (let z = 8000; z > -r.length - 8000; z -= 700) for (const x of [-7900, -3000, 0, 45, 5000, 7900]) if (Math.hypot(x, Math.max(0, z, -r.length - z)) < 8000) assert.equal(g.heightAt(x, z), 0, `${site.id} ${r.id} ${x},${z}`);
    let top = 0; for (let x = -60000; x <= 60000; x += 1500) for (let z = -60000; z <= 60000; z += 1500) { const h = g.heightAt(x, z); assert.ok(h >= 0 && h < 4000 && Number.isFinite(h)); top = Math.max(top, h); }
    assert.ok(site.id === 'ksc' ? top === 0 : top > 900, `${site.id} tops out at ${top | 0} m`);
  }
});

test('surfaces on and around the runway', () => {
  for (const [site, r] of all) {
    const g = createGround(site.id, r.id), hw = r.width / 2, side = { ksc: 'grass', edw: null, wsh: 'sand' }[site.id];
    for (const x of [0, hw - 0.1, -hw + 0.1]) { assert.equal(g.surfaceAt(x, -1), SURFACE.RUNWAY); assert.equal(g.surfaceAt(x, -r.length + 1), SURFACE.RUNWAY); if (r.overrun > 5) assert.equal(g.surfaceAt(x, 3), SURFACE.OVERRUN); }
    assert.equal(g.surfaceAt(hw + 5, -500), SURFACE.SHOULDER);
    if (side) assert.equal(g.surfaceAt(hw + 60, -800), side, `${site.id} ${r.id}`);
  }
  const k = createGround('ksc', '33'), mid = (MOAT.inner + MOAT.outer) / 2;
  assert.equal(k.surfaceAt(mid, -2000), SURFACE.WATER); assert.equal(k.surfaceAt(-mid, -2000), SURFACE.WATER);
  assert.equal(k.surfaceAt(9500, 0), SURFACE.WATER, 'the Atlantic');
  assert.equal(createGround('edw', '17').surfaceAt(400, -3000), SURFACE.LAKEBED);
});

test('structures stop you, thin air does not', () => {
  for (const [site, r] of all) {
    const g = createGround(site.id, r.id);
    for (const s of buildStructures(site)) { if (s.solid === false) continue; const p = geoToWorld(site, r, s.e, s.n); assert.equal(typeof g.hitsStructure(p.x, s.h * 0.5, p.z, 5), 'string', s.name); assert.equal(g.hitsStructure(p.x, 400, p.z, 9), null); }
    for (let d = -900; d < r.length + 900; d += 100) for (const x of [-40, 0, 40]) assert.equal(g.hitsStructure(x, 3, -d, 12), null, `something stands on ${site.id} ${r.id} at ${d}`);
    for (let d = 200; d < 14000; d += 100) assert.equal(g.hitsStructure(0, d * 0.026, d, 12), null, 'clear approach');
  }
});

test('no trees under a glideslope: 215 m either side of both finals, out to 6 km', () => {
  for (const id of ['15', '33']) {
    const g = createGround('ksc', id), L = SITES.ksc.runways[id].length; let seen = 0;
    for (let x = -214; x <= 214; x += 10.7) for (let d = 0; d <= 6000; d += 12.5) for (const z of [d, -L - d]) { const s = g.surfaceAt(x, z); seen++; assert.notEqual(s, SURFACE.TREES, `trees at ${x | 0}, ${z | 0} on runway ${id}`); }
    assert.ok(seen > 30000);
    let grass = 0; for (let d = 330; d < 4000; d += 10) if (g.surfaceAt(0, d) === SURFACE.GRASS) grass++; assert.ok(grass > 200, 'most of the last mile can be landed on');
  }
});

test('where the sim sees trees the painter planted some, and there are woods beside the runway', () => {
  const site = SITES.ksc, r = site.runways['15'], N = 512, m = bakeGround(site, r, null, N), g = createGround('ksc', '15'), rng = makeRng(5), H = N / 2; let trees = 0, tries = 0;
  const veg = (k, x, z) => { // greenest texel within one: the outer map has texels of hundreds of metres
    const S = m.layers[k].size, i = Math.floor((x / S + 0.5) * H), j = Math.floor((z / S + 0.5) * H); let v = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) v = Math.max(v, m.ctl[(k * H * H + Math.min(H - 1, Math.max(0, j + b)) * H + Math.min(H - 1, Math.max(0, i + a))) * 4 + 1] / 255);
    return v;
  };
  while (trees < 2000 && tries++ < 60000) {
    const k = rng() < 0.75 ? 0 : 1, S = m.layers[k].size * (k ? 0.5 : 0.98), x = (rng() - 0.5) * S, z = (rng() - 0.5) * S; if (g.surfaceAt(x, z) !== SURFACE.TREES) continue;
    trees++; assert.ok(veg(Math.max(Math.abs(x), Math.abs(z)) < 5900 ? 0 : 1, x, z) > 0.3, `sim trees on bare ground at ${x | 0}, ${z | 0}`);
  }
  assert.equal(trees, 2000); assert.ok(trees / tries > 0.08 && trees / tries < 0.6, `woods cover ${(trees / tries).toFixed(2)}`);
});

test('the parked convoy is solid where it is drawn, and only there', () => {
  for (const [site, r] of all) {
    const g = createGround(site.id, r.id);
    for (const [, x, z] of convoy(r)) assert.equal(typeof g.hitsStructure(x, 1.5, z, 0.1), 'string', `${site.id} ${r.id} truck at ${x | 0}, ${z | 0}`);
    for (const b of parkedBoxes(r)) for (const [x, z] of [[b.x - b.w / 2 - 10, b.z], [b.x + b.w / 2 + 10, b.z], [b.x, b.z - b.d / 2 - 10], [b.x, b.z + b.d / 2 + 10]]) assert.equal(g.hitsStructure(x, 1.5, z, 1), null, `air beside ${b.name}`);
    assert.equal(g.hitsStructure(parkedBoxes(r)[0].x, 20, parkedBoxes(r)[0].z, 5), null, 'you can fly over it');
  }
});

test('a crossing prepared strip is prepared ground, whichever runway was planned', () => {
  for (const [a, b] of [['17', '23'], ['23', '17'], ['17', '20']]) {
    const site = SITES.wsh, g = createGround('wsh', a), s = site.runways[b].strip, seen = {};
    for (let v = -s.length / 2 + 20; v < s.length / 2; v += 60) for (const u of [-s.width / 2 + 2, 0, s.width / 2 - 2]) { const p = geoToWorld(site, site.runways[a], s.e + Math.sin(s.heading) * v + Math.cos(s.heading) * u, s.n + Math.cos(s.heading) * v - Math.sin(s.heading) * u), k = g.surfaceAt(p.x, p.z); seen[k] = 1; assert.notEqual(k, SURFACE.SAND, `${b} seen from ${a} at ${v}`); }
    assert.ok(seen[SURFACE.RUNWAY]);
  }
});

test('ground triangles under a runway are short, or their depth is rounded and the desert covers the pavement', () => {
  for (const [site, r] of all) {
    const { pos, idx } = meshWork(site, r, 'high').get(); let under = 0;
    for (let i = 0; i < idx.length; i += 3) {
      const x = [0, 1, 2].map((k) => pos[idx[i + k] * 3]), z = [0, 1, 2].map((k) => pos[idx[i + k] * 3 + 2]);
      if (Math.min(...x) > r.width / 2 || Math.max(...x) < -r.width / 2 || Math.min(...z) > r.overrun || Math.max(...z) < -r.length - r.overrun) continue;
      under++; assert.ok(Math.max(...x) - Math.min(...x) < 320 && Math.max(...z) - Math.min(...z) < 320, `${site.id} ${r.id}: a triangle of ${Math.max(...x) - Math.min(...x)} x ${Math.max(...z) - Math.min(...z)} m`);
    }
    assert.ok(under > 20 && idx.length / 3 < 60000, `${under} of ${idx.length / 3} triangles`);
  }
});

test('long lenses see through thinner haze, the cockpit and foggy missions do not', () => {
  for (const vis of [6000, 14900, 30000, 90000]) for (const fov of [45, 51.6, 75]) assert.equal(lensHaze(fov, vis), 1);
  assert.ok(Math.abs(lensHaze(10, 40000) - 0.45) < 1e-9 && lensHaze(3, 40000) === lensHaze(10, 40000));
  for (let f = 1; f < 60; f++) { assert.ok(lensHaze(f, 14900) >= 0.8); for (const vis of [9000, 18000, 60000]) assert.ok(lensHaze(f + 1, vis) >= lensHaze(f, vis) && lensHaze(f + 1, vis) - lensHaze(f, vis) < 0.05); }
  assert.equal(lensHaze(NaN, 30000), 1);
});

test('from high up the haze under you counts for less, near the ground and on hazy days for all of it', () => {
  for (const vis of [18000, 32000, 90000]) for (let y = 0; y <= 500; y += 50) assert.equal(heightHaze(y, vis), 1);
  for (let y = 0; y < 30000; y += 100) { assert.equal(heightHaze(y, 14000), 1); const a = heightHaze(y, 40000), b = heightHaze(y + 100, 40000); assert.ok(b <= a && a - b < 0.05, `pumps at ${y}`); }
  near(heightHaze(9000, 40000), 0.45, 1e-9, 'thinnest');
});

test('the sky table is level above the sun, so no crease shows there', () => {
  const look = (u) => (Math.hypot((LUT_W - 1) * u, LUT_SOFT) - LUT_SOFT) / LUT_REACH * (LUT_W - 1); // what the shader does with sin(half azimuth)
  for (let i = 0; i < LUT_W; i++) assert.ok(Math.abs(look(lutAzimuth(i)) - i) < 1e-9);
  assert.ok(look(Math.sin(0.5 * Math.PI / 180)) < 0.03 && look(1) > LUT_W - 1 - 1e-9);
});

test('tyre marks: ten at most, junk is ignored, an empty list wipes them', () => {
  const mesh = createMarks(SITES.edw.runways['22'], null), w = { setMarks: mesh.userData.set };
  assert.equal(mesh.visible, false);
  assert.equal(w.setMarks([{ x: 3, z: -760 }, { x: -6, z: -1100 }]), 2); assert.ok(mesh.visible); assert.equal(mesh.geometry.drawRange.count, 12);
  assert.equal(w.setMarks([]), 0); assert.equal(mesh.visible, false);
  assert.equal(w.setMarks([null, { x: NaN, z: 1 }, { x: 3 }, 'x', { x: 1e9, z: 0 }]), 0); for (const v of [null, undefined, 7, {}]) assert.equal(w.setMarks(v), 0);
  assert.equal(w.setMarks(Array.from({ length: 50 }, (_, i) => ({ x: i % 5, z: -700 - i * 20 }))), 10); assert.equal(mesh.geometry.drawRange.count, 60);
  for (const v of mesh.geometry.attributes.position.array) assert.ok(Number.isFinite(v));
});

test('nonsense in, something sane out', () => {
  const g = createGround('nowhere', '99'); assert.equal(g.site.id, 'ksc');
  for (const v of [NaN, Infinity, -Infinity, 1e12]) { assert.equal(typeof g.surfaceAt(v, 0), 'string'); assert.equal(g.hitsStructure(v, 1, 0, 5), null); const h = createGround('edw', '22').heightAt(v, 0); assert.ok(h === 0 || Number.isFinite(h), `height ${h} at ${v}`); }
});

test('the painted map agrees with the sim about water, and is deterministic', () => {
  const site = SITES.ksc, r = site.runways['33'], N = 256, a = bakeGround(site, r, siteRelief(site), N), b = bakeGround(site, r, siteRelief(site), N), g = createGround('ksc', '33');
  assert.deepEqual(a.color, b.color); assert.deepEqual(a.ctl, b.ctl);
  let same = 0, n = 0; const S = a.layers[0].size, H = N / 2;
  for (let j = 2; j < H; j += 3) for (let i = 2; i < H; i += 3) {
    const d = a.ctl[(j * H + i) * 4] - 127.5; if (Math.abs(d) < 24) continue; // away from the waterline
    n++; if ((d > 0) === (g.surfaceAt(((i + 0.5) / H - 0.5) * S, ((j + 0.5) / H - 0.5) * S) === SURFACE.WATER)) same++;
  }
  assert.ok(n > 300 && same / n > 0.97, `${same} of ${n} agree`);
});

test('burn units: tracks where the sim clears the trees, and every unit has one age', () => {
  const o = {}; let seen = 0;
  for (const [[e0, n0], [e1, n1]] of unitTracks(-6000, 6000, -6000, 6000)) {
    seen++; assert.ok(e0 === e1 || n0 === n1); for (const t of [0.2, 0.5, 0.8]) assert.ok(burnUnit(e0 + (e1 - e0) * t + 0.5, n0 + (n1 - n0) * t + 0.5, o).track < 2, `no track at ${e0 | 0}, ${n0 | 0}`);
  }
  assert.ok(seen > 200 && seen < 900, `${seen} tracks`);
  for (const [e, n] of [[0, 0], [5000, -9000], [-3000, 8000]]) { const { age } = burnUnit(e, n, o); assert.ok(age >= 0 && age <= 1); }
  for (const v of [NaN, Infinity, -1e9]) { assert.equal(burnUnit(v, 0, o).age, -1); assert.equal(burnUnit(0, v, o).age, -1); }
  const g = createGround('ksc', '33'), r = SITES.ksc.runways['33'];
  for (const [[e0, n0], [e1, n1]] of unitTracks(-6000, 6000, -6000, 6000)) { const p = geoToWorld(SITES.ksc, r, (e0 + e1) / 2, (n0 + n1) / 2); assert.notEqual(g.surfaceAt(p.x, p.z), SURFACE.TREES); }
  assert.ok(UNITS.clear < 12);
});

test('the rubber of the touchdown zones is worked out once: twelve marks inside the pavement', () => {
  const m = rubberMarks(); assert.equal(m.length, 24); // vec4s
  for (const v of m) for (const x of v.toArray ? v.toArray() : [].concat(v)) assert.ok(Number.isFinite(x));
});

/** The lamps of a runway: [{x, z, col, kind}] */
const lampsOf = (id, rwy, year) => {
  const site = SITES[id], runway = site.runways[rwy], l = createLights({ site, runway, quality: 'low', extra: structureLights(site, runway), year }), g = l.group.children[0].geometry.attributes, out = [];
  for (let i = 0; i < g.position.count; i++) out.push({ x: g.position.getX(i), y: g.position.getY(i), z: g.position.getZ(i), col: [g.aCol.getX(i), g.aCol.getY(i), g.aCol.getZ(i)], kind: g.aL.getX(i), power: g.aL.getY(i) });
  l.dispose(); return out;
};
test('no blue taxiway lamp stands on a runway or its shoulders, and the edge lights are all there', () => {
  for (const [id, rwy] of [['ksc', '15'], ['ksc', '33'], ['edw', '22'], ['edw', '04']]) {
    const r = SITES[id].runways[rwy], L = lampsOf(id, rwy, 0), blue = L.filter((p) => Math.abs(p.col[0] - BLUE[0]) < 1e-6 && Math.abs(p.col[2] - BLUE[2]) < 1e-6);
    assert.ok(blue.length > 20, `${id} ${rwy} has taxiways`);
    for (const p of blue) assert.ok(Math.abs(p.x) > r.width / 2 + 15 || p.z > r.overrun || p.z < -r.length - r.overrun, `blue lamp at ${p.x | 0}, ${p.z | 0} on ${id} ${rwy}`);
    const edges = L.filter((p) => near2(Math.abs(p.x), r.width / 2 + 17) && p.y < 0.5 && p.z <= 0 && p.z >= -r.length - 1 && p.kind === 0 && p.col[2] !== BLUE[2]); assert.equal(edges.length, 2 * (Math.round(r.length / (200 * FT)) + 1), `${id} ${rwy} edge lights`);
  }
});
const near2 = (a, b) => Math.abs(a - b) < 0.01;
test('centreline lamps: Kennedy from 1990 on, never before and never at Edwards', () => {
  const centre = (id, rwy, year) => lampsOf(id, rwy, year).filter((p) => Math.abs(p.x) < 0.5 && p.z < -400 && p.z > -4200 && p.kind === BEAM && Math.abs(p.col[1] - WHITE[1]) < 1e-6).length;
  assert.ok(centre('ksc', '33', 0) > 40 && centre('ksc', '15', 1998) > 40); assert.equal(centre('ksc', '15', 1984), 0); assert.equal(centre('edw', '22', 0), 0);
  const eight = missionById('sts-8'); assert.equal(computeEnv(eight, SITES[eight.site], SITES[eight.site].runways[eight.runway]).year, 1983);
});

test('an alligator turns up at one Kennedy run in five, on dice of its own', () => {
  const m = missionById('sts-90'), site = SITES.ksc, runway = site.runways[m.runway], e = computeEnv(m, site, runway), before = JSON.stringify([e.seed, e.wind, e.clouds]), life = createLife({ site, runway, env: e });
  const cam = new PerspectiveCamera(50, 16 / 9, 1, 1e5), hw = runway.width / 2, seen = []; let n = 0;
  for (let k = 1; k <= 200; k++) {
    const there = life.startRun(k); seen.push(there); if (!there) { assert.equal(life.gatorInView(cam), false); continue; }
    n++; const p = life.gator.position; assert.ok(Math.abs(p.x) > hw + 5 && Math.abs(p.x) < MOAT.inner, 'on the grass, not on the runway');
    const look = (dx, dz, turn) => { cam.position.set(p.x + dx, 3, p.z + dz); cam.lookAt(p.x, 0, p.z); cam.rotateY(turn); cam.updateMatrixWorld(true); return life.gatorInView(cam); };
    assert.equal(look(30, 60, 0), true); assert.equal(look(30, 60, Math.PI), false, 'behind you'); assert.equal(look(0, 300, 0), false, 'too far to tell'); assert.equal(look(30, 60, 1.2), false, 'out of the picture');
  }
  assert.ok(n >= 30 && n <= 50, `${n} of 200`); assert.equal(JSON.stringify([e.seed, e.wind, e.clouds]), before);
  for (let k = 1; k <= 200; k++) assert.equal(life.startRun(k), seen[k - 1], 'same run, same luck'); assert.ok(LIFE.gatorNear <= 250); life.dispose();
  const x = missionById('sts-8'), s = SITES[x.site], r = s.runways[x.runway], desert = createLife({ site: s, runway: r, env: computeEnv(x, s, r) }); for (let k = 0; k < 50; k++) assert.equal(desert.startRun(k), false); desert.dispose();
});

test('the last wheels stop has its stone, beside the shoulder and not on it', () => {
  for (const id of ['15', '33']) {
    const site = SITES.ksc, r = site.runways[id], p = plaqueSpot(site, r), d = 11361 * FT;
    near(id === '15' ? -p.z : r.length + p.z, d, 1, `along runway ${id}`); assert.ok(Math.abs(p.x) > r.width / 2 + 15 + 3 && Math.abs(p.x) < 80, `at ${p.x}`);
    assert.equal(createGround('ksc', id).surfaceAt(p.x, p.z), SURFACE.GRASS);
  }
  assert.equal(plaqueSpot(SITES.edw, SITES.edw.runways['22']), null);
});

const same = (a, b, path = '') => {
  if (ArrayBuffer.isView(a)) { assert.equal(a.length, b.length, path); for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) assert.fail(`${path}[${i}]: ${a[i]} vs ${b[i]}`); } else if (a && typeof a === 'object') for (const k of Object.keys(a)) same(a[k], b[k], `${path}.${k}`); else assert.ok(Object.is(a, b), `${path}: ${a} vs ${b}`);
};
test('a world made in slices is the world made in one go', () => {
  const m = missionById('sts-90'), site = SITES.ksc, r = site.runways[m.runway], e = { ...computeEnv(m, site, r) }, twin = { ...e }; // same day, but nobody has worked on it yet
  for (const work of [cloudWork, (x) => lifeWork(site, r, x)]) { const job = work(e); let n = 0; while (!job.step()) n++; assert.ok(n > 3, `${n} slices`); const a = job.get(); assert.equal(work(e).get(), a, 'done once'); same(a, work(twin).get()); }
  const a = solidWork(site, r).get(); assert.equal(solidWork(site, r).get(), a); assert.equal(a.position.length, a.normal.length); let top = 0; for (const i of a.index) top = Math.max(top, i); assert.equal(top, a.position.length / 3 - 1);
});

test('an overcast has no holes, broken clouds do', () => {
  const site = SITES.ksc, r = site.runways['33'], thin = (cover) => { const { map } = cloudWork(computeEnv({ visibilityM: 20000, timeOfDay: 11, dayOfYear: 100, clouds: { cover, baseM: 900, topM: 1500 } }, site, r)).get(); let lo = 255; for (let i = 0; i < map.length; i += 4) lo = Math.min(lo, map[i]); return lo / 255; };
  for (const c of [0.9, 0.95, 1]) assert.ok(thin(c) > 0.7, `cover ${c}: thinnest ${thin(c)}`); assert.ok(thin(0.65) < 0.3);
});

test('the longest lenses see her through a hazy day, white and black and not green; fog and wide lenses are as they were', () => {
  for (const vis of [16500, 17000, 24000]) assert.ok(lensHaze(0.4, vis) <= 0.5 && lensHaze(5.9, vis) <= 0.5 && lensGrey(3, vis) > 0.7, `${vis} m`);
  for (const f of [0.4, 3, 8, 11]) { assert.equal(lensGrey(f, 16000), 0, 'fog'); assert.ok(lensHaze(f, 16000) > 0.78); } // Malfunction Roulette is about its overcast
  for (const vis of [9000, 17000, 24000, 90000]) for (const f of [12, 20, 38, 51.6, NaN]) assert.equal(lensGrey(f, vis), 0);
  assert.equal(lensGrey(1, 45000), 0, 'clear air keeps its tint'); 
  const plain = (fov, vis) => { const s = (x) => x * x * (3 - 2 * x), v = s(Math.min(1, Math.max(0, (vis - 15000) / 7000))), least = 0.8 - 0.35 * v; return least + (1 - least) * s(Math.max(0, (fov - 10) / 28)); };
  for (const vis of [9000, 16000, 17000, 24000, 90000]) for (const f of [12, 20, 30, 37]) near(lensHaze(f, vis), plain(f, vis), 1e-12, 'from 12 degrees up as it was'); for (const f of [1, 5, 11]) near(lensHaze(f, 16000), plain(f, 16000), 1e-12, 'fog as it was');
  for (const vis of [16400, 17000, 20000]) for (let f = 1; f < 15; f += 0.5) assert.ok(lensHaze(f + 0.5, vis) - lensHaze(f, vis) < 0.05 && lensHaze(f + 0.5, vis) >= lensHaze(f, vis), `jumps at ${f}`);
  const three = missionById('sts-3'), e = computeEnv(three, SITES.wsh, SITES.wsh.runways['17']), m = atmosphereUniforms.atmBetaM.value, lean = () => m.y / (0.5 * (m.x + m.z)); setAtmosphere(e);
  setHaze(1); const wide = lean(), green = m.y; assert.ok(wide > 1.2); setHaze(0.45, 0.85); assert.ok(lean() < 1.05 && m.y < green * 0.45); setHaze(1); assert.equal(m.y, green, 'nothing sticks');
  const s = atmosphereUniforms.atmScale.value, edge = s.z; setHaze(1, 0, 2 / edge); near(s.z, edge / 2, 1e-12, 'the map sees twice as far'); setHaze(1); assert.equal(s.z, edge, 'and the flight does not'); setHaze(1, 0, 2 / edge); setAtmosphere(e); assert.equal(s.z, edge);
});

const daysOut = (id) => { const m = missionById(id), site = SITES[m.site]; return computeEnv(m, site, site.runways[m.runway]); };
test('a thinly covered sky has few, wide, flat clouds that hang together, never hundreds of balls', () => {
  const most = { 'drill-flare': 349, 'drill-speed': 256, 'sts-41b': 656, 'sts-1': 228, 'sts-3': 440, 'sts-135': 494, 'special-eyes': 709, 'special-short': 288, 'sts-49': 377 }; // clouds of the day when they were balls
  for (const m of MISSIONS) {
    const e = daysOut(m.id); if (e.clouds.kind !== 'cumulus') continue; const { field, count, P, lod } = cloudWork(e).get(), { baseM, topM, cover } = e.clouds;
    assert.ok(count <= 9300 && count <= CLOUDS.quality.ultra.max, `${m.id}: ${count} puffs`); if (!(m.id in most)) { assert.ok(cover >= 0.2 && field.clouds.every((c) => c.row === 0), m.id); continue; } // the full skies keep their recipe
    assert.ok(field.clouds.length < most[m.id] * 0.8, `${m.id}: ${field.clouds.length} clouds`); let flat = 0, loose = 0;
    for (const c of field.clouds) {
      assert.ok(c.r >= 450); let x0 = 1e9, x1 = -1e9, top = 0; const a = []; for (let i = c.first; i < c.first + c.count; i++) { const o = i * 6; a.push([P[o + 2], P[o + 3], P[o + 5]]); x0 = Math.min(x0, P[o + 2] - P[o + 5]); x1 = Math.max(x1, P[o + 2] + P[o + 5]); top = Math.max(top, P[o + 4] + P[o + 5] * 0.86); assert.ok(P[o + 4] > baseM + 20 && Math.hypot(P[o + 2], P[o + 3]) + P[o + 5] < 2 * c.r, 'inside what densityAt() looks at'); }
      assert.ok(top < topM + 60, `${m.id}: top at ${top | 0} of ${topM}`); if (c.r < 500) assert.ok(top - baseM < 0.65 * c.r, `${m.id}: ${(top - baseM) | 0} m tall on ${c.r | 0}`); if (top - baseM < 1.1 * c.r) flat++;
      const seen = new Set([0]), todo = [0]; while (todo.length) { const [x, z, r] = a[todo.pop()]; a.forEach((q, i) => { if (!seen.has(i) && Math.hypot(q[0] - x, q[1] - z) < 0.85 * (q[2] + r)) { seen.add(i); todo.push(i); } }); }
      loose += a.length - seen.size; assert.ok(seen.size >= a.length - 2, `${m.id}: ${a.length - seen.size} loose puffs`);
    }
    assert.ok(flat > field.clouds.length * 0.9, `${m.id}: ${flat} of ${field.clouds.length} flat`); assert.ok(loose < field.clouds.length * 0.1, `${m.id}: ${loose} scraps`);
    let row = 0; for (let i = 0; i < count; i++) if (lod[i] > 100) row++; assert.equal(row, 3 * field.clouds.length, 'three in a row from afar');
  }
});

test('clouds: the same day is the same sky, and densityAt() agrees with the puffs that are drawn', () => {
  const e = daysOut('sts-135'), twin = cloudWork({ ...e }).get(), w = cloudWork(e).get(); assert.equal(twin.count, w.count); for (let i = 0; i < w.count * 6; i++) assert.equal(twin.P[i], w.P[i]);
  const clouds = createClouds({ env: e, quality: 'low' }), { P, field } = w, L = CLOUDS.tile, wrap = (d) => d - L * Math.round(d / L); let tried = 0;
  for (const c of field.clouds) { const o = c.first * 6, x = wrap(P[o] + P[o + 2]), z = wrap(P[o + 1] + P[o + 3]); if (Math.hypot(x, z) > 9000) continue; tried++; assert.ok(clouds.densityAt(x, Math.max(P[o + 4], e.clouds.baseM + 60), z) > 0.7, `the heart of a cloud at ${x | 0}, ${z | 0}`); assert.equal(clouds.densityAt(x, e.clouds.topM + 700, z), 0); }
  assert.ok(tried > 5); let thick = 0, n = 0; for (let x = -9000; x < 9000; x += 500) for (let z = -9000; z < 9000; z += 500) { n++; if (clouds.densityAt(x, e.clouds.baseM + 120, z) > 0.5) thick++; } assert.ok(thick / n > 0.01 && thick / n < 0.25, `${thick} of ${n}`);
  clouds.dispose();
});

test('cloud shadows: Kennedy as deep as ever, the bright desert only shaded and with a soft edge', () => {
  for (const [id, lo, hi, soft] of [['sts-90', 0.72, 0.72, 0], ['drill-hac', 0.72, 0.72, 0], ['sts-49', 0.5, 0.55, 1], ['drill-speed', 0.5, 0.55, 1]]) {
    const c = createClouds({ env: daysOut(id), quality: 'low' }), a = atmosphereUniforms.atmCloudA.value.w, s = atmosphereUniforms.atmCloudSoft.value; assert.ok(a >= lo - 1e-9 && a <= hi + 1e-9 && s >= soft && (soft > 0 || s === 0), `${id}: ${a}, ${s}`); c.dispose();
  }
});

test('the pit at Boron is one bowl: from any side it only gets darker toward the middle', () => {
  const site = SITES.edw, r = site.runways['22'], N = 512, m = bakeGround(site, r, siteRelief(site), N), S = m.layers[1].size, T = S / N, g = latLonToGeo(site, 35.0437, -117.6845), p = geoToWorld(site, r, g.e, g.n);
  const at = (x, z) => m.color[(N * N + Math.floor((z - m.layers[1].cz) / T + N / 2) * N + Math.floor((x - m.layers[1].cx) / T + N / 2)) * 4], heart = at(p.x, p.z); let turns = 0;
  for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283; let was = heart; for (let d = T; d < 900; d += T) { const v = at(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d); if (v < was - 6) turns++; was = v; } }
  assert.ok(turns <= 1, `${turns} dark rings`);
});

test('the lamps of the ball-bar stand on something, and no windsock hides a distance board', () => {
  for (const [site, r] of all) {
    const { position: p } = solidWork(site, r).get(), { bar, ball } = LIGHTS, foot = (x, z) => { let lo = 1e9, hi = -1e9; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i] - x) < 1.6 && Math.abs(p[i + 2] - z) < 1) { lo = Math.min(lo, p[i + 1]); hi = Math.max(hi, p[i + 1]); } return [lo, hi]; };
    const [lo, hi] = foot(ball.x - 0.7, -ball.along); assert.equal(lo, 0); assert.ok(hi > ball.h - 0.3 && hi < ball.h + 0.5, `mast ${hi}`); for (let a = 0; a < 6; a++) { const f = foot(bar.x - a * 4.6 - 0.93, -bar.along); assert.equal(f[0], 0); assert.ok(f[1] > bar.h - 0.2 && f[1] <= bar.h); }
    if (r.style !== 'concrete') continue;
    const { cloth } = lifeWork(site, r, computeEnv({ timeOfDay: 11, dayOfYear: 100 }, site, r)).get(), boards = boardSpots(r); let socks = 0;
    for (let i = 0; i < cloth.aK.length; i += 4) if (cloth.aK[i] === 1) { socks++; for (const [x, z] of boards) assert.ok(Math.abs(cloth.aP[i / 4 * 3 + 2] - z) > 60 || Math.sign(x) !== Math.sign(cloth.aP[i / 4 * 3]), `${site.id} ${r.id}: sock at ${cloth.aP[i / 4 * 3 + 2] | 0}, board at ${z | 0}`); }
    assert.ok(socks > 0);
  }
});
