import { UNIT, BOTS, DIST, BASE, ADJ, CELLS, CAP } from './rules.js';
import { effectiveCell } from './battle.js';

// Personalities weight purchases, never change costs or stats.
const BIAS = {
  line: [1.42, 1.35, 1.0, 0.9, 0.65, 0.58],
  speed: [1.18, 0.9, 1.65, 0.67, 1.08, 0.45],
  air: [0.9, 1.13, 1.07, 0.7, 1.95, 0.6],
  steel: [0.9, 0.95, 0.76, 1.65, 0.58, 1.6],
  mixed: [1, 1, 1, 1, 1, 1],
};

function matchup(a, b) {
  const us = UNIT[a],
    them = UNIT[b];
  const attack = us.hit[them.type] / us.interval / them.hp;
  const defense = them.hit[us.type] / them.interval / us.hp;
  const ratio = (attack + 0.04) / (defense + 0.04);
  return Math.max(-1.8, Math.min(1.8, Math.log(ratio)));
}

export class Commander {
  constructor(team, rank, style, seed) {
    this.team = team;
    this.rank = rank;
    this.style = style;
    this.seed = seed >>> 0 || 1;
    this.next = BOTS[rank].first;
    this.saving = null;
    this.forTarget = 0;
    this.moves = 0;
    this.focus = this.random() > 0.5 ? 0 : 2;
  }

  random() {
    let n = this.seed;
    n ^= n << 13;
    n ^= n >>> 17;
    n ^= n << 5;
    this.seed = n >>> 0;
    return this.seed / 4294967296;
  }

  // Estimate relay pressure from occupied and reserved tiles, not player inputs.
  assess(g, own, foes) {
    const skill = BOTS[this.rank].skill,
      team = this.team;
    return g.map.zones
      .map((cells, z) => {
        const friends = [],
          enemies = [];
        let incoming = 0;
        for (const u of own) {
          if (cells.includes(effectiveCell(u))) friends.push(u);
          else if (cells.includes(u.goal)) incoming++;
        }
        for (const u of foes) {
          if (cells.includes(effectiveCell(u)) || (u.next >= 0 && cells.includes(u.next))) enemies.push(u);
        }
        const diff = friends.length + incoming - enemies.length;
        let weight = diff === 0 ? 7.7 : diff === -1 ? 6.2 : diff <= -2 ? 3.7 : diff === 1 ? 2.4 : -1;
        if (!enemies.length && !friends.length && !incoming) weight += 1.8;
        if (enemies.length && !friends.length && !incoming) weight += 1.15;
        if (g.leader !== team && g.charge > 0.7 && diff <= 0 && diff >= -1) weight += 2 * skill;
        if (z === this.focus) weight += 0.78;
        if (z === 1) weight += 0.55;
        if (friends.length + incoming >= 3) weight = -10;
        weight += this.random() * (1 + (1 - skill) * 6.5);
        return { z, cells, friends, enemies, incoming, diff, weight };
      })
      .sort((a, b) => b.weight - a.weight);
  }

  destination(g, zone, from, type, u = null) {
    let best = -Infinity,
      cell = -1;
    const skill = BOTS[this.rank].skill;
    const danger = g.powers.find((e) => e.kind === 0 && e.team !== this.team);
    for (const k of zone.cells) {
      const occupant = g.occupied(k);
      if (occupant && occupant !== u && occupant.team === this.team) continue;
      if (!g.passable(type, k)) continue;
      const dist = g.distance(type, from, k);
      let score = -dist * 1.25 + this.random() * (1.7 - skill);
      if (occupant && occupant.team !== this.team) score -= 4.4;
      if (danger && DIST[k][danger.cell] <= 1) score -= 6 * skill;
      if (!occupant && g.units.some((v) => v !== u && v.team === this.team && v.goal === k)) score -= 5;
      for (const v of zone.enemies) {
        const d = DIST[k][effectiveCell(v)];
        if (d === 0) continue;
        const edge = matchup(type, v.type);
        if (d <= UNIT[type].range) score += skill * (1.8 + edge * 1.9);
        if (d > 1 && edge < -0.55) score += skill * 1.4;
      }
      if (score > best) {
        best = score;
        cell = k;
      }
    }
    return cell;
  }

