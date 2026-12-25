// Hands. Keyboard, gamepad and mouse end up in one set of controls; bindInput() is the only part that knows the page.
//
//   const input = new Input();  input.step(dt, controls, state)     once per sim step: ramps do not depend on the frame rate
//   bindInput(canvas, input, { key(event), tap(finger), blur(), focus(), flying(), hands(), looks() }) DOM listeners
//   createMouseLock(canvas, { lost(), refused() })                   the mouse as a stick without edges (Pointer Lock)
//   input.pollPad(dt, act)                                           once per frame; act('gear'), act('nav','up') ...
//   input.touch                                                      written by the controls on the glass (ui/touch.js), see there
//
// Who flies: a pitch or roll key wins over the mouse on its own axis, a gamepad sends the mouse to sleep until it is really moved, and of several
// gamepads the one that was touched last is in use. Nothing takes the stick by being plugged in or bumped.
import { clamp } from '../shared/math.js';
import { PHONE } from './phone.js';

export const INPUT = {
  // A key is a stick with only two positions, so it is shaped: a small first bite, then a ramp to full, and a quick return.
  // The sim's difficulty was tuned to exactly these numbers (tests/pilots.mjs KEYS).
  bite: 0.18, attack: 2.9, release: 7.0,
  tap: 0.05,                      // s: the shortest press counts this long, so a tap gives the same nudge at 30 and at 240 Hz
  sbTap: 0.10, sbHold: 0.22, sbRate: 0.6,   // speedbrake: per tap, s before holding starts to move it, per s
  sbTrigger: 0.12, sbTake: 0.3,             // how far a trigger has to go to move it, and to take it from the computer: a finger only rests there
  padDead: 0.13, padFull: 0.96, padExpo: 0.22,
  padTake: 0.3,                             // a stick or trigger has to go this far before its gamepad takes over
  mouseDead: 0.03, mouseRange: 0.36,        // of the smaller window side from the centre to full deflection
  mouseRoom: 48,                            // px between the centre and an edge of the window, so that full deflection fits in on every side
  mouseBend: 3,                             // where the edge is closer than mouseRange: the power with which the rest is made up for on the way there
  mouseWake: 30,                            // px of movement after which the mouse is meant and not bumped
  navFirst: 0.38, navNext: 0.12,            // s, menu repeat on the gamepad
  backHold: 0.55,                           // s, hold Back to restart
  chuteBuffer: 1.2,                         // s: Space pressed just before the wheels touch still counts
};
const I = INPUT;

const AXES = {
  pitch: { plus: ['ArrowDown', 'KeyS'], minus: ['ArrowUp', 'KeyW'] },
  roll:  { plus: ['ArrowRight', 'KeyD'], minus: ['ArrowLeft', 'KeyA'] },
  yaw:   { plus: ['KeyX', 'Period'], minus: ['KeyZ', 'Comma'] },
  lookX: { plus: ['Numpad6'], minus: ['Numpad4'] },
  lookY: { plus: ['Numpad8'], minus: ['Numpad2'] },
};
const HOLD = { brake: ['KeyB'], more: ['KeyE'], less: ['KeyQ'] };
const FLIGHT = new Set([...Object.values(AXES).flatMap((a) => [...a.plus, ...a.minus]), ...Object.values(HOLD).flat()]);
const STICK = new Set([...AXES.pitch.plus, ...AXES.pitch.minus, ...AXES.roll.plus, ...AXES.roll.minus]);
const MODIFIER = new Set(['Control', 'Alt', 'AltGraph', 'Meta']);
/** Single presses. Codes are key positions, so they stay put on every keyboard layout. */
export const TAPS = Object.freeze({
  KeyG: 'gear', Space: 'chute', KeyF: 'sbAuto', KeyC: 'camera', Digit1: 'view1', Digit2: 'view2', Digit3: 'view3', Digit4: 'view4', KeyH: 'declutter',
  Escape: 'pause', KeyP: 'pause', KeyR: 'restart', KeyM: 'mute', KeyL: 'autoland', KeyT: 'time', Enter: 'ok', NumpadEnter: 'ok', Backquote: 'debug', Numpad5: 'lookReset',
});
const USED = new Set([...Object.keys(TAPS), ...FLIGHT, 'PageUp', 'PageDown', 'Home', 'End', 'Tab', 'Slash', 'Quote', 'Backspace']); // the second row scrolls or searches the page in some browsers

