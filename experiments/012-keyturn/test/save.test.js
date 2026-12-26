// What the game remembers, when more than one tab, phone or browser rule has a say in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OPS, opConfig, recordOp } from '../game/src/meta/campaign.js';
import { nextOpponent, recordLadder } from '../game/src/meta/ladder.js';
import { newProfile, repair, merge, take } from '../game/src/meta/save.js';
import { Sim } from '../game/src/sim/sim.js';

const later = (ms = 1) => new Promise((r) => setTimeout(r, ms));
const disk = (box = {}) => ({ box, getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = String(v); }, removeItem: (k) => { delete box[k]; } });
let n = 0;
const tab = () => import(`../game/src/meta/save.js?tab=${++n}`); // every import is its own page
const win = (p, i, diff = 'veteran') => recordOp(p, OPS[i], diff, { won: true, time: 100, enemyMissiles: 0, lost: 0, harvestersLost: 0, keysTurned: 0, baseHp: 1, baseMax: 1 });
const rated = (p, won, id) => { const r = recordLadder(p, nextOpponent(p), { won, time: 50 }); Object.assign(p.ladder.history.at(-1), { id, d: r.delta }); return r; };
const medals = (p) => Object.keys(p.ops).filter((id) => p.ops[id].medals[0]).join(' ');

