// The opponent. It sees what you see (ai-look.js), thinks at a human pace, and acts through the same
// commands you do. Skill sets how often it looks, how fast it reacts, how many actions a minute it has
// and how carefully it weighs things. It never gets extra money or hidden information here.
import { TICK, RULES } from './data.js';
import { dist } from './hex.js';
import { look, clamp, lerp } from './ai-look.js';
import { keyWorths, makePlan } from './ai-plan.js';
import { orders, noticed, vet } from './ai-units.js';
import { ponder, foresight } from './ai-mind.js';
import { shop, bought, pickOpening } from './ai-build.js';
import { cast } from './ai-ability.js';

const ticks = (s) => Math.max(1, Math.round(s / TICK));

// Skill is what the menus and the ladder talk about; level is how well it actually plays. The bends in
// between are measured (tools/balance.mjs), so that equal steps in skill feel like equal steps in play.
const STEPS = [[0, 0], [0.1, 0.03], [0.2, 0.065], [0.35, 0.12], [0.5, 0.175], [0.65, 0.255], [0.8, 0.355], [1, 0.5], [1.3, 1]];
export function levelOf(skill) {
  const s = clamp(skill, 0, 1.3);
  for (let i = 1; i < STEPS.length; i++) if (s <= STEPS[i][0]) { const [a, x] = STEPS[i - 1], [b, y] = STEPS[i]; return x + ((s - a) / (b - a)) * (y - x); }
  return 1;
}

// Everything that separates a recruit from a marshal. `tune` overrides single traits and `level` skips the
// skill scale; the balance tools use both.
export function traitsOf({ skill = 0.5, persona = {}, tune, level = levelOf(skill) } = {}) {
  const s = clamp(level), curve = (a, b, e = 1) => lerp(a, b, s ** e), ramp = (a, b) => clamp((s - a) / (b - a));
  return {
    s, p: { aggression: 0.5, greed: 0.4, harass: 0.2, patience: 0.3, air: 0.3, ...persona },
    apm: Math.max(persona.drill ? 12 : 0, curve(10, 130, 0.95)), // actions per minute
    burst: curve(1, 4),             // actions saved up for a hectic moment
    react: curve(1.8, 0.25, 0.4),   // seconds between seeing and doing
    think: curve(3.2, 0.3, 0.36),   // seconds between looks at the battlefield
    plan: curve(8, 0.9, 0.4),       // seconds between changes of mind
    shop: curve(12, 0.4, 0.18),     // seconds between looks at the purse
    thinkMoney: 55 * (1 - s) ** 5,  // seconds before a harvester comes to mind
    noise: curve(22, 0.4, 0.5),     // misjudgement, in credits
    whim: curve(3, 0.06, 0.5),      // how arbitrary purchases are
    care: curve(0.2, 1, 0.6),       // how well it reads danger
    clock: clamp(s * 1.8),          // how well it plays the launch clock
    heed: clamp(0.4 + s * 2.2),     // chance of noticing that a key needs somebody
    counter: persona.study ? 1 : clamp(s * 1.7), // how much it answers what you build
    stir: curve(6, 2, 0.6),         // how much better an order must be before it is worth giving
    // Habits a weaker commander has only some of the time (see `minded`).
    guard: ramp(0.02, 0.16), escort: ramp(0.05, 0.3), loot: ramp(0.02, 0.15), raid: ramp(0.06, 0.3), lurk: ramp(0.1, 0.4), besiege: ramp(0.1, 0.32),
    focus: ramp(0.08, 0.62), mend: ramp(0.05, 0.5), dodge: ramp(0.1, 0.85), ability: clamp((s - 0.02) / 0.6, 0.05),
    dreams: Math.max(0, curve(-3, 24)), // futures imagined per look; below one, in some looks only
    // Tastes, found by playing versions of itself and the stand-ins against each other.
    thrift: 0.8, saver: 22, purse: 60, feet: 0.2, crowd: 0.16, match: 1.8, grab: 16, taste: 0.55, known: 1.4, feel: 1.5,
    now: 0.55, reach: 8, floor: 0.16, held: 8, ram: 0.2, drift: 0.5, heal: 0.5, calm: 34, settle: 90, about: 7, instinct: -3,
    trust: 0.5, bar: 0.9, regroup: -0.35, push: 1, band: 1, anchor: 1, door: persona.drill ? 0 : 0.1, // how clear a win has to be before they walk out into a camp; the drill knows no camps
    ...tune,
  };
}

