// A single-player ladder. Opponents scale continuously with your rating, so it stays hard.
import { RIVALS } from './campaign.js';
import { MAPS } from '../sim/maps.js';

export const TIERS = [
  { min: 0, name: 'Cadet' }, { min: 1100, name: 'Operator' }, { min: 1250, name: 'Keyholder' },
  { min: 1400, name: 'Warden' }, { min: 1600, name: 'Marshal' }, { min: 1800, name: 'Launch Authority' },
];
export const tierOf = (rating) => TIERS.findLast((t) => rating >= t.min) || TIERS[0];
export const nextTier = (rating) => TIERS.find((t) => t.min > rating) || null;

// Rating 850 plays gently; 1800 is full skill; past that the rival also gets richer.
export const skillFor = (rating) => Math.max(0.05, Math.min(1, (rating - 800) / 1000));
export const incomeFor = (rating) => 1 + Math.max(0, Math.min(0.35, (rating - 1800) / 2000));

const mul = (seed) => () => { let t = (seed = (seed + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// The next opponent is fixed until you play them, so backing out cannot reroll a bad draw.
export function nextOpponent(profile) {
  const L = profile.ladder, rnd = mul(L.seed + L.games * 101);
  const pool = Object.values(RIVALS).filter((r) => r.id !== L.last && r.id !== 'pell');
  const rival = pool[Math.floor(rnd() * pool.length)];
  const maps = MAPS.filter((m) => m.id !== L.lastMap);
  const map = maps[Math.floor(rnd() * maps.length)];
  const rating = Math.round(Math.max(800, L.rating + (rnd() - 0.4) * 90));
  return { rival, map, rating, seed: Math.floor(rnd() * 1e9) };
}
export function ladderConfig(profile, opp) {
  return {
    map: opp.map.id, seed: opp.seed,
    sides: [{ deck: profile.deck, commander: profile.commander }, { deck: opp.rival.deck, commander: opp.rival.commander, mods: { income: incomeFor(opp.rating) } }],
    ai: [null, { skill: skillFor(opp.rating), persona: opp.rival.persona }],
  };
}
export function recordLadder(profile, opp, result) {
  const L = profile.ladder, expected = 1 / (1 + 10 ** ((opp.rating - L.rating) / 400));
  const k = L.games < 5 ? 64 : 36; // settle quickly into the right bracket
  let d = Math.round(k * ((result.won ? 1 : 0) - expected));
  if (result.won && L.streak >= 2) d += 6;
  const before = L.rating;
  L.rating = Math.max(800, L.rating + d); L.best = Math.max(L.best, L.rating);
  L.games++; if (result.won) { L.wins++; L.streak++; } else { L.losses++; L.streak = 0; }
  L.last = opp.rival.id; L.lastMap = opp.map.id;
  L.history = [...L.history, { r: L.rating, won: result.won, rival: opp.rival.id, t: Math.round(result.time) }].slice(-20);
  return { before, after: L.rating, delta: L.rating - before, promoted: tierOf(L.rating).min > tierOf(before).min };
}
