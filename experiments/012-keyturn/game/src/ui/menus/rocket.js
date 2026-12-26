// The title picture: a rocket in its shaft, the hill cut open from the side. Flat shapes in the tones of the campaign map.
const SKY = '#122a28', MOON = '#1a3834', RIDGES = ['#21433b', '#2e5145'], EARTH = ['#65866b', '#57785f', '#4a6a54', '#3e5c4a', '#30493c', '#23352c', 'var(--ground)'], TREE = ['#4a6a54', '#3e5c4a'];
const WALL = '#a9bcb1', WALL_LOW = '#7f9a88', RIB = '#1c3b36', CREAM = ['#f4ecd6', '#d6cbad'], RED = ['#ff4a2b', '#cf3519'];
const f = (n) => +n.toFixed(1);
const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
// A slow line across the screen, between -1 and 1.
const wave = (x, seed, len) => Math.sin(x / len + seed) * 0.6 + Math.sin((x / len) * 2.3 + seed * 1.7) * 0.28 + Math.sin((x / len) * 4.3 + seed * 2.9) * 0.12;
const poly = (pts, fill) => `<path d="M${pts.map(([x, y]) => f(x) + ' ' + f(y)).join('L')}Z" fill="${fill}"/>`;
const box = (x, y, w, h, fill, rx = 0) => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(rx)}" fill="${fill}"/>`;

// The hills, trees and layers of earth. The hill is level for `flat` on both sides of cx, where its top is, and falls by `drop` from there.
// r is the size of a tree. From `floor` down it is as plain as the page.
function land({ w, h, floor, cx, top, r, flat, drop }) {
  const len = Math.max(70, Math.min(150, w * 0.16));
  const hill = (x) => { const d = Math.abs(x - cx) - flat; return top + ease(d / (w * 0.36)) * drop + ease(d / 60) * wave(x, 1, len) * 7; };
  const below = (fn, fill) => { const pts = [[0, h]]; for (let x = 0; x <= w + 8; x += 8) pts.push([x, fn(x)]); return poly([...pts, [w + 8, h]], fill); };
  const last = EARTH.length - 1, earth = EARTH.map((fill, i) => below((x) => { const y = hill(x); return i ? y + (floor - 8 - y) * ((i - 0.35) / (last - 0.35)) + wave(x, i * 2.1, len * 0.8) * (floor - top) * 0.026 : y; }, fill)).join('');
  const ridges = below((x) => top - r * 0.9 + wave(x, 4, len * 1.1) * r * 0.45, RIDGES[0]) + below((x) => top + drop * 0.12 + wave(x, 7, len * 0.9) * r * 0.35, RIDGES[1]);
  const trees = [[-9.6, 0.6], [-9.1, 0.9], [-7.6, 0.7], [-7.1, 1.05], [-6.7, 0.75], [-5.6, 0.55], [-5.2, 0.85], [-4.1, 0.95], [-3.75, 0.65], [3.8, 0.8], [4.2, 1.05], [4.6, 0.7], [6.1, 0.6], [6.5, 0.9]]
    .map(([k, s]) => { const at = (d) => [cx + (k + s * d) * r, hill(cx + (k + s * d) * r) + 3], foot = at(0), tip = [foot[0], foot[1] - s * r]; return poly([tip, at(-0.28), foot], TREE[0]) + poly([tip, at(0.28), foot], TREE[1]); }).join('');
  return ridges + trees + earth;
}
// The land alone, for a page that has room at its lower edge.
export function landscape(w, h) {
  const r = Math.min(h * 0.24, w * 0.07), top = r * 1.4;
  return `<svg width="${w}" height="${h}">${land({ w, h, floor: h, cx: w * 0.7, top, r, flat: r * 2, drop: (h - top) * 0.42 })}</svg>`;
}

