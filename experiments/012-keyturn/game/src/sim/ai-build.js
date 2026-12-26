// The production layer: what to spend the next credits on, or what to save for.
import { CELLS, dist } from './hex.js';
import { UNITS, STRUCTURES, RULES, COMBAT_UNITS, versus } from './data.js';
import { fight } from './ai-fight.js';
import { travel, clsOf, rateVs } from './ai-geo.js';
import { clamp, lerp } from './ai-look.js';
import { lot, doorstep, sortie, shelter } from './ai-plan.js';

const P = 44, Q = 49; // two hexes five apart, for fights on paper
const paper = (type, cell, frac = 1) => ({ type, hp: UNITS[type].hp * frac, max: UNITS[type].hp, cost: UNITS[type].cost, cell, rank: 0, guard: 1, stun: 0 });
const bundle = (type, cell, credits) => {
  const n = credits / UNITS[type].cost, out = [];
  for (let i = 0; i < Math.floor(n); i++) out.push(paper(type, cell));
  const part = n - Math.floor(n);
  if (part > 0.15) out.push(paper(type, cell, part));
  return out;
};
// MATCHUP[a][b]: how equal money in a fares against b, -1..1.
export const MATCHUP = {};
for (const a of COMBAT_UNITS) MATCHUP[a] = {};
for (const a of COMBAT_UNITS) for (const b of COMBAT_UNITS) {
  if (a > b) continue;
  const m = a === b ? 0 : fight(bundle(a, P, 330), bundle(b, Q, 330), { seconds: 22 }).margin;
  MATCHUP[a][b] = m; MATCHUP[b][a] = -m;
}
const GENERAL = {};
for (const a of COMBAT_UNITS) GENERAL[a] = COMBAT_UNITS.reduce((x, b) => x + MATCHUP[a][b], 0) / COMBAT_UNITS.length;

// What the paper fights miss, learned from match results: chasing is hard, mending and armour last.
const FEEL = { wasp: -0.4, swift: -0.1, hailstorm: 0.1, longbow: -0.15, kestrel: -0.05, bastion: 0.2, tender: 0.2, rocket: 0.15, marksman: 0.15, runner: 0.05 };
const LIKING = [0.75, 0.4, 0.2];
const GHOSTS = { barracks: ['rifle', 'rocket'], factory: ['bastion', 'dingo'], airfield: ['wasp', 'kestrel'] };

export const OPENINGS = {
  standard: ['harvester', 'barracks', 'unit', 'harvester'],
  greedy: ['harvester', 'barracks', 'harvester', 'unit'],
  rush: ['barracks', 'unit', 'unit', 'harvester'],
  armour: ['factory', 'unit', 'harvester'],
  wings: ['harvester', 'airfield', 'unit', 'barracks'],
  motor: ['harvester', 'factory', 'unit', 'harvester'],
};
export function pickOpening(side, tr, rand) {
  const p = tr.p, from = (s) => side.deck.filter((u) => UNITS[u].from === s).length;
  // Their own first moves, when they have them: a list to choose from, so that no two matches need start alike.
  if (p.opening) return Array.isArray(p.opening) ? p.opening[Math.floor(rand() * p.opening.length)].filter((x) => !UNITS[x] || x === 'harvester' || side.deck.includes(x)) : OPENINGS[p.opening];
  if (tr.s < 0.1) return ['barracks', 'unit'];
  const w = {
    standard: 2, greedy: Math.max(0, p.greed - 0.3) * 4, rush: p.aggression * 1.4 * (from('barracks') > 1 ? 1 : 0.3),
    armour: p.aggression * from('factory') * 0.3, motor: from('factory') * 0.4, wings: p.air * from('airfield') * 0.35,
  };
  if (tr.s < 0.45) w.greedy = 0;
  let r = rand() * Object.values(w).reduce((a, b) => a + b, 0);
  for (const k in w) { r -= w[k]; if (r <= 0) return OPENINGS[k]; }
  return OPENINGS.standard;
}

