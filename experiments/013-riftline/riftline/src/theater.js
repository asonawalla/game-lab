import { BASE, RELAYS } from './rules.js';
import { model, prop, terrain, art } from './assets.js';
import {
  Layout,
  canvasSize,
  TAU,
  PI,
  sin,
  cos,
  max,
  clamp,
  tint,
  random,
  dir,
  between,
  dot,
  line,
  poly,
  glow,
  label,
  path,
} from './projection.js';

const materials = { dune: 0, snow: 1, palm: 2 };
const dust = { dune: '#7b391c', snow: '#0c4764', palm: '#606232' };
const pale = { dune: '#ffdb92', snow: '#cceefa', palm: '#ffd391' };
export function center(l, group) {
  const p = { x: 0, y: 0 };
  for (const id of group) {
    p.x += l.point[id].x;
    p.y += l.point[id].y;
  }
  return { x: p.x / group.length, y: p.y / group.length };
}
// Build a single steel ramp per control site by removing welded interior
// edges. Draw the raised lip and inset optical strips along its contour.
function perimeter(l, cells) {
  const out = [];
  for (const id of cells) {
    const p = l.point[id];
    for (let j = 0; j < 6; j++) {
      const a = l.hex[id][j],
        b = l.hex[id][(j + 1) % 6],
        m = between(a, b, 0.5);
      const neighbor = l.nearest(m.x * 2 - p.x, m.y * 2 - p.y);
      if (!cells.includes(neighbor)) out.push([a, b]);
    }
  }
  const ps = [...out.shift()];
  while (out.length) {
    const last = ps.at(-1);
    const i = out.findIndex(([a]) => Math.abs(last.x - a.x) + Math.abs(last.y - a.y) < 0.1);
    if (i < 0) break;
    ps.push(out.splice(i, 1)[0][1]);
  }
  ps.pop();
  return ps;
}
function bevel(ps, t = 0.102) {
  return ps.flatMap((q, k) => [
    between(q, ps[(k + ps.length - 1) % ps.length], t),
    between(q, ps[(k + 1) % ps.length], t),
  ]);
}
export function platform(g, l, map, z, owner = -1) {
  const cells = map.zones[z],
    s = l.size,
    p = center(l, cells),
    rng = random(669 + cells[0] * 71);
  const hull = perimeter(l, cells);
  const contour = bevel(hull);
  const dispute = owner === -2;
  const edge = owner < 0 ? '#daa12b' : owner ? '#f52412' : '#007cfa';
  const band = owner < 0 ? '#96651f' : owner ? '#b11b16' : '#015add';
  const insetLight = dispute ? '#fafffb' : owner < 0 ? '#ffde64' : owner ? '#ffb293' : '#68eeff';
  g.save();
  g.lineJoin = 'round';
  const surface = '#656872';
  // Steel plate edge standing a few inches above the ground.
  poly(
    g,
    contour.map(({ x, y }) => ({ x: x + s * 0.028, y: y + s * 0.066 })),
    '#180e1478',
    '#20111a37',
    0.065 * s,
  );
  poly(
    g,
    contour.map(({ x, y }) => ({ x, y: y + s * 0.036 })),
    '#39343a',
    '#333036',
    0.018 * s,
  );
  poly(g, contour, surface, '#393a40', s * 0.014);
  path(g, contour);
  g.clip();
  if (art.steel) {
    g.globalAlpha = 0.782;
    g.drawImage(art.steel, p.x - s * 1.68, p.y - s * 1.233, s * 3.36, s * 2.466);
    g.globalAlpha = 1;
  }
  const blueHalf = l.vertical ? [0, p.y, l.w, l.h - p.y] : [0, 0, p.x, l.h];
  if (dispute) {
    g.fillStyle = '#006eff2a';
    g.fillRect(...blueHalf);
    g.fillStyle = '#fc1a0725';
    if (l.vertical) g.fillRect(0, 0, l.w, p.y);
    else g.fillRect(p.x, 0, l.w - p.x, l.h);
  }
  if (owner >= 0) {
    g.fillStyle = owner ? '#fc1a0725' : '#006eff2a';
    g.fill();
  }
  // Uneven cast panels, flush seams, rivets and worn metal.
  for (const id of cells) {
    poly(g, l.hex[id], id % 2 ? '#d8e9f308' : '#1b202b08', '#0d0f213c', 0.013 * s);
    const a = l.point[id];
    const q = s * 0.075;
    for (const corner of l.hex[id]) {
      const w = between(a, corner, 0.79);
      dot(g, w.x, w.y, 0.015 * s, '#171823ba');
      dot(g, w.x, w.y - 0.009 * s, 0.008 * s, '#e4dfccbb');
    }
    for (const side of [-1, 1]) {
      const x = a.x + side * q;
      line(g, { x: x - q * 0.28, y: a.y }, { x: x + q * 0.28, y: a.y }, '#dad7cdaa', 0.012 * s);
      line(
        g,
        { x: a.x, y: a.y + side * q * 0.41 },
        { x: a.x, y: a.y + side * q * 0.91 },
        '#bebab4b0',
        0.012 * s,
      );
    }
  }
  for (let i = 0; i < (l.mini ? 48 : 480); i++) {
    const x = p.x + s * (rng() - 0.5) * 3.4,
      y = p.y + s * (rng() - 0.5) * 3.5;
    g.fillStyle = i % 3 ? '#17101319' : '#fffcdb32';
    g.fillRect(x, y, (0.004 + rng() ** 4 * 0.097) * s, (0.004 + 0.014 * rng()) * s);
  }
  path(g, contour);
  g.strokeStyle = '#2722287d';
  g.lineWidth = 0.208 * s;
  g.stroke();
  function rim(bandColor, edgeColor) {
    path(g, contour);
    g.strokeStyle = bandColor;
    g.lineWidth = 0.182 * s;
    g.stroke();
    g.strokeStyle = edgeColor;
    g.lineWidth = 0.145 * s;
    g.stroke();
  }
  if (dispute) {
    // Clip two solid halves along the axis of play on a tied relay.
    rim('#980b0b', '#fb2e18');
    g.save();
    g.beginPath();
    g.rect(...blueHalf);
    g.clip();
    rim('#0652a4', '#007afa');
    g.restore();
  } else rim(band, edge);
  g.strokeStyle = '#73685d';
  g.lineWidth = 0.041 * s;
  g.stroke();
  g.strokeStyle = '#b7aba3';
  g.lineWidth = 0.021 * s;
  g.stroke();
  for (let i = 0; i < contour.length; i += 2) {
    const a = contour[i + 1],
      b = contour[(i + 2) % contour.length],
      mid = between(a, b, 0.5);
    const len = Math.hypot(a.x - b.x, a.y - b.y);
    g.save();
    g.translate(mid.x, mid.y);
    g.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    g.fillStyle = '#333a4075';
    g.fillRect(-s * 0.064, -s * 0.012, s * 0.128, s * 0.081);
    g.fillStyle = insetLight;
    g.fillRect(-s * 0.051, s * 0.029, s * 0.102, s * 0.022);
    for (const d of [-1, 1]) {
      g.fillStyle = '#d7dde3b0';
      g.fillRect(len * 0.385 * d, 0.033 * s, 0.015 * s, 0.039 * s);
    }
    g.restore();
  }
  if (!l.mini && owner === -1) {
    g.save();
    g.translate(p.x, p.y + 0.011 * s);
    g.scale(1, 0.8);
    g.globalAlpha = 0.62;
    label(g, RELAYS[z], 0, 0, s * 0.49, '#f1ede3', 0.015 * s);
    g.restore();
  }
  g.restore();
}

