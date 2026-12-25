// Small moving things that make a place feel inhabited: windsocks and flags in the real wind, a crowd, birds, dust devils, one alligator.
// At most four draw calls, nothing allocated per frame.
import * as THREE from 'three';
import { SHADE_GLSL, shadedUniforms } from './shade.js';
import { applyAtmosphere } from './atmosphere.js';
import { makeRng, hashSeed } from '../shared/rng.js';
import { MOAT } from './ground.js';
import { sliced } from './sliced.js';

export const LIFE = {
  gatorChance: 0.2,             // per run, Kennedy by day
  gatorShy: 260,                // m at which it decides to leave
  gatorNear: 250,               // m from which a camera can tell what it is
  birds: 26,
  sock: 457,                    // m from either end of the runway to a windsock
};

/** What people wear to a landing (linear colours): mostly pale cotton, khaki and denim, and here and there somebody you could find again. */
const CLOTHES = [
  [0.56, 0.55, 0.52], [0.43, 0.42, 0.40], [0.31, 0.32, 0.33], [0.46, 0.41, 0.32], [0.27, 0.22, 0.15], [0.19, 0.16, 0.12], [0.16, 0.21, 0.29], [0.24, 0.29, 0.35],
  [0.055, 0.075, 0.13], [0.09, 0.10, 0.12], [0.045, 0.047, 0.052], [0.13, 0.15, 0.10], [0.30, 0.22, 0.20], [0.20, 0.055, 0.050], [0.07, 0.12, 0.21], [0.32, 0.24, 0.12],
];
const TROUSERS = [[0.06, 0.08, 0.13], [0.09, 0.12, 0.18], [0.20, 0.16, 0.11], [0.13, 0.12, 0.11], [0.05, 0.05, 0.055], [0.26, 0.23, 0.18]];
const SKIN = [[0.42, 0.25, 0.17], [0.36, 0.20, 0.13], [0.22, 0.12, 0.075], [0.10, 0.055, 0.035]], HATS = [[0.42, 0.41, 0.38], [0.07, 0.09, 0.15], [0.30, 0.24, 0.16]];

// ---- cloth: poles, socks, flags, people -------------------------------------------------------------------------------
// aK = kind (0 rigid, 1 windsock, 2 stars and stripes, 3 plain banner, 4 person), along 0..1, across 0..1, phase;  aP = anchor for cloth
const CLOTH_VERT = /* glsl */`
attribute vec3 color, aP; attribute vec4 aK; uniform vec3 uAir; uniform float uCheer;
varying vec3 vW, vC; varying vec4 vK; varying vec3 vN;
${SHADE_GLSL}
void main() {
  float kind = floor(aK.x + 0.5), t = uTime, sp = length(uAir.xz); vec3 w = position, n = normal;
  vec2 dir = sp > 0.05 ? uAir.xz / sp : vec2(0.0, 1.0); vec2 side = vec2(-dir.y, dir.x);
  if (kind == 1.0) { // stands straight out at 15 kt, hangs when calm, always a little alive
    float droop = mix(1.42, 0.06, smoothstep(0.3, 7.7, sp)) + 0.05 * sin(t * 2.3 + aK.w) , s = aK.y, a = droop * (0.55 + 0.45 * s);
    float len = 5.4, wag = sin(t * 3.1 - s * 3.4 + aK.w) * 0.16 * s * smoothstep(1.0, 9.0, sp) * 2.0;
    vec3 ax = vec3(dir.x * cos(a), -sin(a), dir.y * cos(a)); float r = mix(0.62, 0.30, s), q = aK.z * 6.2831853;
    vec3 u = vec3(side.x, 0.0, side.y), v = normalize(cross(u, ax)); n = u * cos(q) + v * sin(q);
    w = aP + ax * (s * len) + n * r + u * wag;
  } else if (kind == 2.0 || kind == 3.0) {
    float s = aK.y, a = mix(1.25, 0.10, smoothstep(0.5, 6.5, sp)), L = position.x, H = position.y; float ph = s * 7.5 - t * (2.2 + sp * 0.55) + aK.w * 6.0;
    float amp = L * 0.075 * s; vec3 ax = vec3(dir.x * cos(a), -sin(a), dir.y * cos(a));
    w = aP + ax * (s * L) + vec3(0.0, -(1.0 - aK.z) * H, 0.0) + vec3(side.x, 0.0, side.y) * (sin(ph) * amp + 0.4 * amp * sin(ph * 1.7 + 1.0));
    n = normalize(vec3(side.x, 0.15, side.y) - vec3(dir.x, 0.0, dir.y) * cos(ph) * 0.55 * s);
  } else if (kind == 4.0) w.y += abs(sin(t * (4.6 + 2.0 * aK.w) + aK.w * 40.0)) * 0.42 * uCheer * step(0.2, position.y) ;
  vW = w; vC = color; vK = aK; vN = n; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const CLOTH_FRAG = /* glsl */`