/** One axis driven by keys: -1, 0 or 1 in, a shaped deflection out. */
export function shapeKey(v, dir, dt) {
  if (dir === 0) return v > 0 ? Math.max(0, v - I.release * dt) : Math.min(0, v + I.release * dt);
  if (v * dir < I.bite) v = dir * I.bite;                       // reversing passes straight through zero
  return clamp(v + dir * I.attack * dt, -1, 1);
}
/** Radial deadzone, then a little expo. The sim adds its own curve on top. */
export function shapePad(x, y, out) {
  const r = Math.hypot(x, y); if (!(r > I.padDead)) { out.x = 0; out.y = 0; return out; }
  const k = Math.min(1, (r - I.padDead) / (I.padFull - I.padDead)), s = k * (1 - I.padExpo + I.padExpo * k * k) / r;
  out.x = clamp(x * s, -1, 1); out.y = clamp(y * s, -1, 1); return out;
}

export class Input {
  constructor() {
    this.sensitivity = 1; this.invert = false; this.invertStick = false; this.mouseStick = false;   // invert: the keys, invertStick: gamepad and mouse
    this.device = 'keys';                       // what the player touched last: 'keys' | 'mouse' | 'pad' | 'touch'
    this.home = 'keys';                         // what is there when nothing else is: 'touch' on a phone
    // Thumbs: x right and y down positive like every stick here, already shaped; brake 0..1; sb = 0..1 while a finger has the speedbrake lever, -1 otherwise.
    this.touch = { x: 0, y: 0, brake: 0, sb: -1 };
    this.down = new Map();                      // code -> order of pressing
    this.owed = new Map();                      // code -> s a short tap still counts
    this.order = 0;
    this.keys = { pitch: 0, roll: 0, yaw: 0 };
    // x, y deflection; rx, ry the same with the dead centre; px, py the pointer, cx, cy where it was when the stick was in the middle, w, h the window.
    // known: it has been seen. held: the right button keeps the stick in the middle. asleep: a gamepad flies. way: px it moved since another device was used.
    this.mouse = { x: 0, y: 0, rx: 0, ry: 0, px: 0, py: 0, cx: 0, cy: 0, w: 1280, h: 720, known: false, held: false, asleep: false, way: 0 };
    this.pad = { on: false, x: 0, y: 0, yaw: 0, more: 0, less: 0, brake: 0, lookX: 0, lookY: 0 };
    this.stick = { x: 0, y: 0 };                // for the on-screen gauge: right and down positive
    this.look = { x: 0, y: 0, drag: false };    // rad, yaw right and pitch up
    this.sbT = 0; this.sbDir = 0; this.navDir = ''; this.navT = 0; this.backT = 0; this.scan = 0;
    this.padIndex = -1; this.padNow = null; this.pads = []; this.anyPad = false;   // the one in use, and what each looked like when it was last at rest
    this.noPads = false;                        // the page around us does not let us ask for any
    this.free = new Uint8Array(2);              // of the one in use, LT and RT: it has been let go since the run began, or since it was last the brake pedal
    this._p = { x: 0, y: 0 }; this._r = { duration: 0, startDelay: 0, strongMagnitude: 0, weakMagnitude: 0 };
  }

  // --- keys
  press(code, repeat = false) { if (!repeat && STICK.has(code)) { this.device = 'keys'; this.mouse.way = 0; } if (!this.down.has(code)) this.owed.set(code, I.tap); this.down.set(code, ++this.order); }
  release(code) { this.down.delete(code); }
  /** Focus lost, page opened, run restarted: nothing may stay pressed. */
  releaseAll() { this.down.clear(); this.owed.clear(); this.keys.pitch = this.keys.roll = this.keys.yaw = 0; this.sbT = 0; this.sbDir = 0; this.pad.brake = this.pad.more = this.pad.less = 0; const T = this.touch; T.x = T.y = T.brake = 0; T.sb = -1; this.stick.x = this.stick.y = 0; }

  /** Another flight: what is held from here on was meant for the last one, or for the page. */
  startRun() { this.releaseAll(); this.centreMouse(); for (let i = 0; i < this.pads.length; i++) this.pads[i]?.free.fill(0); }

