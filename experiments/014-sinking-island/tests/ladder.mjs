// Matches between levels and beginner-like bots.  node tests/ladder.mjs [secondsPerPair] [hardMs] [pair,pair]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import '../src/engine.js';
const I = globalThis.Isle;
const rngOf = s => { let a = s >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const all = p => p.p[p.t].flatMap(f => I.moves(p, f).flatMap(t => I.sinks(p, f, t).map(s => ({ f, t, s }))));
const adj = (a, b) => Math.max(Math.abs((a / 7 | 0) - (b / 7 | 0)), Math.abs(a % 7 - b % 7)) === 1;
const BOTS = {
  random: (p, r) => { const a = all(p); return a[r() * a.length | 0]; },
  // first-timer: looks at a handful of turns, likes open space for the piece just moved, likes sinking next to a rival
  novice: (p, r) => { let best, bv = -99; for (let k = 0; k < 12; k++) { const m = BOTS.random(p, r), q = I.play(p, m), v = I.room(q, m.t) + 2 * p.p[1 - p.t].filter(s => adj(s, m.s)).length + r() * 2; if (v > bv) { bv = v; best = m; } } return best; },
  // regular: weighs every piece's room on both sides over every turn, with some noise, but never counts territory
  casual: (p, r) => { let best, bv = -99; const f = [-6, -2.5, -1, 0, .5, .8, 1, 1.1, 1.2]; for (const m of all(p)) { const q = I.play(p, m), v = q.p[p.t].reduce((s, x) => s + f[I.room(q, x)], 0) - q.p[1 - p.t].reduce((s, x) => s + f[I.room(q, x)], 0) + r() * 1.6; if (v > bv) { bv = v; best = m; } } return best; },
};
const W1 = { t1: [0.15, 0.25], t2: [0.35, 0.35], c: [0.1, 0.1], m: [1.2, 1.2] };
// custom levels: w<loose> = full judgement, one turn deep; s<loose> = simple judgement; d<loose> = two turns deep
const custom = n => /^[wsd][\d.]+$/.test(n) ? { w: n[0] === 's' ? W1 : I.W, loose: +n.slice(1), depth: n[0] === 'd' ? 2 : 1, ms: 60 } : null;
const mover = (n, ms) => BOTS[n] || (custom(n) && ((p, r) => I.think(p, custom(n), r))) || ((p, r) => I.think(p, n, r, { ms }));
if (!isMainThread) {
  const { a, b, secs, ms, seed } = workerData, r = rngOf(seed), A = mover(a, ms), B = mover(b, ms), t0 = performance.now(); let w = 0, n = 0, len = 0, cut = 0;
  while (performance.now() - t0 < secs * 1000) { let p = I.start(0), k = 0, c = -1; const me = n % 2; while (I.winner(p) < 0) { p = I.play(p, (p.t === me ? A : B)(p, r)); k++; if (c < 0 && I.cutOff(p)) c = k; } if (I.winner(p) === me) w++; n++; len += k; cut += k - (c < 0 ? k : c); }
  parentPort.postMessage({ w, n, len, cut });
} else {
  const secs = +process.argv[2] || 12, ms = +process.argv[3] || 60;
  const pairs = process.argv[4] ? process.argv[4].split(',').map(s => s.split('-')) : [['novice', 'random'], ['casual', 'novice'], ['easy', 'random'], ['easy', 'novice'], ['easy', 'casual'], ['medium', 'novice'], ['medium', 'casual'], ['medium', 'easy'], ['hard', 'casual'], ['hard', 'easy'], ['hard', 'medium'], ['hard', 'novice']];
  const q = pairs.map(([a, b], i) => ({ a, b, i })), out = [];
  await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) { const j = q.shift(); out[j.i] = await new Promise((y, x) => { const w = new Worker(new URL(import.meta.url), { workerData: { a: j.a, b: j.b, secs, ms, seed: 100 + j.i } }); w.on('message', y); w.on('error', x); }); } }));
  pairs.forEach(([a, b], i) => { const o = out[i]; console.log(`${a} beats ${b}`.padEnd(26), (100 * o.w / o.n).toFixed(0).padStart(4) + '%', `of ${o.n} games`.padEnd(16), `avg ${(o.len / o.n).toFixed(0)} turns, ${(o.cut / o.n).toFixed(1)} after cut-off`); });
}
