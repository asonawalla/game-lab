// The director: who says what, when, and mostly when not to. No WebAudio in here; it runs on the seconds it is given, so it behaves
// the same muted, locked, in tests and on a virtual clock, and captions never depend on sound.
//
// Rules, in order:
//   1. One voice at a time. Something more important may cut in; nothing else overlaps.
//   2. Every request carries its own best-before: a time limit and, where it matters, a test against the live state
//      ("one hundred" is dropped once you are at fifty). The limit runs on the real clock and on the vehicle's: when the game skips
//      ahead at four times the speed, news gets old four times as fast, and is dropped instead of being read out late.
//   3. Warnings repeat only while they are still true, and not more often than their cooldown.
//   4. Below 1,000 ft only the pilot talks. After wheels stop there is a silence, and then a radio call.
//   5. The long way down is quiet, not dead: past a lull somebody says something true about how it is going.
//   6. A call that names a place ("on the HAC", "on at the 90", "rolling out on final", "go for landing") is for somebody who is there.
//      Whoever flew straight on instead hears where the diamond is.
//   7. A crash ends the radio: the page after it says what happened.
import { M2FT, MS2KT, FT2M, KT2MS, RAD } from '../shared/units.js';
import { wrapPi } from '../shared/math.js';
import { PHASE, GEAR, EV } from '../shared/state.js';
import { SITES, worldToGeo } from '../world/sites.js';
import { VEHICLE } from '../sim/vehicle.js';
import { LINES, SPEAKER } from './lines.js';

const COMMS = {
  gapSame: 0.12, gapOther: 0.32,        // s of air between two calls, same voice / another voice
  settle: 5,                            // s into the run: the first remark about how it is going
  captionTail: 0.9, captionMin: 1.5,    // s a caption outlives its line; shortest time on screen
  speedEvery: 2.3,                      // s between speed read-outs in the flare
  stopSilence: 1.7,                     // s of nothing at all after the wheels stop
  lull: [18, 26], breath: 9,                // above the last turn: s of silence before somebody fills it, on the first flights and later; before a remark nobody is waiting for
  offTrack: 0.15, onTrack: 0.05,        // rad between where we go and where the diamond is: the pilot mentions it / Houston calls it good
  lineM: 800, lineRad: 40 * RAD,        // no further beside the reference track, and pointing no further from the diamond: the shuttle is where the calls say it is
  rollIn: 12 * RAD, rollInS: 8, markS: 3, rollOutS: 8, // bank into the turn that makes it "on the HAC"; s that call, the 180 and 90, and "on final" wait to become true
  rollOut: 9 * RAD,                     // turn still to go when the bank starts to come off: "rolling out on final"
  coastM: 2500,                         // no further from the shore than this it is being crossed
  lateRad: 15 * RAD, chaseRad: 15 * RAD, // on the circle: the diamond this far aside, without this much bank towards it, is a turn that has been missed
  strayFt: 1000,                        // no lower than this is anybody told where the diamond is
  boomS: 22, soonS: 31, hushS: 7,       // s after Mach 1 at which the people on the ground have heard it, three to four minutes before the landing; to the turn when it is announced; and when nobody fills a silence any more, for the next word is about that turn
  climbMs: 1.5,                         // m/s: a skip that goes up faster than this is a balloon, and "hold it there" the wrong advice
  skipM: 3 * FT2M,                      // daylight under the lower wheel: less than this is still the same landing, and nobody mentions it
  low: -0.33, wellLow: -0.62,           // energy from which on it is a little low, and from which on nobody calls that a little
  preflareM: 12000,                     // further out than this 3,000 and 2,000 feet are not the heights before the flare. On the way they are passed at 4.8 km
  steep: 40 * RAD, steepS: 2,           // above Mach 1: a bank that costs too much height, once it has been held for so many s
  lookAt: [12, 25],                     // s into the first flight from out there between which somebody points out of the window
  hardMs: 2.1,                          // m/s: an arrival people talk about
  cooldown: { stray: 10, warnPull: 2.4, warnSink: 3, warnGear: 3.2, warnTail: 5, warnBank: 8, warnFast: 14, warnSlow: 9, warnLow: 30, bounce: 6, steep: 8 },
  most: { warnLow: 2, warnFast: 3, warnBank: 4, bounce: 2, steep: 3 }, // per run
};
/** Higher cuts in on lower. */
const P = { CHAT: 1, INFO: 2, CALL: 3, HEIGHT: 4, EVENT: 5, WARN: 6, PULL: 7 };