varying vec3 vW, vC; varying vec4 vK; varying vec3 vN;
${SHADE_GLSL}
void main() {
  float kind = floor(vK.x + 0.5); vec3 c = vC, n = normalize(vN); if (kind > 0.5 && !gl_FrontFacing) n = -n;
  if (kind == 1.0) c = mix(vec3(0.80, 0.16, 0.02), vec3(0.75), step(0.5, fract(vK.y * 2.5)));
  if (kind == 2.0) {
    float s = floor(vK.z * 13.0); c = mod(s, 2.0) < 0.5 ? vec3(0.42, 0.020, 0.035) : vec3(0.76);
    if (vK.y < 0.40 && vK.z > 6.0 / 13.0) { c = vec3(0.015, 0.030, 0.13); vec2 q = vec2(vK.y / 0.40 * 6.0, (vK.z - 0.4615) / 0.5385 * 5.0); q = abs(fract(q) - 0.5); c = mix(c, vec3(0.76), step(q.x + q.y, 0.26)); }
  }
  vec3 rgb = shadeMatt(c, n, vW, 1.0);
  if (kind > 0.5 && kind < 3.5) rgb += c * uSunCol * 0.10 * max(-dot(n, uSun), 0.0) + c * uLights * 0.35 * step(kind, 1.5); // light through the cloth; the sock is lit at night
  gl_FragColor = vec4(atmApply(rgb, vW), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Cloth {
  constructor() { this.p = []; this.n = []; this.c = []; this.k = []; this.a = []; this.i = []; }
  v(p, n, c, k, a) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(c[0], c[1], c[2]); this.k.push(k[0], k[1], k[2], k[3]); this.a.push(a[0], a[1], a[2]); return this.p.length / 3 - 1; }
  post(x, y0, z, h, r, col) { const A = [0, 0, 0], K = [0, 0, 0, 0]; for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const px = -dz * r, pz = dx * r, a = this.v([x + dx * r + px, y0, z + dz * r + pz], [dx, 0, dz], col, K, A); this.v([x + dx * r - px, y0, z + dz * r - pz], [dx, 0, dz], col, K, A); this.v([x + dx * r - px, y0 + h, z + dz * r - pz], [dx, 0, dz], col, K, A); this.v([x + dx * r + px, y0 + h, z + dz * r + pz], [dx, 0, dz], col, K, A); this.i.push(a, a + 1, a + 2, a, a + 2, a + 3); } }
  sheet(nu, nv, make) { const b = this.p.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) make(i / nu, j / nv); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i; this.i.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); } }
  sock(x, z, h, phase) { this.post(x, 0, z, h, 0.09, [0.6, 0.6, 0.6]); this.sheet(7, 9, (s, q) => this.v([0, 0, 0], [0, 1, 0], [1, 1, 1], [1, s, q, phase], [x, h, z])); }
  flag(x, z, h, len, high, kind, col, phase) { this.post(x, 0, z, h, 0.08, [0.55, 0.56, 0.58]); this.sheet(10, 3, (s, q) => this.v([len, high, 0], [0, 0, 1], col, [kind, s, q, phase], [x, h - 0.2, z])); }
  person(x, y, z, face, col, legs, skin, hat, phase) { // little cards facing the runway: legs, shirt, head, and some with a hat
    const card = (w, y0, y1, c) => { const a = this.v([x, y0, z - w], [face, 0.2, 0], c, [4, 0, 0, phase], [0, 0, 0]); this.v([x, y0, z + w], [face, 0.2, 0], c, [4, 0, 0, phase], [0, 0, 0]); this.v([x, y1, z + w * 0.8], [face, 0.2, 0], c, [4, 0, 0, phase], [0, 0, 0]); this.v([x, y1, z - w * 0.8], [face, 0.2, 0], c, [4, 0, 0, phase], [0, 0, 0]); this.i.push(a, a + 1, a + 2, a, a + 2, a + 3); };
    card(0.24, y, y + 0.44, legs); card(0.25, y + 0.44, y + 1.0, col); card(0.11, y + 1.02, y + 1.28, skin); if (hat) card(0.16, y + 1.2, y + 1.32, hat);
  }
  /** Everything so far as plain arrays: {position, normal, color, aK, aP, index}. */
  arrays() { return { position: new Float32Array(this.p), normal: new Float32Array(this.n), color: new Float32Array(this.c), aK: new Float32Array(this.k), aP: new Float32Array(this.a), index: new (this.p.length / 3 > 65535 ? Uint32Array : Uint16Array)(this.i) }; }
}

