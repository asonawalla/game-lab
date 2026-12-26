// Ground machines: wheels, tracks, turrets, one four-legged giant and the harvester.
// Each entry is { height, build(kit), drive(rig, side) -> (ctx) => void }.
import { PAL, TAU, GLOW, ngon, rect, clamp, lerp, damp, smooth, turnTo, lighten, darken } from './models-kit.js';

// ---------- shared pieces ----------
function bust(g, x, y, z, s = 1, i = 0) {
  g.group(x, y, z, { s }, () => {
    g.at(0, 0, 0).box(0.2, 0.18, 0.28, g.S.lo, { b: 0.02 });
    g.at(0.02, 0.18, 0).ball(0.115, PAL.skins[(i + g.side * 2) % 5], { seg: 7, rings: 3 });
    if (g.side) g.at(0, 0.2, 0).lathe([[0.17, 0], [0.16, 0.06], [0, 0.23]], PAL.cream, { seg: 6, sm: 0 });
    else g.at(0, 0.2, 0).lathe([[0.17, 0], [0.155, 0.06], [0.09, 0.14], [0, 0.17]], PAL.cream, { seg: 8, sm: 2 });
  });
}
function antenna(g, x, y, z, h) {
  g.at().bar([x, y, z], [x - 0.05, y + h, z], 0.025, PAL.dark, { cast: false });
  g.at(x - 0.05, y + h + 0.03, z).ball(g.side ? 0.075 : 0.06, g.S.hi, g.side ? { seg: 4, rings: 2, sm: 0, h: 1.3 } : { seg: 7, rings: 4 });
}
const lampPair = (g, x, y, z, r = 0.05) => { for (const s of [-1, 1]) { g.at(x, y, z * s).cyl(r * 1.25, 0.04, PAL.dark, { ax: 'x', seg: 7, cast: false }); g.at(x + 0.025, y, z * s).cyl(r, 0.03, 0xfff0b8, { ax: 'x', seg: 7, glow: 110, cast: false }); } };
const glassPane = (g, w, h, d, o = {}) => g.box(w, h, d, PAL.glass, { b: 0, rough: 40, cast: false, ...o });
function wheels(g, xs, z, r, w) { let i = 0; for (const x of xs) for (const s of [-1, 1]) { g.part('w' + i++, null, x, r, z * s); g.tumbles(); g.wheel(r, w, { out: s }); } }

// Body on springs: pitches with acceleration and recoil, rolls through turns, rattles over ground.
class Springs {
  constructor(node, o = {}) { this.n = node; this.o = { stiff: 130, damp: 12, pitch: 0.05, roll: 0.05, kick: 1, rattle: 0.012, ...o }; this.p = this.vp = this.q = this.vq = this.h = this.vh = 0; }
  step(c, kickYaw = 0) {
    const o = this.o, dt = Math.min(c.dt, 0.05);
    if (c.fired) { this.vp += Math.cos(kickYaw) * 1.5 * o.kick; this.vq += Math.sin(kickYaw) * 1.5 * o.kick; this.vh -= 0.2 * o.kick; }
    this.vp += (c.acc * o.pitch * 60 - this.p * o.stiff - this.vp * o.damp) * dt; this.p += this.vp * dt;
    this.vq += (c.turn * o.roll * 60 * c.move - this.q * o.stiff - this.vq * o.damp) * dt; this.q += this.vq * dt;
    this.vh += (-this.h * o.stiff - this.vh * o.damp) * dt; this.h += this.vh * dt;
    const j = o.rattle * c.move;
    this.n.y = this.n.y0 + this.h + Math.sin(c.odo * 11) * j - c.stun * 0.03;
    this.n.rz = this.p + Math.sin(c.odo * 7.3) * j * 2; this.n.rx = this.q + Math.sin(c.odo * 9.1 + 1) * j * 2.4 + c.stun * 0.05;
  }
}
// Turret that tracks the target and drifts home when there is nothing to shoot.
class Turret {
  constructor(node, o = {}) { this.n = node; this.yaw = 0; this.o = { rate: 10, max: 6, scan: 0, ...o }; }
  step(c) {
    const o = this.o, want = c.aim !== null ? c.aim : o.scan * Math.sin(c.t * 0.5 + 1) * (1 - c.move);
    if (c.stun < 0.5) this.yaw = turnTo(this.yaw, want, o.rate, o.max, c.dt);
    return (this.n.ry = this.yaw);
  }
}
const spin = (r, n, c) => { const a = -c.odo / r, all = c.rig.row('w'); for (let i = 0; i < n; i++) { const w = all[i]; w.rz = a % TAU; if (i < 2 && c.steer) w.ry = clamp(c.turn * 0.18, -0.45, 0.45); } };

