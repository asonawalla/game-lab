// The sound of the game. One object, safe to call from the first frame: before the browser lets us make noise, without WebAudio,
// muted or paused, every method still works and captions still appear.
//
//   const audio = createAudio();
//   audio.unlock()                                    from a click or key press, as often as you like
//   audio.onCaption((text, speaker, {hold, id}) => ui.caption(text, speaker, {hold}))      text '' = take it away
//   audio.startRun(mission)   audio.endRun(record)
//   audio.update(viewState, camMode, dt, {paused, camera, reading})     every frame, menus included. camera (three.js) is optional but makes outside views spatial. reading: the coach has a line up, the radio waits
//   audio.onEvent(event, viewState)                   every sim or replay event
//   audio.screen(name|null)                           the UI's screen callback ('menu','landing','crash','replay'; others change nothing): picks music, silences the crew in the menu and in replays
//   audio.ui(name)            'move','ok','back','toggle','tick','no','master','alert'. Anything else sounds like 'ok'
//   audio.say(lineId)         one spoken line, e.g. 'yours' when a time skip ends. Only in a run, not muted; unknown ids are ignored. Returns whether it was taken
//   audio.setVolumes({master,sfx,voice,music})   audio.setMuted(bool)   audio.stats()   audio.dispose()
//   audio.setSmall(bool)      a telephone or tablet in the hands. Best before the first unlock(), but any time will do
//
// Graph: vehicle and cabin -> flight -> duck ┐
//        speech ---------------------------- ┼-> master -> limiter -> soft clip -> out
//        music -> duck, buttons ------------ ┘
//
// On an iPhone:
//   Only the END of a touch may start sound (touchend, click), never its beginning. unlock() may be called for both; it also listens for them itself.
//   A call, Siri, the locked screen or another app stop the context from outside (state 'interrupted'). It is asked back once a second and by every touch.
//   Now and then it says 'running' and its clock stands still, or it never comes back. Then the next touch makes a new one; samples and voices are kept.
//   The ringer switch silences the game and the player's own music plays on: that is what the session type 'ambient' means. 'playback' would do neither.
//   The sample rate may change when earphones come or go. Nothing here depends on it: every buffer carries its own, and the browser converts.
import { clamp } from '../shared/math.js';
import { EV, PHASE } from '../shared/state.js';
import { makeRng, hashSeed } from '../shared/rng.js';
import { renderSample } from './samples.js';
import { createBed } from './bed.js';
import { createSpeech, speechSeconds, firstClipSeconds } from './speech.js';
import { createMusic } from './music.js';
import { createComms } from './comms.js';

