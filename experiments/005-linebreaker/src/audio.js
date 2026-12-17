/* Linebreaker — sound. Everything is synthesised; nothing is loaded. Starts on the first tap. */
(function (g) {
  'use strict';
  const LB = g.LB;
  const A = (LB.audio = { ctx: null, on: true, master: null, intensity: 0, mode: 'off' });
  let noiseBuf = null, lastAt = {}, timer = null, nextBeat = 0, beat = 0;

  A.init = function () {
    if (A.ctx) {
      if (A.ctx.state === 'suspended') A.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = g.AudioContext || g.webkitAudioContext;
      if (!AC) return;
      A.ctx = new AC();
      A.master = A.ctx.createGain();
      A.master.gain.value = A.on ? 0.55 : 0;
      const comp = A.ctx.createDynamicsCompressor();
      A.master.connect(comp);
      comp.connect(A.ctx.destination);
      const len = A.ctx.sampleRate;
      noiseBuf = A.ctx.createBuffer(1, len, len);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      if (A.ctx.state === 'suspended') A.ctx.resume().catch(() => {});
      if (!timer) timer = setInterval(schedule, 90);
    } catch (e) {
      A.ctx = null;
    }
  };
  A.setOn = function (v) {
    A.on = !!v;
    if (A.master) A.master.gain.setTargetAtTime(A.on ? 0.55 : 0, A.ctx.currentTime, 0.03);
  };

  function gainEnv(t, a, d, peak) {
    const gn = A.ctx.createGain();
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    gn.connect(A.master);
    return gn;
  }
  function tone(t, f0, f1, dur, type, peak, lp) {
    const o = A.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const gn = gainEnv(t, 0.008, dur, peak);
    if (lp) {
      const fl = A.ctx.createBiquadFilter();
      fl.type = 'lowpass';
      fl.frequency.value = lp;
      o.connect(fl);
      fl.connect(gn);
    } else o.connect(gn);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  function noise(t, dur, peak, ftype, f0, f1, q) {
    const s = A.ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    const fl = A.ctx.createBiquadFilter();
    fl.type = ftype;
    fl.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    fl.Q.value = q || 0.8;
    s.connect(fl);
    fl.connect(gainEnv(t, 0.005, dur, peak));
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
  }
  function limited(name, gap) {
    const now = A.ctx.currentTime;
    if (now - (lastAt[name] || -9) < gap) return true;
    lastAt[name] = now;
    return false;
  }

  A.play = function (name, good) {
    if (!A.ctx || !A.on || A.ctx.state !== 'running') return;
    const t = A.ctx.currentTime + 0.005;
    switch (name) {
      case 'ui': tone(t, 520, 520, 0.05, 'triangle', 0.1); break;
      case 'pick': tone(t, 330, 330, 0.04, 'triangle', 0.09); break;
      case 'order': tone(t, 392, 392, 0.07, 'triangle', 0.12); tone(t + 0.06, 587, 587, 0.1, 'triangle', 0.12); break;
      case 'attack': tone(t, 392, 392, 0.06, 'square', 0.05, 1400); tone(t + 0.06, 784, 784, 0.12, 'square', 0.06, 1800); break;
      case 'clash':
        if (limited('clash', 0.07)) return;
        noise(t, 0.06, 0.07, 'bandpass', 2200 + Math.random() * 2600, 0, 3);
        if (Math.random() < 0.4) tone(t, 1500 + Math.random() * 1500, 900, 0.05, 'square', 0.02);
        break;
      case 'loose': if (limited('loose', 0.09)) return; noise(t, 0.26, 0.06, 'bandpass', 2600, 500, 1.2); break;
      case 'thud': if (limited('thud', 0.08)) return; tone(t, 120, 60, 0.08, 'sine', 0.13); break;
      case 'boom': tone(t, 150, 36, 0.5, 'sine', 0.5); noise(t, 0.34, 0.26, 'lowpass', 700, 120); break;
      case 'blast': tone(t, 95, 34, 0.42, 'sine', 0.45); noise(t, 0.4, 0.3, 'lowpass', 1400, 160); break;
      case 'charge': tone(t, 196, 196, 0.15, 'sawtooth', 0.13, 900); tone(t + 0.14, 294, 294, 0.34, 'sawtooth', 0.15, 1100); break;
      case 'rout':
        if (good) { tone(t, 392, 392, 0.1, 'triangle', 0.16); tone(t + 0.1, 523, 523, 0.22, 'triangle', 0.18); }
        else { tone(t, 311, 311, 0.14, 'triangle', 0.16); tone(t + 0.13, 233, 233, 0.3, 'triangle', 0.16); }
        break;
      case 'destroyed': tone(t, 110, 40, 0.4, 'sine', 0.4); noise(t, 0.3, 0.16, 'lowpass', 900, 150); break;
      case 'stamp': tone(t, 190, 80, 0.07, 'square', 0.14, 700); noise(t, 0.04, 0.12, 'lowpass', 1800, 400); break;
      case 'cast': tone(t, 660, 990, 0.2, 'sine', 0.12); break;
      case 'warn': tone(t, 880, 880, 0.08, 'square', 0.05, 2000); tone(t + 0.12, 880, 880, 0.08, 'square', 0.05, 2000); break;
      case 'promo': tone(t, 659, 659, 0.08, 'triangle', 0.1); tone(t + 0.08, 880, 880, 0.16, 'triangle', 0.1); break;
      case 'win': [392, 523, 659, 784, 1047].forEach((f, i) => { tone(t + i * 0.13, f, f, i === 4 ? 0.7 : 0.16, 'sawtooth', 0.12, 1600); tone(t + i * 0.13, f / 2, f / 2, i === 4 ? 0.7 : 0.16, 'triangle', 0.12); }); break;
      case 'lose': [294, 262, 220, 147].forEach((f, i) => tone(t + i * 0.26, f, f, i === 3 ? 0.9 : 0.3, 'triangle', 0.17)); break;
      case 'go': tone(t, 98, 60, 0.3, 'sine', 0.45); noise(t, 0.12, 0.1, 'bandpass', 1700, 0, 1); tone(t + 0.05, 196, 196, 0.2, 'sawtooth', 0.1, 800); tone(t + 0.24, 294, 294, 0.4, 'sawtooth', 0.12, 1000); break;
    }
  };

  // marching drums: sparse in menus, busier as the lines lock
  function schedule() {
    if (!A.ctx || A.ctx.state !== 'running') return;
    const now = A.ctx.currentTime;
    if (A.mode === 'off' || !A.on) { nextBeat = now + 0.1; return; }
    if (nextBeat < now) nextBeat = now + 0.05;
    const k = A.mode === 'battle' ? A.intensity : 0;
    const stepLen = 60 / (A.mode === 'battle' ? 92 + 34 * k : 66) / 2;
    while (nextBeat < now + 0.22) {
      const i = beat % 8;
      const vol = A.mode === 'battle' ? 0.16 + 0.2 * k : 0.09;
      if (i === 0 || i === 4) tone(nextBeat, 96, 52, 0.17, 'sine', vol * 1.5);
      else if (A.mode === 'battle' && (i === 2 || i === 6 || (k > 0.35 && i === 7))) tone(nextBeat, 132, 80, 0.1, 'sine', vol * 0.9);
      if (A.mode === 'battle' && k > 0.15 && (i === 3 || i === 5 || i === 7)) noise(nextBeat, 0.045, 0.035 + 0.05 * k, 'bandpass', 1900, 0, 1.4);
      nextBeat += stepLen;
      beat++;
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
