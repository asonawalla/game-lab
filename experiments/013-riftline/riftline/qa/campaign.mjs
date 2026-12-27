// Derive legal touch sequences using a strategy and the released arena geometry.
// Run them on the actual finished HTML. No debug hooks or saved-game editing.
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { touchPlan, battleControls } from './playbook.mjs';
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const engine = process.argv[2] || 'chromium',
  count = +(process.argv[3] || 9),
  dpr = +(process.argv[4] || 1);
const replay = process.argv[6] === 'replay';
if (replay) assert.equal(count, 1);
const portrait = process.argv[5] === 'closed',
  fold = process.argv[5] === 'fold';
const cwd = import.meta.dirname;
const folder = path.resolve(
  cwd,
  '../qa-output',
  engine,
  (replay ? 'replay' : 'story') + (process.argv[5] || 'flat'),
);
fs.mkdirSync(folder, { recursive: true });
const url = 'file://' + path.resolve(cwd, '../../Riftline.html');
const browser = await pw[engine].launch({
  headless: true,
  ...(engine === 'webkit'
    ? { executablePath: process.env.WEBKIT_PATH }
    : { args: ['--renderer-process-limit=1'] }),
});
try {
  const viewport = portrait ? { width: 382, height: 580 } : { width: 951, height: 585 };
  const p = await browser.newPage({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: dpr });
  const errors = [];
  p.on('pageerror', (e) => {
    console.error(e.message);
    errors.push(e.message);
  });
  p.setDefaultTimeout(4500);
  const now = new Date('2026-12-26T10:00:00Z');
  await p.clock.install({ time: new Date(+now - 1000) });
  await p.clock.pauseAt(now);
  await p.goto(url);
  await p.clock.runFor(500);
  await p.evaluate(() => document.fonts.ready);
  const button = async (name) => {
    const el = p.locator('[data-act="' + name + '"]').last();
    const b = await el.boundingBox();
    assert.ok(b, name);
    await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await p.clock.runFor(320);
  };
  const shot = async (tag) =>
    process.env.RIFT_SCREENSHOTS &&
    p.screenshot({
      path: path.join(folder, tag + '.png'),
      timeout: 5000,
      animations: tag.endsWith('final') ? 'allow' : 'disabled',
    });
  await shot('cover');
  await button('sound');
  if (fold) {
    await button('settings');
    await button('layout-2');
    await button('close');
  }
  await button('campaign');
  let taps = 0;
  for (let run = 0; run < (replay ? 2 : count); run++) {
    const i = replay ? 0 : run;
    const target = replay ? (run === 0 ? 3 : 5) : 7;
    const expected = run && replay ? 7 : target;
    if (i && fold) {
      await p.setViewportSize(i % 2 ? { width: 669, height: 867 } : viewport);
      await p.waitForTimeout(60);
    }
    if (i) await button('next-mission');
    if (replay && run) await button('retry');
    else {
      await p.waitForSelector('#mini.loaded');
      await p.clock.runFor(240);
      await shot('level-' + (i + 1));
      await button('deploy');
    }
    await p.waitForSelector('#board');
    await p.waitForTimeout(60);
    await p.clock.runFor(250);
    const { rect, cards } = await p.evaluate(battleControls);
    const plan = touchPlan(i, rect, target),
      captures = [];
    for (const event of ['fire', 'power', 'launch', 'impact']) {
      const candidates = plan.frames.filter((f) => f.e === event).sort((a, b) => b.total - a.total);
      if (candidates.length) captures.push(candidates[0]);
    }
    const actions = [
      ...plan.taps,
      ...captures,
      { time: plan.time + 0.23, e: 'final' },
      { time: plan.time + 1.65, e: 'result' },
    ].sort((a, b) => a.time - b.time);
    let last = 0;
    console.log(engine, i + 1, 'plan', plan.taps.length, 'orders', plan.time.toFixed(2) + 's', rect);
    const advance = async (ms) => {
      while (ms > 0) {
        const wait = Math.min(ms, 130);
        await p.clock.fastForward(wait);
        ms -= wait;
      }
    };
    for (const a of actions) {
      const target = a.time ? Math.round(a.time * 1000) + 25 : 0;
      await advance(target - last);
      last = target;
      if (a.e) {
        await shot(run + 1 + '-' + a.e);
        continue;
      }
      const from = Array.isArray(a.source) ? a.source : cards[a.source];
      await p.touchscreen.tap(...from);
      await p.touchscreen.tap(...a.pos);
      taps += 2;
      const result = await p.evaluate(() => {
        const save = JSON.parse(localStorage.getItem('riftline.battle.v1'))?.battle;
        return {
          t: save?.time,
          spent: save?.sides[0].stats.spent,
          powers: save?.sides[0].stats.powers,
          hint: document.querySelector('#hint')?.textContent,
        };
      });
      if (result.t !== a.time || result.spent !== a.spent || result.powers !== a.powers) {
        console.error('touch diverged', a, from, result);
        await shot('deviation-' + i);
        throw Error('UI drift');
      }
    }
    await p.locator('.result.won').waitFor();
    const profile = await p.evaluate(() => JSON.parse(localStorage.getItem('riftline.profile.v1')));
    assert.equal(profile.stars[i], expected);
    assert.equal(profile.wins, run + 1);
    const stars = await p.locator('.result-stars .gold').count();
    assert.equal(stars, expected === 7 ? 3 : 2);
    assert.equal(await p.locator('.result-stars .info').count(), expected === 7 ? 0 : 1);
    if (replay)
      console.log('Objectives this battle', target, 'accumulated', profile.stars[i], 'stars shown', stars);
    assert.equal(await p.evaluate(() => localStorage.getItem('riftline.battle.v1')), null);
    console.log('Victory', i + 1, 'score', plan.hits, 'stars', profile.stars.slice(0, i + 1));
    if (fold) {
      const box = await p.locator('.result-card').boundingBox(),
        size = p.viewportSize();
      if (size.width > size.height) assert.ok(box.x > size.width / 2);
      else assert.ok(box.y > size.height / 2);
    }
  }
  await button('home');
  await p.reload();
  await p.clock.runFor(500);
  await button('record');
  const rank = await p.locator('.rank-progress').innerText();
  assert.equal(parseInt(rank, 10), 3 * count);
  await shot('record');
  assert.deepEqual(errors, []);
  console.log(engine, 'campaign check complete', taps, 'touches', rank);
} finally {
  await browser.close();
}
