// Everything drawn on top of the diorama to make the battle readable, in two instanced batches:
//   Ground: flat signed-distance shapes lying on the board (rings, hexes, routes, plates).
//   Tags:   screen-sized sprites floating over units (health bars, chevrons, status and matchup marks).
import * as THREE from '../../vendor/three.module.min.js';
import { X, Z, HEX_R, WITHIN, dist, cellFromWorld, CELLS } from '../sim/hex.js';
import { UNITS, RULES, versus } from '../sim/data.js';
import { clash } from '../sim/matchup.js';

const col = (hex, a = 1) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, a];
const OURS = col(0x2f8bff), OURS_HI = col(0xbfdcff), THEIRS = col(0xf03c1e), THEIRS_HI = col(0xffb7a6);
const BAR = [col(0x3a93ff), col(0xe8321a)]; // apart in brightness too, for greyscale and colour-blind eyes
const CREAM = col(0xfff6dd), BRASS = col(0xffc23a), BAD = col(0xe23b2e), NONE = col(0xf4ecd6);
const SIDE = [OURS, THEIRS], SIDE_HI = [OURS_HI, THEIRS_HI];
const S = { ring: 0, foe: 1, hex: 2, dash: 3, reticle: 4, arc: 5, blob: 6, pin: 7, arrow: 8, hatch: 9, edge: 10, disc: 11 };
const T = { bar: 0, icon: 1 };
const ICON = { rank1: 0, rank2: 1, stun: 2, rush: 3, shield: 4, good: 5, bad: 6, cannot: 7, target: 8, deny: 9, key: 10, swap: 11 };
const APO = 1; // hex centre to edge midpoint

class Batch {
  constructor(scene, name, cap, attrs, material, order) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.cap = cap; this.n = 0; this.a = {};
    for (const [k, size] of attrs) { const b = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); this.a[k] = b; }
    g.instanceCount = 0; this.geo = g; this.up = Object.values(this.a).map((a) => ({ a, r: { start: 0, count: 0 } }));
    this.mesh = new THREE.Mesh(g, material); this.mesh.name = name; this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.matrixAutoUpdate = false;
    scene.add(this.mesh);
  }
  put(k, x, y, z, w) { const a = this.a[k], o = this.n * a.itemSize, d = a.array; d[o] = x; d[o + 1] = y; if (a.itemSize > 2) d[o + 2] = z; if (a.itemSize > 3) d[o + 3] = w; }
  end() {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) for (const { a, r } of this.up) { r.count = this.n * a.itemSize; a.updateRanges.length = 0; a.updateRanges.push(r); a.needsUpdate = true; }
  }
  dispose() { this.geo.dispose(); this.mesh.material.dispose(); this.mesh.removeFromParent(); }
}

const GROUND_V = `attribute vec3 iPos; attribute vec4 iRot; attribute vec4 iCol; attribute vec4 iData;
varying vec2 vP; varying vec4 vCol; varying vec4 vD; varying vec2 vH; uniform float uLift;
void main() { vH = iRot.zw; vP = position.xy * iRot.zw; vCol = iCol; vD = iData;
  vec2 r = vec2(vP.x * iRot.x - vP.y * iRot.y, vP.x * iRot.y + vP.y * iRot.x);
  gl_Position = projectionMatrix * viewMatrix * vec4(iPos.x + r.x, iPos.y, iPos.z + r.y, 1.0);
  gl_Position.z -= uLift * gl_Position.w; }`;