test('a second tab never overwrites what the first one earned', async () => {
  globalThis.localStorage = disk(); const A = await tab(), B = await tab(), a = A.loadProfile(), b = B.loadProfile();
  win(b, 0); win(b, 1); B.saveProfile(b); b.deck = ['runner', 'rocket', 'scorcher', 'dingo', 'bastion', 'wasp']; B.saveProfile(b);
  a.settings.calm = true; assert.ok(A.saveProfile(a), 'the caller hears that something came in');
  for (const p of [a, (await tab()).loadProfile()]) { assert.equal(medals(p), 'op1 op2'); assert.ok(p.settings.calm && p.units.includes('hailstorm')); assert.equal(p.deck[0], 'runner'); }
  assert.ok(B.syncProfile(b)); assert.ok(b.settings.calm); assert.ok(!B.syncProfile(b), 'nothing new the second time');
  b.settings.calm = false; assert.ok(!B.saveProfile(b)); A.syncProfile(a); assert.equal(a.settings.calm, false);
  delete globalThis.localStorage;
});
test('a rated loss survives a second tab, and counts once however it travels', async () => {
  globalThis.localStorage = disk(); const A = await tab(), B = await tab(), a = A.loadProfile(), b = B.loadProfile();
  rated(a, false, 101); A.saveProfile(a); const after = a.ladder.rating; assert.ok(after < 1000);
  B.saveProfile(b); assert.deepEqual([b.ladder.rating, b.ladder.games, b.ladder.losses], [after, 1, 1]);
  // Both finish a match before either hears from the other.
  const w = rated(a, true, 102).delta, l = rated(b, false, 103).delta; A.saveProfile(a); B.saveProfile(b); A.syncProfile(a);
  for (const p of [a, b]) { assert.deepEqual([p.ladder.games, p.ladder.wins, p.ladder.losses], [3, 1, 2]); assert.equal(p.ladder.rating, after + w + l); assert.deepEqual(p.ladder.history.map((h) => h.id).sort(), [101, 102, 103]); }
  assert.deepEqual(merge(a, b).ladder, merge(b, a).ladder); assert.equal(merge(merge(a, b), a).ladder.games, 3);
  delete globalThis.localStorage;
});
test('a long record is not played back twice once its start has scrolled off', () => {
  const a = newProfile(); for (let i = 1; i <= 12; i++) rated(a, i % 2 > 0, i); const old = repair(JSON.parse(JSON.stringify(a)));
  for (let i = 13; i <= 40; i++) rated(a, i % 3 > 0, i); a.updated = 5;
  assert.deepEqual(merge(old, a).ladder, repair(a).ladder); assert.deepEqual(merge(a, old).ladder, repair(a).ladder);
});
test('one match is played in one tab: picked up, ended or replaced elsewhere, the first tab can tell', async () => {
  globalThis.localStorage = disk(); const A = await tab(), B = await tab(), sim = new Sim(opConfig(OPS[1], 'veteran', newProfile(), 3)).serialize();
  const m = (id) => ({ sim, info: { id, mode: 'campaign', opId: 'op2', diff: 'veteran', rivalId: 'brandt' } });
  A.saveMatch(m(7)); assert.equal(A.matchTaken(7), ''); assert.equal(B.loadMatch().info.id, 7);
  B.saveMatch(m(7)); assert.equal(A.matchTaken(7), 'open'); assert.equal(B.matchTaken(7), '');
  B.clearMatch(); assert.equal(A.matchTaken(7), 'over'); assert.equal(A.loadMatch(), null);
  A.saveMatch(m(8)); assert.equal(A.matchTaken(8), ''); B.clearMatch(); B.saveMatch(m(9)); assert.equal(A.matchTaken(8), 'over');
  B.clearMatch(); assert.equal(A.matchTaken(8), 'over', 'a match replaced and then ended elsewhere stays lost for the tab that slept through it');
  delete globalThis.localStorage;
});
test('a save this build cannot play is dropped', async () => {
  globalThis.localStorage = disk(); const A = await tab(), sim = () => JSON.parse(new Sim(opConfig(OPS[1], 'veteran', newProfile(), 3)).serialize()), info = { id: 1, mode: 'campaign', opId: 'op2', diff: 'veteran', rivalId: 'brandt' };
  const put = (o = {}, fn = () => {}) => { const s = sim(); fn(s); A.saveMatch({ info: { ...info, ...o }, sim: s }); return A.loadMatch(); };
  assert.ok(put()); assert.ok(put({ mode: 'ladder', opp: { rating: 990, seed: 1, mapId: 'spine', rivalId: 'brandt' } }));
  for (const [o, fn] of [[{ opId: 'op99' }], [{ rivalId: 'zork' }], [{ diff: 'easy' }], [{ mode: 'ladder' }], [{ mode: 'ladder', opp: { rating: 1, mapId: 'x', rivalId: 'brandt' } }], [{}, (s) => { s.map = 'atlantis'; }], [{}, (s) => { s.units.push({ id: 1, type: 'mech' }); }], [{}, (s) => { s.sides[0].deck = ['mech']; }], [{}, (s) => { s.sides[1].commander = 'nobody'; }]]) assert.equal(put(o, fn), null, JSON.stringify(o) + fn);
  assert.deepEqual(repair({ ladder: { history: [null, 5, {}, { r: 'x' }, { r: 990, won: false }] } }).ladder.history, [{ r: 990, won: false }]);
  delete globalThis.localStorage;
});
test('a browser that will not store keeps the match until the page closes, and says so', async () => {
  const no = () => { throw new Error('denied'); }, full = { ...disk({ 'keyturn.match.v1': JSON.stringify({ info: { id: 5 }, sim: '{}' }) }) };
  for (const ls of [{ getItem: no, setItem: no, removeItem: no }, { ...full, setItem: no }]) {
    globalThis.localStorage = ls; const A = await tab(), p = A.loadProfile(); assert.equal(A.storageOk(), false);
    win(p, 0); A.saveProfile(p); assert.equal(A.syncProfile(p), false); assert.equal(medals(p), 'op1');
    A.saveMatch({ info: { id: 6, mode: 'campaign', opId: 'op2', diff: 'veteran', rivalId: 'brandt' }, sim: new Sim(opConfig(OPS[1], 'veteran', p, 3)).serialize() });
    assert.equal(A.loadMatch().info.id, 6); assert.equal(A.matchTaken(6), ''); A.clearMatch(); assert.equal(A.loadMatch(), null);
  }
  assert.equal(full.box['keyturn.match.v1'], undefined, 'an ended match cannot come back after a reload');
  globalThis.localStorage = disk(); const A = await tab(); A.loadProfile(); assert.ok(A.storageOk()); assert.deepEqual(localStorage.box, {});
  delete globalThis.localStorage;
});

