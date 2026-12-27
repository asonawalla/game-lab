import { UNIT, BASE } from './rules.js';
import { model } from './assets.js';
import { dot, poly, glow, label, clamp, PI, sin, cos, max, between, dir, tint } from './projection.js';

const scales = [0.89, 1.04, 0.854, 0.864, 0.85, 0.876];
const rises = [0.17, 0.176, 0.151, 0.144, -0.133, 0.205];
const barY = [0.462, 0.444, 0.43, 0.47, 0.611, 0.565];
const widths = [0.666, 0.624, 0.634, 0.69, 0.667, 0.73];
const squad = [
  [
    [0.14, -0.205],
    [0.14, 0.205],
    [-0.206, -0.139],
    [-0.206, 0.139],
  ],
  [
    [0.14, -0.184],
    [-0.14, 0.172],
  ],
];
const angleStep = (a, b) => Math.atan2(sin(b - a), cos(b - a));
const project = (x, y, h, d1, d2) => ({
  x: x + cos(h) * d1 - sin(h) * d2,
  y: y + 0.754 * (sin(h) * d1 + cos(h) * d2),
});
export function squadSize(u) {
  return u.type < 2 ? Math.ceil((Math.max(0.001, u.hp) * squad[u.type].length) / UNIT[u.type].hp) : 1;
}
// Transient orientation and foot phase have no authority over attack timing,
// destinations, or hit testing. They reset when the display changes direction.
export function pose(l, u, p, t, steering, motion = true) {
  const walking = u.next >= 0;
  const start = l.point[u.cell],
    a = l.point[walking ? u.next : u.aim],
    initial = l.vertical ? (u.team ? PI / 2 : -PI / 2) : u.team ? PI : 0;
  const target = a && a !== start ? dir(start, a) : null;
  const state = steering.get(u.id) || {
    heading: target ?? (u.previous >= 0 ? dir(l.point[u.previous], start) : initial),
    time: t,
  };
  const dt = clamp(t - state.time, 0, 0.15),
    angle = target ?? state.heading;
  const speed = u.type < 2 ? 25 : u.type === 3 || u.type === 5 ? 9 : 14;
  const change = clamp(angleStep(state.heading, angle), -speed * dt, speed * dt);
  state.heading = motion && t - u.lastShot > 0.06 ? state.heading + change : angle;
  state.time = t;
  steering.set(u.id, state);
  const fraction = motion ? clamp((t - u.born) / 0.245) : 1;
  const { x, y } = fraction === 1 ? p : between(l.point[BASE[u.team]], p, 1 - (1 - fraction) ** 2);
  const scale = l.size * scales[u.type];
  const hover = motion && u.type === 4 ? 0.044 * scale * sin(t * 3.65 + u.id * 3) : 0;
  const z = y + l.size * rises[u.type] + hover;
  const kick = motion
    ? max(0, 1 - (t - u.lastShot) / 0.212) * [0.026, 0.059, 0.027, 0.094, 0.042, 0.058][u.type] * scale
    : 0;
  return { x, y, z, scale, kick, heading: state.heading, u, walking };
}
function rotors(ctx, p, t, motion) {
  const { x, z, scale: s, heading: a } = p;
  for (const d of [-1, 1]) {
    const h = project(x, z - 0.151 * s, a, -0.065 * s, d * 0.323 * s);
    dot(ctx, h.x, h.y, 0.13 * s, '#0a1421cb', '#adc8d7bd', 0.011 * s, 0.754);
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.scale(1, 0.754);
    ctx.rotate(motion ? d * t * 17 : 0);
    for (let j = 0; j < 4; j++) {
      ctx.rotate(PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0.114 * s, -0.027 * s);
      ctx.lineTo(0.124 * s, 0.015 * s);
      ctx.closePath();
      ctx.fillStyle = '#c4dce49f';
      ctx.fill();
    }
    ctx.restore();
    dot(ctx, h.x, h.y, 0.034 * s, '#dbdfec', '#15273f', 0.012 * s, 0.754);
  }
}
export function footprints(ctx, l, p, selected, boost) {
  const { x, y, heading: a, u, scale } = p,
    s = l.size;
  if (u.type === 4) {
    const dx = x + s * 0.155,
      dy = y + s * 0.198;
    glow(ctx, dx, dy, 0.594 * s, '#171227', 0.38, 0.6);
    const hull = [
      [0.43, 0.01],
      [-0.14, -0.152],
      [-0.44, -0.069],
      [-0.44, 0.066],
      [-0.14, 0.153],
    ].map(([f, r]) => project(dx, dy, a, f * scale, r * scale));
    poly(ctx, hull, '#0c142445');
    for (const d of [-1, 1]) {
      const q = project(dx, dy, a, -0.065 * scale, d * 0.323 * scale);
      dot(ctx, q.x, q.y, 0.171 * scale, '#1016294d', null, 1, 0.754);
    }
  }
  if (selected || boost) {
    const fill = boost ? '#09644058' : '#0c203257';
    const stroke = selected ? '#fff2bd' : '#4dffba';
    dot(ctx, x, y + 0.064 * s, 0.5 * s, fill, stroke, max(2.1, s * 0.052), 0.755);
  }
}
export function drawActor(ctx, l, p, t, motion) {
  const { u, heading: a, x, z, kick, scale: s, walking } = p;
  const k = u.type,
    qty = squadSize(u);
  const cycle = k === 5 ? 1.56 : k === 0 ? 2.73 : 2.32;
  const phase = t * cycle * (u.boost > t ? 1.7 : 1);
  const step = walking && motion ? Math.floor(phase * 8) % 8 : -1;
  if (k < 2) {
    const formation = squad[k],
      members = [];
    for (let i = 0; i < qty; i++) {
      const [forward, side] = formation[i];
      const idle = motion && !walking ? 0.008 * s * sin(t * 3.46 + 2 * i) : 0;
      const shuffle = walking && motion ? 0.043 * s * sin(phase * PI + i * 5) : 0;
      const j = project(x, z + idle, a, forward * l.size + shuffle - kick, side * l.size);
      members.push({ ...j, i });
    }
    members.sort((a, b) => a.y - b.y);
    for (const member of members) {
      const facing = a + (!walking ? 0.05 * sin(member.i * 9 + u.id) : 0);
      model(ctx, u.team, k, member.x, member.y, s, facing, step === -1 ? -1 : (step + member.i * 3) % 8);
    }
  } else {
    const j = project(x, z, a, -kick, 0);
    model(ctx, u.team, k, j.x, j.y, s, a, k === 5 ? step : -1);
    if (k === 4) rotors(ctx, { ...p, x: j.x, z: j.y }, t, motion);
  }
  if (motion && t - u.lastHit < 0.098)
    glow(ctx, x, z - s * 0.145, s * 0.474, '#ffd67b', clamp((0.098 - t + u.lastHit) * 5.2));
}

