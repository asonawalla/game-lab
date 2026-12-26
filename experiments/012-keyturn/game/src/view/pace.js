// Auto picture quality: chooses a step (0 is the sharpest) from how evenly frames arrive. It judges a couple of
// seconds at a time, because one hitch says nothing.
//   - Frames held to a steady 30 a second are either a cap (Low Power Mode) or work that just misses every second beat of
//     the screen. One step down tells them apart: if it brings nothing it is a cap, and the picture stays sharp from then on.
//   - A step down has to earn its place. When frames come no faster after it, the sharper picture returns.
//   - With room to spare for a while it steps back up. A step up that did not hold is tried again later and later.
const WINDOW = 90, SLOW = 23, FAST = 18.5, HELPED = 0.9;
export class Pace {
  constructor(steps) { this.max = steps - 1; this.reset(); }
  reset(step = 0) { this.step = step; this.last = 0; this.time = 0; this.tried = null; this.notBefore = 0; this.wait = 60; this.easy = 0; this.climb = 20; this.rose = -1e9; this.capped = false; this._open(); }
  _open(skip = 0) { this.skip = skip; this.n = this.sum = this.slow = this.held = 0; }
  // One frame at `now` (ms). True when the step changed.
  frame(now) {
    const ms = now - this.last; this.last = now;
    if (ms <= 0 || ms > 250) return false; // a hidden page, a pause, a single long hitch
    this.time += ms / 1000;
    if (this.skip > 0) { this.skip--; return false; }
    this.n++; this.sum += ms; if (ms > SLOW) this.slow++; if (ms > 30.5 && ms < 36.5) this.held++;
    if (this.n < WINDOW) return false;
    const mean = this.sum / this.n, slow = this.slow / this.n > 0.55, held = this.held / this.n > 0.85, was = this.step;
    this._open();
    if (this.tried !== null) {
      const helped = mean < this.tried * HELPED; this.tried = null;
      if (!helped) { this.step--; this.capped = held; this.notBefore = this.time + this.wait; this.wait *= 2; this._open(20); return true; }
    }
    if (mean < FAST) this.capped = false;
    if (slow && !(held && this.capped)) {
      this.easy = 0;
      if (this.time - this.rose < 15) { this.climb *= 2; this.rose = -1e9; }
      if (this.step < this.max && this.time >= this.notBefore) { this.step++; this.tried = mean; }
    } else if (mean < FAST || (held && this.capped)) {
      this.easy += mean * WINDOW / 1000;
      if (this.step > 0 && this.easy >= this.climb) { this.step--; this.easy = 0; this.rose = this.time; }
    } else this.easy = 0;
    if (this.step === was) return false;
    this._open(20); // the change itself costs a few frames
    return true;
  }
}
