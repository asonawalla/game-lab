/* world.js: the quilt. Nine blocks, each painted once into a tile; the red thread he sews as he runs; the camera; the light;
   and the felt things that stand about on it. Places add themselves to PLACES and describe their own block. */
'use strict';
const P = 1120, PLACES = [], QUILT = { x0: -60, y0: -60, x1: 3300, y1: 3300 };
const place = o => { PLACES.push(o); return o; };

const World = (() => {
  const M = 60, tiles = {}, key = (c, r) => c + ',' + r; let K = 1.3;
  const slate = () => cloth('sash', (x, n) => { FAB.plain('#56658a')(x, n); x.fillStyle = 'rgba(214,226,246,.34)'; const s = n / 10; for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) { x.beginPath(); x.arc((i + (j % 2 ? .75 : .25)) * s, (j + .5) * s, 1.7, 0, TAU); x.fill(); } });
  const BLANK = { hues: [['plain', '#4a5a86'], ['dots', '#54659a', '#6073a8', 3], ['plain', '#45547e'], ['sprig', '#4f6092', '#6172a6', '#8795c0'], ['ticking', '#4b5b8a', '#546597']], seed: 31 };
  const spec = (c, r) => PLACES.find(p => p.col === c && p.row === r) || Object.assign({ col: c, row: r }, BLANK);
  function fabric(h) { const [kind, ...a] = h; return cloth(h.join(), FAB[kind](...a)); }

  function paint(c, r) {
    const s = spec(c, r), cv = mk(P * K, P * K), x = cv.getContext('2d'); x.scale(K, K); x.translate(M, M); const F = new Felt(x, K), R = rng(s.seed || 7);
    x.save(); x.fillStyle = x.createPattern(slate(), 'repeat'); x.scale(.8, .8); x.fillRect(-200, -200, 1800, 1800); x.restore();
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const X = a < 0 ? -60 : 1060, Y = b < 0 ? -60 : 1060; x.save(); x.fillStyle = '#3f4c70'; x.fillRect(X - 60, Y - 60, 120, 120); x.restore(); F.run(box(X - 52, Y - 52, 104, 104), 'rgba(214,226,246,.4)', { close: true, w: 1.6, dash: [6, 5] }); }
    // the sashing is a strip stitched down the middle
    for (const q of [-60, 1060]) { F.run([[q, 10], [q, 990]], 'rgba(226,234,250,.55)', { w: 1.8, dash: [9, 7] }); F.run([[10, q], [990, q]], 'rgba(226,234,250,.55)', { w: 1.8, dash: [9, 7] }); }
    x.save(); x.shadowColor = 'rgba(16,8,34,.5)'; x.shadowBlur = 10 * K; x.shadowOffsetX = 3 * K; x.shadowOffsetY = 4 * K; x.fillStyle = '#333'; x.fillRect(0, 0, 1000, 1000); x.restore();
    x.save(); x.beginPath(); x.rect(0, 0, 1000, 1000); x.clip();
    const fs = s.polys || fields(1000, 1000, s.seed || 7, s.min || 76000); let prev = -1; fs.forEach((p, i) => { let k = (i * 5 + R.int(0, 2)) % s.hues.length; if (k === prev) k = (k + 1) % s.hues.length; prev = k; patch(x, p, fabric(s.hues[k]), R.range(-.5, .5), { S: K, print: s.print || .55, stitch: s.stitch, puff: 50 }); });
    if (s.ground) s.ground(F, x, R, K);
    x.restore(); trace(x, box(0, 0, 1000, 1000)); x.lineWidth = 5; x.strokeStyle = INKY + '.35)'; x.stroke();
    if (s.name && s.named !== false) { if (been.has(s.id)) for (const q of names(s)) rope(x, ...q); else for (const [str, X, Y, size] of names(s)) pricks(F, str, X, Y, size); }
    return cv;
  }
  // what a field is called is sewn on when he first comes in. Until then there are only the holes
  const been = new Set(), names = s => s.names || [[s.name, s.nameX || 500, 64, s.nameSize || 62, s.yarn || '#f0d9a0']]; // [what, middle x, middle y, how big, colour]
  const rope = (x, str, X, Y, size, col) => { const q = yarn(str, size, col, K); x.drawImage(q.img, X - q.w / 2, Y - q.h / 2, q.w, q.h); };
  function sign(s, a, b) { // from a to b, left to right
    been.add(s.id); const t = tiles[key(s.col, s.row)]; if (!s.name || s.named === false || s.ownName || !t) return; const L = names(s), x0 = Math.min(...L.map(q => q[1] - yarnW(q[0], q[3]) / 2)) - 24, x1 = Math.max(...L.map(q => q[1] + yarnW(q[0], q[3]) / 2)) + 24, x = t.getContext('2d'); x.save(); x.setTransform(K, 0, 0, K, M * K, M * K); x.beginPath(); x.rect(lerp(x0, x1, a), -40, (x1 - x0) * (b - a) + .4, 240); x.clip(); for (const q of L) rope(x, ...q); x.restore();
  }

  // ---- the red thread
  const T = { x: 0, y: 0, acc: 0, down: true, paths: [], cur: null, len: 0, seen: new Map(), on: false, new: [] };
  function sewTo(x, y) { // world units. Called every frame with where his collar is
    if (!T.on) { T.on = true; T.x = x; T.y = y; T.cur = [[x, y]]; T.paths.push(T.cur); return; }
    const dx = x - T.x, dy = y - T.y, d = Math.hypot(dx, dy); if (d > 400) { T.x = x; T.y = y; T.cur = [[x, y]]; T.paths.push(T.cur); return; }
    if (d < 17) return; const n = Math.floor(d / 17); for (let i = 0; i < n; i++) { const ax = T.x, ay = T.y, bx = ax + dx / d * 17, by = ay + dy / d * 17; T.x = bx; T.y = by; T.cur.push([bx, by]); T.len += 17; stitch(ax, ay, bx, by); T.new.push([ax, ay, ax + (bx - ax) * .62, ay + (by - ay) * .62, G.now]); } if (T.new.length > 90) T.new.splice(0, T.new.length - 90);
  }
  function stitch(ax, ay, bx, by) {
    const g = Math.round(bx / 26) + ',' + Math.round(by / 26), n = T.seen.get(g) || 0; if (n > 2) return; T.seen.set(g, n + 1); // never let a spot turn solid red
    const col = Math.floor((ax + 60) / P), row = Math.floor((ay + 60) / P), t = tiles[key(col, row)]; if (!t) return; const x = t.getContext('2d'), ox = col * P, oy = row * P, L = .62;
    x.save(); x.setTransform(K, 0, 0, K, M * K, M * K); x.lineCap = 'round'; x.strokeStyle = 'rgba(190,36,44,.5)'; x.lineWidth = 2.1; x.beginPath(); x.moveTo(ax - ox, ay - oy); x.lineTo(ax - ox + (bx - ax) * L, ay - oy + (by - ay) * L); x.stroke(); x.restore();
  }
  function fresh(c) { // the last of it, still lying on the cloth
    while (T.new.length && G.now - T.new[0][4] > 9) T.new.shift(); if (!T.new.length) return; c.save(); c.lineCap = 'round'; const k = c.globalAlpha, go = (from, to, a) => { for (const [w, col, o, e] of [[3.2, 'rgba(40,4,20,.42)', 1.1, 1], [2.9, '#cf2a30', 0, 1], [1, 'rgba(255,170,160,.55)', -.6, .9]]) { c.beginPath(); for (let i = from; i < to; i++) { const q = T.new[i]; c.moveTo(q[0] + o, q[1] + o * 1.3); c.lineTo(q[0] + (q[2] - q[0]) * e + o, q[1] + (q[3] - q[1]) * e + o * 1.3); } c.globalAlpha = k * a; c.lineWidth = w; c.strokeStyle = col; c.stroke(); } };
    for (let i = 0, n = T.new.length, j; i < n; i = j) { const a = q => Math.ceil(clamp((9 - (G.now - T.new[q][4])) / 2.5) * 6) / 6, v = a(i); j = i + 1; while (j < n && a(j) === v) j++; go(i, j, v); } c.restore();
  }
  function whole(x, col, row) { // all of it at once and in full colour: the day, seen from the end of the bed
    const ox = col * P - M, oy = row * P - M; x.save(); x.lineCap = x.lineJoin = 'round'; x.setLineDash([15, 9]); for (const [w, s, o] of [[5.4, 'rgba(40,4,20,.4)', 2], [4.6, '#e2353c', 0]]) { x.beginPath(); for (const p of T.paths) for (let i = 0; i < p.length; i += 3) { const q = p[i]; i ? x.lineTo(q[0] - ox + o, q[1] - oy + o) : x.moveTo(q[0] - ox + o, q[1] - oy + o); } x.lineWidth = w; x.strokeStyle = s; x.stroke(); } x.restore();
  }
  return {
    M, tiles, sign, been, thread: T, sewTo, get K() { return K; }, set K(v) { K = v; }, spec, fabric,
    steps() { const s = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) s.push(() => { if (!tiles[key(c, r)]) tiles[key(c, r)] = paint(c, r); }); return s; },
    need(c, r) { if (c < 0 || r < 0 || c > 2 || r > 2) return null; return tiles[key(c, r)] || (tiles[key(c, r)] = paint(c, r)); },
    ink(col, row, fn) { const t = tiles[key(col, row)]; if (!t) return; const x = t.getContext('2d'); x.save(); x.setTransform(K, 0, 0, K, M * K, M * K); fn(new Felt(x, K), x); x.restore(); }, // paint something on to a finished block for good
    shrink(c, r) { const t = tiles[key(c, r)]; if (!t || t.small) return; const n = mk(t.width / 2, t.height / 2), x = n.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(t, 0, 0, n.width, n.height); x.scale(n.width / P, n.height / P); whole(x, c, r); const m = mk(t.width / 4, t.height / 4), y = m.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(n, 0, 0, m.width, m.height); t.small = n; t.tiny = m; },
    cut(reset) { T.on = false; T.new = []; if (reset) { been.clear(); T.paths = []; T.seen = new Map(); T.len = 0; for (const k in tiles) delete tiles[k]; } },
    freeze() { return T.paths.filter(p => p.length > 1).map(p => p.kept || p.filter((q, i) => i % 5 === 0 || i === p.length - 1).flatMap(q => [Math.round(q[0]), Math.round(q[1])])); }, // the thread so far, small enough to keep
    thaw(list) { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) this.need(c, r); for (const q of list) { T.on = false; for (let i = 0; i < q.length; i += 2) sewTo(q[i], q[i + 1]); if (q.length > 3) T.cur.kept = q; } T.on = false; },
    sheet(c, v) { // beyond the edge of the quilt, by day: plain linen, with a few soft folds
      const f = cloth('sheet', (x, n) => { x.fillStyle = '#a79c8b'; x.fillRect(0, 0, n, n); const r = rng(6); for (let i = 0; i < 7; i++) { const p = (i + r() * .7) / 7 * n, w = 20 + r() * 26; for (const [o, v, col] of [[0, w, '54,38,62'], [-w * .55, w * .7, '255,250,236']]) { const g = x.createLinearGradient(p + o, 0, p + o + v, 0); g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(o ? .7 : .18, `rgba(${col},${o ? .2 : .2})`); g.addColorStop(1, `rgba(${col},0)`); x.fillStyle = g; x.fillRect(p + o, 0, v, n); } } }, 400);
      c.save(); c.fillStyle = c.createPattern(f, 'repeat'); c.save(); c.rotate(.06); c.scale(3, 3); c.fillRect(-900, -900, 2600, 2600); c.restore(); 
      const X = [-78, 3400], Y = [-62, 3416], W = 110, fade = g => { for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `rgba(24,10,38,${(.54 * (1 - i / 6) ** 1.7).toFixed(3)})`); return g; }; // the quilt's own shadow, down and to the right
      c.fillStyle = 'rgba(24,10,38,.54)'; c.fillRect(X[0], Y[0], X[1] - X[0], Y[1] - Y[0]);
      for (const i of [0, 1]) { const s = i * 2 - 1, x = X[i], y = Y[i];
        if (s < 0 ? v.x0 < x : v.x1 > x) { c.fillStyle = fade(c.createLinearGradient(x, 0, x + s * W, 0)); c.fillRect(x, Y[0], s * W, Y[1] - Y[0]); }
        if (s < 0 ? v.y0 < y : v.y1 > y) { c.fillStyle = fade(c.createLinearGradient(0, y, 0, y + s * W)); c.fillRect(X[0], y, X[1] - X[0], s * W); }
        for (const j of [0, 1]) { const t = j * 2 - 1, q = Y[j]; if ((s < 0 ? v.x0 < x : v.x1 > x) && (t < 0 ? v.y0 < q : v.y1 > q)) { c.fillStyle = fade(c.createRadialGradient(x, q, 0, x, q, W)); c.fillRect(x, q, s * W, t * W); } } }
      c.restore();
    },
    draw(c, v) { // v: visible world rectangle
      const a = this.bare ? 1 - G.N.b : 1; if (a > 0 && (v.x0 < -94 || v.y0 < -94 || v.x1 > 3334 || v.y1 > 3334)) { c.globalAlpha = a; this.sheet(c, v); c.globalAlpha = 1; }
      for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) { const x = q * P - M, y = r * P - M; if (x > v.x1 || y > v.y1 || x + P < v.x0 || y + P < v.y0) continue; let t = this.need(q, r), s = null, a = 0; if (t.small) { const z = Math.max(Cam.k * G.D / K, 1 - G.N.b / 5); if (z < .27) t = t.tiny; else if (z < .55) t = t.small; else if (z < .95) { s = t.small; a = (.95 - z) / .4; } } c.drawImage(t, x, y, P + .6, P + .6); if (s) { const k = c.globalAlpha; c.globalAlpha = k * a; c.drawImage(s, x, y, P + .6, P + .6); c.globalAlpha = k; } } fresh(c);
      const E = 34; c.save(); c.fillStyle = '#2c3757'; if (v.x0 < -60) c.fillRect(-60 - E, -60 - E, E, 3360 + E * 2); if (v.x1 > 3300) c.fillRect(3300, -60 - E, E, 3360 + E * 2); if (v.y0 < -60) c.fillRect(-60, -60 - E, 3360, E); if (v.y1 > 3300) c.fillRect(-60, 3300, 3360, E); c.restore();
      const F = new Felt(c, 1); F.run(box(-60 - E * .45, -60 - E * .45, 3360 + E * .9, 3360 + E * .9), 'rgba(220,230,250,.5)', { close: true, w: 2.4, dash: [12, 10] });
    },
  };
})();

