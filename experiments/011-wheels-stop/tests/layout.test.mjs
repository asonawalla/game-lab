import test from 'node:test';
import assert from 'node:assert/strict';
import { bezelOf, computeLayout, creaseOf, LAYOUT } from '../src/shared/layout.js';
import { plates, ringOf } from '../src/ui/panel.js';

const DUO = [['outer portrait', 382, 580], ['outer portrait, bars gone', 382, 618], ['outer landscape', 594, 368], ['outer landscape, bars gone', 594, 406], ['inner portrait', 669, 867], ['inner portrait, bars gone', 669, 902],
  ['inner landscape', 951, 585], ['inner landscape, bars gone', 951, 620], ['split view', 385, 571], ['inner landscape in a page', 951, 530], ['inner portrait in a page', 669, 810], ['outer landscape in a page', 594, 330]];
const OTHERS = [['iphone', 393, 660], ['iphone landscape', 734, 343], ['big iphone landscape', 832, 360], ['ipad', 820, 1106], ['ipad landscape', 1180, 746], ['old small', 320, 460]];
const INSETS = [undefined, { top: 0, right: 34, bottom: 21, left: 34 }, { top: 47, right: 0, bottom: 34, left: 0 }];
const circle = (o) => ({ x: o.x - o.r, y: o.y - o.r, w: 2 * o.r, h: 2 * o.r });
const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a, o, s = {}) => a.x >= (s.left || 0) && a.y >= (s.top || 0) && a.x + a.w <= o.w - (s.right || 0) && a.y + a.h <= o.h - (s.bottom || 0);

