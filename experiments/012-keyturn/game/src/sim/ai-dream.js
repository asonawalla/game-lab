// Look-ahead. A coarse, very fast copy of the rules that plays the next few seconds of the battle for a
// given set of destinations and says, in credits, how well that went for us. It guesses what the other
// side will do from what is visible; it never copies the real match state or the other side's orders.
import { CELLS, NEIGHBORS, DIST, X, Z } from './hex.js';
import { UNITS, RULES, COMMANDERS, versus } from './data.js';
import { gunRate, steps } from './ai-geo.js';
import { chance, MISSILE, soon } from './ai-look.js';

const NAMES = Object.keys(UNITS), INDEX = {};
NAMES.forEach((n, i) => { INDEX[n] = i; });
const LIKE = ['rifle', 'bastion', 'wasp', 'harvester'], K = NAMES.length; // one of each class
const f = (fn) => Float64Array.from(NAMES, (n) => fn(UNITS[n]));
const RANGE = f((d) => d.range), NEAR = f((d) => d.minRange), MOVE = f((d) => d.move), SETUP = f((d) => d.setup), TURN = f((d) => d.turn ?? RULES.turnTime);
const HEAL = f((d) => (d.heal ? d.heal / d.reload : 0)), AIR = f((d) => (d.layer === 'air' ? 1 : 0)), KIND = f((d) => (d.civilian ? 3 : { inf: 0, veh: 1, air: 2 }[d.cls])), CIV = f((d) => (d.civilian ? 1 : 0)), SPLASH = f((d) => d.splash);
const VS = new Float64Array(K * 4), DPS = new Float64Array(K * 4), BASE = f((d) => (d.dmg * (d.vs.base || 0)) / d.reload);
NAMES.forEach((n, i) => LIKE.forEach((v, j) => { VS[i * 4 + j] = versus(n, v); DPS[i * 4 + j] = (UNITS[n].dmg * versus(n, v)) / UNITS[n].reload; }));
const AEGIS = INDEX.aegis, ARTY = INDEX.longbow;

const M = 64, DT = 0.25;
const type = new Int8Array(M), side = new Int8Array(M), max = new Float64Array(M), worth = new Float64Array(M), mul = new Float64Array(M);
const hp0 = new Float64Array(M), cell0 = new Int16Array(M), to0 = new Int16Array(M), left0 = new Float64Array(M), stun0 = new Float64Array(M), still0 = new Float64Array(M), calm0 = new Float64Array(M);
const hp = new Float64Array(M), cell = new Int16Array(M), to = new Int16Array(M), left = new Float64Array(M), stun = new Float64Array(M), still = new Float64Array(M), calm = new Float64Array(M);
const from = new Int16Array(M), goal = new Int16Array(M), chase = new Int16Array(M), target = new Int16Array(M), pain = new Float64Array(M), shield = new Uint8Array(M);
const foeGoal = [new Int16Array(M), new Int16Array(M)], foeChase = [new Int16Array(M), new Int16Array(M)];
const occ = [new Int8Array(CELLS), new Int8Array(CELLS)];
const keyOwner = new Int8Array(8), keyTurner = new Int8Array(8), keyTurn = new Float64Array(8), keyJam = new Float64Array(8);
let n = 0, mine = 0, split = 0, W = null, zones = [], rush = [0, 0], taste = null, focus = 0;
export const ids = [];           // our unit ids, in slot order
export const goals = new Int16Array(M), hunts = new Int16Array(M); // the plan under test: hex to stand on, or slot to chase
export const slotOf = new Map();

export const addZone = (z) => { zones.push(z); };
export const dropZone = () => { zones.pop(); };
export const setRush = (secs) => { rush[0] = secs; };

