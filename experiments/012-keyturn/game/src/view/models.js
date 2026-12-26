// The public face of the model shop. See docs/SPEC.md for the contract; the geometry lives in models-*.js.
import { Group } from '../../vendor/three.module.min.js';
import { UNITS, RULES } from '../sim/data.js';
import { Rig, blueprint, modelStats, PAL, SIDES, clamp, damp, wrap, smooth, overshoot } from './models-kit.js';
import { SQUADS, buildSquad, Squad } from './models-infantry.js';
import { VEHICLES } from './models-vehicles.js';
import { AIRCRAFT } from './models-aircraft.js';
import { buildMissile, buildSilo, driveSilo, buildKey, driveKey, buildBase, driveBase, STRUCTS, buildCrate, buildCrystals, buildPod, puff } from './models-props.js';

export { modelStats };
const MACHINES = { ...VEHICLES, ...AIRCRAFT };
const SMOKE = 3;

function unitBlueprint(type, side) {
  return blueprint(type + side, (g) => {
    if (SQUADS[type]) return buildSquad(g, type);
    MACHINES[type].build(g);
    if (AIRCRAFT[type]) g.ao = [-9, -8, 1];
    if (MACHINES[type].smoke !== false) { for (let i = 0; i < SMOKE; i++) puff(g, 'z' + i, null, 0.15, 0x3d3b3a); g.spare('z0', 'z1', 'z2'); }
  }, side);
}
let serial = 0;

// `seed` fixes where idle and walk cycles start; leave it out and every unit gets its own.
export function makeUnit(type, side, seed = (serial++ * 2.399) % 6.283) {
  const rig = new Rig(unitBlueprint(type, side)), root = new Group(); root.name = `${type}:${side}`;
  root.add(rig.mesh);
  const squad = SQUADS[type] ? new Squad(rig, type, side) : null, machine = squad ? null : MACHINES[type];
  if (!squad) rig.light(0, SIDES[side].hi, 1);
  const drive = squad ? (c) => squad.update(c) : machine.drive(rig, side);
  const pace = 2 / UNITS[type].move;
  // Everything the animators need, reused every frame.
  const c = { rig, dt: 0, t: 0, seed, move: 0, acc: 0, vel: 0, odo: seed, dx: 0, dz: 0, dyaw: 0, turn: 0, aim: null, fired: false, stun: 0, hp: 1, steer: false, fresh: true };
  let px = 0, pz = 0, pr = 0, seen = false, topHp = UNITS[type].hp, flash = 0, clock = seed;

  function update(dt, s = {}) {
    dt = Math.min(dt || 0, 0.1);
    clock += dt; c.dt = dt; c.t = clock;
    // How far the model really moved since last frame, in its own frame of reference: wheels and feet follow the ground.
    const r = root.rotation.y, p = root.position;
    let wx = seen ? p.x - px : 0, wz = seen ? p.z - pz : 0; const yaw = seen ? wrap(r - pr) : 0;
    // A big jump means the view has taken this model off the shelf for a new unit: start clean.
    c.fresh = !seen || wx * wx + wz * wz > 1; if (c.fresh) { wx = wz = 0; c.hp = 1; flash = 0; c.stun = 0; }
    px = p.x; pz = p.z; pr = r; seen = true;
    const cos = Math.cos(r), sin = Math.sin(r), want = s.moving && !s.stunned ? clamp(s.speed ?? 1) : 0;
    c.dx = wx * cos - wz * sin; c.dz = wx * sin + wz * cos; c.dyaw = yaw;
    let step = Math.hypot(c.dx, c.dz);
    if (want && step < 1e-5) { step = want * pace * dt; c.dx = step; } // walking on the spot, as in portraits and menus
    const old = c.move;
    c.move = damp(c.move, want, 9, dt); c.acc = dt > 0 ? damp(c.acc, (c.move - old) / dt, 12, dt) : 0;
    c.vel = dt > 0 ? damp(c.vel, step / dt, 12, dt) : c.vel; c.odo += step;
    c.turn = dt > 0 ? damp(c.turn, clamp(yaw / dt, -8, 8), 10, dt) : 0;
    c.aim = s.aim === null || s.aim === undefined ? null : wrap(-s.aim - r);
    c.fired = !!s.fired && !s.stunned; c.stun = damp(c.stun, s.stunned ? 1 : 0, s.stunned ? 12 : 5, dt);
    if (s.hp !== undefined) {
      if (s.hp > topHp) topHp = s.hp;
      const hp = clamp(s.hp <= 1 ? s.hp : s.hp / topHp);
      if (hp < c.hp - 0.003 && !c.fresh) flash = Math.min(1, flash + 0.25 + (c.hp - hp) * 3);
      c.hp = hp;
    }
    flash = damp(flash, 0, 11, dt);
    drive(c);
    const hurt = squad ? 0 : smooth(0.72, 0.15, c.hp);
    rig.flash = flash * 0.8; rig.stun = c.stun; rig.soot = hurt * 0.62; rig.time = clock;
    if (rig.n.z0) {
      const e = -c.odo / 0.19; rig.tread(e % 1, e % 1);
      const amt = smooth(0.45, 0.2, c.hp), top = machine.height * (AIRCRAFT[type] ? 0.8 : 0.62);
      rig.show(amt > 0 ? 1 : 0);
      if (amt > 0) for (let i = 0; i < SMOKE; i++) {
        const z = rig.row('z')[i], life = (clock * 0.7 + i / SMOKE) % 1;
        z.x = -0.3 - life * (0.15 + c.move * 0.7); z.y = top + life * 0.65; z.z = Math.sin(clock * 1.3 + i * 2) * 0.1;
        z.s = Math.max(0.001, amt * Math.sin(Math.min(1, life + 0.1) * Math.PI) * (0.6 + life * 0.8));
      }
    }
    rig.flush();
  }
  const name = squad ? () => squad.muzzleName() : drive.muzzle || (() => 'm');
  const muzzle = (out) => (rig.bp.marks[name()] ? rig.mark(name(), out) : out.setFromMatrixPosition(root.matrixWorld).setY(0.5));
  update(0, { t: 0 });
  return { root, height: squad ? SQUADS[type].height : machine.height, update, muzzle, mesh: rig.mesh, get footfalls() { return drive.steps || 0; }, dispose: () => rig.dispose() };
}