// ---------- Dingo ----------
const dingo = {
  height: 1.12,
  build(g) {
    const S = g.S;
    g.ao = [0, 0.5, 0.6];
    g.part('h', null, 0, 0.24, 0);
    g.at(0, 0, 0).slab(rect(1.25, 0.44, 0.06), -0.06, 0.1, PAL.dark);
    if (g.side) g.at().xtr([[0.16, 0.05], [0.9, 0.02], [0.86, 0.12], [0.3, 0.34], [0.16, 0.34]], 0.46, S.main);
    else g.at().xtr([[0.16, 0.05], [0.76, 0.03], [0.8, 0.1], [0.74, 0.2], [0.36, 0.33], [0.16, 0.34]], 0.46, S.main);
    g.at(0.5, 0.26, 0, { rz: -0.34 }).box(0.26, 0.05, 0.2, PAL.cream, { b: 0.015, cast: false });
    for (const z of [-1, 1]) {
      for (const x of [0.47, -0.47]) g.at(x, 0.26, z * 0.45).slab(g.side ? [[0.29, 0.02 * z], [0.18, 0.15], [-0.22, 0.15], [-0.27, -0.15], [0.18, -0.15]] : rect(0.5, 0.3, 0.09), -0.02, 0.07, S.main, { t: 0.92, under: true });
      g.at(-0.05, 0.16, z * 0.25).box(0.52, 0.2, 0.06, PAL.cream, { b: 0.015 });
      g.at().bar([0.16, 0.2, z * 0.22], [0.02, 0.56, z * 0.19], 0.055, PAL.iron);
      g.at().bar([-0.62, 0.16, z * 0.22], [-0.42, 0.56, z * 0.19], 0.055, PAL.iron);
      g.at().bar([0.02, 0.56, z * 0.19], [-0.42, 0.56, z * 0.19], 0.055, PAL.iron);
    }
    g.at(-0.2, 0.57, 0).box(0.42, 0.05, 0.36, PAL.iron, { b: 0.012 });
    bust(g, -0.02, 0.18, -0.02, 0.86, 1);
    lampPair(g, 0.72, 0.15, 0.16, 0.05);
    g.at(-0.7, 0.18, 0).cyl(0.17, 0.12, PAL.dark, { ax: 'x', seg: 9 });
    g.at(-0.77, 0.18, 0).cyl(0.08, 0.03, S.main, { ax: 'x', seg: 6, cast: false });
    antenna(g, -0.56, 0.1, 0.24, 0.72);
    g.part('t', 'h', -0.2, 0.6, 0);
    g.at(0, 0.02, 0).cyl(0.15, 0.06, PAL.dark, { seg: 8 });
    g.at(0.1, 0.16, 0, { rz: 0.16 }).box(0.05, 0.26, 0.42, S.main, { b: 0.012, r: 0 });
    g.at(-0.12, 0.13, 0).box(0.12, 0.14, 0.18, PAL.sand, { b: 0.02 });
    g.part('g', 't', 0.04, 0.17, 0);
    for (const z of [-0.07, 0.07]) { g.at(0.28, 0, z).cyl(0.035, 0.52, PAL.dark, { ax: 'x', seg: 6 }); g.at(0.55, 0, z).cyl(0.05, 0.1, PAL.cream, { ax: 'x', seg: 6 }); }
    g.mark('m', 0.66, 0, 0);
    wheels(g, [0.47, -0.47], 0.46, 0.235, 0.21);
  },
  drive(rig) {
    const sp = new Springs(rig.n.h, { stiff: 90, damp: 7, pitch: 0.09, roll: 0.09, kick: 0.25, rattle: 0.024 }), tu = new Turret(rig.n.t, { max: 11, scan: 0.7 });
    let k = 0;
    return (c) => { c.steer = true; if (c.fired) k = 1; k = damp(k, 0, 22, c.dt); const y = tu.step(c); sp.step(c, y); rig.n.g.x = 0.04 - k * 0.07; rig.n.g.rz = c.stun * -0.4; spin(0.235, 4, c); };
  },
};

