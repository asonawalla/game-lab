// Tiling detail textures: the grain that takes over from the painted maps as you come down. Built once per page and kept.
import * as THREE from 'three';
import { tileFbm, tileFbmSteps, tileWorley, normalise } from './noise.js';
import { sliced } from './sliced.js';

const N = 512;
const textures = new Map(); // site id -> sliced DataTexture, reused for the life of the page

/** The grain is read many times per pixel, so its anisotropy is most of the difference between the presets. Lines and digits are drawn exactly in runway.js and stay sharp without. */
const ANISO = { low: 1, medium: 2, high: 2, ultra: 4 };
const sharpen = (t, quality) => { const a = ANISO[quality]; if (a && t.anisotropy !== a) { t.anisotropy = a; t.needsUpdate = true; } return t; };

const byte = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);

/** Channels shared by all sites. */
const common = sliced(function* () {
  const soft = yield* tileFbmSteps(N, 4, 7, 2, 0.6); yield;
  const grain = yield* tileFbmSteps(N, 32, 4, 9, 0.8); yield;
  // crowns: round lumps of random height, 26 across a tile
  const w = tileWorley(N, 26, 7), crown = new Float32Array(N * N); yield;
  for (let i = 0; i < crown.length; i++) { const r = 0.62 + 0.38 * w.id[i], d = w.f1[i] / r; crown[i] = Math.max(0, 1 - d * d * 1.7) * (0.55 + 0.45 * w.id[i]) + (grain[i] - 0.5) * 0.35; }
  normalise(crown, 0.5, 0.25);
  return { soft, grain, crown };
});

const MAKERS = {
  /** Reeds and open pools of the salt marsh. */
  * ksc() { return tileFbm(N, 7, 5, 21, 0.62); },
  /** Mud cracks: dark seams between clay polygons, two generations. */
  * edw() {
    const a = tileWorley(N, 18, 31, 0.8); yield;
    const b = tileWorley(N, 47, 33, 0.8), o = new Float32Array(N * N); yield;
    for (let i = 0; i < o.length; i++) {
      const e = a.f2[i] - a.f1[i], f = b.f2[i] - b.f1[i], s = (x, w) => { const t = Math.min(1, x / w); return t * t * (3 - 2 * t); };
      o[i] = Math.min(s(e, 0.16), 0.55 + 0.45 * s(f, 0.22)) * (0.9 + 0.1 * a.id[i]);
    }
    return o;
  },
  /** Transverse gypsum dunes: long windward slope, short slip face, crests that wander and fork. */
  * wsh() {
    const warp = tileFbm(N, 3, 4, 41, 0.5), amp = tileFbm(N, 5, 3, 43, 0.5), o = new Float32Array(N * N); yield;
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
      const p = (i / N) * 9 + (warp[k] - 0.5) * 3.4, f = p - Math.floor(p);
      const h = f < 0.74 ? Math.sin(f / 0.74 * Math.PI / 2) : Math.cos((f - 0.74) / 0.26 * Math.PI / 2);
      o[k] = h * Math.min(1, 0.25 + 1.5 * Math.max(0, amp[k] - 0.22));
    }
    return o;
  },
};

function* makeDetail(siteId) {
  while (!common.step()) yield;
  const { soft, grain, crown } = common.get(); yield;
  const pat = yield* (MAKERS[siteId] || MAKERS.ksc)(), data = new Uint8Array(N * N * 4); yield;
  let mean = 0;
  for (let i = 0; i < N * N; i++) { data[i * 4] = byte(soft[i]); data[i * 4 + 1] = byte(crown[i]); data[i * 4 + 2] = byte(grain[i]); data[i * 4 + 3] = byte(pat[i]); mean += pat[i]; }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = ANISO.high; t.needsUpdate = true;
  t.userData = { patMean: mean / (N * N) };
  return t;
}
export function detailWork(siteId) { let w = textures.get(siteId); if (!w) textures.set(siteId, w = sliced(() => makeDetail(siteId))); return w; }
/** RGBA: r = soft fractal, g = crowns/shrubs, b = fine grain, a = site pattern. All near mean 0.5 (the pattern keeps its own mean). Give a preset to set the filtering. */
export const detailTexture = (siteId, quality) => sharpen(detailWork(siteId).get(), quality);

/** Water slopes: rg = d/dx, d/dz of a tiling sum of wind waves, b = height, a = foam lace. */
export const waveWork = sliced(function* () {
  const M = 256, h = new Float32Array(M * M), lace = tileWorley(M, 13, 77, 0.95), lace2 = tileWorley(M, 29, 78, 0.95);
  const W = []; let seed = 1; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < 34; k++) { // integer wave numbers tile; energy falls with frequency and with angle off the wind (+x)
    const f = 2 + Math.floor(r() ** 1.6 * 26), a = (r() - 0.5) * 2.3; const kx = Math.round(Math.cos(a) * f), ky = Math.round(Math.sin(a) * f);
    W.push([kx, ky, r() * 6.283, 1 / (f ** 1.25) * (0.4 + 0.6 * Math.cos(a))]);
  }
  for (let j = 0, i = 0; j < M; j++) { if (j % 32 === 0) yield; for (let x = 0; x < M; x++, i++) { let s = 0; for (const w of W) { const c = Math.sin((x * w[0] + j * w[1]) / M * 6.283185307 + w[2]); s += (c + 0.25 * c * c) * w[3]; } h[i] = s; } }
  yield;
  normalise(h, 0.5, 0.2);
  const d = new Uint8Array(M * M * 4), m = M - 1;
  for (let j = 0, i = 0; j < M; j++) for (let x = 0; x < M; x++, i++) {
    const sx = h[j * M + ((x + 1) & m)] - h[j * M + ((x - 1) & m)], sy = h[((j + 1) & m) * M + x] - h[((j - 1) & m) * M + x];
    d[i * 4] = byte(0.5 + sx * 2.6); d[i * 4 + 1] = byte(0.5 + sy * 2.6); d[i * 4 + 2] = byte(h[i]);
    d[i * 4 + 3] = byte(1 - Math.min(1, Math.min((lace.f2[i] - lace.f1[i]) * 2.4, 0.35 + (lace2.f2[i] - lace2.f1[i]) * 2)));
  }
  const wave = new THREE.DataTexture(d, M, M, THREE.RGBAFormat);
  wave.wrapS = wave.wrapT = THREE.RepeatWrapping; wave.minFilter = THREE.LinearMipmapLinearFilter; wave.magFilter = THREE.LinearFilter;
  wave.generateMipmaps = true; wave.anisotropy = ANISO.high; wave.needsUpdate = true;
  return wave;
});
export const waveTexture = (quality) => sharpen(waveWork.get(), quality);
