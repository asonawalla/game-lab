// Rivals, missions, difficulty and rewards. Pure data plus small helpers.

// persona values run 0..1: aggression (trades and base pressure), greed (economy first),
// harass (hunts harvesters), patience (saves strength for the last seconds), air (likes aircraft).
// What makes a rival recognisable works at every skill, so it does not hang on those numbers:
//   opening  first purchases, one list picked at random    mix     share of the army (by cost) they keep up
//   drill    attacks a key in every countdown              raiders this many fast units hunt harvesters from the start
//   steal    waits, and gives the last seconds everything  fort    never leaves its keys, never goes for the base
//   screen   keeps guns behind other troops                burn    goes for whatever is frozen
//   bomb     bombers go for the base                       fronts  fights in two places at once
//   shield   an Aegis stays beside this unit               study   answers what you field, whatever its skill
const R = (id, name, commander, deck, persona) => ({ id, name, commander, deck, persona });
export const RIVALS = Object.fromEntries([
  R('pell', 'Sgt. Dana Pell', 'voss', ['rifle', 'rocket', 'scorcher', 'dingo', 'runner', 'hailstorm'], { aggression: 0.4, greed: 0.4, harass: 0.1, patience: 0.2, air: 0, drill: 1, opening: [['barracks', 'rifle', 'rifle', 'harvester', 'rocket']] }),
  R('brandt', 'Maj. Otto Brandt', 'drey', ['rifle', 'rocket', 'bastion', 'hailstorm', 'dingo', 'aegis'], { aggression: 0.75, greed: 0.3, harass: 0.1, patience: 0.2, air: 0, opening: [['harvester', 'factory', 'bastion', 'barracks', 'rifle'], ['barracks', 'rifle', 'factory', 'bastion', 'harvester']], mix: { bastion: 0.5, aegis: 0.08 } }),
  R('quill', 'Capt. Ren Quill', 'rook', ['dingo', 'wasp', 'rifle', 'rocket', 'runner', 'bastion'], { aggression: 0.5, greed: 0.3, harass: 1, patience: 0.3, air: 0.4, raiders: 2, opening: [['harvester', 'factory', 'dingo', 'dingo', 'barracks'], ['factory', 'dingo', 'dingo', 'harvester', 'barracks']], mix: { dingo: 0.3, wasp: 0.15 } }),
  R('ives', 'Lt. Col. Mina Ives', 'sable', ['runner', 'rifle', 'marksman', 'rocket', 'dingo', 'bastion'], { aggression: 0.35, greed: 0.5, harass: 0.2, patience: 1, air: 0.1, steal: 1, opening: [['harvester', 'barracks', 'runner', 'rifle', 'harvester'], ['barracks', 'rifle', 'harvester', 'runner', 'marksman']], mix: { runner: 0.14, marksman: 0.2 } }),
  R('sato', 'Wing Cdr. Hana Sato', 'okoro', ['wasp', 'kestrel', 'swift', 'rifle', 'rocket', 'runner'], { aggression: 0.6, greed: 0.4, harass: 0.5, patience: 0.3, air: 1, opening: [['harvester', 'airfield', 'wasp', 'barracks', 'rifle'], ['airfield', 'wasp', 'harvester', 'barracks', 'rocket']], mix: { wasp: 0.25, kestrel: 0.3 } }),
  R('grau', 'Gen. Ilse Grau', 'okoro', ['bastion', 'aegis', 'hailstorm', 'rocket', 'longbow', 'rifle'], { aggression: 0.2, greed: 0.6, harass: 0, patience: 0.4, air: 0, fort: 1, screen: 1, shield: 'bastion', opening: [['harvester', 'factory', 'bastion', 'aegis', 'harvester'], ['harvester', 'factory', 'bastion', 'barracks', 'rocket', 'aegis']], mix: { bastion: 0.35, aegis: 0.15, longbow: 0.15 } }),
  R('moreau', 'Cmdt. Luc Moreau', 'voss', ['longbow', 'rifle', 'marksman', 'aegis', 'bastion', 'runner'], { aggression: 0.4, greed: 0.5, harass: 0.1, patience: 0.4, air: 0, screen: 1, opening: [['harvester', 'barracks', 'rifle', 'factory', 'longbow'], ['barracks', 'rifle', 'factory', 'longbow', 'harvester']], mix: { longbow: 0.32, rifle: 0.2, bastion: 0.15 } }),
  R('adeyemi', 'Dr. Femi Adeyemi', 'halloran', ['scorcher', 'rifle', 'rocket', 'wasp', 'bastion', 'hailstorm'], { aggression: 0.7, greed: 0.4, harass: 0.3, patience: 0.6, air: 0.5, burn: 1, opening: [['harvester', 'barracks', 'scorcher', 'harvester', 'scorcher'], ['barracks', 'rifle', 'harvester', 'factory', 'hailstorm']], mix: { scorcher: 0.35 } }),
  R('kozlov', 'Col. Vera Kozlov', 'drey', ['anvil', 'swift', 'wasp', 'rocket', 'bastion', 'rifle'], { aggression: 0.85, greed: 0.45, harass: 0.4, patience: 0.2, air: 0.9, bomb: 1, opening: [['harvester', 'airfield', 'anvil', 'barracks', 'rocket'], ['airfield', 'anvil', 'harvester', 'barracks', 'rifle']], mix: { anvil: 0.45 } }),
  R('twins', 'The Marsh Twins', 'rook', ['dingo', 'rocket', 'runner', 'kestrel', 'scorcher', 'hailstorm'], { aggression: 0.8, greed: 0.2, harass: 0.6, patience: 0.5, air: 0.5, fronts: 2, opening: [['harvester', 'barracks', 'runner', 'scorcher'], ['factory', 'dingo', 'harvester', 'dingo'], ['harvester', 'factory', 'dingo', 'barracks', 'scorcher']], mix: { dingo: 0.35, runner: 0.1, rocket: 0.25 } }),
  R('okafor', 'Marshal Chidi Okafor', 'voss', ['colossus', 'aegis', 'rocket', 'hailstorm', 'tender', 'rifle'], { aggression: 0.55, greed: 0.7, harass: 0.1, patience: 0.4, air: 0.2, shield: 'colossus', opening: [['harvester', 'factory', 'barracks', 'rifle', 'colossus', 'aegis'], ['harvester', 'barracks', 'rocket', 'factory', 'colossus', 'aegis']], mix: { colossus: 0.4, aegis: 0.12 } }),
  R('null', 'Director Null', 'sable', ['bastion', 'kestrel', 'dingo', 'hailstorm', 'scorcher', 'marksman'], { aggression: 0.6, greed: 0.5, harass: 0.5, patience: 0.8, air: 0.5, study: 1 }),
].map((r) => [r.id, r]));

