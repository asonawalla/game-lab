// All tunable game data. Units are seconds, hexes and credits.
export const TICK = 1 / 20;

export const RULES = {
  startCredits: 160,
  creditCap: 400,
  income: 5.0,          // credits per second at match start
  incomeRamp: 0.045,    // added per second, per second elapsed
  harvester: { cost: 70, income: 1.35, max: 2, bounty: 20 }, // bounty: paid to whoever destroys one
  baseHp: 2000,
  missileDmg: 1000,
  firstTimer: 75,
  nextTimer: 62,        // later clocks: this, give or take nextSpread
  nextSpread: 8,
  reserves: 70,         // credits (and a charged commander power) for the side a missile just hit
  flight: 3.4,          // seconds from ignition to impact
  turnTime: 0.9,        // seconds standing on a key to turn it
  unitCap: 12,
  baseGun: { range: 2, dmg: 34, reload: 0.5 },
  baseHeal: { range: 1, rate: 0.08, calm: 2.5 },
  cover: 0.65,          // infantry in cover take this share of damage
  aegis: 0.6,           // allies next to an Aegis take this share
  rank: [70, 180],      // credits' worth of kills for each promotion
  rankDmg: 0.12, rankHp: 0.12, rankHeal: 0.25,
  crate: { first: 25, every: 28, credits: 45 },
  suddenDeath: 420,     // after this long, missiles do full damage and timers halve
};

export const STRUCTURES = {
  barracks: { name: 'Barracks', cost: 30, time: 2.5 },
  factory: { name: 'Factory', cost: 50, time: 3.5 },
  airfield: { name: 'Airfield', cost: 50, time: 4 },
};

// layer: ground|air. cls is what other weapons' `vs` tables look up.
// vs 0 (or missing) means it cannot target that class at all. vs.civ, when given, is used against harvesters.
// move: seconds per hex. setup: must stand still this long before firing.
const U = (o) => ({ layer: 'ground', minRange: 0, setup: 0, splash: 0, cd: 2.5, shot: 'bullet', shotTime: 0.08, ...o });
export const UNITS = {
  rifle: U({ name: 'Rifle Squad', from: 'barracks', cls: 'inf', cost: 30, hp: 240, move: 0.9, range: 2, dmg: 15, reload: 0.5, cd: 2, vs: { inf: 1, veh: 0.3, air: 0.7, base: 0.08 }, blurb: 'Good against infantry.' }),
  rocket: U({ name: 'Rocket Team', from: 'barracks', cls: 'inf', cost: 50, hp: 210, move: 1.05, range: 3, dmg: 62, reload: 1.7, cd: 2.5, shot: 'rocket', shotTime: 0.35, vs: { inf: 0.3, veh: 1.5, air: 1.3, base: 0.15 }, blurb: 'Good against vehicles and aircraft. Weak against infantry.' }),
  scorcher: U({ name: 'Scorchers', from: 'barracks', cls: 'inf', cost: 50, hp: 360, move: 0.8, range: 1, dmg: 22, reload: 0.3, cd: 2.5, shot: 'flame', shotTime: 0.1, vs: { inf: 1.5, veh: 0.5, air: 0, base: 0.2 }, blurb: 'Beats all other infantry.' }),
  marksman: U({ name: 'Marksman', from: 'barracks', cls: 'inf', cost: 60, hp: 150, move: 0.95, range: 4, dmg: 120, reload: 2.3, setup: 0.5, cd: 3, shot: 'sniper', shotTime: 0.05, vs: { inf: 1.4, veh: 0.2, air: 0.35, base: 0.05 }, blurb: 'Hits infantry hard from far away. Cannot fire while moving.' }),
  runner: U({ name: 'Key Runner', from: 'barracks', cls: 'inf', cost: 35, hp: 210, move: 0.52, range: 1, dmg: 14, reload: 0.5, cd: 2.5, turn: 0.25, vs: { inf: 1, veh: 0.25, air: 0.4, base: 0.05 }, blurb: 'Fast. Takes a key almost instantly.' }),
  dingo: U({ name: 'Dingo', from: 'factory', cls: 'veh', cost: 55, hp: 330, move: 0.5, range: 2, dmg: 11, reload: 0.28, cd: 2.5, shot: 'bullet', vs: { inf: 1.15, veh: 0.35, air: 0.6, base: 0.08, civ: 1 }, blurb: 'Fast. Good against infantry and harvesters.' }),
  bastion: U({ name: 'Bastion', from: 'factory', cls: 'veh', cost: 90, hp: 700, move: 0.95, range: 2, dmg: 75, reload: 1.5, cd: 3.5, shot: 'shell', shotTime: 0.16, vs: { inf: 0.5, veh: 1.15, air: 0, base: 0.15 }, blurb: 'Tough. Good against vehicles.' }),
  hailstorm: U({ name: 'Hailstorm', from: 'factory', cls: 'veh', cost: 80, hp: 420, move: 0.8, range: 3, dmg: 14, reload: 0.35, cd: 3, shot: 'flak', shotTime: 0.12, vs: { inf: 0.5, veh: 0.25, air: 2.3, base: 0.05 }, blurb: 'Beats all aircraft.' }),
  longbow: U({ name: 'Longbow', from: 'factory', cls: 'veh', cost: 95, hp: 370, move: 1.2, range: 5, minRange: 2, dmg: 175, reload: 3.2, setup: 0.8, splash: 0.6, cd: 4, shot: 'arty', shotTime: 0.5, vs: { inf: 1.1, veh: 1, air: 0, base: 0.2 }, blurb: 'Hits groups of units. Cannot fire at a unit next to it.' }),
  aegis: U({ name: 'Aegis', from: 'factory', cls: 'veh', cost: 60, hp: 600, move: 0.8, range: 1, dmg: 10, reload: 0.5, cd: 3.5, aura: 1, vs: { inf: 0.8, veh: 0.4, air: 0.4, base: 0.05 }, blurb: 'Units next to it take 40% less damage.' }),
  colossus: U({ name: 'Colossus', from: 'factory', cls: 'veh', cost: 180, hp: 1600, move: 1.45, range: 2, dmg: 125, reload: 1.7, cd: 6, shot: 'shell', shotTime: 0.16, vs: { inf: 0.7, veh: 1.2, air: 0.35, base: 0.25 }, blurb: 'The toughest and slowest unit.' }),
  wasp: U({ name: 'Wasps', from: 'airfield', cls: 'air', layer: 'air', cost: 50, hp: 345, move: 0.42, range: 1, dmg: 16, reload: 0.28, cd: 2.5, vs: { inf: 1.1, veh: 0.65, air: 0.7, base: 0.08 }, blurb: 'Fast. Good against infantry.' }),
  kestrel: U({ name: 'Kestrel', from: 'airfield', cls: 'air', layer: 'air', cost: 95, hp: 500, move: 0.65, range: 2, dmg: 60, reload: 1.2, cd: 3.5, shot: 'rocket', shotTime: 0.28, vs: { inf: 0.4, veh: 1.35, air: 0, base: 0.15 }, blurb: 'Good against vehicles. Bastions cannot shoot it.' }),
  swift: U({ name: 'Swift', from: 'airfield', cls: 'air', layer: 'air', cost: 60, hp: 330, move: 0.34, range: 2, dmg: 26, reload: 0.45, cd: 3, vs: { inf: 0.25, veh: 0.3, air: 1.4, base: 0.05 }, blurb: 'Beats all other aircraft. Weak against infantry and vehicles.' }),
  anvil: U({ name: 'Anvil', from: 'airfield', cls: 'air', layer: 'air', cost: 110, hp: 680, move: 0.9, range: 1, dmg: 150, reload: 2.2, splash: 0.5, cd: 5, shot: 'bomb', shotTime: 0.4, vs: { inf: 1, veh: 0.85, air: 0, base: 0.42 }, blurb: 'Bombs bases and groups of units.' }),
  tender: U({ name: 'Tender', from: 'airfield', cls: 'air', layer: 'air', cost: 60, hp: 260, move: 0.6, range: 2, dmg: 0, heal: 10, reload: 0.5, cd: 3.5, shot: 'heal', vs: {}, blurb: 'Repairs the most damaged unit near it. Has no weapon.' }),
  harvester: U({ name: 'Harvester', from: null, cls: 'veh', cost: 70, hp: 620, move: 0.9, range: 0, dmg: 0, reload: 1, cd: 1, civilian: true, vs: {}, blurb: 'Earns credits until it is destroyed.' }),
};
for (const k in UNITS) UNITS[k].id = k;
export const COMBAT_UNITS = Object.keys(UNITS).filter((k) => !UNITS[k].civilian);

