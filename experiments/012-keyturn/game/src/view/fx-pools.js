// GPU-driven particle pools. A particle is written once when it spawns; the vertex shader
// works out where it is from its age, so a frame costs one uniform and one draw per pool.
// Birth times may lie in the future, which is how layered explosions are sequenced.
import * as THREE from '../../vendor/three.module.min.js';

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
// Lit pools blend in linear light, unlit ones write display values directly.
export const lit = (hex) => [lin(((hex >> 16) & 255) / 255), lin(((hex >> 8) & 255) / 255), lin((hex & 255) / 255)];
export const flat = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];

class Pool {
  constructor(name, cap, vecs, geometry, material, clock) {
    this.cap = cap; this.stride = vecs * 4; this.clock = clock;
    this.data = new Float32Array(cap * this.stride);
    this.dies = new Float32Array(cap);
    this.high = 0; this.cursor = 0; this.steal = 0;
    this.lo = Infinity; this.hi = -1; this.range = { start: 0, count: 0 };
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, this.stride, 1);
    this.buf.setUsage(THREE.DynamicDrawUsage);
    const g = (this.geometry = new THREE.InstancedBufferGeometry());
    g.index = geometry.index; g.setAttribute('position', geometry.attributes.position);
    if (geometry.attributes.normal) g.setAttribute('normal', geometry.attributes.normal);
    for (let i = 0; i < vecs; i++) g.setAttribute('i' + i, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4));
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = name; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.matrixAutoUpdate = false;
  }
  // Index of a free slot in `data`. When the pool is full the oldest-looking slot is recycled.
  slot(until) {
    const now = this.clock.value, dies = this.dies;
    let i = this.cursor;
    while (i < this.cap && dies[i] > now) i++;
    if (i >= this.cap) { i = this.steal; this.steal = (this.steal + 7) % this.cap; } else this.cursor = i + 1;
    dies[i] = until;
    if (i >= this.high) this.high = i + 1;
    if (i < this.lo) this.lo = i;
    if (i > this.hi) this.hi = i;
    return i * this.stride;
  }
  get load() { return this.high / this.cap; }
  kill(o) { this.dies[o / this.stride] = 0; this.data[o + 3] = -1e3; const i = o / this.stride; if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i; }
  flush() {
    const now = this.clock.value;
    while (this.high > 0 && this.dies[this.high - 1] <= now) this.high--;
    this.cursor = 0;
    this.geometry.instanceCount = this.high;
    this.mesh.visible = this.high > 0;
    if (this.hi < 0) return;
    const r = this.range, pending = this.buf.updateRanges.length > 0;
    const a = this.lo * this.stride, b = (this.hi + 1) * this.stride;
    const s = pending ? Math.min(r.start, a) : a, e = pending ? Math.max(r.start + r.count, b) : b;
    r.start = s; r.count = e - s;
    if (!pending) this.buf.updateRanges.push(r);
    this.buf.needsUpdate = true;
    this.lo = Infinity; this.hi = -1;
  }
  clear() { this.dies.fill(0); this.data.fill(0); this.high = this.cursor = this.steal = 0; this.lo = 0; this.hi = this.cap - 1; this.flush(); }
  dispose() { this.geometry.dispose(); this.mesh.material.dispose(); this.mesh.customDepthMaterial?.dispose(); }
}

// ---------- geometry ----------
function weld(geo) {
  const p = geo.attributes.position, seen = new Map(), pos = [], idx = [];
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e4)).join();
    if (!seen.has(k)) { seen.set(k, pos.length / 3); pos.push(p.getX(i), p.getY(i), p.getZ(i)); }
    idx.push(seen.get(k));
  }
  geo.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}
