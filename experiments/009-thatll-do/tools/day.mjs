// Play a whole day with no browser and no pictures: the game's own script on a canvas that draws nothing, and the maker's own bots.
// node tools/day.mjs [--html dist/index.html] [--day 0] [--hand good] [--seed 3] [--from bridge] [--until marsh] [--max 900]
// Prints every line with the time, the key it belongs to, and what became of each request to speak (said, cut, dropped, refused).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
try { os.setPriority(10); } catch { /* stays */ }
import { turn } from './turn.mjs'; const done1 = await turn(); // one heavy job at a time: the owner is using this Mac
const tools = path.dirname(fileURLToPath(import.meta.url)) + '/', root = path.resolve(tools, '..');
const a = {}; for (let i = 2; i < process.argv.length; i++) if (process.argv[i].startsWith('--')) { const k = process.argv[i].slice(2), v = process.argv[i + 1]; a[k] = v === undefined || v.startsWith('--') ? true : (i++, v); }
const W = +(a.w || 626), H = +(a.h || 890), seed = +(a.seed || 1), noop = () => {};
const js = /<script>\n([\s\S]*)\n<\/script>/.exec(fs.readFileSync(path.resolve(root, a.html || 'dist/index.html'), 'utf8'))[1];

const DEF = { globalAlpha: 1, lineWidth: 1, globalCompositeOperation: 'source-over', fillStyle: '#000', strokeStyle: '#000', font: '10px sans-serif', lineCap: 'butt', lineJoin: 'miter', lineDashOffset: 0, filter: 'none', shadowBlur: 0 };
const pic = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(4, Math.round(w) * Math.round(h) * 4)) });
function ctx2d(cv) {
  const t = { ...DEF, canvas: cv, measureText: s => { const w = String(s).length * 9; return { width: w, actualBoundingBoxLeft: 0, actualBoundingBoxRight: w, actualBoundingBoxAscent: 9, actualBoundingBoxDescent: 3, fontBoundingBoxAscent: 10, fontBoundingBoxDescent: 4 }; }, createImageData: pic, getImageData: (x, y, w, h) => pic(w, h), createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop }), createConicGradient: () => ({ addColorStop: noop }), createPattern: () => ({ setTransform: noop }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), getLineDash: () => [], isPointInPath: () => false };
  return new Proxy(t, { get: (o, k) => k in o ? o[k] : noop, set: (o, k, v) => { o[k] = v; return true; } });
}
const canvas = () => { const cv = { width: 300, height: 150, style: {}, addEventListener: noop, setPointerCapture: noop, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) }; let c = null; cv.getContext = () => c || (c = ctx2d(cv)); return cv; };
const main = canvas(); let clock = 0;
const store = new Map(), g = {
  console, Math, Date, JSON, setTimeout: noop, clearTimeout: noop, setInterval: noop, clearInterval: noop, requestAnimationFrame: noop, addEventListener: noop, removeEventListener: noop,
  document: { getElementById: () => main, createElement: canvas, addEventListener: noop, hidden: false, body: { append: noop }, documentElement: { style: {} } }, navigator: {}, performance: { now: () => clock }, innerWidth: W, innerHeight: H, devicePixelRatio: 1,
  Path2D: class { constructor() { for (const k of ['moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'arc', 'ellipse', 'rect', 'closePath', 'addPath']) this[k] = noop; } }, matchMedia: () => ({ matches: false, addEventListener: noop }), location: { search: `?manual=1&day=${a.day || 0}` + (a.from ? '&place=' + a.from : '') }, URLSearchParams,
  localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) },
};
g.window = g.self = g.globalThis = g; vm.createContext(g); const run = (s, f) => vm.runInContext(s, g, { filename: f });
run(`(()=>{let s=${seed}|0;Math.random=()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}})()`, 'seed');
run(js + '\n;Object.assign(globalThis,{G,Talk,Hud,Cam,PLACES,LINES,LINES2,Sound,World,TUNE});', 'game');
run(fs.readFileSync(tools + 'bots.js', 'utf8'), 'bots'); run(fs.readFileSync(tools + 'hands.js', 'utf8'), 'hands'); for (const f of fs.readdirSync(tools + 'plans')) if (f.endsWith('.js')) run(fs.readFileSync(tools + 'plans/' + f, 'utf8'), f);
run(`BOT.style=${JSON.stringify(a.hand || 'good')}; G.draw=()=>{}; for(let i=0;i<120&&G.jobs.length;i++){ G.jobs.shift()(); }`, 'go');
// listen at the door
run(`
  var NOTE = [], KEYOF = new Map(); for (const [d, all] of [[0, LINES], [1, LINES2]]) for (const p in all) for (const k in all[p]) all[p][k].forEach((ex, i) => KEYOF.set(ex, (p + '.' + k) + (all[p][k].length > 1 ? '[' + i + ']' : '')));
  const say0 = Talk.say; Talk.say = function (ex, pri) { const key = KEYOF.get(ex) || '?'; NOTE.push({ t: G.now, key, what: 'asked', pri: pri || 1 }); const r = say0.call(this, ex, pri); for (const e of [this.cur, ...this.q]) if (e && !e.key && e.lines[0] && e.lines[0].s === ex[0][1]) { e.key = key; e.full = ex.length; } return r; };
  var SEEN = new Set(), LOG = [];
`, 'ears');
const extra = a.state ? fs.readFileSync(path.resolve(root, a.state), 'utf8') : ''; if (extra) run(extra, 'state');
const out = [], max = +(a.max || 900); let was = {}, done = '', marks = [];
const t0 = Date.now();
while (clock / 1000 < max) {
  const r = JSON.parse(run(`(()=>{ const L = []; for (let i = 0; i < 60; i++) { const dt = 1 / 60; BOT.play(dt); G.tick(dt); const c = Talk.cur; if (c && c.n >= 0) { const l = c.lines[c.n]; if (!SEEN.has(l)) { SEEN.add(l); c.shown = (c.shown || 0) + 1; L.push([G.now, l.w, l.s, c.key || 'night', c.n, c.full || c.lines.length, G.p.id, G.t, G.over, typeof STATE === 'function' ? STATE(c.key) : '']); } } if (G.N && G.N.st === 'label') break; } const N = NOTE.splice(0); return JSON.stringify({ now: G.now, p: G.p.id, st: G.st, n: G.N && G.N.st, over: G.over, t: G.t, L, N, bad: G.F.sheep.some(s => !isFinite(s.x)) }); })()`, 'step'));
  clock = r.now * 1000; if (r.p !== was.p) { marks.push([r.p, r.now]); out.push([r.now - .001, `== ${r.p}`]); } for (const l of r.L) out.push([l[0], `${l[0].toFixed(1).padStart(6)}  ${l[1]}: ${l[2]}   {${l[3]} ${l[4] + 1}/${l[5]}, t ${l[7].toFixed(0)}, over ${l[8]}}${l[9] ? '  ' + l[9] : ''}`, l[3], l[4], l[5]]); for (const n of r.N) if (a.asked) out.push([n.t - .0001, `        asked ${n.key} pri ${n.pri}`]);
  was = r; if (r.bad) { done = 'NaN'; break; } if (r.n === 'label') { done = 'label'; break; } if (a.until && r.p === a.until) { done = 'until'; break; }
}
out.sort((x, y) => x[0] - y[0]); console.log(`day ${a.day || 0}, hand ${a.hand || 'good'}, seed ${seed}: ${done || 'STOPPED in ' + was.p} at ${(clock / 60000).toFixed(1)} min, real ${((Date.now() - t0) / 1000).toFixed(0)} s`);
console.log(marks.map((m, i) => `${m[0]} ${((marks[i + 1] ? marks[i + 1][1] : clock / 1000) - m[1]).toFixed(0)}s`).join(', ')); console.log(run('JSON.stringify(Object.fromEntries(Object.entries(G.stats).map(([k,v])=>[k,Math.round(v*10)/10])))', 'stats'));
if (!a.quiet) for (const o of out) console.log(o[1]);
// exchanges that lost their last line
const seen = new Map(); for (const o of out) if (o[2]) { const q = seen.get(o[2]) || { n: 0, of: o[4] }; q.n = Math.max(q.n, o[3] + 1); seen.set(o[2], q); } const cut = [...seen].filter(([, q]) => q.n < q.of).map(([k, q]) => `${k} (${q.n} of ${q.of})`); console.log('CUT SHORT: ' + (cut.join(', ') || 'none'));
