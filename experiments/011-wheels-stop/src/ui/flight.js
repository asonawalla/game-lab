// Everything the interface puts over the flying itself: what the radio says, hints, key prompts, failures, the stick of the mouse, the frame rate. Dark plates with white words, one at a time in each place.
// The display owns the middle of the picture, so all of this stands at the edges: hints, a failure and toasts below each other in one lane at the top, prompts at the left, the radio at the bottom.
// On a screen that is touched (shared/layout.js, touch.css) the prompts are lights and arrows on the controls (touch.js), and the radio has a slot of its own.
// update() runs every frame: it only compares numbers, and touches the page when an answer changes. No allocation in the steady state.
import { h, s as svg, setOn, setText } from './dom.js';
import { capsFor, flipped } from './controls.js';
import { PROMPTS, createPrompts } from './prompts.js';
import { joinKeys, joinSaid } from './format.js';
import { FAILURES } from '../sim/failures.js';
import { FT2M } from '../shared/units.js';

const FLIGHT_UI = {
  captionBase: 1.7, captionPerChar: 0.052, captionMax: 9,                    // s on screen
  captionPx: 44,                                                             // px: two lines over the picture are enough
  failureNote: 8,                                                            // s for which a failure is told
  // Before a thumb has pulled for the first time, a thumb of glass shows how. s before it comes, ft at which the one at the start of the drill has to be gone: from there on the coach says "Not yet"
  // (game/coach.js), stick below which nobody is pulling yet, stick that is a pull and s for which it has to last, s of praise; at the lever: how far open is open, s it stays at most
  showAt: 0.7, showTo: 2900, showPull: 0.15, showDone: 0.25, showHeld: 0.2, showEnd: 1.3, boards: 0.5, boardsFor: 10,
};
const LOOK = { // words, the control it stands for, which of its caps (all when missing). When a prompt shows is in prompts.js; what "Pull" is with the controls reversed is in relabel()
  pull: ['Pull', 'Nose up', 0], ease: ['Ease off', 'Nose down', 0], gear: ['Landing gear', 'Landing gear', 0], chute: ['Drag chute', 'Drag chute', 0], nose: ['Lower the nose slowly', 'Nose down', 0],
  brake: ['Hold the brakes', 'Wheel brakes', 0], left: ['Steer left', 'Bank and steer', 0], right: ['Steer right', 'Bank and steer', 1], steer: ['Steer', 'Bank and steer'],
};
/** Seen from the side, nose to the right; and the end of a thumb. */
const SHUTTLE = 'M30 13.5c-1-4-5-5.2-9-5.2L9.5 7.3 5.2 1H2l2 8v5l4 2.5h15.5c3.5 0 6.5-1 6.5-3z', THUMB_SHAPE = 'M14 96C15 70 11 58 11 34C11 12 20 3 32 3S53 12 53 34C53 58 49 70 50 96z';
/** The fin seen from behind, and the two halves of its rudder: open they are the speedbrake. */
const FIN = ['M5 22.5h22', 'M15.4 2.5v17h-5l2.2-17z', 'M16.6 2.5v17h5l-2.2-17z'];

