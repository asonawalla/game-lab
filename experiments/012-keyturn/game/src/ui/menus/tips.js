// One specific piece of advice after a defeat, from what the rival really used and what it did. Two short sentences at most.
// Only advice to change the loadout says "Bring"; the results page then leads there.
import { count, namePlural } from './dom.js';
import { surname } from './parts.js';
import { answers, answersTo } from './matchups.js';
import { UNITS, RULES } from '../../sim/data.js';
import { getMap } from '../../sim/maps.js';
import { dist } from '../../sim/hex.js';

const LATE = 6; // seconds: a lead this young decided the launch at the last moment
const NTH = ['first', 'second', 'third', 'fourth', 'fifth'];
const named = (t) => (t === 'colossus' ? 'a Colossus' : namePlural(t)); // nobody ever has two
const either = (ts) => ts.map(named).join(' or ');
// "five of the nine", "11 of the 25", "all six"
const share = (n, all) => { const say = all > 10 ? String : count; return n === all ? `all ${say(all)}` : `${say(n)} of the ${say(all)}`; };
const some = (n, one, many = one + 's') => `${count(n)} ${n === 1 ? one : many}`;
// Has this map a key that is closer to us than to them?
export const homeKey = (mapId) => { const m = mapId && getMap(mapId); return !!m && m.keys.some((k) => dist(k, m.bases[0]) < dist(k, m.bases[1])); };
// What destroyed most of our units: {how, n, all}, or null when nothing stands out.
export function nemesis({ lostTo = {} }) {
  const all = Object.values(lostTo).reduce((a, b) => a + b, 0), [how, n] = Object.entries(lostTo).sort((a, b) => b[1] - a[1])[0] || [];
  return n >= 3 && n >= all * 0.35 ? { how, n, all } : null;
}
// Every launch in the sim's log, with how long the side that fired had been ahead. Zero: the clock had run out tied.
export function launches({ log = [] }) {
  const out = []; let lead = 0, since = 0;
  for (const [kind, t, a, b] of log) {
    if (kind === 'keys' && Math.sign(a - b) !== lead) { lead = Math.sign(a - b); since = t; }
    if (kind === 'launch') out.push({ by: a, held: lead === (a ? -1 : 1) ? t - since : 0 });
  }
  return out;
}

export function tipFor({ result: s, rival: r, profile: { deck, units }, mapId, tries = 1 }) {
  const who = surname(r), out = [], add = (text) => out.push(text), mins = s.time / 60, home = homeKey(mapId);
  const quick = deck.some((t) => UNITS[t].layer === 'ground' && UNITS[t].move < 0.6) ? 'a fast unit' : 'a unit';
  const f = s.fielded || {}, used = (cls) => Object.keys(f).filter((t) => t !== 'harvester' && UNITS[t].cls === cls).reduce((n, t) => n + f[t], 0), air = used('air'), veh = used('veh');
  const lacks = (cls) => !deck.some((t) => answers(cls).includes(t)), bring = (cls) => either(answers(cls).filter((t) => units.includes(t)).slice(0, 2));

  if (!s.keysTurned) return `You did not take a key. Send your first unit to stand on ${home ? 'the key near your base' : 'one'}.`;

  const fired = launches(s), i = fired.findLastIndex((q) => q.by === 1 && q.held <= LATE), late = fired[i];
  if (late?.held < 0.06) add('You were tied at zero, and the enemy took the lead first. Keep ' + quick + ' near a key for that moment.');
  else if (late) add(`The enemy took the lead ${some(+late.held.toFixed(1), 'second')} before the ${fired.length > 1 ? (NTH[i] || 'last') + ' ' : ''}launch. Keep ${quick} near the middle for the last ten seconds.`);
  if (air > 1 && lacks('air')) add(`${who} used ${count(air)} aircraft, and your loadout is weak against aircraft. Bring ${bring('air')}.`);
  if (veh > 2 && lacks('veh')) add(`${who} used ${count(veh)} vehicles, and your loadout is weak against vehicles. Bring ${bring('veh')}.`);
  if (s.reason === 'units') add('Enemy units destroyed your base. Send two or three units back when they attack it.');
  const robbed = `You lost ${some(s.harvestersLost, 'harvester')}. Keep a cheap unit beside each one.`, raided = s.harvestersLost > 1 || (s.harvestersLost && r.persona.harass >= 0.5);
  if (raided) add(robbed);
  const foe = nemesis(s), foils = foe && UNITS[foe.how] ? answersTo(foe.how, units) : [], own = foils.filter((t) => deck.includes(t)), best = (own.length ? own : foils).slice(0, 2);
  if (best.length) add(`${foe.how === 'colossus' ? 'A Colossus' : namePlural(foe.how)} destroyed ${share(foe.n, foe.all)} units you lost. ${own.length ? 'Send' : 'Bring'} ${best.map(named).join(own.length ? ' and ' : ' or ')} against ${foe.how === 'colossus' ? 'it' : 'them'}.`);
  if (foe?.how === 'base') add(`The guns on the enemy base destroyed ${count(foe.n)} of your units. They reach ${some(RULES.baseGun.range, 'hex', 'hexes')}.`);
  if (foe?.how === 'lance') add(`The Orbital Lance destroyed ${count(foe.n)} of your units. Move units away as soon as its ring appears.`);
  if (s.deployed / mins < 3.4) add(`You bought ${some(s.deployed, 'unit')} in ${mins < 1 ? 'under a minute' : mins < 2 ? 'under two minutes' : `${count(Math.round(mins))} minutes`}. Buy another as soon as you have the credits.`);
  if (s.keysTurned < 5 && mins > 1.5) add(`You took ${some(s.keysTurned, 'key')}. ` + (units.includes('runner') && !deck.includes('runner') ? 'Bring a Key Runner, which takes a key almost instantly.'
    : s.keysTurned > 1 ? 'When you lose a key, send two or three units together to take it back.' : home ? 'Once you hold the key near your base, send a second unit to the next one.' : 'Send your first two units to two different keys.'));
  if (s.lost > s.killed * 1.6 && s.lost > 4) add('You lost far more units than you destroyed. Send damaged units back to your base for repair.');
  if (f.longbow) add('A Longbow cannot fire at a unit next to it. Send ' + quick + ' right up to it.');
  if (r.commander === 'halloran') add('Blackout stops all your units in seven hexes. Keep them apart.');
  if (s.enemyHp <= RULES.missileDmg) add('One more missile would have won the match. While you hold more keys, leave your units on them.');
  if (f.colossus) add('A Colossus is slow. Take the keys it is not walking toward.');
  if (r.persona.patience >= 0.8) add(`${who} takes keys in the last few seconds. Keep ${quick} near the middle.`);
  if (s.harvestersLost && !raided) add(robbed);
  if (!s.harvesters) add(`You did not buy a harvester. One pays for itself in about ${Math.round(RULES.harvester.cost / RULES.harvester.income / 5) * 5} seconds.`);
  if (mapId && getMap(mapId).crates.length) add(`Crates drop on this map. The first ground unit to reach one gets ${RULES.crate.credits} credits.`);
  add('Only the keys held at zero count. Attack a key in the last ten seconds.');
  // The best advice first, then the next best if they come back for more.
  return out[(Math.max(1, tries) - 1) % Math.min(3, out.length)];
}
