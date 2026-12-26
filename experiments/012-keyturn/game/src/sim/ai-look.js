// What the opponent can see: only what a person looking at the same screen could.
// Never read the other side's credits, queue, cooldowns or orders here or anywhere else in ai-*.js.
import { CELLS, WITHIN, DIST, dist } from './hex.js';
import { UNITS, RULES, COMMANDERS } from './data.js';
import { geoOf, clsOf, airborne, RATE, gunRate, steps } from './ai-geo.js';

const threat = new Float64Array(3 * CELLS); // damage per second waiting at each hex, by class
const REACH = [1, 0.55, 0.18];

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;

export const hash = (a, b, c) => { let t = Math.imul(a + 0x9e37, 0x85ebca6b) ^ Math.imul(b + 0x79b9, 0xc2b2ae35) ^ Math.imul(c + 1, 0x27d4eb2f); t ^= t >>> 15; t = Math.imul(t, 0x2c1b3c6d); t ^= t >>> 12; return (t >>> 0) / 4294967296; };
// Nobody thinks of everything all the time. Whether something is on this commander's mind is settled
// anew every few seconds, with a chance that grows with skill, so no habit switches on at one rung.
export const minded = (W, what, p) => p >= 1 || (p > 0 && hash(Math.floor(W.time / 9), what, W.side) < p);

// How likely we are to be the one launching, given our keys minus theirs.
const CHANCE = [0, 0.06, 0.42, 0.88, 1];
export const chance = (diff) => CHANCE[clamp(diff, -2, 2) + 2];

export const MISSILE = 260; // what one launch is worth, in credits
// Keys only pay out at zero, so they matter more the closer the clock gets.
export const soon = (T) => 0.1 + 0.9 * Math.exp(-Math.max(0, T - 5) / 13);

function record(u, foe) {
  const d = UNITS[u.type], at = u.to >= 0 ? u.to : u.from;
  return {
    id: u.id, type: u.type, d, cls: clsOf[u.type], air: airborne[u.type],
    hp: u.hp, max: u.maxHp, frac: u.hp / u.maxHp, rank: u.rank, cost: d.cost * (1 + 0.15 * u.rank),
    cell: u.cell, at, moving: u.to >= 0, stun: u.stun, still: u.still, worth: d.cost * (1 + 0.15 * u.rank),
    order: foe ? null : u.order, target: foe ? 0 : u.target, guard: 1, u,
  };
}

export function look(sim, side) {
  const s = sim.s, me = s.sides[side], foe = s.sides[1 - side], map = sim.map, geo = geoOf(map);
  const W = {
    sim, side, map, geo, time: sim.time, me, credits: me.credits, commander: COMMANDERS[me.commander],
    foeCommander: COMMANDERS[foe.commander], home: map.bases[side], away: map.bases[1 - side],
    foeStructures: foe.structures, foeRush: foe.overdrive, baseHp: me.baseHp, foeBaseHp: foe.baseHp,
    mine: [], foes: [], myHarvesters: [], foeHarvesters: [], keys: [], threat,
    den: geo.den[side], yard: geo.yard[side], mulMe: me.mods.dmg, crate: s.crate.cell, mulFoe: foe.mods.dmg,
  };
  for (const u of s.units) {
    if (u.hp <= 0) continue;
    const r = record(u, u.side !== side);
    if (u.type === 'harvester') (u.side === side ? W.myHarvesters : W.foeHarvesters).push(r);
    else (u.side === side ? W.mine : W.foes).push(r);
  }
  W.byId = new Map();
  for (const l of [W.mine, W.foes, W.myHarvesters, W.foeHarvesters]) for (const r of l) W.byId.set(r.id, r);

  // The clock. In flight the current launch is settled, so think about the next one.
  const q = s.silo;
  W.deadlock = q.phase === 'deadlock';
  W.T = q.phase === 'flight' ? q.t + sim.rule('nextTimer') : q.phase === 'deadlock' ? 0 : q.t;
  W.flight = q.phase === 'flight' ? q.by : -1;
  W.lead = 0;
  for (const k of s.keys) {
    W.keys.push({ cell: k.cell, owner: k.owner === side ? 0 : k.owner < 0 ? -1 : 1, turning: k.turn > 0 ? (k.turner === side ? 0 : 1) : -1, turn: k.turn, jam: k.jam });
    W.lead += k.owner === side ? 1 : k.owner < 0 ? 0 : -1;
  }
  guards(W);
  threats(W);
  return W;
}

function guards(W) {
  const ground = W.map.terrain;
  for (const l of [W.mine, W.foes]) for (const r of l) {
    if (r.cls === 0 && ground[r.cell] === '+') r.guard *= RULES.cover;
    if (r.type !== 'aegis' && l.some((a) => a.type === 'aegis' && a.stun <= 0 && dist(a.cell, r.cell) <= UNITS.aegis.aura)) r.guard *= RULES.aegis;
  }
}
function threats(W) {
  threat.fill(0);
  for (const v of W.foes) {
    if (v.stun > 1.2 || !v.d.dmg) continue;
    const rate = RATE[v.type], mul = W.mulFoe * (1 + RULES.rankDmg * v.rank), far = Math.min(6, v.d.range + 2);
    const quick = v.d.move < 0.7 ? 1.25 : v.d.setup ? 0.5 : 1;
    for (const c of WITHIN[far][v.at]) {
      const g = DIST[c * CELLS + v.at];
      let w = g <= v.d.range ? 1 : REACH[g - v.d.range] * quick;
      if (g < v.d.minRange) w = 0.1;
      if (v.d.setup && v.moving) w *= 0.6;
      for (let k = 0; k < 3; k++) threat[k * CELLS + c] += rate[k] * mul * w;
    }
  }
  const g = gunRate();
  for (const c of WITHIN[RULES.baseGun.range + 1][W.away]) {
    const w = DIST[c * CELLS + W.away] <= RULES.baseGun.range ? g : g * 0.15;
    for (let k = 0; k < 3; k++) threat[k * CELLS + c] += w;
  }
}

// Seconds for a unit to reach a hex.
export const eta = (W, r, cell) => (steps(W.geo, r.type, r.at, cell) + (r.moving ? 0.5 : 0)) * r.d.move + Math.max(0, r.stun);
