// Where we look from. One rig drives the world camera for every view outside the cockpit (the cockpit places it itself).
// Shots read a view state and nothing else, so flying and replays share them; planReplay() at the bottom picks them. Two pictures stand still, the menu's map (mapview.js) and that of the shuttle
// after a landing or a crash (restview.js, the shot 'rest'): their camera is a SteadyCamera, and somebody else has worked out where it stands.
//
// All springs work on angles and on offsets relative to the orbiter, never on world positions: at 150 m/s any lag in metres would show.
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, wrapPi } from '../shared/math.js';
import { RAD } from '../shared/units.js';
import { makeRng } from '../shared/rng.js';
import { LIGHTS } from '../world/lights.js';

export const CAM = {
  near: 2, far: 200000,
  map:  { glide: 0.3 /* s */, turn: 1.3 /* rad, more than that is a cut; mapview.js stays within it when a panel comes or goes */, near: 0.1 /* of its height, */, least: 2, most: 1e9 /* but at least and at most so many m */, far: 340000 /* m, past the corner of the ground */ },
  rest: { glide: 0.35, turn: 1.3, arrive: 2 /* s, the way to its place after the wheels have stopped */, near: 0.4, least: 0.5, most: 8, far: 200000 },
  clear: 3,                                              // m above the ground, whatever happens
  chase: { back: 64, up: 17.5, fov: 54, turn: 3.4, bank: 0.30, bankRate: 2.6, tilt: 1.2 * RAD, surge: 0.45, chute: [27, 10] /* m further back and up, to look over the open chute */ },
  tower: { fill: 27, fovMin: 0.35, fovMax: 40, zoom: 1.5, lag: 3.2, follow: 0.93, shake: 0.0011 },
  flyby: { ahead: 3, side: [40, 60], over: [6, 17], dive: { over: [35, 60], from: 10 * RAD, full: 14 * RAD } /* on a steep path that much higher, or there is only sky behind her */, fill: 30, fovMin: 14, fovMax: 58, leave: 2.2, longest: 9, trees: 17 /* m, above their tops */ },
  side:  { off: 17 /* the distance boards stand at 23 */, h: 2.1, past: 215, fill: 22, fovMin: 8, fovMax: 52 },
  chute: { back: 84, side: 27, up: 9.5, fov: 40 },
  wide:  { off: 150, h: 34, past: 420, fill: 60, fovMin: 12, fovMax: 50, fovTall: 6 /* fovMin of a portrait: on a phone she would be a speck out there */ },
  tail:  { at: [0, 19.5, 27], down: -9 * RAD, fov: 62 },
  lead:  { ahead: 62, side: 26, up: 3, fov: 42 },
  lift: 0.1,                                                               // of half the picture: up, out of the way of the replay bar
  // A picture that is higher than wide, a phone held upright: all of her has to fit across it. half = m from her middle to the edge of the picture; for the shots with
  // a fixed lens the shape (w/h) from which on that lens is wide enough. from, full: shapes between which a landscape turns into a portrait
  tall:  { half: 24, chute: 1.05, lead: 0.95, tail: 0.85, from: 1.05, full: 0.8, low: 1.5 /* times further up above a replay bar in the chase view, where she sits low */ },
};
/** Views the player can fly from, in the order of the C key. */
export const VIEWS = Object.freeze(['cockpit', 'chase', 'tower', 'flyby']);
export const LABELS = Object.freeze({ cockpit: 'Cockpit', chase: 'Outside', tower: 'Tower', flyby: 'Passing by', side: 'Beside the runway', chute: 'Drag chute', rest: 'After the stop', wide: 'Far away', tail: 'Above the tail', lead: 'From the front' });
/** Which of the audio engine's listening places a shot is. */
export const EARS = Object.freeze({ cockpit: 'cockpit', chase: 'chase', tower: 'tower', flyby: 'flyby', side: 'runway', chute: 'chase', rest: 'orbit', wide: 'runway', tail: 'chase', lead: 'chase' });

