// Does every rival still play like themselves? Plays them at the skill of their own operation against the
// stand-ins and measures the one habit each is known for, plus manners all of them should have.
//   node tools/characters.mjs [--rivals ives,quill] [--n 40] [--seed 1] [--diff veteran] [--skill 0.8] [--bots casual,solid]
//   node tools/characters.mjs --manners 1 ...   orders per unit, turning back, lone deaths, open home keys
import { fileURLToPath } from 'node:url';
import { Sim } from '../game/src/sim/sim.js';
import { UNITS } from '../game/src/sim/data.js';
import { dist } from '../game/src/sim/hex.js';
import { OPS, RIVALS, START_UNITS, opConfig } from '../game/src/meta/campaign.js';
import { makeBot } from './bots.mjs';

const S = 1, F = 0, air = (t) => UNITS[t].layer === 'air', veh = (t) => UNITS[t].cls === 'veh';
const DECKS = { inf: ['rifle', 'rocket', 'scorcher', 'marksman', 'runner'], veh: ['bastion', 'dingo', 'hailstorm', 'longbow', 'aegis'], air: ['wasp', 'kestrel', 'swift', 'anvil', 'rifle'] };

// One match against a stand-in, with everything the checks below need.
export function observe({ rival, seed, diff = 'veteran', skill, bot, deck, map }) {
  const op = OPS.find((o) => o.rival === rival), level = OPS.indexOf(op), cfg = opConfig(op, diff, { deck: deck || START_UNITS, commander: 'voss' }, seed);
  if (deck) cfg.sides[0].deck = deck;
  if (skill != null) cfg.ai[1].skill = skill;
  if (map) cfg.map = map;
  const sim = new Sim(cfg), who = makeBot(bot || (!level ? 'novice' : level < 5 ? 'casual' : 'solid'), sim, 0, seed * 31 + 5), home = sim.map.bases[S], away = sim.map.bases[F];
  const m = { rival, seed, first: {}, spent: {}, baseDmg: 0, raidAt: null, harvesters: 0, behind: 0, turned: 0, rounds: 0, pushes: 0, keys: 0, casts: [], seat: 0, seatN: 0, screen: 0, screenN: 0, guard: 0, guardN: 0, two: 0, twoN: 0, double: 0, far: 0, farN: 0,
    unitSecs: 0, orders: 0, back: 0, crowd: 0, turns: 0, deaths: 0, lone: 0, homeOpen: 0, left: 0, pack: 0, blank: 0, stuck: 0, lost: 0, answered: 0, trail: 0, camp: 0, reply: [], ahead: 0 };
  const hb = sim.hurtBase.bind(sim), issue = sim.issue.bind(sim), track = new Map(), given = [];
  sim.hurtBase = (side, dmg, by, how) => { const b = sim.s.sides[side].baseHp; hb(side, dmg, by, how); if (by === S && how === 'units') m.baseDmg += b - sim.s.sides[side].baseHp; };
  sim.issue = (side, cmd) => {
    const r = issue(side, cmd);
    if (side === S && r.ok) {
      if (cmd.ids) { m.orders += cmd.ids.length; for (const id of cmd.ids) given.push([sim.time, id]); }
      if (cmd.t === 'ability' && hitAt != null) { m.reply.push(sim.time - hitAt); hitAt = null; }
      if (cmd.t === 'ability') m.casts.push({ T: sim.s.silo.t, lead: sim.keyCount(S) - sim.keyCount(F), cell: cmd.cell, near: sim.army(S).filter((u) => dist(u.cell, cmd.cell) <= 3).length });
    }
    return r;
  };
  let hitAt = null, snap = null, owned = null, push = false, lead0 = null, both = 0;
  while (!sim.s.over && sim.time < 480) {
    who.tick();
    const T0 = sim.s.silo.t, before = sim.s.silo.phase === 'count' ? new Map(sim.s.keys.map((k) => [k.cell, k.owner === S && (sim.unit(sim.occ[0][k.cell])?.still ?? 0) > 0.4 ? sim.occ[0][k.cell] : 0])) : null;
    sim.step();
    const T = sim.s.silo.t, t = sim.time, mine = sim.army(S), foes = sim.army(F), keys = sim.s.keys, counting = sim.s.silo.phase === 'count';
    for (const e of sim.events) {
      if (e.type === 'deploy' && e.side === S) { m.first[e.unit] ??= t; m.spent[e.unit] = (m.spent[e.unit] || 0) + UNITS[e.unit].cost; }
      if (e.type === 'key' && e.side === S) m.keys++;
      if (e.type === 'death' && e.side === F && e.unit === 'harvester') m.harvesters++;
      if (e.type === 'death' && e.side === S && e.unit !== 'harvester') {
        m.deaths++;
        if (!mine.some((u) => u.id !== e.id && dist(u.cell, e.cell) <= 3) && foes.filter((v) => dist(v.cell, e.cell) <= 4).length >= 2) m.lone++;
      }
      if (e.type === 'reserves' && e.side === S) hitAt = t;
      if (e.type === 'launch') {
        m.rounds++; if (push) m.pushes++; if (both >= 2) m.double++; both = 0; if (!m.rounds0 && (m.rounds0 = 1) && !m.keys) m.blank = 1;
        if (e.by === F) m.lost++;
        if (snap != null && snap < 0) { m.behind++; if (e.by === S) m.turned++; } snap = null; owned = null; push = false; lead0 = null;
      }
    }
    sim.events.length = 0;
    // Stepping off an owned key with an enemy about and nobody to take over.
    if (before) for (const k of keys) { const was = before.get(k.cell), u = was && sim.unit(was); if (u && u.side === S && u.to >= 0 && u.from === k.cell && u.p < 0.3 && !track.get('off' + u.id + k.cell + Math.floor(t))) { track.set('off' + u.id + k.cell + Math.floor(t), 1); if (k.owner === S && u.hp > u.maxHp * 0.45 && foes.some((v) => !air(v.type) && dist(v.cell, k.cell) <= 4) && !mine.some((w) => w !== u && !air(w.type) && (w.order.cell === k.cell || dist(w.cell, k.cell) <= 1))) m.left++; } }
    if (counting) {
      if (T0 > 10 && T <= 10) snap = sim.keyCount(S) - sim.keyCount(F);
      if (T0 > 30 && T <= 30) { owned = new Set(keys.filter((k) => k.owner === S).map((k) => k.cell)); lead0 = sim.keyCount(S) - sim.keyCount(F); }
      if (T0 > 20 && T <= 20 && lead0 < 0) { if (mine.filter((u) => u.hp > u.maxHp * 0.5).length >= 2 || push) { m.trail++; if (push) m.answered++; } else lead0 = 0; }
      // A push: at least two of them, and half the army, at a key that was not theirs half a minute before the launch.
      if (owned && !push) for (const k of keys) if (!owned.has(k.cell)) { const n = mine.filter((u) => dist(u.cell, k.cell) <= 2).length; if (n >= 2 && n >= mine.length * 0.45) { push = true; if (lead0 < 0 && T <= 20) m.answered++; break; } }
    }
    for (const u of mine) {
      const q = track.get(u.id);
      if (!q) { track.set(u.id, { at: u.cell, old: -1, t }); continue; }
      if (q.at !== u.cell) { if (q.old === u.cell && t - q.t < 5) m.back++; q.old = q.at; q.at = u.cell; q.t = t; }
      if (u.wait > 2 && !q.stuck) { q.stuck = 1; m.stuck++; } else if (!u.wait) q.stuck = 0;
    }
    if (sim.s.tick % 10) continue;
    m.unitSecs += mine.length * 0.5;
    m.camp += mine.filter((u) => u.order.k === 'idle' && u.to < 0 && !u.target && u.hp > u.maxHp * 0.92 && dist(u.cell, home) <= 1).length * 0.5;
    const last = new Set(given.filter(([x]) => t - x < 0.3).map((g) => g[1])).size; m.crowd = Math.max(m.crowd, last); if (last >= 5) m.turns++;
    given.splice(0, given.findIndex(([x]) => t - x < 1) < 0 ? given.length : given.findIndex(([x]) => t - x < 1));
    const prey = sim.s.units.filter((u) => u.side === F && u.type === 'harvester');
    if (m.raidAt == null && mine.filter((u) => UNITS[u.type].move < 0.6 && prey.some((h) => dist(h.cell, u.cell) <= 3)).length >= 2) m.raidAt = t;
    const near = keys.filter((k) => dist(k.cell, home) <= 4);
    if (counting && near.some((k) => k.owner !== S && k.jam <= 0 && !foes.some((v) => !air(v.type) && dist(v.cell, k.cell) <= 3) && !mine.some((u) => !air(u.type) && (u.cell === k.cell || (u.order.cell === k.cell && u.order.k === 'move'))) && mine.some((u) => !air(u.type) && dist(u.cell, k.cell) <= 5))) m.homeOpen += 0.5;
    for (const v of foes) if (mine.filter((u) => u.order.k === 'attack' && u.order.id === v.id && dist(u.cell, v.cell) > UNITS[u.type].range + 1).length > 2) m.pack += 0.5;
    if (t > 40 && mine.length >= 2) {
      const held = keys.filter((k) => k.owner === S);
      m.seatN++; if (held.some((k) => mine.some((u) => u.cell === k.cell && veh(u.type)))) m.seat++;
      for (const u of mine) if (u.hp > u.maxHp * 0.5) { m.farN++; m.far += dist(u.cell, away) <= 3 ? 1 : 0; }
    }
    for (const u of mine) if (u.type === 'longbow' && u.to < 0) { const v = foes.reduce((a, w) => Math.min(a, dist(w.cell, u.cell)), 99); if (v <= 7) { m.screenN++; if (mine.some((w) => w !== u && !air(w.type) && !UNITS[w.type].setup && foes.reduce((a, x) => Math.min(a, dist(x.cell, w.cell)), 99) < v)) m.screen++; } }
    for (const u of mine) if (u.type === 'colossus' && mine.some((w) => w.type === 'aegis')) { m.guardN++; if (mine.some((w) => w.type === 'aegis' && dist(w.cell, u.cell) <= 1)) m.guard++; }
    if (t > 20 && mine.length >= 3) { // one of them at a harvester, the base or a key that is not theirs, another busy at a key well away from it
      const deep = mine.filter((u) => prey.some((v) => dist(v.cell, u.cell) <= 2) || keys.some((k) => k.owner !== S && dist(k.cell, u.cell) <= 1) || dist(u.cell, away) <= 2);
      m.twoN++; if (deep.some((a) => deep.some((b) => dist(a.cell, b.cell) >= 4))) { m.two++; both += 0.5; }
    }
  }
  Object.assign(m, { won: sim.s.over?.winner === S ? 1 : 0, time: sim.time, launches: sim.s.sides[S].stats.missiles });
  return m;
}