  purchase(g, own, foes, zone) {
    const skill = BOTS[this.rank].skill,
      team = this.team,
      side = g.sides[team];
    let best = -Infinity,
      choice = 0;
    const urgent = g.charge > 0.74 && g.leader !== team;
    const air = foes.filter((v) => v.type === 4).length;
    for (let t = 0; t < UNIT.length; t++) {
      if (!g.allowed(t)) continue;
      const spec = UNIT[t],
        wait = Math.max(0, spec.cost - side.supply) / g.incomeFor(team);
      const duplicates = own.filter((u) => u.type === t).length;
      let value = Math.log(BIAS[this.style][t]) * 2.35;
      value += (spec.cost >= 50 ? 0.65 : 0.1) - Math.max(0, (spec.cost - 55) / 55);
      value -= wait * (urgent ? 0.5 : 0.087);
      if (!zone.enemies.length) value += Math.min(2.2, spec.speed) * 0.65;
      if (!own.length) value -= wait * 0.18;
      if (urgent) value += spec.speed * skill * 1.2;
      if (!foes.length && t === 1) value -= 1.3;
      if (!foes.length && t === 5) value -= 1;
      if (own.length >= 3 && spec.cost >= 50) value += 1.5;
      if (g.time < 12 && t === 5 && g.config.mod !== 3) value -= 2.3;
      let counter = 0;
      for (const v of foes) {
        const nearby = zone.enemies.includes(v);
        counter += matchup(t, v.type) * (nearby ? 1.55 : 0.43);
      }
      value += (skill * counter) / Math.max(1, zone.enemies.length * 0.8);
      if (air && !own.some((u) => u.type === 1 || u.type === 2)) {
        value += (t === 1 ? 2.75 : t === 2 ? 1.5 : t === 3 || t === 5 ? -2.8 : 0) * skill;
      }
      value -= duplicates * (0.98 + skill * 0.5);
      value += this.random() * (2.15 + (1 - skill) * 2.6);
      if (this.rank === 0 && t >= 4) value -= 3;
      if (value > best) {
        best = value;
        choice = t;
      }
    }
    return choice;
  }

  support(g, own, foes) {
    const team = this.team,
      kind = g.config.power;
    if (g.time < g.sides[team].support || (this.rank === 0 && g.time < 33)) return false;
    const skill = BOTS[this.rank].skill;
    const targets = kind === 0 ? foes : own;
    if (!targets.length) return false;
    const minimum = [0.92, 41, 1.35][kind] * (g.charge > 0.7 ? 0.66 : 1);
    let best = 0,
      cell = -1;
    for (const k of CELLS) {
      if (g.map.terrain[k] === 2) continue;
      let score = 0;
      for (const v of targets) {
        const d = DIST[effectiveCell(v)][k];
        if (d > 1) continue;
        if (kind === 0) score += (d === 0 ? 1 : 0.66) * (v.next === -1 ? 1 : 0.48) * (v.hp <= 65 ? 1.35 : 1);
        if (kind === 1) score += Math.min(64, UNIT[v.type].hp - v.hp);
        if (kind === 2) score += v.lastShot > g.time - 2 || v.lastHit > g.time - 2 ? 1.6 : 0.56;
      }
      if (score > best) {
        best = score;
        cell = k;
      }
    }
    if (best < minimum || this.random() > 0.47 + 0.53 * skill) return false;
    return g.cast(team, cell);
  }

  evade(g, own) {
    if (!g.powers.length || this.rank < 2) return false;
    for (const e of g.powers) {
      if (e.team === this.team || e.kind !== 0) continue;
      for (const u of own) {
        if (DIST[effectiveCell(u)][e.cell] > 1 || u.next !== -1) continue;
        if (this.random() > BOTS[this.rank].skill * 0.84) continue;
        const best = ADJ[u.cell].find(
          (k) =>
            g.passable(u.type, k) &&
            !g.occupied(k) &&
            DIST[k][e.cell] > 1 &&
            DIST[k][BASE[1 - this.team]] > 1,
        );
        if (best != null) return g.order(this.team, u.id, best);
      }
    }
    return false;
  }

