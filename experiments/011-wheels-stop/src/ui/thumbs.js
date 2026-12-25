// What fingers on the glass mean. Pure: px in, stick, lever and buttons out. touch.js brings the fingers and draws the hardware, tests/thumbs.mjs flies
// whole missions with it. No allocation after the constructor: a finger reports up to 120 times a second.
import { clamp } from '../shared/math.js';
import { CHUTE, GEAR } from '../shared/state.js';
import { FT2M, KT2MS } from '../shared/units.js';
import { FEEL } from '../sim/vehicle.js';
import { part } from '../game/input.js';
import { PROMPT } from './prompts.js';

export const THUMB = {
  // The stick, in shares of its travel. The curve that the sim lays over every stick (FEEL.linear in sim/vehicle.js) is taken out again: half the way is half the rate. A thumb on glass
  // has nothing to feel, only a way to judge, and in tests/thumbs.mjs that alone brought every second novice home who would have been lost.
  dead: 0.07,             // a thumb does not find the middle again by feel: that near counts as neutral
  lean: 0.10,             // a thumb swings around its root, so a long pull also goes sideways: the dead zone of one axis grows with the way of the other
  noise: 0.7,             // px a resting finger may tremble without being heard
  home: 0.12,             // back within this much of neutral a pull that went beyond the travel is over, and the scale is the usual one again
  room: 0.5,              // a finger that lands close to the edge of the glass has full deflection at the edge, but never in less than this
  rim: 6,                 // px before the edge: the middle of a fingertip does not get any closer
  rests: 0.25,            // a finger on the stick that has gone no farther than this only rests there, and one beside it that means it may have her; beyond it is a pull, and that is never taken away
  edge: 8, step: 12, off: 0.5, slide: 0.3,   // a stick finger that is lifted this near to the edge of the glass (px; one more step like its last one counts, up to so many), pushed that far towards it, has slid off: she keeps the stick for so long (s of flight)
  // The lever
  brush: 5,               // px before a finger on it means it: only then does the computer lose the boards
  notch: 0.02,            // it stays shut or open within this much of the ends
  // The big button
  earlyFt: 1500, again: 2,   // above that height one press is no order for the gear, however long: a thumb rests here, and wheels at 9,000 ft cost the run. It says so, and a second press within so many s is one
  easy: 0.4,              // the pedal under a thumb that is on the brake before its time: GROUND.brakeFree in sim/contact.js, which never costs a tyre
  late: 0.3,              // s after it has become something else by itself in which a press was still meant for what it was
};
const T = THUMB;

/** The curve of the sim backwards: share of the full rate to stick. */
const N = 256, EVEN = new Float64Array(N + 1);
for (let i = 1, x = 0; i <= N; i++) { const l = FEEL.linear; for (let k = 0; k < 9; k++) x -= (l * x + (1 - l) * x * x * x - i / N) / (l + 3 * (1 - l) * x * x); EVEN[i] = i === N ? 1 : x; }
const even = (v) => { const a = v * N, i = Math.min(N - 1, Math.floor(a)); return EVEN[i] + (EVEN[i + 1] - EVEN[i]) * (a - i); };

/**
 * A stick that is where the finger is. x right, y down, -1..1, shaped; kx, ky the same as the finger has it; ox, oy where neutral is, px: where the finger landed, and it stays there. A thumb
 * that goes back to where it began has let go, however far it had been. farX, farY: how far that was. Beyond the travel the scale stretches along, so that turning back answers at once.
 */
