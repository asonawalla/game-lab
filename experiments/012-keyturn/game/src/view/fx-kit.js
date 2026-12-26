// The vocabulary the effects are written in: puffs, chunks, sparks, glows, ground marks,
// composite blasts, things in flight, repeating emitters and a small timeline.
import * as THREE from '../../vendor/three.module.min.js';
import { Puffs, Chips, Sprites, Marks, MODE, SHAPE, MARK, lit, flat } from './fx-pools.js';
import { Flight } from './fx-props.js';

export const SIDE_HEX = [0x2f8bff, 0xf03c1e];
export const SIDE = SIDE_HEX.map(flat), SIDE_HI = [flat(0x9cc6ff), flat(0xffb39f)], SIDE_LIT = SIDE_HEX.map(lit);
export const CREAM = flat(0xfff4d2), WHITE = flat(0xffffff), GOLD = flat(0xffc23d), ORANGE = flat(0xff8a24), RED = flat(0xff3b1f), BRASS = flat(0xe0ae3a);
export const MEND = flat(0x35d183), MEND_HI = flat(0xd9ffe6), VOLT = flat(0x3cc3ff), INK = flat(0x17130f), DUST_FLAT = flat(0xfffaf0);
export const STEEL = lit(0x3a3734), ASH = lit(0x6d665f), BRASS_LIT = lit(0xe8ae2e), EARTH = lit(0x7a5b3e), CRYSTAL = lit(0x58e0b4), CRYSTAL_HI = lit(0xb6ffe2);

const DUST = { salt: [0xd8c6a2, 0xe9dcc0], rust: [0xd9945f, 0xecbb8e], delta: [0xb79c68, 0xcdb98a], tundra: [0xd3dfe4, 0xf1f6f7], night: [0x9fb0c6, 0xbccadb] };
const puffOf = (o) => ({ life: 0.8, vary: 0.44, s0: 0.12, s1: 0.3, drag: 3.5, lift: 0.5, hot: 0, ...o, a: lit(o.a), b: lit(o.b ?? o.a) });
export const PUFF = {
  pop: puffOf({ life: 0.34, s0: 0.1, s1: 0.3, drag: 7, lift: 0.8, hot: 0.95, a: 0x8a5a3a }),
  fire: puffOf({ life: 0.85, s0: 0.14, s1: 0.5, drag: 4.5, lift: 1.5, hot: 0.55, a: 0x5a514a, b: 0x3f3a36 }),
  blaze: puffOf({ life: 0.6, s0: 0.2, s1: 0.34, drag: 2, lift: 2, hot: 0.72, a: 0x4a4440 }),
  smoke: puffOf({ life: 1.35, s0: 0.12, s1: 0.42, drag: 2.6, lift: 1.25, a: 0x4c4744, b: 0x8a837b }),
  wisp: puffOf({ life: 0.6, s0: 0.08, s1: 0.22, drag: 2.6, lift: 1.4, a: 0x6a645e, b: 0xa39c93 }),
  haze: puffOf({ life: 0.42, s0: 0.05, s1: 0.17, drag: 3, lift: 0.4, a: 0xf1ebdf, b: 0xd2cabd }),
  gun: puffOf({ life: 0.45, s0: 0.1, s1: 0.26, drag: 6, lift: 0.5, hot: 0.22, a: 0xd9cfbd, b: 0xa39b8f }),
  dust: puffOf({ life: 0.8, s0: 0.08, s1: 0.32, drag: 4, lift: 0.25, a: 0xd8c6a2, b: 0xe9dcc0 }),
  steam: puffOf({ life: 1.0, s0: 0.1, s1: 0.42, drag: 3, lift: 1.3, a: 0xf6f4ee, b: 0xdfe3e2 }),
  flak: puffOf({ life: 0.55, s0: 0.12, s1: 0.27, drag: 5, lift: 0.1, hot: 0.2, a: 0x3d3a3b, b: 0x77716f }),
  flame: puffOf({ life: 0.4, s0: 0.07, s1: 0.36, drag: 0.6, lift: 0.9, hot: 0.92, a: 0x4a4038 }),
  spray: puffOf({ life: 0.7, s0: 0.1, s1: 0.24, drag: 1.2, lift: -3, a: 0xd7f0f2, b: 0x8fcad6 }),
  plume: puffOf({ life: 1.75, vary: 1.2, s0: 0.34, s1: 0.92, drag: 0.9, lift: 1.5, hot: 0.2, a: 0xf6f0e6, b: 0xd9d3c9 }),
  roll: puffOf({ life: 1.0, vary: 0.7, s0: 0.3, s1: 0.9, drag: 1.9, lift: 0.7, a: 0xfbf5e9, b: 0xe6dfd2 }),
  inferno: puffOf({ life: 1.35, vary: 0.9, s0: 0.4, s1: 0.98, drag: 3.1, lift: 1.9, hot: 0.6, a: 0x6a5f56, b: 0x8a8178 }),
  pall: puffOf({ life: 2.7, vary: 1.1, s0: 0.3, s1: 0.86, drag: 1.5, lift: 1.7, a: 0x5a534e, b: 0xa79f96 }),
};