export function aiUpdate(sim, side, params, mem) {
  const q = sim.s.silo, tr = traits(params, q.phase === 'count' && q.t < 13);
  if (!mem.v) {
    Object.assign(mem, { v: 2, tokens: 1, next: ticks(0.4), nextPlan: 0, nextShop: ticks(lerp(2.5, 0.4, tr.s)), queue: [], roles: {}, plan: null, nerve: {}, seen: {}, told: {}, keep: 0, acts: 0, hand: 0, beat: 0, base: sim.s.sides[side].baseHp });
    mem.opening = [...pickOpening(sim.s.sides[side], tr, () => sim.rand())];
  }
  const tick = sim.s.tick, looking = tick >= mem.next, buying = tick >= mem.nextShop;
  mem.tokens = Math.min(tr.burst, mem.tokens + (tr.apm / 60) * TICK);
  act(sim, side, mem, tr, tick);
  if (!looking && !buying) return;

  const rand = () => sim.rand(), jitter = () => 0.8 + rand() * 0.4;
  const W = look(sim, side);
  keyWorths(W, tr);
  // A missile landed on us. The reserves are open, so look at the purse and the big button at once.
  if (mem.base - W.baseHp >= RULES.missileDmg * 0.9) { mem.sore = W.time; mem.nextShop = Math.min(mem.nextShop, tick + ticks(tr.react)); }
  mem.base = W.baseHp;
  if (looking) {
    mem.next = tick + ticks(tr.think * jitter());
    // Everybody can read a clock: the moments that call for a decision get one, however slow the commander.
    const beat = W.T > 27 || W.T <= 0 ? 0 : W.T > 10 ? 1 : 2;
    // So do a key that changed hands, because whoever turned it is free for the next one, and a newcomer without a job.
    if (tick >= mem.nextPlan || !mem.plan || beat > mem.beat || W.lead !== mem.lead || tr.zeal || W.mine.some((r) => mem.roles[r.id]?.fresh ?? true)) { makePlan(W, mem, tr, rand); mem.nextPlan = tick + ticks(tr.plan * jitter()); }
    mem.beat = beat; mem.lead = W.lead;
    const dreams = tr.dreams < 1 ? +(rand() < tr.dreams) : Math.round(tr.dreams);
    const todo = vet(W, mem, tr, ponder(W, mem, tr, orders(W, mem, tr), rand, (z) => noticed(W, tr, z), dreams)), ahead = dreams > 0 && W.mine.length && W.foes.length && 'lance emp overdrive repair'.includes(W.commander.ability);
    const power = cast(W, mem, tr, ahead ? foresight(W, tr) : null);
    if (power) todo.push(power);
    line(mem, todo, tick, tick + ticks(tr.react * jitter()));
  }
  if (buying) {
    // The fuller the purse, the sooner we look at it again.
    // First moves of their own are rehearsed and come without a pause.
    mem.nextShop = tick + ticks((mem.opening?.length && Array.isArray(tr.p.opening) ? Math.min(1.4, tr.shop) : tr.shop) * jitter() * clamp(tr.purse / W.credits, 0.25, 1));
    if (!mem.plan) return;
    for (const r of W.mine) r.role = mem.roles[r.id];
    const cmd = mem.queue.some((q) => q.shop) ? null : shop(W, mem, tr, rand);
    if (cmd) mem.queue.push({ at: tick + ticks(tr.react * 0.7 * jitter()), pr: 18 + W.credits * 0.08, shop: 1, cmd });
  }
}

