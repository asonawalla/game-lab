import { createCanvas } from '@napi-rs/canvas';
import fs from 'node:fs';
import { random, TAU } from './geometry.mjs';
const rng = random(202606),
  n = 512;
const c = createCanvas(n, n),
  g = c.getContext('2d');
g.fillStyle = '#666563';
g.fillRect(0, 0, n, n);
for (let i = 0; i < 4200; i++) {
  const x = rng() * n,
    y = rng() * n,
    r = 1 + 54 * rng() ** 4;
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  const color = ['#ffd59d', '#5a5244', '#a6bfd0', '#10121a'][i % 4];
  grad.addColorStop(0, color + (r < 5 ? '69' : '53'));
  grad.addColorStop(1, color + '00');
  g.fillStyle = grad;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
}
for (let j = 0; j < 3; j++)
  for (let i = 0; i < 75; i++) {
    g.save();
    const x = rng() * n,
      y = rng() * n,
      a = rng() * TAU;
    g.translate(x, y);
    g.rotate(a);
    for (let k = 0; k < 7; k++) {
      const yy = rng() * 17;
      g.strokeStyle = k % 2 ? '#e7edff2e' : '#241d2337';
      g.beginPath();
      g.moveTo(rng() * 14, yy);
      g.lineTo(rng() * 55, yy + rng() * 3);
      g.lineWidth = 0.5 + 0.65 * rng();
      g.stroke();
    }
    g.restore();
  }
for (const axis of [0, 1]) {
  for (let y = 23; y < n; y += 146) {
    g.fillStyle = '#282931b9';
    g.fillRect(0, y, n, 2);
    g.fillStyle = '#d9ccc88c';
    g.fillRect(0, y + 2, n, 1.5);
    for (let x = 23; x < n; x += 146)
      for (const d of [-1, 1])
        for (const e of [-1, 1]) {
          g.fillStyle = '#2c2b30';
          g.fillRect(x + 9 * d, y + 9 * e, 3, 3);
          g.fillStyle = '#bbb2a3';
          g.fillRect(x + 9 * d, y + 9 * e + 3, 3, 1);
        }
  }
  g.transform(0, 1, 1, 0, 0, 0);
}
const bytes = g.getImageData(0, 0, n, n);
for (let i = 0; i < bytes.data.length; i += 4) {
  const d = (rng() - 0.5) * 43;
  for (let j = 0; j < 3; j++) bytes.data[i + j] += d;
}
g.putImageData(bytes, 0, 0);
fs.writeFileSync('assets/steel.webp', c.toBuffer('image/webp', 74));
