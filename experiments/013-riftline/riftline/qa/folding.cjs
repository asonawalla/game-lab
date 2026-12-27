const assert = require('node:assert/strict'),
  path = require('node:path'),
  fs = require('node:fs');
const pw = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const name = process.argv[2] || 'webkit';
const folder = path.join(__dirname, '../qa-output', name);
fs.mkdirSync(folder, { recursive: true });
const url = 'file://' + path.resolve(__dirname, '../../Riftline.html');
(async () => {
  const b = await pw[name].launch({
    headless: true,
    ...(name === 'webkit'
      ? { executablePath: process.env.WEBKIT_PATH }
      : { args: ['--renderer-process-limit=1'] }),
  });
  try {
    const p = await b.newPage({
      viewport: { width: 951, height: 585 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 1,
    });
    p.setDefaultTimeout(4400);
    const now = new Date('2026-12-26T00:30:00Z');
    await p.clock.install({ time: new Date(+now - 1500) });
    await p.clock.pauseAt(now);
    const faults = [];
    p.on('pageerror', (e) => {
      console.error(e.message);
      faults.push(e.message);
    });
    const step = (ms) => p.clock.runFor(ms);
    const touch = async (s) => {
      const el = p.locator(s.startsWith('#') ? s : '[data-act="' + s + '"]').last();
      await el.evaluate((t) => t.scrollIntoView({ block: 'nearest' }));
      const box = await el.boundingBox();
      assert.ok(box, s);
      await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await step(275);
    };
    const shot = async (tag) => {
      if (!process.env.RIFT_SCREENSHOTS) return;
      await p.screenshot({ path: path.join(folder, 'fold-' + tag + '.png'), animations: 'disabled' });
    };
    const resize = async (w, h, top = 0, btm = 0, left = 0, right = 0) => {
      await p.setViewportSize({ width: w, height: h });
      await p.evaluate(
        (insets) => {
          for (const [key, val] of Object.entries(insets))
            document.documentElement.style.setProperty('--' + key, val + 'px');
        },
        { top, btm, left, right },
      );
      await step(180);
      // WebKit may deliver the orientation event after setViewportSize.
      // Wait for an actual relayout as well as the media queries to settle.
      await p.waitForFunction(
        ([w, h]) => {
          const app = document.querySelector('#app');
          if (app.clientWidth !== w || app.clientHeight !== h) return false;
          if (app.dataset.page !== 'battle') return true;
          const field = document.querySelector('#board');
          const box = field.getBoundingClientRect();
          return Math.abs(box.width - field.width) < 1 && Math.abs(box.height - field.height) < 1;
        },
        [w, h],
        { polling: 40, timeout: 3000 },
      );
      await p.waitForTimeout(40);
    };
    const check = async (mode) => {
      const r = await p.evaluate(() => {
        const app = document.querySelector('#app'),
          fold = app.dataset.fold || 'single';
        const board = document.querySelector('#board'),
          D = (el) => el.getBoundingClientRect(),
          cards = [...document.querySelectorAll('[data-card]')];
        const map = D(board),
          buttons = cards.map(D);
        const faults = [];
        for (const e of document.querySelectorAll(
          '.unit-card,.card-well,.hud,.power-button,.statusline,.meter,.team,.supplies,.deck,.cards',
        )) {
          let box = D(e);
          if (e.scrollWidth - e.clientWidth > 2 || e.scrollHeight - e.clientHeight > 5)
            faults.push(
              e.className + ' overflow ' + [e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight],
            );
          if (box.top < 0 || box.left < 0 || box.right > innerWidth + 0.1 || box.bottom > innerHeight + 0.1)
            faults.push(e.className + ' offscreen');
        }
        if (
          fold === 'book' &&
          (map.right > innerWidth / 2 - 4 || buttons.some((t) => t.left < innerWidth / 2 + 4))
        )
          faults.push('over book hinge');
        if (
          fold === 'table' &&
          (map.bottom > innerHeight / 2 - 4 || buttons.some((t) => t.top < innerHeight / 2 + 4))
        )
          faults.push('over table hinge');
        return {
          fold,
          map: [map.x, map.y, map.width, map.height],
          card: [buttons[0].width, buttons[0].height],
          faults,
        };
      });
      console.log(name, mode, r.fold, 'board', r.map.join(','), 'card', r.card.join(','), r.faults);
      faults.push(...r.faults);
      await shot(mode);
      return r;
    };
    await p.goto(url);
    await step(550);
    await p.evaluate(() => document.fonts.ready);
    await touch('settings');
    await touch('layout-2');
    await shot('settings');
    await touch('close');
    await touch('campaign');
    await touch('deploy');
    await p.waitForSelector('#board');
    const r = await check('book');
    assert.equal(r.fold, 'book');
    await touch('#battle [data-card="2"]');
    await p.touchscreen.tap(r.map[0] + r.map[2] / 2, r.map[1] + r.map[3] / 2);
    await step(1700);
    assert.equal(await p.locator('#cap').textContent(), '1/5');
    await resize(669, 867);
    const t = await check('table');
    assert.equal(t.fold, 'table');
    await touch('#battle [data-card="0"]');
    await p.touchscreen.tap(t.map[0] + t.map[2] / 2, t.map[1] + t.map[3] * 0.23);
    await step(2800);
    assert.equal(await p.locator('#cap').textContent(), '2/5');
    for (const [mode, w, h, top, bottom, left, right, expected] of [
      ['book-safe', 951, 620, 24, 21, 18, 18, 'book'],
      ['table-safe', 669, 902, 44, 27, 0, 0, 'table'],
      ['closed', 382, 580, 0, 0, 0, 0, 'single'],
      ['closed-safe', 382, 618, 41, 20, 0, 0, 'single'],
      ['small-safe', 594, 406, 0, 21, 25, 25, 'single'],
      ['splitview', 385, 571, 0, 0, 0, 0, 'single'],
      ['book-back', 951, 585, 0, 0, 0, 0, 'book'],
    ]) {
      await resize(w, h, top, bottom, left, right);
      const result = await check(mode);
      assert.equal(result.fold, expected);
    }
    await touch('pause');
    await touch('settings');
    await touch('layout-1');
    await touch('close');
    await touch('resume');
    const after = await check('flat');
    assert.equal(after.fold, 'single');
    await touch('pause');
    await touch('settings');
    await touch('layout-2');
    await touch('close');
    for (const [w, h, tag] of [
      [951, 585, 'book'],
      [669, 867, 'table'],
    ]) {
      await resize(w, h);
      const overlay = async (title) => {
        const box = await p.locator('.sheet').boundingBox();
        const scroll = await p
          .locator('.sheet')
          .evaluate((el) => [el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth]);
        if (tag === 'book') assert.ok(box.x >= w / 2 + 5, title + ' crosses book hinge');
        else assert.ok(box.y >= h / 2 + 5, title + ' crosses table hinge');
        console.log(name, tag, title, 'scroll', scroll);
        if (scroll[1] > 1) faults.push(tag + ' ' + title + ' horizontal scroll');
        await shot(tag + '-' + title);
      };
      await overlay('pause');
      await touch('settings');
      await overlay('options');
      await touch('close');
      await touch('army-modal');
      await touch('unit-5');
      await overlay('armory');
      await touch('close');
      await touch('manual');
      await overlay('manual');
      await touch('close');
    }
    await touch('resume');
    await touch('pause');
    await touch('save-exit');
    await resize(594, 368);
    await shot('resume-small');
    await touch('armory');
    await touch('unit-5');
    await shot('last-unit');
    console.log(name, 'total faults', faults.length);
    assert.deepEqual(faults, []);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
