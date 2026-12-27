// Exercise defeat, replace, retry and resuming when the usual browser
// persistence APIs are unavailable. Drive the shipped game through touch.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const pw = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const engine = process.argv[2] || 'webkit';
const url = pathToFileURL(path.resolve(__dirname, '../../Riftline.html')).href;
const dir = path.resolve(__dirname, '../qa-output', engine, 'recovery');
fs.mkdirSync(dir, { recursive: true });
const errors = [];
(async () => {
  const browser = await pw[engine].launch({
    headless: true,
    ...(engine === 'webkit'
      ? { executablePath: process.env.WEBKIT_PATH }
      : { args: ['--renderer-process-limit=1'] }),
  });
  try {
    for (const mode of ['full', 'limited']) {
      const normal = mode === 'full';
      const viewport = normal ? { width: 382, height: 580 } : { width: 951, height: 585 };
      const p = await browser.newPage({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
      p.setDefaultTimeout(3700);
      p.on('pageerror', (e) => errors.push(e.message));
      if (!normal)
        await p.addInitScript(() => {
          history.replaceState = history.pushState = () => {
            throw new Error('Unavailable');
          };
          Storage.prototype.setItem = () => {
            throw new Error('Storage unavailable');
          };
        });
      const now = new Date('2026-12-26T12:00:00Z');
      await p.clock.install({ time: new Date(+now - 1200) });
      await p.clock.pauseAt(now);
      const shot = async (label) =>
        p.screenshot({ path: path.join(dir, mode + '-' + label + '.png'), animations: 'disabled' });
      const at = async (page) => p.locator('#app[data-page="' + page + '"]').waitFor();
      const use = (key) => p.locator(key[0] === '@' ? key.slice(1) : '[data-act="' + key + '"]').last();
      const tap = async (key) => {
        const item = use(key);
        await item.waitFor();
        await item.evaluate((e) => e.scrollIntoView({ block: 'nearest' }));
        const b = await item.boundingBox();
        assert.ok(b, key);
        await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
        await p.clock.runFor(98);
      };
      const fresh = async () => {
        await at('battle');
        await p.locator('#board').waitFor();
        await p.clock.runFor(200);
        assert.equal(await p.locator('#cap').innerText(), '0/5');
        assert.equal(await p.locator('#clock').innerText(), '3:00');
        assert.equal(await p.locator('#modal').isVisible(), false);
      };
      const deploy = async () => {
        await tap('@[data-card="0"]');
        await tap('@#board');
        await p.clock.runFor(490);
        assert.equal(await p.locator('#cap').innerText(), '1/5');
      };
      const lose = async () => {
        await deploy();
        const result = p.locator('.result.lost');
        for (let tick = 0; tick < 880; tick++) {
          await p.clock.fastForward(165);
          if (tick % 15 === 14 && (await result.count())) break;
        }
        await result.waitFor({ state: 'attached' });
        await p.clock.runFor(1400);
        assert.equal(await p.locator('.result-title h2').innerText(), 'Defeat');
        assert.equal(await p.locator('#modal .primary').count(), 1);
        assert.equal(await use('retry').innerText(), 'Retry battle');
        assert.equal(await p.locator('.result .red b').innerText(), '2');
        assert.equal(await p.locator('.result .blue b').innerText(), '0');
      };
      try {
        await p.goto(url);
        await p.locator('#theater.loaded').waitFor();
        await p.evaluate(() => document.fonts.ready);
        await tap('sound');
        await tap('skirmish');
        await tap('bot-3');
        await tap('mod-next');
        await tap('mod-next');
        await tap('power-2');
        const configured = new URL(p.url()).hash;
        assert.match(configured, /difficulty=ace&support=[a-z-]+&rules=blitz$/);
        await tap('deploy');
        await fresh();
        await tap('pace');
        await lose();
        if (process.env.RIFT_SCREENSHOTS) await shot('defeat');
        await tap('help');
        assert.ok(await p.locator('#tip').isVisible());
        await tap('@#tip');
        await tap('retry');
        await fresh();
        await lose();
        await tap('setup');
        await at('skirmish');
        assert.equal(new URL(p.url()).hash, configured, 'return to the same setup');
        assert.equal(await use('bot-3').getAttribute('aria-pressed'), 'true');
        await tap('deploy');
        await fresh();
        await deploy();
        await tap('pause');
        await tap('restart');
        await tap('close');
        await p.locator('.paused').waitFor();
        await tap('resume');
        assert.equal(await p.locator('#cap').innerText(), '1/5');
        await tap('pause');
        await tap('restart');
        await tap('retry');
        await fresh();
        await deploy();
        await tap('pause');
        await tap('save-exit');
        await at('home');
        assert.equal(new URL(p.url()).hash, '', 'home URL');
        assert.ok(await use('resume-save').isVisible());
        if (!normal) assert.match(await p.locator('#toast').innerText(), /before closing/);
        await tap('resume-save');
        await at('battle');
        assert.equal(await p.locator('#cap').innerText(), '1/5');
        await tap('pause');
        await tap('save-exit');
        await at('home');
        await tap('campaign');
        await tap('deploy');
        await p.locator('.confirm').waitFor();
        await tap('replace');
        await fresh();
        await tap('pause');
        assert.equal(await use('save-exit').innerText(), 'Exit battle');
        await tap('save-exit');
        await at('home');
        assert.equal(await use('resume-save').count(), 0);
        await tap('record');
        assert.equal(
          await p
            .locator('.progress-data .fact')
            .filter({ hasText: 'Battles won' })
            .locator('dd')
            .innerText(),
          '0 of 2',
        );
        await tap('close');
        await at('home');
        assert.deepEqual(errors, []);
        console.log(engine, mode, 'two defeats, retry, setup, restart, save, resume and replacement OK');
      } catch (e) {
        await shot('failed').catch(() => {});
        console.error('Failure', mode, p.url(), await p.locator('#app').innerText(), errors);
        throw e;
      } finally {
        await p.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
