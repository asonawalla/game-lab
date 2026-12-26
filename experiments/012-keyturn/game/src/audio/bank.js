// Draws sounds ahead of need, a few milliseconds at a time, and hands out AudioBuffers.
// Works before any AudioContext exists, so the whole bank can be ready by the first tap.
import { SR, Tape, finish } from './dsp.js';

const seeds = new Map();
const seedOf = (name) => { if (!seeds.has(name)) { let h = 2166136261; for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619); seeds.set(name, (h >>> 8) % 65521); } return seeds.get(name); };

// Guns, clicks and cymbals need their top octave; everything else is stored at a lower rate to save memory.
const CRISP = { gun: 1, ui: 1, tick: 1, music: 1 };
// One take of a sound, drawn in steps: call run(until) until it returns the finished channels.
function job(name, spec, take) {
  const sr = spec.sr || (CRISP[spec.cat] ? SR : 32000);
  const tapes = Array.from({ length: spec.ch || 1 }, (_, ch) => { const t = new Tape(spec.len, { seed: seedOf(name) + take * 31, ch, sr }); spec.make(t, take); return t; });
  return { sr, run: (until) => tapes.every((t) => t.run(until)) && finish(tapes.map((t) => t.x), sr, spec.lv) };
}
export function draw(name, spec, take = 0) { const j = job(name, spec, take); return { sr: j.sr, chans: j.run() }; }

export class Bank {
  // specs: {name: {n, len, lv, make, ...}}; `order` lists names to draw first.
  constructor(specs, order = []) {
    this.specs = specs; this.takes = new Map(); this.last = new Map();
    this.todo = [...new Set([...order, ...Object.keys(specs)])].flatMap((k) => Array.from({ length: specs[k].n || 1 }, (_, i) => [k, i]));
    this.ready = new Promise((r) => (this._done = r)); this.timer = 0;
  }
  // Draw in slices of about `ms`, yielding between them so loading stays smooth.
  start(ms = 7, rest = 5) {
    if (this.timer) return;
    let cur = null;
    const step = () => {
      const until = performance.now() + ms;
      while (this.todo.length && performance.now() < until) {
        const [name, i] = this.todo[0];
        cur ||= this.takes.get(name)?.[i] ? null : job(name, this.specs[name], i);
        const chans = cur && cur.run(until);
        if (cur && !chans) continue;
        if (cur) this._keep(name, i, cur.sr, chans);
        cur = null; this.todo.shift();
      }
      if (this.todo.length) this.timer = setTimeout(step, rest); else { this.timer = -1; this._done(); }
    };
    this.timer = setTimeout(step, 0);
  }
  _keep(name, i, sr, chans) {
    const list = this.takes.get(name) || this.takes.set(name, []).get(name);
    const b = new AudioBuffer({ length: chans[0].length, numberOfChannels: chans.length, sampleRate: sr });
    chans.forEach((x, c) => b.copyToChannel(x, c));
    return (list[i] = b);
  }
  // A take of this sound, never the same one twice running. `must` draws it now if it is not ready yet.
  get(name, rnd = Math.random, must = false) {
    let list = this.takes.get(name);
    if (!list?.length) { if (!must || !this.specs[name]) return null; const { sr, chans } = draw(name, this.specs[name]); this._keep(name, 0, sr, chans); list = this.takes.get(name); }
    const have = list.filter(Boolean), prev = this.last.get(name);
    let b = have[Math.floor(rnd() * have.length)];
    if (b === prev && have.length > 1) b = have[(have.indexOf(b) + 1) % have.length];
    this.last.set(name, b); return b;
  }
}
