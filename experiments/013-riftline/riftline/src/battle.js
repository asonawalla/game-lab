import {
  STEP,
  UNIT,
  BASE,
  CAP,
  LIMIT,
  MAX_SUPPLY,
  SALVAGE,
  LOCK_TIME,
  POWERS,
  MAPS,
  ORIGINAL_MAPS,
  mirror,
  HEX,
  ADJ,
  CELLS,
  DIST,
} from './rules.js';

const EPS = 1e-6;
const EMPTY = -1;
const legacyOrder = ADJ.map((row) => row.slice().reverse());
const otherSide = ADJ.map((row, id) => ADJ[mirror(id)].map(mirror));
export const effectiveCell = (u) => (u.next >= 0 && u.progress >= 0.5 ? u.next : u.cell);

function initSide(config) {
  return {
    supply: config.mod === 3 ? 120 : 70,
    ready: 0,
    support: config.mod === 5 ? 6 : 12,
    stats: {
      used: [0, 0, 0, 0, 0, 0],
      spent: 0,
      kills: 0,
      losses: 0,
      ore: 0,
      triple: false,
      maxPower: 0,
      powers: 0,
      steals: 0,
      leadTime: 0,
    },
  };
}

// Check a persisted game before it reaches the renderer or fixed-step loop.
// A malformed clock, pending ability or reservation can otherwise stall play.
const pair = (value) => Array.isArray(value) && value.length === 2;
const count = (value) => Number.isSafeInteger(value) && value >= 0;
const team = (value) => value === 0 || value === 1;
const owner = (value) => value === EMPTY || team(value);
const hex = (value) => Number.isInteger(value) && !!HEX[value];
const time = (value) => Number.isFinite(value) && value >= 0;
function validSide(s) {
  const stats = s?.stats;
  return (
    stats &&
    time(s.supply) &&
    s.supply <= MAX_SUPPLY + EPS &&
    time(s.ready) &&
    time(s.support) &&
    Array.isArray(stats.used) &&
    stats.used.length === UNIT.length &&
    stats.used.every(count) &&
    typeof stats.triple === 'boolean' &&
    time(stats.leadTime) &&
    ['kills', 'losses', 'spent', 'ore', 'maxPower', 'powers', 'steals'].every((k) => count(stats[k]))
  );
}
function validSnapshot(g) {
  return (
    g.started === true &&
    g.winner === EMPTY &&
    typeof g.overtime === 'boolean' &&
    count(g.tick) &&
    g.time === g.tick * STEP &&
    count(g.nextId) &&
    g.nextId > 0 &&
    owner(g.leader) &&
    owner(g.lastLead) &&
    time(g.reload) &&
    time(g.charge) &&
    g.charge <= 1 &&
    g.chargeTime === (g.config.mod === 2 ? 14 : 21) &&
    time(g.lock) &&
    g.lock <= LOCK_TIME + EPS &&
    pair(g.hits) &&
    g.hits.every(team) &&
    (!g.shot || (team(g.shot.team) && time(g.shot.at) && g.shot.at <= g.time + 1.35 + EPS)) &&
    pair(g.sides) &&
    g.sides.every(validSide) &&
    Array.isArray(g.units) &&
    g.units.length <= CAP * 2 &&
    Array.isArray(g.zones) &&
    g.zones.length === g.map.zones.length &&
    g.zones.every((z) => owner(z.owner) && pair(z.count) && z.count.every(count)) &&
    Array.isArray(g.crystals) &&
    g.crystals.length === g.map.crystals.length &&
    g.crystals.every((c, i) => c.cell === g.map.crystals[i] && time(c.at)) &&
    Array.isArray(g.powers) &&
    g.powers.length <= 2 &&
    g.powers.every((e) => team(e.team) && hex(e.cell) && time(e.at) && e.kind === g.config.power)
  );
}

function computeRoutes(map, air) {
  const all = [];
  for (const origin of CELLS) {
    const row = (all[origin] = new Uint8Array(70).fill(99));
    const queue = [origin];
    row[origin] = 0;
    for (let i = 0; i < queue.length; ++i) {
      const c = queue[i];
      for (const n of ADJ[c]) {
        if (row[n] !== 99 || map.terrain[n] > (air ? 1 : 0)) continue;
        row[n] = row[c] + 1;
        queue.push(n);
      }
    }
  }
  return all;
}
const ROUTES = new WeakMap();
function routes(map) {
  if (!ROUTES.has(map)) ROUTES.set(map, [computeRoutes(map, false), computeRoutes(map, true)]);
  return ROUTES.get(map);
}
export const incomeAt = (t) => (t < 35 ? 3.5 : t < 75 ? 4.5 : t < 120 ? 5.5 : 7);