  latest(codes) { let n = 0; for (let i = 0; i < codes.length; i++) { const c = codes[i], k = this.down.get(c) || (this.owed.get(c) > 0 ? 1 : 0); if (k > n) n = k; } return n; }
  /** Both directions held: the one pressed last wins. */
  direction(axis) { const a = AXES[axis], p = this.latest(a.plus), m = this.latest(a.minus); return p > m ? 1 : m > p ? -1 : 0; }

  /** One sim step: writes the continuous controls. Latches (gear, chute) are set by the app. */
  step(dt, c, s) {
    const K = this.keys, P = this.pad, T = this.touch, k = this.sensitivity;
    const dp = this.direction('pitch') * (this.invert ? -1 : 1), dr = this.direction('roll'), dy = this.direction('yaw');
    K.pitch = shapeKey(K.pitch, dp, dt); K.roll = shapeKey(K.roll, dr, dt); K.yaw = shapeKey(K.yaw, dy, dt);
    const M = this.mouse, fly = this.mouseActs, flip = this.invertStick ? -1 : 1, mx = fly && K.roll === 0 ? M.x : 0, my = fly && K.pitch === 0 ? M.y : 0;
    c.pitch = clamp((K.pitch + (my + P.y + T.y) * flip) * k, -1, 1); c.roll = clamp((K.roll + mx + P.x + T.x) * k, -1, 1); c.yaw = clamp(K.yaw + P.yaw, -1, 1);
    this.stick.x = c.roll; this.stick.y = c.pitch * flip;              // where the hand is, not what she makes of it

    const ground = s.wowMain, brakeKey = this.latest(HOLD.brake) > 0;
    c.brake = Math.max(brakeKey ? 1 : 0, P.brake, T.brake, ground ? Math.max(P.more, P.less) : 0);   // on the ground a trigger is a pedal, whichever finger finds it
    // Speedbrake by hand: a tap is a notch, holding moves it. Taking it over starts from wherever the computer had it. A pedal that is still down when she skips stays a pedal.
    if (ground) { if (P.less > I.sbTrigger) this.free[0] = 0; if (P.more > I.sbTrigger) this.free[1] = 0; }
    const far = c.speedbrakeAuto ? I.sbTake : I.sbTrigger, open = !ground && this.free[1] && P.more > far, shut = !ground && this.free[0] && P.less > far;
    const dir = (this.latest(HOLD.more) || open) && !(this.latest(HOLD.less) > this.latest(HOLD.more)) ? 1 : this.latest(HOLD.less) || shut ? -1 : 0;
    if (dir !== 0) {
      if (c.speedbrakeAuto) { c.speedbrakeAuto = false; c.speedbrake = s.speedbrakeCmd; }
      if (dir !== this.sbDir) { c.speedbrake = clamp(c.speedbrake + dir * I.sbTap, 0, 1); this.sbT = 0; }
      this.sbT += dt; if (this.sbT > I.sbHold) c.speedbrake = clamp(c.speedbrake + dir * I.sbRate * dt * Math.max(0.35, dir > 0 ? P.more || 1 : P.less || 1), 0, 1);
    }
    this.sbDir = dir;
    // A lever is where the finger puts it. Once the wheels are down the computer keeps what it has: next to the lever is the brake, and a thumb that brushes past must not cost her the boards.
    // While it flies it has them as well, like the key for AUTO says: whoever takes her back finds them as he left them.
    if (T.sb >= 0 && !c.autopilot && !(ground && c.speedbrakeAuto)) { c.speedbrakeAuto = false; c.speedbrake = clamp(T.sb, 0, 1); }
    if (this.owed.size) for (const [code, t] of this.owed) { if (t - dt <= 0) this.owed.delete(code); else this.owed.set(code, t - dt); }
  }

  /** Free look, once per frame. Letting go brings the head back. */
  updateLook(dt) {
    const L = this.look, x = this.direction('lookX') || (Math.abs(this.pad.lookX) > 0.1 ? this.pad.lookX : 0), y = this.direction('lookY') || (Math.abs(this.pad.lookY) > 0.1 ? this.pad.lookY : 0);
    if (x || y) { L.x = clamp(L.x + x * dt * 1.9, -2.6, 2.6); L.y = clamp(L.y + y * dt * 1.2, -0.7, 0.9); }
    else if (!L.drag) { const k = Math.exp(-dt * 5); L.x *= k; L.y *= k; if (Math.abs(L.x) < 0.002) L.x = 0; if (Math.abs(L.y) < 0.002) L.y = 0; }
  }

