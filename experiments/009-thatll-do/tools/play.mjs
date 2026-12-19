// Play the built game with a simulated hand and take pictures.
// node tools/play.mjs --shape duo --place top --at 0,1,3,8 --out shots/name [--still] [--sheet 4] [--seed 1] [--hand charge] [--eval "js"]
// Times are seconds from the start of the run. With --out NAME you get NAME.png, a contact sheet (or one picture if there is one time).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep, SHAPES } from './cdp.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), a = {}; for (let i = 2; i < process.argv.length; i++) if (process.argv[i].startsWith('--')) { const k = process.argv[i].slice(2), v = process.argv[i + 1]; a[k] = v === undefined || v.startsWith('--') ? true : (i++, v); }
const shape = SHAPES[a.shape || 'duo'], times = String(a.at || '0').split(',').map(Number), out = path.resolve(root, a.out || 'shots/play'), cols = +(a.sheet || Math.min(4, times.length)), dpr = +(a.dpr || (times.length > 1 ? 1 : shape.dpr));
const b = await launch(); try {
  const html = path.resolve(root, a.html || 'dist/index.html'), p = await b.page('file://' + html + '?manual=1' + (a.place ? '&place=' + a.place : ''), { ...shape, dpr });
  if (a.seed) await p.ev(`(()=>{let s=${+a.seed}|0;Math.random=()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}})()`);
  await p.ev(fs.readFileSync(path.join(root, 'tools/bots.js'), 'utf8')); for (const f of fs.existsSync(path.join(root, 'tools/plans')) ? fs.readdirSync(path.join(root, 'tools/plans')) : []) if (f.endsWith('.js')) await p.ev(fs.readFileSync(path.join(root, 'tools/plans', f), 'utf8')); const all = !a.place || /^(home|hill|night)/.test(a.place) ? 90 : 12; for (let i = 0; i < all; i++) if (!await p.ev('G.jobs.length ? (G.jobs.shift()(), 1) : 0')) break; if (a.eval) await p.ev(a.eval);
  if (a.hand) { await p.ev(fs.readFileSync(path.join(root, 'tools/hands.js'), 'utf8')); await p.ev(`BOT.style = ${JSON.stringify(a.hand)}`); }
  let t = 0; const pics = []; for (const T of times) { const log = await p.ev(`BOT.run(${Math.max(0, T - t)}, {still: ${!!a.still}})`); t = T; if (log.length) console.log(log.join('\n')); const r = await p.send('Page.captureScreenshot', { format: 'png' }); pics.push(r.data); }
  console.log(await p.ev(`JSON.stringify({now:+G.now.toFixed(1),st:G.st,place:G.p&&G.p.id,over:G.over,k:+Cam.k.toFixed(3),spread:Math.round(G.F.spread),stats:G.stats})`));
  if (pics.length === 1) fs.writeFileSync(out + '.png', Buffer.from(pics[0], 'base64'));
  else { const rows = Math.ceil(pics.length / cols), g = 8, z = +(a.zoom || 1), W = shape.w * z, H = shape.h * z, q = await b.page('about:blank', { w: Math.round(cols * (W + g) + g), h: Math.round(rows * (H + g) + g), dpr: 1 }); await q.ev(`document.body.style.cssText='margin:0;background:#111'`); for (let i = 0; i < pics.length; i++) await q.ev(`new Promise(r=>{const m=new Image();m.onload=r;m.src='data:image/png;base64,${pics[i]}';m.style.cssText='position:absolute;width:${W}px;height:${H}px;left:${g + (i % cols) * (W + g)}px;top:${g + Math.floor(i / cols) * (H + g)}px';document.body.append(m)})`); await q.shot(out + '.png'); }
  console.log('errors:', p.errors.length ? p.errors.slice(0, 5) : 'none', '| requests:', p.requests.filter(u => !u.startsWith('file:') && !u.startsWith('data:')).length, '|', path.relative(root, out) + '.png');
} finally { await b.close(); }
