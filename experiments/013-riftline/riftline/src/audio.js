import { Samples } from './samples.js';
import { file } from './assets.js';

// One unlocked context is shared by the soundtrack and short interactive effects.
export class AudioBus {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.battle = false;
    this.hidden = false;
    this.shots = {};
    this.samples = new Samples(this);
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const c = (this.ctx = new AC());
        this.out = c.createGain();
        this.out.connect(c.destination);
        this.effects = c.createGain();
        this.effects.connect(this.out);
        this.score = c.createGain();
        this.score.connect(this.out);
        this.score.gain.value = 0;
        this.track = new Audio(file('line.mp3'));
        this.track.loop = true;
        this.track.preload = 'none';
        this.source = c.createMediaElementSource(this.track);
        this.source.connect(this.score);
        this.wave = c.createBuffer(1, c.sampleRate * 1.25, c.sampleRate);
        const data = this.wave.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        this.sync();
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    } catch {
      /* A silent game is still playable in a restricted web view. */
    }
  }

  sync() {
    if (!this.out || !this.track) return;
    const at = this.ctx.currentTime,
      s = this.settings;
    const music = s.music && s.sound && this.battle && !this.hidden;
    this.out.gain.setTargetAtTime(s.sound && !this.hidden ? 0.84 : 0, at, 0.018);
    if (s.sound && (s.radio || s.fx)) this.samples.load();
    if (!s.radio || !s.sound || this.hidden) this.samples.cut();
    this.samples.levels(!!this.samples.voice);
    if (music && this.track.paused) this.track.play().catch(() => {});
    if (!music && !this.track.paused) this.track.pause();
  }
  quiet() {
    if (this.ctx) this.samples.reset();
  }
  say(...args) {
    return this.samples.say(...args);
  }
  setBattle(active, restart = false) {
    this.battle = active;
    if (restart && this.track?.readyState) this.track.currentTime = 0;
    this.sync();
  }
  visibility(hidden) {
    this.hidden = hidden;
    this.sync();
    if (hidden && this.ctx?.state === 'running') this.ctx.suspend().catch(() => {});
  }
  tone(freq, finish, seconds, gain, type = 'sine', delay = 0) {
    const c = this.ctx,
      t = c.currentTime + delay;
    const source = c.createOscillator(),
      volume = c.createGain();
    source.type = type;
    source.frequency.setValueAtTime(freq, t);
    source.frequency.exponentialRampToValueAtTime(finish, t + seconds);
    volume.gain.setValueAtTime(0, t);
    volume.gain.linearRampToValueAtTime(gain, t + 0.006);
    volume.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    source.connect(volume);
    volume.connect(this.effects);
    source.start(t);
    source.stop(t + seconds + 0.01);
  }
  noise(hz, finish, seconds, gain, delay = 0) {
    const c = this.ctx,
      t = c.currentTime + delay;
    const source = c.createBufferSource(),
      filter = c.createBiquadFilter(),
      volume = c.createGain();
    source.buffer = this.wave;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(hz, t);
    filter.frequency.exponentialRampToValueAtTime(finish, t + seconds);
    volume.gain.setValueAtTime(0, t);
    volume.gain.linearRampToValueAtTime(gain, t + 0.004);
    volume.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    source.connect(filter);
    filter.connect(volume);
    volume.connect(this.effects);
    source.start(t, Math.random() * 0.08);
    source.stop(t + seconds + 0.01);
  }

  play(event, data = {}) {
    if (
      !this.settings.sound ||
      !this.settings.fx ||
      this.hidden ||
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.wave
    )
      return;
    const now = this.ctx.currentTime;
    if ((this.shots[event] || 0) > now) return;
    this.shots[event] = now + (event === 'fire' ? 0.072 : 0.028);
    if (this.samples.effect(event, data)) return;
    switch (event) {
      case 'tap':
        this.noise(4800, 420, 0.08, 0.18);
        this.tone(740, 940, 0.07, 0.14);
        break;
      case 'choose':
        this.noise(3700, 650, 0.11, 0.18);
        this.tone(420, 760, 0.12, 0.18, 'triangle');
        break;
      case 'go':
        this.noise(1600, 280, 0.45, 0.3);
        this.tone(110, 710, 0.37, 0.32, 'triangle');
        break;
      case 'reject':
        this.tone(150, 98, 0.16, 0.19, 'triangle');
        break;
      case 'deploy':
        this.noise(900, 140, 0.34, 0.39);
        this.tone(320, 680, 0.2, 0.16, 'triangle');
        break;
      case 'order':
        this.tone(550, 780, 0.095, 0.12);
        break;
      case 'ore':
        this.tone(860, 1430, 0.18, 0.14);
        this.tone(1280, 1640, 0.21, 0.14, 'sine', 0.074);
        break;
      case 'zone':
        this.tone(data.owner === 0 ? 490 : 305, data.owner === 0 ? 815 : 198, 0.35, 0.18, 'triangle');
        break;
      case 'fire': {
        if (data.type === 0 || data.type === 2) {
          this.noise(2300, 350, 0.095, 0.22);
          this.noise(2500, 320, 0.12, 0.16, 0.06);
          this.tone(194, 70, 0.12, 0.08, 'triangle');
        } else if (data.type === 1 || data.type === 4) {
          this.noise(2000, 960, 0.24, 0.19);
          this.tone(430, 160, 0.16, 0.12, 'triangle');
        } else {
          this.noise(2600, 140, 0.32, 0.29);
          this.tone(190, 43, 0.3, 0.27);
        }
        break;
      }
      case 'destroy':
        this.noise(2300, 95, 0.65, 0.54);
        this.tone(130, 32, 0.46, 0.38);
        break;
      case 'prepare':
        this.tone(220, 1000, 0.38, 0.1, 'triangle');
        break;
      case 'power':
        if (data.kind === 0) this.noise(2400, 180, 0.8, 0.59);
        else this.tone(220, 1150, 0.68, 0.22);
        break;
      case 'warn':
        this.tone(590, 590, 0.21, 0.17);
        break;
      case 'launch':
        this.tone(1740, 50, 0.86, 0.22, 'triangle');
        this.noise(4100, 94, 0.95, 0.42);
        break;
      case 'impact':
        this.tone(140, 30, 1.2, 0.65);
        this.noise(3200, 120, 1.15, 0.88);
        break;
      case 'won':
        this.noise(850, 240, 0.68, 0.42);
        this.tone(180, 1210, 1.4, 0.28, 'triangle');
        this.tone(540, 1590, 1.15, 0.16, 'sine', 0.14);
        break;
      case 'lost':
        this.noise(1230, 180, 0.72, 0.37);
        this.tone(370, 64, 1.5, 0.31, 'triangle');
        break;
    }
  }
}