  reposition(g, own, zones) {
    let best = -Infinity,
      actor = null,
      target = -1;
    const skill = BOTS[this.rank].skill;
    for (const u of own) {
      if (u.next !== -1 || g.time - u.orderAt < 2.3) continue;
      if (
        g.edition !== 1 &&
        u.cell === g.map.crystals[this.team] &&
        g.charge < 0.68 &&
        this.rank >= 2 &&
        (g.time - u.lastShot < 5 ||
          g.units.some((v) => v.team !== this.team && DIST[effectiveCell(v)][u.cell] <= 2))
      )
        continue;
      if (
        g.edition !== 1 &&
        u.focus &&
        g.mineBlocked(this.team) &&
        u.focus === g.occupied(g.map.crystals[this.team]).id
      )
        continue;
      if (
        g.mineBlocked(1 - this.team) &&
        u.cell === g.map.crystals[1 - this.team] &&
        g.charge < 0.61 &&
        g.leader === this.team
      )
        continue;
      const here = g.map.zoneAt[u.cell],
        src = zones.find((a) => a.z === here);
      const enRoute = u.goal !== u.cell && g.time - u.orderAt < 6;
      if (enRoute && g.charge < 0.8) continue;
      const fighting = g.time - u.lastShot < 2.1 || g.time - u.lastHit < 2.1;
      // A faster unit can leave a losing trade or rotate to an undefended point.
      let safeToLeave = !src || src.diff >= 2 || src.diff < 0;
      for (const zone of zones) {
        if (zone === src || zone.diff > 0) continue;
        if (!safeToLeave && (src.diff > 0 || fighting)) continue;
        let score = zone.weight - (fighting ? 4 : 0) - (safeToLeave ? 0 : 3);
        if (!src) score += 5;
        if (src && src.diff === 1 && g.leader === this.team) score -= 8;
        const dest = this.destination(g, zone, u.cell, u.type, u);
        if (dest < 0) continue;
        score -= (g.distance(u.type, u.cell, dest) * 0.9) / UNIT[u.type].speed;
        if (zone.enemies.length) score += skill * matchup(u.type, zone.enemies[0].type) * 2;
        if (score > best) {
          best = score;
          actor = u;
          target = dest;
        }
      }
      if (
        src &&
        src.diff > 0 &&
        !fighting &&
        u.type === 2 &&
        g.charge < 0.56 &&
        skill > 0.4 &&
        g.time >= 8 &&
        this.random() < 0.22
      ) {
        const ore = g.crystals.find((o) => o.at <= g.time && DIST[u.cell][o.cell] <= 2);
        if (ore && (src.diff > 1 || g.leader === this.team) && best < 5) {
          actor = u;
          target = ore.cell;
          best = 5;
        }
      }
      if (src && src.enemies.length && !fighting && u.goal === u.cell) {
        const enemy = src.enemies.find(
          (v) =>
            UNIT[u.type].hit[UNIT[v.type].type] > 0 && DIST[u.cell][effectiveCell(v)] > UNIT[u.type].range,
        );
        if (enemy && best < 6 && matchup(u.type, enemy.type) > -0.7) {
          actor = u;
          target = effectiveCell(enemy);
          best = 6;
        }
      }
    }
    if (!actor || best < 3.2 - skill * 0.9) return false;
    return g.order(this.team, actor.id, target);
  }