const GROUND_F = `precision highp float; varying vec2 vP; varying vec4 vCol; varying vec4 vD; varying vec2 vH; uniform float uT, uFade;
const vec3 INK = vec3(0.07, 0.10, 0.12);
float hexD(vec2 p, float a) { p = abs(p); return max(p.x, p.x * 0.5 + p.y * 0.8660254) - a; }
float seg(vec2 p, float h) { p.x = max(abs(p.x) - h, 0.0); return length(p); }
void main() {
  int k = int(vD.x + 0.5); float a = vD.y, b = vD.z, c = vD.w, aa = fwidth(vP.x) + fwidth(vP.y); aa = max(aa * 0.6, 1e-4);
  float d = 1.0, fill = 0.0, halo = 1.0, ink = 0.0; vec2 p = vP;
  if (k == ${S.ring}) { float r = length(p); d = abs(r - a) - b; if (c > 0.5) { float t = fract(atan(p.y, p.x) / 6.2831853 * c + uT * 0.12 * c / 6.0); d = max(d, (abs(t - 0.5) - 0.3) * 6.2831853 / c * r); } }
  else if (k == ${S.hex}) { float h = hexD(p, a); d = abs(h + b) - b; fill = c * (1.0 - smoothstep(-aa, aa, h)); halo = 0.6; }
  else if (k == ${S.dash}) { float x = fract((p.x + vH.x + a - uT * 1.1) / 0.5) * 0.5 - 0.25; d = seg(vec2(x, p.y), 0.09) - b; d = max(d, abs(p.x) - vH.x); }
  else if (k == ${S.reticle}) { float s = 1.0 + 0.07 * sin(uT * 5.0); vec2 q = abs(p) / s; if (q.y > q.x) q = q.yx; float inn = a * 0.62; d = max((inn - q.x) * 0.8, max(q.y * 1.6 - (q.x - inn) , q.x - a)); d = min(d, max(abs(length(p) / s - a * 0.86) - b, 0.24 * a - q.y)); }
  else if (k == ${S.arc}) { float r = length(p), t = fract(atan(p.x, -p.y) / 6.2831853 + 1.0); d = abs(r - a) - b; ink = 0.72 * (1.0 - smoothstep(-aa, aa, d)); d = max(d + 0.012, (t - c) * 6.2831853 * r); }
  else if (k == ${S.blob}) { float r = length(p) / a; gl_FragColor = vec4(vCol.rgb, uFade * vCol.a * pow(max(0.0, 1.0 - r), b)); if (gl_FragColor.a < 0.004) discard; return; }
  else if (k == ${S.pin}) { float r = length(p), t = fract(uT * 0.9); d = min(r - a * 0.3, abs(r - a * 0.72) - b); fill = 0.5 * (1.0 - t) * (1.0 - smoothstep(b * 0.7, b * 0.7 + aa, abs(r - a * (0.72 + t * 0.5)))); }
  else if (k == ${S.arrow}) { d = max(abs(p.y) * 0.8 + p.x * 0.6 - a * 0.6, -p.x - a * 0.55 + abs(p.y) * 0.45); }
  else if (k == ${S.hatch}) { float h = hexD(p, a); d = abs(h + b) - b; float t = abs(fract((p.x + p.y) * 1.9 - uT * 0.25) - 0.5); fill = c * smoothstep(0.23, 0.27, t) * (1.0 - smoothstep(-aa, aa, h)); halo = 0.6; }
  else if (k == ${S.edge}) { d = seg(p, vH.x - b) - b; }
  else if (k == ${S.foe}) { vec2 q = abs(p); float s = (q.x + q.y - a) * 0.7071; d = abs(s + b) - b; ink = c * (1.0 - smoothstep(-aa, aa, s)); }
  else if (k == ${S.disc}) { d = length(p) - a; halo = 0.7; }
  float line = 1.0 - smoothstep(-aa, aa, d), h2 = halo * 0.5 * (1.0 - smoothstep(0.0, 0.085, d));
  float al = max(max(line, fill), max(h2 * (1.0 - fill), ink));
  if (al < 0.004) discard;
  gl_FragColor = vec4(mix(INK, vCol.rgb, max(line, fill) / al), al * vCol.a * uFade);
}`;

const TAG_V = `attribute vec3 iPos; attribute vec4 iRect; attribute vec4 iCol; attribute vec4 iData; attribute vec3 iMore;
varying vec2 vP; varying vec2 vH; varying vec4 vCol; varying vec4 vD; varying vec3 vM; uniform vec2 uView;
void main() { vH = iRect.zw; vP = position.xy * iRect.zw; vCol = iCol; vD = iData; vM = iMore;
  gl_Position = projectionMatrix * viewMatrix * vec4(iPos, 1.0);
  gl_Position.xy += (iRect.xy + vP) / uView * 2.0 * gl_Position.w; }`;
