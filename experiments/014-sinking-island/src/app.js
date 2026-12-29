/* Sinking Island: the page. Isle knows the rules and plays the computer's side; Art draws; this file connects them to fingers. */
{
'use strict';
const I = Isle, N = 7, ALL = [...Array(49).keys()], $ = q => document.querySelector(q);
const C = i => i % N, R = i => i / N | 0, inside = (c, r) => c >= 0 && r >= 0 && c < N && r < N, nameOf = i => 'abcdefg'[C(i)] + (7 - R(i));
const still = matchMedia('(prefers-reduced-motion: reduce)');
const wait = ms => new Promise(r => setTimeout(r, still.matches ? Math.min(ms, 450) : ms));      // less motion is not less time: a turn still has to be followed
const LEVELS = { easy: ['Easy', 'Good for a first game.', 'calm'], medium: ['Medium', 'Makes some mistakes.', 'joy'], hard: ['Hard', 'Makes few mistakes.', 'wary'], expert: ['Expert', 'Plans several turns ahead.', 'fierce'] };
const NEXT = { easy: 'medium', medium: 'hard', hard: 'expert' };

/* ---------- state ---------- */
const S = { mode: 'cpu', level: 'easy', first: 0, across: false, sound: true, log: [], ms: 0, counted: false, score: {}, at: 0,   // these are saved
  pos: I.start(0), phase: 'wait', sel: -1, to: -1, peek: -1, note: '', hint: null, cut: null, back: -1, run: 0, mark: 0,
  base: 0, touched: false, heard: false };           // base: age of the last game this page and the store agreed on. Since then somebody has played here (touched) or switched the sound (heard)
const KEY = 'sinking-island-1', SAVED = ['mode', 'level', 'first', 'across', 'sound', 'log', 'ms', 'counted', 'score', 'at'];
const packed = () => JSON.parse(JSON.stringify(Object.fromEntries(SAVED.map(k => [k, S[k]]))));
// A game is as old as the last thing somebody did in it (played): at least a second later than all before, whatever this device's clock says. What the page does by itself, like the rams'
// reply, only adds a moment, so an old page never looks newer than what was played elsewhere since. How long a moment is left to chance: then two devices that answer the same turn agree on one answer
const save = played => { vault.acted ||= !!played; S.at = played ? Math.max(Date.now(), Math.max(S.at, vault.seen) + 1000) : S.at + 1 + Math.floor(Math.random() * 900); try { localStorage.setItem(KEY, JSON.stringify(packed())); } catch {} vault.soon(); };
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const human = side => S.mode === 'two' || side === 0;
const now = () => S.phase === 'sink' ? I.step(S.pos, S.sel, S.to) : S.pos;       // what is standing on the board right now
const tick = () => { const t = performance.now(); if (S.phase !== 'over') S.ms += Math.min(t - S.mark, 90000); S.mark = t; };
const tally = () => S.score[S.mode === 'two' ? 'two' : S.level] ||= [0, 0];      // games won by white and by black, for this level or for two players
document.addEventListener('visibilitychange', () => { if (document.hidden) { tick(); if (vault.acted) vault.write(true); } else { S.mark = performance.now(); vault.acted = false; vault.look(); } }); addEventListener('online', () => vault.look());

/* On claude.ai the browser may forget what a page keeps for itself, so the game also goes into the player's own private corner of the page's store. That also lets a page
   left open on one device follow a game played on another. Without the store, or while it cannot be reached, nothing changes: the copy in the browser is always kept too. */
const LASTING = /^(invalid_argument|quota_exceeded|revoked|not_granted|capability_|transform_error)/;      // the store's answers that no asking again will change
const later = n => Math.min(60000, 2500 * 2 ** n) * (1 + Math.random() / 4);                              // after anything else: ask again, less and less often
const vault = { doc: null, timer: 0, busy: false, due: false, misses: 0, unsure: 0, asks: 0, told: 0, sent: 0, seen: 0, mine: new Set(), acted: false,      // mine: the age of every copy this page has tried to store. told: the last question that needs no answer any more. acted: somebody has played here since the page was last taken out. Only then is it written without looking first, when the page is put away again
  soon(ms = 2500) { if (this.doc) { clearTimeout(this.timer); this.timer = setTimeout(() => this.look(), ms); } },      // long enough for the reply to go along with the turn
  again() { const ms = later(this.misses++); if (!this.timer) this.soon(ms); },                                         // unless somebody has played on: then it is asked soon anyway
  async look() {                                     // first what was played elsewhere in the meantime, in another tab or on another device, and only then this page's own
    clearTimeout(this.timer); this.timer = 0; const d = load(); if (begun && d.at > S.at) { S.heard = false; this.read(d, true); } if (!this.doc) return;
    let late = false; const n = ++this.asks, asked = Date.now(), slow = setTimeout(() => { late = true; this.again(); }, 8000);      // then it is asked once more, but a late answer still counts
    try {
      const s = await this.doc.get(), d = s.exists ? s.data() : null; if (n <= this.told || Date.now() - asked > 30000) throw 0;      // overtaken by a later answer or by a write, or the phone has slept in between: so it was back then
      if (!(s.metadata && s.metadata.fromCache)) { this.told = n; this.unsure = 0; if (d) this.read(d); this.sent = d ? d.at : 0; } else if (!this.acted || ++this.unsure < 3) throw 0;      // an old copy does not say what the store holds. After the third in a row, what was just played here goes out all the same
    } catch (e) { clearTimeout(slow); if (LASTING.test(e && e.code)) this.doc = null; else this.again(); return; }      // without an answer nothing is written over what may be there
    clearTimeout(slow); this.write(late);
  },
  async write(now) {                                 // one write at a time, always of the latest state. If somebody has played on just now, the next one will do, unless the page is being put away
    if (this.timer && !now) return; clearTimeout(this.timer); this.timer = 0; if (!this.doc || !S.at || S.at === this.sent) return; if (this.busy) { this.due = true; return; }
    this.busy = true; const at = S.at; this.mine.add(at);
    try { await this.doc.set(packed()); this.told = this.asks; this.sent = S.base = Math.max(S.base, at); this.misses = 0; if (S.at === at) S.touched = S.heard = false; }
    catch (e) { if (LASTING.test(e && e.code)) this.doc = null; else this.again(); }
    this.busy = false; if (this.due) { this.due = false; this.write(document.hidden); }
  },
  read(d, here) {                                    // the copy in which somebody has played last wins; of the results the longer record is kept. here: from another tab, which already knew this page's results
    this.seen = Math.max(this.seen, d.at || 0); if (d.at === S.at || d.at === S.base || this.mine.has(d.at)) return;      // this page's own words coming back, now or after a while, even if the store had said no
    // one quick round on a fresh island, played before the store has answered, does not cost the longer game it is still bringing
    const early = !this.doc && S.touched === 1 && S.log.length < 3 && Array.isArray(d.log) && d.log.length > S.log.length && !finished(d);
    if (d.at > S.at || early && d.at > S.base) {
      const own = S.touched && !here ? S.score : {}; S.touched = false;
      const game = () => `${S.first}|${S.log.map(t => [t.f, t.t, t.s])}`, was = game(), hand = { sel: S.sel, to: S.to, phase: S.phase }, mute = S.heard;      // turn by turn: the store hands the fields of a turn back in an order of its own
      take({ ...d, ...(finished(d) ? { log: [], first: 0, ms: 0, counted: false } : 0), ...(mute ? { sound: S.sound } : 0) }); this.sent = S.at;      // a game that was over is no game to come back to: a fresh one stands ready. What came from the store is not written back to it
      S.touched = this.longer(own); if (S.touched || mute || early) save();
      if (was === game()) { if (S.phase === 'pick' && (hand.phase === 'pick' || hand.phase === 'sink')) { Object.assign(S, hand); draw(); } } else if (S.log.length) { S.note = 'Picked up where you left off.'; drawPanel(); say(S.note); }
      return;
    }
    if (this.longer(results(d.score))) { save(); drawPanel(); }
  },
  longer(o) { let more = false; for (const [k, r] of Object.entries(o)) { const m = S.score[k] || [0, 0]; if (r[0] + r[1] > m[0] + m[1]) { S.score[k] = r; more = true; } } return more; },
  async open() {
    try {
      const c = window.claude; if (!c || typeof c.use !== 'function') return;
      const [db, user] = await Promise.all([c.use('db'), c.use('user')]), id = db && user && await user.id(); if (id) this.follow(db.doc(`data/users/${id}/save`), 0);
    } catch {}
  },
  follow(doc, n) {                                   // one listener for as long as the page is open. A copy from an earlier visit may come first; nothing is written before the store itself has answered
    let open = false; doc.onSnapshot(s => {
      const d = s.exists ? s.data() : null; if (d) this.read(d);
      if (open || s.metadata && s.metadata.fromCache) return; open = true; if (this.doc) return;      // only the first real answer opens the store. If it has refused a turn for good, no later one opens it again
      this.doc = doc; this.sent = d ? d.at : 0; if (S.at > this.sent) this.soon();
    }, e => { if (LASTING.test(e && e.code)) this.doc = null; else setTimeout(() => this.follow(doc, n + 1), later(n)); });
  } };

/* ---------- sound: small synthesised noises, pitched and loud enough for a phone speaker ---------- */
const sfx = (() => {
  let ac = null, out = null, hiss = null, touched = false, idle = 0, was = -1, then = 0;           // browsers only allow sound after a real tap, so nothing is even tried before one
  const rest = () => { clearTimeout(idle); if (ac) ac.suspend().catch(() => {}); };                  // an open sound channel costs power, and on an iPhone it may come back from another app dead
  const wake = () => {
    if (!S.sound || !touched) return null; clearTimeout(idle); idle = setTimeout(rest, 20000);
    try {
      if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createGain(); out.gain.value = .9; out.connect(ac.destination); hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      if (ac.state !== 'running') ac.resume().catch(() => {});
      else if (performance.now() - then > 400) { if (ac.currentTime === was) { const a = ac; a.suspend().then(() => a.resume()).catch(() => {}); } was = ac.currentTime; then = performance.now(); }      // it says it runs, but its clock stands still
    } catch { ac = null; }
    return ac;
  };
  for (const t of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(t, () => { touched = true; wake(); }, { passive: true, capture: true }); document.addEventListener('visibilitychange', () => { if (document.hidden) rest(); });
  const fade = (g, t, len, vol, rise) => { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + rise); g.gain.exponentialRampToValueAtTime(.0001, t + len); return g; };
  const tone = (f0, f1, len, vol, at = 0, type = 'sine') => { if (!wake()) return; const t = ac.currentTime + at, o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len); o.connect(fade(ac.createGain(), t, len, vol, .008)).connect(out); o.start(t); o.stop(t + len + .02); };
  const noise = (f0, f1, len, vol, at = 0, q = .8) => { if (!wake()) return; const t = ac.currentTime + at, b = ac.createBufferSource(), f = ac.createBiquadFilter(); b.buffer = hiss; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); b.connect(f).connect(fade(ac.createGain(), t, len, vol, .015)).connect(out); b.start(t, Math.random() * .4, len + .05); };
  const chime = (f, len, vol, at) => { tone(f, f * 1.002, len, vol, at, 'triangle'); tone(f * 2, f * 2.004, len * .6, vol * .35, at); };
  return { pick: () => tone(660, 930, .08, .3), back: () => tone(760, 500, .1, .28), no: () => { tone(330, 240, .13, .3, 0, 'triangle'); tone(660, 480, .1, .1); },
    steps: n => { for (let k = 0; k < n; k++) { tone(k % 2 ? 520 : 460, 230, .07, .4, k * .085, 'triangle'); noise(2400, 1200, .035, .3, k * .085); } },
    splash: () => { noise(3000, 1500, .07, .55, 0, 1.2); noise(2600, 1300, .06, .45, .12, 1.2); noise(1900, 420, .5, 1.1, .36); tone(480, 1000, .09, .2, .6); tone(600, 1300, .08, .16, .74); },
    win: () => [523, 659, 784, 1047].forEach((f, k) => chime(f, .34, .3, .15 + k * .12)), lose: () => [523, 440, 349].forEach((f, k) => chime(f, .4, .26, .15 + k * .18)) };
})();

