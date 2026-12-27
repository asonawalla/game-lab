// Intercept requests in the browser, using only files in dist. Hold both
// animation sheets until the first usable screen can be inspected.
// WebKit resolves document.fonts.ready on window load. These snapshots
// deliberately keep that event pending, so wait for just the menu font.
process.env.PW_TEST_SCREENSHOT_NO_FONTS_READY = '1';
const pw = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const file = path.resolve(__dirname, '../dist');
const engine = process.argv[2] || 'chromium';
const output = path.join(__dirname, '../qa-output', engine, 'loading');
fs.mkdirSync(output, { recursive: true });
const fake = 'https://riftline.test';
const errors = [];
(async () => {
  const browser = await pw[engine].launch({
    headless: true,
    ...(engine === 'webkit'
      ? { executablePath: process.env.WEBKIT_PATH }
      : { args: ['--renderer-process-limit=1'] }),
  });
  try {
    for (const variant of ['wide', 'cover', 'retry']) {
      const width = variant === 'wide' ? 951 : 382,
        height = width === 951 ? 585 : 580;
      const p = await browser.newPage({
        isMobile: true,
        hasTouch: true,
        viewport: { width, height },
        deviceScaleFactor: 1,
        serviceWorkers: 'block',
      });
      p.setDefaultTimeout(4000);
      p.on('pageerror', (e) => errors.push(e.message));
      let unlock;
      const hold = new Promise((r) => {
        unlock = r;
      });
      const replies = [];
      const safety = setTimeout(() => {
        console.log('releasing stalled assets', variant, replies);
        unlock();
      }, 8000);
      let fail = variant === 'retry';
      await p.route('**/*', async (r) => {
        const url = new URL(r.request().url());
        if (url.origin !== fake) {
          errors.push(url.origin);
          return r.abort();
        }
        const src = url.pathname;
        if (/\/(vanguard|legion)\.webp$/.test(src)) await hold;
        if (fail && src === '/assets/legion.webp') {
          fail = false;
          return r.fulfill({ status: 503, body: '' });
        }
        replies.push(src);
        return r.fulfill({ path: path.join(file, src) });
      });
      const tap = async (name) =>
        p
          .locator('[data-act="' + name + '"]')
          .last()
          .tap();
      const shot = async (tag) =>
        process.env.RIFT_SCREENSHOTS &&
        p.screenshot({ path: path.join(output, variant + '-' + tag + '.png'), animations: 'disabled' });
      try {
        await p.goto(fake + '/play.html', { waitUntil: 'domcontentloaded' });
        const canvas = p.locator('#theater');
        await canvas.waitFor();
        const poster = '/assets/opening' + (width === 951 ? '' : '-tall') + '.webp';
        const art = await canvas.evaluate(async (el) => {
          const source = getComputedStyle(el).backgroundImage;
          const pic = new Image();
          pic.src = source.slice(5, -2);
          await pic.decode();
          await document.fonts.load('700 16px Barlow');

          return [source, pic.naturalWidth];
        });
        assert.ok(art[0].includes(poster) && art[1] > 500 && replies.includes(poster), 'poster visible');
        assert.equal(await p.locator('#theater.loaded').count(), 0);
        const initial = await canvas.boundingBox();
        assert.ok(initial.width > 370 && initial.height > 380);
        await shot('waiting');
        if (variant === 'wide') {
          unlock();
          await p.locator('#theater.loaded').waitFor();
          assert.deepEqual(await canvas.boundingBox(), initial, 'same size after loading');
          assert.equal(await canvas.evaluate((el) => getComputedStyle(el).backgroundImage), 'none');
          await shot('live');
        } else {
          await tap('campaign');
          await p.locator('#mini.loaded').waitFor();
          const action = p.locator('[data-act=deploy]');
          const rect = await action.boundingBox();
          await tap('deploy');
          await p.getByText('Loading battle', { exact: true }).waitFor();
          assert.deepEqual(await action.boundingBox(), rect);
          await tap('deploy');
          await shot('busy');
          if (variant === 'cover') {
            // A back gesture while loading must not be undone by a late network response.
            await p.goBack({ waitUntil: 'commit' });
            await p.locator('#app[data-page=home]').waitFor();
            unlock();
            await p.locator('#theater.loaded').waitFor();
            assert.deepEqual(await canvas.boundingBox(), initial);
            assert.equal(await p.locator('#board').count(), 0);
            await tap('campaign');
          } else {
            unlock();
            await p.locator('#toast.visible').waitFor();
            assert.ok((await p.locator('#toast').innerText()).includes('Could not load'));
            assert.equal(await action.innerText(), 'Start mission');
            assert.equal(await action.getAttribute('aria-busy'), null);
          }
          await tap('deploy');
          await p.locator('#board').waitFor();
          assert.equal(await p.locator('#cap').innerText(), '0/5');
        }
        console.log(engine, variant, 'first frame, controls and loading OK');
      } catch (e) {
        console.error(
          'Failed',
          variant,
          p.url(),
          (
            await p
              .locator('#app')
              .innerText()
              .catch(() => '')
          ).slice(0, 500),
          replies,
          errors,
        );
        await shot('failed');
        throw e;
      } finally {
        clearTimeout(safety);
        unlock();
        await p.close();
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