  // --- mouse
  /** Does the mouse have a say? */
  get mouseActs() { return this.mouseStick && !this.mouse.asleep && !this.mouse.held; }
  /** The stick is in the middle, and the pointer where it happens to be: at the start, after a pause, and on the right button. */
  centreMouse() { const m = this.mouse; m.x = m.y = m.rx = m.ry = 0; m.cx = m.px; m.cy = m.py; }
  /** The right button: neutral as long as it is down, and from there on again. */
  holdMouse(on) { this.mouse.held = on; this.centreMouse(); }
  /** It moved by d px. False while a gamepad flies and this may have been an elbow. */
  stir(d) {
    const m = this.mouse; if (m.way <= I.mouseWake) m.way += d;
    if (m.way > I.mouseWake) { if (m.asleep) { m.asleep = false; this.centreMouse(); } if (this.mouseStick) this.device = 'mouse'; }
    return !m.asleep && !m.held;
  }
  /** The pointer is at x, y in a window of w x h: the way from the centre is the deflection. It stays when the pointer leaves the window. */
  setMouse(x, y, w, h) {
    const m = this.mouse, first = !m.known, d = first ? 0 : Math.hypot(x - m.px, y - m.py); m.px = x; m.py = y; m.w = w; m.h = h; m.known = true;
    if (first || !this.stir(d)) { this.centreMouse(); return; }
    // Started at the very edge there is no room for a stick on that side: the centre comes along until there is.
    const R = I.mouseRoom, r = this.mouseReach; m.cx = room(m.cx, x, w, R); m.cy = room(m.cy, y, h, R);
    m.rx = part(x - m.cx, r, m.cx, w - m.cx); m.ry = part(y - m.cy, r, m.cy, h - m.cy); this.shapeMouse();
  }
  /** Under Pointer Lock there is no pointer, only movement: it adds up. */
  moveMouse(dx, dy) {
    const m = this.mouse, far = 0.5 * Math.min(m.w, m.h); if (!(Math.abs(dx) < far && Math.abs(dy) < far) || !this.stir(Math.hypot(dx, dy))) return;   // some drivers report one huge step when the lock begins
    const r = this.mouseReach; m.rx = clamp(m.rx + dx / r, -1, 1); m.ry = clamp(m.ry + dy / r, -1, 1); this.shapeMouse();
  }
  get mouseReach() { return Math.max(60, Math.min(this.mouse.w, this.mouse.h) * I.mouseRange); }
  shapeMouse() { const m = this.mouse; m.x = dead(m.rx); m.y = dead(m.ry); }

  /** A finger is on the glass: the mouse sleeps until it is really moved. */
  useTouch() { this.device = 'touch'; const m = this.mouse; m.asleep = true; m.way = 0; this.centreMouse(); }

  // --- gamepads
  /** Who has just been touched? A stick or button that was already over when the thing was first seen says nothing, and neither does being plugged in. */
  touched(g, R) {
    const std = g.mapping === 'standard', n = Math.min(g.buttons.length, 32), m = Math.min(g.axes.length, std ? 4 : 2); let hit = false;
    for (let i = 0; i < n; i++) { const now = level(g, i) > 0.5 ? 1 : 0; if (now && !R.was[i]) hit = true; else R.was[i] = now; }
    for (let i = 0; i < m; i++) { const v = num(g.axes[i]); if (!(Math.abs(v) > I.padTake)) R.rest[i] = v; else if (Math.abs(v - R.rest[i]) > I.padTake) hit = true; }
    return hit;
  }
  /** A gamepad is flying: the mouse is out of it until it is really moved. */
  usePad() { this.device = 'pad'; const m = this.mouse; m.asleep = true; m.way = 0; this.centreMouse(); }

