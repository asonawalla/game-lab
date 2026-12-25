// The whole app without a page: real sessions, progress, missions and verbs; a window, an interface and a graphics card that only remember what was asked of them.
import { createGround } from '../src/world/ground.js';
import { SITES } from '../src/world/sites.js';
import { createApp } from '../src/game/app.js';
import { CAM, SteadyCamera } from '../src/game/cameras.js';

/** Something that can be listened to. */
export function target(extra = {}) {
  const l = {}; return { l, addEventListener: (t, f) => { (l[t] ||= []).push(f); }, removeEventListener: (t, f) => { l[t] = (l[t] || []).filter((x) => x !== f); }, fire: (t, e = {}) => { for (const f of [...(l[t] || [])]) f(e); }, ...extra };
}
export function storage(seed = {}) { const m = new Map(Object.entries(seed)); return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; }
/** A gamepad as the browser shows it. mapping '' = one that does not say how it is laid out. */
export function pad({ index = 0, axes = [0, 0, 0, 0], on = [], mapping = 'standard', buttons = 17, id = `pad ${index}`, values = {}, vibrationActuator } = {}) {
  return { index, id, connected: true, mapping, axes, vibrationActuator, buttons: Array.from({ length: buttons }, (_, i) => ({ pressed: on.includes(i) || values[i] > 0.5, value: values[i] ?? (on.includes(i) ? 1 : 0) })) };
}

/** Like ui/ui.js as far as the app can tell: which screen is up, with which panel over it, whether it has the keys, and what its buttons do. */
function fakeUI(actions) {
  const OK = { menu: () => ui.pick && actions.fly(ui.pick), pause: () => actions.resume(), landing: () => actions.restart(), crash: () => actions.restart(), replay: () => actions.restart() };
  const BACK = { pause: () => actions.resume(), landing: () => actions.quit(), crash: () => actions.quit(), replay: () => actions.exitReplay() };
  let last = null, noticed = null, seen = null, where = '', planned = null, wherePage = '';
  const mount = (name, data) => { ui.panel = null; ui.screen = name; ui.data = data; actions.screen?.(name); }, back = () => { if (ui.panel) ui.close(); else BACK[ui.screen]?.(); };
  const ui = {
    screen: null, panel: null, data: null, pick: null, toasts: [], loads: 0, hints: [], info: null, prints: [], free: null, covered: null, map: null, maps: [], actions,
    get blocking() { return !!noticed || (ui.screen !== null && ui.screen !== 'replay'); },
    show(name, data = {}) { if (name === 'landing' || name === 'crash') last = [name, data]; if (name === 'replay' && ui.screen === 'replay') { Object.assign(ui.data, data); return true; } mount(name, data); if (name === 'menu') actions.look(data.mission); return true; },
    open(name) { ui.panel = name; }, close() { ui.panel = null; },
    reopen() { if (last) mount(...last); return !!last; }, hide() { ui.screen = ui.panel = null; actions.screen?.(null); },
    loading(what) { if (what) ui.loads++; ui.moving = !!what; }, boot() {}, notice(kind) { noticed = kind || null; }, toast(text) { if (text) ui.toasts.push(text); ui.toastNow = text; return text ? 3 : 0; }, picture(url) { ui.prints.push(url); return true; }, caption() {}, hint(t) { ui.hints.push(t); }, resetFlight() {}, setFlightOverlay(s, info) { ui.info = info; },
    onKey(e) { if (!ui.screen || e.ctrlKey || e.altKey || e.metaKey) return false; if (ui.screen === 'replay' && e.code !== 'Escape') return false; if (e.code === 'Escape') back(); else if (e.code === 'Enter') OK[ui.screen]?.(); else if (e.code === 'KeyM') return false; return true; },
    nav(d) { if (d === 'restart') { if (!ui.panel && !noticed && ['pause', 'landing', 'crash'].includes(ui.screen)) actions.restart(); } else if (d === 'ok') OK[ui.screen]?.(); else if (d === 'back') back(); return true; },
    gap: () => ui.free, beside: null, words: [{ x0: 20, y0: 440, x1: 260, y1: 560, large: true }, { x0: 500, y0: 420, x1: 700, y1: 440, large: false }], grounds: [], setGround(g) { ui.grounds.push(g); }, dispose() {}, setMap(m) { ui.map = m; ui.maps.push(m); },
    /** What the page of a landing or a crash leaves free. The same object until something has moved. */
    plan(page, data) { const { w, h } = ui.layout, p = { page, w, h, gap: ui.free, beside: ui.screen === page ? ui.beside : null, words: ui.words, buttons: [{ x0: 20, y0: 16, x1: 150, y1: 64 }] }, now = JSON.stringify(p); if (now === wherePage) return planned; wherePage = now; return (planned = p); },
    /** covered: [x0, x1] of a panel, as in the drawings: the name goes with it when it lies on it. The same object until something has moved. */
    room() {
      if (ui.screen !== 'menu') return null; const now = JSON.stringify([ui.layout.w, ui.layout.h, ui.covered]); if (now === where) return seen; where = now;
      const { w, h } = ui.layout, [a, b] = ui.covered || [0, 0], x0 = a === 0 ? b : 0, x1 = a > 0 ? a : w, name = x0 ? null : { x0: 20, y0: 16, x1: 220, y1: 126 }, fly = { x0: x1 - 220, y0: h - 84, x1: x1 - 20, y1: h - 16 };
      return (seen = { free: { x0: x0 + 20, y0: 16, x1: x1 - 20, y1: h - 16 }, keep: name ? [name, fly] : [fly], name, plate: { w: 140, h: 48 }, fold: null });
    },
    layout: { w: 1, h: 1 }, setLayout(L) { ui.layout = L; },
  };
  return ui;
}

