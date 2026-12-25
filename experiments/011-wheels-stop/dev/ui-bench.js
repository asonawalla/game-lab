// What dev/ui.html shows. A small game stands behind the interface: it answers every button, so that one can walk through all of it.
import { createUI } from '/src/ui/ui.js';
import { createTouch } from '/src/ui/touch.js';
import { Input } from '/src/game/input.js';
import { createProgress, SAVE_KEY } from '/src/game/progress.js';
import { flownFrom, fullMission, missionById, MISSIONS } from '/src/game/missions.js';
import { frameRoute } from '/src/game/mapview.js';
import { LEGIBLE, findLight, luminances, pieces, share } from '/src/game/legible.js';
import { fillOn } from '/src/game/portrait.js';
import { flyRoute, routeOf } from '/src/game/route.js';
import { scoreRun } from '/src/game/scoring.js';
import { goalById } from '/src/game/goals.js';
import { SAY } from '/src/game/say.js';
import { computeLayout, createLayout, creaseOf } from '/src/shared/layout.js';
import { createState, PHASE, GEAR } from '/src/shared/state.js';
import { FT2M, KT2MS } from '/src/shared/units.js';
import { SHAPES } from '/tools/ui-pages.mjs';
import { freeze, landing } from '/tests/content.fixtures.mjs';
import { SITES } from '/src/world/sites.js';

const qs = new URLSearchParams(location.search), $ = (q) => document.querySelector(q), kind = qs.get('case') || '', screen = qs.get('screen') || 'menu', shape = qs.get('shape') || 'desk', log = [];
const frames = (n) => new Promise((done) => { const go = () => (n-- > 0 ? requestAnimationFrame(go) : done()); go(); });

// ------------------------------------------------------------------------------------------------ records
/** What a save file holds after a few evenings: mission -> [best, stars, landings]. */
const SOME = { 'drill-flare': [905, 3, 4], 'drill-speed': [742, 2, 2], 'drill-hac': [781, 2, 3], 'sts-26': [866, 3, 5], 'sts-41b': [612, 1, 2] };
function save(level) {
  const all = level === 'all', flown = all ? Object.fromEntries(MISSIONS.map((m, i) => [m.id, [640 + ((i * 97) % 340), 1 + (i % 3), 2 + (i % 5)]])) : level === 'some' ? SOME : {}, missions = {}; let landings = 0;
  for (const [id, [best, medal, n]] of Object.entries(flown)) {
    landings += n; missions[id] = { best, medal, runs: n + 1, landings: n, crashes: 1, history: Array.from({ length: n }, (_, i) => [(2100 + ((i * 1313 + best * 7) % 4200)) * FT2M, (((i * 37 + best) % 90) - 45) * FT2M, (1.4 + ((i + best) % 7)) * FT2M, 200 * KT2MS, best - i * 20, medal, 20700 + best % 90 + i]) };
  }
  const done = all ? ['butter', 'on-the-mark', 'gold', 'night', 'wheels-stop', 'three-sites', 'daily'] : ['butter', 'gold', 'wheels-stop'];
  return JSON.stringify({ version: 1, missions, stats: { runs: landings, landings }, achievements: level === 'none' ? {} : Object.fromEntries(done.map((id) => [id, '2026-12-20'])), seen: { thumb: kind !== 'shows', week: kind !== 'toast' }, settings: Object.fromEntries((qs.get('set') || '').split(',').filter(Boolean).map((x) => { const [k, v] = x.split(':'); return [k, v === 'true' ? true : v === 'false' ? false : v]; })) });
}
const memory = new Map([[SAVE_KEY, save(qs.get('records') || 'some')]]);
const progress = createProgress({ getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) });

// ------------------------------------------------------------------------------------------------ flights
/** What was flown: a good landing, one with every deduction there is room for, the computer's, a crash. */
const FLOWN = { sink: 4.6, down: 2980, kt: 201, lat: 14, nose: 2.6 }, BAD = { ...FLOWN, bounces: 2, tyres: 1, gear: 180, tail: 4, tailPitch: 15, off: { t: 4, max: 9 } };
function ended(m) {
  const record = screen === 'crash' ? freeze() : landing(kind === 'many' ? BAD : FLOWN); record.autopilotUsed = kind === 'computer';
  const card = scoreRun(record, m, 'pilot', { auto: kind === 'computer' }); if (kind === 'full') card.total = 1000;      // nobody gets there, but there has to be room for it
  return { mission: m, card, news: { goals: kind === 'goal' ? [goalById('butter')] : [] } };
}
const state = createState(), info = { device: shape === 'desk' ? 'keys' : 'touch', chute: true, assist: 'pilot', coach: true, seated: true, pull: 0, stick: null, low: 0, night: 0 };
Object.assign(state, { t: 20, phase: PHASE.OGS, radAlt: 9000 * FT2M, eas: 300 * KT2MS, gs: 160, vs: -50, gamma: -0.35, gear: GEAR.UP, speedbrakeAuto: true, speedbrake: 0.42, speedbrakeCmd: 0.42 });

