// The score writes itself one bar at a time and hands notes to the audio clock a moment ahead.
// In a match it runs at 120, the quick march, so there are exactly two beats to each second of the
// launch clock; the tempo leans by a percent or two until zero falls on a downbeat.
import { BAND } from './band.js';

const BEAT = 0.5, STEP = BEAT / 4, MENU_STEP = 0.25;
// "KEY" in Morse is 32 units long, exactly two bars of sixteenths. It is the rhythm everything answers to.
const KEY = [[0, 3], [4, 1], [6, 3], [12, 1], [16, 3], [20, 1], [22, 3], [26, 3]];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ramp = (e, a, b) => clamp((e - a) / (b - a), 0, 1);
const HOME = 38; // D

// Chords as [root offset from D, quality]. One set for each holder of the keys.
const QUALITY = { m: [0, 3, 7], M: [0, 4, 7], p: [0, 7, 12], s: [0, 5, 7], d: [0, 3, 6], b: [0, 1, 7] };
const CHORDS = {
  even: [[[0, 'p'], [0, 's'], [-2, 's'], [0, 'p']], [[0, 'm'], [-4, 'M'], [5, 's'], [0, 'p']], [[0, 'p'], [0, 'p'], [3, 's'], [-2, 's']], [[0, 'm'], [0, 's'], [-5, 'm'], [-5, 's']]],
  ours: [[[0, 'm'], [-4, 'M'], [3, 'M'], [-2, 'M']], [[0, 'm'], [3, 'M'], [-2, 'M'], [5, 'M']], [[-4, 'M'], [-2, 'M'], [0, 'm'], [0, 's']], [[3, 'M'], [-2, 'M'], [5, 'M'], [0, 'm']]],
  theirs: [[[0, 'm'], [1, 'M'], [0, 'm'], [-1, 'd']], [[0, 'm'], [-2, 'm'], [1, 'M'], [0, 'b']], [[0, 'b'], [6, 'd'], [5, 'm'], [1, 'M']], [[0, 'm'], [0, 'b'], [-3, 'd'], [1, 'M']]],
};
const SCALE = { even: [0, 2, 3, 5, 7, 8, 10], ours: [0, 2, 3, 5, 7, 9, 10], theirs: [0, 1, 3, 5, 6, 8, 10] };
// Calls on the KEY rhythm, in scale degrees.
const CALLS = {
  even: [[0, 0, 2, 1, 0, 0, 4, 4], [0, 0, 3, 2, 1, 1, 2, 0], [4, 4, 3, 2, 4, 4, 1, 0]],
  ours: [[0, 0, 4, 4, 5, 5, 6, 7], [0, 2, 4, 4, 5, 4, 7, 7], [4, 4, 7, 6, 5, 5, 4, 4], [0, 0, 2, 3, 4, 4, 5, 4]],
  theirs: [[4, 4, 3, 2, 1, 1, 0, 0], [0, 0, 1, 0, 0, 0, 4, 3], [7, 7, 6, 5, 4, 4, 1, 0], [0, 0, -1, 0, 1, 1, 0, 0]],
};
// Bass: 0 root, 8 octave, 5 fifth, 3 chord third, 7 seventh below, b flat second, dot is a rest.
const BASS = {
  sparse: ['0...0.0.....0...', '0.....0...0.....', '0..0..0.........', '0...0.0.....8...'],
  mid: ['0..00.0.0..00.8.', '0..0..0.0..0..8.', '0.0.0.000.0.0.3.', '0.....0.0..0..b.', '8.0.0.8.0.0.8.0.', '0..00...0..00.7.'],
  busy: ['00.00.0000.00.5.', '0.000.0.0.000.8.', '0080008000800308', '00.00.8.00.00.7.'],
};
// Drums: capital accent, small tap, g ghost, f flam, d drag, z buzz.
const SNARE = {
  ghost: ['....g.......g.g.', '..g...g...g.g...', 'g..g..g.....g.gg', '......g.g.....g.'],
  mid: ['R..rr.R.r.rrR.r.', 'f...r.rrf...r.rr', 'R..r..R...r.R...', 'r.rrR.r.r.rrR.r.', 'z...R.r.z...R.rr', '....R.......R.rr'],
  busy: ['R.rrR.rrR.rrRrrr', 'RrrRrrRrR.rrR.r.', 'f.rrd.rrf.rrd.R.', 'RrrrRrrrRrRrRrrr', 'R.rrr.rrR.rrf.f.', 'rrRrrRrrRrrRrrR.'],
  fill: ['R.rrR.rrRrrrRRRR', 'r.r.rrrrRrRrRRRR', 'd...d...d.d.RRRR', 'z...z...z.z.R.R.'],
};
const TOM = {
  sparse: ['L...L.L.....L...', 'L.......L.......', '..........L.L.H.', 'L.....L.....H...'],
  busy: ['L..L..H.L..L..H.', 'L...H...L.L.H...', 'LLL.H.LL..L.H.H.', '..L...L...L.H.L.', 'L.LL..L.H.LL..H.'],
  fill: ['H.HHL.LLH.LLLLLL', 'L...L...L.L.LLLL', 'H.H.H.H.L.L.LLLL'],
};
const DRUM = ['X.......X.......', 'X.....X.X.......', 'X...X...X...X...', 'X.......X.X.....', 'X..X....X..X....'];
const HAT = ['..h...h...h...h.', 'h.hhh.hhh.hhh.hh', '..hh..hh..hh..hh', 'h..hh..hh..hh.h.', '..h...h...h.hhh.'];
const STAB = ['....X.......X...', 'X..X..X.........', '......X.......X.', '........X..X....', 'X...............', '..X..X..........'];

