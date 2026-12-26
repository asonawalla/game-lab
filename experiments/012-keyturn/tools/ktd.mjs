// Shared browser daemon. One headless Chrome serves every tester; a lock lets only a
// couple of pages burn CPU at once, so a swarm cannot bog down the machine.
//   node tools/ktd.mjs            (listens on 127.0.0.1:4790)
// Drive it with tools/kt.mjs.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +(process.env.KT_PORT || 4790);
const MAX_BUSY = +(process.env.KT_BUSY || 2), MAX_PAGES = 14, IDLE_MS = 15 * 60e3;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
// CSS-pixel page sizes. "safari" variants subtract browser chrome.
export const VP = {
  open: [890, 626], 'open-tall': [626, 890], closed: [466, 678],
  'open-safari': [890, 540], 'closed-safari': [382, 580], split: [445, 626], 'open-tall-safari': [626, 780], tiny: [360, 560],
};
const launchers = {
  chrome: () => chromium.launch({
    executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell'),
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--renderer-process-limit=4'],
  }),
  webkit: () => webkit.launch({ executablePath: process.env.KT_WEBKIT || undefined }), // wrapper that supplies WebKit's libraries
};
const browsers = {};
const browser = async (n) => {
  if (!browsers[n] || !(await browsers[n]).isConnected()) browsers[n] = launchers[n]();
  return browsers[n];
};
let busy = 0; const waiting = [];
const lock = async (fn) => {
  if (busy >= MAX_BUSY) await new Promise((r) => waiting.push(r)); else busy++;
  try { return await fn(); } finally { const n = waiting.shift(); if (n) n(); else busy--; }
};
const S = new Map();
const get = (id) => { const s = S.get(id); if (!s) throw new Error(`no session "${id}" - open it first`); s.used = Date.now(); return s; };
async function close(id) { const s = S.get(id); if (s) { S.delete(id); await s.ctx.close().catch(() => {}); } }
setInterval(() => { for (const [id, s] of S) if (Date.now() - s.used > IDLE_MS) close(id); }, 60e3).unref();