export const tabSize = (l) => clamp(l.size * 0.241, 14, 31);
// Mount a small tab on the outside rim when units occupy the steel.
// Pick positions once per layout. Ownership changes only the lighting.
export function relayFlags(ctx, l, map, owners, spots) {
  if (!spots) {
    const silo = siloAt(l, map);
    spots = map.zones.map((cells) => {
      const origin = center(l, cells),
        hull = perimeter(l, cells),
        r = l.size;
      let candidate = origin,
        best = -Infinity;
      for (let i = 0; i < hull.length; i++) {
        const v = between(hull[i], hull[(i + 1) % hull.length], 0.5);
        const p = between(origin, v, 1.08);
        if (p.y < 12 || p.y > l.h - 13 || p.x < 12 || p.x > l.w - 12) continue;
        let score = Math.hypot(p.x - silo.x, p.y - silo.y) / r;
        score -= (Math.abs(p.x - origin.x) / r) * 0.32;
        score += p.y > origin.y ? 0.29 : 0;
        for (const id of [...map.rocks, ...map.crystals, ...BASE, ...map.zones.flat()]) {
          if (cells.includes(id)) continue;
          const q = l.point[id];
          score -= Math.max(0, 1.02 - Math.hypot(p.x - q.x, p.y - q.y) / r) * 2.3;
        }
        if (score > best) {
          best = score;
          candidate = p;
        }
      }
      return candidate;
    });
  }
  const s = tabSize(l);
  for (let i = 0; i < spots.length; i++) {
    const owner = owners[i];
    if (owner === -1) continue;
    const p = spots[i],
      x = Math.round(p.x),
      y = Math.round(p.y);
    const side = Math.ceil(s * 0.47);
    ctx.fillStyle = '#232632f7';
    ctx.fillRect(x - side - 2, y - side, 2 * side + 4, 2 * side);
    ctx.fillRect(x - side, y - side - 2, 2 * side, 2 * side + 4);
    ctx.fillStyle = '#aeb2bc';
    ctx.fillRect(x - side, y - side - 1, 2 * side, 1);
    ctx.fillStyle = '#10151bed';
    ctx.fillRect(x - side, y - side, 2 * side, 2 * side);
    for (let k = 0; k < 2; k++) {
      ctx.fillStyle = tint(owner === -2 ? k : owner);
      ctx.fillRect(x + (k - 1) * side, y + side - 1, side, max(2, s * 0.107));
    }
    label(ctx, RELAYS[i], x, y - 0.084 * s, s * 0.964, '#fffef4');
  }
  return spots;
}