// ---- camera. One unit of world is Cam.k CSS pixels. `hold` is the resting view; a beat leans in from it for a moment
const Cam = {
  x: 500, y: 500, k: .6, s: { x: 0, y: 0, w: 600, h: 800 }, from: null, to: null, t: 1, dur: 1, b: 0, bt: 0, bx: 0, by: 0, bz: .34, shake: 0, sx: 0, sy: 0, dx: 0, dy: 0, d: 0, dto: 0, lim: 1, free: 1, // d: how far it has drifted towards where we are going next. free: 0 while a hand leads him
  fit() { return Math.min(this.s.w / 1064, this.s.h / 1036); },
  home(col, row) { const k = this.fit(), over = (this.s.h / k - 1000) / 2, want = 94 + 22 / k; return { x: col * P + 500, y: row * P + (row < 2 && over > want ? 500 + over - want : 498), k }; },
  set(v) { this.x = v.x; this.y = v.y; this.k = v.k; this.t = 1; this.to = null; this.d = this.dto = 0; },
  go(v, dur = 1.6) { this.from = { x: this.x, y: this.y, k: this.k }; this.to = v; this.t = 0; this.dur = dur; },
  drift(dx, dy) { if (REDUCED) return; this.dx = dx; this.dy = dy; this.dto = 1; },
  lean(x, y, secs = .8, z = .34) { if (REDUCED || G.moving) return; this.bx = x; this.by = y; this.bt = secs; this.bz = z; },
  tick(dt) {
    if (this.to) { this.t = Math.min(1, this.t + dt / this.dur); const e = ease.io(this.t); this.x = lerp(this.from.x, this.to.x, e); this.y = lerp(this.from.y, this.to.y, e); this.k = Math.exp(lerp(Math.log(this.from.k), Math.log(this.to.k), e)); if (this.t >= 1) this.to = null; }
    this.d += (this.dto - this.d) * (1 - Math.exp(-dt * (this.dto ? .75 : 2.2))); const D = this.b > .01 && G.st === 'play' && G.F ? G.F.dog : null, led = G.hand.on && !G.lockHand && !G.door && G.st === 'play' && (this.free < .15 || this.b < .1), want = !D ? 1 : led ? this.keep() : this.room(D.x + G.ox, D.y + G.oy); this.free += ((led ? 0 : 1) - this.free) * (1 - Math.exp(-dt * (led ? 30 : 3.5))); this.lim += (want - this.lim) * (1 - Math.exp(-dt * (want < this.lim ? 14 : 3))); this.bt -= dt; this.b += ((this.bt > 0 ? 1 : 0) - this.b) * (1 - Math.exp(-dt * (this.bt > 0 ? 9 : 5))); this.shake = Math.max(0, this.shake - dt * 2.6); const q = REDUCED ? 0 : this.shake * this.shake * 16; this.sx = (Math.random() - .5) * q; this.sy = (Math.random() - .5) * q;
  },
  room(x, y) { for (let i = 10; i > 0; i--) { const q = i / 10, k = this.k * (1 + q * this.bz), w = this.s.w / 2 / k, h = this.s.h / 2 / k, u = x - lerp(this.x, this.bx, q * .55), v = y - lerp(this.y, this.by, q * .55); if (Math.abs(u) < w - 70 && v < h - 22 && v > 96 - h) return q; } return 0; }, // how far it can lean in without losing him
  keep() { // a hand is leading him: then the picture grows round the hand, so that nothing slides away under it, for as far as what it leans towards stays in sight
    const s = this.s, h = G.hand; if (h.px === undefined) return 1; const at = (p, b, lo, hi) => Math.abs(b - p) < 1 ? 9 : b > p ? (hi - p) / (b - p) : (lo - p) / (b - p), w = s.w / 2, v = s.h / 2;
    return clamp((Math.min(at(h.px - s.x - w, (this.bx - this.x - this.dx * this.d) * this.k, 60 - w, w - 60), at(h.py - s.y - v, (this.by - this.y - this.dy * this.d) * this.k, 90 - v, v - 40)) - 1) / this.bz);
  },
  view() {
    const b = Math.min(this.b, this.lim), z = 1 + b * this.bz, f = b * .55, X = this.x + this.dx * this.d, Y = this.y + this.dy * this.d, u = 1 - this.free, h = G.hand; let x = lerp(X, this.bx, f), y = lerp(Y, this.by, f);
    if (b > .001 && u > .001 && h.px !== undefined) { const s = this.s, q = (1 - 1 / z) / this.k; x = lerp(x, X + (h.px - s.x - s.w / 2) * q, u); y = lerp(y, Y + (h.py - s.y - s.h / 2) * q, u); } return { x, y, k: this.k * z };
  },
  apply(c, D) { const v = this.view(), s = this.s, cx = s.x + s.w / 2 + this.sx, cy = s.y + s.h / 2 + this.sy; c.setTransform(D * v.k, 0, 0, D * v.k, D * (cx - v.x * v.k), D * (cy - v.y * v.k)); return { x0: v.x - s.w / 2 / v.k - 20, x1: v.x + s.w / 2 / v.k + 20, y0: v.y - s.h / 2 / v.k - 20, y1: v.y + s.h / 2 / v.k + 20 }; },
  toWorld(px, py) { const s = this.s, v = this.view(); return [(px - s.x - s.w / 2) / v.k + v.x, (py - s.y - s.h / 2) / v.k + v.y]; }, // from what can be seen: he belongs under the pointer in a close-up too
  toScreen(x, y) { const v = this.view(), s = this.s; return [s.x + s.w / 2 + (x - v.x) * v.k, s.y + s.h / 2 + (y - v.y) * v.k]; },
};
let REDUCED = false; try { REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* old browser */ }

