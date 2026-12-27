import { MISSIONS, medals, BOTS, MAPS, MODS, POWERS, STYLES } from './rules.js';
import { LAYOUTS } from './layout.js';

const PROFILE = 'riftline.profile.v1',
  SAVE = 'riftline.battle.v1';
const motion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;

export const isoDay = () => new Date().toISOString().slice(0, 10);
export function recordTemplate() {
  return {
    settings: {
      sound: true,
      fx: true,
      radio: true,
      music: true,
      motion: !motion(),
      battery: false,
      speed: 1,
      contrast: false,
      layout: 'Auto',
    },
    stars: MISSIONS.map(() => 0),
    wins: 0,
    played: 0,
    kills: 0,
    fastest: 0,
    current: 0,
    daily: null,
    streak: 0,
    lastDailyWin: '',
    skirmish: { map: 0, bot: 1, power: 0, mod: 0 },
  };
}
function getItem(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
}
function saveItem(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export const stash = (obj) => saveItem(SAVE, obj);
export const unStash = () => getItem(SAVE);
export function clearStash() {
  try {
    localStorage.removeItem(SAVE);
  } catch {}
}
// A second Safari window may have completed a mission since this one opened.
// Merge earned rewards before a settings write as well as before a new result.
export function mergeProgress(p, latest = readProfile()) {
  p.stars = p.stars.map((bits, i) => bits | latest.stars[i]);
  if (latest.played > p.played) {
    for (const key of ['played', 'wins', 'kills', 'fastest', 'daily', 'lastDailyWin', 'streak', 'current'])
      p[key] = latest[key];
  }
}
// A window may be suspended and miss a storage notification. Keep only
// the preferences this action actually changed, adopting newer choices
// for every other field before writing the profile back.
export function syncProfile(p, edited = []) {
  const raw = getItem(PROFILE);
  if (!raw || typeof raw !== 'object') return;
  const fresh = readProfile(raw);
  mergeProgress(p, fresh);
  if (!edited.includes('skirmish')) Object.assign(p.skirmish, fresh.skirmish);
  for (const [k, v] of Object.entries(fresh.settings)) {
    if (!edited.includes(k)) p.settings[k] = v;
  }
}
export function storeProfile(p, edited = null) {
  if (edited) syncProfile(p, edited);
  else mergeProgress(p);
  return saveItem(PROFILE, p);
}

export function validSetup(c) {
  return (
    c &&
    [MAPS, BOTS, POWERS, MODS].every((pool, i) => {
      const val = c[['map', 'bot', 'power', 'mod'][i]];
      return Number.isInteger(val) && !!pool[val];
    })
  );
}
export function validConfig(c) {
  return (
    validSetup(c) &&
    STYLES.includes(c.style) &&
    Number.isInteger(c.seed) &&
    (c.mode === 'campaign'
      ? Number.isInteger(c.index) && !!MISSIONS[c.index]
      : c.mode === 'daily'
        ? typeof c.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.date)
        : c.mode === 'skirmish')
  );
}
export function readProfile(raw = getItem(PROFILE)) {
  const p = recordTemplate();
  if (!raw || typeof raw !== 'object') return p;
  for (const k in p.settings) {
    const v = raw.settings?.[k];
    const valid =
      k === 'speed'
        ? [0.7, 1, 1.5].includes(v)
        : k === 'layout'
          ? LAYOUTS.includes(v)
          : typeof v === 'boolean';
    if (valid) p.settings[k] = v;
  }
  for (const key of ['wins', 'played', 'kills', 'fastest', 'streak', 'current']) {
    if (Number.isFinite(raw[key]) && raw[key] >= 0) p[key] = raw[key];
  }
  p.stars = p.stars.map((v, i) => (raw.stars?.[i] | 0) & 7);
  p.current = Math.min(Math.floor(p.current), unlocked(p));
  if (typeof raw.lastDailyWin === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.lastDailyWin))
    p.lastDailyWin = raw.lastDailyWin;
  if (raw.daily?.date === isoDay() && Number.isSafeInteger(raw.daily.attempts) && raw.daily.attempts >= 0) {
    const { date, attempts, best } = raw.daily;
    p.daily = { date, attempts, best: Number.isFinite(best) && best > 0 ? best : null };
  }
  if (validSetup(raw.skirmish)) {
    for (const k in p.skirmish) p.skirmish[k] = raw.skirmish[k];
  }
  return p;
}
export function unlocked(p) {
  const first = p.stars.findIndex((v) => !(v & 1));
  return first < 0 ? MISSIONS.length - 1 : first;
}
export const totalStars = (p) => p.stars.reduce((s, v) => s + (v & 1) + ((v >> 1) & 1) + ((v >> 2) & 1), 0);
export const rankName = (p) =>
  ['Cadet', 'Corporal', 'Sergeant', 'Captain', 'Major', 'Colonel', 'Marshal'][
    [0, 3, 7, 12, 17, 22, 27].filter((n) => n <= totalStars(p)).length - 1
  ];
export function commitMatch(p, g) {
  mergeProgress(p);
  const cfg = g.config,
    won = g.winner === 0;
  p.played++;
  p.kills += g.sides[0].stats.kills;
  if (won) {
    p.wins++;
    if (!p.fastest || g.time < p.fastest) p.fastest = g.time;
  }
  if (cfg.mode === 'campaign') {
    const index = cfg.index;
    // Earned goals persist across successful attempts.
    const bits = medals(g).reduce((bits, v, i) => bits + (v ? 1 << i : 0), 0);
    p.stars[index] |= bits;
    p.current = Math.min(index + Number(won), unlocked(p));
  }
  if (cfg.mode === 'daily' && (!p.daily || cfg.date >= p.daily.date)) {
    if (p.daily?.date !== cfg.date) p.daily = { date: cfg.date, attempts: 0, best: null };
    p.daily.attempts++;
    if (won) {
      p.daily.best = Math.min(p.daily.best || Infinity, g.time);
      if (cfg.date > p.lastDailyWin) {
        p.streak = Date.parse(cfg.date) - Date.parse(p.lastDailyWin) === 86400000 ? p.streak + 1 : 1;
        p.lastDailyWin = cfg.date;
      }
    }
  }
  storeProfile(p, []);
}
