/* The floor: about eleven thousand mosaic stones on a canvas.
   A land's stones show its state: crimson when Roman, bare stone before, broken mortar after it falls.
   Nothing here knows the rules; game.js says what each land should look like. */

function makeFloor(canvas) {
  const [X0, Y0, X1, Y1] = TILES.frame;
  const ctx = canvas.getContext('2d');

  /* ---- unpack the stones ---- */
  const raw = atob(TILES.data), N = raw.length / 5;
  const x = new Float32Array(N), y = new Float32Array(N), a = new Float32Array(N), d = new Uint8Array(N), s = new Float32Array(N);
  const land = new Uint8Array(N), shade = new Float32Array(N), jit = new Float32Array(N * 8), beside = new Int8Array(N).fill(-1);
  for (let i = 0; i < N; i++) {
    const b = k => raw.charCodeAt(i * 5 + k);
    x[i] = X0 + (b(0) << 4 | b(1) >> 4) / 4095 * (X1 - X0);
    y[i] = Y0 + ((b(1) & 15) << 7 | b(2) >> 1) / 2047 * (Y1 - Y0);
    a[i] = ((b(2) & 1) << 5 | b(3) >> 3) / 64 * Math.PI / 2;
    d[i] = (b(3) & 7) << 3 | b(4) >> 5;
    s[i] = 4 + (b(4) & 31) / 31 * 10;
  }
  const span = {};
  { let i = 0; TILES.order.forEach((id, k) => { span[id] = [i, i + TILES.counts[k]]; land.fill(k, i, i += TILES.counts[k]); }); }
  let seed = 7;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < N; i++) {
    shade[i] = rnd();
    for (let k = 0; k < 8; k++) jit[i * 8 + k] = 0.84 + rnd() * 0.2;       // hand-cut corners
  }

  /* which land lies across the border from each edge stone, so walls can follow the frontier */
  {
    const cell = 18, grid = new Map(), key = (u, v) => (u + 50) * 1000 + v + 50;
    for (let i = 0; i < N; i++) { const k = key(Math.floor(x[i] / cell), Math.floor(y[i] / cell)); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
    for (let i = 0; i < N; i++) {
      if (land[i] < 2 || d[i] > 14) continue;
      let best = 1e9;
      for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const j of grid.get(key(Math.floor(x[i] / cell) + u, Math.floor(y[i] / cell) + v)) || []) {
        if (land[j] === land[i]) continue;
        const q = (x[i] - x[j]) ** 2 + (y[i] - y[j]) ** 2;
        if (q < best) { best = q; beside[i] = land[j]; }
      }
    }
  }

  /* ---- colours ---- */
  const hex = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16));
  const mix = (p, q, t) => p.map((v, k) => v + (q[k] - v) * t);
  const css = c => `rgb(${c.map(v => Math.round(Math.max(0, Math.min(255, v)))).join(',')})`;
  const DAY = { grout: '#2b2529', foam: '#a9dcd0', shallow: '#4fa7a6', deep: '#0f5566', stone: '#d3d0c9', stone2: '#bdb9b1', rome: '#9c1c36', rome2: '#7d1430', rim: '#d8626f', ruin: '#8d8279', wall: '#f7f3ea', gold: '#f0b93a' };
  const NIGHT = { grout: '#151215', foam: '#5fa39c', shallow: '#2c7478', deep: '#0b3743', stone: '#4a474b', stone2: '#3b383d', rome: '#a21f3a', rome2: '#7a142f', rim: '#d65f6d', ruin: '#544c48', wall: '#e9e2d4', gold: '#eab23a' };
  let C = {};
  const setNight = on => { for (const k in DAY) C[k] = hex((on ? NIGHT : DAY)[k]); grout = css(C.grout); };
  let grout = '#222';

  /* look[id] = { roman, ruin, health 0-3, walls 0-3, city 0-3 } */
  const look = {};
  for (const id of TILES.order) look[id] = { roman: false, ruin: false, health: 3, walls: 0, city: 0 };
  const isRoman = k => k >= 2 && look[TILES.order[k]].roman;

  /* colour of one stone, or null where a stone is missing */
  const colour = i => {
    const k = land[i], t = shade[i];
    if (k === 0) {
      const z = d[i];
      const c = z < 5 ? mix(C.foam, C.shallow, t * 0.55) : z < 13 ? mix(C.shallow, C.deep, 0.12 + t * 0.35) : mix(C.shallow, C.deep, Math.min(1, 0.55 + z / 130 + t * 0.4));
      return css(c);
    }
    const l = look[TILES.order[k]];
    if (k === 1 || (!l.roman && !l.ruin)) return css(mix(C.stone, C.stone2, t * 0.85 + (d[i] < 7 ? 0.25 : 0)));
    if (l.ruin) return t < 0.42 ? null : css(mix(C.ruin, mix(C.rome2, C.ruin, 0.6), t > 0.86 ? 1 : 0.15 * t));
    if (l.health < 3 && (t * 7.3) % 1 < (3 - l.health) * 0.24) return null;
    if (l.walls && beside[i] > 0 && !isRoman(beside[i]) && d[i] < 4 + l.walls * 5) return css(mix(C.wall, C.stone2, (t * 5.1) % 1 < 0.28 ? 0.9 : t * 0.15));
    if (d[i] < 5) return css(mix(C.rim, C.rome, t * 0.45));
    if (l.city && (t * 11.7) % 1 < l.city * 0.07) return css(mix(C.gold, C.rim, t * 0.3));
    return css(mix(C.rome, C.rome2, t));
  };

  /* ---- drawing ---- */
  let W = 0, H = 0, dpr = 1, k = 1, ky = 1, ox = 0, oy = 0;       // k across, ky down: a narrow screen gets a taller map
  const toScreen = (u, v) => [u * k + ox, v * ky + oy];
  const toMap = (px, py) => [(px - ox) / k, (py - oy) / ky];

  const stone = (i, fill, squash = 1) => {
    const h = s[i] * 0.47 * dpr, cx = (x[i] * k + ox) * dpr, cy = (y[i] * ky + oy) * dpr, ca = Math.cos(a[i]) * h, sa = Math.sin(a[i]) * h, j = i * 8;
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let q = 0; q < 4; q++) {
      const px = (q === 0 || q === 3 ? -1 : 1) * jit[j + q * 2] * squash, py = (q < 2 ? -1 : 1) * jit[j + q * 2 + 1];
      const X = cx + (px * ca - py * sa) * k, Y = cy + (px * sa + py * ca) * ky;
      q ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
    }
    ctx.fill();
  };
  const bed = i => {                             // clear the mortar under a stone before redrawing it
    const h = s[i] * 0.56 * dpr, cx = (x[i] * k + ox) * dpr, cy = (y[i] * ky + oy) * dpr, ca = Math.cos(a[i]) * h, sa = Math.sin(a[i]) * h;
    ctx.fillStyle = grout;
    ctx.beginPath();
    ctx.moveTo(cx + (sa - ca) * k, cy - (sa + ca) * ky); ctx.lineTo(cx + (ca + sa) * k, cy + (sa - ca) * ky); ctx.lineTo(cx + (ca - sa) * k, cy + (sa + ca) * ky); ctx.lineTo(cx - (ca + sa) * k, cy + (ca - sa) * ky);
    ctx.fill();
  };
  const seen = i => { const X = x[i] * k + ox, Y = y[i] * ky + oy; return X > -12 && Y > -12 && X < W + 12 && Y < H + 12; };

  const now = new Array(N);                      // colour each stone shows at the moment
  const paint = () => {
    ctx.fillStyle = grout;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    turning.clear();
    for (let i = 0; i < N; i++) { now[i] = colour(i); if (now[i] && seen(i)) stone(i, now[i]); }
    if (ox + X0 * k > 1) border();
  };
  const border = () => {                         // a wide, low window leaves room at the sides: there the floor gets a plain border, as Roman floors have
    const edge = ox + (X0 + 2) * k, q = 10 * k, g = Math.max(1, k * 1.3);
    for (const right of [false, true]) {
      ctx.fillStyle = grout; ctx.fillRect(right ? (W - edge) * dpr : 0, 0, edge * dpr, canvas.height);
      for (let c = 0; c * q < edge; c++) for (let r = 0; r * q < H; r++) {
        const j = (r * 13 + c * 71 + right * 31) % N, t = shade[j], px = edge - (c + 1) * q, w = (q - g) * jit[j * 8], h = (q - g) * jit[j * 8 + 1];
        ctx.fillStyle = css(c === 1 ? mix(C.rome, C.rome2, t) : c < 3 ? mix(C.wall, C.stone2, t * 0.3) : mix(C.shallow, C.deep, 0.5 + t * 0.4));
        ctx.fillRect((right ? W - px - q + g / 2 : px + g / 2) * dpr, (r * q + g / 2) * dpr, w * dpr, h * dpr);
      }
    }
  };

  /* stones that are being turned over: i -> { at, from, to } */
  const turning = new Map();
  let clock = 0;
  const touch = (id, origin, speed = 420) => {   // re-lay every stone of a land whose colour has changed
    const [p, q] = span[id];
    for (let i = p; i < q; i++) {
      const to = colour(i);
      if (to === now[i] && !turning.has(i)) continue;
      const r = origin ? Math.hypot(x[i] - origin[0], y[i] - origin[1]) : 0;
      turning.set(i, { at: clock + r / speed + shade[i] * 0.16, from: now[i], to });
      now[i] = to;
    }
  };
  const tick = (dt, onLand) => {
    clock += dt;
    for (const [i, t] of turning) {
      if (clock < t.at) continue;
      const p = Math.min(1, (clock - t.at) / 0.34);
      if (seen(i)) {
        bed(i);
        const c = p < 0.5 ? t.from : t.to;
        if (c) stone(i, c, Math.max(0.06, Math.abs(Math.cos(p * Math.PI))));
      }
      if (p === 1) { turning.delete(i); if (onLand) onLand(x[i], y[i], t.from, t.to); }
    }
  };

  const resize = (w, h, view, stretch = 1, fill = false) => {      // view: what must be seen. fill: leave no room at the sides, even if the top and the foot are cut off
    W = w; H = h;
    dpr = Math.min(window.devicePixelRatio || 1, w > 1100 ? 1.75 : 2.5);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    const [u0, v0, u1, v1] = view;
    k = Math.max(Math.min(w / (u1 - u0), h / (v1 - v0)), Math.min(w / (X1 - X0), fill ? 1e9 : h / (v1 - v0) * 1.06));
    ky = Math.max(Math.min(h / (v1 - v0), k * stretch), h / (Y1 - Y0));       // never show past the last row of stones
    if (ky > k * stretch) k = ky / stretch;
    if (ky < k) ky = k;
    ox = w > (X1 - X0) * k ? (w - (X0 + X1) * k) / 2 : Math.min(-X0 * k, Math.max(w - X1 * k, (w - (u0 + u1) * k) / 2)); oy = Math.min(-Y0 * ky, Math.max(h - Y1 * ky, (h - (v0 + v1) * ky) / 2));
    paint();
  };

  return {
    look, touch, tick, resize, paint, toScreen, toMap, setNight,
    get scale() { return k; },
    get busy() { return turning.size > 0; },
    stonesOf: id => { const [p, q] = span[id], out = []; for (let i = p; i < q; i++) out.push([x[i], y[i], s[i], now[i]]); return out; },
    landAt: (u, v) => {                          // the land under a point on the map, or null
      let best = 200, hit = null;
      for (let i = span.OUT[0]; i < N; i++) { const q = (x[i] - u) ** 2 + (y[i] - v) ** 2; if (q < best) { best = q; hit = land[i]; } }
      return hit > 1 ? TILES.order[hit] : null;
    },
  };
}
