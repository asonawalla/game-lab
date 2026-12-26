// Can a fixed shopping list beat a rival? Every recipe here buys the same few cards round and round, parks them at one
// spot and never looks at what the rival does. None of them may be a way through the campaign.
//   node tools/cheese.mjs [--recipes name,name] [--ops op6,op12] [--diff veteran,elite] [--n 24] [--seed 1] [--workers 2]
//   node tools/cheese.mjs --hunt 60 ...    makes up that many recipes per operation, plays each a few times, then the best ones properly
//   node tools/cheese.mjs --trace rifle-rocket@3 --ops op12 --diff veteran --seed 3 --match 0    one match, line by line (or a recipe as JSON)
import { fileURLToPath } from 'node:url';
import { Sim } from '../game/src/sim/sim.js';
import { UNITS, COMBAT_UNITS } from '../game/src/sim/data.js';
import { dist } from '../game/src/sim/hex.js';
import { OPS, START_UNITS, opConfig } from '../game/src/meta/campaign.js';
import { makeBot } from './bots.mjs';
import { runAll } from './lib/arena.mjs';

// The most a recipe may win, in per cent, before it counts as a way through.
export const LIMIT = { recruit: 100, veteran: 65, elite: 40 };
const R = (list, at, o) => ({ list, at, ...o });
export const RECIPES = {
  // What the testers won with.
  'rifle-rocket@3': R(['rifle', 'rocket'], 3), 'rifle-rifle-rocket@4': R(['rifle', 'rifle', 'rocket'], 4), 'rifle-marksman-rocket@4': R(['rifle', 'marksman', 'rocket'], 4),
  'marksman-rocket-rocket@4': R(['marksman', 'rocket', 'rocket'], 4), 'dingo@3': R(['dingo'], 3),
  'dingo-raid': R(['dingo'], 'harvester', { open: ['factory', 'dingo', 'dingo', 'harvester'], keysAt: 10 }), 'dingo-rifle-rocket-raid': R(['dingo', 'rifle', 'rocket'], 'harvester', { open: ['factory', 'dingo', 'dingo', 'harvester'], keysAt: 20 }),
  // Relatives of those.
  'scorcher@2': R(['scorcher'], 2), 'scorcher@3': R(['scorcher'], 3), 'scorcher@den': R(['scorcher'], 'den', { mass: 2 }), 'scorcher-rocket@3': R(['scorcher', 'rocket'], 3), 'rifle@3': R(['rifle'], 3), 'marksman-marksman-rocket@4': R(['marksman', 'marksman', 'rocket'], 4),
  'rifle-rocket-dingo@3': R(['rifle', 'rocket', 'dingo'], 3), 'rifle-rocket@5': R(['rifle', 'rocket'], 5), 'rifle-rocket@den': R(['rifle', 'rocket'], 'den'), 'rifle-rifle-rocket@4, slowly': R(['rifle', 'rifle', 'rocket'], 4, { pace: [2.5, 3.5], quiet: 1 }),
  'swift-rifle@3': R(['swift', 'rifle'], 3), 'hailstorm-marksman@den': R(['hailstorm', 'marksman'], 'den', { mass: 5 }),
  'harvester, then rifle-rifle-rocket@4': R(['rifle', 'rifle', 'rocket'], 4, { open: ['harvester', 'barracks'], mass: 4 }),
};
// Six cards that hold everything on the list.
const deckFor = (r) => [...new Set([...(r.open || []), ...r.list, ...START_UNITS].filter((u) => COMBAT_UNITS.includes(u)))].slice(0, 6);
export const cheeseConfig = (r, op, diff, seed) => opConfig(op, diff, { deck: deckFor(r), commander: r.commander || 'voss' }, seed);
export const seedFor = (seed, i) => (seed * 100003 + i * 7919 + 11) >>> 0;

// One match on the spot, for the test. True when the recipe won.
export function wins(r, op, diff, seed) {
  const cfg = cheeseConfig(r, op, diff, seed), sim = new Sim(cfg), who = makeBot(r, sim, 0, seed * 31 + 5);
  while (!sim.s.over && sim.time < 600) { who.tick(); sim.step(); sim.events.length = 0; }
  return sim.s.over?.winner === 0;
}

const pct = (l) => Math.round((100 * l.filter((x) => x.winner === 0).length) / l.length);
async function measure(cells, n, seed, workers) {
  const jobs = cells.flatMap((c) => Array.from({ length: n }, (_, i) => { const s = seedFor(seed, i), cfg = cheeseConfig(c.r, c.op, c.diff, s); return { tag: 0, map: cfg.map, seed: s, sides: cfg.sides, ctrl: [{ bot: c.r }, cfg.ai[1]], rules: cfg.rules }; }));
  const out = await runAll(jobs, workers);
  cells.forEach((c, i) => { const l = out.slice(i * n, (i + 1) * n); c.win = pct(l); c.time = l.reduce((x, m) => x + m.time, 0) / n; });
  return cells;
}
const unlocked = (op) => { const u = [...START_UNITS], c = ['voss']; for (const o of OPS) { if (o === op) break; if (o.reward.unit) u.push(o.reward.unit); if (o.reward.commander) c.push(o.reward.commander); } return { u, c }; };