export class ThumbStick {
  constructor() { this.on = this.slid = this.wheels = false; this.r = 60; this.x = this.y = this.kx = this.ky = this.ox = this.oy = this.fx = this.fy = this.farX = this.farY = this.dx = this.dy = 0; this.l = this.t = 0; this.rt = this.b = 1e4; }
  /** Its travel, and the edges of the glass. */
  fit(r, l, t, rt, b) { this.r = r; this.l = l; this.t = t; this.rt = rt; this.b = b; }
  down(x, y) { this.on = true; this.slid = false; this.ox = this.fx = x; this.oy = this.fy = y; this.x = this.y = this.kx = this.ky = this.farX = this.farY = this.dx = this.dy = 0; }
  move(x, y) {
    if (!this.on) return; const r = this.r, n = T.noise, x0 = this.fx, y0 = this.fy;
    this.fx = steady(x0, x, n); this.fy = steady(y0, y, n); this.dx = this.fx - x0; this.dy = this.fy - y0;
    const dx = this.fx - this.ox, dy = this.fy - this.oy, least = T.room * r, m = T.rim; this.farX = farthest(this.farX, dx, r); this.farY = farthest(this.farY, dy, r);
    this.kx = part(dx, Math.max(r, Math.abs(this.farX)), Math.max(least, this.ox - this.l - m), Math.max(least, this.rt - this.ox - m)); this.ky = part(dy, Math.max(r, Math.abs(this.farY)), Math.max(least, this.oy - this.t - m), Math.max(least, this.b - this.oy - m));
    this.shape();
  }
  /** On the wheels x steers, and there the sim has no curve to be taken out. */
  shape() { this.x = shapeThumb(this.kx, this.ky, !this.wheels); this.y = shapeThumb(this.ky, this.kx); }
  /** Was that finger on its way off the glass, with the stick pushed that way? */
  get leaving() {
    const near = (gap, step) => gap - clamp(step, 0, T.step) <= T.edge;
    return (this.y > T.off && near(this.b - this.fy, this.dy)) || (this.x > T.off && near(this.rt - this.fx, this.dx)) || (this.x < -T.off && near(this.fx - this.l, -this.dx));
  }
  /** Over the edge: the pull stands for a moment, until the thumb is back or somebody ends it with up(). */
  slip() { this.on = false; this.slid = true; }
  /** Letting go is neutral, at once. */
  up() { this.on = this.slid = false; this.x = this.y = this.kx = this.ky = 0; }
}
const steady = (f, x, n) => (x - f > n ? x - n : f - x > n ? x + n : f);
/** The way out that counts for the scale: the longest on this side since the finger left neutral. */
const farthest = (far, d, r) => (Math.abs(d) < T.home * r || d * far < 0 || Math.abs(d) > Math.abs(far) ? d : far);
/** Way of the finger to deflection, on one axis. across = the way on the other one. flat: behind the dead zone the rate goes with the way; otherwise the deflection does. */
export function shapeThumb(k, across = 0, flat = true) {
  const dead = T.dead + T.lean * Math.abs(across), a = Math.abs(k); if (!(a > dead)) return 0;
  const v = Math.min(1, (a - dead) / (1 - dead)); return Math.sign(k) * (flat ? even(v) : v);
}

/** The speedbrake lever: up is open. It moves from where it is, not to where the finger lands. */
export class Lever {
  constructor() { this.on = false; this.held = false; this.at = 0; this.from = 0; this.y = 0; this.way = 100; }   // on: a finger is on it; held: and has moved it
  grab(y, at) { this.on = true; this.held = false; this.at = this.from = at; this.y = y; }
  move(y) {
    if (!this.on) return; const d = y - this.y; if (!this.held) { if (Math.abs(d) < T.brush) return; this.held = true; this.y = y; return; }
    let v = this.from - d / this.way; if (v > 1) { this.y = y + (1 - this.from) * this.way; v = 1; } else if (v < 0) { this.y = y - this.from * this.way; v = 0; }   // the end comes along, as with the stick
    this.at = v < T.notch ? 0 : v > 1 - T.notch ? 1 : v;
  }
  drop() { this.on = this.held = false; }
  /** The slot has another length now. What a finger holds stays where it is. */
  fit(way) { this.y += (this.from - this.at) * (this.way - way); this.way = way; }
}

const ORDER = { gear: 0, chute: 1, brake: 2 };
/**
 * One big button for what comes next: gear, chute, brakes. job is what it says; press() answers with what it does. It only moves on in a run, never
 * under a finger, and a press in the first moments after it has changed by itself still means what the finger was sent for.
 */
export class BigButton {
  constructor() { this.reset(); }
  reset() { this.job = this.was = 'gear'; this.t = -1; this.since = -9; this.held = this.touched = this.pulled = this.waits = this.high = this.ready = false; this.pedal = 0; this.wordAt = -9; this.wordFor = T.again; }
  /** rate: how fast the clock runs. Nobody taps faster because of it. */
  update(s, fitted, rate = 1) {
    if (s.t < this.t) { const held = this.held; this.reset(); this.held = held; } this.t = s.t; this.wordFor = T.again * rate; if (s.wowMain) this.touched = true;
    this.high = s.gear === GEAR.UP && s.radAlt > T.earlyFt * FT2M; if (!this.high) this.waits = false; this.ready = s.wowNose && s.gs < PROMPT.brakeKt * KT2MS;
    if (this.held) { if (this.pedal > 0 && this.ready) this.pedal = 1; return; }        // its time has come under the thumb, and from here on it stays
    const next = !this.touched ? 'gear' : fitted && !this.pulled && s.chute === CHUTE.STOWED && s.gs > PROMPT.chuteMinKt * KT2MS && !this.ready ? 'chute' : 'brake';
    if (ORDER[next] > ORDER[this.job]) { this.was = this.job; this.job = next; this.since = this.pulled ? -9 : s.t; }
  }
  /** -> 'gear' | 'chute' | 'brake' | '' (nothing yet) */
  press(s, fitted) {
    const again = this.word, late = this.job === 'brake' && this.was === 'chute' && s.t - this.since < T.late, job = late ? 'chute' : this.job; this.held = true;
    if (job === 'gear') {
      if (s.gear !== GEAR.UP) return fitted ? 'chute' : '';                 // the wheels are out: whoever presses now is early for what comes next, and the app knows how early is too early
      if (s.radAlt > T.earlyFt * FT2M && !again) { this.waits = true; return ''; } this.wordAt = -9;
    }
    if (job === 'chute') this.pulled = true; else if (job === 'brake') this.pedal = this.ready ? 1 : T.easy; return job;
  }
  lift() { this.held = false; this.pedal = 0; if (this.waits) { this.waits = false; this.wordAt = this.t; } }
  /** Not yet, and the next press is the one that counts. */
  get word() { return this.high && (this.waits || this.t - this.wordAt < this.wordFor); }
}

