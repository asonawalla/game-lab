// Every word the player can read that does not come from src/ui: collected from the modules themselves, in every situation we can think of, and held against
// section 3 of docs/INTERFACE.md. The captions of the radio are in here as well: they say in plain words what is spoken.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAILURES, FREE_FLIGHT, MISSIONS, SITES_IN_ORDER, STARTS, createFreeFlight, flownFrom, missionById, runwayOptions, startsFor } from '../src/game/missions.js';
import { dailyMission } from '../src/game/daily.js';
import { settingsFor } from '../src/game/progress.js';
import { GOALS } from '../src/game/goals.js';
import { scoreRun } from '../src/game/scoring.js';
import { CORRECTIONS, DRILL_HINTS, FIRST_FLIGHT_HINTS, HAND_CORRECTIONS, LEG_HINTS, crashAdvice, formatHint, hintsFor, landingAdvice } from '../src/game/coach.js';
import { LABELS } from '../src/game/cameras.js';
import { CRASH } from '../src/sim/sim.js';
import { LINES, SPEAKER } from '../src/audio/lines.js';
import { freeze, landing } from './content.fixtures.mjs';

const DEVICES = ['keys', 'pad', 'mouse', 'touch'], TURNED = [{}, { invertPitch: true, invertStick: true }];

// --- What there is to read ------------------------------------------------------------------------------------------------------------------
/** text -> {kind, where}. kind: 'name' (a title, a label, an option), 'text' (whole sentences), 'caption' (the same, spoken: its numbers are spelled), 'line' (the one after a landing) or 'value' (a number with its unit). */
const read = new Map();
const add = (kind, where, ...texts) => { for (const t of texts) if (t) read.set(String(t).replaceAll('\u2060', ''), { kind, where }); };   // the word joiner keeps ft/s on one line

for (const m of MISSIONS) for (const v of [m, flownFrom(m, 'turn'), flownFrom(m, 'long')]) { add('name', m.id, v.title); add('text', m.id, v.note, ...startsFor(v).map((s) => s.note)); }
for (const s of STARTS) { add('name', s.id, s.label); add('text', s.id, s.note); }
add('name', 'places', ...SITES_IN_ORDER.map((s) => s[1]));
for (const [code, f] of Object.entries(FAILURES)) { add('name', code, f.title); add('text', code, f.note); }
for (let i = 0; i < 800; i++) { const m = dailyMission(new Date(Date.UTC(2026, 11, 20 + i)).toISOString().slice(0, 10)); add('name', m.id, m.title); add('text', m.id, m.note, flownFrom(m, 'turn').note, flownFrom(m, 'long').note); }

for (const f of [...FREE_FLIGHT, ...settingsFor(false), ...settingsFor(true)]) {
  add('name', f.key, f.label, f.group, ...(f.options || []).map((o) => o[1])); add('text', f.key, f.note); if (f.format) add('value', f.key, f.format(f.min), f.format(f.max));
}
for (const [site] of SITES_IN_ORDER) add('name', site, ...runwayOptions(site).map((r) => r[1]));
add('name', 'free flight', createFreeFlight({}).title); add('name', 'camera', ...Object.values(LABELS));
for (const g of GOALS) add('text', g.id, g.text);
for (const id in LINES) add('caption', id, LINES[id].text); add('name', 'radio', ...Object.values(SPEAKER));

for (const h of [...CORRECTIONS, ...HAND_CORRECTIONS, ...Object.values(DRILL_HINTS).flat(), ...FIRST_FLIGHT_HINTS, ...LEG_HINTS, ...MISSIONS.flatMap((m) => [false, true].flatMap((hands) => ['cadet', 'pilot', 'commander'].flatMap((assist) => hintsFor(m.id, { novice: true, assist, hands, chute: m.chute }) || [])))]) {
  for (const line of [h, ...(h.more || []), ...(h.instead ? [h.instead] : [])]) for (const device of DEVICES) for (const turned of TURNED) add('text', 'hint', formatHint(line, { device, ...turned }));
}

