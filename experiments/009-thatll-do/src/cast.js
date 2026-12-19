/* cast.js: the sheep, the dog, and what they wear. Felt and wool, side view, feet at 0,0, facing right.
   Everything is drawn from a few cached parts (see `part` in cloth.js) plus a handful of live strokes for legs and eyes.
   Units are world units: a sheep is about 62 wide, the dog about 100. */
'use strict';
const TAUPE = '#5a4a49', TAUPE2 = '#8d766c', LEG = '#4a3c3e', WHITE = '#fbf5ea', INK = '#1d1824', BLACK = '#211d29', BLACK2 = '#322c3c';
const WOOLS = ['#f4ead9', '#efe2cb', '#faf3e6', '#ebdfcd'];

// ---- sheep parts
const sheepBody = v => part('sb' + v, [-40, -29, 34, 27], F => {
  const w = WOOLS[v % 4];
  F.wool(puff(-29, -3, 5, 5, 6, 3, 40 + v), dark(w, .08), v + 60, { curl: 4 });
  F.wool(puff(-1, 0, 24.5, 16.5, 11, 6, 10 + v), w, v + 1, { curl: 5.4, lift: 0 });
});
const sheepHead = () => part('sh', [-23, -25, 24, 17], F => {
  for (const s of [-1, 1]) { F.piece(pill(s * 7 + .8, -5.5, s * 18 + .8, -2.5, 3.6, 3), TAUPE, { stitch: false, lift: 1.2 }); F.piece(pill(s * 10 + .8, -4.6, s * 17 + .8, -2.6, 1.6, 1.3), '#b78f86', { stitch: false, lift: 0, fuzz: 0 }); }
  F.piece(smooth([[-9.5, -9], [.6, -12.5], [10.6, -9], [10.6, -1], [7.6, 8], [1.2, 12.4], [-5.4, 8], [-9, -1]], true, 3), TAUPE, { inset: 2.4, stitch: '#7d6a66', sw: 1, dash: [2.6, 2.6], lift: 1.5 });
  F.piece(smooth([[-4.6, 4], [1.4, 2.4], [7.2, 4], [6.6, 9], [1.4, 12], [-3.8, 9]], true, 3), TAUPE2, { stitch: false, lift: 0 });
  F.dot(-.6, 6.4, .9, '#3d2e30').dot(3.4, 6.4, .9, '#3d2e30'); F.cord([[-1.4, 9.2], [1.4, 10], [4.2, 9.1]], '#3d2e30', .9, { flat: true });
  F.wool(puff(.6, -12.5, 7.5, 4.6, 6, 3.2, 77), WOOLS[2], 5, { curl: 3.6, lift: 1 });
});
// what they wear. [part, layer]: 'head' moves with the head, 'body' with the wool
const pleats = (F, x, y, r, col, n = 16) => { const c = F.c; for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.lineTo(x + Math.cos((a + b) / 2) * r * 1.09, y + Math.sin((a + b) / 2) * r * 1.09); c.lineTo(x + Math.cos(b) * r, y + Math.sin(b) * r); c.closePath(); c.fillStyle = i % 2 ? dark(col, .22) : light(col, .1); c.fill(); } };
const rosette = (col = '#2f9e57', key = 'ros') => part(key, [-18, -17, 18, 32], F => {
  for (const s of [-1, 1]) F.piece(hard([[s * 1, 4], [s * 9, 3], [s * 12, 29], [s * 7, 25], [s * 3, 29]], .6), dark(col, .14), { stitch: false, lift: 2 });
  F.c.save(); F.c.translate(1.4, 2); F.dot(0, 0, 15.6, INKY + '.35)'); F.c.restore(); pleats(F, 0, 0, 15, col); pleats(F, 0, 0, 10.6, light(col, .22), 14);
  F.button(0, 0, 6.2, '#f7efdc', { thread: col });
}, 3);
const WEAR = {
  specs: () => part('specs', [-14, -12, 18, 8], F => { const g = '#e9b23c'; F.c.lineWidth = 1; for (const x of [-4, 6]) { F.c.beginPath(); F.c.arc(x, -3, 5.6, 0, TAU); F.c.fillStyle = 'rgba(214,240,255,.22)'; F.c.fill(); } F.cord(oval(-4, -3, 5.6).concat([[1.6, -3]]), g, 1.7, { flat: true }); F.cord(oval(6, -3, 5.6).concat([[11.6, -3]]), g, 1.7, { flat: true }); F.cord([[.9, -4], [1.1, -4.8], [1.6, -4]], g, 1.6, { flat: true }); F.cord([[11.4, -4], [16, -5.4]], g, 1.5, { flat: true }); F.cord([[-9.4, -4], [-13, -5.4]], g, 1.5, { flat: true }); }, 4),
  bell: () => part('bell', [-12, -8, 14, 24], F => { F.cord([[-9, -3], [-3, 3], [6, 4], [11, 0]], '#3d6fb0', 4); F.piece(smooth([[0, 4], [4.5, 5], [6.4, 12], [9, 16.5], [1, 18.5], [-7, 16.5], [-4.4, 12], [-2.5, 5]], true, 3), '#dba32f', { stitch: false, lift: 1.6, edge: .7 }); F.dot(1, 19, 2.3, '#7a5314'); F.cord([[-2.6, 8], [-4, 13]], '#fff0b8', 1.3, { flat: true }); }, 3),
  rain: () => part('rain', [-25, -33, 24, 4], F => { const y = '#f2c230'; F.piece(smooth([[-22, -6], [-12, -14], [2, -16], [14, -13], [18, -8], [8, -7], [-8, -6], [-16, -2]], true, 3), dark(y, .16), { inset: 2.4, sw: 1.1, dash: [2.6, 2.4], stitch: '#9a6f12' }); F.piece(smooth([[-11, -11], [-9, -23], [1, -29.5], [10.5, -23], [12.5, -11], [1, -8.6]], true, 3), y, { inset: 2.6, sw: 1.1, dash: [2.6, 2.4], stitch: '#b5841a', edge: .6 }); F.cord([[1, -29], [.6, -18], [1, -9.6]], '#b5841a', 1, { flat: true }); }, 3),
  straw: () => part('straw', [-32, -36, 33, 4], F => { const y = '#e3bd6d'; F.piece(oval(.6, -12.5, 28, 6.4), y, { inset: 2.6, sw: 1.2, dash: [3.4, 2], stitch: '#b98f3d' }); F.piece(smooth([[-12, -13], [-10.5, -26], [.6, -31], [11.6, -26], [13.2, -13], [.6, -10.6]], true, 3), light(y, .12), { inset: 2.4, sw: 1, dash: [3, 2], stitch: '#b98f3d' }); F.cord([[-11.6, -15.4], [.6, -12.6], [12.8, -15.4]], '#4f86c6', 5); F.piece(smooth([[12, -15], [19, -21], [21, -16], [18, -11]], true, 3), '#4f86c6', { stitch: false, lift: 1 }); }, 3),
  zip: () => part('zip', [-26, -18, 22, 20], F => { const p = smooth([[-21, -9], [-8, -1], [6, 3], [17, 11]], false, 3); F.cord(p, '#7d5a1c', 4.4, { flat: true }); F.c.save(); F.c.setLineDash([1.7, 1.7]); trace(F.c, p, false); F.c.lineWidth = 3.6; F.c.strokeStyle = '#f3cf63'; F.c.stroke(); F.c.restore(); F.piece(hard([[-24, -13], [-18.5, -13], [-17.6, -4], [-21.2, -1], [-24.8, -4]], 1), '#f0c24a', { stitch: false, lift: 1.4, edge: .8 }); F.dot(-21.2, -5, 1.3, '#6b4a12'); }, 3),
  ring: () => part('ring', [-34, -12, 34, 18], F => { const c = F.c, p = oval(0, 2, 29, 10.5); F.cord(p.concat([p[0]]), '#3fa7b8', 9, { flat: true }); c.save(); c.setLineDash([12, 12]); trace(c, p); c.lineWidth = 7.5; c.strokeStyle = '#fbe9b8'; c.stroke(); c.restore(); }, 3),
  lamp: () => part('lamp', [-9, -6, 9, 24], F => { F.cord([[-5, 3], [0, -4], [5, 3]], '#6e5a3a', 1.7, { flat: true }); F.piece(box(-6, 3, 12, 15, 2), '#ffd772', { stitch: false, edge: .9 }); F.piece(box(-7, 1, 14, 4, 1), '#7c6238', { stitch: false, lift: .6 }); F.piece(box(-7, 17, 14, 4, 1), '#7c6238', { stitch: false, lift: .6 }); }, 3),
  scarf: () => part('scarf', [-14, -8, 14, 26], F => { F.cord([[-10, -2], [-2, 4], [8, 3], [11, -1]], '#d98a2b', 6.5); F.piece(hard([[-3, 4], [4, 4], [5, 22], [-3, 22]], 1), '#d98a2b', { stitch: '#fbe3b5', inset: 2, sw: 1 }); }, 3),
};
const broom = () => part('broom', [-6, -5, 47, 34], F => { F.cord([[0, 0], [31, 20]], '#c08a4a', 3.6); F.piece(hard([[27, 12], [35, 16], [44, 31], [24, 31]], 1.6), '#e2b24e', { stitch: false, lift: 1.5 }); for (let i = 0; i < 6; i++) F.cord([[30 + i * 1.1, 17], [26 + i * 3.2, 30.5]], '#a87420', 1, { flat: true }); F.cord([[27.6, 15.8], [36.5, 19]], '#3d6fb0', 2.4, { flat: true }); }, 3);
const stick = () => part('stick', [-28, -8, 28, 10], F => { F.piece(box(-25, -5, 50, 10, 5), '#e6c690', { inset: 2.4, sw: .9, stitch: '#b98f57', dash: [3, 3] }); }, 3);
const sheepSil = () => part('ssil', [-40, -64, 46, 6], F => { const c = F.c; c.fillStyle = '#000'; trace(c, puff(-3, -30, 25, 17, 11, 6, 10)); c.fill(); trace(c, oval(22, -38, 12, 14)); c.fill(); for (const x of [-17, -8, 7, 14]) c.fillRect(x - 3, -22, 6, 22); }, 1.5).sil;
const sitSil = () => part('ssil2', [-40, -58, 46, 6], F => { const c = F.c; c.fillStyle = '#000'; trace(c, puff(-3, -17, 27, 15, 11, 5, 10)); c.fill(); trace(c, oval(20, -31, 12, 14)); c.fill(); }, 1.5).sil;

