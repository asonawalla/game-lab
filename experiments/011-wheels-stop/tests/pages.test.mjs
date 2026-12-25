// The pages behind the menu button: records, how to land, free flight, settings. On a page made of nothing, with a stand-in for the shell.
import test from 'node:test';
import assert from 'node:assert/strict';
import { page } from './ui.fixtures.mjs';

const { controlsOf } = await import('../src/ui/controls.js');
const { helpPanel } = await import('../src/ui/help.js');
const { lately, recordsPanel } = await import('../src/ui/records.js');
const { failuresAfter, freePanel } = await import('../src/ui/free.js');
const { settingsPanel } = await import('../src/ui/settings.js');
const { createProgress } = await import('../src/game/progress.js');
const { MISSIONS, missionById } = await import('../src/game/missions.js');
const { dailyMission } = await import('../src/game/daily.js');
const { scoreRun } = await import('../src/game/scoring.js');
const { landing } = await import('./content.fixtures.mjs');
const { FT2M } = await import('../src/shared/units.js');

const TODAY = '2026-12-22';
/** One panel. did = what it asked the shell for; words(q) = what stands there; press(words) = a button with these words, which has the focus then. */
function open(make, { hands = false, device = hands ? 'touch' : 'keys', progress = createProgress(null), ...o } = {}) {
  const P = page(), did = [], log = (n) => (...a) => { did.push([n, ...a]); }; Object.assign(globalThis, { document: P.doc, window: P.win, getComputedStyle: () => ({}) }); P.win.top = P.win.self = P.win;
  const ctx = { progress, hands, device, wide: !hands, today: TODAY, ...Object.fromEntries(['turned', 'close', 'choose', 'preview', 'toast', 'setting', 'fly'].map((n) => [n, log(n)])) }, made = make(ctx, o), { el } = made;
  const text = (e) => e.textContent.replace(/\u00a0/g, ' '), buttons = () => el.querySelectorAll('button'), find = (words) => buttons().find((b) => text(b) === words || b.getAttribute('aria-label') === words) || buttons().find((b) => text(b).startsWith(words));
  return { made, el, doc: P.doc, did, find, words: (q) => el.querySelectorAll(q).map(text), last: (n) => did.filter((d) => d[0] === n).at(-1)?.slice(1), press: (words) => { const b = find(words); assert.ok(b, `no button "${words}"`); b.focus(); b.click(); return b; } };
}
/** Somebody lands. */
const land = (p, mission, down = 2500, date = TODAY) => p.recordRun({ mission, card: scoreRun(landing({ sink: 3, down, kt: 200 }), mission, 'pilot'), date });

