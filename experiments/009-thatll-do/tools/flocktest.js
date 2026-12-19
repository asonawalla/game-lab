/* flocktest.js: how does the flock behave under different hands?
   node tools/flocktest.js                 the whole table, the checks, and the API tests (about half a minute)
   node tools/flocktest.js --n 12          fewer seeds, quicker
   node tools/flocktest.js --only person   only the hands whose name contains "person"
   node tools/flocktest.js --lib <abs.js>  another copy of flock.js (for before and after)
   node tools/flocktest.js --tune '{"R":300}'   try other numbers without editing the file
   spikes/strip.html loads this file too, so the pictures show exactly the trials that are counted. */
(function (root) {
'use strict';
const node = typeof module !== 'undefined' && !!module.exports, hyp = Math.hypot;
const arg = (k, d) => { if (!node) return d; const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const LIB = node ? require(require('path').resolve(arg('lib', require('path').join(__dirname, '../src/flock.js')))) : { Flock: root.Flock || Flock, Handler: root.Handler || Handler, Swiper: root.Swiper || Swiper, Person: root.Person || (typeof Person !== 'undefined' ? Person : null) };

function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const pct = (a, p) => { if (!a.length) return NaN; const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * p))]; };
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
const PX = 1060 / 626; // units per CSS pixel: a 626 px screen shows 1060 units

// ---- the gate sings. First two lines of the tune, in eighths of 0.125 s
const NOTES = [3, 1, 2, 2, 3, 1, 2, 2, 4, 3, 1, 8], EIGHTH = .125;

/* One field, one gate on the right, 24 sheep in a ragged scatter over the middle (about 500 x 500) with five strays further out. */
function field(r, o = {}) {
  const F = new LIB.Flock({ rand: r, tune: o.tune }), g = Object.assign(o.engine ? { x: 962, y: 540, nx: 1, ny: 0, pull: 1, shut: false } : { x: 1000, y: 500, nx: 1, ny: 0 }, o.gate); F.gates.push(g);
  if (o.engine) { F.box = { x0: 0, y0: 96, x1: 1000, y1: 1000 }; F.dogBox = { x0: -50, y0: 10, x1: 1050, y1: 1030 }; } // the field, the gate and six bigger sheep as the game has them
  const P = [], N = o.n || 24, free = (x, y, d) => y > F.box.y0 + 40 && P.every(p => hyp(p[0] - x, p[1] - y) > d);
  for (let i = 0; i < N; i++) for (let k = 0; k < 60; k++) {
    let x, y; if (i < N - 5) { x = 480 + (r() - .5) * 500; y = 500 + (r() - .5) * 500; } else { const a = r() * 6.283, d = 290 + r() * 110; x = 480 + Math.cos(a) * d; y = 500 + Math.sin(a) * d; }
    if (x < 60 || x > 800 || y < 60 || y > 940 || !free(x, y, 46)) continue; P.push([x, y]); F.add(x, y, o.sheep ? o.sheep(i) : undefined); break;
  }
  const D = F.dog; D.x = D.tx = 130; D.y = D.ty = 760;
  const L = { leap: [], late: [], join: 0, balk: 0, quit: 0 }; let note = 0, next = 0;
  F.on.ready = () => { if (F.t < next) return false; if (note) L.late.push(F.t - next); next = (F.t - next < .034 && note ? next : F.t) + NOTES[note++ % 12] * EIGHTH; return true; };
  F.on.leap = () => L.leap.push(F.t); F.on.queue = () => L.join++; F.on.baulk = (s, q, left) => { if (left) L.quit++; else L.balk++; };
  if (o.engine) { F.sheep.forEach((s, i) => { if (i % 3 === 0 && i < 18) s.r = 1.14; }); F.sheep[0].last = true; F.on.pick = q => { const i = q.findIndex(s => !s.last); return i >= 0 ? i : L.leap.length >= N - 1 ? 0 : -1; }; } // Doreen goes last
  return { F, g, L };
}

// groups of sheep that stand within `link` of each other, biggest first
function groups(S, link = 125) {
  const n = S.length, id = new Array(n).fill(-1), out = [];
  for (let i = 0; i < n; i++) { if (id[i] >= 0) continue; const q = [i], G = []; id[i] = out.length; while (q.length) { const a = S[q.pop()]; G.push(a); for (let j = 0; j < n; j++) if (id[j] < 0 && hyp(S[j].x - a.x, S[j].y - a.y) < link) { id[j] = out.length; q.push(j); } } out.push(G); }
  return out.sort((a, b) => b.length - a.length);
}

// ---- hands that know nothing
class Hold { step(F) { const g = F.gates[0]; F.point(g.x, g.y, !this.d); this.d = 1; } }
class Wipe { // side to side across the middle, without looking
  constructor(r, o = {}) { this.y = 360 + r() * 280; this.v = (o.px || 700) * PX; this.x = 130; this.d = 1; this.r = r; }
  step(F, dt) { this.x += this.d * this.v * dt; if (this.x > 930) { this.d = -1; this.y = 300 + this.r() * 400; } if (this.x < 90) { this.d = 1; this.y = 300 + this.r() * 400; } this.yy = this.yy === undefined ? this.y : this.yy + (this.y - this.yy) * .06; F.point(this.x, this.yy, !this.on); this.on = 1; }
}
class Wave { // a beginner waving a finger about near the sheep, with no plan at all
  constructor(r, o = {}) { this.r = r; this.px = o.px || 520; this.x = 300; this.y = 760; this.t = .4; this.s = 0; }
  step(F, dt) {
    const r = this.r; this.t -= dt;
    if (this.s === 1) { const dx = this.gx - this.x, dy = this.gy - this.y, l = hyp(dx, dy) || 1, v = Math.min(l, this.v * dt); this.x += dx / l * v; this.y += dy / l * v; F.point(this.x, this.y); if (l < 4) { this.s = r() < .2 ? 0 : 2; this.t = .08 + r() * .4; if (!this.s) F.lie(); } return; }
    if (this.t > 0) { if (this.s === 2) F.point(this.x, this.y); return; }
    const a = r() * 6.283, d = 120 + r() * 320; this.gx = Math.max(-20, Math.min(1010, F.cx + Math.cos(a) * d)); this.gy = Math.max(-20, Math.min(1020, F.cy + Math.sin(a) * d)); this.v = this.px * (.6 + r() * .9) * PX;
    if (!this.s) { this.x = this.gx; this.y = this.gy; F.point(this.x, this.y, true); } this.s = 1;
  }
}

