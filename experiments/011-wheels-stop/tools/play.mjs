#!/usr/bin/env node
/* Turn-based driver for the real game in a real headless Chrome (software WebGL).

   node tools/play.mjs --name <yours> start [--size 960x540] [--url "?mission=x"] [--page dev/hud.html] [--dist] [--touch] [--dpr 1] [--inset top,right,bottom,left]
     --touch   a phone: touch events, (hover: none) and (pointer: coarse), an iPhone Duo's screen. Sizes: 382x580 594x368 669x867 951x585
   node tools/play.mjs --name <yours> <command> ...      several commands may be chained with "," e.g.
       ... down ArrowDown , adv 0.5 , up ArrowDown , adv 1 , state , shot a.png

   Commands
     adv <s>            advance the virtual clock by s seconds (manual mode; keys held stay held)
     down|up <Key>      hold / release a key (Playwright names: ArrowUp, KeyG, Space, Escape, KeyR ...)
     press <Key>        tap a key          type <text>
     click <css|x,y>    click a selector or a viewport coordinate      move <x,y>   mouse move
     touch <id> down|move|up <x,y>   one finger; several ids at once are several fingers. It stays down until up
     tap <css|x,y>      a finger, briefly          drag <x,y> <x,y> [ms]   a finger from here to there
     state              compact flight state as JSON
     text               visible DOM text (screens, panels, captions)
     shot <file.png>    screenshot (then Read the file to look at it)
     eval <js>          evaluate JS in the page, prints JSON (window.__ws is the debug API). Quote the JS as one argument.
     goto <url|?query>  navigate            size <WxH>
     manual <0|1>       1 (default after start) = virtual clock, 0 = real time
     wait <ms>          real-time wait
     logs               console errors/warnings and page errors since the last call
     stop               close this browser
   A browser idles out after 20 minutes. Never use someone else's --name. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SELF), '..');
const DIR = path.join(ROOT, '.play');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(n); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const flag = (n) => { const i = argv.indexOf(n); if (i < 0) return false; argv.splice(i, 1); return true; };
const name = opt('--name', 'default');
const full = path.join(DIR, `${name.replace(/[^\w-]/g, '_')}.sock`), near = path.relative(process.cwd(), full);
const sock = near.length < full.length ? near : full;   // a socket path may have about 100 characters and not one more; the short way is often there

if (flag('--daemon')) await daemon(); else await client();

async function client() {
  fs.mkdirSync(DIR, { recursive: true });
  if (argv[0] === 'start') {
    const size = opt('--size', '960x540'), url = opt('--url', ''), page = opt('--page', ''), dist = flag('--dist'), touch = flag('--touch'), dpr = opt('--dpr', '1'), inset = opt('--inset', '');
    try { await send(['stop']); } catch { /* not running */ }
    fs.rmSync(sock, { force: true });
    const log = fs.openSync(path.join(DIR, `${name}.log`), 'w');
    spawn(process.execPath, [SELF, '--daemon', '--name', name, '--size', size, '--url', url, '--page', page, '--dpr', dpr, '--inset', inset, ...(dist ? ['--dist'] : []), ...(touch ? ['--touch'] : [])], { detached: true, stdio: ['ignore', log, log] }).unref();
    for (let i = 0; i < 240; i++) { await new Promise((r) => setTimeout(r, 250)); if (fs.existsSync(sock)) { console.log(await send(['logs'])); return; } }
    console.error('daemon did not start; see', path.join(DIR, `${name}.log`)); process.exit(1);
  }
  const cmds = []; let cur = [];
  for (let i = 0; i < argv.length; i++) { if (argv[i] === ',') { cmds.push(cur); cur = []; } else cur.push(argv[i]); }
  if (cur.length) cmds.push(cur);
  for (const c of cmds) { const o = await send(c); if (o) console.log(o); if (o && o.startsWith('ERROR')) process.exitCode = 1; }
}

function send(cmd) {
  if (cmd[0] === 'shot' && cmd[1]) cmd = ['shot', path.resolve(cmd[1])];
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath: sock, method: 'POST', timeout: 170000 }, (res) => { let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => resolve(b)); });
    req.on('error', reject); req.end(JSON.stringify(cmd));
  });
}

