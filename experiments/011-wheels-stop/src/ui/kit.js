// The parts every screen is made of, each built once: buttons, rows, switches, segmented choices, sliders, stars, "Show more", and the panel. Their looks are in ui.css.
// Longer explanations go into title, which is a tooltip. A control reports every change at once: onChange(value).
import { h, s } from './dom.js';

// ------------------------------------------------------------------------------------------------ icons
/** In a box of 24. Drawn as lines, except for the star, which is filled. */
const ICONS = {
  star: 'M12 2.6l2.9 6.2 6.8.8-5 4.6 1.3 6.7L12 17.6l-6 3.3 1.3-6.7-5-4.6 6.8-.8z',
  lock: 'M6 11h12v9H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  chevron: 'M6 9.5l6 6 6-6',
  arrow: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6L6 18',
  menu: 'M4 7h16M4 12h16M4 17h16',
  play: 'M7 5l12 7-12 7z',
  pause: 'M8 6v12M16 6v12',
};
export const icon = (name) => s('svg', { viewBox: '0 0 24 24', class: name === 'star' ? 'icon star' : 'icon', 'aria-hidden': 'true' }, s('path', { d: ICONS[name] }));

// ------------------------------------------------------------------------------------------------ buttons
/** kind: 'primary' (orange, one per view), 'ink' (a dark plate), 'plain' (words alone). */
export function button(label, onClick, { kind = 'ink', class: cls = '', title } = {}) {
  return h('button', { type: 'button', class: `btn ${kind} ${cls}`.trim(), title, on: { click: onClick } }, h('span', { class: 'word' }, label));
}
export function iconButton(name, label, onClick, cls = '') {
  return h('button', { type: 'button', class: `btn icon-only ${cls}`.trim(), 'aria-label': label, on: { click: onClick } }, icon(name));
}
/** The words on a button. */
export const relabel = (b, label) => { b.querySelector('.word').textContent = label; };

const ASKING_MS = 5000;   // a question on a button has to be read, and must not lie in wait for somebody who has thought better of it
const UNREAD_MS = 400;    // before that nobody has read it: the second half of a double tap is no answer
/**
 * Buttons that throw something away ask once, on themselves: the words change, a second press does it. One question at a time: another button takes it back, and so do a few seconds.
 * wire(b, question, go, due) makes b such a button; due() = is there anything to lose? It may answer with the question itself.
 */
export function createAsker() {
  let on = null, was = '', timer = 0, since = 0;
  const drop = () => { if (!on) return; clearTimeout(timer); relabel(on, was); on = null; };
  const ask = (b, question) => { drop(); on = b; was = b.querySelector('.word').textContent; relabel(b, question); since = performance.now(); timer = setTimeout(drop, ASKING_MS); };
  function press(b, question, go, due) {
    if (on === b && performance.now() - since < UNREAD_MS) return;
    const lose = on !== b && due(); if (lose) ask(b, typeof lose === 'string' ? lose : question); else { drop(); go(); }
  }
  return { drop, wire(b, question, go, due = () => true) { b.addEventListener('click', () => press(b, question, go, due)); return b; } };
}

// ------------------------------------------------------------------------------------------------ rows
/** Lines that belong together. */
export const rows = (cls, ...list) => h('div', { class: `rows ${cls}`.trim() }, ...list);
/** One line of a list, all of it a button. end: what stands at its right end. chosen: true or false in a list to choose from, undefined in any other. */
export function row(label, onClick, { end = null, chosen, quiet = false, title } = {}) {
  return h('button', { type: 'button', class: `row${quiet ? ' quiet' : ''}`, title, 'aria-current': chosen, on: onClick && { click: onClick } }, h('span', { class: 'word' }, label), end && h('span', { class: 'end' }, end));
}
/** The earned ones only: a gap is no news. */
export const stars = (n) => (n > 0 ? h('span', { class: 'stars', role: 'img', 'aria-label': n === 1 ? '1 star' : `${n} stars` }, Array.from({ length: n }, () => icon('star'))) : null);

export const SHOW_MORE = 'Show more';
/** The first few of a long list, and a button that brings the others and hands the focus on to the first of them, or to the tab when there is nothing to press. make(item, index) -> element */
export function showMore(list, first, make) {
  const el = rows('', list.slice(0, first).map(make));
  if (list.length > first) {
    const more = row(SHOW_MORE, () => { const rest = list.slice(first).map((x, i) => make(x, first + i)); more.remove(); el.append(...rest); ((rest[0].matches('button') ? rest[0] : rest[0].querySelector('[tabindex="0"], input')) || el.closest('.panel').querySelector('[aria-selected="true"]'))?.focus({ preventScroll: true }); });
    el.append(more);
  }
  return el;
}

