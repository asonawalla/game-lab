// The battlefield on screen: renderer, light, the arena, every model kept in step with the sim, overlays and picking.
import * as THREE from '../../vendor/three.module.min.js';
import { X, Z, HEX_R, dist, cellFromWorld } from '../sim/hex.js';
import { Sim } from '../sim/sim.js';
import { UNITS, RULES, STRUCTURES } from '../sim/data.js';
import { Arena, slotPos } from './arena.js';
import { CameraRig } from './arena-camera.js';
import { Overlay } from './overlay.js';
import { Fx } from './fx.js';
import { Pace } from './pace.js';
import * as Models from './models.js';

const TIERS = [{ dpr: 2, shadow: 2048 }, { dpr: 1.5, shadow: 2048 }, { dpr: 1.25, shadow: 1024 }, { dpr: 1, shadow: 1024 }];
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const wrap = (a) => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };
const outBack = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const P = new THREE.Vector3(), Q = new THREE.Vector3();
const FINGER = ['pointerdown', 'pointerup', 'pointercancel', 'blur'];
const EMPTY_UI = { selection: new Set(), preview: null, ability: null, deploy: null, hint: null };

export class GameView {
  constructor(canvas, { quality = 'auto' } = {}) {
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#f0e4c8');
    this.rig = new CameraRig(); this.camera = this.rig.camera;
    this.sun = new THREE.DirectionalLight('#ffffff', 2.5); this.sun.castShadow = true; this.scene.add(this.sun, this.sun.target);
    this.sky = new THREE.HemisphereLight('#ffffff', '#ffffff', 1.5); this.scene.add(this.sky);
    this.rim = new THREE.DirectionalLight('#9cc4ff', 0); this.rim.position.set(-6, 7, -9); this.scene.add(this.rim);
    this.overlay = new Overlay(this.scene);
    this.units = new Map(); this.spare = new Map(); this.gone = new Map();
    this.things = new THREE.Group(); this.scene.add(this.things);
    this.t = 0; this.pace = new Pace(TIERS.length); this.lost = false; this.warm = false; this.onPicture = null; this.calm = false; this.mute = false; // mute: keep everything moving but draw nothing (used by tests)
    this.view = { w: 100, h: 100, dpr: 1 }; this.live = 0; this.ui = EMPTY_UI; this.scope = { units: this.units }; this.say = {};
    this.setQuality(quality);
    this._ctx();
    // onPicture() is called when the system takes the graphics away and when it gives them back; see `lost`.
    this._lost = (e) => { e.preventDefault(); this.lost = true; this.warm = false; this.onPicture?.(); };
    this._back = () => { this.lost = false; this.sun.shadow.map = null; this.scene.traverse((o) => { for (const m of [].concat(o.material || [])) { m.needsUpdate = true; if (m.map) m.map.needsUpdate = true; } }); this.warmUp(); this.onPicture?.(); };
    canvas.addEventListener('webglcontextlost', this._lost); canvas.addEventListener('webglcontextrestored', this._back);
    // Fingers on the glass, wherever they are: the camera keeps still under them. A first finger clears any the system forgot to lift.
    this.touch = new Set();
    this._finger = (e) => { if (e.type === 'pointerdown') { if (e.isPrimary) this.touch.clear(); this.touch.add(e.pointerId); } else if (e.type === 'blur') this.touch.clear(); else this.touch.delete(e.pointerId); };
    for (const n of FINGER) window.addEventListener(n, this._finger, true);
  }

