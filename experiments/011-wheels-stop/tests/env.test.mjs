// Sky data (src/world/env.js, scattering.js): pure, so it is checked here without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeEnv, sunPosition, skyToWorld } from '../src/world/env.js';
import { LUT_W, LUT_H, LUT_D, msColumn, msMu } from '../src/world/scattering.js';
import { SITES, geoToWorld } from '../src/world/sites.js';
import { MISSIONS } from '../src/game/missions.js';

const D = 180 / Math.PI, env = (site, rwy, m) => computeEnv({ visibilityM: 30000, clouds: { cover: 0 }, ...m }, SITES[site], SITES[site].runways[rwy]);
const finite = (o, path = 'env') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} = ${o}`);
  else if (ArrayBuffer.isView(o)) { for (let i = 0; i < o.length; i++) if (!Number.isFinite(o[i]) || o[i] < 0) assert.fail(`${path}[${i}] = ${o[i]}`); }
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) finite(o[k], `${path}.${k}`);
};

test('sun stands where astronomy puts it', () => {
  assert.ok(Math.abs(sunPosition(172).dec * D - 23.44) < 0.2 && Math.abs(sunPosition(355).dec * D + 23.44) < 0.2 && Math.abs(sunPosition(80).dec * D) < 0.8);
  const noon = env('ksc', '33', { timeOfDay: 12, dayOfYear: 80 });
  assert.ok(Math.abs(noon.sunElev * D - (90 - 28.6)) < 1);
  // Solar noon in the north: the sun is due south, i.e. 180 - heading from the nose.
  const rel = ((180 - SITES.ksc.runways['33'].headingTrue * D) % 360 + 540) % 360 - 180;
  assert.ok(Math.abs(noon.sunAz * D - rel) < 2, `${noon.sunAz * D} vs ${rel}`);
  assert.ok(env('ksc', '15', { timeOfDay: 6.5, dayOfYear: 172 }).sunElev > 0 && env('ksc', '15', { timeOfDay: 0, dayOfYear: 172 }).sunElev < -0.6);
});

test('sky frame agrees with the terrain frame', () => {
  for (const s of Object.values(SITES)) for (const r of Object.values(s.runways)) {
    const o = geoToWorld(s, r, 0, 0, { x: 0, z: 0 }), e = geoToWorld(s, r, 1000, 0, { x: 0, z: 0 });
    const v = skyToWorld(-Math.PI / 2, 0, 0, r.headingTrue, {}); // rising sun at the equator: due east
    assert.ok(Math.abs((e.x - o.x) / 1000 - v.x) < 1e-3 && Math.abs((e.z - o.z) / 1000 - v.z) < 1e-3, `${s.id} ${r.id}`);
  }
});

test('every mission and every hour gives a finite, non-negative sky', () => {
  for (const m of MISSIONS) finite(computeEnv(m, SITES[m.site], SITES[m.site].runways[m.runway]));
  for (let h = 0; h < 24; h += 2) { const e = env('wsh', '17', { timeOfDay: h, dayOfYear: 90 }); finite(e); assert.equal(e.air.table.length, LUT_W * LUT_H * LUT_D * 4); }
  finite(computeEnv({}, SITES.edw, SITES.edw.runways['22'])); finite(computeEnv(null, null, null)); // half-filled missions must not break the game
  finite(computeEnv({ visibilityM: 0, timeOfDay: NaN, clouds: { cover: 7 } }, SITES.ksc, SITES.ksc.runways['15']));
});

test('light behaves: brighter by day, warm when low, moon or sun always above the ground', () => {
  const noon = env('edw', '22', { timeOfDay: 12, dayOfYear: 100 }), low = env('edw', '22', { timeOfDay: 6.2, dayOfYear: 100 }), night = env('edw', '22', { timeOfDay: 1, dayOfYear: 100 });
  assert.ok(noon.ambientSky.g > low.ambientSky.g && low.ambientSky.g > night.ambientSky.g);
  assert.ok(low.sunColor.r / low.sunColor.b > 1.6 * (noon.sunColor.r / noon.sunColor.b));
  assert.equal(noon.night, 0); assert.equal(night.night, 1); assert.ok(night.stars > 0.99 && noon.stars === 0);
  assert.equal(night.sunColor.r, 0); assert.ok(night.lightColor.b > 0 && night.lightDir.y > 0.1);
});

test('same mission is answered from cache', () => {
  const m = { timeOfDay: 9.1, dayOfYear: 40 }, a = env('ksc', '33', m), t = performance.now(), b = env('ksc', '33', m);
  assert.equal(a, b); assert.ok(performance.now() - t < 5);
});

test('the table of scattered light is finest round the terminator, and its axis can be read both ways', () => {
  for (let i = 0; ; i++) { const mu = msMu(i); if (!(mu < 1)) break; assert.ok(Math.abs(msColumn(mu) - i) < 1e-6, `column ${i}`); assert.ok(msMu(i + 1) > mu); assert.ok(i < 200); }
  const w = (mu) => 1 / (msColumn(mu + 0.005) - msColumn(mu - 0.005)); assert.ok(w(0) < w(0.8) && w(0) < w(-0.8));
});

test('the sky before sunrise has no upright edge: its brightness bends gently from column to column', () => {
  const m = MISSIONS.find((q) => q.id === 'sts-135'), e = computeEnv(m, SITES[m.site], SITES[m.site].runways[m.runway]), t = e.air.table; assert.ok(e.sunElev < -0.1);
  const at = (i, j, k) => Math.log(t[((k * LUT_H + j) * LUT_W + i) * 4 + 1] + 1e-4); let worst = 0;
  for (let k = 0; k < LUT_D; k++) for (let j = 0; j < LUT_H; j++) for (let i = 1; i + 2 < LUT_W; i++) worst = Math.max(worst, Math.abs(at(i - 1, j, k) - 3 * at(i, j, k) + 3 * at(i + 1, j, k) - at(i + 2, j, k)));
  assert.ok(worst < 0.6, `third difference ${worst.toFixed(2)}`); // it was 0.97 with the coarse table of scattered light
});
