// Measure requested draws and canvas backing pixels with a virtual clock.
// These are work bounds, never a device frame-rate or battery benchmark.
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const pw = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
const engine = process.argv[2] || 'webkit';
const file = pathToFileURL(path.resolve(__dirname, '../../Riftline.html')).href;
(async () => {
  const browser = await pw[engine].launch({
    headless: true,
    ...(engine === 'webkit'
      ? { executablePath: process.env.WEBKIT_PATH }
      : { args: ['--renderer-process-limit=1'] }),
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 951, height: 585 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 3,
    });
    p.setDefaultTimeout(4300);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.addInitScript(() => {
      const clear = CanvasRenderingContext2D.prototype.clearRect;
      window.draws = { board: 0, theater: 0 };
      CanvasRenderingContext2D.prototype.clearRect = function (...args) {
        if (this.canvas.id in window.draws) window.draws[this.canvas.id]++;
        return clear.apply(this, args);
      };
    });
    const time = new Date('2026-12-26T10:00:00.000Z');
    await p.clock.install({ time: new Date(+time - 1200) });
    await p.clock.pauseAt(time);
    await p.goto(file);
    const press = async (name) => {
      const el = p.locator(name.startsWith('@') ? name.slice(1) : '[data-act="' + name + '"]').last();
      const b = await el.boundingBox();
      assert.ok(b, name);
      await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      await p.clock.runFor(150);
    };
    const count = async (id) => {
      await p.clock.runFor(180);
      const before = await p.evaluate((key) => draws[key], id);
      await p.clock.runFor(1000);
      return (await p.evaluate((key) => draws[key], id)) - before;
    };
    const measure = async () =>
      p
        .locator('#board')
        .evaluate((c) => ({ css: [c.clientWidth, c.clientHeight], pixels: c.width * c.height }));
    await p.locator('#theater.loaded').waitFor();
    await press('sound');
    const title = await count('theater');
    assert.ok(title > 0 && title <= 24);
    await press('campaign');
    await p.locator('#mini.loaded').waitFor();
    await press('deploy');
    await p.locator('#board').waitFor();
    await press('@[data-card="2"]');
    await press('@#board');
    assert.equal(await p.locator('#cap').innerText(), '1/5');
    const regular = await measure(),
      full = await count('board');
    assert.ok(regular.pixels <= 2352000);
    assert.ok(full > 0);
    await press('pause');
    assert.equal(await count('board'), 0, 'no draws behind pause');
    await press('settings');
    await press('toggle-battery');
    await press('close');
    await p.locator('.paused').waitFor();
    await press('resume');
    const battery = await measure(),
      saving = await count('board');
    assert.deepEqual(regular.css, battery.css);
    assert.ok(battery.pixels < regular.pixels * 0.45);
    assert.ok(saving >= 28 && saving <= 32 && saving < full);
    await press('pause');
    await press('settings');
    await press('toggle-motion');
    await press('close');
    await p.locator('.paused').waitFor();
    await press('save-exit');
    await p.locator('#theater.loaded').waitFor();
    const reduced = await count('theater');
    assert.equal(reduced, 0, 'title screen rests after initial paint');
    assert.deepEqual(errors, []);
    console.log(engine, JSON.stringify({ title, regular, full, battery, saving, reduced }));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