const SUN = 0.12;                  // less light than this from one side, and both sides look the same
const BOARDS = { off: 23, step: 304.8, wide: 1.8, backs: 15, near: 120, shifts: [0, -25, 25, -50, 50, -75, 75, -100, 100] }; // the distance boards (world/runway.js) and where to stand instead
const MAST = { behind: 125, before: 60, beside: 4 }; // m. The mast of the ball-bar (world/props.js) stands in line with the camera at the runway's edge. From behind, it cuts through her as she comes in; from just before it, as she rolls away
const num = (x, d = 0) => (x - x === 0 ? x : d);
const V = () => new THREE.Vector3();
/** Does a distance board stand between a camera beside a runway of this length and half this width and what it looks at, or right in front of the lens? half = half the picture's width in rad, near = m from the camera at which one no longer matters. */
export function boarded(length, edge, x, z, tx, tz, half, near = BOARDS.near) {
  const n = Math.floor(length / BOARDS.step + 1e-6), over = length - n * BOARDS.step, one = over < BOARDS.backs, az = Math.atan2(tx - x, z - tz);
  for (let k = 1; k < n; k++) for (let i = 0; i < 4; i++) {
    const bx = (i & 1 ? 1 : -1) * (edge + BOARDS.off), bz = -k * BOARDS.step - over * (one ? 0.5 : i & 2 ? 0 : 1), d = Math.hypot(bx - x, bz - z);
    if (d < near && Math.abs(wrapPi(Math.atan2(bx - x, z - bz) - az)) < half + Math.atan2(BOARDS.wide, d)) return true;
  }
  return false;
}

export class CameraRig {
  constructor(camera) {
    this.cam = camera; this.shot = ''; this.since = 0; this.done = false;
    this.ground = null; this.tower = V().set(380, 30, -2286); this.half = 46; this.length = 4572;
    this.eye = new SteadyCamera(CAM.rest); this.lift = 0; this.bar = 0; // where the camera of the shot 'rest' is, moved by whoever has put it there; the replay bar: how far up she goes for it, and the part of a phone's window that it takes
    this.aspect = 1.6; this.upright = 0; // shape of the picture, and how much of a portrait that is, 0..1
    this.sunX = 0; this.sunZ = 0; this.night = false; this.boards = true; this.standZ = 0; this.calm = false;
    this.lookX = 0; this.lookY = 0; this.shake = 1; this.clock = 0;
    this.rng = makeRng(7); this.sideSign = 1; this.tdZ = -1000;
    this.c = V(); this.p = V(); this.d = V(); this.u = V(); this.v = V(); this.q = new THREE.Quaternion(); this.m = new THREE.Matrix4(); this.e = new THREE.Euler(0, 0, 0, 'YXZ');
    this.az = 0; this.el = 0; this.azV = 0; this.elV = 0; this.wantAz = 0; this.wantEl = 0; this.bank = 0; this.surge = 0; this.fov = 50; this.roll = 0; this.drag = 0; this.closest = 1e9; this.gone = 0; this.dist = 100;
  }

  /** New site: ground for clearance, control tower for the long lens, env for the side the light comes from. */
  setPlace({ ground, runway, tower, env = null }) {
    this.ground = ground; this.boards = runway.style !== 'lakebed'; this.night = (env?.night ?? 0) > 0.35; const L = env?.lightDir, h = L ? Math.hypot(L.x, L.z) : 0; this.sunX = h > 0.1 ? L.x : 0; this.sunZ = h > 0.1 ? L.z : 0; this.length = runway.length; this.half = runway.width / 2;
    if (tower) this.tower.set(tower.x, tower.y, tower.z); else this.tower.set(this.half + 330, 26, -Math.min(runway.length / 2, 2300));
    this.shot = '';
  }
  floor(x, z) { return this.ground ? num(this.ground.heightAt(x, z)) : 0; }

