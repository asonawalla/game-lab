// Everything the player hears. Sounds are synthesised into buffers up front (dsp, kit, sounds, band),
// played through a small mixing desk here, with the music written live by score.js.
//   unlock()            call from every tap; creates or revives the audio output
//   event(ev, {pan})    any simulation event, pan -1..1
//   ui(name)            tap confirm deny alarm select order deploy open close medal unlock promote tick
//   music({scene, intensity 0..1, countdown, leader})   call as often as you like
//        scene: 'menu' | 'match' | 'pause' | null; countdown: seconds left on the launch clock, or null
import { Bank } from './bank.js';
import { impulse } from './dsp.js';
import { SOUNDS } from './sounds.js';
import { BAND } from './band.js';
import { Score } from './score.js';
import { UNITS } from '../sim/data.js';

// Voices allowed at once, how quickly a crowd gets quieter, and reverb send. In a busy firefight `depth` pushes
// most shots into the distance so a few stay sharp in front, and `tail` cuts the ring-out so onsets stay clear.
const CATS = {
  gun: { max: 7, crowd: 0.12, wet: 0.14, depth: true, tail: 0.1 }, boom: { max: 8, crowd: 0.14, wet: 0.24, tail: 0.24 }, fire: { max: 4, crowd: 0.3, wet: 0.1 }, tick: { max: 3, crowd: 0.2, wet: 0.08, depth: true },
  soft: { max: 3, crowd: 0.3, wet: 0.14 }, foley: { max: 6, crowd: 0.12, wet: 0.16 }, key: { max: 5, crowd: 0, wet: 0.2 }, big: { max: 4, crowd: 0, wet: 0.24 }, ui: { max: 5, crowd: 0.05, wet: 0.03 },
};
// Web Audio builds make-up gain into every compressor. These take it back out for the settings used below.
const LIMIT_TRIM = 0.785, GLUE_TRIM = 0.6;
const MAX_VOICES = 30, LOOKAHEAD = 0.24, TIMER = 60;
const FIRE = { rifle: 'rifle', rocket: 'rocket', scorcher: 'flame', marksman: 'sniper', runner: 'smg', dingo: 'mg', bastion: 'shell', hailstorm: 'flak', longbow: 'howitzer', aegis: 'smg', colossus: 'siege', wasp: 'wasp', kestrel: 'salvo', swift: 'swift', anvil: 'bombs' };
const SHOT = { bullet: 'rifle', rocket: 'rocket', flame: 'flame', sniper: 'sniper', shell: 'shell', flak: 'flak', arty: 'howitzer', bomb: 'bombs' };
const HIT = { bullet: 'hit', sniper: 'thwack', rocket: 'hit_rocket', shell: 'hit_shell', flak: 'hit_flak', arty: 'hit_arty', bomb: 'hit_bomb' };
const SCENES = { match: 'match', battle: 'match', game: 'match', pause: 'pause', paused: 'pause', off: 'off', none: 'off', silence: 'off' };
const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
const FIRST = ['ui_tap', 'ui_confirm', 'ui_open', 'ui_close', 'ui_select', 'ui_deny', 'ui_order', 'ui_deploy', 'ui_tick', 'pad_50', 'pad_57', 'pad_45', 'pad_62', 'pad_38', 'tick', 'tock', 'timp', 'bass0_38', 'bass0_34', 'bass0_30', 'bell_62', 'bell_67', 'bell_72', 'bell_77', 'call_50', 'call_55', 'call_60', 'stab_62', 'ping', 'morse_s', 'morse_l', 'tom_l', 'sn_lo', 'gust'];

export class GameAudio {
  // `context` lets a test render through an OfflineAudioContext; the game leaves it out.
  constructor({ context, rand = Math.random } = {}) {
    this.rand = rand; this.vol = { sfx: 0.8, music: 0.5 }; this.want = { scene: 'off', intensity: 0, countdown: null, leader: -1 };
    this.voices = []; this.lastAt = new Map(); this.unlocked = false; this.held = false; this.hidden = false; this.clock = 99; this.over = null;
    this.bank = new Bank({ ...SOUNDS, ...BAND }, FIRST);
    if (context) { this._open(context); this.unlocked = true; return; }
    if (typeof document === 'undefined') return;
    this.bank.start();
    this.hidden = document.hidden;
    document.addEventListener('visibilitychange', () => { this.hidden = document.hidden; this._sync(); });
    // iOS drops the output after a call, Siri or a long sleep and only a fresh gesture brings it back.
    for (const t of ['pointerup', 'touchend', 'keydown']) addEventListener(t, () => { if (this.unlocked && this._wanted && this.ctx?.state !== 'running') this.unlock(); }, { capture: true, passive: true });
  }
  get _wanted() { return this.unlocked && !this.held && !this.hidden; }
  get _live() { return this.unlocked && !this.held && !!this.ctx && (this.ctx.state === 'running' || this.offline); }