/* ---------- the computer player lives in a worker, with the page itself as the fallback ---------- */
let brain = null, seq = 0; const asked = new Map();
function hire() {
  try {
    const url = URL.createObjectURL(new Blob([$('#engine').textContent + '\nonmessage=function(e){postMessage({id:e.data.id,turn:Isle.work(e.data.job)})};'], { type: 'text/javascript' }));
    brain = new Worker(url);
    brain.onmessage = e => { const f = asked.get(e.data.id); asked.delete(e.data.id); if (f) f(e.data.turn); };
    brain.onerror = e => { e.preventDefault(); fire(); };
  } catch { brain = null; }
}
function fire() { if (brain) brain.terminate(); brain = null; for (const [id, f] of asked) { asked.delete(id); f(null); } }
async function ask(job) {
  let turn = null;
  if (brain) turn = await new Promise(done => { const id = ++seq; asked.set(id, done); brain.postMessage({ id, job }); setTimeout(() => { if (asked.has(id)) fire(); }, 5000); });
  if (!turn) { await wait(30); turn = I.work({ ...job, ms: 250 }); }
  return turn;
}

/* ---------- board: built once, then only what changed is redrawn ---------- */
const board = $('#board'), game = $('#game');
$('#defs').innerHTML = Art.symbols();
for (const v of [true, false]) for (const [k, url] of Object.entries(Art.beach(v))) game.style.setProperty(`--${k}-${v ? 'v' : 'h'}`, url);
game.style.setProperty('--speck', Art.speck);
const cell = (i, cls, inner = '', tag = 'div') => `<${tag} class="cell ${cls}" data-i="${i}" style="--c:${C(i)};--r:${R(i)}">${inner}</${tag}>`;
board.innerHTML = Art.sea
  + `<div class="layer">${['shade', 'foam'].map(k => ALL.map(i => cell(i, k)).join('')).join('')}${ALL.map(i => cell(i, 'ghost', Art.ghost)).join('')}<div class="cell rings" hidden>${Art.splash}</div></div>`
  + `<div class="layer">${ALL.map(i => cell(i, 'tile' + ((C(i) + R(i)) % 2 ? ' alt' : ''))).join('')}</div>`
  + `<div class="layer"><div class="cell trail" hidden></div>${ALL.map(i => cell(i, 'mark')).join('')}</div>`
  + `<div class="layer">${[0, 1].map(s => [0, 1, 2].map(k => `<div class="cell man" data-side="${s}" data-k="${k}"><i></i></div>`).join('')).join('')}</div>`
  + `<div class="layer fx"></div>`
  + `<div class="layer">${ALL.map(i => `<button class="cell hit" data-i="${i}" tabindex="-1" style="--c:${C(i)};--r:${R(i)}"></button>`).join('')}<div class="cell aim" hidden>${Art.aim}</div>${'<div class="cell tip-n" hidden></div>'.repeat(3)}</div>`;
const by = k => [...board.querySelectorAll('.' + k)], shades = by('shade'), foams = by('foam'), tiles = by('tile'), marks = by('mark'), hits = by('hit'), fx = $('.fx'), trail = $('.trail'), rings = $('.rings'), aim = $('.aim'), tips = by('tip-n');
const men = [0, 1].map(s => [0, 1, 2].map(k => ({ el: board.querySelector(`.man[data-side="${s}"][data-k="${k}"]`), at: -1, dir: 'r', mood: '' })));
const manAt = i => men.flat().find(m => m.at === i);
const place = (el, i) => { el.style.setProperty('--c', C(i)); el.style.setProperty('--r', R(i)); };
const spot = (i, dx = 0, dy = 0) => `translate(${C(i) * 100 + dx}%,${R(i) * 100 + dy}%)`;
let land = Array(49).fill(false);
const isLand = (c, r) => inside(c, r) && land[r * N + c];

function shore(i) {                                  // one square's turf, cliff, foam and shadow, from what lies around it
  const c = C(i), r = R(i), w = land[i] ? Art.wake(c, r, isLand) : null;
  tiles[i].innerHTML = w ? Art.tile(c, r, isLand) : ''; shades[i].innerHTML = w ? w.shade : ''; foams[i].innerHTML = w ? w.foam : '';
}
const around = i => ALL.filter(j => Math.abs(C(j) - C(i)) < 2 && Math.abs(R(j) - R(i)) < 2);
function drawLand() {
  const want = ALL.map(i => I.isLand(S.pos, i)), dirty = new Set();
  want.forEach((v, i) => { if (v !== land[i]) around(i).forEach(j => dirty.add(j)); });
  land = want; dirty.forEach(shore);
}
function stopAll() { fx.textContent = ''; for (const a of board.getAnimations({ subtree: true })) if (!(window.CSSAnimation && a instanceof CSSAnimation)) a.cancel(); }