export function begin(world, extra, traits, where) {
  W = world; taste = traits; focus = where; n = 0; ids.length = 0; slotOf.clear();
  const put = (r, s) => {
    if (n >= M) return;
    type[n] = INDEX[r.type]; side[n] = s; max[n] = r.max; worth[n] = r.worth; mul[n] = (s ? W.mulFoe : W.mulMe) * (1 + RULES.rankDmg * r.rank);
    hp0[n] = r.hp; stun0[n] = r.stun; still0[n] = r.still; calm0[n] = W.time - r.u.hitT;
    // A unit past the middle of a hop already counts as being on the next hex.
    cell0[n] = r.u.from; to0[n] = r.u.to; left0[n] = r.u.to >= 0 ? (1 - r.u.p) * r.d.move : 0;
    slotOf.set(r.id, n); n++;
  };
  for (const r of W.mine) { ids.push(r.id); put(r, 0); }
  mine = n;
  for (const r of W.myHarvesters) put(r, 0);
  split = n; // ours first, theirs after
  for (const r of W.foes) put(r, 1);
  for (const r of W.foeHarvesters) put(r, 1);
  zones = extra;
  rush = [W.me.overdrive, W.foeRush];
  guess();
}

// Two guesses at what they are up to: carry on as they are, or come at us.
function guess() {
  for (let i = split; i < n; i++) {
    const at = to0[i] >= 0 ? to0[i] : cell0[i];
    foeGoal[0][i] = foeGoal[1][i] = at; foeChase[0][i] = foeChase[1][i] = -1;
    if (CIV[type[i]]) continue;
    const onKey = !AIR[type[i]] && W.geo.keyIndex[at] >= 0;
    if (to0[i] >= 0) {
      const dx = X[to0[i]] - X[cell0[i]], dz = Z[to0[i]] - Z[cell0[i]];
      let best = at, bs = Infinity;
      const aim = (c, bias) => {
        const x = X[c] - X[cell0[i]], z = Z[c] - Z[cell0[i]], l = Math.hypot(x, z) || 1, cos = (x * dx + z * dz) / (l * 2);
        const s = l * (cos > 0.35 ? 1.6 - cos : 6) + bias;
        if (s < bs) { bs = s; best = c; }
      };
      if (!AIR[type[i]]) for (const k of W.keys) aim(k.cell, k.owner === 1 ? 2 : 0);
      for (let j = 0; j < split; j++) if (VS[type[i] * 4 + KIND[type[j]]] > 0.4) aim(to0[j] >= 0 ? to0[j] : cell0[j], 1.5);
      aim(W.home, 6); aim(W.away, 3);
      foeGoal[0][i] = foeGoal[1][i] = best;
    }
    if (onKey && to0[i] < 0) continue;
    let bs = 6.5, prey = -1;
    for (let j = 0; j < split; j++) {
      const v = VS[type[i] * 4 + KIND[type[j]]];
      if (!v) continue;
      const s = DIST[at * CELLS + (to0[j] >= 0 ? to0[j] : cell0[j])] - v * 1.5;
      if (s < bs) { bs = s; prey = j; }
    }
    foeChase[1][i] = prey;
    if (to0[i] < 0 && prey < 0 && !AIR[type[i]]) {
      let key = at, d = 7;
      for (const k of W.keys) if (k.owner !== 1) { const e = steps(W.geo, NAMES[type[i]], at, k.cell); if (e < d) { d = e; key = k.cell; } }
      foeGoal[1][i] = key;
    }
  }
}

const seat = (i, c) => { occ[AIR[type[i]]][c] = i + 1; };
const leave = (i, c) => { const o = occ[AIR[type[i]]]; if (o[c] === i + 1) o[c] = 0; };

function hop(i, g) {
  const c = from[i], L = AIR[type[i]], o = occ[L], foot = W.geo.foot, blocked = W.map.blocked;
  const far = L ? DIST[c * CELLS + g] : foot[c * CELLS + g];
  let best = -1, bd = far + 0.6;
  for (const q of NEIGHBORS[c]) {
    if (L ? W.map.terrain[q] === 'B' : blocked[q]) continue;
    let d = L ? DIST[q * CELLS + g] : foot[q * CELLS + g];
    const w = o[q];
    if (w) { if (side[w - 1] === side[i] && to[w - 1] >= 0) d += 0.8; else continue; }
    if (d < bd) { bd = d; best = q; }
  }
  if (best < 0 || o[best]) return;
  to[i] = best; left[i] = MOVE[type[i]]; still[i] = 0; seat(i, best);
}