export const MIX = {
  sfx: 0.9, voice: 0.82, music: 1.25, ui: 0.7, trim: 1.12,
  presence: 3.5, duckSfx: 0.58, duckMusic: 0.4, duckIn: 0.06, duckOut: 0.45,        // while somebody talks
  gearRelease: 0.42, gearLock: 0.5, chirp: 0.24, thud: 0.8, noseThud: 0.5, burst: 0.75, mortar: 0.42, canopy: 0.5, chuteAway: 0.3, boom: 0.8, crash: 0.4,
  alarm: 0.13, alert: 0.085, handle: 0.16, creak: 0.075, tink: 0.035, bird: 0.05,
  brush: 0.5, spinning: 0.35,           // after a skip: sink (m/s) below which wheels only brush the runway, unheard; how much they still chirp when they are up to speed already
  maxLive: 26,                                                          // one-shots at the same time
  speechBytes: 15e6,                    // phone: decoded voices to keep, about 80 s of them; all of them would be 43 MB
  askMs: 1000, stuckMs: 2000, anewMs: 5000, // phone: how often to ask a sleeping context back; its clock may stand still that long; shortest time between two new ones (doubles while they do not help)
  dryMs: 500, dryTicks: 4,              // without update() for this long, and the page not merely busy: nobody sees us (a host that hides our frame does not say so)
};
// name -> [sample, gain, playback rate, random rate spread, shortest repeat in s]
const UI_SOUNDS = {
  move: ['tap', 0.16, 1, 0.08, 0.03], ok: ['press', 0.4, 1, 0.04, 0.05], back: ['back', 0.26, 1, 0.05, 0.05], toggle: ['toggle', 0.34, 1, 0.05, 0.03], tick: ['tick', 0.2, 1, 0.14, 0.03], no: ['no', 0.42, 1, 0.02, 0.12],
  master: ['masterAlarm', 0.13, 1, 0, 1.5], alert: ['alert', 0.09, 1, 0, 1],
};
// Low thumps are felt in a chair and are not there at all on a telephone, so there each brings a smaller copy of itself along, without its lows: name -> [playback rate, gain].
const LIFT = {
  thud: [2.8, 1.4], noseThud: [2.6, 1.7], gearRelease: [3, 3.2], gearLock: [2.6, 1.7], mortar: [2.4, 0.8], canopy: [1.7, 0.9], chuteAway: [2, 1], boom: [3.2, 1.6], tyreBurst: [1.8, 0.5], crash: [1.6, 0.5],
  no: [1.9, 1.2],
};
const LOOPS = ['pinkA', 'whiteA', 'rattle', 'grit', 'slabs', 'flap', 'chute', 'crickets'];
// Drawing order: what is needed first comes first.
const PREPARE = ['tap', 'press', 'back', 'no', 'keys', 'pad', ...LOOPS, 'hiss', 'radioOpen', 'radioClose', 'tick', 'toggle', 'crash', 'handle', 'gearRelease', 'gearLock',
  'chirp', 'thud', 'noseThud', 'mortar', 'canopy', 'chuteAway', 'tyreBurst', 'masterAlarm', 'alert', 'boom', 'creak1', 'creak2', 'tink1', 'tink2', 'bird1', 'bird2', 'bird3', 'bird4'];
const CALLOUTS = ['alt3000', 'alt2000', 'alt1000', 'alt500', 'alt400', 'alt300', 'alt200', 'alt100', 'alt50', 'alt40', 'alt30', 'alt20', 'alt10', 'alt5', 'warnPull', 'warnSink', 'warnGear', 'gearComing', 'gearDown', 'gearArmed', 'touchdown', 'touchdownSoft',
  'spd290', 'spd280', 'spd270', 'spd260', 'spd250', 'spd240', 'spd230', 'spd220', 'spd210', 'spd205', 'spd200', 'spd195', 'spd190', 'derotate', 'chute', 'chuteGood', 'noseDown', 'brakes', 'kt100', 'kt80', 'kt60', 'kt40', 'kt20'];
const loud = (v) => { v = clamp(Number(v), 0, 1); return v * v; }; // slider position -> gain, closer to how loudness feels

