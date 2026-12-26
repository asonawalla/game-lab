// Pieces shared by several screens. docs/UI.md says when to use which.
import { h, ico, portrait, foePortrait, shortName, count } from './dom.js';
import { UNITS, COMMANDERS } from '../../sim/data.js';
import { DIFFICULTY, RIVALS, anyFresh } from '../../meta/campaign.js';

// ---------- finding your way ----------
const TABS = [['campaign', 'Campaign'], ['ladder', 'Ladder'], ['loadout', 'Loadout'], ['settings', 'Settings']];
export const topbar = (ui, heading, ...right) => h('header.bar', h('button.btn.icon', { 'aria-label': 'Back', onclick: () => { ui.sound('close'); ui.back(); } }, ico('left')), h('h1', heading), right);
// The four places a player moves between: a row on top unfolded, at the bottom folded. Put `top` first and `foot` last.
export function hub(ui, name) {
  const go = (to) => () => { if (to !== name) { ui.sound('select'); ui.swap(to, to === 'settings' ? { hub: true } : ui.last[to] || {}); } };
  const tabs = (cls) => h('nav.tabs', { class: cls, 'aria-label': 'Main' }, TABS.map(([to, label]) => h('button.tab', { 'aria-current': to === name ? 'page' : null, onclick: go(to) }, h('span', label, to === 'loadout' && to !== name && anyFresh(ui.app.profile) ? newTag() : null))));
  return { top: tabs('tabs-top'), foot: tabs('tabs-foot') };
}
export const newTag = () => h('i.fresh', 'New');
export const button = (ui, label, fn, cls = '', sound = 'confirm') => h('button.btn', { class: cls, onclick: () => { ui.sound(sound); fn(); } }, label);

// ---------- the tip ----------
// Shows secondary facts beside what they are about, until the next press anywhere: see guard() in menus.js. `build` returns what goes in it.
export function openTip(ui, anchor, build) {
  const scr = ui.now.view.el, css = getComputedStyle(scr), pad = (side) => parseFloat(css['padding' + side]);
  closeTip();
  const box = h('div.tip', { role: 'status' }, build()); scr.append(box); anchor.setAttribute('aria-expanded', 'true');
  const s = scr.getBoundingClientRect(), w = box.offsetWidth, hgt = box.offsetHeight, top = pad('Top'), end = s.height - pad('Bottom') - hgt;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), edges = (el) => { const r = el.getBoundingClientRect(); return { left: r.left - s.left, right: r.right - s.left, top: r.top - s.top, bottom: r.bottom - s.top }; };
  // Below it, else above it. With no room for either, to its left; and else below or above its "i" alone.
  const stack = (r) => (r.bottom + 8 <= end ? r.bottom + 8 : r.top - 8 - hgt >= top ? r.top - 8 - hgt : null), a = edges(anchor), beside = a.left - w - 8;
  let x = clamp(a.right - w, pad('Left'), s.width - pad('Right') - w), y = stack(a);
  if (y == null && beside >= pad('Left')) { x = beside; y = clamp(a.top, top, end); }
  y ??= stack(edges(anchor.querySelector('.more') || anchor)) ?? clamp(a.bottom + 8, top, end);
  box.style.left = Math.round(x) + 'px'; box.style.top = Math.round(y) + 'px';
  const shut = (e) => { if (e.type === 'keydown') { if (e.key !== 'Escape') return; e.stopPropagation(); } closeTip(); }, on = ['keydown', 'focusin', 'scroll', 'wheel'];
  open = { box, off() { for (const n of on) removeEventListener(n, shut, true); anchor.removeAttribute('aria-expanded'); } };
  for (const n of on) addEventListener(n, shut, true);
}
let open = null;
// True when there was one to close.
export function closeTip() { const was = open; open = null; was?.off(); was?.box.remove(); return !!was; }
export const tipOn = (ui, build) => (e) => { ui.sound('tap'); openTip(ui, e.currentTarget, build); };
export const info = (ui, label, build) => h('button.more', { 'aria-label': label, onclick: tipOn(ui, build) }, ico('info'));

// ---------- starting a match ----------
// There is room for one saved match, so starting another ends it. Ask once.
const begin = (ui, fn) => { ui.sound('confirm'); ui.haptic('confirm'); fn(); };
function launch(ui, yes, fn) {
  const m = ui.saved(); if (!m) return begin(ui, fn);
  ui.ask({ title: 'Start a new match?', text: m.mode === 'ladder' ? 'Your saved ladder match counts as a loss.' : `Your saved match in ${m.title} is deleted.`, yes, danger: true }, () => begin(ui, fn));
}
export const resume = (ui) => begin(ui, () => ui.app.resumeMatch());
// The buttons under a mission or a ladder match.
export function playRow(ui, { op = null, start }) {
  const m = ui.saved(), here = m && (op ? m.opId === op.id : m.mode === 'ladder'), label = op ? 'Start mission' : 'Start match';
  if (!here) return h('div.acts', h('button.btn.primary', { onclick: () => launch(ui, label, start) }, label));
  const [title, text, yes, fn] = op ? ['Restart this mission?', null, 'Restart mission', () => ui.app.startOp(op, m.diff)] : ['Concede this match?', 'It counts as a loss.', 'Concede match', () => ui.app.concede()];
  return h('div.acts', h('button.btn', { onclick: () => ui.ask({ title, text, yes, danger: true }, () => begin(ui, fn)) }, yes), h('button.btn.primary', { onclick: () => resume(ui) }, 'Resume match'));
}
export function difficulty(app) {
  const p = app.profile, set = (id) => { p.difficulty = id; for (const b of seg.children) b.setAttribute('aria-checked', b.dataset.id === id); };
  const seg = h('div.seg', { role: 'radiogroup', 'aria-label': 'Difficulty' }, Object.entries(DIFFICULTY).map(([id, d]) => h('button', { role: 'radio', 'data-id': id, onclick: () => { set(id); app.audio?.ui?.('tap'); app.save(); } }, d.name)));
  set(p.difficulty);
  return seg;
}

