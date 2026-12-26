// The missile: ignition, climb, descent, impact, and the end of a base.
import * as THREE from '../../vendor/three.module.min.js';
import { MODE, SHAPE, MARK } from './fx-pools.js';
import { PUFF, SIDE, SIDE_LIT, SIDE_HI, CREAM, WHITE, GOLD, ORANGE, RED, DUST_FLAT, INK, STEEL, ASH } from './fx-kit.js';
import { makeMissile, makePod } from './models.js';
import { RULES } from '../sim/data.js';

const UP = new THREE.Vector3(0, 1, 0), DIR = new THREE.Vector3(), POS = new THREE.Vector3(), Q = new THREE.Quaternion();
const HOLD = 0.3, FALL = 1.25, SKY = 27;
const NOSE = 4.6; // the missile is placed by its tail, and falls drawn at more than twice its size

export class Launch {
  constructor(fx) {
    this.fx = fx; this.live = false; this.t = 0; this.T = RULES.flight; this.by = 0;
    this.from = new THREE.Vector3(); this.to = new THREE.Vector3(); this.top = new THREE.Vector3(); this.end = new THREE.Vector3(); this.last = new THREE.Vector3();
    this.next = 0; this.trail = 0; this.falling = false;
    this.missile = makeMissile(); this.root = this.missile.root; this.root.visible = false; this.root.name = 'fx-missile';
    fx.scene.add(this.root);
  }
  // elapsed > 0 joins a flight already under way (a restored match).
  start(by, T, elapsed = 0) {
    const fx = this.fx;
    this.by = by; this.T = T; this.t = elapsed; this.live = true; this.falling = false; this.next = 0; this.trail = 0;
    this.missile.setSide(by); this.missile.setBurn(0.2);
    fx.siloPos(this.from); fx.basePos(1 - by, this.to);

    fx.marks.add(MARK.zone, this.to.x, this.to.z, 0.5 - Math.min(0.5, elapsed), T - Math.max(0.5, elapsed), 3.5, 3.5, SIDE[by], 0.95, { par: by, y: 0.09, spin: 0.5 });
    if (elapsed > 0.4) return;
    const { x, y, z } = this.from;
    fx.star(x, y + 0.6, z, 3.1, 0.14, GOLD);
    fx.glow(x, y + 0.8, z, 6.5, ORANGE, 0.9, 0.5);
    fx.shock(x, z, 6.2, 0.7, DUST_FLAT, 0.85, 0.02, 0.26);
    fx.shine(x, z, 7, 1.7, ORANGE, 0.95);
    fx.roll(PUFF.roll, 22, x, z, 0.8, 8.5, 1);
    fx.roll(PUFF.fire, 9, x, z, 0.5, 6.5, 0.95);
    fx.light(x, y + 1.6, z, 60, 1.9);
    fx.shake(0.55); fx.after(0.3, 'shake', 0.35); fx.after(0.65, 'shake', 0.25);
  }
  // Where the fall begins: over the silo's side of the target. Toward the far base of an upright board that would be
  // straight away from the camera, a dot behind its own flame, so there it slants in across the screen instead, clear of the smoke over the silo.
  aim() {
    DIR.subVectors(this.from, this.to).setY(0); if (DIR.lengthSq() < 0.01) DIR.set(this.by ? -1 : 1, 0, 0); DIR.normalize();
    if (this.by === 0 && this.fx.ctx?.upright?.()) this.top.set(this.to.x - 6, 21, this.to.z + (this.from.z > 0 ? -9 : 9));
    else if (this.fx.ctx?.upright?.()) this.top.copy(this.to).addScaledVector(DIR, 8.5).setY(SKY);
    else this.top.set(this.to.x + Math.sign(DIR.x || 1) * 12, 20, this.to.z + DIR.z * 4); // seen from the side: a long slant over the board
    DIR.subVectors(this.to, this.top).normalize(); this.end.copy(this.to).setY(0.7).addScaledVector(DIR, -NOSE);
  }
  // Noses along DIR, which the flame and the trail also follow.
  pose(x, y, z, stretch) {
    this.root.position.set(x, y, z); this.root.quaternion.copy(Q.setFromUnitVectors(UP, DIR)); this.root.scale.setScalar(stretch); this.root.visible = true;
    this.last.set(x, y, z);
  }
  // Nested darts drawn for one frame only, so the flame can flicker with the clock.
  flame(x, y, z, len, r) {
    const s = this.fx.sprites, f = 1 + 0.16 * Math.sin(this.t * 71) + 0.1 * Math.sin(this.t * 113);
    const ex = x - DIR.x * len * f, ey = y - DIR.y * len * f, ez = z - DIR.z * len * f;
    s.add(MODE.beam, SHAPE.glow, ex, ey, ez, x, y, z, 0, 0.001, r * 3.6, r * 3.6, -0.8, ORANGE, 0.85, GOLD, 0.35);
    s.add(MODE.beam, SHAPE.dart, ex, ey, ez, x, y, z, 0, 0.001, r * 1.25, r * 1.25, -0.7, ORANGE, 1, ORANGE, 0);
    s.add(MODE.beam, SHAPE.dart, x - DIR.x * len * f * 0.72, y - DIR.y * len * f * 0.72, z - DIR.z * len * f * 0.72, x, y, z, 0, 0.001, r * 0.95, r * 0.95, -0.5, GOLD, 1, GOLD, 0);
    s.add(MODE.beam, SHAPE.dart, x - DIR.x * len * f * 0.42, y - DIR.y * len * f * 0.42, z - DIR.z * len * f * 0.42, x, y, z, 0, 0.001, r * 0.62, r * 0.62, 0, WHITE, 1, WHITE, 0);
  }
  update(dt) {
    if (!this.live) return;
    const fx = this.fx; this.t += dt; this.missile.update(dt);
    const t = this.t, { x, y, z } = this.from, climb = Math.max(0, t - HOLD), h = 0.35 * Math.min(1, t / HOLD) + 7.2 * climb * climb + 1.2 * climb;
    if (!this.falling && t < this.T - FALL) {
      if (h < SKY) {
        const wob = Math.sin(t * 46) * 0.05 * (1 - Math.min(1, climb * 2));
        DIR.set(Math.sin(t * 9) * 0.02, 1, Math.cos(t * 7) * 0.02).normalize();
        this.missile.setBurn(Math.min(1, t * 2));
        const grow = 1.1 + Math.min(1.15, climb * 1.5); // comes up toward the camera
        this.pose(x + wob, h - 0.1, z, grow);
        this.flame(x + wob, h - 0.05, z, 1.3 + Math.min(2, climb * 2.6), 0.3 * grow);
        while (this.trail < h) {
          this.trail += fx.low ? 0.6 : 0.27; const a = fx.rnd(0, 6.283), v = fx.rnd(0.2, 1.5);
          fx.puff(PUFF.plume, x + Math.cos(a) * 0.3, y + this.trail - 0.6, z + Math.sin(a) * 0.3, Math.cos(a) * v, -2.6, Math.sin(a) * v, 0.6 + 0.6 * fx.rnd() + Math.max(0, 0.45 - this.trail * 0.15), 0.05);
        }
      } else this.root.visible = false;
      if (t < 1.3 && (this.next -= dt) <= 0) {
        this.next = 0.09; const k = 1 - t / 1.3;
        fx.roll(PUFF.roll, 5, x, z, 0.7, 5 + 5 * k, 0.65 + 0.4 * k);
        fx.roll(PUFF.blaze, 4, x, z, 0.5, 4 * k + 1, 0.9 * k + 0.4);
      }
      return;
    }
    const k = Math.min(1, (t - (this.T - FALL)) / FALL);
    if (!this.falling) {
      this.falling = true; this.trail = 0; this.aim(); this.last.copy(this.top); this.root.visible = false;
      fx.marks.add(MARK.shadow, this.to.x, this.to.z, 0, FALL + 0.1, 1.2, 2.6, INK, 0.5, { par: 0.2, y: 0.1 });
    }
    if (k >= 1) { this.root.visible = false; return; }
    const e = k * (0.55 + 0.45 * k), px = this.last.x, py = this.last.y, pz = this.last.z;
    POS.lerpVectors(this.top, this.end, e); DIR.subVectors(this.end, this.top).normalize();
    this.pose(POS.x, POS.y, POS.z, 2.2);
    this.flame(POS.x, POS.y, POS.z, 3.4, 0.56);
    const step = Math.hypot(POS.x - px, POS.y - py, POS.z - pz), gap = fx.low ? 1.1 : 0.55;
    for (this.trail += step; this.trail > gap; this.trail -= gap) {
      const q = this.trail / Math.max(step, 0.01);
      fx.puff(PUFF.haze, POS.x - (POS.x - px) * q - DIR.x * 2, POS.y - (POS.y - py) * q - DIR.y * 2, POS.z - (POS.z - pz) * q - DIR.z * 2, fx.rnd(-0.4, 0.4), 0, fx.rnd(-0.4, 0.4), 2.4);
    }
  }
  impact(side) {
    this.live = false; this.root.visible = false;
    const p = this.fx.basePos(side, this.to);
    this.cataclysm(p.x, p.z, 1, side);
  }
  // size 1 is a missile hit; the end of a base goes to 1.55.
  cataclysm(x, z, size, side) {
    const fx = this.fx, s = size;
    fx.star(x, 1.2, z, 6 * s, 0.16, GOLD);
    fx.glow(x, 1.6, z, 12 * s, ORANGE, 0.95, 0.42);
    fx.glow(x, 1.4, z, 6.5 * s, CREAM, 1, 0.24);
    // Fireball, then the stalk and cap that carry it upward.
    fx.burst(PUFF.inferno, 36 * s, x, 0.3, z, 10.5 * s, 4.5, 0.8 * s, 0.4 + 0.5 * s);
    fx.burst(PUFF.fire, 20, x, 0.4, z, 12 * s, 7, 0.6 * s, 1.5 * s, 0.03);
    for (let i = fx.many(15 * s); i > 0; i--) fx.puff(PUFF.inferno, x + fx.rnd(-0.6, 0.6) * s, 0.4, z + fx.rnd(-0.6, 0.6) * s, fx.rnd(-1.2, 1.2), fx.rnd(6, 19) * s, fx.rnd(-1.2, 1.2), 0.8 * s, fx.rnd(0.04, 0.34));
    for (let i = fx.many(22 * s), n = i; i > 0; i--) { const a = (i / n) * 6.283, v = (i & 1 ? 9 : 5.5) * s; fx.puff(PUFF.inferno, x, 3 * s, z, Math.cos(a) * v, (i & 1 ? 5 : 8) * s, Math.sin(a) * v, 0.35 + 0.52 * s, 0.24 + fx.rnd(0, 0.1)); }
    for (let i = fx.many(11 * s), n = i; i > 0; i--) { const a = i * 2.4, v = Math.sqrt(i / n) * 3.4 * s; fx.billow(PUFF.pall, x + Math.cos(a) * v * 0.4, fx.rnd(0.8, 2) * s, z + Math.sin(a) * v * 0.4, Math.cos(a) * v, fx.rnd(1, 4.5), Math.sin(a) * v, 0.5 + 0.24 * s, fx.rnd(0.35, 0.6)); }
    // Shock front with a wall of dust behind it.
    fx.shock(x, z, 10.5 * s, 0.75, WHITE, 0.95, 0, 0.2);
    fx.shock(x, z, 7 * s, 1.0, SIDE_HI[1 - side], 0.7, 0.12, 0.12);
    fx.roll(PUFF.roll, 38 * s, x, z, 1 * s, 15 * s, 0.42 + 0.26 * s, 0.02, fx.dustA, fx.dustB);
    fx.roll(PUFF.roll, 20 * s, x, z, 0.8 * s, 9 * s, 0.42 + 0.28 * s, 0.12);
    fx.shine(x, z, 9 * s, 1.5, ORANGE, 1);
    fx.scorch(x, z, 3.1 * s, 26);
    // Debris: base plates in the owner's colour, dark steel, and burning lumps.
    fx.chunks(26 * s, x, 1, z, 9.5 * s, 13 * s, 1.9, SIDE_LIT[side], STEEL, 0.25, 0, 2.6);
    fx.chunks(16 * s, x, 0.8, z, 6.5 * s, 15 * s, 1.4, ASH, STEEL, 0.6, 0.05, 2.4);
    fx.sparks(26 * s, x, 1, z, 14 * s, 12, 1.8, ORANGE, 0, 0.75);
    this.embers(x, z, s);
    fx.jet('burning', x, 0.6, z, 5.5 * s, 1.1 * s, side);
    fx.light(x, 3, z, 120 * s, 1.4);
    fx.shake(1); fx.after(0.22, 'shake', 0.6); fx.after(0.5, 'shake', 0.35);
  }
  embers(x, z, s) {
    const fx = this.fx;
    for (let i = fx.many(40 * s); i > 0; i--) {
      const a = fx.rnd(0, 6.283), v = fx.rnd(0.8, 4.4) * s;
      fx.sprites.add(MODE.spark, SHAPE.round, x + Math.cos(a) * v * 0.5, fx.rnd(2, 5) * s, z + Math.sin(a) * v * 0.5, Math.cos(a) * v, fx.rnd(1, 5), Math.sin(a) * v, fx.rnd(0.25, 0.8), fx.rnd(1.6, 3.2), 0.08, 0.045, 0.035, fx.rnd() > 0.4 ? ORANGE : RED, 1, GOLD, 0.3, 0, fx.rnd(1.4, 2.6), 0.2);
    }
  }
  // A base going up: secondaries walk across it, then everything goes at once.
  over(side, byMissile) {
    const fx = this.fx, p = fx.basePos(side, this.to), d = byMissile ? 0.45 : 0;
    this.live = false; this.root.visible = false;
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4 + 0.6, r = 1.1 + (i % 3) * 0.5;
      fx.after(d + 0.05 + i * 0.16, 'secondary', p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, 0.85 + (i % 2) * 0.35, side);
    }
    fx.after(d + 1.3, 'finish', p.x, p.z, side);
  }
  clear() { this.live = false; this.root.visible = false; }
  dispose() { this.root.removeFromParent(); this.missile.dispose(); }
}

