// Original low-poly modelling tools. Unit convention: 1 metre = one lane width.
// Vehicles face +X in bind pose, starboard is +Y and Z points up.
export const TAU = Math.PI * 2,
  PI = Math.PI;
export const { sin, cos, sqrt, pow, abs, min, max, atan2 } = Math;
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a) => scale(a, 1 / (sqrt(dot(a, a)) || 1));
export const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export function random(seed = 1) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
export function paint(hex, metal = 0.15, glow = 0, wear = 1) {
  const n = typeof hex === 'number' ? hex : parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, metal, glow, wear];
}
export function tone(c, k) {
  return [c[0] * k, c[1] * k, c[2] * k, ...c.slice(3)];
}
export const both = [-1, 1];
export const around = (n, fn, phase = 0) => Array.from({ length: n }, (_, i) => fn(phase + (TAU * i) / n, i));
const up = [0, 0, 1],
  ident = (p) => p;
function bevelPath(l, w, c) {
  const x = l / 2,
    y = w / 2;
  c = min(x * 0.98, y * 0.98, max(0, c));
  return c > 0
    ? [
        [-x + c, -y],
        [x - c, -y],
        [x, -y + c],
        [x, y - c],
        [x - c, y],
        [-x + c, y],
        [-x, y - c],
        [-x, -y + c],
      ]
    : [
        [-x, -y],
        [x, -y],
        [x, y],
        [-x, y],
      ];
}

export class Form {
  constructor(tris = [], transform = ident) {
    this.tris = tris;
    this.p = transform;
  }
  // Rig a child object. Pitch raises the nose. The transform is kept on the
  // group, so a turret or a gun barrel can move without reskinning the hull.
  joint(x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0) {
    const c = cos(yaw),
      s = sin(yaw),
      d = cos(pitch),
      t = sin(pitch),
      a = cos(roll),
      b = sin(roll);
    return new Form(this.tris, ([X, Y, Z]) => {
      const q = a * Y - b * Z,
        v = b * Y + a * Z,
        f = d * X - t * v;
      return this.p([c * f - s * q + x, s * f + c * q + y, t * X + d * v + z]);
    });
  }
  size(k, l = k, m = k) {
    return new Form(this.tris, ([x, y, z]) => this.p([x * k, y * l, z * m]));
  }
  poly(m, pts) {
    const p = pts.map(this.p);
    for (let i = 1; i + 1 < p.length; i++) this.tris.push([p[0], p[i], p[i + 1], m]);
  }
  skin(m, rings, cap = true) {
    if (cap) this.poly(m, rings[0]);
    for (let j = 1; j < rings.length; j++) {
      const a = rings[j - 1],
        b = rings[j];
      for (let i = 0; i < a.length; i++) {
        const k = (i + 1) % a.length;
        this.poly(m, [a[i], a[k], b[k], b[i]]);
      }
    }
    if (cap) this.poly(m, rings.at(-1));
  }
  // Horizontal slices [z, length, width, corner clip, offsetX, offsetY].
  hull(m, x, y, sections) {
    this.skin(
      m,
      sections.map(([z, l, w, c = 0, a = 0, b = 0]) =>
        bevelPath(l, w, max(0.000001, c)).map(([u, v]) => [x + u + a, y + v + b, z]),
      ),
    );
  }
  box(m, x, y, z, l, w, h, c = 0, chamfer = 0) {
    const a = z - h / 2,
      b = z + h / 2,
      d = min(chamfer, h * 0.48, w * 0.28, l * 0.28);
    if (d > 0) {
      this.hull(m, x, y, [
        [a, l - 2 * d, w - 2 * d, c * 0.7],
        [a + d, l, w, c],
        [b - d, l, w, c],
        [b, l - 2 * d, w - 2 * d, c * 0.7],
      ]);
    } else {
      const path = bevelPath(l, w, c);
      this.skin(
        m,
        [a, b].map((H) => path.map(([u, v]) => [x + u, y + v, H])),
      );
    }
  }
  // Extrude a convex XY section to two different heights.
  slab(m, foot, a, b) {
    this.skin(
      m,
      [a, b].map((h) => foot.map(([x, y]) => [x, y, h])),
    );
  }
  // Lathed profile [z,radius] along the local vertical.
  lathe(m, x, y, segments, n = 12, phi = 0, cap = true) {
    const radial = around(n, (a) => [cos(a), sin(a)], phi);
    this.skin(
      m,
      segments.map(([z, r]) => radial.map(([c, s]) => [x + r * c, y + r * s, z])),
      cap,
    );
  }
  cyl(m, x, y, z, r, h, n = 12, c = 0, top = r, phi = 0) {
    const a = z - h * 0.5,
      b = z + h * 0.5,
      t = min(h * 0.45, r * 0.6, top * 0.6, c);
    this.lathe(
      m,
      x,
      y,
      t
        ? [
            [a, r - t],
            [a + t, r],
            [b - t, top],
            [b, top - t],
          ]
        : [
            [a, r],
            [b, top],
          ],
      n,
      phi,
    );
  }
  ring(m, x, y, z, r, inner, h, n = 16, phi = 0) {
    const a = z - h / 2,
      b = z + h / 2;
    this.lathe(
      m,
      x,
      y,
      [
        [a, inner],
        [a, r],
        [b, r],
        [b, inner],
        [a, inner],
      ],
      n,
      phi,
      false,
    );
  }
  tube(m, p, q, r, top = r, n = 8) {
    const v = unit(sub(q, p)),
      u = unit(cross(v, abs(v[2]) < 0.92 ? up : [0, 1, 0])),
      w = cross(u, v);
    const path = around(n, (t) => add(scale(u, cos(t)), scale(w, sin(t))));
    this.skin(m, [path.map((o) => add(p, scale(o, r))), path.map((o) => add(q, scale(o, top)))]);
  }
  dome(m, x, y, z, l, w, h, n = 12, k = 6) {
    const rings = [];
    for (let i = 0; i <= k; i++) {
      const a = PI * (i / k - 0.5),
        r = cos(a);
      rings.push(around(n, (t) => [x + cos(t) * l * r, y + sin(t) * w * r, z + sin(a) * h]));
    }
    this.skin(m, rings, false);
  }
}