const leg2 = (c, x0, y0, x1, y1, bend, w, col, foot, footLen = 8) => { // two-segment limb with a knee
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1, L = Math.max(d * .505, w * 2.2, 13.6), h = Math.sqrt(Math.max(0, L * L - d * d / 4)), kx = (x0 + x1) / 2 - dy / d * h * bend, ky = (y0 + y1) / 2 + dx / d * h * bend;
  c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(kx, ky, (kx + x1) / 2, (ky + y1) / 2); c.lineTo(x1, y1); c.lineWidth = w; c.strokeStyle = col; c.stroke();
  if (foot) { const k = Math.min(1, footLen / (Math.hypot(kx - x1, ky - y1) || 1)); c.beginPath(); c.moveTo(x1 + (kx - x1) * k, y1 + (ky - y1) * k); c.lineTo(x1, y1); c.lineWidth = w; c.strokeStyle = foot; c.stroke(); }
};

/* drawSheep(c, s, t): c is already translated to her feet (and lifted by s.z).
   Reads: face, v (speed), ph (gait), sit 0/1, sitK (eased), graze, head {x,y,r}, look {x,y} in -1..1, blink, wear[], size, tilt, sq (squash), float, dizzy, carry, smug, mouth */
function drawSheep(c, s, t) {
  const k = (s.size || 1), v = s.v || 0, run = Math.min(1, v / 300), q = s.sitK || 0, ph = s.ph || 0, bob = run * Math.abs(Math.sin(ph)) * 5.5, breathe = Math.sin(t * 1.7 + s.id) * .012;
  c.save(); c.scale(k * (s.face < 0 ? -1 : 1), k); if (s.float) { c.translate(0, -14); c.rotate(Math.PI + Math.sin(t * 2 + s.id) * .12); c.translate(0, 30); }
  if (s.tilt) { c.translate(0, -24); c.rotate(s.tilt); c.translate(0, 24); }
  const by = -29 * (1 - q) - 15.5 * q - bob, air = s.z > 4 ? 1 : 0;
  // legs
  if (q < .9) {
    const A = 4 + run * 10, stand = 1 - q;
    const L = (x, p, far) => { let fx, fy; if (s.float) { fx = x + Math.sin(t * 5 + p * 3) * 3; fy = 0; } else if (air) { const up = s.lt !== undefined ? Math.cos(Math.PI * Math.min(1, s.lt / (s.ld || .4))) : 0; fx = x + (x > 0 ? 11 : -13) * (1 - up * .5 * (x > 0 ? -1 : 1)); fy = x > 0 ? -7 + up * -6 : -6 + up * 6; } else { fx = x + Math.cos(ph + p) * A * (v > 8 ? 1 : 0); fy = v > 8 ? -Math.max(0, Math.sin(ph + p)) * (3 + run * 6) : 0; } c.beginPath(); c.moveTo(x, by + 8); c.lineTo(fx * stand + x * q, Math.min(0, fy * stand)); c.lineWidth = 5.6; c.lineCap = 'round'; c.strokeStyle = far ? '#3d3134' : LEG; c.stroke(); };
    L(-13, 0, 1); L(9, Math.PI, 1); L(-18, Math.PI, 0); L(13, 0, 0);
  }
  c.save(); c.translate(-2, by); const sx = (s.sq || 1) * (1 + q * .07 + breathe), sy = (2 - (s.sq || 1)) * (1 - q * .05 - breathe); c.scale(sx, sy); if (run > .1 && !air) c.rotate(Math.sin(ph * 2) * .045 * run);
  put(c, sheepBody(s.wool || 0)); if (s.wet) { c.globalAlpha = .2 * s.wet; c.drawImage(sheepBody(s.wool || 0).sil, -40, -29, 74, 56); c.globalAlpha = 1; }
  for (const w of s.wear || EMPTY) if (w === 'zip' || w === 'ring') put(c, WEAR[w]());
  if (s.ros) { c.save(); c.translate(-3, -1); const e = s.ros > 1 ? 1 : ease.back(s.ros); c.scale(e * .94, e * .94); c.rotate(Math.sin(t * 1.3 + s.id) * .04); put(c, rosette()); c.restore(); }
  c.restore();
  // head
  const g = s.graze || 0, hx = lerp(22, 27, g) + run * 3 + (s.hx || 0), hy = by - 10 + lerp(0, 27, g) - bob * .3 + (s.hy || 0), hr = lerp(0, .5, g) + run * .1 + (s.hr || 0) + (s.dizzy ? Math.sin(t * 5 + s.id * 2) * .22 * s.dizzy : 0);
  c.save(); c.translate(hx, hy); c.rotate(hr); if (s.hs) c.scale(s.hs, s.hs);
  if (s.wear && s.wear.includes('scarf')) { c.save(); c.translate(-2, 11); put(c, WEAR.scarf()); c.restore(); }
  if (s.wear && s.wear.includes('bell')) { c.save(); c.translate(-4, 10); c.rotate(Math.sin(ph * 1.5 + t * 2) * (.06 + run * .4)); put(c, WEAR.bell()); c.restore(); }
  put(c, sheepHead()); eyes(c, s, t);
  if (s.mouth) { c.beginPath(); c.ellipse(1.4, 9.4, 2.6 + s.mouth, 1 + s.mouth * 3, 0, 0, TAU); c.fillStyle = '#2b1c20'; c.fill(); c.beginPath(); c.ellipse(1.4, 10 + s.mouth * 1.6, 1.6, .5 + s.mouth, 0, 0, TAU); c.fillStyle = '#c9676a'; c.fill(); }
  for (const w of s.wear || EMPTY) if (w === 'specs' || w === 'rain' || w === 'straw') put(c, WEAR[w]());
  if (s.carry === 'broom') { c.save(); c.translate(6, 9); c.rotate(-.06 + Math.sin(t * 6) * .13 * (s.sweep || 0) - hr); put(c, broom()); c.restore(); }
  else if (s.carry === 'stick') { c.save(); c.translate(4, 10); c.rotate(-hr + Math.sin(ph) * .05); put(c, stick()); c.restore(); }
  if (s.wear && s.wear.includes('lamp')) { c.save(); c.translate(6, 11); c.rotate(-hr + Math.sin(t * 2 + ph) * .12); put(c, WEAR.lamp()); c.restore(); }
  c.restore(); c.restore();
}
const EMPTY = [];
function eyes(c, s, t) {
  let lx = s.look ? s.look.x * (s.face < 0 ? -1 : 1) : .4, ly = s.look ? s.look.y : 0; const lid = s.blink ? 1 : s.smug ? .56 : s.sleepy || 0;
  for (const x of [-3.9, 5.5]) {
    c.beginPath(); c.arc(x, -3, 4, 0, TAU); c.fillStyle = WHITE; c.fill();
    if (s.dizzy > .3) { c.beginPath(); for (let i = 0; i < 14; i++) { const a = i * .9 + t * 9 * (x < 0 ? 1 : -1), r = i * .24; c.lineTo(x + Math.cos(a) * r, -3 + Math.sin(a) * r); } c.lineWidth = .9; c.strokeStyle = INK; c.stroke(); continue; }
    const wide = s.wide || 0; c.beginPath(); c.arc(x + lx * 1.7, -3 + ly * 1.7, 1.95 - wide * .6, 0, TAU); c.fillStyle = INK; c.fill();
    if (lid > 0) { c.save(); c.beginPath(); c.arc(x, -3, 4.5, 0, TAU); c.clip(); c.fillStyle = '#6d5b59'; c.fillRect(x - 5, -8, 10, 10 * lid + (lid >= 1 ? 1 : 0)); c.fillStyle = '#3d2e30'; c.fillRect(x - 5, -8 + 10 * lid, 10, .9); c.restore(); }
  }
}
function sheepShadow(c, s, x, y) { const k = s.size || 1, z = s.z || 0, f = s.face < 0 ? -1 : 1; if (s.float) return; c.save(); c.transform(f * k, 0, -.5 * k, -.32 * k, x + z * .5, y + z * .34); c.drawImage(s.sitK > .5 ? sitSil() : sheepSil(), -40, s.sitK > .5 ? -58 : -64, 86, s.sitK > .5 ? 64 : 70); c.restore(); }