const STAY = 1.25;
// A drop pod: falls hatches-up, bursts open, and is gone once the squad has stepped out.
export class Pod {
  constructor(fx, side) {
    this.fx = fx; this.model = makePod(side); this.root = this.model.root; this.root.visible = false; this.root.name = 'fx-pod'; this.t = -1;
    fx.scene.add(this.root);
  }
  fall(x, y, z, ux, uy, uz) {
    this.t = -1; this.model.setOpen(0); this.model.update(0); this.root.visible = true; this.root.scale.setScalar(1.25);
    this.root.position.set(x, y, z); this.root.quaternion.setFromUnitVectors(UP, DIR.set(-ux, -uy, -uz));
  }
  land(x, z) { this.t = 0; this.root.visible = true; this.root.position.set(x, 0, z); this.root.quaternion.identity(); }
  update(dt) {
    if (this.t < 0) return;
    this.t += dt; const k = this.t / STAY;
    if (k >= 1) { this.t = -1; this.root.visible = false; return; }
    this.model.setOpen(Math.min(1, Math.max(0, this.t - 0.12) / 0.28)); this.model.update(dt);
    const out = Math.max(0, (k - 0.72) / 0.28); this.root.position.y = -1.2 * out * out; this.root.scale.setScalar(1.25 * (1 - 0.35 * out));
  }
  clear() { this.t = -1; this.root.visible = false; }
  dispose() { this.root.removeFromParent(); this.model.dispose(); }
}
