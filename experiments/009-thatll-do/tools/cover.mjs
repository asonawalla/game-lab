// The cover, 16:9, out of the game's own cloth and wool. node tools/cover.mjs [html] [out.png] [width]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), [html = 'dist/index.html', out = 'dist/cover.png', width = '1600'] = process.argv.slice(2), W = +width, H = Math.round(W * 9 / 16), b = await launch(); try {
  const p = await b.page('file://' + path.resolve(root, html) + '?manual=1', { w: W / 2, h: H / 2, dpr: 2 }); await p.ev(`(()=>{let s=7;Math.random=()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};for(let i=0;i<90&&G.jobs.length;i++)G.jobs.shift()();for(let i=0;i<30;i++)G.tick(1/60)})()`);
  await p.ev(`(() => {
    Hud.gone = Hud.goneTo = 1; Hud.stage(); Cam.set({ x: 512, y: 466, k: innerWidth / 1050 }); PLACES[0].under = () => {};
    const size = 97, str = "THAT'LL DO", gap = 3.4 * size / 10, w = [...str].reduce((a, c) => a + (c === ' ' ? size * .24 : yarnW(c, size)) + gap, -gap);
    G.floor = c => { let x = 490 - w / 2; for (const ch of str) { if (ch === ' ') { x += size * .24 + gap; continue; } const Y = yarn(ch, size, '#ffe9bf', 2.4); c.drawImage(Y.img, x + Y.w / 2 - Y.w / 2 - (Y.w - yarnW(ch, size)) / 2, 292 - Y.h / 2, Y.w, Y.h); x += yarnW(ch, size) + gap; } };
    const F = G.F, D = F.dog, rows = [[478, 5], [516, 6], [556, 6], [596, 6]], S = F.sheep.filter(s => s.name !== 'Doreen'); let i = 0; rows.forEach(([y, n], r) => { for (let j = 0; j < n; j++) { const s = S[i++]; if (!s) return; Object.assign(s, { x: 480 + (j - (n - 1) / 2) * 63 + (r % 2 ? 12 : -8) + Math.sin(i * 5.1) * 7, y: y + Math.sin(i * 3.3) * 8, vx: 0, vy: 0, a: 0, face: (i * 7) % 3 ? 1 : -1, graze: 0, eat: false, sit: 0, sitK: 0, blink: false, hop: 0, z: 0 }); s.lk = null; const dx = D.x; } });
    const O = G.find('Doreen'); Object.assign(O, { x: 806, y: 618, sit: 1, sitK: 1, smug: 1, ros: 1, face: -1, vx: 0, vy: 0, graze: 0, eat: false, blink: false }); Object.assign(D, { x: 214, y: 650, tx: 214, ty: 650, vx: 0, vy: 0, sp: 0, lie: 1, lieK: 1, low: 0, face: 1, chin: 0, shut: false, blink: false, headUp: .3, z: 0 });
    for (const s of F.sheep) { if (s === O) { s.look.x = 0; s.look.y = 0; s.lk = { you: 1, till: 1e9 }; continue; } const q = s.x > 600 || s.id % 4 === 0 ? O : D, dx = q.x - s.x, dy = q.y - s.y, l = Math.hypot(dx, dy) || 1; s.look.x = dx / l; s.look.y = dy / l; s.face = Math.sign(dx) || 1; }
    G.draw(1 / 60); G.draw(1 / 60);
  })()`);
  await p.shot(path.resolve(root, out)); console.log(out, (fs.statSync(path.resolve(root, out)).size / 1e6).toFixed(2) + ' MB', 'errors', p.errors.slice(0, 2).join(' | ') || 'none');
} finally { await b.close(); }