  /** 1 or -1: the side of a course from which her lit flank shows. At night that is the side of the nearer bank of floodlights, and of the lamps by the hatch once she stands. 0 = no matter. */
  litSide(course, s) {
    if (this.night) return num(s.gs) < 5 ? -1 : Math.abs(num(s.pos.x)) > 4 && num(s.radAlt) < 60 ? Math.sign(s.pos.x) : 0;
    const k = this.sunX * Math.cos(course) + this.sunZ * Math.sin(course); return k > SUN ? 1 : k < -SUN ? -1 : 0;
  }
  boarded(x, z, tx, tz, half) { return this.boards && boarded(this.length, this.half, x, z, tx, tz, half); }
  /** Does the mast of the ball-bar get in the way of a camera here, beside the runway? */
  masted(x, z) { const d = -LIGHTS.ball.along - z; return d > -MAST.before && d < MAST.behind && Math.abs(x - LIGHTS.ball.x) < MAST.beside; }
  /** A place beside the runway from which nothing hides the spot where she touches down, nor her on the way past. */
  stand(x, y, z, L) {
    let best = 0, least = 1e9;
    for (let i = 0; i < BOARDS.shifts.length && least > 0; i++) {
      const at = z + BOARDS.shifts[i]; let bad = (this.ground?.hitsStructure?.(x, y, at, 3) ? 9 : 0) + (this.masted(x, at) ? 5 : 0);
      for (let k = 0; k < 7; k++) { const tz = this.tdZ + 60 - k * 45, d = Math.hypot(x, at - tz), fov = clamp(2 * Math.atan(L.fill / d) / RAD, L.fovMin, L.fovMax); if (this.boarded(x, at, 0, tz, Math.atan(Math.tan(fov * 0.5 * RAD) * 1.78))) bad += k === 1 ? 4 : 1; }
      if (bad < least) { least = bad; best = BOARDS.shifts[i]; }
    }
    return z + best;
  }

  /** Cut to a shot. o = { side: 1|-1, tdZ: where the wheels will touch } */
  cut(shot, o = {}) {
    this.shot = shot; this.since = 0; this.done = false; this.fresh = true; this.gone = 0; this.closest = 1e9;
    this.sideSign = o.side || (this.rng() < 0.5 ? -1 : 1); if (Number.isFinite(o.tdZ)) this.tdZ = o.tdZ;
  }

