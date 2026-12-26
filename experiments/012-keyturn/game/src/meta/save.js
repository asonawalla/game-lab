// Player progress. Local storage first; when the page has a cloud store, progress is mirrored
// there too, because Safari may clear local data for sites that go unvisited.
// Another tab or another phone may have written since we last looked, so every write reads first and takes that in.
import { START_UNITS, START_COMMANDERS, OPS, RIVALS, DIFFICULTY, opById } from './campaign.js';
import { COMBAT_UNITS, COMMANDERS, UNITS } from '../sim/data.js';
import { MAPS } from '../sim/maps.js';

const KEY = 'keyturn.profile.v1', MATCH = 'keyturn.match.v1';
const copy = (v) => JSON.parse(JSON.stringify(v)), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// What the browser refuses to store stays in this page's memory, so a match can be picked up until the page closes.
const memo = new Map();
let refused = false;
const store = {
  raw(k) { if (memo.has(k)) return memo.get(k); try { return localStorage.getItem(k); } catch { return null; } },
  get(k) { try { return JSON.parse(store.raw(k)); } catch { return null; } },
  set(k, v) {
    const s = v == null ? null : JSON.stringify(v);
    try { if (s == null) localStorage.removeItem(k); else { localStorage.setItem(k, s); refused = false; } memo.delete(k); return true; } catch { memo.set(k, s); return false; }
  },
};
// False when this browser will forget everything once the page is closed.
export const storageOk = () => !refused && !memo.size;
// False when progress will be gone too, because no cloud copy has it. Nobody is alarmed while the cloud is still being reached.
export const progressOk = () => storageOk() || reaching || (!!cloud && !cloud.failed);
export const newProfile = () => ({
  v: 1, updated: 0, reset: 0, ops: {}, units: [...START_UNITS], commanders: [...START_COMMANDERS],
  deck: [...START_UNITS], commander: 'voss', difficulty: 'veteran',
  ladder: { rating: 1000, best: 1000, games: 0, wins: 0, losses: 0, streak: 0, seed: (Date.now() % 1e9) | 0, last: '', lastMap: '', history: [] },
  settings: { sfx: 0.8, music: 0.5, quality: 'auto', haptics: true, calm: false },
  seen: {},
});
// Accept anything that came from storage and return a valid profile.
export function repair(p) {
  const n = newProfile();
  if (!p || typeof p !== 'object') return n;
  const o = { ...n, ...p, updated: +p.updated || 0, reset: +p.reset || 0, ladder: { ...n.ladder, ...(p.ladder || {}) }, settings: { ...n.settings, ...(p.settings || {}) }, seen: { ...(p.seen || {}) }, ops: {} };
  for (const op of OPS) { const r = p.ops?.[op.id]; if (r) o.ops[op.id] = { medals: [0, 1, 2].map((i) => (r.medals?.[i] ? 1 : 0)), best: +r.best || 0, tries: +r.tries || 0, losses: +r.losses || 0 }; }
  o.units = [...new Set([...START_UNITS, ...(Array.isArray(p.units) ? p.units : [])])].filter((u) => COMBAT_UNITS.includes(u));
  o.commanders = [...new Set([...START_COMMANDERS, ...(Array.isArray(p.commanders) ? p.commanders : [])])].filter((c) => Object.hasOwn(COMMANDERS, c));
  o.deck = [...new Set(Array.isArray(p.deck) ? p.deck : [])].filter((u) => o.units.includes(u)).slice(0, 6);
  for (const u of o.units) if (o.deck.length < 6 && !o.deck.includes(u)) o.deck.push(u);
  if (!o.commanders.includes(o.commander)) o.commander = 'voss';
  if (!['recruit', 'veteran', 'elite'].includes(o.difficulty)) o.difficulty = 'veteran';
  for (const k of ['rating', 'best', 'games', 'wins', 'losses', 'streak', 'seed']) if (!Number.isFinite(o.ladder[k])) o.ladder[k] = n.ladder[k];
  o.ladder.history = (Array.isArray(o.ladder.history) ? o.ladder.history : []).filter((h) => Number.isFinite(h?.r)).slice(-20);
  return o;
}