// ------------------------------------------------------------------------------------------------ how to land
test('the list for thumbs tells everything once, and nothing that a button on the picture says itself', () => {
  const list = controlsOf('touch', {}), said = list.map(([, caps]) => caps[0]); assert.equal(new Set(said).size, said.length, said.join(', ')); for (const s of said) assert.doesNotMatch(s, /button$|menu$/);
  for (const device of ['keys', 'mouse', 'pad', 'touch']) assert.equal(controlsOf(device, {}).filter(([name]) => /bank|steer/i.test(name)).length, 1, `${device}: the same stick banks and steers`);
});
test('the chosen device stays in the word for the tab, and so in the address', () => {
  const S = open(helpPanel, { tab: 'controls-gamepad' }), on = () => S.el.querySelectorAll('[role="radio"]').filter((b) => String(b.getAttribute('aria-checked')) === 'true').map((b) => b.textContent);
  assert.equal(S.made.tab, 'controls-gamepad'); assert.deepEqual(on(), ['Gamepad']); assert.ok(S.words('kbd').includes('Stick back')); S.press('Mouse'); assert.deepEqual(S.last('turned'), ['controls-mouse']); assert.ok(S.words('kbd').includes('Click in the window'));
  S.press('Steps'); assert.deepEqual(S.last('turned'), ['steps']); S.press('Controls'); assert.deepEqual(S.last('turned'), ['controls-mouse']); assert.deepEqual(on(), ['Mouse']);
  const plain = open(helpPanel, { tab: 'controls' }); assert.equal(plain.made.tab, 'controls', 'nobody has chosen one'); assert.equal(open(helpPanel).made.tab, 'steps');
  const phone = open(helpPanel, { hands: true, tab: 'controls-keyboard' }); assert.equal(phone.made.tab, 'controls', 'there is no keyboard on it'); assert.ok(phone.words('.fact').some((t) => /Tap GEAR/.test(t))); assert.equal(open(helpPanel, { tab: 'controls-nonsense' }).made.tab, 'controls');
});
test('long lists show eight lines first; ten are not a long list', () => {
  for (const tab of ['controls', 'controls-gamepad', 'display']) { const S = open(helpPanel, { tab }); assert.equal(S.words('.fact').length, 8, tab); S.press('Show more'); assert.ok(S.words('.fact').length > 10, tab); assert.equal(S.find('Show more'), undefined); assert.equal(S.doc.activeElement, S.made.focus, 'and the focus is on something'); }
  const S = open(helpPanel, { hands: true, tab: 'controls' }); assert.equal(S.words('.fact').length, controlsOf('touch', {}).length); assert.equal(S.find('Show more'), undefined);
});
test('one thing is done to the drag chute in the steps, and another one is told on the display', () => {
  const steps = open(helpPanel).words('.fact').join(' '); assert.match(steps, /Open the drag chute/); assert.doesNotMatch(steps, /release/i); const S = open(helpPanel, { tab: 'display' }); S.press('Show more'); assert.match(S.words('.fact').join(' '), /drag chute has been released/);
});

// ------------------------------------------------------------------------------------------------ records
test('the last landing is the last one, also when there were others on the same day, and only the last thirty are drawn', () => {
  const p = createProgress(null), a = missionById('drill-flare'), b = missionById('sts-26'); land(p, a, 3292); land(p, b, 2836); land(p, a, 1195); const spots = (S) => S.el.querySelectorAll('.spot'), lastOf = (S) => S.el.querySelectorAll('.last').map((e) => e.title);
  let S = open(recordsPanel, { progress: p, tab: 'touchdowns' }); assert.equal(spots(S).length, 3); assert.equal(lastOf(S).length, 1); assert.match(lastOf(S)[0], /^Practice the touchdown: 1,19\d ft/); assert.equal(spots(S).at(-1), S.el.querySelector('.last'), 'and nothing lies on it');
  for (let i = 0; i < 40; i++) land(p, i % 2 ? b : missionById('drill-hac'), 2000 + 10 * i, `2026-12-${i < 20 ? 23 : 24}`); S = open(recordsPanel, { progress: p, tab: 'touchdowns' }); assert.equal(spots(S).length, 30); assert.match(lastOf(S)[0], /2,3[89]\d ft/); assert.ok(!spots(S).some((e) => /1,19\d ft/.test(e.title)), 'the oldest are gone');
  const t = (missionId, day, n) => ({ missionId, day, n, downrange: 1, lateral: 0, sink: 1 }), old = [t('x', 5, 1), t('x', 7, 2), t('y', 7, 3), t('y', 6, 4)]; assert.equal(lately(old).at(-1).n, 3, 'a save from before: one of the newest day'); assert.equal(lately(old, 'x').at(-1).n, 2); assert.equal(lately(old, 'gone').at(-1).n, 3); assert.equal(lately(old, 'y').length, 4);
});
test('a landing in the daily mission is called that, and has its row; what may have been free flight or practice has no name', () => {
  const p = createProgress(null), daily = dailyMission(TODAY); land(p, daily, 3438); let S = open(recordsPanel, { progress: p }); assert.equal(S.words('.row').length, 1); assert.match(S.words('.row')[0], /^Daily mission\d+$/); S.press('Daily mission'); assert.equal(S.last('choose')[0].id, daily.id);
  S.press('Touchdowns'); assert.match(S.el.querySelector('.spot').title, /^Daily mission: 3,43\d ft down the runway, 3\.0 ft\/s$/); land(p, { ...missionById('sts-26'), id: 'free', group: 'free' }); S = open(recordsPanel, { progress: p, tab: 'touchdowns' }); assert.match(S.el.querySelector('.last').title, /^2,5\d\d ft|^2,49\d ft/);
  land(p, daily, -1447); assert.match(open(recordsPanel, { progress: p, tab: 'touchdowns' }).el.querySelector('.last').title, /: 1,44\d ft before the runway, /);
  assert.deepEqual(S.words('.best'), ['Best point']); assert.deepEqual(open(recordsPanel, { tab: 'touchdowns' }).words('p'), ['Your landings appear here.']);
});
test('the missions that have been landed: eight, and the others on request, the daily mission at the end', () => {
  const p = createProgress(null); for (const m of [...MISSIONS, dailyMission(TODAY)]) land(p, m); const S = open(recordsPanel, { progress: p }); assert.equal(S.words('.row').length, 9); S.press('Show more'); assert.equal(S.words('.row').length, MISSIONS.length + 1); assert.equal(document.activeElement, S.el.querySelectorAll('.row')[8], 'the first one that is new'); assert.match(S.words('.row').at(-1), /^Daily mission/);
});

