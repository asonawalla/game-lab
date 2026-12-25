// Moving the focus with arrows, d-pad or stick: whatever is nearest in that direction, the way the eye would go.
const CAN = 'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"])';
const PART = '.tabs, .panel-body, .panel-foot, .acts'; // what belongs together: up and down stay inside as long as there is a next row

/** Everything that can have the focus and can be seen: what lies behind a panel is inert or invisible. */
function focusables(root) { return [...root.querySelectorAll(CAN)].filter((e) => (e.offsetParent !== null || e.getClientRects().length) && !e.closest('[inert]') && getComputedStyle(e).visibility !== 'hidden'); }

/** Is there somebody else's page around us? Asking may be forbidden, and then there is. */
const boxed = () => { try { return window.top !== window.self; } catch { return true; } };
let waiting = null;
/** The player has come into the frame. A moment later, because the click itself moves the focus as well; and not away from something he has just clicked. */
const entered = () => { drop(); setTimeout(() => { const el = waiting, at = document.activeElement; waiting = null; if (el?.isConnected && !at?.closest('.ui')) focusOn(el); }, 0); };
const drop = () => { removeEventListener('focus', entered); removeEventListener('pointerdown', entered, true); };
/**
 * hand: the player asked for it with a gamepad. Otherwise a game inside another page leaves the focus where it is while somebody works in that page: element.focus()
 * would pull it into the frame, and the words he types with it. It is made up for as soon as he comes in.
 */
export function focusOn(el, hand = false) {
  if (!el) return;
  if (!hand && boxed() && !document.hasFocus()) { if (!waiting) { addEventListener('focus', entered); addEventListener('pointerdown', entered, true); } waiting = el; return; }
  if (waiting) { waiting = null; drop(); }
  el.focus({ preventScroll: true });
  if (el.closest('.panel-body')) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** Do two boxes stand in one row? When they share more than half the height of the lower one. */
const sameRow = (a, b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5 * Math.min(a.bottom - a.top, b.bottom - b.top);
const gap = (a, b) => Math.max(0, b.left - a.right, a.left - b.right);
const skew = (a, b) => Math.abs((b.left + b.right) - (a.left + a.right));

/**
 * Up and down: first the nearest row, then in it whatever is nearest to the side. In the same part of the page if there is one, else in the column of that
 * part, else anywhere. boxes = [{left, right, top, bottom, part}], part = {left, right}. Pure. Returns an index, -1 = nothing there.
 */
export function pickRow(boxes, from, down) {
  const a = boxes[from], beyond = (b) => b !== a && !sameRow(a, b) && (down ? b.top + b.bottom > a.top + a.bottom : b.top + b.bottom < a.top + a.bottom);
  for (const near of [(b) => b.part === a.part, (b) => gap(a.part, b) === 0, () => true]) {
    let first = null, best = -1;
    for (const b of boxes) if (beyond(b) && near(b) && (!first || (down ? b.top < first.top : b.bottom > first.bottom))) first = b;
    if (!first) continue;
    boxes.forEach((b, i) => {
      if (!(b === first || (beyond(b) && near(b) && sameRow(first, b)))) return;
      const c = boxes[best]; if (!c || gap(a, b) < gap(a, c) || (gap(a, b) === gap(a, c) && skew(a, b) < skew(a, c))) best = i;
    });
    return best;
  }
  return -1;
}
/** Left and right: the nearest one beside it, never a jump to another row. */
export function pickBeside(boxes, from, right) {
  const a = boxes[from], sign = right ? 1 : -1; let best = -1, score = Infinity;
  boxes.forEach((b, i) => {
    if (i === from) return;
    const lead = right ? b.left - a.right : a.left - b.right, mid = sign * ((b.left + b.right) - (a.left + a.right)) / 2;
    if ((lead < -4 && mid < 6) || mid <= 2) return;
    const side = Math.max(0, b.top - a.bottom, a.top - b.bottom); if (side > (a.bottom - a.top) * 0.18 || (side > 0 && lead < 0)) return; // only a tall box reaches a little past its own edges, and never to what is under it
    const v = Math.max(0, lead) + side * 3 + Math.abs((b.top + b.bottom) - (a.top + a.bottom)) / 8;
    if (v < score) { score = v; best = i; }
  });
  return best;
}

/** Everything that can have the focus, as boxes for the two above. */
function layoutOf(root, list = focusables(root)) {
  const parts = new Map(), partOf = (el) => { const p = el.parentElement?.closest(PART) || root; if (!parts.has(p)) { const r = p.getBoundingClientRect(); parts.set(p, { left: r.left, right: r.right }); } return parts.get(p); };
  return list.map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, part: partOf(el) }; });
}
/** Returns true when the focus moved. hand as in focusOn. */
export function moveFocus(root, dir, hand = false) {
  const list = focusables(root).filter((el) => el.getBoundingClientRect().width > 0), at = list.indexOf(document.activeElement);
  if (!list.length) return false;
  if (at < 0) { focusOn(list.includes(waiting) ? waiting : list[0], hand); return true; }
  const boxes = layoutOf(root, list), a = boxes[at], page = list[at].closest('.panel-body')?.getBoundingClientRect();
  if (page) { a.top = Math.min(Math.max(a.top, page.top), page.bottom); a.bottom = Math.max(a.top, Math.min(a.bottom, page.bottom)); }   // scrolled away: it counts from the edge it went over
  const i = dir === 'up' || dir === 'down' ? pickRow(boxes, at, dir === 'down') : pickBeside(boxes, at, dir === 'right');
  if (i < 0) return false;
  focusOn(list[i], hand); return true;
}
/**
 * A stick or d-pad that is still over from the flight, or from the screen before, must not move anything on this one until it has come back or goes another way.
 * over(): 1 one of them is over, 0 all at rest, -1 there is no gamepad. Without one nothing can be held: whatever wakes up later is meant for this one.
 */
export function createHold(over) {
  let held = false, dir = '';
  return {
    get on() { return held; },
    screen() { held = over() > 0; dir = ''; return held; },
    /** Every frame while it is on. */
    look() { if (held && over() <= 0) held = false; return held; },
    /** True for a nudge that does not count. */
    stops(d) { if (held && (over() <= 0 || (dir !== '' && d !== dir))) held = false; dir = d; return held; },
  };
}
/** Tab order inside one screen, wrapping round, so the focus cannot wander off behind it. */
export function tabFocus(root, back) {
  const list = focusables(root); if (!list.length) return;
  const i = list.indexOf(document.activeElement);
  focusOn(list[i < 0 ? 0 : (i + (back ? -1 : 1) + list.length) % list.length]);
}