  /**
   * act(action, detail): 'padA', 'padB', 'chute' (X), 'sbAuto' (Y), 'bumperL', 'bumperR', 'time' (L3), 'pause', 'restart', 'camera', 'cameraBack', 'view1', 'view2',
   * 'nav' with up/down/left/right and true when it was the stick, 'padReady' at the first use of a device, 'padLost' when the one that flies is gone
   */
  pollPad(dt, act, pads) {
    // getGamepads() makes garbage, so while none is known it is only asked now and then (some browsers never fire the connect event).
    if (!pads) { if (this.noPads) return; if (!this.anyPad) { this.scan -= dt; if (this.scan > 0) return; this.scan = 1; } try { pads = navigator.getGamepads?.(); } catch (e) { pads = null; this.noPads = e?.name === 'SecurityError'; } }
    // The list may be shorter than the last one: some browsers drop the slot of a gamepad that is gone.
    const P = this.pad; let take = -1; this.anyPad = false;
    for (let i = 0, n = Math.max(pads ? pads.length : 0, this.pads.length); i < n; i++) {
      const g = pads ? pads[i] : null; if (!g || !g.connected) { this.pads[i] = null; continue; }
      let R = this.pads[i]; this.anyPad = true;
      if (!R || R.id !== g.id) {
        asItIs(g, R = this.pads[i] = { id: g.id, was: new Uint8Array(32), rest: new Float32Array(4), free: new Uint8Array(2), met: false });
        if (g.mapping === 'standard') R.was.fill(0, 12, 16);   // browsers only show a gamepad once a button is pressed. A cross is not down by accident, so the press that woke it counts
      }
      for (let k = 0; k < 2; k++) if (!(level(g, 6 + k) > I.sbTrigger)) R.free[k] = 1;
      if (i !== this.padIndex && this.touched(g, R)) take = i;
    }
    if (this.padIndex >= 0 && !this.pads[this.padIndex]) {
      this.padIndex = -1; this.padNow = null; P.on = false; P.x = P.y = P.yaw = P.more = P.less = P.brake = P.lookX = P.lookY = 0; this.navDir = ''; this.backT = 0;
      if (this.device === 'pad') { this.device = this.home; act('padLost'); }
    }
    if (take >= 0) { if (this.padIndex >= 0) asItIs(pads[this.padIndex], this.pads[this.padIndex]); this.padIndex = take; P.on = true; this.navDir = ''; this.backT = 0; this.free = this.pads[take].free; }
    if (this.padIndex < 0) return;
    // A device that does not say how it is laid out (a joystick, a wheel) has a stick and two buttons that mean anything: the rest would be guesswork.
    const g = this.padNow = pads[this.padIndex], R = this.pads[this.padIndex], std = g.mapping === 'standard', b = (i) => (std || i < 2 ? level(g, i) : 0), a = (i) => (std || i < 2 ? num(g.axes[i]) : 0);
    shapePad(a(0), a(1), this._p); P.x = this._p.x; P.y = this._p.y;
    shapePad(a(2), 0, this._p); P.yaw = clamp(this._p.x + b(5) - b(4), -1, 1);
    P.lookX = 0; P.lookY = 0; if (b(11) > 0.5) { P.lookX = P.yaw; P.lookY = -a(3); P.yaw = 0; } // press the right stick to look around with it
    P.less = b(6); P.more = b(7); P.brake = b(1);
    if (Math.abs(a(0)) > I.padTake || Math.abs(a(1)) > I.padTake || Math.abs(a(2)) > I.padTake || P.less > I.padTake || P.more > I.padTake || (this.device === 'pad' && (P.x || P.y || P.yaw))) this.usePad();
    const hit = (i) => { const now = b(i) > 0.5 ? 1 : 0, was = R.was[i]; R.was[i] = now; if (now && !was) { this.usePad(); return true; } return false; };
    if (take >= 0 && !R.met) { R.met = true; act('padReady'); }
    for (let i = 0; i < PAD_ACTS.length; i++) if (hit(i) && PAD_ACTS[i]) act(PAD_ACTS[i]);
    // Back is held, not pressed: restarting by accident is the one thing nobody forgives.
    if (b(8) > 0.5) { const t = this.backT; this.backT += dt; if (t < I.backHold && this.backT >= I.backHold) act('restart'); } else this.backT = 0;
    // Menus: d-pad or stick, with a repeat.
    const cross = b(12) > 0.5 ? 'up' : b(13) > 0.5 ? 'down' : b(14) > 0.5 ? 'left' : b(15) > 0.5 ? 'right' : '', dir = cross || (a(1) < -0.6 ? 'up' : a(1) > 0.6 ? 'down' : a(0) < -0.6 ? 'left' : a(0) > 0.6 ? 'right' : '');
    if (dir !== this.navDir) { this.navDir = dir; this.navT = I.navFirst; if (dir) act('nav', dir, !cross); } else if (dir && (this.navT -= dt) <= 0) { this.navT = I.navNext; act('nav', dir, !cross); }
  }