/* ---- people on a phone. A person looks, thinks, then moves in strokes. Every stroke is aimed at what he saw a moment ago,
   runs at 300 to 900 px/s, is a bit off and goes a bit too far; then the finger rests, or lifts, and comes back.
   px: his usual speed. push: how much slower he goes when he is behind them. round: how often he goes round them, not through.
   lift: how often he takes the finger off. learn: he gets gentler and cleverer when it goes wrong. */
class Finger {
  constructor(r, o = {}) { this.r = r; this.o = Object.assign({ px: 520, push: .8, react: .3, over: .14, miss: 24, rest: [.1, .45], lift: .3, round: .7, weave: 0, learn: 0, mouse: 0, lo: 300, hi: 900 }, o); this.s = 'up'; this.t = .5 + r() * .4; this.x = 200; this.y = 800; this.seen = []; this.clock = 0; this.way = []; this.side = 1; }
  // what he saw `react` seconds ago
  look(F) { const o = this.o, S = F.sheep.filter(s => s.mode === 'field' && !s.sit && !s.guest); this.seen.push({ t: F.t, S: S.map(s => ({ x: s.x, y: s.y })) }); while (this.seen.length > 1 && this.seen[1].t <= F.t - o.react) this.seen.shift(); return this.seen[0].S; }
  speed(k = 1) { const o = this.o; return Math.max(o.lo, Math.min(o.hi, o.px * k * (.75 + this.r() * .5))) * PX; }
  go(x, y, k) { // one stroke. He misses a little and overshoots a little
    const o = this.o, r = this.r, dx = x - this.x, dy = y - this.y, l = hyp(dx, dy) || 1, q = o.over * r() * 1.4; let ex = x + dx * q + (r() - .5) * 2 * o.miss, ey = y + dy * q + (r() - .5) * 2 * o.miss; ex = Math.max(-25, Math.min(1030, ex)); ey = Math.max(-90, Math.min(1090, ey));
    const L = hyp(ex - this.x, ey - this.y) || 1, bow = (r() - .5) * .22 * L; this.way.push({ x0: this.x, y0: this.y, x1: ex, y1: ey, bx: -(ey - this.y) / L * bow, by: (ex - this.x) / L * bow, L, v: this.speed(k), p: 0 });
    return l;
  }
  plan(F, S) {
    const o = this.o, r = this.r, g = F.gates.find(q => !q.shut); if (!S.length || !g) return false;
    const G = groups(S), B = G[0]; let cx = 0, cy = 0; for (const s of B) { cx += s.x; cy += s.y; } cx /= B.length; cy /= B.length; let rad = 0; for (const s of B) rad += hyp(s.x - cx, s.y - cy); rad = rad / B.length * 1.5 + 20;
    let hx = cx, hy = cy, hr = rad, gx = g.x, gy = g.y; // whom he is working, and where he wants them
    if (G.length > 1 && B.length < S.length * .8 && r() < .72) { // fetch the others first: the nearest lot to his finger, back to the big lot
      let best = 1e9, q = null; for (let i = 1; i < G.length; i++) { const A = G[i], x = mean(A.map(s => s.x)), y = mean(A.map(s => s.y)), d = hyp(x - this.x, y - this.y) - A.length * 40; if (d < best) { best = d; q = { x, y, r: 20 + A.length * 9 }; } }
      hx = q.x; hy = q.y; hr = q.r; gx = cx; gy = cy; if (hyp(gx - hx, gy - hy) > hyp(g.x - hx, g.y - hy)) { gx = g.x; gy = g.y; }
    }
    const ux = gx - hx, uy = gy - hy, ul = hyp(ux, uy) || 1, nx = ux / ul, ny = uy / ul, back = hr + 95 + r() * 40, px = hx - nx * back, py = hy - ny * back, fx = this.x - hx, fy = this.y - hy, fl = hyp(fx, fy) || 1, behind = -(fx * nx + fy * ny) / fl;
    if (this.down && behind > .62 && fl < hr + 260) { // behind them: push
      if (o.weave) { this.side = -this.side; const w = hr * .9 + 40; this.go(hx - nx * (hr + 70) - ny * this.side * w + nx * 40, hy - ny * (hr + 70) + nx * this.side * w + ny * 40, o.push); return true; }
      const L = Math.min(ul, 110 + r() * 230); this.go(this.x + (hx + nx * 60 - this.x) * .25 + nx * L, this.y + (hy + ny * 60 - this.y) * .25 + ny * L, o.push); return true;
    }
    if (!this.down) { this.x = px + (r() - .5) * 3 * o.miss; this.y = py + (r() - .5) * 3 * o.miss; this.x = Math.max(-25, Math.min(1030, this.x)); this.y = Math.max(-90, Math.min(1090, this.y)); this.go(this.x + nx * 60, this.y + ny * 60, o.push); return true; }
    if (r() < o.round && behind < .5) { // round the outside, in two or three strokes
      const a0 = Math.atan2(fy, fx), a1 = Math.atan2(-ny, -nx); let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; const n = Math.abs(da) > 1.7 ? 3 : 2, R = Math.max(hr + 150, 190);
      for (let i = 1; i <= n; i++) { const a = a0 + da * i / n, sx = this.x, sy = this.y; if (this.way.length) { const w = this.way[this.way.length - 1]; this.x = w.x1; this.y = w.y1; } this.go(hx + Math.cos(a) * R, hy + Math.sin(a) * R, 1.15); this.x = sx; this.y = sy; } return true;
    }
    this.go(px, py, 1); return true;
  }
  step(F, dt) {
    const o = this.o, r = this.r; this.t -= dt; this.clock += dt; const S = this.look(F);
    if (o.learn && this.clock > 5) { this.clock = 0; o.px = Math.max(330, o.px * (1 - o.learn)); o.round = Math.min(.9, o.round + o.learn * 1.2); o.rest = [o.rest[0] + .02, o.rest[1] + .04]; }
    if (this.s === 'move') {
      const w = this.way[0], v = w.v * Math.min(1, .25 + w.p / 60, .2 + (w.L - w.p) / 70); w.p = Math.min(w.L, w.p + v * dt); const t = w.p / w.L, b = 4 * t * (1 - t); this.x = w.x0 + (w.x1 - w.x0) * t + w.bx * b; this.y = w.y0 + (w.y1 - w.y0) * t + w.by * b;
      if (this.hush > 0) { this.hush -= dt; if (this.hush <= 0 || w.p > 10 * PX) { this.hush = 0; F.point(this.x, this.y, true); } } else F.point(this.x, this.y); // the dog waits 90 ms, or 10 px, after a new touch
      if (w.p >= w.L) { this.way.shift(); this.still = 0; if (!this.way.length) { if (r() < o.lift) { this.s = 'up'; this.down = false; this.t = .2 + r() * .7; F.lie(); } else { this.s = 'rest'; this.t = o.rest[0] + r() * (o.rest[1] - o.rest[0]); } } }
      return;
    }
    if (this.s === 'rest') { this.still += dt; if (o.mouse && this.still > .35) F.lie(); else F.point(this.x, this.y); }
    if (this.t > 0) return;
    if (this.plan(F, S)) { if (!this.down) { this.down = true; this.hush = .09; } this.s = 'move'; } else { if (this.down) F.lie(); this.down = false; this.s = 'up'; this.t = .2; }
  }
}

