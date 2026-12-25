// A tap beside a finger that rests. A browser makes no click of it: once two fingers have been on the glass together neither of them is sure of one, whichever lifts first. But this is how a phone is held. Pause is
// pressed with the left thumb while the right one is still on the stick, and then "Resume" has to answer. So ui.js presses the button itself, and only then: with a
// single finger everything stays with the browser's own click, and with it the scrolling. Pure: buttons are only compared, never touched. No allocation in move().
export const TAP = {
  way: 12,       // px: a finger that went farther than that has scrolled, or changed its mind
  late: 400,     // ms in which a click may follow after all. It would be the second one
};
export class Taps {
  constructor() { this.fingers = new Map(); }
  get count() { return this.fingers.size; }
  /** on = the button under it or null, screen and at = what slipped() in ui.js asks about. first: the browser says that no other finger is down, so whoever is still in the book got lost. */
  down(id, x, y, on, screen, at, first) { if (first) this.fingers.clear(); const beside = this.fingers.size > 0; if (beside) for (const f of this.fingers.values()) f.beside = true; this.fingers.set(id, { x, y, on, screen, at, beside }); }
  move(id, x, y) { const f = this.fingers.get(id); if (f && f.on && far(f, x, y)) f.on = null; }
  /** It has gone. Answers with its entry when that was a tap on a button (on: what it leaves from) and another finger lay beside it at any time, else null. */
  up(id, x, y, on) { const f = this.fingers.get(id); this.fingers.delete(id); return f && f.on && f.on === on && f.beside && !far(f, x, y) ? f : null; }
  lost(id) { this.fingers.delete(id); }
}
const far = (f, x, y) => (x - f.x) ** 2 + (y - f.y) ** 2 >= TAP.way ** 2;