// ---------- Bastion ----------
const bastion = {
  height: 1.12,
  build(g) {
    const S = g.S;
    g.ao = [0, 0.55, 0.58];
    g.part('k');
    for (const z of [-0.47, 0.47]) g.track(1.5, 0.38, 0.29, z, { wheels: 5, top: 1.02 });
    g.part('h', null, 0, 0.3, 0);
    g.at().xtr([[0.7, -0.12], [0.8, 0.02], [0.52, 0.2], [-0.66, 0.2], [-0.74, 0.08], [-0.66, -0.12]], 0.7, PAL.cream);
    for (const z of [-1, 1]) {
      g.at(0, 0, z * 0.485).xtr([[0.8, 0.0], [0.76, 0.1], [0.6, 0.15], [-0.7, 0.15], [-0.78, 0.04], [-0.74, 0.0]], 0.33, S.main);
      for (const x of [0.42, 0, -0.42]) g.at(x, -0.05, z * 0.645).box(0.38, 0.17, 0.035, S.lo, { b: 0.012 });
      g.at(0.44, 0.157, z * 0.485).slab(rect(0.12, 0.27), -0.01, 0.005, PAL.cream, { b: 0, cast: false });
      g.at(-0.74, 0.1, z * 0.22).cyl(0.06, 0.12, PAL.iron, { ax: 'x', seg: 7 });
    }
    for (let i = 0; i < 3; i++) g.at(-0.5 + i * 0.09, 0.21, 0).box(0.05, 0.03, 0.44, PAL.dark, { b: 0, cast: false });
    if (g.side) g.at(0, -0.02, 0).slab([[0.72, -0.3], [0.94, 0], [0.72, 0.3]], -0.08, 0.05, S.lo);
    else g.at(0.77, -0.03, 0).box(0.08, 0.12, 0.6, S.lo, { b: 0.02, r: 0.03 });
    lampPair(g, 0.69, 0.12, 0.24, 0.045);
    g.part('t', 'h', -0.06, 0.2, 0);
    g.at().cyl(0.3, 0.06, PAL.dark, { seg: 10 });
    const top = g.side ? [[0.5, 0.1], [0.2, 0.38], [-0.32, 0.36], [-0.5, 0.16], [-0.5, -0.16], [-0.32, -0.36], [0.2, -0.38], [0.5, -0.1]] : ngon(1, 12, TAU / 24, 0.47, 0.39);
    g.at().slab(top, 0.03, 0.3, S.main, { t: 0.84, b: 0.05 });
    g.on('h').at(-0.42, 0.19, 0.49).box(0.36, 0.1, 0.2, PAL.sand, { b: 0.025 }); g.at(-0.42, 0.245, 0.49).box(0.05, 0.02, 0.21, PAL.dark, { b: 0, cast: false });
    g.at(-0.36, 0.18, -0.5).cyl(0.055, 0.44, PAL.iron, { ax: 'x', seg: 6 });
    g.on('t').at(-0.46, 0.15, 0).box(0.2, 0.18, 0.46, PAL.sand, { b: 0.03, r: 0.03 });
    g.at(0.0, 0.31, -0.16).cyl(0.13, 0.06, PAL.dark, { seg: 9 });
    bust(g, 0.0, 0.36, -0.16, 0.8, 3);
    g.at(-0.14, 0.302, 0.13).badge(0.115);
    antenna(g, -0.42, 0.24, 0.2, 0.42);
    g.part('g', 't', 0.36, 0.17, 0);
    g.at(0.04, 0, 0).box(0.2, 0.2, 0.28, PAL.iron, { b: 0.03, r: 0.03 });
    g.at(0.38, 0, 0).cyl(0.07, 0.6, PAL.steel, { ax: 'x', seg: 9, r1: 0.062 });
    g.at(0.3, 0, 0).cyl(0.088, 0.16, PAL.cream, { ax: 'x', seg: 9, cast: false });
    g.at(0.72, 0, 0).cyl(0.105, 0.17, PAL.dark, { ax: 'x', seg: 9, b: 0.02 });
    g.mark('m', 0.84, 0, 0);
  },
  drive(rig) {
    const sp = new Springs(rig.n.h, { kick: 1.1 }), tu = new Turret(rig.n.t, { max: 4 });
    let k = 0;
    return (c) => { if (c.fired) k = 1; k = damp(k, 0, 5, c.dt); const y = tu.step(c); sp.step(c, y); rig.n.g.x = 0.36 - smooth(0, 1, k) * 0.2; rig.n.g.rz = 0.03 - c.stun * 0.2; rig.n.t.rx = 0; };
  },
};

// ---------- Hailstorm ----------
const hailstorm = {
  height: 1.3,
  build(g) {
    const S = g.S;
    g.ao = [0, 0.55, 0.6];
    g.part('k');
    for (const z of [-0.42, 0.42]) g.track(1.32, 0.34, 0.25, z, { wheels: 4 });
    g.part('h', null, 0, 0.28, 0);
    g.at().xtr([[0.58, -0.1], [0.68, 0.02], [0.62, 0.12], [0.36, 0.3], [0.12, 0.3], [0.08, 0.2], [-0.6, 0.2], [-0.64, -0.08]], 0.62, PAL.cream);
    for (const z of [-1, 1]) g.at(-0.02, 0.09, z * 0.425).slab(g.side ? [[0.74, 0], [0.6, 0.15], [-0.64, 0.15], [-0.64, -0.15], [0.6, -0.15]] : rect(1.32, 0.3, 0.08), 0, 0.07, S.main);
    g.at(0.5, 0.21, 0, { rz: -0.6 }); glassPane(g, 0.17, 0.03, 0.46);
    g.at(0.24, 0.31, 0).box(0.2, 0.05, 0.4, S.main, { b: 0.02 });
    lampPair(g, 0.66, 0.03, 0.2, 0.045);
    g.part('t', 'h', -0.2, 0.22, 0);
    g.at(0, 0.06, 0).cyl(0.29, 0.12, PAL.dark, { seg: 10 });
    g.at(-0.02, 0.23, 0).box(0.34, 0.26, 0.22, PAL.cream, { b: 0.03, r: 0.03 });
    g.part('p', 't', 0, 0.27, 0); g.tumbles();
    g.at(0, 0, 0).cyl(0.07, 0.5, PAL.iron, { ax: 'z', seg: 7 });
    for (const [n, z] of [['g0', -0.31], ['g1', 0.31]]) {
      g.part(n, 'p', 0, 0, z);
      if (g.side) g.at().xtr([[0.26, -0.09], [0.22, 0.12], [-0.3, 0.17], [-0.22, -0.13]], 0.25, S.main);
      else g.at().xtr([[0.24, -0.1], [0.26, 0], [0.2, 0.11], [-0.16, 0.14], [-0.26, 0.08], [-0.26, -0.08], [-0.16, -0.14]], 0.25, S.main);
      for (const [dy, dz] of [[0.045, -0.065], [-0.045, 0.065]]) {
        g.at(0.48, dy, dz).cyl(0.036, 0.52, PAL.iron, { ax: 'x', seg: 6 });
        g.at(0.74, dy, dz).cyl(0.045, 0.13, PAL.cream, { ax: 'x', seg: 6, r1: 0.062 });
      }
      g.at(-0.06, -0.16, 0).cyl(0.1, 0.17, PAL.dark, { ax: 'z', seg: 8 });
      g.mark(n === 'g0' ? 'm0' : 'm1', 0.84, 0, 0);
    }
    g.part('d', 't', -0.24, 0.38, 0);
    g.at(0, 0.06, 0).cyl(0.03, 0.14, PAL.iron, { seg: 5 });
    g.at(0.02, 0.21, 0, { rz: 0.45 }).slab([[0.02, -0.21], [0.09, -0.12], [0.11, 0], [0.09, 0.12], [0.02, 0.21], [-0.03, 0.12], [-0.03, -0.12]].map(([x, z]) => [x, z]), -0.09, 0.09, PAL.hazard, { b: 0.015, under: true });
    g.at(0.16, 0.24, 0).box(0.05, 0.05, 0.05, PAL.dark, { b: 0 });
  },
  drive(rig) {
    const sp = new Springs(rig.n.h, { kick: 0.2 }), tu = new Turret(rig.n.t, { max: 7, scan: 0.9 });
    const k = [0, 0]; let e = 0.8, side = 0;
    const f = (c) => {
      if (c.fired) { side ^= 1; k[side] = 1; k[side ^ 1] = Math.max(k[side ^ 1], 0.5); }
      sp.step(c, tu.step(c)); e = damp(e, (c.aim !== null ? 0.42 : lerp(0.85, 0.5, c.move)) - c.stun * 0.75, 6, c.dt); rig.n.p.rz = e;
      for (let i = 0; i < 2; i++) { k[i] = damp(k[i], 0, 14, c.dt); rig.row('g')[i].x = -k[i] * 0.1; }
      rig.n.d.ry += c.dt * 3.2 * (1 - c.stun);
    };
    f.muzzle = () => 'm' + side;
    return f;
  },
};

