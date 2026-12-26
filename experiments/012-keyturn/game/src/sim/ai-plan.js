// The strategic layer: what this missile cycle is about, and which unit does which job.
import { CELLS, WITHIN, dist } from './hex.js';
import { RULES } from './data.js';
import { fight } from './ai-fight.js';
import { BASE_RATE, rateVs, gunRate, steps } from './ai-geo.js';
import { chance, clamp, lerp, eta, minded, hash, MISSILE, soon } from './ai-look.js';

export function keyWorths(W, tr) {
  const T = W.T, urgency = lerp(0.45, soon(T), tr.clock);
  const fatal = W.baseHp <= RULES.missileDmg || W.foeBaseHp <= RULES.missileDmg ? 1.5 : 1;
  for (const k of W.keys) {
    k.mineEta = Infinity; k.foeEta = Infinity; k.near = 0;
    for (const r of W.mine) if (!r.air) k.mineEta = Math.min(k.mineEta, eta(W, r, k.cell));
    for (const v of W.foes) {
      const e = eta(W, v, k.cell);
      if (!v.air) k.foeEta = Math.min(k.foeEta, e);
      if (e < 4 && (!v.air || rateVs(v.type, 'rifle') > 15)) k.near++; // an interceptor overhead bothers nobody down there
    }
    const swing = k.owner === 0 ? chance(W.lead) - chance(W.lead - 2) : chance(W.lead + (k.owner === 1 ? 2 : 1)) - chance(W.lead);
    k.swing = MISSILE * swing * fatal * urgency;
    // A key we already hold is only worth attention while somebody can take it.
    const risk = k.turning === 1 ? 1 : k.foeEta < T + 2 ? Math.exp(-Math.max(0, k.foeEta - 2) / 7) : 0;
    k.worth = k.owner === 0 ? k.swing * risk + (k.turning === 1 ? 15 : 0) : k.swing + tr.grab;
    if (k.jam > 0) k.worth *= k.jam < T ? 0.7 : 0.1;
  }
  for (const v of W.foes) {
    if (v.air) continue;
    for (const k of W.keys) {
      if (v.cell === k.cell) v.worth += Math.min(55, (k.owner === 0 ? k.swing : k.worth) * 0.45);
      else if (dist(v.cell, k.cell) === 1) v.worth += Math.min(18, k.swing * 0.12);
    }
  }
  const left = clamp(190 - W.time, 45, 100);
  for (const h of W.foeHarvesters) h.worth = 60 + RULES.harvester.income * left * (0.5 + 0.3 * tr.p.harass) + RULES.harvester.bounty;
}

// ---------- a camp at our door ----------
// Enemies who have settled within reach of our base, with whoever stands by them. One passer-by is no camp.
export function doorstep(W) {
  const core = W.foes.filter((v) => !v.air && v.d.dmg && dist(v.at, W.home) <= 4), camp = W.foes.filter((v) => v.d.dmg && core.some((c) => dist(c.at, v.at) <= 2));
  return camp.length > 1 ? camp : null;
}
// Going out to meet them, as a margin: no better than if they stood their ground, nor than if they came to us.
export function sortie(W, crew, camp, seconds) {
  const how = { mulA: W.mulMe, mulB: W.mulFoe, seconds };
  return crew.length ? Math.min(fight(crew, camp, { ...how, hold: 2 }).margin, fight(crew, camp, how).margin) : -1;
}
// The quietest hex around our base for this unit: out of their reach, and beside the base if there is a choice.
export function shelter(W, r, kept, taken) {
  let best = r.at, bs = Infinity;
  for (const c of WITHIN[4][W.home]) {
    if (!W.sim.passable(c, r.air ? 1 : 0) || taken?.has(c)) continue;
    const s = W.threat[r.cls * CELLS + c] + dist(c, W.home) * 2.5 + steps(W.geo, r.type, r.at, c) * 0.8 - (c === kept ? 4 : 0);
    if (s < bs) { bs = s; best = c; }
  }
  taken?.add(best);
  return best;
}

const near = (list, W, cell, secs) => list.filter((r) => eta(W, r, cell) <= secs);
const odds = (m) => 1 / (1 + Math.exp(-5 * m));

