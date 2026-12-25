// The controls on the glass: stick, speedbrake lever, the big button, and the row of small ones. DOM over the picture; where things stand comes from
// shared/layout.js, what a finger does goes into input.touch and act(). Nothing here knows the sim beyond the view state it is shown.
//
//   const touch = createTouch(root, { input, act(name), sound(name), settings })
//   touch.setLayout(layout)      the page has another size or shape
//   touch.show(on, sunk)         every frame: is there something to fly with? Off lets go of everything. sunk >= 0: the deck has gone down so many px, on its way out of the picture
//   touch.update(view, info)     every frame while flying or replaying; info as in flight.js, and canSkip, low (0..1: how low the sun stands, for the paint)
//   touch.release()              every finger is gone, whatever the browser thinks
//
// What a finger means is in thumbs.js (pure, tested), the painted panel in panel.js. Here: fingers in, hardware out. Per frame only transforms and lamps change.
import { h, s, setOn, setText } from './dom.js';
import { Thumbs, LEVER_GRIP } from './thumbs.js';
import { drawPanel, plates, ringOf } from './panel.js';
import { createPrompts } from './prompts.js';
import { clamp } from '../shared/math.js';
import { GEAR, CHUTE, PHASE } from '../shared/state.js';
import { FT2M } from '../shared/units.js';

const LOOKS = {
  word: 30,                               // px from its end at which the handle begins to lie on the word there: half a word is worse than none
  boot: [0.05, 0.13, 0.24, 0.38, 0.55],   // how far each fold of the boot goes along with the grip, from the panel up
  readyFt: 2100,                          // from here down the gear button can be read from the corner of an eye: it is next
  pulls: 0.05, eased: 0.4,                // so much stick is a pull; s without one after which "Ease off" has been done, and the next word is due
  brakeAt: '140 KT',                      // when the brakes are due (PROMPT.brakeKt, which comes a moment early), in the words of the crew's card
};
/** A lamp for each malfunction (sim/failures.js), with the words of the real caution and warning panel. */
export const LAMPS = { SB_STUCK: 'SPD BRAKE', HYD_SLOW: 'HYD PRESS', NAV_BIAS: 'NAV', GEAR_LATE: 'LDG GEAR', HUD_FAIL: 'HUD', GUST_FRONT: 'WIND', NO_CHUTE: 'DRAG CHUTE', TIRE_SOFT: 'TIRE', ASYM_BRAKE: 'ANTISKID' };
/** The same on a panel that is small: what is painted there while nothing is broken. */
const TILES = ['SPDBK', 'HYD', 'NAV', 'GEAR', 'HUD', 'WIND', 'CHUTE', 'TIRE', 'SKID'];
const SAY = { pull: ['Pull', 'down'], ease: ['Ease off', 'up'], nose: ['Nose down', 'up'], left: ['Steer', 'left'], right: ['Steer', 'right'], steer: ['Steer', ''] };   // words, and where the thumb goes. With the stick reversed the other way, and then nobody "pulls"
const TURN = { down: 'up', up: 'down' };

const shift = (e, x, y) => { x = Math.round(x * 4) / 4; y = Math.round(y * 4) / 4; if (e.__x === x && e.__y === y) return; e.__x = x; e.__y = y; e.style.transform = `translate(${x}px, ${y}px)`; };
const at = (e, x, y, w, hh) => { const c = e.style; c.left = `${x}px`; c.top = `${y}px`; c.width = `${w}px`; c.height = `${hh}px`; };
const icon = (d, o) => s('svg', { viewBox: '0 0 24 24', class: 'ico', ...o }, s('path', { d }));
/** A square push-button indicator: black frame, dark lens, words that light up. */
const button = (part, label, cls, ...face) => h('div', { class: `t-key ${cls}`, role: 'button', 'aria-label': label, data: { part } }, h('div', { class: 'lens' }, h('i', { class: 'lamp amber' }), h('i', { class: 'lamp green' }), face, h('i', { class: 'sheen' })));
const drum = (name) => h('div', { class: 'drum' }, h('small', {}, name), h('div', { class: 'eye' }, h('div', { class: 'reel' }, h('b', {}, 'UP'), h('b', { class: 'pole' }), h('b', {}, 'DN'))));