// ---------- Longbow ----------
const longbow = {
  height: 1.2,
  build(g) {
    const S = g.S;
    g.ao = [0, 0.5, 0.6];
    g.part('h', null, 0, 0.26, 0);
    g.at(-0.06, 0, 0).box(1.36, 0.12, 0.4, PAL.dark, { b: 0.02 });
    if (g.side) g.at().xtr([[0.84, 0.0], [0.78, 0.14], [0.6, 0.32], [0.3, 0.32], [0.26, 0.0]], 0.62, S.main);
    else g.at().xtr([[0.74, -0.02], [0.79, 0.08], [0.74, 0.18], [0.62, 0.31], [0.34, 0.33], [0.26, 0.28], [0.26, 0.0]], 0.62, S.main);
    g.at(g.side ? 0.7 : 0.69, 0.235, 0, { rz: g.side ? -0.79 : -0.82 }); glassPane(g, 0.15, 0.03, 0.5);
    for (const z of [-1, 1]) {
      g.at(0.46, 0.2, z * 0.312); glassPane(g, 0.18, 0.12, 0.02);
      g.at(0.5, 0.02, z * 0.42).slab(rect(0.5, 0.24, 0.07), -0.0, 0.07, S.lo);
      g.at(-0.42, 0.06, z * 0.42).slab(rect(0.84, 0.26, g.side ? 0 : 0.08), 0, 0.07, S.main);
      g.at(-0.36, 0.17, z * 0.4).box(0.46, 0.1, 0.16, PAL.sand, { b: 0.02 });
      for (const x of [-0.52, -0.36, -0.2]) g.at(x, 0.24, z * 0.4).cyl(0.045, 0.2, PAL.brass, { ax: 'z', seg: 6, cast: false, rough: 90 });
    }
    lampPair(g, 0.77, 0.06, 0.2, 0.045);
    for (const [i, z] of [[0, -1], [1, 1]]) {
      g.part('s' + i, 'h', -0.66, 0.02, z * 0.22); g.tumbles();
      g.at().bar([0, 0, 0], [-0.3, 0, z * 0.1], 0.08, PAL.iron);
      g.at(-0.31, 0, z * 0.1).box(0.06, 0.2, 0.22, PAL.hazard, { b: 0.015 });
    }
    g.part('t', 'h', -0.34, 0.12, 0);
    g.at(0, 0.03, 0).cyl(0.25, 0.1, PAL.iron, { seg: 10 });
    for (const z of [-0.15, 0.15]) g.at(0, 0, z).xtr([[0.18, 0.06], [0.07, 0.36], [-0.07, 0.36], [-0.2, 0.06]], 0.07, PAL.cream, { b: 0.015 });
    g.part('p', 't', 0, 0.31, 0); g.tumbles();
    g.at(0.12, 0, 0).box(0.5, 0.17, 0.2, S.main, { b: 0.03, r: 0.03 });
    g.at(-0.06, 0, 0).cyl(0.075, 0.38, PAL.iron, { ax: 'z', seg: 8 });
    g.part('g', 'p', 0, 0.02, 0);
    g.at(-0.2, 0, 0).box(0.24, 0.2, 0.18, PAL.dark, { b: 0.025 });
    g.at(0.6, 0.02, 0).cyl(0.085, 0.84, PAL.cream, { ax: 'x', seg: 9, r1: 0.07 });
    for (const x of [0.42, 0.78]) g.at(x, 0.02, 0).cyl(0.098, 0.09, S.main, { ax: 'x', seg: 9, cast: false });
    g.at(1.09, 0.02, 0).box(0.2, 0.15, 0.24, PAL.dark, { b: 0.025, r: 0.03 });
    g.mark('m', 1.24, 0.02, 0);
    wheels(g, [0.5, -0.22, -0.56], 0.42, 0.19, 0.18);
  },
  drive(rig) {
    const sp = new Springs(rig.n.h, { kick: 2.2, stiff: 100, damp: 9 }), tu = new Turret(rig.n.t, { max: 3 });
    let k = 0, dep = 0, e = 0.02;
    return (c) => {
      if (c.fired) k = 1; k = damp(k, 0, 3, c.dt);
      dep = damp(dep, c.move < 0.1 ? 1 : 0, 6, c.dt);
      sp.o.rattle = 0.014; const y = tu.step(c); sp.step(c, y);
      e = damp(e, (c.aim !== null ? 0.84 : 0.62) * dep + 0.02 - c.stun * 0.45, 5, c.dt); rig.n.p.rz = e;
      rig.n.g.x = -smooth(0, 1, k) * 0.32;
      for (const leg of rig.row('s')) leg.rz = lerp(-0.9, 0.62, dep);
      c.steer = true; spin(0.19, 6, c);
    };
  },
};