export function createFlight(root, ctx) {
  const caption = h('div', { class: 'caption', role: 'status', 'aria-live': 'polite' }, h('b', {}), h('span', {})), hint = h('div', { class: 'hint' });
  const column = h('div', { class: 'prompts', 'aria-hidden': 'true' }), cap = {}, box = {};
  for (const id of PROMPTS) column.append(box[id] = h('div', { class: 'prompt', data: { id } }, cap[id] = h('kbd', {}), h('span', {}, LOOK[id][0])));
  const dot = h('i'), stick = h('div', { class: 'stick', 'aria-hidden': 'true' }, dot), chip = h('div', { class: 'chip', 'aria-hidden': 'true' });
  const pace = h('b', {}), paceKey = h('kbd', {}), skip = h('div', { class: 'skip', 'aria-hidden': 'true' }, pace, paceKey);
  const sign = h('b', {}, 'Nose up'), lane = h('div', { class: 'lane', 'aria-live': 'polite' }, hint), show = h('div', { class: 't-show', 'aria-hidden': 'true' }, h('div', { class: 'say' }, svg('svg', { viewBox: '0 0 32 24', class: 'she' }, svg('path', { d: SHUTTLE })), svg('svg', { viewBox: '0 0 32 24', class: 'fin' }, svg('path', { d: FIN[0] }), svg('path', { d: FIN[1], class: 'left' }), svg('path', { d: FIN[2], class: 'right' })), sign),
    h('div', { class: 'trail' }), h('div', { class: 'thumb' }, svg('svg', { viewBox: '0 0 64 96' }, svg('path', { d: THUMB_SHAPE }), svg('path', { d: 'M21 24q11-13 22 0', class: 'nail' }))));
  const el = h('div', { class: 'flight' }, lane, column, skip, stick, caption, chip);
  root.append(el);

  const prompts = createPrompts((id, on) => setOn(box[id], 'on', on && device !== 'touch'));        // thumbs have them on the controls
  let device = '', invert = null, invertStick = null, said = false, times = 0, seen = 0, sx = 9, sy = 9, frames = 0, ms = 0, capTimer = 0, hintTimer = 0, dim = -1;
  let hands = false, sunk = -1, lastT = 0;                                      // hands: a screen to be touched
  let shows = '', did = 0, praise = -1, opened = false, handle = -1;            // the thumb that shows how: what it shows, s of a real pull so far, when it was done, the boards have been, where the lever is
  const timers = new Set();
  const wait = (s, fn) => { const id = setTimeout(() => { timers.delete(id); fn(); }, s * 1000); timers.add(id); return id; };
  const drop = (id) => { clearTimeout(id); timers.delete(id); };

  function relabel(d, st) {
    device = d; invert = st.invertPitch; invertStick = st.invertStick;
    for (const id of PROMPTS) { setOn(box[id], 'on', prompts.on[id] && d !== 'touch'); const [, action, n] = LOOK[id], caps = capsFor(action, d, st); setText(cap[id], n === undefined ? (d === 'mouse' ? 'Mouse' : caps.join(' ')) : caps[n] || caps[0] || ''); }
    setText(box.pull.lastChild, flipped(d, st) ? 'Nose up' : LOOK.pull[0]); setText(paceKey, capsFor('Skip ahead', d, st)[0] || '');
  }
  /** Balanced lines are shorter than the box they were balanced in: measure the words and let the box follow. */
  const words = document.createRange();
  function fitHint() {
    hint.style.width = ''; if (!said) return;
    words.selectNodeContents(hint); const w = words.getBoundingClientRect().width; if (w > 0) hint.style.width = `calc(${Math.ceil(w) + 1}px + var(--pad) * 2)`;
  }

  /** The slot of the radio on a phone is a small one. Writes in it; false when that is too much for it. */
  function print(text, who) { setText(caption.firstChild, who || ''); setText(caption.lastChild, text); return caption.lastChild.offsetHeight <= (root.dataset.layout === 'deck' ? caption.clientHeight : FLIGHT_UI.captionPx); }
  /** What does not fit on it goes on one after the other, whole sentences each. */
  function pages(text, who) {
    if (print(text, who)) return [text]; const out = []; let cur = '';
    for (const s of text.match(/[^.!?]+[.!?]*\s*/g) || [text]) { if (cur && !print(cur + s, out.length ? '' : who)) { out.push(cur); cur = s; } else cur += s; }
    out.push(cur); return out;
  }
  function page(list, i, who, perChar) { print(list[i], i ? '' : who); capTimer = wait(list[i].length * perChar, () => (i + 1 < list.length ? page(list, i + 1, who, perChar) : quiet(true))); }
  /** The radio is silent. On the flight deck the words stay in their slot, in the shade: spent = something is written there. */
  function quiet(spent) { setOn(caption, 'on', false); setOn(caption, 'spent', spent && ctx.progress.settings.captions !== false); }

  /** The phone has another shape: what stands in the slot was set for the old one, and its last line would be cut off. What is being said goes on in new pages, of what was said the end stays. */
  function respell() {
    const text = caption.lastChild.textContent, who = caption.firstChild.textContent; if (!hands || !text || !(caption.__on || caption.__spent)) return;
    const list = pages(text, who), last = list.length - 1; if (caption.__on && last > 0) { drop(capTimer); page(list, 0, who, FLIGHT_UI.captionPerChar + FLIGHT_UI.captionBase / text.length); } else print(list[last], last ? '' : who);
  }

  /** The toasts, which belong to somebody else, hang below what stands in the lane. */
  function stack() { root.style.setProperty('--lane', `${lane.offsetHeight ? lane.offsetHeight + 8 : 0}px`); }
  /**
   * "Down is up" is the one thing nobody guesses about a stick on glass, and the one thing that has to be known at 2,000 ft. Until it has been done once, a thumb of glass shows it: with a sign
   * at the start of the drill that is about it, and in any flight for as long as a pull is asked for and none comes; there the word at the stick says the rest. Nowhere else: high up the coach may
   * want the opposite. In the drill about the speedbrake it goes to the lever.
   */
  function teach(s, info, st, d) {
    const F = FLIGHT_UI, t = s.t, dt = Math.max(0, t - lastT); lastT = t;
    if (praise >= 0) { if (t - praise < F.showEnd && t >= praise && !info.outside) return; praise = -1; lesson('', st); return; }
    if (ctx.progress.data.seen.thumb) { if (shows) lesson('', st); return; }
    let want = '';
    if (d === 'touch' && st.hints !== false && !info.outside && !info.replay && !s.wowMain && !s.autopilot && !info.skipping) {
      const id = info.mission || '', pull = info.pull || 0, asked = prompts.on.pull;
      if (asked) want = pull < F.showPull ? 'pull' : ''; else if (id === 'drill-flare' && t > F.showAt && s.radAlt > F.showTo * FT2M) want = 'nose';
      else if (id === 'drill-speed' && !opened && t > F.showAt) { if (!s.speedbrakeAuto && s.speedbrake > F.boards) { opened = true; if (shows === 'boards') { cheer(t); return; } } else if (t < F.showAt + F.boardsFor) want = 'boards'; }
      did = (asked || shows === 'nose') && pull > F.showDone ? did + dt : 0;
      if (did > F.showHeld) { ctx.progress.markSeen('thumb'); if (shows === 'nose') cheer(t); else lesson('', st); return; }
      if (want === 'boards') { const at = Math.round((1 - s.speedbrakeCmd) * 25) / 25; if (at !== handle) { handle = at; show.style.setProperty('--at', at); } }
    } else did = 0;
    lesson(want, st);
  }
  /** Which one the glass thumb gives: '' none, 'nose' with its sign, 'pull' without, 'boards' at the lever. */
  function lesson(id, st) {
    if (id !== shows) { shows = id; if (id) { setText(sign, id === 'boards' ? 'Speedbrake' : 'Nose up'); setOn(show, 'mute', id === 'pull'); setOn(show, 'lever', id === 'boards'); setOn(show, 'done', false); } setOn(show, 'on', !!id); setOn(root, 'shows', id === 'nose'); }
    if (id) setOn(show, 'turned', !!st.invertStick && id !== 'boards');
  }
  const cheer = (t) => { praise = t; setOn(show, 'done', true); };
  /** After wheels stop the flight deck goes down, and the slot of the radio goes along. Only then is the foot of the whole picture free for the next one (class whole). */
  function sink(info) {
    const px = hands ? info.sunk ?? -1 : -1; if (px !== sunk) { sunk = px; caption.style.translate = px > 0 ? `0 ${px.toFixed(1)}px` : ''; }
    setOn(root, 'whole', hands && !info.seated && px < 0);
  }

  const api = {
    el,
    /** text: '' or null clears it. o = {hold: seconds} */
    caption(text, speaker, o = {}) {
      drop(capTimer);
      if (!text || ctx.progress.settings.captions === false) { quiet(!!caption.__on || !!caption.__spent); return; }
      setOn(caption, 'on', true); setOn(caption, 'spent', false);
      const hold = o.hold || Math.min(FLIGHT_UI.captionMax, FLIGHT_UI.captionBase + text.length * FLIGHT_UI.captionPerChar);
      if (hands) { page(pages(joinSaid(text), speaker), 0, speaker, hold / text.length); return; }
      setText(caption.firstChild, speaker || ''); setText(caption.lastChild, text); capTimer = wait(hold, () => quiet(false));
    },
    /** Drill hint. Stays until replaced or cleared, or for o.hold seconds. */
    hint(text, o = {}) {
      drop(hintTimer);
      said = !!text; if (!said) { setOn(hint, 'on', false); stack(); return; }
      setText(hint, joinKeys(text)); setOn(hint, 'urgent', !!o.urgent); setOn(hint, 'on', true); fitHint(); stack();
      if (o.hold) hintTimer = wait(o.hold, () => { said = false; setOn(hint, 'on', false); stack(); });
    },
    /** Something is broken. code from FAILURES. Its lamp on the panel stays, this does not. */
    annunciate(code) {
      const f = FAILURES[code] || { title: code, note: '' }, light = h('div', { class: 'light' }, h('b', {}, f.title), h('span', {}, f.note));
      while (lane.childElementCount > 1) lane.lastElementChild.remove(); lane.append(light); fitHint(); stack(); wait(FLIGHT_UI.failureNote, () => { light.remove(); fitHint(); stack(); }); ctx.sound('master');
    },
    /**
     * Every frame. info = {device:'keys'|'mouse'|'pad', chute:bool (fitted), assist, coach:bool (also prompt the pull and its end), stick:{x,y}|null, replay:bool, night:0..1, outside:bool (the picture is not the one from the cockpit), seated:bool (on a phone: the controls are in the picture), sunk (px that the flight deck has gone down on its way out, -1: is not on its way),
     *                      mission (id of what is flown), pull (-1..1, what the hand asks of the nose, up is positive, 0 when nobody flies), frameMs, debug:bool, debugText, skipping:bool, rate:number (time runs faster while the computer flies)}
     */
    update(s, info) {
      const st = ctx.progress.settings, d = info.device || ctx.device;
      if (d !== device || st.invertPitch !== invert || st.invertStick !== invertStick) relabel(d, st);
      prompts.update(s, info, st.hints !== false);
      sink(info); if (hands) teach(s, info, st, d);
      const n = info.skipping ? Math.max(1, Math.round(info.rate || 1)) : 0; if (n !== times) { times = n; setOn(skip, 'on', n > 0); if (n) setText(pace, `${n}x`); }
      const fails = s.failures;
      if (fails && fails.length !== seen) { if (!info.replay) for (let i = seen; i < fails.length; i++) api.annunciate(fails[i]); seen = fails.length; }
      const k = info.stick;
      setOn(stick, 'on', !!k && !info.replay);
      if (k && (Math.abs(k.x - sx) > 0.008 || Math.abs(k.y - sy) > 0.008)) { sx = k.x; sy = k.y; dot.style.transform = `translate(${(sx * 100).toFixed(1)}%, ${(sy * 100).toFixed(1)}%)`; }
      const dark = Math.round((info.night || 0) * 10) / 10; if (dark !== dim) { dim = dark; ctx.setNight(dark); }
      setOn(chip, 'on', !!info.debug);
      if (info.debug) { ms += info.frameMs || 0; if (++frames >= 20) { setText(chip, `${(ms / frames).toFixed(1)} ms  ${Math.round(1000 * frames / Math.max(1, ms))} fps${info.debugText ? `  ${info.debugText}` : ''}`); frames = 0; ms = 0; } }
    },
    /** New run: nothing left over from the last one. */
    reset() {
      for (const t of timers) clearTimeout(t); timers.clear(); seen = did = lastT = 0; praise = handle = -1; opened = false; lesson('', ctx.progress.settings); lane.replaceChildren(hint);
      said = false; times = 0; quiet(false); setOn(hint, 'on', false); setOn(skip, 'on', false); prompts.reset(); stack();
    },
    show(on) { setOn(el, 'hidden', !on); if (on) { fitHint(); stack(); } },
    fit() { hands = root.dataset.layout === 'wide' || root.dataset.layout === 'deck'; if (hands && !show.parentNode) el.append(show); respell(); fitHint(); stack(); },
    dispose() { api.reset(); el.remove(); },
  };
  relabel('keys', ctx.progress.settings);
  return api;
}
