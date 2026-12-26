// Everything on the board that is not a unit: bases, structures, silo, missile, key plates, crate, crystals, drop pod.
import { PAL, SIDES, TAU, mix, GLOW, ngon, rect, clamp, lerp, damp, smooth, turnTo, lighten, overshoot } from './models-kit.js';
import { brassKey } from './models-infantry.js';
import { shard } from './models-vehicles.js';

const HEX = TAU / 12; // phase that lines a hexagon up with the board's pointy-top cells
// A cotton-wool puff: three overlapping balls, one part.
export const puff = (g, name, parent, r, c, glow = 0) => {
  g.part(name, parent, 0, 0, 0); const o = { seg: 7, rings: 3, cast: false, glow, rough: 240 };
  g.at().ball(r, c, o); g.at(r * 0.75, -r * 0.2, r * 0.4).ball(r * 0.68, c, o); g.at(-r * 0.6, -r * 0.1, -r * 0.6).ball(r * 0.62, c, o);
};

// ---------- missile ----------
const SIZE = 1.2;
export const MISSILE_H = 1.85 * SIZE;
export function buildMissile(g) {
  g.ao = [-1, -0.5, 1];
  g.part('m'); g.tumbles();
  g.group(0, 0, 0, { s: SIZE }, () => {
    const P = { ch: GLOW.paintA };
    g.at().lathe([[0.14, 0.02], [0.215, 0.0], [0.245, 0.12], [0.245, 0.3]], PAL.dark, { seg: 12, bands: [PAL.black, PAL.iron, PAL.iron] });
    g.at().lathe([[0.245, 0.3], [0.245, 0.46]], 0xffffff, { seg: 12, cap0: false, cap1: false, ...P });
    const check = Array.from({ length: 12 }, (_, i) => ((i >> 1) & 1 ? PAL.black : PAL.white)), anti = check.map((c) => (c === PAL.black ? PAL.white : PAL.black));
    g.at().lathe([[0.245, 0.46], [0.245, 0.9]], PAL.white, { seg: 12, cap0: false, cap1: false });
    g.at().lathe([[0.247, 0.9], [0.247, 1.0], [0.247, 1.1]], PAL.white, { seg: 12, cap0: false, cap1: false, bands: [check, anti], sm: 1 });
    g.at().lathe([[0.245, 1.1], [0.245, 1.26]], PAL.white, { seg: 12, cap0: false, cap1: false });
    g.at().lathe([[0.245, 1.26], [0.2, 1.48], [0.12, 1.68], [0.035, 1.8], [0.0, 1.85]], 0xffffff, { seg: 12, sm: 2, cap0: false, ...P });
    g.at(0, 1.26, 0).lathe([[0.255, -0.02], [0.255, 0.02]], PAL.brass, { seg: 12, cast: false });
    for (let i = 0; i < 4; i++) g.group(0, 0, 0, { ry: (i / 4) * TAU + TAU / 8 }, () => g.at(0.23, 0, 0).xtr([[0, 0.54], [0.0, 0.08], [0.21, -0.04], [0.23, 0.18]], 0.06, 0xffffff, { b: 0.01, edge: 0xffffff, ...P }));
  });
  g.part('f'); g.tumbles(); g.spare('f');
  g.group(0, 0, 0, { s: SIZE }, () => {
    g.at().lathe([[0.001, -0.95], [0.12, -0.5], [0.16, -0.14], [0.11, 0.02]], 0xff9a2e, { seg: 8, sm: 0, glow: 210, cast: false, bands: [0xff7a1e, 0xffa534, 0xffe08a] });
    g.at().lathe([[0.001, -0.5], [0.07, -0.2], [0.07, 0.0]], 0xfff3c8, { seg: 6, sm: 0, glow: 230, cast: false });
  });
}