const PARTS = 6, NONE = '', REFOLD = 0.15;   // share of the width from which on it is another cockpit, like APP.refold in game/app.js
/** All fingers and what they are on. on = { input, act(name), sound(name) }; parts: stick lever auto big pause view clock look. */
export class Thumbs {
  constructor({ input, act, sound = () => {} }) {
    this.input = input; this.act = act; this.sound = sound; this.stick = new ThumbStick(); this.lever = new Lever(); this.big = new BigButton();
    this.fingers = []; for (let i = 0; i < PARTS; i++) this.fingers.push({ id: null, part: NONE, x: 0, y: 0, x0: 0, y0: 0, turn: 0, far: false }); this.turns = 0;   // x0, y0: where it landed; turn: who came first
    this.view = null; this.fitted = true; this.lookRate = 0.0032; this.owes = false;   // owes: the lever was let go, and the sim has not heard the last of it yet
    this.hit = NONE; this.hitAt = -9;                                                  // the small button pressed last, for its lamp
    this.slidAt = -9; this.mode = NONE; this.lefty = false; this.w = 0;                // when a pull went over the edge of the glass; the shape of the page
  }
  /** Another shape: whatever a finger was on is somewhere else now. A toolbar that goes or a safe area that comes is none, and nobody loses the stick for it. */
  setLayout(L) {
    if (L.mode !== this.mode || L.lefty !== this.lefty || Math.abs(L.w - this.w) > REFOLD * this.w) this.release(); this.mode = L.mode; this.lefty = L.lefty; this.w = L.w;
    const s = L.stick; this.stick.fit(s.r, 0, L.mode === 'deck' ? L.panel.y : 0, L.w, L.h); this.lever.fit(Math.max(40, L.lever.h - LEVER_GRIP)); this.lookRate = 0.0032 * 951 / Math.max(320, L.view.w);
  }
  count(part) { let n = 0; for (let i = 0; i < PARTS; i++) if (this.fingers[i].id !== null && this.fingers[i].part === part) n++; return n; }
  get many() { let n = 0; for (let i = 0; i < PARTS; i++) if (this.fingers[i].id !== null) n++; return n; }
  find(id) { for (let i = 0; i < PARTS; i++) if (this.fingers[i].id === id) return this.fingers[i]; return null; }