export const DIFFICULTY = {
  recruit: { name: 'Easy', skill: -0.28, income: 0.85 },
  veteran: { name: 'Normal', skill: 0, income: 1 },
  elite: { name: 'Hard', skill: 0.25, floor: 0.74, income: 1.08 },
};

// goal.test receives the result object built by resultOf(). goal.count names the number in it that says how far along the goal is.
// goal.lost says, from both sides of a match still being played, that it can no longer be reached.
// brief is how to win. told names the habit it already gives away, which the rival's tip then leaves out.
const O = (o) => o;
export const OPS = [
  O({ id: 'op1', title: 'First Key', map: 'proving', rival: 'pell', skill: 0.05, tutorial: true, deck: ['rifle', 'rocket', 'bastion'], brief: 'Hold more keys than the enemy when the clock reaches zero to launch a missile. Two missiles win.', goal: { text: 'Win without being hit by a missile', test: (r) => r.enemyMissiles === 0, lost: (me, foe) => foe.stats.missiles > 0 }, reward: { unit: 'runner' } }),
  O({ id: 'op2', title: 'Iron Parade', map: 'spine', rival: 'brandt', skill: 0.38, brief: 'Brandt sends Bastions and Rifle Squads. Rocket Teams beat Bastions, and Scorchers beat Rifle Squads.', goal: { text: 'Win without losing more than six units', test: (r) => r.lost <= 6, count: 'lost' }, reward: { unit: 'hailstorm' } }),
  O({ id: 'op3', title: 'Smash and Grab', map: 'flats', rival: 'quill', skill: 0.50, brief: 'Quill hunts your harvesters. Keep a unit beside each one.', told: 'harass', goal: { text: 'Win without losing a harvester', test: (r) => r.harvestersLost === 0, lost: (me) => me.stats.harvestersLost > 0 }, reward: { unit: 'kestrel' } }),
  O({ id: 'op4', title: 'Nine Seconds', map: 'shelf', rival: 'ives', skill: 0.17, brief: 'Ives takes a key in the last few seconds. Keep a fast unit near the middle.', told: 'patience', goal: { text: 'Win in under 3:30', test: (r) => r.time < 210, count: 'time' }, reward: { unit: 'marksman', commander: 'okoro' } }),
  O({ id: 'op5', title: 'Open Sky', map: 'ferry', rival: 'sato', skill: 0.39, brief: 'Sato uses mostly aircraft, and aircraft cannot take keys. Destroy the ground units first.', told: 'air', goal: { text: 'Win without being hit by a missile', test: (r) => r.enemyMissiles === 0, lost: (me, foe) => foe.stats.missiles > 0 }, reward: { unit: 'swift' } }),
  O({ id: 'op6', title: 'The Immovable', map: 'quarry', rival: 'grau', skill: 0.61, brief: 'Grau keeps Bastions on the keys, shielded by an Aegis. Destroy the Aegis first.', told: 'fort', goal: { text: 'Win without losing more than seven units', test: (r) => r.lost <= 7, count: 'lost' }, reward: { unit: 'aegis', commander: 'rook' } }),
  O({ id: 'op7', title: 'Five Doors', map: 'caldera', rival: 'moreau', skill: 0.40, brief: "Hold three of the five keys. Moreau's Longbows fire from five hexes away, so spread out and get close.", told: 'longbow', goal: { text: 'Win and take ten keys', test: (r) => r.keysTurned >= 10, count: 'keysTurned' }, reward: { unit: 'longbow' } }),
  O({ id: 'op8', title: 'Lights Out', map: 'icebreak', rival: 'adeyemi', skill: 0.79, brief: 'Adeyemi stops your vehicles with Blackout, then attacks them with Scorchers. Keep your units apart.', goal: { text: 'Win in under 4:00', test: (r) => r.time < 240, count: 'time' }, reward: { unit: 'tender', commander: 'halloran' } }),
  O({ id: 'op9', title: 'Heavy Weather', map: 'flats', rival: 'kozlov', skill: 0.66, brief: 'Kozlov sends Anvils at your base. Keep units that beat aircraft next to it.', told: 'bomb', goal: { text: 'Win with over half your base health left', test: (r) => r.baseHp > r.baseMax / 2, lost: (me) => me.baseHp <= me.baseMax / 2 }, reward: { unit: 'anvil' } }),
  O({ id: 'op10', title: 'Both Hands', map: 'ferry', rival: 'twins', skill: 0.78, brief: 'The twins attack two places at once. Keep units at two keys.', told: 'fronts', goal: { text: 'Win without losing more than eight units', test: (r) => r.lost <= 8, count: 'lost' }, reward: { commander: 'drey' } }),
  O({ id: 'op11', title: 'The Long Walk', map: 'spine', rival: 'okafor', skill: 0.62, brief: 'Okafor saves up for a Colossus. It is slow, so take the keys it is not walking toward.', told: 'colossus', goal: { text: 'Win with a missile', test: (r) => r.reason === 'missile' }, reward: { unit: 'colossus' } }),
  O({ id: 'op12', title: 'Launch Authority', map: 'caldera', rival: 'null', skill: 0.58, brief: 'Null picks units that beat yours. Change what you buy during the match.', told: 'study', goal: { text: 'Win without being hit by a missile', test: (r) => r.enemyMissiles === 0, lost: (me, foe) => foe.stats.missiles > 0 }, reward: { commander: 'sable' } }),
];
export const START_UNITS = ['rifle', 'rocket', 'scorcher', 'dingo', 'bastion', 'wasp'];
export const START_COMMANDERS = ['voss'];

