/* Linebreaker — canvas renderer. Two inks on paper: Blue is yours, Red is theirs, overlap prints dark. */
(function (g) {
  'use strict';
  const LB = g.LB;
  const { TYPES, clamp, angDiff, lerp } = LB;
  const C = (LB.COL = { paper: '#E7E9DF', paper2: '#D6DACB', blue: '#2B50C8', red: '#F04E37', teal: '#1E9E7A', yellow: '#F6C445', ink: '#2A1B3D' });
  const SIDE = [C.blue, C.red];
  const TAU = Math.PI * 2;
  const DISPLAY = '"Bowlby One","Arial Black",Impact,sans-serif';
  const MONO = '"DM Mono",ui-monospace,Menlo,monospace';

  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  // regiment marks, centred on the origin; s is roughly half the mark's height
  function glyph(c, type, s, col) {
    c.strokeStyle = col;
    c.fillStyle = col;
    c.lineWidth = s * 0.36;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    if (type === 'blades') {
      c.moveTo(-s * 0.8, -s * 0.8); c.lineTo(s * 0.8, s * 0.8);
      c.moveTo(s * 0.8, -s * 0.8); c.lineTo(-s * 0.8, s * 0.8);
      c.stroke();
    } else if (type === 'pikes') {
      for (let i = -1; i <= 1; i++) { c.moveTo(i * s * 0.72, -s * 0.9); c.lineTo(i * s * 0.72, s * 0.9); }
      c.stroke();
    } else if (type === 'bows') {
      c.arc(-s * 0.55, 0, s * 1.0, -1.05, 1.05);
      c.stroke();
      c.beginPath();
      c.moveTo(-s * 0.95, 0); c.lineTo(s * 1.0, 0);
      c.moveTo(s * 0.55, -s * 0.4); c.lineTo(s * 1.0, 0); c.lineTo(s * 0.55, s * 0.4);
      c.stroke();
    } else if (type === 'horse') {
      c.lineWidth = s * 0.46;
      c.moveTo(-s * 0.75, s * 0.85); c.lineTo(s * 0.75, -s * 0.85);
      c.stroke();
    } else if (type === 'guards') {
      c.rect(-s * 0.72, -s * 0.72, s * 1.44, s * 1.44);
      c.stroke();
    } else if (type === 'cannon') {
      c.arc(0, 0, s * 0.66, 0, TAU);
      c.fill();
    } else if (type === 'raiders') {
      c.moveTo(-s * 0.85, -s * 0.75); c.lineTo(-s * 0.15, 0); c.lineTo(-s * 0.85, s * 0.75);
      c.moveTo(0, -s * 0.75); c.lineTo(s * 0.7, 0); c.lineTo(0, s * 0.75);
      c.stroke();
    }
  }
  LB.glyph = glyph;

  // a block at the origin, facing +x
  function blockShape(c, T) {
    const w = T.w, h = T.h;
    rr(c, -h / 2, -w / 2, h, w, 4.5);
    c.moveTo(h / 2 - 1, -13);
    c.lineTo(h / 2 + 9, 0);
    c.lineTo(h / 2 - 1, 13);
    c.closePath();
  }

  // small picture of a regiment for menus
  const iconCache = {};
  LB.iconURL = function (type, side) {
    const key = type + side;
    if (iconCache[key]) return iconCache[key];
    const T = TYPES[type];
    const cv = document.createElement('canvas');
    cv.width = 144; cv.height = 96;
    const c = cv.getContext('2d');
    c.translate(72, 52);
    c.scale(2, 2);
    c.save();
    c.rotate(-Math.PI / 2);
    c.fillStyle = SIDE[side];
    blockShape(c, T);
    c.fill();
    c.restore();
    glyph(c, type, 8, C.paper);
    return (iconCache[key] = cv.toDataURL());
  };

  LB.Renderer = function (canvas) {
    const ctx = canvas.getContext('2d');
    const R = { cw: 300, ch: 300, dpr: 1, s: 1, ox: 0, oy: 0, shake: 0, time: 0, parts: [], stamps: [], quality: 1 };
    let terrain = null, terrainKey = '', curB = null, decals = [];

    R.resize = function (cw, ch) {
      const dpr = Math.min(g.devicePixelRatio || 1, 2);
      R.cw = Math.max(50, cw); R.ch = Math.max(50, ch); R.dpr = dpr;
      canvas.width = Math.round(R.cw * dpr);
      canvas.height = Math.round(R.ch * dpr);
      if (curB) fit(curB);
    };
    R.pad = { t: 0, l: 0 };
    function fit(b) {
      const aw = Math.max(40, R.cw - R.pad.l), ah = Math.max(40, R.ch - R.pad.t);
      R.s = Math.min(aw / b.W, ah / b.H);
      R.ox = R.pad.l + (aw - b.W * R.s) / 2;
      R.oy = R.pad.t + (ah - b.H * R.s) / 2;
    }
    R.refit = function () { if (curB) fit(curB); };
    R.toWorld = (px, py) => ({ x: (px - R.ox) / R.s, y: (py - R.oy) / R.s });
    R.toScreen = (x, y) => ({ x: x * R.s + R.ox, y: y * R.s + R.oy });

    R.setBattle = function (b, label) {
      curB = b;
      R.label = label || '';
      R.parts.length = 0;
      R.stamps.length = 0;
      decals = [];
      terrainKey = '';
      if (b) fit(b);
    };

    // ---------- terrain, printed once per battle ----------
    function blob(c, h, k, i) {
      const n = 44, ph = h.x * 0.013 + h.y * 0.007 + i;
      for (let j = 0; j <= n; j++) {
        const a = (j / n) * TAU;
        const r = h.r * k * (1 + 0.05 * Math.sin(3 * a + ph) + 0.035 * Math.sin(5 * a + ph * 1.7));
        const x = h.x + Math.cos(a) * r, y = h.y + Math.sin(a) * r;
        if (j === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.closePath();
    }
    function union(c, list, k) {
      c.beginPath();
      list.forEach((h, i) => blob(c, h, k, i));
    }
    function buildTerrain(b) {
      const sc = R.s * R.dpr;
      const tw = Math.max(2, Math.ceil(b.W * sc)), th = Math.max(2, Math.ceil(b.H * sc));
      const tc = document.createElement('canvas');
      tc.width = tw; tc.height = th;
      const t = tc.getContext('2d');
      t.scale(sc, sc);
      const W = b.W, H = b.H, T = b.terrain;
      const rnd = LB.makeRng({ s: 9001 });
      t.fillStyle = C.paper;
      t.fillRect(0, 0, W, H);
      // paper grain
      const specks = Math.floor((W * H) / 230);
      for (let i = 0; i < specks; i++) {
        t.fillStyle = rnd.f() < 0.55 ? 'rgba(42,27,61,0.055)' : 'rgba(255,255,255,0.5)';
        const z = 0.8 + rnd.f() * 1.3;
        t.fillRect(rnd.f() * W, rnd.f() * H, z, z);
      }
      // survey grid
      t.strokeStyle = 'rgba(43,80,200,0.11)';
      t.lineWidth = 1 / R.s;
      t.beginPath();
      for (let x = 100; x < W; x += 100) { t.moveTo(x, 0); t.lineTo(x, H); }
      for (let y = 100; y < H; y += 100) { t.moveTo(0, y); t.lineTo(W, y); }
      t.stroke();
      t.fillStyle = 'rgba(42,27,61,0.34)';
      t.font = '500 10px ' + MONO;
      t.textAlign = 'center';
      t.textBaseline = 'middle';
      for (let x = 50, i = 0; x < W; x += 100, i++) t.fillText(String.fromCharCode(65 + i), x, 9);
      for (let y = 50, i = 1; y < H; y += 100, i++) t.fillText(String(i), 8, y);

      const tmp = document.createElement('canvas');
      tmp.width = tw; tmp.height = th;
      const m = tmp.getContext('2d');
      const rim = (list, k, lw, col, alpha) => {
        m.setTransform(1, 0, 0, 1, 0, 0);
        m.clearRect(0, 0, tw, th);
        m.setTransform(sc, 0, 0, sc, 0, 0);
        m.globalCompositeOperation = 'source-over';
        m.fillStyle = col;
        union(m, list, k);
        m.fill();
        m.globalCompositeOperation = 'destination-out';
        m.beginPath();
        list.forEach((h, i) => blob(m, { x: h.x, y: h.y, r: Math.max(1, h.r * k - lw) }, 1, i));
        m.fill();
        t.save();
        t.setTransform(1, 0, 0, 1, 0, 0);
        t.globalAlpha = alpha;
        t.globalCompositeOperation = 'multiply';
        t.drawImage(tmp, 0, 0);
        t.restore();
      };
      const groups = (list) => {
        const o = {};
        list.forEach((h) => (o[h.g] = o[h.g] || []).push(h));
        return Object.keys(o).map((k) => o[k]);
      };
      // hills: yellow ink, darker toward the top, contour rims
      for (const grp of groups(T.hills)) {
        t.save();
        t.globalCompositeOperation = 'multiply';
        t.fillStyle = C.yellow;
        [[1, 0.36], [0.74, 0.3], [0.5, 0.3]].forEach(([k, a]) => { t.globalAlpha = a; union(t, grp, k); t.fill(); });
        // halftone on the upper slopes
        union(t, grp, 0.74);
        t.clip();
        t.globalAlpha = 0.55;
        t.fillStyle = '#E2A021';
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        grp.forEach((h) => { x0 = Math.min(x0, h.x - h.r); x1 = Math.max(x1, h.x + h.r); y0 = Math.min(y0, h.y - h.r); y1 = Math.max(y1, h.y + h.r); });
        for (let y = y0, row = 0; y < y1; y += 7, row++) for (let x = x0 + (row % 2) * 4; x < x1; x += 8) {
          t.beginPath(); t.arc(x, y, 1.25, 0, TAU); t.fill();
        }
        t.restore();
        [1, 0.74, 0.5, 0.27].forEach((k, i) => rim(grp, k, 1.3, C.ink, i === 0 ? 0.5 : 0.28));
      }
      // river
      if (T.river) {
        const rv = T.river;
        const path = (off) => {
          t.beginPath();
          for (let x = -10; x <= W + 10; x += 8) { const y = LB.riverY(rv, x) + off; if (x === -10) t.moveTo(x, y); else t.lineTo(x, y); }
        };
        t.save();
        t.globalCompositeOperation = 'multiply';
        t.strokeStyle = C.blue;
        t.globalAlpha = 0.26;
        t.lineWidth = rv.hw * 2;
        path(0); t.stroke();
        t.globalAlpha = 0.6;
        t.lineWidth = 1.5;
        path(-rv.hw); t.stroke();
        path(rv.hw); t.stroke();
        t.globalAlpha = 0.45;
        t.lineWidth = 1.2;
        t.beginPath();
        for (let x = 12; x < W; x += 30) {
          const y = LB.riverY(rv, x) + ((x / 30) % 2 ? -6 : 6);
          t.moveTo(x - 6, y); t.quadraticCurveTo(x - 3, y - 3, x, y); t.quadraticCurveTo(x + 3, y + 3, x + 6, y);
        }
        t.stroke();
        t.restore();
        for (const f of rv.fords) {
          t.save();
          t.beginPath();
          t.rect(f[0], 0, f[1] - f[0], H);
          t.clip();
          t.strokeStyle = C.paper;
          t.globalAlpha = 0.8;
          t.lineWidth = rv.hw * 2 - 3;
          path(0); t.stroke();
          t.globalAlpha = 0.5;
          t.fillStyle = C.ink;
          for (let x = f[0] + 7; x < f[1]; x += 11) for (let k = -1; k <= 1; k++) {
            t.beginPath(); t.arc(x + (k ? 4 : 0), LB.riverY(rv, x) + k * 11, 1.9, 0, TAU); t.fill();
          }
          t.restore();
          t.fillStyle = 'rgba(42,27,61,0.55)';
          t.font = '500 9px ' + MONO;
          t.fillText('FORD', (f[0] + f[1]) / 2, LB.riverY(rv, (f[0] + f[1]) / 2) - rv.hw - 8);
        }
      }
      // forests: teal ink with stamped trees
      for (const grp of groups(T.forests)) {
        t.save();
        t.globalCompositeOperation = 'multiply';
        t.fillStyle = C.teal;
        t.globalAlpha = 0.42;
        union(t, grp, 1);
        t.fill();
        t.globalAlpha = 0.6;
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        grp.forEach((h) => { x0 = Math.min(x0, h.x - h.r); x1 = Math.max(x1, h.x + h.r); y0 = Math.min(y0, h.y - h.r); y1 = Math.max(y1, h.y + h.r); });
        for (let y = y0; y < y1; y += 17) for (let x = x0; x < x1; x += 17) {
          const px = x + rnd.range(-5, 5), py = y + rnd.range(-5, 5);
          if (!grp.some((h) => Math.hypot(px - h.x, py - h.y) < h.r * 0.9)) continue;
          t.beginPath(); t.arc(px, py, rnd.range(4.2, 6.2), 0, TAU); t.fill();
        }
        t.restore();
        rim(grp, 1, 1.6, C.teal, 0.9);
      }
      // printer's marks
      t.strokeStyle = 'rgba(42,27,61,0.4)';
      t.lineWidth = 1;
      [[16, H - 16], [W - 16, H - 16], [W - 16, 16]].forEach(([x, y]) => {
        t.beginPath(); t.arc(x, y, 5, 0, TAU);
        t.moveTo(x - 9, y); t.lineTo(x + 9, y); t.moveTo(x, y - 9); t.lineTo(x, y + 9);
        t.stroke();
      });
      [C.blue, C.red, C.yellow, C.teal].forEach((col, i) => { t.fillStyle = col; t.globalAlpha = 0.85; t.fillRect(W - 76 + i * 11, 22, 9, 9); });
      t.globalAlpha = 1;
      t.fillStyle = 'rgba(42,27,61,0.5)';
      t.font = '500 9px ' + MONO;
      t.textAlign = 'left';
      t.fillText(R.label, 32, H - 15);
      t.strokeStyle = 'rgba(42,27,61,0.5)';
      t.beginPath();
      const bx = W - 140;
      t.moveTo(bx, H - 13); t.lineTo(bx + 100, H - 13);
      t.moveTo(bx, H - 17); t.lineTo(bx, H - 9); t.moveTo(bx + 50, H - 15); t.lineTo(bx + 50, H - 11); t.moveTo(bx + 100, H - 17); t.lineTo(bx + 100, H - 9);
      t.stroke();
      t.textAlign = 'center';
      t.fillText('100 PACES', bx + 50, H - 23);
      t.strokeStyle = C.ink;
      t.lineWidth = 2 / R.s;
      t.strokeRect(1 / R.s, 1 / R.s, W - 2 / R.s, H - 2 / R.s);
      // casualties already marked on this sheet
      for (const d of decals) stampDecal(t, d);
      terrain = tc;
    }
    function stampDecal(t, d) {
      t.save();
      t.globalCompositeOperation = 'multiply';
      t.globalAlpha = 0.3;
      t.strokeStyle = SIDE[d.side];
      t.lineWidth = 3.5;
      t.lineCap = 'round';
      t.translate(d.x, d.y);
      t.rotate(d.r);
      t.beginPath();
      t.moveTo(-11, -11); t.lineTo(11, 11); t.moveTo(11, -11); t.lineTo(-11, 11);
      t.stroke();
      t.restore();
    }
    function addDecal(d) {
      decals.push(d);
      if (terrain) {
        const t = terrain.getContext('2d');
        stampDecal(t, d);
      }
    }

    // ---------- effects ----------
    function part(x, y, vx, vy, life, size, col, kind) {
      if (R.parts.length > 420) return;
      R.parts.push({ x, y, vx, vy, life, max: life, size, col, kind: kind || 0 });
    }
    function burst(x, y, n, sp, col, size) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, v = sp * (0.3 + Math.random() * 0.7);
        part(x, y, Math.cos(a) * v, Math.sin(a) * v, 0.35 + Math.random() * 0.4, size * (0.6 + Math.random() * 0.8), col, 0);
      }
    }
    function ring(x, y, r, col, life) { part(x, y, r, 0, life || 0.5, 3, col, 1); }
    R.stamp = function (text, x, y, col, size, dur) {
      if (R.stamps.length > 14) R.stamps.shift();
      // stack stamps that would land on top of a fresh one, so a busy melee stays readable
      let sy = y - 26;
      for (let k = 0; k < 4; k++) {
        if (!R.stamps.some((o) => o.t < o.dur * 0.7 && Math.abs(o.x - x) < 110 && Math.abs(o.y - sy) < 20)) break;
        sy -= 22;
      }
      R.stamps.push({ text, x, y: sy, col, size: size || 17, t: 0, dur: dur || 1.3, rot: (Math.random() - 0.5) * 0.22 });
    };
    R.fx = function (e, b) {
      const mine = SIDE[e.side], foe = SIDE[1 - e.side];
      switch (e.k) {
        case 'charge':
          R.stamp(e.arc === 2 ? 'REAR CHARGE!' : e.arc === 1 ? 'FLANK CHARGE!' : 'CHARGE!', e.x, e.y, mine, e.arc ? 19 : 15);
          burst(e.x, e.y, e.arc ? 16 : 9, 110, C.ink, 3.2);
          ring(e.x, e.y, 46, mine, 0.4);
          R.shake = Math.max(R.shake, e.big ? (e.arc ? 7 : 4) : 2.5);
          break;
        case 'impaled':
          R.stamp('SPITTED!', e.x, e.y, mine, 18);
          burst(e.x, e.y, 14, 100, C.ink, 3);
          R.shake = Math.max(R.shake, 5);
          break;
        case 'flanked':
          R.stamp(e.arc === 2 ? 'HIT IN THE REAR' : 'FLANKED', e.x, e.y, mine, 14);
          break;
        case 'rout':
          R.stamp('ROUT!', e.x, e.y, foe, 20, 1.5);
          ring(e.x, e.y, 60, foe, 0.6);
          R.shake = Math.max(R.shake, 3);
          break;
        case 'destroyed':
          R.stamp('WIPED OUT', e.x, e.y, foe, 17, 1.5);
          burst(e.x, e.y, 22, 130, mine, 4);
          addDecal({ x: e.x, y: e.y, side: e.side, r: Math.random() * 1.5 });
          R.shake = Math.max(R.shake, 5);
          break;
        case 'promoted':
          if (e.side === 0) R.stamp('+RANK', e.x, e.y, C.ink, 12, 1.1);
          break;
        case 'steadied': R.stamp('HOLDS!', e.x, e.y, mine, 16); break;
        case 'rallied': R.stamp('RALLIED', e.x, e.y, mine, 16); ring(e.x, e.y, 50, mine, 0.5); break;
        case 'blast':
          ring(e.x, e.y, e.r, C.ink, 0.45);
          burst(e.x, e.y, 18, 150, C.ink, 3.4);
          R.shake = Math.max(R.shake, 6);
          break;
        case 'boom': burst(e.x, e.y, 7, 60, 'rgba(42,27,61,0.5)', 4); break;
        case 'thud': burst(e.x, e.y, 3, 45, C.ink, 2); break;
        case 'cast':
          if (e.a === 'barrage' && e.side === 1) R.stamp('INCOMING!', e.x, e.y - e.r + 20, C.red, 15, 1.2);
          break;
        case 'zone':
          if (e.a === 'barrage') {
            for (let i = 0; i < 26; i++) {
              const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * e.r;
              part(e.x + Math.cos(a) * d, e.y + Math.sin(a) * d, 0, 0, 0.5 + Math.random() * 0.3, 7, C.ink, 2);
            }
            ring(e.x, e.y, e.r, mine, 0.5);
            R.shake = Math.max(R.shake, 5);
          } else if (e.a !== 'smoke') {
            ring(e.x, e.y, e.r, C.yellow, 0.7);
            ring(e.x, e.y, e.r * 0.6, mine, 0.5);
            R.stamp(LB.ABIL[e.a].name.toUpperCase() + '!', e.x, e.y, mine, 17);
          }
          break;
      }
    };

    // ---------- frame ----------
    function arrowHead(c, x, y, a, sz) {
      c.beginPath();
      c.moveTo(x + Math.cos(a) * sz, y + Math.sin(a) * sz);
      c.lineTo(x + Math.cos(a + 2.5) * sz, y + Math.sin(a + 2.5) * sz);
      c.lineTo(x + Math.cos(a - 2.5) * sz, y + Math.sin(a - 2.5) * sz);
      c.closePath();
      c.fill();
    }
    function polyline(c, pts) {
      c.beginPath();
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    }
    function drawPath(c, pts, col, alpha, lw, dash, head) {
      if (pts.length < 2) return;
      c.save();
      c.globalCompositeOperation = 'multiply';
      c.globalAlpha = alpha;
      c.strokeStyle = col;
      c.fillStyle = col;
      c.lineWidth = lw;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      if (dash) c.setLineDash(dash);
      // stop the line short of the head
      const n = pts.length;
      const a = Math.atan2(pts[n - 1][1] - pts[n - 2][1], pts[n - 1][0] - pts[n - 2][0]);
      polyline(c, pts);
      c.stroke();
      c.setLineDash([]);
      if (head) arrowHead(c, pts[n - 1][0], pts[n - 1][1], a, head);
      c.restore();
    }

    R.draw = function (b, alpha, ui, dtReal) {
      const c = ctx;
      R.time += dtReal;
      if (b !== curB) R.setBattle(b, R.label);
      c.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 1;
      c.fillStyle = C.paper2;
      c.fillRect(0, 0, R.cw, R.ch);
      if (!b) return;
      const key = b.W + 'x' + b.H + '@' + R.s.toFixed(4) + '/' + R.dpr + ':' + (b.terrain.seedKey || '');
      if (key !== terrainKey || !terrain) { buildTerrain(b); terrainKey = key; }
      let sx = 0, sy = 0;
      if (R.shake > 0.2) {
        sx = (Math.random() - 0.5) * R.shake;
        sy = (Math.random() - 0.5) * R.shake;
        R.shake *= Math.pow(0.0015, dtReal);
      } else R.shake = 0;
      const k = R.s * R.dpr;
      c.setTransform(k, 0, 0, k, (R.ox + sx) * R.dpr, (R.oy + sy) * R.dpr);
      c.drawImage(terrain, 0, 0, b.W, b.H);
      c.save();
      c.beginPath();
      c.rect(0, 0, b.W, b.H);
      c.clip();
      const px = 1 / R.s; // one CSS pixel in field units
      const T = R.time;

      // zones
      for (const z of b.zones) {
        const col = z.k === 'barrage' ? SIDE[z.side] : C.ink;
        if (z.k === 'barrage' && !z.fired) {
          const p = clamp(z.t / z.delay, 0, 1);
          c.save();
          c.globalCompositeOperation = 'multiply';
          c.fillStyle = col;
          c.strokeStyle = col;
          c.globalAlpha = 0.12 + 0.1 * Math.sin(T * 18);
          c.beginPath(); c.arc(z.x, z.y, z.r, 0, TAU); c.fill();
          c.globalAlpha = 0.85;
          c.lineWidth = 2.5;
          c.setLineDash([9, 6]);
          c.lineDashOffset = -T * 40;
          c.beginPath(); c.arc(z.x, z.y, z.r, 0, TAU); c.stroke();
          c.setLineDash([]);
          c.lineWidth = 3;
          c.beginPath(); c.arc(z.x, z.y, Math.max(2, z.r * (1 - p)), 0, TAU); c.stroke();
          c.restore();
        } else if (z.k === 'smoke') {
          const life = z.fired ? clamp(Math.min((z.t - z.delay) / 0.5, (z.delay + z.dur - z.t) / 1.2), 0, 1) : 0.25;
          c.save();
          c.globalAlpha = 0.26 * life;
          c.fillStyle = '#6F6C78';
          for (let i = 0; i < 13; i++) {
            const a = i * 2.4 + Math.sin(T * 0.4 + i) * 0.3, d = (i % 4) * z.r * 0.22 + 6;
            c.beginPath(); c.arc(z.x + Math.cos(a) * d, z.y + Math.sin(a) * d, z.r * (0.34 + (i % 3) * 0.08), 0, TAU); c.fill();
          }
          c.globalAlpha = 0.6 * life;
          c.strokeStyle = C.ink;
          c.lineWidth = 1.5;
          c.setLineDash([3, 6]);
          c.beginPath(); c.arc(z.x, z.y, z.r, 0, TAU); c.stroke();
          c.restore();
        }
      }

      const units = b.units;
      const pos = (u) => {
        const o = pos.o;
        o.x = lerp(u.px, u.x, alpha);
        o.y = lerp(u.py, u.y, alpha);
        o.f = u.pf + angDiff(u.pf, u.f) * alpha;
        return o;
      };
      pos.o = { x: 0, y: 0, f: 0 };

      // standing orders (yours only)
      if (ui) {
        for (const u of units) {
          if (u.side !== 0 || !u.alive || u.gone || u.routing || !u.order || u.order.auto) continue;
          if (ui.busy && ui.busy[u.id]) continue;
          const o = u.order;
          if (o.k === 'attack' && u.contacts.indexOf(o.tid) >= 0) continue;
          const p = pos(u);
          const pts = [[p.x, p.y]];
          for (let i = o.i; i < o.path.length; i++) pts.push(o.path[i]);
          let tgt = null;
          if (o.k === 'attack') {
            tgt = LB.unitById(b, o.tid);
            if (tgt) {
              const d = Math.hypot(tgt.x - pts[pts.length - 1][0], tgt.y - pts[pts.length - 1][1]) || 1;
              const back = Math.min(26, d * 0.5);
              pts.push([tgt.x - ((tgt.x - pts[pts.length - 1][0]) / d) * back, tgt.y - ((tgt.y - pts[pts.length - 1][1]) / d) * back]);
            }
          }
          if (pts.length >= 2 && Math.hypot(pts[pts.length - 1][0] - p.x, pts[pts.length - 1][1] - p.y) > 22) {
            drawPath(c, pts, C.blue, 0.5, 4.2, [11, 8], 12);
          }
          if (tgt) {
            c.save();
            c.globalCompositeOperation = 'multiply';
            c.strokeStyle = C.blue;
            c.globalAlpha = 0.75;
            c.lineWidth = 2.5;
            c.setLineDash([7, 5]);
            c.lineDashOffset = T * 22;
            c.beginPath(); c.arc(tgt.x, tgt.y, 40, 0, TAU); c.stroke();
            c.restore();
          }
        }
      }

      // regiments: knock the terrain out under each block, then print the ink, then marks, then bars
      const order = units.filter((u) => u.alive && !u.gone).sort((a, d) => a.y - d.y);
      const dp = [];
      for (const u of order) {
        const p = pos(u);
        let x = p.x, y = p.y;
        if (u.inMelee && !u.routing) { x += Math.sin(T * 31 + u.id * 3.1) * 1.1; y += Math.cos(T * 27 + u.id * 1.7) * 1.1; }
        else if (!u.routing && u.morale < 30) x += Math.sin(T * 40 + u.id) * 0.9;
        dp.push(x, y, p.f);
      }
      for (let i = 0; i < order.length; i++) {
        const u = order[i];
        if (u.routing) continue;
        c.save();
        c.translate(dp[i * 3], dp[i * 3 + 1]);
        c.rotate(dp[i * 3 + 2]);
        c.fillStyle = C.paper;
        blockShape(c, TYPES[u.type]);
        c.fill();
        c.restore();
      }
      for (let i = 0; i < order.length; i++) {
        const u = order[i], Tt = TYPES[u.type], col = SIDE[u.side];
        c.save();
        c.translate(dp[i * 3], dp[i * 3 + 1]);
        c.rotate(dp[i * 3 + 2]);
        c.globalCompositeOperation = 'multiply';
        if (u.routing) {
          c.globalAlpha = 0.75;
          c.strokeStyle = col;
          c.lineWidth = 2.4;
          c.setLineDash([5, 4]);
          blockShape(c, Tt);
          c.stroke();
        } else {
          c.globalAlpha = 0.95;
          c.fillStyle = col;
          blockShape(c, Tt);
          c.fill();
          if (u.flash > 0) { c.globalAlpha = clamp(u.flash * 3.2, 0, 0.8); c.fillStyle = C.ink; c.fill(); }
          if (u.brace > 0) { c.globalAlpha = 0.9; c.strokeStyle = C.ink; c.lineWidth = 3.2; c.stroke(); }
          if (u.surge > 0) { c.globalAlpha = 0.95; c.strokeStyle = C.yellow; c.lineWidth = 3.2; c.globalCompositeOperation = 'source-over'; c.stroke(); }
        }
        c.restore();
      }
      for (let i = 0; i < order.length; i++) {
        const u = order[i], Tt = TYPES[u.type], col = SIDE[u.side];
        const x = dp[i * 3], y = dp[i * 3 + 1], f = dp[i * 3 + 2];
        c.save();
        c.translate(x, y);
        if (u.routing) {
          c.strokeStyle = C.ink; c.lineWidth = 1.6; c.fillStyle = C.paper;
          c.beginPath(); c.moveTo(0, 8); c.lineTo(0, -13); c.stroke();
          c.beginPath(); c.rect(0, -13, 12, 8); c.fill(); c.stroke();
        } else {
          glyph(c, u.type, Math.min(Tt.h, 30) * 0.3, C.paper);
          if (u.morale < 30) {
            c.fillStyle = C.ink;
            c.font = '16px ' + DISPLAY;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText('!', 0, (u.side === 0 ? -1 : 1) * ((Math.abs(Math.sin(f)) * Tt.h + Math.abs(Math.cos(f)) * Tt.w) * 0.5 + 14) + Math.sin(T * 12) * 2);
          }
        }
        c.restore();
        if (u.inMelee && !u.routing && Math.random() < 9 * dtReal) {
          const e = LB.unitById(b, u.primary);
          if (e) {
            const mx = (u.x + e.x) / 2, my = (u.y + e.y) / 2;
            part(mx + (Math.random() - 0.5) * 30, my + (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 50, (Math.random() - 0.5) * 50 - 10, 0.3 + Math.random() * 0.25, 2.2 + Math.random() * 1.8, Math.random() < 0.6 ? C.ink : col, 0);
          }
        }
        if (u.moving && u.type === 'horse' && Math.random() < 14 * dtReal) {
          part(x - Math.cos(f) * 18 + (Math.random() - 0.5) * 16, y - Math.sin(f) * 18 + (Math.random() - 0.5) * 16, 0, 0, 0.45, 3.2, 'rgba(42,27,61,0.22)', 0);
        }
      }
      // strength (ink) and nerve (yellow) bars, upright and above everything
      for (let i = 0; i < order.length; i++) {
        const u = order[i];
        if (u.routing) continue;
        const Tt = TYPES[u.type], col = SIDE[u.side];
        const x = dp[i * 3], y = dp[i * 3 + 1], f = dp[i * 3 + 2];
        const bw = 36, bx = x - bw / 2;
        // yours hang below the block, theirs sit above, so bars stay clear of the fight between them
        const ext = (Math.abs(Math.sin(f)) * (Tt.h + 8) + Math.abs(Math.cos(f)) * Tt.w) * 0.5 + 4;
        const by = u.side === 0 ? y + ext : y - ext - 8.5;
        const frac = clamp(u.men / Tt.men, 0, 1), mo = clamp(u.morale / 100, 0, 1);
        c.fillStyle = C.paper;
        c.fillRect(bx, by, bw, 8.5);
        c.fillStyle = col;
        c.fillRect(bx, by, bw * frac, 5);
        c.fillStyle = mo < 0.3 && Math.sin(T * 14) > 0 ? C.ink : C.yellow;
        c.fillRect(bx, by + 5, bw * mo, 3.5);
        c.strokeStyle = C.ink;
        c.lineWidth = 1;
        c.strokeRect(bx, by, bw, 8.5);
        if (u.vet > 0) {
          c.fillStyle = C.ink;
          for (let k2 = 0; k2 < u.vet; k2++) {
            const vx = bx - 6 - k2 * 5.5;
            c.beginPath(); c.moveTo(vx - 2, by + 0.5); c.lineTo(vx + 2, by + 4.2); c.lineTo(vx - 2, by + 8); c.lineTo(vx - 2, by + 5.5); c.lineTo(vx, by + 4.2); c.lineTo(vx - 2, by + 3); c.closePath(); c.fill();
          }
        }
      }

      // selection, ranges
      if (ui) {
        for (const id of ui.sel || []) {
          const u = LB.unitById(b, id);
          if (!u || !u.alive || u.gone) continue;
          const p = pos(u);
          c.save();
          c.strokeStyle = C.ink;
          c.lineWidth = 2.6;
          c.setLineDash([8, 6]);
          c.lineDashOffset = -T * 26;
          c.beginPath(); c.arc(p.x, p.y, 43, 0, TAU); c.stroke();
          const rg = LB.rangeOf(b, u);
          if (rg) {
            c.globalAlpha = 0.5; c.lineWidth = 1.4; c.setLineDash([3, 7]);
            c.beginPath(); c.arc(p.x, p.y, rg, 0, TAU); c.stroke();
          }
          c.restore();
        }
        if (ui.inspect) {
          const u = LB.unitById(b, ui.inspect);
          if (u && u.alive && !u.gone) {
            c.save();
            c.strokeStyle = C.ink; c.lineWidth = 2; c.setLineDash([3, 5]);
            c.beginPath(); c.arc(u.x, u.y, 40, 0, TAU); c.stroke();
            const rg = LB.rangeOf(b, u);
            if (rg) { c.globalAlpha = 0.45; c.strokeStyle = C.red; c.lineWidth = 1.4; c.beginPath(); c.arc(u.x, u.y, rg, 0, TAU); c.stroke(); }
            c.restore();
          }
        }
      }

      // missiles
      c.save();
      c.strokeStyle = C.ink;
      c.fillStyle = C.ink;
      c.lineCap = 'round';
      for (const s of b.shots) {
        const p = clamp((s.t + alpha * LB.STEP * 0) / s.dur, 0, 1);
        const x = lerp(s.sx, s.tx, p), y = lerp(s.sy, s.ty, p);
        const d = Math.hypot(s.tx - s.sx, s.ty - s.sy);
        const hgt = Math.sin(p * Math.PI) * (18 + d * 0.11);
        if (s.k === 'ball') {
          c.globalAlpha = 0.25; c.beginPath(); c.arc(x, y, 3.5, 0, TAU); c.fill();
          c.globalAlpha = 1; c.beginPath(); c.arc(x, y - hgt, 4.6, 0, TAU); c.fill();
        } else {
          const a = Math.atan2(s.ty - s.sy - Math.cos(p * Math.PI) * 40, s.tx - s.sx);
          c.globalAlpha = 0.85;
          c.lineWidth = 1.5;
          const n = s.k === 'jav' ? 3 : 5;
          c.beginPath();
          for (let i = 0; i < n; i++) {
            const ox = Math.sin(i * 2.4 + s.sx) * 11, oy = Math.cos(i * 1.9 + s.sy) * 8;
            c.moveTo(x + ox, y + oy - hgt);
            c.lineTo(x + ox - Math.cos(a) * 9, y + oy - hgt - Math.sin(a) * 9);
          }
          c.stroke();
        }
      }
      c.restore();

      // particles
      c.save();
      for (let i = R.parts.length - 1; i >= 0; i--) {
        const q = R.parts[i];
        q.life -= dtReal;
        if (q.life <= 0) { R.parts.splice(i, 1); continue; }
        const lf = q.life / q.max;
        if (q.kind === 1) {
          c.globalAlpha = lf * 0.8;
          c.strokeStyle = q.col;
          c.lineWidth = 3 * lf + 1;
          c.beginPath(); c.arc(q.x, q.y, q.vx * (1 - lf * lf), 0, TAU); c.stroke();
        } else if (q.kind === 2) {
          c.globalAlpha = Math.min(1, lf * 2);
          c.strokeStyle = q.col;
          c.lineWidth = 1.6;
          c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x + 3, q.y - q.size * 1.6); c.stroke();
        } else {
          q.x += q.vx * dtReal; q.y += q.vy * dtReal;
          q.vx *= 0.94; q.vy *= 0.94;
          c.globalAlpha = Math.min(1, lf * 1.6);
          c.fillStyle = q.col;
          c.beginPath(); c.arc(q.x, q.y, q.size * (0.5 + lf * 0.5), 0, TAU); c.fill();
        }
      }
      c.restore();

      // orders being drawn, lasso, power aim, coach
      if (ui) {
        for (const id in ui.dragging || {}) {
          const d = ui.dragging[id];
          if (!d.pts || d.pts.length < 2) continue;
          drawPath(c, d.pts, C.blue, 0.8, 6.5, null, 16);
          for (const gp of d.ghosts || []) drawPath(c, gp, C.blue, 0.38, 4, [9, 7], 11);
          const last = d.pts[d.pts.length - 1];
          if (d.snap) {
            const e = LB.unitById(b, d.snap);
            if (e) {
              const prev = d.pts[Math.max(0, d.pts.length - 2)];
              const arc = LB.arcOf(e, { x: prev[0], y: prev[1] });
              c.save();
              // their front is a wall; the open side is where to hit
              c.strokeStyle = C.yellow;
              c.lineWidth = 7;
              c.globalAlpha = arc ? 0.95 : 0.4;
              c.beginPath(); c.arc(e.x, e.y, 46, e.f + 1.05, e.f - 1.05 + TAU); c.stroke();
              c.globalAlpha = 1;
              c.strokeStyle = C.ink;
              c.lineWidth = 7;
              c.beginPath(); c.arc(e.x, e.y, 46, e.f - 1.05, e.f + 1.05); c.stroke();
              c.lineWidth = 1.6;
              c.beginPath(); c.arc(e.x, e.y, 50.5 + Math.sin(T * 10) * 1.5, 0, TAU); c.stroke();
              const lab = ['FRONT', 'FLANK', 'REAR'][arc];
              const fs = 15 * Math.max(1, px * 0.85);
              c.font = fs + 'px ' + DISPLAY;
              c.textAlign = 'center';
              c.textBaseline = 'middle';
              const ly = e.y - 66 < 16 ? e.y + 70 : e.y - 66;
              c.lineJoin = 'round';
              c.lineWidth = fs * 0.3;
              c.strokeStyle = C.paper;
              c.strokeText(lab, e.x, ly);
              c.fillStyle = arc ? C.blue : C.ink;
              c.fillText(lab, e.x, ly);
              c.restore();
            }
          } else {
            c.save();
            c.strokeStyle = C.blue; c.globalAlpha = 0.7; c.lineWidth = 2;
            c.beginPath(); c.arc(last[0], last[1], 22 * Math.max(1, px * 0.9), 0, TAU); c.stroke();
            c.restore();
          }
        }
        if (ui.lasso && ui.lasso.length > 1) {
          c.save();
          c.strokeStyle = C.ink; c.lineWidth = 2; c.setLineDash([6, 5]);
          c.fillStyle = 'rgba(43,80,200,0.08)';
          polyline(c, ui.lasso);
          c.closePath(); c.fill(); c.stroke();
          c.restore();
        }
        if (ui.aim) {
          const A = LB.ABIL[ui.aim.k];
          c.save();
          c.globalCompositeOperation = 'multiply';
          c.fillStyle = C.blue; c.globalAlpha = 0.16;
          c.beginPath(); c.arc(ui.aim.x, ui.aim.y, A.r, 0, TAU); c.fill();
          c.globalAlpha = 0.9; c.strokeStyle = C.blue; c.lineWidth = 3; c.setLineDash([10, 6]); c.lineDashOffset = -T * 30;
          c.beginPath(); c.arc(ui.aim.x, ui.aim.y, A.r, 0, TAU); c.stroke();
          c.restore();
        }
        if (ui.coach) {
          // a ghost finger draws an example order
          const cp = ui.coach.pts, n = cp.length;
          const ph = (T % 2.6) / 2.0;
          const upto = Math.max(2, Math.min(n, Math.floor(clamp(ph, 0, 1) * n)));
          drawPath(c, cp.slice(0, upto), C.blue, 0.55, 6, null, upto >= n ? 15 : 0);
          const tip = cp[upto - 1];
          c.save();
          c.globalAlpha = ph > 1 ? clamp(1 - (ph - 1) * 4, 0, 1) * 0.8 : 0.8;
          c.fillStyle = C.paper; c.strokeStyle = C.ink; c.lineWidth = 2.5;
          c.beginPath(); c.arc(tip[0], tip[1], 15 * Math.max(1, px), 0, TAU); c.fill(); c.stroke();
          c.restore();
        }
      }

      // stamps
      c.save();
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (let i = R.stamps.length - 1; i >= 0; i--) {
        const s = R.stamps[i];
        s.t += dtReal;
        if (s.t >= s.dur) { R.stamps.splice(i, 1); continue; }
        const pop = s.t < 0.12 ? 1 + (1 - s.t / 0.12) * 0.7 : 1;
        const fade = s.t > s.dur - 0.35 ? (s.dur - s.t) / 0.35 : 1;
        const size = s.size * Math.max(1, px * 0.82) * pop;
        c.save();
        c.translate(clamp(s.x, 60, b.W - 60), clamp(s.y - s.t * 9, 24, b.H - 24));
        c.rotate(s.rot);
        c.font = size + 'px ' + DISPLAY;
        c.globalAlpha = fade;
        c.lineWidth = size * 0.28;
        c.strokeStyle = C.paper;
        c.lineJoin = 'round';
        c.strokeText(s.text, 0, 0);
        c.fillStyle = s.col;
        c.fillText(s.text, 0, 0);
        c.restore();
      }
      c.restore();
      c.restore();
    };
    return R;
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