const H = LIB.Handler, W = LIB.Swiper;
// name: [time limit, hand]
const HANDS = {
  'herder, good hand': [45, r => new H({ lag: .14, wob: 8 })], 'herder, clumsy': [60, r => new H({ lag: .32, wob: 46, hand: 1000 })], 'herder, impatient': [75, r => new H({ lag: .14, wob: 14, care: .35, hand: 2600 })],
  'swipes slowly': [60, r => new W({ speed: 520, aim: 60, hold: .5 })], 'swipes briskly': [75, r => new W({ speed: 1300, aim: 90, hold: .35 })], 'swipes carelessly': [75, r => new W({ speed: 2600, aim: 200, hold: .15, rest: .12 })],
  'finger held on gate': [60, r => new Hold()], 'blind wiping': [60, r => new Wipe(r)], 'nothing at all': [60, r => ({ step() {} })],
  'person, gentle': [75, r => new Finger(r, { px: 360, push: .85, round: .85, lift: .3, over: .1, rest: [.15, .5] })],
  'person, ordinary': [75, r => new Finger(r, { px: 540, push: .8, round: .65, lift: .35 })],
  'person, hasty': [75, r => new Finger(r, { px: 860, push: 1, round: .35, lift: .25, over: .25, rest: [.03, .18], react: .24, miss: 34 })],
  'person, first timer': [75, r => new Finger(r, { px: 680, push: 1, round: .1, lift: .5, over: .2, miss: 40, learn: .1 })],
  'person, weaves': [75, r => new Finger(r, { px: 560, push: 1, round: .8, lift: .08, weave: 1, rest: [.02, .12] })],
  'person, mouse': [75, r => new Finger(r, { px: 620, push: .8, round: .6, lift: 0, mouse: 1, rest: [.05, .7], react: .25, miss: 14 })],
  'person, waves about': [90, r => new Wave(r)],
};