// ---------- the cloud copy ----------
const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; };
// A stand-in for the page's store: one document, frozen answers, and a switch for everything that can go wrong.
const server = (doc) => {
  const S = { doc, cached: null, fail: false, sets: 0, busy: 0, most: 0, hold: null };
  S.claude = { use: async (name) => (name === 'user' ? { id: async () => 'u1' } : { collection: () => ({ doc: () => ({
    async get() { S.most = Math.max(S.most, ++S.busy); try { if (S.hold) await S.hold; await later(); if (S.fail) throw { code: 'unavailable' }; const v = S.cached || S.doc; return { exists: !!v, data: () => (v ? deepFreeze(structuredClone(v)) : undefined), metadata: { fromCache: !!S.cached } }; } finally { S.busy--; } },
    async set(v) { S.most = Math.max(S.most, ++S.busy); await later(); S.busy--; if (S.fail) throw { code: 'unavailable' }; S.doc = structuredClone(v); S.sets++; },
  }) }) }) };
  return S;
};
const rich = (o = {}) => { const p = newProfile(); for (let i = 0; i < 6; i++) win(p, i); return repair({ ...p, updated: 1000, commander: 'rook', deck: ['runner', 'marksman', 'rocket', 'aegis', 'hailstorm', 'kestrel'], settings: { ...p.settings, sfx: 0.2, calm: true }, ladder: { ...p.ladder, rating: 1420, best: 1450, games: 22, wins: 15, losses: 7 }, ...o }); };
const phone = async (S, stored) => { globalThis.localStorage = disk(stored ? { 'keyturn.profile.v1': JSON.stringify(stored) } : {}); globalThis.window = { claude: S.claude }; const M = await tab(), p = M.loadProfile(), box = globalThis.localStorage; return { M, p, news: 0, here() { globalThis.localStorage = box; }, link() { return M.attachCloud(p, () => { this.news++; }); } }; };

