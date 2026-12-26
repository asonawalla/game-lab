// Plays many full matches in worker threads and reports how the game holds up.
//   node tools/balance.mjs <report> [--n 8] [--workers 3] [--seed 1] [--skill 0.8] ...
// Keep each run under a minute; start several slices side by side with different --seed values.
// Whether each rival still plays in character is measured by tools/characters.mjs.
import { runAll } from './lib/arena.mjs';
import { MAPS } from '../game/src/sim/maps.js';
import { UNITS, COMBAT_UNITS, COMMANDERS, STRUCTURES } from '../game/src/sim/data.js';
import { OPS, RIVALS, DIFFICULTY, START_UNITS, opConfig } from '../game/src/meta/campaign.js';
import { MATCHUP, OPENINGS } from '../game/src/sim/ai-build.js';

const HELP = `node tools/balance.mjs <report> [flags]
  ladder       AI skill against AI skill, win matrix          --skills 0.05,0.25,0.5,0.75,1  --n matches per pair and map/side
  bots         player stand-ins against AI skill              --bots novice,casual,solid,expert  --skills ...
  ops          stand-ins through the campaign                 --bots casual  --ops op2,op3  --diff recruit,veteran,elite
               what if: --shift 0.1 (skill)  --level 0.4 (playing strength)  --income 1.06  --map flats
  pace         even matches: length, endings, comebacks, deadlocks, side bias       --skill 0.8
  units        random mirrored decks: use and value per credit, win rate with/without, structures
  favour       lean on one unit against the same deck played freely     --units longbow,aegis
  commanders   every commander against every other, same deck
  openings     every opening against every other, same deck
  personas     every rival against every other at one skill
  common: --n 8  --workers 3  --seed 1
  WHATIF="RULES.nextTimer = 70; UNITS.wasp.hp = 280" tries other numbers without touching data.js`;
const [, , report, ...rest] = process.argv, flag = {};
for (let i = 0; i < rest.length; i += 2) flag[rest[i].replace(/^--/, '')] = rest[i + 1];
const N = +(flag.n || 6), SEED = +(flag.seed || 1), SKILL = +(flag.skill || 0.8), list = (k, d) => (flag[k] || d).split(',');
let state = SEED * 7919 + 13;
const rnd = () => { let t = (state = (state + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (l) => l[Math.floor(rnd() * l.length)], seedOf = () => Math.floor(rnd() * 1e9);
const COMS = Object.keys(COMMANDERS), pct = (a, b) => (b ? Math.round((100 * a) / b) : 0) + '%';
// Decks a person might bring: random, but able to turn keys and hit everything.
function randomDeck() {
  for (;;) {
    const pool = [...COMBAT_UNITS], d = []; while (d.length < 6) d.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
    const can = (cls) => d.filter((u) => (UNITS[u].vs[cls] || 0) >= 0.7).length;
    if (d.filter((u) => UNITS[u].layer === 'ground').length >= 3 && can('inf') && can('veh') && can('air')) return d;
  }
}
// The same match twice with the sides swapped, so a lucky draw cancels out.
const pair = (tag, a, b, over = {}) => {
  const map = over.map || pick(MAPS).id, seed = seedOf(), deck = over.deck || randomDeck(), commander = over.commander || pick(COMS);
  const side = (c) => ({ deck: c.deck || deck, commander: c.commander || commander });
  return [0, 1].map((sw) => ({ tag: { ...tag, a: sw }, map, seed, sides: sw ? [side(b), side(a)] : [side(a), side(b)], ctrl: sw ? [b, a] : [a, b] }));
};
const won = (r) => r.winner === r.tag.a;
const quant = (l, q) => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))];
const table = (rows, cols, cell, w = 8) => { console.log(' '.repeat(12) + cols.map((c) => String(c).slice(0, w - 1).padStart(w)).join('')); for (const r of rows) console.log(String(r).padEnd(12) + cols.map((c) => String(cell(r, c)).padStart(w)).join('')); };