// ---------- silo ----------
const LAMPS = 12, PETALS = 6, STEAM = 9;
export function buildSilo(g) {
  g.ao = [0, 0.3, 0.68];
  g.part('s');
  g.at().slab(ngon(1.1, 6, HEX), 0, 0.09, PAL.concreteLo, { b: 0.03 });
  g.at(0, 0.2, 0).hoop(0.64, 0.99, 0.24, PAL.concrete, { seg: 24, sm: 0, b: 0.05, edge: lighten(PAL.concrete, 0.45) });
  for (let i = 0; i < 30; i++) g.arc(0.63, 0.76, (i / 30) * TAU, ((i + 1) / 30) * TAU, 0.31, 0.35, i & 1 ? PAL.black : PAL.hazard, { seg: 1, b: 0, sh: 0 });
  // The shaft is painted depth: the arena's ground hides anything really dug below it.
  g.at(0, 0.1, 0).cyl(0.65, 0.02, 0x24272b, { seg: 18, cast: false }); g.at(0, 0.115, 0).cyl(0.5, 0.01, 0x0c0d0f, { seg: 18, cast: false });
  g.at(0, 0.118, 0).hoop(0.5, 0.545, 0.012, 0xffffff, { seg: 18, b: 0, glow: 110, ch: GLOW.a, cast: false });
  g.at(0, 0.18, 0).lathe([[0.645, -0.14], [0.645, 0.14]], PAL.iron, { seg: 18, cap0: false, cap1: false, flip: true, cast: false });
  for (let i = 0; i < PETALS; i++) g.group(0, 0, 0, { ry: (i / 6) * TAU }, () => g.at(0.615, 0.19, 0).box(0.03, 0.2, 0.14, 0xffffff, { b: 0, glow: 130, ch: GLOW.a, cast: false }));
  for (let i = 0; i < LAMPS; i++) {
    const a = (i / LAMPS) * TAU - TAU / 4 + TAU / 24, x = Math.cos(a) * 0.87, z = Math.sin(a) * 0.87;
    g.at(x, 0.32, z).cyl(0.1, 0.05, PAL.black, { seg: 8, cast: false });
    g.at(x, 0.345, z).ball(0.08, 0x54564f, { seg: 7, rings: 2, from: 0, glow: 170, ch: GLOW.lamp + i, cast: false });
  }
  // Six corner masts carry the leader's colour above any smoke.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + HEX, x = Math.cos(a) * 1.0, z = Math.sin(a) * 1.0;
    g.at(x, 0.16, z).slab(ngon(0.1, 6), -0.08, 0.1, PAL.iron);
    if (i & 1) { g.at(x, 0.42, z).cyl(0.035, 0.36, PAL.dark, { seg: 6 }); g.at(x, 0.63, z).cyl(0.075, 0.12, 0xffffff, { seg: 7, glow: 150, ch: GLOW.a, sm: 0 }); g.at(x, 0.71, z).cyl(0.095, 0.035, PAL.dark, { seg: 7 }); } else {
      g.at(x, 0.3, z).cyl(0.07, 0.16, PAL.steel, { seg: 7 }); g.at(x, 0.395, z).cyl(0.09, 0.04, PAL.hazard, { seg: 7 });
    }
  }
  const L = 0.63, H = L * Math.tan(TAU / 12);
  for (let i = 0; i < PETALS; i++) {
    const c = i & 1 ? PAL.black : PAL.hazard;
    g.part('d' + i, null, Math.cos((i / 6) * TAU) * L, 0.33, Math.sin((i / 6) * TAU) * L); g.tumbles();
    g.at().slab([[0, -H * 0.98], [0, H * 0.98], [-L + 0.012, 0]], 0.0, 0.06, c, { b: 0.012, edge: i & 1 ? 0x3a3d42 : lighten(c, 0.4) });
    g.at().slab([[-0.02, -H * 0.9], [-0.02, H * 0.9], [-L + 0.06, 0]], -0.035, 0.001, PAL.steel, { b: 0, under: true });
    g.at(-0.1, -0.05, 0).box(0.05, 0.03, 0.4, PAL.hazard, { b: 0, cast: false }); g.at(-0.22, -0.05, 0).box(0.05, 0.03, 0.28, PAL.hazard, { b: 0, cast: false });
    g.at(0.01, 0.0, 0).cyl(0.045, H * 1.5, PAL.dark, { ax: 'z', seg: 6 });
  }
  const steam = Array.from({ length: STEAM }, (_, i) => 'c' + i);
  for (const n of steam) puff(g, n, null, 0.19, 0xfaf7ee, 22);
  g.spare(...steam);
}
export function driveSilo(rig, missile) {
  const N = rig.n; let open = 0, rise = 0, gone = 0, glow = 0, seen = false; const col = [0.88, 0.7, 0.3], to = [0, 0, 0];
  const petals = rig.row('d'), steam = rig.row('c');
  for (let i = 0; i < PETALS; i++) petals[i].ry = (-i / 6) * TAU;
  return (dt, s) => {
    const T = Math.max(1, s.total || 60), e = s.phase === 'count' ? clamp(1 - s.t / T) : 1, clock = s.now, last = s.phase === 'count' && s.t < 10;
    const c = s.leader === 0 || s.leader === 1 ? SIDES[s.leader].main : PAL.brass;
    for (let i = 0; i < 3; i++) { to[i] = ((c >> (16 - i * 8)) & 255) / 255; to[i] *= to[i]; col[i] = damp(col[i], to[i], 7, dt); rig.st[i] = col[i]; missile.rig.st[i] = col[i]; }
    let wantOpen = smooth(0.1, 0.3, e), wantRise = smooth(0.2, 0.97, e);
    if (s.phase === 'flight') { gone = 1; wantOpen = s.t < 1.2 ? 0 : 1; wantRise = 0; } else if (gone) { gone = 0; rise = 0; missile.visible = true; }
    if (!seen) { open = wantOpen; rise = wantRise; seen = true; }
    open = damp(open, wantOpen, 5, dt); rise = s.phase === 'flight' ? 0 : damp(rise, wantRise, 6, dt);
    const shake = last || s.phase === 'deadlock' ? 0.006 + 0.012 * (1 - clamp(s.t / 10)) : 0;
    if (s.phase === 'flight') missile.visible = false;
    missile.position.set(Math.sin(clock * 61) * shake, lerp(-MISSILE_H - 0.02, 0.24, rise), Math.cos(clock * 53) * shake);
    for (let i = 0; i < PETALS; i++) { const o = clamp(open * 1.25 - (i % 3) * 0.12); petals[i].rz = -o * 2.18; }
    const beat = last ? 0.55 + 0.65 * (Math.cos((s.t % 1) * TAU) * 0.5 + 0.5) : s.phase === 'deadlock' ? (clock * 2.5) % 1 < 0.5 ? 1.2 : 0.15 : 0.85;
    glow = damp(glow, beat, 18, dt); rig.st[3] = glow;
    rig.lamps(s.phase === 'flight' ? 0 : e, LAMPS);
    const vent = s.phase === 'flight' ? smooth(0, 1.5, s.t) : smooth(0.12, 0.3, e) * (0.45 + 0.55 * smooth(0.75, 1, e));
    rig.show(vent > 0 ? 1 : 0);
    if (vent > 0) for (let i = 0; i < STEAM; i++) {
      const p = steam[i], life = (clock * (0.3 + (i % 3) * 0.06) + i / STEAM) % 1, a = i * 2.4 + Math.floor(clock * 0.3 + i / STEAM) * 1.1, r = 0.5 + life * 0.5;
      p.x = Math.cos(a) * r; p.z = Math.sin(a) * r; p.y = 0.25 + life * (0.7 + vent * 0.5);
      p.s = Math.max(0.001, Math.sin(Math.min(1, life * 1.15) * Math.PI) * vent * (0.7 + (i % 4) * 0.16));
    }
    rig.time = clock;
  };
}

