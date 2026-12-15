// Bundles src/ into self-contained pages.
//   index.html        the game: one file, no assets, opens straight from disk
//   build/debug.html  the same page plus an error overlay and (if build/rec.txt exists) a bot recording
//                     to replay with ?t=rec, for the headless checks
// Usage: node tools/build.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), src = f => fs.readFileSync(path.join(root, 'src', f), 'utf8');
const out = path.join(root, 'build');
fs.mkdirSync(out, { recursive: true });

const scripts = ['audio.js', 'sim.js', 'gfx.js', 'game.js'].map(src).join('\n');
const shell = src('shell.html');
const make = extra => shell.replace('<!--EXTRA-->', extra || '').replace('/*SCRIPTS*/', () => scripts);

const page = make();
fs.writeFileSync(path.join(root, 'index.html'), page);

let rec = '';
try { rec = fs.readFileSync(path.join(out, 'rec.txt'), 'utf8').trim(); } catch (e) { /* no recording yet: node tools/bot.js --rec build/rec.txt */ }
const dbg = `<pre id="err" style="position:fixed;left:8px;top:8px;margin:0;z-index:9;color:#ff6b6b;background:#000c;font:12px monospace;white-space:pre-wrap;max-width:90%"></pre>
<script>window.__REC=${JSON.stringify(rec)};addEventListener('error',e=>{document.getElementById('err').textContent+=e.message+' @'+e.lineno+'\\n'});setInterval(()=>{if(window.__err)document.getElementById('err').textContent=window.__err},100);</script>`;
fs.writeFileSync(path.join(out, 'debug.html'), make(dbg));
console.log('built index.html', (page.length / 1024).toFixed(1) + ' KB', rec ? '(debug build carries a ' + rec.length + '-frame recording)' : '');
