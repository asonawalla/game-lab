// Play the whole game from the title to the label, one hand after another, as fast as one processor can, and say how long each place took.
// node tools/full.mjs [--hands good,wave,charge,still] [--seeds 1,2] [--html dist/index.html] [--shape duo] [--from place] [--until place] [--talk] [--max 900]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, SHAPES } from './cdp.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), a = {}; for (let i = 2; i < process.argv.length; i++) if (process.argv[i].startsWith('--')) { const k = process.argv[i].slice(2), v = process.argv[i + 1]; a[k] = v === undefined || v.startsWith('--') ? true : (i++, v); }
const hands = String(a.hands || 'good,wave,charge,still').split(','), seeds = String(a.seeds || '1').split(',').map(Number), html = path.resolve(root, a.html || 'dist/index.html'), shape = SHAPES[a.shape || 'duo'], max = +(a.max || 900), b = await launch(), bots = ['tools/bots.js', 'tools/hands.js'].map(f => path.join(root, f)).concat(fs.readdirSync(path.join(root, 'tools/plans')).filter(f => f.endsWith('.js')).map(f => path.join(root, 'tools/plans', f)));
async function day(hand, seed) {
  const p = await b.page('file://' + html + '?manual=1' + (a.from ? '&place=' + a.from : ''), { ...shape, dpr: 1 }); let out = '';
  try {
    await p.ev(`(()=>{let s=${seed}|0;Math.random=()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}})()`); for (const f of bots) await p.ev(fs.readFileSync(f, 'utf8')); await p.ev(`BOT.style=${JSON.stringify(hand)}`);
    const t0 = Date.now(), marks = [], talk = []; let now = 0, cur = '', done = '', nan = '';
    while (now < max && Date.now() - t0 < 150000) {
      const r = JSON.parse(await p.ev(`(()=>{G.draw=G.draw0||(G.draw0=G.draw,()=>{});const L=BOT.run(5,{until:()=>G.N&&G.N.st==='label'||G.p&&G.p.id==='${a.until||''}'});const bad=G.F.sheep.filter(s=>!(isFinite(s.x)&&isFinite(s.y)));return JSON.stringify({now:G.now,L,p:G.p.id,st:G.N&&G.N.st,over:G.over,bad:bad.length,nan:!isFinite(G.F.dog.x+Cam.x+Cam.k)})})()`)); now = r.now;
      for (const l of r.L) { const m = /^([\d.]+) == (.*)/.exec(l), n = /^([\d.]+) -- (.*)/.exec(l); if (m) marks.push([m[2], +m[1]]); else if (n) marks.push(['(' + n[2] + ')', +n[1]]); else talk.push(l); } cur = r.p; if (r.bad || r.nan) { nan = ' NaN!'; break; } if (r.st === 'label' || r.p === a.until) { done = 'label'; break; }
    }
    const P = marks.filter(m => m[0][0] !== '('), end = now, rows = P.map((m, i) => `${m[0]} ${((P[i + 1] ? P[i + 1][1] : end) - m[1]).toFixed(0)}s`); out = `${hand} seed ${seed}: ${done ? 'finished' : 'STOPPED in ' + cur} at ${(now / 60).toFixed(1)} min${nan} | ${rows.join(', ')}`;
    out += '\n   stats ' + await p.ev('JSON.stringify(Object.fromEntries(Object.entries(G.stats).map(([k,v])=>[k,Math.round(v*10)/10])))') + `\n   lines ${talk.length}, errors ${p.errors.length ? JSON.stringify(p.errors.slice(0, 3)) : 'none'}, requests ${p.requests.filter(u => !u.startsWith('file:') && !u.startsWith('data:')).length}, real seconds ${((Date.now() - t0) / 1000).toFixed(0)}`; if (a.talk) out += '\n' + talk.map(l => '     ' + l).join('\n');
  } catch (e) { out = `${hand} seed ${seed}: CRASH ${String(e).slice(0, 600)} ${JSON.stringify(p.errors.slice(0, 3))}`; } return out;
}
try { const jobs = hands.flatMap(h => seeds.map(s => [h, s])); const res = []; let i = 0; await Promise.all(Array.from({ length: Math.min(+(a.at || 1), jobs.length) }, async () => { while (i < jobs.length) { const j = i++; res[j] = await day(...jobs[j]); } })); console.log(res.join('\n')); } finally { await b.close(); }