// Bars: ours have round ends, theirs come to a point. vD = kind, hp, trailing hp, segments. vM = side, selected, low.
const TAG_F = `precision highp float; varying vec2 vP; varying vec2 vH; varying vec4 vCol; varying vec4 vD; varying vec3 vM; uniform sampler2D uAtlas; uniform float uT, uFade;
void main() {
  if (vD.x > 0.5) { vec2 uv = (vP / vH * 0.5 + 0.5); uv = (uv + vec2(mod(vD.y, 4.0), 2.0 - floor(vD.y / 4.0))) / vec2(4.0, 3.0); vec4 t = texture2D(uAtlas, uv); if (t.a < 0.01) discard; gl_FragColor = vec4(t.rgb, t.a * vCol.a * uFade); return; }
  float aa = fwidth(vP.x) * 0.75, pad = 2.0; vec2 h = vH - pad; vec2 p = vP;
  float r = h.y, d;
  if (vM.x < 0.5) { d = length(vec2(max(abs(p.x) - h.x + r, 0.0), p.y)) - r; }
  else { d = max(abs(p.y) - r, (abs(p.x) - h.x + abs(p.y) * 0.95) * 0.725); }
  float rim = 1.0 - smoothstep(-aa, aa, d - 1.4), body = 1.0 - smoothstep(-aa, aa, d + 0.4);
  if (rim < 0.01) discard;
  float u = (p.x + h.x) / (2.0 * h.x), px = 1.0 / (2.0 * h.x);
  vec3 ink = vec3(0.055, 0.075, 0.085);
  vec3 c = mix(ink, vec3(0.20, 0.235, 0.25), 0.75);
  vec3 f = mix(vCol.rgb, vec3(1.0), smoothstep(-0.1, 0.35, p.y / r) * (vM.x < 0.5 ? 0.42 : 0.16));
  f = mix(f, vec3(1.0), vM.z * (0.25 + 0.25 * sin(uT * 9.0)));
  c = mix(c, vec3(1.0, 0.93, 0.72), step(u, vD.z));
  c = mix(c, f, 1.0 - smoothstep(vD.y - px * 0.5, vD.y + px * 0.5, u));
  float s = abs(fract(u * vD.w + 0.5) - 0.5) / vD.w * 2.0 * h.x;
  if (u * vD.w > 0.5 && u * vD.w < vD.w - 0.5) c = mix(c, ink, 1.0 - smoothstep(0.45, 0.45 + aa * 1.5, s));
  vec3 edge = mix(ink, vec3(1.0, 0.98, 0.9), vM.y);
  gl_FragColor = vec4(mix(edge, c, body), rim * vCol.a * uFade);
}`;

function atlas() {
  const n = 96, cv = document.createElement('canvas'); cv.width = n * 4; cv.height = n * 3;
  const g = cv.getContext('2d'); g.lineJoin = 'round'; g.lineCap = 'round';
  const at = (i, fn) => { g.save(); g.translate((i % 4) * n + n / 2, Math.floor(i / 4) * n + n / 2); fn(); g.restore(); };
  const path = (pts, close = true) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); };
  const inked = (fill, w = 10) => { g.lineWidth = w; g.strokeStyle = '#10181b'; g.stroke(); g.fillStyle = fill; g.fill(); };
  const chev = (y) => { path([[-28, y + 14], [0, y - 10], [28, y + 14], [28, y + 28], [0, y + 6], [-28, y + 28]]); inked('#ffc83f', 11); };
  at(ICON.rank1, () => chev(-8));
  at(ICON.rank2, () => { chev(4); chev(-22); });
  at(ICON.stun, () => { path([[8, -38], [-24, 6], [-4, 6], [-10, 38], [24, -8], [4, -8]]); inked('#8feaff', 12); });
  at(ICON.rush, () => { for (const x of [-22, 6]) { path([[x - 6, -26], [x + 18, 0], [x - 6, 26], [x - 6, 8], [x + 1, 0], [x - 6, -8]]); inked('#ffe07a', 11); } });
  at(ICON.shield, () => { path([[0, -34], [28, -24], [25, 8], [0, 34], [-25, 8], [-28, -24]]); inked('#a8ecff', 11); });
  at(ICON.good, () => { g.beginPath(); g.arc(0, 0, 37, 0, 7); g.fillStyle = '#ffffff'; g.fill(); g.beginPath(); g.arc(0, 0, 31, 0, 7); g.fillStyle = '#169a52'; g.fill(); path([[-15, 1], [-4, 13], [17, -12]], false); g.lineWidth = 11; g.strokeStyle = '#ffffff'; g.stroke(); });
  at(ICON.bad, () => { path([[-37, -26], [37, -26], [0, 38]]); g.lineWidth = 14; g.strokeStyle = '#ffffff'; g.stroke(); g.fillStyle = '#ffffff'; g.fill(); path([[-34, -24], [34, -24], [0, 34]]); g.lineWidth = 3; g.strokeStyle = '#c91f17'; g.stroke(); g.fillStyle = '#d8261c'; g.fill(); g.lineWidth = 10; g.strokeStyle = '#ffffff'; path([[0, -13], [0, 4]], false); g.stroke(); g.beginPath(); g.arc(0, 18, 5.6, 0, 7); g.fillStyle = '#ffffff'; g.fill(); });
  at(ICON.cannot, () => { g.beginPath(); g.arc(0, 0, 37, 0, 7); g.fillStyle = '#ffffff'; g.fill(); g.beginPath(); g.arc(0, 0, 24, 0, 7); g.lineWidth = 11; g.strokeStyle = '#4b5459'; g.stroke(); path([[-16, 16], [16, -16]], false); g.stroke(); });
  const coin = () => { g.beginPath(); g.arc(0, 0, 40, 0, 7); g.fillStyle = '#10181b'; g.fill(); g.beginPath(); g.arc(0, 0, 35, 0, 7); g.fillStyle = '#ffffff'; g.fill(); g.beginPath(); g.arc(0, 0, 30, 0, 7); g.fillStyle = '#1a66d8'; g.fill(); g.strokeStyle = g.fillStyle = '#ffffff'; };
  at(ICON.key, () => { coin(); g.rotate(-0.7); g.lineWidth = 8; g.beginPath(); g.arc(-11, 0, 8.5, 0, 7); g.stroke(); path([[-2, 0], [23, 0], [23, 10]], false); g.stroke(); path([[12, 0], [12, 9]], false); g.stroke(); });
  at(ICON.swap, () => { coin(); g.lineWidth = 7; for (const s of [1, -1]) { path([[-17 * s, -8 * s], [8 * s, -8 * s]], false); g.stroke(); path([[6 * s, -20 * s], [21 * s, -8 * s], [6 * s, 4 * s]]); g.fill(); } });
  for (const [i, tint] of [[ICON.target, '#ffc83f'], [ICON.deny, '#ff5a48']]) at(i, () => {
    for (const [w, c] of [[14, '#10181b'], [6, tint]]) {
      g.lineWidth = w; g.strokeStyle = g.fillStyle = c;
      for (let i = 0; i < 4; i++) { g.save(); g.rotate((i * Math.PI) / 2); g.beginPath(); g.arc(0, 0, 32, 0.32, 1.25); g.stroke(); path([[42, -7], [42, 7], [26, 0]]); if (w > 10) { g.lineWidth = 8; g.stroke(); } g.fill(); g.restore(); }
    }
  });
  const t = new THREE.CanvasTexture(cv); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 2;
  return t;
}

