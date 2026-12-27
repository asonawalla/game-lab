import { art, prop } from './assets.js';
import { BASE } from './rules.js';
import { effectiveCell } from './battle.js';
import {
  PI,
  TAU,
  min,
  max,
  clamp,
  mix,
  hot,
  sin,
  cos,
  between,
  glow,
  line,
  dot,
  label,
  random,
} from './projection.js';
import { siloAt, anchor } from './theater.js';
import { muzzle, squadSize } from './formation.js';

function plume(g, row, n, x, y, size, opacity, spin = 0) {
  const img = art.smoke;
  if (!img || size < 0.35 || opacity < 0.012) return;
  const w = img.width / 4;
  g.save();
  g.globalAlpha *= clamp(opacity);
  g.translate(x, y);
  if (spin) g.rotate(spin);
  g.drawImage(img, (n & 3) * w + 1, w * row + 1, w - 2, w - 2, -size * 0.5, -size * 0.5, size, size);
  g.restore();
}
function flare(g, x, y, r, color = '#ff8720', long = false) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  glow(g, x, y, r * 1.75, color, 0.47);
  glow(g, x, y, r, '#ffc447', 0.91);
  glow(g, x, y, r * 0.45, '#fffee2');
  if (long) glow(g, x, y, r * 2.5, '#ffe9ab', 0.61, 0.046);
  dot(g, x, y, r * 0.165, '#fffce4');
  g.restore();
}
function blast(g, p, s, t, motion, seed) {
  const x = p.x,
    y = p.y,
    spread = 1 - (1 - t) ** 3;
  if (!motion) {
    glow(g, x, y, s * 0.5, '#ffb127', (1 - t) * 0.86);
    return;
  }
  const r = s * (0.18 + 0.84 * spread),
    rng = random(seed);
  if (t < 0.5) {
    g.save();
    g.globalAlpha = 0.84 * (1 - t * 2);
    dot(g, x, y, s * (0.2 + 1.1 * Math.sqrt(t * 2)), null, '#ffe19ead', s * 0.051, 0.75);
    g.restore();
  }
  // Broad dust kick, hot central cloud, secondary ignition and cooling smoke.
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + t * 0.15 + 0.17;
    const a0 = cos(a) * r * 0.704,
      b0 = sin(a) * r * 0.492;
    plume(g, 2, i, x + a0, y + b0, s * (0.18 + spread * 0.55), 0.46 * (1 - t), a * 0.16);
  }
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4 + 0.08,
      scale = rng() * 0.4 + 0.58;
    const px = x + cos(a) * r * 0.336 * scale + s * t * t * 0.18;
    const py = y + sin(a) * r * 0.281 * scale - s * (0.16 + scale * 0.339) * t;
    plume(
      g,
      1,
      i,
      px,
      py - 0.116 * s * t,
      r * scale * 0.882,
      Math.min(0.89, t * 5) * (1 - t ** 3),
      a * 0.1 + 0.47 * t,
    );
    if (t < 0.68)
      plume(g, 0, i, px, py, s * scale * (0.31 + 0.592 * spread), clamp(1.3 - t * 2.2), a - 0.8 * t);
  }
  if (t < 0.53) {
    plume(g, 0, 1, x, y - s * 0.138 * t, s * (0.433 + 0.67 * spread), 1 - clamp((t - 0.22) * 3.4), 0.24 * t);
    flare(g, x, y, s * (0.71 + 0.57 * spread) * clamp(1 - 2.25 * t), '#ff4f0b', true);
  }
  for (let i = 0; i < 17; i++) {
    const angle = rng() * TAU,
      v = rng() * 0.95 + 0.41;
    const dx = cos(angle) * s * v * 1.5,
      dy = sin(angle) * s * v * 0.93 - s * 0.29;
    const z = s * (0.65 + rng() * 0.89);
    const a = { x: x + dx * t, y: y + dy * t - z * t + 1.72 * s * t * t };
    const h = max(0, t - 0.11),
      b = { x: x + dx * h, y: y + dy * h - z * h + 1.72 * s * h * h };
    if (t >= 0.74) continue;
    if (i % 3) {
      g.save();
      g.globalAlpha *= clamp(1 - t * 1.56);
      line(g, b, a, '#ff680c', 0.027 * s);
      line(g, between(a, b, 0.691), a, '#fff1a8', 0.012 * s);
      g.restore();
    } else {
      g.save();
      g.translate(a.x, a.y);
      g.rotate(angle + 7 * t);
      g.globalAlpha = clamp(2.5 - 3.52 * t);
      g.fillStyle = '#382a28';
      g.fillRect(-s * 0.018, -s * 0.024, s * 0.041, s * 0.047);
      g.fillStyle = '#c58849';
      g.fillRect(-s * 0.018, -s * 0.024, s * 0.015, s * 0.048);
      g.restore();
    }
  }
}
function shot(g, fx, t, l, actors, motion) {
  const source = actors.get(fx.source),
    enemy = actors.get(fx.enemy);
  const from = source ? muzzle(source, fx.index) : l.point[fx.from];
  const to = enemy ? { x: enemy.x, y: enemy.z - l.size * 0.14 } : l.at(fx.victim);
  const type = fx.type,
    s = l.size;
  const rocket = type === 1 || type === 5 || type === 4;
  const radius = max(1.34, [0.021, 0.041, 0.025, 0.046, 0.029, 0.04, 0.04][type] * s);
  if (t < 0.47) flare(g, from.x, from.y, radius * 6 * (1 - t * 1.9), '#ff9d21');
  if (!motion) return;
  const trajectory = (k) => {
    const p = between(from, to, clamp(k));
    p.y -= sin(PI * k) * s * (rocket ? 0.21 : 0.024);
    return p;
  };
  if (t < 0.79) {
    const k = t / 0.79,
      p = trajectory(k),
      prev = trajectory(max(0, k - (rocket ? 0.157 : 0.538)));
    if (rocket) {
      for (let i = 1; i < 7; i++) {
        const h = k - 0.06 * i;
        if (h < 0) break;
        const c = trajectory(h);
        plume(g, 3, i, c.x, c.y, s * (0.073 + i * 0.025), 0.66 - i * 0.09, i * 0.41);
      }
      glow(g, p.x, p.y, radius * 3.8, '#fb4d0e', 0.83);
    }
    line(g, prev, p, '#f776107e', radius * 3.13);
    line(g, prev, p, '#ed6213', radius * 1.96);
    line(g, prev, p, '#fff6c0', radius);
    flare(g, p.x, p.y, radius * 1.83);
    dot(g, p.x, p.y, radius * 0.72, 'white');
  } else {
    const k = (t - 0.79) / 0.21;
    flare(g, to.x, to.y, radius * 6 * (1 - k), '#ff7c1d');
    if (type !== 0) plume(g, 0, fx.index, to.x, to.y, radius * (4 + k * 6), 0.86 * (1 - k));
  }
}
function track(g, l, p, t, motion, biome) {
  if (!motion) return;
  const { u, heading: a, x, y, scale: s } = p;
  if (u.type === 4 || !p.walking || t - u.born < 0.18) return;
  const size = u.type < 2 ? 0.51 : 1;
  for (const side of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const q = (t * 1.49 + i * 0.25) % 1;
      const dx = 0.134 + q * 0.71,
        dy = side * (0.145 + 0.076 * q);
      const xx = x - s * (cos(a) * dx - sin(a) * dy),
        yy = y + s * (0.09 - 0.75 * (sin(a) * dx + cos(a) * dy));
      plume(
        g,
        biome === 'snow' ? 3 : 2,
        i,
        xx,
        yy - s * q * 0.096,
        s * (0.168 + q * 0.43) * size,
        0.38 * (1 - q),
        q + i,
      );
    }
}
export function exhaust(g, l, team, time, damage, motion) {
  const { x, y } = anchor(l, team),
    s = l.size;
  const z = l.vertical ? 0.81 : 1;
  if (motion)
    for (let k = 0; k < 4; k++) {
      const t = (time * 0.5 + k * 0.25) % 1;
      const px = l.vertical ? x + (team ? -0.63 : -0.6) * s : x + (team ? -0.544 : 0.568) * s,
        py = y - s * (l.vertical ? 0.35 : 0.967);
      plume(g, 3, k, px + t * s * 0.21, py - s * 0.37 * t, s * (0.088 + t * 0.29), 0.37 * (1 - t), t);
    }
  if (!damage) return;
  const num = damage === 1 ? 2 : 4;
  for (let i = 0; i < num; i++) {
    const q = i * 2.4 + team * 5.31 + 0.911,
      px = x + s * 0.537 * z * cos(q),
      py = y + s * (0.46 * sin(q) - 0.288) * z;
    glow(g, px, py, s * 0.41, '#ff6412', 0.63);
    for (let j = 0; j < (motion ? 5 : 2); j++) {
      const k = (time * 0.615 + i * 0.385 + j * 0.2) % 1;
      plume(
        g,
        1,
        i + j,
        px + s * 0.316 * k,
        py - s * 0.942 * k,
        s * (0.31 + 0.53 * k),
        0.88 * (1 - k),
        k * 0.62,
      );
    }
    for (let j = 0; j < 3; j++) {
      const k = (time * 1.88 + j * 0.333 + i * 0.6) % 1;
      plume(g, 0, j, px + 0.088 * s * k, py - 0.357 * s * k, s * (0.21 + 0.25 * k), 1 - k, k * 1.38);
    }
    flare(g, px, py, s * (0.144 + 0.043 * cos(time * 18 + i)));
  }
}

