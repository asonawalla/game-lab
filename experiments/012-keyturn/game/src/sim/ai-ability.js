// When and where to use the commander. Every option is priced in credits and has to beat its cost.
import { CELLS, WITHIN, DIST, dist } from './hex.js';
import { RULES } from './data.js';
import { RATE, BASE_RATE } from './ai-geo.js';
import { chance, clamp, lerp, MISSILE } from './ai-look.js';

// How much of the expected effect usually comes about: people step out of the light, and freezing or
// speeding up a fight only pays if the fight goes on.
const SURE = { lance: 0.5, emp: 1, overdrive: 0.45, repair: 0.8, pod: 1, lockout: 1 };
const still = (v) => (v.moving ? 0.35 : 1);

// `foresee(cell)` asks the look-ahead what a strike there would change, in credits. Null when not thinking ahead.
export function cast(W, mem, tr, foresee) {
  const c = W.commander, me = W.me;
  mem.keep = 0;
  if (me.abilityCd > 0) mem.ready = W.time;
  if (me.abilityCd > 5) return null;
  const ideas = [];
  ({ lance, repair, pod, emp, overdrive, lockout })[c.ability](W, c, tr, (cell, v) => ideas.push({ cell, v }));
  if (!ideas.length) return null;
  ideas.sort((a, b) => b.v - a.v);
  if (foresee) {
    ideas.length = Math.min(ideas.length, 4);
    if (ideas[0].v > c.cost * 0.8) for (const i of ideas) i.v = i.v * (1 - tr.trust) + foresee(i.cell) * tr.trust;
    ideas.sort((a, b) => b.v - a.v);
  }
  // Lockout only matters at the very end of a countdown, so its price is put aside in good time.
  if (c.ability === 'lockout' && tr.s > 0.08 && W.lead < 1 && W.lead > -3 && W.T < 17 && me.abilityCd < W.T - 1) mem.keep = c.cost;
  // The longer it sits unused, the less perfect the moment has to be, and right after a hit there is no time to
  // be choosy. A lockout is about the clock alone, so it never gets cheaper.
  const patience = c.ability === 'lockout' ? 1 : lerp(1, 0.4, clamp((W.time - (mem.ready ?? 0)) / 45)) * (W.time - (mem.sore ?? -99) < 18 ? 0.65 : 1);
  const pick = ideas[0], bar = (c.cost / SURE[c.ability]) * lerp(1.55, tr.bar, tr.ability) * patience;
  if (pick.v < bar) { if (pick.v > bar * 0.75 && me.abilityCd < 3 && tr.s > 0.5) mem.keep = Math.min(c.cost, 40); return null; }
  if (me.abilityCd > 0) { if (tr.s > (mem.plan.dig ? 0.06 : 0.5)) mem.keep = c.cost; return null; }
  if (me.credits < c.cost) { if (tr.s > (mem.plan.dig ? 0.06 : 0.4)) mem.keep = c.cost; return null; }
  return { pr: 20 + pick.v * 0.2, cmd: { t: 'ability', cell: pick.cell } };
}

function hurtValue(v, dmg) {
  const d = Math.min(v.hp, dmg * (v.guard < 1 ? v.guard : 1));
  return v.worth * (d / v.max) * (d >= v.hp ? 1.35 : 1.05 - 0.5 * v.frac);
}
function spots(W) { const set = new Set(); for (const l of [W.foes, W.foeHarvesters]) for (const v of l) for (const c of WITHIN[1][v.at]) set.add(c); return set; }