function slabTo(c, x, y0, z, w, h, d, col) { // plain box into the cloth mesh (bleachers)
  const K = [0, 0, 0, 0], A = [0, 0, 0], a = x - w / 2, b = x + w / 2, e = z - d / 2, f = z + d / 2, t = y0 + h;
  for (const [n, q] of [[[0, 1, 0], [[a, t, f], [b, t, f], [b, t, e], [a, t, e]]], [[1, 0, 0], [[b, y0, f], [b, y0, e], [b, t, e], [b, t, f]]], [[-1, 0, 0], [[a, y0, e], [a, y0, f], [a, t, f], [a, t, e]]], [[0, 0, 1], [[a, y0, f], [b, y0, f], [b, t, f], [a, t, f]]], [[0, 0, -1], [[b, y0, e], [a, y0, e], [a, t, e], [b, t, e]]]]) { const i = c.v(q[0], n, col, K, A); c.v(q[1], n, col, K, A); c.v(q[2], n, col, K, A); c.v(q[3], n, col, K, A); c.i.push(i, i + 1, i + 2, i, i + 2, i + 3); }
}

// ---- birds -----------------------------------------------------------------------------------------------------------
const BIRD_VERT = /* glsl */`
attribute vec4 aB; uniform vec3 uFlock; uniform float uTurn, uSpan; varying vec3 vL, vT, vS;
${SHADE_GLSL}
void main() {
  float t = uTime, ph = aB.w * 6.28; float c = cos(uTurn), s = sin(uTurn);
  // a loose V that breathes
  vec3 o = vec3(aB.x * (7.0 + sin(t * 0.21 + ph) * 1.5), aB.z * 3.0 + sin(t * 0.7 + ph) * 1.2, aB.y * (6.0 + cos(t * 0.17) * 1.2));
  float beat = sin(t * (7.5 + aB.w * 1.6) + ph), glide = smoothstep(0.2, 0.7, sin(t * 0.35 + ph * 0.3)); float flap = mix(beat * 0.85, 0.22, glide);
  vec3 p = position * uSpan; float out_ = abs(position.x); p.y += out_ * flap * uSpan * 0.9; p.x *= 1.0 - 0.18 * abs(flap);
  p += o; p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c) + uFlock;
  vL = BIRD * 0.31831 * (uSunCol * (0.35 + 0.4 * max(uSun.y, 0.0)) + uSkyCol); vT = atmTransmit(p); vS = atmSky(normalize(p - cameraPosition), cameraPosition.y) * (1.0 - vT);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const BIRD_FRAG = 'varying vec3 vL, vT, vS;\nvoid main() { gl_FragColor = vec4(vL * vT + vS, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';

// ---- dust devils -----------------------------------------------------------------------------------------------------
const DEVIL_VERT = /* glsl */`
attribute vec4 aB; varying vec2 vU; varying vec4 vB; varying vec3 vL, vT, vS;
${SHADE_GLSL}
void main() {
  float t = uTime * 0.02 + aB.w * 9.0; vec3 at = vec3(aB.x + sin(t) * 420.0, 0.0, aB.y + cos(t * 0.83) * 380.0);
  vec3 to = cameraPosition - at, r = normalize(vec3(to.z, 0.0, -to.x) + vec3(1e-4, 0.0, 0.0)); vec3 w = at + r * position.x * aB.z * 0.55 + vec3(0.0, position.y * aB.z, 0.0);
  w.xz += uWind * position.y * position.y * 2.0; vU = vec2(position.x, position.y); vB = aB;
  vL = DUST * 0.31831 * (uSunCol * (0.3 + 0.6 * max(uSun.y, 0.0)) + uSkyCol); vT = atmTransmit(w); vS = atmSky(normalize(w - cameraPosition), cameraPosition.y) * (1.0 - vT);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const DEVIL_FRAG = /* glsl */`
varying vec2 vU; varying vec4 vB; varying vec3 vL, vT, vS; uniform sampler2D uDet; uniform float uTime;
void main() {
  float y = vU.y, sway = sin(y * 5.0 + uTime * 0.6 + vB.w * 9.0) * 0.05 * y, x = (vU.x - sway) * 2.0, r = 0.05 + 0.34 * pow(y, 1.4);
  float q = abs(x) / r; if (q > 1.6) discard;
  float n = texture2D(uDet, vec2(asin(clamp(x / r / 1.6, -1.0, 1.0)) * 0.16 + uTime * 0.11, y * 0.55 - uTime * 0.05)).r, m = texture2D(uDet, vec2(x * 0.7 + uTime * 0.05, y * 0.3 - uTime * 0.03)).r;
  float a = exp(-q * q * 1.5) * smoothstep(0.30, 0.75, n * 0.6 + m * 0.5) * smoothstep(1.0, 0.35, y) * smoothstep(0.0, 0.015, y);
  a = max(a, exp(-x * x * 26.0 - y * 26.0) * 0.6 * m * 1.6); // skirt of dust at the foot
  gl_FragColor = vec4(vL * vT + vS, clamp(a * 0.62, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---- the alligator ---------------------------------------------------------------------------------------------------
function gatorGeometry() {
  // cross sections nose to tail: z, half width, height of the back, height of the belly
  const S = [[-2.0, 0.10, 0.16, 0.05], [-1.75, 0.17, 0.20, 0.05], [-1.35, 0.20, 0.24, 0.05], [-1.2, 0.25, 0.36, 0.05], [-0.95, 0.26, 0.33, 0.06], [-0.6, 0.38, 0.42, 0.06], [0.0, 0.47, 0.50, 0.06], [0.5, 0.40, 0.46, 0.06], [0.9, 0.25, 0.36, 0.06], [1.5, 0.15, 0.27, 0.05], [2.2, 0.06, 0.16, 0.04], [2.6, 0.01, 0.06, 0.03]];
  const p = [], c = [], idx = [], N = 9, back = new THREE.Color('#3b4030'), side = new THREE.Color('#5a5a41'), belly = new THREE.Color('#a59a72'), t = new THREE.Color();
  for (const [z, w, top, bot] of S) for (let k = 0; k < N; k++) { const a = Math.PI * k / (N - 1), x = -Math.cos(a) * w, y = bot + Math.sin(a) * (top - bot) * (k % 2 && k > 1 && k < N - 2 ? 1.07 : 0.97); p.push(x, y, z); t.copy(k === 0 || k === N - 1 ? belly : k < 2 || k > N - 3 ? side : back); c.push(t.r, t.g, t.b); }
  for (let j = 0; j + 1 < S.length; j++) for (let k = 0; k + 1 < N; k++) { const a = j * N + k; idx.push(a, a + 1, a + N, a + 1, a + N + 1, a + N); }
  const box = (x, y, z, w, h, d, q) => { const b = p.length / 3; for (const [i, j, k] of [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1], [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]]) { p.push(x + i * w / 2, y + j * h, z + k * d / 2); c.push(q.r, q.g, q.b); } for (const f of [[0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0], [4, 7, 6, 5]]) idx.push(b + f[0], b + f[1], b + f[2], b + f[0], b + f[2], b + f[3]); };
  for (const s of [-1, 1]) { box(s * 0.50, 0.0, -0.42, 0.42, 0.13, 0.16, side); box(s * 0.52, 0.0, 0.55, 0.44, 0.15, 0.18, side); box(s * 0.13, 0.33, -1.14, 0.09, 0.09, 0.10, back); }
  for (let z = -0.7; z < 2.2; z += 0.17) { const h = z < 0.6 ? 0.47 : 0.40 - (z - 0.6) * 0.15; box(0, h * (1 - 0.12 * Math.abs(z)), z, 0.05, 0.07, 0.09, back); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Kennedy's guest site: bleachers behind the moat at midfield, on the tower side. {side, x, z} of the front corner. */
export const guestSite = (runway) => { const side = runway.id === '33' ? 1 : -1; return { side, x: side * (MOAT.outer + 34), z: -runway.length / 2 - 150 }; };

/** All that is thrown with this day's dice: {cloth: arrays, birds, devils: instance data or null}. */
function* lifeSteps(site, runway, env) {
  const rng = makeRng((env.seed ?? 1) ^ 0x5eed), hw = runway.width / 2, isKsc = site.id === 'ksc', c = new Cloth(), sx = hw + (runway.style === 'concrete' ? 27 : 34);
  // 1500 ft in from either end: halfway between two distance boards. Nearer to one, the long lenses melted the sock and its number into one thing.
  const S = LIFE.sock; c.sock(-sx, -S, 7.5, 0); c.sock(sx, -runway.length + S, 7.5, 2); c.sock(sx, -runway.length * 0.5, 7.5, 4);
  if (isKsc) { // families and press just beyond the moat at midfield, on the tower side
    const { side, x: x0, z: z0 } = guestSite(runway), seat = [0.42, 0.43, 0.44];
    for (let b = 0; b < 3; b++) for (let r = 0; r < 5; r++) slabTo(c, x0 + side * r * 1.0, 0, z0 - b * 34, 1.0, 0.45 + r * 0.45, 28, seat);
    for (let b = 0; b < 3; b++) for (let r = 0; r < 5; r++) for (let k = 0; k < 26; k++) { if (r === 0 && k === 0) yield; if (rng() < 0.22) continue;
      const v = 0.75 + rng() * 0.4, col = rng.pick(CLOTHES).map((q) => q * v), legs = rng.pick(TROUSERS), skin = rng.pick(SKIN), hat = rng() < 0.3 ? rng.pick(HATS) : null;
      c.person(x0 + side * (r * 1.0 - 0.1), 0.45 + r * 0.45, z0 - b * 34 - 13 + k * 1.04 + (rng() - 0.5) * 0.3, -side, col, legs, skin, hat, rng());
    }
    c.flag(x0 - side * 3, z0 + 22, 15, 7.4, 3.9, 2, [1, 1, 1], 0.1); for (let k = 0; k < 6; k++) c.flag(x0 + side * 6.5, z0 + 12 - k * 19, 8.5, 3.2, 1.7, 3, [[0.03, 0.07, 0.30], [0.55, 0.03, 0.04], [0.72, 0.72, 0.72], [0.62, 0.17, 0.02], [0.03, 0.07, 0.30], [0.55, 0.03, 0.04]][k], k * 0.37);
  } else c.flag(-sx - 16, -640, 13, 6, 3.2, 2, [1, 1, 1], 0.4);
  yield;
  let birds = null, devils = null;
  if (env.night < 0.6 && site.id !== 'wsh') { // egrets over the moat, ravens over the desert
    const n = isKsc ? LIFE.birds : 7; birds = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, k = Math.ceil(i / 2); birds[i * 4] = s * k * 0.55 + (rng() - 0.5) * 0.7; birds[i * 4 + 1] = k * 0.62 + (rng() - 0.5) * 0.8; birds[i * 4 + 2] = rng() - 0.5; birds[i * 4 + 3] = rng(); }
  }
  if (!isKsc && env.sunElev > 0.32) { // hot desert afternoons
    devils = new Float32Array(12); for (let i = 0; i < 3; i++) devils.set([(rng() < 0.5 ? -1 : 1) * (1500 + rng() * 2600), -600 - rng() * 6500, 110 + rng() * 170, rng()], i * 4);
  }
  return { cloth: c.arrays(), birds, devils };
}
const works = new WeakMap();
/** The life of one day at one runway; step through it ahead of time or just get() it. An env belongs to one runway, so it is the key. */
export function lifeWork(site, runway, env) { let w = works.get(env); if (!w) works.set(env, w = sliced(() => lifeSteps(site, runway, env))); return w; }

export function createLife({ site, runway, env, det = null }) {
  const group = new THREE.Group(), day = lifeWork(site, runway, env).get(), parts = [], hw = runway.width / 2, isKsc = site.id === 'ksc', air = new THREE.Vector3(env.wind.x * 0.6, 0, env.wind.z * 0.6);
  group.name = 'life';
  const mesh = (g, m, order = 3) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = order; parts.push(o); group.add(o); return o; };

  // cloth
  const cloth = new THREE.BufferGeometry(); for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['aK', 4], ['aP', 3]]) cloth.setAttribute(name, new THREE.BufferAttribute(day.cloth[name], size));
  cloth.setIndex(new THREE.BufferAttribute(day.cloth.index, 1));
  const cu = shadedUniforms({ uAir: { value: air }, uCheer: { value: 0 } });
  mesh(cloth, new THREE.ShaderMaterial({ name: 'cloth', vertexShader: CLOTH_VERT, fragmentShader: CLOTH_FRAG, uniforms: cu, side: THREE.DoubleSide }));

  // birds
  let birds = null; const flock = new THREE.Vector3(0, 40, -900), bu = shadedUniforms({ uFlock: { value: flock }, uTurn: { value: 0 }, uSpan: { value: isKsc ? 0.95 : 1.15 } });
  if (day.birds) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.42, 0, 0, 0.38, -0.10, 0, 0, 0.10, 0, 0, -0.62, 0.02, -0.05, 0.62, 0.02, -0.05, -1.0, 0, 0.16, 1.0, 0, 0.16], 3));
    g.setIndex([0, 2, 3, 2, 1, 3, 0, 4, 2, 4, 1, 2, 4, 6, 2, 0, 3, 5, 5, 3, 1, 5, 3, 7]);
    g.setAttribute('aB', new THREE.InstancedBufferAttribute(day.birds, 4)); g.instanceCount = day.birds.length / 4;
    birds = mesh(g, new THREE.ShaderMaterial({ name: 'birds', vertexShader: BIRD_VERT, fragmentShader: BIRD_FRAG, uniforms: bu, side: THREE.DoubleSide, defines: { BIRD: isKsc ? 'vec3(0.85, 0.84, 0.80)' : 'vec3(0.03)' } }));
  }

  // dust devils
  let devils = null;
  if (day.devils && det) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aB', new THREE.InstancedBufferAttribute(day.devils, 4)); g.instanceCount = 3;
    devils = mesh(g, new THREE.ShaderMaterial({ name: 'dust devils', vertexShader: DEVIL_VERT, fragmentShader: DEVIL_FRAG, uniforms: shadedUniforms({ uDet: { value: det } }), side: THREE.DoubleSide, transparent: true, depthWrite: false, defines: { DUST: site.id === 'wsh' ? 'vec3(0.86, 0.84, 0.78)' : 'vec3(0.62, 0.50, 0.36)' } }), 4);
  }

  // the alligator
  const gator = { visible: false, position: new THREE.Vector3(), leaving: false }, seen = new THREE.Vector3();
  let beast = null, gs = 1, runs = 0;
  if (isKsc && env.night < 0.5) {
    beast = new THREE.Mesh(gatorGeometry(), applyAtmosphere(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { vertex: true }));
    beast.visible = false; beast.name = 'alligator'; parts.push(beast); group.add(beast);
  }

  /** A new run at this place: roll the alligator again. n = any number that differs from run to run; its dice are its own, so nothing else in the world or the sim moves. */
  function startRun(n = runs + 1) {
    runs = Number.isFinite(n) ? n : runs + 1; if (!beast) return false;
    const dice = makeRng(hashSeed(`alligator ${runs}`));
    gator.visible = dice() < LIFE.gatorChance; gator.leaving = false; gs = dice() < 0.5 ? -1 : 1;
    gator.position.set(gs * (hw + 7 + dice() * 5), 0.02, -1500 - dice() * 1700);
    beast.position.copy(gator.position); beast.rotation.y = -gs * 1.57 + (dice() - 0.5) * 1.6; beast.visible = false;
    return gator.visible;
  }
  startRun(env.seed ?? 1);

  /** Could someone looking through this camera point at the alligator? */
  function gatorInView(camera) {
    if (!gator.visible || camera.position.distanceToSquared(gator.position) > LIFE.gatorNear * LIFE.gatorNear) return false;
    seen.copy(gator.position).applyMatrix4(camera.matrixWorldInverse); if (seen.z > -1) return false; // behind the lens
    seen.applyMatrix4(camera.projectionMatrix); return Math.abs(seen.x) < 0.96 && Math.abs(seen.y) < 0.96;
  }

  return {
    group, gator, windsock: air, startRun, gatorInView,
    update(camera, vs, dt, t) {
      // the sock shows the wind the sim really uses at the ground when we have it
      const wx = vs?.wind && vs.radAlt < 400 ? vs.wind.x : env.wind.x * 0.6, wz = vs?.wind && vs.radAlt < 400 ? vs.wind.z : env.wind.z * 0.6, k = 1 - Math.exp(-dt * 0.9);
      air.x += (wx - air.x) * k; air.z += (wz - air.z) * k;
      const cheer = vs && vs.wowMain ? 1 : 0; cu.uCheer.value += (cheer - cu.uCheer.value) * (1 - Math.exp(-dt * 1.5));
      if (birds) {
        const a = t * 0.021 + 1.7, ox = flock.x, oz = flock.z; flock.set((isKsc ? 420 : 900) * Math.sin(a * 1.3), (isKsc ? 34 : 120) + 14 * Math.sin(a * 3.1), -1500 + 1500 * Math.cos(a));
        const dx = flock.x - ox, dz = flock.z - oz; if (dx * dx + dz * dz > 1e-7 && dx * dx + dz * dz < 400) bu.uTurn.value = Math.atan2(-dx, -dz);
        birds.visible = camera.position.distanceToSquared(flock) < 9e6;
      }
      if (devils) devils.visible = camera.position.y < 9000;
      if (beast) {
        const p = beast.position;
        if (vs && !gator.leaving && vs.radAlt < 30) { const dx = vs.pos.x - p.x, dz = vs.pos.z - p.z; if (dx * dx + dz * dz < LIFE.gatorShy * LIFE.gatorShy) gator.leaving = true; }
        if (gator.leaving && gator.visible) { // hauls itself off to the moat with great dignity
          const goal = -gs * 1.5708; beast.rotation.y += (goal - beast.rotation.y) * Math.min(1, dt * 1.2) + Math.sin(t * 9) * 0.035; p.x += gs * 2.6 * dt; p.y = 0.02 + Math.abs(Math.sin(t * 9)) * 0.05;
          if (Math.abs(p.x) > MOAT.inner + 4) { gator.visible = false; beast.visible = false; }
        }
        gator.position.copy(p); beast.visible = gator.visible && camera.position.distanceToSquared(p) < 1.2e6;
      }
    },
    dispose() { for (const m of parts) { m.geometry.dispose(); m.material.dispose(); } },
  };
}
