// The game as a machine with few states. Everything that happens goes through one of the verbs below (fly, pause, restart, showResult ...), each of
// which first checks whether it makes sense right now, so keys may be hammered in any order.
//
//   mode   'boot' | 'menu' | 'loading' | 'flying' | 'paused' | 'ended' | 'result' | 'replay' | 'dead'
//   scene  what fills the window: 'none' | 'map' (the place of the chosen mission from high above, behind the menu, see menumap.js) | 'run' (this session) | 'replay'
//
// What the interface may ask for (the actions of createUI, see also ui/ui.js): fly, look, restart, resume, quit, replay, exitReplay, seek, savePicture, setting, sound, reload, screen, and for hands without keys
//   look(mission)          the player has chosen this mission, from this start: the map shows it. The menu asks for it whenever it comes up, too
//   quit()                 to the menu: to the map of the mission that ends here, or of the one that the player wants to see next
//   screen(name)           another page is up, or none (null)
//   canAutoland()          true in a pause when the computer could take over: whether to offer the button at all
//   autoland({ quiet })    the L key as a button on that page. The first time it asks, in a toast and with the question as its answer (quiet: only the answer, for a page that
//                          shows it itself); called again within APP.sureButton s, or when the run does not count any more, the flight goes on with the computer flying, and it answers true.
//                          false = not possible now
//   precious()             true in a pause when leaving or restarting would throw away a long flight: the page asks once
//   view(), playPause()    in a replay: the next camera, stop and go (from the beginning when it is over)
//   recordsExpire()        true when this browser deletes the records of a page that is not visited for a week, see phone.js
import { createState } from '../shared/state.js';
import { clamp, smoothstep } from '../shared/math.js';
import { RAD } from '../shared/units.js';
import { computeLayout, createLayout, creaseOf } from '../shared/layout.js';
import { createProgress, dayNumber, SAVE_KEY } from './progress.js';
import { MISSIONS, asWished, createFreeFlight, fullMission, missionById, slotOf } from './missions.js';
import { dateString } from './daily.js';
import { formatHint } from './coach.js';
import { SAY, button } from './say.js';
import { MenuMap } from './menumap.js';
import { Portrait } from './portrait.js';
import { mapMission } from './mapview.js';
import { createUI, FOREIGN } from '../ui/ui.js';
import { missionAt, readAddress } from '../ui/address.js';
import { createTouch } from '../ui/touch.js';
import { createAudio } from '../audio/audio.js';
import { LOOP, SoftStart, Stepper, Sure, createLoop, createPerf } from './loop.js';
import { AutoPreset, Governor, probe } from './quality.js';
import { Burst, createAwake, createEdges, createKeeper, embedded as framed, guardPage, handheld, onNewShape, recordsExpire } from './phone.js';
import { Input, INPUT, TAPS, bindInput, createMouseLock } from './input.js';
import { CAM, LABELS, VIEWS, cutAt, planReplay, replayRate, touchdownGuess } from './cameras.js';
import { Playback, runFacts, createGhostStore } from './replay.js';
import { Session, EV } from './session.js';
import { createStage, PERF, STAGE } from './stage.js';

export const APP = {
  orbitAt: 1.2,         // s after wheels stop: from the seat to outside
  resultAt: 6.5,          // ... and the page of the landing, once Houston has said the words and there was time to look
  resultAgain: 4, usual: 3,   // sooner after this many landings of the same mission in one sitting
  glance: 1.2,          // s after which a goal that was told on the way out has been read by somebody in a hurry, and is not told again on the page
  crashAt: 1.05,   // s after a sim freeze, when the picture has turned into a drawing
  skipAfter: 0.35, tapAfter: 0.9,   // s before a key press may skip that wait: the hand is still on the stick. A thumb comes down once more where the brake has just been
  scrub: 5,             // s per arrow key in a replay
  sure: 2.5, surePad: 3.2, sureButton: 5,  // s in which the second press of L or R counts; Back has to be held, which takes longer, and a question on a button has to be read
  skipRate: 4, skipSlow: 2, skipEase: 7,   // the time key: times real time, the same on a machine that cannot keep up, and how fast it changes (per s)
  tooSlow: 0.05,        // s per frame above which it cannot
  marks: 10,            // touchdowns whose rubber is still on the runway
  lastCall: 1.1,        // Mach number at which somebody who left the flying to the computer hears that the run is about to stop counting
  quietFor: 35,         // s of straight flight before the turn for which it is worth saying that the clock can run faster
  quietLeg: 36,         // the same while somebody explains the long way in: he has a word about that turn himself
  quietAt: 6.5,         // s after Mach 1 at the earliest: that moment belongs to the bang and to the stick
  level: 0.25,          // rad of bank, flown or asked for, above which nobody is told that it goes straight ahead
  lockAgain: 1.4,       // s after which the mouse is asked for once more, and only once: browsers refuse for a second when it has just been let go
  handsOn: 1, thumbsOn: 0.4,   // s after a start or a pause in which A on the gamepad was still meant for the page, and does not lower the gear; the same for the second tap of a thumb
  stall: 1.5, awake: 2,   // s between two pictures after which the flight stops and waits, once it has been going for this long
  farOut: [22, 45],     // s into a flight from sixty miles out: between these two, in a quiet moment, whoever has flown it before hears that the clock can run faster
  pictureEvery: 1,      // s between two pictures
  refold: 0.15,         // share of the width that has to change under a flying thumb for it to be another cockpit. A toolbar that comes or goes is not
  lowSun: [18, 3],      // degrees of sun over the horizon between which the glass of the controls gets its evening light
};
/** What the hands feel: [strong, weak, ms] on the gamepad. */
const KNOCKS = { firm: 3 /* m/s of sink for the full thump */, nose: [0.25, 0.3, 110], gear: [0.12, 0.25, 90], tyre: [0.5, 0.4, 180] };
const [P_INPUT, P_SIM, , P_WORLD, P_SUBMIT, P_UI, P_AUDIO] = PERF.map((_, i) => i);
/** A finger that wanders over the picture takes it along. From the seat that is the world, from outside it is her: she turns under it. A crew with a tripod does not listen. */
const LOOKS = { cockpit: [-1, 1], chase: [1, -1] };

