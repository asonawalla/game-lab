// Which part of the picture is expensive on the graphics chip? Freezes a moment and switches parts off one at a time.
// node tools/cost.mjs html place shape "setup js" "Name=js that returns an undo function;;Name2=..."
// Every frame is followed by reading one pixel back, which makes the browser wait until the chip has really finished.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep, SHAPES } from './cdp.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), [file, place, shape = 'duo', setup = '', parts = ''] = process.argv.slice(2), real = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'; if (!process.env.CHROME && fs.existsSync(real)) process.env.CHROME = real;
const b = await launch({ args: ['--headless=new', '--use-angle=metal', '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--no-first-run', '--no-default-browser-check'] }); try {
  const p = await b.page('file://' + path.resolve(root, file) + '?manual=1&place=' + place, SHAPES[shape]); await sleep(1200); await p.ev('(()=>{for(let i=0;i<160&&G.jobs.length;i++)G.jobs.shift()()})()'); if (setup) await p.ev(setup);
  await p.ev(`(()=>{const q=document.createElement('canvas');q.width=q.height=4;const x=q.getContext('2d');window.__f=()=>{const a=performance.now();G.tick(1/240);G.draw(1/240);x.drawImage(G.cv||document.querySelector('canvas'),0,0,4,4);x.getImageData(0,0,1,1);return performance.now()-a}})()`);
  const run = js => p.ev(`(()=>{const undo=(()=>{${js}})();for(let i=0;i<3;i++)__f();const iv=[];for(let i=0;i<12;i++)iv.push(__f());if(undo)undo();iv.sort((a,b)=>a-b);return +iv[6].toFixed(1)})()`);
  console.log('everything', await run(''), 'ms'); for (const q of parts.split(';;').filter(Boolean)) { const i = q.indexOf('='), name = q.slice(0, i); console.log(('without ' + name).padEnd(26), await run(q.slice(i + 1)), 'ms'); } console.log('everything again', await run(''), 'ms', p.errors.slice(0, 2).join(' | '));
} finally { await b.close(); }