export function makePlan(W, mem, tr, rand) {
  const T = W.T, old = mem.plan || { focus: -1, posture: 'economy' }, p = tr.p;
  const fighters = W.mine.filter((r) => mem.roles[r.id]?.k !== 'mend');
  const { margin, lostA, lostB } = fight(fighters, W.foes, { mulA: W.mulMe, mulB: W.mulFoe });
  const mineVal = sum(W.mine), foeVal = sum(W.foes);
  const edge = W.foes.length ? (W.mine.length ? margin : -1) : mineVal > 60 ? 1 : 0;
  const options = [];
  const window = clamp(T, 6, 12);

  for (const k of W.keys) {
    if (k.owner === 0 && k.worth < 4) continue;
    if (p.fort && k.owner !== 0 && !lot(W).includes(k)) continue; // enough is enough: sit on what we have
    const A = near(fighters, W, k.cell, window), B = near(W.foes, W, k.cell, 5);
    const f = fight(A, B, { mulA: W.mulMe, mulB: W.mulFoe, hold: k.owner === 0 ? 1 : 0 });
    const m = B.length ? (A.length ? f.margin : -1) : 0.7;
    const travel = A.length ? A.reduce((x, r) => x + eta(W, r, k.cell), 0) / A.length : 8;
    const home = dist(k.cell, W.home) * (p.fort ? 3 : 0.8); // closer keys are easier to reinforce
    options.push({ posture: 'contest', focus: k.cell, m, score: k.worth * odds(m + (p.aggression - 0.5) * 0.25) + (f.lostB - f.lostA) * 0.3 - travel * 1.3 - home });
  }
  if (W.foes.length && mineVal > 60 && !p.fort) {
    const c = heart(W, W.foes);
    options.push({ posture: 'trade', focus: c, m: edge, score: (lostB - lostA) * lerp(0.2, 0.55, p.aggression) - (T < 14 && W.lead <= 0 ? 60 : 0) - dist(c, W.home) * 1.5 });
  }
  if (!p.fort) options.push(siege(W, fighters, tr, edge, mineVal, foeVal));
  if (old.focus >= 0) for (const o of options) if (o.focus === old.focus || (o.posture === old.posture && o.posture !== 'contest')) o.score += 14;
  for (const o of options) o.score += (rand() - 0.5) * tr.noise * 2;
  options.sort((a, b) => b.score - a.score);
  let best = options[0];
  if (!best || best.score < -30) best = { posture: 'economy', focus: front(W, p.fort), m: 0, score: 0 };
  const second = options.find((o) => o.posture === 'contest' && o.focus !== best.focus);
  const plan = (mem.plan = { posture: best.posture, focus: best.focus, second: second && second.score > 8 ? second.focus : -1, edge: +edge.toFixed(3), m: +best.m.toFixed(3) });
  const camp = tr.door ? doorstep(W) : null, gate = camp ? heart(W, camp) : -1, crew = camp ? fighters.filter((r) => r.frac > 0.4 && eta(W, r, gate) < 7) : [];
  const again = old.posture === 'regroup', push = tr.push ? charge(W, tr, fighters, old) : null;
  // A camp at the door: nobody walks out into it alone. Everybody waits out of its reach until together they can break it.
  if (camp && T > 8 && !(p.fronts && push)) {
    const last = W.baseHp <= RULES.missileDmg && W.lead < 0 && T < 18; // the next missile is the end: now or never
    if (crew.length && sortie(W, crew, camp) > tr.door - (last ? 0.6 : old.sally ? 0.25 : 0)) Object.assign(plan, { posture: 'push', focus: gate, second: -1, sally: 1 });
    else Object.assign(plan, { posture: 'regroup', focus: W.home, second: -1, dig: 1 });
  } else if (push) Object.assign(plan, { posture: 'push', focus: push.cell, second: -1 });
  else if (W.baseHp <= RULES.missileDmg && W.lead < 0 && T < 14) plan.posture = 'allin';
  // The drill, and the thief: form up on our own ground, then go when the clock says so.
  else if ((p.drill && T > 27) || (p.fronts && !strike(T) && T > 11 && W.lead <= 0) || (p.steal && T > 13 && T < 32 && W.lead <= 0)) Object.assign(plan, { posture: 'regroup', focus: rally(W, 1), second: -1 });
  // Outnumbered everywhere, with time to spare: gather around our own key and go out together, not one by one.
  else if (!p.fort && T > (again ? 20 : 24) && fighters.length < 5 && !(best.posture === 'contest' && best.m > 0.15) && edge < (again ? tr.regroup + 0.25 : tr.regroup) && foeVal > 90) Object.assign(plan, { posture: 'regroup', focus: rally(W), second: -1 });
  jobs(W, mem, tr, plan);
  return plan;
}