function lump(fine) {
  const g = weld(fine ? new THREE.IcosahedronGeometry(1, 1) : new THREE.IcosahedronGeometry(1, 0)), p = g.attributes.position;
  if (fine) { // a second, coarser skin over the same corners, enough for a shadow
    const c = new THREE.IcosahedronGeometry(1, 0), q = c.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), all = Array.from(g.index.array), n = all.length;
    for (let i = 0; i < q.count; i++) { a.fromBufferAttribute(q, i); let best = 0, d = 9; for (let k = 0; k < p.count; k++) { const e = b.fromBufferAttribute(p, k).distanceTo(a); if (e < d) { d = e; best = k; } } all.push(best); }
    c.dispose(); g.setIndex(all); g.setDrawRange(0, n);
  }
  for (let i = 0; i < p.count; i++) {
    const w = 1 + 0.13 * Math.sin(i * 12.9898) * Math.cos(i * 4.1);
    p.setXYZ(i, p.getX(i) * w, p.getY(i) * w, p.getZ(i) * w);
  }
  return g;
}
function chip() {
  const g = weld(new THREE.BoxGeometry(1, 1, 1)), p = g.attributes.position;
  const skew = [1, 0.8, 0.88, 1.05, 0.74, 1, 0.96, 0.78];
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * skew[i % 8], p.getY(i) * skew[(i * 3 + 1) % 8], p.getZ(i) * skew[(i * 5 + 2) % 8]);
  return g;
}
const quad = () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};

// ---------- lit pools (scene lights, flat facets) ----------
const SPIN = /* glsl */`
mat3 spin(vec3 a, float t) {
  a = normalize(a); float s = sin(t), c = cos(t), o = 1. - c;
  return mat3(o*a.x*a.x+c, o*a.x*a.y+a.z*s, o*a.z*a.x-a.y*s, o*a.x*a.y-a.z*s, o*a.y*a.y+c, o*a.y*a.z+a.x*s, o*a.z*a.x+a.y*s, o*a.y*a.z-a.x*s, o*a.z*a.z+c);
}`;
const inject = (mat, clock, key, pars, body, frag) => {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = clock;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + pars).replace('#include <begin_vertex>', body);
    if (frag) s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBody, vGlow, vSoft; varying vec4 vRound;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(mix(normal, vRound.xyz, vRound.w));')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vBody;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vGlow * (.78 + .34 * normal.y) + vSoft;');
  };
  mat.customProgramCacheKey = () => key;
  return mat;
};
const litMat = (clock, key, pars, body) => inject(new THREE.MeshLambertMaterial({ flatShading: true }), clock, key, pars, body, true);
const depthMat = (clock, key, pars, body) => inject(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), clock, key + 'd', pars, body, false);

const PUFF_PARS = /* glsl */`
attribute vec4 i0, i1, i2, i3, i4; uniform float uTime; varying vec3 vBody, vGlow, vSoft; varying vec4 vRound;
${SPIN}
vec3 fire(float x) {
  vec3 a = vec3(1.6, 1.32, .72), b = vec3(1.45, .56, .055), c = vec3(1.1, .155, .02), d = vec3(.3, .025, .012);
  return x < .3 ? mix(a, b, x / .3) : x < .65 ? mix(b, c, (x - .3) / .35) : mix(c, d, (x - .65) / .35);
}`;
// i0 pos,birth | i1 vel,life | i2 size0,size1,drag,lift | i3 colour,hot share of life | i4 end colour,seed
const PUFF_BODY = /* glsl */`
float age = uTime - i0.w, k = clamp(age / i1.w, 0., 1.), seed = i4.w;
float live = step(0., age) * step(age, i1.w);
float grow = 1. - pow(1. - min(1., k * 1.6), 3.);
float fade = 1. - smoothstep(.42 + .2 * fract(seed * 7.), 1., k);
float size = live * mix(i2.x, i2.y, grow) * fade;
float e = i2.z > .01 ? (1. - exp(-i2.z * age)) / i2.z : age;
vec3 at = i0.xyz + i1.xyz * e;
at.y += i2.w * (age - (i2.z > .01 ? e : 0.));
at.xz += vec2(.22, .1) * age * age * step(1.4, i1.w) * .35;
at.y = max(at.y, size * .42);
vec3 body = spin(vec3(seed - .5, .3, fract(seed * 13.) - .5), seed * 40. + age * (fract(seed * 5.) - .5) * 1.6) * position, transformed = body * size + at;
vRound = vec4(mat3(viewMatrix) * normalize(body), smoothstep(.1, .7, size) * .75); // the bigger the puff, the rounder it is lit: big facets look like rock
float hot = i3.w > 0. ? k / i3.w + (fract(seed * 31.) - .5) * .34 : 9.;
float pale = smoothstep(.2, .6, i3.g); // white smoke cools straight from orange, dark smoke through ember red
float burn = 1. - smoothstep(mix(.88, .38, pale), mix(1.12, .72, pale), hot);
vGlow = fire(clamp(hot, 0., 1.)) * burn;
vBody = mix(i3.rgb, i4.rgb, smoothstep(.1, .9, k)) * (1. - burn);
vSoft = vBody * mix(vBody * .3, vec3(.42), pale); vBody *= mix(.76, .56, pale);`; // pale smoke scatters light: little contrast between its lit and shaded sides

