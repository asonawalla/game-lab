/* Linebreaker — campaign: five battles, encounters, spoils, score. No DOM. */
(function (g) {
  'use strict';
  const LB = g.LB;
  const { TYPES, PERKS, GENERALS, DIFFS, COMMANDERS, clamp } = LB;
  const XP_FOR = [0, 70, 170, 300];
  LB.STAGES = 5;
  LB.ARMY_CAP = 8;
  LB.BUDGET = [42, 52, 63, 75, 96];
  LB.FIELD_AREA = 660000;
  LB.RANKS = ['Green', 'Blooded', 'Veteran', 'Elite'];

  const PLACE_A = ['Harrow', 'Mickle', 'Otter', 'Candle', 'Thorn', 'Wether', 'Gallows', 'Larkin', 'Sorrel', 'Bell', 'Cinder', 'Marrow', 'Dunnock', 'Fallow', 'Kettle', 'Rook'];
  const PLACE = {
    river: ['Ford', 'Crossing', 'Water', 'Wash'],
    heights: ['Heights', 'Ridge', 'Down', 'Tor'],
    forest: ['Wood', 'Holt', 'Copse', 'Hanger'],
    open: ['Field', 'Common', 'Heath', 'Mead'],
  };

  function mkRegiment(run, R, type, vet) {
    let name = '';
    for (let i = 0; i < 30; i++) {
      name = R.pick(LB.NAME_A) + ' ' + R.pick(LB.NAME_B);
      if (run.names.indexOf(name) < 0) break;
    }
    run.names.push(name);
    return { uid: run.nextUid++, type, name, men: TYPES[type].men, vet: vet || 0, xp: XP_FOR[vet || 0], kills: 0, battles: 0 };
  }

  LB.newRun = function (seed, commander, diff) {
    const C = COMMANDERS[commander];
    const run = {
      v: 1, seed: seed | 0, rs: { s: seed | 0 }, commander, diff, stage: 0,
      army: [], perks: [C.perk], abil: C.abil.slice(), score: 0, reprints: DIFFS[diff].reprints,
      nextUid: 1, names: [], options: null, enc: null, drafts: null,
      over: false, won: false, wins: 0, fallen: [], t: 0,
    };
    const R = LB.makeRng(run.rs);
    for (const t of C.army) run.army.push(mkRegiment(run, R, t, 0));
    return run;
  };

  function buildArmy(R, G, budget, stage, D) {
    const out = [];
    const count = (t) => out.filter((x) => x.type === t).length;
    const cap = { cannon: 2, bows: 4, horse: 4, raiders: 3, guards: 4 };
    let left = budget;
    // a small purse buys bodies, not armour: early hosts should still field three or four blocks
    const thin = budget < 46;
    let lineTypes = Object.keys(G.w).filter((t) => TYPES[t].role === 'line');
    if (thin && lineTypes.some((t) => TYPES[t].cost <= 10)) lineTypes = lineTypes.filter((t) => TYPES[t].cost <= 10);
    // two line regiments first, so every host has a spine
    for (let i = 0; i < 2 && lineTypes.length; i++) {
      const t = R.weighted(lineTypes.map((k) => [k, G.w[k]]));
      out.push({ type: t });
      left -= TYPES[t].cost;
    }
    // then the general's signature regiments, as far as the purse stretches
    for (const t of G.core || []) {
      if (TYPES[t].cost <= left && !(thin && TYPES[t].cost > 12)) { out.push({ type: t }); left -= TYPES[t].cost; }
    }
    let guard = 0;
    while (left >= 8 && out.length < 11 && guard++ < 60) {
      const opts = Object.keys(G.w).filter((t) => TYPES[t].cost <= left + 3 && count(t) < (cap[t] || 9) && !(thin && TYPES[t].cost > 12)).map((k) => [k, G.w[k]]);
      if (!opts.length) break;
      const t = R.weighted(opts);
      out.push({ type: t });
      left -= TYPES[t].cost;
    }
    for (const s of out) {
      s.vet = clamp(Math.round(stage * 0.4 + D.vet * 0.6 + R.range(-0.55, 0.55)), 0, 3);
      s.men = TYPES[s.type].men;
      s.name = TYPES[s.type].name;
    }
    return out;
  }

  function mkEnc(run, R, gid, stage, opt) {
    const G = GENERALS[gid], D = DIFFS[run.diff];
    const budget = LB.BUDGET[stage] * D.budget * (opt.elite ? 1.22 : 1);
    let tags;
    if (gid === 'heron') tags = { forests: R.int(0, 2), hills: R.int(0, 1), heights: R.chance(0.5) };
    else if (gid === 'tortoise') tags = { heights: true, forests: R.int(0, 1), hills: R.int(0, 1), river: R.chance(0.35) };
    else if (gid === 'boar') tags = { forests: R.int(1, 3), hills: R.int(0, 1) };
    else if (gid === 'jackal') tags = { hills: R.int(0, 2), forests: R.int(0, 1) };
    else if (gid === 'magpie') tags = { river: R.chance(0.5), forests: R.int(0, 2), hills: R.int(0, 1) };
    else tags = { heights: R.chance(0.5), river: R.chance(0.4), forests: R.int(1, 2), hills: 1 };
    const kind = tags.river ? 'river' : tags.heights ? 'heights' : (tags.forests || 0) >= 2 ? 'forest' : 'open';
    const feats = [];
    if (tags.river) feats.push('River');
    if (tags.heights) feats.push('Enemy on high ground');
    else if (tags.hills) feats.push('Hills');
    if (tags.forests) feats.push(tags.forests > 1 ? 'Woods' : 'A wood');
    if (!feats.length) feats.push('Open ground');
    return {
      gid, name: G.name, line: G.line, style: G.style, hold: R.range(G.hold[0], G.hold[1]),
      army: buildArmy(R, G, budget, stage, D), tags, feats, elite: !!opt.elite, boss: !!G.boss,
      spoil: opt.spoil || null, picks: opt.elite ? 2 : 1, seed: R.int(1, 2147483000),
      abil: stage >= 1 ? G.abil.slice() : [], place: R.pick(PLACE_A) + ' ' + R.pick(PLACE[kind]),
    };
  }

  LB.genEncounters = function (run) {
    const R = LB.makeRng(run.rs);
    const stage = run.stage;
    if (stage >= LB.STAGES - 1) {
      run.options = [mkEnc(run, R, 'marshal', stage, {})];
      return run.options;
    }
    const gens = R.shuffle(['boar', 'heron', 'jackal', 'tortoise', 'magpie']).slice(0, 2);
    let kinds = stage === 0 ? ['relic', 'relic'] : R.shuffle(['relic', 'refit']);
    const eliteIdx = stage >= 1 && R.chance(0.55) ? R.int(0, 1) : -1;
    run.options = gens.map((gid, i) => mkEnc(run, R, gid, stage, { elite: i === eliteIdx, spoil: kinds[i] }));
    return run.options;
  };

  LB.fieldSize = function (aspect) {
    const a = clamp(aspect, 0.66, 1.5);
    const W = Math.round(Math.sqrt(LB.FIELD_AREA * a));
    return { W, H: Math.round(W / a) };
  };

  LB.battleCfg = function (run, enc, W, H, opts) {
    const R = LB.makeRng({ s: enc.seed });
    const terrain = LB.genTerrain(R, W, H, enc.tags);
    return Object.assign({
      seed: enc.seed + run.stage * 7919 + (run.tries || 0) * 104729, W, H, terrain,
      player: run.army.map((r) => ({ uid: r.uid, type: r.type, name: r.name, men: r.men, vet: r.vet, xp: r.xp })),
      enemy: enc.army.map((r, i) => ({ uid: 1000 + i, type: r.type, name: r.name, men: r.men, vet: r.vet, xp: XP_FOR[r.vet] })),
      perks: run.perks, enemyPerks: [],
      abil: run.abil, enemyAbil: enc.abil,
      enemyAI: { style: enc.style, hold: enc.hold },
    }, opts || {});
  };

  // fold a finished battle back into the run. Returns a report for the results screen.
  LB.applyResult = function (run, b, enc) {
    const won = b.winner === 0;
    const D = DIFFS[run.diff];
    const rep = { won, time: b.t, rows: [], score: 0, fallen: 0, tally: b.tally, stage: run.stage, place: enc.place, final: false };
    const keep = [];
    const rec = run.perks.indexOf('surgeons') >= 0 ? 0.8 : 0.5;
    let left = 0, full = 0;
    for (const reg of run.army) {
      const u = b.units.find((x) => x.side === 0 && x.uid === reg.uid);
      if (!u) { keep.push(reg); continue; }
      const T = TYPES[reg.type];
      const after = u.alive && u.men >= 6 ? u.men : 0;
      const row = { uid: reg.uid, name: reg.name, type: reg.type, before: Math.round(reg.men), after: Math.round(after), dead: after <= 0, routed: u.routing || u.gone, vet0: reg.vet, vet1: u.vet, kills: u.kills };
      left += after;
      full += reg.men;
      if (won) {
        if (after <= 0) { run.fallen.push(reg.name); rep.fallen++; }
        else {
          reg.men = Math.round(after + (T.men - after) * rec);
          reg.vet = u.vet;
          reg.xp = u.xp;
          reg.kills += u.kills;
          reg.battles++;
          row.next = reg.men;
          keep.push(reg);
        }
      }
      rep.rows.push(row);
    }
    if (won) {
      run.army = keep;
      const base = (100 + 50 * run.stage) * D.score * (enc.elite ? 1.3 : 1);
      rep.score = Math.round(base * (0.6 + 0.4 * (left / (full || 1))) + Math.max(0, 40 - Math.max(0, b.t - 50) * 0.5) * D.score);
      run.wins++;
      run.stage++;
      run.tries = 0;
      if (run.stage >= LB.STAGES) {
        run.over = true;
        run.won = true;
        rep.final = true;
        rep.score += Math.round(250 * D.score);
      }
      run.score += rep.score;
    } else {
      if (run.reprints > 0) { rep.canReprint = true; }
      else run.over = true;
    }
    run.t += b.t;
    return rep;
  };
  LB.useReprint = function (run) {
    if (run.reprints <= 0) return false;
    run.reprints--;
    run.tries = (run.tries || 0) + 1;
    // stragglers rejoin the colours, so a second attempt is not a foregone conclusion
    for (const r of run.army) r.men = Math.max(r.men, Math.round(TYPES[r.type].men * 0.75));
    return true;
  };

  // after a win: a muster (new regiment) while there is room, then the encounter's own spoil
  LB.genSpoils = function (run, enc) {
    const R = LB.makeRng(run.rs);
    const drafts = [];
    if (run.army.length < LB.ARMY_CAP) {
      const pool = [['blades', 4], ['pikes', 4], ['bows', 4], ['raiders', 3], ['horse', 3], ['guards', 2], ['cannon', 2]];
      const seen = {}, cards = [];
      let guard = 0;
      while (cards.length < 3 && guard++ < 50) {
        const t = R.weighted(pool);
        if (seen[t]) continue;
        seen[t] = 1;
        cards.push({ k: 'recruit', type: t, vet: run.stage >= 3 && R.chance(0.5) ? 1 : 0 });
      }
      drafts.push({ kind: 'muster', title: 'Muster', sub: 'A regiment answers the call. Choose one.', cards, picks: 1 });
    }
    const kind = enc.spoil || 'relic';
    const fresh = () => R.shuffle(LB.PERK_IDS.filter((p) => run.perks.indexOf(p) < 0 && perkUseful(run, p)));
    if (kind === 'refit') {
      const cards = [{ k: 'reinforce' }, { k: 'drill' }, { k: 'relic', perk: fresh()[0] }];
      drafts.push({ kind, title: 'Refit', sub: 'Rest, drill or loot. Choose ' + (enc.picks > 1 ? 'two.' : 'one.'), cards, picks: Math.min(enc.picks || 1, 3) });
    } else {
      const cards = fresh().slice(0, 3).map((p) => ({ k: 'relic', perk: p }));
      drafts.push({ kind, title: 'Relics', sub: 'Taken from the Red baggage. Choose ' + (enc.picks > 1 ? 'two.' : 'one.'), cards, picks: Math.min(enc.picks || 1, cards.length) });
    }
    run.drafts = drafts;
    return drafts;
  };
  function perkUseful(run, p) {
    const has = (t) => run.army.some((r) => r.type === t);
    if (p === 'lances') return has('horse');
    if (p === 'shot') return has('cannon');
    if (p === 'barbed') return has('bows');
    if (p === 'quivers') return has('bows') || has('raiders');
    if (p === 'scouts') return has('horse') || has('raiders');
    if (p === 'plate') return has('blades') || has('pikes') || has('guards');
    return true;
  }

  // take card idx from the current draft. Returns true if taken; finished drafts drop off the queue.
  LB.applySpoil = function (run, idx) {
    const d = run.drafts && run.drafts[0];
    const c = d && d.cards[idx];
    if (!c || c.taken || d.picks <= 0) return false;
    const R = LB.makeRng(run.rs);
    if (c.k === 'recruit') {
      if (run.army.length >= LB.ARMY_CAP) return false;
      run.army.push(mkRegiment(run, R, c.type, c.vet));
    } else if (c.k === 'relic') run.perks.push(c.perk);
    else if (c.k === 'reinforce') run.army.forEach((r) => (r.men = TYPES[r.type].men));
    else if (c.k === 'drill') run.army.forEach((r) => { if (r.vet < 3) { r.vet++; r.xp = Math.max(r.xp, XP_FOR[r.vet]); } });
    c.taken = true;
    d.picks--;
    if (d.picks <= 0) run.drafts.shift();
    return true;
  };

  LB.spoilText = function (c) {
    if (c.k === 'recruit') {
      const T = TYPES[c.type];
      return { title: T.name, tag: c.vet ? LB.RANKS[c.vet] + ' regiment' : 'New regiment', text: T.blurb + ' ' + T.good + '. ' + T.bad + '.', type: c.type };
    }
    if (c.k === 'relic') return { title: PERKS[c.perk].name, tag: 'Relic', text: PERKS[c.perk].text };
    if (c.k === 'reinforce') return { title: 'Fresh drafts', tag: 'Refit', text: 'Every regiment returns to full strength.' };
    return { title: 'Winter drill', tag: 'Refit', text: 'Every regiment gains a rank: tougher, steadier, sharper.' };
  };

  LB.grade = function (run) {
    const s = run.score / DIFFS[run.diff].score;
    if (run.won) return s >= 1150 ? 'S' : s >= 1000 ? 'A' : 'B';
    return run.wins >= 3 ? 'C' : run.wins >= 1 ? 'D' : 'E';
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
