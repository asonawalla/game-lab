import { CELLS, HEX, UNIT } from './rules.js';
export const PI = Math.PI,
  TAU = PI * 2,
  sin = Math.sin,
  cos = Math.cos,
  min = Math.min,
  max = Math.max;
export const clamp = (n, lo = 0, hi = 1) => min(hi, max(lo, n));
export const mix = (a, b, k) => a + (b - a) * k;
export const between = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });
export const tint = (t) => (t === 0 ? '#2995ff' : t === 1 ? '#ef3826' : '#edb439');
export const hot = (t) => (t === 0 ? '#66efff' : t === 1 ? '#ff9371' : '#ffde78');
export function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
export const dir = (a, b) => Math.atan2((b.y - a.y) / 0.755, b.x - a.x);
const CORNERS = [
  [0, -2 / 3],
  [0.5, -1 / 3],
  [0.5, 1 / 3],
  [0, 2 / 3],
  [-0.5, 1 / 3],
  [-0.5, -1 / 3],
];
export class Layout {
  constructor(w, h, vertical = false, mini = false) {
    this.w = w;
    this.h = h;
    this.vertical = vertical;
    this.mini = mini;
    const long = vertical ? h : w,
      across = vertical ? w : h;
    const dx = min(long / (vertical ? 10.33 : 10.54), across / (vertical ? 6.15 : mini ? 4.05 : 4.23));
    const dy = min(across / (vertical ? 7.55 : mini ? 7.77 : 7.85), dx * (vertical ? 1.39 : 0.86));
    this.dx = dx;
    this.dy = dy;
    this.size = vertical ? min(dx * 1.24, dy * 1.21) : min(dx, dy * 1.6);
    this.point = [];
    this.hex = [];
    this.project = (x, r) =>
      vertical
        ? { x: w / 2 + (r - 3) * dy, y: h / 2 - (x - 4) * dx }
        : { x: w / 2 + (x - 4) * dx, y: h / 2 + (r - 3) * dy };
    for (const id of CELLS) {
      const { x, y } = HEX[id];
      this.point[id] = this.project(x, y);
      this.hex[id] = CORNERS.map(([a, b]) => this.project(x + a, y + b));
    }
  }
  inner(id, s = 0.9) {
    return this.hex[id].map((a) => between(this.point[id], a, s));
  }
  nearest(x, y, margin = 0) {
    let dist = Infinity,
      sel = -1;
    for (const id of CELLS) {
      const p = this.point[id],
        a = (this.vertical ? y - p.y : x - p.x) / this.dx,
        b = (this.vertical ? x - p.x : y - p.y) / this.dy;
      const d = a * a + 0.75 * b * b;
      if (d < dist) {
        dist = d;
        sel = id;
      }
    }
    return dist <= (0.59 + margin) ** 2 ? sel : -1;
  }
  at(u, dt = 0, time = 0) {
    const p = this.point[u.cell];
    if (u.next < 0) return p;
    return between(
      p,
      this.point[u.next],
      min(1, u.progress + dt * UNIT[u.type].speed * (u.boost > time ? 1.7 : 1)),
    );
  }
}
export function canvasSize(canvas, w, h, dpr = 2) {
  const scale = min(dpr, max(1, window.devicePixelRatio || 1), Math.sqrt(2350000 / (w * h)));
  const W = Math.round(w * scale),
    H = Math.round(h * scale);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext('2d', { alpha: true });
  ctx.setTransform(W / w, 0, 0, H / h, 0, 0);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  return ctx;
}
export function dot(ctx, x, y, r, c, border = null, w = 1, sy = 1) {
  ctx.beginPath();
  ctx.ellipse(x, y, max(0, r), max(0, r * sy), 0, 0, TAU);
  if (c) {
    ctx.fillStyle = c;
    ctx.fill();
  }
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = w;
    ctx.stroke();
  }
}
export function line(ctx, a, b, color, w = 1) {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}
export function path(ctx, ps) {
  ctx.beginPath();
  ctx.moveTo(ps[0].x, ps[0].y);
  for (let i = 1; i < ps.length; i++) ctx.lineTo(ps[i].x, ps[i].y);
  ctx.closePath();
}
export function poly(ctx, ps, color, stroke, w = 1) {
  path(ctx, ps);
  if (color) {
    ctx.fillStyle = color;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = w;
    ctx.stroke();
  }
}
export function glow(ctx, x, y, r, color, k = 1, sy = 1) {
  if (r <= 0 || k <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, sy);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, color);
  g.addColorStop(0.36, color + '86');
  g.addColorStop(1, color + '00');
  ctx.globalAlpha *= clamp(k);
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, 2 * r, 2 * r);
  ctx.restore();
}
export function label(ctx, str, x, y, size, color, stroke = 0, align = 'center') {
  ctx.font = '800 ' + size + 'px Cond, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;
  if (stroke) {
    ctx.lineWidth = stroke;
    ctx.strokeStyle = '#130f16ce';
    ctx.strokeText(str, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