// ---- things that stand on the quilt. Each is a cached part with its feet at 0,0
const Props = {
  tree: (v = 0) => part('tree' + v, [-62, -150, 62, 8], F => { const g = ['#5c8f4e', '#6da05a', '#4d8058', '#7f9a4a', '#c08a3e', '#a8683a'][v % 6]; F.piece(hard([[-8, 0], [-6, -52], [6, -52], [8, 0]], 1), '#7a5a42', { stitch: '#a88262', inset: 2.6, sw: 1.2, dash: [3, 3] }); F.wool(puff(0, -92, 38, 36, 12, 9, 3 + v), g, 12 + v, { curl: 8, hi: .24 }); for (let i = 0; i < 4; i++) F.run(puff(-12 + i * 8, -104 + i * 9, 5, 4, 5, 2, i + 2), light(g, .3), { w: 1.4, dash: [3, 3] }); }, 2),
  bush: (v = 0) => part('bush' + v, [-52, -62, 52, 8], F => { const g = ['#56854a', '#628f4f', '#4c7a4c', '#6c9450', '#7a8d48'][v % 5]; F.wool(puff(0, -25, 36, 20, 10, 8, 21 + v), g, 30 + v, { curl: 7, hi: .22 }); for (let i = 0; i < 3; i++) F.dot(-20 + i * 19, -30 + (i % 2) * 9, 2.4, light(g, .5)); }, 2),
  reed: (v = 0) => part('reed' + v, [-24, -92, 26, 6], F => { const r = rng(v + 4); for (let i = 0; i < 6; i++) { const x = -12 + i * 5, h = r.range(44, 80), b = r.range(-9, 9); F.cord([[x, 0], [x + b * .3, -h * .5], [x + b, -h]], i % 2 ? '#7f9a52' : '#6a8748', 2.6, { flat: true }); if (i % 2) F.piece(pill(x + b, -h - 3, x + b, -h - 17, 3.6), '#8a5a38', { stitch: false, lift: 1 }); } }, 2),
  post: () => part('post', [-9, -58, 11, 6], F => { F.piece(box(-5.5, -52, 11, 52, 2), '#a77b52', { inset: 2.4, sw: 1, stitch: '#7d5836', dash: [3, 3] }); }, 2.4),
  // the red gate, a hurdle seen from three quarters. Going right, its near post is to the left; `flip` it to go left
  gateBack: () => part('gateB', [-8, -118, 58, 14], F => { const red = '#d8343a'; for (const h of [13, 29, 45]) F.cord([[0, -h], [40, -37 - h]], red, 7.5); F.piece(box(34, -104, 13, 69, 2), dark(red, .12), { inset: 2.8, sw: 1.3, stitch: '#ffb3a6', dash: [3, 3] }); F.button(40.5, -103, 6, '#f3d9a2'); }, 2.4),
  gateFront: () => part('gateF', [-58, -64, 12, 50], F => { const red = '#d8343a'; F.cord([[-36, 26], [0, -45]], dark(red, .2), 6); for (const h of [13, 29, 45]) F.cord([[2, 2 - h], [-40, 37 - h]], red, 7.5); F.piece(box(-47, -30, 13, 69, 2), red, { inset: 2.8, sw: 1.3, stitch: '#ffb3a6', dash: [3, 3] }); F.button(-40.5, -29, 6, '#f3d9a2'); }, 2.4),
};
function propShadow(c, p, x, y, flip, k = 1) { c.save(); c.transform((flip ? -1 : 1) * k, 0, -.5 * k, -.32 * k, x, y); c.drawImage(p.sil, p.x, p.y, p.w, p.h); c.restore(); }