// ---------- two copies of the same player's progress ----------
// Every rated match counts once, whichever copy saw it. The longer record stands, and the other's matches it has not
// seen are played back onto it. An entry's id is the moment that match began, so anything older than the start of a
// full record has only scrolled off it. Entries from before ids were kept cannot be told apart: the longer record wins.
function mergeLadder(old, cur) {
  const [o, L] = old.games > cur.games ? [cur, old] : [old, cur], out = { ...L, best: Math.max(L.best, o.best), history: [...L.history] };
  const from = (L.games > L.history.length && L.history[0]?.id) || 0;
  for (const h of o.history) {
    if (!h.id || h.id < from || L.history.some((k) => k.id === h.id)) continue;
    out.rating = Math.max(800, out.rating + (h.d || 0)); out.best = Math.max(out.best, out.rating); out.games++;
    if (h.won) { out.wins++; out.streak++; } else { out.losses++; out.streak = 0; }
    out.history.push({ ...h, r: out.rating }); out.last = o.last; out.lastMap = o.lastMap;
  }
  out.history = out.history.sort((x, y) => (x.id || 0) - (y.id || 0)).slice(-20); // oldest first, or a late arrival would hide what came after it
  return out;
}
// Keeps every unlock and medal, and the newer choices. When one copy was erased later, the other is from before that and goes.
export function merge(a, b) {
  a = repair(a); b = repair(b);
  if (a.reset !== b.reset) return a.reset > b.reset ? a : b;
  const [old, out] = a.updated <= b.updated ? [a, b] : [b, a];
  for (const id in old.ops) {
    const x = old.ops[id], y = (out.ops[id] ||= { medals: [0, 0, 0], best: 0, tries: 0, losses: 0 });
    y.medals = y.medals.map((m, i) => m || x.medals[i]);
    if (x.tries > y.tries) { y.tries = x.tries; y.losses = x.losses; }
    y.best = x.best && y.best ? Math.min(x.best, y.best) : x.best || y.best;
  }
  out.units = [...new Set([...out.units, ...old.units])]; out.commanders = [...new Set([...out.commanders, ...old.commanders])];
  out.seen = { ...old.seen, ...out.seen };
  out.ladder = mergeLadder(old.ladder, out.ladder);
  return repair(out);
}
// `mine` started from `base` and was changed here; `theirs` was written by someone else meanwhile. Choices made here
// stay, all others follow the newer copy, and progress is merged. A page that began with nothing has no past to defend.
export function take(base, mine, theirs) {
  if (!base.updated && mine.reset === base.reset) { base = { ...base, reset: theirs.reset || 0 }; mine = { ...mine, reset: base.reset }; }
  const next = merge(base, theirs), out = merge(mine, next), pick = (to, a, b, c) => { for (const k in to) to[k] = same(a[k], b[k]) ? c[k] : a[k]; return to; };
  if (mine.reset === next.reset) { Object.assign(out, pick({ deck: 0, commander: 0, difficulty: 0 }, mine, base, next)); pick(out.settings, mine.settings, base.settings, next.settings); }
  return repair(out);
}

// ---------- this browser ----------
let known = null, base = newProfile(); // the stored profile as this page last read or wrote it
export function loadProfile() {
  try { localStorage.setItem('keyturn.try', '1'); localStorage.removeItem('keyturn.try'); } catch { refused = true; }
  known = store.raw(KEY); return copy((base = repair(store.get(KEY))));
}
const gist = (p) => JSON.stringify({ ...repair(p), updated: 0 });
// True when it changed anything a player could see.
function bring(p, from, theirs) { const was = gist(p); Object.assign(p, take(from, p, theirs)); return gist(p) !== was; }
// Takes in what another tab has stored since we last looked.
export function syncProfile(p) {
  const raw = store.raw(KEY), theirs = raw && raw !== known && store.get(KEY); known = raw;
  if (!theirs) return false;
  const from = base; base = repair(theirs);
  return bring(p, from, base);
}
function keep(p) { memo.delete(KEY); const news = syncProfile(p); store.set(KEY, p); known = store.raw(KEY); base = copy(p); return news; }
// True when the stored copy had something new, which is now in `p` as well.
export function saveProfile(p) {
  p.updated = Math.max(Date.now(), (p.updated || 0) + 1, base.updated + 1); // a clock set back must not make this the older copy
  const news = keep(p);
  if (cloud) { cloud.due = true; clearTimeout(timer); timer = setTimeout(syncCloud, 800); }
  return news;
}