// What each kind of phrase lets through. Every phrase leaves something out; that is what keeps an hour of it fresh.
const KINDS = {
  clockwork: { lo: 0, hi: 0.55, tick: 1.2, hat: 0.9, bass: 0.9, tom: 0.35, pad: 1, morse: 1, bars: 8 },
  undertow: { lo: 0, hi: 0.7, tick: 0.7, bass: 1, tom: 1, bd: 0.6, pad: 1.2, swell: 1, bars: 8 },
  call: { lo: 0.1, hi: 1, tick: 0.7, bass: 0.7, tom: 0.9, bd: 1, sn: 0.6, call: 1, pad: 0.7, bars: 8 },
  drumline: { lo: 0.42, hi: 1, sn: 1.15, tom: 1.1, bd: 1, tick: 0.5, anvil: 0.6, bars: 4 },
  engine: { lo: 0.5, hi: 1, bass: 1.1, hat: 1.1, bd: 1, stab: 1, sn: 0.45, tick: 0.5, anvil: 0.7, bars: 8 },
  full: { lo: 0.45, hi: 1, tick: 0.6, hat: 0.8, bass: 1, bd: 1, tom: 0.8, sn: 1, stab: 1, swell: 0.8, anvil: 1, bars: 8 },
  anthem: { lo: 0.6, hi: 1, bass: 1, bd: 1, tom: 0.9, sn: 0.9, call: 1.15, swell: 1, hat: 0.5, anvil: 0.7, bars: 8 },
};
// How each layer answers to energy, 0..1.
const LAYER = {
  tick: (e) => 1 - 0.45 * e, hat: (e) => ramp(e, 0.3, 0.75), bass: (e) => 0.6 + 0.4 * e, bd: (e) => ramp(e, 0.12, 0.5), tom: (e) => ramp(e, 0.02, 0.55),
  sn: (e) => ramp(e, 0.25, 0.75), stab: (e) => ramp(e, 0.4, 0.8), call: (e) => ramp(e, -0.1, 0.5), pad: (e) => 1 - 0.75 * e, anvil: (e) => ramp(e, 0.7, 1), swell: (e) => ramp(e, 0.1, 0.7), morse: (e) => 1 - ramp(e, 0.2, 0.6),
};
// Desk strips: [level, pan, reverb send].
const STRIPS = { tick: [1.9, 0.3, 0.1], hat: [1.8, -0.32, 0.06], bass: [0.34, 0, 0.02], bd: [0.5, 0, 0.12], tom: [0.76, -0.18, 0.2], sn: [0.92, 0.08, 0.16], stab: [0.82, 0.14, 0.24], call: [0.74, -0.1, 0.34], swell: [0.62, 0, 0.3], pad: [0.55, 0, 0.3], bell: [0.95, 0.22, 0.55], morse: [0.7, 0.45, 0.4], fx: [0.85, 0, 0.25], anvil: [0.95, -0.4, 0.3] };

const TUNED = {};
for (const k in BAND) { const m = k.match(/^(\w+)_(\d+)$/); if (m) (TUNED[m[1]] ||= []).push(+m[2]); }

