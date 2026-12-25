// How much picture the machine can afford: presets, a first guess, and a governor that trades resolution for frame rate.
import { clamp } from '../shared/math.js';
import { handheld } from './phone.js';

/** dpr = highest device pixel ratio worth drawing; pixels = highest number of pixels in the picture, whatever the monitor. */
export const PRESETS = Object.freeze({
  low:    Object.freeze({ dpr: 1.0, pixels: 1.45e6 }),
  medium: Object.freeze({ dpr: 1.25, pixels: 1.7e6 }),
  high:   Object.freeze({ dpr: 1.5, pixels: 4.2e6 }),
  ultra:  Object.freeze({ dpr: 2.0, pixels: 8.9e6 }),
});
/**
 * The same in the hand: an OLED with 430 to 460 dots to the inch, half as far from the eye as a monitor, and a whole screen of half a million CSS px. There the lettering
 * needs the finer ratio, and it still comes to fewer pixels than a laptop has: 951 x 620 on High are 2.4 million. Nobody sees more than that, but the phone gets warm.
 */
export const IN_HAND = Object.freeze({
  low:    Object.freeze({ dpr: 1.25, pixels: 1.2e6 }),
  medium: Object.freeze({ dpr: 1.6, pixels: 2.0e6 }),
  high:   Object.freeze({ dpr: 2.0, pixels: 3.2e6 }),
  ultra:  Object.freeze({ dpr: 2.5, pixels: 4.6e6 }),
});
export const HAND_MIN = 1;     // the floor in the hand: a digit of 13 CSS px keeps 13 dots
export const ORDER = Object.freeze(['low', 'medium', 'high', 'ultra']);
export const MIN_RATIO = 0.62; // below this the small HUD lettering falls apart...
const FLOOR_H = 1080;          // ...in a window this high. The letters grow with the window, so on a taller one the same letter survives fewer pixels

export const GOVERNOR = {
  levels: [1, 0.9, 0.8, 0.7, 0.6],
  step: 0.03,           // a level that changes the real pixel ratio by less than this is left out
  window: 0.6,          // s over which frames are judged
  slow: 1.08,           // mean frame longer than this many refresh intervals = too slow
  fine: 1.04,
  far: 1.5,             // from here on it is so slow that one level is not worth a try: go two
  slowWindows: 3,       // in a row before resolution drops
  climb: 4,             // s of good frames before trying a sharper level that has never failed
  waits: [45, 600, 1500], // s before trying one that has: longer after every failure, because every try is a second of stutter
  probation: 6,         // s in which a raise counts as failed when it gets slow again
  useless: 0.06,        // if the lowest level did not win this much, pixels are not the problem...
  compare: 12,          // ...as long as the frame time at full resolution was taken this many s ago: later it is another scene, and says nothing
  rest: [45, 135, 900], // s to leave it alone after finding that out
  steady: 0.08,         // spread of the frame times, as a part of their mean, below which they are the beat of a display and not of a labouring GPU
  long: 0.12, longRun: 5,  // s; a longer frame is a stall or a tab switch and says nothing. That many in a row are the machine.
  stuck: 3,             // s of being too slow with nothing left to try, after which the app picks a simpler preset between two runs
  relaxedFrom: 0.8,     // at and below this level 60 fps is good enough, however fast the monitor is
  saver: [1 / 30, 0.04], // s; the beat of a phone that saves its battery, and how close to it a mean has to be
  quicker: 0.9,         // of that beat: frames have to be this much shorter before anybody believes that the saving is over
};

/** Pixel ratio for a window of w x h CSS pixels. scale is the governor's level. hand = a phone or a tablet: finer, see IN_HAND. */
export function pixelRatio(preset, w, h, deviceRatio = 1, scale = 1, hand = false) {
  const list = hand ? IN_HAND : PRESETS, p = list[preset] || list.high, area = Math.max(1, w * h), device = deviceRatio > 0 && deviceRatio < 20 ? deviceRatio : 1;
  const top = Math.min(p.dpr, device, Math.sqrt(p.pixels / area)), floor = hand ? HAND_MIN : MIN_RATIO * Math.min(1, FLOOR_H / Math.max(1, h));
  return Math.max(Math.min(floor, top), top * scale);
}

