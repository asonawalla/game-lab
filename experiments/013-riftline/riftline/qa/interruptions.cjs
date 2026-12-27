// Exercise a queued order across simultaneous input, folds, an interruption
// and a reload. Playwright provides the trusted primary taps. Only the
// second pointer and the cancellation path use dispatched events.
const { webkit } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const folder = path.resolve(__dirname, '../qa-output/webkit/interruptions');
fs.mkdirSync(folder, { recursive: true });
const log = console.log;
const expected = {
  'cancel-other-card': { cap: '0/5', chosen: '2' },
  'cancel-target': { cap: '0/5', chosen: '2' },
  'selected-during-rotation': { chosen: '2' },
  'target-with-secondary': { spent: 30, cap: '1/5' },
  queueRifle: { spent: 30, pending: 42 },
  paused: { spent: 30, pending: 42 },
  restartDeclined: { spent: 30, pending: 42 },
  queueCanceled: { spent: 30, pending: undefined },
  pendingRifle2: { spent: 50, pending: 45 },
  resumed: { spent: 50, pending: 45 },
  afterDispatch: { spent: 70, pending: undefined, cap: '3/5' },
  retry: { supply: '70', cap: '0/5' },
  'unaffordable-clears-prior-card': { cap: '0/5', chosen: undefined },
  'silo-invalid': { cap: '0/5', chosen: '0' },
  'small-portrait-order': { spent: 20 },
  'small-landscape-order': { spent: 20, pending: 42 },
  smallOrdersDone: { spent: 50, cap: '2/5' },
};
const errors = [];
(async () => {
  const { Layout } = await import('../src/projection.js');
  const t0 = Date.now();
  const b = await webkit.launch({ headless: true, executablePath: process.env.WEBKIT_PATH });
  const hardStop = setTimeout(() => b.close(), 105000);
  let p;
  try {
    p = await b.newPage({
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
      viewport: { width: 951, height: 585 },
    });
    p.setDefaultTimeout(3500);
    const instant = new Date('2026-12-26T02:10:00Z');
    await p.clock.install({ time: new Date(+instant - 1800) });
    await p.clock.pauseAt(instant);
    p.on('pageerror', (e) => errors.push(e.message));
    const step = (ms) => p.clock.runFor(ms);
    const shot = (tag) =>
      process.env.RIFT_SCREENSHOTS &&
      p.screenshot({ path: folder + '/' + tag + '.png', animations: 'disabled' });
    const $ = (key) =>
      key.startsWith('#') ? key : /^\d$/.test(key) ? '[data-card="' + key + '"]' : '[data-act="' + key + '"]';
    const tap = async (key, dt = 65) => {
      const loc = p.locator($(key)).last();
      await loc.evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
      const r = await loc.boundingBox(),
        x = r.x + r.width / 2,
        y = r.y + r.height / 2;
      const hit = await loc.evaluate((el, [x, y]) => el.contains(document.elementFromPoint(x, y)), [x, y]);
      assert.ok(hit, key + ' is covered');
      await p.touchscreen.tap(x, y);
      if (dt) await step(dt);
      if (!/^\d$|cancel/.test(key)) await p.waitForTimeout(120);
    };
    const hex = async (id) => {
      const r = await p.locator('#board').evaluate((e) => {
        const r = e.getBoundingClientRect();
        return [
          r.left,
          r.top,
          e.clientWidth,
          e.clientHeight,
          getComputedStyle(e).getPropertyValue('--vertical').trim() === '1',
        ];
      });
      const { x, y } = new Layout(...r.slice(2)).point[id];
      await p.touchscreen.tap(Math.round(x + r[0]), Math.round(y + r[1]));
      await step(45);
    };
    const status = async (tag) => {
      const o = await p.evaluate(() => {
        const $ = (s) => document.querySelector(s),
          text = (s) => $(s)?.textContent;
        const snap = JSON.parse(localStorage.getItem('riftline.battle.v1'));
        return {
          fold: $('#app').dataset.fold || 'flat',
          modal: $('#modal').hidden ? '' : $('#modal').ariaLabel,
          cap: text('#cap'),
          clock: text('#clock'),
          supply: text('#supply'),
          chosen: $('.chosen[data-card]')?.dataset.card,
          queued: $('.queued')?.dataset.card,
          pending: snap?.queue?.queue?.cell,
          spent: snap?.battle?.sides[0].stats.spent,
          simTime: snap?.battle?.time,
          hint: text('#hint'),
          touch: window.bootTest,
        };
      });
      log(tag, o);
      for (const [key, want] of Object.entries(expected[tag] || {}))
        assert.equal(o[key], want, tag + ' ' + key);
      return o;
    };
    const geometry = async (tag) => {
      const o = await p.evaluate(() => {
        const $ = (s) => document.querySelector(s),
          rect = (e) => e.getBoundingClientRect(),
          map = rect($('#board')),
          sheet = $('.sheet'),
          deck = rect($('.deck')),
          fold = $('#app').dataset.fold;
        const faults = [];
        for (const e of document.querySelectorAll(
          '.unit-card,.card-well,.hud,.power-button,.statusline,.meter,.team,.supplies,.deck,.cards,.supply-bay,.logistics,.console,#hint,.charge-copy,.card-cost,.team-name,.factory',
        )) {
          let r = rect(e);
          if (!r.width) continue;
          if (e.scrollWidth - e.clientWidth > 2 || e.scrollHeight - e.clientHeight > 5)
            faults.push([
              e.id || e.className,
              e.scrollWidth - e.clientWidth,
              e.scrollHeight - e.clientHeight,
            ]);
          if (r.top < -0.1 || r.left < -0.1 || r.right > innerWidth + 0.1 || r.bottom > innerHeight + 0.1)
            faults.push([e.className, 'offscreen']);
        }
        if (fold === 'book' && (map.right > innerWidth / 2 - 4 || deck.left < innerWidth / 2 + 4))
          faults.push('book seam');
        if (fold === 'table' && (map.bottom > innerHeight / 2 - 4 || deck.top < innerHeight / 2 + 4))
          faults.push('table seam');
        if (sheet) {
          if (fold === 'book' && rect(sheet).left < innerWidth / 2 + 4) faults.push('book sheet');
          if (fold === 'table' && rect(sheet).top < innerHeight / 2 + 4) faults.push('table sheet');
          if (sheet.scrollWidth - sheet.clientWidth > 2)
            faults.push(['sheet', sheet.scrollWidth - sheet.clientWidth]);
        }
        for (const e of document.querySelectorAll(sheet ? '.sheet button' : '#battle button')) {
          const { left, top, width, height } = rect(e);
          if (!width) continue;
          const x = left + width / 2,
            y = top + height / 2;
          if (!e.contains(document.elementFromPoint(x, y)))
            faults.push([e.dataset.act || e.dataset.card, 'center covered']);
        }
        return {
          size: [innerWidth, innerHeight],
          fold: fold || 'flat',
          board: [map.width, map.height],
          sheetScroll: sheet ? sheet.scrollHeight - sheet.clientHeight : undefined,
          faults,
        };
      });
      log(tag, o);
      if (o.faults.length) await shot(tag);
      assert.deepEqual(o.faults, [], tag);
      return o;
    };
    const resize = async (tag, width, height, top = 0, btm = 0, left = 0, right = 0) => {
      await p.setViewportSize({ width, height });
      await p.evaluate(
        (x) => {
          for (const [k, v] of Object.entries(x))
            document.documentElement.style.setProperty('--' + k, v + 'px');
        },
        { top, btm, left, right },
      );
      await p.waitForTimeout(90);
      await step(65);
      await p.waitForFunction(
        ([w, h]) => {
          const a = document.querySelector('#app'),
            b = document.querySelector('#board');
          return (
            a.clientWidth === w &&
            a.clientHeight === h &&
            b.clientWidth === b.width &&
            b.clientHeight === b.height
          );
        },
        [width, height],
        { polling: 35 },
      );
      await geometry(tag);
    };
    const extra = (type) =>
      p.evaluate((type) => {
        document.addEventListener(
          'pointerdown',
          (evt) => {
            const e = evt.target;
            const fire = (el, t, id, isPrimary) =>
              el.dispatchEvent(
                new PointerEvent(t, {
                  pointerType: 'touch',
                  pointerId: id,
                  isPrimary,
                  clientX: evt.clientX,
                  clientY: evt.clientY,
                  bubbles: true,
                  cancelable: true,
                  button: 0,
                }),
              );
            if (type === 'secondary') {
              const card = document.querySelector('[data-card="1"]');
              fire(card, 'pointerdown', evt.pointerId + 8, false);
              fire(card, 'pointerup', evt.pointerId + 8, false);
            } else fire(e, 'pointercancel', evt.pointerId, true);
          },
          { once: true },
        );
      }, type);
    await p.addInitScript(() => {
      window.bootTest = { real: 0, synthetic: 0 };
      document.addEventListener(
        'pointerdown',
        (e) => {
          if (e.isTrusted && e.pointerType === 'touch') window.bootTest.real++;
          else window.bootTest.synthetic++;
        },
        true,
      );
    });
    await p.goto('file://' + path.resolve(__dirname, '../../Riftline.html'));
    await step(550);
    await p.evaluate(() => document.fonts.ready);
    await tap('settings', 265);
    await tap('layout-2', 265);
    await tap('close', 265);
    await tap('campaign', 265);
    await tap('deploy', 265);
    await p.waitForSelector('#board');
    await step(95);
    await geometry('entry');
    await shot('entry');
    await tap('2');
    await extra('cancel');
    await tap('1');
    await status('cancel-other-card');
    await extra('cancel');
    await hex(23);
    await status('cancel-target');
    await resize('targetRotation', 669, 867);
    await status('selected-during-rotation');
    await extra('secondary');
    await hex(23);
    await status('target-with-secondary');
    await tap('0');
    await hex(42);
    await status('queueRifle');
    await tap('pause');
    await status('paused');
    await resize('rotatePaused', 951, 620, 24, 21, 18, 18);
    await tap('settings');
    await geometry('settings-book');
    await tap('layout-1');
    await geometry('settings-flat');
    await tap('layout-2');
    await resize('settings-table', 669, 902, 44, 27);
    await tap('close');
    await tap('restart');
    await geometry('confirm');
    await tap('#modal .bare[data-act="close"]');
    await step(1450);
    await status('restartDeclined');
    await tap('resume');
    await tap('cancel');
    await step(1550);
    await status('queueCanceled');
    await tap('0');
    await hex(42);
    await tap('0');
    await hex(45);
    await status('pendingRifle2');
    await tap('pause');
    await tap('save-exit');
    const first = await p.evaluate(() => window.bootTest);
    await p.reload();
    await step(500);
    await tap('resume-save');
    await step(120);
    await status('resumed');
    await resize('outer', 382, 580);
    await step(2100);
    await status('afterDispatch');
    await shot('outer');
    await tap('pause');
    await tap('restart');
    await tap('retry');
    await step(125);
    await status('retry');
    await tap('2');
    await tap('5');
    await hex(23);
    await status('unaffordable-clears-prior-card');
    await tap('0');
    await hex(54);
    await status('silo-invalid');
    await resize('smallPortrait', 320, 568);
    await shot('smallPortrait');
    await hex(23);
    await status('small-portrait-order');
    await tap('2');
    await resize('smallLandscape', 568, 320);
    await shot('smallLandscape');
    await hex(42);
    await status('small-landscape-order');
    await resize('outerSafe', 382, 618, 41, 20);
    await resize('landscapeSafe', 594, 406, 0, 21, 25, 25);
    await resize('thinSafe', 594, 368, 0, 15, 24, 24);
    await resize('narrowSplit', 385, 571);
    await resize('innerBook', 951, 585);
    await resize('innerTable', 669, 867);
    await resize('minBook', 790, 505);
    await resize('minTable', 570, 760);
    await resize('outerAgain', 382, 580);
    await step(1800);
    await status('smallOrdersDone');
    await tap('pause');
    await resize('pauseLandscape', 594, 368);
    await tap('settings');
    await geometry('settings-tiny');
    // The cover screen intentionally hides Duo-specific settings.
    if (await p.locator($('layout-0')).last().isVisible())
      throw Error('Cover unexpectedly offers Duo layout');
    const last = await status('coverSettings');
    assert.equal(first.synthetic, 1);
    assert.equal(first.real + last.touch.real, 40);
    await shot('coverSettings');
    assert.deepEqual(errors, []);
  } catch (e) {
    process.exitCode = 1;
    log('ERROR', e.stack);
    if (p && !p.isClosed()) {
      await p.screenshot({ path: folder + '/error.png', animations: 'disabled' }).catch(() => {});
      log(await p.evaluate(() => document.body.innerText).catch(() => ''));
    }
  } finally {
    clearTimeout(hardStop);
    await b.close();
    log('WEBKIT CLOSED sec', (Date.now() - t0) / 1000);
  }
})().catch((e) => {
  log(e.stack);
  process.exitCode = 1;
});