// Plays `seconds` of the future with our units heading for goals/hunts. Returns credits, higher is better.
export function dream(seconds, theirs = 0) {
  for (let i = 0; i < n; i++) { hp[i] = hp0[i]; cell[i] = from[i] = cell0[i]; to[i] = to0[i]; left[i] = left0[i]; stun[i] = stun0[i]; still[i] = still0[i]; calm[i] = calm0[i]; target[i] = -1; pain[i] = 0; if (left[i] < MOVE[type[i]] / 2 && to[i] >= 0) cell[i] = to[i]; }
  occ[0].fill(0); occ[1].fill(0);
  for (let i = 0; i < n; i++) { if (from[i] >= 0) seat(i, from[i]); if (to[i] >= 0) seat(i, to[i]); }
  for (let i = 0; i < n; i++) {
    if (side[i]) { goal[i] = foeGoal[theirs][i]; chase[i] = foeChase[theirs][i]; }
    else if (i < mine) { goal[i] = goals[i]; chase[i] = hunts[i]; }
    else { goal[i] = to0[i] >= 0 ? to0[i] : cell0[i]; chase[i] = -1; }
  }
  const nk = W.keys.length;
  for (let k = 0; k < nk; k++) { const q = W.keys[k]; keyOwner[k] = q.owner; keyTurner[k] = q.turning; keyTurn[k] = q.turn; keyJam[k] = q.jam; }
  let base0 = 0, base1 = 0, bonus = 0, crate = W.crate, T = W.T, launched = 0, gun = gunRate();
  const total = Math.round(seconds / DT);
  for (let step = 0; step < total; step++) {
    const now = step * DT, r0 = rush[0] > now, r1 = rush[1] > now;
    if ((step & 3) === 0) shields();
    // Move.
    for (let i = 0; i < n; i++) {
      if (hp[i] <= 0) continue;
      calm[i] += DT;
      if (stun[i] > 0) { stun[i] -= DT; continue; }
      if (to[i] >= 0) {
        left[i] -= DT * ((side[i] ? r1 : r0) ? COMMANDERS.drey.speed : 1);
        if (left[i] < MOVE[type[i]] / 2) cell[i] = to[i];
        if (left[i] > 0) continue;
        leave(i, from[i]); from[i] = cell[i] = to[i]; to[i] = -1;
        const spare = left[i];
        go(i); if (to[i] >= 0) left[i] += spare;
      } else { still[i] += DT; go(i); }
    }
    // Shoot.
    for (let i = 0; i < n; i++) {
      if (hp[i] <= 0 || stun[i] > 0) continue;
      const t = type[i], s = side[i];
      if (hp[i] < max[i] && calm[i] > RULES.baseHeal.calm && DIST[cell[i] * CELLS + (s ? W.away : W.home)] <= RULES.baseHeal.range) hp[i] = Math.min(max[i], hp[i] + max[i] * RULES.baseHeal.rate * DT);
      if (HEAL[t]) { mendMate(i); continue; }
      if (SETUP[t] && (to[i] >= 0 || still[i] < SETUP[t])) continue;
      let v = target[i];
      if ((step & 1) === 0 || v < 0 || hp[v] <= 0 || !reach(i, v)) v = target[i] = choose(i);
      if (v < 0) {
        if (BASE[t]) { const b = s ? W.home : W.away, g = DIST[cell[i] * CELLS + b]; if (g <= RANGE[t] && g >= NEAR[t]) { if (s) base0 += BASE[t] * mul[i] * DT; else base1 += BASE[t] * mul[i] * DT; } }
        continue;
      }
      let dmg = DPS[t * 4 + KIND[type[v]]] * mul[i] * DT;
      if ((s ? r1 : r0)) dmg *= COMMANDERS.drey.fire;
      if (t === ARTY && to[v] >= 0) dmg *= 0.25;
      strike(v, dmg);
      if (SPLASH[t]) for (let j = s ? 0 : split, end = s ? split : n; j < end; j++) if (j !== v && hp[j] > 0 && DIST[cell[j] * CELLS + cell[v]] <= 1) strike(j, DPS[t * 4 + KIND[type[j]]] * mul[i] * DT * SPLASH[t]);
    }
    guns(gun);
    for (const z of zones) burst(z, now);
    for (let i = 0; i < n; i++) if (pain[i] > 0) {
      hp[i] -= pain[i]; pain[i] = 0; calm[i] = 0;
      if (hp[i] <= 0) { hp[i] = 0; if (from[i] >= 0) leave(i, from[i]); if (to[i] >= 0) leave(i, to[i]); }
    }
    // Keys and the clock.
    for (let k = 0; k < nk; k++) {
      if (keyJam[k] > 0) { keyJam[k] -= DT; keyTurn[k] = 0; continue; }
      const c = W.keys[k].cell, w = occ[0][c] - 1;
      if (w >= 0 && hp[w] > 0 && cell[w] === c && !(stun[w] > 0) && !CIV[type[w]] && side[w] !== keyOwner[k]) {
        if (keyTurner[k] !== side[w]) { keyTurner[k] = side[w]; keyTurn[k] = 0; }
        keyTurn[k] += DT / TURN[type[w]];
        if (keyTurn[k] >= 1) { keyOwner[k] = side[w]; keyTurn[k] = 0; keyTurner[k] = -1; }
      } else if (keyTurn[k] > 0) keyTurn[k] = Math.max(0, keyTurn[k] - DT * 2);
    }
    if (crate >= 0) {
      const w = occ[0][crate] - 1;
      if (w >= 0 && hp[w] > 0 && cell[w] === crate && !CIV[type[w]]) { bonus += side[w] ? -RULES.crate.credits : RULES.crate.credits; crate = -1; }
    }
    const before = T; T -= DT;
    if (before > -1e-6 && T <= 1e-6 && !launched) {
      const l = lead(nk);
      if (l) { launched = l > 0 ? 1 : -1; T = RULES.nextTimer; } else T = 0;
    }
  }
  let v = bonus * 0.8;
  for (let i = 0; i < n; i++) {
    // A dented harvester earns as much as a new one; only wrecks count for much.
    const h = hp[i] / max[i], whole = CIV[type[i]] ? 0.8 : 0.35, w = worth[i] * (hp[i] > 0 ? whole + (1 - whole) * h : 0);
    v += side[i] ? -w : w;
    // Being hurt hurts less at home, and being nowhere useful has a price.
    if (i < mine && hp[i] > 0) { const d = DIST[cell[i] * CELLS + focus]; if (h > 0.45) v -= taste.drift * d; else v += taste.heal * worth[i] * (1 - h) * (DIST[cell[i] * CELLS + W.home] <= 1 ? 1 : 0); }
  }
  const fatalUs = W.baseHp - base0 <= RULES.missileDmg ? 1.7 : 1, fatalThem = W.foeBaseHp - base1 <= RULES.missileDmg ? 1.7 : 1;
  if (launched) v += launched > 0 ? MISSILE * fatalThem : -MISSILE * fatalUs;
  const l = lead(nk), c = chance(l) - 0.42;
  v += MISSILE * (c > 0 ? c * fatalThem : c * fatalUs) * (launched ? taste.floor : Math.max(taste.floor, soon(T))) + l * taste.held;
  v += (Math.min(base1, W.foeBaseHp) - Math.min(base0, W.baseHp)) * taste.ram;
  if (base1 >= W.foeBaseHp) v += 900;
  if (base0 >= W.baseHp) v -= 900;
  return v;
}
const lead = (nk) => { let l = 0; for (let k = 0; k < nk; k++) l += keyOwner[k] === 0 ? 1 : keyOwner[k] === 1 ? -1 : 0; return l; };