const LANDINGS = [{}, { sink: 9.7 }, { sink: 6.5 }, { down: 6500, stop: 14000 }, { down: 8200, stop: 14500 }, { down: 800 }, { down: -300 }, { kt: 225 }, { kt: 172 }, { lat: 120, stopLat: 130 }, { stopLat: 140 }, { stopLat: -140 }, { nose: 9 }, { nose: 1, noseKt: 186 }, { chute: 101, noseKt: 110 }, { ogs: 90 }, { ogs: 8, ogsX: 90 }, { hac: 0 }, { hac: 700 },
  { bounces: 1 }, { bounces: 3 }, { tyres: 1 }, { tyres: 2, why: { sink: 2 } }, { tyres: 3, why: { brakes: 3 } }, { tyres: 1, why: { fault: 1 } }, { tail: 0.05, tailPitch: 15 }, { gear: 40 }, { gear: 9000 }, { gear: 9 }, { off: { t: 5, max: 40 } }, { outcome: 'excursion', stopLat: 300, surface: 'grass' }, { stop: -2000, crab: Math.PI * 0.99 },
  { stop: 15900 }, { stop: 14400, brakeFast: 4 }, { peak: 390 }, { hands: 0 }, { hand: 0, hold: 30 }, { hand: 0.3, hold: 6 }, { sink: 13, down: 200, kt: 240, lat: 140, stopLat: 149, nose: 9, ogs: 400, gear: 20, tyres: 4, bounces: 5 }];
const CRASHES = [...CRASH, 'UNKNOWN'].flatMap((reason) => [{ reason }, { reason, short: -2400, sink: 17, kt: 190, rolled: 6, bounces: 1 }, { reason, short: -2400, rolled: 23, sink: 0, kt: 106, off: { t: 9, max: 25 } }, { reason, short: 7400, sink: 180, kt: 310 }, { reason, short: 7400, sink: 180, kt: 310, push: -1 }, { reason, short: 7400, sink: 180, kt: 310, roll: 80 },
  { reason, short: 1900, kt: 150, sink: 45 }, { reason, short: -16000, kt: 160, sink: 20 }, { reason, short: 12000, side: 6100, sink: 40, kt: 250 }, { reason, short: 617, kt: 237, sink: 52, push: 0.6, nz: 2.5 }, { reason, short: 2049, kt: 247, sink: 27 }, { reason, short: -1000, side: -900, kt: 205, sink: 12 }, { reason, short: -2400, sink: 12, kt: 195, skip: 14, rolled: 6 }, { reason, gear: null, short: -2400, sink: 2, kt: 200 }, { reason, gear: 60, short: -2400, sink: 2, kt: 200 }]);
const VERSIONS = [...MISSIONS, flownFrom(missionById('sts-26'), 'long'), flownFrom(missionById('sts-1'), 'final'), createFreeFlight({}), { ...missionById('sts-41b'), failures: ['TIRE_SOFT'] }];
const titles = new Set(), tips = new Set(), advice = new Set();
for (const m of VERSIONS) for (const assist of ['cadet', 'pilot', 'commander']) {
  for (const o of LANDINGS) for (const auto of [false, true]) {
    const r = landing(o); r.autopilotUsed = auto; const card = scoreRun(r, m, assist, { auto }), line = landingAdvice(card); add('line', 'landing', line); add('text', 'landing', card.why); if (line) advice.add(line);
    for (const i of card.items) { add('name', i.id, i.label); add('text', i.id, i.note); add('value', i.id, i.value); }
  }
  for (const o of CRASHES) for (const outS of [0, 60]) { const r = freeze(o); r.handOpen = outS; const card = scoreRun(r, m, assist); for (const i of card.items) { add('name', i.id, i.label); add('text', i.id, i.note); add('value', i.id, i.value); } for (const device of DEVICES) for (const turned of TURNED) { const a = crashAdvice(card, m, { device, ...turned }); add('name', 'crash', a.title); add('text', 'crash', a.tip); titles.add(a.title); tips.add(a.tip); } }
}
const lines = [...read].map(([text, o]) => ({ text, ...o })), sentences = lines.filter((l) => l.kind === 'text' || l.kind === 'caption');
/** Fails with every offender at once, not with the first. */
const none = (list, bad, what = 'found') => { const found = list.filter((l) => bad(l.text)).map((l) => `${l.where}: ${l.text}`); assert.deepEqual(found, [], what); };

// --- The rules ---------------------------------------------------------------------------------------------------------------------------------
test('there is enough here to mean something', () => {
  assert.ok(lines.length > 500, `${lines.length} texts`); assert.ok(titles.size >= 20 && tips.size >= 40 && advice.size >= 15, `${titles.size} titles, ${tips.size} tips, ${advice.size} lines after a landing`);
});

