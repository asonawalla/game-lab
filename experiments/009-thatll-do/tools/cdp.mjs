// Small headless-Chromium driver (Chrome DevTools Protocol, no dependencies).
// One browser, many tabs, so different screen shapes can be checked at the same time.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { turn, breathe } from './turn.mjs';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const found = [];
  const walk = (dir, depth) => {
    let names = []; try { names = fs.readdirSync(dir); } catch { return; }
    for (const n of names) {
      const p = path.join(dir, n);
      if (/^(chrome-headless-shell|headless_shell)$/.test(n)) { try { if (fs.statSync(p).isFile()) found.push(p); } catch { /* unreadable */ } }
      else if (depth > 0 && !n.startsWith('.')) { try { if (fs.statSync(p).isDirectory()) walk(p, depth - 1); } catch { /* unreadable */ } }
    }
  };
  walk(path.join(os.homedir(), 'Library/Caches/ms-playwright'), 5);
  walk(path.join(os.homedir(), '.cache/ms-playwright'), 5);
  found.sort((a, b) => b.localeCompare(a));
  const pick = found.concat(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']).find(p => fs.existsSync(p));
  if (!pick) throw new Error('No Chromium found. Set CHROME=/path/to/chrome');
  return pick;
}

export const SHAPES = {
  duo:     { w: 626, h: 890, dpr: 2, touch: true },   // iPhone Duo, open, upright
  duoland: { w: 890, h: 626, dpr: 2, touch: true },   // iPhone Duo, open, sideways
  cover:   { w: 466, h: 678, dpr: 2, touch: true },   // iPhone Duo, closed
  phone:   { w: 390, h: 760, dpr: 2, touch: true },
  side:    { w: 844, h: 390, dpr: 2, touch: true },
  mac:     { w: 1440, h: 860, dpr: 1, touch: false },
  pane:    { w: 720, h: 660, dpr: 1, touch: false },
};

// The owner is using this Mac: one browser of ours works at a time (see turn.mjs), at a low priority, and all its tabs share one process.
export async function launch(opts = {}) {
  const done = await turn(); try { return await start(opts, done); } catch (e) { done(); throw e; }
}
async function start(opts, done) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-prof-'));
  const args = ['--remote-debugging-port=0', '--mute-audio', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--allow-file-access-from-files', '--renderer-process-limit=1', '--num-raster-threads=1', '--user-data-dir=' + prof, ...(opts.args || []), 'about:blank'];
  const proc = spawn(findChrome(), args, { stdio: 'ignore' });
  const portFile = path.join(prof, 'DevToolsActivePort');
  let port = 0;
  for (let i = 0; i < 100 && !port; i++) { await sleep(50); try { port = +fs.readFileSync(portFile, 'utf8').split('\n')[0]; } catch { /* not up yet */ } }
  if (!port) { proc.kill(); throw new Error('browser did not start'); }
  return { page: pages('http://127.0.0.1:' + port), port, pid: proc.pid, close: async () => { proc.kill(); done(); await sleep(80); try { fs.rmSync(prof, { recursive: true, force: true }); } catch { /* still closing */ } } };
}
// to a browser that is already there, with whatever is open in it
export async function attach(port, pid) {
  const base = 'http://127.0.0.1:' + port, list = (await (await fetch(base + '/json/list')).json()).filter(t => t.type === 'page');
  return { page: pages(base), list, port, pid, close: async () => { try { process.kill(pid); } catch { /* gone */ } } };
}
function pages(base) {
  return async function page(url, shape = SHAPES.duo, have = null) { // have: a page that is open already
    const t = have || await (await fetch(base + '/json/new?about:blank', { method: 'PUT' })).json();
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    let id = 0, gone = null; const pend = new Map(), errors = [], logs = [], requests = [];
    const beat = setInterval(() => { if (ws.readyState === 1) ws.send(JSON.stringify({ id: ++id, method: 'Runtime.evaluate', params: { expression: '1' } })); }, 45000); beat.unref(); // a quiet connection is closed after five minutes
    ws.addEventListener('close', () => { clearInterval(beat); gone = { message: 'the connection to the browser has closed' }; for (const f of pend.values()) f({ error: gone }); pend.clear(); });
    ws.addEventListener('message', m => {
      const d = JSON.parse(m.data);
      if (d.id) { const f = pend.get(d.id); pend.delete(d.id); f && f(d); return; }
      if (d.method === 'Runtime.exceptionThrown') { const e = d.params.exceptionDetails; errors.push((e.exception && e.exception.description) || e.text); }
      if (d.method === 'Runtime.consoleAPICalled') { const s = d.params.args.map(a => a.value ?? a.description ?? '').join(' '); (d.params.type === 'error' ? errors : logs).push(s); }
      if (d.method === 'Network.requestWillBeSent') requests.push(d.params.request.url);
    });
    const send = async (method, params = {}) => { await breathe(); if (gone) throw new Error(method + ': ' + gone.message); return new Promise((res, rej) => { const i = ++id; pend.set(i, d => d.error ? rej(new Error(method + ': ' + d.error.message)) : res(d.result)); ws.send(JSON.stringify({ id: i, method, params })); }); };
    await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Network.enable')]);
    await send('Emulation.setDeviceMetricsOverride', { width: shape.w, height: shape.h, deviceScaleFactor: shape.dpr || 1, mobile: !!shape.touch });
    if (shape.touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('page: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
      return r.result.value;
    };
    const goto = async u => { await send('Page.navigate', { url: u }); for (let i = 0; i < 100; i++) { await sleep(30); try { if (await ev('document.readyState') === 'complete' && await ev('location.href') !== 'about:blank') return; } catch { /* navigating */ } } };
    const shot = async (file, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); return file; };
    // one finger (or the mouse): down / move / up
    let at = [0, 0];
    const ptr = async (kind, x, y) => {
      if (kind !== 'up') at = [x, y];
      if (shape.touch) await send('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[kind], touchPoints: kind === 'up' ? [] : [{ x: at[0], y: at[1] }] });
      else await send('Input.dispatchMouseEvent', { type: { down: 'mousePressed', move: 'mouseMoved', up: 'mouseReleased' }[kind], x: at[0], y: at[1], button: 'left', buttons: kind === 'up' ? 0 : 1, clickCount: kind === 'move' ? 0 : 1 });
    };
    const tap = async (x, y, ms = 40) => { await ptr('down', x, y); await sleep(ms); await ptr('up'); };
    const drag = async (pts, ms = 300) => { await ptr('down', ...pts[0]); const n = pts.length - 1; for (let i = 1; i <= n; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i]; const k = Math.max(2, Math.round(ms / n / 16)); for (let j = 1; j <= k; j++) { await ptr('move', ax + (bx - ax) * j / k, ay + (by - ay) * j / k); await sleep(16); } } await ptr('up'); };
    const key = async (k, code, vk) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: code || k, windowsVirtualKeyCode: vk || k.toUpperCase().charCodeAt(0), text: k.length === 1 ? k : undefined }); await sleep(20); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: code || k, windowsVirtualKeyCode: vk || k.toUpperCase().charCodeAt(0) }); };
    const resize = (w, h, dpr = shape.dpr || 1) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: !!shape.touch });
    if (url) await goto(url);
    return { send, ev, goto, shot, ptr, tap, drag, key, resize, errors, logs, requests, shape, close: () => { clearInterval(beat); try { ws.close(); } catch { /* gone */ } return fetch(base + '/json/close/' + t.id).catch(() => {}); } };
  };
}