  /** A knock in the hands that fly. strong and weak 0..1, for ms. Only for a gamepad in use that can. */
  rumble(strong, weak, ms) {
    const v = this.device === 'pad' && this.padNow ? this.padNow.vibrationActuator : null; if (!v || !v.playEffect) return false;
    const R = this._r; R.duration = ms; R.strongMagnitude = clamp(strong, 0, 1); R.weakMagnitude = clamp(weak, 0, 1);
    try { v.playEffect('dual-rumble', R)?.catch?.(quiet); } catch { return false; } return true;
  }
}
const PAD_ACTS = ['padA', 'padB', 'chute', 'sbAuto', 'bumperL', 'bumperR', '', '', '', 'pause', 'time', '', 'view1', 'view2', 'cameraBack', 'camera'];
const num = (v) => (v - v === 0 ? v : 0), quiet = () => {};
/** How far a button is down, 0..1. */
const level = (g, i) => { const q = g.buttons[i]; return q ? (typeof q === 'object' ? q.value || (q.pressed ? 1 : 0) : q) : 0; };
/** What counts as untouched from now on. */
function asItIs(g, R) { for (let k = 0; k < 32; k++) R.was[k] = level(g, k) > 0.5 ? 1 : 0; for (let k = 0; k < 4; k++) R.rest[k] = num(g.axes[k]); }
const dead = (v) => { const a = Math.abs(v); return a < I.mouseDead ? 0 : Math.sign(v) * Math.min(1, (a - I.mouseDead) / (1 - I.mouseDead)); };
/**
 * Pixels to deflection. lo and hi are what the window has on either side of the centre: its edge is always full deflection. Where that is closer than reach,
 * the stick is as fine around the middle as it is on the other side, and only gets steeper towards the edge: the same nudge must not pull harder than it pushes.
 */
export function part(d, reach, lo, hi) {
  const a = Math.abs(d), side = Math.max(1, d < 0 ? lo : hi), v = a / reach + (side < reach ? (1 - side / reach) * (a / side) ** I.mouseBend : 0); return Math.sign(d) * Math.min(1, v);
}
/** A centre too close to an edge follows the pointer inwards. */
const room = (c, x, size, need) => (size < 2 * need ? c : c < need ? clamp(x, c, need) : c > size - need ? clamp(x, size - need, c) : c);

/**
 * Connects the page. on = { gesture(), key(event) -> true when it was used, tap(finger) a click on the picture, or a finger that came and went, blur(), focus(),
 *   flying() -> true while keys fly, hands() -> true on a screen that is made for fingers, looks() -> [x, y] when a finger on the picture turns the camera: 1 or -1, which way }
 * The app decides what a key means; this makes sure that keys are released, the page never scrolls, and shortcuts stay shortcuts.
 */
