import test from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for navigation, tips and the guard that keeps the second half of a double tap off the next screen.
const on = {}; let now = 1000;
class El {
  constructor(tag) { this.tag = tag; this.kids = []; this.attrs = {}; this.className = ''; this.style = { setProperty() {} }; this.offsetWidth = 100; this.offsetHeight = 60; }
  append(...k) { this.kids.push(...k); for (const x of k) if (x instanceof El) x.parent = this; } remove() { this.parent.kids = this.parent.kids.filter((k) => k !== this); }
  setAttribute(k, v) { this.attrs[k] = v; } removeAttribute(k) { delete this.attrs[k]; } addEventListener(n, fn) { this['on' + n] = fn; }
  querySelector() { return null; } getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 40, width: 400, height: 400 }; }
}
globalThis.Node = El; globalThis.document = { createElement: (t) => new El(t) }; globalThis.getComputedStyle = () => ({ paddingTop: '12px', paddingRight: '16px', paddingBottom: '16px', paddingLeft: '16px' });
globalThis.matchMedia = () => ({ matches: false }); globalThis.ResizeObserver = class { observe() {} };
globalThis.addEventListener = (n, fn) => (on[n] ||= []).push(fn); globalThis.removeEventListener = (n, fn) => { on[n] = on[n].filter((f) => f !== fn); }; globalThis.window = { addEventListener };
globalThis.location = { hash: '', replace(to) { this.hash = to === '#' ? '' : to; } };
performance.now = () => now;
const { Menus } = await import('../game/src/ui/menus.js');
const { tipOn, habits } = await import('../game/src/ui/menus/parts.js');
const { OPS, RIVALS } = await import('../game/src/meta/campaign.js');
const app = {}, menus = new Menus({ addEventListener() {} }, app);
const send = (type, o = {}) => { let through = true; const e = { type, detail: 1, target: {}, stopPropagation() { through = false; }, stopImmediatePropagation() { through = false; }, preventDefault() {}, ...o }; for (const fn of [...(on[type] || [])]) fn(e); return through; };
const tap = () => [send('pointerdown'), (now += 60, send('pointerup')), send('click')];

test('a press right after a screen change does nothing, and one half a second later works', () => {
  assert.deepEqual(tap(), [true, true, true]);
  menus.hush(); now += 150; assert.deepEqual(tap(), [false, true, false], 'second half of a double tap');
  now += 300; assert.deepEqual(tap(), [true, true, true], 'a tap that was meant');
});
test('a press counts from when the finger went down', () => {
  menus.hush(); now += 340; assert.equal(send('pointerdown'), false); now += 400; send('pointerup'); assert.equal(send('click'), false, 'began too early, lifted late');
  assert.equal(send('pointerdown'), true); menus.hush(); now += 600; send('pointerup'); assert.equal(send('click'), false, 'the screen changed under the finger');
  assert.deepEqual(tap(), [true, true, true]);
});
test('questions wait longer, and the keyboard is held back as well', () => {
  menus.arm(); now += 420; assert.equal(send('click', { detail: 0 }), false); assert.deepEqual(tap(), [false, true, false]); now += 100; assert.equal(send('click', { detail: 0 }), true); assert.deepEqual(tap(), [true, true, true]);
});
test('while a tip is open, any press closes it and does nothing else', () => {
  now += 1000; const el = new El('section'), button = new El('button'); menus.now = { view: { el } };
  const show = () => { tipOn(menus, () => ['text'])({ currentTarget: button }); assert.equal(el.kids.length, 1); assert.equal(button.attrs['aria-expanded'], 'true'); };
  const shut = () => { assert.equal(el.kids.length, 0); assert.equal(button.attrs['aria-expanded'], undefined); };
  show(); assert.deepEqual(tap(), [false, true, false], 'a finger or a mouse'); shut(); assert.deepEqual(tap(), [true, true, true], 'the next press counts again');
  show(); send('pointerdown'); now += 900; send('pointerup'); assert.equal(send('click'), false, 'a long press'); shut();
  show(); assert.equal(send('click', { detail: 0 }), false, 'Enter'); shut(); assert.equal(send('click', { detail: 0 }), true);
  show(); assert.equal(send('keydown', { key: 'a' }), true); assert.equal(el.kids.length, 1); assert.equal(send('keydown', { key: 'Escape' }), false); shut();
  menus.now = null;
});
test('an address leads to its screen, and while a match exists every menu keeps the address of the match', () => {
  const to = (hash) => menus.route(hash);
  assert.equal(to('#mission-6')[1].op.id, 'op6'); assert.deepEqual(to('#loadout-bastion'), ['loadout', { pick: { unit: 'bastion' } }]); assert.deepEqual(to('#options'), ['settings', { hub: true }]); assert.deepEqual(to('#ladder'), ['ladder', {}]);
  for (const no of ['', '#', '#mission-13', '#nowhere', '#settings']) assert.equal(to(no), null, no);
  menus.address('mission-3'); assert.equal(location.hash, '#mission-3'); app.match = {}; menus.address('options'); assert.equal(location.hash, '#match'); app.match = null; menus.address(''); assert.equal(location.hash, ''); assert.equal(menus.at, '');
  // Going to a page adds a step to the history, choosing something on it does not.
  const steps = [], was = globalThis.location; let hash = ''; globalThis.location = { get hash() { return hash; }, set hash(v) { hash = v; steps.push(v); }, replace(v) { hash = v === '#' ? '' : v; } };
  menus.address('campaign', true); menus.address('mission-3'); menus.address('ladder', true); menus.address('ladder', true); assert.deepEqual(steps, ['#campaign', '#ladder']); globalThis.location = was;
});
test('a mission leaves out of its rival\'s tip what its own text tells', () => {
  const ids = ['drill', 'fronts', 'bomb', 'fort', 'study', 'harass', 'patience', 'air', 'aggression', 'longbow', 'colossus', 'greed'];
  for (const r of Object.values(RIVALS)) { const all = habits(r); assert.ok(all.length && all.length <= 3, r.id); assert.equal(new Set(all).size, all.length); assert.ok(!(all.includes('Attacks early and often.') && all.includes('Attacks in the last few seconds.')), r.id); }
  for (const op of OPS) for (const id of [op.told ?? []].flat()) { assert.ok(ids.includes(id), op.id); assert.notDeepEqual(habits(RIVALS[op.rival], id), habits(RIVALS[op.rival]), `${op.id} leaves out ${id}`); }
});