// The keys a fortress is built on: just enough of them to launch, the closest first. Behind and late, any key will do.
export function lot(W) {
  if (W.lead > 0) return [];
  if (W.lead < 0 && W.T < 27) return W.keys;
  return [...W.keys].sort((a, b) => dist(a.cell, W.home) - dist(b.cell, W.home) || a.cell - b.cell).slice(0, (W.keys.length >> 1) + 1);
}
// Where troops meet: on our own doorstep key while it is quiet, else a few steps out, else right under the base guns.
// Recruits in training stay under the guns as soon as anybody is about.
function rally(W, shy = 0) {
  for (const c of [W.den, W.yard]) if (c >= 0) {
    const B = near(W.foes, W, c, 3);
    if (B.length < 2 - shy || fight(near(W.mine, W, c, 4), B).margin > shy * 0.3) return c;
  }
  return W.home;
}
// The key worth standing at when nothing calls: closest to home, or for somebody who sits tight, the held one closest to them.
function front(W, fort) {
  const held = W.keys.filter((k) => k.owner === 0);
  if (fort && held.length) return held.reduce((a, k) => (k.foeEta < a.foeEta || (k.foeEta === a.foeEta && dist(k.cell, W.away) < dist(a.cell, W.away)) ? k : a)).cell;
  return W.keys.reduce((a, k) => (dist(k.cell, W.home) < dist(a.cell, W.home) ? k : a)).cell;
}

// Behind on keys with the clock running down, everybody who can stand goes for the softest key, together:
// once with time to reinforce it, and once at the very end. A drill sergeant does it every time.
function charge(W, tr, fighters, old) {
  const T = W.T, late = T <= 11, going = old.posture === 'push';
  if (T <= 0.5 || T > (tr.p.steal ? 13 : 27) || (!late && T < (going ? 13 : 17))) return null;
  if (!(W.lead < 0 || (W.lead === 0 && late) || ((tr.p.drill || tr.p.fronts) && W.lead < W.keys.length))) return null;
  const able = fighters.filter((r) => r.frac > 0.45 && !r.d.setup);
  if (able.length < (late ? 1 : 2)) return null;
  let best = null, bs = -Infinity;
  for (const k of W.keys) {
    if (k.owner === 0 || k.jam > T) continue;
    const A = able.filter((r) => eta(W, r, k.cell) + 1 < Math.max(T, 4)), B = near(W.foes, W, k.cell, 4);
    if (!A.some((r) => !r.air)) continue;
    const m = B.length ? fight(A, B, { mulA: W.mulMe, mulB: W.mulFoe }).margin : 0.8;
    const s = odds(m) * 60 - (A.reduce((x, r) => x + eta(W, r, k.cell), 0) / A.length) * 2 - B.length * 4 + A.length * 2 + (going && k.cell === old.focus ? 14 : 0);
    if (s > bs) { bs = s; best = k; }
  }
  return best;
}

const sum = (l) => l.reduce((x, r) => x + r.cost * (0.3 + 0.7 * r.frac), 0);
function heart(W, list) {
  let best = -1, bs = Infinity;
  for (const r of list) {
    let d = 0;
    for (const q of list) d += dist(r.at, q.at) * q.cost;
    d += dist(r.at, W.home) * 30;
    if (d < bs) { bs = d; best = r.at; }
  }
  return best;
}