export const COMMANDERS = {
  voss: { name: 'Mara Voss', ability: 'lance', abilityName: 'Orbital Lance', cost: 55, cd: 30, first: 20, radius: 1, delay: 1.6, dmg: 380, edge: 195, blurb: 'After a short delay, a beam hits the enemies in seven hexes.' },
  okoro: { name: 'Tobi Okoro', ability: 'repair', abilityName: 'Field Repair', cost: 40, cd: 28, first: 15, radius: 2, time: 4, rate: 0.12, blurb: 'Repairs half the health of your units in a wide area over four seconds.' },
  rook: { name: 'Lin Rook', ability: 'pod', abilityName: 'Drop Pod', cost: 40, cd: 24, first: 20, radius: 0, delay: 1.4, dmg: 110, blurb: 'Drops a promoted Rifle Squad on any open hex. It is stronger than a new one.' },
  halloran: { name: 'Ines Halloran', ability: 'emp', abilityName: 'Blackout', cost: 45, cd: 32, first: 20, radius: 1, delay: 0.6, stun: 4.5, stunInf: 1.5, blurb: 'Stops enemies in seven hexes: vehicles and aircraft for 4.5 seconds, infantry for 1.5.' },
  drey: { name: 'Anton Drey', ability: 'overdrive', abilityName: 'Overdrive', cost: 35, cd: 28, first: 20, radius: -1, time: 7, speed: 1.6, fire: 1.5, blurb: 'All your units move and fire faster for seven seconds.' },
  sable: { name: 'Sable', ability: 'lockout', abilityName: 'Lockout', cost: 45, cd: 34, first: 25, radius: 0, time: 8, blurb: 'Frees one key. Nobody can take it for eight seconds.' },
};
for (const k in COMMANDERS) COMMANDERS[k].id = k;

// Damage multiplier of unit type `a` shooting at unit type `b`. 0: cannot target it.
export const versus = (a, b) => { const v = UNITS[a].vs, t = UNITS[b]; return (t.civilian && v.civ) || v[t.cls] || 0; };
export const dps = (t) => UNITS[t].dmg / UNITS[t].reload;
