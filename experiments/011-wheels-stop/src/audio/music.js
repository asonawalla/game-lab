// Quiet music for the menu and for the pages after a flight. A slow walk through four chords with a few felt-piano notes on top, never the same twice and never
// asking for attention. Nothing plays while flying: the air has that job.
const D = 293.66;                                     // both instruments were recorded on D
const semis = (n) => Math.pow(2, n / 12);

// Chords as semitones from D: bass, then two inner voices for the pad. scale = notes the piano may use over it.
const CHORDS = [
  { pad: [-12, 2, 7], scale: [0, 2, 7, 9, 14, 16] },      // D add 9
  { pad: [-15, 4, 9], scale: [-3, 2, 4, 9, 11, 16] },     // Bm 11
  { pad: [-7, 4, 11], scale: [2, 4, 7, 11, 14, 16] },     // G maj 9
  { pad: [-5, 2, 9], scale: [-3, 2, 4, 7, 9, 14] },       // A sus
  { pad: [-10, 5, 9], scale: [2, 5, 9, 12, 14] },         // Em 7, now and then
];
const NEXT = [[2, 1, 4], [2, 4, 0], [3, 0, 1], [0, 1, 2], [3, 2, 2]];
// menu: unhurried. landing: thinner. crash: almost nothing.
const MOODS = {
  menu:    { chord: 7.4, note: [1.1, 3.4], pad: 0.16, keys: 0.15, up: 0, rest: 0.2 },
  landing: { chord: 8.4, note: [1.8, 4.8], pad: 0.12, keys: 0.12, up: 0, rest: 0.3 },
  crash:   { chord: 9.5, note: [4, 9], pad: 0.08, keys: 0.07, up: -12, rest: 0.45 },
};

export function createMusic(ctx, dest, get, count, random = Math.random) {
  const input = ctx.createGain(), pans = [-0.45, 0, 0.45].map((p) => { const n = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (n.pan) n.pan.value = p; n.connect(input); return n; });
  // One echo, dark and off the beat, so single notes have a room around them.
  const send = ctx.createGain(), delay = ctx.createDelay(1.5), back = ctx.createGain(), dark = ctx.createBiquadFilter();
  send.gain.value = 0.38; delay.delayTime.value = 0.61; back.gain.value = 0.36; dark.type = 'lowpass'; dark.frequency.value = 1500;
  input.connect(dest); input.connect(send); send.connect(delay); delay.connect(dark); dark.connect(dest); dark.connect(back); back.connect(delay);
  count.nodes += 8;
  let mood = null, chord = 0, nextChord = 0, nextNote = 0, last = 0, live = [];
  const pick = (a) => a[Math.floor(random() * a.length)];

  function note(name, rate, at, gain, pan, attack = 0) {
    const buffer = get(name); if (!buffer || live.length > 14) return;
    const n = ctx.createBufferSource(), g = ctx.createGain(); n.buffer = buffer; n.playbackRate.value = rate; g.gain.value = attack ? 0 : gain; if (attack) g.gain.setTargetAtTime(gain, at, attack);
    n.connect(g); g.connect(pans[pan]); count.live++; count.made++;
    const v = { n, g }; live.push(v);
    n.onended = () => { n.onended = null; count.live--; n.disconnect(); g.disconnect(); const i = live.indexOf(v); if (i >= 0) live.splice(i, 1); };
    n.start(at);
  }

  return {
    /** name = 'menu' | 'landing' | 'crash' | null. A null fades out what is ringing. */
    mood(name, delay_ = 0) {
      if (name === mood) return;
      const t = ctx.currentTime; mood = MOODS[name] ? name : null;
      if (!mood) { for (const v of live) { v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, 0.35); try { v.n.stop(t + 1.8); } catch { /* ended */ } } return; }
      nextChord = t + 0.1 + delay_; nextNote = nextChord + 2.5 + random() * 2; chord = 0;
    },
    get playing() { return mood; },
    /** Call often; looks a third of a second ahead. */
    tick() {
      if (!mood) return;
      const t = ctx.currentTime, m = MOODS[mood];
      if (nextChord < t - 2) { nextChord = t; nextNote = t + 1; } // the page slept; do not catch up
      if (t > nextChord - 0.3) {
        const c = CHORDS[chord], at = Math.max(t, nextChord);
        note('pad', semis(c.pad[0] + 12), at, m.pad, 1); note('pad', semis(c.pad[1]), at + 0.4, m.pad * 0.62, 0); note('pad', semis(c.pad[2]), at + 0.9, m.pad * 0.5, 2);
        nextChord = at + m.chord * (0.92 + random() * 0.2); m.now = chord; chord = pick(NEXT[chord]);
      }
      if (t > nextNote - 0.3) {
        const at = Math.max(t, nextNote), scale = CHORDS[m.now || 0].scale;
        if (random() > m.rest) {
          let s = pick(scale); if (s === last) s = pick(scale); last = s;
          note('keys', semis(s + m.up), at, m.keys * (0.6 + 0.4 * random()), Math.floor(random() * 3));
          if (random() < 0.3) note('keys', semis(pick(scale) + m.up), at + 0.31 + random() * 0.25, m.keys * 0.5, Math.floor(random() * 3)); // an afterthought
        }
        nextNote = at + m.note[0] + random() * (m.note[1] - m.note[0]);
      }
    },
    dispose() { for (const v of live) { try { v.n.stop(); } catch { /* ended */ } } input.disconnect(); dark.disconnect(); live = []; },
  };
}