function siege(W, fighters, tr, edge, mineVal, foeVal) {
  const guards = near(W.foes, W, W.away, 5);
  const crew = fighters.filter((r) => BASE_RATE[r.type] > 0 && r.frac > 0.45);
  let rate = 0, hp = 0, secs = 0;
  for (const r of crew) { rate += BASE_RATE[r.type] * W.mulMe; hp += r.hp; secs = Math.max(secs, eta(W, r, W.away)); }
  const m = guards.length ? fight(crew, guards, { mulA: W.mulMe, mulB: W.mulFoe, hold: 2 }).margin : 0.6;
  const last = clamp((hp / (gunRate() + 10)) * 0.55 * clamp(0.5 + m), 0, 24);
  const dmg = Math.min(W.foeBaseHp, rate * last);
  const kill = dmg >= W.foeBaseHp * 0.98;
  let score = (dmg / RULES.missileDmg) * MISSILE * lerp(0.25, 1.0, tr.p.aggression) * clamp(0.4 + m) - secs * 3 - 25;
  if (kill) score += 140;
  // Marching off while the clock is against us hands over a missile.
  if (!kill && W.T < secs + 14) score -= 90 * (1.3 - tr.p.aggression);
  if (edge < 0.35 && !kill) score -= 70 * (1 - tr.p.aggression * 0.6);
  if (mineVal < foeVal * 1.2 && !kill) score -= 40;
  return { posture: 'siege', focus: W.away, m, score: score - 60 * (1 - tr.besiege) };
}