async function open(id, a) {
  await close(id);
  if (S.size >= MAX_PAGES) throw new Error('too many open sessions; close one');
  const eng = a.engine || 'chrome', [w, h] = VP[a.vp || 'open'] || a.vp.split('x').map(Number);
  const b = await browser(eng);
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +(a.dpr || 1), hasTouch: true, isMobile: true, reducedMotion: a.reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  const s = { ctx, page, logs: [], used: Date.now(), eng, cdp: eng === 'chrome' ? await ctx.newCDPSession(page) : null };
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|GL Driver/i.test(m.text())) s.logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => s.logs.push('[pageerror] ' + (e.stack || e.message)));
  page.on('requestfailed', (r) => s.logs.push('[requestfailed] ' + r.url()));
  S.set(id, s);
  const url = `http://127.0.0.1:${PORT}/${(a.url || 'game/index.html?dev=1&manual=1').replace(/^\//, '')}`;
  await page.goto(url, { waitUntil: 'load', timeout: 45000 });
  await page.waitForFunction(() => !window.__ktExpected || window.__kt, null, { timeout: 45000 }).catch(() => s.logs.push('[daemon] game did not become ready'));
  return { url, viewport: [w, h] };
}
const touch = (s, type, pts) => s.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
const settle = (s) => s.page.evaluate(() => window.__kt?.render?.());
const ops = {
  open,
  close: async (id) => { await close(id); return {}; },
  tap: async (id, a) => { const s = get(id); await s.page.touchscreen.tap(+a.x, +a.y); await settle(s); return {}; },
  press: async (id, a) => { const s = get(id); await touch(s, 'touchStart', [[+a.x, +a.y]]); await s.page.waitForTimeout(+(a.ms || 600)); await touch(s, 'touchEnd', []); await settle(s); return {}; },
  // hold=1 leaves the finger down so a drag preview can be captured; finish with "lift".
  drag: async (id, a) => {
    const s = get(id), n = +(a.steps || 10), [x0, y0, x1, y1] = [+a.x0, +a.y0, +a.x1, +a.y1];
    if (!s.cdp) { // no raw touch in this engine: send the same pointer events from inside the page
      await s.page.evaluate(async ({ n, x0, y0, x1, y1, hold }) => {
        const el = document.elementFromPoint(x0, y0), ev = (t, x, y) => (t === 'pointerdown' ? el : el.isConnected ? el : document).dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 77, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: t === 'pointermove' ? -1 : 0, buttons: t === 'pointerup' ? 0 : 1 }));
        ev('pointerdown', x0, y0); for (let i = 1; i <= n; i++) { ev('pointermove', x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n); await new Promise((r) => setTimeout(r, 12)); } if (!hold) ev('pointerup', x1, y1);
      }, { n, x0, y0, x1, y1, hold: !!a.hold });
      await settle(s); return {};
    }
    await touch(s, 'touchStart', [[x0, y0]]);
    for (let i = 1; i <= n; i++) { await touch(s, 'touchMove', [[x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]]); await s.page.waitForTimeout(12); }
    if (!a.hold) await touch(s, 'touchEnd', []);
    await settle(s); return {};
  },
  // Raw fingers, for two thumbs at once: pts is every finger on the glass now, as [[id, x, y], ...].
  touch: async (id, a) => { const s = get(id); await s.cdp.send('Input.dispatchTouchEvent', { type: { start: 'touchStart', move: 'touchMove', end: 'touchEnd', cancel: 'touchCancel' }[a.type], touchPoints: a.pts.map(([i, x, y]) => ({ id: i, x, y })) }); await settle(s); return {}; },
  // Same page, same storage, as if the player reloaded or came back later.
  reload: async (id) => { const s = get(id); await s.page.reload({ waitUntil: 'load', timeout: 45000 }); await s.page.waitForFunction(() => !window.__ktExpected || window.__kt, null, { timeout: 45000 }); return {}; },
  lift: async (id) => { const s = get(id); await touch(s, 'touchEnd', []); await settle(s); return {}; },
  resize: async (id, a) => { const s = get(id), [w, h] = VP[a.vp] || a.vp.split('x').map(Number); await s.page.setViewportSize({ width: w, height: h }); await s.page.waitForTimeout(120); await settle(s); return { viewport: [w, h] }; },
  eval: async (id, a) => ({ value: await get(id).page.evaluate(a.js) }),
  wait: async (id, a) => { await get(id).page.waitForTimeout(Math.min(20000, +a.ms)); return {}; },
  shot: async (id, a) => { const s = get(id); fs.mkdirSync(path.dirname(path.resolve(a.path)), { recursive: true }); await s.page.screenshot({ path: path.resolve(a.path), timeout: 45000 }); return { path: path.resolve(a.path) }; },
  logs: async (id) => { const s = get(id), l = s.logs.splice(0); return { logs: l }; },
  list: async () => ({ sessions: [...S.keys()], busy, waiting: waiting.length }),
};
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { setTimeout(() => process.exit(0), 3000).unref(); Promise.all(Object.values(browsers).map((b) => b.then((x) => x.close()).catch(() => {}))).then(() => process.exit(0)); });
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'POST' && u.pathname.startsWith('/_/')) {
    const [, , op, id] = u.pathname.split('/');
    let body = ''; for await (const c of req) body += c;
    const send = (code, o) => { const text = JSON.stringify(o); res.writeHead(code, { 'content-type': 'application/json' }); res.end(text); }; // an unprintable answer must fail before the headers go out
    try {
      if (!ops[op]) throw new Error('unknown op ' + op);
      const a = body ? JSON.parse(body) : {};
      const r = op === 'list' ? await ops.list() : await lock(() => ops[op](id, a));
      send(200, r ?? {});
    } catch (e) { send(500, { error: String(e.message || e).slice(0, 1500) }); }
    return;
  }
  const f = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname)));
  if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log('ktd on ' + PORT));
