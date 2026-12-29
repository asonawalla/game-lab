// Rules and computer player, checked against a separate, deliberately naive version of the rules.  node tests/engine.test.mjs
import '../src/engine.js';
const I = globalThis.Isle, D = [[0,1],[0,-1],[1,0],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1]];
let ok = 0; const is = (c, msg) => { if (!c) { console.error('FAIL', msg); process.exit(1); } ok++; };
const same = (a, b) => a.length === b.length && [...a].sort((x, y) => x - y).join() === [...b].sort((x, y) => x - y).join();
let sd = 99; const rng = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff; };
const grid = p => { const g = Array(49).fill('~'); for (let i = 0; i < 49; i++) if (i < 28 ? (p.e[0] >>> i) & 1 : (p.e[1] >>> (i - 28)) & 1) g[i] = '.'; p.p[0].forEach(s => g[s] = 'A'); p.p[1].forEach(s => g[s] = 'B'); return g; };
const ray = (g, s) => { const o = [], r = s / 7 | 0, c = s % 7; for (const [a, b] of D) for (let k = 1; ; k++) { const y = r + a * k, x = c + b * k; if (y < 0 || x < 0 || y > 6 || x > 6 || g[y * 7 + x] !== '.') break; o.push(y * 7 + x); } return o; };
const near = (g, s) => { const r = s / 7 | 0, c = s % 7; return D.filter(([a, b]) => { const y = r + a, x = c + b; return y >= 0 && x >= 0 && y < 7 && x < 7 && g[y * 7 + x] === '.'; }).length; };

// stretches of land, animals standing on land like anything else. The flocks are apart when none that still has a free square holds animals of both, or when trying out every turn on it shows that they can never meet there
const lumps = g => { const seen = new Set(), all = []; for (let z = 0; z < 49; z++) if (g[z] !== '~' && !seen.has(z)) { const lump = [z], q = [z]; seen.add(z); while (q.length) { const s = q.pop(), r = s / 7 | 0, c = s % 7; for (const [a, b] of D) { const y = r + a, x = c + b, i = y * 7 + x; if (y >= 0 && x >= 0 && y < 7 && x < 7 && g[i] !== '~' && !seen.has(i)) { seen.add(i); lump.push(i); q.push(i); } } } all.push(lump); } return all; };
const mixed = g => lumps(g).map(l => g.map((c, i) => l.includes(i) ? c : '~')).filter(h => h.includes('A') && h.includes('B')), free = h => h.filter(c => c === '.').length;
// can one flock, on this stretch, ever use a square that the other one can use or has stood on? Either side may go at any time
const clash = h0 => { const use = [new Set(), new Set()], stood = [new Set(), new Set()], seen = new Set(), todo = [h0], meet = (a, b) => [...a].some(i => b.has(i)); while (todo.length) { const h = todo.pop(), k = h.join(''); if (seen.has(k)) continue; seen.add(k);
  h.forEach((c, f) => { const side = 'AB'.indexOf(c); if (side < 0) return; stood[side].add(f); for (const t of ray(h, f)) { const m = h.slice(); m[f] = '.'; m[t] = c; for (const s of ray(m, t)) { use[side].add(t).add(s); const n = m.slice(); n[s] = '~'; todo.push(n); } } }); } return meet(use[0], use[1]) || meet(use[0], stood[1]) || meet(use[1], stood[0]); };
const apart = p => !mixed(grid(p)).some(h => free(h) > 3 || free(h) && clash(h)), wedged = p => mixed(grid(p)).some(h => !free(h)), stepping = p => mixed(grid(p)).some(h => free(h));

