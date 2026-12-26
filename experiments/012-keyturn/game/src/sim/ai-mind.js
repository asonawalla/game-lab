// Turns instinct (ai-units.js) into judgement: tries the instinctive orders, a few plans for the whole
// army and small changes to single units in the look-ahead, and keeps whatever comes out best.
import { CELLS, WITHIN, NEIGHBORS, dist } from './hex.js';
import { rateVs, steps } from './ai-geo.js';
import { begin, dream, goals, hunts, ids, slotOf, addZone, dropZone, setRush } from './ai-dream.js';
import { clamp } from './ai-look.js';
import { perch } from './ai-plan.js';

const N = 64;
const curG = new Int16Array(N), curH = new Int16Array(N), bestG = new Int16Array(N), bestH = new Int16Array(N), fresh = new Float64Array(N), came = new Int16Array(N);
const copy = (g, h) => { goals.set(g); hunts.set(h); };

// Strikes we have noticed, ours and theirs, that have yet to land.
export function pending(W, noticed) {
  const s = W.sim.s, out = [];
  for (const z of s.zones) {
    const own = z.side === W.side;
    if (!own && !noticed(z)) continue;
    out.push({ k: z.k, t: z.t, cell: z.cell, side: own ? 0 : 1, who: own ? W.commander.id : W.foeCommander.id });
  }
  for (const h of s.hits) if (h.type === 'longbow' && (h.side === W.side || h.t > 0.35)) out.push({ k: 'shell', t: h.t, cell: h.cell, side: h.side === W.side ? 0 : 1, who: 'voss' });
  return out;
}

function current(W) {
  for (let i = 0; i < ids.length; i++) {
    const r = W.byId.get(ids[i]), o = r.order;
    curH[i] = -1; curG[i] = r.at;
    if (o.k === 'move') curG[i] = o.cell;
    else if (o.k === 'attack') { if (o.id === 'base') curG[i] = W.away; else curH[i] = slotOf.get(o.id) ?? -1; }
  }
}
function apply(list) {
  for (const { cmd } of list) for (const id of cmd.ids || []) {
    const i = slotOf.get(id);
    if (i == null) continue;
    if (cmd.t === 'move') { goals[i] = cmd.cell; hunts[i] = -1; }
    else if (cmd.t === 'stop') { goals[i] = curG[i]; hunts[i] = -1; }
    else if (cmd.target === 'base') { goals[i] = -2; hunts[i] = -1; }
    else hunts[i] = slotOf.get(cmd.target) ?? -1;
  }
}

// What it costs us in attention to switch from the current orders to the plan under test: one toll per
// separate command, and more for units that were given an order a moment ago, so nobody dithers.
function bother(W, mem, tr, n) {
  let c = 0;
  for (let i = 0; i < n; i++) {
    if (hunts[i] === curH[i] && (hunts[i] >= 0 || goals[i] === curG[i])) continue;
    c += tr.calm * fresh[i];
    if (came[i] >= 0 && hunts[i] < 0) { const r = W.byId.get(ids[i]); if (steps(W.geo, r.type, came[i], goals[i]) < steps(W.geo, r.type, r.at, goals[i])) c += tr.about; }
    let shared = false;
    for (let j = 0; j < i && !shared; j++) shared = hunts[j] === hunts[i] && (hunts[i] >= 0 || goals[j] === goals[i]) && !(hunts[j] === curH[j] && (hunts[j] >= 0 || goals[j] === curG[j]));
    if (!shared) c += tr.stir;
  }
  return c;
}