/** The levels that make a visible difference in this window. A small preset on a big screen has reached the floor before the list ends. */
export function usefulLevels(preset, w, h, deviceRatio = 1, hand = false) {
  const out = []; let last = Infinity;
  for (const k of GOVERNOR.levels) { const r = pixelRatio(preset, w, h, deviceRatio, k, hand); if (r < last * (1 - GOVERNOR.step)) { out.push(k); last = r; } }
  return out;
}

/**
 * Feed it every frame; it answers true when `scale` changed. Only whole levels, so the drawing buffer is reallocated a handful of times
 * per session at most. It cannot oscillate: a level that failed is tried again later and later.
 *
 * Frame times come in whole refresh intervals: a GPU that needs 28 ms shows 33.3 whether it draws all pixels or 80 percent of them. So
 * "it did not help" is only known at the lowest level. The same visit answers what a steady 33 ms means: a slow GPU speeds up down there,
 * a 30 Hz display does not, and then its beat is accepted as the goal.
 *
 * In the hand (a phone, a tablet) two things are different. 60 pictures a second are good enough at any resolution, even where 120 are to be had: the lettering needs the
 * pixels more, and the battery thanks us. And a phone gets slower as it gets warm, over minutes: frames that are late now and then are no display of 30 Hz (a phone that saves
 * its battery is one, and keeps its beat), so the first step is a small one, and nobody sees it. That saving begins and ends in the middle of a flight, so there one look at the
 * lowest level is enough to believe a steady 30, also where 60 have been seen, and it is believed until faster frames come.
 */
export class Governor {
  constructor(hand = handheld()) { this.hand = hand; this.levels = GOVERNOR.levels; this.level = 0; this.run = { time: 0, worst: 0, rough: 0, cpu: 0 }; this.fresh(); this.reset(); this.startRun(); }
  get scale() { return this.levels[this.level]; }
  /** Frame interval the player should get at the present level. */
  get target() { return !this.hand && this.scale > GOVERNOR.relaxedFrom ? this.display : Math.max(this.display, 1 / 60); }
  get lowest() { return this.level >= this.levels.length - 1; }
  /** Nothing is known about the display yet. beat = the slowest interval it is believed to have; known = it has been seen to be faster than what we get; saving = that beat is the 30 Hz of a phone that saves its battery. */
  fresh() { this.display = 1 / 60; this.beat = 1 / 60; this.known = false; this.saving = false; }
  /** Start judging afresh (new scene, tab was away), without giving up what is already known. */
  settle() { this.sum = 0; this.sq = 0; this.n = 0; this.slow = 0; this.good = 0; this.cpu = 0; this.long = 0; this.longSum = 0; this.skip = 12; }
  reset() { this.level = 0; this.clock = 0; this.raised = -1; this.rest = 0; this.before = 0; this.beforeAt = -1e9; this.vain = 0; this.stuck = 0; this.forget(); this.settle(); }
  /** A new flight: from here on `run` adds up how it went. time = s judged, worst = lowest level used, rough = s of it too slow, cpu = s of script in it. */
  startRun() { const R = this.run; R.time = R.rough = R.cpu = 0; R.worst = this.level; }
  book(span, cpu, slow, mean) { const R = this.run; R.time += span; R.cpu += cpu * span / mean; if (slow) R.rough += span; if (this.level > R.worst) R.worst = this.level; }
  forget() { this.fails = GOVERNOR.levels.map(() => 0); this.failedAt = GOVERNOR.levels.map(() => 0); this.goodAt = -1; }
  /** The window or preset changed: other levels, other costs. Returns true when the scale changed with them. */
  fit(levels) {
    const was = this.scale; this.levels = levels.length ? levels : [1]; this.level = this.levels.length - 1; while (this.level > 0 && this.levels[this.level - 1] <= was) this.level--;
    this.forget(); this.raised = -1; this.settle(); return this.scale !== was;
  }