// Logic runs in fixed 50 ms steps. Movement and ability windups occupy real time.
// The view receives transient events and never writes to positions, health, or the clock.
export class Battle {
  constructor(config, emit = null, edition = 2) {
    this.config = { ...config };
    this.edition = edition;
    this.map = (edition === 1 ? ORIGINAL_MAPS : MAPS)[config.map];
    this.routes = routes(this.map);
    this.emit = emit;
    this.tick = 0;
    this.time = 0;
    this.sides = [initSide(config), initSide(config)];
    this.nextId = 1;
    this.units = [];
    this.block = Array(70).fill(null); // both occupied hexes and in-flight reservations
    this.zones = this.map.zones.map(() => ({ owner: EMPTY, count: [0, 0] }));
    this.hits = [0, 0]; // strikes scored by each side
    this.crystals = this.map.crystals.map((cell) => ({ cell, at: 0 }));
    this.powers = [];
    this.leader = EMPTY;
    this.lastLead = EMPTY;
    this.charge = 0;
    this.lock = 0;
    this.shot = null;
    this.reload = 0;
    this.winner = EMPTY;
    this.overtime = false;
    this.finish = '';
    this.started = false;
    this.chargeTime = config.mod === 2 ? 14 : 21;
  }

  get costMod() {
    return this.config.mod === 5 ? 0.5 : 1;
  }
  get income() {
    return incomeAt(this.time);
  }
  // Mining equipment runs on its own. Occupying an opposing crystal bed
  // interrupts the truck's contribution until the raider is driven off.
  mineBlocked(team) {
    if (this.edition === 1) return false;
    const cell = this.map.crystals[team];
    const raider = this.block[cell];
    return !!raider && raider.team !== team && effectiveCell(raider) === cell;
  }
  incomeFor(team) {
    return this.income - (this.mineBlocked(team) ? 1.5 : 0);
  }
  neighbors(team) {
    return team === 0 ? ADJ : this.edition === 1 ? legacyOrder : otherSide;
  }
  get ability() {
    return POWERS[this.config.power];
  }
  get full() {
    return this.charge >= 1;
  }
  get winnerPending() {
    return !!this.shot && (this.hits[this.shot.team] === 1 || this.time >= LIMIT);
  }
  occupied(id) {
    return this.block[id] || null;
  }
  actor(id) {
    return this.units.find((u) => u.id === id);
  }
  count(team) {
    let count = 0;
    for (const u of this.units) if (u.team === team) ++count;
    return count;
  }
  passable(type, id) {
    return !!HEX[id] && this.map.terrain[id] <= (UNIT[type].type === 2 ? 1 : 0);
  }
  distance(type, a, b) {
    return this.routes[UNIT[type].type === 2 ? 1 : 0][a][b];
  }
  allowed(type) {
    return Number.isInteger(type) && !!UNIT[type] && !(this.config.mod === 4 && type === 4);
  }

  canDeploy(team, type) {
    if (this.winner >= 0 || this.winnerPending || !this.sides[team] || !this.allowed(type))
      return 'Unavailable';
    const side = this.sides[team];
    if (this.count(team) >= CAP) return 'Unit limit reached';
    if (side.ready > this.time + EPS) return 'Factory recharging';
    if (side.supply + EPS < UNIT[type].cost)
      return 'Need ' + Math.ceil(UNIT[type].cost - side.supply - EPS) + ' more supply';
    if (ADJ[BASE[team]].every((k) => this.block[k])) return 'Move units away from base';
    return '';
  }

  // If a friendly occupies a tapped relay hex, reinforce an open hex on the same relay.
  destination(team, type, id, self = null) {
    if (!this.passable(type, id)) return EMPTY;
    const on = this.block[id],
      z = this.map.zoneAt[id];
    if (!on || on === self || on.team !== team || z === EMPTY) return id;
    let alternative = EMPTY,
      best = Infinity;
    for (const k of this.map.zones[z]) {
      if (!this.block[k] || this.block[k] === self) {
        const score = DIST[id][k] + DIST[self?.cell ?? BASE[team]][k] * 0.3;
        if (score < best) {
          best = score;
          alternative = k;
        }
      }
    }
    return alternative;
  }

