/* ESCAPE SEQUENCE: audio. Everything is synthesized: one theme, written in scale degrees,
   so the same tune plays sweet (major), frantic (minor), ghostly (slowed) and triumphant. */
const AU = (() => {
  'use strict';
  let ctx = null, master, comp, musicBus, musicLP, sfxBus, ghostIn, noiseBuf, rumbleGain, rumbleLP;
  const WV = {};
  let muted = false;

  function init() {
    if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { ctx = null; return false; }
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.85;
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.16;
    master.connect(comp); comp.connect(ctx.destination);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.5;
    musicLP = ctx.createBiquadFilter(); musicLP.type = 'lowpass'; musicLP.frequency.value = 18000; musicLP.Q.value = 0.4;
    musicBus.connect(musicLP); musicLP.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.7; sfxBus.connect(master);
    const echo = ctx.createDelay(1.5); echo.delayTime.value = 0.46;
    const fb = ctx.createGain(); fb.gain.value = 0.5;
    const eg = ctx.createGain(); eg.gain.value = 0.55;
    ghostIn = ctx.createGain(); ghostIn.connect(musicBus); ghostIn.connect(echo);
    echo.connect(fb); fb.connect(echo); echo.connect(eg); eg.connect(musicBus);
    const n = (ctx.sampleRate * 1.5) | 0; noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    for (const [k, duty] of [['p12', 0.125], ['p25', 0.25], ['p50', 0.5]]) {
      const N = 32, re = new Float32Array(N), im = new Float32Array(N);
      for (let i = 1; i < N; i++) re[i] = (2 / (i * Math.PI)) * Math.sin(i * Math.PI * duty);
      WV[k] = ctx.createPeriodicWave(re, im);
    }
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    rumbleLP = ctx.createBiquadFilter(); rumbleLP.type = 'lowpass'; rumbleLP.frequency.value = 160;
    rumbleGain = ctx.createGain(); rumbleGain.gain.value = 0;
    src.connect(rumbleLP); rumbleLP.connect(rumbleGain); rumbleGain.connect(master); src.start();
    if (M.want) { const w = M.want; M.want = null; play(w); }
    return true;
  }
  const live = () => ctx && ctx.state === 'running';
  const now = () => ctx.currentTime;

  function tone(bus, wave, f, t, dur, vol, o) {
    o = o || {};
    const osc = ctx.createOscillator(), g = ctx.createGain();
    if (WV[wave]) osc.setPeriodicWave(WV[wave]); else osc.type = wave;
    osc.frequency.setValueAtTime(f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), t + dur);
    if (o.det) osc.detune.value = o.det;
    const a = o.a != null ? o.a : 0.005, r = o.r != null ? o.r : 0.04, s = o.s != null ? o.s : 0.6;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.linearRampToValueAtTime(vol * s, t + Math.max(a + 0.002, dur));
    g.gain.linearRampToValueAtTime(0.0001, t + dur + r);
    osc.connect(g); g.connect(bus);
    osc.start(t); osc.stop(t + dur + r + 0.03);
  }
  function noise(bus, t, dur, vol, type, freq, o) {
    o = o || {};
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(freq, t);
    if (o.to) fl.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    fl.Q.value = o.q != null ? o.q : 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + (o.a != null ? o.a : 0.002));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl); fl.connect(g); g.connect(bus);
    src.start(t, Math.random()); src.stop(t + dur + 0.03);
  }

  /* ------------------------------------------------------------ sound effects */
  const S = {
    jump() { tone(sfxBus, 'p25', 330, now(), 0.09, 0.2, { to: 660 }); },
    dj() { const t = now(); tone(sfxBus, 'p12', 520, t, 0.1, 0.18, { to: 1040 }); tone(sfxBus, 'triangle', 780, t + 0.03, 0.08, 0.14, { to: 1300 }); },
    dash() { const t = now(); noise(sfxBus, t, 0.18, 0.3, 'bandpass', 900, { to: 3400, q: 1.2 }); tone(sfxBus, 'sawtooth', 220, t, 0.12, 0.07, { to: 110 }); },
    land(v) { noise(sfxBus, now(), 0.06, Math.min(0.22, 0.06 + (v || 0) / 1800), 'lowpass', 480); },
    step() { noise(sfxBus, now(), 0.022, 0.035, 'highpass', 2600); },
    die() { const t = now(); for (let i = 0; i < 6; i++) tone(sfxBus, 'p50', 520 / (1 + i * 0.4), t + i * 0.045, 0.05, 0.2); noise(sfxBus, t, 0.55, 0.4, 'bandpass', 2600, { to: 180 }); },
    cp() { const t = now(); tone(sfxBus, 'triangle', 660, t, 0.09, 0.22); tone(sfxBus, 'triangle', 990, t + 0.09, 0.18, 0.22, { r: 0.2 }); },
    del() { const t = now(); tone(sfxBus, 'p50', 392, t, 0.07, 0.14); tone(sfxBus, 'p50', 262, t + 0.07, 0.13, 0.14); noise(sfxBus, t, 0.05, 0.18, 'highpass', 5000); },
    ding() { const t = now(); tone(sfxBus, 'sine', 880, t, 0.12, 0.26, { r: 0.3 }); tone(sfxBus, 'sine', 1318.5, t + 0.1, 0.2, 0.22, { r: 0.5 }); },
    click() { const t = now(); noise(sfxBus, t, 0.02, 0.32, 'highpass', 3000); tone(sfxBus, 'sine', 1400, t, 0.02, 0.1); },
    tick() { noise(sfxBus, now(), 0.012, 0.07 + Math.random() * 0.1, 'bandpass', 2400 + Math.random() * 3200, { q: 5 }); },
    crumble() { noise(sfxBus, now(), 0.09, 0.12, 'bandpass', 700, { to: 300, q: 2 }); },
    bump(n) {
      const t = now(); tone(sfxBus, 'sine', 130, t, 0.18, 0.7, { to: 44, a: 0.001 }); noise(sfxBus, t, 0.13, 0.35, 'lowpass', 900);
      for (let i = 0; i < 3 + (n || 1) * 3; i++) noise(sfxBus, t + 0.03 + Math.random() * 0.2, 0.02, 0.22, 'highpass', 5500 + Math.random() * 3000);
    },
    shatter() {
      const t = now(); noise(sfxBus, t, 1.0, 0.55, 'highpass', 2400, { to: 9000 }); noise(sfxBus, t, 0.35, 0.6, 'lowpass', 320);
      tone(sfxBus, 'sine', 90, t, 0.4, 0.7, { to: 30, a: 0.001 });
      for (let i = 0; i < 16; i++) tone(sfxBus, 'sine', 1800 + Math.random() * 4600, t + Math.random() * 0.6, 0.04, 0.07, { r: 0.25 });
    },
    win() { const t = now(); [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => tone(sfxBus, 'p25', 523.25 * Math.pow(2, n / 12), t + i * 0.06, 0.12, 0.16, { r: 0.3 })); tone(sfxBus, 'triangle', 130.8, t, 0.7, 0.3, { r: 0.4 }); },
    bonk() { const t = now(); tone(sfxBus, 'p50', 180, t, 0.06, 0.24, { to: 560 }); tone(sfxBus, 'triangle', 900, t + 0.05, 0.1, 0.18, { to: 300 }); },
    pop() { tone(sfxBus, 'sine', 520, now(), 0.1, 0.28, { to: 90 }); },
    tape() { const t = now(); tone(sfxBus, 'sawtooth', 300, t, 0.75, 0.12, { to: 28 }); tone(sfxBus, 'p50', 452, t, 0.75, 0.07, { to: 40 }); },
    alarm() { const t = now(); tone(sfxBus, 'p50', 988, t, 0.07, 0.18); tone(sfxBus, 'p50', 988, t + 0.11, 0.07, 0.18); },
    spin() { tone(sfxBus, 'sawtooth', 38, now(), 1.5, 0.07, { to: 170, a: 0.35 }); },
    lose() { const t = now(); [0, -1, -3, -7].forEach((n, i) => tone(sfxBus, 'p50', 330 * Math.pow(2, n / 12), t + i * 0.16, 0.15, 0.16)); noise(sfxBus, t + 0.5, 0.6, 0.25, 'lowpass', 900, { to: 80 }); },
    heart() { const t = now(); tone(sfxBus, 'triangle', 784, t, 0.07, 0.2); tone(sfxBus, 'triangle', 1046.5, t + 0.07, 0.07, 0.2); tone(sfxBus, 'triangle', 1568, t + 0.14, 0.16, 0.2, { r: 0.3 }); },
  };
  function sfx(name, a) { if (!live() || !S[name]) return; try { S[name](a); } catch (e) { /* audio is optional */ } }

  /* ------------------------------------------------------------ the theme */
  const MODES = { maj: [0, 2, 4, 5, 7, 9, 11], min: [0, 2, 3, 5, 7, 8, 10] };
  const MEL = [ // [scale degree, sixteenths]; 8 bars
    [4, 2], [7, 2], [6, 2], [7, 2], [9, 4], [7, 4],
    [8, 2], [7, 2], [6, 2], [5, 2], [4, 8],
    [5, 2], [6, 2], [7, 2], [5, 2], [4, 4], [2, 4],
    [3, 2], [2, 2], [1, 2], [2, 2], [4, 8],
    [4, 2], [7, 2], [6, 2], [7, 2], [9, 4], [7, 4],
    [9, 2], [8, 2], [7, 2], [8, 2], [9, 4], [11, 4],
    [12, 2], [11, 2], [9, 2], [7, 2], [8, 4], [6, 4],
    [7, 12], [null, 4],
  ];
  const CHORDS = [0, 4, 5, 4, 0, 5, [3, 4], 0];
  const melAt = []; { let s = 0; for (const m of MEL) { melAt[s] = m; s += m[1]; } }
  const ARR = {
    ending:  { bpm: 108, mode: 'maj', tonic: 60, lead: ['p50', 0.09, 12], bass: 'slow', arp: 'slow', drums: 0 },
    escape:  { bpm: 152, mode: 'min', tonic: 57, lead: ['p25', 0.1, 12], bass: 'pump', arp: 'fast', drums: 1 },
    escape2: { bpm: 164, mode: 'min', tonic: 59, lead: ['p25', 0.1, 12], bass: 'pump', arp: 'fast', drums: 2 },
    ghost:   { bpm: 50, mode: 'min', tonic: 57, lead: ['sine', 0.1, 12], bass: 'drone', arp: 0, drums: 0, ghost: 1 },
    triumph: { bpm: 172, mode: 'maj', tonic: 60, lead: ['p25', 0.11, 12], bass: 'pump', arp: 'fast', drums: 2, harmony: 1 },
    reprise: { bpm: 84, mode: 'maj', tonic: 60, lead: ['triangle', 0.17, 12], bass: 'slow', arp: 'slow', drums: 0, once: 1 },
  };
  const M = { arr: null, name: '', step: 0, next: 0, pending: null, danger: 0, on: false, want: null };
  const hz = n => 440 * Math.pow(2, (n - 69) / 12);
  const deg = (d, a) => a.tonic + Math.floor(d / 7) * 12 + MODES[a.mode][((d % 7) + 7) % 7];
  const chordAt = st => { const c = CHORDS[(st >> 4) & 7]; return Array.isArray(c) ? c[(st & 15) < 8 ? 0 : 1] : c; };

  function play(name, atBar) {
    if (!ctx) { M.want = name; return; }
    if (atBar && M.on) { M.pending = name; return; }
    M.arr = ARR[name]; M.name = name; M.step = 0; M.next = now() + 0.06; M.on = true; M.pending = null;
  }
  function stop() { M.on = false; M.pending = null; M.want = null; M.name = ''; }
  function tick() {
    if (!live() || !M.on) return;
    const t = now();
    if (M.next < t - 0.25) M.next = t + 0.05;
    while (M.on && M.next < t + 0.14) {
      if (M.pending && (M.step & 15) === 0) { M.arr = ARR[M.pending]; M.name = M.pending; M.pending = null; M.step = 0; }
      try { sched(M.step, M.next); } catch (e) { M.on = false; break; }
      M.next += 60 / M.arr.bpm / 4;
      if (++M.step >= 128) { if (M.arr.once) M.on = false; M.step = 0; }
    }
  }
  function sched(st, t) {
    const a = M.arr, sd = 60 / a.bpm / 4, bar = st >> 4, s = st & 15, root = chordAt(st), dg = M.danger;
    const m = melAt[st];
    if (m && m[0] !== null) {
      const wave = a.lead[0], vol = a.lead[1], f = hz(deg(m[0], a) + a.lead[2]);
      if (a.ghost) {
        if (Math.random() < 0.72) tone(ghostIn, 'sine', f, t, sd * m[1] * 0.8, vol, { a: 0.06, r: 1.6, s: 0.5, det: (Math.random() - 0.5) * 34 });
      } else {
        tone(musicBus, wave, f, t, sd * m[1] * 0.86, vol, { s: 0.55, r: 0.05 });
        if (a.harmony) tone(musicBus, 'p12', hz(deg(m[0] - 2, a) + a.lead[2]), t, sd * m[1] * 0.86, vol * 0.5, { s: 0.5 });
        if (dg > 0.55) tone(musicBus, 'p12', f * 2, t, sd * m[1] * 0.5, vol * 0.4 * dg);
      }
    }
    if (a.bass === 'pump') {
      if (s % 2 === 0) tone(musicBus, 'triangle', hz(deg(root, a) - 24 + (s % 4 === 2 ? 12 : 0)), t, sd * 1.7, 0.3, { s: 0.7, r: 0.02 });
    } else if (a.bass === 'slow') {
      if (s === 0 || s === 8) tone(musicBus, 'triangle', hz(deg(root, a) - 24 + (s === 8 ? 7 : 0)), t, sd * 7, 0.24, { s: 0.6, r: 0.1 });
    } else if (a.bass === 'drone') {
      if (s === 0 && bar % 2 === 0) tone(musicBus, 'sine', hz(a.tonic - 24), t, sd * 30, 0.2, { a: 0.5, r: 0.9, s: 0.9 });
    }
    if (a.arp === 'fast') {
      const pat = [0, 2, 4, 7, 4, 2, 0, 4];
      tone(musicBus, 'p12', hz(deg(root + pat[s % 8], a) + 12), t, sd * 0.8, 0.04 + 0.03 * dg, { s: 0.3, r: 0.01 });
    } else if (a.arp === 'slow' && s % 2 === 0) {
      const pat = [0, 4, 7, 9, 7, 4, 2, 4];
      tone(musicBus, 'triangle', hz(deg(root + pat[(s >> 1) % 8], a) + 12), t, sd * 1.8, 0.06, { s: 0.3, r: 0.1 });
    }
    if (a.drums) {
      const fill = bar === 7 && s >= 8;
      if (!fill && (s % 4 === 0 || (a.drums > 1 && s === 14))) tone(musicBus, 'sine', 150, t, 0.11, 0.5, { to: 42, a: 0.001, s: 0.2, r: 0.02 });
      if (s === 4 || s === 12 || fill) {
        noise(musicBus, t, 0.11, fill ? 0.12 + (s - 8) * 0.02 : 0.22, 'bandpass', 1900, { q: 0.7 });
        tone(musicBus, 'triangle', 200, t, 0.05, 0.1, { to: 120 });
      }
      if (s % 4 === 2) noise(musicBus, t, 0.035, 0.08, 'highpass', 7000);
      if ((a.drums > 1 || dg > 0.4) && s % 2 === 1) noise(musicBus, t, 0.02, 0.035 + 0.05 * dg, 'highpass', 8000);
    }
    if (a.ghost && (s % 4 === 0 || (dg > 0.5 && s % 4 === 2))) { // heartbeat
      tone(musicBus, 'sine', 72, t, 0.1, 0.4 + 0.3 * dg, { to: 40, a: 0.002 });
      tone(musicBus, 'sine', 60, t + 0.17, 0.1, 0.28 + 0.2 * dg, { to: 36, a: 0.002 });
    }
  }

  function setDanger(d) {
    M.danger = d;
    if (!live()) return;
    rumbleGain.gain.setTargetAtTime(d * d * 0.55, now(), 0.08);
    rumbleLP.frequency.setTargetAtTime(110 + d * 520, now(), 0.1);
  }
  function setLP(f) { if (live()) musicLP.frequency.setTargetAtTime(f, now(), 0.06); }
  function toggleMute() { muted = !muted; if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.85, now(), 0.02); return muted; }

  function selftest() { // schedules every sound and every bar of every arrangement once; returns the first errors, if any
    if (!ctx) return 'no audio context';
    const errs = [];
    for (const k in S) { try { S[k](200); } catch (e) { errs.push('sfx ' + k + ': ' + e.message); } }
    for (const name in ARR) { M.arr = ARR[name]; M.danger = 0.8; for (let st = 0; st < 128; st++) { try { sched(st, ctx.currentTime + 0.1 + st * 0.001); } catch (e) { errs.push('music ' + name + ' step ' + st + ': ' + e.message); break; } } }
    M.arr = null; M.on = false; M.danger = 0;
    return errs.join('\n') || ('AUDIO OK (' + ctx.state + ', ' + Object.keys(S).length + ' sfx, ' + Object.keys(ARR).length + ' arrangements)');
  }
  return { init, sfx, play, stop, tick, setDanger, setLP, toggleMute, live, selftest, get muted() { return muted; }, get name() { return M.name; } };
})();