function lance(W, c, tr, add) {
  for (const cell of spots(W)) {
    let v = 0;
    for (const l of [W.foes, W.foeHarvesters]) for (const f of l) {
      const g = dist(f.at, cell);
      if (g <= 1) v += hurtValue(f, g ? c.edge : c.dmg) * lerp(1, still(f), tr.s);
    }
    add(cell, v);
  }
}
function repair(W, c, tr, add) {
  const seen = new Set();
  for (const r of W.mine) for (const cell of WITHIN[1][r.at]) {
    if (seen.has(cell)) continue; seen.add(cell);
    let v = 0;
    for (const m of W.mine) {
      if (dist(m.at, cell) > c.radius) continue;
      const hot = W.threat[m.cls * CELLS + m.at] > 5, total = c.rate * c.time;
      // Under fire the whole amount soaks up damage, not just what is missing now.
      v += m.cost * (Math.min(total, 1 - m.frac) + (hot && m.frac < 0.8 ? 0.12 : 0)) * (hot ? 1.45 : 0.6);
    }
    add(cell, v);
  }
}
function pod(W, c, tr, add) {
  const T = W.T, land = c.delay + RULES.turnTime;
  for (const k of W.keys) {
    if (k.owner === 0 || k.jam > 0) continue;
    const swing = MISSILE * (chance(W.lead + (k.owner === 1 ? 2 : 1)) - chance(W.lead));
    const guards = W.foes.filter((v) => RATE[v.type][0] > 0 && dist(v.at, k.cell) <= v.d.range + 1).length, sat = W.foes.some((v) => !v.air && v.at === k.cell);
    if (sat) continue;
    const inTime = T > land + 0.3 || W.deadlock, late = T < land + lerp(9, 3.2, tr.s) || W.deadlock;
    const v = inTime && late ? swing * clamp(1 - guards * 0.18, 0.2, 1) : 24 - guards * 8;
    add(k.cell, v);
  }
  for (const cell of spots(W)) {
    if (!W.sim.free(cell)) continue;
    let v = 34, hot = 0;
    for (const f of [...W.foes, ...W.foeHarvesters]) {
      const g = dist(f.at, cell);
      if (g <= 1 && !f.air) v += hurtValue(f, c.dmg) * still(f);
      if (g <= 2) { v += (RATE.rifle[f.cls] / f.max) * f.worth * 4 * (f.d.setup ? 1.6 : 1); hot += RATE[f.type][0]; }
    }
    if (W.mine.some((m) => dist(m.at, cell) <= 3)) v += 8; else v -= hot * 0.35;
    add(cell, v);
  }
}
function emp(W, c, tr, add) {
  for (const cell of spots(W)) {
    // Frozen machines are worth nothing to somebody who is not there to use the time.
    if (!W.mine.some((m) => m.d.dmg && dist(m.at, cell) <= 3)) continue;
    let v = 0;
    for (const f of W.foes) {
      if (dist(f.at, cell) > c.radius || f.stun > 0.5) continue;
      const secs = f.cls === 0 ? c.stunInf : c.stun;
      let ours = 0;
      for (const m of W.mine) if (DIST[m.at * CELLS + f.at] <= m.d.range + 1) ours += RATE[m.type][f.cls];
      let dmg = 0;
      for (const m of W.mine) if (DIST[m.at * CELLS + f.at] <= f.d.range + 1) dmg = Math.max(dmg, (RATE[f.type][m.cls] / m.max) * m.cost);
      if (ours || dmg) v += Math.min(f.worth * 0.8, (dmg * 1.1 + ((ours * 0.6) / f.max) * f.worth) * secs * 0.75) * lerp(1, still(f), 0.6);
    }
    if (W.T < c.stun && W.T > c.delay && tr.s > 0.5) for (const k of W.keys) if (dist(k.cell, cell) <= 1 && k.turning === 1) v += 60;
    add(cell, v);
  }
}
function overdrive(W, c, tr, add) {
  let v = 0;
  for (const m of W.mine) {
    let r = 0;
    for (const f of W.foes) if (dist(f.at, m.at) <= m.d.range + 1) r = Math.max(r, (RATE[m.type][f.cls] / f.max) * f.worth);
    if (dist(m.at, W.away) <= m.d.range + 1) r = Math.max(r, 5 * tr.p.aggression + 2, BASE_RATE[m.type] * 0.26);
    v += r * c.time * 0.75;
  }
  // A dash for the keys when the clock is against us.
  if (W.lead <= 0 && W.T < 8 && W.T > 2) for (const k of W.keys) if (k.owner !== 0 && k.mineEta > W.T - 2 && k.mineEta / c.speed < W.T - 1.3) { v += 90; break; }
  add(-1, v);
}
function lockout(W, c, tr, add) {
  const T = W.T;
  // Already winning the count: keep it, unless one of them is about to take a key off us.
  if (W.lead > 0 && !W.keys.some((k) => k.owner === 0 && (k.turning === 1 || k.foeEta + 0.6 < T))) return;
  for (const k of W.keys) {
    if (k.owner !== 1 || k.jam > 0) continue;
    const gain = MISSILE * (chance(W.lead + 1) - chance(W.lead));
    const guards = W.foes.filter((v) => dist(v.at, k.cell) <= 1 && !v.air).length;
    const v = T < c.time - 0.3 && T > 0.4 ? gain * (T < lerp(7.5, 4.5, tr.s) ? 1.35 : 0.7) + guards * 6 : 12;
    add(k.cell, v);
  }
}