// ---------- the cloud copy ----------
let cloud = null, timer = 0, reaching = false;
const inTime = (p) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(no, 20e3); })]).finally(() => clearTimeout(t)); }; // a call that never answers must not end all saving
// Connects to the page's cloud store if it has one. That can take a minute, or never happen, so nobody waits for it.
// `news` is called when it brings something this page did not have.
export async function attachCloud(p, news = () => {}) {
  const start = copy(p), reached = () => { reaching = false; if (!progressOk()) news(); };
  if (!window.claude?.use) return;
  reaching = true;
  try {
    const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
    const id = db && user && (await user.id()); if (!id) return reached();
    cloud = { p, news, base: start, doc: db.collection('data/users/' + id).doc('keyturn'), busy: false, again: false, due: true };
  } catch { return reached(); }
  await syncCloud(); reached();
}
// Reads the cloud copy, takes it in, and writes back what it lacks. One round at a time.
export async function syncCloud() {
  const c = cloud; if (!c) return;
  if (c.busy) { c.again = true; return; }
  clearTimeout(timer); c.busy = true;
  try {
    const snap = await inTime(c.doc.get()), theirs = snap.exists ? repair(copy(snap.data())) : null;
    if (theirs) {
      const from = c.base; c.base = merge(from, theirs);
      if (bring(c.p, from, theirs)) { keep(c.p); c.news(); }
    }
    // What the browser remembered may be older than what another phone has saved. Only a fresh answer may be written over.
    c.failed = false;
    if (!snap.metadata?.fromCache) {
      c.due = false;
      if (c.p.updated && !(theirs && gist(theirs) === gist(c.p))) { const sent = copy(c.p); await inTime(c.doc.set(sent)); c.base = repair(sent); }
    }
  } catch { c.due = c.failed = true; } // offline or refused: the next save or visit tries again
  c.busy = false;
  if (c.again) { c.again = false; syncCloud(); }
}
// Sends what is still waiting, for when the page may be about to go.
export const flushCloud = () => { if (cloud?.due) syncCloud(); };

// ---------- a match in progress ----------
// Saved so closing the tab or losing it to memory pressure costs nothing. It is signed by the page that plays it:
// one match is only ever played in one place, or a second tab would be a way out of a lost one.
const PAGE = Math.random();
export const saveMatch = (m) => store.set(MATCH, { ...m, by: PAGE });
// The id of an ended match stays behind, so a tab still playing it can tell.
export const clearMatch = () => { const id = store.get(MATCH)?.info?.id; return (id && store.set(MATCH, { ended: id })) || store.set(MATCH, null); };
// Whether the match this page plays has gone elsewhere: 'open' in another tab, 'over' when it ended or was replaced there, else ''.
export function matchTaken(id) {
  const m = store.get(MATCH); if (!m) return '';
  return m.ended || m.info?.id !== id ? 'over' : m.by === PAGE ? '' : 'open';
}
const usable = ({ info, sim }) => !!RIVALS[info.rivalId] && MAPS.some((m) => m.id === sim.map) &&
  (info.mode === 'ladder' ? !!RIVALS[info.opp.rivalId] && Number.isFinite(info.opp.rating) && MAPS.some((m) => m.id === info.opp.mapId) : !!opById(info.opId) && !!DIFFICULTY[info.diff]) &&
  sim.units.every((u) => UNITS[u.type]) && sim.sides.every((s) => COMMANDERS[s.commander] && s.deck.every((u) => UNITS[u]));
// Returns {info, sim} with the sim state as an object. A save this build cannot play is no save.
export function loadMatch() {
  const m = store.get(MATCH);
  if (!m?.sim || !m.info) return null;
  try {
    const sim = typeof m.sim === 'string' ? JSON.parse(m.sim) : m.sim;
    if (!usable({ info: m.info, sim })) return null;
    sim.log ||= []; for (const sd of sim.sides) { sd.stats.fielded ||= {}; sd.stats.lostTo ||= {}; } // saves from before these were kept
    return { info: m.info, sim };
  } catch { return null; }
}