  deploy(team, type, id, targetId = 0) {
    if (this.canDeploy(team, type)) return null;
    const target = this.actor(targetId);
    if (target && target.team === team) return null;
    let dest = target ? effectiveCell(target) : this.destination(team, type, id);
    if (dest === EMPTY || !HEX[dest]) return null;
    let start = EMPTY,
      best = Infinity;
    for (const n of this.neighbors(team)[BASE[team]]) {
      if (this.block[n] || !this.passable(type, n)) continue;
      const dist = this.distance(type, n, dest) * 10 + DIST[n][dest];
      if (dist < best) {
        best = dist;
        start = n;
      }
    }
    if (start === EMPTY) return null;
    const now = this.time,
      side = this.sides[team],
      spec = UNIT[type];
    side.supply = Math.max(0, side.supply - spec.cost);
    side.stats.spent += spec.cost;
    side.stats.used[type]++;
    side.ready = now + 1.35 + 0.48 * this.count(team);
    this.started = true;
    const u = {
      id: this.nextId++,
      team,
      type,
      hp: spec.hp,
      cell: start,
      next: EMPTY,
      previous: EMPTY,
      turnUntil: 0,
      progress: 0,
      goal: dest,
      focus: target ? targetId : 0,
      born: now,
      orderAt: now,
      boost: 0,
      cool: now + 0.38,
      walkAt: now + 0.17,
      lastShot: -10,
      lastHit: -10,
      aim: EMPTY,
    };
    this.units.push(u);
    this.block[start] = u;
    this.emit?.('deploy', { unit: u });
    return u;
  }

  order(team, id, dest, targetId = 0) {
    const u = this.actor(id);
    if (!u || u.team !== team || this.winner >= 0 || this.winnerPending) return false;
    const target = this.actor(targetId);
    if (target && target.team === team) return false;
    const k = target ? effectiveCell(target) : this.destination(team, u.type, dest, u);
    if (k === EMPTY || !HEX[k]) return false;
    u.goal = k;
    u.focus = target ? targetId : 0;
    u.orderAt = this.time;
    u.previous = EMPTY;
    u.turnUntil = 0;
    if (u.next === EMPTY) u.walkAt = Math.min(u.walkAt, this.time);
    return true;
  }

  // Both armies use the same telegraphs and cooldowns.
  cast(team, cell) {
    const side = this.sides[team],
      ability = this.ability;
    if (
      !side ||
      !HEX[cell] ||
      this.map.terrain[cell] === 2 ||
      !this.started ||
      this.winner >= 0 ||
      this.winnerPending ||
      side.support > this.time + EPS
    )
      return false;
    if (!ability.target && !this.units.some((u) => u.team === team && DIST[cell][effectiveCell(u)] <= 1))
      return false;
    side.support = this.time + ability.cooldown * this.costMod;
    side.stats.powers++;
    const effect = { team, cell, at: this.time + ability.delay, kind: this.config.power };
    this.powers.push(effect);
    this.emit?.('prepare', effect);
    return true;
  }

  resolvePowers() {
    for (let i = this.powers.length - 1; i >= 0; --i) {
      const e = this.powers[i];
      if (e.at > this.time + EPS) continue;
      this.powers.splice(i, 1);
      let affected = 0;
      for (const u of this.units) {
        if ((e.kind === 0) === (u.team === e.team)) continue;
        const d = DIST[effectiveCell(u)][e.cell];
        if (d > 1) continue;
        affected++;
        if (e.kind === 0) this.damage(u, d === 0 ? 65 : 38);
        if (e.kind === 1) u.hp = Math.min(UNIT[u.type].hp, u.hp + 64);
        if (e.kind === 2) u.boost = this.time + 7;
      }
      const stats = this.sides[e.team].stats;
      stats.maxPower = Math.max(stats.maxPower, affected);
      this.emit?.('power', e);
    }
  }