const known = new WeakMap();
function traits(params, final) {
  let t = known.get(params);
  if (!t) { const tr = traitsOf(params); known.set(params, (t = [tr, tr.p.steal ? zeal(tr) : tr])); }
  return t[final ? 1 : 0];
}
// Somebody who lives for the last seconds gives them everything: sharper than usual, never faster than a hand can go.
function zeal(tr) {
  const k = clamp(tr.s / 0.06), r = tr.s ** 0.5, better = (a, b, pick = Math.min) => lerp(a, pick(a, b), k);
  return { ...tr, zeal: 1, think: better(tr.think, lerp(1.4, 0.4, r)), react: better(tr.react, lerp(0.8, 0.2, r)), apm: better(tr.apm, lerp(40, 160, r), Math.max), burst: better(tr.burst, 3, Math.max), noise: better(tr.noise, 3), heed: lerp(tr.heed, 1, k) };
}

// Fresh orders replace the ones still waiting, but a decision taken again keeps its place: it is due when it
// was first due, and the longer it has waited the more it matters. Purchases already decided stay in line.
function line(mem, todo, tick, due) {
  const was = new Map();
  for (const q of mem.queue) if (q.cmd.ids && !q.wave) for (const id of q.cmd.ids) was.set(id, q);
  mem.queue = mem.queue.filter((q) => q.shop || q.wave);
  for (const o of todo) {
    o.at = due; o.since = tick;
    for (const id of o.cmd.ids || []) { const q = was.get(id); if (q && same(q.cmd, o.cmd)) { o.at = Math.min(o.at, q.at); o.since = Math.min(o.since, q.since); } }
    o.pr += (tick - o.since) * TICK * 5;
  }
  todo.sort((a, b) => b.pr - a.pr);
  for (const o of todo.slice(0, 6)) mem.queue.push({ at: o.at, since: o.since, pr: +o.pr.toFixed(2), cmd: o.cmd });
}
const same = (a, b) => a.t === b.t && (a.t === 'attack' ? a.target === b.target : a.cell === b.cell || (a.cell >= 0 && b.cell >= 0 && dist(a.cell, b.cell) <= 1));

// Carry out what has been decided, most important first, as fast as our fingers allow.
function act(sim, side, mem, tr, tick) {
  while (mem.queue.length && tick >= mem.hand) {
    let i = -1;
    for (let j = 0; j < mem.queue.length; j++) if (mem.queue[j].at <= tick && (mem.queue[j].wave || mem.tokens >= 1) && (i < 0 || mem.queue[j].pr > mem.queue[i].pr)) i = j;
    if (i < 0) return;
    const [q] = mem.queue.splice(i, 1);
    if (q.cmd.t === 'attack' && q.cmd.target !== 'base' && !sim.unit(q.cmd.target)) continue; // it died in the meantime
    if (!q.wave) { mem.tokens -= 1; mem.acts++; }
    mem.hand = tick + 2 + Math.floor(sim.rand() * 3);
    // One gesture for the whole group, but people set off one after another: the nearest first, the rest on their heels.
    if (q.cmd.ids?.length > 2) {
      const to = q.cmd.t === 'move' ? q.cmd.cell : q.cmd.target === 'base' ? sim.map.bases[1 - side] : sim.unit(q.cmd.target)?.cell;
      const ids = q.cmd.ids.filter((id) => sim.unit(id));
      if (to >= 0) ids.sort((a, b) => dist(sim.unit(a).cell, to) - dist(sim.unit(b).cell, to) || a - b);
      const n = Math.max(2, Math.ceil(ids.length / 3));
      if (ids.length > n) mem.queue.push({ at: tick + ticks(0.2 + sim.rand() * 0.25), since: q.since, pr: 99, wave: 1, cmd: { ...q.cmd, ids: ids.slice(n) } });
      q.cmd = { ...q.cmd, ids: ids.slice(0, n) };
    }
    const r = sim.issue(side, q.cmd);
    if (r.ok && q.shop) bought(mem, tr, q.cmd, tick * TICK, r.id);
    if (r.ok && q.cmd.t === 'ability') mem.next = Math.min(mem.next, tick + ticks(0.9)); // see what it did, and follow it up
    if (q.cmd.ids) for (const id of q.cmd.ids) mem.told[id] = tick;
  }
}
