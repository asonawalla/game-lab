// Everything printed in the flight deck: cue cards, button legends, placards, the switch rows of far-off panels. One canvas, one texture,
// drawn once. Coordinates are in a 1024 x 1024 sheet; `scale` sets the real resolution.
// The cards carry the real approach procedure (docs/research/flight.md), so a curious player can fly from them.
import * as THREE from 'three';

const SHEET = 1024;
const SANS = '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif', HAND = '"Segoe Print", "Bradley Hand", "Comic Neue", "Chalkboard SE", "Marker Felt", "Comic Sans MS", cursive';

/** name -> [x, y, w, h] on the sheet. */
const CELL = {
  white: [2, 2, 8, 8],
  landing: [16, 16, 340, 470], energy: [372, 16, 300, 420], note: [688, 16, 210, 170],
  overhead: [16, 502, 500, 250], side: [532, 502, 476, 250],
  plate: [688, 200, 210, 60], hud: [688, 274, 210, 60], nav: [688, 348, 210, 70],
};
// Legends of the push-button indicators; each gets an 80 x 44 cell on a grid.
const LEGENDS = [
  'MASTER\nALARM', 'PITCH\nCSS', 'R/Y\nCSS', 'BODY FLP\nAUTO', 'SPD BK\nAUTO', 'SPD BK\nMAN', 'LG\nARM', 'LG\nDN', 'CHUTE\nARM', 'CHUTE\nDPLY', 'CHUTE\nJETT', 'NOSE\nUP', 'NOSE\nDN', 'AUTO\nLAND', 'LEFT\nDN', 'RIGHT\nDN',
  'BFC\nLIGHT', 'RANGE\nSAFE', 'ANTI\nSKID', 'NWS\n1', 'BRAKE\nHTR', 'ADS\nLEFT', 'FLT CNTLR\nPOWER', 'EVENT\nTIME',
];
LEGENDS.forEach((t, i) => { CELL['pb' + i] = [16 + (i % 12) * 83, 766 + (i / 12 | 0) * 48, 80, 44]; });
const TAGS = ['CDR 1', 'CDR 2', 'CRT 1', 'MFD 1', 'PLT 1', 'HUD POWER', 'ADI ATTITUDE', 'RATE', 'HSI SELECT', 'AIR DATA', 'FLASH EVAP', 'RCS CMD', 'PANEL TRIM', 'FLOOD LTS', 'WINDOW W3', 'WINDOW W4'];
TAGS.forEach((t, i) => { CELL['tag' + i] = [16 + (i % 8) * 124, 868 + (i / 8 | 0) * 26, 120, 22]; });

/** uv rectangle for MeshBuilder: [u0, v0 (bottom), u1, v1 (top)] with the texture's flipY off. */
export function uvOf(name, inset = 1) { const [x, y, w, h] = CELL[name]; return [(x + inset) / SHEET, (y + h - inset) / SHEET, (x + w - inset) / SHEET, (y + inset) / SHEET]; }

export function createAtlas({ scale = 1, chute = true, name = '', anisotropy = 8 } = {}) {
  const cv = document.createElement('canvas'); cv.width = cv.height = Math.round(SHEET * scale); const g = cv.getContext('2d');
  g.scale(scale, scale); g.fillStyle = '#000'; g.fillRect(0, 0, SHEET, SHEET); g.fillStyle = '#fff'; g.fillRect(0, 0, 12, 12); g.textBaseline = 'alphabetic';
  landingCard(g, CELL.landing, chute, name); energyCard(g, CELL.energy); note(g, CELL.note);
  LEGENDS.forEach((t, i) => legend(g, CELL['pb' + i], chute || !t.startsWith('CHUTE') ? t : '')); TAGS.forEach((t, i) => tag(g, CELL['tag' + i], t));
  switchRows(g, CELL.overhead, 7, 9, 3); switchRows(g, CELL.side, 5, 8, 8);
  plate(g, CELL.plate, 'UNITED STATES', name ? name.toUpperCase() : 'ORBITER'); plate(g, CELL.hud, 'MODE    DIM · BRT    BRIGHT', 'TEST  NORM  DCLT'); plate(g, CELL.nav, 'NO STEP · NO GRAB', 'OPTICAL GLASS');
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.name = 'cockpit-atlas';
  return t;
}

