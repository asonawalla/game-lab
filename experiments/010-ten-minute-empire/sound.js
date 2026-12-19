/* Sound, made from scratch with Web Audio: a lyre, a frame drum, a war horn and a lot of small stones.
   start() must be called from a click. mood(0..1) sets how tense the music is. */

function makeSound() {
  let ac = null, out, musicOut, noise, on = true, tension = 0, beat = 0, nextBeat = 0, timer = 0, playing = false;
  const strings = new Map();

  const gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; };
  const filter = (type, f, q, to) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
  const fade = (g, t, peak, attack, decay) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay); };

  const tone = (type, f, t, dur, vol, to = out, slideTo) => {
    const o = ac.createOscillator(), g = gain(0, to);
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur * 0.7);
    fade(g, t, vol, 0.005, dur);
    o.connect(g); o.start(t); o.stop(t + dur + 0.05);
  };
  const hiss = (t, dur, vol, type, f, q = 1, to = out, attack = 0.003) => {
    const n = ac.createBufferSource(), g = gain(0, to);
    n.buffer = noise; n.loop = true;
    n.connect(filter(type, f, q, g));
    fade(g, t, vol, attack, dur);
    n.start(t, Math.random()); n.stop(t + attack + dur + 0.05);
  };

  /* a plucked string (Karplus-Strong), rendered once per note */
  const pluck = (f, t, vol, to = musicOut) => {
    if (!strings.has(f)) {
      const rate = ac.sampleRate, len = Math.floor(rate * 1.9), buf = ac.createBuffer(1, len, rate), data = buf.getChannelData(0), n = Math.round(rate / f), ring = new Float32Array(n);
      let last = 0;
      for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; ring[i] = last = last * 0.45 + w * 0.55; }
      for (let i = 0; i < len; i++) { const j = i % n, v = ring[j]; data[i] = v * Math.min(1, (len - i) / 4000); ring[j] = (v + ring[(j + 1) % n]) * 0.4985; }
      strings.set(f, buf);
    }
    const s = ac.createBufferSource(), g = gain(vol, to);
    s.buffer = strings.get(f); s.connect(g); s.start(t);
  };
  const drum = (t, vol, f = 96, to = musicOut) => { tone('sine', f, t, 0.32, vol, to, f * 0.5); hiss(t, 0.04, vol * 0.35, 'lowpass', 1400, 0.7, to); };
  const horn = (t, f, dur, vol) => {
    const g = gain(0, out), low = filter('lowpass', 500, 2, g);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.07); g.gain.setValueAtTime(vol, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    low.frequency.setValueAtTime(350, t); low.frequency.linearRampToValueAtTime(1500, t + 0.12); low.frequency.linearRampToValueAtTime(700, t + dur);
    for (const k of [1, 1.004, 0.5]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * k * 0.96, t); o.frequency.linearRampToValueAtTime(f * k, t + 0.08); o.connect(low); o.start(t); o.stop(t + dur + 0.05); }
  };
  const stones = (t, n, spread, vol) => { for (let i = 0; i < n; i++) { const u = t + Math.pow(Math.random(), 0.8) * spread; hiss(u, 0.02 + Math.random() * 0.03, vol * (0.4 + Math.random() * 0.6), 'bandpass', 2200 + Math.random() * 4200, 5); } };

  /* ---- what each moment sounds like ---- */
  const SOUNDS = {
    tap: t => stones(t, 1, 0.01, 0.35),
    pick: t => { stones(t, 2, 0.04, 0.4); tone('triangle', 330, t, 0.08, 0.06); },
    march: t => { for (let i = 0; i < 4; i++) hiss(t + i * 0.13, 0.06, 0.16, 'lowpass', 520, 1); },
    arrive: (t, p = 0) => { tone('sine', 110, t, 0.14, 0.3, out, 60); stones(t, 2, 0.03, 0.4); if (p) { horn(t + 0.03, p >= 1 ? 392 : 196 + 130 * p, p >= 1 ? 0.5 : 0.22, 0.05); if (p >= 1) horn(t + 0.05, 294, 0.5, 0.035); } },
    warn: t => { horn(t, 174, 0.5, 0.07); },
    bigwarn: t => { horn(t, 146, 0.35, 0.1); horn(t + 0.3, 174, 0.8, 0.1); drum(t, 0.5, 70, out); },
    won: t => { clash(t, 0.8); horn(t + 0.12, 261, 0.18, 0.05); horn(t + 0.28, 349, 0.4, 0.055); },
    raided: t => { clash(t, 1); tone('sine', 120, t, 0.6, 0.35, out, 45); stones(t + 0.05, 10, 0.5, 0.35); },
    lost: t => { clash(t, 1); tone('sine', 90, t, 1.5, 0.5, out, 28); hiss(t, 1.3, 0.4, 'lowpass', 420, 1); stones(t + 0.1, 34, 1.3, 0.5); horn(t + 0.25, 110, 1.5, 0.09); },
    taken: t => { stones(t, 30, 0.9, 0.4); [196, 261, 294, 392].forEach((f, i) => horn(t + 0.1 + i * 0.13, f, i === 3 ? 0.9 : 0.2, 0.06)); hiss(t + 0.2, 1.4, 0.07, 'bandpass', 900, 0.6, out, 0.4); },
    build: t => { for (let i = 0; i < 3; i++) { hiss(t + i * 0.12, 0.05, 0.4, 'bandpass', 1300, 3); tone('square', 620, t + i * 0.12, 0.04, 0.03); } stones(t + 0.1, 8, 0.4, 0.3); },
    raise: t => { horn(t, 220, 0.16, 0.06); horn(t + 0.15, 294, 0.35, 0.06); },
    coin: t => { for (const [f, d] of [[2093, 0.5], [3136, 0.35], [5274, 0.2]]) tone('sine', f, t, d, 0.05); tone('sine', 2637, t + 0.07, 0.5, 0.045); },
    mint: t => { hiss(t, 0.06, 0.5, 'bandpass', 900, 2); for (let i = 0; i < 6; i++) tone('sine', 1900 + Math.random() * 2400, t + 0.08 + i * 0.05, 0.3, 0.035); },
    reign: t => { for (const [f, d] of [[1568, 0.5], [2349, 0.4]]) tone('sine', f, t, d, 0.03); pluck(392, t, 0.25, out); },
    crown: t => { horn(t, 196, 0.25, 0.08); horn(t + 0.22, 233, 0.25, 0.08); horn(t + 0.44, 294, 0.9, 0.09); drum(t, 0.5, 80, out); },
    card: t => { drum(t, 0.55, 72, out); pluck(196, t, 0.4, out); pluck(293.7, t + 0.09, 0.35, out); pluck(392, t + 0.18, 0.35, out); },
    end: t => { [146.8, 174.6, 220, 293.7].forEach((f, i) => horn(t + i * 0.25, f, i === 3 ? 2.6 : 0.7, 0.07)); drum(t, 0.6, 60, out); drum(t + 1, 0.6, 60, out); },
  };
  const clash = (t, v) => { hiss(t, 0.12, 0.5 * v, 'bandpass', 3400, 1.2); for (const f of [1170, 1863, 2711, 3920]) tone('square', f * (0.97 + Math.random() * 0.06), t + Math.random() * 0.03, 0.16, 0.022 * v); hiss(t + 0.09, 0.1, 0.35 * v, 'bandpass', 2600, 1.4); tone('sine', 150, t, 0.2, 0.3 * v, out, 60); };

  /* ---- the music: a slow lyre that gets busier and lower as trouble gathers ---- */
  const CALM = [146.8, 174.6, 196, 220, 261.6, 293.7, 349.2, 392, 440], DARK = [110, 116.5, 146.8, 164.8, 174.6, 220, 233.1, 293.7];
  const LINE = [0, 3, 5, 4, 2, 5, 1, 3, 6, 5, 3, 4];
  const bar = () => {
    while (nextBeat < ac.currentTime + 0.35) {
      const scale = tension > 0.55 ? DARK : CALM, step = 0.36 - tension * 0.12, i = beat % 12;
      if (i % 2 === 0 || Math.random() < 0.35 + tension * 0.3) pluck(scale[(LINE[i] + Math.floor(beat / 12) * 2 % 5) % scale.length], nextBeat + Math.random() * 0.015, 0.16 + Math.random() * 0.08);
      if (i === 0) pluck(scale[0] / 2, nextBeat, 0.3);
      if (tension > 0.22 && (i === 0 || i === 6 || (tension > 0.5 && i % 3 === 0))) drum(nextBeat, 0.14 + tension * 0.3, i === 0 ? 78 : 104);
      if (tension > 0.75 && i % 3 === 1) drum(nextBeat + step / 2, 0.12, 130);
      nextBeat += step; beat++;
    }
  };

  return {
    start() {
      try {
        if (!ac) {
          ac = new (window.AudioContext || window.webkitAudioContext)();
          const squash = ac.createDynamicsCompressor(); squash.connect(ac.destination);
          out = gain(on ? 0.9 : 0, squash); musicOut = gain(0.6, out);
          noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
          const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        ac.resume();
      } catch (e) { ac = null; }
    },
    play(name, how) { if (ac && on && SOUNDS[name]) SOUNDS[name](ac.currentTime + 0.01, how); },
    music(go) {
      if (!ac || go === playing) return;
      playing = go;
      clearInterval(timer);
      if (go) { nextBeat = ac.currentTime + 0.1; timer = setInterval(bar, 120); }
    },
    mood(v) { tension += (v - tension) * 0.08; },
    get on() { return on; },
    toggle() { on = !on; if (ac) out.gain.setTargetAtTime(on ? 0.9 : 0, ac.currentTime, 0.03); return on; },
  };
}
