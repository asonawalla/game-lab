// A scripted opponent written separately from the built-in AI for balance and replay checks.
import { Battle, effectiveCell as pos } from '../src/battle.js';
import { Commander } from '../src/commander.js';
import { UNIT, BASE, DIST, medals } from '../src/rules.js';
const sortNearest = (g, z) => g.map.zones[z].slice().sort((a, b) => DIST[a][BASE[0]] - DIST[b][BASE[0]]);
export class Policy {
  constructor(types = [2], lane = 'abc', which = 'center', options = {}) {
    Object.assign(this, {
      types,
      lane,
      which,
      pace: 1.0,
      offset: 0,
      power: false,
      crystal: false,
      move: false,
      defend: false,
      focus: false,
      reaction: 0,
      ...options,
    });
    this.next = 0;
    this.turn = 0;
    this.step = 0;
  }
  think(g) {
    if (g.winner >= 0 || g.winnerPending || g.time + 1e-6 < this.next) return;
    this.next = g.time + this.pace;
    const ours = g.units.filter((u) => u.team === 0),
      theirs = g.units.filter((u) => u.team === 1),
      supply = g.sides[0].supply;
    if (this.power && g.time >= g.sides[0].support && (this.power !== 'late' || g.charge > 0.6)) {
      let list = g.config.power === 0 ? theirs : ours;
      if (g.config.power === 1) list = list.filter((u) => UNIT[u.type].hp - u.hp >= 50);
      if (g.config.power === 2) list = list.filter((u) => g.time - u.lastShot <= 1.5);
      const val = (x) =>
        list.filter((v) => DIST[pos(x)][pos(v)] <= 1).length * 250 + (UNIT[x.type].hp - x.hp);
      const target = list.sort((a, b) => val(b) - val(a))[0];
      if (target && g.cast(0, pos(target))) return;
    }
    let type = this.types[this.turn % this.types.length];
    if (!g.allowed(type)) type = 1;
    if (!g.started && type === 5 && supply < 85) type = 2;
    if (this.turn >= this.n) return;
    const zones = g.zones.map((z, i) => {
      const tiles = sortNearest(g, i);
      const own = ours.filter((u) => tiles.includes(u.goal)),
        enemies = theirs.filter((u) => tiles.includes(pos(u)));
      const diff = own.length - enemies.length;
      const score = diff === 0 ? (own.length ? 3 : 4) : diff === -1 ? 2 : diff === -2 ? 1 : 0.5 - diff;
      return { i, tiles, own, enemies, score };
    });
    let z;
    if (this.lane === 'pressure') z = zones.slice().sort((a, b) => b.score - a.score)[0];
    else if (this.lane === 'vacancy') z = zones.slice().sort((a, b) => a.own.length - b.own.length)[0];
    else z = zones['abc'.indexOf(this.lane[this.step % this.lane.length])];
    if (this.counter) {
      if (z.enemies.length) type = [2, 0, 3, 1, 1, 4][z.enemies[0].type];
      else if (!this.turn) type = 2;
      if (!g.allowed(type)) type = 1;
    }
    let id = z.tiles[this.which === 'near' ? 0 : this.which === 'center' ? 1 : 2];
    if (this.which === 'free') id = z.tiles.find((x) => !g.block[x]) ?? z.tiles[1];
    let focused = this.focus ? z.enemies[0] : null;
    if (focused && !UNIT[type].hit[UNIT[focused.type].type]) focused = null;
    if (this.crystal) {
      for (const u of ours) {
        if (g.map.crystals.includes(u.cell) && u.next === -1 && u.goal === u.cell) {
          g.order(0, u.id, id);
          return;
        }
      }
    }
    if (this.move) {
      const idle = ours.filter((u) => u.next === -1 && !g.map.zones.some((tiles) => tiles.includes(u.cell)));
      if (idle.length) {
        g.order(0, idle[0].id, id);
        return;
      }
      const excess = zones.find((t) => t.own.length >= t.enemies.length + 2);
      if (excess && excess.i !== z.i) {
        g.order(0, excess.own[0].id, id);
        return;
      }
    }
    if (g.canDeploy(0, type)) return;
    if (this.crystal) {
      const ore = g.crystals.find(
        (q) => g.time >= q.at && DIST[q.cell][BASE[0]] <= 4 && !ours.find((u) => u.goal === q.cell),
      );
      if (ore) {
        id = ore.cell;
        focused = null;
      }
    }
    this.step++;
    const deployed = g.deploy(0, type, id, focused?.id);
    if (deployed) this.turn++;
  }
}
export function play(cfg, policy, debug = false) {
  const red = new Commander(1, cfg.bot, cfg.style, cfg.seed),
    history = [];
  const g = new Battle(
    cfg,
    debug
      ? (e, d) => {
          if (!['fire'].includes(e))
            history.push(
              [
                +g.time.toFixed(2),
                e,
                d.team ?? d.unit?.team ?? d.owner,
                d.cell ?? d.z ?? d.unit?.cell,
                d.unit && UNIT[d.unit.type].name,
                d.unit?.goal,
              ]
                .filter((v) => v != null)
                .join(' '),
            );
        }
      : null,
  );
  let count = 0;
  for (; count < 3900 && g.winner < 0; count++) {
    policy.think(g);
    red.think(g);
    if (!g.started) throw new Error('No opening ' + JSON.stringify([cfg, policy]));
    g.step();
  }
  return {
    won: g.winner === 0,
    stall: g.winner < 0,
    time: g.time,
    hits: g.hits,
    blue: g.sides[0].stats,
    red: g.sides[1].stats,
    stars: medals(g),
    history: debug ? history : undefined,
  };
}
