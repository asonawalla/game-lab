// Foot soldiers: squads of big-headed toy figures. Each figure is five rigid parts (stand, body, arms, two legs).
import { PAL, mix, rect, clamp, lerp, damp, smooth, turnTo, overshoot, lighten, darken } from './models-kit.js';

const HIP = 0.3, SHOULDER = 0.25;

// ---------- parts of a figure ----------
function head(g, i, o) {
  const S = g.S, skin = PAL.skins[(i * 2 + g.side * 3) % PAL.skins.length];
  g.at(0.02, 0.405, 0).ball(0.15, skin, { seg: 8, rings: 4, cast: false });
  if (o.head !== 'mask') for (const z of [-0.055, 0.055]) g.at(0.16, 0.395, z).box(0.03, 0.065, 0.036, PAL.black, { b: 0, cast: false });
  if (o.head === 'mask') {
    g.at(0.06, 0.385, 0).box(0.2, 0.15, 0.2, PAL.dark, { r: 0.05, b: 0.02 });
    for (const z of [-0.055, 0.055]) g.at(0.165, 0.42, z).cyl(0.045, 0.03, PAL.amber, { ax: 'x', seg: 6, cast: false, glow: 90 });
    g.at(0.18, 0.34, 0).cyl(0.05, 0.08, PAL.iron, { ax: 'x', seg: 6, cast: false });
  }
  if (o.head === 'cap') {
    const cap = S.main;
    g.at(-0.005, 0.455, 0).lathe(g.side ? [[0.17, 0], [0.175, 0.07], [0.07, 0.17], [0, 0.19]] : [[0.165, 0], [0.165, 0.06], [0.11, 0.13], [0, 0.155]], cap, { seg: g.side ? 5 : 9, sm: g.side ? 0 : 2, ph: g.side ? 0 : 0.3 });
    g.at(0.18, 0.475, 0, { rz: -0.1 }).box(0.16, 0.03, 0.22, S.lo, { b: 0, tz: 1 });
    g.at(-0.03, 0.485, 0).box(0.34, 0.045, 0.31, PAL.dark, { r: 0.09, b: 0 });
    return;
  }
  if (o.head === 'hood') { // draped cape and hood, seen as one swept shape from above
    const c = S.main;
    g.at(-0.045, 0.385, 0, { rz: 0.22 }).lathe(g.side ? [[0.2, 0], [0.205, 0.1], [0.1, 0.22], [0, 0.3]] : [[0.2, 0], [0.205, 0.09], [0.135, 0.19], [0, 0.225]], c, { seg: g.side ? 5 : 9, sm: g.side ? 0 : 2, sq: [0.95, 0.95] });
    g.at(-0.13, 0.12, 0, { rz: -0.3 }).slab([[0.1, 0.14], [0.1, -0.14], [-0.12, -0.24], [-0.2, 0], [-0.12, 0.24]], -0.17, 0.2, mix(c, S.lo, 0.5), { t: 0.62, b: 0.02 });
    g.at(-0.16, 0.02, 0, { rz: -0.3 }).slab([[0.1, 0.17], [0.1, -0.17], [-0.14, -0.28], [-0.23, 0], [-0.14, 0.28]], -0.17, -0.03, PAL.khaki, { t: 0.9, b: 0.015 });
    return;
  }
  const c = o.helmet ?? S.main;
  if (g.side) {
    g.at(-0.01, 0.445, 0, { rz: 0.1 }).lathe([[0.235, 0], [0.225, 0.07], [0.13, 0.2], [0, 0.3]], c, { seg: 6, sm: 0, ph: 0, bands: [darken(c, 0.25)] });
    g.at(-0.03, 0.575, 0, { rz: 0.1 }).xtr([[0.19, -0.04], [0.02, 0.21], [-0.2, 0.05], [-0.19, -0.06]], 0.05, PAL.cream, { b: 0, cast: false });
  } else {
    g.at(-0.01, 0.44, 0, { rz: 0.1 }).lathe([[0.245, 0], [0.235, 0.035], [0.2, 0.05], [0.18, 0.14], [0.1, 0.215], [0, 0.235]], c, { seg: 9, sm: 2 });
    g.at(-0.015, 0.495, 0, { rz: 0.1 }).lathe([[0.212, -0.008], [0.2, 0.055]], PAL.cream, { seg: 9, cap0: false, cap1: false, cast: false });
  }
}
function arms(g, i, o, weapon) {
  const S = g.S, skin = o.gloves ?? PAL.skins[(i * 2 + g.side * 3) % PAL.skins.length], sl = o.sleeve ?? mix(S.main, S.lo, 0.45);
  for (const [z, hx, hz, hy] of o.grip ?? [[-0.2, 0.36, -0.01, -0.09], [0.2, 0.17, 0.1, -0.12]]) {
    g.at().bar([0, 0.01, z], [hx * 0.45, -0.12, z * 1.05], 0.11, sl, { cast: false });
    g.at().bar([hx * 0.4, -0.12, z * 1.05], [hx, hy, hz], 0.09, sl, { cast: false });
    g.at(hx, hy, hz).box(0.09, 0.09, 0.09, skin, { b: 0, cast: false });
  }
  weapon(g, i);
}
function figure(g, i, o) {
  const S = g.S, bulk = o.bulk ?? 1, coat = o.coat ?? S.main, trousers = o.trousers ?? PAL.khaki;
  g.part('f' + i, null, o.spots[i][0], 0, o.spots[i][1]);
  g.part('b' + i, 'f' + i, 0, HIP, 0);
  g.at().slab(rect(0.24 * bulk, 0.35 * bulk, 0.06), -0.03, 0.31, coat, { t: 0.92, b: 0.035 });
  g.at(0, 0.02, 0).box(0.255 * bulk, 0.06, 0.365 * bulk, PAL.dark, { b: 0, r: 0.06, cast: false });
  head(g, i, o);
  o.pack?.(g, i);
  g.part('a' + i, 'b' + i, 0, SHOULDER, 0); g.tumbles();
  arms(g, i, o, o.weapon);
  for (const [n, z] of [['l', -0.095], ['r', 0.095]]) {
    g.part(n + i, 'f' + i, 0, HIP, z * bulk); g.tumbles();
    g.at(0, -0.1, 0).box(0.13 * bulk, 0.22, 0.14 * bulk, trousers, { b: 0 });
    g.at(0.03, -0.25, 0).box(0.21, 0.1, 0.15 * bulk, PAL.dark, { b: 0.02, cast: false });
  }
}

