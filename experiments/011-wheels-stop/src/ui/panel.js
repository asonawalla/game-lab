// The flight deck below the crease: padding, painted plates, screws, engraved words, the hole for the screen, and two bits of paper that somebody left there.
// One picture per shape of the phone, drawn when the shape changes and never while she flies: everything that moves is in touch.js. The colours are in touch.css,
// because they follow the light. All numbers are page px, so that a legend stands where shared/layout.js puts the thing it names.
import { s } from './dom.js';
import { LAYOUT, bezelOf } from '../shared/layout.js';
import { makeRng } from '../shared/rng.js';

const { pad: PAD, gap: GAP, lever: SIDE } = LAYOUT.plate;
const r1 = (v) => Math.round(v * 10) / 10;
const box = (x0, y0, x1, y1) => ({ x: r1(x0), y: r1(y0), w: r1(x1 - x0), h: r1(y1 - y0) });
const round = (b, r) => `M${b.x + r} ${b.y}h${r1(b.w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${r1(b.h - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${r}h${r1(2 * r - b.w)}a${r} ${r} 0 0 1 ${-r} ${-r}v${r1(2 * r - b.h)}a${r} ${r} 0 0 1 ${r} ${-r}z`;
const word = (x, y, text, size, cls = '', anchor = 'middle') => s('text', { x: r1(x), y: r1(y), class: `eng ${cls}`, 'font-size': size, 'text-anchor': anchor }, text);

/** Where the plates are. Everything follows from the places of the controls; mirrored when the stick is on the left. */
export function plates(L) {
  const P = L.panel, m = (a, b) => (L.lefty ? [L.w - b, L.w - a] : [a, b]), lever = L.lefty ? L.w - L.lever.x - L.lever.w : L.lever.x, stick = L.lefty ? L.w - L.stick.x : L.stick.x;
  const lip = P.y + (L.fold ? 16 : 8), y = L.stick.zone.y - 7, b = P.y + P.h + 8, hung = L.map.y > P.y;
  const e = SIDE[L.small ? 0 : 1], a = lever - e, c = lever + L.lever.w + e, d = 2 * stick - L.w + PAD, at = (x0, x1) => { const [p, q] = m(x0, x1); return box(p, y, q, b); };
  return { lip, top: box(PAD, lip + 2, L.w - PAD, y - GAP), big: at(PAD, a - GAP), lever: at(a, c), mid: d - c > 40 ? at(c + GAP, d - GAP) : null, stick: at(d - c > 40 ? d : c + GAP, L.w - PAD), hung };
}

/** Half the width of the ring around the stick: a little more than its travel, and never over the edge of its plate. */
export function ringOf(L) { const P = L.panel && plates(L).stick; return P ? Math.min(L.stick.r + 16, P.w / 2 - 7, L.stick.y - P.y - 4) : L.stick.r + 14; }

let grain = null;
/** A small tile of paint: orange peel and dust. Without a canvas (a test) the plates are only smooth. */
function speckle() {
  if (grain !== null) return grain; grain = ''; const n = 96, rng = makeRng(26);
  try {
    const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), d = g.createImageData(n, n);
    for (let i = 0; i < n * n; i++) { const v = rng.gauss(), k = 4 * i, up = v > 0 ? 255 : 0; d.data[k] = d.data[k + 1] = d.data[k + 2] = up; d.data[k + 3] = Math.min(38, Math.abs(v) * 13); }
    g.putImageData(d, 0, 0); grain = c.toDataURL('image/png');
  } catch { /* no canvas here */ }
  return grain;
}

