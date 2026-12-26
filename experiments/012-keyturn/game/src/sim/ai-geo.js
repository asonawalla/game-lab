// Static distance tables for one map, and unit-versus-unit tables shared by the whole opponent.
// Nothing here changes during a match, so it lives outside the saved state.
import { CELLS, NEIGHBORS, Z, dist } from './hex.js';
import { UNITS, RULES, versus } from './data.js';

const cache = {};
const FAR = 60;

// foot[a * CELLS + b]: hexes a ground unit walks from a to b. Blocked goals count the hex beside them.
export function geoOf(map) {
  if (cache[map.id]) return cache[map.id];
  const foot = new Uint8Array(CELLS * CELLS).fill(FAR), q = new Int16Array(CELLS);
  for (let a = 0; a < CELLS; a++) {
    const row = a * CELLS;
    let h = 0, t = 0;
    q[t++] = a; foot[row + a] = 0;
    while (h < t) {
      const c = q[h++];
      if (map.blocked[c] && c !== a) continue;
      for (const n of NEIGHBORS[c]) if (foot[row + n] === FAR) { foot[row + n] = foot[row + c] + 1; q[t++] = n; }
    }
  }
  // How open a hex is. Choke points have few walkable neighbours.
  const open = new Uint8Array(CELLS);
  for (let c = 0; c < CELLS; c++) for (const n of NEIGHBORS[c]) if (!map.blocked[n]) open[c]++;
  const keyIndex = new Int8Array(CELLS).fill(-1);
  map.keys.forEach((c, i) => { keyIndex[c] = i; });
  // Per side: the key on our own doorstep, if there is one, and the hex a few steps out where troops meet.
  const den = map.bases.map((b, i) => map.keys.filter((k) => foot[b * CELLS + k] < foot[map.bases[1 - i] * CELLS + k]).sort((x, y) => foot[b * CELLS + x] - foot[b * CELLS + y])[0] ?? -1);
  const yard = map.bases.map((b, i) => {
    const to = den[i] >= 0 ? den[i] : map.keys.reduce((x, y) => (foot[b * CELLS + y] < foot[b * CELLS + x] ? y : x));
    let best = b, bs = Infinity;
    for (let c = 0; c < CELLS; c++) if (foot[b * CELLS + c] === 3 && !map.blocked[c] && keyIndex[c] < 0) { const s = foot[c * CELLS + to] + Math.abs(Z[c]) * 0.01 + Z[c] * 0.001; if (s < bs) { bs = s; best = c; } }
    return best;
  });
  return (cache[map.id] = { foot, open, keyIndex, den, yard });
}

const NAMES = Object.keys(UNITS);
export const CLS = { inf: 0, veh: 1, air: 2 }, CIV = 3; // harvesters are a class of their own: some guns are kinder to them, some are not
export const clsOf = {}, airborne = {};
// Sustained damage per second of each unit against each class, and against a base.
export const RATE = {}, BASE_RATE = {};
for (const a of NAMES) {
  const d = UNITS[a];
  clsOf[a] = d.civilian ? CIV : CLS[d.cls]; airborne[a] = d.layer === 'air';
  RATE[a] = ['rifle', 'bastion', 'wasp', 'harvester'].map((b) => (d.dmg * versus(a, b)) / d.reload);
  BASE_RATE[a] = (d.dmg * (d.vs.base || 0)) / d.reload;
}
export const rateVs = (a, b) => RATE[a][clsOf[b]];
export const gunRate = () => RULES.baseGun.dmg / RULES.baseGun.reload;

export function travel(geo, type, from, to) {
  return (airborne[type] ? dist(from, to) : geo.foot[from * CELLS + to]) * UNITS[type].move;
}
export function steps(geo, type, from, to) {
  return airborne[type] ? dist(from, to) : geo.foot[from * CELLS + to];
}