// ---------- Aegis ----------
const aegis = {
  height: 1.28,
  build(g) {
    const S = g.S;
    g.ao = [0, 0.55, 0.6];
    g.part('h', null, 0, 0.26, 0);
    g.at(-0.04, -0.02, 0).box(1.3, 0.12, 0.46, PAL.dark, { b: 0.02 });
    g.at(-0.28, 0.12, 0).slab(rect(0.86, 0.72, g.side ? 0.02 : 0.14), -0.08, 0.14, PAL.cream, { t: 0.92 });
    if (g.side) g.at().xtr([[0.82, -0.04], [0.76, 0.1], [0.52, 0.34], [0.22, 0.34], [0.18, -0.04]], 0.66, S.main);
    else g.at().xtr([[0.7, -0.06], [0.77, 0.04], [0.74, 0.16], [0.58, 0.32], [0.3, 0.36], [0.2, 0.3], [0.18, -0.04]], 0.66, S.main);
    g.at(0.665, 0.235, 0, { rz: g.side ? -0.8 : -0.78 }); glassPane(g, 0.18, 0.03, 0.52);
    lampPair(g, 0.73, 0.03, 0.22, 0.05);
    for (const z of [-1, 1]) {
      g.at(-0.28, 0.08, z * 0.43).slab(rect(0.84, 0.18, 0.05), 0, 0.06, S.lo);
      g.at(-0.02, 0.32, z * 0.26).cyl(0.075, 0.24, PAL.brass, { seg: 7, rough: 90 }); g.at(-0.54, 0.32, z * 0.26).cyl(0.075, 0.24, PAL.brass, { seg: 7, rough: 90 });
    }
    g.at(-0.28, 0.4, 0).cyl(0.15, 0.5, PAL.iron, { seg: 9, r1: 0.1 });
    for (const y of [0.3, 0.42]) g.at(-0.28, y, 0).cyl(0.2, 0.05, S.hi, { seg: 10, glow: 100, ch: GLOW.a, cast: false });
    g.part('u', 'h', -0.24, 0.68, 0);
    const n = 12, prof = [[0.6, -0.1], [0.63, -0.05], [0.42, 0.08], [0.17, 0.13]];
    const pie = Array.from({ length: n }, (_, i) => ((i >> 1) & 1 ? PAL.cream : S.main));
    const ring = ([r, h]) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, q = g.side && r > 0.3 ? r * (i % 2 ? 0.76 : 1.12) : r; return [Math.cos(a) * q, h, Math.sin(a) * q]; });
    g.at().loft(prof.map(ring), S.main, { bands: [PAL.dark, pie, pie], c0: PAL.dark });
    g.part('o', 'h', -0.24, 0.86, 0);
    if (g.side) g.at().ball(0.17, S.hi, { seg: 6, rings: 2, sm: 0, h: 1.15, glow: 100, ch: GLOW.a }); else g.at().ball(0.155, S.hi, { seg: 9, rings: 4, glow: 100, ch: GLOW.a });
    g.part('g', 'h', 0.42, 0.38, 0);
    g.at(0, 0.02, 0).cyl(0.1, 0.08, PAL.dark, { seg: 8 });
    g.at(0.2, 0.05, 0).cyl(0.035, 0.34, PAL.dark, { ax: 'x', seg: 6 });
    g.mark('m', 0.4, 0.05, 0);
    wheels(g, [0.48, -0.1, -0.56], 0.42, 0.195, 0.18);
  },
  drive(rig, side) {
    const sp = new Springs(rig.n.h, { kick: 0.15 }), tu = new Turret(rig.n.g, { max: 8 }); let sp2 = 1;
    return (c) => {
      sp.step(c, tu.step(c)); sp2 = damp(sp2, 1 - c.stun, 3, c.dt);
      rig.n.u.ry += c.dt * 0.9 * sp2; rig.n.u.rz = -c.stun * 0.18; rig.n.o.y = 0.86 + Math.sin(c.t * 2.4) * 0.025 * sp2 - c.stun * 0.05;
      rig.light(0, null, (0.75 + 0.3 * Math.sin(c.t * 4)) * sp2);
      c.steer = true; spin(0.195, 6, c);
    };
  },
};