const lit = (side, i) => i === S.peek || S.sel >= 0 && side === S.pos.t && i === (S.phase === 'sink' ? S.to : S.sel);       // the animal in hand, or the rival being looked at
function drawMen() {
  const v = now(), over = S.phase === 'over', w = over ? I.winner(S.pos) : -1, last = over || S.peek >= 0 ? null : S.log[S.log.length - 1];
  men.forEach((flock, side) => flock.forEach((m, k) => {
    const i = v.p[side][k], n = I.room(v, i), mood = over && side === w ? 'joy' : Art.moodFor(n), tag = !over && n < 3;
    if (m.at !== i) { if (m.at < 0) m.dir = C(i) < 3 ? 'r' : C(i) > 3 ? 'l' : side ? 'r' : 'l'; m.at = i; place(m.el, i); m.el.style.setProperty('--z', R(i)); }
    const key = mood + m.dir + (tag ? n : ''); if (m.mood !== key) { m.mood = key; m.el.firstElementChild.innerHTML = Art.man(side, mood, m.dir, k) + (tag ? Art.tag(n, m.dir) : ''); }
    m.el.classList.toggle('picked', lit(side, i)); m.el.classList.toggle('last', !!last && side !== S.pos.t && i === last.t);
  }));
}
function drawMarks() {
  const v = now(), sink = S.phase === 'sink' ? I.sinks(S.pos, S.sel, S.to) : [], go = S.phase === 'pick' && S.sel >= 0 ? I.moves(S.pos, S.sel) : [], see = S.peek >= 0 ? I.moves(v, S.peek) : [];
  const from = S.peek >= 0 ? S.peek : S.phase === 'sink' ? S.to : S.sel, last = S.log[S.log.length - 1];
  tips.forEach((el, k) => {                          // a hint's numbers: on an animal they keep off its face, and 3 makes room for 1 when the hint sinks the square it leaves
    const i = S.hint ? S.hint.steps[k] : -1, m = i < 0 ? null : manAt(i); el.hidden = i < 0; if (i < 0) { el.textContent = ''; return; }
    place(el, i); el.style.setProperty('--i', k); el.classList.toggle('on-sheep', !!m); el.classList.toggle('left', !!m && m.dir === 'l'); el.classList.toggle('low', k === 2 && i === S.hint.steps[0]);
    if (!el.firstChild) el.innerHTML = Art.badge(k + 1);
  });
  ALL.forEach(i => {
    const m = marks[i], base = sink.includes(i) ? 'sink' : go.includes(i) ? 'go' : '', k = base + (see.includes(i) ? ' peek' : '');
    if (m.dataset.kind !== k) {
      m.dataset.kind = k; m.className = 'cell mark ' + k;
      m.style.setProperty('--i', from >= 0 ? Math.max(Math.abs(C(i) - C(from)), Math.abs(R(i) - R(from))) : 0);
      m.innerHTML = (base === 'go' ? Art.flower : base === 'sink' ? Art.crack((C(i) * 2 + R(i)) % 6) : '') + (k === base ? '' : base || S.hint && S.hint.steps.includes(i) ? Art.halo : Art.peek);
    }
    tiles[i].classList.toggle('sun', base === 'go'); tiles[i].classList.toggle('doomed', base === 'sink');
  });
  // the last turn stays on show: prints along the way it went, rings where the square went down
  const show = last && S.phase !== 'over';
  trail.hidden = !(show && S.phase !== 'sink' && !v.p.flat().includes(last.f)); rings.hidden = !show;
  if (!trail.hidden) { place(trail, last.f); const key = [last.f, last.t, last.s, S.log.length].join(); if (trail.dataset.key !== key) { trail.dataset.key = key; trail.innerHTML = Art.trail(C(last.f), R(last.f), C(last.t), R(last.t), C(last.s), R(last.s)); } }
  if (!rings.hidden) place(rings, last.s);
}
function drawHits() {
  const v = now(), mine = S.pos.t, legal = S.phase === 'sink' ? I.sinks(S.pos, S.sel, S.to) : S.phase === 'pick' && S.sel >= 0 ? I.moves(S.pos, S.sel) : [], see = S.peek >= 0 ? I.moves(v, S.peek) : [], who = ['white sheep', 'black ram'];
  hits.forEach((h, i) => {
    const side = v.p[0].includes(i) ? 0 : v.p[1].includes(i) ? 1 : -1, n = side >= 0 ? I.room(v, i) : 0;
    let t = nameOf(i) + ', ' + (side >= 0 ? `${who[side]}, ${n} free square${n === 1 ? '' : 's'}` : I.isLand(v, i) ? 'grass' : 'water');
    if (legal.includes(i)) t += S.phase === 'sink' ? ', sink this square' : ', move here'; else if (i === S.sel && S.phase === 'pick') t += ', selected';
    if (see.includes(i)) t += `, that ${BEAST[1 - mine][0]} can go here`;
    h.setAttribute('aria-label', t); h.classList.toggle('can', legal.includes(i) || side === mine && human(mine) && S.phase !== 'wait' && S.phase !== 'over' && n > 0);
  });
}

/* ---------- panel ---------- */
const icon = (el, k, label) => { el.innerHTML = Art.ic(k) + (label ? `<span>${label}</span>` : ''); };
icon($('#help'), 'help'); icon($('#undo'), 'undo', 'Undo'); icon($('#hint'), 'hint', 'Hint'); icon($('#skip'), 'skip', 'Skip to <br>the end'); icon($('#fresh'), 'fresh', 'New game');
$('#flocks').innerHTML = [1, 0].map(side => `<div class="flock ${side ? 'dark' : 'light'}" data-side="${side}"><h3></h3><div class="row">${'<div class="one"><div class="mini man"><i></i></div><span class="room"></span></div>'.repeat(3)}</div></div>`).join('');
const panels = [0, 1].map(side => { const el = $(`.flock[data-side="${side}"]`); return { el, h: el.querySelector('h3'), one: [...el.querySelectorAll('.one')] }; });
const FLOCK = ['White', 'Black'], BEAST = [['sheep', 'sheep'], ['ram', 'rams']], put = (el, t) => { if (el.textContent !== t) el.textContent = t; }, turns = n => `${n} turn${n === 1 ? '' : 's'}`;
const buttons = [...game.querySelectorAll('.bar button,.foot button')], shown = b => b.offsetParent !== null && getComputedStyle(b).visibility !== 'hidden';

