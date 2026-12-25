// The map: the place of the chosen mission from high above, and on it the way that will be flown, a mark at each start, the mission's name, the menu button and Fly.
// The picture is the game's (ui.setMap); everything here is an element of the page over it. The four rows behind the menu button are a panel like the others.
import { h, s } from './dom.js';
import { button, icon, iconButton, panel, row, rows } from './kit.js';
import { fullMission, startsFor, startOf } from '../game/missions.js';

/** The plate of a start as drawn, in px: its width, on a large and on a small screen, with and without "No stars", and its height (ui.css). */
const PLATE = { w: 140, noStars: 164, h: 48, small: 126, smallNoStars: 148 };

/** A name on two lines that are as even as its words allow: [first, second], or one when it is a single word. Pure. */
export function twoLines(title) {
  const words = title.split(' '); let best = [title], most = title.length + 1;
  for (let i = 1; i < words.length; i++) { const l = [words.slice(0, i).join(' '), words.slice(i).join(' ')], longest = Math.max(l[0].length, l[1].length); if (longest < most) { most = longest; best = l; } }
  return best;
}
/** The same as elements, with something at the end of the last one. */
export const nameLines = (title, end) => { const l = twoLines(title); return l.map((t, i) => h('span', {}, t, i === l.length - 1 && end)); };
/** The size of the plates of this mission: the engineer of the camera keeps that much room at every mark. One size for all of them. */
export function plateSize(m, shape, scale = 1) {
  const small = shape === 'hand' || shape === 'low', plain = startsFor(m).every((x) => x.counts), w = small ? (plain ? PLATE.small : PLATE.smallNoStars) : plain ? PLATE.w : PLATE.noStars;
  return { w: w * scale, h: PLATE.h * scale };
}
/** "Opens with 6 more stars or 12 more flights." */
export function lockLine(lock) {
  const many = (n, one) => `${n} more ${one}${n === 1 ? '' : 's'}`;
  return `Opens with ${many(lock.stars, 'star')} or ${many(lock.flights, 'flight')}.`;
}

export function menuScreen(ctx) {
  const lines = h('span', { class: 'lines' }), name = h('h1', { class: 'name' }, h('button', { type: 'button', on: { click: () => ctx.open('missions') } }, lines));
  const menu = iconButton('menu', 'Menu', () => ctx.open('more'), 'menu-button');
  const fly = button('Fly', () => ctx.fly(), { kind: 'primary', class: 'fly' }), locked = h('p', { class: 'fly locked', role: 'status' });
  const before = s('path', { class: 'before' }), way = s('path', { class: 'way' }), runway = s('line', { class: 'runway' });
  const paper = s('svg', { class: 'route', 'aria-hidden': 'true' }, before, way, runway), marks = h('div', { class: 'marks' }), plates = new Map();
  const el = h('div', { class: 'screen menu' }, h('div', { class: 'cover' }), paper, marks, name, menu, fly, locked);

  function rename() {
    const m = fullMission(ctx.mission), lock = ctx.lockOf(m);
    lines.replaceChildren(...nameLines(m.title, icon('chevron')));
    name.firstChild.title = m.note || ''; name.firstChild.setAttribute('aria-label', `${m.title}, change mission`);
    fly.hidden = !!lock; locked.hidden = !lock; locked.textContent = lock ? lockLine(lock) : '';
  }
  /** One button for the mark and its plate. dy < 0: the plate stands on the mark; otherwise beside it, their upper edges in one line. dx: to which side it reaches. */
  function plate(id) {
    const x = startsFor(ctx.mission).find((o) => o.id === id), mark = h('i', { class: 'mark' }); if (!x) return h('span', { class: 'start bare', 'aria-hidden': 'true' }, mark);      // nothing to choose
    return h('button', { type: 'button', class: 'start', title: x.note, on: { click: () => ctx.begin(id) } }, mark, h('span', { class: 'plate' }, h('b', {}, x.label), h('span', { class: 'what' }, h('span', {}, `${x.minutes} min`), !x.counts && h('span', {}, 'No stars'))));
  }
  function draw() {
    const { view, tone, ready } = ctx.map, m = ctx.mission, free = !!m.freeFlight, shut = !!ctx.lockOf(m);
    el.classList.toggle('dark', !ready); el.classList.toggle('shut', shut); el.dataset.tone = (ready && tone) || 'dark'; paper.toggleAttribute('hidden', !view);
    // Free flight begins where its panel says: one mark, and nothing to choose. A locked mission shows its whole way and begins nowhere.
    const here = view && !shut && (view.marks.find((k) => k.id === startOf(m)) || view.marks.find((k) => k.id === 'only')), list = !view || shut ? [] : !free ? view.marks : here ? [here] : [], now = here || list[0];
    if (view) {
      const at = now?.at || 0, line = (l) => `M${l.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}`, [a, b] = view.runway;
      before.setAttribute('d', free || !at ? '' : line(view.line.slice(0, at + 1))); way.setAttribute('d', line(view.line.slice(at)));
      for (const [k, v] of [['x1', a[0]], ['y1', a[1]], ['x2', b[0]], ['y2', b[1]]]) runway.setAttribute(k, v);
    }
    marks.style.setProperty('--plate', `${plateSize(m, ctx.shape).w / 100}rem`);
    const keyOf = (k) => `${fullMission(m).id} ${k.id}`;
    for (const [key, b] of plates) if (!list.some((k) => keyOf(k) === key)) { b.remove(); plates.delete(key); }
    for (const k of list) {
      const key = keyOf(k); let b = plates.get(key); if (!b) { plates.set(key, b = plate(k.id)); marks.append(b); }      // kept as long as it is the same start: the focus may be on it
      b.style.left = `${k.x}px`; b.style.top = `${k.y}px`; b.dataset.side = `${k.dy < 0 ? 'above' : 'beside'}-${k.dx < 0 ? 'left' : 'right'}`; b.setAttribute('aria-pressed', k === now);
    }
  }
  rename(); draw();
  return {
    el, get focus() { return fly.hidden ? name.firstChild : fly; },
    /** Another mission, another start, or something in the records has changed. */
    update() { rename(); draw(); },
    draw,
    /** What the way has to keep clear of, and that belongs to the map itself: the panels are the shell's affair. */
    keep: (over) => (over === 'missions' || over === 'free' ? [fly.hidden ? locked : fly] : [name.firstChild, menu, fly.hidden ? locked : fly]),
  };
}

/** Behind the menu button. */
export function morePanel(ctx) {
  const go = (name, label) => row(label, () => ctx.open(name));
  const p = panel({ name: 'Menu', class: 'more', onClose: ctx.close, body: () => rows('', go('free', 'Free flight'), go('records', 'Records'), go('help', 'How to land'), go('settings', 'Settings')) });
  return { el: p.el, focus: p.page.querySelector('button') };
}
