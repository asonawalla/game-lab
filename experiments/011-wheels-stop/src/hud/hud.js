// The head-up display. Follows the real symbology and moding (docs/research/hud.md) with a few deliberate changes,
// all because a monitor is not a cockpit:
//   * text and symbols are about twice their true angular size, while everything that points at the world stays 1:1;
//   * the marker is always the true velocity vector. In TAEM/HAC the ring is a square, as in the real caged mode, and
//     the diamond then shows *bank* error, which is far easier to fly than a track error;
//   * the diamond is "quickened" (see drawDiamond), so that simply chasing it with a keyboard flies a good approach;
//   * digits round to the nearest step instead of truncating, so a call at 2,000 ft finds 2000 on the glass;
//   * below 200 ft a "ground rush" cue replaces the depth perception a flat screen cannot give (see drawGround);
//   * she may leave the runway again: after a skip the flying symbols come back until the next contact (see grounded).
//
// On a phone (setLayout) everything stands where shared/layout.js leaves room for it, in one of two dresses. FULL, on an open one, is the display described above with lettering
// that does not shrink below what can be read in the hand. SMALL, on a closed one, has fewer things, larger: no tapes, no ladder, no scales; speed and height ride beside the
// flight path symbol all the way down, and the words keep to the edges. On a desk (DESK) nothing of this applies, and every number is what it was.
import * as THREE from 'three';
import { clamp, damp, invLerp, lerp, smoothstep } from '../shared/math.js';
import { CHUTE, EV, GEAR, PHASE } from '../shared/state.js';
import { DEG, G0, M2FT, M2NM, MS2KT, RAD } from '../shared/units.js';
import { floodAt } from '../world/shade.js';
import { DeckScreen } from './deck.js';
import { Hsi } from './hsi.js';
import { Projector } from './project.js';
import { skyLight } from './sky.js';
import { COLOR, Strokes } from './strokes.js';

const { GREEN, HOT, AMBER, STANDBY } = COLOR;

/** Everything that shapes the feel. Lengths are px at 720p (layout scale 1), angles deg, altitudes ft, speeds kt. */
export const HUD_TUNE = {
  tapeX: 268, tapeHalf: 124, tapeUnit: 42,  // 42 px per 10 kt / 1000 ft is the true 3.1 deg at a 50 deg field of view
  mach: [0.94, 0.97],                       // below the first the Mach number is gone, from the second it is all there
  conventionalTape: false,                  // the real airspeed tape runs downward ("push to go faster")
  belowNose: 5,                             // the real field of view is centred 5 deg under the nose
  fieldMin: 0.44, fieldMax: 0.53,           // ...but its centre stays in this band of the screen whatever the camera does
  bankGain: 2.6,                            // px of diamond per deg of bank error in TAEM/HAC
  // s; the diamond gives credit for the turn and pull already under way (see drawDiamond). leadTrack must cover the roll-in, the turn and the
  // eye behind it. Whoever simply chases the diamond from up to 1,000 ft beside the final loses 37 of 56 at 1.6, in ever wider swings, 2 at 2.75
  // and none from 3.0 to 4.0; 3.5 keeps clear of the edge and is back on the centreline soonest (tests/hud)
  leadTrack: 3.5, leadGamma: 0.75,
  leadTrackLow: 1.0,                        // s added to leadTrack near the ground, where wings level matters more than the last metre of centreline
  ring: 10, wing: 27,
  digits: 18, digitsX: 64, digitsY: -18,    // speed/altitude riding with the marker
  digitsPush: 36,                           // px the diamond may push them outward before it goes behind them
  digitsBelowFt: 1000,                      // tapes hand over to those digits here
  gsScaleFt: 5000, gsScaleLowFt: 500,       // glideslope pointer full scale above 10,000 / below 5,000 ft
  groundFadeInFt: 190, groundFullFt: 150,   // ground rush cue
  groundPx50: 84, groundPower: 0.6,         // gap between wheels and ground bars: 84 px at 50 ft, (h/50)^0.6
  groundLookahead: 2, sinkLead: 0.8,        // s; the arrow tip is where the ground will be then, crediting the pull under way
  flareRise: 8,                             // deg below the glideslope where the flare triangles start their climb
  decelMax: 16,                             // ft/s2 full scale
  nightDim: 0.42,
  floodLow: 90, floodHigh: 300,             // m: below this the floodlit concrete fills the glass and the night dimming is taken back
  floodAhead: 140,                          // m ahead of the wheels: the concrete you see behind the digits
  skyDark: 0.12, skyBright: 0.4,            // luminance of the sky behind the glass: below the first the night dimming is whole (the darkest nights have 0.06), above the second it is gone
  behindText: 0.22,                         // ink left of a line where it passes behind digits
  caution: -122, cautionTouch: -150,        // px from the middle of the field to the caution box: over the flight path; higher while the numbers of the touchdown stand there
  cautionLow: 138, cautionLowChase: 66,     // the other place, under the flight path, for when the runway is up there. In the chase view above the orbiter's tail
  cautionGap: 1,                            // s; a caution that comes back sooner takes the same place again
  tdHold: 4, tdFade: 0.6,                   // s the touchdown numbers stay, and take to go
  swap: 0.12,                               // s for the flying symbols to go, and then as long again for the rollout ones to come. Never both at once
  hopFt: 3, hopS: 0.3,                      // wheels higher than this for longer than this after a touchdown: she is flying again
  orbiter: 0.26,                            // rad from her middle to the wing tips in the chase view, and a little air: text keeps clear of that
  failSeen: 3,                              // s; a failure clock past the whole flicker, for a display that was dead before it was first drawn
  speedMid: 300,                            // kt; a SPEED caution above this means too fast
  hand: {                                   // on a phone. px are real CSS px here, not layout units
    full: { fit: [640, 400], scale: [0.8, 1.25], digit: 13, label: 10.5, tapeX: [222, 201] /* inside the posts of the glass: between two thumbs, and above a deck, where the window ends sooner. The ladder makes room by as much as they come in */, foot: [0.88, 14] /* of the height of the window above a deck: there the glass ends, and so far above that, in layout units, stands the last row */, lift: 12 /* px: off the lower edge of the glass. Between two thumbs that means the wind, above a deck the whole last row, the wind first */, end: 0.788 /* of the height of the window between two thumbs: there the glass ends, less a px or two. In a low one the wind goes up for it, and its arrow and its number move together. tests/hud measures it */, tight: 16 /* px from that row to the units at the feet of the tapes */ },
    small: { fit: [400, 300], scale: [0.8, 1], digit: 13, label: 10.5, ground: 0.78 /* of groundPx50: the whole of it would end under the caption */, lift: 20 /* px of the last row between two thumbs: from the lamps up to the edge of the glareshield, where it can be read */, gus: 0.82 /* of the width: right of that somebody hangs in the window of the upright cockpit, and the first row ends before him */, dash: 40 /* px: a piece of the horizon before him that is shorter than this is none */, glass: [0.34, 0.879, 9, 14] /* above a deck the last row stands in the lower corners of the glass: half of its width as a part of that of the window, where it ends as a part of the height, and px from there to the letters and to their middle. tests/hud measures it */ },
    ring: 1.24,                             // of the travel of the stick: as far as what is painted around it goes, and a little air
    edge: 6,                                // from the edge of the free field to the first letter
    hint: [38, 68, 0.22],                   // the strip along the upper edge that belongs to the hints of the page (one line, two lines; of the height of the view)
    rows: 26,                               // from the row of the gear to the row of the cautions, layout units
    lowCaution: 100, landCaution: -64,      // layout units: under the flight path, and under the numbers of the touchdown
    bar: [90, 148, 480],                    // px at the foot of the whole window where a replay has its bar: one row of buttons, or two in a window narrower or lower than this
  },
};
const DESK = 0, FULL = 1, SMALL = 2, FREE = 1e9;
const T = HUD_TUNE;

const RANK = { TAEM: 0, HAC: 1, PREFINAL: 2, OGS: 3, PREFLARE: 4, IGS: 5, FLARE: 6, ROLLOUT: 7, STOPPED: 8, CRASHED: 9 };
const DEFAULT_RUNWAY = { length: 4572, width: 91.4 };
const DEFAULT_OPTS = {};

/** Height of what a replay puts at the foot of a phone's window, CSS px. */
export const barOf = (w, h) => { const b = T.hand.bar; return Math.min(w, h) < b[2] ? b[1] : b[0]; };
/** Clamp that also swallows NaN: tape loops must stay bounded whatever arrives. */
const sane = (x, lo, hi) => (x > lo ? (x < hi ? x : hi) : lo);
/** Coarse far up, every foot in the last fifty, like the real display; but to the nearest step, and 100 ft steps already from 3,000. */
export function stepAltitude(ft) {
  const s = ft >= 3000 ? 200 : ft >= 400 ? 100 : ft >= 50 ? 10 : 1;
  return Math.max(0, Math.round(ft / s) * s);
}
/** How much of the Mach number is to be seen: none of it below the speed of sound. */
const machInk = (st) => smoothstep(T.mach[0], T.mach[1], sane(st.mach, 0, 9));
/** The sim says SPEED for both ends (the replay format has no room for more codes); the glass says which. */
export const cautionText = (st) => (st.caution === 'SPEED' ? (st.eas * MS2KT < T.speedMid ? 'SPEED LOW' : 'SPEED HIGH') : st.caution);
/** What everybody wants to know the moment the wheels touch, in the rounding of the landing page. */
const sinkText = (ms) => `${(Math.max(0, ms) * M2FT).toFixed(1)} FT/S`;
const downText = (m) => `${String(Math.round(m * M2FT)).replace(/\B(?=(\d{3})+$)/g, ',')} FT`;
/** Tape coordinate in label steps: 50 ft each to 500, 100 ft to 1000, then 1000 ft. Continuous, so the tape never jumps. */
const altToTape = (ft) => (ft < 500 ? ft / 50 : ft < 1000 ? 10 + (ft - 500) / 100 : 15 + (ft - 1000) / 1000);
const tapeToAlt = (u) => (u < 10 ? u * 50 : u < 15 ? 500 + (u - 10) * 100 : 1000 + (u - 15) * 1000);
/** Wheel-to-ground distance on the glass. The power law makes an ideal (exponential) flare settle smoothly
 *  and an unflared approach visibly accelerate, the way the ground really comes up at you. */
const groundGap = (ft) => T.groundPx50 * Math.pow(Math.max(ft, 0) / 50, T.groundPower);

