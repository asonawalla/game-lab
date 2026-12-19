// Where does a certain kind of player get stuck, and what is everybody doing there?
// node tools/stuck.mjs html hand place seconds [seed] [js that returns more to print]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, SHAPES } from './cdp.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), [html = 'dist/index.html', hand = 'charge', place = 'wall', secs = '150', seed = '1', more = '""'] = process.argv.slice(2), b = await launch(); try {
  const p = await b.page('file://' + path.resolve(root, html) + '?manual=1&place=' + place, { ...SHAPES.duo, dpr: 1 }); await p.ev(`(()=>{let s=${+seed}|0;Math.random=()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}})()`);
  for (const f of ['tools/bots.js', 'tools/hands.js'].concat(fs.readdirSync(path.join(root, 'tools/plans')).filter(f => f.endsWith('.js')).map(f => 'tools/plans/' + f))) await p.ev(fs.readFileSync(path.join(root, f), 'utf8')); await p.ev(`BOT.style=${JSON.stringify(hand)};G.draw=()=>{}`);
  for (let t = 0; t < +secs; t += +secs / 10) { const L = await p.ev(`BOT.run(${+secs / 10})`); console.log(await p.ev(`(()=>{const m={};for(const s of G.F.sheep)m[s.mode+(s.sit?'/sit':'')+(s.steer?'/steer':'')+(s.deaf?'/deaf':'')]=(m[s.mode+(s.sit?'/sit':'')+(s.steer?'/steer':'')+(s.deaf?'/deaf':'')]||0)+1;const D=G.F.dog;return [G.t.toFixed(0)+'s',G.p.id,'over '+G.over,'gate '+(G.gate?(G.gate.shut?'shut':'open')+(G.gate.eager?' eager':'')+' q'+(G.gate.q||[]).length:'none'),JSON.stringify(m),'dog '+Math.round(D.x)+','+Math.round(D.y),'flock '+Math.round(G.F.cx)+','+Math.round(G.F.cy),${more}].join(' | ')})()`)); const on = L.filter(l => / == /.test(l) && !l.endsWith(' == ' + place)); if (on.length) { console.log('moved on:', on.join(' ')); break; } }
  console.log('errors', p.errors.slice(0, 3).join(' | ') || 'none');
} finally { await b.close(); }