const CHIP_PARS = /* glsl */`
attribute vec4 i0, i1, i2, i3, i4; uniform float uTime; varying vec3 vBody, vGlow, vSoft; varying vec4 vRound;
${SPIN}
const float G = 13.;`;
// i0 pos,birth | i1 vel,life | i2 scale,spin | i3 colour,hot share of life | i4 axis,floor
// Two bounces, then it lies where it fell and shrinks away.
const CHIP_BODY = /* glsl */`
float age = uTime - i0.w, k = clamp(age / i1.w, 0., 1.);
float live = step(0., age) * step(age, i1.w);
float drop = max(0., i0.y - i4.w), v0 = i1.y;
float t1 = (v0 + sqrt(v0 * v0 + 2. * G * drop)) / G, v1 = (G * t1 - v0) * .42, t2 = 2. * v1 / G, v2 = v1 * .4, t3 = 2. * v2 / G;
float t = age, y, go;
if (t < t1) { y = i0.y + v0 * t - .5 * G * t * t; go = t; }
else if (t < t1 + t2) { t -= t1; y = i4.w + v1 * t - .5 * G * t * t; go = t1 + t * .5; }
else if (t < t1 + t2 + t3) { t -= t1 + t2; y = i4.w + v2 * t - .5 * G * t * t; go = t1 + t2 * .5 + t * .25; }
else { y = i4.w; go = t1 + t2 * .5 + t3 * .25; }
float size = live * (1. - smoothstep(.72, 1., k));
vec3 transformed = spin(i4.xyz, i2.w * go + i0.w * 9.) * (position * i2.xyz * size) + vec3(i0.x + i1.x * go, y, i0.z + i1.z * go);
float hot = i3.w > 0. ? 1. - smoothstep(0., i3.w, k) : 0.;
vGlow = vec3(1.5, .5, .08) * hot; vBody = i3.rgb * (1. - hot * .7); vSoft = vec3(0.); vRound = vec4(0.);`;