function screw(x, y, r, turn) {
  return s('g', { transform: `translate(${r1(x)} ${r1(y)})` }, s('circle', { r: r + 1.1, class: 'sunk' }), s('circle', { r, fill: 'url(#tp-screw)' }), s('path', { d: `M${-r * 0.58} 0H${r * 0.58}M0 ${-r * 0.58}V${r * 0.58}`, transform: `rotate(${turn})`, class: 'cross' }));
}
function plate(b, rng, { screws = 4, r = 5, from = 0 } = {}) {
  const e = b.w > 90 ? 9 : 7, k = b.w > 90 ? 3.6 : 2.9, list = [[b.x + e, b.y + e], [b.x + b.w - e, b.y + e], [b.x + b.w - e, b.y + b.h - e - 8], [b.x + e, b.y + b.h - e - 8]].slice(from, from + screws);
  return s('g', {}, s('path', { d: round(b, r), class: 'paint' }), speckle() && s('path', { d: round(b, r), fill: 'url(#tp-grain)' }), s('path', { d: round({ x: b.x + 0.75, y: b.y + 0.75, w: b.w - 1.5, h: b.h - 1.5 }, r - 0.75), class: 'edge' }), list.map(([x, y]) => screw(x, y, k, Math.round(rng() * 90))));
}
/** A recess: something is let into the paint here. */
const sunk = (b, r = 4) => s('g', {}, s('path', { d: round({ x: b.x - 1.5, y: b.y - 1.5, w: b.w + 3, h: b.h + 3 }, r + 1.5), class: 'rim' }), s('path', { d: round(b, r), class: 'dark' }), s('path', { d: `M${b.x + r} ${b.y + 1}h${r1(b.w - 2 * r)}`, class: 'shade' }));

/** The crew's own card, for those who have the room: the four numbers of a landing. */
function cueCard(x, y, w, h, chute) {
  const rows = [['2000', 'PULL'], ['300', 'GEAR'], ['185', 'NOSE'], ['140', 'BRAKES']]; if (chute && h > 128) rows.splice(2, 0, ['TD', 'CHUTE']); const top = 21, step = (h - top - 9) / rows.length;
  return s('g', { transform: `translate(${r1(x)} ${r1(y)}) rotate(-1.4 ${r1(w / 2)} ${r1(h / 2)})` }, s('rect', { x: 1.5, y: 3, width: w, height: h, rx: 2.5, class: 'under-paper' }), s('rect', { width: w, height: h, rx: 2.5, class: 'paper' }), s('path', { d: `M0 2.5a2.5 2.5 0 0 1 2.5 -2.5h${r1(w - 5)}a2.5 2.5 0 0 1 2.5 2.5v13.5h${-w}z`, class: 'band-blue' }),
    s('text', { x: w / 2, y: 12, 'font-size': 10.5, 'text-anchor': 'middle', class: 'print white' }, 'LANDING'),
    rows.map(([a, b], i) => { const yy = top + step * (i + 0.5) + 4; return [s('text', { x: 6, y: r1(yy), 'font-size': 12, class: 'print' }, a), s('text', { x: w - 6, y: r1(yy), 'font-size': 11, 'text-anchor': 'end', class: 'print soft' }, b), i < rows.length - 1 && s('path', { d: `M6 ${r1(top + step * (i + 1))}H${r1(w - 6)}`, class: 'rule' })]; }),
    [[-3, -4, -28], [w - 13, h - 5, -24]].map(([a, b, t]) => s('rect', { x: a, y: b, width: 17, height: 8, rx: 1, class: 'velcro', transform: `rotate(${t} ${a + 8} ${b + 4})` })));
}
function stickyNote(x, y, w, h) {
  return s('g', { transform: `translate(${r1(x)} ${r1(y)}) rotate(2.2 ${r1(w / 2)} ${r1(h / 2)})` }, s('rect', { x: 1, y: 3, width: w, height: h, class: 'under-paper' }), s('rect', { width: w, height: h, class: 'sticky' }), s('rect', { width: w, height: 11, class: 'glue' }),
    s('text', { x: 9, y: h * 0.36, 'font-size': 18, class: 'scribble' }, 'small'), s('text', { x: 9, y: h * 0.36 + 16.5, 'font-size': 18, class: 'scribble' }, 'corrections!'));
}