  // ---------- quality ----------
  get tier() { return this.pace.step; }
  setQuality(q) {
    if (q === this.quality) return;
    const lean = q === 'low';
    if (!this.fx || lean !== (this.quality === 'low')) { this.fx?.dispose(); this.fx = new Fx(this.scene, { quality: lean ? 'low' : 'high' }); this.warm = false; if (this.map) this.fx.setMap(this.map); }
    this.quality = q; this.pace.reset(lean ? 3 : 0);
    this._applyTier();
  }
  // A new size wipes the canvas, so the picture is drawn again before anyone can see it empty.
  _applyTier() { this._shadows(); this._size(); if (this.sim && this.arena) { if (this.warm) this._draw(0); else this.warmUp(); } }
  _shadows() {
    const s = this.sun.shadow, n = TIERS[this.tier].shadow;
    if (s.map) { s.map.dispose(); s.map = null; }
    s.mapSize.set(n, n);
  }
  _size() {
    const { w, h, dpr } = this.view, k = Math.min(dpr, TIERS[this.tier].dpr);
    if (this.renderer.getPixelRatio() !== k) this.renderer.setPixelRatio(k);
    this.renderer.setSize(w, h, false);
  }
  _pace(now) { if (this.quality === 'auto' && this.pace.frame(now)) this._applyTier(); }