class LitPool extends Pool {
  constructor(name, cap, geo, clock, pars, body, shadows) {
    super(name, cap, 5, geo, litMat(clock, pars === PUFF_PARS ? 'fx-puff' : 'fx-chip', pars, body), clock);
    if (!shadows) return;
    this.mesh.castShadow = true; this.mesh.customDepthMaterial = depthMat(clock, name, pars, body);
    const n = geo.drawRange.count, g = this.geometry; if (n === Infinity) return;
    g.setDrawRange(0, n); this.mesh.onBeforeShadow = () => g.setDrawRange(n, Infinity); this.mesh.onAfterShadow = () => g.setDrawRange(0, n);
  }
}
export class Puffs extends LitPool {
  // Small puffs are most of what is on screen: they get a cheaper shape and cast no shadow.
  constructor(cap, clock, fine, shadows) { super(fine ? 'fx-puffs' : 'fx-specks', cap, lump(fine), clock, PUFF_PARS, PUFF_BODY, shadows); }
  add(x, y, z, vx, vy, vz, delay, life, s0, s1, drag, lift, a, b, hot, seed) {
    const t = this.clock.value + delay, o = this.slot(t + life), d = this.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = t; d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life;
    d[o + 8] = s0; d[o + 9] = s1; d[o + 10] = drag; d[o + 11] = lift;
    d[o + 12] = a[0]; d[o + 13] = a[1]; d[o + 14] = a[2]; d[o + 15] = hot; d[o + 16] = b[0]; d[o + 17] = b[1]; d[o + 18] = b[2]; d[o + 19] = seed;
  }
}
export class Chips extends LitPool {
  constructor(cap, clock, shadows) { super('fx-chips', cap, chip(), clock, CHIP_PARS, CHIP_BODY, shadows); }
  add(x, y, z, vx, vy, vz, delay, life, sx, sy, sz, spin, c, hot, ax, ay, az, floor) {
    const t = this.clock.value + delay, o = this.slot(t + life), d = this.data;
    d[o] = x; d[o + 1] = Math.max(y, floor + 0.01); d[o + 2] = z; d[o + 3] = t; d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life;
    d[o + 8] = sx; d[o + 9] = sy; d[o + 10] = sz; d[o + 11] = spin; d[o + 12] = c[0]; d[o + 13] = c[1]; d[o + 14] = c[2]; d[o + 15] = hot;
    d[o + 16] = ax; d[o + 17] = ay; d[o + 18] = az; d[o + 19] = floor;
  }
}

