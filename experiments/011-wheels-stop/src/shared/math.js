export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, x) => clamp((x - a) / (b - a), 0, 1);
export const smoothstep = (a, b, x) => { const t = invLerp(a, b, x); return t * t * (3 - 2 * t); };
/** Frame-rate independent exponential approach. rate = 1/time-constant (1/s). */
export const damp = (cur, target, rate, dt) => target + (cur - target) * Math.exp(-rate * dt);
/** Wrap to (-PI, PI]. */
export const wrapPi = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a <= 0) a += 2 * Math.PI; return a - Math.PI; };
export const wrap2Pi = (a) => { a %= 2 * Math.PI; return a < 0 ? a + 2 * Math.PI : a; };
/** Move cur toward target by at most maxStep. */
export const approach = (cur, target, maxStep) => (cur < target ? Math.min(cur + maxStep, target) : Math.max(cur - maxStep, target));