const rucksack = (g) => {
  g.at(-0.19, 0.16, 0).box(0.15, 0.25, 0.27, PAL.sand, { r: 0.03, b: 0.03 });
  g.at(-0.17, 0.32, 0).cyl(0.055, 0.31, PAL.cream, { ax: 'z', seg: 6, cast: false });
};
const rifle = (g, i) => {
  g.at(0.2, -0.07, 0.05).box(0.34, 0.1, 0.065, PAL.dark, { b: 0.015 });
  g.at(-0.02, -0.075, 0.07).box(0.16, 0.1, 0.06, PAL.wood, { b: 0 });
  g.at(0.48, -0.055, 0.05).box(0.26, 0.045, 0.045, PAL.iron, { b: 0 });
  g.at(0.24, -0.16, 0.05, { rz: 0.25 }).box(0.06, 0.12, 0.05, PAL.black, { b: 0, cast: false });
  g.mark('m' + i, 0.62, -0.05, 0.05);
};
const launcher = (g, i) => {
  const c = PAL.cream, z = 0.17, y = 0.09;
  g.at(0.06, y, z).cyl(0.09, 0.78, c, { ax: 'x', seg: 8 });
  g.at(-0.4, y, z).cyl(0.13, 0.17, PAL.dark, { ax: 'x', seg: 8, r1: 0.085 });
  g.at(0.42, y, z).cyl(0.115, 0.1, g.S.main, { ax: 'x', seg: 8 });
  g.at(-0.12, y, z).cyl(0.102, 0.12, g.S.main, { ax: 'x', seg: 8, cast: false });
  g.at(0.5, y, z).lathe([[0.075, 0], [0.09, 0.05], [0, 0.2]], PAL.hazard, { ax: 'x', seg: 7, sm: g.side ? 0 : 1 });
  g.at(0.16, y + 0.1, z - 0.05).box(0.14, 0.09, 0.06, PAL.dark, { b: 0.015 });
  g.mark('m' + i, 0.72, y, z);
};
const rockets = (g) => {
  g.at(-0.2, 0.12, 0).box(0.13, 0.26, 0.3, PAL.olive, { b: 0.02 });
  for (const z of [-0.08, 0.08]) {
    g.at(-0.21, 0.23, z).cyl(0.06, 0.34, PAL.cream, { seg: 6 });
    g.at(-0.21, 0.4, z).lathe([[0.062, 0], [0, 0.13]], PAL.hazard, { seg: 6 });
  }
};
const tanks = (g) => {
  for (const z of [-0.105, 0.105]) {
    g.at(-0.23, 0.17, z).lathe([[0.05, -0.2], [0.1, -0.15], [0.1, 0.17], [0.045, 0.235]], PAL.hazard, { seg: 8, bands: [undefined, undefined, lighten(PAL.hazard, 0.35)] });
    g.at(-0.23, 0.14, z).cyl(0.104, 0.07, PAL.dark, { seg: 8, cast: false });
  }
  g.at(-0.2, 0.42, 0).box(0.07, 0.05, 0.2, PAL.iron, { b: 0 });
};
const flamer = (g, i) => {
  g.at(0.22, -0.08, 0.05).cyl(0.065, 0.36, PAL.dark, { ax: 'x', seg: 7 });
  g.at(0.5, -0.08, 0.05).cyl(0.05, 0.22, PAL.steel, { ax: 'x', seg: 7 });
  g.at(0.63, -0.08, 0.05).cyl(0.06, 0.09, PAL.brassLo, { ax: 'x', seg: 7, r1: 0.09 });
  g.at(0.69, -0.08, 0.05).ball(0.045, 0xffa020, { seg: 6, rings: 3, glow: 170, cast: false });
  g.at(0.16, -0.19, 0.05).cyl(0.05, 0.14, PAL.hazard, { seg: 6, cast: false });
  g.mark('m' + i, 0.72, -0.08, 0.05);
};
const sniper = (g, i) => {
  if (i) { // the spotter's field glasses
    for (const z of [-0.05, 0.05]) g.at(0.32, 0.09, z).cyl(0.048, 0.15, PAL.dark, { ax: 'x', seg: 6, r1: 0.058 });
    g.at(0.31, 0.1, 0).box(0.08, 0.05, 0.08, PAL.iron, { b: 0, cast: false });
    return;
  }
  g.at(0.16, -0.05, 0.05).box(0.42, 0.1, 0.075, PAL.wood, { b: 0.015 });
  g.at(-0.08, -0.08, 0.06).box(0.18, 0.13, 0.065, PAL.wood, { b: 0.015 });
  g.at(0.68, -0.035, 0.05).box(0.66, 0.05, 0.05, PAL.iron, { b: 0 });
  g.at(1.02, -0.035, 0.05).box(0.12, 0.085, 0.085, PAL.dark, { b: 0.015 });
  g.at(0.2, 0.065, 0.05).cyl(0.045, 0.26, PAL.dark, { ax: 'x', seg: 6 });
  g.at(0.34, 0.065, 0.05).cyl(0.05, 0.03, 0x9fe8ff, { ax: 'x', seg: 6, glow: 60, cast: false });
  for (const z of [-0.09, 0.19]) g.at().bar([0.66, -0.05, 0.05], [0.7, -0.27, z], 0.028, PAL.iron, { cast: false });
  g.mark('m0', 1.1, -0.035, 0.05);
};
// The Key Runner's burden: an oversized brass key carried flat across the shoulder, bow behind.
export function brassKey(g, len, th, o = {}) {
  const c = o.color ?? PAL.brass, r = len * 0.2, hi = PAL.brassHi;
  g.group(o.x || 0, o.y || 0, o.z || 0, { ry: o.ry || 0, rx: o.rx || 0, rz: o.rz || 0 }, () => {
    g.at(-len / 2 + r, 0, 0).hoop(r * 0.5, r, th, c, { seg: o.seg ?? 12, sm: 1, edge: hi, rough: 90 });
    g.at(-len / 2 + r * 2 + 0.01, 0, 0).box(len * 0.07, th * 1.25, r * 0.95, c, { edge: hi, rough: 90 });
    g.at(len * 0.18, 0, 0).box(len * 0.62, th * 0.95, r * 0.42, c, { edge: hi, rough: 90 });
    for (const [x, w, d] of [[0.45, 0.08, 0.95], [0.33, 0.08, 0.7]]) g.at(len * x, 0, r * d * 0.55).box(len * w, th * 0.95, r * d, c, { edge: hi, rough: 90 });
  });
}
const runnerGear = (g, i) => {
  if (!i) { brassKey(g, 0.98, 0.085, { x: -0.02, y: 0.13, z: 0.2, ry: 0.12 }); g.mark('m0', 0.35, 0, 0); return; }
  g.at(0.38, -0.05, 0.02).box(0.2, 0.07, 0.055, PAL.dark, { b: 0 });
  g.at(0.3, -0.12, 0.02).box(0.06, 0.1, 0.05, PAL.wood, { b: 0, cast: false });
  g.mark('m1', 0.5, -0.04, 0.02);
};
const satchel = (g, i) => { if (i) { g.at(-0.17, 0.13, 0).box(0.12, 0.2, 0.24, PAL.sand, { r: 0.03 }); } };