// ------------------------------------------------------------------------------------------------ free flight, settings
test('a value of free flight is remembered as soon as it is chosen, not when the panel closes', () => {
  const store = new Map(), disk = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, v); }, removeItem: (k) => { store.delete(k); } }, S = open(freePanel, { progress: createProgress(disk) }); S.press('White Sands'); S.press('Overcast');
  const { site, clouds, runway } = createProgress(disk).data.free; assert.deepEqual([site, clouds], ['wsh', 'overcast']); assert.equal(S.last('preview')[0].site, 'wsh'); assert.ok(S.find(runway), 'and the runways are the ones of that place');
});
test('random failures and chosen ones take each other back, and the focus stays on what was pressed', () => {
  assert.deepEqual(failuresAfter(['TIRE_SOFT', 'NAV_BIAS'], ['TIRE_SOFT', 'NAV_BIAS', 'ROULETTE']), ['ROULETTE']); assert.deepEqual(failuresAfter(['ROULETTE'], ['ROULETTE', 'NAV_BIAS']), ['NAV_BIAS']); assert.deepEqual(failuresAfter(['ROULETTE'], []), []); assert.deepEqual(failuresAfter(['NAV_BIAS'], ['NAV_BIAS', 'TIRE_SOFT']), ['NAV_BIAS', 'TIRE_SOFT']);
  const progress = createProgress(null); progress.setFree({ failures: ['ROULETTE', 'NAV_BIAS'] }); const S = open(freePanel, { progress }), row = () => S.el.querySelector('[data-key="failures"]').querySelectorAll('button'), on = () => row().filter((b) => String(b.getAttribute('aria-checked')) === 'true').map((b) => b.textContent); S.press('Show more');
  assert.deepEqual(on(), ['Random failures'], 'a save from before may have both'); const other = row()[3].textContent; S.press(other); assert.deepEqual(on(), [other]); assert.equal(S.doc.activeElement, row()[3]); assert.equal(progress.data.free.failures.length, 1);
  S.press(row()[5].textContent); assert.equal(on().length, 2); S.press('Random failures'); assert.deepEqual(on(), ['Random failures']); assert.equal(S.doc.activeElement, row()[0]); assert.deepEqual(progress.data.free.failures, ['ROULETTE']); assert.equal(S.last('preview')[0].failures.length, 0);
});
test('when the records are deleted, the focus is still somewhere', (t) => {
  let now = 1000; t.mock.method(performance, 'now', () => now); const p = createProgress(null); land(p, missionById('sts-26')); const S = open(settingsPanel, { progress: p, tab: 'missions' }); S.press('Delete records'); assert.equal(p.allTouchdowns().length, 1, 'it asks first'); now += 1000; const b = S.press('Press again to delete all records');
  assert.equal(p.allTouchdowns().length, 0); assert.equal(b.disabled, true); assert.equal(S.doc.activeElement.textContent, 'Missions'); assert.equal(S.doc.activeElement.getAttribute('role'), 'tab');
});