// ---- the dog
const dogBody = () => part('db', [-46, -22, 42, 24], F => {
  F.piece(smooth([[-37, -6], [-24, -12.5], [-4, -11.5], [16, -15], [31, -14], [37, -4], [33, 8], [22, 15], [8, 11.5], [-10, 5.5], [-24, 8], [-37, 9], [-42, 2]], true, 4), BLACK, { inset: 3.4, stitch: '#56506a', sw: 1.2, dash: [3.6, 3.2], edge: .16 });
  F.piece(smooth([[30, -13], [37.5, -4], [34, 8], [23, 15], [17, 9], [24, 1], [25, -8]], true, 3), WHITE, { stitch: '#cfc2ae', inset: 2.6, sw: .9, dash: [2.4, 2.4], lift: 1 });
}, 3);
const dogHead = open => part('dh' + (open ? 1 : 0), [-14, -32, 42, 20], F => {
  F.piece(smooth([[-1, -12], [-3, -20], [2, -26], [7, -19], [7, -12]], true, 3), BLACK2, { stitch: false, lift: 0 }); // far ear
  if (open) { F.piece(smooth([[12, 5], [27, 10], [28, 13.5], [20, 15], [9, 11]], true, 3), WHITE, { stitch: false, lift: 1 }); F.piece(smooth([[13, 4], [27, 5], [26, 10.5], [14, 10]], true, 3), '#7c2230', { stitch: false, lift: 0, fuzz: 0 }); F.piece(smooth([[15, 7.4], [25, 7], [26.6, 10.4], [17, 11.4]], true, 3), '#e98a8c', { stitch: false, lift: 0 }); }
  F.piece(smooth([[-6, 8], [-8, -3], [-2, -13], [8, -16.5], [16, -12.6], [19.6, -7.4], [30, -5], [34, -.6], [31.6, 4], [20, 6.4], [12, 10], [3, 11.5]], true, 3), BLACK, { stitch: false, edge: .18 });
  F.piece(smooth([[19, -7.6], [30, -5], [34, -.6], [31.6, 4], [20, 6.4], [13, 6], [12.4, 0], [13.4, -5], [8.6, -13], [9.6, -16.3], [15.6, -12.6]], true, 3), WHITE, { stitch: false, lift: 0 });
  F.piece(smooth([[-6.5, -8], [-6.4, -20], [-1, -28.5], [5.6, -22], [6, -12.4], [1, -8]], true, 3), BLACK, { stitch: '#56506a', inset: 2.6, sw: 1, dash: [2.6, 2.6], lift: 1.2, edge: .2 });
  F.dot(12.6, -6.6, 3.4, '#14101a').dot(12.9, -6.8, 2.5, '#f0a92e').dot(13.5, -6.7, 1.45, '#14101a').dot(12.6, -7.8, .8, '#fffdf5');
  F.piece(oval(32.6, -2.6, 3.4, 3), '#2a1f28', { stitch: false, lift: 0, fuzz: 0, edge: 0 }); F.dot(31.8, -3.8, .9, 'rgba(255,255,255,.75)'); F.cord([[31, 2.6], [24, 3.6], [18.6, 2.4]], '#a3907f', 1, { flat: true });
}, 3.4);
const dogTail = () => part('dt', [-46, -14, 6, 14], F => { F.piece(smooth([[2, -4], [-12, -8], [-27, -10], [-41, -5], [-43, 0], [-30, 6], [-13, 6], [2, 4]], true, 3), BLACK, { stitch: '#56506a', inset: 3, sw: 1, dash: [3, 3], edge: .16 }); F.piece(smooth([[-31, -9.4], [-41, -5], [-43.4, 0], [-33, 5], [-29, 0]], true, 3), WHITE, { stitch: false, lift: 0 }); }, 3);

