import fs from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { render } from './raster.mjs';
import { max, min } from './geometry.mjs';
export class Atlas {
  constructor(name, width = 2048) {
    this.name = name;
    this.width = width;
    this.slots = {};
    this.items = [];
  }
  push(label, unit, canvas, X, Y) {
    // Trim transparent pixels and retain a foot pivot for every pose.
    const w = canvas.width,
      h = canvas.height,
      d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    let x0 = w,
      y0 = h,
      x1 = 0,
      y1 = 0;
    for (let i = 3, p = 0; i < d.length; i += 4, p++) {
      if (d[i] < 5) continue;
      const x = p % w,
        y = (p / w) | 0;
      x0 = min(x, x0);
      x1 = max(x, x1);
      y0 = min(y, y0);
      y1 = max(y, y1);
    }
    if (x0 > x1) throw Error(label + ' invisible');
    if (x0 === 0 || x1 === w - 1 || y0 === 0 || y1 === h - 1) {
      console.warn('Clipped', label, x0, y0, x1 - w + 1, y1 - h + 1);
    }
    const frame = [0, 0, x1 - x0 + 1, y1 - y0 + 1, x0 - X, y0 - Y];
    this.items.push({ canvas, x0, y0, frame });
    (this.slots[label] ??= [unit]).push(frame);
  }
  mesh(label, m, base, opts = {}) {
    const {
      unitSize = 128,
      width = 2 * unitSize,
      height = width,
      originX = width / 2,
      originY = height * 0.62,
    } = base;
    const x = Math.round(originX),
      y = Math.round(originY);
    const img = render(m, { width, height, unitSize, originX: x, originY: y, ...opts });
    this.push(label, unitSize, img, x, y);
  }
  save(quality = 91) {
    let x = 2,
      y = 2,
      row = 0;
    this.items.sort((a, b) => b.frame[3] - a.frame[3]);
    for (const { frame } of this.items) {
      const [, , w, h] = frame;
      if (x + w + 2 > this.width) {
        x = 2;
        y += row + 4;
        row = 0;
      }
      frame[0] = x;
      frame[1] = y;
      x += w + 4;
      row = max(row, h);
    }
    const canvas = createCanvas(this.width, y + row + 2);
    if (canvas.height > 4096) throw Error('Split the ' + this.name + ' atlas ' + canvas.height);
    const g = canvas.getContext('2d');
    for (const {
      canvas: piece,
      x0,
      y0,
      frame: [x, y, w, h],
    } of this.items)
      g.drawImage(piece, x0, y0, w, h, x, y, w, h);
    const bytes = canvas.toBuffer('image/webp', quality);
    fs.writeFileSync('assets/' + this.name + '.webp', bytes);
    fs.writeFileSync('src/' + this.name + '.json', JSON.stringify(this.slots) + '\n');
    console.log(
      this.name,
      this.width,
      canvas.height,
      this.items.length + ' renders,',
      Math.round(bytes.length / 1024) + ' KiB',
    );
  }
}
