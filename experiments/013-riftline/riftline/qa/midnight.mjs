// Leave the challenge briefing open across midnight, win through actual
// touchscreen orders, and carry a replay across the following night.
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { battleControls, dailyPlan } from './playbook.mjs';
import { daily, MAPS } from '../src/rules.js';
import { clock } from '../src/menu.js';
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const engine = process.argv[2] || 'webkit';
const folder = path.join(import.meta.dirname, '../qa-output', engine, 'midnight');
const app = pathToFileURL(path.resolve(import.meta.dirname, '../../Riftline.html')).href;
fs.mkdirSync(folder, { recursive: true });
const browser = await pw[engine].launch({
  headless: true,
  ...(engine === 'webkit'
    ? { executablePath: process.env.WEBKIT_PATH }
    : { args: ['--renderer-process-limit=1'] }),
});
try {
  const p = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
    viewport: { width: 951, height: 585 },
  });
  p.setDefaultTimeout(4000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const midnight = new Date('2026-12-27T00:00:00.000Z');
  const config = daily(midnight);
  await p.clock.install({ time: new Date(+midnight - 6600) });
  await p.clock.pauseAt(new Date(+midnight - 4500));
  await p.goto(app);
  const press = async (name) => {
    const b = await p
      .locator('[data-act="' + name + '"]')
      .last()
      .boundingBox();
    assert.ok(b, name);
    await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await p.clock.runFor(180);
  };
  const shot = async (name) =>
    process.env.RIFT_SCREENSHOTS &&
    p.screenshot({ path: path.join(folder, name + '.png'), animations: 'disabled' });
  const advance = async (ms) => {
    while (ms > 0) {
      const jump = Math.min(ms, 145);
      await p.clock.fastForward(jump);
      ms -= jump;
    }
  };
  const map = async (cfg) => {
    await p.locator('#mini.loaded').waitFor();
    assert.equal(await p.locator('.name').innerText(), MAPS[cfg.map].name);
  };
  await p.locator('#theater.loaded').waitFor();
  await press('sound');
  await press('daily');
  await map(daily(new Date(+midnight - 1000)));
  const before = await p.locator('[data-act=deploy]').boundingBox();
  await p.clock.fastForward(5200);
  await map(config);
  assert.deepEqual(await p.locator('[data-act=deploy]').boundingBox(), before);
  await press('deploy');
  await p.locator('#board').waitFor();
  await p.clock.runFor(200);
  const { rect, cards } = await p.evaluate(battleControls);
  const plan = dailyPlan(config, rect);
  let last = 0;
  for (const action of plan.taps) {
    const at = action.time ? Math.round(action.time * 1000) + 24 : 0;
    await advance(at - last);
    last = at;
    await p.touchscreen.tap(...(Array.isArray(action.source) ? action.source : cards[action.source]));
    await p.touchscreen.tap(...action.pos);
  }
  await advance(Math.round(plan.time * 1000) + 1640 - last);
  await p.locator('.result.won').waitFor();
  const profile = () => p.evaluate(() => JSON.parse(localStorage.getItem('riftline.profile.v1')));
  assert.deepEqual((await profile()).daily, { date: config.date, attempts: 1, best: plan.time });
  assert.equal((await profile()).streak, 1);
  assert.equal(await p.locator('.result .fact').count(), 1, 'time appears once when it is also the best');
  assert.equal(await p.locator('.result .fact dd').innerText(), clock(plan.time));
  await shot('win');
  await press('setup');
  await map(config);
  assert.equal(
    await p.locator('.daily .fact').filter({ hasText: 'Fastest win' }).locator('dd').innerText(),
    clock(plan.time),
  );
  await shot('best');
  await press('deploy');
  await p.locator('#board').waitFor();
  await p.clock.runFor(200);
  const replay = await p.evaluate(battleControls);
  assert.deepEqual(replay.rect, rect);
  await p.touchscreen.tap(...replay.cards[plan.taps[0].source]);
  await p.touchscreen.tap(...plan.taps[0].pos);
  await p.clock.runFor(310);
  assert.equal(await p.locator('#cap').innerText(), '1/5', await p.locator('#hint').innerText());
  await press('pause');
  await p.clock.fastForward(86400000);
  await p.locator('.paused').waitFor();
  assert.equal(await p.locator('[data-act=save-exit]').innerText(), 'Save and exit');
  await press('save-exit');
  await p.locator('#theater.loaded').waitFor();
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('riftline.battle.v1')));
  assert.equal(saved.battle.config.date, config.date);
  assert.equal(saved.battle.config.map, config.map);
  await press('daily');
  await map(daily(new Date(+midnight + 86400000)));
  assert.equal(await p.locator('.daily .fact').filter({ hasText: 'Fastest win' }).count(), 0);
  await press('back');
  await p.locator('#app[data-page=home]').waitFor();
  await press('record');
  const streak = p.locator('.fact').filter({ hasText: 'Daily streak' });
  assert.equal(await streak.locator('dd').innerText(), '1 day');
  await p.clock.fastForward(86400000);
  assert.equal(await streak.count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    engine,
    plan.taps.length * 2,
    'daily touches, win',
    plan.hits,
    'briefing, best, active replay and expired streak across three nights OK',
  );
} finally {
  await browser.close();
}