// ---------- unlit sprites: glows, sparks, tracers, beams, symbols ----------
export const MODE = { still: 0, spark: 1, bolt: 2, beam: 3 };
export const SHAPE = { glow: 0, round: 1, dart: 2, star: 3, ring: 4, plus: 5, chevron: 6 };
// i0 a,birth | i1 b or velocity,life | i2 r0,r1,length (beam: fade, + toward b, - toward a),mode | i3 colour,alpha | i4 core colour,additive | i5 shape,rot,gravity,bias
const SPRITE_VERT = /* glsl */`
attribute vec4 i0, i1, i2, i3, i4, i5; uniform float uTime;
varying vec2 vP; varying float vLen; varying vec4 vCol; varying vec4 vCore; varying float vShape, vCoreW, vFade;
vec3 fly(float t) { float dr = i5.z > 0. ? .6 : 2.4; vec3 p = i0.xyz + i1.xyz * (1. - exp(-dr * t)) / dr; p.y -= i5.z * .5 * t * t; if (i5.z > 0.) p.y = max(p.y, .05); return p; }
void main() {
  float age = uTime - i0.w, k = clamp(age / i1.w, 0., 1.), live = step(0., age) * step(age, i1.w);
  float r = mix(i2.x, i2.y, 1. - pow(1. - k, 2.6)), a = i3.a;
  vec3 P, Q;
  if (i2.w < .5) { P = Q = fly(age); a *= 1. - smoothstep(.45, 1., k); }
  else if (i2.w < 1.5) { P = fly(age); Q = fly(max(0., age - i2.z)); a *= 1. - smoothstep(.7, 1., k); }
  else if (i2.w < 2.5) { vec3 d = i1.xyz - i0.xyz; float n = i2.z / max(length(d), .01), h = k * (1. + n * .6); P = i0.xyz + d * min(1., h); Q = i0.xyz + d * clamp(h - n, 0., 1.); }
  else { P = i1.xyz; Q = i0.xyz; a *= pow(1. - k, 1.4); }
  vec3 p = (viewMatrix * vec4(P, 1.)).xyz, q = (viewMatrix * vec4(Q, 1.)).xyz, ax = p - q, mid = (p + q) * .5;
  float len = length(ax); vec3 n, s;
  if (len < .02) { float c = cos(i5.y), w = sin(i5.y); n = vec3(-w, c, 0.); s = vec3(c, w, 0.); len = 0.; }
  else { n = ax / len; s = normalize(cross(n, mid)); }
  r *= live;
  vec3 v = mid + n * position.y * (len * .5 + r) + s * position.x * r;
  v *= 1. - i5.w / max(-v.z, 1.);
  vP = vec2(position.x, position.y * (len * .5 + r) / max(r, 1e-4)); vLen = len * .5 / max(r, 1e-4);
  vCol = vec4(i3.rgb, a); vCore = i4; vShape = i5.x; vCoreW = i2.w > 1.5 && i2.w < 2.5 ? .22 : .42; vFade = i2.w > 2.5 ? i2.z : 0.;
  gl_Position = projectionMatrix * vec4(v, 1.);
}`;
const SPRITE_FRAG = /* glsl */`
precision highp float;
varying vec2 vP; varying float vLen; varying vec4 vCol; varying vec4 vCore; varying float vShape, vCoreW, vFade;
void main() {
  vec2 p = vP; float a, core;
  if (vShape < 2.5) {
    float taper = vShape > 1.5 ? mix(.22, 1., clamp((p.y + vLen) / (2. * vLen + .001), 0., 1.)) : 1.;
    float d = length(vec2(p.x / taper, max(abs(p.y) - vLen, 0.)));
    if (vShape < .5) { a = max(0., 1. - d); a *= a; core = smoothstep(.35, .85, a); }
    else { float w = fwidth(d) + .02; a = 1. - smoothstep(1. - w * 1.5, 1., d); core = 1. - smoothstep(vCoreW, vCoreW + .12 + w, d); }
  } else if (vShape < 3.5) {
    float s = (atan(p.y, p.x) / 6.2831853 + .5) * 9., i = floor(s), l = length(p), w = fwidth(l) + .02;
    float m = 1. - abs(fract(s) - .5) * 2., tip = mix(.6, 1., fract(i * .618 + .2)), e = mix(.3, tip, m * m);
    a = 1. - smoothstep(e - w, e, l); core = 1. - smoothstep(e * .62 - w, e * .62, l);
  } else if (vShape < 4.5) {
    float l = length(p), w = fwidth(l) + .01; a = smoothstep(.74 - w, .74, l) * (1. - smoothstep(1. - w, 1., l)); core = smoothstep(.86, .88, l);
  } else if (vShape < 5.5) {
    vec2 q = abs(p); float d = max(min(q.x, q.y) - .3, max(q.x, q.y) - .95), w = fwidth(d) + .01; a = 1. - smoothstep(-w, w, d); core = 1. - smoothstep(-.14 - w, -.14 + w, d);
  } else {
    vec2 q = vec2(abs(p.x), p.y + abs(p.x) * .62 - .3); float d = max(abs(q.y) - .24, q.x - .88), w = fwidth(d) + .01; a = 1. - smoothstep(-w, w, d); core = 1. - smoothstep(-.12 - w, -.12 + w, d);
  }
  float along = clamp((p.y + vLen) / (2. * vLen + .001), 0., 1.);
  a *= vCol.a * (1. - abs(vFade) * (vFade > 0. ? along : 1. - along));
  if (a < .004) discard;
  gl_FragColor = vec4(mix(vCol.rgb, vCore.rgb, core) * a, a * (1. - vCore.a));
}`;
const flatMat = (clock, vertexShader, fragmentShader, extra) => new THREE.ShaderMaterial({
  uniforms: { uTime: clock }, vertexShader, fragmentShader, transparent: true, depthWrite: false, premultipliedAlpha: true, toneMapped: false, side: THREE.DoubleSide, ...extra,
});
export class Sprites extends Pool {
  constructor(cap, clock) { super('fx-sprites', cap, 6, quad(), flatMat(clock, SPRITE_VERT, SPRITE_FRAG), clock); this.mesh.renderOrder = 20; }
  add(mode, shape, x, y, z, bx, by, bz, delay, life, r0, r1, len, col, alpha, core, glow, rot = 0, gravity = 0, bias = 0) {
    const t = this.clock.value + delay, o = this.slot(t + life), d = this.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = t; d[o + 4] = bx; d[o + 5] = by; d[o + 6] = bz; d[o + 7] = life;
    d[o + 8] = r0; d[o + 9] = r1; d[o + 10] = len; d[o + 11] = mode; d[o + 12] = col[0]; d[o + 13] = col[1]; d[o + 14] = col[2]; d[o + 15] = alpha;
    d[o + 16] = core[0]; d[o + 17] = core[1]; d[o + 18] = core[2]; d[o + 19] = glow; d[o + 20] = shape; d[o + 21] = rot; d[o + 22] = gravity; d[o + 23] = bias;
    return o;
  }
}