export class Score {
  constructor(ctx, bank, out, send, rand = Math.random) {
    this.ctx = ctx; this.bank = bank; this.rand = rand; this.live = new Set(); this.q = []; this.on = false;
    this.scene = 'off'; this.want = { intensity: 0, leader: -1 }; this.zero = 0; this.mode = ''; this.energy = 0; this.bar = 0; this.phrase = null; this.rest = 0; this.rising = false; this.idling = false;
    this.fade = ctx.createGain(); this.fade.connect(out);
    const wet = ctx.createGain(); this.fadeWet = wet; wet.connect(send);
    this.strip = {};
    for (const k in STRIPS) {
      const [g, p, s] = STRIPS[k], n = ctx.createGain(), sg = ctx.createGain(); n.gain.value = g; sg.gain.value = s;
      let o = n; if (p && ctx.createStereoPanner) { o = ctx.createStereoPanner(); o.pan.value = p; n.connect(o); }
      o.connect(this.fade); o.connect(sg); sg.connect(wet); this.strip[k] = n;
    }
  }
  pick(a) { return a[Math.floor(this.rand() * a.length)]; }

  // ---------- transport ----------
  start(at = this.ctx.currentTime + 0.08) {
    if (this.on || this.scene === 'off') return;
    this.on = true; this.t = at; this.bar = 0; this.phrase = null; this.q.length = 0; this.rising = false; this.energy = this.want.intensity * 0.6;
    for (const g of [this.fade.gain, this.fadeWet.gain]) { g.cancelScheduledValues(0); g.setValueAtTime(1, this.ctx.currentTime); }
  }
  // Silences and releases everything already handed to the clock.
  stop(fade = 0.05) {
    this.on = false; this.q.length = 0;
    const now = this.ctx.currentTime;
    for (const g of [this.fade.gain, this.fadeWet.gain]) { g.cancelScheduledValues(0); g.setValueAtTime(1, now); g.linearRampToValueAtTime(0, now + fade); }
    for (const s of this.live) { try { s.stop(now + fade); } catch { /* already over */ } }
  }
  // Drops what is written but not yet played, and begins a new bar almost at once.
  cut(delay = 0.05, fade = 0.35) {
    this.q.length = 0; this.t = this.ctx.currentTime + delay; this.phrase = null; this.rising = false;
    for (const s of this.live) this._quiet(s, fade);
  }
  _quiet(s, fade) { const now = this.ctx.currentTime; s.level.gain.cancelScheduledValues(now); s.level.gain.setTargetAtTime(0, now, fade / 4); try { s.stop(now + fade); } catch { /* already over */ } }
  pump(until) {
    if (!this.on) return;
    const now = this.ctx.currentTime;
    if (this.t < now - 0.25) { this.q.length = 0; this.t = now + 0.05; } // the page stalled; pick the beat up again
    for (let guard = 0; guard < 400; guard++) {
      while (this.q.length && this.q[0].t < until) this._play(this.q.shift());
      if (this.q.length || this.t >= until) return;
      this.dur = STEP; this.len = 16;
      this._write();
      this.t += this.len * this.dur; this.bar++; this.q.sort((a, b) => a.t - b.t);
    }
  }
  set(scene, intensity, countdown, leader) {
    const now = this.ctx.currentTime;
    this.want.intensity = clamp(+intensity || 0, 0, 1); this.want.leader = leader === 0 || leader === 1 ? leader : -1;
    if (countdown > 0) { const z = now + countdown - 0.02; this.zero = Math.abs(z - this.zero) > 0.4 ? z : this.zero + (z - this.zero) * 0.12; } else if (Math.abs(this.zero - now) > 1) this.zero = 0; // keep it only while zero is just passing
    if (scene !== this.scene) {
      this.scene = scene; this.mode = ''; this.fresh = scene === 'match';
      if (scene === 'off') { if (this.on) this.stop(0.6); } else if (this.on) { this.cut(0.12); this.bar = 0; this.energy = this.want.intensity * 0.6; } else this.start();
    }
  }
  // A paused match keeps only its clock.
  idle(on) { if (on === this.idling) return; this.idling = on; this.zero = 0; this.bar = 0; if (this.on) this.cut(0.1); }
  // Turning points of a match, straight from the simulation.
  turn(mode, by = -1) { this.mode = mode; this.by = by; this.zero = 0; if (this.on) this.cut(mode === 'after' ? 0.6 : 0.05); this.bar = 0; }

