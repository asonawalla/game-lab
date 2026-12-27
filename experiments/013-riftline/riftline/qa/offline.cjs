// Test the static build's actual service worker, media range responses and recovery.
const pw = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const fs = require('node:fs'),
  path = require('node:path'),
  http = require('node:http');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../dist');
const previous = process.env.RIFT_PREVIOUS;
const release = fs.readFileSync(path.join(root, 'sw.js'), 'utf8').match(/riftline-([a-f0-9]+)/)[1];
let upgrading = false;
const servedFiles = (folder) => [
  ...fs
    .readdirSync(folder, { withFileTypes: true })
    .filter((f) => f.isFile() && /\.(html|css|js|webmanifest)$/.test(f.name))
    .map((f) => f.name),
  ...fs.readdirSync(path.join(folder, 'assets')).map((f) => 'assets/' + f),
];
const legacy = previous ? servedFiles(previous) : [];
const names = servedFiles(root);
const types = {
  html: 'text/html',
  css: 'text/css',
  js: 'application/javascript',
  mp3: 'audio/mpeg',
  webp: 'image/webp',
  png: 'image/png',
  woff2: 'font/woff2',
  txt: 'text/plain',
  webmanifest: 'application/manifest+json',
};
const browsers = process.argv.length > 2 ? process.argv.slice(2) : ['chromium', 'webkit'];
let offline = false;
const srv = http.createServer((req, res) => {
  const key = new URL(req.url, 'http://127.0.0.1').pathname.slice(1) || 'index.html';
  if (offline || !(upgrading ? legacy : names).includes(key)) {
    res.writeHead(offline ? 503 : 404);
    res.end();
    return;
  }
  const file = path.join(upgrading ? previous : root, key);
  const length = fs.statSync(file).size;
  const headers = {
    'Content-Type': types[key.split('.').at(-1)],
    'Content-Length': length,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
  };
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  if (range) {
    let start = +range[1],
      end = range[2] ? Math.min(length - 1, +range[2]) : length - 1;
    res.writeHead(206, {
      ...headers,
      'Content-Range': 'bytes ' + start + '-' + end + '/' + length,
      'Content-Length': end - start + 1,
    });
    fs.createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  }
});
async function run(type) {
  const browser = await pw[type].launch({
    headless: true,
    ...(type === 'webkit'
      ? { executablePath: process.env.WEBKIT_PATH }
      : { args: ['--renderer-process-limit=1'] }),
  });
  try {
    offline = false;
    const ctx = await browser.newContext({
      viewport: { width: 382, height: 580 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await ctx.newPage();
    const log = (...args) => console.log(type, ...args);
    page.setDefaultTimeout(5500);
    const faults = [];
    page.on('pageerror', (e) => faults.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') log('console', m.text().slice(0, 160));
    });
    await page.addInitScript(() => {
      const orig = HTMLMediaElement.prototype.play;
      window.audioErrors = [];
      HTMLMediaElement.prototype.play = function (...args) {
        window.audioNode = this;
        const result = orig.apply(this, args);
        result.catch((e) => window.audioErrors.push(e.name + ': ' + e.message));
        return result;
      };
    });
    const home = 'http://127.0.0.1:' + srv.address().port + '/';
    const hit = async (name) =>
      page
        .locator('[data-act="' + name + '"]')
        .first()
        .tap({ timeout: 4500 });
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('riftline.battle.v1'))?.battle);
    if (previous) {
      upgrading = true;
      await page.goto(home);
      await page.waitForFunction(() => navigator.serviceWorker?.controller?.state === 'activated');
      await hit('sound');
      await hit('campaign');
      await hit('deploy');
      await page.locator('[data-card="2"]').tap();
      await page.touchscreen.tap(111, 228);
      await page.waitForTimeout(440);
      await hit('pause');
      await hit('save-exit');
      const earlier = await saved();
      assert.ok(earlier?.units.length);
      assert.equal(earlier.edition, legacy.includes('command.js') ? 2 : undefined);
      const cache = await page.evaluate(async () => (await caches.keys())[0]);
      upgrading = false;
      await page.goto(home + 'play.html');
      await page.waitForSelector('#theater.loaded');
      await page.waitForFunction(
        (id) =>
          navigator.serviceWorker?.controller?.state === 'activated' &&
          navigator.serviceWorker.controller.scriptURL.endsWith('sw.js?build=' + id),
        release,
        { timeout: 9500 },
      );
      const cacheNames = await page.evaluate(() => caches.keys());
      assert.ok(!cacheNames.includes(cache));
      assert.ok(cacheNames.includes('riftline-' + release));
      await hit('resume-save');
      await page.locator('#board').waitFor();
      await page.waitForTimeout(390);
      await hit('pause');
      const updated = await saved();
      assert.equal(updated.edition, earlier.edition ?? 1);
      assert.ok(updated.time > earlier.time);
      assert.equal(updated.units[0].goal, earlier.units[0].goal);
      assert.equal(updated.sides[0].stats.spent, earlier.sides[0].stats.spent);
      const other = await ctx.newPage();
      other.on('pageerror', (e) => faults.push(e.message));
      other.setDefaultTimeout(6000);
      await other.goto(home);
      await other.locator('[data-act=resume-save]').tap();
      await other.waitForSelector('#board');
      await page.waitForSelector('#theater.loaded');
      await other.waitForTimeout(300);
      await other.locator('[data-act=pause]').tap();
      const last = await saved();
      assert.ok(last.time > updated.time);

      // The first window is looking at a replacement prompt while the
      // second resumes again. That prompt no longer refers to the same save.
      await hit('campaign');
      await hit('deploy');
      await page.waitForSelector('[data-act=replace]');
      const stamp = () => page.evaluate(() => JSON.parse(localStorage.getItem('riftline.battle.v1'))?.stamp);
      const before = await stamp();
      await other.locator('[data-act=save-exit]').tap();
      await other.locator('[data-act=resume-save]').tap();
      await other.locator('#board').waitFor();
      await page.waitForSelector('[data-act=replace]', { state: 'hidden' });
      assert.notEqual(await stamp(), before);
      assert.ok((await saved()).units.length);
      await hit('back');
      await page.locator('[data-act=resume-save]').waitFor();
      log('replacement prompt retires on a changed checkpoint');
      await other.close();
      await page.bringToFront();
      await hit('sound');
      const opts = await page.evaluate(
        () => JSON.parse(localStorage.getItem('riftline.profile.v1')).settings,
      );
      assert.ok(opts.sound);
      log(
        'previous release, active worker migration and takeover from a second window OK',
        earlier.time,
        updated.time,
        last.time,
      );
    }
    await page.goto(home);
    log('worker support', await page.evaluate(() => [window.isSecureContext, !!navigator.serviceWorker]));
    await page.waitForFunction(() => navigator.serviceWorker?.controller?.state === 'activated', null, {
      timeout: 7500,
    });
    const deployed = await page.evaluate(async () => {
      const cache = await caches.open((await caches.keys())[0]);
      const items = await cache.keys();
      const manifest = await (await fetch('./manifest.webmanifest')).json();
      return [
        items.length,
        manifest.name,
        manifest.display,
        await caches.keys(),
        items.map((i) => new URL(i.url).pathname),
      ];
    });
    log('precache, manifest and app mode', deployed.slice(0, 4));
    const paths = names.map((n) => (n === 'sw.js' ? '/' : '/' + n));
    if (deployed[0] !== names.length)
      log(
        'missing keys',
        paths.filter((p) => !deployed[4].includes(p)),
        deployed[4],
      );
    assert.deepEqual(deployed[4].sort(), paths.sort());
    assert.equal(deployed[0], names.length);
    offline = true;
    await ctx.setOffline(true);
    await page.goto(home + '?offline-check=1');
    const range = await page.evaluate(async () => {
      const req = await fetch('./assets/line.mp3', { headers: { Range: 'bytes=9-88' } });
      return [req.status, req.headers.get('Content-Range'), (await req.arrayBuffer()).byteLength];
    });
    log('offline audio slice', range);
    assert.equal(range[0], 206);
    assert.equal(range[2], 80);
    await hit('armory');
    await hit('unit-3');
    await page.reload();
    await page.locator('.unit-tab[aria-label="Tank"][aria-pressed=true]').waitFor();
    await hit('back');
    await page.locator('#app[data-page=home]').waitFor();
    log('offline Armory link survives a reload');
    await hit('campaign');
    await hit('deploy');
    if (previous) await hit('replace');
    await page.locator('#board').waitFor();
    await page.locator('[data-card="2"]').tap();
    await page.touchscreen.tap(111, 228);
    await page.waitForTimeout(1100);
    const music = () =>
      page.evaluate(() => {
        const a = window.audioNode;
        return {
          errors: window.audioErrors,
          ready: a?.readyState,
          paused: a?.paused,
          sec: a?.currentTime,
          error: a?.error?.message,
        };
      });
    const playing = await music();
    log('playing', playing);
    await hit('pause');
    await page.waitForTimeout(230);
    assert.equal((await music()).paused, true);
    await hit('save-exit');
    // Optionally reload immediately, even before the browser completes
    // same-document navigation from #battle to the home screen.
    if (!process.env.RIFT_RACE_RELOAD) {
      await page.locator('#app[data-page="home"] [data-act=resume-save]').waitFor();
      assert.equal(new URL(page.url()).hash, '');
      assert.equal((await saved()).units.length, 1);
    }
    await page.reload();
    await page.locator('#app[data-page="home"] [data-act=resume-save]').waitFor();
    assert.equal((await saved()).units.length, 1);
    await hit('resume-save');
    await page.waitForTimeout(710);
    const resumed = await music();
    log('resumed', resumed);
    assert.match(await page.locator('#cap').innerText(), /^1\/5/);
    await hit('pause');
    await hit('settings');
    await hit('toggle-music');
    await page.locator('#modal [data-act="close"]').tap();
    await hit('resume');
    await page.waitForTimeout(150);
    assert.equal((await music()).paused, true);
    // Separately interrupt the game with no pause or exit action. The
    // home screen must recover the last order without contacting the host.
    const active = await saved();
    assert.equal(new URL(page.url()).hash, '#battle');
    await page.reload();
    await page.locator('#app[data-page="home"] [data-act=resume-save]').waitFor();
    const interrupted = await saved();
    assert.ok(interrupted.time >= active.time);
    assert.equal(interrupted.sides[0].stats.spent, active.sides[0].stats.spent);
    assert.equal(interrupted.config.index, active.config.index);
    await hit('resume-save');
    await page.locator('#board').waitFor();
    assert.equal(await page.locator('#cap').innerText(), '1/5');
    log('mid-battle offline reload restored orders');
    assert.equal(faults.length, 0, JSON.stringify(faults));
    log('offline reload, battle, save, resume, audio toggles OK');
    assert.ok(playing.sec > 0 && resumed.sec > 0 && playing.errors.length === 0, 'media clock');
  } finally {
    await browser.close();
  }
}
(async () => {
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  try {
    for (const b of browsers) {
      try {
        await run(b);
      } catch (e) {
        console.error(b, e);
        process.exitCode = 1;
      }
    }
  } finally {
    srv.closeAllConnections();
    srv.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