  // A route is computed against the current occupancy map. Mixing a static
  // shortest path with a dynamic detour can undo the detour on the next step.
  path(u, dest, avoid = EMPTY) {
    const map = this.map,
      air = UNIT[u.type].type === 2;
    const steps = this.routes[air ? 1 : 0][dest];
    if (dest === u.cell) return EMPTY;
    const approach = !!this.block[dest] || !this.passable(u.type, dest);
    if (approach && DIST[u.cell][dest] === 1) return EMPTY;
    const frontier = [u.cell],
      first = new Int8Array(70).fill(-1);
    let best = u.cell;
    first[u.cell] = u.cell;
    // Break equivalent route ties in favor of moving directly toward the order.
    const bias = (n) => steps[n] * 10 + DIST[n][dest] + Math.abs(HEX[n].y - HEX[dest].y) * 0.05;
    const neighbors = this.neighbors(u.team);
    const initial = neighbors[u.cell].slice().sort((a, b) => bias(a) - bias(b));
    for (let p = 0; p < frontier.length; p++) {
      const node = frontier[p];
      for (const n of p === 0 ? initial : neighbors[node]) {
        if (n === avoid || first[n] !== EMPTY || this.block[n] || map.terrain[n] > (air ? 1 : 0)) continue;
        first[n] = node === u.cell ? n : first[node];
        if (n === dest || (approach && DIST[n][dest] === 1)) return first[n];
        if (steps[n] < steps[best]) best = n;
        frontier.push(n);
      }
    }
    // If surrounded, close in on the nearest reachable flank and engage there.
    return best === u.cell ? EMPTY : first[best];
  }

  collect(u) {
    for (const crystal of this.crystals) {
      if (crystal.cell !== u.cell || this.time + EPS < crystal.at) continue;
      crystal.at = this.time + (this.config.mod === 1 ? 12 : 24);
      const side = this.sides[u.team],
        value = this.config.mod === 1 ? 45 : 25;
      side.stats.ore++;
      side.supply = Math.min(MAX_SUPPLY, side.supply + value);
      this.emit?.('ore', { cell: u.cell, team: u.team, value });
    }
  }

  move(u) {
    if (u.next !== EMPTY) {
      u.progress += UNIT[u.type].speed * STEP * (u.boost > this.time ? 1.7 : 1);
      if (u.progress < 1 - EPS) return;
      this.block[u.cell] = null;
      u.cell = u.next;
      u.next = EMPTY;
      u.progress = 0;
    }
    this.collect(u);
    if (u.walkAt > this.time + EPS) return;
    const spec = UNIT[u.type];
    if (u.focus) {
      const target = this.actor(u.focus);
      if (target) {
        // Each moving unit has already reserved its next hex. Intercept there
        // instead of chasing its trailing position around a rock. Hold fire
        // position if the target is in range now or is coming into range.
        u.goal = target.next === EMPTY ? target.cell : target.next;
        if (
          spec.hit[UNIT[target.type].type] &&
          (DIST[u.cell][effectiveCell(target)] <= spec.range || DIST[u.cell][u.goal] <= spec.range)
        )
          return;
      } else {
        u.focus = 0;
      }
    }
    if (u.cell === u.goal) return;
    if (!this.passable(u.type, u.goal) && !u.focus) {
      u.goal = u.cell;
      return;
    }
    const blocker = this.block[u.goal];
    if (blocker && blocker.team === u.team && this.map.zoneAt[u.goal] !== EMPTY) {
      const alt = this.destination(u.team, u.type, u.goal, u);
      if (alt !== EMPTY) u.goal = alt;
      if (u.cell === u.goal) return;
    }
    let next = this.path(u, u.goal);
    // Two changing reservations can keep swapping which route appears
    // shorter. After a U-turn, take an open flank or hold and fire briefly.
    // A fresh player or AI command always overrides the steering history.
    if (next !== EMPTY && next === u.previous && u.turnUntil > this.time && next !== u.goal) {
      next = this.path(u, u.goal, u.previous);
    }
    if (next === EMPTY) {
      u.walkAt = this.time + 0.2;
      return;
    }
    u.turnUntil = next === u.previous ? this.time + 2.4 : 0;
    u.previous = u.cell;
    u.next = next;
    this.block[next] = u;
    u.aim = next;
  }

