// Match-ups as the menus tell them: lists in order of use, and the hole in a loadout.
import { UNITS, COMBAT_UNITS } from '../../sim/data.js';
import { LEFT, goodAgainst } from '../../sim/matchup.js';
import { RIVALS } from '../../meta/campaign.js';
import { namePlural } from './dom.js';

// Units many rivals field come first: those are the match-ups a player meets.
const met = Object.fromEntries(COMBAT_UNITS.map((t) => [t, Object.values(RIVALS).filter((r) => r.deck.includes(t)).length]));
const left = (a, b) => LEFT[a]?.[b] || 0;
export const beats = (t) => COMBAT_UNITS.filter((o) => left(t, o)).sort((x, y) => met[y] * (50 + left(t, y)) - met[x] * (50 + left(t, x)));
export const beatenBy = (t) => COMBAT_UNITS.filter((o) => left(o, t)).sort((x, y) => met[y] * (50 + left(y, t)) - met[x] * (50 + left(x, t)));
// The best of `pool` against one unit, strongest first.
export const answersTo = (t, pool) => pool.filter((o) => left(o, t)).sort((x, y) => left(y, t) - left(x, t));
export const answers = (cls) => COMBAT_UNITS.filter((t) => goodAgainst(t).includes(cls));

// The first hole in a loadout, in words that fit one line, or null.
export function deckWarning({ deck, units }) {
  for (const [cls, what] of [['air', 'aircraft'], ['veh', 'vehicles'], ['inf', 'infantry']]) {
    const can = answers(cls); if (!deck.some((t) => can.includes(t))) return `Weak against ${what}. Add ${namePlural(can.find((t) => units.includes(t)))}.`;
  }
  return deck.filter((t) => UNITS[t].layer === 'ground').length < 2 ? 'Aircraft cannot take keys. Add ground units.' : null;
}