// 1. whole random games: every legal move, sink, count and result agrees with the naive rules
let plies = 0, longest = 0, parted = 0, beaten = 0, locked = 0, last = 0;
for (let n = 0; n < 400; n++) {
  let p = I.start(n % 2), k = 0, was = false;
  is(p.t === n % 2, 'first side');
  for (;;) {
    const g = grid(p), mine = p.p[p.t], cut = I.cutOff(p); is(cut === apart(p), 'cut off'); is(cut || !was, 'once cut off, always cut off'); if (cut && !was) parted++; if (cut && wedged(p)) locked++; if (cut && stepping(p)) last++; was = cut;
    if (I.winner(p) < 0 && !I.canMove(p, 1 - p.t)) for (const f of mine) for (const t of I.moves(p, f)) { is(I.sinks(p, f, t).includes(f) && I.winner(I.play(p, { f, t, s: f })) === p.t, 'a rival with no free square is beaten at once by sinking the square just left'); beaten++; }
    for (const s of [...p.p[0], ...p.p[1]]) { is(same(I.moves(p, s), ray(g, s)), 'moves'); is(I.room(p, s) === near(g, s), 'room'); }
    is(I.empties(p) === 43 - k, 'one square lost per turn');
    const free = mine.filter(s => near(g, s)); is((I.winner(p) === -1) === free.length > 0, 'winner'); if (!free.length) { is(I.winner(p) === 1 - p.t, 'mover loses'); break; }
    const f = free[rng() * free.length | 0], ds = I.moves(p, f), t = ds[rng() * ds.length | 0], h = g.slice(); h[f] = '.'; h[t] = 'A';
    const ss = I.sinks(p, f, t); is(same(ss, ray(h, t)), 'sinks'); is(ss.length > 0, 'a square can always be sunk');
    const s = ss[rng() * ss.length | 0], before = JSON.stringify(p), q = I.play(p, { f, t, s });
    is(JSON.stringify(p) === before, 'play leaves the old position alone'); h[s] = '~'; const qg = grid(q);
    is(qg.every((c, i) => c === h[i] || (h[i] === 'A' || h[i] === 'B') && (c === 'A' || c === 'B')), 'board after a turn'); is(q.t === 1 - p.t, 'turn passes');
    p = q; k++; plies++;
  }
  longest = Math.max(longest, k); is(k <= 43, 'never more than 43 turns');
}
is(parted > 100 && beaten > 100 && locked > 100 && last > 60, `enough cut-offs (${parted}), beaten rivals (${beaten}), animals wedged together (${locked}) and some with a last step to go (${last})`);
// 2. illegal turns are refused
const p0 = I.start(0); for (const m of [{ f: 0, t: 1, s: 2 }, { f: 43, t: 43, s: 42 }, { f: 43, t: 1, s: 8 }, { f: 1, t: 8, s: 15 }]) { let threw = false; try { I.play(p0, m); } catch { threw = true; } is(threw, 'illegal turn refused'); }
// 3. the start is fair by symmetry: side 1 mirrors side 0 through the centre
is(same(p0.p[0].map(s => 48 - s), p0.p[1]), 'start is symmetric');
// 4. cut-off counting matches brute force on small private regions
function brute(p, side) { const g = grid(p); const go = (g, ps) => { let b = 0; for (let k = 0; k < 3; k++) for (const t of ray(g, ps[k])) { const h = g.slice(); h[ps[k]] = '.'; h[t] = 'A'; const q = ps.slice(); q[k] = t; for (const s of ray(h, t)) { const u = h.slice(); u[s] = '~'; b = Math.max(b, 1 + go(u, q)); } } return b; }; return go(g, p.p[side]); }
let solved = 0;
for (let n = 0; n < 4000 && solved < 60; n++) { let p = I.start(0); for (;;) { if (I.winner(p) !== -1) break; const v = I.verdict(p); if (v && Math.max(...v.left) <= 4 && I.empties(p) <= 9) { is(v.exact && brute(p, 0) === v.left[0] && brute(p, 1) === v.left[1], 'turns left'); solved++; break; }
  const fs = p.p[p.t].filter(s => I.room(p, s)), f = fs[rng() * fs.length | 0], ds = I.moves(p, f), t = ds[rng() * ds.length | 0], ss = I.sinks(p, f, t); p = I.play(p, { f, t, s: ss[rng() * ss.length | 0] }); } }