  // ---------- notes ----------
  _play({ t, strip, name, v, rate, off }) {
    const buf = this.bank.get(name, this.rand); if (!buf) return;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain();
    s.buffer = buf; s.playbackRate.value = rate; g.gain.value = v; s.connect(g); g.connect(this.strip[strip]);
    s.level = g; s.start(Math.max(t, c.currentTime), off);
    this.live.add(s); s.onended = () => { this.live.delete(s); s.disconnect(); g.disconnect(); };
  }
  // Put a stroke on the current bar. `loose` is the timing slack of a good player, in seconds.
  hit(step, strip, name, v, { rate = 1, loose = 0.004, off = 0 } = {}) {
    if (v < 0.03) return;
    this.q.push({ t: Math.max(this.t, this.t + step * this.dur + (this.rand() - 0.5) * 2 * loose), strip, name, v: v * (0.93 + this.rand() * 0.14), rate, off });
  }
  note(step, strip, stem, midi, v, o) {
    const near = TUNED[stem].reduce((a, b) => (Math.abs(b - midi) < Math.abs(a - midi) ? b : a));
    this.hit(step, strip, `${stem}_${near}`, v, { rate: 2 ** ((midi - near) / 12), ...o });
  }
  snare(pat, v, from = 0, to = 16) {
    for (let i = from; i < Math.min(to, this.len); i++) {
      const c = pat[i];
      if (c === 'R') this.hit(i, 'sn', 'sn_hi', v);
      else if (c === 'r') this.hit(i, 'sn', 'sn_mid', v * 0.9);
      else if (c === 'g') this.hit(i, 'sn', 'sn_lo', v * 1.25);
      else if (c === 'z') this.hit(i, 'sn', 'sn_buzz', v);
      else if (c === 'f') { this.hit(i - 0.22, 'sn', 'sn_lo', v * 1.4); this.hit(i, 'sn', 'sn_hi', v); }
      else if (c === 'd') { this.hit(i - 0.52, 'sn', 'sn_lo', v * 1.3); this.hit(i - 0.26, 'sn', 'sn_lo', v * 1.5); this.hit(i, 'sn', 'sn_hi', v * 0.95); }
    }
  }
  toms(pat, v, from = 0, to = 16) { for (let i = from; i < Math.min(to, this.len); i++) if (pat[i] === 'L') this.hit(i, 'tom', 'tom_l', v * (i % 4 ? 0.8 : 1)); else if (pat[i] === 'H') this.hit(i, 'tom', 'tom_h', v * 0.9); }
  bass(pat, [root, q], v, k, to = 16) {
    const third = QUALITY[q][1], deg = { 0: 0, 8: 12, 5: 7, 3: third === 3 || third === 4 ? third : 5, 7: -2, b: q === 'M' ? -2 : 1 };
    let base = HOME + root; if (base > 42) base -= 12; if (base < 31) base += 12;
    for (let i = 0; i < Math.min(to, this.len); i++) { const d = deg[pat[i]]; if (d != null) this.note(i, 'bass', 'bass' + k, base + d, v * (i % 4 === 0 ? 1 : 0.8), { loose: 0.002 }); }
  }
  // Three close voices between A3 and A4, so chords move smoothly.
  voices([root, q], low = 57) { return QUALITY[q].map((d) => { let m = HOME + root + d; while (m < low) m += 12; while (m >= low + 12) m -= 12; return m; }); }
  stab(step, chord, v) { for (const m of this.voices(chord)) this.note(step, 'stab', 'stab', m, v, { loose: 0.006 }); }
  pad(chord, v, low = 50) { const [root, q] = chord; this.note(0, 'pad', 'pad', HOME + root < 36 ? HOME + root + 12 : HOME + root, v * 0.9, { loose: 0 }); for (const m of this.voices([root, q], low)) this.note(0, 'pad', 'pad', m, v * 0.75, { loose: 0.02 }); }

