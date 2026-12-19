/* Ten-minute empire: the rules.
   No drawing, no sound and no luck in here. One second of play is one year.
   The page calls step(seconds), calls the orders (move, raise, wall, city, mint, decide) and reads the state.
   Things worth showing are pushed to game.news; the page empties it every frame. */

if (typeof module !== 'undefined') Object.assign(globalThis, require('./history.js'));

const RULES = {
  gold: 45,            // in the treasury at the start
  pay: 1.85,           // gold a year to keep one army
  price: { army: 45, wall: [45, 75], city: [55, 90] },
  cityTax: 0.35,       // each city level adds this share to a land's taxes
  mintGold: 90, mintSilver: 12, silver: 98, silverMin: 2,
  inflation: 1,        // how far prices climb as the silver runs out (soldiers' pay does not follow: raising it takes an emperor)
  catchUp: 20,         // years it takes prices to notice
  health: 3, heal: 12, // a raided land wins back one health after this many quiet years
  bad: [2, 4],         // beaten by two or more, a land loses two health; by four or more it falls at once
  big: 5,              // an attack this strong kills one army even when it is beaten
  ambition: 10,        // years a crowded army waits before it crowns its own general
  march: 260,          // map units a year
};

function newGame(saved) {
  const G = {
    year: START, over: false, waiting: null,
    gold: RULES.gold, silver: RULES.silver, prices: 1,
    lands: {}, attacks: [], marches: [], news: [], log: [],
    reign: 0, next: 0, card: 0, mintOpen: false, broke: 0, plague: null,
    perks: { tax: 1, army: 1, pay: 1, guard: [] }, weaken: {},
    landYears: 0, count: { won: 0, raided: 0, lost: 0, taken: 0, minted: 0, civil: 0, crowned: 0, sacked: 0 }, peak: 0, feats: {},
    curve: [], extra: [], missed: [],
  };
  for (const id in LANDS) {
    const l = LANDS[id];
    G.lands[id] = { id, held: !!l.held, armies: 0, walls: 0, city: 0, health: RULES.health, quiet: 0, ambition: 0, waited: 0, grip: l.grip || 2, free: 0, ever: !!l.held };
  }
  for (const [id, n] of [['ITA', 3], ['GAL', 1], ['HIS', 1], ['GER', 1], ['SYR', 1], ['AEG', 1], ['AFR', 1]]) G.lands[id].armies = n;

  if (saved) Object.assign(G, structuredClone(saved), { waiting: saved.waiting === null ? null : DECISIONS[saved.waiting] });

  const L = G.lands;
  const all = () => Object.values(L);
  const held = () => all().filter(l => l.held);
  const fx = () => EMPERORS[G.reign].fx;
  const tell = (type, o = {}) => G.news.push({ type, year: G.year, ...o });
  const write = (kind, text, o = {}) => G.log.push({ year: Math.floor(G.year + 0.2), kind, text, ...o });
  const dist = (a, b) => Math.hypot(LANDS[a].at[0] - LANDS[b].at[0], LANDS[a].at[1] - LANDS[b].at[1]);

  /* ---- reading the state ---- */

  G.held = () => held().length;
  G.ours = () => held().filter(l => !l.free || l.free > END).length;      // without lands that have broken away for a while; the East after 395 still counts
  G.helpless = () => !G.marches.length && !all().some(l => !l.free && (l.held || l.armies));      // nothing left to give an order to
  G.limit = () => G.year >= 235 && G.year < 284.9 ? 3 : 4;
  G.guard = id => ((fx().guard || {})[id] || 0) + (G.perks.guard.includes(id) ? 1 : 0);
  G.defence = id => L[id].armies + L[id].walls + G.guard(id);
  G.grip = id => Math.max(1, L[id].grip + (L[id].ever ? fx().retake || 0 : fx().take || 0));
  G.reachable = id => LANDS[id].near.some(n => L[n].held);
  G.armies = () => all().reduce((n, l) => n + l.armies, 0) + G.marches.length;
  G.cost = {
    army: () => Math.round(RULES.price.army * G.prices * (fx().army || 1) * G.perks.army),
    wall: id => L[id].walls >= 2 ? null : Math.round(RULES.price.wall[L[id].walls] * G.prices * (fx().wall || 1)),
    city: id => L[id].city >= 2 ? null : Math.round(RULES.price.city[L[id].city] * G.prices * (fx().city || 1)),
  };
  G.landTax = id => {
    const l = L[id];
    if (!l.held || l.free) return 0;
    return LANDS[id].tax * (1 + RULES.cityTax * l.city) * [0, 0.45, 0.75, 1][l.health] * (fx().tax || 1) * G.perks.tax * (G.plague ? G.plague.tax : 1);
  };
  G.taxes = () => held().reduce((s, l) => s + G.landTax(l.id), 0);
  G.payOne = () => RULES.pay * G.perks.pay * (fx().pay || 1);      // what one army costs a year
  G.upkeep = () => {
    const locked = all().reduce((n, l) => n + (l.free ? l.armies : 0), 0);
    return (G.armies() - locked) * G.payOne() + (fx().drain || 0);
  };
  G.net = () => G.taxes() - G.upkeep();
  G.mintPays = () => Math.round(RULES.mintGold * (fx().mint || 1));
  G.canMint = () => G.mintOpen && G.silver - RULES.mintSilver >= RULES.silverMin;
  G.historyHeld = (year = G.year) => Object.values(REAL).filter(r => r.some(([a, b]) => Math.min(year, 476) >= a && Math.min(year, 476) < b)).length;

  G.save = () => JSON.parse(JSON.stringify({ ...G, news: [], waiting: G.waiting ? DECISIONS.indexOf(G.waiting) : null }));

  /* what is coming: first the hordes already on the road (now), then those that have not set out, each with the land it would hit today */
  G.strength = (who, str) => Math.max(1, str - (G.weaken[who] || 0));
  G.coming = () => [
    ...G.attacks.map(a => ({ year: a.year, who: a.usurper ? 'Your own general' : a.who, str: a.str, to: a.to, now: true })),
    ...[...ATTACKS.slice(G.next), ...G.extra].map(([year, who, str, path]) => ({ year, who, str: G.strength(who, str), to: target(path.split(' ')) })),
  ].filter(a => a.to && L[a.to].held && !(L[a.to].free > a.year)).sort((a, b) => !!b.now - !!a.now || a.year - b.year);

  /* the nearest army that can leave without opening its own land to an attack already on the way */
  G.donor = to => {
    const free = all().filter(l => l.id !== to && G.canMove(l.id, to)).filter(l => {
      const worst = G.attacks.reduce((m, a) => a.to === l.id ? Math.max(m, a.str) : m, 0);
      return !worst || !l.held || G.defence(l.id) - 1 >= worst || G.defence(l.id) < worst;
    });
    const best = free.sort((a, b) => dist(a.id, to) - dist(b.id, to))[0];
    return best ? best.id : null;
  };

  /* ---- orders ---- */

  G.canMove = (from, to) => from !== to && L[from].armies > 0 && !L[from].free && !(L[to].free) && (L[to].held || G.reachable(to));
  G.move = (from, to) => {
    if (G.over || !G.canMove(from, to)) return false;
    const dur = (0.5 + dist(from, to) / RULES.march) / (fx().march || 1);
    L[from].armies--;
    G.marches.push({ from, to, left: dur, dur });
    tell('march', { from, to, dur });
    return true;
  };
  const pay = (cost) => {
    if (G.over || cost === null || G.gold < cost) return false;
    G.gold -= cost;
    return true;
  };
  G.raise = id => {
    if (!L[id].held || L[id].free || !pay(G.cost.army())) return false;
    L[id].armies++;
    tell('raised', { land: id });
    return true;
  };
  G.dismiss = id => {                                // only offered when the money is gone
    if (G.over || !L[id].armies || L[id].free) return false;
    L[id].armies--;
    tell('dismissed', { land: id });
    return true;
  };
  G.wall = id => {
    if (!L[id].held || L[id].free || !pay(G.cost.wall(id))) return false;
    L[id].walls++;
    tell('walled', { land: id });
    return true;
  };
  G.city = id => {
    if (!L[id].held || L[id].free || !pay(G.cost.city(id))) return false;
    L[id].city++;
    tell('citied', { land: id });
    return true;
  };
  G.mint = () => {
    if (G.over || !G.canMint()) return false;
    G.silver -= RULES.mintSilver;
    G.gold += G.mintPays();
    G.count.minted++;
    tell('minted');
    return true;
  };

  /* ---- what happens to lands ---- */

  const nearestHeld = (id, not) => held().filter(l => l.id !== id && l.id !== not && !l.free).sort((a, b) => dist(id, a.id) - dist(id, b.id))[0];
  const lose = (id, a) => {
    const l = L[id], { who, str } = a;
    l.held = false;
    l.walls = l.city = l.ambition = 0;
    l.health = RULES.health;
    l.grip = Math.max(2, str - 2);
    const home = nearestHeld(id);
    if (home && l.armies) home.armies += l.armies;
    l.armies = 0;
    for (const b of G.attacks) if (b.to === id) b.to = target(b.path) || id;      // others on their way here turn to the next land now, in plain sight
    G.count.lost++;
    tell('lost', { land: id, who, attack: a, had: a.str - a.short });
    write('lost', `${LANDS[id].name} falls to the ${who}`.replace('the Attila', 'Attila').replace('the Alaric', 'Alaric').replace('the Euric', 'Euric').replace('the Radagaisus', 'Radagaisus'), { line: a.line, land: id });
  };
  const hurt = (id, n) => {
    L[id].health -= n;
    L[id].quiet = 0;
    return L[id].health <= 0;
  };
  const take = id => {
    const l = L[id], again = l.ever;
    l.held = l.ever = true;
    l.health = again ? 2 : RULES.health;              // won back from raiders, a land is a ruin
    l.quiet = 0;
    const loot = again ? 0 : Math.round((LANDS[id].loot || 20) * (fx().loot || 1));
    G.gold += loot;
    G.count.taken++;
    tell(again ? 'retaken' : 'taken', { land: id, loot });
    write('taken', `${LANDS[id].name} ${again ? 'won back' : 'conquered'}`, { land: id });
  };

  /* ---- attacks ---- */

  const lead = year => year < 100 ? 9 : year < 235 ? 8 : 7;
  const target = path => path.find(id => L[id].held);
  const launch = ([year, who, str, path, camp, line, famous], extra = {}) => {
    const lands = path.split(' ');
    const to = target(lands);
    str = G.strength(who, str);
    if (!to) return G.missed.push({ who, line, famous, year });      // nothing of yours lies in its way, but it will still happen
    const a = { who, str, path: lands, to, camp, inside: camp === 'inside', left: Math.max(0.5, year - G.year), line, famous, year, ...extra };
    a.lead = a.left;
    G.attacks.push(a);
    tell('warning', { attack: a });
  };
  const land = a => {
    if (!L[a.to].held) {                        // it fell to someone else on the way: move on or go home
      const on = target(a.path);
      if (!on) {
        const home = a.usurper && nearestHeld('ITA');
        if (home) home.armies += a.str;           // no Rome left to take: his men come back
        if (a.line) tell('nothing', { attack: a });
        return;
      }
      a.to = on;
    }
    const id = a.to, l = L[id], d = G.defence(id);
    if (a.usurper) return arrive(a, d);
    if (l.free || d >= a.str) {
      const cost = !l.free && a.str >= RULES.big && l.armies ? 1 : 0;
      l.armies -= cost;
      if (!l.free) G.gold += a.str * 2;
      G.count.won++;
      tell('won', { attack: a, land: id, cost, close: d === a.str, by: !l.free ? null : l.free > END ? 'Constantinople' : 'Postumus' });
      write('won', `${a.who} ${a.inside ? 'put down in' : 'beaten back from'} ${LANDS[id].name}`, { line: a.line, land: id });
      return;
    }
    const short = a.short = a.str - d;
    if (id === 'ITA') G.count.sacked++;
    if (id === 'MAG' && a.who === 'Arminius') l.armies = 0;
    l.armies = Math.max(0, l.armies - Math.ceil(short / 2));
    if (l.walls && short >= 2) l.walls--;
    if (hurt(id, 1 + RULES.bad.filter(n => short >= n).length)) {
      lose(id, a);
      const on = target(a.path);
      if (on && a.str > 2) {                    // a horde that takes a land rolls on into the next, after its leader is dead if need be
        const b = { ...a, who: { 'Attila’s Huns': 'Huns', Radagaisus: 'Goths' }[a.who] || a.who, to: on, from: id, str: a.str - 1, left: 5, lead: 5, inside: false, rolled: true, line: '', year: G.year + 5 };
        G.attacks.push(b);
        tell('rolls', { attack: b, from: id });
      }
    } else {
      G.count.raided++;
      tell('raided', { attack: a, land: id, short, had: d });
      write('raided', `${LANDS[id].name} raided: ${a.who}`, { line: a.line, land: id });
    }
  };

  /* ---- civil war: a general with too many soldiers marches on Rome ---- */

  const usurp = (id, why) => {                         // why: 'nero' or 'card' when history or a decision starts it, nothing when it is the player's own crowd
    const l = L[id], n = l.armies;
    l.ambition = 0;
    if (!n || !L.ITA.held || id === 'ITA') {
      if (id === 'ITA' && n) { crown(n, 'ITA'); l.armies = n; }
      return;
    }
    l.armies = 0;
    const a = { who: `Your own army from ${LANDS[id].name}`, str: n, path: ['ITA'], to: 'ITA', from: id, camp: null, left: 6, lead: 6, usurper: true, home: id, year: G.year + 6, line: '' };
    G.attacks.push(a);
    G.count.civil++;
    tell('usurper', { attack: a, land: id, why });
    write('civil', `The army in ${LANDS[id].name} crowns its own general`, { land: id });
  };
  const crown = (n, from) => {
    const bill = Math.max(0, Math.round(Math.max(Math.min(G.gold, 30), G.gold * 0.4)));
    G.gold -= bill;
    G.count.crowned++;
    tell('crowned', { land: from, bill });
    write('civil', `A usurper takes Rome and hands out ${bill} gold`);
  };
  const arrive = (a, d) => {
    if (d >= a.str) {
      const back = Math.floor(a.str / 2);
      L.ITA.armies += back;
      tell('putdown', { attack: a, back });
      write('civil', 'The usurper is beaten outside Rome');
    } else {
      L.ITA.armies += a.str;
      crown(a.str, a.home);
    }
  };

  /* ---- decisions ---- */

  G.gift = go => go.walls || go.city;                  // the land a decision pays for
  G.rebel = () => ['GAL', 'GER', 'BRI'].filter(id => L[id].held && L[id].armies).sort((a, b) => L[b].armies - L[a].armies)[0];      // whose army marches if Gaul is refused
  G.decide = key => {
    const card = G.waiting;
    if (!card) return false;
    const go = card[key].go;
    G.waiting = null;
    if (go.gold) G.gold += go.gold;                   // more than you have means a debt
    if (go.goldX && G.gold > 0) G.gold *= go.goldX;
    if (go.silver) G.silver = Math.max(RULES.silverMin, G.silver + go.silver);
    if (G.gift(go) && !L[G.gift(go)].held) take(G.gift(go));      // a new capital brings a lost land back
    if (go.city && L[go.city].held) { L[go.city].city++; tell('citied', { land: go.city }); }
    if (go.walls && L[go.walls].held) { L[go.walls].walls = 3; tell('walled', { land: go.walls }); }
    if (go.hurt && L[go.hurt].held) { if (L[go.hurt].health > 1) hurt(go.hurt, 1); tell('hurt', { land: go.hurt }); }
    for (let i = 0; i > (go.armies || 0); i--) {
      const l = all().filter(x => x.armies && !x.free).sort((a, b) => b.armies - a.armies)[0];
      if (l) { l.armies--; tell('died', { land: l.id }); }
    }
    if (go.usurp) {
      const l = all().filter(x => x.armies && x.id !== 'ITA').sort((a, b) => b.armies - a.armies)[0];
      if (l) usurp(l.id, 'card');
    }
    if (go.taxUp) G.perks.tax += go.taxUp;
    if (go.armyUp) G.perks.army += go.armyUp;
    if (go.payUp) G.perks.pay += go.payUp;
    if (go.guard) G.perks.guard = go.guard;
    if (go.autonomy) for (const id of go.autonomy.slice(0, -1)) if (L[id].held) { L[id].free = go.autonomy[3]; tell('free', { land: id }); }
    if (go.split) for (const id of go.split) if (L[id].held) { L[id].free = 9999; L[id].ambition = 0; tell('free', { land: id }); }
    if (go.march && G.rebel()) usurp(G.rebel(), 'card');
    if (go.join) { const l = L[go.join[0]].held ? L[go.join[0]] : nearestHeld(go.join[0]); if (l) { l.armies += go.join[1]; tell('raised', { land: l.id }); } }
    if (go.attack) G.extra.push(go.attack);
    if (go.weaken) {                                  // also if he is already on the road
      const [who, less] = go.weaken;
      G.weaken[who] = less;
      for (const a of G.attacks) if (a.who === who) a.str = Math.max(1, a.str - less);
    }
    if (card.tax) G.plague = { tax: card.tax[0], until: G.year + card.tax[1] };
    if (card.opens === 'mint') G.mintOpen = true;
    write('choice', `${card.title}: ${card[key].label[0].toLowerCase()}${card[key].label.slice(1)}`, { line: card.truth });
    tell('decided', { card, key });
    return true;
  };

  /* ---- the passing of time ---- */

  G.walk = dt => {
    for (const m of G.marches) m.left -= dt;
    for (const m of G.marches.filter(m => m.left <= 0)) {
      const l = L[m.to];
      if (l.held || G.reachable(m.to)) l.armies++;
      else { const h = nearestHeld(m.to); if (h) h.armies++; }
      tell('arrived', { land: m.to });
    }
    G.marches = G.marches.filter(m => m.left > 0);
    for (const l of all()) if (!l.held && l.armies >= G.grip(l.id)) take(l.id);
  };

  G.step = dt => {
    if (G.over || G.waiting) return;
    G.year += dt;
    const before = G.reign;
    while (EMPERORS[G.reign + 1] && G.year >= EMPERORS[G.reign + 1].from) {
      G.reign++;
      const e = EMPERORS[G.reign];
      if (e.fx.raise) G.perks.pay *= e.fx.raise;
      if (e.fx.solidus) { G.silver = RULES.silver; G.mintOpen = false; }
      if (e.name === 'Galba') usurp(L.GER.armies ? 'GER' : 'SYR', 'nero');
    }
    if (G.reign !== before) tell('reign', { emperor: EMPERORS[G.reign] });

    // money
    const want = 1 + RULES.inflation * (RULES.silver - G.silver) / RULES.silver;
    G.prices += (want - G.prices) * Math.min(1, dt / RULES.catchUp);
    const net = G.net(), had = G.gold;
    G.gold += net * dt;
    if (G.gold <= 0 && net < 0) {                     // a decision can leave a debt, but unpaid armies cannot deepen it
      G.gold = Math.min(0, had);
      G.broke += dt;
      if (G.broke > 4) {
        G.broke = 0;
        const l = all().filter(x => x.armies && !x.free).sort((a, b) => b.armies - a.armies)[0];
        if (l) { tell('deserted', { land: l.id, cost: G.upkeep(), tax: G.taxes() }); l.armies--; write('desert', `Unpaid, an army in ${LANDS[l.id].name} goes home`); }
      }
    } else G.broke = 0;
    if (G.plague && G.year > G.plague.until) G.plague = null;

    G.walk(dt);

    // lands
    for (const l of all()) l.waited = !l.held && l.armies ? l.waited + dt : 0;      // armies standing outside a land they cannot take
    for (const l of held()) {
      if (l.free && G.year >= l.free) { l.free = 0; tell('rejoined', { land: l.id }); }
      if (l.health < RULES.health) {
        l.quiet += dt * (fx().heal || 1);
        if (l.quiet >= RULES.heal) { l.quiet = 0; l.health++; tell('healed', { land: l.id }); }
      }
      if (l.armies >= G.limit() && !l.free && !fx().calm) {
        l.ambition += dt / RULES.ambition;
        if (l.ambition >= 1) usurp(l.id);
      } else l.ambition = Math.max(0, l.ambition - dt / 6);
    }

    // invasions
    while (ATTACKS[G.next] && G.year >= ATTACKS[G.next][0] - lead(ATTACKS[G.next][0])) launch(ATTACKS[G.next++]);
    for (const e of G.extra.filter(e => G.year >= e[0] - lead(e[0]))) { G.extra.splice(G.extra.indexOf(e), 1); launch(e); }
    for (const a of G.missed.filter(a => a.year <= G.year)) { G.missed.splice(G.missed.indexOf(a), 1); tell('nothing', { attack: a }); }
    for (const a of G.attacks) a.left -= dt;
    for (const a of G.attacks.filter(a => a.left <= 0)) { G.attacks.splice(G.attacks.indexOf(a), 1); land(a); }

    // keeping score
    const n = G.held(), ours = G.ours();
    G.landYears += n * dt;
    G.peak = Math.max(G.peak, n);
    if (!G.curve.length || G.year - G.curve[G.curve.length - 1][0] >= 2) G.curve.push([G.year, ours]);

    for (const f of FEATS) if (G.year >= f.year && !(f.id in G.feats) && (G.feats[f.id] = f.test(G)) && f.did) tell('feat', { feat: f });

    if (DECISIONS[G.card] && G.year >= DECISIONS[G.card].year) {
      const card = DECISIONS[G.card++];
      if (card.needs && !L[card.needs].held) tell('nothing', { attack: { who: card.who, line: card.truth, famous: 1, year: card.year } });      // nothing left to decide about, but it still happened
      else { G.waiting = card; tell('decision', { card }); }
    }
    if (G.year >= END || n === 0) finish();
  };

  const finish = () => {
    G.over = true;
    G.curve.push([G.year, G.held()]);
    let real = 0;
    for (let y = START; y < END; y += 0.5) real += G.historyHeld(y) / 2;
    G.result = { held: G.held(), real: G.historyHeld(476), landYears: G.landYears, realLandYears: real, share: G.landYears / real, year: G.year };
    tell('end', G.result);
  };

  return G;
}

if (typeof module !== 'undefined') module.exports = { newGame, RULES };