function go(i) {
  const j = chase[i];
  if (j >= 0) {
    if (hp[j] <= 0) { chase[i] = -1; goal[i] = !AIR[type[i]] && W.geo.keyIndex[cell[j]] >= 0 ? cell[j] : from[i]; return; } // prey killed on a key: step up and take it
    const g = DIST[from[i] * CELLS + cell[j]];
    if (g <= RANGE[type[i]] && g >= NEAR[type[i]]) return;
    if (g < NEAR[type[i]]) return;
    hop(i, cell[j]);
    return;
  }
  const g = goal[i];
  if (from[i] === g) return;
  const w = occ[AIR[type[i]]][g];
  if (w && w !== i + 1 && to[w - 1] < 0 && DIST[from[i] * CELLS + g] <= 1) return;
  if (!AIR[type[i]] && W.map.blocked[g] && DIST[from[i] * CELLS + g] <= Math.max(1, RANGE[type[i]])) return;
  hop(i, g);
}
const reach = (i, v) => { const g = DIST[cell[i] * CELLS + cell[v]]; return g <= RANGE[type[i]] && g >= NEAR[type[i]]; };
function choose(i) {
  const t = type[i], s = side[i], c = cell[i] * CELLS, R = RANGE[t], N = NEAR[t], old = target[i];
  if (chase[i] >= 0 && hp[chase[i]] > 0 && reach(i, chase[i])) return chase[i];
  let best = -1, bs = -1;
  for (let j = s ? 0 : split, end = s ? split : n; j < end; j++) {
    if (hp[j] <= 0) continue;
    const g = DIST[c + cell[j]];
    if (g > R || g < N) continue;
    const m = VS[t * 4 + KIND[type[j]]];
    if (!m) continue;
    const q = m + (1 - hp[j] / max[j]) * 0.45 + (j === old ? 0.3 : 0) - g * 0.04 - (CIV[type[j]] ? 0.35 : 0);
    if (q > bs) { bs = q; best = j; }
  }
  return best;
}
function strike(v, dmg) {
  if (KIND[type[v]] === 0 && W.map.terrain[cell[v]] === '+') dmg *= RULES.cover;
  if (shield[v]) dmg *= RULES.aegis;
  pain[v] += dmg;
}
function shields() {
  shield.fill(0);
  for (let i = 0; i < n; i++) if (type[i] === AEGIS && hp[i] > 0 && !(stun[i] > 0)) for (let j = 0; j < n; j++) if (side[j] === side[i] && type[j] !== AEGIS && DIST[cell[i] * CELLS + cell[j]] <= 1) shield[j] = 1;
}
function mendMate(i) {
  let w = -1, b = 1;
  for (let j = 0; j < n; j++) if (j !== i && side[j] === side[i] && hp[j] > 0 && hp[j] / max[j] < b && DIST[cell[i] * CELLS + cell[j]] <= RANGE[type[i]]) { b = hp[j] / max[j]; w = j; }
  if (w >= 0) hp[w] = Math.min(max[w], hp[w] + HEAL[type[i]] * DT);
}
function guns(rate) {
  const R = RULES.baseGun.range;
  for (let half = 0; half < 2; half++) {
    let w = -1, d = R + 1;
    const base = half ? W.home : W.away;
    for (let i = half ? split : 0, end = half ? n : split; i < end; i++) { const g = DIST[cell[i] * CELLS + base]; if (g < d && hp[i] > 0) { d = g; w = i; } }
    if (w >= 0) strike(w, rate * DT);
  }
}
function burst(z, now) {
  const c = COMMANDERS[z.who];
  if (z.k === 'repair') { if (now < z.t) for (let i = 0; i < n; i++) if (side[i] === z.side && hp[i] > 0 && DIST[cell[i] * CELLS + z.cell] <= c.radius) hp[i] = Math.min(max[i], hp[i] + max[i] * c.rate * DT); return; }
  if (z.t < now || z.t >= now + DT) return;
  for (let i = 0; i < n; i++) {
    if (side[i] === z.side || hp[i] <= 0) continue;
    const g = DIST[cell[i] * CELLS + z.cell];
    if (g > 1) continue;
    if (z.k === 'lance') strike(i, g ? c.edge : c.dmg);
    else if (z.k === 'pod') { if (!AIR[type[i]]) strike(i, c.dmg); }
    else if (z.k === 'emp') stun[i] = Math.max(stun[i], KIND[type[i]] === 0 ? c.stunInf : c.stun);
    else if (z.k === 'shell' && !AIR[type[i]]) strike(i, UNITS.longbow.dmg * VS[ARTY * 4 + KIND[type[i]]] * (g ? UNITS.longbow.splash : 1));
  }
}
