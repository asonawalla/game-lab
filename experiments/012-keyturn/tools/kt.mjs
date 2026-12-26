// CLI for the shared browser daemon. Run with no arguments for help.
import path from 'node:path';
const [, , op, id, ...rest] = process.argv;
const HELP = `node tools/kt.mjs <op> <session> [args]
  open  <s> [--vp open|open-tall|closed|open-safari|closed-safari|open-tall-safari|split|WxH] [--dpr 1] [--url game/index.html?dev=1&manual=1] [--engine chrome|webkit]
  tap   <s> x y              press <s> x y [ms]         drag <s> x0 y0 x1 y1 [--hold 1]    lift <s>
  touch <s> start|move|end|cancel "[[0,x,y],[1,x,y]]"   raw fingers: list every finger on the glass (end: those that stay)
  reload <s>                 reload the page, keeping its storage
  resize <s> <vp>            fold / unfold / rotate while running
  step  <s> ms               advance the game clock (manual mode) and draw one frame
  state <s>                  compact JSON of what is on screen (window.__kt.state())
  cell  <s> id               screen x y of a hex cell   eval <s> "js"      wait <s> ms (real time)
  shot  <s> file.png         then Read the png          logs <s>  console errors since last call
  close <s>                  list`;
if (!op) { console.log(HELP); process.exit(0); }
const flags = {}, pos = [];
for (let i = 0; i < rest.length; i++) rest[i].startsWith('--') ? (flags[rest[i].slice(2)] = rest[++i]) : pos.push(rest[i]);
const map = {
  open: () => ['open', flags], tap: () => ['tap', { x: pos[0], y: pos[1] }], press: () => ['press', { x: pos[0], y: pos[1], ms: pos[2] }],
  drag: () => ['drag', { x0: pos[0], y0: pos[1], x1: pos[2], y1: pos[3], ...flags }], lift: () => ['lift', {}], resize: () => ['resize', { vp: pos[0] }], touch: () => ['touch', { type: pos[0], pts: JSON.parse(pos[1] || '[]') }], reload: () => ['reload', {}],
  step: () => ['eval', { js: `window.__kt.step(${+pos[0] || 1000})` }], state: () => ['eval', { js: 'window.__kt.state()' }],
  cell: () => ['eval', { js: `window.__kt.cellXY(${+pos[0]})` }], eval: () => ['eval', { js: pos.join(' ') }], wait: () => ['wait', { ms: pos[0] }],
  shot: () => ['shot', { path: path.resolve(pos[0]) }], logs: () => ['logs', {}], close: () => ['close', {}], list: () => ['list', {}],
};
if (!map[op]) { console.error('unknown op\n' + HELP); process.exit(1); }
const [o, body] = map[op]();
const r = await fetch(`http://127.0.0.1:${process.env.KT_PORT || 4790}/_/${o}/${id || ''}`, { method: 'POST', body: JSON.stringify(body) }).then((q) => q.json()).catch((e) => ({ error: 'daemon not reachable: ' + e.message }));
if (r.error) { console.error('ERROR ' + r.error); process.exit(1); }
console.log(typeof r.value === 'string' ? r.value : JSON.stringify(r.value !== undefined ? r.value : r));
