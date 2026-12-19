/* cloth.js: everything on screen is fabric. Felt pieces with stitched edges, printed cottons, wool, yarn, embroidery, woven tape.
   All of it is made here, in code, once, into small offscreen canvases that the game then moves about.
   Nothing in this file knows about the game. */
'use strict';
const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, inv = (a, b, v) => clamp((v - a) / (b - a));
const ease = { out: t => 1 - Math.pow(1 - clamp(t), 3), in: t => Math.pow(clamp(t), 3), io: t => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }, back: t => { t = clamp(t); const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); } };
function rng(seed) { let s = (seed >>> 0) || 1; const f = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.range = (a, b) => a + (b - a) * f(); f.int = (a, b) => Math.floor(a + (b - a + 1) * f()); f.pick = a => a[Math.floor(f() * a.length)]; return f; }
function mix(hex, to, k) { const p = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)], a = p(hex), b = p(to); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * k).toString(16).padStart(2, '0')).join(''); }
const dark = (h, k = .3) => mix(h, '#1a1024', k), light = (h, k = .3) => mix(h, '#fff6e4', k);
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const CREAM = '#f4ebdb', INKY = 'rgba(22,8,34,'; // the one shadow colour

// ---- shapes. Every shape is a dense ring of points, so it can be inset for stitching
function smooth(p, closed = true, step = 5) {
  const n = p.length, r = [], m = closed ? n : n - 1, g = k => closed ? p[(k + n) % n] : p[clamp(k, 0, n - 1)];
  for (let i = 0; i < m; i++) { const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), s = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step)); for (let j = 0; j < s; j++) { const t = j / s, t2 = t * t, t3 = t2 * t, f = e => .5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t2 + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t3); r.push([f(0), f(1)]); } }
  if (!closed) r.push(p[n - 1]); return r;
}
function hard(p, round = 0, step = 6) { // straight edges; corners rounded by `round`
  const n = p.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], la = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, lc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1, q = Math.min(round, la / 2, lc / 2), A = [b[0] + (a[0] - b[0]) / la * q, b[1] + (a[1] - b[1]) / la * q], C = [b[0] + (c[0] - b[0]) / lc * q, b[1] + (c[1] - b[1]) / lc * q];
    if (!q) out.push(b); else for (let j = 0; j <= 5; j++) { const t = j / 5; out.push([lerp(lerp(A[0], b[0], t), lerp(b[0], C[0], t), t), lerp(lerp(A[1], b[1], t), lerp(b[1], C[1], t), t)]); }
    const d = p[(i + 2) % n], lb = Math.hypot(d[0] - c[0], d[1] - c[1]), q2 = Math.min(round, lc / 2, lb / 2), E = [c[0] + (b[0] - c[0]) / lc * q2, c[1] + (b[1] - c[1]) / lc * q2], S = q ? C : b, L = Math.hypot(E[0] - S[0], E[1] - S[1]), s = Math.floor(L / step); for (let j = 1; j < s; j++) out.push([lerp(S[0], E[0], j / s), lerp(S[1], E[1], j / s)]);
  }
  return out;
}
const box = (x, y, w, h, r = 0) => hard([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], r);
const oval = (cx, cy, rx, ry = rx, rot = 0) => { const n = Math.max(14, Math.round((rx + ry) * .9)), r = []; for (let i = 0; i < n; i++) { const a = i / n * TAU, x = Math.cos(a) * rx, y = Math.sin(a) * ry; r.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]); } return r; };
const pill = (x1, y1, x2, y2, r1, r2 = r1) => { const a = Math.atan2(y2 - y1, x2 - x1), r = []; for (let i = 0; i <= 9; i++) { const t = a + Math.PI / 2 + i / 9 * Math.PI; r.push([x1 + Math.cos(t) * r1, y1 + Math.sin(t) * r1]); } for (let i = 0; i <= 9; i++) { const t = a - Math.PI / 2 + i / 9 * Math.PI; r.push([x2 + Math.cos(t) * r2, y2 + Math.sin(t) * r2]); } return r; };
// a scalloped oval: wool, trees, clouds
const puff = (cx, cy, rx, ry, n, d, seed = 1) => { const r = [], R = rng(seed), k = 8, off = []; for (let i = 0; i < n; i++) off.push(R.range(.75, 1.15)); for (let i = 0; i < n * k; i++) { const a = i / (n * k) * TAU, u = i % k / k, b = Math.sin(u * Math.PI) * d * off[Math.floor(i / k)]; r.push([cx + Math.cos(a) * (rx + b), cy + Math.sin(a) * (ry + b)]); } return r; };
function inset(p, d) { const n = p.length; let A = 0; for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; A += a[0] * b[1] - b[0] * a[1]; } const s = A > 0 ? 1 : -1, r = []; for (let i = 0; i < n; i++) { const a = p[(i + n - 2) % n], b = p[(i + 2) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; r.push([p[i][0] - dy / l * d * s, p[i][1] + dx / l * d * s]); } return r; }
const trace = (c, p, close = true) => { c.beginPath(); c.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) c.lineTo(p[i][0], p[i][1]); if (close) c.closePath(); };

