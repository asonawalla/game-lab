/* hud.js: the two strips of denim. Above the quilt, the radio and what is being said on it. Below, the hem: the tune as a row
   of 24 sewn notes, the tag that says REPORTED 24, and the three controls on woven tape. All in CSS pixels. */
'use strict';
const Talk = { // who says what, when. A line is [who, text]; an exchange is a list of lines
  cur: null, q: [], done: {},
  clear() { this.cur = null; this.q = []; }, reset() { this.clear(); this.done = {}; },
  say(ex, pri = 1) { if (!ex || !ex.length) return; const e = { lines: ex.map(([w, s]) => ({ w, s })), pri, born: G.now, t: 0, n: -1 }; if (this.cur && this.cur.pri >= pri && !this.cur.over) { this.q = this.q.filter(x => x.pri >= pri); this.q.push(e); if (this.q.length > 2) this.q.splice(this.q.findIndex(x => x.pri === pri), 1); } else {
    const c = this.cur, on = c && !c.over && c.n >= 0 ? c.lines[c.n] : null; if (c && !c.over && pri > c.pri) this.q = this.q.filter(x => x.pri >= pri);
    if (on && c.brisk) { if (this.q.length && this.q[0].pri >= pri) { this.q.push(e); if (this.q.length > 2) this.q.splice(1, 1); } else this.q = [e]; } // somebody is waiting already
    else if (on && this.rest(c) < (c.n === c.lines.length - 2 ? 4.6 : pri > 2 ? 2.8 : 3.6)) { c.brisk = 1; if (c.n === c.lines.length - 1) on.end -= .78; this.q = [e]; } // an answer that is nearly there is worth waiting for
    else if (on && !(c.n === 0 && G.now - on.at < .25)) { if (c.n === c.lines.length - 1) on.end -= .78; c.lines.length = c.n + 1; this.q = [e]; } else this.cur = e; // whoever has begun a sentence may finish it. Nothing is wiped while it is being read
  } },
  busy() { return !!(this.cur && !this.cur.over); },
  rest(c) { let s = c.n < 0 ? 0 : c.lines[c.n].end - c.t - (c.n === c.lines.length - 1 && !c.brisk ? .78 : 0); for (let i = c.n + 1; i < c.lines.length; i++) s += this.secs(c.lines[i]) + .12; return s; }, // how long until all of it has been said
  secs(l) { const n = l.s.split(' ').length; return l.w === 'I' ? .85 + n * .2 : .8 + n * .225; },
  tick(dt) {
    const c = this.cur; if (!c) return; c.t += dt * (G.hand.on && G.F && G.F.dog.sp > 260 ? .87 : 1); // whoever is leading a running dog reads a little more slowly
    if (c.n < 0 || c.t >= c.lines[c.n].end) {
      if (c.n < c.lines.length - 1) { c.n++; const l = c.lines[c.n]; l.at = G.now; if (/twenty-four/i.test(l.s)) Hud.wob = 1; l.end = c.t + this.secs(l) + (c.n === c.lines.length - 1 && !c.brisk ? .9 : .12); if (G.radio) Sound.say(l.w, l.s); l.rows = null; }
      else if (!c.over) { c.over = G.now; }
    }
    if (c.over) { while (this.q.length && G.now - this.q[0].born > 9 && this.q[0].pri < 3) this.q.shift(); if (this.q.length) { this.cur = this.q.shift(); this.cur.t = 0; } else if (G.now - c.over > 2.6) this.cur = null; }
  },
};