const HEIGHTS = new Set([50000, 40000, 30000, 20000, 10000, 5000, 4000, 3000, 2000, 1000, 500, 400, 300, 200, 100, 50, 40, 30, 20, 10, 5]);
const WITH_SPEED = new Set([1000, 500, 200, 100]);   // not at 300: that is where the gear goes down
const NEXT_HEIGHT = { 1000: 500, 500: 400, 400: 300, 300: 200, 200: 100, 100: 50, 50: 40, 40: 30, 30: 20, 20: 10, 10: 5, 5: 0 };
const CAUTIONS = { 'PULL UP': 'warnPull', 'SINK RATE': 'warnSink', GEAR: 'warnGear', 'TAIL SCRAPE': 'warnTail', BANK: 'warnBank', SPEED: 'speed', 'LOW ENERGY': 'warnLow' };
const URGENT = { warnPull: P.PULL, warnSink: P.PULL, warnGear: P.WARN, warnTail: P.WARN };  // the ground is closer than the wheels are
const FAILS = { SB_STUCK: 'failSpeedbrake', HYD_SLOW: 'failHydraulics', HUD_FAIL: 'failHud', GUST_FRONT: 'failGust', ASYM_BRAKE: 'failBrakes' };
const SHIPS = new Set(['Columbia', 'Challenger', 'Discovery', 'Atlantis', 'Endeavour']);
const ATLANTIC = SITES.ksc.water.find((w) => w.kind === 'ocean').poly;
/** The Florida shore `n` metres north of the runway, in metres east. NaN beyond the chart. */
export function coastEast(n) {
  let best = NaN;
  for (let i = 0, j = ATLANTIC.length - 1; i < ATLANTIC.length; j = i++) {
    const a = ATLANTIC[j], b = ATLANTIC[i]; if (a[1] > n === b[1] > n) continue;
    const e = a[0] + (b[0] - a[0]) * (n - a[1]) / (b[1] - a[1]); if (!(e >= best)) best = e;      // all the sea is east of it: the first crossing from the west
  }
  return best;
}

/** Nearest recorded speed: tens, with 195 and 205 because that is where it counts. */
export function speedClip(eas) {
  const kt = eas * MS2KT; if (!(kt > 165 && kt < 315)) return null;
  if (kt >= 192.5 && kt < 197.5) return 'spd195';
  if (kt >= 202.5 && kt < 207.5) return 'spd205';
  return `spd${Math.min(310, Math.max(170, Math.round(kt / 10) * 10))}`;
}

/**
 * @param io.speak(ids, who, late)   start the sound, if there is any. late = s it had to wait after it was due
 * @param io.hush(fade)          stop it
 * @param io.seconds(ids, who)   length of a transmission; io.first(ids, who) length to the end of its first clip
 * @param io.caption(text, speaker, {hold, id})   text '' = take it away
 */
