/* Linebreaker — game loop, touch input, HUD and campaign flow. */
(function (g) {
  'use strict';
  const LB = g.LB, D = document;
  const { TYPES, ABIL, clamp } = LB;
  const $ = (id) => D.getElementById(id);
  const V = LB.view, AU = LB.audio;
  const KEY = 'linebreaker.v1';

  const S = (LB.S = { screen: 'title', run: null, enc: null, battle: null, isDemo: true, frozen: false, acc: 0, last: 0, armedT: 0, rep: null, endShown: false, hudT: 0, quitArm: 0, helpBack: 'title' });
  const ui = (LB.uiState = { sel: [], dragging: {}, busy: {}, lasso: null, aim: null, armed: null, inspect: 0, coach: null });
  const ptrs = {};
  let R = null, cv = null, app = null;
  let lastTap = { id: 0, t: 0 };

  function load() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { s = {}; }
    return Object.assign({ best: 0, bestGrade: '', runs: 0, wins: 0, sound: true, seen: false, com: 'tactician', diff: 'cadet' }, s);
  }
  const store = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* storage may be unavailable */ } }
  S.pick = { com: LB.COMMANDERS[store.com] ? store.com : 'tactician', diff: LB.DIFFS[store.diff] ? store.diff : 'cadet' };

  // ---------- layout ----------
  function layout() {
    const w = app.clientWidth, h = app.clientHeight;
    app.classList.toggle('land', w / h > 1.18);
    const st = $('stage');
    R.resize(st.clientWidth, st.clientHeight);
    if (S.screen === 'title') titlePad();
  }
  // on the title, the demo battle plays in the space the poster leaves free
  function titlePad() {
    const poster = D.querySelector('.title .poster');
    R.pad.t = 0;
    R.pad.l = 0;
    if (poster) {
      const r = poster.getBoundingClientRect(), st = $('stage').getBoundingClientRect();
      if (app.classList.contains('land')) R.pad.l = Math.max(0, r.right - st.left + 18);
      else R.pad.t = Math.max(0, r.bottom - st.top + 18);
    }
    R.refit();
  }
  function show(html, name) {
    const scr = $('screens');
    scr.innerHTML = html;
    S.screen = name;
    const inBattle = name === 'battle' || name === 'pause' || (name === 'help' && S.helpBack === 'pause');
    app.classList.toggle('menu', !inBattle);
    scr.classList.toggle('open', !!html);
    R.pad.t = 0;
    R.pad.l = 0;
    layout();
    const first = scr.querySelector('.screen');
    if (first) first.scrollTop = 0;
  }

  // ---------- title demo ----------
  function startDemo() {
    const st = $('stage');
    const { W, H } = LB.fieldSize(Math.max(60, st.clientWidth - R.pad.l) / Math.max(60, st.clientHeight - R.pad.t));
    const Q = LB.makeRng({ s: (Math.random() * 2e9) | 0 });
    const pool = ['blades', 'blades', 'pikes', 'pikes', 'bows', 'bows', 'horse', 'horse', 'guards', 'raiders', 'cannon'];
    const army = () => {
      const a = ['blades', 'pikes'];
      const n = Q.int(4, 6);
      for (let i = 0; i < n; i++) a.push(Q.pick(pool));
      return a.map((t, i) => ({ uid: i + 1, type: t, vet: Q.int(0, 1) }));
    };
    const terrain = LB.genTerrain(Q, W, H, { hills: Q.int(0, 2), forests: Q.int(1, 3), river: Q.chance(0.35) });
    const styles = ['line', 'flank', 'aggro'];
    const b = LB.createBattle({
      seed: Q.int(1, 2e9), W, H, terrain, player: army(), enemy: army(), abil: ['barrage', 'rally'], enemyAbil: ['barrage', 'surge'],
      playerAI: { style: Q.pick(styles), hold: Q.range(0.5, 3), dodge: true }, enemyAI: { style: Q.pick(styles), hold: Q.range(0.5, 3), dodge: true },
    });
    b.started = true;
    S.battle = b;
    S.isDemo = true;
    S.acc = 0;
    R.setBattle(b, 'SPECIMEN SHEET · NOT FOR ISSUE');
  }
  function showTitle() {
    S.run = null;
    show(V.title(store), 'title');
    startDemo();
    AU.mode = 'menu';
  }

  // ---------- campaign flow ----------
  function showEncounters() {
    if (!S.run.options) LB.genEncounters(S.run);
    show(V.encounters(S.run), 'encounters');
    AU.mode = 'menu';
  }
  function resetUi() {
    ui.sel = []; ui.dragging = {}; ui.busy = {}; ui.lasso = null; ui.aim = null; ui.armed = null; ui.inspect = 0; ui.coach = null;
    for (const k in ptrs) delete ptrs[k];
  }
  function setupHud(b) {
    const abil = b.abil[0];
    ['pw0', 'pw1'].forEach((id, i) => {
      const el = $(id), k = abil[i];
      el.hidden = !k;
      if (!k) return;
      el.dataset.k = k;
      el.querySelector('.pn').textContent = ABIL[k].name;
      el.querySelector('.pc').textContent = ABIL[k].cost;
    });
    $('stage-lab').textContent = S.run.stage + 1 + '/' + LB.STAGES;
    $('banner').hidden = true;
    app.classList.toggle('plan', !b.started);
    S.hudT = 0;
    hud(b);
  }
  function mkCoach(b) {
    const mine = b.units.filter((u) => u.side === 0);
    const foes = b.units.filter((u) => u.side === 1);
    if (!mine.length || !foes.length) return null;
    const u = mine.find((x) => x.type === 'horse') || mine[0];
    let e = foes[0];
    for (const f of foes) if (Math.abs(f.x - u.x) < Math.abs(e.x - u.x)) e = f;
    const sgn = u.x < b.W / 2 ? -1 : 1;
    const c1 = [clamp(u.x + sgn * 70, 30, b.W - 30), (u.y + e.y) / 2 + 40], c2 = [clamp(e.x + sgn * 120, 30, b.W - 30), e.y - 10];
    const pts = [];
    for (let i = 0; i <= 26; i++) {
      const t = i / 26, m = 1 - t;
      pts.push([m * m * m * u.x + 3 * m * m * t * c1[0] + 3 * m * t * t * c2[0] + t * t * t * e.x, m * m * m * u.y + 3 * m * m * t * c1[1] + 3 * m * t * t * c2[1] + t * t * t * e.y]);
    }
    return { pts };
  }
  function beginBattle(enc, restored) {
    S.enc = enc;
    S.run.enc = enc;
    show('', 'battle');
    resetUi();
    let b = restored;
    if (!b) {
      const st = $('stage');
      const { W, H } = LB.fieldSize(st.clientWidth / Math.max(1, st.clientHeight));
      b = LB.createBattle(LB.battleCfg(S.run, enc, W, H));
    }
    S.battle = b;
    S.isDemo = false;
    S.frozen = !!restored && b.started;
    S.acc = 0;
    S.endShown = false;
    S.rep = null;
    R.setBattle(b, 'SHEET ' + (S.run.stage + 1) + ' OF ' + LB.STAGES + ' · ' + enc.place.toUpperCase());
    if (!store.seen && S.run.stage === 0 && !b.started) ui.coach = mkCoach(b);
    setupHud(b);
    AU.mode = b.started ? 'battle' : 'menu';
  }
  function go() {
    const b = S.battle;
    if (!b || b.started || S.isDemo) return;
    b.started = true;
    ui.coach = null;
    app.classList.remove('plan');
    AU.init();
    AU.play('go');
    AU.mode = 'battle';
  }
  function finishBattle() {
    const b = S.battle, run = S.run;
    const rep = LB.applyResult(run, b, S.enc);
    S.rep = rep;
    store.seen = true;
    if (rep.won) {
      run.options = null;
      if (!run.over) LB.genSpoils(run, S.enc);
    }
    save();
    resetUi();
    show(V.report(rep, run, S.enc), 'report');
    AU.mode = 'menu';
  }
  function endRun() {
    const run = S.run;
    run.over = true;
    let isBest = false;
    if (!run.counted) {
      run.counted = true;
      store.runs++;
      if (run.won) store.wins++;
      if (run.score > store.best) { store.best = run.score; store.bestGrade = LB.grade(run); isBest = true; }
      save();
    }
    show(V.end(run, store, isBest), 'end');
    AU.mode = 'menu';
    AU.play(run.won ? 'win' : 'lose');
  }

  // ---------- HUD ----------
  const TIPS = [
    'Hit a block in the side or rear to break it fast.',
    'A block locked in a fight cannot turn. Pin it, then go round.',
    'Empty the red meter to break their army.',
    'Time slows while you draw. Pause freezes the field.',
    'Circle several blocks, or press All, to move them together.',
    'Fresh blocks behind the line can plug a gap or finish a flank.',
  ];
  function cardText(b) {
    for (const id in ui.dragging) {
      const d = ui.dragging[id], P = ptrs[id];
      if (!P || !P.moved) continue;
      const u = LB.unitById(b, d.uid);
      if (!u) continue;
      const T = TYPES[u.type];
      if (d.snap) {
        const e = LB.unitById(b, d.snap);
        if (e) {
          const n = d.pts.length, prev = d.pts[Math.max(0, n - 2)];
          const arc = LB.arcOf(e, { x: prev[0], y: prev[1] });
          const where = ['head-on', 'in the flank', 'in the rear'][arc];
          let verdict;
          if (T.role === 'ranged') verdict = 'They will walk into range and shoot.';
          else if (u.type === 'horse' && e.type === 'pikes' && arc === 0) verdict = 'Bad idea. Pikes spit Horse head-on. Go round.';
          else if (arc > 0) verdict = e.inMelee ? 'Good. A pinned block breaks fast from here.' : 'Good angle, if they are pinned when you arrive.';
          else {
            const v = LB.matchValue(u.type, e.type);
            verdict = v >= 1.25 ? 'Good match.' : v <= 0.8 ? 'Poor match. Expect a slog.' : 'Even fight. A flank would settle it sooner.';
          }
          return [T.name + ' hit ' + TYPES[e.type].name + ' ' + where, verdict];
        }
      }
      return [u.name + ' · ' + T.name, T.good + '. ' + T.bad + '.'];
    }
    if (ui.armed) {
      const A = ABIL[ui.armed];
      return [A.name + ' · ' + A.cost + ' ink', A.verb + ' Tap the field to place it.'];
    }
    if (ui.sel.length === 1) {
      const u = LB.unitById(b, ui.sel[0]);
      if (u && u.alive) {
        const T = TYPES[u.type];
        return [u.name + ' · ' + LB.RANKS[u.vet] + ' ' + T.name, Math.round(u.men) + ' men, nerve ' + Math.max(0, Math.round(u.morale)) + '. Tap the field to send them. ' + T.good + '.'];
      }
    }
    if (ui.sel.length > 1) return [ui.sel.length + ' regiments selected', 'Tap the field to send them together, or drag from one of them.'];
    if (ui.inspect) {
      const u = LB.unitById(b, ui.inspect);
      if (u && u.alive && !u.gone) {
        const T = TYPES[u.type];
        return ['Red ' + T.name + ' · ' + LB.RANKS[u.vet], Math.round(u.men) + ' men, nerve ' + Math.max(0, Math.round(u.morale)) + '. ' + T.good + '. ' + T.bad + '.'];
      }
    }
    if (!b.started) return ['Plan your opening', 'Drag from a blue block to draw its march. End the line on a red block to attack it. Then press Battle.'];
    if (b.over) return [b.winner === 0 ? 'They are running' : 'The line has gone', ''];
    if (S.frozen) return ['Paused', 'The field is frozen. Draw orders, then resume.'];
    return [S.enc.name, TIPS[Math.floor(b.t / 8) % TIPS.length]];
  }
  let lastCard = '';
  function hud(b) {
    const f0 = LB.strength(b, 0), f1 = LB.strength(b, 1);
    const bar = (f) => clamp((f - LB.BREAK) / (1 - LB.BREAK), 0, 1) * 100 + '%';
    $('m0').style.width = bar(f0);
    $('m1').style.width = bar(f1);
    const t = Math.floor(b.t);
    $('clock-t').textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
    const ink = b.ink[0];
    $('ink-fill').style.width = ink + '%';
    $('ink-num').textContent = Math.floor(ink);
    ['pw0', 'pw1'].forEach((id) => {
      const el = $(id), k = el.dataset.k;
      if (el.hidden || !k) return;
      const ready = ink >= ABIL[k].cost;
      el.classList.toggle('ready', ready);
      el.classList.toggle('armed', ui.armed === k);
      el.querySelector('i').style.height = clamp(ink / ABIL[k].cost, 0, 1) * 100 + '%';
    });
    const all = b.units.filter((u) => u.side === 0 && LB.isFighter(u)).length;
    $('btn-all').classList.toggle('armed', ui.sel.length > 1 && ui.sel.length === all);
    $('btn-pause').classList.toggle('on', S.frozen);
    $('btn-pause').setAttribute('aria-label', S.frozen ? 'Resume' : 'Pause');
    app.classList.toggle('frozen', S.frozen && b.started && !b.over);
    const ct = cardText(b), sig = ct[0] + '|' + ct[1];
    if (sig !== lastCard) {
      lastCard = sig;
      $('card-title').textContent = ct[0];
      $('card-body').textContent = ct[1];
    }
  }

  // ---------- events ----------
  function consume(b) {
    const ev = b.events;
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i];
      R.fx(e, b);
      if (S.isDemo) continue;
      switch (e.k) {
        case 'charge': AU.play(e.big ? 'charge' : 'stamp'); break;
        case 'impaled': AU.play('stamp'); break;
        case 'flanked': AU.play('stamp'); break;
        case 'rout': AU.play('rout', e.side === 1); break;
        case 'destroyed': AU.play('destroyed'); break;
        case 'promoted': if (e.side === 0) AU.play('promo'); break;
        case 'loose': AU.play('loose'); break;
        case 'thud': AU.play('thud'); break;
        case 'boom': AU.play('boom'); break;
        case 'blast': AU.play('blast'); break;
        case 'cast': AU.play(e.side === 1 && e.a === 'barrage' ? 'warn' : 'cast'); break;
        case 'zone': if (e.a === 'barrage') AU.play('blast'); break;
        case 'rallied': case 'steadied': AU.play('promo'); break;
      }
    }
    ev.length = 0;
  }

  // ---------- input ----------
  const pickR = () => Math.max(44, 34 / R.s);
  const snapR = () => Math.max(46, 36 / R.s);
  function world(e) {
    const r = cv.getBoundingClientRect();
    return R.toWorld(e.clientX - r.left, e.clientY - r.top);
  }
  function pickAt(p, side, rad) {
    let best = null, bd = rad;
    for (const u of S.battle.units) {
      if (u.side !== side || !u.alive || u.gone) continue;
      if (side === 0 && u.routing) continue;
      const d = Math.hypot(u.x - p.x, u.y - p.y);
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }
  function inPoly(x, y, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  const playable = () => S.screen === 'battle' && !S.isDemo && S.battle && !S.battle.over;

  function onDown(e) {
    if (!playable()) return;
    e.preventDefault();
    AU.init();
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* not capturable */ }
    const b = S.battle, p = world(e);
    if (ui.armed) {
      ui.aim = { k: ui.armed, x: p.x, y: p.y };
      ptrs[e.pointerId] = { kind: 'aim' };
      return;
    }
    const u = pickAt(p, 0, pickR());
    if (u) {
      const group = ui.sel.length > 1 && ui.sel.indexOf(u.id) >= 0 ? ui.sel.slice() : [u.id];
      ptrs[e.pointerId] = { kind: 'unit', uid: u.id, group, sx: e.clientX, sy: e.clientY, moved: false, base: [[u.x, u.y]] };
      ui.dragging[e.pointerId] = { uid: u.id, pts: [[u.x, u.y]], snap: 0, ghosts: [] };
      AU.play('pick');
    } else {
      ptrs[e.pointerId] = { kind: 'ground', sx: e.clientX, sy: e.clientY, moved: false, pts: [[p.x, p.y]] };
    }
  }
  function onMove(e) {
    const P = ptrs[e.pointerId];
    if (!P || !S.battle) return;
    const b = S.battle, p = world(e);
    if (P.kind === 'aim') { if (ui.aim) { ui.aim.x = p.x; ui.aim.y = p.y; } return; }
    if (!P.moved) {
      if (Math.hypot(e.clientX - P.sx, e.clientY - P.sy) < 10) return;
      P.moved = true;
      if (P.kind === 'unit') P.group.forEach((id) => (ui.busy[id] = true));
    }
    if (P.kind === 'unit') {
      const d = ui.dragging[e.pointerId], lead = LB.unitById(b, P.uid);
      if (!d || !LB.isFighter(lead)) { drop(e.pointerId); return; }
      P.base[0] = [lead.x, lead.y];
      let tip = [clamp(p.x, 8, b.W - 8), clamp(p.y, 8, b.H - 8)];
      const last = P.base[P.base.length - 1];
      if (Math.hypot(tip[0] - last[0], tip[1] - last[1]) > 12) P.base.push(tip);
      const en = pickAt(p, 1, snapR());
      d.snap = en ? en.id : 0;
      if (en) tip = [en.x, en.y];
      d.pts = P.base.concat([tip]);
      d.ghosts = [];
      for (const gid of P.group) {
        if (gid === P.uid) continue;
        const o = LB.unitById(b, gid);
        if (!LB.isFighter(o)) continue;
        const ox = o.x - lead.x, oy = o.y - lead.y;
        d.ghosts.push(d.pts.map((q, i) => (en && i === d.pts.length - 1 ? [en.x, en.y] : [q[0] + ox, q[1] + oy])));
      }
    } else {
      const last = P.pts[P.pts.length - 1];
      if (Math.hypot(p.x - last[0], p.y - last[1]) > 10) P.pts.push([p.x, p.y]);
      ui.lasso = P.pts;
    }
  }
  function drop(id) {
    const P = ptrs[id];
    if (!P) return;
    delete ptrs[id];
    if (P.kind === 'unit') { delete ui.dragging[id]; P.group.forEach((g2) => delete ui.busy[g2]); }
    if (P.kind === 'ground') ui.lasso = null;
    if (P.kind === 'aim') ui.aim = null;
  }
  function tapUnit(uid) {
    const b = S.battle, now = performance.now();
    if (lastTap.id === uid && now - lastTap.t < 330) {
      const ids = ui.sel.length > 1 && ui.sel.indexOf(uid) >= 0 ? ui.sel : [uid];
      ids.forEach((id) => LB.orderHalt(b, id));
      const u = LB.unitById(b, uid);
      if (u) R.stamp('HALT', u.x, u.y, LB.COL.blue, 14, 0.8);
      ui.sel = [];
      lastTap.id = 0;
      AU.play('ui');
      return;
    }
    lastTap = { id: uid, t: now };
    ui.inspect = 0;
    ui.sel = ui.sel.length === 1 && ui.sel[0] === uid ? [] : [uid];
  }
  function tapGround(p) {
    const b = S.battle;
    const en = pickAt(p, 1, snapR());
    if (ui.sel.length) {
      const us = ui.sel.map((id) => LB.unitById(b, id)).filter(LB.isFighter);
      if (!us.length) { ui.sel = []; return; }
      if (en) { us.forEach((u) => LB.orderAttack(b, u.id, en.id, [])); AU.play('attack'); }
      else {
        let cx = 0, cy = 0;
        us.forEach((u) => { cx += u.x / us.length; cy += u.y / us.length; });
        const face = Math.hypot(p.x - cx, p.y - cy) > 30 ? Math.atan2(p.y - cy, p.x - cx) : null;
        us.forEach((u) => LB.orderMove(b, u.id, [[p.x + (u.x - cx), p.y + (u.y - cy)]], us.length > 1 ? face : null));
        AU.play('order');
      }
      ui.sel = [];
      ui.coach = null;
    } else ui.inspect = en ? en.id : 0;
  }
  function onUp(e, cancelled) {
    const P = ptrs[e.pointerId];
    if (!P) return;
    const b = S.battle;
    const d = ui.dragging[e.pointerId];
    const aim = ui.aim;
    const p = world(e);
    drop(e.pointerId);
    if (!b || cancelled || !playable()) return;
    if (P.kind === 'aim') {
      if (aim && aim.x > 0 && aim.y > 0 && aim.x < b.W && aim.y < b.H && LB.castAbility(b, 0, aim.k, aim.x, aim.y)) AU.play('cast');
      ui.armed = null;
      return;
    }
    if (P.kind === 'unit') {
      if (!P.moved || !d) { tapUnit(P.uid); return; }
      const lead = LB.unitById(b, P.uid);
      if (!LB.isFighter(lead)) return;
      let len = 0;
      for (let i = 1; i < d.pts.length; i++) len += Math.hypot(d.pts[i][0] - d.pts[i - 1][0], d.pts[i][1] - d.pts[i - 1][1]);
      if (len < 18 && !d.snap) { tapUnit(P.uid); return; }
      const path = d.pts.slice(1);
      const tgt = d.snap ? LB.unitById(b, d.snap) : null;
      for (const gid of P.group) {
        const o = LB.unitById(b, gid);
        if (!LB.isFighter(o)) continue;
        const ox = o.x - lead.x, oy = o.y - lead.y;
        if (tgt) {
          const way = path.slice(0, -1).filter((q) => Math.hypot(q[0] - tgt.x, q[1] - tgt.y) > 46).map((q) => [q[0] + ox, q[1] + oy]);
          LB.orderAttack(b, gid, tgt.id, way);
        } else LB.orderMove(b, gid, path.map((q) => [q[0] + ox, q[1] + oy]));
      }
      AU.play(tgt ? 'attack' : 'order');
      ui.sel = [];
      ui.inspect = 0;
      ui.coach = null;
      return;
    }
    if (!P.moved) { tapGround(p); return; }
    if (P.pts.length >= 3) {
      ui.sel = b.units.filter((u) => u.side === 0 && LB.isFighter(u) && inPoly(u.x, u.y, P.pts)).map((u) => u.id);
      ui.inspect = 0;
      if (ui.sel.length) AU.play('pick');
    }
  }

  // powers: tap to arm then tap the field, or drag the button onto the field
  function wirePower(el) {
    let st = null;
    el.addEventListener('pointerdown', (e) => {
      if (!playable() || !S.battle.started) return;
      e.preventDefault();
      AU.init();
      const k = el.dataset.k;
      if (S.battle.ink[0] < ABIL[k].cost) { el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope'); AU.play('thud'); return; }
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* fine */ }
      st = { id: e.pointerId, sx: e.clientX, sy: e.clientY, drag: false, k, was: ui.armed === k };
      ui.armed = k;
      S.armedT = 0;
      AU.play('ui');
    });
    el.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.id) return;
      if (!st.drag && Math.hypot(e.clientX - st.sx, e.clientY - st.sy) > 14) st.drag = true;
      if (st.drag) {
        const p = world(e), b = S.battle;
        ui.aim = p.x > 0 && p.y > 0 && p.x < b.W && p.y < b.H ? { k: st.k, x: p.x, y: p.y } : null;
      }
    });
    const end = (e, cancelled) => {
      if (!st || e.pointerId !== st.id) return;
      const s2 = st;
      st = null;
      if (s2.drag) {
        const a = ui.aim;
        ui.aim = null;
        ui.armed = null;
        if (!cancelled && a && playable() && LB.castAbility(S.battle, 0, a.k, a.x, a.y)) AU.play('cast');
      } else if (s2.was) ui.armed = null;
    };
    el.addEventListener('pointerup', (e) => end(e, false));
    el.addEventListener('pointercancel', (e) => end(e, true));
  }

  // ---------- menus ----------
  function setSound(on) {
    store.sound = on;
    save();
    AU.setOn(on);
    D.querySelectorAll('[data-act="sound"]').forEach((el) => (el.textContent = on ? 'Sound on' : 'Sound off'));
  }
  function act(name, id, el) {
    AU.init();
    AU.setOn(store.sound);
    if (name !== 'spoil' && name !== 'fight') AU.play('ui');
    switch (name) {
      case 'new': show(V.commander(S.pick), 'commander'); break;
      case 'title': showTitle(); break;
      case 'help': S.helpBack = 'title'; show(V.help('title'), 'help'); break;
      case 'help-battle': S.helpBack = 'pause'; show(V.help('pause'), 'help'); break;
      case 'pause': show(V.pause(store), 'pause'); break;
      case 'resume': show('', 'battle'); break;
      case 'sound': setSound(!store.sound); break;
      case 'com': S.pick.com = id; rerender(V.commander(S.pick)); break;
      case 'diff': S.pick.diff = id; rerender(V.commander(S.pick)); break;
      case 'march': {
        store.com = S.pick.com; store.diff = S.pick.diff; save();
        S.run = LB.newRun((Math.random() * 2e9) | 0, S.pick.com, S.pick.diff);
        S.run.wall = 0;
        showEncounters();
        break;
      }
      case 'fight': AU.play('order'); beginBattle(S.run.options[+id]); break;
      case 'spoils':
        if (S.run.drafts && S.run.drafts.length) show(V.spoils(S.run), 'spoils');
        else showEncounters();
        break;
      case 'spoil':
        if (LB.applySpoil(S.run, +id)) {
          AU.play('promo');
          if (S.run.drafts.length) show(V.spoils(S.run), 'spoils');
          else showEncounters();
        }
        break;
      case 'reprint': if (LB.useReprint(S.run)) beginBattle(S.enc); break;
      case 'end': endRun(); break;
      case 'quit':
        if (S.quitArm && performance.now() - S.quitArm < 3500) { S.quitArm = 0; endRun(); }
        else { S.quitArm = performance.now(); el.textContent = 'Tap again to abandon'; }
        break;
    }
  }
  function rerender(html) {
    const scr = $('screens');
    const old = scr.querySelector('.screen');
    const top = old ? old.scrollTop : 0;
    scr.innerHTML = html;
    const now = scr.querySelector('.screen');
    if (now) now.scrollTop = top;
  }

  // ---------- frame ----------
  function slowed() {
    if (ui.aim) return true;
    if (ui.armed && S.armedT < 4) return true;
    for (const k in ptrs) if (ptrs[k].kind === 'unit' && ptrs[k].moved) return true;
    return false;
  }
  function frame(ts) {
    requestAnimationFrame(frame);
    const now = ts / 1000;
    const dt = clamp(now - (S.last || now), 0, 0.1);
    S.last = now;
    const b = S.battle;
    if (!b) return;
    let scale = 1;
    if (S.isDemo) scale = S.screen === 'title' ? 1 : 0;
    else if (S.screen !== 'battle' || S.frozen) scale = 0;
    else if (b.over) scale = 0.55;
    else if (slowed()) scale = 0.2;
    if (S.run && !S.run.over && S.screen !== 'title') S.run.wall = (S.run.wall || 0) + dt;
    if (ui.armed) S.armedT += dt;
    app.classList.toggle('slow', !S.isDemo && scale === 0.2 && b.started);
    // S.speed and S.auto exist for automated playtests: fast-forward, and let the AI command Blue
    const speed = S.speed || 1;
    if (S.auto && !S.isDemo && !b.ai[0]) b.ai[0] = LB.mkAI({ style: 'line', hold: 1, dodge: true });
    S.acc += dt * scale * speed;
    let n = 0;
    const cap = 5 * speed;
    while (S.acc >= LB.STEP && n < cap) { LB.step(b, LB.STEP); S.acc -= LB.STEP; n++; consume(b); }
    if (n === cap) S.acc = 0;
    if (!b.started) LB.step(b, 0);
    const visible = S.isDemo ? S.screen === 'title' : S.screen === 'battle' || S.screen === 'pause';
    if (visible) R.draw(b, b.started && scale > 0 ? clamp(S.acc / LB.STEP, 0, 1) : 1, S.isDemo ? null : ui, scale === 0 && b.started && !S.isDemo && S.screen !== 'battle' ? 0 : dt);
    if (S.isDemo) {
      if (b.over && b.overT > 3.5 && S.screen === 'title') startDemo();
      return;
    }
    if (S.screen !== 'battle') return;
    // drums follow the fighting
    let fight = 0, tot = 0;
    for (const u of b.units) if (LB.isFighter(u)) { tot++; if (u.inMelee) fight++; }
    AU.intensity = tot ? fight / tot : 0;
    if (fight && Math.random() < dt * (3 + fight * 2.2) * scale) AU.play('clash');
    S.hudT -= dt;
    if (S.hudT <= 0) { S.hudT = 0.1; hud(b); }
    if (b.over && !S.endShown) {
      S.endShown = true;
      const bn = $('banner');
      bn.textContent = b.winner === 0 ? 'VICTORY' : 'DEFEAT';
      bn.className = b.winner === 0 ? 'win' : 'loss';
      bn.hidden = false;
      AU.mode = 'off';
      AU.play(b.winner === 0 ? 'win' : 'lose');
      resetUi();
    }
    if (b.over && b.overT > 2.3) finishBattle();
  }

  // ---------- boot ----------
  function restore(snap) {
    if (!snap || !snap.run || snap.v !== 1 || snap.run.over) return false;
    try {
      S.run = snap.run;
      if (snap.battle && !snap.battle.over && S.run.enc) { beginBattle(S.run.enc, snap.battle); return true; }
      if (S.run.drafts && S.run.drafts.length) { show(V.spoils(S.run), 'spoils'); startDemo(); return true; }
      S.run.options = S.run.options && S.run.options.length ? S.run.options : null;
      startDemo();
      showEncounters();
      return true;
    } catch (e) {
      S.run = null;
      return false;
    }
  }
  function start(snap) {
    app = $('app');
    cv = $('field');
    R = LB.Renderer(cv);
    LB.R = R;
    AU.on = store.sound;
    layout();
    if (g.ResizeObserver) new ResizeObserver(layout).observe($('stage'));
    g.addEventListener('resize', layout);
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', (e) => onUp(e, false));
    cv.addEventListener('pointercancel', (e) => onUp(e, true));
    ['gesturestart', 'gesturechange', 'contextmenu', 'dblclick'].forEach((n) => D.addEventListener(n, (e) => e.preventDefault(), { passive: false }));
    D.addEventListener('touchmove', (e) => { if (!e.target.closest || !e.target.closest('.screen')) e.preventDefault(); }, { passive: false });
    $('screens').addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]');
      if (el && !el.disabled) act(el.dataset.act, el.dataset.id, el);
    });
    $('btn-go').addEventListener('click', go);
    $('btn-menu').addEventListener('click', () => { if (S.screen === 'battle') act('pause'); });
    $('btn-pause').addEventListener('click', () => {
      if (!playable()) return;
      AU.init();
      if (!S.battle.started) { go(); return; }
      S.frozen = !S.frozen;
      AU.play('ui');
      hud(S.battle);
    });
    $('btn-all').addEventListener('click', () => {
      if (!playable()) return;
      const all = S.battle.units.filter((u) => u.side === 0 && LB.isFighter(u)).map((u) => u.id);
      ui.sel = ui.sel.length === all.length && all.length > 1 ? [] : all;
      ui.inspect = 0;
      ui.armed = null;
      AU.play('pick');
      hud(S.battle);
    });
    wirePower($('pw0'));
    wirePower($('pw1'));
    D.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && S.screen === 'battle') { e.preventDefault(); $('btn-pause').click(); }
      if (e.code === 'Escape' && S.screen === 'battle') act('pause');
    });
    D.addEventListener('visibilitychange', () => { if (D.hidden && playable() && S.battle.started) { S.frozen = true; hud(S.battle); } });
    if (D.fonts && D.fonts.load) { D.fonts.load('16px "Bowlby One"').catch(() => {}); D.fonts.load('500 10px "DM Mono"').catch(() => {}); }
    if (!restore(snap)) showTitle();
    const hot = g.claude && g.claude.hot;
    if (hot && hot.snapshot) {
      hot.snapshot(() => {
        if (!S.run || S.run.over) return {};
        const inFight = !S.isDemo && S.battle && !S.battle.over && (S.screen === 'battle' || S.screen === 'pause' || S.screen === 'help');
        return JSON.parse(JSON.stringify({ v: 1, run: S.run, battle: inFight ? S.battle : null }));
      });
    }
    requestAnimationFrame(frame);
  }
  LB.boot = function () {
    const hot = g.claude && g.claude.hot;
    if (hot && hot.ready) hot.ready(start);
    else start((hot && hot.data) || {});
  };
  LB.act = act;
  LB.go = go;
})(typeof globalThis !== 'undefined' ? globalThis : window);
