/** Deterministic PRNG (mulberry32). All sim randomness goes through one of these; never Math.random in src/sim. */
export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (lo, hi) => lo + (hi - lo) * next();
  next.gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(6.283185307179586 * next());
  next.pick = (arr) => arr[Math.floor(next() * arr.length)];
  return next;
}
/** Stable 32-bit string hash (FNV-1a), e.g. for the daily challenge seed. */
export function hashSeed(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