function words() {                                   // headline, one line under it, and which sheep says it
  const t = S.pos.t, two = S.mode === 'two', w = I.winner(S.pos), us = BEAST[t], them = BEAST[1 - t];
  if (S.skipping) return ['Skipping ahead', 'Both flocks use up the land they have left.', +game.dataset.turn, 'calm'];
  if (S.phase === 'over' || w >= 0) return two ? [`${FLOCK[w]} wins`, `All three ${BEAST[1 - w][1]} are stuck.`, w, 'joy'] : w === 0 ? ['You win!', 'All three rams are stuck.', 0, 'joy'] : ['You lose', 'All your sheep are stuck.', 0, 'stuck'];
  if (S.phase === 'wait') return human(t) ? [two ? `${FLOCK[t]} to move` : 'Your move', '', t, 'wary'] : ['Their move', S.log.length ? 'The rams are thinking.' : 'The rams start this time.', 1, 'calm'];
  const free = S.peek < 0 ? 0 : I.room(now(), S.peek), look = S.peek < 0 ? '' : free ? `${free} free around it. It can go to the circles.` : `That ${them[0]} is stuck.`;
  if (S.phase === 'sink') return [two ? `${FLOCK[t]} to sink` : 'Now sink one', look || (S.hint ? 'Sink the square marked 3.' : 'Tap a square with an arrow.'), t, 'wary'];
  const head = two ? `${FLOCK[t]} to move` : 'Your move';
  if (S.hint && S.peek < 0) return [head, S.hint.steps[0] === S.hint.steps[2] ? 'Move 1 to 2, then sink 3, where it stood.' : 'Try this: move 1 to 2, then sink 3.', t, 'calm'];
  if (S.note || look) return [head, S.note || look, t, 'wary'];
  if (S.sel >= 0) return [head, 'Tap a flower to move there.', t, 'calm'];
  if (!I.canMove(S.pos, 1 - t)) return [head, S.cut ? `All ${them[1]} are stuck. Any turn wins now.` : `All ${them[1]} are stuck. Keep them stuck to win.`, t, 'joy'];
  if (S.cut && !S.cut.sure) return [head, 'Cut off! Make your land last.', t, 'wary'];
  if (S.cut) {
    const [a, b] = [S.cut.left[t], S.cut.left[1 - t]];
    return [head, a === b ? `Cut off! ${turns(a)} each${two ? `. ${FLOCK[t]} runs` : ', and you run'} out first.` : two ? `Cut off! White has ${turns(S.cut.left[0])} left, Black ${S.cut.left[1]}.` : `Cut off! You have ${turns(a)} left, they have ${b}.`, t, a > b ? 'calm' : 'worried'];
  }
  return [head, S.log.length < 2 ? `Tap a ${us[0]}. Trap all three ${them[1]} to win.` : `Tap a ${us[0]}.`, t, 'wary'];
}
function drawPanel() {
  const [h, p, side, mood] = words(), v = now(), who = $('#who'), key = side + mood, two = S.mode === 'two', held = document.activeElement, seen = buttons.map(shown);
  put($('#head'), h); put($('#line'), p); if (who.dataset.key !== key) { who.dataset.key = key; who.innerHTML = Art.portrait(side, mood); }
  game.dataset.phase = S.phase; game.dataset.won = +(S.phase === 'over' && (two || I.winner(S.pos) === 0)); if (!S.skipping) game.dataset.turn = S.phase === 'over' ? I.winner(S.pos) : S.pos.t; game.dataset.mode = S.mode; game.dataset.across = +(two && S.across);
  panels.forEach((q, side) => {
    const level = LEVELS[S.level][0], [long, short] = two ? [`${FLOCK[side]} flock`, FLOCK[side]] : side ? [`Computer, ${level.toLowerCase()}`, level] : ['You', 'You'];
    if (q.h.dataset.t !== long) { q.h.dataset.t = long; q.h.setAttribute('aria-label', long); q.h.innerHTML = `<span class="long">${long}</span><span class="short">${short}</span>`; }
    q.el.classList.toggle('on', S.phase !== 'over' && (S.skipping || side === S.pos.t));
    v.p[side].forEach((i, k) => {
      const n = I.room(v, i), key = Art.moodFor(n), el = q.one[k], man = el.firstElementChild, room = el.lastElementChild;
      if (el.dataset.key !== key) { el.dataset.key = key; man.firstElementChild.innerHTML = Art.man(side, key, 'r', k); }
      man.classList.toggle('picked', lit(side, i));
      if (el.dataset.n !== '' + n) { el.dataset.n = n; el.classList.toggle('low', n < 3); room.innerHTML = `<b${n === 6 ? ' class="six"' : ''}>${n}</b><i class="word" aria-hidden="true"> free</i><span class="sr"> free squares</span>`; }
    });
  });
  $('#undo').disabled = !(S.phase === 'sink' || S.sel >= 0 || S.peek >= 0 || S.hint || S.asking || S.log.some((_, k) => human((S.first + k) % 2)));
  const cut = !!S.cut && S.cut.sure && S.phase !== 'over', busy = !(S.phase === 'pick' || S.phase === 'sink'), hint = $('#hint');
  $('#skip').hidden = !cut; $('#skip').disabled = !!S.skipping || I.winner(S.pos) >= 0; game.dataset.cut = +cut;
  hint.hidden = cut || two; $('.tools').classList.toggle('two', two); $('.tools').classList.toggle('alone', two && !cut); hint.disabled = busy; hint.setAttribute('aria-disabled', busy || !!S.asking);
  icon($('#sound'), S.sound ? 'sound' : 'mute'); $('#sound').setAttribute('aria-pressed', S.sound);
  if (S.phase === 'over') {
    const s = Math.round(S.ms / 1000), r = tally(), w = I.winner(S.pos), n = S.log.filter((_, k) => human((S.first + k) % 2)).length;
    $('#stats').innerHTML = `<span><b>${n}</b> turn${n === 1 ? '' : 's'}</span><span><b>${s / 60 | 0}:${String(s % 60).padStart(2, '0')}</b> minutes</span>` + (two ? `<span><b>${r[0]} to ${r[1]}</b> White, Black</span>` : `<span><b>${r[0]} of ${r[0] + r[1]}</b> won on ${LEVELS[S.level][0].toLowerCase()}</span>`);
    const up = !two && w === 0 && NEXT[S.level]; put($('#change'), up ? `Next: ${LEVELS[up][0]}` : two ? 'New game' : 'Change level'); $('#change').dataset.up = up || '';
    const front = two ? w : 0, k = `${front}${w}`; if ($('#card').dataset.k !== k) { $('#card').dataset.k = k; $('#card').innerHTML = result(front, w); }
  }
  // a button that has only just appeared under a finger does not count yet, and the keyboard never loses its place when one goes
  buttons.forEach((b, k) => { if (begun && !seen[k] && shown(b)) b.since = performance.now(); });
  if (begun && buttons.includes(held) && (held.disabled || !shown(held))) (S.phase === 'over' ? $('#again') : hits[focus]).focus({ preventScroll: true });
}
function draw() { drawLand(); drawMen(); drawMarks(); drawHits(); drawPanel(); }
const say = t => { $('#live').textContent = t; };
const state = () => I.canMove(S.pos, 1 - S.pos.t) && !S.cut ? '' : ' ' + words()[1];        // worth saying aloud with whose turn it is

/* ---------- moving pictures ---------- */
/* Safari holds on to every animation that has ended, and to the picture it moved, until it is called off: 30 MB and more for each game. So it is called off at its end,
   or, if its last moment is meant to stay, once its picture is gone. */
const kept = new Map(), move = (el, frames, opt) => {
  for (const [a, e] of kept) if (!e.isConnected) { kept.delete(a); a.cancel(); }
  const a = el.animate(frames, opt); a.finished.then(() => { if (/forwards|both/.test(opt.fill)) kept.set(a, el); else a.cancel(); }, () => {}); return a;
};
async function walk(m, from, to, quick) {
  const dist = Math.max(Math.abs(C(to) - C(from)), Math.abs(R(to) - R(from))), ms = quick ? 150 * quick : 170 + dist * 75, dx = C(to) - C(from), side = +m.el.dataset.side;
  if (dx) m.dir = dx > 0 ? 'r' : 'l';
  m.at = to; m.mood = ''; m.el.firstElementChild.innerHTML = Art.man(side, 'wary', m.dir, +m.el.dataset.k); place(m.el, to); m.el.style.setProperty('--z', Math.max(R(from), R(to)));
  if (!quick) sfx.steps(dist); if (still.matches) return;
  const go = move(m.el, [{ transform: spot(from) }, { transform: spot(to) }], { duration: ms, easing: 'cubic-bezier(.35,.1,.35,1)' }), n = quick ? 1 : dist, hop = [];
  for (let k = 0; k < n; k++) hop.push({ transform: 'translateY(0)', offset: k / n, easing: 'ease-out' }, { transform: 'translateY(-15%)', offset: (k + .5) / n, easing: 'ease-in' }); hop.push({ transform: 'translateY(0)', offset: 1 });
  move(m.el.querySelector('.lift'), hop, { duration: ms });
  await go.finished.catch(() => {}); if (m.at === to) m.el.style.setProperty('--z', R(to));
}
const halt = m => { const was = getComputedStyle(m.el).transform; m.el.getAnimations({ subtree: true }).forEach(a => a.cancel()); return was; };   // stop where it is; says where that was
/* The square breaks off, shakes, tips and drops by the height of its cliff, then goes on down under the surface. A fixed line at the foot of the cliff hides
   what is already in the water, and its neighbours grow a shoreline of their own as soon as it breaks away. */
