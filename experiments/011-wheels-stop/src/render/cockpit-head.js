// The commander's head on its springs. One source of truth for both passes: the flight deck camera and the world camera add the same
// offset, so the window frames move against the horizon the way they should. Body axes, metres and radians, relative to the nominal eye.
import { clamp } from '../shared/math.js';

const HEAD_TUNE = {
  freq: 1.9, zeta: 0.42,                 // Hz, damping ratio of neck and seat
  sink: 0.017, sinkMax: 0.045,           // m of slump per extra g
  nod: 0.0050,                           // rad per extra g, chin goes down
  lurch: 0.0042, lurchMax: 0.022,        // m forward per m/s2 of braking
  lean: 0.030,                           // m sideways per rad/s of roll rate
  jolt: 0.17, joltMax: 0.42,             // m/s of downward kick per m/s of sink at main gear touchdown
  noseJolt: 0.10,
  shakePos: 0.0022, shakeRot: 0.0030,    // at buffet 1
  reduced: 0.12,                         // what is left of all this with reduced motion
};
const T = HEAD_TUNE, num = (x, d = 0) => (Number.isFinite(x) ? x : d);

/** Live values, updated by cockpit.update(). x right, y up, z aft (m); pitch up, yaw right, roll right (rad). */
export const headOffset = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 };

export function createHead() {
  // spring states: position and speed for slump, lurch, lean
  const s = new Float64Array(6); let main = false, nose = false, lastVs = 0, clock = 0, lastT = NaN, motion = 1;
  const spring = (i, target, dt, f = T.freq) => { const w = 6.2832 * f; s[i + 1] += (w * w * (target - s[i]) - 2 * T.zeta * w * s[i + 1]) * dt; s[i] += s[i + 1] * dt; };
  function write(shake) {
    const h = headOffset, m = motion, c = clock;
    const a = Math.sin(c * 57.3) * 0.6 + Math.sin(c * 91.7 + 1.3) * 0.4, b = Math.sin(c * 71.1 + 0.7) * 0.6 + Math.sin(c * 113.9) * 0.4, d = Math.sin(c * 43.3 + 2.1);
    h.x = m * (s[4] + shake * T.shakePos * 0.7 * b); h.y = m * (s[0] + shake * T.shakePos * a); h.z = m * s[2];
    h.pitch = m * (s[0] / T.sink * T.nod + shake * T.shakeRot * 0.5 * a); h.yaw = m * shake * T.shakeRot * 0.35 * b; h.roll = m * shake * T.shakeRot * 0.5 * d;
  }
  return {
    setMotion(k) { motion = clamp(k, 0, 1); },
    get motion() { return motion; },
    reset() { s.fill(0); main = nose = false; lastVs = 0; lastT = NaN; write(0); },
    update(vs, dt) {
      const t = num(vs.t); if (t < lastT - 1e-6) this.reset(); // restarted
      const paused = t === lastT && dt > 0 && Number.isFinite(lastT); lastT = t; if (paused) dt = 0; dt = clamp(num(dt), 0, 0.1);
      if (vs.wowMain && !main) s[1] -= Math.min(T.joltMax, T.jolt * Math.max(0, -Math.min(lastVs, num(vs.vs)))); if (vs.wowNose && !nose) s[1] -= T.noseJolt * clamp(Math.abs(num(vs.q)) * 14, 0.4, 2.5);
      main = !!vs.wowMain; nose = !!vs.wowNose; lastVs = num(vs.vs);
      const g = clamp(num(vs.nz, 1) - Math.cos(num(vs.pitch)) * 0.98, -1.5, 3), down = clamp(-T.sink * g, -T.sinkMax, T.sinkMax * 0.6), fwd = clamp(num(vs.accelX) * T.lurch, -T.lurchMax, T.lurchMax), side = clamp(-num(vs.p) * T.lean, -0.02, 0.02);
      for (let left = dt; left > 1e-5; left -= 1 / 120) { const h = Math.min(left, 1 / 120); spring(0, down, h); spring(2, fwd, h, 1.3); spring(4, side, h, 1.2); }
      for (let i = 0; i < 6; i++) if (s[i] - s[i] !== 0) s[i] = 0;
      s[0] = clamp(s[0], -0.06, 0.05); s[2] = clamp(s[2], -0.05, 0.05); s[4] = clamp(s[4], -0.04, 0.04);
      clock = (clock + dt) % 1000; write(clamp(num(vs.buffet), 0, 1));
    },
  };
}