// ---------- key plate ----------
const RING = 24;
export function buildKey(g) {
  g.ao = [-1, -0.5, 1];
  g.part('s');
  g.at().slab(ngon(1.09, 6, HEX), 0, 0.035, 0x3b4046, { b: 0.015, edge: 0x6b7278, cast: false });
  g.at().slab(ngon(0.985, 30), 0.03, 0.05, PAL.black, { b: 0, cast: false });
  for (let i = 0; i < RING; i++) { const a = (i / RING) * TAU - TAU / 4; g.arc(0.825, 0.955, a + 0.022, a + TAU / RING - 0.022, 0.045, 0.07, 0x565a58, { seg: 1, b: 0, glow: 120, ch: GLOW.lamp + i, cast: false }); }
  // The dial: two tones of whoever holds it.
  for (let i = 0; i < 12; i++) g.arc(0.3, 0.79, (i / 12) * TAU, ((i + 1) / 12) * TAU, 0.04, 0.062, i & 1 ? 0xffffff : 0xdcdcdc, { seg: 1, b: 0, ch: GLOW.paintB, glow: 26, cast: false });
  g.part('k', null, 0, 0.06, 0);
  g.at().slab(ngon(0.36, 18), 0, 0.03, PAL.dark, { b: 0.01, cast: false });
  g.at(0, 0.03, 0).hoop(0.25, 0.33, 0.03, PAL.brassLo, { seg: 16, cast: false });
  brassKey(g, 1.56, 0.075, { y: 0.065, seg: 16 });
  g.part('p0');
  g.part('p1');
  for (const i of [0, 1]) {
    const S = SIDES[i];
    g.on('p' + i);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + HEX, x = Math.cos(a) * 1.0, z = Math.sin(a) * 1.0;
      if (k & 1) {
        g.at(x, 0.12, z).cyl(0.075, 0.24, PAL.dark, { seg: 7 }); g.at(x, 0.23, z).cyl(0.1, 0.05, PAL.white, { seg: i ? 4 : 8, sm: i ? 0 : 1, cast: false });
        if (i) g.at(x, 0.24, z).lathe([[0.02, 0], [0.13, 0.12], [0.001, 0.4]], S.main, { seg: 4, sm: 0, glow: 60 });
        else g.at(x, 0.36, z).ball(0.135, S.main, { seg: 8, rings: 4, glow: 60 });
      } else if (i) g.group(x, 0, z, { ry: -a }, () => g.at().slab([[0.1, 0], [-0.07, 0.12], [-0.07, -0.12]], 0.02, 0.09, S.main, { b: 0.015, glow: 40, cast: false }));
      else g.at(x, 0, z).slab(ngon(0.09, 10), 0.02, 0.09, S.main, { b: 0.015, glow: 40, cast: false });
    }
  }
  g.part('j', null, 0, 0.14, 0);
  g.spare('p0'); g.spare('p1'); g.spare('j');
  for (const a of [TAU / 8, -TAU / 8]) g.group(0, 0, 0, { ry: a }, () => { for (let i = 0; i < 9; i++) g.at(-0.8 + i * 0.2, a > 0 ? 0.04 : 0, 0).box(0.2, 0.07, 0.17, i & 1 ? PAL.black : PAL.hazard, { b: 0 }); });
  for (let i = 0; i < 4; i++) { const a = TAU / 8 + (i / 4) * TAU; g.at(Math.cos(a) * 0.86, -0.02, Math.sin(a) * 0.86).slab(ngon(0.12, 6), -0.1, 0.12, PAL.iron); g.at(Math.cos(a) * 0.86, 0.12, Math.sin(a) * 0.86).ball(0.06, 0xff3b24, { seg: 6, rings: 3, glow: 190, ch: GLOW.blink }); }
}
const DIAL = SIDES.map((s) => mix(s.main, s.deep, 0.5)); // deep enough that a unit in the same colour still stands out on it
export function driveKey(rig) {
  const N = rig.n, up = [0, 0], posts = rig.row('p'); let base = 0, owner = -1, seen = false, pop = 0, jam = 0, ang = 0, man = 0;
  return (dt, s, clock) => {
    if (s.owner !== owner) { if (seen && s.owner >= 0) { base += TAU / 4; pop = 1; } owner = s.owner; }
    pop = damp(pop, 0, 5, dt);
    const turning = s.turn > 0 && s.turner >= 0, shown = turning ? s.turner : owner;
    const goal = base + (turning ? s.turn * TAU / 4 : 0);
    ang = seen ? damp(ang, goal, 16, dt) : goal;
    jam = damp(jam, s.jam > 0 ? 1 : 0, 10, dt);
    N.k.ry = -ang + (s.jam > 0 ? Math.sin(clock * 43) * 0.03 : 0); N.k.y = 0.06 + pop * 0.14; N.k.s = 1 + pop * 0.12;
    N.j.s = Math.max(0.001, jam > 0.98 ? 1 : overshoot(jam)); N.j.y = 0.14 + (1 - jam) * 0.3;
    const live = s.jam > 0 ? 0.12 : 1;
    rig.light(0, shown < 0 ? PAL.brass : SIDES[shown].main, live * (turning ? 1.25 + 0.35 * Math.sin(clock * 16) : 0.95 + pop));
    rig.lamps(turning ? Math.max(1 / RING, s.turn) : owner < 0 ? 0 : 1, RING);
    man = damp(man, s.manned ? 1 : 0, 12, dt); // under a unit the plate goes dark and leaves the colour to the rim
    rig.light(1, mix(s.jam > 0 ? 0x4a4e50 : owner < 0 ? 0x77817c : DIAL[owner], 0x2a2f33, man), 1 + pop * 2);
    for (let i = 0; i < 2; i++) { up[i] = seen ? damp(up[i], owner === i ? 1 : 0, 9, dt) : owner === i ? 1 : 0; posts[i].y = (up[i] - 1) * 0.72 + (owner === i ? pop * 0.12 : 0); posts[i].s = up[i] < 0.02 ? 0.001 : 1; }
    rig.show((up[0] < 0.02 ? 0 : 1) | (up[1] < 0.02 ? 0 : 2) | (jam < 0.01 ? 0 : 4));
    seen = true; rig.time = clock;
  };
}

