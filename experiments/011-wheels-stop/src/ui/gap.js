// Where nothing is written. The camera puts the shuttle there after a landing (game/cameras.js), so that both can be looked at. And where on the map there is room for a word from the game.
export const GAP = { minW: 240, minH: 110 }; // CSS px; in anything smaller the shuttle would be a speck
export const GAP_HAND = { minW: 180, minH: 64 }; // the same on a phone, which is held closer

/** The largest rectangle of a window without any part of the boxes [{x0, y0, x1, y1}] in it, or null when there is none of a useful size. Of two alike the lower one: the ground is down there. Pure. */
export function largestGap(W, H, boxes, { minW, minH } = GAP) {
  const inside = (v, most) => Math.max(0, Math.min(most, v)), ys = [...new Set([0, H, ...boxes.flatMap((b) => [inside(b.y0, H), inside(b.y1, H)])])].sort((a, b) => a - b);
  let best = null, area = 0;
  for (let i = 0; i < ys.length; i++) for (let j = i + 1; j < ys.length; j++) {
    const y0 = ys[i], y1 = ys[j]; if (y1 - y0 < minH) continue;
    let x = 0; // the free stretches of this band from left to right
    for (const b of [...boxes.filter((c) => c.y0 < y1 && c.y1 > y0).sort((p, q) => p.x0 - q.x0), { x0: W, x1: W }]) {
      const w = Math.min(W, b.x0) - x; if (w >= minW && w * (y1 - y0) >= area) { area = w * (y1 - y0); best = { x0: x, y0, x1: x + w, y1 }; }
      x = Math.max(x, b.x1);
    }
  }
  return best;
}

const STEP = 4; // px from one line to the next that is tried
/**
 * Where a box of w by h lies in `free` without touching any of the boxes: as high up as it can, and there in the middle of the room that is left between them, `apart` px from each.
 * {x, y} of its upper left corner, or null when there is no such place. A box without width (the fold of a phone) is not crossed either. Pure.
 */
export function placeFor(w, h, free, boxes, apart) {
  for (let y = free.y0; y + h <= free.y1; y += STEP) {
    let x = free.x0, best = null; // the free stretches of this band from left to right
    for (const b of [...boxes.filter((c) => c.y0 < y + h + apart && c.y1 > y - apart).sort((p, q) => p.x0 - q.x0), { x0: free.x1 + apart, x1: free.x1 }]) {
      const room = b.x0 - apart - x; if (room >= w && !(best?.room >= room)) best = { x: x + (room - w) / 2, room };
      x = Math.max(x, b.x1 + apart);
    }
    if (best) return { x: best.x, y };
  }
  return null;
}
