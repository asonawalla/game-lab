/* THE STONES, afternoon. They go straight through, round and round, and every bit of help makes it worse. Let go.
   The round patch is a braided rug and a gramophone record: the flock is the motor, the dog is the throttle. */
'use strict';
{
  const CX = 500, CY = 530, RING = 250, RUG = 320, LEN = TAU * RING, SC = 1.5;
  const PACE = 262, TOP = REDUCED ? 2 : 4.4; // how fast they trot round when nobody helps; how many times that the dog can add
  const at = (r, a) => [Math.cos(a) * r, Math.sin(a) * r], soft = (v, k, dt) => v * (1 - Math.exp(-dt * k));

  // ---- the rug. Painted once in its own units, 0,0 in the middle, then turned
  const round = (s, fn) => { const c = mk(664 * s, 664 * s), x = c.getContext('2d'); x.scale(s, s); x.translate(332, 332); fn(x, new Felt(x, s)); return c; };
  const lay = (c, img, a, k = 1) => { c.save(); c.translate(CX, CY); c.rotate(a); c.globalAlpha = k; c.drawImage(img, -332, -332, 664, 664); c.restore(); };
  const RAGS = ['#6b4f40', '#7b6079', '#6d7650', '#5f6f86', '#8a6448', '#54465e', '#7d8a94', '#8c7a52'];
  const plait = (x, r, w, R) => { // one coil: two rows of slanting strands that meet in the middle, in whatever rags there were
    const n = Math.round(TAU * r / (w * .6)), d = TAU / n, runs = [0, 1].map(() => { const a = []; let i = 0, c = R.int(0, 7); while (i < n) { const L = R.int(Math.round(n * .16), Math.round(n * .42)); for (let j = 0; j < L && i < n; j++, i++) a.push(RAGS[c]); c = (c + R.int(1, 6)) % 8; } return a; });
    x.lineCap = 'round'; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.lineWidth = w + 1; x.strokeStyle = '#33262c'; x.stroke();
    const leaf = (j, s, col, lw, o = 0) => { const a = r * 2.4 + (j + (s > 0 ? 0 : .5)) * d, p = at(r + s * w * .36 + o, a - d * .75), m = at(r + s * w * .34 + o, a + d * .1), q = at(r - s * w * .06 + o, a + d * .62); x.beginPath(); x.moveTo(p[0], p[1]); x.quadraticCurveTo(m[0], m[1], q[0], q[1]); x.lineWidth = lw; x.strokeStyle = col; x.stroke(); };
    for (let j = 0; j < n; j++) for (const s of [1, -1]) { const col = runs[s > 0 ? 0 : 1][j]; leaf(j, s, dark(col, .5), w * .5); leaf(j, s, col, w * .36); leaf(j, s, light(col, .26), w * .07, w * .07); }
  };
  let RG = null;
  const rug = () => {
    if (RG) return RG; const R = rng(5); RG = {};
    RG.clean = round(SC, (x, F) => {
      for (let r = 121; r < RUG; r += 20.2) plait(x, r, 19, R);
      F.piece(oval(0, 0, 110, 110), '#c8953c', { inset: 6, stitch: '#7a4c1c', sw: 2, dash: [8, 5], lift: 2 }); F.run(oval(0, 0, 55, 55), '#7a4c1c', { close: true, w: 1.6, dash: [5, 4] }); // the label
      const str = 'ALL THROUGH THE NIGHT ', z = 27, adv = [...str].map(ch => ch === ' ' ? z * .62 : sewW(ch, z, '700') + 4), tot = adv.reduce((a, b) => a + b, 0); let a = -Math.PI * .98; [...str].forEach((ch, i) => { const q = adv[i] / tot * TAU; if (ch !== ' ') { const I = sew(ch, z, '#4f2c1a', SC * 1.4, '700', 0); x.save(); x.rotate(a + q / 2 + Math.PI / 2); x.drawImage(I.img, -I.w / 2, -74 - z * .77 - 4, I.w, I.h); x.restore(); } a += q; });
      F.button(0, 0, 31, '#5d4637', { thread: '#e0b45c' });
    });
    RG.live = mk(RG.clean.width, RG.clean.height); RG.live.getContext('2d').drawImage(RG.clean, 0, 0);
    RG.blur = round(.8, x => { for (let i = 0; i < 26; i++) { x.save(); x.rotate((i - 13) * .017); x.globalAlpha = 1 / (i + 1); x.drawImage(RG.clean, -332, -332, 664, 664); x.restore(); } });
    RG.worn = round(1.1, x => { // what is left when a great many feet have been the same way
      x.lineCap = 'round'; const q = rng(9); for (const [w, al] of [[58, .35], [50, .5], [42, .6]]) { x.beginPath(); for (let i = 0; i <= 150; i++) { const a = i / 150 * TAU; x.lineTo(...at(RING + Math.sin(a * 5 + w) * 2.4, a)); } x.lineWidth = w; x.strokeStyle = `rgba(158,128,88,${al})`; x.stroke(); }
      for (let i = 0; i < 900; i++) { const a = q() * TAU, r = RING + (q() - .5) * 42, l = .02 + q() * .05; x.beginPath(); x.arc(0, 0, r, a, a + l); x.lineWidth = 1 + q() * 1.8; x.strokeStyle = q() < .5 ? 'rgba(226,200,150,.42)' : 'rgba(92,68,50,.46)'; x.stroke(); }
      for (let i = 0; i < 360; i++) { const a = q() * TAU, s = q() < .5 ? -1 : 1, r = RING + s * (25 + q() * 5), p = at(r, a), m = at(r - s * 9, a + .012 + q() * .03), e = at(r - s * (9 + q() * 9), a + .03 + q() * .05); x.beginPath(); x.moveTo(...p); x.quadraticCurveTo(...m, ...e); x.lineWidth = 1.5; x.strokeStyle = light(q.pick(RAGS), .22); x.stroke(); }
    });
    return RG;
  };
  const wearIn = () => { const n = Math.floor(W.wear * 24); while (W.worn < n) { W.worn++; const x = rug().live.getContext('2d'); x.globalAlpha = .1; x.drawImage(RG.worn, 0, 0, RG.live.width, RG.live.height); x.globalAlpha = 1; } };
  const sewRug = (X, Y) => { // his thread, where he has run across the rug: it goes round with it. Not through the label; and it does not last where the feet go
    const dx = X - CX, dy = Y - CY; const far = Math.hypot(dx, dy); if (far > RUG - 4 || far < 112 || (W.wear > .12 && Math.abs(far - RING) < 30)) { W.sew = null; return; } const a = far < RING ? W.ra : W.rb, c = Math.cos(-a), n = Math.sin(-a), x = dx * c - dy * n, y = dx * n + dy * c, L = W.sew; if (!L) { W.sew = [x, y]; return; } const ex = x - L[0], ey = y - L[1], d = Math.hypot(ex, ey); if (d > 200) { W.sew = [x, y]; return; } if (d < 17) return;
    const k = Math.round(x / 26) + ',' + Math.round(y / 26), m = W.seen.get(k); W.sew = [x, y]; if (m) return; W.seen.set(k, 1); const g = rug().live.getContext('2d'), bx = L[0] + ex * .66, by = L[1] + ey * .66; g.save(); g.scale(SC, SC); g.translate(332, 332); g.lineCap = 'round'; for (const [o, w, col] of [[1.2, 3.2, 'rgba(40,4,20,.45)'], [0, 2.9, '#cf2a30'], [-.6, 1, 'rgba(255,170,160,.55)']]) { g.beginPath(); g.moveTo(L[0] + o, L[1] + o); g.lineTo(bx + o, by + o); g.lineWidth = w; g.strokeStyle = col; g.stroke(); } g.restore();
  };
  const drawRug = c => { // the whole of it, as it is now
    const g = rug(), f = clamp((W.spin - 1.1) / 2.2); lay(c, g.live, W.rb); if (W.rb !== W.ra) { c.save(); c.beginPath(); c.arc(CX, CY, RING + 2, 0, TAU); c.clip(); lay(c, g.live, W.ra); c.restore(); } if (f > .02) lay(c, g.blur, W.ra, f * .85);
    const k = clamp(W.wear * 1.3); if (k < .03) return; const ring = (r, w, a, b) => { const q = c.createLinearGradient(CX - r * .6, CY - r * .8, CX + r * .6, CY + r * .8); q.addColorStop(0, a); q.addColorStop(.5, 'rgba(60,40,40,.1)'); q.addColorStop(1, b); c.beginPath(); c.arc(CX, CY, r, 0, TAU); c.lineWidth = w; c.strokeStyle = q; c.stroke(); }; // a groove has sides, and the lamp stays where it is
    c.save(); c.globalAlpha = k; if (f > .02) { c.beginPath(); c.arc(CX, CY, RING, 0, TAU); c.lineWidth = 46; c.strokeStyle = `rgba(78,56,46,${.52 * f})`; c.stroke(); } ring(RING + 25, 6, 'rgba(18,6,26,.75)', 'rgba(255,236,190,.5)'); ring(RING - 25, 5, 'rgba(255,236,190,.5)', 'rgba(18,6,26,.7)'); c.restore();
  };

  // ---- the stones: cotton reels. [degrees round, height, radius, thread, how much of it is left]
  const E = .36, REELS = [[29, 64, 32, '#8f9a78', .86], [62, 82, 34, '#a58a72', .7], [98, 58, 31, '#7f8ea2', .95], [133, 88, 33, '#a39062', .6], [198, 170, 36, '#8b7f96', .92], [232, 128, 33, '#9aa08c', .75], [266, 72, 35, '#8a7a6c', .9], [300, 108, 31, '#7c8a78', .55], [334, 148, 35, '#12a39c', 1]].map(([deg, h, r, col, full], i) => { const a = deg * Math.PI / 180, b = r + 9, d = RUG + (Math.sin(a) > .5 ? 12 : 2) + Math.hypot(b * Math.cos(a), b * .4 * Math.sin(a)); return { i, a, h, r, b, col, full, x: CX + Math.cos(a) * d, y: CY + Math.sin(a) * d, spin: i * 2, w: 0, rock: 0, vr: 0 }; }), TALL = REELS[4], ODD = REELS[8];
  const disc = q => part('stones-disc' + q.i, [-50, -50, 50, 50], F => { const R = q.b, x = F.c; F.dot(0, 0, R, '#dcb683'); x.save(); x.beginPath(); x.arc(0, 0, R, 0, TAU); x.clip(); for (let i = -6; i < 7; i++) F.cord(smooth([[-R, i * 7 + 2], [-R * .3, i * 7 + Math.sin(i * 3) * 4], [R * .4, i * 7 - 3], [R, i * 7 + 2]], false, 6), i % 2 ? '#c69a63' : '#cfa56e', 1.6, { flat: true }); x.restore(); x.lineWidth = 2.4; x.strokeStyle = '#8d6238'; x.beginPath(); x.arc(0, 0, R - 1.2, 0, TAU); x.stroke(); F.dot(0, 0, R * .66, light(q.col, .28)); x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, R * .66, -.5, 1.6); x.closePath(); x.fillStyle = dark(q.col, .3); x.fill(); F.run(oval(0, 0, R * .66, R * .66), '#6e4a2a', { close: true, w: 1.3, dash: [4, 3] }); F.dot(0, 0, R * .24, '#3a2620'); }, 2);
  const slab = (x0, x1, rx) => { const p = []; for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI; p.push([Math.cos(a) * rx, x1 + Math.sin(a) * rx * E]); } for (let i = 0; i <= 18; i++) { const a = Math.PI + i / 18 * Math.PI; p.push([Math.cos(a) * rx, x0 + Math.sin(a) * rx * E]); } return p; };
  const reel = q => part('stones-reel' + q.i, [-56, -q.h - 26, 58, 26], F => {
    const { h, r, col, full } = q, x = F.c, B = q.b, t = 11, core = r * .52, top = -h + t, bot = -t - 1, R = rng(q.i + 3), wood = '#cfa46c';
    F.piece(slab(-t, 0, B), wood, { stitch: false, lift: 2, edge: .4 }); F.piece(oval(0, -t, B, B * E), light(wood, .2), { stitch: false, lift: 0 });
    F.piece(slab(top, bot, core), dark(wood, .16), { stitch: false, lift: 0 }); for (let i = -2; i < 3; i++) F.cord([[i * core * .34, top], [i * core * .34 + 1, bot]], dark(wood, .32), 1, { flat: true });
    const y0 = lerp(bot, top, full), L = []; for (let i = 0; i <= 10; i++) { const k = i / 10; L.push([-(r - 1 + Math.sin(k * Math.PI) * 4 - (full < 1 && k > .86 ? (k - .86) * 60 : 0)), lerp(bot, y0, k)]); } const body = L.concat(Array.from({ length: 13 }, (_, i) => { const a = Math.PI + i / 12 * Math.PI, e = L[10][0]; return [-Math.cos(a) * e * -1, y0 + Math.sin(a) * e * -E]; }), L.slice().reverse().map(([a, b]) => [-a, b]), Array.from({ length: 13 }, (_, i) => { const a = i / 12 * Math.PI; return [Math.cos(a) * -L[0][0], bot + Math.sin(a) * -L[0][0] * E]; }));
    F.piece(body, col, { stitch: false, lift: 1, fuzz: .5 }); x.save(); trace(x, body); x.clip(); for (let y = y0 - 10; y < 6; y += 3.1) { x.beginPath(); x.ellipse(0, y, r + 5, (r + 5) * E, 0, 0, Math.PI); x.lineWidth = 1.7; x.strokeStyle = R() < .5 ? dark(col, .14 + R() * .2) : light(col, .1 + R() * .25); x.globalAlpha = .75; x.stroke(); }
    x.globalAlpha = 1; const g = x.createLinearGradient(-r - 4, 0, r + 4, 0); g.addColorStop(0, 'rgba(255,248,225,.1)'); g.addColorStop(.28, 'rgba(255,248,225,.34)'); g.addColorStop(.55, 'rgba(40,16,40,0)'); g.addColorStop(1, 'rgba(34,12,40,.5)'); x.fillStyle = g; x.fillRect(-60, -h - 30, 120, h + 60); const s = x.createLinearGradient(0, top, 0, top + 26); s.addColorStop(0, 'rgba(24,8,30,.5)'); s.addColorStop(1, 'rgba(24,8,30,0)'); x.fillStyle = s; x.fillRect(-60, top - 20, 120, 60); x.restore();
    F.piece(slab(-h, top, B), wood, { stitch: false, lift: 3, edge: .4 }); F.run(Array.from({ length: 15 }, (_, i) => { const a = .25 + i / 14 * (Math.PI - .5); return [Math.cos(a) * (B - 2), -h + t * .5 + Math.sin(a) * B * E]; }), '#8d6238', { w: 1.2, dash: [4, 3] });
  }, 2);
  const heather = v => part('stones-heath' + v, [-44, -44, 46, 8], F => { const R = rng(v + 2); for (let i = 0; i < 9; i++) { const x = -26 + i * 6.4, h = R.range(16, 27); F.cord([[x, 0], [x + R.range(-5, 5), -h]], '#7c7a4c', 2.4, { flat: true }); } F.wool(puff(0, -20, 27, 12, 9, 6, 31 + v), ['#8e6a8e', '#a37a92', '#7d6a8a'][v % 3], 50 + v, { curl: 5, hi: .3 }); }, 2);
  const hedge = []; for (let y = 128, i = 0; y < 1010; y += 62, i++) if (Math.abs(y - 602) > 84) hedge.push({ x: 15 + (i % 2 ? 6 : -6), y, p: () => Props.bush([4, 3, 0, 4, 2][i % 5]), k: .95 + (i % 3) * .08, sway: 1 });

  // ---- the way they go: off the road, on to the ring, and then the ring for ever. u is how far along it, 0 where they join
  const T0 = 50 * Math.PI / 180, IN = (() => { // the way in, as points ten units apart, backwards from the ring
    const A = [CX + Math.cos(T0) * RING, CY + Math.sin(T0) * RING], b = [A, [A[0] + 54, A[1] - 45], [806, 602], [905, 602]], pt = t => { const m = 1 - t, f = i => m * m * m * b[0][i] + 3 * m * m * t * b[1][i] + 3 * m * t * t * b[2][i] + t * t * t * b[3][i]; return [f(0), f(1)]; }, out = [A]; let last = A, acc = 0; for (let i = 1; i <= 400; i++) { const p = pt(i / 400); acc += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p; if (acc >= 10) { acc -= 10; out.push(p); } } return out;
  })(), FAR = (IN.length - 1) * 10;
  const way = u => { if (u >= 0) { const a = T0 + u / RING; return [CX + Math.cos(a) * RING, CY + Math.sin(a) * RING]; } const d = -u / 10, i = Math.floor(d); if (i >= IN.length - 1) return [IN[IN.length - 1][0] - u - FAR, 602]; return [lerp(IN[i][0], IN[i + 1][0], d - i), lerp(IN[i][1], IN[i + 1][1], d - i)]; };

  // ---- everything that changes. Q: one record for each sheep, in the order they follow one another
  const W = {}; let Q = [];
  const fresh = () => {
    Object.assign(W, { st: 'wait', t: 0, u: -150, w: 1.25, load: 0, ra: 0, rb: 0, spin: 0, wear: 0, worn: 0, sew: null, seen: new Map(), live: false, touched: false, calm: 0, high: 1, top: 1, rk: 0, rv: 0, skid: 2, pass: 0, flew: false, snapped: false, fa: 0, fv: 0, fell: 0, talk: null, wander: null, go: [], air: [], tufts: [], zoom: 0, strain: 0, creak: 0, ex: null, claim: 0, n: 0, toil: 0, nag: 9, lain: 0, stir: 0, sl: null, late: 0, back: null, asked: 0 }); Q = [];
    for (const q of REELS) { q.w = q.rock = q.vr = 0; } if (RG) { const x = RG.live.getContext('2d'); x.clearRect(0, 0, RG.live.width, RG.live.height); x.drawImage(RG.clean, 0, 0); } Sound.record(0);
  };
  const tidy = s => { s.lean = 0; s.hold = false; s.keepDizzy = false; s.sweep = 0; s.hx = s.hy = s.hr = 0; s.sit = 0; s.smug = 0; }; // give her back as we found her
  const ask = (key, pri = 3) => { const was = [Talk.cur, ...Talk.q]; G.say(key, { pri }); return [Talk.cur, ...Talk.q].find(e => e && !was.includes(e)) || { n: 9, over: 1, lines: [] }; }; // asks for a line and hands it back, so that one can see when it is said
  const brisk = c => { if (!c || c.over || c.brisk) return; c.brisk = 1; if (c.n === c.lines.length - 1) c.lines[c.n].end -= .78; }; // no pause at the end of this one: somebody is waiting
  const may = () => W.late + (G.day % 2 ? 1.4 : 2.9); // for how long after it has stopped nobody can be got to move. The first time somebody says that they have stopped, and then they have
  const points = (D, x, y, r) => { if (!D.on) return false; const H = G.hand, p = H.id !== null ? Cam.toWorld(H.x, H.y) : null; return Math.hypot(D.tx - x, (D.raw ? D.raw.y : D.ty) - y) < r || !!p && Math.hypot(p[0] - G.ox - x, p[1] - G.oy - y) < r; }; // with the dog, or with the finger itself, which is a little lower down
  const under = (s, x, y) => G.lookAt(s, x, Math.max(y, s.y + Math.abs(x - s.x) * .6), .2); // from under her lids. Any higher, and nothing is left of her eyes
  // what she has on that would not stay on. It goes out behind her on its string, and comes back when she does
  const LOOSE = ['straw', 'rain', 'bell', 'scarf'], gear = (q, off) => { const s = q.s; if (off && !q.loose) { const l = s.wear.filter(k => LOOSE.includes(k)); if (l.length) { q.loose = l; s.wear = s.wear.filter(k => !l.includes(k)); } } else if (!off && q.loose) { s.wear = s.wear.concat(q.loose); q.loose = null; } };
  const trail = (c, q, t) => { // 0,0 is the middle of her, and she points along x
    const s = q.s, k = s.size || 1, f = Math.sin(t * 21 + s.id), g = Math.sin(t * 13 + s.id * 2), hy = -15 - Math.abs(Math.sin(s.ph)) * 7; c.translate(s.x, s.y - s.z - (s.hop || 0) - 24 * k); c.rotate(q.r); c.scale(k, k);
    for (const w of q.loose) if (w === 'bell' || w === 'scarf') { c.save(); c.translate(25, hy + 10); c.rotate(q.f * 1.5 + f * .2); put(c, WEAR[w]()); c.restore(); } else { const X = lerp(30, -58, q.f), Y = lerp(hy, -22 + f * 5, q.f); c.beginPath(); c.moveTo(22, hy + 2); c.quadraticCurveTo(-8, -36 + g * 6, X + 10, Y); c.lineWidth = 1.7; c.strokeStyle = '#5b3f2c'; c.stroke(); c.save(); c.translate(X, Y); c.rotate(q.f * (-.75 + g * .28)); c.translate(0, 18 * q.f); put(c, WEAR[w]()); c.restore(); }
  };
  // wool that has come off: up and round in the wind, and down like snow when the wind drops
  const fluff = v => part('stones-fluff' + v, [-18, -14, 20, 16], F => { const R = rng(40 + v * 7); F.wool(puff(0, 0, 8.5 + v * .7, 5.5 + (v % 2) * 1.6, 5 + v % 3, 5, 60 + v * 3), WOOLS[v], 71 + v, { curl: 4.4 }); for (let i = 0; i < 3; i++) { const a = R() * TAU, x = Math.cos(a) * 9, y = Math.sin(a) * 6; F.cord([[x, y], [x * 1.35 + R.range(-2, 2), y * 1.35 + R.range(-2, 2)], [x * 1.6, y * 1.5 - 2]], WOOLS[v], 1.5, { flat: true }); } }, 2);
  const moult = s => { if (W.air.length < 10 && W.air.length + W.tufts.length < 26) W.air.push({ a: Math.atan2(s.y - CY, s.x - CX), r: Math.hypot(s.x - CX, s.y - CY), z: s.z + 26, to: Math.random() < .25 ? 60 + Math.random() * 130 : 350 + Math.random() * 110, h: 50 + Math.random() * 130, p: Math.random() * 6, k: .7 + Math.random() * .6, v: Math.floor(Math.random() * 4), q: Math.random() * TAU, fall: 24 + Math.random() * 20 }); };
  const blow = dt => { const up = clamp((W.spin - 1.8) / 2); for (let i = W.air.length; i--;) { const f = W.air[i], h = f.h * up; f.a += W.spin * .42 * dt; f.r += soft(f.to - f.r, .06 + up * .7, dt); f.q += dt * (.5 + W.spin * .8); if (h > f.z) f.z += soft(h - f.z, 1.3, dt); else f.z = Math.max(h, f.z - f.fall * dt); if (f.z < .5 && !up) settle(i); } };
  const settle = i => { const f = W.air.splice(i, 1)[0], on = f.r < RUG; W.tufts.push({ on, a: f.a - (on ? (f.r < RING ? W.ra : W.rb) : 0), r: f.r, q: f.q, k: f.k, v: f.v }); };
  const lying = c => { for (const f of W.tufts) { const a = f.a + (f.on ? (f.r < RING ? W.ra : W.rb) : 0); c.save(); c.translate(CX + Math.cos(a) * f.r, CY + Math.sin(a) * f.r); c.rotate(f.q + (f.on ? a - f.a : 0)); c.scale(f.k, f.k * .85); put(c, fluff(f.v)); c.restore(); } };
  // what they are holding on to: a strand of the rug, pulled out, in their teeth
  const TWINE = RAGS.map(h => light(h, .34)), TWINE2 = RAGS.map(h => dark(light(h, .34), .36)), twist = (c, i, w, path) => { c.lineCap = 'round'; path(); c.lineWidth = w + 2.6; c.strokeStyle = '#2a1c22'; c.stroke(); path(); c.lineWidth = w; c.strokeStyle = TWINE[i]; c.stroke(); c.lineCap = 'butt'; c.setLineDash([1.3, 2.7]); path(); c.strokeStyle = TWINE2[i]; c.stroke(); c.setLineDash([]); };
  const rope = (c, q, t) => {
    const s = q.s, k = s.size || 1, a = q.a + Math.PI, n = Math.cos(q.r), m = Math.sin(q.r), u = (25 + 9 * q.f) * k, x = s.x + u * n + 7 * k * m, y = s.y - s.z - (s.hop || 0) - 24 * k + u * m - 7 * k * n, b = (8 + Math.sin(t * 23 + s.id) * 5) * q.f, h = at(221, a), X = CX + h[0], Y = CY + h[1];
    c.fillStyle = '#1d1218'; c.beginPath(); c.arc(X, Y, 6, 0, TAU); c.fill(); twist(c, (s.id * 5) % 8, 5.4, () => { c.beginPath(); c.moveTo(X, Y); c.quadraticCurveTo((X + x) / 2 + Math.sin(a) * b, (Y + y) / 2 - Math.cos(a) * b, x, y); });
  };
  const sprung = (c, A, r, way) => { // where the thread in the rug has gone: it whips out straight, and curls up
    const age = W.snapped - 1, k = 1 - Math.exp(-age * 2.6) * Math.cos(age * 13), P = [at(r, A)]; let h = A - way * .9; for (let j = 0; j < 44; j++) { const [x, y] = P[j]; h += way * (.012 + Math.pow(j / 43, 2.2) * .5 * k); P.push([x + Math.cos(h) * 5, y + Math.sin(h) * 5]); }
    c.save(); c.translate(CX + 4, CY + 6); c.beginPath(); P.forEach(p => c.lineTo(p[0], p[1])); c.lineCap = c.lineJoin = 'round'; c.lineWidth = 8; c.strokeStyle = INKY + '.35)'; c.stroke(); c.translate(-4, -6); twist(c, way > 0 ? 4 : 2, 6, () => { c.beginPath(); P.forEach(p => c.lineTo(p[0], p[1])); }); c.restore();
  };
  const bite = (c, q, t) => { // the end of it, in her teeth
    const s = q.s, k = s.size || 1, f = Math.sin(t * 27 + s.id) * 3, y = -5 - Math.abs(Math.sin(s.ph)) * 5, i = (s.id * 5) % 8; c.translate(s.x, s.y - s.z - (s.hop || 0) - 24 * k); c.rotate(q.r); c.scale(k, k); c.lineCap = 'round'; for (const [w, col] of [[4.4, '#2a1c22'], [2, TWINE[i]]]) { c.beginPath(); for (const d of [-1.7, 0, 1.7]) { c.moveTo(27, y + 3 + d); c.quadraticCurveTo(22, y + 6 + d, 17 - d, y + 7 + d * 1.5 + f); } c.lineWidth = w; c.strokeStyle = col; c.stroke(); } twist(c, i, 5, () => { c.beginPath(); c.moveTo(42, -7); c.quadraticCurveTo(34, y, 28, y + 2); }); c.beginPath(); c.arc(27, y + 3, 4.4, 0, TAU); c.fillStyle = TWINE[i]; c.fill(); c.lineWidth = 1.4; c.strokeStyle = '#2a1c22'; c.stroke();
  };

  const lean = t => Math.sin(t * 1.5) * .34 * Math.exp(-t * .1); // how they all sway, when it has stopped: together
  function lift(q) { // off her feet
    q.air = 1; const s = q.s; s.mouth = .5; s.wide = 1.6; gear(q, true); if (!W.flew) { W.flew = true; G.beat(s.x, s.y - 30, .95, .5); G.lookYou(s, 1.2); Sound.baa({ id: s.id, pan: G.pan(s.x), mood: 'startled' }); }
  }
  function pose(q, dt, D, on) { // where one sheep is, and how she holds herself
    const s = q.s, k = s.size || 1, V = W.w * PACE, sway = W.st === 'still' ? lean(W.t) * (1 - clamp(s.sitK || 0)) : 0, plant = Math.sin(sway) * 24 * k; s.hold = true;
    if (q.fix) { s.x = q.X + plant; s.y = q.Y; s.z = 0; s.vx = s.vy = 0; s.lean = sway * s.face; return; } const u = W.u + W.rk * RING - q.off - q.lag;
    if (!q.go) { s.hold = false; if (u > q.u0) { q.go = true; const p = way(u); q.ex = s.x - p[0]; q.ey = s.y - p[1]; q.X = p[0]; q.Y = p[1]; q.lx = s.x; q.ly = s.y; } else { s.vx -= soft(s.vx, 5, dt); s.vy -= soft(s.vy, 5, dt); s.x += s.vx * dt; s.y += s.vy * dt; return; } }
    const th = T0 + u / RING, ring = u >= 0, co = Math.cos(th), si = Math.sin(th), a = (((th - Math.PI) % TAU) + TAU) % TAU, nine = a < q.a - 3; q.a = a; q.k = Math.min(1, q.k + dt * 2.2); // a: how far past nine o'clock, where standing up and pointing outwards are the same thing
    if (on && ring) { if (!q.air && nine && W.w > 3.1 && q.slip <= 0) lift(q); else if (q.air === 1 && ((nine && W.w < 2.9) || W.w < 2.7 - 1.15 * a / TAU)) { q.air = 2; q.lt = 0; q.r0 = a > Math.PI ? a - TAU : a; } }
    // losing her footing: wide on the bend, scrabbling, then running to catch up
    q.trip += soft((q.slip > 0 ? 1 : 0) - q.trip, 14, dt); if (q.slip > 0) { q.slip -= dt; q.vr -= soft(q.vr, 4.5, dt); q.dr += q.vr * dt; q.lag += V * .62 * dt; s.ph += dt * 16; if (Math.random() < dt * 22) G.bit('lint', s.x, s.y, 1, { v: 90, up: 40, z: 2, life: .5 }); } else { q.dr -= soft(q.dr, 1.5, dt); q.lag = Math.max(0, q.lag - Math.min(q.lag * 2.2 + 12, 230) * dt); }
    let [X, Y] = way(u); if (ring) { const z = clamp(W.w * 2), rr = RING + (Math.sin(th * 3 + s.id * 2.1) * 4 + Math.sin(G.t * 1.3 + s.id) * 3) * z + q.dr; X = CX + co * rr; Y = CY + si * rr; }
    q.ex += (q.X - X) * (1 - q.k); q.ey += (q.Y - Y) * (1 - q.k); q.X = X; q.Y = Y; const e = Math.hypot(q.ex, q.ey); if (e > .01) { const m = Math.min(e, Math.min(230, e * 2.4 + 50) * q.k * dt) / e; q.ex -= q.ex * m; q.ey -= q.ey * m; }
    let x = X + q.ex, y = Y + q.ey, z = 0, tip = ring ? -co * clamp((W.w - 1) / 2.3) * .5 + co * .6 * q.trip : 0; const g = clamp((W.w - 1.5) / 1.3); // tip: how far over she is, as seen on the screen
    if (g) { const b = Math.sin(s.ph * .5 + s.id); z = Math.max(0, b) * 14 * g; tip += Math.cos(s.ph * .5 + s.id) * .1 * g; }
    const dd = Math.hypot(x - D.x, y - D.y), reach = 84 + V * .05; let hop = 0, side = 0; if (dd < reach && !q.air && !(W.wander && W.wander.q === q)) { const j = 1 - dd * dd / reach / reach, over = clamp((V - D.sp * .8) / 120); hop = 54 * j * j * over; side = (1 - over) * j * (Math.hypot(D.x - CX, D.y - CY) > RING ? -46 : 46); } q.hop += soft(hop - q.hop, 18, dt); q.side += soft(side - q.side, 8, dt); z = Math.max(z, q.hop); x += co * q.side; y += si * q.side; // over the dog, or round him
    if (on && !q.air && dd < 190 && D.sp > 160 && !s.lk && Math.random() < dt * 5) { G.lookAt(s, D.x, D.y - 20, .45); s.wide = Math.max(s.wide, .9); }
    if (q.air) {
      const sw = Math.sin(G.t * 13 + s.id * 1.9), R = 296 + sw * 5 + (W.w - 3) * 7 + W.strain * 15, Z = 14; if (q.air === 1) { q.f += soft(1 - q.f, 7, dt); if (q.f > .985) q.f = 1; q.r = lerp(tip, a, q.f) + sw * .09 * q.f; s.wide = Math.max(s.wide, .9); s.lt = .2 + .2 * Math.sin(G.t * 12 + s.id); s.ld = .4; }
      else { q.lt += dt / .46; const p = ease.io(q.lt); q.f = 1 - p; q.r = q.r0 * (1 - p); z = 46 * Math.sin(Math.PI * clamp(q.lt)); if (q.lt >= 1) { q.air = q.f = q.r = 0; s.sq = .68; gear(q, false); G.bit('lint', s.x, s.y, 2, { v: 70, up: 60 }); Sound.fx('thud', { pan: G.pan(s.x), v: .16 + (s.id % 5) * .04 }); } }
      x = lerp(x, CX + co * R, q.f); y = lerp(y, CY + si * R + 24 * k + Z, q.f); z = lerp(z, Z, q.f); tip = q.r; s.face = 1;
    } else if (Math.abs(s.vx) > 40) s.face = Math.sign(s.vx);
    s.vx += soft((x - q.lx) / dt - s.vx, 22, dt); s.vy += soft((y - q.ly) / dt - s.vy, 22, dt); q.lx = x; q.ly = y; s.x = x + plant; s.y = y; s.z = z; s.lean = (tip + sway) * s.face; s.hx = q.f * 5;
  }

  function wheel(dt, D) {
    const on = W.st === 'round', busy = D.sp > 60, near = clamp(1 - (Math.abs(Math.hypot(D.x - CX, D.y - CY) - RING) - 50) / 320), turned = (W.u - LEN) / LEN, own = on ? 1 : 1.25, lid = on ? 1.7 + W.t * .5 : 1.7; // lid: it has to be worked up to
    if (busy) { W.touched = true; W.calm = W.lain = 0; W.high = W.w; W.stir += dt; if (on) W.toil += dt; const to = Math.min(own + near * (.3 + TOP * Math.pow(clamp((D.sp - 60) / 950), .8)), Math.max(lid, W.w)); W.w += soft(to - W.w, to > W.w ? .7 : .3, dt); }
    else { W.calm += dt; W.lain = D.lie > .5 ? W.lain + dt : 0; W.stir = 0; if (on && (W.touched || W.calm > 12)) W.w -= (.16 + .3 * W.w) * (D.lie > .5 ? 1 : .6) * dt; else W.w += soft(own - W.w, 1, dt); }
    if (turned < 1) W.w = Math.max(W.w, .6); if (W.w < 0) W.w = 0; W.top = Math.max(W.top, on ? W.w : 1);
    let up = 0, n = 0; for (const q of Q) { up += q.f; if (q.go && W.u - q.off > 0) n++; } W.load += soft(n / Q.length - W.load, 3, dt); W.spin = W.w * PACE / RING * lerp(.45, 1, up / Q.length) * W.load; W.ra += W.spin * dt; W.rb = W.ra; W.u += W.w * PACE * dt;
    if (on) W.wear = Math.min(1, W.wear + W.w * dt * .024); wearIn(); for (const q of Q) pose(q, dt, D, on); Sound.record(W.w * W.load); G.F.speed = W.w * PACE * .62;
    if (on) { // what a gallop does to a flock
      W.strain += soft(clamp((G.t - 26) / 20) * clamp((W.w - 2.3) / 1.2) - W.strain, 2, dt); if (W.strain > .05 && (W.creak -= dt) < 0) { W.creak = lerp(2.4, .4, W.strain); Sound.fx('creak', { pan: Math.random() - .5, v: .2 + .5 * W.strain }); } // the rug will not stand it for ever, and says so
      if (W.w > 1.7 && W.w < 3.6 && (W.skid -= dt * W.w) < 0) { W.skid = 2.4 + Math.random() * 3; const c = Q.filter(q => !q.air && q.lag < 1); if (c.length > 12) { const q = c[Math.floor(Math.random() * c.length)]; q.slip = .42; q.vr = 300; q.s.wide = 1.5; q.s.mouth = 1; Sound.baa({ id: q.s.id, pan: G.pan(q.s.x), mood: 'startled' }); } }
      if (W.w > 2.1 && Math.random() < dt * (W.w - 1.6) * 5) moult(Q[Math.floor(Math.random() * Q.length)].s);
      const n = Math.floor((T0 + W.u / RING - ODD.a + .12) / TAU); if (n > W.pass) { W.pass = n; const L = Q[0].s; if (W.w < 2.6 && !Q[0].air) { G.lookAt(L, ODD.x, ODD.y - 90, .65); if (n > 1) { L.wide = 1.4; G.after(.5, () => G.lookYou(L, .8)); } } } // the one in front has seen that stone before
      G.stats.laps = Math.max(0, Math.floor(turned)); G.stats.wheel = Math.round(W.top * 10) / 10; chat(); if (!W.w && turned >= 1) stop(); else if (G.t > 46 && (W.calm < .5 || G.t > 54)) snap();
    } else if (W.u > LEN - 34) close();
  }
  function close() { // the one in front arrives behind the one at the back
    W.st = 'round'; W.t = W.toil = 0; W.nag = G.aid(9); if (G.F.dog.sp < 60) { W.touched = false; W.calm = 0; } G.progress(); const a = Q[0].s, b = Q[Q.length - 1].s; G.beat(lerp(a.x, b.x, .5), a.y - 30, 1.15, .6); a.wide = 1.6; G.lookAt(a, b.x, b.y - 20, .35); Sound.fx('creak', { v: .6 }); G.after(.14, () => G.lookYou(a, .75)); G.after(.36, () => { a.jump = 1; a.mouth = .8; Sound.baa({ id: a.id, pan: G.pan(a.x), mood: 'smug' }); }); G.after(.8, () => G.say('round', { pri: 2 }));
  }
  function chat() { // one thing at a time; and "less dog" only to somebody who is still at it
    const t = W.t, free = !Talk.busy(), say = (key, once, pri) => { if (G.once(once)) G.say(key, { pri }); }; if (!W.touched && W.calm < 12) { if (free && t > 8) say('progress', 'progress', 1); return; }
    if (W.calm > .5) { if ((W.lain > .9 || W.calm > 2.2) && W.high > .9 && W.w < W.high - .1 && W.w > .2 && G.once('slowing')) { const c = Talk.cur; if (t > 7.6 && c && !c.over && c.n >= 0) c.lines.length = c.n + 1; W.sl = ask('slowing'); } return; } // he lies still, and they are running down: somebody ought to say so while he is wondering. "Less dog" can be left out, there is less dog
    { const x = W.sl; if (x && !x.over && W.stir > .4) { if (Talk.q.includes(x)) { Talk.q = Talk.q.filter(e => e !== x); Talk.done['stones.slowing'] = 0; G.flags.slowing = false; W.sl = null; } else if (x.n >= 0) x.lines.length = x.n + 1; } } // up again? Then nobody says that he is not doing anything
    const hint = (n, at) => { if (t > at && (free || t > at + 2.5) && G.once('leave' + n)) G.say('leave', { pri: 2 }); }; hint(1, 7.4); hint(2, 18); if (W.toil > W.nag) { W.nag = W.toil + 9; G.light1('let', 6); } // the label keeps quiet until he has been at it for a good while. To do nothing is the best idea in the place, and it ought to be the player's
    if (!free || t < 7.4 || (t > 15 && t < 18)) return; if (W.flew && W.wear > .25 && !G.flags.very) say('veryfast', 'very', 1); else if (W.w > 1.8 && !G.flags.fast) say('faster', 'fast', 1); else if (!G.flags.nogate) say('nogate', 'nogate', 1); else if (!G.flags.progress) say('progress', 'progress', 1); else if (t > 20 && W.w > 1.8) say('faster', 'fast2', 1);
  }

  // ---- it stops
  function stop() {
    W.st = 'still'; W.t = 0; W.rv = -.5; W.spin = 0; G.progress(); Sound.record(0); Sound.fx('dizzy', { v: .8 }); G.F.speed = 0; for (const q of Q) { q.s.dizzy = 1; q.s.keepDizzy = true; } REELS.forEach((q, i) => G.after(.25 + i * .13 + Math.random() * .1, () => { q.vr += (i % 2 ? 1 : -1) * .9; Sound.fx('tick', { pan: G.pan(q.x), v: .5 }); }));
    // who does what now. One is going to walk into the tall stone; one will just go on leaning; one has plans; the rest go left
    const by = (x, y) => (a, b) => Math.hypot(a.s.x - x, a.s.y - y) - Math.hypot(b.s.x - x, b.s.y - y), dor = Q.find(q => q.s.name === 'Doreen'), t = Q.filter(q => q !== dor && q.s.name !== 'Sandra' && !q.flat).sort(by(TALL.x + 110, TALL.y + 40))[0], o = Q.filter(q => q !== t && !q.s.name && q.s.face < 0 && q.s.y > 700).map(q => [q, [357, 561].sort((a, b) => Math.abs(a - q.s.x - 20) - Math.abs(b - q.s.x - 20))[0]]).sort((a, b) => Math.abs(a[0].s.x + 20 - a[1]) - Math.abs(b[0].s.x + 20 - b[1]))[0]; W.talk = { q: t, st: 0, t: 0 }; if (dor) W.wander = { q: dor, st: 0, t: 0 }; if (o && !W.snapped) { o[0].over = { x: o[1], y: 898, x0: o[0].s.x, y0: o[0].s.y }; }
    let when = 3.7; W.go = Q.filter(q => q !== t && q !== dor).sort((a, b) => a.s.x - b.s.x); W.go.forEach((q, i) => { q.v = 205 + Math.random() * 60; q.loop = !q.over && !q.flat && (i === 8 || i === 16); q.at = Math.max(3 + Math.random() * .4, when - (Math.hypot(q.s.x - 170, q.s.y - 600) + (q.loop ? 440 : 110)) / q.v); if (q.over) q.at = Math.max(q.at, 5.4); when += i % 3 === 1 ? .1 : .31; }); Hud.lit.let = 0; G.after(.8, () => { brisk(Talk.cur); W.ex = ask('stopped'); });
  }
  function flat(q, dt) { // over she goes, and lies there with her feet in the air until it is time to go
    const s = q.s, o = q.over, t = W.t - 1.2; if (o) { const p = clamp((W.t - .25) / .95), e = p * p * (3 - 2 * p); q.ex = o.x - 24 * s.size - q.X + (o.x0 - o.x + 24 * s.size) * (1 - e); q.ey = (o.y - o.y0) * e + o.y0 - q.Y; s.x = q.X + q.ex + Math.sin(W.t * 9) * 5 * p * (1 - p) * 4; s.y = q.Y + q.ey; q.r = lean(W.t) * (1 + p * .4); if (p > 0 && p < 1) s.vx = 130 * s.face; } // out of line, backwards, in small steps
    if (t < 0 && !q.flat) { s.lean = q.r * s.face; return; } if (!q.flat) { const p = clamp(t / .48); q.r = lerp(lean(1.2) * 1.4, Math.PI, p * p); if (p === 1) { q.flat = W.t; s.sq = 1.3; Sound.fx('thud', { pan: G.pan(s.x), v: .8 }); G.bit('lint', s.x, s.y, 6, { v: 100, up: 60, z: 2, r: 60 }); } } else if (!q.up) q.r = Math.PI + Math.sin((W.t - q.flat) * 19) * .16 * Math.exp((q.flat - W.t) * 5) + lean(W.t) * .3;
    if (q.up) { q.up += dt / .42; q.r = Math.PI * (1 + ease.io(q.up)); s.z = Math.sin(Math.PI * clamp(q.up)) * 30; if (q.up >= 1) { q.over = null; q.flat = 0; q.r = s.lean = 0; s.sq = .7; s.x = q.X + q.ex + 24 * s.size; s.y = q.Y + q.ey; setOff(q); return; } } else if (q.flat && W.t > q.at) q.up = .001;
    s.x = q.X + q.ex + 24 * s.size * Math.sin(Math.min(q.r, Math.PI / 2)); s.y = q.Y + q.ey; s.lean = q.r * s.face; s.vx = q.flat && (W.t - q.flat < 1.5 || W.t > q.at - .7) ? 60 * s.face : 0; // her legs go on for a while
  }
  function setOff(q) { // and off, more or less to the left
    const s = q.s, y = 596 + (Math.random() - .5) * 50, L = [{ x: 170, y, r: 0 }, { x: 60, y: 602, r: 24 }, { x: -60, y: 600, r: 24 }, { x: -290, y: 600, r: 120 }]; if (q.loop) { const cx = clamp(s.x - 110, 250, 640), cy = clamp(s.y, 420, 700); for (let i = 7; i >= 0; i--) L.unshift({ x: cx + Math.cos(i * .85) * 62, y: cy + Math.sin(i * .85) * 62, r: 0 }); } q.free = true; q.wp = Math.random() * 6; q.reel = (s.lean || 0) * s.face; s.hold = false; G.sendOff(s, L, q.v); s.keepDizzy = true;
  }
  // the music box reports the whole tune as done, in one go. For the last note it has no tooth: that one stays empty, and stirs. Then it all has to come out again, from the end
  function claim(x) {
    const l = x.lines[0], E = .0285; let s = .05; l.end = Math.max(l.end, x.t + 2); Sound.phrase(0, 22, { E, gain: .55 });
    for (let i = 0; i < 23; i++) { G.after(s, () => { if (W.claim === 1 && i >= W.n) Hud.fill(i); }); s += Sound.TUNE[i].d * E * (i > 18 ? 1 + (i - 18) * .07 : 1); } G.after(s, () => { if (W.claim === 1) { Hud.beckon = 23; Hud.wob = 1; } }); // the box runs down as it goes
  }
  function unclaim() { Sound.fx('unpick', { v: .5 }); for (let i = 22; i >= 0; i--) G.after((22 - i) * .028, () => { if (i >= W.n) Hud.note(i).on = 0; }); G.after(.9, () => { Hud.beckon = -1; }); }
  function still(dt, D) {
    W.rv += (-W.rk * 46 - W.rv * 4.2) * dt; W.rk += W.rv * dt; if (!W.snapped) { W.ra += W.rv * dt; W.rb = W.ra; } for (const q of Q) if (!q.free) { pose(q, dt, D, false); if (q.over || q.flat) flat(q, dt); }
    { const x = W.ex; if (!(G.day % 2) && W.late < 6 && !(x && (x.n > 0 || x.over)) && W.t - W.late > 2.85) { W.late += dt; for (const q of W.go) if (!q.free) q.at += dt; } } // "They've stopped." Not one of them moves until he has begun to say it
    for (const q of W.go) { const s = q.s; if (!q.free) { if (!q.over && !q.flat && (W.t > q.at || (W.t > may() && D.sp > 120 && Math.hypot(D.x - s.x, D.y - s.y) < 120))) setOff(q); continue; } if (s.mode !== 'away') continue; q.wp += dt * 5.2; const v = Math.hypot(s.vx, s.vy) || 1, w = Math.sin(q.wp) * 92 * clamp(s.x / 60); s.x += -s.vy / v * w * dt; s.y += s.vx / v * w * dt; q.reel += soft(Math.cos(q.wp) * .2 * clamp(s.x / 60) - q.reel, 7, dt); if (s.x < 10) s.keepDizzy = false; }
    for (const q of Q) if (q.free && !q.out && q !== (W.wander && W.wander.q) && q.s.x < 74) { const i = W.n++; q.out = 1; Hud.fill(i, 'plain'); Sound.phrase(i, i, { E: .2, gain: .6 }); } // there is no gate to sing at, so each of them gives her note on the way out. One is not given
    { const x = W.ex; if (x && x.n === 0 && !W.claim) { W.claim = 1; claim(x); } else if (x && W.claim === 1 && (x.n > 0 || x.over)) { W.claim = 2; unclaim(); } } // "They've arrived": all done. "They've stopped": none
    if (W.talk && W.talk.q) talker(dt, D); wander(dt, D); if (!G.finished && (W.t > 30 + W.late || W.talk && W.talk.st === 6 && W.talk.t > 1.4 && D.on && D.x < 40)) G.finish(); // he may go after the others, and leave her sitting there
  }
  // somebody walks, quite gently, into a stone; and stays; and finds it good company. (When it comes down, the dog has heard it too, and moves over)
  function talker(dt, D) {
    const T = W.talk, s = T.q.s, px = TALL.x + TALL.r + 32 * s.size, py = TALL.y + 7, go = n => { T.st = n; T.t = 0; T.p = -1; }; T.t += dt;
    if (T.st === 0) { if (W.t > may()) { T.q.free = true; T.q.reel = (s.lean || 0) * s.face; go(1); } return; } s.hold = true; s.z = 0;
    if (T.st === 1) { const d = G.trot(s, px, py, 78, dt, 2); T.q.reel *= Math.exp(-dt * 3); if (d < 5 || T.t > 5) { go(2); s.face = -1; s.sq = .78; TALL.vr -= 1.5; Sound.fx('thud', { pan: -.6, v: .7 }); G.bit('lint', TALL.x + TALL.r, py - 40, 2, { v: 50, up: 40, z: 0 }); } }
    else if (T.st === 2) { s.vx = T.t < 1.1 ? -70 : 0; s.vy = 0; s.lean = .1; if (T.t > 1.6) { go(3); s.dizzy = 0; } } // her legs have not been told
    else if (T.st === 3) { // she talks; it thinks, and says something; she agrees
      s.vx = s.vy = 0; s.lean = 0; const t = T.t % 3, now = at => t >= at && (T.p < at || T.p > t); if (now(.04)) Sound.baa({ id: s.id, pan: -.5, mood: T.t < 6 ? 'ask' : 'small' }); if (now(1.45)) Sound.fx('creak', { pan: -.6, v: .45 }); T.p = t; G.lookAt(s, TALL.x, TALL.y - 120, .3); s.hr = t > 1.4 && t < 2.3 ? .28 : 0; if (t < 1.3 && Math.sin(t * 15) > 0) s.mouth = Math.max(s.mouth, .7); if (t > 1.45 && t < 2.2) TALL.vr += Math.sin(t * 24) * dt * 2.6; s.hy = t > 2.3 ? Math.abs(Math.sin((t - 2.3) * 9)) * 7 : 0; if (T.t > .6 && G.once('dizzy')) G.say('dizzy', { pri: 2 });
      const left = W.go.filter(q => !q.free || (q.s.mode === 'away' && q.s.x > 60)).length; if ((T.t > 4.6 && left < 4 && t > 2.4) || T.t > 11) { go(4); s.hr = s.hy = 0; s.lk = null; s.jump = 1; }
    } else if (T.st === 4) { const d = G.trot(s, 92, 590, 190, dt), under = D.x > 130 && D.x < 440 && D.y > 325 && D.y < 455; if (T.t > .35 && !W.fell && (!under || !D.on || T.t > 2.5)) { W.fell = 1; Sound.fx('creak', { pan: -.6 }); if (under && !D.on) G.auto = { x: clamp(D.x + 60, 310, 460), y: 520, v: 330 }; } if (W.fell > 1 && T.t > 1) { go(5); G.lookAt(s, TALL.x + 100, TALL.y, .7); s.wide = 1.6; s.jump = 1; Sound.baa({ id: s.id, pan: -.6, mood: 'startled' }); G.after(.75, () => G.lookYou(s, .9)); } else if (d < 10 && T.t > 4) go(5); }
    else if (T.st === 5) { s.vx *= .8; s.vy *= .8; if (T.t < .7) s.face = 1; if (T.t > 1.3) { go(6); tidy(s); G.sendOff(s, [{ x: -40, y: 600, r: 10 }, { x: -290, y: 600, r: 90 }], 400); } } else if (T.st === 6 && T.t > .25 && !W.wander && !G.finished) G.finish();
  }
  // he may have noticed. Then he can go back for her as much as he likes: it is the report that loses her, and not his hand
  function notice(dt, D, w, d) {
    if (W.back || G.moving) return; const s = w.q.s, off = w.off || w.st > 2, hv = w.tx === undefined ? 0 : (D.tx - w.tx) / dt, to = (s.x - D.x) * D.vx + (s.y - D.y) * D.vy > 0; w.tx = D.tx; if (w.d0 === undefined) w.d0 = d; w.near = d < 170 && w.d0 - d > 90 ? (w.near || 0) + dt : 0; // hv: where the hand is going, and how fast. One that only passes her on its way out does not point at her
    const at = hv > -200 && points(D, s.x, s.y - 20, 130), by = D.on && D.vx > 60 && D.tx > (off ? 640 : s.x + 30), came = w.near > 1 && (w.st ? !off : W.n > 7); w.bk = w.call > W.t || came || D.sp > 60 && (off ? by : w.st ? at || by || to && d < 300 && D.x < s.x : W.n > 7 && at && to) || !w.st && w.bk > 0 && d < 170 ? (w.bk || 0) + dt : 0; if (w.bk < (w.st ? .2 : .6)) return; // at her, beyond her, close by and coming, or already at her side, where he was not when they stopped; and as long as she sits there, only if he stays. Somebody who was lying there already has not gone back for anything
    const c = Talk.cur; W.asked = G.t; if (c && !c.over && /^Doreen says/.test(c.lines[0].s)) { if (c.n < 1) c.lines.length = 1; else brisk(c); } W.back = ask('back'); if (Talk.q.includes(W.back)) Talk.q = [W.back, ...Talk.q.filter(e => e !== W.back)]; // this comes first, even before "Good."
  }
  // and then there is one of them left. She looks after the others, looks the other way, gets up and goes: nobody has sent her. At the edge she looks back over her shoulder, once; and on the radio they have it from her that she is right behind them
  function wander(dt, D) {
    const w = W.wander; if (!w) return; const s = w.q.s, d = Math.hypot(D.x - s.x, D.y - s.y); notice(dt, D, w, d); if (w.st > 2) return; const T = W.talk, quiet = !T || !T.q || T.st === 6 && T.t > .3 || W.t > 19 + W.late, out = (G.v ? G.v.x1 - G.ox : 1030) + 60; w.t += dt;
    if (w.st === 0) { if (W.t > .9 && !s.sit) { s.sit = 1; s.smug = 1; } if (s.sit && W.t > 4) { s.keepDizzy = false; s.dizzy = 0; if (T && T.st === 4 && W.fell) { s.face = Math.sign(TALL.x - s.x) || -1; G.lookAt(s, TALL.x, TALL.y - 40, .5); } else if (W.back && d < 330) under(s, D.x, D.y - 30); else if (!s.lk || s.lk.x === 60) under(s, 60, 590); } if (W.t > 4 && quiet) { w.st = 1; w.t = 0; s.face = -1; G.lookAt(s, s.x - 300, s.y + 170, 1.1); } }
    else if (w.st === 1) { s.vx = s.vy = 0; Cam.lean(G.ox + s.x, G.oy + s.y - 50, .3, .36); if (w.t > 1 && !w.u) { w.u = 1; s.face = 1; G.lookAt(s, s.x + 300, s.y + 170, 1.2); } if (w.t > 1.5 && !w.r) { w.r = 1; w.q.free = true; tidy(s); s.smug = 1; s.jump = .6; s.face = 1; Sound.baa({ id: s.id, pan: G.pan(s.x), mood: 'small' }); } if (w.t > 1.9) { w.st = 2; w.t = 0; } }
    else if (w.edge < 1.6) { // at him; or, if he is not about, at whoever is holding him
      const e = w.edge += dt, k = ease.io(clamp((e - .12) / .36)) * (1 - ease.io(clamp((e - 1.3) / .3))); s.vx -= soft(s.vx, 9, dt); s.vy -= soft(s.vy, 9, dt); s.x += s.vx * dt; s.y += s.vy * dt; s.face = 1; s.hx = -17 * k; s.hy = -4 * k; s.hr = -.14 * k; if (d < 420) under(s, D.x, D.y - 30); else under(s, s.x - 2, s.y + 60); if (e < 1.3) Cam.lean(G.ox + s.x - 10, G.oy + s.y - 46, .3, .5); if (e > .3 && !w.said) { w.said = 1; Sound.baa({ id: s.id, pan: G.pan(s.x), mood: 'smug' }); G.say('done', { pri: 3 }); }
    } else { // she is in no hurry. If he is standing in her way she goes round him, as she would round a stone
      const a = D.x - s.x, b = D.y - s.y, h = 1 - ((s.x - P - 38) / 74) ** 2; if (w.t < 1.1) Cam.lean(G.ox + s.x, G.oy + s.y - 50, .3, .36); if (d < 300) under(s, D.x, D.y - 30); else under(s, s.x + 200, 0); G.trot(s, s.x + 170, a > -60 && a < 180 && Math.abs(b) < 78 ? D.y + (b > 0 ? -82 : 82) : s.x > 880 ? 606 : 612 + Math.sin(w.t * 1.6) * 16, 165, dt); s.face = 1; if (h > 0) s.z = 50 * h; /* the gate of the village, if the window is wide enough to see her get that far */
      if (!w.edge && s.x > 905) w.edge = .001; if (s.x > Math.min(out, 1130) && !w.off) { w.off = 1; Hud.beckon = 23; G.after(1.3, () => { Hud.beckon = -1; }); if (!G.finished) G.finish(); } if (s.x > out) { w.st = 3; tidy(s); G.away(s); } }
  }

  // ---- nobody let go
  function snap() {
    W.st = 'flung'; W.t = 0; W.snapped = 1; Hud.lit.let = 0; W.spinIn = Math.max(1.2, W.spin); Sound.fx('snap'); Sound.record(0); if (!REDUCED) Cam.shake = .9; G.progress(); G.F.speed = 0; Talk.q = []; { const c = Talk.cur; if (c && !c.over && c.n >= 0) c.lines.length = c.n + 1; } /* whatever was being said: this comes first, or they are late with "They've arrived" */ G.after(.5, () => G.say('snap', { pri: 3 }));
    Q.forEach((q, i) => { const s = q.s, a = Math.atan2(s.y - s.z - CY, s.x - CX), v = 120 + Math.random() * 90, w = Math.min(3, W.w) * 45; gear(q, false); q.fix = true; q.down = false; q.ex = q.ey = 0; q.fx = Math.cos(a) * v - Math.sin(a) * w; q.fy = Math.sin(a) * v + Math.cos(a) * w; q.fz = 210 + Math.random() * 130; q.r0 = q.air ? (q.r > Math.PI ? q.r - TAU : q.r) : (s.lean || 0) * s.face; if (q.air) s.face = 1; q.to = i % 4 === 1 && !s.name ? Math.PI : 0; q.air = 0; q.f = 0; s.hx = 0; s.wide = 1.6; s.mouth = 1; s.z = Math.max(6, s.z); });
  }
  function flung(dt, D) {
    W.ra += W.spinIn * dt; W.spinIn *= Math.exp(-dt * 1.1); W.spin = 0; let n = 0;
    for (const q of Q) { const s = q.s; if (q.down) { n++; s.vx = q.to && W.t - q.down < 1.3 ? 60 : 0; s.vy = 0; continue; } q.fz -= 420 * dt; s.z += q.fz * dt; s.hold = true; s.x = clamp(s.x + q.fx * dt, 45, 955); s.y = clamp(s.y + q.fy * dt, 150, 975); q.r0 += soft(q.to - q.r0, 3, dt); s.lean = q.r0 * s.face; s.lt = .2 + .2 * Math.sin(G.t * 12 + s.id); s.ld = .4; if (s.z <= 0) { s.z = 0; q.down = W.t; q.X = s.x - (q.to ? 24 * s.size : 0); q.Y = s.y; s.lean = q.to; if (q.to) { q.r = Math.PI; q.flat = -9; } s.sq = .62; s.dizzy = 1; s.keepDizzy = true; G.bit('lint', s.x, s.y, 3, { v: 80, up: 70 }); Sound.fx('thud', { pan: G.pan(s.x), v: .35 }); } }
    if (n === Q.length && W.t > 1.9) { stop(); W.rv = 0; }
  }

  function reels(dt) {
    const want = W.st === 'round' ? clamp((W.w - 1.1) / 2.6) * 14 : 0, D = G.F.dog; for (const q of REELS) { q.w += soft(want - q.w, want > q.w ? 1.6 : 1.1, dt); q.spin -= q.w * dt; q.vr += (-q.rock * 150 - q.vr * 5) * dt; q.rock += q.vr * dt; const j = clamp((q.w - 8) / 6); if (j && Math.random() < dt * j * 1.2) Sound.fx('tick', { pan: G.pan(q.x), v: .3 }); if (D.sp > 300 && Math.hypot(D.x - q.x, (D.y - q.y) * 1.4) < q.b + 22) q.vr += clamp(D.vx / 900, -1, 1) * dt * 22; }
    if (W.fell === 1) { W.fv += (.35 + Math.sin(W.fa) * 9) * dt; W.fa += W.fv * dt; if (W.fa > Math.PI / 2) { W.fa = Math.PI / 2; if (W.fv > 1) { Sound.fx('thud', { pan: -.4, v: W.fv > 2 ? 1 : .4 }); if (!REDUCED) Cam.shake = Math.max(Cam.shake, .3); G.bit('lint', TALL.x + TALL.b + 90, TALL.y, 7, { v: 120, up: 70, r: 120, z: 2 }); W.fv *= -.26; } else { W.fell = 2; W.fv = 0; } } }
  }
  const end = (c, q, front) => { // the loose end of a reel: hangs down, or goes round and round
    const k = clamp(q.w / 7), P = []; for (let i = 0; i <= 10; i++) { const p = i / 10, a = q.spin + .9 + p * 1.8, R = q.r + 2 + p * 30; P.push([lerp(Math.cos(q.spin) * (q.r + 2 + p * p * 15), Math.cos(a) * R, k), lerp(-q.h * .5 * (1 - p) + 3 * p, -q.h * .5 + Math.sin(a) * R * E, k), lerp(Math.sin(q.spin), Math.sin(a), k)]); }
    c.lineCap = 'round'; c.beginPath(); for (let i = 0; i < 10; i++) if ((P[i][2] + P[i + 1][2] > 0) === front) { c.moveTo(P[i][0], P[i][1]); c.lineTo(P[i + 1][0], P[i + 1][1]); } c.lineWidth = 3.6; c.strokeStyle = 'rgba(30,14,32,.5)'; c.stroke(); c.lineWidth = 2; c.strokeStyle = light(q.col, .3); c.stroke();
  };
  const ends = c => { if (W.snapped) { sprung(c, .78, RING + 24, -1); sprung(c, W.ra + 1.2, RING - 12, -1); } };
  const ink = () => { if (!W.live) return; let ok = false; while (W.air.length) settle(0); World.ink(1, 1, (F, x) => { ok = true; drawRug(x); if (W.snapped) W.snapped = 99; ends(x); lying(x); }); if (ok) { W.tufts = []; W.live = false; } }; // for good; or a moment later, if the block has not been painted yet

  place({
    id: 'stones', order: 4, name: 'THE STONES', col: 1, row: 1, seed: 47, min: 98000, yarn: '#f3dfae',
    hues: [['herring', '#b79a62', '#ac8f58'], ['plain', '#bfa56c'], ['sprig', '#ad9160', '#c0a671', '#e0cc94'], ['ticking', '#b2976a', '#a88d5e'], ['sprig', '#a48b78', '#b19a8c', '#d3b4bc'], ['dots', '#a98d5c', '#b59a69', 3], ['zig', '#bca36f', '#b29963']],
    light: { mul: [1, .95, .86] }, entry: { x: 850, y: 590 }, kit: 'scarf', quiet: true,
    props: [...hedge, { x: 932, y: 168, p: () => heather(0) }, { x: 884, y: 182, p: () => heather(1), k: .8 }, { x: 96, y: 946, p: () => heather(2) }, { x: 918, y: 930, p: () => heather(1) }, { x: 968, y: 952, p: () => heather(0), k: .85 }, { x: 150, y: 966, p: () => heather(0), k: .7 }],
    ground(F, x, R, K) {
      for (const [a, b] of [[770, 1010], [-10, 230]]) patch(x, [[a, 560], [b, 552], [b, 646], [a, 652]], World.fabric(['ticking', '#cdb78c', '#c3ab7d']), Math.PI / 2, { S: K, print: .5, puff: 22, stitch: 'rgba(252,244,220,.85)' }); // the road goes straight through
      for (let i = 0; i < 7; i++) { x.beginPath(); x.arc(CX + 5 + i, CY + 8 + i, RUG + 1 + i * 2, 0, TAU); x.fillStyle = INKY + '.09)'; x.fill(); } lay(x, rug().clean, 0);
    },
    W, flock: () => Q, reset: fresh,

    start() {
      fresh(); W.st = 'in'; W.live = true; rug(); const all = G.F.sheep.filter(s => s.mode !== 'gone' && !s.guest && s.name !== 'Ian');
      Q = all.map(s => { let u0 = -FAR - Math.max(0, s.x - 905), best = 1e9; if (s.x < 905) IN.forEach((p, i) => { const d = Math.hypot(p[0] - s.x, p[1] - s.y); if (d < best) { best = d; u0 = -i * 10; } }); tidy(s); s.mode = 'ring'; s.steer = null; return { s, u0, off: 0, go: false, k: 0, a: 9, ex: 0, ey: 0, X: 0, Y: 0, lx: 0, ly: 0, air: 0, f: 0, r: 0, lt: 0, r0: 0, dr: 0, vr: 0, slip: 0, lag: 0, hop: 0, side: 0, trip: 0, reel: 0, loose: null, big: s.name ? 76 : 62 }; });
      const rank = q => q.s.name === 'Sandra' ? 1e6 : q.s.name === 'Doreen' ? -1e6 : q.u0; Q.sort((a, b) => rank(b) - rank(a)); const tot = Q.reduce((a, q) => a + q.big, 0); let o = 0; for (const q of Q) { q.big *= LEN / tot; q.off = o + q.big / 2; o += q.big; } const o0 = Q[0].off; for (const q of Q) q.off -= o0;
      const P = G.find('Pat'); if (P) P.sweep = .7; G.after(.4, () => G.say('arrive', { pri: 2 }));
    },
    hint() { return W.st === 'in' ? 'drag' : 'let'; }, goal() { return { x: 15, y: 600 }; }, onArrive() { return true; }, wait() { const x = W.back; return !!x && x.n < 1 && !x.over && G.t - W.asked < 5; }, // "They say there's nothing back there": we do not leave before that

    step(dt) {
      W.t += dt; if (W.snapped) W.snapped += dt; const D = G.F.dog; this.quiet = !(W.st === 'round' && W.calm < 1 && W.toil > G.aid(9)); if (W.st === 'in' || W.st === 'round') wheel(dt, D); else if (W.st === 'still') still(dt, D); else if (W.st === 'flung') flung(dt, D); reels(dt); blow(dt);
      if (D.sp > 70) sewRug(D.x - D.face * 20, D.y - 1); else W.sew = null; if (!D.on && W.spin && Math.hypot(D.x - CX, D.y - CY) < RUG - 10) { const c = Math.cos(W.spin * dt), n = Math.sin(W.spin * dt), x = D.x - CX, y = D.y - CY; D.x = CX + x * c - y * n; D.y = CY + x * n + y * c; } // lying on it, he goes round with it
      const hush = W.st === 'round' && W.calm > (W.touched ? .3 : 12) && (W.zoom || Cam.b < .01) ? clamp(1.1 - W.w / 2.4) : W.st === 'still' && W.t < 2.8 ? 1 : 0, m = W.st === 'round' ? 30 * W.strain * W.strain : 0, a = W.ra * 2; W.zoom += soft(hush * .14 - W.zoom, hush ? 1.1 : .9, dt); if (W.zoom > .003 || m > .1) Cam.lean(G.ox + 500 + Math.cos(a) * m, G.oy + 498 + Math.sin(a) * m, .12, W.zoom); // lean in, as it goes quiet; and wobble with it, before it goes
      const late = clamp(W.ra / TAU / 12); this.light.mul = [1, .95 - .05 * late, .86 - .12 * late]; // every turn is a bit of the afternoon gone
    },
    always() { if (W.st === 'done' && W.live) ink(); if (W.st === 'still') for (const q of Q) if (q.free && (q.s.mode === 'away' || (q === W.talk.q && W.talk.st === 1)) && q.reel) q.s.lean = q.s.tilt = q.reel * q.s.face; if (G.p === this || W.st === 'wait') return; if (W.wander && W.wander.st < 3) { W.wander.st = 3; tidy(W.wander.q.s); G.away(W.wander.q.s); } if (W.st !== 'done') { W.st = 'done'; ink(); for (const q of Q) { gear(q, false); if (q.s.mode !== 'gone') { const d = q.s.dizzy; tidy(q.s); q.s.dizzy = d; } } } },
    onBark() {
      const D = G.F.dog; if (W.st === 'wait') return; const ear = []; for (const q of Q) { const s = q.s, d = Math.hypot(s.x - D.x, s.y - D.y); if (d > 330 || s.mode === 'gone' || q.down) continue; if (W.wander && W.wander.q === q) { G.lookAt(s, D.x, D.y - 30, 1); if (W.wander.st || W.n > 7) W.wander.call = W.t + .4; continue; } /* she has heard him. That is all */ ear.push(s); s.jump = 1; s.mouth = 1; s.wide = 1.5; if (W.st === 'still' && W.t > 1 && W.go.includes(q) && !q.free) q.at = Math.min(q.at, Math.max(W.t, may()) + .2 + Math.random() * .5); }
      const n = ear.length; for (let i = 0; i < 3 && ear.length; i++) { const s = ear.splice(Math.floor(Math.random() * ear.length), 1)[0]; G.after(.1 + i * .08, () => Sound.baa({ id: s.id, pan: G.pan(s.x), mood: 'startled' })); }
      if (W.st === 'in' || W.st === 'round') { W.touched = true; W.calm = W.lain = 0; W.toil++; W.w = Math.max(W.w, Math.min(W.st === 'in' ? 2 : Math.min(TOP + 1, 2.2 + W.t * .32), W.w + .3 + n * .035)); W.high = W.w; }
    },
    night() { if (W.st !== 'done') { W.wear = .95; wearIn(); W.live = true; } W.st = 'done'; W.fell = 2; W.fa = Math.PI / 2; ink(); },

    under(c, t) {
      if (W.live) { drawRug(c); ends(c); } if (W.tufts.length) lying(c); if (W.air.length) { c.save(); c.globalAlpha = .26; for (const f of W.air) { const p = fluff(f.v); c.drawImage(p.sil, CX + Math.cos(f.a) * f.r + f.z * .5 - 14 * f.k, CY + Math.sin(f.a) * f.r + f.z * .34 - 8 * f.k, 28 * f.k, 16 * f.k); } c.restore(); }
      if (W.st === 'round') for (const q of Q) if (q.f > .1) rope(c, q, t);
    },
    items(add, t) {
      for (const q of REELS) { const down = q === TALL && W.fa > 0, j = clamp((q.w - 8) / 6), hop = Math.abs(Math.sin(t * 17 + q.i * 2.3)) * (7 + 8 * W.strain) * j, turnIt = c => { if (down) { c.translate(q.b, 0); c.rotate(W.fa); c.translate(-q.b, 0); } c.rotate(q.rock + Math.sin(t * 17 + q.i * 2) * .045 * j); }; add(q.y, c => { c.translate(q.x, q.y - hop); turnIt(c); if (!down) end(c, q, false); put(c, reel(q)); c.save(); c.translate(0, -q.h); c.scale(1, E); c.rotate(q.spin); put(c, disc(q)); c.restore(); if (!down) end(c, q, true); }, c => { const p = reel(q); c.transform(1, 0, -.95, -.58, q.x, q.y); turnIt(c); c.drawImage(p.sil, p.x, p.y, p.w, p.h); }); }
      if (W.st === 'round') for (const q of Q) { if (q.f > .6) add(q.s.y + .1, c => bite(c, q, t)); if (q.loose) add(q.s.y + .2, c => trail(c, q, t)); }
    },
    over(c, t) { for (const f of W.air) { const w = Math.min(1, f.z / 40) * 15 * Math.sin(t * 1.7 + f.p); c.save(); c.translate(CX + Math.cos(f.a) * f.r + w, CY + Math.sin(f.a) * f.r - f.z); c.rotate(f.q + w * .03); c.scale(f.k, f.k); put(c, fluff(f.v)); c.restore(); } },
  });
}