// ---------- base ----------
export function buildBase(g) {
  const S = g.S, them = g.side === 1;
  g.ao = [0, 0.6, 0.62];
  g.part('s');
  g.at().slab(ngon(1.12, 6, HEX), 0, 0.09, PAL.concreteLo, { b: 0.03 });
  g.at().slab(ngon(0.99, 6, HEX), 0.09, 0.13, S.lo, { b: 0.02 });
  g.at().slab(ngon(0.9, 6, HEX), 0.13, 0.16, PAL.concrete, { b: 0.01, cast: false });
  if (them) {
    g.at().slab(rect(1.3, 1.24, 0.24), 0.14, 0.52, PAL.cream, { t: 0.88, b: 0.02 });
    g.at().slab(rect(1.24, 1.18, 0.25), 0.5, 0.82, S.main, { t: 0.6, b: 0.05 });
    for (let i = 0; i < 4; i++) { const a = TAU / 8 + (i / 4) * TAU; g.group(Math.cos(a) * 0.72, 0.14, Math.sin(a) * 0.72, { ry: -a }, () => { g.at(0, 0.22, 0, { rz: -0.16 }).slab(rect(0.24, 0.26), -0.24, 0.2, PAL.iron, { t: 0.75 }); g.at(0.035, 0.42, 0, { rz: -0.16 }).lathe([[0.14, 0], [0.001, 0.38]], S.main, { seg: 4, sm: 0 }); }); }
  } else {
    g.at().lathe([[0.74, 0.14], [0.74, 0.5], [0.7, 0.54]], PAL.cream, { seg: 18, bands: [undefined, lighten(PAL.cream, 0.5)] });
    g.at().lathe([[0.71, 0.5], [0.66, 0.66], [0.5, 0.78], [0.36, 0.82]], S.main, { seg: 18, sm: 2, cap0: false });
    g.at(0, 0.53, 0).lathe([[0.76, -0.025], [0.78, 0.0], [0.76, 0.035]], S.lo, { seg: 18, cap0: false, cap1: false });
    for (let i = 0; i < 4; i++) { const a = TAU / 8 + (i / 4) * TAU, x = Math.cos(a) * 0.8, z = Math.sin(a) * 0.8; g.at(x, 0.28, z).cyl(0.13, 0.3, PAL.iron, { seg: 9 }); g.at(x, 0.43, z).ball(0.135, S.main, { seg: 9, rings: 3, from: 0 }); }
  }
  // Same doors and lit windows on all four faces: no side of the board gets the back of the house.
  for (let i = 0; i < 4; i++) g.group(0, 0, 0, { ry: (i / 4) * TAU }, () => {
    const x = them ? (i & 1 ? 0.6 : 0.63) : 0.735;
    g.at(x, 0.27, 0).box(0.05, 0.26, 0.36, PAL.hazard, { b: 0.01 }); g.at(x + 0.02, 0.26, 0).box(0.04, 0.2, 0.28, PAL.dark, { b: 0, cast: false });
    for (const z of [-0.12, 0, 0.12]) g.at(x + 0.043, 0.32, z).box(0.01, 0.035, 0.07, 0xffe09a, { b: 0, glow: 120, cast: false });
  });
  g.part('w', 's', -0.42, 0.55, -0.4);
  if (them) {
    g.at().slab(rect(0.4, 0.4), -0.2, 0.62, PAL.cream, { t: 0.72, b: 0.01 });
    g.at(0, 0.62, 0).slab(rect(0.4, 0.4), 0, 0.17, PAL.glass, { t: 1.16, b: 0, rough: 40 });
    g.at(0, 0.79, 0).slab(rect(0.56, 0.56), 0, 0.07, S.main, { b: 0.02 });
    g.at(0, 0.86, 0, { ry: TAU / 8 }).badge(0.17);
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) g.at(x * 0.24, 0.84, z * 0.24).lathe([[0.06, 0], [0.001, 0.26]], S.hi, { seg: 4, sm: 0 });
  } else {
    g.at(0, 0.2, 0).cyl(0.2, 0.86, PAL.cream, { seg: 12, r1: 0.16 });
    g.at(0, 0.71, 0).cyl(0.2, 0.18, PAL.glass, { seg: 12, r1: 0.26, rough: 40 });
    g.at(0, 0.8, 0).lathe([[0.3, 0], [0.31, 0.04], [0.26, 0.09]], S.main, { seg: 14 });
    g.at(0, 0.89, 0).badge(0.16);
    g.at().bar([0.2, 0.86, -0.14], [0.2, 1.24, -0.14], 0.03, PAL.dark, { cast: false }); g.at(0.2, 1.26, -0.14).ball(0.05, 0xff5a3c, { seg: 6, rings: 3, glow: 170, ch: GLOW.blink });
  }
  if (them) { g.at().bar([0, 0.9, 0], [0, 1.3, 0], 0.03, PAL.dark, { cast: false }); g.at(0, 1.32, 0).ball(0.05, 0xffb52e, { seg: 4, rings: 2, sm: 0, glow: 170, ch: GLOW.blink }); }
  g.part('d', 's', -0.44, 0.62, 0.44);
  g.at(0, 0.05, 0).cyl(0.06, 0.34, PAL.iron, { seg: 7 });
  g.group(0.02, 0.34, 0, { rz: 0.9 }, () => {
    if (them) g.at().lathe([[0.1, -0.1], [0.32, 0.06], [0.29, 0.06], [0.06, -0.05]], PAL.cream, { seg: 6, sm: 0, bands: [PAL.sand, PAL.white, PAL.cream], cap0: true, cap1: true });
    else g.at().lathe([[0.08, -0.12], [0.24, -0.05], [0.33, 0.07], [0.3, 0.07], [0.2, -0.01], [0.04, -0.06]], PAL.cream, { seg: 14, bands: [PAL.sand, PAL.sand, PAL.white, PAL.cream, PAL.cream] });
    g.at().bar([0, -0.05, 0], [0, 0.2, 0], 0.035, PAL.iron); g.at(0, 0.22, 0).ball(0.05, S.main, { seg: 6, rings: 3 });
  });
  g.part('g', 's', 0.12, 0.8, 0);
  g.at(0, 0.03, 0).cyl(0.27, 0.08, PAL.dark, { seg: 12 });
  if (them) g.at().slab([[0.3, 0], [0.05, 0.25], [-0.26, 0.2], [-0.26, -0.2], [0.05, -0.25]], 0.06, 0.28, PAL.cream, { t: 0.8, b: 0.03 });
  else g.at(-0.02, 0.06, 0).ball(0.245, PAL.cream, { seg: 12, rings: 4, from: 0, h: 0.95 });
  g.part('b', 'g', 0.14, 0.17, 0);
  for (const z of [-0.09, 0.09]) { g.at(0.2, 0, z).cyl(0.045, 0.44, PAL.dark, { ax: 'x', seg: 7 }); g.at(0.42, 0, z).cyl(0.062, 0.12, PAL.cream, { ax: 'x', seg: 7 }); }
  g.mark('m', 0.52, 0, 0);
  // Holes that open as the walls give way, embers inside.
  const hole = (n, parent, x, y, z, rot, r) => { g.part(n, parent, x, y, z); g.group(0, 0, 0, rot, () => { g.at().slab(ngon(r, 7).map(([a, b], i) => [a * (i & 1 ? 1.25 : 0.8), b * (i & 1 ? 1.2 : 0.85)]), -0.02, 0.02, PAL.black, { b: 0, cast: false }); g.at().slab(ngon(r * 0.55, 6).map(([a, b], i) => [a * (i & 1 ? 1.3 : 0.8), b]), 0.02, 0.028, 0xff7a22, { b: 0, glow: 170, ch: GLOW.b, cast: false }); }); };
  hole('h0', 's', them ? 0.42 : 0.46, them ? 0.71 : 0.77, 0.34, { ry: -0.6, rz: them ? -0.9 : -0.55 }, 0.17);
  hole('h1', 's', them ? 0.2 : 0.16, them ? 0.7 : 0.75, -0.48, { ry: 1.2, rz: them ? -0.9 : -0.62 }, 0.19);
  hole('h2', 's', them ? -0.5 : -0.56, them ? 0.72 : 0.73, 0.0, { ry: Math.PI, rz: them ? -0.9 : -0.7 }, 0.2);
  for (let i = 0; i < 6; i++) puff(g, 'c' + i, null, 0.2, 0x4b4845);
  for (let i = 0; i < 3; i++) g.spare('h' + i, 'c' + i, 'c' + (i + 3)); // the damage, a third at a time
}
export function driveBase(rig) {
  const N = rig.n, smoke = rig.row('c'), holes = rig.row('h'); let yaw = 0, kick = 0, lastHp = 1, flash = 0, sh = 0;
  return (dt, s, clock, inward) => {
    const hp = s.hp, d1 = smooth(0.75, 0.55, hp), d2 = smooth(0.5, 0.3, hp), d3 = smooth(0.25, 0.08, hp);
    if (dt && hp < lastHp - 0.004) { flash = Math.min(1, flash + (lastHp - hp) * 6 + 0.25); sh = Math.min(1, sh + (lastHp - hp) * 5 + 0.15); } lastHp = hp;
    flash = damp(flash, 0, 9, dt); sh = damp(sh, 0, 5, dt);
    if (s.fired) kick = 1; kick = damp(kick, 0, 18, dt);
    yaw = turnTo(yaw, s.aim ?? inward + Math.sin(clock * 0.4) * 0.5, 9, 5, dt); N.g.ry = yaw; N.b.x = 0.14 - kick * 0.07;
    N.g.rz = -d3 * 0.12;
    N.w.rz = d2 * 0.1 + d3 * 0.16 + Math.sin(clock * 50) * sh * 0.02; N.w.rx = -d2 * 0.09 - d3 * 0.1; N.w.y = N.w.y0 - d3 * 0.16;
    N.d.ry += dt * 0.8 * (1 - d2); N.d.rz = d2 * 0.35; N.d.y = N.d.y0 - d2 * 0.06;
    N.s.x = Math.sin(clock * 57) * sh * 0.03; N.s.z = Math.cos(clock * 47) * sh * 0.03;
    N.h0.s = Math.max(0.001, overshoot(d1)); N.h1.s = Math.max(0.001, overshoot(d2)); N.h2.s = Math.max(0.001, overshoot(d3));
    rig.show((d1 > 0 ? 1 : 0) | (d2 > 0 ? 2 : 0) | (d3 > 0 ? 4 : 0));
    if (d1 > 0) for (let i = 0; i < 6; i++) {
      const p = smoke[i], from = holes[i % 3], amt = i % 3 === 0 ? d1 : i % 3 === 1 ? d2 : d3, life = (clock * 0.42 + i / 6 + (i % 3) * 0.13) % 1;
      p.x = from.x + life * 0.18 + Math.sin(clock + i) * 0.04; p.z = from.z + Math.cos(clock * 0.8 + i) * 0.05; p.y = from.y + life * 1.1; p.s = Math.max(0.001, amt * Math.sin(Math.min(1, life * 1.1 + 0.08) * Math.PI) * (0.55 + life * 0.7));
    }
    rig.light(1, 0xff7a22, 0.8 + 0.4 * Math.sin(clock * 9) * Math.sin(clock * 5.3)); rig.flash = flash * 0.7; rig.soot = d1 * 0.28 + d2 * 0.22 + d3 * 0.2; rig.time = clock;
  };
}

