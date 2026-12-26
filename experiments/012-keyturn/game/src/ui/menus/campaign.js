// The campaign: a map of twelve missions, and everything about the one that is selected.
import { h, ico } from './dom.js';
import { hub, goals, rivalRow, info, difficulty, playRow, RIVALS } from './parts.js';
import { mapThumb } from './mapthumb.js';
import { paintTerrain } from './terrain.js';
import { OPS, opUnlocked } from '../../meta/campaign.js';
import { getMap } from '../../sim/maps.js';

const SPOT = [[0.13, 0.85], [0.37, 0.76], [0.62, 0.86], [0.87, 0.78], [0.85, 0.5], [0.6, 0.56], [0.36, 0.47], [0.12, 0.54], [0.15, 0.25], [0.4, 0.17], [0.63, 0.28], [0.84, 0.15]];
const FLAT_SPOT = [[0, 1], [0.2, 0.88], [0.4, 1], [0.6, 0.88], [0.8, 1], [1, 0.88], [1, 0], [0.8, 0.12], [0.6, 0], [0.4, 0.12], [0.2, 0], [0, 0.12]]; // two rows, for a low map
const NODE = 52; // px across a mission's hex, a little more than a finger needs
const won = (p, op) => !!p.ops[op.id]?.medals[0];

// A smooth line through the points, or through the first `n` of them on the same course.
function through(pts, n = pts.length) {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i - 1] || pts[i], b = pts[i], c = pts[i + 1], e = pts[i + 2] || c, k = 0.17;
    d += `C${(b[0] + (c[0] - a[0]) * k).toFixed(1)} ${(b[1] + (c[1] - a[1]) * k).toFixed(1)} ${(c[0] - (e[0] - b[0]) * k).toFixed(1)} ${(c[1] - (e[1] - b[1]) * k).toFixed(1)} ${c[0].toFixed(1)} ${c[1].toFixed(1)}`;
  }
  return d;
}

export function campaign(ui, data) {
  const { app } = ui, p = app.profile, saved = ui.saved(), cur = OPS.find((o) => !won(p, o)) || null, done = OPS.filter((o) => won(p, o)).length;
  let sel = data.op || OPS.find((o) => o.id === saved?.opId) || cur || OPS.find((o) => p.ops[o.id].medals.includes(0)) || OPS[11];
  const locked = (o) => !opUnlocked(p, o);

  const board = h('div.map'), paper = h('canvas', { 'aria-hidden': 'true' }), line = h('div.route', { 'aria-hidden': 'true' });
  const nodes = OPS.map((o, i) => h('button.node', { class: locked(o) ? 'locked' : '', 'data-op': o.id, 'aria-label': `Mission ${i + 1}, ${o.title}${locked(o) ? ', locked' : ''}`, onclick: () => pick(o) },
    h('span.hx', locked(o) ? ico('lock') : String(i + 1), won(p, o) ? h('span.dots', { 'aria-hidden': 'true' }, [0, 1, 2].map((k) => h('i', { class: p.ops[o.id].medals[k] ? 'on' : '' }))) : null), locked(o) ? null : h('span.name', o.title)));
  board.append(paper, line, ...nodes);

  const page = h('div.page.dossier');
  const reveal = (behavior) => { const n = nodes[OPS.indexOf(sel)]; board.scrollTo({ left: n.offsetLeft - (board.clientWidth - NODE) / 2, behavior }); }; // only a strip can scroll
  function pick(o) { if (o === sel) return; ui.sound(locked(o) ? 'deny' : 'select'); sel = data.op = o; ui.address('mission-' + (OPS.indexOf(o) + 1)); draw(); reveal(ui.calm ? 'instant' : 'smooth'); }
  function draw() {
    nodes.forEach((n, i) => { n.classList.toggle('sel', OPS[i] === sel); n.setAttribute('aria-pressed', OPS[i] === sel); });
    page.replaceChildren(...dossier(ui, sel, locked(sel), saved?.opId === sel.id));
  }
  draw();
  const tabs = hub(ui, 'campaign'), el = h('section.scr.campaign', tabs.top, h('div.pages', board, page), tabs.foot);

  let was = '';
  return {
    el, opaque: true, address: () => (data.op ? 'mission-' + (OPS.indexOf(sel) + 1) : 'campaign'),
    layout() {
      const room = board.clientWidth, hgt = board.clientHeight, key = `${room}x${hgt}`; if (key === was) return;
      was = key;
      if (document.fonts?.status === 'loading') document.fonts.ready.then(() => { was = ''; if (el.isConnected) ui.relayout(); }); // names are measured below
      const strip = hgt < 72, w = strip ? OPS.length * 58 : room, low = hgt < 300, plain = low && room < 560, below = plain ? 0 : 28, half = plain ? 24 : NODE / 2 + 6; // names need room under the bottom row
      board.classList.toggle('strip', strip); board.classList.toggle('plain', plain); // too tight for names: the one that matters is on the page below
      const pts = strip ? OPS.map((_, i) => [(i + 0.5) * 58, hgt / 2 + (i % 2 ? -5 : 5)]) : low ? FLAT_SPOT.map(([x, y]) => [half + 4 + x * (w - 2 * half - 8), half + y * (hgt - 2 * half - below)]) : SPOT.map(([x, y]) => [Math.max(half, Math.min(w - half, x * w)), Math.min(y * hgt, hgt - NODE)]); // a name fits under it
      nodes.forEach((n, i) => {
        n.style.left = pts[i][0] + 'px'; n.style.top = pts[i][1] + 'px';
        const t = n.querySelector('.name'); if (!t) return;
        const over = t.offsetWidth / 2 + 8, x = pts[i][0]; // names near the edge slide in
        t.style.translate = `${Math.round(Math.max(over - x, Math.min(0, w - over - x)))}px`;
      });
      paper.style.width = w + 'px'; paper.style.height = hgt + 'px';
      paintTerrain(paper, w, hgt, pts.map(([x, y]) => ({ x, y })), Math.min(3, window.devicePixelRatio || 1));
      line.innerHTML = `<svg width="${w}" height="${hgt}"><path d="${through(pts)}"/>${done ? `<path d="${through(pts, cur ? done + 1 : 12)}" class="done"/>` : ''}</svg>`;
      reveal('instant');
    },
  };
}

// Everything about one mission: how to win it, who is there, what it earns, and the button. A match saved in it keeps its difficulty.
function dossier(ui, op, locked, held) {
  const { app } = ui, i = OPS.indexOf(op), m = getMap(op.map);
  return [
    h('div.scroll.page',
      h('div.group', h('div.d-name', h('h1', op.title), info(ui, 'The map', () => [h('div', { html: mapThumb(op.map) }), h('p', h('b', m.name), h('br'), m.note)])), h('p', op.brief)),
      rivalRow(ui, RIVALS[op.rival], op.told), goals(app, op)),
    locked ? h('p.d-lock', `Win mission ${i} to unlock.`)
      : h('div.group.start', held ? null : difficulty(app), playRow(ui, { op, start: () => app.startOp(op, app.profile.difficulty) })),
  ];
}