/* One run. Counts everything that matters: when each one went over, holes in the tune, splits, baulks, twitching, overlap, corners. */
function trial(seed, make, o = {}) {
  const r = rng(seed), { F, g, L } = field(r, o), hand = make(r), dt = o.dt || 1 / 60, max = o.max || 60, N = F.sheep.length, B = F.box;
  const m = { seed, t: NaN, done: 0, bad: '' }, st = F.sheep.map(s => ({ f: s.face, ft: -9, vx: 0, vy: 0, ax: 0, ay: 0, c: 0, cw: 0, px: s.x, py: s.y, pt: 0 }));
  let flips = 0, twitch = 0, life = 0, jerk = 0, jn = 0, splits = 0, whole = false, apart = 0, corner = 0, near = new Map(), over = 0, wide = 0, ticks = 0, out = 0;
  while (F.t < max && L.leap.length < N) {
    hand.step(F, dt, r); F.step(dt); ticks++; if (o.trace) o.trace(F, hand);
    const D = F.dog, S = [];
    for (let i = 0; i < N; i++) {
      const s = F.sheep[i], q = st[i]; if (!(s.x === s.x && s.y === s.y && s.vx === s.vx && s.a === s.a)) { m.bad = 'NaN'; return m; }
      if (s.mode !== 'field' && s.mode !== 'queue') continue; if (s.mode === 'field') S.push(s);
      if (s.x < B.x0 - 1 || s.x > B.x1 + 1 || s.y < B.y0 - 1 || s.y > B.y1 + 1) out++;
      life += dt; if (s.face !== q.f) { flips++; if (F.t - q.ft < .5) twitch++; q.ft = F.t; q.f = s.face; }
      const ax = (s.vx - q.vx) / dt, ay = (s.vy - q.vy) / dt; if (ticks > 2 && F.dog.barkT > .6) { jerk += hyp(ax - q.ax, ay - q.ay); jn++; } q.vx = s.vx; q.vy = s.vy; q.ax = ax; q.ay = ay;
      // in a corner, with the dog at work on her
      const cx = Math.min(s.x - B.x0, B.x1 - s.x), cy = Math.min(s.y - B.y0, B.y1 - s.y); if (s.mode === 'field' && cx < 130 && cy < 130) { q.c += dt; if (D.on && hyp(D.x - s.x, D.y - s.y) < 380) q.cw += dt; if (q.cw > q.c * .5 && q.c > corner) corner = q.c; } else q.c = q.cw = 0;
    }
    const A = F.sheep.filter(s => s.mode === 'field' || s.mode === 'queue'); // who is standing in whom
    if (ticks % 2) for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) { const k = A[i].id * 100 + A[j].id; if (Math.abs(A[i].x - A[j].x) < 24 && hyp(A[i].x - A[j].x, A[i].y - A[j].y) < 24) { const w = (near.get(k) || 0) + dt * 2; if (w > .5 && w - dt * 2 <= .5) over++; near.set(k, w); } else if (near.has(k)) near.delete(k); }
    if (ticks % 6 === 0 && S.length > 7) { // one bunch, or several?
      const G = groups(S, 135); if (F.spread > 330) wide++; if (G[0].length >= S.length * .85) { if (apart) { splits += apart > .5 ? 1 : 0; } whole = true; apart = 0; } else if (whole && G[1].length >= 3 && G[0].length <= S.length * .8) { apart += 6 * dt; if (apart > .5) { splits++; whole = false; apart = 0; } }
    }
  }
  const T = L.leap; m.done = T.length; m.t = T.length === N ? F.t : NaN; m.first = T.length ? T[0] : NaN; m.at15 = T.filter(x => x < 15).length; m.gap = Math.max(0, ...L.late); m.holes = L.late.filter(x => x > .6).length; m.pour = T.length === N ? T[N - 1] - T[0] : NaN;
  m.flips = flips / life * 10; m.twitch = twitch / life * 10; m.jerk = jerk / jn; m.splits = splits; m.balk = L.balk; m.quit = L.quit; m.over = over; m.corner = corner; m.out = out; m.wide = wide * 6 / ticks; m.F = F; return m;
}

// ---- small questions with one number for an answer
const CHECKS = {
  // start scattered, dog lies down for 3 s: how much smaller is the spread?
  liestart(seed, o) { const r = rng(seed), { F } = field(r, o); F.lie(); F.step(1 / 60); const a = F.spread; for (let i = 0; i < 180; i++) F.step(1 / 60); return 1 - F.spread / a; },
  // gather them, scatter them with a bark in the middle, wait half a second, then lie down for 3 s
  liebark(seed, o) { const r = rng(seed), F = bunch(r, 430, 500, o); F.point(430, 500, true); F.dog.x = 430; F.dog.y = 500; F.bark(); for (let i = 0; i < 40; i++) F.step(1 / 60); F.lie(); const a = F.spread; for (let i = 0; i < 180; i++) F.step(1 / 60); return 1 - F.spread / a; },
  // charge through a bunch at 900 px/s: how wide is the mess half a second later, against before? (and then lie down)
  charge(seed, o) { const r = rng(seed), F = bunch(r, 480, 500, o); F.dog.x = F.dog.tx = 60; F.dog.y = F.dog.ty = 480 + r() * 40; for (let i = 0; i < 30; i++) F.step(1 / 60); const a = F.spread; let x = 60, most = 0; for (let i = 0; i < 70; i++) { x = Math.min(900, x + 900 * PX / 60); F.point(x, 500, !i); F.step(1 / 60); most = Math.max(most, F.spread); } this.a = a; return most / a; },
  liecharge(seed, o) { const r = rng(seed), F = bunch(r, 480, 500, o); F.dog.x = F.dog.tx = 60; F.dog.y = F.dog.ty = 480 + r() * 40; let x = 60; for (let i = 0; i < 70; i++) { x = Math.min(900, x + 900 * PX / 60); F.point(x, 500, !i); F.step(1 / 60); } F.lie(); const a = F.spread; for (let i = 0; i < 180; i++) F.step(1 / 60); return 1 - F.spread / a; },
  // walk up behind a resting bunch at 300 px/s and follow them for 3 s: how far do they flow, and how tight are they?
  flow(seed, o) { const r = rng(seed), F = bunch(r, 360, 500, o); F.dog.x = F.dog.tx = 20; F.dog.y = F.dog.ty = 500; let x = 20; const c = F.cx; for (let i = 0; i < 180; i++) { const want = F.cx - 190; x += Math.max(-300 * PX / 60, Math.min(300 * PX / 60, want - x)); F.point(x, F.cy, !i); F.step(1 / 60); } this.sp = F.spread; return F.cx - c; },
  // a finger that rests, quite still, 150 behind them for 4 s. It has to go on pushing
  rest(seed, o) { const r = rng(seed), F = bunch(r, 360, 500, o), c = F.cx; F.dog.x = F.dog.tx = c - F.spread - 80; F.dog.y = F.dog.ty = 500; for (let i = 0; i < 240; i++) { F.point(F.dog.tx, 500, !i); F.step(1 / 60); } return F.cx - c; },
};
function bunch(r, cx, cy, o = {}) { const F = new LIB.Flock({ rand: r, tune: o.tune }); if (o.gate !== null) F.gates.push({ x: 1000, y: 500, nx: 1, ny: 0 }); F.on.ready = () => false; const P = []; for (let i = 0; i < (o.n || 24); i++) for (let k = 0; k < 80; k++) { const a = r() * 6.283, d = Math.sqrt(r()) * 135, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d; if (k < 79 && !P.every(p => hyp(p[0] - x, p[1] - y) > 40)) continue; P.push([x, y]); F.add(x, y); break; } F.lie(); F.dog.x = F.dog.tx = -300; for (let i = 0; i < 30; i++) F.step(1 / 60); return F; }

