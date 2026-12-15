/* ESCAPE SEQUENCE: art. No image files: every tile, backdrop and sprite is painted by code at boot. */
const GFX = (() => {
  'use strict';
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const RNG = seed => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
  const hash = (x, y) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const px = (g, x, y, c) => { g.fillStyle = c; g.fillRect(x, y, 1, 1); };

  /* ------------------------------------------------------------ 3x5 pixel font */
  const F = {
    A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100',
    G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
    M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100', Q: '010101101110011', R: '110101110101101',
    S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101',
    Y: '101101010010010', Z: '111001010100111',
    0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110', 4: '101101111001001', 5: '111100110001110',
    6: '011100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001110',
    '.': '000000000000010', ',': '000000000010100', '!': '010010010000010', '?': '110001010000010', ':': '000010000010000', '-': '000000111000000',
    '/': '001001010100100', '%': '101001010100101', "'": '010010000000000', '+': '000010111010000', '_': '000000000000111', '>': '100010001010100',
    '<': '001010100010001', '(': '010100100100010', ')': '010001001001010', '=': '000111000111000', '*': '000101010101000', '#': '101111101111101',
  };
  function text(c, str, x, y, col, sc, tofu) {
    sc = sc || 1; c.fillStyle = col; str = String(str).toUpperCase();
    let cx = x;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch !== ' ') {
        if (tofu) { c.fillRect(cx, y, 3 * sc, sc); c.fillRect(cx, y + 4 * sc, 3 * sc, sc); c.fillRect(cx, y, sc, 5 * sc); c.fillRect(cx + 2 * sc, y, sc, 5 * sc); }
        else { const gl = F[ch]; if (gl) for (let k = 0; k < 15; k++) if (gl.charCodeAt(k) === 49) c.fillRect(cx + (k % 3) * sc, y + ((k / 3) | 0) * sc, sc, sc); }
      }
      cx += 4 * sc;
    }
    return cx - x - sc;
  }
  const textW = (str, sc) => String(str).length * 4 * (sc || 1) - (sc || 1);

  /* ------------------------------------------------------------ act 1 backdrop */
  const hex2 = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  function makeSky() {
    const c = mk(320, 180), g = c.getContext('2d'), img = g.createImageData(320, 180), d = img.data;
    const cols = ['#170e2e', '#27134a', '#431b66', '#6d2777', '#a53572', '#d9505f', '#f37f4c', '#fbb055', '#ffdc86'].map(hex2);
    const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    const set = (x, y, q) => { const o = (y * 320 + x) * 4; d[o] = q[0]; d[o + 1] = q[1]; d[o + 2] = q[2]; d[o + 3] = 255; };
    for (let y = 0; y < 180; y++) for (let x = 0; x < 320; x++) {
      const t = Math.pow(Math.min(1, y / 136), 1.1) * (cols.length - 1);
      const i = Math.max(0, Math.min(cols.length - 1, Math.floor(t + (B[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.95 + 0.5)));
      set(x, y, cols[i]);
    }
    const r = RNG(41);
    for (let i = 0; i < 46; i++) { const x = (r() * 320) | 0, y = (r() * 58) | 0; set(x, y, r() < 0.3 ? [255, 255, 255] : [190, 170, 230]); }
    // the low sun, cut into bands
    const sx = 236, sy = 100, R = 31, sun = ['#fff7cf', '#ffe690', '#ffc867'].map(hex2);
    for (let y = sy - R; y <= sy + R; y++) for (let x = sx - R; x <= sx + R; x++) {
      const dx = x - sx, dy = y - sy; if (dx * dx + dy * dy > R * R) continue;
      const rel = (y - (sy - R)) / (2 * R);
      if (rel > 0.42) { const th = 1 + Math.floor((rel - 0.42) * 6); if (((y - sy + 400) % 8) < th) continue; }
      const k = rel * 2 + (B[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.7;
      set(x, y, sun[Math.max(0, Math.min(2, Math.floor(k)))]);
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  function makeMountains() {
    const c = mk(512, 180), g = c.getContext('2d');
    const H = x => Math.round(34 + 20 * Math.abs(Math.sin(x / 512 * Math.PI * 3 + 0.4)) + 13 * Math.abs(Math.sin(x / 512 * Math.PI * 7 + 1.3)) + 4 * Math.sin(x / 512 * Math.PI * 22));
    for (let x = 0; x < 512; x++) {
      const h = H(x), lit = H((x + 1) % 512) < h;
      g.fillStyle = '#5b2a72'; g.fillRect(x, 180 - h, 1, h);
      g.fillStyle = lit ? '#a04d8e' : '#6d3482'; g.fillRect(x, 180 - h, 1, lit ? 5 : 2);
      if (lit && h > 56) { g.fillStyle = '#e2a0b4'; g.fillRect(x, 180 - h, 1, 2); }
    }
    return c;
  }
  function makeHills() {
    const c = mk(512, 180), g = c.getContext('2d'), r = RNG(23);
    const H = x => Math.round(28 + 9 * Math.sin(x / 512 * Math.PI * 4 + 1) + 5 * Math.sin(x / 512 * Math.PI * 10 + 2));
    g.fillStyle = '#37195190'; g.fillStyle = '#371951';
    for (let x = 0; x < 512; x++) { const h = H(x); g.fillRect(x, 180 - h, 1, h); }
    g.fillStyle = '#2b1242';
    for (let i = 0; i < 30; i++) { // pines on the ridge
      const x = (r() * 512) | 0, h = 8 + ((r() * 10) | 0), base = 180 - H(x) + 2;
      for (let k = 0; k < h; k++) { const w = 1 + ((k * 0.55) | 0) * 2; g.fillRect(x - (w >> 1), base - h + k, w, 1); if (x < 12) g.fillRect(x + 512 - (w >> 1), base - h + k, w, 1); }
    }
    // nearer rise
    const N = x => Math.round(13 + 5 * Math.sin(x / 512 * Math.PI * 6) + 3 * Math.sin(x / 512 * Math.PI * 16 + 1));
    g.fillStyle = '#1f0e33';
    for (let x = 0; x < 512; x++) { const h = N(x); g.fillRect(x, 180 - h, 1, h); }
    return c;
  }
  function makeClouds() {
    const c = mk(512, 90), g = c.getContext('2d'), r = RNG(5);
    const blob = (cx, cy, rx, ry, col) => { g.fillStyle = col; for (let y = -ry; y <= ry; y++) { const w = Math.round(rx * Math.sqrt(1 - (y * y) / (ry * ry + 0.01))); for (const o of [0, -512, 512]) g.fillRect(cx + o - w, cy + y, w * 2, 1); } };
    for (let i = 0; i < 8; i++) {
      const cx = (r() * 512) | 0, cy = 12 + ((r() * 52) | 0), n = 3 + ((r() * 3) | 0), lumps = [];
      for (let k = 0; k < n; k++) lumps.push([cx + k * 11 - n * 5 + ((r() * 6) | 0), cy + ((r() * 4) | 0), 8 + ((r() * 9) | 0), 3 + ((r() * 3) | 0)]);
      for (const l of lumps) blob(l[0], l[1] + 2, l[2], l[3], '#c9628f');
      for (const l of lumps) blob(l[0], l[1], l[2], l[3], '#f59bb0');
      for (const l of lumps) blob(l[0] - 1, l[1] - 2, Math.max(2, l[2] - 4), Math.max(1, l[3] - 2), '#ffd9c2');
    }
    return c;
  }
  function checkerOf(w, h) { const c = mk(w, h), g = c.getContext('2d'); for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) { g.fillStyle = ((x ^ y) & 8) ? '#ff00dc' : '#120012'; g.fillRect(x, y, 8, 8); } return c; }
  function missing(src) { // the classic "texture not found" look, cut to the layer's silhouette
    const c = mk(src.width, src.height), g = c.getContext('2d');
    g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in'; g.drawImage(checkerOf(src.width, src.height), 0, 0);
    return c;
  }

  /* ------------------------------------------------------------ tiles */
  function makeDirt(seed, pal) {
    const c = mk(16, 16), g = c.getContext('2d'), r = RNG(seed);
    g.fillStyle = pal[0]; g.fillRect(0, 0, 16, 16);
    for (let i = 0; i < 28; i++) px(g, (r() * 16) | 0, (r() * 16) | 0, r() < 0.5 ? pal[1] : pal[2]);
    for (let i = 0; i < 2; i++) { g.fillStyle = pal[3]; g.fillRect((r() * 14) | 0, (r() * 15) | 0, 2, 1); }
    return c;
  }
  function makeCap(seed) {
    const c = mk(16, 8), g = c.getContext('2d'), r = RNG(seed);
    for (let x = 0; x < 16; x++) {
      if (r() < 0.22) px(g, x, 0, '#a5ee72');
      if (r() < 0.6) px(g, x, 1, '#7fdc58');
      g.fillStyle = '#63cf4c'; g.fillRect(x, 2, 1, 2);
      if (r() < 0.3) px(g, x, 2, '#c2f58a');
      px(g, x, 4, '#3fa648');
      if (r() < 0.6) px(g, x, 5, '#3fa648');
      if (r() < 0.25) px(g, x, 6, '#2e8544');
    }
    return c;
  }
  function makeWood() {
    const c = mk(16, 6), g = c.getContext('2d');
    g.fillStyle = '#f0c98a'; g.fillRect(0, 0, 16, 1); g.fillStyle = '#c8935a'; g.fillRect(0, 1, 16, 2);
    g.fillStyle = '#a06d3c'; g.fillRect(0, 3, 16, 1); g.fillStyle = '#7a4f2a'; g.fillRect(2, 4, 12, 1); g.fillRect(0, 0, 1, 4); g.fillRect(15, 0, 1, 4);
    return c;
  }
  function makePlank() {
    const c = mk(16, 7), g = c.getContext('2d');
    for (const x of [0, 8]) { g.fillStyle = '#ecc488'; g.fillRect(x, 0, 7, 1); g.fillStyle = '#c08a52'; g.fillRect(x, 1, 7, 3); g.fillStyle = '#8f6238'; g.fillRect(x, 4, 7, 1); px(g, x + 3, 2, '#8f6238'); }
    g.fillStyle = '#5f3622'; g.fillRect(0, 5, 16, 1);
    return c;
  }
  function makeDev() {
    const c = mk(16, 16), g = c.getContext('2d');
    g.fillStyle = '#3a445f'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#434e6c'; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8);
    g.fillStyle = '#56628a'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16);
    g.fillStyle = '#2a3146'; g.fillRect(0, 15, 16, 1); g.fillRect(15, 0, 1, 16);
    return c;
  }
  function makeDevTop() { const c = mk(16, 3), g = c.getContext('2d'); g.fillStyle = '#ffb347'; g.fillRect(0, 0, 16, 2); g.fillStyle = '#b8741c'; g.fillRect(0, 2, 16, 1); return c; }
  function makeDevPlat() {
    const c = mk(16, 5), g = c.getContext('2d');
    g.fillStyle = '#ffb347'; g.fillRect(0, 0, 16, 2);
    for (let y = 2; y < 4; y++) for (let x = 0; x < 16; x++) px(g, x, y, ((x + y) % 4 < 2) ? '#ffb347' : '#1a1e2b');
    g.fillStyle = '#b8741c'; g.fillRect(0, 4, 16, 1);
    return c;
  }
  function makeDevCrumble() {
    const c = mk(16, 16), g = c.getContext('2d');
    g.fillStyle = 'rgba(58,68,95,0.75)'; g.fillRect(1, 1, 14, 14); g.fillStyle = '#ffb347';
    for (let i = 0; i < 16; i += 4) { g.fillRect(i, 0, 2, 1); g.fillRect(i + 2, 15, 2, 1); g.fillRect(0, i + 2, 1, 2); g.fillRect(15, i, 1, 2); }
    g.fillRect(4, 4, 8, 1); g.fillRect(7, 4, 2, 8); // a "T" for temp
    return c;
  }
  function makeSpike(wire) {
    const c = mk(16, 16), g = c.getContext('2d');
    for (let i = 0; i < 3; i++) {
      const cx = 2 + i * 5;
      for (let y = 7; y <= 15; y++) {
        const w = Math.min(5, 1 + (((y - 7) / 2) | 0) * 2), x0 = cx - (w >> 1);
        if (wire) { g.fillStyle = '#ff4d5e'; g.fillRect(x0, y, 1, 1); g.fillRect(x0 + w - 1, y, 1, 1); }
        else { g.fillStyle = y === 15 ? '#a8263a' : '#ff4d5e'; g.fillRect(x0, y, w, 1); if (y < 15) px(g, x0, y, '#ff9aa6'); }
      }
    }
    return c;
  }
  function makeHatch() { const c = mk(16, 16), g = c.getContext('2d'); g.fillStyle = '#0f3a2c'; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x + y) % 6 === 0) g.fillRect(x, y, 1, 1); return c; }

  /* ------------------------------------------------------------ props */
  function makeTower() {
    const c = mk(48, 96), g = c.getContext('2d'), ST = '#877c9c', DK = '#5d5373', LT = '#aba0c0', INK = '#2a2038';
    g.fillStyle = ST; g.fillRect(12, 34, 24, 62);
    g.fillStyle = DK; g.fillRect(12, 34, 5, 62);
    g.fillStyle = LT; g.fillRect(33, 34, 3, 62);
    g.fillStyle = DK;
    for (let y = 40; y < 96; y += 6) { g.fillRect(12, y, 24, 1); for (let x = 14 + ((y / 6) & 1) * 4; x < 36; x += 8) g.fillRect(x, y + 1, 1, 5); }
    g.fillStyle = LT; g.fillRect(8, 29, 32, 3); g.fillStyle = ST; g.fillRect(8, 32, 32, 2); g.fillStyle = DK; g.fillRect(10, 34, 28, 1);
    g.fillStyle = INK; g.fillRect(14, 12, 2, 17); g.fillRect(32, 12, 2, 17); g.fillRect(23, 26, 2, 3);
    g.fillStyle = DK; for (let i = 0; i < 6; i++) g.fillRect(11 + i * 2, 11 - i, 26 - i * 4, 1);
    g.fillStyle = LT; g.fillRect(23, 2, 2, 4);
    g.fillStyle = INK; g.fillRect(20, 82, 8, 14); g.fillRect(21, 80, 6, 2);
    g.fillStyle = '#ffd84a'; g.fillRect(22, 50, 4, 6); g.fillRect(22, 66, 4, 5);
    g.fillStyle = INK; g.fillRect(24, 50, 1, 6);
    return c;
  }
  function makeHex(tofu) {
    const c = mk(320, 240), g = c.getContext('2d'), r = RNG(99), HX = '0123456789ABCDEF';
    for (let row = 0; row < 30; row++) {
      let s = '0X' + ((row * 16 + 0x7f00).toString(16)).toUpperCase() + ': ';
      for (let i = 0; i < 16; i++) s += HX[(r() * 16) | 0] + HX[(r() * 16) | 0] + ' ';
      if (r() < 0.2) s = s.slice(0, 8) + '.. .. .. .. .. .. .. .. .. .. .. .. .. .. .. ..';
      text(g, s, 4, row * 8 + 1, tofu ? '#06150f' : (r() < 0.12 ? '#0d3a2b' : '#071d16'), 1, tofu);
    }
    return c;
  }

  /* ------------------------------------------------------------ Wick, the candle */
  function flame(c, x, y, t, lean, big) {
    const fl = Math.sin(t * 23) + Math.sin(t * 37 + 1.3);
    const h = (big ? 9 : 5) + (fl > 0.4 ? 1 : 0) - (fl < -1.2 ? 1 : 0), w0 = big ? 5 : 3;
    for (let r = 0; r < h; r++) {
      const k = r / h, w = k < 0.45 ? w0 : k < 0.75 ? Math.max(1, w0 - 2) : 1, ox = Math.round(lean * r * 0.45);
      c.fillStyle = '#ff7a1a'; c.fillRect(x - (w >> 1) + ox, y - 1 - r, w, 1);
      if (w >= 3) { c.fillStyle = '#ffd84a'; c.fillRect(x - ((w - 2) >> 1) + ox, y - 1 - r, w - 2, 1); }
    }
    c.fillStyle = '#fff8d6'; c.fillRect(x, y - (big ? 3 : 1), 1, big ? 3 : 1);
  }
  function wick(c, x, y, o) { // x = centre, y = feet
    const INK = '#2a1830', sx = o.sx || 1, sy = o.sy || 1, face = o.face || 1;
    const bw = Math.max(5, Math.round(8 * sx)), bh = Math.max(5, Math.round(9 * sy));
    x = Math.round(x); y = Math.round(y);
    const bx = x - (bw >> 1), by = y - 2 - bh;
    let fa = 0, fb = 0;
    if (o.air) fa = fb = -1; else if (o.run >= 0) { const ph = ((o.run * 4) | 0) & 3; fa = ph === 0 ? -1 : 0; fb = ph === 2 ? -1 : 0; }
    c.fillStyle = INK;
    c.fillRect(bx + 1, y - 2 + fa, 2, 2); c.fillRect(bx + bw - 3, y - 2 + fb, 2, 2);
    c.fillRect(bx - 1, by, bw + 2, bh); c.fillRect(bx, by - 1, bw, bh + 2);
    c.fillStyle = '#fff3dc'; c.fillRect(bx, by, bw, bh);
    c.fillStyle = '#e3c19a'; c.fillRect(face > 0 ? bx : bx + bw - 2, by + 2, 2, bh - 2); c.fillRect(bx, by + bh - 1, bw, 1);
    c.fillStyle = '#ffffff'; c.fillRect(bx + 1, by, bw - 2, 1);
    c.fillStyle = INK;
    const ex = face > 0 ? bx + bw - 5 : bx + 1;
    if (o.blink) { c.fillRect(ex, by + 4, 1, 1); c.fillRect(ex + 3, by + 4, 1, 1); }
    else { c.fillRect(ex, by + 3, 1, 2); c.fillRect(ex + 3, by + 3, 1, 2); }
    c.fillRect(x, by - 3, 1, 2);
    flame(c, x, by - 3, o.t || 0, o.lean || 0, false);
  }
  function enemy(c, x, y, t, frozen) { // 12x12, the dev team's placeholder baddie
    const col = frozen ? '#7d8394' : '#e5484d', dk = frozen ? '#565b6b' : '#a12b34', INK = '#16121c';
    const bob = frozen ? 0 : (((t * 8) | 0) & 1);
    x = Math.round(x); y = Math.round(y);
    c.fillStyle = INK; c.fillRect(x + 1, y + 10, 3, 2 - bob); c.fillRect(x + 8, y + 10, 3, 1 + bob);
    c.fillStyle = col; c.fillRect(x, y - bob, 12, 10); c.fillStyle = dk; c.fillRect(x, y + 8 - bob, 12, 2);
    c.fillStyle = '#fff'; c.fillRect(x + 2, y + 3 - bob, 3, 3); c.fillRect(x + 7, y + 3 - bob, 3, 3);
    c.fillStyle = INK;
    if (frozen) { c.fillRect(x + 2, y + 4, 3, 1); c.fillRect(x + 7, y + 4, 3, 1); }
    else { c.fillRect(x + 3, y + 4 - bob, 1, 2); c.fillRect(x + 8, y + 4 - bob, 1, 2); c.fillRect(x + 2, y + 2 - bob, 3, 1); c.fillRect(x + 7, y + 2 - bob, 3, 1); }
  }
  function lantern(c, x, y, lit) { // autosave post; x = centre, y = ground
    c.fillStyle = '#9a90b4'; c.fillRect(x, y - 13, 1, 13); c.fillRect(x - 3, y - 20, 7, 1); c.fillRect(x - 3, y - 14, 7, 1);
    c.fillRect(x - 3, y - 19, 1, 5); c.fillRect(x + 3, y - 19, 1, 5);
    c.fillStyle = lit ? '#ffd84a' : '#3a3450'; c.fillRect(x - 2, y - 19, 5, 5);
    if (lit) { c.fillStyle = '#fff8d6'; c.fillRect(x - 1, y - 18, 3, 3); }
  }
  function signpost(c, x, y, str, tofu) {
    const w = textW(str) + 6, x0 = Math.round(x - w / 2);
    c.fillStyle = '#5f3622'; c.fillRect(x - 1, y - 9, 2, 9);
    c.fillStyle = '#2a1830'; c.fillRect(x0 - 1, y - 21, w + 2, 12);
    c.fillStyle = '#d7a468'; c.fillRect(x0, y - 20, w, 10); c.fillStyle = '#b98550'; c.fillRect(x0, y - 11, w, 1);
    text(c, str, x0 + 3, y - 18, '#2a1830', 1, tofu);
  }

  const sky = makeSky(), mountains = makeMountains(), hills = makeHills(), clouds = makeClouds();
  const P1 = ['#7a4930', '#5f3622', '#8f5f3e', '#a67650'], P2 = ['#5c3421', '#482616', '#6c3f28', '#7a4930'];
  return {
    mk, RNG, hash, text, textW, wick, flame, enemy, lantern, signpost,
    sky, skyX: missing(sky), mountains, mountainsX: missing(mountains), hills, hillsX: missing(hills), clouds, cloudsX: missing(clouds),
    dirt: [1, 2, 3, 4].map(s => makeDirt(s * 7, P1)), deep: [1, 2, 3, 4].map(s => makeDirt(s * 13, P2)), cap: [1, 2, 3, 4].map(s => makeCap(s * 3)),
    wood: makeWood(), plank: makePlank(), dev: makeDev(), devTop: makeDevTop(), devPlat: makeDevPlat(), devCrumble: makeDevCrumble(),
    spike: makeSpike(false), spikeWire: makeSpike(true), hatch: makeHatch(), checker: checkerOf(16, 16),
    tower: makeTower(), hex: makeHex(false), hexTofu: makeHex(true),
  };
})();
