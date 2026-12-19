// Sit down and play the game through a keyhole: real finger or mouse, real time, and it waits for you between moves.
// You see pictures and read what was said and heard, like a person would. Nothing of the inside is shown.
//
//   node tools/sit.mjs start NAME [--shape duo|phone|mac|side|...] [--place village] [--day 1] [--html dist/eng.html]
//   node tools/sit.mjs NAME "drag 300,600 320,420 1.5" "wait 1" "up" "wait 2" "tap"
//   node tools/sit.mjs NAME stop
//   node tools/sit.mjs keep NAME --attach PORT --browser PID [--at 300,400]   carry on with a game in a browser that is still open (add & to leave it running)
//
// Moves (pixels on the screen, seconds):
//   drag x,y x,y ... secs   put the finger down at the first point (or carry on from where it is) and go through the others. It STAYS down
//   up                      lift the finger
//   tap [x,y]               a quick tap. With a finger already down this is a second finger
//   move x,y x,y ... secs   the mouse goes through these points (screens with a mouse)
//   click [x,y]             the mouse button
//   key ArrowLeft .6        hold a key that long. key space taps it
//   wait secs               do nothing (a finger that is down stays down)
//   turn 890,626            turn or resize the screen
// The answer names one picture strip (up to six moments, left to right) and one full picture of how things stand now.
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, attach, sleep, SHAPES } from './cdp.mjs';
import { turn } from './turn.mjs';
const me = fileURLToPath(import.meta.url), root = path.resolve(path.dirname(me), '..'), dir = path.join(root, 'shots/sit'), argv = process.argv.slice(2); fs.mkdirSync(dir, { recursive: true });
const opt = {}, words = []; for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else words.push(argv[i]);
const card = n => path.join(dir, n.replace(/\W/g, '') + '.json');

if (words[0] === 'start') {
  const name = words[1], over = await turn('sit start ' + name); fs.rmSync(card(name), { force: true }); spawn('node', [me, 'keep', name, ...Object.entries(opt).flatMap(([k, v]) => ['--' + k, v])], { detached: true, stdio: 'ignore' }).unref();
  for (let i = 0; i < 160 && !fs.existsSync(card(name)); i++) await sleep(100); if (!fs.existsSync(card(name))) { console.log('it did not start'); process.exit(1); } await say(name, ['wait .6']); over();
} else if (words[0] === 'keep') await keep(words[1]); else await say(words[0], words.slice(1));

async function say(name, moves) {
  const find = () => { try { return JSON.parse(fs.readFileSync(card(name), 'utf8')); } catch { console.log('nobody called ' + name + ' is playing. Use: start ' + name); process.exit(1); } }; let c = find();
  const here = c.here ? setInterval(() => fetch('http://127.0.0.1:' + c.port, { method: 'POST', body: '["here"]', signal: AbortSignal.timeout(5000) }).catch(() => {}), 60000) : 0; // whoever waits in the queue has not gone home
  const over = moves[0] === 'stop' ? () => {} : await turn('sit ' + name); clearInterval(here); c = find();
  try { const r = await fetch('http://127.0.0.1:' + c.port, { method: 'POST', body: JSON.stringify(moves), signal: AbortSignal.timeout(120000) }); console.log(await r.text()); } catch (e) { console.log('the game did not answer this time (' + e.message + '). Nothing was played. Send the same moves once more.'); process.exit(1); } over();
}