// What the selection makes of an enemy: 1 good, -1 bad, 2 cannot hit it at all, 0 even.
export function matchup(sim, ids, v) {
  let n = 0, able = 0, sum = 0;
  for (const id of ids) {
    const a = sim.unit(id)?.type; if (!a) continue;
    n++; if (!versus(a, v.type)) continue;
    able++; sum += clash(a, v.type);
  }
  if (!n) return 0;
  if (!able) return 2;
  return sum > n / 2 ? 1 : sum < -n / 2 ? -1 : 0;
}

const NOWHERE = [], EDGES = new Map(); // outline of "every cell within range": x, z, angle, x, z, angle, ...
function rangeEdges(cell, r) {
  const key = cell * 8 + r; let l = EDGES.get(key); if (l) return l;
  l = [];
  const inside = new Set(WITHIN[r][cell]);
  for (const c of inside) for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3, n = cellFromWorld(X[c] + Math.cos(a) * 2, Z[c] + Math.sin(a) * 2, 0.5);
    if (n < 0 || !inside.has(n)) l.push(X[c] + Math.cos(a) * APO, Z[c] + Math.sin(a) * APO, a + Math.PI / 2);
  }
  EDGES.set(key, l); return l;
}

export class Overlay {
  constructor(scene) {
    this.u = { uT: { value: 0 }, uFade: { value: 1 }, uLift: { value: 0.0012 }, uView: { value: new THREE.Vector2(1, 1) }, uAtlas: { value: atlas() } };
    const base = { uniforms: this.u, transparent: true, depthWrite: false, toneMapped: false };
    this.g = new Batch(scene, 'ground-marks', 900, [['iPos', 3], ['iRot', 4], ['iCol', 4], ['iData', 4]], new THREE.ShaderMaterial({ ...base, vertexShader: GROUND_V, fragmentShader: GROUND_F, side: THREE.DoubleSide }), 5);
    this.t = new Batch(scene, 'tags', 240, [['iPos', 3], ['iRect', 4], ['iCol', 4], ['iData', 4], ['iMore', 3]], new THREE.ShaderMaterial({ ...base, vertexShader: TAG_V, fragmentShader: TAG_F, depthTest: false }), 30);
    this.paths = new Map(); this.aimed = new Set(); this.air = new Set(); this.gnd = new Set(); this.badges = []; this.posts = []; // posts: for every key with someone on it, that unit's id * 2, plus 1 if the key is theirs
  }
  // A badge that pops up over a hex and drifts off.
  badge(name, cell) { this.badges.push({ icon: ICON[name], cell, t: 0 }); }
  reset() { this.paths.clear(); this.badges.length = 0; this.g.n = this.t.n = 0; this.u.uFade.value = 1; }

