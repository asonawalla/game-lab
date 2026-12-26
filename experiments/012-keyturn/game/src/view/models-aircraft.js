// Everything that flies. All of them hover at ALT, lean into motion and swing their whole airframe to aim.
import { PAL, TAU, GLOW, ngon, rect, clamp, lerp, damp, smooth, turnTo, lighten } from './models-kit.js';

export const ALT = 1.5;

class Airframe {
  constructor(node, o = {}) { this.n = node; this.yaw = 0; this.bank = 0; this.nose = 0; this.kick = 0; this.sink = 0; this.o = { lean: 0.22, bank: 0.16, bob: 0.05, rate: 8, max: 5, kick: 0.12, ...o }; }
  step(c) {
    const o = this.o, n = this.n, dt = c.dt, s = c.seed;
    if (c.fired) this.kick = 1;
    this.kick = damp(this.kick, 0, 7, dt); this.sink = damp(this.sink, c.stun, 3, dt);
    if (c.stun < 0.5) this.yaw = turnTo(this.yaw, c.aim !== null ? c.aim : 0, o.rate, o.max, dt);
    this.bank = damp(this.bank, clamp(-c.turn * o.bank, -0.7, 0.7), 6, dt);
    this.nose = damp(this.nose, -o.lean * c.move + clamp(-c.acc * 0.04, -0.2, 0.35), 5, dt);
    const w = this.sink;
    n.y = n.y0 + Math.sin(c.t * 1.9 + s) * o.bob - w * (0.45 + Math.sin(c.t * 9) * 0.05);
    n.x = -this.kick * o.kick * Math.cos(this.yaw); n.z = this.kick * o.kick * Math.sin(this.yaw);
    n.ry = this.yaw + w * Math.sin(c.t * 2.2) * 0.4;
    n.rz = this.nose + this.kick * 0.1 - w * 0.16; n.rx = this.bank + Math.sin(c.t * 1.3 + s * 2) * 0.035 + w * Math.sin(c.t * 7) * 0.2;
    this.spin = 1 - w * 0.75;
  }
}
const duct = (g, r, h, seg = 12) => g.hoop(r * 0.76, r, h, g.S.main, { seg, top: lighten(g.S.main, 0.35), sm: 1 });
const fan = (g, r) => { for (const a of [0, TAU / 4]) g.at(0, 0, 0, { ry: a, rx: 0.12 }).box(r * 1.5, 0.018, r * 0.3, PAL.dark, { b: 0, cast: false }); g.at().cyl(r * 0.2, 0.06, PAL.cream, { seg: 6, cast: false }); };