  /** Every frame. Sets position, attitude and lens of the camera. */
  update(s, dt, aspect) {
    if (this.shot === 'rest') { const e = this.eye, [x, y, z] = e.now; this.p.set(x, y, z); e.apply(this.cam, aspect, y - this.floor(x, z)); this.fresh = false; return; }
    dt = clamp(num(dt), 0, 0.1); this.since += dt; this.clock += dt; this.aspect = aspect; this.upright = 1 - smoothstep(CAM.tall.full, CAM.tall.from, aspect);
    const q = this.q.set(num(s.quat.x), num(s.quat.y), num(s.quat.z), num(s.quat.w, 1)).normalize();
    this.c.set(0, 5.4, -4).applyQuaternion(q); this.c.x += num(s.pos.x); this.c.y += num(s.pos.y); this.c.z += num(s.pos.z);
    this.roll = 0; this.dAz = 0; this.dEl = 0;
    if (this.fresh && (this.shot === 'side' || this.shot === 'wide' || this.shot === 'chute')) {
      this.sideSign = this.litSide(this.shot === 'side' || this.shot === 'wide' ? 0 : this.course(s), s) || this.sideSign; const S = CAM[this.shot];
      if (this.shot === 'side' || this.shot === 'wide') this.standZ = this.stand(this.sideSign * (this.half + S.off), S.h, this.tdZ - S.past, S);
    }
    switch (this.shot) {
      case 'tower': this.fixed(s, dt, CAM.tower, this.tower.x, this.tower.y, this.tower.z); break;
      case 'flyby': this.flyby(s, dt); break;
      case 'side': case 'wide': { const S = CAM[this.shot]; this.fixed(s, dt, S, this.sideSign * (this.half + S.off), S.h, this.standZ); break; }
      case 'chute': this.trail(s, dt, CAM.chute); break;
      case 'lead': this.ahead(s, dt); break;
      case 'tail': this.tail(s, dt); break;
      default: this.shot = 'chase'; this.chase(s, dt); break;
    }
    const cam = this.cam, y = this.floor(this.p.x, this.p.z) + CAM.clear; if (this.p.y < y && this.shot !== 'side' && this.shot !== 'flyby') this.p.y = y;
    // Out of the way of the replay bar by turning the camera, not by shearing the picture.
    const up = this.lift > 0 && this.bar > 0 ? Math.max(this.lift, this.bar * (this.shot === 'chase' ? CAM.tall.low : 1)) : this.lift, fov = this.fov;
    this.e.set(this.el + this.dEl - up * fov * 0.5 * RAD, -(this.az + this.dAz), this.roll, 'YXZ'); this.fresh = false;
    cam.position.copy(this.p); cam.quaternion.setFromEuler(this.e);
    // Long lenses look past everything close, so the near plane can go out with the subject and depth stays precise.
    // Down on the grass it must still be nearer than the ground at the bottom of the picture.
    let near = this.dist > 160 ? Math.min(60, this.dist * 0.12) : CAM.near; const dip = fov * 0.5 * RAD - this.e.x, high = this.p.y - y + CAM.clear;
    if (dip > 0) near = Math.min(near, Math.max(0.4, 0.7 * Math.max(0, high) / Math.sin(Math.min(1.5, dip))));
    if (cam.fov !== fov || cam.aspect !== aspect || cam.near !== near) { cam.fov = fov; cam.aspect = aspect; cam.near = near; cam.far = CAM.far; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true);
  }

  /** Angles from the camera to a point. The camera is lifted out of the ground first, or it would look over her afterwards. */
  aim(x, y, z, clear = CAM.clear) { if (clear) this.p.y = Math.max(this.p.y, this.floor(this.p.x, this.p.z) + clear); const dx = x - this.p.x, dy = y - this.p.y, dz = z - this.p.z, h = Math.hypot(dx, dz); this.wantAz = Math.atan2(dx, -dz); this.wantEl = Math.atan2(dy, h); this.dist = Math.hypot(h, dy); }
  point() { this.az = this.wantAz; this.el = this.wantEl; }

  /** Which way she is going; at walking pace the nose decides, because a stopped vehicle has no track. */
  course(s) { const k = smoothstep(4, 25, num(s.gs)); return num(s.hdg) + wrapPi(num(s.track) - num(s.hdg)) * k; }

