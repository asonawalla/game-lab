// The map always uses the same logical axes. The renderer rotates that space for portrait.
export const STEP = 0.05;
export const BASE = [30, 38];
export const CAP = 5;
export const MAX_SUPPLY = 160;
export const SALVAGE = 25;
export const LOCK_TIME = 3;
export const LIMIT = 180;
export const RELAYS = ['A', 'B', 'C'];
export const CLASS = ['Infantry', 'Armor', 'Air'];
export const TEAM = ['Vanguard', 'Legion'];
export const UNIT = [
  {
    name: 'Rifle',
    long: 'Rifle squad',
    type: 0,
    cost: 20,
    hp: 100,
    speed: 1.55,
    interval: 0.5,
    hit: [10, 3, 4],
    range: 1,
    strong: 'Infantry',
    weak: [2],
    info: 'Use Rifles to hold relays and protect Rockets from infantry.',
  },
  {
    name: 'Rocket',
    long: 'Rocket team',
    type: 0,
    cost: 30,
    hp: 90,
    speed: 1.22,
    interval: 1.2,
    hit: [8, 34, 40],
    range: 1,
    strong: 'Armor and air',
    weak: [0],
    info: 'Use Rockets against Tanks and Wasps. Protect them with Rifles.',
  },
  {
    name: 'Rover',
    long: 'Rover buggy',
    type: 1,
    cost: 30,
    hp: 108,
    speed: 2.6,
    interval: 0.4,
    hit: [11, 3, 8],
    range: 1,
    strong: 'Infantry',
    weak: [3],
    info: 'Send a Rover to collect crystals or capture an empty relay.',
  },
  {
    name: 'Tank',
    long: 'Siege tank',
    type: 1,
    cost: 50,
    hp: 172,
    speed: 1.38,
    interval: 1.25,
    hit: [12, 40, 0],
    range: 1,
    strong: 'Armor',
    weak: [1, 4],
    info: 'Send Rockets with a Tank to protect it from Wasps.',
  },
  {
    name: 'Wasp',
    long: 'Wasp gunship',
    type: 2,
    cost: 50,
    hp: 102,
    speed: 2.35,
    interval: 0.65,
    hit: [12, 18, 6],
    range: 1,
    strong: 'Armor',
    weak: [1],
    info: 'Wasps fly over rocks and can capture relays.',
  },
  {
    name: 'Atlas',
    long: 'Atlas mech',
    type: 1,
    cost: 85,
    hp: 205,
    speed: 0.92,
    interval: 1.65,
    hit: [39, 41, 0],
    range: 2,
    strong: 'Ground units',
    weak: [4],
    info: 'An Atlas fires over rocks and damages nearby ground units.',
  },
];

// A grounded army needs a viable answer to an Atlas on both the field
// and the in-battle unit reference.
export function strength(type, game) {
  return type === 1 && game && !game.allowed(4) ? 'Armor' : UNIT[type].strong;
}
export function counters(type, game) {
  if (!game) return UNIT[type].weak;
  if (type === 5 && !game.allowed(4)) return [1];
  return UNIT[type].weak.filter((i) => game.allowed(i));
}

export const POWERS = [
  {
    name: 'Pulse',
    long: 'Pulse bomb',
    icon: 'pulse',
    cooldown: 29,
    delay: 1.7,
    target: 1,
    info: 'After 1.7 seconds, Pulse deals 65 damage to the target and 38 to adjacent enemies.',
  },
  {
    name: 'Repair',
    long: 'Repair field',
    icon: 'repair',
    cooldown: 26,
    delay: 0.25,
    target: 0,
    info: 'Restore up to 64 health to each of your units in and around the target hex.',
  },
  {
    name: 'Surge',
    long: 'Power surge',
    icon: 'surge',
    cooldown: 26,
    delay: 0.25,
    target: 0,
    info: 'Your units in and around the target hex move and fire 70% faster for 7 seconds.',
  },
];

// Each cell ID is row * 10 + column. Odd rows are half a hex to the left.
export const CELLS = [],
  HEX = [],
  ADJ = [];
