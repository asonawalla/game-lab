// Static landscape for one map: hex board, surrounding land, water, props and the two base yards,
// merged into a handful of meshes that share one patched material.
import * as THREE from '../../vendor/three.module.min.js';
import { CELLS, X, Z, HEX_R, cellFromWorld } from '../sim/hex.js';
import { Geo, seeded, hashStr, rgb, mix, shade, noise, clamp, smooth, lerp } from './arena-geo.js';
import { LANDMARKS, outpost } from './arena-landmarks.js';
import { THEMES, wheel, lampPost, sandbags } from './arena-themes.js';

// Structure plots sit in the notches along the short edges, just outside the playable cells.
export const SLOTS = { barracks: [11.05, -1.75], factory: [11.05, 1.75], airfield: [11.05, -5.2] };
export const slotPos = (kind, side) => [SLOTS[kind][0] * (side ? 1 : -1), SLOTS[kind][1]];
const SIDE_COL = [rgb('#2f8bff'), rgb('#e8371c')];

const hexSd = (dx, dz) => { const x = Math.abs(dx), z = Math.abs(dz); return Math.max(x, x * 0.5 + z * 0.866) - 1; };
export function boardDist(x, z) {
  const ax = Math.abs(x) - 11, az = Math.abs(z) - 8.1;
  if (ax > 3 || az > 3) return Math.hypot(Math.max(0, ax), Math.max(0, az));
  let b = Infinity;
  for (let i = 0; i < CELLS; i++) { const d = hexSd(x - X[i], z - Z[i]); if (d < b) b = d; }
  return b;
}
const MARK = [12.55, -8.1], POST = [-12.7, -7.9];
const yardDist = (x, z) => Math.max(Math.abs(Math.abs(x) - 11.6) - 1.9, Math.abs(z) - 6.7);
const roadDist = (x, z) => (Math.abs(x) > 12.8 ? Math.abs(z - Math.sin((Math.abs(x) - 12.8) * 0.22) * 1.6) - 0.62 : 9);
// Tallest thing that may stand here without covering the board in either orientation.
const headroom = (x, z) => {
  let cap = 5;
  if (z > 7) cap = Math.min(cap, 0.25 + (z - 8) * 0.62);
  if (x < -10) cap = Math.min(cap, 0.25 + (-11 - x) * 0.62);
  return cap;
};
// Out here the haze has swallowed everything; the background is the same colour.
const lost = (x, z) => Math.hypot(Math.max(0, Math.abs(x) - 11.5), Math.max(0, Math.abs(z) - 8.5)) > 17;
const axis = (near, step, far) => { const a = []; for (let v = 0, s = step; v < far; v += s) { a.push(v); if (v > near) s *= 1.4; } a.push(far); return [...a.slice(1).reverse().map((v) => -v), ...a]; };

