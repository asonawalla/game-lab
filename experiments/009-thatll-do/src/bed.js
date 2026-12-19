/* bed.js: the last picture. All day the player has been a small felt dog on a quilt; here is the bed the quilt is on, the
   room the bed is in, and the dog who has been asleep at the foot of it the whole time.
   Everything is in world units (one is about half a millimetre of the real room). Nothing here knows about the game. */
'use strict';
const Bed = (() => {
  const steps = [], SHEETS = [], art = {}, tmp = {}; let ready = false;

  // ---------------------------------------------------------------- sheets: canvases that know where in the world they belong
  const sheet = (x, y, w, h, S, scrap) => { const img = mk(w * S, h * S), c = img.getContext('2d'); c.scale(S, S); c.translate(-x, -y); const o = { img, c, x, y, w: img.width / S, h: img.height / S, S, lo: [] }; if (!scrap) SHEETS.push(o); return o; };
  /* Wool must not shimmer when it is seen from far away, so every picture keeps copies of itself at a half, a quarter and an eighth, and the nearest one is drawn.
     Never ask the live canvas for 'high' smoothing instead: the browser would make such copies again for every frame, which took 50 to 100 ms. */
  const shrink = o => { let a = o.img; for (let i = 0; i < 3 && a.width > 90; i++) { const b = mk(a.width / 2, a.height / 2), x = b.getContext('2d'); x.drawImage(a, 0, 0, b.width, b.height); o.lo.push(b); a = b; } return o; };
  const scaleOf = c => { const m = c.getTransform(); return Math.hypot(m.a, m.b); };
  const pick = (c, o) => { let k = scaleOf(c) / o.S, a = o.img; for (const b of o.lo) { if (k >= .55) break; a = b; k *= 2; } return a; };
  const lay = (c, o) => c.drawImage(pick(c, o), o.x, o.y, o.w, o.h);
  const SPOT = mk(1, 1).getContext('2d'), settle = o => SPOT.drawImage(o.img, 0, 0, 1, 1, 0, 0, 1, 1); // browsers put painting off until somebody looks; looking after every step keeps the steps equally short

  // ---------------------------------------------------------------- light on soft things
  const unit = v => { const l = Math.hypot(...v); return v.map(q => q / l); }, LAMP = unit([-.56, -.62, .56]), FILL = [.35, .62, .7];
  /* Light and shade and nothing else, from a height for every point. Laid over printed cotton it makes the cotton rise. */
  const W3 = t => [(1 - t) * (1 - t) * (1 - t) / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, t * t * t / 6]; // how much the four nearest points of a grid count, for a surface without corners
  function finer(C, x, y, N, M, u) { // a coarse grid of heights {z, nx, ny, x, y, g}, read off smoothly on a fine one
    const at = (o, p, n, m) => { const r = []; for (let i = 0; i < n; i++) { const q = clamp((p + (i - .5) * u - o) / C.g, 1, m - 2.001), k = Math.floor(q); r.push([k - 1, ...W3(q - k)]); } return r; }, A = at(C.x, x, N, C.nx), B = at(C.y, y, M, C.ny), row = new Float32Array(N * C.ny), out = new Float32Array(N * M);
    for (let j = 0; j < C.ny; j++) for (let i = 0; i < N; i++) { const [k, a, b, c, d] = A[i], n = j * C.nx + k; row[j * N + i] = C.z[n] * a + C.z[n + 1] * b + C.z[n + 2] * c + C.z[n + 3] * d; }
    for (let j = 0; j < M; j++) { const [k, a, b, c, d] = B[j]; for (let i = 0; i < N; i++) { const n = k * N + i; out[j * N + i] = row[n] * a + row[n + N] * b + row[n + 2 * N] * c + row[n + 3 * N] * d; } } return out;
  }
  function relief(x, y, w, h, S, H, o = {}) { // H: a function of x and y, or a coarse grid
    const s = sheet(x, y, w, h, S, o.scrap), W = s.img.width, Q = s.img.height, N = W + 2, u = 1 / S, z = H.z ? finer(H, x, y, N, Q + 2, u) : new Float32Array(N * (Q + 2)), im = s.c.createImageData(W, Q); if (!H.z) for (let j = 0; j < Q + 2; j++) for (let i = 0; i < N; i++) z[j * N + i] = H(x + (i - .5) * u, y + (j - .5) * u);
    if (!o.press) { shade(z, N, W, Q, S, im.data, o); s.c.putImageData(im, 0, 0); return s; }
    const e = sheet(x, y, w, h, S, o.scrap), jm = e.c.createImageData(W, Q); shade(z, N, W, Q, S, im.data, o, jm.data); s.c.putImageData(im, 0, 0); e.c.putImageData(jm, 0, 0); return { hi: s, lo: e, mode: o.tint && !o.dodge ? 'source-over' : 'color-dodge' };
  }
  const press = (c, o) => { c.save(); c.globalCompositeOperation = 'multiply'; lay(c, o.lo); c.globalCompositeOperation = o.mode || 'color-dodge'; lay(c, o.hi); c.restore(); }; // light and dark put into the cloth, not onto it: a red patch gets a brighter red and a deeper red, never grey
  function shade(z, N, W, Q, S, d, o, e) { // o: {hi, lo: how strong the light and the dark are, crease: extra dark in the valleys, crest: extra light along the tops, cast: how dark a shadow the high parts throw, k: steepness}. With e the dark goes there, for press()
    const g = S * .5 * (o.k || 1), hi = 255 * (o.hi === undefined ? 1 : o.hi), lo = 255 * (o.lo === undefined ? 1 : o.lo), cr = (o.crease || 0) * S, ct = (o.crest || 0) * S, F = LAMP[2], back = o.cast ? [50, 95, 150, 220, 310].filter(m => m * S > .9) : null; const tint = o.tint || [120, 105, 80]; let lx = LAMP[0], ly = LAMP[1]; // from: where the lamp stands, in grid steps; without it the light is the same everywhere
    let sh = null; if (back) { // is there anything high between here and the lamp? Worked out first and blurred a little, because shadows on cloth have no edges
      sh = new Float32Array(W * Q); for (let j = 0; j < Q; j++) for (let i = 0; i < W; i++) {
        if (o.from) { const ex = o.from[0] - i, ey = o.from[1] - j, l = .835 / (Math.hypot(ex, ey) || 1); lx = ex * l; ly = ey * l; } const a = z[(j + 1) * N + i + 1]; let s = 0;
        for (const m of back) { const I = i + 1 + Math.round(lx * 1.2 * m * S), J = j + 1 + Math.round(ly * 1.2 * m * S); if (I < 0 || J < 0 || I >= N || J >= Q + 2) break; const e = (z[J * N + I] - a) / m - .34; if (e > s) s = e; } sh[j * W + i] = Math.min(.5, s);
      }
      const R = Math.max(1, Math.round(34 * S)), row = new Float32Array(Math.max(W, Q)); for (const [n, m, p, q] of [[Q, W, W, 1], [W, Q, 1, W]]) for (let j = 0; j < n; j++) { let s = 0; const at = k => sh[j * p + clamp(k, 0, m - 1) * q]; for (let k = -R; k <= R; k++) s += at(k); for (let k = 0; k < m; k++) { row[k] = s / (2 * R + 1); s += at(k + R + 1) - at(k - R); } for (let k = 0; k < m; k++) sh[j * p + k * q] = row[k]; }
    }
    for (let j = 0; j < Q; j++) for (let i = 0; i < W; i++) {
      const a = (j + 1) * N + i + 1, dx = (z[a + 1] - z[a - 1]) * g, dy = (z[a + N] - z[a - N]) * g, p = (j * W + i) * 4; if (o.from) { const ex = o.from[0] - i, ey = o.from[1] - j, l = .835 / (Math.hypot(ex, ey) || 1); lx = ex * l; ly = ey * l; } let v = (-dx * lx - dy * ly + F) / Math.sqrt(dx * dx + dy * dy + 1) - F; if (cr) { const l = z[a + 1] + z[a - 1] + z[a + N] + z[a - N] - 4 * z[a]; v -= l > 0 ? l * cr : l * ct; }
      if (sh) { const s = sh[j * W + i]; v = (v > 0 ? v * Math.max(0, 1 - s * 5) : v * (1 - s)) - s * o.cast; }
      if (e) { if (v > 0) { d[p] = tint[0]; d[p + 1] = tint[1]; d[p + 2] = tint[2]; d[p + 3] = Math.min(235, v * hi); e[p + 3] = 0; } else { d[p + 3] = 0; e[p] = 62; e[p + 1] = 40; e[p + 2] = 86; e[p + 3] = Math.min(225, -v * lo); } }
      else if (v > 0) { d[p] = 255; d[p + 1] = 238; d[p + 2] = 206; d[p + 3] = Math.min(215, v * hi); } else { d[p] = 22; d[p + 1] = 8; d[p + 2] = 34; d[p + 3] = Math.min(215, -v * lo); }
    }
  }
  const bump = u => u >= 1 ? 0 : (1 - u * u) * (1 - u * u);
  const seg = (px, py, a, b, c, d) => { const ex = c - a, ey = d - b, t = clamp(((px - a) * ex + (py - b) * ey) / (ex * ex + ey * ey || 1)); return [Math.hypot(px - a - ex * t, py - b - ey * t), t]; };
  const folds = (list, x, y) => { // soft creases: [x1, y1, x2, y2, width, height]
    let h = 0; for (const f of list) { const m = f[4] * 1.9; if (f.x0 === undefined) { f.x0 = Math.min(f[0], f[2]) - m; f.x1 = Math.max(f[0], f[2]) + m; f.y0 = Math.min(f[1], f[3]) - m; f.y1 = Math.max(f[1], f[3]) + m; } if (x < f.x0 || x > f.x1 || y < f.y0 || y > f.y1) continue; const [d, t] = seg(x, y, f[0], f[1], f[2], f[3]); if (d < m) h += f[5] * Math.exp(-d * d / (f[4] * f[4] * .5)) * Math.pow(Math.sin(Math.PI * clamp(t * .94 + .03)), .7); } return h;
  };
  const grid = (x, y, w, h, g, f) => { const nx = Math.ceil(w / g) + 4, ny = Math.ceil(h / g) + 4, C = { z: new Float32Array(nx * ny), nx, ny, x: x - g * 1.5, y: y - g * 1.5, g }; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) C.z[j * nx + i] = f(C.x + i * g, C.y + j * g); return C; }; // heights on a coarse grid, the kind relief() takes
  function wales(C, list) { // long soft folds in it: [from x, y, bending towards x, y, to x, y, half width, height]. Easy on the side of the lamp and steeper on the other, coming and going so slowly that nobody can say where they begin
    const { z, nx, ny, g } = C, near = (v, o, n) => clamp(Math.round((v - o) / g), 0, n - 1);
    for (const [a, b, p, q, e, f, w, h] of list) {
      const P = [], m = w * 2.2; for (let i = 0; i <= 6; i++) { const t = i / 6, u = 1 - t; P.push([u * u * a + 2 * u * t * p + t * t * e, u * u * b + 2 * u * t * q + t * t * f]); } const X = P.map(v => v[0]), Y = P.map(v => v[1]), i0 = near(Math.min(...X) - m, C.x, nx), i1 = near(Math.max(...X) + m, C.x, nx), j0 = near(Math.min(...Y) - m, C.y, ny), j1 = near(Math.max(...Y) + m, C.y, ny);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = C.x + i * g, y = C.y + j * g; let best = m, t = 0, lit = true; for (let k = 0; k < 6; k++) { const A = P[k], B = P[k + 1], [d, v] = seg(x, y, A[0], A[1], B[0], B[1]); if (d < best) { best = d; t = (k + v) / 6; const u = A[1] - B[1], o = B[0] - A[0]; lit = ((x - A[0]) * u + (y - A[1]) * o) * (u * LAMP[0] + o * LAMP[1]) > 0; } }
        if (best < m) { const r = best / (w * (.7 + .4 * t)) * (lit ? .9 : 1.5); z[j * nx + i] += h * Math.exp(-r * r) * Math.pow(Math.sin(Math.PI * Math.pow(t, .75)), 1.5); }
      }
    } return C;
  }
  function smear(img, r) { // blur a small picture in place, twice over
    const x = img.getContext('2d'), W = img.width, H = img.height, im = x.getImageData(0, 0, W, H), a = im.data, b = new Float32Array(Math.max(W, H)), n = 2 * r + 1;
    for (let pass = 0; pass < 2; pass++) for (let ch = 3; ch < 4; ch++) { // only the alpha: shadows are all one colour
      for (let j = 0; j < H; j++) { let s = 0; for (let i = -r; i <= r; i++) s += a[(j * W + clamp(i, 0, W - 1)) * 4 + ch]; for (let i = 0; i < W; i++) { b[i] = s / n; s += a[(j * W + Math.min(W - 1, i + r + 1)) * 4 + ch] - a[(j * W + Math.max(0, i - r)) * 4 + ch]; } for (let i = 0; i < W; i++) a[(j * W + i) * 4 + ch] = b[i]; }
      for (let i = 0; i < W; i++) { let s = 0; for (let j = -r; j <= r; j++) s += a[(clamp(j, 0, H - 1) * W + i) * 4 + ch]; for (let j = 0; j < H; j++) { b[j] = s / n; s += a[(Math.min(H - 1, j + r + 1) * W + i) * 4 + ch] - a[(Math.max(0, j - r) * W + i) * 4 + ch]; } for (let j = 0; j < H; j++) a[(j * W + i) * 4 + ch] = b[j]; }
    }
    for (let i = 0; i < a.length; i += 4) { a[i] = 22; a[i + 1] = 8; a[i + 2] = 31; } x.putImageData(im, 0, 0);
  }
  const shadow = (x, y, w, h, S, r, draw, scrap) => { const o = sheet(x, y, w, h, S, scrap); o.c.fillStyle = o.c.strokeStyle = '#16081f'; draw(o.c); smear(o.img, r); return o; }; // a soft shadow: drawn very small, then smeared
  const under1 = (c, b, dx, dy, r, a, draw) => { const o = shadow(b[0] + dx, b[1] + dy, b[2], b[3], .08, r, g => { g.translate(dx, dy); draw(g); }, true); c.save(); c.globalAlpha *= a; lay(c, o); c.restore(); }; // the same for something about to be painted on top: b is the box it has to fit into
  const soft = (c, p, n, dx, dy, a) => { for (let i = 0; i < n; i++) { c.save(); c.translate(dx * (i + 1) / n, dy * (i + 1) / n); trace(c, p); c.fillStyle = INKY + a + ')'; c.fill(); c.restore(); } }; // a quick soft shadow for something about to be painted on top

  // ---------------------------------------------------------------- bodies, and the coats on them
  /* A body is a string of overlapping balls, seen from above: bones {x1,y1,r1,x2,y2,r2,z1,z2}. From them comes a height for every
     point, so light falls on it properly, and the way the coat lies: along the bone, from its first end to its last. */
  const bone = (x1, y1, r1, x2, y2, r2, z1 = 0, z2 = z1, o = {}) => Object.assign({ x1, y1, r1, x2, y2, r2, z1, z2 }, o);
  function chain(pts, o) { const r = [], d = []; let L = 0, s = 0; for (let i = 1; i < pts.length; i++) { d.push(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); L += d[i - 1]; } for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; r.push(bone(a[0], a[1], a[2], b[0], b[1], b[2], a[3] || 0, b[3] || 0, Object.assign({ s0: s / L, s1: (s + d[i - 1]) / L }, o))); s += d[i - 1]; } return r; }
  function field(bones, X, Y, W, H, g = 8, K = 60) {
    const nx = Math.ceil(W / g) + 1, ny = Math.ceil(H / g) + 1, N = nx * ny, z = new Float32Array(N).fill(-999), u = new Float32Array(N), v = new Float32Array(N), s = new Float32Array(N), w = new Float32Array(N);
    for (const b of bones) {
      const R = Math.max(b.r1, b.r2), ex = b.x2 - b.x1, ey = b.y2 - b.y1, L2 = ex * ex + ey * ey || 1, L = Math.sqrt(L2), i0 = Math.max(0, Math.floor((Math.min(b.x1, b.x2) - R - X) / g)), i1 = Math.min(nx - 1, Math.ceil((Math.max(b.x1, b.x2) + R - X) / g)), j0 = Math.max(0, Math.floor((Math.min(b.y1, b.y2) - R - Y) / g)), j1 = Math.min(ny - 1, Math.ceil((Math.max(b.y1, b.y2) + R - Y) / g));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = X + i * g, py = Y + j * g, t = clamp(((px - b.x1) * ex + (py - b.y1) * ey) / L2), r = lerp(b.r1, b.r2, t), dx = px - b.x1 - ex * t, dy = py - b.y1 - ey * t, d2 = dx * dx + dy * dy; if (d2 >= r * r) continue;
        const h = lerp(b.z1, b.z2, t) + Math.sqrt(r * r - d2), n = j * nx + i, m = z[n], k = Math.max(K - Math.abs(m - h), 0) / K, q = ((1 - Math.sqrt(d2) / r) + .02) * (b.pull || 1); z[n] = Math.max(m, h) + (m > -900 ? k * k * K * .25 : 0);
        u[n] += ex / L * q; v[n] += ey / L * q; s[n] += lerp(b.s0 || 0, b.s1 || 0, t) * q; w[n] += q;
      }
    }
    for (let n = 0; n < N; n++) if (w[n]) { const l = Math.hypot(u[n], v[n]) || 1; u[n] /= l; v[n] /= l; s[n] /= w[n]; } else z[n] = -140; // outside is far below, so the rim always turns away from us
    const F = { X, Y, W, H, g, nx, ny, z, u, v, s, w };
    F.n = (x, y) => { const i = clamp(Math.round((x - X) / g), 0, nx - 1), j = clamp(Math.round((y - Y) / g), 0, ny - 1); return j * nx + i; };
    F.up = n => { const i = n % nx, j = (n - i) / nx, a = i ? n - 1 : n, b = i < nx - 1 ? n + 1 : n, c = j ? n - nx : n, d = j < ny - 1 ? n + nx : n, dx = (z[b] - z[a]) / (2 * g), dy = (z[d] - z[c]) / (2 * g), l = Math.hypot(dx, dy, 1); return [-dx / l, -dy / l, 1 / l]; };
    F.at = floor => (x, y) => { const i = (x - X) / g, j = (y - Y) / g; if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return floor; const a = Math.floor(i), q = Math.floor(j), n = q * nx + a, e = k => Math.max(floor, z[k]); return lerp(lerp(e(n), e(n + 1), i - a), lerp(e(n + nx), e(n + nx + 1), i - a), j - q); };
    return F;
  }
  const ramp = (stops, n = 48) => { const r = []; for (let i = 0; i < n; i++) { const t = i / (n - 1) * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(t)); r.push(mix(stops[k], stops[k + 1], t - k)); } const f = v => r[clamp(Math.round(v * (n - 1)), 0, n - 1)], a = r.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))); f.rgb = v => a[clamp(Math.round(v * (n - 1)), 0, n - 1)]; return f; };
  const ease2 = k => k * k * (3 - 2 * k), sm = (a, b, v) => ease2(clamp((v - a) / (b - a)));
  const balls = (c, bones, grow = 0) => { c.beginPath(); for (const b of bones) { const n = Math.max(1, Math.ceil(Math.hypot(b.x2 - b.x1, b.y2 - b.y1) / 14)); for (let i = 0; i <= n; i++) { const t = i / n, x = lerp(b.x1, b.x2, t), y = lerp(b.y1, b.y2, t), r = Math.max(1, lerp(b.r1, b.r2, t) + grow); c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU); } } };
  const fillBalls = (c, bones, col, grow = 0) => { balls(c, bones, grow); c.fillStyle = col; c.fill(); };
  const dim = (c, bones, dx, dy, size, a) => { c.save(); c.translate(dx, dy); for (let i = 0; i < 8; i++) fillBalls(c, bones, 'rgba(16,6,24,' + a / 5 + ')', -size * .5 + i / 7 * size * 1.5); c.restore(); }; // the soft dark a thing leaves on whatever it lies against
  const taper = (c, p, w, col) => { const n = p.length, A = [], B = []; for (let i = 0; i < n; i++) { const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, q = w * .5 * Math.pow(Math.sin((i + .5) / n * Math.PI), .6); A.push([p[i][0] - (b[1] - a[1]) / l * q, p[i][1] + (b[0] - a[0]) / l * q]); B.unshift([p[i][0] + (b[1] - a[1]) / l * q, p[i][1] - (b[0] - a[0]) / l * q]); } trace(c, A.concat(B)); c.fillStyle = col; c.fill(); }; // a line that is thick in the middle and gone at the ends
  const clay = (c, F, bones, grow, paint) => { // a body without its coat: smooth light and shade. One dot of colour for every point of the field, drawn large
    const s = mk(F.nx, F.ny), x = s.getContext('2d'), im = x.createImageData(F.nx, F.ny), d = im.data; for (let n = 0; n < F.nx * F.ny; n++) { const q = paint(F.up(n), n), p = n * 4; d[p] = q[0]; d[p + 1] = q[1]; d[p + 2] = q[2]; d[p + 3] = 255; } x.putImageData(im, 0, 0);
    c.save(); balls(c, bones, grow); c.clip(); c.drawImage(s, F.X - F.g / 2, F.Y - F.g / 2, F.nx * F.g, F.ny * F.g); c.restore();
  };

  /* A coat is made of locks, each thick a little way up and gone at the tip, like a blade of grass. Long ones lie in tufts. They are put on from the tail forwards, so that every row covers the roots of the row behind it. */
  function lock(c, x, y, u, v, L, w, b) { const p = -v, q = u, mx = x + u * L * .36 + p * b * .13, my = y + v * L * .36 + q * b * .13; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(mx + p * w * 2.1, my + q * w * 2.1, x + u * L + p * b, y + v * L + q * b); c.quadraticCurveTo(mx - p * w * 2.1, my - q * w * 2.1, x, y); }
  function tufts(F, step, seed, mess = .05) { // where they are rooted: [x, y, place in the field, order, a number of their own]
    const R = rng(seed), l = []; let odd = 0; for (let y = F.Y; y < F.Y + F.H; y += step * .86, odd ^= 1) for (let x = F.X + odd * step / 2; x < F.X + F.W; x += step) { const px = x + (R() - .5) * step * .8, py = y + (R() - .5) * step * .8, n = F.n(px, py), id = Math.floor(R() * 1e9), r = R(); if (F.w[n]) l.push([px, py, n, F.s[n] + .16 * (1 - F.up(n)[2]) + (r - .5) * mess, id]); }
    return l.sort((a, b) => b[3] - a[3]);
  }
  /* o: {L: how long, W: half as wide as a tuft, m: locks in a tuft, w: half as wide as a lock, out: how much they fall away from the spine, vary, ink(up, lighter or darker, n, chance): the colour, or '' for none} */
  function comb(c, F, list, i0, i1, o) {
    for (let i = i0; i < Math.min(i1, list.length); i++) {
      const [x, y, n, , id] = list[i], R = rng(id), up = F.up(n), a = Math.sin(x * .011 + y * .007) * .2 + Math.sin(y * .019 - x * .008 + 2) * .16 + (R() - .5) * (o.turn || .22), ca = Math.cos(a), sa = Math.sin(a), ow = o.out.call ? o.out(n) : o.out, fu = F.u[n] + up[0] * ow, fv = F.v[n] + up[1] * ow, fl = Math.hypot(fu, fv) || 1, u = (fu * ca - fv * sa) / fl, v = (fu * sa + fv * ca) / fl;
      const k = o.size ? o.size(n, up) : 1, L = o.L * k * (.85 + R() * .3), W = o.W * (.5 + k * .5), bow = (R() - .5) * L * .5, lit = u * LAMP[1] - v * LAMP[0] > 0 ? 1 : -1, V = (R() - .5) * .08, q = R();
      const deep = o.ink(up, V - .07, n, q); if (deep) for (const e of [-.62, .62, 0]) { lock(c, x + 2 - v * e * W, y + 3 + u * e * W, u + v * e * W * .4 / L, v - u * e * W * .4 / L, L * (.95 - Math.abs(e) * .3), W * .17, bow); c.fillStyle = deep; c.fill(); }
      for (let j = 0; j < o.m; j++) { const e = R() * 2 - 1, r = R(), r2 = R(), r3 = R(), len = L * (1 - .35 * e * e) * (.58 + .45 * r2), back = r3 * L * .3 - L * .06, pin = (e * W * .42 + (r3 - .5) * 22) / L, col = o.ink(up, V + e * lit * .05 + (r - .5) * o.vary, n, r3); if (!col) continue; lock(c, x - v * e * W - u * back, y + u * e * W - v * back, u + v * pin, v - u * pin, len + back * .6, o.w * (.65 + r * .6), bow * (.5 + r2 * .6)); c.fillStyle = col; c.fill(); }
    }
  }
  function roots(F, o) { // the same for a short coat, where every lock is on its own: [x, y, place in the field, order, three chances]
    const R = rng(o.seed || 1), list = [], st = o.step || 7; for (let y = F.Y; y < F.Y + F.H; y += st) for (let x = F.X; x < F.X + F.W; x += st) { const px = x + (R() - .5) * st * 1.6, py = y + (R() - .5) * st * 1.6, n = F.n(px, py); if (!F.w[n]) continue; list.push([px, py, n, F.s[n] + (R() - .5) * (o.mess || .05), R(), R(), R()]); }
    return list.sort((a, b) => b[3] - a[3]);
  }
  function pelt(c, F, list, o) { // o: {L, w, fan, vary, out, ink, tidy: keep it inside the outline}
    for (const [x, y, n, , r1, r2, r3] of list) {
      const up = F.up(n), col = o.ink(up, (r2 - .5) * o.vary, n, r3, x, y); if (!col) continue; const a = (r1 - .5) * o.fan, ca = Math.cos(a), sa = Math.sin(a), fu = F.u[n] + up[0] * (o.out || 0), fv = F.v[n] + up[1] * (o.out || 0), fl = Math.hypot(fu, fv) || 1, u = (fu * ca - fv * sa) / fl, v = (fu * sa + fv * ca) / fl; let L = o.L * (.6 + r3 * .75);
      if (o.tidy && !F.w[F.n(x + u * (L + 3), y + v * (L + 3))]) { if (!F.w[F.n(x + u * L * .4, y + v * L * .4)]) continue; L *= .4; } lock(c, x, y, u, v, L, o.w * (.7 + r2 * .6), (r1 - .5) * L * .4); c.fillStyle = col; c.fill();
    }
  }

  // ---------------------------------------------------------------- the dog
  /* Curled the way they do it: his back to the sheep, the tail round to his nose, chin on a paw. He is the colour of no light at all, so what is drawn is the light on him: the lamp along his back, a little blue from the window down his other side. */

  const BLACKWOOL = ramp(['#0a0711', '#13101a', '#1f1a28', '#312a38', '#4d424a', '#77665f', '#b09a86']), WHITEWOOL = ramp(['#55485c', '#85767f', '#b5a5a6', '#d9ccc2', '#f1e8db', '#fffaf1']);
  const lamplit = up => Math.max(0, up[0] * LAMP[0] + up[1] * LAMP[1] + up[2] * LAMP[2]), filled = up => Math.max(0, up[0] * FILL[0] + up[1] * FILL[1] + up[2] * FILL[2]), edgeOn = (up, x, y) => Math.pow(1 - up[2], 1.4) * Math.max(0, up[0] * x + up[1] * y); // edgeOn: on the rim, and on the side that looks towards x, y
  const black = up => .05 + filled(up) * .12 + Math.pow(lamplit(up), 1.8) * .36 + edgeOn(up, -.67, -.74) * .34, white = up => .34 + filled(up) * .2 + lamplit(up) * .40 + edgeOn(up, -.67, -.74) * .1;
  const BLACK = (up, d) => BLACKWOOL(black(up) + d), RIMMED = (up, d) => { const k = edgeOn(up, .88, .26), col = BLACK(up, d); return k > .24 ? mix(col, '#7f8db4', Math.min(.34, (k - .24) * .7)) : col; }, WHITE = (up, d) => WHITEWOOL(white(up) + d);
  const glint = gain => (up, d) => { const s = (black(up) + d - .27) * 1.7; return s > .06 ? 'rgba(255,176,110,' + Math.min(.6, s * s * gain).toFixed(3) + ')' : ''; }; // only the hairs that catch the lamp: laid over him at the very end, when everything else has gone dark

  const DOG = { x: 1880, y: 2220, w: 1520, h: 1120 };
  const SPINE = [[2560, 3040, 170, 0], [2400, 3000, 225, 0], [2266, 2880, 292, 0], [2270, 2715, 300, 0], [2470, 2592, 262, 8], [2740, 2590, 222, 8], [3010, 2628, 234, 14]];
  const BACK = chain(SPINE), BELLY = [bone(2560, 2860, 230, 2900, 2960, 190, -90, -70, { s0: .3, s1: .6, pull: .4 }), bone(2480, 3040, 180, 2900, 3040, 170, -60, -60, { s0: .1, s1: .2, pull: .6 })], TRUNK = BACK.concat(BELLY);
  const THIGH = chain([[3020, 2700, 196, 70], [2900, 2776, 186, 80], [2796, 2880, 122, 80]]);
  const TAIL = chain([[3090, 2612, 60, 0], [3180, 2700, 72, 0], [3222, 2836, 80, 0], [3208, 2984, 84, 0], [3142, 3112, 76, 0], [3046, 3196, 52, 0], [2952, 3232, 16, 0]]);
  const COAT = { L: 78, W: 30, m: 21, w: 2.1, out: .5, vary: .2, size: (n, up) => .66 + .44 * up[2] };
  steps.push(() => { const F = tmp.F = field(TRUNK, DOG.x, DOG.y, DOG.w, DOG.h), o = art.body = sheet(DOG.x, DOG.y, DOG.w, DOG.h, 1.1); trace(o.c, smooth([[2960, 2720], [3100, 2600], [3180, 2760], [3196, 2960], [3106, 3080], [2960, 3060]], true, 30)); o.c.fillStyle = '#0d0916'; o.c.fill(); clay(o.c, F, TRUNK, -8, up => BLACKWOOL.rgb(black(up) - .1)); tmp.T = tufts(F, 37, 3); });
  for (let i = 0; i < 6; i++) steps.push(() => { const n = Math.ceil(tmp.T.length / 6); comb(art.body.c, tmp.F, tmp.T, i * n, (i + 1) * n, Object.assign({ ink: (up, d, k) => (k < tmp.F.nx * 66 ? RIMMED : BLACK)(up, d) }, COAT)); settle(art.body); });
  steps.push(() => { // the haunch, folded up on top of him
    const c = art.body.c, F = tmp.G = field(THIGH, DOG.x, DOG.y, DOG.w, DOG.h); dim(c, THIGH, -8, 8, 80, .5); clay(c, F, THIGH, -8, up => BLACKWOOL.rgb(black(up) - .1)); tmp.U = tufts(F, 35, 5); comb(c, F, tmp.U, 0, 1e9, Object.assign({ ink: BLACK }, COAT, { L: 70 })); settle(art.body);
  });

  // ---- tail, paws, head: everything that gives him away is on sheets of its own
  const TIP = (up, d, n, r, F) => F.s[n] > .86 + (r - .5) * .07, PLUME = { L: 88, W: 22, m: 19, w: 1.9, out: n => lerp(.62, -.5, sm(.62, .95, tmp.Q.s[n])), vary: .2, size: n => lerp(1, .7, tmp.Q.s[n]) };
  steps.push(() => {
    const B = { x: 2880, y: 2500, w: 520, h: 820 }, o = art.tail = sheet(B.x, B.y, B.w, B.h, 1.1), c = o.c, F = tmp.Q = field(TAIL, B.x, B.y, B.w, B.h, 7); tmp.tailList = tufts(F, 27, 8); dim(c, TAIL, -14, 4, 40, .42); clay(c, F, TAIL, -10, (up, n) => F.s[n] > .88 ? WHITEWOOL.rgb(white(up) - .42) : BLACKWOOL.rgb(black(up) - .08));
    comb(c, F, tmp.tailList, 0, 1e9, Object.assign({ ink: (up, d, n, r) => TIP(up, d, n, r, F) ? WHITE(up, d * .6 - .30) : RIMMED(up, d + .02) }, PLUME));
    c.globalCompositeOperation = 'destination-out'; const g = c.createRadialGradient(3080, 2560, 60, 3080, 2560, 230); g.addColorStop(0, '#000'); g.addColorStop(.5, 'rgba(0,0,0,.9)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(B.x, B.y, B.w, 330); c.globalCompositeOperation = 'source-over'; shrink(o); // its root sinks into the coat of his rump
  });
  /* A paw seen from above: a pad and four toes side by side. x,y is the wrist, a the way it points, r its half width */
  const paw = (x, y, a, r) => { const q = [bone(x, y, r * .86, x + Math.cos(a) * r * .95, y + Math.sin(a) * r * .95, r, 0, 4, { s0: .7, s1: .85 })]; for (let i = 0; i < 4; i++) { const e = i - 1.5, b = a + e * .13, l0 = r * 1.05, l1 = r * (1.74 - e * e * .13), nx = -Math.sin(a) * e * r * .47, ny = Math.cos(a) * e * r * .47; q.push(bone(x + Math.cos(a) * l0 + nx, y + Math.sin(a) * l0 + ny, r * .36, x + Math.cos(b) * l1 + nx * .84, y + Math.sin(b) * l1 + ny * .84, r * .37, r * .66, r * .5, { s0: .85, s1: 1, pull: 2 })); } return q; };
  function gaps(c, x, y, a, r, col) { for (const e of [-1, 0, 1]) { const b = a + e * .13, nx = -Math.sin(a) * e * r * .47, ny = Math.cos(a) * e * r * .47, s = []; for (let i = 0; i <= 8; i++) { const k = lerp(1.2, 2.06 - e * e * .1, i / 8); s.push([x + Math.cos(b) * r * k + nx * .9, y + Math.sin(b) * r * k + ny * .9]); } taper(c, s, r * .13, col); } } // the dark between the toes
  function leg(key, B, arm, p, o) {
    const s = art[key] = sheet(B.x, B.y, B.w, B.h, 1.15), c = s.c, all = arm.concat(paw(p[0], p[1], p[2], p[3])), F = field(all, B.x, B.y, B.w, B.h, 4, 34), wh = (x, r) => o.sock && x > o.sock + (r - .5) * 22; dim(c, all, 10, 14, 28, .5);
    clay(c, F, all, -2, (up, n) => wh(B.x + n % F.nx * F.g, .3) ? WHITEWOOL.rgb(white(up) - .05) : BLACKWOOL.rgb(black(up))); pelt(c, F, roots(F, { seed: o.seed, step: 4.6 }), { L: 15, w: 1.5, fan: .5, vary: .15, tidy: 1, ink: (up, d, n, r, x) => wh(x, r) ? WHITE(up, d * .9 + .02) : BLACK(up, d + .08) }); gaps(c, p[0], p[1], p[2], p[3], o.sock ? 'rgba(92,72,88,.85)' : 'rgba(3,1,7,.85)'); shrink(s);
  }
  const HIND = [3070, 3074, 2.72, 48], PAW = [2792, 3180, .24, 46], SOCK = [2622, 3238, .1, 54];
  steps.push(() => leg('hind', { x: 2940, y: 2880, w: 320, h: 320 }, chain([[3142, 2950, 62, 0], [3104, 3040, 50, 0], [HIND[0], HIND[1], 44, 0]]), HIND, { seed: 31 }));
  steps.push(() => leg('black', { x: 2560, y: 3060, w: 420, h: 240 }, chain([[2640, 3140, 58, 0], [PAW[0], PAW[1], 43, 0]]), PAW, { seed: 13 }));
  steps.push(() => leg('white', { x: 2360, y: 3060, w: 480, h: 290 }, chain([[2440, 3160, 70, 0], [2540, 3214, 56, 0], [SOCK[0], SOCK[1], 48, 0]]), SOCK, { seed: 12, sock: 2604 }));

  /* His head is made in the round, [along to the nose, across towards us, up], and then seen from above and a little from the foot of the bed. */
  const HEAD = { x: 2650, y: 3012, a: .16, k: 1.15 }, TILT = .76, TC = Math.cos(TILT), TS = Math.sin(TILT), RC = Math.cos(TILT - .24), RS = Math.sin(TILT - .24), flat = (x, y, z) => [x, y * TC - z * TS], lump = (a, b) => { const p = flat(a[0], a[1], a[2]), q = flat(b[0], b[1], b[2]); return bone(p[0], p[1], a[3], q[0], q[1], b[3], a[1] * TS + a[2] * TC, b[1] * TS + b[2] * TC, { s0: (300 - a[0]) / 520, s1: (300 - b[0]) / 520 }); };
  const SKULL = [lump([266, 0, -36, 34], [226, 0, -36, 47]), lump([226, 0, -36, 47], [148, 0, -28, 62]), lump([148, 0, -28, 62], [84, 0, 4, 88]), lump([84, 0, 4, 86], [0, 0, 14, 114]), lump([0, 0, 14, 114], [-80, 0, -8, 112]), lump([66, 44, -36, 64], [-50, 50, -44, 88]), lump([66, -44, -36, 64], [-50, -50, -44, 88]), lump([246, 0, -76, 26], [60, 0, -84, 54]), lump([-80, 0, -8, 112], [-118, 0, -34, 112])];
  const HB = { x: -330, y: -330, w: 680, h: 560 };
  function marked(X, Y, Z, r) { // his muzzle, and a blaze up between the eyes
    const y = Y * RC + Z * RS, z = Z * RC - Y * RS, j = (r - .5) * 12; if (X > lerp(124, 72, sm(-16, -72, z)) + j) return true;
    const w = X > 40 ? lerp(13, 46, sm(40, 128, X)) : X > -10 ? 13 : lerp(13, 22, sm(-10, -60, X)) * Math.sqrt(clamp((X + 100) / 34)); return z > 0 && X > -100 && Math.abs(y) < w + j * .5;
  }
  const EARS = { far: { A: [24, -96], T: [-14, -272], B: [-84, -96], f: 10, b: 20, seed: 21 }, near: { A: [-26, -62], T: [-142, -214], B: [-138, -2], f: 12, b: 18, seed: 22, hollow: 1 } };
  const DUSK = ramp(['#150c14', '#33222c', '#57404a', '#7d5d64', '#a07d7e']);
  function earP(o) { const { A, T, B } = o, cx = (A[0] + T[0] + B[0]) / 3, cy = (A[1] + T[1] + B[1]) / 3, bow = (p, q, t, d) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, x = lerp(p[0], q[0], t), y = lerp(p[1], q[1], t), nx = -(q[1] - p[1]) / l, ny = (q[0] - p[0]) / l, s = (x - cx) * nx + (y - cy) * ny < 0 ? -d : d; return [x + nx * s, y + ny * s]; }; return smooth([A, bow(A, T, .34, o.f), bow(A, T, .74, o.f * .7), T, bow(T, B, .26, o.b * .75), bow(T, B, .62, o.b), B], true, 4); }
  const within = (e, x, y) => { let k = false; for (let i = 0, j = e.length - 1; i < e.length; j = i++) if ((e[i][1] > y) !== (e[j][1] > y) && x < (e[j][0] - e[i][0]) * (y - e[i][1]) / (e[j][1] - e[i][1]) + e[i][0]) k = !k; return k; };
  function ear(c, o, shine) { // a flap with the coat still on it. The edge towards the lamp is the brightest thing about it
    const e = earP(o), { A, T, B } = o, bx = (A[0] + B[0]) / 2, by = (A[1] + B[1]) / 2, len = Math.hypot(T[0] - bx, T[1] - by), u = (T[0] - bx) / len, v = (T[1] - by) / len, R = rng(o.seed), edges = [], list = []; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, area = 0; for (const q of e) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    e.forEach((p, i) => { const q = e[(i + 1) % e.length]; area += p[0] * q[1] - q[0] * p[1]; }); e.forEach((p, i) => { const q = e[(i + 1) % e.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, s = area > 0 ? 1 : -1, k = ((q[1] - p[1]) * -.6 + (p[0] - q[0]) * -.8) / l * s, along = ((p[0] - bx) * u + (p[1] - by) * v) / len; if (k > .1 && along > .06) edges.push([p[0], p[1], q[0], q[1], k]); });
    if (!shine) { for (let i = 0; i < 5; i++) { c.save(); c.translate(3 + i * 4, 4 + i * 5); trace(c, e); c.fillStyle = 'rgba(6,3,10,.15)'; c.fill(); c.restore(); } trace(c, e); c.fillStyle = '#130f19'; c.fill(); }
    const hx = lerp(bx, T[0], .42) + (A[0] - B[0]) * .06, hy = lerp(by, T[1], .42) + (A[1] - B[1]) * .06, hole = o.hollow ? e.map(p => [lerp(hx, p[0], .60), lerp(hy, p[1], .60)]) : null;
    for (let i = 0; i < 1500; i++) { const x = lerp(x0, x1, R()), y = lerp(y0, y1, R()), r = R(), r2 = R(), r3 = R(); if (within(e, x, y)) list.push([x, y, (x - bx) * u + (y - by) * v, r, r2, r3]); } list.sort((a, b) => b[2] - a[2]);
    for (const [x, y, a, r, r2, r3] of list) {
      let rim = 0; for (const s of edges) { const [d] = seg(x, y, s[0], s[1], s[2], s[3]); if (d < 40) rim = Math.max(rim, s[4] * Math.exp(-d / 11)); } const inn = hole && within(hole, x + (r - .5) * 8, y + (r2 - .5) * 8), t = clamp(a / len); let val = .24 + t * .08 + rim * .5 + (r - .5) * .17, col;
      if (shine) { if (inn || rim < .25) continue; col = 'rgba(255,176,110,' + Math.min(.5, rim * rim * shine).toFixed(3) + ')'; } else if (inn) col = DUSK(.12 + t * .55 + (r - .5) * .3); else col = BLACKWOOL(val); const f = (r2 - .5) * .6, ca = Math.cos(f), sa = Math.sin(f); lock(c, x, y, u * ca - v * sa, u * sa + v * ca, 18 + r3 * 16, 1.5 + r2, (r - .5) * 10); c.fillStyle = col; c.fill();
    }
    if (o.hollow && !shine) for (let i = 0; i < 34; i++) { const t = R() * .62, x = lerp(A[0], T[0], t) + (hx - A[0]) * .10, y = lerp(A[1], T[1], t) + (hy - A[1]) * .10, dx = lerp(hx, T[0], .5) - x, dy = lerp(hy, T[1], .5) - y, l = Math.hypot(dx, dy) || 1; lock(c, x, y, dx / l, dy / l, 18 + R() * 20, 1.1 + R() * .8, (R() - .5) * 14); c.fillStyle = BLACKWOOL(.36 + R() * .36); c.fill(); } // the long hairs that grow across it
  }
  const coatOf = (shine) => (up, d, n, r, x, y) => { const F = tmp.H, w = x !== undefined && marked(x, y, F.z[n], r); return shine ? (w ? '' : shine(up, d)) : w ? WHITE(up, d * .5 + jaw(x, y)) : BLACK(up, d + .04 + jaw(x, y)); };
  const jaw = (x, y) => .07 * Math.exp(-Math.pow((x - 80) / 30, 2) - Math.pow((y - 12) / 14, 2)) - .09 * Math.exp(-Math.pow((x - 84) / 40, 2) - Math.pow((y - 46) / 12, 2)); // an eyelid is round, and lies in a hollow
  steps.push(() => { // the collar and the far ear, then everything in front of them
    const o = art.head = sheet(HB.x, HB.y, HB.w, HB.h, 1.25), c = o.c, p = smooth([[-16, -204], [-92, -190], [-158, -146], [-208, -72], [-230, 10], [-226, 92], [-200, 156], [-172, 196]], false, 5); c.lineCap = 'butt'; for (const [d, w] of [[-12, 84], [-6, 72], [2, 64]]) { c.save(); c.translate(d, 8); trace(c, p, false); c.lineWidth = w; c.strokeStyle = 'rgba(6,3,10,.26)'; c.stroke(); c.restore(); } trace(c, p, false); c.lineWidth = 54; c.strokeStyle = '#8f1620'; c.stroke(); c.lineWidth = 47; c.strokeStyle = '#d22d33'; c.stroke();
    for (const d of [-16, 16]) { c.save(); c.translate(d, 0); c.setLineDash([12, 8]); trace(c, p, false); c.lineWidth = 3.6; c.strokeStyle = 'rgba(255,200,180,.9)'; c.lineCap = 'round'; c.stroke(); c.restore(); } c.globalCompositeOperation = 'source-atop'; const g = c.createLinearGradient(0, -170, 0, 210); g.addColorStop(0, 'rgba(255,226,196,.1)'); g.addColorStop(.3, 'rgba(255,220,190,.2)'); g.addColorStop(.6, 'rgba(40,4,20,0)'); g.addColorStop(1, 'rgba(40,4,20,.5)'); c.fillStyle = g; c.fillRect(HB.x, HB.y, HB.w, HB.h); c.globalCompositeOperation = 'source-over';
    new Felt(c, 1.25).button(-180, 206, 29, '#d9a73c', { thread: '#8a5f1c' }); dim(c, SKULL.slice(0, 8), 2, 12, 54, .5); ear(c, EARS.far);
    const F = tmp.H = field(SKULL, HB.x, HB.y, HB.w, HB.h, 5, 44); clay(c, F, SKULL, -4, (up, n) => marked(HB.x + n % F.nx * 5, HB.y + Math.floor(n / F.nx) * 5, F.z[n], .5) ? WHITEWOOL.rgb(white(up) - .07) : BLACKWOOL.rgb(black(up) - .05)); settle(o);
    const L = roots(F, { seed: 9, step: 5.6, mess: .05 }); tmp.A = L.filter(q => q[0] > -110); tmp.R = tufts(F, 24, 19).filter(q => q[0] < -56);
  });
  steps.push(() => { const c = art.head.c; comb(c, tmp.H, tmp.R.filter(q => q[0] < -100), 0, 1e9, { L: 48, W: 17, m: 15, w: 1.8, out: .5, vary: .2, ink: BLACK }); pelt(c, tmp.H, tmp.A, { L: 20, w: 1.75, fan: .5, vary: .17, out: .12, ink: coatOf() }); settle(art.head); });
  steps.push(() => { // the near ear, the long hair of his cheek, and what is stitched on last: nose, mouth, one shut eye
    const c = art.head.c; comb(c, tmp.H, tmp.R.filter(q => q[0] >= -100 && q[1] > 24), 0, 1e9, { L: 46, W: 15, m: 13, w: 1.7, out: .7, vary: .2, ink: BLACK }); ear(c, EARS.near);
    const lip = smooth([[284, 47], [254, 65], [208, 79], [158, 85], [116, 78], [96, 64]], false, 5); taper(c, lip, 6.5, 'rgba(70,46,60,.8)');
    trace(c, smooth([[256, 2], [274, -11], [298, -9], [313, 8], [308, 29], [287, 39], [264, 25]], true, 4)); c.fillStyle = '#17121b'; c.fill(); c.beginPath(); c.ellipse(284, 1, 13, 4.6, .2, 0, TAU); c.fillStyle = 'rgba(255,238,226,.46)'; c.fill(); c.beginPath(); c.ellipse(296, 18, 6, 4, -.8, 0, TAU); c.fillStyle = '#030205'; c.fill();
    const lid = smooth([[126, 14], [110, 31], [84, 38], [58, 31], [40, 13]], false, 3); taper(c, lid.map(q => [q[0], q[1] - 5]), 9, '#08060c'); taper(c, lid, 8.5, '#cdb597'); for (const [x, y] of [[208, 42], [190, 50], [198, 30], [176, 40], [220, 32]]) { c.beginPath(); c.arc(x, y, 2.1, 0, TAU); c.fillStyle = 'rgba(80,60,70,.5)'; c.fill(); } settle(art.head); shrink(art.head);
  });
  const headSpace = c => { c.translate(HEAD.x, HEAD.y); c.rotate(HEAD.a); c.scale(HEAD.k, HEAD.k); };
  /* The light on him at the end of the day, laid over him when everything else has gone dark. What falls on his ears, his face and his tail is on a sheet of its own (glow): as long as he is a hill it must not be seen either. */
  const hole = (c, b, g) => { c.globalCompositeOperation = 'destination-out'; fillBalls(c, b, '#000', g); c.globalCompositeOperation = 'source-over'; };
  const noFace = c => { c.save(); headSpace(c); c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; for (const k of ['far', 'near']) { trace(c, earP(EARS[k])); c.fill(); } fillBalls(c, SKULL, '#000', -2); c.restore(); };
  const moonlit = o => { const m = sheet(o.x, o.y, o.w, o.h, o.S), b = m.c; b.drawImage(o.img, o.x, o.y, o.w, o.h); b.globalCompositeOperation = 'source-in'; b.fillStyle = '#9fc0ff'; b.fillRect(o.x, o.y, o.w, o.h); b.globalCompositeOperation = 'source-over'; return m; };
  steps.push(() => {
    const o = art.sheen = sheet(DOG.x, DOG.y, DOG.w, DOG.h, .5), c = o.c; comb(c, tmp.F, tmp.T, 0, 1e9, Object.assign({ ink: glint(.5) }, COAT)); hole(c, THIGH, -8); comb(c, tmp.G, tmp.U, 0, 1e9, Object.assign({ ink: glint(.32) }, COAT, { L: 70 })); settle(o);
  });
  steps.push(() => {
    const o = art.glow = sheet(2440, 2480, 980, 820, .5), c = o.c; comb(c, tmp.Q, tmp.tailList, 0, 1e9, Object.assign({ ink: (up, d, n, r) => tmp.Q.s[n] < .2 || TIP(up, d, n, r, tmp.Q) ? '' : glint(.4)(up, d) }, PLUME)); noFace(c); c.save(); headSpace(c); ear(c, EARS.far, .34); pelt(c, tmp.H, tmp.A, { L: 20, w: 1.75, fan: .5, vary: .17, out: .12, ink: coatOf(glint(.34)) }); ear(c, EARS.near, .34); c.restore(); hole(c, paw(...SOCK).concat(paw(...PAW)), 2);
    const s = art.sheen.c; hole(s, TAIL.slice(1), -4); noFace(s); hole(s, paw(...SOCK).concat(paw(...PAW)), 2); art.sheenBlue = moonlit(art.sheen); art.glowBlue = moonlit(o); settle(art.sheenBlue); settle(art.glowBlue);
  });
  steps.push(() => shrink(art.body));
  steps.push(() => { art.dogShade = shadow(1800, 2160, 1900, 1400, .06, 3, c => { c.globalAlpha = .62; c.translate(46, 60); balls(c, TRUNK.concat(THIGH, TAIL), 4); c.fill(); }); });

  const BEAT = 4.2;
  const air = (t, late = 0) => { const p = ((t - late) / BEAT % 1 + 1) % 1; return p < .4 ? ease2(p / .4) : p < .86 ? 1 - ease2((p - .4) / .46) : 0; }; // in, out, and a rest
  const rise = x => 30 * Math.exp(-Math.pow((x - 2340) / 430, 2)) + 7, push = x => 16 * Math.pow(clamp((2720 - x) / 760), 1.2);
  function swell(c, o, b) { // his back fills and empties: each narrow strip of him is stretched a little differently
    const m = pick(c, o), N = 56, q = m.width / o.w, base = 3262; for (let i = 0; i < N; i++) { const a = Math.round(i * m.width / N), e = Math.round((i + 1) * m.width / N), sw = Math.min(e - a + 1, m.width - a), x0 = o.x + a / q, x1 = o.x + e / q, k = 1 + rise((x0 + x1) / 2) * b / 940, X0 = x0 - push(x0) * b, X1 = x1 - push(x1) * b; c.drawImage(m, a, 0, sw, m.height, X0, base - (base - o.y) * k, (X1 - X0) * sw / (e - a), o.h * k); }
  }
  function over1(c, o, b) { const k = 1 + rise(2420) * b / 940; c.drawImage(o.img, o.x - push(2300) * b, 3262 - (3262 - o.y) * k, o.w, o.h * k); } // the same breath for the light on his back, in one piece: strips would show where they overlap
  const turnAbout = (c, x, y, a, dx = 0, dy = 0) => { c.translate(x + dx, y + dy); c.rotate(a); c.translate(-x, -y); };
  const near = c => { const m = c.getTransform(); return sm(2450, 1750, c.canvas.height / (Math.hypot(m.b, m.d) || 1)); }; // 1 when less than about 1750 units of the world fit on the screen from top to bottom: that close, he is a hill
  function hill(c, t, o = {}) { // o: {breath, paws, lamp, hide: 0..1 leaves out everything that gives him away. Without it he decides by how close the camera is}
    if (!ready) return; heave(c); const dusk = 1 - now.lit; now.lit = 0; const B = now.breath = o.breath === undefined ? 1 : o.breath, b = air(t) * B, b2 = air(t, .3) * B, run = (o.paws || 0) * (.3 + .7 * clamp(.5 + Math.sin(t * .9 + .4) * .9 + Math.sin(t * 2.3) * .4)), w = t * 17, show = now.show = 1 - (o.hide === undefined ? near(c) : o.hide);
    c.save(); c.imageSmoothingQuality = 'low'; lay(c, art.dogShade); swell(c, art.body, b); if (o.lamp !== undefined && show < 1 && dusk > 0) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha *= (1 - show) * dusk * .6; over1(c, art.sheenBlue, b); c.restore(); } if (show <= 0) { c.restore(); return; } c.globalAlpha *= show; // at night, until the lamp takes over, a hill has the moon on its shoulder
    c.save(); turnAbout(c, 3122, 2960, run * .07 * Math.sin(w + 3.1), run * 5 * Math.cos(w + 3), 0); lay(c, art.hind); c.restore(); c.save(); turnAbout(c, 3160, 2700, run * .008 * Math.sin(t * 3)); lay(c, art.tail); c.restore();
    c.save(); turnAbout(c, 2640, 3140, run * .075 * Math.sin(w + 1.4), run * 9 * Math.cos(w + 1.2), 0); lay(c, art.black); c.restore(); c.save(); turnAbout(c, 2450, 3160, run * .06 * Math.sin(w), run * 12 * Math.cos(w), 0); lay(c, art.white); c.restore();
    c.translate(-2 * b2, -5 * b2); turnAbout(c, HEAD.x - 170, HEAD.y, run * .006 * Math.sin(t * 9), 0, 0); headSpace(c); lay(c, art.head); c.restore();
  }
  function back(y) { let x = Infinity; for (const b of BACK) for (let i = 0; i <= 8; i++) { const t = i / 8, r = lerp(b.r1, b.r2, t) + 12, d = y - lerp(b.y1, b.y2, t); if (Math.abs(d) < r) x = Math.min(x, lerp(b.x1, b.x2, t) - Math.sqrt(r * r - d * d)); } return x; }

  // ---------------------------------------------------------------- the sleeper, under the quilt
  /* A quilt laid over something touches the high places, hangs between them, and lies flat everywhere else. H is what is
     underneath. Every point of the quilt sinks until the thing below it, or its neighbours, hold it up. */
  function settleOver(H, z, N, M, turns, sag) {
    for (let t = 0; t < turns; t++) { const up = t & 1; for (let q = 1; q < M - 1; q++) { const j = up ? M - 1 - q : q; for (let p = 1; p < N - 1; p++) { const a = j * N + (up ? N - 1 - p : p), v = z[a] + 1.5 * ((z[a - 1] + z[a + 1] + z[a - N] + z[a + N]) * .25 - sag - z[a]); z[a] = v > H[a] ? v : H[a]; } } }
  }
  function limb(H, N, M, X, Y, g, x1, y1, r1, h1, x2, y2, r2, h2) { // a rounded piece of somebody, from one end to the other: widths r, heights h
    const R = Math.max(r1, r2), ex = x2 - x1, ey = y2 - y1, L = ex * ex + ey * ey || 1, i0 = Math.max(0, Math.floor((Math.min(x1, x2) - R - X) / g)), i1 = Math.min(N - 1, Math.ceil((Math.max(x1, x2) + R - X) / g)), j0 = Math.max(0, Math.floor((Math.min(y1, y2) - R - Y) / g)), j1 = Math.min(M - 1, Math.ceil((Math.max(y1, y2) + R - Y) / g));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const px = X + i * g, py = Y + j * g, t = clamp(((px - x1) * ex + (py - y1) * ey) / L), dx = px - x1 - ex * t, dy = py - y1 - ey * t, r = r1 + (r2 - r1) * t, u = (dx * dx + dy * dy) / (r * r); if (u < 1) { const h = (h1 + (h2 - h1) * t) * Math.sqrt(1 - u), a = j * N + i; if (h > H[a]) H[a] = h; } }
  }
  function mellow(z, N, M, r, turns, b) { // a quilt is thick: whatever is under it comes through without its edges
    for (let t = 0; t < turns; t++) { for (let j = 0; j < M; j++) { let s = 0; for (let k = -r; k <= r; k++) s += z[j * N + clamp(k, 0, N - 1)]; for (let i = 0; i < N; i++) { b[j * N + i] = s / (2 * r + 1); s += z[j * N + Math.min(N - 1, i + r + 1)] - z[j * N + Math.max(0, i - r)]; } } for (let i = 0; i < N; i++) { let s = 0; for (let k = -r; k <= r; k++) s += b[clamp(k, 0, M - 1) * N + i]; for (let j = 0; j < M; j++) { z[j * N + i] = s / (2 * r + 1); s += b[Math.min(M - 1, j + r + 1) * N + i] - b[Math.max(0, j - r) * N + i]; } } } return z;
  }
  const SAG = .0085; // how heavy the quilt is: it comes down from 300 high in about 270, from 70 in about 130

  // ---- two feet
  /* All day they are a hill: one round rise with two tops you hardly notice. On the way to the dog (lean 0 to 1) the hill turns into what it was. */
  const REST = { x: 1672, y: 2752 }, TOE = 122, FG = 16, FN = 73, FM = 63, FX = -(FN - 1) / 2 * FG, FY = -(FM - 1) / 2 * FG;
  const mound = (x, y) => { const u = Math.hypot(x / 338, (y + 4) / 258); if (!(u < 1)) return 0; const m = 1 - u * u * u; return Math.min(1, .82 * m * m + .24 * (bump(Math.hypot((x + 128) / 152, (y - 10) / 188)) + .92 * bump(Math.hypot((x - 122) / 146, (y + 8) / 178)))); };
  function lift(x, y, px, py) { return 70 * mound(px - x, py - y) * (1 - now.k); } // now.k: in the last picture the quilt is lifted as a whole, and everybody on it goes up with it. See heave()
  function feetZ() { const H = new Float32Array(FN * FM), z = new Float32Array(FN * FM); limb(H, FN, FM, FX, FY, FG, -96, -150, 86, 66, -140, 44, 118, 98); limb(H, FN, FM, FX, FY, FG, 96, -164, 82, 64, 136, 22, 112, 94); z.set(H); settleOver(H, z, FN, FM, 90, SAG * FG * FG / 4); return mellow(z, FN, FM, 2, 2, H); }
  function tread(x, y, L) { // how high the quilt is over the feet, 0 to 1 and a bit
    const a = L < 1 ? mound(x, y) * (1 - L) : 0, i = (x + .16 * L * y - FX) / FG, j = (y - FY) / FG; if (L <= 0 || i < 0 || j < 0 || i >= FN - 1 || j >= FM - 1) return a; const p = Math.floor(i), q = Math.floor(j), n = q * FN + p, t = art.toes; return a + L * lerp(lerp(t[n], t[n + 1], i - p), lerp(t[n + FN], t[n + FN + 1], i - p), j - q);
  }
  const spur = (l, x, y) => { let h = 0; for (const [a, b, c, d, w, H] of l) { const [r, t] = seg(x, y, a, b, c, d), q = w * (.55 + t * .8); if (r < q * 2) h += H * Math.exp(-r * r / (q * q * .5)) * sm(0, .3, t) * Math.pow(1 - t, .8); } return h; }; // a ridge that starts inside the hill and dies away down its side
  steps.push(() => {
    art.rise = relief(-400, -330, 800, 660, .34, grid(-400, -330, 800, 660, 12, (x, y) => mound(x, y) * 118), { press: 1, tint: [255, 204, 156], hi: .95, lo: .95, cast: .2 });
    art.feetShade = shadow(-560, -420, 1240, 1060, .07, 8, c => { c.globalAlpha = .22; c.translate(92, 100); c.beginPath(); c.ellipse(0, 0, 268, 190, 0, 0, TAU); c.fill(); });
  });
  steps.push(() => {
    const l = [[-120, 30, -520, 190, 92, 9], [-60, 120, -230, 430, 84, 8], [110, 120, 300, 420, 84, 8], [140, -20, 530, 60, 92, 8], [60, -120, 240, -420, 88, 8], [-100, -110, -330, -380, 88, 8]]; // the quilt pulls a little towards whatever holds it up
    const t = feetZ(), top = t.reduce((a, b) => Math.max(a, b), 1); art.toes = t.map(v => v / top * 1.12);
    art.feet = relief(-560, -470, 1120, 960, .2, { z: t.map((v, n) => v * 1.5 + 34 * bump(Math.hypot((FX + n % FN * FG) / 430, (FY + Math.floor(n / FN) * FG) / 350)) + spur(l, FX + n % FN * FG, FY + Math.floor(n / FN) * FG)), nx: FN, ny: FM, x: FX, y: FY, g: FG }, { press: 1, tint: [88, 79, 64], dodge: 1, hi: 2.1, lo: .95, cast: .2, crease: .1, crest: .12 });
  });
  function feet(c, x, y, o = {}) { // o: {k: strength, lean: 0 a hill, 1 two feet leaning towards the dog}
    if (!ready) return; const k = c.globalAlpha * (o.k === undefined ? 1 : o.k), L = now.lean = clamp(o.lean || 0); if (k <= 0) return; c.save(); c.translate(x, y); c.transform(1, 0, -.16 * L, 1, 0, 0); c.imageSmoothingQuality = 'low'; c.globalAlpha = k; lay(c, art.feetShade); if (L < 1) { c.globalAlpha = k * (1 - L); press(c, art.rise); } if (L > 0) { c.globalAlpha = k * L; press(c, art.feet); } c.restore();
  }

  // ---- and the rest of them
  /* Asleep on their front with the knees a little bent. The legs follow the feet, so the quilt is let down afresh while they move. It is a small picture and starts from where it lay a moment ago. */
  const G = 30, GN = Math.ceil(3440 / G), N = GN + 2, OX = -100 - G / 2, BODY = { x: 1e9, y: 1e9, left: 0 }, HIP = [862, 1080], LEG = 1900, FROM = [-900, 150], AMT = { hi: 2.2, lo: 1.1, cast: .4, crease: .4, crest: .4, tint: [92, 82, 66], from: [(FROM[0] - OX) / G, (FROM[1] - OX) / G] };
  const knee = (ax, ay, bx, by, k) => { const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1, h = Math.sqrt(Math.max(0, LEG * LEG - d * d)) / 2 * k; return [(ax + bx) / 2 + dy / d * h, (ay + by) / 2 - dx / d * h]; }; // thigh and shin are equally long, so the knee can only be in one place: towards the middle of the bed
  function bodyUnder(fx, fy) {
    if (!BODY.z) {
      for (const k of ['hi', 'lo']) { const s = BODY[k] = sheet(-100, -100, GN * G, GN * G, 1 / G); s.im = s.c.createImageData(GN, GN); } for (const k of ['z', 'H', 'still', 'sum', 'tmp']) BODY[k] = new Float32Array(N * N);
      const P = [N, N, OX, OX, G]; limb(BODY.still, ...P, 640, 0, 290, 250, 1080, -10, 280, 260); limb(BODY.still, ...P, 850, 20, 400, 300, 852, 640, 350, 250); limb(BODY.still, ...P, 852, 640, 350, 250, HIP[0], HIP[1], 372, 290); // shoulders, back, hips
    }
    const { z, H, sum } = BODY, far = Math.hypot(fx - BODY.x, fy - BODY.y); if (far > 0) BODY.left = 9; BODY.x = fx; BODY.y = fy; H.set(BODY.still);
    for (const s of [-1, 1]) { const ax = HIP[0] + s * 90, ay = HIP[1] + 20, ex = fx + s * (TOE - 24), ey = fy - 70, [kx, ky] = knee(ax, ay, ex, ey, s < 0 ? .5 : .74); limb(H, N, N, OX, OX, G, ax, ay, 300, 280, kx, ky, 228, 226); limb(H, N, N, OX, OX, G, kx, ky, 228, 226, ex, ey, 138, 124); }
    const sag = SAG * .6 * G * G / 4; if (far > 70) { z.set(H); settleOver(H, z, N, N, 80, sag); } else settleOver(H, z, N, N, 12, sag); BODY.left--;
    sum.set(z); mellow(sum, N, N, 2, 2, BODY.tmp); shade(sum, N, GN, GN, 1 / G, BODY.hi.im.data, AMT, BODY.lo.im.data);
    const I = (fx + 100) / G, J = (fy + 100) / G, R = 330 / G; for (let j = Math.max(0, Math.floor(J - R)); j < Math.min(GN, J + R); j++) for (let i = Math.max(0, Math.floor(I - R)); i < Math.min(GN, I + R); i++) { const k = 1 - .7 * sm(R, R * .3, Math.hypot(i - I, (j - J) * 1.15)), p = (j * GN + i) * 4 + 3; BODY.hi.im.data[p] *= k; BODY.lo.im.data[p] *= k; } // the feet are drawn by feet()
    for (const q of ['hi', 'lo']) BODY[q].c.putImageData(BODY[q].im, 0, 0);
    const u = BODY.up || (BODY.up = new Float32Array(UN * UN)); for (let j = 0; j < UN; j++) for (let i = 0; i < UN; i++) u[j * UN + i] = sum[j * 2 * N + i * 2] * UP * sm(120, 360, Math.hypot(OX + i * 2 * G - fx, OX + j * 2 * G - fy)); // how far each point of it is held up by everything but the feet
  }
  /* A print with somebody under it does not stay flat: its seams ride up over them. By now the quilt is on the screen with everything that stands on it, so the screen is taken up in small pieces, and each is put down as much higher as the cloth is there. */
  const UN = N >> 1, UP = .32; let hold = null;
  function heave(c) {
    const K = now.up = now.k; now.k = 0; if (!(K > .01) || !BODY.up) { hold = null; return; } const u = BODY.high || (BODY.high = new Float32Array(UN * UN)), at = v => Math.round((v - OX) / (2 * G)), I = at(BODY.x), J = at(BODY.y); u.set(BODY.up); for (let j = Math.max(0, J - 8); j < Math.min(UN, J + 9); j++) for (let i = Math.max(0, I - 9); i < Math.min(UN, I + 10); i++) u[j * UN + i] = Math.max(u[j * UN + i], 70 * tread(OX + i * 2 * G - BODY.x, OX + j * 2 * G - BODY.y, now.lean));
    const m = c.getTransform(), s = m.a, d = s < .21 ? 2 : 1, W = c.canvas.width, H = c.canvas.height, X = i => Math.round(m.e + (OX + i * 2 * G) * s), Y = j => Math.round(m.f + (OX + j * 2 * G) * s), todo = []; let x0 = W, y0 = H, x1 = 0, y1 = 0; // d: on a small screen larger pieces are as good, and there are four times fewer
    for (let j = 0; j < UN - d; j += d) { const a = Y(j), b = Y(j + d); if (b < 0 || a > H) continue; for (let i = 0; i < UN - d; i += d) { const n = j * UN + i, p = u[n], q = u[n + d], r = u[n + d * UN], t = u[n + d * UN + d]; if (Math.max(p, q, r, t) * K * s < .3) continue; const l = X(i), e = X(i + d), g = 4 * G * d / K; if (e < 0 || l > W) continue; todo.push([l, a, e - l + 1, b - a + 1, (q - p + t - r) / g, (r - p + t - q) / g, (p + q + r + t) / 4 * K * s]); x0 = Math.min(x0, l); y0 = Math.min(y0, a); x1 = Math.max(x1, e + 1); y1 = Math.max(y1, b + 1); } }
    if (!todo.length) return; x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(H, y1); const w = x1 - x0, h = y1 - y0; if (w < 1 || h < 1) return; const q = Math.min(1, Math.sqrt(2.4e6 / (w * h))), room = v => Math.ceil(v * q / 128) * 128; if (!hold || hold.width < w * q || hold.height < h * q) hold = mk(Math.max(hold ? hold.width : 0, room(w)), Math.max(hold ? hold.height : 0, room(h))); // q: on a very large screen the copy is a little coarser as long as everything is moving. That keeps it small
    const x = hold.getContext('2d'); x.globalCompositeOperation = 'copy'; x.drawImage(c.canvas, x0, y0, w, h, 0, 0, w * q, h * q); c.save(); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.imageSmoothingQuality = 'low';
    for (const [l, a, cw, ch, dx, dy, z] of todo) { c.setTransform(1, -dx, 0, 1 - dy, 0, dx * (l + cw / 2) + dy * (a + ch / 2) - z); c.drawImage(hold, (l - x0) * q, (a - y0) * q, cw * q, ch * q, l, a, cw, ch); } c.restore();
  }
  function lifted(x, y) { // how far heave() has put up what is at x, y: for the lights, which are laid on afterwards
    const u = BODY.high; if (!(now.up > .01) || !u) return 0; const p = clamp((x - OX) / (2 * G), 0, UN - 1.001), q = clamp((y - OX) / (2 * G), 0, UN - 1.001), i = p | 0, j = q | 0, a = p - i, b = q - j, n = j * UN + i; return ((u[n] * (1 - a) + u[n + 1] * a) * (1 - b) + (u[n + UN] * (1 - a) + u[n + UN + 1] * a) * b) * now.up;
  }
  steps.push(() => bodyUnder(500, 2740)); // where the feet have been all day

  // ---- what the quilt does besides
  /* It goes over the edge of the mattress, stands up a little round a warm dog, and has long soft folds, each running from whatever holds it up or weighs it down to wherever it dies away. None of that moves. */
  function edge(x, y) {
    const drop = (d, w) => d > w ? 0 : -Math.pow(1 - Math.max(0, d) / w, 2) * w * .62, wx = Math.sin(x * .0062) * 26 + Math.sin(x * .0139 + 1) * 14, wy = Math.sin(y * .0057) * 22 + Math.sin(y * .0121 + 2) * 12, b = 3340 - y, r = 3340 - x, l = x + 100;
    return drop(r, 270 + wy) + drop(b, 270 + wx) + drop(l, 230 + wy) + (b < 330 ? Math.sin(x * .0131 + Math.sin(x * .0047) * 2) * 15 * (1 - b / 330) : 0) + (r < 330 ? Math.sin(y * .0127) * 13 * (1 - r / 330) : 0);
  }
  const nest = (x, y) => { let d = 1e9; for (const b of TRUNK.concat(TAIL)) { const [q, t] = seg(x, y, b.x1, b.y1, b.x2, b.y2); d = Math.min(d, q - lerp(b.r1, b.r2, t)); } return d < 0 ? -22 : 17 * Math.exp(-Math.pow((d - 170) / 110, 2)) - 22 * Math.exp(-Math.pow(d / 70, 2)); };
  const WALES = [
    [1180, -80, 1620, 520, 2560, 660, 150, 38], [1120, 640, 1760, 1060, 2660, 820, 160, 42], [2980, -60, 2420, 700, 2660, 1640, 190, 34], [1330, 1260, 1900, 1380, 2300, 1180, 140, 32],
    [640, 420, 260, 430, -160, 720, 130, 34], [640, 1080, 260, 1330, -160, 1280, 140, 34],
    [420, 2860, 40, 2400, 220, 1700, 130, 30], [420, 2800, 900, 3180, 1480, 3020, 130, 26],
    [2280, 2460, 2000, 2060, 2160, 1480, 140, 38], [2860, 2400, 2960, 1980, 2760, 1440, 140, 36]];
  steps.push(() => { tmp.calm = wales(grid(-94, -94, 3428, 3428, 24, (x, y) => Math.sin(x * .0046 + Math.sin(y * .0027) * 1.8) * Math.sin(y * .0039 + 1 + Math.sin(x * .0031) * 1.5) * 7), WALES); });
  steps.push(() => { const { z, nx, ny, x: X, y: Y, g } = tmp.calm; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = X + i * g, y = Y + j * g; z[j * nx + i] += edge(x, y) * .72 + (x > 1500 && y > 1900 ? nest(x, y) : 0); } });
  steps.push(() => { const S = .12; art.calm = relief(-94, -94, 3428, 3428, S, tmp.calm, { press: 1, tint: [88, 79, 64], hi: 2, lo: 1, crease: .3, crest: .3, from: [(FROM[0] + 94) * S, (FROM[1] + 94) * S] }); });

  let took = 0, rest = false; // on a slow machine the quilt is let down every other frame only: nobody sees it, but everybody sees a stutter
  function sleeper(c, k, fx, fy) {
    if (!ready || k <= 0) return; now.k = clamp(k * c.globalAlpha); if (fx !== BODY.x || fy !== BODY.y || BODY.left > 0) { if (took > 7 && !rest) rest = true; else { rest = false; const a = performance.now(); bodyUnder(fx, fy); took += (performance.now() - a - took) * .3; } }
    c.save(); c.globalAlpha *= k; c.imageSmoothingQuality = 'low'; press(c, art.calm); for (const [o, how] of [[BODY.lo, 'multiply'], [BODY.hi, 'color-dodge']]) { c.globalCompositeOperation = how; c.drawImage(o.img, 6 / G, 6 / G, 3428 / G, 3428 / G, -94, -94, 3428, 3428); } c.restore(); // as far as the edge of the quilt and no further: its binding is 34 wide
  }

  // ---------------------------------------------------------------- the room
  const FLOOR = -330; // where the wall meets the floor
  const felt = (o, k) => { o.c.save(); o.c.scale(k, k); return new Felt(o.c, o.S * k * 1.6); }, up = (p, k) => p.map(q => [q[0] / k, q[1] / k]); // the same felt kit, cut several times larger. Give the context back with F.c.restore()
  steps.push(() => { // eight floorboards, as a tile
    const w = 1840, h = 2600, S = .25, t = art.boards = sheet(0, 0, w, h, S), c = t.c, R = rng(17), tones = ['#8d6749', '#7f5b41', '#96704f', '#876246', '#7a573e', '#916a4b', '#83603f', '#8a6448'];
    for (let i = 0; i < 8; i++) {
      const x = i * 230, j = h * (.04 + R() * .42), j2 = j + h * (.36 + R() * .14); for (const [y0, y1, d] of [[0, j, 0], [j, j2, .08], [j2, h, 0]]) { c.fillStyle = dark(tones[(i * 3) % 8], d); c.fillRect(x, y0, 230, y1 - y0); } c.save(); c.beginPath(); c.rect(x, 0, 230, h); c.clip(); for (let k = 0; k < 15; k++) { const gx = x + R() * 230, a = 6 + R() * 12, ph = R() * 6; c.beginPath(); for (let y = 0; y <= h; y += 65) c.lineTo(gx + Math.sin(y / h * TAU + ph) * a + Math.sin(y / h * TAU * 3 + ph) * a * .3, y); c.lineWidth = 3 + R() * 7; c.strokeStyle = R() < .6 ? 'rgba(48,24,26,.13)' : 'rgba(255,226,180,.09)'; c.stroke(); } c.restore();
      c.fillStyle = 'rgba(28,12,22,.55)'; c.fillRect(x + 222, 0, 8, h); for (const q of [j, j2]) c.fillRect(x, q - 4, 230, 7); c.fillStyle = 'rgba(255,226,180,.16)'; c.fillRect(x + 1, 0, 6, h); for (const nx of [44, 186]) for (const ny of [j - 34, j + 34, j2 - 34, j2 + 34]) { c.beginPath(); c.arc(x + nx, ny, 7, 0, TAU); c.fillStyle = 'rgba(30,14,20,.5)'; c.fill(); }
    }
  });
  steps.push(() => { // wallpaper: a stem, three leaves and a bud, over and over
    const w = 420, h = 560, S = .4, t = art.paper = sheet(0, 0, w, h, S), c = t.c; c.fillStyle = '#9c8274'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(255,255,245,.05)'; c.fillRect(0, 0, w / 2, h); c.lineCap = 'round';
    for (const [X, Y, f] of [[105, 150, 1], [315, 430, -1]]) for (const oy of [0, -h, h]) { c.save(); c.translate(X, Y + oy); c.scale(f * .8, .8); c.strokeStyle = '#a98f80'; c.lineWidth = 9; c.beginPath(); c.moveTo(-26, 96); c.quadraticCurveTo(22, 40, 0, -64); c.stroke(); c.fillStyle = '#ab9182'; for (const [x, y, a] of [[-20, 44, -2.4], [26, 18, -.7], [-22, -8, -2.5]]) { c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.ellipse(26, 0, 34, 15, 0, 0, TAU); c.fill(); c.restore(); } for (let i = 0; i < 5; i++) { const a = i / 5 * TAU - 1.5; c.beginPath(); c.arc(Math.cos(a) * 17, -84 + Math.sin(a) * 17, 14, 0, TAU); c.fillStyle = '#b9a08e'; c.fill(); } c.beginPath(); c.arc(0, -84, 9, 0, TAU); c.fillStyle = '#9a7f6e'; c.fill(); c.restore(); }
    weave(c, 560, .04);
  });
  steps.push(() => { // a rag rug, plaited and wound round and round
    const o = art.rug = sheet(-1720, 380, 1960, 2560, .34), c = o.c, cx = -760, cy = 1640, cols = ['#6b7486', '#8a7064', '#978561', '#72795f', '#a99b80', '#7a6670', '#64797a', '#8f7254']; c.save(); c.fillStyle = 'rgba(22,8,34,.35)'; c.beginPath(); c.ellipse(cx + 26, cy + 34, 890, 1200, 0, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(cx, cy - 306); c.lineTo(cx, cy + 306); c.lineWidth = 130; c.lineCap = 'round'; c.strokeStyle = cols[4]; c.stroke(); for (let i = 0, rx = 884, ry = 1190; rx > 60; i++, rx -= 68, ry -= 68) {
      const p = [], n = Math.round((rx + ry) * .034) * 2, col = cols[(i * 3) % cols.length]; for (let a = 0; a <= n; a++) p.push([cx + Math.cos(a / n * TAU) * rx, cy + Math.sin(a / n * TAU) * ry]); trace(c, p); c.lineWidth = 70; c.strokeStyle = dark(col, .28); c.stroke(); c.lineWidth = 58; c.strokeStyle = col; c.stroke();
      c.lineCap = 'round'; for (let a = 0; a < n; a++) { const A = p[a], B = p[a + 1], l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / l, uy = (B[1] - A[1]) / l, s = a % 2 ? 1 : -1, mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2; c.beginPath(); c.moveTo(mx - ux * 14 - uy * 4 * s, my - uy * 14 + ux * 4 * s); c.quadraticCurveTo(mx + ux * 4 + uy * 12 * s, my + uy * 4 - ux * 12 * s, mx + ux * 17 + uy * 21 * s, my + uy * 17 - ux * 21 * s); c.lineWidth = 13; c.strokeStyle = s > 0 ? light(col, .2) : dark(col, .16); c.stroke(); }
    }
    c.restore(); shrink(o);
  });
  steps.push(() => { // slippers, kicked off
    const o = art.slippers = sheet(-900, 900, 760, 760, .55), c = o.c, K = 6; for (const [x, y, a, f] of [[-620, 1300, -.16, 1], [-340, 1250, .2, -1]]) {
      c.save(); c.translate(x, y); c.rotate(a); c.scale(f, 1); const F = felt(o, K), P = q => smooth(up(q, K), true, 3); F.piece(P([[-64, 244], [-96, 120], [-88, -60], [-108, -190], [-56, -282], [30, -284], [96, -208], [96, -60], [84, 120], [58, 244], [0, 276]]), '#b79c86', { stitch: false, lift: 6 });
      F.wool(P([[-52, 226], [-78, 110], [-70, -40], [0, -80], [76, -40], [68, 110], [46, 226], [0, 250]]), '#e6dac4', 6, { curl: 4.5, lift: 0 }); F.piece(P([[-92, 40], [-90, -60], [-112, -190], [-58, -288], [30, -290], [100, -210], [98, -60], [90, 40], [46, -40], [0, -62], [-48, -40]]), '#7d6484', { inset: 3.2, stitch: '#c9b3c6', sw: 1.5, dash: [4, 3.4], lift: 1.6 }); F.c.restore(); c.restore();
    } shrink(o);
  });
  const WOOD = '#8b6246';
  function plank(F, q, col, o = {}) { // the quilt is sewn and the room is not: wood has grain in it, and light along its upper edge, and no seam
    F.piece(q, col, { stitch: false, lift: o.lift, fuzz: .3, edge: .4 }); const c = F.c, X = q.map(p => p[0]), Y = q.map(p => p[1]), x0 = Math.min(...X), y0 = Math.min(...Y), w = Math.max(...X) - x0, h = Math.max(...Y) - y0, R = rng(Math.abs(Math.round(x0 * 7 + y0 * 3 + w)) + 1), flat = w > h, L = flat ? w : h, T = flat ? h : w, n = Math.max(2, Math.min(8, Math.round(T / 5)));
    c.save(); trace(c, q); c.clip(); c.lineCap = c.lineJoin = 'round'; for (let i = 0; i < n; i++) { const a = (i + .25 + R() * .5) / n * T, s = R() * 6, d = Math.min(2.2, T * .05 + .4), e = .3 + R() * .3; c.beginPath(); for (let j = 0; j <= 18; j++) { const u = j / 18 * L, v = a + Math.sin(j * e + s) * d; flat ? c.lineTo(x0 + u, y0 + v) : c.lineTo(x0 + v, y0 + u); } c.lineWidth = .6 + R() * .9; c.strokeStyle = i % 3 === 1 ? 'rgba(255,222,172,.16)' : 'rgba(48,22,22,.24)'; c.stroke(); } c.restore();
  }
  const knob = (F, x, y, r) => { F.piece(oval(x, y, r, r), '#c39a52', { stitch: false, lift: 1.6, fuzz: 0, edge: .5 }); F.dot(x - r * .28, y - r * .34, r * .3, 'rgba(255,246,214,.8)'); };
  steps.push(() => { // the bedside table, as far as the quilt lets us see it
    const o = art.table = sheet(-960, -520, 1160, 1120, .5), c = o.c, K = 6, F = felt(o, K), P = (q, r = 0) => hard(up(q, K), r); for (const x of [-866, 20]) plank(F, P([[x, 60], [x + 96, 60], [x + 80, 520], [x + 20, 520]], 2), dark(WOOD, .2));
    plank(F, P([[-880, -190], [130, -190], [130, 150], [-880, 150]], 2), dark(WOOD, .08)); plank(F, P([[-800, -130], [60, -130], [60, 96], [-800, 96]], 3), WOOD, { lift: 2 }); knob(F, -370 / K, -16 / K, 7.5); plank(F, P([[-860, -470], [120, -470], [160, -176], [-910, -176]], 4), light(WOOD, .12), { lift: 5 }); F.c.restore();
    c.save(); c.fillStyle = '#16081f'; c.globalAlpha = .12; for (const [x, y, rx, ry] of [[LX + 70, -258, 180, 34], [RAD.x + 50, -240, 220, 34], [-716, -246, 76, 22], [-270, -184, 110, 16]]) for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse(x + i * 7, y, rx + i * 12, ry + i * 7, 0, 0, TAU); c.fill(); } c.restore(); shrink(o); // what the lamp and the rest of it stand on
  });
  const hem = x => 3640 + Math.sin(x * .0092) * 12 + Math.sin(x * .0231 + 1) * 6;
  steps.push(() => { // below the quilt: the sheet hanging in soft pleats, the rail, two feet
    const o = art.foot = sheet(-120, 3300, 3500, 640, .5), c = o.c, K = 7; let F = felt(o, K); for (const x of [40, 3080]) plank(F, hard(up([[x, 3580], [x + 130, 3580], [x + 104, 3820], [x + 26, 3820]], K), 2), '#6d4a36'); F.c.restore();
    const dk = c.createLinearGradient(0, 3600, 0, 3745); for (const [at, a] of [[0, .86], [.35, .8], [.6, .42], [1, 0]]) dk.addColorStop(at, 'rgba(20,8,24,' + a + ')'); c.fillStyle = dk; c.fillRect(-10, 3560, 3260, 190); const p = [[-30, 3310], [3270, 3310]]; for (let x = 3270; x >= -30; x -= 30) p.push([x, hem(x)]); soft(c, p, 3, 12, 34, .15); trace(c, p); c.fillStyle = '#e9dfcd'; c.fill(); c.save(); c.clip(); c.save(); c.scale(2, 2); c.fillStyle = c.createPattern(cloth('bed-linen', FAB.plain('#efe6d6')), 'repeat'); c.fillRect(-60, 1650, 1750, 210); c.restore();
    lay(c, relief(-120, 3300, 3500, 400, .25, (x, y) => Math.sin(x * .0092) * 20 * sm(3290, 3680, y) - (y - 3300) * .12, { hi: .5, lo: .5, scrap: 1 }));
    for (let i = 0, R = rng(52); i < 15; i++) { const x = 96 + i * 222 + (R() - .5) * 46, d = (R() - .5) * 18, f = R() < .5 ? -1 : 1, g = c.createLinearGradient(x, 0, x + f * 74, 0), at = (u, y) => x + d * (y - 3300) / 340 + u * f; g.addColorStop(0, 'rgba(58,40,66,.5)'); g.addColorStop(.3, 'rgba(58,40,66,.2)'); g.addColorStop(1, 'rgba(58,40,66,0)'); c.fillStyle = g; trace(c, [[at(0, 3300), 3300], [at(44, 3300), 3300], [at(92, 3700), 3700], [at(0, 3700), 3700]]); c.fill(); taper(c, [0, .25, .5, .75, 1].map(t => [at(0, 3290 + t * 400), 3290 + t * 400]), 7, 'rgba(48,30,56,.6)'); taper(c, [0, .25, .5, .75, 1].map(t => [at(-9, 3290 + t * 400), 3290 + t * 400]), 9, 'rgba(255,250,236,.5)'); } c.restore(); // pressed pleats, each lying over the next
    c.save(); c.lineCap = 'round'; c.setLineDash([22, 16]); const q = []; for (let x = -10; x <= 3250; x += 30) q.push([x, hem(x) - 30]); trace(c, q, false); c.lineWidth = 6; c.strokeStyle = 'rgba(120,104,120,.7)'; c.stroke(); c.restore(); const g = c.createLinearGradient(0, 3330, 0, 3450); g.addColorStop(0, INKY + '.62)'); g.addColorStop(1, INKY + '0)'); c.save(); trace(c, p); c.clip(); c.fillStyle = g; c.fillRect(-120, 3300, 3500, 160); c.restore(); shrink(o);
  });
  steps.push(() => { // on either side the sheet hangs out a little. By day that was all there was past the edge of the quilt
    const o = art.sides = sheet(-260, -320, 3760, 3700, .22), c = o.c, R = rng(61);
    for (const s of [0, 1]) {
      const X = x => s ? 3240 - x : x, out = y => -150 - 13 * Math.sin(y * .0023 + s * 2.1) - 8 * Math.sin(y * .0067 + s), p = [[X(40), -260]]; for (let y = -260; y <= 3330; y += 30) p.push([X(out(y)), y]); p.push([X(40), 3330]);
      soft(c, p, 3, 12, 30, .15); trace(c, p); c.fillStyle = s ? '#c9beb4' : '#e6dbc8'; c.fill(); c.save(); trace(c, p); c.clip();
      for (let i = 0; i < 17; i++) { const y = -180 + i * 212 + (R() - .5) * 90, d = (R() - .3) * 90, q = [0, .33, .66, 1].map(u => [X(lerp(-40, -190, u)), y + d * u * u]); taper(c, q, 26, 'rgba(48,30,56,.34)'); taper(c, q.map(v => [v[0], v[1] - 20]), 22, 'rgba(255,250,236,.42)'); } // folds, running out from under it
      const g = c.createLinearGradient(X(-60), 0, X(-176), 0); g.addColorStop(0, INKY + '.55)'); g.addColorStop(.4, INKY + '.14)'); g.addColorStop(1, INKY + '.34)'); c.fillStyle = g; c.fillRect(s ? 3190 : -260, -320, 310, 3700); c.restore();
      c.save(); c.setLineDash([20, 15]); c.lineCap = 'round'; const q = []; for (let y = -230; y <= 3320; y += 30) q.push([X(out(y) + 20), y]); trace(c, q, false); c.lineWidth = 5; c.strokeStyle = 'rgba(120,104,120,.7)'; c.stroke(); c.restore();
    } shrink(o);
  });
  steps.push(() => { // the shadows the bed and the table leave on the floor and the wall
    art.gloom = shadow(-1900, -1800, 6400, 6600, .035, 4, c => { c.globalAlpha = .62; c.fillRect(-60, -200, 3620, 3980); c.globalAlpha = .5; c.fillRect(3300, 100, 420, 3700); c.globalAlpha = .55; c.fillRect(-820, 40, 1000, 620); c.globalAlpha = .4; c.fillRect(120, -1080, 3300, 800); });
  });
  /* The window above the bed. Only tall screens see it, and it is where the moonlight comes from. Each curtain hangs from a pole and is tied back in the middle. */
  const CURTAIN = [[-3168, 1092, 1588], [-2960, 1100, 1560], [-2758, 1108, 1520], [-2540, 1120, 1474], [-2318, 1128, 1450], [-2130, 1118, 1476], [-1966, 1104, 1510], [-1800, 1092, 1534], [-1664, 1084, 1546]]; // y, and where the left one begins and ends there. The right one is its mirror image. slit() in the light has to agree with it
  steps.push(() => {
    const o = art.window = sheet(920, -3300, 2160, 1720, .36), c = o.c, K = 7, fr = '#b9ad98'; let F = felt(o, K); const P = (q, r = 1) => hard(up(q, K), r); F.piece(P([[1380, -3074], [2620, -3074], [2620, -1790], [1380, -1790]]), fr, { inset: 3, stitch: '#8d8272', sw: 1.2, lift: 2 }); F.piece(P([[1320, -1807], [2680, -1807], [2710, -1719], [1290, -1719]], 2), light(fr, .16), { inset: 3, stitch: '#8d8272', sw: 1.2, lift: 3 }); F.c.restore();
    const g = c.createLinearGradient(0, -3020, 0, -1825); g.addColorStop(0, '#26335e'); g.addColorStop(1, '#5a72a8'); for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) { const x = 1450 + i * 570, y = -3013 + j * 405; c.fillStyle = g; c.fillRect(x, y, 530, 370); c.fillStyle = 'rgba(10,6,24,.4)'; c.fillRect(x, y, 530, 20); c.fillRect(x, y, 16, 370); }
    c.save(); c.lineCap = 'round'; c.lineWidth = 8; c.strokeStyle = 'rgba(241,234,214,.8)'; for (const [x, y, r] of [[1664, -2860, 11], [1866, -2944, 8], [1812, -2712, 7], [2112, -2736, 9], [2148, -2950, 7], [1640, -2500, 7], [1884, -2380, 10], [2336, -2520, 8], [2146, -2320, 7], [1742, -2110, 8]]) { c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); c.stroke(); } c.restore(); // ten stars, two stitches each
    F = felt(o, K); F.piece(oval(2286 / K, -2822 / K, 14), '#f1ead6', { inset: 3, stitch: '#cfc6b2', sw: 1, lift: 0, edge: .3 }); for (const [x, y, r] of [[2262, -2850, 15], [2316, -2806, 20], [2270, -2786, 10]]) F.dot(x / K, y / K, r / K, 'rgba(176,166,150,.5)'); F.c.restore(); settle(o);
  });
  steps.push(() => {
    const o = art.window, c = o.c, K = 7, edge1 = [1, 2].map(e => smooth(CURTAIN.map(q => [q[e], q[0]]), false, 24)), where = (e, y) => { const p = edge1[e]; let i = 1; while (i < p.length - 1 && p[i][1] < y) i++; const a = p[i - 1], b = p[i]; return lerp(a[0], b[0], clamp((y - a[1]) / (b[1] - a[1] || 1))); };
    for (const right of [0, 1]) {
      const X = x => right ? 4000 - x : x, N = 7, p = edge1[0].map(q => [X(q[0]), q[1]]), [a0, b0] = [where(0, -1664), where(1, -1664)], [a1, b1] = [where(0, -3168), where(1, -3168)]; for (let i = 1; i < 28; i++) p.push([X(lerp(a0, b0, i / 28)), -1658 + Math.sin(i / 28 * N * TAU) * 9 + Math.sin(i * .19 + right) * 8]); for (let i = edge1[1].length - 1; i >= 0; i--) p.push([X(edge1[1][i][0]), edge1[1][i][1]]); for (let i = 27; i > 0; i--) p.push([X(lerp(a1, b1, i / 28)), -3164 - Math.abs(Math.sin(i / 28 * N * Math.PI)) * 14]);
      soft(c, p, 4, 30, 40, .1); trace(c, p); c.save(); c.clip(); c.save(); c.scale(2.6, 2.6); c.fillStyle = c.createPattern(cloth('bed-curtain', FAB.sprig('#8c7f63', '#9b8e70', '#c2ad7c')), 'repeat'); c.fillRect(300, -1300, 1000, 800); c.restore();
      let row = null, a = 0, b = 1, tie = 0; const pleat = (x, y) => { if (y !== row) { row = y; a = where(0, y); b = where(1, y); tie = Math.exp(-Math.pow((y + 2318) / 170, 2)); } const u = (X(x) - a) / (b - a), v = u * N + Math.sin(y * .0021 + right * 2) * .22 * (1 - tie) + Math.sin(u * 5 + right) * .3; return (1 - Math.pow(Math.abs(Math.sin(v * Math.PI)), 1.6)) * -34 * (1 - tie * .35) + Math.sin(v * TAU * 2 + y * .004) * 4 + (y + 2318) * (b - a < 1 ? 0 : .02); };
      lay(c, relief(right ? 2400 : 1060, -3200, 540, 1580, .36, pleat, { hi: .62, lo: .95, crease: .5, scrap: 1 })); c.restore();
      const F = felt(o, K), T = q => smooth(up(q.map(v => [X(v[0]), v[1]]), K), true, 3); F.piece(T([[1100, -2376], [1290, -2322], [1466, -2348], [1472, -2290], [1290, -2262], [1096, -2320]]), '#6f6348', { inset: 2.2, stitch: '#b9a878', sw: 1, lift: 1.6 }); F.dot(X(1106) / K, -2348 / K, 3.4, '#c9a055'); F.c.restore();
    }
    const F = felt(o, K); F.piece(hard(up([[1000, -3240], [3000, -3240], [3000, -3204], [1000, -3204]], K), 1), WOOD, { stitch: false, lift: 3, edge: .5 }); for (const x of [984, 3016]) F.piece(oval(x / K, -3222 / K, 6.4), light(WOOD, .1), { stitch: false, lift: 2, edge: .5 }); F.c.restore();
    c.save(); c.lineWidth = 9; for (const right of [0, 1]) for (let i = 0; i < 7; i++) { const x = lerp(1092, 1588, (i + .5) / 7), X = right ? 4000 - x : x; c.strokeStyle = INKY + '.35)'; c.beginPath(); c.ellipse(X + 4, -3206, 13, 34, 0, 0, TAU); c.stroke(); c.strokeStyle = '#c9a055'; c.beginPath(); c.ellipse(X, -3212, 13, 34, 0, 0, TAU); c.stroke(); } c.restore(); settle(o); shrink(o);
  });
  steps.push(() => { // a chair with yesterday's jumper on it, and the boots under it. Only wide screens ever see this corner
    const o = art.chair = sheet(3920, -1180, 1120, 2280, .34), c = o.c, K = 7, w = '#80593f'; c.save(); c.fillStyle = '#16081f'; c.globalAlpha = .1; for (let i = 0; i < 5; i++) { c.beginPath(); c.ellipse(4530 + i * 22, 900 + i * 6, 430 + i * 14, 90 + i * 12, 0, 0, TAU); c.fill(); c.fillRect(4160 + i * 16, -1000 + i * 10, 700, 740); } c.restore();
    let F = felt(o, K); const P = (q, r = 1) => hard(up(q, K), r), bit = (q, col, r = 1.5) => plank(F, P(q, r), col, { lift: 2 }); for (const y of [-960, -730, -500]) bit([[4140, y], [4790, y], [4790, y + 112], [4140, y + 112]], w, 3); for (const x of [4130, 4800]) bit([[x - 34, -1060], [x + 34, -1060], [x + 36, -150], [x - 36, -150]], light(w, .08), 3); for (const x of [4150, 4780]) bit([[x - 26, 60], [x + 26, 60], [x + 22, 700], [x - 22, 700]], dark(w, .3));
    for (const [x, f] of [[4370, -1], [4560, 1]]) { const q = [[x - 62, 330], [x + 62, 330], [x + 58, 660], [x + 70 + (f > 0 ? 40 : 0), 760], [x + 74 + (f > 0 ? 46 : 0), 836], [x - 74 - (f < 0 ? 46 : 0), 836], [x - 70 - (f < 0 ? 40 : 0), 760], [x - 58, 660]]; F.piece(smooth(up(q, K), true, 3), '#5d6b4a', { inset: 3, stitch: '#93a37c', sw: 1.1, lift: 2 }); F.piece(P([[x - 66, 322], [x + 66, 322], [x + 66, 366], [x - 66, 366]], 2), '#73825c', { stitch: false, lift: 1 }); }
    bit([[4130, 520], [4800, 520], [4800, 574], [4130, 574]], dark(w, .14)); bit([[4110, -190], [4820, -190], [4890, 80], [4040, 80]], light(w, .14), 3); bit([[4036, 80], [4894, 80], [4886, 176], [4044, 176]], dark(w, .06), 2); for (const x of [4086, 4846]) bit([[x - 34, 176], [x + 34, 176], [x + 26, 940], [x - 26, 940]], w);
    const J = '#6d7f9b'; F.piece(smooth(up([[4190, -250], [4460, -270], [4730, -246], [4776, -130], [4790, 6], [4480, 26], [4150, 8], [4160, -130]], K), true, 4), J, { inset: 4, stitch: '#a9b8cc', sw: 1.2, lift: 4 }); F.piece(smooth(up([[4196, -200], [4460, -214], [4726, -196], [4756, -96], [4480, -76], [4176, -94]], K), true, 4), light(J, .1), { stitch: false, lift: 2 }); F.piece(smooth(up([[4590, -60], [4712, -70], [4742, 60], [4728, 300], [4616, 306], [4606, 70]], K), true, 4), J, { inset: 3, stitch: '#a9b8cc', sw: 1.2, lift: 3 });
    for (let i = 0; i < 7; i++) F.run(up([[4250 + i * 66, -186], [4244 + i * 68, -104]], K), 'rgba(214,224,238,.35)', { w: 1, dash: [2.4, 2.2] }); F.c.restore(); shrink(o); o.x += 170; // a little further off than it was drawn, or a nearly square screen would show a sliver of it
  });
  const tiled = (c, key, x, y, X0, Y0, X1, Y1) => { const t = art[key], f = t.fill || (t.fill = c.createPattern(t.img, 'repeat')); c.save(); c.imageSmoothingQuality = 'low'; c.translate(x, y); c.scale(1 / t.S, 1 / t.S); c.fillStyle = f; c.fillRect((X0 - x) * t.S, (Y0 - y) * t.S, (X1 - X0) * t.S, (Y1 - Y0) * t.S); c.restore(); };
  function under(c, t, o = {}) {
    if (!ready) return; c.save(); c.imageSmoothingQuality = 'low'; const X0 = -15000, X1 = 18000, Y0 = -15000, Y1 = 18000, K = FLOOR - 190;
    c.fillStyle = '#815e43'; c.fillRect(X0, FLOOR - 120, X1 - X0, Y1 - FLOOR); c.fillStyle = '#9d8376'; c.fillRect(X0, Y0, X1 - X0, FLOOR - Y0); // a plain coat first, so that the joins between the tiles have something solid behind them
    tiled(c, 'boards', -60, FLOOR, X0, FLOOR, X1, Y1); tiled(c, 'paper', -40, K, X0, Y0, X1, K);
    c.fillStyle = '#c3b79f'; c.fillRect(X0, K, X1 - X0, 190); c.fillStyle = 'rgba(255,248,226,.45)'; c.fillRect(X0, K, X1 - X0, 16); c.fillStyle = 'rgba(50,26,36,.28)'; c.fillRect(X0, K + 30, X1 - X0, 9); c.fillStyle = 'rgba(24,10,22,.6)'; c.fillRect(X0, FLOOR - 12, X1 - X0, 16); const g = c.createLinearGradient(0, FLOOR, 0, FLOOR + 260); g.addColorStop(0, INKY + '.4)'); g.addColorStop(1, INKY + '0)'); c.fillStyle = g; c.fillRect(X0, FLOOR, X1 - X0, 260);
    lay(c, art.window); lay(c, art.chair); lay(c, art.rug); lay(c, art.slippers); lay(c, art.gloom); lay(c, art.sides); lay(c, art.table); lay(c, art.foot); c.restore();
  }

  // ---------------------------------------------------------------- what lies over the top edge of the quilt
  const LINEN = '#efe6d6', linen = () => cloth('bed-linen', FAB.plain(LINEN)), LX = -470, RAD = { x: -96, y: -400, k: 4.05 };
  const pillowP = (cx, cy, w, h, a) => smooth([[-.5, -.46], [-.25, -.5], [0, -.49], [.25, -.5], [.5, -.46], [.485, -.2], [.48, 0], [.49, .22], [.5, .46], [.25, .5], [0, .49], [-.25, .5], [-.5, .46], [-.49, .2], [-.48, 0], [-.485, -.2]].map(([x, y]) => [cx + x * w * Math.cos(a) - y * h * Math.sin(a), cy + x * w * Math.sin(a) + y * h * Math.cos(a)]), true, 24);
  steps.push(() => { // headboard
    const o = art.over = sheet(-960, -1320, 4460, 2240, .42), K = 8, F = felt(o, K), top = x => -1090 - 110 * Math.sin(Math.PI * clamp((x - 150) / 2960)), p = [[150, -240]], q = [[330, -260]]; for (let x = 150; x <= 3110; x += 80) p.push([x, top(x)]); p.push([3110, -240]); plank(F, hard(up(p, K), 1), '#7d533a', { lift: 5 }); for (let x = 330; x <= 2930; x += 80) q.push([x, top(x) + 170]); q.push([2930, -260]); F.piece(hard(up(q, K), 1), '#68432f', { stitch: false, lift: 0 });
    for (let x = 470; x < 2900; x += 258) plank(F, hard(up([[x - 70, -260], [x - 70, top(x) + 170], [x + 70, top(x) + 170], [x + 70, -260]], K), 1), '#845b41', { lift: 2 }); for (const x of [90, 3170]) { plank(F, hard(up([[x - 66, -1110], [x + 66, -1110], [x + 66, -180], [x - 66, -180]], K), 2), '#835940', { lift: 4 }); F.piece(oval(x / K, -1160 / K, 9.5, 9.5), '#8d6348', { stitch: false, lift: 3 }); } F.c.restore();
  });
  const rays = (R, x, y, a0, a1, n, r0, r1, w, h) => { const l = []; for (let i = 0; i < n; i++) { const a = lerp(a0, a1, (i + .5 + (R() - .5) * .6) / n), b = a + (R() - .5) * .34, s = r0 * (.85 + R() * .3), e = lerp(r0, r1, .45 + R() * .55); l.push([x + Math.cos(a) * s, y + Math.sin(a) * s, x + Math.cos(b) * e, y + Math.sin(b) * e, w * (.75 + R() * .6), h * (.6 + R() * .7)]); } return l; }; // creases running out from a corner, or from under a head
  const HD = [806, -588], PIL = [[2370, -590, 1420, 770, .03], [800, -600, 1440, 800, -.025]];
  for (const id of [0, 1]) steps.push(() => { // two pillows, and the down in them
    const c = art.over.c, [x, y, w, h, a] = PIL[id], p = pillowP(x, y, w, h, a), R = rng(71 + id * 8), X = w * .47, Y = h * .45; if (!id) { trace(c, hard([[120, -900], [3140, -900], [3230, 60], [30, 60]], 90, 40)); c.fillStyle = dark(LINEN, .16); c.fill(); }
    const fl = [].concat(rays(R, x - X, y - Y, .12, 1.45, 5, 46, 330, 30, 13), rays(R, x + X, y - Y, 1.7, 3.02, 5, 46, 330, 30, 13), rays(R, x - X, y + Y, -1.4, -.15, 4, 60, 320, 32, 12), rays(R, x + X, y + Y, -3, -1.75, 4, 60, 320, 32, 12), id ? rays(R, HD[0], HD[1] + 30, -3.7, .56, 13, 205, 450, 27, 12) : [[2240, -720, 2460, -650, 60, -10], [2500, -560, 2260, -490, 56, 9], [2020, -604, 2150, -700, 32, 8], [2076, -556, 2260, -600, 34, 8], [1812, -560, 1738, -640, 30, 7]]);
    under1(c, [x - 900, y - 560, 1800, 1200], 52, 70, 2, .52, g => { trace(g, p); g.fill(); }); trace(c, p); c.save(); c.clip(); c.save(); c.translate(x, y); c.rotate(a); c.scale(2, 2); c.fillStyle = c.createPattern(linen(), 'repeat'); c.fillRect(-500, -300, 1000, 600); c.restore(); c.save(); c.setLineDash([20, 14]); c.lineCap = 'round'; trace(c, pillowP(x, y, w - 74, h - 74, a)); c.lineWidth = 5; c.strokeStyle = 'rgba(126,110,124,.5)'; c.stroke(); c.restore();
    lay(c, relief(x - w * .56, y - h * .6, w * 1.12, h * 1.2, .23, grid(x - w * .56, y - h * .6, w * 1.12, h * 1.2, 10, (px, py) => { const dx = px - x, dy = py - y, u = (dx * Math.cos(a) + dy * Math.sin(a)) / (w * .5), v = (-dx * Math.sin(a) + dy * Math.cos(a)) / (h * .5), k = Math.max(0, 1 - Math.pow(Math.abs(u), 3.2)) * Math.max(0, 1 - Math.pow(Math.abs(v), 2.6)); let z = Math.pow(k, .62) * 200 + folds(fl, px, py); z -= id ? bump(Math.hypot((px - HD[0]) / 350, (py - HD[1] - 10) / 400)) * 105 : bump(Math.hypot((px - DOLL[0] - 40) / 320, (py - DOLL[1] - 10) / 250)) * 84; return z; }), { hi: .95, lo: .72, crease: .22, scrap: 1 })); c.restore();
  });

  // ---- whoever it is
  /* Asleep on their front after a long day, the face turned away into the pillow and one hand up beside it, open. All anybody sees of them is hair, an ear and that hand. */
  const SKIN = '#cb9b7e', HAIR = ramp(['#1b1216', '#2f1f1e', '#4a3127', '#6c4b37', '#936d4d', '#c39a70']), hairLight = up => .10 + filled(up) * .12 + Math.pow(lamplit(up), 2) * .46 + edgeOn(up, -.67, -.74) * .32;
  const FLANNEL = '#97a7b5', flannel = () => cloth('bed-pyjama', (x, n) => { x.fillStyle = FLANNEL; x.fillRect(0, 0, n, n); for (let i = 0; i < 8; i++) { x.fillStyle = '#8999aa'; x.fillRect(i * 30 + 4, 0, 12, n); x.fillStyle = '#b3bfc9'; x.fillRect(i * 30 + 22, 0, 2, n); } });
  steps.push(() => { // two shoulders and the back of a neck, before the covers go over them
    const c = art.over.c, b = [bone(600, -196, 150, 1060, -196, 150), bone(700, -268, 120, 930, -268, 120)]; under1(c, [340, -460, 1020, 480], 26, 16, 2, .5, g => { balls(g, b); g.fill(); });
    c.save(); balls(c, b); c.clip(); c.save(); c.translate(826, 0); c.scale(1.5, 1.5); c.fillStyle = c.createPattern(flannel(), 'repeat'); c.fillRect(-400, -400, 800, 500); c.restore(); const h = field(b, 400, -420, 880, 420, 8, 60).at(0); lay(c, relief(400, -420, 880, 420, .3, h, { hi: .6, lo: .8, k: .8, scrap: 1 })); c.restore();
    const n = [bone(824, -480, 88, 827, -356, 84)]; fillBalls(c, n, dark(SKIN, .08)); const g = c.createLinearGradient(730, 0, 930, 0); g.addColorStop(0, 'rgba(255,226,190,.3)'); g.addColorStop(.45, 'rgba(120,50,50,0)'); g.addColorStop(1, 'rgba(70,20,40,.55)'); c.save(); balls(c, n); c.clip(); c.fillStyle = g; c.fillRect(700, -600, 240, 380); c.restore();
    const col = smooth([[700, -378], [746, -322], [826, -296], [908, -322], [956, -378]], false, 8); for (const [w, s] of [[54, INKY + '.3)'], [45, light(FLANNEL, .12)]]) { trace(c, col, false); c.lineWidth = w; c.lineCap = 'round'; c.strokeStyle = s; c.stroke(); } c.save(); c.setLineDash([11, 9]); trace(c, col.map(q => [q[0], q[1] - 15]), false); c.lineWidth = 3.6; c.strokeStyle = '#dfe6ec'; c.stroke(); c.restore(); // the collar
  });
  /* The hand is one piece of felt, cut round: back of the hand up, thumb towards the face, four fingers lying together. Measured from the wrist, fingers up. */
  const HO = [1206, -404], HR = -.42, atHand = p => p.map(([x, y]) => [HO[0] + x * Math.cos(HR) - y * Math.sin(HR), HO[1] + x * Math.sin(HR) + y * Math.cos(HR)]);
  const PALM = [[-46, 20], [-54, -24], [-82, -58], [-116, -98], [-139, -140], [-128, -168], [-100, -158], [-76, -128], [-71, -140], [-79, -184], [-82, -228], [-66, -254], [-44, -242], [-37, -214], [-33, -256], [-18, -288], [6, -281], [15, -244], [17, -222], [25, -252], [42, -273], [62, -260], [65, -218], [64, -196], [75, -212], [92, -220], [104, -202], [98, -154], [86, -98], [66, -40], [48, 20]];
  steps.push(() => { // one arm, up on the pillow in its sleeve, and the hand lying where it fell
    const c = art.over.c, p = smooth(atHand(PALM), true, 4), sl = smooth([[1200, -90], [1172, -220], [1150, -340], [1136, -404], [1190, -440], [1258, -436], [1298, -340], [1352, -210], [1400, -90]], true, 12);
    under1(c, [980, -800, 560, 780], 22, 26, 1, .55, g => { trace(g, p); g.fill(); trace(g, sl); g.fill(); });
    trace(c, p); c.fillStyle = SKIN; c.fill(); c.save(); trace(c, p); c.clip(); const B = (a, b, r, d, e, s, z = 0, w = z) => { const [P, Q] = atHand([[a, b], [d, e]]); return bone(P[0], P[1], r, Q[0], Q[1], s, z, w); }, hand = [B(0, 10, 66, 4, -70, 82, 0, 6), B(4, -70, 82, 8, -130, 80, 6, 10), B(-52, -130, 38, -62, -226, 34, 22, 8), B(-12, -136, 38, -14, -258, 35, 26, 8), B(26, -132, 38, 40, -244, 35, 24, 8), B(62, -116, 36, 84, -196, 33, 18, 4), B(-50, -40, 44, -118, -138, 36, 6, 0)], hf = field(hand, 1040, -760, 360, 380, 5, 14).at(0);
    lay(c, relief(1040, -760, 360, 380, .42, hf, { hi: .42, lo: .6, k: .75, scrap: 1 })); c.restore(); for (const [x0, y0, x1, y1] of [[-37, -222, -32, -134], [16, -230, 8, -138], [64, -204, 46, -126], [-72, -134, -52, -86]]) { const q = [], m = atHand([[x0, y0], [x1, y1]]); for (let i = 0; i <= 8; i++) q.push([lerp(m[0][0], m[1][0], i / 8), lerp(m[0][1], m[1][1], i / 8)]); taper(c, q, 7, 'rgba(92,44,44,.6)'); }
    c.save(); trace(c, sl); c.clip(); c.save(); c.translate(1300, 0); c.rotate(-.3); c.scale(1.5, 1.5); c.fillStyle = c.createPattern(flannel(), 'repeat'); c.fillRect(-200, -400, 400, 420); c.restore(); const hs = field([bone(1304, -70, 112, 1198, -424, 68)], 1100, -480, 320, 420, 8).at(0), fl = [[1170, -230, 1310, -270, 22, 11], [1170, -320, 1280, -356, 20, 10], [1250, -180, 1370, -230, 24, 11]]; lay(c, relief(1100, -480, 320, 420, .4, (x, y) => hs(x, y) * .9 + folds(fl, x, y), { hi: .6, lo: .75, k: .9, scrap: 1 })); c.restore();
    const cuff = smooth([[1134, -366], [1196, -404], [1278, -402], [1268, -450], [1186, -454], [1110, -410]], true, 5); trace(c, cuff); c.fillStyle = light(FLANNEL, .16); c.fill(); c.save(); trace(c, cuff); c.clip(); const g = c.createLinearGradient(1114, 0, 1280, 0); g.addColorStop(0, 'rgba(255,246,226,.35)'); g.addColorStop(.4, INKY + '0)'); g.addColorStop(1, INKY + '.45)'); c.fillStyle = g; c.fillRect(1090, -490, 220, 150); c.restore(); c.save(); c.setLineDash([10, 8]); c.lineCap = 'round'; trace(c, smooth([[1130, -382], [1192, -418], [1270, -416]], false, 5), false); c.lineWidth = 3.4; c.strokeStyle = '#eef2f5'; c.stroke(); c.restore();
  });
  /* On the other pillow, tucked in: number twenty-four. She is cut from the same numbers as in cast.js, only larger, with her face to the hand, and worn where she is held. Nobody points at her. */
  const DOLL = [1912, -480], DK = 7.7, DR = -.2, atDoll = p => p.map(([x, y]) => [DOLL[0] - (x * Math.cos(DR) + y * Math.sin(DR)) * DK, DOLL[1] + (y * Math.cos(DR) - x * Math.sin(DR)) * DK]), ball = (x, y, r, z) => { const [p] = atDoll([[x, y]]); return bone(p[0], p[1], r * DK, p[0] + 1, p[1], r * DK, z * DK); };
  const WOOL = ramp(['#58465a', '#8d7a80', '#bfae9f', '#e4d8c5', '#f8f1e4', '#fffefa']), fleece = (c, F, r, seed) => { // curls of yarn, each with the light on one side of it and its own dark underneath
    const R = rng(seed), l = []; for (let y = F.Y; y < F.Y + F.H; y += r * .92) for (let x = F.X; x < F.X + F.W; x += r) { const X = x + (R() - .5) * r * 1.2, Y = y + (R() - .5) * r * 1.2, n = F.n(X, Y), a = R(), b = R(); if (F.w[n]) l.push([X, Y, n, X + Y + (a - .5) * r * 9, a, b]); } c.lineCap = 'round';
    for (const [x, y, n, , a, b] of l.sort((p, q) => q[3] - p[3])) { const up = F.up(n), v = .50 + filled(up) * .12 + lamplit(up) * .40 + (b - .5) * .12, q = r * (.78 + b * .44), t = a * 40; for (const [d, k, w, g, s, e] of [[.2, .6, .98, -.40, t, t + 4.4], [0, .6, .7, -.04, t, t + 4.4], [-.05, .62, .3, .2, -3.1, -1.5]]) { c.beginPath(); c.arc(x + d * q * .7, y + d * q, q * k, s, e); c.lineWidth = q * w; c.strokeStyle = WOOL(v + g); c.stroke(); } }
  };
  const EARN = [[6, -8.4], [10, -9.2], [15, -7.6], [19.4, -4.4], [21.6, -1.2], [19.8, 1], [15, .8], [10, -1], [6.2, -2.2]], MUZ = [[-2.8, 4], [3.2, 2.2], [9.2, 4], [8.4, 9], [3, 12.2], [-2.2, 9]], FACE = [[-9.5, -9], [.6, -12.5], [10.6, -9], [10.9, -1], [8.6, 8], [2.8, 12.9], [-4.4, 8], [-9, -1]], flip = p => p.map(([x, y]) => [1.6 - x, y]);
  steps.push(() => { // her wool, as much of it as the sheet leaves
    const c = art.over.c, B = [bone(1884, -376, 76, 2010, -384, 116), bone(2010, -384, 116, 2112, -376, 136)], F = field(B, 1740, -560, 560, 340, 6); under1(c, [1640, -700, 720, 520], 24, 26, 1, .62, g => { balls(g, B, 8); g.fill(); for (const e of [EARN, flip(EARN), FACE]) { trace(g, smooth(atDoll(e))); g.fill(); } });
    fillBalls(c, B, WOOL(.5)); fleece(c, F, 14.5, 24); const q = [], g = c.createLinearGradient(1670, 0, 2420, 0); for (const [k, a] of [[0, 0], [.25, .05], [.8, .05], [1, 0]]) g.addColorStop(k, 'rgba(40,16,36,' + a + ')'); for (let x = 1670; x <= 2420; x += 25) q.push([x, turnT(x) + 4]); c.strokeStyle = g; for (let w = 8; w < 72; w += 7) { trace(c, q, false); c.lineWidth = w; c.stroke(); } // and the dark where it disappears
  });
  steps.push(() => { // two ears, and the face with both eyes shut
    const o = art.over, c = o.c, P = q => smooth(up(atDoll(q), DK), true, 3), lit = (b, x, y, w, h) => lay(c, relief(x, y, w, h, .42, field(b, x, y, w, h, 5, 14).at(0), { hi: .5, lo: .62, k: .8, scrap: 1 })), L = q => up(atDoll(smooth(q, false, 1)), DK);
    const inn = [[9.6, -6], [13, -6.6], [17, -4.8], [19, -2.4], [17, -1], [13, -2.2], [9.8, -3.4]], b = [[8, -5.4, 3.8], [13, -4.2, 4], [18, -2, 3.2]]; for (const m of [q => q, flip]) { const w = smooth(atDoll(m(EARN)), true, 5); soft(c, w, 4, 9, 13, .11); let F = felt(o, DK); F.piece(P(m(EARN)), TAUPE, { stitch: false, lift: 0 }); F.piece(P(m(inn)), '#b78f86', { stitch: false, lift: 0, fuzz: .5 }); F.c.restore(); c.save(); trace(c, w); c.clip(); const q = m(b.map(v => [v[0], v[1]])).map((v, i) => ball(v[0], v[1], b[i][2], 0)); for (let i = 1; i < q.length; i++) { q[i - 1].x2 = q[i].x1; q[i - 1].y2 = q[i].y1; q[i - 1].r2 = q[i].r1; } const X = w.map(v => v[0]), Y = w.map(v => v[1]); lit(q, Math.min(...X) - 6, Math.min(...Y) - 6, 130, 110); c.restore(); }
    const f = smooth(atDoll(FACE), true, 5), z = smooth(atDoll(MUZ), true, 5); soft(c, f, 5, 12, 16, .1); let F = felt(o, DK); F.piece(P(FACE), TAUPE, { stitch: false, lift: 0 }); F.c.restore(); for (const x of [-2.4, 7]) { trace(c, atDoll(oval(x, -3.2, 4))); c.fillStyle = '#6d5b59'; c.fill(); }
    c.save(); trace(c, f); c.clip(); lit([ball(.6, -3, 12.4, 0), ball(1.8, 3, 10.4, 0)], 1790, -600, 230, 260); c.restore();
    F = felt(o, DK); F.run(inset(P(FACE), 1.7), '#8c7973', { close: true, w: .8, dash: [2.2, 2.4] }); F.piece(P(MUZ), '#836c62', { stitch: false, lift: .5 }); F.c.restore();
    c.save(); trace(c, z); c.clip(); { const [p] = atDoll([[4.4, 4.6]]), g = c.createRadialGradient(p[0], p[1], 3, p[0], p[1], 36); g.addColorStop(0, 'rgba(190,164,146,.55)'); g.addColorStop(1, 'rgba(190,164,146,0)'); c.fillStyle = g; c.fillRect(p[0] - 40, p[1] - 40, 80, 80); } lit([ball(3, 6.4, 7, 0)], 1800, -480, 150, 130); c.restore(); // the nose is bare from being held
    F = felt(o, DK); for (const x of [-2.4, 7]) F.cord(L([[x - 3.5, -2.5], [x - 1.9, -.9], [x, -.3], [x + 1.9, -.9], [x + 3.5, -2.5]]), '#dccab4', .8, { flat: true }); for (const [x, s] of [[1.4, -1], [5, 1]]) F.cord(L([[x - s * .5, 5.9], [x + s * .4, 6.6]]), '#3d2e30', 1.3, { flat: true }); F.cord(L([[.6, 9.3], [3, 10], [5.6, 9.2]]), '#3d2e30', .8, { flat: true });
    for (const [a, b, d, e] of [[-6.2, -9, -8.6, -7.6], [-6.6, -6.4, -9.9, -5.4], [-6.8, -3.8, -9.6, -3.2]]) F.cord(up(atDoll([[a, b], [d, e]]), DK), '#9db4cd', .95, { flat: true }); F.c.restore(); // that ear has been sewn on again
    const T = [ball(-3.6, -12, 4.6, 0), ball(.6, -13.2, 5.6, 1), ball(5.2, -12, 4.8, 0)], G = field(T, DOLL[0] - 130, DOLL[1] - 170, 260, 170, 5); under1(c, [DOLL[0] - 160, DOLL[1] - 200, 320, 240], 10, 14, 1, .5, g => { balls(g, T, 6); g.fill(); }); fillBalls(c, T, WOOL(.5)); fleece(c, G, 12, 77);
  });
  const turnY = x => 64 + Math.sin(x * .0041 + .5) * 12 - 34 * Math.exp(-Math.pow((x - 830) / 420, 2)), turnT = x => -252 + Math.sin(x * .0037 + 2) * 14 - 30 * Math.exp(-Math.pow((x - 830) / 460, 2)) - 138 * Math.exp(-Math.pow((x - 1950) / 280, 2));
  steps.push(() => { // the turned-down sheet
    const c = art.over.c, p = []; for (let x = -128; x <= 3368; x += 32) p.push([x, turnT(x)]); for (let x = 3368; x >= -128; x -= 32) p.push([x, turnY(x)]); under1(c, [-260, -420, 3760, 640], 26, 50, 2, .55, g => { trace(g, p); g.fill(); }); trace(c, p); c.save(); c.clip(); c.save(); c.scale(2, 2); c.fillStyle = c.createPattern(linen(), 'repeat'); c.fillRect(-100, -260, 1900, 340); c.restore();
    const hang = [[560, -300, 420, -160, 210, 110, 78, 17], [330, -300, 200, -210, -70, -40, 70, 14], [1130, -300, 1290, -150, 1560, 120, 78, 18], [1330, -290, 1560, -210, 1980, -70, 72, 15], [1850, -400, 1770, -250, 1600, -110, 56, 12], [2230, -330, 2360, -230, 2560, -150, 54, 11], [2480, -20, 2760, -110, 3180, -170, 78, 12], [3010, -330, 3120, -130, 3060, 130, 76, 13]]; // how it hangs from a pair of shoulders
    lay(c, relief(-140, -460, 3540, 600, .24, wales(grid(-140, -460, 3540, 600, 16, (x, y) => { const a = turnT(x), b = turnY(x), v = clamp((y - a) / (b - a)); return Math.pow(Math.sin(Math.PI * clamp(v * .86 + .07)), .55) * 44 + 130 * bump(Math.hypot((x - 830) / 620, (y + 130) / 380)) + 64 * Math.exp(-Math.pow((x - 2050) / 190, 2) - Math.pow((y + 210) / 170, 2)) - Math.pow(clamp((x - 3110) / 260), 2) * 150 - Math.pow(clamp((90 - x) / 220), 2) * 120; }), hang), { hi: .85, lo: .78, crease: .25, scrap: 1 })); c.restore();
    c.save(); c.lineCap = 'round'; for (const [d, w, ds] of [[34, 9, [26, 18]], [58, 6, [6, 16]]]) { const q = []; for (let x = -110; x <= 3350; x += 32) q.push([x, turnY(x) - d]); c.setLineDash(ds); trace(c, q, false); c.lineWidth = w; c.strokeStyle = '#7d93b0'; c.stroke(); } c.restore();
  });
  steps.push(() => { // the rosette is for finishing first, and it does not go under the covers
    const o = art.over, c = o.c, K = 5, x = 2138, y = -396, g = '#2f9e57', q = p => p.map(([a, b]) => [x + a * K * Math.cos(.1) - b * K * Math.sin(.1), y + a * K * Math.sin(.1) + b * K * Math.cos(.1)]);
    for (const t of [[[-1, 4], [-9, 3], [-11.4, 16], [-14, 29], [-8, 26], [-4, 31], [-2, 17]], [[1, 4], [9, 3], [10.6, 16], [13.6, 27.6], [8, 25.6], [3.6, 30], [2.4, 17]]]) { const p = smooth(q(t.slice(0, 4)), false, 6).concat([q(t)[4]], smooth(q([t[5], t[6], t[0]]), false, 6)); soft(c, p, 4, 10, 14, .12); const F = felt(o, K); F.piece(up(p, K), dark(g, .14), { stitch: false, lift: 0, fuzz: .3, edge: .2 }); F.c.restore(); c.save(); trace(c, p); c.clip(); lay(c, relief(x - 100, y, 200, 170, .42, (X, Y) => Math.sin((Y - y) * .052 + (X - x) * .02 - 1.2) * 9 - Math.pow((X - x - t[2][0] * K * .6) / 16, 2) * 3, { hi: .8, lo: .7, scrap: 1 })); c.restore(); }
    under1(c, [x - 120, y - 120, 240, 240], 12, 16, 1, .6, e => { e.beginPath(); e.arc(x, y, 80, 0, TAU); e.fill(); }); let F = felt(o, K); pleats(F, x / K, y / K, 15, g); pleats(F, x / K, y / K, 10.6, light(g, .22), 14); F.c.restore();
    c.save(); c.beginPath(); c.arc(x, y, 84, 0, TAU); c.clip(); lay(c, relief(x - 90, y - 90, 180, 180, .42, (X, Y) => { const d = Math.hypot(X - x, Y - y), a = Math.atan2(Y - y, X - x); return 30 * sm(86, 60, d) + 22 * sm(59, 45, d) + Math.cos(a * 16) * d * .02; }, { hi: .6, lo: .72, scrap: 1 })); c.restore(); F = felt(o, K); F.button(x / K, y / K, 6.2, '#f7efdc', { thread: g }); F.c.restore();
  });
  steps.push(() => { // a head of hair with the day still in it, and one ear
    const c = art.over.c, B = { x: 540, y: -880, w: 540, h: 620 }, skull = [bone(786, -668, 148, 800, -590, 164), bone(800, -590, 164, 812, -536, 124, 0, -10)], cheek = [bone(866, -600, 84, 866, -520, 84)], cr = [770, -712]; // cr: the whorl everybody has at the back
    under1(c, [520, -920, 640, 720], 34, 34, 2, .58, g => { balls(g, skull.concat(cheek)); g.fill(); }); fillBalls(c, cheek, dark(SKIN, .1)); c.save(); balls(c, cheek); c.clip(); const g = c.createLinearGradient(850, 0, 980, 0); g.addColorStop(0, 'rgba(90,30,40,0)'); g.addColorStop(1, 'rgba(70,20,44,.5)'); c.fillStyle = g; c.fillRect(780, -720, 220, 320); c.restore();
    const F = field(skull, B.x, B.y, B.w, B.h, 6), face = (x, y) => Math.hypot((x - 946) / 70, (y + 530) / 104) < 1; for (let n = 0; n < F.nx * F.ny; n++) { const x = B.x + n % F.nx * 6, y = B.y + Math.floor(n / F.nx) * 6, dx = x - cr[0], dy = y - cr[1], l = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx) + .9 * Math.exp(-l / 80) + Math.sin(Math.atan2(dy, dx) * 4 + l * .014) * .22; F.u[n] = Math.cos(a) + (x > 860 ? -.35 : 0); F.v[n] = Math.sin(a) + Math.min(.6, l / 420); F.s[n] = l / 420; if (face(x, y)) F.w[n] = 0; }
    clay(c, F, skull, -10, (up, n) => HAIR.rgb(hairLight(up) - .12)); { const q = [bone(912, -552, 50, 908, -506, 50)], g = c.createLinearGradient(880, 0, 966, 0); g.addColorStop(0, dark(SKIN, .04)); g.addColorStop(.5, dark(SKIN, .16)); g.addColorStop(1, dark(SKIN, .42)); fillBalls(c, q, g); } comb(c, F, tufts(F, 31, 61), 0, 1e9, { L: 84, W: 30, m: 19, w: 2.5, out: .12, vary: .22, turn: .42, size: (n, up) => .62 + .5 * up[2], ink: (up, d) => HAIR(hairLight(up) + d) });
    const R = rng(77), strands = (n, x, y, w, h, a, L, v) => { for (let i = 0; i < n; i++) { const t = a + (R() - .5) * .5; lock(c, x + R() * w, y + R() * h, Math.cos(t), Math.sin(t), L * (.7 + R() * .6), 2.6, (R() - .5) * 16); c.fillStyle = HAIR(v + R() * .26); c.fill(); } }; strands(44, 890, -684, 66, 46, 1.35, 44, .1); // it falls as far as the ear, and the ear is on top of it
    const E = q => q.map(([x, y]) => [904 + x * Math.cos(.14) - y * Math.sin(.14), -558 + x * Math.sin(.14) + y * Math.cos(.14)]), e = smooth(E([[-22, -44], [2, -58], [28, -44], [35, -12], [24, 18], [9, 44], [-10, 50], [-21, 32], [-27, -6]]), true, 3); for (let i = 0; i < 4; i++) { c.save(); c.translate(2 + i * 3, 3 + i * 4); trace(c, e); c.fillStyle = 'rgba(40,14,24,.16)'; c.fill(); c.restore(); }
    trace(c, e); c.fillStyle = '#cf9a7d'; c.fill(); trace(c, smooth(E([[-13, -32], [3, -42], [19, -32], [23, -9], [12, 13], [1, 22], [-9, 12], [-15, -8]]), true, 3)); c.fillStyle = '#a5695a'; c.fill(); taper(c, smooth(E([[-12, -20], [2, -28], [11, -14], [4, 2], [-6, 8]]), false, 3), 10, '#c58e74'); strands(26, 856, -640, 16, 84, 1.5, 40, .16); strands(16, 892, -650, 46, 18, 1.45, 30, .1); // a little hair over its edges
  });

  // ---- the bedside table
  const shadeP = [[LX - 196, -1218], [LX + 196, -1218], [LX + 318, -826], [LX - 318, -826]];
  steps.push(() => { // lamp, water, spectacles, and the radio they have been on all day
    const o = art.over, c = o.c, K = 6; let F = felt(o, K); const P = (q, r) => r === undefined ? smooth(up(q, K), true, 3) : hard(up(q, K), r); F.piece(P([[LX - 16, -840], [LX + 16, -840], [LX + 16, -620], [LX - 16, -620]], 0), '#b08a4a', { stitch: false }); F.piece(P([[LX - 30, -660], [LX - 60, -610], [LX - 132, -520], [LX - 138, -420], [LX - 84, -330], [LX - 96, -280], [LX, -262], [LX + 96, -280], [LX + 84, -330], [LX + 138, -420], [LX + 132, -520], [LX + 60, -610], [LX + 30, -660]]), '#4f7d84', { stitch: false, lift: 2, fuzz: .15, edge: .5 }); { const c = F.c; c.save(); c.lineCap = 'round'; for (const [w, a] of [[34, .12], [20, .2], [9, .5]]) { c.beginPath(); c.moveTo((LX - 74) / K, -560 / K); c.quadraticCurveTo((LX - 112) / K, -500 / K, (LX - 100) / K, -420 / K); c.lineWidth = w / K; c.strokeStyle = `rgba(226,246,240,${a})`; c.stroke(); } c.restore(); } F.cord(smooth(up([[LX - 136, -466], [LX - 70, -446], [LX, -440], [LX + 70, -446], [LX + 136, -466]], K), false, 2), '#d9c9a0', 3, { flat: true });
    F.piece(P(shadeP, 1), '#b7a27e', { inset: 4, stitch: '#8d7750', sw: 1.4, lift: 3 }); F.c.restore(); // the shade when it is out
    c.save(); c.translate(RAD.x, RAD.y); c.scale(RAD.k, RAD.k); radio(new Felt(c, o.S * RAD.k * 1.6), false); c.restore();
    c.save(); c.translate(-742, -252); const glass = (a, b, col) => { c.beginPath(); c.moveTo(-a, b); c.lineTo(-44, 0); c.quadraticCurveTo(0, 16, 44, 0); c.lineTo(a, b); c.closePath(); c.fillStyle = col; c.fill(); }; glass(54, -178, 'rgba(206,226,232,.34)'); glass(50, -112, 'rgba(176,208,220,.5)'); c.beginPath(); c.ellipse(0, -112, 50, 11, 0, 0, TAU); c.fillStyle = 'rgba(236,246,248,.6)'; c.fill(); c.beginPath(); c.ellipse(0, -178, 54, 12, 0, 0, TAU); c.lineWidth = 6; c.strokeStyle = 'rgba(244,250,250,.8)'; c.stroke(); c.beginPath(); c.moveTo(34, -160); c.lineTo(28, -20); c.lineWidth = 8; c.strokeStyle = 'rgba(255,255,250,.55)'; c.stroke(); c.restore();
    c.save(); c.lineWidth = 9; c.lineCap = 'round'; c.strokeStyle = '#c9962f'; for (const x of [-330, -238]) { c.beginPath(); c.ellipse(x, -206, 38, 24, 0, 0, TAU); c.fillStyle = 'rgba(214,236,246,.3)'; c.fill(); c.stroke(); } c.beginPath(); c.moveTo(-294, -212); c.quadraticCurveTo(-284, -222, -274, -212); c.moveTo(-368, -212); c.lineTo(-250, -184); c.moveTo(-200, -212); c.lineTo(-318, -182); c.stroke(); c.restore();
  });
  function radio(F, lit) { // the same set as in the corner of the screen
    if (!lit) { F.cord([[-26, -32], [-22, -44], [22, -44], [26, -32]], '#8a6238', 4); F.piece(box(-48, -34, 96, 68, 15), '#b9814b', { inset: 4, stitch: '#f0cf9a', sw: 1.6 }); F.piece(box(-40, -25, 46, 50, 9), '#e9d3a5', { stitch: false, lift: 1 }); for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) F.dot(-33 + i * 8, -17 + j * 8.6, 2.1, '#7a5630'); F.button(27, 12, 10, '#7a5630', { thread: '#f0cf9a' }); }
    F.piece(box(12, -25, 30, 22, 5), lit ? '#ffcf5c' : '#6d5a44', { stitch: false, lift: lit ? 0 : 1, edge: lit ? .9 : .2, fuzz: .5 }); for (let i = 0; i < 4; i++) F.cord([[17 + i * 6.4, -20], [17 + i * 6.4, -15]], lit ? '#8a4a10' : '#3c3026', 1.2, { flat: true }); F.cord([[lit ? 30 : 18, -22], [lit ? 30 : 18, -7]], '#d22f33', 1.8, { flat: true });
  }
  steps.push(() => { // what shines: the shade with the bulb behind it, and the dial
    const s = art.shade = sheet(LX - 340, -1250, 680, 460, .5), c = s.c, fill = g => { c.fillStyle = g; c.fillRect(LX - 340, -1250, 680, 460); }; trace(c, hard(shadeP, 8)); c.save(); c.clip(); let g = c.createLinearGradient(0, -1220, 0, -826); g.addColorStop(0, '#f0c477'); g.addColorStop(.55, '#ffdf9a'); g.addColorStop(1, '#ffe9b4'); fill(g); g = c.createRadialGradient(LX, -960, 20, LX, -960, 250); g.addColorStop(0, 'rgba(255,252,232,.95)'); g.addColorStop(1, 'rgba(255,240,196,0)'); fill(g); for (let i = -9; i <= 9; i++) { c.beginPath(); c.moveTo(LX + i * 21, -1220); c.lineTo(LX + i * 34, -824); c.lineWidth = 5; c.strokeStyle = 'rgba(190,120,40,.16)'; c.stroke(); }
    g = c.createLinearGradient(LX - 318, 0, LX + 318, 0); g.addColorStop(0, 'rgba(190,104,30,.42)'); g.addColorStop(.22, 'rgba(190,104,30,0)'); g.addColorStop(.78, 'rgba(190,104,30,0)'); g.addColorStop(1, 'rgba(190,104,30,.42)'); fill(g); c.restore(); c.save(); c.lineCap = 'round'; c.setLineDash([24, 17]); c.lineWidth = 8; c.strokeStyle = '#b97a2c'; c.beginPath(); c.moveTo(LX - 190, -1194); c.lineTo(LX + 190, -1194); c.moveTo(LX - 296, -852); c.lineTo(LX + 296, -852); c.stroke(); c.restore(); shrink(s);
    const d = art.dial = sheet(RAD.x - RAD.k * 50, RAD.y - RAD.k * 46, RAD.k * 100, RAD.k * 90, .7); d.c.translate(RAD.x, RAD.y); d.c.scale(RAD.k, RAD.k); radio(new Felt(d.c, .7 * RAD.k * 1.6), true); shrink(d);
  });
  steps.push(() => shrink(art.over));
  const now = { lamp: 1, radio: 0, breath: 1, show: 1, lit: 0, k: 0, up: 0, lean: 0 }; // what one part of the picture has to know about another. lit: how much of the lamp or the moon was laid over the last frame
  function over(c, t, o = {}) { if (!ready) return; now.lamp = o.lamp === undefined ? 1 : o.lamp; now.radio = o.radio || 0; c.save(); c.imageSmoothingQuality = 'low'; lay(c, art.over); const a = c.globalAlpha; if (now.lamp > 0) { c.globalAlpha = a * now.lamp; lay(c, art.shade); } if (now.radio > 0) { c.globalAlpha = a * now.radio; lay(c, art.dial); } c.restore(); }

  // ---------------------------------------------------------------- light
  /* Two small maps of how bright every part of the room is, one for the lamp and one for the moon. Everything is multiplied by one or the other. */
  const LM = { x: -4700, y: -4500, w: 12800, h: 12000, S: 1 / 40 };
  function lightMap(fn) { const o = sheet(LM.x, LM.y, LM.w, LM.h, LM.S), W = o.img.width, H = o.img.height, im = o.c.createImageData(W, H), d = im.data; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const q = fn(LM.x + (i + .5) / LM.S, LM.y + (j + .5) / LM.S), p = (j * W + i) * 4; d[p] = clamp(q[0]) * 255; d[p + 1] = clamp(q[1]) * 255; d[p + 2] = clamp(q[2]) * 255; d[p + 3] = 255; } o.c.putImageData(im, 0, 0); return o; }
  const apron = (x, y) => sm(3325, 3400, y) * sm(3760, 3640, y) * sm(-130, -70, x) * sm(3370, 3310, x); // the sheet hanging over the foot of the bed: it faces away from every light
  steps.push(() => { // the lamp: a pool on the pillow, a fan of it up the wall, and less and less towards the dog
    const far = [.255, .19, .265], mid = [.80, .65, .52], near = [1.05, .94, .765];
    art.lampMap = lightMap((x, y) => {
      const W = y >= FLOOR ? 0 : lerp(1, sm(-930, -1110, y), sm(10, 110, x) * sm(3300, 3190, x)), d = Math.hypot(x - LX, (y + 620) * lerp(.96, 1.15, W)); let e = 1 / (1 + Math.pow(d / 3700, 1.9)); // W: how much this is wall, which the light only brushes
      if (W > 0) { const u = -1190 - y, n = y + 850, a = Math.abs(x - LX), U = u > 0 ? sm(1.45, .35, a / (u * .7 + 240)) * Math.exp(-u / 2100) : 0, V = n > 0 ? sm(1.4, .4, a / (n * 1.25 + 340)) : 0, M = Math.exp(-Math.pow(d / 1000, 2)) * .34; e = lerp(e, e * .44 + Math.max(U * .58, V * .62) + M, W); }
      if (y > FLOOR) e += .15 * Math.exp(-Math.pow(Math.hypot((x - 2560) / 1000, (y - 2780) / 820), 2)); if (y > FLOOR && x > 3340) e *= lerp(1, .5, sm(3340, 3800, x)); if (y > 3640) e *= lerp(1, .74, sm(3640, 4200, y)); e *= 1 - apron(x, y) * .36;
      const q = e > .5 ? (e - .5) * 2 : 0, r = Math.min(1, e * 2); return [0, 1, 2].map(i => lerp(lerp(far[i], mid[i], r), near[i], Math.min(1, q)));
    });
  });
  const PANE = { x: 1560, y: 1290, w: 560, h: 560, gx: 92, gy: 96, sk: .24 }; // where the moon comes through the window and lands
  const slit = y => y < -2758 ? lerp(1590, 1520, clamp((y + 3154) / 396)) : y < -2318 ? lerp(1520, 1450, (y + 2758) / 440) : lerp(1450, 1510, clamp((y + 2318) / 352)); // where the left curtain ends. The right one is its mirror image
  steps.push(() => { // the moon: blue everywhere, and two by three panes of it across the quilt and the dog
    const far = [.18, .21, .35], room = [.34, .395, .60], pane = [.82, .90, 1.0];
    art.moonMap = lightMap((x, y) => {
      const d = Math.hypot(x - 2000, y - 1500), a = 1 / (1 + Math.pow(d / 3600, 3)); let k = 0;
      if (y > FLOOR) { const v = y - PANE.y, u = x - PANE.x - v * PANE.sk, s = 34 + v * .012; if (v > -100 && v < 2000 && u > -100 && u < 1320) for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) { const x0 = i * (PANE.w + PANE.gx), y0 = j * (PANE.h + PANE.gy); k = Math.max(k, sm(x0 - s, x0 + s, u) * sm(x0 + PANE.w + s, x0 + PANE.w - s, u) * sm(y0 - s, y0 + s, v) * sm(y0 + PANE.h + s, y0 + PANE.h - s, v)); } k *= .92 - apron(x, y) * .5; } else k = Math.max(.1 * Math.exp(-Math.pow((x - 2000) / 1500, 2)), sm(slit(y) - 16, slit(y) + 44, x) * sm(slit(y) - 16, slit(y) + 44, 4000 - x) * sm(-3030, -2980, y) * sm(-1820, -1866, y)); // the glass is as bright as what comes through it
      return [0, 1, 2].map(i => lerp(lerp(far[i], room[i], a), pane[i], k));
    });
    art.mixMap = sheet(LM.x, LM.y, LM.w, LM.h, LM.S);
  });
  function seen(c) { const m = c.getTransform(), { width: w, height: h } = c.canvas, a = m.a || 1, d = m.d || 1; return [-m.e / a - 4, -m.f / d - 4, (w - m.e) / a + 4, (h - m.f) / d + 4]; } // the part of the world that is on the screen
  function spread(c, m) { // the map, and where the screen is taller or wider than that, its last row of dots pulled out to the edge. The joins are on whole pixels so that they do not show
    const [l, u, r, d] = seen(c), t = c.getTransform(), X = v => (Math.round(v * t.a + t.e) - t.e) / t.a, Y = v => (Math.round(v * t.d + t.f) - t.f) / t.d, x0 = X(m.x), x1 = X(m.x + m.w), y0 = Y(m.y), y1 = Y(m.y + m.h), W = m.img.width, H = m.img.height, cols = [[0, W, x0, x1]], rows = [[0, H, y0, y1]];
    if (l < x0) cols.push([0, 1, l, x0]); if (r > x1) cols.push([W - 1, 1, x1, r]); if (u < y0) rows.push([0, 1, u, y0]); if (d > y1) rows.push([H - 1, 1, y1, d]); for (const [sx, sw, a, b] of cols) for (const [sy, sh, e, f] of rows) c.drawImage(m.img, sx, sy, sw, sh, a, e, b - a, f - e);
  }
  function lightOn(c, t, o = {}) { // o: {lamp, radio, k: how much of all this, for fading it in. Without k the context's own alpha counts}
    if (!ready) return; const L = clamp(o.lamp === undefined ? now.lamp : o.lamp), R = o.radio === undefined ? now.radio : o.radio, k = now.lit = o.k === undefined ? c.globalAlpha : clamp(o.k); if (k <= 0) return;
    let m = L >= 1 ? art.lampMap : L <= 0 ? art.moonMap : art.mixMap; if (m === art.mixMap) { const x = m.c; x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.drawImage(art.moonMap.img, 0, 0); x.globalAlpha = L; x.drawImage(art.lampMap.img, 0, 0); x.restore(); }
    c.save(); c.imageSmoothingQuality = 'low'; if (L < 1) { const [x0, y0, x1, y1] = seen(c); c.globalAlpha = k * (1 - L) * .5; c.globalCompositeOperation = 'color'; c.fillStyle = '#7f9bd6'; c.fillRect(x0, y0, x1 - x0, y1 - y0); } c.globalAlpha = k; c.globalCompositeOperation = 'multiply'; spread(c, m); c.globalCompositeOperation = 'lighter'; const b = air(t) * now.breath, b2 = air(t, .3) * now.breath, shine = (back, face, a) => { c.globalAlpha = a; over1(c, back, b); if (now.show > 0) { c.globalAlpha = a * now.show; c.drawImage(face.img, face.x - 2 * b2, face.y - 5 * b2, face.w, face.h); } }; if (L > 0) shine(art.sheen, art.glow, k * L); if (L < 1) shine(art.sheenBlue, art.glowBlue, k * (1 - L) * .55);
    c.globalCompositeOperation = 'source-over'; if (R > 0 && L < 1) { c.globalAlpha = k * R * (1 - L) * .9; lay(c, art.dial); } c.restore();
  }
  steps.push(() => { for (const k in tmp) delete tmp[k]; ready = true; });

  // ---------------------------------------------------------------- the camera's last place
  /* Lamp, radio, quilt and dog are always inside, and below the quilt there is always room for a line of words: the last thing anybody says must not be written across the dog. Spare height goes mostly to the floor, unless there is enough of it for a good piece of the window. */
  function view(w, h) {
    const x0 = -888, x1 = 3508, y0 = -1318, foot = 3340, room = clamp(h * .094, 60, 90), k = Math.min(w / (x1 - x0), (h - room) / (foot - y0)), H = h / k, spare = H - 5040, top = spare > 2100 ? spare * lerp(.5, .62, sm(2700, 3300, spare)) : Math.max(0, Math.min(spare * .5, 250, H - (foot - y0) - room / k)); return { x: (x0 + x1) / 2, y: y0 - top + H / 2, k };
  }

  return { steps, get ready() { return ready; }, rest: REST, hill, back, feet, lift, lifted, sleeper, under, over, light: lightOn, view, memory: () => SHEETS.reduce((a, o) => a + o.img.width * o.img.height * 4 + (o.lo || []).reduce((s, q) => s + q.width * q.height * 4, 0), hold ? hold.width * hold.height * 4 : 0) };
})();
