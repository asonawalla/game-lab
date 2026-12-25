// The windows the map has to work in, with the name and the buttons where docs/design/*.dc.html have them. Shared by tests/map.test.mjs and dev/map.html, which have no page to ask.
import { plateSize, twoLines } from '../src/ui/menu.js';

// edge = px to the side and to the top and bottom, under = so many more at the bottom; name = px of its letters; fly = [w, h] of the button, w 0: as wide as the window; cover = the part of the window under a panel; fold = the crease of the phone lies across it
export const SHAPES = {
  desk: { w: 1280, h: 800, edge: [40, 40], name: 76, fly: [240, 72] }, wide: { w: 1920, h: 1080, edge: [40, 40], name: 76, fly: [240, 72] },
  open: { w: 951, h: 585, edge: [20, 16], name: 56, fly: [200, 68], fold: 'x' }, hand: { w: 382, h: 580, edge: [20, 16], name: 44, fly: [0, 64] },
  book: { w: 669, h: 867, edge: [20, 16], name: 60, fly: [0, 68], fold: 'y' }, low: { w: 594, h: 368, edge: [20, 16], name: 40, fly: [200, 56] },
  'open, camera at the side': { w: 951, h: 585, edge: [79, 16], under: 21, name: 56, fly: [200, 68], fold: 'x' }, 'book, camera at the top': { w: 669, h: 867, edge: [20, 75], under: -25, name: 60, fly: [0, 68], fold: 'y' },
  // with a panel over a part of it: Missions at the left, the menu at the right
  'open left': { w: 951, h: 585, edge: [20, 16], name: 0, fly: [200, 68], cover: [0, 475] }, 'open right': { w: 951, h: 585, edge: [20, 16], name: 0, fly: null, cover: [475, 951] },
  'desk left': { w: 1280, h: 800, edge: [40, 40], name: 0, fly: [240, 72], cover: [0, 520] }, 'desk right': { w: 1280, h: 800, edge: [40, 40], name: 76, fly: null, cover: [760, 1280] },
  small: { w: 1024, h: 640, edge: [40, 40], name: 76, fly: [240, 72] }, tall: { w: 390, h: 760, edge: [20, 16], name: 44, fly: [0, 64] }, slim: { w: 340, h: 520, edge: [20, 16], name: 44, fly: [0, 64] },
};
/** { w, h, free, keep, name, plate, fold } of a shape for this mission, and the parts by name for whoever draws them. */
export function roomOf(shape, m) {
  const S = SHAPES[shape], { w, h, edge: [ex, ey], under = 0, cover } = S, x0 = cover?.[0] === 0 ? cover[1] + 1 : 0, x1 = cover && cover[0] > 0 ? cover[0] : w, parts = {}, box = (x, y, bw, bh) => ({ x0: x, y0: y, x1: x + bw, y1: y + bh });
  if (S.name) { const [a, b = ''] = twoLines(m.title), em = 0.40 * S.name; parts.name = box(x0 + ex, ey, Math.max(a.length * em, b.length * em + 0.62 * S.name), 1.96 * S.name); }
  if (x1 === w) parts.menu = box(w - ex - 48, ey, 48, 48); if (S.cover?.[0] === 0) delete parts.menu;
  if (S.fly) { const fw = S.fly[0] || x1 - x0 - 2 * ex; parts.fly = box(x1 - ex - fw, h - ey - under - S.fly[1], fw, S.fly[1]); }
  const bottom = parts.fly && !S.fly[0] ? parts.fly.y0 : h; return { w, h, free: { x0: x0 + ex, y0: ey, x1: x1 - ex, y1: bottom - (bottom === h ? ey + under : ey) }, keep: Object.values(parts), name: parts.name, plate: plateSize(m, /^(hand|low|tall|slim)/.test(shape) ? 'hand' : 'open'), fold: S.fold === 'x' ? box(w / 2, 0, 0, h) : S.fold === 'y' ? box(0, h / 2, w, 0) : null, parts };
}