function drown(i, quick) {
  const t = tiles[i], c = C(i), r = R(i), w = Art.wake(c, r, () => false); if (!t.firstElementChild) return Promise.resolve();
  land[i] = false; around(i).forEach(j => { if (j !== i) shore(j); }); t.classList.remove('sun', 'doomed');
  if (!quick) sfx.splash();
  const clear = () => { t.classList.remove('going'); if (!land[i]) { t.innerHTML = ''; shades[i].innerHTML = ''; foams[i].innerHTML = ''; } };
  if (still.matches) { clear(); return Promise.resolve(); }
  const ms = quick ? 300 * quick : 900, dip = document.createElement('i'), block = document.createElement('i'), tip = (c * 3 + r * 5) % 2 ? 1 : -1; dip.className = 'dip'; block.innerHTML = Art.block(c, r, (c * 2 + r) % 6); dip.append(block);
  t.textContent = ''; t.append(dip); t.classList.add('going'); shades[i].innerHTML = w.shade; foams[i].innerHTML = w.foam;
  const at = (x, y, turn, offset, more) => ({ transform: `translate(${x}%,${y}%) rotate(${turn * tip}deg)`, opacity: 1, offset, ...more }), opt = { duration: ms, fill: 'forwards' };
  const a = move(block, [at(0, 0, 0, 0), at(-2.5, 0, -1.2, .06), at(2.5, .5, 1.2, .12), at(-2, 1, -1.5, .18), at(1.5, 1.5, 1.5, .24), at(0, 2, 2, .3, { easing: 'cubic-bezier(.6,0,.9,.6)' }), at(0, 28, 7, .52, { easing: 'ease-out' }), at(0, 34, 8, .72), at(0, 40, 8, 1, { opacity: 0 })], opt);
  move(block.querySelector('.wet'), [{ opacity: 0 }, { opacity: 0, offset: .46 }, { opacity: .72, offset: .58 }, { opacity: .9, offset: .8 }, { opacity: .9 }], opt);
  move(shades[i].firstElementChild, [{ opacity: 1 }, { opacity: 1, offset: .3 }, { opacity: 0, offset: .52 }, { opacity: 0 }], opt);
  move(foams[i].firstElementChild, [{ transform: 'none', opacity: 1 }, { transform: 'none', opacity: 1, offset: .48 }, { transform: 'scale(1.04)', opacity: 0, offset: .8 }, { transform: 'scale(1.04)', opacity: 0 }], opt);
  if (!quick) { spray(i); const my = S.run; setTimeout(() => { if (my === S.run) for (const m of men.flat()) if (Math.max(Math.abs(C(m.at) - c), Math.abs(R(m.at) - r)) === 1) flinch(m, Math.sign(C(m.at) - c)); }, 440); }
  return a.finished.then(clear, clear);
}
function spray(i) {
  const box = document.createElement('div'); box.className = 'cell'; place(box, i); fx.append(box);
  const ring = document.createElement('i'); ring.innerHTML = Art.splash; box.append(ring);
  move(ring, [{ transform: 'scale(.35)', opacity: 0 }, { transform: 'scale(.75)', opacity: 1, offset: .3 }, { transform: 'scale(1.3)', opacity: 0 }], { duration: 760, delay: 440, fill: 'both', easing: 'ease-out' });
  for (let k = 0; k < 11; k++) {
    const d = document.createElement('i'), a = Math.PI * (.06 + .88 * k / 10), far = 28 + (k * 9 % 31), up = 44 + (k * 53 % 46), x = -Math.cos(a) * far, size = 11 + (k * 29 % 12);
    d.style.cssText = `inset:auto;left:${50 - size / 2}%;top:58%;width:${size}%;height:${size}%`; d.innerHTML = Art.drop; box.append(d);
    move(d, [{ transform: 'translate(0,0) scale(.4)', opacity: 0 }, { transform: `translate(${x * 4}%,${-up * 7}%) scale(1)`, opacity: 1, offset: .42, easing: 'ease-in' }, { transform: `translate(${x * 7}%,${up * 1.5}%) scale(.6)`, opacity: 0 }], { duration: 560 + k * 22, delay: 430, fill: 'both', easing: 'ease-out' });
  }
  setTimeout(() => box.remove(), 1500);
}
const shake = (m, frames, opt) => { const l = m.el.querySelector('.lift'); if (l && !still.matches && !m.el.classList.contains('held')) move(l, frames, opt); };
const wobble = m => still.matches ? (m.el.classList.add('no'), setTimeout(() => m.el.classList.remove('no'), 350)) : shake(m, [{ transform: 'rotate(0)' }, { transform: 'rotate(-7deg)' }, { transform: 'rotate(6deg)' }, { transform: 'rotate(-3deg)' }, { transform: 'rotate(0)' }], { duration: 320 });
const flinch = (m, away) => shake(m, [{ transform: 'none', easing: 'ease-out' }, { transform: `translate(${away * 4}%,-12%) rotate(${away * 6}deg)`, offset: .4, easing: 'ease-in' }, { transform: 'none' }], { duration: 300, composite: 'add' });
function rise() {                                    // a new island comes up from the middle outwards, then the flocks drop in. Only for show: a tap counts from the first moment
  if (still.matches) return; move(shades[0].parentNode, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 160, fill: 'backwards' });
  ALL.forEach(i => { const o = { duration: 300, delay: 48 * Math.hypot(C(i) - 3, R(i) - 3), easing: 'ease-out', fill: 'backwards' };
    move(tiles[i], [{ translate: '0 34%', opacity: 0 }, { translate: '0 27%', opacity: 1, offset: .12 }, { translate: '0 -3%', opacity: 1, offset: .7 }, { translate: '0 0', opacity: 1 }], o);
    move(tiles[i].firstElementChild, [{ transform: 'scale(.5)' }, { transform: 'scale(1.04)', offset: .7 }, { transform: 'none' }], o); });
  men.flat().forEach((m, k) => { const o = { duration: 220, delay: 330 + 40 * (k % 3), easing: 'cubic-bezier(.3,1.3,.6,1)', fill: 'backwards' }; move(m.el, [{ opacity: 0 }, { opacity: 1 }], o); move(m.el.querySelector('.lift'), [{ transform: 'translateY(-60%)' }, { transform: 'none' }], o); });
}
function cheer(side, rain) {                         // the winners jump for joy and throw petals; a victory makes it rain more of them over the whole island
  if (still.matches) return;
  const d = side && S.mode === 'two' && S.across ? -1 : 1;      // a winner on the far side of the table sees it the right way up
  const boxAt = i => { const box = document.createElement('div'); box.className = 'cell'; place(box, i); fx.append(box); setTimeout(() => box.remove(), 5000); return box; };
  // sizes and ways are counted in hundredths of a square; each step of a way is [x, y, turn, scale, opacity, when]
  const petal = (box, j, size, x, y, way, duration, delay) => {
    const p = document.createElement('i'), k = 100 / size; p.style.cssText = `inset:auto;left:${50 + d * (x - 50) - size / 2}%;top:${d > 0 ? y : 100 - y - size}%;width:${size}%;height:${size}%`; p.innerHTML = Art.petal(j); box.append(p);
    move(p, way.map(([u, v, turn, grow, opacity, offset, easing = 'linear']) => ({ transform: `translate(${d * u * k}%,${d * v * k}%) rotate(${turn}deg) scale(${grow})`, opacity, offset, easing })), { duration, delay, fill: 'both' });
  };
  men[side].forEach((m, k) => {
    shake(m, [{ transform: 'translateY(0)', easing: 'ease-out' }, { transform: 'translateY(-26%)', easing: 'ease-in' }, { transform: 'translateY(0)' }], { duration: 430, delay: k * 90, iterations: 4 });
    const box = boxAt(m.at);
    for (let j = 0; j < 14; j++) {
      const a = Math.PI * (.06 + .88 * j / 13), far = 80 + (j * 47 % 90), x = -Math.cos(a) * far, up = 70 + (j * 61 % 80), turn = (j % 2 ? 1 : -1) * (260 + j * 23);
      petal(box, j + k, 26 + (j * 7 % 15), 50, 30, [[x * .16, -up * .3, 0, 0, 1, 0, 'ease-out'], [x * .6, -up, turn * .4, 1, 1, .32, 'ease-in'], [x, 40 + up * .3, turn, .9, 1, .88], [x, 52 + up * .3, turn, .7, 0, 1]], 1400 + j * 45, k * 70 + (j % 3) * 80);
    }
  });
  if (rain) for (let j = 0; j < 28; j++) {
    const sway = (j % 2 ? 1 : -1) * (30 + (j * 17 % 40)), turn = (j % 2 ? 1 : -1) * (300 + (j * 71 % 300)), size = 28 + (j * 11 % 16);
    petal(boxAt(d > 0 ? j * 3 % 7 : 48 - j * 3 % 7), j, size, 15 + (j * 29 % 70), -70, [[0, 0, 0, .9, 0, 0], [sway * .5, 60, turn * .1, 1, 1, .08, 'ease-in-out'], [sway, 380, turn * .5, 1, 1, .5, 'ease-in-out'], [0, 680, turn * .9, 1, 1, .9], [-sway * .3, 750, turn, .8, 0, 1]], 2000 + (j * 53 % 800), 200 + j * 55);
  }
}

