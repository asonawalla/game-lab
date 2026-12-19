// Glue everything into one self-contained HTML file: node tools/build.mjs [out.html] [--places 1-top,2-wall]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv.slice(2), pi = args.indexOf('--places'), only = pi >= 0 ? args[pi + 1].split(',') : null, out = path.resolve(root, args[0] && !args[0].startsWith('--') ? args[0] : 'dist/index.html');
const list = ['cloth', 'cast', 'flock', 'sound', 'lines', 'lines2', 'world', 'hud', 'bed', 'label', 'game'].map(n => `src/${n}.js`).concat(fs.readdirSync(path.join(root, 'src/places')).filter(f => f.endsWith('.js') && (!only || only.includes(f.slice(0, -3)))).sort().map(f => 'src/places/' + f), ['src/main.js']);
const STUB = { // so the game runs while a part is still being made
  sound: "const Sound = new Proxy({ muted: false, E: .125, TUNE: (() => { const A = [[392,3],[370,1],[330,2],[392,2],[440,3],[392,1],[370,2],[294,2],[330,4],[370,3],[370,1],[392,8]].map(([f, d]) => ({ f, d })); return A.concat(A); })() }, { get: (o, k) => k in o ? o[k] : () => 0 });",
  bed: 'const Bed = { steps: [], ready: true, hill() {}, back: () => Infinity, feet() {}, lift: () => 0, sleeper() {}, under() {}, over() {}, light() {}, view: () => ({ x: 1620, y: 1620, k: .15 }) };',
  label: 'const Label = { draw() {}, hit: () => false };',
};
let js = '', missing = [];
// a part that is only half written would break everybody's test page: it counts as missing until every name the engine calls is in it
const MUST = { sound: ['unlock', 'scene', 'sing', 'phrase', 'finale', 'bark', 'baa', 'say', 'radio', 'record', 'fog', 'fx', 'drive', 'flow', 'tick', 'pause', 'mute'], bed: ['hill', 'back', 'feet', 'lift', 'sleeper', 'under', 'over', 'light', 'view'], label: ['draw', 'hit'] };
const whole = (p, n) => { if (!fs.existsSync(p)) return false; if (!MUST[n]) return true; const t = fs.readFileSync(p, 'utf8'), end = t.slice(t.lastIndexOf('return')); try { new Function(t); } catch { return false; } return MUST[n].every(w => new RegExp('\\b' + w + '\\b').test(end) || new RegExp('(^|[,{;\\s])' + w + '\\s*[(:=,}]').test(t)); };
for (const f of list) { const p = path.join(root, f), n = path.basename(f, '.js'); if (whole(p, n)) js += `\n// ======== ${f}\n` + fs.readFileSync(p, 'utf8').replace(/^\s*'use strict';\s*$/m, '').replace(/^if \(typeof module.*$/gm, ''); else { missing.push(f); js += '\n' + (STUB[n] || ''); } }
const shell = fs.readFileSync(path.join(root, 'src/shell.html'), 'utf8'); const html = shell.replace('/*GAME*/', () => "'use strict';\n" + js.replace(/<\/script/g, '<\\/script'));
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, html); console.log(path.relative(root, out), (html.length / 1024).toFixed(0) + ' KB', missing.length ? 'stubs for: ' + missing.join(', ') : 'complete');
