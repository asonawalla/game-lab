// Verify keyboard access without emulating a touch screen.
const pw = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const url = pathToFileURL(path.resolve(__dirname, '../../Riftline.html')).href;
const engine = process.argv[2] || 'chromium';
(async () => {
  const browser = await pw[engine].launch({
    headless: true,
    ...(engine === 'webkit'
      ? { executablePath: process.env.WEBKIT_PATH }
      : { args: ['--renderer-process-limit=1'] }),
  });
  try {
    const p = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    p.setDefaultTimeout(3800);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    const now = new Date('2026-12-26T12:00:00Z');
    await p.clock.install({ time: new Date(+now - 1000) });
    await p.clock.pauseAt(now);
    await p.goto(url);
    await p.locator('#theater.loaded').waitFor();
    const control = (key) => p.locator('[data-act="' + key + '"]').last();
    const press = async (key) => {
      await p.keyboard.press(key);
      await p.clock.runFor(128);
    };
    const activate = async (key) => {
      await control(key).focus();
      await press('Enter');
    };
    const page = async (name) => p.locator('#app[data-page="' + name + '"]').waitFor();
    await activate('sound');
    await activate('settings');
    assert.equal(await control('toggle-motion').getAttribute('aria-checked'), 'false');
    await control('toggle-contrast').focus();
    await press('Space');
    assert.equal(await control('toggle-contrast').getAttribute('aria-checked'), 'true');
    assert.ok(await control('toggle-contrast').evaluate((el) => el === document.activeElement));
    await press('Escape');
    await page('home');
    await activate('campaign');
    await page('campaign');
    const tip = p.locator('[aria-label="About objectives"]');
    await tip.focus();
    await p.locator('#tip').waitFor();
    assert.equal(await tip.getAttribute('aria-describedby'), 'tip');
    await press('Escape');
    await p.locator('#tip').waitFor({ state: 'hidden' });
    await page('campaign');
    await activate('deploy');
    await p.locator('#board').waitFor();
    await press('3');
    assert.equal(await p.locator('[data-card="2"]').getAttribute('aria-pressed'), 'true');
    await press('a');
    assert.equal(await p.locator('#cap').innerText(), '1/5');
    await press('1');
    await press('b');
    assert.equal(await p.locator('.unit-card.queued').count(), 1);
    await press('Escape');
    assert.equal(await p.locator('.unit-card.queued').count(), 0);
    await press('Space');
    await p.locator('#modal .paused').waitFor();
    const active = () => p.evaluate(() => document.activeElement.dataset.act);
    assert.equal(await active(), 'resume');
    await control('save-exit').focus();
    await press('Tab');
    assert.equal(await active(), 'manual');
    await press('Shift+Tab');
    assert.equal(await active(), 'save-exit');
    await activate('army-modal');
    await activate('unit-2');
    assert.match(p.url(), /#armory\/rover$/);
    await press('Escape');
    await p.locator('#modal .paused').waitFor();
    assert.equal(await p.locator('[role=dialog]:visible').count(), 1);
    await press('p');
    await p.locator('#modal').waitFor({ state: 'hidden' });
    await press('p');
    await activate('save-exit');
    await page('home');
    await p.reload();
    await activate('resume-save');
    await page('battle');
    assert.equal(await p.locator('#cap').innerText(), '1/5');
    assert.deepEqual(errors, []);
    console.log(engine, 'keyboard focus, help, orders, queue, pause and resume OK');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