async function main() {
  const flag = {}; for (let i = 2; i < process.argv.length; i += 2) flag[process.argv[i].slice(2)] = process.argv[i + 1];
  const ops = (flag.ops || 'op6,op7,op8,op9,op10,op11,op12').split(',').map((id) => OPS.find((o) => o.id === id)), diffs = (flag.diff || 'veteran,elite').split(','), n = +(flag.n || 24), seed = +(flag.seed || 1), workers = Math.min(2, +(flag.workers || 2));
  if (flag.trace) return trace(RECIPES[flag.trace] || JSON.parse(flag.trace), ops[0], diffs[0], seedFor(seed, +(flag.match || 0)), +(flag.every || 5));
  const mark = (c) => (c.win > LIMIT[c.diff] ? '!' : ' ');
  if (flag.hunt) {
    let state = seed * 7919 + 1; const rnd = (k) => { state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff; return (state >>> 8) % k; };
    for (const op of ops) for (const diff of diffs) {
      const { u, c } = unlocked(op), cells = Array.from({ length: +flag.hunt }, () => {
        const pool = rnd(2) ? u.filter((x) => UNITS[x].cost <= 60) : u, list = Array.from({ length: 1 + rnd(4) }, () => pool[rnd(pool.length)]), harv = rnd(4) === 0;
        return { op, diff, r: R(list, [2, 3, 3, 4, 4, 5, 'den', 'harvester'][rnd(8)], { mass: 1 + rnd(5), commander: c[rnd(c.length)], keysAt: 10 + rnd(12), ...(harv ? { open: [UNITS[list[0]].from, list[0], 'harvester'] } : {}) }) };
      });
      await measure(cells, 6, seed + 50, workers);
      const best = await measure(cells.sort((a, b) => b.win - a.win).slice(0, 6), Math.max(n, 24), seed + 90, workers);
      console.log(`${op.id} ${diff}: ` + best.sort((a, b) => b.win - a.win).slice(0, 4).map((b) => `${mark(b)}${b.win}% ${b.r.list.join('-')}@${b.r.at} mass ${b.r.mass} ${b.r.commander}${b.r.open ? ' +harvester' : ''}`).join('   '));
    }
    return;
  }
  const names = Object.keys(RECIPES).filter((k) => !flag.recipes || flag.recipes.split(',').includes(k)), cells = names.flatMap((name) => ops.flatMap((op) => diffs.map((diff) => ({ name, r: RECIPES[name], op, diff }))));
  await measure(cells, n, seed, workers);
  console.log(`wins of a fixed list, in %, ${n} matches per cell (noise +-${Math.round(100 / Math.sqrt(n))}), limit ${diffs.map((d) => `${LIMIT[d]} ${d}`).join(', ')}`);
  console.log(' '.repeat(38) + ops.flatMap((o) => diffs.map((d) => (o.id + d[0]).padStart(6))).join(''));
  for (const name of names) console.log(name.padEnd(38) + cells.filter((c) => c.name === name).map((c) => (mark(c) + c.win).padStart(6)).join(''));
  console.log('all of them'.padEnd(38) + ops.flatMap((op) => diffs.map((d) => { const l = cells.filter((c) => c.op === op && c.diff === d); return String(Math.round(l.reduce((x, c) => x + c.win, 0) / l.length)).padStart(6); })).join(''));
  const over = cells.filter((c) => mark(c) === '!'); if (over.length) console.log(`${over.length} over the limit`);
}
function trace(r, op, diff, s, every) {
  const sim = new Sim(cheeseConfig(r, op, diff, s)), who = makeBot(r, sim, 0, s * 31 + 5), away = sim.map.bases[1];
  const value = (sd) => Math.round(sim.army(sd).reduce((x, u) => x + (UNITS[u.type].cost * u.hp) / u.maxHp, 0)), show = (sd) => sim.army(sd).map((u) => `${u.type.slice(0, 3)}${dist(u.cell, away)}${sd ? u.order.k[0] : ''}`).join(' ');
  let next = 0;
  while (!sim.s.over && sim.time < 600) {
    who.tick(); sim.step();
    for (const e of sim.events) if (['launch', 'impact', 'ability'].includes(e.type) || (e.side === 1 && ['build', 'deploy'].includes(e.type))) console.log(sim.time.toFixed(1).padStart(6), e.type, e.side ?? e.by, e.unit || e.structure || e.ability || '');
    sim.events.length = 0;
    if (sim.time < next) continue;
    next += every; const p = sim.s.aiMem[1].plan;
    console.log(`${sim.time.toFixed(0).padStart(4)} T${Math.round(sim.s.silo.t)} keys ${sim.keyCount(0)}-${sim.keyCount(1)} credits ${sim.s.sides.map((d) => Math.round(d.credits)).join('/')} army ${value(0)}/${value(1)} base ${sim.s.sides.map((d) => Math.round(d.baseHp)).join('/')} | ${show(0)} | ${show(1)} | ${p?.posture} ${p?.focus}`);
  }
  console.log(sim.s.over);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