export class Kit {
  constructor(scene, { quality = 'high' } = {}) {
    const low = (this.low = quality === 'low'), clock = (this.clock = { value: 0 });
    this.scene = scene; this.thin = low ? 0.5 : 1; this.calm = false;
    this.puffs = new Puffs(low ? 160 : 380, clock, true, !low);
    this.specks = new Puffs(low ? 200 : 560, clock, false, false);
    this.chips = new Chips(low ? 110 : 300, clock, !low);
    this.sprites = new Sprites(low ? 240 : 560, clock);
    this.marks = new Marks(low ? 90 : 150, clock);
    this.pools = [this.puffs, this.specks, this.chips, this.sprites, this.marks];
    for (const p of this.pools) scene.add(p.mesh);
    this.flight = new Flight(scene, 40, SIDE_HEX);
    this.lamp = null;
    if (!low) { this.lamp = new THREE.PointLight(0xff7430, 0, 16, 1.6); this.lamp.name = 'fx-lamp'; scene.add(this.lamp); }
    this.lampT = 0; this.lampLife = 1; this.lampPower = 0;
    this.shots = Array.from({ length: 56 }, () => ({ live: false, kind: 'rocket', t: 0, T: 1, sx: 0, sy: 0, sz: 0, tx: 0, ty: 0, tz: 0, x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, id: 0, arc: 0, curl: 0, side: 0, size: 1, gap: 0, tumble: 0, end: 0 }));
    this.jets = Array.from({ length: 40 }, () => ({ live: false, kind: '', t: 0, life: 1, next: 0, x: 0, y: 0, z: 0, size: 1, side: 0, id: 0 }));
    this.cues = Array.from({ length: 96 }, () => ({ live: false, t: 0, fn: '', a: 0, b: 0, c: 0, d: 0, e: 0 }));
    this.terrain = null; this.seed = 7;
    this.dustA = PUFF.dust.a; this.dustB = PUFF.dust.b;
  }
  // Optional: matches dust to the ground and turns impacts on water into splashes.
  setMap(map) {
    const [a, b] = DUST[map?.theme] || DUST.salt;
    this.dustA = lit(a); this.dustB = lit(b); this.terrain = map?.terrain || null;
  }