function pace(R, label = 'pace') {
  const T = R.map((r) => r.time), ends = {}, hit = R.filter((r) => r.first >= 0 && r.winner >= 0), back = hit.filter((r) => r.winner !== r.first).length;
  for (const r of R) ends[r.reason] = (ends[r.reason] || 0) + 1;
  console.log(`${label}: ${R.length} matches, length p10 ${quant(T, 0.1)}s  median ${quant(T, 0.5)}s  p90 ${quant(T, 0.9)}s  max ${quant(T, 1)}s   over 7 min ${pct(T.filter((t) => t > 420).length, T.length)}  over 9 min ${T.filter((t) => t > 540).length}  unfinished ${ends.none || 0}`);
  console.log(`  endings: ${Object.entries(ends).map(([k, v]) => `${k} ${pct(v, R.length)}`).join(', ')}   comeback after the first hit ${pct(back, hit.length)}   clock in deadlock ${(100 * R.reduce((x, r) => x + r.deadlock * r.time, 0) / T.reduce((a, b) => a + b, 0)).toFixed(1)}% of play`);
  const sc = {}; for (const r of R) { const w = Math.max(0, r.winner), k = `${r.missiles[w]}-${r.missiles[1 - w]}`; sc[k] = (sc[k] || 0) + 1; }
  console.log(`  missile score (winner first): ${Object.entries(sc).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v, R.length)}`).join(', ')}`);
}
// Value a unit returned per credit spent on it, relative to everything else in the same matches.
function worthIn(R, u) {
  let v = 0, c = 0, tv = 0, tc = 0;
  for (const r of R) for (const x of COMBAT_UNITS) { const val = r.value[x] || 0, cost = (r.spent[0][x] || 0) + (r.spent[1][x] || 0); tv += val; tc += cost; if (x === u) { v += val; c += cost; } }
  return c ? (v / c / (tv / tc)).toFixed(2) : '-';
}
const JOBS = {
  ladder() {
    const S = list('skills', '0.05,0.25,0.5,0.75,1').map(Number), jobs = [];
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) for (let k = 0; k < N; k++) jobs.push(...pair({ i, j }, { skill: S[i] }, { skill: S[j] }, { map: MAPS[k % MAPS.length].id }));
    return [jobs, (R) => {
      const W = {}; for (const r of R) { const a = won(r); for (const [x, y, w] of [[r.tag.i, r.tag.j, a], [r.tag.j, r.tag.i, !a]]) { const c = (W[x + ',' + y] ||= [0, 0]); c[1]++; if (w) c[0]++; } }
      console.log('row beats column'); table(S, S, (a, b) => { const c = W[S.indexOf(a) + ',' + S.indexOf(b)]; return c ? pct(...c) : '.'; });
      pace(R);
    }];
  },
  bots() {
    const B = list('bots', 'novice,casual,solid,expert'), S = list('skills', '0.05,0.25,0.5,0.75,1').map(Number), jobs = [];
    for (const b of B) for (const s of S) for (let k = 0; k < N; k++) jobs.push(...pair({ b, s }, { bot: b }, { skill: s }, { map: MAPS[k % MAPS.length].id }));
    return [jobs, (R) => { console.log('stand-in win rate against AI skill'); table(B, S, (b, s) => { const l = R.filter((r) => r.tag.b === b && r.tag.s === s); return pct(l.filter(won).length, l.length); }); }];
  },
  ops() {
    const B = list('bots', 'casual'), O = list('ops', OPS.map((o) => o.id).join()), D = list('diff', 'veteran'), jobs = [];
    for (const b of B) for (const id of O) for (const d of D) for (let k = 0; k < N; k++) {
      const op = OPS.find((o) => o.id === id), kit = kitFor(op, b), cfg = opConfig(op, d, kit, seedOf());
      if (flag.shift) cfg.ai[1].skill = Math.max(0.03, Math.min(1, cfg.ai[1].skill + +flag.shift));
      if (flag.level) cfg.ai[1].level = +flag.level;
      if (flag.income) cfg.sides[1].mods.income = +flag.income;
      if (flag.map) cfg.map = flag.map;
      jobs.push({ tag: { b, id, d, a: 0 }, map: cfg.map, seed: cfg.seed, sides: cfg.sides, ctrl: [{ bot: b }, cfg.ai[1]], rules: cfg.rules });
    }
    return [jobs, (R) => {
      for (const d of D) { console.log(`win rate, ${DIFFICULTY[d].name}`); table(O, B, (id, b) => { const l = R.filter((r) => r.tag.b === b && r.tag.id === id && r.tag.d === d); return pct(l.filter(won).length, l.length); }, 9); }
      pace(R);
    }];
  },
  pace() {
    const jobs = []; for (let k = 0; k < N; k++) for (const m of MAPS) jobs.push(...pair({ m: m.id }, { skill: SKILL }, { skill: SKILL }, { map: m.id }));
    return [jobs, (R) => {
      pace(R, `skill ${SKILL} against itself`);
      const left = R.filter((r) => r.winner === 0).length; console.log(`  left side wins ${pct(left, R.length)} (noise +-${Math.round(100 / Math.sqrt(R.length))}%)`);
      console.log('  by map: ' + MAPS.map((m) => { const l = R.filter((r) => r.map === m.id); return `${m.id} ${quant(l.map((r) => r.time), 0.5)}s left ${pct(l.filter((r) => r.winner === 0).length, l.length)}`; }).join('  '));
      console.log(`  actions per minute ${Math.round(R.reduce((x, r) => x + r.acts[0] + r.acts[1], 0) / R.length / 2)}   ms per tick, both sides ${(R.reduce((x, r) => x + r.ms, 0) / R.length).toFixed(3)}   units deployed per side ${(R.reduce((x, r) => x + r.stats[0].deployed + r.stats[1].deployed, 0) / R.length / 2).toFixed(1)}`);
    }];
  },
  units() {
    const jobs = [];
    for (let k = 0; k < N; k++) for (const m of MAPS) jobs.push(...pair({}, { skill: SKILL, deck: randomDeck() }, { skill: SKILL, deck: randomDeck() }, { map: m.id }));
    return [jobs, (R) => {
      const V = {}, C = {}, W = {}, St = {};
      let tv = 0, tc = 0;
      for (const r of R) {
        for (const u in r.value) V[u] = (V[u] || 0) + r.value[u];
        for (const sd of [0, 1]) { for (const u in r.spent[sd]) C[u] = (C[u] || 0) + r.spent[sd][u]; for (const u of r.decks[sd]) { const w = (W[u] ||= [0, 0]); w[1]++; if (r.winner === sd) w[0]++; } }
      }
      for (const u of COMBAT_UNITS) { tv += V[u] || 0; tc += C[u] || 0; const s = (St[UNITS[u].from] ||= [0, 0]); s[0] += V[u] || 0; s[1] += C[u] || 0; }
      console.log('unit        value/credit   share of spending   win rate in deck');
      for (const u of [...COMBAT_UNITS].sort((a, b) => V[b] / C[b] - V[a] / C[a])) console.log(`${u.padEnd(12)}${((V[u] || 0) / (C[u] || 1) / (tv / tc)).toFixed(2).padStart(8)}${pct(C[u] || 0, tc).padStart(16)}${pct(...W[u]).padStart(18)}`);
      console.log('structures: ' + Object.keys(STRUCTURES).map((s) => `${s} value ${(St[s][0] / St[s][1] / (tv / tc)).toFixed(2)} spending ${pct(St[s][1], tc)}`).join('   '));
    }];
  },
  // One side leans on a unit, the other plays the same deck its own way. Near 50% is healthy.
  favour() {
    const U = list('units', COMBAT_UNITS.join()), jobs = [];
    for (const u of U) for (let k = 0; k < N; k++) for (const m of MAPS) { let deck; do deck = randomDeck(); while (!deck.includes(u)); jobs.push(...pair({ u }, { skill: SKILL, persona: { fav: [u] } }, { skill: SKILL, persona: { fav: [] } }, { map: m.id, deck })); }
    return [jobs, (R) => { for (const u of U) { const l = R.filter((r) => r.tag.u === u); let c = 0, t = 0; for (const r of l) { c += r.spent[r.tag.a][u] || 0; for (const x in r.spent[r.tag.a]) t += r.spent[r.tag.a][x]; } console.log(`${u.padEnd(12)} wins ${pct(l.filter(won).length, l.length).padStart(4)} of ${l.length}   its share of spending ${pct(c, t)}   value per credit ${worthIn(l, u)}`); } }];
  },
  commanders() {
    const jobs = [];
    for (let i = 0; i < COMS.length; i++) for (let j = i + 1; j < COMS.length; j++) for (let k = 0; k < N; k++) jobs.push(...pair({ i, j }, { skill: SKILL, commander: COMS[i] }, { skill: SKILL, commander: COMS[j] }, { map: MAPS[k % MAPS.length].id }));
    return [jobs, versus(COMS)];
  },
  openings() {
    const O = Object.keys(OPENINGS), jobs = [];
    for (let i = 0; i < O.length; i++) for (let j = i + 1; j < O.length; j++) for (let k = 0; k < N; k++) jobs.push(...pair({ i, j }, { skill: SKILL, persona: { opening: O[i] } }, { skill: SKILL, persona: { opening: O[j] } }, { map: MAPS[k % MAPS.length].id, deck: [['rifle', 'rocket', 'scorcher', 'dingo', 'bastion', 'wasp'], ['rifle', 'dingo', 'hailstorm', 'rocket', 'kestrel', 'wasp']][k % 2] }));
    return [jobs, versus(O)];
  },
  personas() {
    const P = Object.keys(RIVALS), jobs = [], of = (id) => ({ skill: SKILL, persona: RIVALS[id].persona, deck: RIVALS[id].deck, commander: RIVALS[id].commander });
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) for (let k = 0; k < N; k++) jobs.push(...pair({ i, j }, of(P[i]), of(P[j]), {}));
    return [jobs, versus(P)];
  },
};
function versus(names) {
  return (R) => {
    const W = {}, all = names.map(() => [0, 0]);
    for (const r of R) for (const [x, y, w] of [[r.tag.i, r.tag.j, won(r)], [r.tag.j, r.tag.i, !won(r)]]) { const c = (W[x + ',' + y] ||= [0, 0]); c[1]++; all[x][1]++; if (w) { c[0]++; all[x][0]++; } }
    table(names, [...names.map((n) => n), 'overall'], (a, b) => (b === 'overall' ? pct(...all[names.indexOf(a)]) : a === b ? '.' : pct(...W[names.indexOf(a) + ',' + names.indexOf(b)])));
    pace(R);
  };
}
// What a player of this standard would bring: whatever is unlocked by then, chosen with more or less care.
const STAPLES = ['rifle', 'rocket', 'bastion'];
function kitFor(op, bot) {
  const units = [...START_UNITS], commanders = ['voss'];
  for (const o of OPS) { if (o === op) break; if (o.reward.unit) units.push(o.reward.unit); if (o.reward.commander) commanders.push(o.reward.commander); }
  if (bot === 'novice') return { deck: [...START_UNITS], commander: 'voss' };
  // Fill the deck so that everything the rival brings has an answer or two, with cheap, sturdy cards first.
  const foe = RIVALS[op.rival].deck, care = { casual: 0.9, solid: 0.35, expert: 0.1 }[bot], deck = [], all = COMBAT_UNITS;
  const plain = (u) => all.reduce((x, v) => x + MATCHUP[u][v], 0) / all.length;
  const answers = (d) => foe.reduce((x, v) => { const l = d.map((u) => MATCHUP[u][v]).sort((p, q) => q - p); return x + (l[0] || 0) + (l[1] || 0) * 0.6; }, 0) / foe.length;
  const score = (u) => answers([...deck, u]) + plain(u) * 0.5 + (UNITS[u].layer === 'air' && deck.filter((x) => UNITS[x].layer !== 'air').length < 4 ? -1 : 0) + (STAPLES.includes(u) ? 0.25 : 0) + (rnd() - 0.5) * care;
  while (deck.length < 6) { const l = units.filter((u) => !deck.includes(u)).map((u) => [u, score(u)]).sort((p, q) => q[1] - p[1]); deck.push(l[0][0]); }
  return { deck, commander: pick(commanders) };
}

if (!JOBS[report]) { console.log(HELP); process.exit(report ? 1 : 0); }
const t0 = performance.now(), [jobs, print] = JOBS[report]();
print(await runAll(jobs, Math.min(3, +(flag.workers || 3))));
console.log(`${jobs.length} matches in ${((performance.now() - t0) / 1000).toFixed(0)}s`);