  frame(dt, cpuMs = 0) {
    const G = GOVERNOR;
    if (!(dt > 0)) return false;
    if (dt > G.long) {
      this.longSum += dt; this.cpu += cpuMs; if (++this.long < G.longRun) return false;
      const mean = this.longSum / this.long, cpu = this.cpu / this.long / 1000, span = this.longSum;
      this.settle(); this.skip = 0; this.clock += span; this.book(span, cpu, true, mean);
      if (this.rest > 0) { this.rest -= span; return false; }
      return this.tooSlow(mean, cpu, span, false, true);
    }
    if (this.long) { this.long = 0; this.longSum = 0; this.cpu = 0; this.sum = this.sq = 0; this.n = 0; }
    if (this.skip > 0) { this.skip -= dt > 0.05 ? 3 : 1; return false; }
    this.sum += dt; this.sq += dt * dt; this.n++; this.cpu += cpuMs;
    if (this.sum < G.window || this.n < 6) return false;
    const mean = this.sum / this.n, cpu = this.cpu / this.n / 1000, span = this.sum, steady = Math.sqrt(Math.max(0, this.sq / this.n - mean * mean)) < G.steady * mean;
    this.sum = 0; this.sq = 0; this.n = 0; this.cpu = 0; this.clock += span; this.book(span, cpu, mean > this.target * G.slow, mean);
    // The refresh interval is the fastest steady pace ever seen, forgotten slowly in case the window moved to another monitor.
    if (mean < this.display && !(this.saving && mean > this.beat * G.quicker)) { this.saving = false; this.display = Math.max(1 / 250, mean); if (mean < this.beat * 0.9) this.beat = Math.max(1 / 60, mean); } else this.display += (Math.min(this.beat, mean) - this.display) * 0.002;
    if (mean < 1 / 57) this.known = true;
    if (this.rest > 0) { this.rest -= span; if (mean <= this.target * G.slow) this.stuck = Math.max(0, this.stuck - span); return false; }
    if (this.raised >= 0 && (this.raised += span) > G.probation) { this.raised = -1; this.fails[this.level] = Math.max(0, this.fails[this.level] - 1); }

    if (mean > this.target * G.slow) { this.good = 0; return ++this.slow >= G.slowWindows && this.tooSlow(mean, cpu, span * G.slowWindows, steady, false); }
    this.slow = 0; this.stuck = Math.max(0, this.stuck - span);
    if (mean > this.target * G.fine) return false;
    this.good += span; return this.level > 0 && this.good >= G.climb && this.climb();
  }

  /** Some windows in a row, or a run of endless frames, missed the goal. */
  tooSlow(mean, cpu, span, steady, now) {
    const G = GOVERNOR; this.slow = 0; this.good = 0;
    if (cpu > mean * 0.72) { this.stuck += span; return false; }  // the processor is the bottleneck: fewer pixels would not help, a simpler preset might
    if (this.lowest) {
      const vain = this.level === 0 || (this.clock - this.beforeAt < G.compare && mean > this.before * (1 - G.useless));
      const saver = this.hand && Math.abs(mean / G.saver[0] - 1) < G.saver[1];
      if (vain && steady && (!this.known || saver)) { this.saving = saver; this.display = this.beat = mean; this.stuck = 0; this.raised = -1; this.forget(); return this.go(0); } // the display's own beat
      this.stuck += span; if (!vain || this.level === 0) return false;
      // Steady, but it has been faster before: perhaps the window is on another monitor now, or the laptop saves power. Ask again after a rest, with an open mind.
      if (steady) this.known = false; else this.stuck = Math.max(this.stuck, G.stuck + 0.1);
      this.rest = G.rest[Math.min(this.vain++, G.rest.length - 1)]; return this.go(0);
    }
    const at = this.level; this.fails[at]++; this.failedAt[at] = this.clock; this.raised = -1;
    if (at === 0) { this.before = mean; this.beforeAt = this.clock; }
    // As long as nobody has seen this display run faster, ask the lowest level at once: it tells a slow display from a slow GPU.
    let to = now || (!this.known && (steady || !this.hand)) ? this.levels.length - 1 : at + (mean > this.target * G.far ? 2 : 1); if (to > at + 1 && this.goodAt > at && this.goodAt < to) to = this.goodAt;
    return this.go(Math.min(to, this.levels.length - 1));
  }
  /** Up again: halfway to the nearest level that has failed, or to that one when its time has come. */
  climb() {
    const at = this.level; let bad = at - 1; while (bad > 0 && !this.fails[bad]) bad--;
    const n = this.fails[bad], to = n && bad < at - 1 ? (bad + at) >> 1 : bad;
    if (this.fails[to] && this.clock - this.failedAt[to] < GOVERNOR.waits[Math.min(this.fails[to], GOVERNOR.waits.length) - 1]) return false;
    this.goodAt = at; this.raised = 0; return this.go(to);
  }
  go(level) { const same = level === this.level; this.level = level; this.good = 0; this.slow = 0; this.skip = 8; return !same; }
}

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i;
/** Names that settle the question; anything else is measured. */
const KNOWN = [
  [SOFTWARE, 'low'],
  [/intel.*(hd|uhd) graphics|mali|adreno|powervr|videocore/i, 'medium'],
  [/apple m\d|geforce (gtx 1[0-9]|rtx)|nvidia rtx|radeon rx|radeon pro|intel.*arc/i, 'high'],
];