  // ---------- writing ----------
  _write() {
    if (this.scene === 'menu') { this.dur = MENU_STEP; return this._menu(); }
    if (this.idling) return this._idle();
    if (this.mode === 'flight') return this._flight();
    if (this.mode === 'deadlock') return this._deadlock();
    if (this.mode === 'after') { if (this.bar < 3) return this._after(); this.mode = ''; this.phrase = null; this.rest = 2; }
    const left = this._aim();
    if (left <= 0) return this._hold();
    if (left <= 32) return this._final(left);
    return this._march(left);
  }
  // Beats until launch, bending this bar's tempo so that zero lands on the beat, on a downbeat if there is time.
  _aim() {
    if (!this.zero) return Infinity;
    const r = this.zero - this.t;
    if (r < -4) { this.zero = 0; return Infinity; }
    if (r < 0.3) return 0;
    let beats = Math.max(1, Math.round(r / BEAT)); const bars = Math.max(1, Math.round(beats / 4));
    if (Math.abs(r / (bars * 4 * BEAT) - 1) < 0.03) beats = bars * 4;
    this.dur = STEP * clamp(r / (beats * BEAT), 0.97, 1.03);
    if (beats % 4 && beats < 44) this.len = (beats % 4) * 4;
    return beats;
  }
  _side() { return this.want.leader === 0 ? 'ours' : this.want.leader === 1 ? 'theirs' : 'even'; }
  _newPhrase(e) {
    const prev = this.phrase?.kind, fit = Object.keys(KINDS).filter((k) => k !== prev && e >= KINDS[k].lo && e <= KINDS[k].hi);
    const kind = this.pick(fit.length ? fit : ['call']), tier = e < 0.3 ? 'sparse' : e < 0.68 ? 'mid' : 'busy';
    const st = tier === 'sparse' ? 'sparse' : 'busy', sn = e < 0.42 ? 'ghost' : e < 0.72 ? 'mid' : 'busy';
    this.phrase = {
      kind, i: 0, n: KINDS[kind].bars, prog: Math.floor(this.rand() * 4), call: Math.floor(this.rand() * 3),
      bass: [this.pick(BASS[tier]), this.pick(BASS[tier])], sn: [this.pick(SNARE[sn]), this.pick(SNARE[sn])], tom: [this.pick(TOM[st]), this.pick(TOM[st])],
      bd: this.pick(DRUM), hat: this.pick(HAT), stab: this.rand() < 0.4 ? 'key' : [this.pick(STAB), this.pick(STAB)], drop: this.rand() < 0.35 ? 'bass' : this.rand() < 0.4 ? 'drums' : '', end: this.pick(['fill', 'fill', 'gap', 'roll']),
    };
  }
  _march(left) {
    const want = this.want.intensity;
    this.energy = want > this.energy ? want : this.energy + (want - this.energy) * 0.3;
    const e = this.rest > 0 ? Math.min(this.energy, 0.3) : this.energy; if (this.rest > 0) this.rest--;
    if (!this.phrase || this.phrase.i >= this.phrase.n) this._newPhrase(e);
    const p = this.phrase, i = p.i++, K = KINDS[p.kind], side = this._side(), last = i === p.n - 1, two = i % 2;
    const chord = CHORDS[side][p.prog][Math.floor(i / 2) % 4];
    const g = (k) => (K[k] || 0) * LAYER[k](e), out = (k) => (i === p.n / 2 - 1 && e > 0.35 && p.drop === k ? 0 : 1);
    const whole = this.len === 16, cut = whole && last && p.end === 'gap' ? 12 : this.len, drums = whole && last && p.end !== 'gap' && e > 0.2;

    const tk = g('tick'); if (tk > 0.05) for (let s = 0; s < this.len; s += e > 0.35 ? 2 : 4) this.hit(s, 'tick', s % 8 ? 'tock' : 'tick', tk * (s % 4 ? 0.4 : 1), { loose: 0.001 });
    const ht = g('hat'); if (ht > 0.05) for (let s = 0; s < cut; s++) if (p.hat[s] === 'h') this.hit(s, 'hat', s === 14 && two ? 'shut' : 'hat', ht * (s % 4 === 2 ? 1 : 0.62));
    if (out('bass')) this.bass(p.bass[two], chord, 0.55 + 0.5 * g('bass'), e < 0.32 ? 0 : e < 0.7 ? 1 : 2, K.bass ? cut : 0);
    const dr = out('drums');
    const bd = g('bd') * dr; if (bd > 0.05) for (let s = 0; s < cut; s++) if (p.bd[s] === 'X') this.hit(s, 'bd', 'bd', (0.5 + 0.5 * bd) * (s ? 0.85 : 1), { loose: 0.002 });
    const tm = g('tom') * dr; if (tm > 0.05) this.toms(p.tom[two], 0.4 + 0.6 * tm, 0, drums ? 8 : cut);
    const sn = g('sn') * dr; if (sn > 0.05) this.snare(p.sn[two], 0.35 + 0.65 * sn, 0, drums ? 8 : cut);
    if (drums) {
      const v = 0.3 + 0.6 * e;
      if (p.end === 'roll') for (let s = 8; s < 16; s += 0.5) this.hit(s, 'sn', s % 1 ? 'sn_lo' : 'sn_mid', v * (0.5 + (s - 8) / 9), { loose: 0.003 });
      else if (K.sn && e > 0.4) this.snare(this.pick(SNARE.fill), v, 8); else this.toms(this.pick(TOM.fill), v, 8);
    }
    const sb = g('stab'); if (sb > 0.05) {
      if (p.stab === 'key') { for (const [s] of KEY) if (s >> 4 === two && (s & 15) < cut) this.stab(s & 15, chord, 0.45 + 0.5 * sb); }
      else { const pat = p.stab[two]; for (let s = 0; s < cut; s++) if (pat[s] === 'X') this.stab(s, chord, 0.45 + 0.55 * sb); }
    }
    const an = g('anvil'); if (an > 0.05) for (const s of two ? [4, 12] : [4]) this.hit(s, 'anvil', 'anvil', 0.35 + 0.5 * an);
    const cl = g('call'), half = i % 4 < 2; if (cl > 0.05 && half) {
      const deg = CALLS[side][(p.call + (i >> 2)) % CALLS[side].length], tones = QUALITY[chord[1]].map((d) => (d + chord[0] + 24) % 12);
      KEY.forEach(([s, l], j) => {
        if (s >> 4 !== two) return;
        const d = deg[j], sc = SCALE[side]; let m = HOME + 12 + 12 * Math.floor(d / 7) + sc[(d + 7) % 7];
        if (l === 3) { const up = [0, 1, -1, 2, -2].find((q) => tones.includes((m + q - HOME + 24) % 12)); m += up ?? 0; } // long notes settle on the chord
        const v = (0.5 + 0.45 * cl) * (l === 3 ? 1 : 0.8);
        this.note(s & 15, 'call', l === 3 ? 'call' : 'stab', m, v); if (e > 0.6 && m < 63) this.note(s & 15, 'call', l === 3 ? 'call' : 'stab', m + 12, v * 0.6);
      });
    }
    const pd = g('pad'); if (pd > 0.05 && !two) this.pad(chord, 0.45 + 0.55 * pd);
    const sw = g('swell'); if (sw > 0.05 && i === p.n - 2) { this.note(11, 'swell', 'swell', HOME + 12 + (side === 'theirs' ? 1 : 0), 0.35 + 0.45 * sw, { loose: 0 }); if (e > 0.5) this.hit(16, 'fx', 'crash_up', 0.5 * sw, { loose: 0 }); }
    if (this.fresh) { this.fresh = false; this.hit(0, 'fx', 'boom', 0.8, { loose: 0 }); this.hit(0, 'fx', 'crash', 0.6, { loose: 0 }); this.toms('........L.L.LLLL', 0.7); }
    if (!i && e > 0.45) this.hit(0, 'fx', 'crash', 0.3 + 0.45 * e);
    if (!i || (i === 4 && e > 0.6)) this.hit(0, 'bd', 'timp', 0.45 + 0.4 * e, { rate: 2 ** (clamp(chord[0], -5, 5) / 12) });
    const mo = g('morse'); if (mo > 0.05 && i === 5) this._morse(0, 0.7 * mo, 0.5);
    if (e < 0.35 && this.rand() < 0.5) for (let n = 0; n < 5; n++) this.hit(this.rand() ** 0.6 * 15, 'morse', 'geiger', 0.4 + this.rand() * 0.6);
  }
  // `u` is the length of one Morse unit in steps.
  _morse(from, v, u) { for (const [s, l] of KEY) this.hit(from + s * u, 'morse', l === 3 ? 'morse_l' : 'morse_s', v, { loose: 0 }); }