const value = (l) => l.reduce((x, r) => x + r.cost * (0.3 + 0.7 * r.frac), 0);

// One purchase, or null to wait.
export function shop(W, mem, tr, rand) {
  const me = W.me, sim = W.sim, side = W.side;
  for (const v of W.foes) mem.seen[v.type] = 1;
  const mix = threatsAhead(W, mem, tr);
  const gapVal = value(W.foes) - value(W.mine);
  const list = [];
  const harvesters = W.myHarvesters.length, built = Object.values(me.structures).some((x) => x > 0);
  // They are at the door, or on their way with everything they have, and we have nothing to show for it: troops first, plans later.
  const camp = tr.door ? doorstep(W) : null, pressed = tr.door && gapVal > 45 && (camp || (!W.foeHarvesters.length && W.foes.filter((v) => v.d.dmg && !v.air && dist(v.at, W.home) <= 7).length > 1));
  if (pressed && built && mem.opening?.[0] !== tr.p.shield) mem.opening = null; // what they are known for still comes
  // Nobody grows a harvester in front of somebody who goes straight for troops: match those first.
  const bold = tr.door && W.time < 40 && !W.foeHarvesters.length && Object.values(W.foeStructures).some((x) => x > 0) && value(W.mine) <= value(W.foes);
  if (bold && mem.opening?.[0] === 'harvester') {
    const n = mem.opening.findIndex((x) => x !== 'harvester'), i = mem.opening.findIndex((x) => x === 'unit' || UNITS[x]?.dmg);
    if (i > 0) mem.opening.splice(i + 1 - n, 0, ...mem.opening.splice(0, n)); else if (built) mem.opening = null;
  }
  const step = mem.opening?.[0];
  if (step) {
    // A plan of one's own is not dropped at the first shot, only when the base is in danger or the moment has passed.
    const named = tr.p.opening && !OPENINGS[tr.p.opening], danger = W.foes.filter((v) => v.d.dmg && dist(v.at, W.home) <= 4).length > W.mine.length + 1;
    if (named ? W.time > 65 || danger : W.time > 50 || gapVal > 90) mem.opening = null;
    else if (step === 'harvester') {
      if (harvesters >= RULES.harvester.max) mem.opening.shift(); else return tryBuy(W, mem, { t: 'deploy', unit: 'harvester' });
    } else if (STRUCTURES[step]) {
      if (me.structures[step] > 0 || !me.deck.some((u) => UNITS[u].from === step)) mem.opening.shift(); else return tryBuy(W, mem, { t: 'build', structure: step });
    } else if (UNITS[step]) {
      const from = UNITS[step].from;
      // No aircraft of ours takes off into guns that were made for it.
      if (UNITS[step].layer === 'air' && flak(W) > 0) { mem.opening.shift(); return null; }
      if (me.structures[from] <= 0) return tryBuy(W, mem, { t: 'build', structure: from });
      return me.structures[from] >= 1 ? tryBuy(W, mem, { t: 'deploy', unit: step, to: destination(W, mem, tr, step) }) : null;
    }
  }
  // Harvesters: money now against money later.
  if (harvesters < RULES.harvester.max && W.time > tr.thinkMoney * (harvesters ? 2.4 : 1)) {
    const left = clamp(175 - W.time, 30, 135);
    let s = (RULES.harvester.income * left * 0.9 * me.mods.income - RULES.harvester.cost) / RULES.harvester.cost;
    s += (tr.p.greed - 0.4) * 0.9 - clamp(gapVal / 85, -0.4, 2);
    if (W.T < 14 && W.lead <= 0) s -= 0.7;
    if (W.foes.some((v) => W.map.fields[side].some((c) => dist(c, v.at) <= 3))) s -= 1.2;
    list.push({ cost: RULES.harvester.cost, s: s * lerp(0.6, 1, tr.s), slot: 'harvester', cmd: { t: 'deploy', unit: 'harvester' } });
  }

  if (W.mine.length < RULES.unitCap) for (const type of me.deck) {
    const from = UNITS[type].from, ready = me.structures[from] >= 1, started = me.structures[from] > 0;
    // Money for the first unit of an opening goes to the building that is already there.
    if (step === 'unit' && built && !started) continue;
    const s = worthOf(W, mem, tr, type, mix, camp) - (started ? 0 : extraStructure(W, tr, from, type) + (pressed && built && W.credits < STRUCTURES[from].cost + UNITS[type].cost ? 1.2 : 0));
    if (ready) list.push({ cost: UNITS[type].cost, s, slot: from, cmd: { t: 'deploy', unit: type, to: destination(W, mem, tr, type) } });
    else if (!started) list.push({ cost: STRUCTURES[from].cost + UNITS[type].cost, now: STRUCTURES[from].cost, s, slot: from, cmd: { t: 'build', structure: from } });
  }
  if (!list.length) return null;
  const reserve = mem.keep || 0, rate = sim.incomeRate(side), patience = lerp(0.6, 1, tr.s) * tr.saver / (1 + Math.max(0, gapVal) / 120);
  for (const o of list) {
    o.s += (rand() - 0.5) * tr.whim;
    const short = Math.max(0, o.cost + reserve - W.credits, 0) / rate;
    const wait = Math.max(short, me.cd[o.slot] || 0);
    o.v = o.s > 0 ? o.s * Math.exp(-wait / patience) : o.s - wait * 0.05;
    if (W.T < 16 && W.T > 1 && wait > W.T - 3) o.v -= 0.4;
  }
  list.sort((a, b) => b.v - a.v);
  const best = list[0];
  // A full purse earns nothing: once it is brimming, buy the best thing on hand.
  // Nor does it after the launch: what was saved for one burst goes out while it can still turn a key.
  const flush = W.credits > RULES.creditCap * 0.62 || (camp && mem.plan.dig && W.lead < 0 && W.T > 3 && W.T < 12);
  // Newcomers who would be shot as they step out of the base wait inside, as money, until there is enough for one burst.
  // Meanwhile the next best card may do, or another building, so that the burst is a bigger one.
  const penned = camp && mem.plan.dig && !flush;
  for (const o of flush || penned ? list : [best]) {
    if (penned && (o.v < best.v - 0.8 || (o.cmd.t === 'deploy' ? !worthwhile(W, mem, tr, o.cmd.unit, camp) : W.credits < o.cost + reserve))) continue;
    if (W.credits - (flush ? 0 : reserve) < (o.now ?? o.cost) || (me.cd[o.slot] || 0) > 0) continue;
    const c = tryBuy(W, mem, o.cmd);
    if (c) return c;
  }
  return null;
}
// Would a newcomer live to matter: does it reach the shelter and last there, or are there enough of them to go straight out?
function worthwhile(W, mem, tr, type, camp) {
  if (type === 'harvester') return false;
  const d = UNITS[type], air = d.layer === 'air', c = shelter(W, { type, cls: clsOf[type], air, at: W.home }), door = W.sim._spawnCell(W.side, air ? 1 : 0, c);
  // One volley as it steps out and whatever hits it on the way, then ten seconds of waiting.
  let shot = 0;
  for (const v of camp) if (door >= 0 && dist(v.at, door) <= v.d.range) shot += v.d.dmg * versus(v.type, type) + rateVs(v.type, type) * dist(door, c) * d.move;
  if (shot + W.threat[clsOf[type] * CELLS + c] * 10 < d.hp * 0.8) return true;
  const ready = Object.values(W.me.structures).filter((x) => x >= 1).length, n = Math.min(Math.floor(W.credits / d.cost), ready * 3);
  return sortie(W, [...W.mine.filter((m) => m.frac > 0.4 && dist(m.at, W.home) <= 4), ...Array.from({ length: n }, () => paper(type, W.home))], camp) > tr.door;
}
function tryBuy(W, mem, cmd) {
  if (cmd.t === 'build') return W.credits >= STRUCTURES[cmd.structure].cost ? cmd : null;
  return W.sim.deployBlock(W.side, cmd.unit) ? null : cmd;
}
// Notes what a purchase was for, so a newcomer has a job from its first step.
export function bought(mem, tr, cmd, time, id) {
  if (cmd.unit === 'runner') mem.ran = time;
  if (id && cmd.to >= 0) mem.roles[id] = tr.p.raiders && UNITS[cmd.unit].move < 0.6 && cmd.to === mem.plan.yard ? { k: 'raid', goal: cmd.to, pin: 1, fresh: 1 } : { k: 'fight', goal: cmd.to, fresh: 1 };
  const step = mem.opening?.[0];
  if (!step) return;
  if ((cmd.t === 'build' && cmd.structure === step) || (cmd.t === 'deploy' && (cmd.unit === step || (cmd.unit !== 'harvester' && step === 'unit')))) mem.opening.shift();
}