  mark(shape, x, z, ang, hw, hh, c, alpha, a, b, k, y = 0.03) {
    const g = this.g; if (g.n >= g.cap) return;
    g.put('iPos', x, y, z); g.put('iRot', Math.cos(ang), Math.sin(ang), hw, hh); g.put('iCol', c[0], c[1], c[2], alpha); g.put('iData', shape, a, b, k); g.n++;
  }
  ring(shape, x, z, r, w, c, alpha = 1, k = 0, ang = 0, y) { this.mark(shape, x, z, ang, r + w + 0.14, r + w + 0.14, c, alpha, r, w, k, y); }
  hex(cell, c, alpha, fill = 0.25, w = 0.055, inset = 0.05, hatch = false) { this.mark(hatch ? S.hatch : S.hex, X[cell], Z[cell], 0, 1.05, HEX_R + 0.05, c, alpha, APO - inset, w, fill, 0.02); }
  line(x0, z0, x1, z1, c, alpha, w, phase = 0) { const l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.02) return 0; this.mark(S.dash, (x0 + x1) / 2, (z0 + z1) / 2, Math.atan2(z1 - z0, x1 - x0), l / 2, w + 0.1, c, alpha, phase, w, 0, 0.025); return l; }
  outline(cell, r, w, c, alpha) { const l = rangeEdges(cell, r); for (let i = 0; i < l.length; i += 3) this.mark(S.edge, l[i], l[i + 1], l[i + 2], HEX_R / 2 + w, w + 0.1, c, alpha, 0, w, 0, 0.02); }
  tag(x, y, z, ox, oy, hw, hh, c, alpha, d0, d1, d2, d3, side = 0, on = 0, low = 0) {
    const t = this.t; if (t.n >= t.cap) return;
    t.put('iPos', x, y, z); t.put('iRect', ox, oy, hw, hh); t.put('iCol', c[0], c[1], c[2], alpha); t.put('iData', d0, d1, d2, d3); t.put('iMore', side, on, low); t.n++;
  }
  icon(x, y, z, ox, oy, r, i, alpha = 1) { this.tag(x, y, z, ox, oy, r, r, CREAM, alpha, T.icon, i, 0, 0); }

  // Route from where the unit is drawn to the cell it is heading for; worked out again only when its step or order changes,
  // and for a few units a frame, so ordering a whole army costs no hitch. Until its turn comes a unit keeps the route it had.
  route(sim, u, cell) {
    const key = u.from * 40000 + (u.to + 1) * 200 + cell; let p = this.paths.get(u.id);
    if (p?.key !== key && this.quota > 0) { this.quota--; p = { key, cell, cells: sim.pathTo(u, cell) }; this.paths.set(u.id, p); }
    return p?.cell === cell ? p.cells : NOWHERE;
  }
  trail(rec, u, cells, c, alpha, w = 0.05) {
    let x = rec.x, z = rec.z, ph = 0;
    for (let i = u.to >= 0 ? -1 : 0; i < cells.length; i++) { const q = i < 0 ? u.to : cells[i]; ph += this.line(x, z, X[q], Z[q], c, alpha, w, ph); x = X[q]; z = Z[q]; }
  }

  // v: {sim, ui, units: Map id -> drawn record, t, dt, px (css px per world unit), w, h, calm}
  update(v) {
    const { sim, ui, units, t, dt } = v, s = sim.s, sel = ui.selection, map = sim.map;
    this.u.uT.value = t; this.u.uView.value.set(v.w, v.h);
    this.g.n = this.t.n = 0; this.quota = 3;
    // Once the match is decided the picture belongs to the explosion.
    if (s.over) { const f = this.u.uFade; f.value = Math.max(0, f.value - dt / 0.35); if (!f.value) { this.g.end(); this.t.end(); return; } }
    const px = v.px, hexPx = px * 2, k = Math.min(1.25, Math.max(0.82, hexPx / 54));
    const beat = 0.5 + 0.5 * Math.sin(t * 4.2), mine = map.theme === 'tundra' ? OURS : OURS_HI; // a pale ring is lost on snow

    // Keys: the holder's colour round the rim, round for ours and pointed for theirs, plus the turning arc.
    // A unit on a plate in its own colour would vanish, so it gets a pale disc to stand on and the rim says whose key it is.
    const posts = this.posts; posts.length = 0;
    for (const q of s.keys) {
      const x = X[q.cell], z = Z[q.cell], o = q.owner, w = sim.unit(sim.occ[0][q.cell]), man = !!w && (w.to < 0 || (w.to === q.cell ? w.p > 0.45 : w.p < 0.55));
      if (man) posts.push(w.id * 2 + (o === 1 ? 1 : 0));
      if (man) this.ring(S.disc, x, z, 0.7, 0, CREAM, 0.8, 0, 0, 0.075);
      if (q.jam > 0) this.hex(q.cell, BRASS, 0.75, 0.45, 0.05, 0.05, true);
      else if (o < 0) this.hex(q.cell, NONE, 0.8, 0, 0.035);
      else {
        this.hex(q.cell, SIDE[o], 1, man ? 0 : 0.26, man ? 0.1 : 0.075);
        if (o) for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + Math.PI / 6; this.mark(S.arrow, x + Math.cos(a) * 0.95, z + Math.sin(a) * 0.95, a + Math.PI, 0.3, 0.3, THEIRS_HI, 0.95, 0.17, 0, 0, 0.03); }
        else for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + Math.PI / 6; this.mark(S.ring, x + Math.cos(a) * 0.95, z + Math.sin(a) * 0.95, 0, 0.2, 0.2, OURS_HI, 0.95, 0.03, 0.055, 0, 0.03); }
      }
      if (q.turn > 0 && q.turner >= 0) this.mark(S.arc, x, z, v.spin, 1.02, 1.02, SIDE[q.turner], 1, 0.86, 0.11, q.turn, 0.08);
    }

    // Standing area highlights.
    if (ui.hint?.cells) for (const c of ui.hint.cells) { this.hex(c, BRASS, 0.75 + 0.25 * beat, 0.16 + 0.2 * beat, 0.08); this.ring(S.ring, X[c], Z[c], 0.35 + 0.5 * ((t * 0.8) % 1), 0.03, BRASS, 1 - ((t * 0.8) % 1)); }
    if (ui.ability && ui.ability.cell >= 0) {
      const a = ui.ability, c = a.ok ? CREAM : BAD;
      for (const q of WITHIN[a.radius][a.cell]) this.hex(q, a.ok ? OURS : BAD, 0.95, a.ok ? 0.3 : 0.42, 0.03, 0.07, !a.ok);
      this.outline(a.cell, a.radius, 0.06, c, 1);
      this.ring(S.reticle, X[a.cell], Z[a.cell], 0.5, 0.035, c, 1, 0, 0, 0.06);
    }
    const due = s.sides[0].queue; // the hex a lined-up card has been promised to, in the brass of its frame
    if (due && due.to >= 0 && !ui.deploy) { this.hex(due.to, BRASS, 0.95, 0.16, 0.06, 0.12); this.ring(S.pin, X[due.to], Z[due.to], 0.5, 0.045, CREAM, 0.9, 0, 0, 0.05); }
    if (ui.deploy && ui.deploy.cell >= 0) {
      const d = ui.deploy, b = map.bases[0];
      this.hex(d.cell, OURS, 1, 0.34, 0.07);
      this.line(X[b], Z[b], X[d.cell], Z[d.cell], OURS_HI, 0.9, 0.055);
      this.ring(S.pin, X[d.cell], Z[d.cell], 0.6, 0.05, CREAM, 1, 0, 0, 0.05);
    }

    // Orders of whatever is selected, and the preview of a drag in progress.
    const single = sel.size === 1 ? sim.unit(sel.values().next().value) : null;
    if (single) {
      const d = UNITS[single.type];
      if (d.range > 0) this.outline(single.cell, d.range, 0.042, OURS, 0.95);
      if (d.minRange > 1) this.outline(single.cell, d.minRange - 1, 0.042, BAD, 0.9);
    }
    const p = ui.preview, aimed = this.aimed; aimed.clear();
    if (p) {
      const tgt = p.target === 'base' ? null : p.target ? units.get(p.target) : null;
      const x1 = tgt ? tgt.x : X[p.cell], z1 = tgt ? tgt.z : Z[p.cell], c = p.ok === false ? BAD : p.target ? BRASS : CREAM;
      if (p.cell >= 0 || tgt) {
        for (const id of p.ids) { const r = units.get(id); if (r) this.line(r.x, r.z, x1, z1, c, 0.95, 0.06); }
        if (p.target) {
          this._aim(x1, tgt ? tgt.y : 0.6, z1, p.target === 'base' ? 1.3 : 1, hexPx, t, 1, p.ok === false);
          if (tgt && tgt.y < 1 && p.ok !== false && this._isKey(s, p.cell) && this._walks(sim, p.ids)) this._take(p.cell, v.spin, hexPx, t);
        } else if (this._relieves(sim, p)) { this.hex(p.cell, OURS, 1, 0.3, 0.08); this.icon(x1, 0.4, z1, 0, -hexPx * 0.42, hexPx * 0.26, ICON.swap); }
        else if (p.ids.length > 1) this._spots(sim, p, x1, z1);
        else { this.hex(p.cell, OURS, 1, 0.3, 0.06); this.ring(S.pin, x1, z1, 0.6, 0.05, CREAM, 1, 0, 0, 0.05); }
      }
    } else for (const id of sel) {
      const u = sim.unit(id), r = units.get(id); if (!u || !r) continue;
      const o = u.order;
      if (o.k === 'move' && (u.to >= 0 || u.from !== o.cell)) {
        this.trail(r, u, this.route(sim, u, o.cell), OURS, 0.95, 0.06);
        this.ring(S.pin, X[o.cell], Z[o.cell], 0.55, 0.06, OURS, 1, 0, 0, 0.05);
      } else if (o.k === 'attack') {
        const e = o.id === 'base' ? null : units.get(o.id), b = map.bases[1], x = e ? e.x : X[b], z = e ? e.z : Z[b];
        if (e || o.id === 'base') { this.line(r.x, r.z, x, z, BRASS, 0.7, 0.045); if (!aimed.has(o.id)) { aimed.add(o.id); this._aim(x, e ? e.y : 0.6, z, e ? 0.92 : 1.25, hexPx, t, 0.95); if (o.take >= 0) this._take(o.take, v.spin, hexPx, t); } }
      }
    }

    // Units: ground ring, then bar and marks.
    for (const u of s.units) {
      const r = units.get(u.id); if (!r) continue;
      const own = u.side === 0, on = sel.has(u.id), d = UNITS[u.type], air = r.y > 0.5, fade = r.show;
      if (on) {
        const pop = 1 + 0.28 * Math.max(0, 1 - (r.selT += dt) / 0.22);
        this.ring(S.ring, r.x, r.z, 0.84 * pop, 0.062, CREAM, fade, 0, 0, 0.055);
        this.ring(S.ring, r.x, r.z, 0.74 * pop, 0.05, OURS, fade, 0, 0, 0.05);
      } else {
        r.selT = 0;
        if (own) this.ring(S.ring, r.x, r.z, 0.76, 0.036, mine, 0.85 * fade);
        else if (!posts.includes(u.id * 2 + 1)) this.ring(S.foe, r.x, r.z, 1.0, 0.032, THEIRS, 0.9 * fade, posts.includes(u.id * 2) ? 0 : 0.5);
      }
      if (air) this.ring(S.blob, r.x, r.z, 0.62, 0.9, SIDE[u.side], 0.55 * fade);
      if (d.aura && u.stun <= 0 && (own ? on : sel.size)) this.outline(u.cell, d.aura, 0.028, SIDE_HI[u.side], 0.55);

      const frac = u.hp / u.maxHp; if (r.hp < 0) r.hp = r.ghost = frac;
      r.hp += (frac - r.hp) * Math.min(1, dt * 18);
      if (frac < r.ghost) { r.lag -= dt; if (r.lag <= 0) r.ghost = Math.max(frac, r.ghost - dt * 0.9); } else { r.ghost = frac; r.lag = 0.3; }
      if (d.civilian && frac > 0.995 && !on) continue;
      const seg = Math.max(2, Math.min(8, Math.round(u.maxHp / 145))), bw = (9.5 + Math.min(17, u.maxHp / 44) * 0.62) * k, bh = 3.1 * k + 2, by = r.height, x = r.x, z = r.z; // height is measured from the ground, in the air too
      this.tag(x, by, z, 0, 0, bw + 2, bh, BAR[u.side], fade, T.bar, r.hp, r.ghost, seg, u.side, on ? 1 : 0, frac < 0.3 ? 1 : 0);
      if (u.rank) this.icon(x, by, z, -bw - 5.5 * k, 0.5 * k, 7 * k, u.rank > 1 ? ICON.rank2 : ICON.rank1, fade);
      let ix = bw + 6 * k;
      if (u.stun > 0) { this.icon(x, by, z, ix, 0, 7.5 * k, ICON.stun, fade); ix += 12 * k; }
      if (s.sides[u.side].overdrive > 0) { this.icon(x, by, z, ix, 0, 7 * k, ICON.rush, fade); ix += 12 * k; }
      if (r.shield) this.icon(x, by, z, ix, 0, 6 * k, ICON.shield, fade);
      if (!own && sel.size) {
        r.matchT -= dt; if (r.matchT <= 0 || r.matchN !== sel.size) { r.match = matchup(sim, sel, u); r.matchT = 0.25; r.matchN = sel.size; }
        if (r.match) this.icon(x, by, z, 0, 12.5 * k, 9.5 * k, r.match === 1 ? ICON.good : r.match === 2 ? ICON.cannot : ICON.bad, fade);
      } else r.matchT = 0;
    }

    // Bases: two halves, because two missiles end it. Rising structures get a brass bar.
    for (let side = 0; side < 2; side++) {
      const sd = s.sides[side], b = map.bases[side], B = v.bases[side], f = sd.baseHp / sd.baseMax;
      B.hp += (f - B.hp) * Math.min(1, dt * 8);
      if (f < B.ghost) { B.lag -= dt; if (B.lag <= 0) B.ghost = Math.max(f, B.ghost - dt * 0.5); } else { B.ghost = f; B.lag = 0.6; }
      this.tag(X[b], B.height, Z[b], 0, 0, 34 * k + 2, 4.4 * k + 2, BAR[side], 1, T.bar, B.hp, B.ghost, 2, side, 0, f < 0.3 ? 1 : 0);
      for (const q of B.rising) this.tag(q.x, q.top, q.z, 0, 0, 15 * k + 2, 2.6 * k + 2, BRASS, 1, T.bar, q.p, q.p, 1, 0);
    }
    for (let i = this.badges.length - 1; i >= 0; i--) {
      const b = this.badges[i], a = (b.t += dt) / 1.1; if (a >= 1) { this.badges.splice(i, 1); continue; }
      const pop = Math.min(1, a * 6); this.icon(X[b.cell], 0.5, Z[b.cell], 0, hexPx * (0.45 + 0.4 * a), hexPx * 0.27 * (pop + 0.5 * pop * (1 - pop)), b.icon, Math.min(1, (1 - a) * 4));
    }
    this.g.end(); this.t.end();
  }
  _aim(x, y, z, k, hexPx, t, alpha, no = false) { const r = hexPx * 0.62 * k * (1 + 0.05 * Math.sin(t * 6)); this.icon(x, y + 0.3, z, 0, 0, r, no ? ICON.deny : ICON.target, alpha); }
  // An enemy standing on a key: first the reticle, then the key goes round for us.
  _take(cell, spin, hexPx, t) {
    const x = X[cell], z = Z[cell], turn = Math.min(1, (t * 0.75) % 1.3);
    this.hex(cell, OURS, 1, 0, 0.07, -0.05);
    this.mark(S.arc, x, z, spin, 1.02, 1.02, OURS, 0.95, 0.88, 0.075, turn, 0.09);
    this.icon(x, 0, z, 0, -hexPx * 0.5, hexPx * 0.25, ICON.key);
  }
  _isKey(s, cell) { for (const k of s.keys) if (k.cell === cell) return true; return false; }
  _walks(sim, ids) { for (const id of ids) { const u = sim.unit(id); if (u && UNITS[u.type].layer !== 'air') return true; } return false; }
  // One unit sent to a key our own guard is holding swaps with it.
  _relieves(sim, p) {
    if (p.ids.length !== 1 || !this._isKey(sim.s, p.cell) || !this._walks(sim, p.ids)) return false;
    const g = sim.unit(sim.occ[0][p.cell]); return !!g && g.side === 0 && g.to < 0 && g.id !== p.ids[0];
  }
  // Where each unit of a group would end up, mirroring how the sim spreads a group order.
  _spots(sim, p) {
    const { air, gnd } = this; air.clear(); gnd.clear();
    this.hex(p.cell, OURS, 1, 0.3, 0.06);
    for (const id of p.ids) {
      const u = sim.unit(id); if (!u) continue;
      const fly = UNITS[u.type].layer === 'air', used = fly ? air : gnd;
      for (const c of WITHIN[3][p.cell]) if (!used.has(c) && sim.passable(c, fly ? 1 : 0)) { used.add(c); break; }
    }
    for (const c of gnd) this.ring(S.pin, X[c], Z[c], 0.5, 0.045, CREAM, 1, 0, 0, 0.05);
    for (const c of air) if (!gnd.has(c)) this.ring(S.pin, X[c], Z[c], 0.5, 0.045, OURS_HI, 1, 0, 0, 0.05);
  }
  dispose() { this.u.uAtlas.value.dispose(); this.g.dispose(); this.t.dispose(); }
}