  // Behind and above, looking along the flight path: the point she is going to stays in the middle of the picture, she sits below it.
  chase(s, dt) {
    const C = CAM.chase, wantAz = this.course(s) + this.lookX, slow = smoothstep(4, 40, num(s.gs)), wantEl = clamp(num(s.gamma) * slow, -32 * RAD, 12 * RAD) + this.lookY * 1.4;
    if (this.fresh) { this.az = wantAz; this.el = wantEl; this.azV = this.elV = 0; this.bank = num(s.roll) * C.bank; this.surge = 0; this.drag = num(s.chutePos); }
    // Critically damped springs in closed form: the same at 30 and at 240 Hz.
    const w = C.turn, x = Math.exp(-w * dt); let d = wrapPi(this.az - wantAz), j = (this.azV + w * d) * dt;
    this.azV = (this.azV - w * j) * x; this.az = wrapPi(wantAz + (d + j) * x);
    d = this.el - wantEl; j = (this.elV + w * d) * dt; this.elV = (this.elV - w * j) * x; this.el = wantEl + (d + j) * x;
    this.bank = damp(this.bank, num(s.roll) * C.bank, C.bankRate, dt);
    this.surge = damp(this.surge, clamp(num(s.accelX) * -C.surge, -5, 7), 1.6, dt);   // she runs away from us, and comes back under braking
    this.drag = damp(this.drag, num(s.chutePos), 1.5, dt);
    const ce = Math.cos(this.el), se = Math.sin(this.el), sa = Math.sin(this.az), ca = Math.cos(this.az), back = C.back - this.surge + C.chute[0] * this.drag;
    // Low down the camera comes down with her a little, but never so far that the tail hides the runway.
    const up = C.up - 2.5 * (1 - smoothstep(15, 90, num(s.radAlt))) + C.chute[1] * this.drag;
    this.p.set(this.c.x - sa * ce * back - sa * se * up, this.c.y - se * back + ce * up, this.c.z + ca * ce * back + ca * se * up);
    const b = num(s.buffet) * this.shake * 0.0016, t = this.clock * 40;
    this.roll = -this.bank; this.dEl = b * Math.sin(t) - C.tilt; this.dAz = b * 0.6 * Math.sin(t * 0.83 + 1); this.fov = C.fov; this.dist = 60;
  }

  /** A person with a long lens on something that does not move: sees where she is going, always a touch late. */
  fixed(s, dt, L, x, y, z) {
    const lo = this.floor(x, z); this.p.set(x, Math.max(y, lo + 1.6), z); this.aim(this.c.x, this.c.y, this.c.z, 0);
    const want = this.lens(L), lag = L.lag || 5, follow = L.follow || 0.97;
    if (this.fresh) { this.azT = this.wantAz; this.elT = this.wantEl; this.az = this.wantAz; this.el = this.wantEl; this.azV = this.elV = 0; this.fov = want; }
    if (dt > 0) {
      const ra = clamp(wrapPi(this.wantAz - this.azT) / dt, -3, 3), re = clamp((this.wantEl - this.elT) / dt, -3, 3); this.azT = this.wantAz; this.elT = this.wantEl;
      const n = Math.max(1, Math.ceil(dt * 60)), h = dt / n;
      for (let i = 0; i < n; i++) { // a slow critically damped hand, told most of the target's own speed
        const ga = this.wantAz - ra * dt * (1 - (i + 1) / n), ge = this.wantEl - re * dt * (1 - (i + 1) / n);
        this.azV += (lag * lag * wrapPi(ga - this.az) + 2 * lag * (ra * follow - this.azV)) * h; this.elV += (lag * lag * (ge - this.el) + 2 * lag * (re * follow - this.elV)) * h;
        this.az = wrapPi(this.az + this.azV * h); this.el += this.elV * h;
      }
      // However late the hand is, she never leaves the picture.
      const m = this.fov * RAD * 0.36; this.az = wrapPi(this.wantAz + clamp(wrapPi(this.az - this.wantAz), -m, m)); this.el = this.wantEl + clamp(this.el - this.wantEl, -m, m);
      this.fov = Math.exp(damp(Math.log(this.fov), Math.log(want), L.zoom || 2.4, dt));
    }
    if (L.shake) { const k = L.shake * this.shake * clamp(this.fov / 14, 0.10, 1), t = this.clock; this.dEl = k * (Math.sin(t * 2.3) + 0.6 * Math.sin(t * 5.1 + 1)); this.dAz = k * (Math.sin(t * 1.9 + 2) + 0.6 * Math.sin(t * 4.3)); }
  }
  /** Focal length that keeps her about the same size. */
  lens(L) {
    const k = Math.max(1, CAM.tall.half / (L.fill * this.aspect));
    return clamp(2 * Math.atan(L.fill * k / Math.max(20, this.dist)) / RAD, L.fovTall ? lerp(L.fovMin, L.fovTall, this.upright) : L.fovMin, k > 1 ? this.wider(L.fovMax, k) : L.fovMax);
  }
  /** A lens that takes in k times as much. */
  wider(fov, k) { return 2 * Math.atan(Math.tan(fov * 0.5 * RAD) * k) / RAD; }
  /** The same for a shot whose lens was chosen for pictures of at least this shape. */
  across(fov, shape) { return this.aspect < shape ? this.wider(fov, shape / this.aspect) : fov; }