export const SQUADS = {
  rifle: { scale: 0.92, height: 1.06, spots: [[0.36, 0.02], [0.0, -0.37], [-0.02, 0.4], [-0.42, -0.02]], pack: rucksack, weapon: rifle },
  rocket: { scale: 1.06, height: 1.16, spots: [[0.12, -0.32], [-0.14, 0.27]], pack: rockets, weapon: launcher, coat: undefined,
    grip: [[-0.2, 0.3, 0.09, 0.0], [0.2, 0.12, 0.2, -0.04]] },
  scorcher: { scale: 0.98, height: 1.1, spots: [[0.3, -0.03], [-0.16, -0.38], [-0.2, 0.36]], pack: tanks, weapon: flamer, head: 'mask', bulk: 1.16, trousers: PAL.olive, gloves: PAL.dark, helmet: undefined },
  marksman: { scale: 1.06, height: 1.12, spots: [[0.0, 0.17], [-0.3, -0.34]], weapon: sniper, head: 'hood', trousers: PAL.olive, kneel: true,
    grip: [[-0.2, 0.36, 0.03, -0.07], [0.2, 0.12, 0.08, -0.1]] },
  runner: { scale: 1.07, height: 1.16, spots: [[0.14, 0.12], [-0.26, -0.3]], pack: satchel, weapon: runnerGear, head: 'cap', scarf: true, trousers: PAL.sand, stride: 1.25,
    grip: [[-0.2, 0.3, -0.12, -0.12], [0.2, 0.16, 0.2, 0.06]] },
};