test('a stale start does not overwrite newer progress in the cloud', async () => {
  const old = repair({ updated: 500, ops: { op1: { medals: [1, 0, 0], best: 170, tries: 1 } }, units: ['runner'], ladder: { rating: 1040, games: 1 } }), S = server(rich()); S.cached = old;
  const d = await phone(S, old); await d.link(); d.p.settings.calm = true; d.M.saveProfile(d.p); await d.M.syncCloud();
  assert.equal(S.sets, 0, 'nothing is written over an answer from the cache'); S.cached = null; d.M.flushCloud(); await later(20);
  for (const p of [S.doc, d.p]) { assert.equal(medals(p), 'op1 op2 op3 op4 op5 op6'); assert.equal(p.ladder.rating, 1420); assert.equal(p.commander, 'rook'); assert.ok(p.settings.calm); }
  assert.equal(d.news, 1);
});
test('two phones: each keeps what the other earned, and each writes one thing at a time', async () => {
  const S = server(null), a = await phone(S), b = await phone(S); a.here(); await a.link(); b.here(); await b.link(); assert.equal(S.sets, 0, 'a new player is nothing to save');
  b.here(); win(b.p, 0); win(b.p, 1); rated(b.p, false, 11); b.M.saveProfile(b.p); await b.M.syncCloud();
  a.here(); a.p.settings.sfx = 0.4; a.M.saveProfile(a.p); rated(a.p, false, 12); a.M.saveProfile(a.p); a.M.syncCloud(); a.M.syncCloud(); a.M.syncCloud(); await later(40);
  assert.equal(medals(S.doc), 'op1 op2'); assert.equal(S.doc.settings.sfx, 0.4); assert.deepEqual([S.doc.ladder.games, S.doc.ladder.losses], [2, 2]); assert.equal(S.most, 1);
  const n0 = S.sets; await a.M.syncCloud(); assert.equal(S.sets, n0, 'nothing new, nothing written');
});
test('a wiped phone takes the cloud copy as its base, and keeps only what was changed since', async () => {
  const S = server(rich()); let go; S.hold = new Promise((r) => { go = r; }); const d = await phone(S), linked = d.link(); await later();
  d.p.difficulty = 'recruit'; d.M.saveProfile(d.p); go(); await linked;
  for (const p of [d.p, S.doc]) { assert.equal(p.difficulty, 'recruit'); assert.equal(p.commander, 'rook'); assert.equal(p.deck[0], 'runner'); assert.equal(p.settings.sfx, 0.2); assert.equal(medals(p), 'op1 op2 op3 op4 op5 op6'); }
  // The same when the cloud copy had been erased once: a win on the wiped phone is still a win.
  const T = server(rich({ reset: 900 })); T.hold = new Promise((r) => { go = r; }); const e = await phone(T), l2 = e.link(); await later(); win(e.p, 6); e.M.saveProfile(e.p); go(); await l2; assert.equal(medals(T.doc), 'op1 op2 op3 op4 op5 op6 op7');
});
test('erased stays erased, whenever the cloud answers', async () => {
  const erase = (d) => { Object.assign(d.p, newProfile(), { reset: Date.now() }); d.M.saveProfile(d.p); };
  const S = server(rich()); let go; S.hold = new Promise((r) => { go = r; }); const a = await phone(S, rich()), linked = a.link(); await later(); erase(a); go(); await linked;
  assert.equal(medals(a.p), ''); assert.equal(medals(S.doc), ''); assert.equal(S.doc.ladder.rating, 1000);
  const T = server(rich()), b = await phone(T, rich()); await b.link(); erase(b); b.M.flushCloud(); await later(20); assert.equal(medals(T.doc), '', 'sent at once when the page goes');
  const c = await phone(T, rich()); await c.link(); assert.equal(medals(c.p), '', 'and the other phone follows');
});
test('a cloud that is missing, refuses or never answers costs nothing', async () => {
  for (const use of [undefined, async () => null, async () => { throw new Error('no'); }]) { const d = await phone({ claude: use && { use } }, rich()); await d.link(); d.p.settings.sfx = 0; d.M.saveProfile(d.p); d.M.flushCloud(); assert.equal(JSON.parse(localStorage.box['keyturn.profile.v1']).settings.sfx, 0); }
  const S = server(rich()); S.fail = true; const d = await phone(S, rich()); await d.link(); win(d.p, 6); d.M.saveProfile(d.p); await d.M.syncCloud(); assert.equal(S.sets, 0); S.fail = false; d.M.flushCloud(); await later(20); assert.equal(S.doc.ops.op7.medals[0], 1);
  delete globalThis.window; delete globalThis.localStorage;
});
test('the warning about lost progress waits for the cloud, and goes by what the cloud says', async () => {
  const no = () => { throw new Error('denied'); }, shut = { getItem: no, setItem: no, removeItem: no };
  const visit = async (claude) => { globalThis.localStorage = shut; globalThis.window = { claude }; const M = await tab(), p = M.loadProfile(); let news = 0; return { M, p, link: () => M.attachCloud(p, () => news++), get news() { return news; } }; };
  const S = server(null), a = await visit(S.claude); assert.equal(a.M.progressOk(), false); let l = a.link(); assert.ok(a.M.progressOk(), 'not while it is being reached'); await l; assert.ok(a.M.progressOk()); assert.equal(a.M.storageOk(), false); assert.equal(a.news, 0);
  win(a.p, 0); a.M.saveProfile(a.p); assert.ok(a.M.progressOk(), 'not between a save and its trip'); await a.M.syncCloud(); assert.equal(medals(S.doc), 'op1'); assert.ok(a.M.progressOk());
  S.fail = true; a.p.settings.sfx = 0; a.M.saveProfile(a.p); await a.M.syncCloud(); assert.equal(a.M.progressOk(), false); S.fail = false; await a.M.syncCloud(); assert.ok(a.M.progressOk());
  for (const claude of [{ use: async () => null }, { use: no }, { use: async () => { throw new Error('no'); } }]) { const d = await visit(claude); await d.link(); assert.equal(d.M.progressOk(), false); assert.equal(d.news, 1, 'the page is told, so that it can say so'); }
  const T = server(null); T.fail = true; const e = await visit(T.claude); await e.link(); assert.equal(e.M.progressOk(), false); assert.equal(e.news, 1);
  delete globalThis.window; delete globalThis.localStorage;
});
test('a phone whose clock was set back still has the last word on what was changed there', () => {
  const base = rich({ updated: 9e12 }), mine = repair({ ...base, difficulty: 'elite', updated: 9e12 + 1 }), theirs = repair({ ...base, commander: 'voss', updated: 9e12 + 2 }), out = take(base, mine, theirs);
  assert.equal(out.difficulty, 'elite'); assert.equal(out.commander, 'voss');
});