  /** Wait a little way ahead of her, just above her path, so that there is ground behind her when she goes by. Then on to the next place. */
  flyby(s, dt) {
    const F = CAM.flyby;
    if (this.fresh || this.done) {
      const course = this.course(s); this.sideSign = this.litSide(course, s) || (this.fresh ? this.sideSign : -this.sideSign); this.since = 0; this.done = false; this.closest = 1e9; this.gone = 0;
      const v = Math.max(18, num(s.gs)), t = F.ahead * lerp(1, 1.5, smoothstep(60, 20, v)), low = 1 - smoothstep(40, 220, num(s.radAlt)), sc = Math.sin(course), cc = Math.cos(course);
      const off = this.sideSign * lerp(lerp(F.side[0], F.side[1], this.rng()) * (1 + 0.3 * Math.abs(Math.sin(num(s.roll)))), this.half + 16, low), steep = smoothstep(F.dive.from, F.dive.full, -num(s.gamma)), u = this.rng(), over = lerp(lerp(F.over[0], F.over[1], u), lerp(F.dive.over[0], F.dive.over[1], u), steep);
      // Where she will really be: a turn or the pull of the flare moves her forty metres off the straight line by then.
      const roll = clamp(num(s.roll), -1.1, 1.1), k = 0.5 * 9.81 * t * t, turn = s.wowMain ? 0 : Math.tan(roll) * k * 0.92, rise = s.wowMain ? 0 : clamp(num(s.nz, 1) * Math.cos(roll) - Math.cos(num(s.gamma)), -0.3, 0.5) * k * 0.7;
      this.p.set(this.c.x + sc * v * t + cc * (off + turn), this.c.y + num(s.vs) * t + rise + over, this.c.z - cc * v * t + sc * (off + turn));
      const g = this.floor(this.p.x, this.p.z); this.p.y = Math.max(this.p.y, g + 2.2); if (low > 0.5) this.p.y = lerp(this.p.y, g + 2.4, smoothstep(0.5, 0.9, low));
      if (this.p.y < g + F.trees && this.ground?.surfaceAt?.(this.p.x, this.p.z) === 'trees') this.p.y = g + F.trees;
      for (let i = 0; i < 8 && this.p.y < 130 && this.blocked(s); i++) this.p.z -= 25;
      this.fresh = true;
    }
    this.fixed(s, dt, F, this.p.x, this.p.y, this.p.z);
    if (this.dist < this.closest) this.closest = this.dist; else if (this.dist > this.closest + 12) this.gone += dt;
    if (this.gone > F.leave || this.since > F.longest) this.done = true;                  // the next update moves the camera
  }

  /** Something solid here, or a board in front of the lens when she comes by. */
  blocked(s) { const p = this.p; return !!this.ground?.hitsStructure?.(p.x, p.y, p.z, 4) || (p.y < 12 && (this.masted(p.x, p.z) || this.boarded(p.x, p.z, num(s.pos.x), p.z + 40, 0.5))); }

  /** Beside and behind, for the drag chute. */
  trail(s, dt, C) {
    const course = this.course(s); if (this.fresh) this.wantAz0 = course; this.wantAz0 = wrapPi(this.wantAz0 + wrapPi(course - this.wantAz0) * Math.min(1, dt * 2));
    const a = this.wantAz0, sa = Math.sin(a), ca = Math.cos(a), k = this.sideSign * (C.side - Math.min(10, this.since * 1.2));
    this.p.set(this.c.x - sa * C.back + ca * k, this.c.y - 5 + C.up, this.c.z + ca * C.back + sa * k);
    this.aim(this.c.x - sa * 20, this.c.y + 3.5, this.c.z + ca * 20); this.point(); this.fov = this.across(C.fov, CAM.tall.chute);
  }

