/* The interface: screens, panels, what lies over the picture in flight, notices, and everything about keys and fingers on them. DOM only; it never touches the canvas or the sim.
   The rules for all of it are in docs/INTERFACE.md, the parts it is made of in kit.js, one file per screen.

   At any time there is one screen (menu, pause, landing, crash, replay) or none, and at most one panel over it (missions, more, free, records, help, settings, points).
   A panel takes the place of the one before it, and Close, Esc and B lead back to the screen. A toast goes when a panel opens.

   const ui = createUI(document.getElementById('ui'), {
     progress,                       // createProgress(); one is made when missing
     look(mission),                  // show the place of this mission, from this start: it has just been chosen on the map, or the map has come up with it. Free flight: with every value that is changed
     fly(mission),                   // a full object (MISSIONS entry, daily, createFreeFlight(), or one of them from another start)
     restart(), resume(), quit(),    // from pause, landing, crash. quit = back to the map: answer with ui.show('menu', {mission})
     seek(fraction),                 // the tape of the replay was touched
     replay(), exitReplay(),         // exitReplay: answer with ui.reopen()
     savePicture(), view(), playPause(),   // optional: the buttons of the replay for a picture, the next camera and the clock
     precious(),                     // optional: true while the paused run is one that nobody wants to lose by a slip. The buttons that would throw it away ask once then
     autoland({quiet}), canAutoland(),   // optional: with thumbs the pause panel offers to let the computer land while canAutoland() says so. An answer that is a text is a question, the next press says yes
     recordsExpire(),                // optional: true when this browser deletes the records of a page that is not visited for a week
     setting(key, value),            // already saved in progress.settings; apply it live
     sound(name),                    // 'move','ok','back','tick','toggle','no','master'
     reload(),                       // optional
     screen(name|null),              // another screen is up, for camera and audio
   });
   ui.boot(fraction)                 // the skeleton in index.html; 1 takes it away
   ui.loading({title} | null, fraction)   // the same between map and cockpit; the caller handles the keys meanwhile
   ui.show('menu' {mission} | 'pause' {mission, reason?: why it paused by itself} | 'landing' | 'crash' {...} | 'replay' {camera, paused, at: 0..1, mark: 0..1|null (touchdown), marks?: [{at: 0..1, label}]})
     landing and crash = {mission, card: scoreRun(...), news: progress.recordRun(...)}. replay: paused = the button starts it again
   ui.hide()                         // back to flying
   ui.reopen()                       // the last landing or crash once more
   ui.setMap({view: MapView|null, tone: 'light'|'dark'|null, ready})   // game/mapview.js. Whenever one of them changes; what is left out stays. ready = false: there is no picture of it yet
   ui.room() -> {free, keep, name, plate, fold} | null   // for frameRoute(): where the way may go {x0,y0,x1,y1}, the boxes nothing may cover, which of them is the mission's name (null while a panel covers it), the
                                     // size of a plate {w,h}, the crease of the phone as a box without width (or null). The same object until something has moved, so it can be compared in every frame. null when the map is not up
   ui.gap() -> {x0,y0,x1,y1} | null  // the largest part of the window that landing, crash or replay leave free, CSS px. The same object until something has moved
   ui.plan('landing' | 'crash', data) -> {w, h, gap, beside, words: [{x0,y0,x1,y1, large}], buttons: [box]}   // where things are on that page, whether it is up already or not, for the picture behind it: gap without the
                                     // panel, beside = what the panel beside it leaves (null: there is none); a line of words, a number or a star each, large = it needs less contrast. The same object until something has moved
   ui.setGround({tone: 'dark'|'light', fill: 'ink'|'track'})   // what the picture behind that page is like: dark = white words; track = buttons on it need the lighter fill
   ui.setFlightOverlay(viewState, info), ui.resetFlight(), ui.caption(text, speaker), ui.hint(text|null, {hold, urgent}), ui.annunciate(code), ui.toast(text, {hold, below: the data of a landing whose page is not up yet: under the shuttle in its picture, done: called when its time is over and nothing has cut it short}) -> s that it stays
   ui.onKey(event) -> consumed       // give it every keydown first; when it says true, stop. ui.nav('up'|'down'|'left'|'right'|'ok'|'back'|'restart') for the gamepad
   ui.notice('webgl'|'context'|'error'|null, detail)
   ui.picture(url) -> shown          // a blob: URL over the replay, for hosts in which a page may not save files. The interface owns the URL and revokes it
   ui.setLayout(layout)              // shared/layout.js. From then on everything is laid out for that window; one of another shape gets its screens anew
   Reading: ui.screen, ui.panel (names or null), ui.blocking (a screen has the keys)
*/
import { h } from './dom.js';
import { createFlight } from './flight.js';
import { menuScreen, morePanel, nameLines, plateSize } from './menu.js';
import { missionsPanel } from './missions.js';
import { crashScreen, landingScreen, pointsPanel } from './landing.js';
import { pauseScreen } from './pause.js';
import { settingsPanel } from './settings.js';
import { freePanel } from './free.js';
import { recordsPanel } from './records.js';
import { helpPanel } from './help.js';
import { replayScreen } from './replay.js';
import { noticeScreen, pictureScreen, saveNote, WEEK_NOTE, weekDue } from './notice.js';
import { adjust, arrange, SHOW_MORE } from './kit.js';
import { createHold, focusOn, moveFocus, tabFocus } from './nav.js';
import { largestGap, placeFor, GAP, GAP_HAND } from './gap.js';
import { fitsWindow, isWide, scaleOf, shapeOf } from './shape.js';
import { missionAt, readAddress, writeAddress } from './address.js';
import { Taps, TAP } from './taps.js';
import { createProgress } from '../game/progress.js';
import { asWished, flownFrom, fullMission, missionById, MISSIONS, startOf, startsFor } from '../game/missions.js';
import { dateString } from '../game/daily.js';

