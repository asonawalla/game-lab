import { paint, PI } from './geometry.mjs';

export const rubber = paint('21202a', 0.03),
  tread = paint('3f4048', 0.26),
  tyre = paint('353942', 0.08),
  shadow = paint('131721', 0.01),
  rivets = paint('bcc5cb', 0.75),
  glass = paint('142c3e', 0.74),
  bone = paint('e6ddc2', 0.22),
  lamp = paint('fff1b2', 0.1, 0.9),
  yellow = paint('ffa10a', 0.26),
  shell = paint('776953', 0.5),
  black = paint('242738', 0.32),
  dark = paint('393e4a', 0.42),
  iron = paint('5c626b', 0.56),
  silver = paint('a3acb3', 0.64),
  orange = paint('fc4604', 0.3, 0.38),
  light = paint('fcab30', 0.14, 0.74),
  vein = paint('37ff9f', 0.23, 0.85),
  visor = paint('ff9a08', 0.57, 0.38),
  green = paint('07ae5e', 0.17),
  gold = paint('e6af50', 0.8),
  neutral = paint('aaa38e', 0.19),
  white = paint('e4e9ec', 0.16),
  cold = paint('9dc6d9', 0.36),
  sand = paint('a79474', 0.23),
  fabric = paint('76654e', 0.04),
  strap = paint('443731', 0.012);
const faction = [
  ['164ce7', '203f9c', '428bff', 'd5ceb2', 'a99d7c', '81fbff', '38c5ff', 'aa8c57', '224366', 'ffbb25'],
  ['ed2719', '8d1318', 'ff5838', '79777e', '57535d', 'fff7a0', 'ff6a11', '423f49', '632424', 'e8dad1'],
].map(([color, deep, bright, armor, edge, hot, light, tan, cloth, mark], id) => ({
  id,
  blue: !id,
  main: paint(color, 0.26),
  deep: paint(deep, 0.15),
  bright: paint(bright, 0.2),
  plate: paint(armor, 0.29),
  edge: paint(edge, 0.2),
  hot: paint(hot, 0.19, 0.9),
  light: paint(light, 0.33, 0.5),
  tan: paint(tan, 0.21),
  cloth: paint(cloth, 0.025),
  mark: paint(mark, 0.26),
}));
export const colors = (team) => faction[team];
export function grill(m, x, y, z, l, w, n = 5, mat = iron) {
  m.box(shadow, x, y, z, l, w, 0.009, 0.012);
  for (let i = 1; i <= n; i++)
    m.box(mat, x + l * (i / (n + 1) - 0.5), y, z + 0.005, (l * 0.5) / (n + 1), w * 0.92, 0.01);
}
export function fan(m, x, y, z, r, n = 8) {
  m.cyl(shadow, x, y, z, r, 0.02, 16);
  m.ring(silver, x, y, z + 0.012, r, r * 0.89, 0.012);
  for (let i = 0; i < n; i++)
    m.joint(x, y, z + 0.012, (Math.PI * 2 * i) / n).box(iron, r * 0.47, 0, 0, 0.8 * r, 0.26 * r, 0.008, 0);
  m.cyl(dark, x, y, z + 0.015, 0.28 * r, 0.018, 8);
  m.cyl(silver, x, y, z + 0.025, 0.12 * r, 0.015, 8);
}
export function pipe(m, a, b, r = 0.02, mat = dark) {
  m.tube(mat, a, b, r, r, 10);
  const mid = (t) => a.map((x, i) => x + (b[i] - x) * t);
  for (const i of [0.04, 0.82]) m.tube(silver, mid(i), mid(i + 0.12), r * 1.24, r * 1.24, 10);
}
export function rod(m, x, y, z, h, a = 0, mat = orange) {
  m.cyl(iron, x, y, z + 0.021, 0.019, 0.052, 7);
  const b = [x - h * a, y, z + h];
  m.tube(black, [x, y, z], b, 0.008, 0.003, 5);
  m.cyl(mat, b[0], b[1], b[2], 0.008, 0.018, 6);
}
export function shine(m, a, b, r = 0.01, mat = lamp) {
  m.tube(dark, a, b, r * 1.52);
  m.tube(
    mat,
    a.map((e, i) => e + (i === 2 ? 0.007 : 0)),
    b.map((e, i) => e + (i === 2 ? 0.007 : 0)),
    r,
  );
}
export function stripes(m, x, y, z, l, w, n, mat = yellow) {
  m.box(black, x, y, z, l, w, 0.003);
  const p = l / n;
  for (let i = 0; i < n; i++) {
    const a = x - l * 0.5 + i * p;
    m.poly(mat, [
      [a, y + w / 2, z + 0.002],
      [a + 0.5 * p, y + w / 2, z + 0.002],
      [a + p, y - w / 2, z + 0.002],
      [a + 0.5 * p, y - w / 2, z + 0.002],
    ]);
  }
}