/** First guess from the driver's name. null = not known. */
export function presetFromName(name) { for (const [re, q] of KNOWN) if (re.test(name || '')) return q; return null; }

/**
 * From a measured fill rate, in millions of heavily shaded pixels per ms. In the hand the picture has a third of the pixels, and the clocks are still asleep when this is
 * asked: every iPhone calls itself "Apple GPU", and one of the last few years does 0.25 at least, half asleep. A wrong guess upwards costs one run: see AutoPreset.
 */
export function presetFromRate(r, hand = false) { return hand ? (r < 0.05 ? 'low' : r < 0.2 ? 'medium' : 'high') : r < 0.12 ? 'low' : r < 0.6 ? 'medium' : 'high'; }

/** Quick look at the graphics hardware, about 10-30 ms. Never throws. gl = the game's own WebGL2 context. */
export function probe(gl, hand = handheld()) {
  let name = '';
  try { const x = gl.getExtension('WEBGL_debug_renderer_info'); name = String((x && gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || ''); } catch { /* masked */ }
  const known = presetFromName(name); if (known) return { preset: known, name, rate: 0 };
  let rate = 0;
  try { rate = fillRate(gl); } catch { /* keep 0 */ }
  return { preset: rate > 0 ? presetFromRate(rate, hand) : 'medium', name, rate };
}

function fillRate(gl) {
  const S = 512, tex = gl.createTexture(), fb = gl.createFramebuffer(), px = new Uint8Array(4);
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const vs = sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }');
  const fs = sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; out vec4 o; void main(){ vec3 p = gl_FragCoord.xyx * 0.013; for (int i = 0; i < 48; i++) p = abs(fract(p * 1.37 + p.yzx * 0.31) - 0.5) + sin(p.zxy) * 0.1; o = vec4(p, 1.0); }');
  const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.viewport(0, 0, S, S); gl.useProgram(pr);
  const draw = (n) => { const t = performance.now(); for (let i = 0; i < n; i++) gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
  draw(1);                                                     // compiles, and wakes the clocks a little
  let n = 1, ms = draw(1); while (ms < 5 && n < 128) { n *= 4; ms = draw(n); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(tex); gl.deleteProgram(pr); gl.deleteShader(vs); gl.deleteShader(fs);
  return n * S * S / 1e6 / Math.max(0.05, ms);
}

const lower = (preset) => ORDER[clamp(ORDER.indexOf(preset) - 1, 0, 3)];

// What was learned about this machine, for the next visit. Kept apart from the career, and only believed for the same graphics card.
export const LEARNED = {
  key: 'wheels-stop.gpu', days: 30,      // after a month it may prove itself again: drivers change, and laptops get plugged in
  calm: 3,                               // easy runs in a row before Auto tries the next better preset...
  longer: 2, most: 5,                    // ...times this for every time that preset has failed, this often at most
  judge: 20,                             // s of picture a run must have had to say anything
  easy: { rough: 0.02, cpu: 0.45 },      // an easy run: never below full resolution, at most this share of it too slow, this much of a frame spent in scripts
  passed: { level: 1, rough: 0.1 },      // a try is a success up to this level and share
  top: 'high',                           // nobody asked for Ultra
};
const store = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export function rememberPreset(gpu, preset, now = Date.now(), storage = store(), more = null) { try { storage.setItem(LEARNED.key, JSON.stringify({ gpu, preset, at: now, ...more })); return true; } catch { return false; } }
function learned(gpu, now, storage) { try { const o = JSON.parse(storage.getItem(LEARNED.key)); return o && o.gpu === gpu && ORDER.includes(o.preset) && Math.abs(now - o.at) < LEARNED.days * 864e5 ? o : null; } catch { return null; } }

/**
 * The preset behind "Auto". It gets simpler after a run that was too slow, and after several easy ones it tries the next better one. A try that fails
 * is taken back, and the next one is a long way off: nobody shall notice this more than once.
 *
 *   const auto = new AutoPreset(gpuName, guess);  auto.preset      auto.ran(governor)   after a run      auto.next({climb}) -> true when auto.preset changed
 */
export class AutoPreset {
  constructor(gpu, guess, { storage = store(), now = () => Date.now() } = {}) {
    this.gpu = gpu; this.guess = guess; this.storage = storage; this.now = now; const o = learned(gpu, now(), storage);
    this.preset = o ? o.preset : guess; this.at = o ? o.at : now(); this.easy = o?.easy > 0 ? Math.floor(o.easy) : 0; this.from = null; this.slow = false; this.fails = {};
    for (const q of ORDER) { const n = o?.fails?.[q]; if (n > 0) this.fails[q] = Math.min(99, Math.floor(n)); }
  }
  get trying() { return this.from !== null; }
  /** Easy runs it takes before the preset above this one is tried. Infinity: there is none. */
  get patience() {
    const up = ORDER.indexOf(this.preset) + 1; if (up > ORDER.indexOf(LEARNED.top) || SOFTWARE.test(this.gpu)) return Infinity;
    return LEARNED.calm * LEARNED.longer ** Math.min(LEARNED.most, this.fails[ORDER[up]] || 0);
  }
  /** What the governor has seen of the last run. stuck: it was too slow and fewer pixels did not help. */
  ran({ run, stuck }) {
    const L = LEARNED, R = run; this.slow = this.slow || stuck > GOVERNOR.stuck;
    if (R.time < L.judge) return;
    const rough = R.rough / R.time;
    if (this.trying) { if (R.worst > L.passed.level || rough > L.passed.rough) this.slow = true; else { this.from = null; this.easy = 0; this.at = this.now(); this.keep(); } } // it stays
    else { this.easy = !this.slow && R.worst === 0 && rough <= L.easy.rough && R.cpu / R.time < L.easy.cpu ? this.easy + 1 : 0; this.keep(); }
    R.time = 0;
  }
  /** Between two runs. climb = this is a good moment for a better picture (something has to be built anyway). */
  next({ climb = true } = {}) {
    if (this.slow) {
      this.slow = false; this.easy = 0; if (this.preset === 'low') return false;
      this.fails[this.preset] = (this.fails[this.preset] || 0) + 1; this.preset = this.from || lower(this.preset); this.from = null; this.at = this.now(); this.keep(); return true;
    }
    if (!climb || this.trying || this.easy < this.patience) return false;
    this.easy = 0; this.keep(); this.from = this.preset; this.preset = ORDER[ORDER.indexOf(this.preset) + 1]; return true;   // not remembered before it has passed
  }
  keep() { rememberPreset(this.gpu, this.from || this.preset, this.at, this.storage, { easy: this.easy, fails: this.fails }); }
  /** The player picked Auto again: as if we had never met. */
  forget() { try { this.storage?.removeItem(LEARNED.key); } catch { /* not ours */ } this.preset = this.guess; this.at = this.now(); this.easy = 0; this.from = null; this.slow = false; this.fails = {}; }
}
