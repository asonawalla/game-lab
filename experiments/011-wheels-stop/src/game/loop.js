// Time. Real time comes in ragged pieces (30 to 240 Hz, stalls, hidden tabs); the sim only ever sees whole steps of 1/120 s.
export const LOOP = {
  step: 1 / 120,
  maxFrame: 0.1,     // s of real time a single frame may stand for: after a stall the sim waits instead of leaping
  giveUp: 40,        // frames in a row that may fail before the app is told that something is really broken
  resume: 0.9,       // s in which time picks up speed again after a pause...
  resumeAfter: 8,    // ...if at least this much was flown since the last one. Otherwise tapping P would be a slow motion key:
  hold: 0.3,         // then everything stands still this long, and goes on at full speed
  holdShare: 0.06,   // ...but never longer than this part of what was flown since: however fast P is tapped, time goes on
  // A phone whose screen shows 120 pictures a second gets warm for nothing: see Halver.
  short: 0.0097,     // s between two callbacks below which the screen is one of those. 90 a second are left alone: half of that is too little
  count: 40, mostly: 16,   // callbacks that are looked at together, and how many of them have to be short
  late: 6,           // of them late ones after which every callback is needed again
  tries: 2, triesMost: 16, calm: 20,   // such windows in a row before it begins; twice as many each time it did not last, until it has lasted this many
};

/** Turns frame time into whole sim steps; what is left over is `alpha`, for drawing between the last two steps. */
export class Stepper {
  constructor(step = LOOP.step) { this.step = step; this.acc = 0; this.alpha = 0; }
  reset() { this.acc = 0; this.alpha = 0; }
  /** Calls fn() once per step. fn returns false to stop early (the run ended). Returns the number of steps taken. */
  advance(seconds, fn) {
    const h = this.step; let n = 0;
    this.acc += seconds > 0 ? Math.min(seconds, LOOP.maxFrame) : 0;          // also swallows NaN
    while (this.acc >= h - 1e-9) {
      this.acc -= h; n++;
      if (fn() === false) { this.acc = 0; break; }
    }
    if (this.acc < 0) this.acc = 0;
    this.alpha = Math.min(1, this.acc / h);
    return n;
  }
}

/** Coming back from a pause. step(dt) answers how much of a frame's time the sim may use. */
export class SoftStart {
  constructor() { this.reset(); }
  /** A new run: full speed, and its first pause may end softly. */
  reset() { this.ramp = 1; this.wait = 0; this.flown = LOOP.resumeAfter; }
  /** As a pause would leave it: for a page that comes up in the middle of a flight. */
  resume() { if (this.flown >= LOOP.resumeAfter) { this.ramp = 0; this.wait = 0; } else if (this.ramp >= 1) this.wait = Math.min(LOOP.hold, LOOP.holdShare * this.flown); this.flown = 0; }
  step(dt) {
    if (this.wait > 0) { const w = Math.min(this.wait, dt); this.wait = this.wait - w < 1e-9 ? 0 : this.wait - w; dt -= w; }
    if (this.ramp < 1) { this.ramp = Math.min(1, this.ramp + dt / LOOP.resume); if (this.ramp < 1) dt *= 0.12 + 0.88 * this.ramp * this.ramp; }
    this.flown += dt; return dt;
  }
}

/** Keys that throw something away have to be pressed twice. ask() is true for the second press of the same thing while the first still counts. */
export class Sure {
  constructor() { this.what = ''; this.left = 0; }
  ask(what, seconds) { if (this.what === what && this.left > 0) { this.clear(); return true; } this.what = what; this.left = seconds; return false; }
  step(dt) { if (this.left > 0) this.left -= dt; }
  clear() { this.what = ''; this.left = 0; }
}

/**
 * 60 pictures a second on a screen that asks for 120: every second callback is let go by. Which one is counted, not timed, because times that jitter would sometimes take
 * two in a row and sometimes none. next(seconds since the last callback) answers whether this one is for a picture.
 */
