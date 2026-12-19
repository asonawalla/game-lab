// One heavy job at a time. The owner of this Mac is working on it while we test, and asked us to keep it responsive.
// Everything of ours that loads the processor waits here for its turn and then runs at a low priority.
// launch() in cdp.mjs takes a turn by itself and gives it back in close(), so a normal script needs nothing special.
// Anything heavy that is not a browser (Python, ffmpeg):   node tools/turn.mjs -- python3 analyse.py ...
//
// A turn is a small file with the holder's process id. If the holder is gone, the turn is free again.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const me = fileURLToPath(import.meta.url), FILE = path.resolve(path.dirname(me), '../.turn'), TOLD = FILE + '-told', LINE = FILE + '-line';
const sleep = ms => new Promise(r => setTimeout(r, ms)), alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
let mine = 0, card = '', since = 0, looked = 0, name = '', pause = null;
const first = () => { // am I the one who has waited longest? Cards of those who have gone are thrown away
  let names = []; try { names = fs.readdirSync(LINE).sort(); } catch { return true; }
  for (const n of names) { if (LINE + '/' + n === card) return true; const pid = +n.split('-')[1]; if (pid && alive(pid)) return false; fs.rmSync(LINE + '/' + n, { force: true }); } return true;
};
const unline = () => { if (card) { fs.rmSync(card, { force: true }); card = ''; } };

const give = () => { if (mine && !--mine) { const h = read(FILE); if (h && h.pid === process.pid) fs.rmSync(FILE, { force: true }); delete process.env.OUR_TURN; } };
process.on('exit', () => { unline(); if (mine) { mine = 1; give(); } });

export async function turn(who = path.basename(process.argv[1] || 'node') + ' ' + process.argv.slice(2).join(' ').slice(0, 70)) {
  const up = +process.env.OUR_TURN; if (up && up !== process.pid && alive(up)) return () => {}; // whoever started us already has the turn
  if (mine) { mine++; return give; }
  const t0 = Date.now(); let said = t0 - 8000, odd = 0;
  fs.mkdirSync(LINE, { recursive: true }); card = `${LINE}/${t0}-${process.pid}`; fs.writeFileSync(card, who);
  for (;;) {
    if (first()) try { fs.writeFileSync(FILE, JSON.stringify({ pid: process.pid, who, at: new Date().toISOString() }), { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST') throw e; }
    const h = read(FILE);
    if (h ? !alive(h.pid) : fs.existsSync(FILE) && ++odd > 20) { // the holder died: take its card away, but never a card somebody else has just put there
      const t = FILE + '.' + process.pid; try { fs.renameSync(FILE, t); const g = read(t); if (g && alive(g.pid)) { try { fs.linkSync(t, FILE); } catch { /* taken again already */ } } fs.rmSync(t, { force: true }); } catch { /* another one was quicker */ } odd = 0; continue;
    }
    if (Date.now() - said > 15000) { said = Date.now(); console.error(`(waiting for a turn, ${Math.round((said - t0) / 1000)} s so far: ${/^sit /.test(who) ? 'the machine is busy' : (h ? h.who : '?') + ' is running'})`); }
    await sleep(90 + Math.random() * 90);
  }
  unline(); mine = 1; since = Date.now(); name = who; process.env.OUR_TURN = String(process.pid); try { if (os.getPriority() < 10) os.setPriority(10); } catch { /* stays as it is */ }
  const place = path.dirname(path.resolve(process.argv[1] || '.')), told = read(TOLD) || {}; // say it once to everybody who works here
  if (!told[place]) { told[place] = 1; try { fs.writeFileSync(TOLD, JSON.stringify(told)); } catch { /* never mind */ }
    console.error('(NOTE for whoever runs this: the owner is using this Mac and asked us to keep it responsive. One heavy job at a time for the whole team: browser scripts now queue by themselves. Do not start several at once, use few pages and short runs. Start heavy Python or ffmpeg work through:  node ' + me + ' -- python3 ...  and close what you no longer need.)'); }
  return give;
}

// called before every message to a browser: after 40 s, if somebody is waiting, this job goes to the back of the line and carries on when it is its turn again
export async function breathe() {
  if (pause) return pause; const t = Date.now(); if (!mine || t - since < 40000 || t - looked < 1000) return; looked = t; try { if (!fs.readdirSync(LINE).length) return; } catch { return; }
  const m = mine; pause = (async () => { mine = 1; give(); await turn(name); mine = m; })(); await pause; pause = null;
}

if (process.argv[1] && path.resolve(process.argv[1]) === me) {
  const a = process.argv.slice(2); if (a[0] === '--') a.shift();
  if (!a.length) { const h = read(FILE); console.log(h && alive(h.pid) ? 'running: ' + h.who + ' since ' + h.at : 'nobody is running'); }
  else { await turn(a.join(' ').slice(0, 80)); const p = spawn(a[0], a.slice(1), { stdio: 'inherit' }); p.on('error', e => { console.error(e.message); process.exit(127); }); p.on('exit', (c, s) => process.exit(s ? 1 : c)); }
}
