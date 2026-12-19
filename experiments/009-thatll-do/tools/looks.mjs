// Contact sheets of several places on several screens, one after another, through tools/play.mjs.
// node tools/looks.mjs --html dist/eng.html --shapes phone,mac,side --seed 2 [--zoom .55] [--lines] village=6,10,17,22 marsh=6,12,22,44
// Writes shots/now/<place>-<shape>.png and prints errors (with --lines also everything said).
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), a = {}, jobs = [];
for (let i = 2; i < process.argv.length; i++) { const v = process.argv[i]; if (v.startsWith('--')) { const n = process.argv[i + 1]; a[v.slice(2)] = n === undefined || n.startsWith('--') || n.includes('=') ? true : (i++, n); } else jobs.push(v.split('=')); }
const shapes = String(a.shapes || 'phone,mac,side').split(','), list = jobs.flatMap(([id, at]) => shapes.map(s => ({ id, at, s }))); fs.mkdirSync(path.join(root, 'shots/now'), { recursive: true });
const one = j => new Promise(ok => {
  const args = ['tools/play.mjs', '--html', a.html || 'dist/eng.html', '--place', j.id, '--shape', j.s, '--seed', a.seed || '1', '--at', j.at, '--sheet', a.sheet || String(j.at.split(',').length), '--zoom', a.zoom || '.55', '--out', `shots/now/${j.id}-${j.s}${a.tag ? '-' + a.tag : ''}`];
  if (a.dpr) args.push('--dpr', a.dpr); if (a.eval) args.push('--eval', a.eval); if (a.still) args.push('--still');
  const p = spawn('node', args, { cwd: root }); let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d); p.on('close', code => ok(`${j.id} ${j.s}: ${code ? 'exit ' + code + ' ' + out.slice(-400) : (a.lines ? '\n' + out : (/errors[^\n]*/.exec(out) || ['?'])[0])}`));
});
let i = 0; const res = []; await Promise.all(Array.from({ length: Math.min(1, list.length) }, async () => { while (i < list.length) { const k = i++; res[k] = await one(list[k]); } })); console.log(res.join('\n'));