/* ---------- a turn, step by step ---------- */
function choose(i) { spend(); S.sel = i; S.peek = -1; S.note = ''; if (S.hint && S.hint.steps[0] !== i) S.hint = null; sfx.pick(); draw(); const n = I.moves(S.pos, i).length; say(`${BEAST[S.pos.t][0]} on ${nameOf(i)} picked. ${n} square${n === 1 ? '' : 's'} to go to.`); }
function clear() { S.sel = S.to = S.peek = -1; S.note = ''; draw(); say('Nothing picked.'); }
function look(i) {                                   // where could that rival go? Whatever is in hand stays there. Tap it again, or anything else, and the circles are gone
  if (S.peek === i) return unlook(); S.note = ''; S.peek = i; spend(); sfx.pick(); draw();
  const n = I.moves(now(), i).length, who = `The ${BEAST[1 - S.pos.t][0]} on ${nameOf(i)}`; say(n ? `${who} can go to ${n} square${n === 1 ? '' : 's'}.` : `${who} is stuck.`);
}
function unlook() { S.peek = -1; S.note = ''; sfx.back(); draw(); say(S.phase === 'sink' ? 'Now sink a square.' : S.sel >= 0 ? `${BEAST[S.pos.t][0]} on ${nameOf(S.sel)} still picked.` : 'Nothing picked.'); }
function moveTo(t, dropped) {                        // the cracks show at once; nobody has to wait for the sheep to arrive
  const f = S.sel, m = manAt(f); spend(); S.to = t; S.phase = 'sink'; S.note = ''; S.peek = -1; if (S.hint && S.hint.steps[1] !== t) S.hint = null; if (S.hint) S.hint.steps = [-1, -1, S.hint.steps[2]];
  if (dropped) { m.dir = C(t) > C(f) ? 'r' : C(t) < C(f) ? 'l' : m.dir; m.mood = ''; sfx.steps(1); draw(); }
  else { const w = walk(m, f, t); drawMarks(); drawHits(); drawPanel(); m.el.classList.add('picked'); const my = S.run; w.then(() => { if (my === S.run && S.phase === 'sink' && m.at === t) drawMen(); }); }
  say(`Moved to ${nameOf(t)}. Now sink a square.`);
}
function takeBack() {
  const f = S.sel, m = manAt(S.to), was = halt(m); S.to = S.peek = -1; S.phase = 'pick'; S.hint = null; S.note = ''; sfx.back(); draw(); say('Move taken back. Choose again.');
  if (!still.matches) move(m.el, [{ transform: was }, { transform: spot(f) }], { duration: 160, easing: 'ease-out' });
}
function settle(turn, played) {                              // make a whole turn final
  spent.t = -1e9; tick(); S.log.push(turn); S.pos = I.play(S.pos, turn); S.sel = S.to = S.peek = -1; S.hint = null; S.note = ''; const w = I.winner(S.pos);
  if (w >= 0) { if (!S.counted) { S.counted = true; tally()[w]++; } } else if (S.cut || I.cutOff(S.pos)) S.cut = I.verdict(S.pos, 20000);
  save(played);
}
function sinkAt(s) {
  const turn = { f: S.sel, t: S.to, s }, m = manAt(S.to), side = S.pos.t; S.touched ||= 1; m.el.getAnimations({ subtree: true }).forEach(a => a.finish()); settle(turn, true); S.phase = 'wait';
  drown(s); next(S.mode === 'two' ? `${FLOCK[side]} sank ${nameOf(s)}.` : `You sank ${nameOf(s)}.`);
}
function next(news) {
  if (I.winner(S.pos) >= 0) return finish(news);
  if (!human(S.pos.t)) { say(news); return reply(); }
  S.phase = 'pick'; drawMen(); drawMarks(); drawHits(); drawPanel(); say(`${news} ${S.mode === 'two' ? FLOCK[S.pos.t] + ' to move.' : 'Your move.'}${state()}`);
}
async function reply() {
  const my = S.run; S.phase = 'wait'; drawMen(); drawMarks(); drawHits(); drawPanel();
  const [turn] = await Promise.all([ask({ pos: S.pos, level: S.level }), wait(820)]);
  if (my === S.run) await show(turn, my);
}
async function show(turn, my, quick) {               // play out a whole turn for the side to move. The board opens for the next one as soon as the headline says so
  const beast = BEAST[S.pos.t][0]; rings.hidden = trail.hidden = true;
  await walk(manAt(turn.f), turn.f, turn.t, quick); if (my !== S.run) return;
  await wait(quick ? 30 * quick : 300); if (my !== S.run) return;
  settle(turn); const gone = drown(turn.s, quick);
  if (quick) { drawMen(); drawMarks(); drawPanel(); await gone; } else next(`The ${beast} moved ${nameOf(turn.f)} to ${nameOf(turn.t)} and sank ${nameOf(turn.s)}.`);
}
async function finish(news = '', ms = 440) {         // as the last square hits the water, everything else comes at once
  const my = S.run, w = I.winner(S.pos); S.phase = 'wait'; S.skipping = false; drawMen(); drawMarks(); drawHits(); await wait(ms); if (my !== S.run) return;
  S.phase = 'over'; draw(); men[1 - w].forEach(wobble); cheer(w, S.mode === 'two' || w === 0); if (S.mode === 'cpu' && w === 1) sfx.lose(); else sfx.win(); say(`${news} ${$('#head').textContent.replace(/!?$/, '.')} ${$('#line').textContent}`);
}
async function skip() {
  if (!S.cut || S.skipping || I.winner(S.pos) >= 0) return; const my = ++S.run; stopAll(); S.touched = S.skipping = true; S.back = S.log.length; S.phase = 'wait'; S.sel = S.to = S.peek = -1; S.hint = null; S.note = ''; draw(); save(true); say('Skipping to the end.');
  for (let pace = 1; I.winner(S.pos) < 0; pace = Math.max(.3, pace * .9)) { await show(I.think(S.pos, 'expert'), my, pace); if (my !== S.run) return; }      // each turn a little faster than the one before
  finish('', 120);
}
function undo() {                                    // one step at a time: call off a hint, end a look, put down what is picked, put away a hint, take back half a turn, a whole round, or a whole skip
  spent.t = -1e9; if (S.asking) { S.asking = null; drawPanel(); return say('No hint.'); } if (S.peek >= 0) return unlook(); if (S.phase === 'sink') return takeBack(); if (S.sel >= 0) return clear(); if (S.hint) { S.hint = null; return clear(); } S.touched ||= 1;
  const mine = k => human((S.first + k) % 2); let k = S.log.length;
  if (S.back >= 0) { k = S.back; while (k && !mine(k)) k--; } else { while (k && !mine(k - 1)) k--; if (!k) return; k--; }
  const half = S.mode === 'two' && S.back < 0 && S.log[k];                     // two people get the last turn back at its sinking, so a slip costs one tap and nobody has to remember the whole turn
  tick(); S.run++; S.skipping = false; S.back = -1; stopAll(); if (S.counted) { S.counted = false; const r = tally(), w = I.winner(S.pos); if (r[w] > 0) r[w]--; }       // the result that stands is the one that counts
  S.log.length = k; S.pos = replay(S); S.sel = S.to = S.peek = -1; S.hint = null; S.note = ''; S.cut = I.cutOff(S.pos) ? I.verdict(S.pos, 20000) : null; S.phase = 'pick'; if (half) Object.assign(S, { sel: half.f, to: half.t, phase: 'sink' });
  sfx.back(); draw(); save(true); say(half ? `Sinking taken back. ${FLOCK[S.pos.t]} to sink.` : `Turn taken back. ${S.mode === 'two' ? FLOCK[S.pos.t] + ' to move.' : 'Your move.'}`);
}
async function hint() {
  if (S.asking || S.mode === 'two' || !(S.phase === 'pick' || S.phase === 'sink')) return;
  const my = S.run, half = S.phase === 'sink', key = () => [S.log.length, S.sel, S.to].join(), was = key(), me = S.asking = {}; S.peek = -1; S.note = ''; draw();
  const t = await ask(half ? { kind: 'sink', pos: S.pos, f: S.sel, t: S.to, ms: 600 } : { kind: 'hint', pos: S.pos, level: 'expert', ms: 600 }); if (S.asking !== me) return; S.asking = null;
  if (my !== S.run || was !== key() || press && press.moved) return drawPanel();      // too late: the player has already gone on
  S.peek = -1; if (!half) S.sel = -1; S.hint = { steps: half ? [-1, -1, t.s] : [t.f, t.t, t.s] }; sfx.pick(); draw(); say(half ? `Hint: sink ${nameOf(t.s)}.` : `Hint: move ${nameOf(t.f)} to ${nameOf(t.t)}, then sink ${nameOf(t.s)}.`);
}
function fresh(o = {}) {
  S.run++; S.touched = true; S.skipping = false; Object.assign(S, o); stopAll(); Object.assign(S, { log: [], ms: 0, counted: false, pos: I.start(S.first), sel: -1, to: -1, peek: -1, note: '', hint: null, cut: null, back: -1, mark: performance.now(), phase: 'pick' });
  men.flat().forEach(m => { m.at = -1; }); save(true); draw(); rise(); say(`New game. ${S.mode === 'two' ? FLOCK[S.first] + ' starts.' : S.first ? 'The rams start.' : 'You start.'}`); if (!human(S.pos.t)) reply();
}

