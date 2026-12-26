// The tactical layer: where each unit should stand for the next few seconds, and what it should shoot.
// Everything is priced in credits, so taking a key, dealing damage and staying alive compare directly.
import { CELLS, WITHIN, DIST, dist } from './hex.js';
import { UNITS, RULES, TICK } from './data.js';
import { fight } from './ai-fight.js';
import { RATE, BASE_RATE, rateVs, steps } from './ai-geo.js';
import { clamp, lerp, eta, hash } from './ai-look.js';

const H = 4; // seconds each choice is judged over
const hazard = new Float64Array(CELLS * 3), claimed = [new Uint8Array(CELLS), new Uint8Array(CELLS)];
let hazardous = false, burn = false;

// Credits' worth of damage unit r would deal standing at hex c.
function dealt(W, r, c, secs) {
  const d = r.d, rates = RATE[r.type];
  if (!d.dmg || secs <= 0) return 0;
  let best = 0, spill = 0;
  const mul = W.mulMe * (1 + RULES.rankDmg * r.rank);
  for (const list of [W.foes, W.foeHarvesters]) for (const v of list) {
    const rate = rates[v.cls] * mul * v.guard;
    if (!rate) continue;
    const g = DIST[c * CELLS + v.at], gap = g - d.range;
    if (g < d.minRange || gap > 5) continue;
    const w = gap <= 0 ? 1 : gap === 1 ? 0.42 : 0.24 / gap;
    let s = w * v.worth * (Math.min(v.hp, rate * secs) / v.max) * (1 + 0.8 * (1 - v.frac)) * (v.d.civilian ? (gap > 0 ? 0.35 : 0.6) : 1);
    if (v.stun > 0.6 && burn) s *= 1.5; // helpless: now is the time
    if (s > best) { spill += best * 0.08; best = s; } else spill += s * 0.08;
    if (d.splash && gap <= 0) for (const w2 of W.foes) if (w2 !== v && DIST[w2.at * CELLS + v.at] === 1) spill += s * 0.25;
  }
  return best + spill;
}
// Credits' worth of damage it would take there.
function taken(W, r, c, secs) {
  let t = W.threat[r.cls * CELLS + c];
  if (t <= 0) return 0;
  if (r.cls === 0 && W.map.terrain[c] === '+') t *= RULES.cover;
  let mates = 0, shield = false;
  for (const m of W.mine) {
    if (m === r || m.dest < 0) continue;
    const g = DIST[m.dest * CELLS + c];
    if (g <= 2) mates += m.air === r.air ? 1 : 0.6;
    if (m.type === 'aegis' && g <= 1 && r.type !== 'aegis') shield = true;
  }
  if (shield) t *= RULES.aegis;
  const dmg = (t * secs) / (1 + 0.42 * mates);
  return r.cost * (Math.min(r.hp, dmg) / r.max) * (1 + 0.8 * (1 - r.frac));
}

function nerves(W, mem, tr) {
  // Groups of our units that stand together share one opinion about the fight in front of them.
  const n = W.mine.length, group = W.mine.map((_, i) => i);
  const root = (i) => { while (group[i] !== i) i = group[i]; return i; };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (dist(W.mine[i].at, W.mine[j].at) <= 3) group[root(j)] = root(i);
  const old = mem.nerve || {}, nerve = {};
  for (let i = 0; i < n; i++) {
    if (root(i) !== i) continue;
    const A = W.mine.filter((_, j) => root(j) === i);
    const B = W.foes.filter((v) => A.some((r) => dist(r.at, v.at) <= Math.max(4, v.d.range + 1)));
    const m = B.length ? fight(A, B, { mulA: W.mulMe, mulB: W.mulFoe }).margin : 0.4;
    for (const r of A) { r.m = old[r.id] == null ? m : old[r.id] * 0.45 + m * 0.55; r.contact = B.length > 0; r.squad = i; nerve[r.id] = +r.m.toFixed(3); }
  }
  mem.nerve = nerve;
}