async function daemon() {
  const { chromium } = await import('playwright-core');
  const { serve } = await import('./serve.mjs');
  const [W, H] = opt('--size', '960x540').split('x').map(Number);
  const query = opt('--url', ''), pagePath = opt('--page', ''), dist = flag('--dist'), touch = flag('--touch'), dpr = Number(opt('--dpr', '1')) || 1, inset = opt('--inset', '');
  const server = await serve(0);
  const base = `http://127.0.0.1:${server.address().port}/${dist ? 'dist/index.html' : pagePath}`;
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  // The open screen of an iPhone Duo is 669 x 951, the closed one 466 x 678 (CSS px).
  const screenOf = (w, h) => (Math.min(w, h) > 480 || Math.max(w, h) > 700 ? { width: 669, height: 951 } : { width: 466, height: 678 });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: dpr, ...(touch ? { hasTouch: true, isMobile: true, screen: screenOf(W, H) } : {}) });
  const cdp = touch ? await page.context().newCDPSession(page) : null, fingers = new Map();
  const send = (type, list) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...list].map(([id, p]) => ({ id, x: p[0], y: p[1], radiusX: 8, radiusY: 8, force: 0.5 })) });
  // A touchEnd names the fingers that go, whatever the protocol says about it; the others stay down.
  const finger = async (id, what, x, y) => { if (!cdp) throw new Error('start with --touch'); if (what === 'up') { const p = fingers.get(id); fingers.delete(id); if (p) await send('touchEnd', [[id, p]]); } else { fingers.set(id, [x, y]); await send(what === 'down' ? 'touchStart' : 'touchMove', fingers); } };
  /** Playwright takes the new window for the whole screen, and then the crease is somewhere else: a phone that is turned or has lost a toolbar keeps its screen. */
  const resize = async (w, h) => { await page.setViewportSize({ width: w, height: h }); if (!cdp) return; const s = screenOf(w, h), wide = w > h; await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: true, screenWidth: s.width, screenHeight: s.height, screenOrientation: { angle: wide ? 90 : 0, type: wide ? 'landscapePrimary' : 'portraitPrimary' } }); };
  /** Playwright's own screenshot gives the phone the screen of a window again, and the crease jumps: on a phone the picture comes straight from the browser. */
  const shoot = async (file) => { if (cdp) fs.writeFileSync(file, Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); else await page.screenshot({ path: file, timeout: 60000 }); };
  const at = async (a) => { if (/^-?[\d.]+,-?[\d.]+$/.test(a)) return a.split(',').map(Number); const b = await page.locator(a).first().boundingBox({ timeout: 4000 }); return [b.x + b.width / 2, b.y + b.height / 2]; };
  page.setDefaultTimeout(60000);
  let logs = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.stack || e}`));
  let manual = true;
  const boot = async (u) => {
    await page.goto(u, { waitUntil: 'load' });
    if (inset) await page.evaluate((v) => { ['t', 'r', 'b', 'l'].forEach((k, i) => document.documentElement.style.setProperty(`--sa${k}`, `${v[i] || 0}px`)); window.dispatchEvent(new Event('resize')); }, inset.split(',').map(Number));
    try { await page.waitForFunction(() => !window.__ws || window.__ws.ready, null, { timeout: 45000 }); } catch { logs.push('[harness] __ws.ready never became true'); }
    if (manual) await page.evaluate(() => window.__ws?.manual?.(true));
  };
  await boot(base + query);

  const quit = async () => { fs.rmSync(sock, { force: true }); try { await browser.close(); } catch { /* closing */ } process.exit(0); };   // the socket first: by the time the browser is gone, the next one of this name may have its own there
  let idle = setTimeout(quit, 20 * 60e3);
  const run = async ([c, ...a]) => {
    const rest = a.join(' ');
    switch (c) {
      case 'adv': return page.evaluate((s) => { window.__ws.advance(s); }, Number(a[0]));
      case 'down': return page.keyboard.down(a[0]);
      case 'up': return page.keyboard.up(a[0]);
      case 'press': return page.keyboard.press(a[0]);
      case 'type': return page.keyboard.type(rest);
      case 'click': if (/^\d+,\d+$/.test(a[0])) { const [x, y] = a[0].split(',').map(Number); return page.mouse.click(x, y); } return page.click(rest, { timeout: 8000 });
      case 'move': { const [x, y] = a[0].split(',').map(Number); return page.mouse.move(x, y); }
      case 'touch': { const [x, y] = a[2] ? await at(a[2]) : [0, 0]; return finger(Number(a[0]), a[1], x, y); }
      case 'tap': { const [x, y] = await at(rest); await finger(9, 'down', x, y); await finger(9, 'up'); return; }
      case 'drag': { const [x0, y0] = await at(a[0]), [x1, y1] = await at(a[1]), n = 12, ms = Number(a[2] || 200); await finger(9, 'down', x0, y0); for (let i = 1; i <= n; i++) { await new Promise((r) => setTimeout(r, ms / n)); await finger(9, 'move', x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n); } return finger(9, 'up'); }
      case 'state': return page.evaluate(() => window.__ws.summary());
      case 'text': return page.evaluate(() => document.body.innerText);
      case 'shot': fs.mkdirSync(path.dirname(a[0]), { recursive: true }); await shoot(a[0]); return `saved ${a[0]}`;
      case 'eval': return page.evaluate((s) => { const r = (0, eval)(s); return r; }, rest);
      case 'goto': return boot(a[0].startsWith('http') ? a[0] : base.split('?')[0] + a[0]);
      case 'size': return resize(...a[0].split('x').map(Number));
      case 'manual': manual = a[0] !== '0'; return page.evaluate((m) => { window.__ws?.manual?.(m); }, manual);
      case 'wait': return void (await new Promise((r) => setTimeout(r, Number(a[0]))));
      case 'logs': { const l = logs.join('\n'); logs = []; return l || '(no console errors)'; }
      case 'stop': setTimeout(quit, 50); return 'stopped';
      default: return `ERROR unknown command ${c}`;
    }
  };
  http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => (b += d)); req.on('end', async () => {
      clearTimeout(idle); idle = setTimeout(quit, 20 * 60e3);
      try { const r = await run(JSON.parse(b)); res.end(r === undefined || r === null ? '' : typeof r === 'string' ? r : JSON.stringify(r)); } catch (e) { res.end('ERROR ' + (e.message || e)); }
    });
  }).listen(sock);
}