/* ---------- touch: tap a sheep then a square, or drag it there. A press counts when the finger lifts, so it can still slide to the right square ---------- */
const mineAt = i => S.phase === 'pick' && S.pos.p[S.pos.t].includes(i), rivalAt = i => S.pos.p[1 - S.pos.t].includes(i);
const canGo = i => S.phase === 'pick' && S.sel >= 0 && I.moves(S.pos, S.sel).includes(i), canSink = i => S.phase === 'sink' && I.sinks(S.pos, S.sel, S.to).includes(i), legal = i => canGo(i) || canSink(i);
const gap = (i, u, v) => Math.hypot(Math.max(C(i) - u, 0, u - C(i) - 1), Math.max(R(i) - v, 0, v - R(i) - 1));
function squareAt(e, useful, held = -1) {            // a near miss counts as a hit on the closest square that would do something, and a square once held is let go only by a clear slide
  const b = board.getBoundingClientRect(), u = (e.clientX - b.left) / b.width * N, v = (e.clientY - b.top) / b.height * N, c = Math.floor(u), r = Math.floor(v), i = inside(c, r) ? r * N + c : -1;
  if (held >= 0 && useful(held) && gap(held, u, v) < .16) return held;
  if (i >= 0 && (useful(i) || manAt(i))) return i;    // a finger on an animal means that animal, never its neighbour
  let best = i, bd = .22; for (const j of ALL) if (useful(j)) { const d = gap(j, u, v); if (d < bd) { bd = d; best = j; } }
  return best;
}
function tap(i) {
  if (S.note) { S.note = ''; drawPanel(); }
  if (canSink(i)) return sinkAt(i);
  if (S.phase === 'sink') { if (i < 0) return; if (i === S.to) return S.peek >= 0 ? unlook() : takeBack(); if (rivalAt(i)) return look(i); if (S.peek >= 0) { S.peek = -1; draw(); } sfx.no(); wobble(manAt(S.to)); return; }
  if (S.phase !== 'pick') return;
  if (canGo(i)) return moveTo(i);
  if (mineAt(i)) {
    if (S.sel === i) return S.peek >= 0 ? unlook() : clear(); if (I.room(S.pos, i)) return choose(i);
    S.sel = S.peek = -1; S.hint = null; S.note = `That ${BEAST[S.pos.t][0]} is stuck. Pick another.`; sfx.no(); draw(); wobble(manAt(i)); return say(S.note);
  }
  if (rivalAt(i)) return look(i);
  if (S.sel >= 0 || S.peek >= 0) clear(); else if (S.hint && !S.hint.steps.includes(i)) { S.hint = null; clear(); }      // empty grass or the sea: let go of everything
}
let press = null, lifted = -1e9, finger = { x: 0, y: 0 }, spent = { t: -1e9 };
// The second tap of a double tap is the same tap: for a third of a second it does nothing on the spot where a sheep was just picked or moved, or anywhere after a dialog has closed
const spend = far => { spent = { t: performance.now(), ...finger, far: far || Math.min(24, board.clientWidth / N * .45) }; }, again = e => performance.now() - spent.t < 350 && Math.hypot(e.clientX - spent.x, e.clientY - spent.y) < spent.far;
addEventListener('resize', () => { spent.t = -1e9; });
const aimAt = i => { aim.hidden = i < 0; if (i >= 0) place(aim, i); };
$('.panel').addEventListener('click', () => { if (press && !press.grab) { press.dead = true; aimAt(-1); } }, true);      // the other hand has changed something: a finger still resting on the island no longer means anything
board.addEventListener('pointerdown', e => {
  if (e.button > 0 || press && press.moved) return;   // any finger may play, not only the first one on the glass, but none breaks into a drag
  const dead = again(e), i = squareAt(e, j => legal(j) || mineAt(j) && I.room(S.pos, j) > 0), grab = !dead && mineAt(i) && I.room(S.pos, i) > 0; if (!dead) finger = { x: e.clientX, y: e.clientY };
  press = { id: e.pointerId, dead, i, at: i, x: e.clientX, y: e.clientY, grab, redo: S.phase === 'sink' && i === S.to, was: S.sel === i, moved: false, legal: legal(i), m: grab ? manAt(i) : null };
  try { board.setPointerCapture(e.pointerId); } catch {} if (dead) return aimAt(-1);
  if (grab && !press.was) choose(i); aimAt(press.legal ? i : -1);
});
board.addEventListener('pointermove', e => {
  const p = press; if (!p || e.pointerId !== p.id) return; const off = Math.hypot(e.clientX - p.x, e.clientY - p.y) >= 9;
  if (p.redo) {                                      // dragging the sheep that has just moved takes that move back and carries straight on
    if (!off || S.phase !== 'sink') return; const k = board.clientWidth / N, d = S.to, f = S.sel;
    takeBack(); p.m = manAt(f); halt(p.m); Object.assign(p, { dead: false, redo: false, grab: true, was: false, i: f, x: p.x - (C(d) - C(f)) * k, y: p.y - (R(d) - R(f)) * k });
  } else if (off && !p.moved && (p.grab ? S.sel !== p.i : p.dead || !p.legal) && mineAt(p.i) && I.room(S.pos, p.i)) {        // it landed a moment too early, or a hint came in between, but a clear slide is no double tap: as soon as that sheep may be picked, it comes along
    if (S.sel !== p.i) choose(p.i); Object.assign(p, { dead: false, grab: true, was: false, m: manAt(p.i) });
  }
  if (p.dead) return;
  if (!p.grab) { p.at = squareAt(e, legal, p.at); aimAt(p.legal && legal(p.at) ? p.at : -1); return; }
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (!p.moved) { if (Math.hypot(dx, dy) < 9 || S.sel !== p.i || S.phase !== 'pick') return; p.moved = true; if (S.peek >= 0) { S.peek = -1; draw(); } p.at = -1; p.m.el.classList.add('held'); }
  p.m.el.style.transform = `translate(calc(${C(p.i) * 100}% + ${dx}px),calc(${R(p.i) * 100}% + ${dy}px))`;
  const o = squareAt(e, canGo, p.at); p.at = canGo(o) ? o : -1; aimAt(p.at);
});
function drop(p, e, ok) {                            // let go of a sheep
  if (!p.moved) { if (ok && p.was && S.sel === p.i) tap(p.i); return; }
  const el = p.m.el, was = getComputedStyle(el).transform; el.classList.remove('held'); el.style.transform = '';
  const to = ok && S.sel === p.i && canGo(p.at) ? p.at : -1; if (to >= 0) moveTo(to, true);
  if (!still.matches) move(el, [{ transform: was }, { transform: spot(p.m.at) }], { duration: to >= 0 ? 110 : 200, easing: 'ease-out' });
}
function lift(e, ok) {
  const p = press; lifted = e.timeStamp; if (!p || e.pointerId !== p.id) return; press = null; aimAt(-1); if (p.dead) return; finger = { x: e.clientX, y: e.clientY };
  if (p.grab) drop(p, e, ok); else if (ok && (p.legal ? legal(p.at) : p.at === p.i)) tap(p.at);      // a press that began on nothing useful cannot end up doing something elsewhere
}
board.addEventListener('pointerup', e => lift(e, true)); board.addEventListener('pointercancel', e => lift(e, false));
board.addEventListener('click', e => {               // keyboards and screen readers click without touching; a click that follows a touch is already dealt with
  if (e.timeStamp - lifted < 800) { lifted = -1e9; return; } const h = e.target.closest('.hit'); if (h) tap(+h.dataset.i);
});
board.addEventListener('contextmenu', e => e.preventDefault()); addEventListener('touchstart', () => {}, { passive: true });   // the second one makes :active work on iPhones
panels.forEach((q, side) => q.one.forEach((el, k) => el.addEventListener('click', e => { if (again(e) || S.phase !== 'pick' && S.phase !== 'sink') return; finger = { x: e.clientX, y: e.clientY }; tap(now().p[side][k]); })));     // the same animals in the panel answer too
let focus = 38; hits[focus].tabIndex = 0;
board.addEventListener('keydown', e => {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (e.key === 'Escape' && (S.phase === 'sink' || S.sel >= 0 || S.peek >= 0 || S.hint)) undo();
  if (!d) return; e.preventDefault(); const c = C(focus) + d[0], r = R(focus) + d[1]; if (!inside(c, r)) return; hits[focus].tabIndex = -1; focus = r * N + c; hits[focus].tabIndex = 0; hits[focus].focus();
});
board.addEventListener('focusin', e => { const h = e.target.closest('.hit'); if (h) { hits[focus].tabIndex = -1; focus = +h.dataset.i; h.tabIndex = 0; } });