/** Like ui/touch.js: it remembers what it was told, and lets go of the controls like the real one. */
function fakeTouch(root, { input, act }) {
  const T = { layouts: [], shown: null, shows: 0, updates: 0, released: 0, act, layout: null, setLayout(L) { T.layout = L; T.layouts.push(`${L.mode} ${L.w}x${L.h}`); }, show(on) { if (on !== T.shown) { T.shown = on; T.shows++; if (!on) T.release(); } }, update() { T.updates++; }, release() { T.released++; const t = input.touch; t.x = t.y = t.brake = 0; t.sb = -1; }, dispose() {} };
  return T;
}

/** Like game/stage.js: places are a string, building one takes `slices` frames. */
function fakeStage(clock, opt) {
  const key = (m) => `${m.site}/${m.runway}/${m.timeOfDay}/${m.orbiter}`, rig = { shot: '', cuts: [], cut(s, o) { rig.shot = s; rig.side = o?.side; rig.cuts.push(s); }, eye: new SteadyCamera(CAM.rest), lift: 0, done: false };
  const freeze = { active: false, progress: 0, captured: true, clear() { freeze.active = false; }, start() { freeze.active = true; freeze.progress = 0; freeze.drawn.push({ from: rig.eye.cam(), size: stage.now }); }, drawn: [], light: 1, finish() { freeze.progress = 1; }, update(dt) { freeze.progress = Math.min(1, freeze.progress + dt); }, render() {} };
  let preset = 'high', at = '', stale = false, ghost = null;
  const stage = {
    renderer: { getContext: () => null, resetState() {} }, rig, freeze, cam: {}, hudOpts: { mode: 'off' }, stats: { calls: 0 }, effects: { onEvent() {}, reset() {}, setQuality() {} }, hud: { onEvent() {}, update() { stage.symbols++; } }, symbols: 0, craft: { orbiter: { reset() {} } }, place: null,
    get preset() { return preset; }, ratio: 1, get width() { return stage.w; }, get height() { return stage.h; }, sunk: -1, light: 1, rehearsed: 0, rehearse() { stage.rehearsed++; stage.shape = stage.now; }, gauges: [], gauge(boxes, k, drawing) { stage.gauges.push({ k, drawing }); return boxes.map(() => { const b = opt.sky || { low: 0.02, high: 0.1 }; return { low: b.low * k, high: b.high * k, mid: (b.low + b.high) / 2 }; }); }, ears: 'cockpit', drawn: 0, snaps: 0, builds: [], get ghost() { return ghost; }, get ghostSeen() { return false; }, setGhost(g) { ghost = g; },
    same: (a, b) => key(a) === key(b), surveys: [], survey(eye, dt, light) { stage.shape = stage.now; stage.seen = 'map'; stage.surveys.push({ cam: eye.cam(), light }); }, brightness: () => opt.sky || { low: 0.02, high: 0.1 },
    matches: (m) => !stale && at === `${key(m)}/${preset}`,
    * build(m) { const want = `${key(m)}/${preset}`; for (let i = 0; i < opt.slices; i++) { clock.t += 20; yield { f: i / opt.slices, what: 'ground' }; } at = want; stale = false; stage.builds.push(want); rig.shot = 'chase'; stage.place = { ground: createGround(m.site, m.runway), night: 0, runway: SITES[m.site].runways[m.runway], env: { night: 0, sunElev: 1, lightDir: { x: 0.5, y: 0.7, z: 0.5 }, ...opt.env }, world: { setMarks() {}, ...opt.world } }; },
    reset() { freeze.clear(); stage.light = 1; }, w: 1, h: 1, wrong: 0, shape: '', get now() { const L = stage.hands; return `${L?.panel ? `${L.view.w}x${L.view.h} of ` : ''}${stage.w}x${stage.h}`; },
    update(s, dt, view) { stage.seen = view; stage.shape = stage.now; }, draw() { stage.drawn++; if (stage.shape !== stage.now) stage.wrong++; return true; }   /* wrong: a picture whose camera thought that the window was another one */, snapshot(then) { stage.snaps++; then(new Blob(['x'])); }, resizes: 0, resize(w, h, dpr) { if (w === stage.w && h === stage.h && dpr === stage.dpr) return false; stage.w = w; stage.h = h; stage.dpr = dpr; stage.resizes++; return true; }, setScale() {}, levels: () => [1, 0.8], setPreset(q) { preset = q; }, setCalm() {}, lost() { stale = true; }, hands: null, seats: [], setHands(L) { stage.hands = L; const want = L ? `${L.mode} ${L.w}x${L.h}` : 'whole'; if (stage.seats.at(-1) !== want) stage.seats.push(want); }, memory: () => ({}), dispose() {},
  };
  return stage;
}

