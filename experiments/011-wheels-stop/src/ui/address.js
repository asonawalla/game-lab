// The address: #mission=sts-41b&start=long&panel=settings&tab=sound. So a page can be shared and survives a reload. Pure but for the two functions at the end.
import { asWished, flownFrom, missionById, startsFor } from '../game/missions.js';
import { dailyMission, dateString } from '../game/daily.js';

const KEYS = ['mission', 'start', 'panel', 'tab'], WORD = /^[\w-]{1,40}$/;

/** '#mission=…' -> {mission, start, panel, tab}, without anything that is not a plain word. */
export function parseAddress(hash) {
  const q = new URLSearchParams(String(hash || '').replace(/^#/, '')), out = {};
  for (const k of KEYS) { const v = q.get(k); if (v && WORD.test(v)) out[k] = v; }
  return out;
}
export const formatAddress = (at) => { const q = KEYS.filter((k) => at[k]).map((k) => `${k}=${encodeURIComponent(at[k])}`).join('&'); return q ? `#${q}` : ''; };

/** The mission in an address, begun where that says, or else where the player likes to begin (settings.from). null when there is none. */
export function missionAt(at, from, today = dateString(new Date())) {
  const m = at.mission === 'daily' ? dailyMission(today) : missionById(at.mission); if (!m) return null;
  return startsFor(m).some((x) => x.id === at.start) ? flownFrom(m, at.start) : asWished(m, from);
}

/** A page inside another page may be forbidden to look at its address, or to change it. Then it simply has none. */
export function readAddress() { try { return parseAddress(location.hash); } catch { return {}; } }
export function writeAddress(at) {
  try { const hash = formatAddress(at); if (hash !== location.hash) history.replaceState(history.state, '', `${location.pathname}${location.search}${hash}`); } catch { /* see above */ }
}