export function makeBase(side) {
  const rig = new Rig(blueprint('base' + side, buildBase, side)), root = new Group(), drive = driveBase(rig);
  root.name = 'base:' + side; root.add(rig.mesh);
  const st = { hp: 1, aim: null, fired: false }; let clock = side * 3, top = RULES.baseHp;
  function update(dt, s = {}) {
    dt = Math.min(dt || 0, 0.1); clock += dt;
    if (s.hp !== undefined) { if (s.hp > top) top = s.hp; st.hp = clamp(s.hp <= 1 ? s.hp : s.hp / top); }
    st.aim = s.aim === null || s.aim === undefined ? null : wrap(-s.aim - root.rotation.y); st.fired = !!s.fired;
    // With no target the gun watches the middle of the board, wherever this base stands.
    const out = Math.abs(root.position.x) > 0.5 ? root.position.x > 0 : side === 1 && root.rotation.y === 0;
    drive(dt, st, clock, wrap((out ? Math.PI : 0) - root.rotation.y)); rig.flush();
  }
  update(0);
  return { root, height: 2.0, update, muzzle: (out) => rig.mark('m', out), mesh: rig.mesh, dispose: () => rig.dispose() };
}

export function makeStructure(kind, side) {
  const def = STRUCTS[kind], rig = new Rig(blueprint(kind + side, def.build, side)), root = new Group(), N = rig.n;
  root.name = `${kind}:${side}`; root.add(rig.mesh);
  let prog = 1, shown = 1, pop = 0, clock = side + 0.5;
  function update(dt = 0) {
    dt = Math.min(dt, 0.1); clock += dt;
    const was = shown; shown = damp(shown, prog, 8, dt); if (prog === 1 && shown > 0.995) { if (was <= 0.995) pop = 1; shown = 1; }
    pop = Math.max(0, pop - dt * 2.2);
    const b = Math.sin(pop * Math.PI * 2) * pop * 0.12, live = shown >= 1 ? 1 : 0;
    N.m.y = (shown - 1) * (def.h + 0.25); N.m.sy = 1 + b; N.m.sx = N.m.sz = 1 - b * 0.5;
    N.x.sy = live ? Math.max(0.001, pop * 2 - 1) : 1; N.x.sx = N.x.sz = live && pop <= 0.5 ? 0.001 : 1; N.y.x = Math.sin(clock * 2.1) * 0.5;
    rig.show((live && pop <= 0.5 ? 0 : 1) | (live ? 2 : 0)); // scaffold, chimney smoke
    def.move(N, dt, clock, live); rig.time = clock; rig.flush();
  }
  const setProgress = (p) => { p = clamp(p); if (p < prog) shown = p; prog = p; };
  update(0);
  return { root, height: def.h + 0.25, setProgress, update, mesh: rig.mesh, dispose: () => rig.dispose() };
}