export function createTouch(root, { input, act, sound, settings } = {}) {
  const doc = root.ownerDocument, win = doc.defaultView, hand = new Thumbs({ input, act, sound });

  // ------------------------------------------------------------------------------------------ hardware
  const deck = h('div', { class: 't-deck' }), look = h('div', { class: 't-look', data: { part: 'look' } }), zone = h('div', { class: 't-zone', data: { part: 'stick' } });
  const folds = LOOKS.boot.map((_, i) => h('i', { class: 'fold', vars: { '--i': i } })), grip = h('div', { class: 'grip' }, h('i', { class: 'dish' }), h('i', { class: 'trim' })), halo = h('div', { class: 't-halo' });
  const arrows = {}; for (const d of ['up', 'down', 'left', 'right']) arrows[d] = h('i', { class: `arrow ${d}` }, icon('M4 6l8 8 8-8M4 13l8 8 8-8'));
  const base = h('div', { class: 'base' }, h('i', { class: 'socket' }), folds, Object.values(arrows)), stick = h('div', { class: 't-stick', role: 'img', 'aria-label': 'Stick' }, base, grip);
  const sayArrow = icon('M12 4v15M5 12l7 7 7-7'), sayWord = h('b', {}), say = h('div', { class: 't-say', 'aria-hidden': 'true' }, sayArrow, sayWord);
  const scale = h('div', { class: 'scale' }), boards = h('i', { class: 'boards' }), handle = h('div', { class: 'handle' }, h('i', {})), lever = h('div', { class: 't-lever', role: 'img', 'aria-label': 'Speedbrake', data: { part: 'lever' } }, h('i', { class: 'slot' }), scale, boards, handle);
  const auto = button('auto', 'Speedbrake to the computer', 't-auto', h('span', { class: 'face' }, h('small', {}, 'SPD BK'), h('b', {}, 'AUTO')));
  const when = h('small', {}, 'HOLD'), wheels = h('div', { class: 'eye' }, h('div', { class: 'reel' }, h('b', {}, 'UP'), h('b', { class: 'pole' }), h('b', {}, 'DN')));
  const big = button('big', 'Landing gear', 't-big', h('span', { class: 'face gear' }, h('b', {}, 'GEAR'), wheels), h('span', { class: 'face chute' }, icon('M3 11a9 8 0 0 1 18 0M3 11l9 10 9-10M9 11l3 10 3-10M3 11q3-3 6 0q3-3 6 0q3-3 6 0'), h('b', {}, 'CHUTE')), h('span', { class: 'face brake' }, h('b', {}, 'BRAKE'), when), h('span', { class: 'face wait' }, h('b', {}, 'TOO EARLY'), h('small', {}, 'TAP AGAIN')));
  const pause = button('pause', 'Pause', 't-small', icon('M8 5v14M16 5v14')), view = button('view', 'Change the view', 't-small', icon('M3 9.5h3.5l2-3h7l2 3H21v9.5H3zM12 10.6a3.4 3.4 0 1 0 .01 0z')), pace = h('b', {}), clock = button('clock', 'Skip ahead', 't-small t-clock', icon('M4 6l7 6-7 6zM12.5 6l7 6-7 6z'), pace);
  const drums = [drum('NOSE'), drum('LEFT'), drum('RIGHT')], gears = h('div', { class: 't-drums', 'aria-hidden': 'true' }, drums), lamps = h('div', { class: 't-lamps', 'aria-hidden': 'true' }), glass = h('i', { class: 't-glass' });
  const el = h('div', { class: 'touch' }, deck, glass, look, zone, halo, stick, gears, lamps, lever, auto, big, pause, view, clock, say);
  root.prepend(el);                                             // below everything else in there: captions lie on the panel, pages on all of it

  // ------------------------------------------------------------------------------------------ what it shows
  let L = null, key = '', live = false, fresh = false, turned = !!settings?.invertStick, fitted = true, said = '', shown = 0, cells = [], names = [], places = 0, low = 0, over = false;
  let easedAt = -1, eased = false;                              // under the prompt "ease": since when nobody has been pulling, and whether that was long enough
  const on = {}, prompts = createPrompts((id, want) => { on[id] = want; speak(); });
  /** One word at a time, the most urgent first. */
  function speak() {
    const id = on.pull ? 'pull' : on.ease ? (eased ? 'nose' : 'ease') : on.nose ? 'nose' : on.left ? 'left' : on.right ? 'right' : on.steer ? 'steer' : '';
    if (id === said) return; said = id; const w = SAY[id] || null, way = w ? (turned && TURN[w[1]]) || w[1] : '';
    if (w) { setText(sayWord, turned && id === 'pull' ? 'Nose up' : w[0]); say.dataset.way = way; } setOn(say, 'on', !!w); for (const d in arrows) setOn(arrows[d], 'on', way === d || (id === 'steer' && (d === 'left' || d === 'right')));
  }
  /** "Ease off" is a word for a thumb that pulls. To one that has let go already it says nothing, and she balloons on: the next thing to do is a push. */
  function follow(t) {
    const pulls = input.touch.y * (turned ? -1 : 1) > LOOKS.pulls, was = eased;
    if (!on.ease || pulls || t < easedAt) { easedAt = on.ease && !pulls ? t : -1; eased = false; } else if (easedAt < 0) easedAt = t; else if (t - easedAt >= LOOKS.eased) eased = true;
    if (eased !== was) speak();
  }
  function paintPanel() { deck.replaceChildren(...(L?.panel ? [drawPanel(L, { turned, chute: fitted })] : [])); }

  /**
   * Lamps for what is broken. A large panel has one for each of them; on a small one the names are only painted, three in a row, and a malfunction lights a whole row, its own one if that is free.
   * Over the picture, and on a panel without that much room, there are only the lit ones.
   */
  function wireLamps() {
    const codes = Object.keys(LAMPS), R = L.chips, all = !!L.panel && R.w >= 170 && R.h >= 100, mini = !!L.panel && !all && R.w >= 84 && R.h >= 40;
    places = all ? codes.length : mini ? 3 : clamp(Math.floor((R.h + 4) / 28), 1, 4); lamps.classList.toggle('all', all); lamps.classList.toggle('mini', mini); if (mini) { lamps.style.height = `${Math.min(R.h, 94)}px`; lamps.style.setProperty('--tile', `${R.h < 56 ? 10.5 : 12}px`); } cells = []; names = [];
    for (let i = 0; i < places; i++) { cells.push(h('div', { class: 'cell' }, h('i', { class: 'lamp amber' }), h('span', {}, all ? LAMPS[codes[i]] : ''))); if (mini) names.push(h('div', { class: 'names' }, TILES.slice(3 * i, 3 * i + 3).map((n) => h('span', {}, n)))); }
    lamps.replaceChildren(...(mini ? cells.map((c, i) => h('div', { class: 'row' }, names[i], c)) : cells)); shown = -1;
  }
  function lightLamps(list) {
    const n = list ? list.length : 0; if (n === shown) return; shown = n; const codes = Object.keys(LAMPS), all = lamps.classList.contains('all'), mini = lamps.classList.contains('mini'), row = [];
    if (mini) for (const code of list || []) { const own = Math.floor(codes.indexOf(code) / 3), i = own >= 0 && !row[own] ? own : [0, 1, 2].find((k) => !row[k]); if (i !== undefined) row[i] = code; }
    for (let i = 0; i < places; i++) { const code = all ? codes[i] : mini ? row[i] : list?.[i], lit = all ? !!list?.includes(code) : !!code; if (!all) setText(cells[i].lastChild, lit ? LAMPS[code] || code : ''); setOn(cells[i], 'lit', lit); if (mini) setOn(names[i], 'off', lit); }
  }
  const reel = (e, n) => { if (e.__n !== n) { e.__n = n; e.style.transform = `translateY(${(-n * 100 / 3).toFixed(2)}%)`; } };

  function draw(v, info) {
    // the stick, and in the open air its base as well: it goes to the finger
    const S = hand.stick, r = S.r, open = L.mode === 'wide', gx = S.kx * r, gy = S.ky * r, held = S.on || S.slid;
    setOn(stick, 'held', held); setOn(halo, 'on', held && !open);
    if (open) shift(stick, held ? S.ox - L.stick.x : 0, held ? S.oy - L.stick.y : 0); else if (held) shift(halo, S.ox, S.oy);
    shift(grip, gx, gy); for (let i = 0; i < folds.length; i++) shift(folds[i], gx * LOOKS.boot[i], gy * LOOKS.boot[i]);
    setOn(stick, 'idle', !!v.autopilot);
    // the lever stands where the boards are told to be, the pointer where they are
    const V = hand.lever, way = V.way, wide = V.held ? V.at : v.speedbrakeCmd; shift(handle, 0, (1 - wide) * way); setOn(lever, 'isopen', (1 - wide) * way < LOOKS.word); setOn(lever, 'isshut', wide * way < LOOKS.word); shift(boards, 0, (1 - v.speedbrake) * way); setOn(lever, 'held', V.held); setOn(auto, 'lit', !!v.speedbrakeAuto);
    // the big one
    const B = hand.big, job = B.job; if (big.__job !== job) { big.__job = job; big.dataset.job = job; big.setAttribute('aria-label', job === 'gear' ? 'Landing gear' : job === 'chute' ? 'Drag chute' : 'Wheel brakes'); }
    const moving = v.gear === GEAR.TRANSIT || v.gear === GEAR.FAILED, down = v.gear === GEAR.DOWN;
    const full = B.pedal === 1; setText(when, B.ready || full ? 'HOLD' : LOOKS.brakeAt);      // before its time it says when that is. It may be held from there on: then the pedal is an easy one
    setOn(big, 'ready', job === 'gear' ? v.gear !== GEAR.UP || v.radAlt < LOOKS.readyFt * FT2M : job === 'chute' || B.ready || full); setOn(big, 'ask', job === 'gear' ? !!on.gear : job === 'chute' ? !!on.chute && !B.pulled : !!on.brake && !B.held);
    setOn(big, 'good', job === 'gear' ? down : job === 'chute' ? B.pulled || v.chute !== CHUTE.STOWED : full); setOn(big, 'held', B.held); setOn(big, 'wait', B.word); reel(wheels.firstChild, down ? 2 : moving ? 1 : 0);
    if (L.panel) for (let i = 0; i < 3; i++) reel(drums[i].lastChild.firstChild, down || v.gearPos > 0.94 + 0.02 * i ? 2 : moving ? 1 : 0);   // one after the other, as they do
    // the small ones
    const t = v.t - hand.hitAt < 0.16 ? hand.hit : ''; setOn(pause, 'held', t === 'pause'); setOn(view, 'held', t === 'view'); setOn(clock, 'held', t === 'clock'); setOn(auto, 'held', t === 'auto');
    if (clock.__there !== !!info.canSkip) { setOn(clock, 'there', !!info.canSkip); lane(); } const n = info.skipping ? Math.max(1, Math.round(info.rate || 1)) : 0; if (clock.__n !== n) { clock.__n = n; if (n) setText(pace, `${n}x`); setOn(clock, 'lit', n > 0); }
    lightLamps(v.failures); setOn(el, 'spare', info.device === 'pad' || info.device === 'keys');
  }

  // ------------------------------------------------------------------------------------------ fingers
  const off = [], listen = (t, type, fn, o) => { t.addEventListener(type, fn, o); off.push(() => t.removeEventListener(type, fn, o)); }, newest = { id: null, part: '', x: 0, y: 0 }, HELD = { stick: 1, lever: 1, big: 1, look: 1 };
  // Every finger that is on the glass, whatever it is on. One that rests where the stick will be when the flight begins or goes on has the stick from there: it cannot be asked to land once more.
  const down = []; for (let i = 0; i < 6; i++) down.push({ id: null, x: 0, y: 0 });
  const seek = (id) => { for (let i = 0; i < down.length; i++) if (down[i].id === id) return down[i]; return null; }, lifted = (id) => { const f = seek(id); if (f) f.id = null; }, bare = () => { for (let i = 0; i < down.length; i++) down[i].id = null; };
  listen(win, 'pointerdown', (e) => { if (e.pointerType === 'mouse') return; const f = seek(e.pointerId) || seek(null); if (f) { f.id = e.pointerId; f.x = e.clientX; f.y = e.clientY; } }, true);
  /** Only the stick, and it is neutral right there. All that rest there are known; which of them flies is told by the first that moves. A thumb that rests on a button has not pressed it. */
  function adopt() {
    const Z = L.stick.zone; for (let i = 0; i < down.length; i++) { const f = down[i]; if (f.id === null || hand.find(f.id) || !(f.x >= Z.x && f.x < Z.x + Z.w && f.y >= Z.y && f.y < Z.y + Z.h)) continue; hand.down(f.id, 'stick', f.x, f.y); try { el.setPointerCapture(f.id); } catch { /* not ours to have */ } }
  }
  listen(el, 'pointerdown', (e) => {
    if (!live || (e.pointerType === 'mouse' && e.button !== 0)) return; const part = e.target.closest?.('[data-part]')?.dataset.part; if (!part) return;
    newest.id = e.pointerId; newest.part = part; newest.x = e.clientX; newest.y = e.clientY; hand.down(e.pointerId, part, e.clientX, e.clientY);
    try { el.setPointerCapture(e.pointerId); } catch { /* it is gone already */ }   // wherever the finger slides to, it is ours
  });
  const gone = (e) => { lifted(e.pointerId); hand.up(e.pointerId); };
  /** Not lifted but taken away: the control centre, a call. Nobody has her then, and nobody knows it: a pause. A pull that slid over the edge of the glass is not that. */
  const taken = (id) => { lifted(id); if (!hand.take(id) || !live || over) return; hand.release(); act('pause'); };
  listen(win, 'pointermove', (e) => { const f = seek(e.pointerId); if (f) { f.x = e.clientX; f.y = e.clientY; } hand.move(e.pointerId, e.clientX, e.clientY); }, { capture: true, passive: true });
  listen(win, 'pointerup', gone, true); listen(win, 'pointercancel', (e) => taken(e.pointerId), true);
  listen(el, 'lostpointercapture', (e) => { if (e.target === el) hand.up(e.pointerId); });      // from the part it landed on to the whole of it is no loss
  // Safari: without this a long press selects, two quick taps zoom, and a click follows on whatever has come up under the finger meanwhile.
  // More fingers in the book than on the glass: one has gone without a word. Then only the newest counts, and what it holds it has again. A small button has done its work already.
  listen(el, 'touchstart', (e) => { if (e.cancelable) e.preventDefault(); if (hand.many > e.touches.length) { hand.release(); if (newest.id !== null && HELD[newest.part]) hand.down(newest.id, newest.part, newest.x, newest.y); } }, { passive: false });
  // The control centre and a call take fingers away without a word. When the glass says that it is empty, it is.
  const empty = (e) => { if (!e.touches || e.touches.length > 0) return; bare(); for (const f of hand.fingers) if (f.id !== null) { if (e.type === 'touchcancel') taken(f.id); else hand.up(f.id); } };
  listen(win, 'touchend', empty, true); listen(win, 'touchcancel', empty, true);
  for (const type of ['contextmenu', 'gesturestart', 'dblclick', 'selectstart']) listen(el, type, (e) => e.preventDefault());
  // A finger that came to the stick from a page began on something that scrolls, and the browser would take it away for that. It goes on telling only what it landed on, even when that has left the page.
  // Only while the controls are in the picture: a list elsewhere need not ask us first.
  const keep = (e) => { if (live && e.cancelable) e.preventDefault(); }; let keeps = false;
  listen(win, 'touchstart', (e) => { if (keeps && !live) e.target.addEventListener('touchmove', keep, { passive: false }); }, { capture: true, passive: true });
  function hang(want) { if (want === keeps) return; keeps = want; if (want) win.addEventListener('touchmove', keep, { passive: false }); else win.removeEventListener('touchmove', keep, { passive: false }); }
  const leave = () => { bare(); hand.release(); }; listen(win, 'blur', leave); listen(win, 'pagehide', leave); listen(doc, 'visibilitychange', () => { if (doc.hidden) leave(); });

  /** The instructor's lane: the top of the field, as wide as the map leaves it, and in the middle unless that would make it a slit. In a window without a deck it begins to the right of the clock, while there is one. */
  function lane() {
    const F = L.field, M = L.map, C = L.corners, corner = M.y < F.y + 90 && M.x > L.w / 2, half = Math.min(F.w / 2, corner ? M.x - 8 - L.w / 2 : 1e4), wide = half >= 130, x = wide ? L.w / 2 - half : F.x, end = wide ? L.w / 2 + half : M.x - 8;
    const from = L.panel || !clock.__there ? x : Math.max(x, C.x + 3 * C.size + 2 * C.gap + 8); root.style.setProperty('--lane-x', `${from}px`); root.style.setProperty('--lane-w', `${end - from}px`);
  }

  return {
    el, hand,
    setLayout(layout) {
      const now = JSON.stringify(layout); if (now === key) return; key = now;       // the page says "resize" for less than that, and under a thumb
      L = layout; hand.setLayout(L); el.dataset.mode = L.mode; el.classList.toggle('small', L.small); el.classList.toggle('lefty', L.lefty); if (L.mode === 'desk') { setOn(el, 'seen', false); paintPanel(); return; }
      const S = L.stick, B = L.action, C = L.corners, V = L.lever, M = L.map, put = (n, v) => root.style.setProperty(n, `${v}px`);
      put('--stick-x', S.x); put('--stick-y', S.y); put('--stick-r', S.r); put('--lever-x', V.x + V.w / 2); put('--lever-y', V.y + LEVER_GRIP / 2); put('--lever-way', V.h - LEVER_GRIP); put('--tiles-x', L.chips.x + L.chips.w / 2); put('--tiles-y', L.chips.y + L.chips.h / 2);   // for the thumb in flight.js that shows how, and its sign
      lane();
      at(look, 0, L.view.y, L.view.w, L.view.h); at(zone, S.zone.x, S.zone.y, S.zone.w, S.zone.h); at(stick, S.x, S.y, 0, 0); shift(stick, 0, 0); at(lever, V.x, V.y, V.w, V.h); at(auto, L.auto.x, L.auto.y, L.auto.w, L.auto.h); at(big, B.x - B.r, B.y - B.r, 2 * B.r, 2 * B.r);
      [pause, view, clock].forEach((b, i) => at(b, C.x + i * (C.size + C.gap), C.y, C.size, C.size));
      const P = L.panel && plates(L).stick, rb = ringOf(L); if (L.panel) at(deck, 0, L.panel.y, L.w, L.panel.h); stick.style.setProperty('--r', `${S.r}px`); stick.style.setProperty('--rb', `${rb}px`); halo.style.setProperty('--r', `${S.r}px`);
      big.style.setProperty('--r', `${B.r}px`); at(lamps, L.chips.x, L.chips.y, L.chips.w, L.chips.h);
      // the word stands above the ring and what is written there, inside the zone, and never past the edge of the glass
      const half = Math.min(L.w - S.x, S.x) - (P ? 3 : 8), top = P ? Math.max(P.y + 5, S.y - rb - (L.small ? 47 : 63)) : Math.max(S.zone.y + 2, S.y - S.r - (L.small ? 44 : 60)); at(say, S.x - half, top, 2 * half, 32); put('--sign-y', top + 16);
      el.classList.toggle('tight', !!P && top + (L.small ? 28 : 32) > S.y - rb - 17);        // no room for both: the word hides what is engraved there
      const col = L.lefty ? V.x + V.w + 10 : 0, cw = (L.lefty ? L.w - 5 : V.x - 10) - col, room = B.y - B.r - 8 - S.zone.y, has = !!L.panel && !(L.chips.x < col + cw && L.chips.x + L.chips.w > col) && room >= 62;
      setOn(gears, 'there', has); setOn(gears, 'row', cw < 100); if (has) at(gears, col + (L.lefty ? 0 : 5), S.zone.y + (cw < 100 ? 0 : 14), cw - 5, cw < 100 ? Math.min(room, 104) : 78);
      setOn(glass, 'there', !!L.panel && M.y >= L.panel.y); at(glass, M.x, M.y, M.w, M.h);
      // the scale of the lever: every eighth on the side of the pointer, and what the ends are called on the other
      const w = V.w, hh = V.h, y0 = LEVER_GRIP / 2, len = hh - LEVER_GRIP, k = L.lefty ? -1 : 1, marks = [], side = (t, y) => s('text', { transform: `translate(${w / 2 + k * 15} ${y}) rotate(90)`, 'text-anchor': 'middle', class: `eng ${t}`, 'font-size': 9, dy: 3 }, t);
      for (let i = 0; i <= 8; i++) { const y = y0 + len * i / 8, a = i % 4 === 0 ? 9 : i % 2 === 0 ? 6 : 3.5; if (len > 70 || i % 2 === 0) marks.push(`M${w / 2 - k * 9} ${y}h${-k * a}`); }
      scale.replaceChildren(s('svg', { viewBox: `0 0 ${w} ${hh}`, width: w, height: hh }, s('path', { d: marks.join(''), class: 'ticks' }), side('OPEN', 17), side('SHUT', hh - 17)));
      wireLamps(); paintPanel(); said = null; speak();
    },
    show(want, sunk = -1) {
      const seen = want || fresh || sunk >= 0; fresh = false; setOn(el, 'sinks', sunk >= 0); if (sunk >= 0 || el.__y) shift(el, 0, Math.max(0, sunk)); if (want !== live) { live = want; setOn(el, 'live', live); if (live) adopt(); else hand.release(); } setOn(el, 'seen', seen); hang(seen);
    },
    update(v, info) {
      if (!L || L.mode === 'desk' || info.replay) return; over = v.phase === PHASE.STOPPED || v.phase === PHASE.CRASHED; setOn(look, 'off', over);   // the run is over: a finger on the picture calls the result, that is game/input.js
      if (over && info.outside && !live) return; fresh = true;                                               // seen from outside after wheels stop, the picture has the whole window
      const c = info.chute !== false, k = !!settings?.invertStick; if (c !== fitted || k !== turned) { fitted = c; turned = k; paintPanel(); said = null; speak(); }
      const sun = Math.round((info.low || 0) * 20) / 20; if (sun !== low) { low = sun; el.style.setProperty('--low', sun); }
      hand.update(v, fitted, info.skipping ? info.rate || 1 : 1); prompts.update(v, info, settings?.hints !== false); follow(v.t); draw(v, info);
    },
    release() { hand.release(); },
    dispose() { hand.release(); hang(false); for (const f of off) f(); el.remove(); },
  };
}