class Hud {
  constructor() {
    this.g = new Strokes(1536);
    this.p = new Projector();
    this.hsi = new Hsi(); this.deck2 = new DeckScreen();
    this.scene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.add(this.g.group);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); // unused by the shader; render() needs one
    /** Screen areas in CSS px so that UI can keep captions and hints clear of them. */
    this.layout = { scale: 1, map: { x: 0, y: 0, w: 0, h: 0 }, field: { x: 0, y: 0, w: 0, h: 0 }, backup: { x: 0, y: 0, w: 0, h: 0 } };
    /** Where the two symbols that matter were drawn last (CSS px), for tutorial callouts. */
    this.marker = { x: 0, y: 0 }; this.diamond = { x: 0, y: 0 };
    this.w = 1280; this.h = 720; this.dpr = 1; this.s = 1; this.cx = 640; this.fy = 335; // w, h: the view, which on a touched phone may be only the upper part of the canvas
    this.cw = 1280; this.ch = 720; this.hands = null; this.held = false;      // the canvas; the touch layout (shared/layout.js) or null; is this a phone at all
    // The dress, and what it brings: least cap heights of numbers and words; edges that lettering keeps to, between the thumbs (e) and further up, where there are none (b);
    // the row under the hints and the last row; tapes. On a desk all of them are out of reach.
    this.kit = DESK; this.leastDigit = 0; this.leastLabel = 0; this.eL = -FREE; this.eR = FREE; this.eT = -FREE; this.eB = FREE; this.bL = -FREE; this.bR = FREE; this.rowT = -FREE; this.rowB = FREE; this.cL = -FREE; this.cR = FREE; this.tapeX = T.tapeX; this.foot = 0; this.thumbs = FREE; // thumbs: from this height down they take the sides
    this.close = false; this.boxS = 30; this.boxA = 37; this.reach = FREE; this.onDeck = false;    // half widths of the boxes on the tapes; how far down their outer pointers may go; is the map a screen in the flight deck
    this.narrow = 0; this.rungL = 214; this.rungN = 204; this.wordL = -FREE; this.wordR = FREE; this.wordY = FREE;                     // layout units by which the ladder has come in with the tapes; the last row in the cockpit of a closed phone, in the corners of the glass
    this.clock = 0; this.lastT = -1; this.mode = ''; this.snap = true; this.eventFail = false; this.failT = 0;
    // smoothed quantities
    this.boot = 0; this.tapes = 0; this.ladder = 0; this.overlay = 0; this.map = 0; this.ground = 0;
    this.steer = 0; this.tri = -20 * RAD; this.triOn = 0; this.ogs = -20 * RAD; this.idle = 1; this.sink = 0; this.gate = 0; this.pull = 0; this.decel = 0; this.wind = 0;
    this.glare = 0; this.hole = 0; this.sx = 0; this.sy = 0; this.sh = 0; this.ax = 0; this.ay = 0; this.ah = 0;
    // which of the two sets is on the glass: deck runs from -1 (flying) to 1 (rolling), and at 0 neither is there
    this.down = false; this.nosed = false; this.hopT = 0; this.deck = -1; this.air = 1; this.roll = 0; this.land = false;
    // window timers
    this.word = ''; this.wordT = 9; this.gearDownT = 9; this.gearWas = -1; this.autoWas = null; this.autoT = 0; this.chuteWas = 0; this.chuteT = 9; this.capture = false;
    // the first touchdown of the run: words, sim time, and the ink they were drawn with last
    this.touch = ''; this.touchFt = ''; this.touchAt = 0; this.touchLeft = 1; this.touchInk = 0;
    this.rwy = DEFAULT_RUNWAY; this.cautionY = T.caution; this.cautionW = 0; this.cautionT = 9; // where the caution box is, how wide, and s since it was there
    // marker, in px
    this.vx = 0; this.vy = 0; this.vOut = false; this.riding = false; this.tx = 1; this.ty = 0; this.nav = 0;
    this.lx = 0; this.ly = 0; this.lOut = false; this.lnx = 0; this.lny = 0; // result of limit()
    this.wax = 0; this.way = -1;                                               // result of feelWind()
    this.f0 = 0; this.f1 = 0; this.f2 = 0; this.f3 = 0;                       // field rectangle
    this.resize(1280, 720, 1);
  }

  /** w, h in CSS px; dpr = the renderer's actual pixel ratio (may be below 1 with dynamic resolution). */
  resize(w, h, dpr = 1) { this.cw = Math.max(1, w); this.ch = Math.max(1, h); this.dpr = dpr || 1; this.place(); }
  /** hands = the touch layout while thumbs fly, null when the whole window is the view and there is nothing on the glass to keep clear of. foot = px at the lower edge of the window where the phone wants nothing: a replay's bar stands on them. */
  setLayout(hands, held = !!hands, foot = 0) { this.hands = hands; this.held = held; this.foot = foot; this.place(); }
  place() {
    const H = this.hands, w = H ? H.view.w : this.cw, h = H ? H.view.h : this.ch;
    if (w !== this.w || h !== this.h) this.snap = true; // a pixel ratio change alone (dynamic resolution) must go unnoticed
    this.w = w; this.h = h; this.cx = this.w / 2;
    if (this.held) { this.placeHand(); return; }
    const s = this.s = clamp(Math.min(this.w / 1180, this.h / 720), 0.5, 8);
    this.g.setSize(this.cw, this.ch, this.dpr, s);
    if (this.kit !== DESK) { this.kit = DESK; this.leastDigit = this.leastLabel = 0; this.eL = this.eT = this.bL = this.cL = this.rowT = -FREE; this.eR = this.eB = this.bR = this.cR = this.rowB = this.reach = FREE; this.tapeX = T.tapeX; this.boxS = 30; this.boxA = 37; this.narrow = 0; this.rungL = 214; this.rungN = 204; this.onDeck = this.close = false; }
    const L = this.layout, m = 18 * s, size = 204 * s;
    L.scale = s;
    L.map.w = L.map.h = size; L.map.x = this.w - size - m; L.map.y = this.h - size - m;
    L.field.w = 600 * s; L.field.h = 410 * s; L.field.x = this.cx - 300 * s; L.field.y = this.h * 0.485 - 190 * s;
    this.placeBackup(this.mode === 'chase');
  }
  /** On a phone. Text keeps to what the layout calls free; symbols that point at the world may go a little further. */
  placeHand() {
    const H = this.hands, P = T.hand, w = this.w, h = this.h, e = P.edge, small = H ? H.small : Math.min(w, h) < 480, K = small ? P.small : P.full, L = this.layout;
    this.kit = small ? SMALL : FULL; this.leastDigit = K.digit; this.leastLabel = K.label;
    const fw = H ? H.field.w : w - 16, fh = H ? H.field.h : Math.min(h - 16, w * 0.8), s = this.s = clamp(Math.min(fw / K.fit[0], fh / K.fit[1]), K.scale[0], H || small ? K.scale[1] : 1.05);
    this.g.setSize(this.cw, this.ch, this.dpr, s, true);
    const wide = H && H.mode === 'wide';
    if (!H) { this.bL = this.eL = 10; this.bR = this.eR = w - 10; this.eT = 8; this.eB = h - barOf(w, h) - this.foot; }
    else if (wide) { const S = H.stick, r = P.ring * S.r, left = S.x < w / 2; this.eL = Math.max(H.caption.x, left ? S.x + r : 0); this.eR = Math.min(H.caption.x + H.caption.w, left ? w : S.x - r); this.eT = H.field.y; this.eB = H.field.y + H.field.h; this.bL = H.field.x; this.bR = H.map.x + H.map.w; } // beside the field on the left are buttons and warning lights, on the right only the map, further up
    else { this.bL = this.eL = H.field.x; this.bR = this.eR = H.field.x + H.field.w; this.eT = H.field.y; this.eB = H.field.y + H.field.h; }
    this.thumbs = wide ? Math.min(H.auto.y, H.stick.y - P.ring * H.stick.r) - 14 : FREE; this.rowT = this.eT + clamp(P.hint[2] * h, P.hint[0], P.hint[1]) + 9 * s; this.rowB = this.eB - e - 8 * s - (wide && small ? K.lift : 0);
    // the first row begins beside the buttons, not behind them, and ends before a map that found no room on the deck
    this.cL = wide ? Math.max(this.eL, H.corners.x + 3 * H.corners.size + 2 * H.corners.gap + 2) : this.eL; this.cR = this.eR;
    if (!small) {
      this.boxS = Math.max(30, (1.27 * K.digit * 1.2 + 8) / s); this.boxA = Math.max(37, (2.2 * K.digit * 1.2 + 7) / s);
      this.tapeX = Math.min(K.tapeX[!H || wide ? 0 : 1], ((this.bR - this.bL) / 2) / s - this.boxA - 26); this.reach = wide ? H.auto.y - 12 : FREE;
    }
    this.narrow = small ? 0 : 1.25 * Math.max(0, K.tapeX[0] - this.tapeX);   // a little more than the tapes: their ticks do not shrink with the glass, nor do its numbers
    this.rungL = small ? 214 : Math.min(214, this.tapeX - 30); this.rungN = small ? 204 : Math.min(204, this.tapeX - 46);          // in a bank the ladder swings through the tapes, and two numbers in one place are none
    this.wordL = this.eL + e; this.wordR = this.eR - e; this.wordY = !small && H && !wide ? K.foot[0] * h - K.foot[1] * s : this.rowB;
    if (small && H && !wide) { const G = K.glass; this.wordL = this.cx - G[0] * w + G[2]; this.wordR = this.cx + G[0] * w - G[2]; this.wordY = G[1] * h - G[3]; }
    L.scale = s; this.onDeck = !!(H && H.panel && H.map.y >= H.panel.y);
    if (H) { L.map.x = H.map.x; L.map.y = H.map.y; L.map.w = H.map.w; L.map.h = H.map.h; } else { L.map.w = L.map.h = clamp(Math.min(w, h) * 0.26, 96, 170); L.map.x = w - 12 - L.map.w; L.map.y = w > h ? 12 : 56; }
    L.field.w = Math.min(600 * s, this.eR - this.eL); L.field.h = Math.min(410 * s, this.eB - this.eT); L.field.x = this.cx - L.field.w / 2; L.field.y = Math.max(this.eT, this.h * 0.485 - 190 * s);
    if (!H || H.panel && !this.onDeck) this.cR = L.map.x - 2;
    this.placeBackup(this.mode === 'chase');
  }
  /** Cap heights in px of a number and of a word that is h layout units high. In the hand there is a least one. */
  digit(h) { h *= this.s; return h > this.leastDigit ? h : this.leastDigit; }
  label(h) { h *= this.s; return h > this.leastLabel ? h : this.leastLabel; }
  /** The standby readout. Cockpit: inside the glass, over its projector. Chase: left of the flight path, level with it, where the speed used to be;
   *  the orbiter is below that at any bank, and the runway to the right of it. With the nose wheel down only the speed is left. */
  placeBackup(chase) {
    const b = this.layout.backup, s = this.s; b.w = (this.nosed ? 88 : 264) * s; b.h = 54 * s;
    b.x = this.cx - (chase ? 150 * s + b.w : b.w / 2); b.y = this.h * 0.485 + (chase ? -30 : 114) * s;
    if (this.kit) { b.x = clamp(b.x, this.bL, Math.max(this.bL, this.bR - b.w)); b.y = Math.min(b.y, this.eB - b.h - 2); if (chase && this.kit === SMALL) b.y = this.eB - b.h - 2; }
  }

  /** Same signature as the other event consumers; only failures and the first touchdown matter here. A replay sends neither. */
  onEvent(ev) {
    const d = ev && ev.data; if (!d) return;
    if (ev.type === EV.FAILURE && d.code === 'HUD_FAIL') this.eventFail = true;
    else if (ev.type === EV.TOUCHDOWN && !this.touch && Number.isFinite(d.sink) && Number.isFinite(d.downrange)) { this.touch = sinkText(d.sink); this.touchFt = downText(d.downrange); this.touchAt = ev.t; this.touchLeft = 1; }
  }
  reset() { this.eventFail = false; this.failT = 0; this.snap = true; this.lastT = -1; this.touch = ''; this.touchInk = 0; }

  /** Smoothing that snaps on restart and heals itself: one bad input frame must not stick in the filter. */
  ease(cur, target, rate, dt) {
    if (target - target !== 0) return cur;
    return this.snap || cur - cur !== 0 ? target : damp(cur, target, rate, dt);
  }

  /** Keep a symbol inside the field: slides along the ray from the centre so it still tells the direction. */
  limit(x, y, m) {
    const cx = (this.f0 + this.f2) / 2, cy = (this.f1 + this.f3) / 2, dx = x - cx, dy = y - cy;
    const k = Math.max(Math.abs(dx) / ((this.f2 - this.f0) / 2 - m), Math.abs(dy) / ((this.f3 - this.f1) / 2 - m));
    this.lOut = k > 1;
    this.lx = k > 1 ? cx + dx / k : x; this.ly = k > 1 ? cy + dy / k : y;
    const n = Math.hypot(dx, dy) || 1; this.lnx = dx / n; this.lny = dy / n;
  }
  /** Arrowhead just outside a limited symbol, pointing at where it really is. */
  edgeArrow(x, y) {
    const s = this.s, r = 17 * s, q = 8 * s, nx = this.lnx, ny = this.lny;
    this.g.wedge(x + nx * r, y + ny * r, x + nx * (r + q * 1.3), y + ny * (r + q * 1.3), q * 0.8);
  }
  blink() { return this.clock % 0.8 < 0.52; }

  /** 0..1: is there a bright sky behind the glass? Asked at a dozen points of it; a strip along the upper edge is not worth all of the answer. */
  skyBehind(y) {
    const p = this.p, k = 1 / p.pxPerRad, s = this.s; let sum = 0;
    for (let row = -2; row < 2; row++) {
      const b = (this.h / 2 - this.fy - row * 80 * s) * k; let best = 0;
      for (let col = -1; col <= 1; col++) {
        const a = col * 200 * s * k, n = 1 / Math.hypot(1, a, b);
        best = Math.max(best, skyLight((p.fx + p.rx * a + p.ux * b) * n, (p.fy + p.ry * a + p.uy * b) * n, (p.fz + p.rz * a + p.uz * b) * n, y));
      }
      sum += smoothstep(T.skyDark, T.skyBright, best);
    }
    return Math.min(1, 0.6 * sum);
  }

  /** Is she rolling, as far as the glass is concerned? Phases never go back, so after a skip or a balloon the display has to find out by itself that
   *  there is a second landing to fly. The height and the wait keep a small skip from flickering. A crash leaves the picture as it was. */
  grounded(st, rank, raFt, dt) {
    if (st.wowMain || rank === 8) { this.down = true; this.hopT = 0; }
    else if (rank < 7) this.down = false;
    else if (rank === 7 && this.down) { this.hopT = raFt > T.hopFt ? this.hopT + dt : 0; if (this.hopT > (this.snap ? 0 : T.hopS)) this.down = false; }
    this.nosed = this.down && (this.nosed || st.wowNose);
    const to = this.down ? 1 : -1; this.deck = this.snap ? to : clamp(this.deck + to * dt / T.swap, -1, 1);
    this.air = Math.max(0, -this.deck); this.roll = Math.max(0, this.deck);
    return this.down;
  }

  update(st, camera, opts, dt) {
    const g = this.g, p = this.p;
    opts = opts || DEFAULT_OPTS;
    const mode = opts.mode || 'cockpit';
    g.begin(); this.touchInk = 0;
    if ((mode === 'off' && !this.onDeck) || !st || !camera) { this.mode = mode; g.end(); return; } // the screen in the flight deck stays on, wherever the picture is taken from
    dt = dt > 0 ? Math.min(dt, 0.1) : 0;
    const restarted = st.t < this.lastT - 0.25 || this.lastT < 0;
    if (restarted) { this.snap = true; this.boot = 0; if (st.t < this.touchAt - 0.25) this.touch = ''; this.wordT = 9; this.gearDownT = 9; this.chuteT = 9; this.gearWas = -1; this.autoWas = null; this.capture = false; this.eventFail = false; this.ogs = -(opts.ogsDeg || 20) * RAD; this.down = st.phase === PHASE.ROLLOUT; this.nosed = false; }
    if (mode !== this.mode) { this.snap = true; this.mode = mode; }
    if (this.snap) { this.hsi.reset(); this.deck2.reset(); }
    this.lastT = st.t;
    this.clock += dt;

    const s = this.s, chase = mode === 'chase', lvl = opts.declutter | 0; let rank = RANK[st.phase] || 0;
    const rwy = this.rwy = opts.runway || DEFAULT_RUNWAY, night = clamp(opts.night || 0, 0, 1);
    const altFt = sane(st.alt * M2FT, -500, 400000), raFt = sane(st.radAlt * M2FT, 0, 400000), wow = this.grounded(st, rank, raFt, dt);
    if (rank === 7 && !wow) { rank = 6; this.touchLeft = Math.min(this.touchLeft, this.roll); } // once more, with feeling: the final flare again, and the first touch is history
    p.update(camera, this.w, this.h);
    let fc = 0.48 * this.h;
    if (!chase) { p.path(st.pitch, st.hdg); fc = clamp(p.y + Math.tan(T.belowNose * RAD) * p.pxPerRad, T.fieldMin * this.h, T.fieldMax * this.h); }
    if (this.kit === FULL && !this.hands) fc = Math.min(fc, this.rowB - 194 * s);  // the replay bar has cut something off below
    this.fy = this.ease(this.fy, fc, 2, dt); // slow: camera shake must not rattle the text
    const cx = this.cx, fy = this.fy;
    this.f0 = cx - 232 * s; this.f2 = cx + 232 * s; this.f1 = fy - 168 * s; this.f3 = fy + 160 * s;
    if (chase) { this.f0 = cx - 330 * s; this.f2 = cx + 330 * s; this.f1 = fy - 230 * s; this.f3 = fy + 178 * s; }
    if (this.kit) { this.f0 = Math.max(this.f0, this.eL); this.f2 = Math.min(this.f2, this.eR); this.f1 = Math.max(this.f1, this.eT); this.f3 = Math.min(this.f3, this.kit === SMALL ? this.rowB - 10 * s : this.eB); }

    // --- brightness and failure
    this.boot = Math.min(1, this.boot + dt * 4);
    this.idle = this.ease(this.idle, rank === 8 ? 0.25 : rank === 9 ? 0.7 : 1, 0.9, dt);
    // the real set has an automatic brightness too: near the xenon-lit concrete, and in front of a dawn, night is as bright as day
    const lit = night > 0 && st.radAlt < T.floodHigh ? smoothstep(0.1, 0.5, floodAt(st.pos.x, 3, Math.min(st.pos.z, 0) - T.floodAhead)) * (1 - smoothstep(T.floodLow, T.floodHigh, st.radAlt)) : 0;
    const glare = this.glare = this.ease(this.glare, night > 0 ? Math.max(lit, this.skyBehind(camera.matrixWorld.elements[13])) : 0, 3, dt);
    const set = opts.brightness === undefined ? 1 : opts.brightness, glance = opts.glance === undefined ? 1 : opts.glance, level = set * glance * (1 - T.nightDim * night * (1 - glare));
    const u = g.uniforms;
    g.contrast(night, glare); g.bare = chase || this.kit !== DESK; // no glass there and larger numbers over a livelier picture, or a phone: scenery leaves them out altogether
    const failed = opts.fail || this.eventFail || (st.failures !== undefined && st.failures.indexOf('HUD_FAIL') >= 0);
    this.failT = failed ? (restarted ? T.failSeen : this.failT + dt) : 0; // dead from the first frame on (a restart, a rebuild): no second death
    let gain = level * this.boot * this.idle, squeeze = 1, shear = 0;
    if (failed) {
      const f = this.failT, n = Math.sin(f * 61) + Math.sin(f * 37 + 1) + Math.sin(f * 97 + 2);
      if (f < 0.45) gain *= n > 0.4 ? 1 : 0.25;                                   // first hiccup
      else if (f < 0.95) gain *= 0.9;                                             // it seems to recover...
      else if (f < 1.7) { gain *= n > 0.1 ? 0.85 : 0.12; shear = 0.10 * Math.sin(f * 23); squeeze = 1 + 0.03 * n; }
      else if (f < 1.86) { squeeze = Math.max(0.012, 1 - (f - 1.7) / 0.13); gain *= 1.2; } // ...vertical deflection goes
      else gain = 0;
    }
    u.uWarp.value.set(cx, fy, squeeze, shear);

    // the map is a head-down display: it survives a HUD failure
    const solid = this.onDeck;
    this.map = this.ease(this.map, solid || (opts.map !== false && rank <= 2) ? 1 : 0, 3, dt); // in the panel it is always on: a dark hole there would look like a failure
    const see = solid ? 1 : glance; g.gain = set * see * (1 - T.nightDim * night) * this.boot * this.map; // it hangs in front of the dark panel, whatever the sky does. Built into the panel it stays when the head turns
    if (this.map > 0.01) { const m = this.layout.map; g.steady = 8; if (this.kit) { this.deck2.draw(g, st, rwy, m.x, m.y, m.w, m.h, rank, wow, (opts.ogsDeg || 20) * RAD, this.clock, dt, solid, see); if (!solid) g.reserve(m.x, m.y + m.h / 2, m.w, m.h, -1); /* the horizon ends there */ } else this.hsi.draw(g, st, rwy, m.x, m.y, m.w, m.h, s, this.clock, dt, chase ? 0.55 : 1); g.steady = 0; }
    if (mode === 'off') { this.snap = false; g.end(); return; }

    g.gain = gain;
    if (gain > 0.004) this.drawSymbols(st, opts, dt, chase, lvl, rank, rwy, altFt, raFt, wow);
    if (failed && this.failT > 2.1 && rank < 8) { g.gain = level * smoothstep(2.1, 2.6, this.failT); this.drawBackup(st, chase, altFt, raFt, wow); }
    this.snap = false;
    g.end();
  }

  drawSymbols(st, opts, dt, chase, lvl, rank, rwy, altFt, raFt, wow) {
    const g = this.g, p = this.p, s = this.s, cx = this.cx, fy = this.fy, gd = st.guid;
    const kt = sane(st.eas * MS2KT, 0, 999), clean = chase || lvl > 0 || this.kit === SMALL;
    const air = this.air, roll = this.roll, land = this.deck >= 0;
    this.ground = land ? 0 : this.ease(this.ground, rank >= 3 ? 1 - smoothstep(T.groundFullFt, T.groundFadeInFt, raFt) : 0, 10, dt);

    // --- marker position
    const v = st.vel, vh = Math.hypot(v.x, v.z);
    const gamma = Math.atan2(v.y, vh), track = vh > 1 ? Math.atan2(v.x, -v.z) : st.hdg;
    p.path(gamma, track);
    this.limit(p.x, p.y, 30 * s);
    const vx = this.vx = this.lx, vy = this.vy = this.ly, vOut = this.vOut = this.lOut;
    const vnx = this.lnx, vny = this.lny;
    this.marker.x = vx; this.marker.y = vy;
    // wings of the marker follow the wings of the orbiter as this camera sees them (level in the cockpit by construction)
    const q = st.quat, bx = 1 - 2 * (q.y * q.y + q.z * q.z), by = 2 * (q.x * q.y + q.w * q.z), bz = 2 * (q.x * q.z - q.w * q.y);
    const rc = bx * p.rx + by * p.ry + bz * p.rz, uc = bx * p.ux + by * p.uy + bz * p.uz, bl = Math.hypot(rc, uc);
    this.tx = bl > 0.25 && rc > 0 ? rc / bl : 1; this.ty = bl > 0.25 && rc > 0 ? -uc / bl : 0;

    // --- conformal background: horizon, ladder, runway
    g.clip(this.f0, this.f1, this.f2, this.f3);
    const attitude = lvl >= 2 ? 0.7 : 1;
    if (!st.wowNose) {
      const l = wow || roll > 0 ? cx - 185 * s : this.f0, r = wow || roll > 0 ? cx + 185 * s : this.f2, ends = this.kit === SMALL && this.onDeck && !chase ? (T.hand.small.gus - 0.5) * this.w : FREE; // in a closed phone held upright this field is wider than the glass, and he hangs in it: the line ends before him
      g.clip(Math.max(l, cx - ends), this.f1, Math.min(r, cx + ends), this.f3); this.drawHorizon(attitude * (chase ? 0.55 : 0.9), ends); g.clip(l, this.f1, r, this.f3);
    }
    this.ladder = this.ease(this.ladder, !clean && !st.wowNose ? lerp(1, 0.55, this.ground) : 0, 6, dt);
    if (this.ladder > 0.02) this.drawLadder(st, 0.62 * this.ladder, chase);
    const far = Math.hypot(st.pos.x, st.pos.z + 762);
    const nearFade = chase ? smoothstep(1800, 5000, far) : smoothstep(60, 220, raFt);
    this.overlay = this.ease(this.overlay, lvl >= 2 || wow ? 0 : nearFade, 6, dt);
    // the overlay is drawn where *navigation* believes the runway is: a nav bias shows as a second, wrong runway
    this.nav = st.failures !== undefined && rank >= 3 && rank < 7 && st.failures.indexOf('NAV_BIAS') >= 0 && !gd.hac.active ? st.pos.x - gd.xtrack : 0;
    if (this.overlay > 0.02) this.drawRunway(rwy, this.nav, 0.85 * this.overlay, chase);
    g.noClip();
    if (rank <= 2 && lvl < 2) this.drawLocator(st, far, chase || this.kit !== DESK);

    // --- boresight
    if (!chase) {
      p.path(st.pitch, st.hdg);
      if (p.front) { g.pen(1, 0.9, GREEN); const b = 7 * s; g.line(p.x - b, p.y, p.x + b, p.y); g.line(p.x, p.y - b, p.x, p.y + b); }
    }

    // --- flight path group
    if (air > 0.02) {
      const base = g.gain; g.gain = base * air;
      if (rank >= 2 && rank <= 6) this.drawTriangles(st, dt, rank, raFt, track);
      this.drawDiamond(st, dt, rank, lvl, gamma);
      this.lnx = vnx; this.lny = vny;
      this.drawMarker(st, this.steer > 0.5, vx, vy, vOut);
      if (this.ground > 0.02) { if (this.kit) g.clip(0, 0, this.w, this.h - 2); this.drawGround(st, dt, vx, vy, raFt); g.noClip(); } // on a phone the view may end where the flight deck begins
      const twins = !(this.close && chase) && !(this.kit === SMALL && this.cautionT === 0 && this.cautionY > 0 && vy + 24 * s + this.digit(13) / 2 > this.fy + (this.cautionY - 14) * s); // both, or neither: where the big numbers already had to move close to her, or a caution stands right there
      const yt = this.kit === SMALL && rank <= 1 ? Math.min(vy + 23 * s, (chase ? this.rowB : this.wordY) - 16 * s - 1) : vy + 23 * s;   // high up she points well above where she goes: on a small glass the pair would lie on the last row
      if (twins && (rank <= 1 || rank === 4)) { // load factor: around the HAC, and through the pull where 1.3 g is the target
        const x = this.kit && this.riding ? this.sx : vx - T.digitsX * s, y = yt, h = this.digit(13);
        g.pen(1.05, 0.95, GREEN); g.text('G', x, y, this.label(11), 1); g.reserve(x, y, this.label(11) + g.num(st.nz, x - this.label(11), y, h, 1, 1, 1), h, 1);
      }
      if (twins && rank <= 1) { // its twin on the other side: on the cone "how much bank" is the skill, and 1.4 g goes with 45 degrees
        const x = this.kit && this.riding ? this.ax : vx + T.digitsX * s, y = yt, h = this.digit(13), w = g.num(Math.abs(sane(st.roll, -Math.PI, Math.PI)) * DEG, x, y, h, -1, 0, 1);
        g.text('*', x + w + 2.5 * s, y, this.label(11), -1); g.reserve(x, y, w + 8 * s, h, -1);
      }
      g.gain = base;
    }

    // --- tapes and digits
    this.tapes = this.ease(this.tapes, clean ? 0 : altFt < T.digitsBelowFt ? 0.5 : 1, 5, dt); const tapes = this.tapes * air;
    const boxed = !clean && !land && altFt >= T.digitsBelowFt;
    this.placeDigits(dt, chase, boxed, land, vx, vy);
    if (tapes > 0.02) { const hole = this.ease(this.hole, boxed ? 1 : 0, 6, dt); this.hole = hole; this.drawTapes(st, kt, altFt, raFt, tapes, hole); }
    const base = g.gain; g.gain = base * (land ? roll : air);
    if (land) this.drawSpeed(st, kt); else this.drawDigits(st, kt, altFt, raFt, chase, boxed);
    g.gain = base;

    // --- windows
    if (roll > 0.02) this.drawRollout(st, dt, rwy, lvl, roll);
    if (this.touch && lvl < 2) this.drawTouch(st.t - this.touchAt);
    this.drawWindows(st, dt, lvl, rank, chase, raFt, wow);
  }

  // ------------------------------------------------------------------ conformal world symbols
  /** ends = px from the middle to where the line ends before him, or FREE. */
  drawHorizon(ink, ends = FREE) {
    const g = this.g, p = this.p, s = this.s, az = Math.atan2(p.fx, -p.fz);
    p.path(0, az - 0.4); if (!p.front) return; let x0 = p.x, y0 = p.y;
    p.path(0, az + 0.4); if (!p.front) return;
    let ux = p.x - x0, uy = p.y - y0; const n = Math.hypot(ux, uy) || 1; ux /= n; uy /= n;
    // gap around the marker so the ring stays clear in the flare, when the two sit on top of each other
    const t = (this.vx - x0) * ux + (this.vy - y0) * uy, px = x0 + ux * t, py = y0 + uy * t, far = 3000 * s;
    // wide enough to clear the digits as well while the line runs through them
    const across = Math.abs((this.sx - x0) * uy - (this.sy - y0) * ux), gap = lerp(34, this.riding ? 126 : 34, 1 - smoothstep(13 * s, 22 * s, across)) * s;
    g.pen(1.7, ink, GREEN); // the one double-width line of the real set
    if (Math.hypot(px - this.vx, py - this.vy) < 40 * s) {
      const least = T.hand.small.dash, n0 = g.n; if (ends - Math.abs(px - this.cx) - gap < least) return; // what would be left beside the digits reads as a minus sign, and the real horizon is in the window by then
      g.behind(px - ux * far, py - uy * far, px - ux * gap, py - uy * gap, 0); g.behind(px + ux * gap, py + uy * gap, px + ux * far, py + uy * far, 0);
      if (ends < FREE) g.whole(n0, least); // in a bank it is a number that cuts it short
    }
    else g.behind(px - ux * far, py - uy * far, px + ux * far, py + uy * far, 0);
  }

  drawLadder(st, ink, chase) {
    const g = this.g, p = this.p, s = this.s, n0 = chase ? 0 : this.narrow, toLine = chase ? 214 : this.rungL, toNumber = chase ? 204 : this.rungN;
    for (let a = -30; a <= 20; a += 5) {
      if (a === 0) continue;
      p.path(a * RAD, st.hdg); if (!p.front) continue; const x = p.x, y = p.y;
      p.path(a * RAD, st.hdg + 0.02);
      let ux = p.x - x, uy = p.y - y; const n = Math.hypot(ux, uy) || 1; ux /= n; uy /= n;
      const hx = a < 0 ? uy : -uy, hy = a < 0 ? -ux : ux; // toward the horizon
      for (let d = -1; d <= 1; d += 2) {
        if (!this.rung(x + ux * (158 - n0) * s * d, y + uy * (158 - n0) * s * d, toLine)) continue;
        const free = g.room(x + ux * (135 - n0) * s * d, y + uy * (135 - n0) * s * d, 23 * s * Math.abs(ux) + 3 * s, 23 * s * Math.abs(uy) + 3 * s);
        if (free < 0.05) continue;
        g.pen(1, ink * free, GREEN);
        const i0 = (112 - n0) * s * d, i1 = (127 - n0) * s * d, o0 = (137 - n0) * s * d, o1 = (158 - n0) * s * d, k = 6 * s;
        g.line(x + ux * i0, y + uy * i0, x + ux * i1, y + uy * i1);
        g.line(x + ux * o0, y + uy * o0, x + ux * o1, y + uy * o1);
        g.line(x + ux * o1, y + uy * o1, x + ux * o1 + hx * k, y + uy * o1 + hy * k);
      }
      const lx = x + ux * (173 - n0) * s, ly = y + uy * (173 - n0) * s;
      if (this.rung(lx, ly, toNumber)) { g.pen(1, ink * g.room(lx, ly, 9 * s, 5 * s), GREEN); g.num(Math.abs(a), lx, ly, this.label(9.5), 0, 0, 1); }
    }
  }

  /** Room for a ladder rung end? Whole pieces only (clipped stubs look like stray marks), clear of tapes and text windows, and above a deck, where the last row has come up, clear of that. */
  rung(x, y, reach) { const s = this.s; return Math.abs(x - this.cx) < reach * s && Math.abs(y - this.fy) < 136 * s && !(this.kit === FULL && this.onDeck && this.mode !== 'chase' && y > this.lastRow(false) - 22 * s); }

  drawRunway(rwy, x, ink, chase) {
    const g = this.g, w = rwy.width / 2, l = -rwy.length;
    g.pen(1.15, ink, GREEN);
    this.world(x - w, 0, x + w, 0); this.world(x + w, 0, x + w, l); this.world(x + w, l, x - w, l); this.world(x - w, l, x - w, 0);
    // steep aim point to shallow aim point, a ring at each: the line you slide along during the preflare
    g.pen(1, ink * 0.75, GREEN);
    this.world(x, 2286, x, -305);
    const p = this.p, r = 3.2 * this.s;
    for (let d = 0; d < 2; d++) {
      p.point(x, 0, d ? -305 : 2286); if (!p.front) continue;
      if (chase) g.pen(1, ink * 0.75 * g.room(p.x, p.y, -r / 2, -r / 2, true), GREEN); // gone when it would touch a digit, not before
      g.ring(p.x, p.y, r);
    }
  }
  world(x0, z0, x1, z1) { const p = this.p; if (p.segment(x0, 0, z0, x1, 0, z1)) this.g.behind(p.ax, p.ay, p.bx, p.by, T.behindText, 0); }

  /** Far out the runway is a few pixels: bracket it, or point to it when it is outside the view. chase: or on a phone, where larger numbers stand closer together. */
  drawLocator(st, dist, chase) {
    const g = this.g, p = this.p, s = this.s, ink = smoothstep(9000, 14000, dist);
    if (ink < 0.02) return;
    p.point(0, 0, -2286); this.limit(p.x, p.y, 46 * s);
    const x = this.lx, y = this.ly, a = 11 * s, c = 5 * s;
    if (Math.hypot(x - this.vx, y - this.vy) < 40 * s) return; // never crowd the marker
    const ny = y + (y > this.fy + 120 * s ? -21 : 21) * s, near = this.kit === SMALL ? 0.8 * ink * g.room(x, y, 1.4 * a, 1.4 * a, true) : 0.8 * ink; // on a small glass half a bracket is only one more mark
    // in the chase view the numbers stand where the bracket roams: it goes behind them, and the distance waits until there is room for it
    g.pen(1, near, GREEN); const bare = g.bare; g.bare = false; g.reserve(x, y, 2 * a, 2 * a, 0); g.bare = bare;
    for (let d = -1; d <= 1; d += 2) { this.bracket(x + a * d, y - a, x + a * d, y + a, chase); this.bracket(x + a * d, y - a, x + (a - c) * d, y - a, chase); this.bracket(x + a * d, y + a, x + (a - c) * d, y + a, chase); }
    if (chase) g.pen(1, 0.8 * ink * (this.lOut ? g.room(x, y, 2.5 * a, 2.5 * a, true) : g.room(x, ny, 9 * s, 5 * s, true)), GREEN);
    if (this.lOut) this.edgeArrow(x, y);
    else g.num(dist * M2NM, x, ny, this.kit === SMALL ? this.leastDigit : this.label(9.5), 0, 0, 1);
  }
  bracket(x0, y0, x1, y1, chase) { if (chase) this.g.behind(x0, y0, x1, y1, 1, 0); else this.g.line(x0, y0, x1, y1); }

  // ------------------------------------------------------------------ flight path marker and what it chases
  drawMarker(st, square, x, y, out) {
    const g = this.g, s = this.s, R = T.ring * s, W = T.wing * s, tx = this.tx, ty = this.ty;
    g.pen(1.35, out && !this.blink() ? 0.35 : 1, HOT);
    if (square) {
      const a = R * 0.95, ax = (tx + ty) * a, ay = (ty - tx) * a; // corner offsets of a tilted square
      g.line(x - ax, y - ay, x + ay, y - ax); g.line(x + ay, y - ax, x + ax, y + ay);
      g.line(x + ax, y + ay, x - ay, y + ax); g.line(x - ay, y + ax, x - ax, y - ay);
    } else g.ring(x, y, R);
    g.line(x + tx * R, y + ty * R, x + tx * W, y + ty * W);
    g.line(x - tx * R, y - ty * R, x - tx * W, y - ty * W);
    g.line(x + ty * R, y - tx * R, x + ty * W * 0.88, y - tx * W * 0.88);
    if (out) { const k = R * 0.62; g.line(x - k, y - k, x + k, y + k); g.line(x - k, y + k, x + k, y - k); this.edgeArrow(x, y); }
    // wheels hang from the wings once the gear moves: they are what the ground bars rise to meet
    const leg = 8 * s * st.gearPos;
    if (leg > 1) {
      for (let d = -1; d <= 1; d += 2) {
        const wx = x + tx * 18 * s * d, wy = y + ty * 18 * s * d;
        g.line(wx, wy, wx - ty * leg, wy + tx * leg);
        g.dot(wx - ty * leg, wy + tx * leg, 1.9 * s);
      }
    }
  }

  drawDiamond(st, dt, rank, lvl, gamma) {
    const g = this.g, p = this.p, s = this.s, gd = st.guid;
    const steer = this.steer = this.ease(this.steer, rank <= 1 || (rank === 2 && gd.hac.active) ? 1 : 0, 1.6, dt);
    p.path(gd.gammaCmd, gd.trackCmd);
    let x = p.x, y = p.y;
    // Quickening. Bank and load factor only show up in the flight path a second or two later, so chasing a purely
    // conformal diamond means overshooting it. Subtracting what is already on its way makes "diamond in the ring" mean
    // "hold this", in a steady pull or turn as well. Wings level and unaccelerated the symbol is exactly conformal.
    const v = Math.max(st.tas, 60), turn = G0 * Math.tan(clamp(st.roll, -1, 1)) / v;
    this.pull = this.ease(this.pull, clamp((st.nz * Math.cos(st.roll) - Math.cos(gamma)) * G0 / v, -0.08, 0.08), 6, dt);
    const lead = T.leadTrack + T.leadTrackLow * (1 - smoothstep(15, 90, st.radAlt));
    x -= lead * turn * p.pxPerRad * this.tx; y += T.leadGamma * this.pull * p.pxPerRad;
    if (steer > 0.002) {
      const ex = clamp((gd.bankCmd - st.roll) * DEG, -90, 90) * T.bankGain * s, ey = (T.leadGamma * this.pull - (gd.gammaCmd - gamma)) * p.pxPerRad;
      const sx = this.vx + ex * this.tx - ey * this.ty, sy = this.vy + ex * this.ty + ey * this.tx;
      if (!p.front) { x = sx; y = sy; }
      x = lerp(x, sx, steer); y = lerp(y, sy, steer);
    }
    // real guidance drops out at final flare in manual flight. Kept, dimmer, unless the pilot asked for the bare display
    let ink = rank === 6 ? lerp(1, lvl >= 2 && !st.autopilot ? 0 : 0.55, 1 - smoothstep(20, 80, st.radAlt * M2FT)) : 1;
    this.limit(x, y, 22 * s);
    x = this.lx; y = this.ly;
    this.diamond.x = x; this.diamond.y = y;
    if (this.lOut) { if (!this.blink()) ink *= 0.3; g.pen(1.2, ink, HOT); this.edgeArrow(x, y); }
    const r = T.ring * s, k = T.behindText; // it roams over the whole glass, and the digits must stay readable while it does
    g.pen(1.5, ink, HOT);
    g.behind(x, y - r, x + r, y, k); g.behind(x + r, y, x, y + r, k); g.behind(x, y + r, x - r, y, k); g.behind(x - r, y, x, y - r, k);
  }

  /** Two pairs of inward-pointing triangles beside the marker. Hollow pair: the outer glideslope angle.
   *  Solid pair: rises from below, reaches the marker at the pull, then leads it up to the inner glideslope. */
  drawTriangles(st, dt, rank, raFt, track) {
    const g = this.g, gd = st.guid;
    if (rank === 3 && gd.gammaRef < -14 * RAD && gd.gammaRef > -26 * RAD) this.ogs = this.ease(this.ogs, gd.gammaRef, 2, dt); // 20 deg, or 18 when heavy
    const cue = clamp(gd.flareCue, 0, 1), pulling = rank >= 4;
    if (!pulling && cue < 0.98) this.pair(this.ogs, track, 0.95, false);
    const want = pulling ? (gd.gammaRef + gd.gammaCmd) / 2 : this.ogs - (1 - cue) * T.flareRise * RAD;
    this.triOn = this.ease(this.triOn, (cue > 0.02 || pulling) && rank < 6 && raFt > 90 ? 1 : 0, 7, dt);
    this.tri = this.triOn < 0.05 ? want : this.ease(this.tri, want, 14, dt);
    if (this.triOn > 0.03) {
      const base = g.gain; g.gain = base * this.triOn;
      const now = !pulling ? smoothstep(0.75, 1, cue) : 1 - smoothstep(3 * RAD, 7 * RAD, gd.gammaRef - this.ogs);
      this.pair(this.tri, track, now > 0.5 && this.clock % 0.36 > 0.22 ? 0.55 : 1, true, now);
      g.gain = base;
    }
  }
  pair(gamma, track, ink, solid, emphasis) {
    const g = this.g, p = this.p, s = this.s;
    p.path(gamma, track); if (!p.front || p.y < this.f1 || p.y > this.f3 + 20 * s) return;
    const y = p.y, x = this.vx, a = 33 * s, b = (50 + (solid ? 4 * emphasis : 0)) * s, h = (7 + (solid ? 2 * emphasis : 0)) * s;
    // whoever is low flies flatter than they point, straight into the lower place of the caution box: that comes first
    if (this.cautionT === 0 && Math.abs(x - this.cx) < b + this.cautionW / 2 + 16 * s) ink *= smoothstep(16 * s, 24 * s, Math.abs(y - this.fy - this.cautionY * s) - h);
    g.pen(1.15, ink, solid ? HOT : GREEN);
    for (let d = -1; d <= 1; d += 2) {
      if (this.kit) g.pen(1.15, ink * g.room(x + (a + b) / 2 * d, y, (b - a) / 2, h * 0.6), solid ? HOT : GREEN); // the words are close to her there
      if (solid) g.wedge(x + b * d, y, x + a * d, y, h);
      else g.triangle(x + a * d, y, x + b * d, y - h, x + b * d, y + h);
    }
  }

  /** Ground rush cue. The hatched bars are the ground, the marker's wheels are your wheels, and the gap closes to nothing
   *  at touchdown. The arrows show where the ground will be in two seconds; the small gates beside them are where a good
   *  flare would have it. Arrowheads through the gates: pull. Short of them: ease off. Pointing away: you are ballooning.
   *  Like the diamond the arrows are quickened, which turned out to be what makes them flyable at all: a simple
   *  "pull when long" player landed 7 of 24 with raw sink rate and 24 of 24 with this. */
  drawGround(st, dt, x, y, raFt) {
    const g = this.g, s = this.s, base = g.gain, look = T.groundLookahead;
    g.gain = base * this.ground;
    const want = Math.max(2.2, -Math.sin(clamp(st.guid.gammaCmd, -0.5, 0)) * st.gs * M2FT);
    this.sink = this.ease(this.sink, (-st.vs - T.sinkLead * this.pull * st.tas) * M2FT, 9, dt);
    this.gate = this.ease(this.gate, want, 6, dt);
    const sink = this.sink, wheels = y + 9.5 * s, k = this.kit === SMALL ? T.hand.small.ground * s : s, gy = wheels + groundGap(raFt) * k + 1.5 * s;
    const near = 1 - smoothstep(0, 90, raFt), hw = lerp(16, 34, near) * s, in0 = 9 * s;
    const danger = raFt < 130 && sink > this.gate * 1.5 + 2, good = !danger && Math.abs(sink - this.gate) < 0.3 * this.gate + 0.8;
    g.pen(lerp(1.3, 2.2, near), 1, good ? HOT : GREEN);
    for (let d = -1; d <= 1; d += 2) g.behind(x + in0 * d, gy, x + (in0 + hw) * d, gy, T.behindText); // behind the caution box when that is in its lower place, and behind the word CSS
    g.pen(0.9, 0.55, GREEN); // hatching: this line is solid ground
    for (let d = -1; d <= 1; d += 2) for (let i = 0; i < 4; i++) { const hx = x + (in0 + hw * (i + 0.6) / 4) * d; g.line(hx, gy + 2.5 * s, hx - 4.5 * s, gy + 7.5 * s); }

    const ax = 25 * s, c = 5 * s, show = danger && this.clock % 0.4 > 0.26 ? 0.25 : 1;
    if (sink > 0) {
      const tip = Math.min(wheels + groundGap(raFt - sink * look) * k, gy - 4 * s);
      g.pen(danger ? 2 : 1.3, show, danger ? AMBER : HOT);
      for (let d = -1; d <= 1; d += 2) { const u = x + ax * d; g.behind(u, gy - 3 * s, u, tip, T.behindText); g.line(u - c, tip + c, u, tip); g.line(u + c, tip + c, u, tip); }
      const gate = wheels + groundGap(raFt - this.gate * look) * k;
      if (gy - gate > 7 * s && gate - wheels > 1.5 * s) {
        g.pen(1.2, 0.9, GREEN);
        for (let d = -1; d <= 1; d += 2) g.line(x + ax * d + 9 * s * d, gate, x + ax * d + 17 * s * d, gate);
      }
    } else if (sink < -0.6) {
      const from = gy + 10 * s, tip = from + clamp(-sink * 4, 6, 30) * s;
      g.pen(1.6, this.blink() ? 1 : 0.5, HOT);
      for (let d = -1; d <= 1; d += 2) { const u = x + ax * d; g.line(u, from, u, tip); g.line(u - c, tip - c, u, tip); g.line(u + c, tip - c, u, tip); }
    }
    g.gain = base;
  }

  // ------------------------------------------------------------------ tapes and digits
  /** Above a deck the glass ends sooner, and the last row stands on its lower edge: the tapes end above that. */
  tapeHalf() { const s = this.s, H = T.tapeHalf * s; return this.kit === FULL && this.onDeck ? Math.min(H, this.lastRow(false) - T.hand.full.tight - 13 * s - this.fy) : H; }
  /** Middle of the last row: the word of the guidance and the speedbrake. */
  lastRow(chase) { const s = this.s, y = Math.min(this.fy + (chase ? 205 : 176) * s, this.rowB - (this.kit ? 20 * s : 0)); return this.onDeck && !chase ? Math.min(y - T.hand.full.lift, this.wordY) : y; }
  drawTapes(st, kt, altFt, raFt, ink, hole) {
    const g = this.g, s = this.s, fy = this.fy, H = this.tapeHalf(), U = T.tapeUnit * s, gd = st.guid, sign = T.conventionalTape ? -1 : 1;
    const xs = this.cx - this.tapeX * s, xa = this.cx + this.tapeX * s, h = this.digit(11.5);
    // airspeed: numbers every 10 kt, ticks between; larger values lower
    const u = kt / 10;
    for (let i = Math.ceil(u - H / U); i <= u + H / U; i++) {
      if (i < 0) continue;
      const y = fy + (i - u) * U * sign;
      this.tapeRow(xs, y, H, ink, hole, i * 10, false, -1, h);
    }
    for (let i = Math.ceil(u - 0.5 - H / U); i + 0.5 <= u + H / U; i++) if (i >= 0) this.tapeTick(xs + 30 * s, fy + (i + 0.5 - u) * U * sign, H, ink, 9 * s);
    // altitude
    const a = altToTape(Math.max(altFt, 0));
    for (let i = Math.ceil(a - H / U); i <= a + H / U; i++) {
      if (i < 0) continue;
      const ft = tapeToAlt(i), k = ft >= 1000;
      this.tapeRow(xa, fy - (i - a) * U, H, ink, hole, k ? ft / 1000 : ft, k, 1, h);
    }
    for (let i = Math.ceil(a - 0.5 - H / U); i + 0.5 <= a + H / U; i++) if (i >= 0) this.tapeTick(xa - 30 * s, fy - (i + 0.5 - a) * U, H, ink, -9 * s);

    // what they count, at their feet: the slanted corners of the glass leave no room above
    const foot = fy + H + 13 * s, l = this.label(9.5);
    const slow = ink * (1 - smoothstep(T.mach[0] - 0.02, T.mach[0], sane(st.mach, 0, 9))); if (slow > 0.03) { g.pen(1, slow, GREEN); g.reserve(xs, foot, g.text('KT', xs, foot, l, 0), l, 0); }   // above Mach 1 its place belongs to the Mach number, and only when that is gone does it come back
    g.pen(1, ink, GREEN); g.reserve(xa, foot, g.text('FT', xa, foot, l, 0), l, 0);

    // pointers: a frame around the digits while they live here, the real solid block once they ride with the marker
    g.pen(1.2, ink * hole, GREEN);
    if (hole > 0.02) {
      const w = this.boxS * s, b = 14 * s;
      this.frame(xs, w, b, 1); this.frame(xa, this.boxA * s, b, -1);
    }
    g.pen(1, ink * (1 - hole), GREEN);
    if (hole < 0.98) { g.bar(xs - 44 * s, fy, xs - 32 * s, fy, 2.6 * s); g.bar(xa + 32 * s, fy, xa + 44 * s, fy, 2.6 * s); }

    // fly-to pointers: triangle above the centre = you are low; toward higher speeds = you are slow
    const fs = lerp(T.gsScaleLowFt, T.gsScaleFt, invLerp(5000, 10000, altFt));
    const F = Math.min(H, this.reach - fy), out = this.kit ? 13 : 23;    // down there may be a thumb
    this.flyTo(xa + (this.boxA + (this.kit ? 13 : 16)) * s, clamp(gd.hErr * M2FT / fs, -1, 1) * F, -1, ink);
    if (gd.easRef > 1) this.flyTo(xs - (this.boxS + out) * s, clamp((gd.easRef * MS2KT - kt) / 10 * U * sign, -F, F), 1, ink);
  }
  tapeRow(x, y, H, ink, hole, value, thousands, side, h) {
    const g = this.g, s = this.s, d = Math.abs(y - this.fy);
    let a = ink * (1 - smoothstep(H * 0.72, H, d));
    a *= 1 - hole * (1 - smoothstep(21 * s, 28 * s, d)); // clear space behind the boxed digits
    if (a < 0.03) return;
    g.pen(0.95, a * 0.85, GREEN);
    const w = g.num(value, x - (thousands ? 5 * s : 0), y, h, 0, 0, 1);
    if (thousands) g.text('K', x + w / 2 - 2 * s, y, h * 0.8, -1);
  }
  tapeTick(x, y, H, ink, len) {
    const a = ink * (1 - smoothstep(H * 0.72, H, Math.abs(y - this.fy)));
    if (a < 0.03) return;
    this.g.pen(1, a * 0.7, GREEN); this.g.line(x, y, x + len, y);
  }
  frame(x, w, b, d) { // box with a notch pointing inward
    const g = this.g, y = this.fy, n = 7 * this.s, a = x + w * d, o = x - w * d;
    g.line(o, y - b, a, y - b); g.line(a, y - b, a, y - n); g.line(a, y - n, a + n * d, y); g.line(a + n * d, y, a, y + n);
    g.line(a, y + n, a, y + b); g.line(a, y + b, o, y + b); g.line(o, y + b, o, y - b);
  }
  flyTo(x, dy, d, ink) { const s = this.s; this.g.pen(1, ink, HOT); this.g.wedge(x - 9 * s * d, this.fy + dy, x + 3 * s * d, this.fy + dy, 6.5 * s); }

  /** Digits have three homes: the tape boxes, beside the marker, and the rollout group. They glide between the first two;
   *  the third they take while nothing is lit, so that no number is ever seen on its way there or growing. */
  placeDigits(dt, chase, boxed, land, vx, vy) {
    const g = this.g, s = this.s, cx = this.cx, fy = this.fy;
    let x0, y0, h0, x1, y1, h1 = 0;
    if (land !== this.land) { this.land = land; this.sx = this.sy = this.sh = this.ax = this.ay = this.ah = NaN; } // ease() starts afresh from there
    this.riding = !boxed && !land && !chase;
    if (land) { x0 = this.speedCol(); y0 = this.speedRow(); h0 = 27 * s; x1 = x0; y1 = y0; } // the altitude is not shown
    else if (boxed) { x0 = cx - (this.tapeX - this.boxS + 5) * s; y0 = y1 = fy; h0 = Math.max(14.5 * s, this.leastDigit * 1.2); x1 = cx + (this.tapeX - this.boxA + 3) * s; }
    else if (chase) {
      // half-follow the marker: near the eye, but clear of the orbiter in the middle of the picture
      const ox = cx + (vx - cx) * 0.4, oy = fy + (vy - fy) * 0.4 - 4 * s;
      x0 = ox - 148 * s; x1 = ox + 148 * s; y0 = y1 = oy; h0 = 23 * s;
      if (this.kit) { const w5 = g.textWidth(5, h0); const low = oy + 45 * s > this.thumbs, l = (low ? this.eL : this.bL) + g.textWidth(3, h0); x0 = clamp(x0, l, Math.max(cx - 80 * s, l)); x1 = Math.min(Math.max(x1, cx + 80 * s), (low ? this.eR : this.bR) - w5);
        this.close = Math.max(x0 - ox, ox - x1) > -130 * s; }
    } else {
      y0 = y1 = vy + T.digitsY * s; h0 = T.digits * s; x0 = vx - T.digitsX * s; x1 = vx + T.digitsX * s;
      const dx = this.diamond.x - vx, push = clamp(Math.abs(dx) + 15 * s - T.digitsX * s, 0, T.digitsPush * s) * (1 - smoothstep(18 * s, 30 * s, Math.abs(this.diamond.y - y0)));
      if (dx < 0) x0 -= push; else x1 += push;
      if (this.kit) { // on a narrow glass they stay on it: whoever has no room beside the symbol goes above it
        const thumb = y0 > this.thumbs, l = (thumb ? this.eL : this.bL) + g.textWidth(3, h0) + 2, r = (thumb ? this.eR : this.bR) - g.textWidth(5, h0) - 2, lift = 22 * s;
        if (x0 < l) { y0 -= lift * clamp((l - x0) / (30 * s), 0, 1); x0 = l; } if (x1 > r) { y1 -= lift * clamp((x1 - r) / (30 * s), 0, 1); x1 = r; }
      }
    }
    if (this.kit && !boxed && !land) { // and below the first row, the altitude also below a map that found no room on the deck
      const m = this.layout.map, first = this.rowT + 22 * s; y0 = Math.max(y0, first); y1 = Math.max(y1, this.hands && this.hands.panel && !this.onDeck && this.map > 0.05 ? Math.max(first, m.y + m.h + 14 * s) : first); if (chase) y0 = y1;
    }
    const r = boxed || land ? 7 : 16;
    this.sx = this.ease(this.sx, x0, r, dt); this.sy = this.ease(this.sy, y0, r, dt); this.sh = this.ease(this.sh, h0, 7, dt);
    this.ax = this.ease(this.ax, x1, r, dt); this.ay = this.ease(this.ay, y1, r, dt); this.ah = this.ease(this.ah, h1 || h0, 7, dt);
  }
  /** Middle of the row in which the speed stands while she rolls, and the numbers of the touchdown beside it. */
  speedRow() { const y = this.fy - 112 * this.s; return this.kit ? Math.max(y, this.rowT + 6 * this.s) : y; }
  /** Right edge of that number: beside the middle, but on a phone clear of the corner buttons and of the strip that stands under it. */
  speedCol() { const s = this.s, x = this.cx - 52 * s; return this.kit ? Math.max(x, Math.max(this.cL, this.kit === SMALL ? this.eL + 52 * s : -FREE) + this.g.textWidth(4, 27 * s) + 15 * s) : x; }
  /** Rolling: airspeed until the nose is down, then speed over the ground, marked G. */
  drawSpeed(st, kt) {
    const g = this.g, s = this.s, h = this.sh, x = this.sx, y = this.sy;
    g.pen(1.35, 1, HOT);
    if (st.wowNose) { const w = g.num(st.gs * MS2KT, x, y, h, 1, 0, 1); g.reserve(x, y, w + 13 * s + g.text('G', x - w - 13 * s, y, h, 1), h, 1); }
    else g.reserve(x, y, g.num(kt, x, y, h, 1, 0, 1), h, 1);
  }
  /** The Mach number, while it means something: small, at the foot of the speed tape, or on top of the speed where that rides with the symbol. */
  drawMach(st, chase, boxed) {
    const ink = machInk(st); if (ink < 0.03) return;
    const g = this.g, s = this.s, base = g.gain, h = this.digit(12), l = this.label(9.5), n = Math.max(st.mach, 0);
    const w = g.textWidth(1, l) + 3 * s + g.textWidth(3, h), x = boxed ? this.cx - this.tapeX * s + w / 2 : this.sx, y = boxed ? this.fy + this.tapeHalf() + (this.kit ? 9.5 : 14) * s : this.sy - (this.sh + h) / 2 - (chase ? Math.max(9 * s, 7) : Math.max(5.5 * s, 5));
    if (!boxed && this.cautionT === 0 && Math.abs(y - this.fy - this.cautionY * s) < 14 * s + h / 2 + 4 && x > this.cx - this.cautionW / 2 - 4) return;   // a caution stands right there
    g.gain = base * ink; g.pen(1.1, 1, GREEN); g.num(n, x, y, h, 1, 1, 1); g.text('M', x - w, y + (h - l) / 2, l, -1); g.reserve(x, y, w, h, 1); g.gain = base;
  }
  drawDigits(st, kt, altFt, raFt, chase, boxed) {
    const g = this.g, s = this.s, h = this.sh;
    g.pen(boxed ? 1.15 : 1.35, 1, HOT);
    g.reserve(this.sx, this.sy, g.num(kt, this.sx, this.sy, h, 1, 0, 1), h, 1);
    const radar = altFt < 5000, w = g.num(stepAltitude(radar ? raFt : altFt), this.ax, this.ay, this.ah, -1, 0, 1);
    g.pen(1.05, 0.9, GREEN);
    if (radar) g.text('R', this.ax + w + 5 * s, this.ay + h * 0.16, h * 0.66, -1);
    g.reserve(this.ax, this.ay, w + (radar ? 5 * s + g.textWidth(1, h * 0.66) : 0), this.ah, -1);
    const l = this.label(9), under = 21 * s + (this.kit ? Math.max(0, (h + l) / 2 + 7 - 21 * s) : 0);   // letters that did not shrink with the rest need more air
    if (chase && !boxed) { g.reserve(this.sx, this.sy + under, g.text('KEAS', this.sx, this.sy + under, l, 1), l, 1); g.reserve(this.ax, this.ay + under, g.text('FT', this.ax, this.ay + under, l, -1), l, -1); }
    // sink rate under the altitude for the last 200 ft (all the way down in chase, where there is no ladder)
    this.drawMach(st, chase, boxed);
    const show = Math.max(this.ground, chase ? 0.9 : 0);
    if (show > 0.02) {
      const fps = Math.round(-st.vs * M2FT), y = this.ay + (chase ? under + 18 * s : 25 * s), d = this.digit(13);
      g.pen(1.05, show, GREEN);
      g.text(fps >= 0 ? '`' : '^', this.ax + 1 * s, y, 11 * s, -1);
      g.reserve(this.ax, y, 14 * s + g.num(Math.abs(fps), this.ax + 14 * s, y, d, -1, 0, 1), d, -1);
    }
  }

  // ------------------------------------------------------------------ rollout
  /** Sink rate and touchdown point beside the speed, for the few seconds in which nobody can think of anything else. No verdict: that is the card's job. */
  drawTouch(age) {
    const g = this.g, s = this.s, ink = this.touchInk = age > -0.1 ? this.touchLeft * (1 - smoothstep(T.tdHold, T.tdHold + T.tdFade, age)) : 0;
    if (ink < 0.02) return;
    const x = this.speedCol() + 28 * s, y = this.speedRow(), h = this.digit(13), half = this.kit ? Math.max(10 * s, h / 2 + 2.5) : 10 * s;
    g.pen(1.25, ink, HOT);
    g.reserve(x, y - half, g.text(this.touch, x, y - half, h, -1), h, -1);
    g.reserve(x, y + half, g.text(this.touchFt, x, y + half, h, -1), h, -1);
  }
  /** In the upright cockpit of a closed phone the strip would stand beside the glass, and the screen in the deck shows the same one, larger. */
  get noStrip() { return this.kit === SMALL && this.onDeck && this.mode !== 'chase'; }
  /** Middle of the strip that is the runway while she rolls. */
  stripX() { return Math.max(this.cx - 214 * this.s, this.eL + (this.kit === SMALL ? 38 : 16) * this.s); }
  drawRollout(st, dt, rwy, lvl, ink) {
    if (this.noStrip) return;
    const g = this.g, s = this.s, d1 = this.digit(13), l1 = this.label(8.5), under = 17 * s + (this.kit ? Math.max(18 * s, (d1 + l1) / 2 + 6) : 18 * s), reach = (this.kit === SMALL ? 74 : 92) * s;
    let foot = this.rowB - (this.kit === SMALL ? 57 * s + 5 : 77 * s); if (this.kit === FULL && this.onDeck && this.mode !== 'chase') foot = Math.min(foot, this.lastRow(false) - 17 * s - l1 / 2 - under); // its words end above the hand of the speedbrake
    const fy = Math.min(this.fy, foot - reach), top = fy - reach, bot = fy + reach, L = bot - top;
    const d = -st.pos.z, rem = Math.max(0, rwy.length - d), gs = st.gs, base = g.gain;
    this.decel = this.ease(this.decel, -st.accelX, 5, dt);
    g.gain = base * ink;
    // left: the runway as a strip, you on it, and a ring where you will stop at the present deceleration
    const x = this.stripX(), w = 5 * s, at = (m) => bot - clamp(m / rwy.length, 0, 1) * L;
    g.pen(1, 0.75, GREEN);
    g.line(x - w, bot, x - w, top); g.line(x + w, bot, x + w, top); g.line(x - w, bot, x + w, bot);
    g.pen(1.8, 1, GREEN); g.line(x - w * 2, top, x + w * 2, top);
    g.pen(1, 0.7, GREEN);
    for (let m = 1; m < 5; m++) g.line(x - w, bot - L * m / 5, x + 0 * s, bot - L * m / 5);
    g.pen(1, 1, HOT);
    const me = at(d); g.wedge(x + 20 * s, me, x + 6.5 * s, me, 6 * s);
    if (this.decel > 0.35 && gs > 3) {
      const stop = d + gs * gs / (2 * this.decel), long = stop > rwy.length;
      g.pen(1.4, long && !this.blink() ? 0.3 : 1, long ? AMBER : HOT);
      const y = long ? top - 11 * s : at(stop);
      if (long) { const k = 4.5 * s; g.line(x - k, y - k, x + k, y + k); g.line(x + k, y - k, x - k, y + k); } else g.ring(x, y, 4 * s);
    }
    g.pen(1.1, 1, HOT); g.reserve(x, bot + 17 * s, g.num(Math.floor(rem * M2FT / 100) * 100, x, bot + 17 * s, d1, 0, 0, 1), d1, 0);
    g.pen(0.95, 0.75, GREEN); g.reserve(x, bot + under, g.text('FT LEFT', x, bot + under, l1, 0), l1, 0);
    // right: deceleration, actual against what stops you 1,000 ft before the end. On a small glass the ring on the strip says as much
    if (lvl < 2 && this.kit !== SMALL) {
      const q = this.cx + 214 * s, unit = L / T.decelMax;
      g.pen(1.05, 0.85, GREEN);
      g.line(q, top, q, bot);
      for (let m = 0; m < 5; m++) { const t = (m % 4 ? 5 : 10) * s; g.line(q - t / 2, bot - L * m / 4, q + t / 2, bot - L * m / 4); }
      const ya = bot - clamp(this.decel * M2FT, 0, T.decelMax) * unit;
      const v = gs * M2FT, need = Math.min(T.decelMax, v * v / (2 * Math.max(10, rem * M2FT - 1000)));
      g.pen(1.1, 1, HOT); g.wedge(q - 19 * s, ya, q - 6 * s, ya, 6 * s);
      const yc = bot - need * unit;
      g.wedge(q + 16 * s, yc, q + 6 * s, yc, 5.5 * s); g.line(q + 16 * s, yc, q + 24 * s, yc);
      g.pen(0.95, 0.75, GREEN); const l2 = this.label(9.5); g.reserve(q, bot + 17 * s, g.text('DECEL', q, bot + 17 * s, l2, 0), l2, 0);
      if (st.brake > 0.05) { g.pen(1.05, 1, HOT); g.reserve(q, bot + under, g.text('BRAKES', q, bot + under, l1, 0), l1, 0); }
    }
    g.gain = base;
  }

  // ------------------------------------------------------------------ fixed windows
  /** The caution box has two places, over and under the flight path. Asked once, when it comes on: who is low or dives sees the runway right where the upper one is. */
  placeCaution(w, chase, raFt, wow) {
    let up = wow || this.touchInk > 0 ? T.cautionTouch : T.caution, low = chase ? T.cautionLowChase : T.cautionLow;
    if (this.kit === SMALL) { const H = T.hand; up = wow || this.touchInk > 0 ? H.landCaution : (this.rowT - this.fy) / this.s + H.rows; if (!chase) low = !this.hands ? H.lowCaution : Math.min(H.lowCaution, this.cx - w / 2 - 20 * this.s < this.wordL + this.g.textWidth(8, 14.5 * this.s) ? (this.wordY - this.fy) / this.s - 26 : (this.eB - this.fy) / this.s - 15); } // between the words of the last row, or above it, never on a caption
    else if (this.kit && !chase) {
      low = Math.min(low, ((this.onDeck ? this.lastRow(false) : this.rowB - 20 * this.s) - this.fy) / this.s - 27); // in a low window the last row has come up, and above a deck as well
      if (this.onDeck && !wow && !this.touchInk) up = Math.max(up, (this.rowT - this.fy) / this.s + 27);              // there the first row has come down: not on the word of the gear
    }
    if (wow || this.ground > 0.02) return up;       // down there are the bars that stand for the ground
    const n = this.inTheWay(up, w, raFt > 320 ? 24 : 4); return n && this.inTheWay(low, w, 4) <= n ? low : up;
  }
  /** How much a box of width w at height y (px from the middle of the field) would hide. ahead: px more below it, because the runway comes up from there. */
  inTheWay(y, w, ahead) {
    const g = this.g, p = this.p, s = this.s, cx = this.cx, hw = w / 2 + 16 * s, hh = 14 * s, l = cx - hw, r = cx + hw; y = this.fy + y * s;
    const u = y - hh - 4 * s, d = y + hh + ahead * s, half = this.rwy.width / 2, end = -this.rwy.length, x = this.nav, reach = T.wing * s; let n = 0;
    if (Math.abs(this.vx - cx) < hw + reach && Math.abs(this.vy - y) < hh + reach) n += 8;
    if (!this.snap && g.room(cx, y, w / 2, hh) < 0.05) n += 8; // after a cut the text of the last frame belongs to another view
    if (p.segment(x - half, 0, 0, x + half, 0, 0) && p.through(l, u, r, d) || p.segment(x + half, 0, 0, x + half, 0, end) && p.through(l, u, r, d)
      || p.segment(x + half, 0, end, x - half, 0, end) && p.through(l, u, r, d) || p.segment(x - half, 0, end, x - half, 0, 0) && p.through(l, u, r, d)) n += 4;
    if (Math.abs(this.diamond.x - cx) < hw + T.ring * s && this.diamond.y > u - T.ring * s && this.diamond.y < d + T.ring * s) n += 2;
    if (this.overlay > 0.02 && p.segment(x, 0, 2286, x, 0, -305) && p.through(l, u, r, d)) n += 1;
    return n;
  }

  /** Cautions: framed, flashing and amber, so shape and motion carry it without the colour. */
  drawCaution(st, dt, rank, chase, raFt, wow, on) {
    if (!st.caution || rank >= 8) { this.cautionT = wow ? 9 : this.cautionT + dt; return; }
    const g = this.g, s = this.s, cx = this.cx, word = cautionText(st), h = 15 * s, w = g.textWidth(word.length, h) + 24 * s;
    if (this.snap || this.cautionT > T.cautionGap || this.kit === SMALL && this.cautionY > 0 && this.ground > 0.02) this.cautionY = this.placeCaution(w, chase, raFt, wow); // on a small glass it makes room for the bars of the ground when they come
    const y = this.fy + this.cautionY * s; this.cautionT = 0; this.cautionW = w;
    g.pen(1.4, on ? 1 : 0.35, AMBER);
    g.text(word, cx, y, h, 0); g.reserve(cx, y, w, 28 * s, 0);
    g.box(cx - w / 2, y - 14 * s, w, 28 * s);
    g.wedge(cx - w / 2 - 16 * s, y, cx - w / 2 - 5 * s, y, 7 * s); g.wedge(cx + w / 2 + 16 * s, y, cx + w / 2 + 5 * s, y, 7 * s);
  }
  /** What the guidance is doing, in the words of the real set. */
  modeWord(st, dt, rank) {
    const gd = st.guid; let word = '';
    switch (rank) {
      case 0: word = gd.sTurn ? 'S-TRN' : 'ACQ'; break;
      case 1: word = gd.sTurn ? 'S-TRN' : 'HDG'; break;
      case 2: word = 'PRFNL'; break;
      case 3: { const e = Math.abs(gd.hErr); this.capture = this.capture ? e < 60 : e < 20; word = this.capture ? 'OGS' : 'CAPT'; break; }
      case 4: case 5: word = 'FLARE'; break;
      case 6: word = 'FNLFL'; break;
      default:
        if (st.chute !== this.chuteWas) { this.chuteWas = st.chute; this.chuteT = 0; }
        this.chuteT += dt;
        if (st.chute === CHUTE.REEFED || st.chute === CHUTE.FULL) word = 'CHUTE';
        else if (st.chute === CHUTE.JETTISONED && this.chuteT < 3) word = 'JETT';
        else if (st.chute === CHUTE.FAILED && this.chuteT < 8) word = 'NO CHUTE';
    }
    if (word !== this.word) { this.word = word; this.wordT = this.snap ? 9 : 0; }
    this.wordT += dt;
    return word;
  }

  whoFlies(st, dt) { if (st.autopilot !== this.autoWas) { this.autoWas = st.autopilot; this.autoT = 0; } this.autoT += dt; }
  /** The landing gear, from the moment it is wanted until it has been down for a while. */
  drawGear(st, dt, rank, raFt, wow, on, x, y) {
    const g = this.g, s = this.s;
    if (st.gear !== this.gearWas) { if (st.gear === GEAR.DOWN && this.gearWas === GEAR.TRANSIT) this.gearDownT = 0; this.gearWas = st.gear; }
    this.gearDownT += dt;
    if (wow) return;
    g.pen(1.25, 1, HOT);
    if (st.gear !== GEAR.UP && (st.gear !== GEAR.DOWN || this.gearDownT < 5) || rank >= 4 && raFt < 320) g.reserve(x, y, 92 * s, 16 * s, -1);
    if (st.gear === GEAR.UP && rank >= 4 && raFt < 320) { if (on) { g.text('GEAR', x, y, 16 * s, -1); g.box(x - 6 * s, y - 13 * s, 70 * s, 26 * s); } }
    else if (st.gear === GEAR.TRANSIT) g.text('GR', x, y, 16 * s, -1);
    else if (st.gear === GEAR.DOWN && this.gearDownT < 5) g.text('GR-DN', x, y, 16 * s, -1);
    else if (st.gear === GEAR.FAILED && on) { g.pen(1.3, 1, AMBER); g.text('GR FAIL', x, y, 16 * s, -1); }
  }
  /** Wind as seen from above with the nose up. Direction in ax, ay (screen), strength in ws and, smoothed, in wind; answers how much of it to show: it fades, so that a wind around the threshold does not come and go. */
  feelWind(st, dt) {
    const wx = st.wind.x, wz = st.wind.z, ch = Math.cos(st.hdg), sh = Math.sin(st.hdg), wr = wx * ch + wz * sh, wf = wx * sh - wz * ch, n = Math.hypot(wr, wf), ws = n * MS2KT;
    this.wind = this.ease(this.wind, ws, 1.5, dt); if (!(ws > 0.5)) return 0; this.wax = wr / n; this.way = -wf / n; return smoothstep(2, 3, this.wind);
  }
  drawArrow(x, y, r) { // points where the air is going
    const g = this.g, ax = this.wax, ay = this.way; g.line(x - ax * r, y - ay * r, x + ax * r * 0.4, y + ay * r * 0.4); g.wedge(x + ax * r * 0.25, y + ay * r * 0.25, x + ax * r * 1.15, y + ay * r * 1.15, 4.6 / 11 * r);
  }

  /** The words of the small dress keep to the edges: the gear upper left, the computer upper right, what the guidance is doing lower left, the wind lower right.
   *  Where the speedbrake is, and in whose hands, is said by the lever under the thumb. */
  drawEdges(st, dt, lvl, rank, chase, raFt, wow) {
    const g = this.g, s = this.s, l = chase ? this.eL + T.hand.edge : this.wordL, r = chase ? this.eR - T.hand.edge : this.wordR, top = this.rowT, low = chase ? this.rowB : this.wordY, on = this.blink(), h = 14.5 * s, d = this.leastDigit, c = this.leastLabel;
    const x = (!chase && this.hands?.panel ? Math.min(this.cR, T.hand.small.gus * this.w) : this.cR) - T.hand.edge;
    this.drawGear(st, dt, rank, raFt, wow, on, this.cL + T.hand.edge + 6 * s, top); this.whoFlies(st, dt);
    if (!wow && lvl < 2 && st.autopilot && (on || this.autoT >= 5)) { g.pen(1.2, 1, this.autoT < 5 ? HOT : GREEN); g.reserve(x, top, g.text('AUTO', x, top, h, 1), h, 1); }
    if (!wow && lvl < 2 && Math.abs(this.nav) > 4) { g.pen(1.25, on ? 1 : 0.35, AMBER); const y = top + (st.autopilot ? 22 * s : 0); g.reserve(x, y, g.text('MLSNV', x, y, h, 1), h, 1); }
    this.drawCaution(st, dt, rank, chase, raFt, wow, on);
    if (lvl >= 2) return;
    const word = this.modeWord(st, dt, rank), x0 = wow && low < this.rowB && !this.noStrip ? Math.max(l, this.stripX() + g.textWidth(7, this.label(8.5)) / 2 + 10) : l; // FT LEFT stands beside it then
    if (word && rank < 8) { g.pen(1.15, 1, this.wordT < 2 ? HOT : GREEN); g.reserve(x0, low, g.text(word, x0, low, h, -1), h, -1); }
    const blow = this.feelWind(st, dt); if (blow > 0.05 && (chase || rank < 8)) { // rolling, the last row of the cockpit lies on the lit lamps, and the number no longer decides anything
      g.pen(1, 0.85 * blow, GREEN); let x = r - g.text('KT', r, low + (d - c) / 2, c, 1) - 4; const w = g.num(this.wind, x, low, d, 1, 0, 1); x -= w + 15 * s;
      g.reserve(r, low, r - x + 12 * s, d, 1); g.pen(1.15, 0.9 * blow, GREEN); this.drawArrow(x, low, 10 * s);
    }
  }

  drawWindows(st, dt, lvl, rank, chase, raFt, wow) {
    const g = this.g, s = this.s, cx = this.cx, fy = this.fy, gd = st.guid, on = this.blink();
    if (this.kit === SMALL) { this.drawEdges(st, dt, lvl, rank, chase, raFt, wow); return; }
    const top = Math.max(fy - 152 * s, this.rowT), row = this.lastRow(chase), onGlass = this.onDeck && !chase, side = (chase ? 250 : onGlass ? this.tapeX - 50 /* between the tapes: below a notch this row is level with their upper ends */ : this.hands ? 184 : 196) * s;
    const clear = chase ? T.orbiter * this.p.pxPerRad : 0; // the lower row is level with her wings

    this.drawGear(st, dt, rank, raFt, wow, on, cx - side, top); // upper left

    // upper right: who is flying, flashing 5 s, then steady on the situation line
    const M = this.layout.map, tr = this.kit && !this.onDeck && top - 12 * s < M.y + M.h ? Math.min(cx + side, this.cR, M.x - 2) : cx + side; // beside the map, not under it
    this.whoFlies(st, dt);
    if (!wow && lvl < 2 && (this.autoT < 5 || this.kit && st.autopilot)) { const calm = this.autoT >= 5; g.pen(1.25, on || calm ? 1 : 0, calm ? GREEN : HOT); g.reserve(tr, top, g.text(st.autopilot ? 'AUTO' : 'CSS', tr, top, 16 * s, 1), 16 * s, 1); }
    if (!wow && lvl < 2 && Math.abs(this.nav) > 4) { g.pen(1.25, on ? 1 : 0.35, AMBER); const y = top + (this.autoT < 5 || this.kit && st.autopilot ? 23 : 0) * s, w = g.text('MLSNV', tr, y, 16 * s, 1); if (this.kit) g.reserve(tr, y, w, 16 * s, 1); }   // on a deck a rung of the ladder comes by there

    this.drawCaution(st, dt, rank, chase, raFt, wow, on);
    if (lvl >= 2) return;

    // lower left: guidance mode word; brackets for two seconds when it changes
    const word = this.modeWord(st, dt, rank);
    let wordX = cx - Math.max(side, clear + g.textWidth(Math.max(word.length, 5), 14.5 * s)); // five letters: most are not longer, so the column stands still
    if (this.kit && chase) wordX = Math.max(wordX, this.eL + 51 * s); // and the wind to the left of it, clear of the thumb
    const wd = this.digit(10), wc = this.label(8.5), windX = cx - (this.tapeX + 27) * s, windL = windX + 9 * s + 5; if (onGlass) wordX = windL + g.textWidth(2, wd) + 4 + g.textWidth(2, wc) + 14; // right of the wind
    if (word && rank < 8) {
      const x = wordX, h = 14.5 * s, low = row;
      g.pen(1.2, 1, this.wordT < 2 ? HOT : GREEN);
      g.reserve(x, low, g.text(word, x, low, h, -1), h, -1);
      if (this.wordT < 2) { const w = g.textWidth(word.length, h), k = 6 * s, b = 12 * s; g.pen(1.1, 1 - this.wordT / 2, HOT); g.line(x - k, low - b, x - k, low + b); g.line(x - k, low - b, x, low - b); g.line(x - k, low + b, x, low + b); g.line(x + w + k, low - b, x + w + k, low + b); g.line(x + w, low - b, x + w + k, low - b); g.line(x + w, low + b, x + w + k, low + b); }
    }

    // lower right: speedbrake, actual above the line, command arrow below
    const x0 = cx + (chase ? clear + 25 * s : 74 * s), len = clamp(this.eR - 8 * s - x0, 70 * s, 128 * s), y = row + 1 * s, act = clamp(st.speedbrake, 0, 1), cmd = clamp(st.speedbrakeCmd, 0, 1);
    g.pen(1.05, 0.85, GREEN);
    g.line(x0, y, x0 + len, y);
    for (let i = 0; i < 5; i++) { const t = (i % 4 ? 3 : 6) * s; g.line(x0 + len * i / 4, y - t, x0 + len * i / 4, y + t); }
    g.pen(1.1, Math.abs(act - cmd) > 0.2 && !on ? 0.3 : 1, HOT);
    g.wedge(x0 + len * act, y - 14 * s, x0 + len * act, y - 3 * s, 6 * s);
    g.pen(1.1, 1, HOT);
    g.wedge(x0 + len * cmd, y + 13 * s, x0 + len * cmd, y + 3 * s, 5.5 * s); g.line(x0 + len * cmd, y + 13 * s, x0 + len * cmd, y + 20 * s);
    const lit = chase ? 1 : 1 - this.ground * this.air, c = this.label(9.5); // on the glass the ground comes up through it
    g.pen(0.95, 0.8 * lit, GREEN); if (lit > 0.2) g.reserve(x0 - 9 * s, y, g.text('SB', x0 - 9 * s, y, c, 1), c, 1);

    // situation line: bottom centre on the glass. In the chase view the orbiter flies there, so it goes under the mode word, one below the other,
    // and says nothing about CSS, which is how she is always flown. On a phone it stays away: AUTO stands in the upper corner, and the lever under the thumb has a light of its own
    if (rank < 8 && !this.kit) {
      const h = c, first = wow || this.autoT < 5 ? '' : st.autopilot ? 'AUTO' : chase ? '' : 'CSS', sb = st.speedbrakeAuto ? '' : 'SB MAN';
      const w1 = first ? g.textWidth(first.length, h) : 0, w2 = sb ? g.textWidth(sb.length, h) : 0, gap = first && sb ? 16 * s : 0;
      const x = chase ? wordX : cx - (w1 + w2 + gap) / 2, ly = row + (chase ? 23 : 27) * s;
      g.pen(1, 0.8, GREEN);
      if (first) g.reserve(x, ly, g.text(first, x, ly, h, -1), h, -1);
      if (sb) { const sx = chase ? x : x + w1 + gap, sy = chase && first ? ly + 16 * s : ly; g.reserve(sx, sy, g.text(sb, sx, sy, h, -1), h, -1); }
    }

    // wind, under the airspeed. Above a deck there is no room for that: it is the first thing in the last row
    const blow = this.feelWind(st, dt) * (onGlass && wow ? 0 : 1); // rolling, the length of the runway stands in its place
    if (blow > 0.05) {
      const F = T.hand.full, own = this.hands && !chase && !this.onDeck, near = own ? clamp((row + 24.5 * s - F.lift + wd / 2 + 2 - F.end * this.h) / 17, 0, 1) : 0;
      const x = onGlass ? windX : chase ? Math.max(Math.min(cx - 300 * s, wordX - 27 * s), this.eL + 24 * s) : cx - this.tapeX * s, yy = onGlass ? row : row + 2 * s - (own ? F.lift + 11.5 * near : 0);
      g.pen(1.15, 0.9 * blow, GREEN); this.drawArrow(x, yy, (onGlass ? 9 : 11 - 2 * near) * s);
      g.pen(1, 0.85 * blow, GREEN);
      const d = wd, c = wc, unit = g.textWidth(2, c) + (onGlass ? 4 : 8 * s), w = g.textWidth(this.wind < 9.5 ? 1 : this.wind < 99.5 ? 2 : 3, d) + unit, ky = onGlass ? row : yy + (22.5 - 3.5 * near) * s, l = onGlass ? windL : x - w / 2;
      g.num(this.wind, l, ky, d, -1, 0, 1); g.text('KT', l + w, onGlass ? ky + (d - c) / 2 : ky, c, 1); g.reserve(l + w / 2, ky, w, d, 0);
    }
  }

  // ------------------------------------------------------------------ standby readout after a HUD failure
  drawBackup(st, chase, altFt, raFt, wow) {
    this.placeBackup(chase);
    const g = this.g, s = this.s, b = this.layout.backup, y = b.y + 34 * s, cap = b.y + 12 * s, h = this.label(8.5), all = !this.nosed;
    g.pen(1, 1, STANDBY);
    g.shade(b.x, b.y, b.w, b.h, 0.55);
    g.pen(0.9, 0.5, STANDBY); g.box(b.x, b.y, b.w, b.h);
    const c0 = b.x + (all ? 48 : 44) * s, c1 = b.x + 136 * s, c2 = b.x + 224 * s;
    g.pen(0.95, 0.75, STANDBY);
    g.reserve(c0, cap, g.text('KEAS', c0, cap, h, 0), h, 0);
    if (all) { g.reserve(c1, cap, g.text(altFt < 5000 ? 'RAD ALT' : 'ALT', c1, cap, h, 0), h, 0); g.reserve(c2, cap, g.text('SINK', c2, cap, h, 0), h, 0); }
    g.pen(1.25, 1, STANDBY);
    g.reserve(c0, y, g.num(st.eas * MS2KT, c0, y, 19 * s, 0, 0, 1), 19 * s, 0);
    if (!all) return;
    g.reserve(c1, y, g.num(stepAltitude(altFt < 5000 ? raFt : altFt), c1, y, 19 * s, 0, 0, 1), 19 * s, 0);
    g.reserve(c2, y, g.num(wow ? 0 : -st.vs * M2FT, c2, y, 19 * s, 0, 0, 1), 19 * s, 0); // the struts still work, the vehicle does not sink any more
  }

  dispose() { this.g.dispose(); }
}

/** @returns {{scene, camera, layout, resize, update, onEvent, reset, dispose}} see docs/DESIGN.md section 8 */
export function createHud() { return new Hud(); }