  down(id, part, x, y) {
    if (this.find(id)) this.up(id); const f = this.find(null), s = this.view; if (!f || !s) return false;
    const first = this.count(part) === 0; f.id = id; f.part = part; f.x = f.x0 = x; f.y = f.y0 = y; f.turn = ++this.turns; f.far = false;
    switch (part) {
      case 'stick': if (first) this.stick.down(x, y); this.push(); break;
      case 'lever': if (first) this.lever.grab(y, s.speedbrakeCmd); break;
      case 'big': if (first) this.press(this.big.press(s, this.fitted)); break;
      case 'auto': this.flash(part); if (!s.speedbrakeAuto) this.act('sbAuto'); break;   // it only ever gives them back: taking them is what the lever is for
      case 'pause': this.flash(part); this.act('pause'); break;
      case 'view': this.flash(part); this.act('camera'); break;
      case 'clock': this.flash(part); this.act('time'); break;
      default:
    }
    return true;
  }
  move(id, x, y) {
    const f = this.find(id); if (!f) return; const had = this.lever.held, dx = x - f.x, dy = y - f.y;
    if (f.part === 'look') {
      if (!f.far && Math.hypot(dx, dy) < 8) return; const L = this.input.look, k = f.far ? this.lookRate : 0; f.far = true; L.drag = true;   // the picture comes along with the finger
      L.x = clamp(L.x - dx * k, -2.6, 2.6); L.y = clamp(L.y + dy * k, -0.7, 0.9);
    }
    f.x = x; f.y = y; const o = this.owner(f.part); if (f !== o) { if (f.part !== 'stick' || !this.means(f)) return; f.turn = o.turn - 1; this.stick.down(f.x0, f.y0); }   // from here on he counts as the first
    if (f.part === 'stick') { this.stick.move(x, y); this.push(); } else if (f.part === 'lever') { this.lever.move(y); if (this.lever.held) { this.input.touch.sb = this.lever.at; if (!had) this.sound('toggle'); } }
  }
  /** Lifted or lost: the same thing. Another finger that is on the same thing already has it from here. */
  up(id) {
    const f = this.find(id); if (!f) return; const part = f.part, mine = f === this.owner(part); f.id = null; f.part = NONE; const next = this.owner(part);
    if (part === 'stick' && mine) { if (next) { this.stick.down(next.x, next.y); next.x0 = next.x; next.y0 = next.y; } else if (this.stick.leaving && !this.view.wowMain) { this.stick.slip(); this.slidAt = this.view.t; } else this.stick.up(); this.push(); }
    else if (part === 'lever' && mine) { if (this.lever.held) this.owes = true; this.lever.drop(); if (next) this.lever.grab(next.y, this.lever.at); }
    else if (part === 'big' && !next) { this.big.lift(); this.input.touch.brake = 0; }
    else if (part === 'look' && !next) this.input.look.drag = false;
  }
  /** Not lifted: the system has taken it. True when she was in that hand, and there is nobody at the controls now. */
  take(id) {
    const f = this.find(id); if (!f) return false; const part = f.part, flown = part === 'stick' || part === 'lever' || (part === 'big' && this.big.pedal > 0); this.up(id);
    return flown && !(part === 'stick' && this.stick.slid);
  }
  /** Nobody is touching anything, whatever the browser thinks. */
  release() {
    const had = this.many > 0; for (let i = 0; i < PARTS; i++) { const f = this.fingers[i]; if (f.id !== null && f.part === 'look') this.input.look.drag = false; f.id = null; f.part = NONE; }
    if (!had && !this.owes && !this.stick.slid) return; this.stick.up(); this.lever.drop(); this.big.waits = false; this.big.lift(); this.owes = false; const t = this.input.touch; t.x = t.y = t.brake = 0; t.sb = -1;
  }
  /** Of several on one thing the one that came first counts. */
  owner(part) { let o = null; for (let i = 0; i < PARTS; i++) { const f = this.fingers[i]; if (f.id !== null && f.part === part && (!o || f.turn < o.turn)) o = f; } return o; }
  /** A second finger in the zone of the stick: a knuckle or the other hand rests there, and the thumb lands beside it. Who only rests does not fly: this one has left the place where it landed, twice as far as the one that has her. */
  means(f) { const S = this.stick, way = Math.max(Math.abs(f.x - f.x0), Math.abs(f.y - f.y0)), his = Math.max(Math.abs(S.fx - S.ox), Math.abs(S.fy - S.oy)); return way >= T.dead * S.r && his <= T.rests * S.r && way >= 2 * his; }
  push() { const t = this.input.touch; t.x = this.stick.x; t.y = this.stick.y; }
  press(job) { if (job === 'gear' || job === 'chute') this.act(job); else if (job === 'brake') this.input.touch.brake = this.big.pedal; else if (this.big.waits) this.sound('no'); }
  flash(part) { this.hit = part; this.hitAt = this.view.t; this.sound('tick'); }

  /** Once per frame, with what is flown. rate: how fast the clock runs. */
  update(s, fitted, rate = 1) {
    this.view = s; this.fitted = fitted; if (s.t < this.hitAt) this.hit = NONE;   // another run
    const S = this.stick; if (S.wheels !== s.wowMain) { S.wheels = s.wowMain; if (S.on) { S.shape(); this.push(); } }
    if (S.slid && (s.wowMain || s.t < this.slidAt || s.t - this.slidAt >= T.slide)) { S.up(); this.push(); }
    if (this.owes) { this.owes = false; if (!this.lever.held) this.input.touch.sb = -1; }
    const foot = this.big.pedal; this.big.update(s, fitted, rate); if (this.big.pedal !== foot) this.input.touch.brake = this.big.pedal;
  }
}
/** px of the lever's length that its grip takes up. */
export const LEVER_GRIP = 34;
