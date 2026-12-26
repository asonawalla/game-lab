// Scripted stand-ins for human players. They only use sim.issue(), work at human speed, and share no
// code with the game's own opponent (game/src/sim/ai*.js), so a win against them means something.
import { UNITS, STRUCTURES, RULES, COMMANDERS } from '../game/src/sim/data.js';
import { NEIGHBORS, WITHIN, dist } from '../game/src/sim/hex.js';
import { Sim } from '../game/src/sim/sim.js';

const rng = (seed) => () => { let t = (seed = (seed + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const by = (f) => (a, b) => f(a) - f(b);
const min = (l, f) => { let b = null, bs = Infinity; for (const x of l) { const s = f(x); if (s < bs) { bs = s; b = x; } } return b; };
const dpsOn = (a, b) => (UNITS[a].dmg * (UNITS[a].vs[UNITS[b].cls] || 0)) / UNITS[a].reload;
const strong = (a, b) => (UNITS[a].vs[UNITS[b].cls] || 0) >= 1;

// Anyone can see that a wall is in the way: walking distance between two hexes, for ground units.
const walks = new Map();
function walk(map, a, b) {
  const k = map.id + a;
  let d = walks.get(k);
  if (!d) {
    walks.set(k, (d = new Array(map.terrain.length).fill(99))); d[a] = 0;
    for (const q = [a]; q.length;) { const c = q.shift(); for (const n of NEIGHBORS[c]) if (d[n] === 99) { d[n] = d[c] + 1; if (!map.blocked[n]) q.push(n); } }
  }
  return d[b];
}

// What practice games teach: equal money of a against b on open ground, as a margin in -1..1.
const lessons = {};
function practice(a, b) {
  const k = a + '/' + b;
  if (a === b) return 0;
  if (lessons[k] != null) return lessons[k];
  const s = new Sim({ map: 'flats', seed: 3 }); s.s.silo.t = 1e6; s.s.crate.t = 1e6;
  const field = (side, t) => {
    let n = 240 / UNITS[t].cost, i = 0; const air = UNITS[t].layer === 'air' ? 1 : 0;
    const spots = WITHIN[3][s.map.bases[side]].filter((c) => dist(c, s.map.bases[side]) >= 2 && s.passable(c, air));
    for (; n > 0.15 && i < spots.length; n--, i++) { const u = s._spawn(side, t, spots[i]); if (n < 1) u.hp *= n; }
  };
  field(0, a); field(1, b);
  for (let i = 0; i < 700; i++) {
    if (i % 12 === 0) for (const sd of [0, 1]) for (const u of s.army(sd)) if (!u.target) { const v = min(s.army(1 - sd).filter((q) => s.canTarget(u, q)), (q) => dist(q.cell, u.cell)); if (v) u.order = { k: 'attack', id: v.id }; }
    s.step(); s.events.length = 0;
    if (!s.army(0).length || !s.army(1).length) break;
  }
  const left = (sd) => s.army(sd).reduce((x, u) => x + (u.hp / u.maxHp) * UNITS[u.type].cost, 0), m = (left(0) - left(1)) / 240;
  lessons[k] = m; lessons[b + '/' + a] = -m;
  return m;
}

class Bot {
  constructor(sim, side, seed, [lo, hi]) { this.sim = sim; this.side = side; this.rand = rng(seed); this.pace = [lo, hi]; this.next = 0.5 + lo * this.rand(); this.acts = 0; }
  get me() { return this.sim.s.sides[this.side]; }
  get foe() { return this.sim.s.sides[1 - this.side]; }
  get T() { const q = this.sim.s.silo; return q.phase === 'flight' ? q.t + this.sim.rule('nextTimer') : q.phase === 'deadlock' ? 0 : q.t; }
  get army() { return this.sim.army(this.side); }
  get enemies() { return this.sim.army(1 - this.side); }
  get lead() { return this.sim.keyCount(this.side) - this.sim.keyCount(1 - this.side); }
  way(u, cell) { return UNITS[u.type].layer === 'air' ? dist(u.cell, cell) : walk(this.sim.map, u.cell, cell); }
  home() { return this.sim.map.bases[this.side]; }
  away() { return this.sim.map.bases[1 - this.side]; }
  pick(l) { return l[Math.floor(this.rand() * l.length)]; }
  do(cmd) { this.acts++; return this.sim.issue(this.side, cmd); }
  tick() {
    if (this.sim.time < this.next) return;
    this.next = this.sim.time + this.pace[0] + this.rand() * (this.pace[1] - this.pace[0]);
    this.act();
  }
  // Tapping a card: builds what it needs first, like the game's own button.
  card(type, to) {
    const why = this.sim.deployBlock(this.side, type);
    if (!why) return this.do({ t: 'deploy', unit: type, to });
    if (why === 'structure' && this.me.building[UNITS[type].from] <= 0 && this.me.credits >= STRUCTURES[UNITS[type].from].cost) return this.do({ t: 'build', structure: UNITS[type].from });
    return { ok: false };
  }
  busiest(radius, list = this.enemies) {
    let best = -1, bs = 0;
    for (const v of list) { let s = 0; for (const w of list) if (dist(v.cell, w.cell) <= radius) s += UNITS[w.type].cost * (0.4 + (0.6 * w.hp) / w.maxHp); if (s > bs) { bs = s; best = v.cell; } }
    return { cell: best, value: bs };
  }
}

// First evening with the game: slow, one thing at a time, everything goes to a key.
class Novice extends Bot {
  constructor(sim, side, seed) { super(sim, side, seed, [3, 5]); }
  act() {
    const { sim, me } = this, keys = sim.s.keys;
    const idle = this.army.filter((u) => u.order.k === 'idle' && UNITS[u.type].layer !== 'air' && !keys.some((k) => k.cell === u.cell));
    const open = keys.filter((k) => k.owner !== this.side);
    const playable = me.deck.filter((t) => { const w = sim.deployBlock(this.side, t); return !w || (w === 'structure' && me.credits >= STRUCTURES[UNITS[t].from].cost && !me.building[UNITS[t].from]); });
    if (sim.time > 25 && this.rand() < 0.18 && !sim.deployBlock(this.side, 'harvester')) return this.do({ t: 'deploy', unit: 'harvester' });
    if (idle.length && open.length && this.rand() < 0.65) { const u = this.pick(idle); return this.do({ t: 'move', ids: [u.id], cell: min(open, (k) => dist(k.cell, u.cell) + this.rand() * 3).cell }); }
    if (this.rand() < 0.2 && me.abilityCd <= 0 && me.credits > COMMANDERS[me.commander].cost) { const b = this.busiest(1); if (b.cell >= 0) return this.do({ t: 'ability', cell: b.cell }); }
    if (playable.length) return this.card(this.pick(playable), open.length ? this.pick(open).cell : undefined);
    const fliers = this.army.filter((u) => u.order.k === 'idle' && UNITS[u.type].layer === 'air');
    if (fliers.length && this.enemies.length) return this.do({ t: 'attack', ids: [fliers[0].id], target: min(this.enemies, (v) => dist(v.cell, fliers[0].cell)).id });
  }
}

// Knows the rules, reads the clock, half remembers what beats what.
class Casual extends Bot {
  constructor(sim, side, seed) { super(sim, side, seed, [1.5, 2.5]); }
  act() {
    const { sim, me, T } = this, foes = this.enemies, mine = this.army, keys = sim.s.keys;
    if (sim.time > 4 && sim.harvesters(this.side) < (sim.time > 35 ? 2 : 1) && sim.time < 130 && T > 15 && me.structures.barracks + me.structures.factory + me.structures.airfield > 0) {
      if (!sim.deployBlock(this.side, 'harvester')) return this.do({ t: 'deploy', unit: 'harvester' });
    }
    const loose = keys.filter((k) => k.owner !== this.side);
    const ground = mine.filter((u) => UNITS[u.type].layer !== 'air');
    if (T < 16 && this.lead <= 0 && loose.length && ground.length && this.rand() < 0.8) {
      const k = min(loose, (q) => Math.min(...ground.map((u) => this.way(u, q.cell))) + foes.filter((v) => dist(v.cell, q.cell) <= 2).length);
      const team = ground.filter((u) => u.order.cell !== k.cell && u.cell !== k.cell && !keys.some((q) => q.cell === u.cell && q.owner === this.side)).sort(by((u) => this.way(u, k.cell))).slice(0, 4);
      if (team.length) return this.do({ t: 'move', ids: team.map((u) => u.id), cell: k.cell });
    }
    if (me.abilityCd <= 0 && me.credits >= COMMANDERS[me.commander].cost && this.rand() < 0.5 && this.ability()) return;
    if (this.rand() < 0.6 && this.buy(foes)) return;
    const den = [this.home(), ...sim.s.units.filter((u) => u.side === this.side && u.type === 'harvester').map((u) => u.cell)];
    const raider = foes.find((v) => den.some((c) => dist(c, v.cell) <= 2));
    if (raider && this.rand() < 0.6) {
      const help = mine.filter((u) => sim.canTarget(u, raider) && u.order.id !== raider.id && dist(u.cell, raider.cell) < 7).sort(by((u) => dist(u.cell, raider.cell))).slice(0, 2);
      if (help.length) return this.do({ t: 'attack', ids: help.map((u) => u.id), target: raider.id });
    }
    const idle = mine.filter((u) => u.order.k === 'idle' && !u.target && !keys.some((k) => k.cell === u.cell && (k.owner !== this.side || T < 20)));
    if (idle.length) {
      const u = this.pick(idle), near = foes.filter((v) => sim.canTarget(u, v) && (UNITS[u.type].vs[UNITS[v.type].cls] || 0) >= 0.5).sort(by((v) => dist(v.cell, u.cell)))[0];
      const mates = idle.filter((q) => dist(q.cell, u.cell) <= 3).map((q) => q.id);
      if (loose.length && UNITS[u.type].layer !== 'air') return this.do({ t: 'move', ids: mates.filter((id) => UNITS[sim.unit(id).type].layer !== 'air'), cell: min(loose, (k) => this.way(u, k.cell)).cell });
      if (near && (dist(near.cell, u.cell) < 6 || UNITS[u.type].layer === 'air')) return this.do({ t: 'attack', ids: mates, target: near.id });
    }
    this.buy(foes);
  }
  ability() {
    const c = COMMANDERS[this.me.commander];
    if (c.ability === 'repair') { const hurt = this.army.filter((u) => u.hp < u.maxHp * 0.7); const b = this.busiest(2, hurt); return b.value > 60 && this.do({ t: 'ability', cell: b.cell }).ok; }
    if (c.ability === 'overdrive') return this.army.filter((u) => u.target).length >= 3 && this.do({ t: 'ability', cell: -1 }).ok;
    if (c.ability === 'lockout') { const k = this.sim.s.keys.find((q) => q.owner === 1 - this.side); return this.T < 8 && this.lead < 0 && k && this.do({ t: 'ability', cell: k.cell }).ok; }
    if (c.ability === 'pod') { const k = this.sim.s.keys.find((q) => q.owner !== this.side); return this.T < 14 && k && this.do({ t: 'ability', cell: k.cell }).ok; }
    const b = this.busiest(1); return b.value > 85 && this.do({ t: 'ability', cell: b.cell }).ok;
  }
  buy(foes) {
    const { sim, me } = this;
    const options = me.deck.filter((t) => me.structures[UNITS[t].from] >= 1 || me.credits > 95 || this.army.length === 0);
    let type = this.pick(options.length ? options : me.deck);
    if (foes.length && this.rand() < 0.6) { const v = this.pick(foes); const good = options.filter((t) => strong(t, v.type)); if (good.length) type = this.pick(good); }
    const loose = sim.s.keys.filter((k) => k.owner !== this.side);
    return this.card(type, loose.length ? this.pick(loose).cell : undefined).ok;
  }
}


// A good club player: one squad, sensible counters, watches harvesters and the clock.
class Solid extends Bot {
  constructor(sim, side, seed, pace = [0.8, 1.25]) { super(sim, side, seed, pace); this.lost = new Set(); this.sharp = false; this.hurry = 0.035; this.known = new Set(); }
  ground(l = this.army) { return l.filter((u) => UNITS[u.type].layer !== 'air'); }
  near(l, cell, r) { return l.filter((u) => dist(u.cell, cell) <= r); }
  // Lanchester's square law with the real damage tables: above 1 we should win.
  ratio(A, B) {
    if (!B.length) return 9; if (!A.length) return 0;
    const punch = (P, Q) => P.reduce((x, a) => { let m = 0; for (const q of Q) m += dpsOn(a.type, q.type) * (0.5 + 0.5 * strong(a.type, q.type)); return x + m / Q.length; }, 0);
    const body = (P) => P.reduce((x, a) => x + a.hp * (a.type === 'aegis' ? 1.6 : 1), 0);
    return (punch(A, B) * body(A)) / Math.max(1, punch(B, A) * body(B));
  }
  worth(type) {
    const foes = this.enemies.map((v) => v.type), d = UNITS[type], mine = this.army, n = mine.filter((u) => u.type === type).length;
    foes.forEach((t) => this.known.add(t));
    const st = this.foe.structures;
    const pool = foes.length > 2 ? foes : [...foes, ...this.known, ...(st.factory ? ['bastion'] : []), ...(st.airfield ? ['wasp'] : []), 'rifle'];
    let s = 0;
    for (const f of pool) {
      const out = (Math.min(1.2, (dpsOn(type, f) * 9) / UNITS[f].hp) * UNITS[f].cost) / d.cost, back = Math.min(1.1, (dpsOn(f, type) * 9) / d.hp);
      const reach = (d.range - UNITS[f].range) * 0.09;
      s += out - back * 0.7 + reach;
    }
    s = s / pool.length + 0.8;
    const ground = this.ground(mine).length;
    if (d.layer === 'air' && ground < 2) s -= 0.6; if (d.layer !== 'air' && ground < 2) s += 0.35;
    if (type === 'aegis') s = mine.length >= 4 && !n ? 1.25 : 0.1;
    if (type === 'tender') s = mine.length >= 4 && !n ? 1.3 : 0.1;
    if (type === 'runner') s = n ? 0.2 : 0.75;
    if (d.setup) s -= n * 0.35 + (mine.length < 2 ? 0.5 : 0);
    return s - n * 0.12;
  }
  want() {
    const { me } = this;
    let best = null, bs = -Infinity;
    for (const t of me.deck) {
      const from = UNITS[t].from, need = me.structures[from] > 0 ? 0 : STRUCTURES[from].cost;
      const wait = Math.max(0, UNITS[t].cost + need - me.credits) / this.sim.incomeRate(this.side);
      const s = this.worth(t) - need / 170 - wait * this.hurry + this.rand() * (this.sharp ? 0.05 : 0.35);
      if (s > bs) { bs = s; best = t; }
    }
    return best;
  }
  home2() { return min(this.sim.s.keys, (k) => dist(k.cell, this.home())).cell; }
  // Where new units join up: with the squad if it is holding its own, otherwise behind it.
  meet() {
    const goal = this.front(), foes = this.near(this.enemies, goal, 4);
    if (!this.sharp || !foes.length || this.T < 12 || this.ratio(this.near(this.army, goal, 5), foes) > 0.8) return goal;
    return this.home2();
  }
  // The key the squad should be at now.
  front() {
    const { sim, T } = this, foes = this.enemies, mine = this.army;
    let best = null, bs = -Infinity;
    for (const k of sim.s.keys) {
      const guard = this.near(foes, k.cell, 3), d = mine.length ? mine.reduce((x, u) => x + this.way(u, k.cell), 0) / mine.length : 5;
      const r = Math.min(3, this.ratio(mine, guard)), held = k.owner === this.side;
      let s = (held ? (guard.length ? 3.2 : 0) : 3) + (guard.length ? (r - 1) * 2 : 0.8) - d * 0.35 - dist(k.cell, this.home()) * 0.12;
      if (T < 15 && !held && this.lead <= 0) s += 2;
      if (this.at === k.cell) s += 0.8;
      if (s > bs) { bs = s; best = k.cell; }
    }
    return (this.at = best);
  }
  act() {
    this.look?.();
    return this.clock() || this.power() || this.shop() || this.rescue() || this.flush() || this.micro() || this.march();
  }
  // Guns that outrange everything are harmless up close, and the briefing says so: send the two best placed units in.
  flush() {
    if (this.T < 8) return false;
    const guns = this.enemies.filter((v) => UNITS[v.type].minRange && this.near(this.army, v.cell, UNITS[v.type].range).length);
    for (const v of guns) {
      const on = (u) => u.order.k === 'attack' && u.order.id === v.id;
      if (this.army.some(on)) continue;
      const team = this.army.filter((u) => dpsOn(u.type, v.type) > 8 && !UNITS[u.type].setup && !(u.order.k === 'attack' && guns.some((g) => g.id === u.order.id))).sort(by((u) => this.way(u, v.cell) * UNITS[u.type].move - dpsOn(u.type, v.type) * 0.06)).slice(0, 2);
      if (this.ratio(team, this.near(this.enemies, v.cell, 2)) < 0.6) continue;
      this.do({ t: 'attack', ids: team.map((u) => u.id), target: v.id }); return true;
    }
    return false;
  }
  // Last seconds: count who can still arrive and put bodies on keys.
  clock() {
    const { sim, T, side } = this;
    if (T > 13) return false;
    const spare = new Set(this.ground().filter((u) => !sim.s.keys.some((k) => k.cell === u.cell && (k.owner === side || dist(u.cell, k.cell) === 0))).map((u) => u.id));
    const keys = sim.s.keys.filter((k) => k.owner !== side || this.near(this.ground(this.enemies), k.cell, 4).length).sort(by((k) => (k.owner === side ? 4 : 0) + this.near(this.enemies, k.cell, 2).length));
    if (this.lead > 1 && !keys.some((k) => k.owner === side)) return false;
    for (const k of keys) {
      if (sim.occ[0][k.cell]) { const v = sim.unit(sim.occ[0][k.cell]); if (v && v.side === side) continue; }
      if (this.army.some((u) => u.order.k === 'move' && u.order.cell === k.cell)) continue;
      const c = [...spare].map((id) => sim.unit(id)).filter((u) => this.way(u, k.cell) * UNITS[u.type].move + 1.2 < Math.max(T, 4) + 1).sort(by((u) => this.way(u, k.cell) * UNITS[u.type].move))[0];
      if (c) { spare.delete(c.id); this.do({ t: 'move', ids: [c.id], cell: k.cell }); return true; }
    }
    return false;
  }
  power() {
    const { me, sim, T } = this, c = COMMANDERS[me.commander];
    if (me.abilityCd > 0 || me.credits < c.cost) return false;
    const foes = this.enemies, bar = this.sharp ? 75 : 95;
    const go = (cell) => this.do({ t: 'ability', cell }).ok;
    if (c.ability === 'lance') { const b = this.busiest(1, foes.filter((v) => v.to < 0)); return b.value > bar && go(b.cell); }
    if (c.ability === 'emp') { const b = this.busiest(1, foes.filter((v) => UNITS[v.type].cls !== 'inf')); return b.value > bar && this.near(this.army, b.cell, 3).length > 1 && go(b.cell); }
    if (c.ability === 'repair') { const b = this.busiest(2, this.army.filter((u) => u.hp < u.maxHp * 0.65 && sim.time - u.hitT < 3)); return b.value > 65 && go(b.cell); }
    if (c.ability === 'overdrive') return this.army.filter((u) => u.target).length >= 3 && go(-1);
    if (c.ability === 'lockout') { const k = sim.s.keys.find((q) => q.owner === 1 - this.side); return T < 6.5 && T > 0.5 && this.lead < 0 && !!k && go(k.cell); }
    const k = sim.s.keys.find((q) => q.owner !== this.side && !this.near(foes, q.cell, 1).length);
    if (k && T < 8 && T > 3) return go(k.cell);
    const b = this.busiest(1, foes); return b.value > 60 && this.near(this.army, b.cell, 3).length > 0 && go(b.cell);
  }
  shop() {
    const { sim, me, T } = this, h = sim.harvesters(this.side);
    const pressed = this.near(this.enemies, this.home(), 5).length > this.near(this.army, this.home(), 5).length;
    if (h < 2 && (h === 0 || sim.time > 9) && !pressed && sim.time < 120 && T > 12) {
      if (!sim.deployBlock(this.side, 'harvester')) { this.do({ t: 'deploy', unit: 'harvester' }); return true; }
      if (h === 0 && sim.time < 20) return false;
      if (h === 1 && this.army.length >= 1 && sim.time < 50) return false;
    }
    if (this.army.length >= RULES.unitCap) return false;
    const type = this.want(), from = UNITS[type].from;
    const loose = sim.s.keys.filter((k) => k.owner !== this.side && !this.near(this.enemies, k.cell, 3).length && !this.army.some((u) => u.order.cell === k.cell));
    const to = loose.length && UNITS[type].layer !== 'air' ? min(loose, (k) => dist(k.cell, this.home())).cell : this.meet();
    if (!me.structures[from]) { if (me.credits < STRUCTURES[from].cost) return false; return this.do({ t: 'build', structure: from }).ok; }
    return this.card(type, to).ok;
  }
  // Harvesters and the base come before everything but the clock.
  rescue() {
    const { sim } = this;
    for (const spot of [...sim.s.units.filter((u) => u.side === this.side && u.type === 'harvester').map((u) => u.cell), this.home()]) {
      const raid = this.near(this.enemies, spot, 3); if (!raid.length) continue;
      const v = raid[0], help = this.army.filter((u) => dpsOn(u.type, v.type) > 8 && dist(u.cell, v.cell) < 7 && !(u.order.k === 'attack' && raid.some((r) => r.id === u.order.id))).sort(by((u) => dist(u.cell, v.cell) * UNITS[u.type].move - dpsOn(u.type, v.type) / 25));
      const team = this.army.filter((u) => u.order.k === 'attack' && raid.some((r) => r.id === u.order.id));
      if (this.ratio(team, raid) > 1.6 || !help.length) continue;
      this.do({ t: 'attack', ids: help.slice(0, 2).map((u) => u.id), target: v.id }); return true;
    }
    return false;
  }
  // Shoot the same thing.
  micro() {
    const { sim } = this;
    for (const v of [...this.enemies].sort(by((q) => q.hp / UNITS[q.type].cost))) {
      const gang = this.army.filter((u) => dpsOn(u.type, v.type) > 0 && sim.inRange(u, v.cell) && u.target !== v.id && !(u.order.k === 'move' && UNITS[u.type].layer !== 'air') && (UNITS[u.type].vs[UNITS[v.type].cls] || 0) >= 0.6);
      const total = this.army.filter((u) => sim.inRange(u, v.cell)).reduce((x, u) => x + dpsOn(u.type, v.type), 0);
      if (gang.length >= 2 && v.hp / total < 5) { this.do({ t: 'attack', ids: gang.map((u) => u.id), target: v.id }); return true; }
    }
    return false;
  }
  march() {
    const { sim, T, side } = this, keys = sim.s.keys, foes = this.enemies, mine = this.army;
    const seated = new Set(mine.filter((u) => keys.some((k) => k.cell === u.cell && (k.owner !== side || this.near(foes, k.cell, 4).length))).map((u) => u.id));
    const loose = keys.filter((k) => k.owner !== side && !this.near(foes, k.cell, 2).length && !mine.some((u) => u.order.k === 'move' && u.order.cell === k.cell));
    const idle = mine.filter((u) => !seated.has(u.id) && (u.order.k === 'idle' || this.sharp) && !u.target);
    for (const k of loose.sort(by((q) => dist(q.cell, this.home())))) {
      const u = min(this.ground(idle), (q) => this.way(q, k.cell) * UNITS[q.type].move);
      if (u && this.way(u, k.cell) < 9) { this.do({ t: 'move', ids: [u.id], cell: k.cell }); return true; }
    }
    const squad = mine.filter((u) => !seated.has(u.id));
    if (!squad.length) return false;
    const goal = this.front(), guard = this.near(foes, goal, 4), here = this.near(squad, goal, 5);
    const r = this.ratio(here.length ? here : squad, guard);
    let cell = goal;
    if (guard.length && r < 0.85 && T > 14) cell = this.home2() === goal ? sim._spawnCell(side, 0, goal) : this.home2();
    if (cell === goal && r > 1.5 && guard.length) {
      const v = min(guard, (q) => dist(q.cell, goal) + q.hp / 400), team = squad.filter((u) => dpsOn(u.type, v.type) > 6 && !u.target && dist(u.cell, v.cell) <= 5 && !(u.order.k === 'attack' && u.order.id === v.id));
      if (team.length) { this.do({ t: 'attack', ids: team.map((u) => u.id), target: v.id }); return true; }
    }
    if (foes.length === 0 && mine.length >= 4 && T > 20) { const team = squad.filter((u) => u.order.id !== 'base'); if (team.length) { this.do({ t: 'attack', ids: team.map((u) => u.id), target: 'base' }); return true; } }
    const go = squad.filter((u) => dist(u.cell, cell) > 2 && !(u.order.k === 'move' && dist(u.order.cell, cell) <= 2) && !(u.target && cell === goal));
    if (go.length) { this.do({ t: 'move', ids: go.map((u) => u.id), cell }); return true; }
    return false;
  }
}

// A tournament player: two or three actions a second, saves hurt units, kites, raids, and pictures how a
// fight will go (by playing a copy of the match forward) before committing the squad.
class Expert extends Solid {
  constructor(sim, side, seed) { super(sim, side, seed, [0.33, 0.5]); this.sharp = true; this.hurry = 0.08; this.thought = 0; this.when = new Map(); }
  act() {
    if (this.nurse()) return true;
    return this.clock() || this.power() || this.shop() || this.rescue() || this.command() || this.finesse() || this.raid() || this.march();
  }
  do(cmd) { for (const id of cmd.ids || []) this.when.set(id, this.sim.time); return super.do(cmd); }
  worth(type) {
    const foes = this.enemies, d = UNITS[type], mine = this.army, n = mine.filter((u) => u.type === type).length, st = this.foe.structures;
    foes.forEach((v) => this.known.add(v.type));
    const guess = [...this.known].filter((t) => st[UNITS[t].from] > 0);
    const pool = [...foes.map((v) => [v.type, UNITS[v.type].cost]), ...(guess.length ? guess : ['rifle', 'bastion']).map((t) => [t, 40 / (guess.length || 2)])];
    let s = 0, w = 0;
    for (const [t, c] of pool) { s += practice(type, t) * c; w += c; }
    s = 1 + (s / w) * 1.4;
    const ground = this.ground(mine).length;
    if (d.layer === 'air') { if (ground < 2) s -= 0.7; } else if (ground < 2) s += 0.3;
    if (type === 'aegis' || type === 'tender') s = mine.length >= 4 && !n ? 1.5 : 0;
    if (type === 'runner') s = n ? 0.1 : 0.8;
    if (d.setup) s -= 0.3 + n * 0.4;
    return s - n * 0.15;
  }
  // Pull the badly hurt out, unless the next few seconds need them.
  nurse() {
    const { sim } = this, home = this.home();
    for (const u of this.army) {
      const f = u.hp / u.maxHp, d = dist(u.cell, home);
      if (f > 0.36 || UNITS[u.type].cost < 45 || d > 8 || d <= 1 || this.T < 10) continue;
      if (u.order.k === 'move' && dist(u.order.cell, home) <= 1) continue;
      const spot = WITHIN[1][home].find((c) => sim.free(c, UNITS[u.type].layer === 'air' ? 1 : 0));
      if (spot == null) return false;
      this.do({ t: 'move', ids: [u.id], cell: spot }); return true;
    }
    return false;
  }
  healing(u) { return u.hp < u.maxHp * 0.85 && dist(u.cell, this.home()) <= 1 && this.T > 12; }
  // One unit at a time: stay, step back, take the key, or shoot something better. Picture each and choose.
  finesse() {
    const { sim, side } = this, now = sim.time;
    const busy = this.army.filter((u) => now - (this.when.get(u.id) ?? -9) > 1.4 && !this.healing(u) && this.near(this.enemies, u.cell, 5).length);
    if (!busy.length) return false;
    const u = this.pick(busy), L = UNITS[u.type].layer === 'air' ? 1 : 0, ids = [u.id], plans = [null];
    this.when.set(u.id, now - 0.8);
    const foe = min(this.enemies.filter((v) => (UNITS[u.type].vs[UNITS[v.type].cls] || 0) >= 0.6), (v) => dist(v.cell, u.cell) + v.hp / 250); if (foe) plans.push({ t: 'attack', ids, target: foe.id });
    const near = this.near(this.enemies, u.cell, 4), back = min(NEIGHBORS[u.cell].filter((c) => sim.free(c, L)), (c) => -near.reduce((x, v) => x + dist(c, v.cell), 0) + dist(c, this.home()) * 0.5); if (back != null) plans.push({ t: 'move', ids, cell: back });
    const key = !L && min(sim.s.keys.filter((k) => k.owner !== side && !(sim.occ[0][k.cell] && sim.unit(sim.occ[0][k.cell])?.side === side)), (k) => this.way(u, k.cell)); if (key && this.way(u, key.cell) < 7) plans.push({ t: 'move', ids, cell: key.cell });
    return this.best(plans, 4, 4);
  }
  raid() {
    const { sim } = this, prey = sim.s.units.filter((u) => u.side !== this.side && u.type === 'harvester');
    if (!prey.length || this.T < 12 || this.army.length < 3) return false;
    if (this.army.some((u) => u.order.k === 'attack' && prey.some((h) => h.id === u.order.id))) return false;
    const h = min(prey, (q) => this.near(this.enemies, q.cell, 4).length * 5 + q.hp / 300);
    if (this.near(this.enemies, h.cell, 3).length) return false;
    const u = min(this.army.filter((q) => dpsOn(q.type, 'harvester') > 18 && !this.healing(q) && !q.target), (q) => dist(q.cell, h.cell) * UNITS[q.type].move + h.hp / dpsOn(q.type, 'harvester') / 2);
    if (!u) return false;
    this.do({ t: 'attack', ids: [u.id], target: h.id }); return true;
  }
  // Compare a few squad orders by imagining the next seconds of each.
  command() {
    const { sim, side, T } = this;
    if (sim.time < this.thought || !this.enemies.length) return false;
    const squad = this.army.filter((u) => !this.healing(u) && !(u.order.k === 'attack' && sim.unit(u.order.id)?.type === 'harvester'));
    if (squad.length < 2) return false;
    this.thought = sim.time + 1.3;
    const ids = squad.map((u) => u.id), goal = this.front(), foe = min(this.enemies, (v) => squad.reduce((x, u) => x + dist(u.cell, v.cell), 0) + (v.hp / UNITS[v.type].cost) * 2);
    const plans = [null, { t: 'move', ids, cell: goal }, { t: 'attack', ids, target: foe.id }, { t: 'move', ids, cell: sim._spawnCell(side, 0, goal) }];
    const contested = sim.s.keys.filter((k) => k.cell !== goal && k.owner !== side); if (contested.length) plans.push({ t: 'move', ids, cell: contested[0].cell });
    return this.best(plans, Math.min(6, Math.max(4, T + 0.5)), 6);
  }
  best(plans, secs, habit) {
    let best = null, bs = -Infinity;
    for (const plan of plans) { const s = this.imagine(plan, secs) + (plan ? 0 : habit); if (s > bs) { bs = s; best = plan; } }
    if (!best) return false;
    this.do(best); return true;
  }
  imagine(plan, secs) {
    const { side } = this, c = Sim.restore(this.sim.serialize());
    c.s.ai = [null, null];
    // Their orders are not ours to know: assume they go for whoever is closest.
    for (const v of c.army(1 - side)) { const u = min(c.army(side).filter((q) => c.canTarget(v, q)), (q) => dist(q.cell, v.cell)); v.order = u && dist(u.cell, v.cell) <= 5 && !c.s.keys.some((k) => k.cell === v.cell) ? { k: 'attack', id: u.id } : { k: 'idle' }; }
    if (plan) c.issue(side, plan);
    c.run(secs);
    const val = (sd) => c.s.units.filter((u) => u.side === sd).reduce((x, u) => x + (UNITS[u.type].cost + (u.type === 'harvester' ? 60 : 0)) * (0.35 + (0.65 * u.hp) / u.maxHp), 0);
    const lead = c.keyCount(side) - c.keyCount(1 - side), late = c.s.silo.phase === 'flight' ? (c.s.silo.by === side ? 250 : -250) : 0;
    return val(side) - val(1 - side) + Math.max(-1.5, Math.min(1.5, lead)) * (this.T < 16 ? 90 : 22) + late + (c.s.sides[side].baseHp - c.s.sides[1 - side].baseHp) * 0.1;
  }
}

// Not a stand-in but a trick: buys a fixed list round and round and parks everybody at one spot near the rival,
// whatever the rival does. tools/cheese.mjs checks that no such list is a way to win.
//   list  cards bought in turn    open  first purchases (buildings, units, 'harvester')    mass  set off with this many
//   at    steps from their base, 'den' for the key on their doorstep, 'harvester' to hunt those    pace  seconds between orders
class Mob extends Bot {
  constructor(sim, side, seed, o) { super(sim, side, seed, o.pace || [1, 1.6]); this.o = o; this.bought = 0; }
  shop(to) {
    const { sim, me, o } = this, open = o.open || [], item = this.bought < open.length ? open[this.bought] : o.list[(this.bought - open.length) % o.list.length];
    if (STRUCTURES[item]) { if (!me.structures[item] && !this.do({ t: 'build', structure: item }).ok) return false; this.bought++; return true; }
    if (item === 'harvester' && sim.harvesters(this.side) >= RULES.harvester.max) { this.bought++; return false; }
    if (sim.deployBlock(this.side, item) === 'structure') return !me.structures[UNITS[item].from] && this.do({ t: 'build', structure: UNITS[item].from }).ok;
    if (sim.deployBlock(this.side, item) || !this.do({ t: 'deploy', unit: item, to: item === 'harvester' ? undefined : to }).ok) return false;
    this.bought++; return true;
  }
  power() {
    const { sim, me, T } = this, c = COMMANDERS[me.commander], foes = this.enemies, go = (cell) => this.do({ t: 'ability', cell }).ok;
    if (this.o.quiet || me.abilityCd > 0 || me.credits < c.cost) return false;
    if (c.ability === 'overdrive') return this.army.filter((u) => u.target).length >= 3 && go(-1);
    if (c.ability === 'lockout' || c.ability === 'pod') { const k = sim.s.keys.find((q) => (c.ability === 'pod' ? q.owner !== this.side && !sim.occ[0][q.cell] : q.owner === 1 - this.side)); return !!k && T < (c.ability === 'pod' ? 4 : 2.5) && this.lead < 1 && go(k.cell); }
    const b = c.ability === 'repair' ? this.busiest(2, this.army.filter((u) => u.hp < u.maxHp * 0.65)) : this.busiest(1, foes.filter((v) => c.ability !== 'emp' || UNITS[v.type].cls !== 'inf'));
    return b.value > (c.ability === 'repair' ? 60 : 85) && go(b.cell);
  }
  // The hex everybody is sent to.
  post() {
    const { sim, o } = this, keys = sim.s.keys, away = this.away();
    if (o.at === 'den') return min(keys, (k) => walk(sim.map, away, k.cell)).cell;
    const ring = o.at === 'harvester' ? 3 : o.at;
    return min(WITHIN[ring][away].filter((c) => dist(c, away) === ring && sim.passable(c, 0)), (c) => walk(sim.map, this.home(), c));
  }
  act() {
    const { sim, o, T, side } = this, mine = this.army, ground = mine.filter((u) => UNITS[u.type].layer !== 'air'), keys = sim.s.keys;
    if (this.power()) return;
    if (mine.length >= (o.mass || 3)) this.off = true; else if (!mine.length) this.off = false;
    const to = this.off ? this.post() : min(keys, (k) => dist(k.cell, this.home())).cell;
    if (this.shop(to)) return;
    const prey = o.at === 'harvester' && T > (o.keysAt || 14) ? sim.s.units.filter((u) => u.side !== side && u.type === 'harvester') : [];
    if (prey.length) {
      const team = mine.filter((u) => dpsOn(u.type, 'harvester') > 0), h = min(prey, (q) => team.reduce((x, u) => x + dist(u.cell, q.cell), 0) + q.hp / 200), ids = team.filter((u) => u.order.id !== h.id).map((u) => u.id);
      if (ids.length) this.do({ t: 'attack', ids, target: h.id });
      return;
    }
    // One spare unit turns a key nearby, or any key late in the count, while we are not ahead.
    const loose = keys.filter((k) => k.owner !== side && sim.unit(sim.occ[0][k.cell])?.side !== side && !ground.some((u) => u.order.k === 'move' && u.order.cell === k.cell));
    if (loose.length && ground.length && this.lead < 1) {
      const k = min(loose, (q) => Math.min(...ground.map((u) => this.way(u, q.cell)))), u = min(ground, (x) => this.way(x, k.cell) * UNITS[x.type].move);
      if (this.way(u, k.cell) < 3 || T < 20) { this.do({ t: 'move', ids: [u.id], cell: k.cell }); return; }
    }
    const idle = mine.filter((u) => u.order.k === 'idle' && dist(u.cell, to) > 1 && (!u.target || !this.off) && !keys.some((k) => k.cell === u.cell && T < 25));
    if (idle.length) this.do({ t: 'move', ids: idle.map((u) => u.id), cell: to });
  }
}

export const BOTS = { novice: Novice, casual: Casual, solid: Solid, expert: Expert };
export const makeBot = (who, sim, side, seed) => (who.list ? new Mob(sim, side, seed, who) : new BOTS[who](sim, side, seed));