/* ---------- buttons and dialogs ---------- */
// Browsers only click for the first finger on the glass. A thumb resting on the edge of a large phone would make every button deaf, so the clicks of the other fingers are made here
const within = el => el && (el.closest('button:not(.hit),label,.one') || (el.matches('dialog') ? el : null)), others = new Map();
addEventListener('pointerdown', e => { if (!e.isPrimary && e.button <= 0) others.set(e.pointerId, [within(e.target), e.timeStamp]); }, true);
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => {
  const [el, since] = others.get(e.pointerId) || []; others.delete(e.pointerId);
  if (el && t === 'pointerup' && e.timeStamp - since < 700 && within(document.elementFromPoint(e.clientX, e.clientY)) === el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY }));      // a hand that has rested there for longer taps nothing
}, true);
function on(q, f) {                                  // the second half of a double tap does not count, nor does a button that has only just appeared under the finger
  const b = $(q); b.addEventListener('click', e => { if (b.disabled || performance.now() - (b.since ?? -1e9) < 400) return; b.since = performance.now() - 60; finger = { x: e.clientX, y: e.clientY }; f(e); });
}
for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => document.documentElement.classList.toggle('touch', t === 'pointerdown'), true);      // the outline shows where the keyboard is. A finger knows
const dNew = $('#d-new'), dHelp = $('#d-help'), form = $('#f-new');
on('#undo', undo); on('#back', undo); on('#hint', hint); on('#skip', skip); on('#again', () => fresh({ first: 1 - S.first }));
on('#sound', () => { S.heard = true; S.sound = !S.sound; save(); drawPanel(); if (S.sound) sfx.pick(); });
$('#levels').insertAdjacentHTML('beforeend', Object.entries(LEVELS).map(([k, [n, , mood]]) => `<label><input type="radio" name="level" value="${k}" id="l-${k}"><span><i class="face">${Art.face(mood)}</i><b>${n}</b><small></small><em></em></span></label>`).join(''));
for (const [id, side] of [['#s-0', 0], ['#s-1', 1]]) $(id + '+span').insertAdjacentHTML('afterbegin', `<i class="face"><svg viewBox="4 8 92 84" aria-hidden="true">${Art.use(side, 'wary', 'r')}</svg></i>`);
const sync = () => { const two = form.elements.mode.value === 'two'; game.dataset.new = two ? 'two' : 'cpu'; put($('#s-0-t'), two ? 'White' : 'You'); put($('#s-1-t'), two ? 'Black' : 'Computer'); $('#tally').hidden = !(two && S.score.two); };
function openNew() {
  const f = form.elements; f.mode.value = S.mode; f.level.value = S.level; f.first.value = S.log.length ? 1 - S.first : S.first; f.seat.value = S.across ? 'across' : 'side'; f.tally.value = 'on'; if (S.score.two) put($('#tally-t'), `Score so far: White ${S.score.two[0]}, Black ${S.score.two[1]}`);
  for (const [k, [, note]] of Object.entries(LEVELS)) { const r = S.score[k], q = $(`#l-${k}+span`); put(q.querySelector('small'), note); put(q.querySelector('em'), r && r[0] + r[1] ? `You won ${r[0]} of ${r[0] + r[1]}` : ''); }
  sync(); dNew.showModal();
}
form.addEventListener('change', sync);
on('#fresh', openNew); on('#change', () => { const up = $('#change').dataset.up, f = form.elements; openNew(); if (up) { f.level.value = up; f.first.value = 0; } });      // the next level is a suggestion: two players and all the rest are in the same window
dNew.addEventListener('close', () => { if (dNew.returnValue !== 'go') return; dNew.returnValue = ''; const f = form.elements, mode = f.mode.value; if (mode === 'two' && f.tally.value === 'off') delete S.score.two; fresh({ mode, level: f.level.value, first: +f.first.value, across: f.seat.value === 'across' }); });
on('#help', () => { dHelp.showModal(); dHelp.scrollTop = 0; more(); });
const more = () => dHelp.classList.toggle('more', dHelp.scrollHeight - dHelp.clientHeight - dHelp.scrollTop > 12); dHelp.addEventListener('scroll', more, { passive: true }); addEventListener('resize', more);      // an arrow while there is more to read below, and a tap on it goes there
$('#d-help .acts').addEventListener('click', e => { if (e.target === e.currentTarget) dHelp.scrollBy({ top: dHelp.scrollHeight, behavior: still.matches ? 'auto' : 'smooth' }); });
for (const d of [dNew, dHelp]) {                     // a tap outside closes a dialog. The second half of the double tap that opened it does nothing, whatever has come up under the finger, and closing one never reaches the island below
  new MutationObserver(() => { if (d.open) spend(40); }).observe(d, { attributeFilter: ['open'] });
  d.addEventListener('click', e => { if (again(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  d.addEventListener('click', e => { if (e.target === d) d.close('no'); });
  for (const b of d.querySelectorAll('.acts button')) b.addEventListener('click', e => { e.preventDefault(); d.close(b.value); });      // not left to the form: a page inside another one may not be allowed to send any
  d.addEventListener('close', () => { spend(1e9); buttons.forEach(b => { b.since = performance.now(); }); });
}
// little islands with sheep on them, for the rules and for the result
function tableau(map, sheep, go = [], sink = [], top = 0) {
  const has = (c, r) => r >= 0 && r < map.length && map[r][c] === '.', at = (c, r, x, cls = '', css = '') => `<div class="cell ${cls}" style="--c:${c};--r:${r || top};${css}">${x}</div>`, inn = (l, c, r) => l.some(q => q[0] === c && q[1] === r); let a = '', b = '', t = '', m = '';
  map.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== '.') return; const w = Art.wake(c, r, has); a += at(c, r, w.shade); b += at(c, r, w.foam); t += at(c, r, Art.tile(c, r, has), `tile${(c + r) % 2 ? ' alt' : ''}${inn(go, c, r) ? ' sun' : ''}${inn(sink, c, r) ? ' doomed' : ''}`); if (inn(go, c, r)) m += at(c, r, Art.flower, 'mark'); if (inn(sink, c, r)) m += at(c, r, Art.crack(c + r), 'mark sink'); }));
  return `<div>${a}${b}${t}${m}${sheep.map(([c, r, s, mood, d, pick], k) => at(c, r, Art.man(s, mood, d, k % 3), `man ${mood}${pick ? ' picked' : ''}`, `--d:${-.21 * k}s`)).join('')}</div>`;
}
const scene = (id, ...o) => { $(id).innerHTML = tableau(...o); };
function result(front, w) {                          // whoever the headline is about stands in front
  const row = side => side === w ? ['~...~', [1, 2, 3], 'joy'] : ['.~.~.', [0, 2, 4], 'stuck'], [f, fc, fm] = row(front), [b, bc, bm] = row(1 - front);
  return tableau([b, '~~~~~', f], [...bc.map((c, k) => [c, 0, 1 - front, bm, k < 2 ? 'r' : 'l']), ...fc.map((c, k) => [c, 2, front, fm, k < 2 ? 'r' : 'l'])], [], [], .55);
}
scene('#scene-1', ['....', '....', '....'], [[0, 2, 0, 'calm', 'r', 1], [3, 1, 1, 'wary', 'l']], [[0, 1], [0, 0], [1, 1], [2, 0], [1, 2], [2, 2], [3, 2]]);
scene('#scene-2', ['....', '....', '....'], [[2, 2, 0, 'wary', 'r', 1], [3, 1, 1, 'wary', 'l']], [], [[0, 2], [1, 2], [3, 2], [2, 1], [2, 0], [1, 1], [0, 0]]);
scene('#scene-3', ['.~~.', '.~.~', '.~~.'], [[0, 1, 0, 'joy', 'r'], [3, 0, 1, 'stuck', 'l'], [2, 1, 1, 'stuck', 'l'], [3, 2, 1, 'stuck', 'l']]);

/* ---------- start, or pick up where it was left ---------- */
let begun = false;
const results = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, r]) => (k === 'two' || Object.hasOwn(LEVELS, k)) && Array.isArray(r) && r.length === 2 && r.every(n => Number.isInteger(n) && n >= 0)).map(([k, r]) => [k, [...r]]));
const replay = o => o.log.reduce((p, t) => I.play(p, t), I.start(o.first ? 1 : 0)), finished = o => { try { return I.winner(replay(o)) >= 0; } catch { return false; } };
function take(o) {                                   // a saved game, checked before it is believed
  for (const k of SAVED) if (o[k] !== undefined && o[k] !== null && typeof o[k] === typeof S[k]) S[k] = o[k];
  if (!Object.hasOwn(LEVELS, S.level)) S.level = 'easy'; if (S.mode !== 'two') S.mode = 'cpu'; S.first = S.first ? 1 : 0; S.score = results(S.score); S.log = Array.isArray(S.log) ? [...S.log] : []; S.base = S.at;
  try { S.pos = replay(S); } catch { S.log = []; S.ms = 0; S.counted = false; S.pos = I.start(S.first); }
  S.run++; stopAll(); Object.assign(S, { sel: -1, to: -1, peek: -1, note: '', hint: null, cut: null, back: -1, skipping: false, mark: performance.now() }); men.flat().forEach(m => { m.at = -1; });
  if (I.winner(S.pos) >= 0) S.phase = 'over'; else { S.cut = I.cutOff(S.pos) ? I.verdict(S.pos, 20000) : null; S.phase = human(S.pos.t) ? 'pick' : 'wait'; }
  draw(); if (S.phase === 'wait') reply();
}
function begin(d) { if (begun) return; hire(); take(d && Array.isArray(d.log) ? d : load()); begun = true; if (!S.log.length) rise(); vault.open(); }
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(packed);
if (hot && hot.ready) { hot.ready(begin); setTimeout(() => begin({}), 1500); } else begin(hot && hot.data || {});
}
