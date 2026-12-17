/* Linebreaker — core: namespace, math, seeded RNG, game data. No DOM. */
(function (g) {
  'use strict';
  const LB = (g.LB = g.LB || {});

  // ---------- math ----------
  LB.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  LB.lerp = (a, b, t) => a + (b - a) * t;
  LB.angDiff = (a, b) => {
    let d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  };
  LB.dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  // ---------- seeded RNG (mulberry32 over a plain state object) ----------
  LB.makeRng = function (st) {
    const f = () => {
      let t = (st.s = (st.s + 0x6d2b79f5) | 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const R = {
      f,
      range: (a, b) => a + (b - a) * f(),
      int: (a, b) => Math.floor(a + (b - a + 1) * f()),
      chance: (p) => f() < p,
      pick: (arr) => arr[Math.floor(f() * arr.length)],
      shuffle: (arr) => {
        const a = arr.slice();
        for (let i = a.length - 1; i > 0; i--) {
          const j = Math.floor(f() * (i + 1));
          const t = a[i];
          a[i] = a[j];
          a[j] = t;
        }
        return a;
      },
      weighted: (pairs) => {
        let tot = 0;
        for (const p of pairs) tot += p[1];
        let r = f() * tot;
        for (const p of pairs) {
          r -= p[1];
          if (r <= 0) return p[0];
        }
        return pairs[pairs.length - 1][0];
      },
    };
    return R;
  };
  LB.hashSeed = function (str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h | 0;
  };

  // ---------- regiments ----------
  // w,h: block size in field units. speed: units/s. atk: men/s in melee. def: damage divisor.
  LB.TYPES = {
    blades: {
      name: 'Blades', plural: 'Blades', men: 100, speed: 46, atk: 2.4, def: 1.0, turn: 2.8, w: 60, h: 28,
      charge: 4, aggro: 100, cost: 10, role: 'line',
      blurb: 'Steady line infantry.', good: 'Cuts up Pikes and Bows', bad: 'Ridden down from behind',
    },
    pikes: {
      name: 'Pikes', plural: 'Pikes', men: 100, speed: 38, atk: 2.05, def: 1.1, turn: 2.0, w: 60, h: 28,
      charge: 0, aggro: 90, cost: 9, role: 'line',
      blurb: 'A hedge of points.', good: 'Wrecks Horse that hit its front', bad: 'Slow, soft to arrows',
    },
    bows: {
      name: 'Bows', plural: 'Bows', men: 80, speed: 44, atk: 0.9, def: 0.7, turn: 3.0, w: 60, h: 22,
      charge: 0, aggro: 0, cost: 9, role: 'ranged', range: 285, reload: 2.4, volley: 4.4,
      blurb: 'Volleys at long range.', good: 'Bleeds slow blocks on the approach', bad: 'Helpless in melee',
    },
    horse: {
      name: 'Horse', plural: 'Horse', men: 70, speed: 108, atk: 2.7, def: 0.9, turn: 4.2, w: 54, h: 30,
      charge: 14, aggro: 0, cost: 12, role: 'cav',
      blurb: 'Fast shock cavalry.', good: 'Charges into flanks and rears', bad: 'Dies on a Pike front',
    },
    guards: {
      name: 'Guards', plural: 'Guards', men: 120, speed: 34, atk: 2.55, def: 1.4, turn: 2.0, w: 62, h: 32,
      charge: 4, aggro: 100, cost: 15, role: 'line',
      blurb: 'Armoured veterans.', good: 'Shrugs off arrows and charges', bad: 'Very slow',
    },
    cannon: {
      name: 'Cannon', plural: 'Cannon', men: 40, speed: 20, atk: 0.6, def: 0.5, turn: 1.3, w: 40, h: 34,
      charge: 0, aggro: 0, cost: 12, role: 'ranged', range: 470, minRange: 110, reload: 5.5, blast: 12, blastR: 52,
      blurb: 'Lobs shot across the field.', good: 'Smashes packed blocks, yours included', bad: 'Any melee kills it',
    },
    raiders: {
      name: 'Raiders', plural: 'Raiders', men: 70, speed: 70, atk: 2.0, def: 0.8, turn: 4.0, w: 54, h: 24,
      charge: 7, aggro: 0, cost: 9, role: 'light', range: 125, reload: 2.1, volley: 4.5,
      blurb: 'Light foot with javelins.', good: 'Quick through woods, hunts Bows', bad: 'Folds in a straight fight',
    },
  };
  LB.TYPE_IDS = Object.keys(LB.TYPES);

  // melee damage multipliers for special pairings (attacker -> defender); arc cases handled in sim
  LB.MATCH = {
    blades: { pikes: 1.25 },
    pikes: { blades: 0.9, horse: 1.0 },
    horse: { bows: 1.6, cannon: 2.2, raiders: 1.25, guards: 0.8 },
    raiders: { bows: 1.3, cannon: 1.6 },
    guards: {},
    bows: {},
    cannon: {},
  };
  // missile damage multiplier by defender type
  LB.ARROW = { blades: 0.85, pikes: 1.15, bows: 1.0, horse: 1.0, guards: 0.45, cannon: 0.9, raiders: 1.0 };

  // ---------- commander powers ----------
  LB.ABIL = {
    barrage: { name: 'Barrage', cost: 50, r: 80, delay: 1.3, verb: 'Arrows fall on a circle after a moment. Hits everyone inside.' },
    rally: { name: 'Rally', cost: 40, r: 135, delay: 0.25, verb: 'Steadies your blocks in a circle and turns routers back to fight.' },
    surge: { name: 'Surge', cost: 45, r: 135, delay: 0.2, dur: 7, verb: 'Your blocks in a circle move and hit harder for 7 seconds.' },
    smoke: { name: 'Smoke', cost: 35, r: 115, delay: 0.5, dur: 9, verb: 'A cloud for 9 seconds. Nothing shoots in or out. Enemies inside are slowed and weakened.' },
    brace: { name: 'Brace', cost: 35, r: 135, delay: 0.2, dur: 7, verb: 'Your blocks in a circle take far less damage for 7 seconds, but crawl.' },
  };

  // ---------- relics (perks) ----------
  LB.PERKS = {
    drummers: { name: 'Drummers', text: 'Morale recovers twice as fast.' },
    barbed: { name: 'Barbed heads', text: 'Arrow volleys shake morale 60% harder.' },
    lances: { name: 'Long lances', text: 'Horse charges hit 40% harder.' },
    march: { name: 'Forced march', text: 'Every regiment moves 15% faster.' },
    surgeons: { name: 'Field surgeons', text: 'Recover 80% of losses after a battle instead of 50%.' },
    reserves: { name: 'Deep inkwell', text: 'Ink refills 40% faster.' },
    standard: { name: 'Colour party', text: 'Regiments beside a friend lose morale 25% slower.' },
    ambush: { name: 'Woodcraft', text: 'Regiments in forest deal 30% more damage.' },
    heights: { name: 'Hill drills', text: 'High ground bonuses are doubled.' },
    hammer: { name: 'Hammer and anvil', text: 'Flank and rear attacks deal 30% more damage.' },
    steady: { name: 'Second wind', text: 'The first time each regiment would rout, it holds instead.' },
    quivers: { name: 'Quick quivers', text: 'Bows and Raiders reload 25% faster.' },
    shot: { name: 'Chain shot', text: 'Cannon blasts are 35% wider.' },
    salvo: { name: 'Opening salvo', text: 'Start every battle with a full inkwell.' },
    plate: { name: 'Proofed plate', text: 'Line infantry take 12% less melee damage.' },
    scouts: { name: 'Outriders', text: 'Horse and Raiders turn and wheel 40% faster, and cross rivers freely.' },
  };
  LB.PERK_IDS = Object.keys(LB.PERKS);

  // ---------- player commanders ----------
  LB.COMMANDERS = {
    tactician: {
      name: 'The Tactician', line: 'A balanced army and a steady hand.',
      army: ['blades', 'blades', 'pikes', 'bows', 'horse'], abil: ['barrage', 'rally'], perk: 'standard',
    },
    outrider: {
      name: 'The Outrider', line: 'Speed over weight. Strike where they are thin.',
      army: ['horse', 'horse', 'raiders', 'blades', 'bows'], abil: ['surge', 'smoke'], perk: 'lances',
    },
    gunner: {
      name: 'The Gunner', line: 'Let them walk into it.',
      army: ['cannon', 'bows', 'pikes', 'pikes', 'guards'], abil: ['barrage', 'brace'], perk: 'quivers',
    },
  };
  LB.COMMANDER_IDS = Object.keys(LB.COMMANDERS);

  // ---------- enemy generals ----------
  // w: weights for army composition. hold: seconds they wait before advancing. style drives AI.
  LB.GENERALS = {
    boar: {
      name: 'The Boar', style: 'aggro', line: 'Comes straight at you, all at once.',
      w: { blades: 5, guards: 2, pikes: 1, horse: 1, raiders: 1 }, hold: [0, 2], abil: ['surge'], core: ['guards'],
    },
    heron: {
      name: 'The Heron', style: 'hold', line: 'Waits behind pikes and shoots.',
      w: { bows: 4, pikes: 4, blades: 1, cannon: 1 }, hold: [20, 28], abil: ['barrage'], core: ['bows', 'bows'],
    },
    jackal: {
      name: 'The Jackal', style: 'flank', line: 'Wide wings of horse, looking for your rear.',
      w: { horse: 4, raiders: 3, blades: 2, bows: 1 }, hold: [2, 6], abil: [], core: ['horse', 'horse'],
    },
    tortoise: {
      name: 'The Tortoise', style: 'hold', line: 'Dug in on good ground with guns.',
      w: { pikes: 3, guards: 3, cannon: 2, bows: 2 }, hold: [26, 34], abil: ['brace'], core: ['cannon', 'bows'],
    },
    magpie: {
      name: 'The Magpie', style: 'line', line: 'A bit of everything, kept in good order.',
      w: { blades: 3, pikes: 2, bows: 2, horse: 2, raiders: 1, guards: 1 }, hold: [4, 10], abil: ['rally'], core: ['bows', 'horse'],
    },
    marshal: {
      name: 'The Red Marshal', style: 'line', line: 'The whole Red army, guns and guards and all.',
      w: { blades: 3, pikes: 2, bows: 2, horse: 2, guards: 2, cannon: 1 }, hold: [6, 12], abil: ['barrage', 'rally'], boss: true, core: ['guards', 'cannon', 'horse', 'bows'],
    },
  };

  LB.DIFFS = {
    cadet: { name: 'Cadet', budget: 0.88, vet: -1, reprints: 2, score: 0.7, line: 'Smaller Red armies. Two reprints.' },
    captain: { name: 'Captain', budget: 1.0, vet: 0, reprints: 1, score: 1.0, line: 'An even fight. One reprint.' },
    marshal: { name: 'Marshal', budget: 1.1, vet: 1, reprints: 0, score: 1.5, line: 'Bigger, drilled Red armies. No reprints.' },
  };

  LB.NAME_A = ['Iron', 'Salt', 'Tin', 'Ash', 'Brass', 'Chalk', 'Flint', 'Rust', 'Moss', 'Pitch', 'Bone', 'Reed', 'Slate', 'Hollow', 'Bright', 'Grey', 'Lucky', 'Late', 'Old', 'Quiet'];
  LB.NAME_B = ['Larks', 'Herons', 'Foxes', 'Hounds', 'Owls', 'Stoats', 'Rooks', 'Hares', 'Pikes', 'Wrens', 'Badgers', 'Kites', 'Otters', 'Moths', 'Crows', 'Rams', 'Terns', 'Adders', 'Drakes', 'Swifts'];
})(typeof globalThis !== 'undefined' ? globalThis : window);