// Props are their own root: `makeCrate()` and `makeCrate().root` are the same object, so either way of adding it works.
function prop(key, build, side, tick) {
  const rig = new Rig(blueprint(key, build, side)), root = new Group(); let clock = Math.random() * 6;
  root.name = key; root.add(rig.mesh); root.root = root; root.rig = rig; root.mesh = rig.mesh;
  root.update = (dt = 0, s) => { clock += Math.min(dt, 0.1); rig.time = clock; tick?.(rig, clock, s, dt); rig.flush(); };
  root.dispose = () => rig.dispose();
  root.update(0);
  return root;
}
// side tints nose and fins; burn 0..1 lights the engine. Stands on its tail, nose up +y.
export function makeMissile(side = -1) {
  let burn = 0;
  const m = prop('missile', buildMissile, 0, (rig, t) => { const f = rig.n.f; rig.show(burn > 0 ? 1 : 0); f.sy = burn ? burn * (1 + 0.18 * Math.sin(t * 60)) : 0.001; f.sx = f.sz = burn ? 0.8 + burn * 0.3 : 0.001; });
  m.setSide = (s) => m.rig.light(0, s === 0 || s === 1 ? SIDES[s].main : PAL.brass, 1);
  m.setBurn = (b) => { burn = clamp(b); };
  m.setSide(side); m.update(0);
  return m;
}
export function makeSilo() {
  const rig = new Rig(blueprint('silo', buildSilo, 0)), root = new Group(), missile = makeMissile(), drive = driveSilo(rig, missile);
  root.name = 'silo'; root.add(rig.mesh, missile);
  const st = { phase: 'count', t: 60, total: 60, leader: -1, now: 0 }; let clock = 0;
  function update(dt = 0, s = {}) {
    dt = Math.min(dt, 0.1); clock += dt;
    st.phase = s.phase ?? st.phase; st.t = s.t ?? st.t; st.total = s.total ?? st.total; st.leader = s.leader ?? st.leader; st.now = clock;
    drive(dt, st); rig.flush(); missile.update(dt);
  }
  rig.flush();
  return { root, height: 2.1, update, missile, mesh: rig.mesh, dispose: () => { rig.dispose(); missile.dispose(); } };
}
export function makeKey() {
  const rig = new Rig(blueprint('key', buildKey, 0)), root = new Group(), drive = driveKey(rig); let clock = Math.random() * 6;
  root.name = 'key'; root.add(rig.mesh);
  const st = { owner: -1, turner: -1, turn: 0, jam: 0, manned: false };
  function update(dt = 0, s, manned = false) { dt = Math.min(dt, 0.1); clock += dt; st.manned = manned; if (s) { st.owner = s.owner ?? -1; st.turner = s.turner ?? -1; st.turn = s.turn || 0; st.jam = s.jam || 0; } drive(dt, st, clock); rig.flush(); }
  rig.flush();
  return { root, height: 0.6, update, mesh: rig.mesh, dispose: () => rig.dispose() };
}
export const makeCrate = () => prop('crate', buildCrate, 0, (rig, t) => { const n = rig.n.c; n.y = Math.max(0, Math.sin(t * 2.2)) * 0.07; n.ry = Math.sin(t * 1.1) * 0.12; n.rz = Math.sin(t * 2.2 + 0.4) * 0.02; });
export const makeCrystals = () => prop('crystals', buildCrystals, 0);
// open 0..1 drops the three hatches.
export function makePod(side = 0) {
  let open = 0;
  const p = prop('pod' + side, buildPod, side, (rig) => { for (let i = 0; i < 3; i++) { const l = rig.n['l' + i]; l.ry = (-i / 3) * Math.PI * 2; l.rz = -overshoot(open) * 1.75 * (open > 0 ? 1 : 0); } });
  p.setOpen = (v) => { open = clamp(v); };
  return p;
}

// Builds every geometry ahead of time, a few per slice, so the first deploy of a unit never hitches.
export async function warmModels() {
  const jobs = [];
  for (const side of [0, 1]) {
    for (const t in UNITS) jobs.push(() => unitBlueprint(t, side));
    for (const k in STRUCTS) jobs.push(() => blueprint(k + side, STRUCTS[k].build, side));
    jobs.push(() => blueprint('base' + side, buildBase, side), () => blueprint('pod' + side, buildPod, side));
  }
  jobs.push(() => blueprint('silo', buildSilo, 0), () => blueprint('missile', buildMissile, 0), () => blueprint('key', buildKey, 0), () => blueprint('crate', buildCrate, 0), () => blueprint('crystals', buildCrystals, 0));
  for (let i = 0; i < jobs.length; i++) { jobs[i](); if (i % 4 === 3) await new Promise((r) => setTimeout(r)); }
}