test('one term for each thing: none of the words that were given up', () => {
  const GONE = /\b(?:medals?|gold|silver|bronze|grades?|achievements?|patch(?:es)?|badges?|orbiters?|vehicles?|birds?|hud|glass|boards?|hac|cone|auto-?land|auto-?pilot|streaks?|ranks?|simsup|supervisor|instructor|cadet|commander|drills?|brief(?:ing|ed|s)?|log-?book|dail(?:y|ies)(?! missions?)|glide-?slope|flar(?:e|es|ed|ing)|derotat\w*|roll-?out|slap|scrape|butter|energy|centerline|threshold|lakebed|preflare|ballooned|crab|kias|agl|nm)\b/i;
  none(lines, (t) => GONE.test(t)); none(lines, (t) => /(?<![Ll]anding )\bgear\b/.test(t), 'landing gear'); none(lines, (t) => /(?<![Dd]rag )\bchute\b/.test(t), 'drag chute'); none(lines.filter((l) => l.kind !== 'caption'), (t) => /\b(?:feet|foot|knots?|pounds?)\b/i.test(t), 'ft, kt and lb'); none(lines, (t) => /\b(?:she|her|hers|herself|he|him|his)\b/i.test(t), 'the shuttle is an it, and nobody else is there');
});

test('American spelling', () => {
  none(lines, (t) => /\b(?:\w*colour\w*|(?:centi|kilo)?metres?|centre\w*|centring|tyres?|grey|favour\w*|behaviour|harbour|neighbour\w*|honour\w*|manoeuv\w*|aeroplanes?|programmes?|licence|practis\w*|defence|whilst|towards|afterwards|autumn|kerb|cancell\w*|travell\w*|levell\w*|signall\w*|learnt|spoilt|\w+(?:is|ys)(?:e|ed|es|ing)(?<!rais(?:e|ed|es|ing)|ris(?:e|ed|es|ing)|precise|otherwise|noise|surprise|exercise|promise|advise|wise))\b/i.test(t));
});

test('plain sentences: no separators, no capitals, no exclamation marks, nothing left open', () => {
  none(lines, (t) => /[\u2013\u2014\u00b7\u2022|;!]| [-/] |:(?! )(?!\d\d$)/.test(t)); none(lines, (t) => t.split(/(?<=[.?])\s+/).some((x) => x.split(': ').length > 2), 'one colon in a sentence');
  const ON_THE_DISPLAY = /\b(?:S-TRN|AUTO|GEAR|CHUTE|BRAKE|TURN|LB|RB|LT|RT)\b/g; none(lines, (t) => /\b[A-Z]{2,}\b/.test(t.replace(ON_THE_DISPLAY, '')), 'capitals only where the display or the control has them');
  none(lines, (t) => /[<>{}[\]]|undefined|NaN|null|Infinity|\s{2,}|^\s|\s$/.test(t)); none(lines, (t) => /, not\b|\bnot just\b/i.test(t), 'no "X, not Y"');
});

test('sentences are short, begin with a capital and end with a period; names do neither more nor less', () => {
  none(sentences, (t) => t.split(/(?<=[.?])\s+/).some((s) => s.length > 110 || !/^[A-Z0-9]/.test(s) || !s.endsWith('.')));
  none(lines.filter((l) => l.kind === 'line'), (t) => /[.,]$/.test(t) || !/^[A-Z]/.test(t));
  const NAMES = /\b(?:Kennedy|Edwards|White Sands|Columbia|Challenger|Discovery|Atlantis|Endeavour|Runway \d\d)\b/g;
  none(lines.filter((l) => l.kind === 'name'), (t) => /[.]$/.test(t) || !/^[A-Z0-9]/.test(t) || /[A-Z]/.test(t.replace(NAMES, '').slice(1)), 'sentence case');
});

test('titles fit their line, and tips are one sentence', () => {
  for (const t of titles) assert.ok(t.length <= 34, `${t.length}: ${t}`); for (const t of tips) assert.equal(t.split(/(?<=\.)\s+/).length, 1, t); for (const t of advice) assert.ok(t.length <= 60 && t.split(/(?<=\.)\s+/).length === 1, t);
  for (const m of MISSIONS) assert.ok(m.title.length <= 26, m.title); for (const g of GOALS) assert.equal(g.text.split(/(?<=\.)\s+/).length, 1, g.text);
});