  // The last sixteen seconds: strip down, then stack up, then one quarter-second of nothing.
  _final(left) {
    const b = 8 - Math.ceil(left / 4), side = this._side(), n = this.len, L = (k) => k / 7;
    const climb = { ours: [0, 0, 3, 3, 5, 7, 8, 10], theirs: [0, 0, 1, 1, 0, -1, -2, -3], even: [0, 0, 0, 1, 0, 1, 3, 1] }[side], qual = side === 'ours' ? 'M' : side === 'theirs' ? 'd' : 's', chord = [climb[b], b < 2 ? 'p' : qual];
    if (b === 0) { this.hit(0, 'fx', 'boom', 0.6); this.hit(0, 'fx', 'crash', 0.45); this.note(0, 'pad', 'pad', HOME, 0.9, { loose: 0 }); this.note(0, 'pad', 'pad', HOME + (side === 'ours' ? 7 : side === 'theirs' ? 6 : 12), 0.7, { loose: 0 }); }
    if (b === 2 || b === 1) this.note(0, 'swell', 'swell', HOME + 12 + chord[0], 0.4 + 0.2 * b, { loose: 0 });
    // The riser is drawn to end a quarter second before zero, so where it starts is counted back from there.
    if (left <= 16 && !this.rising) { this.rising = true; this.hit(0, 'fx', 'riser', 1.25, { loose: 0, off: Math.max(0, 8 - left * BEAT), rate: STEP / this.dur }); }
    const stop = b === 7 ? n - 2 : n;
    for (let s = 0; s < stop; s += b < 4 ? 2 : 1) this.hit(s, 'tick', s % 8 ? 'tock' : 'tick', (s % 4 ? 0.45 : 1) * (0.7 + 0.5 * L(b)), { loose: 0.001 });
    const bass = b < 2 ? '0...0.0.0...0.0.' : b < 4 ? '0.0.0.0.0.0.0.8.' : b < 6 ? '0000000800000808' : '0.......0.......';
    this.bass(bass, [clamp(b < 6 ? (side === 'theirs' ? 0 : chord[0]) : 0, -4, 5), 'p'], 0.7 + 0.3 * L(b), b < 2 ? 0 : b < 5 ? 1 : 2, stop);
    if (b >= 1 && b < 6) this.toms(b < 3 ? 'L...L.L.....L...' : 'L..LL.L.H..LL.LH', 0.45 + 0.45 * L(b), 0, stop);
    for (let s = 0; s < stop; s += b < 6 ? 1 : 0.5) { const w = (b * 16 + s) / 128, acc = s % 4 === 0; this.hit(s, 'sn', acc && b > 3 ? 'sn_hi' : w > 0.45 ? 'sn_mid' : 'sn_lo', (acc ? 1.1 : 0.72) * (0.28 + 1.05 * w * w + (w > 0.45 ? 0 : 0.5 * w)), { loose: 0.003 }); }
    if (b >= 3) for (let s = 0; s < stop; s += b < 5 ? 8 : 4) { this.hit(s, 'bd', s % 8 ? 'bd' : 'timp', 0.6 + (b > 5 ? 0.75 : 0.4) * L(b)); if (s % 8 === 0) this.stab(s, chord, 0.5 + 0.65 * L(b)); }
    if (b >= 5) for (let s = 4; s < stop; s += 8) this.hit(s, 'anvil', 'anvil', 0.4 + 0.3 * L(b));
    if (left - n / 4 <= 0) this.rising = false;
  }
  _idle() {
    for (let s = 0; s < 16; s += 4) this.hit(s, 'tick', s % 8 ? 'tock' : 'tick', 1, { loose: 0.001 });
    if (this.bar % 2 === 0) { this.pad([this.bar % 8 === 6 ? -2 : 0, 's'], 0.8); this.hit(0, 'bd', 'timp', 0.4); }
  }
  // Zero has passed and the silo has not answered yet: one held breath.
  _hold() { this.hit(0, 'fx', 'boom', 0.8); this.note(0, 'pad', 'pad', HOME, 0.9); this.note(0, 'pad', 'pad', HOME + 6, 0.5); }
  _flight() {
    const v = Math.min(1, 0.45 + this.bar * 0.25), low = this.by === 1 ? 6 : 7;
    if (!this.bar) { this.note(0, 'pad', 'pad', HOME, 1); this.note(0, 'pad', 'pad', HOME + low, 0.8); this.note(0, 'swell', 'swell', HOME + 12, 0.7); this.note(0, 'swell', 'swell', HOME + 12 + low, 0.6); }
    for (let s = 0; s < 16; s++) this.hit(s, 'bd', 'tom_l', v * (0.3 + 0.02 * s) * (s % 4 ? 0.7 : 1), { rate: 0.8 });
    for (let s = 0; s < 16; s += 2) this.hit(s, 'tick', s % 4 ? 'tock' : 'tick', 0.7, { loose: 0.001 });
    if (this.bar > 5) this.mode = '';
  }
  // Rubble and one clock, then the march again.
  _after() {
    for (let s = 0; s < 16; s += 4) this.hit(s, 'tick', s % 8 ? 'tock' : 'tick', 0.35 + 0.25 * this.bar, { loose: 0.001 });
    if (this.bar === 1) { this.note(0, 'pad', 'pad', HOME, 0.8); this.note(0, 'pad', 'pad', HOME + 7, 0.6); }
    if (this.bar === 2) { this.toms('L...L.L.....L...', 0.6); this.snare('........g.g.gggg', 0.8); }
  }
  // Nobody leads and the clock is stuck at zero: a tritone engine that will not resolve.
  _deadlock() {
    const b = this.bar % 4, v = 0.7 + 0.3 * Math.min(1, this.bar / 6);
    for (let s = 0; s < 16; s++) this.hit(s, 'tick', s % 4 ? 'tock' : 'tick', s % 4 ? 0.4 : 1, { loose: 0.001 });
    this.bass(b % 2 ? '0.0.b.0.0.0.b.8.' : '0.0.0.0.0.0.0.0.', [b === 3 ? 1 : b === 2 ? 6 : 0, 'b'], v, 1);
    this.hit(0, 'bd', 'timp', v); this.hit(6, 'bd', 'bd', v * 0.8); this.hit(8, 'bd', 'bd', v);
    this.toms(this.pick(TOM.busy), 0.6 * v, 8); this.snare(b === 3 ? 'rrrrrrrrRrRrRRRR' : '....R.......R.rr', 0.75 * v);
    if (!(b % 2)) { this.note(0, 'swell', 'swell', HOME + 12 + (b ? 1 : 0), 0.6); this.note(0, 'swell', 'swell', HOME + 18, 0.45); }
    if (b === 1) this.stab(8, [0, 'b'], 0.8); if (b === 3) { this.stab(4, [1, 'b'], 0.8); this.stab(8, [0, 'b'], 0.9); }
  }

