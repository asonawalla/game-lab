// Drives the built page the way a finger would. Needs Playwright (WebKit and Chromium).
import '../src/engine.js';
export const I = globalThis.Isle, PAGE = new URL('../index.html', import.meta.url).href, KEY = 'sinking-island-1';
let sd = 7; export const seed = n => { sd = n; }; export const rng = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff; };

export async function open(browser, [width, height], { save, reduced = false, url = PAGE, init } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, deviceScaleFactor: 2, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(); page.problems = [];
  page.on('pageerror', e => page.problems.push('error: ' + e.message)); page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') page.problems.push(m.type() + ': ' + m.text()); });
  if (init) await page.addInitScript(init);
  await page.goto(url); if (save) { await page.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, v); }, [KEY, JSON.stringify(save)]); await page.reload(); page.problems.length = 0; }
  await page.waitForFunction(() => document.querySelector('.man .lift')); await page.evaluate(() => document.fonts.ready); return page;
}
export const at = (page, i, dx = .5, dy = .5) => page.evaluate(([i, dx, dy]) => { const b = document.querySelector('#board').getBoundingClientRect(), s = b.width / 7; return [b.left + (i % 7 + dx) * s, b.top + ((i / 7 | 0) + dy) * s]; }, [i, dx, dy]);
export const tapSquare = async (page, i, dx, dy) => { const [x, y] = await at(page, i, dx, dy); await page.touchscreen.tap(x, y); };
export const tapOn = async (page, q) => { const b = await page.locator(q).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
// what the page itself says is on the board, read from the labels a screen reader would get
export const read = page => page.evaluate(() => { const g = document.querySelector('#game'), t = [...document.querySelectorAll('.hit')].map(h => h.getAttribute('aria-label')), pick = f => t.map((x, i) => f(x) ? i : -1).filter(i => i >= 0);
  return { said: document.querySelector('#live').textContent, focus: document.activeElement.id || document.activeElement.getAttribute('aria-label') || document.activeElement.tagName, phase: g.dataset.phase, turn: +g.dataset.turn, mode: g.dataset.mode, head: document.querySelector('#head').textContent, line: document.querySelector('#line').textContent, white: pick(x => x.includes('white sheep')), black: pick(x => x.includes('black ram')), water: pick(x => x.includes('water')), go: pick(x => x.includes('move here')), sink: pick(x => x.includes('sink this')), sel: pick(x => x.includes('selected'))[0] ?? -1 }; });
// the page lets the second tap of a double tap, and a tap on a button that has only just appeared, go by: careful fingers wait this long
export const pause = page => page.waitForTimeout(460);
export const until = (page, phases, ms = 15000) => page.waitForFunction(p => p.includes(document.querySelector('#game').dataset.phase), [phases].flat(), { timeout: ms });
export const saved = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
// a log written as six digits a turn: from, to, sunk
export const log = t => t.split(' ').map(q => ({ f: +q.slice(0, 2), t: +q.slice(2, 4), s: +q.slice(4) }));
export const rebuild = s => s.log.reduce((p, t) => I.play(p, t), I.start(s.first));
// a game played by the engine, cut after n turns, ready to be put in the save slot
export function game(n, { levels = ['medium', 'medium'], first = 0, seedNo = 7, ...rest } = {}) { seed(seedNo); let p = I.start(first); const log = []; while (log.length < n && I.winner(p) < 0) { const t = I.think(p, levels[p.t], rng, { ms: 60 }); log.push(t); p = I.play(p, t); } return { mode: 'cpu', level: 'easy', first, sound: false, log, ms: log.length * 5200, counted: I.winner(p) >= 0, score: { easy: [2, 1] }, played: 4, ...rest, end: I.winner(p) }; }