// ---- felt
let FIB = null;
function fibres() {
  if (FIB) return FIB; const c = mk(220, 220), x = c.getContext('2d'), r = rng(7);
  for (let i = 0; i < 2600; i++) { const a = r() * TAU, l = 3 + r() * 9, px = r() * 220, py = r() * 220; x.strokeStyle = r() > .5 ? 'rgba(255,250,235,' + (.04 + r() * .10) + ')' : 'rgba(20,8,30,' + (.03 + r() * .09) + ')'; x.lineWidth = .6 + r() * .7; for (const ox of [0, -220, 220]) for (const oy of [0, -220, 220]) { if (px + ox < -12 || px + ox > 232 || py + oy < -12 || py + oy > 232) continue; x.beginPath(); x.moveTo(px + ox, py + oy); x.quadraticCurveTo(px + ox + Math.cos(a) * l * .5 + 2, py + oy + Math.sin(a) * l * .5 - 2, px + ox + Math.cos(a) * l, py + oy + Math.sin(a) * l); x.stroke(); } }
  return FIB = c;
}
class Felt { // paints pieces into one offscreen sprite. Units are world units; S = pixels per unit
  constructor(c, S) { this.c = c; this.S = S; }
  /* piece(points, colour, {stitch: colour|false, inset, sw, dash, lift: height of its little shadow, fuzz: 0..1, edge}) */
  piece(p, color, o = {}) {
    const c = this.c; c.save();
    if (o.lift !== 0) { const d = o.lift === undefined ? 2 : o.lift; c.save(); c.translate(d * .7, d); trace(c, p); c.fillStyle = INKY + '.34)'; c.fill(); c.restore(); }
    trace(c, p); c.fillStyle = color; c.fill(); c.save(); trace(c, p); c.clip();
    if (o.fuzz !== 0) { c.save(); c.scale(1 / this.S, 1 / this.S); c.fillStyle = c.createPattern(fibres(), 'repeat'); c.globalAlpha = o.fuzz === undefined ? 1 : o.fuzz; c.fillRect(-3000, -3000, 6000, 6000); c.restore(); }
    trace(c, p); c.lineWidth = 5; c.strokeStyle = INKY + '.16)'; c.stroke(); c.translate(1.3, 1.7); trace(c, p); c.lineWidth = 2; c.strokeStyle = 'rgba(255,248,230,' + (o.edge === undefined ? .28 : o.edge) + ')'; c.stroke(); c.restore();
    if (o.stitch !== false) this.run(inset(p, o.inset || 4), o.stitch || dark(color, .42), { close: true, w: o.sw || 1.4, dash: o.dash });
    c.restore(); return this;
  }
  run(p, color, o = {}) { const c = this.c; c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; c.setLineDash(o.dash || [5, 4.2]); c.lineWidth = o.w || 1.6; c.save(); c.translate(.5, .8); trace(c, p, !!o.close); c.strokeStyle = 'rgba(15,5,25,.4)'; c.stroke(); c.restore(); trace(c, p, !!o.close); c.strokeStyle = color; c.stroke(); c.restore(); return this; }
  cord(p, color, w, o = {}) { const c = this.c; c.save(); c.lineCap = o.cap || 'round'; c.lineJoin = 'round'; c.save(); c.translate(1.1, 1.6); trace(c, p, false); c.lineWidth = w; c.strokeStyle = INKY + '.34)'; c.stroke(); c.restore(); trace(c, p, false); c.lineWidth = w; c.strokeStyle = color; c.stroke(); if (w > 2.4 && !o.flat) { trace(c, p, false); c.lineWidth = w * .8; c.setLineDash([1.1, 2]); c.lineCap = 'butt'; c.strokeStyle = light(color, .35); c.globalAlpha = .6; c.stroke(); } c.restore(); return this; }
  button(x, y, r, color, o = {}) { const c = this.c; c.save(); c.beginPath(); c.arc(x + r * .16, y + r * .26, r, 0, TAU); c.fillStyle = INKY + '.4)'; c.fill(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = color; c.fill(); c.beginPath(); c.arc(x, y, r * .72, 0, TAU); c.lineWidth = r * .14; c.strokeStyle = dark(color, .35); c.stroke(); c.beginPath(); c.arc(x - r * .06, y - r * .1, r * .88, Math.PI * .95, Math.PI * 1.65); c.lineWidth = r * .16; c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineCap = 'round'; c.stroke(); const h = r * .24; c.strokeStyle = o.thread || '#f6ecd8'; c.lineWidth = Math.max(.7, r * .15); c.beginPath(); c.moveTo(x - h, y - h); c.lineTo(x + h, y + h); c.moveTo(x + h, y - h); c.lineTo(x - h, y + h); c.stroke(); c.restore(); return this; }
  dot(x, y, r, color) { const c = this.c; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = color; c.fill(); return this; }
  // boucle wool: a shape full of little loops, lit from the top left
  wool(p, color = CREAM, seed = 1, o = {}) {
    const c = this.c, R = rng(seed); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    c.save(); if (o.lift !== 0) { c.save(); c.translate(1.4, 2.2); trace(c, p); c.fillStyle = INKY + '.3)'; c.fill(); c.restore(); }
    trace(c, p); c.fillStyle = color; c.fill(); c.save(); trace(c, p); c.clip(); const w = x1 - x0, h = y1 - y0, s = o.curl || 5, n = Math.round(w * h / (s * s) * 1.25); c.lineCap = 'round';
    for (let i = 0; i < n; i++) { const x = x0 + R() * w, y = y0 + R() * h, v = (x - x0) / w * .35 + (y - y0) / h * .65, a = R() * TAU, r = s * (.42 + R() * .4); c.beginPath(); c.arc(x, y, r, a, a + 2.2 + R() * 2.4); c.lineWidth = s * .26; c.strokeStyle = R() < .25 + v * .55 ? mix(color, '#7a5a5e', .12 + v * .24) : light(color, o.hi || .7); c.globalAlpha = .75; c.stroke(); }
    c.globalAlpha = 1; const g = c.createLinearGradient(x0, y0, x0 + w * .45, y1); g.addColorStop(0, 'rgba(255,252,240,.35)'); g.addColorStop(.45, 'rgba(255,252,240,0)'); g.addColorStop(1, 'rgba(96,56,74,.26)'); c.fillStyle = g; c.fillRect(x0, y0, w, h); c.restore();
    trace(c, p); c.lineWidth = 1.3; c.strokeStyle = mix(color, '#4a2c3a', .6); c.globalAlpha = .6; c.stroke(); c.restore(); return this;
  }
}
/* A sprite part. draw(F) paints around a pivot at 0,0; b = [x0,y0,x1,y1] in units.
   `sil` is its shadow, kept apart so shadows always fall the same way however the part turns. */
const PART = new Map(); let PARTS = 2.2;
function part(key, b, draw, S = PARTS) {
  let p = PART.get(key); if (p) return p; const [x0, y0, x1, y1] = b, c = mk((x1 - x0) * S, (y1 - y0) * S), x = c.getContext('2d'); x.scale(S, S); x.translate(-x0, -y0); draw(new Felt(x, S));
  const s = mk(c.width / 2, c.height / 2), q = s.getContext('2d'); q.drawImage(c, 0, 0, s.width, s.height); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#180a26'; q.fillRect(0, 0, s.width, s.height);
  c.still = s.still = true; p = { img: c, sil: s, x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; PART.set(key, p); return p;
}
/* A small picture taken straight from a large one is full of holes: the screen looks at one point in four, or in forty. So whatever is drawn much smaller than it was made
   is halved first, as often as it takes. Only the last size is kept. PX: pixels of the screen for one unit of the quilt, while the quilt is being drawn; otherwise 0. */
let PX = 0;
function halved(im, n) { if (im.ln === n) return im.lo; const on = im.ln < n; let a = on ? im.lo : im; for (let i = on ? im.ln : 0; i < n && Math.min(a.width, a.height) > 2; i++) { const b = mk(Math.ceil(a.width / 2), Math.ceil(a.height / 2)), x = b.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(a, 0, 0, b.width, b.height); a = b; } im.lo = a; im.ln = n; return a; }
const put = (c, p) => c.drawImage(p.img, p.x, p.y, p.w, p.h);

// ---- printed cottons, as seamless square tiles
const CLOTH = {};
function weave(x, n, a = .05) { for (let i = 0; i < n; i += 2) { x.fillStyle = 'rgba(20,8,30,' + a + ')'; x.fillRect(i, 0, 1, n); x.fillStyle = 'rgba(255,250,235,' + a + ')'; x.fillRect(0, i, n, 1); } const r = rng(n); for (let i = 0; i < n * 3; i++) { x.fillStyle = r() > .5 ? 'rgba(255,250,235,.05)' : 'rgba(20,8,30,.06)'; x.fillRect(r() * n, r() * n, 1 + r() * 5, 1); } }
function cloth(key, fn, n = 240) { if (CLOTH[key]) return CLOTH[key]; const c = mk(n, n), x = c.getContext('2d'); fn(x, n); weave(x, n); return CLOTH[key] = c; }
const FAB = { // a = ground, b = print. Keep b close to a: sheep have to show up on these
  plain: a => (x, n) => { x.fillStyle = a; x.fillRect(0, 0, n, n); },
  gingham: (a, b) => (x, n) => { x.fillStyle = a; x.fillRect(0, 0, n, n); const s = n / 12; x.fillStyle = b; x.globalAlpha = .5; for (let i = 0; i < 12; i += 2) { x.fillRect(i * s, 0, s, n); x.fillRect(0, i * s, n, s); } x.globalAlpha = 1; },
  ticking: (a, b) => (x, n) => { x.fillStyle = a; x.fillRect(0, 0, n, n); x.fillStyle = b; const s = n / 8; for (let i = 0; i < 8; i++) { x.fillRect(i * s + 4, 0, 9, n); x.fillRect(i * s + 17, 0, 2, n); x.fillRect(i * s - 1, 0, 2, n); } },
  dots: (a, b, r = 4) => (x, n) => { x.fillStyle = a; x.fillRect(0, 0, n, n); x.fillStyle = b; const s = n / 10; for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) { x.beginPath(); x.arc(i * s + (j % 2 ? s / 2 : 0), j * s, r, 0, TAU); x.fill(); } },
  sprig: (a, b, c) => (x, n) => { x.fillStyle = a; x.fillRect(0, 0, n, n); const s = n / 6; for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) { const px = i * s + (j % 2 ? s / 2 : 0), py = j * s, t0 = (i * 7 + j * 3) % 6; x.fillStyle = b; for (let k = 0; k < 5; k++) { const t = k / 5 * TAU + t0; x.beginPath(); x.arc(px + Math.cos(t) * 4.2, py + Math.sin(t) * 4.2, 3, 0, TAU); x.fill(); } x.fillStyle = c; x.beginPath(); x.arc(px, py, 2.4, 0, TAU); x.fill(); } },
  zig: (a, b) => (x, n) => { x.fillStyle = a; x.fillRect(0, 0, n, n); x.strokeStyle = b; x.lineWidth = 5; const s = n / 10; for (let j = -1; j <= 10; j++) { x.beginPath(); for (let i = -1; i <= 21; i++) x.lineTo(i * s / 2, j * s + (i % 2 ? s * .4 : 0)); x.stroke(); } },
  herring: (a, b) => (x, n) => { x.fillStyle = a; x.fillRect(0, 0, n, n); x.strokeStyle = b; x.lineWidth = 3; const s = n / 8; for (let i = 0; i < 8; i++) for (let j = -2; j < 24; j++) { x.beginPath(); x.moveTo(i * s, j * 11 + (i % 2 ? 0 : 14)); x.lineTo(i * s + s, j * 11 + (i % 2 ? 14 : 0)); x.stroke(); } },
  tartan: (a, b, c) => (x, n) => { x.fillStyle = a; x.fillRect(0, 0, n, n); for (const [o, w, k, al] of [[10, 22, b, .5], [55, 10, c, .45], [75, 3, c, .7], [85, 20, b, .4], [130, 22, b, .5], [175, 10, c, .45], [195, 3, c, .7], [205, 20, b, .4]]) { x.globalAlpha = al; x.fillStyle = k; x.fillRect(o, 0, w, n); x.fillRect(0, o, n, w); } x.globalAlpha = 1; },
  cord: a => (x, n) => { const s = n / 20; for (let i = 0; i < 20; i++) { const g = x.createLinearGradient(i * s, 0, i * s + s, 0); g.addColorStop(0, dark(a, .26)); g.addColorStop(.35, light(a, .12)); g.addColorStop(.7, a); g.addColorStop(1, dark(a, .26)); x.fillStyle = g; x.fillRect(i * s, 0, s + 1, n); } },
  wool: a => (x, n) => { x.fillStyle = a; x.fillRect(0, 0, n, n); const r = rng(3); for (let i = 0; i < 900; i++) { x.strokeStyle = r() > .5 ? 'rgba(255,250,235,.06)' : 'rgba(8,2,20,.12)'; x.beginPath(); const px = r() * n, py = r() * n, t = r() * TAU; x.moveTo(px, py); x.lineTo(px + Math.cos(t) * 10, py + Math.sin(t) * 10); x.stroke(); } },
  satin: (a, b) => (x, n) => { x.fillStyle = a; x.fillRect(0, 0, n, n); const r = rng(9); for (let i = 0; i < 26; i++) { const px = r() * n, w = 6 + r() * 26; const g = x.createLinearGradient(px, 0, px + w, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, b); g.addColorStop(1, 'rgba(255,255,255,0)'); x.globalAlpha = .12 + r() * .25; x.fillStyle = g; x.fillRect(px, 0, w, n); if (px + w > n) { x.translate(-n, 0); x.fillStyle = g; x.fillRect(px, 0, w, n); x.translate(n, 0); } } x.globalAlpha = 1; },
};

