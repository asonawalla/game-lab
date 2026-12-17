/* Linebreaker — menu screens as HTML strings. All text here is the game's own; nothing comes from outside. */
(function (g) {
  'use strict';
  const LB = g.LB;
  const { TYPES, ABIL, PERKS, COMMANDERS, DIFFS } = LB;
  const V = (LB.view = {});

  const icon = (type, side, cls) => `<img class="ico ${cls || ''}" src="${LB.iconURL(type, side)}" alt="${TYPES[type].name}" draggable="false">`;
  const chev = (n) => (n > 0 ? `<span class="chev" title="${LB.RANKS[n]}">${'›'.repeat(n)}</span>` : '');
  const reg = (r, side) =>
    `<div class="reg">${icon(r.type, side)}<span class="regbar"><i style="width:${Math.round((100 * r.men) / TYPES[r.type].men)}%"></i></span>${chev(r.vet)}</div>`;
  const armyStrip = (army, side) => `<div class="strip">${army.map((r) => reg(r, side)).join('')}</div>`;
  const tally = (army) => {
    const n = {};
    army.forEach((r) => (n[r.type] = (n[r.type] || 0) + 1));
    return Object.keys(n).map((t) => `${n[t]} ${TYPES[t].name}`).join(', ');
  };
  V.armyStrip = armyStrip;

  V.title = function (store) {
    const best = store.best ? `<p class="best">Best campaign <b>${store.best}</b>${store.bestGrade ? ' · grade ' + store.bestGrade : ''} · ${store.wins} won of ${store.runs}</p>` : `<p class="best">Five battles. About ten minutes. No two campaigns alike.</p>`;
    return `<section class="screen title" data-screen="title">
      <div class="poster">
        <div class="lock">
          <p class="eyebrow">A battle game in two inks</p>
          <h1 class="logo"><span>LINE</span><span>BREAKER</span></h1>
        </div>
        <div class="pitch">
          <p class="tag">Draw your orders with a finger. Pin their line, turn its flank, and watch it break.</p>
          <div class="row"><button class="btn big" data-act="new">New campaign</button></div>
          <div class="row">
            <button class="btn ghost sm" data-act="help">How to play</button>
            <button class="btn ghost sm" data-act="sound">${store.sound ? 'Sound on' : 'Sound off'}</button>
            <claude-share></claude-share>
          </div>
          ${best}
        </div>
      </div>
    </section>`;
  };

  V.commander = function (pick) {
    const cards = LB.COMMANDER_IDS.map((id) => {
      const c = COMMANDERS[id];
      const army = c.army.map((t) => ({ type: t, men: TYPES[t].men, vet: 0 }));
      return `<button class="card com ${pick.com === id ? 'on' : ''}" data-act="com" data-id="${id}" aria-pressed="${pick.com === id}">
        <h3>${c.name}</h3>
        <p class="lede">${c.line}</p>
        ${armyStrip(army, 0)}
        <p class="small">${tally(army)}</p>
        <p class="small"><b>Powers</b> ${c.abil.map((a) => ABIL[a].name).join(' + ')}</p>
        <p class="small"><b>${PERKS[c.perk].name}</b> ${PERKS[c.perk].text}</p>
      </button>`;
    }).join('');
    const diffs = Object.keys(DIFFS).map((id) => `<button class="seg ${pick.diff === id ? 'on' : ''}" data-act="diff" data-id="${id}" aria-pressed="${pick.diff === id}">${DIFFS[id].name}</button>`).join('');
    return `<section class="screen sheet" data-screen="commander">
      <div class="col">
        <header class="head"><button class="btn ghost sm" data-act="title">Back</button><h2>Choose a commander</h2></header>
        <div class="grid3">${cards}</div>
        <div class="diff"><div class="segs" role="group" aria-label="Difficulty">${diffs}</div><p class="small" id="diff-line">${DIFFS[pick.diff].line}</p></div>
        <div class="row end"><button class="btn big" data-act="march">March</button></div>
      </div>
    </section>`;
  };

  V.encounters = function (run) {
    const opts = run.options;
    const boss = opts.length === 1;
    const cards = opts.map((e, i) => {
      const spoil = boss ? 'The campaign' : (e.spoil === 'refit' ? 'Refit' : 'Relic') + (e.picks > 1 ? ' ×2' : '');
      return `<div class="card foe ${e.elite ? 'elite' : ''}">
        <div class="cardtop"><h3>${e.name}</h3>${e.elite ? '<span class="chip red">Elite host</span>' : ''}${boss ? '<span class="chip red">Final battle</span>' : ''}</div>
        <p class="lede">${e.line}</p>
        ${armyStrip(e.army, 1)}
        <p class="small">${tally(e.army)}</p>
        <dl class="facts"><div><dt>Ground</dt><dd>${e.place}: ${e.feats.join(', ').toLowerCase()}</dd></div><div><dt>Spoils</dt><dd>${run.army.length < LB.ARMY_CAP && !boss ? 'A new regiment + ' : ''}${spoil}</dd></div></dl>
        <button class="btn" data-act="fight" data-id="${i}">${boss ? 'Give battle' : 'Fight here'}</button>
      </div>`;
    }).join('');
    const relics = run.perks.map((p) => `<span class="chip" title="${PERKS[p].text}">${PERKS[p].name}</span>`).join('');
    return `<section class="screen sheet" data-screen="encounters">
      <div class="col">
        <header class="head"><h2>Battle ${run.stage + 1} of ${LB.STAGES}</h2><p class="meta">Score ${run.score} · Reprints ${run.reprints}</p></header>
        <p class="lede">${boss ? 'The Red Marshal has drawn up across the road. There is no way round.' : 'Scouts report two Red hosts ahead. Choose which to fight.'}</p>
        <div class="mine"><p class="small"><b>Your army</b> ${tally(run.army)}</p>${armyStrip(run.army, 0)}<div class="chips">${relics}</div></div>
        <div class="${boss ? 'grid1' : 'grid2'}">${cards}</div>
        <div class="row end"><button class="btn ghost sm" data-act="quit">Abandon campaign</button></div>
      </div>
    </section>`;
  };

  V.report = function (rep, run, enc) {
    const rows = rep.rows.map((r) => {
      const T = TYPES[r.type];
      const tags = [];
      if (r.dead) tags.push('<span class="chip red">Lost</span>');
      else if (r.routed) tags.push('<span class="chip">Routed</span>');
      if (r.vet1 > r.vet0 && !r.dead) tags.push(`<span class="chip yel">${LB.RANKS[r.vet1]}</span>`);
      const nums = r.dead ? `${r.before} → 0` : rep.won ? `${r.before} → ${r.after}${r.next > r.after ? ` <span class="up">+${r.next - r.after}</span>` : ''}` : `${r.before} → ${r.after}`;
      return `<li class="${r.dead ? 'dead' : ''}">${icon(r.type, 0, 'sm')}<span class="nm">${r.name}<small>${T.name}${r.kills ? ' · ' + r.kills + ' broken' : ''}</small></span><span class="num">${nums}</span><span class="tags">${tags.join('')}</span></li>`;
    }).join('');
    const mm = Math.floor(rep.time / 60), ss = String(Math.floor(rep.time % 60)).padStart(2, '0');
    const t = rep.tally;
    let buttons;
    if (rep.won) buttons = `<button class="btn big" data-act="${rep.final ? 'end' : 'spoils'}">${rep.final ? 'See the tally' : 'Take the spoils'}</button>`;
    else if (rep.canReprint) buttons = `<button class="btn big" data-act="reprint">Reprint the battle (${run.reprints} left)</button><button class="btn ghost" data-act="end">End campaign</button>`;
    else buttons = `<button class="btn big" data-act="end">See the tally</button>`;
    return `<section class="screen sheet" data-screen="report">
      <div class="col narrow">
        <header class="head"><h2 class="${rep.won ? 'win' : 'loss'}">${rep.won ? 'Victory' : 'Defeat'} at ${rep.place}</h2>${rep.won ? `<p class="meta">+${rep.score} points</p>` : ''}</header>
        <p class="lede">${rep.won ? `${enc.name} broke after ${mm}:${ss}.` : `Your line broke after ${mm}:${ss}.`} ${t.routs[0]} Red regiments routed, ${t.kills[0]} wiped out${t.flanks + t.rears ? `, ${t.flanks + t.rears} charges into a flank or rear` : ''}.</p>
        <ul class="roll">${rows}</ul>
        ${rep.won && !rep.final ? '<p class="small">Survivors refill part of their gaps before the next battle.</p>' : ''}
        ${!rep.won && rep.canReprint ? '<p class="small">A reprint replays this battle. Stragglers rejoin first: every regiment you brought is made up to three-quarters strength.</p>' : ''}
        <div class="row end">${buttons}</div>
      </div>
    </section>`;
  };

  V.spoils = function (run) {
    const d = run.drafts[0];
    const cards = d.cards.map((c, i) => {
      const s = LB.spoilText(c);
      return `<button class="card spoil ${c.taken ? 'taken' : ''}" data-act="spoil" data-id="${i}" ${c.taken ? 'disabled' : ''}>
        <span class="chip ${c.k === 'relic' ? 'yel' : ''}">${s.tag}</span>
        ${s.type ? icon(s.type, 0, 'lg') : ''}
        <h3>${s.title}</h3>
        <p class="small">${s.text}</p>
      </button>`;
    }).join('');
    return `<section class="screen sheet" data-screen="spoils">
      <div class="col">
        <header class="head"><h2>${d.title}</h2><p class="meta">${run.army.length} of ${LB.ARMY_CAP} regiments</p></header>
        <p class="lede">${d.sub}</p>
        <div class="grid3">${cards}</div>
        <div class="mine"><p class="small"><b>Your army</b> ${tally(run.army)}</p>${armyStrip(run.army, 0)}</div>
      </div>
    </section>`;
  };

  const TIPS = [
    'Pin a red block from the front, then send a second block into its side.',
    'Horse die on the points of Pikes. Send them round the end of the line instead.',
    'A routing block frightens its neighbours. Break one and push the next at once.',
    'Hold Rally back until two of your blocks waver together.',
    'Bows and Cannon cannot fight hand to hand. Keep a block in front of them.',
    'Woods slow everyone but Raiders. Hills give the block on top the better of it.',
  ];
  function nudge(run) {
    if (!run.won) return 'Next time: ' + TIPS[(run.score + run.stage * 7 + run.t | 0) % TIPS.length];
    if (run.diff === 'cadet') return 'Next: the same road on Captain, where Red meets you with an equal army.';
    if (run.diff === 'captain') return 'Next: Marshal. Bigger Red armies, drilled, and no reprints.';
    return 'Nothing harder is left. Try a different commander and beat your score.';
  }

  V.end = function (run, store, isBest) {
    const grade = LB.grade(run);
    const mins = Math.max(1, Math.round((run.wall || run.t) / 60));
    return `<section class="screen sheet" data-screen="end">
      <div class="col narrow center">
        <p class="eyebrow">${COMMANDERS[run.commander].name} · ${DIFFS[run.diff].name}</p>
        <h2 class="huge ${run.won ? 'win' : 'loss'}">${run.won ? 'The line is broken' : 'Out of print'}</h2>
        <p class="lede">${run.won ? 'The Red Marshal is beaten and the road is yours.' : `Your campaign ended at battle ${Math.min(run.stage + 1, LB.STAGES)} of ${LB.STAGES}.`}</p>
        <div class="scorebox"><div><span>Grade</span><b class="grade">${grade}</b></div><div><span>Score</span><b>${run.score}</b></div><div><span>Battles won</span><b>${run.wins}</b></div><div><span>Minutes</span><b>${mins}</b></div></div>
        ${isBest ? '<p class="chip yel">New best</p>' : `<p class="small">Best ${store.best}</p>`}
        ${run.army.length ? `<div class="mine"><p class="small"><b>Still standing</b></p>${armyStrip(run.army, 0)}<p class="small">${run.army.map((r) => r.name).join(' · ')}</p></div>` : ''}
        ${run.fallen.length ? `<p class="small"><b>Struck from the rolls</b> ${run.fallen.join(' · ')}</p>` : ''}
        <p class="small nudge">${nudge(run)}</p>
        <div class="row"><button class="btn big" data-act="new">New campaign</button><button class="btn ghost" data-act="title">Title</button></div>
      </div>
    </section>`;
  };

  V.help = function (back) {
    const rows = LB.TYPE_IDS.map((t) => {
      const T = TYPES[t];
      return `<li>${icon(t, 0, 'sm')}<span class="nm">${T.name}<small>${T.blurb}</small></span><span class="gb"><b>+</b> ${T.good}<br><b>−</b> ${T.bad}</span></li>`;
    }).join('');
    return `<section class="screen sheet" data-screen="help">
      <div class="col narrow">
        <header class="head"><button class="btn ghost sm" data-act="${back}">Back</button><h2>How to play</h2></header>
        <ol class="rules">
          <li><b>Drag from a blue block</b> to draw its march. It follows the line you draw.</li>
          <li><b>End the line on a red block</b> to attack it. Two fingers can draw two orders at once.</li>
          <li><b>The pointed edge is the front.</b> A block locked in a fight cannot turn. Hit it in the side or rear and it breaks in seconds.</li>
          <li><b>Morale wins battles.</b> The thin yellow bar is nerve. At zero the block routs, and its neighbours flinch.</li>
          <li><b>Empty the red meter</b> to break their army. Yours breaks the same way.</li>
          <li><b>Ink buys powers.</b> Tap a power, then tap the field. Or drag the power onto the field.</li>
          <li><b>Time slows while you draw.</b> Pause freezes the field and still takes orders.</li>
          <li><b>Tap a block</b> to select it, then tap the field to send it. Circle several, or press All, to move them together. Double-tap to halt.</li>
        </ol>
        <h3 class="sub">Regiments</h3>
        <ul class="roll types">${rows}</ul>
        <h3 class="sub">Ground</h3>
        <p class="small"><b>Hills</b> (yellow) give more reach and harder blows downhill. <b>Woods</b> (green) slow most blocks, stop charges and halve arrows. <b>Rivers</b> are slow and deadly to fight in. Cross at a ford.</p>
        <div class="row end"><button class="btn" data-act="${back}">Got it</button></div>
      </div>
    </section>`;
  };

  V.pause = function (store) {
    return `<section class="screen dim" data-screen="pause">
      <div class="poster small">
        <h2>Orders halted</h2>
        <div class="stack">
          <button class="btn big" data-act="resume">Back to the field</button>
          <button class="btn ghost" data-act="help-battle">How to play</button>
          <button class="btn ghost" data-act="sound">${store.sound ? 'Sound on' : 'Sound off'}</button>
          <button class="btn ghost" data-act="quit">Abandon campaign</button>
        </div>
      </div>
    </section>`;
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