// ---------- Wasps ----------
const HIVE = [[0.42, 0.06, 0.0], [-0.02, -0.12, -0.42], [-0.1, 0.1, 0.42], [-0.5, 0.02, -0.04]];
const wasp = {
  height: 1.95, smoke: false, // the swarm shrinks instead
  build(g) {
    const S = g.S;
    HIVE.forEach(([x, y, z], i) => {
      g.part('d' + i, null, x, ALT + y, z);
      const p = [[0.03, -0.27], [0.1, -0.19], [0.135, -0.08], [0.14, 0.04], [0.115, 0.14], [0.05, 0.21]];
      g.at().lathe(p, S.main, { ax: 'x', seg: 8, bands: [S.main, PAL.black, PAL.hazard, PAL.black, S.main] });
      g.at(-0.3, 0.0, 0).lathe([[0.001, -0.1], [0.035, 0.04]], PAL.black, { ax: 'x', seg: 5, sm: 0 });
      for (const s of [-1, 1]) {
        g.at(0.15, 0.05, s * 0.06).ball(0.045, 0xfff0b8, { seg: 6, rings: 3, glow: 110, cast: false });
        g.at(0.0, 0.05, s * 0.14).box(0.07, 0.04, 0.1, PAL.iron, { b: 0 });
        g.at(0.0, 0.06, s * 0.29); duct(g, 0.155, 0.07, 9);
      }
      g.at(0.2, -0.08, 0).cyl(0.028, 0.22, PAL.dark, { ax: 'x', seg: 5 });
      if (g.side) g.at(-0.16, 0.1, 0).xtr([[0.1, 0.0], [-0.12, 0.19], [-0.1, 0.0]], 0.03, S.main, { b: 0 });
      else g.at(-0.14, 0.14, 0).ball(0.055, S.main, { seg: 7, rings: 3 });
      g.mark('m' + i, 0.32, -0.08, 0);
      for (const [n, s] of [['a', -1], ['b', 1]]) { g.part(n + i, 'd' + i, 0, 0.06, s * 0.29); fan(g, 0.155); }
      g.spare('d' + i, 'a' + i, 'b' + i);
    });
  },
  drive(rig, side) {
    const D = HIVE.map(([x, y, z], i) => ({ i, n: rig.n['d' + i], x, z, y: ALT + y, yaw: 0, fall: 0, kick: 0, s: i * 2.3 + side }));
    let bank = 0, nose = 0, gun = 0, w = 0, cx = 0, cz = 0;
    const left = rig.row('a'), right = rig.row('b');
    const f = (c) => {
      const alive = Math.max(1, Math.ceil(c.hp * D.length - 0.02)), dt = c.dt, close = lerp(0.7, 1, alive / D.length);
      if (c.fired) { gun = (gun + 1) % alive; D[gun].kick = 1; }
      bank = damp(bank, clamp(-c.turn * 0.14, -0.7, 0.7), 7, dt); nose = damp(nose, -0.36 * c.move, 7, dt); w = damp(w, c.stun, 3, dt);
      let mx = 0, mz = 0; for (let i = 0; i < alive; i++) { mx += D[i].x / alive; mz += D[i].z / alive; }
      cx = damp(cx, mx, c.fresh ? 99 : 4, dt); cz = damp(cz, mz, c.fresh ? 99 : 4, dt);
      let up = 0;
      for (const d of D) {
        const n = d.n, dead = d.i >= alive, q = 1 - c.move * 0.5;
        d.fall = c.fresh ? (dead ? 1 : 0) : clamp(d.fall + (dead ? dt / 0.9 : -dt / 0.4)); d.kick = damp(d.kick, 0, 12, dt);
        d.yaw = turnTo(d.yaw, c.aim !== null ? c.aim : Math.sin(c.t * 0.7 + d.s) * 0.3 * q, 11, 9, dt);
        n.x = (d.x - cx) * close + Math.sin(c.t * 1.7 + d.s) * 0.06 * q - d.kick * 0.05; n.z = (d.z - cz) * close + Math.cos(c.t * 2.1 + d.s * 1.4) * 0.06 * q;
        n.y = d.y + Math.sin(c.t * 2.9 + d.s) * 0.06 - w * 0.4 - smooth(0, 1, d.fall) * d.fall * 1.4;
        n.ry = d.yaw + (dead ? d.fall * 9 : 0) + w * Math.sin(c.t * 3 + d.s); n.rz = nose + d.kick * 0.12; n.rx = bank + Math.sin(c.t * 2.1 + d.s) * 0.08 + w * Math.sin(c.t * 8 + d.s) * 0.3;
        n.s = dead ? 1 - smooth(0.75, 1, d.fall) : 1;
        const sp = dt * 34 * (1 - w * 0.7) * (dead ? 0.3 : 1); left[d.i].ry += sp; right[d.i].ry -= sp;
        if (!dead || d.fall < 1) up |= 1 << d.i;
      }
      rig.show(up);
    };
    f.muzzle = () => 'm' + gun;
    return f;
  },
};

