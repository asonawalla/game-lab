// The career: stars, records, touchdowns, goals and settings, in one small save.
// Storage is injected and never trusted: it may be missing, full, throwing, or hold garbage written by anyone.
// Whatever happens to the save, the game keeps playing; at worst this session is not remembered (progress.persistent === false, known from the start).
//
//   const progress = createProgress();                       // localStorage when available
//   const card = scoreRun(record, mission, assist);
//   const news = progress.recordRun({ mission, card, assist, date: 'yyyy-mm-dd' }); // date = the player's local day
//   progress.sync();                                         // on the window 'storage' event: another tab has flown
//
// Two open tabs share one save. Nobody writes without looking first: what the other tab stored since is merged in (mergeSaves), and a tab in
// which nothing happened writes nothing at all. A deliberate reset raises data.epoch, and the higher epoch wins without a merge. A setting belongs to the
// tab that touched it last, so after sync() returns true the settings may have changed as well.
import { MISSIONS, cleanFreeFlight, missionById, startOf } from './missions.js';
import { GOALS, goalById, careerGoals } from './goals.js';
import { FT2M, KT2MS } from '../shared/units.js';

export const SAVE_KEY = 'wheels-stop.save';
export const SAVE_VERSION = 1;
const HISTORY = 30, DAILY_KEEP = 60, FREE = 'free', DAILY = 'daily';
const LONG_AGO = '1970-01-01';                       // the day of a goal when nobody knows it
const STUCK = 3;                                     // runs without a star after which another mission is offered, see nextMission()
const MEDALS = [null, 'bronze', 'silver', 'gold'];   // by their number of stars. Only in here, on the card and in the saves: the player reads about stars