/** make = other makers of the interface, the sound and the picture, for tests without a page. */
export function createApp({ canvas, uiRoot, win = window, make: { ui: makeUI = createUI, audio: makeAudio = createAudio, stage: makeStage = createStage, touch: makeTouch = createTouch } = {} }) {
  const doc = win.document, params = new URLSearchParams(win.location.search);
  const perf = createPerf(PERF), stepper = new Stepper(), governor = new Governor(), input = new Input(), ghosts = createGhostStore();
  const progress = createProgress(), settings = progress.settings, inUse = { ...settings };   // inUse: as the hands, the ears and the picture have them
  const audio = makeAudio();
  let mode = 'boot', scene = 'none', stage = null, auto = null, gpuName = '', calm = false;
  let session = null, replay = null, load = null, chosen = null;   // chosen: the mission of the map, or the one that is flown
  let camView = settings.camera === 'chase' ? 'chase' : 'cockpit', declutter = 0, debug = false, dirty = true, resized = true;
  let endT = 0, orbiting = false, lastHint = null, tellTo = 0, hasty = false, cpuMs = 0, rate = 1, lag = 0, away = false, blocked = false, news = false, looked = false, cursor = '', lost = false, frozenNow = false, frozenAt = -1, blank = createState(), captions = [];
  let bare = 0, dpr = 0, dprT = 0, sizeT = 0, unseen = false, lockT = 0, lockTried = false, pictureT = 0, sinceGo = 0, toldLast = false, toldQuiet = false, toldSkip = false, toldLost = false, subsonic = -1, boardsAuto = true, gave = false, epoch = progress.data.epoch;
  let why, met = false;                                          // why: what the page of the pause said last. met: somebody has touched the page
  // Where things are for thumbs. layout: now, for the pages and the controls; drawn: as the picture has it, which follows when a fold is over; shape: what both were made from.
  const layout = createLayout(), drawn = createLayout(), edges = createEdges(win), folding = new Burst(), awake = createAwake(win), keep = createKeeper(win), shape = { w: 0, h: 0, touch: false, insets: edges.now, crease: null, lefty: false, segments: null, screenW: 0, screenH: 0 };
  let hands = false, seated = false, placed = false;             // is this a screen to be touched; do thumbs fly right now; has the picture ever been given a size
  const spoken = { device: '', invert: false, turned: false };   // for which hands the hint in the picture was put into words
  const soft = new SoftStart(), sure = new Sure(), landings = new Map(), attempts = new Map(), info = { device: 'keys', chute: true, assist: 'pilot', coach: false, stick: null, replay: false, night: 0, frameMs: 0, debug: false, debugText: '', skipping: false, rate: 1, outside: false, mission: '', pull: 0, low: 0 }, ears = { paused: false, camera: null };

  // ================================================================================================ the page
  const map = new MenuMap({
    ui: () => ui, stage: () => stage, size: () => shape, calm: () => calm,
    dim: (place) => { if (load && !stage.same(load.m, place)) dropLoad(); curtain(true); },
    build: (place) => need(place, () => map.up()),
  });
  const portrait = new Portrait({ ui: () => ui, stage: () => stage, size: () => shape, calm: () => calm });
  const ui = makeUI(uiRoot, {
    progress,
    fly: (m) => fly(m), look: (m) => look(m), restart: () => restart(), resume: () => resume(), quit: () => quit(), replay: () => startReplay(), exitReplay: () => exitReplay(), seek: (f) => { if (mode === 'replay') seekReplay(f * replay.play.duration); }, savePicture: () => savePicture(),
    setting: (k, v) => applySetting(k, v), sound: (n) => audio.ui(n), reload: () => win.location.reload(), canAutoland: () => canAutoland(), precious: () => mode === 'paused' && !!session?.precious, autoland: (o) => autolandButton(o), recordsExpire: () => recordsExpire(win, hands),
    view: () => { if (mode === 'replay') act('camera'); }, playPause: () => { if (mode === 'replay') act('chute'); },
    screen: (name) => { audio.screen(name); if (progress.data.epoch !== epoch) forgetGhosts(); },
  });
  /** The controls on the glass. Only there when the screen is one to be touched. */
  const touch = makeTouch(uiRoot, { input, act: (a) => { if (a === 'gear' ? sinceGo > APP.thumbsOn : a !== 'chute' || mode === 'flying') act(a); }, sound: (n) => audio.ui(n), settings });
  audio.onCaption((text, who, o) => { ui.caption(text, who, o); if (text) { captions.push(`${who}: ${text}`); if (captions.length > 12) captions.shift(); } });

  function motionCalm() { const v = settings.reducedMotion; return v === 'on' || (v !== 'off' && !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches); }
  function applySetting(k, v) {
    inUse[k] = v;
    switch (k) {
      case 'volMaster': case 'volSfx': case 'volVoice': case 'volMusic': volumes(); break;
      case 'muted': audio.setMuted(v); break;
      case 'quality': if (v === 'auto') auto?.forget(); applyQuality(); if (mode === 'menu') map.look(chosen); break;
      case 'invertPitch': case 'invertStick': case 'mouseStick': case 'sensitivity': applyInput(); break;
      case 'camera': camView = v; break;
      case 'lefty': resized = true; break;
      case 'ghost': haunt(); break;
      case 'assist': if (session) session.lent = null; break;
      case 'cameraShake': case 'reducedMotion': applyMotion(); break;
      case 'hints': if (!v) showHint(null); break;
      default:
    }
    applyHud(); if (scene !== 'map') dirty = true;               // what the map shows hangs on none of them, except the quality, and with that its place is built again
  }
  const volumes = () => audio.setVolumes({ master: settings.volMaster, sfx: settings.volSfx, voice: settings.volVoice, music: settings.volMusic });
  function applyInput() { input.invert = settings.invertPitch; input.invertStick = !!settings.invertStick; input.mouseStick = settings.mouseStick; input.sensitivity = settings.sensitivity; if (!settings.mouseStick && input.device === 'mouse') input.device = input.home; }
  function applyMotion() { calm = motionCalm(); stage?.setCalm(calm, settings.cameraShake); }
  function applyHud() { if (!stage) return; const o = stage.hudOpts; o.brightness = settings.hudBrightness; o.map = settings.map; o.declutter = declutter; }
  const wantedPreset = () => (params.get('q') || (settings.quality === 'auto' ? auto.preset : settings.quality));
  function applyQuality() { if (!stage) return; const q = wantedPreset(); if (q === stage.preset) return; stage.setPreset(q); governor.reset(); governor.fit(stage.levels()); stage.setScale(governor.scale); dirty = true; }
  /** What the page is like now, for everything that is drawn by the page itself. The picture has its own time, see fitWindow(). */
  function measure(w, h) {
    const had = hands; hands = handheld(win, params); edges.read();
    try { shape.segments = win.viewport?.segments || null; } catch { shape.segments = null; }
    audio.setSmall?.(hands); shape.w = w; shape.h = h; shape.touch = hands; shape.lefty = !!settings.lefty; shape.screenW = win.screen?.width || 0; shape.screenH = win.screen?.height || 0; shape.crease = creaseOf(shape);
    computeLayout(shape, layout); doc.documentElement?.classList?.toggle('hands', hands);
    input.home = hands ? 'touch' : 'keys'; if (hands && !had && input.device === 'keys') input.useTouch(); else if (!hands && input.device === 'touch') input.device = 'keys';
    ui.setLayout(layout); touch.setLayout(layout); return hands !== had;
  }
  /**
   * The page has another size or shape: a phone was turned, folded or opened, a toolbar went. The interface and the way on the map follow at once. In the hand the picture waits until the
   * sizes have stopped coming: each costs the drawing buffer all that is in it. Until then the old one is shown, cropped rather than squeezed.
   */
  function fitWindow() {
    const w = canvas.clientWidth || win.innerWidth, h = canvas.clientHeight || win.innerHeight; if (!(w > 0 && h > 0)) return;   // between two screens, or hidden: ask again
    resized = false; dpr = win.devicePixelRatio; const other = measure(w, h); if (other) dirty = true;
    if (placed && (other || (hands && (layout.mode !== drawn.mode || Math.abs(w - drawn.w) > APP.refold * drawn.w)))) { sure.clear(); pause(); }   // the page is laid out again: a question on it may be somewhere else, or gone
    if (placed && hands && !loop.manual && (w !== drawn.w || h !== drawn.h)) { folding.hit(); canvas.style.objectFit = 'cover'; } else fitPicture();
  }
  function fitPicture() {
    folding.clear(); placed = true; if (canvas.style.objectFit) canvas.style.objectFit = '';
    computeLayout(shape, drawn); seat(true);
    if (stage?.resize(shape.w, shape.h, dpr || 1)) { governor.fit(stage.levels()); stage.setScale(governor.scale); if (stage.freeze.active && session) refreeze(); if (replay && stage.rig.shot === 'rest') replay.cut = -1; dirty = true; }
  }
  /** Safari says "resize" before it knows the size, or not at all, and the safe area comes later: now and then somebody has to look whether it is all still true. */
  const outgrown = () => canvas.clientWidth > 0 && (canvas.clientWidth !== shape.w || canvas.clientHeight !== shape.h || (win.screen?.width || 0) !== shape.screenW || (win.screen?.height || 0) !== shape.screenH || edges.read());
  /** Thumbs get their cockpit while there is something to fly, and she is seen in the whole window otherwise. Only between two pictures: the cameras have to know before they look. */
  function seat(force) {
    const on = hands && scene === 'run' && !orbiting && !frozenNow && (mode === 'flying' || mode === 'paused' || mode === 'ended' || mode === 'loading'); if (on === seated && !force) return;
    if (on || seated) dirty = true; seated = on; stage?.setHands?.(on ? drawn : null, hands, hands ? Math.max(0, edges.now.bottom - 8) : 0);
  }

  // ================================================================================================ places
  const curtain = (down) => { canvas.style.transition = loop.manual || calm ? 'none' : 'opacity 0.22s'; canvas.style.opacity = down ? '0' : '1'; };
  /** What a sitting counts by: every practice run is called 'practice', whatever mission it belongs to, and a mission from farther out has the id of the mission. */
  const tally = slotOf;

  /** Make sure that the place of a mission is up, then call then(). cover: with the loading screen, otherwise just a dark window behind the menu. back(): Esc meanwhile. */
  function need(m, then, { cover = false, boot = false, back = null } = {}) {
    const name = cover ? { title: (fullMission(m) || m).title } : null;
    if (load && stage.same(load.m, m)) { Object.assign(load, { m, then, cover, boot, back, name }); if (cover) ui.loading(name, load.f); return; }   // it is being built already, for the map or for the flight
    if (load) dropLoad();
    if (stage.matches(m)) { then(); curtain(false); return; }
    load = { m, then, cover, boot, back, name, f: 0, wait: loop.manual || boot ? 1 : cover ? 2 : 14, job: null };
    if (!boot) curtain(true);
    if (cover) ui.loading(name, 0.03);
  }
  function dropLoad() { load.job?.return?.(); if (load.cover) ui.loading(null); load = null; recut(); }
  /** Another picture stands behind the glass now: no camera may think that it is still in the middle of its shot. */
  function recut() { if (stage) stage.rig.shot = ''; if (replay) replay.cut = -1; dirty = true; }
  /** Esc or B while the sim is being moved: back to the page one came from, or to the menu. A picture that has to be repaired under a page is not up for discussion. */
  function leaveLoad() { if (!stage?.place || !load) return; const back = load.back; if (back) { dropLoad(); back(); curtain(false); } else if (mode === 'loading') quit(); }
  function stepLoad() {
    const L = load; if (lost) return;
    if (L.wait-- > 0) return;                                    // let the page be painted, or the window go dark, before the heavy work starts
    if (!L.job) L.job = stage.build(L.m, { fast: loop.manual });
    let r; const until = performance.now() + 12;
    try { do r = L.job.next(); while (!r.done && (loop.manual || performance.now() < until)); } catch (e) { console.error(e); dropLoad(); fail(e); return; }
    if (!r.done) { L.f = r.value.f; if (L.cover) ui.loading(L.name, L.f); if (L.boot) ui.boot(0.08 + 0.88 * L.f); return; }
    load = null; if (L.cover) ui.loading(null);
    governor.settle(); applyHud(); recut(); L.then(); curtain(false);
  }

  // ================================================================================================ behind the pages
  /** The player has chosen this mission. */
  function look(m) { if (m && mode === 'menu') map.look(chosen = m); }

  // ================================================================================================ verbs
  function toMenu(m) {
    chosen = m;
    dropSkip(); lookAway(); lock.release(); mode = 'menu'; scene = 'map'; blocked = false; replay = null; frozenNow = false; showHint(null); hearNews();
    if (load?.cover) { ui.loading(null); load.cover = false; load.then = () => map.up(); }      // the place goes on being built, for the map now and not for the flight
    settlePreset(true); stage.reset(); stage.setGhost(null); marks(null); ui.show('menu', { mission: m }); dirty = true;      // the page answers with look(): it knows whether another mission has been asked for
    if (load && !stage.same(load.m, map.place)) { dropLoad(); curtain(false); }   // the map has its picture already: a night that nobody wants to fly any more
  }
  /** Pictures get simpler or better between runs, never in the middle of one, and stay so at the next visit. climb: a place has to be built anyway, so a try costs nobody the quick restart. */
  function settlePreset(climb = false) { if (settings.quality !== 'auto' || params.get('q')) return; auto.ran(governor); if (auto.next({ climb })) applyQuality(); }
  /** Another tab has flown, or changed a setting. While a run is on, both can wait. */
  function hearNews() { const fresh = news && progress.sync(); news = false; catchUp(); if (fresh && mode === 'menu' && !ui.panel) ui.show('menu', { mission: chosen }); }
  /** Every booking reads what the other tab has saved, settings as well. They are used from the next page or the next run on. */
  function catchUp() { for (const k in settings) if (settings[k] !== inUse[k]) applySetting(k, settings[k]); }

  function fly(m, { assist } = {}) {
    if (mode === 'boot' || mode === 'dead' || mode === 'loading' || !m) return;
    launch(m, assist && assist !== settings.assist ? assist : null);
  }
  function restart() {
    if (!session || !['flying', 'paused', 'ended', 'result', 'replay'].includes(mode)) return;
    launch(session.base, session.lent);
  }
  /** R in the middle of things: a slip of the finger must not cost seven minutes, or a landing that is only still rolling. The pages have their own question. */
  function restartKey() { if (mode === 'flying' && session.precious && !sure.ask('restart', input.device === 'pad' ? APP.surePad : APP.sure)) { ui.toast(SAY.restartAsk(input.device), { hold: APP.sure }); return; } restart(); }
  /** lent = an assist level for this one flight and its restarts; null = whatever the settings say. */
  function launch(m, lent) {
    chosen = m; hearNews(); grabMouse(); settlePreset(!stage.matches(m)); dropSkip(); mode = 'loading'; replay = null; showHint(null);
    need(m, () => begin(m, lent), { cover: true });
  }
  function begin(m, lent = null) {
    const assist = lent || settings.assist, n = Math.max(attempts.get(tally(m)) || 0, booked(m)) + 1; attempts.set(tally(m), n);
    session?.release();
    session = new Session(m, { assist, attempt: n, spin: progress.data.stats.runs + n, ground: stage.place.ground, novice: progress.data.stats.landings === 0, learning: learning(), hands, legs: progress.data.stats.longRuns }); session.lent = lent;
    scene = 'run'; mode = 'flying'; endT = tellTo = 0; orbiting = hasty = false; lastHint = null; frozenNow = false; rate = 1; lag = 0; sinceGo = 0; blocked = looked = toldLast = toldQuiet = toldLost = gave = false; subsonic = -1; toldSkip = n === 1 && !progress.best(m.id).long;   // true: this leg is new to him, and there is nothing to skip that he knows
    if (hands && m.id === 'drill-speed') { session.controls.speedbrakeAuto = false; session.controls.speedbrake = session.state.speedbrakeCmd; }   // the drill is about the lever: it begins in the hand, where the computer had it. A key asks for the boards, a lever only shows them
    boardsAuto = session.controls.speedbrakeAuto; soft.reset(); sure.clear(); stepper.reset(); input.startRun(); stage.reset(); stage.place?.world.startRun?.(progress.data.stats.runs + n); stage.rig.shot = ''; stage.rig.lift = 0; portrait.end(); haunt(); marks(m);
    info.chute = session.mission.chute !== false; info.assist = assist; info.coach = session.coach; info.replay = false; info.night = stage.place.night;
    stage.setScale(governor.scale); ui.hide(); ui.resetFlight(); audio.startRun(session.mission); governor.settle(); governor.startRun(); curtain(false); dirty = true;
    if (away || doc.hidden) pause();                              // nobody is looking: wait at the very start
  }
  /** Tries that are in the records. The page only knows its own, and a Daily of this morning is not a first try this evening. How often it was flown from farther out they do not say. */
  const booked = (m) => (m.group === 'free' || m.from ? 0 : (m.group === 'daily' ? progress.bestDaily(m.date) : progress.best(m.id)).runs);
  /** No star yet outside the training drills: the coach stays. */
  function learning() { const M = progress.data.missions; for (const id in M) if (M[id].medal > 0 && missionById(id)?.group !== 'training') return false; return true; }
  /** Rubber of earlier landings here. Practice runs share the runway of the whole flight; a Daily only has that day's. */
  function marks(m) {
    const set = stage.place?.world.setMarks; if (!set) return; const whole = m && fullMission(m), list = [];
    if (whole && whole.group !== 'free') { const day = whole.group === 'daily' ? dayNumber(whole.date) : null, H = progress.history(whole.group === 'daily' ? 'daily' : whole.id); for (let i = H.length - 1; i >= 0 && list.length < APP.marks; i--) if (day === null || H[i].day === day) list.push({ x: H[i].lateral, z: -H[i].downrange }); }
    set(list);
  }
  /** The best run flies along, if it was one worth following: on the runway, with a star, and in the records that are open now. */
  function haunt() {
    if (!stage) return; const S = session, m = S?.base; let g = settings.ghost && S && scene === 'run' && m.group !== 'free' ? ghosts.load(slotOf(m)) : null;
    if (g && !worthy(g.meta, m)) { ghosts.remove(slotOf(m)); g = null; } stage.setGhost(g);
  }
  /** Ghosts from before that was written on them are judged by the records. */
  function worthy(meta, m) { const best = m.group === 'daily' ? progress.bestDaily(m.date) : progress.best(m.id); return (meta.epoch || 0) === progress.data.epoch && (meta.medal !== undefined ? !!meta.medal : !!best.medal && best.total === meta.total); }
  /** Deleted records take their ghosts with them. */
  function forgetGhosts() { epoch = progress.data.epoch; ghosts.clear(); haunt(); }
  function keepGhost(S, card) {
    if (!card.counts || !card.medal || S.base.group === 'free') return; const id = slotOf(S.base), old = ghosts.load(id);
    if (!old || !worthy(old.meta, S.base) || card.total > old.meta.total) ghosts.save(id, S.recorder, { total: card.total, assist: S.assist, medal: card.medal, epoch: progress.data.epoch });
  }

  /** The mouse as a stick: asked for in the click or key press that starts or resumes a flight. Losing it is a pause, being refused is not. */
  const lock = createMouseLock(canvas, { lost: () => { if (mode === 'flying') pause(); }, refused: () => { if (!lockTried && (mode === 'flying' || mode === 'loading')) { lockTried = true; lockT = APP.lockAgain; } } }, doc);
  /** again: nobody has clicked or pressed anything, so this is the second and last time. */
  function grabMouse(again = false) { lockT = 0; lockTried = again; if (settings.mouseStick && !hands) lock.request(); }

  /** reason: why, when it was not the player's idea. */
  function pause(reason) {
    if (mode !== 'flying' || ui.blocking) return; if (session.skipping) { dropSkip(); gave = true; }
    mode = 'paused'; touch.release(); input.releaseAll(); lock.release(); dirty = true; ui.toast(''); showPause(reason);
  }
  function showPause(reason) { sure.clear(); why = typeof reason === 'string' ? reason : undefined; ui.show('pause', { mission: session.base, reason: why }); }
  /** then: instead of the word about who flies. */
  function resume(then = sayWhoFlies) {
    if (mode !== 'paused' || load || lost) return;
    const go = () => { mode = 'flying'; sinceGo = 0; soft.resume(); input.releaseAll(); input.centreMouse(); ui.hide(); governor.settle(); if (hands) sure.clear(); then(); };
    grabMouse(); if (stage.matches(session.base)) { go(); return; }
    mode = 'loading'; need(session.base, () => { haunt(); marks(session.base); go(); if (away || doc.hidden) pause(); }, { cover: true, back: () => { mode = 'paused'; lock.release(); if (ui.screen !== 'pause') showPause(); } });   // the picture quality was changed in the pause
  }
  /** After a pause nobody has to guess whose hands are on the stick. */
  function sayWhoFlies() { if (session.auto) ui.toast(computerFlies(), { hold: 2.4 }); else if (gave) ui.toast(SAY.youFly, { hold: 1.6 }); gave = false; }
  function quit(m = chosen) { if (mode !== 'boot' && mode !== 'dead') toMenu(m); }

  /** The result is in: book it at once, so that nothing pressed from here on can lose a landing. */
  function decide() {
    dropSkip(); const S = session, card = S.finish(), date = dateString(new Date());
    news = false; S.news = progress.recordRun({ mission: S.base, card, assist: S.assist, date, seconds: S.record.td?.t ?? S.state.t }); S.date = date;
    keepGhost(S, card); if (!progress.persistent) progress.save();      // the storage is full: older ghosts have just made room, and the landing comes before its own ghost
    if (hands && card.counts && S.record.outcome === 'landed') keep();   // there is something to lose now
    if (S.record.outcome === 'landed') landings.set(tally(S.base), (landings.get(tally(S.base)) || 0) + 1);
    mode = 'ended'; endT = 0; showHint(null);
    if (S.crashed) { audio.endRun(S.record); freezeNow(); }
  }
  /** What its page has to know about a run that is over. */
  const pageOf = (S) => (S.page ||= { mission: S.base, card: S.card, news: S.news });
  /** Hold the picture, seen from in front of her: out of the windows there is only dirt. It is copied from the drawing buffer, so the frame is drawn in this very moment. done: the drawing is finished already, after a replay, or when the window has another shape now. */
  function freezeNow(done = false) { frozenNow = true; frozenAt = -1; seat(); portrait.freeze(session.view, pageOf(session), done); }
  const refreeze = () => { session.sim.interp(1, session.view); freezeNow(true); };
  /** Somebody does not want to wait. Thumbs see the window open over their deck first: the words of the page stand on what is behind it. */
  function hurry() {
    if (mode === 'ended' && !session.crashed && (seated || stage.sunk >= 0)) { hasty = true; lookAt(!looked); } else showResult();
  }
  function showResult() {
    if (mode !== 'ended') return;
    const S = session; mode = 'result'; lock.release(); if (!S.crashed) { audio.endRun(S.record); lookAt(!looked); } if (tellTo && endT > APP.orbitAt + APP.glance) pageOf(S).told = true;
    ui.show(S.crashed ? 'crash' : 'landing', pageOf(S));
  }
  /** The scene that belongs to the page of this run: the drawing of the freeze, or her where she stopped. */
  function resultScene() {
    replay = null; mode = 'result'; scene = 'run'; info.replay = false; stage.reset(); stage.setGhost(null); marks(session.base); recut(); orbiting = false; stage.rig.lift = 0;
    if (session.crashed) { refreeze(); stage.freeze.render(stage.renderer); } else { session.sim.interp(1, session.view); lookAt(false); }
  }
  const resultAt = () => Math.max(tellTo, (landings.get(tally(session.base)) || 0) > APP.usual ? APP.resultAgain : APP.resultAt);
  /** From outside, where she stands. arrive: the camera comes to its place, and until the page is there the ground before her has room for the goals she has reached. */
  function lookAt(arrive) {
    if (orbiting) return; orbiting = looked = true; const page = pageOf(session), { goals } = page.news; portrait.begin(session.view, 'landing', page, arrive);
    if (arrive && !hasty && goals.length) tellTo = endT + ui.toast(SAY.goals(goals), { below: page });
  }
  function lookAway() { if (!orbiting) return; orbiting = false; portrait.end(); stage.light = 1; stage.setScale(governor.scale); }

  // ================================================================================================ this run
  const stepRun = () => session.step(input);
  function onEvent(e) {
    const s = session.state; audio.onEvent(e, s); stage.effects.onEvent(e, s); stage.hud.onEvent(e); knock(e);
  }
  /** Not for those who asked for a quiet picture. */
  function knock(e) {
    if (calm || !(settings.cameraShake > 0)) return; const K = KNOCKS; let k = null;
    if (e.type === EV.TOUCHDOWN) { const f = clamp(e.data.sink / K.firm, 0.12, 1); input.rumble(0.9 * f, 0.6 * f, 90 + 150 * f); return; }
    if (e.type === EV.NOSE_DOWN) k = K.nose; else if (e.type === EV.GEAR_LOCKED) k = K.gear; else if (e.type === EV.TIRE_BLOWN) k = K.tyre;
    if (k) input.rumble(k[0], k[1], k[2]);
  }
  /** A fly-by camera is no use at the one moment everybody wants to see. */
  function liveShot(s) { return camView === 'flyby' && (s.wowMain ? s.gs > 62 : s.radAlt < 45 && s.pos.z < 2600) ? 'side' : camView; }

  function frameRun(dt) {
    const S = session;
    if (mode === 'flying' && ui.blocking) { blocked = true; input.releaseAll(); lock.release(); if (S.skipping) endSkip(); } else if (blocked) { blocked = false; if (hands) pause(); else { soft.resume(); input.centreMouse(); grabMouse(); } }   // a notice came up: like a pause. Thumbs had to let go for it, or to turn the phone: they get the page
    if ((mode === 'flying' || mode === 'ended') && !blocked && !S.over) {
      pace(dt); const skipping = S.skipping, auto = S.auto; S.hot = hands;
      // The stepper takes a tenth of a second at most, so faster time goes in portions. Always whole sim steps: the flight itself does not notice.
      for (let left = (mode === 'flying' ? soft.step(dt) : dt) * rate; left > 1e-9; left -= LOOP.maxFrame) stepper.advance(Math.min(left, LOOP.maxFrame), stepRun);
      S.drain(onEvent); S.sim.interp(stepper.alpha, S.view); if (skipping && !S.skipping) endSkip();
      if (auto && !skipping && !S.auto && !S.decided) { ui.toast(SAY.youFly, { hold: 1.6 }); audio.ui('toggle'); }
    } else if (S.over) S.sim.interp(1, S.view);
    const s = S.view, still = mode === 'paused' || blocked; perf.lap(P_SIM);
    if (stage.freeze.active || frozenNow) { endT += dt; if (mode === 'ended' && endT > APP.crashAt) showResult(); return; }
    if (orbiting) { portrait.step(dt); if (mode === 'ended' && !still && ((endT += dt) > resultAt() || (hasty && stage.sunk < 0))) showResult(); return; }
    if (still && !dirty) return;
    const view = liveShot(s), rig = stage.rig;
    if (view !== 'cockpit' && rig.shot !== view) rig.cut(view, { tdZ: touchdownGuess(s) });
    const hud = view === 'cockpit' ? 'cockpit' : view === 'chase' ? 'chase' : 'off';
    stage.update(s, still ? 0 : dt, view, hud, input.look, stage.ghost ? stage.ghost.sample(Math.min(s.t + STAGE.ghostLead, stage.ghost.duration)) : null);
    if (still) { for (let i = 0; i < 4; i++) stage.hud.update(s, stage.cam, stage.hudOpts, 0.1); return; }   // after a rebuild the symbols come up in a quarter of a second, which nobody has while the clock stands
    if (mode === 'flying') {
      if (stage.ghostSeen && s.t > 2 && !progress.data.seen.ghost) { progress.markSeen('ghost'); ui.toast(SAY.ghost, { hold: 5 }); }
      const h = settings.hints && !S.skipping ? S.hint(dt, audio.talking) : null; ears.reading = h !== null && S.explaining;
      if (h !== lastHint) showHint(h);
      if (S.decided) decide(); else remarks(S, s);
    } else if (mode === 'ended') {
      endT += dt; if (endT > APP.orbitAt && !looked) lookAt(true); else if (endT > resultAt()) showResult();
    }
  }
  /** The hint in the picture. It names keys, so it is put into words again when the hands or their settings change, in a pause too: see frame(). */
  function showHint(h) {
    lastHint = h; spoken.device = input.device; spoken.invert = settings.invertPitch; spoken.turned = settings.invertStick; ui.hint(h ? formatHint(h, { device: input.device, invertPitch: settings.invertPitch, invertStick: settings.invertStick }) : null);
  }
  const press = (name) => button(name, input.device);
  /** On a phone there may be no key at all, whatever flies: the stick itself takes over. */
  const takeOver = () => button('computer', hands && input.device !== 'keys' ? 'touch' : 'keys'), computerFlies = () => SAY.computerFlies(takeOver());
  /** What the pilot should hear when it happens, most of it once per run, and only when it is so. */
  function remarks(S, s) {
    if (S.boardsHome) { S.boardsHome = false; boardsAuto = true; if (!S.skipping) ui.toast(SAY.brakeComputer, { hold: 2.4 }); }
    if (!S.auto) { const auto = S.controls.speedbrakeAuto; if (boardsAuto && !auto) tellBoards(); boardsAuto = auto; }
    if (s.guid.lost && !toldLost && !S.skipping) { toldLost = true; ui.toast(SAY.lost(press('restart') + (S.precious && input.device !== 'touch' ? ' twice' : '')), { hold: 6 }); }
    if (settings.hints && !progress.data.seen.clock && !S.auto) tellClock(S, s);
    if (S.auto && !S.skipping && !toldLast && s.mach > 1 && s.mach < APP.lastCall && S.base.group !== 'free' && !S.record.autopilotUsed) { toldLast = true; ui.toast(SAY.starsSoon(takeOver()), { hold: 5 }); audio.ui('tick'); }
  }
  /** Q, E or a trigger: nobody loses the computer without a word. Only the practice of the speed is about just that, and its coach says when to give the speedbrake back. */
  function tellBoards() { if (session.base.id !== 'drill-speed') ui.toast(SAY.brakeYours(press('speedbrakeAuto')), { hold: 4 }); }
  /** The clock button, for whoever has never used it: above Mach 1 to those who have flown this leg before (see begin()), below it to all, and only while nobody else has a word. */
  function tellClock(S, s) {
    if (S.mission.start?.preset !== 'taem' || s.guid.lost) return; if (s.mach < 1 && subsonic < 0) subsonic = s.t;
    if (lastHint !== null || S.explaining || audio.talking) return;
    if (!toldSkip && s.t > APP.farOut[0] && s.t < APP.farOut[1] && S.fast) { toldSkip = true; ui.toast(SAY.clock(press('clock')), { hold: 5 }); }
    if (!toldQuiet && subsonic >= 0 && s.t > subsonic + APP.quietAt && Math.max(Math.abs(s.roll), Math.abs(s.guid.bankCmd)) < APP.level) { toldQuiet = true; if (S.quiet && S.sim.guid.tangentDist > (S.leg ? APP.quietLeg : APP.quietFor) * s.gs) ui.toast(SAY.clock(press('clock')), { hold: 5 }); }
  }
  /** Faster while the computer flies for the clock, and eased, so that nobody is dropped back into real time. */
  function pace(dt) {
    lag = clamp(lag + (dt > APP.tooSlow ? dt : -dt), 0, 1); const S = session, want = S.skipping ? (lag > 0.6 ? APP.skipSlow : APP.skipRate) : 1;
    rate = rate < want ? Math.min(want, rate + APP.skipEase * dt) : Math.max(want, rate - APP.skipEase * dt);
  }
  function skipTime() {
    const S = session; if (S.skipping) { endSkip(); return; }
    if (hands && S.firm && S.canSkip) { ui.toast(SAY.clockStick, { hold: 1.8 }); audio.ui('no'); return; }   // or it would be over before it began
    if (!S.skip(true)) { ui.toast(SAY.clockOver, { hold: 1.8 }); audio.ui('no'); return; }
    progress.markSeen('clock');   // who has found this button need not be told of it again
    input.releaseAll(); input.centreMouse(); showHint(null); ui.toast(''); audio.ui('toggle');
  }
  /** Back to real time, and the player is told that he flies. */
  function endSkip() { session.skip(false); ui.toast(SAY.youFly, { hold: 1.6 }); if (mode === 'flying') audio.say('yours'); }
  function dropSkip() { rate = 1; if (session?.skipping) session.skip(false); }

  // ================================================================================================ replay
  function startReplay() {
    if (mode !== 'result' || !session?.recorder?.closed) return;
    mode = 'loading'; need(session.base, () => {
      const S = session, facts = runFacts(S.recorder, S.record), plan = planReplay(facts);
      replay = { play: new Playback(S.recorder), plan, facts, auto: true, view: 'chase', cut: -1, side: S.record.td && S.record.td.lateral > 0 ? -1 : 1, paused: false, held: false, label: '', at: -1 };
      lookAway(); mode = 'replay'; scene = 'replay'; frozenNow = false; stage.reset(); stage.setGhost(null); marks(S.base); recut(); replay.play.seek(plan.from); stage.rig.lift = CAM.lift;
      info.replay = true; info.night = stage.place.night; ui.resetFlight(); ui.show('replay', { camera: LABELS[plan.cuts[cutAt(plan.cuts, plan.from)].shot], at: 0, paused: false, mark: facts.td === null ? null : facts.td / Math.max(0.1, facts.end), marks: farMarks(S, facts) }); governor.settle(); curtain(false);
    }, { cover: true, back: resultScene });
  }
  /** Where Mach 1 and the big turn are on the bar of a replay that began a long way out. */
  const farMarks = (S, F) => (S.mission.start?.preset !== 'taem' ? [] : [['Mach 1', F.mach1], ['The turn', F.turn]].filter((x) => x[1] !== null).map(([label, t]) => ({ at: t / Math.max(0.1, F.end), label })));
  function exitReplay() { if (mode !== 'replay' || load) return; resultScene(); ui.reopen(); }
  /** A page around this one may forbid files, and then the browser swallows them without a word: nobody would know. */
  const embedded = () => framed(win);
  /** Some hosts (claude.ai) save files on a page's behalf and ask the player first. It answers when it likes, or with null; until then there is the page with the picture. */
  let hostFiles = null; try { win.claude?.use?.('downloads')?.then?.((d) => { hostFiles = d; }, () => {}); } catch { /* no such host */ }
  /** What the camera sees now, as a file on this computer, or on a page to copy it from. Nothing leaves the machine. */
  function savePicture() {
    if (mode !== 'replay' || lost || pictureT > 0) return; pictureT = APP.pictureEvery; const m = session.base, name = `wheels-stop-${m.id}-${session.date || dateString(new Date())}.png`; dirty = true;
    const sorry = () => ui.toast(SAY.notSaved), saved = () => ui.toast(SAY.saved, { hold: 1.8 });
    const show = (blob) => {
      if (mode !== 'replay') return;                                       // the host took its time and the player has moved on
      if (ui.picture) ui.picture(URL.createObjectURL(blob)); else ui.toast(SAY.noFiles, { hold: 6 });   // the interface revokes the address
    };
    /** A phone has an album, and only the system's own sheet leads there. False when there is none; otherwise(blob) when it was refused. */
    const share = (blob, otherwise) => {
      if (!hands) return false; const nav = win.navigator || globalThis.navigator;
      try { const files = [new File([blob], name, { type: 'image/png' })]; if (!nav?.share || !nav.canShare?.({ files })) return false; nav.share({ files }).catch((e) => { if (e?.name !== 'AbortError') otherwise(blob); }); return true; } catch { return false; }
    };
    const keep = (blob) => {
      if (embedded()) { show(blob); return; }
      const url = URL.createObjectURL(blob), a = doc.createElement('a'); a.href = url; a.download = name; a.style.display = 'none'; doc.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
      saved();
    };
    try {
      stage.snapshot((blob) => {
        if (!blob) { sorry(); return; }
        if (embedded() && hostFiles) hostFiles.save({ filename: name, data: blob }).then(saved, (e) => { if (e?.code !== 'declined') show(blob); }); else if (!share(blob, keep)) keep(blob);
      });
    } catch { sorry(); }
  }
  function seekReplay(t) { const R = replay; R.play.seek(t); R.cut = -1; stage.craft.orbiter.reset(); stage.effects.reset(); }
  const emitReplay = (e) => { const s = replay.play.out; audio.onEvent(e, s); stage.effects.onEvent(e, s); };
  function frameReplay(dt) {
    const R = replay, P = R.play, rate = R.paused ? 0 : R.auto ? replayRate(R.plan.slow, P.t) : 1, h = dt * rate;
    if (h > 0) P.advance(h, emitReplay);
    const s = P.sample(), rig = stage.rig; let view = R.view, name = LABELS[view];
    if (R.auto) {
      const i = cutAt(R.plan.cuts, P.t); view = R.plan.cuts[i].shot; name = LABELS[view];
      if (i !== R.cut || !rig.shot) { const next = R.cut === i - 1; R.cut = i; if (view === 'rest') portrait.film(session.view, ui.gap(), next); else rig.cut(view, { side: view === 'chute' || view === 'wide' ? -R.side : R.side, tdZ: R.facts.tdZ ?? touchdownGuess(s) }); }
    } else if (view !== 'cockpit' && rig.shot !== view) rig.cut(view, { tdZ: R.facts.tdZ ?? touchdownGuess(s) });
    const at = Math.round((P.t / Math.max(0.1, P.duration)) * 400) / 400, held = R.paused || P.t >= P.duration - 1e-3;
    if (name !== R.label || at !== R.at || held !== R.held) { R.label = name; R.at = at; R.held = held; ui.show('replay', { camera: name, at, paused: held }); }
    if (view === 'rest') rig.eye.step(dt);
    perf.lap(P_SIM); stage.update(s, R.paused ? 0 : h || (P.t >= P.duration ? dt : 0), view, view === 'cockpit' ? 'cockpit' : view === 'chase' && !R.auto ? 'chase' : 'off', input.look, null, dt);
  }

  // ================================================================================================ hands
  function setView(v) {
    if (mode === 'replay') { if (v === 'auto') { replay.auto = true; replay.cut = -1; } else { replay.auto = false; replay.view = v; stage.rig.shot = ''; } return; }
    camView = v; lookAway(); stage.rig.shot = '';
  }
  /** While flying C is only a choice between the seat and the tail: nobody wants to pass the tower on short final. Tower and fly-by are on 3 and 4. */
  function cycleView(d) {
    if (mode !== 'replay') { const v = camView === 'cockpit' && !orbiting ? 'chase' : 'cockpit'; setView(v); return; }
    const list = ['auto', ...VIEWS, 'side'], now = replay.auto ? 'auto' : replay.view, v = list[(list.indexOf(now) + d + list.length) % list.length]; setView(v);
  }
  function toggleBrakeMode() {
    const c = session.controls;
    if (session.assist === 'commander' && session.state.wowMain) { c.speedbrake = c.speedbrake > 0.5 ? 0 : 1; audio.ui('toggle'); return; }   // on the ground there is only open and shut
    if (session.assist === 'commander') { ui.toast(SAY.brakeHands(press('speedbrake')), { hold: 2 }); audio.ui('no'); return; }
    if (session.auto) { ui.toast(computerFlies(), { hold: 2.4 }); audio.ui('no'); return; }   // the speedbrake as well
    if (c.speedbrakeAuto) { c.speedbrakeAuto = false; c.speedbrake = session.state.speedbrakeCmd; tellBoards(); }
    else { c.speedbrakeAuto = true; ui.toast(SAY.brakeComputer, { hold: 1.8 }); }
    boardsAuto = c.speedbrakeAuto; audio.ui('toggle');
  }
  function autoland() {
    const S = session, c = S.controls; if (S.skipping) { endSkip(); return; }
    if (c.autopilot) { c.autopilot = false; ui.toast(SAY.youFly, { hold: 1.6 }); return; }
    if (!S.canAutoland) { ui.toast(SAY.computerLate, { hold: 2 }); audio.ui('no'); return; }
    if (!S.record.autopilotUsed && !sure.ask('autoland', APP.sure)) { ui.toast(SAY.computerAsk(S.state.mach > 1), { hold: APP.sure }); return; }
    handOver();
  }
  function handOver() {
    const S = session; S.controls.autopilot = true; ui.toast(S.state.mach > 1 && !S.record.autopilotUsed ? SAY.computerFliesFast(takeOver()) : SAY.computerLands, { hold: 3 });
  }
  const canAutoland = () => mode === 'paused' && !load && !lost && !session.auto && session.canAutoland;
  /** L for those who have no L: a button in the pause. The rules are the same, see the top of this file. */
  function autolandButton({ quiet = false } = {}) {
    if (!canAutoland()) return false; const S = session;
    if (!S.record.autopilotUsed && !sure.ask('autoland', APP.sureButton)) {
      const ask = SAY.computerAskButton(S.state.mach > 1);
      if (!quiet) ui.toast(ask, { hold: APP.sureButton }); return ask;
    }
    ui.toast(''); resume(handOver); return true;
  }
  function gear() { if (!session.gear()) { ui.toast(SAY.gearFast, { hold: 1.8 }); audio.ui('no'); } }
  function act(a) {
    if (a === 'mute') { const v = progress.setSetting('muted', !settings.muted); applySetting('muted', v); ui.toast(SAY.sound(v), { hold: 1.2 }); return; }
    if (a === 'debug') { debug = !debug; return; }
    if (mode === 'flying') {
      const S = session;
      switch (a) {
        case 'gear': gear(); break;
        case 'chute': S.wishChute(INPUT.chuteBuffer); break;
        case 'sbAuto': toggleBrakeMode(); break;
        case 'camera': cycleView(1); break; case 'cameraBack': cycleView(-1); break;
        case 'view1': case 'view2': case 'view3': case 'view4': setView(VIEWS[a.charCodeAt(4) - 49]); break;
        case 'declutter': declutter = (declutter + 1) % 3; applyHud(); break;
        case 'autoland': autoland(); break; case 'time': skipTime(); break;
        case 'pause': pause(); break; case 'restart': restartKey(); break;
        case 'lookReset': input.look.x = input.look.y = 0; break;
        default:
      }
    } else if (mode === 'ended') {
      if (a === 'restart') restart(); else if (a === 'camera' && !frozenNow) cycleView(1); else if ((a === 'ok' || a === 'chute' || a === 'pause') && endT > APP.skipAfter) hurry();
    } else if (mode === 'replay') {
      const P = replay.play;
      switch (a) {
        case 'camera': cycleView(1); break; case 'cameraBack': cycleView(-1); break; case 'view1': case 'view2': case 'view3': case 'view4': setView(VIEWS[a.charCodeAt(4) - 49]); break;
        case 'chute': if (P.t >= P.duration - 1e-3) { seekReplay(replay.plan.from); replay.paused = false; } else replay.paused = !replay.paused; break;
        case 'pause': exitReplay(); break; case 'restart': restart(); break;
        default:
      }
    }
  }
  /** True when the key was used up here; what is left goes to the stick. */
  function key(e) {
    if (mode === 'loading' || load?.cover) { if (e.code === 'Escape' && !e.repeat) leaveLoad(); return !FOREIGN.test(e.code || e.key) && !e.ctrlKey && !e.metaKey && !e.altKey; }
    if (mode === 'boot') return false;
    if (ui.onKey(e)) { if (!e.repeat) input.device = 'keys'; return true; } if (mode === 'dead') return false;
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (mode === 'replay' && replay) { const P = replay.play, d = { ArrowLeft: -APP.scrub, ArrowRight: APP.scrub }[e.code]; if (d) { seekReplay(P.t + d); return true; } if (e.code === 'Home') { seekReplay(0); return true; } if (e.code === 'End') { seekReplay(P.duration - 1.5); return true; } }
    const a = TAPS[e.code]; if (!a) return false;
    if (!e.repeat) act(a);
    return true;
  }
  function padAct(a, d, stick) {
    audio.unlock();
    if (a === 'padReady') { ui.toast(SAY.padReady, { hold: 1.8 }); return; }
    if (a === 'padLost') { pause(SAY.padLost); return; }
    if (mode === 'boot' || mode === 'dead') return;
    if (mode === 'loading' || load?.cover) { if (a === 'padB' || a === 'pause') leaveLoad(); return; }   // the same curtain as for the keys
    if (ui.blocking || mode === 'menu' || mode === 'result' || mode === 'paused') {
      if (a === 'nav') ui.nav(d); else if (a === 'padA') ui.nav('ok'); else if (a === 'padB') ui.nav('back'); else if (a === 'pause') { if (mode === 'paused') resume(); else ui.nav('ok'); } else if (a === 'restart') ui.nav('restart');
      return;
    }
    if (mode === 'replay') {
      const step = a === 'bumperL' || (a === 'nav' && stick && d === 'left') ? -1 : a === 'bumperR' || (a === 'nav' && stick && d === 'right') ? 1 : 0;
      if (step) seekReplay(replay.play.t + step * APP.scrub); else if (a === 'padA') act('chute'); else if (a === 'padB') exitReplay(); else if (a === 'sbAuto') savePicture(); else if (a !== 'nav') act(a);
      return;
    }
    if (a === 'padA') { if (mode === 'ended') act('ok'); else if (sinceGo > APP.handsOn) act('gear'); } else if (a !== 'padB' && a !== 'nav') act(a);
  }
  const unbind = bindInput(canvas, input, {
    gesture: () => { away = false; if (!met) meet(); audio.unlock(); }, key,
    tap: (finger) => {
      if (mode === 'ended') { if (endT > (finger ? APP.tapAfter : APP.skipAfter)) hurry(); } else if (mode === 'flying') { if (!lock.on) grabMouse(); }
      else if (finger && mode === 'replay' && !load && !ui.blocking) { act('chute'); audio.ui('tick'); }   // stop and go, as on any film
    },
    flying: () => (mode === 'flying' || mode === 'ended') && !ui.blocking, hands: () => hands, looks: () => ((mode === 'replay' || mode === 'ended') && !ui.blocking && LOOKS[stage.inside ? 'cockpit' : stage.rig.shot]) || null,
    blur: () => { touch.release(); if (loop.manual) return; away = true; governor.settle(); pause(); }, focus: () => { away = false; governor.settle(); },
  }, win), unguard = guardPage(canvas, () => hands, win);

  // ================================================================================================ every frame
  function frame(dt, render, raw = dt) {
    perf.begin();
    // The page around us has hidden the frame, or the machine stood still: nobody has looked where she went. A tab that is hidden says so, this does not. By hand (tests) raw is never long.
    if (mode === 'flying') { if (raw > APP.stall && sinceGo > APP.awake) pause(SAY.stalled); else sinceGo += dt; }
    if ((dprT += dt) > 1) { dprT = 0; if (win.devicePixelRatio !== dpr) resized = true; }   // the window is on another monitor now: nobody tells
    if (resized) fitWindow(); if (folding.step(dt)) fitPicture();
    sure.step(dt); if (pictureT > 0) pictureT -= dt;
    if (lockT > 0 && (lockT -= dt) <= 0 && mode === 'flying' && !lock.on) grabMouse(true);
    input.pollPad(dt, padAct); input.updateLook(dt); perf.lap(P_INPUT);
    if (mode === 'menu') map.step(dt, loop.manual);
    if (load) { stepLoad(); if (load) { ears.paused = false; if (!load.boot) audio.update(blank, 'cockpit', dt, ears); dirty = true; perf.end(); return; } perf.lap(P_WORLD); }
    seat();                                                      // after the load: the first picture of a flight is already the one from the seat
    // A host of our own address goes on giving frames to one it has hidden, and only the size of things says so: hold, and without update() the sound goes to sleep by itself.
    if ((sizeT += dt) > 0.25) { sizeT = 0; unseen = canvas.clientWidth === 0; if (hands && outgrown()) resized = true; }
    if (unseen) { if (mode === 'flying') pause(SAY.hidden); perf.end(); return; }
    if (scene === 'run') frameRun(dt); else if (scene === 'replay') frameReplay(dt);
    if (load) { perf.end(); return; }                            // one of them asked for another place
    keepCard();
    const fz = stage.freeze, view = scene === 'run' ? session.view : scene === 'replay' ? replay.play.out : blank, held = mode === 'paused' || blocked;

    if (fz.active) { fz.update(dt); if (render && !lost && (fz.progress !== frozenAt || dirty)) { if (!fz.captured) stage.draw(); fz.render(stage.renderer); frozenAt = fz.progress; dirty = false; } }
    else if (scene === 'map') { if (render && !lost && mode === 'menu' && drawn.w === shape.w && drawn.h === shape.h) { if (dirty) map.stale = true; dirty = false; stage.setScale(map.eye.gliding ? governor.scale : 1); map.draw(); } }   // a still picture may be as sharp as the window; in the middle of a fold there is none
    else if (orbiting) { if (render && !lost) { if (dirty) portrait.stale = true; dirty = false; portrait.draw(governor.scale); } }
    else if (render && scene !== 'none' && !lost && (!held || dirty)) { stage.draw(); dirty = false; }
    perf.lap(P_SUBMIT);

    if (lastHint && (input.device !== spoken.device || settings.invertPitch !== spoken.invert || settings.invertStick !== spoken.turned)) showHint(lastHint);
    info.sunk = hands && scene === 'run' ? stage.sunk ?? -1 : -1;
    if (scene === 'run' || scene === 'replay') {
      // outside: a picture to look at, not one to fly by. From the chase plane a malfunction still matters.
      info.device = input.device; info.seated = seated; info.outside = stage.hudOpts.mode === 'off'; info.stick = mode === 'flying' && input.mouseActs && (input.device === 'mouse' || input.mouse.x || input.mouse.y) ? input.stick : null;
      info.canSkip = hands && mode === 'flying' && (session.skipping || session.canSkip); info.skipping = mode === 'flying' && session.skipping; info.rate = rate; info.frameMs = raw * 1000; info.debug = debug;
      const E = stage.place?.env; info.mission = session.base.id; info.pull = mode === 'flying' && !session.auto ? session.controls.pitch : 0; info.low = E ? smoothstep(APP.lowSun[0] * RAD, APP.lowSun[1] * RAD, E.sunElev) * (1 - E.night) : 0;
      if (debug) info.debugText = `${stage.preset} ${stage.ratio.toFixed(2)}x  ${stage.stats.calls} calls`;
      ui.setFlightOverlay(view, info);
      if (hands) touch.update(view, info);
    }
    if (hands) touch.show(seated && (mode === 'flying' || mode === 'ended') && !ui.blocking && input.device !== 'pad', info.sunk);   // they go with the deck they are on, not before; whoever has a gamepad in his hands wants to see the world
    awake.step(hands && (mode === 'flying' || mode === 'ended' || mode === 'replay'), dt);
    const c = mode === 'flying' && !ui.blocking && !input.look.drag ? 'none' : ''; if (c !== cursor) { cursor = c; canvas.style.cursor = c; }   // no arrow in front of the runway
    perf.lap(P_UI);
    ears.paused = held; if (mode !== 'flying') ears.reading = false; ears.camera = stage.cam; audio.update(view, stage.ears, dt, ears); perf.lap(P_AUDIO);
    cpuMs = perf.end();
    if (!loop.manual && render && scene !== 'map' && !held && !fz.active && !orbiting && !(hands && !met && embedded()) && governor.frame(raw, cpuMs)) stage.setScale(governor.scale);
  }
  /** The first finger on the page. Some browsers give a page inside another one only 30 pictures a second until then, and what was measured of that is worth nothing. */
  function meet() { met = true; if (hands && embedded()) { governor.fresh(); governor.settle(); } }

  /** The net under all of this: whoever stands still without a page gets it back, whatever took it away. */
  function keepCard() {
    if (ui.screen || ui.blocking || (mode !== 'paused' && mode !== 'result' && mode !== 'menu')) { bare = 0; return; } if (++bare < 2) return; bare = 0;
    if (mode === 'paused') showPause(); else if (mode === 'result') ui.reopen(); else ui.show('menu', { mission: chosen });
  }

  // ================================================================================================ start, and when things break
  const loop = createLoop(frame, { onBroken: (e) => fail(e), sixty: () => hands });
  function fail(e) { mode = 'dead'; lock.release(); awake.step(false, 0); loop.stop(); try { audio.dispose(); } catch { /* it may be what broke */ } canvas.style.cursor = ''; try { ui.boot(1); ui.notice('error', String(e?.message || e || '').slice(0, 200)); } catch { /* nothing left to say it with */ } }

  function boot() {
    addPageListeners(); measure(canvas.clientWidth || win.innerWidth || 1, canvas.clientHeight || win.innerHeight || 1);   // the pages need it even where there will be no picture
    try { stage = makeStage(canvas, { quality: 'high', perf }); } catch (e) { console.warn(e); mode = 'dead'; ui.boot(1); ui.notice('webgl'); app.ready = true; return; }
    const guess = probe(stage.renderer.getContext()); gpuName = guess.name; auto = new AutoPreset(gpuName, guess.preset); stage.mask = params.get('mask') !== '0'; stage.renderer.resetState(); applyQuality();
    applyInput(); applyMotion(); applyHud(); volumes(); audio.setMuted(settings.muted); fitWindow();
    const at = readAddress(), direct = missionById(params.get('mission')), first = direct || (at.panel === 'free' ? createFreeFlight(progress.data.free) : missionAt(at, settings.from)) || asWished(missionById(progress.nextMission()) || MISSIONS[0], settings.from);
    if (VIEWS.includes(params.get('cam'))) camView = params.get('cam');
    ui.boot(0.06);
    need(direct || mapMission(first), () => {
      if (!direct) map.know(first); ui.boot(1); app.ready = true;
      if (direct) { mode = 'loading'; chosen = direct; begin(direct, params.get('assist')); session.controls.autopilot = params.has('auto'); } else toMenu(first);
    }, { boot: true });
    loop.start();
  }
  function addPageListeners() {
    const again = () => { resized = true; if (mode === 'dead') measure(canvas.clientWidth || win.innerWidth || 1, canvas.clientHeight || win.innerHeight || 1); };   // no more pictures, but the page that says so
    onNewShape(win, again, () => hands);
    // A phone may bring the page back as it was: then the flight waits.
    win.addEventListener('pagehide', () => { progress.save(); pause(); });
    win.addEventListener('pageshow', (e) => { if (e.persisted) { resized = dirty = true; governor.settle(); } });
    doc.addEventListener?.('freeze', () => { progress.save(); pause(); }); doc.addEventListener?.('visibilitychange', () => { if (doc.hidden) progress.save(); });   // from here on a phone may end the page without another word
    win.addEventListener('storage', (e) => { if (e.key !== SAVE_KEY && e.key !== null) return; news = true; if (mode === 'menu' || mode === 'result' || mode === 'replay') hearNews(); });
    win.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', applyMotion);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; if (load?.job) { load.job.return(); load.job = null; } pause(); stage.freeze.clear(); ui.notice('context'); });   // what was half built is gone too: from the beginning
    canvas.addEventListener('webglcontextrestored', () => {
      lost = false; stage.lost(); ui.notice(null); dirty = true;
      if (mode === 'menu') { map.look(chosen); return; }
      const m = load?.m || session.base, go = load?.then || (() => { if (session?.crashed && frozenNow) refreeze(); });
      need(m, () => { go(); if (scene === 'run') marks(session.base); if (mode === 'paused' && !lost) showPause(why); }, { cover: load ? load.cover : true, boot: load?.boot, back: load?.back });   // the page was put up when there was no picture, and has offered less
    });
  }

  const app = {
    ready: false, boot, loop, stage: () => stage, ui, audio, input, progress, perf, governor, ghosts, attempts,
    get mode() { return mode; }, get scene() { return scene; }, get session() { return session; }, map, get replay() { return replay; }, get loading() { return load; }, get gpu() { return gpuName; }, get auto() { return auto; }, get captions() { return captions; }, get layout() { return layout; }, get hands() { return hands; }, touch,
    get view() { return scene === 'run' ? session.view : scene === 'replay' ? replay.play.out : blank; },
    portrait, fly, look, restart, pause, resume, quit, setView, startReplay, exitReplay, showResult, savePicture, act, need, fail, get skipping() { return !!session?.skipping; }, get rate() { return rate; },
    /** Everything off and given back; used by tests. */
    dispose() { loop.stop(); unbind(); unguard(); awake.step(false, 0); lock.dispose(); audio.dispose(); touch.dispose(); ui.dispose(); stage?.dispose(); mode = 'dead'; },
  };
  return app;
}