/* A quilt block. spec: {w, h, seed, depth, fabrics: [canvas...], sash: canvas, hedge: 0..1}
   Splits the block into irregular fields, each cut from a different cotton, and stitches them together. */
function splitPoly(p, ax, ay, nx, ny) { const A = [], B = [], n = p.length, s = q => (q[0] - ax) * nx + (q[1] - ay) * ny; for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n], da = s(a), db = s(b); if (da >= 0) A.push(a); if (da <= 0) B.push(a); if (da * db < 0) { const t = da / (da - db), q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; A.push(q); B.push(q); } } return [A, B]; }
const area = p => { let A = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; A += a[0] * b[1] - b[0] * a[1]; } return Math.abs(A / 2); };
function fields(w, h, seed, min = 60000) { // → list of polygons
  const R = rng(seed); let out = [[[0, 0], [w, 0], [w, h], [0, h]]];
  for (let guard = 0; guard < 40; guard++) { out.sort((a, b) => area(b) - area(a)); const p = out[0]; if (area(p) < min * 2) break; let cx = 0, cy = 0; for (const q of p) { cx += q[0] / p.length; cy += q[1] / p.length; } let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } const vertical = (x1 - x0) * R.range(.8, 1.25) > (y1 - y0), a = (vertical ? 0 : Math.PI / 2) + R.range(-.28, .28), [A, B] = splitPoly(p, cx + R.range(-.14, .14) * (x1 - x0), cy + R.range(-.14, .14) * (y1 - y0), Math.cos(a), Math.sin(a)); if (A.length < 3 || B.length < 3) continue; out.splice(0, 1, A, B); }
  return out;
}
function patch(c, p, fab, ang, o = {}) { // one field: cloth, then puffed up by its seams, lit from the top left
  const S = o.S || 1; c.save(); trace(c, p); c.clip(); c.save(); c.rotate(ang); c.fillStyle = c.createPattern(fab, 'repeat'); c.scale(o.print || 1, o.print || 1); c.fillRect(-3000, -3000, 6000, 6000); c.restore();
  let cx = 0, cy = 0; for (const q of p) { cx += q[0] / p.length; cy += q[1] / p.length; } const D = o.puff || 46;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; let nx = -(b[1] - a[1]), ny = b[0] - a[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; if ((cx - a[0]) * nx + (cy - a[1]) * ny < 0) { nx = -nx; ny = -ny; } const lit = nx * .6 + ny * .8, g = c.createLinearGradient(a[0], a[1], a[0] + nx * D, a[1] + ny * D); if (lit > 0) { g.addColorStop(0, 'rgba(255,246,215,' + .34 * lit + ')'); g.addColorStop(1, 'rgba(255,246,215,0)'); } else { g.addColorStop(0, INKY + (-.46 * lit) + ')'); g.addColorStop(1, INKY + '0)'); } c.fillStyle = g; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(b[0] + nx * D - (b[0] - a[0]) / l * 0, b[1] + ny * D); c.lineTo(a[0] + nx * D, a[1] + ny * D); c.closePath(); c.fill(); }
  trace(c, p); c.lineWidth = 7; c.strokeStyle = INKY + '.3)'; c.stroke(); c.restore();
  if (o.stitch !== false) { const q = hard(p, 0, 20), F = new Felt(c, S); F.run(inset(q, 11), o.stitch || 'rgba(250,242,220,.75)', { close: true, w: 2, dash: [9, 7] }); }
}