// Perspective is fixed. The boost stage leaves the camera before the
// terminal stage enters over the opposing base, with a persistent wake.
function launch(g, l, game, time, motion) {
  const p = siloAt(l, game.map),
    s = l.size,
    team = game.shot.team;
  const q = anchor(l, 1 - team);
  const t = clamp((time + 1.35 - game.shot.at) / 1.35);
  const impact = { x: q.x, y: q.y - s * 0.36 };
  dot(g, impact.x, impact.y, s * (1.43 - t * 0.87), null, hot(team), s * 0.024, 0.76);
  if (!motion) return;
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + team * 5.7,
      k = min(t * 2.9, 1);
    const x = p.x + cos(a) * k * s * 0.65,
      y = p.y + sin(a) * k * s * 0.42 - s * 0.22;
    plume(g, 3, i, x, y - s * 0.28 * t, s * (0.12 + t * 0.895), 0.85 * (1 - t), a * 0.35 + t);
  }
  const start = { x: p.x, y: p.y - s * 0.213 };
  const climb = (k) => ({ x: start.x + (q.x - p.x) * 0.096 * k * k, y: start.y - (p.y + s * 2.24) * k * k });
  const descend = (k) => ({
    x: mix(impact.x + (team === 0 ? -1 : 1) * s * 0.573, impact.x, k),
    y: mix(-s * 2, impact.y, k * k),
  });
  for (const [part, pos, clock] of [
    [0, climb, t / 0.51],
    [1, descend, (t - 0.548) / 0.452],
  ]) {
    if (clock < 0) continue;
    const k = clamp(clock),
      point = pos(k);
    for (let i = 0; i < 36; i++) {
      const j = i / 36,
        age = clock - j;
      if (age <= 0 || age > 0.94) continue;
      const a = pos(j);
      const dx = 0.175 * s * sin(7.3 * i + age) * age;
      const dy = s * age * 0.131;
      plume(g, 3, i, a.x + dx, a.y - dy, s * (0.205 + 0.49 * age), 0.85 * (1 - age), age * sin(i));
    }
    if (clock > 1) continue;
    g.save();
    g.translate(point.x, point.y);
    if (part === 1) g.rotate(PI + (team ? -0.19 : 0.19));
    const size = s * (1 + 0.35 * (part ? 1 - k : k));
    prop(g, 'missile', 0, 0, size);
    const r = s * (0.44 + 0.115 * sin(t * 87));
    glow(g, 0, 0, r * 1.93, '#ff6b10', 0.9);
    for (let i = 0; i < 6; i++) {
      plume(
        g,
        0,
        i,
        s * 0.022 * sin(i + t * 128),
        r * i * 0.321,
        r * (1.1 - 0.113 * i),
        1 - i * 0.12,
        t * 12 + i,
      );
    }
    flare(g, 0, 0, r * 0.83, '#ffb01b', true);
    g.restore();
  }
}
export class Effects {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.flash = -1;
  }
  add(kind, life, data, delay = 0) {
    if (this.list.length > 96) this.list.shift();
    this.list.push({ ...data, kind, life, start: this.game.time + delay });
  }
  event(kind, e) {
    const g = this.game;
    if (kind === 'fire') {
      const actor = g.actor(e.source),
        target = g.actor(e.enemy);
      const bursts =
        e.type === 0 && actor ? squadSize(actor) : e.type === 2 || e.type === 4 || e.type === 5 ? 2 : 1;
      const life = [0.142, 0.273, 0.158, 0.21, 0.242, 0.326, 0.187][e.type];
      const victim = target
        ? { cell: target.cell, next: target.next, progress: target.progress, type: target.type }
        : { cell: e.cell, next: -1 };
      for (let i = 0; i < bursts; i++)
        this.add('tracer', life, { ...e, index: i, victim }, i * (e.type === 0 ? 0.061 : 0.089));
    }
    if (kind === 'deploy') this.add('dust', 0.615, { cell: e.unit.cell, team: e.unit.team });
    if (kind === 'destroy') {
      const air = e.unit.type === 4;
      const cell = effectiveCell(e.unit),
        scale = e.unit.type < 2 ? 0.52 : e.unit.type === 5 ? 1.17 : 0.904;
      this.add('blast', 0.99, { cell, scale, air });
      this.add('scorch', 16, { cell, scale });
    }
    if (kind === 'power') {
      this.add(e.kind === 0 ? 'blast' : 'field', 1.17, {
        cell: e.cell,
        team: e.team,
        ability: e.kind,
        scale: 1.63,
      });
      if (!e.kind) this.flash = g.time + 0.163;
    }
    if (kind === 'impact') {
      this.add('blast', 1.38, { cell: BASE[1 - e.team], scale: 2.27 });
      this.flash = g.time + 0.438;
    }
    if (kind === 'ore') this.add('supply', 1.24, e);
  }
  behind(ctx, l, poses, t, motion) {
    const attr = this.game.map.art;
    for (const fx of this.list) {
      if (fx.kind !== 'scorch') continue;
      const k = clamp((t - fx.start) / fx.life);
      const p = l.point[fx.cell];
      if (!p || this.game.map.zoneAt[fx.cell] !== -1) continue;
      glow(ctx, p.x, p.y, 0.526 * l.size * fx.scale, '#291c18', 0.79 * (1 - k), 0.756);
    }
    for (const p of poses) track(ctx, l, p, t, motion, attr);
  }
  draw(ctx, l, actors, t, motion) {
    const g = this.game,
      s = l.size;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const fx = this.list[i],
        k = (t - fx.start) / fx.life;
      if (k >= 1) {
        this.list.splice(i, 1);
        continue;
      }
      if (k < 0 || fx.kind === 'scorch') continue;
      const p = l.point[fx.cell];
      if (fx.kind === 'tracer') shot(ctx, fx, k, l, actors, motion);
      else if (fx.kind === 'blast') {
        const high = BASE.includes(fx.cell) || fx.air;
        blast(
          ctx,
          { x: p.x, y: p.y - (high ? 0.24 : 0.059) * s },
          s * fx.scale,
          k,
          motion,
          fx.cell + Math.round(fx.start * 20),
        );
      } else if (fx.kind === 'supply' && !this.exhibition) {
        label(
          ctx,
          '+' + fx.value,
          p.x,
          clamp(p.y - s * 0.55 * k, 11, l.h - 11),
          clamp(s * 0.3, 16, 29),
          '#ceff79',
          3.2,
        );
      } else if (fx.kind === 'order' || fx.kind === 'field') {
        ctx.save();
        ctx.globalAlpha = 1 - k;
        const x = p.x,
          y = p.y,
          r = s * (fx.kind === 'order' ? 0.17 + k * 0.41 : 0.39 + k * 1.2),
          c = fx.kind === 'order' ? '#fff9b3' : '#72ffaf';
        dot(ctx, x, y, r, null, c, max(1.55, s * 0.036), 0.754);
        ctx.restore();
      } else if (fx.kind === 'dust' && motion) {
        plume(ctx, g.map.art === 'snow' ? 3 : 2, fx.cell, p.x, p.y, s * (0.42 + k), 0.45 * (1 - k), 0.19 * k);
      }
    }
    if (g.shot) launch(ctx, l, g, t, motion);
    const flash = this.flash - t;
    if (motion && flash > 0.194) {
      ctx.fillStyle = 'rgba(255,219,154,' + (flash - 0.194) * 0.71 + ')';
      ctx.fillRect(0, 0, l.w, l.h);
    }
  }
}