// ---------- Kestrel ----------
const kestrel = {
  height: 2.2,
  build(g) {
    const S = g.S;
    g.part('a', null, 0, ALT, 0);
    g.at().xtr([[0.64, -0.12], [0.7, -0.02], [0.5, 0.1], [0.3, 0.22], [-0.16, 0.24], [-0.36, 0.12], [-0.34, -0.1], [-0.1, -0.2], [0.44, -0.2]], 0.36, S.main, { b: 0.05 });
    g.at(0.3, 0.12, 0).xtr([[0.27, -0.07], [0.1, 0.12], [-0.14, 0.14], [-0.2, -0.02]], 0.25, PAL.glass, { b: 0.035, rough: 40, edge: 0x6b98ad });
    g.at(0.3, 0.2, 0, { rz: -0.22 }).box(0.04, 0.12, 0.27, S.main, { b: 0, cast: false });
    g.at(-0.1, 0.26, 0).box(0.36, 0.1, 0.24, PAL.cream, { b: 0.03, r: 0.03 });
    for (const z of [-1, 1]) g.at(-0.24, 0.21, z * 0.17).cyl(0.06, 0.2, PAL.dark, { ax: 'x', seg: 7 });
    g.at(-0.62, 0.06, 0).lathe([[0.055, -0.34], [0.12, 0.3]], PAL.cream, { ax: 'x', seg: 7 });
    g.at(-0.68, 0.06, 0).cyl(0.095, 0.1, S.main, { ax: 'x', seg: 7, cast: false });
    if (g.side) g.at(-0.92, 0.08, 0).xtr([[0.16, 0], [-0.1, 0.34], [-0.16, 0.32], [-0.06, -0.06]], 0.05, S.main, { b: 0.01 });
    else g.at(-0.92, 0.08, 0).xtr([[0.16, 0], [0.06, 0.24], [-0.02, 0.3], [-0.1, 0.27], [-0.12, 0.16], [-0.06, -0.06]], 0.05, S.main, { b: 0.01 });
    g.at(-0.88, 0.07, 0).slab(rect(0.13, 0.42, g.side ? 0 : 0.05), 0, 0.03, S.main, { under: true });
    g.at(0.02, -0.04, 0).slab(g.side ? [[0.16, 0.1], [-0.08, 0.6], [-0.18, 0.6], [-0.18, -0.6], [-0.08, -0.6], [0.16, -0.1]] : [[0.16, 0.1], [0.08, 0.56], [0.0, 0.6], [-0.14, 0.58], [-0.18, 0.1], [-0.18, -0.1], [-0.14, -0.58], [0.0, -0.6], [0.08, -0.56], [0.16, -0.1]], -0.03, 0.03, PAL.cream, { under: true, b: 0.015 });
    for (const [i, z] of [[0, -0.45], [1, 0.45]]) {
      g.at(0.03, -0.13, z).cyl(0.105, 0.38, S.lo, { ax: 'x', seg: 8 });
      g.at(0.225, -0.13, z).cyl(0.085, 0.03, PAL.black, { ax: 'x', seg: 8, cast: false });
      for (const [y, q] of [[0.04, 0.0], [-0.03, 0.045], [-0.03, -0.045]]) g.at(0.26, -0.13 + y, z + q).cyl(0.026, 0.06, PAL.hazard, { ax: 'x', seg: 5, r1: 0.01, cast: false });
      g.mark('m' + i, 0.34, -0.13, z);
      g.at().bar([0.3, -0.34, z * 0.45], [-0.3, -0.34, z * 0.45], 0.045, PAL.dark); g.at().bar([0.05, -0.18, z * 0.3], [0.05, -0.34, z * 0.45], 0.035, PAL.dark, { cast: false });
    }
    g.at(0.5, -0.23, 0).cyl(0.07, 0.08, PAL.dark, { seg: 7 }); g.at(0.62, -0.24, 0).cyl(0.026, 0.22, PAL.dark, { ax: 'x', seg: 5 });
    g.part('r', 'a', -0.06, 0.42, 0);
    g.at(0, -0.04, 0).cyl(0.04, 0.16, PAL.iron, { seg: 6 }); g.at(0, 0.02, 0).cyl(0.1, 0.06, PAL.dark, { seg: 8 });
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; g.group(0, 0.02, 0, { ry: a }, () => { g.at(0.38, 0, 0, { rx: 0.1 }).box(0.6, 0.02, 0.095, PAL.dark, { b: 0 }); g.at(0.71, 0, 0, { rx: 0.1 }).box(0.1, 0.022, 0.097, PAL.hazard, { b: 0 }); }); }
    g.part('q', 'a', -0.98, 0.2, 0.07); g.tumbles();
    for (const a of [0, 1]) g.at(0, 0, 0, { rz: a * TAU / 4 }).box(0.3, 0.045, 0.014, PAL.dark, { b: 0, cast: false });
  },
  drive(rig) {
    const af = new Airframe(rig.n.a, { lean: 0.26, bank: 0.13 }); let gun = 0;
    const f = (c) => { if (c.fired) gun ^= 1; af.step(c); rig.n.r.ry += c.dt * 19 * af.spin; rig.n.q.rz += c.dt * 26 * af.spin; };
    f.muzzle = () => 'm' + gun;
    return f;
  },
};