const COMMON_V = `#include <common>
attribute vec2 aux; varying vec2 vAux; varying vec3 vW; uniform float uT;`;
const BEGIN_V = `#include <begin_vertex>
vAux = aux;
#ifndef WATER
transformed.x += sin(uT * 1.7 + position.x * 0.8 + position.z * 0.6) * aux.y;
transformed.z += cos(uT * 1.3 + position.x * 0.5 - position.z * 0.9) * aux.y * 0.6;
#endif
vW = (modelMatrix * vec4(transformed, 1.0)).xyz;`;
const COMMON_F = `#include <common>
varying vec2 vAux; varying vec3 vW; uniform float uT; uniform vec3 uHorizon; uniform vec4 uHaze; uniform vec3 uDeep, uShallow, uFoam; uniform vec4 uDab;
#ifdef LAMPS
uniform vec2 uLamps[LAMPS]; uniform vec3 uLampCol;
#endif
float h21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`;
const COLOR_F = `#include <color_fragment>
#ifdef WATER
{
  float n = vn(vW.xz * 1.1 + uT * 0.13), m = vn(vW.zx * 2.3 - uT * 0.17);
  if (vAux.x < -0.015) discard;
  float sh = vAux.x + (n - 0.5) * 0.2 * smoothstep(0.02, 0.3, vAux.x), aa = fwidth(sh) + 0.004;
  vec3 w = mix(uShallow, mix(uShallow, uDeep, 0.55), smoothstep(0.24 - aa, 0.24 + aa, sh));
  w = mix(w, uDeep, smoothstep(0.62 - aa, 0.62 + aa, sh));
  float lap = 0.05 + 0.03 * sin(uT * 1.4 + n * 9.0);
  float foam = 1.0 - smoothstep(lap - aa, lap + aa, sh);
  float r = 0.4 + 0.05 * sin(uT * 0.9 + m * 6.0);
  foam = max(foam, 0.4 * (1.0 - smoothstep(0.012, 0.012 + aa * 1.5, abs(sh - r))) * step(0.45, m));
  float g = vn(vec2(vW.x * 1.3 + uT * 0.22, vW.z * 5.5)) * vn(vec2(vW.x * 2.1 - uT * 0.3, vW.z * 4.0 + 3.0));
  foam = max(foam, 0.55 * smoothstep(0.62, 0.66, g) * smoothstep(0.5, 0.8, sh));
  diffuseColor.rgb = mix(w, uFoam, foam);
}
#endif
#ifndef WATER
if (vAux.x < -0.5) { // painted dabs keep the flat ground from looking like plastic
  vec2 q = vW.xz * uDab.xy; float a = vn(q) * 0.62 + vn(q * 2.7 + 5.0) * 0.38, b = vn(q * 1.3 + 31.0) * 0.6 + vn(q * 3.1 + 11.0) * 0.4;
  diffuseColor.rgb *= 1.0 + uDab.z * (smoothstep(0.585, 0.615, a) - smoothstep(0.60, 0.63, b) * 0.9);
}
#endif
{ float cl = sin(vW.x * 0.21 + uT * 0.06 + sin(vW.z * 0.17 + 1.3)) * sin(vW.z * 0.23 - uT * 0.035 + sin(vW.x * 0.13));
  diffuseColor.rgb *= 1.0 - uHaze.z * smoothstep(0.15, 0.45, cl); }`;
const OPAQUE_F = `
#ifdef LAMPS
{ float lamp = 0.0; for (int i = 0; i < LAMPS; i++) { float d = max(0.0, 1.0 - distance(vW.xz, uLamps[i]) / 3.6); lamp += d * d; }
  outgoingLight = mix(outgoingLight, uLampCol * (0.05 + dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2))), min(0.8, lamp * 1.15)); }
#endif
#ifndef WATER
outgoingLight = mix(outgoingLight, vColor * 1.25, max(vAux.x, 0.0));
#endif
{ vec2 o = max(abs(vW.xz) - vec2(11.5, 8.5), 0.0); outgoingLight = mix(outgoingLight, uHorizon, smoothstep(uHaze.x, uHaze.y, length(o)) * uHaze.w); }
#include <opaque_fragment>`;

export class Arena {
  constructor(map, { detail = 1 } = {}) {
    this.map = map; this.theme = THEMES[map.theme]; this.detail = detail;
    this.group = new THREE.Group(); this.group.name = 'arena';
    this.rng = seeded(hashStr(map.id));
    const th = this.theme, lamps = th.lampSpots;
    this.uniforms = {
      uT: { value: 0 }, uHorizon: { value: new THREE.Color(th.horizon) }, uHaze: { value: new THREE.Vector4(3, 17, th.clouds, 1) }, uDab: { value: new THREE.Vector4(...th.dab, 0) },
      uDeep: { value: new THREE.Color(th.water?.deep || 0) }, uShallow: { value: new THREE.Color(th.water?.shallow || 0) }, uFoam: { value: new THREE.Color(th.water?.foam || 0) },
    };
    if (lamps) { this.uniforms.uLamps = { value: lamps.map(([x, z]) => new THREE.Vector2(x * 0.97, z * 0.93)) }; this.uniforms.uLampCol = { value: new THREE.Color('#ffb95e').multiplyScalar(2.1) }; }
    this.land = this._material(false); this.waterMat = this._material(true);
    this._wet = new Uint8Array(CELLS); map.terrain.forEach((t, i) => { this._wet[i] = t === '~' ? 1 : 0; });
    this._build();
  }