export const opById = (id) => OPS.find((o) => o.id === id);
export const opUnlocked = (profile, op) => { const i = OPS.indexOf(op); return i === 0 || !!profile.ops[OPS[i - 1].id]?.medals?.[0]; };

// Build a Sim config for a campaign operation.
export function opConfig(op, diffId, profile, seed) {
  const d = DIFFICULTY[diffId], r = RIVALS[op.rival];
  return {
    map: op.map, seed,
    sides: [
      { deck: op.tutorial ? op.deck : profile.deck, commander: profile.commander },
      { deck: r.deck, commander: r.commander, mods: { income: d.income } },
    ],
    ai: [null, { skill: Math.max(op.tutorial ? 0.03 : d.floor || 0.03, Math.min(1, op.skill + d.skill)), persona: r.persona }],
    rules: op.tutorial ? { firstTimer: 80 } : {},
  };
}

// Summary of a finished match from the player's side.
export function resultOf(sim, side = 0) {
  const s = sim.s, me = s.sides[side], foe = s.sides[1 - side];
  return {
    won: s.over?.winner === side, reason: s.over?.reason, time: s.over?.time ?? sim.time,
    baseHp: me.baseHp, baseMax: me.baseMax, enemyHp: foe.baseHp,
    missiles: me.stats.missiles, enemyMissiles: foe.stats.missiles, keysTurned: me.stats.keysTurned,
    deployed: me.stats.deployed, lost: me.stats.lost, killed: me.stats.killed,
    harvesters: me.stats.fielded?.harvester || 0, harvestersLost: me.stats.harvestersLost || 0,
    fielded: foe.stats.fielded || {}, lostTo: me.stats.lostTo || {}, // what they really brought, and what it did to us
    log: s.log || [], keys: s.keys.length,
  };
}