const SCREENS = { menu: menuScreen, pause: pauseScreen, landing: landingScreen, crash: crashScreen, replay: replayScreen };
const PANELS = { missions: missionsPanel, more: morePanel, free: freePanel, records: recordsPanel, help: helpPanel, settings: settingsPanel, points: pointsPanel };
const SHARED = new Set(['missions', 'more', 'free', 'records', 'help', 'settings']);   // panels that have an address: the others belong to one flight
const BESIDE_MAP = new Set(['missions', 'free']);                                      // panels beside which the map shows a way, in what is left of the window
const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
// What the hands were doing when a screen came up was meant for the shuttle, or for the screen before.
const GUARD_MS = 260;           // the letters that mean something else in the air (all but R), and Enter on a notice: too early to be an answer to this screen
const READ_MS = 750;            // Enter, Space, A after a landing or a crash: whoever hammers them during the rollout would never see it
const BACK_MS = 350;            // Esc, Backspace, B: a slip here would throw the whole screen away
const DOUBLE_MS = 300;          // the second half of a double click
const LIFT_MS = 650;            // a finger on a screen that came by itself, over the stick and the big button: they were still being pressed a moment ago
/** Keys that belong to the browser or to the machine: volume, media, back and forward, the context menu. */
export const FOREIGN = /^(?:F\d+$|Browser|Audio|Volume|Media|Launch|ContextMenu)/;
const RELOAD_AFTER = 5;         // s without a picture before a reload is offered: the driver usually comes back by itself, and then nothing is lost
const TELL_AFTER = 0.7;         // s before something is said on a screen that has just come up
const LOOK_AFTER = 0.25;        // s after the last change in free flight before the map is asked for it: a slider goes through a hundred values on its way
const APART = 8;                // px between a toast on the map and whatever stands beside it
const SLIMMER = ['', '2.6rem', '2rem', '1.6rem'];      // how wide it may be at most: as in the style sheet, and less where there is no room for that