// ---------- Swift ----------
const swift = {
  height: 1.95,
  build(g) {
    const S = g.S;
    g.part('a', null, 0, ALT, 0);
    g.at().lathe([[0.12, -0.56], [0.155, -0.36], [0.16, 0.0], [0.125, 0.34], [0.07, 0.6], [0.001, 0.88]], S.main, { ax: 'x', seg: 8, sq: [0.8, 1.1], bands: [PAL.iron, S.main, S.main, PAL.cream, PAL.cream] });
    for (const z of [-1, 1]) {
      const wing = g.side ? [[0.36, 0.1], [-0.36, 0.72], [-0.66, 0.8], [-0.48, 0.1]] : [[0.34, 0.1], [-0.16, 0.58], [-0.28, 0.68], [-0.44, 0.7], [-0.54, 0.6], [-0.52, 0.1]];
      const tip = g.side ? [[-0.2, 0.58], [-0.36, 0.72], [-0.66, 0.8], [-0.6, 0.58]] : [[-0.11, 0.53], [-0.16, 0.58], [-0.28, 0.68], [-0.44, 0.7], [-0.54, 0.6], [-0.54, 0.53]];
      const f = (p) => p.map(([x, y]) => [x, y * z]);
      g.at().slab(f(wing), -0.035, 0.025, S.main, { under: true, b: 0.015 });
      g.at().slab(f(tip), -0.045, 0.037, PAL.cream, { under: true, b: 0.01 });
      g.at(0.08, 0.0, z * 0.19).box(0.42, 0.15, 0.13, PAL.cream, { b: 0.03, tx: 1 }); g.at(0.295, 0.0, z * 0.19).box(0.02, 0.1, 0.1, PAL.black, { b: 0, cast: false });
      g.at(-0.42, 0.02, z * 0.2, { rx: z * 0.3 }).xtr(g.side ? [[0.2, 0], [-0.18, 0.34], [-0.26, 0.34], [-0.14, 0]] : [[0.2, 0], [0.02, 0.22], [-0.1, 0.29], [-0.18, 0.24], [-0.16, 0]], 0.045, S.main, { b: 0.01 });
      g.at(-0.58, 0, z * 0.09).cyl(0.085, 0.12, PAL.dark, { ax: 'x', seg: 8 }); g.at(-0.645, 0, z * 0.09).cyl(0.065, 0.02, 0xffa53a, { ax: 'x', seg: 8, glow: 190, ch: GLOW.b, cast: false });
      g.at(0.52, 0.01, z * 0.16).slab(f([[0.1, 0], [-0.06, 0.15], [-0.12, 0.15], [-0.1, 0]]), -0.012, 0.012, S.lo, { b: 0, under: true });
      g.at(0.2, -0.08, z * 0.33).cyl(0.035, 0.34, PAL.dark, { ax: 'x', seg: 5 });
      g.mark(z < 0 ? 'm0' : 'm1', 0.44, -0.08, z * 0.33);
    }
    g.at(0.26, 0.08, 0).xtr([[0.26, -0.02], [0.08, 0.1], [-0.12, 0.11], [-0.26, 0.02]], 0.16, PAL.glass, { b: 0.035, rough: 40, edge: 0x6b98ad });
    g.at(-0.2, 0.125, 0).badge(0.085);
    for (const z of [-1, 1]) { g.part('j' + (z < 0 ? 0 : 1), 'a', -0.65, 0, z * 0.09); g.at().lathe([[0.001, -0.3], [0.06, 0]], 0xffb04a, { ax: 'x', seg: 6, glow: 200, ch: GLOW.b, cast: false, sm: 0, cap1: false }); }
  },
  drive(rig) {
    const af = new Airframe(rig.n.a, { lean: 0.06, bank: 0.22, max: 7, rate: 10, kick: 0.05 }); let gun = 0, burn = 0.3;
    const jets = rig.row('j'); rig.light(1, 0xffa53a, 1);
    const f = (c) => {
      if (c.fired) gun ^= 1; af.step(c); burn = damp(burn, 0.25 + c.move * 0.9 - c.stun, 6, c.dt); const fl = burn * (1 + 0.2 * Math.sin(c.t * 47));
      rig.light(1, null, 0.5 + burn * 0.7);
      for (const j of jets) { j.sx = Math.max(0.05, fl * 1.25); j.sy = j.sz = Math.max(0.05, 0.6 + burn * 0.4); }
    };
    f.muzzle = () => 'm' + gun;
    return f;
  },
};