for (let row = 0; row < 7; ++row) {
  const odd = row % 2;
  for (let col = 0; col < 8 + odd; col++) {
    const id = row * 10 + col;
    CELLS.push(id);
    HEX[id] = { id, row, col, x: col + (1 - odd) * 0.5, y: row };
  }
}
export const DIST = [];
for (const id of CELLS) {
  const a = HEX[id];
  DIST[id] = new Uint8Array(70);
  for (const other of CELLS) {
    const b = HEX[other];
    const dy = Math.abs(a.y - b.y);
    DIST[id][other] = Math.max(dy, Math.abs(a.x - b.x) + dy / 2);
  }
  ADJ[id] = CELLS.filter((n) => DIST[id][n] === 1);
}
export const mirror = (id) => HEX[id].row * 10 + ((HEX[id].row % 2) + 7 - HEX[id].col);
const rowZones = [
  [13, 14, 15],
  [33, 34, 35],
  [53, 54, 55],
];
function map(name, art, zones, rocks, crystals) {
  const zoneAt = new Int8Array(70).fill(-1);
  zones.forEach((set, z) => set.forEach((k) => (zoneAt[k] = z)));
  const terrain = new Int8Array(70);
  for (const k of rocks) terrain[k] = 1;
  for (const k of BASE) terrain[k] = 2;
  return { name, art, zones, zoneAt, rocks, crystals, terrain };
}
// The first release used rotationally symmetric lanes. They remain available
// only to restore a suspended battle with its exact terrain and positions.
export const ORIGINAL_MAPS = [
  map('Dust Basin', 'dune', rowZones, [21, 26, 41, 46], [2, 65]),
  map(
    'Ice Divide',
    'snow',
    [
      [12, 13, 14],
      [33, 34, 35],
      [54, 55, 56],
    ],
    [4, 22, 25, 42, 45, 63],
    [16, 52],
  ),
  map(
    'Palm Reach',
    'palm',
    [
      [13, 14, 15],
      [23, 34, 44],
      [53, 54, 55],
    ],
    [11, 17, 32, 36, 51, 57],
    [24, 43],
  ),
  map(
    'Red Canyon',
    'dune',
    [
      [3, 14, 4],
      [33, 34, 35],
      [63, 54, 64],
    ],
    [12, 16, 23, 24, 43, 44, 52, 56],
    [32, 36],
  ),
  map(
    'Tide Flats',
    'palm',
    [
      [13, 14, 23],
      [33, 34, 35],
      [44, 54, 55],
    ],
    [2, 15, 21, 26, 41, 46, 53, 65],
    [17, 51],
  ),
  map(
    'Frostbite',
    'snow',
    [
      [12, 13, 22],
      [33, 34, 35],
      [45, 55, 56],
    ],
    [14, 24, 32, 36, 43, 54],
    [5, 62],
  ),
  map(
    'Twin Spires',
    'dune',
    [
      [14, 15, 24],
      [33, 34, 35],
      [43, 53, 54],
    ],
    [3, 11, 22, 26, 41, 45, 57, 64],
    [12, 56],
  ),
  map(
    'Green Hell',
    'palm',
    [
      [3, 13, 14],
      [23, 34, 44],
      [54, 55, 64],
    ],
    [1, 16, 21, 25, 32, 36, 42, 46, 52, 66],
    [15, 53],
  ),
  map(
    'Whiteout',
    'snow',
    [
      [13, 14, 15],
      [33, 34, 35],
      [53, 54, 55],
    ],
    [2, 5, 22, 24, 26, 41, 43, 45, 62, 65],
    [23, 44],
  ),
];

// The new arenas have a single shared silo. Teams start on opposite sides
// of a mirror axis through it. The two wings have equal routes to the mine.
function arena(name, art, west, middle, silo, rocks, ore) {
  const result = map(
    name,
    art,
    [west, middle, west.map(mirror)],
    [...new Set([...rocks, ...rocks.map(mirror)])],
    [ore, mirror(ore)],
  );
  result.silo = silo;
  result.terrain[silo] = 2;
  return result;
}
export const MAPS = [
  arena('Dust Basin', 'dune', [42, 52, 53], [23, 14, 24], 54, [21, 41], 1),
  arena('Ice Divide', 'snow', [12, 13, 22], [43, 54, 44], 14, [32, 41, 63], 61),
  arena('Palm Reach', 'palm', [21, 22, 32], [43, 54, 44], 34, [12, 23, 51], 2),
  arena('Red Canyon', 'dune', [12, 22, 23], [43, 54, 44], 14, [2, 21, 32, 52], 62),
  arena('Tide Flats', 'palm', [32, 42, 52], [13, 14, 15], 54, [12, 23, 41, 63], 61),
  arena('Frostbite', 'snow', [13, 22, 33], [43, 54, 44], 14, [11, 21, 41, 52], 2),
  arena('Twin Spires', 'dune', [12, 22, 32], [53, 54, 55], 34, [1, 13, 42, 63], 61),
  arena('Green Hell', 'palm', [32, 42, 41], [23, 14, 24], 34, [11, 22, 51, 63], 2),
  arena('Whiteout', 'snow', [42, 52, 53], [23, 14, 24], 54, [2, 21, 32, 41], 1),
];

