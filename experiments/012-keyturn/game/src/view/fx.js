// Turns sim events into visuals. See fx-kit.js for the primitives and fx-launch.js for the missile.
import * as THREE from '../../vendor/three.module.min.js';
import { MODE, SHAPE, MARK } from './fx-pools.js';
import { Kit, PUFF, CRYSTAL, CRYSTAL_HI, SIDE, SIDE_HI, SIDE_LIT, CREAM, WHITE, GOLD, ORANGE, BRASS, MEND, MEND_HI, VOLT, DUST_FLAT, STEEL, ASH, BRASS_LIT, EARTH } from './fx-kit.js';
import { Launch, Pod } from './fx-launch.js';
import { RULES, UNITS, STRUCTURES, COMMANDERS, TICK } from '../sim/data.js';

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(), H = new THREE.Vector3();
// Seconds between the `fire` event and the tick that lands the `hit`.
const landing = (time) => Math.max(TICK, (Math.ceil(time / TICK - 1e-6) - 1) * TICK);
const BOLT = [SHAPE.round, SHAPE.dart];
const AREA = [1.05, 3.05, 5.05]; // world radius that encloses 0, 1 and 2 rings of hexes
const WRECK = { dingo: 0.8, bastion: 1.15, hailstorm: 1, longbow: 1, aegis: 1, harvester: 1.2, kestrel: 1, swift: 0.85, anvil: 1.3, tender: 0.75, wasp: 0.5 };

export class Fx extends Kit {
  constructor(scene, opts) {
    super(scene, opts);
    this.ctx = null; this.crew = new Map();
    this.baseAim = [new THREE.Vector3(), new THREE.Vector3()]; this.baseAimT = [-9, -9];
    this.launch = new Launch(this); this.pods = [new Pod(this, 0), new Pod(this, 1)];
  }
  event(ev, ctx) { this.ctx = ctx; this[ON[ev.type]]?.(ev, ctx); }
  update(dt) {
    if (dt > 0) {
      this.clock.value += dt;
      this.advanceCues(dt); this.advanceJets(dt); this.advanceShots(dt); this.launch.update(dt); this.pods[0].update(dt); this.pods[1].update(dt); this.advanceLamp(dt);
    }
    this.flush();
  }
  clear() { super.clear(); this.launch.clear(); this.pods[0].clear(); this.pods[1].clear(); this.crew.clear(); this.baseAimT.fill(-9); }
  dispose() { super.dispose(); this.launch.dispose(); this.pods[0].dispose(); this.pods[1].dispose(); }

  // ---------- where things are ----------
  basePos(side, out) { return this.ctx.basePos(side, out) || out; }
  siloPos(out) {
    const s = this.ctx.silo, p = s?.root?.position || s?.position || s;
    return p && p.x !== undefined ? out.set(p.x, Math.max(0.5, p.y || 0), p.z) : out.set(0, 0.5, 0);
  }
  // Middle of a unit's body; falls back to the cell when it has already left the board.
  body(id, cell, out, air = false) {
    if (id > 0 && this.ctx.unitPos(id, out)) { if (out.y < 1) out.y += 0.5; return true; }
    this.ctx.cellPos(cell, out); out.y = air ? 1.5 : 0.5; return false;
  }
  wet(cell) { return this.terrain?.[cell] === '~'; }

