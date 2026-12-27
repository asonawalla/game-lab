import { paint, around, random, TAU, sin, cos, max, min, tone } from './geometry.mjs';
const stone = [
  ['88442c', 'ba7142', 'd69a5a', 'e7af72', 'a65e32', '884931', 'c99961'],
  ['394960', '667487', '566f90', '899db1', 'b2c4d1', 'dfedff', 'eff4ff'],
  ['524641', '817060', '928168', 'b4aa81', '5b5b3a', '6b6948', '88914d'],
].map((row) => row.map((x) => paint(x, 0.035, 0, 2.3)));
function fracture(m, palette, rng, snow = 0) {
  const n = 6 + Math.floor(3 * rng()),
    phase = rng() * TAU;
  const shape = around(n, (a) => [cos(a) * (0.78 + rng() * 0.34), sin(a) * (0.84 + rng() * 0.26)], phase);
  const pts = (k, h, o) =>
    shape.map(([x, y]) => [x * k + rng() * 0.084 + o, y * k + rng() * 0.132, h + rng() * 0.104]);
  const scales = [pts(1, 0.0, 0), pts(0.92, 0.34, 0), pts(0.73, 0.75, -0.08), pts(0.58, 0.9, -0.13)];
  for (let j = 1; j < scales.length; j++) {
    const a = scales[j - 1],
      b = scales[j];
    for (let k = 0; k < n; k++) {
      const l = (k + 1) % n,
        u = rng() * 1.58 - 0.36;
      const hue =
        snow === 1 ? (j === 1 ? 1 : j === 2 ? 2 : 5) : j === 3 ? (snow === 2 ? 4 : 2) : j === 2 ? 1 : 0;
      const mat = palette[max(0, min(6, Math.round(hue + u)))];
      m.poly(tone(mat, 0.94 + 0.14 * rng()), [a[k], b[k], b[l]]);
      m.poly(tone(mat, 0.88 + 0.19 * rng()), [a[k], a[l], b[l]]);
    }
  }
  const lid = snow === 1 ? 6 : snow === 2 ? (4 + rng() * 2) | 0 : rng() < 0.7 ? 3 : 2;
  m.poly(palette[lid], scales[3]);
}
export function rock(m, type, seed) {
  const rnd = random(seed + 331872);
  const palette = stone[type];
  const angle = rnd() * TAU;
  fracture(m.joint(-0.084, 0.032, 0, angle).size(0.328, 0.285, 0.253 + 0.155 * rnd()), palette, rnd, type);
  fracture(
    m.joint(0.119, -0.072, 0, angle + 0.23).size(0.264, 0.228, 0.409 + 0.152 * rnd()),
    palette,
    rnd,
    type,
  );
  for (let i = 0; i < 25; i++) {
    const a = TAU * rnd(),
      r = 0.226 + rnd() * 0.184;
    const k = i < 4 ? 0.095 + 0.087 * rnd() : 0.009 + 0.061 * rnd();
    fracture(
      m
        .joint(cos(a) * r, sin(a) * r, 0.0, TAU * rnd())
        .size(k, k * (0.6 + rnd() * 0.66), k * (0.55 + 1.13 * rnd())),
      palette,
      rnd,
      type,
    );
  }
  for (let i = 0; i < 7 && type !== 1; i++) {
    const a = TAU * rnd(),
      t = m.joint(0.375 * cos(a), 0.375 * sin(a), 0.003, a);
    around(8, (r) => {
      const u = t.joint(0, 0, 0, r),
        p = 0.04 + rnd() * 0.103;
      u.poly(
        paint(type === 2 ? (rnd() > 0.55 ? '458435' : '819f21') : rnd() > 0.5 ? 'a4973d' : 'd5b749', 0.035),
        [
          [0, -0.017, 0],
          [0, 0.017, 0],
          [p * 0.51, 0.015, p * 0.67],
          [p, 0, p * (0.37 + rnd() * 0.53)],
        ],
      );
    });
  }
}
const facets = ['079641', '09e360', '2ac943', 'abff34', '00bc72', '36ff59', '94ff4d', 'ceff82'].map((c) =>
  paint(c, 0.54, 0.26),
);
export function geode(m, seed = 1) {
  const rng = random(789097 + seed);
  function cluster(u, h, r) {
    const v = u.joint(0, 0, 0, rng() * TAU, (rng() - 0.5) * 0.82, (rng() - 0.5) * 0.82);
    const foot = around(5, (a) => [cos(a) * r * 0.79, sin(a) * r * 0.79, 0.01]);
    const crown = around(5, (a) => [cos(a) * r, sin(a) * r, h * (0.62 + rng() * 0.17)]);
    for (let i = 0; i < 5; i++) {
      const j = (i + 1) % 5;
      v.poly(facets[(rng() * 5) | 0], [foot[i], foot[j], crown[j], crown[i]]);
      v.poly(facets[3 + ((rng() * 5) | 0)], [crown[i], crown[j], [r * 0.17, r * 0.21, h]]);
    }
  }
  cluster(m, 0.47, 0.089);
  for (let i = 0; i < 24; i++) {
    const a = i * 2.399,
      r = 0.098 + Math.sqrt(i / 24) * 0.336;
    const s = i < 6 ? 0.99 : 0.23 + 0.55 * rng();
    cluster(m.joint(cos(a) * r, sin(a) * r, 0.0, a), (0.18 + 0.24 * rng()) * s, (0.041 + 0.05 * rng()) * s);
  }
}