test('every control is on the screen, big enough for a finger, and none lies on another', () => {
  for (const [name, w, h] of [...DUO, ...OTHERS]) for (const insets of INSETS) for (const lefty of [false, true]) for (const crease of [null, h - 476]) {
    if (insets && (name === 'old small' || (insets.left && w < h))) continue;   // no notch on those, and a cutout is at the side only when the phone lies on its side
    const o = computeLayout({ w, h, touch: true, insets, lefty, crease }), at = `${name} ${JSON.stringify(insets || 0)} ${lefty ? 'lefty' : ''}`;
    const parts = { stick: circle(o.stick), action: circle(o.action), lever: o.lever, auto: o.auto, corners: { x: o.corners.x, y: o.corners.y, w: 3 * o.corners.size + 2 * o.corners.gap, h: o.corners.size } };
    for (const k in parts) assert.ok(inside(parts[k], o, insets), `${at}: ${k} is off the screen ${JSON.stringify(parts[k])}`);
    const keys = Object.keys(parts); for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) assert.ok(!hits(parts[keys[i]], parts[keys[j]]), `${at}: ${keys[i]} on ${keys[j]}`);
    assert.ok(o.action.r * 2 >= 60 && o.corners.size >= 44 && o.lever.w >= 44 && o.stick.r >= LAYOUT.stick[0], at);
    assert.ok(o.map.w >= 84 && !hits(o.map, parts.stick) && !hits(o.map, parts.lever) && !hits(o.map, parts.action) && !hits(o.map, parts.auto), `${at}: map ${JSON.stringify(o.map)}`);
    assert.ok(!hits(o.caption, parts.stick) && !hits(o.caption, parts.lever) && !hits(o.caption, parts.corners) && o.caption.w >= 110, `${at}: caption ${JSON.stringify(o.caption)}`);
    const z = o.stick.zone; assert.ok(o.stick.x > z.x && o.stick.x < z.x + z.w && o.stick.y > z.y && !hits(z, parts.lever) && !hits(z, parts.action) && !hits(z, parts.auto), `${at}: stick zone`);
    assert.ok(o.auto.w >= 44 && o.auto.h >= 44 && o.lever.h >= 66, `${at}: the lever has a way to go`);
    for (const k in parts) assert.ok(!hits(o.chips, parts[k]), `${at}: a warning light on ${k}`); if (!(insets?.top && w > h)) assert.ok(o.chips.w >= 60 && o.chips.h >= 30 && inside(o.chips, o) && !hits(o.chips, o.map), `${at}: chips ${JSON.stringify(o.chips)}`);   // on its side no phone keeps the top for itself
    assert.ok(o.field.w >= 180 && o.field.h >= 150 && inside(o.field, o), `${at}: field ${JSON.stringify(o.field)}`);
    if (o.mode === 'deck') { assert.equal(o.view.h + o.panel.h, h); assert.ok(o.field.y + o.field.h <= o.panel.y); } else assert.equal(o.view.h, h);
  }
});
test('landscape is wide, portrait is a deck, hands off the glass is neither', () => {
  for (const [, w, h] of DUO) assert.equal(computeLayout({ w, h, touch: true }).mode, w > h ? 'wide' : 'deck');
  assert.equal(computeLayout({ w: 951, h: 585, touch: false }).mode, 'desk');
});
test('the deck begins on the crease of an open iPhone Duo, whatever the toolbars do', () => {
  for (const [h, want] of [[867, 392], [902, 427], [810, 335]]) { const crease = creaseOf({ w: 669, h, screenW: 669, screenH: 951 }); assert.ok(Math.abs(crease - want) <= 1, `${h}: ${crease}`); assert.equal(computeLayout({ w: 669, h, touch: true, crease }).panel.y, crease); }
  assert.equal(creaseOf({ w: 382, h: 580, screenW: 466, screenH: 678 }), null, 'the outer screen has none'); assert.equal(creaseOf({ w: 951, h: 585, screenW: 669, screenH: 951 }), null, 'in landscape it runs down, not across');
  assert.equal(creaseOf({ w: 385, h: 571, screenW: 669, screenH: 951 }), null, 'half a screen'); assert.equal(creaseOf({ w: 820, h: 1106, screenW: 820, screenH: 1180 }), null, 'an iPad does not fold'); assert.equal(creaseOf({ w: 744, h: 1040, screenW: 744, screenH: 1133 }), null, 'nor does a small one');
  assert.equal(creaseOf({ w: 669, h: 867, segments: [{ top: 0, bottom: 380 }, { top: 400, bottom: 867 }] }), 390);
});
test('where the browser hides the screen the width of the page says that she is open', () => {
  for (const [h, want] of [[867, 392], [902, 427], [819, 344]]) for (const [name, screenW, screenH] of [['the page itself', 669, h], ['some other phone', 414, 896]]) { const y = creaseOf({ w: 669, h, screenW, screenH }); assert.ok(y !== null && Math.abs(y - want) <= 1, `${name}, ${h}: ${y}`); }
  for (const [w, h] of [[385, 571], [382, 580], [393, 660], [820, 1106], [744, 1040], [768, 954], [951, 585]]) for (const [screenW, screenH] of [[w, h], [414, 896]]) assert.equal(creaseOf({ w, h, screenW, screenH }), null, `${w}x${h}`);
  assert.equal(creaseOf({ w: 669, h: 867, screenW: 1512, screenH: 982 }), null, 'a narrow window on a laptop'); assert.equal(creaseOf({ w: 669, h: 867, screenW: 414, screenH: 896, touch: false }), null);
});
test('on the deck everything sits in the middle of its own plate, with paint around it', () => {
  for (const [name, w, h] of [...DUO, ...OTHERS, ['taller phone', 440, 760], ['small phone', 375, 553], ['one more', 360, 560]]) for (const insets of INSETS) for (const lefty of [false, true]) for (const crease of [null, h - 476]) {
    if (w > h || insets?.left || (insets && name === 'old small')) continue; const o = computeLayout({ w, h, touch: true, insets, lefty, crease }), B = plates(o), at = `${name} ${JSON.stringify(insets || 0)} ${lefty ? 'lefty' : ''} ${o.fold}`, m = o.map, e = bezelOf(m.w), r = ringOf(o);
    assert.ok(Math.abs(o.stick.x - (B.stick.x + B.stick.w / 2)) < 1, `${at}: stick ${o.stick.x} of ${JSON.stringify(B.stick)}`); assert.ok(r >= o.stick.r - 2 && o.stick.x - r >= B.stick.x + 2 && o.stick.x + r <= B.stick.x + B.stick.w - 2, `${at}: the ring`);
    if (m.y >= o.panel.y) { const P = B.mid; assert.ok(m.x - e >= P.x + 3 && m.x + m.w + e <= P.x + P.w - 3 && m.y - e >= P.y + 3, `${at}: map ${JSON.stringify(m)}, frame ${e}, on ${JSON.stringify(P)}`); const c = o.chips; if (c.y > m.y) assert.ok(c.x >= P.x + 3 && c.x + c.w <= P.x + P.w - 3 && c.y >= m.y + m.h + e + 2 && c.y + c.h <= h, `${at}: lamps ${JSON.stringify(c)}`); }
  }
});
test('it fills what it is given and makes nothing new', () => { const a = computeLayout({ w: 951, h: 585, touch: true }), v = a.view; assert.equal(computeLayout({ w: 594, h: 368, touch: true }, a), a); assert.equal(a.view, v); assert.equal(a.small, true); });