/* drawDog(c, d, t): pose comes from d.pose: 'run' | 'stalk' | 'stand' | 'lie' | 'sleep'. d.ph gait, d.v speed, d.lieK eased lying, d.low eased crouch, d.barkT, d.back looks behind, d.tiltV */
function drawDog(c, d, t, sil) {
  const f = d.face < 0 ? -1 : 1, v = d.v || 0, run = clamp((v - 120) / 500), walk = clamp(v / 90), L = d.lieK || 0, low = Math.max(d.low || 0, 0) * (1 - L), ph = d.ph || 0, bk = d.barkT < .26 ? Math.sin(Math.PI * d.barkT / .26) : 0;
  const col = sil ? '#000' : BLACK, far = sil ? '#000' : BLACK2, wh = sil ? '#000' : WHITE, P = p => sil ? c.drawImage(p.sil, p.x, p.y, p.w, p.h) : put(c, p);
  c.save(); c.scale(f, 1); if (d.tilt) { c.translate(0, -22); c.rotate(d.tilt); c.translate(0, 22); }
  const bounce = run * (Math.sin(ph * 1 + .6) * 5 + 3), by = lerp(lerp(-33, -25, low), -14.5, L) - bounce - bk * 3, pitch = run * Math.sin(ph + 1.9) * .12 - bk * .1 + low * .03 - (L > .5 ? .02 : 0), ext = 1 + run * Math.cos(ph) * .075;
  const sh = [20 * ext, by + 6], hp = [-25 * ext, by + 2];
  const foot = (bx, p, front) => {
    if (L > .02) { const lx = front ? lerp(bx, 46 + (p ? 5 : 0), L) : lerp(bx, -14 + (p ? 5 : 0), L), tw = d.twitch ? Math.sin(t * 19 + p * 2 + (front ? 0 : 1.7)) * 3 * d.twitch : 0; return [lx + tw, lerp(0, -2.6, L)]; }
    const A = run > .02 ? 31 * run + 9 * (1 - run) : 10 * walk, q = ph * (run > .02 ? 1 : 1.15) + p, reach = front ? 5 : -2; return [bx + reach + Math.cos(q) * A, -Math.max(0, Math.sin(q)) * (run * 17 + walk * 5 * (1 - run))];
  };
  const pf = run > .02 ? .5 : Math.PI, fo = run > .02 ? Math.PI * .86 : Math.PI / 2; const w = 8.6;
  // far legs, tail, near hind, body, neck, head, near front
  let q = foot(18, pf, 1); leg2(c, sh[0] - 3, sh[1], q[0], q[1], L > .5 ? .25 : .35, w - 1, far, null);
  q = foot(-24, pf + fo, 0); leg2(c, hp[0] + 4, hp[1], q[0], q[1], -.75, w - .4, far, null);
  c.save(); c.translate(-38 * ext, by - 1); c.rotate(lerp(lerp(-.42, .1, low) + run * .42, -.12, L) + Math.sin(t * (d.happy ? 17 : 2.4)) * (d.happy ? .34 : .05) + Math.sin(ph) * run * .13 - bk * .3); P(dogTail()); c.restore();
  q = foot(-27, fo, 0); leg2(c, hp[0] - 2, hp[1], q[0], q[1], -.85, w + 1.6, col, null);
  c.save(); c.translate(0, by); c.rotate(pitch); c.scale(ext, 1 - run * Math.cos(ph) * .05); P(dogBody()); c.restore();
  const ny = L > .3 && d.chin ? lerp(0, 17, d.chin) : 0, hx = lerp(lerp(34, 41, low), 33, L) * (1 + (ext - 1) * 1.2) + run * 5 + bk * 2, hy = lerp(lerp(by - 18, by - 7, low), by - 17, L) + pitch * 34 + ny + run * 4 - bk * 5;
  c.beginPath(); c.moveTo(22 * ext, by - 5 + pitch * 20); c.lineTo(hx + 1, hy + 1); c.lineWidth = 19; c.lineCap = 'round'; c.strokeStyle = col; c.stroke(); if (!sil) { c.beginPath(); c.moveTo(29 * ext, by + 2 + pitch * 24); c.lineTo(hx + 5, hy + 7); c.lineWidth = 8; c.strokeStyle = wh; c.stroke(); }
  // collar
  if (!sil) { const cx = lerp(22 * ext, hx, .62), cy = lerp(by - 5, hy, .62), a = Math.atan2(hy - by + 5, hx - 22 * ext) + Math.PI / 2; c.save(); c.translate(cx, cy); c.rotate(a); c.beginPath(); c.moveTo(-10.4, 0); c.quadraticCurveTo(0, 3.6, 10.4, 0); c.lineWidth = 5.2; c.lineCap = 'butt'; c.strokeStyle = '#8f1620'; c.stroke(); c.lineWidth = 3.6; c.strokeStyle = '#df2f33'; c.stroke(); c.restore(); c.beginPath(); c.arc(cx + 7, cy + 11, 3, 0, TAU); c.fillStyle = '#eebb45'; c.fill(); c.lineWidth = .8; c.strokeStyle = '#7d5a1c'; c.stroke(); d.cx = (cx) * f; d.cy = cy; }
  c.save(); c.translate(hx, hy); let hr = run * .06 + Math.sin(ph) * run * .06 + low * .16 - bk * .42 + (d.headUp || 0) * -.3 + (d.chin && L > .3 ? d.chin * .1 : 0); if (d.back) { c.translate(-6 * d.back, -2); c.scale(lerp(1, -1, ease.io(d.back)), 1); } c.rotate(hr); P(dogHead(bk > .12)); if (!sil && (d.blink || d.shut)) { c.beginPath(); c.arc(12.9, -6.7, 3.5, 0, TAU); c.fillStyle = BLACK; c.fill(); c.beginPath(); c.arc(12.9, -8.2, 3.4, .5, Math.PI - .5); c.lineWidth = 1.1; c.strokeStyle = '#6a6280'; c.stroke(); } c.restore();
  q = foot(22, 0, 1); leg2(c, sh[0] + 1, sh[1] + 1, q[0], q[1], L > .5 ? .2 : .35, w, col, wh, 11);
  c.restore();
}
const DSH = { c: null, x: null };
function dogEdge(c, d, t) { // he is backed with cream felt that shows a little all round: so there is no crowd and no cloth he could be lost on
  if (!DSH.e) { DSH.e = mk(400, 280); DSH.f = mk(400, 280); } const a = DSH.e.getContext('2d'), b = DSH.f.getContext('2d'); a.setTransform(1, 0, 0, 1, 0, 0); a.clearRect(0, 0, 400, 280); a.setTransform(2, 0, 0, 2, 200, 220); drawDog(a, d, t, true);
  b.globalCompositeOperation = 'source-over'; b.clearRect(0, 0, 400, 280); for (let i = 0; i < 8; i++) b.drawImage(DSH.e, Math.cos(i * TAU / 8) * 3.6, Math.sin(i * TAU / 8) * 3.6); b.globalCompositeOperation = 'source-in'; b.fillStyle = '#fff3d6'; b.fillRect(0, 0, 400, 280); const k = c.globalAlpha; c.globalAlpha = k * .8; c.drawImage(DSH.f, -100, -110, 200, 140); c.globalAlpha = k;
}
function dogShadow(c, d, t, x, y) { // painted whole into a small canvas first, so overlapping parts do not double up
  if (!DSH.c) { DSH.c = mk(200, 140); DSH.x = DSH.c.getContext('2d'); } const q = DSH.x; q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, 200, 140); q.translate(100, 110); drawDog(q, d, t, true); q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#180a26'; q.fillRect(0, 0, 200, 140); q.globalCompositeOperation = 'source-over';
  const z = d.z || 0; c.save(); c.transform(1, 0, -.5, -.32, x + z * .5, y + z * .34); c.drawImage(DSH.c, -100, -110); c.restore();
}