  // ---------- shots ----------
  onFire(ev, ctx) {
    this.crew.set(ev.id, ev.side); // a restored match has units that never sent `deploy`
    if (!ctx.muzzle(ev.id, A)) { ctx.cellPos(ev.from, A); A.y = UNITS[ev.unit].layer === 'air' ? 1.45 : 0.7; }
    if (ev.target === -1) {
      this.basePos(1 - ev.side, B); D.subVectors(A, B).setY(0).normalize();
      B.addScaledVector(D, 0.85); B.y = this.rnd(0.5, 1.3); B.x += this.rnd(-0.35, 0.35); B.z += this.rnd(-0.45, 0.45);
      this.baseAim[1 - ev.side].copy(B); this.baseAimT[1 - ev.side] = this.clock.value;
    } else this.body(ev.target, ev.cell, B, UNITS[ev.unit].vs.air > 1);
    D.subVectors(B, A); const far = Math.max(0.1, D.length()); D.divideScalar(far);
    this[SHOT[ev.shot]](ev, landing(ev.time), far);
  }
  // Staggered tracers. Ours are round, theirs are darts.
  volley(n, side, gap, r, len, spread, off = 0) {
    for (let i = 0; i < n; i++) {
      const s = ((i % 2) * 2 - 1) * off, wx = -D.z * s, wz = D.x * s;
      this.sprites.add(MODE.bolt, BOLT[side], A.x + wx, A.y, A.z + wz, B.x + this.rnd(-spread, spread), B.y + this.rnd(-spread, spread), B.z + this.rnd(-spread, spread), i * gap, 0.1, side ? r * 1.25 : r, side ? r * 1.25 : r, side ? len * 1.15 : len, SIDE[side], 1, CREAM, 0, 0, 0, 0.2);
    }
  }
  flashAt(r, life = 0.07) {
    this.star(A.x + D.x * r * 0.5, A.y + D.y * r * 0.5, A.z + D.z * r * 0.5, r, life);
    this.glow(A.x, A.y, A.z, r * 1.7, ORANGE, 0.5, life * 1.6);
  }
  shotBullet(ev) {
    const t = ev.unit;
    if (t === 'swift') this.volley(4, ev.side, 0.03, 0.1, 1.5, 0.12, 0.2);
    else if (t === 'wasp') this.volley(3, ev.side, 0.04, 0.085, 0.6, 0.3, 0.3);
    else if (t === 'dingo') this.volley(2, ev.side, 0.07, 0.115, 1, 0.16);
    else this.volley(t === 'rifle' ? 3 : 2, ev.side, 0.055, 0.1, 0.75, 0.16, t === 'rifle' ? 0.16 : 0.06);
    this.flashAt(t === 'dingo' ? 0.5 : 0.4);
  }
  shotSniper(ev) {
    this.flashAt(0.62, 0.09);
    this.sprites.add(MODE.beam, SHAPE.round, A.x, A.y, A.z, B.x, B.y, B.z, 0, 0.5, 0.11, 0.03, 0, SIDE[ev.side], 1, WHITE, 0, 0, 0, 0.2);
    this.sprites.add(MODE.beam, SHAPE.glow, A.x, A.y, A.z, B.x, B.y, B.z, 0, 0.24, 0.34, 0.12, 0, SIDE[ev.side], 0.8, SIDE_HI[ev.side], 0.3, 0, 0, 0.1);
    for (let i = 0; i < 3; i++) this.puff(PUFF.gun, A.x, A.y, A.z, D.x * (3 + i * 2) + this.rnd(-0.4, 0.4), 0.2, D.z * (3 + i * 2) + this.rnd(-0.4, 0.4), 0.7);
  }
  shotRocket(ev, T, far) {
    const air = ev.unit === 'kestrel', n = air ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const s = air ? (i ? 0.3 : -0.3) : 0;
      C.set(A.x - D.z * s, A.y, A.z + D.x * s);
      this.shoot('rocket', C, B, T, ev.side, { arc: air ? -0.12 : 0.16 * far, curl: air ? s * 1.6 : this.rnd(-0.35, 0.35), id: ev.target, size: air ? 0.9 : 1.05 });
    }
    this.flashAt(0.5);
    for (let i = this.many(4); i > 0; i--) this.puff(PUFF.gun, A.x, A.y, A.z, -D.x * this.rnd(2, 5) + this.rnd(-0.6, 0.6), 0.3, -D.z * this.rnd(2, 5) + this.rnd(-0.6, 0.6), 0.9);
  }
  shotShell(ev, T) {
    const big = ev.unit === 'colossus', r = big ? 1.25 : 0.85;
    this.flashAt(r, 0.09);
    this.sprites.add(MODE.bolt, BOLT[ev.side], A.x, A.y, A.z, B.x, B.y, B.z, 0, T + 0.02, big ? 0.2 : 0.14, big ? 0.2 : 0.14, big ? 1.6 : 1.1, SIDE[ev.side], 1, CREAM, 0, 0, 0, 0.3);
    this.sprites.add(MODE.beam, SHAPE.glow, A.x, A.y, A.z, B.x, B.y, B.z, 0.02, 0.26, big ? 0.3 : 0.2, 0.08, 0, CREAM, 0.55, WHITE, 0.3, 0, 0, 0.1);
    for (let i = this.many(big ? 9 : 6); i > 0; i--) {
      const v = this.rnd(2, 8), w = this.rnd(-1.6, 1.6);
      this.puff(PUFF.gun, A.x, A.y, A.z, D.x * v - D.z * w, this.rnd(0, 0.7), D.z * v + D.x * w, big ? 1.6 : 1.1);
    }
    this.dustRing(big ? 8 : 5, A.x - D.x * 0.7, A.z - D.z * 0.7, 0.5, 2.4, big ? 1.1 : 0.8);
    if (big) this.shake(0.12);
  }
  shotFlame(ev, T, far) {
    const n = this.many(8), v = far / 0.3;
    for (let i = 0; i < n; i++) {
      const w = this.rnd(-0.5, 0.5), k = v * this.rnd(0.85, 1.1);
      this.puff(PUFF.flame, A.x, A.y, A.z, D.x * k - D.z * w, D.y * k + this.rnd(-0.1, 0.4), D.z * k + D.x * w, this.rnd(0.8, 1.15), (i / n) * 0.3);
    }
    this.glow(A.x + D.x * 0.4, A.y, A.z + D.z * 0.4, 0.7, ORANGE, 0.7, 0.3);
    this.shine(A.x + D.x * far * 0.6, A.z + D.z * far * 0.6, 1.3, 0.35, ORANGE, 0.55);
  }
  shotFlak(ev) {
    this.volley(4, ev.side, 0.035, 0.1, 0.8, 0.4, 0.22);
    this.flashAt(0.5);
    if (B.y < 1) return;
    for (let i = this.many(3); i > 0; i--) {
      const x = B.x + this.rnd(-0.75, 0.75), y = B.y + this.rnd(-0.35, 0.55), z = B.z + this.rnd(-0.75, 0.75), t = this.rnd(0.05, 0.3);
      this.star(x, y, z, 0.36, 0.06, GOLD, t);
      for (let j = 0; j < 3; j++) this.puff(PUFF.flak, x, y, z, this.rnd(-1.4, 1.4), this.rnd(-0.6, 1), this.rnd(-1.4, 1.4), 0.8, t);
    }
  }
  shotArty(ev, T, far) {
    this.ctx.cellPos(ev.cell, C); if (ev.target === -1) C.copy(B).setY(0);
    this.shoot('shell', A, H.copy(C).setY(0.1), T, ev.side, { arc: 2.6 + far * 0.42, size: 1.5 });
    this.marks.add(MARK.charge, C.x, C.z, 0, T + 0.05, 1.5, 0.95, SIDE[ev.side], 0.85, { par: (ev.side ? -1 : 1) / T, y: 0.08 });
    this.flashAt(1.05, 0.1);
    this.star(A.x, A.y + 0.2, A.z, 0.8, 0.07, ORANGE, 0.03);
    for (let i = this.many(8); i > 0; i--) { const v = this.rnd(1.5, 7), w = this.rnd(-1.2, 1.2); this.puff(PUFF.gun, A.x, A.y, A.z, D.x * v - D.z * w, this.rnd(1, 4), D.z * v + D.x * w, 1.5); }
    this.dustRing(9, A.x - D.x * 0.9, A.z - D.z * 0.9, 0.6, 3.4, 1.05);
    this.shake(0.06);
  }
  shotBomb(ev, T) {
    for (let i = -1; i <= 1; i++) {
      C.set(A.x + D.x * i * 0.45, A.y - 0.15, A.z + D.z * i * 0.45); H.set(B.x + D.x * i * 0.55, 0.1, B.z + D.z * i * 0.55);
      this.shoot('bomb', C, H, T * (1 + i * 0.08), ev.side, { arc: 0.35, size: 1.1 });
    }
    this.marks.add(MARK.charge, B.x, B.z, 0, T + 0.05, 1.9, 1.2, SIDE[ev.side], 0.8, { par: (ev.side ? -1 : 1) / T, y: 0.08 });
  }
  onGun(ev) {
    this.basePos(ev.side, A); this.body(ev.target, ev.cell, B); D.subVectors(B, A).setY(0).normalize();
    A.addScaledVector(D, 0.8); A.y = 1.35; D.subVectors(B, A).normalize();
    if (this.ctx.baseMuzzle?.(ev.side, C)) A.copy(C);
    this.volley(2, ev.side, 0.06, 0.14, 1.1, 0.15, 0.14);
    this.flashAt(0.5);
    this.sparks(3, B.x, B.y, B.z, 3, 3, 0.9, GOLD, 0.08, 0.25);
  }

  // ---------- hits ----------
  onHit(ev) {
    const base = ev.target === -1, foe = 1 - ev.side;
    if (base) {
      if (this.clock.value - this.baseAimT[foe] < 1.5) A.copy(this.baseAim[foe]);
      else { this.basePos(foe, A); A.x += foe ? -0.9 : 0.9; A.y = 0.8; }
    } else this.body(ev.target, ev.cell, A, UNITS[ev.unit]?.vs.air > 1);
    const { x, y, z } = A, air = !base && y > 1;
    switch (ev.shot) {
      case 'bullet':
        A.set(x + this.rnd(-0.3, 0.3), y + this.rnd(-0.1, 0.25), z + this.rnd(-0.1, 0.3));
        this.star(A.x, A.y, A.z, 0.34, 0.07, GOLD); this.sparks(3, A.x, A.y, A.z, 3.4, 3.4, 1.05, ORANGE, 0, 0.26);
        if (!air) this.dust(x + this.rnd(-0.45, 0.45), 0.12, z + this.rnd(-0.2, 0.5), 0, 0.8, 0, 0.6);
        break;
      case 'sniper':
        this.star(x, y, z, 0.62, 0.09); this.sparks(6, x, y, z, 4.5, 3.4, 1.1, SIDE_HI[ev.side], 0, 0.35);
        this.burst(PUFF.dust, 4, x, y - 0.2, z, 2.4, 1, 0.1, 0.8, 0, this.dustA, this.dustB);
        break;
      case 'rocket': this.smack(x, y, z, base ? 0.85 : ev.unit === 'kestrel' ? 0.75 : 0.7, air); break;
      case 'shell': this.smack(x, y, z, ev.unit === 'colossus' ? 1.15 : 0.8, air); if (ev.unit === 'colossus') { this.dustRing(8, x, z, 0.4, 5, 0.9); this.shake(0.1); } break;
      case 'flame':
        for (let i = this.many(2); i > 0; i--) this.puff(PUFF.blaze, x + this.rnd(-0.4, 0.4), y - 0.2, z + this.rnd(-0.4, 0.4), 0, 0.6, 0, 0.8);
        if (this.rnd() < 0.25) this.scorch(x + this.rnd(-0.3, 0.3), z + this.rnd(-0.3, 0.3), 0.5, 6);
        break;
      case 'flak':
        this.sparks(2, x, y, z, 3, 2, 0.8, GOLD, 0, 0.25);
        if (!air) this.burst(PUFF.pop, 2, x, y - 0.2, z, 1.6, 0.6, 0.4, 0.6);
        break;
      case 'arty': {
        this.ctx.cellPos(ev.cell, B); const px = base ? x : B.x, pz = base ? z : B.z;
        this.blast(px, 0.1, pz, 1.05, -1, HEAVY); this.dirt(px, pz, 12, 1.1);
        this.shock(px, pz, 3.1, 0.5, DUST_FLAT, 0.8, 0.03, 0.18); this.shake(0.14);
        break;
      }
      case 'bomb': {
        if (!base) y > 1 && (A.y = 0);
        this.blast(x, 0.1, z, 1.1, -1, HEAVY); this.dirt(x, z, 10, 0.9);
        this.blast(x + 0.8, 0.1, z - 0.5, 0.55, -1, STICK[0]); this.blast(x - 0.7, 0.1, z + 0.6, 0.55, -1, STICK[1]);
        this.shock(x, z, 3.2, 0.5, DUST_FLAT, 0.85, 0.03, 0.18); this.shake(0.22);
        break;
      }
    }
  }
  // A fountain of earth: clods up, dust out.
  dirt(x, z, n, s) {
    this.chunks(n, x, 0.1, z, 2.6, 9, 0.9 * s, EARTH, ASH, 0, 0, 1.2);
    for (let i = this.many(6); i > 0; i--) this.dust(x + this.rnd(-0.3, 0.3), 0.2, z + this.rnd(-0.3, 0.3), this.rnd(-1, 1), this.rnd(4, 11), this.rnd(-1, 1), 1.3 * s);
    this.dustRing(10, x, z, 0.5, 6, 1.1 * s);
  }
  splash(x, z, s) {
    this.burst(PUFF.spray, 12 * s, x, 0.1, z, 3, 7, 0.3, s); this.shock(x, z, 2.2 * s, 0.8, SPLASH, 0.8, 0, 0.14); this.shock(x, z, 1.4 * s, 0.9, SPLASH, 0.7, 0.18, 0.14);
  }

  // ---------- deaths ----------
  onDeath(ev) {
    const d = UNITS[ev.unit], air = d.layer === 'air';
    this.crew.delete(ev.id);
    this.body(ev.id, ev.cell, A, air);
    const { x, y, z } = A;
    if (ev.unit === 'colossus') return this.fell(x, z, ev.side);
    if (air) return this.down(ev, x, Math.max(1.4, y), z);
    if (d.cls === 'inf') {
      this.star(x, 0.55, z, 0.95, 0.1, CREAM);
      this.burst(PUFF.pop, 5, x, 0.35, z, 3.6, 1.4, 0.2, 0.85);
      this.burst(PUFF.dust, 5, x, 0.2, z, 2.6, 0.6, 0.3, 0.95, 0.05, this.dustA, this.dustB);
      this.chunks(8, x, 0.45, z, 3.4, 6, 0.72, SIDE_LIT[ev.side], STEEL, 0, 0, 1.15);
      this.shock(x, z, 1.35, 0.32, SIDE[ev.side], 0.9, 0, 0.34);
      this.scorch(x, z, 0.45, 5);
      return;
    }
    const s = WRECK[ev.unit] || 1;
    this.blast(x, 0.3, z, s, ev.side, { debris: 15, smoke: 6, shake: 0.12 + 0.12 * s });
    this.shock(x, z, 2.5 * s, 0.5, SIDE[ev.side], 0.75, 0.05, 0.16);
    this.blast(x + this.rnd(-0.4, 0.4), 0.5, z + this.rnd(-0.4, 0.4), 0.5 * s, ev.side, { delay: 0.16, scorch: 0, debris: 5, smoke: 2 });
    this.jet('smolder', x, 0.3, z, 1.5, s);
  }
  // Aircraft lose a wing, tumble and blow up where they land.
  down(ev, x, y, z) {
    const swarm = ev.unit === 'wasp', wet = this.wet(ev.cell), s = WRECK[ev.unit] || 1, dir = ev.side ? 1 : -1;
    this.blast(x, y, z, 0.42 + 0.14 * s, ev.side, { scorch: 0, debris: 8, smoke: 1 });
    for (let i = swarm ? 3 : 1; i > 0; i--) {
      const a = this.rnd(-1, 1), r = wet ? 0.35 : swarm ? this.rnd(0.3, 0.9) : 1.1;
      A.set(x, y, z); B.set(x + dir * Math.cos(a) * r, 0.05, z + Math.sin(a) * r);
      this.shoot('wreck', A, B, swarm ? this.rnd(0.35, 0.5) : 0.62, ev.side, { arc: 0.5, tumble: this.rnd(9, 14), size: s, end: wet ? 2 : 1 });
    }
  }
  // The Colossus dies in stages.
  fell(x, z, side) {
    this.blast(x + 0.5, 0.9, z, 0.8, side, { debris: 6, smoke: 3 }); this.shake(0.3);
    this.after(0.2, 'secondary', x - 0.5, z + 0.4, 0.9, side); this.after(0.38, 'secondary', x + 0.2, z - 0.5, 1, side);
    this.after(0.62, 'collapse', x, z, side);
  }
  secondary(x, z, s, side) { this.blast(x, 0.7, z, s, side, { debris: 7, smoke: 4, scorch: 0 }); this.shake(0.2 * s); }
  collapse(x, z, side) {
    this.blast(x, 0.4, z, 2.1, side, { debris: 14, smoke: 5 });
    this.shock(x, z, 6, 0.65, DUST_FLAT, 0.9, 0, 0.2); this.shock(x, z, 4.6, 0.8, SIDE[side], 0.8, 0.1, 0.14);
    this.roll(PUFF.roll, 16, x, z, 0.8, 8.5, 0.8, 0.02, this.dustA, this.dustB);
    this.light(x, 2, z, 55, 0.7); this.shake(0.7); this.jet('burning', x, 0.4, z, 2.6, 0.6, side);
  }
  finish(x, z, side) { this.launch.cataclysm(x, z, 1.5, side); }

  // ---------- economy and construction ----------
  onDeploy(ev, ctx) {
    this.crew.set(ev.id, ev.side);
    ctx.cellPos(ev.cell, A); // the unit itself may still be driving out of its building
    const { x, z } = A, air = UNITS[ev.unit].layer === 'air';
    this.marks.add(MARK.hex, x, z, 0, 0.7, 0.9, 1.32, SIDE[ev.side], 0.95, { par: 0.3, rot: 0, y: 0.06 });
    this.dustRing(air ? 5 : 9, x, z, 0.5, 3, 0.95);
    this.sprites.add(MODE.beam, SHAPE.glow, x, 0.1, z, x, 4.6, z, 0, 0.5, 0.9, 0.6, 1, SIDE[ev.side], 0.7, WHITE, 0.3, 0, 0, 0);
  }
  yard(side, kind, out) { if (!this.ctx.structurePos?.(side, kind, out)) { this.basePos(side, out); out.x += side ? 0.6 : -0.6; out.z += { barracks: -1.6, factory: 1.6, airfield: 0 }[kind]; } return out; }
  onBuild(ev) {
    const { x, z } = this.yard(ev.side, ev.structure, A);
    this.dustRing(12, x, z, 0.7, 3.4, 1.2);
    this.jet('build', x, 0.2, z, STRUCTURES[ev.structure].time, 1, ev.side);
  }
  onBuilt(ev) {
    const { x, z } = this.yard(ev.side, ev.structure, A);
    this.star(x, 1.3, z, 1.2, 0.14, GOLD);
    this.dustRing(12, x, z, 0.9, 4.2, 1.15);
    this.shock(x, z, 2.6, 0.55, SIDE[ev.side], 0.95, 0, 0.22);
    this.sparks(12, x, 1.2, z, 3.2, 7, 1.3, GOLD, 0, 0.7);
  }
  onHarvest(ev) {
    this.crew.set(ev.id, ev.side);
    this.body(ev.id, 0, A);
    this.chunks(10, A.x, 0.5, A.z, 2.2, 7, 0.95, CRYSTAL, CRYSTAL_HI, 0, 0, 1);
    this.sparks(6, A.x, 0.5, A.z, 2.4, 6, 1.1, MEND, 0, 0.5); this.dustRing(6, A.x, A.z, 0.6, 2.4, 0.9);
  }
  onPromote(ev) {
    if (!this.ctx.unitPos(ev.id, A)) return;
    const { x, y, z } = A;
    for (let i = 0; i < ev.rank; i++) this.sprites.add(MODE.still, SHAPE.chevron, x, y + 1.15 + i * 0.5, z, 0, 3, 0, i * 0.09, 1.3, 0.4, 0.72, 0, BRONZE, 1, GOLD, 0, 0, 0, 2.5);
    this.shock(x, z, 1.9, 0.5, BRASS, 1, 0, 0.26);
    this.sparks(12, x, y + 0.5, z, 2.2, 7, 1.25, GOLD, 0, 0.7);
    this.glow(x, y + 0.8, z, 1.5, GOLD, 0.7, 0.4);
  }
  onHeal(ev, ctx) {
    if (!ctx.muzzle(ev.id, A) && !ctx.unitPos(ev.id, A)) return;
    if (!this.body(ev.target, 0, B)) return;
    this.sprites.add(MODE.beam, SHAPE.glow, A.x, A.y, A.z, B.x, B.y, B.z, 0, 0.45, 0.22, 0.12, 0, MEND, 0.9, MEND_HI, 0.2, 0, 0, 0.2);
    this.sprites.add(MODE.bolt, SHAPE.round, A.x, A.y, A.z, B.x, B.y, B.z, 0, 0.22, 0.09, 0.09, 0.4, MEND, 1, MEND_HI, 0, 0, 0, 0.3);
    for (let i = 0; i < 2; i++) this.mendAt(B.x + this.rnd(-0.55, 0.55), B.y + this.rnd(0, 0.3), B.z + this.rnd(-0.4, 0.4), 0.18, 0.15 + i * 0.12);
  }
  mendAt(x, y, z, r, delay = 0) { this.sprites.add(MODE.still, SHAPE.plus, x, y, z, 0, this.rnd(1.6, 2.6), 0, delay, this.rnd(0.6, 0.9), r, r * 0.8, 0, MEND, 1, MEND_HI, 0, 0, 0, 0.8); }

  // ---------- keys, crates, silo ----------
  onKey(ev, ctx) {
    ctx.cellPos(ev.cell, A); const { x, z } = A, c = SIDE[ev.side];
    this.star(x, 0.6, z, 1.5, 0.14, GOLD);
    this.sprites.add(MODE.beam, SHAPE.glow, x, 0.1, z, x, 9, z, 0, 0.95, 1.1, 0.4, 1, c, 1, WHITE, 0.3, 0, 0, 0);
    this.shock(x, z, 3.4, 0.6, c, 1, 0, 0.26); this.shock(x, z, 2.2, 0.6, BRASS, 0.9, 0.12, 0.2);
    this.sparks(14, x, 0.5, z, 3.6, 8, 1.35, GOLD, 0, 0.75);
    this.dustRing(8, x, z, 0.8, 4, 0.9); this.shake(0.05);
  }
  // A fresh unit takes over a key (the overlay adds the swap badge).
  onRelieve(ev, ctx) { ctx.cellPos(ev.cell, A); this.shock(A.x, A.z, 2, 0.5, SIDE[ev.side], 0.95, 0.1, 0.22); this.sparks(6, A.x, 0.5, A.z, 2, 6, 1.1, GOLD, 0.2, 0.5); }
  // Reserves reach the side that was just hit: gold rises over its base once the fireball has thinned.
  onReserves(ev) { this.basePos(ev.side, A); this.after(1.05, 'glint', A.x, A.z, ev.side); }
  glint(x, z, side) {
    this.sprites.add(MODE.beam, SHAPE.glow, x, 0.2, z, x, 8, z, 0, 1.1, 1.3, 0.5, 1, GOLD, 0.9, CREAM, 0.35, 0, 0, 1);
    this.star(x, 1.9, z, 1.5, 0.22, GOLD); this.star(x + 0.5, 1.3, z + 0.4, 0.9, 0.18, GOLD, 0.2); this.star(x - 0.5, 1.5, z - 0.3, 0.8, 0.18, GOLD, 0.36);
    this.shock(x, z, 3, 0.7, BRASS, 1, 0, 0.24); this.shock(x, z, 2.2, 0.7, SIDE[side], 0.9, 0.14, 0.2);
    this.sparks(16, x, 1, z, 2.8, 9, 1.4, GOLD, 0, 0.9);
  }
  onUnjam(ev, ctx) {
    ctx.cellPos(ev.cell, A);
    this.shock(A.x, A.z, 2, 0.45, BRASS, 0.95, 0, 0.24); this.sparks(8, A.x, 0.3, A.z, 2.6, 5, 1, GOLD, 0, 0.45); this.burst(PUFF.steam, 4, A.x, 0.2, A.z, 1.4, 1, 0.5, 0.7);
  }
  onCrate(ev, ctx) {
    ctx.cellPos(ev.cell, A); const { x, z } = A;
    this.sprites.add(MODE.beam, SHAPE.glow, x, 0.1, z, x, 11, z, 0, 1.6, 0.95, 0.5, 1, BRASS, 1, CREAM, 0.3, 0, 0, 0);
    this.marks.add(MARK.charge, x, z, 0, CRATE_FALL, 1.7, 1, BRASS, 1, { par: 1 / CRATE_FALL, y: 0.08 });
    this.after(CRATE_FALL, 'crateLand', x, z);
  }
  crateLand(x, z) {
    this.dustRing(12, x, z, 0.5, 4.6, 1.1); this.shock(x, z, 2.4, 0.5, BRASS, 1, 0, 0.26);
    this.sparks(8, x, 0.4, z, 2.4, 6, 1.1, GOLD, 0, 0.5); this.shake(0.12);
  }
  onPickup(ev, ctx) {
    ctx.cellPos(ev.cell, A); const { x, z } = A;
    this.star(x, 0.7, z, 0.95, 0.12, GOLD);
    this.chunks(12, x, 0.5, z, 2.2, 9, 1.3, BRASS_LIT, BRASS_LIT, 0, 0, 1.2);
    this.sparks(10, x, 0.6, z, 2.6, 7, 1.2, GOLD, 0, 0.6); this.shock(x, z, 1.9, 0.45, SIDE[ev.side], 0.95, 0, 0.25);
  }
  onCountdown(ev) {
    this.siloPos(A); const { x, y, z } = A, c = ev.leader < 0 ? CREAM : SIDE[ev.leader], hot = ev.n <= 5;
    this.shock(x, z, hot ? 2.7 : 2.2, 0.6, c, 0.95, 0, 0.2);
    // Five vents, each a short plume of shrinking puffs.
    for (let i = 0; i < 5; i++) {
      const a = i * 1.257 + 0.4, v = hot ? 3.4 : 2.4, c2 = Math.cos(a), s2 = Math.sin(a);
      for (let j = 0; j < 3; j++) this.puff(PUFF.steam, x + c2 * 0.9, 0.3, z + s2 * 0.9, c2 * v * (1 - j * 0.2), 1 + j * 0.8, s2 * v * (1 - j * 0.2), (hot ? 0.75 : 0.55) * (1 - j * 0.22), j * 0.07);
    }
  }
  vent() { this.siloPos(A); this.burst(PUFF.steam, 9, A.x, A.y, A.z, 2.4, 2, 0.6, 0.95); }
  onDeadlock() { this.vent(); this.shock(A.x, A.z, 3, 0.7, CREAM, 0.95, 0, 0.2); }
  onLaunch(ev) { this.launch.start(ev.by, ev.flight || RULES.flight, ev.elapsed || 0); }
  onImpact(ev) { this.launch.impact(ev.side); }
  onOver(ev) { this.launch.over(1 - ev.winner, ev.reason === 'missile'); }

  // ---------- commander abilities ----------
  onAbility(ev, ctx) {
    const c = COMMANDERS[ev.commander], col = SIDE[ev.side];
    if (ev.cell >= 0) ctx.cellPos(ev.cell, A);
    const { x, z } = A, r = AREA[Math.max(0, c.radius)];
    switch (ev.ability) {
      case 'lance':
        this.marks.add(MARK.zone, x, z, 0, c.delay, r, r, col, 0.95, { par: ev.side, y: 0.08, spin: 0.8 });
        this.jet('aim', x, 0, z, c.delay, r, ev.side);
        break;
      case 'emp':
        this.marks.add(MARK.zone, x, z, 0, c.delay, r, r, col, 0.95, { par: ev.side, y: 0.08, spin: 2 });
        this.jet('charge', x, 0.6, z, c.delay, 1, ev.side);
        break;
      case 'pod':
        this.marks.add(MARK.reticle, x, z, 0, c.delay, 1.45, 1.15, col, 1, { par: ev.side ? -2.2 : 2.2, y: 0.08, spin: 0.6 });
        this.after(c.delay - 0.55, 'drop', x, z, ev.side);
        break;
      case 'repair':
        this.marks.add(MARK.mend, x, z, 0, c.time, r * 0.6, r, MEND, 0.95, { y: 0.07, spin: 0.25 });
        this.shock(x, z, r, 0.6, MEND, 0.9, 0, 0.12); this.jet('mend', x, 0, z, c.time - 0.3, r, ev.side);
        break;
      case 'lockout':
        this.marks.add(MARK.lock, x, z, 0, c.time, 1.7, 1.2, col, 1, { y: 0.09 });
        this.star(x, 0.6, z, 1.2, 0.12, CREAM); this.shock(x, z, 2.6, 0.5, col, 1, 0, 0.26);
        this.sparks(14, x, 0.4, z, 4, 6, 1.25, GOLD, 0, 0.5); this.chunks(8, x, 0.4, z, 2.6, 6, 0.7, BRASS_LIT, STEEL);
        this.jet('jam', x, 0.3, z, c.time - 0.2, 1, ev.side); this.shake(0.08);
        break;
      case 'overdrive':
        this.basePos(ev.side, A); this.shock(A.x, A.z, 7, 0.8, SIDE[ev.side], 0.9, 0, 0.14); this.shock(A.x, A.z, 5, 0.8, GOLD, 0.8, 0.12, 0.12);
        for (const [id, side] of this.crew) if (side === ev.side && ctx.unitPos(id, B)) { this.shock(B.x, B.z, 1.7, 0.5, GOLD, 1, 0, 0.3); this.sparks(5, B.x, B.y + 0.4, B.z, 1.5, 6, 1, GOLD, 0, 0.5); }
        this.jet('drive', 0, 0, 0, c.time, 1, ev.side);
        break;
    }
  }
  drop(x, z, side) { A.set(x + (side ? 3.4 : -3.4), 19, z); B.set(x, 0, z); this.shoot('pod', A, B, 0.55, side); }
  onStrike(ev, ctx) {
    ctx.cellPos(ev.cell, A); const { x, z } = A, col = SIDE[ev.side], r = AREA[COMMANDERS[STRIKER[ev.ability]].radius];
    if (ev.ability === 'lance') {
      const s = this.sprites;
      s.add(MODE.beam, SHAPE.glow, x, -0.5, z, x, 28, z, 0, 0.75, 4.2, 1.2, 0, col, 0.85, SIDE_HI[ev.side], 0.55, 0, 0, 1);
      s.add(MODE.beam, SHAPE.round, x, 0, z, x, 28, z, 0, 0.5, 1.5, 0.25, 0, SIDE_HI[ev.side], 1, WHITE, 0.1, 0, 0, 1.5);
      this.star(x, 0.7, z, 3.4, 0.16, CREAM); this.glow(x, 0.6, z, 5, SIDE_HI[ev.side], 0.85, 0.4);
      this.shock(x, z, r + 1.2, 0.55, WHITE, 1, 0, 0.24); this.shock(x, z, r, 0.8, col, 0.9, 0.08, 0.14);
      this.burst(PUFF.fire, 16, x, 0.2, z, 7, 3.4, 0.6, 1.15); this.burst(PUFF.smoke, 8, x, 0.4, z, 3, 2, 1.4, 1.2, 0.2);
      this.dustRing(18, x, z, 1, 9, 1.35, 0.03); this.sparks(18, x, 0.5, z, 9, 9, 1.6, SIDE_HI[ev.side], 0, 0.6);
      this.chunks(10, x, 0.3, z, 5, 9, 1, EARTH, ASH, 0.6);
      this.scorch(x, z, 2.7, 14); this.shine(x, z, r + 1, 1.1, ORANGE, 0.9);
      for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.52; this.burst(PUFF.fire, 3, x + Math.cos(a) * 2, 0.2, z + Math.sin(a) * 2, 2, 2.6, 0.4, 0.95, 0.05 + i * 0.03); }
      this.light(x, 3, z, 42, 0.7, ev.side ? 0xff6644 : 0x5a9cff); this.shake(0.55);
    } else if (ev.ability === 'emp') {
      this.star(x, 0.8, z, 2, 0.12, VOLT); this.glow(x, 0.8, z, 4.6, VOLT, 0.8, 0.4);
      this.shock(x, z, r + 0.6, 0.5, VOLT, 1, 0, 0.24); this.shock(x, z, r, 0.8, col, 0.9, 0.1, 0.12);
      this.sprites.add(MODE.still, SHAPE.ring, x, 0.6, z, 0, 0, 0, 0, 0.45, 0.6, 3.2, 0, VOLT, 0.8, WHITE, 0.5, 0, 0, 2);
      for (let i = 0; i < 6; i++) { const a = i * 1.047 + this.rnd(-0.3, 0.3); this.arc(x, 0.9, z, x + Math.cos(a) * r * 0.9, 0.2, z + Math.sin(a) * r * 0.9, 0.3); }
      this.jet('static', x, 0.4, z, 1.6, r, ev.side); this.light(x, 2, z, 22, 0.5, 0x7fd4ff); this.shake(0.2);
    } else if (ev.ability === 'pod') {
      this.star(x, 0.5, z, 1.7, 0.12, GOLD); this.shock(x, z, 3.1, 0.5, DUST_FLAT, 0.95, 0, 0.24); this.shock(x, z, 2, 0.5, col, 0.95, 0.06, 0.22);
      this.dirt(x, z, 10, 1.05); this.dustRing(14, x, z, 0.7, 7.5, 1.2); this.burst(PUFF.pop, 6, x, 0.2, z, 4, 1.4, 0.4, 1);
      this.scorch(x, z, 1, 9); this.shake(0.32);
    }
  }
  // A jagged discharge between two points.
  arc(x0, y0, z0, x1, y1, z1, life, r = 0.11) {
    const n = 5, w = 0.16 * Math.hypot(x1 - x0, z1 - z0); let px = x0, py = y0, pz = z0;
    for (let i = 1; i <= n; i++) {
      const k = i / n, j = i < n ? w : 0, x = x0 + (x1 - x0) * k + this.rnd(-j, j), y = y0 + (y1 - y0) * k + this.rnd(0, j), z = z0 + (z1 - z0) * k + this.rnd(-j, j);
      this.sprites.add(MODE.beam, SHAPE.round, px, py, pz, x, y, z, 0, life, r, r * 0.4, 0, VOLT, 1, WHITE, 0.2, 0, 0, 1);
      px = x; py = y; pz = z;
    }
  }

  // ---------- things that keep going ----------
  advanceShots(dt) {
    const fl = this.flight; fl.begin();
    for (let i = 0; i < this.shots.length; i++) {
      const s = this.shots[i]; if (!s.live) continue;
      s.t += dt; const k = s.t / s.T;
      if (k >= 1) { s.live = false; if (s.end) this.crash(s); if (s.kind === 'pod') this.pods[s.side].land(s.tx, s.tz); continue; }
      if (s.id > 0 && this.ctx.unitPos(s.id, C)) { s.tx = C.x; s.ty = C.y < 1 ? C.y + 0.5 : C.y; s.tz = C.z; }
      const wreck = s.kind === 'wreck', e = wreck || s.kind === 'bomb' ? k : s.kind === 'rocket' ? k * (0.6 + 0.4 * k) : k, bow = 4 * k * (1 - k), dx = s.tx - s.sx, dz = s.tz - s.sz, l = Math.hypot(dx, dz) || 1;
      const x = s.sx + dx * e - (dz / l) * s.curl * bow, z = s.sz + dz * e + (dx / l) * s.curl * bow, y = s.sy + (s.ty - s.sy) * (wreck || s.kind === 'bomb' ? k * k : e) + s.arc * bow;
      const vx = x - s.x, vy = y - s.y, vz = z - s.z, step = Math.hypot(vx, vy, vz) || 1e-4;
      if (s.kind === 'pod') this.fallPod(s, x, y, z, vx / step, vy / step, vz / step);
      else fl.put(s.kind, x, y, z, vx, vy, vz, s.size, s.side, s.tumble ? s.t * s.tumble : 0);
      this.trail(s, x, y, z, vx, vy, vz, step);
      s.x = x; s.y = y; s.z = z;
    }
    fl.end();
  }
  trail(s, x, y, z, vx, vy, vz, step) {
    const ux = vx / step, uy = vy / step, uz = vz / step, rocket = s.kind === 'rocket', wreck = s.kind === 'wreck';
    if (rocket || s.kind === 'shell') {
      const r = rocket ? 0.1 : 0.12, l = rocket ? 0.62 : 0.5;
      this.sprites.add(MODE.beam, SHAPE.dart, x - ux * (0.2 + l), y - uy * (0.2 + l), z - uz * (0.2 + l), x - ux * 0.2, y - uy * 0.2, z - uz * 0.2, 0, 0.001, r, r, 0, rocket ? ORANGE : SIDE[s.side], 1, CREAM, 0, 0, 0, 0.1);
      this.sprites.add(MODE.still, SHAPE.glow, x - ux * 0.3, y - uy * 0.3, z - uz * 0.3, 0, 0, 0, 0, 0.001, 0.42, 0.42, 0, rocket ? ORANGE : SIDE_HI[s.side], 0.7, CREAM, 0.8);
    }
    if (s.kind === 'bomb' || s.kind === 'pod') return;
    if (!wreck) { // a ribbon in the owner's tint, one piece per third of a unit flown
      const tx = x - ux * 0.3, ty = y - uy * 0.3, tz = z - uz * 0.3;
      if (Math.hypot(tx - s.lx, ty - s.ly, tz - s.lz) > 0.34) {
        const w = rocket ? 0.1 : 0.14;
        this.sprites.add(MODE.beam, SHAPE.round, s.lx, s.ly, s.lz, tx, ty, tz, 0, rocket ? 0.42 : 0.6, w, w * 0.25, 0, SIDE_HI[s.side], 0.8, WHITE, 0, 0, 0, 0.05);
        s.lx = tx; s.ly = ty; s.lz = tz;
      }
      if (!rocket) return;
    }
    const gap = (rocket ? 0.42 : 0.2) * (this.low ? 2 : 1);
    for (s.gap += step; s.gap > gap; s.gap -= gap) {
      const q = s.gap, px = x - ux * (q + 0.25), py = y - uy * (q + 0.25), pz = z - uz * (q + 0.25);
      if (wreck) { this.puff(PUFF.blaze, px, py, pz, this.rnd(-0.4, 0.4), 0.3, this.rnd(-0.4, 0.4), 0.75 * s.size + 0.2); if (this.rnd() < 0.6) this.puff(PUFF.smoke, px, py, pz, this.rnd(-0.3, 0.3), 0.4, this.rnd(-0.3, 0.3), 0.8 * s.size, 0.08); }
      else this.puff(PUFF.haze, px, py, pz, this.rnd(-0.25, 0.25), 0, this.rnd(-0.25, 0.25), 1.25);
    }
  }
  crash(s) {
    if (s.end === 2) { this.splash(s.tx, s.tz, 0.8 + 0.4 * s.size); return; }
    this.blast(s.tx, 0.15, s.tz, Math.max(0.5, 0.95 * s.size), s.side, { debris: 11, smoke: 5, shake: 0.2 * s.size });
    if (s.size > 0.6) { this.dustRing(8, s.tx, s.tz, 0.4, 5, 1); this.jet('smolder', s.tx, 0.2, s.tz, 1.2, s.size); }
  }
  fallPod(s, x, y, z, ux, uy, uz) {
    this.pods[s.side].fall(x, y, z, ux, uy, uz);
    const bx = x + ux * 0.4, by = y + uy * 0.4, bz = z + uz * 0.4; // shock heating wraps the base and streams back
    this.sprites.add(MODE.beam, SHAPE.glow, bx, by, bz, x - ux * 6, y - uy * 6, z - uz * 6, 0, 0.001, 0.95, 0.95, 1, ORANGE, 1, GOLD, 0.35, 0, 0, 0.2);
    this.sprites.add(MODE.beam, SHAPE.dart, x - ux * 3.6, y - uy * 3.6, z - uz * 3.6, bx, by, bz, 0, 0.001, 0.6, 0.6, -1, ORANGE, 0.95, GOLD, 0);
  }
  advanceJets(dt) {
    for (let i = 0; i < this.jets.length; i++) {
      const j = this.jets[i]; if (!j.live) continue;
      j.t += dt; if (j.t >= j.life) { j.live = false; continue; }
      const k = j.t / j.life; j.next -= dt;
      const { x, y, z, size: s } = j;
      // Drawn fresh every frame.
      if (j.kind === 'aim') {
        const r = s * (1 - k) * (1 - k * 0.3);
        for (let n = 0; n < 3; n++) {
          const a = n * 2.094 + j.t * (2 + k * 5), bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r;
          this.sprites.add(MODE.beam, SHAPE.round, bx, 0, bz, bx + 1.5, 28, bz, 0, 0.001, 0.05, 0.05, 0, SIDE[j.side], 0.9, WHITE, 0.1);
          this.sprites.add(MODE.still, SHAPE.glow, bx, 0.15, bz, 0, 0, 0, 0, 0.001, 0.5, 0.5, 0, SIDE_HI[j.side], 1, WHITE, 0.5, 0, 0, 0.4);
        }
        this.sprites.add(MODE.beam, SHAPE.glow, x, 0, z, x, 28, z, 0, 0.001, 0.1 + 0.9 * k * k, 0.1 + 0.9 * k * k, 0, SIDE[j.side], 0.25 + 0.6 * k, WHITE, 0.4);
      } else if (j.kind === 'charge') {
        const r = 0.5 + 0.9 * k;
        this.sprites.add(MODE.still, SHAPE.glow, x, y + 0.3, z, 0, 0, 0, 0, 0.001, r * 1.4, r * 1.4, 0, VOLT, 0.9, WHITE, 0.6, 0, 0, 1);
      } else if (j.kind === 'drive') this.stoke(j.side, j.t, Math.min(1, j.t * 4, (j.life - j.t) * 2), j.next <= 0);
      if (j.next > 0) continue;
      switch (j.kind) {
        case 'aim': j.next = 0.12; this.dust(x + this.rnd(-1, 1) * s * 0.6, 0.1, z + this.rnd(-1, 1) * s * 0.6, 0, 2.2 * k, 0, 0.8); break;
        case 'charge': j.next = 0.05; { const a = this.rnd(0, 6.283), r = 2.8 * (1 - k); this.arc(x + Math.cos(a) * r, 0.15, z + Math.sin(a) * r, x, y + 0.5, z, 0.1, 0.09); } break;
        case 'static': j.next = 0.07; { const a = this.rnd(0, 6.283), r = Math.sqrt(this.rnd()) * s * 0.85, bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r; this.arc(bx, 0.9, bz, bx + this.rnd(-0.9, 0.9), 0.1, bz + this.rnd(-0.9, 0.9), 0.16, 0.075); } break;
        case 'smolder': j.next = 0.13; this.puff(PUFF.smoke, x + this.rnd(-0.25, 0.25) * s, y, z + this.rnd(-0.25, 0.25) * s, 0, 1, 0, (0.75 + 0.2 * s) * (1 - k * 0.5)); if (k < 0.55) this.puff(PUFF.blaze, x + this.rnd(-0.3, 0.3) * s, y, z + this.rnd(-0.3, 0.3) * s, 0, 0.7, 0, 0.75 * s * (1 - k)); break;
        case 'burning': j.next = 0.045; { const a = this.rnd(0, 6.283), r = this.rnd(0, 1.5) * s; this.puff(PUFF.blaze, x + Math.cos(a) * r, y * this.rnd(0.3, 1), z + Math.sin(a) * r, 0, 1, 0, 0.72 * s * (1 - k * 0.6)); if (this.rnd() < 0.1) this.billow(PUFF.pall, x + Math.cos(a) * r * 0.6, y + 0.6, z + Math.sin(a) * r * 0.6, 0, 1.6, 0, 0.62 * s * (1 - k * 0.5)); } break;
        case 'build': j.next = 0.16; { const a = this.rnd(0, 6.283); this.dust(x + Math.cos(a) * 0.9, 0.1, z + Math.sin(a) * 0.9, Math.cos(a) * 1.4, 0.5, Math.sin(a) * 1.4, 0.95); if (this.rnd() < 0.55) this.sparks(5, x + this.rnd(-0.5, 0.5), 0.3 + 1.1 * k, z + this.rnd(-0.5, 0.5), 2, 4, 0.9, GOLD, 0, 0.35); } break;
        case 'mend': j.next = this.low ? 0.11 : 0.055; { const a = this.rnd(0, 6.283), r = Math.sqrt(this.rnd()) * s * 0.92; this.mendAt(x + Math.cos(a) * r, 0.15, z + Math.sin(a) * r, 0.2); } break;
        case 'jam': j.next = this.rnd(0.25, 0.6); { const a = this.rnd(0, 6.283); this.sparks(4, x + Math.cos(a) * 0.9, 0.2, z + Math.sin(a) * 0.9, 1.8, 3.6, 0.9, GOLD, 0, 0.3); } break;
        case 'drive': j.next = 0.09; break;
      }
    }
  }
  // Every unit of the side runs hot: a pulsing glow underfoot each frame, licks of fire now and then.
  stoke(side, t, fade, lick) {
    const pulse = 0.72 + 0.28 * Math.sin(t * 11);
    for (const id of this.crew.keys()) {
      if (this.crew.get(id) !== side || !this.ctx.unitPos(id, C)) continue;
      this.marks.add(MARK.glow, C.x, C.z, 0, 0.001, 1.45, 1.45, ORANGE, pulse * fade, AURA);
      this.marks.add(MARK.shock, C.x, C.z, 0, 0.001, 1.16, 1.16, GOLD, 0.75 * fade, AURA_RIM);
      if (!lick) continue;
      const a = this.rnd(0, 6.283), c = Math.cos(a) * 0.62, s = Math.sin(a) * 0.62;
      this.sprites.add(MODE.spark, SHAPE.dart, C.x + c, C.y < 1 ? 0.15 : C.y - 0.3, C.z + s, c * 0.6, this.rnd(3, 4.6), s * 0.6, 0, 0.42, 0.13, 0.05, 0.09, ORANGE, 1, GOLD, 0, 0, 2, 0.6);
    }
  }
}