/** @param o.context  an existing (Offline)AudioContext to use instead of making one: tests and the dev page */
export function createAudio(o = {}) {
  const raw = new Map(), buffers = new Map(), voices = new Map(); let count = { nodes: 0, live: 0, made: 0, peak: 0 };
  const vol = { master: 0.8, sfx: 0.9, voice: 1, music: 0.5 };
  let ctx = null, broken = false, muted = false, hidden = false, warned = false, timer = 0, disposed = false;
  let bus = null, bed = null, speech = null, music = null, captionFn = null;
  let scene = 'menu', inRun = false, paused = false, still = -1, frozen = false, talking = false, prepared = 0, calls = 0;
  let nextBird = 0, nextCreak = 0, clock = 0, alertAt = -9, gearAlert = false, touchAt = -9;
  let poked = -1e9, crashSound = false;
  let small = false, heard = false, clockAt = -1, movedAt = 0, stuck = false, askedAt = -1e9, asleepAt = 0, triedAt = 0, anewAt = -1e9, anew = 0, fails = 0;
  let fedAt = 0, dry = 0, unseen = false;               // wall clock of the last update (0 = none yet), ticks since then, gone to sleep because of it
  const live = [], uiLast = Object.create(null), rnd = o.random || Math.random;
  const view = { inside: true, dist: 0, pan: 0, doppler: 1, ground: false }, site = { grooved: 0.3, night: 0, windMs: 2, birds: 0.5 };
  let lastDist = 0, closing = 0;

  const guard = (fn, fallback) => (...a) => { try { return fn(...a); } catch (e) { if (!warned) { warned = true; console.warn('audio:', e); } return fallback; } };
  const wallMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  /** Can this context make sound now? Sounds asked of a sleeping one would all go off together when it wakes. The click that wakes it is excused. */
  const awake = () => (ctx.state === 'running' && !stuck) || offline() || wallMs() - poked < 350;
  const offline = () => !!ctx && !ctx.resume && !ctx.close || (typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext);

  const comms = createComms({
    speak: guard((ids, who) => { if (speech && !muted && !hidden && awake()) speech.play(ids, who); }),
    hush: guard((fade) => { if (speech) speech.stop(fade); }),
    seconds: speechSeconds, first: firstClipSeconds,
    caption: (t, who, info) => { if (captionFn) { try { captionFn(t, who, info); } catch (e) { console.warn('caption:', e); } } },
  }, { random: rnd });

  // --- samples ------------------------------------------------------------------------------------------------------------------------------
  function draw(name) { let r = raw.get(name); if (!r) { r = renderSample(name, makeRng(hashSeed(name))); if (r) raw.set(name, r); } return r; }
  function get(name) {
    let b = buffers.get(name); if (b || !ctx) return b || null;
    const r = draw(name); if (!r) return null;
    b = ctx.createBuffer(r.channels.length, r.channels[0].length, r.sr);
    r.channels.forEach((x, i) => { if (b.copyToChannel) b.copyToChannel(x, i); else b.getChannelData(i).set(x); });
    buffers.set(name, b); raw.delete(name); return b;
  }
  /** One small job per call, so preparing never costs a frame. */
  function prepareOne() {
    if (prepared < PREPARE.length) { const n = PREPARE[prepared++]; if (!buffers.has(n)) { if (ctx) get(n); else draw(n); } return true; }
    if (speech && calls < CALLOUTS.length) { speech.prepare(CALLOUTS[calls++]); return true; }
    return false;
  }

  // --- graph --------------------------------------------------------------------------------------------------------------------------------------
  function build() {
    const g = (v) => { count.nodes++; const n = ctx.createGain(); n.gain.value = v; return n; };
    const master = g(0), limiter = ctx.createDynamicsCompressor(), trim = g(MIX.trim), clip = ctx.createWaveShaper(); count.nodes += 2;
    limiter.threshold.value = -9; limiter.knee.value = 6; limiter.ratio.value = 14; limiter.attack.value = 0.002; limiter.release.value = 0.16;
    const curve = new Float32Array(2049); for (let i = 0; i < curve.length; i++) { const x = (i / 1024 - 1) * 1.6, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); }
    clip.curve = curve; const pre = g(1 / 1.6);          // the shaper is straight up to 0.7 and can never pass 0.98
    master.connect(limiter); limiter.connect(trim); trim.connect(pre); pre.connect(clip); clip.connect(ctx.destination);
    bus = { master, flight: g(1), duckS: g(1), sfx: g(0), voice: g(0), duckM: g(1), music: g(0), ui: g(MIX.ui) };
    bus.flight.connect(bus.duckS); bus.duckS.connect(bus.sfx); bus.sfx.connect(master); bus.voice.connect(master); bus.duckM.connect(bus.music); bus.music.connect(master); bus.ui.connect(master);
    const clear = ctx.createBiquadFilter(); clear.type = 'peaking'; clear.frequency.value = 2800; clear.Q.value = 0.7; clear.gain.value = MIX.presence; clear.connect(bus.voice); // consonants, over the wind
    speech = createSpeech(ctx, clear, get, count, voices);
    music = createMusic(ctx, bus.duckM, get, count, rnd);
    if (small) fit();
    levels(0.01); setMood();
  }
  function ensureBed() { if (!bed && ctx) { bed = createBed(ctx, get, { vehicle: bus.flight }, count); if (small) bed.small(true); } return bed; }
  /** What a phone's loudspeaker cannot play gets a higher voice as well (bed.js, LIFT), and less is kept in memory. No equaliser: the same phone also wears earphones. */
  function fit() { if (bed) bed.small(small); if (speech) speech.keep(small ? MIX.speechBytes : Infinity); }
  function to(param, v, tc) { param.setTargetAtTime(v, ctx.currentTime, tc); }
  function levels(tc = 0.05) {
    if (!bus) return;
    to(bus.master.gain, muted || hidden || unseen ? 0 : loud(vol.master), tc); to(bus.sfx.gain, MIX.sfx * loud(vol.sfx), tc);
    to(bus.voice.gain, MIX.voice * loud(vol.voice), tc); to(bus.music.gain, MIX.music * loud(vol.music), tc);
  }

  /** Play a drawn sound once. */
  function fire(name, gain, { rate = 1, into = null, pan = 0, delay = 0, group = 'flight', again = false } = {}) {
    if (!ctx || !bus || hidden || muted || gain < 0.0005 || !awake()) return;
    const up = small && !again && LIFT[name]; if (up) fire(name, gain * up[1], { rate: rate * up[0], into, pan, delay, group, again: true });
    if (live.length >= MIX.maxLive) { const old = live.shift(); fade(old, 0.02); }
    const b = get(name); if (!b) return;
    const n = ctx.createBufferSource(), g = ctx.createGain(); n.buffer = b; n.playbackRate.value = rate; g.gain.value = gain;
    let cut = null; if (again) { cut = ctx.createBiquadFilter(); cut.type = 'highpass'; cut.frequency.value = 260; n.connect(cut); cut.connect(g); } else n.connect(g);
    let last = g; if (pan && ctx.createStereoPanner) { last = ctx.createStereoPanner(); last.pan.value = pan; g.connect(last); }
    last.connect(into || bus.flight);
    const v = { n, g, last, group }, c = count; live.push(v); c.made++; c.live++; if (c.live > c.peak) c.peak = c.live;
    n.onended = () => { n.onended = null; c.live--; n.disconnect(); if (cut) cut.disconnect(); g.disconnect(); if (last !== g) last.disconnect(); const i = live.indexOf(v); if (i >= 0) live.splice(i, 1); };
    n.start(ctx.currentTime + delay);
  }
  function fade(v, tc) { const t = ctx.currentTime; v.g.gain.setTargetAtTime(0, t, tc); try { v.n.stop(t + tc * 6); } catch { /* already ended */ } }
  const hull = () => (bed ? bed.outside : null), cabin = () => (bed && view.inside ? bed.cabin : null);

  // --- where are we listening from ------------------------------------------------------------------------------------------------------------------------
  const FAR = { chase: 42, flyby: 150, tower: 700, orbit: 60, runway: 400, tv: 500 };
  function listen(s, mode, camera, dt) {
    const inside = !mode || mode === 'cockpit'; view.ground = !inside && mode !== 'chase' && mode !== 'orbit';
    if (inside) { view.inside = true; view.dist = 0; view.pan = 0; view.doppler = 1; closing = 0; lastDist = 0; return; }
    const e = camera?.matrixWorld?.elements; let d = FAR[mode] || 120, pan = 0;
    if (e && Number.isFinite(e[12])) {
      const x = s.pos.x - e[12], y = s.pos.y - e[13], z = s.pos.z - e[14]; d = Math.hypot(x, y, z) || 1;
      pan = clamp((x * e[0] + y * e[1] + z * e[2]) / d, -1, 1) * 0.75;
    } else if (view.ground) { d = Math.hypot(d, s.pos.x, s.pos.y, s.pos.z + 1200); pan = 0; }
    const v = view.inside || lastDist === 0 || dt <= 0 ? 0 : (d - lastDist) / dt;   // a cut between cameras is not a velocity
    if (Math.abs(v) < 700) closing += (v - closing) * Math.min(1, dt * 8);
    if (view.inside) closing = 0;
    lastDist = d; view.inside = false; view.dist = d; view.pan = pan; view.doppler = view.ground ? clamp(340 / (340 + clamp(closing, -190, 250)), 0.6, 1.9) : 1;
  }

  function powerDown() { if (crashSound || scene !== 'flight') return; crashSound = true; fire('crash', MIX.crash, { group: 'crash' }); }

  // --- the vehicle's one-off sounds -------------------------------------------------------------------------------------------------------------------------------
  function sound(ev, s) {
    if (!ctx || !bus || !(scene === 'flight' || scene === 'replay' || scene === 'landing')) return;
    ensureBed(); const d = ev.data || {}, out = { into: hull() }, soft = s.surface === 'lakebed' || s.surface === 'sand' || s.surface === 'grass', wob = 0.97 + 0.06 * rnd();
    switch (ev.type) {
      case EV.GEAR_MOVING: if (view.inside) fire('handle', MIX.handle, { into: cabin() }); fire('gearRelease', MIX.gearRelease, { ...out, delay: 0.16, rate: wob }); break;
      case EV.GEAR_LOCKED: fire('gearLock', MIX.gearLock, { ...out, rate: wob }); break;
      case EV.TOUCHDOWN: {
        const sink = clamp(d.sink || 0, 0, 5), v = clamp((s.gs || 0) / 105, 0.2, 1.1), again = d.bounce > 0;
        if (again && (sink < MIX.brush || (sink < 1.2 && clock - touchAt < 0.6))) break;     // one landing, not a machine gun
        touchAt = clock;
        fire('thud', MIX.thud * clamp(0.16 + 0.3 * sink, 0.16, 1.1), { ...out, rate: 1.12 - 0.06 * sink });
        fire('chirp', MIX.chirp * v * (soft ? 0.22 : 1) * (again ? MIX.spinning : 1) * (0.75 + 0.12 * sink), { ...out, rate: wob * (0.9 + 0.12 * v), delay: 0.004 });
        if (view.inside && sink > 1.2) fire('noseThud', 0.12 * sink, { into: cabin(), rate: 1.35, delay: 0.03 });
        break;
      }
      case EV.NOSE_DOWN: { const r = clamp(Math.abs(d.rate || 0.05) / 0.14, 0.15, 1.8); fire('noseThud', MIX.noseThud * clamp(0.22 + 0.5 * r, 0.2, 1.15), { ...out, rate: 1.06 - 0.05 * r }); if (!soft) fire('chirp', MIX.chirp * 0.4, { ...out, rate: 1.32 }); break; }
      case EV.CHUTE_DEPLOY: fire('mortar', MIX.mortar, out); fire('canopy', MIX.canopy * 0.55, { ...out, delay: 1.05, rate: 1.25 }); break;
      case EV.CHUTE_FULL: fire('canopy', MIX.canopy, { ...out, rate: 0.94 }); break;
      case EV.CHUTE_JETT: fire('chuteAway', MIX.chuteAway, out); break;
      case EV.CHUTE_FAIL: fire('handle', MIX.handle, { into: cabin() }); break;
      case EV.TIRE_BLOWN: fire('tyreBurst', MIX.burst, { ...out, rate: wob, pan: rnd() < 0.5 ? -0.3 : 0.3 }); break;
      case EV.OFF_RUNWAY: fire('thud', MIX.thud * 0.4, { ...out, rate: 1.2 }); break;
      case EV.MACH1: if (!view.inside) fire('boom', MIX.boom * (view.ground ? 1 : 0.7), { delay: view.ground ? clamp(view.dist / 340, 0.4, 5) : 2.9 }); break; // the crew never hears it
      case EV.FAILURE: if (d.code !== 'NAV_BIAS' && scene === 'flight') ui('master'); break;
      case EV.CAUTION: if (scene === 'flight' && (d.code === 'PULL UP' || d.code === 'GEAR') && (clock - alertAt > 4 || (gearAlert && d.code !== 'GEAR')) && (d.code !== 'GEAR' || s.radAlt < 76)) { alertAt = clock; gearAlert = d.code === 'GEAR'; ui('alert'); } break; // the reminder about the wheels does not use up the warning about the ground
      case EV.WHEELS_STOP: fire('creak1', MIX.creak * 1.6, { ...out, rate: 0.8, delay: 0.12 }); nextCreak = clock + 1.1; nextBird = clock + 3.4 + rnd() * 2; break;
      case EV.CRASH: for (const v of live) if (v.group === 'flight') fade(v, 0.04); powerDown(); break;
      default:
    }
  }

  /** What there is to hear once a hundred tonnes of glider has stopped being the loudest thing for miles. */
  function nature() {
    if (still >= 0 && still < 70 && clock > nextCreak) {
      const t = rnd() < 0.45; fire(t ? (rnd() < 0.5 ? 'creak1' : 'creak2') : rnd() < 0.5 ? 'tink1' : 'tink2', (t ? MIX.creak : MIX.tink) * (0.5 + 0.7 * rnd()) * (view.inside ? 1 : 0.55), { into: hull(), rate: 0.85 + 0.35 * rnd(), pan: (rnd() - 0.5) * 1.2 });
      nextCreak = clock + 1.3 + rnd() * (2.5 + still * 0.12);
    }
    if ((still > 3 || (view.ground && still < 0)) && site.night < 0.5 && clock > nextBird) {
      const far = rnd(); fire(['bird1', 'bird2', 'bird3', 'bird4'][Math.floor(rnd() * 4)], MIX.bird * (0.25 + 0.75 * far * far) * site.birds * (view.inside ? 0.45 : 1), { rate: 0.86 + 0.24 * rnd(), pan: (rnd() - 0.5) * 1.7 });
      nextBird = clock + (2.2 + rnd() * 7) / (0.3 + site.birds);
    }
  }

  // --- scenes ------------------------------------------------------------------------------------------------------------------------------------------------------------
  function setMood() { if (music) music.mood(scene, scene === 'landing' ? 8 : scene === 'crash' ? 3.5 : 0); }
  function setScene(name) { if (name !== scene) { scene = name; setMood(); } }
  function setPaused(p) {
    if (p === paused) return; paused = p;
    if (p) comms.pause();
    if (bus) to(bus.flight.gain, p ? 0 : 1, p ? 0.03 : 0.09);
  }

  function ui(name) {
    if (!UI_SOUNDS[name]) name = 'ok'; const u = UI_SOUNDS[name]; if (!ctx) return;
    const t = ctx.currentTime; if (t - (uiLast[name] ?? -9) < u[4]) return; uiLast[name] = t;
    fire(u[0], u[1], { rate: u[2] + (rnd() - 0.5) * 2 * u[3], into: bus.ui, group: 'ui' });
  }

  function tick() { if (disposed || !ctx || hidden || unseen) return; prepareOne(); if (music) music.tick(); }
  /** No frames any more, although the page is there: display:none on the frame around us. A frame that only takes long blocks this timer too, so it does not count. */
  function starve() { if (fedAt && !unseen && !hidden && ++dry >= MIX.dryTicks && wallMs() - fedAt > MIX.dryMs) { unseen = true; power(); } }
  function feed() { fedAt = wallMs(); dry = 0; if (unseen) { unseen = false; power(); } }
  /** Muted, in a background tab or in a hidden frame: fade, then let the audio thread sleep. */
  function power() {
    if (!ctx || !bus) return;
    const want = !hidden && !muted && !unseen; levels(want ? 0.1 : 0.025);
    if (offline() || ctx.state === 'closed') return;
    if (want) { if (ctx.state !== 'running') { poked = wallMs(); ctx.resume().catch(() => {}); } } else setTimeout(() => { if ((hidden || muted || unseen) && ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); }, 260);
  }
  function visibility() { hidden = document.hidden; dry = 0; power(); }
  const hasDoc = typeof document !== 'undefined' && !!document.addEventListener, page = typeof window !== 'undefined' && window.addEventListener ? window : null;

  // --- a context that others may stop --------------------------------------------------------------------------------------------------------------
  /** Is it running, and does its clock move? A few times a second, from the timer. */
  function mind() {
    const now = wallMs(), on = ctx.state === 'running';
    if (hidden || muted || unseen || offline() || ctx.state === 'closed') { clockAt = -1; movedAt = now; asleepAt = 0; stuck = false; return; }
    if (on) {
      asleepAt = 0;
      if (ctx.currentTime !== clockAt) { if (clockAt >= 0) { heard = true; fails = 0; } clockAt = ctx.currentTime; movedAt = now; stuck = false; }
      else if (small && now - movedAt > MIX.stuckMs) stuck = true;
      return;
    }
    movedAt = now; stuck = false; if (!asleepAt) asleepAt = now;
    // Before the first touch nobody may ask. Not `poked`: what is asked for now would all be heard at once when it wakes.
    if (heard && (small || ctx.state === 'interrupted') && now - askedAt > MIX.askMs) { askedAt = now; ctx.resume().catch(() => {}); }
  }
  /** In a touch: is this context beyond help? Asleep for some seconds, and an earlier touch did not wake it either. */
  function lost() {
    const now = wallMs(), deaf = asleepAt > 0 && now - asleepAt > MIX.stuckMs && triedAt > asleepAt && now - triedAt > 700;
    return small && !o.context && (stuck || deaf || ctx.state === 'closed') && now - anewAt > MIX.anewMs * 2 ** Math.min(fails, 5);
  }
  const make = () => new (globalThis.AudioContext || globalThis.webkitAudioContext)({ latencyHint: small ? 'balanced' : 'interactive' });   // a phone need not wake up 400 times a second
  /** A new context in place of a dead one. What was drawn and decoded stays; the bed comes back with the next frame, music and duck with their next change. */
  function renew() {
    const next = make(), old = ctx; anewAt = wallMs(); anew++; fails++;
    if (bed) bed.dispose(); if (music) music.dispose(); if (speech) speech.dispose(false);
    bed = null; live.length = 0; for (const k in uiLast) delete uiLast[k]; talking = false; stuck = false; clockAt = -1; asleepAt = 0; movedAt = anewAt;
    count = { nodes: 0, live: 0, made: count.made, peak: count.peak };
    attach(next); if (paused) bus.flight.gain.value = 0;
    try { old.close().catch(() => {}); } catch { /* it is closed already */ }
  }
  /** 'ambient': silent with the ringer switch, and the player's own music goes on. Safari takes a page that only uses WebAudio for that anyway; this makes sure. */
  function ambient() { try { if (small && navigator.audioSession && navigator.audioSession.type !== 'ambient') navigator.audioSession.type = 'ambient'; } catch { /* not ours to say in this frame */ } }

  function attach(c) { ctx = c; build(); }
  if (o.context) guard(attach)(o.context);
  else {
    if (hasDoc) { document.addEventListener('visibilitychange', visibility); hidden = document.hidden; }
    if (page) { page.addEventListener('pageshow', visibility); page.addEventListener('touchend', touched, { capture: true, passive: true }); page.addEventListener('click', touched, true); }
    // Draw the samples while the player reads the menu, a few milliseconds at a time.
    if (typeof setInterval !== 'undefined') { timer = setInterval(guard(() => { starve(); if (ctx) { mind(); tick(); } else prepareOne(); }), 60); if (timer.unref) timer.unref(); }
  }

  const unlock = guard(() => {
    if (broken || disposed) return false;
    if (!ctx) {
      if (!(globalThis.AudioContext || globalThis.webkitAudioContext)) { broken = true; return false; }
      ambient();
      try { attach(make()); if (muted || hidden) power(); } catch (e) { broken = true; ctx = null; bus = null; console.warn('audio: no context,', e?.message); return false; }
    }
    if (!hidden && !muted && !offline()) {
      if (lost()) { try { renew(); } catch (e) { console.warn('audio: no new context,', e?.message); } }
      if (ctx.state !== 'running' && ctx.resume) { poked = wallMs(); if (triedAt <= asleepAt) triedAt = poked; ctx.resume().catch(() => {}); }
    }
    return ctx.state === 'running';
  }, false);
  function touched() { unlock(); }

  return {
    /** Call from a user gesture. Returns true once sound is running. */
    unlock,

    /** A device with a small loudspeaker, little memory and an operating system that has a say in it. */
    setSmall: guard((b) => { if (!!b === small) return; small = !!b; ambient(); if (ctx) fit(); }),

    update: guard((s, camMode, dt, opts) => {
      feed(); dt = clamp(dt || 0, 0, 0.25); setPaused(!!(opts && opts.paused)); if (paused || !s) { if (offline()) tick(); return; }
      clock += dt; comms.update(s, dt, !!(opts && opts.reading));
      if (comms.talking !== talking) { talking = comms.talking; if (bus) { to(bus.duckS.gain, talking && !muted ? MIX.duckSfx : 1, talking ? MIX.duckIn : MIX.duckOut); to(bus.duckM.gain, talking && !muted ? MIX.duckMusic : 1, talking ? MIX.duckIn : 0.6); } }
      if (!ctx || !bus) return;
      if (offline()) tick();
      still = s.phase === PHASE.STOPPED ? (still < 0 ? 0 : still + dt) : -1; frozen = s.phase === PHASE.CRASHED;
      const on = scene !== 'menu'; if (on) ensureBed();
      if (!bed) return;
      listen(s, camMode, opts && opts.camera, dt);
      bed.update(s, view, site, still, frozen, on, dt);
      if (on && !frozen) nature();
    }),

    onEvent: guard((ev, s) => { if (!ev || !s) return; feed(); if (scene === 'flight') comms.event(ev, s); sound(ev, s); }),
    say: guard((id) => (scene === 'flight' && inRun && !muted ? comms.say(id) : false), false),
    ui: guard(ui),

    setVolumes: guard((v) => { for (const k in vol) if (v && Number.isFinite(v[k])) vol[k] = clamp(v[k], 0, 1); levels(); }),
    setMuted: guard((b) => { if (!!b === muted) return; muted = !!b; if (muted && speech) speech.stop(0.03); power(); }),

    startRun: guard((m) => {
      inRun = true; paused = false; crashSound = false; still = -1; frozen = false; clock = 0; nextBird = 2; nextCreak = 1; alertAt = touchAt = -9; lastDist = 0;
      if (bus) { to(bus.flight.gain, 1, 0.05); for (const v of live) if (v.group !== 'ui') fade(v, 0.03); }
      const h = m?.timeOfDay ?? 12, ksc = m?.site === 'ksc';
      site.grooved = ksc ? 1 : m?.site === 'edw' ? 0.35 : 0; site.night = h < 5.4 || h > 19.1 ? 1 : h < 6.3 || h > 18.2 ? 0.5 : 0; site.windMs = clamp((m?.wind?.kt ?? 4) * 0.514, 0, 14); site.birds = ksc ? 1 : 0.4;
      setScene('flight'); comms.startRun(m);
    }),
    endRun: guard((record) => { comms.endRun(record); if (record?.outcome === 'crash') powerDown(); inRun = false; if (scene === 'flight') setScene(record?.outcome === 'crash' ? 'crash' : 'landing'); }),
    screen: guard((name) => {
      if (name === null || name === undefined) { if (inRun) setScene('flight'); return; }
      if (name === 'replay') { comms.quiet(); setScene('replay'); } else if (name === 'landing' || name === 'crash') setScene(name);
      else if (name === 'menu') { inRun = false; comms.quiet(); setScene('menu'); }
    }),
    onCaption: (fn) => { captionFn = typeof fn === 'function' ? fn : null; },

    /** For the debug overlay and the leak test. nodes = permanent graph, live = one-shots sounding now. */
    stats: () => ({ state: broken ? 'unavailable' : ctx ? ctx.state : 'locked', scene, muted, nodes: count.nodes, live: count.live, listed: live.length, made: count.made, peak: count.peak, prepared: `${prepared}/${PREPARE.length}`, speaking: comms.speaking, queued: comms.queued, latency: ctx?.baseLatency ?? 0, small, anew, speechMB: speech ? +(speech.bytes / 1e6).toFixed(1) : 0 }),
    settled: () => (speech ? speech.settled() : null),
    get context() { return ctx; }, get levels() { return bed ? bed.levels : null; }, comms, get talking() { return comms.talking; },
    dispose: guard(() => {
      disposed = true; clearInterval(timer); if (hasDoc) document.removeEventListener('visibilitychange', visibility);
      if (page) { page.removeEventListener('pageshow', visibility); page.removeEventListener('touchend', touched, true); page.removeEventListener('click', touched, true); }
      comms.quiet(); if (bed) bed.dispose(); if (music) music.dispose(); if (speech) speech.dispose();
      if (ctx && ctx.close && !o.context && ctx.state !== 'closed') ctx.close().catch(() => {});
      ctx = bus = bed = speech = music = null; buffers.clear(); raw.clear(); voices.clear(); live.length = 0;
    }),
  };
}