// What we expect to face: what is on the field, plus what their buildings can make.
function threatsAhead(W, mem, tr) {
  const mix = {};
  for (const v of W.foes) mix[v.type] = (mix[v.type] || 0) + v.cost * (0.4 + 0.6 * v.frac);
  const seen = Object.keys(mem.seen);
  for (const st in GHOSTS) if (W.foeStructures[st] > 0) {
    const known = seen.filter((u) => UNITS[u].from === st), l = known.length ? known : GHOSTS[st];
    for (const u of l) mix[u] = (mix[u] || 0) + 38 / l.length;
  }
  const total = Object.values(mix).reduce((a, b) => a + b, 0) || 1;
  for (const k in mix) mix[k] /= total;
  return mix;
}

function worthOf(W, mem, tr, type, mix, camp) {
  const d = UNITS[type], n = W.mine.filter((r) => r.type === type).length, count = W.mine.length;
  const ground = W.mine.filter((r) => !r.air && r.role?.k !== 'mend').length;
  let counter = 0;
  // A camp is a known army standing in a known place: ask what the same money in this card would do to all of it.
  if (camp) counter = sortie(W, bundle(type, P, value(camp)), camp.map((v) => ({ ...v, cell: Q })), 22);
  else for (const v in mix) counter += mix[v] * MATCHUP[type][v];
  let s = 0.95 + counter * tr.match * (camp ? Math.max(tr.counter, 0.7) : tr.counter) + GENERAL[type] * 0.5 + (FEEL[type] || 0) * tr.feel * tr.counter;
  // Fit with the army already out there.
  if (W.foes.length > 1 && count > 1 && tr.counter > 0.5) {
    const A = W.mine.map((r) => ({ ...r, cell: P })), B = W.foes.map((r) => ({ ...r, cell: Q }));
    const before = fight(A, B), base = before.lostB - before.lostA;
    A.push(paper(type, P));
    const after = fight(A, B);
    s += clamp((after.lostB - after.lostA - base) / d.cost, -1, 1.6) * 0.38;
  }
  const need = Math.ceil(W.keys.length / 2);
  if (d.layer === 'air') { s += (tr.p.air - 0.3) * 0.5; if (ground < need) s -= tr.feet * (need - ground); }
  else if (ground < need) s += 0.3 + (d.move < 1 ? 0.12 : -0.1);
  // Commanders have favourites: named ones, or else the first cards of their deck.
  s += tr.p.fav ? (tr.p.fav.includes(type) ? tr.taste : 0) : (LIKING[W.me.deck.indexOf(type)] || 0) * tr.taste;
  // One courier per countdown is plenty; they do not last in a brawl.
  if (type === 'runner') s += (n ? -0.5 - n * 0.4 : W.time - (mem.ran ?? -99) < 45 ? -0.5 : 0.35) + (tr.p.patience - 0.4) * 0.5;
  // A shield truck needs somebody to shield, first of all the unit it is meant for.
  if (type === 'aegis') s += (count >= 3 && ground >= 3 ? 0.75 : -0.6) - n * 1.1 - (tr.p.shield && !W.mine.some((r) => r.type === tr.p.shield) ? 2 : 0);
  if (type === 'tender') s += (count >= 3 ? 0.85 : -0.5) - n * 0.9;
  if (d.setup) s -= Math.max(0, n - 0.35 * count) * 0.5 + (count < 2 ? 0.4 : 0);
  if (type === 'colossus') s -= n * 0.5 + (count < 2 ? 0.3 : 0);
  if (tr.p.harass > 0.6 && d.move < 0.6 && W.foeHarvesters.length) s += 0.25;
  // The army they are known for: a share of what they field, made good whenever it falls behind.
  const want = tr.p.mix?.[type];
  if (want) s += clamp((want - share(W, type)) / want, -0.6, 1) * tr.known * (camp ? 0.4 : 1) * (d.layer === 'air' ? clamp(1 - 2 * flak(W)) : 1);
  s -= n * tr.crowd * tr.counter;
  // Late in the cycle only things that arrive in time count.
  if (W.T < 18 && W.T > 0) {
    const t = Math.min(...W.keys.map((k) => travel(W.geo, type, W.home, k.cell))) + d.move;
    if (t > W.T - 1.5) s -= 0.5; else if (d.layer !== 'air' && W.lead <= 0) s += 0.25;
  }
  return s;
}
// How much of what they have in the field is there to shoot aircraft.
const flak = (W) => value(W.foes.filter((v) => v.d.vs.air > 1.3)) / Math.max(1, value(W.foes));
function share(W, type) {
  let all = 60, own = 0;
  for (const t in W.me.stats.fielded) if (t !== 'harvester') { const c = W.me.stats.fielded[t] * UNITS[t].cost; all += c; if (t === type) own += c; }
  return own / all;
}
function extraStructure(W, tr, from, type) {
  const built = Object.values(W.me.structures).filter((x) => x > 0).length;
  if (!built) return UNITS[type].layer === 'air' ? 0.5 : from === 'factory' ? 0.12 : 0;
  return clamp(tr.thrift - W.time / 300, 0.05, tr.thrift);
}

