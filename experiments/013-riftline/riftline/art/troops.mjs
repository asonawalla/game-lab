import { both, sin, cos, PI, TAU, max, sqrt, mix } from './geometry.mjs';
import {
  rubber,
  shadow,
  yellow,
  black,
  dark,
  iron,
  silver,
  orange,
  light,
  visor,
  strap,
  grill,
  rod,
} from './alloy.mjs';

function rifle(m, c) {
  const g = m.joint(0.005, 0.039, 0.088, 0, 0.018);
  g.box(rubber, -0.005, 0, -0.009, 0.077, 0.027, 0.029, 0.004);
  g.box(iron, 0.069, 0, 0, 0.107, 0.028, 0.034, 0.003, 0.002);
  g.box(c.edge, 0.06, 0, 0.013, 0.056, 0.032, 0.017, 0.005);
  g.box(black, 0.085, 0, 0.021, 0.094, 0.02, 0.012, 0.001);
  g.box(shadow, 0.052, 0, 0.031, 0.032, 0.014, 0.016, 0.003);
  g.box(c.light, 0.066, 0, 0.032, 0.006, 0.009, 0.011);
  g.joint(0.07, 0, -0.025, 0, -0.18).box(shadow, 0.005, 0, -0.009, 0.022, 0.018, 0.046);
  g.tube(shadow, [0.115, 0, 0.002], [0.197, 0, 0.002], 0.007);
  g.tube(iron, [0.157, 0, 0.002], [0.178, 0, 0.002], 0.01);
  g.tube(dark, [0.19, 0, 0.002], [0.213, 0, 0.002], 0.012);
}
function launcher(m, c) {
  const g = m.joint(0.004, 0.078, 0.168, 0, 0.112).size(1.26, 1.24, 1.24);
  g.tube(shadow, [-0.177, 0, 0], [0.177, 0, 0], 0.034, 0.033, 10);
  g.tube(iron, [-0.211, 0, 0], [-0.161, 0, 0], 0.055, 0.044, 10);
  g.tube(shadow, [-0.216, 0, 0], [-0.208, 0, 0], 0.044, 0.046, 10);
  g.tube(c.main, [-0.152, 0, 0], [0.026, 0, 0], 0.045, 0.044, 10);
  g.tube(yellow, [-0.114, 0, 0], [-0.064, 0, 0], 0.047, 0.047, 10);
  g.tube(black, [0.022, 0, 0], [0.091, 0, 0], 0.043, 0.045, 10);
  g.tube(c.plate, [0.079, 0, 0], [0.181, 0, 0], 0.048, 0.058, 10);
  g.tube(yellow, [0.105, 0, 0], [0.136, 0, 0], 0.055, 0.057, 10);
  g.tube(dark, [0.156, 0, 0], [0.184, 0, 0], 0.059, 0.059, 10);
  g.tube(orange, [0.183, 0, 0], [0.187, 0, 0], 0.041, 0.041, 10);
  g.tube(shadow, [0.187, 0, 0], [0.191, 0, 0], 0.034, 0.034, 10);
  g.box(shadow, 0.072, 0, -0.061, 0.077, 0.026, 0.052);
  g.box(iron, 0.041, -0.05, 0.007, 0.056, 0.033, 0.027, 0.002);
  g.box(c.light, 0.071, -0.05, 0.009, 0.007, 0.019, 0.012);
}
function leg(m, c, side, phase, walking, z) {
  const x = walking ? 0.102 * cos(phase) : side * -0.046,
    lift = walking ? 0.053 * max(0, sin(phase)) : 0;
  const foot = [x, 0.043 * side, lift + 0.029],
    hip = [0, side * 0.029, z];
  const dx = x,
    dy = foot[2] - hip[2],
    len = sqrt(dx * dx + dy * dy);
  const bend = sqrt(max(0.00009, 0.104 * 0.104 - (len * len) / 4)) / len;
  const knee = [dx / 2 - dy * bend, side * 0.038, (hip[2] + foot[2]) * 0.5 + dx * bend];
  m.tube(c.cloth, hip, knee, 0.038, 0.026, 9);
  m.tube(black, knee, foot, 0.025, 0.019);
  m.tube(c.edge, mix(knee, foot, 0.23), mix(knee, foot, 0.65), 0.03, 0.024);
  m.dome(dark, ...knee, 0.029, 0.029, 0.029, 8, 5);
  m.box(c.main, knee[0] + 0.015, knee[1], knee[2], 0.039, 0.049, 0.05, 0.012, 0.007);
  m.box(rubber, x + 0.012, foot[1], lift + 0.02, 0.068, 0.044, 0.037, 0.009, 0.005);
  m.box(dark, x + 0.034, foot[1], lift + 0.028, 0.035, 0.042, 0.021, 0.006);
}
function soldier(m, c, phase, heavy) {
  const walking = phase >= 0;
  const t = walking ? TAU * phase : 0;
  const z = walking ? 0.185 + 0.012 * cos(t * 2) : 0.186;
  for (const side of both) leg(m, c, side, side === 1 ? t : t + PI, walking, z);
  const torso = m.joint(
    0,
    0,
    z,
    walking ? 0.098 * cos(t) : -0.065,
    walking ? -0.21 : -0.115,
    walking ? 0.079 * sin(t) : 0,
  );
  torso.box(c.cloth, 0, 0, 0.021, 0.075, 0.109, 0.072, 0.015);
  torso.box(rubber, 0, 0, 0.034, 0.079, 0.115, 0.024, 0.009);
  torso.box(c.plate, 0.045, 0, 0.033, 0.014, 0.043, 0.024, 0.002);
  torso.hull(c.main, 0, 0, [
    [0.04, 0.074, 0.1, 0.013],
    [0.074, 0.101, 0.151, 0.018],
    [0.131, 0.087, 0.154, 0.024],
  ]);
  torso.hull(c.plate, 0.012, 0, [
    [0.071, 0.092, 0.117, 0.015],
    [0.098, 0.099, 0.137, 0.017],
    [0.136, 0.078, 0.108, 0.013],
  ]);
  torso.box(c.main, 0.007, 0, 0.133, 0.07, 0.12, 0.022, 0.018);
  torso.cyl(black, 0, 0, 0.15, 0.048, 0.047, 10);
  // Load-bearing webbing, backpack, receiver, spare stores
  torso.box(c.deep, -0.064, 0, 0.081, 0.066, 0.108, 0.122, 0.023, 0.004);
  torso.box(c.plate, -0.083, 0, 0.082, 0.044, 0.084, 0.095, 0.01, 0.003);
  torso.box(black, -0.109, 0, 0.084, 0.013, 0.055, 0.06, 0.003);
  torso.box(c.light, -0.118, 0, 0.102, 0.006, 0.041, 0.012);
  for (const d of both) {
    torso.box(strap, -0.074, d * 0.029, 0.084, 0.065, 0.012, 0.107, 0.002);
    torso.box(c.tan, 0.004, d * 0.062, 0.036, 0.048, 0.031, 0.049, 0.008);
    torso.box(c.edge, 0.041, d * 0.029, 0.074, 0.029, 0.029, 0.052, 0.003);
    if (heavy) torso.cyl(c.main, -0.098, d * 0.034, 0.103, 0.025, 0.129, 8, 0.006);
    const start = [0.0, d * 0.072, 0.1];
    const end = d > 0 ? [0.049, 0.058, 0.054] : [0.103, 0.019, 0.076];
    const elbow = d > 0 ? [0.004, 0.119, 0.034] : [0.048, -0.103, 0.041];
    torso.tube(c.cloth, start, elbow, 0.041, 0.026);
    torso.tube(c.plate, elbow, end, 0.025, 0.019);
    torso.dome(c.main, ...start, 0.045, 0.044, 0.048, 8, 6);
    torso.box(c.mark, 0.006, d * 0.076, 0.134, 0.016, 0.049, 0.018, 0.003);
    torso.dome(rubber, ...end, 0.027, 0.023, 0.023, 8, 4);
  }
  const head = torso.joint(0.015, -0.007, 0.187, 0.073, 0.092);
  head.box(dark, 0, 0, -0.018, 0.078, 0.08, 0.061, 0.024);
  head.dome(c.main, -0.005, 0, 0.01, 0.057, 0.058, 0.058, 12, 7);
  head.box(shadow, 0.034, 0, 0.002, 0.049, 0.101, 0.048, 0.019, 0.005);
  head.box(c.blue ? visor : orange, 0.045, 0, 0.011, 0.042, 0.094, 0.03, 0.018, 0.003);
  head.box(dark, 0.044, 0, -0.023, 0.048, 0.066, 0.036, 0.013, 0.002);
  head.box(c.bright, 0.024, 0, 0.036, 0.087, 0.108, 0.016, 0.018, 0.004);
  head.box(c.mark, -0.011, 0, 0.066, 0.039, 0.014, 0.006);
  for (const d of both) head.box(iron, -0.012, d * 0.054, -0.004, 0.041, 0.018, 0.045, 0.006);
  if (heavy) launcher(torso, c);
  else rifle(torso, c);
}
export const infantry = (m, c, p = -1) => soldier(m, c, p, false);
export const rocket = (m, c, p = -1) => soldier(m, c, p, true);