export const BOTS = [
  {
    name: 'Recruit',
    delay: 3.45,
    first: 4.8,
    skill: 0.13,
    description: 'The enemy takes longer to respond to your orders.',
  },
  {
    name: 'Regular',
    delay: 2.35,
    first: 2.3,
    skill: 0.45,
    description: 'The enemy attacks open relays and flanks your units.',
  },
  {
    name: 'Veteran',
    delay: 1.47,
    first: 1.4,
    skill: 0.76,
    description: 'The enemy adapts to your units and challenges your lead before launch.',
  },
  {
    name: 'Ace',
    delay: 0.82,
    first: 0.75,
    skill: 1,
    description: 'The enemy reacts quickly and uses support against groups.',
  },
];
export const MODS = [
  { name: 'Standard', info: 'Hold more relays to fire the missile. Two hits win.' },
  { name: 'Gold rush', info: 'Crystals grant 45 supply and return twice as fast.' },
  { name: 'Blitz', info: 'The missile charges in 14 seconds.' },
  { name: 'Heavy metal', info: 'Both sides start with 120 supply.' },
  { name: 'No fly zone', info: 'Neither side can deploy Wasps.' },
  { name: 'Overclock', info: 'Support recharges twice as fast for both sides.' },
];
export const GOALS = {
  hold: ['Hold all three relays at once', (s) => s.triple],
  quick: ['Win in under 90 seconds', (_, t) => t < 90],
  cores: ['Collect two crystals', (s) => s.ore >= 2],
  kills: ['Destroy six enemy units', (s) => s.kills >= 6],
  power: ['Hit two enemies with one Pulse', (s) => s.maxPower >= 2],
  light: ['Win without an Atlas', (s) => !s.used[5]],
  mix: ['Use four different unit cards', (s) => s.used.filter(Boolean).length >= 4],
  steal: ['Take the lead past 75% charge', (s) => s.steals >= 1],
  air: ['Win without a Wasp', (s) => !s.used[4]],
};
// Build with the same rules on both sides. Missions change terrain, tempo and bot tendencies.
export const MISSIONS = [
  {
    title: 'First Contact',
    map: 0,
    bot: 0,
    power: 0,
    mod: 0,
    goal: 'hold',
    style: 'line',
    callsign: 'Flint',
    brief: 'Hold more relays than the enemy to fire the missile. Two hits win.',
  },
  {
    title: 'Cold Front',
    map: 1,
    bot: 0,
    power: 1,
    mod: 1,
    goal: 'cores',
    style: 'speed',
    callsign: 'Rook',
    brief: 'Send a Rover to collect crystals early.',
  },
  {
    title: 'Low Pass',
    map: 2,
    bot: 1,
    power: 0,
    mod: 0,
    goal: 'mix',
    style: 'air',
    callsign: 'Vega',
    brief: 'Use Rockets against Wasps and Rifles against infantry.',
  },
  {
    title: 'Hard Cover',
    map: 3,
    bot: 1,
    power: 2,
    mod: 4,
    goal: 'light',
    style: 'steel',
    callsign: 'Forge',
    brief: 'Use Surge as your units reach the enemy.',
  },
  {
    title: 'High Water',
    map: 4,
    bot: 1,
    power: 1,
    mod: 2,
    goal: 'quick',
    style: 'speed',
    callsign: 'Drift',
    brief: 'Move a Rover to an empty relay before the missile fires.',
  },
  {
    title: 'Iron Winter',
    map: 5,
    bot: 2,
    power: 0,
    mod: 3,
    goal: 'kills',
    style: 'steel',
    callsign: 'Knell',
    brief: 'Use a Wasp to attack an Atlas from the air.',
  },
  {
    title: 'Understory',
    map: 7,
    bot: 2,
    power: 2,
    mod: 1,
    goal: 'steal',
    style: 'speed',
    callsign: 'Viper',
    brief: 'Keep a fast unit ready to take a relay late.',
  },
  {
    title: 'Thunder Run',
    map: 6,
    bot: 2,
    power: 0,
    mod: 5,
    goal: 'power',
    style: 'line',
    callsign: 'Static',
    brief: 'Target enemy groups with Pulse.',
  },
  {
    title: 'Last Horizon',
    map: 8,
    bot: 3,
    power: 1,
    mod: 0,
    goal: 'air',
    style: 'mixed',
    callsign: 'Zero',
    brief: 'Use Repair when several damaged units share a relay.',
  },
];
export const STYLES = ['line', 'speed', 'air', 'steel', 'mixed'];
export function mission(index) {
  return { mode: 'campaign', index, ...MISSIONS[index], seed: 13931 + index * 23471 };
}
export function skirmish(options = {}, seed = Date.now() & 0x7fffffff) {
  return {
    mode: 'skirmish',
    title: 'Skirmish',
    map: 0,
    bot: 1,
    power: 0,
    mod: 0,
    style: STYLES[seed % STYLES.length],
    ...options,
    seed,
  };
}
export function daily(time = new Date()) {
  const date = time.toISOString().slice(0, 10);
  const day = Math.floor(time.getTime() / 86400000);
  // Rotate biomes, visit all nine arenas before repeating, vary rules independently.
  const rotation = [0, 5, 7, 3, 1, 4, 6, 8, 2];
  const map = rotation[((day % rotation.length) + rotation.length) % rotation.length];
  let hash = Math.imul(day, 0x9e3779b1) >>> 0;
  function pick(n) {
    hash = (Math.imul(1664525, hash) + 1013904223) >>> 0;
    return Math.floor((hash / 4294967296) * n);
  }
  return {
    mode: 'daily',
    title: 'Daily challenge',
    date,
    map,
    style: STYLES[pick(STYLES.length)],
    bot: 2,
    power: pick(3),
    mod: 1 + pick(MODS.length - 1),
    seed: hash,
  };
}
export function medals(g) {
  if (g.winner !== 0) return [false, false, false];
  return [true, g.hits[1] === 0, !!GOALS[g.config.goal]?.[1](g.sides[0].stats, g.time)];
}