// ------------------------------------------------------------------------------------------------ controls
const set = (label, title, control, cls = '') => h('div', { class: `set ${cls}`, title }, h('span', { class: 'word' }, label), control);

/** The whole line is the switch. */
export function switchRow(label, value, onChange, title) {
  const b = h('button', { type: 'button', role: 'switch', class: 'set', 'aria-checked': value, title, on: { click: () => { value = !value; b.setAttribute('aria-checked', value); onChange(value); } } }, h('span', { class: 'word' }, label), h('i', { class: 'switch' }));
  return b;
}

/** Answers stand beside their label; where that is too narrow, below it on the full width. Looked at again whenever the page gets another width. */
const BETWEEN = 16, ANSWER = { least: 48, side: 12, tight: 6.5 };        // px between a label and its answers. An answer is at least so wide, with so much on either side of its words, and with no less than that; the first three as in ui.css
/**
 * How answers with words of these widths share a line of room px: all of them in one row, each as wide as the others or, where that is too much, as its own words ask for; else in columns of one width,
 * and never with a gap in the last line. The number of columns, 0 = one row of unequal ones. Pure.
 */
export function columnsFor(words, room) {
  const n = words.length, widest = Math.max(...words), { least, side, tight } = ANSWER, need = (w) => Math.max(least, w + 2 * tight);
  if (n * need(widest) <= room) return n; if (words.reduce((sum, w) => sum + need(w), 0) <= room) return 0;
  for (let c = Math.floor(room / (widest + 2 * side)); c > 1; c--) if (n % c === 0) return c; return 1;
}
const lines = typeof ResizeObserver === 'function' ? new ResizeObserver((all) => { for (const e of all) arrange(e.target); }) : null;
export function arrange(el) {
  const home = el.parentElement, all = home?.clientWidth || 0; if (!all || el.fitted === all) return; el.fitted = all; const { paddingLeft, paddingRight } = getComputedStyle(home), room = all - (parseFloat(paddingLeft) || 0) - (parseFloat(paddingRight) || 0);
  el.classList.add('loose'); const words = [...el.children].map((b) => b.getBoundingClientRect().width - 2 * ANSWER.side); el.classList.remove('loose');
  const label = el.previousElementSibling, beside = label && label.offsetWidth + BETWEEN + words.reduce((sum, w) => sum + Math.max(ANSWER.least, w + 2 * ANSWER.side), 0) <= room, columns = beside ? 0 : columnsFor(words, room);
  el.classList.toggle('grid', columns > 0); el.classList.toggle('filled', !beside && !columns); el.style.setProperty('--columns', columns || 1);
}
const choices = (attrs, all) => { const el = h('div', { class: 'choice', ...attrs }, all); lines?.observe(el); return el; };

/** A few answers beside each other, exactly one of them chosen. The arrow keys go from one to the next. */
export function choice(options, value, onChange, label) {
  const all = options.map(([v, t]) => h('button', { type: 'button', role: 'radio', data: { v }, on: { click: () => pick(v) } }, t)), el = choices({ role: 'radiogroup', 'aria-label': label }, all);
  const paint = () => all.forEach((b, i) => { const on = options[i][0] === value; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
  const pick = (v) => { const b = all[options.findIndex((o) => o[0] === v)]; b.focus({ preventScroll: true }); if (v === value) return; value = v; paint(); onChange(v); };
  el.step = (d) => { const next = options[options.findIndex((o) => o[0] === value) + d]; if (next) pick(next[0]); return true; };
  paint(); return el;
}
export const choiceRow = (label, options, value, onChange, title) => set(label, title, choice(options, value, onChange, label));

/** The same look, and any number of them. */
export function manyRow(label, options, value, onChange, title) {
  const on = new Set(value);
  return set(label, title, choices({ role: 'group', 'aria-label': label }, options.map(([v, t]) => {
    const b = h('button', { type: 'button', role: 'switch', 'aria-checked': on.has(v), on: { click: () => { if (!on.delete(v)) on.add(v); b.setAttribute('aria-checked', on.has(v)); onChange([...on]); } } }, t); return b;
  })));
}

/** Width of the knob in px, as in ui.css; and how far sideways a finger goes before it means the slider and not the page. */
const KNOB = 20, SURE = 6;
/**
 * A slider in a page that scrolls: a finger that goes up or down over it moves the page, one that goes sideways moves the knob, a tap sends it there. The browser's own takes
 * whatever touches it. The style sheet switches that one off in the hand (pointer-events), and only then does anything here happen. to(0..1).
 */
function fingers(el, input, to) {
  let id = -1, x0 = 0, on = false;
  const mine = (e) => e.target !== input && getComputedStyle(input).pointerEvents === 'none', at = (e) => { const r = input.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left - KNOB / 2) / Math.max(1, r.width - KNOB))); };
  el.addEventListener('pointerdown', (e) => { if (e.button || !mine(e)) return; id = e.pointerId; x0 = e.clientX; on = false; });
  el.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; if (!on) { if (Math.abs(e.clientX - x0) < SURE) return; on = true; try { el.setPointerCapture(id); } catch { /* a synthetic event has no pointer */ } } to(at(e)); });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, () => { id = -1; });      // not lostpointercapture: the part of the slider that the finger came down on loses it to the slider, and says so up here
  el.addEventListener('click', (e) => { if (!on && mine(e)) to(at(e)); on = false; });
}
/** spec = {min, max, step}, show(value) -> the words at the right end. */
export function sliderRow(label, spec, value, onChange, show, title) {
  const { min, max, step } = spec, out = h('output', {}), input = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': label }), bar = h('span', { class: 'range' }, input);
  const paint = () => { bar.style.setProperty('--at', (value - min) / (max - min)); out.textContent = show(value); input.setAttribute('aria-valuetext', out.textContent); };
  const apply = (v) => { if (!Number.isFinite(v) || v === value) return; value = v; paint(); onChange(v); };
  const put = (v) => { input.value = String(v); apply(Number(input.value)); };      // the browser keeps it to the steps and between the ends
  input.addEventListener('input', () => apply(Number(input.value))); input.step1 = (d) => { put(value + d * step * ((max - min) / step > 40 ? 2 : 1)); return true; };
  const el = h('div', { class: 'slider' }, bar, out); fingers(el, input, (f) => put(min + f * (max - min)));
  paint(); return set(label, title, el);
}

