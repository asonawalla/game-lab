// Who beats whom for the same money. The marks in a match, the icons on cards, the Loadout, How to play and the advice after a
// defeat all ask here, so they cannot disagree.
import { UNITS, COMBAT_UNITS, versus } from './data.js';

// Fought out in the real rules, equal credits a side on open ground: once going for enemies that wait, once meeting them halfway.
// The number is the health the winner has left after the worse of the two, in per cent. Below 30 nobody is said to win.
// test/matchup.test.js fights it all again, and prints the new table when the rules have moved on.
export const LEFT = {
  rifle: { rocket: 81, runner: 64, kestrel: 76, swift: 74 },
  rocket: { bastion: 67, hailstorm: 77, aegis: 70, colossus: 42, kestrel: 80, swift: 77 },
  scorcher: { rifle: 36, rocket: 88, marksman: 45, runner: 82, bastion: 43, hailstorm: 62, aegis: 40 },
  marksman: { rocket: 78 },
  runner: { rocket: 62 },
  dingo: { rifle: 74, scorcher: 36, marksman: 89, runner: 92, swift: 52 },
  bastion: { rifle: 36, marksman: 85, runner: 84, dingo: 87, hailstorm: 97, aegis: 91 },
  hailstorm: { marksman: 76, runner: 67, wasp: 61, kestrel: 56, swift: 88, anvil: 39 },
  longbow: { rifle: 79, rocket: 33, marksman: 96, runner: 80, dingo: 71, hailstorm: 94, aegis: 55 },
  aegis: { marksman: 77, runner: 67 },
  colossus: { rifle: 83, marksman: 99, runner: 91, dingo: 97, bastion: 68, hailstorm: 97, longbow: 60, aegis: 99 },
  wasp: { rifle: 37, rocket: 46, scorcher: 94, marksman: 83, runner: 88, dingo: 53, bastion: 92, longbow: 96, aegis: 74, colossus: 62, kestrel: 92, anvil: 88 },
  kestrel: { dingo: 59, bastion: 100, longbow: 100, aegis: 85, colossus: 68 },
  swift: { wasp: 55, kestrel: 100, anvil: 99 },
  anvil: { rifle: 50, rocket: 44, scorcher: 96, marksman: 90, runner: 88, dingo: 68, bastion: 99, longbow: 99, aegis: 90, colossus: 87 },
};
// A win that takes forever is no answer, so the weapon has to suit the target as well.
export const SUITS = 0.5;
const armed = (t) => UNITS[t].dmg > 0;
export const beats = (a, b) => (armed(b) ? !!LEFT[a]?.[b] : armed(a) && versus(a, b) >= SUITS);
// 1: a wins, -1: b does, 0: nobody clearly.
export const clash = (a, b) => (beats(a, b) ? 1 : beats(b, a) ? -1 : 0);
// How many armed units of a class `t` beats, less those that beat it.
export const lead = (t, cls) => COMBAT_UNITS.reduce((n, o) => n + (UNITS[o].cls === cls && armed(o) ? clash(t, o) : 0), 0);
// The classes a unit is a good answer to: its weapon does full damage, and it does not lose more of those fights than it wins.
export const goodAgainst = (t) => ['inf', 'veh', 'air'].filter((c) => UNITS[t].vs[c] >= 1 && lead(t, c) >= 0);