export function createComms(io, { random = Math.random } = {}) {
  let clock = 0, on = false, now = null, freeAt = 0, lastWho = '', queue = [], seq = 0;
  let run = null, mission = null;
  const said = new Map();               // key -> clock of last time spoken, this run
  const times = new Map();              // key -> times spoken, this run
  const flown = new Map();              // mission id -> runs this session

  const geo = { e: 0, n: 0 };

  const fresh = () => ({ alt: Infinity, mach: 9, eas: 0, gs: 0, x: 0, z: 0, attempt: 1, down: false, tdSink: 0, tdDown: 0, bounces: 0, skipped: false, blown: 0, scraped: false, off: false, lastSpeed: -9, lastHeight: 0,
    sight: false, slope: false, go: false, energyAt: 9, energy: '', winds: false, turnAt: 0, track: false, view: false, shake: false, shore: 0, crossed: false, coast: false, coastAt: 0, data: false, hacCall: false, hacBy: 0, saw: false, soon: false, boomAt: 0, sTurn: 0, sFor: 0, sAt: 0, sDone: false, side: 0, lost: false, steepT: 0, mark: 0, markBy: 0, final: false, finalBy: 0, nav: false, derotate: false, brakes: false, mid: false, left5: false, left2: false, over: false, first: false, stopped: false, named: -99, start: '' });

  // --- requests ----------------------------------------------------------------------------------------------------------------------------
  /** o: {prio, delay, ttl (s after due, by our clock and by the vehicle's), key, ok(state) -> still true?, hold(state) -> true to the last word, or cut off, soft: may be cut after its first clip} */
  function ask(ids, o = {}) {
    if (!on && !o.always) return false;
    if (typeof ids === 'string') ids = [ids];
    ids = ids.filter((i) => LINES[i]); if (!ids.length) return false;
    const key = o.key || ids[0]; if (cooling(key)) return false;
    if (COMMS.most[key] && (times.get(key) || 0) >= COMMS.most[key]) return false;
    for (const r of queue) if (r.key === key) return false;
    const at = clock + (o.delay || 0);
    queue.push({ ids, who: LINES[ids[0]].who, prio: o.prio || P.INFO, at, ttl: o.ttl ?? 4, from: -1, key, ok: o.ok || null, hold: o.hold || null, soft: !!o.soft, n: seq++ });
    return true;
  }
  function cooling(key) { const c = COMMS.cooldown[key]; return !!c && clock - (said.get(key) ?? -99) < c * (1 + 0.15 * (times.get(key) || 0)); } // longer each time
  function flush(below = 99) { if (queue.length) queue = queue.filter((r) => r.prio >= below); }
  function cut(fade) { if (now) { io.hush(fade); now = null; } }

  function start(r) {
    now = r; r.t0 = clock; r.end = clock + io.seconds(r.ids, r.who); r.firstEnd = clock + io.first(r.ids, r.who);
    said.set(r.key, clock); times.set(r.key, (times.get(r.key) || 0) + 1); lastWho = r.who;
    io.speak(r.ids, r.who, clock - r.at);
    let text = ''; for (const id of r.ids) text += (text ? ' ' : '') + LINES[id].text;
    io.caption(text, SPEAKER[r.who], { hold: Math.max(COMMS.captionMin, r.end - clock + COMMS.captionTail), id: r.ids[0] });
  }

  function pump(s) {
    if (now && clock >= now.end) { freeAt = now.end; now = null; }
    if (now && now.hold && !now.hold(s)) { cut(0.05); freeAt = clock; io.caption('', '', { hold: 0, id: '' }); }
    if (!queue.length) return;
    let best = null, stale = false;
    for (const r of queue) {
      if (r.at > clock) continue;
      if (r.from < 0) r.from = s.t;
      if (clock > r.at + r.ttl || s.t - r.from > r.ttl || (r.ok && !r.ok(s))) { r.dead = stale = true; continue; }
      if (!best || r.prio > best.prio || (r.prio === best.prio && r.n < best.n)) best = r;
    }
    if (stale) queue = queue.filter((r) => !r.dead);
    if (!best) return;
    if (now) {
      const over = best.prio > now.prio && (best.prio >= P.HEIGHT || now.prio <= P.CHAT) ? true : best.prio === now.prio && now.soft && clock >= now.firstEnd;
      if (!over) return;
      cut(0.05); freeAt = clock;
    } else if (clock < freeAt + (best.prio >= P.HEIGHT ? 0.06 : best.who === lastWho ? COMMS.gapSame : COMMS.gapOther)) return;
    queue.splice(queue.indexOf(best), 1); start(best);
  }

  // --- things to say ---------------------------------------------------------------------------------------------------------------------------
  const feet = (s) => (s.pos.y > 400 ? s.pos.y : s.radAlt) * M2FT;
  const flying = (s) => !s.wowMain && s.phase !== PHASE.CRASHED;
  const up = (s) => flying(s) && s.phase === PHASE.TAEM;   // still on the long way in
  const aside = (s) => wrapPi(s.guid.trackCmd - s.track);  // + = the diamond is to the right
  const chasing = (s, turn) => s.roll * Math.sign(turn) > COMMS.chaseRad;
  /** Is the shuttle where the calls say it is? On the circle that also takes a bank: whoever flies straight on is still close by for a while. */
  function onLine(s) {
    const turn = aside(s), off = Math.abs(turn);
    return Math.abs(s.guid.xtrack) < COMMS.lineM && off < COMMS.lineRad && !(s.guid.hac.active && off > COMMS.lateRad && !chasing(s, turn));
  }
  const turningIn = (s) => s.roll * s.guid.hac.dir > COMMS.rollIn;

  function height(ft, s) {
    if (!HEIGHTS.has(ft)) return;
    run.lastHeight = ft;
    const slack = ft >= 1000 ? 0.12 * ft : ft >= 100 ? 0.17 * ft : 6, ids = [`alt${ft}`];
    if (WITH_SPEED.has(ft)) {                            // only if there is room for it before the next height
      const v = speedClip(s.eas), room = (feet(s) - NEXT_HEIGHT[ft]) / Math.max(1, -s.vs * M2FT);
      if (v && room > io.seconds([ids[0], v], 'PLT') + 0.12) { ids.push(v); run.lastSpeed = clock; }
    }
    if ((ft === 3000 || ft === 2000) && s.guid.rangeToGo > COMMS.preflareM) return;   // there is no runway here to flare for
    ask(ids, { prio: ft >= 3000 ? P.CALL : P.HEIGHT, ttl: ft >= 1000 ? 2 : 0.9, soft: true, ok: (q) => flying(q) && feet(q) > ft - slack });
  }
  /** "Discovery, Houston." in front, unless we said it a moment ago. */
  function houston(ids, o) {
    const ship = mission?.orbiter; const list = Array.isArray(ids) ? ids : [ids];
    if (SHIPS.has(ship) && clock - run.named > 45) { run.named = clock; list.unshift(`call${ship}`); }
    return ask(list, { prio: P.INFO, ttl: 6, key: list[0].startsWith('call') ? list[1] : list[0], ok: (q) => flying(q) && q.pos.y > 700, ...o });
  }
  function winds(s) {
    const w = mission?.wind || {}, kt = w.kt || 0, x = s.wind.x, z = s.wind.z, n = Math.hypot(x, z) || 1;
    if ((w.gust || 0) >= 4) return 'windGusty';
    if (kt < 4.5) return 'windLight';
    if (Math.abs(x) / n > 0.62) return x > 0 ? 'windLeft' : 'windRight'; // air moving right comes from the left
    return z > 0 ? 'windHead' : 'windTail';
  }
  function goCall() {
    const r = mission?.runway, site = mission?.site, info = SITES?.[site]?.runways?.[r];
    if (info?.surface === 'lakebed') return ['go', 'rwyLake'];
    if (site === 'wsh') return ['go', 'rwySands'];
    return LINES[`rwy${r}`] ? ['go', `rwy${r}`] : ['go'];
  }
  const novel = () => run.attempt < 3; // by the third try you know which way the wind blows
  const energyCall = (e) => (e < COMMS.wellLow ? 'enWellLow' : e < COMMS.low ? 'enLow' : e > 0.4 ? 'enHigh' : 'enOn');
  function hacCall(deg, s) {                             // flight rule: error under 1,000 ft is "on"; tightened a little for a shorter circle
    const ft = s.guid.hErr * M2FT, a = Math.abs(ft), dir = ft < 0 ? 'ow' : 'igh';
    const id = a < 800 ? `on${deg}` : a < 1800 ? `slight${ft < 0 ? 'Low' : 'High'}${deg}` : `${ft < 0 ? 'l' : 'h'}${dir}${deg}`;
    houston(id, { ttl: 5, ok: (q) => flying(q) && q.pos.y > 700 && onLine(q) });
  }
  function diamond(turn, ok) { const left = turn < 0; return ask(left ? 'diaLeft' : 'diaRight', { prio: P.INFO, ttl: 3, key: 'stray', ok: (q) => ok(q) && aside(q) * (left ? -1 : 1) > COMMS.onTrack }); }
  /** Past the point where the turn begins, or beside the final: somebody who is not flying to the diamond is told where it went. */
  function stray(s) {
    if (now || queue.length || clock < COMMS.settle || clock < freeAt + 1 || cooling('stray') || feet(s) < COMMS.strayFt) return;
    const turn = aside(s); if (Math.abs(turn) > COMMS.offTrack && !chasing(s, turn) && !onLine(s)) diamond(turn, flying);
  }
  function caution(code, s) {
    let id = CAUTIONS[code]; if (!id || !flying(s) || cooling(id)) return;
    if (id === 'speed') { if (s.eas > 300 * KT2MS) id = 'warnFast'; else if (s.radAlt > 9) id = 'warnSlow'; else return; }
    if (id === 'warnGear' && s.radAlt > 250 * FT2M) return;     // 300 +/- 100 ft is on time; do not bark at 295
    if (id === 'warnLow' && s.radAlt < 150) return;
    if (id === 'warnBank' && cooling('steep')) return;
    const still = code, hot = URGENT[id];
    if (!hot && clock < COMMS.settle) return;
    ask(id, { prio: hot || P.CALL, ttl: hot ? 0.6 : 2, ok: (q) => flying(q) && q.caution === still && (id !== 'warnGear' || q.gear === GEAR.UP) });
  }

  /** The other way round the circle has become the shorter one (sim/guidance.js): the diamond and the map have just changed sides, and somebody has to say so. */
  function shortWay(s) {
    const left = aside(s) < 0; houston('shortWay', { prio: P.CALL, ttl: 8, ok: up }); run.turnAt = s.t + 40;
    ask(left ? 'diaLeft' : 'diaRight', { prio: P.CALL, ttl: 12, key: 'shortSide', ok: (q) => up(q) && aside(q) * (left ? -1 : 1) > COMMS.onTrack });
  }
  /** Above Mach 1 the caution waits for 61 degrees. The height is gone long before that. */
  function steep(s, dt) {
    const r = run; r.steepT = s.mach > 1 && !s.autopilot && Math.abs(s.roll) > COMMS.steep ? r.steepT + dt : 0;
    if (r.steepT > COMMS.steepS && !cooling('warnBank')) ask('warnBank', { prio: P.CALL, ttl: 2, key: 'steep', ok: (q) => up(q) && Math.abs(q.roll) > COMMS.steep });
  }

  /** The Florida shore, for whoever comes in from the edge of space: at the first crossing, whichever way it goes. Once per run. */
  function shore(s) {
    const r = run; if (r.coast || r.start !== 'taem' || mission?.site !== 'ksc' || (r.shore && clock < r.coastAt)) return;
    const rwy = SITES.ksc.runways[mission.runway]; if (!rwy) return; r.coastAt = clock + 0.2;
    worldToGeo(SITES.ksc, rwy, s.pos.x, s.pos.z, geo); const d = geo.e - coastEast(geo.n), side = d > 0 ? 1 : d <= 0 ? -1 : 0; // + = over the sea
    if (!side || !r.shore) { r.shore = side; return; } if (side === r.shore && !r.crossed) return; r.crossed = true;
    if (Math.abs(d) > COMMS.coastM) r.coast = true; else if (!now && !queue.length && clock > freeAt + 0.4) { r.coast = true; houston('coast', { ttl: 2 }); }
  }

  /**
   * From the edge of space to the last turn there are minutes with nothing to do but fly well. Remarks tied to a place or a speed come when they are
   * due and there is a breath of quiet; whoever has flown it twice already only hears them when it would otherwise be silent for too long.
   */
  function descent(s) {
    const r = run, quiet = now || queue.length ? 0 : clock - freeAt, turn = aside(s), off = Math.abs(turn), fast = s.mach > 1.02;
    if (r.start === 'taem' && !fast && !r.soon && s.guid.toTurn < COMMS.soonS * s.gs) { r.soon = true; if (s.guid.toTurn > (COMMS.soonS - 9) * s.gs && !s.autopilot) ask('turnSoon', { prio: P.INFO, ttl: 5, ok: (q) => up(q) && q.guid.toTurn > 20 * q.gs }); return; }
    if (r.first && !r.saw && s.t > COMMS.lookAt[0] && s.t < COMMS.lookAt[1] && quiet > 0.6 && !s.caution) { const id = sight(s); if (id) { r.saw = true; ask(id, { prio: P.CHAT, ttl: 4, ok: up }); return; } }
    if (r.sDone && quiet > 1 && !s.guid.sTurn && energyCall(s.guid.energy) === 'enOn') { r.sDone = false; r.energy = 'enOn'; houston('enOn', { ok: up }); return; }   // what the S-turn was for
    if (quiet < 3 || (r.start === 'taem' && s.guid.toTurn > 0 && s.guid.toTurn < COMMS.hushS * s.gs)) return;
    const lull = quiet > COMMS.lull[novel() ? 0 : 1], due = lull || (novel() && quiet > COMMS.breath);
    if (due && off > (lull ? COMMS.onTrack * 2 : COMMS.offTrack) && s.t > r.turnAt && !s.guid.sTurn && s.t > r.sAt + 12) { r.turnAt = s.t + 40; r.track = false; diamond(turn, up); return; }
    if (due && !r.view && mission?.id === 'sts-135' && s.mach < 1.8 && s.mach > 1.2) { r.view = true; ask('lastView', { prio: P.CHAT, ttl: 4, ok: up }); return; }
    if (due && !r.shake && s.mach < 1.1 && fast && s.buffet > 0.12) { r.shake = true; ask('shake', { prio: P.CHAT, ttl: 3, ok: (q) => up(q) && q.buffet > 0.1 }); return; }
    if (due && !r.saw && s.t > 24 && s.mach > 1.55 && !s.caution) { r.saw = true; const id = sight(s); if (id) { ask(id, { prio: P.CHAT, ttl: 4, ok: up }); return; } }
    if (!lull || r.lost) return;
    if (off < COMMS.onTrack && !r.track && s.guid.energy > COMMS.low) { r.track = true; houston('track', { ok: up }); return; }
    if (!r.data && off < COMMS.offTrack && !s.failures.length && !s.caution && s.guid.energy > COMMS.low && s.guid.energy < 0.6) { r.data = true; houston('data', { ok: up }); return; }
    r.energy = energyCall(s.guid.energy); houston(r.energy, { ok: up });
  }

  /** What there is to see from up there today, true in the picture. '' = nothing worth a word. */
  function sight(s) {
    const m = mission || {}, h = m.timeOfDay; if (night(m)) return h > 20.3 || h < 3.8 ? 'seeStars' : '';   // not into a dawn, which takes them away
    if (m.site === 'edw') return (m.clouds?.cover || 0) < 0.3 && m.visibilityM >= 30000 && Math.abs(wrapPi(Math.atan2(-s.pos.x, s.pos.z) - s.track)) < 0.75 ? 'seeLakes' : '';   // through clean air, without a lid of cloud, and ahead
    return h > 8.4 && h < 16 && feet(s) > 70000 ? 'seeDark' : '';   // with the sun low it is merely blue
  }
  /** Much too high for a short turn: the map asks for a swing to the side, and so does the pilot. Once out, and once back if it was flown. */
  function sTurn(s, dt) {
    const r = run, g = s.guid.sTurn; r.sFor = g ? r.sFor + dt : 0;
    if (!r.sTurn) { if (r.sFor > 1.2 && s.t > 8) { r.sTurn = g; ask(g < 0 ? 'sLeft' : 'sRight', { prio: P.CALL, ttl: 9, ok: (q) => up(q) && q.guid.sTurn !== 0 }); } return; }
    if (g) r.sAt = s.t; else if (r.sAt && s.t - r.sAt > 0.6 && s.t - r.sAt < 5 && -aside(s) * r.sTurn > 0.2) { r.sAt = s.t - 6; r.sDone = true; ask('sBack', { prio: P.CALL, ttl: 4, ok: up }); }
  }

  const settling = (s) => s.vs < COMMS.climbMs;

  /** Calls that depend on where we are rather than on an event. Runs every frame: comparisons only. */
  function watch(s, dt) {
    const r = run, ft = feet(s), kt = s.eas * MS2KT, gs = s.gs * MS2KT;
    if (flying(s) && r.alt < 1e9) {
      if (r.start === 'taem') {
        if (r.alt > 50000 && ft <= 50000) height(50000, s);
        if (r.alt > 40000 && ft <= 40000 && !now && !queue.length && clock > freeAt + 9) height(40000, s);
      }
      if (r.alt > 30000 && ft <= 30000) height(30000, s);
      if (r.alt > 20000 && ft <= 20000) height(20000, s);
      if (r.alt > 10000 && ft <= 10000) height(10000, s);
      if (r.alt > 4000 && ft <= 4000) height(4000, s);
      if (r.alt > 5 && ft <= 5 && s.vs < 0) height(5, s);
      if (r.mach > 2 && s.mach <= 2 && s.mach > 1.8 && !said.has('mach2')) ask('mach2', { prio: P.CALL, ttl: 3, ok: (q) => q.mach > 1.85 });
      if (r.mach > 1.5 && s.mach <= 1.5 && s.mach > 1.4 && r.start === 'taem' && !said.has('mach15')) ask('mach15', { prio: P.CALL, ttl: 3, ok: (q) => q.mach > 1.4 });
      if (s.caution) caution(s.caution, s);
      if (r.start === 'taem') {
        if (r.side && r.side !== s.guid.hac.dir && s.phase === PHASE.TAEM) shortWay(s); r.side = s.guid.hac.dir;
        if (s.guid.lost && !r.lost) { r.lost = true; flush(P.CALL); houston('enWellLow', { prio: P.CALL, ttl: 10 }); }   // the runway is out of reach
        steep(s, dt);
      }

      // Houston, while there is still time to listen.
      if (s.phase === PHASE.TAEM && s.t > r.energyAt && s.mach > 1.05 && !r.lost && !now && clock > freeAt + 6) {
        r.energyAt = s.t + 48; const e = energyCall(s.guid.energy); // the same news twice is not news: use the time for the weather
        if (e !== r.energy) { r.energy = e; houston(e); } else if (!r.winds && novel() && r.start !== 'taem') { r.winds = true; houston(winds(s)); }
      }
      if (s.phase === PHASE.TAEM || s.phase === PHASE.HAC) shore(s);
      if (s.phase === PHASE.TAEM) { sTurn(s, dt); descent(s); }
      if (!r.hacCall && !r.lost && s.phase === PHASE.TAEM && s.mach < 0.97) { r.hacCall = true; const e = energyCall(s.guid.energy), just = clock - (said.get('enOn') ?? -99) < 30; houston(e === 'enOn' && onLine(s) ? (just ? ['enHac'] : ['enOn', 'enHac']) : [e], { delay: 2.4, key: 'enHac' }); }
      if (r.boomAt && s.t > r.boomAt && !now && !queue.length && clock > freeAt + 2) { const late = s.t > r.boomAt + 25; r.boomAt = 0; if (!late && onLine(s)) houston('booms', { ttl: 3 }); }
      if (s.phase === PHASE.HAC && r.start === 'taem' && !r.winds && novel() && !now && !queue.length && clock > freeAt + 12 && ft < 38000 && onLine(s)) { r.winds = true; houston(winds(s)); }   // on the circle there is a lull, and the weather down there begins to matter
      const settled = s.phase === PHASE.PREFINAL || s.phase === PHASE.OGS;
      if (r.hacBy) { if (clock > r.hacBy) r.hacBy = 0; else if (turningIn(s) && onLine(s)) { r.hacBy = 0; ask('hac', { prio: P.CALL, ttl: 4, ok: onLine }); } }
      if (r.markBy) { if (clock > r.markBy) r.markBy = 0; else if (turningIn(s) && onLine(s)) { r.markBy = 0; hacCall(r.mark, s); } }
      if (r.final && !(settled && s.guid.hac.turnRemaining > COMMS.rollOut)) { r.final = false; if (settled) r.finalBy = clock + COMMS.rollOutS; }
      if (r.finalBy) { if (clock > r.finalBy) r.finalBy = 0; else if (onLine(s)) { r.finalBy = 0; ask('final', { prio: P.CALL, ttl: 4, ok: onLine }); } }
      if (s.phase === PHASE.HAC || settled) stray(s);
      if (!r.go && !r.lost && settled && !r.final && !r.finalBy && onLine(s) && ft > 5200 && clock > (r.start === 'hac' ? 2 : 3.4)) { r.go = true; houston(!r.winds && novel() ? [...goCall(), winds(s)] : goCall(), { key: 'go', delay: r.start === 'hac' ? 2.2 : 0, ok: (q) => flying(q) && q.pos.y > 1300 && onLine(q) }); }
      if (!r.sight && settled && ft > 2600 && ft < (mission?.clouds?.cover > 0.55 ? (mission.clouds.baseM || 1e9) * M2FT - 150 : 1e9) && clock > 8.5 && Math.abs(s.track) < 0.3 && s.pos.z > 0) {
        r.sight = true; const lake = SITES?.[mission?.site]?.runways?.[mission?.runway]?.surface === 'lakebed';
        ask(night(mission) ? 'sightNight' : lake ? 'sightLake' : 'sight', { prio: P.CHAT, ttl: 5, ok: (q) => flying(q) && feet(q) > 2400 });
      }
      if (!r.slope && s.phase === PHASE.OGS && ft < 8200 && ft > 5600 && Math.abs(s.guid.hErr) < 35 && Math.abs(s.guid.xtrack) < 50 && clock > 14) { r.slope = true; ask('onSlope', { prio: P.CHAT, ttl: 3, ok: (q) => feet(q) > 5400 }); }
      if (r.nav && ft < 7000) { r.nav = false; ask('failNav', { prio: P.CALL, ttl: 6 }); }
      // Between two heights in the flare there is room for a speed.
      if (ft < 100 && ft > 6 && s.vs < 0 && !now && !queue.length && clock - r.lastSpeed > COMMS.speedEvery) {
        const next = NEXT_HEIGHT[r.lastHeight] ?? 0, room = (ft - next) / Math.max(0.5, -s.vs * M2FT), v = speedClip(s.eas);
        if (v && room > 1.15) { r.lastSpeed = clock; ask(v, { prio: P.CALL, ttl: 0.4, key: 'speed', ok: flying }); }
      }
    } else if (s.wowMain && r.down) {
      if (!r.derotate && !s.wowNose && r.eas > 188 && kt <= 188 && kt > 170) { r.derotate = true; ask('derotate', { prio: P.CALL, ttl: 1.2, ok: (q) => !q.wowNose }); }
      if (!r.brakes && s.wowNose && gs < 141 && gs > 112 && r.gs >= 112) { r.brakes = true; if (s.brake < 0.12) ask(gs > 131 ? 'brakes' : 'brakesNow', { prio: P.CALL, ttl: 1.2, key: 'brakes', ok: (q) => q.brake < 0.2 }); }
      const len = SITES?.[mission?.site]?.runways?.[mission?.runway]?.length || 4572, along = -s.pos.z, left = (len - along) * M2FT;
      if (!r.off) {
        if (!r.mid && along > len / 2) { r.mid = true; if (gs > 70 && r.tdDown < len / 2 - 150) ask('midfield', { prio: P.CALL, ttl: 1.5 }); }
        if (!r.left5 && left < 5000) { r.left5 = true; if (gs > 90) ask('left5000', { prio: P.CALL, ttl: 1.5 }); }
        if (!r.left2 && left < 2000) { r.left2 = true; if (gs > 55) ask('left2000', { prio: P.EVENT, ttl: 1.2 }); }
        if (!r.over && left < 0) { r.over = true; if (gs > 12) ask('overrun', { prio: P.EVENT, ttl: 1.5 }); }
      }
    }
    if (r.down) {                                        // like record.skipHigh: under the lower of the two main wheels
      const h = s.radAlt - VEHICLE.track / 2 * Math.abs(Math.sin(s.roll));
      if (r.skipped && h > COMMS.skipM) { r.skipped = false; const vs = s.vs + 0.1; if (s.gs > 40) ask('bounce', { prio: P.EVENT, ttl: 0.8, ok: (q) => settling(q) && q.vs < vs && !q.wowMain, hold: settling }); } // a moment later it shows: a skip slows down, a pull does not
    }
    if (s.scrape > 0) r.scraped = true;
    r.alt = ft; r.mach = s.mach; r.eas = kt; r.gs = gs; r.x = s.pos.x; r.z = s.pos.z;
  }

  function touchdown(d, s) {
    const r = run, first = !r.down; flush(); r.skipped = false;
    if (first) { r.down = true; r.tdSink = d.sink || 0; r.tdDown = d.downrange || 0; cut(0.04); freeAt = clock; ask((d.sink || 9) < 0.32 ? 'touchdownSoft' : 'touchdown', { prio: P.EVENT, ttl: 0.6, key: 'touchdown' }); }
    r.tdSink = Math.max(r.tdSink, d.sink || 0);
  }

  function stopped() {
    const r = run; if (r.stopped) return; r.stopped = true;
    cut(0.12); flush(); freeAt = clock;
    const at = COMMS.stopSilence, site = mission?.site, rw = SITES?.[site]?.runways?.[mission?.runway], len = rw?.length || 4572, over = rw?.overrun ?? 300;
    const out = Math.abs(r.x) > (rw?.width || 91.4) / 2 + 1 || -r.z < -over || -r.z > len + over; // where the shuttle stands now; r.off = it has been there
    const whole = !r.off && !r.over && !r.blown && !r.scraped && r.tdDown >= 0 && r.tdSink < COMMS.hardMs;
    const nice = whole && !r.bounces && r.tdSink < 1.1 && r.tdDown > 330 && r.tdDown < 1150, ship = SHIPS.has(mission?.orbiter) ? [`call${mission.orbiter}`] : [];
    ask('wheelsStop', { prio: P.INFO, delay: at, ttl: 8 });
    const home = site === 'ksc' ? 'stopFlorida' : site === 'edw' ? 'stopCalifornia' : 'stopSands';
    const reply = out ? 'stopAway' : mission?.id === 'sts-135' ? (whole ? 'stopLast' : 'stopHome') : nice && random() < 0.6 ? 'stopNice' : random() < 0.6 ? home : 'stopHome';
    ask([...ship, 'copyStop', reply], { prio: P.INFO, delay: at + 2.1, ttl: 12, key: 'stop' });
  }

  function crashed() {
    if (run.stopped) return; run.stopped = true;
    cut(0.03); flush(); freeAt = clock;
  }

  function event(ev, s) {
    if (!on || !run || !ev) return;
    const d = ev.data || {};
    switch (ev.type) {
      case EV.ALT_CALL: height(d.ft, s); if (d.ft === 2000 && s.gear === GEAR.UP) ask('gearArmed', { prio: P.CALL, delay: 1.7, ttl: 1.5, ok: (q) => flying(q) && feet(q) > 1150 && q.gear === GEAR.UP }); break;
      case EV.MACH1: ask('mach1', { prio: P.CALL, ttl: 4 }); if (run.start === 'taem' && novel()) run.boomAt = s.t + COMMS.boomS; break;
      case EV.HAC_START: if (clock > 1.5) run.hacBy = clock + COMMS.rollInS; break;
      case EV.HAC_180: if (s.guid.hac.turnRemaining > 2.75) { run.mark = 180; run.markBy = clock + COMMS.markS; } break; // some runs begin further round than this
      case EV.HAC_90: if (s.guid.hac.turnRemaining > 1.25) { run.mark = 90; run.markBy = clock + COMMS.markS; } break;
      case EV.PHASE: if (d.to === PHASE.PREFINAL && d.from === PHASE.HAC) run.final = true; break;   // 12 s of turn to go: watch() waits for the roll-out
      case EV.GEAR_MOVING: queue = queue.filter((r) => r.key !== 'warnGear' && r.key !== 'gearArmed'); if (now && now.key === 'warnGear') cut(0.05); ask('gearComing', { prio: P.CALL, ttl: 1.6 }); break;
      case EV.GEAR_LOCKED: ask('gearDown', { prio: P.CALL, ttl: 2.2, ok: (q) => !q.wowMain }); break;
      case EV.TOUCHDOWN: touchdown(d, s); break;
      case EV.BOUNCE: run.bounces++; run.skipped = true; break;   // watch() sees whether it is one worth a word
      case EV.NOSE_DOWN: queue = queue.filter((r) => r.key !== 'derotate'); ask('noseDown', { prio: P.CALL, ttl: 1.3 }); break;
      case EV.CHUTE_DEPLOY: ask('chute', { prio: P.CALL, ttl: 0.9 }); break;
      case EV.CHUTE_FULL: ask('chuteGood', { prio: P.CALL, ttl: 1.6 }); break;
      case EV.CHUTE_FAIL: ask('chuteFail', { prio: P.EVENT, ttl: 2, delay: 0.7 }); break;
      case EV.CHUTE_JETT: ask('chuteAway', { prio: P.CALL, ttl: 2.5 }); break;
      case EV.SPEED_CALL: if (run.attempt < 3 || (d.kt !== 80 && d.kt !== 20)) ask(`kt${d.kt}`, { prio: P.CALL, ttl: 0.8, ok: (q) => Math.abs(q.gs * MS2KT - d.kt) < 10 }); break;
      case EV.TIRE_BLOWN: if (!run.blown++) ask('tyre', { prio: P.EVENT, delay: 0.35, ttl: 1.6 }); break;
      case EV.OFF_RUNWAY: if (!run.off) { run.off = true; if (d.surface !== 'lakebed' && s.gs > 5) ask('offRunway', { prio: P.EVENT, ttl: 1.5 }); } break;
      case EV.CAUTION: caution(d.code, s); break;
      case EV.FAILURE:
        if (d.code === 'NAV_BIAS') run.nav = true;
        else if (d.code === 'GEAR_LATE') ask('gearSlow', { prio: P.CALL, delay: 4.2, ttl: 3, ok: (q) => q.gear === GEAR.TRANSIT });
        else if (FAILS[d.code]) ask(FAILS[d.code], { prio: P.EVENT, delay: 0.75, ttl: 4 });
        break;
      case EV.WHEELS_STOP: stopped(); break;
      case EV.CRASH: crashed(); break;
      default:
    }
  }

  return {
    event,
    /** reading: the coach has a line up that the player should get to read. Whatever can wait for it does, and does not grow old meanwhile. */
    update(s, dt, reading = false) {
      if (!(dt > 0)) return;
      clock += dt; if (reading && !now) { freeAt = clock; for (const r of queue) if (r.prio < P.HEIGHT && r.at <= clock) { r.at += dt; if (r.from >= 0) r.from = s.t; } }
      if (on && run && s && !run.stopped) watch(s, dt);
      if (now || queue.length) pump(s);
    },
    startRun(m) {
      cut(0.05); queue = []; said.clear(); times.clear(); on = true; mission = m || null; clock = 0; freeAt = 0; lastWho = ''; run = fresh(); io.caption('', '', { hold: 0, id: '' });
      const id = m?.id || '', far = m?.from === 'long', slot = far ? `${id}@long` : m?.practiceOf || id, n = (flown.get(slot) || 0) + 1, start = m?.start?.preset || 'final'; flown.set(slot, n); run.start = start; run.attempt = n;
      if (start === 'taem') { run.energyAt = 16; run.first = n === 1; }
    },
    /** The app closed the run. Usually WHEELS_STOP or CRASH has been here first. */
    endRun(record) { if (on && run && record) { if (record.outcome === 'crash') crashed(); else if (record.stop) stopped(); } },
    /** One line because somebody asked for it. Outside a run only with force: the audition page. */
    say(id, force = false) { return (on || force) && LINES[id] ? ask(id, { prio: P.EVENT, ttl: 4, key: `say:${id}`, always: force }) : false; },
    /** Menus and replays: nobody talks. */
    quiet() { cut(0.06); queue = []; on = false; io.caption('', '', { hold: 0, id: '' }); },
    pause() { cut(0.05); },
    get speaking() { return now ? now.ids[0] : ''; }, get talking() { return !!now; }, get queued() { return queue.length; }, get clock() { return clock; },
  };
}

function night(m) { const h = m?.timeOfDay; return typeof h === 'number' && (h < 5.6 || h > 18.9); }
