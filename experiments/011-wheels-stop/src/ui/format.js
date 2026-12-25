// Numbers and lines of text for the interface. Pure, runs in node. A value that is missing becomes an en dash.
import { M2FT } from '../shared/units.js';

const known = (v) => typeof v === 'number' && Number.isFinite(v), DASH = '\u2013';
export const group = (n) => { const t = String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+$)/g, ','); return n < 0 && t !== '0' ? `\u2212${t}` : t; };
export const dist = (m) => (known(m) ? `${group(m * M2FT)} ft` : DASH);
export const sink = (ms) => (known(ms) ? `${(ms * M2FT).toFixed(1)} ft/s` : DASH);
/** 14.6 -> '2:36 pm' */
export function clock(hours) { if (!known(hours)) return DASH; const m = Math.round((((hours % 24) + 24) % 24) * 60) % 1440, h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; }

const UNIT = /(\d) (ft|kt|min|lb)\b/g, WORDY = /(\S) (feet|knots|miles|degrees|seconds|percent)\b/g;
/** A number and its unit stay on one line. */
export const joinUnits = (t) => t.replace(UNIT, '$1\u00a0$2').replace(WORDY, '$1\u00a0$2');
const SPOKEN = /\b([a-z-]+) (hundred|thousand)\b/gi;
/** What is said on the radio, on a plate hardly wider than a thumb: "Two thousand." is one call and not two lines. */
export const joinSaid = (t) => joinUnits(t).replace(SPOKEN, '$1\u00a0$2');
// The names that game/coach.js gives to keys, sticks and triggers. A single capital in the middle of a sentence is a key as well.
const NAME = '(?:(?:the )?(?:Down|Up|Left|Right) arrow|the arrow keys|(?:the )?(?:left|right) (?:stick|trigger)|(?:Stick|stick|Mouse|mouse) (?:back|forward|left|right|up|down)|the mouse|Space|Enter|Esc|[LR][TB3]|[A-HJ-Z]|[\u2190-\u2193])(?![\\w\u2019\'])';
const INSIDE = new RegExp(NAME, 'g'), BEFORE = new RegExp(`([^\\s.!?]) (?=${NAME})`, 'g'), LEADS = new RegExp(`(^|[.!?] )(${NAME}) (?=\\w)`, 'g');
/** For a line of coaching: "tap or hold E" must not end in "hold" with the E on the next line, nor "Down arrow" be cut in two. */
export const joinKeys = (t) => joinUnits(t).replace(LEADS, '$1$2\u00a0').replace(BEFORE, '$1\u00a0').replace(INSIDE, (k) => k.replace(/ /g, '\u00a0'));