// w, h: the screen. floor: where the plain ground under the buttons begins. cx: the middle of the shaft. reach: how far
// the open lid may come from there. nose: the tip of the rocket.
export function rocketScene({ w, h, floor, cx, reach, nose, wide }) {
  nose = Math.round(nose);
  const r = Math.round(Math.min((floor - nose) * 0.118, w * 0.11, reach / 3.3)), room = r * 1.95, rim = r * 0.26, foot = Math.round(floor - 4 - rim * 1.5), tall = foot - nose, top = Math.round(nose + tall * 0.42);
  const ground = land({ w, h, floor, cx, top, r, flat: room * 1.7, drop: (floor - top) * (wide ? 0.42 : 0.3) });

  // The shaft, its rim and the two halves of its lid.
  const end = foot + rim * 0.55; let ribs = ''; for (let y = top + room * 0.75; y < end - room * 0.3; y += room * 0.62) ribs += box(cx - room, y, room * 2, room * 0.09, RIB);
  const lid = (s) => { const x = cx + s * (room + rim * 0.2), at = (a, b) => [x + s * (a * 0.5 + b * 0.866), top - rim * 0.3 + a * -0.866 + b * 0.5], l = room * 0.92, t = rim * 0.7; return poly([at(0, 0), at(l, 0), at(l, t), at(0, t)], WALL_LOW) + poly([at(0, t), at(l, t), at(l, t * 2), at(0, t * 2)], WALL); };
  const shaft = lid(-1) + lid(1) + box(cx - room - rim, top - rim * 0.4, (room + rim) * 2, end - top + rim * 1.4, WALL_LOW, rim * 0.5) + box(cx - room, top - rim * 0.5, room * 2, end - top + rim * 0.5, SKY) + ribs
    + [cx - room - rim * 1.8, cx + room].map((x) => box(x, top - rim * 0.5, rim * 1.8, rim * 1.1, WALL)).join('');

  // The rocket is one step darker on its right. wide(y) is how far it reaches from the middle.
  const chest = r * 3, tail = Math.round(foot - r * 0.55), edge = Math.round(cx + r * 0.28);
  const half = (y) => (y < nose + chest ? r * (1 - (1 - (y - nose) / chest) ** 2) : r - Math.max(0, y - tail) * 0.42);
  const part = (y0, y1, [light, dark]) => {
    const ys = []; for (let y = y0; y < y1; y += 2) ys.push(y); ys.push(y1); const right = ys.map((y) => [cx + half(y), y]);
    return poly([...right, ...ys.map((y) => [cx - half(y), y]).reverse()], light) + poly([...right.map(([x, y]) => [Math.max(edge, x), y]), [edge, y1], [edge, y0]], dark);
  };
  const rows = [nose, nose + r * 1.75, nose + r * 2.05, nose + r * 2.2, tail - r * 2.6, tail - r * 2.18, foot - r * 0.1].map(Math.round);
  const fin = (s) => poly([[cx + s * r * 0.9, tail - r * 1.9], [cx + s * r * 1.7, tail - r * 0.75], [cx + s * r * 1.7, foot], [cx + s * r * 0.8, tail - r * 0.1]], RED[s < 0 ? 0 : 1]);
  const rocket = box(cx - r * 0.62, foot - r * 0.2, r * 1.24, end - foot + r * 0.3, WALL_LOW) + fin(-1) + fin(1) + rows.slice(1).map((y, i) => part(rows[i], y, i % 2 ? CREAM : RED)).join('') + poly([[cx, tail - r * 1.9], [cx + r * 0.1, tail - r * 0.75], [cx + r * 0.1, foot], [cx - r * 0.1, foot], [cx - r * 0.1, tail - r * 0.75]], RED[0]);

  return `<svg width="${w}" height="${h}" aria-hidden="true">${box(0, 0, w, h, SKY)}<circle cx="${f(cx)}" cy="${f(nose + tall * 0.3)}" r="${f(tall * 0.31)}" fill="${MOON}"/>${ground}${shaft}${rocket}</svg>`;
}