  damage(target, amount) {
    target.hp -= amount;
    target.lastHit = this.time;
  }
  fight(u) {
    if (u.next !== EMPTY || u.cool > this.time + EPS) return;
    const spec = UNIT[u.type];
    let score = -Infinity,
      enemy = null;
    for (const v of this.units) {
      if (v.team === u.team) continue;
      const k = effectiveCell(v),
        damage = spec.hit[UNIT[v.type].type];
      if (!damage || DIST[u.cell][k] > spec.range) continue;
      const critical = v.hp <= damage ? 28 : 0;
      const priority = v.id === u.focus ? 999 : k === u.goal ? 50 : 0;
      const value = priority + critical + damage + (1 - v.hp / UNIT[v.type].hp) * 18;
      if (value > score) {
        score = value;
        enemy = v;
      }
    }
    if (!enemy) return;
    const dest = effectiveCell(enemy);
    u.cool = this.time + spec.interval / (u.boost > this.time ? 1.7 : 1);
    u.lastShot = this.time;
    u.aim = dest;
    this.damage(enemy, spec.hit[UNIT[enemy.type].type]);
    if (u.type === 5) {
      for (const v of this.units) {
        if (v !== enemy && v.team !== u.team && UNIT[v.type].type !== 2 && DIST[dest][effectiveCell(v)] <= 1)
          this.damage(v, 13);
      }
    }
    this.emit?.('fire', {
      from: u.cell,
      cell: dest,
      team: u.team,
      type: u.type,
      enemy: enemy.id,
      source: u.id,
    });
  }
  removeFallen() {
    for (let i = this.units.length - 1; i >= 0; --i) {
      const u = this.units[i];
      if (u.hp > 0) continue;
      this.sides[u.team].stats.losses++;
      this.sides[1 - u.team].stats.kills++;
      this.block[u.cell] = null;
      if (u.next !== EMPTY) this.block[u.next] = null;
      this.units.splice(i, 1);
      this.emit?.('destroy', { unit: u });
    }
  }

  capture() {
    for (const zone of this.zones) zone.count[0] = zone.count[1] = 0;
    for (const u of this.units) {
      const id = this.map.zoneAt[effectiveCell(u)];
      if (id !== EMPTY) this.zones[id].count[u.team]++;
    }
    let tally = 0;
    for (let z = 0; z < this.zones.length; z++) {
      const zone = this.zones[z],
        d = zone.count[0] - zone.count[1];
      const owner = d === 0 ? EMPTY : d > 0 ? 0 : 1;
      if (owner !== zone.owner) {
        zone.owner = owner;
        this.emit?.('zone', { z, owner });
      }
      tally += Math.sign(d);
    }
    const lead = tally === 0 ? EMPTY : tally > 0 ? 0 : 1;
    if (lead !== EMPTY) {
      const stats = this.sides[lead].stats;
      if (Math.abs(tally) === 3) stats.triple = true;
      stats.leadTime += STEP;
      if (this.lastLead !== EMPTY && lead !== this.lastLead && this.charge >= 0.75 && !this.shot) {
        stats.steals++;
        this.emit?.('steal', { team: lead });
      }
      this.lastLead = lead;
    }
    if (this.leader !== lead) {
      this.leader = lead;
      this.lock = 0;
      this.emit?.('lead', { team: lead });
    }
  }

  end(winner, finish) {
    if (this.winner >= 0) return;
    this.winner = winner;
    this.finish = finish;
    this.emit?.('end', { team: winner, finish });
  }

  cannon() {
    if (this.shot) {
      if (this.time + EPS < this.shot.at) return;
      const team = this.shot.team;
      this.hits[team]++;
      this.shot = null;
      this.reload = this.time + 4;
      let reward = 0;
      if (this.hits[team] === 1) {
        const damaged = this.sides[1 - team];
        reward = Math.min(SALVAGE, MAX_SUPPLY - damaged.supply);
        damaged.supply += reward;
      }
      this.emit?.('impact', { team, reward });
      if (this.hits[team] >= 2) {
        this.end(team, 'cannon');
        return;
      }
      if (this.time < LIMIT) return;
    }
    // The last minute runs at double charge. A clear advantage breaks a time-out.
    if (this.time >= LIMIT) {
      if (!this.overtime) {
        const strikes = this.hits[0] - this.hits[1];
        if (strikes) {
          this.end(strikes > 0 ? 0 : 1, 'hits');
          return;
        }
        const lead = this.sides[0].stats.leadTime - this.sides[1].stats.leadTime;
        if (Math.abs(lead) > EPS) {
          this.end(lead > 0 ? 0 : 1, 'control');
          return;
        }
        this.overtime = true;
      }
      // An exact tie gets a live overtime. The next capture decides it.
      if (this.leader !== EMPTY) this.end(this.leader, 'overtime');
      return;
    }
    if (this.time < this.reload || this.leader === EMPTY) return;
    if (!this.full) {
      this.charge = Math.min(1, this.charge + (STEP * (this.time < 120 ? 1 : 2)) / this.chargeTime);
      if (1 - this.charge < EPS) {
        this.charge = 1;
        this.emit?.('lock', { team: this.leader });
      }
      return;
    }
    this.lock += STEP;
    if (this.lock >= LOCK_TIME - EPS) {
      this.shot = { team: this.leader, at: this.time + 1.35 };
      this.charge = 0;
      this.lock = 0;
      this.emit?.('launch', this.shot);
    }
  }