// Send new units somewhere useful straight away: a loose key first, then the fight.
function destination(W, mem, tr, type) {
  const roles = Object.values(mem.roles), d = UNITS[type], plan = mem.plan;
  if (plan.dig) return shelter(W, { type, cls: clsOf[type], air: d.layer === 'air', at: W.home });
  if (plan.posture === 'regroup') return plan.focus;
  if (plan.gather >= 0) return plan.gather;
  if (tr.p.raiders && d.move < 0.6 && roles.filter((r) => r.k === 'raid').length < tr.p.raiders) return W.yard;
  // Somebody who builds a fortress starts with the ground floor.
  if (tr.p.fort && W.den >= 0 && !roles.some((r) => r.goal === W.den) && W.keys.some((k) => k.cell === W.den && k.near < 2)) return W.den;
  if (d.layer !== 'air' && !d.setup && type !== 'aegis') {
    let best = -1, bs = 0;
    for (const k of W.keys) {
      if (k.owner === 0 || (tr.p.fort && !lot(W).includes(k)) || roles.some((r) => r.k === 'hold' && r.goal === k.cell)) continue;
      const t = travel(W.geo, type, W.home, k.cell), s = k.worth - t * 2 - k.near * 12;
      if (s > bs) { bs = s; best = k.cell; }
    }
    if (best >= 0) return best;
  }
  const focus = plan.focus;
  if (focus === W.away) return W.keys.reduce((a, k) => (dist(k.cell, W.home) < dist(a.cell, W.home) ? k : a)).cell;
  return focus;
}
