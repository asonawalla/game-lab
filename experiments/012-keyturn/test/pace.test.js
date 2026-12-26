import test from 'node:test';
import assert from 'node:assert/strict';
import { Pace } from '../game/src/view/pace.js';

// Runs `sec` seconds of frames; ms(step) is how long a frame takes at that step. Returns the steps it went through.
const run = (p, sec, ms) => { const seen = [p.step]; let t = p.last || 1000; const end = t + sec * 1000; for (let i = 0; t < end; i++) { t += ms(p.step, i); if (p.frame(t)) seen.push(p.step); } return seen; };
const jitter = (i, a) => a * Math.sin(i * 12.9898);

test('a steady 30 a second, as in Low Power Mode, costs one short look at a softer picture and no more', () => {
  const p = new Pace(4); assert.deepEqual(run(p, 300, () => 1000 / 30), [0, 1, 0]); assert.deepEqual(run(p, 60, (s, i) => 33.3 + jitter(i, 1.5)), [0]);
});
test('work that just misses the beat of the screen also arrives as a steady 30, and there a step down is worth it', () => {
  const p = new Pace(4), beat = 1000 / 60, seen = run(p, 120, (s) => Math.ceil([22, 14, 10, 8][s] / beat) * beat); assert.equal(seen[1], 1); assert.ok(seen.length <= 8, 'settles: ' + seen); assert.equal(p.step, 1);
});
test('a slow phone steps down as far as that helps, and stays there', () => {
  const p = new Pace(4), seen = run(p, 60, (s, i) => [44, 34, 27, 21][s] + jitter(i, 5)); assert.deepEqual(seen, [0, 1, 2, 3]);
});
test('when a softer picture brings nothing, the sharp one comes back and is left alone', () => {
  const p = new Pace(4), seen = run(p, 600, (s, i) => 41 + jitter(i, 6)); assert.ok(seen.length <= 9, 'a few tries in ten minutes: ' + seen); assert.ok(Math.max(...seen) === 1 && p.step === 0);
});
test('the picture sharpens again when there is room, one step at a time', () => {
  const p = new Pace(4); run(p, 40, (s, i) => [44, 34, 27, 21][s] + jitter(i, 5)); assert.equal(p.step, 3);
  assert.deepEqual(run(p, 90, () => 16.7), [3, 2, 1, 0]);
});
test('it does not swing back and forth on a phone that is only just too slow', () => {
  const p = new Pace(4), seen = run(p, 900, (s, i) => (s === 0 ? 30 : 16.7) + jitter(i, 0.5) + (s === 0 && i % 3 ? 9 : 0)); assert.ok(seen.length <= 13, `${seen.length} changes in 15 minutes`);
});
test('a hidden page and single hitches do not count', () => {
  const p = new Pace(4); assert.deepEqual(run(p, 120, (s, i) => (i % 50 === 0 ? 600 : i % 10 === 0 ? 60 : 16.7)), [0]);
});