  // ---------- output ----------
  unlock() {
    this.unlocked = true;
    if (!this.ctx) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* older Safari */ }
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return;
      try { this._open(new AC({ latencyHint: 'interactive' })); } catch { return; }
      const s = this.ctx.createBufferSource(); s.buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate); s.connect(this.ctx.destination); s.start();
    }
    this._sync();
  }
  suspend() { this.held = true; this._sync(); }
  resume() { this.held = false; this._sync(); }
  // Brings the context and the music clock in line with what the game and the page want.
  _sync() {
    const c = this.ctx; if (!c || this.offline || c.state === 'closed') return;
    clearTimeout(this.offTimer);
    if (this._wanted) {
      if (c.state !== 'running') c.resume().then(() => { if (this.ctx === c && this._wanted && c.state === 'running') this._run(); }, () => {}); else this._run();
    } else if (this.timer || c.state === 'running') {
      this._halt(); this._ramp(this.master.gain, 0, 0.03);
      this.offTimer = setTimeout(() => { if (!this._wanted && c.state === 'running') c.suspend().catch(() => {}); }, 70);
    }
  }
  _run() {
    this._ramp(this.master.gain, 1, 0.04);
    if (this.timer) return;
    this.stuck = 0; this.seen = -1; this.moved = false;
    this.score.start(); this._pump();
    this.timer = setInterval(() => this._pump(), TIMER);
  }
  _halt() { clearInterval(this.timer); this.timer = 0; this.score.stop(0.03); }
  _pump() {
    const t = this.ctx.currentTime;
    // A context can claim to run while its clock stands still (iOS after an interruption). Replace it.
    if (t !== this.seen) { this.moved = this.seen >= 0; this.stuck = 0; } else if (++this.stuck > 30 && this.moved) return this._reopen();
    this.seen = t;
    if (this.vol.music > 0) this.score.pump(t + LOOKAHEAD);
  }
  _reopen() { const c = this.ctx; this._halt(); this.ctx = null; this.voices.length = 0; c.onstatechange = null; c.close().catch(() => {}); this.unlock(); }
  _ramp(p, v, tau) { const t = this.ctx.currentTime; p.cancelScheduledValues(t); p.setTargetAtTime(v, t, tau / 3); }

  _open(c) {
    this.ctx = c; this.offline = typeof OfflineAudioContext !== 'undefined' && c instanceof OfflineAudioContext;
    const gain = (v, to) => { const g = c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const comp = (o, to) => { const k = c.createDynamicsCompressor(); for (const p in o) k[p].value = o[p]; k.connect(to); return k; };
    const space = (o, to) => { const n = c.createConvolver(), ir = impulse(c.sampleRate, o), b = c.createBuffer(2, ir[0].length, c.sampleRate); ir.forEach((x, i) => b.copyToChannel(x, i)); n.normalize = false; n.buffer = b; n.connect(to); return n; };
    // Master: limiter, then a curve that is straight up to -3 dB and can never pass full scale.
    const clip = c.createWaveShaper(), N = 2048, curve = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) { const x = (i / N) * 2 - 1, a = Math.abs(x) * 1.5; curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27)); }
    clip.curve = curve; clip.connect(c.destination);
    const limit = comp({ threshold: -5, knee: 4, ratio: 14, attack: 0.002, release: 0.14 }, gain(LIMIT_TRIM / 1.5, clip));
    this.master = gain(this.offline ? 1 : 0, limit);
    // Effects: field sounds duck under the big moments; glue compression keeps a crowd in one piece.
    this.sfx = gain(1, this.master);
    const glue = comp({ threshold: -20, knee: 10, ratio: 2.2, attack: 0.012, release: 0.12 }, gain(GLUE_TRIM, this.sfx));
    this.field = gain(1, glue);
    const direct = gain(1, this.sfx), far = c.createBiquadFilter(); far.type = 'highshelf'; far.frequency.value = 2600; far.gain.value = -5.5; far.connect(gain(0.86, this.field));
    this.bus = { ours: this.field, theirs: far, direct };
    this.wet = space({ len: 1.25, decay: 0.24, early: [[0.021, 0.5], [0.047, 0.34], [0.083, 0.26], [0.139, 0.16]], bright: 5200, dark: 700, seed: 11 }, this.sfx);
    // Music: its own hall, a tone control for the pause screen, and a fader the effects can lean on.
    this.tune = gain(1, this.master); this.duck = gain(1, this.tune);
    this.tone = c.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 18000; this.tone.Q.value = 0.3; this.tone.connect(this.duck);
    const hall = space({ len: 2.1, decay: 0.42, pre: 0.012, early: [[0.029, 0.4], [0.061, 0.28], [0.113, 0.2]], bright: 4200, dark: 600, seed: 23 }, this.tone);
    this.score = new Score(c, this.bank, this.tone, hall, this.rand);
    this._volumes(); this._scene();
    c.onstatechange = () => { if (this.ctx !== c || this.offline) return; if (c.state === 'running') { if (this._wanted) this._run(); } else if (this.timer) this._halt(); };
  }
  setVolumes({ sfx, music } = {}) {
    if (Number.isFinite(sfx)) this.vol.sfx = Math.max(0, Math.min(1, sfx)); if (Number.isFinite(music)) this.vol.music = Math.max(0, Math.min(1, music));
    if (this.ctx) this._volumes();
  }
  // The mix is balanced at the default sliders, 0.8 and 0.5.
  _volumes() { const set = (g, v, ref) => (this.offline ? (g.gain.value = (v / ref) ** 1.4) : this._ramp(g.gain, (v / ref) ** 1.4, 0.05)); set(this.sfx, this.vol.sfx, 0.8); set(this.tune, this.vol.music, 0.5); }

  // ---------- effects ----------
  // side: 0 ours, 1 theirs, -1 neither. Returns the voice, or null when it was not worth a slot.
  play(name, { side = -1, pan = 0, gain = 1, rate = 1, delay = 0, vary = 1 } = {}) {
    const spec = own(SOUNDS, name); if (!spec || !this._live) return null;
    const c = this.ctx, now = c.currentTime, cat = CATS[spec.cat], id = name + side, last = this.lastAt.get(id);
    if (last !== undefined && now + delay - last < spec.gap && now + delay >= last) return null;
    const buf = this.bank.get(name, this.rand, spec.cat === 'ui'); if (!buf) return null;
    let peers = 0, oldest = null;
    for (const v of this.voices) if (v.cat === cat) { peers++; if (!oldest && !v.dying) oldest = v; }
    if (this.voices.length >= MAX_VOICES && cat !== CATS.key && cat !== CATS.big && cat !== CATS.ui) return null;
    if (peers >= cat.max) { if (!oldest) return null; this._drop(oldest); }
    this.lastAt.set(id, now + delay);
    const behind = cat.depth && peers > 2 && this.rand() < 0.58;
    const s = c.createBufferSource(), g = c.createGain(), at = now + delay;
    s.buffer = buf; s.playbackRate.value = rate * (1 + (this.rand() - 0.5) * 0.09 * vary);
    g.gain.value = (gain * (1 + (this.rand() - 0.5) * 0.24 * vary)) / Math.sqrt(1 + peers * cat.crowd) * (behind ? 0.4 : 1);
    let out = g; pan = Math.max(-1, Math.min(1, +pan || 0)) * 0.75;
    if (pan && c.createStereoPanner) { out = c.createStereoPanner(); out.pan.value = pan; g.connect(out); }
    const w = c.createGain(); w.gain.value = cat.wet * (behind ? 2.2 : 1); out.connect(w); w.connect(this.wet);
    s.connect(g); out.connect(cat === CATS.key || cat === CATS.big || cat === CATS.ui ? this.bus.direct : side === 1 ? this.bus.theirs : this.bus.ours);
    s.start(at);
    if (cat.tail && peers > 2) { const end = at + cat.tail * (behind ? 0.7 : 1); g.gain.setTargetAtTime(0, end, cat.tail * 0.5); s.stop(end + cat.tail * 3); }
    const v = { s, g, cat, dying: false }; this.voices.push(v);
    s.onended = () => { s.disconnect(); g.disconnect(); out.disconnect(); w.disconnect(); const i = this.voices.indexOf(v); if (i >= 0) this.voices.splice(i, 1); };
    if (spec.duck) this._lean(spec.duck, delay, cat === CATS.big ? 1.5 : 0.22);
    return v;
  }
  _drop(v, fade = 0.02) { v.dying = true; const t = this.ctx.currentTime; v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, fade / 3); try { v.s.stop(t + fade * 1.6); } catch { /* already over */ } }
  // Music (and, for the largest moments, the battle) steps back and returns.
  _lean(depth, delay, hold) {
    const t = this.ctx.currentTime + delay, dip = (p, to, back) => { p.cancelScheduledValues(t); p.setTargetAtTime(to, t, 0.02); p.setTargetAtTime(1, t + hold, back); };
    dip(this.duck.gain, 1 - 0.8 * depth, 0.25 + depth * 0.5); if (depth > 0.6) dip(this.field.gain, 1 - 0.7 * depth, 0.5);
  }
  ui(name) { if (own(SOUNDS, 'ui_' + name)) this.play('ui_' + name); else if (name === 'promote') this.play('promote'); }

  event(ev, opts) {
    if (!ev || !own(ON, ev.type)) return;
    // One sim tick can fire a whole platoon; spread it over the tick so it reads as a firefight.
    ON[ev.type].call(this, ev, { side: ev.side ?? -1, pan: opts?.pan || 0, ours: ev.side === 0 }, this.rand() * 0.045);
  }

  // ---------- music ----------
  music(state) {
    const { scene, intensity = 0, countdown = null, leader = -1 } = state || {}, w = this.want;
    const t = Number.isFinite(countdown) && countdown > 0 ? countdown : null;
    let next = scene ? own(SCENES, scene) || 'menu' : 'off';
    if (this.over) { // hold the floor for the closing sting, until a new match or once it has rung out
      if (next === 'match' ? t !== null && Math.abs(t - this.over.clock) > 0.5 : !this.ctx || this.ctx.currentTime > this.over.until) this.over = null; else next = 'off';
    }
    // The simulation calls 10 and 5 to 1; the seconds between are read off the clock.
    if (t !== null && next === 'match') for (let n = 9; n > 5; n--) if (this.clock > n && t <= n && t > n - 0.6) this.play('count_' + n, { rate: leader === 1 ? 0.944 : 1, vary: 0 });
    this.clock = t ?? 99;
    const from = w.scene; w.scene = next; w.intensity = intensity; w.countdown = t; w.leader = leader;
    if (this.ctx) { if (next !== from) this._scene(from); else if (this._live) this._feed(); }
  }
  _feed() { const w = this.want; if (w.scene === 'pause') this.score.idle(true); else { this.score.idle(false); this.score.set(w.scene, w.intensity, w.countdown, w.leader); } }
  _scene(from) {
    const to = this.want.scene, paused = to === 'pause';
    // Leaving a battle silences it; only interface sounds and the closing sting carry over.
    if (from && from !== 'pause' && !(from === 'off' && to === 'menu')) for (const v of this.voices) if (!v.dying && v.cat !== CATS.ui) this._drop(v, 0.15);
    this._ramp(this.tone.frequency, paused ? 480 : 18000, 0.3);
    this._feed();
  }
}

