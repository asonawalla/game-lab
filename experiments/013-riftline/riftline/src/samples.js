import { file } from './assets.js';

// Times are relative to the two original recordings. Allow for MP3 priming
// differences on older Apple decoders without including the next call.
const signals = {
  standby: [0.168, 1.596], // Standing by, Commander.
  start: [2.138, 1.556], // Take those relays.
  gotit: [4.188, 1.086], // Copy that.
  onway: [5.738, 1.116], // Moving out.
  enemy: [7.258, 1.346], // Target confirmed.
  ore: [9.048, 1.576], // Supplies secured.
  raid: [11.158, 1.706], // Our mine's under attack!
  support: [13.388, 1.526], // Support ready.
  warning: [15.388, 1.516], // Incoming strike!
  lock: [17.488, 1.536], // Hold that lock!
  break: [19.558, 1.726], // Break their lock!
  strike: [21.878, 1.506], // Missile away!
  ahead: [23.878, 1.376], // Direct hit!
  behind: [25.808, 1.706], // Our shields are down!
  victory: [28.098, 1.836], // Sector secure.
  defeat: [30.418, 1.796], // All units, fall back!
};
const sounds = {
  rifle: [0.246, 0.73, 0.31],
  rotary: [1.821, 1.18, 0.254],
  turret: [3.58, 1.09, 0.56],
  rocket: [5.808, 1.04, 0.51],
  bay: [8.133, 1.19, 0.33],
  hydraulics: [10.696, 1.19, 0.34],
  lift: [12.51, 2.23, 0.72],
  shell: [14.765, 2.32, 0.45],
  wreck: [18.347, 2.69, 0.59],
  detonation: [22.006, 4.59, 0.92],
};
const attack = ['rifle', 'rocket', 'rotary', 'shell', 'rocket', 'shell', 'turret'];

export class Samples {
  constructor(bus) {
    this.bus = bus;
    this.tracks = {};
    this.calls = {};
    this.active = new Set();
    this.lastOrder = 0;
  }
  load() {
    if (location.protocol === 'file:' && !globalThis.RIFT_FILES) return;
    for (const name of ['radio', 'arsenal']) {
      if (this.tracks[name] !== undefined) continue;
      this.tracks[name] = null;
      fetch(file(name + '.mp3'))
        .then((response) => {
          if (!response.ok) throw new Error('Audio unavailable');
          return response.arrayBuffer();
        })
        .then((data) => this.bus.ctx.decodeAudioData(data))
        .then((buffer) => {
          this.tracks[name] = buffer;
        })
        .catch(() => {
          /* Synthesized cues cover unavailable sample files. */
        });
    }
  }
  cut() {
    if (this.voice) {
      const { node, level } = this.voice;
      const now = this.bus.ctx.currentTime;
      level.gain.setTargetAtTime(0, now, 0.009);
      node.stop(now + 0.046);
      this.voice = null;
      this.levels(false);
    }
  }
  levels(duck) {
    const b = this.bus;
    const t = b.ctx.currentTime;
    const music = b.battle && b.settings.sound && b.settings.music && !b.hidden;
    b.score.gain.setTargetAtTime(music ? (duck ? 0.214 : 0.47) : 0, t, duck ? 0.046 : 0.16);
    b.effects.gain.setTargetAtTime(b.settings.fx ? (duck ? 0.405 : 0.64) : 0, t, duck ? 0.047 : 0.128);
  }
  reset() {
    this.cut();
    for (const node of this.active) node.stop();
    this.active.clear();
    this.calls = {};
    this.lastOrder = 0;
  }
  say(key, priority = 1, repeat = 3, delay = 0) {
    const b = this.bus,
      c = b.ctx,
      buffer = this.tracks.radio;
    if (
      !buffer ||
      !b.settings.radio ||
      !b.settings.sound ||
      b.hidden ||
      c.state !== 'running' ||
      !signals[key]
    )
      return false;
    const now = c.currentTime;
    if (now < (this.calls[key] || 0)) return false;
    if (this.voice) {
      if (priority <= this.voice.priority || (this.voice.end < now + 0.077 && priority < 2)) return false;
      this.cut();
    }
    if (priority === 0 && now < this.lastOrder) return false;
    const [start, length] = signals[key];
    const node = c.createBufferSource(),
      level = c.createGain();
    node.buffer = buffer;
    node.connect(level);
    level.connect(b.out);
    const begin = now + delay;
    level.gain.value = 0.845;
    this.levels(true);
    this.voice = { node, level, priority, end: begin + length };
    this.calls[key] = begin + length + repeat;
    this.lastOrder = begin + length + 3.75;
    node.onended = () => {
      node.disconnect();
      level.disconnect();
      if (this.voice?.node === node) {
        this.voice = null;
        this.levels(false);
      }
    };
    node.start(begin, start, length);
    return true;
  }
  effect(kind, event) {
    const b = this.bus,
      c = b.ctx;
    if (!this.tracks.arsenal) return false;
    let name,
      rate = 1,
      scale = 1;
    switch (kind) {
      case 'go':
        name = 'hydraulics';
        break;
      case 'deploy':
        name = event.unit.type >= 2 ? 'bay' : 'hydraulics';
        rate = 1.44;
        scale = 0.78;
        break;
      case 'destroy':
        name = 'wreck';
        rate = event.unit.type < 2 ? 1.48 : 1.13;
        scale = event.unit.type < 2 ? 0.392 : 0.83;
        break;
      case 'fire':
        if (this.active.size >= 10) return true;
        name = attack[event.type];
        rate = [1.29, 1.17, 1.48, 1.12, 1.49, 0.934, 1.2][event.type];
        rate *= 0.957 + 0.089 * Math.random();
        scale = event.team === 1 ? 0.84 : 1;
        break;
      case 'power':
        if (event.kind !== 0) return false;
        name = 'wreck';
        break;
      case 'launch':
        name = 'lift';
        break;
      case 'impact':
        name = 'detonation';
        break;
      default:
        return false;
    }
    const cue = sounds[name];
    if (!cue) return false;
    const node = c.createBufferSource(),
      level = c.createGain();
    node.buffer = this.tracks.arsenal;
    level.gain.value = cue[2] * scale;
    node.playbackRate.value = rate;
    node.connect(level);
    level.connect(b.effects);
    this.active.add(node);
    node.onended = () => {
      this.active.delete(node);
      node.disconnect();
      level.disconnect();
    };
    node.start(c.currentTime, cue[0], cue[1]);
    return true;
  }
}