// Some strikes are seen coming and some are not; which ones is settled the moment they are called.
export const noticed = (W, tr, z) => hash(W.sim.s.tick - Math.round((z.delay - z.t) / TICK), z.cell, 7) <= tr.dodge;

function hazards(W, tr) {
  hazardous = false;
  if (tr.dodge <= 0) return;
  hazard.fill(0);
  const s = W.sim.s;
  for (const z of s.zones) {
    if (z.side === W.side || (z.k !== 'lance' && z.k !== 'pod')) continue;
    if (!noticed(W, tr, z)) continue;
    hazardous = true;
    const c = W.foeCommander;
    for (const q of WITHIN[1][z.cell]) for (let k = 0; k < (z.k === 'pod' ? 2 : 3); k++) hazard[k * CELLS + q] += z.k === 'pod' ? c.dmg : q === z.cell ? c.dmg : c.edge;
  }
  for (const h of s.hits) {
    if (h.side === W.side || h.type !== 'longbow' || h.t < 0.4 || hash(h.src, Math.round(s.tick + h.t / TICK), 3) > tr.dodge * 0.7) continue;
    hazardous = true;
    const d = UNITS.longbow;
    for (const q of WITHIN[1][h.cell]) { hazard[q] += d.dmg * d.vs.inf * (q === h.cell ? 1 : d.splash); hazard[CELLS + q] += d.dmg * d.vs.veh * (q === h.cell ? 1 : d.splash); }
  }
}

