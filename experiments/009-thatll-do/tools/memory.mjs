// How much canvas is alive at once? iPhones give a page a few hundred megabytes of it and then start handing out blank ones.
// node tools/memory.mjs [html] [shapes, comma separated] [from place]   Plays the day with the good hand, drawing twice a second, and reports the peak and who holds what.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, SHAPES } from './cdp.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), [html = 'dist/index.html', shapes = 'duo,phone', from = ''] = process.argv.slice(2), b = await launch(), bots = ['tools/bots.js', 'tools/hands.js'].concat(fs.readdirSync(path.join(root, 'tools/plans')).filter(f => f.endsWith('.js')).map(f => 'tools/plans/' + f));
const HOOK = `(() => { const all = window.__cv = [], ce = document.createElement.bind(document); document.createElement = (n, o) => { const e = ce(n, o); if (String(n).toLowerCase() === 'canvas') { const s = (new Error().stack || '').split('\\n').slice(2, 6).map(l => (/at ([\\w.$ ]+)/.exec(l) || [])[1] || '').join(' < '); all.push({ r: new WeakRef(e), s }); } return e; };
  const OC = window.OffscreenCanvas; if (OC) window.OffscreenCanvas = class extends OC { constructor(w, h) { super(w, h); all.push({ r: new WeakRef(this), s: 'offscreen' }); } };
  window.__mem = () => { let t = 0, n = 0; const by = {}; for (const q of all) { const e = q.r.deref(); if (!e) continue; const m = e.width * e.height * 4 / 1048576; t += m; n++; by[q.s] = (by[q.s] || 0) + m; } return { t, n, by }; }; })()`;
async function one(shape) {
  const p = await b.page('about:blank', SHAPES[shape]); await p.send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK }); await p.send('Page.navigate', { url: 'file://' + path.resolve(root, html) + '?manual=1' + (from ? '&place=' + from : '') }); await new Promise(r => setTimeout(r, 700));
  for (const f of bots) await p.ev(fs.readFileSync(path.join(root, f), 'utf8')); let peak = { t: 0 }, at = '', rows = [], cur = '', t0 = Date.now(), last = 0;
  while (Date.now() - t0 < 100000) { const r = JSON.parse(await p.ev(`(()=>{for(let i=0;i<8;i++)BOT.run(.5,{until:()=>G.N&&G.N.st==='label'});const m=__mem();return JSON.stringify({t:m.t,n:m.n,by:m.by,p:G.p.id,st:G.N&&G.N.st,now:G.now,js:performance.memory?performance.memory.usedJSHeapSize/1048576:0})})()`)); if (r.t > peak.t) { peak = r; at = r.p; } if (r.p !== cur) { cur = r.p; rows.push(`${r.p} ${r.t.toFixed(0)}`); } else rows[rows.length - 1] = `${r.p} ${Math.max(r.t, +rows[rows.length - 1].split(' ')[1]).toFixed(0)}`; if (r.st === 'label') { if (last++ > 2) break; } }
  return `${shape} (dpr ${SHAPES[shape].dpr}): peak ${peak.t.toFixed(0)} MB in ${at}, ${peak.n} canvases, JS ${peak.js.toFixed(0)} MB\n   most per place, MB: ${rows.join(', ')}\n` + Object.entries(peak.by).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => '   ' + v.toFixed(1).padStart(7) + '  ' + k).join('\n') + '\n   errors ' + (p.errors.slice(0, 2).join(' | ') || 'none');
}
try { console.log((await Promise.all(shapes.split(',').map(one))).join('\n')); } finally { await b.close(); }
