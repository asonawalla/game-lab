import { Match } from './match.js';
import { Tutorial } from './tutorial.js';
import { makeHaptic } from './haptics.js';
import { GameView } from './view/view.js';
import { renderPortraits } from './view/portraits.js';
import { warmModels } from './view/models.js';
import { GameAudio } from './audio/audio.js';
import { Hud } from './ui/hud.js';
import { Input } from './ui/input.js';
import { Menus } from './ui/menus.js';
import { icon } from './ui/icons.js';
import { OPS, RIVALS, opById, opConfig, resultOf, recordOp } from './meta/campaign.js';
import { ladderConfig, nextOpponent, recordLadder } from './meta/ladder.js';
import { loadProfile, saveProfile, syncProfile, attachCloud, syncCloud, flushCloud, storageOk, progressOk, saveMatch, loadMatch, clearMatch, matchTaken, newProfile } from './meta/save.js';
import { UNITS } from './sim/data.js';
import { Sim } from './sim/sim.js';
import { X } from './sim/hex.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const DEV = query.has('dev'), MANUAL = query.has('manual');
// A ladder match's opponent as recordLadder wants it.
const rated = ({ opp }) => ({ rating: opp.rating, rival: { id: opp.rivalId }, map: { id: opp.mapId } });
// The record remembers which match it was and what it moved, so two copies of it can be put together without counting one twice.
const rate = (profile, info, result) => { const r = recordLadder(profile, rated(info), result); Object.assign(profile.ladder.history.at(-1), { id: info.id, d: r.delta }); return r; };
// Screens that show the profile, and so go stale when another tab or the cloud changes it.
const LIVE = new Set(['title', 'campaign', 'loadout', 'ladder', 'settings']);
// A save from another version may not open. Then it is gone, but it must never stop the game from starting.
const revive = (m) => { try { return Sim.restore(m.sim); } catch { clearMatch(); return null; } };

