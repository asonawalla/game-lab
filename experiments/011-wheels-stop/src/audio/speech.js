// Plays the recorded lines. Decodes on demand, keeps what it decoded, and joins several clips into one transmission
// ("Discovery, Houston." + "On at the 180."). Decides nothing: comms.js is the director.
import { VOICE } from './voicebank.js';
import { LINES } from './lines.js';

const GAP = 0.05;                 // s between joined clips
const LEVEL = { key: 0.09, hiss: 0.02 }; // push-to-talk tones and carrier noise, against a voice at full scale
const TRIES = 3;                  // a telephone short of memory fails to decode now and then; only a clip that keeps failing is given up
const OPEN = { CAPCOM: 0.2, PLT: 0 }, CLOSE = { CAPCOM: 0.2, PLT: 0 };

/** Seconds of clip `id`; a reading-speed guess for a line nobody has recorded yet, so its caption still gets its turn. */
const clipSeconds = (id) => (VOICE[id] ? VOICE[id][0] / 1000 : 0.3 + 0.055 * (LINES[id]?.text.length || 0));
/** Length of a whole transmission, including the key clicks either side. */
export function speechSeconds(ids, who) { let t = OPEN[who] + CLOSE[who]; for (let i = 0; i < ids.length; i++) t += clipSeconds(ids[i]) + (i ? GAP : 0); return t; }
/** When the first clip of a transmission has finished. */
export const firstClipSeconds = (ids, who) => OPEN[who] + clipSeconds(ids[0]);

function bytes(b64) { const s = atob(b64), n = s.length, a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = s.charCodeAt(i); return a.buffer; }

/**
 * @param ctx   AudioContext
 * @param dest  voice bus
 * @param get   sample name -> AudioBuffer|null (radioOpen, radioClose, hiss)
 * @param cache what has been decoded, the longest unused first. Buffers belong to no context, so it survives the one it was made with
 */
export function createSpeech(ctx, dest, get, count, cache = new Map()) {   // id -> {buffer, lead} | Promise
  let limit = Infinity;            // bytes of decoded speech to keep
  let line = null, serial = 0;     // the transmission on the air: {gain, nodes[], left}
  const pending = new Set(), failed = new Map();

  const size = (e) => (e && e.buffer ? e.buffer.length * e.buffer.numberOfChannels * 4 : 0);
  function held() { let n = 0; for (const e of cache.values()) n += size(e); return n; }
  /** Forget what has not been said for the longest time. A clip on the air is safe: its source holds on to it. */
  function trim(keep) {
    if (limit === Infinity) return;
    let n = held(); for (const [id, e] of cache) { if (n <= limit) return; if (id !== keep && e.buffer) { n -= size(e); cache.delete(id); } }
  }

  function decode(id) {
    const have = cache.get(id); if (have) { if (limit !== Infinity && !have.then) { cache.delete(id); cache.set(id, have); } return have; }
    if (!VOICE[id]) return null;
    let here = false;                // some decoders answer before they return
    const p = new Promise((resolve) => {
      const ok = (buffer) => {
        here = true;
        // MP3 decoders disagree about encoder padding, so find where the sound really starts.
        const x = buffer.getChannelData(0); let i = 0; while (i < x.length && Math.abs(x[i]) < 0.012) i++;
        const e = { buffer, lead: i < x.length ? Math.max(0, i / buffer.sampleRate - 0.012) : 0 }; cache.set(id, e); trim(id); resolve(e);
      };
      const bad = () => { here = true; const n = (failed.get(id) || 0) + 1; failed.set(id, n); if (n < TRIES) cache.delete(id); else cache.set(id, { buffer: null, lead: 0 }); resolve(null); };
      try { const r = ctx.decodeAudioData(bytes(VOICE[id][2]), ok, bad); if (r && r.catch) r.catch(() => {}); } catch { bad(); }
    });
    if (!here) cache.set(id, p); pending.add(p); p.then(() => pending.delete(p)); return p;
  }

  function source(l, buffer, at, offset, dur, into = l.gain, loop = false) {
    const n = ctx.createBufferSource(); n.buffer = buffer; n.loop = loop; n.connect(into); count.live++; count.made++; l.left++;
    n.onended = () => { n.onended = null; count.live--; n.disconnect(); if (into !== l.gain) into.disconnect(); if (--l.left === 0) l.gain.disconnect(); };
    if (dur) n.start(at, offset, dur); else n.start(at, offset);
    l.nodes.push(n);
  }
  const quiet = (l, g) => { const k = ctx.createGain(); k.gain.value = g; k.connect(l.gain); return k; };

  function begin(items, who, t0) {
    const l = { gain: ctx.createGain(), nodes: [], left: 0 }; l.gain.connect(dest);
    let t = t0;
    if (who === 'CAPCOM' && get('radioOpen')) source(l, get('radioOpen'), t, 0, 0, quiet(l, LEVEL.key));
    t += OPEN[who];
    const from = t;
    for (const e of items) { if (!e || !e.buffer) continue; const d = Math.max(0.05, e.buffer.duration - e.lead); source(l, e.buffer, t, e.lead, d); t += Math.min(d, e.seconds) + GAP; }
    if (who === 'CAPCOM' && t > from) {
      if (get('hiss')) source(l, get('hiss'), from, Math.random(), t - from, quiet(l, LEVEL.hiss), true);
      if (get('radioClose')) source(l, get('radioClose'), t - GAP, 0, 0, quiet(l, LEVEL.key));
    }
    if (!l.left) l.gain.disconnect();
    return l;
  }

  return {
    /** Decode ahead of need. Returns a promise that settles either way. */
    prepare(id) { return Promise.resolve(decode(id)); },
    /** Keep at most this many bytes decoded; what falls out is decoded again when it is next said. */
    keep(bytes) { limit = bytes; trim(''); },
    get bytes() { return held(); },
    ready: (id) => { const e = cache.get(id); return !!e && !e.then; },
    play(ids, who) {
      this.stop(0.03);
      const mine = ++serial, got = ids.map(decode), asked = ctx.currentTime;
      const go = (list) => {
        if (mine !== serial) return;                            // something more important came along while decoding
        if (ctx.currentTime - asked > 0.6) return;              // too late to be true
        list.forEach((e, i) => { if (e) e.seconds = clipSeconds(ids[i]); });
        line = begin(list, who, ctx.currentTime + 0.012);
      };
      if (got.every((e) => !e || !e.then)) go(got); else Promise.all(got).then(go, () => {});
    },
    /** Resolves when nothing is being decoded (offline rendering waits for it). */
    settled: () => (pending.size ? Promise.all([...pending]).then(() => {}) : null),
    /** Quick fade, never a cut. */
    stop(fade = 0.045) {
      serial++;
      if (!line) return;
      const l = line, t = ctx.currentTime; line = null;
      l.gain.gain.setTargetAtTime(0, t, fade / 3);
      for (const n of l.nodes) { try { n.stop(t + fade * 1.6); } catch { /* not started or already done */ } }
    },
    dispose(all = true) { this.stop(0.01); if (all) cache.clear(); },
  };
}