// --- Settings ------------------------------------------------------------------------------------------------------------
// One schema: defaults, validation, and the words for the settings page. note = tooltip, only where the label does not say it all.
//   desk: true    about keys and a mouse, so not shown where the game is held in the hands      touch: true    only there
//   hand: {...}   what is said differently there      hidden: true    remembered here and chosen elsewhere
// settingsFor(hands) has all of this worked out; validation and the save know every setting always. Keys, option ids and values never change.
export const SETTINGS_SCHEMA = Object.freeze([
  { key: 'assist', group: 'Flying', label: 'Assist', type: 'choice', def: 'pilot', options: [['cadet', 'Beginner'], ['pilot', 'Standard'], ['commander', 'Manual speedbrake']], note: 'Beginner helps you steer and earns 2 stars at most.' },
  { key: 'from', group: 'Flying', label: 'Start', type: 'choice', def: 'own', options: [['own', 'Final approach'], ['turn', 'From the turn'], ['long', 'Full approach']], hidden: true },   // chosen on the map
  { key: 'lefty', group: 'Flying', label: 'Stick on the left', type: 'bool', def: false, touch: true, note: 'The speedbrake and the buttons move to the right.' },
  { key: 'invertPitch', group: 'Flying', label: 'Reverse the arrow keys', type: 'bool', def: false, desk: true, note: 'When this is on, the Up arrow raises the nose.' },
  { key: 'invertStick', group: 'Flying', label: 'Reverse the stick', type: 'bool', def: false, note: 'When this is on, stick or mouse forward raises the nose.', hand: { note: 'When this is on, stick up raises the nose.' } },
  { key: 'mouseStick', group: 'Flying', label: 'Fly with the mouse', type: 'bool', def: false, desk: true, note: 'The stick stays where you leave it. The right button centers it, Esc releases the pointer.' },
  { key: 'sensitivity', group: 'Flying', label: 'Stick sensitivity', type: 'range', def: 1, min: 0.5, max: 1.5, step: 0.05 },
  { key: 'camera', group: 'Flying', label: 'Starting view', type: 'choice', def: 'cockpit', options: [['cockpit', 'Cockpit'], ['chase', 'Outside']] },
  { key: 'hints', group: 'Flying', label: 'Hints', type: 'bool', def: true, note: 'Tells you what to do in the practice missions and on your first flights.' },
  { key: 'ghost', group: 'Flying', label: 'Show your best landing', type: 'bool', def: true, note: 'A second shuttle flies your best landing of the mission.' },
  { key: 'quality', group: 'Picture', label: 'Quality', type: 'choice', def: 'auto', options: [['auto', 'Automatic'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Highest']] },
  { key: 'hudBrightness', group: 'Picture', label: 'Display brightness', type: 'range', def: 1, min: 0.4, max: 1.6, step: 0.05 },
  { key: 'map', group: 'Picture', label: 'Map in the cockpit', type: 'bool', def: true },
  { key: 'cameraShake', group: 'Picture', label: 'View shake', type: 'range', def: 1, min: 0, max: 1, step: 0.1 },
  { key: 'reducedMotion', group: 'Picture', label: 'Reduced motion', type: 'choice', def: 'auto', options: [['auto', 'Automatic'], ['on', 'On'], ['off', 'Off']], note: 'Automatic follows the setting of your device.' },
  { key: 'volMaster', group: 'Sound', label: 'All sounds', type: 'range', def: 0.8, min: 0, max: 1, step: 0.05 },
  { key: 'volSfx', group: 'Sound', label: 'Shuttle and wind', type: 'range', def: 0.9, min: 0, max: 1, step: 0.05 },
  { key: 'volVoice', group: 'Sound', label: 'Radio', type: 'range', def: 1, min: 0, max: 1, step: 0.05 },
  { key: 'volMusic', group: 'Sound', label: 'Music', type: 'range', def: 0.5, min: 0, max: 1, step: 0.05 },
  { key: 'muted', group: 'Sound', label: 'Mute', type: 'bool', def: false },
  { key: 'captions', group: 'Sound', label: 'Captions', type: 'bool', def: true, note: 'Shows what is said on the radio.' },
  { key: 'unlockAll', group: 'Missions', label: 'Unlock every mission', type: 'bool', def: false, note: 'You earn stars as before.' },
]);
const SETTING = new Map(SETTINGS_SCHEMA.map((s) => [s.key, s]));
/** The settings to show, in the words for this pair of hands. hands = the game is held, there is no keyboard and no mouse. The same lists every time. */
const SHOWN = SETTINGS_SCHEMA.filter((s) => !s.hidden), FOR_DESK = Object.freeze(SHOWN.filter((s) => !s.touch)), FOR_HANDS = Object.freeze(SHOWN.filter((s) => !s.desk).map((s) => (s.hand ? Object.freeze({ ...s, ...s.hand }) : s)));
export const settingsFor = (hands = false) => (hands ? FOR_HANDS : FOR_DESK);

function cleanSetting(spec, v) {
  if (spec.type === 'bool') return typeof v === 'boolean' ? v : spec.def;
  if (spec.type === 'choice') return spec.options.some((o) => o[0] === v) ? v : spec.def;
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(spec.max, Math.max(spec.min, v)) : spec.def;
}
export function defaultSettings() { const s = {}; for (const spec of SETTINGS_SCHEMA) s[spec.key] = spec.def; return s; }

// --- Save shape --------------------------------------------------------------------------------------------------------------
const emptyMission = () => ({ best: 0, medal: 0, bestAssist: 'pilot', runs: 0, landings: 0, crashes: 0, long: 0, history: [] });   // long: the best landing all the way from Mach 2.5, part of best as well
const emptyData = () => ({
  version: SAVE_VERSION,
  epoch: 0,          // counts deliberate resets of the records
  missions: {},
  daily: { days: {}, flown: 0, landed: 0, medals: 0 },
  stats: { runs: 0, longRuns: 0, landings: 0, crashes: 0, excursions: 0, abandoned: 0, autoRuns: 0, bounces: 0, tyres: 0, softestFtS: null, bestTotal: 0, rolloutFt: 0, airSeconds: 0, sites: { ksc: 0, edw: 0, wsh: 0 }, reasons: {} },
  achievements: {},  // the goals reached: id -> day. The name is as old as the saves
  last: '',          // the slot in missions with the latest touchdown, '' = none yet
  seen: {},          // what is told only once and has been: ghost, clock, thumb, week
  free: cleanFreeFlight(null), // last free flight values
  settings: defaultSettings(),
});
const OBJ = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const KEY = (k) => /^[A-Za-z0-9_-]{1,48}$/.test(k) && k !== '__proto__' && k !== 'constructor' && k !== 'prototype';
const int = (v, d = 0, max = 1e9) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : d);
const real = (v, d, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Days since 1970 for a yyyy-mm-dd string; NaN for nonsense such as 2026-02-31. */
export function dayNumber(s) {
  if (typeof s !== 'string' || !DATE.test(s)) return NaN;
  const t = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s ? Math.round(t / 864e5) : NaN;
}

/** The missions whose own start is the full approach. In a save from before that was written down, whatever stands there was flown that way. */
const allLong = (id) => startOf(missionById(id)) === 'long';
/** Any value in, a complete and well-typed save out. Unknown fields are dropped, known ones clamped. */
export function sanitise(raw) {
  const r = OBJ(raw), out = emptyData();
  out.epoch = int(r.epoch);
  for (const [id, m0] of Object.entries(OBJ(r.missions)).slice(0, 200)) {
    if (!KEY(id)) continue;
    const m = OBJ(m0), e = emptyMission();
    e.best = int(m.best, 0, 1000); e.medal = int(m.medal, 0, 3); e.long = int(m.long === undefined && e.medal > 0 && allLong(id) ? e.best : m.long, 0, 1000); e.runs = int(m.runs); e.landings = Math.min(e.runs, int(m.landings)); e.crashes = Math.min(e.runs, int(m.crashes));
    e.bestAssist = ['cadet', 'pilot', 'commander'].includes(m.bestAssist) ? m.bestAssist : 'pilot';
    if (Array.isArray(m.history)) e.history = m.history.filter((h) => Array.isArray(h) && h.length >= 7 && h.slice(0, 7).every((n) => typeof n === 'number' && Number.isFinite(n))).slice(-HISTORY).map((h) => h.slice(0, 7));
    out.missions[id] = e;
  }
  const d = OBJ(r.daily), D = out.daily;
  for (const k of ['flown', 'landed', 'medals']) D[k] = int(d[k]);
  for (const [k, v] of Object.entries(OBJ(d.days)).filter(([k]) => Number.isFinite(dayNumber(k))).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-DAILY_KEEP)) { const o = OBJ(v); D.days[k] = { best: int(o.best, 0, 1000), medal: int(o.medal, 0, 3), runs: int(o.runs) }; }
  const s = OBJ(r.stats), S = out.stats;
  for (const k of ['runs', 'longRuns', 'landings', 'crashes', 'excursions', 'abandoned', 'autoRuns', 'bounces', 'tyres', 'rolloutFt', 'airSeconds']) S[k] = int(s[k], 0, 1e12);
  if (s.longRuns === undefined) for (const id in out.missions) if (allLong(id)) S.longRuns += out.missions[id].runs;
  S.longRuns = Math.min(S.longRuns, S.runs);
  S.bestTotal = int(s.bestTotal, 0, 1000);
  S.softestFtS = real(s.softestFtS, null, 0, 99);
  for (const k of ['ksc', 'edw', 'wsh']) S.sites[k] = int(OBJ(s.sites)[k]);
  for (const [k, v] of Object.entries(OBJ(s.reasons)).slice(0, 40)) if (KEY(k)) S.reasons[k] = int(v);
  for (const [k, v] of Object.entries(OBJ(r.achievements)).slice(0, 200)) if (KEY(k) && v) out.achievements[k] = Number.isFinite(dayNumber(v)) ? v : LONG_AGO;
  for (const [k, v] of Object.entries(OBJ(r.seen)).slice(0, 100)) if (KEY(k) && v === true) out.seen[k] = true;
  if (Object.hasOwn(out.missions, r.last) && out.missions[r.last].history.length) out.last = r.last;
  out.free = cleanFreeFlight(r.free);
  for (const spec of SETTINGS_SCHEMA) out.settings[spec.key] = cleanSetting(spec, OBJ(r.settings)[spec.key]);
  return out;
}

// --- Two tabs, one save ---------------------------------------------------------------------------------------------------------
const FIRST = (a, b) => (a && b ? (a < b ? a : b) : a || b);
/**
 * Touchdowns known to either side, oldest first. What only we have from before the part both know has already dropped off the end of their list, so it goes in
 * front and drops off ours as well; anything later is news and goes to the back.
 */
function mergeHistory(a, b) {
  const count = new Map(); for (const h of b) { const k = h.join(); count.set(k, (count.get(k) || 0) + 1); }
  const known = a.map(() => false); for (let i = a.length - 1; i >= 0; i--) { const k = a[i].join(), n = count.get(k) || 0; if (n) { count.set(k, n - 1); known[i] = true; } }  // from the new end: of two alike the older one is gone
  const first = known.includes(true) ? known.indexOf(true) : b.length >= HISTORY ? a.length : 0;
  return [...a.slice(0, first), ...b, ...a.filter((h, i) => i >= first && !known[i])].sort((x, y) => x[6] - y[6]).slice(-HISTORY);
}
/** Ours where we changed something since base, what both had then; theirs everywhere else. Without a base everything stays ours. */
function mergeChoices(ours, theirs, base) {
  if (!base) return { settings: ours.settings, free: ours.free, last: ours.last || theirs.last };
  const settings = {}; for (const k in ours.settings) settings[k] = ours.settings[k] !== base.settings[k] ? ours.settings[k] : theirs.settings[k];
  return { settings, last: ours.last !== base.last ? ours.last : theirs.last, free: JSON.stringify(ours.free) !== JSON.stringify(base.free) ? ours.free : theirs.free };   // all or nothing: half of each could be a runway that does not exist
}
/**
 * Both arguments are sanitised saves of the same career. Nothing either tab earned is lost, nothing is counted twice: records take the better value,
 * counters the larger one (each booking starts from the merged save, so the larger one has both). base = the {settings, free, last} both started from.
 */
export function mergeSaves(ours, theirs, base = null) {
  const choices = mergeChoices(ours, theirs, base);
  if (theirs.epoch !== ours.epoch) return { ...(theirs.epoch > ours.epoch ? theirs : ours), ...choices, seen: { ...theirs.seen, ...ours.seen } };
  const out = { ...ours, ...choices, missions: {}, achievements: { ...theirs.achievements }, seen: { ...theirs.seen, ...ours.seen } };
  for (const id of new Set([...Object.keys(theirs.missions), ...Object.keys(ours.missions)])) {
    const a = ours.missions[id], b = theirs.missions[id]; if (!a || !b) { out.missions[id] = a || b; continue; }
    const m = out.missions[id] = { ...(b.best > a.best ? b : a), history: mergeHistory(a.history, b.history) };
    for (const k of ['medal', 'runs', 'landings', 'crashes', 'long']) m[k] = Math.max(a[k], b[k]);
  }
  for (const id in ours.achievements) out.achievements[id] = FIRST(out.achievements[id], ours.achievements[id]);

  const A = ours.daily, B = theirs.daily, D = out.daily = { days: { ...B.days } };
  for (const k in A.days) { const a = A.days[k], b = B.days[k]; D.days[k] = b ? { best: Math.max(a.best, b.best), medal: Math.max(a.medal, b.medal), runs: Math.max(a.runs, b.runs) } : a; }
  const all = Object.values(D.days);
  D.flown = Math.max(A.flown, B.flown, all.filter((d) => d.runs).length); D.medals = Math.max(A.medals, B.medals, all.filter((d) => d.medal).length); D.landed = Math.max(A.landed, B.landed);

  const S = ours.stats, T = theirs.stats, R = out.stats = { ...S, sites: { ...S.sites }, reasons: { ...S.reasons } };
  for (const k in T) if (typeof T[k] === 'number') R[k] = typeof S[k] === 'number' ? Math.max(S[k], T[k]) : T[k];
  if (S.softestFtS !== null && T.softestFtS !== null) R.softestFtS = Math.min(S.softestFtS, T.softestFtS);
  for (const g of ['sites', 'reasons']) for (const k in T[g]) R[g][k] = Math.max(R[g][k] || 0, T[g][k]);
  return sanitise(out);
}

/** Each step lifts a save by exactly one version. Saves from the future are read as far as they are understood (and backed up first). */
const MIGRATIONS = {
  // 0: anything without a version stamp. If only per-mission numbers survived, rebuild the totals from them.
  0: (r) => {
    if (!r.stats || typeof r.stats !== 'object') {
      const st = { runs: 0, landings: 0, crashes: 0 };
      for (const m of Object.values(OBJ(r.missions))) { const o = OBJ(m); st.runs += int(o.runs); st.landings += int(o.landings); st.crashes += int(o.crashes); }
      r.stats = st;
    }
    return r;
  },
};
function migrate(raw) {
  let r = OBJ(raw), v = Number.isInteger(r.version) && r.version >= 0 ? r.version : 0;
  while (v < SAVE_VERSION) { const step = MIGRATIONS[v]; if (step) r = step(r); v++; }
  return sanitise(r);
}

/** Does it keep what it is given? Private windows and full disks hand out a storage that only throws once somebody writes. */
function holds(storage) { try { const k = 'wheels-stop.probe'; storage.setItem(k, '1'); const ok = storage.getItem(k) === '1'; storage.removeItem(k); return ok; } catch { return false; } }
function defaultStorage() { try { return globalThis.localStorage || null; } catch { return null; } } // sandboxed iframes throw on the getter

export function createProgress(storage = defaultStorage(), { missions = MISSIONS } = {}) {
  let persistent = !!storage && holds(storage), backedUp = false;
  let stored = null;  // the exact text last read from or written to storage: anything else in there now is news from another tab
  let clean = '';     // our own career as it was then: still the same means that there is nothing to write
  let base = null;    // the settings, the free flight values and the last slot in that text: what differs from them was changed here
  const choices = (d) => ({ settings: { ...d.settings }, free: { ...d.free }, last: d.last });
  const read = (k) => { try { const v = storage?.getItem(k); return typeof v === 'string' ? v : null; } catch { persistent = false; return null; } };
  const write = (k, v) => { try { storage.setItem(k, v); return true; } catch { return false; } };
  const parse = (text) => { try { const v = JSON.parse(text); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } };

  function load() {
    const text = stored = read(SAVE_KEY);
    let raw = text === null ? null : parse(text), from = 'main';
    if (text !== null && !raw) { write(`${SAVE_KEY}.broken`, text.slice(0, 100000)); from = 'broken'; }
    if (!raw) { const b = parse(read(`${SAVE_KEY}.backup`) ?? 'null'); if (b) { raw = b; from = 'backup'; } }
    if (!raw) return { data: emptyData(), from: from === 'broken' ? 'broken' : 'new' };
    if (raw.version > SAVE_VERSION && text) write(`${SAVE_KEY}.v${int(raw.version, 0, 999)}`, text);
    try { return { data: migrate(raw), from }; } catch { return { data: emptyData(), from: 'broken' }; }
  }

  const loaded = load();
  let data = loaded.data;
  for (const id of careerGoals(data, { missions })) data.achievements[id] ||= LONG_AGO;   // a rule that has changed since, met by what the save already holds: no news, and nobody is told on some later flight
  clean = JSON.stringify(data); base = choices(data);
  /** Take in what another tab has stored since we last looked. True when that changed our career. */
  function pull() {
    const text = read(SAVE_KEY); if (text === stored) return false;
    stored = text; const raw = text === null ? null : parse(text); if (!raw) return false;       // gone or garbage: ours is the good copy
    if (raw.version > SAVE_VERSION) write(`${SAVE_KEY}.v${int(raw.version, 0, 999)}`, text);
    const before = JSON.stringify(data); let theirs; try { theirs = migrate(raw); } catch { return false; }
    const untouched = before === clean; data = keepIdentity(data, mergeSaves(sanitise(data), theirs, base)); base = choices(theirs);
    const now = JSON.stringify(data); if (untouched) clean = now;
    return now !== before;
  }
  const byId = new Map(missions.map((m) => [m.id, m]));
  const booked = new WeakMap(); // card -> news, so that a landing is never booked twice

  const progress = {
    get data() { return data; },
    get settings() { return data.settings; },
    get persistent() { return persistent; },
    /** 'new' | 'main' | 'backup' | 'broken' : where this session's save came from, for one honest toast. */
    loadedFrom: loaded.from,

    /** Returns whether the career is safe. Writes only if something happened here, and never over something that happened in another tab. */
    save() {
      if (!storage) { persistent = false; return false; }
      data = keepIdentity(data, sanitise(data));
      let text; try { text = JSON.stringify(data); } catch { return false; }
      if (text === clean) return persistent;
      if (pull()) text = JSON.stringify(data);
      if (!backedUp) { const prev = read(SAVE_KEY); if (prev && parse(prev)) write(`${SAVE_KEY}.backup`, prev); backedUp = true; }
      let ok = write(SAVE_KEY, text), kept = text;
      if (!ok) { // probably full: give up our own spare copies first, then history, before giving up on the career
        try { storage.removeItem(`${SAVE_KEY}.backup`); storage.removeItem(`${SAVE_KEY}.broken`); } catch { /* nothing more to try */ }
        ok = write(SAVE_KEY, text);
        if (!ok) { kept = JSON.stringify({ ...data, missions: Object.fromEntries(Object.entries(data.missions).map(([k, m]) => [k, { ...m, history: m.history.slice(-5) }])) }); ok = write(SAVE_KEY, kept); }
      }
      if (ok) { stored = kept; clean = text; base = choices(data); } persistent = ok;
      return ok;
    },
    /** Another tab may have flown: read again and merge into the live career. True when something here changed, so the menu can be drawn again. */
    sync() { return !!storage && pull(); },
    setSetting(key, value) {
      const spec = SETTING.get(key); if (!spec) return undefined;
      data.settings[key] = cleanSetting(spec, value); progress.save();
      return data.settings[key];
    },
    /** Remember the free flight values; returns them cleaned. */
    setFree(values) { data.free = cleanFreeFlight(values); progress.save(); return data.free; },
    markSeen(key) { if (KEY(key) && !data.seen[key]) { data.seen[key] = true; progress.save(); return true; } return false; },
    /** Deletes the records; the settings survive. */
    reset() { pull(); const { settings, seen, epoch } = data; data = emptyData(); data.settings = settings; data.seen = seen; data.epoch = epoch + 1; progress.save(); },

    // --- standing
    /** Those of the missions in the list, and those of the daily missions, day by day. */
    get stars() { let n = 0; for (const m of missions) n += data.missions[m.id]?.medal || 0; for (const k in data.daily.days) n += data.daily.days[k].medal; return n; },
    best(id) {
      const m = data.missions[id];
      return { total: m?.best || 0, medal: MEDALS[m?.medal || 0], stars: m?.medal || 0, assist: m?.bestAssist || 'pilot', runs: m?.runs || 0, landings: m?.landings || 0, long: m?.long || 0 };
    },
    bestDaily(date) { const d = data.daily.days[date]; return { total: d?.best || 0, medal: MEDALS[d?.medal || 0], stars: d?.medal || 0, runs: d?.runs || 0 }; },
    /** Touchdowns oldest to newest, SI, ready for a scatter plot. */
    history(id) { return (data.missions[id]?.history || []).map(unpack); },
    allTouchdowns() { const out = []; for (const id in data.missions) for (const h of data.missions[id].history) out.push({ missionId: id, ...unpack(h) }); return out; },
    goals() { return GOALS.map((g) => ({ id: g.id, text: g.text, done: !!data.achievements[g.id] })); },

    // --- unlocking: stars open missions, those of a daily mission as well, and so do flights, so nobody is ever stuck behind one mission. stats.runs has only the real tries, see tried().
    // Seven minutes are worth more than two: a full approach counts twice, once it has got as far as Mach 1.
    get tries() { return data.stats.runs + data.stats.longRuns; },
    get unlockCredit() { return progress.stars + Math.floor(progress.tries / 2); },
    isUnlocked(id) {
      if (id === FREE || String(id).startsWith(DAILY) || data.settings.unlockAll) return true;
      const m = byId.get(id);
      return !m || progress.unlockCredit >= (m.unlock?.credit || 0) || (data.missions[id]?.runs || 0) > 0; // what somebody has flown before stays open
    },
    /** null when the mission is open, otherwise what opens it: so many more stars, or so many more flights. */
    lock(id) {
      if (progress.isUnlocked(id)) return null;
      const stars = byId.get(id).unlock.credit - progress.unlockCredit; return { stars, flights: 2 * stars - (progress.tries % 2) };   // one flight may have been made already
    },
    /**
     * What to offer next: the first open mission without a star, else the one with most stars left to win. Whoever has tried the first one STUCK times gets
     * another one: something never flown, then whatever has been flown least. With 3 stars on everything it is the one with the lowest best score.
     */
    nextMission() {
      const open = missions.filter((m) => progress.isUnlocked(m.id)), of = (m, k) => data.missions[m.id]?.[k] || 0, least = (list, k) => list.reduce((a, m) => (!a || of(m, k) < of(a, k) ? m : a), null);
      const first = open.find((m) => !of(m, 'medal')), left = open.filter((m) => of(m, 'medal') < 3);
      return ((first && of(first, 'runs') < STUCK ? first : first ? least(left, 'runs') : left.length ? least(left, 'medal') : least(open, 'best')) || missions[0])?.id;
    },

    /**
     * Book a finished run. card = scoreRun(...). Returns what is new: {goals: [{id, text}]}
     * Free flight and practice share the slot 'free': flights and touchdowns count, but no best score and no star comes from them.
     */
    recordRun({ mission, card, assist = 'pilot', date = '', seconds = 0 } = {}) {
      if (card && booked.has(card)) return booked.get(card);
      const news = { goals: [] };
      if (!card || typeof card !== 'object' || !mission || !KEY(String(mission.id))) return news;
      booked.set(card, news); pull();   // count on from what the other tab has flown
      const S = data.stats, facts = OBJ(card.facts), total = int(card.total, 0, 1000);
      if (!card.counts) { if (facts.autopilot) S.autoRuns++; progress.save(); return news; }

      const isDaily = mission.id.startsWith(DAILY), slot = isDaily ? DAILY : byId.has(mission.id) ? mission.id : FREE, loose = slot === FREE;
      const crashed = facts.outcome === 'crash', landed = facts.outcome === 'landed';
      const medal = loose ? 0 : Math.max(0, MEDALS.indexOf(card.medal ?? null));
      const m = (data.missions[slot] ||= emptyMission());

      const real = tried(card, facts); m.runs++; S[real ? 'runs' : 'abandoned']++; const far = startOf(mission) === 'long'; if (real && far && (!crashed || facts.slowed)) S.longRuns++; S.airSeconds += int(seconds, 0, 3600);
      if (landed) { m.landings++; S.landings++; if (mission.site in S.sites) S.sites[mission.site]++; S.rolloutFt += int(facts.rolloutFt, 0, 60000); }
      else if (crashed) { m.crashes++; if (real) S.crashes++; const why = String(facts.crash?.reason || 'UNKNOWN'); if (real && KEY(why)) S.reasons[why] = int(S.reasons[why]) + 1; }
      else S.excursions++;
      S.bounces += int(facts.bounces, 0, 99); S.tyres += int(facts.tyres, 0, 4);

      if (landed && facts.onRunway && !facts.handsOff && typeof facts.worstSinkFtS === 'number' && (S.softestFtS === null || facts.worstSinkFtS < S.softestFtS)) S.softestFtS = Math.round(facts.worstSinkFtS * 100) / 100;
      if (!loose) S.bestTotal = Math.max(S.bestTotal, total);

      const day = dayNumber(date), dayOk = Number.isFinite(day);
      if (!crashed && [facts.downFt, facts.lateralFt, facts.sinkFtS, facts.kt].every((v) => typeof v === 'number' && Number.isFinite(v))) {
        m.history.push([Math.round(facts.downFt * FT2M), Math.round(facts.lateralFt * FT2M * 10) / 10, Math.round(facts.sinkFtS * FT2M * 100) / 100, Math.round(facts.kt * KT2MS * 10) / 10, total, medal, dayOk ? day : 0]);
        if (m.history.length > HISTORY) m.history.splice(0, m.history.length - HISTORY);
        data.last = slot;
      }

      if (isDaily) recordDaily(mission.id.slice(DAILY.length + 1), total, medal, landed);
      else if (!loose) {
        if (total > m.best) { m.best = total; m.bestAssist = assist; }
        m.medal = Math.max(m.medal, medal);
        if (far && landed && facts.onRunway) m.long = Math.max(m.long, total, 1);
      }
      if (slot === DAILY) { m.best = Math.max(m.best, total); m.medal = Math.max(m.medal, medal); }

      const reached = [...(Array.isArray(card.goals) ? card.goals : []), ...careerGoals(data, { missions })];
      for (const id of reached) { const g = goalById(id); if (g && !data.achievements[id]) { data.achievements[id] = dayOk ? date : LONG_AGO; news.goals.push({ id, text: g.text }); } }
      progress.save();
      return news;
    },
  };

  function recordDaily(missionDate, total, medal, landed) {
    const D = data.daily; if (!Number.isFinite(dayNumber(missionDate))) return;
    const slot = (D.days[missionDate] ||= { best: 0, medal: 0, runs: 0 });
    slot.best = Math.max(slot.best, total);
    if (slot.runs === 0) D.flown++;
    slot.runs++;
    if (medal && !slot.medal) D.medals++;
    slot.medal = Math.max(slot.medal, medal);
    if (landed) D.landed++;
    const keys = Object.keys(D.days).sort(); while (keys.length > DAILY_KEEP) delete D.days[keys.shift()];
  }
  return progress;
}

/**
 * Was that a try? Anything that came to a stop was, and so was any crash that got somewhere or in which somebody was still pulling near the ground.
 * Diving into the first field and doing it again is not: that opens no missions. Such runs are counted apart (stats.abandoned).
 */
const tried = (card, facts) => facts.outcome !== 'crash' || card.total >= 25 || (facts.handsLow >= 0.5 && !(facts.crash?.push < -0.3));

/** Copy the cleaned save into the live objects, so references the UI or game hold to data/settings stay valid. */
function keepIdentity(live, clean) {
  if (!live || typeof live !== 'object') return clean;
  for (const k of Object.keys(live)) if (!(k in clean)) delete live[k];
  for (const k of Object.keys(clean)) {
    const a = live[k], b = clean[k];
    if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) keepIdentity(a, b); else live[k] = b;
  }
  return live;
}
const unpack = (h) => ({ downrange: h[0], lateral: h[1], sink: h[2], eas: h[3], total: h[4], medal: MEDALS[h[5]] || null, day: h[6] });