// ---------- who does what ----------
// A pinned job is carried out as given; second thoughts (ai-mind.js) leave it alone.
function jobs(W, mem, tr, plan) {
  const old = mem.roles, roles = {}, free = new Map(W.mine.map((r) => [r.id, r])), p = tr.p, T = W.T;
  const give = (r, k, goal, extra) => { roles[r.id] = { k, goal, ...extra }; free.delete(r.id); };
  const push = plan.posture === 'push';

  for (const r of W.mine) if (wantsMending(W, r, tr, old[r.id], push)) give(r, 'mend', W.home);

  // The harvester thief keeps a pair for the job from the first minute and sends them out together.
  if (p.raiders && (T > 12 || W.lead > 0)) raid(W, tr, old, free, give);
  if (p.fronts && (strike(T) || W.mine.some((r) => old[r.id]?.hand && old[r.id].id))) other(W, plan, old, free, give);
  // The bomber's aircraft have one address. They gather first, because the base guns take them one at a time.
  if (p.bomb) {
    const wing = [...free.values()].filter((r) => r.air && BASE_RATE[r.type] / r.d.cost > 0.2 && r.frac > (old[r.id]?.k === 'siege' ? 0.35 : 0.6));
    const flak = W.foes.filter((v) => rateVs(v.type, 'wasp') > 20 && dist(v.at, W.away) <= v.d.range + 1).length;
    if (wing.some((r) => old[r.id]?.k === 'siege') || wing.length >= 2 + flak || (wing.length && W.foeBaseHp <= RULES.missileDmg)) for (const r of wing) give(r, 'siege', W.away, { pin: 1 });
  }

  // The walker picks a key and walks there. It is too slow to change its mind, so only a quiet key of ours lets it go.
  if (p.shield && !p.fort) for (const r of [...free.values()]) if (r.type === p.shield) {
    const k = old[r.id]?.walk && W.keys.find((q) => q.cell === old[r.id].goal), to = W.keys.find((q) => q.cell === plan.focus && q.owner !== 0) || W.keys.filter((q) => q.owner !== 0 || q.near).sort((x, y) => eta(W, r, x.cell) - eta(W, r, y.cell))[0];
    const goal = k && (k.owner !== 0 || k.near) ? k.cell : to ? to.cell : front(W, 1);
    if (!Object.values(roles).some((q) => q.walk && q.goal === goal)) give(r, 'hold', goal, { walk: 1, pin: 1 });
  }
  // The shield truck belongs beside the walker, or beside whoever sits on the key.
  const escorts = () => {
    for (const r of [...free.values()]) if (r.type === 'aegis') {
      const wards = W.mine.filter((q) => q.type === p.shield && (!p.fort || roles[q.id]?.k === 'hold') && !W.mine.some((o) => o.type === 'aegis' && roles[o.id]?.ward === q.id)), w = wards.sort((a, b) => dist(a.at, r.at) - dist(b.at, r.at) || a.id - b.id)[0];
      if (w) give(r, 'escort', w.at, { ward: w.id, pin: 1 });
    }
  };
  if (p.shield && !p.fort) escorts();

  // Somebody is shooting at the base or a harvester: send just enough to win.
  const alarm = (cell, reach, worth) => {
    const foes = W.foes.filter((v) => dist(v.at, cell) <= Math.max(reach, v.d.range) && v.d.dmg);
    if (!foes.length) return;
    const team = [], pool = [...free.values()].filter((r) => foes.some((v) => rateVs(r.type, v.type) > 0) && eta(W, r, cell) < 7 + worth / 60);
    pool.sort((a, b) => eta(W, a, cell) - 0.09 * match(a, foes) - (eta(W, b, cell) - 0.09 * match(b, foes)));
    for (const r of pool) {
      team.push(r);
      if (fight(team, foes, { hold: 1 }).margin > 0.35) break;
    }
    if (!team.length || (fight(team, foes, { hold: 1 }).margin < -0.35 && worth < 200)) return;
    for (const r of team) give(r, 'guard', nearest(foes, r), { ward: cell });
  };
  if (minded(W, 1, tr.guard)) alarm(W.home, 2, 300);
  if (minded(W, 2, tr.escort)) for (const h of W.myHarvesters) alarm(h.at, 2, 110);

  // Free money lying about. Not while the count runs down against us.
  const crate = W.crate;
  if (crate >= 0 && T > 6 && (T >= 18 || W.lead > 0) && !push && minded(W, 3, tr.loot)) {
    let best = null, bs = T > 14 ? 7.5 : 4.5;
    for (const r of free.values()) if (!r.air && !r.d.setup) {
      const e = eta(W, r, crate) + (W.threat[r.cls * CELLS + crate] * 6) / r.hp - (old[r.id]?.k === 'crate' ? 1.5 : 0);
      if (e < bs) { bs = e; best = r; }
    }
    if (best) give(best, 'crate', crate);
  }

  // One unit to turn or guard each key that matters, best bargain first.
  const open = W.keys.filter((k) => {
    if (k.cell !== W.den && tr.heed < 1 && oversight(W, k) > tr.heed) return false;
    if (k.jam > T + 4 || Object.values(roles).some((q) => q.walk && q.goal === k.cell)) return false;
    if (p.fort) return k.owner === 0 || lot(W).includes(k);
    if (push && p.drill && k.owner !== 0) return k.cell === plan.focus; // one order, one target, everybody
    if (plan.posture === 'regroup' && k.cell === W.den) return k.near < (p.drill && plan.focus === W.home ? 1 : 3); // the doorstep is never left open
    if (k.owner === 0 && plan.posture === 'regroup' && k.near > 1) return false;
    if (k.owner === 0) return k.turning === 1 || (k.foeEta < T + 1.5 && (T < 18 || k.foeEta < 5));
    if (plan.posture === 'regroup') return !k.near;
    return plan.posture !== 'siege' || k.worth >= 40;
  });
  while (open.length && free.size) {
    let best = null, key = null, bs = Infinity;
    for (const k of open) for (const r of free.values()) {
      const seated = r.cell === k.cell && !r.moving;
      if (r.air || (r.d.setup && !seated && (T > 10 || T <= 0))) continue;
      const e = eta(W, r, k.cell), late = e + (r.d.turn ?? RULES.turnTime) > T && T > 0 && T < 20 ? 14 : 0;
      const risk = Math.min(1.5, (W.threat[r.cls * CELLS + k.cell] * 3) / r.hp);
      let c = e * 1.7 + r.cost * (0.05 + 0.12 * Math.min(1, risk)) + late + risk * 14 + (r.d.setup ? 22 : 0) + (r.type === 'aegis' ? 7 : 0) - (r.type === 'runner' ? 7 : 0) - k.worth * 0.4;
      if (old[r.id]?.goal === k.cell || old[r.id]?.key === k.cell) c -= tr.zeal ? 14 : 6;
      // Whoever stands there already is the natural choice, unless he is on his last legs.
      if (seated) c += r.frac > 0.4 || !k.near ? -12 : 8;
      if (p.fort) c -= r.type === 'bastion' ? 14 : r.cls === 1 && !r.d.setup && r.type !== 'aegis' ? 5 : 0;
      if (c < bs) { bs = c; best = r; key = k; }
    }
    if (!best) break;
    const k = key;
    open.splice(open.indexOf(k), 1);
    const m = k.near ? fight(near(W.mine, W, k.cell, 4), near(W.foes, W, k.cell, 4)).margin : 1;
    const e = eta(W, best, k.cell) + (best.d.turn ?? RULES.turnTime);
    // The thief lets them have it and waits round the corner until there is no time left to answer.
    const sly = k.owner === 1 && T > e + (p.steal ? 1.6 : lerp(5.5, 2.6, tr.s)) && (p.steal ? T < 45 : minded(W, 4, tr.lurk) && (p.patience > 0.6 || (m < -0.15 && k.cell !== plan.focus)));
    const sitter = W.mine.find((q) => q !== best && !q.air && q.cell === k.cell && !q.moving);
    if (sitter && best.frac < sitter.frac + 0.25) continue;
    if (sly) give(best, 'lurk', staging(W, best, k.cell, old[best.id]?.goal, p.steal), { key: k.cell, pin: p.steal && T < 20 ? 1 : undefined });
    else if (k.owner === 0 || m >= -0.4 || T <= e + 8 || k.cell === plan.focus || k.cell === W.den || tr.s <= 0.3) give(best, 'hold', k.cell, { relief: sitter ? 1 : undefined, pin: (p.steal && T < 13) || (p.fort && best.cls === 1) || (push && tr.s < 0.35) ? 1 : undefined });
  }
  if (p.fort) escorts();

  // Raiders of opportunity.
  if (W.foeHarvesters.length && minded(W, 5, tr.raid) && T > 7 && plan.posture !== 'regroup' && !push && !p.fort) {
    let crew = p.harass > 0.45 ? 2 : p.harass > 0.15 || tr.s > 0.4 ? 1 : 0;
    // Everybody is needed for the keys once the count runs down against us.
    const spare = T > 16 || W.lead > 0 ? W.mine.length * lerp(0.2, 0.42, p.harass) : 0;
    crew = Math.min(crew, Math.round(spare)) - Object.values(roles).filter((r) => r.k === 'raid').length;
    const list = [...free.values()].filter((r) => !r.d.setup && r.d.move < 1.2).map((r) => {
      let v = 0, goal = -1;
      for (const h of W.foeHarvesters) {
        const rate = rateVs(r.type, h.type);
        if (rate < 10) continue;
        const guards = W.foes.filter((q) => rateVs(q.type, r.type) > 5 && eta(W, q, h.at) < 3).length;
        const s = h.worth * Math.exp(-(eta(W, r, h.at) + h.hp / rate / 1.6) / 20) - guards * 16;
        if (s > v) { v = s; goal = h.at; }
      }
      return { r, v: v * (old[r.id]?.k === 'raid' ? 1.35 : 1), goal };
    }).filter((q) => q.goal >= 0 && q.v > lerp(52, 16, p.harass)).sort((a, b) => b.v - a.v);
    for (const q of list) if (crew-- > 0) give(q.r, 'raid', q.goal);
  }

  // Everyone else fights over the focus.
  const rest = [...free.values()].sort((a, b) => dist(a.at, plan.focus) - dist(b.at, plan.focus) || a.id - b.id);
  if (plan.dig) {
    const taken = new Set(), calm = [...W.keys].sort((a, b) => a.near - b.near)[0].cell;
    // Whoever is out there already does not walk back through them.
    for (const r of rest) if (eta(W, r, W.home) < 6) give(r, 'lurk', shelter(W, r, old[r.id]?.goal, taken), { dig: 1, pin: 1 }); else give(r, 'fight', calm);
  }
  const gather = plan.dig ? W.home : !push && tr.band ? band(W, mem, tr, plan, rest) : -1, spot = gather >= 0 ? gather : plan.focus;
  for (const r of plan.dig ? [] : rest) {
    if (plan.posture === 'siege' && !r.d.setup) give(r, BASE_RATE[r.type] > 0 && r.frac > 0.4 ? 'siege' : 'fight', W.away);
    else if (push && !r.d.setup && r.frac > 0.4) give(r, 'push', spot, { pin: tr.s < 0.35 ? 1 : undefined });
    else give(r, 'fight', r.d.setup ? perch(W, r, spot, old[r.id]?.goal, tr) : spot, { pin: gather >= 0 && tr.s < 0.3 ? 1 : undefined });
  }
  plan.gather = gather; plan.yard = W.yard;
  mem.roles = roles;
  for (const id in mem.told) if (!W.byId.has(+id)) delete mem.told[id];
}
function raid(W, tr, old, free, give) {
  const prey = W.foeHarvesters; if (!prey.length) return;
  const pack = [...free.values()].filter((r) => r.d.move < 0.6 && rateVs(r.type, 'harvester') > 12 && r.frac > (old[r.id]?.out ? 0.3 : 0.55))
    .sort((a, b) => (old[b.id]?.k === 'raid') - (old[a.id]?.k === 'raid') || rateVs(b.type, 'harvester') - rateVs(a.type, 'harvester') || a.id - b.id).slice(0, tr.p.raiders);
  if (!pack.length) return;
  const out = pack.some((r) => old[r.id]?.out) || (pack.length >= tr.p.raiders && pack.every((r) => dist(r.at, pack[0].at) <= 3));
  if (!out) { for (const r of pack) give(r, 'raid', W.yard, { pin: 1 }); return; }
  const danger = (h) => W.foes.filter((v) => dist(v.at, h.at) <= v.d.range + 1).reduce((x, v) => x + v.cost, 0);
  const h = [...prey].sort((a, b) => danger(a) * 0.08 + dist(a.at, pack[0].at) + (a.hp / a.max) * 6 - (danger(b) * 0.08 + dist(b.at, pack[0].at) + (b.hp / b.max) * 6) || a.id - b.id)[0];
  // Too hot over there: leave it, unless they are already in the thick of it.
  if (fight(pack, W.foes.filter((v) => dist(v.at, h.at) <= 3 && v.d.dmg)).margin < -0.6 && pack.every((r) => dist(r.at, h.at) > 3)) return;
  for (const r of pack) give(r, 'raid', h.at, { id: h.id, out: 1, pin: 1 });
}
// The twins strike by the clock, both together, and gather in between. A hand that is after a harvester sees it through.
const strike = (T) => (T > 38 && T < 50) || (T > 13 && T <= 27) || (T > 0 && T <= 11);
// Two commanders, two places at once: while one hand plays for the keys, the other goes for a harvester or a key too
// far away for the same squad to answer both. Fast units and those already there make up the second hand.
function other(W, plan, old, free, give) {
  const T = W.T, crew = [...free.values()].filter((r) => r.frac > 0.35 && !r.d.setup);
  if (crew.length < 2 || T < 3) return;
  let best = null, bs = 0;
  const add = (o, s) => { if (dist(o.at, plan.focus) < 4) return; if (Object.values(old).some((r) => r.hand && (o.id ? r.id === o.id : r.goal === o.at))) s += 25; if (s > bs) { bs = s; best = o; } };
  for (const k of W.keys) if (k.owner !== 0) add({ at: k.cell }, 16 + k.worth * 0.5 - k.near * 6);
  if (T > 12 || W.lead > 0) for (const h of W.foeHarvesters) add({ at: h.at, id: h.id }, 30 + (1 - h.frac) * 10 - W.foes.filter((v) => v.d.dmg && dist(v.at, h.at) <= 3).length * 7);
  if (!best && W.lead > 0) best = { at: W.away, base: 1 };
  if (!best) return;
  const fit = (r) => (old[r.id]?.hand ? 6 : 0) - eta(W, r, best.at) + (best.id ? rateVs(r.type, 'harvester') * 0.12 : r.air ? -6 : 0);
  const n = Math.max(1, Math.round(crew.length * 0.45));
  const team = crew.sort((a, b) => fit(b) - fit(a) || a.id - b.id).slice(0, n), B = W.foes.filter((v) => v.d.dmg && dist(v.at, best.at) <= 3);
  // A hand that only gets slapped distracts nobody. Once it is on its way it takes more to call it back.
  if (B.length && fight(team, B).margin < (team.some((r) => old[r.id]?.hand) ? -0.45 : -0.1)) return;
  team.forEach((r, i) => (best.id ? give(r, 'raid', best.at, { id: best.id, out: 1, hand: 1, pin: 1 }) : best.base ? give(r, 'siege', best.at, { hand: 1, pin: 1 }) : give(r, i || r.air ? 'push' : 'hold', best.at, { hand: 1, pin: 1 })));
}
// Reinforcements do not walk into two or more enemies one at a time: they meet first and leave as a group.
function band(W, mem, tr, plan, rest) {
  const spot = plan.focus, B = W.foes.filter((v) => v.d.dmg && dist(v.at, spot) <= 3);
  let meet = rally(W); if (dist(meet, spot) < 3) meet = W.home;
  if (B.length < 2 || W.T < 15 || dist(W.home, spot) < 3 || spot === W.away || plan.posture === 'allin') { mem.band = B.length >= 2 ? spot : -1; return -1; }
  const there = rest.filter((r) => dist(r.at, spot) <= 3), here = rest.filter((r) => dist(r.at, meet) <= 2);
  if (there.length >= 2 || here.length >= 3 || (here.length >= 2 && fight(here, B, { mulA: W.mulMe, mulB: W.mulFoe }).margin > 0.1)) mem.band = spot;
  // Once off they keep going, until they are scattered or dead.
  else if (mem.band === spot && rest.filter((r) => dist(r.at, W.home) > 2).length < 2) mem.band = -1;
  return mem.band === spot ? -1 : meet;
}
// An honest mistake: for a few seconds at a time a weaker commander simply does not think about a key.
const oversight = (W, k) => { const x = Math.sin((k.cell + 3) * 12.9898 + Math.floor(W.time / 9) * 78.233 + W.side * 37.7) * 43758.5453; return x - Math.floor(x); };
const match = (r, foes) => { let b = 0; for (const v of foes) b = Math.max(b, rateVs(r.type, v.type)); return b; };
const nearest = (foes, r) => foes.reduce((a, v) => (dist(v.at, r.at) < dist(a.at, r.at) ? v : a)).at;