// Apply a finished op to the profile. Returns what is new, for the results screen.
export function recordOp(profile, op, diffId, result) {
  const rec = (profile.ops[op.id] ||= { medals: [0, 0, 0], best: 0, tries: 0, losses: 0 });
  rec.tries++; rec.losses = result.won ? 0 : (rec.losses || 0) + 1; // defeats in a row
  const gained = [], unlocked = [];
  if (result.won) {
    const got = [true, op.goal.test(result), diffId === 'elite'];
    got.forEach((g, i) => { if (g && !rec.medals[i]) { rec.medals[i] = 1; gained.push(i); } });
    if (!rec.best || result.time < rec.best) rec.best = result.time;
    if (op.reward.unit && !profile.units.includes(op.reward.unit)) { profile.units.push(op.reward.unit); unlocked.push({ unit: op.reward.unit }); }
    if (op.reward.commander && !profile.commanders.includes(op.reward.commander)) { profile.commanders.push(op.reward.commander); unlocked.push({ commander: op.reward.commander }); }
  }
  return { gained, unlocked };
}
// Unlocked but not looked at yet. Whatever is already in use is no news.
export const isFresh = (p, id) => (p.units.includes(id) ? !START_UNITS.includes(id) && !p.deck.includes(id) : p.commanders.includes(id) && !START_COMMANDERS.includes(id) && p.commander !== id) && !p.seen[id];
export const anyFresh = (p) => [...p.units, ...p.commanders].some((id) => isFresh(p, id));
