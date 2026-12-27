import fs from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { Form } from './geometry.mjs';
import { render } from './raster.mjs';
import { colors } from './alloy.mjs';
import { actors } from './mobiles.mjs';
const w = 416,
  sheet = createCanvas(3 * w, 2 * w),
  g = sheet.getContext('2d');
const hues = ['#56636a', '#a4b7c4', '#dfdcd2', '#a39f98'];
for (const [i, actor] of actors.slice(0, 6).entries()) {
  const m = new Form().joint(0, 0, 0, [0.77, 0.52, 2.37, 0.82, 2.18, 0.96][i]);
  actor(m, colors(0), -1);
  const unitSize = w * [2.65, 2.34, 1.06, 0.765, 0.96, 1.06][i],
    elevation = [6, 9, 17, 20, 31, 15][i];
  const originX = w * [0.444, 0.478, 0.48, 0.427, 0.449, 0.452][i],
    originY = w * [1.31, 1.211, 0.703, 0.672, 0.657, 0.942][i];
  const image = render(m, {
    width: w,
    height: w,
    unitSize,
    elevation,
    ss: 2,
    quality: 2,
    originX,
    originY,
    drop: false,
  });
  g.save();
  g.translate((i % 3) * w, ((i / 3) | 0) * w);
  const sky = g.createLinearGradient(0, 0, w * 0.17, w);
  for (const [j, hue] of hues.entries()) sky.addColorStop(j / 3, hue);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, w);
  g.drawImage(image, 0, 0);
  g.restore();
}
const dir = process.argv[2] || 'qa-output';
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(dir + '/camera.png', sheet.toBuffer('image/png'));
