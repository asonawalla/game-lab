// The pages of dev/ui.html that are photographed (tools/screens.mjs) and checked (tools/rules.mjs), and how to get at them.
import { MISSIONS } from '../src/game/missions.js';

/** Windows as docs/INTERFACE.md has them. */
export const SHAPES = { desk: [1280, 800], open: [951, 585], hand: [382, 580], book: [669, 867], low: [594, 368] };

/** name -> what stands behind "?" in the address. Every one of them in every shape. */
export const PAGES = {
  menu: 'screen=menu', 'menu-turn': 'screen=menu&start=turn', 'menu-nearer': 'screen=menu&start=turn&mission=sts-135', 'menu-drill': 'screen=menu&mission=drill-flare', 'menu-long-name': 'screen=menu&mission=special-eyes&records=all', 'menu-locked': 'screen=menu&mission=sts-135&start=long', 'menu-dark': 'screen=menu&case=dark', 'menu-toast': 'screen=menu&case=toast',
  ...Object.fromEntries(MISSIONS.map((m) => [`map-${m.id}`, `screen=menu&records=all&mission=${m.id}`])), ...Object.fromEntries(MISSIONS.map((m) => [`beside-${m.id}`, `screen=missions&records=all&mission=${m.id}`])),      // every way, alone and beside the panel
  more: 'screen=more', missions: 'screen=missions', 'missions-locked': 'screen=missions&mission=sts-90', 'missions-all': 'screen=missions&records=all', 'missions-other': 'screen=missions&tab=edw',
  free: 'screen=free', 'free-more': 'screen=free&case=more', 'free-end': 'screen=free&case=end',
  'records-missions': 'screen=records&tab=missions', 'records-touchdowns': 'screen=records&tab=touchdowns&records=all', 'records-goals': 'screen=records&tab=goals', 'records-none': 'screen=records&records=none', 'records-all': 'screen=records&records=all',
  'help-steps': 'screen=help&tab=steps', 'help-controls': 'screen=help&tab=controls', 'help-display': 'screen=help&tab=display',
  'settings-flying': 'screen=settings&tab=flying', 'settings-picture': 'screen=settings&tab=picture', 'settings-sound': 'screen=settings&tab=sound', 'settings-missions': 'screen=settings&tab=missions',
  pause: 'screen=pause', 'pause-why': 'screen=pause&case=why', 'pause-ask': 'screen=pause&case=ask',
  landing: 'screen=landing', 'landing-computer': 'screen=landing&case=computer', 'landing-full': 'screen=landing&case=full', 'landing-goal': 'screen=landing&case=goal', 'landing-bright': 'screen=landing&case=bright',
  crash: 'screen=crash', 'crash-night': 'screen=crash&case=night', points: 'screen=points', 'points-many': 'screen=points&case=many',
  replay: 'screen=replay', 'replay-end': 'screen=replay&case=end',
  flight: 'screen=flight&case=hint', 'flight-failure': 'screen=flight&case=failure', 'flight-toast': 'screen=flight&case=toast', 'flight-shows': 'screen=flight&case=shows',
  loading: 'screen=loading', boot: 'screen=boot', 'boot-failed': 'screen=boot&case=failed',
  'notice-webgl': 'screen=notice&case=webgl', 'notice-context': 'screen=notice&case=context', 'notice-late': 'screen=notice&case=late', 'notice-error': 'screen=notice&case=error', 'notice-small': 'screen=notice&case=small', 'notice-picture': 'screen=notice&case=picture',
};

/**
 * One browser and one server for a script that looks at many pages, a few of them at a time. each(page, name, shape, errors) for every page that was asked for: names and shapes are lists, empty = all of them.
 * A name also stands for everything that begins with it and a dash. inset = '59,0,34,0': what the phone keeps for itself at the top, right, bottom, left. size = '1440x900' instead of the size that the shape has.
 */
export async function visit({ names = [], shapes = [], dpr = 1, inset = '', size = '', each }) {
  const { chromium } = await import('playwright-core'), { serve } = await import('./serve.mjs'), server = await serve(0, 600), root = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', ignoreDefaultArgs: ['--hide-scrollbars'] });
  const wanted = Object.keys(PAGES).filter((n) => !names.length || names.some((x) => n === x || n.startsWith(`${x}-`))), todo = (shapes.length ? shapes : Object.keys(SHAPES)).flatMap((shape) => wanted.map((name) => [name, shape]));
  async function work() {
    let errors = []; const pages = {};      // one with a mouse and one that is touched: index.html asks for that before any script has run
    async function open(hands) {
      const page = await browser.newPage({ deviceScaleFactor: dpr, reducedMotion: 'reduce', hasTouch: hands, isMobile: hands });
      page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); return page;
    }
    for (let job; (job = todo.shift());) {
      const [name, shape] = job, [width, height] = size ? size.split('x').map(Number) : SHAPES[shape], hands = shape !== 'desk', page = pages[hands] ||= await open(hands); errors = [];
      await page.setViewportSize({ width, height }); await page.goto(`${root}/dev/ui.html?${PAGES[name]}&shape=${shape}${inset && shape !== 'desk' ? `&inset=${inset}` : ''}${size ? `&size=${size}` : ''}`);
      await page.waitForFunction('window.uiDev?.ready', null, { timeout: 15000 }).catch(() => errors.push('the page did not come up')); await each(page, name, shape, errors);
    }
  }
  try { await Promise.all(Array.from({ length: AT_ONCE }, work)); } finally { await browser.close(); server.close(); }
}
const AT_ONCE = 4;
/** node tools/x.mjs name name --shape hand,open --out folder */
export function words(argv = process.argv.slice(2)) {
  const names = [], o = {}; for (let i = 0; i < argv.length; i++) { if (argv[i].startsWith('--')) o[argv[i].slice(2)] = argv[++i]; else names.push(argv[i]); }
  return { names, shapes: o.shape ? o.shape.split(',') : [], ...o };
}