export function muzzle(p, index = 0) {
  const k = p.u.type,
    s = p.scale;
  const origin = project(p.x, p.z, p.heading, -p.kick, 0);
  if (k < 2) {
    const [f, r] = squad[k][index % squadSize(p.u)];
    const q = project(
      origin.x,
      origin.y - 0.755 * s * (k ? 0.36 : 0.269),
      p.heading,
      (f / scales[k]) * s,
      (r / scales[k]) * s,
    );
    return project(q.x, q.y, p.heading, s * (k ? 0.255 : 0.204), s * (k ? 0.078 : 0.034));
  }
  const off = k === 5 ? (index % 2 ? -0.26 : 0.26) : k === 4 ? (index % 2 ? -0.196 : 0.196) : 0;
  return project(
    origin.x,
    origin.y - [0, 0, 0.303, 0.32, 0.07, 0.321][k] * s,
    p.heading,
    [0, 0, 0.224, 0.661, 0.306, 0.497][k] * s,
    off * s,
  );
}
export function bar(g, x, y, w, h, team, part, segments = 4) {
  const filled = clamp(part);
  const X = x - w / 2,
    d = max(1, Math.round(h * 0.24));
  g.fillStyle = '#16171ee8';
  g.fillRect(X - d, y - d, w + 2 * d, h + 2 * d);
  g.fillStyle = '#434452';
  g.fillRect(X, y, w, h);
  g.fillStyle = team ? '#e32b23' : '#1583ec';
  g.fillRect(X, y, w * filled, h);
  g.fillStyle = team ? '#ff6c4e' : '#57c6ff';
  g.fillRect(X, y, w * filled, h * 0.34);
  g.fillStyle = '#0e1521b3';
  for (let i = 1; i < segments; i++) g.fillRect(X + (w * i) / segments - d * 0.3, y, d * 0.66, h);
}
export function health(g, l, poses, t, contrast, actor, tabs, tabSize) {
  const placed = [];
  // Reserve a separate bar for stacked fliers and ground troops. Sort the
  // higher bars first, then move a conflicting lower one off its neighbor.
  poses.sort((a, b) => a.y - l.size * barY[a.u.type] - (b.y - l.size * barY[b.u.type]));
  for (const p of poses) {
    const u = p.u,
      selected = actor === u.id,
      damaged = u.hp < UNIT[u.type].hp;
    if (!contrast && !damaged && !selected && u.lastShot < t - 1.75 && u.boost <= t) continue;
    const w = clamp(l.size * widths[u.type], 22, 96),
      h = clamp(l.size * 0.064, 3.5, 8);
    const x = clamp(p.x, w / 2 + 3, l.w - w / 2 - 3);
    let y = clamp(p.y - barY[u.type] * l.size - h, 3, l.h - h - 2);
    if (tabs)
      for (const tab of tabs) {
        const pad = tabSize * 0.5 + 4;
        if (Math.abs(x - tab.x) < w / 2 + pad && y + h > tab.y - pad && y < tab.y + pad) {
          y = tab.y - pad - h > 3 ? tab.y - pad - h : tab.y + pad;
        }
      }
    for (const other of placed)
      if (Math.abs(other.x - x) < (other.w + w) / 2 + 2 && Math.abs(y - other.y) < h + 3) y = other.y + h + 4;
    placed.push({ x, y, w });
    bar(g, x, y, w, h, u.team, u.hp / UNIT[u.type].hp, u.type === 1 ? 2 : 4);
    if (contrast) {
      const a = x - w / 2,
        b = y + h * 0.5,
        r = max(6, l.size * 0.105);
      if (u.team === 0)
        poly(
          g,
          [
            { x: a, y: b - r },
            { x: a + r, y: b },
            { x: a, y: b + r },
            { x: a - r, y: b },
          ],
          tint(0),
          '#0b1422',
          1.5,
        );
      else
        poly(
          g,
          [
            { x: a, y: b - r },
            { x: a + r, y: b + r * 0.68 },
            { x: a - r, y: b + r * 0.68 },
          ],
          tint(1),
          '#0b1422',
          1.5,
        );
    }
    if (u.boost > t) label(g, '+', x + w * 0.5 + 4, y + h * 0.38, 16, '#84ffcd', 2.1);
  }
}