/** Which way is up, around the stick: every stick here is pulled for nose up. Arrows on both sides of a word where there is room for them. */
function ways(L, B, o, size, gap) {
  const up = o.turned ? 'NOSE UP' : 'NOSE DN', dn = o.turned ? 'NOSE DN' : 'NOSE UP', R = ringOf(L) + gap, x = L.stick.x, y = L.stick.y, a = size * 2.55 + 14, b = y + R + size * 0.74;
  return [s('g', { class: 'way-up' }, word(x, y - R, up, size), s('path', { d: `M${r1(x - a + 5)} ${r1(y - R - 1)}l-4.5 -6.5 -4.5 6.5zM${r1(x + a + 4)} ${r1(y - R - 1)}l-4.5 -6.5 -4.5 6.5z`, class: 'eng-fill' })),
    word(x, b, dn, size), s('path', { d: `M${r1(x - a - 4)} ${r1(b - 7)}l4.5 6.5 4.5 -6.5zM${r1(x + a - 5)} ${r1(b - 7)}l4.5 6.5 4.5 -6.5z`, class: 'eng-fill' })];
}

/** o = { turned: stick forward is nose up, chute: one is fitted } */
export function drawPanel(L, o = {}) {
  const P = L.panel, B = plates(L), rng = makeRng(1981), c = L.caption, M = L.map, st = L.stick, wide = L.w >= 560, out = [], hole = `M0 ${P.y}h${L.w}v${P.h}h${-L.w}z${B.hung ? round(box(M.x, M.y, M.x + M.w, M.y + M.h), 3) : ''}`;
  const grad = (id, at, stops) => s('linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: at[0], y1: at[1], x2: at[2], y2: at[3] }, stops.map(([k, cls]) => s('stop', { offset: k, class: cls })));
  const defs = s('defs', {}, s('clipPath', { id: 'tp-hole' }, s('path', { d: hole, 'clip-rule': 'evenodd' })),
    grad('tp-paint', [L.w * 0.35, P.y, L.w * 0.6, P.y + P.h], [[0, 'p0'], [0.16, 'p1'], [0.42, 'p2'], [1, 'p3']]), grad('tp-lip', [0, P.y, 0, B.lip], [[0, 'l0'], [0.3, 'l1'], [0.62, 'l2'], [1, 'l3']]), grad('tp-fall', [0, B.lip, 0, B.lip + 26], [[0, 'f0'], [1, 'f1']]), s('linearGradient', { id: 'tp-sun', x1: 0, y1: 0, x2: 0, y2: 1 }, s('stop', { offset: 0, class: 'w0' }), s('stop', { offset: 1, class: 'w1' })),
    s('radialGradient', { id: 'tp-screw', cx: 0.36, cy: 0.3, r: 0.85 }, s('stop', { offset: 0, class: 's0' }), s('stop', { offset: 0.55, class: 's1' }), s('stop', { offset: 1, class: 's2' })),
    speckle() && s('pattern', { id: 'tp-grain', width: 64, height: 64, patternUnits: 'userSpaceOnUse' }, s('image', { href: speckle(), width: 64, height: 64 })));

  out.push(s('rect', { x: 0, y: P.y, width: L.w, height: P.h, class: 'seam' }));
  out.push(plate(B.top, rng, { screws: 0 }), plate(B.big, rng, { screws: wide ? 4 : 2 }), plate(B.lever, rng, { screws: 2, from: L.small ? 2 : 0 }), B.mid && plate(B.mid, rng, { screws: L.small ? 0 : 4 }), plate(B.stick, rng));
  out.push(sunk(box(c.x, c.y, c.x + c.w, c.y + c.h)), word(c.x + c.w / 2, c.y + c.h / 2 + 4, 'RADIO', 11, 'faint'));   // until somebody speaks
  // where the clock comes up there is a cover the rest of the time
  const C = L.corners, q = box(C.x + 2 * (C.size + C.gap) + 3, C.y + 3, C.x + 3 * C.size + 2 * C.gap - 3, C.y + C.size - 3); out.push(s('path', { d: round({ x: q.x, y: q.y + 1.5, w: q.w, h: q.h }, 4), class: 'sunk' }), s('path', { d: round(q, 4), class: 'paint' }), s('path', { d: round(q, 4), class: 'edge' }), screw(q.x + 7, q.y + 7, 2.6, 20), screw(q.x + q.w - 7, q.y + q.h - 7, 2.6, 65));
  if (B.hung) {   // the screen in its frame, like the ones on the main panel
    const e = bezelOf(M.w), f = box(M.x - e, M.y - e, M.x + M.w + e, M.y + M.h + e);
    out.push(s('path', { d: round({ x: f.x - 1, y: f.y - 0.5, w: f.w + 2, h: f.h + 2.5 }, 7), class: 'rim' }), s('path', { d: round(f, 6), class: 'bezel' }), s('path', { d: round({ x: f.x + 0.7, y: f.y + 0.7, w: f.w - 1.4, h: f.h - 1.4 }, 5.4), class: 'bezel-edge' }), s('path', { d: round(box(M.x - 1.5, M.y - 1.5, M.x + M.w + 1.5, M.y + M.h + 1.5), 4), class: 'pit' }));
  }
  // --- what the controls are called
  const A = L.auto, V = L.lever, zy = L.stick.zone.y, big = L.action;
  if (A.y - zy > 34) {
    const x = V.x + V.w / 2, y = A.y - 10; out.push(word(x, y - 13, 'SPEED', 12), word(x, y, 'BRAKE', 12));
    if (A.y - zy > 84) out.push(s('path', { d: `M${x} ${y - 30}v-21M${x - 5} ${y - 46}l5 -6 5 6`, class: 'eng-line' }), word(x, y - 58, 'OPEN', 11));
  }
  out.push(ways(L, B, o, wide ? 12.5 : 11, wide ? 14 : 7));
  if (wide) {
    const R = st.r + 27, x = st.x, y = st.y, room = Math.min(x - B.stick.x, B.stick.x + B.stick.w - x);
    if (room > R - 4) for (const k of [-1, 1]) out.push(s('path', { d: `M${x + k * (R - 6)} ${y - 5}l${k * 6} 5 ${-k * 6} 5z`, class: 'eng-fill' }));
    const free = B.stick.y + B.stick.h - 8 - (y + R + 22), w = 98, h = 56; if (free > h + 6) out.push(stickyNote(L.lefty ? B.stick.x + 16 : B.stick.x + B.stick.w - w - 16, y + R + 22 + Math.min(12, (free - h) / 2), w, h));
    // above the big button: the wheels, and the card
    const cx = B.big.x + B.big.w / 2, from = zy + 96, to = big.y - big.r - 12; out.push(word(cx, zy + 9, 'LANDING GEAR', 9.5));
    if (to - from > 96) out.push(cueCard(cx - 46, from + 8, 92, Math.min(150, to - from - 12), o.chute !== false));
  }
  // --- the light of a low sun, or of the lamp above the panel at night. Then the padding over the crease, and its shadow on everything below
  out.push(s('rect', { x: 0, y: B.lip, width: L.w, height: 120, fill: 'url(#tp-sun)', class: 'sun' }), s('rect', { x: 0, y: B.lip, width: L.w, height: 150, fill: 'url(#tp-sun)', class: 'lamplight' }));
  out.push(s('rect', { x: 0, y: B.lip, width: L.w, height: 26, fill: 'url(#tp-fall)' }), s('rect', { x: 0, y: P.y, width: L.w, height: r1(B.lip - P.y), fill: 'url(#tp-lip)' }));
  if (L.fold) out.push(s('path', { d: `M0 ${B.lip - 4.5}H${L.w}`, class: 'stitch' }));
  return s('svg', { class: 't-panel', viewBox: `0 ${P.y} ${L.w} ${P.h}`, width: L.w, height: P.h, 'aria-hidden': 'true' }, defs, s('g', { 'clip-path': 'url(#tp-hole)' }, out));
}