// ---------- structures ----------
function scaffold(g, h) {
  g.part('x'); g.spare('x');
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { g.at(x * 0.66, h / 2, z * 0.6).box(0.06, h, 0.06, PAL.hazard, { b: 0 }); g.at(x * 0.66, 0.05, z * 0.6).box(0.13, 0.1, 0.13, PAL.dark, { b: 0 }); }
  for (const z of [-0.6, 0.6]) g.at(0, h, z).box(1.38, 0.05, 0.05, PAL.hazard, { b: 0 });
  for (const x of [-0.66, 0.66]) g.at(x, h, 0).box(0.05, 0.05, 1.25, PAL.hazard, { b: 0 });
  g.part('y', 'x', 0, h + 0.04, 0); g.spares[0].push(g.cur);
  g.at().box(0.12, 0.08, 1.24, PAL.iron, { b: 0.01 }); g.at(0, -0.1, 0.1).box(0.16, 0.12, 0.16, PAL.dark, { b: 0.02 }); g.at(0, -0.26, 0.1).box(0.02, 0.26, 0.02, PAL.black, { b: 0 });
}
const pad = (g) => { g.part('s'); g.at().slab(rect(1.56, 1.44, 0.2), 0, 0.06, PAL.concreteLo, { b: 0.02 }); g.at().slab(rect(1.44, 1.32, 0.18), 0.05, 0.075, PAL.concrete, { b: 0, cast: false }); };
export const STRUCTS = {
  barracks: {
    h: 0.95,
    build(g) {
      const S = g.S, them = g.side === 1;
      pad(g); g.part('m');
      // Quonset hut for us, a steep ridge tent for them: chevrons on the roof either way.
      const arch = (r, n) => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI; return [Math.cos(a) * r, 0.16 + Math.sin(a) * r * 1.02]; });
      const prof = (k) => (them ? [[0.56 * k, 0], [0.56 * k, 0.16], [0.36 * k, 0.5 * k], [0, 0.86 * k], [-0.36 * k, 0.5 * k], [-0.56 * k, 0.16], [-0.56 * k, 0]] : [[0.54 * k, 0], ...arch(0.54 * k, 8), [-0.54 * k, 0]]);
      g.group(0, 0.05, 0, { ry: TAU / 4 }, () => {
        g.at().xtr(prof(1), 1.14, S.main, { b: 0.02 });
        for (const z of [-0.52, -0.17, 0.17, 0.52]) g.at(0, 0, z).xtr(prof(1.045), 0.07, PAL.cream, { b: 0.012, cast: false });
        for (const z of [-1, 1]) {
          g.at(0, 0.2, z * 0.585).box(0.36, 0.42, 0.04, PAL.dark, { b: 0 }); g.at(0, 0.43, z * 0.59).box(0.46, 0.05, 0.06, PAL.hazard, { b: 0.01 });
          for (const x of [-0.34, 0.34]) g.at(x, 0.3, z * 0.585).box(0.1, 0.1, 0.03, 0xffe09a, { b: 0, glow: 110, cast: false });
        }
      });
      // A porch on each long side, so there is always a door toward the camera, and the badge up on the ridge.
      for (const s of [-1, 1]) g.group(0, 0.05, s * 0.5, { ry: s > 0 ? -TAU / 4 : TAU / 4 }, () => {
        g.at(0, 0.24, 0).box(0.3, 0.44, 0.42, PAL.cream, { b: 0.02 }); g.at(0.155, 0.19, 0).box(0.02, 0.34, 0.24, PAL.dark, { b: 0, cast: false });
        if (them) g.at(0.02, 0.44, 0).slab(rect(0.36, 0.5), 0, 0.15, S.lo, { tz: 0.1, t: 1, b: 0 }); else g.at(0.02, 0.48, 0).box(0.38, 0.06, 0.5, S.lo, { b: 0.02, r: 0.05 });
        g.at(0.17, 0.4, 0).box(0.03, 0.035, 0.2, 0xffe09a, { b: 0, glow: 100, cast: false });
      });
      g.at(0, them ? 0.89 : 0.765, 0).slab(ngon(0.27, them ? 4 : 14), 0, 0.05, PAL.cream, { b: 0.015 }); g.at(0, them ? 0.94 : 0.815, 0).badge(them ? 0.19 : 0.21);
      for (const [x, z, w] of [[0.66, 0.42, 0.3], [0.66, -0.42, 0.3], [-0.66, 0.42, 0.3], [-0.66, -0.42, 0.3]]) { g.at(x, 0.12, z).box(0.13, 0.13, w, PAL.sand, { b: 0.035, r: 0.04 }); g.at(x, 0.23, z).box(0.11, 0.1, w * 0.7, PAL.cream, { b: 0.03, r: 0.03 }); }
      g.at().bar([-0.62, 0.06, 0.6], [-0.62, 1.2, 0.6], 0.045, PAL.dark);
      g.part('f', 'm', -0.62, 1.04, 0.6);
      g.at(0.2, 0, 0).xtr(them ? [[-0.2, 0.14], [0.26, 0], [-0.2, -0.14]] : [[-0.2, 0.13], [0.12, 0.13], [0.2, 0.07], [0.2, -0.07], [0.12, -0.13], [-0.2, -0.13]], 0.03, S.main, { b: 0 });
      g.at(0.03, 0, 0).xtr(them ? ngon(0.075, 4) : ngon(0.065, 8), 0.045, PAL.white, { b: 0, cast: false });
      scaffold(g, 1.0);
    },
    move(N, dt, t) { N.f.ry = Math.sin(t * 2.2) * 0.35; N.f.rz = Math.sin(t * 3.1) * 0.05; },
  },
  factory: {
    h: 1.1,
    build(g) {
      const S = g.S, them = g.side === 1;
      pad(g); g.part('m');
      g.at(0, 0.3, 0).box(1.24, 0.52, 1.04, PAL.cream, { b: 0.02, r: them ? 0 : 0.08 });
      g.at(0, 0.13, 0).box(1.28, 0.14, 1.08, S.lo, { b: 0.02, r: them ? 0 : 0.08 });
      for (const x of [-0.42, 0, 0.42]) {
        if (them) g.at(x, 0.54, 0).xtr([[-0.2, 0], [0.2, 0], [0.02, 0.34], [-0.03, 0.34]], 1.0, S.main, { b: 0.02 });
        else g.at(x, 0.54, 0).xtr([[-0.2, 0], [0.2, 0], [0.18, 0.12], [0.08, 0.23], [-0.06, 0.28], [-0.18, 0.26]], 1.0, S.main, { b: 0.02 });
        g.at(x - (them ? 0.13 : 0.2), 0.68, 0, { rz: them ? -0.46 : 0 }).box(0.02, 0.18, 0.8, 0xbfe6ea, { b: 0, glow: 36, rough: 40, cast: false });
      }
      for (const [x, z, h] of [[-0.42, -0.38, 0.62], [-0.16, -0.38, 0.46]]) { g.at(x, 0.62 + h / 2, z).cyl(0.105, h, PAL.sand, { seg: them ? 6 : 10, r1: 0.085, sm: them ? 0 : 1 }); g.at(x, 0.62 + h * 0.8, z).cyl(0.1, 0.09, S.main, { seg: them ? 6 : 10, cast: false }); g.at(x, 0.62 + h, z).cyl(0.11, 0.05, PAL.dark, { seg: them ? 6 : 10 }); }
      for (const [x, z, ry] of [[0.625, 0, 0], [0, 0.525, -TAU / 4], [-0.625, 0, Math.PI]]) g.group(x, 0.27, z, { ry }, () => {
        g.at().box(0.05, 0.42, 0.6, PAL.hazard, { b: 0.01 }); g.at(0.02, -0.02, 0).box(0.04, 0.36, 0.5, PAL.dark, { b: 0 });
        for (const y of [-0.1, 0, 0.1]) g.at(0.043, y, 0).box(0.012, 0.03, 0.46, PAL.steel, { b: 0, cast: false });
      });
      g.part('e', 'm', 0.42, 0.92, 0.2);
      g.at(0, -0.02, 0).cyl(0.2, 0.09, PAL.brass, { seg: 12, rough: 90, b: 0.015 }); g.at(0, 0.03, 0).cyl(0.08, 0.05, PAL.dark, { seg: 8, cast: false });
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; g.at(Math.cos(a) * 0.22, -0.02, Math.sin(a) * 0.22, { ry: -a }).box(0.09, 0.08, 0.075, PAL.brass, { b: 0, rough: 90 }); }
      g.on('m').at(0.42, 0.84, 0.2).cyl(0.05, 0.12, PAL.iron, { seg: 6 });
      for (const i of [0, 1, 2]) puff(g, 'c' + i, 'm', 0.12, 0xd8d3c6);
      scaffold(g, 1.15); g.spare('c0', 'c1', 'c2');
    },
    move(N, dt, t, done) {
      N.e.ry += dt * 1.1 * done;
      for (const i of [0, 1, 2]) { const p = N['c' + i], life = (t * 0.45 + i / 3) % 1; p.x = -0.42 + life * 0.22; p.y = 1.26 + life * 0.55; p.z = -0.38; p.s = Math.max(0.001, done * Math.sin(Math.min(1, life * 1.1 + 0.05) * Math.PI) * (0.6 + life * 0.7)); }
    },
  },
  airfield: {
    h: 1.2,
    build(g) {
      const S = g.S, them = g.side === 1, n = them ? 8 : 20, ph = them ? TAU / 16 : 0;
      pad(g); g.part('m');
      g.at(0.14, 0, 0.12).slab(ngon(0.6, n, ph), 0.05, 0.2, S.main, { b: 0.03 });
      g.at(0.14, 0, 0.12).slab(ngon(0.5, n, ph), 0.2, 0.215, PAL.dark, { b: 0, cast: false });
      g.group(0.14, 0.215, 0.12, {}, () => {
        for (let i = 0; i < 12; i += 2) g.arc(0.37, 0.43, (i / 12) * TAU, ((i + 1) / 12) * TAU, 0, 0.012, PAL.white, { b: 0, cast: false });
        g.slab([[0.24, 0], [-0.06, 0.24], [-0.16, 0.24], [0.06, 0], [-0.16, -0.24], [-0.06, -0.24]].slice(0, 4), 0, 0.012, PAL.white, { b: 0, cast: false }); g.slab([[0.24, 0], [0.06, 0], [-0.16, -0.24], [-0.06, -0.24]], 0, 0.012, PAL.white, { b: 0, cast: false });
      });
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + TAU / 8; g.at(0.14 + Math.cos(a) * 0.56, 0.23, 0.12 + Math.sin(a) * 0.56).ball(0.045, PAL.amber, { seg: 6, rings: 2, from: 0, glow: 160, ch: GLOW.blink, cast: false }); }
      g.at(-0.48, 0.5, -0.4).cyl(0.16, 0.9, PAL.cream, { seg: them ? 6 : 10, r1: 0.12, sm: them ? 0 : 1 });
      g.at(-0.48, 1.03, -0.4).cyl(0.17, 0.2, PAL.glass, { seg: them ? 6 : 10, r1: 0.23, rough: 40, sm: them ? 0 : 1 });
      if (them) g.at(-0.48, 1.13, -0.4).lathe([[0.29, 0], [0.27, 0.06], [0.0, 0.24]], S.main, { seg: 6, sm: 0 }); else g.at(-0.48, 1.13, -0.4).lathe([[0.27, 0], [0.27, 0.05], [0.16, 0.13], [0, 0.16]], S.main, { seg: 12, sm: 2 });
      g.at(0.2, 0.2, -0.54).box(0.7, 0.28, 0.2, PAL.sand, { b: 0.04 }); for (const x of [0, 0.2, 0.4]) g.at(x, 0.2, -0.435).box(0.12, 0.1, 0.02, 0xffe09a, { b: 0, glow: 90, cast: false });
      g.at().bar([-0.6, 0.06, 0.54], [-0.6, 0.8, 0.54], 0.04, PAL.dark);
      g.part('w', 'm', -0.6, 0.78, 0.54);
      g.at(0.1, 0, 0).cyl(0.085, 0.14, S.main, { ax: 'x', seg: 7, r1: 0.075 }); g.at(0.23, 0, 0).cyl(0.075, 0.12, PAL.white, { ax: 'x', seg: 7, r1: 0.065 }); g.at(0.35, 0, 0).cyl(0.065, 0.12, S.main, { ax: 'x', seg: 7, r1: 0.05 });
      scaffold(g, 1.1);
    },
    move(N, dt, t) { N.w.ry = Math.sin(t * 0.7) * 0.5 - 0.4; N.w.rz = -0.12 + Math.sin(t * 4) * 0.08; },
  },
};