function strut(m, c, a, b, r) {
  m.tube(iron, a, b, r, r * 0.81, 8);
  m.tube(black, a, mix(a, b, 0.29), r * 1.24, r * 1.17);
  m.tube(silver, mix(a, b, 0.43), mix(a, b, 0.78), r * 1.08, r * 0.92);
  m.tube(c.main, mix(a, b, 0.78), b, r * 1.04, r * 1.12);
}
export function atlas(m, c, phase = -1) {
  const step = phase >= 0,
    t = phase * TAU;
  const h = step ? 0.329 + 0.021 * cos(t * 2) : 0.334;
  for (const s of both) {
    const f = step ? 0.142 * cos(t) * s : -0.054 * s,
      z = step ? 0.099 * max(0, s * sin(t)) : 0;
    const hip = [-0.04, s * 0.1, h],
      k = [0.052 + f * 0.62, s * 0.148, 0.224 + z * 0.86],
      a = [f - 0.044, s * 0.164, 0.092 + z];
    // Inverse-knee powered exoskeleton with mirrored hydraulic rams.
    const foot = m.joint(f, s * 0.161, z, s * 0.14);
    foot.box(black, 0, 0, 0.032, 0.259, 0.16, 0.069, 0.032, 0.01);
    foot.hull(c.edge, 0, 0, [
      [0.041, 0.25, 0.168, 0.038],
      [0.112, 0.127, 0.158, 0.022, -0.043],
    ]);
    for (const d of both) foot.box(c.plate, 0.077, d * 0.048, 0.061, 0.137, 0.068, 0.076, 0.024, 0.01);
    strut(m, c, hip, k, 0.059);
    strut(m, c, k, a, 0.062);
    strut(m, c, [k[0] - 0.075, s * 0.205, k[2]], [a[0] - 0.056, s * 0.205, a[2]], 0.019);
    m.tube(black, [k[0], s * 0.06, k[2]], [k[0], s * 0.236, k[2]], 0.064, 0.072, 10);
    m.tube(c.plate, [k[0], s * 0.212, k[2]], [k[0], s * 0.24, k[2]], 0.051);
    m.box(c.main, k[0] + 0.059, s * 0.15, k[2], 0.116, 0.155, 0.153, 0.025, 0.023);
    m.box(c.mark, k[0] + 0.111, s * 0.15, k[2] + 0.017, 0.018, 0.132, 0.026, 0.003);
  }
  m.box(dark, -0.039, 0, h, 0.209, 0.325, 0.115, 0.04, 0.026);
  m.cyl(iron, -0.022, 0, h + 0.05, 0.112, 0.104, 10);
  const b = m.joint(-0.015, 0, h + 0.073, step ? 0.085 * sin(t) : 0, -0.06, step ? 0.052 * cos(t) : 0);
  b.hull(dark, 0, 0, [
    [0, 0.224, 0.259, 0.044],
    [0.219, 0.331, 0.392, 0.07],
    [0.297, 0.338, 0.295, 0.064],
  ]);
  b.hull(c.main, 0.044, 0, [
    [0.046, 0.25, 0.29, 0.052],
    [0.16, 0.35, 0.361, 0.066],
    [0.295, 0.193, 0.24, 0.042],
  ]);
  b.box(c.plate, 0.152, 0, 0.159, 0.095, 0.323, 0.121, 0.028, 0.018);
  b.box(c.deep, 0.192, 0, 0.164, 0.058, 0.226, 0.102, 0.026, 0.008);
  b.box(black, 0.211, 0, 0.186, 0.053, 0.159, 0.062, 0.01);
  b.box(visor, 0.239, 0, 0.191, 0.015, 0.129, 0.033, 0.004);
  b.box(c.main, 0.126, 0, 0.257, 0.174, 0.241, 0.075, 0.029, 0.012);
  b.box(c.mark, 0.131, 0.052, 0.297, 0.14, 0.031, 0.005);
  b.box(c.mark, 0.131, 0.006, 0.297, 0.14, 0.013, 0.005);
  b.box(black, -0.179, 0, 0.161, 0.127, 0.366, 0.25, 0.038, 0.026);
  b.box(c.deep, -0.214, 0, 0.237, 0.104, 0.303, 0.186, 0.038, 0.013);
  grill(b, -0.22, 0, 0.335, 0.075, 0.205, 5, silver);
  for (const d of both) {
    const a = b.joint(0, d * 0.276, 0.2, 0, d * 0.05);
    a.tube(black, [0, -d * 0.14, 0.02], [0, d * 0.036, 0.02], 0.105);
    a.box(c.plate, -0.029, 0, 0.062, 0.299, 0.222, 0.19, 0.049, 0.019);
    a.box(c.main, -0.055, 0, 0.147, 0.232, 0.223, 0.056, 0.032, 0.013);
    a.box(c.mark, -0.078, 0, 0.175, 0.043, 0.201, 0.008);
    a.box(iron, -0.056, d * 0.104, 0.063, 0.155, 0.031, 0.122, 0.026);
    a.box(c.deep, -0.028, d * 0.12, 0.078, 0.107, 0.026, 0.048, 0.011);
    a.box(c.hot, 0.09, 0, 0.095, 0.084, 0.1, 0.028, 0.009);
    a.box(dark, 0.021, d * 0.018, -0.078, 0.137, 0.143, 0.186, 0.035, 0.02);
    const arm = a.joint(0.05, 0, -0.141, 0, 0.12);
    arm.box(c.main, 0.076, 0, 0, 0.32, 0.176, 0.141, 0.032, 0.017);
    arm.box(iron, 0.21, 0, 0, 0.076, 0.138, 0.114, 0.013);
    for (const side of both) {
      arm.tube(black, [0.21, 0.041 * side, 0], [0.38, 0.041 * side, 0], 0.036);
      arm.tube(silver, [0.31, 0.041 * side, 0], [0.362, 0.041 * side, 0], 0.038, 0.035);
      arm.tube(dark, [0.37, 0.041 * side, 0], [0.427, 0.041 * side, 0], 0.044);
      arm.tube(orange, [0.422, 0.041 * side, 0], [0.431, 0.041 * side, 0], 0.025);
    }
    b.cyl(iron, -0.154, d * 0.159, 0.264, 0.039, 0.229, 8);
    b.cyl(shadow, -0.154, d * 0.159, 0.38, 0.024, 0.005, 8);
    if (d < 0) rod(b, -0.166, d * 0.073, 0.313, 0.197, 0.08);
  }
  const mount = b.joint(-0.026, 0.204, 0.408, 0, 0.194);
  mount.box(dark, 0, 0, 0, 0.262, 0.234, 0.142, 0.022, 0.014);
  mount.box(c.main, -0.022, 0, 0.041, 0.2, 0.247, 0.088, 0.029, 0.012);
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j += 2) {
      const y = i * 0.066,
        z = j * 0.033;
      mount.tube(shadow, [0.112, y, z], [0.145, y, z], 0.03);
      mount.tube(c.mark, [0.145, y, z], [0.162, y, z], 0.018, 0.004);
    }
}