export function ponder(W, mem, tr, instinct, rand, noticed, dreams) {
  const near = W.foes.length + W.foeHarvesters.length;
  if (!dreams || !W.mine.length || !near) return instinct;
  // Pinned jobs are settled. The rest is planned around them.
  const pin = (id) => !!mem.roles[id]?.pin, sure = [], open = [];
  for (const o of instinct) {
    const l = (o.cmd.ids || []).filter(pin);
    if (l.length) sure.push(l.length === o.cmd.ids.length ? o : { pr: o.pr, cmd: { ...o.cmd, ids: l } });
    if (l.length < (o.cmd.ids || []).length) open.push(l.length ? { pr: o.pr, cmd: { ...o.cmd, ids: o.cmd.ids.filter((id) => !pin(id)) } } : o);
  }
  instinct = open;
  begin(W, pending(W, noticed), tr, mem.plan.focus);
  const n = ids.length, tick = W.sim.s.tick;
  W.focus = mem.plan.focus;
  current(W);
  copy(curG, curH); apply(sure); curG.set(goals); curH.set(hunts);
  for (let i = 0; i < n; i++) { const u = W.byId.get(ids[i]).u; fresh[i] = clamp(1 - (tick - (mem.told[ids[i]] ?? -999)) / tr.settle); came[i] = u.last >= 0 && tick - u.lastT < 80 ? u.last : -1; if (goals[i] === -2) curG[i] = W.away; }
  const secs = W.T > 0 && W.T < 13 ? clamp(W.T + 1.2, 6, 14) : tr.reach;
  let left = dreams;
  const judge = () => { left--; return tr.now * dream(secs, 0) + (1 - tr.now) * dream(secs, 1) - bother(W, mem, tr, n); };
  copy(curG, curH);
  let best = judge();
  const stay = best;
  bestG.set(curG); bestH.set(curH);
  const keep = (bar) => { const v = judge(); if (v > best + bar) { best = v; bestG.set(goals); bestH.set(hunts); return true; } return false; };
  apply(instinct);
  for (let i = 0; i < n; i++) if (goals[i] === -2) goals[i] = W.away;
  keep(tr.instinct);

  // Whole-army ideas.
  const troops = [], fort = tr.p.fort, ideas = [];
  for (let i = 0; i < n; i++) { const q = mem.roles[ids[i]]; if (q?.k !== 'mend' && !q?.pin) troops.push(i); }
  if (troops.length > 1) {
    for (const k of W.keys) if (!fort || k.owner === 0 || W.lead <= 0) ideas.push(k.cell);
    ideas.push(W.home);
    if (!fort) { ideas.push(-1); if (W.foes.length < W.mine.length) ideas.push(W.away); }
  }
  const first = Math.floor(rand() * Math.max(1, ideas.length));
  for (let q = 0; q < ideas.length && left > dreams * 0.55; q++) {
    const idea = ideas[(first + q) % ideas.length];
    copy(bestG, bestH);
    for (const i of troops) {
      if (idea === -1) { const p = prey(W, i); if (p >= 0) hunts[i] = p; }
      else { const r = W.byId.get(ids[i]); if (idea !== W.home || dist(r.at, W.home) > 2) { goals[i] = r.d.setup && idea !== W.home ? perch(W, r, idea) : idea; hunts[i] = -1; } }
    }
    keep(1.5);
  }
  // Then nudge one unit at a time.
  for (let guard = 0; left > 0 && guard < 60; guard++) {
    const i = Math.floor(rand() * n), r = W.byId.get(ids[i]);
    if (pin(ids[i])) continue;
    const c = option(W, r, i, rand);
    if (fort && c != null && astray(W, c < -1 ? cellOf(W, -2 - c) : c)) continue;
    if (c == null || (c >= 0 && bestH[i] < 0 && bestG[i] === c)) continue;
    copy(bestG, bestH);
    if (c < -1) { hunts[i] = -2 - c; if (bestH[i] === hunts[i]) continue; } else { goals[i] = c; hunts[i] = -1; }
    keep(0.5);
  }
  mem.outlook = +best.toFixed(1);
  return sure.concat(commands(W, instinct, best - stay));
}

// Somebody who sits on his keys does not wander more than three hexes from one.
const astray = (W, c) => { let d = 9; for (const k of W.keys) if (k.owner === 0 || W.lead <= 0) d = Math.min(d, dist(c, k.cell)); return d > 3 && dist(c, W.home) > 2; };
const cellOf = (W, slot) => { const v = W.byId.get(foeAt(W, slot)); return v ? v.at : W.away; };