class App {
  constructor() {
    this.root = $('app'); this.canvas = $('stage');
    // A host may lay a bar of its own over the page without the browser knowing: ?top=60 keeps that many pixels clear.
    const bar = Math.min(200, parseFloat(query.get('top')) || 0); if (bar > 0) { document.documentElement.style.setProperty('--host-top', bar + 'px'); document.documentElement.classList.add('host-bar'); }
    this.profile = loadProfile();
    this.portraits = new Map();
    this.haptic = makeHaptic(() => this.profile.settings.haptics);
    this.audio = new GameAudio();
    this.view = new GameView(this.canvas, { quality: query.get('gfx') || this.profile.settings.quality });
    this.view.onPicture = () => this.picture();
    this.match = null; this.hud = null; this.input = null; this.tutorial = null;
    this.size = { w: 0, h: 0, layout: '' };
    this.menus = new Menus($('menus'), this);
    this.applySettings();
    this.layout(true);
  }
  async boot() {
    if (window.__stopped) return; // a stylesheet is missing, and the loading screen has said so
    // Words drawn before their font is there are blank, and then push each other aside. A slow connection waits three seconds at most.
    await Promise.race([Promise.allSettled(['500 17px Barlow', '600 19px Barlow', '700 20px Barlow', '700 34px Stencil'].map((f) => document.fonts.load(f))), new Promise((done) => setTimeout(done, 3000))]);
    attachCloud(this.profile, () => this.news()); // may take a minute, or never answer
    let results = false;
    try { results = this.settle(); } catch (e) { console.error(e); } // a damaged save must not stop the game from starting
    if (!results) this.arrive();
    $('curtain').classList.add('off');
    window.__booted = true;
    this.events();
    if (!MANUAL) requestAnimationFrame((t) => this.loop(t));
    renderPortraits(null, 0, window.devicePixelRatio > 1.5 ? 320 : 160).then((m) => { for (const [k, v] of m) this.portraits.set(k, v); this.menus.portraitsReady?.(); });
    Promise.resolve(warmModels()).then(() => this.view.preload());
  }
  // Goes where the address says.
  arrive() { if (location.hash === '#match' && this.hasSavedMatch) this.resumeMatch(true); else this.menus.follow(); }
  // False when progress will be gone once the page is closed.
  get progressOk() { return progressOk(); }
  // The same for a saved match, which never leaves this browser.
  get matchOk() { return storageOk(); }
  save() { if (saveProfile(this.profile)) this.news(); }
  // The profile changed behind the player's back: another tab saved, or the cloud copy arrived.
  news() { this.applySettings(); this.refresh(); }
  // Draws the current menu again, but never under a finger or an open question.
  refresh() {
    clearTimeout(this.redraw); const { now } = this.menus;
    if (this.match || !LIVE.has(now?.name)) return;
    this.redraw = setTimeout(() => {
      if (this.match || this.menus.now !== now) return; // whatever came next was drawn with the news
      if (this.menus.asking || this.view.touch.size) return this.refresh();
      this.menus.show(now.name);
    }, 250);
  }
  applySettings() {
    const s = this.profile.settings;
    this.audio.setVolumes({ sfx: s.sfx, music: s.music });
    this.view.setQuality?.(query.get('gfx') || s.quality);
    this.view.calm = s.calm || matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  resetProgress() { Object.assign(this.profile, newProfile(), { reset: Math.max(Date.now(), (this.profile.reset || 0) + 1) }); clearMatch(); this.save(); this.applySettings(); }

  // ---------- starting and ending battles ----------
  get hasSavedMatch() { const m = loadMatch(); this.savedId = m?.info.id; return !!m; }
  get savedInfo() { return loadMatch()?.info || null; }
  startOp(op, diff = this.profile.difficulty) {
    if (typeof op === 'string') op = opById(op);
    this.giveUp();
    const cfg = opConfig(op, diff, this.profile, (Date.now() % 1e9) | 0);
    this.begin({ cfg, info: { mode: 'campaign', opId: op.id, diff, rivalId: op.rival, title: op.title } });
  }
  startLadder(opp) {
    if (this.giveUp() || !opp) opp = nextOpponent(this.profile);
    this.begin({ cfg: ladderConfig(this.profile, opp), info: { mode: 'ladder', opp: { rating: opp.rating, seed: opp.seed, mapId: opp.map.id, rivalId: opp.rival.id }, rivalId: opp.rival.id, title: `Ladder match, rated ${opp.rating}` } });
  }
  // Runs again after the rival's card, as at the start. A page that was loaded there stays `paused` until somebody is ready.
  resumeMatch(paused = false) {
    try {
      const m = loadMatch(); if (m && this.settle()) return;
      if (m && revive(m)) return this.begin({ saved: m.sim, info: m.info, paused });
    } catch (e) { console.error(e); clearMatch(); this.teardown(); } // or Resume would fail the same way on every launch
    this.menus.show('title');
  }
  // Walking away from a saved match. On the ladder that is a loss, or quitting would be the best defence.
  // True when a loss was recorded, which also changes who comes next.
  giveUp() {
    const m = loadMatch(), sim = m?.info.mode === 'ladder' && revive(m); clearMatch();
    if (!sim) return false;
    rate(this.profile, m.info, { ...resultOf(sim), won: false }); this.save();
    return true;
  }
  // The page can go away during the finale. The match was decided by then, so it still counts.
  settle() {
    const m = loadMatch(), sim = m?.sim.over && revive(m); if (!sim) return false;
    this.wrapUp(m.info, resultOf(sim));
    return true;
  }
  get decided() { return !!this.match?.sim.s.over; }
  restartMatch() {
    const i = this.match?.info; if (!i || !this.ours()) return;
    if (this.decided) return this.finish();
    if (i.mode === 'ladder') return this.concede();
    delete i.tut; this.startOp(i.opId, i.diff);
  }
  begin({ cfg, saved, info, paused }) {
    this.teardown();
    this.audio.unlock();
    info.id ||= Date.now() + Math.random(); // names the match across tabs and in the ladder record, in the order they were begun
    const match = (this.match = new Match({ cfg, saved, info, view: this.view, audio: this.audio, haptic: this.haptic }));
    this.view.load(match.sim);
    this.hud = new Hud($('hud'), match, { portraits: this.portraits, haptic: this.haptic, once: (k) => { const s = this.profile.seen, id = 'tip:' + k; if (s[id]) return false; s[id] = 1; this.save(); return true; } });
    this.input = new Input(this.canvas, match, this.hud);
    this.menus.hide();
    this.layout(true);
    if (!this.view.warm) this.view.warmUp(); // behind the rival's card, not at the first explosion
    match.on('pause', () => {
      if (this.intro) { this.intro.el.remove(); this.intro = null; }
      this.wake();
      if (!this.persist()) return;
      this.audio.music({ scene: 'pause' }); this.menus.show('pause', { match });
    });
    match.on('resume', () => { if (this.view.lost) return match.pause('picture'); this.menus.hide(); this.layout(); this.wake(); });
    match.on('ending', () => this.persist());
    match.on('finished', () => this.finish());
    match.on('order', ({ ids, cell, target, queued }) => {
      const types = queued ? [queued] : ids.map((id) => match.sim.unit(id)?.type);
      if (target == null && match.sim.map.keys.includes(cell) && types.every((t) => UNITS[t]?.layer === 'air')) this.hud.toast('Aircraft cannot take keys');
    });
    if (info.mode === 'campaign' && opById(info.opId).tutorial && (saved ? info.tut != null : !this.profile.ops[info.opId]?.medals[0])) this.tutorial = new Tutorial(match, this.hud);
    this.persist(true);
    this.wake();
    if (paused) { this.view.rig.intro = 1; match.pause('resume'); } else this.versus(info); // paused, the camera stands where it ends up
    if (this.view.lost) this.picture();
    this.lastSave = 0;
  }
  // A short beat to meet the rival before the clock starts.
  versus(info) {
    const r = RIVALS[info.rivalId], el = document.createElement('div');
    el.className = 'versus'; el.innerHTML = icon('rival-' + r.id) + '<h1></h1>'; el.lastChild.textContent = r.name;
    this.root.append(el);
    this.intro = { el, t: MANUAL ? 0 : 2.6 };
    el.addEventListener('pointerdown', () => { if (this.intro) this.intro.t = 0; });
  }
  endIntro() { const el = this.intro.el; this.intro = null; el.classList.add('off'); setTimeout(() => el.remove(), 260); }
  teardown() {
    this.input?.destroy(); this.hud?.destroy();
    if (this.intro) { this.intro.el.remove(); this.intro = null; }
    this.match = this.hud = this.input = this.tutorial = null;
    this.picture(); this.wake();
  }
  // Whether the running match is still this page's to play. Another tab may have picked it up, ended it or begun another.
  ours() { const how = matchTaken(this.match.info.id); if (how) this.letGo(how); return !how; }
  letGo(how) {
    const hub = this.match.info.mode === 'ladder' ? 'ladder' : 'campaign';
    this.teardown(); if (syncProfile(this.profile)) this.applySettings();
    this.menus.show('title');
    if (how === 'open') this.menus.ask({ title: 'Match open in another tab', text: 'Playing it here stops it there.', yes: 'Play here' }, () => this.resumeMatch());
    else this.menus.ask({ title: 'Match ended', text: 'It was ended in another tab.', yes: hub === 'ladder' ? 'Open ladder' : 'Open campaign', no: 'Close' }, () => this.menus.swap(hub));
  }
  catchUp() {
    if (syncProfile(this.profile)) this.news();
    if (this.match) this.ours(); else if (loadMatch()?.info.id !== this.savedId) this.refresh();
  }
  // The address changed, and not by our doing: the browser's Back, or somebody typed one. In a match that pauses it, on a page
  // over the pause it returns there, and from Paused it leaves, as Save and quit does.
  moved() {
    const { match: m, menus } = this; if (location.hash === menus.at) return;
    menus.below = null;
    if (m && m.paused && menus.current === 'pause' && !menus.asking && !this.blind) { if (this.persist()) { this.teardown(); this.arrive(); } return; }
    if (m) { menus.address('match', true); if (!m.paused) m.pause(); else if (menus.asking) menus.asking(); else if (menus.under) menus.back(); return; }
    if (menus.stack.at(-1)?.at === location.hash) menus.back(); else this.arrive();
  }
  // Leaving keeps the battle so it can be picked up from the title screen.
  quitMatch() { if (this.decided) return this.finish(); if (!this.persist()) return; this.teardown(); this.menus.show('title'); }
  // Gives up the running match, or the saved one when none is running.
  concede() {
    if (this.decided) return this.finish();
    if (this.match && !this.ours()) return;
    const m = this.match || loadMatch(), info = m?.info, sim = this.match ? m.sim : m && revive(m);
    if (!sim) return this.menus.show('title');
    this.wrapUp(info, { ...resultOf(sim), won: false, reason: 'conceded' });
  }
  finish() { if (this.ours()) this.wrapUp(this.match.info, resultOf(this.match.sim)); }
  wrapUp(info, result) {
    clearMatch();
    const data = { info, result, rival: RIVALS[info.rivalId], gained: [], unlocked: [] };
    if (info.mode === 'campaign') {
      const op = opById(info.opId);
      Object.assign(data, { op, diff: info.diff, nextOp: OPS[OPS.indexOf(op) + 1] || null }, recordOp(this.profile, op, info.diff, result));
    } else data.ladder = rate(this.profile, info, result);
    this.save();
    this.audio.music({ scene: result.won ? 'victory' : 'defeat' });
    this.teardown();
    this.menus.show('results', data);
  }
  // False when there is nothing of ours to save. Starting or resuming a match claims it from any other tab.
  persist(claim = false) {
    const m = this.match; if (!m || (!claim && !this.ours())) return false;
    saveMatch({ sim: m.sim.serialize(), info: m.info });
    return true;
  }
  // The screen stays lit while a battle runs, and only then.
  async wake() {
    const on = () => !!this.match && !this.match.paused && !document.hidden;
    if (!on()) { this.lock?.release?.().catch(() => {}); this.lock = null; return; }
    if (this.lock && !this.lock.released) return;
    try { const lock = await navigator.wakeLock?.request('screen'); if (on() && (!this.lock || this.lock.released)) this.lock = lock; else await lock?.release(); } catch { /* not allowed right now */ }
  }
  // The system can take the graphics away at any moment. No match runs behind a blank board: it pauses, and this
  // covers every menu until the board can be seen again, which mostly takes a moment.
  picture() {
    const gone = this.view.lost && !!this.match && !this.decided;
    if (gone) this.match.pause('picture');
    const rest = (v) => { const el = this.menus.now?.view.el; if (el) el.inert = v; };
    if (!gone) { if (this.blind) rest(false); this.blind?.remove(); this.blind = null; return; }
    if (this.blind) return;
    rest(true);
    const el = this.blind = document.createElement('div'); el.className = 'ask blind'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-label', 'No picture');
    el.innerHTML = '<div class="ask-box"><h2>No picture</h2><p>Your match is paused. If the picture does not come back, reload the game.</p><div class="acts"><button class="btn primary" type="button">Reload</button></div></div>';
    if (!storageOk()) el.querySelector('p').textContent += ' This browser cannot save, so reloading ends the match.';
    el.querySelector('button').addEventListener('click', () => { this.persist(); location.reload(); });
    this.menus.arm(); $('menus').append(el); el.querySelector('button').focus({ preventScroll: true });
  }

  // ---------- layout ----------
  layout(snap = false) {
    const w = this.root.clientWidth, h = this.root.clientHeight;
    if (!w || !h) return;
    const layout = w > h && (w >= 620 || h < 460) ? 'wide' : w >= 560 ? 'tall' : 'compact', was = this.size;
    this.root.classList.remove('wide', 'tall', 'compact'); this.root.classList.add(layout);
    this.root.classList.toggle('short', h < 560);
    this.size = { w, h, layout };
    this.hud?.relayout();
    this.view.setViewport({ w, h, dpr: window.devicePixelRatio || 1, insets: this.hud?.insets() || { top: 0, right: 0, bottom: 0, left: 0 }, snap });
    this.menus.relayout?.();
    // Folding or unfolding takes a moment, and so does finding your thumbs again.
    if (!snap && this.match && was.layout && (was.layout !== layout || Math.abs(w - was.w) > was.w * 0.25)) this.match.pause('fold');
    this.dirty = true;
  }
  events() {
    let queued = 0;
    const relayout = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; this.layout(); }); };
    new ResizeObserver(relayout).observe(this.root);
    window.addEventListener('orientationchange', relayout);
    let gone = false;
    const away = () => { gone = true; this.match?.pause('hidden'); this.persist(); this.audio.suspend(); this.wake(); flushCloud(); };
    const back = () => { if (!gone || document.hidden) return; gone = false; this.audio.resume(); this.wake(); this.catchUp(); syncCloud(); };
    document.addEventListener('visibilitychange', () => (document.hidden ? away() : back()));
    window.addEventListener('pagehide', away);
    window.addEventListener('pageshow', back); // a page kept by the browser can come back without a visibilitychange
    window.addEventListener('storage', () => this.catchUp());
    window.addEventListener('hashchange', () => this.moved());
    window.addEventListener('pointerdown', () => this.audio.unlock(), { capture: true });
    window.addEventListener('pointerup', () => this.audio.unlock(), { capture: true });
    for (const n of ['contextmenu', 'gesturestart', 'dblclick']) document.addEventListener(n, (e) => e.preventDefault(), { passive: false });
    document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
    window.addEventListener('keydown', (e) => {
      const m = this.match; if (!m || this.blind || (e.key !== 'Escape' && e.key !== 'p')) return;
      if (!m.paused) m.pause(); else if (this.menus.current === 'pause' && !this.menus.asking) m.resume(); // not from a page or a question opened over it
    });
  }

  // ---------- frame ----------
  loop(t) {
    requestAnimationFrame((n) => this.loop(n));
    const dt = Math.min(0.1, (t - (this.last || t)) / 1000); this.last = t;
    this.frame(dt, t);
  }
  frame(dt, now) {
    const m = this.match;
    if (!m) { this.audio.music({ scene: this.menus.current === 'results' ? 'results' : 'menu' }); return; }
    if (this.intro && (this.intro.t -= dt) <= 0) this.endIntro();
    const running = !this.intro;
    const events = running ? m.advance(dt) : [];
    if (this.match !== m) return; // the match just finished
    if (running) this.tutorial?.update(dt);
    // A paused battlefield is a still picture; no need to redraw it sixty times a second.
    if (m.paused && !this.dirty) return;
    this.dirty = false;
    this.view.frame(m.sim, m.paused ? 0 : dt, { events, alpha: m.alpha, ui: m.ui, now });
    this.hud.update(dt);
    this.sound(events, dt);
    if (running && (this.lastSave += dt) > 5) { this.lastSave = 0; this.persist(); }
  }
  sound(events, dt) {
    const m = this.match, sim = m.sim;
    let heat = 0;
    for (const e of events) {
      const cell = e.cell >= 0 ? e.cell : e.side != null ? sim.map.bases[e.side] : -1;
      const along = cell >= 0 ? X[cell] / 11 : 0;
      this.audio.event(e, { pan: this.size.layout === 'wide' ? along * 0.7 : 0, side: 0 });
      if (e.type === 'fire') heat += 0.02; else if (e.type === 'death') heat += 0.12; else if (e.type === 'launch' || e.type === 'impact') heat += 0.5;
    }
    this.heat = Math.min(1, (this.heat || 0) * Math.exp(-dt / 5) + heat);
    const silo = sim.s.silo;
    this.audio.music({ scene: 'match', intensity: Math.min(1, 0.15 + this.heat * 0.7 + (silo.phase === 'deadlock' ? 0.3 : 0)), countdown: silo.phase === 'count' ? silo.t : 0, leader: sim.leader() });
  }
}

const app = new App();
if (DEV) {
  const { attachDev } = await import('./dev.js');
  attachDev(app, MANUAL);
}
app.boot();
// Only makes the game open without a connection. Where a page may not have one, nothing changes.
if ('serviceWorker' in navigator && window.top === window && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