  step() {
    if (!this.started || this.winner !== EMPTY) return;
    this.time = ++this.tick * STEP;
    if (this.winnerPending) {
      this.cannon();
      return;
    }
    for (let i = 0; i < 2; i++) {
      const side = this.sides[i];
      side.supply = Math.min(MAX_SUPPLY, side.supply + this.incomeFor(i) * STEP);
    }
    if (this.tick === 2400) this.emit?.('double', {});
    this.resolvePowers();
    this.removeFallen();
    // Alternate first mover on reservation ties. Damage in a volley is simultaneous.
    const n = this.units.length;
    for (let i = 0; i < n; i++) this.move(this.units[this.tick % 2 ? n - 1 - i : i]);
    for (const unit of this.units) this.fight(unit);
    // Base perimeter defense prevents indefinite spawn blocking.
    if (this.tick % 20 === 0) {
      for (const u of this.units) {
        const base = BASE[1 - u.team],
          k = effectiveCell(u);
        if (DIST[base][k] !== 1) continue;
        this.damage(u, 24);
        this.emit?.('fire', { from: base, cell: k, team: 1 - u.team, type: 6, enemy: u.id });
      }
    }
    this.removeFallen();
    this.capture();
    this.cannon();
  }

  // Save data deliberately excludes transient particles, caches and derived spatial indexes.
  snapshot() {
    const { map, routes, emit, block, ...state } = this;
    return JSON.parse(JSON.stringify(state));
  }
  static restore(data, emit = null) {
    if (!Object.hasOwn(data, 'edition')) data = { ...data, edition: 1 };
    if (data.edition !== 1 && data.edition !== 2) throw Error('Invalid map edition');
    const battle = new Battle(data.config, emit, data.edition);
    for (const k of Object.keys(battle.snapshot())) {
      if (!Object.hasOwn(data, k)) throw Error('Incomplete match');
      battle[k] = data[k];
    }
    if (!validSnapshot(battle)) throw Error('Invalid match');
    const ids = new Set();
    for (const u of battle.units) {
      // Checkpoints made before the interception update have no steering history.
      u.previous ??= EMPTY;
      u.turnUntil ??= 0;
      if (
        !team(u.team) ||
        battle.count(u.team) > CAP ||
        !battle.allowed(u.type) ||
        !count(u.id) ||
        u.id === 0 ||
        u.id >= battle.nextId ||
        ids.has(u.id) ||
        !hex(u.cell) ||
        !hex(u.goal) ||
        (u.previous !== EMPTY && !hex(u.previous)) ||
        !time(u.turnUntil) ||
        !count(u.focus) ||
        (u.next !== EMPTY && !ADJ[u.cell].includes(u.next)) ||
        (u.aim !== EMPTY && !hex(u.aim)) ||
        !time(u.progress) ||
        u.progress >= 1 ||
        !time(u.hp) ||
        u.hp <= 0 ||
        u.hp > UNIT[u.type].hp ||
        !['born', 'cool', 'walkAt', 'orderAt', 'lastHit', 'lastShot', 'boost'].every((k) =>
          Number.isFinite(u[k]),
        )
      )
        throw Error('Invalid unit');
      ids.add(u.id);
      for (const id of [u.cell, u.next]) {
        if (id === EMPTY) continue;
        if (!battle.passable(u.type, id) || battle.block[id]) throw Error('Invalid occupancy');
        battle.block[id] = u;
      }
    }
    return battle;
  }
}