const sum = (l, f) => l.reduce((x, r) => x + f(r), 0), mean = (l, f) => sum(l, f) / Math.max(1, l.length), share = (l, f) => mean(l, (r) => (f(r) ? 1 : 0)), per = (l, a, b) => sum(l, (r) => r[a]) / Math.max(1, sum(l, (r) => r[b]));
const spentOn = (l, f) => sum(l, (r) => sum(Object.entries(r.spent), ([u, c]) => (u !== 'harvester' && f(u) ? c : 0))) / Math.max(1, sum(l, (r) => sum(Object.entries(r.spent), ([u, c]) => (u !== 'harvester' ? c : 0))));
const pc = (x) => Math.round(x * 100) + '%';

// What each rival promises, as [what it is, value, the least it may be (or the most, when negative)].
export const SIGNATURE = {
  pell: (l) => [['rounds with a real attack on a key', per(l, 'pushes', 'rounds'), 0.6]],
  brandt: (l) => [['a Bastion inside 40 s', share(l, (r) => r.first.bastion < 40), 0.8], ['armour, by cost', spentOn(l, veh), 0.5]],
  quill: (l) => [['two raiders at a harvester by 28 s', share(l, (r) => r.raidAt != null && r.raidAt < 28), 0.7], ['harvesters destroyed per match', mean(l, (r) => r.harvesters), 0.9]],
  ives: (l) => [['lost counts turned round in ten seconds', per(l, 'turned', 'behind'), 0.3]],
  sato: (l) => [['aircraft, by cost', spentOn(l, air), 0.45], ['keys turned per match', mean(l, (r) => r.keys), 3]],
  grau: (l) => [['damage to your base per match', mean(l, (r) => r.baseDmg), -60], ['time with armour on a key of hers', per(l, 'seat', 'seatN'), 0.4]],
  moreau: (l) => [['Longbows, by cost', spentOn(l, (u) => u === 'longbow'), 0.18], ['guns with somebody in front', per(l, 'screen', 'screenN'), 0.6]],
  adeyemi: (l) => [['Blackouts per match', mean(l, (r) => r.casts.length), 1.5], ['of them with her own units close', mean(l.flatMap((r) => r.casts), (c) => (c.near ? 1 : 0)), 0.8]],
  kozlov: (l) => [['Anvils per match', mean(l, (r) => (r.spent.anvil || 0) / UNITS.anvil.cost), 2], ['damage to your base per match', mean(l, (r) => r.baseDmg), 300]],
  twins: (l) => [['rounds with two places hit at once', per(l, 'double', 'rounds'), 0.4]],
  okafor: (l) => [['a Colossus inside 50 s', share(l, (r) => r.first.colossus < 50), 0.75], ['time with an Aegis beside it', per(l, 'guard', 'guardN'), 0.4]],
  // Null is measured against three one-sided armies: how much more of the right answer than against the other two.
  null: (l) => { const of = (k, f) => spentOn(l.filter((r) => r.against === k), f); const right = { inf: (u) => u === 'scorcher' || u === 'marksman', veh: (u) => u === 'kestrel' || u === 'bastion', air: (u) => u === 'hailstorm' };
    return Object.keys(right).map((k) => [`right answer to ${k}, over the other two`, of(k, right[k]) - Object.keys(right).filter((o) => o !== k).reduce((x, o) => x + of(o, right[k]) / 2, 0), 0.1]); },
};
export function matchesFor(rival, n, seed = 1) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const s = (seed * 100003 + k * 7919 + rival.charCodeAt(0) * 131 + rival.charCodeAt(1)) >>> 0;
    if (rival === 'null') { const against = Object.keys(DECKS)[k % 3]; out.push({ rival, seed: s, deck: DECKS[against], against }); } else out.push({ rival, seed: s, bot: OPS.findIndex((o) => o.rival === rival) >= 5 ? ['solid', 'casual'][k % 2] : undefined });
  }
  return out;
}
export const check = (rival, list) => SIGNATURE[rival](list).map(([what, v, bar]) => ({ what, v, bar, ok: bar < 0 ? v <= -bar : v >= bar }));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const flag = {}; for (let i = 2; i < process.argv.length; i += 2) flag[process.argv[i].slice(2)] = process.argv[i + 1];
  const t0 = performance.now(), names = (flag.rivals || Object.keys(RIVALS).join()).split(','), n = +(flag.n || 40);
  for (const r of names) {
    const list = matchesFor(r, n, +(flag.seed || 1)).map((j) => ({ ...observe({ ...j, diff: flag.diff, skill: flag.skill && +flag.skill, map: flag.map, bot: flag.bots ? flag.bots.split(',')[j.seed % flag.bots.split(',').length] : j.bot }), against: j.against }));
    if (flag.manners) { const mins = sum(list, (q) => q.unitSecs) / 60; console.log(`${r.padEnd(8)} won ${pc(share(list, (q) => q.won)).padStart(4)} | per unit and minute: orders ${(sum(list, (q) => q.orders) / mins).toFixed(1)} back-steps ${(sum(list, (q) => q.back) / mins).toFixed(1)} | 5+ turn at once ${mean(list, (q) => q.turns).toFixed(1)} | lone deaths ${pc(per(list, 'lone', 'deaths'))} | home key open ${mean(list, (q) => q.homeOpen).toFixed(1)} s | left a held key ${mean(list, (q) => q.left).toFixed(1)} | 3+ chase one ${mean(list, (q) => q.pack).toFixed(1)} s | stuck ${mean(list, (q) => q.stuck).toFixed(1)} | behind at 30 s, attacked ${pc(per(list, 'answered', 'trail'))} of ${sum(list, (q) => q.trail)} | healthy units parked at the base ${(sum(list, (q) => q.camp) / mins / 0.6).toFixed(0)}% of unit time | power used ${mean(list.flatMap((q) => q.reply), (x) => x).toFixed(0)} s after a hit | two fronts ${pc(per(list, 'two', 'twoN'))} of the time, in ${pc(per(list, 'double', 'rounds'))} of rounds | first clock without a key ${pc(share(list, (q) => q.blank))}`); }
    else { console.log(`${r.padEnd(8)} won ${pc(share(list, (q) => q.won)).padStart(4)} of ${n}   ` + check(r, list).map((c) => `${c.ok ? '   ' : ' ! '}${c.what} ${Math.abs(c.bar) <= 1 ? pc(c.v) : c.v.toFixed(1)} (${c.bar < 0 ? 'max' : 'min'} ${Math.abs(c.bar) <= 1 ? pc(Math.abs(c.bar)) : Math.abs(c.bar)})`).join('  ')); }
  }
  console.log(`${((performance.now() - t0) / 1000).toFixed(0)} s`);
}
