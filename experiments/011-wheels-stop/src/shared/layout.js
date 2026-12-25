// Where everything goes on glass that is touched. Pure geometry in CSS px: no DOM, tested in node, read by core, HUD and UI alike,
// so that a control, a symbol and the finger that wants it always agree.
//
//   desk   keyboard, mouse, gamepad: the whole window is the view, nothing here applies
//   wide   touch, landscape: the whole window is the view, thumbs in the lower corners, symbols between them
//   deck   touch, portrait: view on top, flight deck below. On a folding phone the edge between them lies on the crease,
//          so a half folded phone on a table is a small cockpit: window upright, controls flat.
//
// Sizes it was drawn for (iPhone Duo in Safari 27.1, CSS px, toolbars shown / hidden):
//   outer 382x580/618 and 594x368/406, inner 669x867/902 and 951x585/620, inner split view 385x571/609. A page inside another page gets less.
import { clamp } from './math.js';

export const LAYOUT = {
  wideFrom: 1.12,           // w/h from here on is wide
  small: 480,               // the shorter side below this: a small screen
  edge: 12,                 // px from the safe area to the first control
  sideEdge: 18,             // the same at the sides, where the browser listens for a swipe
  stick: [50, 86],          // px, travel from rest to full deflection
  action: [31, 46],         // px, radius of the big button
  corner: [44, 48],         // px, side of a corner button
  splitAt: [0.44, 0.56],    // of the height: where view and deck may part when there is no crease
  foldAt: [0.36, 0.60],     // a crease outside of this is not where we think it is
  duo: [669, 951],          // the open screen of an iPhone Duo, for browsers that do not tell
  // The painted plates of the flight deck (ui/panel.js): px to the edge of the glass, between two of them, beside the lever on a small and on an open phone
  plate: { pad: 5, gap: 3, lever: [4, 7] },
};
/** The frame of the screen in the flight deck, px wide around a map of m px. */
export const bezelOf = (m) => Math.min(7, m * 0.05 + 1.5);
const L = LAYOUT, R = () => ({ x: 0, y: 0, w: 0, h: 0 });

export const createLayout = () => ({
  mode: 'desk', small: false, unit: 1, w: 1, h: 1, fold: null, lefty: false,
  view: R(),                                 // the world and the symbology
  panel: null,                               // deck only: the flight deck
  field: R(),                                // inside the view and clear of fingers and corner buttons: the HUD's symbols
  stick: { zone: R(), x: 0, y: 0, r: 0 },    // a finger may land anywhere in the zone; x, y = where the knob rests; r = travel
  action: { x: 0, y: 0, r: 0 },              // gear, then chute, then brakes
  lever: R(),                                // speedbrake
  auto: R(),                                 // the light above it that says who has them, and gives them back
  map: R(), caption: R(), chips: R(),
  corners: { x: 0, y: 0, size: 0, gap: 8 },  // pause, camera, skip: a row from here to the right
});
const put = (r, x, y, w, h) => { r.x = Math.round(x); r.y = Math.round(y); r.w = Math.max(0, Math.round(w)); r.h = Math.max(0, Math.round(h)); return r; };
const flip = (r, w) => { r.x = w - r.x - r.w; };

/**
 * The crease in page coordinates, or null. segments = window.viewport?.segments (Safari keeps it behind a flag); without it we go by the screen:
 * a page in portrait ends at the lower edge of the screen, whatever stands above it, and a phone that folds like a book has its crease in the middle.
 * screen = the long side in CSS px. Only a screen as square as an open folding phone counts.
 * In Private Browsing Safari hides the screen: it reports the page as the screen, or some other phone. Neither can be true then, and the width of the page says what she is.
 */