const Hud = {
  W: 0, H: 0, fs: 20, top: 0, bot: 0, side: 0, rows: 3, shown: { drag: 0, let: 0, tap: 0 }, lit: { drag: 0, let: 0, tap: 0 }, off: { drag: 0, let: 0, tap: 0 }, jig: { drag: 0, let: 0, tap: 0 }, words: null, notes: [], uses: { drag: 0, let: 0, tap: 0 }, must: { drag: 0, let: 0, tap: 0 }, rest: { drag: 0, let: 0, tap: 0 }, wake: 0, hint: 0, tag: 0, wob: 0, k: 1, radioT: 0, scroll: 0, mouse: false, gone: 0, goneTo: 0, up: 0, upTo: 0, flip: 0, carry: null, cb: null, // carry: the tape on the title that takes you back to where you were
  layout(W, H) {
    this.W = W; this.H = H; const wide = W / H > 1.38, s = H < 480 && W / H > 1.5, fs = this.fs = s ? clamp(H * .043, 13, 17) : clamp(Math.min(W * .0365, H * .0272), 15, 25); this.side = s ? Math.round(Math.max(236, W * .3)) : 0; this.wide = wide && !s; this.rows = this.wide ? 2 : 4;
    if (s) this.top = this.bot = 0; else { this.top = Math.round(fs * 1.34 * this.rows + fs * (this.wide ? .95 : .9)); this.bot = Math.round(this.wide ? fs * 3.05 : fs * 4.5); } this.stage();
  },
  // where the picture goes. `up`: the radio band has slid away for the night. `gone`: everything has
  stage() { const { W, H } = this, g = ease.io(this.gone), u = Math.max(g, ease.io(this.up)); if (this.side) { const w = Math.round(this.side * (1 - g)); Cam.s = { x: w, y: 0, w: W - w, h: H }; } else { const a = Math.round(this.top * (1 - u)), b = Math.round(this.bot * (1 - g)); Cam.s = { x: 0, y: a, w: W, h: H - a - b }; } },
  cue(k, secs = .12) { this.lit[k] = Math.max(this.lit[k], secs); this.must[k] = Math.max(this.must[k], G.now + secs); }, // now, and not a moment later: nobody is being helped, this is part of the game
  tick(dt) {
    if (this.up !== this.upTo || this.gone !== this.goneTo) { const go = (a, b, v) => a < b ? Math.min(b, a + v) : Math.max(b, a - v); this.up = go(this.up, this.upTo, dt * 1.1); this.gone = go(this.gone, this.goneTo, dt * .6); this.stage(); } if (this.flip > 0 && this.flip < 1) this.flip = Math.min(1, this.flip + dt * 1.9);
    for (const k of ['drag', 'let', 'tap']) { const s = this.shown[k]; if (s > 0 && s < 1) this.shown[k] = Math.min(1, s + dt * 2.2); this.lit[k] = Math.max(0, this.lit[k] - dt); this.jig[k] = Math.max(0, this.jig[k] - dt); if (this.off[k]) this.off[k] += dt; const calm = this.uses[k] > 2 && !this.lit[k] && !this.wake && !this.jig[k] && !this.off[k] ? 1 : 0; this.rest[k] = clamp(this.rest[k] + (calm ? dt * .8 : -dt * 5)); } if (this.words !== this.lastWords) { this.lastWords = this.words; this.wake = 3; } this.wake = Math.max(0, this.wake - dt); this.hint = clamp(this.hint + (this.blurb ? dt * 3 : -dt * 2.5));
    this.wob = Math.max(0, this.wob - dt * .75); for (const n of this.notes) if (n) n.t += dt; const c = Talk.cur, q = 1 - Math.exp(-dt * 13); this.radioT += ((c && !c.over ? 1 : 0) - this.radioT) * q; this.scroll += ((this.extra || 0) - this.scroll) * q; if (c !== this.lastCur) { this.lastCur = c; this.scroll = this.extra = 0; }
  },
  denim() { return cloth('denim', (x, n) => { x.fillStyle = '#33405f'; x.fillRect(0, 0, n, n); for (let i = -n; i < n; i += 3) { x.strokeStyle = 'rgba(170,190,230,.10)'; x.lineWidth = 1; x.beginPath(); x.moveTo(i, 0); x.lineTo(i + n, n); x.stroke(); } const r = rng(8); for (let i = 0; i < 500; i++) { x.fillStyle = r() > .5 ? 'rgba(200,215,245,.07)' : 'rgba(5,5,25,.12)'; x.fillRect(r() * n, r() * n, 1, 2 + r() * 8); } }, 240); },
  band(c, x, y, w, h, edge) { // edge: which side has the hem
    c.save(); c.fillStyle = INKY + '.34)'; if (edge === 'b') { for (let i = 0; i < 5; i++) { c.globalAlpha = .5 - i * .09; c.fillRect(x, y + h + i * 2, w, 2); } } else if (edge === 't') { for (let i = 0; i < 4; i++) { c.globalAlpha = .34 - i * .08; c.fillRect(x, y - 2 - i * 2, w, 2); } } else for (let i = 0; i < 5; i++) { c.globalAlpha = .5 - i * .09; c.fillRect(x + w + i * 2, y, 2, h); } c.restore();
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); c.fillStyle = c.createPattern(this.denim(), 'repeat'); c.scale(.6, .6); c.fillRect(0, 0, w / .6, h / .6); c.restore();
    const F = new Felt(c, 1), e = edge === 'b' ? [[x, y + h - 5], [x + w, y + h - 5]] : edge === 't' ? [[x, y + 5], [x + w, y + 5]] : [[x + w - 5, y], [x + w - 5, y + h]]; F.run(e, '#e7c98a', { w: 1.8, dash: [8, 6] }); c.fillStyle = 'rgba(10,6,30,.35)'; if (edge === 'b') c.fillRect(x, y + h - 1.5, w, 1.5); else if (edge === 't') c.fillRect(x, y, w, 1.5); else c.fillRect(x + w - 1.5, y, 1.5, h);
  },
  radioPart: on => part('radio' + (on ? 1 : 0), [-52, -44, 54, 44], F => {
    F.cord([[-26, -32], [-22, -42], [22, -42], [26, -32]], '#8a6238', 4); F.piece(box(-48, -34, 96, 68, 15), '#b9814b', { inset: 4, stitch: '#f0cf9a', sw: 1.6 }); F.piece(box(-40, -25, 46, 50, 9), '#e9d3a5', { stitch: false, lift: 1 }); for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) F.dot(-33 + i * 8, -17 + j * 8.6, 2.1, '#7a5630');
    F.piece(box(12, -25, 30, 22, 5), on ? '#ffcf5c' : '#6d5a44', { stitch: false, lift: 1, edge: on ? .9 : .2, fuzz: .5 }); for (let i = 0; i < 4; i++) F.cord([[17 + i * 6.4, -20], [17 + i * 6.4, -15]], on ? '#8a4a10' : '#3c3026', 1.2, { flat: true }); F.cord([[on ? 30 : 18, -22], [on ? 30 : 18, -7]], '#d22f33', 1.8, { flat: true }); F.button(27, 12, 10, '#7a5630', { thread: '#f0cf9a' });
  }, 3),
  // ---- speech
  wrap(l, w) { // as few rows as possible. Two are broken after a sentence if that can be done; otherwise they are made as even as possible, so that no word is left over on its own
    const fs = this.fs, words = l.s.split(' '), fill = m => { const rows = []; let s = ''; for (const q of words) { const t = s ? s + ' ' + q : q; if (s && sewW(t, fs, '600') > m) { rows.push(s); s = q; } else s = t; } rows.push(s); return rows; }, rows = fill(w), n = rows.length; if (n < 2) return rows;
    if (n === 2) { let best = null, low = 1e9; for (let i = 1; i < words.length; i++) { const a = words.slice(0, i).join(' '), b = words.slice(i).join(' '), p = sewW(a, fs, '600'), q = sewW(b, fs, '600'); if (p > w || q > w) continue; const d = Math.abs(p - q), cost = /[.?!]$/.test(a) ? d * .35 - w * .2 : /[,;:]$/.test(a) ? d * .7 - w * .05 : d; if (cost < low) { low = cost; best = [a, b]; } } if (best) return best; }
    let a = w * .4, b = w; for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (fill(m).length > n) a = m; else b = m; } return fill(b);
  },
  speech(c, x, y, w, h) {
    const fs = this.fs, lh = fs * 1.34, cur = Talk.cur, rs = fs * (this.side ? 2.5 : 3) / 100, nameW = tape('PAULINE', fs * .5, { ink: '#8a3a63', S: G.D }).tw, rx = x + 52 * rs, tx = this.side ? x : x + 108 * rs + fs * .35, cy = this.side ? y + 44 * rs : y + h / 2;
    c.save(); c.translate(rx, cy); c.rotate(Math.sin(G.now * 26) * .014 * this.radioT); c.scale(rs * (1 + this.radioT * .03), rs * (1 + this.radioT * .03)); put(c, this.radioPart(G.radio || !!this.blurb)); c.restore();
    if (this.blurb && !cur) { const X = tx + nameW + fs * .5, L = this.blurb.flatMap(([who, q]) => this.wrap({ s: q }, w - (X - x)).map((r, j) => [r, who, j])), n = L.length, mid = this.side ? y + 100 * rs + n * lh / 2 : cy; L.forEach(([q, who, j], i) => { const Y = mid + (i - n / 2) * lh, I = sew(q, fs, who === 'I' ? '#c3e4f2' : '#ffe2b0', G.D, '600', .7); if (!j) { const T = tape(who === 'I' ? 'IDRIS' : 'PAULINE', fs * .5, { ink: who === 'I' ? '#23527c' : '#8a3a63', S: G.D }); c.drawImage(T.img, tx + nameW - T.tw - 2, Y + lh / 2 - T.th / 2 - 1, T.w, T.h); } c.drawImage(I.img, X - I.pad, Y + lh / 2 - fs * .77, I.w, I.h); }); }
    if (!cur) return; const x1 = tx + nameW + fs * .5, tw = w - (x1 - x), y0 = this.side ? y + 94 * rs : y, hh = this.side ? h - 94 * rs : h; let all = [];
    for (let i = 0; i <= cur.n; i++) { const l = cur.lines[i]; if (!l.rows || l.rw !== tw) { l.rows = this.wrap(l, tw); l.rw = tw; } l.rows.forEach((s, j) => all.push({ s, j, l, i })); }
    const fit = Math.max(2, Math.floor((hh + fs * .2) / lh)); let ex = Math.max(0, all.length - fit); while (ex && all[ex].j && all[ex].i < cur.n) ex++; this.extra = ex; // an older speech is shown whole or not at all
    const tot = Math.min(all.length - Math.min(this.scroll, ex), fit) * lh, oy = this.side ? y0 : y + Math.max(0, (h - tot) / 2); const fade = cur.over ? clamp((2.6 - (G.now - cur.over)) / .5) : 1;
    c.save(); c.beginPath(); c.rect(x, y0 - (this.side ? 0 : 2), w + fs, hh + 4); c.clip();
    all.forEach((r, k) => { const yy = oy + (k - this.scroll) * lh, a = G.now - r.l.at - r.j * .16; if (a <= 0 || yy < y0 - lh) return; const I = sew(r.s, fs, r.l.w === 'I' ? '#c3e4f2' : r.l.w === 'D' ? '#bfe8c4' : '#ffe2b0', G.D, '600', .7), e = clamp(a / .3); c.globalAlpha = fade * (r.i < cur.n ? .78 : 1) * clamp(1 - (this.scroll - k) * 1.2);
      if (r.j === 0 && r.l.w !== 'D') { const T = tape(r.l.w === 'I' ? 'IDRIS' : 'PAULINE', fs * .5, { ink: r.l.w === 'I' ? '#23527c' : '#8a3a63', S: G.D }); c.drawImage(T.img, tx + nameW - T.tw - 2, yy + lh / 2 - T.th / 2 - 1, T.w, T.h); }
      c.save(); c.beginPath(); c.rect(x1 - 4, yy - 4, (I.tw + fs) * e + 4, lh + 12); c.clip(); c.drawImage(I.img, x1 - I.pad, yy + lh / 2 - fs * .77, I.w, I.h); c.restore(); });
    c.restore(); c.globalAlpha = 1;
  },
  // ---- the tune
  note(i) { return this.notes[i] || (this.notes[i] = { on: 0, t: 9, kind: '' }); },
  fill(i, kind = '') { const n = this.note(i); n.on = 1; n.t = 0; n.kind = kind; }, unfill() { for (const n of this.notes) if (n) { n.on = 0; n.t = 9; n.kind = ''; } },
  PITCH: [3, 2, 1, 3, 4, 3, 2, 0, 1, 2, 2, 3],
  tune(c, x, y, w, h, dt) { // 24 little felt notes
    const gap = w / 25.4, r = Math.min(gap * .4, h * .15), st = h * .4;
    for (let i = 0; i < 24; i++) {
      const n = this.note(i), X = x + gap * (i + .7) + (i > 11 ? gap * .9 : 0), Y = y + h * .86 - this.PITCH[i % 12] / 4 * h * .34 - r, doreen = i === 23, pop = n.on && n.t < .35 ? 1 + Math.sin(n.t / .35 * Math.PI) * .75 : 1, ret = this.beckon === i ? 1 + Math.sin(G.now * 5) * .12 : 1; c.save(); c.translate(X, Y); c.scale(pop * ret, pop * ret);
      if (!n.on) { c.setLineDash([r * .62, r * .42]); c.lineWidth = Math.max(1, r * .28); c.strokeStyle = doreen ? '#6fd08d' : 'rgba(214,226,246,.62)'; c.beginPath(); c.arc(0, 0, r * .82, 0, TAU); c.stroke(); c.beginPath(); c.moveTo(r * .82, -r * .2); c.lineTo(r * .82, -st); c.stroke(); }
      else { const col = n.kind === 'sour' ? '#8e8f98' : doreen && n.kind !== 'plain' ? '#3cb166' : '#f7ecd6'; c.beginPath(); c.moveTo(r * .85 + 1, 1); c.lineTo(r * .85 + 1, -st + 1); c.lineWidth = r * .42; c.lineCap = 'round'; c.strokeStyle = 'rgba(8,4,26,.5)'; c.stroke(); c.beginPath(); c.ellipse(1, 1.6, r * 1.1, r * .92, -.35, 0, TAU); c.fillStyle = 'rgba(8,4,26,.5)'; c.fill(); c.beginPath(); c.moveTo(r * .85, 0); c.lineTo(r * .85, -st); c.strokeStyle = col; c.stroke(); c.beginPath(); c.ellipse(0, 0, r * 1.1, r * .92, -.35, 0, TAU); c.fillStyle = col; c.fill(); c.lineWidth = r * .2; c.strokeStyle = dark(col, .3); c.beginPath(); c.arc(-r * .1, 0, r * .5, .4, 2.4); c.stroke(); }
      c.restore();
    }
  },
  ctl(which) { if (which === 'carry') return this.carry; const m = this.mouse, w = this.words; return w ? w[m ? 'mouse' : 'touch'][which] : { drag: m ? 'MOVE: RUN' : 'DRAG: RUN', let: m ? 'STOP: LIE DOWN' : 'LET GO: LIE DOWN', tap: m ? 'CLICK: BARK' : 'TAP: BARK' }[which]; },
  controls(c, x, y, w, h, dt, stack) {
    const ks = this.carry ? ['tap', 'carry'] : ['drag', 'let', 'tap'], bg = '#f3ecdc'; let sz = h * .44, T; const mkT = () => ks.map(k => tape(this.ctl(k), sz, { ink: '#23305a', bg, S: G.D })); T = mkT(); const gap = sz * .9;
    { const tot = stack ? Math.max(...T.map(t => t.tw)) : T.reduce((a, t) => a + t.tw, 0) + gap * 2; if (tot > w) { sz *= w / tot; T = mkT(); } }
    const on = ks.map(k => this.off[k] || k === 'carry' ? 1 : ease.io(clamp(this.shown[k] * 1.6))), tot = stack ? 0 : T.reduce((a, t, i) => a + (t.tw + gap) * on[i], -gap * Math.max(...on)); let X = stack ? x : x + (w - tot) / 2;
    ks.forEach((k, i) => {
      const t = T[i], s = k === 'carry' ? 1 : this.shown[k], Y = stack ? y + i * (t.th + sz * .5) : y + (h - t.th) / 2, cx = X + t.tw / 2, cy = Y + t.th / 2;
      if (k === 'carry') this.cb = { x: cx, y: stack ? cy + 24 - t.th / 2 - sz * .25 : cy, w: t.tw / 2 + 12, h: Math.max(24, t.th / 2 + 10) }; // where to press it
      if (s > 0) { const L = this.lit[k] > 0 ? 1 : 0, fall = this.off[k] ? this.off[k] - .0 : 0; if (fall > 1.2) { if (!stack) X += (t.tw + gap) * on[i]; return; } c.save(); c.translate(cx, cy + fall * fall * 260); c.rotate((this.jig[k] > 0 ? Math.sin(this.jig[k] * 34) * .07 : 0) + fall * (i ? -.8 : .9) + (i - 1) * .004); const z = ease.back(k === 'carry' || s >= 1 ? s : clamp((s - .42) / .58)) * (1 + L * (.06 + Math.sin(G.now * 6) * .03)); c.scale(z, z); c.globalAlpha = clamp(1.2 - fall) * (L || this.used === k ? 1 : .86);
        if (L) { const m = 3.6 + Math.sin(G.now * 5.2) * 1.1; c.fillStyle = 'rgba(8,4,26,.4)'; c.fillRect(-t.tw / 2 - m + 1.5, -t.th / 2 - m + 2.5, t.tw + m * 2, t.th + m * 2); c.fillStyle = '#ffcf4d'; c.fillRect(-t.tw / 2 - m, -t.th / 2 - m, t.tw + m * 2, t.th + m * 2); } const q = k === 'carry' ? 0 : ease.io(this.rest[k]); if (q < 1) c.drawImage(t.img, -t.tw / 2 - 2, -t.th / 2 - 2, t.w, t.h); if (q > 0) { const a = c.globalAlpha, I = tape(this.ctl(k), sz, { ink: '#e4e9f7', bg: '#5a6a98', S: G.D }); c.globalAlpha = a * q; c.drawImage(I.img, -t.tw / 2 - 2, -t.th / 2 - 2, t.w, t.h); c.globalAlpha = a; } c.strokeStyle = q > .5 ? '#aebbe0' : '#23305a'; c.lineWidth = 1.4; for (const s2 of [-1, 1]) { c.beginPath(); c.moveTo(s2 * (t.tw / 2 - sz * .28), -t.th * .28); c.lineTo(s2 * (t.tw / 2 - sz * .28), t.th * .28); c.setLineDash([3, 2.4]); c.stroke(); } c.restore(); }
      if (!stack) X += (t.tw + gap) * on[i];
    });
  },
  tagAt(c, x, y, sz, label, ink = '#8a1f2a') { const f = this.flip, back = f > .5, t = tape(back ? 'ACTUAL 24' : label, sz, { ink: back ? '#1f6b3c' : ink, S: G.D }), w0 = tape(label, sz, { ink, S: G.D }).tw, k = f > 0 && f < 1 ? Math.abs(Math.cos(Math.PI * f)) : 1, z = f > 0 && f < 1 ? 1 + Math.sin(Math.PI * f) * .25 : 1; c.save(); c.translate(x + w0 / 2, y); if (this.wob) { const w = this.wob * this.wob, s = 1 + .16 * w; c.rotate(Math.sin(this.wob * 24) * .1 * w); c.scale(s, s); } c.scale(z, z * k); c.drawImage(t.img, -t.tw / 2, -t.th / 2 - 2, t.w, t.h); c.restore(); return w0; },
  muteBtn(c) { const r = clamp(this.fs * .72, 13, 18), x = this.side ? this.side - r - 12 : this.W - r - 12, y = r + 10; this.mb = { x, y, r: r + 12 }; const p = part('snd' + (Sound.muted ? 0 : 1), [-18, -18, 20, 20], F => { F.piece(oval(0, 0, 15, 15), '#6c7fa8', { inset: 2.6, sw: 1.2, stitch: '#c3d2f0', dash: [3, 3] }); const q = F.c; q.fillStyle = '#f3ecdc'; q.beginPath(); q.moveTo(-8, -3); q.lineTo(-4, -3); q.lineTo(1, -7); q.lineTo(1, 7); q.lineTo(-4, 3); q.lineTo(-8, 3); q.closePath(); q.fill(); q.strokeStyle = '#f3ecdc'; q.lineWidth = 1.8; q.lineCap = 'round'; if (Sound.muted) { q.beginPath(); q.moveTo(4, -3); q.lineTo(9, 3); q.moveTo(9, -3); q.lineTo(4, 3); q.stroke(); } else for (const a of [4, 8]) { q.beginPath(); q.arc(1, 0, a, -.8, .8); q.stroke(); } }, 3); c.save(); c.translate(x, y); c.scale(r / 15, r / 15); c.globalAlpha = .85; put(c, p); c.restore(); if (this.hint > 0 && !Sound.muted) { const T = tape('SOUND: BETTER ON', this.fs * .46, { ink: '#23305a', S: G.D }); c.save(); c.globalAlpha = this.hint; c.drawImage(T.img, x - r - 8 - T.tw, y - T.th / 2 - 2, T.w, T.h); c.restore(); } },
  draw(c, dt) {
    if (this.gone >= 1) return; const { W, H, fs } = this, g = ease.io(this.gone), tag = 'REPORTED 24'; c.save();
    if (this.side) {
      const w = this.side; c.translate(-w * g, 0); this.band(c, 0, 0, w, H, 'r'); const pad = 12; this.speech(c, pad, pad, w - pad * 2 - 8, H * .5); this.tune(c, pad - 4, H * .54, w - pad * 2, H * .13, dt); if (this.tag) this.tagAt(c, pad, H * .725, fs * .66, this.tagText || tag, this.tagInk); this.controls(c, pad, H * .775, w - pad * 2, fs * 1.62, dt, true);
    } else {
      const u = Math.max(g, ease.io(this.up)); if (u < 1) { c.save(); c.translate(0, -this.top * u); this.band(c, 0, 0, W, this.top, 'b'); const pw = Math.min(W, 1120), px = (W - pw) / 2 + fs * .6; this.speech(c, px, fs * .36, pw - fs * 1.2 - fs * 2.35, this.top - fs * .98); c.restore(); }
      c.translate(0, this.bot * g); this.band(c, 0, H - this.bot, W, this.bot, 't'); const y = H - this.bot, tg = tape(this.tagText || tag, fs * .62, { ink: this.tagInk || '#8a1f2a', S: G.D });
      if (this.wide) { const w = Math.min(W - 40, 1180), x = (W - w) / 2, nw = w * .4; this.tune(c, x, y + fs * .3, nw, this.bot - fs * .5, dt); if (this.tag) this.tagAt(c, x + nw + fs * .6, y + this.bot * .54, fs * .62, this.tagText || tag, this.tagInk); const cx = x + nw + fs * .6 + tg.tw + fs, mid = G.st === 'title' && !this.carry; this.controls(c, mid ? (W - x - w + cx) / 2 : cx, y + fs * .3, x + w - cx, this.bot - fs * .3, dt); } // on the title there is one thing to do, so it goes in the middle
      else { const w = Math.min(W - fs, 720), x = (W - w) / 2; this.tune(c, x, y + fs * .32, w - tg.tw - fs * .3, fs * 2.1, dt); if (this.tag) this.tagAt(c, x + w - tg.tw, y + fs * 1.56, fs * .62, this.tagText || tag, this.tagInk); this.controls(c, x, y + fs * 2.45, w, fs * 1.9, dt); }
    }
    c.restore(); if (g < .01) this.muteBtn(c);
  },
};