// ---------- Colossus ----------
const THIGH = 0.44, SHIN = 0.62, FOOT = 0.1;
const LEGS = [[1, -1], [1, 1], [-1, -1], [-1, 1]];
const colossus = {
  height: 1.95,
  build(g) {
    const S = g.S;
    g.ao = [0, 0.9, 0.5];
    g.part('b', null, 0, 0.98, 0);
    g.at(0, -0.1, 0).slab(ngon(0.36, 8, TAU / 16), -0.08, 0.1, PAL.dark);
    g.at(0, -0.2, 0).cyl(0.2, 0.14, PAL.iron, { seg: 8 });
    g.part('t', 'b', 0, 0.06, 0);
    const top = g.side
      ? [[0.66, 0.1], [0.34, 0.4], [-0.42, 0.44], [-0.66, 0.22], [-0.66, -0.22], [-0.42, -0.44], [0.34, -0.4], [0.66, -0.1]]
      : [[0.56, 0.22], [0.36, 0.41], [-0.36, 0.44], [-0.58, 0.28], [-0.62, 0], [-0.58, -0.28], [-0.36, -0.44], [0.36, -0.41], [0.56, -0.22], [0.6, 0]];
    g.at().slab(top.map(([x, z]) => [x * 0.94, z * 0.94]), -0.04, 0.12, PAL.cream, { b: 0 });
    g.at().slab(top, 0.1, 0.46, S.main, { t: 0.72, b: 0.06, under: true });
    g.at(0.5, 0.15, 0).xtr([[0.0, -0.13], [0.26, -0.1], [0.3, 0.04], [0.14, 0.17], [-0.1, 0.17]], 0.34, PAL.cream);
    g.at(0.735, 0.17, 0, { rz: -0.7 }).box(0.13, 0.03, 0.26, PAL.amber, { b: 0, glow: 150, cast: false });
    g.at(-0.08, 0.465, 0).badge(0.17);
    for (const z of [-1, 1]) {
      g.at(-0.42, 0.44, z * 0.2).cyl(0.075, 0.3, PAL.iron, { seg: 7 }); g.at(-0.42, 0.6, z * 0.2).cyl(0.09, 0.06, PAL.dark, { seg: 7 });
      g.at(-0.0, 0.2, z * 0.42).cyl(0.1, 0.2, PAL.dark, { ax: 'z', seg: 8 });
    }
    antenna(g, -0.3, 0.44, 0, 0.34);
    for (const [i, z] of [[0, -0.6], [1, 0.6]]) {
      g.part('g' + i, 't', 0.02, 0.22, z);
      if (g.side) g.at().xtr([[0.34, -0.11], [0.26, 0.16], [-0.3, 0.2], [-0.36, -0.1]], 0.26, S.main);
      else g.at().xtr([[0.3, -0.12], [0.32, 0.02], [0.22, 0.16], [-0.2, 0.18], [-0.32, 0.08], [-0.32, -0.08], [-0.24, -0.14]], 0.26, S.main);
      g.at(0.52, 0, 0).cyl(0.085, 0.5, PAL.steel, { ax: 'x', seg: 8 });
      g.at(0.42, 0, 0).cyl(0.105, 0.12, PAL.cream, { ax: 'x', seg: 8, cast: false });
      g.at(0.82, 0, 0).cyl(0.125, 0.17, PAL.dark, { ax: 'x', seg: 8, b: 0.02 });
      g.mark('m' + i, 0.94, 0, 0);
    }
    LEGS.forEach(([sx, sz], i) => {
      g.part('u' + i, null, sx * 0.3, 0.86, sz * 0.26); g.tumbles();
      g.at(THIGH / 2, 0, 0).box(THIGH + 0.1, 0.17, 0.19, PAL.iron, { b: 0.03 });
      g.at(THIGH * 0.62, 0.085, 0).box(THIGH * 0.72, 0.09, 0.25, S.main, { b: 0.03, r: g.side ? 0 : 0.05 });
      g.at(THIGH, 0, 0).cyl(0.115, 0.25, PAL.dark, { ax: 'z', seg: 8 });
      g.part('v' + i, 'u' + i, THIGH, 0, 0);
      g.at(SHIN * 0.5, 0, 0).box(SHIN * 0.98, 0.15, 0.16, PAL.cream, { b: 0.03 });
      g.at(SHIN * 0.4, 0.07, 0).box(SHIN * 0.5, 0.08, 0.2, S.lo, { b: 0.025 });
      g.part('q' + i, null, sx * 0.58, 0, sz * 0.52);
      g.at().slab(ngon(0.21, 8, TAU / 16), 0, 0.09, PAL.dark, { t: 0.85 });
      g.at(0, 0.1, 0).cyl(0.11, 0.08, PAL.iron, { seg: 8 });
      g.at(0.14, 0.06, 0).slab(g.side ? [[0.16, 0], [0, 0.13], [0, -0.13]] : rect(0.13, 0.22, 0.04), 0, 0.07, S.main);
    });
  },
  drive(rig) {
    const N = rig.n, feet = LEGS.map(([sx, sz], i) => ({ rx: sx * 0.56, rz: sz * 0.5, x: sx * 0.56, z: sz * 0.5, y: 0, t: 1, ax: 0, az: 0, bx: 0, bz: 0, g: i === 0 || i === 3 ? 0 : 1 }));
    const tu = new Turret(N.t, { max: 2.6, rate: 6, scan: 0.12 }), k = [0, 0];
    const G = rig.row('g'), U = rig.row('u'), K = rig.row('v'), H = rig.row('q'), busy = [false, false];
    let gun = 0, dip = 0, vdip = 0, roll = 0, pitch = 0, vp = 0;
    const f = (c) => {
      const dt = Math.min(c.dt, 0.05);
      if (c.fired) { gun ^= 1; k[gun] = 1; vp += Math.cos(tu.yaw) * 0.9; vdip -= 0.5; }
      const ca = Math.cos(c.dyaw), sa = Math.sin(c.dyaw), T = clamp(0.5 / Math.max(c.vel, 0.9), 0.2, 0.42);
      const lead = Math.min(0.24, c.vel * T * 0.55); busy[0] = busy[1] = false;
      for (const q of feet) if (q.t < 1) busy[q.g] = true;
      let stepped = false;
      for (const q of feet) {
        if (q.t >= 1) {
          const x = q.x - c.dx, z = q.z - c.dz; q.x = x * ca - z * sa; q.z = x * sa + z * ca; // a planted foot stays put while the body moves over it
          const d = Math.hypot(q.x - q.rx, q.z - q.rz);
          if (!busy[q.g ^ 1] && d > (c.move > 0.1 ? 0.2 : 0.05) && c.stun < 0.5) { q.t = 0; q.ax = q.x; q.az = q.z; busy[q.g] = true; }
        }
        if (q.t < 1) {
          const x = q.ax - c.dx, z = q.az - c.dz; q.ax = x * ca - z * sa; q.az = x * sa + z * ca; q.t = Math.min(1, q.t + dt / T);
          const e = smooth(0, 1, q.t); q.x = lerp(q.ax, q.rx + lead, e); q.z = lerp(q.az, q.rz, e); q.y = Math.sin(q.t * Math.PI) * 0.2;
          if (q.t >= 1) { q.y = 0; stepped = true; }
        }
        if (Math.hypot(q.x - q.rx, q.z - q.rz) > 0.7) { q.x = q.rx; q.z = q.rz; q.t = 1; q.y = 0; }
      }
      if (stepped) { vdip -= 0.55; f.steps++; }
      vdip += (-dip * 160 - vdip * 14) * dt; dip += vdip * dt; vp += (-pitch * 110 - vp * 11) * dt; pitch += vp * dt;
      let up = 0; for (const q of feet) up += (q.t < 1 ? 1 : 0) * Math.sign(q.rz) * 0.5;
      roll = damp(roll, up * 0.05, 8, dt);
      const by = N.b.y0 + dip + Math.sin(c.t * 1.3) * 0.008 - c.stun * 0.16;
      N.b.y = by; N.b.rx = roll + c.stun * 0.07; N.b.rz = pitch - c.move * 0.03 - c.stun * 0.05; N.b.x = 0;
      tu.step(c);
      for (let i = 0; i < 2; i++) { k[i] = damp(k[i], 0, 4.5, dt); G[i].x = 0.02 - smooth(0, 1, k[i]) * 0.2; G[i].rz = -c.stun * 0.3; }
      for (let i = 0; i < 4; i++) {
        const q = feet[i], u = U[i], v = K[i], h = H[i], hy = by - 0.12;
        h.x = q.x; h.y = q.y; h.z = q.z; h.rz = q.t < 1 ? -Math.cos(q.t * Math.PI) * 0.25 : 0;
        const dx = q.x - u.x0, dz = q.z - u.z0, r = Math.hypot(dx, dz), yy = q.y + FOOT + 0.02 - hy;
        const d = clamp(Math.hypot(r, yy), 0.2, THIGH + SHIN - 0.01);
        u.y = hy; u.ry = -Math.atan2(dz, dx);
        u.rz = Math.atan2(yy, r) + Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
        v.rz = Math.acos(clamp((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN), -1, 1)) - Math.PI;
      }
    };
    f.steps = 0; f.muzzle = () => 'm' + gun;
    return f;
  },
};