/* ---- promises: what the places and the engine rely on. Each returns '' when it holds, or what went wrong. */
const run = (F, secs, fn, dt = 1 / 60) => { for (let i = 0, n = Math.round(secs / dt); i < n; i++) { if (fn) fn(i * dt, dt); F.step(dt); } };
const charge = (F, x0, y0, x1, y1, v, dt = 1 / 60) => { const l = hyp(x1 - x0, y1 - y0), n = Math.ceil(l / (v * dt)); F.dog.x = F.dog.tx = x0; F.dog.y = F.dog.ty = y0; for (let i = 0; i <= n; i++) { F.point(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, !i); F.step(dt); } };
const one = (o, x = 500, y = 500) => { const r = rng(5), F = new LIB.Flock({ rand: r }), s = F.add(x, y, o); F.dog.x = F.dog.tx = -400; return [F, s]; };
const inBox = F => F.sheep.every(s => !['field', 'queue'].includes(s.mode) || (s.x >= F.box.x0 - .5 && s.x <= F.box.x1 + .5 && s.y >= F.box.y0 - .5 && s.y <= F.box.y1 + .5 && s.x === s.x && s.a === s.a));
const PROMISES = {
  'steer takes a sheep over, and gives her back'() { const [F, s] = one(); let on = true; s.steer = (q, dt) => { if (on) q.x += 60 * dt; return on; }; charge(F, 300, 500, 440, 500, 900); const a = Math.abs(s.y - 500) < .01 && s.vx === 0; on = false; charge(F, s.x - 200, 500, s.x - 60, 500, 900); return !a ? 'she moved by herself while taken over' : hyp(s.vx, s.vy) < 60 ? 'she did not mind him afterwards' : ''; },
  'deaf: she ignores him'() { const [F, s] = one({ deaf: true }); charge(F, 200, 500, 440, 500, 1400); run(F, .5); return s.a > .2 || hyp(s.x - 500, s.y - 500) > 60 ? 'moved ' + hyp(s.x - 500, s.y - 500).toFixed(0) + ', nerve ' + s.a.toFixed(2) : ''; },
  'noGate: she never queues'() { const { F } = field(rng(3), { sheep: i => i < 4 ? { noGate: true } : undefined }), h = new LIB.Handler({ lag: .14, wob: 8 }), r = rng(4); run(F, 25, (t, dt) => h.step(F, dt, r)); const N = F.sheep.filter(s => s.noGate); return N.every(s => s.mode === 'field') && F.gates[0].sent > 14 ? '' : 'sent ' + F.gates[0].sent + ', noGate modes ' + N.map(s => s.mode); },
  'guest: not counted in the flock'() { const F = bunch(rng(6), 400, 500); const g = F.add(950, 950, { guest: true }); F.step(1 / 60); return F.n === 24 && F.spread < 260 ? '' : 'n ' + F.n + ', spread ' + F.spread.toFixed(0); },
  'sit: stays put, until a bark'() { const [F, s] = one({ sit: 1 }); let was = -1; F.on.barked = (q, d, w) => { was = w; }; charge(F, 200, 500, 420, 500, 900); const a = hyp(s.x - 500, s.y - 500); F.bark(); run(F, .3); return a > 12 ? 'moved ' + a.toFixed(0) + ' while sitting' : was !== 1 || s.sit ? 'the bark did not reach her' : hyp(s.x - 500, s.y - 500) < 60 ? 'did not jump' : ''; },
  'soft: he runs straight through her'() { const go = soft => { const [F, s] = one({ soft, deaf: true }); charge(F, 200, 500, 800, 500, 900); run(F, .3); return F.dog.x; }; const a = go(true), b = go(false); return a > 780 && b < 700 ? '' : 'soft ' + a.toFixed(0) + ', not soft ' + b.toFixed(0); },
  'a shut gate keeps them, an open one lets them go'() { const F = bunch(rng(7), 860, 500, { gate: null }), g = { x: 1000, y: 500, nx: 1, ny: 0, shut: true }; F.gates.push(g); F.on.ready = null; run(F, 4, () => F.point(700, 500)); const a = g.sent || 0; g.shut = false; run(F, 10, () => F.point(Math.min(760, F.cx - 130), 500)); return a === 0 && g.sent > 5 ? '' : 'shut ' + a + ', open ' + g.sent; },
  'mouth 0: nobody ever queues there'() { const F = bunch(rng(8), 880, 500, { gate: null }); F.gates.push({ x: 1000, y: 500, nx: 1, ny: 0, mouth: 0 }); F.on.ready = null; run(F, 6, () => F.point(720, 500)); return !F.gates[0].sent && !F.gates[0].q.length ? '' : 'somebody did'; },
  'a second gate with its own pull and reach draws calm sheep'() { const F = bunch(rng(9), 480, 500), g = { x: 500, y: 60, nx: 0, ny: -1, mouth: 110, pull: 1.4, reach: 900, shut: false }; F.gates = [g]; F.on.ready = null; run(F, 14, () => F.lie()); return g.sent >= 16 ? '' : 'only ' + (g.sent || 0) + ' went'; },
  'the engine gives up after 75 s (pull 3, reach 1500): everybody comes by herself'() { let worst = 0; for (let k = 1; k < 7; k++) { const { F, g, L } = field(rng(k * 31), { engine: true }); F.on.ready = () => true; charge(F, 60, 540, 500, 560, 1500); F.bark(); F.lie(); g.pull = 3; g.reach = 1500; run(F, 25); worst = Math.max(worst, L.leap.length < 24 ? 99 : L.leap[23]); } return worst < 16 ? '' : 'the last one took ' + worst.toFixed(1) + ' s'; },
  '... even with him running about among them'() { let worst = 0; for (let k = 1; k < 7; k++) { const r = rng(k * 77), { F, g, L } = field(r, { engine: true }), h = new Wave(r, { px: 800 }); F.on.ready = () => true; run(F, 4, (t, dt) => h.step(F, dt)); g.pull = 3; g.reach = 1500; run(F, 25, (t, dt) => h.step(F, dt)); worst = Math.max(worst, L.leap.length < 24 ? 99 : L.leap[23] - 4); } return worst < 20 ? '' : 'the last one took ' + worst.toFixed(1) + ' s'; },
  'baulk 1: a charge at the gate sends them off. baulk 0: nobody minds'() { const go = baulk => { const F = bunch(rng(11), 860, 500), g = F.gates[0]; g.baulk = baulk; let n = 0, left = 0; F.on.baulk = (s, q, l) => { n++; if (l) left++; }; run(F, 2.5, () => F.point(640, 500)); const q = g.q.length; charge(F, 560, 500, 930, 500, 1500); run(F, .3); return { q, n, left }; }; const a = go(1), b = go(0); return a.q < 5 ? 'nobody was waiting' : a.left < 3 ? 'only ' + a.left + ' broke away' : b.n ? 'at baulk 0 ' + b.n + ' refused' : ''; },
  'calm() settles those near, calm(.5) half way'() { const F = bunch(rng(12), 500, 500); F.dog.x = F.dog.tx = 500; F.dog.y = F.dog.ty = 500; F.bark(); const far = F.add(950, 100, { a: 1 }); F.step(1 / 60); const a = F.sheep.map(s => s.a); F.calm(.5, 400); const half = F.sheep.every((s, i) => s === far ? s.a === a[i] : Math.abs(s.a - a[i] / 2) < 1e-9); const n = F.calm(1, 400), zero = F.sheep.every(s => s === far ? s.a > .5 : s.a === 0 && s.scat === 0); F.calm(); return half && zero && n === 24 && far.a === 0 ? '' : [half, zero, n, far.a].join(); },
  'numbers can be changed at any moment'() { const go = run_ => { const F = bunch(rng(13), 300, 500, { gate: null }); if (run_) Object.assign(F.k, { run: run_ }); const c = F.cx; let x = 60; run(F, 2, (t, dt) => { x += 300 * PX * dt; F.point(Math.min(x, F.cx - 150), 500, !t); }); return F.cx - c; }; const a = go(0), b = go(150), F = new LIB.Flock(); F.tune = { R: 111 }; return b > a * .75 ? 'run 290 went ' + a.toFixed(0) + ', run 150 went ' + b.toFixed(0) : F.k.R !== 111 || F.tune !== F.k ? 'F.tune is not F.k' : ''; },
  'queue, leap, over, arrive, in that order, along the lane'() { const { F, g } = field(rng(14), { engine: true, n: 6 }), seen = {}; g.lane = [{ x: 1180, y: 540, r: 24 }, { x: 1290, y: 540, r: 40 }]; for (const k of ['queue', 'leap', 'over', 'arrive']) { const was = F.on[k]; F.on[k] = (s, q) => { if (was) was(s, q); (seen[s.id] = seen[s.id] || []).push(k); }; } g.pull = 3; g.reach = 1500; run(F, 20); const v = Object.values(seen); return v.length === 6 && v.every(q => q.join() === 'queue,leap,over,arrive') && F.sheep.every(s => s.mode === 'arrived' && s.x > 1150) ? '' : JSON.stringify(seen); },
  'on.pick: -1 holds them, a number chooses'() { const F = bunch(rng(15), 900, 500), g = F.gates[0]; let hold = true; F.on.ready = () => true; F.on.pick = q => hold ? -1 : q.length - 1; run(F, 2, () => F.point(700, 500)); const a = g.sent || 0, q = g.q[g.q.length - 1]; hold = false; F.step(1 / 60); return a === 0 && q && q.mode === 'leap' ? '' : 'sent ' + a; },
  'modes of your own are left alone'() { const [F, s] = one({ mode: 'bridge' }); charge(F, 300, 500, 600, 500, 900); return s.x === 500 && s.y === 500 && F.n === 0 ? '' : 'moved'; },
  'on.force has the last word'() { const F = bunch(rng(16), 500, 600, { gate: null }); F.on.force = (s, gx, gy) => { s.a = Math.max(s.a, .3); return [0, -1.2]; }; const c = F.cy; run(F, 2); return c - F.cy > 200 ? '' : 'moved ' + (c - F.cy).toFixed(0); },
  'a wall holds, even in a panic, and says so'() { let bumps = 0, through = 0; for (let k = 1; k < 9; k++) { const F = bunch(rng(k * 17), 420, 500, { gate: null }); F.walls.push({ x0: 600, y0: -60, x1: 600, y1: 1060, w: 12 }); F.on.bump = () => bumps++; charge(F, 60, 440 + k * 12, 560, 500, 1600); F.bark(); run(F, .5); charge(F, 60, 500, 560, 540, 1600); run(F, 1); through += F.sheep.filter(s => s.x > 600).length; } return through ? through + ' got through' : bumps ? '' : 'no bump was reported'; },
  'big sheep (r 1.3) go over like the others'() { let bad = ''; for (let k = 1; k < 5; k++) { const m = trial(k * 7919, r => new LIB.Handler({ lag: .14, wob: 8 }), { max: 45, sheep: () => ({ r: 1.3 }) }); if (m.done < 24 || m.out || m.over > 6) bad += ` seed ${k}: ${m.done} over, ${m.out} outside, ${m.over} overlaps;`; } return bad; },
  'nobody sticks in a corner while he works her'() { let worst = 0; for (let k = 1; k < 13; k++) { const r = rng(k * 41), F = new LIB.Flock({ rand: r }), x = k % 2 ? 40 : 960, y = k % 4 < 2 ? 40 : 960; F.gates.push({ x: 1000, y: 500, nx: 1, ny: 0 }); for (let i = 0; i < 4; i++) F.add(x + (r() - .5) * 60, y + (r() - .5) * 60); F.dog.x = F.dog.tx = 500; F.dog.y = F.dog.ty = 500; const h = k < 7 ? new Finger(r) : new LIB.Handler({ lag: .2, wob: 12 }); const stay = [0, 0, 0, 0]; run(F, 20, (q, dt) => { h.step(F, dt, r); F.sheep.forEach((s, i) => { stay[i] = s.mode === 'field' && Math.min(s.x, 1000 - s.x) < 130 && Math.min(s.y, 1000 - s.y) < 130 ? stay[i] + dt : 0; worst = Math.max(worst, stay[i]); }); }); } return worst < 6 ? '' : 'one of them stayed for ' + worst.toFixed(1) + ' s'; },
  'he does not stand in a sheep'() { let t = 0, all = 0; for (let k = 1; k < 9; k++) { const r = rng(k * 7919), { F } = field(r), h = new Finger(r, { px: 600 }); run(F, 15, (q, dt) => { h.step(F, dt); all += dt; if (F.sheep.some(s => s.mode === 'field' && hyp(s.x - F.dog.x, s.y - F.dog.y) < 26)) t += dt; }); } return t / all < .02 ? '' : (t / all * 100).toFixed(1) + '% of the time'; },
  'nonsense does not break it (60 wild runs: random steps, barks, walls, gates, numbers)'() {
    for (let k = 1; k <= 60; k++) {
      const r = rng(k * 101), { F, g } = field(r, { engine: k % 2 === 0, gate: k % 3 ? undefined : { x: 40, nx: -1 }, sheep: () => ({ r: .9 + r() * .4 }) }); if (k % 4 === 0) F.walls.push({ x0: 200 + r() * 500, y0: 200, x1: 300 + r() * 400, y1: 800, w: 14 }); let x = 0, y = 0, vx = 0, vy = 0;
      run(F, 12, (t, dt) => { if (r() < .05) { vx = (r() - .5) * 6000; vy = (r() - .5) * 6000; } if (r() < .02) { x = r() * 1400 - 200; y = r() * 1400 - 200; F.point(x, y, true); } x = Math.max(-300, Math.min(1300, x + vx * dt)); y = Math.max(-300, Math.min(1300, y + vy * dt)); if (r() < .004) F.bark(); if (r() < .01) F.lie(); else if (r() < .7) F.point(x, y); if (r() < .003) g.shut = !g.shut; if (r() < .003) g.pull = r() * 4; if (r() < .003) F.calm(r(), 300); if (r() < .002) F.k.R = 60 + r() * 400; }, [1 / 30, 1 / 60, 1 / 120, 1 / 240][k % 4]);
      if (!inBox(F) || !(F.dog.x === F.dog.x && F.spread === F.spread)) return 'run ' + k + ': ' + JSON.stringify(F.sheep.filter(s => !(s.x >= F.box.x0 - .5 && s.x <= F.box.x1 + .5 && s.y >= F.box.y0 - .5 && s.y <= F.box.y1 + .5)).map(s => [s.mode, s.x, s.y, s.a]).slice(0, 3));
    } return '';
  },
};
function cost() { // milliseconds for one step with 24 sheep, a dog at work and a queue
  const best = []; for (let k = 0; k < 5; k++) { const r = rng(k + 1), { F } = field(r, { engine: true }), h = new LIB.Handler({ lag: .2 }); let t = 0, n = 0; for (let i = 0; i < 600; i++) { h.step(F, 1 / 60, r); const a = performance.now(); F.step(1 / 60); t += performance.now() - a; n++; } best.push(t / n); } return pct(best, .5);
}

