// How to play: four topics, each a picture and what a new player cannot see for themselves.
import { h, ico, portrait } from './dom.js';
import { topbar } from './parts.js';
import { RULES } from '../../sim/data.js';

// Pictures are drawn on a stage 400 by 262. Units and icons are set on top of it in per cent, so that everything scales together.
const pic = (label, ground, ...units) => h('div.how-pic', { role: 'img', 'aria-label': label, html: `<svg viewBox="0 0 400 262">${ground}</svg>` }, units);
const at = (el, x, y, w, turn = 0) => { el.classList.add('how-at'); for (const [k, v] of [['left', x / 4 + '%'], ['top', y / 2.62 + '%'], ['width', w / 4 + '%'], ['rotate', turn + 'deg']]) el.style.setProperty(k, v); return el; };
const unit = (app, t, [x, y], foe) => at(portrait(app, t, foe ? 'foe' : ''), x, y - 12, 84);
// Hexes stand corner up and are seen a little from the front, as on the board. A cell is [x, y] of its middle.
const R = 45, WIDE = R * Math.sqrt(3), DEEP = R * 1.26, cell = (col, line) => [200 + (col - (line & 1 ? 1.5 : 2)) * WIDE, 45 + line * DEEP];
const hex = ([x, y], look = 'fill="#1f2f28"') => `<path d="M${[0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 3 - 0.5) * Math.PI; return `${(x + Math.cos(a) * (R - 2)).toFixed(1)} ${(y + Math.sin(a) * (R - 2) * 0.84).toFixed(1)}`; }).join('L')}Z" ${look}/>`;
const line = (i) => Array.from({ length: i & 1 ? 4 : 5 }, (_, c) => hex(cell(c, i))).join(''), BOARD = [0, 1, 2, 3].map(line).join('');
const OURS = 'fill="#1c4c94"', THEIRS = 'fill="#8c3222"';
// A key as the match console shows it, ours round and theirs pointed, and as it stands on the board.
const bit = (x, y, k, fill) => `<path d="M0-13a6.500 6.500 0 0 0-2.600 12.400V12l2.600 2.400 3.800-3.400-2-1.900 2-2-2-1.900v-5.800A6.500 6.500 0 0 0 0-13Zm0 3.600a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400Z" fill="${fill}" transform="translate(${x} ${y}) scale(${k})"/>`;
const mark = (x, y, ours) => (ours ? `<circle cx="${x}" cy="${y}" r="15" fill="var(--ours)"/>` : `<path d="M${x} ${y - 19}l19 19-19 19-19-19Z" fill="var(--theirs)"/>`) + bit(x, y - 0.5, 0.72, 'var(--ink)');
const key = ([x, y], tile) => hex([x, y], tile) + bit(x, y, 1.7, 'var(--gold)');
const base = ([x, y], fill) => `<path d="M${x - 28} ${y + 14}v-32l13-13h30l13 13v32h-19v-15h-18v15Z" fill="${fill}"/>`;
// The marks the board sets on enemies while a unit is selected, and what harvesters stand beside.
const tick = (x, y) => `<g transform="translate(${x} ${y}) scale(.44)" fill="none" stroke="#fff"><circle r="34" fill="#169a52" stroke-width="6"/><path d="M-15 1-4 13 17-12" stroke-width="11"/></g>`;
const warn = (x, y) => `<g transform="translate(${x} ${y}) scale(.44)" stroke="#fff" stroke-linejoin="round" stroke-linecap="round"><path d="M-35-25h70L0 36Z" fill="#d8261c" stroke-width="7"/><path d="M0-13V4M0 18v.1" stroke-width="10"/></g>`;
const crystals = ([x, y]) => [[-15, 3, 1], [14, -3, 0.8], [1, 15, 0.6]].map(([dx, dy, k]) => `<path d="M${x + dx} ${y + dy - 18 * k}l${9 * k} ${10 * k}-${3 * k} ${20 * k}h-${12 * k}l-${3 * k}-${20 * k}Z" fill="#4fb7a0"/>`).join('');