// ---- yarn letters: one fat strand per letter, on a grid 10 high
const YARN = { A: [8, [[0, 10], [3.6, 0], [4.4, 0], [8, 10]], [[1.6, 6.6], [6.4, 6.6]]], B: [7, [[0, 10], [0, 0], [4, 0], [6.2, 1.2], [6, 3.6], [3.6, 4.7], [.4, 4.7]], [[3.6, 4.7], [6.6, 5.8], [7, 8], [5, 10], [0, 10]]], C: [7.4, [[7, 1.8], [5.4, .2], [2.6, .2], [.4, 2.6], [0, 5.4], [1, 8.4], [3.4, 10], [5.8, 9.8], [7.4, 8.2]]], D: [7.4, [[0, 10], [0, 0], [3.4, 0], [6.4, 1.8], [7.4, 5], [6.4, 8.4], [3.4, 10], [0, 10]]], E: [6.2, [[6.2, 0], [0, 0], [0, 10], [6.2, 10]], [[0, 4.9], [5, 4.9]]], F: [6, [[6, 0], [0, 0], [0, 10]], [[0, 4.9], [4.8, 4.9]]], G: [7.8, [[7, 1.8], [5.4, .2], [2.6, .2], [.4, 2.6], [0, 5.4], [1, 8.4], [3.4, 10], [6, 9.6], [7.6, 7.6], [7.6, 5.6], [4.6, 5.6]]], H: [7.2, [[0, 0], [0, 10]], [[7.2, 0], [7.2, 10]], [[0, 5], [7.2, 5]]], I: [.1, [[0, 0], [0, 10]]], J: [5.4, [[5.4, 0], [5.4, 7.4], [4, 9.8], [1.6, 9.8], [0, 8]]], K: [7, [[0, 0], [0, 10]], [[6.6, 0], [.6, 5.2], [7, 10]]], L: [5.8, [[0, 0], [0, 10], [5.8, 10]]], M: [9.6, [[0, 10], [.8, 0], [4.8, 6.6], [8.8, 0], [9.6, 10]]], N: [7.4, [[0, 10], [0, 0], [7.4, 10], [7.4, 0]]], O: [8, [[4, 0], [1.2, 1.2], [0, 5], [1.2, 8.8], [4, 10], [6.8, 8.8], [8, 5], [6.8, 1.2], [4, 0]]], P: [6.6, [[0, 10], [0, 0], [4.4, 0], [6.6, 1.6], [6.4, 4.2], [4.2, 5.6], [.4, 5.6]]], Q: [8, [[4, 0], [1.2, 1.2], [0, 5], [1.2, 8.8], [4, 10], [6.8, 8.8], [8, 5], [6.8, 1.2], [4, 0]], [[5, 7], [8.4, 10.8]]], R: [7, [[0, 10], [0, 0], [4.4, 0], [6.6, 1.5], [6.2, 4], [4, 5.2], [.4, 5.2]], [[3.4, 5.2], [7, 10]]], S: [6.6, [[6.2, 1.6], [4.6, .1], [2, .1], [.3, 1.8], [1.2, 4], [5, 5.6], [6.6, 7.6], [5.2, 9.8], [2, 10], [0, 8.4]]], T: [7.4, [[0, 0], [7.4, 0]], [[3.7, 0], [3.7, 10]]], U: [7.2, [[0, 0], [0, 6.6], [1.4, 9.4], [3.6, 10], [5.8, 9.4], [7.2, 6.6], [7.2, 0]]], V: [7.8, [[0, 0], [3.9, 10], [7.8, 0]]], W: [11, [[0, 0], [2.6, 10], [5.5, 2.6], [8.4, 10], [11, 0]]], X: [7.2, [[0, 0], [7.2, 10]], [[7.2, 0], [0, 10]]], Y: [7.4, [[0, 0], [3.7, 5], [7.4, 0]], [[3.7, 5], [3.7, 10]]], Z: [7, [[0, 0], [7, 0], [0, 10], [7, 10]]], '.': [.4, [[0, 9.8], [.4, 10]]], ',': [.8, [[.8, 9.4], [.6, 10.4], [0, 11.8]]], '!': [.4, [[.2, 0], [.2, 6.6]], [[0, 9.8], [.4, 10]]], '?': [5.6, [[0, 2], [1.6, .1], [4, .1], [5.6, 2], [4.8, 4], [2.8, 5.4], [2.8, 7]], [[2.6, 9.8], [3, 10]]], "'": [.4, [[.4, 0], [0, 2.4]]], '-': [3.6, [[0, 5.2], [3.6, 5.2]]] };
const SHARP = 'AEFHIKLMNTVWXYZ-', yarnW = (s, size) => { let w = 0; for (const ch of s) w += (ch === ' ' ? 5 : (YARN[ch] || YARN['?'])[0] + 3.4) * size / 10; return w - 3.4 * size / 10; }, YC = new Map();
const lum = h => { const n = parseInt(h.slice(1), 16); return h.length === 7 ? ((n >> 16 & 255) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11) / 255 : 1; };
function corner(p, q) { const r = [p[0]]; for (let i = 1; i < p.length - 1; i++) { const a = p[i - 1], b = p[i], c = p[i + 1], la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), k = Math.min(q, la / 2, lc / 2), A = [b[0] + (a[0] - b[0]) / la * k, b[1] + (a[1] - b[1]) / la * k], C = [b[0] + (c[0] - b[0]) / lc * k, b[1] + (c[1] - b[1]) / lc * k]; for (let j = 0; j <= 5; j++) { const t = j / 5; r.push([lerp(lerp(A[0], b[0], t), lerp(b[0], C[0], t), t), lerp(lerp(A[1], b[1], t), lerp(b[1], C[1], t), t)]); } } r.push(p[p.length - 1]); return r; }
function yarn(str, size, color = CREAM, S = 2) { // → {img, w, h} in units
  str = String(str).toUpperCase(); const key = str + '|' + size + '|' + color + '|' + S; let o = YC.get(key); if (o) return o;
  const th = size * .215, pad = th * 1.6, W = yarnW(str, size) + pad * 2, H = size + pad * 2 + size * .18, c = mk(W * S, H * S), x = c.getContext('2d'), R = rng(str.length * 31 + str.charCodeAt(0)), u = size / 10, strands = []; x.scale(S, S); x.translate(pad, pad); x.lineCap = x.lineJoin = 'round'; let cx = 0;
  for (const ch of str) { if (ch === ' ') { cx += 5 * u; continue; } const g = YARN[ch] || YARN['?'], rot = R.range(-.05, .05), dy = R.range(-.35, .35) * u; for (let k = 1; k < g.length; k++) { const pts = g[k].map(([a, b]) => { const X = (a - g[0] / 2) * u, Y = (b - 5) * u; return [cx + g[0] * u / 2 + X * Math.cos(rot) - Y * Math.sin(rot), 5 * u + dy + X * Math.sin(rot) + Y * Math.cos(rot)]; }); strands.push(SHARP.includes(ch) ? corner(pts, u * .9) : smooth(pts, false, size * .05)); } cx += (g[0] + 3.4) * u; }
  const st = (w, col, dx = 0, dy = 0) => { x.lineWidth = w; x.strokeStyle = col; for (const p of strands) { x.beginPath(); x.moveTo(p[0][0] + dx, p[0][1] + dy); for (let i = 1; i < p.length; i++) x.lineTo(p[i][0] + dx, p[i][1] + dy); x.stroke(); } };
  const pale = lum(color) > .5, rim = th * .96 + (pale ? clamp(size * .019 + .8, 1, 3.6) : th * .05) * 2; st(rim, 'rgba(14,4,26,.45)', th * .22, th * .34); st(rim, pale ? '#5a3d22' : dark(color, .5)); st(th * .96, color);
  for (const p of strands) { let d = 0, acc = 0; const gap = th * .3; for (let i = 1; i < p.length; i++) { const [ax, ay] = p[i - 1], [bx, by] = p[i], L = Math.hypot(bx - ax, by - ay); if (!L) continue; const tx = (bx - ax) / L, ty = (by - ay) / L; while (acc < d + L) { const t = (acc - d) / L, px = lerp(ax, bx, t), py = lerp(ay, by, t), h = th * .4; x.lineWidth = th * .11; x.strokeStyle = dark(color, .34); x.beginPath(); x.moveTo(px - ty * h - tx * h * .55, py + tx * h - ty * h * .55); x.quadraticCurveTo(px + tx * h * .1, py + ty * h * .1, px + ty * h + tx * h * .55, py - tx * h + ty * h * .55); x.stroke(); x.lineWidth = th * .09; x.strokeStyle = light(color, .42); x.beginPath(); x.moveTo(px - ty * h * .8 - tx * h * .42 + tx * th * .13, py + tx * h * .8 - ty * h * .42 + ty * th * .13); x.quadraticCurveTo(px + tx * (h * .1 + th * .13), py + ty * (h * .1 + th * .13), px + ty * h * .8 + tx * (h * .42 + th * .13), py - tx * h * .8 + ty * (h * .42 + th * .13)); x.stroke(); acc += gap; } d += L; } }
  c.still = true; o = { img: c, w: W, h: H }; YC.set(key, o); return o;
}