// ------------------------------------------------------------------------------------------------ the picture
const still = $('#still');
function show(name, x = 0, y = 0, w = innerWidth, h = innerHeight) {
  const img = document.createElement('img'); img.src = `/dev/plates/${name}.jpg`; img.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;object-fit:cover`; still.replaceChildren(img); still.style.background = ''; return img.decode().catch(() => {});
}
/** In flight there are two of them. After it there is a real one for every shape (tools/plates.mjs): on concrete or, case=bright, on the lakebed; a crash by day or, case=night, by night. */
const plate = (what) => (what === 'fly' ? `fly-${innerHeight > innerWidth ? 'hand' : 'desk'}` : `${what === 'land' ? (kind === 'bright' ? 'bright' : 'land') : kind === 'night' ? 'night' : 'crash'}-${shape}`);
/** Which letters and which buttons that picture needs, as game/portrait.js finds it out. In its light nothing is changed any more. */
function groundOf({ w, h, words, buttons }) {
  const img = still.querySelector('img'), c = document.createElement('canvas'), k = Math.max(w / img.naturalWidth, h / img.naturalHeight), iw = img.naturalWidth * k, ih = img.naturalHeight * k; c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
  const of = ({ x0, y0, x1, y1, large }) => { const all = luminances(g.getImageData(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)).data); return { low: share(all, 0.05), mid: share(all, 0.5), high: share(all, 0.95), need: large ? LEGIBLE.large : LEGIBLE.small }; };
  const tone = findLight(() => words.flatMap(pieces).map(of), { light: 1, nudge: 1, nudges: [0, 0] })?.tone || 'dark'; return { tone, fill: fillOn(buttons.slice(1).map(of), tone) };
}

// ------------------------------------------------------------------------------------------------ the game
// Mission, start and panel are asked for as a player would do it: in the address, which the interface reads when it is made.
const mission = missionById(qs.get('mission') || 'sts-41b'), start = qs.get('start') || (qs.has('mission') ? '' : 'long'), panels = ['missions', 'free', 'records', 'help', 'settings'];
let now = start ? flownFrom(mission, start) : mission;
try { history.replaceState(null, '', `${location.pathname}${location.search}#mission=${mission.id}${start ? `&start=${start}` : ''}${panels.includes(screen) ? `&panel=${screen}&tab=${qs.get('tab') || ''}` : ''}`); } catch { /* no address here */ }
const ways = new Map(); let seen = null;
function wayOf(m) { const key = JSON.stringify(m), fly = () => { const job = flyRoute(m); let r; do r = job.next(); while (!r.done); return r.value; }; if (!ways.has(key)) ways.set(key, routeOf(m) || fly()); return ways.get(key); }
/** The way as the game puts it there (game/menumap.js), over bare sand in the place of the picture. */
function frame() {
  const room = ui.room(); if (!room || room === seen || !now) return; seen = room; const m = fullMission(now);
  still.replaceChildren(); still.style.background = '#c3b291'; ui.setMap({ view: frameRoute(wayOf(m), { ...room, w: innerWidth, h: innerHeight, runway: SITES[m.site].runways[m.runway] }), tone: 'light', ready: kind !== 'dark' });
}
const say = (name) => (...a) => { log.push([name, ...a.map((x) => x?.id ?? x)]); };
const actions = {
  progress, look(m) { say('look')(m); now = m; seen = null; }, fly(m) { say('fly')(m); now = m; fly(); }, resume() { say('resume')(); fly(); }, restart() { say('restart')(); fly(); }, quit() { say('quit')(); ui.show('menu', { mission: now }); },
  replay() { say('replay')(); replay(); }, exitReplay() { say('exitReplay')(); ui.reopen(); }, seek: say('seek'), savePicture() { say('savePicture')(); ui.picture('/dev/plates/land-desk.jpg'); }, view: say('view'), playPause: say('playPause'),
  precious: () => kind === 'ask', canAutoland: () => true, autoland: () => 'Sure?', setting: say('setting'), sound() {}, screen: say('screen'), recordsExpire: () => true,
};
const ui = createUI($('#ui'), actions), touch = createTouch($('#ui'), { input: new Input(), act: say('act'), sound() {}, settings: progress.settings }), layout = createLayout();
function fly() { show(plate('fly')); ui.hide(); tick(); }
function tick() { ui.setFlightOverlay(state, info); if (shape !== 'desk') { touch.update(state, info); touch.show(ui.screen === null || ui.screen === 'pause'); } }
async function land(name) { const data = ended(now); await show(plate(name === 'crash' ? 'crash' : 'land')); ui.show(name, data); ui.setGround(groundOf(ui.plan(name, data))); }
function replay() { show(plate('land')); ui.show('replay', { camera: 'Beside the runway', paused: false, at: 0.42, mark: 0.7, marks: [{ at: 0.3, label: 'Landing gear' }] }); if (kind === 'end') ui.show('replay', { paused: true, at: 1 }); }

const CASES = {
  menu() {}, more: () => ui.show('menu') && press('Menu'),
  pause() { show(plate('fly')); ui.hide(); tick(); ui.show('pause', { mission: now, reason: kind === 'why' ? SAY.padLost : '' }); tick(); if (kind === 'ask') press('Restart'); },
  landing: () => land('landing'), crash: () => land('crash'), async points() { await land('landing'); press('Points'); }, replay,
  flight() {
    show(plate('fly')); ui.hide(); info.stick = shape === 'desk' ? { x: 0.3, y: -0.4 } : null;
    if (kind === 'shows') { info.mission = 'drill-flare'; state.radAlt = 3500 * FT2M; state.t = 1; } else { Object.assign(state, { phase: PHASE.PREFLARE, radAlt: 1700 * FT2M }); state.guid.flareCue = 1; state.guid.gammaCmd = -0.2; }
    if (kind === 'failure') state.failures = ['SB_STUCK']; tick();
    if (kind !== 'shows') ui.hint(shape === 'desk' ? 'Follow the diamond.' : 'Pull the stick down and follow the diamond.'); ui.caption('Two thousand feet of runway left.', 'Pilot', { hold: 999 });
    if (kind === 'toast') ui.toast('Goal reached: Touch down at under 1 ft/s', { hold: 999 });
  },
  loading() { ui.hide(); ui.loading({ title: now.title }, 0.4); },
  async boot() {
    const page = new DOMParser().parseFromString(await (await fetch('/index.html')).text(), 'text/html'); document.head.append(document.adoptNode(page.querySelector('style'))); document.body.append(document.adoptNode(page.getElementById('boot')));
    $('#boot .bar i').style.transform = 'scaleX(0.4)'; if (kind !== 'failed') return;
    const s = document.createElement('script'); s.textContent = [...page.scripts].find((x) => /bootFailed/.test(x.textContent)).textContent; document.body.append(s); bootFailed({ message: 'Uncaught Error: The picture could not be made.' }); removeEventListener('error', bootFailed, true); removeEventListener('unhandledrejection', bootFailed);      // of index.html, global there
  },
  notice() {
    ui.show('menu'); if (kind === 'picture') { replay(); ui.picture('/dev/plates/land-desk.jpg'); } else ui.notice(kind === 'late' ? 'context' : kind || 'webgl', kind === 'error' ? 'TypeError: undefined is not a function' : '', kind === 'late');
  },
};
/** Press the button with these words on it. */
function press(words) { const b = [...document.querySelectorAll('#ui button')].find((x) => (x.getAttribute('aria-label') || x.textContent) === words); b?.click(); }

function fit() {
  const [top, right, bottom, left] = (qs.get('inset') || '0,0,0,0').split(',').map(Number), w = innerWidth, h = innerHeight, root = document.documentElement.style;
  for (const [k, v] of Object.entries({ sat: top, sar: right, sab: bottom, sal: left })) root.setProperty(`--${k}`, `${v}px`);
  const hands = shape !== 'desk', wide = Math.min(w, h) > 480;
  computeLayout({ w, h, touch: hands, insets: { top, right, bottom, left }, crease: hands ? creaseOf({ w, h, screenW: wide ? 669 : 466, screenH: wide ? 951 : 678 }) : 0, lefty: qs.has('lefty') }, layout); ui.setLayout(layout); touch.setLayout(layout); seen = null;
}

const again = () => { frame(); requestAnimationFrame(again); }; addEventListener('resize', fit); addEventListener('keydown', (e) => { ui.onKey(e); });

ui.boot(1); fit(); await document.fonts.load('700 76px "WS Sans"'); await document.fonts.load('400 17px "WS Sans"');
if (screen === 'menu' || panels.includes(screen)) ui.show('menu', { mission: now }); else await CASES[screen]();
again(); await frames(3); if (screen === 'menu' && kind === 'toast') await new Promise((done) => setTimeout(done, 1200));      // until the interface brings up the note about Safari by itself: the longest there is
if (kind === 'more' || kind === 'end') press('Show more'); if (kind === 'end') { await frames(3); const b = $('.panel-body'); if (b) b.scrollTop = 1e6; }
await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); await frames(3);
window.uiDev = { ready: true, SHAPES, ui, progress, log, touch, state, info, layout, tick };
