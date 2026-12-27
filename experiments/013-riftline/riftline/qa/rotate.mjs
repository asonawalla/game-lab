// A playtester found a strong economy opening. Repeat matched seeds across
// all nine maps and three powers to monitor counter-play at high difficulty.
import { play } from './policy.mjs';
import assert from 'node:assert/strict';
import { skirmish, BOTS, MODS } from '../src/rules.js';
// One action at most every 30 simulation ticks. Reads no enemy orders or future actions.
import { effectiveCell as at } from '../src/battle.js';
import { UNIT, BASE, ADJ, DIST } from '../src/rules.js';
const by = (fn) => (a, b) => fn(b) - fn(a);
const fresh = () => ({ deployed: 0, actions: 0, lastAction: -1, retreat: 0, oreShift: 0 });
function lanes(g, own, foes, strategy) {
  const zone = g.map.zones
    .map((cells, i) => {
      const side = own.filter((u) => cells.includes(u.goal));
      const opp = foes.filter((u) => cells.includes(at(u)));
      const free = cells.filter((k) => !g.occupied(k)).sort(by((k) => -DIST[BASE[0]][k]));
      return { i, cells, side, opp, free, diff: side.length - opp.length };
    })
    .filter((z) => strategy.all || z.i < 2);
  return zone.sort(
    by((z) =>
      strategy.pressure
        ? (z.diff === 0 ? 10 : z.diff === -1 ? 8 : z.diff <= -2 ? 3 : 2 - z.diff) -
          (z.side.length + z.opp.length) * 0.25
        : -z.side.length,
    ),
  );
}
function power(g, own, foes) {
  const kind = g.config.power;
  const units = kind === 0 ? foes : own;
  const weight = (u) => {
    if (kind === 0) return u.next >= 0 ? 0 : Math.min(65, u.hp);
    if (kind === 1) return Math.min(64, UNIT[u.type].hp - u.hp);
    if (kind === 2) return g.time - u.lastHit < 2 || g.time - u.lastShot < 2 ? 50 : 8;
  };
  const value = (u) =>
    units.reduce((s, v) => s + (DIST[at(u)][at(v)] < 2 ? weight(v) * (u === v ? 1 : 0.65) : 0), 0);
  const best = units.slice().sort(by(value))[0];
  if (best && value(best) > 40) return g.cast(0, at(best));
}
function think(g, s, m) {
  if (g.winnerPending || g.tick % (s.pace ?? 30) !== 0) return false;
  const own = g.units.filter((u) => !u.team),
    foes = g.units.filter((u) => u.team);
  const mine = g.map.crystals[0];
  const lanesByPriority = lanes(g, own, foes, s);
  if (!s.noPower && g.time >= g.sides[0].support && power(g, own, foes)) return true;
  const baiting = s.bait && g.charge < 0.75;
  if (baiting) {
    for (const u of own) {
      if (g.map.zoneAt[at(u)] === -1 || u.next >= 0 || u.focus) continue;
      const src = at(u);
      const danger = foes.find((v) => v.type === [2, 0, 3, 1, 1, 4][u.type] && DIST[src][at(v)] <= 2);
      if (!danger) continue;
      const home = ADJ[BASE[0]]
        .filter((k) => g.passable(u.type, k) && !g.occupied(k))
        .sort(by((k) => -DIST[src][k]))[0];
      if (home !== undefined && g.order(0, u.id, home)) {
        m.retreat++;
        return true;
      }
    }
  }
  const uMine = own.find((u) => u.goal === mine);
  if (
    s.mine &&
    !uMine &&
    (!s.rotate || g.crystals[0].at <= g.time) &&
    !g.occupied(mine) &&
    !g.canDeploy(0, 2)
  ) {
    return !!g.deploy(0, 2, mine);
  }
  const offpad =
    s.bait &&
    own.find(
      (u) =>
        u.cell !== mine &&
        u.next < 0 &&
        g.map.zoneAt[u.cell] === -1 &&
        !u.focus &&
        u.goal === u.cell &&
        g.time - u.orderAt > 3,
    );
  const returning = s.rotate && uMine?.cell === mine ? uMine : offpad;
  for (const z of lanesByPriority) {
    let type = +s.cycle[m.deployed % s.cycle.length];
    let enemy = z.opp[0];
    if (s.counter && enemy) type = [2, 0, 3, 1, 1, 4][enemy.type];
    if (!g.allowed(type)) type = 1;
    if (!g.started && type === 5) type = 2;
    if (returning) type = returning.type;
    const canHit = enemy && UNIT[type].hit[UNIT[enemy.type].type];
    let cell = z.free[0],
      targetId = 0;
    if ((s.focus || cell === undefined) && canHit) {
      cell = at(enemy);
      targetId = enemy.id;
    }
    if (cell === undefined) continue;
    if (returning && g.order(0, returning.id, cell, targetId)) {
      m.oreShift++;
      return true;
    }
    if (g.canDeploy(0, type)) return false;
    if (g.deploy(0, type, cell, targetId)) {
      m.deployed++;
      return true;
    }
  }
}
export class RotatePolicy {
  constructor(options = {}) {
    this.settings = {
      cycle: '21',
      all: true,
      mine: true,
      pressure: true,
      counter: true,
      focus: true,
      rotate: true,
      ...options,
    };
    this.state = fresh();
  }
  think(g) {
    if (think(g, this.settings, this.state)) this.state.actions++;
  }
}

const games = Number(process.argv[2] || 27);
for (const bot of [2, 3]) {
  for (const mod of [0, 1, 3]) {
    let wins = 0,
      clean = 0,
      enemyOre = 0,
      seconds = 0;
    for (let i = 18; i < 18 + games; i++) {
      const map = i % 9,
        power = (Math.floor(i / 9) + map) % 3;
      const config = skirmish({ map, bot, power, mod }, i * 5837 + 1493);
      const r = play(config, new RotatePolicy());
      assert.ok(!r.stall);
      wins += +r.won;
      clean += +(r.won && r.hits[1] === 0);
      enemyOre += r.red.ore;
      seconds += r.time;
    }
    console.log(BOTS[bot].name, MODS[mod].name, {
      games,
      wins,
      clean,
      meanOre: +(enemyOre / games).toFixed(2),
      seconds: Math.round(seconds / games),
    });
  }
}