export function createUI(root, actions = {}) {
  const doc = document, handled = new WeakSet();
  let progress = actions.progress || createProgress(), bootEl = doc.getElementById('boot'), loadEl = null, layout = null, shape = 'desk';
  let base = null, over = null;                     // {name, data, made}: the screen; {name, made, tab, from: the button that opened it}: the panel over it
  let chosen = null, tryout = null, following = null, wanted = readAddress();   // the mission on the map; free flight while its panel is open; the one that "Next mission" asks for; what the address asks for
  let result = null;                                // the last landing or crash, for the way back from the replay
  let noticeEl = null, noticeKind = null, reloadTimer = 0, picture = null, telling = 0, looking = 0, toastTimer = 0, below = null, resizing = 0;
  let openedAt = 0, opened = 0, came = false, clicked = 0, watching = 0;      // see "input". came: this screen has come up by itself, and nothing has been opened on it since
  let finger = false, fingerOn = 0, fingerAt = 0;   // the last thing that came down was a finger; on which screen, and when
  const taps = new Taps(); let tapping = false, tappedAt = -TAP.late;           // a tap beside a finger that rests is pressed here, see taps.js; and when that was
  const pressed = new Set(), told = new Set(), dismissed = new Set();           // arrow keys that went down since this screen came up; what has been said in this sitting; notices that were sent away
  const map = { view: null, tone: null, ready: false }, ground = { tone: 'dark', fill: 'track' };
  let seenRoom = null, seenGap = null, planned = null, measured = false;        // where things are, until something moves
  let middle = -1, laid = -1;                       // which line of the page in the panel is in its middle, -1 as long as nobody has turned it; and where reading() has put that page
  root.classList.add('ui');
  const stage = h('div', { class: 'stage' }), drawer = h('div', { class: 'drawer' }), front = h('div', { class: 'front' }, stage, drawer), toasts = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });

  const ctx = {
    get progress() { return progress; }, device: 'keys', map, ground, get today() { return dateString(new Date()); }, flown: '',      // device: what was touched last. flown: what she was flown with
    get layout() { return layout; }, get shape() { return shape; }, get hands() { return shape !== 'desk'; }, get wide() { return isWide(shape); },
    can: (name) => typeof actions[name] === 'function', ask: (name, ...a) => actions[name]?.(...a),
    calm: () => { const v = progress.settings.reducedMotion; return v === 'on' || (v !== 'off' && matchMedia('(prefers-reduced-motion: reduce)').matches); },
    sound: (n) => { actions.sound?.(n); }, toast: (t, o) => ui.toast(t, o),
    setting: (k, v) => { const x = progress.setSetting(k, v); applySettings(); actions.setting?.(k, x === undefined ? v : x); },
    setNight: (n) => root.style.setProperty('--night', n),
    /** The mission on the map, begun where Fly would begin it. */
    get mission() { return tryout || chosen; },
    /** What it still takes to open it: {stars, flights}, or null. */
    lockOf: (m) => { const x = fullMission(m); return x.group === 'daily' || x.group === 'free' ? null : progress.lock(x.id); },
    /** Another mission. It begins where the player likes to begin, when that counts there. */
    choose: (m) => { ctx.sound('ok'); put(todays(wished(m))); },
    /** The same one from another start. One that counts is remembered for all missions. */
    begin: (id) => { const m = chosen, at = startsFor(m).find((x) => x.id === id); if (!at) return; ctx.sound('ok'); if (at.counts && startOf(wished(m)) !== id) ctx.setting('from', at.own ? 'own' : id); put(flownFrom(m, id)); },
    /** Free flight with these values. It is on the map as long as its panel is open. */
    preview: (m) => { tryout = m; clearTimeout(looking); base.made.update(); moved(); looking = setTimeout(shown, LOOK_AFTER * 1000); },
    /** What is on the map. */
    fly: () => { chosen = todays(chosen); ctx.sound('ok'); actions.fly?.(ctx.mission); },
    act: (name, ...rest) => { if (name !== 'seek') ctx.sound(name === 'quit' ? 'back' : 'ok'); actions[name]?.(...rest); },
    /** Back to the map, with this mission on it. */
    toMap: (m) => { following = m && wished(m); ctx.act('quit'); },
    /** Back to the map, with the list of missions open at the place of the one that was flown. */
    toMissions: () => { wanted = { panel: 'missions' }; ctx.act('quit'); },
    open: (name, o) => { ctx.sound('ok'); open(name, o); }, close: () => { ctx.sound('back'); close(); },
    turned: (tab) => { ctx.sound('ok'); over.tab = tab; middle = laid = -1; tell(); },
    moved,
  };
  const flight = createFlight(root, ctx); let day = ctx.today;
  root.append(front, toasts);

  // ------------------------------------------------------------------------------------------ the map
  const wished = (m) => asWished(m, progress.settings.from);
  /** The daily mission is the one of today, also on a page that was left open over midnight. Any other mission is itself. */
  const todays = (m) => { const x = fullMission(m); return x?.group === 'daily' && x.date !== ctx.today ? missionAt({ mission: 'daily', start: startOf(m) }, progress.settings.from, ctx.today) : m; };
  function put(m) { chosen = m; shown(); }
  /** The map shows something else now: its name, its marks, the address, and the place itself. */
  function shown() { clearTimeout(looking); base?.made.update?.(); moved(); tell(); actions.look?.(ctx.mission); }
  function tell() {
    if (!chosen) return; const m = fullMission(chosen), panel = over && base.name === 'menu' && SHARED.has(over.name);      // the pages of a pause belong to that flight
    writeAddress({ mission: m.group === 'daily' ? 'daily' : m.id, start: startsFor(m).length ? startOf(chosen) : '', panel: panel && over.name, tab: panel && over.tab });
  }

  // ------------------------------------------------------------------------------------------ screens and panels
  function mount(name, data) {
    unmount(); base = { name, data, made: SCREENS[name](ctx, data) }; stage.replaceChildren(base.made.el); const { loose } = base.made;
    root.dataset.screen = name; root.classList.toggle('carded', !loose); flight.show(!!loose); moved(); fresh(); came = name === 'landing' || name === 'crash' || !!base.made.sudden; base.made.fit?.(); if (base.made.focus) focusOn(base.made.focus); base.made.shown?.();
  }
  function unmount() { shut(); tryout = null; clearTimeout(looking); base?.made.dispose?.(); base = null; }
  function open(name, { tab, from = spot() } = {}) {
    if (!base || base.made.loose) return; const was = over?.from; shut(); ui.toast('');      // one thing at a time: it would lie on the rows
    const made = PANELS[name](ctx, { tab, screen: base }); over = { name, made, tab: made.tab, from: was || from }; middle = laid = -1;
    drawer.replaceChildren(made.el); root.dataset.panel = name; base.made.el.inert = !ctx.wide || base.name === 'pause' || name === 'more'; settle();      // pause is a panel itself, and lies behind this one; the four rows of the menu lie on marks and buttons of the map
    if (name === 'free') shown(); if (made.focus) focusOn(made.focus);      // nobody has touched a knob yet: its map at once
  }
  function shut() { if (!over) return; over.made.dispose?.(); over = null; drawer.replaceChildren(); delete root.dataset.panel; if (base) base.made.el.inert = false; }
  function close() {
    if (!over) return; const { from } = over, back = tryout; shut(); tryout = null; base.made.update?.(); settle(); if (back) shown();      // update: a setting may have opened the mission on the map
    focusOn(find(from) || base.made.focus);
  }
  function settle() { moved(); fresh(); came = false; tell(); place(); }
  /** Which button of the screen had the focus: by its words, because the screen may have been made anew in the meantime. */
  const wordsOf = (b) => b.getAttribute('aria-label') || b.textContent, spot = () => { const b = doc.activeElement; return b && base?.made.el.contains(b) ? wordsOf(b) : ''; };
  const find = (words) => words && [...base.made.el.querySelectorAll('button')].find((b) => wordsOf(b) === words);
  /** The phone was turned, opened or folded: the same screen and panel once more, laid out for the window they are in now. The picture that lies on them stays: a phone is turned to look at one. */
  function deal() {
    if (!base) return; const { name, data } = base, at = over && { name: over.name, tab: over.tab, from: over.from }, back = at && reading(), was = at ? '' : spot();
    mount(name, data);
    if (at) { open(at.name, at); back(); } else if (find(was)) focusOn(find(was)); if (picture) focusOn(picture.close); place();
  }
  const stops = () => [...drawer.querySelectorAll('button, input')], further = () => stops().find((b) => b.textContent === SHOW_MORE), linesOf = (page) => [...page.querySelectorAll('.set, .row, .goal, .fact')];
  /** The page of the panel was turned: which line is in the middle now? In a window that has just got another size this cannot be measured any more, and the place that reading() has given the page is no news. */
  function onScroll() {
    const page = drawer.querySelector('.panel-body'), [w, h] = size(); if (!page || page.scrollTop === laid || (layout && (layout.w !== w || layout.h !== h))) return;
    const { y0, y1 } = boxOf(page); laid = -1; middle = page.scrollTop > 0 ? linesOf(page).findLastIndex((l) => boxOf(l).y0 <= (y0 + y1) / 2) : -1;
  }
  /** Where the player is in the page of a panel. Returns what leads back there once the panel has been made anew: the whole list if he has seen it, the same focus, and the same line in the middle. */
  function reading() {
    const all = !further(), i = stops().indexOf(doc.activeElement), n = middle;
    return () => { if (all) further()?.click(); if (i >= 0) stops()[i]?.focus({ preventScroll: true }); if (n >= 0) { drawer.querySelectorAll('.choice').forEach(arrange); linesOf(drawer)[n]?.scrollIntoView({ block: 'center' }); middle = n; laid = drawer.querySelector('.panel-body').scrollTop; } };
  }
  /** A setting has been changed past its panel: the switch of the sound shows what is so. */
  function refresh() { if (over?.name !== 'settings') return; const i = stops().indexOf(doc.activeElement); over.made.el.refresh(); if (i >= 0) stops()[i]?.focus({ preventScroll: true }); }

  // ------------------------------------------------------------------------------------------ input
  function fresh() {
    openedAt = performance.now(); opened++; pressed.clear();
    cancelAnimationFrame(watching); if (hold.screen()) watching = requestAnimationFrame(watchStick);
  }
  /** Is the screen itself in front, with nothing over it that has to be answered first? */
  const inFront = () => !noticeEl && !picture;
  const early = (ms) => performance.now() - openedAt < ms;
  /** The run just ended under the player's hands: here, and on a notice, an early key was not meant for the screen. */
  const ended = () => inFront() && came && (base?.name === 'landing' || base?.name === 'crash'), sudden = () => !!noticeEl || ended();
  /** A finger counts from where it came down: not on the screen before, nor on the stick, nor in the moment in which this one appeared under it. */
  const slipped = (on = fingerOn, at = fingerAt) => on !== opened || at - openedAt < (sudden() || came ? LIFT_MS : DOUBLE_MS);
  const rootOf = () => noticeEl || picture?.el || (base ? front : null);
  const buttonOf = (el) => { const b = el?.closest?.('button'); return b && !b.disabled && rootOf()?.contains(b) ? b : null; };
  const onDown = (e) => {
    if (over?.name === 'more' && inFront() && !drawer.contains(e.target)) close();     // a short list of pages: a click beside it is an answer as well
    finger = e.pointerType === 'touch'; if (!finger) return; fingerOn = opened; fingerAt = performance.now(); if (e.isPrimary) tappedAt = -TAP.late; taps.down(e.pointerId, e.clientX, e.clientY, buttonOf(e.target), opened, fingerAt, e.isPrimary);
  };
  const onMove = (e) => { if (e.pointerType === 'touch') taps.move(e.pointerId, e.clientX, e.clientY); }, onLost = (e) => { taps.lost(e.pointerId); };
  const onUp = (e) => {
    if (e.pointerType !== 'touch' || !taps.count) return; const f = taps.up(e.pointerId, e.clientX, e.clientY, buttonOf(doc.elementFromPoint(e.clientX, e.clientY))); if (!f || slipped(f.screen, f.at)) return;
    tappedAt = performance.now(); tapping = true; try { f.on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: e.clientX, clientY: e.clientY })); } finally { tapping = false; }
  };
  /** 1 a stick or a d-pad is over, 0 all at rest, -1 there is no gamepad. */
  function stickOver() {
    let n = -1; try { for (const g of navigator.getGamepads?.() || []) if (g?.connected) { n = 0; if (Math.abs(g.axes[0]) > 0.5 || Math.abs(g.axes[1]) > 0.5 || g.buttons.some((b, i) => i > 11 && i < 16 && b.pressed)) return 1; } } catch { /* not allowed here */ }
    return n;
  }
  const hold = createHold(stickOver);
  function watchStick() { if (hold.look()) watching = requestAnimationFrame(watchStick); }
  // detail counts the clicks of a hand and is 0 when a key or a gamepad pressed the button.
  const onClick = (e) => {
    if (tapping) return; if (e.detail > 0 && performance.now() - tappedAt < TAP.late) { e.preventDefault(); e.stopPropagation(); return; }   // the browser has made a click of it after all
    if (e.detail === 1) clicked = opened; if (e.detail > 0 && (finger ? slipped() : clicked !== opened || early(DOUBLE_MS))) { e.preventDefault(); e.stopPropagation(); }
  };
  /** 'keys' | 'mouse' | 'pad' | 'touch'. The ring round the focus is for those who move it: keys and gamepad. */
  function setDevice(d) { root.classList.toggle('keyed', d === 'keys' || d === 'pad'); if (ctx.device === d) return; ctx.device = d; root.dataset.input = d; }
  /** A choice that has been made already: Enter there means the main button. */
  const spent = (el) => ['aria-checked', 'aria-current', 'aria-pressed', 'aria-selected'].some((a) => el.getAttribute(a) === 'true') && el.getAttribute('role') !== 'switch';
  const main = () => [...rootOf().querySelectorAll('.btn.primary')].find((b) => !b.hidden && !b.closest('[inert]') && getComputedStyle(b).visibility !== 'hidden');
  function ok_(space) {
    const r = rootOf(), at = doc.activeElement, el = at && r?.contains(at) ? at : null; if (!r) return false;
    if (sudden() && early(ended() ? READ_MS : GUARD_MS)) return true;
    if (el?.matches('input[type=range]')) return true;       // a slider has nothing to press, and the main button is somewhere else
    (el?.matches('button') && (space || !spent(el)) ? el : main() || el)?.click(); return true;
  }
  function back_() {
    if (noticeEl) return true; if (picture) { ctx.sound('back'); dropPicture(true); return true; } if (sudden() && early(BACK_MS)) return true;
    if (over) ctx.close(); else base?.made.back?.(); return !!base;
  }
  function arrow(dir, pad) {
    const r = rootOf(), el = doc.activeElement; if (!r) return false;
    if (r.contains(el) && adjust(el, dir)) return true;
    if (inFront() && over?.made.reads && scroll(dir)) return true;      // there is something to read before the next button
    if (moveFocus(r, dir, pad)) ctx.sound('move'); else if (inFront()) scroll(dir);
    return true;
  }
  /** Turn the page where there is one: it has to be readable without a mouse. False when it is at its end. */
  function scroll(dir) {
    const d = dir === 'down' ? 1 : dir === 'up' ? -1 : 0, box = d && drawer.querySelector('.panel-body'); if (!box) return false;
    const room = d > 0 ? box.scrollHeight - box.clientHeight - box.scrollTop : box.scrollTop; if (room < 2) return false;
    box.scrollBy({ top: d * 120, behavior: ctx.calm() ? 'auto' : 'smooth' }); return true;
  }

  // ------------------------------------------------------------------------------------------ where things are
  function moved() { seenRoom = planned = null; measured = false; }
  const size = () => [root.clientWidth || innerWidth, root.clientHeight || innerHeight];
  const boxOf = (el) => { const r = el.getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; }, seen = (el) => el.offsetWidth > 0 && getComputedStyle(el).visibility !== 'hidden';
  function room() {
    if (base?.name !== 'menu') return null; if (seenRoom) return seenRoom;
    const [W, H] = size(), side = ctx.wide && over && BESIDE_MAP.has(over.name) ? over.name : '', css = getComputedStyle(base.made.el), edge = (n) => parseFloat(css[`padding${n}`]) || 0;    // the clear edge of every screen is its padding
    const free = { x0: edge('Left'), y0: edge('Top'), x1: W - edge('Right'), y1: H - edge('Bottom') }, box = side && boxOf(over.made.el);
    if (side === 'missions') free.x0 = box.x1 + edge('Right'); else if (side) free.x1 = box.x0 - edge('Left');
    const keep = base.made.keep(side).map(boxOf), fold = shape === 'open' ? { x0: W / 2, y0: 0, x1: W / 2, y1: H } : shape === 'book' ? { x0: 0, y0: H / 2, x1: W, y1: H / 2 } : null;
    return (seenRoom = { free, keep, name: side ? null : keep[0], plate: plateSize(ctx.mission, shape, scaleOf(layout)), fold });
  }
  function gap() {
    if (!base?.made.boxes) return null; if (measured) return seenGap; if (over && !ctx.wide) return seenGap;     // nobody sees the picture behind a panel that covers it: it stays as it is
    const [W, H] = size(); measured = true; return (seenGap = largestGap(W, H, [...base.made.boxes(), ...(over ? [over.made.el] : [])].filter(seen).map(boxOf), ctx.hands ? GAP_HAND : GAP));
  }
  /** Where the letters of a line are, without the air above and below them. An icon, and a number as high as its box, are their own box. */
  function inkOf(el) {
    if (el.matches('.star, .digits')) return [{ ...boxOf(el), large: true }]; const { fontSize, fontWeight } = getComputedStyle(el), px = parseFloat(fontSize), large = px >= LARGE.px && fontWeight >= LARGE.weight, lines = doc.createRange(); lines.selectNodeContents(el);
    return [...lines.getClientRects()].filter((r) => r.width > 0).map((r) => { const y = (r.top + r.bottom) / 2; return { x0: r.left, y0: y - px * 0.42, x1: r.right, y1: y + px * 0.42, large }; });
  }
  function plan(name, data) {
    if (planned?.data === data) return planned; const up = base?.name === name && base.data === data, made = up ? base.made : SCREENS[name](ctx, data), [w, h_] = size(), layer = !up && h('div', { class: 'stage unseen', inert: '' }, made.el); if (layer) front.append(layer);
    const boxes = made.boxes().filter((el) => el.offsetWidth > 0).map(boxOf), words = made.words().flatMap(inkOf), buttons = made.buttons().map(boxOf); layer && layer.remove();
    return (planned = { data, w, h: h_, gap: largestGap(w, h_, boxes, ctx.hands ? GAP_HAND : GAP), beside: up && over && ctx.wide ? largestGap(w, h_, [boxOf(over.made.el)]) : null, words, buttons });
  }
  const again = () => { base?.made.fit?.(); over?.made.fit?.(); flight.fit(); moved(); place(); };
  const onResize = () => { fit(); clearTimeout(resizing); resizing = setTimeout(again, 120); };
  /** Somebody has changed the address by hand, or pasted another one: the map shows what it names. What the interface writes there itself makes no such event. */
  const onAddress = () => { if (base?.name === 'menu') { wanted = readAddress(); ui.show('menu'); } };
  /** The page is looked at again: it may have been left open since yesterday. */
  const onReturn = () => { if (doc.hidden || day === ctx.today) return; day = ctx.today; if (base?.name === 'menu') { chosen = todays(chosen); deal(); shown(); } };
  /** A phone may say "resize" before it has the new size, and a safe area changes without a word. */
  const sized = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (ctx.hands) onResize(); }) : null; sized?.observe(stage);

  // ------------------------------------------------------------------------------------------ housekeeping
  function applySettings() { root.classList.toggle('calm', ctx.calm()); }
  const release = (url) => { try { URL.revokeObjectURL(url); } catch { /* it was no blob */ } };
  function dropPicture(back) { if (!picture) return; const p = picture; picture = null; p.el.remove(); release(p.url); if (back) { fresh(); if (base?.made.focus) focusOn(base.made.focus); } }
  function fit() {
    const want = fitsWindow(...size(), ctx.hands) || dismissed.has('small') ? null : 'small';
    if ((!noticeKind || noticeKind === 'small') && want !== noticeKind) ui.notice(want);
  }
  /** What has to be known about the records, said on the map, where there is room for it: that they cannot be kept, once in a sitting, and what Safari does to them, once at all. */
  function mention() {
    clearTimeout(telling); if (base?.name !== 'menu') return; const { made } = base, note = saveNote(progress, told), week = !note && weekDue(ctx); if (!note && !week) return;
    telling = setTimeout(() => {
      if (base?.made !== made) return; if (over || toasts.childElementCount) { mention(); return; }     // one thing after the other
      ui.toast(note ? note.text : WEEK_NOTE, { done: () => { if (note) told.add(note.id); else progress.markSeen('week'); } }); if (week && !place()) ui.toast('');      // it can wait for a map with room for it
    }, TELL_AFTER * 1000);
  }
  /** On the map a toast covers neither the name nor a button nor a start; false when there is no such place for it. Before the page of a landing is up it stands where its words will be. Everywhere else, and on a panel that covers the map, it has its place in the style sheet. */
  function place() {
    const put = (s) => Object.assign(toasts.style, { left: '', top: '', bottom: '', translate: '', maxWidth: '', ...s }), up = toasts.childElementCount > 0, at = up && (!over || ctx.wide) && room(), gap = up && !base && below && plan('landing', below).gap; put(gap ? { top: `${gap.y1}px` } : {}); if (!at) return true;
    const others = [...at.keep, ...[...base.made.el.querySelectorAll('.mark, .plate'), ...(over ? [over.made.el] : [])].filter(seen).map(boxOf), ...(at.fold ? [at.fold] : [])];
    for (const maxWidth of SLIMMER) {
      put({ maxWidth }); const { x0, y0, x1, y1 } = boxOf(toasts), p = placeFor(x1 - x0, y1 - y0, at.free, others, APART);
      if (p) { put({ maxWidth, left: `${p.x}px`, top: `${p.y}px`, bottom: 'auto', translate: 'none' }); return true; }
    }
    put(); return false;
  }
  const onMouse = (e) => { if (!base) return; if (e.pointerType === 'touch') { if (ctx.hands) setDevice('touch'); } else if (e.movementX || e.movementY || e.type === 'pointerdown') setDevice('mouse'); };

  const ui = {
    get screen() { return base?.name || null; }, get panel() { return over?.name || null; }, get blocking() { return !!(noticeEl || picture || (base && !base.made.loose)); },
    get progress() { return progress; }, set progress(p) { progress = p; applySettings(); },
    show(name, data = {}) {
      if (!SCREENS[name]) return false;
      if (name === 'replay' && base?.name === 'replay') { Object.assign(base.data, data); base.made.update(data); return true; }
      dropPicture(); ui.toast(''); if (name === 'landing' || name === 'crash') result = { name, data };
      if (name !== 'menu') { clearTimeout(telling); mount(name, data); actions.screen?.(name); return true; }
      const at = wanted, m = typeof data.mission === 'string' ? missionById(data.mission) : data.mission; wanted = null;
      chosen = todays(following || (at && missionAt(at, progress.settings.from)) || (m && fullMission(m).group !== 'free' ? m : chosen || wished(missionById(progress.nextMission()) || MISSIONS[0]))); following = null;
      mount(name, data); if (at && SHARED.has(at.panel)) open(at.panel, { tab: at.tab }); if (!tryout) shown();      // free flight shows its own
      actions.screen?.(name); mention(); return true;
    },
    reopen() { if (result) { mount(result.name, result.data); came = false; actions.screen?.(result.name); } return !!result; },
    hide() { unmount(); dropPicture(); ui.toast(''); clearTimeout(telling); stage.replaceChildren(); root.classList.remove('carded'); delete root.dataset.screen; flight.show(true); if (root.contains(doc.activeElement)) doc.activeElement.blur(); tell(); actions.screen?.(null); },
    setMap(m) { Object.assign(map, m); if (base?.name === 'menu') { base.made.draw(); place(); } },
    setGround(g) { Object.assign(ground, g); base?.made.paint?.(ground); },
    room, gap, plan,
    boot(fraction) {
      if (!bootEl) return; const f = Math.max(0, Math.min(1, fraction || 0)); bootEl.querySelector('.bar i').style.transform = `scaleX(${f})`;
      if (f >= 1) { bootEl.remove(); bootEl = null; }
    },
    loading(what, fraction) {
      if (!what) { loadEl?.remove(); loadEl = null; return; }
      if (!loadEl) { loadEl = h('div', { class: 'loading', role: 'status' }, h('p', { class: 'name' }, nameLines(what.title)), h('div', { class: 'bar' }, h('i', {}))); root.append(loadEl); }
      loadEl.querySelector('.bar i').style.transform = `scaleX(${Math.max(0.03, Math.min(1, fraction || 0))})`;
    },
    caption: (t, who, o) => flight.caption(t, who, o), hint: (t, o) => flight.hint(t, o), annunciate: (c) => flight.annunciate(c),
    setFlightOverlay(state, info = EMPTY) { if (!base && info.device) { ctx.flown = info.device; if (ctx.device !== info.device) setDevice(info.device); } flight.update(state, info); }, resetFlight() { flight.reset(); },
    toast(text, o = {}) {
      clearTimeout(toastTimer); toasts.replaceChildren(); below = o.below; if (!text) return 0; const hold = o.hold || Math.min(8, 2.2 + text.length * 0.045);
      toasts.append(h('p', { class: 'toast' }, text)); place(); toastTimer = setTimeout(() => { ui.toast(''); o.done?.(); }, hold * 1000); return hold;
    },
    notice(kind, detail, late = false) {
      clearTimeout(reloadTimer); noticeEl?.remove(); noticeEl = null; noticeKind = kind || null;
      if (!kind) { const f = picture ? picture.close : over?.made.focus || base?.made.focus; if (f) focusOn(f); return; }
      noticeEl = noticeScreen(kind, { detail, hands: ctx.hands, wait: kind === 'context' && !late, kept: progress.persistent !== false, onReload: actions.reload, onDismiss: () => { dismissed.add(kind); ui.notice(null); } });
      root.append(noticeEl); ui.boot(1); fresh(); focusOn(noticeEl.querySelector('button'));
      if (kind === 'context' && !late) reloadTimer = setTimeout(() => ui.notice('context', detail, true), RELOAD_AFTER * 1000);
    },
    picture(url) {
      dropPicture(); if (!base || !url) { release(url); return false; }    // it came after the player had gone on: nobody wants it any more
      const el = pictureScreen(url, back_, ctx.hands); picture = { el, url, close: el.querySelector('button') };
      root.append(el); fresh(); focusOn(picture.close); return true;
    },
    setDevice,
    /**
     * Where things are on a screen that is touched (shared/layout.js). For the style sheets: data-layout = desk | wide | deck, data-shape = desk | hand | low | book | open
     * (shape.js), classes hands on anything but a desk, small, lefty, and in px the places that touch.css asks for: --field-y, --caption-x, -y, -w, -h.
     */
    setLayout(L) {
      const was = shape, page = doc.documentElement.style, rem = `${(100 * scaleOf(L)).toFixed(2)}px`; layout = L; shape = shapeOf(L);
      root.dataset.layout = L.mode; root.dataset.shape = shape; root.classList.toggle('hands', ctx.hands); root.classList.toggle('small', L.small && ctx.hands); root.classList.toggle('lefty', L.lefty && ctx.hands);
      root.classList.toggle('narrow', !ctx.hands && (L.w < NARROW.w || L.h < NARROW.h)); if (page.fontSize !== rem) page.fontSize = rem;
      root.style.setProperty('--field-y', `${L.field.y}px`); for (const n of ['x', 'y', 'w', 'h']) root.style.setProperty(`--caption-${n}`, `${L.caption[n]}px`);
      if (was === 'desk' && ctx.hands && ctx.device === 'keys') setDevice('touch');   // nobody has shown yet what he plays with, and there is no keyboard on it
      if (shape !== was) deal(); else if (ctx.hands) onResize();
      fit(); flight.fit(); moved();
    },
    nav(dir) {
      setDevice('pad'); if (!rootOf()) return false; const loose = base?.made.loose && inFront();
      if (dir === 'back') return back_(); if (dir === 'ok') return !loose && ok_();
      if (dir === 'restart') { const f = inFront() && !over && base?.made.keys?.KeyR; if (f) f(); return !!f; }
      if (loose || !['up', 'down', 'left', 'right'].includes(dir)) return false; return hold.stops(dir) || arrow(dir, true);
    },
    onKey(e) {
      if (handled.has(e)) return true;
      const r = rootOf(); if (!r || e.ctrlKey || e.metaKey || e.altKey) return false;
      if (e.type && e.type !== 'keydown') return ui.blocking;
      const c = e.code || e.key, eat = () => { handled.add(e); e.preventDefault?.(); return true; };
      if (c === 'KeyM') { queueMicrotask(refresh); return false; } if (FOREIGN.test(c)) return false;      // M is the game's: it has changed the setting by then
      setDevice('keys');
      const own = inFront() && !over && base?.made.keys?.[c];
      if (own) { if (!e.repeat && !(c !== 'KeyR' && sudden() && early(GUARD_MS))) own(); return eat(); }
      if (c === 'Escape') { if (!e.repeat) back_(); return eat(); }
      if (base?.made.loose && inFront() && c !== 'Tab' && c !== 'Backspace' && !((c === 'Enter' || c === 'NumpadEnter' || c === 'Space') && front.contains(doc.activeElement))) return false;      // the replay is watched with the keys of the game; whoever goes to its buttons with Tab presses them as anywhere else
      if (ARROWS[c]) { if (!e.repeat) pressed.add(c); if (pressed.has(c)) arrow(ARROWS[c]); return eat(); }
      if (c === 'Enter' || c === 'NumpadEnter' || c === 'Space') { if (!e.repeat) ok_(c === 'Space'); return eat(); }
      if (c === 'Tab') { tabFocus(r, e.shiftKey); return eat(); }
      if (c === 'Backspace') { if (!e.repeat) back_(); return eat(); }
      return eat();
    },
    dispose() {
      unmount(); dropPicture(); cancelAnimationFrame(watching); flight.dispose(); for (const t of [toastTimer, telling, looking, reloadTimer, resizing]) clearTimeout(t); sized?.disconnect();
      for (const [on, type, f, o] of LISTEN) on.removeEventListener(type, f, o);
      root.replaceChildren(); root.classList.remove('ui', 'carded', 'calm', 'keyed', 'hands', 'small', 'narrow', 'lefty', 'whole'); doc.documentElement.style.fontSize = '';
    },
  };
  const wake = () => {};        // Safari shows a button as pressed only on a page that listens for fingers
  const LISTEN = [
    [window, 'resize', onResize], [window, 'hashchange', onAddress], [window, 'focus', onReturn], [doc, 'visibilitychange', onReturn], [window, 'pointerdown', onDown, true], [window, 'pointermove', onMove, true], [window, 'pointerup', onUp, true], [window, 'pointercancel', onLost, true],
    [root, 'touchstart', wake, { passive: true }], [root, 'pointermove', onMouse, true], [root, 'pointerdown', onMouse, true], [root, 'click', onClick, true], [drawer, 'scroll', onScroll, true],
  ];
  for (const [on, type, f, o] of LISTEN) on.addEventListener(type, f, o);
  if (doc.fonts?.ready) doc.fonts.ready.then(again);      // the first screen may have been measured in the letters of the system
  root.dataset.input = 'keys'; applySettings();
  return ui;
}
const NARROW = { w: 1180, h: 700 };      // px: a desktop window below that has the sizes of an open phone after a landing
const EMPTY = Object.freeze({});
const LARGE = { px: 24, weight: 600 };   // from here on letters need a contrast of 3 only (docs/INTERFACE.md, 2)