function wantsMending(W, r, tr, role, push) {
  if (tr.mend <= 0 || hash(r.id, 5, W.side) > 0.25 + tr.mend * 2) return false; // some are simply forgotten
  if (push && r.frac > 0.45) return false;
  const trip = steps(W.geo, r.type, r.at, W.home) * r.d.move, fixing = role?.k === 'mend';
  if (r.frac > (fixing ? 0.9 : (0.24 + 0.22 * tr.mend) * (r.type === 'colossus' ? 0.6 : 1))) return false;
  if (!fixing && r.cost < 40 && trip > 4) return false;
  if (W.T < trip * 0.5 + 7 && !r.air) {
    if (W.keys.some((k) => k.worth > 25 && eta(W, r, k.cell) < W.T + 1)) return false;
    if (W.keys.some((k) => k.cell === r.cell && k.swing > 25)) return false;
  }
  if (W.sim.s.zones.some((z) => z.k === 'repair' && z.side === W.side && dist(z.cell, r.at) <= 2)) return false;
  return trip < 13;
}

// Where a gun that has to stand still covers a spot from: in reach, out of theirs, and close to where it is.
export function perch(W, r, spot, kept, tr) {
  let best = r.at, bs = Infinity;
  // Somebody has to stand between the gun and them.
  const wall = tr?.p.screen ? W.mine.filter((m) => m !== r && !m.air && !m.d.setup && m.type !== 'aegis' && dist(m.at, spot) <= 6) : null;
  const reach = r.d.range - (spot === W.away ? 0 : 1);
  for (const c of WITHIN[Math.min(6, reach)][spot]) {
    const g = dist(c, spot);
    if (g < Math.max(2, r.d.minRange) || !W.sim.passable(c, r.air ? 1 : 0) || W.geo.keyIndex[c] >= 0) continue;
    const s = W.threat[r.cls * CELLS + c] * 0.35 + Math.max(0, steps(W.geo, r.type, r.at, c)) * 1.5 + steps(W.geo, 'rifle', c, W.home) * 0.5 + (reach - g) * 1.2
      - (r.cls === 0 && W.map.terrain[c] === '+' ? 2 : 0) - (c === kept ? 3 : 0) + (wall && !wall.some((m) => dist(m.at, W.away) < dist(c, W.away)) ? 9 : 0);
    if (s < bs) { bs = s; best = c; }
  }
  return best;
}

// A quiet hex close enough to pounce from. The thief cares more for quiet than for close, and stays put once there.
function staging(W, r, key, was, sure = 0) {
  let best = r.at, bs = Infinity;
  for (const c of WITHIN[4 + sure][key]) {
    const d = steps(W.geo, r.type, c, key);
    if (d < 2 || d > 5 + sure || W.map.blocked[c]) continue;
    const s = W.threat[r.cls * CELLS + c] * (0.6 + sure) + Math.abs(d - 3) * (4 - sure * 2) + steps(W.geo, r.type, r.at, c) * 1.2 + steps(W.geo, 'rifle', c, W.home) * (0.4 + sure * 0.6) - (c === was ? 4 : 0);
    if (s < bs) { bs = s; best = c; }
  }
  return best;
}
