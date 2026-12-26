// Deterministic match simulation. No DOM, no wall clock, no Math.random.
// The whole match lives in `sim.s`, a plain JSON object, so it can be saved and resumed.
import { CELLS, NEIGHBORS, WITHIN, dist, X, Z } from './hex.js';
import { TICK, RULES, STRUCTURES, UNITS, COMMANDERS, versus } from './data.js';
import { getMap } from './maps.js';
import { aiUpdate } from './ai.js';

const GROUND = 0, AIR = 1;
const layerOf = (u) => (UNITS[u.type].layer === 'air' ? AIR : GROUND);

const newSide = (cfg = {}) => ({
  credits: RULES.startCredits + (cfg.mods?.credits || 0),
  deck: cfg.deck || ['rifle', 'rocket', 'dingo', 'bastion', 'wasp', 'kestrel'],
  commander: cfg.commander || 'voss',
  mods: { income: 1, dmg: 1, hp: 1, credits: 0, ...(cfg.mods || {}) },
  structures: { barracks: 0, factory: 0, airfield: 0 }, // 0 none, (0,1) building progress, 1 ready
  building: { barracks: 0, factory: 0, airfield: 0 },   // seconds left
  cd: { barracks: 0, factory: 0, airfield: 0, harvester: 0 },
  cdMax: { barracks: 1, factory: 1, airfield: 1, harvester: 1 },
  abilityCd: COMMANDERS[cfg.commander || 'voss'].first,
  overdrive: 0,
  queue: null, // {unit, to}
  baseHp: cfg.baseHp || RULES.baseHp, baseMax: cfg.baseHp || RULES.baseHp,
  gunCd: 0, gunTarget: 0, baseHit: -99,
  stats: { deployed: 0, lost: 0, harvestersLost: 0, killed: 0, killValue: 0, lostValue: 0, keysTurned: 0, missiles: 0, baseDmg: 0, spent: 0, abilities: 0, fielded: {}, lostTo: {} },
});

export class Sim {
  // cfg: {map, seed, sides:[{deck, commander, mods, baseHp}, ...], ai:[null, params], rules:{...overrides}}
  constructor(cfg) {
    if (cfg.__restore) { this.s = cfg.__restore; }
    else {
      const map = getMap(cfg.map);
      this.s = {
        v: 1, map: cfg.map, tick: 0, rng: (cfg.seed >>> 0) || 1, nextId: 1,
        rules: { ...(cfg.rules || {}) },
        sides: [newSide(cfg.sides?.[0]), newSide(cfg.sides?.[1])],
        ai: [cfg.ai?.[0] || null, cfg.ai?.[1] || null], aiMem: [{}, {}],
        units: [], hits: [], zones: [],
        keys: map.keys.map((cell) => ({ cell, owner: -1, turner: -1, turn: 0, jam: 0 })),
        silo: { phase: 'count', t: 0, total: 0, n: 0, by: -1 },
        crate: { cell: -1, t: 0, n: 0 },
        log: [],    // for the results screen: ['keys', t, ours, theirs] ['launch', t, by] ['hit', t, side]
        over: null, // {winner, reason, time}
      };
      this.s.silo.t = this.s.silo.total = this.rule('firstTimer');
      this.s.crate.t = RULES.crate.first;
    }
    this.map = getMap(this.s.map);
    this.events = [];
    this.occ = [new Int32Array(CELLS), new Int32Array(CELLS)];
    this.byId = new Map();
    // Two units trading places both name both hexes. Whoever is moving in owns a hex, so those are written last.
    for (const u of this.s.units) { this.byId.set(u.id, u); if (u.to >= 0) this.occ[layerOf(u)][u.from] = u.id; }
    for (const u of this.s.units) this.occ[layerOf(u)][u.to >= 0 ? u.to : u.from] = u.id;
  }
  static restore(json) { return new Sim({ __restore: typeof json === 'string' ? JSON.parse(json) : json }); }
  serialize() { return JSON.stringify(this.s); }