export function buildSquad(g, type) {
  const o = SQUADS[type];
  g.ao = [0, 0.36, 0.6];
  for (let i = 0; i < o.spots.length; i++) {
    figure(g, i, o);
    if (o.scarf) {
      g.part('s' + i, 'b' + i, -0.1, 0.29, 0); g.tumbles();
      g.at(0.09, 0, 0).cyl(0.15, 0.07, PAL.cream, { seg: 8, cast: false });
      g.at(-0.2, 0.0, 0.03, { rz: 0.05 }).slab(g.side ? [[0.2, 0.07], [0.2, -0.07], [-0.3, 0]] : [[0.2, 0.06], [0.2, -0.06], [-0.2, -0.09], [-0.2, 0.09]], -0.02, 0.02, PAL.cream, { b: 0, under: true });
    }
    g.spare('f' + i, 'b' + i, 'a' + i, 'l' + i, 'r' + i, ...(o.scarf ? ['s' + i] : []));
  }
}

export class Squad {
  constructor(rig, type, side) {
    this.r = rig; this.o = SQUADS[type]; this.type = type; this.n = this.o.spots.length;
    this.f = this.o.spots.map((p, i) => ({
      i, stand: rig.n['f' + i], body: rig.n['b' + i], arms: rig.n['a' + i], l: rig.n['l' + i], r: rig.n['r' + i], scarf: rig.n['s' + i],
      x: p[0], z: p[1], yaw: 0, kick: 0, fall: 0, seed: i * 1.7 + side * 0.6, run: 0,
    }));
    this.shooter = 0; this.kneel = 0; this.cx = this.cz = 0;
  }
  alive(hp) { return Math.max(1, Math.ceil(hp * this.n - 0.02)); }
  muzzleName() { return 'm' + (this.type === 'runner' ? (this.f[1].fall > 0 ? 0 : 1) : this.o.kneel ? 0 : this.shooter); }
  update(c) {
    const { dt } = c, o = this.o, alive = this.alive(c.hp), close = lerp(0.72, 1, alive / this.n);
    if (c.fired) {
      this.shooter = (this.shooter + 1) % alive;
      const k = this.type === 'runner' ? Math.min(1, alive - 1) : o.kneel ? 0 : this.shooter;
      this.f[k].kick = 1;
      if (this.type === 'scorcher') for (const f of this.f) f.kick = Math.max(f.kick, 0.7);
    }
    // Survivors drift together, so a thinned squad still stands in the middle of its hex.
    let mx = 0, mz = 0; for (let i = 0; i < alive; i++) { mx += this.f[i].x / alive; mz += this.f[i].z / alive; }
    this.cx = damp(this.cx, mx, c.fresh ? 99 : 4, dt); this.cz = damp(this.cz, mz, c.fresh ? 99 : 4, dt);
    this.kneel = damp(this.kneel, o.kneel && c.move < 0.1 ? 1 : 0, 9, dt);
    let up = 0;
    for (const f of this.f) {
      const dead = f.i >= alive;
      f.fall = c.fresh ? (dead ? 1 : 0) : clamp(f.fall + (dead ? dt / 0.8 : -dt / 0.45));
      if (!dead || f.fall < 1) up |= 1 << f.i; else continue;
      const st = f.stand, s = f.seed, stun = c.stun;
      const want = c.aim !== null ? c.aim : c.move > 0.2 ? 0 : Math.sin(c.t * 0.35 + s * 2.1) * 0.35;
      f.yaw = turnTo(f.yaw, want, 12, 9, dt);
      f.run = damp(f.run, c.move, 10, dt); f.kick = damp(f.kick, 0, 9, dt);
      const run = f.run, ph = c.odo * 5.4 * (o.stride ?? 1) / o.scale + s * 2.3, sw = Math.sin(ph), kn = this.kneel * (f.i ? 0.45 : 1);
      if (!dead) { st.x = (f.x - this.cx) * close; st.z = (f.z - this.cz) * close; } st.ry = f.yaw;
      st.y = Math.abs(Math.cos(ph)) * 0.1 * run; st.s = o.scale; st.rz = 0; st.rx = 0;
      f.l.rz = lerp(sw * 0.95 * run, 1.25, kn); f.r.rz = lerp(-sw * 0.95 * run, -1.15, kn);
      f.l.y = f.r.y = HIP - 0.13 * kn;
      const b = f.body;
      b.y = HIP - 0.13 * kn + Math.sin(c.t * 2.3 + s) * 0.006 * (1 - run);
      b.rz = -0.24 * run + f.kick * 0.1 - 0.05 * kn - stun * 0.4;
      b.ry = sw * 0.14 * run; b.rx = Math.cos(ph) * 0.13 * run + stun * Math.sin(s * 9) * 0.25;
      const a = f.arms;
      a.x = -f.kick * 0.09; a.rz = (c.aim === null ? -0.16 : 0.04 + (c.aimUp || 0)) + 0.22 * run + f.kick * 0.1 - stun * 0.7; a.ry = -sw * 0.12 * run;
      if (o.kneel) a.rz += 0.55 * run; // rifle at the port while running
      if (f.scarf) { f.scarf.rz = lerp(1.05, 0.08, run) + Math.sin(c.t * 13 + s) * 0.14 * run; f.scarf.ry = Math.sin(c.t * 9 + s) * 0.2 * run; }
      if (f.fall > 0) {
        const t = f.fall;
        if (dead) { st.rz = smooth(0, 0.45, t) * 1.5; st.y = Math.sin(clamp(t / 0.45) * Math.PI) * 0.16 - smooth(0.55, 1, t) * 0.35; st.s = o.scale * (1 - smooth(0.6, 1, t)); } else st.s = o.scale * Math.max(0.001, overshoot(1 - t));
      }
    }
    this.r.show(up);
  }
}