const CRATE_FALL = 0.7; // the view lowers the crate over this long
const AURA = { glow: 0.15, y: 0.06 }, AURA_RIM = { par: 0.13, y: 0.07 };
const BRONZE = [0.42, 0.26, 0.05], SPLASH = [0.86, 0.96, 0.98];
const HEAVY = { debris: 8, smoke: 4 }, STICK = [{ delay: 0.07, scorch: 0.7, debris: 5, smoke: 2 }, { delay: 0.13, scorch: 0.7, debris: 5, smoke: 2 }];
const STRIKER = { lance: 'voss', emp: 'halloran', pod: 'rook' };
const SHOT = { bullet: 'shotBullet', sniper: 'shotSniper', rocket: 'shotRocket', shell: 'shotShell', flame: 'shotFlame', flak: 'shotFlak', arty: 'shotArty', bomb: 'shotBomb' };
const ON = {
  fire: 'onFire', gun: 'onGun', hit: 'onHit', death: 'onDeath', deploy: 'onDeploy', build: 'onBuild', built: 'onBuilt', harvest: 'onHarvest', promote: 'onPromote', heal: 'onHeal',
  key: 'onKey', relieve: 'onRelieve', reserves: 'onReserves', unjam: 'onUnjam', crate: 'onCrate', pickup: 'onPickup', countdown: 'onCountdown', deadlock: 'onDeadlock', reload: 'vent', ability: 'onAbility', strike: 'onStrike', launch: 'onLaunch', impact: 'onImpact', over: 'onOver',
};