export function orders(W, mem, tr) {
  const out = [];
  if (!W.mine.length) return out;
  nerves(W, mem, tr);
  hazards(W, tr);
  claimed[0].fill(0); claimed[1].fill(0);
  burn = !!tr.p.burn;
  const tick = W.sim.s.tick;
  const lanced = tr.s > 0.45 && (W.foeCommander.ability === 'lance' || W.foeCommander.ability === 'emp' || W.foes.some((v) => v.d.splash));
  for (const v of W.foes) claimed[v.air ? 1 : 0][v.at] = 2;
  for (const r of W.mine) {
    r.role = mem.roles[r.id] || { k: 'fight', goal: mem.plan.focus };
    r.dest = r.order.k === 'move' ? r.order.cell : r.at;
  }
  const rank = { hold: 0, mend: 1, crate: 2, siege: 3, raid: 3, guard: 3, lurk: 4, push: 5, fight: 5, escort: 6 };
  const queue = [...W.mine].sort((a, b) => rank[a.role.k] - rank[b.role.k] || b.m - a.m || a.id - b.id);
  const marches = new Map();

  for (const r of queue) {
    if (r.role.k === 'escort') { const w = W.byId.get(r.role.ward); if (w) r.role.goal = w.dest >= 0 ? w.dest : w.at; }
    const L = r.air ? 1 : 0, role = r.role, job = brief(W, mem, tr, r, role);
    const here = r.dest;
    const away = steps(W.geo, r.type, r.at, job.goal);
    if (role.relief && away <= 5) { // take over from a tired guard: the two trade places
      if (!(r.order.k === 'move' && r.order.relief && r.order.cell === role.goal)) out.push({ pr: 34, cmd: { t: 'move', ids: [r.id], cell: role.goal, relief: true } });
      continue;
    }
    if (role.id) { // hunting one harvester, whatever else is going on
      const v = W.byId.get(role.id);
      if (v) { if (!(r.order.k === 'attack' && r.order.id === v.id)) join(marches, 'h' + v.id, r, 40, { t: 'attack', ids: [], target: v.id }); claimed[L][here] = claimed[L][here] || 1; continue; }
    }
    if ((role.k === 'raid' && role.pin) || role.dig) { // waiting for the others: no adventures
      if (away > (role.dig ? 0 : 1) && !(r.order.k === 'move' && dist(r.order.cell, role.goal) <= (role.dig ? 0 : 1))) join(marches, role.dig ? 'w' + r.id : 'w', r, 20, { t: 'move', ids: [], cell: role.goal });
      claimed[L][here] = claimed[L][here] || 1; continue;
    }
    // How sure we are of what we told it: an order is held for a few seconds unless something is clearly better.
    const urgent = role.k === 'push' || role.k === 'escort' || role.relief || (role.k === 'hold' && W.T > 0 && W.T < 10), fresh = urgent ? 0 : clamp(1 - (tick - (mem.told[r.id] ?? -999)) / tr.settle);
    // A committed attack marches past what it meets; everybody else stops to think when there is trouble near.
    const busy = quiet(W, r) || (role.k === 'push' && away > job.slack + 2) ? 0 : 1;
    let best = here, bs = -Infinity, cur = -Infinity;
    if (!busy && away > job.slack + 1) {
      // Nothing to worry about on the way: go straight there.
      const settled = r.order.k === 'move' && dist(r.order.cell, job.goal) <= Math.max(role.k === 'hold' || role.k === 'crate' ? 0 : 1, job.slack);
      claimed[L][here] = claimed[L][here] || 1;
      if (settled || (fresh > 0.3 && r.order.k === 'move' && r.moving)) continue;
      const v = W.foes.find((q) => !q.air && q.cell === job.goal && !q.moving), pr = job.pull * Math.min(6, away) + (role.k === 'hold' ? 25 : role.k === 'push' ? 30 : 4);
      // Somebody sits on the hex we want: go for him, and whoever is nearest steps up once he is gone.
      if (v && W.geo.keyIndex[job.goal] >= 0 && rateVs(r.type, v.type) > 0) { if (!(r.order.k === 'attack' && r.order.id === v.id)) join(marches, 'a' + v.id, r, pr, { t: 'attack', ids: [], target: v.id }); }
      else join(marches, 'fight siege push escort raid'.includes(role.k) ? 'g' + job.goal : 'u' + r.id, r, pr, { t: 'move', ids: [], cell: job.goal });
      continue;
    }
    const view = r.d.move < 0.6 ? 3 : 2;
    const consider = (c) => {
      if (c !== r.at && !W.sim.passable(c, L)) return;
      if (claimed[L][c] === 2 || (claimed[L][c] === 1 && c !== r.at)) return;
      const n = steps(W.geo, r.type, r.at, c);
      if (n > view + 2 && c !== here && c !== job.goal) return;
      const tt = n * r.d.move, stay = Math.max(0.6, H - tt * 0.6 - (r.d.setup && c !== r.at ? r.d.setup + 0.5 : 0));
      let s = job.fire * dealt(W, r, c, stay) - job.fear * taken(W, r, c, H) - tt * 0.55;
      if (n > 1) s -= job.fear * 0.25 * taken(W, r, WITHIN[1][r.at].find((q) => steps(W.geo, r.type, q, c) === n - 1) ?? r.at, tt);
      const gap = Math.max(0, steps(W.geo, r.type, c, job.goal) - job.slack);
      s -= job.pull * gap;
      s += job.at(c, tt);
      if (W.map.terrain[c] === '+' && r.cls === 0) s += 1.2;
      if (!r.air && W.geo.keyIndex[c] >= 0 && role.k !== 'hold') s += keyBonus(W, c, r);
      s += company(W, r, c, lanced);
      if (hazardous) s -= r.cost * Math.min(1.2, hazard[r.cls * CELLS + c] / r.hp) * 1.1 * (n === 0 || tt > 1.2 ? 1 : 0.9);
      if (tr.noise > 1) s += (hash(r.id, c, Math.floor(W.time / 5)) - 0.5) * tr.noise;
      if (n && r.u.last >= 0 && tick - r.u.lastT < 80 && steps(W.geo, r.type, r.u.last, c) < n) s -= tr.about; // back the way it came
      if (c === here) { s += r.d.setup ? 5 : 1.6; cur = s; }
      if (s > bs) { bs = s; best = c; }
    };
    for (const c of WITHIN[view][r.at]) consider(c);
    if (dist(r.at, here) > view) consider(here);
    if (dist(r.at, job.goal) > view) consider(job.goal);
    if (cur === -Infinity) cur = bs - 12;
    r.best = best;
    if (best !== here && bs - cur > tr.stir + (hazardous ? 0 : tr.calm * 0.4 * fresh)) {
      claimed[L][best] = 1; r.dest = best;
      out.push({ pr: bs - cur + (role.k === 'hold' ? 12 : 0) + (hazardous ? 10 : 0), cmd: { t: 'move', ids: [r.id], cell: best } });
    } else { claimed[L][here] = 1; r.dest = here; }
  }
  out.push(...marches.values());
  aim(W, tr, out);
  return out;
}

