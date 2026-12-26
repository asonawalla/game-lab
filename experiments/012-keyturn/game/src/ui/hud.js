// The bands above and below the board. Reads the match every frame, touches the DOM only when something changed,
// and leaves every order to Input and Match.
import { UNITS, STRUCTURES, RULES, COMMANDERS } from '../sim/data.js';
import { X, Z, ROW } from '../sim/hex.js';
import { RIVALS } from '../meta/campaign.js';
import { goodAgainst } from '../sim/matchup.js';
import { icon } from './icons.js';
import { copyOf, plural, shortName } from './menus/dom.js';
import { surname } from './menus/parts.js';

const CLASS_NAME = { inf: 'infantry', veh: 'vehicles', air: 'aircraft' };
const AIM = { lance: 'Tap where the beam should hit', repair: 'Tap where to repair your units', pod: 'Tap where the Rifle Squad should land', emp: 'Tap where to stop the enemy', lockout: 'Tap the key to free' };
// Extra room kept free under the top band. Upright it keeps the messages off their base; sideways it lets aircraft
// over the top row, and their health bars, be seen and touched. That takes a fixed share of the board's height, unless
// the camera already leaves as much for a silo in that row.
const HEADROOM = 31, HOVER = 0.055;
const BANNER = 2.4;  // seconds a hit banner stays; whatever else there is to say waits for it
const READ = 1.5;    // seconds a message has before news may take its place

const el = (tag, cls, html = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (html) n.innerHTML = html; return n; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const both = (list) => list.map((c) => CLASS_NAME[c]).join(' and ');
// Makes a tip as narrow as its longest line, so it is never half empty.
const snug = (box) => {
  const r = document.createRange(), lines = [...box.querySelectorAll('b, p, button')];
  box.style.width = ''; const w = Math.max(...lines.map((n) => { r.selectNodeContents(n); return n.matches('button') ? n.offsetWidth : r.getBoundingClientRect().width; })), cs = getComputedStyle(box);
  box.style.width = Math.ceil(w + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)) + 1 + 'px';
};
const overlap = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const told = new Set(); // tips already given, when nobody handed us a memory that outlives the page

export class Hud {
  // once(tip): true the first time this player meets the tip.
  constructor(root, match, { portraits, haptic, once } = {}) {
    this.root = root; this.match = match; this.portraits = portraits || new Map();
    this.haptic = haptic || ((n) => match.haptic?.(n));
    this.once = once || ((k) => !told.has(k) && !!told.add(k));
    this.memo = new Map(); this.timers = []; this.alive = true;
    this.t = 0; this.slow = 0; this.size = { w: 0, h: 0 }; this.edge = { top: 0, right: 0, bottom: 0, left: 0 };
    this.origin = { x: 0, y: 0 };
    this.lastBaseHit = match.me.baseHit; this.warnedAt = this.alarmAt = -99;
    this.msg = this.ask = this.pointed = this.instead = null; this.said = new Map(); this.over = this.hush = false;
    this.rival = RIVALS[match.info?.rivalId] || RIVALS.pell;
    this.onRelayout = this.onFrame = this.onDismiss = null; // set by Input
    root.replaceChildren(); root.classList.remove('ending', 'paused'); root.inert = false;
    this.build();
    this.listen();
    this.relayout();
    for (const [k, on] of [['full', match.me.credits >= RULES.creditCap], ['crowd', match.sim.army(0).length >= RULES.unitCap]]) if (on) this.memo.set(k, true); // no news after a break
    if (match.mode) this.mode(); // a saved match may still be waiting to hear where a unit should go
    this.update(0);
    root.classList.add('arrive');
    this.later(700, () => root.classList.remove('arrive'));
    if (match.info?.opId === 'op2' && match.sim.time < 0.5 && this.once('hold')) this.teachHold();
  }