// ---------- Anvil ----------
const anvil = {
  height: 2.1,
  build(g) {
    const S = g.S;
    g.part('a', null, 0, ALT, 0);
    g.at().lathe([[0.05, -0.86], [0.14, -0.62], [0.235, -0.2], [0.26, 0.16], [0.24, 0.42], [0.17, 0.6], [0.001, 0.7]], PAL.cream, { ax: 'x', seg: 10, sq: [0.92, 1], bands: [S.main, PAL.cream, PAL.cream, S.main, PAL.glass, PAL.glass] });
    g.at(0.5, 0.0, 0).cyl(0.232, 0.03, PAL.cream, { ax: 'x', seg: 10, cast: false });
    g.at(0.24, 0.22, 0).xtr([[0.18, -0.04], [0.08, 0.1], [-0.12, 0.1], [-0.18, -0.04]], 0.2, PAL.glass, { b: 0.03, rough: 40, edge: 0x6b98ad });
    for (const z of [-1, 1]) {
      const f = (p) => p.map(([x, y]) => [x, y * z]);
      const wing = g.side ? [[0.24, 0.12], [0.1, 0.9], [-0.2, 0.96], [-0.24, 0.12]] : [[0.24, 0.12], [0.17, 0.8], [0.08, 0.9], [-0.08, 0.92], [-0.18, 0.84], [-0.24, 0.12]];
      g.at().slab(f(wing), 0.04, 0.13, S.main, { under: true, b: 0.03 });
      g.at().slab(f([[0.135, 0.66], [0.125, 0.76], [-0.21, 0.78], [-0.215, 0.66]].map(([x, y]) => [x * 1.02, y])), 0.05, 0.137, PAL.cream, { b: 0, cast: false });
      g.at(-0.72, 0.08, 0).slab(f(g.side ? [[0.16, 0.04], [-0.06, 0.44], [-0.16, 0.44], [-0.1, 0.04]] : [[0.14, 0.04], [0.06, 0.38], [-0.02, 0.43], [-0.12, 0.38], [-0.1, 0.04]]), 0, 0.05, S.main, { under: true, b: 0.012 });
      g.at(-0.76, 0.1, z * 0.36).xtr(g.side ? [[0.14, 0], [-0.1, 0.32], [-0.18, 0.32], [-0.12, -0.06]] : [[0.14, 0], [0.06, 0.22], [-0.04, 0.28], [-0.12, 0.2], [-0.12, -0.06]], 0.05, S.main, { b: 0.012 });
      for (const [k, q] of [[0, 0.36], [1, 0.64]]) {
        g.at(0.1, 0.04, z * q).lathe([[0.04, -0.3], [0.095, -0.05], [0.1, 0.16], [0.07, 0.21]], PAL.iron, { ax: 'x', seg: 8, bands: [S.lo, PAL.iron, PAL.dark] });
        const i = (z < 0 ? 0 : 2) + k;
        g.part('p' + i, 'a', 0.34, 0.04, z * q); g.tumbles();
        g.at(0.01, 0, 0).lathe([[0.05, -0.04], [0.045, 0.02], [0.001, 0.09]], PAL.cream, { ax: 'x', seg: 6 });
        for (const a of [0, 1, 2]) g.group(0, 0, 0, { rx: (a / 3) * TAU }, () => g.at(0, 0.11, 0, { ry: 0.5 }).box(0.018, 0.22, 0.06, PAL.dark, { b: 0 }));
        g.on('a');
      }
      g.part('e' + (z < 0 ? 0 : 1), 'a', -0.02, -0.2, z * 0.14); g.tumbles();
      g.at(0, -0.02, -z * 0.065).box(0.5, 0.03, 0.13, S.lo, { b: 0 });
      g.on('a');
    }
    g.part('b', 'a', 0, -0.16, 0);
    g.at().lathe([[0.03, -0.24], [0.09, -0.1], [0.1, 0.06], [0.06, 0.17], [0.001, 0.22]], PAL.black, { ax: 'x', seg: 7, bands: [undefined, undefined, PAL.hazard, undefined] });
    g.mark('m', 0, -0.2, 0);
    g.on('a'); g.at(-0.14, 0.232, 0).badge(0.13);
  },
  drive(rig) {
    const af = new Airframe(rig.n.a, { lean: 0.1, bank: 0.1, max: 2.6, rate: 5, bob: 0.04, kick: 0 }); let bay = 0, bomb = 1, hop = 0; const props = rig.row('p');
    return (c) => {
      if (c.fired) { bomb = 0; bay = 1.6; hop = 1; }
      bay = Math.max(0, bay - c.dt); bomb = Math.min(1, bomb + c.dt / 1.6); hop = damp(hop, 0, 5, c.dt); af.step(c); rig.n.a.y += hop * 0.09;
      const open = smooth(0, 0.5, Math.max(bay, c.aim !== null ? 0.45 : 0));
      rig.n.e0.rx = open * 1.5; rig.n.e1.rx = -open * 1.5;
      rig.n.b.s = Math.max(0.001, smooth(0.6, 1, bomb)); rig.n.b.y = rig.n.b.y0 - open * 0.05;
      for (let i = 0; i < 4; i++) props[i].rx += c.dt * (i & 1 ? 23 : 26) * af.spin;
    };
  },
};