/**
 * boot() gives { app, ui, stage, win, canvas, doc, frame(n), key(code, o), pad(...), ... }. frame() is one picture at 60 Hz through the real loop, not in manual mode,
 * so that loading takes several of them. o = { settings, storage (null = forbidden), slices, world, framed: inside another page, phone: [w, h] a screen that is touched, wake, share: what asking for a wake lock or for the share sheet gives, nav: what else the browser knows, env: the light of every place, sky: how bright it is behind the name on the map }
 */
export function bootApp(o = {}) {
  const clock = { t: 1000 }, mem = o.storage === null ? null : o.storage || storage(); let cb = null; const real = performance.now;
  Object.defineProperty(globalThis, 'localStorage', mem ? { value: mem, configurable: true, writable: true } : { get() { throw new Error('SecurityError'); }, configurable: true });
  globalThis.requestAnimationFrame = (f) => { cb = f; return 1; }; globalThis.cancelAnimationFrame = () => { cb = null; };
  performance.now = () => clock.t; let pads = [];
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads, ...(o.wake ? { wakeLock: { request: o.wake } } : {}), ...(o.share ? { canShare: () => true, share: o.share } : {}), ...o.nav }, configurable: true });
  const doc = target({ hidden: false, documentElement: target(), pointerLockElement: null, saved: 0, body: { append() {} }, createElement: () => ({ style: {}, click() { doc.saved++; }, remove() {} }), exitPointerLock() { doc.pointerLockElement = null; doc.fire('pointerlockchange'); } });
  const [W, H] = o.phone || [1280, 720], media = { touch: !!o.phone, fns: [] }, canvas = target({ style: {}, clientWidth: W, clientHeight: H, setPointerCapture() {}, locks: 0 });
  if (o.lock !== undefined) canvas.requestPointerLock = () => { canvas.locks++; if (o.lock === 'refuse') return Promise.reject(new Error('no')); doc.pointerLockElement = canvas; doc.fire('pointerlockchange'); return Promise.resolve(); };
  const win = target({ document: doc, innerWidth: W, innerHeight: H, devicePixelRatio: 1, location: { search: o.search || '', hash: o.hash || '', reload() {} }, screen: o.phone ? { width: Math.min(W, H), height: Math.max(W, H) + 84 } : undefined,
    matchMedia: (q) => ({ get matches() { return media.touch && /hover: none/.test(q); }, addEventListener(t, f) { if (/hover: none/.test(q)) media.fns.push(f); } }) }); win.self = win; win.top = o.framed ? {} : win; globalThis.location = win.location; if (o.claude) win.claude = o.claude;
  if (o.settings) { mem.setItem('wheels-stop.save', JSON.stringify({ version: 1, settings: o.settings })); }
  let ui, stage, touch; const said = [], sounds = [], moods = [], noop = () => {}, audio = { onCaption: noop, setVolumes: noop, setMuted: noop, screen: (n) => moods.push(n), ui: (n) => sounds.push(n), unlock: noop, startRun: noop, endRun: noop, onEvent: noop, update: noop, say: (id) => { said.push(id); return true; }, dispose: noop };
  const opt = { slices: o.slices ?? 6, world: o.world, env: o.env, sky: o.sky };
  const app = createApp({ canvas, uiRoot: null, win, make: { ui: (root, actions) => (ui = fakeUI(actions)), audio: () => audio, stage: () => (stage = fakeStage(clock, opt)), touch: (root, x) => (touch = fakeTouch(root, x)) } });
  const T = {
    app, ui, win, doc, canvas, said, sounds, moods, clock, opt, mem, media, touch, get stage() { return stage; }, set pads(p) { const none = !pads.some(Boolean); pads = p; if (none && p.some(Boolean)) win.fire('gamepadconnected', { gamepad: p.find(Boolean) }); },
    frame(n = 1, dt = 1000 / 60) { for (let i = 0; i < n; i++) { clock.t += dt; const f = cb; f?.(clock.t); } return T; },
    until(test, most = 9000) { let n = 0; while (!test() && n++ < most) T.frame(); if (n > most) throw new Error('it never happened'); return n; },
    key(code, e = {}) { const ev = { type: 'keydown', code, key: code, preventDefault() {}, ...e }; win.fire('keydown', ev); if (!e.hold) win.fire('keyup', ev); return T; },
    /** The page gets this size, with the browser saying so or not. */
    size(w, h, tell = 'resize') { canvas.clientWidth = win.innerWidth = w; canvas.clientHeight = win.innerHeight = h; if (tell) win.fire(tell); return T; },
    /** A finger on the picture, or on something else. */
    finger(what, x = 300, y = 300, { id = 1, on = canvas } = {}) { win.fire(`pointer${what}`, { pointerType: 'touch', pointerId: id, isPrimary: id === 1, button: what === 'move' ? -1 : 0, clientX: x, clientY: y, target: on }); return T; }, tap(x, y) { return T.finger('down', x, y).finger('up', x, y); },
    /** One press of a gamepad button, or one nudge of its stick. */
    press(...on) { for (const p of [[], on, []]) { T.pads = [pad({ on: p })]; T.frame(); } return T; },
    fly(m) { ui.actions.fly(m); T.until(() => app.mode === 'flying' || app.mode === 'paused'); return app.session; },
    /** The run ends now, with this result and so many stars. */
    over(outcome, total, facts = {}, stars = 0) {
      const S = app.session, card = { total, counts: !S.record.autopilotUsed, stars, medal: [null, 'bronze', 'silver', 'gold'][stars], why: '', items: [], goals: [], facts: { outcome, onRunway: outcome === 'landed', ...facts } };
      S.finish = () => { S.card = card; return card; }; S.record.outcome = outcome; if (outcome === 'crash') S.record.crash = { reason: 'TERRAIN', t: S.state.t }; S.recorder.close(S.state); S.sim.interp = (k, view) => view; return card;   // she stays where she is, whatever she was doing
    },
    /** ... and its page is up. */
    end(...a) { const card = T.over(...a); T.until(() => app.mode === 'result', 900); return card; },
    /** A page that can be left, or a flight: anything else is a dead end. */
    get sound() { return !app.loading && (app.mode === 'flying' ? !ui.blocking : ui.screen !== null && { paused: 'pause', result: 'landing crash', replay: 'replay', menu: 'menu' }[app.mode]?.includes(ui.screen)); },
    done() { app.dispose(); performance.now = real; },
  };
  app.boot(); T.until(() => app.ready && !app.loading && ui.screen === 'menu'); return T;
}