const PICS = {
  keys(app) {
    const [home, a, b, c, away] = [0, 1, 2, 3, 4].map((i) => [cell(i, 0)[0], 222]);
    return pic('The clock is at zero. You hold two of three keys, and your missile flies to the enemy base.',
      hex(home) + hex(a, OURS) + key(b, OURS) + hex(c, THEIRS) + hex(away) + base(home, 'var(--ours)') + base(away, 'var(--theirs)')
      + '<text x="200" y="44" text-anchor="middle" font-family="Barlow" font-weight="700" font-size="60" fill="var(--ours-hi)">0:00</text>' + mark(154, 78, true) + mark(200, 78, true) + mark(246, 78, false)
      + '<path d="M50 172Q200 74 338 162" fill="none" stroke="var(--cream)" stroke-width="3" stroke-dasharray="3 9"/>', unit(app, 'rifle', a), unit(app, 'dingo', c, true), at(ico('missile'), 296, 139, 38, 122));
  },
  credits(app) {
    const from = cell(0, 1), to = cell(3, 1);
    return pic('A harvester on a crystal field earns credits, and credits buy a Bastion.', BOARD + crystals(cell(0, 0)) + crystals(cell(0, 2)) + crystals(cell(1, 2)), unit(app, 'harvester', from), unit(app, 'bastion', to), [160, 200, 240].map((x) => at(ico('credits', 'gold'), x, from[1], 28)));
  },
  units(app) {
    const us = cell(0, 1), good = cell(2, 1), bad = cell(3, 3);
    return pic('Your Rocket Team is selected. The enemy Bastion has a green tick, and the enemy Rifle Squad has a red triangle.', BOARD + hex(us, 'fill="none" stroke="var(--ours-hi)" stroke-width="4"') + tick(good[0], good[1] - 62) + warn(bad[0], bad[1] - 66), unit(app, 'rocket', us), unit(app, 'bastion', good, true), unit(app, 'rifle', bad, true));
  },
  controls(app) {
    const us = cell(0, 3), to = cell(1, 0), a = cell(2, 1), b = cell(3, 1);
    return pic('One finger drags from a Rifle Squad to a key. Another drags a box around two units.', BOARD + hex(us, 'fill="none" stroke="var(--ours-hi)" stroke-width="4"') + key(to, THEIRS)
      + `<path d="M${us[0] + 8} ${us[1] - 48}L${to[0] - 10} ${to[1] + 38}" stroke="var(--ours-hi)" stroke-width="4" stroke-dasharray="4 8"/><rect x="${a[0] - 46}" y="${a[1] - 66}" width="${WIDE + 92}" height="104" rx="4" fill="var(--ours)" fill-opacity=".2" stroke="var(--ours-hi)" stroke-width="3"/>`,
      unit(app, 'rifle', us), unit(app, 'dingo', a), unit(app, 'rocket', b), at(ico('hand'), to[0] + 26, to[1] + 34, 44), at(ico('hand'), b[0] + 60, b[1] + 56, 44));
  },
};
const LINES = {
  keys: ['Stand a ground unit on a key to take it. It stays yours when the unit leaves.', 'At zero, the side with more keys launches a missile. Two missiles destroy a base.', 'If you are tied at zero, the next side to take the lead launches.'],
  credits: ['Harvesters earn credits until they are destroyed.', `Destroy an enemy harvester to get ${RULES.harvester.bounty} credits.`, 'Tap a card you cannot afford yet to buy the unit as soon as you have the credits.'],
  units: ['When you select a unit, a green tick marks enemies it beats and a red triangle marks enemies that beat it.', 'Aircraft fly over rock and water, but they cannot take keys.', 'Damaged units are repaired next to your base.'],
  controls: ['Drag a unit to where it should go, or tap the unit and then the place.', 'Drag a box around several units to select them, or double tap one to select all of its kind.', 'Tap a card to buy a unit, or drag the card to where the unit should go.'],
};
export const TOPICS = Object.keys(LINES); // also their names in the address
const NAME = { keys: 'Keys', credits: 'Credits', units: 'Units', controls: 'Controls' };

export function howto(ui, data) {
  const { app } = ui, see = h('div.page'), read = h('ul.page.scroll.how-read'); data.tab ||= TOPICS[0];
  const tabs = (cls) => h('nav.tabs', { class: cls, 'aria-label': 'Topics' }, TOPICS.map((t) => h('button.tab', { 'data-tab': t, onclick: () => { if (t !== data.tab) { ui.sound('select'); data.tab = t; draw(); ui.address('help-' + t); } } }, NAME[t])));
  const el = h('section.scr.howto', topbar(ui, 'How to play', tabs('tabs-top')), h('div.pages', see, read), tabs('tabs-foot'));
  function draw() {
    see.replaceChildren(PICS[data.tab](app)); read.replaceChildren(...LINES[data.tab].map((t) => h('li', t)));
    for (const b of el.querySelectorAll('.tab')) b.dataset.tab === data.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  }
  draw();
  return { el, opaque: true, address: () => 'help-' + data.tab };
}