  // A mine is only worth defending while there is time to get that cost
  // back. Respond to the actual occupying unit, never a player's orders.
  mining(g, own, zones) {
    if (g.edition === 1 || (g.shot && g.time > 172)) return false;
    const team = this.team,
      rank = this.rank;
    const mine = g.crystals[team],
      other = g.crystals[1 - team];
    const urgent = g.charge > 0.76 || g.time > 164;
    const homeRaider = g.mineBlocked(team) && g.occupied(mine.cell);
    const field = (type, goal, focus = 0) => {
      if (g.canDeploy(team, type) || !g.deploy(team, type, goal, focus)) return false;
      this.moves++;
      this.saving = null;
      this.forTarget = 0;
      return true;
    };
    if (homeRaider && (!urgent || g.leader === team) && g.time >= [15, 5, 0, 0][rank]) {
      const enemy = homeRaider;
      const covered = own.some(
        (u) =>
          u.focus === enemy.id ||
          (UNIT[u.type].hit[UNIT[enemy.type].type] &&
            (u.goal === mine.cell ||
              (u.next < 0 &&
                u.goal === u.cell &&
                DIST[u.cell][mine.cell] <= UNIT[u.type].range &&
                matchup(u.type, enemy.type) > 0.05))),
      );
      if (!covered) {
        // Prefer a quick interception by a nearby idle formation. Avoid
        // peeling the only squad off a relay in the final stretch.
        const candidates = own
          .filter((u) => {
            const edge = matchup(u.type, enemy.type);
            if (!UNIT[u.type].hit[UNIT[enemy.type].type] || edge < 0.07 || u.focus) return false;
            const src = zones.find((z) => z.z === g.map.zoneAt[effectiveCell(u)]);
            return (
              (!src ||
                src.diff >= 2 ||
                (src.diff < 0 && !urgent) ||
                (rank > 1 && edge > 0.7 && g.charge < 0.52 && !src.enemies.length)) &&
              DIST[effectiveCell(u)][mine.cell] <= (rank >= 2 ? 5 : 3)
            );
          })
          .sort((a, b) => matchup(b.type, enemy.type) - matchup(a.type, enemy.type));
        if (candidates.length && g.order(team, candidates[0].id, mine.cell, enemy.id)) return true;
        const type = [2, 0, 3, 1, 1, g.allowed(4) ? 4 : 1][enemy.type];
        if (field(type, mine.cell, enemy.id)) return true;
        // A Rocket team loses a head-on exchange with a Rover. Save
        // for the tank while the fronts are stable, instead of feeding it.
        if (rank > 0 && !urgent && own.length < CAP && g.sides[team].supply < UNIT[type].cost) {
          this.reposition(g, own, zones);
          return true;
        }
      }
    }
    if (rank === 0 && this.style !== 'speed') return false;
    const route = (unit) => {
      // A returning scout can steal an empty relay or flank infantry. Do not
      // feed it to the nearest tank when both options are open.
      const options =
        rank < 2
          ? zones
          : zones
              .map((z) => {
                let value = z.weight;
                for (const enemy of z.enemies) value += matchup(unit.type, enemy.type) * 2.75;
                value -= Math.min(...z.cells.map((id) => g.distance(unit.type, unit.cell, id))) * 0.72;
                return { ...z, value };
              })
              .sort((a, b) => b.value - a.value);
      for (const zone of options) {
        const id = this.destination(g, zone, unit.cell, unit.type, unit);
        if (id >= 0 && g.order(team, unit.id, id)) return true;
      }
      return false;
    };
    // Collect and immediately rotate back to a front. An enemy mine can be
    // held longer, but the last few seconds of the lock are more important.
    for (const u of own) {
      if (u.next >= 0 || u.goal !== u.cell || u.focus) continue;
      if (u.cell === mine.cell && mine.at > g.time + 1 && !homeRaider) {
        if (
          rank >= 2 &&
          !urgent &&
          (g.time - u.lastShot < 5 ||
            g.units.some((v) => v.team !== this.team && DIST[effectiveCell(v)][u.cell] <= 2))
        )
          continue;
        return route(u);
      }
      if (u.cell === other.cell && urgent && g.leader !== team) return route(u);
    }
    if (urgent || homeRaider || own.length >= CAP || g.canDeploy(team, 2)) return false;
    const early = this.moves === 0;
    const regroup =
      rank >= 2 &&
      (g.charge < 0.66 || g.leader === team) &&
      (rank === 3 || this.saving === 3 || this.style === 'speed' || g.config.mod === 1);
    if (!early && own.length < 2 && !regroup) return false;
    const ahead = g.leader === team;
    const style = this.style === 'speed';
    const rush = g.config.mod === 1;
    const travel = (g.distance(2, BASE[team], mine.cell) - 1) / UNIT[2].speed;
    const ready =
      mine.at <= g.time + (regroup ? travel : 0) &&
      !g.occupied(mine.cell) &&
      !own.some((u) => u.goal === mine.cell);
    if (ready && (early || ahead || g.charge < 0.33 || regroup)) {
      const probability =
        (style ? 0.42 : 0) +
        (rush ? 0.32 : 0) +
        [0, 0.11, 0.41, 0.89][rank] +
        (regroup && this.saving === 3 ? 0.45 : 0);
      if ((g.config.mod !== 3 || !early) && this.random() < probability) return field(2, mine.cell);
    }
    if (rank < 2 || !ahead || own.length < 3 || g.charge > 0.59 || g.time < 15 || g.time > 144) return false;
    if (g.occupied(other.cell) || own.some((u) => u.goal === other.cell)) return false;
    if (other.at > g.time + 3 || this.random() > (rank === 3 ? 0.43 : 0.23)) return false;
    return field(2, other.cell);
  }