export function anchor(l, team) {
  const p = l.point[BASE[team]],
    s = l.size;
  return l.vertical
    ? { x: p.x + 0.03 * s, y: p.y + (team ? -0.02 : 0.04) * s }
    : { x: p.x + (team ? 0.132 : -0.132) * s, y: p.y + 0.08 * s };
}
export function siloAt(l, map) {
  return l.point[map.silo ?? map.rocks[0]];
}
export function hardware(g, l, map, t, team) {
  const { x, y } = anchor(l, team),
    s = l.size * (l.vertical ? 0.835 : 1.025);
  prop(g, 'hq', x, y, s, team * 2 + (l.vertical ? 1 : 0));
  if (team === 0) {
    const yaw = l.vertical ? -1.3 : 0.64;
    prop(g, 'dish', x - 0.195 * s * cos(yaw), y - s * (0.145 * sin(yaw) + 0.73), s, Math.floor(t * 4.7));
  }
}
function addTrack(g, a, b, s, col) {
  const angle = Math.atan2(b.y - a.y, b.x - a.x),
    d = Math.hypot(b.y - a.y, b.x - a.x);
  g.save();
  g.translate(a.x, a.y);
  g.rotate(angle);
  for (const side of [-1, 1]) {
    const y = side * s * 0.123;
    g.lineCap = 'butt';
    line(g, { x: 0, y }, { x: d, y }, col + '26', s * 0.056);
    g.setLineDash([s * 0.012, s * 0.032]);
    line(g, { x: 0, y }, { x: d, y }, col + '2f', s * 0.08);
    g.setLineDash([]);
  }
  g.restore();
}
export function ground(g, l, map, owners) {
  const s = l.size,
    rnd = random(map.crystals[0] * 431 + 711);
  g.clearRect(0, 0, l.w, l.h);
  if (l.mini && art[terrain(map, false)]) g.drawImage(art[terrain(map, false)], 0, 0, l.w, l.h);
  const pathColor = dust[map.art];
  const speck = pale[map.art];
  for (let i = 0; i < 2; i++) {
    const h = anchor(l, i);
    glow(g, h.x, h.y, s * (l.vertical ? 0.87 : 1.53), '#20192a', 0.53, 0.85);
    const p = map.zones[i * 2][0];
    const end = l.point[p];
    addTrack(g, h, end, s, pathColor);
    addTrack(g, h, between(h, l.point[map.crystals[i]], 0.95), s * 0.85, pathColor);
    if (l.mini) continue;
    for (let j = 0; j < 81; j++) {
      const a = rnd() * TAU,
        b = rnd() * 0.73 + 0.78;
      const x = h.x + cos(a) * s * b,
        y = h.y + sin(a) * s * b * 0.88;
      dot(g, x, y, s * (rnd() * 0.025 + 0.003), j % 4 ? pathColor + '4a' : speck + '61');
    }
  }
  const silo = siloAt(l, map);
  glow(g, silo.x, silo.y, s * 0.96, '#301828', 0.45, 0.76);
  for (const id of map.rocks) {
    if (id === (map.silo ?? map.rocks[0])) continue;
    const { x, y } = l.point[id];
    glow(g, x, y + s * 0.08, s * 0.74, '#20131d', 0.44, 0.78);
    for (let i = 0; i < 23; i++) {
      const a = rnd() * TAU,
        r = s * (rnd() * 0.39 + 0.33);
      dot(
        g,
        x + cos(a) * r,
        y + sin(a) * r * 0.8,
        rnd() * s * 0.029,
        i % 4 ? pathColor + '93' : speck + 'a1',
      );
    }
    const pick = (id + Math.floor(id / 9)) % 3;
    const size = s * (0.99 + rnd() * 0.13);
    glow(g, x + 0.14 * s, y + 0.127 * s, s * 0.62, '#221623', 0.64, 0.57);
    if (art.outcrops)
      g.drawImage(
        art.outcrops,
        pick * 256,
        materials[map.art] * 256,
        256,
        256,
        x - size * 0.5,
        y - size * 0.596,
        size,
        size,
      );
    else prop(g, 'rock' + materials[map.art], x, y + 0.04 * s, s * 1.048, id % 4);
  }
  for (const id of map.crystals) {
    const o = l.point[id];
    glow(g, o.x, o.y, s * 0.97, '#24661c', 0.5, 0.54);
    for (const side of [-1, 1]) {
      const x = o.x + (l.vertical ? 0.1 : 0.57) * side * s,
        y = o.y - (l.vertical ? 0.52 : 0.12) * s * side;
      prop(g, 'vein', x, y, 0.47 * s, id + side);
    }
  }
  for (let i = 0; i < 3; i++) platform(g, l, map, i, owners?.[i] ?? -1);
}
export function mine(g, l, c, team, t, active, raided, hasTruck = true, busy = false) {
  const { x, y } = l.point[c.cell],
    s = l.size;
  const r = active ? 1 : 0.57;
  prop(g, 'vein', x, y + 0.1 * s, s * r, c.cell);
  if (hasTruck && !l.mini) {
    const p = l.point[BASE[team]],
      a = dir(p, { x, y });
    const hauler = clamp((sin(t * 1.04 + team * 0.373) - 0.092) * 1.3),
      shift = raided ? 0.69 : busy ? 0.58 : 0.32 + 0.469 * (hauler * hauler * (3 - 2 * hauler));
    const dx = cos(a) * s,
      dy = 0.754 * sin(a) * s;
    const px = x - dx * shift,
      py = y - dy * shift;
    model(g, team, 6, px, py, s * 0.805, a);
    if (!raided) {
      for (let i = 0; i < 3; i++) {
        const k = (t * 0.91 + i / 3) % 1;
        const ex = px - 0.17 * dx + 0.18 * k * s,
          ey = py - 0.17 * dy - s * (0.21 + 0.34 * k);
        dot(g, ex, ey, s * (0.031 + 0.063 * k), 'rgba(63,65,66,' + 0.38 * (1 - k) + ')');
      }
    }
    if (!raided) {
      if (active)
        line(
          g,
          { x: px + dx * 0.25, y: py + dy * 0.25 },
          { x: x + 0.036 * s * cos(t * 4.2), y: y - 0.21 * s },
          '#dbff8da3',
          s * 0.017,
        );
    } else {
      label(g, '!', px, py - 0.34 * s, clamp(0.3 * s, 12, 28), '#ffc753', 3);
    }
  }
}
// A two-part launch cradle lets the warhead emerge from below deck without
// exposing the rear fins until the rail clears. All windows are in game time.
export function launcher(g, l, map, match) {
  const { x, y } = siloAt(l, map),
    s = l.size * 1.02;
  const team = match?.shot?.team ?? match?.leader ?? -1,
    rate = match?.charge ?? 0;
  const reload = match ? clamp(1 - (match.reload - match.time) / 4) : 1;
  prop(g, 'bunker', x, y, s);
  g.save();
  g.translate(x, y - s * 0.14);
  g.scale(1, 0.754);
  const r = 0.34 * s;
  if (team >= 0) {
    g.strokeStyle = tint(team);
    g.lineWidth = 0.054 * s;
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.stroke();
  }
  g.restore();
  if (!match?.shot && reload > 0.42) {
    const stage = 0.475 + rate * 0.46;
    const d = stage * clamp((reload - 0.42) / 0.44);
    g.save();
    g.beginPath();
    g.rect(x - 0.36 * s, y - 1.4 * s, s * 0.72, s * 1.347);
    g.clip();
    prop(g, 'missile', x, y + s * (0.74 - d), s);
    g.restore();
  }
  prop(g, 'lip', x, y, s);
}
export function drawMapPreview(canvas, map, example = false) {
  const width = canvas.clientWidth,
    height = canvas.clientHeight;
  if (!width || !height) return;
  const g = canvasSize(canvas, width, height);
  const l = new Layout(width, height, false, true);
  const owners = example ? [0, 0, 1] : undefined;
  ground(g, l, map, owners);
  for (let i = 0; i < 2; i++) {
    hardware(g, l, map, 0, i);
    mine(g, l, { cell: map.crystals[i] }, i, 0, true, false, false);
  }
  if (example) {
    launcher(g, l, map, { leader: 0, charge: 0.79, reload: 0, time: 17 });
    for (const [i, side] of owners.entries()) {
      const p = l.point[map.zones[i][0]];
      model(g, side, i === 0 ? 3 : 2, p.x, p.y, 0.89 * l.size, side ? 2.54 : 0.43);
    }
    relayFlags(g, l, map, owners);
    return;
  }
  launcher(g, l, map, null);
  for (let i = 0; i < 3; i++) {
    const p = center(l, map.zones[i]);
    label(g, RELAYS[i], p.x, p.y, clamp(0.56 * l.size, 11, 22), '#ffefc0', 2.85);
  }
}
