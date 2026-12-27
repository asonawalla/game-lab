import { Battle, effectiveCell } from '../src/battle.js';
import { Commander } from '../src/commander.js';
import { loadMatch } from '../src/match.js';
import {
  CAP,
  UNIT,
  MAPS,
  LIMIT,
  MODS,
  POWERS,
  CELLS,
  DIST,
  MAX_SUPPLY,
  mission,
  skirmish,
  daily,
} from '../src/rules.js';
import { deepStrictEqual } from 'node:assert';
const out = {
  cases: 0,
  steps: 0,
  orders: 0,
  deployments: 0,
  restores: 0,
  casts: 0,
  won: 0,
  timeout: 0,
  stalls: 0,
  oscillating: 0,
  byReason: {},
  skirmishes: 0,
  dailies: 0,
  story: 0,
};
let random = 92714;
const int = (n) => {
  random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
  return ((random * n) / 4294967296) | 0;
};
const choose = (a) => a[int(a.length)];
const check = (b, name) => {
  if (!b) throw new Error(name);
};
function validate(g) {
  const count = [0, 0],
    cnt = new Int8Array(70);
  for (const u of g.units) {
    count[u.team]++;
    check(g.actor(u.id) === u, 'unit ids');
    check(u.hp > 0 && u.hp <= UNIT[u.type].hp, 'hp');
    check(g.occupied(u.cell) === u && g.passable(u.type, u.cell), 'legal location');
    check(!cnt[u.cell]++, 'collision');
    if (u.next >= 0) {
      check(g.occupied(u.next) === u && g.passable(u.type, u.next), 'legal reservation');
      check(DIST[u.cell][u.next] === 1, 'teleport');
      check(!cnt[u.next]++, 'reservation collision');
      check(u.progress < 1 && u.progress >= 0, 'movement progress');
    }
  }
  for (const t of [0, 1]) {
    const s = g.sides[t],
      own = s.stats,
      op = g.sides[1 - t].stats;
    check(s.supply >= 0 && s.supply <= MAX_SUPPLY, 'supply');
    check(count[t] <= CAP && g.count(t) === count[t], 'unit cap');
    check(own.kills === op.losses, 'score divergence');
    check(own.used.reduce((n, v, i) => n + v * UNIT[i].cost, 0) === own.spent, 'supply miscount');
    check(own.used.reduce((n, v) => n + v, 0) - own.losses === count[t], 'spontaneous unit');
    check(g.hits[t] >= 0 && g.hits[t] <= 2, 'health');
  }
  if (g.tick % 20 === 0)
    for (const id of CELLS) check(Boolean(g.block[id]) === !!cnt[id], 'stale reservation');
  if (!g.winnerPending) {
    let lead = 0;
    for (const [k, zone] of g.zones.entries()) {
      const occ = [0, 0];
      for (const tile of g.map.zones[k]) {
        const unit = g.block[tile];
        if (unit && effectiveCell(unit) === tile) occ[unit.team]++;
      }
      check(occ[0] === zone.count[0] && occ[1] === zone.count[1], 'capture');
      const d = occ[0] - occ[1];
      lead += Math.sign(d);
      check((d === 0 ? -1 : d > 0 ? 0 : 1) === zone.owner, 'zone owner');
    }
    check((lead === 0 ? -1 : lead > 0 ? 0 : 1) === g.leader, 'leader');
  }
  check(g.charge >= 0 && g.charge <= 1, 'charge');
  check(g.lock >= 0 && g.lock < 3, 'lock');
}
function randomPlay(g) {
  const our = g.units.filter((u) => u.team === 0),
    enemies = g.units.filter((u) => u.team === 1);
  const node = int(6) < 2 ? choose(CELLS) : choose(choose(g.map.zones));
  const enemy = int(4) === 0 ? choose(enemies) : null;
  if (int(8) === 0 && g.cast(0, node)) out.casts++;
  if (int(3) === 0 || our.length === 0) {
    const type = int(6);
    const target = enemy && UNIT[type].hit[UNIT[enemy.type].type] > 0 ? enemy.id : 0;
    if (g.deploy(0, type, node, target)) out.deployments++;
  } else {
    const u = choose(our),
      target = enemy && UNIT[u.type].hit[UNIT[enemy.type].type] > 0 ? enemy.id : 0;
    if (g.order(0, u.id, node, target)) out.orders++;
  }
}
function run(i) {
  let cfg;
  switch (i % 6) {
    case 0:
      cfg = mission(Math.floor(i / 6) % 9);
      out.story++;
      break;
    case 1:
      cfg = daily(new Date(1743480000000 + i * 24 * 3600000));
      out.dailies++;
      break;
    default:
      cfg = skirmish(
        { map: int(MAPS.length), bot: int(4), mod: int(MODS.length), power: int(POWERS.length) },
        int(9999999) + 1,
      );
      out.skirmishes++;
  }
  let g = new Battle(cfg),
    bot = new Commander(1, cfg.bot, cfg.style, cfg.seed);
  const idle = i % 11 === 0;
  for (let q = 0; q < 25; q++) g.step();
  check(g.time === 0 && !g.started, 'early start');
  g.deploy(0, 0, choose(choose(g.map.zones)));
  let last = new Map(),
    osc = false;

  const pace = 1 + int(50),
    saveAt = int(1100) + 1;
  while (g.winner < 0 && g.time < 210) {
    if (!idle && g.tick % pace === 0) randomPlay(g);
    if (g.tick === saveAt) {
      let data = JSON.parse(JSON.stringify({ version: 1, battle: g.snapshot(), cpu: { ...bot } }));
      const restored = loadMatch(data);
      check(restored, 'save lost');
      deepStrictEqual(restored.battle.snapshot(), g.snapshot(), 'save divergence');
      deepStrictEqual({ ...restored.bot }, { ...bot }, 'cpu divergence');
      g = restored.battle;
      bot = restored.bot;
      out.restores++;
    }
    bot.think(g);
    g.step();
    if (i === Number(process.env.LOGCASE) && g.time > 45 && g.time < 56 && g.tick % 4 === 0) {
      console.log(
        g.time.toFixed(2),
        g.units.map((u) => u.id + ':' + u.cell + '>' + u.next + '=' + u.goal).join(','),
      );
    }
    validate(g);
    out.steps++;
    if (!osc) {
      for (const u of g.units) {
        let a = last.get(u.id);
        if (!a) {
          a = [];
          last.set(u.id, a);
        }
        if (u.cell !== a.at(-1)?.c) a.push({ c: u.cell, t: u.orderAt });
        if (a.length > 9) a.shift();
        if (a.length === 9 && a[0].t === a.at(-1).t && a.every((x, j) => a[j % 2].c === x.c)) {
          osc = true;
          console.log(
            'Bounce',
            JSON.stringify({
              i,
              cfg,
              a,
              u,
              units: g.units.map(({ id, cell, next, goal, focus, team }) => [
                id,
                cell,
                next,
                goal,
                focus,
                team,
              ]),
            }),
          );
        }
      }
    }
  }
  if (osc) out.oscillating++;
  if (g.winner < 0) {
    out.stalls++;
    console.log('stall', i, JSON.stringify(g.snapshot()));
  } else {
    out.byReason[g.finish] = (out.byReason[g.finish] || 0) + 1;
    if (g.winner === 0) out.won++;
    if (g.time >= LIMIT) out.timeout++;
    const snap = g.snapshot();
    for (let j = 0; j < 10; j++) {
      randomPlay(g);
      bot.think(g);
      g.step();
    }
    deepStrictEqual(g.snapshot(), snap, 'state changed after victory');
  }
  out.cases++;
}
for (let i = 0; i < +(process.argv[2] || 400); i++) run(i);
console.log(out);

check(!out.stalls, 'Battle did not finish');
check(!out.oscillating, 'Unit repeatedly reversed over the same pair of cells');