// ---------- ground marks ----------
export const MARK = { scorch: 0, shock: 1, shadow: 2, zone: 3, reticle: 4, hex: 5, mend: 6, lock: 7, glow: 8, charge: 9 };
// i0 x,y,z,birth | i1 r0,r1,life,rot | i2 colour,alpha | i3 shape,param,spin,additive
const MARK_VERT = /* glsl */`
attribute vec4 i0, i1, i2, i3; uniform float uTime;
varying vec2 vP; varying vec4 vCol; varying float vShape, vK, vAge, vPar, vAdd, vR;
void main() {
  float age = uTime - i0.w, k = clamp(age / i1.z, 0., 1.), live = step(0., age) * step(age, i1.z);
  float r = mix(i1.x, i1.y, 1. - pow(1. - k, 3.)) * live, an = i1.w + i3.z * age, c = cos(an), s = sin(an);
  vP = position.xy; vCol = i2; vShape = i3.x; vPar = i3.y; vAdd = i3.w; vK = k; vAge = age; vR = max(r, .001);
  vec2 q = mat2(c, s, -s, c) * position.xy * r;
  vec4 v = viewMatrix * vec4(i0.x + q.x, i0.y, i0.z + q.y, 1.); v.xyz *= 1. + .14 / v.z;
  gl_Position = projectionMatrix * v;
}`;
const MARK_FRAG = /* glsl */`
precision highp float;
varying vec2 vP; varying vec4 vCol; varying float vShape, vK, vAge, vPar, vAdd, vR;
const float TAU = 6.2831853;
float hash(float n) { return fract(sin(n * 78.233 + floor(vPar + .5) * 12.9898) * 43.7585); }
float band(float d, float w, float e) { return 1. - smoothstep(w - e, w + e, abs(d)); }
// The enemy's rings carry inward teeth, so whose they are does not rest on hue.
float teeth(float l, float an, float n, float e) { float r = .77 + .36 * abs(fract(an / TAU * n) - .5); return smoothstep(r - e, r + e, l) * (1. - smoothstep(1. - e * 2., 1., l)); }
float hexd(vec2 p) { p = abs(p); return max(p.x, p.x * .5 + p.y * .8660254); }
void main() {
  vec2 p = vP; float l = length(p), e = fwidth(l) + 1e-4, an = atan(p.y, p.x), a = 0.; vec3 col = vCol.rgb;
  if (l > 1.42) discard;
  if (vShape < .5) {
    float s = (an / TAU + .5) * 13., i = floor(s), f = fract(s), r = mix(.5 + .5 * hash(i), .5 + .5 * hash(mod(i + 1., 13.)), f);
    a = (1. - smoothstep(r - e, r + e, l)) * .55 + (1. - smoothstep(r * .62 - e, r * .62 + e, l)) * .45;
    a *= 1. - smoothstep(.55, 1., vK);
  } else if (vShape < 1.5) {
    float w = vPar * (1. - vK * .8); a = smoothstep(1. - w - e, 1. - w + e, l) * (1. - smoothstep(1. - e * 2., 1., l)); a *= mix(1., .55, smoothstep(1. - w * .5, 1. - w, l)) * (1. - smoothstep(.35, 1., vK));
  } else if (vShape < 2.5) {
    a = 1. - smoothstep(vPar, 1., l); a *= smoothstep(0., .4, vK);
  } else if (vShape < 3.5) {
    float w = .055, in1 = 1. - smoothstep(.0, .12, vAge);
    a = band(l - (1. - w), w, e) * .95;
    float seg = step(.5, fract((an / TAU) * 6. + vAge * .55)); a = max(a, vPar > .5 ? teeth(l, an, 24., e) * .95 : band(l - .82, .05, e) * seg * .8);
    float fill = 1. - smoothstep(vK - e, vK + e, l); a = max(a, fill * .34); a = max(a, (1. - smoothstep(1. - e, 1., l)) * .16);
    col = mix(col, vec3(1.), in1);
  } else if (vShape < 4.5) {
    float q = abs(fract(an / TAU * 4. + .5) - .5) / 4. * TAU * l;
    a = band(l - .9, .055, e) * step(.12, q); a = max(a, band(q, .045, e) * step(.62, l) * step(l, 1.));
    float in2 = 1. - fract(vAge * abs(vPar)); if (vPar < 0.) a = max(a, teeth(l, an, 16., e)); a = max(a, band(l - in2 * .8, .035, e) * in2 * .8);
    a = max(a, (1. - smoothstep(.1 - e, .1 + e, l))); a = max(a, (1. - smoothstep(.96, .97, l)) * .15);
  } else if (vShape < 5.5) {
    float d = hexd(p); a = band(d - .8, .055, e) + (1. - smoothstep(.8, .81, d)) * vPar; a *= 1. - smoothstep(.4, 1., vK);
  } else if (vShape < 6.5) {
    float dash = smoothstep(.0, .06, abs(fract(an / TAU * 18.) - .5) - .14); a = band(l - .965, .022, e) * dash;
    float w1 = fract(vAge * .6); a = max(a, band(l - w1, .05, .05) * (1. - w1) * .5); a = max(a, (1. - smoothstep(.97, .98, l)) * .13);
    a *= smoothstep(0., .06, vK) * (1. - smoothstep(.88, 1., vK));
  } else if (vShape < 7.5) {
    float d = hexd(p) / .87, st = step(.5, fract((p.x + p.y * .6) * 2.6 - vAge * .22));
    a = band(d - .87, .1, e); col = mix(vec3(.09, .1, .1), vCol.rgb, st);
    if (d < .775) { col = vCol.rgb; a = max(a, .26); } if (d > .98) a = 0.;
    float x = min(abs(p.x * .8 - p.y), abs(p.x * .8 + p.y)) * .78; if (l < .5) { float c = band(x, .085, e); a = max(a, c * .92); col = mix(col, vec3(.09, .1, .1), c); }
    a *= smoothstep(0., .02, vK) * (1. - smoothstep(.985, 1., vK));
  } else if (vShape < 8.5) {
    a = max(0., 1. - l); a *= a * (1. - vK) * (1. - vK);
  } else {
    float w = fract(vAge * abs(vPar)), q = 1. - w; a = band(l - q, .04 + .05 * w, e) * w; if (vPar < 0.) a = max(a, teeth(l, an, 16., e)); a = max(a, band(l - .97, .025, e)); a = max(a, (1. - smoothstep(.97, .98, l)) * .16);
  }
  a *= vCol.a;
  if (a < .004) discard;
  gl_FragColor = vec4(col * a, a * (1. - vAdd));
}`;
export class Marks extends Pool {
  constructor(cap, clock) {
    super('fx-marks', cap, 4, quad(), flatMat(clock, MARK_VERT, MARK_FRAG, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), clock);
    this.mesh.renderOrder = 4;
  }
  add(shape, x, z, delay, life, r0, r1, col, alpha, { par = 0, spin = 0, rot = 0, glow = 0, y = 0.05 } = NONE) {
    const t = this.clock.value + delay, o = this.slot(t + life), d = this.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = t; d[o + 4] = r0; d[o + 5] = r1; d[o + 6] = life; d[o + 7] = rot;
    d[o + 8] = col[0]; d[o + 9] = col[1]; d[o + 10] = col[2]; d[o + 11] = alpha; d[o + 12] = shape; d[o + 13] = par; d[o + 14] = spin; d[o + 15] = glow;
    return o;
  }
}
const NONE = {};