async function keep(name) {
  const shape = SHAPES[opt.shape || 'duo'], touch = !!shape.touch, q = [opt.place ? 'place=' + opt.place : '', opt.day ? 'day=' + opt.day : ''].filter(Boolean).join('&'), old = opt.attach ? await attach(+opt.attach, +opt.browser) : null, b = old || await launch(), p = old ? await b.page(null, { ...shape, dpr: 1 }, old.list.find(t => t.url.startsWith('file:'))) : await b.page('file://' + path.resolve(root, opt.html || 'dist/eng.html') + (q ? '?' + q : ''), { ...shape, dpr: 1 }), z = old ? await b.page(null, { w: 100, h: 100, dpr: 1 }, old.list.find(t => t.url === 'about:blank')) : await b.page('about:blank', { w: 100, h: 100, dpr: 1 });
  let finger = null, at = opt.at ? opt.at.split(',').map(Number) : [shape.w / 2, shape.h / 2], n = old ? Math.max(0, ...fs.readdirSync(dir).filter(f => f.startsWith(name + '-')).map(f => +f.slice(name.length + 1, name.length + 4) || 0)) : 0, last = Date.now(), W = shape.w, H = shape.h, real = 0;
  await p.ev(`(() => { const raf = window.requestAnimationFrame.bind(window), Q = []; window.SLEEP = false; window.requestAnimationFrame = f => window.SLEEP ? (Q.push(f), 0) : raf(f); if (!window.WAKE) window.WAKE = () => { window.SLEEP = false; for (const f of Q.splice(0)) raf(f); };
    if (window.SIT) return; const L = window.SIT = []; let was = null, i = 0; const t = G.tick, at = () => +G.now.toFixed(1); G.tick = function (dt) { t.call(G, dt); const c = Talk.cur; if (c && c.n >= 0 && c.lines[c.n] !== was) { was = c.lines[c.n]; L.push([at(), 'radio', (was.w === 'P' ? 'PAULINE: ' : was.w === 'I' ? 'IDRIS: ' : was.w + ': ') + was.s]); } };
    const wrap = (k, f) => { const o = Sound[k]; if (typeof o !== 'function') return; Sound[k] = function (...a) { try { const s = f(...a); if (s) L.push([at(), 'sound', s]); } catch (e) { /* only notes */ } return o.apply(Sound, a); }; };
    wrap('fx', n => n === 'tick' || n === 'down' || n === 'paws' ? '' : n); wrap('bark', () => 'your bark'); wrap('baa', o => 'a sheep baas' + (o && o.mood ? ' (' + o.mood + ')' : '')); wrap('sing', i => 'a sheep sings note ' + (i + 1) + ' of the tune'); wrap('phrase', () => 'a music box plays a line of the tune'); wrap('finale', () => 'the tune ends'); G.manual = true; })()`);
  const frame = async () => (await p.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 })).data, down = async () => { if (touch) await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at[0], y: at[1], id: 1 }] }); finger = true; };
  const path2 = async (pts, secs) => { // through the points at an even speed, the way a hand would: a little slow at both ends
    const all = [at, ...pts], L = []; let sum = 0; for (let i = 1; i < all.length; i++) { const d = Math.hypot(all[i][0] - all[i - 1][0], all[i][1] - all[i - 1][1]); sum += d; L.push(sum); } const t0 = Date.now();
    for (;;) { const k = Math.min(1, (Date.now() - t0) / 1000 / Math.max(.05, secs)), e = k * k * (3 - 2 * k) * .5 + k * .5, d = e * sum; let i = L.findIndex(v => v >= d - 1e-6); if (i < 0) i = L.length - 1; const a = all[i], c = all[i + 1], s = L[i] - (i ? L[i - 1] : 0), u = s ? (d - (i ? L[i - 1] : 0)) / s : 1, x = a[0] + (c[0] - a[0]) * u, y = a[1] + (c[1] - a[1]) * u; at = [x, y]; if (touch) await p.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] }); else await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); if (k >= 1) break; await sleep(14); }
  };
  const num = s => s.split(',').map(Number), bad = s => { throw new Error('I do not understand: ' + s); };
  const secsOf = m => { const w = m.trim().split(/\s+/); if (/^(drag|move)$/.test(w[0])) return +w[w.length - 1] || 0; if (w[0] === 'wait') return +w[1] || 1; if (w[0] === 'key') return +w[2] || .1; return .15; };
  const act = async m => {
    const w = m.trim().split(/\s+/), k = w.shift(); if (k === 'wait') { await sleep((+w[0] || 1) * 1000); return; }
    if (k === 'drag' || k === 'move') { const s = w[w.length - 1].includes(',') ? .6 : +w.pop(), pts = w.map(num); if (!pts.length || pts.some(v => v.length !== 2 || v.some(isNaN))) bad(m); if (touch && !finger) { at = pts.shift(); await down(); await sleep(110); } if (pts.length) await path2(pts, s); else await sleep(s * 1000); return; }
    if (k === 'up') { if (finger) { await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); finger = null; } await sleep(60); return; }
    if (k === 'tap' || k === 'click') { const v = w[0] ? num(w[0]) : finger ? [Math.min(W - 30, at[0] + 90), at[1]] : at; if (!touch) { at = v; await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: v[0], y: v[1], button: 'none' }); await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: v[0], y: v[1], button: 'left', clickCount: 1 }); await sleep(50); await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: v[0], y: v[1], button: 'left', clickCount: 1 }); return; }
      if (finger) { await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at[0], y: at[1], id: 1 }, { x: v[0], y: v[1], id: 2 }] }); await sleep(50); await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await down(); } else { at = v; await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: v[0], y: v[1], id: 1 }] }); await sleep(50); await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); } await sleep(60); return; }
    if (k === 'key') { const key = w[0] === 'space' ? ' ' : w[0]; await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: w[0] === 'space' ? 'Space' : key }); await sleep((+w[1] || .06) * 1000); await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: w[0] === 'space' ? 'Space' : key }); return; }
    if (k === 'turn') { [W, H] = num(w[0]); await p.resize(W, H, 1); await sleep(200); return; } bad(m);
  };
  const play = async moves => {
    const total = moves.reduce((s, m) => s + secsOf(m), 0), count = Math.max(1, Math.min(5, Math.round(total / .9))), pics = []; let err = '', live = true; await p.ev('SIT.length = 0; WAKE(); 1'); await sleep(40); await p.ev('G.manual = false; 1'); const t0 = Date.now();
    const eye = (async () => { for (let i = 1; i <= count; i++) { while (live && Date.now() - t0 < total * 1000 * i / (count + 1)) await sleep(20); if (!live) return; pics.push([((Date.now() - t0) / 1000).toFixed(1), await frame()]); } })();
    try { for (const m of moves) await act(m); } catch (e) { err = e.message; } live = false; await eye; const took = (Date.now() - t0) / 1000; real += took; await p.ev('G.manual = true; 1'); await sleep(40); const now = await frame(); pics.push([took.toFixed(1), now]); n++;
    const base = path.join(dir, `${name}-${String(n).padStart(3, '0')}`); fs.writeFileSync(base + '-now.jpg', Buffer.from(now, 'base64')); const s = Math.min(1, 560 / W, 620 / H), w = Math.round(W * s), h = Math.round(H * s); await z.resize(pics.length * (w + 6) + 6, h + 28, 1); await z.ev(`document.body.style.cssText='margin:0;background:#111;color:#ddd;font:13px sans-serif';document.body.innerHTML='';1`);
    for (let i = 0; i < pics.length; i++) await z.ev(`new Promise(r => { const m = new Image(); m.onload = r; m.src = 'data:image/jpeg;base64,${pics[i][1]}'; m.style.cssText = 'position:absolute;width:${w}px;height:${h}px;top:22px;left:${6 + i * (w + 6)}px'; const d = document.createElement('div'); d.textContent = '${pics[i][0]} s'; d.style.cssText = 'position:absolute;top:3px;left:${8 + i * (w + 6)}px'; document.body.append(m, d); })`); await z.shot(base + '-strip.png');
    const log = JSON.parse(await p.ev('JSON.stringify(SIT)')), out = []; let run = null; for (const [t, k, s] of log) { if (k === 'sound' && run && run.s === s) { run.n++; continue; } run = { s, n: 1, t, k }; out.push(run); } const g = JSON.parse(await p.ev('JSON.stringify({now:G.now})'));
    await p.ev('SLEEP = true; 1'); return [err ? 'NOTE: ' + err : '', ...out.map(o => `  ${o.t.toFixed(1)} s  ${o.k === 'radio' ? o.s : '[' + o.s + (o.n > 1 ? ' x' + o.n : '') + ']'}`), p.errors.length ? 'ERRORS ON THE PAGE: ' + p.errors.slice(0, 3).join(' | ') : '', `clock ${Math.floor(g.now / 60)}:${String(Math.floor(g.now % 60)).padStart(2, '0')}   finger ${touch ? finger ? 'down at ' + at.map(Math.round) : 'up' : 'is a mouse at ' + at.map(Math.round)}   screen ${W}x${H}`, 'strip: ' + base + '-strip.png', 'now:   ' + base + '-now.jpg'].filter(Boolean).join('\n');
  };
  let chain = Promise.resolve(); const end = async () => { srv.close(); fs.rmSync(card(name), { force: true }); await b.close(); process.exit(0); };
  const srv = http.createServer((req, res) => { let s = ''; req.on('data', d => s += d); req.on('end', () => { last = Date.now(); const m = JSON.parse(s || '[]'); if (m[0] === 'stop') { res.end('stopped'); end(); return; } if (m[0] === 'here') { res.end('yes'); return; } chain = chain.then(async () => { try { res.end(await play(m.length ? m : ['wait .1'])); } catch (e) { res.end('something went wrong: ' + e.message); } last = Date.now(); }); }); });
  srv.listen(0, '127.0.0.1', () => fs.writeFileSync(card(name), JSON.stringify({ port: srv.address().port, pid: process.pid, here: 1 }))); setInterval(() => { if (Date.now() - last > 12 * 60000) end(); }, 20000);
}
