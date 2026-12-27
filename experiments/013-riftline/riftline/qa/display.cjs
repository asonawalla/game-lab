const path = require('node:path'),
  fs = require('node:fs');
const pw = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const browserName = process.argv[2] || 'chromium',
  compact = process.argv[3] === 'fast';
const url = process.argv[4] || 'file://' + path.resolve(__dirname, '../../Riftline.html');
const folder = path.join(__dirname, '../qa-output', browserName, 'display');
fs.mkdirSync(folder, { recursive: true });
const widths = [
  [951, 585],
  [382, 580],
  [594, 368],
  [669, 867],
  [385, 571],
  [382, 618],
  [594, 406],
  [669, 902],
  [951, 620],
  [385, 609],
  [390, 844],
  [1440, 900],
  [1366, 768],
  [1440, 812],
  [320, 568],
  [667, 375],
  [768, 1024],
  [500, 500],
  [820, 1180],
  [1920, 1080],
];
const faults = [];
(async () => {
  const browser = await pw[browserName].launch({
    headless: true,
    ...(browserName === 'webkit'
      ? { executablePath: process.env.WEBKIT_PATH }
      : { args: ['--renderer-process-limit=1'] }),
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 951, height: 585 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
    });
    page.on('requestfailed', (req) =>
      console.log('failed', req.url().slice(0, 160), req.failure()?.errorText),
    );
    page.on('pageerror', (err) => {
      console.error('ERROR', err.stack?.slice(0, 1000) || err.message);
      faults.push(err.message);
    });
    page.on('console', (m) => {
      if (m.type() === 'error') console.error('console', m.text().slice(0, 150));
    });
    const now = new Date('2026-12-26T15:01:00Z');
    await page.clock.install({ time: new Date(+now - 2000) });
    await page.clock.pauseAt(now);
    page.setDefaultTimeout(3500);
    const run = async (ms) => {
      await page.clock.runFor(ms);
    };
    const act = async (s) => {
      let q = page.locator(s.startsWith('#') ? s : '[data-act="' + s + '"]').first();
      const b = await q.boundingBox();
      if (!b) {
        throw new Error(s + ' missing');
      }
      await page.touchscreen.tap(b.x + b.width * 0.5, b.y + b.height * 0.5);
      await run(200);
    };
    const check = async (name) => {
      const lst = await page.evaluate(() => {
        const box = (el) => el.getBoundingClientRect();
        let result = [];
        const sel =
          '#modal:not([hidden]) .sheet,#main:not([hidden]) .scroll-body,#main:not([hidden]) .arena-info, #battle:not([hidden]) .statusline,#battle:not([hidden]) .card-well,#battle:not([hidden]) .team,button,[class*=segment]';
        for (const el of document.querySelectorAll(sel)) {
          if (!el.clientWidth || el.closest('[hidden]') || el.closest('[inert]')) continue;
          const r = box(el),
            id = el.dataset.act || el.className;
          if (el.scrollWidth - el.clientWidth > 3)
            result.push(id + ' wide ' + (el.scrollWidth - el.clientWidth));
          const excess = el.scrollHeight - el.clientHeight;
          if (excess > 4 && el.matches('button,.statusline,.arena-info,.card-well,.scroll-body,.sheet')) {
            if (el.matches('.scroll-body,.sheet') && /auto|scroll/.test(getComputedStyle(el).overflowY)) {
              const previous = el.scrollTop;
              el.scrollTop = excess;
              if (Math.abs(el.scrollTop - excess) > 1) result.push(id + ' bottom unreachable');
              else result.push(id + ' unnecessary scroll ' + excess);
              el.scrollTop = previous;
            } else result.push(id + ' tall ' + excess);
          }
          if (
            el.matches('button:not([disabled])') &&
            !el.closest('.ops-list,.unit-list,.scroll-body,.sheet') &&
            (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)
          )
            result.push(id + ' outside');
        }
        return result;
      });
      if (lst.length) {
        console.log(name, lst.join(', '));
        faults.push(...lst.map((v) => name + ' ' + v));
      }
    };
    const shots = async (tag, sizes = widths) => {
      await page.evaluate(() => document.fonts.ready);
      for (let [width, height] of compact ? sizes.slice(0, 5) : sizes) {
        await page.setViewportSize({ width, height });
        await run(150);
        await page.waitForTimeout(65);
        const name = tag + '-' + width + 'x' + height;
        await check(name);
        if (
          process.env.RIFT_SCREENSHOTS &&
          (compact ||
            sizes.indexOf(sizes.find((a) => a[0] === width)) < 5 ||
            [1366, 390, 320].includes(width))
        ) {
          await page.screenshot({
            path: path.join(folder, name + '.png'),
            animations: 'disabled',
            timeout: 5000,
          });
        }
      }
    };
    const reset = async () => {
      await page.setViewportSize({ width: 951, height: 585 });
      await run(180);
    };
    await page.goto(url, { waitUntil: 'load' });
    await run(500);
    await shots('home');
    await reset();
    await act('campaign');
    await run(270);
    await shots('op');
    await reset();
    await act('back');
    await act('armory');
    await run(160);
    await shots('armory');
    await reset();
    await act('back');
    await act('skirmish');
    await run(220);
    await shots('skirmish');
    await reset();
    await act('deploy');
    await run(180);
    await page.waitForSelector('#board');
    await shots('battle');
    await reset();
    await act('#battle [data-card="2"]');
    await page.touchscreen.tap(356, 170);
    await run(2200);
    await act('#battle [data-card="1"]');
    await page.touchscreen.tap(356, 300);
    await run(4200);
    await act('#battle [data-card="0"]');
    await page.touchscreen.tap(356, 440);
    await run(2100);
    await shots('live', widths.slice(0, 4));
    await reset();
    await act('pause');
    await shots('pause', widths.slice(0, 4));
    console.log('Finished', browserName, 'errors:', faults.length);
    if (faults.length) process.exitCode = 1;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