/** Left and right on a control change it instead of moving on. Returns true when they did. */
export function adjust(el, dir) {
  const d = dir === 'left' ? -1 : dir === 'right' ? 1 : 0; if (!d || !el) return false;
  if (el.step1) return el.step1(d);
  const group = el.closest?.('.choice, .tabs'); return group?.step ? group.step(d) : false;
}

// ------------------------------------------------------------------------------------------------ the panel
/**
 * A page of its own beside the picture, or over all of it. o = {
 *   name,                      what it is; stands at the top when there are no tabs
 *   tabs: [[id, label]], tab, onTab(id),
 *   onClose,                   the button at the right end of the top
 *   body(tab), foot(tab),      element, list of elements or null. The body scrolls inside the panel, the foot does not
 *   class,
 * }
 * Returns {el, page, tab, show(tab), refresh()}. refresh() makes body and foot anew and stays where it is; it is on el as well, for the shell.
 */
export function panel(o) {
  const page = h('div', { class: 'panel-body', role: o.tabs && 'tabpanel' }), foot = h('div', { class: 'panel-foot' }), tabs = new Map();
  const fill = () => { page.replaceChildren(...[o.body(me.tab)].flat().filter(Boolean)); const f = [o.foot?.(me.tab)].flat().filter(Boolean); foot.replaceChildren(...f); foot.hidden = !f.length; };
  const mark = () => { for (const [id, b] of tabs) { b.setAttribute('aria-selected', id === me.tab); b.tabIndex = id === me.tab ? 0 : -1; } if (o.tabs) page.setAttribute('aria-label', o.tabs.find((t) => t[0] === me.tab)[1]); };
  const turn = (id) => { if (id === me.tab) return; me.show(id); o.onTab?.(id); };
  const bar = o.tabs && h('div', { class: 'tabs', role: 'tablist', 'aria-label': o.name }, o.tabs.map(([id, label]) => { const b = h('button', { type: 'button', role: 'tab', on: { click: () => turn(id) } }, label); tabs.set(id, b); return b; }));
  if (bar) bar.step = (d) => { const next = o.tabs[o.tabs.findIndex((t) => t[0] === me.tab) + d]; if (next) { turn(next[0]); tabs.get(next[0]).focus({ preventScroll: true }); } return !!next; };       // beyond the last one is the button to close
  const me = {
    el: h('section', { class: `panel ${o.class || ''}`.trim(), 'aria-label': o.name }, h('header', { class: 'panel-head' }, bar || h('h2', {}, o.name), o.onClose && iconButton('close', 'Close', o.onClose)), page, foot),
    page, tab: o.tabs && (o.tabs.some((t) => t[0] === o.tab) ? o.tab : o.tabs[0][0]),
    get tabButton() { return tabs.get(me.tab) || null; },
    show(id) { me.tab = id; mark(); fill(); page.scrollTop = 0; },
    refresh() { const y = page.scrollTop; fill(); page.scrollTop = y; },
  };
  me.el.refresh = me.refresh; mark(); fill(); return me;
}