// where rope letters are going to be sewn on, or have been: two rows of needle holes are too many at this size, so one
const pricks = (F, str, X, Y, size, hole = 'rgba(26,14,34,.4)', rim = 'rgba(255,250,230,.28)') => { let x = X - yarnW(str, size) / 2; const u = size / 10; for (const ch of str) { if (ch === ' ') { x += 5 * u; continue; } const g = YARN[ch]; for (const st of g.slice(1)) for (let i = 1; i < st.length; i++) { const [ax, ay] = st[i - 1], [bx, by] = st[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 1.5)); for (let j = 0; j < n; j++) { const q = j / n, px = x + lerp(ax, bx, q) * u, py = Y + (lerp(ay, by, q) - 5) * u; F.dot(px, py, 1.8, hole).dot(px + .6, py + .9, 1.1, rim); } } x += (g[0] + 3.4) * u; } };

// ---- embroidery: serif letters filled with satin stitch
const SERIF = 'Georgia, "Iowan Old Style", "Times New Roman", serif', EC = new Map(); let HATCH = null, EM = null;
function hatch() { if (HATCH) return HATCH; const c = mk(8, 64), x = c.getContext('2d'), r = rng(5); for (let j = 0; j < 64; j += 3) { x.fillStyle = 'rgba(60,30,20,' + (.16 + r() * .14) + ')'; x.fillRect(0, j, 8, 1); x.fillStyle = 'rgba(255,255,255,' + (.2 + r() * .25) + ')'; x.fillRect(0, j + 1, 8, 1); } return HATCH = c; }
const curl = s => s.replace(/'/g, '\u2019'); // an apostrophe is not a tick
function sewW(str, size, style = '600') { EM = EM || mk(4, 4).getContext('2d'); EM.font = `${style} ${size}px ${SERIF}`; return EM.measureText(curl(str)).width; }
function sew(str, size, color = '#f4e7c9', S = 2, style = '600', shade = .55) { // → {img, w, h, pad, tw}
  str = curl(str); const key = str + '|' + size + '|' + color + '|' + S + style + shade; let o = EC.get(key); if (o) return o; if (EC.size > 400) EC.clear();
  const tw = sewW(str, size, style), pad = size * .25, W = tw + pad * 2, H = size * 1.5, c = mk(W * S, H * S), x = c.getContext('2d'), by = size * 1.06; x.scale(S, S); x.font = `${style} ${size}px ${SERIF}`; x.textBaseline = 'alphabetic';
  x.fillStyle = x.strokeStyle = color; x.lineWidth = size * .035; x.lineJoin = 'round'; x.fillText(str, pad, by); x.strokeText(str, pad, by); x.globalCompositeOperation = 'source-atop'; x.save(); x.translate(pad, by); x.rotate(-.42); x.fillStyle = x.createPattern(hatch(), 'repeat'); x.scale(1 / S * 1.1, 1 / S * 1.1); x.fillRect(-4000, -4000, 8000, 8000); x.restore();
  const g = x.createLinearGradient(0, by - size * .8, 0, by + size * .2); g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(110,60,40,.24)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  if (shade) { x.globalCompositeOperation = 'destination-over'; x.fillStyle = x.strokeStyle = 'rgba(10,3,22,' + shade + ')'; x.lineWidth = size * .06; x.fillText(str, pad + size * .025, by + size * .05); x.strokeText(str, pad + size * .025, by + size * .05); }
  c.still = true; o = { img: c, w: W, h: H, pad, tw }; EC.set(key, o); return o;
}

// ---- woven name tape: capitals woven into a white ribbon with folded ends
const TC = new Map();
function tape(str, size, o = {}) { // → {img, w, h}
  str = curl(str); const ink = o.ink || '#b3261e', bg = o.bg || '#f3ecdc', S = o.S || 2, key = [str, size, ink, bg, S].join('|'); let q = TC.get(key); if (q) return q;
  const st = '700', sp = size * .09; let tw = -sp; for (const ch of str) tw += sewW(ch, size, st) + sp; const pw = size * .75, h = size * 1.62, W = tw + pw * 2, c = mk((W + 8) * S, (h + 10) * S), x = c.getContext('2d'); x.scale(S, S); x.translate(2, 2);
  x.fillStyle = INKY + '.35)'; x.fillRect(2, 4, W, h); x.fillStyle = bg; x.fillRect(0, 0, W, h); for (let i = 0; i < h; i += 1.6) { x.fillStyle = 'rgba(90,60,70,.07)'; x.fillRect(0, i, W, .7); } for (let i = 0; i < W; i += 1.9) { x.fillStyle = 'rgba(255,255,255,.22)'; x.fillRect(i, 0, .7, h); }
  for (const s of [0, 1]) { const x0 = s ? W - pw * .5 : pw * .5, g = x.createLinearGradient(x0 - 3, 0, x0 + 3, 0); g.addColorStop(0, 'rgba(60,30,50,0)'); g.addColorStop(.5, 'rgba(60,30,50,.28)'); g.addColorStop(1, 'rgba(255,255,255,.3)'); x.fillStyle = g; x.fillRect(x0 - 3, 0, 6, h); }
  x.fillStyle = ink; x.globalAlpha = .55; x.fillRect(0, h * .07, W, size * .05); x.fillRect(0, h * .9, W, size * .05); x.globalAlpha = 1;
  x.font = `${st} ${size}px ${SERIF}`; x.textBaseline = 'alphabetic'; let px = pw; for (const ch of str) { x.fillText(ch, px, h * .5 + size * .36); px += sewW(ch, size, st) + sp; } x.save(); x.globalCompositeOperation = 'source-atop'; for (let i = 0; i < h; i += 2.2) { x.fillStyle = 'rgba(255,250,240,.16)'; x.fillRect(0, i, W, .9); } x.restore();
  c.still = true; q = { img: c, w: W + 8, h: h + 10, tw: W, th: h }; TC.set(key, q); return q;
}