const API = { field, bunch, trial, groups, rng, pct, mean, HANDS, CHECKS, PROMISES, Finger, Hold, Wipe, Wave, NOTES, EIGHTH, PX, LIB };
if (!node) { root.FlockTest = API; return; }
module.exports = API;

// ---- the command line
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads'), SPEEDS = [260, 340, 430, 540, 660, 800, 1000];
if (!isMainThread && workerData && workerData.flocktest) {
  parentPort.on('message', j => {
    const o = { tune: j.tune, gate: j.gate, dt: j.dt, engine: j.engine }; let out;
    if (j.check) out = j.seeds.map(s => CHECKS[j.check](s, o));
    else if (j.promise) { try { out = PROMISES[j.promise](); } catch (e) { out = String(e.stack).split('\n').slice(0, 2).join(' '); } }
    else { const [max, make] = j.px ? [75, r => new Finger(r, { px: j.px, push: 1, lo: 0, hi: 5000 })] : HANDS[j.hand]; out = j.seeds.map(s => { const m = trial(s, make, Object.assign({ max }, o)); delete m.F; return m; }); }
    parentPort.postMessage({ id: j.id, out });
  });
} else if (require.main === module) main();

function pool(jobs) { // spread the work over the cores
  const n = Math.min(jobs.length, Math.max(2, require('os').cpus().length)), res = new Array(jobs.length); let next = 0, left = jobs.length;
  return new Promise((ok, no) => { for (let i = 0; i < n; i++) { const w = new Worker(__filename, { workerData: { flocktest: 1 }, argv: process.argv.slice(2) }); const give = () => { if (next < jobs.length) w.postMessage(Object.assign({ id: next }, jobs[next++])); else w.terminate(); }; w.on('message', m => { res[m.id] = m.out; left--; if (!left) ok(res); give(); }); w.on('error', no); give(); } });
}
async function main() {
  const n = +arg('n', 60), only = arg('only', ''), has = k => process.argv.includes('--' + k), o = { tune: arg('tune') ? JSON.parse(arg('tune')) : undefined, engine: has('engine'), dt: arg('fps') ? 1 / arg('fps') : undefined }, t0 = Date.now(), seeds = []; for (let s = 1; s <= n; s++) seeds.push(s * 7919);
  const f = (x, d = 1, w = 6) => (x === x && x !== undefined ? x.toFixed(d) : '-').padStart(w), cut = 10, jobs = [], names = has('promises') ? [] : Object.keys(HANDS).filter(k => !only || only.split(',').some(q => k.includes(q)));
  for (const hand of names) for (let i = 0; i < n; i += cut) jobs.push(Object.assign({ hand, seeds: seeds.slice(i, i + cut) }, o));
  if (names.length) {
    const res = await pool(jobs), by = {}; jobs.forEach((j, i) => (by[j.hand] = by[j.hand] || []).push(...res[i]));
    console.log('hand                  limit  all over  (typical)  median   p90   first  unbroken  splits  baulk  quit  flips twitch  jerk  overlap corner  scattered');
    for (const k of names) {
      const R = by[k], ok = R.filter(q => q.done === 24), T = ok.map(q => q.t), bad = R.filter(q => q.bad || q.out).length;
      console.log(k.padEnd(21), (HANDS[k][0] + ' s').padStart(5), (ok.length + '/' + n).padStart(8), f(pct(R.map(q => q.done), .5), 0, 8), '   ', f(pct(T, .5)), f(pct(T, .9)), f(pct(R.map(q => q.first).filter(x => x === x), .5)), '  ', f(ok.length ? ok.filter(q => q.gap <= .6).length / ok.length * 100 : NaN, 0, 4) + '%', '  ', f(R.filter(q => q.splits).length / n * 100, 0, 4) + '%', f(mean(R.map(q => q.balk))), f(mean(R.map(q => q.quit)), 1, 5), f(mean(R.map(q => q.flips)), 1, 6), f(mean(R.map(q => q.twitch)), 2, 6), f(mean(R.map(q => q.jerk)), 0, 5), f(mean(R.map(q => q.over)), 1, 7), f(Math.max(...R.map(q => q.corner)), 1, 6), f(mean(R.map(q => q.wide)) * 100, 0, 8) + '%', bad ? '  BAD ' + bad : '');
    }
  }
  if (!only && !has('promises')) {
    const sj = SPEEDS.map(px => Object.assign({ px, seeds }, o)), sr = await pool(sj); console.log('\nthe same person, only faster (px/s on the glass)  ' + SPEEDS.map(v => f(v, 0, 7)).join('')); console.log('  median time, s                                  ' + sr.map(R => f(pct(R.filter(q => q.done === 24).map(q => q.t), .5), 1, 7)).join('')); console.log('  all over within 75 s                            ' + sr.map(R => f(R.filter(q => q.done === 24).length / n * 100, 0, 6) + '%').join(''));
    const cj = Object.keys(CHECKS).map(check => Object.assign({ check, seeds }, o)), c = await pool(cj); console.log(''); const say = { liestart: 'lie down 3 s at the start: spread falls by', liebark: 'bark in the middle, then lie down 3 s: spread falls by', liecharge: 'charge through, then lie down 3 s: spread falls by', charge: 'charge through a bunch at 900 px/s: spread grows to x', flow: 'walk behind at 300 px/s for 3 s: units flowed', rest: 'finger resting behind them for 4 s: units flowed' };
    cj.forEach((j, i) => { const p = j.check.startsWith('lie') ? 100 : 1, d = j.check === 'charge' ? 2 : 0; console.log(say[j.check].padEnd(58), 'median', f(pct(c[i], .5) * p, d), '  worst tenth', f(pct(c[i], .1) * p, d), p > 1 ? '(per cent)' : ''); });
  }
  if (!only) { const pj = Object.keys(PROMISES).map(promise => ({ promise })), p = await pool(pj); let no = 0; console.log(''); pj.forEach((j, i) => { if (p[i]) no++; console.log(p[i] ? 'BROKEN' : 'ok    ', j.promise + (p[i] ? ': ' + p[i] : '')); }); console.log(`${pj.length - no} of ${pj.length} promises kept`); console.log('one step with 24 sheep: ' + cost().toFixed(4) + ' ms'); }
  console.log('\n' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
}
})(typeof window !== 'undefined' ? window : globalThis);