function paper(g, [x, y, w, h], colour = '#efede4') { g.fillStyle = colour; g.fillRect(x, y, w, h); g.strokeStyle = 'rgba(60,55,40,.35)'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2); }
function band(g, x, y, w, h, colour, text) { g.fillStyle = colour; g.fillRect(x, y, w, h); g.fillStyle = colour === '#f0c22e' ? '#111' : '#fff'; g.font = `bold 25px ${SANS}`; g.textAlign = 'center'; g.fillText(text, x + w / 2, y + h - 11); g.textAlign = 'left'; }

function landingCard(g, c, chute, name) {
  const [x, y, w, h] = c; paper(g, c); band(g, x + 8, y + 8, w - 16, 38, '#1f4e8c', 'APPROACH / LANDING');
  const rows = [
    ['10K', 'BODY FLAP', 'TRAIL', 1], ['3K', 'SPD BK', 'CHECK', 1], ['2K', 'PREFLARE', '1.3 G', 1], ['', 'LDG GEAR', 'ARM', 1], ['300 FT', 'LDG GEAR', 'DOWN', 1], ['50 FT', 'FINAL FLARE', '', 0], ['TD', '195 KT', '2-3 FPS', 0],
    ...(chute ? [['195', 'CHUTE', 'DEPLOY', 1]] : []), ['185', 'DEROTATE', '2 DEG/S', 1], ['140', 'BRAKES', 'PAST MID', 1], ...(chute ? [['60', 'CHUTE', 'JETT', 1]] : []), ['40', 'EASE OFF', 'BRAKES', 0],
  ];
  const step = (h - 84) / rows.length; let yy = y + 74;
  for (const [a, b, d, box] of rows) {
    g.fillStyle = '#16150f'; g.font = `bold 23px ${SANS}`; g.fillText(a, x + 14, yy); g.font = `600 21px ${SANS}`; g.fillText(b, x + 100, yy); g.textAlign = 'right'; g.font = `bold 21px ${SANS}`; g.fillText(d, x + w - 36, yy); g.textAlign = 'left';
    if (box) { g.strokeStyle = '#16150f'; g.lineWidth = 2; g.strokeRect(x + w - 28, yy - 15, 15, 15); }
    g.fillStyle = 'rgba(30,28,20,.22)'; g.fillRect(x + 12, yy + step * 0.30, w - 24, 1.5); yy += step;
  }
  g.save(); g.translate(x + 14, y + h - 12); g.fillStyle = '#1a3fa0'; g.font = `600 20px ${HAND}`; g.fillText('then breathe', 0, 0); g.restore();
  g.fillStyle = 'rgba(20,20,15,.6)'; g.font = `600 13px ${SANS}`; g.textAlign = 'right'; g.fillText((name || 'ORB').toUpperCase() + ' / ALL / FIN', x + w - 12, y + h - 12); g.textAlign = 'left';
  // pencilled ticks on the first lines: somebody has used this card
  g.strokeStyle = '#1a3fa0'; g.lineWidth = 3; for (const k of [0, 1]) { const ty = y + 74 + step * k; g.beginPath(); g.moveTo(x + w - 26, ty - 8); g.lineTo(x + w - 20, ty - 1); g.lineTo(x + w - 9, ty - 20); g.stroke(); }
}