function join(marches, key, r, pr, cmd) {
  const m = marches.get(key) || { pr: 0, cmd };
  m.cmd.ids.push(r.id); m.pr = Math.max(m.pr, pr);
  marches.set(key, m);
}
const quiet = (W, r) => {
  if (hazardous) for (const c of WITHIN[1][r.at]) if (hazard[r.cls * CELLS + c] > 0) return false;
  for (const c of WITHIN[2][r.at]) if (W.threat[r.cls * CELLS + c] > 0.5) return false;
  for (const v of W.foes) if (dist(v.at, r.at) <= r.d.range + 2) return false;
  for (const v of W.foeHarvesters) if (r.d.dmg && dist(v.at, r.at) <= r.d.range + 1) return false;
  return true;
};
const none = () => 0;

// What the unit's job means in numbers: where it is headed, how hard it is pulled there, how bold it is.
function brief(W, mem, tr, r, role) {
  const p = tr.p, T = W.T;
  let fear = clamp(0.95 - 1.1 * r.m - 0.45 * (p.aggression - 0.5), 0.32, 2.3), fire = clamp(1 + 0.4 * r.m, 0.7, 1.35);
  if (r.contact === false) fear = Math.min(fear, 1);
  let goal = role.goal, pull = 3.2, slack = 1, at = none;
  const k = W.keys.find((q) => q.cell === goal);
  switch (role.k) {
    case 'hold': {
      const turn = r.d.turn ?? RULES.turnTime, e = eta(W, r, goal), worth = k ? k.worth : 20;
      const slackTime = T - e - turn;
      const dash = slackTime < 4 && slackTime > -1.5;
      slack = 0; pull = clamp(worth / 7, 4, 34) * (dash ? 1.7 : 1);
      if (role.walk) fear *= 0.5;
      if (dash) fear *= 0.4; else if (T > e + 14 && r.m < -0.2) { fear *= 1.1; pull *= 0.6; }
      at = (c, tt) => {
        if (c !== goal) return 0;
        const need = k && k.owner === 0 ? Math.min(T, 6) : tt + turn;
        const burn = (W.threat[r.cls * CELLS + c] * 0.7 * need) / r.hp;
        return worth * clamp(1.25 - burn, 0.12, 1);
      };
      break;
    }
    case 'mend': fear = Math.max(1.6, fear * 1.4); fire *= 0.35; pull = 7; slack = 0; goal = mendCell(W, r); break;
    case 'raid': slack = role.pin ? 1 : r.d.range; pull = 5; fear *= 1.05; break;
    case 'escort': slack = 1; pull = 9; fear *= 0.7; break;
    case 'crate': slack = 0; pull = 7; at = (c) => (c === goal ? 45 : 0); break;
    case 'guard': slack = r.d.range; pull = 6; fear *= 0.75; break;
    case 'lurk': slack = 0; pull = 5; fear = Math.max(1.5, fear); break;
    case 'siege': {
      slack = r.d.range; pull = 7; fear *= lerp(0.8, 0.4, p.aggression);
      const per = BASE_RATE[r.type] * W.mulMe * 0.26 * H * (0.5 + 0.8 * p.aggression) * (W.foeBaseHp < 700 ? 1.8 : 1);
      at = (c) => (dist(c, W.away) <= r.d.range ? per : 0);
      break;
    }
    case 'push': fear *= 0.45; pull = 8; slack = Math.max(1, Math.min(2, r.d.range - 1)); break;
    default: {
      if (mem.plan.posture === 'allin') { fear *= 0.45; pull = 9; }
      else if (T < 9 && k && k.owner !== 0) { fear *= 0.6; pull = 7; }
      if (r.d.setup) { slack = 1; fear *= 1.25; }
      else slack = Math.max(1, Math.min(2, r.d.range - 1));
      if (r.d.heal || r.type === 'aegis') { slack = 2; fear *= 1.25; }
    }
  }
  fear *= tr.care;
  return { goal, pull, slack, fear, fire, at };
}
function mendCell(W, r) {
  let best = W.home, bd = Infinity;
  for (const c of WITHIN[1][W.home]) {
    if (c === W.home || !W.sim.passable(c, r.air ? 1 : 0) || (claimed[r.air ? 1 : 0][c] && c !== r.at)) continue;
    const d = steps(W.geo, r.type, r.at, c);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}
// Fighters step onto a loose key when it costs them nothing.
function keyBonus(W, c, r) {
  const k = W.keys[W.geo.keyIndex[c]];
  if (W.mine.some((m) => m !== r && m.dest === c)) return -4;
  if (k.owner === 0) return Math.min(6, k.worth * 0.15);
  return Math.min(30, k.worth * 0.4);
}
// Who it is good, or bad, to stand next to.
function company(W, r, c, spread) {
  let s = 0;
  if (r.type === 'aegis' || r.d.heal) {
    const reach = r.d.heal ? r.d.range : 1;
    for (const m of W.mine) {
      if (m === r || m.type === r.type) continue;
      const g = DIST[m.dest * CELLS + c];
      if (g <= reach) s += r.d.heal ? (1 - m.frac) * Math.min(26, m.cost * 0.4) : Math.min(9, m.cost * 0.07) * (W.threat[m.cls * CELLS + m.dest] > 0 ? 1.4 : 0.8);
      else if (g <= reach + 2) s += r.d.heal ? (1 - m.frac) * 6 : 1;
    }
    return s;
  }
  for (const m of W.mine) {
    if (m === r) continue;
    const g = DIST[m.dest * CELLS + c];
    if (m.type === 'aegis' && g <= 1 && r.contact) s += Math.min(8, r.cost * 0.07);
    else if (g === 1 && spread && m.type !== 'aegis' && r.type !== 'aegis') s -= 0.9;
    else if (g === 2) s += 0.35;
  }
  return s;
}

// Concentrate fire: per squad, pick the enemy whose removal pays off soonest.
function aim(W, tr, out) {
  const moving = new Set();
  for (const o of out) for (const id of o.cmd.ids) moving.add(id);
  const squads = new Map();
  for (const r of W.mine) {
    if (moving.has(r.id) || !r.d.dmg || r.stun > 0.3 || r.role.id) continue;
    // A unit still under a chase order it no longer wants must be told to stop.
    if (r.order.k === 'attack' && r.order.id !== 'base') {
      const v = W.byId.get(r.order.id);
      if (v && dist(r.at, v.at) > r.d.range) { out.push({ pr: 5, cmd: { t: 'stop', ids: [r.id] } }); continue; }
    }
    if (r.role.k === 'siege' && dist(r.at, W.away) <= r.d.range) {
      const worst = W.foes.some((v) => dist(v.at, r.at) <= r.d.range && RATE[r.type][v.cls] > BASE_RATE[r.type] * 0.5 && v.frac < 0.5);
      if (!worst && r.order.id !== 'base') out.push({ pr: 14, cmd: { t: 'attack', ids: [r.id], target: 'base' } });
      continue;
    }
    if (r.dest !== r.at || W.geo.keyIndex[r.at] >= 0) continue; // whoever stands on a key shoots from there and chases nobody
    if (!squads.has(r.squad)) squads.set(r.squad, []);
    squads.get(r.squad).push(r);
  }
  if (tr.focus <= 0) return;
  for (const [id, team] of squads) {
    if (hash(id, Math.floor(W.time / 1.5), 11) > tr.focus) continue;
    let best = null, bs = 0, crew = null;
    for (const v of [...W.foes, ...W.foeHarvesters]) {
      let rate = 0; const who = [];
      for (const r of team) {
        const g = dist(r.at, v.at), m = RATE[r.type][v.cls];
        if (!m || g > r.d.range || g < r.d.minRange) continue;
        if (m < top(W, r) * 0.55) continue;
        rate += m * v.guard; who.push(r);
      }
      if (!who.length) continue;
      const s = (v.worth * (1 + 0.5 * (1 - v.frac))) / (v.hp / rate + 0.8) + who.filter((r) => r.target === v.id).length * 1.5;
      if (s > bs) { bs = s; best = v; crew = who; }
    }
    if (!best) continue;
    const ids = crew.filter((r) => r.target !== best.id && !(r.order.k === 'attack' && r.order.id === best.id)).map((r) => r.id);
    if (ids.length) out.push({ pr: 3 + ids.length * 2, cmd: { t: 'attack', ids, target: best.id } });
  }
}
// The best multiplier this unit has against anything it can reach right now.
function top(W, r) {
  let b = 0;
  for (const v of W.foes) { const g = dist(r.at, v.at); if (g <= r.d.range && g >= r.d.minRange) b = Math.max(b, RATE[r.type][v.cls]); }
  return b;
}

// The last look before orders go out. Nobody walks off a key of ours that an enemy could step onto, unless
// somebody takes over or the fight for it is lost; and no more than two run after the same runaway.
export function vet(W, mem, tr, todo) {
  const heading = (id) => { for (const o of todo) if (o.cmd.ids?.includes(id)) return o.cmd; return null; };
  for (const o of todo) {
    const { cmd } = o;
    if (!cmd.ids || cmd.t === 'stop') continue;
    const v = cmd.t === 'attack' && cmd.target !== 'base' ? W.byId.get(cmd.target) : null, out = (r) => (v ? dist(r.at, v.at) - r.d.range : 9);
    cmd.ids = cmd.ids.filter((id) => {
      const r = W.byId.get(id), k = r && !r.air && !r.moving ? W.keys[W.geo.keyIndex[r.at]] : null;
      return !(k && k.owner === 0 && tr.anchor && (v ? out(r) > 0 : cmd.cell !== r.at) && anchored(W, mem, r, k, heading));
    });
    if (!v || W.geo.keyIndex[v.cell] >= 0 || v.d.civilian || mem.plan.posture === 'push') continue;
    const busy = W.mine.filter((r) => !cmd.ids.includes(r.id) && r.order.k === 'attack' && r.order.id === v.id && out(r) > 1).length;
    const far = cmd.ids.map((id) => W.byId.get(id)).filter((r) => out(r) > 1).sort((a, b) => out(a) - out(b) || a.id - b.id);
    // What waits along the way counts as well: guns it would run past, and the base behind it.
    const drop = new Set(far.filter((r, i) => i >= 2 - busy || (W.threat[r.cls * CELLS + v.at] - rateVs(v.type, r.type)) * 3 * tr.care > r.hp * 0.55).map((r) => r.id));
    if (drop.size) cmd.ids = cmd.ids.filter((id) => !drop.has(id));
  }
  return todo.filter((o) => !o.cmd.ids || o.cmd.ids.length);
}
function anchored(W, mem, r, k, heading) {
  if (r.frac < 0.35 || (r.m < (W.T > 30 ? -0.1 : -0.4) && W.T > 14)) return false; // better a lost key than a lost key and a lost unit
  if (!W.foes.some((v) => !v.air && eta(W, v, k.cell) < Math.min(5, W.T + 2))) return false;
  return !W.mine.some((q) => { if (q === r || q.air) return false; const c = heading(q.id); return c ? c.t === 'move' && c.cell === k.cell && dist(q.at, k.cell) <= 2 : dist(q.at, k.cell) <= 1; });
}