  // Menu: the same clock at rest, one tick a second, with the KEY motif passed between bell, horn and telegraph.
  _menu() {
    const c = this.bar % 32, i = c % 8, sec = c >> 3;
    if (!i) this.mel = { prog: Math.floor(this.rand() * MENU.length), bell: this.pick(MENU_BELL), who: this.pick(['bell', 'horn', 'bell', 'none']), tick: !sec || this.rand() < 0.75, drum: sec > 0 && this.rand() < 0.6 };
    const m = this.mel, chord = MENU[m.prog][i >> 1], odd = i % 2;
    this.pad(chord, 0.85, 50);
    if (m.tick) for (let s = 0; s < 16; s += 4) this.hit(s, 'tick', s % 8 ? 'tock' : 'tick', 0.55, { loose: 0.001 });
    this.note(0, 'bass', 'bass0', HOME + chord[0] + (chord[0] < -4 ? 12 : 0), 0.75); if (odd) this.note(14, 'bass', 'bass0', HOME + chord[0] + (chord[0] < -4 ? 12 : 0), 0.4);
    if (!odd || this.rand() < 0.4) this.hit(0, 'bd', 'timp', 0.4, { rate: 2 ** (clamp(chord[0], -5, 5) / 12) });
    if (m.drum) { this.hit(10, 'tom', 'tom_l', 0.3); this.hit(12, 'tom', 'tom_l', 0.42); if (i === 7) for (let s = 8; s < 16; s += 0.5) this.hit(s, 'sn', 'sn_lo', 0.25 + (s - 8) * 0.07, { loose: 0.004 }); else if (i === 3) this.snare('........g...g.gg', 0.7); }
    // Two bars of the motif, two of silence.
    if (m.who !== 'none' && i % 4 < 2) KEY.forEach(([s, l], j) => {
      if (s >> 4 !== odd) return;
      const d = m.bell[j], midi = HOME + 24 + 12 * Math.floor(d / 7) + SCALE.even[(d + 14) % 7];
      if (m.who === 'bell') this.note(s & 15, 'bell', 'bell', midi + 12, l === 3 ? 0.85 : 0.5, { loose: 0.012 }); else this.note(s & 15, 'call', l === 3 ? 'call' : 'stab', midi, l === 3 ? 0.42 : 0.3, { loose: 0.01 });
    });
    if (m.who === 'none' && i === 2) this._morse(0, 0.6, 0.5);
    if (i === 6 && this.rand() < 0.6) this.hit(0, 'morse', 'ping', 0.8);
    if (i === 5 && this.rand() < 0.5) this._morse(2, 0.4, 0.4);
    if (i === 4) this.hit(0, 'fx', 'gust', 0.9);
    if (i === 7 && this.rand() < 0.5) this.note(6, 'swell', 'swell', HOME + 7, 0.28);
  }
}
const MENU = [[[0, 'm'], [-4, 'M'], [-7, 'm'], [-5, 's']], [[0, 'm'], [3, 'M'], [-2, 'M'], [-5, 'm']], [[0, 's'], [0, 'm'], [1, 'M'], [0, 'm']], [[-7, 'm'], [0, 'm'], [-4, 'M'], [-5, 's']]];
const MENU_BELL = [[0, 0, 2, 1, 0, 0, 4, 4], [4, 4, 2, 3, 4, 4, 6, 4], [2, 2, 1, 0, 2, 2, 0, -1], [7, 7, 6, 4, 5, 5, 4, 2]];
