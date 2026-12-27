// Exercise the actual portable build with touch events, safe areas and
// browser history. No game state is injected or altered by the test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const pw = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const engine = process.argv[2] || 'webkit';
const directory = path.join(__dirname, '../qa-output', engine, 'menus');
fs.mkdirSync(directory, { recursive: true });
const url = pathToFileURL(path.resolve(__dirname, '../../Riftline.html')).href;
const sizes = [
  [382, 580, 32, 18],
  [594, 368, 0, 15, 24, 24],
  [568, 320, 0, 15, 24, 24],
  [320, 568, 20, 14],
  [500, 500],
  [951, 585],
  [669, 867],
  [1366, 768],
  [1440, 812],
];
const panels = [
  [951, 585],
  [669, 867],
  [790, 505, 15, 18, 18, 18],
  [570, 760, 28, 22],
];
const faults = [];
(async () => {
  const browser = await pw[engine].launch({
    headless: true,
    ...(engine === 'webkit'
      ? { executablePath: process.env.WEBKIT_PATH }
      : { args: ['--renderer-process-limit=1'] }),
  });
  let p,
    runs = 0;
  try {
    p = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
      viewport: { width: 382, height: 580 },
    });
    p.setDefaultTimeout(4000);
    p.on('pageerror', (e) => faults.push(e.stack?.slice(0, 650) || e.message));
    const now = new Date('2026-12-26T12:00:00Z');
    await p.clock.install({ time: new Date(+now - 1800) });
    await p.clock.pauseAt(now);
    const el = (key) => p.locator(key.startsWith('@') ? key.slice(1) : `[data-act="${key}"]`).last();
    const tap = async (key) => {
      const item = el(key);
      await item.waitFor();
      await item.evaluate((t) => t.scrollIntoView({ block: 'nearest' }));
      const b = await item.boundingBox();
      assert.ok(b, key + ' available');
      await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      await p.clock.runFor(100);
    };
    const at = async (page) => p.locator(`#app[data-page="${page}"]`).waitFor();
    const shot = async (tag) =>
      p.screenshot({ path: path.join(directory, tag + '.png'), animations: 'disabled' });
    const resize = async ([width, height, top = 0, btm = 0, left = 0, right = 0]) => {
      await p.setViewportSize({ width, height });
      await p.evaluate(
        (obj) => {
          for (const [key, val] of Object.entries(obj))
            document.documentElement.style.setProperty('--' + key, val + 'px');
        },
        { top, btm, left, right },
      );
      await p.clock.runFor(130);
      await p.waitForTimeout(36);
    };
    const check = async (tag, dimensions) => {
      const [w, h] = dimensions;
      const label = tag + '-' + w + 'x' + h;
      await resize(dimensions);
      const errors = await p.evaluate(() => {
        const $ = (s) => document.querySelector(s);
        const app = $('#app'),
          screen = $('#modal:not([hidden])') || $('#main:not([hidden])') || $('#battle');
        const error = [],
          fold = app.dataset.fold;
        const variable = (k) => parseFloat(getComputedStyle(app).getPropertyValue('--' + k)) || 0;
        const first = variable('first-panel'),
          second = first + variable('fold-gap');
        if (screen.querySelectorAll('.primary').length > 1) error.push('multiple primary buttons');
        for (const element of screen.querySelectorAll(
          'button,summary,.map-preview,.armory-preview .unit-pic,.utility-body,.scroll-body,.visual,.dock,.sub-header,.fact,.stage,.goals,.segments,.side,.card-label',
        )) {
          const name = element.dataset.act || element.className || element.nodeName;
          const r = element.getBoundingClientRect();
          if (element.matches('.map-preview,.armory-preview .unit-pic') && (r.width < 110 || r.height < 82))
            error.push(name + ' image ' + r.width + 'x' + r.height);
          if (!r.width || element.closest('[hidden]')) continue;
          const dw = element.scrollWidth - element.clientWidth,
            dh = element.scrollHeight - element.clientHeight;
          if (dw > 2 || dh > 4) error.push(name + ' overflow ' + dw + ' by ' + dh);
          if (!element.matches('button,summary')) continue;
          if (!element.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
            error.push(name + ' cannot tap');
          if (
            r.x < variable('left') - 1 ||
            r.right > innerWidth - variable('right') + 1 ||
            r.y < variable('top') - 1 ||
            r.bottom > innerHeight - variable('btm') + 1
          )
            error.push(name + ' outside safe bounds');
          if (fold === 'book' && r.left < second - 1 && r.right > first + 1)
            error.push(name + ' on book fold');
          if (fold === 'table' && r.top < second - 1 && r.bottom > first + 1)
            error.push(name + ' on horizontal fold');
          if (element.closest('.dock') && r.height < 43.9) error.push(name + ' menu under 44px');
          if (
            !app.hasAttribute('data-fold-ready') &&
            element.closest('.options') &&
            element.matches('.segment,.switch-row') &&
            r.height < 43.9
          )
            error.push(name + ' setting under 44px');
        }
        return [...new Set(error)];
      });
      runs++;
      if (errors.length) {
        console.log(label, errors);
        faults.push([label, errors]);
      }
      if (errors.length || (process.env.RIFT_SCREENSHOTS && [382, 568, 951, 669, 1366].includes(w)))
        await shot(label);
    };
    const series = async (tag, list = sizes) => {
      if (await p.locator('#mini').count()) await p.locator('#mini.loaded').waitFor();
      for (const size of list) await check(tag, size);
      await resize(list[0]);
    };
    const ensureTip = async (button, tag) => {
      const hash = new URL(p.url()).hash;
      await tap(button);
      await p.locator('#tip[data-pinned]').waitFor();
      const box = await p.locator('#tip').boundingBox();
      const { width, height } = p.viewportSize();
      assert.ok(
        box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height,
        tag + ' fit',
      );
      if (process.env.RIFT_SCREENSHOTS) await shot(tag);
      await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await p.clock.runFor(80);
      assert.equal(await p.locator('#tip').isVisible(), false, tag + ' dismiss');
      assert.equal(new URL(p.url()).hash, hash, tag + ' must not change a control underneath');
    };
    await p.goto(url);
    await p.locator('#theater.loaded').waitFor();
    assert.equal(
      await p.locator('#app').evaluate((e) => e.getBoundingClientRect().top),
      0,
      'no stray text above the game',
    );
    await p.evaluate(() => document.fonts.ready);
    await tap('settings');
    await at('settings');
    await series('settings');
    const fixed = async () => el('toggle-sound').boundingBox();
    const rect = await fixed();
    await tap('toggle-sound');
    assert.equal(await el('toggle-music').isVisible(), false);
    assert.deepEqual(await fixed(), rect, 'sound switch position');
    await tap('toggle-sound');
    assert.deepEqual(await fixed(), rect);
    await tap('close');
    await at('home');
    await tap('sound');
    await tap('record');
    await at('progress');
    await series('progress');
    await tap('campaign');
    await at('campaign');
    await series('campaign');
    await ensureTip('@[aria-label="About objectives"]', 'goals-help');
    await tap('missions');
    await at('missions');
    assert.equal(await p.locator('.op-item').count(), 5);
    await tap('more-missions');
    assert.equal(await p.locator('.op-item').count(), 9);
    assert.equal(await el('mission-8').isDisabled(), true);
    await tap('mission-0');
    await at('campaign');
    assert.match(p.url(), /#campaign\/first-contact$/);
    await tap('back');
    await at('progress');
    await tap('close');
    await at('home');
    await tap('manual');
    await at('how-to-play');
    await series('guide');
    const repeatTap = async () => {
      const heading = p.locator('.lesson-list summary').nth(1);
      const before = await heading.boundingBox();
      const x = before.x + before.width / 2,
        y = before.y + before.height / 2;
      await p.touchscreen.tap(x, y);
      await p.clock.runFor(100);
      assert.equal(await p.locator('.lesson-list details[open]').count(), 1);
      assert.deepEqual(await heading.boundingBox(), before, 'topic stays still when expanded');
      await p.touchscreen.tap(x, y);
      await p.clock.runFor(100);
      assert.equal(await p.locator('.lesson-list details[open]').count(), 0);
    };
    await resize([951, 585]);
    await repeatTap();
    await tap('more-lessons');
    await repeatTap();
    await resize(sizes[0]);
    const lessons = p.locator('.lesson-list summary');
    assert.equal(await lessons.count(), 8);
    for (const i of [1, 5, 7]) {
      await lessons.nth(i).tap();
      await p.clock.runFor(180);
      assert.equal(await p.locator('.lesson-list details[open]').count(), 1);
    }
    await tap('close');
    await at('home');
    await tap('daily');
    await at('daily');
    await series('daily');
    await tap('back');
    await at('home');
    await tap('armory');
    await at('armory');
    await tap('unit-5');
    await series('atlas');
    await p.reload();
    await at('armory');
    assert.equal(await el('unit-5').getAttribute('aria-pressed'), 'true');
    await tap('back');
    await at('home');
    await tap('skirmish');
    await at('skirmish');
    const selectedBox = await el('bot-3').boundingBox();
    await tap('bot-3');
    assert.deepEqual(await el('bot-3').boundingBox(), selectedBox);
    await tap('power-1');
    await tap('mod-prev');
    await tap('mod-prev');
    await tap('map-next');
    const wanted = '#skirmish?map=ice-divide&difficulty=ace&support=repair&rules=no-fly-zone';
    assert.equal(new URL(p.url()).hash, wanted);
    await p.reload();
    await at('skirmish');
    await p.evaluate(() => document.fonts.ready);
    assert.equal(await el('bot-3').getAttribute('aria-pressed'), 'true');
    assert.equal(await el('power-1').getAttribute('aria-pressed'), 'true');
    assert.equal(await p.locator('.map-cycle b').innerText(), 'Ice Divide');
    await ensureTip('@[aria-label="About Support"]', 'support-help');
    await series('skirmish');

    await tap('deploy');
    await at('battle');
    assert.equal(await p.locator('[data-card="4"]').count(), 0);
    await tap('@[data-card="2"]');
    const board = await el('@#board').boundingBox();
    await p.touchscreen.tap(board.x + board.width * 0.5, board.y + board.height * 0.5);
    await p.clock.runFor(400);
    assert.equal(await el('@#cap').textContent(), '1/5');
    await tap('pause');
    await tap('army-modal');
    await tap('unit-5');
    assert.equal(await p.locator('.unit-tab').count(), 5);
    assert.doesNotMatch(await p.locator('.sheet').innerText(), /Wasp|\bAir\b/);
    assert.match(await p.locator('.sheet').innerText(), /Rocket/);
    assert.equal(new URL(p.url()).hash, '#armory/atlas');
    await p.goBack();
    await p.locator('#modal .paused').waitFor();
    await p.goForward();
    await p.locator('.unit-tab[aria-label="Atlas"][aria-pressed="true"]').waitFor();
    await tap('close');
    await p.locator('#modal .paused').waitFor();
    await tap('settings');
    await series('pauseSettings');
    await resize(panels[0]);
    await tap('layout-2');
    await series('foldSettings', panels);
    await tap('close');
    await p.locator('#modal .paused').waitFor();
    await tap('army-modal');
    await tap('unit-5');
    await series('foldArmory', panels);
    await tap('close');
    await p.locator('#modal .paused').waitFor();
    await tap('save-exit');
    await at('home');
    await series('resume', panels);
    await tap('campaign');
    await series('op', panels);
    await tap('deploy');
    await p.locator('#modal .confirm').waitFor();
    await tap('close');
    await p.locator('#modal').waitFor({ state: 'hidden' });
    assert.ok(await p.evaluate(() => localStorage.getItem('riftline.battle.v1')));
    await tap('back');
    await at('home');
    await tap('skirmish');
    await series('foldSkirmish', panels);
    await tap('back');
    await at('home');
    await tap('armory');
    await series('foldUnit', panels);
    await tap('back');
    await at('home');
    await tap('resume-save');
    await at('battle');
    assert.equal(await p.locator('#cap').textContent(), '1/5');
    await p.goBack();
    await at('home');
    assert.ok(await el('resume-save').isVisible());
    await p.goto(url + '#campaign/last-horizon');
    await at('campaign');
    assert.match(p.url(), /#campaign\/first-contact$/);
    await tap('back');
    await at('home');
    console.log(engine, runs, 'menu layouts checked,', faults.length, 'errors');
    assert.deepEqual(faults, []);
  } catch (error) {
    if (p && !p.isClosed()) {
      await p.screenshot({ path: path.join(directory, 'failure.png') }).catch(() => {});
      console.error(
        'Failed on',
        p.url(),
        await p
          .evaluate(() => [
            document.querySelector('#app').dataset.page,
            document.querySelector('#modal')?.getAttribute('aria-label'),
          ])
          .catch(() => {}),
        faults,
      );
    }
    throw error;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
