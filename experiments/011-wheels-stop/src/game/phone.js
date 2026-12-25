// What a phone asks of the page and a desk never does: sizes that come in a burst while it is folded, edges it keeps for itself, a screen that goes dark
// while nobody touches it, a browser that likes to zoom, and one that throws records away. All of it is looked for first and may be refused: the game also runs in a frame of another origin.
export const PHONE = {
  quiet: 0.14,      // s without another size after which a fold or a turn is over
  most: 0.6,        // s after which the picture follows all the same: somebody is dragging the edge of a window
  askAgain: 5, refusals: 3,   // s before a wake lock that was refused is asked for once more, and how many times in a row until that was the answer
  tapPx: 12, tapMs: 400,   // a finger that goes farther than this, or stays longer, has not tapped
};
const TOUCHED = '(hover: none) and (pointer: coarse)';

/** Is this a thing to be held in the hands: a finger, and nothing that hovers? ?touch=1 and ?touch=0 say so for a test. Everybody asks here, so that layout, picture and sound agree. */
export function handheld(win = globalThis, params = null) {
  try { const t = (params || new URLSearchParams(win.location?.search || '')).get('touch'); return t !== null ? t !== '0' : !!win.matchMedia?.(TOUCHED).matches; } catch { return false; }
}

/** Is this page inside another one? That one may forbid files, a wake lock and more, and some browsers say so and some do not. */
export const embedded = (win) => { try { return win.top !== win.self; } catch { return true; } };

/** Does this browser delete the records after seven days of use without a visit? A tab of Safari does. The Home Screen does not, and only Safari knows navigator.standalone. In another page it is not ours to say. */
export function recordsExpire(win, hands) {
  if (!hands || embedded(win)) return false;
  try { return (win.navigator || globalThis.navigator)?.standalone === false && !win.matchMedia?.('(display-mode: standalone)').matches; } catch { return false; }
}
/** Asks the browser once per page to keep the records. Safari decides for itself, Android listens to people who come back; either may say no, or not know the question. */
export function createKeeper(win) {
  let asked = false;
  return () => { if (asked) return; asked = true; try { (win.navigator || globalThis.navigator)?.storage?.persist?.()?.catch?.(() => {}); } catch { /* not here */ } };
}

/** Many calls, one answer when it is over: a new size costs the drawing buffer everything in it, and a phone being opened reports a dozen of them. */
export class Burst {
  constructor() { this.left = 0; this.age = 0; }
  get on() { return this.left > 0; }
  hit() { if (!this.on) this.age = 0; this.left = PHONE.quiet; }
  clear() { this.left = 0; }
  /** True once, when nothing has happened for a moment. */
  step(dt) { if (!this.on) return false; this.age += dt; this.left -= dt; if (this.left > 1e-9 && this.age < PHONE.most) return false; this.left = 0; return true; }
}

/** The safe area, from an element whose padding is made of env(): scripts cannot ask for it directly. now is one object, filled in place. */
export function createEdges(win, id = 'insets') {
  const now = { top: 0, right: 0, bottom: 0, left: 0 }; let style = null; const px = (v) => parseFloat(v) || 0;
  return {
    now,
    /** Look again. True when they are not what they were. */
    read() {
      if (!style) { const el = win.document.getElementById?.(id); style = (el && win.getComputedStyle?.(el)) || null; if (!style) return false; }
      const t = px(style.paddingTop), r = px(style.paddingRight), b = px(style.paddingBottom), l = px(style.paddingLeft);
      if (t === now.top && r === now.right && b === now.bottom && l === now.left) return false;
      now.top = t; now.right = r; now.bottom = b; now.left = l; return true;
    },
  };
}

/** Keeps the screen on. step(want, dt) every frame. The system takes the lock back whenever the page is hidden, so it is simply asked for again.
 *  A page around this one that forbids it does so every time, and each time costs a line in the console: then that was it, until somebody comes back to the page. */
export function createAwake(win) {
  const doc = win.document, nav = win.navigator || globalThis.navigator; let want = false, lock = null, asking = false, wait = 0, no = 0;
  const refused = (e) => { asking = false; wait = PHONE.askAgain; no = e?.name === 'NotAllowedError' && !doc.hidden && embedded(win) ? PHONE.refusals : no + 1; }, free = (l) => { try { l.release()?.catch?.(() => {}); } catch { /* gone already */ } };
  function got(l) { asking = false; no = 0; if (!want) { free(l); return; } lock = l; l.addEventListener?.('release', () => { if (lock === l) lock = null; }); }
  function ask() { asking = true; try { nav.wakeLock.request('screen').then(got, refused); } catch (e) { refused(e); } }
  doc.addEventListener?.('visibilitychange', () => { if (!doc.hidden) no = wait = 0; });
  return {
    get on() { return !!lock; },
    step(on, dt) {
      if (wait > 0) wait -= dt; want = on;
      if (!on) { if (lock) { const l = lock; lock = null; free(l); } return; }
      if (!lock && !asking && wait <= 0 && no < PHONE.refusals && !doc.hidden && nav?.wakeLock?.request) ask();
    },
  };
}

/** No zoom by pinch or double tap, no magnifying glass and no selection under a long finger, while on() says that fingers play. The rest is style: html.hands in index.html. */
export function guardPage(canvas, on, win) {
  const doc = win.document, stop = (e) => { if (on() && e.cancelable !== false) e.preventDefault(); }, hard = { passive: false }, off = [];
  const listen = (t, type) => { t.addEventListener(type, stop, hard); off.push(() => t.removeEventListener(type, stop, hard)); };
  for (const type of ['gesturestart', 'gesturechange', 'dblclick']) listen(doc, type);   // the first two are Safari's own
  listen(canvas, 'touchstart');                                                          // pointer events come all the same
  return () => { for (const f of off) f(); };
}
/** Everything that may mean another shape. On a phone "resize" alone is not enough: turned the other way round it keeps its size, half folded as well. on(): do fingers play here? A desk that is only zoomed has nothing to lay out. */
export function onNewShape(win, fn, on) {
  const hear = (t, type, f = fn) => { try { t?.addEventListener?.(type, f); } catch { /* not for a frame like this one */ } }, nav = win.navigator || globalThis.navigator;
  hear(win, 'resize'); hear(win, 'orientationchange'); hear(win.screen?.orientation, 'change'); hear(nav?.devicePosture, 'change'); hear(win.visualViewport, 'resize', () => { if (on()) fn(); });
  hear(win.matchMedia?.(TOUCHED), 'change');           // the pointer has become a finger, or a trackpad was docked
}