  /** In front of her, looking back. */
  ahead(s, dt) {
    const L = CAM.lead, a = this.course(s) + this.sideSign * this.since * 0.018, g = num(s.gamma) * 0.9, sa = Math.sin(a), ca = Math.cos(a), k = this.sideSign * L.side;
    this.p.set(this.c.x + sa * L.ahead * Math.cos(g) + ca * k, this.c.y + Math.sin(g) * L.ahead + L.up, this.c.z - ca * L.ahead * Math.cos(g) + sa * k);
    this.aim(this.c.x, this.c.y, this.c.z); this.point(); this.fov = this.across(L.fov, CAM.tall.lead); this.roll = this.fresh ? num(s.roll) * 0.15 : damp(this.rollWas || 0, num(s.roll) * 0.15, 2, dt); this.rollWas = this.roll;
  }

  /** On a mast behind the fin, looking forward over the whole orbiter. Moves with her, a little softer. */
  tail(s, dt) {
    const T = CAM.tail, v = this.v.set(T.at[0], T.at[1], T.at[2]).applyQuaternion(this.q);
    this.p.set(num(s.pos.x) + v.x, num(s.pos.y) + v.y, num(s.pos.z) + v.z);
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * 7);
    this.az = this.fresh ? s.hdg : wrapPi(this.az + wrapPi(num(s.hdg) - this.az) * k); this.el = this.fresh ? s.pitch + T.down : this.el + (num(s.pitch) + T.down - this.el) * k; this.rollWas = this.fresh ? s.roll : lerp(this.rollWas || 0, num(s.roll), k); this.roll = -this.rollWas; this.fov = this.across(T.fov, CAM.tall.tail); this.dist = 40;
  }
}

// ------------------------------------------------------------------------------------------------ pictures that stand still

/** A camera that stands where somebody has worked out that it should, and glides when it is put somewhere else near by. T = CAM.map or CAM.rest. */
export class SteadyCamera {
  constructor(T) { this.T = T; this.now = new Float64Array(6); this.from = new Float64Array(6); this.to = new Float64Array(6); this.t = this.k = 1; this.set = false; this.time = T.glide; this.late = false; }   // each: position, direction, tilt, lens (degrees). k: how much of the way it has made
  /** cam = { pos, look, fov }. glide = false: be there at once. */
  aim(cam, glide = true) {
    const { from, to, now } = this, dx = cam.look[0] - cam.pos[0], dy = cam.look[1] - cam.pos[1], dz = cam.look[2] - cam.pos[2]; this.time = this.T.glide; this.late = false;
    from.set(now); to.set(cam.pos); to[3] = Math.atan2(dx, -dz); to[4] = Math.atan2(dy, Math.hypot(dx, dz)); to[5] = cam.fov; to[3] = from[3] + wrapPi(to[3] - from[3]);
    if (!glide || !this.set || Math.abs(to[3] - from[3]) > this.T.turn) { now.set(to); this.t = this.k = 1; } else this.t = this.k = 0; this.set = true;       // from the other side of the place it would be a fall, not a glide
  }
  /** Comes from one place to another in so many seconds, slower and slower. */
  arrive(from, cam, time) { this.aim(from, false); this.aim(cam, true); this.time = time; this.late = true; }
  get gliding() { return this.t < 1; }
  step(dt) { if (this.t >= 1) return; this.t = Math.min(1, this.t + dt / this.time); const k = this.k = this.late ? 1 - (1 - this.t) ** 3 : smoothstep(0, 1, this.t), { now, from, to } = this; for (let i = 0; i < 6; i++) now[i] = lerp(from[i], to[i], k); }
  /** The same as { pos, look, fov }. */
  cam() { const [x, y, z, az, tilt, fov] = this.now, far = 1000, flat = Math.cos(tilt) * far; return { pos: [x, y, z], look: [x + Math.sin(az) * flat, y + Math.sin(tilt) * far, z - Math.cos(az) * flat], fov }; }
  /** Puts a three.js camera there. high: m over what is nearest below it. Nothing is much nearer than that, so the near plane is as far away as it can be and depth stays exact out to the last haze. */
  apply(cam, aspect, high = this.now[1]) {
    const n = this.now, T = this.T; cam.position.set(n[0], n[1], n[2]); cam.rotation.set(n[4], -n[3], 0, 'YXZ');
    cam.fov = n[5]; cam.aspect = aspect; cam.near = clamp(high * T.near, T.least, T.most); cam.far = T.far; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  }
}