export function bindInput(canvas, input, on, win = globalThis.window) {
  const doc = win.document, off = [], flying = () => !!on.flying?.(), locked = () => !!doc.pointerLockElement && doc.pointerLockElement === canvas;
  const listen = (t, type, fn, o) => { t.addEventListener(type, fn, o); off.push(() => t.removeEventListener(type, fn, o)); };
  listen(win, 'keydown', (e) => {
    if (e.isComposing) return;
    on.gesture();
    // A finger that brushes Ctrl or Alt in the flare must not cost the pull. Alt alone would also open the browser's menu and take the keys away.
    if (MODIFIER.has(e.key)) { if (e.key === 'Meta') input.releaseAll(); else if (e.key !== 'Control' && flying()) e.preventDefault(); return; }
    if (e.metaKey || ((e.ctrlKey || e.altKey) && !(flying() && FLIGHT.has(e.code)))) { input.releaseAll(); on.key(e); return; }   // a shortcut: macOS never reports the key-up
    if (on.key(e)) { if (!e.defaultPrevented) e.preventDefault(); return; }
    if (USED.has(e.code)) { e.preventDefault(); input.press(e.code, !!e.repeat); }
  }, true);
  listen(win, 'keyup', (e) => { input.release(e.code); if (e.key === 'Meta') input.releaseAll(); }, true);
  listen(win, 'blur', () => { input.releaseAll(); letGo(); lift(); on.blur(); });
  listen(win, 'focus', () => on.focus?.());
  listen(doc, 'visibilitychange', () => { if (doc.hidden) { input.releaseAll(); letGo(); lift(); on.blur(); } else on.focus?.(); });
  // The finger that is on the picture itself: short is a tap, one that wanders looks around. While somebody flies that is up to the controls on the glass.
  const F = { id: -1, x: 0, y: 0, way: 0, t: 0, look: false };
  const lift = () => { F.id = -1; if (F.look) { F.look = false; input.look.drag = false; } };
  listen(win, 'touchend', () => on.gesture(), { passive: true });   // some versions of Safari only let sound begin here
  listen(win, 'pointerdown', (e) => {
    on.gesture();
    if (e.pointerType === 'touch' && on.hands?.()) { input.useTouch(); if (e.target === canvas && (F.id < 0 || e.isPrimary)) { lift(); F.id = e.pointerId; F.x = e.clientX; F.y = e.clientY; F.way = 0; F.t = performance.now(); } return; }
    if (e.button === 0 && e.target === canvas) on.tap?.(); if (e.button === 2 && (e.target === canvas || locked())) { input.look.drag = true; input.holdMouse(true); try { canvas.setPointerCapture(e.pointerId); } catch { /* gone already */ } }
  }, true);
  const letGo = () => { if (input.look.drag) { input.look.drag = false; input.holdMouse(false); } };
  listen(win, 'pointerup', (e) => {
    on.gesture(); if (e.pointerType === 'touch' && e.pointerId === F.id) { const tapped = F.way <= PHONE.tapPx && performance.now() - F.t < PHONE.tapMs; lift(); if (tapped) on.tap?.(true); return; }
    if (e.button === 2) letGo();
  }, true);
  listen(win, 'pointercancel', (e) => { if (e.pointerId === F.id) lift(); else letGo(); });
  listen(win, 'pointermove', (e) => {
    if (e.pointerType === 'touch') {
      if (e.pointerId !== F.id) return; const dx = e.clientX - F.x, dy = e.clientY - F.y, L = input.look; F.x = e.clientX; F.y = e.clientY; F.way += Math.hypot(dx, dy);
      const way = F.way > PHONE.tapPx ? on.looks?.() : null; if (!way) return; F.look = L.drag = true; L.x = clamp(L.x + way[0] * dx * 0.0045, -2.6, 2.6); L.y = clamp(L.y + way[1] * dy * 0.0035, -0.7, 0.9); return;
    }
    if (locked()) input.moveMouse(e.movementX, e.movementY); else input.setMouse(e.clientX, e.clientY, win.innerWidth, win.innerHeight);
    if (input.look.drag) { input.look.x = clamp(input.look.x + e.movementX * 0.0045, -2.6, 2.6); input.look.y = clamp(input.look.y - e.movementY * 0.0035, -0.7, 0.9); }
  }, { passive: true });
  listen(canvas, 'contextmenu', (e) => e.preventDefault());
  listen(win, 'gamepadconnected', () => { input.scan = 0; });
  return () => { for (const f of off) f(); };
}

/**
 * Pointer Lock: the mouse as a stick that never runs out of table. request() only from a click or a key press; where the browser refuses, the pointer flies.
 * on = { lost(): the player let go of it (Esc), refused() }. The browser answers later, so a request that is under way outlives the end of the last lock.
 */
export function createMouseLock(canvas, on, doc = globalThis.document) {
  let want = false, asked = false; const held = () => !!doc.pointerLockElement && doc.pointerLockElement === canvas;
  const exit = () => { try { doc.exitPointerLock(); } catch { /* it is gone already */ } };
  const change = () => { if (held()) { asked = false; if (!want) exit(); } else if (!asked && want) { want = false; on.lost(); } };
  const refused = () => { if (!asked) return; want = asked = false; on.refused?.(); };
  doc.addEventListener('pointerlockchange', change); doc.addEventListener('pointerlockerror', refused);
  return {
    get on() { return held(); },
    request() { if (!canvas.requestPointerLock || (want && held())) return; want = asked = true; try { canvas.requestPointerLock()?.catch?.(refused); } catch { refused(); } },
    release() { want = asked = false; if (held()) exit(); },
    dispose() { this.release(); doc.removeEventListener('pointerlockchange', change); doc.removeEventListener('pointerlockerror', refused); },
  };
}