  setViewport({ w, h, dpr = 1, insets, snap = false }) {
    this.view = { w: Math.max(1, w), h: Math.max(1, h), dpr };
    this._size();
    this.rig.setViewport({ w: this.view.w, h: this.view.h, insets, snap });
    if (!this.sim || !this.arena) return;
    this._draw(0); // resizing wipes the canvas; never show it empty
    if (!snap) this._settle();
  }
  // Folding the phone pauses the match, and a paused match sends no frames, so the camera finishes its move by itself.
  _settle() {
    if (this.settling) return;
    this.settling = true; let last = performance.now();
    const go = (now) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
      if (!this.arena || this.rig.settled) { this.settling = false; return; }
      if (now - this.live > 120) { this.rig.update(dt); this._draw(0); }
      requestAnimationFrame(go);
    };
    requestAnimationFrame(go);
  }

  // ---------- loading ----------
  load(sim) {
    this._clear();
    const map = this.map = sim.map;
    this.arena = new Arena(map, { detail: this.quality === 'low' ? 0.6 : 1 }); this.scene.add(this.arena.group);
    const th = this.arena.theme, [sx, sy, sz] = th.sunDir;
    this.scene.background.set(th.horizon);
    this.sun.color.set(th.sun); this.sun.intensity = th.sunI; this.sun.position.set(sx, sy, sz).normalize().multiplyScalar(40);
    this.sky.color.set(th.sky); this.sky.groundColor.set(th.bounce); this.sky.intensity = th.hemiI;
    this.rim.color.set(th.rim || '#ffffff'); this.rim.intensity = th.rimI || 0;
    this._fitSun();
    this.fx.setMap(map); this.rig.stage(map);
    const add = (m, x, z, yaw = 0) => { m.root.position.set(x, 0, z); m.root.rotation.y = -yaw; this.things.add(m.root); return m; };
    this.bases = [0, 1].map((side) => {
      const c = map.bases[side], sd = sim.s.sides[side], left = sd.baseHp / sd.baseMax, model = add(Models.makeBase(side), X[c], Z[c], side ? Math.PI : 0);
      model.update(0, { hp: left }); // damage it already had is not a hit
      return { model, hp: left, ghost: left, lag: 0, height: model.height + 0.35, fired: false, rising: [], built: {} };
    });
    this.silo = add(Models.makeSilo(), X[map.silo], Z[map.silo]);
    this.keys = map.keys.map((c) => ({ cell: c, model: add(Models.makeKey(), X[c], Z[c]) }));
    this.crystals = [0, 1].flatMap((side) => map.fields[side].map((c) => add(Models.makeCrystals(), X[c], Z[c], side ? Math.PI : 0)));
    this.crate = add(Models.makeCrate(), 0, 0); this.crate.root.visible = false; this.crateT = 0;
    this.tick = -1; this.clock = -1; this.sim = sim; this.ui = EMPTY_UI;
    this.ctx.silo = this.silo;
    for (const u of sim.s.units) this._unit(u, false);
    const q = sim.s.silo;
    this.total = q.phase === 'flight' ? 1 : Math.max(q.t, q.total || 1);
    if (q.phase === 'flight') this.fx.event({ type: 'launch', by: q.by, n: q.n, flight: sim.rule('flight'), elapsed: sim.rule('flight') - q.t }, this.ctx);
    this.rig.reset(); if (q.phase === 'flight') this.rig.look(X[map.bases[1 - q.by]]);
  }
  // Snug shadow box around everything that can be seen casting one.
  _fitSun() {
    const c = this.sun.shadow.camera;
    c.position.copy(this.sun.position); c.lookAt(0, 0, 0); c.updateMatrixWorld();
    const inv = c.matrixWorld.clone().invert(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const x of [-15.5, 15.5]) for (const z of [-11.5, 10.5]) for (const y of [-0.5, 1.2]) { Q.set(x, y, z).applyMatrix4(inv); x0 = Math.min(x0, Q.x); x1 = Math.max(x1, Q.x); y0 = Math.min(y0, Q.y); y1 = Math.max(y1, Q.y); }
    Object.assign(c, { left: x0, right: x1, bottom: y0, top: y1, near: 5, far: 80 }); c.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.035; this.sun.shadow.radius = 2.2; this.sun.shadow.intensity = 1;
  }
  _clear() {
    this.fx.clear(); this.overlay.reset();
    for (const r of this.units.values()) this._retire(r);
    this.units.clear(); this.gone.clear();
    this.things.clear();
    for (const m of [...(this.bases || []).flatMap((b) => [b.model, ...Object.values(b.built)]), this.silo, this.crate, ...(this.keys || []).map((k) => k.model), ...(this.crystals || [])]) m?.dispose?.();
    this.arena?.dispose(); this.arena = null; this.bases = null;
  }

  // ---------- units ----------
  _unit(u, fresh) {
    const key = u.type + u.side, pool = this.spare.get(key), model = pool?.pop() || Models.makeUnit(u.type, u.side);
    this.scene.add(model.root); model.root.visible = true;
    const r = {
      id: u.id, type: u.type, side: u.side, model, key, x: X[u.from], z: Z[u.from], y: 0, px: 0, pz: 0, cx: 0, cz: 0, yaw: u.face, height: model.height,
      speed: 0, fired: false, show: 1, age: fresh ? 0 : 9, sx: 0, sz: 0, glide: false,
      hp: u.hp / u.maxHp, ghost: u.hp / u.maxHp, lag: 0, selT: 1, match: 0, matchT: 0, matchN: 0, shield: false, shieldT: Math.random() * 0.3,
      state: { moving: false, speed: 0, aim: null, fired: false, stunned: false, t: 0, hp: 1 },
    };
    r.y = UNITS[u.type].layer === 'air' ? 1.5 : 0;
    this._place(u, P); r.px = r.cx = r.x = P.x; r.pz = r.cz = r.z = P.z;
    if (fresh) { // drive out of the building that made it, unless it was dropped in from above
      const from = UNITS[u.type].from, home = this.map.bases[u.side];
      if (dist(u.cell, home) <= 3) { const [a, b] = from ? slotPos(from, u.side) : [X[home], Z[home]]; r.sx = a; r.sz = b; r.glide = true; }
    }
    this.units.set(u.id, r); return r;
  }
  _place(u, out) { const p = u.to >= 0 ? Math.min(1, u.p) : 0, t = u.to >= 0 ? u.to : u.from; return out.set(X[u.from] + (X[t] - X[u.from]) * p, 0, Z[u.from] + (Z[t] - Z[u.from]) * p); }
  _retire(r) {
    r.model.root.removeFromParent();
    const l = this.spare.get(r.key) || []; this.spare.set(r.key, l);
    if (l.length < 3) l.push(r.model); else r.model.dispose?.();
  }
  _sync(sim, dt, alpha) {
    const s = sim.s, stepped = s.tick - this.tick, first = this.tick < 0;
    for (const u of s.units) {
      let r = this.units.get(u.id);
      if (!r) r = this._unit(u, !first && s.tick - u.born < 40);
      if (stepped !== 0) {
        this._place(u, P);
        const k = stepped > 1 ? (stepped - 1) / stepped : 0; // several ticks since the last frame: only the last one is still ahead
        r.px = r.cx + (P.x - r.cx) * k; r.pz = r.cz + (P.z - r.cz) * k; r.cx = P.x; r.cz = P.z;
        if (first || Math.hypot(r.cx - r.px, r.cz - r.pz) > 2.6) { r.px = r.cx; r.pz = r.cz; }
      }
    }
    this.tick = s.tick;
    // Drawn time trails the sim by one tick, so there is always a known position to move toward; it never runs back.
    this.clock = Math.max(this.clock, s.tick - 1 + alpha); if (this.clock > s.tick || first) this.clock = s.tick;
    const a = Math.max(0, 1 - (s.tick - this.clock));
    for (const r of this.units.values()) {
      const id = r.id, u = sim.unit(id);
      if (!u) { this._retire(r); this.units.delete(id); this.gone.set(id, { x: r.x, y: r.y, z: r.z, t: 3 }); continue; }
      const d = UNITS[u.type], q = r.state, tx = r.px + (r.cx - r.px) * a, tz = r.pz + (r.cz - r.pz) * a;
      const k = damp(20, dt), ox = r.x, oz = r.z;
      if (r.glide) {
        const g = Math.min(1, (r.age += dt) / 0.55), e = 1 - (1 - g) ** 2;
        r.x = r.sx + (tx - r.sx) * e; r.z = r.sz + (tz - r.sz) * e; if (g >= 1) r.glide = false;
      } else { r.age += dt; r.x += (tx - r.x) * k; r.z += (tz - r.z) * k; }
      const vx = r.x - ox, vz = r.z - oz, v = dt > 1e-4 ? Math.hypot(vx, vz) / dt : 0, moving = (u.to >= 0 || r.glide) && u.stun <= 0;
      r.speed += (Math.min(1, v / (2 / d.move)) - r.speed) * damp(14, dt);
      const face = r.glide && v > 0.2 ? Math.atan2(vz, vx) : u.face;
      const turn = wrap(face - r.yaw), most = (d.layer === 'air' ? 11 : 13) * dt;
      r.yaw = wrap(r.yaw + Math.max(-most, Math.min(most, turn * damp(12, dt))));
      const grow = r.age < 0.42 ? Math.max(0.05, outBack(r.age / 0.42)) : 1;
      r.show = Math.min(1, r.age / 0.3);
      const root = r.model.root; root.position.set(r.x, 0, r.z); root.rotation.y = -r.yaw; root.scale.setScalar(grow);
      let aim = null;
      if (u.target > 0) { const e = this.units.get(u.target); if (e) aim = Math.atan2(e.z - r.z, e.x - r.x); } else if (u.target === -1) { const b = this.map.bases[1 - u.side]; aim = Math.atan2(Z[b] - r.z, X[b] - r.x); }
      q.moving = moving; q.speed = moving ? Math.max(0.15, r.speed) : r.speed < 0.05 ? 0 : r.speed; q.aim = aim; q.fired = r.fired; q.stunned = u.stun > 0; q.t = this.t; q.hp = u.hp / u.maxHp; q.working = !!u.working;
      r.model.update(dt, q); r.fired = false;
      r.shieldT -= dt;
      if (r.shieldT <= 0) { r.shieldT = 0.25; r.shield = this._covered(s, u); }
    }
    if (this.gone.size) for (const [id, g] of this.gone) if ((g.t -= dt) <= 0) this.gone.delete(id);
  }

  _covered(s, u) {
    if (u.type !== 'aegis') for (const w of s.units) if (w.type === 'aegis' && w.side === u.side && w.hp > 0 && w.stun <= 0 && dist(w.cell, u.cell) <= UNITS.aegis.aura) return true;
    return false;
  }

  // ---------- fixtures ----------
  _fixtures(sim, dt) {
    const s = sim.s, t = this.t, say = this.say; say.t = t; // one message object for every model, filled in anew each time
    for (let side = 0; side < 2; side++) {
      const sd = s.sides[side], b = this.bases[side];
      const foe = sd.gunTarget ? this.units.get(sd.gunTarget) : null, home = b.model.root.position;
      say.hp = sd.baseHp / sd.baseMax; say.aim = foe ? Math.atan2(foe.z - home.z, foe.x - home.x) : null; say.fired = b.fired;
      b.model.update(dt, say); b.fired = false;
      let n = 0;
      for (const kind in STRUCTURES) {
        const p = sd.structures[kind]; if (!p) continue;
        let m = b.built[kind];
        if (!m) { m = b.built[kind] = Models.makeStructure(kind, side); const [x, z] = slotPos(kind, side); m.root.position.set(x, 0, z); m.root.rotation.y = side ? Math.PI : 0; this.things.add(m.root); m.p = p >= 1 ? 1 : 0; }
        m.p = p >= 1 && m.p > 0.995 ? 1 : m.p + (p - m.p) * damp(10, dt);
        m.setProgress(m.p); m.update?.(dt, say);
        if (p < 1) { const q = b.rising[n] || (b.rising[n] = {}); [q.x, q.z] = slotPos(kind, side); q.top = 1.75; q.p = p; n++; }
      }
      b.rising.length = n;
    }
    const q = s.silo;
    const c = s.crate.cell, root = this.crate.root;
    for (const m of this.crystals) m.update?.(dt, say);
    say.falling = this.crateT < 1; this.crate.update?.(dt, say);
    say.phase = q.phase; say.t = q.t; say.total = this.total; say.leader = sim.leader(); this.silo.update(dt, say);
    for (let i = 0; i < this.keys.length; i++) this.keys[i].model.update(dt, s.keys[i], sim.occ[0][s.keys[i].cell] > 0);
    if (c >= 0) {
      if (!root.visible) { root.visible = true; this.crateT = this.tick <= 1 ? 1 : 0; }
      this.crateT = Math.min(1, this.crateT + dt / 0.7);
      const f = this.crateT; root.position.set(X[c], f < 1 ? 9 * (1 - f * f) : 0, Z[c]);
    } else root.visible = false;
  }

  _ctx() {
    const put = (r, out) => { out.set(r.x, r.y, r.z); return true; };
    this.ctx = {
      unitPos: (id, out) => { const r = this.units.get(id) || this.gone.get(id); return r ? put(r, out) : false; },
      muzzle: (id, out) => { const r = this.units.get(id); if (!r) return false; r.model.muzzle(out); return true; },
      cellPos: (cell, out) => { if (cell < 0) return out.set(0, 0, 0); return out.set(X[cell], 0, Z[cell]); },
      basePos: (side, out) => { const c = this.map.bases[side]; return out.set(X[c], 0, Z[c]); },
      baseMuzzle: (side, out) => { const m = this.bases[side].model; if (!m.muzzle) return false; m.muzzle(out); return true; },
      structurePos: (side, kind, out) => { const [x, z] = slotPos(kind, side); out.set(x, 0, z); return true; },
      shake: (a) => this.rig.shake(a), silo: null,
      upright: () => this.rig.to !== 0, // our base at the bottom of the screen, theirs at the top
    };
  }

  // ---------- per frame ----------
  frame(sim, dt, { events = [], alpha = 1, ui = EMPTY_UI, now = performance.now() } = {}) {
    if (!this.arena || this.sim !== sim) this.load(sim);
    dt = Math.max(0, dt); this.t += dt;
    for (const e of events) { if (e.type === 'fire') { const r = this.units.get(e.id); if (r) r.fired = true; } else if (e.type === 'gun') this.bases[e.side].fired = true; else if (e.type === 'reload') this.total = e.t; else if (e.type === 'launch') this.rig.look(X[this.map.bases[1 - e.by]], 0.8); else if (e.type === 'impact' && !sim.s.over) this.rig.leave(1.2); else if (e.type === 'relieve' && e.side === 0) this.overlay.badge('swap', e.cell); }
    this._sync(sim, dt, alpha); this._fixtures(sim, dt);
    this.rig.calm = this.fx.calm = this.calm; this.rig.held = this.touch.size > 0; this.rig.update(dt);
    for (const e of events) this.fx.event(e, this.ctx);
    this.fx.update(dt, this.camera);
    this.ui = ui; if (dt > 0) this.live = performance.now();
    this._draw(dt);
    this._pace(now);
  }
  _draw(dt) {
    const o = this.scope;
    this.arena.update(this.t, this.rig.unit * this.renderer.getPixelRatio());
    o.sim = this.sim; o.ui = this.ui; o.bases = this.bases; o.t = this.t; o.dt = dt; o.px = this.rig.unit; o.w = this.view.w; o.h = this.view.h; o.spin = this.rig.phi;
    this.overlay.update(o);
    if (this.lost || this.mute) return;
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
  }
  finale(winner) { this.rig.finale(X[this.map.bases[1 - winner]]); }

  // ---------- screen <-> board ----------
  project(cell) { return this.rig.toScreen(P.set(X[cell], 0, Z[cell]), { x: 0, y: 0 }); }
  projectUnit(id) { const r = this.units.get(id); return r ? this.rig.toScreen(P.set(r.x, r.y + 0.35, r.z), { x: 0, y: 0 }) : null; }
  // How far a finger is from a unit's body, feet to top, in px. Fingers chase what they saw, so the body of a
  // moving unit reaches back to where it stood an eighth of a second ago.
  _gap(r, x, y) {
    const s = { x: 0, y: 0 }, vx = r.cx - r.px, vz = r.cz - r.pz; let best = Infinity;
    for (let back = vx || vz ? 2.5 : 0; ; back = 0) {
      const wx = r.x - vx * back, wz = r.z - vz * back;
      this.rig.toScreen(P.set(wx, r.y ? r.y - 0.3 : 0.05, wz), s); const ax = s.x, ay = s.y;
      this.rig.toScreen(P.set(wx, r.y ? r.y + 0.35 : Math.max(0.5, r.height * 0.7), wz), s);
      const dx = s.x - ax, dy = s.y - ay, f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(x - ax - dx * f, y - ay - dy * f));
      if (!back) return best;
    }
  }
  // The unit of ours a finger landed on, or 0: its body or the ring at its feet, not just the space near it.
  grab(x, y) {
    let best = 0, bd = Infinity; const ring = Math.max(15, this.rig.unit * 0.7), sel = this.ui?.selection;
    if (this.arena) for (const r of this.units.values()) {
      if (r.side !== 0 || r.type === 'harvester') continue;
      let d = this._gap(r, x, y); if (d > ring) continue;
      if (sel?.size === 1 && sel.has(r.id)) d -= 4; // in a crowd, the one just picked is the one meant
      if (d < bd) { bd = d; best = r.id; }
    }
    return best;
  }
  // What a finger at (x, y) means. prefer: 'own' | 'enemy' | 'cell'. Without it: own units while nothing is selected;
  // with a selection, whatever is nearest, and one of ours when it is close to a tie. Picking one of ours only
  // selects it, while a wrong guess the other way sends a squad off its key.
  // Returns { cell, unit }: cell is -1 far off the board, unit is an id or 0.
  pick(x, y, { prefer } = {}) {
    if (!this.arena) return { cell: -1, unit: 0 };
    this.rig.toGround(x, y, Q);
    const ground = cellFromWorld(Q.x, Q.z, 1.95), s = { x: 0, y: 0 }, hex = this.rig.unit * 2;
    if (prefer === 'cell' || prefer === 'ground') return { cell: ground, unit: 0 };
    const sel = this.ui?.selection, foes = prefer === 'enemy' || prefer === 1, even = prefer == null && sel?.size > 0;
    const reach = Math.max(25, hex * 0.56), core = Math.max(13, hex * 0.3);
    // While giving orders, the middle of an empty hex means that hex even when something tall stands next to it.
    if (ground >= 0) this.rig.toScreen(P.set(X[ground], 0, Z[ground]), s);
    const toCell = (foes || even) && ground >= 0 ? Math.hypot(x - s.x, y - s.y) : Infinity;
    let own = null, foe = null, od = Infinity, fd = Infinity;
    for (const r of this.units.values()) {
      let d = this._gap(r, x, y);
      if (d > reach || (d > core && foes && r.side === 0)) continue;
      if (d > toCell && (d > core || (foes && r.side === 0)) && cellFromWorld(r.x, r.z) !== ground) continue;
      if (r.side !== 0) { if (d < fd) { fd = d; foe = r; } continue; }
      if (r.type === 'harvester') d = d * 1.6 + 6;
      if (d < od) { od = d; own = r; }
    }
    const ours = own && (!foe || (even ? od <= fd + (sel.has(own.id) ? 0 : 4) : foes ? od < fd * 0.6 : od * 0.6 < fd)), best = ours ? own : foe;
    if (best) return { cell: this.sim.unit(best.id)?.cell ?? ground, unit: best.id };
    for (const side of [1, 0]) { // the base stands taller than its hex
      const c = this.map.bases[side]; this.rig.toScreen(P.set(X[c], 0.9, Z[c]), s);
      if (Math.hypot(x - s.x, y - s.y) < hex * 0.62) return { cell: c, unit: 0 };
    }
    return { cell: ground, unit: 0 };
  }

  // ---------- housekeeping ----------
  // Builds one of everything off to the side and draws it, so no shader or texture is first used in battle.
  async preload() {
    const own = this.arena ? null : new Sim({ map: 'proving', seed: 1 });
    if (own) this.load(own);
    const tmp = new THREE.Group(); tmp.position.set(0, -60, 0); this.scene.add(tmp);
    for (const side of [0, 1]) for (const type in UNITS) { const m = Models.makeUnit(type, side); tmp.add(m.root); const k = type + side, l = this.spare.get(k) || []; this.spare.set(k, l); if (l.length < 3) l.push(m); }
    if (this.renderer.extensions.has('KHR_parallel_shader_compile')) await this.renderer.compileAsync(this.scene, this.camera).catch(() => {}); else this.renderer.compile(this.scene, this.camera);
    this.warmUp();
    tmp.clear(); tmp.removeFromParent();
    if (own && this.sim === own) { this._clear(); this.sim = null; } // unless a battle has begun meanwhile
  }
  // Draws one frame with every hidden thing switched on, shadows included: effects that wait for their first explosion,
  // the missile, the pods. A graphics driver finishes a shader when it is first drawn with, not when it is compiled.
  warmUp() {
    if (!this.arena) return;
    if (!this.warm && !this.lost) {
      const undo = [], set = (o, k, v) => { const was = o[k]; undo.push(() => { o[k] = was; }); o[k] = v; };
      this.scene.traverse((o) => {
        if (o.isLight) return; // one more light would mean other shaders
        if (!o.visible) set(o, 'visible', true);
        if (o.isInstancedMesh && !o.count) set(o, 'count', 1);
        if (o.geometry?.instanceCount === 0) set(o.geometry, 'instanceCount', 1);
      });
      this.scene.updateMatrixWorld(); this.renderer.render(this.scene, this.camera);
      for (const f of undo) f();
      this.warm = true;
    }
    if (this.sim) this._draw(0);
  }
  stats() { const i = this.renderer.info.render; return { calls: i.calls, tris: i.triangles, tier: this.tier }; }
  dispose() {
    this._clear(); this.overlay.dispose(); this.fx.dispose();
    for (const l of this.spare.values()) for (const m of l) m.dispose?.();
    this.spare.clear();
    for (const n of FINGER) window.removeEventListener(n, this._finger, true);
    this.canvas.removeEventListener('webglcontextlost', this._lost); this.canvas.removeEventListener('webglcontextrestored', this._back);
    this.sun.shadow.map?.dispose(); this.renderer.dispose();
  }
}