// ------------------------------------------------------------------------------------------------ replays

/**
 * The cut list of a replay. run = { end, near (s: before that she is too high for a camera on the ground), low (it ended at ground level by the runway), td, tdZ, nose, chute, stop, crash } (s; null when it did not happen).
 * Returns { from, cuts: [{t, shot}], slow: [t0, t1] | null }: `from` is where a replay starts, because nobody wants eight minutes of S-turns.
 */
export function planReplay(run) {
  const cuts = [], end = run.end, add = (t, shot) => { t = Math.max(0, t); while (cuts.length && cuts[cuts.length - 1].t > t - 0.9) cuts.pop(); cuts.push({ t, shot }); };
  const td = run.td;
  // Everything before the last half minute, for those who scrub back.
  const pattern = ['chase', 'flyby', 'lead', 'tower', 'tail', 'flyby'], key = td ?? end;
  let i = 0; for (let t = 0; t < key - 26; t += 10) { if (t < (run.near || 0) && pattern[i % pattern.length] === 'tower') i++; add(t, pattern[i++ % pattern.length]); }
  if (td === null || td === undefined) {
    add(end - 26, 'chase'); add(end - 15, 'tower'); add(end - 5.5, run.low ? 'side' : 'lead');
    return { from: Math.max(0, end - 24), cuts, slow: run.low ? [end - 0.7, end + 1] : null };
  }
  add(td - 26, 'chase'); add(td - 15, 'tower'); add(td - 5.2, 'side');
  if (run.crash) { if (end - td > 5) add(td + 3.6, 'chase'); return { from: Math.max(0, td - 24), cuts, slow: [td - 0.45, Math.min(end, td + 1.1)] }; }
  let t = td + 3.4;
  if (run.nose && run.nose - td > 2.4) { add(t, 'flyby'); }
  if (run.chute) { add(Math.max(td + 2.6, run.chute - 0.7), 'chute'); t = run.chute + 7.5; }
  if (run.stop) {
    const roll = run.stop - t; if (roll > 14) { add(t, 'tower'); if (roll > 26) add(t + roll * 0.42, 'flyby'); add(run.stop - 9, 'wide'); } else if (roll > 4) add(t, 'wide');
    add(run.stop - 1.5, 'rest');
  }
  return { from: Math.max(0, td - 24), cuts, slow: [td - 0.45, td + 1.15] };
}
/** Index of the cut that is on screen at time t. */
export function cutAt(cuts, t) { let i = 0; while (i + 1 < cuts.length && cuts[i + 1].t <= t) i++; return i; }
/** Playback speed: slow motion around the touchdown, eased in and out. */
export function replayRate(slow, t) {
  if (!slow) return 1;
  const k = smoothstep(slow[0] - 0.25, slow[0], t) * (1 - smoothstep(slow[1], slow[1] + 0.5, t));
  return lerp(1, 0.28, k);
}
/** Where the main wheels will probably touch, for the runway-side camera while a run is still being flown. */
export const touchdownGuess = (s) => (s.wowMain ? s.pos.z : Math.min(-760, s.pos.z - s.gs * 2.5));