// ---------- medals ----------
const GLYPH = [
  'M32 15.500a8.200 8.200 0 0 0-3.300 15.700V47.500l3.300 3 4.800-4.300-2.600-2.400 2.600-2.500-2.600-2.400v-7.700A8.200 8.200 0 0 0 32 15.500Zm0 4.600a2.700 2.700 0 1 1 0 5.400 2.700 2.700 0 0 1 0-5.400Z',
  'M32 16.500l4.700 9.900 10.800 1.400-7.900 7.500 2 10.700L32 40.800 22.400 46l2-10.700-7.900-7.500 10.800-1.400Z',
  'M32 17 46 27.500v7L32 24 18 34.500v-7ZM32 30.500 46 41v7L32 37.500 18 48v-7Z',
];
export const medal = (i, got, cls = '') => h('span.medal', { class: (got ? 'got ' : '') + cls, role: 'img', 'aria-label': got ? 'Earned:' : 'Not earned:',
  html: `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="31" fill="${got ? 'var(--gold)' : 'var(--raised)'}"/><path d="${GLYPH[i]}" fill="${got ? 'var(--ink)' : 'var(--dim)'}"/></svg>` });
const both = (a) => a.join(' and ');
// What a mission's three medals are for. The first also says what winning unlocks, until it is yours.
function goalTexts(app, op) {
  const { unit, commander } = op.reward, p = app.profile, prize = [unit && !p.units.includes(unit) && `the ${UNITS[unit].name}`, commander && !p.commanders.includes(commander) && COMMANDERS[commander].name].filter(Boolean);
  return [prize.length ? `Win to unlock ${both(prize)}` : 'Win', op.goal.text, 'Win on Hard'];
}
export const goals = (app, op) => { const got = app.profile.ops[op.id]?.medals; return h('ul.goals', goalTexts(app, op).map((t, i) => h('li', medal(i, got?.[i]), t))); };

// ---------- rivals ----------
export const rivalFace = (id, cls = '') => ico('rival-' + id, 'rival ' + cls);
export const surname = (r) => (r.id === 'twins' ? 'The twins' : r.name.split(' ').at(-1));
export const units = (app, list, { names = false, ours = false } = {}) => h('ul.units', list.map((t) => h('li', (ours ? portrait : foePortrait)(app, t), h('span', { class: names ? '' : 'sr' }, shortName(t)))));
// Face, name and units. Pressing it tells what to expect, except the habits in `told`, which the page itself tells.
export const rivalRow = (ui, r, told) => h('button.rival-row', { 'aria-label': `${r.name}. What to expect`, onclick: tipOn(ui, () => rivalTip(ui.app, r, told)) }, rivalFace(r.id), h('span', h('h2', r.name), units(ui.app, r.deck)), h('span.more', ico('info')));
export function rivalTip(app, r, told) {
  const c = COMMANDERS[r.commander], list = habits(r, told);
  return [units(app, r.deck, { names: true }), h('p', h('b', c.abilityName), h('br'), POWER[c.ability](c)), list.length ? h('ul', list.map((t) => h('li', t))) : null];
}
// The same powers the player can have, told from the receiving end.
const area = (c) => count(1 + 3 * c.radius * (c.radius + 1)) + ' hexes';
const POWER = {
  lance: (c) => `A beam hits ${area(c)} after a short warning. Move out of the ring.`,
  repair: (c) => `Repairs half the health of enemy units in a wide area over ${count(c.time)} seconds.`,
  pod: () => 'A promoted Rifle Squad lands on any open hex.',
  emp: (c) => `Stops your units in ${area(c)}: vehicles and aircraft for ${c.stun} seconds, infantry for ${c.stunInf}.`,
  overdrive: (c) => `All enemy units move and fire faster for ${count(c.time)} seconds.`,
  lockout: (c) => `Frees one key. Nobody can take it for ${count(c.time)} seconds.`,
};
// What to expect from a rival, read off their habits and units, as [id, sentence]. A mission leaves out those its own text tells.
export function habits(r, told = []) {
  const p = r.persona, air = r.deck.filter((t) => UNITS[t].layer === 'air').length;
  return [
    p.drill && ['drill', 'Attacks a key before every launch.'],
    p.fronts && ['fronts', 'Attacks two places at once.'],
    p.bomb && ['bomb', 'Sends Anvils at your base.'],
    p.fort && ['fort', 'Keeps shielded Bastions on the keys.'],
    p.study && ['study', 'Picks units that beat yours.'],
    p.harass >= 0.5 && ['harass', 'Hunts your harvesters.'],
    p.patience >= 0.6 && p.aggression < 0.7 && ['patience', 'Attacks in the last few seconds.'],
    p.air >= 0.9 ? ['air', 'Uses mostly aircraft.'] : air > 1 && ['air', 'Uses aircraft.'],
    p.aggression >= 0.7 ? ['aggression', 'Attacks early and often.'] : p.aggression <= 0.35 && ['aggression', 'Defends and waits for you.'],
    r.deck.includes('longbow') && ['longbow', 'Fires from five hexes away.'],
    r.deck.includes('colossus') && ['colossus', 'Saves up for a Colossus.'],
    p.greed >= 0.6 && ['greed', 'Buys harvesters first.'],
  ].filter((v) => v && ![told].flat().includes(v[0])).slice(0, 3).map(([, text]) => text);
}
export { RIVALS };
