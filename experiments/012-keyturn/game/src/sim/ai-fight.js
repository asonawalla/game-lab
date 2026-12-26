// A quick forecast of a fight: who is left standing if these two groups meet, and at what cost.
// It ignores terrain on purpose. The opponent asks it hundreds of times a match.
import { CELLS, DIST } from './hex.js';
import { UNITS, RULES } from './data.js';
import { RATE, clsOf } from './ai-geo.js';

const MAX = 32, DT = 0.5;
const hpA = new Float64Array(MAX), hpB = new Float64Array(MAX);
const arrive = [new Float64Array(MAX * MAX), new Float64Array(MAX * MAX)];
const worth = (g) => g.cost * (0.35 + 0.65 * Math.max(0, g.hp / g.max));

function approach(P, Q, out, still) {
  for (let i = 0; i < P.length; i++) {
    const p = P[i], d = UNITS[p.type];
    for (let j = 0; j < Q.length; j++) {
      const q = Q[j], gap = DIST[p.cell * CELLS + q.cell] - d.range;
      let t = 0;
      if (gap > 0) t = gap / ((still ? 0.15 : 0.9) / d.move + 0.45 / UNITS[q.type].move);
      out[i * MAX + j] = t + (p.stun || 0) + (d.setup && gap > 0 ? d.setup + 0.4 : 0);
    }
  }
}
function volley(P, hpP, Q, hpQ, out, t, mul, shield) {
  for (let i = 0; i < P.length; i++) {
    if (hpP[i] <= 0) continue;
    const p = P[i], d = UNITS[p.type], r = RATE[p.type];
    if (d.heal) {
      let w = -1, f = 0.97;
      for (let k = 0; k < P.length; k++) if (k !== i && hpP[k] > 0 && hpP[k] / P[k].max < f) { f = hpP[k] / P[k].max; w = k; }
      if (w >= 0) hpP[w] = Math.min(P[w].max, hpP[w] + (d.heal / d.reload) * DT);
      continue;
    }
    let best = -1, bs = 0;
    for (let j = 0; j < Q.length; j++) {
      if (hpQ[j] <= 0 || out[i * MAX + j] > t) continue;
      const m = d.vs[UNITS[Q[j].type].cls] || 0;
      if (!m) continue;
      const s = m + (1 - hpQ[j] / Q[j].max) * 0.45;
      if (s > bs) { bs = s; best = j; }
    }
    if (best < 0) continue;
    const q = Q[best];
    let dmg = r[clsOf[q.type]] * mul * (1 + RULES.rankDmg * (p.rank || 0)) * (q.guard || 1) * DT;
    if (shield && q.type !== 'aegis') dmg *= 0.76;
    hpQ[best] -= dmg;
    if (d.splash) {
      let n = 0;
      for (let j = 0; j < Q.length && n < 2; j++) if (j !== best && hpQ[j] > 0) { hpQ[j] -= dmg * d.splash * 0.6; n++; }
    }
  }
}
const has = (P, hp, type) => { for (let i = 0; i < P.length; i++) if (hp[i] > 0 && P[i].type === type) return true; return false; };

// Groups are arrays of {type, hp, max, cost, cell, rank, stun, guard}. `hold` 1: A stands its ground, 2: B does.
// Returns credits' worth lost by each side and a margin in -1..1.
export const forecast = { lostA: 0, lostB: 0, margin: 0 };
export function fight(A, B, { seconds = 14, hold = 0, mulA = 1, mulB = 1 } = {}) {
  const nA = Math.min(MAX, A.length), nB = Math.min(MAX, B.length), f = forecast;
  f.lostA = f.lostB = f.margin = 0;
  if (!nA || !nB) return f;
  if (nA < A.length) A = A.slice(0, nA);
  if (nB < B.length) B = B.slice(0, nB);
  for (let i = 0; i < nA; i++) hpA[i] = A[i].hp;
  for (let i = 0; i < nB; i++) hpB[i] = B[i].hp;
  approach(A, B, arrive[0], hold === 1); approach(B, A, arrive[1], hold === 2);
  for (let t = 0; t < seconds; t += DT) {
    volley(A, hpA, B, hpB, arrive[0], t, mulA, has(B, hpB, 'aegis'));
    volley(B, hpB, A, hpA, arrive[1], t, mulB, has(A, hpA, 'aegis'));
    if (!alive(hpA, nA) || !alive(hpB, nB)) break;
  }
  let a0 = 0, b0 = 0;
  for (let i = 0; i < nA; i++) { const w = worth(A[i]); a0 += w; f.lostA += hpA[i] <= 0 ? w : w - A[i].cost * (0.35 + 0.65 * Math.min(1, hpA[i] / A[i].max)); }
  for (let i = 0; i < nB; i++) { const w = worth(B[i]); b0 += w; f.lostB += hpB[i] <= 0 ? w : w - B[i].cost * (0.35 + 0.65 * Math.min(1, hpB[i] / B[i].max)); }
  f.margin = (f.lostB - f.lostA) / Math.max(30, Math.max(a0, b0));
  return f;
}
const alive = (hp, n) => { for (let i = 0; i < n; i++) if (hp[i] > 0) return true; return false; };