// ---------- small things ----------
export function buildCrate(g) {
  g.ao = [0, 0.4, 0.7];
  g.part('c');
  const w = PAL.wood, l = 0.62;
  g.at(0, 0.3, 0).box(l, 0.5, l, w, { b: 0.03 });
  for (const s of [-1, 1]) {
    for (const y of [0.1, 0.51]) { g.at(0, y, s * 0.31).box(l + 0.08, 0.1, 0.06, PAL.brass, { b: 0.015, rough: 90 }); g.at(s * 0.31, y, 0).box(0.06, 0.1, l + 0.08, PAL.brass, { b: 0.015, rough: 90 }); }
    for (const q of [-1, 1]) g.at(s * 0.31, 0.3, q * 0.31).box(0.1, 0.52, 0.1, PAL.brassLo, { b: 0.02 });
    g.at(0, 0.3, s * 0.315, { rx: 0 }).xtr(ngon(0.115, 10), 0.03, PAL.cream, { b: 0, cast: false });
    g.at(s * 0.315, 0.3, 0, { ry: TAU / 4 }).xtr(ngon(0.115, 10), 0.03, PAL.cream, { b: 0, cast: false });
  }
  // A credit chip stamped on the lid.
  g.at(0, 0.55, 0).cyl(0.2, 0.05, PAL.brass, { seg: 14, b: 0.012, rough: 90 }); g.at(0, 0.58, 0).cyl(0.13, 0.012, PAL.brassLo, { seg: 12, cast: false });
  g.at(0, 0.592, 0, { ry: TAU / 8 }).box(0.13, 0.014, 0.13, PAL.brassHi, { b: 0, glow: 70, cast: false });
  for (const [x, z] of [[1, 1], [-1, -1]]) g.at(x * 0.24, 0.57, z * 0.24).ball(0.045, 0xffc23a, { seg: 6, rings: 3, glow: 180, ch: GLOW.blink, cast: false });
}
export function buildCrystals(g) {
  g.ao = [-0.05, 0.3, 0.72];
  g.part('c');
  // Tall growth at the corners, stubs in the middle: a harvester has to fit on top.
  const put = [[0.78, -0.46, 0.74, 0.17, 0.1, -0.08], [0.56, -0.68, 0.46, 0.13, 0.02, -0.1], [0.92, -0.2, 0.36, 0.11, 0.1, 0.02], [-0.8, 0.48, 0.5, 0.15, -0.1, 0.06], [-0.92, 0.22, 0.3, 0.1, -0.06, 0], [-0.7, -0.56, 0.42, 0.13, -0.06, -0.08], [0.05, 0.93, 0.34, 0.12, 0.02, 0.08], [0.72, 0.6, 0.38, 0.12, 0.06, 0.06], [0.1, -0.92, 0.56, 0.14, 0.02, -0.06], [-0.2, -0.86, 0.3, 0.1, -0.05, -0.03], [0.18, 0.2, 0.16, 0.11, 0, 0], [-0.24, -0.14, 0.18, 0.12, 0, 0], [0.3, -0.26, 0.14, 0.09, 0, 0]];
  put.forEach(([x, z, h, r, lx, lz], i) => shard(g, x, z, h, r, { lx, lz, ph: i * 1.3, y: -0.02, c: i % 3 === 1 ? PAL.crystalHi : PAL.crystal, glow: 30 }));
  for (const [x, z, r] of [[0.66, -0.52, 0.3], [-0.78, 0.4, 0.24], [-0.64, -0.6, 0.18], [0.02, -0.9, 0.24], [0.1, 0.9, 0.16], [0.74, 0.56, 0.18]]) g.at(x, 0, z).slab(ngon(r, 6, x * 5), -0.02, 0.07, PAL.concreteLo, { t: 0.7, b: 0.02, cast: false });
}
export function buildPod(g) {
  const S = g.S, them = g.side === 1;
  g.ao = [0, 0.4, 0.7];
  g.part('p'); g.tumbles();
  g.at().lathe([[0.3, 0.0], [0.4, 0.1], [0.4, 0.22]], PAL.dark, { seg: them ? 6 : 12, sm: them ? 0 : 1 });
  g.at().lathe([[0.2, 0.22], [0.2, 0.95]], PAL.iron, { seg: 8 });
  g.at().lathe([[0.36, 0.92], [0.33, 1.05], [0.18, 1.24], [0.0, 1.32]], S.main, { seg: them ? 6 : 12, sm: them ? 0 : 2 });
  g.at(0, 0.94, 0).lathe([[0.385, -0.04], [0.385, 0.03]], PAL.cream, { seg: them ? 6 : 12, sm: them ? 0 : 1 });
  g.at(0, 0.6, 0).cyl(0.21, 0.4, 0xffe09a, { seg: 8, glow: 80, cast: false });
  for (let i = 0; i < 3; i++) g.group(0, 0, 0, { ry: (i / 3) * TAU + 0.5 }, () => g.at(0.38, 0, 0).xtr([[0, 0.34], [0, 0.02], [0.24, -0.02], [0.24, 0.1]], 0.07, PAL.hazard, { b: 0.012 }));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU, m = them ? 2 : 4, pts = [];
    g.part('l' + i, 'p', Math.cos(a) * 0.38, 0.22, Math.sin(a) * 0.38);
    for (let k = 0; k <= m; k++) { const b = lerp(-TAU / 6.3, TAU / 6.3, k / m); pts.push([Math.cos(b) * 0.4 - 0.38, Math.sin(b) * 0.4]); }
    const inner = pts.map(([x, z]) => [x - 0.03, z * 0.94]).reverse();
    g.at().loft([[...pts, ...inner].map(([x, z]) => [x, 0, z]), [...pts, ...inner].map(([x, z]) => [x * 1, 0.68, z])], S.main, { bands: [null], cap0: false, cap1: true });
    g.at(0.025, 0.36, 0).box(0.03, 0.3, 0.26, PAL.cream, { b: 0.01, cast: false });
  }
}
