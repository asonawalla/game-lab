// Which of the five shapes a window has, and how large the interface is drawn in it. Pure.
//
//   desk   keyboard, mouse, gamepad
//   open   an unfolded phone on its side     hand   a closed one, upright
//   book   an unfolded phone, upright        low    a closed one on its side
//
// shared/layout.js says where thumbs and symbols go in flight; this is about everything around it.
import { clamp } from '../shared/math.js';

/** L = a layout of shared/layout.js. */
export const shapeOf = (L) => (!L || L.mode === 'desk' ? 'desk' : L.mode === 'wide' ? (L.small ? 'low' : 'open') : L.small ? 'hand' : 'book');

/** From this size on a desktop window shows the same picture larger instead of more of it. */
const FULL = { w: 1500, h: 840, most: 2.5 };
export const scaleOf = (L) => (shapeOf(L) === 'desk' && L ? clamp(Math.min(L.w / FULL.w, L.h / FULL.h), 1, FULL.most) : 1);

/** Screens on which a panel has half of the window and the map the rest. On the others it has all of it. */
export const isWide = (shape) => shape === 'desk' || shape === 'open';

/** The smallest windows in which everything can be read, [width, height] in CSS px: a low one has to be wider. With thumbs, either way up. */
export const WINDOWS = [[860, 520], [700, 600]], POCKET = [[300, 420], [480, 280]];
export const fitsWindow = (w, h, hands = false) => (hands ? POCKET : WINDOWS).some(([W, H]) => w >= W && h >= H);