// ---------- Harvester ----------
export function shard(g, x, z, h, r, o = {}) {
  const c = o.c ?? PAL.crystal, lx = o.lx ?? 0, lz = o.lz ?? 0, seg = o.seg ?? 5, ph = o.ph ?? x * 7 + z * 3;
  const ring = (rr, y) => Array.from({ length: seg }, (_, i) => { const a = (i / seg) * TAU + ph, f = y / h; return [x + lx * f + Math.cos(a) * rr, (o.y || 0) + y, z + lz * f + Math.sin(a) * rr]; });
  const side = Array.from({ length: seg }, (_, i) => [PAL.crystalLo, c, lighten(c, 0.3), c, darken(c, 0.2)][i % 5]);
  g.at().loft([ring(r * 0.8, 0), ring(r, h * 0.62), ring(0.001, h)], c, { bands: [side, side.map((q) => lighten(q, 0.4))], cap0: false, cap1: false, glow: o.glow ?? 26, rough: 45, cast: o.cast });
}
const harvester = {
  height: 1.2,
  build(g) {
    const S = g.S;
    g.ao = [0, 0.55, 0.6];
    g.part('h', null, 0, 0.3, 0);
    g.at(-0.04, -0.02, 0).box(1.2, 0.16, 0.56, PAL.dark, { b: 0.02 });
    // Hopper: four leaning walls so the load shows from above.
    const wall = (x, z, w, d, rx, rz, c) => g.at(x, 0.27, z, { rx, rz }).box(w, 0.42, d, c, { b: 0.02, edge: PAL.cream });
    for (const z of [-1, 1]) wall(-0.24, z * 0.4, 0.94, 0.07, z * 0.2, 0, S.main);
    wall(-0.71, 0, 0.07, 0.8, 0, 0.2, S.main); wall(0.23, 0, 0.07, 0.8, 0, -0.2, S.main);
    g.at(-0.24, 0.12, 0).box(0.9, 0.05, 0.74, PAL.black, { b: 0 });
    for (const x of [-0.5, 0.02]) for (const z of [-1, 1]) g.at(x, 0.26, z * 0.44, { rx: z * 0.2 }).box(0.07, 0.4, 0.05, PAL.cream, { b: 0, cast: false });
    g.at(0.46, 0.2, 0).xtr([[0.2, -0.14], [0.2, 0.1], [0.08, 0.36], [-0.16, 0.36], [-0.18, -0.14]], 0.56, PAL.cream);
    g.at(0.61, 0.42, 0, { rz: -1.14 }); glassPane(g, 0.22, 0.03, 0.44);
    for (const z of [-1, 1]) { g.at(0.46, 0.42, z * 0.285); glassPane(g, 0.18, 0.16, 0.02); }
    g.at(0.4, 0.58, 0).box(0.26, 0.05, 0.6, S.main, { b: 0.02, r: g.side ? 0 : 0.05 });
    g.at(0.4, 0.64, 0.18).cyl(0.055, 0.09, PAL.amber, { seg: 7, glow: 130, ch: GLOW.blink });
    g.at(-0.72, 0.06, 0).box(0.05, 0.12, 0.6, PAL.hazard, { b: 0 });
    g.part('c', 'h', -0.24, 0.1, 0);
    for (const [x, z, h, r, lx, lz] of [[-0.2, -0.12, 0.44, 0.15, -0.06, -0.05], [0.14, 0.1, 0.52, 0.17, 0.05, 0.04], [-0.12, 0.2, 0.36, 0.13, -0.04, 0.06], [0.2, -0.18, 0.38, 0.14, 0.06, -0.05], [0, 0, 0.42, 0.14, 0, 0], [-0.33, 0.08, 0.32, 0.12, -0.05, 0]]) shard(g, x, z, h, r, { lx, lz });
    g.part('r', 'h', 0.42, -0.02, 0);
    for (const z of [-1, 1]) g.at().bar([0, 0, z * 0.38], [0.36, -0.04, z * 0.46], 0.08, S.lo, { h: 0.12 });
    g.part('d', 'r', 0.36, -0.05, 0); g.tumbles();
    g.at().cyl(0.13, 0.84, PAL.iron, { ax: 'z', seg: 8 });
    for (const z of [-0.43, 0.43]) g.at(0, 0, z).cyl(0.21, 0.04, PAL.dark, { ax: 'z', seg: 8, sm: 0 });
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; g.at(Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0, { rz: a }).box(0.12, 0.05, 0.82, PAL.hazard, { b: 0 }); }
    wheels(g, [0.3, -0.5], 0.47, 0.27, 0.24);
  },
  drive(rig) {
    const sp = new Springs(rig.n.h, { pitch: 0.03 }); let work = 0, load = 0.35, still = 0;
    return (c) => {
      still = c.move < 0.1 ? still + c.dt : 0;
      work = damp(work, still > 0.5 && c.stun < 0.5 ? 1 : 0, 3, c.dt);
      sp.step(c); rig.n.h.y += Math.sin(c.t * 31) * 0.006 * work; rig.n.h.rz += Math.sin(c.t * 23) * 0.006 * work;
      rig.n.r.rz = lerp(0.42, -0.08 + Math.sin(c.t * 3) * 0.06, work); rig.n.d.rz -= c.dt * (7 * work + c.move * 1.5);
      load = work > 0.5 ? (load + c.dt / 9) % 1.25 : load; const q = 0.45 + 0.6 * smooth(0, 1, Math.min(load, 1)) * (1 - smooth(1.05, 1.25, load));
      rig.n.c.sy = q; rig.n.c.sx = rig.n.c.sz = 0.86 + q * 0.16;
      spin(0.27, 4, c);
    };
  },
};

export const VEHICLES = { dingo, bastion, hailstorm, longbow, aegis, colossus, harvester };