export function creaseOf({ w, h, segments = null, screenW = 0, screenH = 0, touch = true }) {
  if (segments?.length === 2) { const [a, b] = segments; if (b.top >= a.bottom - 1 && b.top > 0) return Math.round((a.bottom + b.top) / 2); return null; }
  let long = Math.max(screenW, screenH), short = Math.min(screenW, screenH); const k = h / w, [dw, dh] = L.duo;
  if (touch && short > 0 && w >= 600 && w <= 720 && k > 1.15 && k < 1.45 && (short < w || (short === w && long === h && k < 0.985 * dh / dw))) { short = w; long = w * dh / dw; }
  if (!(long > 700 && short > 560 && short / long > 0.62 && short / long < 0.8 && short < 720) || w > h || w < short * 0.9) return null;
  const y = h - long / 2; return y > 0 ? Math.round(y) : null;
}

/** in = { w, h, touch, insets:{top,right,bottom,left}, crease, lefty }; out is filled in place and returned. */
export function computeLayout(i, out = createLayout()) {
  const w = Math.max(1, i.w), h = Math.max(1, i.h), s = i.insets || {}, st = s.top || 0, sr = s.right || 0, sb = s.bottom || 0, sl = s.left || 0;
  out.w = w; out.h = h; out.lefty = !!i.lefty; out.small = Math.min(w, h) < L.small; out.fold = null; out.panel = null;
  if (!i.touch) {
    out.mode = 'desk'; out.unit = 1; put(out.view, 0, 0, w, h); put(out.field, 0, 0, w, h); put(out.stick.zone, 0, 0, 0, 0); put(out.lever, 0, 0, 0, 0); put(out.auto, 0, 0, 0, 0); put(out.map, 0, 0, 0, 0); put(out.caption, 0, 0, 0, 0); put(out.chips, 0, 0, 0, 0);
    out.stick.r = out.action.r = out.corners.size = 0; return out;
  }
  const c = out.corners;
  if (w / h >= L.wideFrom) {
    out.mode = 'wide'; put(out.view, 0, 0, w, h);
    const u = out.unit = clamp(Math.min(w / 951, h / 585), 0.6, 1.2), r = out.stick.r = Math.round(clamp(76 * u, ...L.stick)), a = out.action.r = Math.round(clamp(44 * u, ...L.action));
    const ex = L.sideEdge, ey = L.edge;
    c.size = Math.round(clamp(46 * u, ...L.corner)); c.x = sl + ex; c.y = st + ey;
    out.stick.x = Math.round(w - sr - ex - r - 14 * u); out.stick.y = Math.round(h - sb - ey - r - 44 * u);   // a pull goes down, and needs more glass below it than the knob does
    const zx = Math.round(w * 0.6), zy = Math.round(st + ey + (h - st) * 0.34); put(out.stick.zone, zx, zy, w - zx, h - zy);
    out.action.x = Math.round(sl + ex + a + 6 * u); out.action.y = Math.round(h - sb - ey - a - 12 * u);
    const stack = out.lefty ? h - sb - st - 2 * ey - 12 * u - 58 : 1e4;                          // stick on the left: map, light and lever stand on top of each other
    const m = Math.min(clamp(Math.min(w * 0.18, h * 0.3), 92, 190), stack - 66); put(out.map, w - sr - ex - m, st + ey, m, m);
    const lh = Math.min(clamp(h * 0.3, 92, 190), stack - m); put(out.lever, out.action.x + a + 18 * u, h - sb - ey - 12 * u - lh, 48, lh); put(out.auto, out.lever.x, out.lever.y - 50, 48, 44);
    const side = Math.max(out.lever.x + out.lever.w, w - out.stick.x + r) + 10 * u;               // what the thumbs take away on either side
    const ch = out.small ? 34 : 44; put(out.caption, side, h - sb - ey - ch, w - 2 * side, ch);
    const fw = Math.min(w - 2 * (sl + ex + (out.small ? 96 : 128)), 1.5 * h, 760); put(out.field, (w - fw) / 2, st + 6, fw, out.caption.y - st - 12);
    const cy = c.y + c.size + 8; put(out.chips, c.x, cy, out.field.x - 8 - c.x, (out.lefty ? zy : out.auto.y) - 8 - cy);   // the column below the small buttons, whichever hand is under it
  } else {
    out.mode = 'deck';
    const f = i.crease, at = f && f > h * L.foldAt[0] && f < h * L.foldAt[1] ? f : null; out.fold = at;
    const y = at ?? Math.round(clamp(w * 0.8 + st, h * L.splitAt[0], h * L.splitAt[1])), ph = h - y;
    put(out.view, 0, 0, w, y); out.panel = put(R(), 0, y, w, ph);
    const u = out.unit = clamp(Math.min(w / 669, ph / 440), 0.6, 1.2), r = out.stick.r = Math.round(clamp(82 * u, ...L.stick)), a = out.action.r = Math.round(clamp(46 * u, ...L.action));
    const ex = L.sideEdge, bottom = h - sb - L.edge, top = y + (at ? 22 : 12);                       // nothing to press on the crease itself
    c.size = L.corner[0]; c.x = sl + ex; c.y = top;
    const ch = out.small ? 36 : 44; put(out.caption, sl + ex + 3 * (c.size + c.gap) + 8, top, w - sl - sr - 2 * ex - 3 * (c.size + c.gap) - 8, c.size > ch ? c.size : ch);
    const zy = top + c.size + 14; put(out.stick.zone, w * 0.52, zy, w * 0.48, h - zy);
    out.action.x = Math.round(sl + ex + a + 4); out.action.y = Math.round(bottom - a - 4);
    const lh = clamp(bottom - zy - 50, 66, 220); put(out.lever, out.action.x + a + 16 * u, bottom - lh, 48, lh); put(out.auto, out.lever.x, out.lever.y - 50, 48, 44);
    // Between the lever and the edge of the glass there are two plates: one for the map and the warning lights, one for the stick, which is in the middle of it. The map hangs in the view when there is no room.
    const P = L.plate, from = out.lever.x + out.lever.w + P.lever[out.small ? 0 : 1] + P.gap, to = w - P.pad, drop = out.small ? 6 : 8, tall = bottom - zy - 50 - drop, mapIn = (mid) => Math.floor(Math.min(192, tall, mid < 132 ? (mid - 11) / 1.1 : mid - 22));
    let own = 2 * (r + (out.small ? 8.5 : 13 + 16 * u)); if (out.small && mapIn(to - from - own - P.gap) < 84) own = 2 * (r + 6);
    let mid = to - from - own - P.gap; const m = mapIn(mid), hung = m >= 84; if (mid < 72) { mid = 0; own = to - from; } const cx = from + mid / 2;
    out.stick.x = Math.round(to - own / 2); out.stick.y = Math.round(Math.max(zy + r + 6, (zy + bottom) / 2));
    if (hung) put(out.map, cx - m / 2, zy + drop, m, m); else { const k = clamp(w * 0.24, 84, 110); put(out.map, w - sr - 8 - k, st + 8, k, k); }
    const under = hung ? out.map.y + m + (out.small ? 14 : 10) : zy, cw = hung ? Math.min(mid - 12, m + 22) : mid - 12;   // the warning lights hang below the map, or above the big button
    if (cw >= 60) put(out.chips, cx - cw / 2, under, cw, bottom - under); else put(out.chips, c.x, zy, out.lever.x - 8 - c.x, Math.max(44, out.action.y - a - 10 - zy));
    put(out.field, sl + 8, st + 6, w - sl - sr - 16, y - st - 12);
  }
  if (out.lefty) {
    flip(out.stick.zone, w); flip(out.lever, w); flip(out.auto, w); out.stick.x = w - out.stick.x; out.action.x = w - out.action.x;
    if (out.mode === 'wide') { flip(out.caption, w); }                                              // map and corner buttons stay: they are at the top, out of the way
    else { flip(out.chips, w); if (out.map.y >= out.panel.y) flip(out.map, w); }
  }
  return out;
}