function energyCard(g, c) {
  const [x, y, w, h] = c; paper(g, c); band(g, x + 8, y + 8, w - 16, 38, '#f0c22e', 'HAC / GLIDESLOPE');
  const rows = [['180', '28K'], ['90', '20K'], ['ROLL OUT', '12K'], ['OGS', '300 KT']]; let yy = y + 78;
  for (const [a, b] of rows) { g.fillStyle = '#16150f'; g.font = `600 22px ${SANS}`; g.fillText(a, x + 16, yy); g.font = `bold 25px ${SANS}`; g.textAlign = 'right'; g.fillText(b, x + w - 16, yy); g.textAlign = 'left'; g.fillStyle = 'rgba(30,28,20,.22)'; g.fillRect(x + 12, yy + 10, w - 24, 1.5); yy += 37; }
  // approach path light key: the one table a player will really look up
  const key = [['HIGH', 4], ['', 3], ['20 DEG', 2], ['', 1], ['LOW', 0]]; yy += 2;
  for (const [t, n] of key) { for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(x + 28 + i * 28, yy - 7, 10, 0, 7); g.fillStyle = i < n ? '#ffffff' : '#d3261c'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#3a372c'; g.stroke(); } g.fillStyle = '#16150f'; g.font = `bold 21px ${SANS}`; g.textAlign = 'right'; g.fillText(t, x + w - 16, yy); g.textAlign = 'left'; yy += 28; }
  // inner glideslope: ball against bar
  yy += 2; const bx = x + 20; [['HIGH', 9], ['ON', 0], ['LOW', -9]].forEach(([t, d], i) => { const cx = bx + 36 + i * 89; g.fillStyle = '#c8261c'; g.fillRect(cx - 34, yy - 2, 68, 5); g.beginPath(); g.arc(cx, yy + d, 6, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.6; g.strokeStyle = '#3a372c'; g.stroke(); g.fillStyle = '#16150f'; g.font = `bold 15px ${SANS}`; g.textAlign = 'center'; g.fillText(t, cx, yy + 31); g.textAlign = 'left'; });
}

function note(g, c) {
  const [x, y, w, h] = c; g.fillStyle = '#f3dc6a'; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(120,90,0,.10)'; g.fillRect(x, y, w, 26);
  g.fillStyle = '#20201c'; g.font = `600 30px ${HAND}`; g.save(); g.translate(x + 14, y + 62); g.rotate(-0.045); g.fillText('small', 0, 0); g.fillText('corrections!', 0, 38); g.restore();
}

function legend(g, [x, y, w, h], text) { const l = text.split('\n'); g.fillStyle = '#0a0a0a'; g.fillRect(x, y, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; l.forEach((t, i) => { let s = 19; g.font = `bold ${s}px ${SANS}`; while (g.measureText(t).width > w - 8 && s > 9) g.font = `bold ${--s}px ${SANS}`; g.fillText(t, x + w / 2, y + h / 2 + (i - (l.length - 1) / 2) * 19 + 7); }); g.textAlign = 'left'; }
function tag(g, [x, y, w, h], text) { g.fillStyle = '#0b0b0b'; g.fillRect(x, y, w, h); g.fillStyle = '#e9e9e2'; g.font = `600 15px ${SANS}`; g.textAlign = 'center'; g.fillText(text, x + w / 2, y + 16); g.textAlign = 'left'; }
function plate(g, [x, y, w, h], a, b) { g.fillStyle = '#0c0c0c'; g.fillRect(x, y, w, h); g.fillStyle = '#d8d8d0'; g.textAlign = 'center'; g.font = `bold 17px ${SANS}`; g.fillText(a, x + w / 2, y + h * 0.42); g.font = `600 14px ${SANS}`; g.fillText(b, x + w / 2, y + h * 0.80); g.textAlign = 'left'; }
/** Rows of toggle switches, breakers and labels for panels that are only ever glimpsed. */
function switchRows(g, [x, y, w, h], rows, cols, seed) {
  g.fillStyle = '#6b6d6b'; g.fillRect(x, y, w, h); let s = seed; const r = () => (s = s * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 5; i++) r();
  const cw = w / cols, ch = h / rows;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const cx = x + (i + 0.5) * cw, cy = y + (j + 0.55) * ch, k = r(); g.fillStyle = '#dcdcd4'; g.fillRect(cx - cw * 0.3, cy - ch * 0.42, cw * 0.6 * (0.5 + r() * 0.5), 2.2);
    if (k < 0.6) { g.fillStyle = '#161616'; g.beginPath(); g.arc(cx, cy + 3, ch * 0.19, 0, 7); g.fill(); g.fillStyle = '#c9c9c4'; g.beginPath(); g.arc(cx, cy + (r() < 0.5 ? -2 : 7), ch * 0.10, 0, 7); g.fill(); } else if (k < 0.8) { g.fillStyle = '#101010'; g.fillRect(cx - cw * 0.22, cy - ch * 0.12, cw * 0.44, ch * 0.42); g.fillStyle = r() < 0.4 ? '#8f8a62' : '#5a6a58'; g.fillRect(cx - cw * 0.17, cy - ch * 0.05, cw * 0.34, ch * 0.27); } else { g.fillStyle = '#0e0e0e'; for (let q = -1; q <= 1; q++) { g.beginPath(); g.arc(cx + q * cw * 0.24, cy + 3, ch * 0.13, 0, 7); g.fill(); } }
  }
  g.strokeStyle = 'rgba(10,10,10,.75)'; g.lineWidth = 2; for (let i = 0; i <= cols; i += 3) { g.beginPath(); g.moveTo(x + i * cw, y); g.lineTo(x + i * cw, y + h); g.stroke(); } g.strokeRect(x + 1, y + 1, w - 2, h - 2);
}

/** 256 x 256 tile, four independent channels: r fine grain, g blotches, b scratches, a wipe marks on glass. */
export function createDetail({ anisotropy = 4 } = {}) {
  const n = 256, d = new Uint8Array(n * n * 4); let s = 77; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  const layer = (cells) => { const v = new Float32Array(cells * cells); for (let i = 0; i < v.length; i++) v[i] = r(); return (x, y) => { const fx = x / n * cells, fy = y / n * cells, ix = Math.floor(fx), iy = Math.floor(fy), a = fx - ix, b = fy - iy, u = a * a * (3 - 2 * a), w = b * b * (3 - 2 * b), at = (i, j) => v[(j % cells) * cells + i % cells]; return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - w) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * w; }; };
  const a = layer(8), b = layer(19), c = layer(41), e = layer(5), f = layer(128);
  const scr = new Float32Array(n * n), wipe = new Float32Array(n * n);
  const draw = (buf, x, y, v) => { const i = ((Math.round(y) % n + n) % n) * n + (Math.round(x) % n + n) % n; buf[i] = Math.min(1, buf[i] + v); };
  for (let k = 0; k < 46; k++) { let x = r() * n, y = r() * n; const t = r() * 6.28, l = 20 + r() * 90, bend = (r() - 0.5) * 0.01, amp = 0.2 + r() * 0.6; for (let i = 0; i < l; i++) { x += Math.cos(t + bend * i); y += Math.sin(t + bend * i); draw(scr, x, y, amp * Math.sin(i / l * Math.PI)); } }
  // wipe marks: bundles of arcs from a cloth going round and round
  for (let k = 0; k < 9; k++) { const cx = r() * n, cy = r() * n, R = 40 + r() * 70, t0 = r() * 6.28, span = 1.2 + r() * 2.2; for (let q = 0; q < 26; q++) { const rr = R + q * 1.3 + r() * 2, amp = r() * 0.34; for (let i = 0; i < span * rr; i++) { const t = t0 + i / rr; draw(wipe, cx + rr * Math.cos(t), cy + rr * Math.sin(t) * 0.8, amp * Math.sin(i / (span * rr) * Math.PI)); } } }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, o = i * 4; d[o] = 255 * (0.35 * r() + 0.65 * f(x, y)); d[o + 1] = 255 * (0.5 * a(x, y) + 0.3 * b(x, y) + 0.2 * c(x, y)); d[o + 2] = 255 * Math.min(1, scr[i]); d[o + 3] = 255 * Math.min(1, wipe[i] * (0.35 + 0.9 * e(x, y)) + Math.max(0, a(x, y) - 0.66) * 0.7); }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = anisotropy; t.needsUpdate = true; t.name = 'cockpit-detail'; return t;
}