  // ---------- small helpers ----------
  // Runs `fn(value)` only when the value behind `key` changed.
  put(key, value, fn) { if (this.memo.get(key) !== value) { this.memo.set(key, value); fn(value); } }
  text(node, key, value) { this.put(key, value, (v) => { node.textContent = v; }); }
  flag(node, cls, on) { this.put(node.dataset.k + '.' + cls, !!on, (v) => node.classList.toggle(cls, v)); }
  // Timers run on match time, so a message holds still while the game is paused.
  later(ms, fn) { const t = { at: this.t + ms / 1000, fn }; this.timers.push(t); return t; }
  cancel(t) { if (t) t.fn = null; }
  runTimers() {
    const list = this.timers;
    for (let i = list.length - 1; i >= 0; i--) if (!list[i].fn || list[i].at <= this.t) { const { fn } = list[i]; list.splice(i, 1); fn?.(); }
  }
  // Where a control rests, in HUD px, whatever animation it is in the middle of.
  rest(node) { let x = 0, y = 0; for (let n = node; n && n !== this.root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; } return { x0: x, y0: y, x1: x + node.offsetWidth, y1: y + node.offsetHeight }; }
  // Restart a one-shot CSS animation class.
  kick(node, cls, ms = 600) {
    node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls);
    const k = '_' + cls; this.cancel(node[k]);
    node[k] = this.later(ms, () => node.classList.remove(cls));
  }

  // ---------- construction ----------
  build() {
    const m = this.match, sim = m.sim;
    let k = 0; const key = (n) => { n.dataset.k = 'n' + k++; return n; };

    const top = (this.top = el('div', 'h-top'));
    this.pauseBtn = el('button', 'h-btn h-pause', icon('pause'));
    this.pauseBtn.setAttribute('aria-label', 'Pause');
    // One segment for every missile a base can take.
    this.bases = [0, 1].map((side) => {
      const max = sim.s.sides[side].baseMax, n = Math.max(1, Math.round(max / sim.rule('missileDmg')));
      const hp = key(el('div', 'h-hp ' + (side ? 'theirs' : 'ours'), '<span class="h-seg"><i></i><b></b><u></u></span>'.repeat(n)));
      hp.setAttribute('role', 'img');
      return { hp, segs: [...hp.children].map((s) => ({ s: key(s), ghost: s.children[0], fill: s.children[1], risk: s.children[2] })), per: max / n };
    });
    this.clock = key(el('div', 'h-clock', '<div class="h-time" role="timer"><span></span><span></span><span></span><span></span></div><div class="h-who" role="status"></div>'));
    [this.time, this.who] = this.clock.children; this.digits = [...this.time.children];
    this.keyRow = el('div', 'h-keys');
    this.keys = sim.s.keys.map(({ cell }, i) => {
      const n = key(el('button', 'h-sw', '<svg viewBox="0 0 32 32" aria-hidden="true"><circle class="disc" cx="16" cy="16" r="12"/><path class="spike" d="M16 1.5 30.5 16 16 30.5 1.5 16Z"/><path class="jam" d="m10.5 13.3 2.8-2.8 2.7 2.7 2.7-2.7 2.8 2.8-2.7 2.7 2.7 2.7-2.8 2.8-2.7-2.7-2.7 2.7-2.8-2.8 2.7-2.7Z"/><circle class="arc" cx="16" cy="16" r="14"/></svg>' + icon('key')));
      return { n, i, cell, arc: n.querySelector('.arc'), bad: -1, rang: -99 };
    });
    const mid = el('div', 'h-mid'); mid.style.setProperty('--n', this.keys.length); mid.append(this.clock, this.keyRow);
    this.badge = el('div', 'h-rival', icon('rival-' + this.rival.id)); this.badge.setAttribute('role', 'img'); this.badge.setAttribute('aria-label', this.rival.name);
    top.append(this.pauseBtn, this.bases[0].hp, mid, this.bases[1].hp, this.badge);

    // ---------- the bottom band ----------
    const deck = (this.deck = el('div', 'h-deck'));
    this.allBtn = key(el('button', 'h-btn h-all', '<span>Select<br><b></b></span><i></i>')); this.allBtn.dataset.all = '';
    this.allWord = this.allBtn.querySelector('b'); this.allFull = this.allBtn.lastChild;
    this.harv = this.makeCard('harvester', key);
    this.cards = m.me.deck.map((type, i) => { const c = this.makeCard(type, key); c.n.style.setProperty('--i', i + 1); c.n.style.setProperty('--col', i < 3 ? i + 3 : i + 4); return c; });
    this.credits = key(el('button', 'h-credits', `<b></b>${icon('info')}`)); this.credits.dataset.credits = '';
    this.creditNum = this.credits.firstChild;
    const c = COMMANDERS[m.me.commander];
    this.ability = key(el('button', 'h-card h-power', `<span class="h-pic">${icon('cmd-' + c.id)}</span><b class="h-cd"></b><span class="h-cost">${c.cost}</span><strong>${c.abilityName}</strong><i class="h-bar"><i></i></i>`));
    this.ability.dataset.ability = c.ability;
    this.abilityCd = this.ability.querySelector('.h-cd'); this.abilityBar = this.ability.querySelector('.h-bar i');
    deck.append(this.allBtn, this.harv.n, ...this.cards.map((q) => q.n), this.credits, this.ability);

    // ---------- overlays: none of these ever take a touch, except the coach's tip ----------
    this.float = el('div', 'h-layer h-float');
    this.lassoBox = key(el('div', 'h-lasso')); this.lassoBox.hidden = true;
    this.ghost = key(el('div', 'h-ghost', '<div></div>')); this.ghost.hidden = true;
    this.tag = key(el('div', 'h-tag')); this.tag.hidden = true;
    this.float.append(this.lassoBox, this.ghost, this.tag);
    this.msgs = el('div', 'h-layer h-msgs'); this.line = el('div', 'h-line'); this.msgs.append(this.line);
    this.big = el('div', 'h-layer h-big'); this.moment = el('div', 'h-moment'); this.moment.hidden = true; this.big.append(this.moment);
    for (const n of [this.msgs, this.big]) { n.setAttribute('role', 'status'); n.setAttribute('aria-live', 'polite'); }
    this.info = el('div', 'tip h-info'); this.info.hidden = true;
    this.coachMark = el('div', 'h-layer h-mark', '<svg viewBox="0 0 32 36" aria-hidden="true"><path d="M10 2h12v14h8L16 34 2 16h8Z"/></svg>'); this.coachMark.hidden = true;
    this.coachBox = el('div', 'tip coach'); this.coachBox.hidden = true;
    this.root.append(this.msgs, top, deck, this.float, this.coachMark, this.big, this.info, this.coachBox);

    // A key mark is small, so the row takes every touch near it and gives it to the mark that was most likely meant.
    this.keyRow.addEventListener('pointerdown', (e) => { if (e.button > 0) return; e.preventDefault(); this.tapKey(this.keyAt(e.clientX)); });
    this.keyRow.addEventListener('click', (e) => { const n = !e.detail && e.target.closest('.h-sw'); if (n) this.tapKey(this.keys.find((k) => k.n === n)); });
    this.coachBox.addEventListener('click', () => this.coached?.press?.());
    this.pauseBtn.addEventListener('click', () => { m.audio?.ui('tap'); this.haptic('tap'); m.pause('user'); });
    // Browsers only send a click for the first finger on the glass, and a thumb is often resting on the board.
    for (const b of [this.coachBox, this.pauseBtn]) b.addEventListener('pointerup', (e) => { if (!e.isPrimary && b.contains(document.elementFromPoint(e.clientX, e.clientY))) b.click(); });
  }
  makeCard(type, key) {
    const d = UNITS[type], harv = type === 'harvester', good = goodAgainst(type), n = key(el('button', harv ? 'h-card h-harv' : 'h-card'));
    n.innerHTML = `<span class="h-pic">${icon('unit-' + type)}</span><span class="h-cost">${d.cost}</span>` +
      `<span class="h-vs">${(d.heal ? icon('repair') : d.aura ? icon('shield') : '') + good.map((c) => icon(c)).join('')}</span>` +
      `<strong>${shortName(type)}</strong><i class="h-bar"><i></i></i>`;
    n.dataset.card = type;
    const q = (s) => n.querySelector(s);
    return { type, n, good, harv, pic: q('.h-pic'), name: q('strong'), cost: q('.h-cost'), bar: q('.h-bar i'), count: harv ? q('.h-vs') : null };
  }

  // ---------- the button that selects everyone ----------
  // What its next tap does: 'all' (everyone free to go), 'more' (the units holding keys as well) or 'none'.
  allStep() {
    const m = this.match, n = m.sim.army(0).length, held = m.selection.size;
    if (!held) return 'all';
    if (held === n) return 'none';
    const guards = m.guards();
    return held === n - guards.length && !guards.some((u) => m.selection.has(u.id)) ? 'more' : 'all';
  }
  toggleAll() {
    const m = this.match;
    if (m.again('all')) return;
    this.msg = null; this.drawLine(); // whatever it said about the last tap is out of date
    if (!m.sim.army(0).length) m.deny('empty', {});
    else if (this.allStep() === 'none') { m.clearSelection(); m.audio?.ui('close'); }
    else m.selectAll();
  }

  // ---------- key marks you can press ----------
  // Every mark answers to 40 px. Folded, five of them sit closer than that, so there the one in trouble takes room from its neighbours.
  keyAt(x) {
    const at = this.keys.map((k) => { const b = k.n.getBoundingClientRect(); return (b.left + b.right) / 2; }), n = at.length, gap = (at[n - 1] - at[0]) / (n - 1);
    const wide = n < 4 ? Math.max(gap, 40) : gap, mid = (at[0] + at[n - 1]) / 2;
    let best = null, bd = Infinity;
    this.keys.forEach((k, i) => {
      const d = Math.abs(x - mid - (i - (n - 1) / 2) * wide) - (k.bad >= 0 ? clamp(40 - wide, 0, wide * 0.7) : 0);
      if (d < bd) { bd = d; best = k; }
    });
    return best;
  }
  // Pick the best unit to send there; the next tap on the marked key sends it.
  tapKey(k) {
    const m = this.match;
    if (!k || this.over || m.paused || m.sim.s.over) return;
    const { cell } = m.sim.s.keys[k.i], u = m.nearestFree(cell), on = m.sim.unit(m.sim.occ[0][cell]);
    this.kick(k.n, 'turned', 620);
    if (!u && on?.side === 0) return m.select([on.id]); // the only one we have already stands there
    if (!u) { if (m.sim.army(0).length) { m.audio?.ui('deny'); this.toast('Only ground units can take a key'); } else m.deny('empty', {}); return; }
    if (m.mode) m.cancelMode();
    m.select([u.id]);
    this.point(cell, u.id);
    this.toast(`Tap the marked key to send the ${UNITS[u.type].name}`, 3);
  }
  // Mark a hex on the board for a moment, for the unit that was picked.
  point(cell, unit) {
    if (this.pointed) this.unpoint();
    if (this.coached || !(cell >= 0)) return;
    this.pointed = { cell, unit, hint: { cells: [cell] }, timer: this.later(5000, () => this.unpoint()) };
    this.match.ui.hint = this.pointed.hint;
    this.placePointer();
  }
  unpoint() {
    const p = this.pointed; if (!p) return;
    this.cancel(p.timer); this.pointed = null;
    if (this.match.ui.hint === p.hint) this.match.ui.hint = null;
    if (!this.coached) this.coachMark.hidden = true;
  }
  // The message that came with it is out of date as well.
  dropPointer() { this.unpoint(); this.msg = null; this.drawLine(); }
  placePointer() {
    const p = this.match.view?.project?.(this.pointed.cell); if (!p) return;
    this.coachMark.hidden = false; this.coachMark.style.transform = `translate(${Math.round(p.x - 16)}px,${Math.round(p.y - 74)}px)`;
  }

  listen() {
    this.match.on('event', (e) => this.alive && this.event(e));
    this.match.on('deny', (d) => this.alive && this.denied(d));
    this.match.on('command', (c) => this.alive && this.command(c));
    this.match.on('mode', () => this.alive && this.mode());
    this.match.on('selection', () => { this.slow = 0; if (this.pointed && !(this.match.selection.size === 1 && this.match.selection.has(this.pointed.unit))) this.dropPointer(); });
    this.match.on('notice', (n) => this.alive && this.notice(n));
    this.match.on('order', (o) => this.alive && this.ordered(o));
    this.match.on('ending', (o) => this.alive && this.ending(o));
    this.match.on('pause', () => { if (this.alive) { this.showInfo(null); this.root.classList.add('paused'); this.root.inert = true; } }); // the menu has the focus
    this.match.on('resume', () => { if (this.alive) { this.root.classList.remove('paused'); this.root.inert = false; } });
    // A key tapped with nothing selected does what its mark in the top band does.
    this.match.on('idleTap', ({ cell }) => { const k = this.keys.find((q) => this.match.sim.s.keys[q.i].cell === cell); if (this.alive && k) this.tapKey(k); });
  }

  // ---------- layout ----------
  relayout() {
    const r = this.root, b = r.getBoundingClientRect(), w = b.width, h = b.height;
    if (!w || !h) return;
    const changed = Math.abs(w - this.size.w) > 1 || Math.abs(h - this.size.h) > 1;
    this.size = { w, h }; this.origin = { x: b.left, y: b.top };
    const cs = getComputedStyle(r), safe = (n) => parseFloat(cs.getPropertyValue(n)) || 0, room = w - safe('padding-left') - safe('padding-right');
    // Flat windows (the closed phone on its side) keep one row, with tighter cards; so does the open phone when the
    // camera takes a bite out of its side.
    const kind = w > h && (w >= 620 || h < 460) ? 'wide' : w >= 560 ? 'tall' : 'compact', set = (c, on) => r.classList.toggle('k-' + c, on);
    for (const k of ['wide', 'tall', 'compact']) set(k, k === kind);
    set('mini', kind === 'compact' || (kind === 'wide' && room < 865)); set('slim', kind === 'wide' && room < 700); set('short', h < 560);
    const topH = this.top.offsetTop + this.top.offsetHeight, deckTop = this.deck.offsetTop;
    this.topRect = this.rest(this.top);
    this.edge = { top: Math.ceil(topH), right: safe('padding-right'), bottom: Math.ceil(h - deckTop), left: safe('padding-left') };
    this.deckTop = deckTop;
    this.upright = h > w;
    this.put('upright', this.upright, () => this.orderKeys());
    this.msgs.style.top = topH + 'px';
    if (changed) { this.onRelayout?.(); this.showInfo(null); this.moment.hidden = true; this.strip(); if (this.ask) this.mode(); this.placeLine(); }
    if (this.coached && this.coachBox.offsetWidth) { snug(this.coachBox); this.placeCoach(true); }
  }
  // The marks stand as the keys do on the screen, from left to right. What is nearer to us lies further from the middle;
  // keys right above one another go from top to bottom.
  orderKeys() {
    const across = ({ cell: c }) => (this.upright ? Z[c] * (50 - X[c]) : X[c] * (50 + Z[c]));
    this.keys.sort((a, b) => across(a) - across(b) || (this.upright ? X[b.cell] - X[a.cell] : Z[a.cell] - Z[b.cell]));
    this.keyRow.append(...this.keys.map((k) => k.n));
  }
  // Area the bands cover, in CSS px, for the view to fit the board into.
  insets() {
    const { top } = this.edge, air = ROW[this.match.sim.map.silo] ? Math.round((this.deckTop - top) * HOVER) : 0;
    return { ...this.edge, top: top + (this.upright ? HEADROOM : air) };
  }
  isOver(x, y) { return y >= this.deckTop - 2 || (y <= this.topRect.y1 && x >= this.topRect.x0 && x <= this.topRect.x1); }

  // ---------- per frame ----------
  update(dt) {
    const m = this.match, s = m.sim.s;
    this.t += dt; this.slow -= dt; this.runTimers();
    this.put('calm', !!m.view?.calm, (v) => this.root.classList.toggle('calm', v)); // Reduce motion
    this.updateClock(s); this.updateKeys(s); this.updateBases(s);
    this.updateCards(); this.updateCredits(); this.updateAbility();
    if (this.slow <= 0) { this.slow = 0.25; this.updateSlow(); }
    if (this.coached) this.placeCoach(false); else if (this.pointed) this.placePointer();
    this.onFrame?.(dt);
  }

  updateClock(s) {
    const q = s.silo, lead = this.match.sim.leader(), hot = q.phase === 'count' && q.t <= 10;
    const c = this.clock, D = this.digits;
    let a, b, sep, d;
    if (q.phase === 'count' && !hot) { const n = Math.ceil(q.t - 1e-6); a = Math.floor(n / 60); sep = ':'; b = Math.floor((n % 60) / 10); d = n % 10; }
    else { const n = Math.max(0, Math.ceil(q.t * 10 - 1e-6)); a = n >= 100 ? 1 : ''; b = Math.floor(n / 10) % 10; sep = '.'; d = n % 10; }
    const cells = sep === ':' ? [a, ':', b, d] : [a, b, '.', d];
    for (let i = 0; i < 4; i++) this.text(D[i], 'd' + i, String(cells[i]));
    this.put('timer', sep, () => c.classList.toggle('tenths', sep === '.'));
    this.flag(c, 'hot', hot); this.put('hush', hot, (v) => { this.hush = v; if (v) this.msg = null; this.drawLine(); });
    // Who launches, in words and in the colour of the digits.
    const holder = q.phase === 'flight' ? q.by : lead;
    this.put('lead', holder, () => { c.classList.toggle('ours', holder === 0); c.classList.toggle('theirs', holder === 1); });
    const who = q.phase === 'flight' ? (q.by ? 'Enemy launched' : 'You launched') : q.phase === 'deadlock' ? 'Take a key to launch' : lead < 0 ? 'Tied' : lead ? 'Enemy launches' : 'You launch';
    this.text(this.who, 'who', who);
    this.put('spoken', q.phase === 'count' ? Math.ceil(q.t / 5) : q.phase, () => this.time.setAttribute('aria-label', q.phase === 'count' ? `${plural(Math.ceil(q.t), 'second')} left` : who));
  }

  updateKeys(s) {
    for (const k of this.keys) {
      const q = s.keys[k.i], n = k.n, jam = q.jam > 0;
      this.put('ko' + k.i, q.owner, (o) => { n.classList.toggle('ours', o === 0); n.classList.toggle('theirs', o === 1); });
      this.put('kt' + k.i, jam ? 2 : q.turner, (v) => { n.classList.toggle('to-us', v === 0); n.classList.toggle('to-them', v === 1); n.classList.toggle('jammed', v === 2); });
      const arc = Math.round((jam ? q.jam / COMMANDERS.sable.time : q.turner < 0 ? 0 : Math.min(1, q.turn)) * 50) * 2;
      this.put('ka' + k.i, arc, (v) => { k.arc.style.strokeDashoffset = 89 - v * 0.88; });
      const bad = !this.over && this.trouble(q);
      if (bad) { if (k.bad < 0) this.alarm(k); k.bad = this.t + 0.8; } else if (this.t > k.bad) k.bad = -1; // hold it a moment, so it never flickers
      this.flag(n, 'alarm', k.bad >= 0);
      this.put('kl' + k.i, `${q.owner}${k.bad >= 0}`, () => n.setAttribute('aria-label', `${q.owner === 0 ? 'Your key' : q.owner === 1 ? 'Enemy key' : 'Free key'}${k.bad >= 0 ? ', under attack' : ''}. Select a unit to send`));
    }
  }
  // One of our keys is slipping: somebody is taking it, or its guard will not last much longer.
  trouble(q) {
    if (q.owner !== 0) return false;
    if (q.turner === 1) return true;
    const sim = this.match.sim, u = sim.unit(sim.occ[0][q.cell]);
    return !!u && u.side === 0 && u.cell === q.cell && u.hp < u.maxHp * 0.42 && sim.time - u.hitT < 1.5;
  }
  alarm(k) {
    if (this.t - this.alarmAt < 2.5 || this.t - k.rang < 6) return; // the mark keeps blinking, the bell does not nag
    this.alarmAt = k.rang = this.t;
    this.match.audio?.ui('alarm'); this.haptic('warn');
  }

  updateBases(s) {
    const q = s.silo, hit = this.match.sim.rule('missileDmg');
    for (let side = 0; side < 2; side++) {
      const w = this.bases[side], sd = s.sides[side], hp = sd.baseHp;
      const threatened = q.phase === 'flight' && q.by === 1 - side ? Math.max(0, hp - hit) : hp; // what a missile on its way will leave
      w.segs.forEach((g, i) => {
        const full = clamp((hp - i * w.per) / w.per, 0, 1), safe = clamp((threatened - i * w.per) / w.per, 0, 1), id = side * 4 + i;
        this.put('bf' + id, Math.round(full * 200) / 200, (v) => { g.fill.style.transform = g.ghost.style.transform = `scaleX(${v})`; });
        this.put('br' + id, full > safe ? Math.round(safe * 100) + ':' + Math.round(full * 100) : '', (v) => {
          g.s.classList.toggle('risk', !!v);
          if (v) g.risk.style.transform = side ? `translateX(${-safe * 100}%) scaleX(${full - safe})` : `translateX(${safe * 100}%) scaleX(${full - safe})`;
        });
      });
      this.put('bs' + side, Math.ceil((hp / sd.baseMax) * 20), (v) => w.hp.setAttribute('aria-label', `${side ? 'Enemy' : 'Your'} base, ${v * 5}% health`));
    }
    const me = s.sides[0], now = this.match.sim.time;
    if (me.baseHit > this.lastBaseHit) {
      this.lastBaseHit = me.baseHit;
      if (q.phase !== 'flight' && now - this.warnedAt > 12 && me.baseHp > 0) { this.warnedAt = now; this.news('Your base is under attack', 2.2, 'bad'); this.kick(this.bases[0].hp, 'struck', 700); this.haptic('warn'); }
    }
  }

  // While its building is missing a card stands for the building: its name and its price, which is what a tap pays.
  // A picture you cannot field yet is dimmed, and one thin line fills up to the moment you can.
  updateCards() {
    const m = this.match, credits = m.me.credits, full = m.sim.army(0).length >= RULES.unitCap;
    for (const c of [this.harv, ...this.cards]) {
      const st = m.cardState(c.type), n = c.n, id = c.type, missing = st.state === 'structure', cost = missing ? st.structureCost : st.cost;
      this.put('cs' + id, st.state, (v) => {
        n.classList.toggle('missing', missing);
        c.name.textContent = missing ? STRUCTURES[st.from].name : shortName(id); c.cost.textContent = cost;
        if (v === 'ready' && c.state) this.kick(n, 'flash', 480);
        c.state = v;
      });
      this.flag(n, 'off', missing ? full : st.state !== 'ready');
      this.flag(n, 'queued', st.queued); this.flag(n, 'dest', st.queued && m.mode?.k === 'dest'); this.flag(n, 'short', credits < cost);
      const bar = st.state === 'ready' || st.state === 'limit' || (missing && credits >= cost) ? 0 : st.state === 'credits' || missing ? credits / cost : st.progress;
      this.put('cb' + id, Math.round(clamp(bar, 0, 1) * 60) / 60, (v) => { c.bar.style.transform = `scaleX(${v})`; c.bar.parentNode.hidden = !v; });
      this.put('ca' + id, `${st.state}${st.queued}${credits >= cost}`, () => n.setAttribute('aria-label', this.describeCard(c, st)));
    }
  }
  describeCard(c, st) {
    const d = UNITS[c.type], from = STRUCTURES[st.from]?.name, what = { ready: 'ready', credits: 'not enough credits', cooldown: 'ready in a moment', building: `${from} is being built`, limit: 'you have the most you can have', structure: `needs ${st.from === 'airfield' ? 'an' : 'a'} ${from}, ${st.structureCost} credits` }[st.state];
    return `${d.name}, ${d.cost} credits, ${what}${st.queued ? ', next' : ''}${c.good.length ? `. Good against ${both(c.good)}` : ''}`;
  }
  updateCredits() {
    const n = Math.floor(this.match.me.credits);
    this.text(this.creditNum, 'credits', String(n)); this.put('creditl', Math.round(n / 10), (v) => this.credits.setAttribute('aria-label', `${v * 10} credits. Show credits a second`));
  }
  updateAbility() {
    const a = this.match.abilityState(), n = this.ability, cooling = a.cd > 0;
    this.text(this.abilityCd, 'abt', cooling ? String(Math.ceil(a.cd)) : '');
    this.put('ab', a.ready ? 0 : Math.round(clamp(cooling ? 1 - a.cd / a.cdMax : this.match.me.credits / a.cost, 0, 1) * 90) / 90, (v) => { this.abilityBar.style.transform = `scaleX(${v})`; this.abilityBar.parentNode.hidden = !v; });
    this.flag(n, 'cooling', cooling); this.flag(n, 'armed', a.armed); this.flag(n, 'short', !a.ready);
    this.put('abr', a.ready, (v) => { n.classList.toggle('off', !v); if (v) this.kick(n, 'flash', 480); });
    this.put('aba', `${a.ready}${a.armed}${Math.ceil(a.cd / 5)}`, () => { n.setAttribute('aria-label', `${this.match.commander.abilityName}, ${a.cost} credits, ${a.armed ? 'tap the board' : a.ready ? 'ready' : cooling ? `ready in ${plural(Math.ceil(a.cd), 'second')}` : 'not enough credits'}`); n.setAttribute('aria-pressed', a.armed); });
  }
  updateSlow() {
    const m = this.match, sim = m.sim, army = sim.army(0).length, step = this.allStep(), stay = step === 'more' ? army - m.selection.size : 0;
    this.put('full', m.me.credits >= RULES.creditCap, (v) => { if (v) this.news(`${RULES.creditCap} credits is the most you can hold`); });
    this.put('crowd', army >= RULES.unitCap, (v) => { if (v) this.news(`You cannot buy more while you have ${RULES.unitCap} units`); });
    this.text(this.allFull, 'alln', army < RULES.unitCap ? '' : army > RULES.unitCap ? String(army) : `${army}/${RULES.unitCap}`);
    this.text(this.allWord, 'all', step === 'none' ? 'none' : 'all'); this.flag(this.allBtn, 'held', step !== 'all');
    this.put('alla', step + army + ':' + stay, () => this.allBtn.setAttribute('aria-label', step === 'none' ? 'Select none' : stay ? `Add ${plural(stay, 'unit')} on keys` : `Select all ${plural(army, 'unit')}`));
    this.text(this.harv.count, 'harvn', `${sim.harvesters(0)}/${RULES.harvester.max}`);
    for (const c of [this.harv, ...this.cards]) if (!c.img && this.portraits.get(c.type)) c.pic.replaceChildren((c.img = copyOf(this.portraits.get(c.type)))); // the icon stays until then
  }

  // ---------- feedback ----------
  event(e) {
    const m = this.match, sim = m.sim, mine = e.side === 0, rival = surname(this.rival);
    switch (e.type) {
      case 'key': {
        const k = this.keys.find((q) => sim.s.keys[q.i].cell === e.cell);
        if (k) this.kick(k.n, 'turned', 620);
        if (mine) this.haptic('confirm');
        break;
      }
      case 'countdown': if (e.n === 10 && e.leader === 1) this.haptic('warn'); break;
      case 'deadlock': this.haptic('warn'); break;
      case 'launch': this.haptic(e.by === 0 ? 'confirm' : 'warn'); break;
      case 'impact':
        this.lastBaseHit = Math.max(this.lastBaseHit, sim.s.sides[0].baseHit); // the missile is news enough
        this.kick(this.bases[e.side].hp, 'struck', 700); this.haptic('warn');
        if (sim.s.sides[e.side].baseHp > 0) this.say(mine ? 'Your base is hit' : 'The enemy base is hit', mine ? 'theirs' : 'ours', BANNER);
        break;
      // The side that was hit gets something back: a lift when it is us, fair warning when it is them.
      case 'reserves': {
        const { credits, power } = e, name = COMMANDERS[sim.s.sides[e.side].commander].abilityName;
        if (mine && credits) { this.kick(this.credits, 'gain', 500); const b = this.rest(this.credits); this.popAt((b.x0 + b.x1) / 2, this.deckTop - 16, `+${credits}`); }
        if (mine && power) this.kick(this.ability, 'flash', 480);
        const text = credits ? `${mine ? 'You' : rival} got ${credits} credits${power ? ` and ${name} is ready` : ''}` : mine ? `${name} is ready` : `${rival} can use ${name}`;
        this.later(BANNER * 1000 + 300, () => this.news(text, 3.2, mine ? '' : 'bad'));
        break;
      }
      case 'ability':
        if (!mine) { this.news(`${rival} used ${COMMANDERS[e.commander].abilityName}`, 2.2, 'bad'); this.kick(this.badge, 'flash', 700); }
        else if (e.ability === 'lockout') this.toast(`Nobody can take this key for ${COMMANDERS[e.commander].time} seconds`, 2.4);
        break;
      case 'death':
        if (!mine) { if (e.bounty) { this.pop(e.cell, `+${e.bounty}`); this.kick(this.credits, 'gain', 500); } }
        else if (e.unit === 'harvester') { this.news('You lost a harvester', 2.4, 'bad'); this.haptic('warn'); }
        break;
      case 'promote': if (mine && sim.unit(e.id)) this.pop(sim.unit(e.id).cell, 'Promoted', e.id); break;
      case 'pickup': if (mine) { this.pop(e.cell, `+${e.credits}`); this.kick(this.credits, 'gain', 500); } break;
      case 'reload': if (sim.time > RULES.suddenDeath && !this.overtime) { this.overtime = true; this.later(BANNER * 1000 + 300, () => this.news('Launches now come twice as often', 2.8)); } break;
      case 'crate': this.news(`Take the crate for ${RULES.crate.credits} credits`, 2.6); break;
      case 'built': if (mine) for (const c of this.cards) if (UNITS[c.type].from === e.structure) this.kick(c.n, 'flash', 480); break;
    }
  }
  command({ cmd, r }) {
    if (!r.ok) return;
    this.slow = 0;
    if (cmd.t !== 'queue' || !cmd.unit) return;
    const st = this.match.cardState(cmd.unit);
    if (this.match.me.credits < (st.state === 'structure' ? st.structureCost : st.cost)) this.kick(this.credits, 'shake', 360);
  }
  // Things the controller did that the player might not expect.
  notice(n) {
    const power = this.match.commander.abilityName, name = UNITS[n.unit]?.name;
    if (n.k === 'strike-set') this.toast(`${power} starts in ${plural(Math.ceil(n.wait), 'second')}`, 2.4);
    else if (n.k === 'strike-cancelled') this.toast(`You cancelled ${power}`, 1.8);
    else if (n.k === 'queue-cancelled') this.toast(`You cancelled the ${name}`, 1.8);
    else if (n.k === 'queue-replaced') { this.instead = { ...n, at: this.t }; this.toast(`You get the ${this.brief(n.unit)} next instead of the ${this.brief(n.old)}`, 2.4); }
    else if (n.k === 'guards-stay' && (this.once('guards') || this.once('guards2'))) this.toast('Tap Select all again to add the units on keys', 3);
  }
  ordered({ target }) {
    if (this.pointed) this.dropPointer(); // it asked for exactly this
    if (target === 'base' && this.once('base')) this.toast('Missiles damage a base far more than units do', 3.4);
  }
  denied({ reason, about = {} }) {
    const m = this.match, c = m.commander, u = about.unit, type = typeof u === 'string' ? u : m.sim.unit(u)?.type, target = m.sim.unit(about.target);
    this.toast({
      credits: about.ability ? `${c.abilityName} costs ${c.cost} credits` : `You need ${UNITS[type]?.cost} credits`,
      cooldown: about.ability ? `${c.abilityName} is ready in ${plural(Math.ceil(m.me.abilityCd), 'second')}` : 'Wait a moment',
      limit: `You cannot buy more while you have ${type === 'harvester' ? RULES.harvester.max + ' harvesters' : RULES.unitCap + ' units'}`,
      space: 'There is no room beside your base',
      'cannot-hit': `The ${UNITS[type]?.name} cannot hit ${target ? CLASS_NAME[UNITS[target.type].cls] : 'that'}`,
      key: `${c.abilityName} only works on a key`, cell: 'Tap a hex on the board', empty: 'You have no units',
    }[reason] || 'That is not possible now', 2);
    if (reason === 'credits') this.kick(this.credits, 'shake', 360);
    const node = about.ability ? this.ability : typeof u === 'string' ? (u === 'harvester' ? this.harv : this.cards.find((q) => q.type === u))?.n : reason === 'limit' ? this.allBtn : null;
    if (node) this.kick(node, 'shake', 360);
  }
  // Two names in one line need the short ones on a narrow screen.
  brief(type) { return this.size.w < 460 ? shortName(type) : UNITS[type].name; }
  mode() {
    const q = this.match.mode, w = this.instead;
    if (q) { this.unpoint(); this.msg = null; } // the question answers the tap that was just made
    // The tap may have taken the place of a unit that was waiting. The question has the line, so it says that too.
    this.ask = !q ? null : q.k === 'ability' ? AIM[this.match.commander.ability] : w?.unit === q.unit && w.at === this.t ? `Tap a place for the ${this.brief(q.unit)} instead of the ${this.brief(w.old)}` : `Tap where the ${UNITS[q.unit].name} should go`;
    this.drawLine();
  }

  // ---------- messages ----------
  // The board belongs to the player. There is one line, just under the top band where no key or base can be, and one
  // banner for hits. The coach speaks alone, and in the last ten seconds nothing but the launch is worth reading.
  // tone 'bad': something the enemy did.
  // toast: an answer to what the player just did, shown at once.
  toast(text, secs = 2.2, tone = '') {
    if (this.over || this.hush || this.coached || !this.moment.hidden) return;
    if (this.t - (this.said.get(text) ?? -99) < 5) return;
    this.said.set(text, this.t);
    this.msg = { text, tone, at: this.t }; this.drawLine();
    this.cancel(this.msgTimer);
    this.msgTimer = this.later(secs * 1000, () => { this.msg = null; this.drawLine(); });
  }
  // news: something that happened by itself. It gives the message before it time to be read; only the latest one waits.
  news(...m) {
    const wait = this.msg ? this.msg.at + READ - this.t : 0;
    this.cancel(this.waiting);
    if (wait > 0) this.waiting = this.later(wait * 1000, () => this.news(...m)); else this.toast(...m);
  }
  // The line shows the latest message, or else what the armed control is waiting for.
  drawLine() {
    const quiet = this.over || this.hush || this.coached || !this.moment.hidden, m = quiet ? null : this.msg || (this.tag.hidden && this.ask ? { text: this.ask, tone: '' } : null), n = this.line;
    this.put('line', m ? `${m.tone}|${m.text}` : '', (v) => {
      n.classList.toggle('on', !!v);
      this.cancel(this.wipe);
      if (!v) { this.wipe = this.later(220, () => { n.textContent = ''; n.className = 'h-line'; }); return; }
      n.className = `h-line toast on ${m.tone}`; n.textContent = m.text;
      this.placeLine();
    });
  }
  placeLine() {
    const n = this.line; if (!n.firstChild) return;
    const { w: W } = this.size, hp = this.rest(this.bases[0].hp), y = this.edge.top + n.offsetTop;
    n.classList.remove('tight'); n.style.left = '0';
    if (n.scrollWidth > n.clientWidth || n.offsetWidth > this.lineRoom(y, n.offsetHeight)) n.classList.add('tight');
    const w = n.offsetWidth;
    n.style.left = Math.round(this.upright ? (W - w) / 2 : this.slot(w, n.offsetHeight, y, (hp.x0 + hp.x1) / 2)) + 'px';
  }
  lineRoom(y, h) { const W = this.size.w - 12; return this.upright ? W : Math.min(W, ...this.landmarks().filter((r) => r.y0 < y + h && r.y1 > y).map((r) => r.x0 - 12)); }
  // Screen boxes of everything on the board a message must not hide.
  landmarks() {
    const v = this.match.view, map = this.match.sim.map;
    if (!v?.arena) return [];
    const a = v.project(0), b = v.project(1), r = Math.hypot(a.x - b.x, a.y - b.y) / 2;
    const box = (c, up, kind) => { const p = v.project(c); return { x0: p.x - r * 1.05, x1: p.x + r * 1.05, y0: p.y - r * up, y1: p.y + r * 0.95, x: p.x, y: p.y, cell: c, kind }; };
    return [...map.keys.map((c) => box(c, 1.1, 'key')), box(map.bases[0], 2, 'home'), box(map.bases[1], 2, 'foe'), box(map.silo, 1.1, 'silo')];
  }
  // The x nearest to `mid` where a box of w by h at height y hides no landmark.
  slot(w, h, y, mid) {
    const near = this.landmarks().filter((r) => r.y0 < y + h && r.y1 > y), top = this.size.w - 8 - w;
    let best = 8, bs = Infinity;
    for (const c of [mid - w / 2, ...near.flatMap((r) => [r.x0 - 6 - w, r.x1 + 6])]) {
      const x = clamp(c, 8, Math.max(8, top));
      let cost = Math.abs(x + w / 2 - mid);
      for (const r of near) cost += overlap(r, { x0: x, x1: x + w, y0: y, y1: y + h });
      if (cost < bs) { bs = cost; best = x; }
    }
    return best;
  }
  // A big moment in one line, gone in a few seconds. It sits right above the cards, so the hit stays in view. Only
  // upright does a hit on our own base, which is down there, go to the top.
  say(text, tone, secs) {
    if (this.over) return;
    const n = this.moment;
    n.className = 'h-moment ' + tone; n.hidden = false; n.textContent = text; this.strip();
    const w = n.offsetWidth, h = n.offsetHeight, W = this.size.w, top = this.edge.top + 8, L = this.landmarks(),
      low = this.deckTop - h - 8 - (this.info.hidden ? 0 : this.info.offsetHeight + 8); // above a tip that is being read
    const at = (y) => { const x = this.upright ? (W - w) / 2 : this.slot(w, h, y, W / 2), b = { x0: x, x1: x + w, y0: y, y1: y + h }; return { x, y, hides: L.reduce((q, l) => q + overlap(l, b), 0) }; };
    let p = at(this.upright && tone !== 'ours' ? top : low);
    if (!this.upright && p.hides) { const q = at(top); if (q.hides < p.hides) p = q; } // a map with keys along the bottom edge
    n.style.top = Math.round(p.y) + 'px'; n.style.left = Math.round(p.x) + 'px';
    this.msg = null; this.drawLine();
    this.kick(n, 'in', 200);
    this.cancel(this.sayTimer);
    this.sayTimer = this.later(secs * 1000, () => { n.classList.add('out'); this.sayTimer = this.later(260, () => { n.hidden = true; this.strip(); this.drawLine(); }); });
  }
  // A small label that rises from a hex on the board.
  pop(cell, text, unitId) {
    const p = (unitId && this.match.view?.projectUnit?.(unitId)) || this.match.view?.project?.(cell);
    if (p) this.popAt(p.x, Math.max(this.edge.top + 30, p.y - 26), text);
  }
  popAt(x, y, text) {
    if (document.hidden || this.over) return;
    const pool = (this.pops ||= []);
    let n = pool.find((q) => !q.busy);
    if (!n) { if (pool.length >= 8) return; n = { node: el('div', 'h-pop', '<div></div>') }; pool.push(n); this.float.append(n.node); }
    const label = n.node.firstChild;
    n.busy = true; n.node.hidden = false; label.textContent = text;
    const half = label.offsetWidth / 2 + 6;
    n.node.style.transform = `translate(${Math.round(clamp(x, half, this.size.w - half))}px,${Math.round(y)}px)`;
    this.later(950, () => { n.busy = false; n.node.hidden = true; });
  }
  ending(over) {
    this.coach(null); this.showInfo(null); this.unpoint();
    this.over = true; this.moment.hidden = true; this.msg = this.ask = null; this.drawLine();
    for (const k of this.keys) { k.bad = -1; this.flag(k.n, 'alarm', false); }
    for (const p of this.pops || []) p.node.hidden = true;
    const won = over.winner === 0;
    this.root.classList.remove('arrive'); this.root.classList.add('ending');
    this.root.append(el('div', 'h-layer h-final' + (won && this.upright ? ' low' : ''), `<b class="h-moment ${won ? 'ours' : 'theirs'}">${won ? 'The enemy base is destroyed' : 'Your base is destroyed'}</b>`));
  }

  // ---------- drag visuals, driven by Input ----------
  lasso(b) {
    const n = this.lassoBox;
    n.hidden = !b;
    if (b) { n.style.transform = `translate(${Math.min(b.x0, b.x1)}px,${Math.min(b.y0, b.y1)}px)`; n.style.width = Math.abs(b.x1 - b.x0) + 'px'; n.style.height = Math.abs(b.y1 - b.y0) + 'px'; }
  }
  // A label riding above the finger that says what letting go will do.
  dragTag(d) {
    const n = this.tag;
    if (n.hidden !== !d) { n.hidden = !d; this.drawLine(); } // the label at the finger says it better than the line
    if (!d) return;
    this.put('tag', d.tone + '|' + d.text, () => { n.className = 'h-tag ' + d.tone; n.textContent = d.text; this.tagW = n.offsetWidth; });
    const half = (this.tagW || n.offsetWidth) / 2 + 6;
    n.style.transform = `translate(${Math.round(clamp(d.x, half, this.size.w - half))}px,${Math.round(Math.max(this.edge.top + 22, d.y - (d.lift || 58)))}px)`;
  }
  dragGhost(type, x, y, live) {
    const n = this.ghost;
    if (!type) { n.hidden = true; return; }
    n.hidden = false;
    this.put('ghost', type + !!this.portraits.get(type), () => { if (this.portraits.get(type)) n.firstChild.replaceChildren(copyOf(this.portraits.get(type))); else n.firstChild.innerHTML = icon(type === 'ability' ? 'cmd-' + this.match.me.commander : 'unit-' + type); });
    this.flag(n, 'live', live);
    n.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  }
  press(node, on) { node.classList.toggle('down', on); }

  // Hold a card to read what the unit is for.
  showInfo(type) {
    if (this.lesson) this.lesson(type);
    if (!type) { if (!this.info.hidden) { this.info.hidden = true; this.strip(); } return; }
    const c = this.match.commander, d = UNITS[type];
    if (!d) return this.tip(this.ability, `<b>${c.abilityName}</b><p>${c.blurb}</p>`);
    const no = d.dmg ? Object.keys(CLASS_NAME).filter((q) => !d.vs[q]) : [], card = type === 'harvester' ? this.harv : this.cards.find((q) => q.type === type), from = card.state === 'structure' && STRUCTURES[d.from];
    this.tip(card.n, `<b>${d.name}</b><p>${d.blurb}</p>${d.range ? `<p>Range ${plural(d.range, 'hex', 'hexes')}.${no.length ? ` Cannot hit ${both(no)}.` : ''}</p>` : ''}${from ? `<p>Costs ${d.cost} credits once you have ${from === STRUCTURES.airfield ? 'an' : 'a'} ${from.name}.</p>` : ''}`);
  }
  // Press the credits to read what they grow by, press again to close.
  toggleIncome() {
    if (!this.info.hidden && this.infoOn === this.credits) return this.showInfo(null);
    const m = this.match; m.audio?.ui('tap');
    this.tip(this.credits, `<p>+${m.sim.incomeRate(0).toFixed(1)} credits a second</p>`);
  }
  tip(node, html) {
    const n = this.info, r = this.rest(node);
    this.moment.hidden = true; // the player chose to read this
    this.infoOn = node; n.innerHTML = html; n.hidden = false; this.strip(); snug(n);
    const w = n.offsetWidth, x = clamp((r.x0 + r.x1 - w) / 2, 8, this.size.w - w - 8);
    n.style.transform = `translate(${Math.round(x)}px,${Math.round(this.deckTop - n.offsetHeight - 8)}px)`;
  }

  // ---------- coach ----------
  // {text, at, button, onButton}. The whole tip takes touches, so a tap on it never reaches the board; where there
  // is a button, a tap anywhere on the tip presses it.
  coach(c) {
    const last = this.coached;
    if (this.coached) { this.coachMark.hidden = this.coachBox.hidden = true; this.coached.node?.classList.remove('taught'); this.coached = null; }
    if (!c) return this.drawLine();
    this.unpoint();
    const [kind, arg] = String(c.at || 'none').split(':'), box = this.coachBox;
    const card = (t) => (t === 'harvester' ? this.harv : this.cards.find((q) => q.type === t))?.n;
    const node = { card: () => card(arg), clock: () => this.clock, keys: () => this.keyRow, credits: () => this.credits, harvester: () => this.harv.n, ability: () => this.ability }[kind]?.() || null;
    this.coached = { node, low: !!node && this.deck.contains(node), cell: kind === 'cell' ? +arg : -1, sig: null, last: last?.spot && last.cell >= 0 && `cell:${last.cell}` === c.at ? last.spot : null, press: c.button ? () => { this.match.audio?.ui('confirm'); this.haptic('tap'); this.onDismiss?.(); c.onButton?.(); } : null };
    box.innerHTML = `<p></p>${c.button ? '<button></button>' : ''}<i class="h-tip"></i>`;
    box.querySelector('p').textContent = c.text;
    if (c.button) box.querySelector('button').textContent = c.button;
    box.classList.remove('move'); box.classList.toggle('there', this.coached.cell >= 0);
    if (this.coached.low) node.classList.add('taught'); // the card it is about lights up until the lesson ends
    this.msg = null; this.drawLine();
    this.strip();
  }
  // The room above the cards has one owner: while a banner or a tip is up there, the lesson waits.
  strip() {
    if (!this.coached) return;
    const box = this.coachBox;
    box.hidden = !this.moment.hidden || !this.info.hidden;
    if (box.hidden) this.coachMark.hidden = true; else if (box.offsetWidth) { snug(box); this.placeCoach(true); }
  }
  // While it is true, a lesson could not be read.
  get loud() { return !this.moment.hidden; }
  coachTarget() {
    const c = this.coached;
    if (c.node) { const r = this.rest(c.node); return c.low ? r : { ...r, y1: this.edge.top }; } // the clock is pointed at from under the band
    if (c.cell < 0) return null;
    const p = this.match.view?.project?.(c.cell);
    return p && { x0: p.x - 30, y0: p.y - 34, x1: p.x + 30, y1: p.y + 26 };
  }
  // Put the tip near its target, but never over the target or the way a unit would be dragged there from our base.
  // Every spot is weighed, so this holds at any size the phone can be folded to.
  placeCoach(force) {
    if (this.coachBox.hidden) return;
    const c = this.coached, T = this.coachTarget(), box = this.coachBox, { w: W, h: H } = this.size, L = this.landmarks(), home = L.find((r) => r.kind === 'home');
    const sig = [T?.x0, T?.y0, home?.x, home?.y];
    if (!force && c.sig && sig.every((v, i) => Math.abs((v || 0) - (c.sig[i] || 0)) < 3)) return;
    c.sig = box.offsetWidth ? sig : null; // not on screen while paused: try again once it is
    if (!c.sig) return;
    const w = box.offsetWidth, h = box.offsetHeight, mark = this.coachMark;
    const P = { x0: 8 + this.edge.left, x1: Math.max(8 + this.edge.left, W - 8 - this.edge.right - w), y0: this.edge.top + 10, y1: Math.max(this.edge.top + 10, this.deckTop - 10 - h) };
    const cx = T ? (T.x0 + T.x1) / 2 : W / 2, cy = T ? (T.y0 + T.y1) / 2 : P.y0;
    // Right beside a key it would seem to be about that key, so every other key wants more room.
    const keep = L.map((r) => { const g = c.cell >= 0 && r.kind === 'key' && r.cell !== c.cell ? 30 : 0; return { x0: r.x0 - g, x1: r.x1 + g, y0: r.y0 - g, y1: r.y1 + g, cost: { home: c.cell >= 0 ? 900 : 60, foe: 25, key: 150, silo: 60 }[r.kind] }; });
    for (const u of this.match.sim.s.units) { const p = this.match.view.projectUnit(u.id); if (p) keep.push({ x0: p.x - 16, x1: p.x + 16, y0: p.y - 24, y1: p.y + 14, cost: 80 }); }
    if (c.cell >= 0) {
      keep.push({ x0: T.x0 - 6, x1: T.x1 + 6, y0: T.y0 - 42, y1: T.y1 + 6, cost: 900 }); // the marker stands above the hex
      if (home) for (let i = 1; i < 8; i++) { const x = home.x + ((cx - home.x) * i) / 8, y = home.y + ((cy - home.y) * i) / 8; keep.push({ x0: x - 24, x1: x + 24, y0: y - 24, y1: y + 24, cost: 500 }); }
    }
    const price = (x, y) => {
      const b = { x0: x, x1: x + w, y0: y, y1: y + h };
      let n = Math.hypot(x + w / 2 - cx, y + h / 2 - cy) / 8 + (c.last ? Math.hypot(x - c.last.x, y - c.last.y) / 4 : 0); // the next word about the same hex stands where the last one did
      for (const r of keep) { const o = overlap(r, b); if (o) n += r.cost * (0.3 + (0.7 * o) / ((r.x1 - r.x0) * (r.y1 - r.y0))); }
      return n;
    };
    const steps = (a, b, more) => { const l = more.map((v) => clamp(v, a, b)); for (let v = a; v < b; v += 10) l.push(v); l.push(b); return l; };
    let best = null, bs = Infinity;
    // What is about a control sits right against it, or against the top band.
    const ys = c.node ? [c.low ? Math.max(P.y0, T.y0 - 12 - h) : P.y0] : steps(P.y0, P.y1, T ? [T.y0 - 20 - h, T.y0 - 46 - h, T.y1 + 20, cy - h / 2] : []), xs = c.node ? steps(Math.max(P.x0, cx - w + 26), Math.min(P.x1, cx - 26), [cx - w / 2]) : steps(P.x0, P.x1, [cx - w / 2]);
    for (const y of ys) for (const x of xs) { const n = price(x, y); if (n < bs) { bs = n; best = { x, y }; } }
    // Stay put unless moving is clearly better: the camera breathes a little and the tip must not twitch with it.
    if (!force && c.spot && c.spot.x <= P.x1 && c.spot.y <= P.y1 && price(c.spot.x, c.spot.y) < bs + 20) best = c.spot;
    else box.classList.toggle('move', !force && !!c.spot);
    c.spot = best;
    const x = Math.round(best.x), y = Math.round(best.y);
    box.style.transform = `translate(${x}px,${y}px)`;
    // Next to its target the tip points at it. From further away a marker does, right on the hex.
    const tip = !T ? '' : y + h <= T.y0 && T.y0 - y - h < 34 && cx > x && cx < x + w ? 'down' : y >= T.y1 && y - T.y1 < 34 && cx > x && cx < x + w ? 'up' : x + w <= T.x0 && T.x0 - x - w < 34 && cy > y && cy < y + h ? 'right' : x >= T.x1 && x - T.x1 < 34 && cy > y && cy < y + h ? 'left' : '';
    box.dataset.tip = tip;
    const n = box.querySelector('.h-tip'), across = tip === 'up' || tip === 'down';
    n.style.transform = across ? `translateX(${Math.round(clamp(cx - x, 22, w - 22))}px)` : `translateY(${Math.round(clamp(cy - y, 22, h - 22))}px)`;
    mark.hidden = c.cell < 0 || !!tip;
    if (!mark.hidden) mark.style.transform = `translate(${Math.round(cx - 16)}px,${Math.round(T.y0 - 30)}px)`;
  }
  // The second mission brings cards nobody has introduced. Everything waits until one has been held, or waved away.
  teachHold() {
    const m = this.match, done = () => { this.lesson = null; m.rate = 1; if (this.coached?.hold) this.coach(null); };
    let read = false;
    m.rate = 0;
    this.lesson = (type) => { if (type) { read = true; if (this.coached?.hold) this.coach(null); } else if (read) done(); };
    m.on('command', () => this.lesson && done());
    this.coach({ text: 'Hold a card to see what it does.', at: 'card:' + (this.cards[1] || this.cards[0]).type, button: 'Got it', onButton: done });
    this.coached.hold = true;
  }

  destroy() {
    if (this.lesson) this.match.rate = 1;
    this.alive = false; this.lesson = null; this.unpoint(); this.onRelayout = this.onFrame = this.onDismiss = null;
    this.timers = [];
    this.root.replaceChildren(); this.root.classList.remove('ending', 'paused', 'arrive');
  }
}