  _material(water) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: !water });
    const lamps = this.theme.lampSpots?.length || 0;
    m.defines = { ...(water ? { WATER: 1 } : {}), ...(lamps ? { LAMPS: lamps } : {}) };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', COMMON_V).replace('#include <begin_vertex>', BEGIN_V);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', COMMON_F).replace('#include <color_fragment>', COLOR_F).replace('#include <opaque_fragment>', OPAQUE_F);
    };
    m.customProgramCacheKey = () => `arena${water ? 'W' : 'L'}${lamps}`;
    return m;
  }

  _add(geo, mat, { cast = false, receive = true, name }) {
    if (!geo.tris) return null;
    // The shadow map draws back faces only, so the triangles lit by the sun can stay out of it.
    const dark = cast ? geo.split(this.theme.sunDir) : 0, m = new THREE.Mesh(geo.build(), mat);
    if (cast) { m.onBeforeShadow = () => m.geometry.setDrawRange(0, dark); m.onAfterShadow = () => m.geometry.setDrawRange(0, Infinity); }
    m.castShadow = cast; m.receiveShadow = receive; m.name = name; m.matrixAutoUpdate = false; m.frustumCulled = false;
    this.group.add(m); return m;
  }

  _height(x, z, d) {
    const th = this.theme, cap = Math.max(0, headroom(x, z) - 0.2);
    let h = -0.13 + Math.min(cap, th.height(x, z, d));
    h = lerp(-0.13, h, smooth(0.3, 2.2, yardDist(x, z)) * smooth(0.1, 1.6, roadDist(x, z)));
    const spot = Math.min(Math.hypot(x - MARK[0] - 0.3, z - MARK[1]) - 1.4, Math.hypot(x - POST[0], z - POST[1]) - 1);
    h = lerp(-0.13, h, smooth(0, 1.2, spot));
    const w = th.pool(x, z) - 3 * smooth(0.6, -0.4, yardDist(x, z)) - 2 * smooth(0.8, 0, roadDist(x, z)) - 3 * smooth(0.8, 0, spot);
    return w > -0.6 ? lerp(h, -0.95, smooth(-0.35, 0.55, w)) : h;
  }
  // Distance from the nearest shore, positive over water.
  _shore(x, z) {
    let b = Infinity, wet = false;
    for (let i = 0; i < CELLS; i++) {
      const dx = x - X[i], dz = z - Z[i]; if (dx * dx + dz * dz > 9) continue;
      const d = hexSd(dx, dz);
      if (this._wet[i]) { if (d < 0.02) wet = true; } else if (d < b) b = d;
    }
    if (wet) return b;
    const d = boardDist(x, z), w = d < -0.02 ? -1 : (this.theme.level - this._height(x, z, d)) * 1.5;
    return Math.min(b, w);
  }

  _build() {
    const ground = new Geo(), props = new Geo(), far = new Geo(), water = new Geo();
    this._tiles(ground, props);
    this._land(ground);
    this._yards(ground, props);
    if (this.theme.water) this._water(water, ground);
    this._landmarks(props);
    this._scatter(props, far);
    this.stats = { ground: ground.tris, props: props.tris, far: far.tris, water: water.tris };
    this._add(ground, this.land, { name: 'ground' });
    this._add(props, this.land, { cast: true, name: 'props' });
    this._add(far, this.land, { receive: false, name: 'far' });
    this._add(water, this.waterMat, { name: 'water' });
    if (this.theme.snowfall || this.theme.fireflies) this._motes();
    if (this.theme.lampSpots) this._halos();
  }

  // ---------- playable hexes ----------
  _tiles(g, props) {
    const { map, theme: th, rng } = this, c = th.c, T = map.terrain;
    g.glow = -1;
    const field = new Set([...map.fields[0], ...map.fields[1]]), crate = new Set(map.crates), key = new Set(map.keys);
    const at = (x, z) => cellFromWorld(x, z, 0.5);
    for (let i = 0; i < CELLS; i++) {
      if (T[i] === '~') { this._waterCell(props, i); continue; }
      const x = X[i], z = Z[i], hard = key.has(i) || T[i] === 'S' || T[i] === 'B';
      let col = mix(c.tile, c.tile2, rng());
      col = shade(col, 0.985 + noise(x * 0.35, z * 0.35, 5) * 0.045);
      if (T[i] === '+') col = mix(col, c.cover, 0.8); else if (field.has(i)) col = mix(col, c.field, 0.6); else if (T[i] === '#') col = mix(col, c.groove, 0.55); else if (hard) col = mix(col, c.pad, 0.35);
      const near = [];
      for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3, n = at(x + Math.cos(a) * 2, z + Math.sin(a) * 2); near.push(n); }
      const occ = (px, pz) => { // soft contact shade beside rock and raised plates
        let o = 1;
        for (const n of near) if (n >= 0 && (T[n] === '#' || T[n] === 'S')) o -= 0.2 * smooth(1.45, 0.75, Math.hypot(px - X[n], pz - Z[n]));
        return o;
      };
      const P = (r, a, y) => [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
      const A = Math.PI / 6, inner = HEX_R * 0.52, top = HEX_R * 0.945;
      const v = (p) => shade(col, occ(p[0], p[2]) * (0.985 + rng() * 0.03));
      const m = [x, 0, z], cm = v(m), R1 = [], C1 = [], R2 = [], C2 = [], R3 = [];
      for (let k = 0; k < 6; k++) { const p = P(inner, A * 2 * k, 0); R1.push(p); C1.push(v(p)); }
      for (let k = 0; k < 12; k++) { const corner = k & 1, a = A * k; const p = P(corner ? top : top * 0.866, a, 0); R2.push(p); C2.push(v(p)); R3.push(P(corner ? HEX_R : HEX_R * 0.866, a, -0.07)); }
      for (let k = 0; k < 6; k++) {
        const j = (k + 1) % 6, a = 2 * k, b = 2 * k + 1, d = (2 * k + 2) % 12;
        g.tri(R1[k], m, R1[j], C1[k], cm, C1[j]);
        g.tri(R2[a], R1[k], R2[b], C2[a], C1[k], C2[b]); g.tri(R1[k], R1[j], R2[b], C1[k], C1[j], C2[b]); g.tri(R2[b], R1[j], R2[d], C2[b], C1[j], C2[d]);
      }
      const gr = mix(col, c.groove, 0.72);
      for (let k = 0; k < 12; k++) { const j = (k + 1) % 12; g.quad(R3[k], R2[k], R2[j], R3[j], gr, mix(col, gr, 0.35), mix(col, gr, 0.35), gr); }
      for (let k = 0; k < 6; k++) {
        const n = near[k]; if (n >= 0 && T[n] !== '~') continue;
        const a = (2 * k + 11) % 12, b = 2 * k, d = 2 * k + 1, dn = (p) => [p[0], -1.05, p[2]];
        for (const [p, q] of [[R3[a], R3[b]], [R3[b], R3[d]]]) g.quad(dn(p), p, q, dn(q), c.cliffLo, c.cliff, c.cliff, c.cliffLo);
      }
      if (T[i] === '#') this._rockCell(props, i, near);
      else if (T[i] === '+') { sandbags(props, x, z, rng, c.bag, c.bagT); th.cover(props, x, z, rng); }
      else if (crate.has(i)) this._crateMark(g, x, z);
      else if (field.has(i)) { g.ring(x, z, 0.006, 0.0, 0.72, mix(c.field, c.groove, 0.18), { n: 18 }); }
      else if (!hard && rng() < 0.4) { const a = A * (2 * Math.floor(rng() * 6) + 1) + rng.range(-0.2, 0.2), r = rng.range(0.78, 0.9); th.detail(props, x + Math.cos(a) * r, z + Math.sin(a) * r, rng); }
    }
  }
  _crateMark(g, x, z) {
    const c = this.theme.c, col = mix(c.pad2, [1, 1, 1], 0.55);
    for (let k = 0; k < 4; k++) g.ring(x, z, 0.007, 0.58, 0.68, col, { n: 6, from: k * 1.571 + 0.22, to: k * 1.571 + 1.35 });
    for (let k = 0; k < 4; k++) { const a = k * 1.571 + 0.785; g.strip(x + Math.cos(a) * 0.14, z + Math.sin(a) * 0.14, x + Math.cos(a) * 0.42, z + Math.sin(a) * 0.42, 0.007, 0.1, col); }
  }
  _rockCell(g, i, near) {
    const { theme: th, rng, map } = this, x = X[i], z = Z[i], T = map.terrain;
    th.rock(g, x + rng.range(-0.06, 0.06), z + rng.range(-0.06, 0.06), 0, 0.88, rng.range(0.78, 0.95), rng);
    for (let k = 0; k < 6; k++) {
      const n = near[k], a = (k * Math.PI) / 3;
      if (n >= 0 && T[n] === '#') { if (n > i) th.rock(g, x + Math.cos(a), z + Math.sin(a), 0, 0.68, rng.range(0.55, 0.75), rng); }
      else if (rng() < 0.62) { const b = a + rng.range(-0.3, 0.3); th.rock(g, x + Math.cos(b) * 0.76, z + Math.sin(b) * 0.76, 0, rng.range(0.16, 0.34), rng.range(0.16, 0.4), rng); }
    }
  }
  _waterCell(g, i) {
    const { theme: th, rng } = this, x = X[i], z = Z[i], y = th.level;
    if (th.floes) for (let k = 0; k < 4; k++) this._floe(g, x + rng.range(-0.62, 0.62), z + rng.range(-0.62, 0.62), y, rng.range(0.2, 0.4));
    else for (let k = 0; k < 2; k++) { const a = rng() * 6.28, r = rng.range(0.35, 0.75); if (rng() < 0.5) th.rock(g, x + Math.cos(a) * r, z + Math.sin(a) * r, y - 0.05, rng.range(0.12, 0.22), rng.range(0.12, 0.24), rng); else for (let q = 0; q < 3; q++) this._pad(g, x + Math.cos(a) * r + rng.range(-0.22, 0.22), z + Math.sin(a) * r + rng.range(-0.22, 0.22), y); }
  }
  _floe(g, x, z, y, r) { const c = this.theme.c; g.lathe(x, z, [{ y: y - 0.05, r: r * 1.02, c: c.ice }, { y: y + 0.07, r, c: c.ice, ct: c.ice2 }], { n: 6, rot: this.rng() * 6, jit: 0.2, rng: this.rng, cap: c.ice2 }); }
  _pad(g, x, z, y) { const c = this.theme.c; g.ring(x, z, y + 0.02, 0, this.rng.range(0.07, 0.12), mix(c.leaf || c.tile, c.tip || c.tile, this.rng()), { n: 7 }); }

  // ---------- land around the board ----------
  _land(g) {
    const { theme: th, rng } = this, xs = axis(18.5, 0.8, 80), zs = axis(13.5, 0.8, 80), W = xs.length, H = zs.length;
    g.glow = -1;
    const V = new Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const sx = (xs[Math.min(W - 1, i + 1)] - xs[Math.max(0, i - 1)]) * 0.14, sz = (zs[Math.min(H - 1, j + 1)] - zs[Math.max(0, j - 1)]) * 0.14;
      const x = xs[i] + rng.range(-sx, sx), z = zs[j] + rng.range(-sz, sz), d = boardDist(x, z);
      let y;
      if (d < 0) { const n = cellFromWorld(x, z, 2); y = this._wet[n] ? -1 : d > -1 ? -0.22 : -0.7; } else y = this._height(x, z, d);
      V[j * W + i] = [x, y, z];
    }
    // Well inside the board on dry hexes: the tiles lie on top.
    const under = (p) => { const n = cellFromWorld(p[0], p[2], 1); return n >= 0 && !this._wet[n] && boardDist(p[0], p[2]) < -0.35; };
    const put = (a, b, c) => {
      const x = (a[0] + b[0] + c[0]) / 3, y = (a[1] + b[1] + c[1]) / 3, z = (a[2] + b[2] + c[2]) / 3;
      let col = th.ground(x, z, y, rng());
      if (lost(a[0], a[2]) && lost(b[0], b[2]) && lost(c[0], c[2])) return;
      if (under(a) && under(b) && under(c)) return;
      if (th.water) { const t = smooth(th.level + 0.16, th.level - 0.02, y); col = mix(col, shade(mix(th.c.cliff, th.c.land2, 0.35), 0.95), t); }
      const o = lerp(0.8, 1, smooth(0, 0.9, boardDist(x, z)));
      g.tri(a, b, c, shade(col, o));
    };
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
      const a = V[j * W + i], b = V[j * W + i + 1], c = V[(j + 1) * W + i], d = V[(j + 1) * W + i + 1];
      if (Math.max(Math.abs(a[0]), Math.abs(d[0])) < 8.6 && Math.max(Math.abs(a[2]), Math.abs(d[2])) < 6.4 && !this._wet[cellFromWorld((a[0] + d[0]) / 2, (a[2] + d[2]) / 2, 3)]) continue;
      if ((i + j) & 1) { put(a, c, b); put(b, c, d); } else { put(a, c, d); put(a, d, b); }
    }
  }
  _water(g, ground) {
    ground.glow = 0;
    const { theme: th, rng } = this, s = 0.42, nx = Math.ceil(56 / s), nz = Math.ceil(48 / s), S = new Float32Array((nx + 1) * (nz + 1));
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) S[j * (nx + 1) + i] = this._shore(i * s - 28, j * s - 24);
    const y = th.level, n = [0, 0, 0];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * (nx + 1) + i, a = S[k], b = S[k + 1], c = S[k + nx + 1], d = S[k + nx + 2];
      if (Math.max(a, b, c, d) < -0.12) continue;
      const x = i * s - 28, z = j * s - 24, q = [[x, y, z, a], [x, y, z + s, c], [x + s, y, z + s, d], [x + s, y, z, b]];
      for (const [e, f, h] of [[0, 1, 2], [0, 2, 3]]) {
        g.p.push(...q[e].slice(0, 3), ...q[f].slice(0, 3), ...q[h].slice(0, 3)); g.c.push(...n, ...n, ...n);
        g.x.push(q[e][3], 0, q[f][3], 0, q[h][3], 0);
      }
    }
    for (let k = 0; k < 620; k++) {
      const x = rng.range(-26, 26), z = rng.range(-20, 20), d = boardDist(x, z); if (d < 0.4) continue;
      const w = th.pool(x, z);
      if (th.floes && w > 0.5 && k % 3 === 0) this._floe(ground, x, z, y, rng.range(0.25, 0.7));
      else if (th.bank && w > -0.25 && w < 0.35 && yardDist(x, z) > 0.4) th.bank(ground, x, z, Math.max(y - 0.05, this._height(x, z, d)), rng);
    }
  }
  _landmarks(g) {
    const y = (x, z) => this._height(x, z, boardDist(x, z)), spin = new Geo(), [x, z] = MARK, [a, b] = POST;
    const p = LANDMARKS[this.map.theme](g, spin, x, z, y(x, z), this.theme.c, this.rng);
    outpost(g, a, b, y(a, b), this.map.theme, this.theme.c);
    this.spinner = this._add(spin, this.land, { cast: true, receive: false, name: 'landmark' });
    this.spin = p; this.spinner.position.set(...p.at); this.spinner.rotation.order = 'YXZ'; this.spinner.rotation.y = p.yaw; this.spinner.matrixAutoUpdate = true;
  }
  _scatter(near, far) {
    const { theme: th, rng } = this, taken = [], step = 0.94 / Math.sqrt(this.detail), unseen = new Geo();
    for (let z = -22; z < 20; z += step) for (let x = -28; x < 28; x += step) {
      const px = x + rng.range(-0.35, 0.35), pz = z + rng.range(-0.35, 0.35), d = boardDist(px, pz);
      if (d < 0.75 || yardDist(px, pz) < 0.35 || roadDist(px, pz) < 0.45 || th.pool(px, pz) > -0.45) continue;
      const seen = Math.abs(px) < 19 && Math.abs(pz) < 12.8; // everything the resting camera can show
      if (!seen && rng() < 0.93) continue;
      if (Math.hypot(px - MARK[0] - 0.4, pz - MARK[1]) < 1.7 || Math.hypot(px - POST[0], pz - POST[1]) < 1.2) continue;
      if (th.lampSpots?.some(([a, b]) => Math.hypot(a - px, b - pz) < 0.8)) continue;
      let ok = true;
      for (let i = taken.length - 1; i >= 0 && ok; i--) { const t = taken[i]; if (Math.abs(t[1] - pz) < 3 && Math.hypot(t[0] - px, t[1] - pz) < t[2]) ok = false; }
      if (!ok) continue;
      const r = th.props(seen ? near : Math.abs(px) < 23 && Math.abs(pz) < 15.5 ? far : unseen, px, pz, this._height(px, pz, d) - 0.03, d, Math.max(0.22, headroom(px, pz)), rng);
      if (r) taken.push([px, pz, r]);
    }
    this.heads = (th.lampSpots || []).map(([x, z]) => { const a = Math.atan2(-z * 0.8, -x * 0.35); lampPost(near, x, z, -0.1, 1.25, a, th.c); return [x + Math.cos(a) * 0.42, 1.08, z + Math.sin(a) * 0.42]; });
  }

  // ---------- base yards ----------
  _yards(g, props) {
    g.glow = -1;
    const { theme: th, rng } = this, c = th.c;
    for (const side of [0, 1]) {
      const s = side ? 1 : -1, paint = SIDE_COL[side], X0 = (x) => x * s;
      const y = -0.09, out = 13.2, inn = 9.9, zz = 6.35, cut = 0.9;
      const poly = [[inn, -zz], [out - cut, -zz], [out, -zz + cut], [out, zz - cut], [out - cut, zz], [inn, zz]].map(([x, z]) => [X0(x), z]);
      if (side) poly.reverse();
      const mid = [X0(11.5), y, 0];
      for (let i = 0; i < 6; i++) {
        const a = poly[i], b = poly[(i + 1) % 6], A = [a[0], y, a[1]], B = [b[0], y, b[1]], col = shade(c.pad, 0.97 + (i % 2) * 0.04);
        g.tri(B, A, mid, col); g.tri(A, B, mid, col);
        g.quad([a[0], -0.6, a[1]], A, B, [b[0], -0.6, b[1]], c.pad2); g.quad([b[0], -0.6, b[1]], B, A, [a[0], -0.6, a[1]], c.pad2);
      }
      for (let k = -3; k < 4; k++) if (k) g.strip(X0(10), k * 1.73, X0(13.1), k * 1.73, y + 0.004, 0.035, c.pad2);
      g.strip(X0(12.92), -5.2, X0(12.92), 5.2, y + 0.006, 0.09, paint);
      for (const kind in SLOTS) {
        const [px, pz] = slotPos(kind, side);
        g.lathe(px, pz, [{ y: -0.05, r: 0.98, c: c.pad2 }, { y: 0.0, r: 0.94, c: c.pad2 }], { n: 8, rot: Math.PI / 8, cap: mix(c.pad, c.pad2, 0.55) });
        for (let k = 0; k < 8; k++) g.ring(px, pz, 0.006, 0.76, 0.84, k % 2 ? mix(c.pad, [1, 1, 1], 0.5) : paint, { n: 2, from: Math.PI / 8 + (k * Math.PI) / 4, to: Math.PI / 8 + ((k + 1) * Math.PI) / 4 });
      }
      // Fuel tanks fill the fourth notch; crates and drums line the back.
      const steel = mix(c.pad, [1, 1, 1], 0.35), dark = shade(c.pad2, 0.6);
      for (const [dx, dz, r, h] of [[0, 0, 0.42, 0.52], [0.72, -0.42, 0.3, 0.4], [0.62, 0.42, 0.3, 0.4]]) {
        const px = X0(11.05 + dx), pz = 5.2 + dz;
        props.lathe(px, pz, [{ y: -0.05, r, c: steel }, { y: h * 0.55, r, c: steel }, { y: h * 0.55, r: r * 1.02, c: paint }, { y: h * 0.75, r: r * 1.02, c: paint }, { y: h * 0.75, r, c: steel }, { y: h, r: r * 0.86, c: steel }, { y: h + 0.07, r: r * 0.3, c: steel }], { n: 12, cap: dark });
      }
      for (const [dx, dz, yaw, col] of [[12.55, -3.45, 0.05, paint], [12.5, -2.95, -0.04, mix(c.pad2, paint, 0.25)], [12.6, 3.3, 0.1, c.pad2], [12.6, 3.8, 0.02, paint]]) {
        props.box(X0(dx), -0.04, dz, 0.95, 0.34, 0.38, yaw, shade(col, 0.92), shade(col, 1.08));
        for (const k of [-0.3, 0, 0.3]) props.box(X0(dx) + k, -0.03, dz, 0.05, 0.34, 0.41, yaw, shade(col, 0.7), shade(col, 0.8));
      }
      for (let k = 0; k < 5; k++) props.lathe(X0(12.35 + (k % 3) * 0.2), 0.95 + Math.floor(k / 3) * 0.2 + rng() * 0.05, [{ y: -0.04, r: 0.085, c: dark }, { y: 0.17, r: 0.085, c: k % 2 ? steel : paint }], { n: 7, cap: steel });
      wheel(props, X0(12.9), 2.3, 0.1, 0.14, 0.09, 0.4, dark, steel);
      let px = X0(13.05), pz = 0;
      for (let k = 1; k <= 60; k++) { // supply road
        const x = X0(13.05 + k * 0.55), z = Math.sin(Math.max(0, Math.abs(x) - 12.8) * 0.22) * 1.6, yy = -0.095;
        const q = [[px, yy, pz - 0.5], [px, yy, pz + 0.5], [x, yy, z + 0.5], [x, yy, z - 0.5]], col = shade(c.road, 0.98 + (k % 2) * 0.03);
        if (s > 0) g.quad(q[0], q[1], q[2], q[3], col); else g.quad(q[3], q[2], q[1], q[0], col);
        px = x; pz = z;
      }
    }
  }

  // ---------- drifting snow or fireflies ----------
  _motes() {
    const snow = !!this.theme.snowfall, n = Math.round((snow ? 260 : 46) * this.detail), rng = this.rng, p = new Float32Array(n * 3), s = new Float32Array(n);
    for (let i = 0; i < n; i++) { p[i * 3] = rng.range(-19, 19); p[i * 3 + 1] = rng.range(0, 7); p[i * 3 + 2] = rng.range(-13, 13); s[i] = rng(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('seed', new THREE.BufferAttribute(s, 1));
    this.moteU = { uT: this.uniforms.uT, uPx: { value: 1 }, uCol: { value: new THREE.Color(snow ? '#ffffff' : '#ffd982') } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.moteU, transparent: true, depthWrite: false, toneMapped: false,
      vertexShader: `attribute float seed; uniform float uT, uPx; varying float vA;
        void main() { vec3 p = position;
        ${snow ? 'p.y = mod(p.y - uT * (0.35 + seed * 0.3), 7.0); p.x += sin(uT * 0.4 + seed * 40.0) * 0.6 + uT * 0.0; p.z += cos(uT * 0.33 + seed * 70.0) * 0.5; vA = smoothstep(0.0, 0.6, p.y) * smoothstep(7.0, 5.0, p.y) * 0.75;'
    : 'p.y = 0.25 + 0.12 * p.y + sin(uT * 0.7 + seed * 50.0) * 0.12; p.x += sin(uT * 0.23 + seed * 90.0) * 0.9; p.z += cos(uT * 0.19 + seed * 60.0) * 0.9; vA = pow(0.5 + 0.5 * sin(uT * 1.6 + seed * 100.0), 3.0);'}
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); gl_PointSize = uPx * ${snow ? '(0.055 + seed * 0.05)' : '(0.13 + seed * 0.07)'}; }`,
      fragmentShader: `uniform vec3 uCol; varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = ${snow ? '1.0 - smoothstep(0.6, 1.0, d)' : 'pow(max(0.0, 1.0 - d), 2.0) * 1.4'}; if (a * vA < 0.01) discard; gl_FragColor = vec4(uCol, a * vA);
        #include <colorspace_fragment>
      }`,
    });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.name = 'motes'; pts.renderOrder = 3;
    this.group.add(pts);
  }

  // A soft glow round every lamp head, visible from any side.
  _halos() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.heads.flat()), 3));
    const m = new THREE.ShaderMaterial({
      uniforms: this.moteU, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
      vertexShader: 'uniform float uPx; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = uPx * 1.5; }',
      fragmentShader: 'void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), 2.4) * 0.7 + smoothstep(0.2, 0.12, d); if (a < 0.01) discard; gl_FragColor = vec4(vec3(1.0, 0.76, 0.42) * a, 1.0); }',
    });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.name = 'halos'; pts.renderOrder = 3; this.group.add(pts);
  }

  // px: device pixels per world unit, for point sprites.
  update(t, px) {
    this.uniforms.uT.value = t; this.spinner.rotation[this.spin.axis] = t * this.spin.speed + (this.spin.axis === 'y' ? this.spin.yaw : 0);
    if (this.moteU) this.moteU.uPx.value = px;
  }
  dispose() {
    this.group.traverse((o) => { o.geometry?.dispose(); if (o.material && o.material !== this.land && o.material !== this.waterMat) o.material.dispose(); });
    this.land.dispose(); this.waterMat.dispose(); this.group.removeFromParent();
  }
}
