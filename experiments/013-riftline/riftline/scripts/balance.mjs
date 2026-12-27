import { Battle } from '../src/battle.js';
import { Commander } from '../src/commander.js';
import { BOTS, STYLES, MAPS, skirmish, medals, mission, UNIT, MISSIONS } from '../src/rules.js';

const round = (n) => Math.round(n * 100);
export function run(config, blue, red, record = false) {
  const history = [];
  let flips = 0;
  const g = new Battle(config, (e, a) => {
    if (e === 'steal') flips++;
    if (record && ['launch', 'impact', 'steal', 'end', 'destroy', 'power', 'deploy'].includes(e)) {
      history.push([
        +g.time.toFixed(2),
        e,
        a.unit?.team ?? a.team,
        a.unit && UNIT[a.unit.type].name,
        a.unit?.goal ?? a.cell,
      ]);
    }
  });
  g.started = true;
  while (g.winner < 0 && g.time < 195) {
    blue.think(g);
    red.think(g);
    g.step();
  }
  return {
    winner: g.winner,
    time: g.time,
    hits: g.hits,
    timeout: g.finish !== 'cannon',
    medals: medals(g),
    stats: g.sides.map((o) => o.stats),
    used: g.sides.map((o) => o.stats.used),
    flips,
    history,
  };
}
export function sample(n, generate) {
  let win = 0,
    full = 0,
    time = 0,
    timeout = 0,
    stalls = 0,
    flips = 0,
    twoSided = 0;
  let used = [0, 0, 0, 0, 0, 0],
    ores = 0;
  for (let i = 0; i < n; i++) {
    const r = run(...generate(i));
    win += +(r.winner === 0);
    time += r.time;
    full += +r.medals.every(Boolean);
    timeout += +r.timeout;
    stalls += +(r.winner < 0);
    flips += +(r.flips > 0);
    twoSided += +(r.hits[0] > 0 && r.hits[1] > 0);
    ores += r.stats[1].ore;
    used = used.map((u, t) => u + r.used[1][t]);
  }
  return {
    trials: n,
    wins: round(win / n),
    stars: round(full / n),
    seconds: Math.round(time / n),
    close: round(twoSided / n),
    steal: round(flips / n),
    timeout,
    stalls,
    crystals: +(ores / n).toFixed(2),
    usage: used.map((u) => round(u / used.reduce((a, b) => a + b))).join(' '),
  };
}
if (import.meta.main) {
  const count = Number(process.argv[2] || 32);
  const ranks = {};
  for (let r = 0; r < BOTS.length; r++) {
    ranks['Regular vs ' + BOTS[r].name] = sample(count, (i) => [
      skirmish({ map: i % MAPS.length, bot: r, power: i % 3 }, i * 134332 + 431),
      new Commander(0, 1, STYLES[i % 5], i * 12721 + 4321),
      new Commander(1, r, STYLES[(i + 2) % 5], i * 397253 + 10243),
    ]);
  }
  console.table(ranks);
  const campaign = {};
  MISSIONS.forEach((m, index) => {
    const cfg = mission(index);
    campaign[m.title] = sample(count, (i) => [
      cfg,
      new Commander(0, 2, STYLES[i % 5], i * 324534 + 319),
      new Commander(1, cfg.bot, cfg.style, cfg.seed),
    ]);
  });
  console.table(campaign);
}