is(solved >= 30, 'enough cut-off positions tested: ' + solved);
// ... and once the flocks are cut off, playing on with the plans it counts ends exactly as it says, with every turn it promised
let played = 0, hasty = 0;
for (let n = 0; played < 60 && n < 400; n++) { let p = I.start(n % 2); while (I.winner(p) < 0 && !I.cutOff(p)) p = I.play(p, I.think(p, n % 3 ? 'medium' : 'easy', rng)); if (I.winner(p) >= 0) continue;
  const v = I.verdict(p, 20000); if (!v.exact) continue; for (const few of [1, 3, 10, 40]) { const h = I.verdict(p, few); is(h.left.every((n, k) => n <= v.left[k]), 'a count cut short promises no turn too many'); if (h.sure) is(h.win === v.win, 'when it is sure, it is right'); if (h.sure && !h.exact) hasty++; } const t = p.t, made = [0, 0]; while (I.winner(p) < 0) { made[p.t]++; p = I.play(p, I.think(p, 'expert', rng)); } is(I.winner(p) === v.win, 'ends as counted'); is(made[1 - v.win] === v.left[1 - v.win], 'the loser gets every turn it was promised'); is((v.left[t] > v.left[1 - t] ? t : 1 - t) === v.win, 'more turns left wins, and on a tie whoever is to move loses'); played++; }
is(played >= 60 && hasty > 20, `enough endings played out (${played}) and winners known before the count was done (${hasty})`);
// 5. every level only ever plays legal turns, takes a win when there is one, and is quick
const slow = {};
for (const lv of ['easy', 'medium', 'hard', 'expert']) { slow[lv] = 0; for (let n = 0; n < (lv === 'expert' ? 2 : 25); n++) { let p = I.start(n % 2); while (I.winner(p) === -1) { const t0 = performance.now(), m = I.think(p, lv, rng, { ms: 120 }); slow[lv] = Math.max(slow[lv], performance.now() - t0);
  const wins = p.p[p.t].flatMap(f => I.moves(p, f).flatMap(t => I.sinks(p, f, t).map(s => ({ f, t, s })))).filter(x => I.winner(I.play(p, x)) === p.t), q = I.play(p, m); if (wins.length) is(I.winner(q) === p.t, lv + ' takes the win'); p = q; } } }
// the first turn comes from a short list, turned round for the rams: the strongest for a hint, a mix for Expert itself
for (const side of [0, 1]) for (const [hint, want] of [[true, '43,15,31 43,8,9 47,12,11 47,19,31'], [false, '43,15,31 43,29,33 47,19,31 47,33,29']]) { const seen = new Set(); for (let n = 0; n < 60; n++) { const p = I.start(side), m = I.think(p, 'expert', rng, { hint }); I.play(p, m); seen.add([m.f, m.t, m.s].map(s => side ? 48 - s : s).join()); } is([...seen].sort().join(' ') === want, 'openings: ' + [...seen]); }
// 6. what the page asks for between turns: the half-made turn, land or water, and jobs sent to the worker (hints for a whole turn and for the sink only)
let asked = 0;
for (let n = 0; n < 60; n++) { let p = I.start(n % 2); for (let k = 0; I.winner(p) === -1; k++) {
  const f = p.p[p.t].filter(s => I.room(p, s))[0], ds = I.moves(p, f), t = ds[rng() * ds.length | 0], g = grid(p), h = I.step(p, f, t), before = JSON.stringify(p), ss = I.sinks(p, f, t);
  is(I.isLand && g.every((c, i) => I.isLand(p, i) === (c !== '~')), 'land or water'); is(h.p[p.t].includes(t) && !h.p[p.t].includes(f) && same(h.p[1 - p.t], p.p[1 - p.t]) && I.empties(h) === I.empties(p) && JSON.stringify(p) === before, 'half a turn');
  if (k % 9 === n % 9) { const a = JSON.parse(JSON.stringify(I.work({ kind: 'sink', pos: JSON.parse(before), f, t, ms: 25 }))); is(ss.includes(a.s), 'sink hint is legal'); const b = I.work({ kind: 'hint', pos: JSON.parse(before), level: 'expert', ms: 25 }); I.play(p, b); asked += 2; is(JSON.stringify(p) === before, 'a job leaves the position alone'); }
  p = I.play(p, { f, t, s: ss[rng() * ss.length | 0] }); } }
is(asked > 100, 'enough jobs asked');
console.log(`engine ok: ${ok} checks, ${plies} random turns, longest game ${longest}, ${solved} cut-off positions solved, ${played} endings played out, slowest reply ms`, Object.fromEntries(Object.entries(slow).map(([k, v]) => [k, Math.round(v)])));