class Halver {
  constructor() { this.on = false; this.tries = LOOP.tries; this.reset(); }
  /** Nothing is known about the pace of the last moment: the page was away, or time went by hand. */
  reset() { this.n = this.short = this.good = 0; this.odd = false; }
  next(dt) {
    if (!(dt > 0) || dt > LOOP.maxFrame) { this.n = this.short = 0; return this.turn(); }
    this.n++; if (dt < LOOP.short) this.short++;
    if (this.on && this.n - this.short > LOOP.late) { this.on = false; this.tries = Math.min(LOOP.triesMost, this.tries * 2); this.reset(); }   // it saves power, or cannot keep up: half of that would be seen
    if (this.n >= LOOP.count) {
      this.good = this.on || this.short >= LOOP.mostly ? this.good + 1 : 0; this.n = this.short = 0;
      if (!this.on && this.good >= this.tries) { this.on = true; this.good = 0; } else if (this.on && this.good >= LOOP.calm) this.tries = LOOP.tries;
    }
    return this.turn();
  }
  turn() { this.odd = this.on && !this.odd; return !this.odd; }
}

/**
 * Drives frame(dt, render, raw) from requestAnimationFrame, or by hand: with manual(true) the clock only moves through advance(),
 * which runs the very same frame function at a virtual rate and draws only the last frame. Tests and screenshots use that. sixty(): is this a device on which 60 a second are enough?
 */
export function createLoop(frame, { onBroken = null, sixty = null, raf = globalThis.requestAnimationFrame?.bind(globalThis), caf = globalThis.cancelAnimationFrame?.bind(globalThis) } = {}) {
  const half = sixty ? new Halver() : null; let id = 0, last = -1, beat = -1, running = false, manual = false, fails = 0;
  function safe(dt, render, raw = dt) {
    try { frame(dt, render, raw); fails = 0; }
    catch (e) {
      // One bad frame is not worth a crash: say so once in the console and carry on. Only a run of them stops the show.
      if (fails === 0) console.error(e);
      if (++fails === LOOP.giveUp) { stop(); onBroken?.(e); }
    }
  }
  function tick(now) {
    if (!running || manual) return;
    id = raf(tick);
    if (half) { const go = sixty() ? half.next(beat < 0 ? 0 : (now - beat) / 1000) : true; beat = now; if (!go) return; }
    const dt = last < 0 ? 0 : (now - last) / 1000; last = now;
    safe(dt > 0 ? Math.min(dt, LOOP.maxFrame) : 0, true, dt); // after a stall nobody leaps; only the governor wants to know how long it really was
  }
  function start() { if (running) return; running = true; last = beat = -1; if (!manual) id = raf(tick); }
  function stop() { running = false; caf(id); }
  return {
    start, stop,
    get manual() { return manual; }, get halved() { return !!half?.on; },
    setManual(on) { on = !!on; if (on === manual) return; manual = on; caf(id); last = beat = -1; half?.reset(); if (!manual && running) id = raf(tick); },
    advance(seconds, { hz = 60, render = true } = {}) {
      const n = Math.max(1, Math.min(200000, Math.round(seconds * hz)));
      for (let i = 0; i < n; i++) safe(1 / hz, render && i === n - 1);
      return n;
    },
  };
}

/** Where the main thread's milliseconds go. lap(i) books the time since the last lap to section i. No allocation. */
export function createPerf(names) {
  const sum = new Float64Array(names.length), avg = new Float64Array(names.length), top = new Float64Array(names.length);
  let t = 0, from = 0, total = 0, frames = 0, avgTotal = 0, topTotal = 0, avgFrames = 0;
  return {
    begin() { t = from = performance.now(); },
    lap(i) { const n = performance.now(), d = n - t; sum[i] += d; if (d > top[i]) top[i] = d; t = n; },
    end() {
      const d = performance.now() - from; total += d; if (d > topTotal) topTotal = d;
      if (++frames >= 60) { for (let i = 0; i < sum.length; i++) { avg[i] = sum[i] / frames; sum[i] = 0; } avgTotal = total / frames; avgFrames = frames; total = 0; frames = 0; }
      return d;
    },
    reset() { sum.fill(0); avg.fill(0); top.fill(0); total = frames = avgTotal = topTotal = avgFrames = 0; },
    read() {
      const o = { frames: avgFrames || frames }, k = avgFrames ? 0 : 1 / Math.max(1, frames), r = (x) => Math.round(x * 1000) / 1000;
      names.forEach((n, i) => { o[n] = r(avgFrames ? avg[i] : sum[i] * k); });
      o.total = r(avgFrames ? avgTotal : total * k); o.worst = r(topTotal);
      return o;
    },
  };
}