// ---------- Tender ----------
const tender = {
  height: 2.0,
  build(g) {
    const S = g.S;
    g.part('a', null, 0, ALT, 0);
    if (g.side) g.at().lathe([[0.12, -0.2], [0.29, -0.06], [0.29, 0.06], [0.2, 0.17]], PAL.cream, { seg: 6, sm: 0 });
    else g.at().ball(0.3, PAL.cream, { seg: 12, rings: 5, h: 0.72 });
    g.at(0, -0.02, 0).lathe([[0.305, -0.045], [0.32, 0], [0.305, 0.045]], S.main, { seg: g.side ? 6 : 12, sm: g.side ? 0 : 1, cap0: false, cap1: false, cast: false });
    g.at(0, g.side ? 0.17 : 0.185, 0).slab(ngon(0.21, g.side ? 6 : 14), 0, 0.045, 0x27a567, { b: 0.012 });
    for (const [w, d] of [[0.29, 0.1], [0.1, 0.29]]) g.at(0, g.side ? 0.225 : 0.24, 0).box(w, 0.035, d, PAL.white, { b: 0 });
    g.at(0.26, 0.03, 0).cyl(0.13, 0.1, PAL.dark, { ax: 'x', seg: 9 }); g.at(0.32, 0.03, 0).ball(0.095, 0x9ff5d6, { seg: 8, rings: 3, glow: 70, cast: false, rough: 40 });
    for (const [i, z] of [[0, -1], [1, 1]]) {
      g.at(0, 0.02, z * 0.33).box(0.12, 0.07, 0.16, PAL.iron, { b: 0.015 });
      g.at(0, 0.04, z * 0.56); duct(g, 0.24, 0.11, 14);
      g.part('r' + i, 'a', 0, 0.05, z * 0.56); fan(g, 0.24); g.on('a');
    }
    if (g.side) g.at(-0.36, 0.08, 0).xtr([[0.14, 0], [-0.16, 0.24], [-0.14, -0.02]], 0.05, S.main, { b: 0 });
    else g.at(-0.36, 0.1, 0).cyl(0.13, 0.05, S.main, { ax: 'z', seg: 10 });
    g.at(-0.3, 0.04, 0).box(0.2, 0.08, 0.1, PAL.iron, { b: 0 });
    g.part('e', 'a', 0.1, -0.18, 0); g.tumbles();
    g.at().bar([0, 0, 0], [0.16, -0.2, 0], 0.07, PAL.hazard);
    g.part('w', 'e', 0.16, -0.2, 0);
    g.at().ball(0.055, PAL.dark, { seg: 6, rings: 3 }); g.at().bar([0, 0, 0], [0.2, -0.08, 0], 0.06, PAL.steel);
    for (const z of [-1, 1]) g.at().bar([0.18, -0.07, z * 0.02], [0.28, -0.13, z * 0.07], 0.035, PAL.dark, { cast: false });
    g.at(0.25, -0.1, 0).ball(0.045, 0x9ffce0, { seg: 6, rings: 3, glow: 200, ch: GLOW.b, cast: false });
    g.mark('m', 0.29, -0.12, 0);
  },
  drive(rig) {
    const af = new Airframe(rig.n.a, { lean: 0.24, bank: 0.12, kick: 0 }); let w = 0;
    rig.light(1, 0x7dffd6, 0.4);
    return (c) => {
      if (c.fired) w = 1; w = damp(w, 0, 2.6, c.dt); af.step(c);
      rig.light(1, null, (0.35 + w * 1.6 * (0.7 + 0.3 * Math.sin(c.t * 40))) * (1 - c.stun));
      rig.n.e.rz = -0.35 * c.move + w * 0.5 + Math.sin(c.t * 1.6) * 0.08; rig.n.w.rz = Math.sin(c.t * 2.3) * 0.16 + w * Math.sin(c.t * 30) * 0.1;
      rig.n.r0.ry += c.dt * 28 * af.spin; rig.n.r1.ry -= c.dt * 28 * af.spin;
    };
  },
};

export const AIRCRAFT = { wasp, kestrel, swift, anvil, tender };