  // ---------- chance and counts ----------
  rnd(a = 0, b = 1) {
    let t = (this.seed = (this.seed + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return a + (b - a) * (((t ^ (t >>> 14)) >>> 0) / 4294967296);
  }
  // Fewer particles on low quality and when the board is already busy.
  many(n) { return Math.max(1, Math.round(n * this.thin * (1 - 0.5 * Math.max(this.puffs.load, this.specks.load) ** 2))); }

  // ---------- timeline ----------
  after(delay, fn, a = 0, b = 0, c = 0, d = 0, e = 0) {
    for (const q of this.cues) if (!q.live) { q.live = true; q.t = delay; q.fn = fn; q.a = a; q.b = b; q.c = c; q.d = d; q.e = e; return; }
  }
  jet(kind, x, y, z, life, size = 1, side = 0, id = 0) {
    for (const j of this.jets) if (!j.live) { j.live = true; j.kind = kind; j.x = x; j.y = y; j.z = z; j.t = 0; j.next = 0; j.life = life; j.size = size; j.side = side; j.id = id; return j; }
    return null;
  }
  shake(a) { this.ctx?.shake?.(this.calm ? a * 0.3 : a); }
  light(x, y, z, power, life, color = 0xff7430) {
    if (!this.lamp || power < this.lamp.intensity) return;
    this.lamp.position.set(x, y, z); this.lamp.color.setHex(color); this.lampPower = power; this.lampLife = life; this.lampT = 0; this.lamp.intensity = power;
  }

  // ---------- particles ----------
  puff(p, x, y, z, vx, vy, vz, s = 1, delay = 0, a = p.a, b = p.b) {
    const r = p.s1 * s * this.rnd(0.72, 1.28);
    (r < 0.34 ? this.specks : this.puffs).add(x, y, z, vx, vy, vz, delay, p.life * (1 + p.vary * (this.rnd() - 0.5)), p.s0 * s, r, p.drag, p.lift, a, b, p.hot, this.rnd());
  }
  dust(x, y, z, vx, vy, vz, s = 1, delay = 0) { this.puff(PUFF.dust, x, y, z, vx, vy, vz, s, delay, this.dustA, this.dustB); }
  burst(p, n, x, y, z, speed, up, spread, s = 1, delay = 0, a = p.a, b = p.b) {
    for (let i = this.many(n); i > 0; i--) {
      const an = this.rnd(0, 6.283), h = this.rnd(), k = Math.sqrt(1 - h * h * 0.8), v = speed * this.rnd(0.45, 1), r = spread * this.rnd();
      const cx = Math.cos(an) * k, cz = Math.sin(an) * k;
      this.puff(p, x + cx * r, y + h * r * 0.6, z + cz * r, cx * v, h * v * 0.7 + up * this.rnd(0.4, 1), cz * v, s, delay + this.rnd(0, 0.03), a, b);
    }
  }
  // Three puffs of falling size that travel together: smoke seen up close needs lobes, or it reads as balls.
  billow(p, x, y, z, vx, vy, vz, s, delay = 0, a = p.a, b = p.b) {
    const r = p.s1 * s * 0.85, an = this.rnd(0, 6.283);
    this.puff(p, x, y, z, vx, vy, vz, s, delay, a, b);
    for (let i = 1; i < 3; i++) this.puff(p, x + Math.cos(an + i * 2.3) * r, y + this.rnd(-0.3, 0.4) * r, z + Math.sin(an + i * 2.3) * r, vx, vy, vz, s * (0.95 - i * 0.2), delay, a, b);
  }
  // Dust or smoke rolling outward along the ground.
  roll(p, n, x, z, r, speed, s = 1, delay = 0, a = p.a, b = p.b) {
    n = this.many(n); const off = this.rnd(0, 6.283);
    for (let i = 0; i < n; i++) {
      const an = off + ((i + this.rnd(-0.5, 0.5)) / n) * 6.283, v = speed * this.rnd(0.62, 1.2), c = Math.cos(an), w = Math.sin(an);
      this.puff(p, x + c * r, 0.1 * s, z + w * r, c * v, this.rnd(0.1, 0.9), w * v, s * this.rnd(0.55, 1.2), delay + this.rnd(0, 0.05), a, b);
    }
  }
  dustRing(n, x, z, r, speed, s = 1, delay = 0) { this.roll(PUFF.dust, n, x, z, r, speed, s, delay, this.dustA, this.dustB); }
  chunks(n, x, y, z, speed, up, s, colA, colB = STEEL, hot = 0, delay = 0, life = 1.5) {
    for (let i = this.many(n); i > 0; i--) {
      const an = this.rnd(0, 6.283), v = speed * this.rnd(0.35, 1), w = s * this.rnd(0.7, 1.3), rod = this.rnd();
      this.chips.add(x + Math.cos(an) * 0.15 * s, y, z + Math.sin(an) * 0.15 * s, Math.cos(an) * v, up * this.rnd(0.45, 1), Math.sin(an) * v, delay, life * this.rnd(0.75, 1.25),
        w * (rod > 0.7 ? 0.38 : 0.24), w * (rod > 0.7 ? 0.1 : 0.17), w * this.rnd(0.15, 0.27), this.rnd(9, 22), rod < 0.55 ? colA : colB, hot, this.rnd(-1, 1), this.rnd(-1, 1), this.rnd(-1, 1), 0.05);
    }
  }
  sparks(n, x, y, z, speed, up, s, col, delay = 0, life = 0.4, gravity = 9, core = CREAM) {
    for (let i = this.many(n); i > 0; i--) {
      const an = this.rnd(0, 6.283), v = speed * this.rnd(0.4, 1);
      this.sprites.add(MODE.spark, SHAPE.dart, x, y, z, Math.cos(an) * v, up * this.rnd(0.1, 1), Math.sin(an) * v, delay, life * this.rnd(0.6, 1.2), 0.055 * s, 0.03 * s, 0.05, col, 1, core, 0.25, 0, gravity, 0.3);
    }
  }
  glow(x, y, z, r, col, alpha, life, delay = 0, additive = 0.2) { this.sprites.add(MODE.still, SHAPE.glow, x, y, z, 0, 0, 0, delay, life, r * 0.7, r, 0, col, this.calm ? alpha * 0.5 : alpha, CREAM, additive, 0, 0, r * 0.6); }
  star(x, y, z, r, life, col = GOLD, delay = 0) { this.sprites.add(MODE.still, SHAPE.star, x, y, z, 0, 0, 0, delay, life, r * 0.65, r, 0, col, 1, WHITE, 0.1, this.rnd(0, 6.283), 0, Math.min(1.6, r)); }
  shock(x, z, r, life, col = DUST_FLAT, alpha = 0.8, delay = 0, width = 0.3) { this.marks.add(MARK.shock, x, z, delay, life, r * 0.15, r, col, alpha, { par: width, y: 0.07 }); }
  scorch(x, z, r, life = 11, delay = 0) { this.marks.add(MARK.scorch, x, z, delay, life, r * 0.9, r, INK, 0.62, { par: Math.floor(this.rnd(0, 99)), rot: this.rnd(0, 6), y: 0.035 }); }
  shine(x, z, r, life, col = ORANGE, alpha = 0.7, delay = 0) { this.marks.add(MARK.glow, x, z, delay, life, r * 0.8, r, col, alpha, { glow: 0.2, y: 0.06 }); }

  // ---------- composites ----------
  // size 1 is a tank going up. Reads as: crisp flash, fireball, debris, ring, smoke, scorch.
  blast(x, y, z, size, side = -1, { delay = 0, scorch = 1, debris = 10, smoke = 5, shake = 0 } = NONE) {
    this.glow(x, y + 0.3 * size, z, 2.1 * size, ORANGE, 0.7, 0.3, delay);
    this.star(x, y + 0.25 * size, z, 1.55 * size, 0.1, GOLD, delay);
    this.burst(PUFF.fire, 7 + 9 * size, x, y + 0.15, z, 5.6 * size, 2.6 * size, 0.3 * size, 0.5 + 0.42 * size, delay);
    this.burst(PUFF.smoke, 1 + smoke * size, x, y + 0.4 * size, z, 1.6, 1.6, 0.45 * size, 0.4 + 0.6 * size, delay + 0.14);
    if (debris) this.chunks(debris * size, x, y + 0.25, z, 4.2 * Math.sqrt(size), 6.4 * Math.sqrt(size), 0.75 + 0.45 * size, side >= 0 ? SIDE_LIT[side] : ASH, STEEL, 0.3, delay);
    this.sparks(6 * size, x, y + 0.3, z, 6 * Math.sqrt(size), 5, 1 + size * 0.3, ORANGE, delay, 0.5);
    this.shock(x, z, 2.1 * size, 0.42, DUST_FLAT, 0.85, delay, 0.32);
    this.shine(x, z, 2.6 * size, 0.4, ORANGE, 0.8, delay);
    if (scorch) this.scorch(x, z, 0.8 * size * scorch, 11, delay);
    if (!delay) { if (size > 0.8) this.light(x, y + 1.2, z, 11 * size, 0.3 + 0.1 * size); if (shake) this.shake(shake); }
  }
  // A shot landing: over in a third of a second, so the unit underneath stays readable.
  smack(x, y, z, size, air = false) {
    this.glow(x, y, z, 1.7 * size, ORANGE, 0.6, 0.2);
    this.star(x, y + 0.1, z, 1.25 * size, 0.09, GOLD);
    this.burst(PUFF.pop, 4 + 5 * size, x, y, z, 6 * size, 1.4, 0.15, 0.55 + 0.55 * size);
    this.burst(PUFF.wisp, 3, x, y + 0.2, z, 1.4, 1.2, 0.3, 0.6 + 0.4 * size, 0.1);
    this.chunks(2 + 3 * size, x, y, z, 3.4, 5, 0.42 + 0.25 * size, ASH, STEEL, 0.5, 0, 0.6);
    if (!air) { this.shock(x, z, 1.9 * size, 0.32, DUST_FLAT, 0.85, 0, 0.3); this.scorch(x, z, 0.5 * size, 7); }
  }

  // ---------- in flight ----------
  shoot(kind, a, b, T, side, { arc = 0, curl = 0, size = 1, id = 0, tumble = 0, end = 0 } = NONE) {
    for (const s of this.shots) if (!s.live) {
      s.live = true; s.kind = kind; s.t = 0; s.T = Math.max(0.05, T); s.sx = s.x = s.lx = a.x; s.sy = s.y = s.ly = a.y; s.sz = s.z = s.lz = a.z; s.tx = b.x; s.ty = b.y; s.tz = b.z;
      s.arc = arc; s.curl = curl; s.size = size; s.id = id; s.side = side; s.tumble = tumble; s.end = end; s.gap = 0; return s;
    }
    return null;
  }

  advanceLamp(dt) {
    if (!this.lamp || !this.lampPower) return;
    this.lampT += dt; const k = this.lampT / this.lampLife;
    if (k >= 1) { this.lampPower = 0; this.lamp.intensity = 0; } else this.lamp.intensity = this.lampPower * (1 - k) * (1 - k);
  }
  advanceCues(dt) {
    for (let i = 0; i < this.cues.length; i++) {
      const q = this.cues[i];
      if (q.live && (q.t -= dt) <= 0) { q.live = false; this[q.fn](q.a, q.b, q.c, q.d, q.e); }
    }
  }
  flush() { for (let i = 0; i < this.pools.length; i++) this.pools[i].flush(); }
  clear() {
    this.clock.value = 0;
    for (const p of this.pools) p.clear();
    for (const s of this.shots) s.live = false;
    for (const j of this.jets) j.live = false;
    for (const q of this.cues) q.live = false;
    this.flight.begin(); this.flight.end();
    if (this.lamp) { this.lamp.intensity = 0; this.lampPower = 0; }
  }
  dispose() {
    this.clear();
    for (const p of this.pools) { p.mesh.removeFromParent(); p.dispose(); }
    this.flight.dispose(); this.lamp?.removeFromParent(); this.lamp?.dispose();
  }
}
const NONE = {};
