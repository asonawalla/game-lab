// Every screen outside the battle. Screens live in ./menus/; this file owns navigation, sizing and transitions.
import { h, fillPortrait } from './menus/dom.js';
import { title } from './menus/title.js';
import { campaign } from './menus/campaign.js';
import { loadout } from './menus/loadout.js';
import { ladder } from './menus/ladder.js';
import { results } from './menus/results.js';
import { settings, pause } from './menus/system.js';
import { howto, TOPICS } from './menus/howto.js';
import { closeTip } from './menus/parts.js';
import { opById } from '../meta/campaign.js';
import { UNITS, COMMANDERS } from '../sim/data.js';

const SCREENS = { title, campaign, loadout, ladder, results, settings, pause, howto };
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const HUSH = 350; // ms a new screen ignores presses: the second half of a double tap was meant for the one before

export class Menus {
  constructor(root, app) {
    this.root = root; this.app = app;
    this.stack = []; this.now = null; // {name, data, view}
    this.last = {}; // what each screen was last shown with, so that a tab comes back to what was picked there
    this.asking = null; // closes the open question
    this.size = { w: 0, h: 0, mode: '' };
    this.quiet = 0; this.pressed = this.stale = false; this.guard();
    this.watch = new ResizeObserver(() => this.relayout()); this.watch.observe(root);
    window.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || (!this.asking && !this.stack.length)) return; e.stopImmediatePropagation(); if (this.asking) this.asking(); else this.back(); }); // before main.js hears it
  }
  get current() { return this.now?.name ?? null; }
  // True when nothing behind the current screen can be seen.
  get opaque() { return !!this.now?.view.opaque; }
  // Presses that begin in the next `ms`, and one that is already down, do nothing anywhere. Scrolling still works.
  hush(ms = HUSH) { this.quiet = performance.now() + ms; this.stale = this.pressed; }
  arm() { this.hush(500); } // before a question that ends or erases something: a double tap must not answer it
  guard() {
    const on = (names, fn) => { for (const n of names) window.addEventListener(n, fn, { capture: true, passive: false }); };
    on(['pointerdown'], (e) => {
      const early = Math.min(performance.now(), e.timeStamp || Infinity) < this.quiet; // when the finger came down, not when a busy page heard it
      this.pressed = true; this.stale = closeTip() || early; // a press on or beside an open tip closes it and does nothing else
      if (!this.stale) return;
      if (early && this.now?.view.hush) this.quiet = Math.max(this.quiet, performance.now() + HUSH); // still tapping away at the battle that just ended
      e.stopPropagation();
    });
    on(['pointerup', 'pointercancel'], () => { this.pressed = false; });
    on(['touchstart', 'mousedown'], (e) => { if (this.stale && (e.type === 'mousedown' || e.target.closest?.('input'))) e.preventDefault(); }); // sliders move and focus moves without a click
    // A click without a pointer comes from the keyboard.
    on(['click'], (e) => { if (e.detail ? this.stale : performance.now() < this.quiet || closeTip()) { e.stopPropagation(); e.preventDefault(); this.stale = false; } });
  }
  get calm() { return reduced.matches || !!this.app.profile.settings.calm; }

  // ---------- the address ----------
  // Every screen names itself after the #, so a reload or a shared link comes back to it. '#settings' belongs to our host.
  // While a match exists every menu over it keeps the match's own, so that a reload never loses the way back to it.
  // A page the player goes to is a step the browser's Back returns from; a choice made on a page only renames it.
  // `below` is the step under the current one: a match started from a page that stands there twice takes the upper one's place.
  address(name, step = false) {
    const to = this.app.match ? '#match' : name ? '#' + name : '';
    if (location.hash !== to) try { if (step && !(this.app.match && location.hash === this.below)) { this.below = location.hash; location.hash = to; } else location.replace(to || '#'); } catch { /* a page that may not */ } // without a # the browser would load the page again
    this.at = location.hash; // anything else in the address was put there by somebody else
  }
  // The screen an address stands for, as [name, data], or null.
  route(hash = location.hash) {
    const [, word = '', rest = ''] = hash.match(/^#([a-z]+)-?(.*)$/) || [];
    if (word === 'mission') { const op = opById('op' + rest); return op ? ['campaign', { op }] : null; }
    if (word === 'loadout') return ['loadout', UNITS[rest] && rest !== 'harvester' ? { pick: { unit: rest } } : COMMANDERS[rest] ? { pick: { commander: rest } } : {}];
    if (word === 'help') return ['howto', TOPICS.includes(rest) ? { tab: rest } : {}];
    if (word === 'options') return ['settings', { hub: true }];
    return word === 'campaign' || word === 'ladder' ? [word, {}] : null;
  }
  follow() { const to = this.route(); if (to) this.show(...to); else this.show('title'); }

  // From outside: a fresh start. Showing the same screen again without data refreshes it in place.
  show(screen, data) {
    if (!data && this.now?.name === screen) return this.open(screen, this.now.data, 'none');
    this.stack = [];
    this.open(screen, data || {}, 'in');
  }
  // From inside: remembers where to come back to.
  go(screen, data = {}) { if (this.now) this.stack.push({ name: this.now.name, data: this.now.data, at: this.at }); this.open(screen, data, 'fwd', true); }
  back(fallback = 'title') { const p = this.stack.pop() || { name: fallback, data: {} }; this.open(p.name, p.data, 'back', true); }
  // Sideways, between the hub screens.
  swap(screen, data = {}) { this.open(screen, data, 'in', true); }
  // Forward for good: nothing to go back to, and the page left behind drops out of the browser's history as well.
  jump(screen, data = {}) { this.stack = []; this.open(screen, data, 'fwd'); }
  // The screen a Back button would return to.
  get under() { return this.stack.at(-1)?.name ?? null; }
  forget() { this.last = {}; for (const s of this.stack) s.data = {}; }
  home() { this.stack = []; this.open('title', {}, 'back', true); }
  hide() { this.stack = []; this.asking = null; closeTip(); this.address('match', !!this.now); if (this.now) this.hush(); this.leave(this.now, 'out'); this.now = null; }

  // One plain question on top of the current screen, which rests until it is answered. Anything but yes leaves things as they are.
  ask({ title, text, yes, no = 'Cancel', danger = false }, fn) {
    if (this.asking) return;
    closeTip(); this.sound('open'); this.arm();
    const { el } = this.now.view, behind = [...el.children], from = document.activeElement;
    const shut = () => { box.remove(); for (const c of behind) c.inert = false; this.asking = null; this.hush(); }, keep = () => { this.sound('close'); shut(); from?.focus({ preventScroll: true }); };
    const calm = h('button.btn', { onclick: keep }, no);
    const box = h('div.ask', { role: 'alertdialog', 'aria-label': text ? `${title} ${text}` : title, onclick: (e) => { if (e.target === box) keep(); } },
      h('div.ask-box', h('h2', title), text ? h('p', text) : null, h('div.acts', calm, h('button.btn', { class: danger ? 'danger' : 'primary', onclick: () => { shut(); fn(); } }, yes))));
    this.asking = keep; el.append(box); calm.focus({ preventScroll: true }); for (const c of behind) c.inert = true;
  }

  open(name, data, how, step = false) {
    this.asking = null; closeTip();
    const old = this.now, view = SCREENS[name](this, data);
    this.now = { name, data, view }; if (!data.back) this.last[name] = data;
    view.el.dataset.screen = name;
    if (how === 'none') old?.view.el.remove(); else view.el.classList.add('enter-' + how);
    this.root.append(view.el);
    this.measure(); view.layout?.(this.size); view.shown?.(); this.hush(view.hush);
    this.address(view.address?.() ?? '', step);
    if (old) { if (how === 'none') old.view.destroy?.(); else this.leave(old, how); }
    view.el.tabIndex = -1; view.el.focus({ preventScroll: true });
  }
  leave(old, how) {
    if (!old) return;
    const { el } = old.view;
    old.view.destroy?.(); el.classList.add('leave-' + how); el.inert = true;
    setTimeout(() => el.remove(), this.calm ? 0 : 200);
  }

  measure() {
    const w = this.root.clientWidth, hgt = this.root.clientHeight;
    const mode = w > hgt && (w >= 620 || hgt < 460) ? 'wide' : w >= 560 ? 'tall' : 'compact'; // the same rule as in main.js
    this.size = { w, h: hgt, mode };
    this.root.dataset.mode = mode;
    this.root.classList.toggle('short', hgt < 600);
    this.root.classList.toggle('small', mode === 'wide' && (hgt < 500 || w < 800));
    // The fold runs down the middle of the screen, not of the space the safe areas leave.
    this.root.style.setProperty('--half', w / 2 + 'px');
  }
  relayout() {
    if (!this.root.clientWidth) return;
    const was = this.size; this.measure();
    if (was.w !== this.size.w || was.h !== this.size.h) closeTip(); // what it stands beside has moved
    this.now?.view.layout?.(this.size, was.mode !== this.size.mode);
  }
  portraitsReady() { for (const el of this.root.querySelectorAll('.m-face:not(.ready)')) fillPortrait(this.app, el); }

  sound(name) { this.app.audio?.ui?.(name); }
  haptic(name) { this.app.haptic?.(name); }
  saved() { const v = this.app.hasSavedMatch; if (!(typeof v === 'function' ? this.app.hasSavedMatch() : v)) return null; return this.app.savedInfo || {}; }
}