  rule(k) { return this.s.rules[k] ?? RULES[k]; }
  get time() { return this.s.tick * TICK; }
  rand() {
    let t = (this.s.rng = (this.s.rng + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  _note(kind, ...data) { if (this.s.log.length < 400) this.s.log.push([kind, Math.round(this.time * 10) / 10, ...data]); }
  _noteKeys() { this._note('keys', this.keyCount(0), this.keyCount(1)); }
  emit(type, data) { this.events.push({ type, ...data }); }
  unit(id) { return this.byId.get(id); }

  // ---------- queries ----------
  incomeRate(side) {
    const sd = this.s.sides[side];
    let n = 0;
    for (const u of this.s.units) if (u.side === side && u.type === 'harvester' && u.working) n++;
    return (this.rule('income') + RULES.incomeRamp * this.time + n * RULES.harvester.income) * sd.mods.income;
  }
  harvesters(side) { return this.s.units.filter((u) => u.side === side && u.type === 'harvester').length; }
  army(side) { return this.s.units.filter((u) => u.side === side && u.type !== 'harvester'); }
  keyCount(side) { let n = 0; for (const k of this.s.keys) if (k.owner === side) n++; return n; }
  leader() { const a = this.keyCount(0), b = this.keyCount(1); return a > b ? 0 : b > a ? 1 : -1; }
  passable(cell, layer = GROUND) { return layer === AIR ? this.map.terrain[cell] !== 'B' : !this.map.blocked[cell]; }
  free(cell, layer = GROUND) { return this.passable(cell, layer) && !this.occ[layer][cell]; }
  // Why a card cannot be played now, or null when it can.
  deployBlock(side, type) {
    const sd = this.s.sides[side], d = UNITS[type];
    if (type === 'harvester') {
      if (this.harvesters(side) >= RULES.harvester.max) return 'limit';
      if (sd.cd.harvester > 0) return 'cooldown';
      return sd.credits < RULES.harvester.cost ? 'credits' : null;
    }
    if (!sd.deck.includes(type)) return 'deck';
    if (sd.structures[d.from] < 1) return 'structure';
    if (this.army(side).length >= RULES.unitCap) return 'limit';
    if (sd.cd[d.from] > 0) return 'cooldown';
    return sd.credits < d.cost ? 'credits' : null;
  }
  canTarget(u, v) { return v.side !== u.side && versus(u.type, v.type) > 0; }
  inRange(u, cell) { const d = dist(u.cell, cell), t = UNITS[u.type]; return d <= t.range && d >= t.minRange; }
  isMoving(u) { return u.to >= 0; }

  // ---------- commands: the only way anything outside changes a match ----------
  // Returns {ok:true,...} or {ok:false, reason}.
  issue(side, cmd) {
    const s = this.s, sd = s.sides[side];
    if (s.over) return { ok: false, reason: 'over' };
    switch (cmd.t) {
      case 'build': {
        const st = STRUCTURES[cmd.structure];
        if (!st) return { ok: false, reason: 'unknown' };
        if (sd.structures[cmd.structure] > 0 || sd.building[cmd.structure] > 0) return { ok: false, reason: 'exists' };
        if (sd.credits < st.cost) return { ok: false, reason: 'credits' };
        sd.credits -= st.cost; sd.stats.spent += st.cost;
        sd.building[cmd.structure] = st.time; sd.structures[cmd.structure] = 0.001;
        this.emit('build', { side, structure: cmd.structure });
        return { ok: true };
      }
      case 'deploy': {
        const d = UNITS[cmd.unit];
        if (!d) return { ok: false, reason: 'unknown' };
        const why = this.deployBlock(side, cmd.unit);
        if (why) return { ok: false, reason: why };
        const layer = d.layer === 'air' ? AIR : GROUND;
        const cell = this._spawnCell(side, layer, cmd.to);
        if (cell < 0) return { ok: false, reason: 'space' };
        const cost = d.id === 'harvester' ? RULES.harvester.cost : d.cost;
        sd.credits -= cost; sd.stats.spent += cost;
        const slot = d.id === 'harvester' ? 'harvester' : d.from;
        sd.cd[slot] = sd.cdMax[slot] = d.cd;
        const u = this._spawn(side, cmd.unit, cell);
        if (d.id !== 'harvester') sd.stats.deployed++;
        if (cmd.unit !== 'harvester' && cmd.to != null && cmd.to >= 0) this._orderMove([u], cmd.to);
        return { ok: true, id: u.id };
      }
      case 'queue': // play the card as soon as it becomes possible; null clears
        sd.queue = cmd.unit ? { unit: cmd.unit, to: cmd.to ?? -1 } : null;
        return { ok: true };
      case 'move': {
        const us = this._own(side, cmd.ids);
        if (!us.length) return { ok: false, reason: 'units' };
        if (!(cmd.cell >= 0 && cmd.cell < CELLS)) return { ok: false, reason: 'cell' };
        this._orderMove(us, cmd.cell, !!cmd.relief);
        return { ok: true };
      }
      case 'attack': {
        const us = this._own(side, cmd.ids);
        if (!us.length) return { ok: false, reason: 'units' };
        if (cmd.target === 'base') {
          const able = us.filter((u) => UNITS[u.type].vs.base);
          for (const u of able) this._give(u, { k: 'attack', id: 'base' });
          return able.length ? { ok: true, able: able.length } : { ok: false, reason: 'cannot-hit' };
        }
        const v = this.byId.get(cmd.target);
        if (!v || v.side === side) return { ok: false, reason: 'target' };
        const able = us.filter((u) => this.canTarget(u, v));
        // An enemy standing on a key is attacked for the key: once it is gone, someone steps up and takes it.
        const take = layerOf(v) === GROUND && this._isKey(v.cell) ? v.cell : -1;
        for (const u of able) { this._give(u, take >= 0 ? { k: 'attack', id: v.id, take } : { k: 'attack', id: v.id }); u.target = 0; }
        // Units that cannot hurt it still walk toward it, so a mixed group stays together.
        const rest = us.filter((u) => !able.includes(u));
        if (rest.length) this._orderMove(rest, v.cell);
        return able.length ? { ok: true, able: able.length } : { ok: false, reason: 'cannot-hit' };
      }
      case 'stop':
        for (const u of this._own(side, cmd.ids)) this._give(u, { k: 'idle' });
        return { ok: true };
      case 'ability': return this._ability(side, cmd.cell);
      default: return { ok: false, reason: 'unknown' };
    }
  }
  _own(side, ids) {
    return (ids || []).map((id) => this.byId.get(id)).filter((u) => u && u.side === side && u.type !== 'harvester');
  }

  _give(u, order) { u.order = order; u.wait = 0; u.last = -1; }
  _isKey(cell) { return this.s.keys.some((k) => k.cell === cell); }

  _ability(side, cell) {
    const s = this.s, sd = s.sides[side], c = COMMANDERS[sd.commander];
    if (sd.abilityCd > 0) return { ok: false, reason: 'cooldown' };
    if (sd.credits < c.cost) return { ok: false, reason: 'credits' };
    if (c.radius >= 0 && !(cell >= 0 && cell < CELLS)) return { ok: false, reason: 'cell' };
    if (c.ability === 'lockout') {
      const k = s.keys.find((q) => q.cell === cell) || s.keys.find((q) => dist(q.cell, cell) <= 1);
      if (!k) return { ok: false, reason: 'key' };
      cell = k.cell; k.owner = -1; k.turn = 0; k.turner = -1; k.jam = c.time; this._noteKeys();
    }
    if (c.ability === 'pod' && !this.free(cell)) {
      const near = WITHIN[1][cell].find((q) => this.free(q));
      if (near == null) return { ok: false, reason: 'cell' };
      cell = near;
    }
    sd.credits -= c.cost; sd.stats.spent += c.cost; sd.stats.abilities++;
    sd.abilityCd = c.cd;
    if (c.ability === 'overdrive') sd.overdrive = c.time;
    else if (c.ability !== 'lockout') s.zones.push({ k: c.ability, side, cell, t: c.delay ?? c.time, delay: c.delay ?? 0 });
    this.emit('ability', { side, ability: c.ability, cell: cell ?? -1, commander: c.id });
    return { ok: true };
  }

  // ---------- units ----------
  _spawnCell(side, layer, toward) {
    const base = this.map.bases[side];
    const ref = toward != null && toward >= 0 ? toward : this.map.silo;
    for (let r = 1; r <= 3; r++) {
      let best = -1, bd = Infinity;
      for (const c of WITHIN[r][base]) {
        if (dist(c, base) !== r || !this.free(c, layer)) continue;
        const d = dist(c, ref) + Math.abs(Z[c]) * 0.01;
        if (d < bd) { bd = d; best = c; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  _spawn(side, type, cell, rank = 0) {
    const d = UNITS[type], sd = this.s.sides[side];
    const maxHp = Math.round(d.hp * sd.mods.hp * (1 + RULES.rankHp * rank));
    const u = {
      id: this.s.nextId++, type, side, hp: maxHp, maxHp, rank, xp: rank ? RULES.rank[rank - 1] : 0,
      cell, from: cell, to: -1, p: 0, order: { k: 'idle' }, target: 0, cd: 0.4, still: 0, wait: 0, last: -1, lastT: 0,
      stun: 0, hitT: -99, born: this.s.tick, face: side ? Math.PI : 0,
    };
    if (type === 'harvester') { u.working = false; u.order = { k: 'harvest', cell: this._fieldFor(side) }; }
    this.s.units.push(u); this.byId.set(u.id, u); this._occupy(u);
    sd.stats.fielded[type] = (sd.stats.fielded[type] || 0) + 1;
    this.emit('deploy', { id: u.id, side, unit: type, cell });
    return u;
  }
  _fieldFor(side) {
    const taken = this.s.units.filter((u) => u.type === 'harvester' && u.side === side && u.order.k === 'harvest').map((u) => u.order.cell);
    return this.map.fields[side].find((c) => !taken.includes(c)) ?? this.map.fields[side][0];
  }
  _occupy(u) { const o = this.occ[layerOf(u)]; o[u.from] = u.id; if (u.to >= 0) o[u.to] = u.id; }
  _vacate(u) {
    const o = this.occ[layerOf(u)];
    if (o[u.from] === u.id) o[u.from] = 0;
    if (u.to >= 0 && o[u.to] === u.id) o[u.to] = 0;
  }

  // `relief`: the player pointed at a key one of their own units is holding. The fresh unit takes over
  // and the old one steps back. Without it, units settle beside an occupied hex.
  _orderMove(us, cell, relief = false) {
    // Give every unit its own destination, closest units taking the closest spots. Guns that must
    // stand still make poor doormen, so they let somebody else step onto a key.
    const claimed = [new Set(), new Set()], key = this._isKey(cell);
    const rank = (u) => dist(u.cell, cell) + (key && UNITS[u.type].setup ? 2.5 : 0);
    const list = [...us].sort((a, b) => rank(a) - rank(b) || a.id - b.id);
    const ids = new Set(us.map((u) => u.id));
    const guard = relief && key ? this.byId.get(this.occ[GROUND][cell]) : null;
    if (guard && guard.side === us[0].side && !ids.has(guard.id) && guard.to < 0) {
      const walkers = list.filter((u) => layerOf(u) === GROUND);
      // One unit on its own always relieves the guard. A squad only does so when the guard is hurt.
      const fresh = us.length === 1 ? walkers[0] : guard.hp < guard.maxHp * 0.6 ? walkers.sort((a, b) => b.hp - a.hp || a.id - b.id)[0] : null;
      if (fresh) { this._give(fresh, { k: 'move', cell, relief: 1 }); claimed[GROUND].add(cell); list.splice(list.indexOf(fresh), 1); }
    }
    for (const u of list) {
      const L = layerOf(u);
      let dest = -1;
      for (const c of WITHIN[6][cell]) {
        if (!this.passable(c, L) || claimed[L].has(c)) continue;
        const o = this.occ[L][c];
        if (o && !ids.has(o)) {
          const other = this.byId.get(o);
          // A parked ally keeps its cell. An enemy on the very hex we want is waited out and fought.
          if (other && (other.side !== u.side ? c !== cell : other.to < 0 && other.order.k !== 'move')) continue;
        }
        dest = c; break;
      }
      if (dest < 0) dest = u.cell;
      claimed[L].add(dest);
      this._give(u, { k: 'move', cell: dest });
    }
  }
  // The enemy that held a key is dead or gone: send the nearest fit unit of the squad that was sent after it.
  _takeKey(group, cell) {
    const o = this.byId.get(this.occ[GROUND][cell]);
    if (o && o.hp > 0 && o.side === group[0].side) return null;
    const fit = group.filter((u) => u.hp > 0 && layerOf(u) === GROUND);
    if (!fit.length) return null;
    const rank = (u) => dist(u.cell, cell) + (UNITS[u.type].setup ? 2.5 : 0) - (u.hp / u.maxHp) * 0.9;
    const best = fit.sort((a, b) => rank(a) - rank(b) || a.id - b.id)[0];
    this._give(best, { k: 'move', cell });
    return best;
  }

  // Extra steps' worth of cost for entering an occupied cell. People in the way are a delay, not a wall:
  // a unit waits, swaps or steps round them, and never marches across the map to avoid them.
  _crowd(u, v, near) {
    if (v.side !== u.side) return near ? (v.to >= 0 ? 1.5 : 2.6) + Math.min(3, u.wait) : 1.2;
    if (v.stun > 0 || v.type === 'harvester') return 3;
    if (v.to >= 0 || v.order.k === 'move') return 0.7 + (near ? Math.min(3, u.wait * 1.5) : 0);
    return this._isKey(v.cell) || UNITS[v.type].setup ? 2.6 : 1.4;
  }
  // Next cell on the cheapest route to any goal cell, or -1.
  _next(u, isGoal) {
    const L = layerOf(u), occ = this.occ[L];
    const start = u.from;
    const D = this._D || (this._D = new Float64Array(CELLS)); D.fill(Infinity);
    const prev = this._P || (this._P = new Int16Array(CELLS)); prev.fill(-1);
    const done = this._V || (this._V = new Uint8Array(CELLS)); done.fill(0);
    const back = u.last >= 0 && this.s.tick - u.lastT < 30 ? u.last : -1; // no second thoughts for a second and a half
    D[start] = 0;
    for (;;) {
      let c = -1, bd = Infinity;
      for (let i = 0; i < CELLS; i++) if (!done[i] && D[i] < bd) { bd = D[i]; c = i; }
      if (c < 0) return -1;
      done[c] = 1;
      if (c !== start && isGoal(c)) {
        while (prev[c] !== start) c = prev[c];
        return c;
      }
      for (const n of NEIGHBORS[c]) {
        if (done[n] || !this.passable(n, L)) continue;
        let w = 1;
        const o = occ[n];
        if (o && o !== u.id) { const v = this.byId.get(o); if (v) w += this._crowd(u, v, dist(start, n) <= 2); }
        if (c === start && n === back) w += 3;
        // Straight lines look better than zig-zags; break ties toward the board's long axis.
        const nd = D[c] + w + Math.abs(Z[n] - Z[c]) * 0.0007;
        if (nd < D[n]) { D[n] = nd; prev[n] = c; }
      }
    }
  }
  // Route preview for the view: cells from the unit to its destination.
  pathTo(u, cell) {
    const out = [], at = { ...u, from: u.to >= 0 ? u.to : u.from, last: -1, wait: 0 };
    for (let i = 0; i < 24 && at.from !== cell; i++) {
      const n = this._next(at, (c) => c === cell);
      if (n < 0) break;
      out.push(n); at.from = n;
    }
    return out;
  }

  _step(u, isGoal) {
    const occ = this.occ[layerOf(u)];
    const n = this._next(u, isGoal);
    if (n < 0) return false;
    const o = occ[n];
    if (!o || o === u.id) { this._begin(u, n); occ[n] = u.id; return true; }
    const v = this.byId.get(o);
    if (!v || v.side !== u.side || v.to >= 0 || v.stun > 0 || v.type === 'harvester') { u.wait += TICK; return false; }
    // Two allies facing each other trade places, and so does an ally that is only standing about.
    const wantsMine = v.order.k === 'move' && this._next(v, (c) => c === v.order.cell) === u.from;
    const yields = v.order.k === 'idle' ? u.wait > 0.1 : v.order.k === 'attack' && u.wait > 0.6;
    if (!wantsMine && !yields) { u.wait += TICK; return false; }
    // Somebody parked lets us by, then steps back to the hex the player chose for them (a key, cover, a firing spot).
    if (v.order.k === 'idle' && (v.still > 1.5 || v.post === v.cell || this._isKey(v.cell))) { v.post = v.cell; this._give(v, { k: 'move', cell: v.cell }); }
    this._swap(u, v);
    return true;
  }
  _swap(u, v) {
    const occ = this.occ[layerOf(u)], here = u.from, there = v.from;
    this._begin(v, here); this._begin(u, there);
    occ[here] = v.id; occ[there] = u.id;
  }
  _begin(u, n) {
    u.last = u.from; u.lastT = this.s.tick;
    u.to = n; u.p = 0; u.wait = 0; u.still = 0;
    u.face = Math.atan2(Z[n] - Z[u.from], X[n] - X[u.from]);
  }

  // ---------- main loop ----------
  step() {
    const s = this.s;
    if (s.over) return;
    s.tick++;
    for (const side of [0, 1]) if (s.ai[side]) aiUpdate(this, side, s.ai[side], s.aiMem[side]);
    this._economy();
    this._zones();
    for (const u of s.units) this._moveUnit(u);
    for (const u of s.units) this._fightUnit(u);
    this._baseGuns();
    this._hits();
    this._keys();
    this._crates();
    this._reap();
    this._silo();
  }
  // Convenience for tests and tools.
  run(seconds) { for (let i = 0; i < seconds / TICK && !this.s.over; i++) this.step(); return this; }

  _economy() {
    for (const side of [0, 1]) {
      const sd = this.s.sides[side];
      sd.credits = Math.min(RULES.creditCap, sd.credits + this.incomeRate(side) * TICK);
      sd.abilityCd = Math.max(0, sd.abilityCd - TICK);
      sd.overdrive = Math.max(0, sd.overdrive - TICK);
      for (const k in sd.cd) sd.cd[k] = Math.max(0, sd.cd[k] - TICK);
      for (const k in sd.building) if (sd.building[k] > 0) {
        sd.building[k] = Math.max(0, sd.building[k] - TICK);
        sd.structures[k] = Math.max(0.001, Math.min(0.999, 1 - sd.building[k] / STRUCTURES[k].time));
        if (sd.building[k] === 0) { sd.structures[k] = 1; this.emit('built', { side, structure: k }); }
      }
      if (sd.queue) {
        const { unit, to } = sd.queue;
        const from = UNITS[unit].from;
        if (from && sd.structures[from] === 0) { // queue the building the card needs first
          this.issue(side, { t: 'build', structure: from });
        } else if (!this.deployBlock(side, unit)) {
          const r = this.issue(side, { t: 'deploy', unit, to: to >= 0 ? to : undefined });
          if (r.ok) { sd.queue = null; this.emit('dequeued', { side, unit, id: r.id }); }
        }
      }
    }
  }

  speedMul(u) { return this.s.sides[u.side].overdrive > 0 ? COMMANDERS.drey.speed : 1; }

  _moveUnit(u) {
    if (u.hp <= 0) return;
    if (u.stun > 0) { u.stun = Math.max(0, u.stun - TICK); return; }
    const d = UNITS[u.type];
    if (u.to >= 0) {
      u.p += (TICK / d.move) * this.speedMul(u);
      if (u.p >= 0.5 && u.cell !== u.to) u.cell = u.to;
      if (u.p < 1) return;
      const occ = this.occ[layerOf(u)];
      if (occ[u.from] === u.id) occ[u.from] = 0;
      const extra = u.p - 1;
      u.from = u.cell = u.to; u.to = -1; u.p = 0;
      if (!this._advance(u)) { u.still = 0; return; }
      u.p = Math.min(0.4, extra); // carry leftover movement so long walks keep an even pace
      return;
    }
    if (!this._advance(u)) u.still += TICK;
  }
  // Take the next step the unit's order calls for. True if a step began.
  _advance(u) {
    const o = u.order, d = UNITS[u.type];
    if (o.k === 'move' || o.k === 'harvest') {
      if (u.from === o.cell) {
        if (o.k === 'move') { u.order = { k: 'idle' }; this.emit('arrive', { id: u.id, side: u.side }); }
        else if (!u.working) { u.working = true; this.emit('harvest', { id: u.id, side: u.side }); }
        return false;
      }
      const L = layerOf(u), occId = this.occ[L][o.cell];
      const v = o.k === 'move' && occId && occId !== u.id ? this.byId.get(occId) : null;
      if (v && v.to < 0) {
        const beside = dist(u.from, o.cell) <= 1;
        if (v.side !== u.side) { // fight it for the hex, for a while
          if (!beside) return this._step(u, (c) => dist(c, o.cell) <= 1 && (!this.occ[L][c] || c === o.cell));
          u.wait += TICK;
          if (u.wait > 8) u.order = { k: 'idle' };
          return false;
        }
        if (o.relief) {
          if (beside) {
            if (v.stun > 0) { u.wait += TICK; return false; }
            this._give(v, { k: 'idle' }); this._swap(u, v);
            this.emit('relieve', { id: u.id, side: u.side, old: v.id, cell: o.cell });
            return true;
          }
        } else if (v.order.k !== 'move') { // somebody is standing there: settle for alongside
          if (beside) { u.order = { k: 'idle' }; return false; }
          return this._step(u, (c) => dist(c, o.cell) <= 1 && (!this.occ[L][c] || c === o.cell));
        }
      }
      return this._step(u, (c) => c === o.cell);
    }
    if (o.k === 'attack') {
      const base = o.id === 'base';
      const v = base ? null : this.byId.get(o.id);
      if (!base && (!v || v.hp <= 0)) { u.order = { k: 'idle' }; return false; }
      if (o.take >= 0 && v.cell !== o.take) { // it ran. The key was the point, so one of the squad takes it.
        const squad = this.s.units.filter((w) => w.side === u.side && w.order.k === 'attack' && w.order.id === o.id && w.order.take === o.take);
        const sent = this._takeKey(squad, o.take);
        for (const w of squad) if (w !== sent) w.order = { k: 'attack', id: o.id };
        if (sent === u) return this._advance(u);
      }
      const cell = base ? this.map.bases[1 - u.side] : v.cell;
      const dd = dist(u.from, cell);
      if (dd <= d.range && dd >= d.minRange) return false;
      const L = layerOf(u);
      return this._step(u, (c) => {
        const q = dist(c, cell);
        return q <= d.range && q >= Math.min(d.minRange, d.range) && (!this.occ[L][c] || this.occ[L][c] === u.id);
      });
    }
    return false;
  }

  // Damage one shot from u would do to v, before the shot is spent.
  damage(u, v) {
    const d = UNITS[u.type];
    let m = d.dmg * versus(u.type, v.type) * this.s.sides[u.side].mods.dmg * (1 + RULES.rankDmg * u.rank);
    return m * this.armor(v);
  }
  armor(v) {
    let m = 1;
    if (UNITS[v.type].cls === 'inf' && this.map.terrain[v.cell] === '+') m *= RULES.cover;
    if (v.type !== 'aegis') for (const w of this.s.units) {
      if (w.type === 'aegis' && w.side === v.side && w.hp > 0 && w.stun <= 0 && dist(w.cell, v.cell) <= UNITS.aegis.aura) { m *= RULES.aegis; break; }
    }
    return m;
  }
  _pick(u) {
    let best = null, bs = -Infinity;
    for (const v of this.s.units) {
      if (v.side === u.side || v.hp <= 0) continue;
      const m = versus(u.type, v.type);
      if (!m || !this.inRange(u, v.cell)) continue;
      const sc = m + (1 - v.hp / v.maxHp) * 0.45 + (v.id === u.target ? 0.3 : 0) - dist(u.cell, v.cell) * 0.04 - (UNITS[v.type].civilian ? 0.35 : 0);
      if (sc > bs) { bs = sc; best = v; }
    }
    return best;
  }
  _fightUnit(u) {
    if (u.hp <= 0 || u.stun > 0) return;
    const d = UNITS[u.type], sd = this.s.sides[u.side];
    // Mend beside your own base once out of the fight.
    if (u.hp < u.maxHp && this.time - u.hitT > RULES.baseHeal.calm && dist(u.cell, this.map.bases[u.side]) <= RULES.baseHeal.range) {
      u.hp = Math.min(u.maxHp, u.hp + u.maxHp * RULES.baseHeal.rate * TICK);
    }
    if (u.cd > 0) u.cd -= TICK * (sd.overdrive > 0 ? COMMANDERS.drey.fire : 1);
    if (d.heal) {
      if (u.cd > 0) return;
      let best = null;
      for (const v of this.s.units) {
        if (v.side !== u.side || v === u || v.hp >= v.maxHp || v.hp <= 0 || dist(u.cell, v.cell) > d.range) continue;
        if (!best || v.hp / v.maxHp < best.hp / best.maxHp) best = v;
      }
      u.target = best ? best.id : 0;
      if (best) {
        best.hp = Math.min(best.maxHp, best.hp + d.heal); u.cd = d.reload;
        this.emit('heal', { id: u.id, target: best.id, side: u.side });
      }
      return;
    }
    if (!d.dmg) return;
    if (d.setup && (u.to >= 0 || u.still < d.setup)) { u.target = 0; return; }
    let v = null, base = false;
    if (u.order.k === 'attack') {
      if (u.order.id === 'base') { // whoever shoots back comes first, then the building
        v = this._pick(u);
        if ((!v || UNITS[v.type].civilian) && this.inRange(u, this.map.bases[1 - u.side])) { v = null; base = true; }
      }
      else { const t = this.byId.get(u.order.id); if (t && t.hp > 0 && this.inRange(u, t.cell)) v = t; }
    }
    if (!v && !base) v = this._pick(u);
    if (!v && !base && d.vs.base && this.inRange(u, this.map.bases[1 - u.side])) base = true;
    u.target = v ? v.id : base ? -1 : 0;
    if (u.cd > 0 || (!v && !base)) return;
    u.cd += d.reload; if (u.cd < d.reload * 0.5) u.cd = d.reload;
    const at = base ? this.map.bases[1 - u.side] : v.cell;
    const time = d.shotTime * (d.shot === 'rocket' || d.shot === 'arty' ? Math.max(1, dist(u.cell, at) * 0.6) : 1);
    this.s.hits.push({ t: time, src: u.id, side: u.side, type: u.type, rank: u.rank, target: v ? v.id : -1, cell: at });
    this.emit('fire', { id: u.id, side: u.side, unit: u.type, shot: d.shot, from: u.cell, target: v ? v.id : -1, cell: at, time });
  }
  _baseGuns() {
    const g = RULES.baseGun;
    for (const side of [0, 1]) {
      const sd = this.s.sides[side], b = this.map.bases[side];
      if (sd.gunCd > 0) sd.gunCd -= TICK;
      let best = null;
      for (const v of this.s.units) {
        if (v.side === side || v.hp <= 0 || dist(v.cell, b) > g.range) continue;
        if (!best || (v.id === sd.gunTarget ? -1 : dist(v.cell, b)) < (best.id === sd.gunTarget ? -1 : dist(best.cell, b))) best = v;
      }
      sd.gunTarget = best ? best.id : 0;
      if (best && sd.gunCd <= 0) {
        sd.gunCd = g.reload;
        this.s.hits.push({ t: 0.08, src: 0, side, type: null, rank: 0, target: best.id, cell: best.cell });
        this.emit('gun', { side, target: best.id, cell: best.cell });
      }
    }
  }
  _hits() {
    const s = this.s;
    if (!s.hits.length) return;
    const keep = [];
    for (const h of s.hits) {
      h.t -= TICK;
      if (h.t > 1e-9) { keep.push(h); continue; }
      const d = h.type ? UNITS[h.type] : null;
      const mul = d ? s.sides[h.side].mods.dmg * (1 + RULES.rankDmg * h.rank) : 1;
      if (h.target === -1) { this.hurtBase(1 - h.side, d.dmg * d.vs.base * mul, h.side, 'units'); }
      else {
        const v = this.byId.get(h.target);
        // Shells land where they were aimed; anything else tracks its target.
        const cell = d && d.shot === 'arty' ? h.cell : v ? v.cell : h.cell;
        if (v && v.hp > 0 && (!d || d.shot !== 'arty' || v.cell === h.cell)) {
          this.hurt(v, d ? d.dmg * versus(h.type, v.type) * mul : RULES.baseGun.dmg, h.side, h.src, h.type || 'base');
        }
        if (d && d.splash) for (const w of s.units) {
          if (w.side === h.side || w.hp <= 0 || (v && w.id === v.id && v.cell === h.cell) || dist(w.cell, cell) > 1) continue;
          if (d.shot !== 'arty' && v && w.id === v.id) continue;
          this.hurt(w, d.dmg * versus(h.type, w.type) * mul * d.splash, h.side, h.src, h.type);
        }
        h.cell = cell;
      }
      this.emit('hit', { side: h.side, unit: h.type, shot: d ? d.shot : 'bullet', target: h.target, cell: h.cell });
    }
    s.hits = keep;
  }
  // how: what did it, for the after-match report: a unit type, 'base', or an ability.
  hurt(v, raw, bySide, srcId, how = 'base') {
    if (v.hp <= 0 || raw <= 0) return;
    const dmg = raw * this.armor(v);
    v.hp -= dmg; v.hitT = this.time;
    if (v.hp > 0) return;
    v.hp = 0;
    const cost = UNITS[v.type].cost, sd = this.s.sides[bySide];
    sd.stats.killed++; sd.stats.killValue += cost;
    this.s.sides[v.side].stats.lostValue += cost;
    if (v.type === 'harvester') this.s.sides[v.side].stats.harvestersLost++; else this.s.sides[v.side].stats.lost++;
    if (v.type !== 'harvester') { const lostTo = this.s.sides[v.side].stats.lostTo; lostTo[how] = (lostTo[how] || 0) + 1; }
    const u = srcId ? this.byId.get(srcId) : null;
    if (u && u.hp > 0) {
      u.xp += cost;
      while (u.rank < 2 && u.xp >= RULES.rank[u.rank]) {
        u.rank++;
        const grown = UNITS[u.type].hp * sd.mods.hp * RULES.rankHp;
        u.maxHp = Math.round(u.maxHp + grown);
        u.hp = Math.min(u.maxHp, u.hp + u.maxHp * RULES.rankHeal);
        this.emit('promote', { id: u.id, side: u.side, rank: u.rank });
      }
    }
    const bounty = v.type === 'harvester' ? RULES.harvester.bounty : 0;
    if (bounty) sd.credits = Math.min(RULES.creditCap, sd.credits + bounty);
    this.emit('death', { id: v.id, side: v.side, unit: v.type, cell: v.cell, by: srcId || 0, bounty });
  }
  hurtBase(side, dmg, bySide, how) {
    const sd = this.s.sides[side];
    if (sd.baseHp <= 0) return;
    const real = Math.min(sd.baseHp, dmg);
    sd.baseHp -= real; sd.baseHit = this.time;
    this.s.sides[bySide].stats.baseDmg += real;
    if (how !== 'units') this.emit('impact', { side, dmg: real });
    if (sd.baseHp <= 0.5 && !this.s.over) {
      sd.baseHp = 0;
      this.s.over = { winner: 1 - side, reason: how, time: this.time };
      this.emit('over', { winner: 1 - side, reason: how });
    }
  }
  _zones() {
    const s = this.s;
    if (!s.zones.length) return;
    for (const z of s.zones) {
      z.t -= TICK;
      const c = Object.values(COMMANDERS).find((q) => q.ability === z.k);
      if (z.k === 'repair') {
        for (const u of s.units) if (u.side === z.side && u.hp > 0 && dist(u.cell, z.cell) <= c.radius) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * c.rate * TICK);
      } else if (z.t <= 0) {
        if (z.k === 'lance') {
          for (const u of s.units) if (u.side !== z.side && u.hp > 0 && dist(u.cell, z.cell) <= c.radius) this.hurt(u, u.cell === z.cell ? c.dmg : c.edge, z.side, 0, 'lance');
        } else if (z.k === 'emp') {
          for (const u of s.units) if (u.side !== z.side && u.hp > 0 && dist(u.cell, z.cell) <= c.radius) u.stun = Math.max(u.stun, UNITS[u.type].cls === 'inf' ? c.stunInf : c.stun);
        } else if (z.k === 'pod') {
          for (const u of s.units) if (u.side !== z.side && u.hp > 0 && layerOf(u) === GROUND && dist(u.cell, z.cell) <= 1) this.hurt(u, c.dmg, z.side, 0, 'pod');
          const cell = WITHIN[2][z.cell].find((q) => this.free(q));
          if (cell != null) this._spawn(z.side, 'rifle', cell, 1);
        }
        this.emit('strike', { side: z.side, ability: z.k, cell: z.cell });
      }
    }
    s.zones = s.zones.filter((z) => z.t > 0);
  }
  _keys() {
    for (const k of this.s.keys) {
      if (k.jam > 0) { k.jam = Math.max(0, k.jam - TICK); if (k.jam > 0) { k.turn = 0; k.turner = -1; continue; } this.emit('unjam', { cell: k.cell }); }
      const u = this.byId.get(this.occ[GROUND][k.cell]);
      const on = u && u.hp > 0 && u.stun <= 0 && u.cell === k.cell && u.type !== 'harvester' && u.side !== k.owner;
      if (on) {
        if (k.turner !== u.side) { k.turner = u.side; k.turn = 0; }
        k.turn += TICK / (UNITS[u.type].turn ?? RULES.turnTime);
        if (k.turn >= 1) {
          k.owner = u.side; k.turn = 0; k.turner = -1;
          this.s.sides[u.side].stats.keysTurned++;
          this._noteKeys();
          this.emit('key', { cell: k.cell, side: u.side, id: u.id });
        }
      } else if (k.turn > 0) { k.turn = Math.max(0, k.turn - TICK * 2); if (!k.turn) k.turner = -1; }
    }
  }
  _crates() {
    const c = this.s.crate, spots = this.map.crates;
    if (!spots.length) return;
    if (c.cell < 0) {
      c.t -= TICK;
      if (c.t <= 0) { c.cell = spots[Math.floor(this.rand() * spots.length)]; this.emit('crate', { cell: c.cell }); }
      return;
    }
    const u = this.byId.get(this.occ[GROUND][c.cell]);
    if (u && u.hp > 0 && u.cell === c.cell && u.type !== 'harvester') {
      const sd = this.s.sides[u.side];
      sd.credits = Math.min(RULES.creditCap, sd.credits + RULES.crate.credits);
      this.emit('pickup', { cell: c.cell, side: u.side, id: u.id, credits: RULES.crate.credits });
      c.cell = -1; c.t = RULES.crate.every; c.n++;
    }
  }
  _reap() {
    const s = this.s;
    const dead = s.units.filter((u) => u.hp <= 0);
    if (!dead.length) return;
    for (const u of dead) { this._vacate(u); this.byId.delete(u.id); }
    s.units = s.units.filter((u) => u.hp > 0);
    for (const v of dead) {
      const squad = s.units.filter((u) => u.side !== v.side && u.order.k === 'attack' && u.order.id === v.id && u.order.take >= 0);
      if (squad.length) this._takeKey(squad, squad[0].order.take);
    }
  }
  _silo() {
    const s = this.s, q = s.silo;
    if (s.over) return;
    if (q.phase === 'flight') {
      q.t -= TICK;
      if (q.t <= 0) {
        const hit = 1 - q.by;
        this.s.sides[q.by].stats.missiles++;
        this._note('hit', hit);
        this.hurtBase(hit, this.rule('missileDmg'), q.by, 'missile');
        q.phase = 'count'; q.by = -1;
        // The reload is never quite the same length twice. Both consoles show it from the first second.
        const spread = this.rule('nextSpread');
        q.t = q.total = Math.round((this.rule('nextTimer') + (this.rand() * 2 - 1) * spread) * (this.time > RULES.suddenDeath ? 0.5 : 1));
        if (s.over) return;
        this.emit('reload', { t: q.t });
        // The side that was hit opens its reserves: money and a charged commander power to answer with.
        // It tells how much that came to: a full purse takes nothing, a ready power gains nothing.
        const sd = s.sides[hit], reserves = this.rule('reserves');
        if (reserves) {
          const had = Math.floor(sd.credits), power = sd.abilityCd > 0;
          sd.credits = Math.min(RULES.creditCap, sd.credits + reserves); sd.abilityCd = 0;
          const credits = Math.floor(sd.credits) - had;
          if (credits || power) this.emit('reserves', { side: hit, credits, power });
        }
      }
      return;
    }
    const before = q.t;
    q.t = Math.max(0, q.t - TICK);
    if (q.phase === 'count') for (const m of [10, 5, 4, 3, 2, 1]) if (before > m && q.t <= m) this.emit('countdown', { n: m, leader: this.leader() });
    if (q.t > 0) return;
    const by = this.leader();
    if (by < 0) {
      if (q.phase !== 'deadlock') { q.phase = 'deadlock'; this.emit('deadlock', {}); }
      return;
    }
    q.phase = 'flight'; q.by = by; q.n++; q.t = this.rule('flight');
    this._note('launch', by);
    this.emit('launch', { by, n: q.n });
  }
}