// Simulation event -> sound. `o` carries side and pan; `j` is a random share of one sim tick.
const ON = {
  fire(e, o, j) {
    const name = own(FIRE, e.unit) || own(SHOT, e.shot); if (!name) return;
    this.play(name, { ...o, delay: j, rate: (o.ours ? 1.03 : 0.89) * (e.unit === 'aegis' ? 0.82 : 1), gain: o.ours ? 1 : 0.9 });
    if (e.shot === 'arty') this.play('whistle', { ...o, delay: Math.max(0.1, (e.time || 1) - 1.03), rate: 1, vary: 0.3, gain: o.ours ? 0.7 : 1 });
  },
  gun(e, o, j) { this.play('gun', { ...o, delay: j, rate: o.ours ? 1.03 : 0.88 }); },
  hit(e, o, j) { const name = own(HIT, e.shot); if (name) this.play(name, { ...o, delay: e.shot === 'bullet' ? j : 0, rate: e.unit === 'colossus' ? 0.82 : 1, gain: e.unit === 'colossus' ? 1.3 : 1 }); },
  heal(e, o) { this.play('heal', { ...o, gain: o.ours ? 1 : 0.5, rate: o.ours ? 1 : 0.84 }); },
  death(e, o) {
    const u = own(UNITS, e.unit), r = o.ours ? 0.94 : 1.04;
    const size = e.unit === 'colossus' || e.unit === 'anvil' ? 'boom_l' : u?.cls === 'inf' || e.unit === 'wasp' || e.unit === 'tender' ? 'boom_s' : 'boom_m';
    this.play(size, { ...o, rate: r });
    if (u?.layer === 'air') this.play('spindown', { ...o, delay: 0.03, rate: e.unit === 'anvil' ? 0.7 : 1 });
    if (o.ours && e.unit === 'harvester') this.play('warn', { delay: 0.25, gain: 0.75 });
    else if (e.bounty && !o.ours) this.play('pickup', { delay: 0.3, gain: 0.55, vary: 0 });
  },
  deploy(e, o) {
    const u = own(UNITS, e.unit), name = e.unit === 'colossus' ? 'deploy_big' : e.unit === 'harvester' ? 'deploy_harv' : u?.cls === 'air' ? 'deploy_air' : u?.cls === 'veh' ? 'deploy_veh' : 'deploy_inf';
    this.play(name, { ...o, gain: o.ours ? 1 : 0.62, rate: o.ours ? 1 : 0.84 });
  },
  dequeued(e, o) { if (o.ours) this.play('ui_deploy', { gain: 0.8 }); },
  build(e, o) { this.play('build', { ...o, gain: o.ours ? 1 : 0.45, rate: o.ours ? 1 : 0.82 }); },
  built(e, o) { this.play('built', { ...o, gain: o.ours ? 1 : 0.35, rate: o.ours ? 1 : 0.79, vary: 0 }); },
  harvest(e, o) { if (o.ours) this.play('harvest', o); },
  promote(e, o) { this.play(o.ours ? 'promote' : 'promote_theirs', { ...o, vary: 0 }); },
  key(e, o) { this.play(o.ours ? 'key_ours' : 'key_theirs', { ...o, vary: 0.2 }); },
  unjam(e, o) { this.play('unjam', o); },
  crate(e, o) { this.play('crate', o); },
  pickup(e, o) { this.play('pickup', { ...o, gain: o.ours ? 1 : 0.6, rate: o.ours ? 1 : 0.75, vary: 0 }); },
  countdown(e) { this.play('count_' + e.n, { rate: e.leader === 1 ? 0.944 : 1, vary: 0 }); },
  deadlock() { this.score?.turn('deadlock'); this.play('deadlock', { vary: 0 }); },
  launch(e) {
    this.score?.turn('flight', e.by);
    if (e.by === 1) { this.play('launch_far', { pan: 0.35 }); this.play('siren', { delay: 0.2, vary: 0 }); this.play('incoming', { delay: 1.93, vary: 0 }); } else this.play('launch', { pan: -0.1 });
  },
  impact(e) { this.score?.turn('after'); this.play(e.side === 0 ? 'impact' : 'impact_far', { vary: 0, pan: e.side === 0 ? -0.15 : 0.25 }); },
  reload() { this.play('reload', { delay: 1.5 }); },
  reserves(e, o) { this.play(o.ours ? 'pickup' : 'warn', { delay: 2.7, gain: o.ours ? 0.8 : 0.55, vary: 0 }); }, // with the line that says so, once the blast has died down
  over(e) {
    const missile = e.reason === 'missile', wait = missile ? 1.7 : 1.5;
    this.want.scene = 'off'; this.score?.set('off', 0, 0, -1);
    this.over = { clock: this.clock === 99 ? 0 : this.clock, until: (this.ctx?.currentTime || 0) + wait + 5.4 };
    if (!missile) { const o = { side: 1 - e.winner, pan: e.winner ? -0.4 : 0.4 }; this.play('boom_l', o); this.play('impact_far', { delay: 0.3, gain: 0.8, pan: o.pan }); }
    this.play(e.winner === 0 ? 'victory' : 'defeat', { delay: wait, vary: 0 });
  },
  ability(e, o) {
    this.play(e.ability, { ...o, rate: o.ours ? 1 : 0.92, vary: 0 });
    if (!o.ours) this.play('warn', { vary: 0 });
  },
  strike(e, o) { this.play(e.ability + '_hit', { ...o, rate: o.ours ? 1 : 0.94, vary: 0.3 }); },
};