  think(g) {
    if (g.winner >= 0 || g.winnerPending || g.time + 1e-6 < this.next) return;
    const brain = BOTS[this.rank];
    this.next = g.time + brain.delay * (0.84 + 0.31 * this.random());
    const side = g.sides[this.team],
      own = [],
      foes = [];
    for (const u of g.units) (u.team === this.team ? own : foes).push(u);
    if (this.evade(g, own)) return;
    if (this.support(g, own, foes)) return;
    const zones = this.assess(g, own, foes);
    if (this.mining(g, own, zones)) return;
    if (own.length < CAP && g.time >= side.ready) {
      let priority = zones[0];
      if (this.rank < 2 && this.random() < (this.rank === 0 ? 0.42 : 0.22)) priority = zones[1];
      if (this.rank === 0 && this.moves === 0) priority = zones.find((z) => z.z === this.focus);
      const urgent = g.leader !== this.team && g.charge > 0.8;
      const enemy = priority.enemies[0];
      const reconsider = this.rank >= 2 && (enemy?.id ?? 0) !== this.forTarget;
      if (this.saving == null || urgent || reconsider) {
        this.saving = this.purchase(g, own, foes, priority);
        this.forTarget = enemy?.id ?? 0;
        if (enemy && (this.rank === 3 || (this.rank === 2 && this.random() < 0.47))) {
          const counter = [2, 0, 3, 1, 1, 4][enemy.type];
          const choice = g.allowed(counter) ? counter : 1;
          if (!urgent || !g.canDeploy(this.team, choice)) this.saving = choice;
        }
        // Long-range fire is worth the expense against a grounded cluster
        // with a screen of our own. Keep the fast melee counters elsewhere.
        const openingAtlas =
          this.moves === 0 && g.config.mod === 3 && (this.style === 'steel' || this.style === 'mixed');
        const cluster = priority.enemies.length >= 2 && priority.enemies.every((u) => u.type !== 4);
        if (
          this.rank >= 2 &&
          !urgent &&
          !g.canDeploy(this.team, 5) &&
          (openingAtlas ||
            (cluster && own.some((u) => u.type === 1 || u.type === 2) && !own.some((u) => u.type === 5)))
        )
          this.saving = 5;
      }
      if (!g.canDeploy(this.team, this.saving)) {
        const target = this.destination(g, priority, BASE[this.team], this.saving);
        const chase =
          this.rank === 3 && !urgent && enemy && UNIT[this.saving].hit[UNIT[enemy.type].type] ? enemy.id : 0;
        if (target >= 0 && g.deploy(this.team, this.saving, target, chase)) {
          this.saving = null;
          this.moves++;
          return;
        }
      }
    }
    if (this.random() < 0.38 + brain.skill * 0.68) this.reposition(g, own, zones);
  }
}