function prey(W, i) {
  const r = W.byId.get(ids[i]);
  let b = -1, bs = 0;
  for (const l of [W.foes, W.foeHarvesters]) for (const v of l) {
    const gap = Math.max(0, dist(r.at, v.at) - r.d.range), wait = gap ? Math.max(0, W.threat[r.cls * CELLS + v.at] - rateVs(v.type, r.type)) : 0; // guns beside it that would welcome us
    const s = (rateVs(r.type, v.type) * v.worth) / v.hp / (1 + 0.35 * gap) - (wait * r.cost * 0.5) / r.hp;
    if (s > bs) { bs = s; b = slotOf.get(v.id) ?? -1; }
  }
  return b;
}
// One thing this unit might do instead: a hex, or -2 - slot to hunt somebody.
function option(W, r, i, rand) {
  const x = rand();
  if (r.d.setup && x < 0.45) return perch(W, r, x < 0.2 ? W.focus : W.keys[Math.floor(rand() * W.keys.length)].cell);
  if (x < 0.25 && !r.air) return W.keys[Math.floor(rand() * W.keys.length)].cell;
  if (x < 0.45) { const p = prey(W, i); return p < 0 ? null : -2 - p; }
  if (x < 0.55) return r.at;
  if (x < 0.65) { const c = WITHIN[1][W.home][1 + Math.floor(rand() * 5)]; return c == null || !W.sim.passable(c, r.air ? 1 : 0) ? null : c; }
  if (x < 0.8) {
    // Step back to the quietest hex around.
    let b = null, bs = Infinity;
    for (const c of WITHIN[3][r.at]) {
      if (!W.sim.passable(c, r.air ? 1 : 0)) continue;
      const s = W.threat[r.cls * CELLS + c] + steps(W.geo, r.type, r.at, c) * 2.5 + steps(W.geo, r.type, c, W.home) * 0.8 + rand() * 3;
      if (s < bs) { bs = s; b = c; }
    }
    return b;
  }
  const ring = rand() < 0.5 ? NEIGHBORS[r.at] : WITHIN[2][r.at], c = ring[Math.floor(rand() * ring.length)];
  return W.sim.passable(c, r.air ? 1 : 0) ? c : null;
}

// The difference between what our units are doing and what we now want, as commands.
function commands(W, instinct, gain) {
  const groups = new Map(), pr = {};
  for (const o of instinct) for (const id of o.cmd.ids || []) pr[id] = o.pr;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (bestH[i] === curH[i] && (bestH[i] >= 0 || bestG[i] === curG[i])) continue;
    const r = W.byId.get(id), at = bestG[i], hunt = bestH[i] >= 0 ? foeAt(W, bestH[i]) : 0;
    if (bestH[i] >= 0 && !hunt) continue;
    // Somebody already stands on the key we want: an enemy, who has to go first, or a friend, who may need relief.
    const on = !hunt && !r.air && W.geo.keyIndex[at] >= 0 ? W.sim.unit(W.sim.occ[0][at]) : null, seat = on && on.to < 0 && on.id !== id ? on : null;
    const target = hunt || (seat && seat.side !== W.side && rateVs(r.type, seat.type) > 0 ? seat.id : 0);
    let key, cmd;
    if (target) { if (r.order.k === 'attack' && r.order.id === target) continue; key = 'a' + target; cmd = { t: 'attack', ids: [], target }; }
    else if (at === W.away) { key = 'b'; cmd = { t: 'attack', ids: [], target: 'base' }; }
    else if (seat && seat.side === W.side && seat.hp < seat.maxHp * 0.5 && r.frac > seat.hp / seat.maxHp + 0.3) { key = 'r' + id; cmd = { t: 'move', ids: [], cell: at, relief: true }; }
    else { key = 'm' + at; cmd = { t: 'move', ids: [], cell: at }; }
    const g = groups.get(key) || { pr: 0, cmd };
    g.cmd.ids.push(id); g.pr = Math.max(g.pr, (pr[id] || 6) + Math.min(20, gain * 0.2)) + 1;
    groups.set(key, g);
  }
  return [...groups.values()];
}
function foeAt(W, slot) { for (const [id, s] of slotOf) if (s === slot) return W.byId.has(id) ? id : 0; return 0; }

// What using the commander here would change, on top of the plan just chosen.
export function foresight(W, tr) {
  const c = W.commander, value = () => { copy(bestG, bestH); return tr.now * dream(tr.reach, 0) + (1 - tr.now) * dream(tr.reach, 1); };
  const plain = value();
  return (cell) => {
    if (c.ability === 'overdrive') { setRush(c.time); const v = value() - plain; setRush(W.me.overdrive); return v; }
    addZone({ k: c.ability, t: c.delay ?? c.time, cell, side: 0, who: c.id });
    const v = value() - plain;
    dropZone();
    return v;
  };
}
